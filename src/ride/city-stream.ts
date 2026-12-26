import type {RideBenchmark} from './ride-benchmark';
import {AccessExpiredError,checkAccessResponse,isAccessExpired} from '../auth/client-access';
import {recentTiles} from './recent-tiles';
import {withRideDeadline,linkRideSignals,RIDE_REQUEST_TIMEOUT_MS} from './request-deadline';
import {validDetailFeature,validBuildingFeature,validWaterRow} from './tile-validation';
import {createRoadIndex,type RideWorld,type RideRoad,type RideShape,type RideLandmark,type RoadMatch,type WorldPoint,type WorldBounds,insideRideBounds} from './world';
import type {Feature} from '../app/buildings/city-scene';
import {isAboveGroundBuilding} from './building-location';
import {OPEN_GROUND_Y,obstacleIndex} from './open-terrain';
import {insideCityLimit} from './city-limit';
import mappedPiers from './metro-piers.json';
import {metroFootprint,planMetroSupports,type PierRecord} from './metro-supports';
import {streetForm} from './street-form';
import {inFootprint} from './streetscape';
import hebbalLand from './hebbal-landmarks.json';
import {chooseDriveSurface,coveredUnderpass,gradeHits} from './grade-contact';
import {islandSurface,walkingSurfaceIndex,roadsideApproach,MAX_ROADSIDE_GAP,type GroundRideSurface} from './ride-surfaces';
import {detailObstacle,nonSurface,type DetailTile,type RoadDetail} from './road-detail';
import {speedHumpHeight} from './speed-humps';
import {rideMetroBuildingCollider} from './metro-station-clearance';
import {cityStreetSnapshot} from './street-details-scope';

