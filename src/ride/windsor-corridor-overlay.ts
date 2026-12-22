import source from '../../data/ride-city/windsor-corridor.json';
import type {StreetRecord,StreetTile} from './city-stream';
type GradeStart={x:number;z:number;heading:number;wayId:number;nodeId:number;span:number;level:number;label:string};
type Patch={remove:number[];roads:StreetRecord[];structures:StreetRecord[];grades:[number,number,number[]][]};
export const windsorCorridor=source as unknown as {atlasVersion:string;sourceDate:string;sourceSha256:string;boundaryId:number;license:string;deckHeight:number;starts:GradeStart[];tiles:Record<string,Patch>};
/** Retain the exact original packed ground runs outside these mapped portal sections. */
export function applyWindsorCorridor(tile:StreetTile,id:string):StreetTile{
 const edit=windsorCorridor.tiles[id];if(!edit)return tile;
 if(tile.id!==id||tile.version!==windsorCorridor.atlasVersion)throw Error('Windsor tile mismatch');
 const remove=new Set(edit.remove);
 for(const way of remove)if(tile.roads.filter(r=>r[0]===way).length!==1)throw Error('Windsor ground approach mismatch');
 const roads=tile.roads.filter(r=>!remove.has(r[0]));
 for(const r of edit.roads){
  if(!remove.has(r[0])||r[10]!==0||r[13].length!==r[14].length||roads.some(q=>q[0]===r[0]))throw Error('Windsor retained ground run mismatch');
  roads.push(r);
 }
 const structures=tile.structures.slice();
 for(const [index,way,heights] of edit.grades){
  const r=structures[index];
  if(!r||r[0]!==way||r[10]!==1||r[11]||r[16]||!r[15]?.motor||heights.length!==r[13].length||heights.some(h=>!Number.isFinite(h)))throw Error('Windsor deck profile mismatch');
  structures[index]=[...r];structures[index][16]=heights;
 }
 for(const r of edit.structures){
  if(!remove.has(r[0])||r[10]!==1||r[11]||!r[15]?.motor||r[16]?.length!==r[13].length||r[13].length!==r[14].length||r[16].some(h=>!Number.isFinite(h)))throw Error('Windsor elevated approach mismatch');
  structures.push(r);
 }
 return {...tile,roads,structures};
}
