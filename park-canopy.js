/* Stylized vegetation constrained by mapped parks and obstacles, not a tree survey. */
import * as T from './three.module.js';
import {project,polygonArea} from './geo.js';
const accepted=new Set(['central','ulsoor','lalbagh','bellandur']);
const major=new Set(['trunk','motorway','primary','trunk_link','motorway_link','primary_link']);
const secondary=new Set(['secondary','tertiary','secondary_link','tertiary_link']);
const park=t=>['park','garden','nature_reserve'].includes(t.leisure)||t.landuse==='forest'||t.natural==='wood';
const water=t=>t.natural==='water'||t.water||t.waterway==='riverbank';
function key(x,z){return x+':'+z;}
function bounds(p){return p.reduce(([a,b,c,d],[x,z])=>[Math.min(a,x),Math.min(b,z),Math.max(c,x),Math.max(d,z)],[Infinity,Infinity,-Infinity,-Infinity]);}
function closed(p){return p.length>=4&&Math.hypot(p[0][0]-p.at(-1)[0],p[0][1]-p.at(-1)[1])<.3;}
function inside(x,z,p){
  let result=false;
  for(let i=0,j=p.length-1;i<p.length;j=i++){
    const a=p[i],b=p[j];
    if(((a[1]>z)!==(b[1]>z))&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])result=!result;
  }
  return result;
}
function border(x,z,p,r2){
  for(let i=1;i<p.length;i++){
    const a=p[i-1],b=p[i],u=b[0]-a[0],v=b[1]-a[1],l=u*u+v*v;
    const q=l?Math.min(1,Math.max(0,((x-a[0])*u+(z-a[1])*v)/l)):0;
    if((a[0]+q*u-x)**2+(a[1]+q*v-z)**2<r2)return true;
  }
  return false;
}
function rng(seed){let n=(Math.imul(seed|0,2654435761)>>>0)||1;return ()=>{n^=n<<13;n^=n>>>17;n^=n<<5;return (n>>>0)/4294967296;};}
export function sampleParkCanopy(data,{cap=470}={}){
  const allowed=[],blocked=new Map(),cell=36;
  function block(p,r,line){
    const [a,b,c,d]=bounds(p),it={p,r2:r*r,line};
    for(let x=Math.floor((a-r)/cell);x<=Math.floor((c+r)/cell);x++)for(let z=Math.floor((b-r)/cell);z<=Math.floor((d+r)/cell);z++){
      const k=key(x,z);if(!blocked.has(k))blocked.set(k,[]);blocked.get(k).push(it);
    }
  }
  for(const e of data.elements??data.features??[]){
    const t=e.tags??{},coords=e.geometry;
    if(!coords||coords.length<2||!t.highway&&!t.railway&&!t.building&&!water(t)&&!park(t))continue;
    const p=coords.map(project);
    if(!p.every(q=>q.every(Number.isFinite)))continue;
    if(t.highway || (t.railway && t.tunnel!=='yes')){
      const r=t.railway?5:major.has(t.highway)?9:secondary.has(t.highway)?7:4.5;
      for(let i=1;i<p.length;i++)block([p[i-1],p[i]],r,true);
    }else if((t.building||water(t))&&closed(p)){
      block(p,4.6,false);
    }else if(park(t)&&closed(p)){
      const area=polygonArea(p);
      if(area>=700)allowed.push({id:e.id,area,p,holes:(e.holes??[]).map(h=>h.map(project)),box:bounds(p)});
    }
  }
  allowed.sort((a,b)=>b.area-a.area||a.id-b.id);
  const raw=allowed.reduce((n,a)=>n+Math.max(3,Math.floor(a.area/740)),0);
  const scale=Math.min(1,cap/Math.max(raw,1)),placed=new Set(),out=[];
  for(const area of allowed){
    const random=rng(area.id),[a,b,c,d]=area.box,total=Math.max(1,Math.floor(Math.max(3,area.area/740)*scale));
    let n=0;
    for(let i=0;i<total*11&&n<total&&out.length<cap;i++){
      const x=a+(c-a)*random(),z=b+(d-b)*random(),local=key(Math.floor(x/8),Math.floor(z/8));
      if(placed.has(local)||!inside(x,z,area.p)||border(x,z,area.p,18)
       ||area.holes.some(h=>inside(x,z,h)||border(x,z,h,18)))continue;
      const occ=blocked.get(key(Math.floor(x/cell),Math.floor(z/cell)))??[];
      if(occ.some(o=>border(x,z,o.p,o.r2)||(!o.line&&inside(x,z,o.p))))continue;
      placed.add(local);out.push({x,z,height:5.4+random()*5.8,spin:random()*Math.PI*2,shade:.76+.24*random()});n++;
    }
  }
  return out;
}
const vertex=`
 varying vec3 n; varying vec3 c; varying float d;
 void main(){
   n=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal);c=instanceColor;
   vec4 v=modelViewMatrix*instanceMatrix*vec4(position,1.);d=-v.z;gl_Position=projectionMatrix*v;
 }`;