export type StreetRecord=[number,string,number,-1|0|1,number,string,number,string,string,string,number,number,number,WorldPoint[],number[],{tag:string;motor:boolean}?,number[]?];
export type StreetTile={id:string;version:string;roads:StreetRecord[];walk:StreetRecord[];signals:[number,number,number][];structures:StreetRecord[];land:['water'|'green',WorldPoint[]][]};
export type ContextTile={id:string;bounds:WorldBounds;roads:RideRoad[];walk:RideRoad[];signals:NonNullable<RideWorld['signals']>;structures:NonNullable<RideWorld['structures']>;greens:RideShape[];water:RideShape[];index:ReturnType<typeof createRoadIndex>;form:ReturnType<typeof streetForm>;metro:ReturnType<typeof planMetroSupports>;walkSurface:ReturnType<typeof walkingSurfaceIndex>};
export type BuildingTile={id:string;bounds:WorldBounds;features:Feature[];collision:ReturnType<typeof obstacleIndex>};
type GradeStart={x:number;z:number;heading:number;wayId:number;nodeId:number;span:number;level:number;label:string};
type WaterGroup={bounds:WorldBounds;shapes:(RideShape&{sourceId:string})[]};
type WaterRow={id:string;bbox:WorldBounds;rings:WorldPoint[][]};
type WaterMask={version:number;origin:WorldPoint;source:{sha256:string;boundaryRelation:number;license:string};polygons:WaterRow[]};
type Index={gradeStarts?:GradeStart[];stats?:unknown;sourceDate?:unknown;version:string;tileSize:number;origin:WorldPoint;bounds:WorldBounds;tiles:string[]};
// Packed buildings are owned by their representative-point tile; footprints
// can extend beyond it. The current source has a maximum spill of 213m.
export const COLLISION_BUILDING_MARGIN=216;
export const COLLISION_DETAIL_MARGIN=2.5;
export const LOCAL_ROAD_MARGIN=65;
const SHAPE=/^-?\d{1,3}_-?\d{1,3}$/;
export const tileKey=(x:number,z:number,size:number)=>Math.floor(x/size)+'_'+Math.floor(z/size);
const metroByTile=new Map<string,PierRecord[]>();
for(const p of mappedPiers as unknown as PierRecord[]){
 if(p.state==='construction')continue;
 const id=tileKey(...p.point,600),rows=metroByTile.get(id);
 if(rows)rows.push(p);else metroByTile.set(id,[p]);
}
export function tileBox(id:string,size:number):WorldBounds{
 const [a,b]=id.split('_').map(Number);return [a*size,b*size,(a+1)*size,(b+1)*size];
}
export const boxDistance=(x:number,z:number,b:WorldBounds)=>Math.hypot(Math.max(b[0]-x,0,x-b[2]),Math.max(b[1]-z,0,z-b[3]));
function nearby(ids:Set<string>,size:number,x:number,z:number,r:number){
 const out:{id:string;distance:number}[]=[];
 for(let i=Math.floor((x-r)/size);i<=Math.floor((x+r)/size);i++)for(let j=Math.floor((z-r)/size);j<=Math.floor((z+r)/size);j++){
  const id=i+'_'+j;if(!ids.has(id))continue;const distance=boxDistance(x,z,tileBox(id,size));
  if(distance<=r)out.push({id,distance});
 }
 return out.sort((a,b)=>a.distance-b.distance);
}
async function getJson<T>(url:string,parent:AbortSignal,benchmark?:RideBenchmark,kind?:string,timeoutMs=RIDE_REQUEST_TIMEOUT_MS):Promise<T>{
 const started=performance.now();
 if(benchmark&&kind)benchmark.count(kind+'.requests');
 try{
  return await withRideDeadline(parent,async signal=>{
   const r=await fetch(url,{cache:'no-store',signal});checkAccessResponse(r);if(!r.ok)throw Error('City scenery request failed: '+r.status);
   if(!benchmark||!kind)return r.json() as Promise<T>;
   const payload=await r.text();benchmark.sample(kind+'.fetchBody',performance.now()-started);
   return benchmark.measure(kind+'.jsonParse',()=>JSON.parse(payload) as T);
  },timeoutMs);
 }catch(error){if(benchmark&&kind)benchmark.count(kind+(parent.aborted?'.aborted':'.failed'));throw error;}
}
export function decodeStreetTile(raw:StreetTile,id:string,index:Pick<Index,'version'|'tileSize'|'bounds'>):ContextTile{
 if(raw.id!==id||raw.version!==index.version||![raw.roads,raw.walk,raw.signals,raw.structures,raw.land].every(Array.isArray))
  throw Error('Street tile revision or format mismatch');
 const road=(r:StreetRecord):RideRoad=>({id:r[0],kind:r[1],width:r[2],oneway:r[3],lanes:r[4]||undefined,surface:r[5]||undefined,maxSpeedKph:r[6]||undefined,
  name:r[7],nameKn:r[8],sidewalk:r[9]||undefined,level:r[10],widthBasis:r[12]?'OSM width':r[4]?'Tagged lanes':'Class estimate',points:r[13],nodeIds:r[14]});
 const roads=raw.roads.map(road),walk=raw.walk.map(road);
 const roadIndex=createRoadIndex({roads,bounds:index.bounds}),form=streetForm(roads,roadIndex.isDrivable);
 const localPiers=metroByTile.get(id)??[], [ix,iz]=id.split('_').map(Number),adjacent:PierRecord[]=[];
 for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)adjacent.push(...(metroByTile.get((ix+dx)+'_'+(iz+dz))??[]));
 const structures:ContextTile['structures']=raw.structures.map((r,part)=>({id:r[0],part,kind:r[11]?'rail':'road',className:r[1],name:r[7],nameKn:r[8],
    points:r[13],nodeIds:r[14],width:r[2],widthBasis:'Class estimate',level:r[10],profile:r[16],sourceTag:r[15]?.tag,motor:r[15]?.motor,grade:r[10]<0?'underpass':r[11]?'elevated':'flyover',
    height:r[10]*5.6,tagBasis:'layer',oneway:r[3],lanes:r[4]||undefined,maxSpeedKph:r[6]||undefined}));
 const land=(kind:'water'|'green')=>raw.land.flatMap(([k,ring],i)=>k===kind?[{id:i,rings:[ring],kind}]:[]);
 const water=land('water');
 const metro=planMetroSupports(structures,(x,z,r)=>!roadIndex.isDrivable(x,z,-r)&&!form.isJunction(x,z)&&!water.some(w=>inFootprint([x,z],w.rings)),localPiers,adjacent);
 return {id,bounds:tileBox(id,index.tileSize),roads,walk,walkSurface:walkingSurfaceIndex(roads,walk),signals:raw.signals.map(([id,x,z])=>({id,x,z,kind:'traffic_signals'})),greens:land('green'),water,
   structures,index:roadIndex,form,metro};
}
export async function createCityStream(parent:AbortSignal,benchmark?:RideBenchmark,onAccessExpired?:()=>void,timeoutMs=RIDE_REQUEST_TIMEOUT_MS){
 const index=await getJson<Index>('/api/ride-city?rev=grade-corridors-v3',parent,benchmark,'index.street',timeoutMs);
 if(index.version!=='20261201-v2'||index.tileSize!==600||!Array.isArray(index.tiles)||index.tiles.length>6000||
    !index.tiles.every(t=>typeof t==='string'&&SHAPE.test(t))||index.origin[0]!==12.9716||index.origin[1]!==77.5946)throw Error('Bengaluru road index is unavailable.');
 const roads=new Map<string,ContextTile>(),buildings=new Map<string,BuildingTile>(), roadIds=new Set(index.tiles);
 const loads=new Map<string,AbortController>(),cooldown=new Map<string,number>();let buildingIds=new Set<string>(),detailIds=new Set<string>(),serial=0,closed=false,accessExpired=false,nextManifest=0,nextDetail=0,buildingPending:Promise<void>|undefined,detailPending:Promise<void>|undefined,buildingIndexed=false,detailIndexed=false,buildingFailed=false,detailFailed=false,tick=0;
 const details=new Map<string,DetailTile>(),detailBlocks=new Map<string,RoadDetail[]>(),detailWalk=new Map<string,ReturnType<typeof walkingSurfaceIndex>>();
 // Keep decoded CPU data for recent returns while the renderer still drops distant GPU meshes.
 // Budgets use conservative relative weights; dense tiles consume more of the retained window.
 const geometryCost=(ring:readonly WorldPoint[])=>96+ring.length*120;
 const recentRoads=recentTiles<ContextTile>(28,15_000_000,t=>512+
  [...t.roads,...t.walk,...t.structures].reduce((n,r)=>n+256+geometryCost(r.points),0)+
  [...t.greens,...t.water].reduce((n,f)=>n+f.rings.reduce((a,r)=>a+geometryCost(r),0),0));
 const recentBuildings=recentTiles<BuildingTile>(12,15_000_000,t=>512+
  t.features.reduce((n,f)=>n+256+f.rings.reduce((a,r)=>a+geometryCost(r),0),0));
 type WarmDetail={data:DetailTile;blocks:RoadDetail[];walk:ReturnType<typeof walkingSurfaceIndex>};
 const recentDetails=recentTiles<WarmDetail>(24,6_000_000,t=>512+
  t.data.features.reduce((n,f)=>n+240+(f.points?geometryCost(f.points):0)+(f.rings?.reduce((a,r)=>a+geometryCost(r),0)??0),0));
 const shared=new AbortController();
 function expireAccess(){
  if(closed||accessExpired)return;
  accessExpired=true;shared.abort();for(const c of loads.values())c.abort();onAccessExpired?.();
 }
 async function streamJson<T>(url:string,signal:AbortSignal,kind:string):Promise<T>{
  if(accessExpired)throw new AccessExpiredError();
  try{const data=await getJson<T>(url,signal,benchmark,kind,timeoutMs);if(accessExpired)throw new AccessExpiredError();return data;}
  catch(error){if(isAccessExpired(error))expireAccess();if(accessExpired)throw new AccessExpiredError();throw error;}
 }
 const waterGroups=new Map<string,WaterGroup>();let waterIndex:ReturnType<typeof obstacleIndex>|undefined,nextWater=0,waterFailed=false,waterPending=false;
 function refreshWater(){
  if(closed||accessExpired||waterIndex||waterPending||performance.now()<nextWater)return;
  waterPending=true;
  void streamJson<WaterMask>('/ride/open-water.json',shared.signal,'index.water').then(m=>{
   if(m.version!==1||m.source?.boundaryRelation!==7902476||m.source.license!=='ODbL-1.0'||m.source.sha256!=='0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544'||
      m.origin?.[0]!==index.origin[0]||m.origin[1]!==index.origin[1]||!Array.isArray(m.polygons)||m.polygons.length>4000||!m.polygons.every(validWaterRow))throw Error('Water mask provenance or geometry mismatch');
   if(closed||accessExpired)return;
   // Build the complete replacement privately. A malformed later polygon must
   // never leave partially published water groups or duplicate them on retry.
   const groups=new Map<string,WaterGroup>();
   const shapes=m.polygons.map((r,i)=>{
    const shape={id:i,kind:'water',rings:r.rings,sourceId:r.id};
    const [x,z,u,v]=r.bbox,key=tileKey((x+u)/2,(z+v)/2,600),g=groups.get(key);
    if(g){g.shapes.push(shape);g.bounds=[Math.min(g.bounds[0],x),Math.min(g.bounds[1],z),Math.max(g.bounds[2],u),Math.max(g.bounds[3],v)];}
    else groups.set(key,{bounds:r.bbox.slice() as WorldBounds,shapes:[shape]});
    return shape;
   });
   const collision=obstacleIndex(shapes);
   if(closed||accessExpired)return;
   waterGroups.clear();for(const [id,group] of groups)waterGroups.set(id,group);
   waterIndex=collision;waterFailed=false;
  }).catch(()=>{waterFailed=true;}).finally(()=>{waterPending=false;nextWater=performance.now()+7500;});
 }
 refreshWater();
 const dispose=()=>{closed=true;shared.abort();for(const c of loads.values())c.abort();loads.clear();roads.clear();buildings.clear();details.clear();detailBlocks.clear();detailWalk.clear();waterGroups.clear();waterIndex=undefined;recentRoads.clear();recentBuildings.clear();recentDetails.clear();cooldown.clear();parent.removeEventListener('abort',dispose);};
 if(parent.aborted)dispose();else parent.addEventListener('abort',dispose,{once:true});
 function refreshBuildingIndex(){
  if(closed||accessExpired||buildingIndexed||buildingPending||performance.now()<nextManifest)return buildingPending;
  buildingPending=streamJson<{origin:WorldPoint;tileSize:number;tiles:{id:string}[]}>('/api/buildings',shared.signal,'index.buildings').then(data=>{
   if(data.tileSize!==1200||data.origin[0]!==index.origin[0]||data.origin[1]!==index.origin[1]||!Array.isArray(data.tiles)||data.tiles.length>1000||!data.tiles.every(t=>typeof t?.id==='string'&&SHAPE.test(t.id)))throw Error('Incompatible building index');
   if(!closed&&!accessExpired){buildingIds=new Set(data.tiles.map(t=>t.id));buildingIndexed=true;buildingFailed=false;}
  }).catch(()=>{buildingFailed=true;}).finally(()=>{buildingPending=undefined;nextManifest=performance.now()+8000;});
  return buildingPending;
 }
 refreshBuildingIndex();
 function refreshDetailIndex(){
  if(closed||accessExpired||detailIndexed||detailPending||performance.now()<nextDetail)return detailPending;
  detailPending=streamJson<{origin:WorldPoint;tileSize:number;version:number;tiles:string[]}>('/api/ride-street-detail',shared.signal,'index.detail').then(d=>{
   if(d.version!==1||d.tileSize!==600||d.origin[0]!==index.origin[0]||d.origin[1]!==index.origin[1]||!Array.isArray(d.tiles)||d.tiles.length>3500||!d.tiles.every(id=>typeof id==='string'&&SHAPE.test(id)))throw Error('Incompatible street detail index');
   if(!closed&&!accessExpired){detailIds=new Set(d.tiles);detailIndexed=true;detailFailed=false;}
  }).catch(()=>{detailFailed=true;}).finally(()=>{detailPending=undefined;nextDetail=performance.now()+8000;});
  return detailPending;
 }
 refreshDetailIndex();
 async function readDetail(id:string,signal:AbortSignal):Promise<WarmDetail>{
  const r=await streamJson<DetailTile>('/api/ride-street-detail?tile='+id,signal,'detail');
  const started=benchmark?performance.now():0;
  if(r.version!==1||r.id!==id||!Array.isArray(r.features)||r.features.length>20000||!r.features.every(validDetailFeature))throw Error('Invalid street detail tile');
  const blocks=r.features.filter(f=>['median','guard_rail','jersey_barrier','bollard'].includes(f.kind));
  const walk=walkingSurfaceIndex([],[],r.features);
  benchmark?.sample('detail.decodeIndex',performance.now()-started);
  return {data:r,blocks,walk};
 }
 function publishDetail(id:string,t:WarmDetail){detailBlocks.set(id,t.blocks);detailWalk.set(id,t.walk);details.set(id,t.data);}
 async function readBuilding(id:string,signal:AbortSignal):Promise<BuildingTile>{
  const r=await streamJson<{id:string;buildings:Feature[]}>('/api/buildings?tile='+id,signal,'buildings');
  const started=benchmark?performance.now():0;
  if(r.id!==id||!Array.isArray(r.buildings)||r.buildings.length>25000||!r.buildings.every(validBuildingFeature))throw Error('Invalid building tile');
  const features=r.buildings.filter(isAboveGroundBuilding);
  const tile={id,bounds:tileBox(id,1200),features,collision:obstacleIndex(features.map(rideMetroBuildingCollider))};
  benchmark?.sample('buildings.decodeIndex',performance.now()-started);
  return tile;
 }
 // Resolve collision data at the actual snapped start, not the search seed.
 // Stage privately so rendering the previous location cannot evict the new
 // collision data while requests are pending.
 async function primeCollision(x:number,z:number,requested?:AbortSignal){
  const own=new AbortController(),{signal,release}=linkRideSignals([shared.signal,own.signal,...(requested?[requested]:[])]);
  const b=new Map<string,BuildingTile>(),d=new Map<string,WarmDetail>(),r=new Map<string,ContextTile>();
  const warmB=new Map<string,BuildingTile>(),warmD=new Map<string,WarmDetail>(),warmR=new Map<string,ContextTile>();
  try{
   signal.throwIfAborted();
   await withRideDeadline(signal,async()=>{await Promise.all([refreshBuildingIndex(),refreshDetailIndex()]);},timeoutMs);
   if(accessExpired)throw new AccessExpiredError();
   if(!buildingIndexed||!detailIndexed)throw Error('Collision map is unavailable. Retry the start.');
   await Promise.all([
    ...nearby(roadIds,600,x,z,150).map(async({id})=>{
     const active=roads.get(id),cached=active?undefined:recentRoads.take(id);if(cached)warmR.set(id,cached);
     r.set(id,active??cached??await readRoad(id,signal));
    }),
    ...nearby(buildingIds,1200,x,z,COLLISION_BUILDING_MARGIN+8).map(async({id})=>{
     const active=buildings.get(id),cached=active?undefined:recentBuildings.take(id);if(cached)warmB.set(id,cached);
     b.set(id,active??cached??await readBuilding(id,signal));
    }),
    ...nearby(detailIds,600,x,z,COLLISION_DETAIL_MARGIN+8).map(async({id})=>{
     const active=details.get(id),cached=active?undefined:recentDetails.take(id);if(cached)warmD.set(id,cached);
     d.set(id,active?{data:active,blocks:detailBlocks.get(id)!,walk:detailWalk.get(id)!}:cached??await readDetail(id,signal));
    })
   ]);
   signal.throwIfAborted();
   for(const [id,t] of r)if(!roads.has(id)){recentRoads.take(id);roads.set(id,t);serial++;}
   for(const [id,t] of b)if(!buildings.has(id)){recentBuildings.take(id);buildings.set(id,t);}
   for(const [id,t] of d)if(!details.has(id)){recentDetails.take(id);publishDetail(id,t);}
  }catch(error){
   if(!closed&&!accessExpired){
    for(const [id,t] of warmR)if(!roads.has(id))recentRoads.put(id,t);
    for(const [id,t] of warmB)if(!buildings.has(id))recentBuildings.put(id,t);
    for(const [id,t] of warmD)if(!details.has(id))recentDetails.put(id,t);
   }
   if(accessExpired)throw new AccessExpiredError();throw error;
  }finally{own.abort();release();}
 }
 async function readRoad(id:string,signal:AbortSignal){
  const raw=await streamJson<StreetTile>('/api/ride-city?rev=grade-corridors-v3&tile='+id,signal,'street');
  signal.throwIfAborted();
  return benchmark?benchmark.measure('street.decodeIndex',()=>decodeStreetTile(raw,id,index)):decodeStreetTile(raw,id,index);
 }
 async function getRoad(id:string,signal:AbortSignal){
  const decoded=await readRoad(id,signal);
  if(!signal.aborted&&!closed){roads.set(id,decoded);serial++;}
 }
 function restoreRoad(id:string){
  if(roads.has(id))return;
  const cached=recentRoads.take(id);
  if(cached){roads.set(id,cached);serial++;benchmark?.count('street.warmHits');}
 }
 function restoreBuilding(id:string){
  if(buildings.has(id))return;
  const cached=recentBuildings.take(id);
  if(cached){buildings.set(id,cached);benchmark?.count('buildings.warmHits');}
 }
 function restoreDetail(id:string){
  if(details.has(id))return;
  const cached=recentDetails.take(id);
  if(cached){details.set(id,cached.data);detailBlocks.set(id,cached.blocks);detailWalk.set(id,cached.walk);benchmark?.count('detail.warmHits');}
 }
 async function prime(x:number,z:number,requested?:AbortSignal){
  if(accessExpired)throw new AccessExpiredError();
  if(closed)throw Error('Ride scenery is closed');
  const own=new AbortController(),{signal,release}=linkRideSignals([shared.signal,own.signal,...(requested?[requested]:[])]);
  signal.throwIfAborted();
  // Publish the complete destination together, after all required tiles are
  // ready. The old rider's frame loop must not evict a half-fetched destination.
  const staged=new Map<string,ContextTile>(),warm=new Map<string,ContextTile>();
  try{
   await Promise.all(nearby(roadIds,600,x,z,150).map(async ({id})=>{
    const active=roads.get(id),cached=active?undefined:recentRoads.take(id);
    if(cached)warm.set(id,cached);
    staged.set(id,active??cached??await readRoad(id,signal));
   }));
   if(accessExpired)throw new AccessExpiredError();
   signal.throwIfAborted();
   for(const [id,tile] of staged)if(!roads.has(id)){
    // The old view may have evicted a staged active tile in the meantime.
    recentRoads.take(id);roads.set(id,tile);serial++;
    if(warm.has(id))benchmark?.count('street.warmHits');
   }
   nearby(roadIds,600,x,z,630).forEach(({id})=>restoreRoad(id));
   nearby(buildingIds,1200,x,z,620).forEach(({id})=>restoreBuilding(id));
   nearby(detailIds,600,x,z,465).forEach(({id})=>restoreDetail(id));
  }catch(error){
   for(const [id,tile] of warm)if(!closed&&!accessExpired&&!roads.has(id))recentRoads.put(id,tile);
   if(accessExpired)throw new AccessExpiredError();throw error;
  }finally{own.abort();release();}
 }
 function update(x:number,z:number,heading:number,speed:number,force=false){
  if(closed||accessExpired)return;
  refreshBuildingIndex();refreshDetailIndex();refreshWater();
  const now=performance.now();if(!force&&now-tick<160)return;tick=now;
  const anticipation=Math.min(230,Math.max(50,speed*6)),ax=x+Math.sin(heading)*anticipation,az=z-Math.cos(heading)*anticipation;
  const wantRoad=nearby(roadIds,600,x,z,630).map(p=>({...p,distance:Math.min(p.distance,boxDistance(ax,az,tileBox(p.id,600))+50)})).sort((a,b)=>a.distance-b.distance);
  const wantBuilding=nearby(buildingIds,1200,x,z,620),wantDetail=nearby(detailIds,600,x,z,465);
  const keep=new Set([...wantRoad.map(p=>'r'+p.id),...wantBuilding.map(p=>'b'+p.id),...wantDetail.map(p=>'d'+p.id)]);
  for(const [key,c] of loads)if(!keep.has(key))c.abort();
  for(const [id,t] of roads)if(boxDistance(x,z,t.bounds)>920){recentRoads.put(id,t);roads.delete(id);serial++;benchmark?.count('street.evicted');}
  for(const [id,t] of buildings)if(boxDistance(x,z,t.bounds)>920){recentBuildings.put(id,t);buildings.delete(id);benchmark?.count('buildings.evicted');}
  for(const [id,data] of details)if(boxDistance(x,z,tileBox(id,600))>780){
   const blocks=detailBlocks.get(id),walk=detailWalk.get(id);
   if(blocks&&walk)recentDetails.put(id,{data,blocks,walk});
   details.delete(id);detailBlocks.delete(id);detailWalk.delete(id);benchmark?.count('detail.evicted');
  }
  wantRoad.forEach(({id})=>restoreRoad(id));
  wantBuilding.forEach(({id})=>restoreBuilding(id));
  wantDetail.forEach(({id})=>restoreDetail(id));
  for(const [key,until] of cooldown)if(until<=now)cooldown.delete(key);
  const load=(kind:'r'|'b'|'d',id:string)=>{
   const key=kind+id;if(loads.has(key)||cooldown.has(key)||(kind==='r'?roads.has(id):kind==='b'?buildings.has(id):details.has(id)))return;
   const own=new AbortController();loads.set(key,own);
   const timer=setTimeout(()=>own.abort('timeout'),12000);
   const p=kind==='r'?getRoad(id,own.signal):kind==='d'?readDetail(id,own.signal).then(t=>{
    if(!own.signal.aborted&&!closed&&!accessExpired)publishDetail(id,t);
   }):readBuilding(id,own.signal).then(t=>{
    if(!own.signal.aborted&&!closed&&!accessExpired)buildings.set(id,t);
   });
   void p.catch(()=>{if(!closed&&!accessExpired&&(!own.signal.aborted||own.signal.reason==='timeout'))cooldown.set(key,performance.now()+3800);}).finally(()=>{clearTimeout(timer);loads.delete(key);});
  };
  for(const {id} of wantRoad){if([...loads.keys()].filter(k=>k[0]==='r').length>=3)break;load('r',id);}
  for(const {id} of wantBuilding){if([...loads.keys()].filter(k=>k[0]==='b').length>=2)break;load('b',id);}
  for(const {id} of wantDetail){if([...loads.keys()].filter(k=>k[0]==='d').length>=2)break;load('d',id);}
  if(benchmark){benchmark.gauge('street.activeTiles',roads.size);benchmark.gauge('buildings.activeTiles',buildings.size);benchmark.gauge('detail.activeTiles',details.size);benchmark.gauge('tile.inFlight',loads.size);benchmark.gauge('street.warmTiles',recentRoads.size());benchmark.gauge('buildings.warmTiles',recentBuildings.size());benchmark.gauge('detail.warmTiles',recentDetails.size());}
 }
 function nearestRoad(x:number,z:number,r=120){
  let best:RoadMatch|null=null;
  for(const t of roads.values())if(boxDistance(x,z,t.bounds)<r+60){
   const match=t.index.nearestRoad(x,z,best?.distance||r);
   if(match&&(!best||match.distance<best.distance))best=match;
  }
  return best;
 }
 function isDrivable(x:number,z:number,inset=0){
  if(!insideRideBounds(index.bounds,x,z))return false;
  for(const t of roads.values())if(boxDistance(x,z,t.bounds)<60&&(t.index.isDrivable(x,z,inset)||t.form.isJunction(x,z)))return true;
  return false;
 }
 function sampleSurface(x:number,z:number,referenceY?:number,pad=0){
  if(!insideRideBounds(index.bounds,x,z))return undefined;
  let ground=false;const hits:ReturnType<typeof gradeHits>=[];
  for(const t of roads.values())if(boxDistance(x,z,t.bounds)<65){
   if(!ground&&(t.index.isDrivable(x,z,-pad)||t.form.isJunction(x,z)))ground=true;
   for(const hit of gradeHits(t.structures,x,z,pad))hits.push(hit);
  }
  return chooseDriveSurface(ground,hits,referenceY);
 }
 function nearbyDetails(x:number,z:number,r:number):RoadDetail[]{
  return nearby(detailIds,600,x,z,r).flatMap(({id})=>details.get(id)?.features??[]);
 }
 function detailNeighbours(x:number,z:number,pad=2.5){
  const x0=Math.floor((x-pad)/600),x1=Math.floor((x+pad)/600),z0=Math.floor((z-pad)/600),z1=Math.floor((z+pad)/600), ids:string[]=[];
  for(let a=x0;a<=x1;a++)for(let b=z0;b<=z1;b++)ids.push(a+'_'+b);
  return ids;
 }
 function contactDetail(x:number,z:number,pad=0,solidOnly=false){
  for(const id of detailNeighbours(x,z)){
   if(detailBlocks.get(id)?.some(f=>(!solidOnly||f.kind!=='median')&&detailObstacle(f,x,z,pad)))return true;
  }
  if(!solidOnly)for(const tile of roads.values())if(boxDistance(x,z,tile.bounds)<38&&tile.form.isMedian(x,z,pad))return true;
  return false;
 }
 function rideSurfaceAt(x:number,z:number,referenceY?:number,pad=0): (GroundRideSurface&{grade?:NonNullable<ReturnType<typeof sampleSurface>>['grade']})|undefined{
  const base=sampleSurface(x,z,referenceY,0);
  if(base?.grade&&Math.abs(base.grade.height)>.28)return {...base,kind:'road',curbHeight:0,grip:1};
  if(Math.abs(referenceY??0)>.85)return base?{...base,kind:'road',curbHeight:0,grip:1}:undefined;
  const ids=detailNeighbours(x,z,MAX_ROADSIDE_GAP+2), atRoad=base??sampleSurface(x,z,referenceY,Math.min(pad,.12));
  const shoulder=Math.min(.30,pad);
  for(const id of ids)for(const f of detailBlocks.get(id)??[]){
   if(f.kind!=='median'||!f.rings||nonSurface(f))continue;
   const terrain=islandSurface(f.rings,x,z,.20,atRoad?0:.13+shoulder);
   if(terrain)return terrain;
  }
  for(const tile of roads.values())if(boxDistance(x,z,tile.bounds)<32&&tile.form.isMedian(x,z,atRoad?0:.13+shoulder))
   return {kind:'divider',height:.237,curbHeight:.237,grip:.59};
  if(atRoad){
   const hump=!atRoad.grade?speedHumpHeight(x,z,id=>roads.has(id)):0;
   return {...atRoad,height:atRoad.height+hump,kind:'road',curbHeight:0,grip:1};
  }
  let foot:GroundRideSurface|undefined;
  for(const id of ids)foot=detailWalk.get(id)?.(x,z,.15+shoulder)??foot;
  if(foot)return foot;
  for(const tile of roads.values())if(boxDistance(x,z,tile.bounds)<28){const s=tile.walkSurface(x,z,.17+shoulder);if(s)return s;}

  // Separate OSM carriageway and footway widths leave gaps of several metres
  // even when both are drawn correctly. Bridge only the immediate verge;
  // never join a deck to ground, open water or a distant path.
  if(!insideCityLimit(x,z))return;
  const road=nearestRoad(x,z,25);
  if(!road)return;
  const roadEdge=Math.max(0,road.distance-road.road.width*.5);
  if(roadEdge>MAX_ROADSIDE_GAP)return;
  let soft=Infinity;
  for(const id of ids){
   soft=Math.min(soft,detailWalk.get(id)?.(x,z,MAX_ROADSIDE_GAP)?.edgeDistance??Infinity);
   for(const f of detailBlocks.get(id)??[])if(f.kind==='median'&&f.rings&&!nonSurface(f)){
    soft=Math.min(soft,islandSurface(f.rings,x,z,.20,MAX_ROADSIDE_GAP)?.edgeDistance??Infinity);
   }
  }
  for(const tile of roads.values())if(boxDistance(x,z,tile.bounds)<28){
   soft=Math.min(soft,tile.form.medianDistance(x,z),tile.walkSurface(x,z,MAX_ROADSIDE_GAP)?.edgeDistance??Infinity);
  }
  const access=roadsideApproach(roadEdge,soft);
  if(!access)return;
  for(const tile of roads.values())if(boxDistance(x,z,tile.bounds)<28&&tile.water.some(w=>inFootprint([x,z],w.rings)))return;
  if(Math.hypot(hebbalLand.lake.x-x,hebbalLand.lake.z-z)<900&&inFootprint([x,z],hebbalLand.lake.rings as WorldPoint[][]))return;
  return access;
 }
 function buildingCoverage(x:number,z:number){
  if(!buildingIndexed)return buildingFailed?'retry':'loading';
  const check=nearby(buildingIds,1200,x,z,COLLISION_BUILDING_MARGIN);
  const missing=check.filter(({id})=>!buildings.has(id));
  return missing.length?(missing.some(({id})=>cooldown.has('b'+id))?'retry':'loading'):'loaded';
 }
 function detailCoverage(x:number,z:number){
  if(!detailIndexed)return detailFailed?'retry':'loading';
  const missing=detailNeighbours(x,z,COLLISION_DETAIL_MARGIN).filter(id=>detailIds.has(id)&&!details.has(id));
  return missing.length?(missing.some(id=>cooldown.has('d'+id))?'retry':'loading'):'loaded';
 }
 function buildingAt(x:number,z:number,y:number){
  for(const tile of buildings.values()){
   // The footprint index itself is spatially bounded. OSM buildings can
   // straddle tiles because each has a single representative-point owner.
   const hit=tile.collision(x,z,y);
   if(hit)return hit;
  }
  return undefined;
 }
 function waterAt(x:number,z:number){
  if(waterIndex)return !!waterIndex(x,z);
  if(Math.hypot(hebbalLand.lake.x-x,hebbalLand.lake.z-z)<900&&inFootprint([x,z],hebbalLand.lake.rings as WorldPoint[][]))return true;
  for(const tile of roads.values())if(tile.water.some(w=>inFootprint([x,z],w.rings)))return true;
  return false;
 }
 function waterCoverage(){return waterIndex?'loaded':waterFailed?'retry':'loading';}
 function openTrenchAt(x:number,z:number){
  for(const tile of roads.values())if(boxDistance(x,z,tile.bounds)<36&&gradeHits(tile.structures,x,z,.15).some(
   h=>h.height<-.48&&!(h.height< -3.85&&coveredUnderpass(h.road.sourceTag))))return true;
  return false;
 }
 function citySurfaceAt(x:number,z:number,y?:number,pad=0):ReturnType<typeof rideSurfaceAt>{
  const mapped=rideSurfaceAt(x,z,y,pad);
  if(mapped)return mapped;
  if(Math.abs(y??0)>1.02||!insideCityLimit(x,z)||buildingCoverage(x,z)!=='loaded'||waterCoverage()!=='loaded'||groundStatus(x,z)!=='loaded'||waterAt(x,z)||openTrenchAt(x,z))return;
  return {kind:'ground',height:OPEN_GROUND_Y,curbHeight:0,grip:.63};
 }
 function contactMetro(x:number,z:number){
  for(const tile of roads.values())if(boxDistance(x,z,tile.bounds)<38&&tile.metro.some(p=>metroFootprint(p,x,z)))return true;
  return false;
 }
 function boundaryStatus(x:number,z:number){
  return insideCityLimit(x,z)?groundStatus(x,z):'city-limit';
 }
 // Explicit return retry bypasses only the local failed-request backoff;
 // it does not reset unrelated tiles or expand any cache budget.
 function retryLocal(x:number,z:number){
  if(closed||accessExpired)return;
  for(const {id} of nearby(roadIds,600,x,z,LOCAL_ROAD_MARGIN))cooldown.delete('r'+id);
  for(const {id} of nearby(buildingIds,1200,x,z,COLLISION_BUILDING_MARGIN))cooldown.delete('b'+id);
  for(const id of detailNeighbours(x,z,COLLISION_DETAIL_MARGIN))cooldown.delete('d'+id);
  if(buildingFailed){buildingFailed=false;nextManifest=0;}
  if(detailFailed){detailFailed=false;nextDetail=0;}
  if(waterFailed){waterFailed=false;nextWater=0;}
 }
 function groundStatus(x:number,z:number){
  const ids=nearby(roadIds,600,x,z,LOCAL_ROAD_MARGIN);
  return ids.some(({id})=>!roads.has(id))?(ids.some(({id})=>cooldown.has('r'+id))?'retry':'loading'):'loaded';
 }
 return {bounds:index.bounds,snapshotStats:cityStreetSnapshot(index.stats,index.sourceDate),roads,buildings,details,prime,primeCollision,update,retryLocal,dispose,expireAccess,get accessExpired(){return accessExpired;},nearestRoad,isDrivable,sampleSurface,rideSurfaceAt,citySurfaceAt,buildingAt,buildingCoverage,detailCoverage,waterAt,waterGroups,waterCoverage,openTrenchAt,nearbyDetails,contactDetail,contactMetro,groundStatus,boundaryStatus,insideCity:insideCityLimit,gradeStarts:index.gradeStarts??[],get serial(){return serial;},get buildingsReady(){return buildingIndexed;}};
}
export type CityStream=Awaited<ReturnType<typeof createCityStream>>;
const SEEDS:[string,string,string,number,number][]=[
 ['majestic','Majestic · Kempegowda Bus Stand','ಮೆಜೆಸ್ಟಿಕ್',12.9772,77.5744],
 ['indiranagar','Indiranagar · 100 Feet Road','ಇಂದಿರಾನಗರ',12.9783,77.6408],
 ['indiranagar-metro','Indiranagar · Metro viaduct','ಇಂದಿರಾನಗರ ಮೆಟ್ರೋ',12.97821,77.63845],
 ['koramangala','Koramangala · 80 Feet Road','ಕೋರಮಂಗಲ',12.9352,77.6209],
 ['jayanagar','Jayanagar · 4th Block','ಜಯನಗರ',12.9253,77.5844],
 ['malleshwaram','Malleshwaram · Sampige Road','ಮಲ್ಲೇಶ್ವರಂ',13.0058,77.5726],
 ['yeshwanthpur','Yeshwanthpur','ಯಶವಂತಪುರ',13.0284,77.5389],
 ['yelahanka','Yelahanka New Town','ಯಲಹಂಕ',13.0965,77.5759],
 ['hebbal','Hebbal · flyover and lake junction','ಹೆಬ್ಬಾಳ',13.0429,77.5907],
 ['hebbal-orr-west','Hebbal · Outer Ring Road from west','ಹೆಬ್ಬಾಳ',13.0432,77.5855],
 ['hebbal-orr-east','Hebbal · Outer Ring Road from east','ಹೆಬ್ಬಾಳ',13.0421,77.59385],
 ['whitefield','Whitefield · Hope Farm','ವೈಟ್‌ಫೀಲ್ಡ್',12.9867,77.7528],
 ['marathahalli','Marathahalli','ಮಾರತಹಳ್ಳಿ',12.9554,77.7000],
 ['begur','Begur','ಬೇಗೂರು',12.8795,77.6328],
 ['rr-nagar','Rajarajeshwari Nagar','ರಾಜರಾಜೇಶ್ವರಿ ನಗರ',12.9197,77.5180],
 ['kengeri','Kengeri','ಕೆಂಗೇರಿ',12.9178,77.4840],
 ['banashankari','Banashankari','ಬನಶಂಕರಿ',12.9254,77.5468],
];
export const cityLandmarks:RideLandmark[]=SEEDS.map(([id,name,nameKn,lat,lon])=>{
 const scale=Math.PI*6371008.8/180;
 return {id,name,nameKn,x:(lon-77.5946)*scale*Math.cos(12.9716*Math.PI/180),z:(12.9716-lat)*scale,heading:0,nodeId:0,wayId:0,road:name,clearRun:0};
});
// Actual surface-road approaches. Do not spawn in platforms or rail yards.
cityLandmarks.push(
 {id:'kr-market',name:'KR Market · heritage frontage',nameKn:'ಕೃಷ್ಣರಾಜೇಂದ್ರ ಮಾರುಕಟ್ಟೆ',
  x:-2040,z:740.88,heading:1.10,nodeId:0,wayId:358326661,road:'City Market frontage',clearRun:32},
 {id:'kr-market-bus',name:'KR Market · SJP Road bus terminus',nameKn:'ಕೃಷ್ಣರಾಜೇಂದ್ರ ಮಾರುಕಟ್ಟೆ ಬಸ್ ನಿಲ್ದಾಣ',
  x:-1889,z:798.81,heading:1.81,nodeId:0,wayId:36897684,road:'SJP Road',clearRun:38},
 {id:'majestic-rail',name:'Majestic · KSR Bengaluru entrance',nameKn:'ಕ್ರಾಂತಿವೀರ ಸಂಗೊಳ್ಳಿ ರಾಯಣ್ಣ ರೈಲ್ವೆ ನಿಲ್ದಾಣ',
  x:-2577.88,z:-641.4,heading:3.11,nodeId:0,wayId:454013131,road:'Gubbi Thotadappa Road',clearRun:45},
);
// Fourth Cross Road approaches the mapped station from its street-facing side.
cityLandmarks.push({id:'indiranagar-station-front',name:'Indiranagar · Metro station approach',nameKn:'ಇಂದಿರಾನಗರ ಮೆಟ್ರೋ',
 x:4796.70,z:-716,heading:-.04,nodeId:0,wayId:59358759,road:'4th Cross Road',clearRun:25});
