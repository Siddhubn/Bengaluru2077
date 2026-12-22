import source from '../../data/ride-city/underpass-gap.json';
import type {StreetRecord,StreetTile} from './city-stream';

type GradeStart={x:number;z:number;heading:number;wayId:number;nodeId:number;span:number;level:number;label:string};
type Edit={index:number;original:StreetRecord;keep:StreetRecord|null;ramp:StreetRecord};
type Grade={index:number;original:StreetRecord;profile:number[]};
type Patch={roads:Edit[];grades:Grade[]};
export const underpassGap=source as unknown as {
 version:number;atlasVersion:string;sourceDate:string;sourceSha256:string;boundaryId:number;license:string;
 starts:GradeStart[];tiles:Record<string,Patch>;
};
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
// An earlier independent overlay may remove an unrelated row in the same
// source tile. Fall back only to a unique, byte-equivalent source record.
function exactRow(rows:StreetRecord[],index:number,source:StreetRecord):number{
 if(equal(rows[index],source))return index;
 const matches=rows.flatMap((row,i)=>equal(row,source)?[i]:[]);
 return matches.length===1?matches[0]:-1;
}
/** Apply only to the expected original packed rows; never infer a connection. */
export function applyUnderpassGap(tile:StreetTile,id:string):StreetTile{
 const patch=underpassGap.tiles[id];if(!patch)return tile;
 if(tile.id!==id||tile.version!==underpassGap.atlasVersion)throw Error('Underpass overlay tile mismatch');
 const edits=new Map<number,Edit>();
 for(const edit of patch.roads){
  const {original,keep,ramp}=edit,index=exactRow(tile.roads,edit.index,original);
  if(index<0||edits.has(index)||ramp[0]!==original[0]||ramp[10]!==-1||
   !ramp[15]?.motor||ramp[15]?.tag!=='approach'||!ramp[16]||ramp[16].length!==ramp[13].length||
   (keep!==null&&keep[0]!==original[0]))throw Error('Underpass approach overlay mismatch');
  edits.set(index,edit);
 }
 const grades=new Map<number,Grade>();
 for(const grade of patch.grades){
  const {original,profile}=grade,index=exactRow(tile.structures,grade.index,original);
  if(index<0||grades.has(index)||original[10]!==-1||
    original[11]||original[16]||!original[15]?.motor||original[15].tag!=='yes'||profile.length!==original[13].length)
   throw Error('Underpass tunnel overlay mismatch');
  grades.set(index,grade);
 }
 const roads=tile.roads.flatMap((row,i)=>edits.has(i)?(edits.get(i)!.keep?[edits.get(i)!.keep!]:[]):[row]);
 const structures=tile.structures.map((row,i):StreetRecord=>{
  const grade=grades.get(i);if(!grade)return row;
  const out:StreetRecord=[...row];out[16]=grade.profile;return out;
 });
 for(const edit of patch.roads)structures.push(edit.ramp);
 return {...tile,roads,structures};
}
