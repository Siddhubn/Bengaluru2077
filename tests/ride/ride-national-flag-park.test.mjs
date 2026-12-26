import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Color} from 'three';
import {flagPark,flagCloth,nationalFlagParkTile} from '../../src/ride/national-flag-park.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';

test('National Flag Park has distinct anchored civic fixtures and a correctly proportioned tricolor on both faces',()=>{
 assert.deepEqual(flagPark.fountain.center,[723.74,-159.5]);assert.equal(flagPark.fountain.id,4017403931);
 assert.deepEqual(flagPark.mast.center,[726.62,-154.58]);assert.equal(flagPark.mast.id,10753340332);
 assert.equal(flagPark.plaza,574103557);assert.equal(flagPark.tile,'1_-1');
 assert.ok(Math.abs(flagCloth.width/flagCloth.height-1.5)<1e-12);
 assert.equal(flagCloth.spokes,24);
 assert.deepEqual(flagCloth.colors,[0xff9933,0xffffff,0x138808,0x000080]);
 const empty=nationalFlagParkTile('0_-1',()=>0,()=>true);
 assert.equal(empty.fountains+empty.masts,0);assert.equal(empty.stone.positions.length+empty.cloth.positions.length,0);
 const full=nationalFlagParkTile(flagPark.tile,()=>0,()=>true);
 assert.equal(full.fountains,1);assert.equal(full.masts,1);
 assert.deepEqual(full,nationalFlagParkTile(flagPark.tile,()=>0,()=>true));
 for(const mesh of [full.stone,full.cloth]){
  assert.ok(mesh.positions.length>1000&&mesh.positions.length<25000);
  assert.equal(mesh.positions.length,mesh.colors.length);
  assert.ok(mesh.positions.every(Number.isFinite));
  assert.ok(mesh.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 }
 for(let i=0;i<full.stone.positions.length;i+=3){
  const [x,y,z]=full.stone.positions.slice(i,i+3);
  const rf=Math.hypot(x-flagPark.fountain.center[0],z-flagPark.fountain.center[1]),rm=Math.hypot(x-flagPark.mast.center[0],z-flagPark.mast.center[1]);
  assert.ok((rf<=2.200001&&y>=-.36&&y<=1.52)||(rm<=1.05&&y>=-.18&&y<=15));
 }
 const navy=new Color(flagCloth.colors[3]),[x,z]=flagPark.mast.center;
 let east=0,west=0,minY=Infinity,maxY=-Infinity,minZ=Infinity,maxZ=-Infinity;
 for(let i=0;i<full.cloth.positions.length;i+=3){
  const [X,y,Z]=full.cloth.positions.slice(i,i+3);assert.ok(Math.abs(X-x)<.12);
  assert.ok(y>13&&y<15&&Z>=z+.075-1e-8&&Z<=z+.075+flagCloth.width+1e-8);
  minY=Math.min(minY,y);maxY=Math.max(maxY,y);minZ=Math.min(minZ,Z);maxZ=Math.max(maxZ,Z);
  const [r,g,b]=full.cloth.colors.slice(i,i+3);
  if(r===navy.r&&g===navy.g&&b===navy.b){
   const u=Z-z-.075,plane=x+.10*Math.sin(u*3.7)*(u/flagCloth.width);
   if(X>plane)east++;else west++;
  }
 }
 assert.ok(Math.abs((maxY-minY)-flagCloth.height)<1e-8);assert.ok(Math.abs((maxZ-minZ)-flagCloth.width)<1e-8);
 assert.equal(east,west);assert.equal(east,24*15);
 assert.equal(nationalFlagParkTile(flagPark.tile,()=>NaN,()=>true).fountains,0);
 // Refuse each individual object if its footprint is obstructed; no
 // relocating the source fixture into a walkable/road surface.
 const clipped=nationalFlagParkTile(flagPark.tile,()=>0,(x,z)=>Math.hypot(x-723.74,z+159.5)>1);
 assert.equal(clipped.fountains,0);assert.equal(clipped.masts,1);
 assert.equal(nationalFlagParkTile(flagPark.tile,()=>0,()=>false).stone.positions.length,0);
});

test('Flag Park uses only new render fixtures off actual road data and a safe public motorcycle approach',async()=>{
 const id='shanthala-nagar-national-flag-park',seed=cityLandmarks.find(s=>s.id===id);
 assert.ok(findRideLocations(buildRideLocationIndex(cityLandmarks),'National Flag Park').some(x=>x.id===id));
 const m=JSON.parse(read('data/ride-city/manifest.json')),t=m.tiles.find(t=>t.id===flagPark.tile);
 const bytes=read('data/ride-city/streets-'+String(t.shard).padStart(2,'0')+'.bin'),packed=JSON.parse(gunzipSync(bytes.subarray(t.offset,t.offset+t.bytes)));
 for(const object of [flagPark.fountain.id,flagPark.mast.id])assert.ok([...packed.roads,...packed.walk,...packed.structures].every(r=>r[0]!==object));
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,
 '/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;
 try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,23029705);assert.equal(match.road.oneway,1);assert.equal(match.road.level,0);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  const t=city.roads.get(flagPark.tile);
  const clear=(x,z)=>!t.index.isDrivable(x,z,-.3)&&!t.form.isJunction(x,z)&&!city.waterAt(x,z)&&!city.openTrenchAt(x,z)&&city.citySurfaceAt(x,z,0,.75)?.kind!=='road';
  assert.equal(city.citySurfaceAt(...flagPark.fountain.center,0,.75)?.kind,'divider');
  assert.equal(city.citySurfaceAt(...flagPark.mast.center,0,.75)?.kind,'ground');
  const local=nationalFlagParkTile(flagPark.tile,(x,z)=>city.citySurfaceAt(x,z,0,.75)?.height??0,clear);
  assert.equal(local.fountains,1);assert.equal(local.masts,1);
  for(const {center:[x,z],radius:r} of [flagPark.fountain,flagPark.mast]){
   for(let a=-r;a<=r;a+=.08)for(let b=-r;b<=r;b+=.08)if(Math.hypot(a,b)<=r)assert.ok(clear(x+a,z+b),JSON.stringify([x+a,z+b]));
   assert.equal(cityRideContact(city,x,z,0).blockedBy,null);
  }
  sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,
   heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,
   movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  for(let i=0;i<650;i++)sim.update(1/120,{throttle:.65,brake:0,steer:0});
  const p=sim.getState();
  assert.ok(p.x>spot.x+25&&p.z>spot.z&&!p.crashed,JSON.stringify(p));
  assert.equal(p.blockedBy,null);assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
