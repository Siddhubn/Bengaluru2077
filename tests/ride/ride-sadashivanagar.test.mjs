import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';

test('Sadashivanagar start stays on the existing northbound surface approach and rides towards the skywalk',async()=>{
 const id='sadashivanagar-bellary-skywalk',seed=cityLandmarks.find(x=>x.id===id);
 assert.equal(findRideLocations(buildRideLocationIndex(cityLandmarks),'sadashivanagar')[0].id,id);
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,
  '/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;
 try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,161234109);assert.equal(match.road.oneway,1);
  assert.equal(match.road.level,0);assert.ok(Math.cos(spot.heading)>.95);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,
   heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,
   movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  for(let i=0;i<380;i++)sim.update(1/120,{throttle:.65,brake:0,steer:0});
  const p=sim.getState();assert.ok(p.z<spot.z-9&&!p.crashed,JSON.stringify(p));
  assert.equal(p.blockedBy,null);assert.ok(Math.abs(p.x-spot.x)<2);
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
