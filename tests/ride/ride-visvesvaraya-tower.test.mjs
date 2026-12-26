import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {visvesvarayaTowerMatches,visvesvarayaTowerFacade,visvesvarayaTowerId,visvesvarayaTowerRing} from '../../src/ride/visvesvaraya-tower-facade.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';
const manifest=JSON.parse(read('data/city-buildings/manifest.json'));
function packed(id){
 const t=manifest.tiles.find(tile=>tile.id===id),file=read('data/city-buildings/footprints-'+String(t.shard).padStart(2,'0')+'.bin');
 return JSON.parse(gunzipSync(file.subarray(t.offset,t.offset+t.bytes))).buildings;
}
const features=packed('0_-1'),tower=features.find(x=>x.id===visvesvarayaTowerId);
const render=b=>({id:b.id,sourceType:b.type,height:b.h,minHeight:b.base,heightBasis:b.basis==='tag'?'Sourced':b.basis==='levels'?'Derived':'Estimated',wallMaterial:b.material,wallColour:b.colour,part:b.part,rings:b.rings});
const b=render(tower);
function closest(p,a,d){
 const dx=d[0]-a[0],dz=d[1]-a[1],u=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz)));
 return [a[0]+u*dx,a[1]+u*dz];
}
test('VV tower source part remains 77m, with original cap and distinct southeast facade relief',()=>{
 assert.deepEqual(tower.rings,[visvesvarayaTowerRing]);
 assert.ok(visvesvarayaTowerMatches(b));
 assert.deepEqual([tower.h,tower.part,tower.basis,tower.material,tower.colour],[77,true,'tag','concrete','#bdb4a4']);
 const cap=features.find(f=>f.id===1312473261),roof=features.find(f=>f.id===373187816),parent=packed('0_-2').find(f=>f.id===52058542);
 assert.deepEqual([cap.base,cap.h,roof.base,roof.h,parent.h],[77,81,81,85,14]);
 const original=JSON.stringify(b),m=visvesvarayaTowerFacade(b,0);
 assert.equal(JSON.stringify(b),original);
 assert.deepEqual([...m.edges],[4,6,7,8]);assert.equal(m.positions.length,m.colors.length);
 assert.ok(m.positions.length/9>500&&m.positions.length/9<2500,m.positions.length/9);
 assert.ok(m.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 const r=b.rings[0],palette=new Set();
 for(let i=0;i<m.positions.length;i+=3){
  const [x,y,z]=m.positions.slice(i,i+3);
  assert.ok(Number.isFinite(y)&&y>=9.45&&y<=77);
  assert.ok([...m.edges].some(j=>Math.hypot(...closest([x,z],r[j],r[(j+1)%r.length]).map((p,k)=>p-[x,z][k]))<.16),[x,y,z].join(','));
  palette.add(m.colors.slice(i,i+3).join(','));
 }
 assert.ok(palette.size>=7);
 for(let i=0;i<m.positions.length;i+=9){
  const [ax,ay,az,bx,by,bz,cx,cy,cz]=m.positions.slice(i,i+9),p=[(ax+bx+cx)/3,(az+bz+cz)/3];
  const nx=(by-ay)*(cz-az)-(bz-az)*(cy-ay),nz=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
  const a=[...m.edges].map(j=>closest(p,r[j],r[(j+1)%r.length])).sort((a,b)=>Math.hypot(a[0]-p[0],a[1]-p[1])-Math.hypot(b[0]-p[0],b[1]-p[1]))[0];
  assert.ok(nx*(p[0]-a[0])+nz*(p[1]-a[1])>=-1e-8,[i,nx,nz].join(','));
 }
 assert.deepEqual(visvesvarayaTowerFacade({...b,rings:[[...r].reverse()]},0).positions,m.positions);
 for(const variant of [render(cap),render(roof),render(parent),{...b,part:false},{...b,height:78},{...b,minHeight:1},{...b,sourceType:'relation'},{...b,wallColour:'#aaaaaa'},{...b,wallMaterial:'glass'},{...b,rings:[r.map(([x,z])=>[x+.3,z])]}])assert.equal(visvesvarayaTowerFacade(variant,0).positions.length,0);
 assert.equal(visvesvarayaTowerFacade(b,NaN).positions.length,0);
 console.log('VV tower relief triangles:',m.positions.length/9);
});
test('VV tower physical source volumes and the current Cubbon Road public route remain unchanged',async()=>{
 const seed=cityLandmarks.find(s=>s.id==='vasanth-nagar-prestige-minsk-square');
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;
 try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed);
  assert.equal(city.nearestRoad(spot.x,spot.z,8).road.id,359476587);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  await city.primeCollision(100,-1156);
  for(const [x,z,y] of [[100,-1156,30],[100,-1156,75],[97,-1147,80],[97,-1147,83]]){
   assert.equal(city.buildingCoverage(x,z),'loaded');
   assert.ok(city.buildingAt(x,z,y),[x,z,y].join(','));
  }
  assert.equal(city.buildingAt(97,-1147,87),undefined);
  const m=visvesvarayaTowerFacade(b,0);
  for(let i=0;i<m.positions.length;i+=3){
   const [x,y,z]=m.positions.slice(i,i+3);
   if(city.citySurfaceAt(x,z,0,.75)?.kind==='road')assert.ok(y>=9.45);
  }
  await readySpawn(city,seed);
  sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  let p=sim.getState();for(let i=0;i<720&&p.x>spot.x-25;i++){sim.update(1/120,{throttle:.65,brake:0,steer:0});p=sim.getState();}
  assert.ok(p.x<=spot.x-25&&p.z<spot.z&&!p.crashed,JSON.stringify(p));assert.equal(p.blockedBy,null);assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
