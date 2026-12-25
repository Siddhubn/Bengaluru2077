import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {createCityStream,readySpawn} from '../../src/ride/city-stream.ts';
import {isAboveGroundBuilding} from '../../src/ride/building-location.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';

test('the underground Metro envelopes do not replace actual buildings and never leak across OSM object types',()=>{
 assert.equal(isAboveGroundBuilding({id:323961206,type:'way'}),false);
 assert.equal(isAboveGroundBuilding({id:323961213,sourceType:'way'}),false);
 assert.equal(isAboveGroundBuilding({id:323961213,type:'relation'}),true);
 assert.equal(isAboveGroundBuilding({id:5284317,type:'relation'}),true);
});

test('ride straight through the former Vidhana Soudha crash point on mapped Ambedkar Veedhi',async()=>{
 const mask=read('public/ride/open-water.json','utf8');
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>new Response(mask)};
 const prior=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=p=>{const u=new URL(p,'http://test');return routes[u.pathname](new Request(u));};
 try{
  const city=await createCityStream(abort.signal);
  const raw=JSON.parse(read('public/ride/world.json')).landmarks.find(s=>s.id==='vidhana');
  const spawn=await readySpawn(city,raw);
  for(let j=0;j<50;j++){
   city.update(spawn.x,spawn.z,0,0,true);
   if(city.buildingCoverage(spawn.x,spawn.z)==='loaded'&&city.waterCoverage()==='loaded'&&city.details.size)break;
   await new Promise(r=>setTimeout(r,15));
  }
  const former=[-280.21223,-821.70435];
  assert.equal(city.buildingCoverage(...former),'loaded');
  assert.equal(city.citySurfaceAt(...former,0)?.kind,'road');
  assert.equal(city.buildingAt(...former,0),undefined);
  assert.ok([...city.buildings.values()].flatMap(t=>t.features).some(f=>f.id===5284317&&f.type==='relation'),'the actual Vidhana Soudha remains loaded');
  const sim=await createMotorcycle({spawn,roadster:true,crashes:false,heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.5)?.height??y??0,
   movementContactAt:(x,z,y)=>{
    if(!city.insideCity(x,z))return {blockedBy:'city-limit'};
    const surface=city.citySurfaceAt(x,z,y), ground=!surface?.grade&&Math.abs(surface?.height??y??0)<=.48;
    if(ground&&city.contactDetail(x,z,0,true))return {blockedBy:'divider'};
    if(ground&&city.contactMetro(x,z))return {blockedBy:'metro-support'};
    if((surface?.height??y??0)>-.85&&city.buildingAt(x,z,surface?.height??y??0))return {blockedBy:'building'};
    if(!surface)return {blockedBy:city.waterAt(x,z)?'water':'road-edge'};
    return {blockedBy:null,surface};
   }});
  try{
   let state;
   for(let i=0;i<2350;i++){
    state=sim.update(1/120,{throttle:.55,brake:0,steer:0});
    assert.ok(!state.crashed,JSON.stringify(state));
    if(Math.hypot(state.x-spawn.x,state.z-spawn.z)>140)break;
   }
   assert.ok(Math.hypot(state.x-spawn.x,state.z-spawn.z)>140,JSON.stringify(state));
   assert.equal(state.rideSurface,'road');
  }finally{sim.dispose();}
 }finally{abort.abort();globalThis.fetch=prior;}
});
