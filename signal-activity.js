import * as T from './three.module.js';
import {project} from './geo.js';

// OSM way 1196514128, reduced to its published node sequence. No invented road links.
export const STREET_POINTS=[
  [12.976637,77.601864],[12.976633,77.601984],[12.976563,77.602228],
  [12.976235,77.603634],[12.97608,77.604286],[12.975801,77.605445],[12.975312,77.607443]
];
export function polyline(points){
 const paths=points.map(([lat,lon])=>project({lat,lon}));
 if(paths.length<2)return null;
 const lengths=[0];for(let i=1;i<paths.length;i++)lengths.push(lengths.at(-1)+Math.hypot(paths[i][0]-paths[i-1][0],paths[i][1]-paths[i-1][1]));
 function at(distance) {
  const d=T.MathUtils.clamp(distance,0,lengths.at(-1));
  let i=1;while(lengths[i]<d && i<lengths.length-1)i++;
  const A=paths[i-1],B=paths[i], length=lengths[i]-lengths[i-1]||1;
  const u=(d-lengths[i-1])/length;
  return {x:A[0]+(B[0]-A[0])*u,z:A[1]+(B[1]-A[1])*u,dx:(B[0]-A[0])/length,dz:(B[1]-A[1])/length};
 }
 return {at,length:lengths.at(-1)};
}
export const streetPath=polyline(STREET_POINTS);

export function createCityActivity(scene){
 const group=new T.Group();scene.add(group);group.visible=false;
 const temp=new T.Object3D();
 const basic=(color)=>new T.MeshBasicMaterial({color});
 function batch(geo,color,num){
  const out=new T.InstancedMesh(geo,basic(color),num);
  out.frustumCulled=false;group.add(out);return out;
 }
 const cube=new T.BoxGeometry(1,1,1);
 const post=batch(cube,0x3b3e40,28), lamp=batch(cube,0xd5c9ac,28), marker=batch(cube,0x53514d,46);
 const carBodies=batch(cube,0x777673,13), roofs=batch(cube,0x373d43,13), head=batch(cube,0xe2d7b7,26), tail=batch(cube,0xa24326,26);
 const railCars=batch(cube,0x8a7f70,3);
 const railHighlight=batch(cube,0xf1ae73,3);
 function place(mesh,index,x,y,z,rotation,sx,sy,sz){
  temp.position.set(x,y,z);temp.rotation.set(0,rotation,0);temp.scale.set(sx,sy,sz);temp.updateMatrix();
  mesh.setMatrixAt(index,temp.matrix);
 }
 for(let i=0;i<28;i++){
  const p=streetPath.at(19+i*19),side=i%2===0?1:-1,x=p.x+p.dz*4.6*side,z=p.z-p.dx*4.6*side;
  place(post,i,x,3.5,z,0,.12,7,.12);place(lamp,i,x,6.98,z,Math.atan2(p.dx,p.dz),.65,.18,.3);
 }
 for(let i=0;i<46;i++){
  const p=streetPath.at(12+i*12);place(marker,i,p.x,.8,p.z,Math.atan2(p.dx,p.dz),.12,.035,2.3);
 }
 [post,lamp,marker].forEach(mesh=>{mesh.instanceMatrix.needsUpdate=true;});
 let trainPath=null,trainY=5.0;
 function ingest(tile,payload){
  if(tile.id!=='ulsoor')return;
  let chosen=null,best=0;
  for(const w of payload.elements??[]){
   if(w.tags?.railway!=='subway'||w.tags?.tunnel==='yes'||!w.tags.name?.includes('Reach 1')||!w.geometry?.length)continue;
   const p=polyline(w.geometry.map(({lat,lon})=>[lat,lon]));
   if(!p||p.length<95)continue;
   const d=Math.min(...w.geometry.map(o=>Math.hypot(o.lat-12.9751,o.lon-77.6068)));
   const score=p.length/(1+d*7000);
   if(score>best){best=score;chosen=p;trainY=w.tags.bridge?8:4;}
  }
  if(chosen)trainPath=chosen;
 }
 function update(shot,time,{mobile=false}={}){
  const road=['street','xray'].includes(shot),train=shot==='xray'&&trainPath;
  group.visible=!!(road||train);
  if(!group.visible)return;
  for(const m of [post,lamp,marker,carBodies,roofs,head,tail])m.visible=road;
  railCars.visible=railHighlight.visible=!!train;
  if(road){
   const n=mobile?7:13;carBodies.count=roofs.count=n;head.count=tail.count=n*2;
   for(let i=0;i<n;i++){
     const side=i%2===0?1:-1,way=streetPath.length-16;
     const length=i%7===1?8.6:i%4===0?2.7:i%5===0?2.0:4.1;
     const width=length>5?2.3:length<2.6?.74:length<3.5?1.3:1.65;
     const height=length>5?2.7:length<3.5?1.75:1.18;
     const d=(time*(5.2+i%4*.33)+i*81.3)%way+8,p=streetPath.at(side===1?d:streetPath.length-d);
     const x=p.x+p.dz*side*1.85,z=p.z-p.dx*side*1.85,dx=p.dx*side,dz=p.dz*side, rot=Math.atan2(dx,dz);
     place(carBodies,i,x,.72+height*.20,z,rot,width,height*.72,length);
     place(roofs,i,x,.72+height*.67,z,rot,width*.74,height*.37,length*.56);
     for(let j=0;j<2;j++){
      const lateral=width*.32*(j?1:-1);
      place(head,2*i+j,x+dx*length*.5+dz*lateral,1.01,z+dz*length*.5-dx*lateral,rot,.19,.17,.10);
      place(tail,2*i+j,x-dx*length*.5+dz*lateral,.99,z-dz*length*.5-dx*lateral,rot,.18,.13,.10);
     }
   }
   [carBodies,roofs,head,tail].forEach(m=>{m.instanceMatrix.needsUpdate=true;});
  }
  if(train){
   const d=(time*12)%(trainPath.length-65)+48;
   for(let i=0;i<3;i++){
    const p=trainPath.at(d-i*14),rotation=Math.atan2(p.dx,p.dz);
    place(railCars,i,p.x,trainY+1,p.z,rotation,2.85,2.8,13);
    place(railHighlight,i,p.x,trainY+1.45,p.z,rotation,2.89,.28,10.5);
   }
   railCars.instanceMatrix.needsUpdate=railHighlight.instanceMatrix.needsUpdate=true;
  }
 }
 return {group,update,ingest};
}
