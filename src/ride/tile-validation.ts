import type {Feature} from '../app/buildings/city-scene';
import type {RoadDetail} from './road-detail';
import type {WorldBounds,WorldPoint} from './world';

// The source municipal map is much smaller than this metre-frame bound.
// Reject absurd or non-finite coordinates before any spatial-bin loops.
const LIMIT=100000;
const row=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const number=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const id=(v:unknown)=>number(v)&&Number.isSafeInteger(v)&&v>0;
const coord=(v:unknown)=>number(v)&&Math.abs(v)<=LIMIT;
export const validTilePoint=(v:unknown):v is WorldPoint=>Array.isArray(v)&&v.length===2&&v.every(coord);
const line=(v:unknown):v is WorldPoint[]=>Array.isArray(v)&&v.length>=2&&v.every(validTilePoint)&&v.slice(1).every((p,i)=>Math.hypot(p[0]-v[i][0],p[1]-v[i][1])<=2000);
const rings=(v:unknown):v is WorldPoint[][]=>Array.isArray(v)&&v.length>0&&v.every(r=>Array.isArray(r)&&r.length>=3&&r.every(validTilePoint));
const detailKinds=new Set(['zebra','footpath','kerb','guard_rail','jersey_barrier','bollard','median']);
export function validDetailFeature(v:unknown):v is RoadDetail{
 if(!row(v)||!id(v.id)||typeof v.type!=='string'||!['node','way','relation'].includes(v.type)||typeof v.kind!=='string'||!detailKinds.has(v.kind)||
    !row(v.tags)||!Object.values(v.tags).every(t=>typeof t==='string'))return false;
 if(v.pairedWay!==undefined&&!id(v.pairedWay))return false;
 if(v.point!==undefined&&!validTilePoint(v.point)||v.points!==undefined&&!line(v.points)||v.rings!==undefined&&!rings(v.rings))return false;
 if(v.kind==='median')return rings(v.rings);
 if(v.kind==='footpath')return line(v.points);
 return validTilePoint(v.point)||line(v.points);
}
export function validBuildingFeature(v:unknown):v is Feature{
 if(!row(v)||!id(v.id)||typeof v.type!=='string'||!['way','relation'].includes(v.type)||!number(v.h)||v.h<0||
    typeof v.basis!=='string'||!['tag','levels','estimated'].includes(v.basis)||!rings(v.rings))return false;
 if(v.base!==undefined&&!number(v.base)||v.roofHeight!==undefined&&!number(v.roofHeight)||v.part!==undefined&&typeof v.part!=='boolean')return false;
 return ['n','roof','material','colour'].every(key=>v[key]===undefined||typeof v[key]==='string');
}
export type ValidWaterRow={id:string;bbox:WorldBounds;rings:WorldPoint[][]};
export function validWaterRow(v:unknown):v is ValidWaterRow{
 if(!row(v)||typeof v.id!=='string'||!v.id||!Array.isArray(v.bbox)||v.bbox.length!==4||
    !v.bbox.every(coord)||v.bbox[0]>v.bbox[2]||v.bbox[1]>v.bbox[3]||!rings(v.rings))return false;
 return true;
}
