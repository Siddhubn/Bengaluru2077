import {addBengaluruAuto} from './bengaluru-auto-art';
import { addTwoWheelerFittings, addTwoWheelerWheel, type TwoWheelerStyle } from './traffic-two-wheeler-art';
import * as T from 'three';
import {roadsterSpec} from './roadster-dynamics';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export type VehicleKind='bus'|'bus-ac'|'hatchback'|'suv'|'auto'|'scooter'|'motorcycle';
const dims:Record<VehicleKind,{width:number;length:number}>={
 bus:{width:2.55,length:12},'bus-ac':{width:2.55,length:12},
 hatchback:{width:1.735,length:3.86},suv:{width:1.80,length:4.27},
 auto:{width:1.31,length:2.64},scooter:{width:.69,length:1.86},motorcycle:{width:.79,length:2.12},
};
export function vehicleFootprint(kind:VehicleKind){return dims[kind];}
const DARK=0x20272a,RUBBER=0x161a1d,RIM=0x8696a1, GLASS=0x314955,GLASS_LIGHT=0x536e7d;
type P=[number,number,number];
type TrafficWheel={geometry:T.BufferGeometry;x:number;y:number;z:number;front:boolean;key?:string};
type TrafficMotion={lean?:number;pitch?:number;wheelAngle?:number;steer?:number};

class Parts {
 private parts:T.BufferGeometry[]=[];
 constructor(private wheelSink?:TrafficWheel[],private fullWheel=false){}
 add(g:T.BufferGeometry,color:number,x=0,y=0,z=0,rx=0,ry=0,rz=0) {
  const primitive=g.index?g.toNonIndexed():g;
  if(primitive!==g)g.dispose();
  primitive.deleteAttribute('uv');
  if(rx)primitive.rotateX(rx);
  if(ry)primitive.rotateY(ry);
  if(rz)primitive.rotateZ(rz);
  primitive.translate(x,y,z);
  const tint=new T.Color(color), c=new Float32Array(primitive.attributes.position.count*3);
  for(let i=0;i<c.length;i+=3){c[i]=tint.r;c[i+1]=tint.g;c[i+2]=tint.b;}
  primitive.setAttribute('color',new T.BufferAttribute(c,3));
  this.parts.push(primitive);
 }
 box(color:number,x:number,y:number,z:number,w:number,h:number,l:number,rx=0,ry=0,rz=0) {
  this.add(new T.BoxGeometry(w,h,l),color,x,y,z,rx,ry,rz);
 }
 ellipsoid(color:number,x:number,y:number,z:number,w:number,h:number,l:number,segments=10,rings=6) {
  this.add(new T.SphereGeometry(1,segments,rings).scale(w*.5,h*.5,l*.5),color,x,y,z);
 }
 panel(color:number,a:P,b:P,c:P,d:P){
  const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute([...a,...b,...c,...a,...c,...d],3));
  g.computeVertexNormals();this.add(g,color);
 }
 bar(color:number,a:P,b:P,r:number,steps=6){
  const axis=new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a));
  const g=new T.CylinderGeometry(r,r,axis.length(),steps,1);
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize()));
  this.add(g,color,(a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5);
 }
 // Horizontal octagonal sections let a silhouette taper at the roof and
 // shoulder, while large sides of buses/cars stay planar.
 bands(color:number,sections:readonly (readonly [number,number,number,number,number])[]) {
  const rings=sections.map(([y,w,rear,front,corner])=>{
   const h=w/2,c=Math.min(corner,h*.5,(front-rear)*.2);
   return [[-h+c,y,rear],[-h,y,rear+c],[-h,y,front-c],[-h+c,y,front],[h-c,y,front],[h,y,front-c],[h,y,rear+c],[h-c,y,rear]] as P[];
  });
  for(let i=1;i<rings.length;i++)for(let j=0;j<8;j++){
   const k=(j+1)%8;
   this.panel(color,rings[i-1][k],rings[i-1][j],rings[i][j],rings[i][k]);
  }
  const r=rings.at(-1)!;
  this.panel(color,r[7],r[6],r[5],r[4]);this.panel(color,r[7],r[4],r[3],r[0]);this.panel(color,r[0],r[3],r[2],r[1]);
 }
 roundedBands(color:number,sections:readonly (readonly [number,number,number,number,number])[]) {
  const rings=sections.map(([y,w,rear,front,corner])=>{
   const h=w/2,c=Math.min(corner,h*.5,(front-rear)*.2);
   const corners=[[-h+c,rear+c,Math.PI],[h-c,rear+c,Math.PI*1.5],
                  [h-c,front-c,0],[-h+c,front-c,Math.PI*.5]];
   return corners.flatMap(([x,z,a])=>[0,1,2,3].map(i=>{
    const t=a+i*Math.PI/6;
    return [x+Math.cos(t)*c,y,z+Math.sin(t)*c] as P;
   }));
  });
  for(let i=1;i<rings.length;i++)
   for(let j=0;j<rings[i].length;j++){
    const k=(j+1)%rings[i].length;
    this.panel(color,rings[i-1][j],rings[i-1][k],rings[i][k],rings[i][j]);
   }
  const ring=rings.at(-1)!;
  const cap=new T.BufferGeometry();
  const position=ring.slice(1,-1).flatMap((b,i)=>[...ring[0],...ring[i+2],...b]);
  cap.setAttribute('position',new T.Float32BufferAttribute(position,3));
  cap.computeVertexNormals();
  this.add(cap,color);
 }
 wheel(x:number,y:number,z:number,r:number,w:number,trim=true,profile?:TwoWheelerStyle){
  const separate=Boolean(this.wheelSink),d=separate?new Parts():this;
  const px=separate?0:x,py=separate?0:y,pz=separate?0:z,sign=x<0?-1:1;
  if(this.fullWheel&&profile)addTwoWheelerWheel(d,px,py,pz,r,w,profile,z>0);
  else {
  d.add(new T.CylinderGeometry(r,r,w,this.fullWheel?22:12,1).rotateZ(Math.PI/2),RUBBER,px,py,pz);
  if(trim&&this.fullWheel){
   for(const sx of x===0?[-1,1]:[sign]){
    const angle=sx*Math.PI/2,ax=px+sx*w*.502;
    d.add(new T.RingGeometry(r*.57,r*.69,20).rotateY(angle),0xadbac0,ax,py,pz);
    d.add(new T.CircleGeometry(r*.45,16).rotateY(angle),0x343c42,ax+sx*.001,py,pz);
    const spokeCount=r>.40?8:6;
    for(let i=0;i<spokeCount;i++){
     const a=i*Math.PI*2/spokeCount,m=Math.sin(a),cosine=Math.cos(a),v=ax+sx*.004;
     const p=(rad:number,offset:number):P=>[v,py+m*rad+cosine*offset,pz+cosine*rad-m*offset];
     d.panel(0xa5b0b3,p(r*.18,r*.043),p(r*.60,r*.044),p(r*.59,-r*.024),p(r*.17,-r*.037));
    }
    d.add(new T.CylinderGeometry(r*.19,r*.19,.026,12).rotateZ(Math.PI/2),0x7d8b96,ax+sx*.007,py,pz);
   }
  }else if(trim){
   d.add(new T.CylinderGeometry(r*.60,r*.60,w+.013,10,1).rotateZ(Math.PI/2),RIM,px,py,pz);
   d.add(new T.CylinderGeometry(r*.24,r*.24,.035,8,1).rotateZ(Math.PI/2),DARK,px+sign*w*.55,py,pz);
   if(x===0)d.add(new T.CylinderGeometry(r*.24,r*.24,.035,8,1).rotateZ(Math.PI/2),DARK,px-w*.54,py,pz);
  }
  }
  if(this.wheelSink)this.wheelSink.push({geometry:d.build(),x,y,z,front:z>0,key:[r,w,trim,x===0?0:sign,this.fullWheel,...(profile?[profile,...(profile==='motorcycle'?[z>0]:[])]:[])].join(':')});
 }
 build(){
  const geometry=mergeGeometries(this.parts,false);
  for(const part of this.parts)part.dispose();
  this.parts=[];
  if(!geometry)throw Error('Unable to assemble traffic model');
  geometry.computeBoundingBox();geometry.computeBoundingSphere();
  return geometry;
 }
}

const letters:Record<string,string[]>={
 B:['110','101','110','101','110'],M:['10001','11011','10101','10001','10001'],
 T:['111','010','010','010','010'],C:['111','100','100','100','111'],
 E:['111','100','110','100','111'],V:['101','101','101','101','010'],
 A:['010','101','111','101','101'],I:['111','010','010','010','111'],
 Y:['101','101','010','010','010'],S:['111','100','111','001','111'],
};
function lettering(b:Parts,label:string,x:number,y:number,z:number,p:number,axis:'front'|'left'|'right',color:number){
 let cursor=0;
 for(const letter of label) {
  const glyph=letters[letter];
  if(!glyph){cursor+=3;continue;}
  for(let row=0;row<5;row++)for(let col=0;col<glyph[row].length;col++)if(glyph[row][col]==='1'){
   const h=y+(4-row)*p;
   if(axis==='front')b.panel(color,[x+(cursor+col)*p,h,z],[x+(cursor+col+1)*p,h,z],[x+(cursor+col+1)*p,h+p,z],[x+(cursor+col)*p,h+p,z]);
   else{
    const j=z+(cursor+col)*p*(axis==='left'?-1:1),v=j+p*(axis==='left'?-1:1);
    b.panel(color,[x,h,j],[x,h,v],[x,h+p,v],[x,h+p,j]);
   }
  }
  cursor+=glyph[0].length+1;
 }
}

