import {ShapeUtils,Vector2} from 'three';
import type {RideBuilding, WorldPoint} from './world';
import {mappedRoof} from './infrastructure';
import {closedRing,inFootprint} from './streetscape';

type P3=[number,number,number];
type BuildingVolume = Pick<RideBuilding,'height'|'minHeight'|'roofShape'|'roofHeight'> & {part?:boolean;volumeTag?:string;roofOrientation?:string;roofDirection?:string};

// Coordinates on dome and onion rings reuse the source polygon. The taper
// is a representative section profile, never presented as a scanned facade.
const dome = [[1,0],[.966,.26],[.866,.50],[.707,.71],[.50,.865],[.26,.966],[0,1]];
const onion = [[.77,0],[.96,.13],[1,.33],[.90,.53],[.67,.70],[.43,.83],[.22,.93],[0,1]];

function partGable(ring:WorldPoint[],b:BuildingVolume){
 if(ring.length<4||ring.length>40||b.roofDirection||
    b.roofOrientation&&!['along','across'].includes(b.roofOrientation))return null;
 const min=Math.max(0,b.minHeight??0),room=b.height-min;
 if(room<.35)return null;
 let length=0,dx=0,dz=0;
 for(let i=0;i<ring.length;i++){
  const a=ring[i],c=ring[(i+1)%ring.length],l=Math.hypot(c[0]-a[0],c[1]-a[1]);
  if(l>length){length=l;dx=(c[0]-a[0])/l;dz=(c[1]-a[1])/l;}
 }
 if(length<.5)return null;
 const nx=b.roofOrientation==='across'?dx:dz,nz=b.roofOrientation==='across'?dz:-dx;
 const axis=(p:WorldPoint)=>p[0]*nx+p[1]*nz;
 const levels=ring.map(axis), lo=Math.min(...levels),hi=Math.max(...levels),center=(lo+hi)/2;
 if(hi-lo<.5)return null;
 const rise=Math.min(room,b.roofHeight&&b.roofHeight>0?b.roofHeight:room);
 const eaves=b.height-rise;
 const height=(p:WorldPoint)=>eaves+rise*Math.max(0,1-2*Math.abs(axis(p)-center)/(hi-lo));
 const at=(p:WorldPoint,y=height(p)):P3=>[p[0],y,p[1]];
 const mix=(p:WorldPoint,q:WorldPoint):WorldPoint=>{
  const a=axis(p),z=axis(q), t=(center-a)/(z-a);
  return [p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])];
 };
 const faces:P3[][]=[],gables:P3[][]=[];
 // Split each triangulated surface at the ridge instead of covering a
 // concave building with the bounding rectangle.
 for(const tri of ShapeUtils.triangulateShape(ring.map(p=>new Vector2(...p)),[])){
  const src=tri.map(i=>ring[i]);
  for(const side of [-1,1]){
   const poly:WorldPoint[]=[];
   for(let k=0;k<3;k++){
    const p=src[k],q=src[(k+1)%3],a=side*(axis(p)-center),z=side*(axis(q)-center);
    if(a>=-1e-7)poly.push(p);
    if(a*z<0)poly.push(mix(p,q));
   }
   for(let j=1;j+1<poly.length;j++)faces.push([at(poly[0]),at(poly[j]),at(poly[j+1])]);
  }
 }
 for(let i=0;i<ring.length;i++){
  const p=ring[i],q=ring[(i+1)%ring.length],a=axis(p)-center,z=axis(q)-center;
  const edge=a*z<0?[p,mix(p,q),q]:[p,q];
  for(let j=1;j<edge.length;j++){
   const x=edge[j-1],y=edge[j];
   if(height(x)>eaves+.02||height(y)>eaves+.02)gables.push([at(x,eaves),at(y,eaves),at(x)],[at(x),at(y,eaves),at(y)]);
  }
 }
 return faces.length?{eaves,roofHeightBasis:b.roofHeight?'OSM roof height tag':'Modeled ridge within tagged part height',faces,gables}:null;
}

export function buildingRoof(rings:WorldPoint[][],b:BuildingVolume){
 const fallback=()=>mappedRoof(rings,b);
 const shape=b.roofShape??'';
 if(b.part&&shape==='gabled'&&rings.length===1)return partGable(closedRing(rings[0]),b)??fallback();
 if(!(shape==='dome'||shape==='onion'||shape==='pyramidal'&&b.part)||rings.length!==1||b.roofDirection||b.roofOrientation)return fallback();
 // A tagged onion/dome is only modeled on a convex source ring. For an odd
 // or holed shape, retaining the outline without invented curvature wins.
 const ring=closedRing(rings[0]);
 if(ring.length<(shape==='pyramidal'?3:5)||ring.length>128)return fallback();
 let sign=0;
 for(let i=0;i<ring.length;i++){
   const [a,z]=ring[i],[c,d]=ring[(i+1)%ring.length],[e,f]=ring[(i+2)%ring.length];
   const cross=(c-a)*(f-d)-(d-z)*(e-c);if(Math.abs(cross)<.003)continue;
   if(sign&&Math.sign(cross)!==sign)return fallback();sign=Math.sign(cross);
 }
 if(!sign)return fallback();
 const mid:WorldPoint=ring.reduce<WorldPoint>((p,c)=>[p[0]+c[0]/ring.length,p[1]+c[1]/ring.length],[0,0]);
 if(!inFootprint(mid,[ring]))return fallback();
 const top=b.height, min=Math.max(0,b.minHeight??0);
 const extent=top-min;
 if(extent<.4)return fallback();
 const diameter=Math.min(Math.max(...ring.map(p=>p[0]))-Math.min(...ring.map(p=>p[0])),Math.max(...ring.map(p=>p[1]))-Math.min(...ring.map(p=>p[1])));
 const rise=Math.min(extent,b.roofHeight&&b.roofHeight>0?b.roofHeight:b.part&&min>0?extent:Math.min(diameter*.46,extent*.38));
 if(rise<.25)return fallback();
 const eaves=top-rise;
 const profile=shape==='onion'?onion:shape==='pyramidal'?[[1,0],[0,1]]:dome;
 const faces:P3[][]=[];
 for(let j=0;j<profile.length-1;j++){
  const [r0,y0]=profile[j],[r1,y1]=profile[j+1];
  const at=([x,z]:WorldPoint,r:number,h:number):P3=>[mid[0]+(x-mid[0])*r,eaves+rise*h,mid[1]+(z-mid[1])*r];
  for(let k=0;k<ring.length;k++){
   const a=ring[k],b=ring[(k+1)%ring.length];
   const A=at(a,r0,y0),B=at(b,r0,y0),C=at(a,r1,y1),D=at(b,r1,y1);
   if(sign>0)faces.push([A,C,B]);else faces.push([A,B,C]);
   if(r1>0){if(sign>0)faces.push([C,D,B]);else faces.push([C,B,D]);}
  }
 }
 return {eaves,roofHeightBasis:b.roofHeight?'OSM roof height tag':'Representative profile constrained by tagged part bounds',faces,gables:[] as P3[][]};
}
