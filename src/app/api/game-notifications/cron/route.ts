import {sendNotification} from 'web-push';
import {authorizedCron,claimDue} from '../../../../pwa/push/policy';
import {pushConfig,updateStore} from '../../../../pwa/push/store';
export const runtime='nodejs';
export const maxDuration=60;
const output=(body:object,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
export async function GET(request:Request){
 if(!authorizedCron(request.headers.get('authorization'),process.env.CRON_SECRET))return output({error:'Unauthorized'},401);
 // Preview and local deployments must never contact real subscribers.
 if(process.env.VERCEL_ENV!=='production')return output({sent:0});
 const config=pushConfig();if(!config)return output({error:'Reminders unavailable'},503);
 try{
  const claimed=await updateStore(state=>{const result=claimDue(state,Date.now());return {changed:result.changed,value:result.claimed}});
  let sent=0,failed=0;
  const expired:typeof claimed=[];
  for(let i=0;i<claimed.length;i+=5){
   await Promise.all(claimed.slice(i,i+5).map(async item=>{
    try{
     await sendNotification(item.entry.subscription,JSON.stringify(item.payload),{TTL:3600,urgency:'low',timeout:5000,vapidDetails:{subject:config.subject,publicKey:config.publicKey,privateKey:config.privateKey}});sent++;
    }catch(error){failed++;const status=(error as {statusCode?:number}).statusCode;if(status===404||status===410)expired.push(item)}
   }));
  }
  if(expired.length)await updateStore(state=>{
   let changed=false;for(const item of expired){if(state[item.id]?.consentAt===item.entry.consentAt&&state[item.id]?.lastVisit===item.entry.lastVisit){delete state[item.id];changed=true}}return {changed,value:null}
  });
  console.info('game-reminder cron complete',{sent,failed});
  return output({sent,failed}); // Never log or return subscription endpoints or keys.
 }catch{console.error('game-reminder cron unavailable');return output({error:'Reminder delivery unavailable'},503)}
}