type BmtcWheelPart={geometry:T.BufferGeometry;x:number;y:number;z:number;front:boolean};
const DOORS=[4.41,.45];
const AXLES=[-2.76,3.44] as const;
const BMTC_FACE_WIDTH=1.204;
const busLetters:Record<string,readonly (readonly [number,number,number,number])[]>={
 A:[[0,0,.5,1],[.5,1,1,0],[.2,.4,.8,.4]], B:[[.03,0,.03,1],[.03,1,.72,1],[.72,1,.95,.85],[.95,.85,.95,.67],[.95,.67,.72,.5],[.72,.5,.03,.5],[.72,.5,.96,.31],[.96,.31,.96,.13],[.96,.13,.72,0],[.72,0,.03,0]],
 C:[[1,.85,.77,1],[.77,1,.23,1],[.23,1,.02,.78],[.02,.78,.02,.22],[.02,.22,.23,0],[.23,0,.77,0],[.77,0,1,.15]],
 E:[[.05,0,.05,1],[.05,1,.95,1],[.05,.51,.82,.51],[.05,0,.95,0]], G:[[1,.83,.77,1],[.77,1,.23,1],[.23,1,.02,.78],[.02,.78,.02,.22],[.02,.22,.23,0],[.23,0,.97,0],[.97,0,.97,.47],[.97,.47,.53,.47]],
 H:[[.05,0,.05,1],[.95,0,.95,1],[.05,.5,.95,.5]], I:[[.12,1,.88,1],[.5,1,.5,0],[.12,0,.88,0]], J:[[.14,1,.96,1],[.77,1,.77,.18],[.77,.18,.59,0],[.59,0,.26,0],[.26,0,.08,.18]],
 L:[[.07,1,.07,0],[.07,0,.93,0]], M:[[.05,0,.05,1],[.05,1,.5,.46],[.5,.46,.95,1],[.95,1,.95,0]], N:[[.05,0,.05,1],[.05,1,.95,0],[.95,0,.95,1]],
 R:[[.05,0,.05,1],[.05,1,.77,1],[.77,1,.97,.83],[.97,.83,.97,.66],[.97,.66,.77,.5],[.77,.5,.05,.5],[.52,.5,1,0]],
 S:[[.98,.88,.77,1],[.77,1,.23,1],[.23,1,.05,.82],[.05,.82,.05,.66],[.05,.66,.28,.52],[.28,.52,.76,.48],[.76,.48,.96,.32],[.96,.32,.96,.15],[.96,.15,.78,0],[.78,0,.24,0],[.24,0,.02,.14]],
 T:[[.03,1,.97,1],[.5,1,.5,0]], U:[[.05,1,.05,.19],[.05,.19,.24,0],[.24,0,.76,0],[.76,0,.95,.19],[.95,.19,.95,1]],
 V:[[.02,1,.49,0],[.49,0,.98,1]], W:[[.02,1,.23,0],[.23,0,.5,.69],[.5,.69,.77,0],[.77,0,.98,1]],
 Y:[[.02,1,.5,.5],[.98,1,.5,.5],[.5,.5,.5,0]],
};
function bmtcText(p:Parts, text:string,width:number,height:number,thick:number,color:number,pos:(u:number,v:number)=>P, slant=0) {
 const cell=width/text.length;
 for(let i=0;i<text.length;i++)for(const [x,y,u,v] of busLetters[text[i]]??[]){
  const a=(i+.12+x*.74)*cell+y*height*slant,b=y*height,c=(i+.12+u*.74)*cell+v*height*slant,d=v*height;
  const n=Math.max(.0001,Math.hypot(c-a,d-b)), dx=(d-b)*thick/n,dy=(c-a)*thick/n;
  p.panel(color,pos(a-dx,b+dy),pos(c-dx,d+dy),pos(c+dx,d-dy),pos(a+dx,b-dy));
 }
}
function bmtcRoundedRect(p:Parts,color:number,w:number,h:number,r:number,at:(u:number,v:number)=>P,n=3) {
 // Convex stamped inset in a local face frame (u across, v up).
 const pts:[number,number][]=[];
 for(const [x,y,a] of [[w-r,r,Math.PI*1.5],[w-r,h-r,0],[r,h-r,Math.PI*.5],[r,r,Math.PI]]){
  for(let j=0;j<=n;j++){const t=a+j*Math.PI*.5/n;pts.push([x+r*Math.cos(t),y+r*Math.sin(t)]);}
 }
 const center=at(w*.5,h*.5);
 for(let i=0;i<pts.length;i++){
  const a=at(...pts[i]),b=at(...pts[(i+1)%pts.length]);
  // A triangle packed by the existing panel builder; no separate material.
  p.panel(color,center,a,b,b);
 }
}
function bmtcWheel(p:Parts,side:number,front:boolean,detailed:boolean,x=0,y=0,z=0){
 const dark=0x171e23,r=.50, width=front?.277:.353,k=side,segments=detailed?20:12;
 function disc(c:number,r0:number,r1:number,l:number,offset:number,n=segments) {
  p.add(new T.CylinderGeometry(r0,r1,l,n,1).rotateZ(k*Math.PI*.5),c,x+k*offset,y,z);
 }
 disc(dark,r,r,width,0);
 if(detailed){
  // Shoulders and bead ring; stand proud of the blue wheel arch, not the body.
  p.add(new T.TorusGeometry(.455,.045,4,18).rotateY(Math.PI*.5),0x24282a,x+k*(width*.5-.037),y,z);
 }
 const face=width*.5+.019;
 for(const [radius,depth,color,n] of [[.353,0,0x4e5559,detailed?19:5],[.337,.011,0xb2bcc0,detailed?20:10],
                                     [front?.25:.275,.020,0x59666d,detailed?16:9],[front?.133:.157,.034,0xb7bdbd,detailed?16:8]])
  p.add(new T.CircleGeometry(radius,n).rotateY(k*Math.PI*.5),color,x+k*(face+depth),y,z);
 if(detailed){
  for(let j=0;j<8;j++){
   const a=j*Math.PI/4;
   p.add(new T.CircleGeometry(.044,6).rotateY(k*Math.PI*.5),0x2a3841,
    x+k*(face+.028),y+Math.sin(a)*.255,z+Math.cos(a)*.255);
   p.add(new T.CircleGeometry(.018,5).rotateY(k*Math.PI*.5),0xd2d6d5,
    x+k*(face+.046),y+Math.sin(a)*.121,z+Math.cos(a)*.121);
  }
 }
}
function bus(b:Parts,l:Parts,brake:Parts,closed:Parts,open:Parts,ac:boolean,detailed:boolean,separateWheels=false):BmtcWheelPart[]{
 // Two independently shaped body families based on the fleet photographs:
 // Tata 12m Starbus: cobalt skirts, bright yellow belt, white wave, round
 // headlights and chrome brow. SWITCH EiV12: cyan scoop, black mask, upright
 // DRLs, white Vajra wedges and full-width perforated rear compartment.
 const blue=ac?0x159ee0:0x3d74c8,skin=ac?0x5fbce9:0x94c9ee,
   deep=ac?0x157ab5:0x254fa3,white=0xf1f7f7,yellow=0xffca43,mask=ac?0x171f27:0x182933,
   glass=ac?0x273b4b:0x395466;
 const width=1.275,roof=ac?3.215:3.235,windowTop=ac?2.997:2.956;
 const wheelset:BmtcWheelPart[]=[];
 const narrow=(x:number)=>Math.pow(Math.min(Math.abs(x)/BMTC_FACE_WIDTH,1.07),3.15);
 const front=(x:number,y:number,offset=0)=>{
  const h=Math.max(0,Math.min(1,(y-.44)/(roof-.44)));
  const r=(ac?.244:.135)+(ac?.037:.052)*h;
  return 6.015-(ac?.21:.124)*h-r*narrow(x)+offset;
 };
 const back=(x:number,y:number,offset=0)=>{
  return -5.975+(ac?.079:.128)*Math.max(0,(y-.44)/(roof-.44))+(ac?.15:.176)*narrow(x)-offset;
 };
 function face(p:Parts,color:number,x0:number,x1:number,y0:number,y1:number,fn:(x:number,y:number,offset?:number)=>number,delta=0,cuts=detailed?8:5){
  for(let i=0;i<cuts;i++){
   const a=x0+(x1-x0)*i/cuts,z=x0+(x1-x0)*(i+1)/cuts;
   p.panel(color,[a,y0,fn(a,y0,delta)],[z,y0,fn(z,y0,delta)],[z,y1,fn(z,y1,delta)],[a,y1,fn(a,y1,delta)]);
  }
 }
 function badge(p:Parts,word:string,w:number,h:number,x:number,y:number,fn:(x:number,y:number,offset?:number)=>number, color:number,reverse=false){
  bmtcText(p,word,w,h,h*.065,color,(u,v)=>{
   const a=x+(reverse?-u:u);
   return [a,y+v,fn(a,y+v,.031)];
  },.088);
 }
 function bodySide(p:Parts,c:number,s:number,a:number,z:number,base:number,top:number,x=width) {
  p.panel(c,[s*x,base,a],[s*x,base,z],[s*x,top,z],[s*x,top,a]);
 }
 function accent(c:number,s:number,sideZ:number,y:number,h:number,d:number,x=width+.012){
  bodySide(l,c,s,sideZ-d*.5,sideZ+d*.5,y,y+h,x);
 }
 function inDoor(s:number,z:number,pad=.64){
  return s===1&&DOORS.some(j=>Math.abs(j-z)<pad);
 }
 for(const s of [-1,1]){
  const x=s*width;
  // Bridge narrow curved fronts to the parallel full-width side face only at
  // the ends. This leaves real open wheel arches and left doorway apertures.
  for(const y of [.44,.82,1.23,1.70,2.26,2.95]) {
   const h=y===2.95?roof-y:(y===2.26?.69:y===1.70?.56:y===1.23?.47:y===.82?.41:.38);
   const col=y>1.25&&y<2.95?mask:y>=2.95?skin:blue;
   for(const end of [-1,1]){
    const f=end===1?front:back,k=end===1?5.57:-5.61;
    b.panel(col,[x,y,k],[s*BMTC_FACE_WIDTH,y,f(s*BMTC_FACE_WIDTH,y)],[s*BMTC_FACE_WIDTH,y+h,f(s*BMTC_FACE_WIDTH,y+h)],[x,y+h,k]);
   }
  }
  const slices=[-5.63,-3.30,-2.22,-.23,1.11,2.91,3.98,5.59];
  for(let i=1;i<slices.length;i++){
   const u=slices[i-1],v=slices[i],mid=(u+v)*.5;
   const doorBlocks=s===1?[[DOORS[0]-.61,DOORS[0]+.61],[DOORS[1]-.61,DOORS[1]+.61]]:[];
   // Split skirt into physical panels and stop at the wheel wells and doors.
   let spans:[[number,number]]|[number,number][]=[[u,v]];
   for(const [lo,hi] of [...doorBlocks,...AXLES.map(j=>[j-.54,j+.54])]){
    spans=spans.flatMap(([a,z])=>{
     if(hi<=a||lo>=z)return [[a,z]] as [number,number][];
     return [[a,Math.min(lo,z)],[Math.max(a,hi),z]].filter(([f,t])=>t-f>.01) as [number,number][];
    });
   }
   for(const [a,z] of spans){
    bodySide(b,blue,s,a,z,.442,1.405);
    bodySide(b,deep,s,a,z,.442,.51,width+.003);
   }
   if(!inDoor(s,mid))bodySide(b,mask,s,u,v,1.417,windowTop);
  }
  // Full width body under roof; segmented glazing renders black dividers,
  // subtle depth and glass reflections without duplicating photo pixels.
  const candidate=ac?[-4.99,-3.71,-2.40,-1.10,.19,1.48,2.76,4.04,5.08]:[-5.11,-3.93,-2.71,-1.47,-.24,1.00,2.23,3.48,4.86];
  for(const z of candidate){
   const pad=ac?.616:.55;
   if(DOORS.some(q=>s===1&&Math.abs(q-z)<.92))continue;
   const w=pad*2,v=ac?1.467:1.521,h=windowTop-v-.102;
   const glassAt=(u:number,y:number):P=>[s*(width+.010),v+y,z-pad+u];
   bmtcRoundedRect(b,glass,w,h,.10,glassAt,detailed?2:1);
   if(detailed) {
    b.panel(0x4d6979,[s*(width+.011),v+h*.62,z-pad+.04],[s*(width+.011),v+h*.58,z+pad-.04],[s*(width+.011),v+h*.90,z+pad-.04],[s*(width+.011),v+h*.94,z-pad+.04]);
    // Split sliding panes and external guard bars distinguish the non-AC fleet.
    if(!ac){
     bodySide(b,0x1e3039,s,z-pad+.01,z+pad-.01,v+h*.57,v+h*.57+.032,width+.028);
     for(let j=0;j<3;j++)bodySide(b,0x384c53,s,z-pad+.005,z+pad-.005,v+.065+j*.108,v+.081+j*.108,width+.029);
    }else{
     bodySide(b,0x334d61,s,z-pad+.055,z+pad-.055,v+h*.54,v+h*.54+.023,width+.012);
    }
   }
  }
  // Measured 6.20 m axle spacing, dark curved wells and alloy wheel templates.
  for(const z of AXLES){
   const r=.543,y=.496;
   for(let i=0;i<(detailed?12:8);i++){
    const n=detailed?12:8,a=Math.PI*i/n,q=Math.PI*(i+1)/n;
    const a0=z+Math.cos(a)*r,q0=z+Math.cos(q)*r,ya=y+Math.sin(a)*r,yq=y+Math.sin(q)*r;
    b.panel(blue,[x,ya,a0],[x,yq,q0],[x,1.407,q0],[x,1.407,a0]);
    const p=(r0:number,t:number):P=>[s*(width+.004),y+Math.sin(t)*r0,z+Math.cos(t)*r0];
    b.panel(0x203139,p(r-.028,a),p(r-.028,q),p(r+.037,q),p(r+.037,a));
   }
   if(detailed&&separateWheels){
    const wheel=new Parts();bmtcWheel(wheel,s,z>0,true);
    wheelset.push({geometry:wheel.build(),x:s*1.083,y:.50,z,front:z>0});
   }else bmtcWheel(b,s,z>0,detailed,s*1.083,.50,z);
  }
  // Narrow reflective yellow tape, with the actual two-door interruption.
  const strips=s===1?[[-5.56,-.192],[1.075,3.77],[5.062,5.58]]:[[-5.56,5.58]];
  for(const [a,z] of strips)bodySide(b,yellow,s,a,z,1.360,1.422,width+.013);
  for(const [a,z] of strips){
   const polys=detailed?14:9;
   for(let i=0;i<polys;i++){
    const u=a+(z-a)*i/polys,v=a+(z-a)*(i+1)/polys, x0=s*(width+.011);
    if(AXLES.some(q=>Math.abs(q-(u+v)*.5)<.68))continue;
    if(ac){
     // Diagonal white entrance-to-axle panel on photographed Vayu Vajra.
     const diag=(z0:number)=>Math.max(.53,Math.min(1.34,.54+(z0+1.9)*.28));
     if(diag(u)>.548||diag(v)>.548)
      b.panel(white,[x0,.521,u],[x0,.521,v],[x0,diag(v),v],[x0,diag(u),u]);
    }else {
     const wave=(z0:number)=>.82+Math.sin((z0+.8)*.75)*.18+Math.sin(z0*1.48)*.094;
     b.panel(white,[x0,wave(u)-.08,u],[x0,wave(v)-.08,v],[x0,wave(v)+.09,v],[x0,wave(u)+.09,u]);
    }
   }
  }
  const sideBadge=(word:string,w:number,h:number,z:number,y:number,c:number,italic=0)=>{
   bmtcText(l,word,w,h,h*.060,c,(u,v)=>[s*(width+.024),y+v,z-u*s],italic);
  };
  sideBadge('BMTC',.99,.203,s===1?-.84:1.57,.892,white,.15);
  if(detailed)sideBadge(ac?'VAYU VAJRA':'STARBUS EV',ac?1.62:1.55,.135,s===1?-3.69:-4.62,ac?.66:.935,ac?white:0xcfe7ed);
  for(const z of [-5.15,-4.07,2.17,5.29])if(!inDoor(s,z))accent(0xffb14a,s,z,.727,.055,.124);
  if(detailed){
   for(const z of [-4.75,-1.64,1.95,5.22])if(!inDoor(s,z)){
    bodySide(b,deep,s,z-.39,z+.39,.598,.618,width+.008);
    bodySide(b,deep,s,z-.39,z-.37,.62,1.17,width+.008);
    bodySide(b,deep,s,z+.37,z+.39,.62,1.17,width+.008);
    bodySide(b,skin,s,z+.21,z+.32,1.081,1.103,width+.011);
   }
  }
  // Mirrors are attached to slender ward arms that wrap around the mask.
  b.bar(0x202c35,[s*.978,2.55,5.648],[s*1.446,2.54,5.685],detailed?.027:.043,detailed?8:5);
  b.box(0x182631,s*1.445,2.364,5.695,.141,.390,.129,0,s*.11);
  if(detailed)b.box(0x7897aa,s*1.445,2.364,5.625,.114,.325,.015,0,s*.11);
 }
 // Low-floor stairs, door wells and actual left doors at fixed stop anchors.
 for(const j of DOORS){
  b.box(0x27323a,1.061,1.56,j,.092,2.20,1.197);
  b.box(0x747c7d,1.159,.429,j,.278,.055,1.18);
  b.box(yellow,1.278,.468,j,.022,.045,1.176);
  b.box(0x262934,1.266,2.701,j,.091,.096,1.29);
  for(const s of [-1,1]){
   b.box(0x26343c,1.263,1.563,j+s*.612,.066,2.27,.06);
   if(detailed)b.bar(0xc79836,[1.10,.558,j+s*.53],[1.034,1.695,j+s*.35],.021,6);
   const z=j+s*.275;
   closed.box(0x222c35,1.307,1.573,z,.047,2.19,.533);
   closed.box(glass,1.335,1.78,z,.016,1.47,.422);
   closed.box(0x446477,1.345,2.432,z,.012,.132,.418);
   closed.box(yellow,1.347,1.359,z,.012,.025,.425);
   open.box(0x1d2831,1.345,1.577,j+s*.472,.058,2.18,.385,0,s*.77);
   open.box(glass,1.359,1.773,j+s*.490,.069,1.42,.298,0,s*.77);
  }
 }
 // Narrow underframe and capsule roof leave the axle cut-outs intact.
 b.box(0x232d34,0,.576,0,1.76,.255,10.95);
 const shell=(detailed?b.roundedBands:b.bands).bind(b);
 shell(skin,[[windowTop-.08,2.54,-5.68,5.63,.24],[roof-.10,2.49,-5.76,ac?5.505:5.70,ac?.42:.28],[roof,2.29,-5.57,ac?5.29:5.55,.42]]);
 if(ac) {
  shell(0x66b9e3,[[roof-.023,1.89,-2.61,2.82,.29],[roof+.15,1.81,-2.38,2.44,.41],[roof+.208,1.67,-1.75,1.94,.38]]);
  if(detailed)for(let i=0;i<7;i++)b.box(0x3d789d,0,roof+.211,-1.54+i*.49,1.33,.018,.055);
 }else{
  shell(0x8ecdf2,[[roof-.021,1.92,-3.92,2.23,.28],[roof+.20,1.81,-3.54,1.79,.29],[roof+.263,1.68,-3.38,1.54,.35]]);
  if(detailed)for(const s of [-1,1])for(let i=0;i<7;i++)b.box(0x4c7c9b,s*.881,roof+.105,.788+i*.111,.025,.082,.044);
 }
 // Panoramic glass and dot-matrix board sit precisely on the curved front.
 face(b,blue,-BMTC_FACE_WIDTH,BMTC_FACE_WIDTH,.441,1.26,front);
 face(b,mask,-BMTC_FACE_WIDTH,BMTC_FACE_WIDTH,ac?.67:1.160,roof-.078,front,.008);
 const windBottom=ac?1.37:1.36;
 const windTop=ac?2.523:2.58;
 const winds=(color:number,x0:number,x1:number,a:number,z:number,offset:number)=>{
  face(b,color,x0,x1,a,z,front,offset);
 };
 winds(0x101b23,-1.175,1.175,windBottom-.04,windTop+.049,.015);
 winds(glass,-1.103,1.103,windBottom,windTop,.024);
 if(detailed){
  winds(ac?0x436175:0x5a8198,-1.1,1.1,2.14,windTop-.002,.029);
  winds(0x233645,-1.10,1.10,windBottom,windBottom+.122,.029);
  for(const s of [-1,1]){
   const spot=(x0:number,y:number):P=>[x0,y,front(x0,y,.038)];
   b.bar(0x292f35,spot(s*.645,1.447),spot(s*.13,1.775),.012,5);
   b.bar(0x292f35,spot(s*.13,1.775),spot(s*.047,1.816),.014,5);
  }
 }
 winds(0x17232a,-1.166,1.166,2.637,roof-.104,.019);
 winds(0x292b26,-1.036,1.036,2.671,2.990,.024);
 badge(l,ac?'VAYU VAJRA':'BENGALURU',1.583,.152,-.79,2.739,front,0xffbd56);
 if(ac){
  // Tall black panel surrounds a distinct tapered central blue scoop.
  const noses=[[-1.132,.454],[-.994,.695],[-.775,.984],[-.57,1.091],[.57,1.091],[.775,.984],[.994,.695],[1.132,.454]];
  for(let j=1;j<noses.length;j++){
   const [a,y]=noses[j-1],[z,h]=noses[j];
   const steps=detailed?3:1,offset=detailed?.036:.066;
   for(let i=0;i<steps;i++){
    const a0=i/steps,a1=(i+1)/steps,u=a+(z-a)*a0,v=a+(z-a)*a1,top=y+(h-y)*a0,end=y+(h-y)*a1;
    b.panel(blue,[u,.44,front(u,.44,offset)],[v,.44,front(v,.44,offset)],[v,end,front(v,end,offset)],[u,top,front(u,top,offset)]);
   }
  }
  face(b,white,-.815,.815,.638,.690,front,detailed?.043:.073,5);
  badge(l,'BMTC',.572,.118,-.286,1.202,front,white);
  badge(b,'SWITCH',.570,.082,-.285,.865,(x,y,o)=>front(x,y,(o??0)+(detailed?.023:.043)),0x33516a);
 }else{
  face(b,0xaec1c9,-1.10,1.10,1.02,1.136,front,.025);
  face(b,0x456076,-.91,.91,.964,1.021,front,.028);
  face(b,0xc2d5d9,-1.126,1.126,.546,.595,front,.028);
  badge(l,'BMTC',.602,.148,-.301,.75,front,white);
 }
 for(const s of [-1,1]){
  if(ac){
   // EiV12 paired circular lenses beside the vertical LED signature.
   for(const [y,r,c] of [[.842,.066,0xeaf7fa],[.679,.056,0x647887]]){
    const x=s*.932;
    b.add(new T.CircleGeometry(r+.022,detailed?13:8),0x25343d,x,y,front(x,y,.027));
    l.add(new T.CircleGeometry(r,detailed?13:8),c,x,y,front(x,y,.030));
   }
   face(l,0xeaf9ff,s*1.052-.027,s*1.052+.027,.591,.933,front,.028,1);
  }else for(const [xx,y,r,color] of [[.902,.786,.085,0xf0f6f5],[.710,.755,.068,0xb2d1df],[1.072,.879,.05,0xffa334]]){
   const x=s*xx;
   b.add(new T.CircleGeometry(r+.022,detailed?15:9),0x263b4a,x,y,front(x,y,.030));
   l.add(new T.CircleGeometry(r,detailed?15:9),color,x,y,front(x,y,.036));
  }
  face(b,0x293741,s*.36-.11,s*.36+.11,.455,.493,front,.025,1);
 }
 face(b,0x4a9261,-.182,.182,.577,.687,front,ac?(detailed?.056:.085):.043,1);
 // Rear is a separate observed composition: chrome/BMTC header, dark
 // window, LED insert, service grille, circular reflectors and green EV plate.
 face(b,blue,-BMTC_FACE_WIDTH,BMTC_FACE_WIDTH,.44,roof-.025,back);
 face(b,mask,-1.142,1.142,1.885,2.937,back,.011);
 face(b,glass,-1.078,1.078,2.11,2.865,back,.016);
 if(detailed)face(b,0x4a6a80,-1.068,1.068,2.596,2.865,back,.020);
 face(b,0x232c30,-.629,.629,1.989,2.247,back,.023);
 badge(l,detailed?'BENGALURU':'BMTC',1.102,.109,.551,2.055,back,0xffba5c,true);
 badge(l,'BMTC',.539,.113,.269,3.003,back,white,true);
 face(b,ac?0x176fa6:deep,-.841,.841,.883,1.682,back,.018);
 const grill=detailed?13:8;
 if(ac){
  for(let row=0;row<(detailed?5:3);row++)
   for(let col=0;col<grill;col++){
    const x=-.772+col*1.544/(grill-1)+(row%2?.026:0),y=.946+row*(detailed?.123:.196);
    b.add(new T.CircleGeometry(detailed?.036:.049,6).rotateY(Math.PI),0x173442,x,y,back(x,y,.026));
   }
 } else for(let i=0;i<(detailed?10:5);i++){
  const y=.936+i*(detailed?.057:.114);
  face(b,0x293e52,-.711,.711,y,y+.020,back,.022,detailed?5:3);
 }
 for(const s of [-1,1]){
  const x=s*1.015;
  for(const [y,r,c] of [[1.565,.064,0xdb7d27],[1.272,.070,0xb52b2d],[1.000,.064,0xa6c4cb],[.659,.057,0x983334]]){
   b.add(new T.CircleGeometry(r+.013,detailed?12:8).rotateY(Math.PI),0x29404d,x,y,back(x,y,.029));
   l.add(new T.CircleGeometry(r,detailed?12:8).rotateY(Math.PI),c,x,y,back(x,y,.034));
  }
  brake.add(new T.CircleGeometry(.066,detailed?13:8).rotateY(Math.PI),0xff5034,x,1.272,back(x,1.272,.046));
  face(l,0xbb3b40,s*.644-.481,s*.644+.481,.459,.500,back,.028,4);
 }
 face(b,0x30985b,-.173,.173,.621,.745,back,.034,1);
 return wheelset;
}

