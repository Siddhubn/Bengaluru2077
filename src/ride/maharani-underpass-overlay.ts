import source from '../../data/ride-city/maharani-underpass.json';
import type {StreetRecord,StreetTile} from './city-stream';

type GradeStart={x:number;z:number;heading:number;wayId:number;nodeId:number;span:number;level:number;label:string};
type RoadEdit={index:number;original:StreetRecord;keep:StreetRecord;ramp:StreetRecord};
type GradeEdit={index:number;original:StreetRecord;profile:number[]};
export const maharaniUnderpass=source as unknown as {
 version:number;atlasVersion:string;sourceDate:string;sourceSha256:string;boundaryId:number;license:string;
 starts:GradeStart[];tiles:Record<string,{roads:RoadEdit[];grades:GradeEdit[]}>;
};
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const tunnelIds=new Set([46704053,208827395]),approachIds=new Set([363477538,1167355002,1167355003,208827397]);
/** Scope the exceptional logical layer -4 only to the surveyed junction.
 * Require the exact original rows so no unrelated structure is upgraded. */
export function applyMaharaniUnderpass(tile:StreetTile,id:string):StreetTile{
 const patch=maharaniUnderpass.tiles[id];if(!patch)return tile;
 if(tile.id!==id||tile.version!==maharaniUnderpass.atlasVersion||id!=='-2_-2')throw Error('Maharani overlay tile mismatch');
 const roads=tile.roads.slice(),structures=tile.structures.slice();
 for(const {index,original,keep,ramp} of patch.roads){
  if(!approachIds.has(original[0])||!equal(roads[index],original)||keep[0]!==original[0]||
    ramp[0]!==original[0]||ramp[10]!==-4||ramp[15]?.tag!=='approach'||!ramp[15].motor||
    ramp[16]?.length!==ramp[13].length)throw Error('Maharani approach overlay mismatch');
  roads[index]=keep;structures.push(ramp);
 }
 for(const {index,original,profile} of patch.grades){
  if(!tunnelIds.has(original[0])||!equal(structures[index],original)||original[10]!==-4||original[11]||
    original[16]||!original[15]?.motor||original[15].tag!=='yes'||profile.length!==original[13].length)
    throw Error('Maharani tunnel overlay mismatch');
  const row:StreetRecord=[...original];row[16]=profile;structures[index]=row;
 }
 return {...tile,roads,structures};
}
