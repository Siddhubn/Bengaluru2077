import Link from 'next/link';
import type { Metadata, Viewport } from 'next';
import './style.css';
import './install.css';
import InstallApp from '../pwa/install';
import VisitRestore from '../auth/visit-restore';
import {accessEnabled} from '../auth/site-access';
export const viewport:Viewport={width:'device-width',initialScale:1,viewportFit:'cover',themeColor:'#101818'};
export const metadata:Metadata={applicationName:'namooru-RCB',icons:{apple:'/pwa/apple-touch-icon.png',icon:'/pwa/icon-192.png'},title:{default:'namooru-RCB | The City Is Your Road',template:'%s | namooru-RCB'},description:'An open-world motorcycle prototype, interactive 3D atlas, and cinematic portrait based on the mapped streets of Bengaluru.'};
export default function Layout({children}:{children:React.ReactNode}) {
 return <html lang="en"><body><VisitRestore enabled={accessEnabled()}/><a className="skip-to" href="#content">Skip navigation</a><header className="top"><Link href="/" className="brand"><span aria-hidden="true" lang="kn">ನ</span><b>namooru-RCB</b></Link><nav aria-label="Experiences"><Link href="/play">Ride</Link><Link href="/explore">Explore</Link><Link href="/buildings">Buildings</Link><Link href="/cinematic">Watch</Link></nav><InstallApp/></header><main id="content">{children}</main></body></html>;
}
