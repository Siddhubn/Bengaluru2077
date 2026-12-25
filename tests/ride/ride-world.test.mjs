import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {project} from '../../atlas/geo.js';
import {osmMetres} from '../../atlas/geo-geometry.js';
import {enrichWayTags} from '../../atlas/osm-way-tags.js';
import {createRoadIndex,createRideNavigator,heightAt,pointOnRoad,toGeo} from '../../src/ride/world.ts';

const read=(p)=>fs.readFileSync(new URL(p,repositoryFixtureUrl));
const world=JSON.parse(read('./public/ride/world.json'));
const buildingInput=read('./scripts/ride-building-detail-source.json');
const detail=JSON.parse(buildingInput);
const detailIndex=new Map(detail.areas.map(r=>[r.type+':'+r.id,r]));
const sourceDetail=(b)=>detailIndex.get(b.sourceType+':'+b.id);
const grid=createRoadIndex(world),router=createRideNavigator(world,grid);
const byId=new Map(world.landmarks.map(l=>[l.id,l]));
const edges=new Map();
for(const r of world.roads)for(let j=1;j<r.points.length;j++){
 const a=r.nodeIds[j-1],b=r.nodeIds[j],base=r.id+':';
 if(r.oneway>=0)edges.set(base+a+':'+b,[r.points[j-1],r.points[j]]);
 if(r.oneway<=0)edges.set(base+b+':'+a,[r.points[j],r.points[j-1]]);
}

test('Ride world contains original OSM-derived and in-bound surface geometry',()=>{
 const central=read('./atlas/tile-central.json.gz'),supplement=read('./atlas/osm-way-tags.json.gz');
 assert.equal(createHash('sha256').update(central).digest('hex'),world.source.sha256);
 assert.equal(createHash('sha256').update(supplement).digest('hex'),world.source.supplementSha256);
 assert.equal(world.source.license,'ODbL-1.0');
 const original=new Map(JSON.parse(gunzipSync(central)).elements.filter(e=>e.type==='way'||e.type==='relation').map(e=>[e.id,e]));
 const {ways}=JSON.parse(gunzipSync(supplement));
 const [w,n,e,s]=world.bounds;
 for(const r of world.roads){
  const source=original.get(r.id);assert.ok(source);
  assert.equal(r.level,0);
  assert.equal(r.points.length,r.nodeIds.length);
  const tags=enrichWayTags(source,source.tags,ways);
  if(r.lanes!==undefined)assert.equal(r.lanes,Number(tags.lanes));
  if(r.surface!==undefined)assert.equal(r.surface,tags.surface);
  if(r.maxSpeedKph!==undefined)assert.equal(r.maxSpeedKph,Number(tags.maxspeed));
  if(r.nameKn)assert.equal(r.nameKn,tags['name:kn'].normalize('NFC').trim());
  assert.ok(!tags.layer||tags.layer==='0');
  assert.ok([undefined,'no'].includes(tags.bridge));
  assert.ok([undefined,'no'].includes(tags.tunnel));
  assert.ok(!['no','private','destination','customers','delivery','permit','military','agricultural','forestry','emergency'].includes(tags.motorcycle??tags.motor_vehicle??tags.vehicle??tags.access));
  const coords=source.geometry.map(p=>project(p).map(a=>Math.round(a*100)/100));
  let next=0;
  for(const point of r.points){
    assert.ok(point[0]>=w&&point[0]<=e&&point[1]>=n&&point[1]<=s);
    const i=coords.findIndex((p,j)=>j>=next&&p[0]===point[0]&&p[1]===point[1]);
    assert.ok(i>=next,'Source vertices cannot be reordered or fabricated');
    next=i+1;
  }
 }
 assert.ok(world.buildings.length>1000);
 for(const b of world.buildings){
  const source=original.get(b.id)??sourceDetail(b);
  assert.ok(source?.tags?.building&&b.height>0);
  const atlasTags=enrichWayTags(source,source.tags,ways);
  const tags=b.detailSource==='pinned-osm-matched'?{...atlasTags,...sourceDetail(b)?.tags}:atlasTags;
  assert.equal(b.sourceType,source.type);
  assert.equal(b.kind,tags.building);
  if(b.use!==undefined)assert.equal(b.use,tags[b.useAttribute]);
  if(b.levels!==undefined)assert.equal(b.levels,Number(tags['building:levels']));
  if(b.roofShape!==undefined)assert.equal(b.roofShape,tags['roof:shape']);
  if(b.nameKn!==undefined)assert.equal(b.nameKn,tags['name:kn'].normalize('NFC').trim());
 }
});

