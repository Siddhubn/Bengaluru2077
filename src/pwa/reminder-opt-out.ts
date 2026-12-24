import {withRideDeadline} from '../ride/request-deadline';
import {REMINDER_CAPACITY_CODE,ReminderCapacityError} from './reminder-capacity';

export type PendingReminder=PushSubscriptionJSON & {endpoint:string;keys:{p256dh:string;auth:string}};
const bounded=<T>(run:(signal:AbortSignal)=>Promise<T>,timeoutMs=8000)=>withRideDeadline(new AbortController().signal,run,timeoutMs);
export async function postPush(action:string,subscription:PushSubscriptionJSON,timeoutMs=8000){
 return bounded(async signal=>{
  const response=await fetch('/api/game-notifications',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,subscription}),signal});
  if(!response.ok){
   if(action==='enable'&&response.status===409){
    const rejected=await response.json().catch(()=>null) as {code?:unknown}|null;
    if(rejected?.code===REMINDER_CAPACITY_CODE)throw new ReminderCapacityError();
   }
   throw Error('Notification service unavailable');
  }
  const body=await response.json() as {active?:unknown};
  if(typeof body.active!=='boolean')throw Error('Invalid notification status');
  return {active:body.active};
 },timeoutMs);
}
export function pendingReminder(value:unknown):PendingReminder|null{
 if(!value||typeof value!=='object')return null;
 const sub=value as PushSubscriptionJSON;
 if(typeof sub.endpoint!=='string'||!sub.endpoint.startsWith('https://')||sub.endpoint.length>2048||
    typeof sub.keys?.p256dh!=='string'||typeof sub.keys.auth!=='string'||sub.keys.p256dh.length>128||sub.keys.auth.length>64)return null;
 return {endpoint:sub.endpoint,keys:{p256dh:sub.keys.p256dh,auth:sub.keys.auth}};
}
export function readPendingReminders(value:string|null):PendingReminder[]{
 try{const data=JSON.parse(value??'[]');return Array.isArray(data)?data.map(pendingReminder).filter((s):s is PendingReminder=>!!s):[];}
 catch{return [];}
}
type Manager=Pick<PushManager,'getSubscription'>;
/** A confirmed capacity rejection never created a server registration.
 * Remove the exact local subscription and confirm the browser state within
 * a deadline; a hanging/rejected unsubscribe is not reported as success. */
export async function discardCapacitySubscription(manager:Manager,sub:PushSubscription,timeoutMs=8000){
 try{await bounded(()=>sub.unsubscribe(),timeoutMs);}catch{/* verify separately */}
 try{return (await bounded(()=>manager.getSubscription(),timeoutMs))===null;}catch{return false;}
}

type Options={timeoutMs?:number;post?:(sub:PendingReminder)=>Promise<{active:boolean}>};
/** Capture exact cleanup credentials before unsubscribing, then perform local
 * and server operations independently. A failed remote request must not
 * postpone local opt-out; verify local state even after false/rejection. */
export async function turnOffReminders(manager:Manager,pending:PendingReminder[],save:(pending:PendingReminder[])=>void,options:Options={}){
 const remaining=[...pending];
 let localOff=false,subscription:PushSubscription|null=null,known=false;
 try{
  subscription=await bounded(()=>manager.getSubscription(),options.timeoutMs);known=true;
  if(subscription){
   const saved=pendingReminder(subscription.toJSON());
   if(saved&&!remaining.some(s=>s.endpoint===saved.endpoint&&s.keys.auth===saved.keys.auth&&s.keys.p256dh===saved.keys.p256dh))remaining.push(saved);
  }
 }catch{/* unknown browser state is never success */}
 save(remaining.slice());
 const local=(async()=>{
  if(!known)return;
  if(subscription)try{await bounded(()=>subscription!.unsubscribe(),options.timeoutMs);}catch{/* verify independently */}
  try{localOff=(await bounded(()=>manager.getSubscription(),options.timeoutMs))===null;}catch{/* unknown */}
 })();
 const remote=Promise.all(remaining.map(async sub=>{
  try{
   const result=await (options.post?options.post(sub):postPush('disable',sub,options.timeoutMs));
   if(result.active)return sub;
   return null;
  }catch{return sub;}
 }));
 const [,results]=await Promise.all([local,remote]);
 const cleanup=results.filter((s):s is PendingReminder=>!!s);
 save(cleanup);
 return {localOff,cleanup};
}
