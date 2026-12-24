// Shared by the static atlas, its workers, and the Next iframe entry pages.
// Classification is independent of UI; the public standalone atlas does not
// offer a private-site passcode link.
export class AtlasAccessExpired extends Error {
  constructor(){super('Map access expired');this.name='AtlasAccessExpired';this.code='atlas-access-expired';}
}
export const isAtlasAccessExpired=error=>error?.code==='atlas-access-expired';
export function checkAtlasAccess(response,origin=globalThis.location?.origin){
  if(response.status===401)throw new AtlasAccessExpired();
  if(response.redirected&&origin&&response.url){
    try{
      const final=new URL(response.url);
      if(final.origin===origin&&['/access','/access/'].includes(final.pathname))throw new AtlasAccessExpired();
    }catch(e){if(isAtlasAccessExpired(e))throw e;}
  }
}

const numericFields={lat:[12.73,13.25],lon:[77.36,77.89],distance:[5,42000],az:[-Math.PI,Math.PI],
  polar:[.004,2.68],ty:[-500,14000],fov:[24,80],speed:[.25,4],hour:[0,24]};
const choices={camera:['orbit','map','street','drone'],mode:['real','neon','hologram','intel','metro','roads','density','green','blueprint','natural','signal']};
const layers=['buildings','roads','metro','green','water'];
/** Only known, bounded map view properties can cross the protected entry. */
export function safeAtlasView(search,experience){
  const inParams=new URLSearchParams(search),out=new URLSearchParams();
  if(experience==='cinematic'){
    const at=inParams.get('at');
    if(at?.trim()&&Number.isFinite(Number(at))&&Number(at)>=0&&Number(at)<=125)out.set('at',Number(at).toFixed(2));
    return out;
  }
  for(const [key,[min,max]] of Object.entries(numericFields)){
    const v=inParams.get(key);
    if(v?.trim()&&Number.isFinite(Number(v))&&Number(v)>=min&&Number(v)<=max)out.set(key,String(Number(v)));
  }
  for(const [key,allowed] of Object.entries(choices)){
    const v=inParams.get(key);if(allowed.includes(v))out.set(key,v);
  }
  if(inParams.get('cutaway')==='1')out.set('cutaway','1');
  if(inParams.has('layers'))out.set('layers',[...new Set(inParams.get('layers').split(',').filter(v=>layers.includes(v)))].join(','));
  return out;
}
export function atlasAccessHref(experience,search){
  const page=experience==='cinematic'?'cinematic':'explore';
  const query=safeAtlasView(search,page).toString();
  return '/access?next='+encodeURIComponent('/'+page+(query?'?'+query:''));
}
export function atlasFrameSrc(experience,search){
  const p=safeAtlasView(search,experience);
  if(experience!=='cinematic')p.set('view','explore');
  const query=p.toString();
  return '/atlas/index.html'+(query?'?'+query:'');
}
