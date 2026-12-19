import * as T from 'three';
import type {WorldPoint} from './world';
import {buildGpoFacade,gpoFront,gpoId} from './gpo-facade';
import {buildLibraryFacade,stateLibraryFront,stateLibraryId} from './library-facade';

export const landmarkFronts = {
 5284317: {yaw:.813, distance:185, target:35, name:'Vidhana Soudha'},
 446900: {yaw:-2.337, distance:150, target:24, name:'Attara Kacheri'},
 [stateLibraryId]:stateLibraryFront,
 [gpoId]:gpoFront,
} as const;
type LandmarkId=keyof typeof landmarkFronts;
export function hasLandmarkFacade(id:number):id is LandmarkId {return id in landmarkFronts;}

const stone={wall:0xc0af96,trim:0xd8c4a8,edge:0xa79680,shadow:0x524a3b,metal:0xaa8241};
const court={wall:0xa63f28,trim:0xddbfa4,edge:0x883222,shadow:0x392820,metal:0xb18b61};
const vOrigin:WorldPoint=[-422,-902];

// Replace the closed OSM portico representation on the *rendered* shell only.
// These points lie on the mapped central entrance return. The source ring,
// collision model, and heights stay untouched.
export function openAssemblyPortico(ring:WorldPoint[]){
 const c=Math.cos(.813),s=Math.sin(.813);
 const local=(p:WorldPoint)=>s*(p[0]-vOrigin[0])+c*(p[1]-vOrigin[1]);
 const cap=51.5;
 const out:WorldPoint[]=[];
 for(let i=0;i<ring.length;i++){
  const p=ring[i],q=ring[(i+1)%ring.length],a=local(p),b=local(q);
  if(a<=cap)out.push(p);
  if((a>cap)!==(b>cap)){
   const t=(cap-a)/(b-a);
   out.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t]);
  }
 }
 return out;
}

export function landmarkMaterial(id:number,parentId?:number){
 const key=parentId??id;
 if(key===5284317)return {wall:stone.wall,roof:0xb2a38b};
 if(key===446900)return {wall:court.wall,roof:0x8c4737};
 if(key===gpoId)return {wall:0xe0c8a9,roof:0xc8b090};
 if(key===stateLibraryId)return {wall:0xac402b,roof:0x8a4034};
 return null;
}

