import * as T from 'three';
import type {RideBuilding,WorldPoint} from './world';

export const gpoId=52058543;
export const gpoFront={yaw:-2.53,distance:86,target:10,name:'Bengaluru General Post Office'} as const;
const anchor:WorldPoint=[52.7,-1078.9];
const sandstone=0xe0c8a9,light=0xf0d9b5,sill=0xb8a180,shade=0x574c3e,metal=0x4b4b35,glass=0x4b5855;
const outerHeight=16.4;
type Point3=[number,number,number];

function aligned(ring:WorldPoint[]){
 if(ring.length!==15)return false;
 const close=(p:WorldPoint,q:WorldPoint)=>Math.hypot(p[0]-q[0],p[1]-q[1])<1.25;
 return close(ring[0],[32,-1075.8])&&close(ring[2],[57.2,-1099.3])&&close(ring[3],[106.7,-1087.4])&&close(ring[14],[40.5,-1027.3]);
}

// Source geometry stays intact in world.json. Refine only the short,
// straight frontage chord which represents the rounded corner in OSM.
export function gpoRenderRing(ring:WorldPoint[]){
 if(!aligned(ring))return ring;
 const angles=[ring[0],ring[2]].map(([x,z])=>Math.atan2(z-anchor[1],x-anchor[0]));
 const radii=[ring[0],ring[2]].map(([x,z])=>Math.hypot(x-anchor[0],z-anchor[1]));
 const [a,b]=angles,delta=(b+2*Math.PI)-a,n=14;
 const arc:WorldPoint[]=Array.from({length:n-1},(_,j)=>{
  const t=(j+1)/n,r=radii[0]+(radii[1]-radii[0])*t;
  return [anchor[0]+r*Math.cos(a+delta*t),anchor[1]+r*Math.sin(a+delta*t)];
 });
 return [ring[0],...arc,...ring.slice(2)];
}
type DimensionInput=Pick<RideBuilding,'id'|'part'|'parentId'|'sourceType'|'parentType'|'height'|'minHeight'|'roofHeight'>;
export function gpoRenderHeights(b:DimensionInput){
 const retained={height:b.height,minHeight:b.minHeight,roofHeight:b.roofHeight};
 if(!b.part&&b.id===gpoId&&(b.sourceType??'way')==='way')return {height:outerHeight,minHeight:b.minHeight,roofHeight:undefined};
 if(!b.part||b.parentId!==gpoId||(b.parentType??'way')!=='way')return retained;
 // Photo-derived exterior proportions, not absolute surveyed heights. Keep
 // the source drum/dome positions; lower the generic 30 m wall and crowns.
 switch(b.id){
  case 373276965:return {height:18.35,minHeight:outerHeight,roofHeight:0};
  case 373276963:return {height:22.4,minHeight:18.35,roofHeight:4.05};
  case 373276971:case 373276972:return {height:17.5,minHeight:outerHeight,roofHeight:0};
  case 373276960:case 373276967:return {height:19.7,minHeight:17.5,roofHeight:2.2};
  default:return retained;
 }
}
export function buildGpoFacade(ring:WorldPoint[],x:number,y:number,z:number){
 const group=new T.Group();group.name='Bengaluru GPO / reference-led exterior';
 group.position.set(x,y,z);
 if(!aligned(ring))return group;
 const contour=gpoRenderRing(ring),pos:number[]=[],col:number[]=[];
 const colors=new Map<number,T.Color>();
 function tri(a:Point3,b:Point3,c:Point3,h:number){
  const color=colors.get(h)??new T.Color(h);colors.set(h,color);
  pos.push(...a,...b,...c);for(let i=0;i<3;i++)col.push(color.r,color.g,color.b);
 }
 type Frame={tx:number;tz:number;nx:number;nz:number;cx:number;cz:number};
 function frame(a:WorldPoint,b:WorldPoint):Frame{
  const span=Math.hypot(b[0]-a[0],b[1]-a[1]),tx=(b[0]-a[0])/span,tz=(b[1]-a[1])/span;
  return {tx,tz,nx:tz,nz:-tx,cx:(a[0]+b[0])/2,cz:(a[1]+b[1])/2};
 }
 const at=(f:Frame,u:number,v:number,n:number):Point3=>[f.cx-x+f.tx*u+f.nx*n,v,f.cz-z+f.tz*u+f.nz*n];
 function box(f:Frame,u:number,v:number,n:number,w:number,h:number,depth:number,color:number){
  if(w<=0||h<=0||depth<=0)return;
  const a=new T.BoxGeometry(w,h,depth),g=a.toNonIndexed(),p=g.getAttribute('position');
  const pt=(i:number)=>at(f,u+p.getX(i),v+p.getY(i),n-p.getZ(i));
  for(let i=0;i<p.count;i+=3)tri(pt(i),pt(i+1),pt(i+2),color);
  g.dispose();a.dispose();
 }
 function pier(f:Frame,u:number,v:number,n:number,w:number,h:number){
  box(f,u,v+.24,n,w*1.32,.48,w*.95,sill);
  box(f,u,v+h*.5,n,w,h,w*.75,sandstone);
  box(f,u,v+h-.28,n,w*1.30,.43,w*.95,light);
 }
 function course(f:Frame,span:number,v:number,w=.65){
  box(f,0,v,.04,span,.25,w,sill);box(f,0,v+.19,.13,span+.04,.13,w+.16,light);
 }
 function opening(f:Frame,u:number,base:number,w:number,h:number,arched:boolean){
  const n=.09,r=w*.5,rise=arched?r*.73:0,spring=base+h-rise,top=base+h;
  const p=(a:number,v:number,d=0)=>at(f,u+a,v,n+d);
  const fill=base<2.5?shade:glass;
  tri(p(-r,base),p(r,base),p(r,spring),fill);tri(p(-r,base),p(r,spring),p(-r,spring),fill);
  for(const side of [-1,1])box(f,u+side*(r+.11),(base+spring)/2,n+.03,.22,spring-base,.24,sill);
  if(arched){
   const steps=10;
   for(let j=0;j<steps;j++){
    const l=j*Math.PI/steps,k=(j+1)*Math.PI/steps;
    const s=(t:number,e:number)=>p(Math.cos(t)*(r+e),spring+Math.sin(t)*(rise+e),e>0?.16:.03);
    tri(p(0,spring,.03),s(l,0),s(k,0),fill);
    tri(s(l,0),s(l,.24),s(k,.24),j===4||j===5?light:sandstone);
    tri(s(l,0),s(k,.24),s(k,0),sill);
   }
  }else box(f,u,top+.12,n+.11,w+.48,.25,.41,light);
  box(f,u,base-.10,n+.09,w+.55,.21,.54,sill);
  box(f,u,base+(spring-base)*.67,n+.095,w-.10,.072,.045,metal);
  for(const side of [-1,0,1])box(f,u+side*w*.235,(base+spring)/2,n+.105,.082,spring-base,.06,metal);
 }
 const firstWing=14;
 // Build the rounded band in one continuous strip. Both runs share the
 // radial offset at each vertex, so the silhouette has no box-step seams.
 function curvedCourse(top:number,depth:number,color:number){
  function point(i:number,v:number,offset:number):Point3{
   const [px,pz]=contour[i],dx=px-anchor[0],dz=pz-anchor[1],r=Math.hypot(dx,dz);
   return [px-x+offset*dx/r,v,pz-z+offset*dz/r];
  }
  for(let i=0;i<firstWing;i++){
   const a=point(i,top-.24,depth),b=point(i+1,top-.24,depth),c=point(i,top,depth),d=point(i+1,top,depth);
   const e=point(i,top,-.24),f=point(i+1,top,-.24);
   tri(a,b,c,color);tri(c,b,d,color);tri(c,d,e,light);tri(e,d,f,light);
  }
 }
 for(const v of [.64,6.11,10.49,15.88,16.37])curvedCourse(v,v>15?.50:.34,sill);

 // Curved street corner: stone arcade below, rectangular tripartite bays
 // above, pilasters between them and a continuous molded cornice.
 for(let i=0;i<firstWing;i++){
  const a=contour[i],b=contour[i+1],f=frame(a,b);
  // Centre five of seven façade bays. The end half-bays leave a masonry
  // return as the curved volume joins the neighbouring office wings.
  if(i%2===0&&i>=2&&i<=10){
   opening(f,0,1.29,2.28,4.22,true);
   opening(f,0,6.91,2.21,2.92,false);
   opening(f,0,11.30,2.04,3.22,false);
  }else if(i%2===1)for(const y0 of [.66,6.15,10.55])pier(f,0,y0,.18,.58,y0===.66?4.93:4.27);
 }
 // Radial opening faces remain anchored along the two mapped wing edges.
 for(const [a,b,portico] of [[ring[2],ring[3],true],[ring[14],ring[0],false]] as const){
  const f=frame(a,b),l=Math.hypot(b[0]-a[0],b[1]-a[1]);
  for(const v of [.47,5.94,10.32,15.71,16.19])course(f,l,v,v>15?.93:.64);
  const count=Math.round(l/4.75);
  for(let i=0;i<count;i++){
   const u=(i+.5)*l/count-l*.5;
   opening(f,u,1.15,2.42,4.36,true);opening(f,u,6.89,2.19,2.91,false);opening(f,u,11.30,2.11,3.25,false);
   if(i>0)for(const y0 of [.7,6.12,10.57])pier(f,u-l/count*.5,y0,.09,.55,y0===.7?4.99:4.65);
  }
  if(portico){
   const center=2.35,width=15.2;
   for(const off of [-6.45,-4.40,4.40,6.45])pier(f,center+off,10.44,.42,.76,5.50);
   box(f,center,16.14,.38,width,.50,1.06,light);
   box(f,center,16.56,.38,width+.46,.22,1.29,sill);
   const l0=-width*.5,r0=width*.5,y0=16.67,h=2.6;
   tri(at(f,center+l0,y0,1),at(f,center+r0,y0,1),at(f,center,y0+h,1),light);
   tri(at(f,center+l0+.82,y0+.18,1.02),at(f,center+r0-.82,y0+.18,1.02),at(f,center,y0+h-.40,1.02),sandstone);
   tri(at(f,center+l0,y0,-.64),at(f,center,y0+h,-.64),at(f,center+r0,y0,-.64),sandstone);
   for(const q of [l0,r0]){
    tri(at(f,center+q,y0,1),at(f,center,y0+h,1),at(f,center+q,y0,-.64),sill);
    tri(at(f,center+q,y0,-.64),at(f,center,y0+h,1),at(f,center,y0+h,-.64),sandstone);
   }
  }
 }
 // Roof lantern trim is its own reveal on top of the already mapped drum.
 for(let i=0;i<12;i++){
  const a=i*Math.PI/6,b=(i+1)*Math.PI/6,r=9.25;
  const limb=(t:number):WorldPoint=>[anchor[0]+Math.cos(t)*r,anchor[1]+Math.sin(t)*r];
  const f=frame(limb(a),limb(b)),l=2*r*Math.sin(Math.PI/12);
  course(f,l+.04,18.09,.59);
  opening(f,0,16.88,.77,1.03,true);
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 geometry.setAttribute('color',new T.Float32BufferAttribute(col,3));geometry.computeVertexNormals();
 group.add(new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.86,side:T.DoubleSide})));
 return group;
}