test('Vidhana Soudha retains both mapped courtyards; named site outlines are never relabelled as building footprints',()=>{
 const vidhana=world.buildings.find(b=>b.id===5284317);
 assert.equal(vidhana?.sourceType,'relation');
 assert.equal(vidhana?.name,'Vidhana Soudha');
 assert.equal(vidhana?.height,30);
 assert.equal(vidhana?.heightBasis,'Sourced');
 assert.equal(vidhana?.levels,4);
 assert.equal(vidhana?.rings?.length,3);
 const projectRing=ring=>ring.slice(0,-1).map(p=>project(p).map(v=>Math.round(v*100)/100));
 const bases=JSON.parse(gunzipSync(read('./atlas/tile-central.json.gz'))).elements;
 const source=bases.find(e=>e.type==='relation'&&e.id===5284317);
 assert.deepEqual(vidhana.rings,[source.geometry,...source.holes].map(projectRing));
 assert.ok(world.places.length>=10);
 assert.equal(world.places.find(p=>p.id===28126916)?.geometryBasis,'Mapped site perimeter');
 assert.equal(world.buildings.find(p=>p.id===28126916),undefined);
 for(const p of world.places){
  const source=bases.find(e=>e.type===p.sourceType&&e.id===p.id);
  assert.equal(p.name,source.tags.name.normalize('NFC').trim());
  assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.z));
  assert.deepEqual(p.rings,[source.geometry,...(source.holes??[])].map(projectRing));
  assert.equal(p.geometryBasis,source.tags.building?'Mapped building footprint':'Mapped site perimeter');
 }
 assert.equal(world.detailCoverage.roadLanes,world.roads.filter(r=>r.lanes).length);
 assert.equal(world.detailCoverage.roadSurface,world.roads.filter(r=>r.surface).length);
 assert.equal(world.detailCoverage.buildingKind,world.buildings.filter(b=>b.kind&&b.kind!=='yes').length);
});

test('Each preset landmark route uses contiguous directed source segments and drivable midpoints',()=>{
 assert.equal(world.routes.length,world.landmarks.length*(world.landmarks.length-1));
 for(const r of world.routes){
  const a=byId.get(r.from),b=byId.get(r.to);
  assert.deepEqual(r.points[0],[a.x,a.z]);
  assert.deepEqual(r.points.at(-1),[b.x,b.z]);
  assert.equal(r.wayIds.length,r.points.length-1);
  let total=0;
  for(let i=0;i<r.wayIds.length;i++){
   const L=r.points[i],R=r.points[i+1];
   assert.deepEqual(edges.get(r.wayIds[i]+':'+r.nodeIds[i]+':'+r.nodeIds[i+1]),[L,R]);
   total+=Math.hypot(R[0]-L[0],R[1]-L[1]);
   for(const f of [0,.25,.5,.75,1])assert.ok(grid.isDrivable(...pointOnRoad(L,R,f)));
  }
  assert.equal(r.distance,Math.round(total));
 }
});

test('Default spawn is on a directed, long straight public road and uses the original metric frame',()=>{
 const start=byId.get(world.defaultSpawn);
 assert.ok(start.clearRun>=100);
 const end=[
  start.x+Math.sin(start.heading)*start.clearRun*.85,
  start.z-Math.cos(start.heading)*start.clearRun*.85,
 ];
 for(let f=0;f<=1.01;f+=.05)assert.ok(grid.isDrivable(...pointOnRoad([start.x,start.z],end,f),.35));
 const geo=toGeo(world,start.x,start.z);
 assert.ok(Math.hypot(...project(geo).map((a,i)=>a-[start.x,start.z][i]))<1e-7);
 assert.equal(heightAt(start.x,start.z),0);
 assert.equal(grid.isDrivable(world.bounds[0]-1,start.z),false);
 assert.equal(grid.isDrivable(NaN,0),false);
});

