import * as T from 'three';
import data from './metro-stations.json';
import {metroStationVerticalEnvelope} from './metro-station-clearance';
import {stationArt} from './metro-station-art';

type V2=readonly [number,number];
type V3=[number,number,number];
type Bounds=readonly [number,number,number,number];
type Line='purple'|'green'|'yellow'|'pink';
type Mode='elevated'|'underground'|'at-grade';
type Track=readonly [node:number,way:number,level:number,point:V2];
type Body={line:Line;mode:Mode;center:V2;direction:V2;tracks:Track[];footprint:{id:number;ring:V2[];height:number|null}|null};
type Entrance={id:number;at:V2;ref:string;elevator:boolean};
type Row={id:number;name:string;kn:string;reference:string|null;bodies:Body[];entrances:Entrance[]};
type Sign={center:V3;dx:number;dz:number;width:number;side:number;name:string;kn:string;ref?:string;line:Line;paint?:number;kind:'hall'|'entrance'|'approach'};
type Batch={positions:number[];colors:number[];signs:Sign[];bodies:number;entrances:number;portals:number};
type Quad=(a:V3,b:V3,c:V3,d:V3,c0:number)=>void;
const rows=(data as unknown as {stations:Row[]}).stations;
const within=(p:V2,b:Bounds)=>p[0]>=b[0]&&p[0]<b[2]&&p[1]>=b[1]&&p[1]<b[3];
const color:Record<Line,number>={purple:0x9c53ad,green:0x29865c,yellow:0xd7aa36,pink:0xd45d9b};
const concrete=0xada99c, shadow=0x6d736e, galvanized=0x696d6e, glazing=0x456568, trim=0x789198;
const colorMemo=new Map<number,T.Color>();
const cg=(c:number)=>{let q=colorMemo.get(c);if(!q){q=new T.Color(c);colorMemo.set(c,q);}return q;};
function quad(o:Batch):Quad {
 return (a,b,c,d,s)=>{ const C=cg(s);o.positions.push(...a,...b,...c,...a,...c,...d);for(let i=0;i<6;i++)o.colors.push(C.r,C.g,C.b); };
}
function point(center:V2,d:V2,x:number,y:number,z:number):V3 {
 return [center[0]+x*d[0]-z*d[1],y,center[1]+x*d[1]+z*d[0]];
}
function box(q:Quad,center:V2,d:V2,a:number,b:number,l:number,r:number,y:number,h:number,c:number,s=c) {
 const p=(x:number,Y:number,z:number)=>point(center,d,x,Y,z);
 q(p(a,h,l),p(a,h,r),p(b,h,r),p(b,h,l),c);
 q(p(a,y,r),p(a,y,l),p(b,y,l),p(b,y,r),s);
 q(p(a,y,l),p(a,h,l),p(b,h,l),p(b,y,l),s);
 q(p(a,y,r),p(b,y,r),p(b,h,r),p(a,h,r),s);
 q(p(a,y,l),p(a,y,r),p(a,h,r),p(a,h,l),c);
 q(p(b,y,r),p(b,y,l),p(b,h,l),p(b,h,r),c);
}
const clear=(c:V2,d:V2,L:number,W:number,blocked:(x:number,z:number)=>boolean)=>{
 for(const x of [-L,0,L])for(const z of [-W,0,W]){
  const p=point(c,d,x,0,z);if(blocked(p[0],p[2]))return false;
 }return true;
};
function groundSign(o:Batch,c:V2,d:V2,name:Row,line:Line,ref:string,y=2.56,x=0,z=0,width=3.52) {
 o.signs.push({center:point(c,d,x,y,z),dx:d[0],dz:d[1],width,side:1,name:name.name,kn:name.kn,ref,line,paint:stationArt(name.id)?.sign,kind:'entrance'});
}
function drawEntrance(o:Batch,q:Quad,e:Entrance,row:Row,blocked:(x:number,z:number)=>boolean){
 const body=row.bodies[0], c=e.at,line=body.line,style=stationArt(row.id);
 const d0=body.direction;
 const publicSide=(c[0]-body.center[0])*-d0[1]+(c[1]-body.center[1])*d0[0];
 const d:V2=publicSide<0?[-d0[0],-d0[1]]:d0;
 const red=row.reference==='majestic',sand=row.reference==='jayadeva'||row.reference==='electronic-city';
 const siding=style?.skin??(red?0x943732:sand?0xa27e67:row.reference==='vidhana-soudha'?0x9f947d:0x74817c);
 const L=e.elevator?.96:row.reference==='majestic'?2.45:1.7,W=e.elevator?.8:row.reference==='majestic'?1.36:1.26;
 if(!clear(c,d,L+.12,W+.1,blocked)){
  // A mapped position is retained in the data but if the model's footprint
  // reaches a lane or water surface we do not draw a phantom street obstacle.
  return;
 }
 if(e.elevator){
  box(q,c,d,-L,L,-W,W,0,2.58,shadow);
  box(q,c,d,-L*.82,L*.82,W,W+.02,.22,2.26,glazing);
  box(q,c,d,-L-.12,L+.12,-W-.1,W+.1,2.58,2.78,siding);
  box(q,c,d,-.05,.05,W+.02,W+.05,.22,2.26,trim);
 }else{
  // Pavilion façade and public-side threshold only. No below-grade tunnel,
  // concourse or station interior is authored.
  box(q,c,d,-L,L,-W,W-.26,.012,.27,concrete,shadow);
  for(let i=0;i<3;i++){
   const front=W-i*.19;
   box(q,c,d,-L+.12,L-.12,front-.19,front,.012,(i+1)*.09,concrete,shadow);
  }
  for(const side of [-1,1]){
   const x=side*(L-.23);
   box(q,c,d,x-.04,x+.04,W-.31,W+.02,.84,.9,galvanized);
   for(const z of [W-.25,W-.02])box(q,c,d,x-.029,x+.029,z-.029,z+.029,.12,.85,galvanized);
  }
  box(q,c,d,-L,L,-W,-W+.18,.27,2.48,siding);
  box(q,c,d,-L,-L+.16,-W,W,.27,2.48,siding);
  box(q,c,d,L-.16,L,-W,W,.27,2.48,siding);
  box(q,c,d,-L+.16,L-.16,W-.02,W+.02,.27,2.16,style?.glass??glazing);
  if(style?.entrance==='split')box(q,c,d,-.11,.11,W-.035,W+.065,.27,2.29,style.edge);
  if(style?.entrance==='portal')for(const z of [-L+.13,L-.13]){
   box(q,c,d,z-.16,z+.16,W-.23,W+.04,.28,2.39,style.edge);
  }
  if(style?.entrance==='fold'){
   const p=(x:number,y:number,z:number)=>point(c,d,x,y,z);
   const a=2.62,b=2.83;
   q(p(-L,a,-W),p(-L,b,W+.12),p(L,b,W+.12),p(L,a,-W),style.edge);
   q(p(-L,b,W+.12),p(L,b,W+.12),p(L,b-.14,W+.12),p(-L,b-.14,W+.12),style.fascia);
   for(const u of [-1,1]){
    q(p(u*(L-.25)-.06,.27,W),p(u*(L-.25)+.06,.27,W),p(u*(L-.06)+.06,b-.13,W),p(u*(L-.06)-.06,b-.13,W),style.edge);
   }
  }
  box(q,c,d,-L-.1,L+.1,-W-.19,W+.18,2.32,2.57,siding);
  box(q,c,d,-L,L,W+.03,W+.055,2.17,2.27,style?.fascia??color[line]);
  if(row.reference==='indiranagar')for(const x of [-L,L]){
   box(q,c,d,x-.07,x+.07,W-.11,W+.03,.27,2.35,0xc79c3b);
  }
 }
 groundSign(o,c,d,row,line,e.ref,2.33,0,W+.085,L*1.7);
 o.entrances++;
}

