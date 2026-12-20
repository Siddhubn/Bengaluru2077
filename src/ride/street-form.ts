import type {RideRoad,WorldPoint as P} from './world';
import {distanceToEdge} from './road-detail';

type Quad=[P,P,P,P];
type Junction={ring:Quad;roads:number[]};
type Median={ring:Quad;roads:[number,number]};
type Leg={a:P;b:P;from:number;to:number;road:RideRoad;n:number;u:P;key:string};
const arterial=/^(primary|secondary|tertiary|trunk|motorway)$/;
const cell=(n:number)=>Math.floor(n/36);
const delta=(a:P,b:P):P=>[b[0]-a[0],b[1]-a[1]];
const dot=(a:P,b:P)=>a[0]*b[0]+a[1]*b[1];
const cross=(a:P,b:P)=>a[0]*b[1]-a[1]*b[0];
const along=(a:P,b:P,t:number):P=>[a[0]+b[0]*t,a[1]+b[1]*t];
const mid=(a:P,b:P):P=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
function contains(p:P,r:Quad){let pos=false,neg=false;for(let i=0;i<4;i++){const c=cross(delta(r[i],r[(i+1)%4]),delta(r[i],p));if(c>.001)pos=true;if(c<-.001)neg=true;}return !(pos&&neg);}
const identity=(r:RideRoad)=>r.name.trim().toLowerCase()||r.nameKn.trim();
function index<T>(records:T[],bounds:(r:T)=>P[],pad=0){
 const grid=new Map<string,T[]>();
 for(const r of records){const p=bounds(r),x=p.map(p=>p[0]),z=p.map(p=>p[1]);
  for(let i=cell(Math.min(...x)-pad);i<=cell(Math.max(...x)+pad);i++)for(let j=cell(Math.min(...z)-pad);j<=cell(Math.max(...z)+pad);j++){
   const key=i+':'+j;const a=grid.get(key);if(a)a.push(r);else grid.set(key,[r]);
  }
 }
 return (x:number,z:number)=>grid.get(cell(x)+':'+cell(z))??[];
}

