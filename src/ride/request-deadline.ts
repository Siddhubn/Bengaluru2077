/** Keep the request and response body within one deadline, including when a
 * fetch implementation does not settle promptly on abort. Cancelling one
 * request does not cancel its parent ride. */
export const RIDE_REQUEST_TIMEOUT_MS=12000;
export class RideRequestTimeout extends Error {
 constructor(){super('Map request timed out. Check your connection and try again.');this.name='RideRequestTimeout';}
}
/** Use ordinary AbortController listeners rather than requiring the newer
 * AbortSignal.any browser API. Call release once this linked scope finishes. */
export function linkRideSignals(parents:readonly AbortSignal[]){
 const linked=new AbortController(),listeners: Array<()=>void>=[];
 const release=()=>{for(const remove of listeners.splice(0))remove();};
 for(const parent of parents){
  if(parent.aborted){linked.abort(parent.reason);release();break;}
  const abort=()=>{linked.abort(parent.reason);release();};
  parent.addEventListener('abort',abort,{once:true});
  listeners.push(()=>parent.removeEventListener('abort',abort));
 }
 return {signal:linked.signal,release};
}
export async function withRideDeadline<T>(parent:AbortSignal,run:(signal:AbortSignal)=>Promise<T>,timeoutMs=RIDE_REQUEST_TIMEOUT_MS):Promise<T>{
 const deadline=new AbortController(),{signal,release}=linkRideSignals([parent,deadline.signal]);
 if(signal.aborted){release();throw signal.reason;}
 let onAbort:()=>void=()=>{};
 const cancelled=new Promise<never>((_,reject)=>{
  onAbort=()=>reject(signal.reason);
  signal.addEventListener('abort',onAbort,{once:true});
 });
 const timer=setTimeout(()=>deadline.abort(new RideRequestTimeout()),timeoutMs);
 try{
  const data=await Promise.race([run(signal),cancelled]);
  signal.throwIfAborted();return data;
 }catch(error){
  // Abort any unread body as well as pending network work on failure.
  deadline.abort(error);throw error;
 }finally{clearTimeout(timer);signal.removeEventListener('abort',onAbort);release();}
}