function bodyWidths(body:Body){
 const across=body.tracks.map(t=>(t[3][0]-body.center[0])*-body.direction[1]+(t[3][1]-body.center[1])*body.direction[0]);
 return Math.max(6.2,Math.min(13,Math.max(...across.map(Math.abs),0)+4.3));
}
function buildStation(o:Batch,q:Quad,row:Row,body:Body,blocked:(x:number,z:number)=>boolean){
 const c=body.center,d=body.direction,style=stationArt(row.id);
 if(body.mode==='underground')return;
 const {bottom,deck,eave,platform,roofShape:shape,roofRise}=metroStationVerticalEnvelope(body.mode,body.tracks,row.id,row.reference);
 const roof=style?.roof??(row.reference==='electronic-city'?0x8c5645:body.line==='pink'?0xa47f86:row.reference==='mg-road'?0x7c8073:0x898b80);
 const plinth=style?.skin??(row.reference==='electronic-city'?0xb5856d:concrete);
 const strip=style?.fascia??color[body.line];
 const physical=body.footprint;
 const w=bodyWidths(body), L=body.mode==='at-grade'?58:66;
 const points=physical?.ring??[[-L,-w],[L,-w],[L,w],[-L,w]].map(([x,z])=>{const p=point(c,d,x,0,z);return [p[0],p[2]] as V2;});
 const across=(p:V2)=>(p[0]-c[0])*-d[1]+(p[1]-c[1])*d[0];
 const trackOffsets=body.tracks.map(t=>across(t[3]));
 const widths=points.map(p=>(p[0]-c[0])*-d[1]+(p[1]-c[1])*d[0]);
 const floor=(p:V2,y:number):V3=>[p[0],y,p[1]];
 if(body.mode==='at-grade'&&(points.some(p=>blocked(...p))||blocked(...c)))return;
 const geom=points.map(p=>new T.Vector2(p[0],p[1]));
 const triangles=T.ShapeUtils.triangulateShape(geom,[]);
 const cap=(height: (p:V2)=>number,col:number)=>{
  for(const [a,b,e] of triangles){
   const A=floor(points[a],height(points[a])),B=floor(points[b],height(points[b])),E=floor(points[e],height(points[e]));
   // Triangle degenerates the second half of the batch quad. Mesh uses
   // two-sided concrete in the existing city render pipeline.
   q(E,B,A,A,col);
  }
 };
 cap(()=>bottom,shadow);
 const left=Math.min(...widths),right=Math.max(...widths);
 const peak=(p:V2)=>{
  const u=Math.max(0,Math.min(1,(across(p)-left)/Math.max(.1,right-left)));
  return eave+.25+(shape==='barrel'?roofRise*Math.sqrt(Math.max(0,1-Math.pow(2*u-1,2))):shape==='slope'?roofRise*u:0);
 };
 if(shape==='barrel'){
  // Tessellate across the hall while clipping each band to its actual polygon
  // triangles. No rectangular barrel closing the OSM outline's indentations.
  const clip=(poly:V2[],axis:number,sign:number):V2[]=>{
   if(!poly.length)return [];
   const out:V2[]=[];
   for(let i=0;i<poly.length;i++){
    const a=poly[(i+poly.length-1)%poly.length],b=poly[i],pa=(across(a)-axis)*sign,pb=(across(b)-axis)*sign;
    if((pa>=0)!==(pb>=0)){
     const u=pa/(pa-pb);
     out.push([a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u]);
    }
    if(pb>=0)out.push(b);
   }
   return out;
  };
  for(const [a,b,e] of triangles)for(let band=0;band<10;band++){
   const lo=left+(right-left)*band/10,hi=left+(right-left)*(band+1)/10;
   const p=clip(clip([points[a],points[b],points[e]],lo,1),hi,-1);
   for(let i=2;i<p.length;i++){
    const A=floor(p[0],peak(p[0])),B=floor(p[i-1],peak(p[i-1])),C=floor(p[i],peak(p[i]));
    q(C,B,A,A,roof);
   }
  }
 }else cap(peak,roof);
 for(let i=0;i<points.length;i++){
  const a=points[i],b=points[(i+1)%points.length],n=Math.hypot(b[0]-a[0],b[1]-a[1]);if(n<.08)continue;
  const alongEdge=(u:number):V2=>[a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u];
  const edgeSide=across(a),delta=across(b)-edgeSide;
  const gaps:[number,number][]=[];
  // Project each directed stop onto the hall's track-aligned end plane.
  // Cut a visual train-clearance opening only when the mapped track corridor
  // actually meets this edge; longitudinal glazing is not cut indiscriminately.
  if(Math.abs(delta)/n>.38){
   for(const offset of trackOffsets){
    const p=(offset-1.92-edgeSide)/delta,v=(offset+1.92-edgeSide)/delta;
    const lo=Math.max(0,Math.min(p,v)),hi=Math.min(1,Math.max(p,v));
    if(hi-lo>.006)gaps.push([lo,hi]);
   }
  }
  gaps.sort((a,b)=>a[0]-b[0]);
  const open:[number,number][]=[];
  for(const [u,v] of gaps){
   const prev=open.at(-1);
   if(prev&&u-prev[1]<.32/n)prev[1]=Math.max(prev[1],v);
   else open.push([u,v]);
  }
  const wall=(u:number,v:number)=>{
   if(v-u<.0001)return;
   const A=alongEdge(u),B=alongEdge(v);
   q(floor(A,bottom),floor(B,bottom),floor(B,deck+.38),floor(A,deck+.38),plinth);
   q(floor(A,deck+.38),floor(B,deck+.38),floor(B,deck+2.81),floor(A,deck+2.81),style?.glass??glazing);
   q(floor(A,deck+2.81),floor(B,deck+2.81),floor(B,peak(B)),floor(A,peak(A)),plinth);
  };
  let from=0;
  for(const [u,v] of open){
   wall(from,u);from=v;
   const A=alongEdge(u),B=alongEdge(v),lintel=Math.min(peak(A),peak(B),platform+3.6);
   q(floor(A,lintel),floor(B,lintel),floor(B,peak(B)),floor(A,peak(A)),plinth);
   o.portals++;
  }
  wall(from,1);
  const ex=(b[0]-a[0])/n,ez=(b[1]-a[1])/n,sideMid:[number,number]=[(a[0]+b[0])/2,(a[1]+b[1])/2];
  const nx=ez,nz=-ex,sgn=((sideMid[0]-c[0])*nx+(sideMid[1]-c[1])*nz)>=0?1:-1;
  const offset=(s:number,h:number,z=.046):V3=>[a[0]+s*ex+nx*z*sgn,h,a[1]+s*ez+nz*z*sgn];
  let trimFrom=0;
  for(const [u,v] of [...open,[1,1]]){
   if(u>trimFrom)q(offset(trimFrom*n,deck+.38),offset(u*n,deck+.38),offset(u*n,deck+.59),offset(trimFrom*n,deck+.59),strip);
   trimFrom=v;
  }
  for(let m=2.4;m<n-.42;m+=style?.spacing??4.45){
   if(open.some(([u,v])=>m/n>=u&&m/n<=v))continue;
   const h=row.reference==='indiranagar'?.145:.19;
   q(offset(m-h,deck+.58),offset(m+h,deck+.58),offset(m+h,deck+2.81),offset(m-h,deck+2.81),style?.edge??trim);
  }
  if(!open.length&&n>32&&Math.abs(ex*d[0]+ez*d[1])>.86){
   const sx=n*.5;
   o.signs.push({center:offset(sx,deck+2.76,.105),dx:ex,dz:ez,width:Math.min(9.2,n*.33),side:-sgn,name:row.name,kn:row.kn,line:body.line,paint:style?.sign,kind:'hall'});
   if(style?.lowBoard&&bottom>6.6){
    // Recognizable CMH Road blue fascia mounted near the soffit. It stays
    // above street clearance; no invented support rises from the carriageway.
    const signWidth=Math.min(9.6,n*.37),signY=bottom+.29;
    const l=sx-signWidth*.58,r=sx+signWidth*.58;
    q(offset(l,signY-.68,.105),offset(r,signY-.68,.105),offset(r,signY+.68,.105),offset(l,signY+.68,.105),style.fascia);
    o.signs.push({center:offset(sx,signY,.14),dx:ex,dz:ez,width:signWidth,side:-sgn,name:row.name,kn:row.kn,line:body.line,paint:style.sign,kind:'approach'});
   }
  }
 }
 if(body.mode==='elevated')for(const s of [-1,1]){
  for(const x of [-.74,-.26,.26,.74].map(p=>p*L)){
   const a=point(c,d,x,0,s*(w-.8));const at:[number,number]=[a[0],a[2]];
   if(!clear(at,d,.87,.58,blocked))continue;
   box(q,at,d,-.87,.87,-.58,.58,0,.27,shadow);
   box(q,at,d,-.57,.57,-.46,.46,.27,bottom,plinth,row.reference==='indiranagar'?0xbaa054:shadow);
  }
 }
 o.bodies++;
}
export function metroStationTileGeometry(bounds:Bounds,blocked:(x:number,z:number)=>boolean=()=>false):Batch {
 const o:Batch={positions:[],colors:[],signs:[],bodies:0,entrances:0,portals:0};const q=quad(o);
 for(const row of rows){
  for(const b of row.bodies)if(within(b.center,bounds))buildStation(o,q,row,b,blocked);
  for(const e of row.entrances)if(within(e.at,bounds))drawEntrance(o,q,e,row,blocked);
 }
 return o;
}
export const metroStationBuildingIds = new Set(rows.flatMap(s=>s.bodies.flatMap(b=>b.mode==='elevated'&&b.footprint?[b.footprint.id]:[])));
export function addMetroStationSigns(group:T.Group,signs:Sign[]){
 if(typeof document==='undefined')return;
 for(const sign of signs){
  const cvs=document.createElement('canvas');cvs.width=768;cvs.height=190;
  const c=cvs.getContext('2d');if(!c)continue;
  c.fillStyle='#'+(sign.paint??0x182c35).toString(16).padStart(6,'0'); c.fillRect(0,0,768,190);
  c.fillStyle='#'+color[sign.line].toString(16).padStart(6,'0');c.fillRect(0,0,768,13);
  c.fillStyle='#f8f7e9'; c.textAlign='center';c.textBaseline='middle';
  c.font='600 48px "Noto Sans Kannada",sans-serif'; if(sign.kn)c.fillText(sign.kn,384,62,708);
  c.font='600 44px sans-serif'; c.fillText(sign.name+(sign.ref?'  •  '+sign.ref:''),384,sign.kn?133:103,708);
  const map=new T.CanvasTexture(cvs);map.colorSpace=T.SRGBColorSpace;
  const m=new T.MeshBasicMaterial({map,side:T.FrontSide});
  m.addEventListener('dispose',()=>map.dispose());
  const obj=new T.Mesh(new T.PlaneGeometry(sign.width,Math.min(1.46,sign.width*.246)),m);
  obj.position.set(...sign.center);
  obj.rotation.y=Math.atan2(-sign.dz*sign.side,sign.dx*sign.side);
  group.add(obj);
 }
}
