import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {golfClubScenery,golfClubTiles,golfClubId,golfClubShell} from '../../src/ride/golf-club-scenery.ts';
import {cityLandmarks,decodeStreetTile} from '../../src/ride/city-stream.ts';
import {buildRideLocationIndex,findRideLocations} from '../../src/ride/location-search.ts';
const read=p=>readFileSync(new URL(p,repositoryFixtureUrl));
const manifest=JSON.parse(read('./data/ride-city/manifest.json'));
const source=JSON.parse(read('./src/ride/golf-club-data.json'));
const owner=(x,z)=>Math.floor(x/600)+'_'+Math.floor(z/600);
const cache=new Map();
function tile(id){
 if(!cache.has(id)){
  const t=manifest.tiles.find(v=>v.id===id);assert.ok(t,id);
  const bytes=read('./data/ride-city/streets-'+String(t.shard).padStart(2,'0')+'.bin');
  cache.set(id,decodeStreetTile(JSON.parse(gunzipSync(bytes.subarray(t.offset,t.offset+t.bytes))),id,manifest));
 }
 return cache.get(id);
}
test('Bangalore golf course provenance has all mapped hole lines, pins and tees; clipped layers cover only the source tiles',()=>{
 assert.equal(golfClubId,36982901);
 assert.equal(source.sourceSha256,'0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544');
 assert.deepEqual(source.featureCounts,{bunker:21,green:18,tee:18,pin:18,hole:18});
 assert.ok(source.courseArea>225000&&source.courseArea<240000);
 let count=0,flags=0,areas=0,edges=0,shells=0,boards=0;
 for(const [id,t] of Object.entries(golfClubTiles)){
  const street=tile(id);
  const clear=(x,z)=>!street.index.isDrivable(x,z,-.45)&&!street.form.isJunction(x,z);
  const a=golfClubScenery(id,()=>0,clear);
  const dims=id.split('_').map(Number);
  for(const feature of t.areas) for(const ring of feature.rings)for(const [x,z] of ring){
   assert.ok(x>=dims[0]*600-.02&&x<=(dims[0]+1)*600+.02);
   assert.ok(z>=dims[1]*600-.02&&z<=(dims[1]+1)*600+.02);
  }
  for(const [x,z,h,k] of t.trees){
   assert.equal(owner(x,z),id);assert.ok(h>=5.4&&h<=11.3&&k>=0&&k<5);
   assert.ok(!street.index.isDrivable(x,z,-1.4),id);count++;
  }
  assert.equal(a.positions.length,a.colors.length);
  assert.equal(a.ground.length,a.groundColors.length);
  assert.ok(a.ground.every(Number.isFinite)&&a.positions.every(Number.isFinite));
  assert.ok(a.ground.length+a.positions.length<500000,JSON.stringify([id,a.ground.length,a.positions.length]));
  flags+=a.flags;areas+=a.areas;edges+=a.edges;shells+=a.shells;boards+=a.boards;
 }
 assert.ok(count>90);assert.equal(flags,18);assert.ok(areas>250);assert.ok(edges>70);assert.equal(shells,4);assert.equal(boards,1);
 assert.equal(golfClubScenery('99_99',()=>0,()=>true).ground.length,0);
 assert.ok(golfClubShell(346788089));assert.equal(golfClubShell(192032070),null);
 for(const id of Object.keys(golfClubTiles)){
  const a=golfClubScenery(id,()=>0,()=>false);
  assert.equal(a.edges,0);assert.equal(a.flags,0);assert.equal(a.boards,0);
 }
});
test('Golf club public perimeter starts remain searchable and on the mapped surface lanes',()=>{
 const idx=buildRideLocationIndex(cityLandmarks);
 for(const [q,id] of [['bangalore golf club','golf-club'],['bangalore golf course','golf-club-sankey'],['golf club crescent road','golf-club-crescent']]){
  assert.equal(findRideLocations(idx,q)[0].id,id);
  const s=cityLandmarks.find(p=>p.id===id),t=tile(owner(s.x,s.z));
  assert.ok(t.roads.some(r=>r.id===s.wayId),id);assert.ok(t.index.isDrivable(s.x,s.z),id);
  assert.equal(t.index.nearestRoad(s.x,s.z)?.road.id,s.wayId,id);
 }
});

test('the motorcycle can still ride through each golf perimeter start using the actual streamed map',async()=>{
 const {createCityStream,readySpawn}=await import('../../src/ride/city-stream.ts');
 const {GET:road}=await import('../../src/app/api/ride-city/route.ts');
 const {GET:detail}=await import('../../src/app/api/ride-street-detail/route.ts');
 const {GET:buildings}=await import('../../src/app/api/buildings/route.ts');
 const {createMotorcycle}=await import('../../src/ride/physics.ts');
 const mask=read('./public/ride/open-water.json');
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>new Response(mask)};
 const prior=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=p=>{const u=new URL(p,'http://test');return routes[u.pathname](new Request(u));};
 try{
  const city=await createCityStream(abort.signal);
  for(const id of ['golf-club','golf-club-sankey','golf-club-crescent']){
   const raw=cityLandmarks.find(s=>s.id===id);
   const spawn=await readySpawn(city,raw);
   for(let i=0;i<80;i++){
    city.update(spawn.x,spawn.z,0,0,true);
    if(city.buildingCoverage(spawn.x,spawn.z)==='loaded'&&city.waterCoverage()==='loaded'&&city.details.size)break;
    await new Promise(r=>setTimeout(r,15));
   }
   assert.equal(city.buildingCoverage(spawn.x,spawn.z),'loaded');
   const sim=await createMotorcycle({spawn,roadster:true,crashes:false,heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.5)?.height??y??0,
    movementContactAt:(x,z,y)=>{
     if(!city.insideCity(x,z))return {blockedBy:'city-limit'};
     const surface=city.citySurfaceAt(x,z,y),ground=!surface?.grade&&Math.abs(surface?.height??y??0)<=.48;
     if(ground&&city.contactDetail(x,z,0,true))return {blockedBy:'divider'};
     if(ground&&city.contactMetro(x,z))return {blockedBy:'metro-support'};
     if((surface?.height??y??0)>-.85&&city.buildingAt(x,z,surface?.height??y??0))return {blockedBy:'building'};
     if(!surface)return {blockedBy:city.waterAt(x,z)?'water':'road-edge'};
     return {blockedBy:null,surface};
    }});
   try{
    let state;
    for(let i=0;i<1300;i++){
     state=sim.update(1/120,{throttle:.55,brake:0,steer:0});assert.ok(!state.crashed,id);
     if(Math.hypot(state.x-spawn.x,state.z-spawn.z)>20)break;
    }
    assert.ok(Math.hypot(state.x-spawn.x,state.z-spawn.z)>20,id+': '+JSON.stringify(state));
    assert.equal(state.rideSurface,'road',id);
   }finally{sim.dispose();}
  }
 }finally{abort.abort();globalThis.fetch=prior;}
});
