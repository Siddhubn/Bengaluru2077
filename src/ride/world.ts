import type {SceneryManifest} from './scenery-stream';
// Runtime schema for the generated ODbL training district. Positions are the
// existing atlas's local metre frame: +X east; +Z south; yaw 0 points north.
export type WorldPoint = [number, number];
export type WorldBounds = [number, number, number, number];
export type RideRoad = {
  id: number; name: string; nameKn: string; width: number; widthBasis: string;
  points: WorldPoint[]; kind: string; level: number; oneway: -1 | 0 | 1; nodeIds: number[];
  lanes?: number; surface?: string; maxSpeedKph?: number; junction?: string; sidewalk?: string; lit?: boolean;
};
export type RideShape = {id: number; name?: string; nameKn?: string; kind?: string; rings: WorldPoint[][]};
export type RideBuilding = RideShape & {
  height: number; heightBasis: 'Sourced' | 'Derived' | 'Estimated';
  sourceType?: 'way' | 'relation'; use?: string; useAttribute?: string; levels?: number;
  minHeight?: number; minHeightBasis?: string; roofShape?: string; roofHeight?: number;
  wallMaterial?: string; wallColour?: string; roofMaterial?: string; roofColour?: string;
  architecture?: string; roofOrientation?: string; roofDirection?: string; roofHeightRaw?: number;
  part?: boolean; partIndex?: number; volumeTag?: string; parentId?: number; parentType?: 'way'|'relation';
  partIds?: number[]; siteId?: number; linkBasis?: 'OSM building relation'|'Mapped footprint containment';
  detailSource?: 'pinned-osm-outline'|'pinned-osm-matched'|'pinned-osm-part';
};
export type RideBuildingPartCoverage = {
  newNamedFootprints: number; matchedBuildingDetails: number; sourcePartAreas: number;
  partsWithoutHeight: number; duplicateParts: number; geometryRejected: number; parts: number;
  sourceHeightParts: number; parentedParts: number; siteLinkedParts: number; baseFootprintsWithParts: number;
};
export type RidePlace = RideShape & {
  name: string; sourceType: 'way' | 'relation'; kind: string; x: number; z: number;
  geometryBasis: 'Mapped building footprint' | 'Mapped site perimeter';
};
export type RideStructure = {
  id: number; part: number; kind: 'road'|'rail'; className: string; name?: string; nameKn?: string;
  points: WorldPoint[]; nodeIds?: (number|null)[]; width: number; widthBasis: string;
  level: number; profile?:number[]; sourceTag?:string; motor?:boolean; oneway?:-1|0|1; lanes?:number; maxSpeedKph?:number; levelRaw?: string; grade: 'bridge'|'flyover'|'tunnel'|'underpass'|'elevated'|'below-grade'|'building-passage';
  height: number; tagBasis: 'bridge'|'tunnel'|'layer'; structureTag?: string; access?: string;
  scope?: 'central'|'nearby'; source?: 'snapshot'|'atlas';
  startPortal?: boolean; endPortal?: boolean;
};
export type RideSignal = {
  id: number; x: number; z: number; kind: 'traffic_signals'; name?: string; nameKn?: string;
  direction?: string; signalTag?: string;
};
export type RideLandmark = {
  id: string; name: string; nameKn: string; x: number; z: number; heading: number;
  nodeId: number; wayId: number; road: string; clearRun: number; gradeLevel?:number; gradeUnnamed?:boolean;
};
export type RideRoute = {
  from: string; to: string; distance: number; points: WorldPoint[];
  nodeIds: number[]; wayIds: number[];
};
export type RideWorld = {
  scenery?: SceneryManifest;
  coverage?: {region: string; build:string; buildingsWithHeight:number; surfaceOnly:boolean; topology:string; limits:string};
  version: 1; bounds: WorldBounds; origin: [number, number]; tileSize: number;
  defaultSpawn: string; roads: RideRoad[]; buildings: RideBuilding[]; buildingParts?: RideBuilding[]; buildingPartCoverage?: RideBuildingPartCoverage; greens: RideShape[];
  water: RideShape[]; places?: RidePlace[]; structures?: RideStructure[]; signals?: RideSignal[]; landmarks: RideLandmark[]; routes: RideRoute[];
  source: {buildingDetail?: {path: string; source: string; sha256: string; extractSha256: string; snapshot: string; note: string}; infrastructure?: {path: string; source: string; sha256: string; extractSha256: string; snapshot: string; note: string}; attribution: string; license: string; url: string; captured: string; baseSnapshot: string;
    base: string; sha256: string; supplement: string; supplementSha256: string; note: string; details?: string};
  detailCoverage?: {roadLanes: number; roadSurface: number; roadMaxSpeed: number; roadKannada: number;
    buildingKind: number; buildingLevels: number; buildingRoofShape: number; buildingKannada: number;
    buildingHeightTagged: number; places: number; signals?: number; structureParts?: number;
    motorStructuresCentral?: number; motorStructuresNearby?: number; railStructureParts?: number};
  stats: {roadWays: number; roadCentrelinesMetres: number; projectedGameAreaKm2: number;
    buildings: number; greens: number; water: number; nodes: number};
};
type Segment = {
  road: RideRoad; a: WorldPoint; b: WorldPoint; dx: number; dz: number; d2: number;
  first: number; last: number;
};
export type RoadMatch = {
  road: RideRoad; x: number; z: number; distance: number; heading: number;
  along: number; first: number; last: number; a: WorldPoint; b: WorldPoint;
};
const METRES_PER_DEGREE = Math.PI * 6371008.8 / 180;
export function toGeo(world: Pick<RideWorld,'origin'>, x: number, z: number) {
  const [lat0,lon0]=world.origin;
  return {lat:lat0-z/METRES_PER_DEGREE,lon:lon0+x/(METRES_PER_DEGREE*Math.cos(lat0*Math.PI/180))};
}
export function insideRideBounds(bounds: WorldBounds, x: number, z: number) {
  return Number.isFinite(x) && Number.isFinite(z) && x>=bounds[0] && x<=bounds[2] && z>=bounds[1] && z<=bounds[3];
}
// The existing atlas's Copernicus DSM includes roofs and trees. It must not
// substitute for a bare-earth road elevation. This slice uses a common flat
// game datum until a compatible validated terrain/drivable grade source exists.
export function heightAt(_x: number, _z: number) { return 0; }

