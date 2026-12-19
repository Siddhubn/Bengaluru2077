import * as T from 'three';
import type { BikePose } from './physics';
import type { RideWorld, WorldPoint } from './world';
export type Point = WorldPoint;
export type Sector = RideWorld;
const colors=[0x757d6a,0x8b8e7d,0xab9e80,0x717f7e,0x9f8676,0x66746d].map(c=>new T.Color(c));
function motorcycle(){
 const root=new T.Group(), front=new T.Group(), rear=new T.Group();
 const paint=new T.MeshStandardMaterial({color:'#e8a34d',roughness:.37,metalness:.39});
 const dark=new T.MeshStandardMaterial({color:0x161a18,roughness:.78});
 const alloy=new T.MeshStandardMaterial({color:0x768785,metalness:.72,roughness:.37});
 const lamp=new T.MeshStandardMaterial({color:0xffedc2,emissive:0xffd58a,emissiveIntensity:1.3});
 const tail=new T.MeshStandardMaterial({color:0xe64828,emissive:0xf32716,emissiveIntensity:.7});
 function box(parent:T.Group,m:T.Material,w:number,h:number,d:number,x:number,y:number,z:number,rot=0){
  const o=new T.Mesh(new T.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.rotation.x=rot;parent.add(o);return o;
 }
 const tank=new T.Mesh(new T.SphereGeometry(1,18,11),paint);tank.scale.set(.26,.23,.42);tank.position.set(0,.25,-.17);root.add(tank);
 box(root,paint,.30,.15,.53,0,.13,.60,-.12);box(root,dark,.24,.09,.52,0,.22,.44);box(root,alloy,.32,.37,.36,0,-.17,.04);
 box(root,dark,.31,.11,.54,0,-.31,.35);box(root,alloy,.09,.09,.88,.20,-.27,.33);box(root,tail,.22,.073,.059,0,.18,.88);
 box(front,lamp,.24,.13,.10,0,.27,-.22);box(front,dark,.77,.042,.044,0,.45,.03);
 for (const x of [-.15,.15]) box(front,alloy,.044,.62,.044,x,-.12,.03,-.15);
 const wheels:[T.Group,T.Group]=[new T.Group(),new T.Group()];
 for(const [i,holder] of [front,rear].entries()){
   const spin=wheels[i];const tyre=new T.Mesh(new T.TorusGeometry(.282,.052,9,28),dark);tyre.rotation.y=Math.PI/2;spin.add(tyre);
   const rim=new T.Mesh(new T.TorusGeometry(.226,.019,6,24),alloy);rim.rotation.y=Math.PI/2;spin.add(rim);
   for(let j=0;j<5;j++) {const spoke=box(spin,alloy,.020,.45,.024,0,0,0);spoke.rotation.x=Math.PI*j/5;}
   holder.add(spin);root.add(holder);
 }
 const riderBody=new T.Mesh(new T.SphereGeometry(.33,12,8),new T.MeshStandardMaterial({color:0x212b28,roughness:.87}));
 riderBody.scale.set(.76,1.16,.63);riderBody.position.set(0,.59,.21);riderBody.rotation.x=.30;root.add(riderBody);
 const helmet=new T.Mesh(new T.SphereGeometry(.165,14,10),dark);helmet.position.set(0,.98,.04);root.add(helmet);
 box(root,alloy,.235,.081,.10,0,.99,-.08,.15);for(const x of [-.22,.22]){box(root,dark,.14,.47,.17,x,.04,.24,-.58);box(root,dark,.12,.31,.12,x*.88,.55,-.06,.74);}
 return {root,front,rear,wheels,paint,tail};
}
export function createScene(canvas:HTMLCanvasElement,world:Sector,heightAt:(x:number,z:number)=>number){
 const renderer=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'});
 const scene=new T.Scene();renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;
 const gl=renderer.getContext(), debug=gl.getExtension('WEBGL_debug_renderer_info');
 const software=!!debug&&/swiftshader|llvmpipe|software/i.test(String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)));
 const camera=new T.PerspectiveCamera(61,1,.06,1050);const fog=new T.FogExp2(0x99aba0,.0021);scene.fog=fog;
 const sun=new T.DirectionalLight(0xffe9b2,3.0);sun.position.set(-190,150,-110);scene.add(sun);
 const ambient=new T.HemisphereLight(0xc9e3d4,0x726657,2.15);scene.add(ambient);
 const surfaces=new T.MeshStandardMaterial({color:0x38423f,roughness:.97,side:T.DoubleSide});
 const marking=new T.MeshBasicMaterial({color:0xcec7a4,side:T.DoubleSide});
 const buildings=new T.MeshStandardMaterial({vertexColors:true,roughness:.9});
 buildings.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vRidePosition;\nvarying vec3 vRideNormal;').replace('#include <begin_vertex>','#include <begin_vertex>\nvRidePosition=position; vRideNormal=normal;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vRidePosition;\nvarying vec3 vRideNormal;').replace('#include <color_fragment>',`#include <color_fragment>
    if(abs(vRideNormal.y)<0.25){
      vec2 p=vec2(abs(vRideNormal.x)>0.63?vRidePosition.z:vRidePosition.x,vRidePosition.y);
      vec2 bay=fract(p/vec2(3.25,3.15)); vec2 a=smoothstep(vec2(.17,.29),vec2(.24,.36),bay)*(1.0-smoothstep(vec2(.72,.77),vec2(.77,.83),bay));
      float shade=0.59+0.16*fract(sin(dot(floor(p/vec2(3.25,3.15)),vec2(12.9898,78.233)))*43758.5453);
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*shade,a.x*a.y*0.92);
    }`);
 };
 const [minX,minZ,maxX,maxZ]=world.bounds, step=30;
 const plane=new T.PlaneGeometry(maxX-minX+360,maxZ-minZ+360,Math.ceil((maxX-minX+360)/step),Math.ceil((maxZ-minZ+360)/step));
 plane.rotateX(-Math.PI/2);plane.translate((minX+maxX)/2,0,(minZ+maxZ)/2);
 const points=plane.getAttribute('position');for(let i=0;i<points.count;i++)points.setY(i,heightAt(points.getX(i),points.getZ(i))-.055);
 plane.computeVertexNormals();scene.add(new T.Mesh(plane,new T.MeshStandardMaterial({color:0x65745a,roughness:1})));
 function landscape(shapes:Sector['greens'],color:number,lift:number){
  const data:number[]=[];
  for(const shape of shapes){
   const r=shape.rings.map(r0=>r0.length>3&&r0[0][0]===r0.at(-1)![0]&&r0[0][1]===r0.at(-1)![1]?r0.slice(0,-1):r0).filter(r0=>r0.length>2);
   if(!r.length)continue;
   const v=r.flat(), asVector=r.map(group=>group.map(p=>new T.Vector2(...p)));
   for(const tri of T.ShapeUtils.triangulateShape(asVector[0],asVector.slice(1)))for(const k of tri){const [x,z]=v[k];data.push(x,heightAt(x,z)+lift,z);}
  }
  const mat=new T.MeshStandardMaterial({color,side:T.DoubleSide,roughness:lift>.02?.34:.95});
  scene.add(mesh(data,mat));
 }
 landscape(world.greens,0x526b43,.001);landscape(world.water,0x376474,.028);
 const grid=new Map<string,{x:number,z:number,r:number[],m:number[],b:number[],c:number[],g?:T.Group}>();
 const size=Math.max(160,world.tileSize??200);
 function cell(x:number,z:number){
  const i=Math.floor(x/size),j=Math.floor(z/size),key=i+':'+j;
  let c=grid.get(key);if(!c){c={x:(i+.5)*size,z:(j+.5)*size,r:[],m:[],b:[],c:[]};grid.set(key,c);}return c;
 }
 function strip(dst:number[],ax:number,az:number,bx:number,bz:number,width:number,offset:number,lift:number){
  const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);if(len<.16)return;
  const nx=dz/len,nz=-dx/len;
  const a=[ax+nx*(offset-width),az+nz*(offset-width)],b=[bx+nx*(offset-width),bz+nz*(offset-width)],c=[bx+nx*(offset+width),bz+nz*(offset+width)],d=[ax+nx*(offset+width),az+nz*(offset+width)];
  for(const [x,z] of [a,b,c,a,c,d])dst.push(x,heightAt(x,z)+lift,z);
 }
 for(const road of world.roads)for(let i=1;i<road.points.length;i++){
  const a=road.points[i-1],b=road.points[i],len=Math.hypot(b[0]-a[0],b[1]-a[1]);const parts=Math.ceil(len/19);
  const mix=(t:number):Point=>[T.MathUtils.lerp(a[0],b[0],t),T.MathUtils.lerp(a[1],b[1],t)];
  for(let q=0;q<parts;q++){
   const [ax,az]=mix(q/parts),[bx,bz]=mix((q+1)/parts), c=cell((ax+bx)/2,(az+bz)/2);
   strip(c.r,ax,az,bx,bz,road.width/2,0,.048);
   if(!road.oneway && road.width>=7 && len/parts>4){ strip(c.m,ax,az,ax+(bx-ax)*.32,az+(bz-az)*.32,.055,0,.078);}
  }
 }
 let n=0;
 for(const b of world.buildings){
  const rings=b.rings.filter(r=>r.length>=3).map(r=>r.length>3&&r[0][0]===r.at(-1)![0]&&r[0][1]===r.at(-1)![1]?r.slice(0,-1):r);
  if(!rings.length)continue;
  const ctr=rings[0].reduce((p,q)=>[p[0]+q[0]/rings[0].length,p[1]+q[1]/rings[0].length],[0,0]);
  const c=cell(ctr[0],ctr[1]), y=heightAt(ctr[0],ctr[1]), h=Math.max(2,Math.min(b.height,110));
  const color=colors[n++%colors.length], outline=rings.map(r=>r.map(x=>new T.Vector2(...x))), verts=rings.flat();
  const push=(p:Point,y0:number,shade:number)=>{c.b.push(p[0],y0,p[1]);c.c.push(color.r*shade,color.g*shade,color.b*shade);};
  for(const ring of rings)for(let j=0;j<ring.length;j++){const a=ring[j],b=ring[(j+1)%ring.length];push(a,y-1,1);push(a,y+h,1);push(b,y-1,1);push(b,y-1,1);push(a,y+h,1);push(b,y+h,1);}
  for(const tri of T.ShapeUtils.triangulateShape(outline[0],outline.slice(1))){
    const [a,b,c0]=tri.map(i=>verts[i]);const sign=(b[0]-a[0])*(c0[1]-a[1])-(b[1]-a[1])*(c0[0]-a[0]);for(const p of sign>0?[a,c0,b]:[a,b,c0])push(p,y+h,1.22);
  }
 }
 buildings.side=T.DoubleSide;
 function mesh(data:number[],mat:T.Material,col?:number[]){
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(data,3));if(col)geo.setAttribute('color',new T.Float32BufferAttribute(col,3));geo.computeVertexNormals();return new T.Mesh(geo,mat);
 }
 const bike=motorcycle();scene.add(bike.root);const camGoal=new T.Vector3(),look=new T.Vector3(),desired=new T.Vector3();
 let prevMode=-1, ticks=0, detail=500;const groupLimit=36;
 const toClean=new Set<T.Material>();
 function setQuality(preset:string){const factor=preset==='Low'?.75:preset==='High'?1.35:1;renderer.setPixelRatio(Math.min(software?(preset==='High'?.78:.58):preset==='High'?1.6:1.2,devicePixelRatio*factor));detail=software?Math.min(410,preset==='Low'?300:410):preset==='Low'?320:preset==='High'?690:500;resize();}
 function resize(){const {width,height}=canvas.getBoundingClientRect();renderer.setSize(Math.max(1,Math.floor(width)),Math.max(1,Math.floor(height)),false);camera.aspect=width/Math.max(1,height);camera.updateProjectionMatrix();}
 const obs=new ResizeObserver(resize);obs.observe(canvas);setQuality('Auto');
 function setWeather(weather:string){const night=weather==='Night',rain=weather==='Wet';const color=night?0x263d46:rain?0x8caaa7:0xb6c8b5;scene.background=new T.Color(color);fog.color.set(color);fog.density=night?.0033:rain?.0039:.0021;sun.intensity=night?.48:rain?1.25:2.8;ambient.intensity=night?1.32:rain?1.65:2.05;surfaces.color.set(rain?0x354e50:0x39433f);surfaces.roughness=rain?.39:.97;}
 setWeather('Day');
 function draw(p:BikePose,dt:number,mode:number,snap=false,braking=false){
  if(ticks++%12===0||snap){
   const sorted=[...grid.values()].map(c=>[Math.hypot(c.x-p.x,c.z-p.z),c] as const).sort((a,b)=>a[0]-b[0]);let active=0;
   for(const [dist,c] of sorted){
    const visible=dist<detail, activeNow=visible&&active++<groupLimit;
    if(activeNow&&!c.g){c.g=new T.Group();if(c.r.length)c.g.add(mesh(c.r,surfaces));if(c.m.length)c.g.add(mesh(c.m,marking));if(c.b.length)c.g.add(mesh(c.b,buildings,c.c));scene.add(c.g);}
    if(c.g){c.g.visible=activeNow;if(dist>detail+size*2){c.g.traverse(o=>{if(o instanceof T.Mesh)o.geometry.dispose()});c.g.removeFromParent();c.g=undefined;}}
   }
  }
  const {x,y,z,heading}=p,s=Math.sin(heading),c=Math.cos(heading);bike.root.position.set(x,y,z);bike.root.rotation.order='YXZ';bike.root.rotation.set(0,-heading,-p.lean);
  bike.front.position.set(0,-.50+p.frontCompression*.35,-.70);bike.rear.position.set(0,-.50+p.rearCompression*.35,.67);bike.front.rotation.y=-p.steer;
  for(const w of bike.wheels)w.rotation.x=-p.wheelAngle;
  bike.tail.emissiveIntensity=braking?3.5:.67;
  bike.root.visible=mode!==1;
  if(mode===0){const d=4.8+Math.min(p.speed,32)*.067;desired.set(x-s*d,y+1.95,z+c*d);look.set(x+s*4,y+.20,z-c*4);}
  if(mode===1){desired.set(x+s*.05,y+1.02,z-c*.05);look.set(x+s*26,y+.90,z-c*26);}
  if(mode===2){desired.set(x,y+58,z+30);look.set(x,y,z);}
  const terrain=heightAt(desired.x,desired.z)+.65;desired.y=Math.max(desired.y,terrain);
  if(snap||prevMode!==mode)camGoal.copy(desired);else camGoal.lerp(desired,1-Math.exp(-Math.min(dt,.08)*(mode===1?16:7)));
  camera.position.copy(camGoal);camera.lookAt(look);prevMode=mode;
  renderer.render(scene,camera);
 }
 function dispose(){obs.disconnect();scene.traverse(o=>{if(o instanceof T.Mesh){o.geometry.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])toClean.add(m);}});for(const m of toClean)m.dispose();renderer.dispose();}
 return {draw,dispose,setQuality,setWeather,setColor:(color:string)=>bike.paint.color.set(color)};
}
