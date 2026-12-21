import * as T from 'three';
import type {WorldPoint as P} from './world';
import data from './civic-exteriors.json';

type V=[number,number,number];
type Footprint={id:number;ring:P[];height:number};
type Sign={center:V;along:P;face:1|-1;width:number;name:string;kn:string;hi?:string;color:number;ink?:string};
type Batch={positions:number[];colors:number[];signs:Sign[];roofs:number;shells:number;posts:number};
type Clear=(x:number,z:number)=>boolean;
type Local=(u:number,h:number,d?:number)=>V;
const market=data.market as unknown as {site:P[];hall:Footprint;wings:Footprint[];gate:Footprint;terminus:P[];stand:P;ttmc:P[];ttmcRoofs:Footprint[];parking:Footprint;mosque:Footprint};
const majestic=data.majestic as unknown as {site:P[];roofs:Footprint[];hall:Footprint;ksrtc:{id:number;ring:P[]}[];intercity:Footprint[];rail:Footprint};
const roofSources=new Set([...majestic.roofs,...market.ttmcRoofs,majestic.intercity[0],market.gate].map(f=>f.id));
export const civicRoofReplaced=(id:number)=>roofSources.has(id);
export function civicShellMaterial(id:number){
 if(id===market.hall.id)return {wall:0xb1a292,roof:0xc7c0ae};
 if(market.wings.some(w=>w.id===id))return {wall:0x9a4030,roof:0xa65e48};
 if(id===majestic.rail.id)return {wall:0xd4cfc3,roof:0xaaa49b};
 if(id===majestic.hall.id)return {wall:0xc4bcaa,roof:0xa8a498};
 if(majestic.intercity.slice(1).some(w=>w.id===id))return {wall:0xc4bab1,roof:0xa9948a};
 if(id===market.mosque.id)return {wall:0xd5d2c5,roof:0xc7c7bb};
 if(id===market.parking.id)return {wall:0xaaa49a,roof:0x9a998e};
 return null;
}
const color={red:0xa44836,deep:0x853a33,trim:0xdbd5bd,shade:0x3c3934,glass:0x435553,
 cream:0xd1c9b4,roof:0xb3b4ad,pave:0x777674,edge:0xb8a987,steel:0x6e8181,purple:0x4d6977};
