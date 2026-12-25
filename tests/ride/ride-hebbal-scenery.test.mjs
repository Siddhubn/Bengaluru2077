import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {cityLandmarks,decodeStreetTile} from '../../src/ride/city-stream.ts';
import {hebbalCanopy,hebbalFrontages,hebbalIslands,hebbalLakeSource,hebbalShellMaterial} from '../../src/ride/hebbal-scenery.ts';
import {inFootprint,inside} from '../../src/ride/streetscape.ts';
const read=p=>readFileSync(new URL(p,repositoryFixtureUrl));
const data=JSON.parse(read('./src/ride/hebbal-canopy.json'));
const index=JSON.parse(read('./data/ride-city/manifest.json'));
const mask=JSON.parse(read('./public/ride/open-water.json'));
const fetch=id=>{
 const e=index.tiles.find(x=>x.id===id);
 const p=read('./data/ride-city/streets-'+String(e.shard).padStart(2,'0')+'.bin');
 return decodeStreetTile(JSON.parse(gunzipSync(p.subarray(e.offset,e.offset+e.bytes))),id,index);
};
const key=(x,z)=>Math.floor(x/600)+'_'+Math.floor(z/600);
test('Hebbal only: tight facade skins, exterior labels and bounded triangle budgets',()=>{
 const mall=hebbalFrontages('-1_-15'),hospital=hebbalFrontages('-1_-12');
 assert.equal(mall.buildings,1);
 assert.equal(hospital.buildings,2);
 assert.equal(mall.signs[0].name,'ESTEEM MALL');
 assert.equal(hospital.signs[0].name,'BANGALORE BAPTIST HOSPITAL');
 for(const layer of [mall,hospital,hebbalFrontages('-1_-14',()=>true),hebbalFrontages('-2_-14',()=>true)]){
  assert.ok(layer.positions.length>0&&layer.positions.length<50000);
  assert.equal(layer.colors.length,layer.positions.length);
  assert.equal(layer.positions.length%9,0);
  assert.ok(layer.positions.every(Number.isFinite));
 }
 assert.equal(hebbalFrontages('-4_-2',()=>true).positions.length,0);
 assert.deepEqual(hebbalCanopy('0_0'),[]);
 assert.equal(hebbalShellMaterial(54963084),null); // the hospital site is a land-use boundary
});
test('Hebbal retains mapped islands and a bounded dry canopy off travelled roads and rail',()=>{
 const lake=mask.polygons.find(p=>p.id===hebbalLakeSource);
 assert.ok(lake&&lake.rings.length===4&&hebbalIslands.length===3);
 const sites=Object.entries(data).flatMap(([id,rows])=>{
  assert.ok(rows.length>0&&rows.length<=98);
  return rows.map(row=>{assert.equal(key(row[0],row[1]),id);return row;});
 });
 assert.ok(sites.length>160&&sites.length<600);
 const tiles=Object.keys(data).map(fetch);
 const distance=(r,x,z)=>Math.min(...r.points.slice(1).map(([u,v],i)=>{
  const [a,b]=r.points[i],dx=u-a,dz=v-b,q=Math.min(1,Math.max(0,((x-a)*dx+(z-b)*dz)/Math.max(.001,dx*dx+dz*dz)));
  return Math.hypot(x-a-q*dx,z-b-q*dz);
 }));
 for(const [x,z,h,c] of sites){
  assert.ok(h>=3.6&&h<=8.4&&c>=0&&c<=4);
  assert.equal(inFootprint([x,z],lake.rings),false);
  for(const t of tiles){
   assert.equal(t.index.isDrivable(x,z,-1.7),false);
   assert.ok(t.structures.every(r=>distance(r,x,z)>r.width/2+3.4));
  }
 }
 assert.ok(hebbalIslands.filter(ring=>sites.some(([x,z])=>inside([x,z],ring))).length>=2);
});
test('railway board stays clear of travelled surfaces and the mapped station remains outside rail tracks',()=>{
 assert.equal(hebbalFrontages('-2_-14').stationBoards,0);
 const t=fetch('-2_-14');
 const front=hebbalFrontages(t.id,(x,z)=>!t.index.isDrivable(x,z,-1.25)&&!t.form.isJunction(x,z));
 assert.equal(front.stationBoards,1);
 assert.equal(front.signs[0].name,'HEBBAL');
 assert.deepEqual(hebbalFrontages('-1_-14').positions,[]);
});
test('existing Hebbal and Esteem map entry points are left intact',()=>{
 for(const id of ['hebbal','hebbal-orr-west','hebbal-orr-east','esteem-ground']){
  const place=cityLandmarks.find(x=>x.id===id);assert.ok(place,id);
 }
 const place=cityLandmarks.find(x=>x.id==='esteem-ground');
 const t=fetch(key(place.x,place.z));
 assert.equal(t.index.isDrivable(place.x,place.z),true);
});

test('the three new sightseeing starts lie on their existing mapped roads',()=>{
 for(const name of ['hebbal-lake','hebbal-kempapura','hebbal-baptist']){
  const s=cityLandmarks.find(l=>l.id===name);
  const t=fetch(key(s.x,s.z));
  assert.ok(t.roads.some(r=>r.id===s.wayId),name);
  assert.ok(t.index.isDrivable(s.x,s.z),name);
 }
});
