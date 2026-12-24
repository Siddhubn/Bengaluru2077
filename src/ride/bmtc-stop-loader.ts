import {checkAccessResponse,isAccessExpired} from '../auth/client-access';
import {withRideDeadline,RIDE_REQUEST_TIMEOUT_MS} from './request-deadline';
import type {StopPoint} from './bus-service';

export type MappedStop=StopPoint&{bmtc:boolean;kind:'platform'|'bus_stop';nameKn?:string};
export type BmtcStopStatus='idle'|'loading'|'retrying'|'ready'|'expired'|'disposed';
const MAX_STOPS=20_000;
const retryDelay=(failures:number)=>Math.min(30_000,2_000*2**Math.min(failures-1,4));

/** Only valid, distinct mapped records are committed together. Stop positions
 * are known records but are not boarding/shelter candidates. */
export function parseBmtcStops(input:unknown):MappedStop[]{
 const data=input as {version?:unknown;stops?:unknown}|null;
 if(data?.version!==1||!Array.isArray(data.stops)||!data.stops.length||data.stops.length>MAX_STOPS)throw Error('Invalid BMTC stop data');
 const ids=new Set<string>(),stops:MappedStop[]=[];
 for(const value of data.stops){
  const q=value as Record<string,unknown>|null;
  if(!q||typeof q.id!=='string'||!/^[nw][1-9]\d*$/.test(q.id)||ids.has(q.id)||
   typeof q.name!=='string'||!q.name.trim()||typeof q.bmtc!=='boolean'||
   typeof q.x!=='number'||!Number.isFinite(q.x)||Math.abs(q.x)>100_000||
   typeof q.z!=='number'||!Number.isFinite(q.z)||Math.abs(q.z)>100_000||
   (q.nameKn!==undefined&&typeof q.nameKn!=='string')||
   (q.kind!=='platform'&&q.kind!=='bus_stop'&&q.kind!=='stop_position'))throw Error('Invalid BMTC stop record');
  ids.add(q.id);
  if(q.kind!=='stop_position')stops.push({id:q.id,name:q.name,x:q.x,z:q.z,bmtc:q.bmtc,kind:q.kind,...(typeof q.nameKn==='string'?{nameKn:q.nameKn}:{})});
 }
 if(!stops.length)throw Error('No mapped boarding stops');
 return stops;
}

/** Frame-driven, bounded retry for optional static data. No background
 * timers survive a ride; one deadline covers both fetch and body parsing. */
export function createBmtcStopLoader({publish,onAccessExpired,hasExpired=()=>false,now=()=>performance.now(),fetcher=fetch,timeoutMs=RIDE_REQUEST_TIMEOUT_MS}:{
 publish:(stops:MappedStop[])=>void;onAccessExpired:()=>void;hasExpired?:()=>boolean;now?:()=>number;fetcher?:typeof fetch;timeoutMs?:number;
}){
 const lifetime=new AbortController();
 let status:BmtcStopStatus='idle',failures=0,nextRetry=0,pending:Promise<void>|undefined;
 function expired(){status='expired';lifetime.abort();}
 function poll(){
  if(lifetime.signal.aborted)return pending;
  if(hasExpired()){expired();return pending;}
  if(status==='ready'||pending||now()<nextRetry)return pending;
  if(!failures)status='loading';
  pending=withRideDeadline(lifetime.signal,async signal=>{
   const response=await fetcher('/ride/bmtc.json',{cache:'no-store',signal});
   checkAccessResponse(response);
   if(!response.ok)throw Error('BMTC HTTP '+response.status);
   return parseBmtcStops(await response.json());
  },timeoutMs).then(stops=>{
   if(lifetime.signal.aborted)return;
   if(hasExpired()){expired();return;}
   publish(stops);status='ready';
  }).catch(error=>{
   if(lifetime.signal.aborted)return;
   if(hasExpired()){expired();return;}
   if(isAccessExpired(error)){expired();onAccessExpired();return;}
   failures++;nextRetry=now()+retryDelay(failures);status='retrying';
  }).finally(()=>{pending=undefined;});
  return pending;
 }
 return {poll,dispose(){status='disposed';lifetime.abort();},get status(){return status;}};
}
