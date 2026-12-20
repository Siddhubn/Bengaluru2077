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
function bus(b:Parts,l:Parts,brake:Parts,closed:Parts,open:Parts,isAc:boolean) {
 // 12 m low-floor BMTC fleet interpretations: dual blue body, broad dark
 // side glass, LED destination board, left entries and rooftop HVAC packs.
 const lower=isAc?0x2853a8:0x17669b,upper=isAc?0x8ccbef:0x61badc,
   stripe=isAc?0x294579:0x1c4e83, tint=isAc?0x203441:0x2e4757;
 b.bands(lower,[[.48,2.27,-5.84,5.83,.28],[.68,2.49,-6,6,.18],[1.42,2.55,-5.94,5.92,.20]]);
 b.bands(upper,[[1.34,2.55,-5.94,5.92,.20],[1.64,2.53,-5.92,5.92,.20],[1.90,2.49,-5.86,5.88,.22]]);
 b.bands(DARK,[[1.90,2.48,-5.86,5.88,.21],[2.90,2.46,-5.79,5.76,.24]]);
 b.bands(upper,[[2.90,2.46,-5.79,5.76,.24],[3.09,2.34,-5.67,5.59,.24],[3.18,2.16,-5.45,5.45,.27]]);
 for(const z of [-2.36,1.78])b.bands(0x899ca5,[[3.15,1.63,z-1.11,z+1.07,.15],[3.29,1.51,z-1,z+1,.17]]);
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
function car(b:Parts,l:Parts,brake:Parts,suv:boolean) {
 const {width:w,length}=dims[suv?'suv':'hatchback'], f=length/2, c=suv?0x9fa5aa:0xaa272e;
 const roof=suv?1.61:1.49, step=suv?.16:0;
 b.bands(DARK,[[.32,1.45,-f+.18,f-.17,.18],[.45+step*.25,w-.01,-f,f,.22]]);
 b.bands(c,[[.43+step*.25,w-.02,-f+.03,f-.01,.18],[.65+step,w,-f,f,.21],[.86+step,w-.12,-f+.10,f-.08,.27]]);
 b.bands(c,[[.84+step,w-.17,-f+.24,f-.14,.17],[.98+step,w-.30,-f+.31,f-.24,.18]]);
 b.bands(GLASS,[[.98+step,w-.32,-f+.36,f-.61,.09],[roof-.12,w-.51,-f+.56,f-1.06,.16]]);
 b.bands(c,[[roof-.12,w-.49,-f+.55,f-1.05,.16],[roof,w-.59,-f+.61,f-1.10,.21]]);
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
function auto(b:Parts,l:Parts,brake:Parts) {
 const green=0x224f35,yellow=0xe4b036;
 b.bands(green,[[.29,1.09,-1.30,1.29,.20],[.62,1.30,-1.32,1.32,.23],[.86,1.28,-1.29,1.30,.16]]);
 b.bands(yellow,[[1.49,1.28,-1.20,.72,.27],[1.81,1.20,-1.12,.61,.24],[1.88,1.05,-1.03,.54,.22]]);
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
function twoWheeler(b:Parts,l:Parts,brake:Parts,scooter:boolean){
 const f=scooter?.91:1.03, r=scooter?.221:.284, c=scooter?0xcad5d0:0x204866;
 for(const z of [-f+r,f-r])b.wheel(0,r,z,r,scooter?.126:.13);
 const front=f-r;
 b.bar(RIM,[-.071,r,front],[-.096,.865,front-.18],.023);
 b.bar(RIM,[.071,r,front],[.096,.865,front-.18],.023);
 b.ellipsoid(c,0,r+.07,front,.22,.16,r*1.83);
 if(scooter) {
  // Continuous apron, broad step-through footboard and fuller rear panels.
  b.bands(DARK,[[.31,.28,-.60,.41,.10],[.37,.40,-.57,.44,.10]]);
  b.bands(c,[[.38,.36,.24,.66,.10],[.60,.446,.20,.63,.105],[.84,.38,.24,.53,.095]]);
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
export function createTrafficVehicleGeometry(kind:VehicleKind) {
 const body=new Parts(), lamps=new Parts(), brake=new Parts();
 let doors:T.BufferGeometry|undefined, openDoors:T.BufferGeometry|undefined;
 if(kind==='bus'||kind==='bus-ac'){
  const closed=new Parts(),open=new Parts();
  bus(body,lamps,brake,closed,open,kind==='bus-ac');
  doors=closed.build();openDoors=open.build();
 }else if(kind==='auto')auto(body,lamps,brake);
 else if(kind==='scooter'||kind==='motorcycle')twoWheeler(body,lamps,brake,kind==='scooter');
 else car(body,lamps,brake,kind==='suv');
 return {body:body.build(),lamps:lamps.build(),brake:brake.build(),doors,openDoors};
}

export function createVehicleFleet(group:T.Group, cap=45) {
 const material=new T.MeshStandardMaterial({vertexColors:true,metalness:.16,roughness:.67,side:T.DoubleSide});
 const lights=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
 const carrier=new T.Object3D(),all:T.InstancedMesh[]=[];
 const pool=new Map<VehicleKind,{body:T.InstancedMesh;lamps:T.InstancedMesh;brake:T.InstancedMesh;doors?:T.InstancedMesh;openDoors?:T.InstancedMesh}>();
 function allocate(g:T.BufferGeometry,m:T.Material,name:string) {
  const mesh=new T.InstancedMesh(g,m,cap);
  mesh.name=name;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled=false;mesh.count=0;group.add(mesh);all.push(mesh);
  return mesh;
 }
 function put(mesh:T.InstancedMesh) {if(mesh.count<cap)mesh.setMatrixAt(mesh.count++,carrier.matrix);}
 return {
  reset(){for(const mesh of all)mesh.count=0;},
  add(kind:VehicleKind,x:number,y:number,z:number,yaw:number,braking=false,doorsOpen=false) {
   let batches=pool.get(kind);
   if(!batches){
    const a=createTrafficVehicleGeometry(kind);
    batches={
     body:allocate(a.body,material,kind+' body'),lamps:allocate(a.lamps,lights,kind+' lamps'),
     brake:allocate(a.brake,lights,kind+' brake'),doors:a.doors&&allocate(a.doors,material,kind+' doors'),
     openDoors:a.openDoors&&allocate(a.openDoors,material,kind+' open doors'),
    };
    pool.set(kind,batches);
   }
   if(batches.body.count>=cap)return;
   carrier.position.set(x,y,z);carrier.rotation.y=yaw;carrier.updateMatrix();
   put(batches.body);put(batches.lamps);
   if(braking)put(batches.brake);
   const door=doorsOpen?batches.openDoors:batches.doors;
   if(door)put(door);
  },
  flush(){for(const mesh of all){mesh.visible=mesh.count>0;if(mesh.count)mesh.instanceMatrix.needsUpdate=true;}},
  dispose(){for(const mesh of all){mesh.removeFromParent();mesh.geometry.dispose();mesh.dispose();}material.dispose();lights.dispose();pool.clear();all.length=0;},
 };
}

/** Player bike: Indian compact roadster proportions, original geometry.
 * Front is -Z, matching the existing chase camera and physics coordinates. */
export function createPlayerMotorcycle(){
 const root=new T.Group(),front=new T.Group(),rear=new T.Group();
 root.name='Compact roadster';front.name='Steering and front suspension';rear.name='Rear suspension';
 const finish=new T.MeshStandardMaterial({vertexColors:true,roughness:.71,metalness:.13});
 const paint=new T.MeshStandardMaterial({color:'#e8a34d',roughness:.34,metalness:.34});
 const lamp=new T.MeshStandardMaterial({color:0xffeeca,emissive:0xffcf95,emissiveIntensity:1.26,roughness:.35});
 const tail=new T.MeshStandardMaterial({color:0xe64828,emissive:0xf32716,emissiveIntensity:.7});
 const body=new Parts(),panels=new Parts(),lens=new Parts(),rearLamp=new Parts(),fork=new Parts(),satellite=new Parts();
 const allMetal=0x87939a,cast=0x525b62,bikeDark=0x252931;
 panels.ellipsoid(0xffffff,0,.253,-.238,.483,.423,.731,20,9);
 panels.bands(0xffffff,[[.057,.314,-.03,.493,.075],[.16,.366,-.075,.465,.087],[.20,.30,-.05,.38,.10]]);
 for(const s of [-1,1]){
  body.ellipsoid(0x30383c,s*.221,.212,-.099,.045,.174,.351,12,7);
  body.bar(bikeDark,[s*.136,.23,-.466],[s*.138,-.365,-.22],.027);
  body.bar(bikeDark,[s*.138,-.365,-.22],[s*.152,-.295,.42],.027);
  body.bar(cast,[s*.114,-.327,.303],[s*.177,-.34,.657],.038);
  body.bar(cast,[s*.154,.19,.443],[s*.178,-.33,.638],.031);
  body.bar(allMetal,[s*.155,-.30,.632],[s*.151,.076,.492],.018);
  for(let j=0;j<7;j++){
   const t=j*.052;
   body.ellipsoid(0x30373e,s*.163,.023-t,.498+t*.49,.072,.041,.080,7,4);
  }
  body.bar(bikeDark,[s*.160,-.235,.251],[s*.266,-.231,.251],.016);
  body.box(0x888b87,s*.264,-.237,.262,.101,.025,.057);
  body.bar(0x252929,[s*.11,.20,.48],[s*.152,.183,.735],.019);
 }
 body.ellipsoid(bikeDark,0,.224,.384,.361,.128,.655,16,7);
 body.ellipsoid(cast,0,-.20,-.098,.354,.327,.392,14,7);
 body.ellipsoid(0x303739,0,-.108,-.23,.255,.37,.287,12,6);
 for(let j=0;j<6;j++)body.box(0x838c8f,0,-.236+j*.044,-.224,.293,.012,.245,.07);
 body.add(new T.CylinderGeometry(.078,.074,.055,14).rotateZ(Math.PI/2),allMetal,.173,-.244,-.095);
 body.add(new T.CylinderGeometry(.073,.065,.13,13).rotateX(Math.PI/2),0x3b4249,-.214,-.283,.561);
 body.bar(cast,[-.103,-.113,-.254],[-.182,-.327,-.345],.029);
 body.bar(cast,[-.182,-.327,-.345],[-.211,-.303,.34],.029);
 body.bar(0x373b3f,[-.211,-.303,.34],[-.224,-.253,.789],.053,12);
 body.add(new T.CylinderGeometry(.034,.034,.016,12).rotateX(Math.PI/2),0x151a20,-.224,-.253,.793);
 body.box(bikeDark,0,-.011,.815,.253,.232,.044,-.28);
 body.box(0xdddcd0,0,-.14,.865,.158,.090,.01,-.23);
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
 fork.ellipsoid(0x242a2c,0,.291,.021,.239,.098,.494,15,8);
 for(const [i,holder] of [front,rear].entries()){
  const wheel=new Parts(),w=i===0?.100:.136;
  wheel.add(new T.TorusGeometry(.283,.044,7,28).rotateY(Math.PI/2).scale(w/.088,1,1),RUBBER);
  wheel.add(new T.TorusGeometry(.232,.014,6,25).rotateY(Math.PI/2),0x747e87);
  wheel.add(new T.CylinderGeometry(.066,.066,w+.027,14).rotateZ(Math.PI/2),0x687581);
  for(let j=0;j<5;j++){
   const a=(j*2*Math.PI/5)+.14,m=Math.sin(a),n=Math.cos(a);
   wheel.bar(0x647483,[.018,m*.05,n*.05],[.012,m*.223,n*.223],.012,5);
  }
  wheel.add(new T.CylinderGeometry(.134,.134,.011,14).rotateZ(Math.PI/2),0x919c9e,i===0?.057:-.061);
  wheel.add(new T.CylinderGeometry(.084,.084,.019,11).rotateZ(Math.PI/2),0x454f56,i===0?.063:-.069);
  const rotor=new T.Group();rotor.name=(i===0?'Front':'Rear')+' rotating wheel';
  rotor.add(new T.Mesh(wheel.build(),finish));holder.add(rotor);
 }
 satellite.ellipsoid(0x2b393e,0,.589,.233,.481,.651,.378,14,8);
 satellite.ellipsoid(0x20272b,0,.978,.021,.334,.365,.348,15,9);
 satellite.ellipsoid(0x43667a,0,1.008,-.113,.312,.145,.124,14,8);
 satellite.ellipsoid(0x182229,0,.902,-.075,.306,.15,.221,13,7);
 for(const s of [-1,1]){
  satellite.bar(0x34404b,[s*.199,.742,.131],[s*.251,.557,-.087],.067);
  satellite.bar(0x34404b,[s*.251,.557,-.087],[s*.296,.435,-.441],.056);
  satellite.bar(0x586568,[s*.296,.435,-.441],[s*.329,.405,-.563],.046);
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
