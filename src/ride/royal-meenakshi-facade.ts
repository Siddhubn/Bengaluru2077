import * as T from 'three';
import type {RideBuilding,WorldPoint as P} from './world';
import {royalMeenakshiMatches,royalMeenakshiNear as near,royalMeenakshiRing as ref} from './royal-meenakshi-source';
export {royalMeenakshiId,royalMeenakshiRenderHeight} from './royal-meenakshi-source';
type V=[number,number,number];
export const royalMeenakshiWall=0xbec4be;

// Rounded north-west elevation observed from Bannerghatta/Cave Temple Road
// in the 15 Nov 2026 geolocated references. Work along exact mapped polygon
// facets, not a second shell. West straight wing, other sides, retaining
// wall, terrace levels, interior and roof plan await further evidence.
export function royalMeenakshiFacade(b:RideBuilding,base:number){
 const positions:number[]=[],colors:number[]=[],edges=new Set<number>(),result={positions,colors,edges};
 if(!royalMeenakshiMatches(b)||!Number.isFinite(base))return result;
 const ring=b.rings[0],points=ref.slice(4,12).map(q=>ring.find(p=>near(p,q)));
 if(points.some(p=>!p))return result;
 const r=points as P[],frames:{a:P;d:P;dx:number;dz:number;lo:number;hi:number}[]=[];
 let length=0;
 for(let i=0;i<r.length-1;i++){
  const a=r[i],d=r[i+1],j=ring.findIndex((p,k)=>(p===a&&ring[(k+1)%ring.length]===d)||(p===d&&ring[(k+1)%ring.length]===a));
  if(j<0)return {positions:[],colors:[],edges:new Set<number>()};
  edges.add(j);const l=Math.hypot(d[0]-a[0],d[1]-a[1]);frames.push({a,d,dx:(d[0]-a[0])/l,dz:(d[1]-a[1])/l,lo:length,hi:length+l});length+=l;
 }
 const tones=new Map<number,T.Color>(),silver=0xc6c6bb,blue=[0x49697b,0x4d6d7e,0x476879,0x4b6b7c],glassPale=0xa7bfc2,frame=0x526064,navy=0x253b6c,dark=0x333b3b;
 function tri(a:V,b:V,c:V,t:number){let col=tones.get(t);if(!col){col=new T.Color(t);tones.set(t,col);}positions.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(col.r,col.g,col.b);}
 const quad=(a:V,b:V,c:V,d:V,t:number)=>{tri(a,b,c,t);tri(a,c,d,t);};
 type F=typeof frames[number];
 // Shared averaged offset at each bend prevents slivers between the
 // mapped polygon facets. No displacement of the original collision ring.
 const normal=(i:number)=>{const a=frames[Math.max(0,i-1)],b=frames[Math.min(frames.length-1,i)];const nx=-a.dz-b.dz,nz=a.dx+b.dx,l=Math.hypot(nx,nz);return [nx/l,nz/l] as const;};
 const p=(f:F,s:number,y:number,out:number):V=>{
  const i=frames.indexOf(f),t=(s-f.lo)/(f.hi-f.lo),n0=normal(i),n1=normal(i+1);
  const nx=n0[0]*(1-t)+n1[0]*t,nz=n0[1]*(1-t)+n1[1]*t;
  return [f.a[0]+(f.d[0]-f.a[0])*t+nx*out,base+y,f.a[1]+(f.d[1]-f.a[1])*t+nz*out];
 };
 function panel(lo:number,hi:number,y:number,h:number,out:number,t:number){
  for(const f of frames){const a=Math.max(lo,f.lo),b=Math.min(hi,f.hi);if(b<=a||h<=y)continue;quad(p(f,a,y,out),p(f,b,y,out),p(f,b,h,out),p(f,a,h,out),t);}
 }
 // Broad alternating glass ribbons and pale horizontal spandrels; dark
 // ground-level panels are visual glazing, never new driveable openings.
 const bandEnd=length-5.8;
 panel(0,bandEnd,.05,3.20,.014,dark);
 for(let j=0;j<5;j++){
  const y=3.22+j*2.37;
  for(let s=0;s<bandEnd;s+=1.48){
   panel(s,Math.min(bandEnd,s+1.48),y,y+1.86,.043,blue[(Math.floor(s/1.48)+j)%blue.length]);
   panel(s,s+.026,y,y+1.86,.065,frame);
   panel(s,Math.min(bandEnd,s+1.48),y+1.03,y+1.065,.070,frame);
  }
  panel(0,bandEnd,y+1.86,y+2.37,.055,glassPale);
 }
 panel(0,bandEnd,15.07,18.60,.046,silver);
 for(let s=0;s<bandEnd;s+=1.55){panel(s,s+.034,15.07,18.60,.071,frame);panel(s+.25,s+.6,15.50,17.23,.076,blue[1]);}
 panel(0,bandEnd,18.37,18.60,.14,silver);
 // Plain name, original block letter shapes on light cladding; no mall
 // logo, Kannada artwork, advertisements or copyrighted photo pixels.
 const font:Record<string,string[]>={R:['110','101','110','101','101'],O:['111','101','101','101','111'],Y:['101','101','010','010','010'],A:['010','101','111','101','101'],L:['100','100','100','100','111'],M:['101','111','111','101','101'],E:['111','100','110','100','111'],N:['101','111','111','111','101'],K:['101','101','110','101','101'],S:['111','100','111','001','111'],H:['101','101','111','101','101'],I:['111','010','010','010','111'],' ':['000','000','000','000','000']};
 const name='ROYAL MEENAKSHI',cell=.25,from=bandEnd-(name.length*4-1)*cell-1.0;
 for(let k=0;k<name.length;k++)for(let j=0;j<5;j++)for(let i=0;i<3;i++)if(font[name[k]][j][i]==='1'){
  const s=from+(k*4+i)*cell,y=17.99-j*.23;panel(s,s+cell,y-.23,y,.11,navy);
 }
 // Rounded canopy photographed over the main entrance. Use the actual
 // curve's segments, shallow upper relief only, with no terrace/access
 // changes. Original illustrative canopy depth, not measured.
 const centre=bandEnd*.48,radius=7.0,lo=centre-radius,hi=centre+radius;
 const depth=(u:number)=>.18+2.1*Math.sqrt(Math.max(0,1-((u-centre)/radius)**2));
 for(const f of frames){
  const a=Math.max(lo,f.lo),d=Math.min(hi,f.hi);if(d<=a)continue;
  for(let i=0;i<Math.ceil((d-a)/.75);i++){
   const q=a+(d-a)*i/Math.ceil((d-a)/.75),v=a+(d-a)*(i+1)/Math.ceil((d-a)/.75);
   quad(p(f,q,6.28,.06),p(f,v,6.28,.06),p(f,v,6.28,depth(v)),p(f,q,6.28,depth(q)),0x8f5050);
   quad(p(f,q,6.28,depth(q)),p(f,v,6.28,depth(v)),p(f,v,6.54,depth(v)),p(f,q,6.54,depth(q)),silver);
   quad(p(f,q,6.54,depth(q)),p(f,v,6.54,depth(v)),p(f,v,6.54,.08),p(f,q,6.54,.08),0xbcbdb8);
  }
 }
 // The western end tower visible adjacent to the straight southern wing:
 // give the original finned silver drum its distinct curved silhouette
 // while staying inside the evidence-backed final facet. The physical
 // footprint remains unchanged and ground-level color remains shallow.
 panel(bandEnd,length,.04,3.20,.015,dark);
 const tower=frames[frames.length-1],width=length-bandEnd;
 const omega=(s:number)=>Math.sin(Math.PI*(s-bandEnd)/width);
 const q=(s:number,y:number,extra=0)=>p(tower,s,y,.10+.72*omega(s)+extra);
 for(let j=0;j<16;j++){
  const a=bandEnd+width*j/16,d=bandEnd+width*(j+1)/16;
  quad(q(a,3.22),q(d,3.22),q(d,14.72),q(a,14.72),silver);
  if(j>=2&&j<14){
   quad(q(a,3.55,.026),q(d,3.55,.026),q(d,14.72,.026),q(a,14.72,.026),blue[1]);
   for(let y=4.3;y<14.72;y+=1.0)quad(q(a,y,.045),q(d,y,.045),q(d,y+.055,.045),q(a,y+.055,.045),frame);
   quad(q(a,3.55,.049),q(a+.035,3.55,.049),q(a+.035,14.72,.049),q(a,14.72,.049),frame);
  }
  quad(q(a,14.72),q(d,14.72),q(d,19.82),q(a,19.82),silver);
  if(j%2===0)quad(q(a,15.94,.059),q(a+.16,15.94,.059),q(a+.16,19.76,.059),q(a,19.76,.059),0xa6aaa3);
  quad(q(a,19.82,.095),q(d,19.82,.095),q(d,20.18,.095),q(a,20.18,.095),0x757c79);
  quad(q(a,20.18,.095),q(d,20.18,.095),p(tower,d,20.18,.025),p(tower,a,20.18,.025),0x757c79);
 }
 return result;
}
