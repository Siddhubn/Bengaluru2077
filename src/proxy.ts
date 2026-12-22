import {NextResponse,type NextRequest} from 'next/server';
import {isPublicInstallFile} from './pwa/public-files';
import {authorizedCron} from './pwa/push/policy';
import {accessCookie,accessEnabled,entryCookie,getAccessKeys,isAccessDocumentVisit,privateHeaders,safeAccessNext,verifyAccessEntry,verifyAccessSession,writeEntryCookie} from './auth/site-access';

export function proxy(request:NextRequest){
 const path=request.nextUrl.pathname;
 if(path==='/access'||path==='/access/')return NextResponse.next();
 if(isPublicInstallFile(path,request.method))return NextResponse.next();
 // The exact scheduler route has separate bearer authorization, never a game session bypass.
 if(path==='/api/game-notifications/cron'&&request.method==='GET'&&authorizedCron(request.headers.get('authorization'),process.env.CRON_SECRET))return NextResponse.next();
 if(!accessEnabled())return NextResponse.next();
 const keys=getAccessKeys();
 const secure=request.nextUrl.protocol==='https:'||process.env.VERCEL==='1';
 const session=request.cookies.get(accessCookie(secure))?.value;
 const destination=safeAccessNext(path+request.nextUrl.search);
 const documentVisit=isAccessDocumentVisit(path,request.method,request.headers);
 const valid=keys&&session&&verifyAccessSession(session,keys);
 const freshEntry=valid&&documentVisit&&verifyAccessEntry(request.cookies.get(entryCookie(secure))?.value,session, destination,keys);
 if(valid&&(!documentVisit||freshEntry)){
  const response=NextResponse.next();
  response.headers.set('Cache-Control','private, no-store, max-age=0');
  response.headers.set('X-Robots-Tag','noindex, nofollow, noarchive');
  if(freshEntry)response.headers.append('Set-Cookie',writeEntryCookie('',secure));
  return response;
 }
 if(!keys)return new NextResponse('Private access is not configured.',{status:503,headers:privateHeaders('text/plain; charset=utf-8')});
 if(path.startsWith('/api/')||path.startsWith('/_next/')||!['GET','HEAD'].includes(request.method)||
    (!documentVisit&&request.headers.get('sec-fetch-mode')&&request.headers.get('sec-fetch-mode')!=='navigate'&&request.headers.get('accept')?.includes('text/html')===false)){
  return new NextResponse('Private access required.',{status:401,headers:privateHeaders('text/plain; charset=utf-8')});
 }
 const login=new URL('/access',request.url);
 login.searchParams.set('next',destination);
 return NextResponse.redirect(login,{status:307,headers:privateHeaders()});
}

export const config={matcher:'/:path*'};
