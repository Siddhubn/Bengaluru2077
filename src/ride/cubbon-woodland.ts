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
