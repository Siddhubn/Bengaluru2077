import * as T from 'three';
import source from './golf-club-data.json';
import type {WorldPoint as P} from './world';
import type {RideTree} from './ride-canopy';

type V=[number,number,number];
type Kind='rough'|'fairway'|'stripe'|'tee'|'green'|'bunker'|'driving_range';
type Edge={id:number;kind:'wall'|'fence'|'hedge'|'net';points:P[]};
type Shell={id:number;ring:P[];height:number;center:P};
type Sign={center:V;along:P;face:1|-1;width:number};
type Tile={shells:Shell[];boards:{gate:number;points:[P,P]}[];areas:{id:number;kind:Kind;rings:P[][]}[];trees:RideTree[];edges:Edge[];flags:{id:number;at:P}[]};
export const golfClubTiles=source.tiles as unknown as Record<string,Tile>;
export const golfClubId=source.courseId;
const shells=new Set(Object.values(golfClubTiles).flatMap(t=>t.shells.map(s=>s.id)));
export const golfClubShell=(id:number)=>shells.has(id)?{wall:0xd8d3be,roof:0x8d8d7e}:null;
const shades:Record<Kind,number>={rough:0x506b35,fairway:0x699549,stripe:0x739e50,tee:0x78a658,green:0x87b35b,bunker:0xd8c7a1,driving_range:0x608e42};
const lift:Record<Kind,number>={rough:.008,fairway:.014,stripe:.018,tee:.023,green:.026,bunker:.024,driving_range:.012};
/** Tile-owned cosmetic geometry only. No access, physics, terrain or graph changes. */
export function golfClubScenery(id:string,height:(x:number,z:number)=>number,clear:(x:number,z:number)=>boolean){
 const t=golfClubTiles[id],ground:number[]=[],groundColors:number[]=[],positions:number[]=[],colors:number[]=[];
 const signs:Sign[]=[];
 const result={ground,groundColors,positions,colors,signs,trees:t?.trees??[],areas:0,flags:0,edges:0,shells:0,boards:0};
 if(!t)return result;
 const tones=new Map<number,T.Color>();
 function triangle(dst:number[],color:number[],a:V,b:V,c:V,k:number){
  let tone=tones.get(k);if(!tone){tone=new T.Color(k);tones.set(k,tone);}
  dst.push(...a,...b,...c);for(let i=0;i<3;i++)color.push(tone.r,tone.g,tone.b);
 }
 const tri=(a:V,b:V,c:V,k:number)=>triangle(positions,colors,a,b,c,k);
 const quad=(a:V,b:V,c:V,d:V,k:number)=>{tri(a,b,c,k);tri(a,c,d,k);};
 const at=([x,z]:P,y:number):V=>[x,height(x,z)+y,z];
 for(const a of t.areas){
  const paths=a.rings.map(r=>r.map(p=>new T.Vector2(...p))),pts=a.rings.flat();
  for(const [i,j,k] of T.ShapeUtils.triangulateShape(paths[0],paths.slice(1))){
   const A=at(pts[i],lift[a.kind]),B=at(pts[j],lift[a.kind]),C=at(pts[k],lift[a.kind]);
   const cross=(B[0]-A[0])*(C[2]-A[2])-(B[2]-A[2])*(C[0]-A[0]);
   triangle(ground,groundColors,A,cross>0?C:B,cross>0?B:C,shades[a.kind]);
  }
  result.areas++;
 }
 function frame(a:P,b:P,side=1){
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
  const p=(u:number,y:number,d:number=0)=>at([a[0]+dx*u-dz*d*side,a[1]+dz*u+dx*d*side],y);
  function panel(u:number,v:number,y:number,h:number,d:number,k:number){quad(p(u,y,d),p(v,y,d),p(v,h,d),p(u,h,d),k);}
  function box(u:number,v:number,y:number,h:number,d:number,e:number,k:number){
   if(v<=u||h<=y||e<=d)return;
   panel(u,v,y,h,e,k);panel(v,u,y,h,d,k);
   quad(p(u,h,d),p(u,h,e),p(v,h,e),p(v,h,d),k);
   quad(p(u,y,d),p(u,y,e),p(v,y,e),p(v,y,d),k);
   quad(p(u,y,d),p(u,h,d),p(u,h,e),p(u,y,e),k);
   quad(p(v,y,d),p(v,y,e),p(v,h,e),p(v,h,d),k);
  }
  return{p,box,panel,len,along:[dx,dz] as P};
 }
 // Photo-informed green-painted mesh safety fencing and stone/cream bases.
 // Every segment follows a clipped source alignment, with road clearance
 // checked again at runtime. Panels are deliberately light enough for mobile.
 for(const edge of t.edges){
  for(let j=1;j<edge.points.length;j++){
   const a=edge.points[j-1],b=edge.points[j],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(len<.12)continue;
   const count=Math.ceil(len/4.5),lerp=(f:number):P=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
   for(let i=0;i<count;i++){
    const A=lerp(i/count),B=lerp((i+1)/count),g=frame(A,B),L=g.len;
    if(![0,L*.5,L].every(u=>[-.23,0,.23].every(d=>{const p=g.p(u,0,d);return clear(p[0],p[2]);})))continue;
    if(edge.kind==='wall'){
     g.box(0,L,.015,1.28,-.18,.18,0xa79e83);
     g.box(0,L,1.28,1.37,-.22,.22,0xd4cab2);
     g.box(0,.18,.015,1.43,-.23,.23,0xa2977c);
    }else if(edge.kind==='hedge'){
     g.box(0,L,.06,1.03,-.22,.22,0x4e6c39);
     g.box(0,L,1.03,1.15,-.18,.18,0x5c7943);
    }else{
     const H=edge.kind==='net'?7.2:2.3;
     g.box(0,L,.015,.25,-.14,.14,0x9a9884);
     g.box(0,.10,.25,H,-.055,.055,0x4b5c48);
     g.box(0,L,H-.04,H,-.025,.025,0x475c45);
     // Thin crossing strands rather than an opaque wall.
     const spacing=edge.kind==='net'?.68:.28;
     for(let u=spacing;u<L;u+=spacing)g.panel(u,u+.025,.25,H,0,0x526447);
     for(let y=.75;y<H;y+=spacing)g.panel(0,L,y,y+.026,0,0x526447);
    }
    result.edges++;
   }
  }
 }
 // These are actual, unnamed on-course building footprints. Keep their
 // original volumes and shader windows; add terrace-like bands and modest
 // exterior trim inspired by the club's cream-and-terracotta veranda.
 for(const shell of t.shells){
  const ring=shell.ring;
  const orient=ring.reduce((v,a,i)=>{const b=ring[(i+1)%ring.length];return v+a[0]*b[1]-b[0]*a[1];},0);
  const side=orient>0?-1:1;
  for(let i=0;i<ring.length;i++){
   const a=ring[i],b=ring[(i+1)%ring.length];if(Math.hypot(b[0]-a[0],b[1]-a[1])<2.4)continue;
   const g=frame(a,b,side),L=g.len;
   if(L<2.4||![.16,L*.5,L-.16].every(u=>{const p=g.p(u,0,.22);return clear(p[0],p[2]);}))continue;
   const h=shell.height;
   for(const y of [0.30,h*.46,h*.72,h-.24])g.box(.05,L-.05,y,y+.14,.035,.18,0xe7e0cb);
   g.box(.04,L-.04,h-.18,h-.04,.04,.24,0xa68b6a);
   for(let u=.25;u<L-.25;u+=3.8)g.panel(u,u+.16,.4,h-.35,.09,0xb9b099);
   if(L>5){
    const w=Math.min(L-.8,5.4),a=(L-w)/2,b=a+w,y=h*.46;
    g.box(a,b,y-.11,y+.05,.04,.24,0x977455);
    g.panel(a,b,y+.75,y+.80,.25,0x4c5550);
    for(let u=a+.13;u<b;u+=.38)g.panel(u,u+.035,y+.05,y+.75,.25,0x4c5550);
   }
  }
  result.shells++;
 }
 for(const board of t.boards){
  const [a,b]=board.points,g=frame(a,b),L=g.len;
  if(L<1||![0,L/2,L].every(u=>{const p=g.p(u,0);return clear(p[0],p[2]);}))continue;
  g.box(.06,.14,.03,1.64,-.06,.06,0x6d685b);
  g.box(L-.14,L-.06,.03,1.64,-.06,.06,0x6d685b);
  g.box(0,L,1.06,1.64,-.065,.065,0xe8e2d7);
  for(const f of [-1,1] as const)signs.push({center:g.p(L*.5,1.35,f*.071),along:g.along,face:f,width:L-.04});
  result.boards++;
 }
 // A flag marks the mapped green, never a new playable golf object.
 for(const f of t.flags){
  const [x,z]=f.at;if(!clear(x,z))continue;
  const g=frame([x,z],[x+.92,z+.12]);
  g.box(0,.035,.025,1.97,-.018,.018,0xeee7d5);
  g.box(0,.035,.8,1.12,-.019,.019,0x5d5d54);
  quad(g.p(.035,1.96),g.p(.73,1.82),g.p(.73,1.49),g.p(.035,1.63),0xc84434);
  quad(g.p(.035,1.96,.005),g.p(.035,1.63,.005),g.p(.73,1.49,.005),g.p(.73,1.82,.005),0xc84434);
  result.flags++;
 }
 return result;
}

export function addGolfClubSigns(group:T.Group,signs:readonly Sign[]){
 if(typeof document==='undefined')return;
 for(const s of signs){
  const c=document.createElement('canvas');c.width=768;c.height=170;
  const ctx=c.getContext('2d');if(!ctx)continue;
  ctx.fillStyle='#eee8dc';ctx.fillRect(0,0,c.width,c.height);
  ctx.strokeStyle='#9a4236';ctx.lineWidth=8;ctx.strokeRect(9,9,750,152);
  ctx.fillStyle='#a43c30';ctx.font='bold 51px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText('BANGALORE GOLF CLUB',384,85,715);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  const mat=new T.MeshBasicMaterial({map,side:T.FrontSide});mat.addEventListener('dispose',()=>map.dispose());
  const plaque=new T.Mesh(new T.PlaneGeometry(s.width,.56),mat);
  plaque.position.set(...s.center);plaque.rotation.y=Math.atan2(-s.along[1]*s.face,s.along[0]*s.face);group.add(plaque);
 }
}
