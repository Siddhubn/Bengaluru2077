/** Client-only classification of protected app responses. Never infer expiry from a generic HTML/error body. */
export class AccessExpiredError extends Error {
 constructor(){super('Your ride access expired. Re-enter the passcode.');this.name='AccessExpiredError';}
}
export function isAccessExpired(error:unknown):error is AccessExpiredError{return error instanceof AccessExpiredError;}
export function checkAccessResponse(response:Pick<Response,'status'|'redirected'|'url'>,origin=typeof location!=='undefined'?location.origin:''){
 if(response.status===401)throw new AccessExpiredError();
 if(response.redirected&&origin&&response.url){
  try{const final=new URL(response.url);if(final.origin===origin&&(final.pathname==='/access'||final.pathname==='/access/'))throw new AccessExpiredError();}
  catch(error){if(isAccessExpired(error))throw error;}
 }
}
/** Return only to known game parameters and a selected public start ID, never a credential or cached map. */
export function rideAccessHref(search:string,start?:string){
 const previous=new URLSearchParams(search),next=new URLSearchParams();
 const world=previous.get('world');if(world==='west'||world==='central')next.set('world',world);
 if(previous.get('scenery')==='full')next.set('scenery','full');
 if(previous.get('benchmark')==='1')next.set('benchmark','1');
 const chosen=start??previous.get('start');if(chosen&&/^[a-zA-Z0-9_-]{1,100}$/.test(chosen))next.set('start',chosen);
 const building=previous.get('building');if(!start&&building&&/^\d{1,16}$/.test(building))next.set('building',building);
 const query=next.toString();return '/access?next='+encodeURIComponent('/play'+(query?'?'+query:''));
}
