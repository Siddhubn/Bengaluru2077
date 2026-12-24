import type {CityStream} from './city-stream';
import type {BikeMovementContact} from './physics';

type Traffic=(x:number,z:number,y:number)=>readonly[number,number]|null|undefined;
/** Use a single level-aware contact decision for riding and local recovery. */
export function cityRideContact(city:CityStream,x:number,z:number,y?:number,traffic?:Traffic,flyoverSupport?:(x:number,z:number,y:number)=>boolean):BikeMovementContact {
 if(!city.insideCity(x,z))return {blockedBy:'city-limit'};
 const surface=city.citySurfaceAt(x,z,y);
 const height=surface?.height??y??0,ground=!surface?.grade&&Math.abs(height)<=.48;
 const recoveryLayer=surface?surface.grade?.road.level??0:undefined;
 // Ground detail is not a deck collider, and below-ground rides do not
 // collide with buildings. Missing relevant data is a soft boundary, never
 // treated as empty space (or as a crash-worthy solid obstacle).
 const coverage=[ground?city.detailCoverage(x,z):'loaded',height>-.85?city.buildingCoverage(x,z):'loaded'];
 if(coverage.includes('retry'))return {blockedBy:'unavailable',recoveryLayer};
 if(coverage.includes('loading'))return {blockedBy:'loading',recoveryLayer};
 if(ground&&city.contactDetail(x,z,0,true))return {blockedBy:'divider',recoveryLayer};
 if(ground&&city.contactMetro(x,z))return {blockedBy:'metro-support',recoveryLayer};
 if(flyoverSupport?.(x,z,height))return {blockedBy:'road-support',recoveryLayer};
 if(height>-.85&&city.buildingAt(x,z,height))return {blockedBy:'building',recoveryLayer};
 if(!surface){
  if(!ground){
   const grade=city.sampleSurface(x,z,y,.9)?.grade;
   if(grade)return {blockedBy:'rail-guard',recoveryLayer:grade.road.level};
  }
  if(ground&&city.waterAt(x,z))return {blockedBy:'water'};
  if(ground&&city.openTrenchAt(x,z))return {blockedBy:'rail-guard'};
  const coverage=city.groundStatus(x,z),buildings=city.buildingCoverage(x,z),water=city.waterCoverage();
  return {blockedBy:coverage==='retry'||buildings==='retry'||water==='retry'?'unavailable':
    coverage==='loading'||buildings==='loading'||water==='loading'?'loading':'road-edge'};
 }
 const vehicle=traffic?.(x,z,surface.height);
 return vehicle?{surface,blockedBy:'traffic',obstacleVelocity:vehicle,recoveryLayer}:{surface,blockedBy:null,recoveryLayer};
}
