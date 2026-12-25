import {sendNotification} from 'web-push';
import {authorizedCron,claimDue,reminderPayload} from '../../../../pwa/push/policy';
import {pushConfig,updateStore} from '../../../../pwa/push/store';
import {d1Config,d1Claim,d1Expire} from '../../../../pwa/push/d1-client';
import {D1_BATCH,D1_SLOT_CAP,D1_SCHEDULES,d1Slot} from '../../../../pwa/push/d1-policy';
export const runtime='nodejs';
// D1: 8 batches of 25, 10 parallel sends (3 waves/batch, 5s timeout),
// plus bounded registry calls. Existing Blob still runs one 25-claim batch.
export const maxDuration=180;
const output=(body:object,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
type Delivery=ReturnType<typeof claimDue>['claimed'];
export async function GET(request:Request){
 if(!authorizedCron(request.headers.get('authorization'),process.env.CRON_SECRET))return output({error:'Unauthorized'},401);
 // Preview and local deployments must never contact real subscribers.
 if(process.env.VERCEL_ENV!=='production')return output({sent:0});
 const schedule=request.headers.get('x-vercel-cron-schedule');
 // Extra free-plan slots do nothing until the optional D1 backend is
 // explicitly selected. Preserve the initial Blob schedule/manual behavior.
 if((process.env.GAME_PUSH_STORAGE??'blob')==='blob'&&schedule&&schedule!==D1_SCHEDULES[0])return output({sent:0});
 const config=pushConfig();if(!config)return output({error:'Reminders unavailable'},503);
 const d1=config.storage==='d1'?d1Config():null;
 if(config.storage==='d1'&&!d1)return output({error:'Reminders unavailable'},503);
 const slot=d1Slot(schedule);
 if(d1&&slot<0)return output({error:'Invalid reminder schedule'},400);
 let sent=0,failed=0;
 async function deliver(claimed:Delivery,concurrency:number){
  const expired:Delivery=[];
  for(let i=0;i<claimed.length;i+=concurrency){
   await Promise.all(claimed.slice(i,i+concurrency).map(async item=>{
    try{
     await sendNotification(item.entry.subscription,JSON.stringify(item.payload),{TTL:3600,urgency:'low',timeout:5000,vapidDetails:{subject:config!.subject,publicKey:config!.publicKey,privateKey:config!.privateKey}});sent++;
    }catch(error){failed++;const status=(error as {statusCode?:number}).statusCode;if(status===404||status===410)expired.push(item);}
   }));
  }
  if(expired.length){
   if(d1)await d1Expire(d1,expired.map(({id,entry})=>({id,entry})));
   else await updateStore(state=>{
    let changed=false;for(const item of expired){if(state[item.id]?.consentAt===item.entry.consentAt&&state[item.id]?.lastVisit===item.entry.lastVisit){delete state[item.id];changed=true}}return {changed,value:null}
   });
  }
 }
 try{
  if(d1){
   const begin=Date.now();
   for(let i=0;i<D1_SLOT_CAP/D1_BATCH;i++){
    // Leave enough time for another bounded claim, send batch and cleanup.
    // Durable per-day/per-slot cap applies even to duplicate invocations.
    if(Date.now()-begin>130_000)break;
    const rows=await d1Claim(d1,slot);
    if(!rows.length)break;
    await deliver(rows.map(({id,entry})=>({id,entry,payload:reminderPayload(id,entry.reminders-1)})),10);
    if(rows.length<D1_BATCH)break;
   }
  }else{
   const claimed=await updateStore(state=>{const result=claimDue(state,Date.now());return {changed:result.changed,value:result.claimed}});
   await deliver(claimed,5);
  }
  console.info('game-reminder cron complete',{sent,failed});
  return output({sent,failed}); // Never log or return subscription endpoints or keys.
 }catch{console.error('game-reminder cron unavailable');return output({error:'Reminder delivery unavailable'},503)}
}
