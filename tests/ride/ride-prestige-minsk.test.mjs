import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {prestigeMinskMatches,prestigeMinskFacade,prestigeMinskShells,prestigeMinskPodium} from '../../src/ride/prestige-minsk-facade.ts';
import {inFootprint} from '../../src/ride/streetscape.ts';
import {createCityStream,cityLandmarks,readySpawn} from '../../src/ride/city-stream.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';
const world=JSON.parse(read('public/ride/world.json'));
const index=JSON.parse(read('data/city-buildings/manifest.json')),tile=index.tiles.find(t=>t.id==='0_-1');
const bytes=read('data/city-buildings/footprints-'+String(tile.shard).padStart(2,'0')+'.bin');
const packed=JSON.parse(gunzipSync(bytes.subarray(tile.offset,tile.offset+tile.bytes))).buildings;
const ids=Object.keys(prestigeMinskShells).map(Number);
const shells=packed.filter(b=>ids.includes(b.id)).map(b=>({id:b.id,sourceType:b.type,height:b.h,minHeight:b.base,heightBasis:b.basis==='tag'?'Sourced':'Estimated',wallMaterial:b.material,part:b.part,rings:b.rings}));
const bundle=world.buildings.find(b=>b.id===prestigeMinskPodium);
function distance(p,a,b){
 const dx=b[0]-a[0],dz=b[1]-a[1],u=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz)));
 return Math.hypot(p[0]-a[0]-u*dx,p[1]-a[1]-u*dz);
}
test('Prestige Minsk Square uses four actual source volumes rather than the commercial site polygon',()=>{
 assert.equal(shells.length,4);assert.ok(bundle);
 assert.deepEqual(shells.map(b=>[b.id,b.height,b.minHeight??0]).sort((a,b)=>a[0]-b[0]),[[1113115280,27,0],[1113115281,59,0],[1240555815,59,27],[1240555816,59,0]]);
 assert.equal(packed.some(b=>b.id===1240555817),false);
 assert.ok(shells.every(prestigeMinskMatches));assert.ok(prestigeMinskMatches(bundle));
 let total=0;
 for(const b of [...shells,bundle]){
  const frozen=JSON.stringify(b),m=prestigeMinskFacade(b,0),ring=b.rings[0];
  assert.equal(JSON.stringify(b),frozen);
  assert.equal(m.positions.length,m.colors.length);
  assert.ok(m.positions.length>1000&&m.positions.length<125000,m.positions.length);
  assert.ok(m.colors.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
  assert.ok(m.edges.size>=1);
  if(b!==bundle)total+=m.positions.length/9;
  const palette=new Set();
  for(let i=0;i<m.positions.length;i+=3){
   const [x,y,z]=m.positions.slice(i,i+3);
   assert.ok(Number.isFinite(y)&&y>=Math.max(3.20,b.minHeight??0)&&y<=b.height+1e-7);
   assert.ok([...m.edges].some(j=>distance([x,z],ring[j],ring[(j+1)%ring.length])<.17),JSON.stringify([b.id,x,y,z]));
   palette.add(m.colors.slice(i,i+3).join(','));
  }
  assert.ok(palette.size>=6);
  // Front-sided material needs normals pointing away from every registered
  // edge. Compare triangle normal with vector from closest ring edge to face.
  for(let i=0;i<m.positions.length;i+=9){
   const [ax,ay,az,bx,by,bz,cx,cy,cz]=m.positions.slice(i,i+9),p=[(ax+bx+cx)/3,(az+bz+cz)/3];
   const nx=(by-ay)*(cz-az)-(bz-az)*(cy-ay),nz=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
   const closest=[...m.edges].map(j=>{
    const a=ring[j],b=ring[(j+1)%ring.length],dx=b[0]-a[0],dz=b[1]-a[1],u=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz)));
    return [p[0]-a[0]-u*dx,p[1]-a[1]-u*dz];
   }).sort((a,b)=>Math.hypot(...a)-Math.hypot(...b))[0];
   assert.ok(nx*closest[0]+nz*closest[1]>=-1e-8);
  }
  assert.deepEqual(prestigeMinskFacade({...b,rings:[[...ring].reverse()]},0).positions,m.positions);
  assert.equal(prestigeMinskFacade({...b,sourceType:'relation'},0).positions.length,0);
  assert.equal(prestigeMinskFacade({...b,id:1240555817},0).positions.length,0);
  assert.equal(prestigeMinskFacade({...b,rings:[ring.map(([x,z])=>[x+.3,z])]},0).positions.length,0);
  assert.equal(prestigeMinskFacade({...b,height:b.height+1},0).positions.length,0);
  assert.equal(prestigeMinskFacade(b,NaN).positions.length,0);
 }
 assert.ok(total<22000,total);console.log('Minsk relief triangles (four source volumes):',total);
});

