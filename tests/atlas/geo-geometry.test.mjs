import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {distance,inverse,polygonArea,project} from '../../atlas/geo.js';
import {corridor,corridorStrip,dimensions,osmMetres,simpleRoof} from '../../atlas/geo-geometry.js';
import {buildGeometry} from '../../atlas/geometry-worker.js';
import {enrichWayTags} from '../../atlas/osm-way-tags.js';

const p=(x,z)=>inverse(x,z);
const polygon=(id,tags,points,holes=[])=>({id,type:'way',tags,
  geometry:[...points,points[0]].map(a=>p(...a)),
  holes:holes.map(r=>[...r,r[0]].map(a=>p(...a)))});
const box=[[0,0],[20,0],[20,10],[0,10]];
const tile=(id)=>JSON.parse(gunzipSync(readFileSync(`atlas/tile-${id}.json.gz`)));

test('local projection matches geodesic edge lengths across the published metro bounds',()=>{
  const a={lat:12.811,lon:77.449},b={lat:13.233,lon:77.791};
  const c={...a,lon:b.lon},d={...b,lon:a.lon};
  for(const [left,right] of [[a,b],[a,c],[d,b],[a,d],[c,b]]) {
    const [x,z]=project(left),[u,v]=project(right);
    assert.ok(Math.abs(Math.hypot(x-u,z-v)/distance(left,right)-1)<.0012);
  }
});

test('OSM length units and structural height provenance are handled without invented surveys',()=>{
  assert.equal(osmMetres('11.5 m'),11.5);
  assert.ok(Math.abs(osmMetres(`20' 6"`)-6.2484)<1e-9);
  for(const v of ['many','12;22','-5','5 floors',`20' 18"`])assert.equal(osmMetres(v),null);
  const sourced=dimensions({height:'22.2 m','building:levels':'3',min_height:'3'},250);
  assert.deepEqual([sourced.height,sourced.minHeight,sourced.heightConfidence],[22.2,3,'Sourced']);
  assert.equal(dimensions({height:'77777'},250).heightConfidence,'Estimated');
  assert.equal(dimensions({'building:levels':'3'},250).heightConfidence,'Derived');
  assert.equal(dimensions({building:'shed'},250).height,3);
});

test('corner ribbons are continuous, bounded, preserve centerlines and never create z-order from status',()=>{
  const points=[[0,0],[12,0],[12,8],[18,12]];
  const strip=corridorStrip(points,6);
  assert.equal(strip.length,3);
  for(let i=1;i<strip.length;i++){
    const a=strip[i-1],b=strip[i];
    assert.equal(a.l1,b.l0);assert.equal(a.r1,b.r0);assert.equal(a.d1,b.d0);
    assert.deepEqual(b.l0.map((n,k)=>(n+b.r0[k])/2),points[i]);
  }
  const loop=corridorStrip(box,2,true);
  assert.equal(loop.length,4);
  assert.equal(loop.at(-1).l1,loop[0].l0);
  assert.deepEqual(corridorStrip([[0,0],[0,0]],4),[]);
  const ground=corridor({highway:'primary',lanes:'3'});
  const bridge=corridor({highway:'primary',bridge:'yes',layer:'2',width:'13 m'});
  const tunnel=corridor({railway:'subway',tunnel:'yes'},true);
  assert.ok(bridge.y>ground.y && tunnel.y<0);
  assert.equal(bridge.width,13);
  const mgDeck=corridor({railway:'subway',bridge:'viaduct',layer:'2'},true);
  assert.ok(mgDeck.y<8,'relative OSM layer must not be mistaken for a literal deck count');
  assert.match(ground.widthBasis,/lanes/);
  assert.equal(corridor({railway:'subway',bridge:'no',tunnel:'no'},true).grade,'Surface');
});

