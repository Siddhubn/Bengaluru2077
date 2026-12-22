import * as T from 'three';
import source from './palace-grounds-data.json';
import type {WorldPoint as P} from './world';
import type {RideTree} from './ride-canopy';

type V=[number,number,number];
type Gate={name:string;kn:string;style:'double-arch'|'beam';venue:number;center:P;width:number};
type Tile={trees:RideTree[];walls:{id:number;points:P[]}[];gates?:Gate[]};
export const palaceGroundTiles=source.tiles as unknown as Record<string,Tile>;
export const bangalorePalaceId=source.palace.id;
export const palaceShell=(id:number)=>id===bangalorePalaceId?{wall:0xb6aa88,roof:0x93896f}:null;
const shell=source.palace.ring as P[];
const palaceTile=Math.floor(shell[0][0]/600)+'_'+Math.floor(shell[0][1]/600);
// The mapped footprint and existing 10m estimated shell are retained; all
// additions are exterior artwork, never collision or surface meshes.
export function palaceGroundTile(id:string,height:(x:number,z:number)=>number,clear:(x:number,z:number)=>boolean){
 const data=palaceGroundTiles[id];
 const positions:number[]=[],colors:number[]=[];
 const signs:{center:V;along:P;face:1|-1;width:number;name:string;kn:string;color:number}[]=[];
 const result={positions,colors,signs,trees:data?.trees??[],walls:0,gates:0,palace:0};
 const tones=new Map<number,T.Color>();
 function tri(a:V,b:V,c:V,hex:number){
  let shade=tones.get(hex);if(!shade){shade=new T.Color(hex);tones.set(hex,shade);}
  positions.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(shade.r,shade.g,shade.b);
 }
 function quad(a:V,b:V,c:V,d:V,hex:number){tri(a,b,c,hex);tri(a,c,d,hex);}
 function frame(a:P,b:P,y0:number,face:1|-1=1){
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
  const p=(u:number,y:number,d=0):V=>[a[0]+dx*u-dz*d*face,y0+y,a[1]+dz*u+dx*d*face];
  function panel(u:number,v:number,y:number,h:number,d:number,c:number){quad(p(u,y,d),p(v,y,d),p(v,h,d),p(u,h,d),c);}
  function box(u:number,v:number,y:number,h:number,d:number,e:number,c:number){
   if(v<=u||h<=y||e<=d)return;
   panel(u,v,y,h,e,c);panel(v,u,y,h,d,c);
   quad(p(u,h,d),p(u,h,e),p(v,h,e),p(v,h,d),c);
   quad(p(u,y,d),p(u,y,e),p(u,h,e),p(u,h,d),c);
   quad(p(v,y,d),p(v,h,d),p(v,h,e),p(v,y,e),c);
   quad(p(u,y,d),p(v,y,d),p(v,y,e),p(u,y,e),c);
  }
  return {p,len,panel,box,along:[dx,dz] as P};
 }
 const cream=0xc4b18b,stone=0xa89a7e,gold=0xcdaf65,shadow=0x3a443e,bronze=0x78564c;
 // Six mapped walls subdivide the venue compound; the data pack clips
 // them against every mapped road/footpath and building occupation.
 for(const wall of data?.walls??[]){
  for(let i=1;i<wall.points.length;i++){
   const a=wall.points[i-1],b=wall.points[i],l=Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(l<.25)continue;
   for(let k=0,n=Math.ceil(l/5.2);k<n;k++){
    const p:P=[a[0]+(b[0]-a[0])*k/n,a[1]+(b[1]-a[1])*k/n];
    const q:P=[a[0]+(b[0]-a[0])*(k+1)/n,a[1]+(b[1]-a[1])*(k+1)/n];
    if(!clear(...p)||!clear(...q)||!clear((p[0]+q[0])/2,(p[1]+q[1])/2))continue;
    const w=frame(p,q,height(...p));
    w.box(0,w.len,.01,1.68,-.13,.13,0xa99780);
    w.box(0,w.len,1.68,1.81,-.19,.19,0x796c60);
    w.box(.03,.26,.01,2.02,-.23,.23,stone);
    result.walls++;
   }
  }
 }
 for(const gate of data?.gates??[]){
  const [x,z]=gate.center,w=gate.width,a:P=[x,z-w/2],b:P=[x,z+w/2],g=frame(a,b,height(x,z));
  const posts=gate.style==='double-arch'?[.5,w/2,w-.5]:[.5,w-.5];
  // The ornament is excluded if either side sits in loaded road geometry.
  if(!posts.every(u=>[-.48,.48].every(d=>{const p=g.p(u,0,d);return clear(p[0],p[2]);})))continue;
  const double=gate.style==='double-arch',body=double?bronze:0x574137,cap=double?5.55:4.9;
  for(const u of posts){
   g.box(u-.49,u+.49,.02,.64,-.55,.55,body);
   g.box(u-.39,u+.39,.62,cap,-.39,.39,body);
   for(const du of [-.29,-.15,0,.15,.29])g.box(u+du-.026,u+du+.026,.91,cap-.49,.392,.465,gold);
   g.box(u-.48,u+.48,.62,.82,-.49,.49,gold);
   g.box(u-.48,u+.48,cap-.39,cap-.14,-.49,.49,gold);
  }
  if(double){
   // Semi-circular open arches, not a solid rectangle across the driveway.
   const r=w/4-.53,spring=2.44;
   for(const c of [w/4,w*3/4]){
    for(let i=0;i<18;i++){
     const a=Math.PI*i/18,b=Math.PI*(i+1)/18;
     const arc=(t:number,d:number):V=>g.p(c+r*Math.cos(t),spring+r*Math.sin(t),d);
     const X=c+r*Math.cos(a),Y=c+r*Math.cos(b);
     for(const d of [-.36,.36]){
      quad(arc(a,d),arc(b,d),g.p(Y,cap,d),g.p(X,cap,d),body);
      const border=(t:number):V=>g.p(c+(r+.16)*Math.cos(t),spring+(r+.16)*Math.sin(t),d*1.08);
      quad(arc(a,d*1.09),arc(b,d*1.09),border(b),border(a),gold);
     }
     quad(arc(a,-.36),arc(a,.36),arc(b,.36),arc(b,-.36),body);
    }
   }
  }
  g.box(0,w,cap-.15,cap+.27,-.56,.56,body);
  g.box(-.14,w+.14,cap+.27,cap+.42,-.68,.68,gold);
  g.box(.04,w-.04,cap+.42,cap+.71,-.52,.52,body);
  if(double){
   g.box(w*.26,w*.74,cap+.71,cap+1.54,-.47,.47,body);
   g.box(w*.22,w*.78,cap+1.54,cap+1.71,-.55,.55,gold);
  }
  const y=double?cap+1.16:cap+.44;
  signs.push({center:g.p(w/2,y,.59),along:g.along,face:1,width:double?w*.43:w*.78,kn:gate.kn,name:gate.name,color:body});
  signs.push({center:g.p(w/2,y,-.59),along:g.along,face:-1,width:double?w*.43:w*.78,kn:gate.kn,name:gate.name,color:body});
  result.gates++;
 }
 if(id===palaceTile){
  // The existing detailed OSM perimeter has rounded bay/turret outlines.
  // Build stone bands, recessed pointed windows and crenellated silhouettes
  // along that perimeter instead of dropping a generic castle over it.
  const y=height(...shell.reduce((p,q)=>[p[0]+q[0]/shell.length,p[1]+q[1]/shell.length] as P,[0,0] as P));
  const signed=shell.reduce((v,p,i)=>{const q=shell[(i+1)%shell.length];return v+p[0]*q[1]-q[0]*p[1];},0);
  const outward:1|-1=signed>0?-1:1;
  for(let i=0;i<shell.length;i++){
   const a=shell[i],b=shell[(i+1)%shell.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(len<.15)continue;
   const g=frame(a,b,y,outward);
   for(const [lo,hi,col] of [[.1,.6,stone],[3.82,4.07,cream],[7.18,7.4,cream],[9.65,10.04,stone]] as const)
    g.panel(0,len,lo,hi,.20,col);
   g.box(0,len,10.04,10.23,-.045,.20,cream);
   if(len>2.3){
    const count=Math.max(1,Math.floor(len/3.0));
    for(let j=0;j<count;j++){
     const u=(j+.5)*len/count,r=.56;
     for(const h of [1.1,4.65,7.75]){
      const stem=h+1.0,peak=h+1.75;
      quad(g.p(u-r,h,.11),g.p(u+r,h,.11),g.p(u+r,stem,.11),g.p(u-r,stem,.11),stone);
      tri(g.p(u-r,stem,.11),g.p(u+r,stem,.11),g.p(u,peak,.11),stone);
      quad(g.p(u-r+.12,h+.13,.135),g.p(u+r-.12,h+.13,.135),g.p(u+r-.12,stem,.135),g.p(u-r+.12,stem,.135),shadow);
      tri(g.p(u-r+.12,stem,.135),g.p(u+r-.12,stem,.135),g.p(u,peak-.21,.135),shadow);
      g.panel(u-.034,u+.034,h+.14,stem+.15,.19,cream);
      g.panel(u-r-.11,u+r+.11,h-.13,h-.015,.23,cream);
     }
    }
   }
   const count=len<.68?0:Math.max(1,Math.floor(len/1.84));
   for(let j=0;j<count;j++){
    const u=(j+.5)*len/count,half=Math.min(.46,len/count*.3);
    g.box(u-half,u+half,10.19,10.96,-.23,.27,stone);
    g.box(u-half-.045,u+half+.045,10.95,11.06,-.28,.32,cream);
   }
   // Local ivy patches only on the lower external wall; stable geometry
   // with varied outline and no texture downloads or copyrighted photographs.
   if(len>4.5&&i%3!==0){
    for(let j=0;j<Math.ceil(len/1.12);j++){
     const u=(j+.5)*len/Math.ceil(len/1.12),h=1.5+1.6*(.5+.5*Math.sin(i*2.47+j*3.07));
     const width=.36+.30*(.5+.5*Math.cos(j*1.3+i));
     quad(g.p(Math.max(.02,u-width),.65,.25),g.p(Math.min(len-.02,u+width),.65,.25),
      g.p(Math.min(len-.02,u+width*.62),h,.25),g.p(Math.max(.02,u-width*.75),h+.18,.25),j%2?0x526044:0x607145);
    }
   }
  }
  // Raise the unmistakable circular projecting bay, on its mapped curved
  // segment rather than an invented tower location. Height remains estimated.
  const curve=shell.slice(0,10);
  const cx=-275.2,cz=-2991.5; // centre inferred from circular mapped arc
  // Other turrets stay at the original shell height; this bay is modelled
  // as an elevated curved parapet following the extant arc itself.
  for(let i=1;i<curve.length;i++){
   const g=frame(curve[i-1],curve[i],y,outward);
   if(g.len<.1)continue;
   g.box(0,g.len,10.12,13.32,-.34,.07,stone);
   g.box(0,g.len,13.13,13.52,-.40,.12,cream);
   if(i%2)g.box(.06,g.len-.06,13.48,14.1,-.34,.16,stone);
   // Roof wedge meets the inward centre; no solid collider above the shell.
   const a=curve[i-1],b=curve[i];
   tri([cx,y+13.2,cz],[b[0],y+13.2,b[1]],[a[0],y+13.2,a[1]],0x8d846f);
  }
  result.palace=1;
 }
 return result;
}
