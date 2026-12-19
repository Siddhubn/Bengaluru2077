import Link from 'next/link';
import type { Metadata } from 'next';
import './style.css';
export const metadata:Metadata={title:{default:'Bengaluru 2077 | The City Is Your Road',template:'%s | Bengaluru 2077'},description:'An open-world motorcycle prototype, interactive 3D atlas, and cinematic portrait based on the mapped streets of Bengaluru.'};
export default function Layout({children}:{children:React.ReactNode}) {
 return <html lang="en"><body><a className="skip-to" href="#content">Skip navigation</a><header className="top"><Link href="/" className="brand"><span>BLR</span><b> BENGALURU 2077</b></Link><nav aria-label="Experiences"><Link href="/play">Ride</Link><Link href="/explore">Explore</Link><Link href="/buildings">Buildings</Link><Link href="/cinematic">Watch</Link></nav></header><main id="content">{children}</main></body></html>;
}