const nearTiles=new Set(['-4_0','-4_1','-4_2','-5_-2','-4_-2','-5_-1','-4_-1']);
function blank():Batch{return {positions:[],colors:[],signs:[],roofs:0,shells:0,posts:0};}
function writer(o:Batch){
 const palette=new Map<number,T.Color>();
 const tri=(a:V,b:V,c:V,val:number)=>{
  let paint=palette.get(val);if(!paint){paint=new T.Color(val);palette.set(val,paint);}
  o.positions.push(...a,...b,...c);
  for(let k=0;k<3;k++)o.colors.push(paint.r,paint.g,paint.b);
 };
 const quad=(a:V,b:V,c:V,d:V,h:number)=>{tri(a,b,c,h);tri(a,c,d,h);};
 const slab=(ring:P[],y:number,value:number)=>{
  for(const [a,b,c] of T.ShapeUtils.triangulateShape(ring.map(p=>new T.Vector2(...p)),[])){
   const p=(i:number):V=>[ring[i][0],y,ring[i][1]];
   const A=p(a),B=p(b),C=p(c);
   if((B[0]-A[0])*(C[2]-A[2])-(B[2]-A[2])*(C[0]-A[0])>0)tri(A,C,B,value);else tri(A,B,C,value);
  }
 };
 const frame=(a:P,b:P,side=1)=>{
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
  const p:Local=(u,y,d=0)=>[a[0]+dx*u-dz*d*side,y,a[1]+dz*u+dx*d*side];
  return {p,len,along:[dx,dz] as P};
 };
 const box=(p:Local,l:number,r:number,lo:number,hi:number,d:number,e:number,c:number)=>{
  if(r<=l||hi<=lo||e<=d)return;
  const a=[p(l,lo,d),p(r,lo,d),p(r,lo,e),p(l,lo,e)] as V[],b=[p(l,hi,d),p(r,hi,d),p(r,hi,e),p(l,hi,e)] as V[];
  for(let j=0;j<4;j++){const k=(j+1)%4;quad(a[j],a[k],b[k],b[j],c);}
  quad(b[0],b[3],b[2],b[1],c);
 };
 const front=(p:Local,x:number,w:number,y:number,h:number,d:number,c:number)=>quad(p(x,y,d),p(x+w,y,d),p(x+w,y+h,d),p(x,y+h,d),c);
 return {tri,quad,slab,frame,box,front};
}
type Draw=ReturnType<typeof writer>;
function sign(o:Batch,p:Local,along:P,face:1|-1,at:number,y:number,d:number,w:number,name:string,kn:string,c:number){
 o.signs.push({center:p(at,y,d),along,face,width:w,name,kn,color:c});
}
function shellEdges(w:Draw,ring:P[],height:number,trim:number,wall:number,modifier=0){
 const winding=ring.reduce((v,a,i)=>{const b=ring[(i+1)%ring.length];return v+a[0]*b[1]-a[1]*b[0];},0);
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length];
  if(Math.hypot(b[0]-a[0],b[1]-a[1])<.2)continue;
  const facing=winding>0?-1:1;
  const {p,len}=w.frame(a,b,facing);
  w.box( p,0,len,height-.26,height+.10,-.2,.22,trim);
  if(len<8)continue;
  const levels=height>10?3:2;
  for(let j=0;j<levels;j++){
   const y=1.3+j*(height-1.6)/levels;
   w.box(p,0,len,y+.03,y+.20,-.09,.22,trim);
   const n=Math.min(29,Math.max(1,Math.round(len/(modifier||4.0)))), step=len/n;
   for(let b=0;b<n;b++){
    const x=(b+.23)*step;
    w.front(p,x,step*.57,y+.30,Math.min(1.86,height-y-.7),.065,color.glass);
    w.front(p,x+step*.27,.085,y+.31,Math.min(1.78,height-y-.75),.075,wall);
   }
  }
 }
}
function marketHall(o:Batch,w:Draw){
 const f=market.hall; shellEdges(w,f.ring,f.height,0xc3b7a3,0xaaa99e,5.3);
 const corner=f.ring, y=f.height+.11;
 const point=(s:number,t:number,h:number):V=>[
  corner[0][0]*(1-s)*(1-t)+corner[1][0]*s*(1-t)+corner[2][0]*s*t+corner[3][0]*(1-s)*t,
  y+h,
  corner[0][1]*(1-s)*(1-t)+corner[1][1]*s*(1-t)+corner[2][1]*s*t+corner[3][1]*(1-s)*t
 ];
 // Visible 5×5 shell grid aligned to the existing square market hall.
 // Preserve the individual folded ridges and the dark central group.
 for(let i=0;i<5;i++)for(let j=0;j<5;j++){
  const saddle=(s:number,t:number)=>point((i+.026+s*.948)/5,(j+.026+t*.948)/5,.36+3.0*(s+t-2*s*t));
  const tone=i>=1&&i<=3&&j>=1&&j<=3&&(i===2||j===2)?0x696e6b:0xe1dcc9;
  for(let u=0;u<4;u++)for(let v=0;v<4;v++)w.quad(saddle(u/4,v/4),saddle(u/4,(v+1)/4),saddle((u+1)/4,(v+1)/4),saddle((u+1)/4,v/4),tone);
 }
 o.shells++;
}
function heritage(o:Batch,w:Draw){
 for(const f of market.wings){
  const a=f.ring[0],b=f.ring[1];
  const sorted=f.ring.map((v,i)=>[v,f.ring[(i+1)%f.ring.length]] as const).filter(e=>Math.hypot(e[0][0]-e[1][0],e[0][1]-e[1][1])>40)
     .sort((a,b)=>(b[0][1]+b[1][1])-(a[0][1]+a[1][1]));
  const [p0,p1]=sorted[0]??[a,b],face:pSign=p1[0]>p0[0]?1:-1;
  const {p,len}=w.frame(p0,p1,face);
  for(const y of [.24,4.35,8.65,9.64])w.box(p,0,len,y,y+.27,-.2,.48,color.trim);
  const n=Math.round(len/5.55),s=len/n;
  for(let i=0;i<n;i++){
   const x=s*i;
   for(const y of [1.2,5.25]){
    w.front(p,x+s*.18,s*.64,y,2.67,.07,color.shade);
    w.box(p,x+s*.09,x+s*.19,y-.1,y+2.82,.035,.31,color.deep);
   }
   if(i%3!==1){
    const tones=[0x9e5834,0x596b74,0x84734b,0x9b544b],t=tones[i%4];
    w.quad(p(x+.16,3.9,.12),p(x+s-.13,3.9,.12),p(x+s-.18,3.1,1.57),p(x+.22,3.1,1.57),t);
   }
  }
  o.shells++;
 }
 const {p,along,len}=w.frame([-2014.8,736.3],[-2009,739],1),x=len/2;
 // An open passage between the red wings. Original OSM cover is replaced
 // visually, but road, collision, and market access data remain untouched.
 for(const side of [-1,1]){
  const u=x+side*3.72;
  w.box(p,u-1.5,u+1.5,0,12.85,-7.4,.38,color.red);
  for(const y of [1.0,4.25,8.38,12.62])w.box(p,u-1.64,u+1.64,y,y+.24,-7.48,.56,color.trim);
  w.front(p,u-.68,1.36,5.08,2.18,.4,color.glass);
  w.front(p,u-.60,1.20,9.45,2.0,.4,color.shade);
  const a=p(u-1.57,12.87,.41),b=p(u+1.57,12.87,.41),c=p(u+1.57,12.87,-7.4),d=p(u-1.57,12.87,-7.4),
    e=p(u,14.41,-1.4),f=p(u,14.41,-5.55);
  w.tri(a,b,e,color.deep);w.tri(c,d,f,color.deep);w.quad(b,c,f,e,color.red);w.quad(d,a,e,f,color.red);
 }
 w.box(p,x-2.7,x+2.7,5.67,11.02,-7.0,.27,color.red);
 // Wide arched opening below the sign. Clip each lintel strip to the arch.
 for(let i=0;i<16;i++){
  const a=-1+i/8,b=a+.125;
  const arch=(u:number)=>3.35+2.18*Math.sqrt(Math.max(0,1-u*u));
  w.quad(p(x+a*2.52,arch(a),.28),p(x+b*2.52,arch(b),.28),p(x+b*2.52,5.78,.28),p(x+a*2.52,5.78,.28),color.trim);
 }
 w.box(p,x-2.6,x+2.6,7.78,8.02,.27,.53,color.trim);
 w.front(p,x-1.73,3.46,5.97,1.65,.35,color.glass);
 for(let i=0;i<24;i++){
  const a=i*Math.PI/12,b=(i+1)*Math.PI/12,cx=Math.cos(a),sx=Math.sin(a),d=Math.cos(b),z=Math.sin(b);
  w.tri(p(x,10.27,.585),p(x+.81*cx,10.27+.81*sx,.585),p(x+.81*d,10.27+.81*z,.585),0xd6dbd1);
  w.quad(p(x+.81*cx,10.27+.81*sx,.584),p(x+.81*d,10.27+.81*z,.584),
   p(x+.99*d,10.27+.99*z,.55),p(x+.99*cx,10.27+.99*sx,.55),color.trim);
 }
 w.front(p,x-.055,.11,10.20,.59,.606,color.shade);
 w.front(p,x-.43,.48,10.21,.09,.607,color.shade);
 sign(o,p,along,1,x,8.86,.62,5.8,'KRISHNARAJENDRA MARKET','ಶ್ರೀ ಕೃಷ್ಣರಾಜೇಂದ್ರ ಮಾರುಕಟ್ಟೆ',0x336054);
 o.shells++;
}
type pSign=1|-1;
function inside(p:P,ring:P[]){
 let yes=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const a=ring[i],b=ring[j];
  if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;
 }
 return yes;
}
function physicalInside(p:P,ring:P[],r:number){return [[0,0],[-r,0],[r,0],[0,-r],[0,r]].every(([x,z])=>inside([p[0]+x,p[1]+z],ring));}

