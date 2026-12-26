import * as T from 'three';
import type {RideBuilding} from './world';
import {parsecJayanagarMatches,parsecNear,parsecJayanagarRing as ref} from './parsec-jayanagar-source';
export {parsecJayanagarId} from './parsec-jayanagar-source';
export const parsecJayanagarWall=0xbcc1bc;
type V=[number,number,number];

// Public street-facing elevation photographed on 14 July 2026 and
// corroborated by the foundation's 2024–25 annual report. Original planar
// colour geometry only: no exhibit artwork, logos, visitors, interior, or
// invented courtyard/entry. The packed 7m estimate is not a measured height.
export function parsecJayanagarFacade(b:RideBuilding,base:number){
 const positions:number[]=[],colors:number[]=[],edges=new Set<number>(),result={positions,colors,edges};
 if(!parsecJayanagarMatches(b)||!Number.isFinite(base))return result;
 const ring=b.rings[0],a=ring.find(p=>parsecNear(p,ref[0])),d=ring.find(p=>parsecNear(p,ref[1]));
 if(!a||!d)return result;
 const edge=ring.findIndex((p,j)=>(p===a&&ring[(j+1)%ring.length]===d)||(p===d&&ring[(j+1)%ring.length]===a));if(edge<0)return result;edges.add(edge);
 const l=Math.hypot(d[0]-a[0],d[1]-a[1]),dx=(d[0]-a[0])/l,dz=(d[1]-a[1])/l;
 const p=(u:number,y:number):V=>[a[0]+dx*u,base+y,a[1]+dz*u];
 const palette=new Map<number,T.Color>(),frame=0xbfc3be,light=0xd4d6d0,baseGrey=0xa8aaa4,red=0xa34c43,redDark=0x843d36,redMid=0x98453c,glass=[0x526569,0x45585c,0x60716e],mullion=0x323f42;
 function tri(a:V,b:V,c:V,t:number){let col=palette.get(t);if(!col){col=new T.Color(t);palette.set(t,col);}positions.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(col.r,col.g,col.b);}
 function rect(u:number,v:number,y:number,h:number,t:number){if(v-u<1e-8||h-y<1e-8)return;const a=p(u,y),b=p(v,y),c=p(v,h),d=p(u,h);tri(a,b,c,t);tri(a,c,d,t);}
 // Mutually exclusive rectangles meet on one plane; no hidden wallpaper
 // layers, minimum geometry offsets or z-fighting at distant ride views.
 const cap=6.75,low=.95,redL=l*.29,redR=l*.56;
 rect(0,l,cap,7,light);rect(0,l,0,low,baseGrey);
 rect(0,l*.075,low,cap,frame);rect(l*.959,l,low,cap,frame);
 function glazing(u:number,v:number,columns:number,rows:number){
  const lower=1.25,upper=cap,bar=.10;
  rect(u,v,low,lower,mullion);
  for(let row=0;row<rows;row++){
   const y=lower+(upper-lower)*row/rows,h=lower+(upper-lower)*(row+1)/rows;
   rect(u,v,y,y+bar,mullion);
   for(let col=0;col<columns;col++){
    const a=u+(v-u)*col/columns,b=u+(v-u)*(col+1)/columns;
    rect(a,a+bar,y+bar,h,mullion);rect(a+bar,b,y+bar,h,glass[(col+row)%glass.length]);
   }
  }
 }
 glazing(l*.075,redL,2,4);glazing(redR,l*.959,3,5);
 const font:Record<string,string[]>={A:['010','101','111','101','101'],C:['111','100','100','100','111'],E:['111','100','110','100','111'],M:['101','111','111','101','101'],P:['110','101','110','100','100'],R:['110','101','110','101','101'],S:['111','100','111','001','111']};
 // Sign text is simple independently drawn lettering, not a copied logo.
 // Partition the red sign panel into non-overlapping coloured glyph cells.
 function sign(name:string,y:number,h:number){
  const cell=Math.min((redR-redL-.24)/(name.length*4-1),(h-y-.10)/5),w=(name.length*4-1)*cell;
  const x=redL+(redR-redL-w)/2,bot=y+(h-y-5*cell)/2,top=bot+5*cell;
  rect(redL,redR,y,bot,red);rect(redL,redR,top,h,red);
  rect(redL,x,bot,top,red);rect(x+w,redR,bot,top,red);
  for(let row=0;row<5;row++)for(let k=0;k<name.length*4-1;k++){
   const letter=name[Math.floor(k/4)],col=k%4,lit=col<3&&font[letter][row][col]==='1';
   rect(x+k*cell,x+(k+1)*cell,top-(row+1)*cell,top-row*cell,lit?light:red);
  }
 }
 // The tiled central band has characteristic broad horizontal seams.
 rect(redL,redR,low,1.45,redMid);rect(redL,redR,1.45,1.54,redDark);
 sign('PARSEC',1.54,2.35);rect(redL,redR,2.35,2.44,redDark);
 rect(redL,redR,2.44,3.43,red);rect(redL,redR,3.43,3.52,redDark);
 sign('PARAM',3.52,4.25);rect(redL,redR,4.25,4.34,redDark);
 rect(redL,redR,4.34,5.40,redMid);rect(redL,redR,5.40,5.49,redDark);
 rect(redL,redR,5.49,6.23,red);rect(redL,redR,6.23,6.32,redDark);rect(redL,redR,6.32,cap,redMid);
 return result;
}
