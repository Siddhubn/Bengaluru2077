import {createHmac,randomBytes,scrypt,timingSafeEqual} from 'node:crypto';

const ENABLED_IN_PROD=()=>process.env.NODE_ENV!=='development'||process.env.RIDE_ACCESS_REQUIRED==='1';
const TTL_SECONDS=8*60*60;
export const SESSION_TTL=TTL_SECONDS;
const ENTRY_TTL=60;
const b64=/^[A-Za-z0-9_-]+$/;
const opts={N:32768,r:8,p:1,maxmem:96*1024*1024};
export type AccessKeys={salt:Buffer;verifier:Buffer;signatureKey:Buffer};

function readPart(value:string|undefined,length:number){
 if(!value||!b64.test(value))return null;
 const buffer=Buffer.from(value,'base64url');
 return buffer.length===length&&buffer.toString('base64url')===value?buffer:null;
}

export function getAccessKeys(env=process.env):AccessKeys|null{
 const fields=env.RIDE_ACCESS_VERIFIER?.split('.')??[];
 if(fields.length!==2)return null;
 const salt=readPart(fields[0],24),verifier=readPart(fields[1],32),
   signatureKey=readPart(env.RIDE_ACCESS_SIGNING_KEY,32);
 return salt&&verifier&&signatureKey?{salt,verifier,signatureKey}:null;
}

export function accessEnabled(){return ENABLED_IN_PROD()||getAccessKeys()!==null;}
export async function verifyAccessCode(code:string,keys:AccessKeys):Promise<boolean>{
 if(!code||code.length>128)return false;
 const key=await new Promise<Buffer>((resolve,reject)=>{
  scrypt(code,keys.salt,keys.verifier.length,opts,(e,k)=>e?reject(e):resolve(k));
 });
 return timingSafeEqual(key,keys.verifier);
}

const signature=(value:string,key:Buffer)=>createHmac('sha256',key).update('namooru-rcb:access:v1\0').update(value).digest();
export function mintAccessSession(keys:AccessKeys,now=Date.now()){
 const exp=Math.floor(now/1000)+SESSION_TTL;
 const payload=exp+'.'+randomBytes(18).toString('base64url');
 return payload+'.'+signature(payload,keys.signatureKey).toString('base64url');
}
export function verifyAccessSession(token:string|undefined,keys:AccessKeys,now=Date.now()){
 if(!token||token.length>120)return false;
 const parts=token.split('.');
 if(parts.length!==3||!/^\d{10,13}$/.test(parts[0])||!readPart(parts[1],18))return false;
 const t=Number(parts[0]),clock=Math.floor(now/1000),mac=readPart(parts[2],32);
 return !!mac&&t>clock&&t-clock<=SESSION_TTL&&timingSafeEqual(mac,signature(parts[0]+'.'+parts[1],keys.signatureKey));
}

export function safeAccessNext(value:string|null|undefined):string{
 if(!value||value.length>900||!value.startsWith('/')||/^(?:\/\/|\/\\)/.test(value)||/[\\\u0000-\u001f\u007f]/.test(value))return '/';
 try{
  const origin='https://access.local',u=new URL(value,origin);
  if(u.origin!==origin||u.pathname==='/access'||u.pathname.startsWith('/access/'))return '/';
  return u.pathname+u.search;
 }catch{return '/';}
}

export function accessCookie(secure:boolean){return secure?'__Host-namooru_access':'namooru_access_local';}
export function writeSessionCookie(value:string,secure:boolean){
 // Session cookie, not a persistent remember-me cookie. The signed expiry
 // remains enforced server-side even if the browser restores its cookies.
 return accessCookie(secure)+'='+value+'; Path=/; HttpOnly; SameSite=Lax'+(secure?'; Secure':'');
}

// A fresh top-level document must follow a successful passcode submission.
 // Bind the short-lived handoff to both the session and exact redirect target.
 // It is cleared by the first matching document response, not by asset fetches.
const entrySignature=(exp:string,session:string,destination:string,key:Buffer)=>
 createHmac('sha256',key).update('namooru-rcb:entry:v1\0').update(exp+'\0'+session+'\0'+destination).digest();
export function mintAccessEntry(session:string,destination:string,keys:AccessKeys,now=Date.now()){
 const exp=String(Math.floor(now/1000)+ENTRY_TTL);
 return exp+'.'+entrySignature(exp,session,destination,keys.signatureKey).toString('base64url');
}
export function verifyAccessEntry(token:string|undefined,session:string,destination:string,keys:AccessKeys,now=Date.now()){
 if(!token||token.length>80)return false;
 const [exp,value,...extra]=token.split('.'),mac=readPart(value,32),clock=Math.floor(now/1000);
 if(extra.length||!/^\d{10,13}$/.test(exp)||!mac||Number(exp)<=clock||Number(exp)-clock>ENTRY_TTL)return false;
 return timingSafeEqual(mac,entrySignature(exp,session,destination,keys.signatureKey));
}
export function entryCookie(secure:boolean){return secure?'__Host-namooru_entry':'namooru_entry_local';}
export function writeEntryCookie(value:string,secure:boolean){
 return entryCookie(secure)+'='+value+'; Path=/; Max-Age='+(value?ENTRY_TTL:0)+'; HttpOnly; SameSite=Lax'+(secure?'; Secure':'');
}

/** Fetch metadata marks a real document navigation, not the live ride's API
 * requests, Next client routing, or the already-authorized atlas iframe.
 * Older clients without those headers still gate ordinary page requests. */
export function isAccessDocumentVisit(path:string,method:string,headers:Headers){
 if(method!=='GET'||path.startsWith('/api/')||path.startsWith('/_next/'))return false;
 const dest=headers.get('sec-fetch-dest'),mode=headers.get('sec-fetch-mode');
 if(dest==='document')return true;
 // The network-only PWA worker can forward a navigation as a fetch with
 // different Fetch Metadata. Page routes are documents by default, unless
 // Next is explicitly requesting a React Server Component payload.
 if(headers.get('rsc')==='1'||headers.has('next-router-prefetch'))return false;
 if(path==='/'||['/play','/explore','/buildings','/cinematic'].includes(path.replace(/\/$/,'')))return true;
 return !dest&&mode==='navigate';
}

export function privateHeaders(type='text/html; charset=utf-8'){
 return new Headers({'Content-Type':type,'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache',
 'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','X-Robots-Tag':'noindex, nofollow, noarchive',
 'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; manifest-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"});
}

// Fallback only protects one warm Node process; the production WAF enforces
// the separate per-IP limit across the edge. Limit keys are never logged or
// based on a submitted code. First-party Vercel request headers are used.
const attempts=new Map<string,{count:number;until:number}>();
export function allowAttempt(key:string,now=Date.now()){
 const windowMs=120_000,max=5;
 let entry=attempts.get(key);
 if(!entry||entry.until<=now){
  if(attempts.size>=4096)for(const [k,p] of attempts)if(p.until<=now)attempts.delete(k);
  if(attempts.size>=4096&&!attempts.has(key))return false;
  entry={count:0,until:now+windowMs};attempts.set(key,entry);
 }
 return ++entry.count<=max;
}
