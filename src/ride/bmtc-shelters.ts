import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export type BmtcShelterKind='pole'|'irr-cantilever'|'open-steel'|'glazed';
const kinds=['pole','irr-cantilever','open-steel','glazed'] as const;
export interface BmtcShelterSite {
 id:string|number; x:number; y:number; z:number; yaw:number;
 kind:BmtcShelterKind; name?:string; nameKn?:string;
}
export function classifyBmtcShelter(evidence:{shelter?:string|boolean|null;design?:BmtcShelterKind|null}={}):BmtcShelterKind{
 if(evidence.shelter===false||evidence.shelter?.toString().trim().toLowerCase()==='no')return 'pole';
 const design=evidence.design;
 if(design&&kinds.includes(design))return design;
 return evidence.shelter===true||evidence.shelter?.toString().trim().toLowerCase()==='yes'?'open-steel':'pole';
}
// Approximate render envelopes in metres, not surveyed dimensions. The origin
// is at the shelter midpoint at sidewalk grade. +Z faces the traffic lane.
const footprints:Record<BmtcShelterKind,{width:number;depth:number;height:number}> = {
 pole:{width:.64,depth:.28,height:2.91},
 'irr-cantilever':{width:6.10,depth:2.16,height:3.26},
 'open-steel':{width:4.25,depth:1.83,height:2.90},
 glazed:{width:5.72,depth:2.14,height:3.25},
};
export function bmtcShelterFootprint(kind:BmtcShelterKind){return {...footprints[kind]};}
type P=[number,number,number];
const steel=0x596167, dark=0x38464e, pale=0xb2bdba, deck=0x72797a, ink=0x14325f, royal=0x235589, ivory=0xf0f2df;
class Parts{
 private draw:T.BufferGeometry[]=[];
 add(g:T.BufferGeometry,color:number){
  const model=g.index?g.toNonIndexed():g;
  if(g!==model)g.dispose();
  model.deleteAttribute('uv');
  const c=new T.Color(color),rgb=new Float32Array(model.attributes.position.count*3);
  for(let i=0;i<rgb.length;i+=3){rgb[i]=c.r;rgb[i+1]=c.g;rgb[i+2]=c.b;}
  model.setAttribute('color',new T.BufferAttribute(rgb,3));
  this.draw.push(model);
 }
 box(x:number,y:number,z:number,w:number,h:number,d:number,color:number,rx=0){
  this.add(new T.BoxGeometry(w,h,d).rotateX(rx).translate(x,y,z),color);
 }
 beam(a:P,b:P,w:number,d:number,color:number){
  const direction=new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a)),len=direction.length();
  const g=new T.BoxGeometry(w,len,d).applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),direction.normalize()));
  this.add(g.translate((a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5),color);
 }
 tube(x:number,y:number,z:number,r:number,h:number,color:number){this.add(new T.CylinderGeometry(r,r,h,8,1).translate(x,y,z),color);}
 panel(a:P,b:P,c:P,d:P,color:number){
  const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute([...a,...b,...c,...a,...c,...d],3));
  g.computeVertexNormals();this.add(g,color);
 }
 build():T.BufferGeometry|null {
  if(!this.draw.length)return null;
  const g=mergeGeometries(this.draw,false);
  for(const p of this.draw)p.dispose();
  this.draw=[];
  if(!g)throw new Error('Unable to assemble shelter geometry');
  g.computeBoundingBox();g.computeBoundingSphere();return g;
 }
}
// Minimal, original bus-stop pictogram. No operator logo or reference-photo
// pixels are reproduced. The label panel shows text only from feed/map evidence.
function busPictogram(p:Parts,x:number,y:number,z:number,s:number,c=ivory){
 const r=(cx:number,cy:number,w:number,h:number)=>p.panel([
   x+(cx-w/2)*s,y+(cy-h/2)*s,z],[x+(cx+w/2)*s,y+(cy-h/2)*s,z],
  [x+(cx+w/2)*s,y+(cy+h/2)*s,z],[x+(cx-w/2)*s,y+(cy+h/2)*s,z],c);
 r(0,.06,.43,.10);r(0,-.19,.50,.144);r(-.211,-.047,.073,.25);r(.211,-.047,.073,.25);
 r(-.165,-.294,.069,.087);r(.165,-.294,.069,.087);
 r(-.172,-.193,.06,.046);r(.172,-.193,.06,.046);
}
const letters=['110101110101110','101101101101111','111100111001111'];
function busPlate(p:Parts,x:number,y:number,z:number,width:number,height:number){
 const h=height/5,w=width/15;
 for(let l=0;l<letters.length;l++)for(let i=0;i<15;i++)if(letters[l][i]==='1'){
  const u=x+(l*4+i%3)*w,v=y+(4-Math.floor(i/3))*h;
  p.panel([u,v,z],[u+w,v,z],[u+w,v+h,z],[u,v+h,z],ivory);
 }
}
const labelFrames:Record<BmtcShelterKind,{x:number;y:number;z:number;w:number;h:number}>={
 pole:{x:.092,y:2.711,z:.048,w:.397,h:.231},
 'irr-cantilever':{x:.42,y:2.925,z:1.116,w:3.38,h:.275},
 'open-steel':{x:.36,y:2.691,z:.946,w:2.76,h:.236},
 glazed:{x:.41,y:2.930,z:1.103,w:3.21,h:.275},
};
export function buildBmtcShelter(kind:BmtcShelterKind){
 const p=new Parts(),g=new Parts(),f=footprints[kind],label=labelFrames[kind];
 if(kind==='pole'){
  p.box(0,0.037,0,.22,.074,.25,0x888b83);
  p.tube(0,1.335,0,.035,2.63,0x647982);
  p.box(0,2.69,0,.64,.44,.075,ink);
  p.box(0,2.889,.0,.64,.035,.078,royal);
  p.box(0,2.481,.0,.64,.028,.078,royal);
  busPictogram(p,-.224,2.731,.041,.36);
  p.box(-.118,2.69,.042,.011,.268,.007,0x7ea0b6);
  busPlate(p,-.056,2.673,.044,.285,.081);
  return {opaque:p.build()!,glass:null};
 }
 const original=kind==='irr-cantilever',glazed=kind==='glazed';
 const anchorBack=original?-.77:glazed?-.77:-.66;
 const roofColor=original?0xc8c1a6:glazed?0x7c9aaf:0xa9b7b3;
 const railColor=original?0x607675:glazed?0x486b7d:0x575d5d;
 const gables=original?[-2.67,0,2.67]:glazed?[-2.47,0,2.47]:[-1.82,1.82];
 const front=f.depth*.5, back=-f.depth*.48;
 const yTop=f.height, rib=original?yTop-.53:glazed?yTop-.56:yTop-.31;
 // The box header, exposed underside and rear supports are the common
 // photographed IRR forms. Seating and boards stay off the boarding edge.
 p.box(0,yTop-.057,0,f.width,.114,f.depth,roofColor);
 p.box(0,rib+(yTop-rib)*.50,front-.053,f.width,yTop-rib,.101,original?0xb4b4a7:glazed?royal:0x7c8a90);
 p.box(0,rib+.036,front-.045,f.width,.071,.095,royal);
 p.box(0,rib-.025,0,f.width-.056,.053,f.depth-.051,0x525c5c);
 p.box(0,rib+.018,back,f.width,.118,.062,dark);
 for(const s of [-1,1])p.box(s*(f.width*.5-.045),rib+(yTop-rib)*.5,0,.090,yTop-rib,f.depth,original?0xb0b3a7:royal);
 for(const x of gables){
  p.box(x,.050,anchorBack,.255,.100,.256,0x818980);
  p.box(x,(rib-.011)*.5,anchorBack,.112,rib-.011,.117,steel);
  p.beam([x,rib-.20,anchorBack],[x,rib-.046,front-.11],.074,.082,dark);
  p.beam([x,rib-.47,anchorBack],[x,rib-.05,anchorBack+.53],.046,.055,railColor);
 }
 const ribs=original?7:glazed?6:5;
 for(let i=0;i<ribs;i++)
  p.box(-f.width*.5+.462+(f.width-.924)*i/(ribs-1),rib-.065,-.015,.054,.053,f.depth*.91,railColor);
 for(const x of [-f.width*.308,f.width*.31]){
  p.box(x,.238,anchorBack+.304,.084,.475,.091,railColor);
  p.box(x,.041,anchorBack+.303,.228,.081,.217,deck);
 }
 for(let j=0;j<3;j++){
  p.box(0,.473,anchorBack+.178+j*.157,f.width*.737,.066,.139,original?0x2d6b9b:glazed?0x2b5677:0x6c7975);
  if(!glazed)p.box(0,.735+j*.073,anchorBack+.085,f.width*.735,.063,.048,railColor);
 }
 // Static inset header panel, not an ETA display.
 p.box(label.x,label.y,front-.012,label.w+.23,label.h+.065,.041,ink);
 p.box(label.x-label.w*.5-.161,label.y,front-.009,.252,label.h+.065,.041,ink);
 busPictogram(p,label.x-label.w*.5-.162,label.y+.058,front+.021,.39);
 busPlate(p,label.x-.390,label.y-.073,front+.022,.78,.146);
 if(glazed){
  const x0=-f.width*.41,x1=f.width*.41,panes=3;
  for(let i=0;i<=panes;i++){
   const x=x0+(x1-x0)*i/panes;
   p.box(x,1.360,anchorBack-.065,.064,1.65,.071,dark);
  }
  p.box(0,.545,anchorBack-.062,x1-x0,.064,.073,dark);
  p.box(0,2.194,anchorBack-.062,x1-x0,.064,.073,dark);
  for(const side of [-1,1]){
   const x=side*(f.width*.408);
   // End windbreak with clear upper portion and an opaque lower kickplate.
   p.box(x,1.322,anchorBack+.564,.058,1.81,.062,steel);
   p.box(x,2.213,anchorBack+.26,.058,.065,.658,steel);
   p.box(x,.782,anchorBack+.25,.056,.459,.64,0x9baead);
   g.panel([x,.99,anchorBack-.056],[x,.99,anchorBack+.54],[x,2.176,anchorBack+.54],[x,2.176,anchorBack-.056],0x82b0b4);
  }
  g.panel([x0,.576,anchorBack-.072],[x1,.576,anchorBack-.072],[x1,2.156,anchorBack-.072],[x0,2.156,anchorBack-.072],0x8db4bb);
  // The photographed blue-header family has wide metal-framed back
  // inserts. Reproduce the shape, not the ads or historic printed content.
  p.box(-f.width*.275,1.377,anchorBack+.006,1.13,1.30,.048,0x4b6572);
  p.box(-f.width*.275,1.377,anchorBack+.037,1.04,1.20,.022,0xb5bfb5);
  p.box(.611,1.460,anchorBack+.005,3.01,1.30,.048,0x485e67);
  p.box(.611,1.460,anchorBack+.035,2.91,1.19,.024,0x799093);
 }else{
  // A static route-board frame on the rear-left pillar; rows are omitted
  // because mapped shelter geometry is not a timetable data source.
  const x=-f.width*(original?.256:.235);
  p.box(x,1.448,anchorBack-.016,original?1.03:.68,original?1.17:.85,.057,dark);
  p.box(x,1.475,anchorBack+.017,original?.94:.61,original?1.08:.77,.023,0xc1cbb8);
  p.box(x,original?1.95:1.837,anchorBack+.032,original?.94:.61,.10,.026,original?0x417292:royal);
  busPictogram(p,x-(original?.34:.22),original?1.956:1.842,anchorBack+.051,.175);
 }
 return {opaque:p.build()!,glass:g.build()};
}

