import {D1_BATCH,type ClaimedEntry} from './d1-policy';
import {parseSubscription,subscriptionId,type Subscription,type SubscriptionChange} from './policy';

export type D1Config={url:string;secret:string};
export function d1Config(env=process.env):D1Config|null{
 const raw=env.GAME_PUSH_D1_URL,secret=env.GAME_PUSH_D1_SECRET;
 if(!raw||!secret||secret.length<32||secret.length>256)return null;
 try{
  const u=new URL(raw);
  if(u.protocol!=='https:'||!u.hostname.endsWith('.workers.dev')||u.hostname==='workers.dev'||u.port||u.username||u.password||u.search||u.hash||u.pathname!=='/')return null;
  return {url:new URL('/v1/reminders',u).href,secret};
 }catch{return null;}
}
export async function d1Request(config:D1Config,body:object,fetcher:typeof fetch=fetch):Promise<unknown>{
 const response=await fetcher(config.url,{method:'POST',headers:{Authorization:'Bearer '+config.secret,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8_000)});
 if(!response.ok)throw Error('D1 reminder storage unavailable');
 // Bound the response body before JSON decode, including a faulty backend.
 const reader=response.body?.getReader();if(!reader)throw Error('D1 reminder response unavailable');
 let size=0;const decoder=new TextDecoder('utf-8',{fatal:true});let raw='';
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>128_000){await reader.cancel();throw Error('D1 reminder response too large');}raw+=decoder.decode(value,{stream:true});}
 return JSON.parse(raw+decoder.decode());
}
function object(value:unknown):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid D1 reply');return value as Record<string,unknown>;
}
export async function d1Change(config:D1Config,action:string,subscription:Subscription):Promise<SubscriptionChange>{
 const row=object(await d1Request(config,{op:'change',action,subscription}));
 if(typeof row.active!=='boolean'||typeof row.changed!=='boolean'||('capacity' in row&&row.capacity!==true)||row.capacity===true&&(row.active||action!=='enable'))throw Error('Invalid D1 subscription reply');
 return row.capacity===true?{active:false,changed:row.changed,capacity:true}:{active:row.active,changed:row.changed};
}
const integer=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
export async function d1Claim(config:D1Config,slot:number):Promise<ClaimedEntry[]>{
 const result=object(await d1Request(config,{op:'claim',slot}));
 if(!Array.isArray(result.claims)||result.claims.length>D1_BATCH)throw Error('Invalid D1 claims');
 const ids=new Set<string>();
 return result.claims.map(raw=>{
  const row=object(raw),entry=object(row.entry),s=parseSubscription(entry.subscription);
  if(!s||typeof row.id!=='string'||row.id!==subscriptionId(s)||ids.has(row.id)||!integer(entry.consentAt)||!integer(entry.lastVisit)||!integer(entry.lastSent)||!integer(entry.reminders)||entry.reminders<1||entry.reminders>2)throw Error('Invalid D1 claim');
  ids.add(row.id);
  return {id:row.id,entry:{subscription:s,consentAt:entry.consentAt,lastVisit:entry.lastVisit,lastSent:entry.lastSent,reminders:entry.reminders}};
 });
}
export async function d1Expire(config:D1Config,claims:ClaimedEntry[]){
 if(!claims.length)return;
 const result=object(await d1Request(config,{op:'expire',claims}));
 if(result.ok!==true)throw Error('D1 expiration unavailable');
}
