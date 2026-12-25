import {NextRequest} from 'next/server';
import {parseSubscription,changeSubscription} from '../../../pwa/push/policy';
import {pushConfig,updateStore} from '../../../pwa/push/store';
import {subscriptionReply} from '../../../pwa/push/reply';
import {d1Config,d1Change} from '../../../pwa/push/d1-client';
export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store, max-age=0','X-Robots-Tag':'noindex, nofollow, noarchive'};
const response=(body:object,status=200)=>Response.json(body,{status,headers});
export async function GET(){
 const config=pushConfig();return config?response({publicKey:config.publicKey}):response({error:'Reminders unavailable'},503);
}
export async function POST(request:NextRequest){
 const origin=request.headers.get('origin');
 if(request.headers.get('sec-fetch-site')==='cross-site'||!origin)return response({error:'Invalid origin'},403);
 try{const parsed=new URL(origin),host=request.headers.get('host');
  if(parsed.origin!==origin||!['https:','http:'].includes(parsed.protocol)||
    !(origin===request.nextUrl.origin||parsed.host===host&&parsed.protocol===request.nextUrl.protocol||process.env.VERCEL==='1'&&origin==='https://namooru-rcb.vercel.app'))return response({error:'Invalid origin'},403);
 }catch{return response({error:'Invalid origin'},403)}
 const config=pushConfig();if(!config)return response({error:'Reminders unavailable'},503);
 if(!request.headers.get('content-type')?.startsWith('application/json'))return response({error:'Invalid content'},400);
 try{
  const reader=request.body?.getReader();if(!reader)return response({error:'Missing body'},400);
  let size=0;const chunks:Uint8Array[]=[];
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();return response({error:'Request too large'},413)}chunks.push(value)}
  let body;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{return response({error:'Invalid JSON'},400)}
  const subscription=parseSubscription(body?.subscription),action=body?.action;
  if(!subscription||!['enable','visit','disable'].includes(action))return response({error:'Invalid subscription'},400);
  const d1=config.storage==='d1'?d1Config():null;
  if(config.storage==='d1'&&!d1)throw Error('D1 storage unavailable');
  const result=d1?await d1Change(d1,action,subscription):await updateStore(state=>{const result=changeSubscription(state,action,subscription,Date.now());return {changed:result.changed,value:result}});
  const reply=subscriptionReply(result);
  return response(reply.body,reply.status);
 }catch{return response({error:'Reminders unavailable'},503)}
}
