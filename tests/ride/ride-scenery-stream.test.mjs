import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {createSceneryStream,validSceneryManifest,distanceToScenery} from '../../src/ride/scenery-stream.ts';

const root=new URL('./public/ride/',repositoryFixtureUrl);
const read=f=>fs.readFileSync(new URL(f,root));
const hash=b=>createHash('sha256').update(b).digest('hex');
const raw=read('world-west.json'),prime=read('world-west-stream.json');
const full=JSON.parse(raw),base=JSON.parse(prime),m=base.scenery;

test('streamed pack preserves each exact mapped footprint, source and ride graph',()=>{
 assert.ok(validSceneryManifest(m));
 assert.equal(m.sourceWorldSha256,hash(raw));
 const {scenery:ignored,buildings,...shared}=base;
 const {buildings:expected,...rest}=full;
 assert.deepEqual(shared,rest);
 assert.equal(m.initial,buildings.length);
 const key=b=>(b.sourceType??'way')+':'+b.id;
 const map=new Map(buildings.map(x=>[key(x),x]));
 for(const t of m.tiles){
  const rawTile=read('west-'+m.revision+'-'+t.id+'.json'),tile=JSON.parse(rawTile);
  assert.equal(rawTile.length,t.bytes);
  assert.equal(hash(rawTile),t.sha256);
  assert.equal(tile.id,t.id);
  assert.equal(tile.revision,m.revision);
  assert.equal(tile.buildings.length,t.count);
  for(const b of tile.buildings){
   assert.ok(!map.has(key(b)));
   assert.ok(b.rings.every(r=>r.every(([x,z])=>distanceToScenery(x,z,t.bounds)===0)));
   map.set(key(b),b);
  }
 }
 assert.equal(map.size,m.total);
 for(const b of expected)assert.deepEqual(map.get(key(b)),b);
 assert.ok(gzipSync(prime).length<gzipSync(raw).length*.52);
});

const struct=(id,x)=>({id,bounds:[x,0,x+10,10],count:1,bytes:100});
const mockManifest={version:1,revision:'aa0011223344',tileMeters:640,coreBounds:[-50,-50,50,50],
 tiles:[struct('0_0',0),struct('1_0',120),struct('2_0',240),struct('3_0',300),struct('9_0',3800)]};
const sample=(id,x)=>({version:1,revision:mockManifest.revision,id,buildings:[{id:88,height:4,rings:[[[x,0],[x+1,1],[x,1]]]}]});
const settle=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};

test('three workers start nearest first and do not fetch the rest of the city',async()=>{
 const pending=[],ready=[];
 const l=createSceneryStream(mockManifest,{read:(url,signal)=>new Promise(resolve=>pending.push({url,signal,resolve})),ready:t=>ready.push(t.id),remove:()=>{}});
 l.update(1,0,320);
 assert.equal(pending.length,3);
 assert.ok(pending[0].url.endsWith('-0_0.json'));
 pending[0].resolve(sample('0_0',0));await settle();
 assert.deepEqual(ready,['0_0']);
 assert.ok(pending[3].url.endsWith('-3_0.json'));
 assert.ok(!pending.some(p=>p.url.endsWith('-9_0.json')));
 l.dispose();
 for(const p of pending)p.resolve(null);
 await settle();
});

test('an old camera location cannot insert late assets; ready tiles release on travel',async()=>{
 const p=[],loaded=[],dropped=[];
 const l=createSceneryStream(mockManifest,{read:(url,signal)=>new Promise(resolve=>p.push({url,signal,resolve})),ready:t=>loaded.push(t.id),remove:id=>dropped.push(id)});
 l.update(1,0,300);
 p[0].resolve(sample('0_0',0));await settle();
 const old=p.slice(1);
 l.update(3800,0,300);
 assert.deepEqual(dropped,['0_0']);
 assert.ok(old.every(x=>x.signal.aborted));
 p[1].resolve(sample('1_0',120));p[2].resolve(sample('2_0',240));
 await settle();
 const far=p.find(x=>x.url.endsWith('-9_0.json'));
 assert.ok(far);
 far.resolve(sample('9_0',3800));await settle();
 assert.deepEqual(loaded,['0_0','9_0']);
 l.dispose();assert.deepEqual(dropped,['0_0','9_0']);
 for(const q of p)q.resolve(null);
 await settle();
});

test('wrong tile revisions fail safely, back off, and recover at the same location',async()=>{
 let now=0,attempts=0,loaded=0;
 const manifest={...mockManifest,tiles:[mockManifest.tiles[0]]};
 assert.ok(!validSceneryManifest({...manifest,tiles:[{...manifest.tiles[0],id:'../../else'}]}));
 const l=createSceneryStream(manifest,{now:()=>now,ready:()=>loaded++,remove:()=>{},read:async()=> {
  attempts++;return {...sample('0_0',0),revision:attempts===1?'different':mockManifest.revision};
 }});
 l.update(1,0,400);await settle();
 l.update(1,0,400);await settle();assert.equal(attempts,1);assert.equal(loaded,0);
 now=1201;l.update(1,0,400);await settle();
 assert.equal(attempts,2);assert.equal(loaded,1);l.dispose();
});