function car(b:Parts,l:Parts,brake:Parts,suv:boolean,detailed:boolean) {
 const shell=(detailed?b.roundedBands:b.bands).bind(b);
 const {width:w,length}=dims[suv?'suv':'hatchback'], f=length/2, c=suv?0x89958f:0xb52d36;
 const roof=suv?1.685:1.520, step=suv?.16:0;
 const frontAxle=1.16,rearAxle=-1.29,tire=.31+step*.18;
 // Roof is rounded and slightly swept back on the hatch; the SUV keeps an upright tail.
 const rearGlass=suv?-f+.44:-f+.56;
 const rearRoof=suv?-f+.49:-f+.61;
 shell(DARK,[[.32,1.45,-f+.18,f-.17,.18],[.45+step*.25,w-.01,-f,f,.22]]);
 // Main shoulder sits above the wheel caps; the lower sides are rebuilt
 // around the real wheel openings instead of running through the tires.
 shell(c,[[.65+step,w,-f,f,.21],[.86+step,w-.12,-f+.10,f-.08,.27]]);
 shell(c,[[.84+step,w-.17,-f+.24,f-.14,.17],[.98+step,w-.30,-f+.31,f-.24,.18]]);
 shell(GLASS,[[.98+step,w-.32,-f+.36,f-.61,.09],[roof-.12,w-.51,rearGlass,f-1.06,.16]]);
 shell(c,[[roof-.12,w-.49,rearGlass-.01,f-1.05,.16],[roof,w-.59,rearRoof,f-1.10,.21]]);
 for(const s of [-1,1]){
  const outer=s*(w*.5+.008), sill=.445+step*.24, shoulder=.66+step, arch=tire+.055;
  const px=(y:number,z:number):P=>[outer-s*(y<.53?.014:0),y,z];
  const skirt=(start:number,end:number)=>b.panel(c,px(sill,start),px(sill,end),px(shoulder,end),px(shoulder,start));
  skirt(-f+.19,rearAxle-arch);skirt(rearAxle+arch,frontAxle-arch);skirt(frontAxle+arch,f-.19);
  for(const z of [rearAxle,frontAxle]){
   b.wheel(s*(w*.5-.08),tire,z,tire,.17);
   const n=detailed?14:8;
   for(let j=0;j<n;j++){
    const u=j*Math.PI/n,v=(j+1)*Math.PI/n;
    const at=(r:number,t:number)=>px(Math.max(sill,tire+Math.sin(t)*r),z+Math.cos(t)*r);
    b.panel(suv?0x282f31:c,at(arch-.02,u),at(arch+.025,u),at(arch+.025,v),at(arch-.02,v));
    const lft=z+Math.cos(u)*(arch+.025),rgt=z+Math.cos(v)*(arch+.025);
    b.panel(c,at(arch+.025,u),at(arch+.025,v),px(shoulder,rgt),px(shoulder,lft));
   }
  }
  b.box(DARK,s*(w*.5-.115),(roof+.98+step)*.5,-.27,.029,(roof-.98-step)*.93,.08,0,0,-s*.20);
  b.box(DARK,s*(w*.5+.03),1.04+step,.85,.20,.093,.18,0,s*.16);
  b.box(0x2d3940,s*(w*.5-.05),.91+step,-.39,.026,.045,.16);
  b.box(0x2d3940,s*(w*.5-.04),.91+step,.30,.026,.045,.16);
  const lampY=suv?.97:.76, frontFace=f+.013, backFace=-f-.026;
  // Sculpted glass enclosure and the model-specific light signature.
  const frontPts=([[.35,lampY-.045,frontFace],[.69,lampY-.031,frontFace-.028],[.78,lampY+.033,frontFace-.180],[.43,lampY+.047,frontFace]] as P[]).map(([x,y,z]):P=>[s*x,y,z]);
  b.panel(0x273039,frontPts[0],frontPts[1],frontPts[2],frontPts[3]);
  if(suv){
   l.bar(0xf5f2dc,[s*.36,lampY+.018,frontFace+.008],[s*.715,lampY+.024,frontFace-.063],.016,6);
   l.ellipsoid(0xd9e5ed,s*.58,lampY-.020,frontFace-.025,.106,.052,.036,8,4);
   l.bar(0xb62f34,[s*.29,.94,backFace],[s*.74,.949,backFace+.013],.034,6);
   brake.bar(0xff431e,[s*.33,.941,backFace-.014],[s*.72,.947,backFace],.024,6);
  }else{
   l.bar(0xfff7de,[s*.424,lampY-.021,frontFace+.011],[s*.644,lampY-.012,frontFace-.011],.014,6);
   l.bar(0xfff7de,[s*.644,lampY-.012,frontFace-.011],[s*.755,lampY+.049,frontFace-.105],.014,6);
   for(const [ax,ay,bx,by] of [[.577,.943,.704,.931],[.704,.931,.706,.787],[.706,.787,.58,.773]]){
    l.bar(0xb42530,[s*ax,ay,backFace+.006],[s*bx,by,backFace+.006],.023,6);
    brake.bar(0xff3b20,[s*ax,ay,backFace-.006],[s*bx,by,backFace-.006],.017,6);
   }
  }
  if(suv)b.box(DARK,s*.50,roof+.035,-.035,.065,.08,1.38);
 }
 b.box(DARK,0,.415+step*.25,f-.10,w-.21,.119,.21,0,0,0);
 b.box(c,0,.511+step*.39,-f+.07,w-.22,.22,.15);
 // Broad Swift grille and upright rear signature; Brezza-like high belt and narrow lamps.
 b.box(0x182025,0,.49+step*.75,f+.008,suv?1.17:.79,suv?.125:.17,.018);
 if(suv){
  b.box(0x263037,0,.73+step,f-.005,.91,.114,.026);
  b.box(0xb7bfbd,0,.78+step,f+.013,.87,.027,.016);
  b.box(0x404a4b,0,.37+step*.40,f-.025,1.10,.058,.032);
  for(const side of [-1,1]){

   b.box(0x2a3439,side*.62,1.21,-1.015,.036,.30,.21,0,0,side*.10);
  }
 }else{
  shell(0x151d21,[[.525,.71,f-.020,f+.013,.014],[.645,.98,f-.032,f+.021,.011],[.73,.87,f-.055,f+.015,.016]]);
  for(let j=-1;j<=1;j++)b.box(0x424c50,0,.597+j*.031,f+.023,.76,.010,.008);

 }
 b.box(0xdce2da,0,.446+step*.8,-f-.020,.35,.101,.016);
 b.box(0xdee4df,0,.437+step*.45,f+.023,.32,.085,.011);
}
function twoWheeler(b:Parts,l:Parts,brake:Parts,scooter:boolean,detailed:boolean){
 const shell=(detailed?b.roundedBands:b.bands).bind(b);
 const f=scooter?.91:1.03, r=scooter?.221:.284, c=scooter?0xcad5d0:0x204866;
 for(const z of [-f+r,f-r])b.wheel(0,r,z,r,scooter?.126:.13,true,detailed?(scooter?'scooter':'motorcycle'):undefined);
 const front=f-r;
 b.bar(RIM,[-.071,r,front],[-.096,.865,front-.18],.023);
 b.bar(RIM,[.071,r,front],[.096,.865,front-.18],.023);
 b.ellipsoid(c,0,r+.07,front,.22,.16,r*1.83);
 if(scooter){
  shell(DARK,[[.29,.33,-.59,.41,.10],[.35,.42,-.57,.44,.10]]);
  shell(c,[[.34,.34,.25,.64,.09],[.60,.47,.22,.67,.13],[.83,.36,.24,.55,.10]]);
  b.ellipsoid(c,0,.569,-.38,.51,.43,.91,10,6);
  b.ellipsoid(c,0,.925,.47,.41,.224,.29,10,5);
  b.ellipsoid(DARK,0,.772,-.365,.395,.114,.65,10,4);
  b.bar(RIM,[-.17,.81,-.58],[.17,.81,-.58],.025);
  for(const side of [-1,1]){
   l.box(0xeceadf,side*.137,.676,.611,.088,.031,.029,0,side*.27,side*.26);
   b.box(0x718489,side*.20,.62,-.34,.025,.016,.279);
  }
 }else{
  b.ellipsoid(0x384044,0,.427,.023,.318,.343,.418);
  b.ellipsoid(c,0,.839,.13,.394,.254,.555);
  b.ellipsoid(c,0,.674,-.447,.35,.169,.64);
  b.box(DARK,0,.78,-.235,.32,.075,.32,.055);
  b.box(DARK,0,.823,-.552,.31,.068,.27,.055);
  for(const side of [-1,1]){
   b.ellipsoid(0x243134,side*.153,.736,.221,.116,.213,.39,10,5);
   b.bar(0x383f43,[side*.15,.64,-.292],[side*.145,.312,.02],.033);
   // Raider-style angled DRL hooks, separate from the central lamp.
   b.bar(DARK,[side*.205,.885,.59],[side*.140,.804,.648],.066,5);
   l.bar(0xeceff1,[side*.173,.899,.652],[side*.092,.845,.665],.014,5);
   l.bar(0xeceff1,[side*.092,.845,.665],[side*.061,.873,.669],.012,5);
  }
 }
 b.bar(DARK,[-.312,1.03,.43],[.312,1.03,.43],.027);
 for(const s of [-1,1]){
  b.bar(DARK,[s*.27,1.03,.43],[s*.345,1.208,.37],.012);
  b.box(0x4e666e,s*.345,1.20,.372,.116,.062,.024,0,s*.14);
  b.bar(0x323d47,[s*.16,1.26,-.20],[s*.29,1.03,.40],.068);
  b.bar(0x394752,[s*.152,.91,-.33],[s*.202,.53,.15],.08);
  b.bar(0x344049,[s*.20,.53,.15],[s*.177,.39,-.06],.063);
 }
 b.ellipsoid(scooter?0x43686d:0x65515a,0,1.14,-.22,.41,.50,.31,10,5);
 b.ellipsoid(DARK,0,1.46,-.11,.272,.302,.277,10,6);
 b.ellipsoid(0x668290,0,1.48,-.012,.245,.132,.135);
 if(scooter){
  // Activa's broad cowl-mounted lamp, low apron position lamps and rear grab rail.
  b.ellipsoid(DARK,0,.947,.594,.332,.129,.062,10,5);
  b.ellipsoid(RIM,0,.951,.625,.275,.094,.038,10,5);
  l.ellipsoid(0xf4faf7,0,.955,.646,.249,.077,.028,10,5);
 }else{
  if(detailed)b.ellipsoid(DARK,0,.853,.642,.158,.141,.075,10,6);
  else b.box(DARK,0,.853,.642,.133,.115,.060);
  l.ellipsoid(0xf3f6f1,0,.849,.682,.083,.056,.025,9,5);
  if(detailed){
   b.bar(RIM,[-.144,.760,-.28],[-.108,.446,-.50],.024,7);
   b.box(0x486b80,0,.688,-.640,.264,.077,.205,-.10);
  }
 }
 l.box(0xb5352f,0,.72,-.794,.207,.081,.028);
 brake.box(0xff523d,0,.72,-.819,.191,.072,.016);
 b.box(0xd9dfd5,0,.563,-.786,.18,.079,.030,.23);
}
/** Small modelled fittings rather than added texture fetches or per-vehicle meshes. */
function trafficDetails(kind:VehicleKind,b:Parts,l:Parts,brake:Parts){
 const tyre=0x202427,chrome=0xa2adb1,black=0x263036,glassGlow=0x4d6d81;
 if(kind==='bus'||kind==='bus-ac')return;
 if(kind==='hatchback'||kind==='suv'){
  const suv=kind==='suv',w=dims[kind].width,f=dims[kind].length/2,step=suv?.16:0;
  const tint=suv?0x7d99a7:0x627b89;
  for(const s of [-1,1]){
   const px=s*(w*.5+.016),glass=s*(w*.5-.137);
   // Sills, subtle door shut lines and reflected sky close to the trim.
   b.box(suv?0x343e42:0x661d26,px,.539+step*.67,-.052,.021,.062,2.0);
   for(const z of [-1.55,-.37,.66])b.box(suv?0x75818b:0x7d2630,s*(w*.5-.038),.782+step,z,.013,.173,.015,0,0,s*.18);
   b.panel(tint,[glass,1.04+step,-f+.45],[glass,1.04+step,f-.685],[glass-s*.052,1.20+step*.8,f-.835],[glass-s*.05,1.265+step*.7,-f+.505]);
   b.bar(chrome,[s*(w*.5-.115),.984+step,-f+.44],[s*(w*.5-.115),.985+step,f-.69],.011,5);
   b.box(0x7597a6,s*(w*.5+.076),1.045+step,.776,.123,.048,.024,0,s*.16);
   if(suv){
    b.box(0x2a343b,s*(w*.5-.112),.60+step,-f+.249,.11,.11,.47,0,s*.089);
    b.bar(0xa2b6be,[s*.49,1.663,-.73],[s*.49,1.663,.64],.015,6);
   }
  }
  // A separate lower grille keeps the lighting signature legible.
  for(let y=0;y<5;y++)b.box(suv?0x8b9497:0x758486,0,.52+step*.8+y*.024,f+.019,suv?1.02:.78,.009,.012);
  b.box(0x31424b,0,.504+step,-f-.004,.76,.114,.038);
  b.box(0xe8ebdc,0,.508+step,-f-.029,.282,.077,.009);
  return;
 }
 if(kind==='auto')return; // Complete detailed fittings live in the dedicated auto model.
 addTwoWheelerFittings(b,l,kind==='scooter');
}

