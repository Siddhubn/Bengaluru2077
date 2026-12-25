import test from 'node:test';
import assert from 'node:assert/strict';
import {createImmutableTileReuse,TileReuseBusy} from '../../src/server/immutable-tile-reuse.ts';

const limits={maxEntries:3,maxBytes:12,maxPending:3,maxActive:1};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return {promise,resolve,reject}};

test('same versioned tile shares one pending load and then one ready value',async()=>{
 const cache=createImmutableTileReuse(limits),d=deferred();let loads=0;
 const load=()=>{loads++;return d.promise};
 const first=cache.get('a:v1',load),second=cache.get('a:v1',load);
 assert.equal(first,second);assert.equal(loads,1);assert.equal(cache.stats().active,1);
 d.resolve('abc');assert.deepEqual(await Promise.all([first,second]),['abc','abc']);
 assert.equal(await cache.get('a:v1',load),'abc');assert.equal(loads,1);
 assert.equal(await cache.get('a:v2',async()=>{loads++;return 'def'}),'def');
 assert.equal(loads,2);
 assert.equal(cache.stats().bytes,12);
});

test('bounded concurrency, distinct pending limit and joining existing queued work',async()=>{
 const cache=createImmutableTileReuse(limits),a=deferred(),b=deferred(),c=deferred();let starts=[];
 const p=cache.get('a',()=>{starts.push('a');return a.promise});
 const q=cache.get('b',()=>{starts.push('b');return b.promise});
 const r=cache.get('c',()=>{starts.push('c');return c.promise});
 assert.deepEqual(starts,['a']);assert.equal(cache.get('b',async()=>assert.fail('duplicate load')),q);
 assert.deepEqual(cache.stats(),{entries:0,bytes:0,pending:3,active:1,queued:2});
 await assert.rejects(cache.get('d',async()=>''),TileReuseBusy);
 a.resolve('a');await p;assert.deepEqual(starts,['a','b']);
 b.resolve('b');await q;assert.deepEqual(starts,['a','b','c']);
 c.resolve('c');await r;assert.equal(cache.stats().pending,0);
 assert.equal(await cache.get('d',async()=> 'd'),'d');
});

test('LRU bounds by count and text bytes and does not retain oversize bodies',async()=>{
 const cache=createImmutableTileReuse(limits);let loads=0;
 const read=key=>cache.get(key,async()=>{loads++;return key});
 await read('aa');await read('bb');await read('cc');await read('aa');
 assert.equal(loads,3);await read('d');assert.equal(cache.stats().entries,3);
 assert.equal(cache.stats().bytes,10);await read('bb');assert.equal(loads,5);
 assert.equal(await cache.get('huge',async()=> '1234567'),'1234567');
 const before=cache.stats();await cache.get('huge',async()=>{loads++;return '1234567'});
 assert.equal(loads,6);assert.deepEqual(cache.stats(),before);
 assert.ok(cache.stats().bytes<=limits.maxBytes);
});

test('rejected and synchronous failing loaders are not cached or stranded',async()=>{
 const cache=createImmutableTileReuse(limits),d=deferred();
 const p=cache.get('bad',()=>d.promise),q=cache.get('good',async()=> 'ok');
 d.reject(Error('unavailable'));await assert.rejects(p,/unavailable/);assert.equal(await q,'ok');
 assert.equal(cache.stats().pending,0);assert.equal(await cache.get('bad',async()=> 'new'),'new');
 await assert.rejects(cache.get('sync',()=>{throw Error('sync')}),/sync/);
 assert.equal(cache.stats().pending,0);assert.equal(await cache.get('sync',async()=> 'ok'),'ok');
});

test('actual packed building route reads a repeated immutable tile once, with byte-identical private responses and recoverable shard errors',async()=>{
 const fs=await import('node:fs/promises'),{syncBuiltinESMExports}=await import('node:module');
 const fsp=fs.default,original=fsp.open;let opens=0,fail=false;
 fsp.open=async(path,...args)=>{
  if(typeof path==='string'&&path.includes('/data/city-buildings/footprints-')){
   opens++;if(fail)throw Error('local fixture shard unavailable');
  }
  return original(path,...args);
 };
 syncBuiltinESMExports();
 try{
  const {GET}=await import('../../src/app/api/buildings/route.ts?immutable-reuse-integration=1');
  const url='http://local/api/buildings?tile=0_0';
  const responses=await Promise.all(Array.from({length:20},()=>GET(new Request(url))));
  assert.equal(opens,1);
  const etag=responses[0].headers.get('ETag');
  const bodies=await Promise.all(responses.map(async r=>{
   assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'private, no-store, max-age=0');
   assert.equal(r.headers.get('Vercel-CDN-Cache-Control'),'no-store');assert.equal(r.headers.get('ETag'),etag);
   return r.text();
  }));
  assert.ok(bodies.every(b=>b===bodies[0]));assert.equal(JSON.parse(bodies[0]).id,'0_0');
  const revalidated=await GET(new Request(url,{headers:{'If-None-Match':etag}}));
  assert.equal(revalidated.status,304);assert.equal(await revalidated.text(),'');assert.equal(opens,1);
  const warm=await GET(new Request(url));assert.equal(await warm.text(),bodies[0]);assert.equal(opens,1);
  fail=true;
  const other='http://local/api/buildings?tile=1_0';
  const unavailable=await GET(new Request(other));assert.equal(unavailable.status,503);
  assert.equal(unavailable.headers.get('Cache-Control'),'private, no-store, max-age=0');
  fail=false;
  const recovered=await GET(new Request(other));assert.equal(recovered.status,200);
  assert.equal(JSON.parse(await recovered.text()).id,'1_0');assert.equal(opens,3);
 }finally{fsp.open=original;syncBuiltinESMExports();}
});