test('Rerouting from a mapped centreline uses connected segments and matches landmark route distances',()=>{
 for(const r of world.routes){
  const l=byId.get(r.from);
  const found=router.routeFrom(l.x,l.z,r.to);
  assert.ok(found);
  assert.ok(Math.abs(found.distance-r.distance)<.501);
  assert.deepEqual(found.points.at(-1),r.points.at(-1));
 }
 const start=byId.get(world.defaultSpawn);
 const x=start.x+Math.sin(start.heading)*15,z=start.z-Math.cos(start.heading)*15;
 const next=router.routeFrom(x,z,'mg-road');
 assert.ok(next);
 assert.ok(Math.hypot(next.points[0][0]-x,next.points[0][1]-z)<.01);
 assert.ok(grid.isDrivable(...next.points[0]));
 assert.equal(router.routeFrom(0,0,'nonexistent'),null);
});

test('Every traffic signal is the exact projection of a distinct tagged node in the pinned extract',()=>{
 const pinned=read('./scripts/ride-infrastructure-source.json');
 const d=JSON.parse(pinned);
 const basis=world.source.infrastructure;
 assert.equal(basis.sha256,JSON.parse(gunzipSync(read('./atlas/osm-way-tags.json.gz'))).sha256);
 assert.equal(basis.extractSha256,createHash('sha256').update(pinned).digest('hex'));
 assert.equal(basis.snapshot,'2026-12-01');
 assert.equal(d.license,'ODbL-1.0');
 assert.equal(world.signals.length,44);
 assert.equal(new Set(world.signals.map(n=>n.id)).size,44);
 assert.deepEqual(world.signals.map(n=>n.id),d.signals.map(n=>n.id));
 for(const [i,n] of world.signals.entries()){
  const original=d.signals[i];
  assert.equal(original.tags.highway,'traffic_signals');
  assert.equal(n.kind,original.tags.highway);
  assert.deepEqual([n.x,n.z],project(original).map(v=>Math.round(v*100)/100));
  assert.equal(n.direction,original.tags['traffic_signals:direction']??original.tags.direction);
 }
});

test('Structure overlays preserve OSM grade and node positions without affecting the ride graph',()=>{
 const d=JSON.parse(read('./scripts/ride-infrastructure-source.json'));
 const originals=new Map(d.structures.map(s=>[s.id,s]));
 const routable=new Set(world.roads.map(r=>r.id));
 const counts={central:0,nearby:0,rail:0};
 const [west,north,east,south]=world.bounds;
 const inWorld=([x,z])=>x>=west&&x<=east&&z>=north&&z<=south;
 for(const s of world.structures){
  const o=originals.get(s.id);
  assert.ok(o,'Each shipped feature presently has a direct pinned-snapshot source');
  assert.equal(s.source,'snapshot');
  assert.equal(s.className,o.tags.highway??o.tags.railway);
  assert.equal(s.structureTag,o.tags[s.tagBasis]);
  assert.equal(routable.has(s.id),false);
  assert.ok(s.points.length>1 && s.width>0);
  assert.ok(!s.startPortal&&!s.endPortal,'No unverified portals are materialized');
  if(s.kind==='rail')++counts.rail;else ++counts[s.scope];
  const coords=new Map(o.nodes.map((id,i)=>[id,project(o.geometry[i]).map(v=>Math.round(v*100)/100)]));
  for(const [i,id] of s.nodeIds.entries())if(id!==null)assert.deepEqual(s.points[i],coords.get(id));
  if(s.scope==='central') assert.ok(s.points.every(inWorld));
  if(s.scope==='nearby') assert.ok(s.points.every(pt=>!inWorld(pt)));
  if(s.grade==='flyover')assert.ok(o.tags.bridge&&/flyover/i.test(o.tags.name));
  if(s.grade==='underpass')assert.ok(o.tags.tunnel&&/underpass/i.test(o.tags.name));
  if(s.grade==='building-passage'){assert.equal(o.tags.tunnel,'building_passage');assert.equal(s.height,0);}
 }
 assert.deepEqual(counts,{central:10,nearby:11,rail:16});
 assert.ok(world.structures.some(s=>s.kind==='rail'&&s.structureTag==='viaduct'&&s.height>0));
 assert.ok(world.structures.some(s=>s.id===52032737&&s.name==='KR Circle Underpass'&&s.grade==='underpass'));
 assert.ok(world.structures.some(s=>s.id===36852353&&s.name==='Richmond Circle Flyover'&&s.grade==='flyover'));
});