const fragment=`
 varying vec3 n; varying vec3 c; varying float d; uniform vec3 uFog;
 void main(){float k=.52+.45*max(0.,dot(n,normalize(vec3(.67,.75,.15))));
   gl_FragColor=vec4(mix(c*k,uFog,smoothstep(780.,3900.,d)*.92),1.);}
`;
export function createParkCanopy(scene){
  const group=new T.Group(),tiles=new Map();
  group.name='Procedural canopy inside mapped OSM parks';
  const leaves=new T.IcosahedronGeometry(1,0),trunk=new T.CylinderGeometry(.34,.48,1,5,1);
  const material=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,
    uniforms:{uFog:{value:new T.Color(0x040405).convertLinearToSRGB()}}});
  scene.add(group);
  const tmp=new T.Object3D(),hue=new T.Color();
  function plant(batch,i,X,Y,Z,scale,spin,color,shade){
    tmp.position.set(X,Y,Z);tmp.scale.set(...scale);tmp.rotation.set(0,spin,0);tmp.updateMatrix();
    batch.setMatrixAt(i,tmp.matrix);batch.setColorAt(i,hue.setHex(color).convertLinearToSRGB().multiplyScalar(shade));
  }
  return {
    group,
    ingest(id,data){
      if (!accepted.has(id)||tiles.has(id))return 0;
      const trees=Array.isArray(data.samples)?data.samples:sampleParkCanopy(data);
      if(!trees.length)return 0;
      const parts=new T.Group(),crown=new T.InstancedMesh(leaves,material,trees.length*2),
        bark=new T.InstancedMesh(trunk,material,trees.length);
      trees.forEach(({x,z,height:y,spin,shade},i)=>{
        plant(crown,i*2,x,y*.74,z,[y*.27,y*.32,y*.28],spin,0x52654e,shade);
        plant(crown,i*2+1,x+y*.14,y*.63,z-y*.11,[y*.21,y*.25,y*.21],spin+.6,0x435947,shade);
        plant(bark,i,x,y*.27,z,[.4,y*.55,.4],spin,0x5e5248,shade);
      });
      for(const m of [crown,bark]){m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true;m.computeBoundingSphere();}
      parts.add(crown,bark);tiles.set(id,parts);group.add(parts);
      return trees.length;
    },
    forget(id){
      const mesh=tiles.get(id);if(!mesh)return;
      group.remove(mesh);mesh.traverse(o=>{if(o.isInstancedMesh)o.dispose();});tiles.delete(id);
    },
    update({enabled=true,cameraDistance=0,quality='auto'}={}){
      group.visible=enabled&&cameraDistance<(quality==='low'?740:2200);
    },
    dispose(){for(const id of tiles.keys())this.forget(id);group.parent?.remove(group);leaves.dispose();trunk.dispose();material.dispose();}
  };
}
