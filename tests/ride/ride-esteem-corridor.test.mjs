import {repositoryFixtureUrl} from '../project-root.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {GET} from '../../src/app/api/ride-city/route.ts';
import {decodeStreetTile} from '../../src/ride/city-stream.ts';
import {chooseDriveSurface,gradeHits} from '../../src/ride/grade-contact.ts';

const root=new URL('./data/ride-city/',repositoryFixtureUrl);
const overlay=JSON.parse(readFileSync(new URL('esteem-corridor.json',root)));
const index=JSON.parse(readFileSync(new URL('manifest.json',root)));
const req=(tile,headers={})=>new Request('http://local.test/api/ride-city'+(tile?'?tile='+tile:''),{headers});
const tileRows=new Map(index.tiles.map(t=>[t.id,t]));
function pinnedTile(id) {
 const {shard,offset,bytes}=tileRows.get(id);
 const data=readFileSync(new URL('streets-'+String(shard).padStart(2,'0')+'.bin',root));
 return JSON.parse(gunzipSync(data.subarray(offset,offset+bytes)));
}
const data=Promise.all(Object.keys(overlay.tiles).map(async id=>{
 const response=await GET(req(id));
 assert.equal(response.status,200,id);
 return [id,await response.json(),response.headers.get('etag')];
}));

test('Esteem revision is served with starts, cache validators, and unrelated map tiles intact',async()=>{
 const response=await GET(req());
 assert.equal(response.status,200);
 const {gradeStarts}=await response.json();
 assert.deepEqual(gradeStarts.slice(0,index.gradeStarts.length),index.gradeStarts);
 assert.deepEqual(gradeStarts.slice(index.gradeStarts.length,index.gradeStarts.length+overlay.starts.length),overlay.starts);
 for(const [id,tile,etag] of await data){
  assert.notEqual(etag,'"'+tileRows.get(id).sha256+'"');
  assert.equal((await GET(req(id,{'If-None-Match':etag}))).status,304);
  const raw=pinnedTile(id);
  assert.deepEqual(tile.roads.slice(0,raw.roads.length),raw.roads);
  assert.deepEqual(tile.walk,raw.walk);
  assert.deepEqual(tile.land,raw.land);
  assert.deepEqual(tile.signals,raw.signals);
  const patched=new Set(overlay.tiles[id].grades.map(p=>p[0]));
  for(let i=0;i<raw.structures.length;i++)
   if(!patched.has(i))assert.deepEqual(tile.structures[i],raw.structures[i]);
 }
 const untouched=(await GET(req('-10_-1')));
 assert.equal(untouched.headers.get('etag'),'"'+tileRows.get('-10_-1').sha256+'"');
 assert.deepEqual(await untouched.json(),pinnedTile('-10_-1'));
});

const key=(point,node)=>JSON.stringify([point,node]);
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
test('both Esteem Mall decks continuously rise and fall to separate directed OSM road portals',async()=>{
 const tiles=(await data).map(([id,raw])=>decodeStreetTile(raw,id,index));
 const roads=tiles.flatMap(t=>t.roads),structures=tiles.flatMap(t=>t.structures);
 assert.equal(new Set(roads.filter(r=>Object.values(overlay.tiles).some(t=>t.roads.find(rr=>rr[0]===r.id))).map(r=>r.id)).size,9);
 for(const {wayId,nodeId,x,z} of overlay.starts){
  const incoming=new Set(),outgoing=new Set();
  for(const road of roads){
   const {points,nodeIds,oneway}=road;
   for(let i=0;i<points.length;i++){
    if(nodeIds[i]){
     if((i>0&&oneway!==-1)||(i<points.length-1&&oneway!==1))incoming.add(key(points[i],nodeIds[i]));
     if((i>0&&oneway!==1)||(i<points.length-1&&oneway!==-1))outgoing.add(key(points[i],nodeIds[i]));
    }
   }
  }
  const parts=structures.filter(r=>r.id===wayId);
  const pending=new Map(parts.map(p=>[key(p.points[0],p.nodeIds[0]),p]));
  const start=key([x,z],nodeId);
  assert.ok(incoming.has(start),String(wayId));
  let cursor=start,previous=0,peak=0,metres=0;
  while(pending.has(cursor)){
   const p=pending.get(cursor);
   pending.delete(cursor);
   assert.equal(p.oneway,1);
   assert.equal(p.profile[0],previous);
   for(let i=1;i<p.points.length;i++){
    const a=p.points[i-1],b=p.points[i];
    const h=(p.profile[i]+p.profile[i-1])/2;
    const run=dist(a,b);
    assert.ok(Math.abs(p.profile[i]-p.profile[i-1])<=run*.10+.0011);
    const [mx,mz]=[(a[0]+b[0])/2,(a[1]+b[1])/2];
    const hits=gradeHits([p],mx,mz);
    const surface=chooseDriveSurface(false,hits,h);
    assert.equal(surface?.grade?.road.id,wayId);
    assert.ok(Math.abs(surface.height-h)<.001);
    if(h>2)assert.equal(chooseDriveSurface(true,hits,0)?.height,0);
    metres+=run;
    peak=Math.max(peak,h);
   }
   previous=p.profile.at(-1);
   cursor=key(p.points.at(-1),p.nodeIds.at(-1));
  }
  assert.equal(previous,0);
  assert.equal(pending.size,0);
  assert.notEqual(cursor,start);
  assert.ok(outgoing.has(cursor),String(wayId));
  if([369868961,369845099].includes(wayId)){
   assert.ok(metres>3800);
   assert.equal(peak,6);
  }
 }
});