function normalizedProject(r){
 const p=[];
 for(const g of r){
  const q=project(g).map(v=>Math.round(v*100)/100), prev=p.at(-1);
  if(!prev||q[0]!==prev[0]||q[1]!==prev[1])p.push(q);
 }
 return p.slice(0,-1);
}
test('The new named building outlines and building parts have reproducible OSM footprints and tagged vertical dimensions',()=>{
 const provenance=world.source.buildingDetail;
 assert.equal(provenance.sha256,detail.sha256);
 assert.equal(provenance.extractSha256,createHash('sha256').update(buildingInput).digest('hex'));
 assert.equal(provenance.snapshot,'2026-12-01');
 assert.equal(detail.license,'ODbL-1.0');
 assert.equal(world.buildingPartCoverage.newNamedFootprints,2);
 assert.equal(world.buildingPartCoverage.parts,world.buildingParts.length);
 assert.equal(world.buildingPartCoverage.sourceHeightParts,world.buildingParts.filter(b=>b.heightBasis==='Sourced').length);
 for(const base of world.buildings.filter(b=>b.detailSource==='pinned-osm-outline')){
  const raw=sourceDetail(base);
  assert.ok(raw.tags.building);assert.equal(raw.type,'relation');
  assert.deepEqual(base.rings,[raw.polygons[0].geometry,...raw.polygons[0].holes].map(normalizedProject));
  assert.equal(base.height,osmMetres(raw.tags.height));
 }
 const seen=new Set();
 for(const b of world.buildingParts){
  const raw=sourceDetail(b), poly=raw.polygons[b.partIndex];assert.ok(raw.tags['building:part']);
  const k=b.sourceType+':'+b.id+':'+b.partIndex;
  assert.ok(!seen.has(k));seen.add(k);
  assert.deepEqual(b.rings,[poly.geometry,...(poly.holes??[])].map(normalizedProject));
  assert.ok(b.minHeight<b.height && b.minHeight>=0);
  if(b.heightBasis==='Sourced')assert.equal(b.height,osmMetres(raw.tags.height));
  else assert.equal(b.height,Math.round(Number(raw.tags['building:levels'])*31)/10);
  if(raw.tags.min_height)assert.equal(b.minHeight,osmMetres(raw.tags.min_height));
  if(b.roofHeightRaw){
    assert.equal(b.roofHeightRaw,osmMetres(raw.tags['roof:height']));
    assert.equal(b.roofHeight,Math.min(b.height-b.minHeight,b.roofHeightRaw));
  }
  if(b.parentId!==undefined){
    const parent=world.buildings.find(p=>p.id===b.parentId&&p.sourceType===b.parentType);
    assert.ok(parent?.partIds?.includes(b.id));
  }
 }
 const highCourt=world.buildings.find(b=>b.id===446900);
 assert.equal(highCourt.name,'Karnataka High Court');assert.equal(highCourt.height,25);
 assert.equal(highCourt.wallMaterial,'brick');assert.equal(highCourt.wallColour,'red');
 assert.equal(world.buildings.some(b=>b.id===208686727),false);
 assert.equal(world.buildingParts.filter(p=>p.parentId===446900&&p.roofShape==='gabled'&&p.siteId===208686727).length,6);
 assert.equal(world.buildingParts.filter(p=>p.parentId===5284317&&p.roofShape==='onion').length,6);
 assert.ok(world.buildingParts.some(p=>p.parentId===5284317&&p.roofShape==='dome'));
 assert.ok(world.buildingParts.some(p=>p.siteId===38773290&&p.name==='UB Tower'&&p.wallMaterial==='glass'));
});