type P3=[number,number,number];
export function buildLandmarkFacade(id:LandmarkId,ring:WorldPoint[],x:number,y:number,z:number,height:number){
 if(id===gpoId)return buildGpoFacade(ring,x,y,z);
 if(id===stateLibraryId)return buildLibraryFacade(ring,x,y,z);
 const isCourt=id===446900, palette=isCourt?court:stone;
 const g=new T.Group();
 const angle=landmarkFronts[id].yaw,c=Math.cos(angle),s=Math.sin(angle);
 g.name=landmarkFronts[id].name+' / street elevation';
 g.position.set(x,y,z);
 g.rotation.y=angle;
 const points=ring.map(([px,pz])=>[c*(px-x)-s*(pz-z),s*(px-x)+c*(pz-z)] as WorldPoint);
 const positions:number[]=[],colors:number[]=[];
 function tri(a:P3,b:P3,d:P3,color:number){
  const q=new T.Color(color);positions.push(...a,...b,...d);
  for(let i=0;i<3;i++)colors.push(q.r,q.g,q.b);
 }
 function shape(geo:T.BufferGeometry,px:number,py:number,pz:number,color:number) {
  const raw=geo.index?geo.toNonIndexed():geo,p=raw.getAttribute('position');
  const at=(i:number):P3=>[p.getX(i)+px,p.getY(i)+py,p.getZ(i)+pz];
  for(let i=0;i<p.count;i+=3)tri(at(i),at(i+1),at(i+2),color);
  if(raw!==geo) raw.dispose();geo.dispose();
 }
 function box(w:number,h:number,d:number,px:number,py:number,pz:number,color:number=palette.trim){
  if(w>0&&h>0&&d>0)shape(new T.BoxGeometry(w,h,d),px,py,pz,color);
 }
 function shaft(r0:number,r1:number,h:number,px:number,py:number,pz:number,color:number=palette.trim){
  shape(new T.CylinderGeometry(r1,r0,h,10),px,py,pz,color);
 }
 function opening(px:number,base:number,pz:number,width:number,h:number,arch:boolean){
  const r=width*.5, rise=arch?r*.78:0, spring=base+h-rise;
  const p=(u:number,v:number,d=0):P3=>[px+u,v,pz+d];
  tri(p(-r,base),p(r,base),p(r,spring),palette.shadow);
  tri(p(-r,base),p(r,spring),p(-r,spring),palette.shadow);
  if(arch){
   const n=9;
   for(let i=0;i<n;i++){
    const a=Math.PI*i/n,b=Math.PI*(i+1)/n;
    const at=(t:number,outer:boolean)=>p(Math.cos(t)*(r+(outer?.24:0)),spring+Math.sin(t)*(rise+(outer?.24:0)),outer?.12:0);
    tri(p(0,spring),at(a,false),at(b,false),palette.shadow);
    tri(at(a,false),at(a,true),at(b,true),i===4?palette.trim:palette.wall);
    tri(at(a,false),at(b,true),at(b,false),i===4?palette.trim:palette.edge);
   }
   box(.24,spring-base,.26,px-r-.1,(base+spring)/2,pz,palette.edge);
   box(.24,spring-base,.26,px+r+.1,(base+spring)/2,pz,palette.edge);
  }else{
   box(width+.37,.34,.48,px,spring+.15,pz);
   box(.18,h,.35,px-r,base+h/2,pz);box(.18,h,.35,px+r,base+h/2,pz);
  }
  box(width+.48,.27,.55,px,base-.1,pz);
  box(.115,h-rise-.27,.12,px,(spring+base)/2,pz+.065,palette.metal);
  box(width-.28,.10,.12,px,base+(h-rise)*.62,pz+.078,palette.metal);
  box(width-.34,.09,.11,px,base+(h-rise)*.32,pz+.078,palette.metal);
 }
 // Long street-facing segments are selected by their mapped orientation,
 // not by repeating a global texture across diagonally aligned façades.
 const maxZ=Math.max(...points.map(p=>p[1]));
 for(let i=0;i<points.length;i++){
  const a=points[i],b=points[(i+1)%points.length],len=Math.abs(a[0]-b[0]);
  if(len<28||Math.abs(a[1]-b[1])>.9||(a[1]+b[1])/2<maxZ-(isCourt?14:27))continue;
  const mid=(a[0]+b[0])/2,lo=mid-len/2,front=(a[1]+b[1])/2;
  const face=(u:number)=>a[1]+(b[1]-a[1])*(u-a[0])/(b[0]-a[0]);
  const levels=isCourt?[3.3,height*.53]:[3.3,9.1,15.05,21.1];
  for(const y0 of isCourt?[1.5,height*.47,height-.52]:[1.3,7.9,13.9,19.9,27.1,29.25]){
   box(len,.32,1,mid,y0,front+.26,y0===1.3?palette.edge:palette.trim);
   box(len,.17,1.24,mid,y0+.38,front+.26,palette.edge);
  }
  const count=Math.max(1,Math.round(len/(isCourt?6.15:7.12)));
  for(let k=0;k<count;k++){
   const px=lo+len*(k+.5)/count,pz=face(px)+.13;
   for(let j=0;j<levels.length;j++){
    const base=levels[j],w=Math.min(isCourt?3.6:2.4,len/count*.58);
    opening(px,base,pz,w,isCourt?(j===0?7.3:7.45):(j===3?4.6:3.8),isCourt||j>0);
   }
   if(isCourt)box(.40,height-.9,.56,px-len/(count*2)+.33,height*.5,pz,palette.wall);
   else if(k%2===1){
    const pier=px-len/(count*2);
    for(let j=1;j<4;j++){
     box(.64,5.28,.58,pier,levels[j]+1.32,face(pier)+.26,palette.wall);
     box(.96,.26,.77,pier,levels[j]+3.98,face(pier)+.29,palette.trim);
    }
   }
  }
 }
 if(isCourt){
  // Earth-red wings, contrasting cream bands and pediments. The central
  // pavilion and flanking two follow the court's actual entry projections.
  const candidates=[[-.08,.075],[-.68,.06],[.69,.06]];
  const lo=Math.min(...points.map(p=>p[0])),hi=Math.max(...points.map(p=>p[0]));
  for(const [u,ratio] of candidates){
   const nominal=(lo+hi)/2+(hi-lo)/2*u;
   const edges=points.flatMap((p,i)=>{
    const q=points[(i+1)%points.length],w=Math.abs(q[0]-p[0]),px=(p[0]+q[0])/2,z1=(p[1]+q[1])/2;
    return w>9&&w<21&&Math.abs(p[1]-q[1])<.8&&z1>maxZ-8&&Math.abs(px-nominal)<17?[[px,z1,w]]:[];
   }).sort((a,b)=>Math.abs(a[0]-nominal)-Math.abs(b[0]-nominal));
   if(!edges.length)continue;
   const [px,pz,span]=edges[0],w=Math.min(span+1.35,(hi-lo)*ratio),e=height-3.3;
   opening(px,2.0,pz+.06,w*.30,8.4,true);
   opening(px,height*.49,pz+.06,w*.22,7.3,false);
   for(const q of [-.39,-.23,.23,.39]){
    const xx=px+w*q,fz=pz+.59;
    box(1.2,1.3,1.25,xx,1.5,fz,palette.edge);
    shaft(.55,.46,e-4.2,xx,e/2+1.2,fz);
    box(1.02,.48,1.12,xx,e-1.08,fz);
   }
   box(w+.35,.59,2.1,px,e-.75,pz+.61);box(w+.57,.24,2.32,px,e-.24,pz+.65);
   const l:P3=[px-w/2,e,pz+1.28],r:P3=[px+w/2,e,pz+1.28],top:P3=[px,e+3.1,pz+1.28];
   tri(l,r,top,palette.trim);
   tri([l[0]+1.28,e+.36,l[2]+.03],[r[0]-1.28,e+.36,r[2]+.03],[px,e+2.57,top[2]+.03],palette.wall);
  }
 }else{
  // Portico and granite staircase, separate from the OSM-derived roof rings.
  // The mapped entry slot is offset west of the footprint center.
  const px=c*(vOrigin[0]-x)-s*(vOrigin[1]-z)-4;
  const dz=s*(vOrigin[0]-x)+c*(vOrigin[1]-z);
  // The octagonal corner pavilions carry a different façade rhythm
  // from the long office wings. Place the facing panel on the mapped
  // short front segment, rather than mirroring guessed coordinates.
  for(let i=0;i<points.length;i++){
   const a=points[i],b=points[(i+1)%points.length],u=(a[0]+b[0])/2,v=(a[1]+b[1])/2;
   const span=Math.abs(a[0]-b[0]);
   if(Math.abs(u-px)<76||v<dz+46||span<4||span>7.5||Math.abs(a[1]-b[1])>.5)continue;
   for(const [base,w,h] of [[4.3,2.06,3.24],[10.2,2.12,3.76],[16.3,2.23,3.92],[22.2,2.27,4.48]])opening(u,base,v+.18,w,h,true);
   for(const y0 of [1.35,8.15,14.12,20.15,26.9,29.26,32.45]){
    box(span+.24,.38,.78,u,y0,v+.16);
    box(span,.16,.92,u,y0+.35,v+.16,palette.edge);
   }
   for(const offset of [-1.76,1.76]){
    box(.57,15.8,.64,u+offset,18.5,v+.10,palette.wall);
    box(.81,.31,.77,u+offset,26.55,v+.16);
   }
  }
  const rise=.139,n=45,front=81.6;
  for(let i=0;i<n;i++){
   const a=front-i*.36;
   box(38-i*.125,rise+.008,a-51.4,px,(i+.5)*rise+.004,dz+(a+51.4)*.5,i%4===0?palette.edge:palette.wall);
  }
  const platform=n*rise;
  for(const [ux,depth] of [...Array.from({length:8},(_,i)=>[(i-3.5)*3.25,63.5]),[-11.65,54],[-11.65,59],[11.65,54],[11.65,59]]){
   const xx=px+ux, zz=dz+depth;
   box(1.65,.64,1.64,xx,platform+.32,zz,palette.edge);
   shaft(.64,.50,12.2,xx,platform+6.69,zz,palette.trim);
   box(1.37,.40,1.4,xx,platform+13,zz);box(1.6,.5,1.62,xx,platform+13.43,zz,palette.edge);
  }
  for(const [width,h,y0,depth] of [[26,1.22,20.6,15],[27.2,.56,21.56,15.8],[26,1.3,22.62,15],[25.4,.75,24,14.1]]){
   box(width,h,depth,px,y0,dz+58.3,y0===21.56?palette.edge:palette.trim);
  }
  for(let i=-10;i<=10;i++)box(.48,.36,.6,px+i*1.12,22.45,dz+65.97,palette.edge);
  for(const dx of [-7,0,7])opening(px+dx,platform+.22,dz+51.74,2.8,8.0,true);
  // A small sandstone crown at the source dome's apex. This is a
  // silhouette treatment, not a carved reproduction of the Lion Capital.
  shaft(.70,.54,.32,px,45.94,dz+41,palette.metal);
  shaft(.49,.34,.75,px,46.40,dz+41,palette.trim);
  shape(new T.SphereGeometry(.39,10,6),px,46.88,dz+41,palette.trim);
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();
 const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.89,side:T.DoubleSide});
 // Procedural mineral/brick grain. No photos, asset loads or per-bay objects.
 material.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vMasonry;').replace('#include <begin_vertex>','#include <begin_vertex>\nvMasonry=position;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vMasonry;').replace('#include <color_fragment>',`#include <color_fragment>
    vec3 masonry=floor(vMasonry*19.0);
    float mineral=fract(sin(dot(masonry,vec3(51.7,82.1,39.4)))*43758.5453);
    float fade=1.0-smoothstep(.7,3.,length(fwidth(vMasonry))*19.0);
    diffuseColor.rgb *= 1.0 + (mineral-.5)*.14*fade + .036*sin(vMasonry.x*2.1+vMasonry.y*3.1);
  `);
 };
 if(positions.length)g.add(new T.Mesh(geometry,material));
 else {geometry.dispose();material.dispose();}
 return g;
}
