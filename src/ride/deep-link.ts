import {isAccessExpired} from '../auth/client-access';
import type {RideLandmark,RideBuilding} from './world';
export type StartLinkIssue='unknown'|'unavailable'|null;
type StartSelection={start:RideLandmark;fallback:RideLandmark;issue:StartLinkIssue;explicit:boolean};
export function selectLinkedStart(landmarks:readonly RideLandmark[],defaultId:string,requested:string|null):StartSelection{
 const fallback=landmarks.find(s=>s.id===defaultId)??landmarks[0];
 if(!fallback)throw Error('No mapped ride starts are available.');
 const explicit=requested!==null,match=explicit?landmarks.find(s=>s.id===requested):fallback;
 return {start:match??fallback,fallback,issue:explicit&&!match?'unknown':null,explicit};
}
export async function prepareLinkedStart(selection:StartSelection,prepare:(spot:RideLandmark)=>Promise<RideLandmark>,onAttempt:(id:string)=>void,signal:AbortSignal){
 const attempt=async(spot:RideLandmark)=>{signal.throwIfAborted();onAttempt(spot.id);const spawn=await prepare(spot);signal.throwIfAborted();return spawn;};
 try{return {spawn:await attempt(selection.start),issue:selection.issue};}
 catch(error){
  // Never fall back on access expiry, cancellation, or a failed default.
  // A known but temporarily unavailable linked area may use the ordinary
  // default only if that default is independently primed and usable.
  if(signal.aborted||isAccessExpired(error)||!selection.explicit||selection.issue||selection.start.id===selection.fallback.id)throw error;
  // If this fallback itself loses access, re-entry still retries the
  // original valid link. Publish the canonical fallback only on success.
  signal.throwIfAborted();
  const spawn=await prepare(selection.fallback);signal.throwIfAborted();
  onAttempt(spawn.id);
  return {spawn,issue:'unavailable' as const};
 }
}
export function resolveLinkedBuilding(requested:string|null,showcase:readonly number[],buildings:readonly RideBuilding[]){
 if(requested===null||!/^\d{1,16}$/.test(requested))return undefined;
 const id=Number(requested);
 return Number.isSafeInteger(id)&&id>0&&showcase.includes(id)?buildings.find(b=>b.id===id&&!b.part):undefined;
}
export function rideLinkNotice(start:StartLinkIssue,buildingUnavailable:boolean,fallbackName:string){
 if(!start&&!buildingUnavailable)return null;
 const reason=start&&buildingUnavailable?'Linked start and building view are unavailable.':
  start==='unknown'?'Linked start was not found.':start==='unavailable'?'Linked start could not load.':'Linked building view is unavailable.';
 return {text:reason+' Your ride started at '+fallbackName+'.',buildingUnavailable};
}
