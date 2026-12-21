import * as T from 'three';
import type {WorldPoint} from './world';
import type {RideTree} from './ride-canopy';
import canopy from './hebbal-canopy.json';
import anchors from './hebbal-landmarks.json';

type V=[number,number,number];
type Clear=(x:number,z:number)=>boolean;
const mall=148852231;
const hospital=163095728;
export const hebbalLakeSource='r'+anchors.lake.id;
export const hebbalIslands=anchors.lake.rings.slice(1) as WorldPoint[][];
export const hebbalCanopy=(id:string):RideTree[]=>(canopy as unknown as Record<string,RideTree[]>)[id]??[];
export function hebbalShellMaterial(id:number){
 if(id===mall)return {wall:0xa64838,roof:0x9b9a8d};
 if(id===163095698)return {wall:0xb08a73,roof:0xa7a3a0};
 if(id===hospital)return {wall:0xd3cdbb,roof:0xaaa398};
 return null;
}

/** A scenery-only skin for the two documented roadside elevations. */
export function hebbalFrontages(tile:string,clear:Clear=()=>false){
 const positions:number[]=[],colors:number[]=[];
 const signs:{center:V;along:WorldPoint;face:1|-1;width:number;name:string;kn:string;color:number;ink?:string}[]=[];
 const paint=new Map<number,T.Color>();
 let buildings=0,stationBoards=0;
 function quad(a:V,b:V,c:V,d:V,hex:number){
  let shade=paint.get(hex);if(!shade){shade=new T.Color(hex);paint.set(hex,shade);}
  for(const v of [a,b,c,a,c,d]){positions.push(...v);colors.push(shade.r,shade.g,shade.b);}
 }
 function wall(a:WorldPoint,b:WorldPoint,face:1|-1){
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
  const along:WorldPoint=[dx,dz];
  const p=(u:number,y:number,d:number):V=>[a[0]+dx*u-dz*d*face,y,a[1]+dz*u+dx*d*face];
  function faceQuad(a:number,b:number,y:number,h:number,d:number,c:number){
   quad(p(a,y,d),p(b,y,d),p(b,h,d),p(a,h,d),c);
  }
  function band(a:number,b:number,y:number,h:number,from:number,to:number,c:number){
   faceQuad(a,b,y,h,to,c);
   quad(p(a,h,from),p(b,h,from),p(b,h,to),p(a,h,to),c);
   quad(p(a,y,from),p(a,y,to),p(a,h,to),p(a,h,from),c);
   quad(p(b,y,from),p(b,y,to),p(b,h,to),p(b,h,from),c);
   quad(p(a,y,from),p(b,y,from),p(b,y,to),p(a,y,to),c);
  }
  function label(at:number,y:number,d:number,width:number,name:string,kn:string,color:number,ink?:string){
   signs.push({center:p(at,y,d),along,face,width,name,kn,color,ink});
  }
  return {len,faceQuad,band,label};
 }
 if(tile==='-1_-15'){
  // Finish each viewable edge of the actual mall footprint; keep the same
  // 10 m estimated shell, and keep projections tight against its wall.
  const ring:WorldPoint[]=[[-176.3,-8622],[-97.9,-8582.9],[-85.3,-8607.6],[-162.9,-8648.7]];
  for(const i of [0,3]){
   const {len,faceQuad,band,label}=wall(ring[i],ring[(i+1)%ring.length],1);
   band(0,len,9.66,10.06,-.12,.19,0xa64130);
   band(0,len,.03,.36,-.07,.11,0x615c57);
   const n=i===0?12:4, pitch=len/n;
   for(let k=0;k<n;k++){
    const x=k*pitch, trim=k%4===1?0xcdbb9e:0xb14d3c;
    faceQuad(x+.08,x+pitch-.08,4.03,9.59,.045,trim);
    faceQuad(x+.24,x+pitch-.21,.37,3.67,.051,0x384d4c);
    for(const seam of [.18,.51,.82])band(x+pitch*seam,x+pitch*seam+.065,.45,3.63,.04,.14,0xa5a298);
    if(k%4!==2&&k%4!==3){
     faceQuad(x+.35,x+pitch-.32,5.03,7.48,.075,k%4===1?0x6b7a79:0x9c3f31);
     for(let y=4.30;y<9.5;y+=.88)faceQuad(x+.10,x+pitch-.1,y,y+.024,.064,0x8e5f53);
    }
    band(x+pitch-.08,x+pitch+.07,.29,9.59,-.04,.16,0xb66451);
   }
   band(.25,len-.25,3.59,4.07,.00,.34,0xd3c0a0);
   if(i===3){
    faceQuad(len*.16,len*.84,5.10,8.32,.104,0x94372c);
    label(len*.50,6.75,.175,len*.60,'ESTEEM MALL','ಎಸ್ಟೀಮ್ ಮಾಲ್',0x94372c);
   }
  }
  buildings++;
 }
 if(tile==='-1_-12'){
  // Roadside canopy block within the hospital site. The clinical interiors,
  // plant, circulation and all original collision surfaces are untouched.
  const {len,faceQuad,band,label}=wall([-533.5,-7118.9],[-539.1,-7099],1);
  faceQuad(.08,len-.09,4.24,9.78,.041,0x9f493d);
  band(0,len,9.76,10,-.04,.13,0xe1dcd0);
  for(const y of [1.55,4.75,7.25]){
   faceQuad(1.1,len-1.1,y,y+1.4,.068,0x3e5051);
   for(let x=2.15;x<len-1.13;x+=2.14)band(x,x+.16,y-.10,y+1.57,.03,.18,0xd2ccc0);
  }
  band(.45,len-.45,3.17,3.57,-.10,.40,0xcac2b0);
  label(len*.54,8.91,.10,len*.84,'BANGALORE BAPTIST HOSPITAL','ಬೆಂಗಳೂರು ಬಾಪ್ಟಿಸ್ಟ್ ಆಸ್ಪತ್ರೆ',0x80382e);
  const main=wall([-510.8,-7163.3],[-518.3,-7148.2],1);
  main.band(0,main.len,8.83,9.33,-.05,.24,0xddd3c6);
  for(const y of [1.12,4.02,6.91]){
   main.band(.15,main.len-.15,y-.18,y+.07,-.03,.23,0xd9cfc0);
   for(let a=1.2;a<main.len-2.3;a+=3.13)main.faceQuad(a,a+1.55,y+.21,y+1.63,.05,0x4b5553);
  }
  buildings+=2;
 }
 // Render only the OSM-mapped paving-stone footway on the east bund,
 // not a proposed continuous promenade. This does not change its surface.
 if(tile==='-1_-14'){
  const bund:WorldPoint[]=[[-461.33,-7975.13],[-453,-7984.62],[-447.03,-8008.26],[-442.13,-8023.29],[-433.29,-8110.7],[-430.13,-8147.43],[-419.68,-8208.84],[-404.14,-8253.48],[-379.34,-8296.9]];
  for(let i=1;i<bund.length;i++){
   const a=bund[i-1],b=bund[i],dx=b[0]-a[0],dz=b[1]-a[1],n=Math.ceil(Math.hypot(dx,dz)/3.0);
   const sx=-dz/Math.hypot(dx,dz),sz=dx/Math.hypot(dx,dz);
   for(let k=0;k<n;k++){
    const A:WorldPoint=[a[0]+dx*k/n,a[1]+dz*k/n],B:WorldPoint=[a[0]+dx*(k+1)/n,a[1]+dz*(k+1)/n];
    if(![A,B].every(([x,z])=>clear(x+sx*.76,z+sz*.76)&&clear(x-sx*.76,z-sz*.76)))continue;
    const v=([x,z]:WorldPoint,d:number):V=>[x+sx*d,.011,z+sz*d];
    quad(v(A,-.69),v(B,-.69),v(B,.69),v(A,.69),[0x8f7d67,0x8a7a65,0x927f6b][(i+k)%3]);
   }
  }
 }
 // The actual SWR stop is separate from the planned suburban station.
 // Only small outside platform plates, not a fictional new station building.
 if(tile==='-2_-14'){
  const a:WorldPoint=[-909.0,-7891.3],b:WorldPoint=[-904.6,-7890.3];
  if([a,b,[-906.3,-7891.15] as WorldPoint].every(([x,z])=>clear(x,z))){
   const {len,band,label}=wall(a,b,-1);
   for(const x of [.35,len-.49])band(x,x+.13,0,2.64,-.13,.04,0x81775a);
   band(.11,len-.11,1.36,2.58,-.15,.05,0xcfa422);
   label(len*.5,1.97,.085,len-.35,'HEBBAL','ಹೆಬ್ಬಾಳು  /  हेब्बाल',0xd4ab26,'#211e16');
   stationBoards++;
  }
 }
 return {positions,colors,signs,buildings,stationBoards};
}