// 15 metres upstream of the first mapped hump on southbound Convent Road.
cityLandmarks.push({id:'convent-humps',name:'Convent Road · mapped speed humps',nameKn:'ಕಾನ್ವೆಂಟ್ ರಸ್ತೆ',
 x:866.735,z:281.93,heading:2.7616,nodeId:0,wayId:23029281,road:'Convent Road',clearRun:90});
// Fixed viewpoints on existing road lines, not on sidewalks or in the lake.
cityLandmarks.push(
 {id:'hebbal-lake',name:'Hebbal Lake · Outer Ring Road',nameKn:'ಹೆಬ್ಬಾಳ ಕೆರೆ',
  x:-825.15,z:-7915.42,heading:-1.398,nodeId:0,wayId:369786367,road:'Outer Ring Road',clearRun:65},
 {id:'hebbal-kempapura',name:'Hebbal Kempapura · Esteem Mall frontage',nameKn:'ಹೆಬ್ಬಾಳ ಕೆಂಪಾಪುರ',
  x:-186.99,z:-8643.77,heading:-2.864,nodeId:0,wayId:1275566806,road:'Bellary Road',clearRun:65},
 {id:'hebbal-baptist',name:'Hebbal · Bangalore Baptist Hospital',nameKn:'ಬೆಂಗಳೂರು ಬಾಪ್ಟಿಸ್ಟ್ ಆಸ್ಪತ್ರೆ',
  x:-629.02,z:-7102.70,heading:.383,nodeId:0,wayId:377857856,road:'Bellary Road',clearRun:62},
);
// Existing public roads serve these Sahakaranagar viewpoints; the park
// paths, worship compound and residential driveways are not spawn areas.
cityLandmarks.push(
 {id:'sahakaranagar',name:'Sahakaranagar · Balamuri Vinayaka Temple',nameKn:'ಸಹಕಾರನಗರ · ಬಲಮುರಿ ಸಿದ್ಧಿ ವಿನಾಯಕ',
  x:-1052.14,z:-10181.21,heading:-.94,nodeId:0,wayId:238290246,road:'13th Main Road',clearRun:37},
 {id:'sahakaranagar-main-park',name:'Sahakaranagar · Main Road walking park',nameKn:'ಸಹಕಾರನಗರ · ಮುಖ್ಯರಸ್ತೆ ಉದ್ಯಾನ',
  x:-963.38,z:-10115.49,heading:.93,nodeId:0,wayId:238290246,road:'13th Main Road',clearRun:50},
 {id:'sahakaranagar-cqal',name:'Sahakaranagar · CQAL C Block Park',nameKn:'ಸಹಕಾರನಗರ · ಸಿ ಬ್ಲಾಕ್ ಉದ್ಯಾನ',
  x:-1343.57,z:-10170.66,heading:-.93,nodeId:0,wayId:200771551,road:'9th Main Road',clearRun:26},
);
// At-grade starts near local streets, not on platform, island or expressway art.
cityLandmarks.push(
 {id:'kodigehalli-gate',name:'Kodigehalli Gate · Ballari Road',nameKn:'ಕೊಡಿಗೇಹಳ್ಳಿ ಗೇಟ್',
  x:-149.12,z:-9464,heading:.034,nodeId:0,wayId:1275217898,road:'Ballari Road',clearRun:56},
 {id:'kodigehalli',name:'Kodigehalli · Main Road',nameKn:'ಕೊಡಿಗೇಹಳ್ಳಿ · ಮುಖ್ಯ ರಸ್ತೆ',
  x:-1949.64,z:-9833.53,heading:-.45,nodeId:0,wayId:674699435,road:'Kodigehalli Road',clearRun:30},
 {id:'kodigehalli-halt',name:'Kodigehalli Halt · railway station',nameKn:'ಕೊಡಿಗೇಹಳ್ಳಿ ರೈಲು ನಿಲ್ದಾಣ',
  x:-1996.88,z:-10153.76,heading:-.97,nodeId:0,wayId:249189315,road:'Kodigehalli Main Road',clearRun:29},
 {id:'kodigehalli-underpass',name:'Kodigehalli · Railway underpass approach',nameKn:'ಕೊಡಿಗೇಹಳ್ಳಿ ರೈಲ್ವೆ ಕೆಳಸೇತುವೆ',
  x:-2249.98,z:-10066.45,heading:.897,nodeId:0,wayId:1461757093,road:'Kodigehalli Road',clearRun:30},
);
// Palace Grounds viewpoints use existing mapped carriageways, outside the
// private event halls and palace building. The exterior approach is an
// already mapped service way, not a newly opened entrance.
cityLandmarks.push(
 {id:'palace-grounds',name:'Palace Grounds · Bellary Road / Gate 6',nameKn:'ಅರಮನೆ ಮೈದಾನ · ಗೇಟ್ ೬',
  x:-1150.39,z:-4023,heading:.053,nodeId:0,wayId:71523633,road:'Bellary Road',clearRun:80},
 {id:'palace-grounds-gate4',name:'Palace Grounds · Gayatri Vihar Gate 4',nameKn:'ಅರಮನೆ ಮೈದಾನ · ಗೇಟ್ ೪',
  x:-1156.22,z:-4160,heading:.04,nodeId:0,wayId:71523633,road:'Bellary Road',clearRun:65},
 {id:'palace-cross',name:'Bangalore Palace · Palace Cross Road',nameKn:'ಬೆಂಗಳೂರು ಅರಮನೆ · ಅರಮನೆ ಅಡ್ಡ ರಸ್ತೆ',
  x:-620.15,z:-2721.70,heading:1.1095,nodeId:0,wayId:257625424,road:'Palace Cross Road',clearRun:40},
 {id:'palace-exterior',name:'Bangalore Palace · exterior approach',nameKn:'ಬೆಂಗಳೂರು ಅರಮನೆ · ಹೊರಾಂಗಣ',
  x:-339.14,z:-2902.14,heading:2.36,nodeId:0,wayId:400436786,road:'Bangalore Palace approach',clearRun:22},
 {id:'palace-jayamahal',name:'Palace Grounds · Jayamahal Road',nameKn:'ಅರಮನೆ ಮೈದಾನ · ಜಯಮಹಲ್ ರಸ್ತೆ',
  x:-263.51,z:-4015.22,heading:.5592,nodeId:0,wayId:1322898455,road:'Jayamahal Road',clearRun:65},
);
// A source-mapped northbound surface approach to the Bellary Road pedestrian
// skywalk, clear of the adjoining underpass carriageway and its deck.
cityLandmarks.push({id:'sadashivanagar-bellary-skywalk',name:'Sadashivanagar · Bellary Road skywalk approach',nameKn:'ಸದಾಶಿವನಗರ · ಬಳ್ಳಾರಿ ರಸ್ತೆ',
 x:-1179.15,z:-4390,heading:-.0268,nodeId:0,wayId:161234109,road:'Bellary Road',clearRun:30});
