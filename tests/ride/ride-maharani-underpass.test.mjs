import {repositoryFixtureUrl} from '../project-root.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {GET} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';
import {decodeStreetTile,createCityStream,readySpawn} from '../../src/ride/city-stream.ts';
import {underpassRuns} from '../../src/ride/underpass-runs.ts';
import {gradeHits,chooseDriveSurface} from '../../src/ride/grade-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {applyMaharaniUnderpass} from '../../src/ride/maharani-underpass-overlay.ts';

const read=f=>readFileSync(new URL('./data/ride-city/'+f,repositoryFixtureUrl));
const source=JSON.parse(read('maharani-underpass.json')),index=JSON.parse(read('manifest.json')),id='-2_-2';
const row=index.tiles.find(t=>t.id===id),original=JSON.parse(gunzipSync(read('streets-'+String(row.shard).padStart(2,'0')+'.bin').subarray(row.offset,row.offset+row.bytes)));
const req=(tile,headers={})=>new Request('http://local.test/api/ride-city'+(tile?'?tile='+tile:''),{headers});
const data=GET(req(id)).then(async r=>{assert.equal(r.status,200);return [await r.json(),r.headers.get('etag')]});
const k=(p,n)=>JSON.stringify([p,n]),d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

test('only the two documented below-grade tunnels and their original public approaches receive new profiles',async()=>{
 const [raw,etag]=await data;const patch=source.tiles[id];
 const expected=applyMaharaniUnderpass(original,id);
 assert.equal(JSON.stringify(raw),JSON.stringify(expected));assert.notEqual(etag,'"'+row.sha256+'"');
 assert.equal((await GET(req(id,{'If-None-Match':etag}))).status,304);
 for(const key of ['walk','signals','land'])assert.equal(JSON.stringify(expected[key]),JSON.stringify(original[key]));
 for(const [i,r] of original.roads.entries())if(!patch.roads.some(e=>e.index===i))assert.deepEqual(expected.roads[i],r);
 for(const [i,r] of original.structures.entries())if(!patch.grades.some(e=>e.index===i))assert.deepEqual(expected.structures[i],r);
 const bad=structuredClone(original);bad.structures[patch.grades[0].index][2]+=1;
 assert.throws(()=>applyMaharaniUnderpass(bad,id));
 const m=await (await GET(req())).json();
 for(const s of source.starts)assert.deepEqual(m.gradeStarts.filter(x=>x.wayId===s.wayId),[s]);
});

test('both Maharani directions have continuous modeled grades, the source logical layer, and the documented minimum clearance',async()=>{
 const [raw]=await data;const t=decodeStreetTile(raw,id,index);
 for(const s of source.starts){
  const path=source.coverage.find(c=>c.wayId===s.wayId),ids=[path.entryWay,s.wayId,path.exitWay];
  const [a,core,b]=ids.map(way=>t.structures.find(r=>r.id===way&&r.profile));
  assert.ok(a&&core&&b);
  assert.equal(k(a.points.at(-1),a.nodeIds.at(-1)),k(core.points[0],core.nodeIds[0]));
  assert.equal(k(core.points.at(-1),core.nodeIds.at(-1)),k(b.points[0],b.nodeIds[0]));
  assert.equal(a.profile[0],0);assert.equal(b.profile.at(-1),0);
  for(const r of [a,core,b]){
   assert.equal(r.level,-4);assert.equal(r.oneway,1);
   assert.equal(r.points.length,r.profile.length);
   for(let i=1;i<r.points.length;i++){
    const x=r.points[i-1],z=r.points[i],h=(r.profile[i-1]+r.profile[i])/2;
    assert.ok(Math.abs(r.profile[i]-r.profile[i-1])<=.1*d(x,z)+.0021);
    const hits=gradeHits([r],(x[0]+z[0])/2,(x[1]+z[1])/2);
    assert.equal(chooseDriveSurface(false,hits,h)?.grade?.road.id,r.id);
    if(h<-2)assert.equal(chooseDriveSurface(true,hits,0)?.height,0);
   }
  }
  assert.ok(core.profile.every(y=>y===-3.95));
  const run=underpassRuns(core,[a,core,b])[0];
  assert.ok(run.covered&&run.startPortal&&run.endPortal);
  assert.ok(Math.abs(run.roofY-run.points[0].y-.17-source.clearanceMetres)<.001);
  assert.ok(t.roads.some(r=>r.id===a.id&&k(r.points.at(-1),r.nodeIds.at(-1))===k(a.points[0],a.nodeIds[0])));
  assert.ok(t.roads.some(r=>r.id===b.id&&k(r.points[0],r.nodeIds[0])===k(b.points.at(-1),b.nodeIds.at(-1))));
 }
});

test('actual streamed riding enters each direction and remains on the modeled level during recovery and reverse',async()=>{
 const mask=readFileSync(new URL('./public/ride/open-water.json',repositoryFixtureUrl));
 const routes={'/api/ride-city':GET,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>new Response(mask)};
 const priorFetch=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=p=>{const u=new URL(p,'http://test');return routes[u.pathname](new Request(u));};
 try{
  const city=await createCityStream(abort.signal);
  for(const s of source.starts){
   const spawn=await readySpawn(city,{...s,id:'grade-'+s.wayId,name:s.label,nameKn:'',road:s.label,clearRun:0});
   assert.ok(d([spawn.x,spawn.z],[s.x,s.z])<.05);
   for(let i=0;i<80;i++){
    city.update(spawn.x,spawn.z,spawn.heading,0,true);
    if(city.buildingCoverage(spawn.x,spawn.z)==='loaded'&&city.waterCoverage()==='loaded'&&city.details.size)break;
    await new Promise(r=>setTimeout(r,15));
   }
   assert.equal(city.buildingCoverage(spawn.x,spawn.z),'loaded');
   const sim=await createMotorcycle({spawn,roadster:true,crashes:false,heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.75)?.height??y??0,
    movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
   try{
    let state;
    for(let i=0;i<2000;i++){
     state=sim.update(1/120,{throttle:.55,brake:0,steer:0});
     assert.ok(!state.crashed);
     if(Math.hypot(state.x-spawn.x,state.z-spawn.z)>65)break;
    }
    assert.ok(Math.hypot(state.x-spawn.x,state.z-spawn.z)>65,JSON.stringify(state));
    assert.ok(state.y<-2.6,'bike must be inside the actual lowered road');
    const recovered=sim.recoverHere();assert.ok(Math.hypot(recovered.x-state.x,recovered.z-state.z)<1);
    assert.ok(recovered.y<-2.6);
    for(let i=0;i<220;i++)state=sim.update(1/120,{throttle:0,brake:0,steer:0,reverse:1});
    assert.ok(state.reversing&&Math.hypot(state.x-recovered.x,state.z-recovered.z)>.3);
    // Continue through the opposite portal and climb to the original public
    // approach, rather than merely checking the first downhill stretch.
    for(let i=0;i<2600;i++){
     state=sim.update(1/120,{throttle:.55,brake:0,steer:0});
     if(Math.hypot(state.x-spawn.x,state.z-spawn.z)>s.span+2)break;
    }
    assert.ok(Math.hypot(state.x-spawn.x,state.z-spawn.z)>s.span+2,JSON.stringify(state));
    assert.ok(Math.abs(state.y-.82)<.4,'rider must exit to the ground datum');
   }finally{sim.dispose();}
  }
 }finally{abort.abort();globalThis.fetch=priorFetch;}
});
