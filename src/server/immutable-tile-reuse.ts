/** Process-local reuse of immutable packaged data, never an HTTP/CDN cache.
 * Call only after request validation and access middleware. Keys include the
 * source revision. No session data or authorization decisions are retained. */
export class TileReuseBusy extends Error {
 constructor(){super('Map tile loader is busy');this.name='TileReuseBusy';}
}
type Limits={maxEntries:number;maxBytes:number;maxPending:number;maxActive:number};
type Task={key:string;load:()=>Promise<string>;resolve:(value:string)=>void;reject:(error:unknown)=>void};
export function createImmutableTileReuse(limits:Limits){
 for(const n of Object.values(limits))if(!Number.isSafeInteger(n)||n<=0)throw Error('Invalid tile reuse limit');
 if(limits.maxActive>limits.maxPending)throw Error('Invalid tile reuse concurrency');
 const ready=new Map<string,{value:string;bytes:number}>(),pending=new Map<string,Promise<string>>();
 const queue:Task[]=[];let bytes=0,active=0;
 const remember=(key:string,value:string)=>{
  // Conservatively budget UTF-16 text bytes, even for one-byte strings.
  const cost=value.length*2;
  if(cost>limits.maxBytes)return;
  while(ready.size>=limits.maxEntries||bytes+cost>limits.maxBytes){
   const first=ready.keys().next();if(first.done)break;
   bytes-=ready.get(first.value)!.bytes;ready.delete(first.value);
  }
  ready.set(key,{value,bytes:cost});bytes+=cost;
 };
 async function run(task:Task){
  try{
   const value=await task.load();
   remember(task.key,value);task.resolve(value);
  }catch(error){task.reject(error);}
  finally{pending.delete(task.key);active--;drain();}
 }
 function drain(){
  while(active<limits.maxActive&&queue.length){active++;void run(queue.shift()!);}
 }
 function get(key:string,load:()=>Promise<string>):Promise<string>{
  const hit=ready.get(key);
  if(hit){ready.delete(key);ready.set(key,hit);return Promise.resolve(hit.value);}
  const shared=pending.get(key);if(shared)return shared;
  // Count distinct queued + active keys, not individual waiters. Fail
  // temporarily on overload rather than retaining unbounded loader work.
  if(pending.size>=limits.maxPending)return Promise.reject(new TileReuseBusy());
  let resolve!:(value:string)=>void,reject!:(error:unknown)=>void;
  const promise=new Promise<string>((yes,no)=>{resolve=yes;reject=no;});
  pending.set(key,promise);queue.push({key,load,resolve,reject});drain();
  return promise;
 }
 return {get,stats:()=>({entries:ready.size,bytes,pending:pending.size,active,queued:queue.length})};
}