// Existing Brigade Road surface approach, outside St Patrick's compound.
cityLandmarks.push({id:'ashok-nagar-st-patricks',name:"Ashok Nagar · St Patrick's Church gate",nameKn:'ಅಶೋಕ ನಗರ · ಸೇಂಟ್ ಪ್ಯಾಟ್ರಿಕ್ ಚರ್ಚ್',
 x:1316.76,z:125,heading:-2.842558,nodeId:0,wayId:23029284,road:'Brigade Road',clearRun:22});
// Public eastbound Residency Road approach to the Mayo Hall streetscape.
cityLandmarks.push({id:'ashok-nagar-mayo-hall',name:'Ashok Nagar · Mayo Hall approach',nameKn:'ಅಶೋಕ ನಗರ · ಮಯೊ ಹಾಲ್',
 x:1680,z:-201.9,heading:1.2297,nodeId:0,wayId:124316745,road:'Residency Road',clearRun:22});
// Existing southbound Brigade Road approach to the EVA Mall frontage.
cityLandmarks.push({id:'ashok-nagar-eva-mall',name:'Ashok Nagar · EVA Mall approach',nameKn:'ಅಶೋಕ ನಗರ · ಇವಾ ಮಾಲ್',
 x:1351.3,z:-5,heading:-2.97774,nodeId:0,wayId:764406991,road:'Brigade Road',clearRun:25});
