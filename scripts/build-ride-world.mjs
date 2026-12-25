/**
 * Derive the Ride district from the checked-in, attributed OSM snapshot.
 * Deliberately excludes non-surface carriageways until usable deck and ramp geometry exists.
 * Run: node scripts/build-ride-world.mjs
 */
import fs from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {project, ORIGIN, polygonArea} from '../atlas/geo.js';
import {corridor, dimensions} from '../atlas/geo-geometry.js';
import {enrichWayTags} from '../atlas/osm-way-tags.js';
import {enrichRideBuildings} from './build-ride-building-details.mjs';

const read=(name)=>fs.readFileSync(new URL('../'+name,import.meta.url));
const tile=read('atlas/tile-central.json.gz');
const supplement=read('atlas/osm-way-tags.json.gz');
const {elements,captured,baseSnapshot,attribution,license}=JSON.parse(gunzipSync(tile));
const tagsDoc=JSON.parse(gunzipSync(supplement));
const {ways}=tagsDoc;
const structureSnapshot=read('scripts/ride-infrastructure-source.json');
const networkInput=JSON.parse(structureSnapshot);
if(networkInput.sha256!==tagsDoc.sha256||networkInput.snapshot!==tagsDoc.snapshot||networkInput.license!=='ODbL-1.0')
 throw new Error('Infrastructure snapshot must match the pinned supplemental OSM source');
const root=new URL('../public/ride/',import.meta.url);
const output=process.argv[2]?new URL(process.argv[2], 'file://'+process.cwd()+'/'):new URL('world.json',root);
const bounds=[-560,-1130,1450,535];
const buildingSnapshot=read('scripts/ride-building-detail-source.json');
const buildingInput=JSON.parse(buildingSnapshot);
if(buildingInput.sha256!==tagsDoc.sha256||buildingInput.snapshot!==tagsDoc.snapshot||buildingInput.license!=='ODbL-1.0'||
   JSON.stringify(buildingInput.origin)!==JSON.stringify(ORIGIN)||JSON.stringify(buildingInput.bounds)!==JSON.stringify(bounds))
 throw new Error('Building details must use the pinned OSM source and ride projection');
if(JSON.stringify(networkInput.bounds)!==JSON.stringify(bounds)||JSON.stringify(networkInput.origin)!==JSON.stringify(ORIGIN))
 throw new Error('Infrastructure extraction must use the same ride bounds and projection');
