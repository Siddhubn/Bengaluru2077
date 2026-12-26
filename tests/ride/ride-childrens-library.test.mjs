import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {childrensLibraryId,childrensLibraryMatches,childrensLibraryGeometry} from '../../src/ride/childrens-library.ts';
import {inFootprint} from '../../src/ride/streetscape.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';

function packedTile(dir,shardPrefix,id){
 const m=JSON.parse(read('data/'+dir+'/manifest.json')),t=m.tiles.find(t=>t.id===id);
 const bytes=read('data/'+dir+'/'+shardPrefix+String(t.shard).padStart(2,'0')+'.bin');
 return JSON.parse(gunzipSync(bytes.subarray(t.offset,t.offset+t.bytes)));
}
const bundle=JSON.parse(read('public/ride/world.json')).buildings.find(b=>b.id===childrensLibraryId);
test('Cubbon Park children’s library matches both pinned shells and real east footpath',()=>{
 const packed=packedTile('city-buildings','footprints-','-1_-1').buildings.find(b=>b.id===childrensLibraryId);
 assert.equal(packed.h,7);assert.equal(packed.basis,'estimated');assert.equal(packed.n,"Indira Priyadarshini Children's Library");
 assert.equal(bundle.height,7);assert.equal(bundle.heightBasis,'Estimated');
 const source=packedTile('ride-city','streets-','-1_-1');
 const walk=source.walk.find(r=>r[0]===52059625);
 assert.equal(walk[1],'footway');assert.deepEqual(walk.at(-2).at(-1),[-516.46,-440.3]);
 const service=source.roads.find(r=>r[0]===52057928);
 assert.equal(service[1],'service');assert.equal(service[3],1);
 assert.ok(source.roads.every(r=>r[0]!==52059625));
 const converted={id:packed.id,sourceType:packed.type,height:packed.h,heightBasis:'Estimated',rings:packed.rings};
 for(const b of [bundle,converted]){
  const before=JSON.stringify(b),mesh=childrensLibraryGeometry(b,0);
  assert.ok(childrensLibraryMatches(b));assert.equal(JSON.stringify(b),before);
  assert.ok(mesh.positions.length>14000&&mesh.positions.length<80000,mesh.positions.length);
  assert.equal(mesh.positions.length,mesh.colors.length);
  assert.ok(mesh.colors.every(n=>Number.isFinite(n)&&n>=0&&n<=1));
  const ring=b.rings[0],colors=new Set(),xs=ring.map(p=>p[0]),zs=ring.map(p=>p[1]);
  let high=0,relief=0;
  for(let i=0;i<mesh.positions.length;i+=3){
   const [x,y,z]=mesh.positions.slice(i,i+3);
   assert.ok(Number.isFinite(y)&&y>=0&&y<=3.65);
   high=Math.max(high,y);colors.add(mesh.colors.slice(i,i+3).join(','));
   const edgeDistance=Math.min(...ring.map((a,j)=>{
    const f=ring[(j+1)%ring.length],dx=f[0]-a[0],dz=f[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));
    return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz);
   }));
   if(!inFootprint([x,z],b.rings)&&edgeDistance>.005){
    // Only the observed east face can project past the source footprint.
    assert.ok(x>=Math.max(...xs)-.12&&x<=Math.max(...xs)+.26&&z>=Math.min(...zs)-.08&&z<=Math.max(...zs)+.08,JSON.stringify([x,y,z]));
    relief++;
   }
  }
  assert.ok(relief>1000);assert.equal(high,3.65);assert.ok(colors.size>=12);
  // MeshStandardMaterial is front-sided; whichever source winding is
  // encountered, every shell face must face out, and the roof face up.
  const center=ring.reduce((p,q)=>[p[0]+q[0]/ring.length,p[1]+q[1]/ring.length],[0,0]);
  for(let i=0;i<72;i+=9){
   const [ax,ay,az,bx,by,bz,cx,cy,cz]=mesh.positions.slice(i,i+9);
   const nx=(by-ay)*(cz-az)-(bz-az)*(cy-ay),nz=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
   assert.ok(nx*((ax+bx+cx)/3-center[0])+nz*((az+bz+cz)/3-center[1])>0);
  }
  for(let i=72;i<90;i+=9){
   const [ax,,az,bx,,bz,cx,,cz]=mesh.positions.slice(i,i+9);
   assert.ok((bz-az)*(cx-ax)-(bx-ax)*(cz-az)>0);
  }

  assert.deepEqual(childrensLibraryGeometry({...b,rings:[[...ring].reverse()]},0).positions.slice(-60),mesh.positions.slice(-60));
  assert.equal(childrensLibraryGeometry({...b,height:8},0).positions.length,0);
  assert.equal(childrensLibraryGeometry({...b,sourceType:'relation'},0).positions.length,0);
  assert.equal(childrensLibraryGeometry({...b,id:52057926},0).positions.length,0);
  assert.equal(childrensLibraryGeometry({...b,rings:[ring.map(([x,z])=>[x+.3,z])]},0).positions.length,0);
  assert.equal(childrensLibraryGeometry(b,NaN).positions.length,0);
 }
});

test('children’s library appearance leaves the original solid, footway and service ride intact',async()=>{
 const id='sampangirama-nagar-childrens-library',seed=cityLandmarks.find(s=>s.id===id);
 assert.ok(findRideLocations(buildRideLocationIndex(cityLandmarks),"Children's Library").some(x=>x.id===id));
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,
 '/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;
 try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,52057928);assert.equal(match.road.oneway,1);assert.equal(match.road.level,0);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  assert.equal(city.buildingCoverage(-540,-439),'loaded');
  assert.ok(city.buildingAt(-540,-439,1));assert.ok(city.buildingAt(-540,-439,6));assert.equal(city.buildingAt(-540,-439,8),undefined);
  assert.equal(city.isDrivable(-515,-440.3),false);
  const mesh=childrensLibraryGeometry(bundle,0);
  for(let i=0;i<mesh.positions.length;i+=3){
   const [x,,z]=mesh.positions.slice(i,i+3);
   assert.notEqual(city.citySurfaceAt(x,z,0,.75)?.kind,'road',JSON.stringify([x,z]));
  }
  sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,
   heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,
   movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  let p=sim.getState();
  for(let i=0;i<720&&p.z>spot.z-10;i++){sim.update(1/120,{throttle:.55,brake:0,steer:0});p=sim.getState();}
  assert.ok(p.z<=spot.z-10&&p.x<spot.x&&!p.crashed,JSON.stringify(p));
  assert.equal(p.blockedBy,null);
  assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
