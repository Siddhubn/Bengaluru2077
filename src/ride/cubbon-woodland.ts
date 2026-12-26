import source from './cubbon-woodland-data.json';
import type {RideShape,WorldPoint} from './world';
import type {RideTree} from './ride-canopy';

export const cubbonWoodlandTile='-1_-1';
const near=(a:WorldPoint,b:WorldPoint)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.08;
function match(r:WorldPoint[],ref:WorldPoint[]){
 return r.length===ref.length&&r.some((p,i)=>near(p,ref[0])&&[1,-1].some(dir=>ref.every((q,j)=>near(r[(i+dir*j+r.length)%r.length],q))));
}
// Source-owned woodland cover only; these are representative crowns/trunks,
// NOT a tree census. Any changed woodland outline fails closed. No physical
// surfaces, collision or navigation data are added.
export function cubbonWoodlandTrees(id:string,greens:RideShape[],clear:(x:number,z:number)=>boolean):RideTree[]{
 if(id!==cubbonWoodlandTile)return [];
 const matched=new Set(source.woodlands.filter(w=>greens.some(g=>g.id===w.id&&g.kind==='wood'&&g.rings.length===1&&match(g.rings[0],w.ring as WorldPoint[]))).map(w=>w.id));
 return source.tiles[cubbonWoodlandTile].filter(t=>matched.has(t.woodland)&&clear(t.tree[0],t.tree[1])).map(t=>[...t.tree] as RideTree);
}

type V=[number,number,number];
type Limb={from:V;to:V;radiusScale:number};
type Crown={at:V;scale:V;yaw:number;color:number};
// Mature, spreading broadleaf silhouettes informed by the dated scene
// photographs. These are efficient representative tree shapes, not a
// species-identification or reconstruction of any single surveyed tree.
export function cubbonTreeParts([x,z,h,color]:RideTree){
 const limbs:Limb[]=[],crowns:Crown[]=[];
 const angle=((Math.sin(x*12.9898+z*78.233)*43758.5453)%1+1)%1*Math.PI*2;
 const tilt:V=[Math.cos(angle)*h*.025,h*.69,Math.sin(angle)*h*.025];
 limbs.push({from:[0,0,0],to:tilt,radiusScale:h*.30});
 crowns.push({at:[tilt[0],h*.79,tilt[2]],scale:[h*.29,h*.21,h*.27],yaw:angle,color});
 for(let j=0;j<3;j++){
  const yaw=angle+j*Math.PI*2/3,offset=h*(.135+j*.005);
  const dx=Math.cos(yaw)*offset,dz=Math.sin(yaw)*offset;
  const y=h*(.67+j*.021);
  limbs.push({from:[tilt[0]*.58,h*(.39+j*.035),tilt[2]*.58],to:[dx,y,dz],radiusScale:h*(.12-j*.012)});
  crowns.push({at:[dx,y,dz],scale:[h*(.24+j*.007),h*(.205-j*.006),h*.245],yaw,color});
 }
 return {limbs,crowns};
}
