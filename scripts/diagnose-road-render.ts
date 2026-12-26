// Isolated local WebGL diagnostic for #1554. This contains only the mapped
// road strip and the same camera/ground parameters, not playable state or
// a changed runtime. Compare candidate rendering causes on a software GPU.
import * as T from 'three';
import manifest from '../data/ride-city/manifest.json';
type P=[number,number];
const road:P[]=[[-1555.45,4928.5],[-1568.18,4928.77],[-1574.94,4928.72],[-1613.77,4928.48],[-1673.56,4927.39],[-1733.36,4926.3],[-1793.15,4925.21]];
const heading=-1.55257,scale=.58,W=Math.floor(1600*scale),H=Math.floor(850*scale);
const xAnchor=-1670,zAnchor=4927;
function roadVertices(maxLength:number,local:boolean){
 const vertices:number[]=[];
 const emit=(x:number,z:number)=>vertices.push(local?x-xAnchor:x,.031,local?z-zAnchor:z);
 for(let i=1;i<road.length;i++){
  const a=road[i-1],b=road[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),nx=dz/len*3.5,nz=-dx/len*3.5,parts=Math.max(1,Math.ceil(len/maxLength));
  for(let q=0;q<parts;q++){
   const ax=a[0]+dx*q/parts,az=a[1]+dz*q/parts,bx=a[0]+dx*(q+1)/parts,bz=a[1]+dz*(q+1)/parts;
   const corners:P[]=[[ax-nx,az-nz],[bx-nx,bz-nz],[bx+nx,bz+nz],[ax+nx,az+nz]];
   for(const k of [0,1,2,0,2,3])emit(...corners[k]);
  }
 }
 for(const [x,z] of road)for(let j=0;j<7;j++){
  const a=j*Math.PI*2/7,b=(j+1)*Math.PI*2/7;emit(x,z);emit(x+Math.cos(a)*3.5,z+Math.sin(a)*3.5);emit(x+Math.cos(b)*3.5,z+Math.sin(b)*3.5);
 }
 return vertices;
}
function run(){
 const renderer=new T.WebGLRenderer({antialias:false,powerPreference:'high-performance'});
 renderer.setSize(W,H,false);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;document.body.appendChild(renderer.domElement);
 const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info');
 const scene=new T.Scene();scene.background=new T.Color(0x99aba0);scene.fog=new T.FogExp2(0x99aba0,.0021);
 const sun=new T.DirectionalLight(0xffe9b2,3);sun.position.set(-190,150,-110);scene.add(sun,new T.HemisphereLight(0xc9e3d4,0x726657,2.15));
 const [minX,minZ,maxX,maxZ]=manifest.bounds,step=10000;
 const plane=new T.PlaneGeometry(maxX-minX+360,maxZ-minZ+360,Math.ceil((maxX-minX+360)/step),Math.ceil((maxZ-minZ+360)/step));
 plane.rotateX(-Math.PI/2);plane.translate((minX+maxX)/2,-.12,(minZ+maxZ)/2);plane.computeVertexNormals();
 const ground=new T.Mesh(plane,new T.MeshStandardMaterial({color:0x65745a,roughness:1}));scene.add(ground);
 const camera=new T.PerspectiveCamera(61,1600/850,.06,1050),s=Math.sin(heading),c=Math.cos(heading),pixel=new Uint8Array(4);
 function green(x:number,y:number){gl.readPixels(Math.floor(W*x),Math.floor(H*(1-y)),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);return pixel[1];}
 const variantList=[{name:'original',len:Infinity,offset:true,local:false},{name:'offset-disabled',len:Infinity,offset:false,local:false},{name:'split25',len:25,offset:true,local:false},{name:'split17',len:17,offset:true,local:false},{name:'local-origin',len:Infinity,offset:true,local:true}];
 const results=[];
 for(const v of variantList){
  const g=new T.BufferGeometry(),xyz=roadVertices(v.len,v.local);g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.computeVertexNormals();
  const m=new T.MeshStandardMaterial({color:0x53534d,roughness:.97,side:T.DoubleSide,polygonOffset:v.offset,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
  const mesh=new T.Mesh(g,m);if(v.local)mesh.position.set(xAnchor,0,zAnchor);mesh.frustumCulled=false;scene.add(mesh);
  const gaps=[];let minContrast=Infinity,total=0;
  for(const speed of [0,14])for(let x=-1640;x>=-1725;x-=.5){
   const z=4928+(x+1640)*Math.tan(.018226),y=.824,d=4.8+speed*.067;
   camera.position.set(x-s*d,y+1.95,z+c*d);camera.lookAt(x+s*4,y+.20,z-c*4);renderer.render(scene,camera);
   const side=green(.18,.72),center=green(.50,.83),contrast=side-center;total++;minContrast=Math.min(minContrast,contrast);
   if(contrast<20)gaps.push({x,z,speed,side,center,contrast});
  }
  results.push({variant:v.name,triangles:xyz.length/9,total,gaps:gaps.length,minContrast,first:gaps.slice(0,8)});
  scene.remove(mesh);g.dispose();m.dispose();
 }
 renderer.dispose();plane.dispose();ground.material.dispose();
 return {renderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):'unknown',results};
}
Object.assign(window,{runRoadRenderDiagnostic:run});
