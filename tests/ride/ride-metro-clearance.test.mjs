import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import test from 'node:test';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {rideMetroBuildingCollider,elevatedMetroStationWays} from '../../src/ride/metro-station-clearance.ts';
import {obstacleIndex} from '../../src/ride/open-terrain.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';

test('only the exact mapped elevated hall gains clearance; the roof volume and real ground obstacles remain solid',()=>{
 const polygon=[[0,0],[6,0],[6,6],[0,6]];
 assert.ok(elevatedMetroStationWays.has(169717853));
 const source={type:'way',id:169717853,h:10,basis:'estimated',rings:[polygon]};
 const hall=rideMetroBuildingCollider(source);
 assert.equal(source.base,undefined);
 assert.ok(hall.base>4&&hall.h>hall.base);
 const hit=obstacleIndex([hall]);
 assert.ok(!hit(3,3,0));
 assert.equal(hit(3,3,hall.base)?.id,source.id);
 const unrelated={...source,id:989999999};
 const sameNumberRelation={...source,type:'relation'};
 assert.equal(rideMetroBuildingCollider(unrelated),unrelated);
 assert.equal(rideMetroBuildingCollider(sameNumberRelation),sameNumberRelation);
 assert.ok(obstacleIndex([unrelated])(3,3,0));
});

test('Indiranagar Metro start accelerates on CMH Road even after real scenery arrives, and R resets there without teleporting',async()=>{
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,
   '/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 try{
  const city=await createCityStream(abort.signal),start=await readySpawn(city,cityLandmarks.find(x=>x.id==='indiranagar-metro'));
  for(let i=0;i<40&&city.buildingCoverage(start.x,start.z)!=='loaded';i++){
   city.update(start.x,start.z,start.heading,0,true);
   await new Promise(r=>setTimeout(r,14));
  }
  assert.equal(city.buildingCoverage(start.x,start.z),'loaded');
  const roof=[...city.buildings.values()].flatMap(t=>t.features).find(f=>f.id===169717853);
  assert.ok(roof&&obstacleIndex([roof])(start.x,start.z,0),'reproduces the old ground collider from the packed OSM canopy');
  assert.equal(cityRideContact(city,start.x,start.z,0).blockedBy,null);
  const realPier=[...city.roads.values()].flatMap(t=>t.metro).flatMap(p=>p.columns).find(c=>city.contactMetro(...c));
  assert.ok(realPier,'real support collision still exists');
  const moto=await createMotorcycle({spawn:start,roadster:true,crashes:false,
   heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,
   movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  const throttle={throttle:.65,brake:0,steer:0};
  try{
   for(let i=0;i<480;i++)moto.update(1/120,throttle);
   const p=moto.getState();
   assert.ok(p.x<start.x-8&&p.speed>1&&!p.crashed,JSON.stringify(p));
   const r=moto.recoverHere();
   assert.deepEqual([r.x,r.z],[p.x,p.z]);
   assert.equal(r.speed,0);
   for(let i=0;i<360;i++)moto.update(1/120,throttle);
   assert.ok(moto.getState().x<r.x-3,JSON.stringify(moto.getState()));
  }finally{moto.dispose();}
 }finally{abort.abort();globalThis.fetch=saved;}
});

test('recovery escapes a newly streamed solid locally without snapping to the other deck',async()=>{
 const sim=await createMotorcycle({spawn:{x:0,z:0,heading:0},
  heightAt:()=>5,
  movementContactAt:(x,z)=>({blockedBy:Math.hypot(x,z)<1.45?'building':null,recoveryLayer:z<-.2?0:1})});
 try{
  const p=sim.recoverHere();
  assert.ok(Math.hypot(p.x,p.z)>1.45&&Math.hypot(p.x,p.z)<2);
  assert.ok(p.z>=-.2,'closer candidates on the other layer are rejected');
  assert.ok(Math.abs(p.y-5.82)<.001);
  assert.deepEqual([sim.recoverHere().x,sim.recoverHere().z],[p.x,p.z],'recovery stays in place once clear');
 }finally{sim.dispose();}
});
