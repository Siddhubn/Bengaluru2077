import * as T from 'three';
import source from './windsor-data.json';
import corridor from '../../data/ride-city/windsor-corridor.json';
import type {WorldPoint as P} from './world';
import type {RideTree} from './ride-canopy';

type V=[number,number,number];
type Sign={center:V;along:P;side:1|-1};
export const windsorTrees=source.trees as unknown as Record<string,RideTree[]>;
export const windsorHotelId=source.hotel.id;
export const windsorBridgeId=source.bridge.id;
export const windsorBridgeOutlineId=source.bridge.outlineId;
export const windsorLionId=source.lion.id;
export const windsorShell=(id:number)=>id===windsorHotelId?{wall:0xe6e3d8,roof:0xc6c9c2}:null;
export const windsorDetailTile='-2_-5';

// Source footprint, packed road level and existing shell are retained;
// these are visual meshes, never route, support collider or surface edits.
export function windsorScenery(id:string,height:(x:number,z:number)=>number,clear:(x:number,z:number)=>boolean){
 const positions:number[]=[],colors:number[]=[],signs:Sign[]=[];
 const result={positions,colors,signs,trees:windsorTrees[id]??[],hotel:0,bridge:0,abutments:0,lion:0};
 if(id!==windsorDetailTile)return result;
 const tones=new Map<number,T.Color>();
 function tri(a:V,b:V,c:V,k:number){
  let tone=tones.get(k);if(!tone){tone=new T.Color(k);tones.set(k,tone);}
  positions.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(tone.r,tone.g,tone.b);
 }
 function quad(a:V,b:V,c:V,d:V,k:number){tri(a,b,c,k);tri(a,c,d,k);}
 const orient=(ring:P[])=>ring.reduce((n,a,i)=>{const b=ring[(i+1)%ring.length];return n+a[0]*b[1]-a[1]*b[0];},0);
 function frame(a:P,b:P,y0:number,face:1|-1=1){
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
  const p=(u:number,y:number,d=0):V=>[a[0]+dx*u-dz*d*face,y0+y,a[1]+dz*u+dx*d*face];
  function panel(u:number,v:number,y:number,h:number,d:number,k:number){quad(p(u,y,d),p(v,y,d),p(v,h,d),p(u,h,d),k);}
  function box(u:number,v:number,y:number,h:number,d:number,e:number,k:number){
   if(v<=u||h<=y||e<=d)return;
   panel(u,v,y,h,e,k);panel(v,u,y,h,d,k);
   quad(p(u,h,d),p(u,h,e),p(v,h,e),p(v,h,d),k);
   quad(p(u,y,d),p(u,y,e),p(v,y,e),p(v,y,d),k);
   quad(p(u,y,d),p(u,h,d),p(u,h,e),p(u,y,e),k);
   quad(p(v,y,d),p(v,y,e),p(v,h,e),p(v,h,d),k);
  }
  return{p,panel,box,len,along:[dx,dz] as P};
 }
 const ivory=0xe4e1d5,bright=0xf0eee4,shadow=0x536769,moulding=0xbcc0b6,iron=0x343b37;
 const raw=source.hotel.ring as P[],ring=raw;
 const center=ring.reduce((p,q)=>[p[0]+q[0]/ring.length,p[1]+q[1]/ring.length] as P,[0,0] as P);
 const outward:1|-1=orient(ring)>0?-1:1;
 const heightBase=height(...center),h=source.hotel.height;
 // The 2026 hotel photo shows white Regency cornices, arched lower bays,
 // tall Georgian windows with pediments, slender columns and iron balconies.
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length],l=Math.hypot(b[0]-a[0],b[1]-a[1]);
  if(l<.18)continue;
  const g=frame(a,b,heightBase,outward);
  for(const [lo,hi,d,k] of [[.1,.42,.16,moulding],[2.65,2.83,.19,ivory],[5.58,5.82,.22,bright],[8.71,8.94,.20,bright],[9.67,9.94,.28,ivory]] as const)
   g.panel(0,l,lo,hi,d,k);
  if(l<3.25)continue;
  const bays=Math.max(1,Math.floor(l/3.1)),spacing=l/bays;
  for(let j=0;j<bays;j++){
   const u=(j+.5)*spacing,r=Math.min(.68,spacing*.23);
   const side=u+spacing*.47;
   // Pilasters with plinth and capitals: no wider footprint or overhang in lanes.
   if(side+.15<l) {
    g.panel(side-.09,side+.09,2.87,8.71,.23,bright);
    g.panel(side-.15,side+.15,2.83,3.02,.29,moulding);
    g.panel(side-.17,side+.17,8.52,8.72,.30,bright);
   }
   for(const lo of [.72,3.25,6.17]){
    const upper=lo>1;
    g.panel(u-r-.10,u+r+.10,lo-.12,lo+1.81,.06,moulding);
    g.panel(u-r,u+r,lo,lo+1.63,.085,shadow);
    if(upper){
     tri(g.p(u-r-.19,lo+1.65,.19),g.p(u+r+.19,lo+1.65,.19),g.p(u,lo+2.1,.19),ivory);
     g.panel(u-r-.20,u+r+.20,lo+1.62,lo+1.72,.20,bright);
    }else{
     for(let k=0;k<12;k++){
      const x=Math.PI*k/12,z=Math.PI*(k+1)/12;
      tri(g.p(u,lo+1.63,.086),g.p(u+r*Math.cos(x),lo+1.63+r*.55*Math.sin(x),.086),g.p(u+r*Math.cos(z),lo+1.63+r*.55*Math.sin(z),.086),shadow);
     }
    }
    g.panel(u-.029,u+.029,lo,lo+1.64,.115,bright);
    g.panel(u-r,u+r,lo+.78,lo+.83,.115,bright);
    g.panel(u-r-.13,u+r+.13,lo-.10,lo-.015,.24,bright);
    if(upper&&clear(g.p(u,0,.48)[0],g.p(u,0,.48)[2])){
     g.box(u-r-.18,u+r+.18,lo-.15,lo-.04,.08,.42,ivory);
     g.panel(u-r-.12,u+r+.12,lo+.68,lo+.73,.42,iron);
     for(let b=u-r;b<=u+r+.02;b+=.18)g.panel(b,b+.025,lo-.035,lo+.68,.41,iron);
    }
   }
   if(j%2===0)g.box(u-.12,u+.12,9.94,h+.24,.02,.26,bright);
  }
 }
 result.hotel=1;
 // Match the newly profiled deck to the mapped lower road clearance;
 // keep the existing road below independent.
 // Give the actual mapped bridge outline a continuous deck edge and underside.
 const bridge=source.bridge.ring as P[],base=corridor.deckHeight,soffit=base-.62;
 const verts=bridge.map(p=>new T.Vector2(...p));
 for(const [a,b,c] of T.ShapeUtils.triangulateShape(verts,[])){
  const A=bridge[a],B=bridge[b],C=bridge[c];
  const point=(p:P,y:number):V=>[p[0],y,p[1]];
  const sign=(B[0]-A[0])*(C[1]-A[1])-(B[1]-A[1])*(C[0]-A[0]);
  if(sign>0){tri(point(A,base+.023),point(C,base+.023),point(B,base+.023),0x797d75);tri(point(A,soffit),point(B,soffit),point(C,soffit),0x747975);}
  else {tri(point(A,base+.023),point(B,base+.023),point(C,base+.023),0x797d75);tri(point(A,soffit),point(C,soffit),point(B,soffit),0x747975);}
 }
 const normal:1|-1=orient(bridge)>0?-1:1;
 for(let i=0;i<bridge.length;i++){
  const a=bridge[i],b=bridge[(i+1)%bridge.length],l=Math.hypot(b[0]-a[0],b[1]-a[1]);
  if(l<.16)continue;
  const g=frame(a,b,base,normal);
  g.box(0,l,-.62,.02,-.03,.05,0x92978c);
  // Repeated shallow cornice, cap and iron railing follow the source edge,
  // excluding the two driveway approach ends to retain their openings.
  const [start,end]=source.bridge.line as P[];
  const cx=(a[0]+b[0])/2,cz=(a[1]+b[1])/2;
  if(Math.min(Math.hypot(cx-start[0],cz-start[1]),Math.hypot(cx-end[0],cz-end[1]))<5.2)continue;
  g.box(0,l,.025,.44,-.10,.08,0xacafa3);
  g.box(0,l,.42,.50,-.13,.15,0xc3c3b5);
  g.box(0,l,.84,.90,-.055,.055,iron);
  for(let u=.2;u<l;u+=.72)g.box(u,u+.045,.49,.86,-.035,.035,iron);
 }
 const [a,b]=source.bridge.line as P[],g=frame(a,b,base);
 const m=g.len/2;
 // Road-visible lettering spans the fascia on both faces without lowering
 // the original soffit or blocking the surface. Text is an original render.
 for(const side of [-1,1] as const){
  const d=side*5.75;
  g.box(m-5.25,m+5.25,-.56,.01,d-.08,d+.08,0xd6d6c8);
  signs.push({center:g.p(m,-.269,d+side*.085),along:g.along,side});
 }
 // End abutments are only drawn if every ground sample clears both live
 // roads and junctions. No arbitrary center pier in the traffic lanes.
 for(const u of [.60,g.len-.60])for(const d of [-4.5,4.5]){
  const samples=[u-.55,u,u+.55].flatMap(x=>[d-.4,d,d+.4].map(z=>g.p(x,0,z)));
  if(!samples.every(p=>clear(p[0],p[2])))continue;
  g.box(u-.55,u+.55,-base,-.62,d-.4,d+.4,0x9a988e);
  for(let y=-base+.1;y<-.88;y+=.85)g.box(u-.56,u+.56,y,y+.08,d-.405,d+.405,0x858982);
  result.abutments++;
 }
 result.bridge=1;
 // The metallic Make in India lion is individually mapped on the green
 // traffic island. Use its published dimensions; orientation and gears
 // are an original, static likeness rather than an animated exact scan.
 const [lx,lz]=source.lion.center, ground=height(lx,lz);
 const L=(u:number,y:number,d:number):V=>[lx+d,ground+y,lz+u];
 const footprint=[-3.46,-1.8,0,1.8,3.46].flatMap(u=>[-.93,0,.93].map(d=>L(u,0,d)));
 if(footprint.every(p=>clear(p[0],p[2]))){
  const platform=0x8d6949,metal=0x736f64,edge=0x4b514d,gear=0xb3a798;
  // Low ellipse below the standing silhouette, without a new collider.
  for(let i=0;i<48;i++){
   const A=2*Math.PI*i/48,B=2*Math.PI*(i+1)/48;
   const e=(a:number,h:number)=>L(3.46*Math.cos(a),h,.93*Math.sin(a));
   quad(e(A,.02),e(B,.02),e(B,.34),e(A,.34),platform);
   tri(L(0,.34,0),e(B,.34),e(A,.34),platform);
  }
  // Curled tail, mane, muzzle, body, and the two visible stepping legs
  // in side profile. Geometry is bounded to 6.7m x 3.05m x 1.22m.
  const silhouette:P[]=[[-3.29,2.09],[-2.94,2.51],[-2.76,2.65],[-2.8,2.92],
   [-2.45,3.03],[-2.24,2.77],[-1.96,2.81],[-1.67,2.52],[-1.41,2.38],
   [-.63,2.27],[.51,2.27],[1.48,2.48],[2.03,2.38],[2.38,2.13],[2.72,2.42],
   [2.97,2.73],[3.24,2.65],[3.34,2.43],[3.05,2.28],[2.93,2.45],[2.72,2.13],
   [2.44,1.67],[2.05,1.4],[2.20,.95],[2.66,.32],[2.57,.03],[2.13,.03],
   [1.62,.89],[1.38,1.25],[.88,1.34],[-.55,1.20],[-1.20,1.34],[-1.42,.92],
   [-.99,.36],[-1.09,.04],[-1.62,.04],[-2.13,.91],[-2.3,1.33],[-2.68,1.49],
   [-2.56,1.78],[-3.16,1.82],[-3.29,1.99]];
  const v=(p:P,d:number)=>L(p[0],p[1]+.34,d);
  const triangles=T.ShapeUtils.triangulateShape(silhouette.map(p=>new T.Vector2(...p)),[]);
  for(const [a,b,c] of triangles)for(const sign of [-1,1])tri(v(silhouette[a],sign*.61),v(silhouette[sign===1?b:c],sign*.61),v(silhouette[sign===1?c:b],sign*.61),metal);
  for(let i=0;i<silhouette.length;i++){
   const a=silhouette[i],b=silhouette[(i+1)%silhouette.length];
   quad(v(a,-.61),v(b,-.61),v(b,.61),v(a,.61),edge);
  }
  for(const side of [-1,1])for(const [u,y,r] of [[-2.12,2.23,.34],[-1.45,1.93,.29],[-.85,1.85,.37],[-.10,1.80,.39],[.63,1.86,.31],[1.32,1.89,.31],[1.85,1.87,.25]]){
   const at=(a:number,rr:number)=>L(u+rr*Math.cos(a),y+.34+rr*Math.sin(a),side*.616);
   for(let i=0;i<24;i++){
    const a=i*Math.PI/12,b=(i+1)*Math.PI/12,rr=i%2===0?r:r*.88;
    quad(at(a,r*.61),at(b,r*.61),at(b,rr),at(a,rr),gear);
   }
   for(let i=0;i<16;i++)tri(L(u,y+.34,side*.617),at(i*Math.PI/8,r*.18),at((i+1)*Math.PI/8,r*.18),gear);
  }
  result.lion=1;
 }
 return result;
}
export function addWindsorBridgeSigns(group:T.Group,signs:readonly Sign[]){
 if(typeof document==='undefined')return;
 for(const s of signs){
  const c=document.createElement('canvas');c.width=1024;c.height=64;
  const ctx=c.getContext('2d');if(!ctx)continue;
  ctx.fillStyle='#d6d6c8';ctx.fillRect(0,0,c.width,c.height);
  ctx.fillStyle='#38504a';ctx.font='bold 48px serif';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText('ITC WINDSOR BRIDGE',512,32,1000);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  const mat=new T.MeshBasicMaterial({map,side:T.FrontSide});mat.addEventListener('dispose',()=>map.dispose());
  const plaque=new T.Mesh(new T.PlaneGeometry(10.35,.50),mat);
  plaque.position.set(...s.center);
  plaque.rotation.y=Math.atan2(-s.along[1]*s.side,s.along[0]*s.side);
  group.add(plaque);
 }
}
