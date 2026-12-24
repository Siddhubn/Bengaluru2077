import {checkAccessResponse,isAccessExpired} from '../auth/client-access';
import {withRideDeadline,RIDE_REQUEST_TIMEOUT_MS} from './request-deadline';
import {weatherCellId,type LiveWeather} from './live-weather';

const MIN=60_000;
export const WEATHER_REFRESH_MS=10*MIN,WEATHER_FRESH_MS=30*MIN,WEATHER_STALE_MS=45*MIN,WEATHER_CELL_SETTLE_MS=1300;
const conditions=new Set(['clear','partly-cloudy','overcast','fog','drizzle','rain','snow','thunderstorm','unknown']);
function validateWeather(value:unknown,cell:string,wall:number):LiveWeather{
 const s=value as LiveWeather|null;
 const within=(n:unknown,min:number,max:number)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
 if(!s||s.cellId!==cell||s.source!=='Open-Meteo'||typeof s.observedAt!=='string'||typeof s.stale!=='boolean'||
  typeof s.isWet!=='boolean'||typeof s.isFoggy!=='boolean'||!conditions.has(s.condition)||
  !within(s.intervalSeconds,1,3600)||!within(s.temperatureC,-80,70)||!within(s.cloudCoverPct,0,100)||
  !within(s.precipitationMm,0,500)||!within(s.rainMm,0,500)||!within(s.weatherCode,0,99)||!Number.isInteger(s.weatherCode)||
  !within(s.windKph,0,400)||!within(s.windDirectionDeg,0,360)||!within(s.relativeHumidityPct,0,100)||
  (s.visibilityM!==null&&!within(s.visibilityM,0,500_000)))throw Error('Invalid weather response');
 const observed=Date.parse(s.observedAt);
 if(!Number.isFinite(observed)||wall-observed>=WEATHER_STALE_MS||observed-wall>20*MIN)throw Error('Weather model timestamp out of range');
 return {...s,stale:s.stale||wall-observed>=WEATHER_FRESH_MS};
}
export function rideWeatherGrip(mode:string,sample?:LiveWeather){return mode==='Wet'||(mode==='Live'&&sample?.isWet===true) ? .71 : 1;}
export function rideWeatherFreshness(mode:string,sample?:LiveWeather){return mode!=='Live'?'manual':sample?(sample.stale?'stale':'fresh'):'unavailable';}
class WeatherRequestError extends Error{
 constructor(readonly retryMs:number){super('Weather unavailable');}
}
function retryAfter(response:Response,wall:number){
 const value=response.headers.get('Retry-After');
 const seconds=value===null?0:Number(value);
 const wait=Number.isFinite(seconds)?seconds*1000:value?Date.parse(value)-wall:0;
 return Math.max(MIN,Math.min(5*MIN,Number.isFinite(wait)?wait:0));
}

/** Ride-local weather ownership. Simulated coarse cell only; no device GPS.
 * Date and monotonic elapsed time both cap sample age, independent of a
 * request hanging or the user's wall clock moving backwards. */
export function createRideWeatherClient({parent,publish,onAccessExpired,now=()=>performance.now(),wallNow=()=>Date.now(),fetcher=fetch,timeoutMs=RIDE_REQUEST_TIMEOUT_MS}:{
 parent:AbortSignal;publish:(sample:LiveWeather|undefined)=>void;onAccessExpired:()=>void;now?:()=>number;wallNow?:()=>number;fetcher?:typeof fetch;timeoutMs?:number;
}){
 let mode='Live',closed=false,activeCell:string|null=null,candidate:string|null=null,candidateAt=0,requested=false,nextDue=0;
 let sample:LiveWeather|undefined,receivedAt=0,initialAge=0;
 let pending:{controller:AbortController;cell:string;work:Promise<void>}|undefined;
 const emit=(value:LiveWeather|undefined)=>{if(value===sample)return;sample=value;publish(value);};
 function cancel(){const p=pending;pending=undefined;p?.controller.abort();}
 function dispose(){if(closed)return;closed=true;cancel();parent.removeEventListener('abort',dispose);}
 if(parent.aborted)dispose();else parent.addEventListener('abort',dispose,{once:true});
 function setMode(value:string){
  if(closed||mode===value)return;
  mode=value;cancel();activeCell=candidate=null;requested=false;nextDue=0;emit(undefined);
 }
 function trimAge(){
  if(!sample)return;
  const age=Math.max(0,wallNow()-Date.parse(sample.observedAt),initialAge+Math.max(0,now()-receivedAt));
  if(age>=WEATHER_STALE_MS)emit(undefined);
  else if(age>=WEATHER_FRESH_MS&&!sample.stale)emit({...sample,stale:true});
 }
 function update(x:number,z:number){
  if(closed||mode!=='Live')return;
  const cell=weatherCellId(x,z),at=now();
  if(cell!==candidate){
   candidate=cell;candidateAt=at;
   if(activeCell!==cell){cancel();activeCell=null;nextDue=0;emit(undefined);}
  }
  if(!cell)return;
  if(!activeCell){
   if(requested&&at-candidateAt<WEATHER_CELL_SETTLE_MS)return;
   activeCell=cell;requested=true;
  }
  trimAge();
  if(pending)return pending.work;
  if(at<nextDue)return;
  const controller=new AbortController();
  const request={controller,cell,work:Promise.resolve()};
  pending=request;
  const current=()=>!closed&&pending===request&&mode==='Live'&&activeCell===cell;
  request.work=withRideDeadline(controller.signal,async signal=>{
   const response=await fetcher('/api/ride-weather?cell='+encodeURIComponent(cell),{cache:'no-store',signal});
   checkAccessResponse(response);
   if(!response.ok)throw new WeatherRequestError(retryAfter(response,wallNow()));
   return validateWeather(await response.json(),cell,wallNow());
  },timeoutMs).then(value=>{
   if(!current())return;
   receivedAt=now();initialAge=Math.max(0,wallNow()-Date.parse(value.observedAt));
   if(initialAge>=WEATHER_STALE_MS)throw Error('Weather expired before publication');
   const fresh=value.stale||initialAge>=WEATHER_FRESH_MS?{...value,stale:true}:value;
   nextDue=receivedAt+(fresh.stale?MIN:WEATHER_REFRESH_MS);
   emit(fresh);trimAge();
  }).catch(error=>{
   if(!current())return;
   if(isAccessExpired(error)){dispose();onAccessExpired();return;}
   trimAge();if(sample&&!sample.stale)emit({...sample,stale:true});
   nextDue=now()+(error instanceof WeatherRequestError?error.retryMs:MIN);
  }).finally(()=>{if(pending===request)pending=undefined;});
  return request.work;
 }
 return {setMode,update,dispose,get sample(){return sample;}};
}
