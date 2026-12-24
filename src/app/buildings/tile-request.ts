import {checkAccessResponse} from '../../auth/client-access';
import {RideRequestTimeout,withRideDeadline} from '../../ride/request-deadline';
import type {Feature} from './city-scene';

/** Each attempt includes headers and body in its deadline. Under a delayed
 * browser/transport, even a 200 can time out before its body is decoded.
 * Retry that transient condition once within the same owner/concurrency slot.
 * Authorization, invalid data and HTTP errors keep their existing handling;
 * an obsolete view aborts immediately instead of initiating another request. */
export async function requestBuildingTile(id:string,count:number|undefined,parent:AbortSignal,timeoutMs=12000):Promise<Feature[]>{
 for(let attempt=0;attempt<2;attempt++){
  try{
   return await withRideDeadline(parent,async signal=>{
    const response=await fetch('/api/buildings?tile='+encodeURIComponent(id),{cache:'no-store',signal});
    signal.throwIfAborted();
    checkAccessResponse(response);
    if(!response.ok)throw Error('Tile unavailable');
    const tile=await response.json();
    signal.throwIfAborted();
    if(tile.id!==id||!Array.isArray(tile.buildings)||tile.buildings.length!==count)throw Error('Unexpected tile');
    return tile.buildings;
   },timeoutMs);
  }catch(error){
   parent.throwIfAborted();
   if(!(error instanceof RideRequestTimeout)||attempt!==0)throw error;
  }
 }
 throw Error('Building tile unavailable');
}
