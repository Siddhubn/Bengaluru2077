import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import test from 'node:test';

import {insideCityLimit} from '../../src/ride/city-limit.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {mappedSpeedHumps,speedHumpsInTile,speedHumpProfile,speedHumpHeight,speedHumpGeometry} from '../../src/ride/speed-humps.ts';

test('every traffic-calming position joins the pinned at-grade motor graph by real OSM id',()=>{
 const manifest=JSON.parse(read('data/ride-city/manifest.json','utf8'));
 const data=JSON.parse(read('src/ride/speed-humps.json','utf8'));
 assert.equal(data.source.sha256,manifest.sourceSha256);
 assert.equal(data.source.boundaryRelation,manifest.boundaryId);
 const nodes=new Map(mappedSpeedHumps.map(h=>[h[0],h]));
 assert.equal(nodes.size,mappedSpeedHumps.length);
 assert.equal(nodes.size,data.stats.bump+data.stats.hump+data.stats.table);
 assert.ok(nodes.size>500);
 const observed=new Map(),shards=new Map();
 for(const p of manifest.tiles){
  if(!shards.has(p.shard))shards.set(p.shard,read('data/ride-city/streets-'+String(p.shard).padStart(2,'0')+'.bin'));
  const roads=JSON.parse(gunzipSync(shards.get(p.shard).subarray(p.offset,p.offset+p.bytes))).roads;
  for(const road of roads)for(let i=0;i<road[14].length;i++){
   const node=road[14][i],h=nodes.get(node);
   if(!h||!h[9].includes(road[0]))continue;
   assert.equal(road[10],0);
   assert.deepEqual(road[13][i],[h[2],h[3]]);
   const matched=observed.get(node)??{roads:new Set(),tiles:new Set()};
   matched.roads.add(road[0]);matched.tiles.add(p.id);observed.set(node,matched);
  }
 }
 for(const h of mappedSpeedHumps){
  assert.ok(insideCityLimit(h[2],h[3]),h[0]);
  assert.ok(Math.abs(Math.hypot(h[4],h[5])-1)<.00001,h[0]);
  assert.ok(observed.get(h[0])?.tiles.has(h[10]),h[0]);
  assert.ok(h[9].every(id=>observed.get(h[0]).roads.has(id)),h[0]);
  assert.equal(speedHumpsInTile(h[10]).filter(x=>x[0]===h[0]).length,1);
 }
});

test('physical profile is bounded, smoothly returns to street grade and has visible paint',()=>{
 for(const kind of ['hump','bump','table']){
  const h=mappedSpeedHumps.find(h=>h[1]===kind);
  assert.equal(speedHumpProfile(h,0,0),h[8]);
  assert.equal(speedHumpProfile(h,h[7]/2,0),0);
  assert.equal(speedHumpProfile(h,0,h[6]/2),0);
  assert.equal(speedHumpProfile(h,.1,.1),speedHumpProfile(h,-.1,-.1));
  assert.equal(speedHumpHeight(h[2],h[3],()=>false),0);
  assert.equal(speedHumpHeight(h[2],h[3],id=>id===h[10]),h[8]);
  const g=speedHumpGeometry([h]);
  assert.ok(g.asphalt.every(Number.isFinite)&&g.asphalt.length%9===0);
  assert.ok(g.paint.length>0&&g.paint.every(Number.isFinite));
  assert.ok(Math.max(...g.asphalt.filter((_,i)=>i%3===1))>=h[8]+.031);
 }
});

test('the existing motorcycle suspension rides over a mapped hump without crash or blocking',async()=>{
 const h=mappedSpeedHumps.find(h=>h[1]==='hump');
 const x=h[2]-h[4]*6,z=h[3]-h[5]*6, heading=Math.atan2(h[4],-h[5]);
 const surface=(x,z)=>speedHumpHeight(x,z,id=>id===h[10]);
 const sim=await createMotorcycle({spawn:{x,z,heading},heightAt:surface,crashes:false,roadster:true});
 try{
  let compression=0,pass=false;
  for(let i=0;i<1200;i++){
   const f=sim.update(1/120,{throttle:.36,brake:0,steer:0});
   if(i>20)compression=Math.max(compression,Math.abs(f.frontCompression-f.rearCompression));
   assert.equal(f.crashed,false);
   if((f.x-h[2])*h[4]+(f.z-h[3])*h[5]>4){pass=true;break;}
  }
  assert.ok(pass && compression>.005, 'travels across hump and responds in the suspension');
 }finally{sim.dispose();}
});
