import * as T from 'three';
import type {RideBuilding} from './world';
import {royalMeenakshiMatches,royalMeenakshiNear as near,royalMeenakshiRing as ref} from './royal-meenakshi-source';
type V=[number,number,number];
export const royalMeenakshiWestWall=0xc7bba0;

// Straight Bannerghatta Road wing seen in Nov 15 2026 view 01. The
// curved portion and tower on adjacent facets are already separate;
// no duplicate volume, invented retaining wall, signage or new access.
export function royalMeenakshiWestFacade(b:RideBuilding,base:number){
 const positions:number[]=[],colors:number[]=[],edges=new Set<number>(),result={positions,colors,edges};
 if(!royalMeenakshiMatches(b)||!Number.isFinite(base))return result;
 const ring=b.rings[0],a=ring.find(p=>near(p,ref[11])),d=ring.find(p=>near(p,ref[0]));
 if(!a||!d)return result;
 const i=ring.findIndex((p,j)=>(p===a&&ring[(j+1)%ring.length]===d)||(p===d&&ring[(j+1)%ring.length]===a));if(i<0)return result;edges.add(i);
 const l=Math.hypot(d[0]-a[0],d[1]-a[1]),dx=(d[0]-a[0])/l,dz=(d[1]-a[1])/l;
 const p=(u:number,y:number,out:number):V=>[a[0]+dx*u-dz*out,base+y,a[1]+dz*u+dx*out];
 const palette=new Map<number,T.Color>(),cream=0xd8cfc0,silver=0xb5b7ae,ochre=0xb28a53,shadow=0x5d5147,dark=0x363e41,blue=0x4878a9;
 function tri(a:V,b:V,c:V,t:number){let col=palette.get(t);if(!col){col=new T.Color(t);palette.set(t,col);}positions.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(col.r,col.g,col.b);}
 const quad=(a:V,b:V,c:V,d:V,t:number)=>{tri(a,b,c,t);tri(a,c,d,t);};
 function panel(u:number,v:number,y:number,h:number,o:number,t:number){u=Math.max(0,u);v=Math.min(l,v);if(v<=u||h<=y)return;quad(p(u,y,o),p(v,y,o),p(v,h,o),p(u,h,o),t);}
 // Cream vertical transition from the curved tower to the ochre lower
 // straight wall; only flat surface color below clearance.
 panel(.04,l-.04,.04,3.20,.012,shadow);
 panel(.04,7.7,3.22,18.6,.031,cream);
 for(let y=3.6;y<18.6;y+=3.07)panel(.17,7.7,y,y+.078,.062,0xb1a99d);
 panel(7.7,l-.04,3.22,9.90,.037,ochre);
 panel(7.7,l-.04,9.60,9.90,.12,shadow);
 // Broad architectural recessed-panel surrounds photographed on the
 // ochre lower facade. Use simple neutral inset faces, not tenant art.
 const left=8.8,right=l-1.4,step=(right-left)/4;
 for(let j=0;j<4;j++){
  const u=left+j*step;
  panel(u+.25,u+step-.22,3.50,8.95,.073,cream);
  panel(u+.55,u+step-.55,3.83,8.58,.094,j===0?0x9c795e:0x73736b);
  panel(u+.30,u+step-.30,3.5,3.72,.115,silver);
 }
 // Continuous dark horizontal glazed ribbon under the prominent upper
 // projecting silver-clad frame. Fine mullions follow the existing edge.
 panel(8.05,l-.3,9.90,12.02,.085,0x526f82);
 for(let u=8.1;u<l-.3;u+=1.7)panel(u,u+.075,9.90,12.02,.13,dark);
 panel(8.05,l-.3,10.91,11.005,.15,dark);
 // The upper silver frame has a rounded outer southern end and wide
 // blue infill. Strip tessellation describes that visible rounded corner
 // without altering the source wall or claiming a physical surveyed curve.
 const f0=8.0,f1=l-.18,bottom=11.70,top=18.60,rad=1.30;
 const endAt=(y:number)=>f1-(y<bottom+rad?rad-Math.sqrt(Math.max(0,rad*rad-(y-bottom-rad)**2)):y>top-rad?rad-Math.sqrt(Math.max(0,rad*rad-(y-top+rad)**2)):0);
 const steps=28;
 for(let j=0;j<steps;j++){
  const y=bottom+(top-bottom)*j/steps,h=bottom+(top-bottom)*(j+1)/steps,w=endAt(y),v=endAt(h);
  quad(p(f0,y,.29),p(w,y,.29),p(v,h,.29),p(f0,h,.29),silver);
  if(j>2&&j<steps-3){
   const u=f0+.92,limit0=w-.86,limit1=v-.86;
   quad(p(u,y,.332),p(limit0,y,.332),p(limit1,h,.332),p(u,h,.332),dark);
   // A narrow silver-blue glazed left panel contrasts with the large
   // solid blue upper surface at right, as in the exterior reference.
   const split=f0+11.2;
   panel(u+.20,split-.14,y,h,.36,0x72949f);
   quad(p(split+.19,y,.36),p(limit0-.17,y,.36),p(limit1-.17,h,.36),p(split+.19,h,.36),blue);
  }
 }
 for(let u=f0+1;u<f0+11.1;u+=1.8)panel(u,u+.075,bottom+.9,top-.9,.410,dark);
 for(let y=bottom+1.8;y<top-1.0;y+=1.15)panel(f0+1.0,f0+11.05,y,y+.095,.412,dark);
 panel(f0+10.95,f0+11.31,bottom+.8,top-.8,.42,silver);
 for(let u=f0+.15;u<l-.5;u+=2.1){
  panel(u,u+.045,bottom,bottom+.71,.31,0x777d78);
  panel(u,u+.045,top-.68,top,.31,0x777d78);
 }
 panel(f0,l-.7,bottom-.18,bottom+.02,.32,0x353c3c);
 return result;
}
