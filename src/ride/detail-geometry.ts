import * as T from 'three';
import type {WorldPoint} from './world';
import {featureWidth,nonSurface,type RoadDetail} from './road-detail';
import {medianFurniture} from './street-furniture';
export type DetailBatch={surface:number[];colors:number[];paint:number[];counts:Record<string,number>};
type RoadMatch={x:number;z:number;distance:number;a:WorldPoint;b:WorldPoint;road:{id:number;width:number}};
type Match=(x:number,z:number,r:number)=>RoadMatch|null;

export function streetDetailGeometry(features:RoadDetail[],nearest:Match,onPavement?:(x:number,z:number)=>boolean):DetailBatch{
 const out:DetailBatch={surface:[],colors:[],paint:[],counts:{}};
 const tone={concrete:new T.Color(0xaca59a),slabs:new T.Color(0xa99b86),gravel:new T.Color(0x9a8569),kerb:new T.Color(0xaca696),guard:new T.Color(0x8a9a9e),island:new T.Color(0x5e6a45),post:new T.Color(0x7c8b86)};
 const point=(a:WorldPoint,y:number,dst:number[],c?:T.Color)=>{dst.push(a[0],y,a[1]);if(c)out.colors.push(c.r,c.g,c.b);};
 const quad=(a:WorldPoint,b:WorldPoint,c:WorldPoint,d:WorldPoint,y1:number,y2:number,y3:number,y4:number,shade?:T.Color)=>{
  const dst=shade?out.surface:out.paint;
  point(a,y1,dst,shade);point(b,y2,dst,shade);point(c,y3,dst,shade);point(a,y1,dst,shade);point(c,y3,dst,shade);point(d,y4,dst,shade);
 };
 const shape=(a:WorldPoint,b:WorldPoint,w:number,h:number,color?:T.Color,base=h)=>{
  const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(len<.035)return;
  const nx=dz/len*w/2,nz=-dx/len*w/2;
  const A:WorldPoint=[a[0]+nx,a[1]+nz],B:WorldPoint=[b[0]+nx,b[1]+nz],C:WorldPoint=[b[0]-nx,b[1]-nz],D:WorldPoint=[a[0]-nx,a[1]-nz];
  quad(A,B,C,D,h,h,h,h,color);
  if(color&&base<h){
   quad(A,B,B,A,base,base,h,h,color);quad(D,C,C,D,base,base,h,h,color);
   quad(A,D,D,A,base,base,h,h,color);quad(B,C,C,B,base,base,h,h,color);
  }
 };
 const post=(p:WorldPoint,r:number,h:number,c:T.Color)=>shape([p[0]-r,p[1]],[p[0]+r,p[1]],r*2,h,c,0);
 for(const f of features){
  if(nonSurface(f))continue;
  const before=out.surface.length+out.paint.length;
  if(f.kind==='median'&&f.rings&&f.rings[0]?.length>=3){
   const rings=f.rings,verts=rings.flat(),vectors=rings.map(r=>r.map(p=>new T.Vector2(...p)));
   for(const indices of T.ShapeUtils.triangulateShape(vectors[0],vectors.slice(1)))for(const i of indices)point(verts[i],.20,out.surface,tone.island);
   if(!/asphalt|concrete|paving/.test(f.tags.surface??'')&&!f.tags.kerb?.includes('lowered')&&rings.length===1){
    medianFurniture({positions:out.surface,colors:out.colors},rings[0],'mapped');
   }
   for(const ring of rings)for(let i=0;i<ring.length;i++)shape(ring[i],ring[(i+1)%ring.length],.17,.22,tone.kerb,.02);
  }else if(f.kind==='zebra'){
   if(f.type==='node'&&f.pairedWay)continue;
   const mid=f.point??f.points?.[Math.floor((f.points?.length??0)/2)];if(!mid)continue;
   // A point gives the mapped position, not the crossing's length or angle.
   // Prefer explicit path geometry, then match an actual nearby surface road.
   const road=nearest(mid[0],mid[1],f.point?8:10)??(f.points?.[0]?nearest(...f.points[0],9):null);
   if(!road)continue;
   const path=f.points,dx=road.b[0]-road.a[0],dz=road.b[1]-road.a[1],len=Math.hypot(dx,dz);
   if(len<.05)continue;
   let left:WorldPoint,right:WorldPoint;
   if(path?.length){
    left=path[0];right=path.at(-1)!;
    if(Math.hypot(right[0]-left[0],right[1]-left[1])>37)continue;
   }else{
    const w=Math.min(13,road.road.width/2+.05);
    right=[mid[0]+dz*w/len,mid[1]-dx*w/len];left=[mid[0]-dz*w/len,mid[1]+dx*w/len];
   }
   const ux=right[0]-left[0],uz=right[1]-left[1],span=Math.hypot(ux,uz);
   if(span<.4)continue;
   // Markings are inferred dimensions at a mapped location, not surveyed paint.
   // Along the crossing vector alternate pavement gaps and white rectangles.
   const stripeWidth=featureWidth(f,2.7),nx=ux/span,nz=uz/span;
   for(let start=.1;start<span-.2;start+=.92){
    const stop=Math.min(span-.06,start+.45);if(stop-start<.12)continue;
    const cx=left[0]+(start+stop)/2*nx,cz=left[1]+(start+stop)/2*nz;
    const a:WorldPoint=[cx-nz*stripeWidth/2,cz+nx*stripeWidth/2],b:WorldPoint=[cx+nz*stripeWidth/2,cz-nx*stripeWidth/2];
    if(!onPavement)shape(a,b,stop-start,.057);
    else if(onPavement(cx,cz)){
     // Keep zebra paint on the carriageway, not on its raised reservation or sidewalk.
     const pieces=Math.max(1,Math.ceil(stripeWidth/.32));
     for(let j=0;j<pieces;j++){
      const m=(j+.5)/pieces,MX=a[0]+(b[0]-a[0])*m,MZ=a[1]+(b[1]-a[1])*m;
      if(!onPavement(MX,MZ))continue;
      const at=(t:number):WorldPoint=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
      shape(at(j/pieces),at((j+1)/pieces),stop-start,.057);
     }
    }
   }
  }else if(f.kind==='footpath'&&f.points?.length){
   const tagged=f.tags.footway==='sidewalk',width=featureWidth(f,tagged?1.65:1.45),color=/gravel|ground|dirt/.test(f.tags.surface??'')?tone.gravel:/paving|brick|sett/.test(f.tags.surface??'')?tone.slabs:tone.concrete;
   const height=tagged?.135:.024;
   for(let i=1;i<f.points.length;i++)shape(f.points[i-1],f.points[i],width,height,color,tagged?.016:height);
  }else if(f.kind==='kerb'||f.kind==='guard_rail'||f.kind==='jersey_barrier'||f.kind==='bollard'){
   if(f.point&&f.kind!=='kerb')post(f.point,f.kind==='jersey_barrier'?.32:.12,.74,tone.post);
   if(f.kind==='kerb'&&f.point)post(f.point,.082,.115,tone.kerb);
   if(f.points){
    for(let i=1;i<f.points.length;i++){
     const a=f.points[i-1],b=f.points[i];
     if(f.kind==='kerb')shape(a,b,.19,.15,tone.kerb,0);
     if(f.kind==='jersey_barrier')shape(a,b,.48,.77,tone.concrete,.02);
     if(f.kind==='guard_rail'){
      shape(a,b,.19,.73,tone.guard,.56);
      const n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/3.8);
      for(let j=0;j<n;j++)post([a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n],.055,.68,tone.guard);
     }
    }
   }
  }
  if(before<out.surface.length+out.paint.length)out.counts[f.kind]=(out.counts[f.kind]??0)+1;
 }
 return out;
}
