import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {ashokNagarGateTile,stPatrickGate} from '../../src/ride/ashok-nagar-scenery.ts';
import {createCityStream,cityLandmarks,readySpawn,decodeStreetTile} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';

test('St Patrick entrance matches the mapped drive, with a bounded tile-owned visual mesh and open road',()=>{
 const g=stPatrickGate;
 assert.equal(g.node,6584009981);assert.equal(g.driveway,701072936);
 assert.equal(g.tile,Math.floor(g.center[0]/600)+'_'+Math.floor(g.center[1]/600));
 const m=JSON.parse(read('data/ride-city/manifest.json'));
 const t=m.tiles.find(v=>v.id===g.tile);
 const bytes=read('data/ride-city/streets-'+String(t.shard).padStart(2,'0')+'.bin');
 const tile=decodeStreetTile(JSON.parse(gunzipSync(bytes.subarray(t.offset,t.offset+t.bytes))),g.tile,m);
 assert.ok(tile.roads.some(r=>r.id===g.driveway&&r.width===4));
 assert.ok(tile.index.isDrivable(...g.center));
 const clear=(x,z)=>!tile.index.isDrivable(x,z,-.25)&&!tile.form.isJunction(x,z);
 const mesh=ashokNagarGateTile(g.tile,()=>0,clear);
 assert.equal(mesh.gates,1);assert.equal(mesh.positions.length,mesh.colors.length);
 assert.ok(mesh.positions.length>1000&&mesh.positions.length<20000);
 assert.ok(mesh.positions.every(Number.isFinite));assert.ok(mesh.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 // Every vertex below the spring height is clear of the mapped drive.
 for(let i=0;i<mesh.positions.length;i+=3){
  const [x,y,z]=mesh.positions.slice(i,i+3);
  if(y<3.55)assert.ok(clear(x,z),JSON.stringify({x,y,z}));
 }
 assert.equal(ashokNagarGateTile('1_0',()=>0,()=>true).positions.length,0);
 assert.equal(ashokNagarGateTile(g.tile,()=>0,()=>false).positions.length,0);
 assert.equal(ashokNagarGateTile(g.tile,()=>NaN,()=>true).positions.length,0);
 let n=0;assert.equal(ashokNagarGateTile(g.tile,()=>0,()=>++n!==14).positions.length,0);
 assert.deepEqual(ashokNagarGateTile(g.tile,()=>0,clear),mesh);
});

test('Ashok Nagar gate approach resolves the existing Brigade Road surface and rides normally',async()=>{
 const id='ashok-nagar-st-patricks',seed=cityLandmarks.find(x=>x.id===id);
 const hits=findRideLocations(buildRideLocationIndex(cityLandmarks),"St Patrick's Church");
 assert.ok(hits.some(x=>x.id===id));
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,
  '/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;
 try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,23029284);assert.equal(match.road.level,0);
  assert.ok(Math.cos(spot.heading)<-.9);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,
   heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,
   movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  for(let i=0;i<380;i++)sim.update(1/120,{throttle:.65,brake:0,steer:0});
  const p=sim.getState();assert.ok(p.z>spot.z+9&&!p.crashed,JSON.stringify(p));
  assert.equal(p.blockedBy,null);assert.ok(p.x<spot.x&&Math.abs(p.x-spot.x)<5);
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