// Permissive mapped one-way courtyard driveway; no pedestrian access changed.
cityLandmarks.push({id:'ashok-nagar-st-patricks-church',name:"Ashok Nagar · St Patrick's Church court",nameKn:'ಅಶೋಕ ನಗರ · ಸೇಂಟ್ ಪ್ಯಾಟ್ರಿಕ್ ಚರ್ಚ್',
 x:1233.5,z:141.8,heading:-2.7513573,nodeId:0,wayId:403474595,road:"St Patrick's Church driveway",clearRun:4});
// Existing public Commissariat Road surface approach to the mall corner.
cityLandmarks.push({id:'ashok-nagar-garuda-mall',name:'Ashok Nagar · Garuda Mall approach',nameKn:'ಅಶೋಕ ನಗರ · ಗರುಡ ಮಾಲ್',
 x:1710,z:68,heading:-2.93910433,nodeId:0,wayId:325833350,road:'Commissariat Road',clearRun:30});
// Public westbound State Bank Road approach to the Marksquare southern facade.
cityLandmarks.push({id:'shanthala-nagar-marksquare',name:'Shanthala Nagar · Marksquare approach',nameKn:'ಶಾಂತಲಾ ನಗರ · ಮಾರ್ಕ್ ಸ್ಕ್ವೇರ್',
 x:840,z:-147,heading:-1.5156457613,nodeId:0,wayId:1102326203,road:'State Bank Road',clearRun:25});
