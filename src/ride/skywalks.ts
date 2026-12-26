import * as T from 'three';
import raw from './skywalks.json';
import {bellaryRoadSkywalkVisual} from './sadashivanagar-visual-evidence';

type Pt = [number, number];
type Cover = 'open'|'roof'|'triangular'|'lattice';
type Stair = { id:number; points:Pt[]; escalator:boolean; covered:boolean };
export type Skywalk = {
 id:number; label?:string; reference?:string; cover:Cover; points:Pt[]; deck:number; width:number;
 endSupports:[boolean,boolean]; supports:Pt[]; stairs:Stair[]; crossings:number[];
};
export const citySkywalks = raw.skywalks as unknown as Skywalk[];
const X = new T.Vector3(1,0,0);
const mid = (a:Pt,b:Pt):Pt => [(a[0]+b[0])/2,(a[1]+b[1])/2];
const distance = (a:Pt,b:Pt) => Math.hypot(b[0]-a[0],b[1]-a[1]);
const length = (p:Pt[]) => p.reduce((n,a,i)=>i?n+distance(p[i-1],a):0,0);
const interpolate = (a:Pt,b:Pt,t:number):Pt=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];

const finish = {
  deck:0x6b706b, concrete:0x9b9384, lower:0x444e4c, steel:0x576663,
  trim:0xb2b4a7, roof:0x556b64, glazed:0x456764, accent:0x687a6f, lamp:0xd8cfb4,
};
type Box = { at:T.Vector3; rotate:T.Quaternion; size:T.Vector3; color:number };
const defaultQ = new T.Quaternion();
function build(group:T.Group, bridge:Skywalk, heightAt:(x:number,z:number)=>number,
 box:T.BoxGeometry, solid:T.MeshStandardMaterial){
 const items:Box[]=[];
 const deck=Math.max(...bridge.points.map(p=>heightAt(...p)))+bridge.deck;
 function piece(x:number,y:number,z:number,L:number,H:number,W:number,color:number,q=defaultQ){
  if(Math.min(L,H,W)<.001) return;
  items.push({at:new T.Vector3(x,y,z),rotate:q,size:new T.Vector3(L,H,W),color});
 }
 function beam(a:Pt,ay:number,b:Pt,by:number,w:number,h:number,color:number,overlap=0){
  const v=new T.Vector3(b[0]-a[0],by-ay,b[1]-a[1]),L=v.length(),[x,z]=mid(a,b);
  if(L<.02)return;
  piece(x,(ay+by)/2,z,L+overlap,h,w,color,new T.Quaternion().setFromUnitVectors(X,v.normalize()));
 }
 const cover=bridge.cover, roof=cover!=='open';
 const barrel=bridge.id===bellaryRoadSkywalkVisual.way&&cover==='open';
 const lattice=cover==='lattice', triangular=cover==='triangular';
 const truss=lattice?0xd0aa35:triangular?0xaf9a8c:finish.steel;
 const w=bridge.width;
 for(let i=1;i<bridge.points.length;i++){
  const a=bridge.points[i-1],b=bridge.points[i],L=distance(a,b);
  if(L<.08)continue;
  const n:Pt=[(b[1]-a[1])/L,(a[0]-b[0])/L];
  const edge=(p:Pt,d:number):Pt=>[p[0]+n[0]*d,p[1]+n[1]*d];
  const inboard=w/2-.13;
  beam(a,deck-.20,b,deck-.20,w,.40,finish.deck,.15);
  for(const side of [-1,1]){
   const A=edge(a,inboard*side),B=edge(b,inboard*side);
   beam(A,deck-.42,B,deck-.42,.18,.43,finish.lower,.12);
   beam(A,deck+.45,B,deck+.45,.12,.08,finish.trim,.08);
   beam(A,deck+1.08,B,deck+1.08,.11,.09,finish.trim,.08);
   const bays=Math.ceil(L/3.6);
   for(let j=0;j<bays;j++){
    const u=interpolate(A,B,j/bays),v=interpolate(A,B,(j+1)/bays),[x,z]=u;
    piece(x,deck+(roof&&!lattice&&!triangular?1.28:.55),z,.11,roof&&!lattice&&!triangular?2.56:1.1,.11,finish.steel);
    if(triangular){
     const m=interpolate(u,v,.50);
     beam(u,deck+2.56,m,deck+.19,.16,.18,truss,.06);
     beam(m,deck+.19,v,deck+2.56,.16,.18,truss,.06);
     beam(u,deck+2.62,v,deck+2.62,.19,.36,truss,.09);
    }else if(lattice){
     const m=interpolate(u,v,.5), C=interpolate(a,b,(j+.5)/bays), R=edge(C,.46*side);
     const high=edge(C,(w/2+.22)*side);
     beam(u,deck+.10,high,deck+1.40,.11,.14,truss);
     beam(v,deck+.10,high,deck+1.40,.11,.14,truss);
     beam(high,deck+1.40,R,deck+2.53,.115,.14,truss);
     beam(m,deck+.16,high,deck+1.40,.081,.081,truss);
    }else{
     beam(u,deck+.13,v,deck+1.04,.071,.071,finish.steel);
    }
    for(const t of [.25,.5,.75]){
     const q=interpolate(u,v,t);piece(q[0],deck+.57,q[1],.035,1,.035,finish.steel);
    }
   }
   const [x,z]=B;piece(x,deck+(roof?1.28:.55),z,.11,roof?2.56:1.1,.11,finish.steel);
  }
  // September 2026 photos confirm a cream curved canopy with exposed ribs
  // over this particular mapped Bellary Road pedestrian span. Retain the
  // open catalog profile, handrails, original deck, and screened supports.
  if(barrel){
   const profile=bellaryRoadSkywalkVisual,segments=12,ribBays=Math.max(1,Math.ceil(L/2.6));
   const arch=(k:number)=>{const angle=Math.PI*k/segments;return {d:(w/2+.12)*Math.cos(angle),y:deck+1.48+1.22*Math.sin(angle)};};
   const along=new T.Vector3((b[0]-a[0])/L,0,(b[1]-a[1])/L);
   for(let k=0;k<segments;k++){
    const u=arch(k),v=arch(k+1),d=(u.d+v.d)/2,y=(u.y+v.y)/2;
    const across=new T.Vector3(n[0]*(v.d-u.d),v.y-u.y,n[1]*(v.d-u.d));
    const span=across.length();across.normalize();
    const vertical=across.clone().cross(along).normalize();
    const rotation=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(along,vertical,across));
    const center=edge(mid(a,b),d);
    piece(center[0],y,center[1],L+.06,.055,span+.035,profile.cream,rotation);
    for(let j=0;j<=ribBays;j++){
     const p=interpolate(a,b,j/ribBays);
     beam(edge(p,u.d),u.y+.035,edge(p,v.d),v.y+.035,.078,.09,profile.ribs,.025);
    }
   }
   for(let j=0;j<=ribBays;j++)for(const side of [-1,1]){
    const p=interpolate(a,b,j/ribBays);
    // Curved roof starts above the railing; these short members never descend
    // below the existing pedestrian deck or occupy vehicle clearance.
    beam(edge(p,inboard*side),deck+1.05,edge(p,(w/2+.12)*side),deck+1.48,.09,.09,profile.ribs,.02);
   }
  }
  if(roof){
   const r=triangular?2.62:2.56;
   beam(a,deck+r,b,deck+r,lattice?1.16:w+.40,.14,lattice?truss:finish.roof,.18);
   const bands=Math.ceil(L/3.6);
   for(let j=1;j<=bands;j++){
    const m=interpolate(a,b,j/bands);
    if(!lattice)beam(edge(m,-w/2-.18),deck+r+.09,edge(m,w/2+.18),deck+r+.09,.085,.07,finish.trim);
    if(j%2===1)beam(edge(m,-.26),deck+r-.13,edge(m,.26),deck+r-.13,.13,.08,finish.lamp);
   }
  }
 }
 // Join intersecting deck prisms at genuine mapped bends.
 for(let i=1;i<bridge.points.length-1;i++){
  const a=bridge.points[i-1],p=bridge.points[i],b=bridge.points[i+1],D=distance(a,p),L=distance(p,b);
  if(Math.min(D,L)<1.4)continue;
  const u=new T.Vector3((p[0]-a[0])/D,0,(p[1]-a[1])/D),v=new T.Vector3((b[0]-p[0])/L,0,(b[1]-p[1])/L);
  if(u.dot(v)<.87&&u.clone().add(v).lengthSq()>.01)
   piece(p[0],deck-.21,p[1],w*.92,.39,w*.94,finish.deck,new T.Quaternion().setFromUnitVectors(X,u.add(v).normalize()));
 }
 // Only mapped bridge terminals explicitly screened against the clearance
 // envelope get posts; never invent a support in the middle of a road.
 const ends=bridge.points.filter((_,i)=>i===0?bridge.endSupports[0]:i===bridge.points.length-1&&bridge.endSupports[1]);
 for(const p of [...ends,...bridge.supports]){
  const y=heightAt(...p),h=deck-y-.38; if(h<=1)continue;
  piece(p[0],y+.15,p[1],1.28,.30,1.28,finish.concrete);
  piece(p[0],y+h/2,p[1],.68,h,.68,finish.concrete);
  // Align the cap to the nearest bridge segment, including a midspan bend.
  const adjacent=bridge.points.reduce<{distance:number;a?:Pt;b?:Pt}>((best,b,i)=>{
   if(!i)return best;
   const a=bridge.points[i-1],delta=distance(a,b);
   if(delta<.04)return best;
   const f=T.MathUtils.clamp(((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/(delta*delta),0,1);
   const d=distance(p,interpolate(a,b,f));
   return d<best.distance?{distance:d,a,b}:best;
  },{distance:Infinity});
  if(adjacent.a&&adjacent.b){
   const {a,b}=adjacent,L=distance(a,b),dx=(b[1]-a[1])/L,dz=(a[0]-b[0])/L;
   beam([p[0]-dx*w*.42,p[1]-dz*w*.42],deck-.52,[p[0]+dx*w*.42,p[1]+dz*w*.42],deck-.52,.70,.48,finish.concrete);
  }
 }
 for(const stair of bridge.stairs){
  const points=stair.points, run=length(points),start=heightAt(...points.at(-1)!)+.13;
  if(run<2||deck-start<.10)continue;
  const stairW=stair.escalator?1.27:1.48;
  let walked=0;
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],L=distance(a,b);
   if(L<.07)continue;
   const at=(t:number)=>T.MathUtils.lerp(deck,start,(walked+t*L)/run);
   const sections=Math.min(42,Math.max(2,Math.ceil(L/.42)));
   beam(a,at(0)-.22,b,at(1)-.22,stairW,.27,stair.escalator?finish.lower:finish.concrete);
   const n:Pt=[(b[1]-a[1])/L,(a[0]-b[0])/L];
   const side=(p:Pt,k:number):Pt=>[p[0]+n[0]*k,p[1]+n[1]*k];
   for(const dir of [-1,1]){
    const A=side(a,dir*stairW*.46),B=side(b,dir*stairW*.46);
    beam(A,at(0)+.87,B,at(1)+.87,.10,.095,finish.trim);
    for(let step=0;step<=sections;step+=5){
     const t=step/sections,[x,z]=interpolate(A,B,t);
     piece(x,at(t)+.43,z,.064,.86,.064,finish.steel);
    }
   }
   for(let j=0;j<sections;j++)
    beam(interpolate(a,b,j/sections),at(j/sections)-.085,interpolate(a,b,(j+1)/sections),at(j/sections)-.085,
         stairW,.17,stair.escalator?finish.steel:finish.deck,.042);
   if(stair.covered){
    beam(a,at(0)+2.35,b,at(1)+2.35,stairW+.32,.105,finish.roof,.08);
    for(const p of [a,b])for(const dir of [-1,1]){
     const [x,z]=side(p,dir*stairW*.46);
     piece(x,at(p===a?0:1)+1.17,z,.10,2.35,.10,finish.steel);
    }
   }
   if(barrel&&stair.id===bellaryRoadSkywalkVisual.roofedStair&&!stair.covered){
    // The eastern stair's sloped brown-red roof enclosure is visible from
    // the southern approach. Do not infer roofing on the opposite stair.
    beam(a,at(0)+2.28,b,at(1)+2.28,stairW+.28,.11,bellaryRoadSkywalkVisual.fascia,.04);
    for(const dir of [-1,1]){
     const A=side(a,dir*(stairW/2+.06)),B=side(b,dir*(stairW/2+.06));
     beam(A,at(0)+2.14,B,at(1)+2.14,.08,.16,bellaryRoadSkywalkVisual.ribs,.04);
     for(const t of [0,.5,1]){const p=interpolate(A,B,t);piece(p[0],at(t)+1.56,p[1],.085,1.12,.085,bellaryRoadSkywalkVisual.ribs);}
    }
   }
   walked+=L;
  }
 }
 const m=new T.InstancedMesh(box,solid,items.length);
 const matrix=new T.Matrix4();
 items.forEach((item,i)=>{
  matrix.compose(item.at,item.rotate,item.size);
  m.setMatrixAt(i,matrix);
  m.setColorAt(i,new T.Color(item.color));
 });
 m.computeBoundingSphere();
 m.name=bridge.label??`OSM pedestrian bridge ${bridge.id}`;
 m.userData={way:bridge.id,cover:bridge.cover,reference:barrel?bellaryRoadSkywalkVisual.reference:bridge.reference,...(barrel?{visualProfile:bellaryRoadSkywalkVisual.profile}:{})};
 group.add(m);
 return m;
}
export function createSkywalkScenery(heightAt:(x:number,z:number)=>number, source:Skywalk[]=citySkywalks){
 const group=new T.Group(),box=new T.BoxGeometry(1,1,1);
 const material=new T.MeshStandardMaterial({color:0xffffff,roughness:.78,metalness:.14});
 group.name='Source-mapped pedestrian skywalks (render only)';
 const cache=new Map<number,T.InstancedMesh>();
 const indexed=source.map(b=>({b,at:mid(b.points[0],b.points.at(-1)!),extent:length(b.points)*.5}));
 function update(x:number,z:number,range=640){
  const nearby=indexed.map(a=>({b:a.b,d:Math.max(0,Math.hypot(x-a.at[0],z-a.at[1])-a.extent)}))
   .filter(a=>a.d<=Math.min(820,range)+125).sort((a,b)=>a.d-b.d).slice(0,20);
  const visible=new Set(nearby.map(a=>a.b.id));
  for(const [id,m] of cache)if(!visible.has(id)){m.removeFromParent();m.dispose();cache.delete(id);}
  for(const {b} of nearby)if(!cache.has(b.id))cache.set(b.id,build(group,b,heightAt,box,material));
  return cache.size;
 }
 return {group,update,hasBellaryRoadCanopy(){return cache.get(bellaryRoadSkywalkVisual.way)?.userData.visualProfile===bellaryRoadSkywalkVisual.profile;},dispose(){for(const m of cache.values()){m.removeFromParent();m.dispose();}cache.clear();box.dispose();material.dispose();group.removeFromParent();}};
}
