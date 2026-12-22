import type {RideStructure,WorldPoint as Point} from './world';
import {roadBridge,sameRoadDeckLevel} from './road-viaduct';

type Frame={normal:Point;halfWidth:number};
const tangent=(a:Point,b:Point):Point|undefined=>{
 const dx=b[0]-a[0],dz=b[1]-a[1],n=Math.hypot(dx,dz);
 return n>.035?[dx/n,dz/n]:undefined;
};
const dot=(a:Point,b:Point)=>a[0]*b[0]+a[1]*b[1];
const right=(v:Point):Point=>[v[1],-v[0]];
const negate=(v:Point):Point=>[-v[0],-v[1]];

/**
 * Only original way seams, or a single aligned continuation at an actual
 * source node and matching level, may share a bridge edge frame. A projected
 * crossing, an overlapping lane, or an ambiguous split is never a join.
 */
function continuation(f:RideStructure,edge:number,other:readonly RideStructure[],desired:Point){
 const p=f.points[edge],id=f.nodeIds?.[edge],y=f.profile?.[edge];
 if(y===undefined)return undefined;
 const candidates:{v:Point;w:number;score:number;way:number}[]=[];
 for(const road of other){
  if(road===f||!roadBridge(road)||!sameRoadDeckLevel(f,road))continue;
  for(const j of [0,road.points.length-1]){
   const q=road.points[j],n=road.nodeIds?.[j];
   if(Math.hypot(p[0]-q[0],p[1]-q[1])>.035||Math.abs(y-road.profile![j])>.055)continue;
   if((id||n)?!id||!n||id!==n:road.id!==f.id)continue;
   const v=tangent(q,road.points[j===0?1:j-1]);
   if(!v)continue;
   const score=dot(desired,v);
   if(score<.88)continue;
   candidates.push({v,w:road.width,score,way:road.id});
  }
 }
 const same=candidates.filter(c=>c.way===f.id);
 const eligible=(same.length?same:candidates).sort((a,b)=>b.score-a.score||a.way-b.way);
 if(!eligible.length||(eligible.length>1&&eligible[0].score-eligible[1].score<.04&&dot(eligible[0].v,eligible[1].v)<.9997))return undefined;
 return eligible[0];
}

export function deckEdgeFrames(f:RideStructure,nearby:readonly RideStructure[]):Frame[]{
 return f.points.map((p,i)=>{
  let a=i>0?tangent(f.points[i-1],p):undefined;
  let b=i+1<f.points.length?tangent(p,f.points[i+1]):undefined;
  let halfWidth=f.width*.5;
  if(!a&&i===0&&b){
   const prev=continuation(f,0,nearby,negate(b));
   if(prev){a=negate(prev.v);halfWidth=(f.width+prev.w)*.25;}
  }else if(!b&&i===f.points.length-1&&a){
   const next=continuation(f,i,nearby,a);
   if(next){b=next.v;halfWidth=(f.width+next.w)*.25;}
  }
  if(!a||!b||dot(a,b)<.35)return {normal:right(b??a??[1,0]),halfWidth};
  const A=right(a),B=right(b),sum:[number,number]=[A[0]+B[0],A[1]+B[1]],len=Math.hypot(...sum);
  const u:[number,number]=[sum[0]/len,sum[1]/len],miter=Math.min(1.16,1/Math.max(.1,dot(u,A)));
  return {normal:[u[0]*miter,u[1]*miter],halfWidth};
 });
}

export function deckEdgePoint(f:RideStructure,frames:readonly Frame[],i:number,fraction:number){
 const p=f.points[i],n=frames[i].normal,offset=frames[i].halfWidth*fraction;
 return [p[0]+n[0]*offset,p[1]+n[1]*offset] as Point;
}
