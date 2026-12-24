import {checkAtlasAccess} from './atlas-access.js';
// IndexedDB holds the original compressed response, not a second, inflated copy of every object.
const cacheVersion='b2077-atlas-compressed-v1';
const db=new Promise(resolve=>{
  try{
    const q=indexedDB.open(cacheVersion,1);
    q.onupgradeneeded=()=>q.result.createObjectStore('tiles');
    q.onsuccess=()=>resolve(q.result);q.onerror=q.onblocked=()=>resolve(null);
  }catch{resolve(null);}
});
async function read(key){
  const conn=await db;if(!conn)return null;
  return new Promise(resolve=>{
    try{
      const tx=conn.transaction('tiles'),r=tx.objectStore('tiles').get(key);
      tx.onabort=r.onerror=()=>resolve(null);r.onsuccess=()=>resolve(r.result??null);
    }catch{resolve(null);}
  });
}
async function write(key,bytes){
  const conn=await db;if(!conn)return;
  try{
    const store=conn.transaction('tiles','readwrite').objectStore('tiles');
    store.put(bytes,key);
    // Each map revision has only 14 tiles; discard prior revisions rather than keeping
    // stale duplicate files. A transient write failure does not affect the map.
    const q=store.getAllKeys();
    const version=key.split(':')[0]+':';
    q.onsuccess=()=>{for(const k of q.result)if(!k.startsWith(version))store.delete(k);};
  }catch{}
}
export async function loadTileData(tile,version,base,signal,{priority='auto'}={}){
  const key=String(version)+':'+tile.url;
  let bytes=await read(key);signal.throwIfAborted();
  const cached=bytes instanceof ArrayBuffer;
  if(!cached){
    const response=await fetch(new URL(tile.url,base),{signal:AbortSignal.any([signal,AbortSignal.timeout(16000)]),priority});
    checkAtlasAccess(response);
    if(!response.ok)throw new Error('Map HTTP '+response.status);
    bytes=await response.arrayBuffer();signal.throwIfAborted();
  }
  const a=new Uint8Array(bytes);
  let content;
  if(a[0]===0x1f&&a[1]===0x8b){
    if(typeof DecompressionStream!=='function')throw new Error('This browser cannot open compressed map data');
    content=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  }else content=new TextDecoder().decode(bytes);
  signal.throwIfAborted();
  const payload=JSON.parse(content);
  if(!Array.isArray(payload.elements??payload.features))throw new Error('Invalid map tile');
  if(!cached)void write(key,bytes);
  return {payload,cached,bytes:bytes.byteLength};
}
