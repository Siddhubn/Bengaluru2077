import {atlasFrameSrc} from '../../../atlas/atlas-access.js';
export const metadata={title:'Digital Twin Explorer'};
export default async function Explore({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const q=new URLSearchParams();
 for(const [key,value] of Object.entries(await searchParams))if(typeof value==='string')q.set(key,value);
 return <iframe className="atlas-frame" title="namooru-RCB Digital Twin Explorer" src={atlasFrameSrc('explore',q)} allowFullScreen/>;
}
