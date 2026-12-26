import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {marksquareNorthFacade,marksquareNorthId} from '../../src/ride/marksquare-north-facade.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';

test('Marksquare north facade matches both actual sourced shells, not the landuse or adjoining building',()=>{
 const manifest=JSON.parse(read('data/city-buildings/manifest.json'));
 const tile=manifest.tiles.find(t=>t.id==='0_-1');
 const bytes=read('data/city-buildings/footprints-'+String(tile.shard).padStart(2,'0')+'.bin');
 const features=JSON.parse(gunzipSync(bytes.subarray(tile.offset,tile.offset+tile.bytes))).buildings;
 const feature=features.find(b=>b.id===marksquareNorthId);
 const bundle=JSON.parse(read('public/ride/world.json')).buildings.find(b=>b.id===marksquareNorthId);
 assert.equal(feature.type,'way');assert.equal(feature.h,40);assert.equal(feature.basis,'tag');
 assert.equal(bundle.height,40);assert.equal(bundle.heightBasis,'Sourced');
 assert.equal(features.some(b=>b.id===796463149),false);
 for(const [f,expected] of [[feature,[2]],[bundle,[0]]]){
  const ring=f.rings[0],original=JSON.stringify(f),mesh=marksquareNorthFacade(f.id,'way',ring,0,40,'Sourced');
  assert.equal(JSON.stringify(f),original);
  assert.deepEqual([...mesh.edges].sort(),expected);
  assert.equal(mesh.positions.length,mesh.colors.length);
  assert.ok(mesh.positions.length>5000&&mesh.positions.length<45000,mesh.positions.length);
  assert.ok(mesh.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
  let max=0;
  for(let i=0;i<mesh.positions.length;i+=3){
   const [a,y,b]=mesh.positions.slice(i,i+3);max=Math.max(y,max);
   assert.ok(Number.isFinite(y)&&y>=0&&y<=13.5);
   const close=[...mesh.edges].some(e=>{
    const p=ring[e],q=ring[(e+1)%ring.length],dx=q[0]-p[0],dz=q[1]-p[1],t=Math.max(0,Math.min(1,((a-p[0])*dx+(b-p[1])*dz)/(dx*dx+dz*dz)));
    return Math.hypot(a-p[0]-t*dx,b-p[1]-t*dz)<2.501;
   });
   assert.ok(close,JSON.stringify([a,y,b]));
  }
  assert.equal(max,13.5);
  const unique=new Set();for(let i=0;i<mesh.colors.length;i+=3)unique.add(mesh.colors.slice(i,i+3).join(','));
  assert.ok(unique.size>=9);
  assert.deepEqual(marksquareNorthFacade(f.id,'way',[...ring.slice(1),ring[0]],0,40,'Sourced').positions,mesh.positions);
  for(const id of [0,796463149,1281995548,330238680])assert.equal(marksquareNorthFacade(id,'way',ring,0,40,'Sourced').positions.length,0);
  assert.equal(marksquareNorthFacade(f.id,'relation',ring,0,40,'Sourced').positions.length,0);
  assert.equal(marksquareNorthFacade(f.id,'way',ring,0,40,'Derived').positions.length,0);
  assert.equal(marksquareNorthFacade(f.id,'way',ring,0,41,'Sourced').positions.length,0);
  assert.equal(marksquareNorthFacade(f.id,'way',ring,NaN,40,'Sourced').positions.length,0);
  assert.equal(marksquareNorthFacade(f.id,'way',ring.map(([x,z])=>[x+.2,z]),0,40,'Sourced').positions.length,0);
  assert.deepEqual(marksquareNorthFacade(f.id,'way',[...ring].reverse(),0,40,'Sourced').positions,mesh.positions);
 }
});

test('Marksquare north approach remains on its mapped permissive driveway during real motorcycle travel',async()=>{
 const id='shanthala-nagar-marksquare-north',seed=cityLandmarks.find(s=>s.id===id);
 assert.ok(findRideLocations(buildRideLocationIndex(cityLandmarks),'Marksquare').some(x=>x.id===id));
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,
 '/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;
 try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,1119414335);assert.equal(match.road.level,0);assert.equal(match.road.oneway,1);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  assert.equal(city.buildingCoverage(780,-240),'loaded');
  assert.ok(city.buildingAt(780,-240,1));assert.equal(city.buildingAt(780,-240,43),undefined);
  // Entrance canopy and columns do not project into the existing carriageway. The thin wall relief stays within the sourced shell envelope tolerance.
  const shell=JSON.parse(read('public/ride/world.json')).buildings.find(b=>b.id===marksquareNorthId);
  const mesh=marksquareNorthFacade(shell.id,'way',shell.rings[0],0,40,'Sourced');
  let projections=0;
  for(let i=0;i<mesh.positions.length;i+=3){
   const [x,,z]=mesh.positions.slice(i,i+3);
   const [a,b]=[shell.rings[0][1],shell.rings[0][0]];
   const d=((x-a[0])*(b[1]-a[1])-(z-a[1])*(b[0]-a[0]))/Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(d<=.25)continue;
   projections++;
   const contact=city.citySurfaceAt(x,z,0,.75);
   assert.notEqual(contact?.kind,'road',JSON.stringify([x,z]));
  }
  assert.ok(projections>500);
  const [a,b]=[shell.rings[0][1],shell.rings[0][0]],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
  for(let u=3.6;u<=23.3;u+=.25)for(let d=.25;d<=2.5;d+=.25){
   const x=a[0]+(b[0]-a[0])*u/len+(b[1]-a[1])*d/len,z=a[1]+(b[1]-a[1])*u/len-(b[0]-a[0])*d/len;
   assert.notEqual(city.citySurfaceAt(x,z,0,.75)?.kind,'road');
  }
  sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,
   heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,
   movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  for(let i=0;i<650;i++)sim.update(1/120,{throttle:.65,brake:0,steer:0});
  const p=sim.getState();
  assert.ok(p.x>spot.x+25&&p.z>spot.z&&!p.crashed,JSON.stringify(p));
  assert.equal(p.blockedBy,null);
  assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
