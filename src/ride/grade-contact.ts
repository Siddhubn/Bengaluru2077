import type {RideStructure,WorldPoint} from './world';
export type GradeHit={road:RideStructure;at:WorldPoint;distance:number;height:number;width:number;heading:number};
export function gradeHits(roads:RideStructure[],x:number,z:number,pad=0):GradeHit[]{
 const hits:GradeHit[]=[];
 for(const road of roads){
  const ys=road.profile;if(!ys||road.kind!=='road'||ys.length!==road.points.length)continue;
  const half=road.width*.5+pad;
  for(let i=1;i<road.points.length;i++){
   const a=road.points[i-1],b=road.points[i];
   if(x<Math.min(a[0],b[0])-half||x>Math.max(a[0],b[0])+half||z<Math.min(a[1],b[1])-half||z>Math.max(a[1],b[1])+half)continue;
   const dx=b[0]-a[0],dz=b[1]-a[1],n=dx*dx+dz*dz;if(n<.001)continue;
   const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/n));
   const at:WorldPoint=[a[0]+t*dx,a[1]+t*dz],distance=Math.hypot(x-at[0],z-at[1]);
   if(distance<=half)hits.push({road,at,distance,height:ys[i-1]+t*(ys[i]-ys[i-1]),width:road.width,heading:Math.atan2(dx,-dz)});
  }
 }
 return hits;
}
export function chooseDriveSurface(ground:boolean,hits:GradeHit[],referenceY:number|undefined){
 const y=referenceY??0;
 const plausible=hits.filter(r=>Math.abs(r.height-y)<=1.15);
 let selected:GradeHit|undefined;
 let score=ground&&Math.abs(y)<=1.15?Math.abs(y)+.14:Infinity;
 for(const candidate of plausible){
  const weight=Math.abs(candidate.height-y)+candidate.distance/Math.max(2,candidate.width)*.38;
  if(weight<score){score=weight;selected=candidate;}
 }
 if(selected)return {height:selected.height,grade:selected};
 return ground&&Math.abs(y)<=1.15?{height:0,grade:undefined}:undefined;
}

export function coveredUnderpass(tag?:string){return !!tag&&['yes','tunnel','flooded','cut_and_cover'].includes(tag);}
