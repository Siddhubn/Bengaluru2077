import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const METRO_CAR_COUNT=6;
export const METRO_CAR_PITCH=20.85;
export const METRO_CONSIST_LENGTH=5*METRO_CAR_PITCH+21.05;
export type MetroLine='purple'|'green'|'yellow';
export type MetroCarPose={x:number;y:number;z:number;yaw:number;pitch?:number;visible?:boolean};
export type MetroTrainPose={line:MetroLine;cars:readonly (MetroCarPose|null)[];lights?:boolean};
type Family='beml'|'yellow';
type Pt=[number,number,number];
const linePaint:Record<MetroLine,number>={purple:0xbc3181,green:0x278c55,yellow:0xefbf36};
const silver=0xb7c1c5,steel=0x8799a0,bright=0xd1d8d5,black=0x161f26,glass=0x2e495a,shadow=0x4e6067;
const white=0xfff6db,red=0xf54d42,amber=0xe8ac62;
const W=1.44,carEnd=10.17;
const empty=()=>new T.BufferGeometry();

class Parts{
 private readonly parts:T.BufferGeometry[]=[];
 add(g:T.BufferGeometry,c:number){
  const shape=g.index?g.toNonIndexed():g;
  if(shape!==g)g.dispose();
  shape.deleteAttribute('uv');
  const tint=new T.Color(c),n=shape.attributes.position.count,colors=new Float32Array(n*3);
  for(let i=0;i<n;i++){colors[3*i]=tint.r;colors[3*i+1]=tint.g;colors[3*i+2]=tint.b;}
  shape.setAttribute('color',new T.BufferAttribute(colors,3));this.parts.push(shape);
 }
 box(c:number,x:number,y:number,z:number,w:number,h:number,d:number){
  this.add(new T.BoxGeometry(w,h,d).translate(x,y,z),c);
 }
 disk(c:number,r:number,x:number,y:number,z:number,rim=12){
  this.add(new T.CircleGeometry(r,rim).translate(x,y,z),c);
 }
 panel(c:number,a:Pt,b:Pt,d:Pt,e:Pt){
  const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute([...a,...b,...d,...a,...d,...e],3));
  g.computeVertexNormals();this.add(g,c);
 }
 axle(c:number,x:number,y:number,z:number,r:number,thick:number,n=12){
  this.add(new T.CylinderGeometry(r,r,thick,n).rotateZ(Math.PI*.5).translate(x,y,z),c);
 }
 build(){
  if(!this.parts.length)return empty();
  const g=mergeGeometries(this.parts,false);
  for(const o of this.parts)o.dispose();
  if(!g)throw new Error('Unable to merge Namma Metro car artwork');
  g.computeBoundingBox();g.computeBoundingSphere();return g;
 }
}
// Y/half-width at a longitudinal slice. The rolled roof, chamfered shoulders,
// narrow underside and raised floor are part of the silhouette, not textures.
const section=[ [.755,.94],[.936,1.28],[1.087,1.418],[1.39,W],[2.76,W],[3.16,1.357],[3.43,1.169],[3.547,.895] ] as const;
function ribPoints(z:number){
 const a=section.map(([y,w])=>[-w,y,z] as Pt),b=section.slice().reverse().map(([y,w])=>[w,y,z] as Pt);
 return [...a,...b];
}
function drawShell(b:Parts,a:number,z:number){
 const A=ribPoints(a),B=ribPoints(z);
 for(let i=0;i<A.length;i++){
  const j=(i+1)%A.length;
  const y=(A[i][1]+A[j][1])*.5;
  const c=y>3.42?0xc4d0d1:y>2.78?bright:y<1.10?steel:silver;
  b.panel(c,A[i],B[i],B[j],A[j]);
 }
}
function outline(b:Parts,side:number,y:number,z:number,w:number,h:number,t:number,c:number){
 const x=side*(W+.007);
 b.panel(c,[x,y-h*.5,z-w*.5],[x,y-h*.5,z+w*.5],[x,y+h*.5,z+w*.5],[x,y+h*.5,z-w*.5]);
 if(t>0){
  const p=side*(W+.011);
  b.panel(0x536e77,[p,y+h*.40,z-w*.47],[p,y+h*.40,z+w*.47],[p,y+h*.49,z+w*.47],[p,y+h*.49,z-w*.47]);
 }
}
function doorFace(b:Parts,c:number,x:number,y:number,z:number,h:number,d:number){
 b.panel(c,[x,y-h*.5,z-d*.5],[x,y-h*.5,z+d*.5],[x,y+h*.5,z+d*.5],[x,y+h*.5,z-d*.5]);
}
function paintSide(a:Parts,s:number,min:number,max:number,y:number,h:number){
 const x=s*(W+.014);
 a.panel(0xffffff,[x,y,min],[x,y,max],[x,y+h,max],[x,y+h,min]);
}
function passengerSides(b:Parts,paint:Parts,cab:boolean,family:Family){
 const max=cab?8.49:10.03,min=-10.05;
 const doors=cab?[-7.63,-2.70,2.07,6.47]:[-7.58,-2.53,2.53,7.58];
 const lightStrip=family==='yellow';
 for(const s of [-1,1]){
  paintSide(paint,s,min,max,lightStrip?1.181:1.302,lightStrip?.207:.170);
  if(lightStrip)doorFace(b,0x353f47,s*(W+.003),2.235,(min+max)*.5,1.106,max-min);
  for(const z of doors){
   outline(b,s,1.938,z,1.498,1.72,0,shadow);
   for(const f of [-1,1]){
    doorFace(b,0xaebcbf,s*(W+.017),1.934,z+f*.344,1.670,.674);
    if(lightStrip)doorFace(b,0x343f48,s*(W+.018),2.242,z+f*.344,1.034,.674);
    doorFace(b,black,s*(W+.025),2.269,z+f*.362,.825,.445);
    doorFace(b,glass,s*(W+.031),2.270,z+f*.362,.753,.386);
    doorFace(b,0x526d77,s*(W+.037),2.567,z+f*.362,.075,.376);
   }
   doorFace(b,black,s*(W+.031),1.952,z,1.65,.018);
   b.box(0x8e9995,s*(W+.016),1.098,z,.015,.033,1.36);
   b.box(0xcfc293,s*(W+.020),2.873,z,.013,.041,.29);
   // Stripe continues across both sliding door leaves.
   for(const f of [-1,1]){
    const x=s*(W+.038),a=z+f*.344-.329,d=z+f*.344+.329,y=lightStrip?1.181:1.302,h=lightStrip?.207:.170;
    paint.panel(0xffffff,[x,y,a],[x,y,d],[x,y+h,d],[x,y+h,a]);
   }
  }
  const spans=[min-.75,...doors,max+.70];
  for(let j=1;j<spans.length;j++){
   const a=Math.max(min+.19,spans[j-1]+.79),d=Math.min(max-.18,spans[j]-.79);
   if(d-a<.38)continue;
   const count=d-a>2.84?2:1,pitch=(d-a)/count;
   for(let i=0;i<count;i++){
    const z=a+pitch*(i+.5),length=pitch-.115;
    outline(b,s,2.245,z,length,.857,0,black);
    const p=s*(W+.012);
    b.panel(glass,[p,1.868,z-length*.456],[p,1.868,z+length*.456],[p,2.616,z+length*.456],[p,2.616,z-length*.456]);
    const q=s*(W+.015);
    b.panel(0x496475,[q,2.398,z-length*.456],[q,2.372,z+length*.456],[q,2.614,z+length*.456],[q,2.613,z-length*.456]);
   }
  }
  if(cab){
   const q=s*(W+.017);
   b.panel(black,[q,1.851,8.033],[q,1.851,8.80],[q,2.666,8.705],[q,2.666,8.033]);
   const p=s*(W+.020);
   b.panel(0x415d6b,[p,1.901,8.087],[p,1.901,8.731],[p,2.604,8.641],[p,2.604,8.087]);
  }
 }
}
function undercarriage(b:Parts){
 b.box(0x34424a,0,.617,0,2.285,.277,19.852);
 for(const z of [-6.72,6.72]){
  for(const side of [-1,1]){
   b.box(0x37444a,side*.765,.528,z,.297,.273,2.905);
   for(const step of [-1.085,1.085]){
    const p=z+step, x=side*.730;
    b.axle(0x273139,x,.423,p,.423,.15,12);
    b.add(new T.CircleGeometry(.270,11).rotateY(side*Math.PI*.5).translate(x+side*.086,.423,p),0x7a8587);
    b.box(shadow,x+side*.135,.455,p,.185,.207,.274);
   }
  }
  b.box(0x6a7070,0,.463,z,1.669,.252,.29);
 }
 for(const [x,z,w] of [[.64,.5,.57],[-.72,-.55,.63],[.57,-3.51,.48],[-.63,3.61,.55]])
  b.box(0x4c5960,x,.522,z,w,.421,2.06);
}
function roof(b:Parts,family:Family,cab:boolean){
 for(const z of [-4.35,3.95]){
  b.box(0xa1b0b6,0,3.680,z,1.700,.251,2.65);
  b.box(0x586a73,0,3.800,z,1.375,.063,2.19);
  for(let j=0;j<6;j++)
   b.box(0x879ba1,0,3.839,z-.825+j*.33,1.314,.017,.035);
 }
 b.box(0x899c9f,0,3.575,-.22,.632,.057,cab?17.21:18.31);
 if(family==='yellow'){
  b.box(0xc3cecb,0,3.682,cab?6.89:6.84,.39,.163,.61);
  b.box(0x515f66,0,3.787,cab?6.89:6.84,.292,.043,.367);
 }
}
function join(b:Parts,z:number){
 b.box(0x20282c,0,1.970,z,2.489,2.48,.14);
 b.box(0x445259,0,2.120,z-Math.sign(z)*.094,1.639,2.04,.23);
 b.box(0x202a30,0,2.120,z+Math.sign(z)*.119,1.585,1.928,.281);
 for(const s of [-1,1]){
  b.box(0x667274,s*.853,1.999,z+Math.sign(z)*.064,.08,1.79,.26);
 }
 b.box(0x59666c,0,.657,z+Math.sign(z)*.102,.510,.214,.343);
}
type CabMap=(x:number,y:number,offset:number)=>number;
type Row=readonly [number,number];
function cabPatch(b:Parts,fn:CabMap,color:number,rows:readonly Row[],out:number,colCount=10){
 for(let i=1;i<rows.length;i++){
  const [a,x]=rows[i-1],[z,w]=rows[i];
  for(let j=0;j<colCount;j++){
   const s=-1+2*j/colCount,t=-1+2*(j+1)/colCount;
   b.panel(color,[s*x,a,fn(s*x,a,out)],[t*x,a,fn(t*x,a,out)],[t*w,z,fn(t*w,z,out)],[s*w,z,fn(s*w,z,out)]);
  }
 }
}
const METRO_GLYPHS:Record<string,string>={
 N:'101111111111101',A:'010101111101101',M:'101111111101101',E:'111100110100111',
 T:'111010010010010',R:'110101110101101',O:'111101101101111',
};
function smallMetroText(b:Parts,w:number,y:number,fn:CabMap,c:number,depth:number,text='NAMMA METRO'){
 const scale=w/(text.length*4-1),h=scale;
 for(let i=0;i<text.length;i++)for(let k=0;k<15;k++)if(METRO_GLYPHS[text[i]]?.[k]==='1'){
  const x=(4*i+k%3)*scale-w/2,v=y+(4-Math.floor(k/3))*h;
  b.panel(c,[x,v,fn(x,v,depth)],[x+scale*.85,v,fn(x+scale*.85,v,depth)],
   [x+scale*.85,v+h*.85,fn(x+scale*.85,v+h*.85,depth)],[x,v+h*.85,fn(x,v+h*.85,depth)]);
 }
}
function cabFront(b:Parts,paint:Parts,head:Parts,tail:Parts,family:Family){
 const a=family==='yellow';
 const nose:CabMap=(x,y,o)=>10.426-(a?.239:.08)*(y-.755)-(a?.286:.222)*Math.pow(Math.abs(x)/W,2.85)+o;
 const shape=section.map(([y,w])=>[y,w*.985] as Row);
 cabPatch(b,nose,silver,shape,0,12);
 for(const s of [-1,1]){
  for(let j=1;j<section.length;j++){
   const [y,w]=section[j-1],[t,u]=section[j];
   const dx=s*w*.985,ex=s*u*.985;
   b.panel(t>3.3?bright:silver,[s*w,y,8.49],[dx,y,nose(dx,y,0)],[ex,t,nose(ex,t,0)],[s*u,t,8.49]);
  }
  paint.panel(0xffffff,[s*(W+.014),a?1.181:1.302,8.465],[s*1.402,a?1.227:1.302,9.57],
   [s*1.394,a?1.442:1.472,9.67],[s*(W+.014),a?1.388:1.472,8.465]);
 }
 b.panel(bright,[-.895,3.547,8.48],[.895,3.547,8.48],[.882,3.547,nose(.882,3.547,0)],[-.882,3.547,nose(-.882,3.547,0)]);
 // Fleet-specific cab surrounds: BEML rounded broad magenta/green rim with
 // paired round headlamps; Titagarh-inspired raked mask and yellow cheeks.
 const ring:Row[]=a?[[.978,.554],[1.212,1.131],[1.780,1.334],[2.663,1.312],[3.145,1.10],[3.384,.738]]:
   [[1.014,.831],[1.123,1.185],[1.326,1.322],[2.745,1.337],[3.076,1.246],[3.318,.975],[3.422,.708]];
 const mask:Row[]=a?[[1.298,.709],[1.511,.968],[2.232,1.243],[2.801,1.119],[3.085,.965],[3.207,.673]]:
   [[1.204,.840],[1.291,1.149],[1.465,1.237],[2.743,1.258],[3.033,1.149],[3.213,.911]];
 const wnd:Row[]=a?[[1.886,.777],[2.031,1.098],[2.670,1.077],[2.925,.953],[3.033,.718]]:
   [[1.756,.944],[1.841,1.107],[2.675,1.115],[2.884,1.019],[2.998,.854]];
 if(a){
  cabPatch(b,nose,0xbec9cd,ring,.029,14);
  cabPatch(paint,nose,0xffffff,[[3.291,.872],[3.321,.818]],.042,10);
 }else cabPatch(paint,nose,0xffffff,ring,.029,14);
 cabPatch(b,nose,0x162128,mask,.065,14);
 cabPatch(b,nose,glass,wnd,.077,14);
 cabPatch(b,nose,0x4c6977,[[2.498,a?1.053:1.108],[2.692,a?1.021:1.091],[2.795,a?1.005:1.021]],.083,14);
 const displayY=a?3.070:3.023;
 cabPatch(b,nose,0x23292d,[[displayY-.025,.537],[displayY+.118,.538]],.085,8);
 smallMetroText(b,1.003,displayY-.002,nose,amber,.092);
 for(const s of [-1,1]){
  const fx=s*.881,lf=s*.599;
  if(a){
   const x0=s*.655,x1=s*1.11,sy=1.662,ey=1.770;
   for(const [mesh,c] of [[b,0x263944],[head,white],[tail,red]] as const){
    const d=mesh===b?.085:.093;
    const h=mesh===b?.074:.028;
    mesh.panel(c,[x0,sy-h,nose(x0,sy-h,d)],[x1,ey-h,nose(x1,ey-h,d)],[x1,ey+h,nose(x1,ey+h,d)],[x0,sy+h,nose(x0,sy+h,d)]);
   }
   b.disk(0x213039,.047,fx,1.493,nose(fx,1.493,.055));
  }else{
   for(const [x,radius] of [[fx,.098],[lf,.074]]){
    const y=1.456, z=nose(x,y,.089);
    b.disk(0x10191d,radius+.023,x,y,z);
    b.disk(0x75868e,radius-.010,x,y,z+.012);
    head.disk(white,radius-.013,x,y,z+.026);
    tail.disk(red,radius-.014,x,y,z+.027);
   }
  }
  const x0=s*.115,x1=s*.844,y0=a?1.895:1.795,y1=y0+.129;
  b.panel(0x24323a,[x0,y0,nose(x0,y0,.092)],[x1,y1,nose(x1,y1,.092)],
   [x1,y1+.019,nose(x1,y1+.019,.092)],[x0,y0+.020,nose(x0,y0+.020,.092)]);
 }
 b.box(0x17252b,0,.759,10.359,.568,.281,.276);
 b.box(0x64737a,0,.716,10.485,.281,.125,.121);
}
export function buildMetroCarArt(family:Family,cab:boolean){
 const body=new Parts(), paint=new Parts(),head=new Parts(),tail=new Parts();
 drawShell(body,-carEnd,cab?8.50:carEnd);
 passengerSides(body,paint,cab,family);undercarriage(body);roof(body,family,cab);
 join(body,-carEnd);
 if(cab)cabFront(body,paint,head,tail,family);else join(body,carEnd);
 return {body:body.build(),paint:paint.build(),head:head.build(),tail:tail.build()};
}

