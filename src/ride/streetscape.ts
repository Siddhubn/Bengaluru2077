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
export function stable(seed:number) {
 let x=(seed^0xa5e2b7d)>>>0;
 return ()=>{x=Math.imul(x,1664525)+1013904223>>>0;return x/4294967296;};
}
const wallColors:Record<string,number>={brick:0xaa634c,stone:0xafa490,granite:0xaaa18c,concrete:0xb3b2a5,glass:0x637e89,plaster:0xd7c8a9,metal:0x939c9b,sandstone:0xb7a27d};
const neutral=[0xcbbda4,0xc1b8a6,0x9fa4a0,0xd4c6aa,0xc5b4a7,0x8e9694,0xc0a98e];
const identity=new Map<number,number>([[52032473,0xac4d3d],[5284317,0xc3b69e],[325781837,0xb39470]]);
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
 const style=b.id===5284317||b.id===52032473||b.id===325781837?3:tag==='glass'||(b.height>25&&/commercial|office|retail/.test(kind+' '+use))?2:kind==='shed'||kind==='roof'||kind==='garage'?0:1;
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