// Mapped permissive eastbound service driveway, not a public access guarantee.
cityLandmarks.push({id:'shanthala-nagar-marksquare-north',name:'Shanthala Nagar · Marksquare north entrance',nameKn:'ಶಾಂತಲಾ ನಗರ · ಮಾರ್ಕ್ ಸ್ಕ್ವೇರ್ ಉತ್ತರ ಪ್ರವೇಶ',
 x:753,z:-276,heading:1.62684977094,nodeId:0,wayId:1119414335,road:'Marksquare service driveway',clearRun:25});
// Public eastbound State Bank Road approach to the civic flag plaza.
cityLandmarks.push({id:'shanthala-nagar-national-flag-park',name:'Shanthala Nagar · National Flag Park approach',nameKn:'ಶಾಂತಲಾ ನಗರ · ರಾಷ್ಟ್ರಧ್ವಜ ಉದ್ಯಾನ',
 x:666,z:-167,heading:1.61128410396,nodeId:0,wayId:23029705,road:'State Bank Road',clearRun:25});
// Existing public southbound Lavelle Road approach to Umiya Landmark.
cityLandmarks.push({id:'shanthala-nagar-umiya-landmark',name:'Shanthala Nagar · Umiya Landmark approach',nameKn:'ಶಾಂತಲಾ ನಗರ · ಉಮಿಯಾ ಲ್ಯಾಂಡ್‌ಮಾರ್ಕ್',
 x:518,z:-534,heading:2.7093873379,nodeId:0,wayId:46728567,road:'Lavelle Road',clearRun:25});
