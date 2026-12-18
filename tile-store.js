const db = new Promise(resolve=>{
  try{
    const req=indexedDB.open('b2077-atlas',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('tiles');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=req.onblocked=()=>resolve(null);
  }catch {resolve(null);}
});
async function read(key) {
  const d=await db;
  if(!d)return null;
  return new Promise(resolve=>{const r=d.transaction('tiles').objectStore('tiles').get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>resolve(null);});
}
async function write(key,payload) {
  const d=await db;if(!d)return;
  try{
    const tx=d.transaction('tiles','readwrite'), store=tx.objectStore('tiles');
    store.put(payload,key);
    const req=store.getAllKeys();
    req.onsuccess=()=>req.result.filter(k=>k!==key).slice(0,Math.max(0,req.result.length-22)).forEach(k=>store.delete(k));
  }catch { /* optional offline cache */ }
}
export async function getTile(tile,version,signal) {
  const key=version+':'+tile.url;
  const existing=await read(key);signal.throwIfAborted();
  if(existing)return {payload:existing,cached:true};
  const response=await fetch(new URL(tile.url,document.baseURI),{signal:AbortSignal.any([signal,AbortSignal.timeout(16000)])});
  if(!response.ok)throw new Error('Map HTTP '+response.status);
  const bytes=new Uint8Array(await response.arrayBuffer());signal.throwIfAborted();
  let decoded;
  if(bytes[0]===0x1f && bytes[1]===0x8b){
    if(typeof DecompressionStream!=='function')throw new Error('This browser cannot open compressed map data');
    decoded=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  }else decoded=new TextDecoder().decode(bytes);
  const payload=JSON.parse(decoded);signal.throwIfAborted();
  if(!Array.isArray(payload.elements??payload.features))throw new Error('Invalid map tile');
  void write(key,payload);
  return {payload,cached:false};
}
export function workerClient() {
  const worker=new Worker(new URL('./geometry-worker.js',import.meta.url),{type:'module'});
  const pending=new Map();let counter=0,failed=false;
  worker.onerror=()=>{failed=true;for (const task of pending.values()) task.reject(new Error('Map geometry worker failed'));pending.clear();};
  worker.onmessage=({data:out})=>{
    const next=pending.get(out.id);pending.delete(out.id);
    if(next)out.error?next.reject(new Error(out.error)):next.resolve(out);
  };
  return (payload,signal)=>new Promise((resolve,reject)=>{
    if(failed)return reject(new Error('Map geometry worker unavailable'));
    if(signal.aborted)return reject(signal.reason);
    const id=++counter;
    const aborted=()=>{pending.delete(id); reject(signal.reason);};
    signal.addEventListener('abort',aborted,{once:true});
    const cleanup=()=>signal.removeEventListener('abort',aborted);
    pending.set(id,{resolve:out=>{cleanup();resolve(out);},reject:e=>{cleanup();reject(e);}});
    worker.postMessage({id,payload});
  });
}
