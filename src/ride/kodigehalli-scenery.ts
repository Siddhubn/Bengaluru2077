import * as T from 'three';
import source from './kodigehalli-data.json';
import {inFootprint} from './streetscape';
import type {RideTree} from './ride-canopy';
import type {WorldPoint as P} from './world';

type V=[number,number,number];
type Surface={id:number;rings:P[][]};
type Board={id:number;center:P;along:P};
type Crossing={id:number;road:number;center:P;along:P;width:number};
type Tile={trees:RideTree[];platforms:Surface[];boards:Board[];islands:Surface[];crossings:Crossing[]};
export const kodigehalliTiles=source.tiles as unknown as Record<string,Tile>;
type Sign={center:V;along:P;face:1|-1;width:number;name:string;kn:string;hi?:string;color:number;ink?:string};

export function kodigehalliTile(
 id:string,ground:(x:number,z:number)=>number,shoulder:(x:number,z:number)=>boolean,pavement:(x:number,z:number)=>boolean,
){
 const data=kodigehalliTiles[id];
 const positions:number[]=[],colors:number[]=[],signs:Sign[]=[];
 const out={positions,colors,signs,trees:data?.trees??[],platforms:0,islands:0,crossings:0};
 if(!data)return out;
 const shades=new Map<number,T.Color>();
 const tri=(a:V,b:V,c:V,hex:number)=>{
  let t=shades.get(hex);if(!t){t=new T.Color(hex);shades.set(hex,t);}
  positions.push(...a,...b,...c);
  for(let n=0;n<3;n++)colors.push(t.r,t.g,t.b);
 };
 const quad=(a:V,b:V,c:V,d:V,hex:number)=>{tri(a,b,c,hex);tri(a,c,d,hex);};
 const at=([x,z]:P,y:number):V=>[x,ground(x,z)+y,z];
 const flat=(a:P,b:P,c:P,d:P,y:number,hex:number)=>quad(at(a,y),at(b,y),at(c,y),at(d,y),hex);
 const frame=(center:P,[x,z]:P)=>(along:number,across=0):P=>[center[0]+x*along-z*across,center[1]+z*along+x*across];
 const heading=(a:P,b:P):P=>{const l=Math.hypot(b[0]-a[0],b[1]-a[1]);return [(b[0]-a[0])/l,(b[1]-a[1])/l];};
 function box(p:ReturnType<typeof frame>,u:number,v:number,d:number,e:number,low:number,high:number,hex:number){
  const a=p(u,d),b=p(v,d),c=p(v,e),f=p(u,e);
  flat(f,c,b,a,high,hex);
  for(const [start,end] of [[a,b],[b,c],[c,f],[f,a]])quad(at(end,low),at(start,low),at(start,high),at(end,high),hex);
 }
 function slab(row:Surface,y:number,top:number,edge:number,pass:(x:number,z:number)=>boolean){
  const vectors=row.rings.map(r=>r.map(p=>new T.Vector2(...p))), points=row.rings.flat();
  for(const [a,b,c] of T.ShapeUtils.triangulateShape(vectors[0],vectors.slice(1))){
   const [A,B,C]=[points[a],points[b],points[c]];
   if((B[0]-A[0])*(C[1]-A[1])-(B[1]-A[1])*(C[0]-A[0])>0)tri(at(A,y),at(C,y),at(B,y),top);
   else tri(at(A,y),at(B,y),at(C,y),top);
  }
  for(const ring of row.rings)for(let n=0;n<ring.length;n++){
   const a=ring[n],b=ring[(n+1)%ring.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(len<.08)continue;
   const p=frame(a,heading(a,b)),sections=Math.min(64,Math.ceil(len/(y>.25?3.1:1.05)));
   for(let k=0;k<sections;k++){
    const l=k*len/sections,r=(k+1)*len/sections,p0=p(l),p1=p(r);
    const tone=y>.25?(k%6===1?0x8f7e67:edge):k%2===0?edge:0x373936;
    if(pass(...p((l+r)/2)))quad(at(p0,-.09),at(p1,-.09),at(p1,y),at(p0,y),tone);
   }
  }
 }
 // Low, sand-toned slabs with segmented weathered edges, not an enclosed
 // passenger terminal. Platforms end before a mapped path or building.
 for(const platform of data.platforms){
  slab(platform,.61,0xbdaa8f,0xa09480,shoulder);
  // A thin light coping stripe on long platform edges as seen at the halt.
  const p0=platform.rings[0];
  for(let k=0;k<p0.length;k++){
   const a=p0[k],b=p0[(k+1)%p0.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(len<5)continue;
   const p=frame(a,heading(a,b));
   const side=inFootprint(p(len*.5,.24),platform.rings)?1:-1;
   if(![.2,.5,.8].every(t=>inFootprint(p(len*t,side*.24),platform.rings)))continue;
   const q=[p(.07,.042*side),p(len-.07,.042*side),p(len-.07,.15*side),p(.07,.15*side)] as const;
   if(side===1)flat(q[3],q[2],q[1],q[0],.615,0xd0c1a6);
   else flat(...q,.615,0xd0c1a6);
  }
  out.platforms++;
 }
 for(const board of data.boards){
  const p=frame(board.center,board.along);
  if(![-2.32,2.32].every(n=>shoulder(...p(n))))continue;
  for(const post of [-1.91,1.91]){
   box(p,post-.055,post+.055,-.075,.075,.60,2.55,0xb49543);
  }
  box(p,-2.25,2.25,-.043,.043,1.69,2.71,0xd8ad37);
  for(const face of [-1,1] as const)signs.push({
   center:at(p(0,face*.049),2.20),along:board.along,face,width:4.47,
   kn:'ಕೊಡಿಗೇಹಳ್ಳಿ',hi:'कोडिगेहल्ली',name:'KODIGEHALLI',color:0xdcb545,ink:'#282418',
  });
 }
 for(const island of data.islands){
  slab(island,.152,0xb4a495,0xc8a13b,shoulder);
  out.islands++;
  // Rail sections sit inside the long concrete edge, leaving the aligned
  // crossing gaps open. Reject every section that approaches a motor lane.
  const r=island.rings[0];
  const loX=Math.min(...r.map(p=>p[0])),hiX=Math.max(...r.map(p=>p[0]));
  const loZ=Math.min(...r.map(p=>p[1])),hiZ=Math.max(...r.map(p=>p[1]));
  const insetX=loX+.40;
  const p=frame([insetX,loZ],[0,1]);
  const len=hiZ-loZ;
  if(hiX-loX<1.6||len<2.8)continue;
  const within=(u:number,v:number)=>[u,v,(u+v)/2].every(x=>shoulder(...p(x)));
  const tone=0xc4a641;
  for(let u=.82;u<len-1.1;u+=2.5){
   const v=Math.min(len-.8,u+2.47);
   if(v-u<.8||!within(u,v))continue;
   box(p,u,v,-.045,.045,.35,.41,tone);
   box(p,u,v,-.050,.050,.96,1.04,tone);
   for(let k=u;k<v+.01;k+=.20)box(p,k,k+.034,-.033,.033,.40,.965,tone);
   box(p,u-.06,u+.06,-.065,.065,.145,1.08,tone);
   box(p,v-.06,v+.06,-.065,.065,.145,1.08,tone);
  }
  // A short visual run of raised tactile paving at each tapered access end.
  for(const u of [.48,len-.76])for(let k=0;k<4;k++){
   const m=frame([insetX+.31+k*.22,loZ],[0,1]);
   if(![u,u+.30].every(n=>shoulder(...m(n))))continue;
   box(m,u,u+.30,-.065,.065,.151,.177,0xc2a05f);
  }
 }
 for(const zebra of data.crossings){
  const p=frame(zebra.center,zebra.along),half=zebra.width/2-.23;
  let drawn=false;
  for(let d=-half+.20;d+.31<half;d+=.81){
   const corners=[p(-1.47,d+.31),p(1.47,d+.31),p(1.47,d),p(-1.47,d)] as const;
   if(!corners.every(q=>pavement(...q)))continue;
   flat(...corners,.061,0xe2dbca);
   // Small amber reflectors on the approach, not raised physical obstacles.
   const around=p(-2.65,d+.15);
   if(pavement(...around))box(frame(around,zebra.along),-.038,.038,-.043,.043,.042,.074,0xc6aa55);
   drawn=true;
  }
  if(drawn)out.crossings++;
 }
 return out;
}