// Existing public westbound MG Road approach, outside the private cathedral grounds.
cityLandmarks.push({id:'shanthala-nagar-st-marks-cathedral',name:"Shanthala Nagar · St. Mark's Cathedral approach",nameKn:'ಶಾಂತಲಾ ನಗರ · ಸೇಂಟ್ ಮಾರ್ಕ್ಸ್ ಕ್ಯಾಥೆಡ್ರಲ್',
 x:730,z:-548,heading:-1.53894613084,nodeId:0,wayId:161416663,road:'Mahatma Gandhi Road',clearRun:25});
// Existing mapped one-way service road, OSM access=yes; the east library
// approach itself is pedestrian-only and is never made a riding surface.
cityLandmarks.push({id:'sampangirama-nagar-childrens-library',name:"Sampangirama Nagar · Children's Library approach",nameKn:'ಸಂಪಂಗಿರಾಮ ನಗರ · ಮಕ್ಕಳ ಗ್ರಂಥಾಲಯ',
 x:-483.1,z:-445.24,heading:-.305201,nodeId:0,wayId:52057928,road:'Cubbon Park service road',clearRun:12});
// Existing public northwest-bound Cubbon Road approach. Site access and
// private lower building drives are not ride surfaces added by this start.
cityLandmarks.push({id:'vasanth-nagar-prestige-minsk-square',name:'Vasanth Nagar · Prestige Minsk Square approach',nameKn:'ವಸಂತ ನಗರ · ಪ್ರೆಸ್ಟೀಜ್ ಮಿನ್ಸ್ಕ್ ಸ್ಕ್ವೇರ್',
 x:242.5,z:-1064,heading:-1.236,nodeId:0,wayId:359476587,road:'Cubbon Road',clearRun:25});
// Public northbound Palace Road, outside the college campus.
cityLandmarks.push({id:'vasanth-nagar-mount-carmel-pu-college',name:'Vasanth Nagar · Mount Carmel PU College approach',nameKn:'ವಸಂತ ನಗರ · ಮೌಂಟ್ ಕಾರ್ಮೆಲ್ ಪಿಯು ಕಾಲೇಜು',
 x:-620,z:-2407,heading:.331,nodeId:0,wayId:257625428,road:'Palace Road',clearRun:25});
// Public southeastbound BTS Main Road, outside the terminal's bus bays.
cityLandmarks.push({id:'shanti-nagar-ttmc-b-block',name:'Shanti Nagar · TTMC bus station approach',nameKn:'ಶಾಂತಿ ನಗರ · ಬಸ್ ನಿಲ್ದಾಣ',
 x:-210,z:1806.26,heading:2.24,nodeId:0,wayId:638928395,road:'BTS Main Road',clearRun:25});
// Existing public KH Road carriageway alongside the BMTC complex.
cityLandmarks.push({id:'shanti-nagar-bmtc-head-office',name:'Shanti Nagar · BMTC head office approach',nameKn:'ಶಾಂತಿ ನಗರ · ಬಿಎಂಟಿಸಿ ಕೇಂದ್ರ ಕಚೇರಿ',
 x:-327.2,z:1900,heading:.346,nodeId:0,wayId:553447543,road:'Kengal Hanumanthaiah Road',clearRun:25});
// Public westbound Mysore Road, outside the mall's private forecourt.
cityLandmarks.push({id:'rajarajeshwari-nagar-gopalan-arcade',name:'Rajarajeshwari Nagar · Gopalan Arcade Mall approach',nameKn:'ರಾಜರಾಜೇಶ್ವರಿ ನಗರ · ಗೋಪಾಲನ್ ಆರ್ಕೇಡ್',
 x:-8294,z:3924.66,heading:-1.592,nodeId:0,wayId:1148717632,road:'Mysore Road',clearRun:25});
// Mapped northbound Kenchenahalli Main Road, no private mall access.
cityLandmarks.push({id:'rajarajeshwari-nagar-gopalan-arcade-east',name:'Rajarajeshwari Nagar · Gopalan Arcade east approach',nameKn:'ರಾಜರಾಜೇಶ್ವರಿ ನಗರ · ಗೋಪಾಲನ್ ಆರ್ಕೇಡ್ ಪೂರ್ವ',
 x:-8307.4,z:4060,heading:.485,nodeId:0,wayId:737176633,road:'Kenchenahalli Main Road',clearRun:25});
// Existing public northbound Bannerghatta Road, outside the mall parcel.
cityLandmarks.push({id:'hulimavu-royal-meenakshi-mall',name:'Hulimavu · Royal Meenakshi Mall approach',nameKn:'ಹುಳಿಮಾವು · ರಾಯಲ್ ಮೀನಾಕ್ಷಿ ಮಾಲ್',
 x:32.42,z:10692.63,heading:.1326,nodeId:0,wayId:1156863866,road:'Bannerghatta Road',clearRun:25});
// Public northbound Bannerghatta Road beside the straight mall wing.
cityLandmarks.push({id:'hulimavu-royal-meenakshi-mall-west',name:'Hulimavu · Royal Meenakshi Mall west approach',nameKn:'ಹುಳಿಮಾವು · ರಾಯಲ್ ಮೀನಾಕ್ಷಿ ಮಾಲ್ ಪಶ್ಚಿಮ',
 x:36.53,z:10661.84,heading:.1326,nodeId:0,wayId:1156863866,road:'Bannerghatta Road',clearRun:25});
// Public northbound Bannerghatta Road alongside the eye hospital exterior.
cityLandmarks.push({id:'hulimavu-narayana-nethralaya',name:'Hulimavu · Narayana Nethralaya approach',nameKn:'ಹುಳಿಮಾವು · ನಾರಾಯಣ ನೇತ್ರಾಲಯ',
 x:12.81,z:10775.2,heading:.2755,nodeId:0,wayId:1156863866,road:'Bannerghatta Road',clearRun:25});
// Existing westbound public approach on the two-way 32nd Cross Road.
cityLandmarks.push({id:'jayanagar-7th-block-parsec',name:'Jayanagar 7th Block · PARSEC approach',nameKn:'ಜಯನಗರ ೭ನೇ ಬ್ಲಾಕ್ · ಪಾರ್ಸೆಕ್',
 x:-1640,z:4928,heading:-1.55257,nodeId:0,wayId:27554023,road:'32nd Cross Road',clearRun:25});
