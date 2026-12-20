import Link from 'next/link';
export default function Home(){
 return <div className="landing">
  <section className="hero"><div className="radar" aria-hidden /><div className="hero-copy">
   <p className="eyebrow"><span className="dot"/> FIELD BUILD 01 <span className="quiet">/</span> 12.97° N · 77.59° E</p>
   <h1>The city is<br/><em>your road.</em></h1>
   <p>Take a motorcycle through mapped streets in central Bengaluru. Then step off the bike and see the city from a different angle.</p>
   <div className="hero-actions"><Link className="primary" href="/play">Start free ride <span>↗</span></Link><Link className="secondary" href="/explore">Open the atlas</Link></div>
  </div><div className="coordinates" aria-hidden><span>KARNATAKA · IN</span><b>BLR<span>/</span>01</b><small>CENTRAL RIDING SECTOR</small></div></section>
  <section aria-label="Experiences" className="modes">
    <Link href="/play"><small>01 / PLAY</small><h2>Free Ride</h2><p>Guest play on mapped central streets. No account required.</p><span>↗</span></Link>
    <Link href="/explore"><small>02 / INSPECT</small><h2>Digital Twin</h2><p>Explore buildings, infrastructure and mapped landmarks.</p><span>↗</span></Link>
    <Link href="/cinematic"><small>03 / WATCH</small><h2>City Signal</h2><p>A nine-chapter film built from the same Bengaluru atlas.</p><span>↗</span></Link>
  </section>
  <footer className="credits">Mapped geography: <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>. Bengaluru free ride follows mapped surface streets. Traffic and pedestrians are simulated.</footer>
 </div>;
}
