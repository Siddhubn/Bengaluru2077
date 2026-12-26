import * as T from 'three';
import type {RideBuilding} from './world';
import {gopalanArcadeMatches,gopalanArcadeNear as near,gopalanArcadeRing as ref} from './gopalan-arcade-source';
type V=[number,number,number];
export const gopalanArcadeEastWall=0xe1d4b6;

// September 13 2026 views 06/07 show the inset eastern face from the
// Kenchenahalli side; separate from the northern Mysore Road elevation.
// The December skyline confirms the dome character, not the full east
// wall's precise dimensions. No added access, current tenant ads or people.
export function gopalanArcadeEastFacade(b:RideBuilding,base:number){
 const positions:number[]=[],colors:number[]=[],edges=new Set<number>(),result={positions,colors,edges};
 if(!gopalanArcadeMatches(b)||!Number.isFinite(base))return result;
 const ring=b.rings[0],a=ring.find(p=>near(p,ref[3])),d=ring.find(p=>near(p,ref[4]));
 if(!a||!d)return result;
 const i=ring.findIndex((p,j)=>(p===a&&ring[(j+1)%ring.length]===d)||(p===d&&ring[(j+1)%ring.length]===a));if(i<0)return result;edges.add(i);
 const l=Math.hypot(d[0]-a[0],d[1]-a[1]),dx=(d[0]-a[0])/l,dz=(d[1]-a[1])/l;
 const p=(u:number,y:number,out:number):V=>[a[0]+dx*u-dz*out,base+y,a[1]+dz*u+dx*out];
 const palette=new Map<number,T.Color>(),cream=gopalanArcadeEastWall,trim=0xf1e3c5,shadow=0xb4a484,blue=0x214e6a,blueLight=0x345f78,dark=0x292e2d,gold=0xc8ab6b;
 function tri(a:V,b:V,c:V,t:number){let col=palette.get(t);if(!col){col=new T.Color(t);palette.set(t,col);}positions.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(col.r,col.g,col.b);}
 const quad=(a:V,b:V,c:V,d:V,t:number)=>{tri(a,b,c,t);tri(a,c,d,t);};
 function panel(u:number,v:number,y:number,h:number,o:number,t:number){u=Math.max(0,u);v=Math.min(l,v);if(u>=v||y>=h)return;quad(p(u,y,o),p(v,y,o),p(v,h,o),p(u,h,o),t);}
 function arch(c:number,r:number,lo:number,spring:number,rise:number,o:number,t:number){
  panel(c-r,c+r,lo,spring,o,t);
  for(let j=0;j<16;j++){
   const t0=Math.PI*j/16,t1=Math.PI*(j+1)/16;
   tri(p(c,spring,o),p(c+r*Math.cos(t0),spring+rise*Math.sin(t0),o),p(c+r*Math.cos(t1),spring+rise*Math.sin(t1),o),t);
   const q=(a:number,k:number)=>p(c+(r+k)*Math.cos(a),spring+(rise+k)*Math.sin(a),o+(spring<3.2?.006:.018));
   quad(q(t0,0),q(t0,.22),q(t1,.22),q(t1,0),trim);
  }
 }
 // South-end rounded tower and the photographed central entrance volume.
 // Above-clearance relief is shallow; ground paint remains on the solid.
 panel(0,l,.04,3.2,.011,cream);
 for(const y of [3.22,8.35,12.85,14.8]){panel(0,l,y,y+.24,.09,shadow);panel(0,l,y+.24,y+.49,.19,trim);}
 const mid=l*.56,centre=6.5,pier=2.75;const wingBounds=[[6.1,mid-centre-pier],[mid+centre+pier,l-.38]];
 for(const [start,end] of wingBounds){
  const span=end-start,count=3,step=span/count;
  for(let j=0;j<count;j++){
   const c=start+(j+.5)*step;
   arch(c,step*.34,.15,2.08,.84,.016,dark);
   panel(c-step*.34,c+step*.34,4.18,7.7,.044,0xbdb5a4);
   for(const off of [-step*.19,step*.19])arch(c+off,step*.145,9.1,11.44,.75,.073,blue);
   const x=start+j*step;
   panel(x-.17,x+.17,3.75,12.65,.13,trim);
   panel(x-.25,x+.25,8.42,8.69,.20,shadow);
  }
 }
 // Wide dark entrance arch, square flanking shafts, and four original
 // simplified classical column shapes in front of deep blue panes.
 arch(mid,5.65,.08,2.18,.88,.018,dark);
 panel(mid-centre,mid+centre,3.45,4.05,.13,trim);
 panel(mid-centre+.2,mid+centre-.2,4.10,11.76,.048,blue);
 for(const off of [-4.45,-1.48,1.48,4.45]){
  const x=mid+off;
  panel(x-.30,x+.30,4.10,11.76,.21,trim);
  panel(x-.46,x+.46,4.10,4.35,.24,shadow);
  panel(x-.50,x+.50,11.35,11.76,.25,trim);
  panel(x+.6,x+.65,4.1,11.76,.072,0x26353e);
 }
 panel(mid-centre,mid+centre,11.76,12.65,.18,cream);
 panel(mid-centre,mid+centre,12.65,13.05,.23,trim);
 for(const c of [mid-centre-pier/2,mid+centre+pier/2]){
  panel(c-pier/2,c+pier/2,.05,3.2,.020,cream);
  panel(c-pier/2,c+pier/2,3.2,16.55,.20,cream);
  panel(c-pier/2-.20,c+pier/2+.20,15.26,15.65,.27,shadow);
  panel(c-pier/2-.25,c+pier/2+.25,16.32,16.65,.31,trim);
  for(let j=0;j<7;j++){const y=4.38+j*1.42;panel(c-.65,c+.65,y,y+.84,.24,shadow);panel(c-.54,c+.54,y+.08,y+.76,.263,cream);panel(c-.18,c+.18,y+.2,y+.64,.285,trim);}
 }
 // Plain original building identifier from the dated side photos. Do not
 // replicate the business logo, partner signs, tenant panels or artwork.
 const font:Record<string,string[]>={G:['111','100','101','101','111'],O:['111','101','101','101','111'],P:['110','101','110','100','100'],A:['010','101','111','101','101'],L:['100','100','100','100','111'],N:['101','111','111','111','101'],M:['101','111','111','101','101'],' ':['000','000','000','000','000']};
 const title='GOPALAN MALL',cell=.21,from=mid-(title.length*4-1)*cell/2;
 for(let k=0;k<title.length;k++)for(let j=0;j<5;j++)for(let i=0;i<3;i++)if(font[title[k]][j][i]==='1'){
  const u=from+(k*4+i)*cell,y=6.5-j*.22;panel(u,u+cell*.9,y-.195,y,.30,gold);
 }
 // Only the south-end rounded tower is supported by the side photos.
 // The other step/corner and roof plan await separately dated views.
 const c=3,rad=2.8,bulge=.78;
 panel(c-rad,c+rad,.04,3.2,.019,cream);
 for(let j=0;j<16;j++){
  const t0=Math.PI*j/16,t1=Math.PI*(j+1)/16,q=(a:number,y:number,o=0)=>p(c-rad*Math.cos(a),y,.08+(bulge+o)*Math.sin(a));
  quad(q(t0,3.2),q(t1,3.2),q(t1,15.25),q(t0,15.25),cream);
  for(const [y,h] of [[4.15,7.79],[9.05,13.71]])if(j>=2&&j<=13&&j%5!==1)quad(q(t0,y,.025),q(t1,y,.025),q(t1,h,.025),q(t0,h,.025),j%3===0?blueLight:blue);
  for(const y of [3.26,8.22,14.45,15.1])quad(q(t0,y,.1),q(t1,y,.1),q(t1,y+.25,.1),q(t0,y+.25,.1),trim);
  for(let k=0;k<8;k++){const f=k*Math.PI/16,g=(k+1)*Math.PI/16,dome=(t:number,s:number)=>p(c-rad*Math.cos(t)*Math.cos(s),15.35+2.75*Math.sin(s),.09+bulge*Math.sin(t)*Math.cos(s));const A=dome(t0,f),B=dome(t1,f),C=dome(t1,g),D=dome(t0,g);if(k===7)tri(A,B,C,gold);else quad(A,B,C,D,gold);}
 }
 return result;
}
