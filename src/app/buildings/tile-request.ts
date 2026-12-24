import {checkAccessResponse} from '../../auth/client-access';
import {withRideDeadline} from '../../ride/request-deadline';
import type {Feature} from './city-scene';

/** A single request includes both headers and body in its deadline. The owning
 * view controller stays un-aborted on timeout, but an obsolete view cancels
 * immediately even if the transport or JSON decoder is slow to settle. */
export function requestBuildingTile(id:string,count:number|undefined,parent:AbortSignal,timeoutMs=12000):Promise<Feature[]>{
 return withRideDeadline(parent,async signal=>{
  const response=await fetch('/api/buildings?tile='+encodeURIComponent(id),{cache:'no-store',signal});
  signal.throwIfAborted();
  checkAccessResponse(response);
  if(!response.ok)throw Error('Tile unavailable');
  const tile=await response.json();
  signal.throwIfAborted();
  if(tile.id!==id||!Array.isArray(tile.buildings)||tile.buildings.length!==count)throw Error('Unexpected tile');
  return tile.buildings;
 },timeoutMs);
}