// Existing at-grade streets in Guttahalli and the adjoining orchard locality.
cityLandmarks.push(
 {id:'guttahalli',name:'Guttahalli · Palace Guttahalli Main Road',nameKn:'ಗುಟ್ಟಹಳ್ಳಿ · ಮುಖ್ಯ ರಸ್ತೆ',
  x:-1632.19,z:-3058.69,heading:-1.6336,nodeId:0,wayId:503306670,road:'Palace Guttahalli Main Road',clearRun:22},
 {id:'guttahalli-vinayaka',name:'Guttahalli · Vinayaka Circle approach',nameKn:'ಗುಟ್ಟಹಳ್ಳಿ · ವಿನಾಯಕ ವೃತ್ತ',
  x:-1849.88,z:-3062.61,heading:1.8617,nodeId:0,wayId:323658586,road:'Palace Guttahalli Main Road',clearRun:26},
 {id:'guttahalli-dattatreya',name:'Guttahalli · Dattatreya Temple approach',nameKn:'ಗುಟ್ಟಹಳ್ಳಿ · ದತ್ತಾತ್ರೇಯ ದೇವಸ್ಥಾನ',
  x:-2260,z:-3039.31,heading:1.572,nodeId:0,wayId:36771116,road:'Palace Guttahalli Main Road',clearRun:30},
 {id:'guttahalli-orchards',name:'Lower Palace Orchards · Sankey Road',nameKn:'ಲೋಅರ್ ಪ್ಯಾಲೆಸ್ ಒರ್ಚಾರ್ಡ್ · ಸಾಂಕಿ ಕೆರೆ ರಸ್ತೆ',
  x:-1654.92,z:-3844.14,heading:1.027,nodeId:0,wayId:1278975053,road:'Sankey Road',clearRun:25},
 {id:'guttahalli-vyalikaval',name:'Guttahalli · Vyalikaval Main Road',nameKn:'ಗುಟ್ಟಹಳ್ಳಿ · ವ್ಯಾಲಿಕಾವಲ್ ಮುಖ್ಯರಸ್ತೆ',
  x:-1764.47,z:-3239.28,heading:2.9414,nodeId:0,wayId:1104576977,road:'Vyalikaval Main Road',clearRun:20},
);
// Windsor Manor viewpoints on the existing legal surface streets; the
// short elevated hotel bridge remains scenery-only (no invented grade).
cityLandmarks.push(
 {id:'windsor-bridge',name:'ITC Windsor Bridge · Sankey Road north approach',nameKn:'ಐಟಿಸಿ ವಿಂಡ್ಸರ್ ಸೇತುವೆ · ಸಾಂಕಿ ರಸ್ತೆ',
  x:-1050.25,z:-2675.6,heading:2.940, nodeId:0,wayId:1306480003,road:'Sankey Road Underpass',clearRun:30},
 {id:'windsor-underpass',name:'Windsor Manor · Sankey Road south approach',nameKn:'ವಿಂಡ್ಸರ್ ಮ್ಯಾನರ್ · ಸಾಂಕಿ ರಸ್ತೆ',
  x:-1039.04,z:-2562.3,heading:-.187,nodeId:0,wayId:1285088631,road:'Sankey Road Underpass',clearRun:36},
 {id:'windsor-hotel',name:'ITC Windsor · Sankey Road hotel frontage',nameKn:'ಐಟಿಸಿ ವಿಂಡ್ಸರ್ · ಸಾಂಕಿ ರಸ್ತೆ',
  x:-1020.15,z:-2510.8,heading:2.99,nodeId:0,wayId:1285088630,road:'Sankey Road Underpass',clearRun:25},
 {id:'windsor-kumara-krupa',name:'Windsor Manor Circle · Kumara Krupa Road',nameKn:'ವಿಂಡ್ಸರ್ ಮ್ಯಾನರ್ ವೃತ್ತ · ಕುಮಾರಕೃಪ ರಸ್ತೆ',
  x:-1171.24,z:-2385.44,heading:.583,nodeId:0,wayId:130302884,road:'Kumara Krupa Road',clearRun:32},
);
// Bangalore Golf Club perimeter viewpoints; no spawn inside private grounds.
cityLandmarks.push(
 {id:'golf-club',name:'Bangalore Golf Club · Kumara Krupa Road',nameKn:'ಬೆಂಗಳೂರು ಗಾಲ್ಫ್ ಕ್ಲಬ್ · ಕುಮಾರಕೃಪ ರಸ್ತೆ',
  x:-1370.52,z:-2060.55,heading:.546,nodeId:0,wayId:130302884,road:'Kumara Krupa Road',clearRun:34},
 {id:'golf-club-sankey',name:'Bangalore Golf Course · Sankey Road northbound',nameKn:'ಬೆಂಗಳೂರು ಗಾಲ್ಫ್ ಮೈದಾನ · ಸಾಂಕಿ ರಸ್ತೆ',
  x:-961.50,z:-2047.77,heading:-.150,nodeId:0,wayId:130304585,road:'Sankey Road',clearRun:40},
 {id:'golf-club-crescent',name:'Bangalore Golf Club · Crescent Road',nameKn:'ಬೆಂಗಳೂರು ಗಾಲ್ಫ್ ಕ್ಲಬ್ · ಕ್ರೆಸೆಂಟ್ ರಸ್ತೆ',
  x:-1303.33,z:-1889.16,heading:-.406,nodeId:0,wayId:36912473,road:'Crescent Road',clearRun:25},
);
// Existing northbound Bellary Road carriageway beneath the elevated airport corridor.
cityLandmarks.push({id:'esteem-ground',name:'Esteem Mall · under the flyover',nameKn:'ಎಸ್ಟೀಮ್ ಮಾಲ್',
 x:-135.316,z:-9655,heading:.01005,nodeId:0,wayId:1233786389,road:'Bellary Road',clearRun:150});
// Northbound Dr. Rajkumar Road, approaching the mapped Orion Mall skywalk.
cityLandmarks.push({id:'orion-skywalk',name:'Rajajinagar · Orion Mall skywalk',nameKn:'ರಾಜಾಜಿನಗರ',
 x:-4355.54,z:-4261,heading:-.01,nodeId:0,wayId:732012743,road:'Dr. Rajkumar Road',clearRun:70});
// View along the one-way flow from the upstream mapped road segment toward the Hudson bus platforms.
export const hudsonBusStop:RideLandmark={id:'hudson-bmtc',name:'Hudson Circle · BMTC stop',nameKn:'ಹಡ್ಸನ್ ವೃತ್ತ',
 x:-334.3634,z:390.8258,heading:-1.68175,nodeId:0,wayId:224618934,road:'Hudson Circle',clearRun:38};
// Upstream of the three mapped southbound platforms on Inner Ring Road.
export const eglBusStop:RideLandmark={id:'egl-bmtc',name:'Embassy Golf Links · BMTC shelters',nameKn:'ಎಂಬಸಿ ಗಾಲ್ಫ್ ಲಿಂಕ್ಸ್',
 x:4880.45,z:2269.99,heading:-2.7087,nodeId:0,wayId:217565204,road:'Inner Ring Road',clearRun:18};
export const curbPractice:RideLandmark={id:'curb-practice',name:'Indiranagar · footpath practice',nameKn:'ಇಂದಿರಾನಗರ',
 x:4977.14,z:-757.49,heading:-.0331,nodeId:0,wayId:1167298926,road:'Chinmaya Mission Hospital Road',clearRun:0};
export async function readySpawn(city:CityStream,spot:RideLandmark,signal?:AbortSignal):Promise<RideLandmark>{
 await city.prime(spot.x,spot.z,signal);
 signal?.throwIfAborted();
 let result=spot;
 if(!((spot.id===curbPractice.id||spot.id===hudsonBusStop.id||spot.id===eglBusStop.id)&&city.isDrivable(spot.x,spot.z))){
  const wanted=city.nearestRoad(spot.x,spot.z,160);
  if(!wanted)throw Error('No mapped surface road near this start.');
  if(!(spot.id.startsWith('grade-')&&city.sampleSurface(spot.x,spot.z,0,.08)))
   result={...spot,x:wanted.x,z:wanted.z,heading:wanted.heading,road:wanted.road.name||spot.name};
 }
 await city.primeCollision(result.x,result.z,signal);
 signal?.throwIfAborted();
 return result;
}