function platformRoof(o:Batch,w:Draw,f:Footprint,clear:Clear,shade:number,tone:number){
 const p=f.ring, y=f.id===1031303742?4.05:4.65;
 w.slab(p,y+.13,tone);w.slab(p,y-.24,shade);
 for(let i=0;i<p.length;i++){
  const a=p[i],b=p[(i+1)%p.length];
  if(Math.hypot(b[0]-a[0],b[1]-a[1])<.14)continue;
  w.quad([a[0],y-.24,a[1]],[b[0],y-.24,b[1]],[b[0],y+.13,b[1]],[a[0],y+.13,a[1]],color.edge);
 }
 const min=(axis:number)=>Math.min(...p.map(a=>a[axis])),max=(axis:number)=>Math.max(...p.map(a=>a[axis]));
 const axis=max(0)-min(0)>max(1)-min(1)?0:1, cross=1-axis;
 // Each stripe finds an interior point on the *actual* roof footprint.
 // Omit posts where the corresponding street tile hasn't loaded or a lane
 // is mapped, rather than moving a post into the bus circulation space.
 for(let d=min(axis)+3.0;d<max(axis)-1.8;d+=7.1){
  let best:P|undefined,radius=0;
  for(let k=min(cross)+.8;k<max(cross)-.5;k+=1.05){
   const q=(axis?[k,d]:[d,k]) as P;
   if(!physicalInside(q,p,.58)||!clear(...q))continue;
   let r=1;
   while(r<3.4&&physicalInside(q,p,r))r+=.45;
   if(r>radius){best=q;radius=r;}
  }
  if(!best)continue;
  const [x,z]=best; const q:Local=(u,v,t=0)=>[x+u,v,z+t];
  w.box(q,-.18,.18,0,y-.22,-.18,.18,color.steel);
  w.box(q,-.28,.28,0,.32,-.28,.28,color.shade);
  w.box(q,-.55,.55,y-.53,y-.24,-.37,.37,shade);
  o.posts++;
 }
 o.roofs++;
}
function canopy(o:Batch,w:Draw,clear:Clear,a:P,b:P,h:number,depth:number,paint:number,face:pSign=1){
 const {p,len,along}=w.frame(a,b,face);
 for(let s=0;s<8;s++){
  const lo=depth*s/8,hi=depth*(s+1)/8, rise=(v:number)=>h+.46*Math.sin(v/depth*Math.PI);
  w.quad(p(0,rise(lo),lo),p(len,rise(lo),lo),p(len,rise(hi),hi),p(0,rise(hi),hi),paint);
  w.quad(p(0,rise(hi)-.16,hi),p(len,rise(hi)-.16,hi),p(len,rise(lo)-.16,lo),p(0,rise(lo)-.16,lo),color.steel);
 }
 w.box(p,0,len,h-.26,h+.04,depth-.15,depth+.04,paint);
 for(let x=2.3;x<len-1;x+=7.9){
  const q=p(x,0,depth-.3);
  if(clear(q[0],q[2])){
   w.box(p,x-.14,x+.14,0,h-.19,depth-.49,depth-.16,color.steel);
   w.box(p,x-.27,x+.27,.04,.4,depth-.61,depth-.07,color.shade);
   o.posts++;
  }
 }
 o.roofs++;
 return {p,len,along};
}
function railStation(o:Batch,w:Draw,clear:Clear){
 const f=majestic.rail;
 shellEdges(w,f.ring,f.height,0xc5bbae,0x908a81,4.0);
 const {p,len,along}=canopy(o,w,clear,[-2705.25,-715.2],[-2699.7,-748.3],5.55,8.7,0x9eacaa);
 for(const y of [5.83,9.1,11.7])w.box(p,0,len,y,y+.43,-.27,.40,y===9.1?0x995042:0xaba69a);
 w.box(p,2,len-2,10.67,12.0,-.14,.42,0xa74d46);
 sign(o,p,along,1,len/2,11.35,.53,len-5,'KSR BENGALURU CITY RAILWAY STATION','ಕ್ರಾಂತಿವೀರ ಸಂಗೊಳ್ಳಿ ರಾಯಣ್ಣ ರೈಲ್ವೆ ನಿಲ್ದಾಣ',0x735449);
 for(let n=0;n<7;n++){
  const x=2.3+n*(len-4.7)/7;
  w.front(p,x,3.14,6.58,1.8,.10,color.glass);
  w.box(p,x+1.54,x+1.63,6.63,8.36,.11,.17,color.trim);
 }
 o.shells++;
}
function jamiaModel(o:Batch,w:Draw){
 const shell=market.mosque;
 // Taller white arcade mass sits inside the mapped footprint on SJP Road.
 // These bands are not new collision surfaces or interior geometry.
 const {p,len}=w.frame([-1757.1,816.3],[-1715.8,827.7],-1);
 const white=0xdfdbce, inset=0x74807b;
 w.box(p,0,len,0,14.5,-11.8,.015,0xcac6ba);
 for(const y of [.22,3.6,6.4,9.5,12.5,14.55]){
  w.box(p,-.2,len+.2,y,y+.24,-.16,.38,white);
 }
 for(let i=0;i<8;i++){
  const x=1+i*(len-2)/8;
  for(const y of [1,4.20,7.15,10.08]){
   const a=x+.53,b=a+3.2;
   w.front(p,a,b-a,y,1.49,.045,inset);
   for(let j=0;j<8;j++){
    const d=j*Math.PI/8,e=(j+1)*Math.PI/8;
    w.tri(p((a+b)*.5,y+1.47,.05),p((a+b)*.5+1.6*Math.cos(d),y+1.47+.80*Math.sin(d),.05),
     p((a+b)*.5+1.6*Math.cos(e),y+1.47+.80*Math.sin(e),.05),inset);
   }
   w.front(p,(a+b)*.5,.075,y,1.6,.065,white);
  }
  w.box(p,x,x+.29,.45,13.5,.015,.26,white);
 }
 for(const [u,d,h] of [[1.9,-2,23.2],[len-2.1,-2,23.2],[7.1,-10.2,20.8],[len-7.3,-10.2,20.8]]){
  const base=p(u,0,d);
  if(!inside([base[0],base[2]],shell.ring))continue;
  const ring=(y:number,r:number)=>Array.from({length:10},(_,i)=>{
   const a=i*Math.PI/5;return p(u+Math.cos(a)*r,y,d+Math.sin(a)*r);
  });
  const rows=[ring(0,1.04),ring(10.8,.96),ring(16.55,.89),ring(16.71,1.33),ring(17.08,1.31),
    ring(17.31,.77),ring(h-2.9,.69),ring(h-2.65,.96),ring(h-2.4,.71),ring(h-1.03,.55),ring(h-.44,.34),ring(h,.041)];
  for(let i=1;i<rows.length;i++)for(let k=0;k<10;k++){
   const j=(k+1)%10;w.quad(rows[i-1][k],rows[i-1][j],rows[i][j],rows[i][k],i%3===0?0xcfcec2:white);
  }
 }
 o.shells++;
}
function terminalWalls(o:Batch,w:Draw){
 shellEdges(w,majestic.hall.ring,majestic.hall.height,0xc8b79e,0xa7aba6,5.0);
 for(const f of majestic.intercity.slice(1))shellEdges(w,f.ring,f.height,0xc2b4a7,0xa59a8a,4.1);
 const {p,len,along}=w.frame([-2502.6,-630.8],[-2416.3,-620.8],-1);
 sign(o,p,along,-1,len*.53,6.1,.29,19,'KSRTC • TERMINALS 2 / 2A','ಕೆಎಸ್‌ಆರ್‌ಟಿಸಿ ಬಸ್ ನಿಲ್ದಾಣ',0x72433a);
 const own=w.frame([-2433.05,-682.7],[-2373.27,-673.01],1);
 sign(o,own.p,own.along,1,own.len*.44,4.1,.54,15.5,'KEMPEGOWDA BUS STATION','ಕೆಂಪೇಗೌಡ ಬಸ್ ನಿಲ್ದಾಣ',0x35647e);
 o.shells+=majestic.intercity.length;
}

