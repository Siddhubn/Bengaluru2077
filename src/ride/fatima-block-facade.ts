import * as T from 'three';
import type {RideBuilding} from './world';

type V=[number,number,number];
import {fatimaBlockMatches,fatimaBlockNear as near,fatimaBlockRing} from './fatima-block-source';
export {fatimaBlockId,fatimaBlockInspection,fatimaBlockMatches,fatimaBlockRenderHeight,fatimaBlockRing} from './fatima-block-source';

export const fatimaBlockWall=0xb5b4af;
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
 const palette=new Map<number,T.Color>(),maroon=0x854353,maroonShade=0x603440,glass=[0x59747e,0x637d85,0x58717a,0x6a838b],frame=0x3d4649,trim=0xbbbbb5;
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
 const cut=l*.35,mid=l*.68,outer=l*.215,inner=l*.115;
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
 const ys=[bottom,step,arcY,...Array.from({length:18},(_,i)=>arcY+arcH*(i+1)/18)];
 for(let j=0;j<ys.length-1;j++){
  const y=ys[j],h=ys[j+1],w0=half(y===step?y+.0001:y),w1=half(h===step?h-.0001:h);
  const dep=.12,tone=glass[j<2?j:1];
  const a=p(mid-w0,y,dep),b=p(mid+w0,y,dep),c=p(mid+w1,h,dep),d=p(mid-w1,h,dep);
  if(w1<.001)tri(a,b,c,tone);else quad(a,b,c,d,tone);
 }
 // The photos show continuous tall reflective panes rather than tessellated
 // patches in the rounded head. Draw a single vertical mullion grid clipped
 // to the stepped outline, with wider horizontal divisions.
 for(let y=bottom+.72;y<arcY+arcH-.10;y+=.88){
  const w=Math.min(half(y),half(y+.04));
  panel(mid-w,mid+w,y,y+.04,.174,frame);
 }
 for(let i=-4;i<=4;i++){
  const u=mid+i*outer/4.6,offset=Math.abs(u-mid),y=offset<inner-0.03?bottom:step;
  const high=arcY+arcH*Math.sqrt(Math.max(0,1-((offset+.04)/outer)**2));
  panel(u-.026,u+.026,y,high,.18,frame);
 }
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
   quad(q(t0,y),q(t1,y),q(t1,y+.48),q(t0,y+.48),trim);
   quad(q(t0,y+.48),q(t1,y+.48),p(uCenter-rad*Math.cos(t1),y+.48,.07),p(uCenter-rad*Math.cos(t0),y+.48,.07),0x9da09b);
   for(const h of [y+.67,y+.92])quad(q(t0,h),q(t1,h),q(t1,h+.055),q(t0,h+.055),frame);
   if(i%2===0)quad(q(t0,y+.48),q(t0+.025,y+.48),q(t0+.025,y+.97),q(t0,y+.97),frame);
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