test('Prestige Minsk Square leaves all sourced physical volumes and existing Cubbon Road ride unchanged',async()=>{
 const id='vasanth-nagar-prestige-minsk-square',seed=cityLandmarks.find(s=>s.id===id);
 assert.ok(findRideLocations(buildRideLocationIndex(cityLandmarks),'Prestige Minsk Square').some(x=>x.id===id));
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,
 '/ride/open-water.json':()=>new Response(read('public/ride/open-water.json'))};
 const saved=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=async req=>{const url=new URL(String(req),'http://local');return routes[url.pathname](new Request(url));};
 let city,sim;
 try{
  city=await createCityStream(abort.signal);
  const spot=await readySpawn(city,seed),match=city.nearestRoad(spot.x,spot.z,8);
  assert.equal(match.road.id,359476587);assert.equal(match.road.oneway,1);assert.equal(match.road.level,0);
  assert.ok(Math.hypot(spot.x-seed.x,spot.z-seed.z)<1);
  assert.equal(cityRideContact(city,spot.x,spot.z,0).blockedBy,null);
  // The inspection looks beyond the rider collision-ready radius. Prime
  // those actual tiles, then restore the original start before motion.
  await city.primeCollision(177,-1166);
  for(const b of shells){
   const r=b.rings[0],x=r.reduce((s,p)=>s+p[0]/r.length,0),z=r.reduce((s,p)=>s+p[1]/r.length,0);
   await city.primeCollision(x,z);
   assert.ok(inFootprint([x,z],b.rings));assert.equal(city.buildingCoverage(x,z),'loaded');
   assert.ok(city.buildingAt(x,z,(b.minHeight??0)+1));
   assert.equal(city.buildingAt(x,z,b.height+1),undefined);
   if(b.minHeight)assert.equal(city.buildingAt(x,z,b.minHeight-2),undefined);
   const m=prestigeMinskFacade(b,0);
   for(let i=0;i<m.positions.length;i+=3){
    const [x,y,z]=m.positions.slice(i,i+3);
    // Existing service way 1113115285 runs against the source podium
    // edge. Every projecting relief is above vehicle/ground height;
    // ground colouring stays on the original, unchanged source shell.
    if(city.citySurfaceAt(x,z,0,.75)?.kind==='road')assert.ok(y>=3.20,JSON.stringify([x,y,z]));
   }
  }
  await readySpawn(city,seed);
  sim=await createMotorcycle({spawn:spot,roadster:true,crashes:false,
   heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,
   movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
  let p=sim.getState();
  for(let i=0;i<720&&p.x>spot.x-25;i++){sim.update(1/120,{throttle:.65,brake:0,steer:0});p=sim.getState();}
  assert.ok(p.x<=spot.x-25&&p.z<spot.z&&!p.crashed,JSON.stringify(p));
  assert.equal(p.blockedBy,null);assert.equal(city.citySurfaceAt(p.x,p.z,0,.75)?.kind,'road');
 }finally{sim?.dispose();city?.dispose();abort.abort();globalThis.fetch=saved;}
});
