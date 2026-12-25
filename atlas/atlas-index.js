import {checkAtlasAccess} from './atlas-access.js';

// The whole manifest request, including its response body, must be bounded.
// Some browsers/intercepted or stalled transports do not settle promptly
// when their fetch signal aborts. Race an independent rejection as well.
export async function fetchAtlasIndex(file,{signal:parent,timeoutMs=8000,fetcher=globalThis.fetch}={}){
  parent?.throwIfAborted();
  const controller=new AbortController(),signal=controller.signal;
  const abort=()=>controller.abort(parent.reason);
  parent?.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(()=>controller.abort(new Error('Place index request timed out')),timeoutMs);
  let canceled;
  const deadline=new Promise((_,reject)=>{
    canceled=()=>reject(signal.reason);
    signal.addEventListener('abort',canceled,{once:true});
  });
  const read=async()=>{
    const response=await fetcher(file,{signal});
    signal.throwIfAborted();
    checkAtlasAccess(response);
    if(!response.ok)throw new Error('Manifest unavailable');
    const a=await response.json();
    signal.throwIfAborted();
    if(!a?.tiles?.length||!Array.isArray(a.places)||!a.places.every(p=>p&&typeof p.name==='string'&&
      Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lon)&&Math.abs(p.lon)<=180&&
      (p.kn==null||typeof p.kn==='string')&&(p.category==null||typeof p.category==='string')))throw new Error('Invalid manifest');
    return a;
  };
  try{
    const a=await Promise.race([read(),deadline]);
    signal.throwIfAborted();return a;
  }finally{
    clearTimeout(timer);parent?.removeEventListener('abort',abort);signal.removeEventListener('abort',canceled);
    controller.abort();
  }
}
