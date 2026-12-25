import {createHash,timingSafeEqual} from 'node:crypto';
export const DAY=86_400_000, MAX_SUBSCRIPTIONS=250, MAX_CLAIMS_PER_RUN=25, RETENTION_DAYS=90;
export type SubscriptionChange={active:boolean;changed:boolean;capacity?:true};
export type Subscription={endpoint:string;keys:{p256dh:string;auth:string}};
export type Entry={subscription:Subscription;consentAt:number;lastVisit:number;lastSent:number;reminders:number};
export type State=Record<string,Entry>;
const validKey=(value:unknown,length:number)=>typeof value==='string'&&/^[A-Za-z0-9_-]+$/.test(value)&&Buffer.from(value,'base64url').length===length&&Buffer.from(value,'base64url').toString('base64url')===value;
const allowedHost=(host:string)=>host==='fcm.googleapis.com'||host==='android.googleapis.com'||host==='updates.push.services.mozilla.com'||host.endsWith('.push.services.mozilla.com')||host==='web.push.apple.com'||host.endsWith('.push.apple.com')||host.endsWith('.notify.windows.com')||host.endsWith('.push.microsoft.com');
export function parseSubscription(value:unknown):Subscription|null{
 if(!value||typeof value!=='object')return null;
 const v=value as Partial<Subscription>;
 if(typeof v.endpoint!=='string'||v.endpoint.length>2048||!v.keys||!validKey(v.keys.p256dh,65)||!validKey(v.keys.auth,16))return null;
 try{const u=new URL(v.endpoint);if(u.protocol!=='https:'||u.username||u.password||u.port&&u.port!=='443'||u.hash||!allowedHost(u.hostname)||u.pathname==='/')return null}catch{return null}
 return {endpoint:v.endpoint,keys:{p256dh:v.keys.p256dh,auth:v.keys.auth}};
}
export const subscriptionId=(s:Subscription)=>createHash('sha256').update(s.endpoint).digest('hex');
const sameKeys=(a:Subscription,b:Subscription)=>a.endpoint===b.endpoint&&a.keys.auth===b.keys.auth&&a.keys.p256dh===b.keys.p256dh;
const expired=(e:Entry,now:number)=>now-e.lastVisit>=RETENTION_DAYS*DAY;
function pruneExpired(state:State,now:number){
 let changed=false;
 for(const [id,e] of Object.entries(state))if(expired(e,now)){delete state[id];changed=true;}
 return changed;
}
export function changeSubscription(state:State,action:string,sub:Subscription,now:number):SubscriptionChange{
 const id=subscriptionId(sub);
 let old=state[id];
 if(action==='disable'){
  if(old&&sameKeys(old.subscription,sub)){delete state[id];return {active:false,changed:true}}
  return {active:false,changed:false}
 }
 if(action==='visit'){
  if(!old||!sameKeys(old.subscription,sub))return {active:false,changed:false};
  if(expired(old,now)){delete state[id];return {active:false,changed:true};}
  if(now-old.lastVisit<DAY)return {active:true,changed:false};
  state[id]={...old,lastVisit:now,reminders:0};return {active:true,changed:true};
 }
 if(action!=='enable')throw Error('Invalid action');
 // Reclaim logically expired entries in the same CAS transaction as an
 // explicit enrollment; a visit alone cannot resurrect expired consent.
 const cleaned=pruneExpired(state,now);old=state[id];
 if(old&&sameKeys(old.subscription,sub)){
  // Explicit enable is evidence that the player returned, even if the
  // browser kept its old subscription. Unlike a background heartbeat this
  // need not be throttled. Preserve original consent and the weekly claim
  // timestamp so concurrent cron claims cannot be repeated.
  if(now<=old.lastVisit)return {active:true,changed:cleaned};
  state[id]={...old,lastVisit:now,reminders:0};return {active:true,changed:true};
 }
 // A new explicit consent is the only path that creates a record.
 if(!old&&Object.keys(state).length>=MAX_SUBSCRIPTIONS)return {active:false,changed:cleaned,capacity:true};
 // Rotated keys at the same live endpoint are new explicit consent but
 // cannot circumvent its most recent weekly delivery reservation.
 state[id]={subscription:sub,consentAt:now,lastVisit:now,lastSent:old?.lastSent??0,reminders:0};
 return {active:true,changed:true};
}
export const due=(e:Entry,now:number)=>now-e.lastVisit>=3*DAY&&now-e.lastVisit<RETENTION_DAYS*DAY&&e.reminders<2&&(!e.lastSent||now-e.lastSent>=7*DAY);
const ideas=[
 {body:'Take the lakeside route past Hebbal. Bengaluru is waiting.',url:'/play?start=hebbal-lake'},
 {body:'Explore the bustling streets around KR Market on your next ride.',url:'/play?start=kr-market'},
 {body:'A ride through Palace Grounds and its leafy avenues awaits.',url:'/play?start=palace-grounds'},
 {body:'Cruise past Windsor Bridge and Bangalore Golf Club.',url:'/play?start=golf-club'},
 {body:'Pick up the city ride near Indiranagar Metro.',url:'/play?start=indiranagar-metro'},
 {body:'Explore the streets and bus terminals of Majestic.',url:'/play?start=majestic'},
];
export function reminderPayload(id:string,previousReminders:number){
 const idea=ideas[(parseInt(id.slice(0,4),16)+previousReminders)%ideas.length];
 return {title:'namooru-RCB · Your next ride',...idea,tag:'namooru-ride-reminder'};
}
const eligibleAt=(e:Entry)=>Math.max(e.lastVisit+3*DAY,e.lastSent?e.lastSent+7*DAY:0);
export function claimDue(state:State,now:number,limit=MAX_CLAIMS_PER_RUN){
 const claimed:{id:string;entry:Entry;payload:{title:string;body:string;url:string;tag:string}}[]=[];
 let changed=pruneExpired(state,now);
 const bounded=Math.min(MAX_CLAIMS_PER_RUN,Math.max(0,Number.isFinite(limit)?Math.floor(limit):0));
 // Earliest eligible first, deterministic tie-break. A previously skipped
 // older first reminder cannot be overtaken merely by insertion order.
 const queue=Object.entries(state).filter(([,e])=>due(e,now)).sort(([a,x],[b,y])=>eligibleAt(x)-eligibleAt(y)||x.consentAt-y.consentAt||a.localeCompare(b));
 for(const [id,e] of queue.slice(0,bounded)){
  // Reserve before delivery. Concurrent cron invocations or retries never
  // repeat a notification, even when a provider times out after accepting.
  const payload=reminderPayload(id,e.reminders);
  state[id]={...e,lastSent:now,reminders:e.reminders+1};changed=true;
  claimed.push({id,entry:state[id],payload});
 }
 return {claimed,changed};
}
export function authorizedCron(header:string|null,secret:string|undefined){
 if(!secret||secret.length<32||!header)return false;
 const a=Buffer.from(header),b=Buffer.from('Bearer '+secret);
 return a.length===b.length&&timingSafeEqual(a,b);
}