const ID_SAFETY=/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g;
function cleanLabel(value?:string){return (value??'').replace(ID_SAFETY,'').trim().slice(0,84);}
let kannadaFont:Promise<unknown>|undefined,latinFont:Promise<unknown>|undefined,hasKannada=false,hasLatin=false;
function prepareLatin(){
 if(!latinFont&&typeof FontFace!=='undefined'&&typeof document!=='undefined'){
  latinFont=new FontFace('BmtcShelterLatin','url("/ride/Barlow.ttf")',{weight:'400 900'}).load().then(font=>{document.fonts.add(font);hasLatin=true;}).catch(()=>{});
 }
}

function prepareKannada(){
 if(!kannadaFont&&typeof FontFace!=='undefined'&&typeof document!=='undefined'){
  kannadaFont=new FontFace('BmtcShelterKannada','url("/ride/NotoKannada.woff")',{weight:'600 900'}).load().then(font=>{document.fonts.add(font);hasKannada=true;}).catch(()=>{});
 }
}
function labelSlot(){
 const material=new T.MeshBasicMaterial({depthWrite:true,side:T.FrontSide});
 const mesh=new T.Mesh(new T.PlaneGeometry(1,1),material);
 mesh.visible=false;mesh.name='BMTC near stop name';
 let key='';
 return {mesh, update(s:BmtcShelterSite,w:string,kn:string) {
  const glyphKey=`${s.kind}:${w}:${kn}:${hasKannada}:${hasLatin}`;
  if(glyphKey!==key){
   prepareLatin();if(kn)prepareKannada();
   const canvas=document.createElement('canvas');canvas.width=s.kind==='pole'?256:640;canvas.height=96;
   const c=canvas.getContext('2d');
   if(!c)return false;
   const width=canvas.width;
   c.fillStyle='#14325f';c.fillRect(0,0,width,96);
   c.strokeStyle='#608aa4';c.beginPath();c.moveTo(0,2);c.lineTo(width,2);c.stroke();
   c.textBaseline='middle';c.fillStyle='#eef2df';c.textAlign='center';
   const showKannada=!!kn&&hasKannada&&s.kind!=='pole';
   const fit=(text:string,size:number,face:string,y:number)=>{
    c.font=`750 ${size}px ${face}`;
    while(c.measureText(text).width>width-10&&size>16)c.font=`750 ${--size}px ${face}`;
    c.fillText(text,width*.5,y,width-8);
   };
   if(showKannada&&w!==kn){fit(kn,37,'BmtcShelterKannada, sans-serif',26);fit(w,26,'BmtcShelterLatin, sans-serif',70);}
   else if(kn===w&&hasKannada)fit(kn,s.kind==='pole'?31:41,'BmtcShelterKannada, sans-serif',52);
   else fit(w,s.kind==='pole'?32:45,'BmtcShelterLatin, sans-serif',51);
   material.map?.dispose();
   const texture=new T.CanvasTexture(canvas);
   texture.colorSpace=T.SRGBColorSpace;
   texture.minFilter=T.LinearMipmapLinearFilter;
   material.map=texture;material.needsUpdate=true;key=glyphKey;
  }
  const a=labelFrames[s.kind],c=Math.cos(s.yaw),sin=Math.sin(s.yaw);
  mesh.position.set(s.x+a.x*c+a.z*sin,s.y+a.y,s.z-a.x*sin+a.z*c);
  mesh.rotation.y=s.yaw;
  mesh.scale.set(a.w,a.h,1);mesh.visible=true;
  return true;
 },dispose(){mesh.removeFromParent();mesh.geometry.dispose();material.map?.dispose();material.dispose();}};
}

