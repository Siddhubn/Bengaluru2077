import type {CityStream} from './city-stream';
import type {BikePose} from './physics';
// The building camera may evict the paused rider's CPU and GPU neighborhood.
// Keep the rider frozen until a rendered local world is available again.
export type RideReturnPhase='idle'|'loading'|'failed';
export type RideWorldStatus='loaded'|'loading'|'retry';
export const RIDE_RETURN_TIMEOUT_MS=25_000;
export function createRideReturnGate(timeout=RIDE_RETURN_TIMEOUT_MS){
 let phase:RideReturnPhase='idle',deadline=0;
 return {
  get phase(){return phase;},
  start(now:number){phase='loading';deadline=now+timeout;},
  check(now:number,world:RideWorldStatus){
   if(phase!=='loading')return phase;
   if(world==='loaded')phase='idle';
   else if(world==='retry'||now>=deadline)phase='failed';
   return phase;
  },
  cancel(){phase='idle';}
 };
}

// Match level-aware collision coverage, without treating a pre-existing
// obstacle as a load failure or requiring irrelevant ground data on a deck.
export function riderDataStatus(city:CityStream,p:BikePose):RideWorldStatus{
 const {x,z}=p,y=p.y-.82,surface=city.citySurfaceAt(x,z,y),height=surface?.height??y;
 const ground=!surface?.grade&&Math.abs(height)<=.48;
 const coverage=[city.groundStatus(x,z),height>-.85?city.buildingCoverage(x,z):'loaded',
  ground?city.detailCoverage(x,z):'loaded',p.rideSurface==='ground'?city.waterCoverage():'loaded'];
 return coverage.includes('retry')?'retry':coverage.includes('loading')?'loading':'loaded';
}
