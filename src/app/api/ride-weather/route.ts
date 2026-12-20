import {insideCityLimit} from '../../../ride/city-limit';
import {toGeo} from '../../../ride/world';
import {BENGALURU_LATITUDE,BENGALURU_LONGITUDE} from '../../../ride/bengaluru-clock';
import {parseLiveWeather,weatherCellCoords,WEATHER_CELL_METRES,type LiveWeather} from '../../../ride/live-weather';

export const runtime='nodejs';
export const dynamic='force-dynamic';

const ORIGIN={origin:[BENGALURU_LATITUDE,BENGALURU_LONGITUDE] as [number,number]};
const MIN=60_000;
const TTL=10*MIN;
const STALE=45*MIN;
const MAX_ENTRIES=96;
const MAX_PENDING=8;
const HEADERS={'Cache-Control':'private, no-store, max-age=0','X-Robots-Tag':'noindex, nofollow, noarchive'};
const CURRENT='temperature_2m,cloud_cover,precipitation,rain,weather_code,wind_speed_10m,wind_direction_10m,visibility,relative_humidity_2m';
type Entry={at:number;value:LiveWeather};
const cache=new Map<string,Entry>();
const pending=new Map<string,Promise<LiveWeather>>();
const retry=new Map<string,number>();
// Per warm worker, in addition to per-cell caching. Not a distributed limit.
const windows=[{ms:MIN,max:12,next:0,used:0},{ms:60*MIN,max:100,next:0,used:0},{ms:1440*MIN,max:720,next:0,used:0}];
let upstreamRetry=0;

function boundedSet<T>(map:Map<string,T>,key:string,value:T) {
 map.delete(key);
 map.set(key,value);
 if(map.size>MAX_ENTRIES)map.delete(map.keys().next().value!);
}
function withinBengaluruCell(x:number,z:number) {
 // 5×5 samples bound the API to cells meeting the mapped ride area without
 // rejecting useful cells immediately beside the irregular city boundary.
 const q=WEATHER_CELL_METRES/4;
 for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)
  if(insideCityLimit(x+i*q,z+j*q))return true;
 return false;
}
function consume(now:number) {
 for(const w of windows)if(now>=w.next){w.next=now+w.ms;w.used=0;}
 if(windows.some(w=>w.used>=w.max))return false;
 for(const w of windows)w.used++;
 return true;
}
const availableStale=(entry:Entry|undefined,now:number)=>entry&&
 now-entry.at<STALE&&now-Date.parse(entry.value.observedAt)<STALE?{...entry.value,stale:true}:null;
const unavailable=()=>Response.json({error:'Current Bengaluru model weather unavailable'},
 {status:503,headers:{...HEADERS,'Retry-After':'60'}});

async function fetchWeather(cellId:string,x:number,z:number) {
 const {lat,lon}=toGeo(ORIGIN,x,z);
 const url=new URL('https://api.open-meteo.com/v1/forecast');
 url.search=new URLSearchParams({
  latitude:lat.toFixed(4),longitude:lon.toFixed(4),current:CURRENT,
  timezone:'UTC',timeformat:'unixtime',forecast_days:'1',cell_selection:'nearest',
  temperature_unit:'celsius',wind_speed_unit:'kmh',precipitation_unit:'mm',
 }).toString();
 const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(6_000),headers:{Accept:'application/json'}});
 if(response.status===429)upstreamRetry=Date.now()+5*MIN;
 if(!response.ok)throw Error('Weather provider unavailable');
 return parseLiveWeather(await response.json(),cellId);
}

export async function GET(request:Request) {
 const query=new URL(request.url).searchParams;
 const cellId=query.get('cell');
 const cell=weatherCellCoords(cellId);
 if(!cellId||!cell||query.getAll('cell').length!==1||!withinBengaluruCell(cell.x,cell.z))
  return Response.json({error:'Invalid Bengaluru simulation cell'},{status:400,headers:HEADERS});
 const now=Date.now(), entry=cache.get(cellId);
 if(entry&&now-entry.at<TTL&&now-Date.parse(entry.value.observedAt)<STALE){
  const aged=now-Date.parse(entry.value.observedAt)>30*MIN;
  return Response.json(aged?{...entry.value,stale:true}:entry.value,{headers:HEADERS});
 }

 let work=pending.get(cellId);
 if(!work){
  if(now<upstreamRetry||(retry.get(cellId)??0)>now||pending.size>=MAX_PENDING||!consume(now)){
   const stale=availableStale(entry,now);
   return stale?Response.json(stale,{headers:HEADERS}):unavailable();
  }
  work=fetchWeather(cellId,cell.x,cell.z).then(value=>{
   boundedSet(cache,cellId,{at:Date.now(),value});
   retry.delete(cellId);
   return value;
  }).catch(error=>{
   boundedSet(retry,cellId,Date.now()+MIN);
   throw error;
  }).finally(()=>{pending.delete(cellId);});
  pending.set(cellId,work);
 }
 try{return Response.json(await work,{headers:HEADERS});}
 catch{
  const stale=availableStale(entry,Date.now());
  return stale?Response.json(stale,{headers:HEADERS}):unavailable();
 }
}
