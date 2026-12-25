import {repositoryFixtureUrl} from '../project-root.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {GET} from '../../src/app/api/ride-city/route.ts';
import {applyUnderpassGap,underpassGap} from '../../src/ride/underpass-gap-overlay.ts';
import {decodeStreetTile,createCityStream,readySpawn} from '../../src/ride/city-stream.ts';
import {gradeHits,chooseDriveSurface} from '../../src/ride/grade-contact.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';
import {cityRideContact} from '../../src/ride/city-ride-contact.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';

const base=new URL('./data/ride-city/',repositoryFixtureUrl);
const read=file=>readFileSync(new URL(file,base));
const index=JSON.parse(read('manifest.json'));
const rows=new Map(index.tiles.map(t=>[t.id,t]));
const req=(id,headers={})=>new Request('http://local.test/api/ride-city'+(id?'?tile='+id:''),{headers});
const key=(p,n)=>JSON.stringify([p,n]),dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function pinned(id){
 const t=rows.get(id),data=read('streets-'+String(t.shard).padStart(2,'0')+'.bin');
 return JSON.parse(gunzipSync(data.subarray(t.offset,t.offset+t.bytes)));
}
const loaded=Promise.all(Object.keys(underpassGap.tiles).map(async id=>{
 const response=await GET(req(id));assert.equal(response.status,200,id);
 return [id,await response.json(),response.headers.get('etag')];
}));
test('supplementary index is source traced, rejects mismatched rows and preserves existing tile data',async()=>{
 const response=await GET(req());assert.equal(response.status,200);
 const manifest=await response.json();
 assert.deepEqual(manifest.gradeStarts.slice(0,index.gradeStarts.length),index.gradeStarts);
 for(const s of underpassGap.starts)assert.deepEqual(manifest.gradeStarts.find(r=>r.wayId===s.wayId),s);
 for(const s of underpassGap.starts)assert.equal(manifest.gradeStarts.filter(r=>r.wayId===s.wayId).length,1);
 assert.equal(underpassGap.starts.length,10);
 assert.equal(Object.keys(underpassGap.audit).length,33);
 assert.equal(Object.values(underpassGap.audit).filter(r=>r==='profiled').length,10);
 for(const [id,raw,etag] of await loaded){
  const prior=pinned(id),patch=underpassGap.tiles[id];
  const expected=applyUnderpassGap(prior,id);
  assert.equal(JSON.stringify(raw.roads),JSON.stringify(expected.roads));
  // Another independent grade overlay can legitimately profile other original
  // structure rows in this same tile. Verify our exact affected rows here,
  // and the pure overlay preservation invariant separately.
  for(const g of patch.grades)assert.ok(raw.structures.some(r=>JSON.stringify(r)===JSON.stringify(expected.structures[g.index])));
  for(const e of patch.roads)assert.ok(raw.structures.some(r=>JSON.stringify(r)===JSON.stringify(e.ramp)));
  assert.notEqual(etag,'"'+rows.get(id).sha256+'"');
  assert.equal((await GET(req(id,{'If-None-Match':etag}))).status,304);
  for(const k of ['walk','signals','land'])assert.equal(JSON.stringify(raw[k]),JSON.stringify(prior[k]));
  const roads=new Set(patch.roads.map(p=>p.index)),grades=new Set(patch.grades.map(p=>p.index));
  for(const [i,r] of prior.roads.entries())if(!roads.has(i))assert.ok(raw.roads.some(x=>JSON.stringify(x)===JSON.stringify(r)),id+':'+i);
  for(const [i,r] of prior.structures.entries())if(!grades.has(i))assert.equal(JSON.stringify(expected.structures[i]),JSON.stringify(r));
  const copy=structuredClone(prior);
  if(patch.roads.length)copy.roads[patch.roads[0].index][2]+=1;
  else copy.structures[patch.grades[0].index][2]+=1;
  assert.throws(()=>applyUnderpassGap(copy,id));
 }
 // An adjacent unrelated tile keeps its original ETag and bytes.
 const other='-10_-1',untouched=await GET(req(other));
 assert.deepEqual(await untouched.json(),pinned(other));
 assert.equal(untouched.headers.get('etag'),'"'+rows.get(other).sha256+'"');
});

