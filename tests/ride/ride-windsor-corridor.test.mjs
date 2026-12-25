import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {gunzipSync} from 'node:zlib';
import {GET} from '../../src/app/api/ride-city/route.ts';
import {decodeStreetTile,createCityStream,readySpawn} from '../../src/ride/city-stream.ts';
import {gradeHits,chooseDriveSurface} from '../../src/ride/grade-contact.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';
const read=p=>readFileSync(new URL(p,repositoryFixtureUrl));
const m=JSON.parse(read('./data/ride-city/manifest.json')),patch=JSON.parse(read('./data/ride-city/windsor-corridor.json'));
const tid='-2_-5',meta=m.tiles.find(t=>t.id===tid),bytes=read('./data/ride-city/streets-'+String(meta.shard).padStart(2,'0')+'.bin');
const raw=JSON.parse(gunzipSync(bytes.subarray(meta.offset,meta.offset+meta.bytes)));
const request=(tile='')=>new Request('http://local/api/ride-city'+(tile?'?tile='+tile:''));
const response=await GET(request(tid));assert.equal(response.status,200);const live=await response.json();const city=decodeStreetTile(live,tid,m);
const upper=[148319052,148319046,188340332,1128127939,148319054],lower=[1285088630,1285088631,1285088632,1285088633,1306480002,1306480003];
const row=id=>live.structures.find(r=>r[0]===id);
test('Windsor overlay is pinned, preserves unrelated rows and the ground underpass',async()=>{
 assert.equal(patch.sourceSha256,m.sourceSha256);assert.equal(patch.deckHeight-.62,4.5);assert.notEqual(response.headers.get('etag'),'"'+meta.sha256+'"');
 for(const id of lower)assert.deepEqual(live.roads.filter(r=>r[0]===id),raw.roads.filter(r=>r[0]===id));
 for(const r of raw.structures)if(r[0]!==188340332)assert.ok(live.structures.some(q=>JSON.stringify(q)===JSON.stringify(r)));
 for(const r of raw.roads)if(!patch.tiles[tid].remove.includes(r[0]))assert.ok(live.roads.some(q=>JSON.stringify(q)===JSON.stringify(r)));
 assert.deepEqual(live.roads.find(r=>r[0]===148319052)[14],[1989700077,1989699932]);assert.equal(live.roads.find(r=>r[0]===148319054)[14][0],574320756);
 const idx=await (await GET(request())).json();assert.ok(idx.gradeStarts.some(s=>s.wayId===148319052&&s.nodeId===1989699932&&s.label==='Windsor Manor Bridge Ramp'));
});
test('the public one-way U-turn has exact joined portals, bounded slopes, and no invented node',()=>{
 const rows=upper.map(row);for(const r of rows){assert.equal(r[3],1);assert.ok(r[15].motor);assert.equal(r[16].length,r[13].length);for(let i=1;i<r[13].length;i++)assert.ok(Math.abs(r[16][i]-r[16][i-1])/Math.hypot(r[13][i][0]-r[13][i-1][0],r[13][i][1]-r[13][i-1][1])<=.101)}
 for(let i=1;i<rows.length;i++){const a=rows[i-1],b=rows[i];assert.equal(a[14].at(-1),b[14][0]);assert.notEqual(a[14].at(-1),0);assert.deepEqual(a[13].at(-1),b[13][0]);assert.equal(a[16].at(-1),b[16][0]);}
 assert.equal(rows[0][16][0],0);assert.equal(rows.at(-1)[16].at(-1),0);assert.ok(rows[2][16].every(h=>h===5.12));
 const spur=row(257625432);assert.equal(spur[3],0);assert.equal(spur[14].at(-1),rows[0][14].at(-1));assert.equal(spur[16].at(-1),5.12);assert.equal(spur[16][0],0);for(let i=1;i<spur[13].length;i++)assert.ok(Math.abs(spur[16][i]-spur[16][i-1])/Math.hypot(spur[13][i][0]-spur[13][i-1][0],spur[13][i][1]-spur[13][i-1][1])<=.101);
});
const crossings=[[-1053.71316,-2636.71361],[-1042.67338,-2639.01927]];
test('upper and lower travel select their own continuous surfaces at the crossing',()=>{
 for(const [x,z] of crossings){
  const hits=gradeHits(city.structures,x,z),ground=city.index.isDrivable(x,z);
  assert.ok(ground);assert.equal(chooseDriveSurface(ground,hits,0).height,0);assert.equal(chooseDriveSurface(ground,hits,5.12).height,5.12);
 }
 let prior=0;
 for(const id of upper){const r=row(id);for(let i=1;i<r[13].length;i++){const a=r[13][i-1],b=r[13][i],n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.25);for(let j=1;j<=n;j++){const u=j/n,x=a[0]+(b[0]-a[0])*u,z=a[1]+(b[1]-a[1])*u,expect=r[16][i-1]+(r[16][i]-r[16][i-1])*u;const selected=chooseDriveSurface(city.index.isDrivable(x,z),gradeHits(city.structures,x,z,.08),prior);assert.ok(selected,'gap at '+id);assert.ok(Math.abs(selected.height-expect)<.4,id+': '+selected.height+' != '+expect);prior=selected.height}}}assert.ok(Math.abs(prior)<.1);
});
test('Windsor actual streamed route supports upper ride, lower road contact, and real motorcycle motion',async()=>{
 const mask=read('./public/ride/open-water.json'),routes={'/api/ride-city':GET,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>new Response(mask)};
 const previous=globalThis.fetch,abort=new AbortController();globalThis.fetch=p=>{const u=new URL(p,'http://test');return routes[u.pathname](new Request(u));};
 try{
  const stream=await createCityStream(abort.signal),g=stream.gradeStarts.find(s=>s.wayId===148319052);
  assert.ok(g);const spawn=await readySpawn(stream,{...g,id:'grade-148319052',name:g.label,nameKn:'',road:g.label,clearRun:g.span});
  for(let i=0;i<90;i++){stream.update(spawn.x,spawn.z,0,0,true);if(stream.buildingCoverage(spawn.x,spawn.z)==='loaded'&&stream.waterCoverage()==='loaded'&&stream.details.size)break;await new Promise(r=>setTimeout(r,15));}
  assert.equal(stream.buildingCoverage(spawn.x,spawn.z),'loaded');
  for(const [x,z] of crossings){for(const y of [0,5.12]){const contact=cityRideContact(stream,x,z,y);assert.equal(contact.blockedBy,null);assert.ok(Math.abs(contact.surface.height-y)<.05);}}
  let prior=0;for(const id of upper){const r=row(id);for(let i=1;i<r[13].length;i++){const a=r[13][i-1],b=r[13][i],n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.5);for(let j=1;j<=n;j++){const u=j/n,x=a[0]+(b[0]-a[0])*u,z=a[1]+(b[1]-a[1])*u,expect=r[16][i-1]+(r[16][i]-r[16][i-1])*u;const contact=cityRideContact(stream,x,z,prior);assert.equal(contact.blockedBy,null,id+' '+x+' '+z);assert.ok(Math.abs(contact.surface.height-expect)<.4);prior=contact.surface.height}}}
  const sim=await createMotorcycle({spawn,roadster:true,crashes:false,heightAt:(x,z,y)=>stream.citySurfaceAt(x,z,y,.5)?.height??y??0,movementContactAt:(x,z,y)=>cityRideContact(stream,x,z,y)});
  try{let state;for(let i=0;i<1600;i++){state=sim.update(1/120,{throttle:.45,brake:0,steer:0});assert.ok(!state.crashed);if(Math.hypot(state.x-spawn.x,state.z-spawn.z)>20)break;}assert.ok(Math.hypot(state.x-spawn.x,state.z-spawn.z)>20);assert.equal(state.rideSurface,'road');}finally{sim.dispose()}
 }finally{abort.abort();globalThis.fetch=previous;}
});
