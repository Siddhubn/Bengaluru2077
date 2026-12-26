import * as T from 'three';
import type {RideBuilding} from './world';
import {shantinagarBmtcHqMatches,shantinagarBmtcHqNear as near,shantinagarBmtcHqRing as ref} from './shantinagar-bmtc-hq-source';
type V=[number,number,number];
export const shantinagarBmtcHqWall=0x878b8d;
const lengths=ref.slice(2,4).map((a,i)=>Math.hypot(ref[i+3][0]-a[0],ref[i+3][1]-a[1]));
const width=lengths.reduce((a,b)=>a+b,0);
// The wide and close north-facing views of 13 Dec 2026 show the reflective
// blue curtain wall, red border and charcoal vertical central panel. The
// original C Block 21.7m source volume and other sides are unchanged; trees
// obscure the lowest section. No crest, copied photograph or bus stop label.
export function shantinagarBmtcHqFacade(b:RideBuilding,base:number){
 const positions:number[]=[],colors:number[]=[],edges=new Set<number>(),result={positions,colors,edges};
 if(!shantinagarBmtcHqMatches(b)||!Number.isFinite(base))return result;
 const ring=b.rings[0],palette=new Map<number,T.Color>();
 const blue=[0x4a8db4,0x5497bb,0x5b9ab9,0x4b86a8,0x68a0b9],white=0xc3c6c5,red=0xa54651,frame=0x344e5d,stone=0x46494d,gold=0xd5bb79;
 const low=3.25,top=21.7,plaqueLeft=width*.45,plaqueRight=width*.64,plaqueTop=18.05;
 function tri(a:V,b:V,c:V,hex:number){
  let tone=palette.get(hex);if(!tone){tone=new T.Color(hex);palette.set(hex,tone);}
  positions.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(tone.r,tone.g,tone.b);
 }
 const quad=(a:V,b:V,c:V,d:V,hex:number)=>{tri(a,b,c,hex);tri(a,c,d,hex);};
 for(let k=2;k<4;k++){
  const a=ring.find(p=>near(p,ref[k])),d=ring.find(p=>near(p,ref[k+1]));if(!a||!d)continue;
  const i=ring.findIndex((p,j)=>(p===a&&ring[(j+1)%ring.length]===d)||(p===d&&ring[(j+1)%ring.length]===a));if(i<0)continue;edges.add(i);
  const len=Math.hypot(d[0]-a[0],d[1]-a[1]),dx=(d[0]-a[0])/len,dz=(d[1]-a[1])/len;
  const g0=k===2?0:lengths[0],local=(g:number)=>(g-g0)*len/lengths[k-2];
  const p=(u:number,y:number,out:number):V=>[a[0]+dx*u-dz*out,base+y,a[1]+dz*u+dx*out];
  function panel(left:number,right:number,y:number,h:number,depth:number,hex:number){
   const u=Math.max(0,local(left)),v=Math.min(len,local(right));if(v<=u||h<=y)return;
   quad(p(u,y,depth),p(v,y,depth),p(v,h,depth),p(u,h,depth),hex);
  }
  // Lower shell stays as the original neutral facade; all relief is high.
  panel(0,width,low,top-.65,.042,frame);
  const cols=20,rows=12,pitch=width/cols,row=(top-.65-low)/rows;
  for(let c=0;c<cols;c++)for(let j=0;j<rows;j++){
   const y=low+j*row,h=low+(j+1)*row;
   panel(c*pitch+.035,(c+1)*pitch-.035,y+.034,h-.034,.066,blue[(c*3+j*7)%blue.length]);
  }
  panel(0,width,top-.65,top,.10,red);
  // Thin red left edge and metallic white strip, and the observed
  // horizontal break running left into the charcoal center.
  panel(0,width*.018,low,top,.105,red);
  panel(width*.018,width*.08,low,top-.65,.083,white);
  for(let y=low+row;y<top-.70;y+=row)panel(width*.018,width*.08,y-.018,y+.018,.105,0x7f888b);
  panel(0,plaqueLeft,15.15,15.53,.116,red);
  panel(plaqueRight,width,16.1,16.26,.115,frame);
  // Independently drawn tall stone panel; lowest portion is unphotographed
  // behind trees, so no entrance or extra relief is inferred below 3.25m.
  panel(plaqueLeft,plaqueRight,low,plaqueTop,.118,stone);
  for(let y=low+.97;y<plaqueTop;y+=.97)panel(plaqueLeft,plaqueRight,y,y+.020,.128,0x64666a);
  const mid=(plaqueLeft+plaqueRight)/2;panel(mid-.012,mid+.012,low,plaqueTop,.128,0x606368);
  // Plain original letterforms, not a trace of the official crest or any
  // bus-stop signage. The crest and roof artwork remain unspecified.
  const glyphs:Record<string,string[]>={B:['110','101','110','101','110'],M:['101','111','111','101','101'],T:['111','010','010','010','010'],C:['111','100','100','100','111']};
  const text='BMTC',textWidth=(plaqueRight-plaqueLeft)*.79,cell=textWidth/(text.length*4-1),x0=mid-textWidth/2;
  for(let c=0;c<text.length;c++)for(let j=0;j<5;j++)for(let i=0;i<3;i++)if(glyphs[text[c]][j][i]==='1'){
   const x=x0+(c*4+i)*cell,y=15.65-j*.175;
   panel(x,x+cell*.85,y-.15,y,.143,gold);
  }
 }
 return result;
}
