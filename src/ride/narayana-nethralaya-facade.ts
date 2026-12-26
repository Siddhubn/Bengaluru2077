import * as T from 'three';
import type {RideBuilding} from './world';
import {narayanaNethralayaMatches,narayanaNethralayaNear as near,narayanaNethralayaRing as ref} from './narayana-nethralaya-source';
export {narayanaNethralayaId,narayanaNethralayaRenderHeight} from './narayana-nethralaya-source';
type V=[number,number,number];
export const narayanaNethralayaWall=0xd4d4cb;

// Public-facing Billava Bhavana exterior, directly photographed 15 Nov
// 2026. No interior, patient details, unverified rear elevations, artwork,
// proprietor logo, private forecourt or navigable entry surfaces.
export function narayanaNethralayaFacade(b:RideBuilding,base:number){
 const positions:number[]=[],colors:number[]=[],edges=new Set<number>(),result={positions,colors,edges};
 if(!narayanaNethralayaMatches(b)||!Number.isFinite(base))return result;
 const ring=b.rings[0],a=ring.find(p=>near(p,ref[5])),d=ring.find(p=>near(p,ref[0]));
 if(!a||!d)return result;
 const i=ring.findIndex((p,j)=>(p===a&&ring[(j+1)%ring.length]===d)||(p===d&&ring[(j+1)%ring.length]===a));if(i<0)return result;edges.add(i);
 const l=Math.hypot(d[0]-a[0],d[1]-a[1]),dx=(d[0]-a[0])/l,dz=(d[1]-a[1])/l;
 const p=(u:number,y:number,out:number):V=>[a[0]+dx*u-dz*out,base+y,a[1]+dz*u+dx*out];
 const palette=new Map<number,T.Color>(),white=narayanaNethralayaWall,silver=0xb8b9b3,light=0xe0dfd6,shade=0x969b98,dark=0x32393b,glass=[0x3e5059,0x43565d,0x47595e],brown=0x443739,maroon=0x8c4548;
 function tri(a:V,b:V,c:V,t:number){let col=palette.get(t);if(!col){col=new T.Color(t);palette.set(t,col);}positions.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(col.r,col.g,col.b);}
 const quad=(a:V,b:V,c:V,d:V,t:number)=>{tri(a,b,c,t);tri(a,c,d,t);};
 function panel(u:number,v:number,y:number,h:number,o:number,t:number){u=Math.max(0,u);v=Math.min(l,v);if(v<=u||h<=y)return;quad(p(u,y,o),p(v,y,o),p(v,h,o),p(u,h,o),t);}
 // White and charcoal lower façade color follows original solid wall.
 // No physical openings: all surfaces below 3.2m stay within 25mm.
 panel(0,l,.03,3.2,.012,white);
 panel(0,l,.08,1.85,.017,dark);
 const centre=l*.51,half=l*.126,frameL=centre-half,frameR=centre+half;
 for(const [u,v] of [[.75,8.9],[l-9.8,l-.8],[frameL+.35,frameR-.45]]){
  panel(u,v,.11,3.12,.021,dark);
  for(let s=u+1.40;s<v;s+=1.40)panel(s,s+.042,.11,3.12,.024,silver);
 }
 panel(0,l,3.22,4.36,.037,white);
 panel(0,l,4.36,4.67,.085,shade);panel(0,l,4.67,5.02,.16,silver);
 // Outer clad elevations with their photographed narrow vertical dark
 // windows and slender light grid, rather than a generic repeated floor.
 panel(0,frameL-.1,5.02,13.65,.027,white);
 panel(frameR+.1,l,5.02,13.65,.027,white);
 for(const [u,v] of [[0,frameL-.1],[frameR+.1,l]]){
  for(let s=u+.3;s<v;s+=1.47)panel(s,s+.035,5.02,13.65,.055,shade);
  for(let y=5.8;y<13.65;y+=1.14)panel(u,v,y,y+.029,.052,shade);
  panel(u,v,12.84,14.20,.09,light);
  panel(u,v,14.20,14.45,.14,silver);
 }
 for(const [f,w,y,h] of [[.055,.025,7.00,12.58],[.115,.036,5.32,7.1],[.176,.021,7.38,12.14],[.255,.035,5.40,11.8],[.316,.025,5.38,8.5],[.685,.022,5.30,12.42],[.754,.039,6.45,12.62],[.842,.020,5.4,12.78],[.907,.028,6.24,11.82],[.960,.018,7.3,12.54]]){
  panel(l*f,l*(f+w),y,h,.087,dark);
  panel(l*f+.036,l*f+.071,y,h,.11,silver);
 }
 // Broad raised dark maroon/charcoal central frame, blue-grey windows
 // and five thin horizontal silver divisions, plus a covered visual
 // entrance header. Never cut this wall or invent an interior.
 panel(frameL-.65,frameR+.65,3.22,4.73,.09,brown);
 panel(frameL-.65,frameR+.65,15.18,16.45,.19,brown);
 panel(frameL-.65,frameL+.42,4.73,15.18,.18,brown);
 panel(frameR-.42,frameR+.65,4.73,15.18,.18,brown);
 panel(frameL+.42,frameR-.42,4.73,15.18,.073,dark);
 for(let row=0;row<5;row++){
  const y=4.75+row*2.08;
  for(let u=frameL+.5;u<frameR-.5;u+=1.45){
   panel(u,Math.min(u+1.45,frameR-.5),y,y+1.78,.11,glass[(row+Math.floor(u/1.45))%glass.length]);
   panel(u,u+.073,y,y+1.78,.17,silver);
  }
  panel(frameL+.42,frameR-.42,y+1.78,y+1.88,.18,silver);
 }
 panel(frameL-.65,frameR+.65,16.22,16.45,.24,brown);
 // Distinct silver top boxes visible on the outer wings. Their approximate
 // visual proportions do not change the underlying roof or collision data.
 panel(.03*l,.12*l,14.45,15.35,.11,silver);
 panel(.86*l,.97*l,14.45,16.15,.14,light);
 panel(.86*l,.97*l,15.93,16.15,.19,silver);
 // Plain original lettering from the public exterior source, not the
 // original proprietary artwork, logos, or health/individual details.
 const font:Record<string,string[]>={A:['010','101','111','101','101'],B:['110','101','110','101','110'],E:['111','100','110','100','111'],H:['101','101','111','101','101'],I:['111','010','010','010','111'],L:['100','100','100','100','111'],N:['101','111','111','101','101'],O:['111','101','101','101','111'],P:['110','101','110','100','100'],R:['110','101','110','101','101'],S:['111','100','111','001','111'],T:['111','010','010','010','010'],V:['101','101','101','101','010'],Y:['101','101','010','010','010'],' ':['000','000','000','000','000']};
 function sign(name:string,mid:number,top:number,cell:number,c:number,out:number){
  const from=mid-(name.length*4-1)*cell/2;
  for(let k=0;k<name.length;k++)for(let j=0;j<5;j++)for(let i=0;i<3;i++)if(font[name[k]][j][i]==='1'){
   const u=from+(k*4+i)*cell,y=top-j*cell;panel(u,u+cell,y-cell,y,out,c);
  }
 }
 sign('NARAYANA NETHRALAYA',frameL*.48,13.99,.18,maroon,.125);
 sign('BILLAVA BHAVANA',centre,16.14,.17,light,.27);
 sign('EYE HOSPITAL',centre,4.45,.17,light,.20);
 sign('NARAYANA NETHRALAYA',frameL*.73,4.19,.125,maroon,.085);
 return result;
}
