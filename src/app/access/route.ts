import type {NextRequest} from 'next/server';
import {accessEnabled,allowAttempt,getAccessKeys,mintAccessEntry,mintAccessSession,privateHeaders,safeAccessNext,verifyAccessCode,writeEntryCookie,writeSessionCookie} from '../../auth/site-access';

export const runtime='nodejs';
const escapeHtml=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const secureAt=(r:NextRequest)=>r.nextUrl.protocol==='https:'||process.env.VERCEL==='1';
function sameSiteForm(request:NextRequest){
 if(request.headers.get('sec-fetch-site')==='cross-site')return false;
 const origin=request.headers.get('origin'),host=request.headers.get('host');
 if(!origin)return false;
 const protocol=secureAt(request)?'https:':'http:';
 try{
  const parsed=new URL(origin);
  if(parsed.origin!==origin||parsed.protocol!==protocol)return false;
  // A reverse proxy can normalize NextRequest.url to its own hostname.
  // Match the browser Origin against the real request Host, not forwarding
  // headers supplied by an untrusted client.
  return (host!==null&&parsed.host.toLowerCase()===host.toLowerCase())
      || origin===request.nextUrl.origin
      || (process.env.VERCEL==='1'&&origin==='https://namooru-rcb.vercel.app');
 }catch{return false;}
}

function page(next:string,message='',status=200){
 return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#101818"><link rel="apple-touch-icon" href="/pwa/apple-touch-icon.png"><title>Private access | namooru-RCB</title><style>:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;padding:1.2rem;background:radial-gradient(ellipse at 10% 5%,#3d2929,#101617 65%);color:#fff6ef;font:16px system-ui,sans-serif}main{width:min(100%,360px);padding:1.8rem;border:1px solid #6e5553;border-radius:18px;background:#1a1e20;box-shadow:0 24px 70px #0007}small{color:#e8a794;letter-spacing:.12em}h1{margin:.3rem 0 1rem;font-size:2rem}p{color:#d2c5bc}label{display:block;font-weight:650}input,button{width:100%;margin:.5rem 0 .85rem;padding:.68rem 1rem;border-radius:.5rem;font:inherit}input{background:#101619;color:#fff;border:1px solid #937571}button{background:#f5ac8e;color:#231715;border:0;font-weight:750;cursor:pointer}input:focus-visible,button:focus-visible{outline:2px solid #ffd0b9;outline-offset:3px}.warn{color:#ffbdab}</style></head><body><main><small>PRIVATE RIDE</small><h1>namooru-RCB</h1><p>Enter the shared passcode to open the game and atlas.</p>'+(message?'<p class="warn" role="alert">'+escapeHtml(message)+'</p>':'')+'<form action="/access" method="post"><input type="hidden" name="next" value="'+escapeHtml(next)+'"><label for="code">Passcode</label><input id="code" type="password" name="code" autocomplete="current-password" inputmode="text" autocapitalize="none" spellcheck="false" maxlength="128" required autofocus><button type="submit">Enter the city</button></form></main></body></html>',{status,headers:privateHeaders()});
}

export function GET(request:NextRequest){
 const destination=safeAccessNext(request.nextUrl.searchParams.get('next')),keys=getAccessKeys();
 if(!accessEnabled()){
  const headers=privateHeaders();headers.set('Location',destination);
  return new Response(null,{status:303,headers});
 }
 return keys?page(destination):page('/','Private access is not configured.',503);
}

export async function POST(request:NextRequest){
 const keys=getAccessKeys();
 if(!keys)return page('/','Private access is not configured.',503);
 if(!sameSiteForm(request))return page('/','This request did not come from the sign-in page.',403);
 if(!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return page('/','Invalid sign-in request.',400);
 const body=request.body?.getReader();if(!body)return page('/','Invalid sign-in request.',400);
 let bytes=0;const decoder=new TextDecoder();let form='';
 try{
  for(;;){const {done,value}=await body.read();if(done)break;bytes+=value.byteLength;if(bytes>2048){await body.cancel();return page('/','Sign-in request too large.',413);}form+=decoder.decode(value,{stream:true});}
  form+=decoder.decode();
 }catch{return page('/','Invalid sign-in request.',400);}
 const fields=new URLSearchParams(form),next=safeAccessNext(fields.get('next'));
 const ip=(request.headers.get('x-vercel-forwarded-for')||request.headers.get('x-forwarded-for')||'local').split(',')[0].trim().slice(0,80);
 if(!allowAttempt(ip)){
  const response=page(next,'Too many attempts. Wait a few minutes before trying again.',429);
  response.headers.set('Retry-After','120');return response;
 }
 if(!await verifyAccessCode(fields.get('code')??'',keys))return page(next,'Incorrect passcode.',401);
 const headers=privateHeaders();
 const session=mintAccessSession(keys),secure=secureAt(request);
 headers.append('Set-Cookie',writeSessionCookie(session,secure));
 headers.append('Set-Cookie',writeEntryCookie(mintAccessEntry(session,next,keys),secure));
 headers.set('Location',next);
 return new Response(null,{status:303,headers});
}
