import type {Manifest,View} from './city-scene';

export const BUILDING_TILE_BUDGET=12;
export const BUILDING_OVERVIEW_SPAN=7200;
export const BUILDING_OVERVIEW_TILE_LIMIT=BUILDING_TILE_BUDGET*4;
// Current packed building footprints can extend up to 213m outside the
// representative-point tile (see city-stream collision coverage).
const OWNER_MARGIN=216;
const MAX_HEIGHT=350;
export const BUILDING_CAMERA_TILT=.61;
type Rect={left:number;right:number;top:number;bottom:number};
export type OverviewReason='span'|'budget'|null;
export type ViewportTilePlan={visible:string[];wanted:string[];overviewReason:OverviewReason};

/** Ground extent of the actual orthographic projection. The tilted view's
 * screen vertical span projects farther on the ground, and elevated roofs
 * towards the camera can be visible beyond that ground edge. */
export function buildingViewport(view:View,width:number,height:number):Rect{
 const aspect=Math.max(1,width)/Math.max(1,height),half=view.span/2;
 const vertical=half*(view.flat?1:Math.hypot(1,BUILDING_CAMERA_TILT));
 return {left:view.x-half*aspect,right:view.x+half*aspect,top:view.z-vertical,
  bottom:view.z+vertical+(view.flat?0:MAX_HEIGHT*BUILDING_CAMERA_TILT)};
}
const intersects=(a:Rect,b:Rect)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
/** Pin selection to the visible rectangle (including possible geometry
 * extending from adjacent owner tiles), never request an unbounded heap.
 * Preserve detail mode for a normal partial view; at >4x the detail budget,
 * the indexed overview is more informative than a sparse group of meshes. */
export function planViewportTiles(m:Pick<Manifest,'tileSize'|'tiles'>,view:View,width:number,height:number):ViewportTilePlan{
 const b=buildingViewport(view,width,height),halfW=Math.max(1,(b.right-b.left)/2),halfH=Math.max(1,(b.bottom-b.top)/2);
 const candidates=m.tiles.flatMap(t=>{
  const [i,j]=t.id.split('_').map(Number),x=i*m.tileSize,z=j*m.tileSize;
  if(!Number.isFinite(x)||!Number.isFinite(z))return [];
  const cell={left:x,right:x+m.tileSize,top:z,bottom:z+m.tileSize};
  const padded={left:cell.left-OWNER_MARGIN,right:cell.right+OWNER_MARGIN,top:cell.top-OWNER_MARGIN,bottom:cell.bottom+OWNER_MARGIN};
  if(!intersects(b,padded))return [];
  return [{id:t.id,core:intersects(b,cell),distance:Math.hypot((x+m.tileSize/2-view.x)/halfW,(z+m.tileSize/2-view.z)/halfH)}];
 }).sort((a,b)=>Number(b.core)-Number(a.core)||a.distance-b.distance||a.id.localeCompare(b.id));
 const visible=candidates.map(t=>t.id);
 const overviewReason=view.span>BUILDING_OVERVIEW_SPAN?'span':visible.length>BUILDING_OVERVIEW_TILE_LIMIT?'budget':null;
 return {visible,wanted:overviewReason?[]:visible.slice(0,BUILDING_TILE_BUDGET),overviewReason};
}
