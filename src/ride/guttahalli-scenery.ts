import * as T from 'three';
import source from './guttahalli-data.json';
import type {WorldPoint} from './world';
import type {RideTree} from './ride-canopy';
import {inFootprint} from './streetscape';

type P=WorldPoint;
type V=[number,number,number];
type Area={id:number;surface:'lawn'|'play';rings:P[][]};
type Edge={id:number;points:P[]};
type Front={id:number;a:P;b:P;center:P;face:1|-1;h:number;tone:number;name:string;kn:string};
type Tile={trees:RideTree[];areas:Area[];edges:Edge[];frontages:Front[];banyan?:number};
export const guttahalliTiles=source.tiles as unknown as Record<string,Tile>;
export const guttahalliLandmarks={circle:source.circle.id,temple:source.temple.id};
const TRIM=[0xdbc8ae,0xb3c3a1,0xc8bda3,0xb5c0c5,0xd3af92];
const DARK=[0x69645a,0x5b715f,0x787166,0x576b71,0x825c4d];

/** Streamed exterior art only: no route, collider, traffic or height changes. */
export function guttahalliTile(id:string,height:(x:number,z:number)=>number,clear:(x:number,z:number)=>boolean){
 const t=guttahalliTiles[id],positions:number[]=[],colors:number[]=[];
 const signs:{center:V;along:P;face:1|-1;width:number;name:string;kn:string;color:number}[]=[];
 const result={positions,colors,signs,trees:t?.trees??[],parks:0,playgrounds:0,frontages:0,railSections:0,benches:0,banyan:t?.banyan?1:0};
 if(!t)return result;
 const shades=new Map<number,T.Color>();
 function tri(a:V,b:V,c:V,color:number){
  let shade=shades.get(color);if(!shade){shade=new T.Color(color);shades.set(color,shade);}
  positions.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(shade.r,shade.g,shade.b);
 }
 function quad(a:V,b:V,c:V,d:V,k:number){tri(a,b,c,k);tri(a,c,d,k);}
 function ground([x,z]:P,y=0):V{return [x,height(x,z)+y,z];}
 function top(rings:P[][],k:number,y:number){
  const shape=rings.map(r=>r.map(p=>new T.Vector2(...p))),vs=rings.flat();
  for(const [a,b,c] of T.ShapeUtils.triangulateShape(shape[0],shape.slice(1))){
   const A=ground(vs[a],y),B=ground(vs[b],y),C=ground(vs[c],y);
   const orient=(B[0]-A[0])*(C[2]-A[2])-(B[2]-A[2])*(C[0]-A[0]);
   if(orient>0)tri(A,C,B,k);else tri(A,B,C,k);
  }
 }
 function frame(a:P,b:P,face:1|-1,y0:number){
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
  const p=(u:number,y:number,d=0):V=>[a[0]+dx*u-dz*d*face,y+y0,a[1]+dz*u+dx*d*face];
  const panel=(u:number,v:number,y:number,h:number,d:number,k:number)=>quad(p(u,y,d),p(v,y,d),p(v,h,d),p(u,h,d),k);
  function box(u:number,v:number,y:number,h:number,d:number,e:number,k:number){
   if(v<=u||h<=y||e<=d)return;
   panel(u,v,y,h,e,k);panel(v,u,y,h,d,k);
   quad(p(u,h,d),p(u,h,e),p(v,h,e),p(v,h,d),k);
   quad(p(u,y,d),p(u,y,e),p(u,h,e),p(u,h,d),k);
   quad(p(v,y,d),p(v,h,d),p(v,h,e),p(v,y,e),k);
  }
  return {p,panel,box,len,along:[dx,dz] as P};
 }
 const isClear=(p:V)=>clear(p[0],p[2]);
 for(const a of t.areas){
  top(a.rings,a.surface==='lawn'?0x607b43:0xaa9870,a.surface==='lawn'?.009:.018);
  if(a.surface==='play'){result.playgrounds++;continue;}
  result.parks++;
  // Illustrative benches on dry interior space of the two small local parks,
  // not a claim to the exact position of every piece of furniture.
  if(a.id!==1164638921&&a.id!==1176949708)continue;
  const r=a.rings[0], xs=r.map(p=>p[0]),zs=r.map(p=>p[1]);
  let made=0;
  outer:for(let z=Math.min(...zs)+3;z<Math.max(...zs)-3;z+=7.8)for(let x=Math.min(...xs)+3;x<Math.max(...xs)-3;x+=8.1){
   if(![-1.35,0,1.35].every(dx=>[-.6,.6].every(dz=>inFootprint([x+dx,z+dz],a.rings)&&clear(x+dx,z+dz))))continue;
   if(t.trees.some(q=>Math.hypot(q[0]-x,q[1]-z)<2.8))continue;
   const b=frame([x-1,z],[x+1,z],1,height(x,z));
   for(const u of [.18,1.65])b.box(u,u+.13,.02,.49,-.15,.31,0x60615a);
   for(const d of [-.17,.02,.21])b.box(.01,1.99,.42,.51,d,d+.15,0x8d7350);
   for(const u of [.12,1.75])b.box(u,u+.09,.48,.92,.28,.39,0x60615a);
   b.box(.02,1.98,.71,.83,.29,.37,0x8d7350);
   result.benches++;
   if(++made===3)break outer;
  }
 }
 for(const edge of t.edges){
  for(let j=1;j<edge.points.length;j++){
   const a=edge.points[j-1],b=edge.points[j],l=Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(l<.3)continue;
   const n=Math.ceil(l/2.35);
   const lerp=(f:number):P=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
   for(let i=0;i<n;i++){
    // Leave periodic breaks: no invented gate topology. These are strictly
    // decorative segments and are omitted at road/junction clearance.
    if((i+j)%8===0)continue;
    const u=lerp(i/n),v=lerp((i+1)/n),mid=lerp((i+.5)/n);
    if(!clear(...u)||!clear(...v)||!clear(...mid))continue;
    const g=frame(u,v,1,height(...mid)),L=g.len;
    g.box(0,L,.035,.27,-.12,.12,0x99917b);
    g.box(0,L,1.02,1.08,-.042,.042,0x657360);
    g.box(.055,.105,.27,1.08,-.04,.04,0x657360);
    for(let x=.40;x<L-.17;x+=.38)g.box(x,x+.026,.27,1.035,-.019,.019,0x657360);
    result.railSections++;
   }
  }
 }
 for(const f of t.frontages){
  const {h,tone,face}=f;
  const g=frame(f.a,f.b,face,height(...f.center)),L=g.len;
  if(![.3,L*.5,L-.3].every(x=>isClear(g.p(x,.04,.28))))continue;
  const accent=TRIM[tone],dark=DARK[tone];
  // Small ledges, fascia and railing sit on the existing shell, with
  // original shader windows still visible. No changes to building volume.
  const levels=Math.max(1,Math.min(4,Math.floor(h/3)));
  for(let row=1;row<=levels;row++){
   const y=Math.min(h-.18,row*h/(levels+0.12));
   if(y<1)continue;
   g.box(.08,L-.08,y-.14,y+.025,.025,.19,accent);
   if(row<levels&&L>5.5&&(tone===0||tone===2||tone===4)){
    const center=L*.5,half=Math.min(1.55,L*.28),u=center-half,v=center+half;
    const balconyHeight=y+.02;
    if(balconyHeight+.85<h&&[u,(u+v)/2,v].every(x=>isClear(g.p(x,0,.39)))){
     g.box(u,v,balconyHeight-.12,balconyHeight+.05,.03,.38,dark);
     g.box(u,v,balconyHeight+.76,balconyHeight+.82,.34,.39,dark);
     for(let x=u+.06;x<v;x+=.27)g.box(x,x+.028,balconyHeight+.06,balconyHeight+.76,.35,.38,dark);
    }
   }
  }
  // The two named premises are source-mapped public-facing buildings.
  // The sign panels are indicative, not photo-texture reproductions.
  if(f.name&&L>4.4){
   const middle=L*.5,w=Math.min(L-.5,5.1),y=Math.min(3.1,h-1.0);
   g.box(middle-w/2,middle+w/2,y-.15,y+.60,.05,.14,dark);
   signs.push({center:g.p(middle,y+.225,.16),along:g.along,face,width:w-.05,name:f.name.toUpperCase(),kn:f.kn,color:f.id===346266426?0x9b473b:0x645949});
  }
  result.frontages++;
 }
 return result;
}