test('roof meshes retain eave footprints; no gable is invented for a courtyard or unsupported shape',()=>{
  const d={roofHeight:3,height:12};
  const g=simpleRoof(box,[],{...d,roofShape:'gabled'});
  assert.equal(g.eaves,9);assert.equal(g.gables.length,2);
  assert.ok(g.faces.some(face=>face.some(a=>a[1]===12)));
  assert.equal(simpleRoof(box,[],{...d,roofShape:'hipped'}).faces.length,6);
  assert.equal(simpleRoof(box,[],{...d,roofShape:'pyramidal'}).faces.length,4);
  assert.equal(simpleRoof(box,[box],{...d,roofShape:'gabled'}),null);
  assert.equal(simpleRoof(box,[],{...d,roofShape:'dome'}),null);
  assert.equal(simpleRoof(box,[],{...d,roofShape:'gabled'},{'roof:direction':'NE'}),null);
});

test('worker preserves courtyard area, raised parts and feature indices on repeated source features',()=>{
  const inner=[[8,3],[12,3],[12,7],[8,7]];
  const temple=polygon(1,{building:'yes',height:'10'},box,[inner]);
  const part=polygon(2,{'building:part':'yes',height:'11',min_height:'4'},box);
  const out=buildGeometry({elements:[temple,temple,part]});
  assert.equal(out.counts.buildings,2);
  assert.equal(out.features.length,2);
  assert.ok(Math.abs(out.features[0].area-184)<1e-6);
  assert.equal(out.features[0].heightConfidence,'Sourced');
  const {p:positions,a}=out.geom.buildings;
  let roofArea=0;
  for(let i=0;i<a.length/4;i+=3) {
    if(a[i*4]===0&&positions[i*3+1]===10)
      roofArea+=polygonArea([0,1,2].map(k=>[positions[(i+k)*3],positions[(i+k)*3+2]]));
    if(a[i*4]===1)for(let j=0;j<3;j++)assert.ok(positions[(i+j)*3+1]>=4);
  }
  assert.equal(roofArea,184);
});

const supplement=JSON.parse(gunzipSync(readFileSync('atlas/osm-way-tags.json.gz')));
test('same-snapshot OSM metadata joins only to matching retained ways and leaves primary tags intact',()=>{
  assert.equal(supplement.snapshot,'2026-12-01');
  assert.equal(supplement.license,'ODbL-1.0');
  const source=tile('network').elements.find(e=>supplement.ways[e.id]?.[7]?.lanes);
  assert.ok(source);
  const tags=enrichWayTags(source,source.tags,supplement.ways);
  assert.match(tags.lanes,/\d/);
  const moved={...source,geometry:source.geometry.slice(1)};
  assert.equal(enrichWayTags(moved,source.tags,supplement.ways),source.tags);
  assert.equal(enrichWayTags(source,{...source.tags,lanes:'2'},supplement.ways).lanes,'2');
  const derived=tile('whitefield').elements.find(e=>supplement.ways[e.id]?.[7]?.['roof:shape']);
  assert.ok(derived||supplement.counts['roof:shape']>0);
});

test('all published geometry tiles decode, retain spatial units and produce finite geometry',()=>{
  for(const path of readdirSync('.').filter(p=>/^tile-[a-z-]+\.json\.gz$/.test(p))){
    const doc=tile(path.slice(5,-8));
    const out=buildGeometry(doc,supplement.ways);
    assert.ok(out.counts.roads>0,path);
    const over=path.includes('network');
    assert.ok(over?out.counts.rail>100:out.counts.buildings>100,path);
    for(const [name,{p,a}] of Object.entries(out.geom)){
      assert.equal(p.length/3,a.length/4,name);
      assert.ok(p.every(Number.isFinite),`${path}: ${name}`);
      for(let i=0;i<a.length;i+=4){
        assert.ok(a[i]===-1 || out.features[a[i]],`${path}: index`);
      }
    }
    for(const f of out.features){
      const b=f.bounds;
      if(b)assert.ok(b[2]>b[0]&&b[3]>b[1]&&f.height>=f.minHeight,path);
    }
  }
});
