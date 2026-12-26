import * as T from 'three';
import type {RideBuilding} from './world';

type V=[number,number,number];
import {fatimaBlockMatches,fatimaBlockNear as near,fatimaBlockRing} from './fatima-block-source';
export {fatimaBlockId,fatimaBlockInspection,fatimaBlockMatches,fatimaBlockRenderHeight,fatimaBlockRing} from './fatima-block-source';

export const fatimaBlockWall=0xa6a5a1;
export function fatimaBlockFacade(b:RideBuilding,base:number){
 const positions:number[]=[],colors:number[]=[],edges=new Set<number>(),result={positions,colors,edges};
 if(!fatimaBlockMatches(b)||!Number.isFinite(base))return result;
 const ring=b.rings[0],ref=fatimaBlockRing;
 const a=ring.find(p=>near(p,ref[8])),d=ring.find(p=>near(p,ref[9]));
 if(!a||!d)return result;
 const idx=ring.findIndex((p,i)=>(p===a&&ring[(i+1)%ring.length]===d)||(p===d&&ring[(i+1)%ring.length]===a));
 if(idx<0)return result;edges.add(idx);
 const l=Math.hypot(d[0]-a[0],d[1]-a[1]),dx=(d[0]-a[0])/l,dz=(d[1]-a[1])/l;
 const p=(u:number,y:number,out:number):V=>[a[0]+dx*u-dz*out,base+y,a[1]+dz*u+dx*out];
 const palette=new Map<number,T.Color>(),maroon=0x854353,maroonShade=0x603440,glass=[0x455c65,0x536b73,0x40565d,0x607278],frame=0x3d4649,trim=0xbbbbb5;
 function tri(a:V,b:V,c:V,hex:number){
  let tone=palette.get(hex);if(!tone){tone=new T.Color(hex);palette.set(hex,tone);}
  positions.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(tone.r,tone.g,tone.b);
 }
 const quad=(a:V,b:V,c:V,d:V,hex:number)=>{tri(a,b,c,hex);tri(a,c,d,hex);};
 function panel(u:number,v:number,y:number,h:number,dep:number,hex:number){
  u=Math.max(0,u);v=Math.min(l,v);if(v<=u||h<=y)return;
  quad(p(u,y,dep),p(v,y,dep),p(v,h,dep),p(u,h,dep),hex);
 }
 // 5 December photographs: silver horizontal/vertical cladding panels,
 // a dark entry framed by square pillars, three curved left balconies,
 // and the broad maroon stepped arch framing dark glass.
 const cut=l*.35,mid=l*.66,outer=l*.25,inner=l*.19;
 panel(0,l,3.25,15.5,.035,fatimaBlockWall);
 for(let y=3.4;y<15.5;y+=.83)panel(0,l,y,y+.025,.052,0x737673);
 for(let u=.0;u<l;u+=1.12)panel(u,u+.028,3.25,15.5,.052,0x747673);
 // Dark entrance on the original plane so no new navigable opening or
 // projecting low obstacle. Keep physical footprint continuous.
 panel(cut+.2,l-.40,.12,3.1,.008,0x3c4140);
 panel(cut+.22,cut+.77,.05,3.25,.014,trim);
 panel(l-.92,l-.25,.05,3.25,.014,trim);
 panel(cut,l,3.25,3.55,.10,0xb5b4ae);
 panel(cut,l,14.28,15.5,.19,0xc2c0ba);
 panel(cut,l,14.03,14.28,.20,0x666762);
 // Simple original block lettering identifies the building without copying
 // the college's proprietary crest or reproducing the photograph.
 const font:Record<string,string[]>={M:['101','111','111','101','101'],O:['111','101','101','101','111'],U:['101','101','101','101','111'],N:['101','111','111','111','101'],T:['111','010','010','010','010'],C:['111','100','100','100','111'],A:['010','101','111','101','101'],R:['110','101','110','101','101'],E:['111','100','110','100','111'],L:['100','100','100','100','111'],P:['110','101','110','100','100'],G:['111','100','101','101','111'],' ':['000','000','000','000','000']};
 const title='MOUNT CARMEL PU COLLEGE',textWidth=l*.56,cell=textWidth/(title.length*4-1),from=cut+(l-cut-textWidth)/2;
 for(let k=0;k<title.length;k++)for(let j=0;j<5;j++)for(let i=0;i<3;i++)if(font[title[k]][j][i]==='1'){
  const u=from+(k*4+i)*cell,y=15.12-j*.11;
  panel(u,u+cell*.86,y-.095,y,.223,maroonShade);
 }

 // Stepped, tall glazing with a rounded head and matching burgundy border.
 // Each clipped strip follows the photographed outline, original polygons.
 const arcY=11.85,arcH=1.48,bottom=4.05,step=8.2;
 const half=(y:number)=>y<step?inner:y<=arcY?outer:outer*Math.sqrt(Math.max(0,1-((y-arcY)/arcH)**2));
 const ys=[bottom,step,arcY,...Array.from({length:12},(_,i)=>arcY+arcH*(i+1)/12)];
 for(let j=0;j<ys.length-1;j++){
  const y=ys[j],h=ys[j+1],w0=half(y===step?y+.0001:y),w1=half(h===step?h-.0001:h);
  const dep=.12;
  quad(p(mid-w0,y,dep),p(mid+w0,y,dep),p(mid+w1,h,dep),p(mid-w1,h,dep),frame);
  const cols=12;
  for(let i=0;i<cols;i++){
   const u0=mid-w0+2*w0*i/cols,v0=mid-w0+2*w0*(i+1)/cols,u1=mid-w1+2*w1*i/cols,v1=mid-w1+2*w1*(i+1)/cols;
   if(w0<.02&&w1<.02)continue;
   const gap0=Math.min(.026,(v0-u0)*.2),gap1=Math.min(.026,(v1-u1)*.2),tone=glass[(i+j)%glass.length];
   const a=p(u0+gap0,y+.017,.145),b=p(v0-gap0,y+.017,.145),c=p(v1-gap1,h-.017,.145),d=p(u1+gap1,h-.017,.145);
   if(w1<.001)tri(a,b,c,tone);else quad(a,b,c,d,tone);
  }
 }
 // Additional horizontal mullions across large contiguous glass fields.
 for(let y=bottom+.72;y<arcY;y+=.72){const w=half(y);panel(mid-w,mid+w,y,y+.035,.17,frame);}
 for(const [y,h,w] of [[bottom,step,inner],[step,arcY,outer]]){
  panel(mid-w-.34,mid-w+.06,y,h,.25,maroon);panel(mid+w-.06,mid+w+.34,y,h,.25,maroon);
 }
 panel(mid-inner-.34,mid+inner+.34,bottom-.28,bottom+.10,.24,maroon);
 panel(mid-outer-.34,mid-inner+.05,step-.07,step+.25,.25,maroon);
 panel(mid+inner-.05,mid+outer+.34,step-.07,step+.25,.25,maroon);
 for(let i=0;i<18;i++){
  const t0=Math.PI*i/18,t1=Math.PI*(i+1)/18;
  const q=(t:number,r:number):V=>p(mid+(outer+r)*Math.cos(t),arcY+(arcH+r)*Math.sin(t),.26);
  quad(q(t1,-.035),q(t0,-.035),q(t0,.34),q(t1,.34),i%4===0?maroonShade:maroon);
 }
 // Narrow flanking windows on the main cladding panels.
 panel(cut+.3,cut+.85,5.2,7.35,.08,frame);panel(l-.88,l-.42,5.6,8.2,.08,frame);
 // Curved projecting left balconies and metal rails (bounded shallow
 // elliptical relief). No interior, private access, or low-level geometry.
 const uCenter=cut*.52,rad=cut*.41,bulge=1.05;
 panel(.15,cut-.15,3.5,13.9,.07,0x505450);
 for(const y of [4.1,7.0,9.9]){
  for(let i=0;i<14;i++){
   const t0=Math.PI*i/14,t1=Math.PI*(i+1)/14;
   const q=(t:number,h:number,extra=0):V=>p(uCenter-rad*Math.cos(t),h,.10+(bulge+extra)*Math.sin(t));
   quad(q(t0,y),q(t1,y),q(t1,y+.30),q(t0,y+.30),trim);
   quad(q(t0,y+.30),q(t1,y+.30),p(uCenter-rad*Math.cos(t1),y+.30,.07),p(uCenter-rad*Math.cos(t0),y+.30,.07),0x9da09b);
   for(const h of [y+.48,y+.74])quad(q(t0,h),q(t1,h),q(t1,h+.055),q(t0,h+.055),frame);
   if(i%2===0)quad(q(t0,y+.30),q(t0+.025,y+.30),q(t0+.025,y+.79),q(t0,y+.79),frame);
  }
 }
 // Maroon curved overhead trim seen above the left balcony stack.
 for(let i=0;i<14;i++){
  const t0=Math.PI*i/14,t1=Math.PI*(i+1)/14;
  const q=(t:number,y:number):V=>p(uCenter-rad*Math.cos(t),y,.12+bulge*Math.sin(t));
  quad(q(t0,12.86),q(t1,12.86),q(t1,13.12),q(t0,13.12),maroon);
 }
 return result;
}