/** Visual layers only, built once for an owning 600m street tile. */
export function civicExteriorTile(tile:string,clear:Clear=()=>false){
 const o=blank();if(!nearTiles.has(tile))return o;
 const w=writer(o);
 if(tile==='-4_1'){
  w.slab(market.site,.016,0x8c7b69);
  marketHall(o,w);heritage(o,w);jamiaModel(o,w);
  w.slab(market.terminus,.021,0x747573);
  const [x,z]=market.stand;
  const {p,along,len}=canopy(o,w,clear,[x-8,z-3.65],[x+9,z+4.0],3.85,2.3,0x738885,-1);
  sign(o,p,along,-1,len*.5,3.47,2.34,9.2,'KR MARKET • BMTC','ಕೃಷ್ಣರಾಜೇಂದ್ರ ಮಾರುಕಟ್ಟೆ',0x3b6276);
 }
 if(tile==='-4_2'){
  w.slab(market.ttmc,.018,0x7e7a74);
  for(const f of market.ttmcRoofs)platformRoof(o,w,f,clear,0x716e63,0xbcc0b1);
  shellEdges(w,market.parking.ring,market.parking.height,0xc5bcab,0xa9a691,5.8);
  const {p,along}=w.frame([-1930.31,1365.99],[-1857.94,1377.62],1);
  sign(o,p,along,1,31,5.3,.40,17,'KALASIPALYA BMTC TERMINAL','ಕಲಾಸಿಪಾಳ್ಯ ಬಸ್ ನಿಲ್ದಾಣ',0x466754);
  o.shells++;
 }
 if(tile==='-5_-2'){
  w.slab(majestic.site,.014,0x7c7d75);
  for(const f of majestic.roofs)platformRoof(o,w,f,clear,0x706f66,0xc6c3b1);
  railStation(o,w,clear);
 }
 if(tile==='-4_-2'){
  platformRoof(o,w,majestic.intercity[0],clear,0x7d7d77,0xacaeb0);
  terminalWalls(o,w);
  for(const row of majestic.ksrtc)w.slab(row.ring,.015,0x8d857c);
 }
 return o;
}

