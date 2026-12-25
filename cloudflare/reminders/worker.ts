import {authorizedCron,parseSubscription,subscriptionId,type Subscription} from '../../src/pwa/push/policy';
import {changeD1,claimD1,expireD1,D1_BATCH,type ReminderDB,type ClaimedEntry} from '../../src/pwa/push/d1-policy';
type Env={REMINDERS_DB:ReminderDB;REMINDERS_SECRET?:string};
const headers={'Cache-Control':'private, no-store, max-age=0','X-Robots-Tag':'noindex'};
const json=(data:object,status=200)=>Response.json(data,{status,headers});
const isTime=(x:unknown):x is number=>Number.isSafeInteger(x)&&Number(x)>=0;
function claim(value:unknown):ClaimedEntry|null{
 if(!value||typeof value!=='object')return null;
 const v=value as Partial<ClaimedEntry>,entry=v.entry;
 const subscription=parseSubscription(entry?.subscription);
 if(!subscription||v.id!==subscriptionId(subscription)||!entry||!isTime(entry.consentAt)||!isTime(entry.lastVisit)||!isTime(entry.lastSent)||!Number.isInteger(entry.reminders)||entry.reminders<1||entry.reminders>2)return null;
 return {id:v.id,entry:{subscription,consentAt:entry.consentAt,lastVisit:entry.lastVisit,lastSent:entry.lastSent,reminders:entry.reminders}};
}
async function boundedJSON(request:Request):Promise<unknown>{
 const reader=request.body?.getReader();if(!reader)throw Error('Missing body');
 const decoder=new TextDecoder('utf-8',{fatal:true});let size=0,text='';
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>128_000){await reader.cancel();throw Error('Body too large');}text+=decoder.decode(value,{stream:true});}
 return JSON.parse(text+decoder.decode());
}
/** Internal service only. No arbitrary SQL, CORS, public keys or public
 * subscriber listing. Server authenticates every request before reading it.
 * The clock is injectable for local tests, never accepted from HTTP input. */
export async function handle(request:Request,env:Env,now=Date.now()){
 if(new URL(request.url).pathname!=='/v1/reminders'||request.method!=='POST')return json({error:'Not found'},404);
 if(!authorizedCron(request.headers.get('authorization'),env.REMINDERS_SECRET))return json({error:'Unauthorized'},401);
 if(!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'Invalid content'},400);
 let body;try{body=await boundedJSON(request);}catch{return json({error:'Invalid request'},400);}
 if(!body||typeof body!=='object')return json({error:'Invalid request'},400);
 const data=body as {op?:string;action?:string;subscription?:Subscription;slot?:number;claims?:unknown[]};
 try{
  if(data.op==='ping')return json({ok:true});
  if(data.op==='health'){
   const [meta,subscriptions,slots]=await env.REMINDERS_DB.batch<{version:number}>([
    env.REMINDERS_DB.prepare('SELECT version FROM reminder_meta WHERE id=1'),
    env.REMINDERS_DB.prepare('SELECT id,endpoint,p256dh,auth,consent_at,last_visit,last_sent,reminders,claim_id FROM reminder_subscriptions LIMIT 0'),
    env.REMINDERS_DB.prepare('SELECT day,slot,claimed FROM reminder_slots LIMIT 0')]);
   if(!meta?.success||meta.results?.[0]?.version!==1||!subscriptions?.success||!slots?.success)return json({error:'Schema unavailable'},503);
   return json({ok:true,version:1});
  }
  if(data.op==='change'){
   const sub=parseSubscription(data.subscription);
   if(!sub||!data.action||!['enable','visit','disable'].includes(data.action))return json({error:'Invalid subscription'},400);
   return json(await changeD1(env.REMINDERS_DB,data.action,sub,now));
  }
  if(data.op==='claim'){
   if(typeof data.slot!=='number'||!Number.isInteger(data.slot)||data.slot<0||data.slot>=5)return json({error:'Invalid slot'},400);
   return json({claims:await claimD1(env.REMINDERS_DB,data.slot,now,crypto.randomUUID())});
  }
  if(data.op==='expire'){
   if(!Array.isArray(data.claims)||data.claims.length>D1_BATCH)return json({error:'Invalid claims'},400);
   const claims=data.claims.map(claim);if(claims.some(v=>!v))return json({error:'Invalid claims'},400);
   await expireD1(env.REMINDERS_DB,claims as ClaimedEntry[]);return json({ok:true});
  }
  return json({error:'Invalid operation'},400);
 }catch{return json({error:'Reminder storage unavailable'},503);}
}
export default {fetch(request:Request,env:Env){return handle(request,env);}};