export function streetForm(roads:RideRoad[],drive:(x:number,z:number)=>boolean){
 const legs:Leg[]=[],at=new Map<number,Leg[]>(),endPoints=new Map<number,P>();
 for(const road of roads)for(let i=1;i<road.points.length;i++){
  const a=road.points[i-1],b=road.points[i],v=delta(a,b),n=Math.hypot(...v);if(n<.1)continue;
  const from=road.nodeIds[i-1],to=road.nodeIds[i];
  const s:Leg={a,b,from,to,road,n,u:[v[0]/n,v[1]/n],key:identity(road)};legs.push(s);
  if(from){(at.get(from)??at.set(from,[]).get(from)!).push(s);endPoints.set(from,a);}
  if(to){(at.get(to)??at.set(to,[]).get(to)!).push(s);endPoints.set(to,b);}
 }
 const junctions:Junction[]=[],seen=new Set<string>();
 const next=(n:number,s:Leg)=>s.from===n?s.to:s.from;
 // The central asphalt is often represented only by a four-way gyratory of
 // one-way edges. Fill the bounded centre only when two distinct streets
 // alternate through four real shared OSM nodes, never at a projected crossing.
 for(const a of legs){
  if(!a.key||!a.road.oneway||!a.from||!a.to||a.n<3||a.n>26)continue;
  for(const b of at.get(a.to)??[]){
   const cNode=next(a.to,b);
   if(!cNode||cNode===a.from||!b.key||b.key===a.key||!b.road.oneway||b.n<3||b.n>26||Math.abs(dot(a.u,b.u))>.68)continue;
   for(const c of at.get(cNode)??[]){
    const dNode=next(cNode,c);
    if(!dNode||dNode===a.from||dNode===a.to||c.key!==a.key||!c.road.oneway||c.n<3||c.n>26||Math.abs(dot(a.u,c.u))<.88)continue;
    for(const d of at.get(dNode)??[]){
     if(next(dNode,d)!==a.from||d.key!==b.key||!d.road.oneway||d.n<3||d.n>26||Math.abs(dot(b.u,d.u))<.88)continue;
     const ids=[a.from,a.to,cNode,dNode],key=ids.slice().sort((x,y)=>x-y).join(':');if(seen.has(key)||ids.some(id=>(at.get(id)?.length??0)<3))continue;
     const ring=ids.map(id=>endPoints.get(id)!) as Quad;
     const turn=ring.map((p,i)=>cross(delta(p,ring[(i+1)%4]),delta(ring[(i+1)%4],ring[(i+2)%4])));
     if(!turn.every(c=>c>5)&&!turn.every(c=>c<-5))continue;
     seen.add(key);junctions.push({ring,roads:[a.road.id,b.road.id,c.road.id,d.road.id]});
    }
   }
  }
 }
 const atJunction=index(junctions,r=>r.ring);
 const isJunction=(x:number,z:number)=>atJunction(x,z).some(j=>contains([x,z],j.ring));
 const numbered=legs.map((leg,i)=>({leg,i})),near=index(numbered,r=>[r.leg.a,r.leg.b],26),medians:Median[]=[];
 for(const [i,a] of legs.entries()){
  if(!a.key||!a.road.oneway||a.n<2||!arterial.test(a.road.kind))continue;
  const candidates=new Map<number,Leg>();
  for(let t=0;t<=Math.ceil(a.n/12);t++){const p=along(a.a,a.u,Math.min(t*12,a.n));for(const {leg,i:j} of near(...p))if(j>i)candidates.set(j,leg);}
  for(const b of candidates.values()){
   if(a.key!==b.key||a.road.id===b.road.id||!b.road.oneway||!arterial.test(b.road.kind)||dot(a.u,b.u)*a.road.oneway*b.road.oneway>-.977)continue;
   const av=delta(a.a,b.a),bv=delta(a.a,b.b),pa=dot(av,a.u),pb=dot(bv,a.u);
   const start=Math.max(0,Math.min(pa,pb)),stop=Math.min(a.n,Math.max(pa,pb));
   if(stop-start<1.1||Math.abs(pb-pa)<1)continue;
   const at=(u:number)=>{
    const x=along(a.a,a.u,u),y=along(b.a,b.u,(u-pa)/(pb-pa)*b.n),v=delta(x,y),n=Math.hypot(...v);
    const gap=n-(a.road.width+b.road.width)/2;
    if(gap<.40||gap>16)return;
    const normal:P=[v[0]/n,v[1]/n];
    // Do not put the median in a legal connector, driveway or paved centre.
    const center=mid(x,y);const A=along(x,normal,a.road.width/2+.055),B=along(y,normal,-b.road.width/2-.055);
    // Sample across the reservation as well as along it. A connector can
    // cut one edge of a wide gap while missing its centre.
    const checks=[.25,.50,.75].map(t=>along(A,delta(A,B),t));
    if(checks.some(p=>drive(...p)||isJunction(...p))||isJunction(...center))return;
    return [A,B] as [P,P];
   };
   // Small pieces allow openings at real connecting ways; use identical
   // polygons for rendered concrete and solid contact.
   const chunks=Math.ceil((stop-start)/2.5);
   for(let j=0;j<chunks;j++){
    const p=(stop-start)*j/chunks+start,q=(stop-start)*(j+1)/chunks+start;
    const l=at(p),r=at(q);if(!l||!r||!at((p+q)/2))continue;
    medians.push({ring:[l[0],r[0],r[1],l[1]],roads:[a.road.id,b.road.id]});
   }
  }
 }
 const atMedian=index(medians,r=>r.ring,4.6);
 const isMedian=(x:number,z:number,pad=0)=>atMedian(x,z).some(m=>contains([x,z],m.ring)||(pad>0&&distanceToEdge(m.ring,x,z,true)<pad));
 const medianDistance=(x:number,z:number)=>{
  let d=Infinity;
  for(const m of atMedian(x,z)){if(contains([x,z],m.ring))return 0;d=Math.min(d,distanceToEdge(m.ring,x,z,true));}
  return d;
 };
 return {junctions,medians,isJunction,isMedian,medianDistance};
}