export function createRoadIndex(world: Pick<RideWorld,'roads'|'bounds'>) {
  const grid = new Map<string, Segment[]>();
  const size = 36;
  const cell = (n: number) => Math.floor(n/size);
  const key = (x: number,z: number) => x+':'+z;
  for(const road of world.roads)for(let i=1;i<road.points.length;i++){
    const a=road.points[i-1],b=road.points[i],dx=b[0]-a[0],dz=b[1]-a[1],d2=dx*dx+dz*dz;
    if(d2<.0001)continue;
    const s: Segment={road,a,b,dx,dz,d2,first:road.nodeIds[i-1],last:road.nodeIds[i]};
    const r=road.width/2+1;
    for(let xi=cell(Math.min(a[0],b[0])-r);xi<=cell(Math.max(a[0],b[0])+r);xi++)
    for(let zi=cell(Math.min(a[1],b[1])-r);zi<=cell(Math.max(a[1],b[1])+r);zi++){
      const id=key(xi,zi),bucket=grid.get(id);
      if(bucket)bucket.push(s);else grid.set(id,[s]);
    }
  }
  function isDrivable(x: number, z: number, inset=0) {
    if(!insideRideBounds(world.bounds,x,z))return false;
    const bucket=grid.get(key(cell(x),cell(z)));
    if(!bucket)return false;
    // Expanded segment endcaps have the same width union used at intersections.
    for(const s of bucket){
      const t=Math.max(0,Math.min(1,((x-s.a[0])*s.dx+(z-s.a[1])*s.dz)/s.d2));
      const u=x-s.a[0]-s.dx*t,v=z-s.a[1]-s.dz*t;
      const r=s.road.width/2-inset;if(r>0&&u*u+v*v<=r*r)return true;
    }
    return false;
  }
  function nearestRoad(x: number,z: number,maxDistance=120): RoadMatch|null {
    if(!Number.isFinite(x)||!Number.isFinite(z)||maxDistance<=0||maxDistance>300)return null;
    let best=maxDistance*maxDistance,out:RoadMatch|null=null;
    const seen=new Set<Segment>();
    for(let xi=cell(x-maxDistance);xi<=cell(x+maxDistance);xi++)
    for(let zi=cell(z-maxDistance);zi<=cell(z+maxDistance);zi++){
      for(const s of grid.get(key(xi,zi))??[]){
        if(seen.has(s))continue;seen.add(s);
        const t=Math.max(0,Math.min(1,((x-s.a[0])*s.dx+(z-s.a[1])*s.dz)/s.d2));
        const sx=s.a[0]+s.dx*t,sz=s.a[1]+s.dz*t, d2=(x-sx)**2+(z-sz)**2;
        if(d2>=best)continue;best=d2;
        const heading=s.road.oneway===-1?Math.atan2(-s.dx,s.dz):Math.atan2(s.dx,-s.dz);
        out={road:s.road,x:sx,z:sz,distance:Math.sqrt(d2),heading,along:t,first:s.first,last:s.last,a:s.a,b:s.b};
      }
    }
    return out;
  }
  return {isDrivable,nearestRoad,heightAt};
}

