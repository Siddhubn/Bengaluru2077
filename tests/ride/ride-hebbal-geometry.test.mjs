import {repositoryFixtureUrl} from '../project-root.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {tsImport} from 'tsx/esm/api';
const {isHebbalMotorDeck,hebbalDeckSection,planHebbalBent}=await tsImport('./src/ride/hebbal-geometry.ts',repositoryFixtureUrl);

test('the pinned Hebbal road tile has 14 eligible existing motor deck pieces with ride profiles',()=>{
 const root=new URL('./data/ride-city/',repositoryFixtureUrl);
 const manifest=JSON.parse(readFileSync(new URL('manifest.json',root)));
 const t=manifest.tiles.find(t=>t.id==='-1_-14');
 const shard=readFileSync(new URL('streets-'+String(t.shard).padStart(2,'0')+'.bin',root));
 const raw=JSON.parse(gunzipSync(shard.subarray(t.offset,t.offset+t.bytes)));
 const eligible=raw.structures.filter(row=>isHebbalMotorDeck({id:row[0],className:row[1],kind:row[11]?'rail':'road',height:row[10]*5.6,motor:row[15]?.motor,sourceTag:row[15]?.tag}));
 assert.equal(eligible.length,14);
 assert.equal(eligible.filter(s=>s[16]).length,14);
 assert.equal(isHebbalMotorDeck({id:151675203,className:'trunk',kind:'road',height:5.6,motor:true,sourceTag:'layer'}),false);
 assert.equal(isHebbalMotorDeck({id:151675203,className:'trunk',kind:'rail',height:5.6,motor:true,sourceTag:'yes'}),false);
});
test('concrete beam remains within the original deck and follows explicit yaw/grade',()=>{
 const section=hebbalDeckSection(6.1);
 assert.equal(section.flange,3.05);
 assert.ok(section.web<section.flange&&section.shoulder<section.flange);
 assert.ok(section.underside<-.4);
 assert.equal(hebbalDeckSection(Number.NaN),null);
 assert.equal(hebbalDeckSection(-5),null);
 const solid=planHebbalBent(0,0,7,4,0,6.1,()=>true);
 assert.equal(solid.length,3);
 assert.equal(solid[0].center[0],0);
 assert.ok(solid[0].center[2]*solid[1].center[2]<0);
 assert.equal(solid[0].yaw,Math.PI/2);
 const cap=solid.at(-1);
 assert.ok(cap.center[1]+cap.dimensions[1]*.5<=7);
 assert.ok(cap.dimensions[0]<6.1);
 assert.equal(planHebbalBent(0,0,2,4,0,6.1,()=>true).length,0);
});
test('an obstructed shaft footprint cancels the entire bent rather than blocking traffic',()=>{
 const tested=[];
 const solids=planHebbalBent(0,0,7,4,0,6.1,(x,z,r)=>{tested.push([x,z,r]);return z>0;});
 assert.equal(tested.length,2);
 assert.ok(tested.every(p=>p[2]>.38));
 assert.deepEqual(solids,[]);
 assert.equal(planHebbalBent(0,0,7,0,4,3,()=>true).length,2);
});

test('Hebbal Lake uses its mapped multi-ring shoreline and does not fill the three islands',()=>{
 const data=JSON.parse(readFileSync(new URL('./src/ride/hebbal-landmarks.json',repositoryFixtureUrl)));
 assert.equal(data.lake.id,8754543);assert.equal(data.lake.version,3);
 assert.equal(data.lake.rings.length,4);assert.ok(data.lake.areaM2>170000);
 assert.ok(data.lake.rings.every(r=>r.length>=4));
 assert.deepEqual(data.places.map(s=>s.id),[54963084,148852231]);
});