export function createBmtcShelterLayer(parent:T.Object3D, options:{cap?:number;labelCap?:number;radius?:number}={}){
 const cap=Math.min(32,Math.max(1,Math.round(options.cap??16)));
 const limit=Number.isFinite(cap)?cap:16;
 const labelCap=Math.min(3,Math.max(0,Math.round(options.labelCap??2)));
 const requested=options.radius??160;
 const radius=Number.isFinite(requested)?Math.min(300,Math.max(20,requested)):160;
 const group=new T.Group();group.name='BMTC local stop shelters';parent.add(group);
 const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.78,metalness:.28,side:T.DoubleSide});
 const glass=new T.MeshStandardMaterial({vertexColors:true,transparent:true,opacity:.31,roughness:.28,
  metalness:.0,depthWrite:false,side:T.DoubleSide});
 const matrix=new T.Object3D(),layers=new Map<BmtcShelterKind,{body:T.InstancedMesh;glass:T.InstancedMesh|null}>();
 const signs:ReturnType<typeof labelSlot>[]=[];
 function batch(g:T.BufferGeometry,m:T.Material,name:string){
  const a=new T.InstancedMesh(g,m,limit);a.name=name;a.count=0;a.frustumCulled=false;
  a.instanceMatrix.setUsage(T.DynamicDrawUsage);group.add(a);return a;
 }
 function wanted(kind:BmtcShelterKind){
  let record=layers.get(kind);
  if(!record){
   const a=buildBmtcShelter(kind);
   record={body:batch(a.opaque,material,kind+' BMTC shell'),
    glass:a.glass?batch(a.glass,glass,kind+' BMTC windbreak'):null};
   layers.set(kind,record);
  }
  return record;
 }
 let disposed=false;
 return {group,update(sites:readonly BmtcShelterSite[],playerX:number,playerZ:number){
  if(disposed)return {visible:0,shelters:0,poles:0,labels:0};
  for(const a of layers.values()){a.body.count=0;if(a.glass)a.glass.count=0;}
  for(const s of signs)s.mesh.visible=false;
  let shelters=0,poles=0,labels=0;
  const valid=Number.isFinite(playerX)&&Number.isFinite(playerZ);
  const nearby=valid?sites.flatMap(s=>{
   if(!kinds.includes(s.kind)||![s.x,s.y,s.z,s.yaw].every(Number.isFinite))return [];
   const dist2=(s.x-playerX)**2+(s.z-playerZ)**2;
   return dist2<=radius**2?[{site:s,dist2}]:[];
  }).sort((a,b)=>a.dist2-b.dist2).slice(0,limit):[];
  for(const {site:s,dist2} of nearby){
   const a=wanted(s.kind);
   matrix.position.set(s.x,s.y,s.z);matrix.rotation.y=s.yaw;matrix.updateMatrix();
   a.body.setMatrixAt(a.body.count++,matrix.matrix);
   if(a.glass)a.glass.setMatrixAt(a.glass.count++,matrix.matrix);
   if(s.kind==='pole')poles++;else shelters++;
   const w=cleanLabel(s.name),kn=cleanLabel(s.nameKn);
   if(typeof document!=='undefined'&&labels<labelCap&&dist2<63**2&&(w||kn)){
    if(!signs[labels]){signs[labels]=labelSlot();group.add(signs[labels].mesh);}
    const label=w||(hasKannada?kn:'BUS STOP');
    if(signs[labels].update(s,label,kn))labels++;
   }
  }
  for(const a of layers.values())for(const mesh of [a.body,a.glass]){
   if(!mesh)continue;
   mesh.visible=mesh.count>0;
   if(mesh.count)mesh.instanceMatrix.needsUpdate=true;
  }
  return {visible:shelters+poles,shelters,poles,labels};
 },dispose(){
  if(disposed)return;disposed=true;
  for(const a of layers.values())for(const mesh of [a.body,a.glass])if(mesh){mesh.removeFromParent();mesh.geometry.dispose();mesh.dispose();}
  for(const s of signs)s.dispose();
  layers.clear();signs.length=0;
  material.dispose();glass.dispose();group.removeFromParent();
 }};
}
