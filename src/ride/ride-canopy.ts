import {createRoadIndex,type RideWorld,type WorldPoint} from './world';
import {inFootprint,stable} from './streetscape';
export type RideTree=[number,number,number,number];

// Stable illustrative positions in mapped green polygons, not a tree census.
// Uses full footprints when packing the streamed dataset so a late-building
// load never reveals a tree that has already been placed inside that building.
export function buildRideCanopy(world:RideWorld,road=createRoadIndex(world)):RideTree[]{
 const footprintGrid=new Map<string,RideWorld['buildings']>();
 const keyFor=(x:number,z:number)=>Math.floor(x/45)+':'+Math.floor(z/45);
 for(const b of world.buildings){
  if(b.part&&b.minHeight&&b.minHeight>2)continue;
  const p=b.rings[0];if(!p?.length)continue;
  const xs=p.map(v=>v[0]),zs=p.map(v=>v[1]);
  for(let x=Math.floor(Math.min(...xs)/45);x<=Math.floor(Math.max(...xs)/45);x++)
  for(let z=Math.floor(Math.min(...zs)/45);z<=Math.floor(Math.max(...zs)/45);z++){
   const k=x+':'+z,arr=footprintGrid.get(k);if(arr)arr.push(b);else footprintGrid.set(k,[b]);
  }
 }
 const waterRings=world.water.map(v=>v.rings), result:RideTree[]=[], counts=new Map<string,number>();
 const size=Math.max(160,world.tileSize??200);
 for(const green of world.greens){
  const outer=green.rings[0];if(!outer?.length)continue;
  const xs=outer.map(p=>p[0]),zs=outer.map(p=>p[1]);
  const minX=Math.min(...xs),minZ=Math.min(...zs),maxX=Math.max(...xs),maxZ=Math.max(...zs),rand=stable(green.id);
  const tries=Math.min(880,Math.round((maxX-minX)*(maxZ-minZ)/270));
  for(let i=0;i<tries;i++){
   const p:WorldPoint=[minX+rand()*(maxX-minX),minZ+rand()*(maxZ-minZ)];
   if(p[0]<world.bounds[0]||p[0]>world.bounds[2]||p[1]<world.bounds[1]||p[1]>world.bounds[3]||!inFootprint(p,green.rings)||road.isDrivable(...p,-1.8))continue;
   if((footprintGrid.get(keyFor(...p))??[]).some(b=>inFootprint(p,b.rings))||waterRings.some(r=>inFootprint(p,r)))continue;
   const k=Math.floor(p[0]/size)+':'+Math.floor(p[1]/size), count=counts.get(k)??0;
   if(count>=110)continue;
   counts.set(k,count+1);result.push([p[0],p[1],4+rand()*6,Math.floor(rand()*5)]);
  }
 }
 return result;
}
