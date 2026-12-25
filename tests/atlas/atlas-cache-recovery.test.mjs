import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
const tile={id:'central',url:'tile-central.json.gz',bbox:[1,2,3,4],features:1};
const payload={bbox:tile.bbox,elements:[{id:1,type:'node',lat:2,lon:3,tags:{}}]};
const bytes=value=>new TextEncoder().encode(typeof value==='string'?value:JSON.stringify(value)).buffer;
const zipped=value=>Uint8Array.from(gzipSync(JSON.stringify(value))).buffer;
const key='v1:'+tile.url,other='v2:tile-other.json.gz';
const tick=()=>new Promise(r=>setTimeout(r,0));
let seq=0;
async function fixture(t,{initial=new Map(),deny=false,holdRead=false,fetcher=async()=>new Response(zipped(payload))}={}){
 const oldDB=globalThis.indexedDB,oldFetch=globalThis.fetch,deleted=[],writes=[],calls=[];
 const index={open(){
   if(deny)throw Error('Storage denied');
   const q={result:{close(){},transaction(){
     const tx={objectStore(){return {
       get(k){const r={result:initial.get(k)};if(!holdRead)queueMicrotask(()=>r.onsuccess?.());return r;},
       delete(k){deleted.push(k);initial.delete(k);queueMicrotask(()=>tx.oncomplete?.());},
       put(v,k){writes.push(k);initial.set(k,v);queueMicrotask(()=>tx.oncomplete?.());},
       getAllKeys(){const r={result:[...initial.keys()]};queueMicrotask(()=>r.onsuccess?.());return r;}
     };}};return tx;
   }}};
   queueMicrotask(()=>q.onsuccess?.());return q;
 }};
 globalThis.indexedDB=index;globalThis.fetch=(url,opts)=>{calls.push({url:String(url),signal:opts.signal});return fetcher(url,opts,calls.length);};
 t.after(()=>{if(oldDB===undefined)delete globalThis.indexedDB;else globalThis.indexedDB=oldDB;globalThis.fetch=oldFetch;});
 const {loadTileData}=await import('../../atlas/tile-data.js?cache-recovery-'+(++seq));
 const load=(signal=new AbortController().signal)=>loadTileData(tile,'v1','https://fixture.invalid/atlas/',signal);
 return {load,initial,deleted,writes,calls};
}
test('corrupt gzip, invalid JSON and wrong tile payload each evict one key and recover the healthy source',async t=>{
 for(const [name,bad] of [['gzip',new Uint8Array([0x1f,0x8b,0,0]).buffer],['json',bytes('{broken')],['wrong bounds',bytes({...payload,bbox:[5,6,7,8]})],['wrong count',bytes({...payload,elements:[]})],['invalid record',bytes({...payload,elements:[null]})]]){
  await t.test(name,async tt=>{
   const f=await fixture(tt,{initial:new Map([[key,bad],[other,bytes('unrelated')]])});
   const r=await f.load();await tick();
   assert.equal(r.cached,false);assert.deepEqual(r.payload,payload);assert.deepEqual(f.deleted,[key]);assert.deepEqual(f.writes,[key]);assert.equal(f.calls.length,1);
   assert.ok(f.initial.has(other),'unrelated revision preserved during recovery');
   const cached=await f.load();assert.equal(cached.cached,true);assert.deepEqual(cached.payload,payload);assert.equal(f.calls.length,1);
  });
 }
});
test('invalid fresh download surfaces an error and never persists invalid data; next explicit retry can recover',async t=>{
 const f=await fixture(t,{initial:new Map([[key,bytes('bad')]]),fetcher:async(_url,_opts,n)=>new Response(n===1?bytes({...payload,bbox:[9,9,9,9]}):zipped(payload))});
 await assert.rejects(f.load(),/bounds mismatch/);assert.equal(f.calls.length,1);assert.deepEqual(f.deleted,[key]);assert.deepEqual(f.writes,[]);
 assert.equal((await f.load()).cached,false);await tick();assert.equal(f.calls.length,2);assert.deepEqual(f.writes,[key]);
});
test('healthy cache avoids fetch; storage denial uses network without blocking or writing',async t=>{
 await t.test('healthy',async tt=>{
  const f=await fixture(tt,{initial:new Map([[key,zipped(payload)]])});
  assert.equal((await f.load()).cached,true);assert.equal(f.calls.length,0);assert.deepEqual(f.deleted,[]);
 });
 await t.test('denied',async tt=>{
  const f=await fixture(tt,{deny:true});
  assert.equal((await f.load()).cached,false);assert.equal(f.calls.length,1);assert.deepEqual(f.writes,[]);
 });
});
test('caller abort during a held cache read or download never evicts/writes/falls through',async t=>{
 await t.test('cache read',async tt=>{
  const f=await fixture(tt,{holdRead:true,initial:new Map([[key,bytes('bad')]])});
  const c=new AbortController(),p=f.load(c.signal);await tick();c.abort();
  await assert.rejects(p,e=>e.name==='AbortError');assert.deepEqual(f.deleted,[]);assert.equal(f.calls.length,0);assert.deepEqual(f.writes,[]);
 });
 await t.test('download',async tt=>{
  const f=await fixture(tt,{fetcher:async()=>new Promise(()=>{})});
  const c=new AbortController(),p=f.load(c.signal);await tick();c.abort();
  await assert.rejects(p,e=>e.name==='AbortError');assert.ok(f.calls[0].signal.aborted);assert.deepEqual(f.writes,[]);
 });
});
test('protected access expiry during corrupt cache repair is never swallowed or retried',async t=>{
 const f=await fixture(t,{initial:new Map([[key,bytes('bad')]]),fetcher:async()=>new Response(null,{status:401})});
 await assert.rejects(f.load(),e=>e.code==='atlas-access-expired');assert.equal(f.calls.length,1);assert.deepEqual(f.writes,[]);
});

test('an indefinitely blocked cache read cannot stall a healthy network load',async t=>{
 const f=await fixture(t,{holdRead:true});
 const before=performance.now();assert.equal((await f.load()).cached,false);
 assert.ok(performance.now()-before<3000);assert.equal(f.calls.length,1);
});
test('a browser without a gzip decoder does not evict otherwise healthy compressed cache data',async t=>{
 const f=await fixture(t,{initial:new Map([[key,zipped(payload)]])});
 const old=globalThis.DecompressionStream;globalThis.DecompressionStream=undefined;
 try{await assert.rejects(f.load(),/cannot open compressed map data/);assert.deepEqual(f.deleted,[]);assert.equal(f.calls.length,0);}
 finally{globalThis.DecompressionStream=old;}
});
