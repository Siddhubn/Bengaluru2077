import {AtlasAccessExpired,isAtlasAccessExpired} from './atlas-access.js';
import {loadTileData} from './tile-data.js';

// Sector analytics can still request the source payload explicitly. The interactive map
// uses the streaming worker so decompression, JSON parsing and meshing stay off the UI.
export const getTile=(tile,version,signal)=>loadTileData(tile,version,document.baseURI,signal);
export class GeometryWorkerError extends Error {
  constructor(){super('Map geometry worker unavailable. Retry or reload the atlas.');this.name='GeometryWorkerError';}
}
export function workerClient(onEffects=()=>{},{protectedAtlas=false}={}) {
  let worker=null,counter=0;
  const pending=new Map();
  function retire(source){
    if(worker!==source)return;
    worker=null;
    source.onmessage=source.onerror=source.onmessageerror=null;
    source.terminate();
    for(const task of pending.values())task.reject(new GeometryWorkerError());
    pending.clear();
  }
  function restart(){
    if(worker)return true; // A normal tile retry must not interrupt healthy jobs.
    let source;
    try{source=new Worker(new URL('./atlas-stream-worker.js?v=nav2',import.meta.url),{type:'module'});}
    catch{return false;}
    worker=source;
    source.onerror=source.onmessageerror=()=>retire(source);
    source.onmessage=({data:out})=>{
      if(worker!==source)return;
      if(out.type==='effects'){onEffects(out.tile,out.effects);return;}
      const next=pending.get(out.id);pending.delete(out.id);
      if(next)out.error?next.reject(isAtlasAccessExpired(out)?new AtlasAccessExpired():new Error(out.error)):next.resolve(out);
    };
    return true;
  }
  restart();
  const load=(tile,version,signal,priority='auto')=>new Promise((resolve,reject)=>{
    if(signal.aborted)return reject(signal.reason);
    const source=worker;
    if(!source)return reject(new GeometryWorkerError());
    const id=++counter;
    const cleanup=()=>signal.removeEventListener('abort',aborted);
    const aborted=()=>{
      pending.delete(id);cleanup();reject(signal.reason);
      if(worker!==source)return;
      try{source.postMessage({type:'cancel',id});}catch{retire(source);}
    };
    signal.addEventListener('abort',aborted,{once:true});
    pending.set(id,{resolve:out=>{cleanup();resolve(out);},reject:e=>{cleanup();reject(e);}});
    try{source.postMessage({id,tile,version,priority,protectedAtlas});}catch{retire(source);}
  });
  load.restart=restart;
  load.unavailable=()=>!worker;
  return load;
}
