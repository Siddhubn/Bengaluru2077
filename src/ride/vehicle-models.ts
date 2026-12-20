import * as T from 'three';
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

class Parts {
 private parts:T.BufferGeometry[]=[];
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
 wheel(x:number,y:number,z:number,r:number,w:number,trim=true) {
  this.add(new T.CylinderGeometry(r,r,w,12,1).rotateZ(Math.PI/2),RUBBER,x,y,z);
  if(!trim)return;
  const sign=x<0?-1:1;
  this.add(new T.CylinderGeometry(r*.60,r*.60,w+.013,10,1).rotateZ(Math.PI/2),RIM,x,y,z);
  this.add(new T.CylinderGeometry(r*.24,r*.24,.035,8,1).rotateZ(Math.PI/2),DARK,x+sign*w*.55,y,z);
  if(x===0)this.add(new T.CylinderGeometry(r*.24,r*.24,.035,8,1).rotateZ(Math.PI/2),DARK,-w*.54,y,z);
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

const DOORS=[4.41,.45];
function bus(b:Parts,l:Parts,brake:Parts,closed:Parts,open:Parts,isAc:boolean,detailed:boolean) {
 const shell=(detailed?b.roundedBands:b.bands).bind(b);
 // 12 m low-floor BMTC fleet interpretations: dual blue body, broad dark
 // side glass, LED destination board, left entries and rooftop HVAC packs.
 const lower=isAc?0x2853a8:0x17669b,upper=isAc?0x8ccbef:0x61badc,
   stripe=isAc?0x294579:0x1c4e83, tint=isAc?0x203441:0x2e4757;
 shell(lower,[[.48,2.27,-5.84,5.83,.28],[.68,2.49,-6,6,.18],[1.42,2.55,-5.94,5.92,.20]]);
 shell(upper,[[1.34,2.55,-5.94,5.92,.20],[1.64,2.53,-5.92,5.92,.20],[1.90,2.49,-5.86,5.88,.22]]);
 shell(DARK,[[1.90,2.48,-5.86,5.88,.21],[2.90,2.46,-5.79,5.76,.24]]);
 shell(upper,[[2.90,2.46,-5.79,5.76,.24],[3.09,2.34,-5.67,5.59,.24],[3.18,2.16,-5.45,5.45,.27]]);
 for(const z of [-2.36,1.78])shell(0x899ca5,[[3.15,1.63,z-1.11,z+1.07,.15],[3.29,1.51,z-1,z+1,.17]]);
 const spans=[-5.18,-3.92,-2.66,-1.4,-.14,1.12,2.38,3.64,4.90];
 const intervals=(side:number)=>{
  const w=side*1.239;
  for(const z of spans){
   if(side===1&&DOORS.some(d=>Math.abs(z-d)<1.04))continue;
   b.box(tint,w,2.37,z,.03,.84,1.17);
   b.box(GLASS_LIGHT,w+side*.019,2.76,z,.013,.04,1.13);
   b.box(0x243741,w+side*.020,2.01,z,.02,.03,1.10);
  }
  b.box(stripe,side*1.279,1.443,-.12,.022,.084,11.29);
  for(const z of [-5.07,-1.94,1.76,5.38])b.box(0x183e5b,side*1.274,.97,z,.026,.021,.57);
  for(const z of [-4.68,-.85,3.21])l.box(0xffb252,side*1.293,1.0,z,.013,.062,.15);
  lettering(l,'BMTC',side*1.291,1.58,side===1?-2.16:-4.99,.116,side===1?'left':'right',0xe5f3fa);
 };
 intervals(1);intervals(-1);
 for(const z of DOORS){
  b.box(0x18292e,1.285,1.73,z,.036,1.94,1.16);
  b.box(0xb0bbbe,1.308,.73,z,.041,.047,1.14);
  for(const side of [-1,1]){
   const at=z+side*.267;
   closed.box(DARK,1.31,1.72,at,.038,1.88,.50);
   closed.box(0x3d5669,1.335,2.06,at,.015,1.09,.418);
   closed.box(0x274255,1.335,1.28,at,.015,.40,.418);
   closed.box(0xf0af39,1.35,1.67,at,.014,.03,.35);
   open.box(DARK,1.34,1.73,z+side*.40,.10,1.88,.34,0,side*.77);
   open.box(0x374f61,1.357,2.03,z+side*.42,.112,1.12,.28,0,side*.77);
  }
 }
 for(const side of [-1,1]){
  for(const z of [-3.46,3.33])b.wheel(side*1.089,.481,z,.481,.25);
  b.box(0x293440,side*1.38,2.49,5.86,.25,.39,.19);
  b.bar(DARK,[side*1.04,2.50,5.71],[side*1.38,2.51,5.86],.042);
  b.box(0x263943,side*.893,.89,5.995,.53,.27,.11,0,side*.10);
  l.box(0xf0f4fb,side*.885,.94,6.055,.42,.08,.018);
  l.box(0xffb46b,side*1.055,.83,6.045,.13,.048,.015);
  l.box(0xb53631,side*1.04,1.275,-6.005,.155,.44,.021);
  l.box(0xd99848,side*1.04,1.56,-5.951,.13,.095,.021);
  brake.box(0xff5534,side*1.04,1.31,-6.023,.147,.26,.014);
 }
 const windshield=(s:number,k:number)=>b.panel(k,[-1.04,1.71,s*5.939],[1.04,1.71,s*5.939],[1.02,2.69,s*5.799],[-1.02,2.69,s*5.799]);
 windshield(1,0x263e4d);windshield(-1,0x29414b);
 b.bar(DARK,[-.89,1.74,5.949],[-.31,2.11,5.89],.015);
 b.bar(DARK,[.12,1.74,5.948],[.76,2.08,5.89],.015);
 b.box(0x16262b,0,2.75,5.808,1.82,.252,.085);
 lettering(l,'BMTC',-.63,2.683,5.858,.068,'front',0xffbf5b);
 b.box(0xa5d7a8,0,.70,6.016,.32,.125,.030);
 b.box(0xa5d7a8,0,.70,-6.016,.32,.125,.030);
 b.box(0x2a3740,0,.76,-6.006,.41,.15,.015);
 b.box(0x368b55,0,.75,-6.020,.34,.10,.017);
}
function car(b:Parts,l:Parts,brake:Parts,suv:boolean,detailed:boolean) {
 const shell=(detailed?b.roundedBands:b.bands).bind(b);
 const {width:w,length}=dims[suv?'suv':'hatchback'], f=length/2, c=suv?0x9fa5aa:0xaa272e;
 const roof=suv?1.61:1.49, step=suv?.16:0;
 shell(DARK,[[.32,1.45,-f+.18,f-.17,.18],[.45+step*.25,w-.01,-f,f,.22]]);
 shell(c,[[.43+step*.25,w-.02,-f+.03,f-.01,.18],[.65+step,w,-f,f,.21],[.86+step,w-.12,-f+.10,f-.08,.27]]);
 shell(c,[[.84+step,w-.17,-f+.24,f-.14,.17],[.98+step,w-.30,-f+.31,f-.24,.18]]);
 shell(GLASS,[[.98+step,w-.32,-f+.36,f-.61,.09],[roof-.12,w-.51,-f+.56,f-1.06,.16]]);
 shell(c,[[roof-.12,w-.49,-f+.55,f-1.05,.16],[roof,w-.59,-f+.61,f-1.10,.21]]);
 for(const s of [-1,1]){
  b.wheel(s*(w*.5-.08),.31+step*.18,1.16,.31+step*.18,.17);
  b.wheel(s*(w*.5-.08),.31+step*.18,-1.27,.31+step*.18,.17);
  b.box(DARK,s*(w*.5-.115),(roof+.98+step)*.5,-.27,.029,(roof-.98-step)*.93,.08,0,0,-s*.20);
  b.box(DARK,s*(w*.5+.03),1.04+step,.85,.20,.093,.18,0,s*.16);
  b.box(0x2d3940,s*(w*.5-.05),.91+step,-.39,.026,.045,.16);
  b.box(0x2d3940,s*(w*.5-.04),.91+step,.30,.026,.045,.16);
  l.box(0xf3f0db,s*(w*.5-.28),.649+step,f-.011,.365,.116,.042,0,s*.09);
  l.box(0xd2543d,s*(w*.5-.235),.756+step,-f-.016,.27,.103,.035,0,-s*.09);
  brake.box(0xff4833,s*(w*.5-.237),.757+step,-f-.046,.253,.085,.018);
  if(suv)b.box(DARK,s*.50,roof+.035,-.035,.065,.08,1.38);
 }
 b.box(0x17242a,0,.51+step*.8,f+.008,.90,.13,.018);
 for(const j of [-1,0,1])b.box(0x687784,0,.51+step*.8+j*.031,f+.019,.87,.010,.012);
 b.box(0xe2e7dc,0,.446+step*.8,-f-.02,.35,.101,.016);
}
function auto(b:Parts,l:Parts,brake:Parts,detailed:boolean) {
 const shell=(detailed?b.roundedBands:b.bands).bind(b);
 const green=0x224f35,yellow=0xe4b036;
 shell(green,[[.29,1.09,-1.30,1.29,.20],[.62,1.30,-1.32,1.32,.23],[.86,1.28,-1.29,1.30,.16]]);
 shell(yellow,[[1.49,1.28,-1.20,.72,.27],[1.81,1.20,-1.12,.61,.24],[1.88,1.05,-1.03,.54,.22]]);
 b.panel(GLASS,[-.54,.85,1.11],[.54,.85,1.11],[.54,1.55,.62],[-.54,1.55,.62]);
 b.box(DARK,0,.89,-1.248,1.20,.75,.10);
 b.box(0x3a4850,0,1.34,-1.234,.60,.32,.029);
 b.box(DARK,0,.90,-.70,1.13,.16,.46);
 for(const s of [-1,1]){
  b.bar(0x302e25,[s*.55,.73,1.10],[s*.61,1.55,.55],.041);
  b.bar(DARK,[s*.61,.75,-.90],[s*.61,1.51,-1.10],.04);
  b.wheel(s*.531,.246,-.78,.246,.17);
  l.box(0xb94334,s*.456,.55,-1.339,.15,.12,.015);
  brake.box(0xff5534,s*.456,.56,-1.353,.14,.11,.015);
 }
 b.wheel(0,.235,1.002,.235,.15);
 l.box(0xf7e1b8,0,.69,1.338,.23,.11,.020);
 b.box(0xc4983c,0,.395,-1.336,.23,.092,.018);
}
function twoWheeler(b:Parts,l:Parts,brake:Parts,scooter:boolean,detailed:boolean){
 const shell=(detailed?b.roundedBands:b.bands).bind(b);
 const f=scooter?.91:1.03, r=scooter?.221:.284, c=scooter?0xcad5d0:0x204866;
 for(const z of [-f+r,f-r])b.wheel(0,r,z,r,scooter?.126:.13);
 const front=f-r;
 b.bar(RIM,[-.071,r,front],[-.096,.865,front-.18],.023);
 b.bar(RIM,[.071,r,front],[.096,.865,front-.18],.023);
 b.ellipsoid(c,0,r+.07,front,.22,.16,r*1.83);
 if(scooter) {
  // Continuous apron, broad step-through footboard and fuller rear panels.
  shell(DARK,[[.31,.28,-.60,.41,.10],[.37,.40,-.57,.44,.10]]);
  shell(c,[[.38,.36,.24,.66,.10],[.60,.446,.20,.63,.105],[.84,.38,.24,.53,.095]]);
  b.ellipsoid(c,0,.576,-.355,.49,.40,.94,10,6);
  b.ellipsoid(c,0,.905,.448,.32,.22,.244,10,5);
 }else{
  b.ellipsoid(c,0,.572,-.36,.31,.34,.81);
  b.ellipsoid(c,0,.84,.12,.37,.25,.54);
 }
 b.box(DARK,0,.79,-.32,.35,.077,.52,.045);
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
 l.box(0xecefe2,0,.89,.61,.226,.108,.045);
 l.box(0xb5352f,0,.72,-.794,.207,.081,.028);
 brake.box(0xff523d,0,.72,-.819,.191,.072,.016);
 b.box(0xd9dfd5,0,.563,-.786,.18,.079,.030,.23);
}
/** Small modelled fittings rather than added texture fetches or per-vehicle meshes. */
function trafficDetails(kind:VehicleKind,b:Parts,l:Parts,brake:Parts){
 const tyre=0x202427,chrome=0xa2adb1,black=0x263036,glassGlow=0x4d6d81;
 function alloy(x:number,y:number,z:number,r:number,s:number,spokes=6){
  b.add(new T.CylinderGeometry(r*.71,r*.71,.013,18,1).rotateZ(Math.PI/2),chrome,x,y,z);
  b.add(new T.CylinderGeometry(r*.54,r*.54,.018,16,1).rotateZ(Math.PI/2),tyre,x+s*.014,y,z);
  for(let i=0;i<spokes;i++){
   const a=i*Math.PI*2/spokes,sy=Math.sin(a),sz=Math.cos(a);
   b.panel(chrome,[x+s*.028,y+sy*r*.18+sz*r*.056,z+sz*r*.18-sy*r*.056],
    [x+s*.028,y+sy*r*.56+sz*r*.036,z+sz*r*.56-sy*r*.036],
    [x+s*.028,y+sy*r*.61-sz*r*.036,z+sz*r*.61+sy*r*.036],
    [x+s*.028,y+sy*r*.21-sz*r*.046,z+sz*r*.21+sy*r*.046]);
  }
  b.add(new T.CylinderGeometry(r*.21,r*.21,.021,12,1).rotateZ(Math.PI/2),0x779197,x+s*.030,y,z);
 }
 const busKind=kind==='bus'||kind==='bus-ac';
 if(busKind) {
  const belt=kind==='bus-ac'?0xa5cee3:0x90cadd;
  for(const side of [-1,1]){
   const sx=side*1.288,x=side*1.275,gx=side*1.270;
   // Separate long sealed passenger windows with a narrow sky reflection
   // and depth band. Leave both modelled left-side entrances unobstructed.
   for(const z of [-5.18,-3.92,-2.66,-1.4,-.14,1.12,2.38,3.64,4.9]){
    if(side===1&&DOORS.some(d=>Math.abs(z-d)<1.04))continue;
    b.panel(glassGlow,[gx,2.68,z-.52],[gx,2.68,z+.52],[gx,2.74,z+.52],[gx,2.80,z-.52]);
    b.box(0x1f343d,x,1.96,z,.015,.046,1.13);
    b.box(black,x,2.37,z-.57,.016,.84,.033);
   }
   // Painted lower skirt panels and demarcated access hatches.
   const spans=side===1?[[-5.64,-.28],[1.08,3.77],[5.05,5.57]]:[[-5.62,5.58]];
   for(const [start,end] of spans){
    b.panel(belt,[sx,1.30,start],[sx,1.26,end],[sx,1.34,end],[sx,1.40,start]);
    b.box(0x1a4d6b,x,.73,(start+end)*.5,.016,.066,end-start);
   }
   for(const z of [-5.29,-2.23,2.01,5.35]){
    if(side===1&&DOORS.some(d=>Math.abs(z-d)<.83))continue;
    b.box(0x265674,x,.84,z-.34,.018,.24,.022);
    b.box(0x275977,x,.92,z,.018,.025,.69);
    b.box(chrome,x+side*.014,.972,z+.244,.018,.022,.105);
   }
   for(const z of [-3.46,3.33]){
    for(let i=0;i<10;i++){
     const a=i*Math.PI/10,c=(i+1)*Math.PI/10;
     const pt=(r:number,t:number):P=>[side*1.272,.48+Math.sin(t)*r,z+Math.cos(t)*r];
     b.panel(0x18303f,pt(.516,a),pt(.595,a),pt(.595,c),pt(.516,c));
    }
    // Only project past the surface to the rim, not to a new collision edge.
    alloy(side*1.214,.481,z,.481,side,8);
   }
   b.box(0x465d69,side*1.36,2.51,5.78,.17,.247,.022);
   b.box(glassGlow,side*1.37,2.51,5.765,.137,.21,.019);
   b.box(0x29434e,side*.69,3.216,-.73,.14,.032,6.9);
   for(let n=0;n<7;n++){
    const t=5.023+n*.09;
    b.box(0x283842,side*1.261,1.101,t,.019,.032,.057);
   }
   l.box(0xdfeaff,side*.888,.981,6.065,.432,.032,.015);
   l.box(0xff883f,side*1.034,1.412,-6.018,.081,.037,.014);
   l.box(0xc05543,side*.99,1.085,-6.044,.091,.039,.017);
   brake.box(0xff542b,side*.99,1.11,-6.055,.105,.034,.012);
  }
  for(const z of [-2.36,1.78])
   for(let i=0;i<8;i++)b.box(0x526a75,0,3.296,z-.64+i*.181,1.15,.016,.061);
  b.box(0x19394d,0,.684,5.994,1.74,.103,.052);
  b.box(0x365664,0,.607,5.993,1.78,.057,.05);
  b.box(0x15252b,0,.766,-6.014,1.74,.134,.022);
  for(let i=0;i<6;i++)b.box(0x69848d,0,.93+i*.033,-6.016,1.06,.010,.018);
  l.box(0xffd68a,0,2.833,5.858,1.82,.013,.010);
  return;
 }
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
   for(const z of [-1.27,1.16])alloy(s*(w*.5+.012),.31+step*.18,z,.31+step*.18,s,suv?6:5);
   l.panel(0xeef9ff,[s*.220,.749+step,f+.024],[s*(w*.5-.134),.759+step,f+.023],
    [s*(w*.5-.121),.788+step,f+.022],[s*.220,.769+step,f+.024]);
   l.box(0xf7af7a,s*(w*.5-.15),.719+step,-f-.024,.13,.038,.012);
   brake.box(0xff552f,s*(w*.5-.089),.778+step,-f-.032,.114,.035,.016);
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
 if(kind==='auto'){
  for(const s of [-1,1]){
   b.bar(0x593e2b,[s*.51,1.49,-1.16],[s*.593,1.49,.65],.027,6);
   b.bar(0x374036,[s*.570,.771,-1.15],[s*.604,1.62,-1.073],.024,6);
   b.bar(chrome,[s*.517,.89,1.102],[s*.51,1.37,.766],.014,6);
   b.box(0xa09670,s*.63,.864,-.55,.018,.05,1.04);
   b.box(0x40604f,s*.655,.718,-1.02,.027,.072,.28);
   alloy(s*.629,.246,-.78,.246,s,4);
   l.box(0xffab4b,s*.444,.66,1.257,.089,.062,.019);
  }
  b.bar(DARK,[-.38,1.534,.644],[.38,1.534,.644],.022,6);
  b.box(0x22382c,0,.54,1.324,.53,.15,.031);
  for(let i=0;i<3;i++)b.box(0x556258,0,.499+i*.038,1.347,.39,.012,.022);
  b.box(0xe1c372,0,.891,-1.301,.46,.039,.014);
  return;
 }
 const scooter=kind==='scooter',front=(scooter?.91:1.03)-(scooter?.221:.284),r=scooter?.221:.284;
 for(const s of [-1,1]){
  b.bar(chrome,[s*.087,r,front],[s*.116,.87,front-.193],scooter?.019:.025,8);
  b.bar(0x343d3f,[s*.098,.397,-.113],[s*.119,.261,-front],.042,7);
  b.bar(scooter?0x8e9691:0x727d7c,[s*.13,.51,-.26],[s*.136,.508,-.762],.037,8);
  b.ellipsoid(chrome,s*.345,1.204,.386,.101,.048,.025,9,5);
  alloy(s*.084,r,front,r,s,5);
  alloy(s*.084,r,-front,r,s,5);
  l.box(0xedaf69,s*.164,.855,.60,.061,.058,.012);
 }
 if(scooter){
  b.ellipsoid(0xe0e4dc,0,.754,.559,.348,.346,.134,15,9);
  b.box(0x65716b,0,.397,.105,.332,.016,.347);
  b.ellipsoid(0x344446,0,.996,.43,.226,.074,.160,12,7);
 }else{
  b.ellipsoid(0x2e5c79,0,.874,.132,.399,.257,.484,14,8);
  for(let j=0;j<6;j++)b.box(0x7a8588,0,.406+j*.031,.012,.271,.010,.231);
  b.bar(0x879299,[.149,.328,-.124],[.179,.34,-.810],.043,9);
  b.ellipsoid(0x9caaa8,0,.881,.596,.253,.188,.103,13,8);
 }
 l.box(0xf9f1d7,0,.892,.647,.198,.067,.014);
 b.ellipsoid(0x596d75,0,1.491,-.005,.242,.098,.066,12,6);
}

export function createTrafficVehicleGeometry(kind:VehicleKind,detailed=true) {
 const body=new Parts(), lamps=new Parts(), brake=new Parts();
 let doors:T.BufferGeometry|undefined, openDoors:T.BufferGeometry|undefined;
 if(kind==='bus'||kind==='bus-ac'){
  const closed=new Parts(),open=new Parts();
  bus(body,lamps,brake,closed,open,kind==='bus-ac',detailed);
  doors=closed.build();openDoors=open.build();
 }else if(kind==='auto')auto(body,lamps,brake,detailed);
 else if(kind==='scooter'||kind==='motorcycle')twoWheeler(body,lamps,brake,kind==='scooter',detailed);
 else car(body,lamps,brake,kind==='suv',detailed);
 if(detailed)trafficDetails(kind,body,lamps,brake);
 return {body:body.build(),lamps:lamps.build(),brake:brake.build(),doors,openDoors};
}

export function createVehicleFleet(group:T.Group, cap=45,withShadows=false) {
 const material=new T.MeshStandardMaterial({vertexColors:true,metalness:.15,roughness:.63,side:T.DoubleSide});
 const closeMaterial=new T.MeshStandardMaterial({vertexColors:true,metalness:.23,roughness:.42,side:T.DoubleSide});
 const lights=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
 const carrier=new T.Object3D(),all:T.InstancedMesh[]=[];
 type Batches={body:T.InstancedMesh;lamps:T.InstancedMesh;brake:T.InstancedMesh;doors?:T.InstancedMesh;openDoors?:T.InstancedMesh};
 const pool=new Map<string,Batches>(),used=new Map<VehicleKind,number>();
 function allocate(g:T.BufferGeometry,m:T.Material,name:string) {
  const mesh=new T.InstancedMesh(g,m,cap);
  mesh.name=name;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled=false;mesh.count=0;group.add(mesh);all.push(mesh);
  return mesh;
 }
 function put(mesh:T.InstancedMesh) {if(mesh.count<cap)mesh.setMatrixAt(mesh.count++,carrier.matrix);}
 const shadow=withShadows?createVehicleShadow():undefined;
 const shadows=shadow&&allocate(shadow.geometry,shadow.material,'Traffic contact shadows');
 if(shadows)shadows.renderOrder=2;
 return {
  reset(){for(const mesh of all)mesh.count=0;used.clear();},
  add(kind:VehicleKind,x:number,y:number,z:number,yaw:number,braking=false,doorsOpen=false,detailed=false,shadowed=true) {
   const count=used.get(kind)??0;
   if(count>=cap)return;
   const label=kind+(detailed?' close':'');
   let batches=pool.get(label);
   if(!batches){
    const a=createTrafficVehicleGeometry(kind,detailed);
    const surface=detailed?closeMaterial:material;
    batches={
     body:allocate(a.body,surface,label+' body'),lamps:allocate(a.lamps,lights,label+' lamps'),
     brake:allocate(a.brake,lights,label+' brake'),doors:a.doors&&allocate(a.doors,surface,label+' doors'),
     openDoors:a.openDoors&&allocate(a.openDoors,surface,label+' open doors'),
    };
    pool.set(label,batches);
   }
   used.set(kind,count+1);
   carrier.position.set(x,y,z);carrier.rotation.y=yaw;carrier.scale.set(1,1,1);carrier.updateMatrix();
   put(batches.body);put(batches.lamps);
   if(braking)put(batches.brake);
   const door=doorsOpen?batches.openDoors:batches.doors;
   if(door)put(door);
   if(shadows&&shadowed){
    const d=vehicleFootprint(kind);
    carrier.position.y=y+.055;carrier.scale.set(d.width*1.37,1,d.length*1.10);carrier.updateMatrix();put(shadows);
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

/** Player bike: Indian compact roadster proportions, original geometry.
 * Front is -Z, matching the existing chase camera and physics coordinates. */
export function createPlayerMotorcycle(){
 const root=new T.Group(),front=new T.Group(),rear=new T.Group();
 root.name='Compact roadster';front.name='Steering and front suspension';rear.name='Rear suspension';
 const finish=new T.MeshStandardMaterial({vertexColors:true,roughness:.71,metalness:.13});
 const paint=new T.MeshPhysicalMaterial({color:'#e8a34d',roughness:.33,metalness:.33,clearcoat:.68,clearcoatRoughness:.20});
 const lamp=new T.MeshStandardMaterial({color:0xffeeca,emissive:0xffcf95,emissiveIntensity:1.26,roughness:.35});
 const tail=new T.MeshStandardMaterial({color:0xe64828,emissive:0xf32716,emissiveIntensity:.7});
 const body=new Parts(),panels=new Parts(),lens=new Parts(),rearLamp=new Parts(),fork=new Parts(),satellite=new Parts();
 const allMetal=0x87939a,cast=0x525b62,bikeDark=0x252931;
 // Split finishes on the same batches: anodized controls, satin engine,
 // polished fasteners and painted shell, without adding per-part draw calls.
 const brushed=0xb1b9b8,darkAlloy=0x3e454a;
 panels.ellipsoid(0xffffff,0,.253,-.238,.483,.423,.731,26,13);
 body.add(new T.CylinderGeometry(.047,.047,.017,18),0xa2abaf,0,.461,-.245);
 body.add(new T.CylinderGeometry(.035,.035,.019,14),0x464f54,0,.466,-.245);
 body.box(0x9fa7a7,0,.476,-.245,.041,.005,.012);
 panels.bands(0xffffff,[[.057,.314,-.03,.493,.075],[.16,.366,-.075,.465,.087],[.20,.30,-.05,.38,.10]]);
 for(const s of [-1,1]){
  body.ellipsoid(0x30383c,s*.221,.212,-.099,.045,.174,.351,16,8);
  body.bar(0xb6afa0,[s*.235,.294,-.284],[s*.248,.278,-.154],.006,5);
  body.bar(0xb6afa0,[s*.248,.278,-.154],[s*.240,.249,-.057],.006,5);
  body.ellipsoid(0x111817,s*.203,.082,.355,.039,.121,.239,14,7);
  body.box(0x8c9187,s*.225,.110,.323,.016,.015,.096,0,s*.03);
  body.bar(bikeDark,[s*.136,.23,-.466],[s*.138,-.365,-.22],.027);
  body.bar(bikeDark,[s*.138,-.365,-.22],[s*.152,-.295,.42],.027);
  body.bar(cast,[s*.114,-.327,.303],[s*.177,-.34,.657],.038);
  body.bar(cast,[s*.154,.19,.443],[s*.178,-.33,.638],.031);
  body.bar(allMetal,[s*.155,-.30,.632],[s*.151,.076,.492],.018);
  const coil=[];
  for(let j=0;j<=32;j++){
   const t=j/32,w=t*2*Math.PI*6;
   coil.push(new T.Vector3(s*.163+.032*Math.cos(w),.055-.345*t,.497+.139*t+.036*Math.sin(w)));
  }
  body.add(new T.TubeGeometry(new T.CatmullRomCurve3(coil),32,.009,5,false),brushed);
  body.ellipsoid(darkAlloy,s*.166,.066,.497,.081,.037,.086,10,5);
  body.bar(bikeDark,[s*.160,-.235,.251],[s*.266,-.231,.251],.016);
  body.box(0x888b87,s*.264,-.237,.262,.101,.025,.057);
  body.bar(0x252929,[s*.11,.20,.48],[s*.152,.183,.735],.019);
 }
 body.ellipsoid(bikeDark,0,.224,.384,.361,.128,.655,22,9);
 for(let j=0;j<8;j++){
  const z=.184+j*.057,seatsY=.280+.011*Math.sin(j/7*Math.PI);
  body.ellipsoid(j===4?0x414749:0x343b3e,0,seatsY,z,.274,.009,.021,10,4);
 }
 body.ellipsoid(cast,0,-.20,-.098,.354,.327,.392,14,7);
 body.ellipsoid(0x303739,0,-.108,-.23,.255,.37,.287,12,6);
 for(let j=0;j<8;j++){
  body.box(j%2?0x7c898d:0x98a0a1,0,-.235+j*.032,-.224,.301,.010,.244,.07);
 }
 for(const sign of [-1,1]){
  body.add(new T.CylinderGeometry(.112,.108,.018,20).rotateZ(Math.PI/2),darkAlloy,sign*.169,-.205,-.084);
  body.add(new T.CylinderGeometry(.082,.077,.022,18).rotateZ(Math.PI/2),brushed,sign*.180,-.205,-.084);
  for(let j=0;j<5;j++){
   const a=j*2*Math.PI/5;
   body.add(new T.CylinderGeometry(.009,.009,.011,7).rotateZ(Math.PI/2),0x494f51,sign*.194,-.205+.068*Math.cos(a),-.084+.068*Math.sin(a));
  }
 }
 body.add(new T.CylinderGeometry(.078,.074,.055,14).rotateZ(Math.PI/2),allMetal,.173,-.244,-.095);
 body.add(new T.CylinderGeometry(.073,.065,.13,13).rotateX(Math.PI/2),0x3b4249,-.214,-.283,.561);
 body.bar(cast,[-.103,-.113,-.254],[-.182,-.327,-.345],.029);
 body.bar(cast,[-.182,-.327,-.345],[-.211,-.303,.34],.029);
 body.bar(0x373b3f,[-.211,-.303,.34],[-.224,-.253,.789],.053,12);
 body.add(new T.CylinderGeometry(.034,.034,.016,12).rotateX(Math.PI/2),0x151a20,-.224,-.253,.793);
 body.box(bikeDark,0,-.011,.815,.253,.232,.044,-.28);
 body.box(0xf0e8ce,0,-.14,.868,.158,.090,.011,-.23);
 body.box(0x324247,-.061,-.14,.876,.023,.075,.005,-.23);
 for(let i=0;i<5;i++){
  body.box(0x444b47,-.031+i*.019,-.126,.875,.012,.003,.002,-.23);
  body.box(0x444b47,-.031+i*.019,-.145,.871,.010,.003,.002,-.23);
 }
 body.box(0x9a4430,0,.030,.844,.193,.026,.021);
 body.box(0x313a42,0,.135,.812,.243,.083,.099);
 rearLamp.box(0xffffff,0,.155,.86,.193,.049,.058);
 for(const s of [-1,1]){
  body.bar(bikeDark,[s*.089,.138,.79],[s*.216,.122,.824],.014);
  body.ellipsoid(0xf3af52,s*.216,.122,.828,.074,.049,.064,9,6);
  body.bar(bikeDark,[s*.16,.247,.288],[s*.188,.237,.566],.012);
  fork.bar(bikeDark,[s*.085,-.004,0],[s*.108,.424,.205],.030,9);
  fork.bar(0xb3c0c8,[s*.105,.201,.10],[s*.139,.829,.246],.021,10);
  fork.bar(0x414c50,[s*.086,.710,.22],[s*.301,.912,.258],.014);
  fork.bar(0x838f9a,[s*.292,.897,.253],[s*.377,1.095,.275],.012);
  fork.ellipsoid(0x9dadb0,s*.390,1.117,.277,.147,.081,.037,12,6);
  fork.ellipsoid(0x1d2227,s*.389,1.117,.296,.153,.086,.031,12,6);
  fork.bar(bikeDark,[s*.286,.895,.26],[s*.368,.911,.274],.023,9);
  fork.bar(0x838d91,[s*.108,.719,.14],[s*.222,.725,.092],.014);
  fork.ellipsoid(0xe5ab61,s*.228,.725,.090,.074,.05,.050,10,7);
 }
 fork.add(new T.CylinderGeometry(.115,.112,.105,18).rotateX(Math.PI/2),0x545d65,0,.715,.093);
 lens.add(new T.CylinderGeometry(.091,.091,.024,18).rotateX(Math.PI/2),0xffffff,0,.715,.025);
 fork.add(new T.CylinderGeometry(.069,.064,.042,14),0x28404a,0,.91,.262,.17);
 fork.ellipsoid(0x4f625d,0,.91,.264,.113,.039,.104,14,8);
 // Slim curved front mudguard tracks the wheel rather than covering spokes.
 const fender=(x:number,r:number,i:number):P=>{
  const a=-.91+i*(1.68/18);return [x,Math.cos(a)*r,Math.sin(a)*r];
 };
 for(let segment=0;segment<18;segment++){
  for(let strip=0;strip<5;strip++){
   const x=-.079+strip*.0316,next=x+.0316,r=.354-(Math.abs(strip-2)*.001);
   fork.panel(strip===2?0x555d60:0x2c373c,
    fender(x,r,segment),fender(next,r,segment),fender(next,r,segment+1),fender(x,r,segment+1));
  }
 }
 for(const [i,holder] of [front,rear].entries()){
  const wheel=new Parts(),w=i===0?.100:.136;
  wheel.add(new T.TorusGeometry(.283,.044,9,40).rotateY(Math.PI/2).scale(w/.088,1,1),RUBBER);
  wheel.add(new T.TorusGeometry(.232,.014,6,32).rotateY(Math.PI/2),0x747e87);
  wheel.add(new T.CylinderGeometry(.066,.066,w+.027,14).rotateZ(Math.PI/2),0x687581);
  for(let j=0;j<5;j++){
   const a=(j*2*Math.PI/5)+.14,m=Math.sin(a),n=Math.cos(a);
   wheel.bar(0x647483,[.018,m*.05,n*.05],[.012,m*.223,n*.223],.012,5);
  }
  const rotorSide=i===0?.057:-.061;
  wheel.add(new T.RingGeometry(.091,.139,28).rotateY(Math.sign(rotorSide)*Math.PI/2),0xa7ada9,rotorSide);
  wheel.add(new T.CylinderGeometry(.132,.132,.004,21).rotateZ(Math.PI/2),0x485257,rotorSide*.98);
  for(let j=0;j<9;j++){
   const phase=j*Math.PI*2/9;
   wheel.add(new T.CircleGeometry(.008,7).rotateY(Math.sign(rotorSide)*Math.PI/2),0x252d31,rotorSide*1.04,Math.cos(phase)*.115,Math.sin(phase)*.115);
  }
  wheel.add(new T.TorusGeometry(.249,.003,4,36).rotateY(Math.PI/2),0xb7b08b,Math.sign(rotorSide)*w*.59);
  wheel.add(new T.CylinderGeometry(.084,.084,.019,11).rotateZ(Math.PI/2),0x454f56,i===0?.063:-.069);
  const rotor=new T.Group();rotor.name=(i===0?'Front':'Rear')+' rotating wheel';
  rotor.add(new T.Mesh(wheel.build(),finish));holder.add(rotor);
 }
 satellite.ellipsoid(0x2b393e,0,.589,.233,.481,.651,.378,20,10);
 satellite.ellipsoid(0x35434a,0,.59,.383,.311,.453,.110,13,8);
 satellite.ellipsoid(0x53636b,0,.595,.432,.088,.048,.016,9,5);
 satellite.ellipsoid(0x20272b,0,.978,.021,.334,.365,.348,22,13);
 satellite.ellipsoid(0x465966,0,1.105,.027,.253,.114,.284,14,7);
 satellite.ellipsoid(0x43667a,0,1.008,-.113,.312,.145,.124,14,8);
 satellite.ellipsoid(0x182229,0,.902,-.075,.306,.15,.221,13,7);
 for(const s of [-1,1]){
  satellite.bar(0x34404b,[s*.199,.742,.131],[s*.251,.557,-.087],.067);
  satellite.bar(0x34404b,[s*.251,.557,-.087],[s*.296,.435,-.441],.056);
  satellite.bar(0x3e4b50,[s*.296,.435,-.441],[s*.329,.405,-.563],.043);
  satellite.ellipsoid(0x222626,s*.333,.408,-.559,.100,.071,.110,12,6);
  satellite.ellipsoid(0x768989,s*.292,.532,-.168,.023,.047,.054,8,5);
  satellite.ellipsoid(0x879297,s*.147,.992,-.102,.030,.062,.083,10,6);
  satellite.bar(0x232a2d,[s*.177,.205,.284],[s*.222,.098,.29],.076);
 }
 root.add(new T.Mesh(body.build(),finish),new T.Mesh(panels.build(),paint),new T.Mesh(satellite.build(),finish),new T.Mesh(rearLamp.build(),tail),front,rear);
 front.add(new T.Mesh(fork.build(),finish),new T.Mesh(lens.build(),lamp));
 const legs:T.Mesh[]=[];
 for(const s of [-1,1]){
  const leg=new Parts();
  leg.ellipsoid(0x273139,0,0,0,.146,.468,.160,11,7);
  leg.ellipsoid(0x1c242b,0,-.191,-.053,.128,.119,.273,10,6);
  const mesh=new T.Mesh(leg.build(),finish);mesh.position.set(s*.219,.048,.24);mesh.rotation.x=-.58;
  legs.push(mesh);root.add(mesh);
 }
 return {root,front,rear,wheels:[front.children[0],rear.children[0]] as [T.Group,T.Group],paint,tail,legs};
}