export function createTrafficVehicleGeometry(kind:VehicleKind,detailed=true,separateWheels=false) {
 const wheels:TrafficWheel[]=[],body=new Parts(separateWheels&&detailed?wheels:undefined,detailed),lamps=new Parts(),brake=new Parts();
 let doors:T.BufferGeometry|undefined, openDoors:T.BufferGeometry|undefined;
 if(kind==='bus'||kind==='bus-ac'){
  const closed=new Parts(),open=new Parts();
  wheels.push(...bus(body,lamps,brake,closed,open,kind==='bus-ac',detailed,separateWheels&&detailed));
  doors=closed.build();openDoors=open.build();
 }else if(kind==='auto')addBengaluruAuto(body,lamps,brake,detailed);
 else if(kind==='scooter'||kind==='motorcycle')twoWheeler(body,lamps,brake,kind==='scooter',detailed);
 else car(body,lamps,brake,kind==='suv',detailed);
 if(detailed)trafficDetails(kind,body,lamps,brake);
 return {body:body.build(),lamps:lamps.build(),brake:brake.build(),doors,openDoors,...(wheels.length?{wheels}:{})};
}

export function createVehicleFleet(group:T.Group, cap=45,withShadows=false) {
 const material=new T.MeshStandardMaterial({vertexColors:true,metalness:.15,roughness:.63,side:T.DoubleSide});
 const closeMaterial=new T.MeshStandardMaterial({vertexColors:true,metalness:.23,roughness:.42,side:T.DoubleSide});
 const lights=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
 const carrier=new T.Object3D(),wheelPose=new T.Object3D(),wheelWorld=new T.Matrix4(),all:T.InstancedMesh[]=[];
 type Batches={body:T.InstancedMesh;lamps:T.InstancedMesh;brake:T.InstancedMesh;doors?:T.InstancedMesh;openDoors?:T.InstancedMesh;wheels:{mesh:T.InstancedMesh;x:number;y:number;z:number;front:boolean}[]};
 const pool=new Map<string,Batches>(),used=new Map<VehicleKind,number>();
 function allocate(g:T.BufferGeometry,m:T.Material,name:string,capacity=cap) {
  const mesh=new T.InstancedMesh(g,m,capacity);
  mesh.name=name;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled=false;mesh.count=0;group.add(mesh);all.push(mesh);
  return mesh;
 }
 function put(mesh:T.InstancedMesh,matrix=carrier.matrix) {if(mesh.count<mesh.instanceMatrix.count)mesh.setMatrixAt(mesh.count++,matrix);}
 const shadow=withShadows?createVehicleShadow():undefined;
 const shadows=shadow&&allocate(shadow.geometry,shadow.material,'Traffic contact shadows');
 if(shadows)shadows.renderOrder=2;
 return {
  reset(){for(const mesh of all)mesh.count=0;used.clear();},
  add(kind:VehicleKind,x:number,y:number,z:number,yaw:number,braking=false,doorsOpen=false,detailed=false,shadowed=true,motion?:TrafficMotion) {
   const count=used.get(kind)??0;
   if(count>=cap)return;
   const label=kind+(detailed?' close':'');
   let batches=pool.get(label);
   if(!batches){
    const a=createTrafficVehicleGeometry(kind,detailed,detailed);
    const surface=detailed?closeMaterial:material;
    batches={
     body:allocate(a.body,surface,label+' body'),lamps:allocate(a.lamps,lights,label+' lamps'),
     brake:allocate(a.brake,lights,label+' brake'),doors:a.doors&&allocate(a.doors,surface,label+' doors'),
     openDoors:a.openDoors&&allocate(a.openDoors,surface,label+' open doors'),wheels:[],
    };
    const wheelBatches=new Map<string,T.InstancedMesh>();
    for(const [index,part] of (a.wheels??[]).entries()){
      const key=part.key??String(index);
      let mesh=wheelBatches.get(key);
      if(!mesh){mesh=allocate(part.geometry,surface,label+' rolling wheel '+index,cap*4);wheelBatches.set(key,mesh);}
      else part.geometry.dispose();
      batches.wheels.push({mesh,x:part.x,y:part.y,z:part.z,front:part.front});
    }
    pool.set(label,batches);
   }
   used.set(kind,count+1);
   carrier.position.set(x,y,z);carrier.rotation.set(motion?.pitch??0,yaw,motion?.lean??0,'YXZ');carrier.scale.set(1,1,1);carrier.updateMatrix();
   put(batches.body);put(batches.lamps);
   if(braking)put(batches.brake);
   const door=doorsOpen?batches.openDoors:batches.doors;
   if(door)put(door);
   for(const w of batches.wheels){
    wheelPose.position.set(w.x,w.y,w.z);
    wheelPose.rotation.set(motion?.wheelAngle??0,w.front?(motion?.steer??0):0,0,'YXZ');
    wheelPose.updateMatrix();wheelWorld.multiplyMatrices(carrier.matrix,wheelPose.matrix);
    put(w.mesh,wheelWorld);
   }
   if(shadows&&shadowed){
    const d=vehicleFootprint(kind);
    carrier.position.y=y+.055;carrier.rotation.set(0,yaw,0);carrier.scale.set(d.width*1.37,1,d.length*1.10);carrier.updateMatrix();put(shadows);
   }
  },
  flush(){for(const mesh of all){mesh.visible=mesh.count>0;if(mesh.count)mesh.instanceMatrix.needsUpdate=true;}},
  dispose(){for(const mesh of all){mesh.removeFromParent();mesh.geometry.dispose();mesh.dispose();}material.dispose();closeMaterial.dispose();lights.dispose();shadow?.material.dispose();shadow?.texture.dispose();pool.clear();all.length=0;},
 };
}

