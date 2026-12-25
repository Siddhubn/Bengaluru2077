import {atlasFrameSrc} from '../../../atlas/atlas-access.js';
export const metadata={title:'City Signal'};
export default async function Cinematic({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const q=new URLSearchParams();
 for(const [key,value] of Object.entries(await searchParams))if(typeof value==='string')q.set(key,value);
 return <iframe className="atlas-frame" title="namooru-RCB City Signal film" src={atlasFrameSrc('cinematic',q)} allowFullScreen/>;
}