export function createMetroTrainModel(parent:T.Object3D,options:{maxTrains?:number}={}){
 const n=options.maxTrains??6, max=Number.isFinite(n)?Math.min(12,Math.max(1,Math.floor(n))):6;
 const group=new T.Group();group.name='Simulated Namma Metro six-car consists';parent.add(group);
 const opaque=new T.MeshStandardMaterial({vertexColors:true,roughness:.58,metalness:.29,side:T.DoubleSide});
 const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.52,metalness:.14,side:T.DoubleSide});
 const unlit=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
 const families=new Map<Family,{cab:ReturnType<typeof seats>;mid:ReturnType<typeof seats>}>();
 const list:T.InstancedMesh[]=[];
 const placement=new T.Object3D(),color=new T.Color();
 function alloc(geo:T.BufferGeometry,mat:T.Material,capacity:number,name:string){
  if(!geo.hasAttribute('position')){geo.dispose();return null;}
  const batch=new T.InstancedMesh(geo,mat,capacity);batch.name=name;batch.count=0;
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  // Already spatially bounded by the track dispatcher; bounding volumes for
  // moving six-car batches would otherwise need to be rebuilt each frame.
  batch.frustumCulled=false;group.add(batch);list.push(batch);return batch;
 }
 function seats(family:Family,cab:boolean){
  const g=buildMetroCarArt(family,cab),name=family+(cab?' cab ':' carriage '),capacity=max*(cab?2:4);
  return {body:alloc(g.body,opaque,capacity,name+'steel')!,paint:alloc(g.paint,paint,capacity,name+'livery')!,
   head:alloc(g.head,unlit,max,name+'headlights'),tail:alloc(g.tail,unlit,max,name+'markers')};
 }
 function place(b:T.InstancedMesh|null,tone?:number){
  if(!b||b.count>=b.instanceMatrix.count)return;
  const i=b.count++;b.setMatrixAt(i,placement.matrix);
  if(tone!==undefined)b.setColorAt(i,color.setHex(tone));
 }
 let disposed=false;
 return {group,update(trains:readonly MetroTrainPose[]){
  if(disposed)return {cars:0,trains:0,batches:0};
  for(const b of list)b.count=0;
  let count=0,trainCount=0;
  for(const t of trains){
   if(t.cars.length!==METRO_CAR_COUNT||!Object.hasOwn(linePaint,t.line)||trainCount>=max)continue;
   const family=t.line==='yellow'?'yellow':'beml';
   let stock=families.get(family),seen=false;
   for(let i=0;i<METRO_CAR_COUNT;i++){
    const car=t.cars[i];
    if(!car||car.visible===false||![car.x,car.y,car.z,car.yaw,car.pitch??0].every(Number.isFinite))continue;
    if(!stock){stock={cab:seats(family,true),mid:seats(family,false)};families.set(family,stock);}
    const turn=i===METRO_CAR_COUNT-1, leading=i===0,model=turn||leading?stock.cab:stock.mid;
    placement.position.set(car.x,car.y,car.z);
    // pitch is THREE rotation.x along direction of travel. The rear cab
    // points the opposite way, so invert its pitch when adding the half turn.
    const pitch=Math.max(-.24,Math.min(.24,car.pitch??0));
    placement.rotation.set((turn?-1:1)*pitch,car.yaw+(turn?Math.PI:0),0,'YXZ');
    placement.updateMatrix();place(model.body);place(model.paint,linePaint[t.line]);
    if(t.lights!==false){if(leading)place(model.head);if(turn)place(model.tail);}
    count++;seen=true;
   }
   if(seen)trainCount++;
  }
  let batches=0;
  for(const b of list){
   b.visible=b.count>0;if(!b.count)continue;
   b.instanceMatrix.needsUpdate=true;if(b.instanceColor)b.instanceColor.needsUpdate=true;batches++;
  }
  return {cars:count,trains:trainCount,batches};
 },dispose(){
  if(disposed)return;disposed=true;
  for(const b of list){b.removeFromParent();b.geometry.dispose();b.dispose();}
  families.clear();list.length=0;opaque.dispose();paint.dispose();unlit.dispose();group.removeFromParent();
 }};
}
