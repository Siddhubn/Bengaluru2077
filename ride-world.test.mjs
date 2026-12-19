import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {project} from './geo.js';
import {enrichWayTags} from './osm-way-tags.js';
import {createRoadIndex,createRideNavigator,heightAt,pointOnRoad,toGeo} from './src/ride/world.ts';

const read=(p)=>fs.readFileSync(new URL(p,import.meta.url));
const world=JSON.parse(read('./public/ride/world.json'));
const grid=createRoadIndex(world),router=createRideNavigator(world,grid);
const byId=new Map(world.landmarks.map(l=>[l.id,l]));
const edges=new Map();
for(const r of world.roads)for(let j=1;j<r.points.length;j++){
 const a=r.nodeIds[j-1],b=r.nodeIds[j],base=r.id+':';
 if(r.oneway>=0)edges.set(base+a+':'+b,[r.points[j-1],r.points[j]]);
 if(r.oneway<=0)edges.set(base+b+':'+a,[r.points[j],r.points[j-1]]);
}

test('Ride world contains original OSM-derived and in-bound surface geometry',()=>{
 const central=read('./tile-central.json.gz'),supplement=read('./osm-way-tags.json.gz');
 assert.equal(createHash('sha256').update(central).digest('hex'),world.source.sha256);
 assert.equal(createHash('sha256').update(supplement).digest('hex'),world.source.supplementSha256);
 assert.equal(world.source.license,'ODbL-1.0');
 const original=new Map(JSON.parse(gunzipSync(central)).elements.filter(e=>e.type==='way').map(e=>[e.id,e]));
 const {ways}=JSON.parse(gunzipSync(supplement));
 const [w,n,e,s]=world.bounds;
 for(const r of world.roads){
  const source=original.get(r.id);assert.ok(source);
  assert.equal(r.level,0);
  assert.equal(r.points.length,r.nodeIds.length);
  const tags=enrichWayTags(source,source.tags,ways);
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
 assert.ok(world.buildings.every(b=>original.get(b.id)?.tags?.building&&b.height>0));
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