/** A baked-contact shadow, not a light or a shadow-map pass. */
export function createVehicleShadow(){
 const size=32,bytes=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const index=(y*size+x)*4,r=Math.hypot((x+.5)*2/size-1,(y+.5)*2/size-1);
  bytes[index]=8;bytes[index+1]=12;bytes[index+2]=12;
  bytes[index+3]=Math.round(132*Math.max(0,Math.min(1,(1-r)/.47))**1.42);
 }
 const texture=new T.DataTexture(bytes,size,size,T.RGBAFormat);
 texture.minFilter=T.LinearFilter;texture.magFilter=T.LinearFilter;texture.needsUpdate=true;
 const material=new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3});
 return {geometry:new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),material,texture};
}

/** Nominal original 2018 Xtreme 200R exterior dimensions in metres, from the
 * Hero June 2018 owner's manual. The procedurally modeled shapes are not CAD scans.
 * Overall height/width checks use the bike without mirrors or rider. */
export const xtreme200rExterior={length:2.062,width:.778,height:1.072,wheelbase:1.338,seatHeight:.795,groundClearance:.165,casterDegrees:26,trail:.094} as const;

/** Player bike: Hero Xtreme 200R Sports Red reference proportions, original geometry.
 * Front is -Z, matching the existing chase camera and physics coordinates. */