export function addCivicExteriorSigns(group:T.Group,signs:readonly Sign[]){
 if(typeof document==='undefined')return;
 for(const s of signs){
  const c=document.createElement('canvas');c.width=640;c.height=156;
  const a=c.getContext('2d');if(!a)continue;
  a.fillStyle='#'+s.color.toString(16).padStart(6,'0');a.fillRect(0,0,640,156);
  a.strokeStyle='#dcd3b0';a.lineWidth=5;a.strokeRect(8,8,624,140);
  a.fillStyle=s.ink??'#fff3d6';a.textAlign='center';a.textBaseline='middle';
  if(s.hi){
   a.font='700 36px "Noto Sans Kannada",sans-serif';a.fillText(s.kn,320,34,594);
   a.font='700 32px sans-serif';a.fillText(s.hi,320,75,592);
   a.font='800 33px sans-serif';a.fillText(s.name,320,118,592);
  }else{
   a.font='600 43px "Noto Sans Kannada",sans-serif';a.fillText(s.kn,320,49,594);
   a.font='600 38px sans-serif';a.fillText(s.name,320,106,592);
  }
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  const material=new T.MeshBasicMaterial({map,side:T.FrontSide});material.addEventListener('dispose',()=>map.dispose());
  const mesh=new T.Mesh(new T.PlaneGeometry(s.width,Math.min(1.72,s.width*.217)),material);
  mesh.position.set(...s.center);mesh.rotation.y=Math.atan2(-s.along[1]*s.face,s.along[0]*s.face);
  group.add(mesh);
 }
}
