import {checkAtlasAccess} from './atlas-access.js';
// IndexedDB holds the original compressed response, not a second, inflated copy of every object.
const cacheVersion='b2077-atlas-compressed-v1',CACHE_TIMEOUT=1000,TILE_TIMEOUT=16000;
const db=new Promise(resolve=>{
  let settled=false;
  const finish=conn=>{if(settled){conn?.close?.();return;}settled=true;clearTimeout(timer);resolve(conn);};
  const timer=setTimeout(()=>finish(null),CACHE_TIMEOUT);
  try{
    const q=indexedDB.open(cacheVersion,1);
    q.onupgradeneeded=()=>q.result.createObjectStore('tiles');
    q.onsuccess=()=>{const conn=q.result;conn.onversionchange=()=>conn.close();finish(conn);};
    q.onerror=q.onblocked=()=>finish(null);
  }catch{finish(null);}
});
// Race the entire operation, including the body/decompression, against abort
// and deadline. Even a browser/storage operation that ignores abort cannot
// hold an Atlas job forever.
async function bounded(parent,run,ms){
  parent.throwIfAborted();
  const controller=new AbortController(),abort=()=>controller.abort(parent.reason);
  parent.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(()=>controller.abort(new Error('Map request timed out')),ms);
  let listener;
  const canceled=new Promise((_,reject)=>{
    listener=()=>reject(controller.signal.reason);
    controller.signal.addEventListener('abort',listener,{once:true});
  });
  try{
    const result=await Promise.race([run(controller.signal),canceled]);
    controller.signal.throwIfAborted();return result;
  }finally{
    clearTimeout(timer);parent.removeEventListener('abort',abort);controller.signal.removeEventListener('abort',listener);
    controller.abort();
  }
}
async function optional(signal,run){
  try{return await bounded(signal,run,CACHE_TIMEOUT);}
  catch(error){signal.throwIfAborted();return null;}
}
function read(key,signal){
  return optional(signal,async child=>{
    const conn=await db;child.throwIfAborted();if(!conn)return null;
    return new Promise(resolve=>{
      try{
        const tx=conn.transaction('tiles'),r=tx.objectStore('tiles').get(key);
        tx.onabort=r.onerror=()=>resolve(null);r.onsuccess=()=>resolve(r.result??null);
      }catch{resolve(null);}
    });
  });
}
function evict(key,signal){
  return optional(signal,async child=>{
    const conn=await db;child.throwIfAborted();if(!conn)return null;
    return new Promise(resolve=>{
      try{
        const tx=conn.transaction('tiles','readwrite');
        tx.oncomplete=tx.onabort=tx.onerror=()=>resolve(null);
        tx.objectStore('tiles').delete(key);
      }catch{resolve(null);}
    });
  });
}
async function write(key,bytes,prune,signal){
  const conn=await db;if(!conn||signal.aborted)return;
  try{
    const store=conn.transaction('tiles','readwrite').objectStore('tiles');
    store.put(bytes,key);
    // Ordinary network fills keep the existing revision cleanup. Repairing
    // one corrupt entry must not clear any unrelated or other-revision key.
    if(prune){
      const q=store.getAllKeys(),version=key.split(':')[0]+':';
      q.onsuccess=()=>{for(const k of q.result)if(typeof k==='string'&&!k.startsWith(version))store.delete(k);};
    }
  }catch{}
}
function validate(payload,tile){
  const rows=payload?.elements??payload?.features;
  if(!Array.isArray(rows))throw Error('Invalid map tile');
  if(Number.isInteger(tile.features)&&rows.length!==tile.features)throw Error('Map tile feature count mismatch');
  if(Array.isArray(tile.bbox)&&(!Array.isArray(payload.bbox)||payload.bbox.length!==tile.bbox.length||
    !tile.bbox.every((n,i)=>Number.isFinite(payload.bbox[i])&&Math.abs(payload.bbox[i]-n)<1e-7)))throw Error('Map tile bounds mismatch');
  // The geometry worker supports both packed elements and legacy feature
  // arrays. Reject broken container shapes without discarding valid records.
  for(const row of rows){
    if(!row||typeof row!=='object'||Array.isArray(row))throw Error('Invalid map tile record');
    const shape=row.geometry??row.points,holes=row.holes;
    if(shape!=null&&(!Array.isArray(shape)||shape.some(p=>!p||typeof p!=='object')))throw Error('Invalid map tile geometry');
    if(holes!=null&&(!Array.isArray(holes)||holes.some(r=>!Array.isArray(r)||r.some(p=>!p||typeof p!=='object'))))throw Error('Invalid map tile holes');
  }
  return payload;
}
async function decode(bytes,tile,signal){
  signal.throwIfAborted();
  const a=new Uint8Array(bytes);
  let content;
  if(a[0]===0x1f&&a[1]===0x8b){
    if(typeof DecompressionStream!=='function')throw new Error('This browser cannot open compressed map data');
    content=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  }else content=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  signal.throwIfAborted();
  return validate(JSON.parse(content),tile);
}
export async function loadTileData(tile,version,base,signal,{priority='auto'}={}){
  const key=String(version)+':'+tile.url;
  let bytes=await read(key,signal),repair=false;signal.throwIfAborted();
  if(bytes!==null){
    // Lack of a browser feature is not evidence that otherwise valid cached
    // gzip bytes are corrupt; a network copy would need the same decoder.
    if(bytes instanceof ArrayBuffer&&typeof DecompressionStream!=='function'){
      const header=new Uint8Array(bytes);
      if(header[0]===0x1f&&header[1]===0x8b)throw Error('This browser cannot open compressed map data');
    }
    try{
      if(!(bytes instanceof ArrayBuffer))throw Error('Invalid cached map bytes');
      const payload=await bounded(signal,child=>decode(bytes,tile,child),TILE_TIMEOUT);
      return {payload,cached:true,bytes:bytes.byteLength};
    }catch(error){
      signal.throwIfAborted();repair=true;
      await evict(key,signal); // Only this revision/URL; one network attempt follows.
    }
  }
  const fresh=await bounded(signal,async child=>{
    const response=await fetch(new URL(tile.url,base),{signal:child,priority});
    checkAtlasAccess(response);
    if(!response.ok)throw new Error('Map HTTP '+response.status);
    const data=await response.arrayBuffer();
    return {data,payload:await decode(data,tile,child)};
  },TILE_TIMEOUT);
  signal.throwIfAborted();
  void write(key,fresh.data,!repair,signal);
  return {payload:fresh.payload,cached:false,bytes:fresh.data.byteLength};
}