export function createPlayerMotorcycle(){
 const root=new T.Group(),front=new T.Group(),rear=new T.Group();
 root.name='Hero Xtreme 200R · Sports Red';front.name='Steering and front suspension';rear.name='Rear suspension';
 const finish=new T.MeshStandardMaterial({vertexColors:true,roughness:.71,metalness:.13});
 const paint=new T.MeshPhysicalMaterial({color:roadsterSpec.paint,roughness:.33,metalness:.33,clearcoat:.68,clearcoatRoughness:.20,side:T.DoubleSide});
 const metal=new T.MeshStandardMaterial({vertexColors:true,roughness:.38,metalness:.45});
 const lamp=new T.MeshStandardMaterial({color:0xeae6dd,emissive:0xffe3b5,emissiveIntensity:.54,roughness:.35,side:T.DoubleSide});
 const tail=new T.MeshStandardMaterial({color:0xe64828,emissive:0xf32716,emissiveIntensity:.7,side:T.DoubleSide});
 const body=new Parts(),machined=new Parts(),panels=new Parts(),lens=new Parts(),rearLamp=new Parts(),fork=new Parts(),frontPaint=new Parts(),mirrors=new Parts(),satellite=new Parts();
 const allMetal=0x87939a,cast=0x525b62,bikeDark=0x252931;
 // Split finishes on the same batches: anodized controls, satin engine,
 // polished fasteners and painted shell, without adding per-part draw calls.
 const brushed=0xb1b9b8,darkAlloy=0x3e454a;
 // Small mechanical details remain in the existing material batches.
 const disc=(parts:Parts,r:number,t:number,x:number,y:number,z:number,c:number,n=14)=>
  parts.add(new T.CylinderGeometry(r,r,t,n).rotateZ(Math.PI/2),c,x,y,z);
 const droppedArc=(parts:Parts,r:number,width:number,from:number,to:number,n:number,y:number,z:number,color:number)=>{
  for(let i=0;i<n;i++){
   const u=from+(to-from)*i/n,v=from+(to-from)*(i+1)/n;
   const p=(x:number,t:number):P=>[x,y+r*Math.cos(t),z+r*Math.sin(t)];
   parts.panel(color,p(-width/2,u),p(-width/2,v),p(width/2,v),p(width/2,u));
  }
 };
 // Keep the axle and mudguard fixed while matching the nominal bar/visor
 // height and the approximate 26-degree fork centerline. The same smooth
 // mapping is applied to the shell, lens, grip assembly and light mount.
 const fitFrontPoint=(x:number,y:number,z:number):P=>{
  const u=Math.min(1,Math.max(0,(y-.35)/.45)),t=u*u*(3-2*u);
  return [x,y-.155*t,z+.083*t];
 };
 const fitFront=(g:T.BufferGeometry)=>{
  const pos=g.attributes.position,norm=g.attributes.normal;
  for(let i=0;i<pos.count;i++){
   const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),u=Math.min(1,Math.max(0,(y-.35)/.45)),d=6*u*(1-u)/.45;
   pos.setXYZ(i,...fitFrontPoint(x,y,z));
   // Inverse-transpose of the height/shear Jacobian preserves the original
   // smooth/faceted normal choices, unlike recomputing merged flat normals.
   if(norm){const nx=norm.getX(i),ny=(norm.getY(i)-.083*d*norm.getZ(i))/(1-.155*d),nz=norm.getZ(i),len=Math.hypot(nx,ny,nz)||1;norm.setXYZ(i,nx/len,ny/len,nz/len);}
  }
  pos.needsUpdate=true;if(norm)norm.needsUpdate=true;g.computeBoundingBox();g.computeBoundingSphere();return g;
 };
 // Original angular tank loft from the Xtreme 200R silhouette. A two-tone side
 // treatment stays visible behind the rider and does not bake a photo.
 const tankSections=[
  [-.516,.075,.052,.083],[-.456,.157,.112,.102],[-.363,.213,.154,.086],
  [-.241,.218,.159,.081],[-.100,.190,.136,.055],[.015,.140,.094,.014],[.121,.081,.049,-.012],
 ] as const;
 const tankPoint=(z:number,angle:number,scale=1):P=>{
  let index=tankSections.findIndex(p=>p[0]>=z);if(index<0)index=tankSections.length-1;
  const t=tankSections[Math.max(0,index-1)],u=tankSections[index],q=t[0]===u[0]?0:(z-t[0])/(u[0]-t[0]);
  return [Math.cos(angle)*(t[1]+(u[1]-t[1])*q)*scale,t[3]+(u[3]-t[3])*q+Math.sin(angle)*(t[2]+(u[2]-t[2])*q)*scale,z];
 };
 // A closed indexed loft shares vertex normals so the paint has a continuous
 // highlight. Only the smaller graphic panels use faceted surfaces.
 const loft=(parts:Parts,color:number,sections:readonly (readonly [number,number,number,number])[],segments=24)=>{
  const vertices:number[]=[],indices:number[]=[];
  for(const [z,rx,ry,y] of sections)for(let i=0;i<segments;i++){
   const a=i/segments*Math.PI*2;vertices.push(rx*Math.cos(a),y+ry*Math.sin(a),z);
  }
  for(let j=1;j<sections.length;j++)for(let i=0;i<segments;i++){
   const a=(j-1)*segments+i,b=(j-1)*segments+(i+1)%segments,c=j*segments+(i+1)%segments,d=j*segments+i;
   indices.push(a,b,c,a,c,d);
  }
  for(const e of [0,sections.length-1]){
   const center=vertices.length/3,[z,, ,y]=sections[e];vertices.push(0,y,z);
   for(let i=0;i<segments;i++){const a=e*segments+i,b=e*segments+(i+1)%segments;indices.push(center,e===0?b:a,e===0?a:b);}
  }
  const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setIndex(indices);g.computeVertexNormals();parts.add(g,color);
 };
 loft(panels,0xffffff,tankSections);
 for(const side of [-1,1]){
  const p=(z:number,v:number,offset=1.06)=>tankPoint(z,side===1?v:Math.PI-v,offset);
  const strip=(z1:number,z2:number,t1:number,t2:number,b1:number,b2:number,c:number,offset=1.06)=>{
   const front=[p(z1,t1,offset),p(z2,t2,offset),p(z2,b2,offset),p(z1,b1,offset)] as const;
   if(side===1)body.panel(c,...front);else body.panel(c,front[3],front[2],front[1],front[0]);
  };
  for(let j=1;j<tankSections.length-1;j++){
   const z=tankSections[j-1][0]+.005,next=tankSections[j][0]+.005;
   strip(z,next,.02,.02,-.89,-.89,0x141619,1.04);
  }
  // Bold silver slash above the black knee panel, with tapered rear point.
  strip(-.453,-.108,.07,.30,-.12,.17,0x9fa5a8,1.075);
  // Stylised original X-treme lettering follows the curved tank; no texture
  // or manufacturer logo file is downloaded or embedded.
  const strokes=[[[0,0,1,1],[0,1,1,0]],[[0,1,1,1],[.5,1,.5,0]],[[0,0,0,1],[0,1,.85,1],[.85,1,.85,.55],[.85,.55,0,.55],[.4,.55,1,0]],[[0,1,0,0],[0,1,1,1],[0,.5,.8,.5],[0,0,1,0]],[[0,0,0,1],[0,1,.5,.43],[.5,.43,1,1],[1,1,1,0]],[[0,1,0,0],[0,1,1,1],[0,.5,.8,.5],[0,0,1,0]]];
  for(let g=0;g<strokes.length;g++)for(const [x0,y0,x1,y1] of strokes[g]){
   const label=(x:number,y:number)=>{const z=(g*1.08+x+.23*y)*.047;return p(side===1?-.098-z:-.438+z,-.25+y*.60,1.072);};
   const A=label(x0,y0),B=label(x1,y1);
   body.bar(g===0?0xe4e9ea:0x171a1e,A,B,g===0?.007:.004,4);
  }
  // Angular radiator/tank extensions are part of the naked-bike bodywork.
  const tri=(parts:Parts,c:number,a:P,b:P,d:P)=>{
   if(side===1)parts.panel(c,a,b,d,d);else parts.panel(c,d,b,a,a);
  };
  tri(panels,0xffffff,[side*.174,.175,-.46],[side*.223,.055,-.27],[side*.124,-.204,-.396]);
  tri(panels,0xffffff,[side*.124,-.204,-.396],[side*.133,-.142,-.505],[side*.174,.175,-.46]);
  tri(body,0x16191d,[side*.224,.050,-.264],[side*.181,-.145,-.172],[side*.126,-.205,-.397]);
  tri(body,0xa4aaa9,[side*.226,.047,-.269],[side*.183,-.096,-.187],[side*.180,-.137,-.175]);
  // Low black side shrouds and scarlet pointed tail flank.
  const A:P=[side*.160,.018,.072],B:P=[side*.178,.025,.257],C:P=[side*.147,-.11,.371],D:P=[side*.135,-.157,.153];
  if(side===1)body.panel(0x161a1e,A,B,C,D);else body.panel(0x161a1e,D,C,B,A);
  const E:P=[side*.159,.037,.285],F:P=[side*.148,.047,.555],G:P=[side*.095,.024,.785],H:P=[side*.109,-.058,.610];
  if(side===1)panels.panel(0xffffff,E,F,G,H);else panels.panel(0xffffff,H,G,F,E);
 }
 machined.add(new T.CylinderGeometry(.047,.047,.017,18),0xa2abaf,0,.242,-.245);
 body.add(new T.CylinderGeometry(.035,.035,.019,14),0x464f54,0,.2395,-.245);
 body.box(0x9fa7a7,0,.2495,-.245,.041,.005,.012);
 body.bands(0x242629,[[-.075,.260,.075,.740,.068],[.001,.312,.072,.774,.080],[.041,.271,.091,.760,.070]]);
 for(const s of [-1,1]){
  body.ellipsoid(0x191c20,s*.179,.068,-.099,.038,.113,.246,12,6);

  body.ellipsoid(0x111817,s*.165,-.044,.355,.029,.108,.244,14,7);
  body.box(0x8c9187,s*.171,-.065,.323,.016,.015,.096,0,s*.03);
  body.bar(bikeDark,[s*.136,.23,-.466],[s*.138,-.365,-.22],.027);
  body.bar(bikeDark,[s*.138,-.365,-.22],[s*.152,-.295,.42],.027);
  body.box(cast,s*.132,-.355,.439,.045,.072,.467,-.07);
  body.bar(0x333a3d,[s*.132,-.327,.227],[s*.132,-.38,.669],.027);
  body.bar(bikeDark,[s*.160,-.235,.251],[s*.266,-.231,.251],.016);
  body.box(0x888b87,s*.264,-.237,.262,.101,.025,.057);

 }
 // Central monoshock: sprung linkage under the single stepped saddle.
 body.bar(0x666d70,[0,.005,.274],[0,-.387,.494],.037,12);
 body.bar(0xa0aaac,[0,-.248,.410],[0,-.410,.504],.020,12);
 const mono=[];
 for(let j=0;j<=42;j++){const t=j/42,a=t*Math.PI*14;mono.push(new T.Vector3(.050*Math.cos(a),-.040-.260*t,.303+.151*t+.045*Math.sin(a)));}
 body.add(new T.TubeGeometry(new T.CatmullRomCurve3(mono),42,.009,6,false),0xb32125);
 // Rear hugger, raised tail assembly, and textured single-piece stepped seat.
 droppedArc(body,.337,.146,-.72,.80,16,-.513,.669,0x25292d);
 body.bands(0x222629,[[-.095,.256,.090,.758,.065],[-.059,.305,.085,.741,.068],[-.031,.251,.125,.710,.065]]);
 loft(body,0x272b2e,[
  [.075,.068,.021,-.050],[.139,.125,.037,-.062],[.240,.145,.044,-.069],
  [.331,.142,.053,-.051],[.455,.131,.075,-.009],[.580,.121,.073,.035],
  [.699,.100,.046,.063],[.761,.043,.018,.066]
 ],20);
 // Tail trim supports the split passenger rails, with no floating pieces.
 for(const side of [-1,1]){
  body.bar(0x23262a,[side*.129,.008,.506],[side*.139,.105,.553],.013,7);
  body.bar(0x23262a,[side*.139,.105,.553],[side*.116,.121,.716],.014,8);
  body.bar(0x23262a,[side*.116,.121,.716],[side*.109,.041,.751],.012,7);
 }
 body.ellipsoid(0x262a2d,0,-.365,-.100,.350,.300,.399,14,7);
 loft(body,0x262a2d,[[-.365,.047,.015,-.571],[-.295,.121,.048,-.583],[-.025,.153,.065,-.590],[.116,.117,.048,-.573],[.185,.052,.025,-.548]],8);
 body.ellipsoid(0x242729,0,-.160,-.233,.245,.298,.270,12,6);
 for(let j=0;j<8;j++){
  body.box(j%2?0x3e4649:0x687276,0,-.275+j*.029,-.224,.271,.009,.232,.07);
 }
 for(const sign of [-1,1]){
  body.add(new T.CylinderGeometry(.112,.108,.018,20).rotateZ(Math.PI/2),darkAlloy,sign*.169,-.360,-.084);
  machined.add(new T.CylinderGeometry(.082,.077,.022,18).rotateZ(Math.PI/2),0x55595c,sign*.180,-.360,-.084);
  for(let j=0;j<5;j++){
   const a=j*2*Math.PI/5;
   machined.add(new T.CylinderGeometry(.009,.009,.011,7).rotateZ(Math.PI/2),0x494f51,sign*.194,-.360+.068*Math.cos(a),-.084+.068*Math.sin(a));
  }
 }
 machined.add(new T.CylinderGeometry(.078,.074,.055,14).rotateZ(Math.PI/2),allMetal,.173,-.388,-.095);
 // Air-cooled carburetted single: compact intake bell, rubber boot and
 // metallic float-bowl near the rear of the cylinder, not a liquid radiator.
 machined.add(new T.CylinderGeometry(.036,.029,.070,10).rotateX(Math.PI/2),0x66706e,0,-.086,.105);
 body.bar(0x252a2a,[0,-.086,.137],[0,-.098,.205],.033,8);
 body.box(0x77807b,.027,-.127,.105,.046,.027,.044);
 // Foot controls and small reservoir, folded side stand and left saree guard
 // are modeled fittings in the existing body batches. No collision changes.
 for(const side of [-1,1]){
  body.bar(0x656b68,[side*.177,-.276,.16],[side*.213,-.292,.015],.008,6);
  body.box(0x3c4341,side*.218,-.292,.015,.055,.019,.027);
 }
 body.box(0xced1b8,.156,-.060,.205,.043,.071,.036);
 body.box(0x262c2d,.156,-.023,.205,.046,.014,.040);
 body.bar(0x363d40,[.155,-.092,.205],[.142,-.267,.214],.004,5);
 body.bar(0x41484a,[-.163,-.346,.097],[-.188,-.573,.358],.013,7);
 body.box(0x424b49,-.188,-.573,.358,.044,.022,.074);
 for(const [a,b] of [[[-.150,-.15,.405],[-.150,-.37,.712]],[[-.150,-.246,.43],[-.150,-.36,.825]],[[-.150,-.37,.712],[-.150,-.36,.825]],[[-.150,-.36,.825],[-.150,-.09,.624]]] as [P,P][])body.bar(0x353a3c,a,b,.009,6);
 // Rear caliper attaches beside the fixed swingarm (not to the rotating
 // wheel/rotor); keep the existing suspension and draw-call budget.
 body.box(0x626864,.089,roadsterSpec.rearRadius-.82+.078,roadsterSpec.wheelbase/2+.050,.047,.070,.057,0,0,-.16);
 disc(body,.009,.012,.114,roadsterSpec.rearRadius-.82+.064,roadsterSpec.wheelbase/2+.050,0x9ba39d,6);
 // Chain run and compact lower guard on the left, above the swingarm.
 for(const [y0,y1] of [[-.26,-.392],[-.43,-.597]]){
  body.bar(0x131615,[-.141,y0,.094],[-.148,y1,.67],.012,5);
  for(let k=0;k<15;k++){
   const t=(k+.5)/15;
   body.box(k%2?0x737873:0x444946,-.154,y0+(y1-y0)*t,.094+.576*t,.009,.016,.014,-.21);
  }
 }
 body.bar(0x313a3b,[-.141,-.234,.185],[-.146,-.373,.655],.019,6);
 disc(body,.058,.024,-.183,-.334,-.005,0x454e50,13);
 disc(body,.034,.032,-.192,-.334,-.005,0x84908d,10);
 // Ribbed black heat shield and brushed bands separate the exhaust from the frame.
 body.add(new T.CylinderGeometry(.073,.065,.086,10).rotateX(Math.PI/2),0x3b4249,-.214,-.283,.561);
 // Exposed header curves around the cylinder and under the low crankcase,
 // then rises into the existing right-hand upswept exhaust.
 const header:P[]=[[.103,-.113,-.254],[.165,-.238,-.351],[.182,-.420,-.337],[.200,-.516,-.112],[.207,-.472,.192],[.211,-.303,.34]];
 for(let i=1;i<header.length;i++)body.bar(0x424b4d,header[i-1],header[i],.029,8);
 body.bar(0x242b30,[.211,-.303,.34],[.240,-.226,.825],.059,15);
 machined.bar(0x697479,[.238,-.242,.737],[.240,-.226,.824],.060,15);
 machined.add(new T.CylinderGeometry(.046,.038,.018,16).rotateX(Math.PI/2),0x626d6f,.240,-.226,.831);
 body.add(new T.CircleGeometry(.027,14),0x111716,.240,-.226,.841);
 body.bar(0x515959,[.263,-.278,.385],[.288,-.238,.729],.019,8);
 for(let i=0;i<5;i++){
  const z=.435+i*.055,t=(z-.385)/.344;
  body.box(0x222a2b,.278+t*.016,-.271+.039*t,z,.009,.017,.030,-.12);
 }
 body.box(bikeDark,0,-.066,.818,.218,.163,.044,-.28);
 // Tapered, long mudguard/plate carrier behind the back tyre; the nominal
 // overall length includes this rear extension rather than just the tyres.
 const mudguardRings=[[-.038,.164,.800],[-.126,.208,.980],[-.275,.184,1.096]] as const;
 for(let i=1;i<mudguardRings.length;i++){
  const [ay,aw,az]=mudguardRings[i-1],[by,bw,bz]=mudguardRings[i];
  const A:P=[-aw/2,ay,az],B:P=[aw/2,ay,az],C:P=[bw/2,by,bz],D:P=[-bw/2,by,bz];
  body.panel(bikeDark,A,B,C,D);body.panel(0x171b1d,D,C,B,A);
  body.panel(bikeDark,[A[0],A[1]-.019,A[2]],A,D,[D[0],D[1]-.019,D[2]]);
  body.panel(bikeDark,B,[B[0],B[1]-.019,B[2]],[C[0],C[1]-.019,C[2]],C);
 }
 body.box(0xf0e8ce,0,-.14,1.028,.158,.090,.011,-.23);
 body.box(0x324247,-.061,-.14,1.036,.023,.075,.005,-.23);
 for(let i=0;i<5;i++){
  body.box(0x444b47,-.031+i*.019,-.126,1.035,.012,.003,.002,-.23);
  body.box(0x444b47,-.031+i*.019,-.145,1.031,.010,.003,.002,-.23);
 }
 body.bands(0x25292b,[[-.055,.216,.306,.810,.035],[.031,.249,.435,.825,.040],[.080,.219,.580,.803,.037]]);
 for(const side of [-1,1]){
  const a:P=[side*.117,.056,.567],b:P=[side*.119,-.022,.455],c:P=[side*.096,.011,.770],d:P=[side*.083,.067,.785];
  if(side>0)panels.panel(0xffffff,a,b,c,d);else panels.panel(0xffffff,d,c,b,a);
 }
 rearLamp.panel(0xffffff,[-.111,.045,.835],[.111,.045,.835],[.104,.089,.797],[-.104,.089,.797]);
 rearLamp.panel(0xffffff,[-.111,.045,.835],[-.070,.017,.818],[.070,.017,.818],[.111,.045,.835]);
 body.bar(0x28292c,[-.090,.075,.812],[.090,.075,.812],.003,5);

 body.box(0x707874,0,-.097,1.032,.161,.009,.022,-.23);
 for(const s of [-1,1]){
  body.bar(bikeDark,[s*.066,-.077,.818],[s*.178,-.07,.852],.014);
  body.ellipsoid(0xe69842,s*.178,-.07,.856,.068,.041,.060,8,4);
  body.add(new T.TorusGeometry(.022,.003,4,12).scale(1,.77,1),0x4b4c3b,s*.178,-.07,.879);
  fork.bar(bikeDark,[s*.085,-.004,0],[s*.108,.424,.205],.030,9);
  fork.bar(0xb3c0c8,[s*.105,.201,.10],[s*.139,.829,.246],.021,10);
  fork.bar(0x414c50,[s*.086,.710,.22],[s*.301,.912,.258],.014);
  mirrors.bar(0x838f9a,[s*.292,.897,.253],[s*.377,1.095,.275],.012);
  mirrors.ellipsoid(0x9dadb0,s*.390,1.117,.277,.147,.081,.037,10,5);
  mirrors.ellipsoid(0x1d2227,s*.389,1.117,.296,.153,.086,.031,10,5);
  fork.bar(bikeDark,[s*.286,.895,.26],[s*.374,.911,.274],.023,9);
  fork.bar(0x838d91,[s*.108,.719,.14],[s*.222,.725,.092],.014);
  fork.ellipsoid(0xe5ab61,s*.228,.725,.090,.074,.05,.050,8,5);
  fork.bar(0x90948d,[s*.287,.905,.236],[s*.3855,.872,.201],.008,6);
  fork.bar(0x2f383b,[s*.103,.245,.107],[s*.126,.440,.184],.006,5);
  fork.bar(0x2f383b,[s*.126,.440,.184],[s*.092,.641,.196],.006,5);
  for(const dy of [.56,.657])fork.box(0x505858,s*.120,dy,.224,.073,.019,.059,0,0,s*.09);
 }
 // Xtreme angular halogen reflector with the two separate LED pilot lamps.
 // Front axis -Z, local axle-relative heights.
 const shellFront:P[]=[[-.104,.663,-.037],[-.138,.762,.004],[-.092,.826,.061],[.092,.826,.061],[.138,.762,.004],[.104,.663,-.037]];
 const shellBack:P[]=shellFront.map(([x,y,z])=>[x*.83,y+.003,z+.145]);
 for(let j=0;j<shellFront.length;j++){
  const k=(j+1)%shellFront.length;
  frontPaint.panel(0xffffff,shellFront[j],shellFront[k],shellBack[k],shellBack[j]);
 }
 // Black brow, lens and six reflector facets; face normals point forward.
 const rim:P[]=[[-.094,.674,-.044],[-.118,.753,-.014],[-.073,.790,.016],[.073,.790,.016],[.118,.753,-.014],[.094,.674,-.044]];
 for(let i=0;i<rim.length;i++){const j=(i+1)%rim.length;fork.panel(0x151b20,shellFront[i],shellFront[j],rim[j],rim[i]);}
 const focus:P=[0,.736,-.059];
 fork.panel(0x15191e,[-.092,.826,.061],[-.078,.910,.125],[.078,.910,.125],[.092,.826,.061]);
 fork.panel(0x283238,[-.078,.910,.125],[-.092,.826,.061],[.092,.826,.061],[.078,.910,.125]);
 for(let i=0;i<rim.length;i++){
  const j=(i+1)%rim.length;lens.panel(i%2?0x9dabad:0xc6c8c1,rim[i],rim[j],focus,focus);
 }
 lens.ellipsoid(0xffffff,0,.731,-.063,.045,.036,.020,10,5);
 for(const side of [-1,1]){
  const a:P=[side*.115,.787,.024],b:P=[side*.061,.811,.044],c:P=[side*.047,.793,.018],d:P=[side*.106,.770,-.004];
  if(side===1)lens.panel(0xffffff,a,b,c,d);else lens.panel(0xffffff,d,c,b,a);
 }
 // Caliper travels with the steering carrier, not with the spinning rotor.
 fork.box(0x646864,.081,.105,.056,.054,.087,.060,0,0,-.21);
 for(const yy of [.081,.121])disc(fork,.009,.012,.110,yy,.059,0xa0a39b,7);
 fork.add(new T.CylinderGeometry(.066,.064,.033,24),0x22282e,-.045,.832,.245,.22);
 fork.ellipsoid(0x4b5156,-.045,.850,.248,.107,.027,.100,16,8);
 fork.box(0x26323a,.055,.840,.253,.098,.026,.078,.22);
 fork.box(0xc2d4d2,.055,.854,.254,.076,.005,.049,.22);
 fork.box(0x516b73,.055,.858,.260,.044,.004,.019,.22);
 // Slim curved front mudguard tracks the wheel rather than covering spokes.
 const fender=(x:number,r:number,i:number):P=>{
  const a=-.91+i*(1.68/18);return [x,Math.cos(a)*r,Math.sin(a)*r];
 };
 for(let segment=0;segment<18;segment++){
  for(let strip=0;strip<5;strip++){
   const x=-.079+strip*.0316,next=x+.0316,r=.325-(Math.abs(strip-2)*.001);
   frontPaint.panel(0xffffff,
    fender(x,r,segment),fender(next,r,segment),fender(next,r,segment+1),fender(x,r,segment+1));
  }
 }
 droppedArc(fork,.324,.121,.70,1.37,9,0,0,0x25292d);
 for(const [i,holder] of [front,rear].entries()){
  const wheel=new Parts(),w=i===0?.100:.130,radius=i===0?roadsterSpec.frontRadius:roadsterSpec.rearRadius;
  // Road tyre: pinched bead, flatter running surface and radiused shoulders.
  const tyre=[[.239,-.38],[.251,-.46],[.277,-.50],[.306,-.46],[.322,-.31],[.326,-.12],[.326,.12],[.322,.31],[.306,.46],[.277,.50],[.251,.46],[.239,.38]]
   .map(([r,x])=>new T.Vector2(r/0.326*radius,x*w));
  wheel.add(new T.LatheGeometry(tyre,28).rotateZ(-Math.PI/2),RUBBER);
  const rimProfile=[[.212,-.023],[.239,-.029],[.247,-.020],[.247,.020],[.239,.029],[.212,.023]]
   .map(([r,x])=>new T.Vector2(r*.216/.247,x));
  wheel.add(new T.LatheGeometry(rimProfile,26).rotateZ(-Math.PI/2),0x252a2e);
  const tread=(u:number,t:number):P=>[u*w,(radius+.0009)*Math.cos(t),(radius+.0009)*Math.sin(t)];
  for(let j=0;j<16;j++){
   const t=j*Math.PI/8;
   for(const s of [-1,1]){
    const u=s*.08,v=s*.20,mt=t+s*.055,shade=0x101718;
    const A=tread(u,t),B=tread(u,t+.017),C=tread(v,mt+.017),D=tread(v,mt);
    if(s>0)wheel.panel(shade,A,B,C,D);else wheel.panel(shade,D,C,B,A);
   }
  }
  wheel.add(new T.CylinderGeometry(.066,.066,w+.027,14).rotateZ(Math.PI/2),0x414749);
  for(let j=0;j<5;j++){
   const a=(j*2*Math.PI/5)+.14,m=Math.sin(a),n=Math.cos(a);
   const p=(r:number,d:number,x:number):P=>[x,m*r*.88+n*d,n*r*.88-m*d];
   for(const side of [-1,1]){
    const inner=side*.006,outer=side*.025;
    wheel.panel(0x34383b,p(.05,inner-.007,-.007),p(.225,outer-.005,-.007),p(.223,outer+.005,-.004),p(.075,inner+.007,-.004));
    wheel.panel(0x50575d,p(.075,inner+.007,.009),p(.223,outer+.005,.009),p(.225,outer-.005,.007),p(.05,inner-.007,.007));
    wheel.bar(0x39454a,p(.05,inner,0),p(.224,outer,0),.006,5);
   }
  }
  const rotorSide=i===0?.057:.081;
  wheel.add(new T.RingGeometry(i===0?.091:.075,i===0?.138:.110,28).rotateY(Math.sign(rotorSide)*Math.PI/2),0x7b8383,rotorSide);
  // Carrier ribs and bolts preserve the gap between the hub and brake track.
  for(let j=0;j<5;j++){
   const a=j*Math.PI*2/5, c=Math.cos(a),d=Math.sin(a),x=rotorSide*.985;
   wheel.bar(0x46545a,[x,c*.057,d*.057],[x,c*.112,d*.112],.011,5);
   disc(wheel,.008,.007,rotorSide*1.06,c*.077,d*.077,0x98a49e,6);
  }
  for(let j=0;j<9;j++){
   const phase=j*Math.PI*2/9;
   wheel.add(new T.CircleGeometry(.008,7).rotateY(Math.sign(rotorSide)*Math.PI/2),0x252d31,rotorSide*1.04,Math.cos(phase)*(i===0?.115:.094),Math.sin(phase)*(i===0?.115:.094));
  }
  wheel.add(new T.TorusGeometry(.217,.0024,4,36).rotateY(Math.PI/2),0x383d40,Math.sign(rotorSide)*w*.59);
  disc(wheel,.075,.013,i===0?.062:.087,0,0,0x454f56,12);
  if(i){
   wheel.add(new T.RingGeometry(.079,.107,26).rotateY(-Math.PI/2),0x747c76,-.080);
   for(let k=0;k<18;k++){
    const a=k*Math.PI/9;
    wheel.box(0x666e68,-.080,Math.cos(a)*.107,Math.sin(a)*.107,.013,.012,.014,a);
   }
  }
  const rotor=new T.Group();rotor.name=(i===0?'Front':'Rear')+' rotating wheel';
  rotor.add(new T.Mesh(wheel.build(),finish));holder.add(rotor);
 }
 satellite.ellipsoid(0x2b393e,0,.589,.233,.481,.651,.378,15,7);
 satellite.ellipsoid(0x35434a,0,.59,.383,.311,.453,.110,13,8);
 satellite.ellipsoid(0x53636b,0,.595,.432,.088,.048,.016,9,5);
 satellite.ellipsoid(0x20272b,0,.978,.021,.334,.365,.348,18,10);
 satellite.ellipsoid(0x465966,0,1.105,.027,.253,.114,.284,12,5);
 satellite.ellipsoid(0x43667a,0,1.008,-.113,.312,.145,.124,12,6);
 satellite.bar(0x76868a,[-.080,.983,-.164],[.080,.983,-.164],.004,6);
 satellite.box(0x657278,0,.908,-.182,.101,.020,.013);
 satellite.box(0x303e42,0,.909,-.190,.061,.008,.008);
 satellite.bar(0x535b59,[-.085,1.122,.095],[.085,1.122,.095],.004,6);
 for(const s of [-1,1]){
  satellite.ellipsoid(0x1a2223,s*.158,.999,-.037,.034,.075,.071,9,4);
  satellite.ellipsoid(0x7d8581,s*.174,.999,-.037,.012,.035,.033,8,4);
 }
 satellite.ellipsoid(0x182229,0,.902,-.075,.306,.15,.221,11,6);
 for(const s of [-1,1]){
  satellite.bar(0x34404b,[s*.199,.742,.131],[s*.251,.557,-.087],.067);
  satellite.bar(0x34404b,[s*.251,.557,-.087],[s*.296,.435,-.441],.056);
  satellite.bar(0x3e4b50,[s*.296,.435,-.441],[s*.329,.405,-.563],.043);
  satellite.ellipsoid(0x222626,s*.333,.408,-.559,.100,.071,.110,12,6);
  satellite.ellipsoid(0x768989,s*.292,.532,-.168,.023,.047,.054,8,5);
  satellite.ellipsoid(0x879297,s*.147,.992,-.102,.030,.062,.083,10,6);
  satellite.bar(0x232a2d,[s*.177,.205,.284],[s*.222,.098,.29],.076);
 }
 const riderGeo=satellite.build();riderGeo.translate(0,-.20,-.035);
 const engineTrim=new T.Mesh(machined.build(),metal);
 engineTrim.name='Brushed powertrain, fuel cap and tail bezel';
 const chassis=new T.Mesh(body.build(),finish);chassis.name='Motorcycle chassis and bodywork';
 const painted=new T.Mesh(panels.build(),paint);painted.name='Painted tank and tail shrouds';
 const rider=new T.Mesh(riderGeo,finish);rider.name='Rider body';
 const tailLens=new T.Mesh(rearLamp.build(),tail);tailLens.name='LED tail lamp';
 root.add(chassis,painted,rider,tailLens,engineTrim,front,rear);
 root.userData.detail='xtreme-200r-close';
 root.userData.model='Hero Xtreme 200R';

 const forkGeometry=fitFront(fork.build()),mirrorGeometry=fitFront(mirrors.build());
 const forkBounds=forkGeometry.boundingBox!.clone(),steeringGeometry=mergeGeometries([forkGeometry,mirrorGeometry]);
 forkGeometry.dispose();mirrorGeometry.dispose();if(!steeringGeometry)throw Error('Unable to assemble steering model');steeringGeometry.computeBoundingBox();steeringGeometry.computeBoundingSphere();
 // The manufacturer's nominal width/height reference excludes mirrors/rider
 // in this modeled envelope; retain the actual pre-merge bounds for tests.
 const steering=new T.Mesh(steeringGeometry,finish);steering.name='Steering assembly and mirrors';steering.userData.nominalBounds=forkBounds;
 const headlamp=new T.Mesh(fitFront(lens.build()),lamp);headlamp.name='Halogen reflector and pilot lamps';
 const frontPanel=new T.Mesh(fitFront(frontPaint.build()),paint);frontPanel.name='Front mudguard and headlight shell';
 front.add(steering,headlamp,frontPanel);
 front.position.set(0,roadsterSpec.frontRadius-.82,-roadsterSpec.wheelbase/2);
 rear.position.set(0,roadsterSpec.rearRadius-.82,roadsterSpec.wheelbase/2);
 const legs:T.Mesh[]=[];
 for(const s of [-1,1]){
  const leg=new Parts();
  leg.ellipsoid(0x273139,0,0,0,.146,.468,.160,11,7);
  leg.ellipsoid(0x1c242b,0,-.191,-.053,.128,.119,.273,10,6);
  const mesh=new T.Mesh(leg.build(),finish);mesh.position.set(s*.219,-.112,.24);mesh.rotation.x=-.58;
  legs.push(mesh);root.add(mesh);
 }
 const headlightMount=new T.Object3D();headlightMount.position.set(...fitFrontPoint(0,.736,-.061));front.add(headlightMount);
 return {root,front,rear,headlightMount,lamp,wheels:[front.children[0],rear.children[0]] as [T.Group,T.Group],paint,tail,legs};
}
