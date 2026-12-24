import {AtlasAccessExpired,isAtlasAccessExpired} from './atlas-access.js';
import {loadTileData} from './tile-data.js';

// Sector analytics can still request the source payload explicitly. The interactive map
// uses the streaming worker so decompression, JSON parsing and meshing stay off the UI.
export const getTile=(tile,version,signal)=>loadTileData(tile,version,document.baseURI,signal);
export function workerClient(onEffects=()=>{},{protectedAtlas=false}={}) {
  const worker=new Worker(new URL('./atlas-stream-worker.js?v=nav2',import.meta.url),{type:'module'});
  const pending=new Map();let counter=0,failed=false;
  worker.onerror=()=>{failed=true;for(const task of pending.values())task.reject(new Error('Map geometry worker failed'));pending.clear();};
  worker.onmessage=({data:out})=>{
    if(out.type==='effects'){onEffects(out.tile,out.effects);return;}
    const next=pending.get(out.id);pending.delete(out.id);
    if(next)out.error?next.reject(isAtlasAccessExpired(out)?new AtlasAccessExpired():new Error(out.error)):next.resolve(out);
  };
  return (tile,version,signal,priority='auto')=>new Promise((resolve,reject)=>{
    if(failed)return reject(new Error('Map geometry worker unavailable'));
    if(signal.aborted)return reject(signal.reason);
    const id=++counter;
    const aborted=()=>{pending.delete(id);worker.postMessage({type:'cancel',id});reject(signal.reason);};
    signal.addEventListener('abort',aborted,{once:true});
    const cleanup=()=>signal.removeEventListener('abort',aborted);
    pending.set(id,{resolve:out=>{cleanup();resolve(out);},reject:e=>{cleanup();reject(e);}});
    worker.postMessage({id,tile,version,priority,protectedAtlas});
  });
}