/** Per-lake trackless surface; Three's normal lighting, sky fog and color
 * management stay active. The ripple is shading only, not a displacement. */
export function hebbalWaterMaterial(clock:{value:number}){
 const material=new T.MeshStandardMaterial({color:0x486970,roughness:.46,side:T.DoubleSide});
 material.onBeforeCompile=shader=>{
  shader.uniforms.hebbalClock=clock;
  shader.vertexShader=shader.vertexShader
    .replace('#include <common>','#include <common>\nvarying vec2 hebbalXZ;')
    .replace('#include <begin_vertex>','#include <begin_vertex>\nhebbalXZ=position.xz;');
  shader.fragmentShader=shader.fragmentShader
    .replace('#include <common>','#include <common>\nuniform float hebbalClock; varying vec2 hebbalXZ;')
    .replace('#include <color_fragment>',`#include <color_fragment>
      vec2 p=hebbalXZ;
      float wash=sin(p.x*.021+sin(p.y*.024)*.73)*cos(p.y*.019);
      float bend=sin(p.y*.16+p.x*.097+hebbalClock*.16);
      vec2 wave=vec2(dot(p,vec2(.64,1.17))+bend*.82-hebbalClock*1.05,dot(p,vec2(-.86,.74))+hebbalClock*.69);
      vec2 visible=1.-smoothstep(vec2(.24),vec2(1.32),fwidth(wave));
      float lobes=sin(wave.x)*visible.x*.068+sin(wave.y)*visible.y*.042;
      float caps=pow(max(0.,sin(wave.x)),8.)*visible.x*.079;
      diffuseColor.rgb *= .98+wash*.16+lobes+caps;
      diffuseColor.rgb += vec3(.008,.012,.013)*caps;
    `);
 };
 return material;
}
