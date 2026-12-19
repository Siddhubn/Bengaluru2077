import * as T from './three.module.js';
import {project} from './geo.js';

// Only attribute route colors where the OSM way's name/identifier carries a
// verified match. The operational-status text comes from BMRCL, not these tags.
export function corridorKind(tags){
 const n=(tags.name??'').toLowerCase();
 if(/purple line|(?:^| )reach\s*[12](?:[ab])?\b|underground ug1/.test(n))return 1;
 if(/green line|(?:^| )reach\s*[34](?:[abc])?\b|underground ug2/.test(n))return 2;
 if(/yellow line/.test(n))return 3;
 if(/pink line/.test(n))return 4;
 return 0;
}
export function prepareMetroLines(elements){
 const positions=[],details=[];
 let segmentCount=0,labelled=0;
 for(const f of elements){
  const t=f.tags??{},rail=t.railway;
  const kind=corridorKind(t);
  if(!f.geometry||(!['subway','light_rail'].includes(rail)&&!['construction','proposed'].includes(rail)))continue;
  if((rail==='construction'||rail==='proposed')&&!kind&&!/metro|mallige|kanaka/i.test(t.name??''))continue;
  if(t.service==='yard'||t.service==='siding'||t.service==='spur')continue;
  const notMapped=t['atlas:rail_status']==='construction'||t['atlas:rail_status']==='proposed'||rail==='construction'||rail==='proposed';
  const pts=f.geometry.map(project);let d=0;
  for(let i=1;i<pts.length;i++){
   const [x,z]=pts[i-1],[X,Z]=pts[i],dx=X-x,dz=Z-z,l=Math.hypot(dx,dz);if(l<.25)continue;
   // BMRCL listed passenger Pink service only south of Suddaguntepalya on the review date.
   const northPink=kind===4&&(f.geometry[i-1].lat+f.geometry[i].lat)/2>12.929498;
   const paused=notMapped||northPink||/phase\s*2[ab]\b/i.test(t.name??'');
   const w=paused?25:kind?49:29;
   const u=dz/l*w,v=-dx/l*w;
   const a=[x-u,15,z-v],b=[x+u,15,z+v],c=[X+u,15,Z+v],e=[X-u,15,Z-v];
   const A=[kind,paused?1:0,0,d],B=[kind,paused?1:0,1,d],C=[kind,paused?1:0,1,d+l],E=[kind,paused?1:0,0,d+l];
   positions.push(...a,...b,...c,...a,...c,...e);details.push(...A,...B,...C,...A,...C,...E);
   d+=l;segmentCount++;if(kind)labelled++;
  }
 }
 return {positions,details,segmentCount,labelled};
}
export function createMetroSignal(scene){
 const time={value:0};let mesh,stations;
 function ingest(tile,payload,places=[]){
  if(tile.id!=='network'||mesh)return;
  const {positions,details,segmentCount,labelled}=payload.preparedMetro??prepareMetroLines(payload.elements??[]);
  if(!positions.length)return;
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('details',new T.Float32BufferAttribute(details,4));
  const m=new T.ShaderMaterial({side:T.DoubleSide,depthWrite:false,uniforms:{time},vertexShader:`
    attribute vec4 details;varying vec4 a;
    void main(){a=details;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
    uniform float time;varying vec4 a;
    void main(){
      if(a.y>.5 && fract(a.w/205.)>.54)discard;
      vec3 c=vec3(.45,.43,.41);
      if(a.x>.5)c=vec3(.69,.40,.87);
      if(a.x>1.5)c=vec3(.37,.76,.54);
      if(a.x>2.5)c=vec3(.96,.73,.30);
      if(a.x>3.5)c=vec3(.92,.53,.65);
      float pulse=pow(1.-abs(fract(a.w/1300.-time*.21)*2.-1.),12.);
      float edge=1.-smoothstep(.34,.5,abs(a.z-.5));
      gl_FragColor=vec4(c*(a.y>.5?.35:.79)*edge+pulse*.23,1.);
    }`});
  mesh=new T.Mesh(g,m);mesh.visible=false;mesh.renderOrder=2;
  mesh.userData={segmentCount,labelled};scene.add(mesh);
  const unique=places.filter(p=>p.category==='metro');
  const geo=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(unique.flatMap(p=>{const [x,z]=project(p);return [x,18,z];}),3));
  const dots=new T.ShaderMaterial({transparent:true,depthWrite:false,vertexShader:
   'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=4.2;}',
   fragmentShader:'void main(){float a=1.-smoothstep(.26,.48,length(gl_PointCoord-.5));gl_FragColor=vec4(vec3(.92,.91,.87),a*.68);}'});
  stations=new T.Points(geo,dots);stations.renderOrder=3;stations.visible=false;scene.add(stations);
 }
 function update(enable,t){if(mesh){mesh.visible=enable;stations.visible=enable;time.value=t;}}
 return {ingest,update,get counts(){return mesh?.userData??{segmentCount:0,labelled:0};}};
}