export function routeBetween(world: Pick<RideWorld,'routes'>, from: string,to: string) {
  return world.routes.find(r=>r.from===from&&r.to===to)??null;
}
export function pointOnRoad(a: WorldPoint, b: WorldPoint, fraction:number): WorldPoint {
  return [a[0]+(b[0]-a[0])*fraction,a[1]+(b[1]-a[1])*fraction];
}
type Edge={to:number; distance:number; way:number; name:string};
export type NavigationPath = {
  distance:number; points:WorldPoint[]; roads:string[];
};
// Build reverse adjacency once. Route recalculation starts at the closest
// mapped carriageway and respects the direction of that segment.
export function createRideNavigator(world: RideWorld, index=createRoadIndex(world)) {
  const nodes=new Map<number,WorldPoint>(), inbound=new Map<number,Edge[]>();
  for(const road of world.roads)for(let i=1;i<road.points.length;i++){
    const a=road.nodeIds[i-1],b=road.nodeIds[i];
    nodes.set(a,road.points[i-1]); nodes.set(b,road.points[i]);
    const A=road.points[i-1],B=road.points[i],distance=Math.hypot(B[0]-A[0],B[1]-A[1]);
    const add=(at:number,to:number)=>{
      const e={to,distance,way:road.id,name:road.name};
      const edges=inbound.get(at);if(edges)edges.push(e);else inbound.set(at,[e]);
    };
    if(road.oneway>=0)add(b,a);
    if(road.oneway<=0)add(a,b);
  }
  type RouteField={distances:Map<number,number>; next:Map<number,Edge>};
  const fields = new Map<number,RouteField>();
  function field(goal: number) {
    const existing=fields.get(goal);if(existing)return existing;
    const distances=new Map<number,number>([[goal,0]]),next=new Map<number,Edge>();
    const queue:Array<[number,number]> = [[0,goal]];
    while(queue.length){
      queue.sort((a,b)=>b[0]-a[0]);const [d,at]=queue.pop()!;
      if(d!==distances.get(at))continue;
      for(const edge of inbound.get(at)??[]){
        const total=d+edge.distance;
        if(total>=(distances.get(edge.to)??Infinity))continue;
        distances.set(edge.to,total);next.set(edge.to,{...edge,to:at});queue.push([total,edge.to]);
      }
    }
    const out={distances,next};fields.set(goal,out);return out;
  }
  function routeFrom(x:number,z:number,destination:string):NavigationPath|null {
    const target=world.landmarks.find(l=>l.id===destination),start=index.nearestRoad(x,z,30);
    if(!target||!start)return null;
    const {distances,next}=field(target.nodeId);
    const d=Math.hypot(start.b[0]-start.a[0],start.b[1]-start.a[1]);
    const options:Array<[number,number]>=[];
    if(start.road.oneway<=0 || start.along<=1e-7)options.push([start.first,d*start.along+(distances.get(start.first)??Infinity)]);
    if(start.road.oneway>=0 || 1-start.along<=1e-7)options.push([start.last,d*(1-start.along)+(distances.get(start.last)??Infinity)]);
    const step=options.sort((a,b)=>a[1]-b[1])[0];
    if(!step||!Number.isFinite(step[1]))return null;
    const points:WorldPoint[]=[[start.x,start.z]],roads=[start.road.name];let at=step[0];
    for(let i=0;i<=distances.size;i++){
      const p=nodes.get(at);if(!p)return null;
      if(Math.hypot(p[0]-points.at(-1)![0],p[1]-points.at(-1)![1])>1e-6)points.push(p);
      if(at===target.nodeId)return {distance:step[1],points,roads:roads.filter((r,i)=>r&&r!==roads[i-1])};
      const e=next.get(at);if(!e)return null;at=e.to;roads.push(e.name);
    }
    return null;
  }
  return {routeFrom};
}
