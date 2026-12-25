import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeStreetTile} from '../../src/ride/city-stream.ts';
import {drawKrPuramLandmark,KR_PURAM_OWNER,KR_PURAM_WAYS,preserveKrPuramRailClearance,silkBoardCrosshead,silkBoardDisplayHeight,silkBoardRoad} from '../../src/ride/flyover-landmarks.ts';

const root=new URL('./data/ride-city/',repositoryFixtureUrl);
const read=path=>readFileSync(new URL(path,root));
const m=JSON.parse(read('manifest.json')), shards=[];
function load(id){
 const {shard,offset,bytes}=m.tiles.find(t=>t.id===id);
 const s=shards[shard]??=read('streets-'+String(shard).padStart(2,'0')+'.bin');
 return decodeStreetTile(JSON.parse(gunzipSync(s.subarray(offset,offset+bytes))),id,m);
}
test('KR Puram has one source-tile landmark, two cable planes and a protected railway main span',()=>{
 const mesh=[];
 assert.deepEqual(drawKrPuramLandmark('15_-6',(...q)=>mesh.push(q)),{pylons:0,stays:0});
 assert.equal(mesh.length,0);
 assert.deepEqual(drawKrPuramLandmark(KR_PURAM_OWNER,(...q)=>mesh.push(q)),{pylons:1,stays:40});
 assert.ok(mesh.length>200&&mesh.length<1550);
 assert.ok(mesh.flatMap(q=>q.slice(0,4)).flat().every(Number.isFinite));
 assert.ok(Math.max(...mesh.flatMap(q=>q.slice(0,4).map(p=>p[1])))>55);
 for(const id of KR_PURAM_WAYS){
  const road=load(KR_PURAM_OWNER).structures.find(r=>id===r.id);
  assert.ok(road?.profile?.every(Number.isFinite));
  assert.equal(preserveKrPuramRailClearance(id,8975,-3244),false);
  assert.equal(preserveKrPuramRailClearance(id,8868,-3185),true);
 }
 assert.equal(preserveKrPuramRailClearance(123,8975,-3244),true);
});

test('Silk Board uses existing yellow-line piers only when both independent lower decks share the bent',()=>{
 const tiles=['-1_10','0_10','1_10','2_10','3_10','4_10'].map(load);
 let shared=0;
 for(const t of tiles)for(const p of t.metro){
  const b=silkBoardCrosshead(p,t.structures.filter(silkBoardRoad));
  if(!b)continue;
  shared++;
  assert.equal(p.columns.length,1);
  assert.ok(b.center[1]>3&&b.center[1]+b.dimensions[1]<p.height-2);
  assert.ok([1299917515,1299917516].includes(p.track));
  assert.equal(silkBoardCrosshead({...p,track:513335365},t.structures),undefined);
  assert.equal(silkBoardCrosshead({...p,columns:[p.columns[0],p.columns[0]]},t.structures),undefined);
 }
 assert.ok(shared>=25, 'mapped section should produce visible shared crossheads');
});

test('Silk Board D visual height follows a joined source ramp, crossing above the Yellow Line without enabling it',()=>{
 const t=load('4_10'),a=t.structures.find(s=>s.id===1254771465),b=t.structures.find(s=>s.id===1351994264);
 assert.ok(a&&b&&!a.profile&&!b.profile);
 const [x,z]=a.points.at(-1);
 assert.deepEqual([x,z],b.points[0]);
 assert.equal(silkBoardDisplayHeight(a,x,a.height),silkBoardDisplayHeight(b,x,b.height));
 assert.equal(silkBoardDisplayHeight(a,3090,a.height),28);
 for(const crossing of [3027.20,3035.68,3064.30,3073.77])assert.equal(silkBoardDisplayHeight(a,crossing,a.height),28);
 const unrelated={...a,id:40696221};assert.equal(silkBoardDisplayHeight(unrelated,3090,5.6),5.6);
 assert.equal(silkBoardDisplayHeight({...a,profile:[0,5]},3090,5.6),5.6);
});