test('all ten directed source corridors are continuous across grade and tile seams with safe modeled slopes',async()=>{
 const tiles=(await loaded).map(([id,raw])=>decodeStreetTile(raw,id,index));
 const roads=tiles.flatMap(t=>t.roads),structures=tiles.flatMap(t=>t.structures);
 for(const start of underpassGap.starts){
  const coverage=underpassGap.coverage.find(c=>c.wayId===start.wayId);
  const ids=new Set([start.wayId,...coverage.entryWays,...coverage.exitWays]);
  const parts=structures.filter(s=>ids.has(s.id)&&s.profile);
  const outgoing=new Map(parts.map(p=>[key(p.points[0],p.nodeIds[0]),p]));
  const initial=key([start.x,start.z],start.nodeId);let cursor=initial,height=0,n=0,covered=0,span=0;
  assert.ok(roads.some(r=>r.oneway===1&&ids.has(r.id)&&key(r.points.at(-1),r.nodeIds.at(-1))===initial),start.wayId);
  while(outgoing.has(cursor)){
   const row=outgoing.get(cursor);outgoing.delete(cursor);n++;
   assert.equal(row.oneway,1);assert.equal(row.level,-1);assert.equal(row.profile[0],height);
   assert.equal(row.points.length,row.profile.length);assert.equal(row.nodeIds.length,row.points.length);
   for(let i=1;i<row.points.length;i++){
    const a=row.points[i-1],b=row.points[i],d=dist(a,b),h=(row.profile[i]+row.profile[i-1])/2;
    assert.ok(d>0);assert.ok(Math.abs(row.profile[i]-row.profile[i-1])<=d*.1+.0021);
    assert.ok(h<=0&&h>=-4.75);
    const hits=gradeHits([row],(a[0]+b[0])/2,(a[1]+b[1])/2);
    const surface=chooseDriveSurface(false,hits,h);
    assert.equal(surface?.grade?.road.id,row.id);assert.ok(Math.abs(surface.height-h)<.001);
    if(h<-2)assert.equal(chooseDriveSurface(true,hits,0)?.height,0);
    if(row.sourceTag==='yes'){assert.equal(h,-4.75);covered++;}
    span+=d;
   }
   height=row.profile.at(-1);
   cursor=key(row.points.at(-1),row.nodeIds.at(-1));
  }
  assert.ok(n>=3);assert.ok(covered);assert.equal(height,0);assert.equal(outgoing.size,0);
  assert.ok(Math.abs(span-start.span)<1.1);
  assert.ok(roads.some(r=>r.oneway===1&&ids.has(r.id)&&key(r.points[0],r.nodeIds[0])===cursor),start.wayId);
 }
});

test('new starts use the real streamed routes; entry and recovery remain rideable',async()=>{
 const mask=readFileSync(new URL('./public/ride/open-water.json',repositoryFixtureUrl));
 const routes={'/api/ride-city':GET,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>new Response(mask)};
 const priorFetch=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=p=>{const u=new URL(p,'http://test');return routes[u.pathname](new Request(u));};
 try{
  const city=await createCityStream(abort.signal);
  // Both directions at all five locations, including the actual streamed
  // scene entry (not a synthetic geometry fixture).
  for(const s of underpassGap.starts){
   const raw={...s,id:'grade-'+s.wayId,name:s.label,nameKn:'',road:s.label,clearRun:0};
   const spawn=await readySpawn(city,raw);
   assert.ok(dist([spawn.x,spawn.z],[s.x,s.z])<.05,s.label);
   for(let i=0;i<80;i++){
    city.update(spawn.x,spawn.z,spawn.heading,0,true);
    if(city.buildingCoverage(spawn.x,spawn.z)==='loaded'&&city.waterCoverage()==='loaded'&&city.details.size)break;
    await new Promise(r=>setTimeout(r,15));
   }
   assert.equal(city.buildingCoverage(spawn.x,spawn.z),'loaded');
   const sim=await createMotorcycle({spawn,roadster:true,crashes:false,heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.5)?.height??y??0,
    movementContactAt:(x,z,y)=>cityRideContact(city,x,z,y)});
   try{
    let state;
    for(let i=0;i<1000;i++){
     state=sim.update(1/120,{throttle:.55,brake:0,steer:0});
     assert.ok(!state.crashed,s.label);
     if(Math.hypot(state.x-spawn.x,state.z-spawn.z)>12)break;
    }
    assert.ok(Math.hypot(state.x-spawn.x,state.z-spawn.z)>12,s.label+': '+JSON.stringify(state));
    const recovered=sim.recoverHere();
    assert.ok(Math.hypot(recovered.x-state.x,recovered.z-state.z)<1,s.label);
    for(let i=0;i<220;i++)state=sim.update(1/120,{throttle:0,brake:0,steer:0,reverse:1});
    assert.ok(state.reversing&&Math.hypot(state.x-recovered.x,state.z-recovered.z)>.3,s.label);
   }finally{sim.dispose();}
  }
 }finally{abort.abort();globalThis.fetch=priorFetch;}
});
