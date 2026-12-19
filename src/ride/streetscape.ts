import * as T from 'three';
import type { RideBuilding, RideRoad, WorldPoint } from './world';

// Tagged values override cosmetic defaults; we never infer a lane count here.
export function roadFinish(road: Pick<RideRoad,'kind'> & {surface?:string}) {
 const surface=road.surface?.toLowerCase().split(';')[0];
 if(surface&&['concrete','concrete:plates','concrete:lanes'].includes(surface)) return {color:0x77716a,grip:.96};
 if(surface&&['paving_stones','sett','cobblestone','brick','paved_stone'].includes(surface)) return {color:0x8c7967,grip:.84};
 if(surface&&['unpaved','dirt','ground','gravel','fine_gravel','compacted','earth','sand'].includes(surface)) return {color:0x937652,grip:.68};
 return {color:road.kind==='service'?0x55554d:road.kind==='residential'?0x4c4f4e:0x3e4445,grip:1};
}
export function closedRing(r:WorldPoint[]) {
 return r.length>3&&r[0][0]===r.at(-1)![0]&&r[0][1]===r.at(-1)![1]?r.slice(0,-1):r;
}
export function inside(point:WorldPoint,ring:WorldPoint[]) {
 let hit=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [x,z]=ring[i],[u,v]=ring[j];
  if((z>point[1])!==(v>point[1])&&point[0]<(u-x)*(point[1]-z)/(v-z)+x)hit=!hit;
 }
 return hit;
}
export function inFootprint(p:WorldPoint,r:WorldPoint[][]) {
 return !!r.length&&inside(p,r[0])&&!r.slice(1).some(h=>inside(p,h));
}
// Keep station outlines in the dataset, but don't erect a solid wall over
// a mapped surface street when the station's depth/clearance is unconfirmed.
export function coversSurfaceStreet(rings:WorldPoint[][],roads:Pick<RideRoad,'points'>[]) {
 if(!rings[0]?.length)return false;
 const xs=rings[0].map(p=>p[0]),zs=rings[0].map(p=>p[1]);
 const minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);
 for(const road of roads)for(let i=1;i<road.points.length;i++){
  const a=road.points[i-1],b=road.points[i];
  if(Math.max(a[0],b[0])<minX||Math.min(a[0],b[0])>maxX||Math.max(a[1],b[1])<minZ||Math.min(a[1],b[1])>maxZ)continue;
  const n=Math.min(2000,Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/1.6)));
  for(let j=0;j<=n;j++){
   const t=j/n;
   if(inFootprint([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],rings))return true;
  }
 }
 return false;
}
export function stable(seed:number) {
 let x=(seed^0xa5e2b7d)>>>0;
 return ()=>{x=Math.imul(x,1664525)+1013904223>>>0;return x/4294967296;};
}
const wallColors:Record<string,number>={brick:0xaa634c,stone:0xafa490,granite:0xaaa18c,concrete:0xb3b2a5,glass:0x637e89,plaster:0xd7c8a9,metal:0x939c9b,sandstone:0xb7a27d};
const neutral=[0xcbbda4,0xc1b8a6,0x9fa4a0,0xd4c6aa,0xc5b4a7,0x8e9694,0xc0a98e];
const identity=new Map<number,number>([[52032473,0xac4d3d],[5284317,0xc3b69e],[325781837,0xb39470],[1124083558,0x829194]]);
function tagColor(value:unknown) {
 if(typeof value!=='string')return undefined;
 if(/^#[0-9a-f]{6}$/i.test(value))return new T.Color(value);
 const colors:Record<string,number>={white:0xd3ccba,cream:0xd7c9a6,beige:0xc5b193,red:0xa55249,grey:0x9b9c93,gray:0x9b9c93,brown:0x926e56,yellow:0xcead69,green:0x839580,blue:0x7c9ba1};
 return value.toLowerCase() in colors?new T.Color(colors[value.toLowerCase()]):undefined;
}
export function facade(b:RideBuilding & {wallColour?:string;wallMaterial?:string;roofColour?:string;roofMaterial?:string;kind?:string;use?:string}) {
 const n=stable(b.id), tag=b.wallMaterial?.toLowerCase()??'', kind=b.kind??'', use=b.use??'';
 const material = tag in wallColors ? wallColors[tag] : undefined;
 const wall=tagColor(b.wallColour)??new T.Color(identity.get(b.id)??material??neutral[Math.floor(n()*neutral.length)]);
 const roof=tagColor(b.roofColour)?? (b.roofMaterial==='roof_tiles'?new T.Color(0xa56b52):wall.clone().multiplyScalar(0.91));
 const style=b.id===1124083558?4:b.id===5284317||b.id===446900||b.id===52032473||b.id===325781837?3:tag==='glass'||(b.height>25&&/commercial|office|retail/.test(kind+' '+use))?2:kind==='shed'||kind==='roof'||kind==='garage'?0:1;
 return {wall,roof,style};
}

// Local illustrative model based on the same award-era city atlas architecture:
// a main dome and porch above the verified footprint, remaining below the atlas
// model's height envelope. This does not change the mapped outline/courtyards.
export function civicRoof(x:number,z:number,y:number,ground:(x:number,z:number)=>number) {
 const group=new T.Group();
 group.position.set(x,ground(x,z)+y,z);
 group.rotation.y=.813;
 const stone=new T.MeshStandardMaterial({color:0xbeb298,roughness:.88});
 const shadow=new T.MeshStandardMaterial({color:0xa4967b,roughness:.86});
 const add=(g:T.BufferGeometry,m:T.Material,a:number,b:number,c:number)=>{
  const o=new T.Mesh(g,m);o.position.set(a,b,c);group.add(o);
 };
 const box=(w:number,h:number,d:number,a:number,b:number,c:number,m:T.Material=stone)=>add(new T.BoxGeometry(w,h,d),m,a,b,c);
 box(22,1.3,20,0,.65,28,shadow);
 add(new T.CylinderGeometry(9.0,10.4,2.7,18),stone,0,2.65,28);
 const profile=[[0,0],[8.7,0],[8.5,2.5],[7.5,5],[5.6,7.5],[3.3,9.3],[.08,10.5]].map(([a,b])=>new T.Vector2(a,b));
 add(new T.LatheGeometry(profile,20),stone,0,4,28);
 add(new T.CylinderGeometry(.19,.42,2.3,9),shadow,0,14.9,28);
 for(const [a,c] of [[-47,25],[47,25],[-49,-27],[49,-27]]){
  add(new T.CylinderGeometry(2.55,3.05,1.2,10),shadow,a,.6,c);
  add(new T.LatheGeometry([[0,0],[2.6,0],[2.45,1.3],[1.6,2.7],[.12,3.65]].map(([u,v])=>new T.Vector2(u,v)),12),stone,a,1.25,c);
 }
 return group;
}

/** Landmark trim attributed to the Karnataka Legislature architectural
 * description and shared with the existing City Signal interpretation.
 * This is separate from the OSM roof/footprint data. */
export function vidhanaPortico(x:number,z:number,y:number){
 const g=new T.Group();g.name='Vidhana Soudha · interpreted entrance columns and steps';
 g.position.set(x,y,z);g.rotation.y=.813;
 const layers:[number[],number[]]=[[],[]];
 function add(shape:T.BufferGeometry,at:number[],layer:0|1){
  const geo=shape.index?shape.toNonIndexed():shape, p=geo.getAttribute('position');
  for(let i=0;i<p.count;i++)layers[layer].push(p.getX(i)+at[0],p.getY(i)+at[1],p.getZ(i)+at[2]);
  if(geo!==shape)geo.dispose();shape.dispose();
 }
 function box(w:number,h:number,d:number,x:number,y:number,z:number,l:0|1=0){add(new T.BoxGeometry(w,h,d),[x,y,z],l);}
 const stairRise=.145,tread=.456,stepCount=45,floor=stairRise*stepCount;
 for(let i=0;i<stepCount;i++){
  const front=81.6-i*tread;
  box(62.18,stairRise+.009,front-58.7,0,(i+.5)*stairRise,(front+58.7)*.5,i%3===0?1:0);
 }
 for(let i=0;i<12;i++){
  const x=(i-5.5)*5.15,z=55.7;
  box(2.05,.55,2.05,x,floor+.275,z,1);
  add(new T.CylinderGeometry(.65,.80,11.04,12),[x,floor+6.07,z],0);
  box(1.94,.61,1.94,x,floor+11.9,z,1);
 }
 for(const [w,h,y] of [[63,1.0,19.25],[64,.62,20.05],[62,1.2,21.0],[57,1.4,22.3]]){
  box(w,h,15,0,y,51.6,y>21?0:1);
 }
 // No generalized façade geometry is placed beyond the entrance. Roof parts
 // are drawn from the actual OSM part rings by the scene.
 layers.forEach((p,i)=>{
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(p,3));geometry.computeVertexNormals();
  const material=new T.MeshStandardMaterial({color:i?0xc9b99b:0xab9d82,roughness:.9});
  g.add(new T.Mesh(geometry,material));
 });
 return g;
}