const tileSize=240;
const point=raw=>project(raw).map(n=>Math.round(n*100)/100);
const inside=([x,z])=>x>=bounds[0]&&x<=bounds[2]&&z>=bounds[1]&&z<=bounds[3];
const flag=v=>typeof v==='string'&&!['','no','0','false'].includes(v);
const excludedAccess=new Set(['no','private','destination','customers','delivery','permit','military','agricultural','forestry','emergency']);
const roadKinds=new Set(['primary','secondary','tertiary','residential','unclassified','living_street','service','primary_link','secondary_link','tertiary_link']);
const excludedService=new Set(['parking_aisle','driveway','drive-through','emergency_access']);
const geom=(el)=> (el.geometry??[]).filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon));
const nodes=[],nodeByCoordinate=new Map();
function node(p){
 const k=p.join(':');
 let id=nodeByCoordinate.get(k);
 if(id===undefined){id=nodes.length;nodes.push(p);nodeByCoordinate.set(k,id);}
 return id;
}
const roads=[],buildings=[],greens=[],water=[],places=[];
const placeKinds=new Map([
  [5284317,'government'], [208686727,'courthouse'], [22895320,'park'], [28126916,'stadium'],
  [52032467,'museum'], [52032473,'library'], [52058543,'post_office'], [38773290,'commercial'],
  [38773816,'cathedral'], [1124083558,'museum'], [38757928,'stadium'],
]);
const toRing=p=>{
 const pts=p.map(point).filter((q,i,a)=>!i||q[0]!==a[i-1][0]||q[1]!==a[i-1][1]);
 if(pts.length<4||pts[0][0]!==pts.at(-1)[0]||pts[0][1]!==pts.at(-1)[1])return null;
 pts.pop();return polygonArea(pts)>=2?pts:null;
};
const intersects=r=>{
 let [w,n,e,s]=bounds;if(r.every(p=>p[0]<w)||r.every(p=>p[0]>e)||r.every(p=>p[1]<n)||r.every(p=>p[1]>s))return false;
 return true;
};
const buffered=r=>r.every(([x,z])=>x>bounds[0]-90&&x<bounds[2]+90&&z>bounds[1]-90&&z<bounds[3]+90);
const cleanTxt=v=>typeof v==='string'?v.normalize('NFC').trim().slice(0,150):'';
const cleanTag=v=>typeof v==='string'&&/^[a-zA-Z0-9_ #.:-]{1,45}$/.test(v.trim())?v.trim():undefined;
const colour=v=>typeof v==='string'&&/^(#[0-9a-f]{3,8}|[a-z]{3,16})$/i.test(v.trim())?v.trim():undefined;
const quantity=(v,max)=>{
  if(typeof v!=='string'||!/^\d+(?:\.\d+)?$/.test(v.trim()))return undefined;
  const n=Number(v);return n>0&&n<=max?n:undefined;
};
const signedArea=r=>r.reduce((area,p,i)=>{
  const q=r[(i+1)%r.length];return area+p[0]*q[1]-q[0]*p[1];
},0)/2;
function centre(r){
  const a=signedArea(r);
  const [x,z]=r.reduce(([sx,sz],p,i)=>{
    const q=r[(i+1)%r.length],w=p[0]*q[1]-q[0]*p[1];
    return [sx+(p[0]+q[0])*w,sz+(p[1]+q[1])*w];
  },[0,0]);
  return [Math.round(x/(6*a)*100)/100,Math.round(z/(6*a)*100)/100];
}
const routeDistance=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const railKinds=new Set(['subway','light_rail','rail','tram']);
const structureRoadKinds=new Set([...roadKinds,'motorway','trunk','motorway_link','trunk_link']);
const nearbyNames=new Set(['Richmond Circle Flyover','KR Circle Underpass','Maharani College Underpass']);

// Clip only visualization paths, preserving the actual visible line. An
// interpolated district-edge endpoint has no source node ID and is not a portal.
function clippedSpan(A,B,box){
 const [ax,az]=A,[bx,bz]=B,dx=bx-ax,dz=bz-az;
 let lo=0,hi=1;
 for(const [p,q] of [[-dx,ax-box[0]],[dx,box[2]-ax],[-dz,az-box[1]],[dz,box[3]-az]]){
  if(!p){if(q<0)return null;continue;}
  const f=q/p;
  if(p<0)lo=Math.max(lo,f);else hi=Math.min(hi,f);
  if(hi<lo)return null;
 }
 if((hi-lo)*Math.hypot(dx,dz)<.05)return null;
 const at=t=>t===0?A:t===1?B:[Math.round((ax+dx*t)*100)/100,Math.round((az+dz*t)*100)/100];
 return {a:at(lo),b:at(hi),lo,hi};
}
function clipWay(points,nodeIds,box){
 const chunks=[];let chunk;
 for(let i=1;i<points.length;i++){
  const p=clippedSpan(points[i-1],points[i],box);
  if(!p){chunk=undefined;continue;}
  if(!chunk||routeDistance(chunk.points.at(-1),p.a)>.011){
   chunk={points:[p.a],nodeIds:[p.lo===0?nodeIds?.[i-1]??null:null]};chunks.push(chunk);
  }
  chunk.points.push(p.b);chunk.nodeIds.push(p.hi===1?nodeIds?.[i]??null:null);
  if(p.hi!==1)chunk=undefined;
 }
 return chunks;
}
const gradeFeatures=new Map(networkInput.structures.map(w=>[w.id,w]));
// The detailed atlas contains maintained/additional mapped alignments. Only
// fall back to these IDs not already present in the raw source snapshot.
for(const el of elements)if(el.type==='way'&&!gradeFeatures.has(el.id))gradeFeatures.set(el.id,el);
const structures=[];
for(const el of gradeFeatures.values()){
 const tags=enrichWayTags(el,el.tags??{},ways), kind=structureRoadKinds.has(tags.highway)?'road':railKinds.has(tags.railway)?'rail':null;
 if(!kind)continue;
 const bridge=flag(tags.bridge),tunnel=flag(tags.tunnel);
 const rawLevel=/^-?[1-5]$/.test(tags.layer)?Number(tags.layer):0;
 if(bridge&&tunnel||!bridge&&!tunnel&&!rawLevel)continue;
 const name=cleanTxt(tags.name)||undefined, nameKn=cleanTxt(tags['name:kn'])||undefined;
 const passage=tags.tunnel==='building_passage';
 const level=passage?rawLevel:tunnel?Math.min(-1,rawLevel):bridge?Math.max(1,rawLevel):rawLevel;
 const grade=passage?'building-passage':tunnel?(kind==='road'&&/underpass/i.test(name??'')?'underpass':'tunnel'):
    bridge?(kind==='road'&&/flyover/i.test(name??'')?'flyover':'bridge'):level<0?'below-grade':'elevated';
 const tagBasis=tunnel?'tunnel':bridge?'bridge':'layer';
 const structureTag=cleanTag(tags[tagBasis]);
 const dim=corridor(tags,kind==='rail');
 // Representative visualization clearance only. layer=* is relative ordering,
 // not metres, road pitch, a surveyed cut depth, or navigable collision elevation.
 const height=passage?0:Number((level<0?-Math.min(7,3.6+(Math.abs(level)-1)*.8):
   Math.min(9,(kind==='rail'?5.8:4.5)+(level-1)*1.35)).toFixed(2));
 const raw=geom(el),points=raw.map(point);
 if(points.length<2)continue;
 const sourceNodes=Array.isArray(el.nodes)&&el.nodes.length===points.length?el.nodes:undefined;
 let chunks=clipWay(points,sourceNodes,bounds),scope='central';
 if(!chunks.length&&kind==='road'&&nearbyNames.has(name)){
   const extra=850;
   const box=[bounds[0]-extra,bounds[1]-extra,bounds[2]+extra,bounds[3]+extra];
   chunks=clipWay(points,sourceNodes,box);scope='nearby';
 }
 for(const [part,chunk] of chunks.entries()){
   structures.push({id:el.id,part,kind,className:kind==='road'?tags.highway:tags.railway,name,nameKn,
     width:Math.round(dim.width*10)/10,widthBasis:dim.widthBasis,level,levelRaw:rawLevel?tags.layer:undefined,
     grade,tagBasis,structureTag,access:cleanTag(tags.access),height,scope,source:sourceNodes?'snapshot':'atlas',
     points:chunk.points,nodeIds:sourceNodes?chunk.nodeIds:undefined});
 }
}
const signals=networkInput.signals.filter(n=>n.type==='node'&&n.tags?.highway==='traffic_signals').map(n=>{
 const [x,z]=point(n), tags=n.tags;
 return {id:n.id,x,z,kind:'traffic_signals',name:cleanTxt(tags.name)||undefined,nameKn:cleanTxt(tags['name:kn'])||undefined,
   direction:cleanTag(tags['traffic_signals:direction']??tags.direction),signalTag:cleanTag(tags.traffic_signals)};
}).filter(n=>inside([n.x,n.z]));
for(const el of elements){
 if(el.type!=='way'&&el.type!=='relation')continue;
 const g=geom(el); if(g.length<2)continue;
 const tags=enrichWayTags(el,el.tags??{},ways);
 const name=cleanTxt(tags.name);
 const kind=tags.highway;
 if(el.type==='way'&&roadKinds.has(kind)&&!excludedService.has(tags.service)&&!excludedAccess.has(tags.motorcycle??tags.motor_vehicle??tags.vehicle??tags.access)&&
   !flag(tags.bridge)&&!flag(tags.tunnel)&&!(Number(tags.layer)||0)&&!flag(tags.construction)&&!tags.area){
  const pts=g.map(point).filter((p,i,a)=>!i||routeDistance(a[i-1],p)>.11);
  const dim=corridor(tags);
  const width=Math.round(Math.min(35,Math.max(2.5,dim.width))*10)/10;
  const oneway=['yes','true','1'].includes(tags.oneway)||tags.junction==='roundabout'&&tags.oneway!=='no'?1:tags.oneway==='-1'?-1:0;
  let run=[];
  const flush=()=>{
    if(run.length>1){
      const nodeIds=run.map(node);
      const lanes=quantity(tags.lanes,12),maxSpeedKph=quantity(tags.maxspeed,130);
      roads.push({id:el.id,name,nameKn:cleanTxt(tags['name:kn']),width,widthBasis:dim.widthBasis,
        points:run,kind,level:0,oneway,nodeIds, ...(Number.isInteger(lanes)?{lanes}:{}),
        surface:cleanTag(tags.surface),maxSpeedKph,junction:cleanTag(tags.junction),
        sidewalk:cleanTag(tags.sidewalk),lit:tags.lit==='yes'?true:tags.lit==='no'?false:undefined});
    }
    run=[];
  };
  for(const p of pts){if(inside(p))run.push(p);else flush();}flush();
 }
 const ring=toRing(g);
 if(!ring||!intersects(ring))continue;
 const area=polygonArea(ring);
 const nameKn=cleanTxt(tags['name:kn'])||undefined;
 const holes=(el.holes??[]).map(toRing).filter(Boolean);
 const rings=[ring,...holes];
 if(tags.building && !['construction','shed'].includes(tags.building)&&area>=13&&buffered(ring)){
  const dim=dimensions(tags,area);
  const useAttribute=['building:use','amenity','shop','office','leisure','tourism'].find(k=>cleanTag(tags[k]));
  buildings.push({id:el.id,sourceType:el.type,rings,height:Math.round(dim.height*10)/10,heightBasis:dim.heightConfidence,
    name:name||undefined,nameKn,kind:cleanTag(tags.building),use:useAttribute?cleanTag(tags[useAttribute]):undefined,
    useAttribute,levels:quantity(tags['building:levels'],120),
    minHeight:dim.minHeight>0?Math.round(dim.minHeight*10)/10:undefined,
    minHeightBasis:dim.minHeight>0?(tags.min_height?'Height tag or level fallback':'From tagged minimum level'):undefined,
    roofShape:cleanTag(dim.roofShape),roofHeight:dim.roofHeight>0?Math.round(dim.roofHeight*10)/10:undefined,
    wallMaterial:cleanTag(tags['building:material']),wallColour:colour(tags['building:colour']),
    roofMaterial:cleanTag(tags['roof:material']),roofColour:colour(tags['roof:colour'])});
 }
 const greenKind=tags.leisure==='park'||tags.leisure==='garden'?tags.leisure:tags.natural==='wood'?'wood':tags.landuse==='grass'?'grass':undefined;
 if(greenKind&&area>200)greens.push({id:el.id,rings,name:name||undefined,nameKn,kind:greenKind});
 const waterKind=cleanTag(tags.water)||(tags.landuse==='reservoir'?'reservoir':tags.natural==='water'?'water':undefined);
 if(waterKind&&area>160)water.push({id:el.id,rings,name:name||undefined,nameKn,kind:waterKind});
 const placeKind=placeKinds.get(el.id);
 if(name&&placeKind&&area>=100){
   const [x,z]=centre(ring);
   places.push({id:el.id,sourceType:el.type,kind:placeKind,name,nameKn,x,z,rings,
     geometryBasis:tags.building?'Mapped building footprint':'Mapped site perimeter'});
 }
}

const links=Array.from({length:nodes.length},()=>[]);
for(const road of roads){
 const {nodeIds,oneway}=road;
 for(let i=1;i<nodeIds.length;i++){
  const a=nodeIds[i-1],b=nodeIds[i];if(a===b)continue;
  const d=routeDistance(nodes[a],nodes[b]);
  if(oneway>=0)links[a].push({to:b,d,road});
  if(oneway<=0)links[b].push({to:a,d,road});
 }
}
function path(source,dest){
 const distances=new Map([[source,0]]),prev=new Map(),queue=[[0,source]];
 while(queue.length){
   queue.sort((a,b)=>b[0]-a[0]);const [d,at]=queue.pop();
   if(d!==distances.get(at))continue;if(at===dest)break;
   for(const e of links[at]){
     const s=d+e.d;
     if(s>=(distances.get(e.to)??Infinity))continue;
     distances.set(e.to,s);prev.set(e.to,{at,road:e.road.id});queue.push([s,e.to]);
   }
 }
 if(!distances.has(dest))return null;
 const ids=[dest],wayIds=[];
 while(ids.at(-1)!==source){const p=prev.get(ids.at(-1));ids.push(p.at);wayIds.push(p.road);}
 return {nodeIds:ids.reverse(),wayIds:wayIds.reverse(),distance:Math.round(distances.get(dest)),points:ids.map(i=>nodes[i])};
}
const targets=[
 {id:'vidhana',name:'Vidhana Soudha',nameKn:'ವಿಧಾನಸೌಧ',lat:12.979112,lon:77.591775,road:'Doctor B R Ambedkar',radius:210},
 {id:'cubbon',name:'Cubbon Park',nameKn:'ಕಬ್ಬನ್ ಪಾರ್ಕ್',lat:12.97975,lon:77.59688,road:'Cubbon Road',radius:165},
 {id:'stadium',name:'Chinnaswamy Stadium',nameKn:'ಚಿನ್ನಸ್ವಾಮಿ ಕ್ರೀಡಾಂಗಣ',lat:12.97813,lon:77.59861,road:'Cubbon Road',radius:180},
 {id:'mg-road',name:'MG Road',nameKn:'ಮಹಾತ್ಮ ಗಾಂಧಿ ರಸ್ತೆ',lat:12.97615,lon:77.60302,road:'Mahatma Gandhi Road',radius:225},
 {id:'museum',name:'Government Museum',nameKn:'ಸರ್ಕಾರಿ ವಸ್ತುಸಂಗ್ರಹಾಲಯ',lat:12.97377,lon:77.59579,road:'Kasturba Road',radius:185},
];
const candidates=target=>{
 const p=point(target), seen=new Set();
 const ranked=[];
 const score=(p,i,e)=>routeDistance(p,nodes[i])+Math.max(36-e.d,0)*1.15+(e.road.name.includes(target.road)?0:190);
 for(let i=0;i<nodes.length;i++){
  if(routeDistance(p,nodes[i])>target.radius)continue;
  for(const e of links[i]){
   if(!e.road.name||e.road.width<4||e.d<12)continue;
   const k=i+':'+e.to;
   if(seen.has(k))continue;seen.add(k);
   ranked.push({i,e,score:score(p,i,e)});
  }
 }
 return ranked.sort((a,b)=>a.score-b.score).slice(0,25);
};
const pool=targets.map(candidates);
const paths=new Map();
function cachedPath(a,b){
 const k=a+':'+b;
 if(!paths.has(k))paths.set(k,path(a,b));
 return paths.get(k);
}
const plans=[];
for(const seed of pool[0].filter(v=>v.e.d>=35)){
 const others=pool.slice(1).map(candidates=>candidates.map(p=>{
   const out=cachedPath(seed.i,p.i), back=cachedPath(p.i,seed.i);
   return out&&back?{p,score:p.score+.36*out.distance+.22*back.distance}:null;
 }).filter(Boolean).sort((a,b)=>a.score-b.score)[0]);
 if(others.every(Boolean))plans.push({chosen:[seed,...others.map(v=>v.p)],score:2*seed.score+others.reduce((s,v)=>s+v.score,0)});
}
const chosen=plans.sort((a,b)=>a.score-b.score)[0]?.chosen;
if(!chosen)throw new Error('No bidirectional route set with a clear start');
const landmarks=targets.map(({id,name,nameKn},j)=>{
 const c=chosen[j];
 if(!c)throw new Error('No road candidate: '+name);
 const [x,z]=nodes[c.i], [tx,tz]=nodes[c.e.to];
 const heading=Math.atan2(tx-x,z-tz);
 return {id,name,nameKn,x,z,heading,nodeId:c.i,wayId:c.e.road.id,road:c.e.road.name,clearRun:Math.round(c.e.d)};
});
const routes=landmarks.flatMap(a=>landmarks.flatMap(b=>{
 if(a.id===b.id)return [];
 const route=path(a.nodeId,b.nodeId);
 return route?[{from:a.id,to:b.id,...route}]:[];
}));
const allRoadLength=roads.reduce((sum,r)=>sum+r.points.slice(1).reduce((s,p,i)=>s+routeDistance(p,r.points[i]),0),0);
const {buildingParts,report:buildingPartCoverage}=enrichRideBuildings(buildings,places,buildingInput,bounds);
const outputData={
 version:1,bounds,origin:ORIGIN,tileSize,defaultSpawn:'vidhana',
 source:{attribution,license,url:'https://www.openstreetmap.org/copyright',captured,baseSnapshot,
   base:'tile-central.json.gz',sha256:createHash('sha256').update(tile).digest('hex'),
   supplement:'osm-way-tags.json.gz',supplementSha256:createHash('sha256').update(supplement).digest('hex'),
   note:'Game coverage, not an administrative boundary. Surface-only flat local datum; no live data, survey heights or real-world navigation.',
   details:'Optional road and building attributes are tagged, except estimated widths/heights and derived minimum floor height. Site perimeters are not building footprints.',
   buildingDetail:{path:'scripts/ride-building-detail-source.json',source:buildingInput.source,sha256:buildingInput.sha256,
      extractSha256:createHash('sha256').update(buildingSnapshot).digest('hex'),snapshot:buildingInput.snapshot,
      note:'OSM building polygons, parts, and available height, color, material and roof attributes. Footprint links use source relation or conservative containment; rendering is architectural reconstruction, not survey or photogrammetry.'},
   infrastructure:{path:'scripts/ride-infrastructure-source.json',source:networkInput.source,sha256:networkInput.sha256,
      extractSha256:createHash('sha256').update(structureSnapshot).digest('hex'),snapshot:networkInput.snapshot,
      note:'Mapped OSM signal positions, not surveyed controller layouts or live phases. Structure heights are illustrative; infrastructure overlays are not drivable.'}},
 roads,buildings,buildingParts,buildingPartCoverage,greens,water,places,structures,signals,landmarks,routes,
 detailCoverage:{roadLanes:roads.filter(v=>v.lanes).length,roadSurface:roads.filter(v=>v.surface).length,
   roadMaxSpeed:roads.filter(v=>v.maxSpeedKph).length,roadKannada:roads.filter(v=>v.nameKn).length,
   buildingKind:buildings.filter(v=>v.kind&&v.kind!=='yes').length,buildingLevels:buildings.filter(v=>v.levels).length,
   buildingRoofShape:buildings.filter(v=>v.roofShape).length,buildingKannada:buildings.filter(v=>v.nameKn).length,
   buildingHeightTagged:buildings.filter(v=>v.heightBasis==='Sourced').length,places:places.length,
   signals:signals.length,structureParts:structures.length,motorStructuresCentral:structures.filter(s=>s.kind==='road'&&s.scope==='central').length,
   motorStructuresNearby:structures.filter(s=>s.kind==='road'&&s.scope==='nearby').length,railStructureParts:structures.filter(s=>s.kind==='rail').length},
 stats:{roadWays:roads.length,roadCentrelinesMetres:Math.round(allRoadLength),projectedGameAreaKm2:Math.round((bounds[2]-bounds[0])*(bounds[3]-bounds[1])/1e4)/100,buildings:buildings.length,greens:greens.length,water:water.length,nodes:nodes.length},
};
fs.mkdirSync(new URL('.',output),{recursive:true});
const payload=JSON.stringify(outputData)+'\n';
fs.writeFileSync(output,payload);
console.log(JSON.stringify({bytes:Buffer.byteLength(payload),gzipBytes:gzipSync(payload).length,stats:outputData.stats,buildingPartCoverage,detailCoverage:outputData.detailCoverage,landmarks,routes:routes.filter(r=>r.from===outputData.defaultSpawn).map(({from,to,distance})=>({from,to,distance}))},null,2));
