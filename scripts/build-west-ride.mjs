import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {corridor,dimensions} from '../atlas/geo-geometry.js';
import {polygonArea,project} from '../atlas/geo.js';

const sha='0213bda88bc54b255f9861ae9201ab83f9d1df337157897fe2c2507f03ca3544';
const build='west-01', region='Central Bengaluru to Majestic';
const num=(v,max)=>/^\d+(\.\d+)?$/.test(v??'')&&+v>0&&+v<=max?+v:undefined;
const text=v=>typeof v==='string'?v.trim().normalize('NFC'):'';
const flag=v=>!!v&&!['no','false','0'].includes(v);
const denied=new Set(['no','private','destination','customers','delivery','permit','military','agricultural','forestry','emergency','use_sidepath','dismount']);
const restrictedServices=new Set(['parking_aisle','driveway','drive-through','emergency_access']);
const rank=new Set(['primary','secondary','tertiary','residential','unclassified','living_street','service','primary_link','secondary_link','tertiary_link','trunk','trunk_link']);
const rail=new Set(['subway','light_rail','rail','tram']);
const d=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const round10=x=>Math.round(x*10)/10;
const inBox=(p,b)=>p[0]>=b[0]&&p[1]>=b[1]&&p[0]<=b[2]&&p[1]<=b[3];
export function eligibility(tags) {
 const access=tags.motorcycle??tags.motor_vehicle??tags.vehicle??tags.access;
 return rank.has(tags.highway)&&!restrictedServices.has(tags.service)&&!denied.has(access)&&
   !['motorcycle:conditional','motor_vehicle:conditional','vehicle:conditional','access:conditional','oneway:conditional'].some(k=>!!tags[k])&&
   !flag(tags.bridge)&&!flag(tags.tunnel)&&!/underpass|flyover/i.test(tags.name??'')&&!flag(tags.construction)&&(!tags.layer||tags.layer==='0')&&tags.area!=='yes';
}
export function direction(t){
 const v=t['oneway:motorcycle']??t.oneway;
 return v==='-1'?-1:['yes','1','true'].includes(v)||(v===undefined&&t.junction==='roundabout')?1:0;
}
// Keep exact OSM node identities. Do not create graph junctions at coincident XY
// values, cut boundaries, or segment intersections without a shared OSM node.
export function roadRuns(ids,points,bounds){
 let run={points:[],nodeIds:[]};const out=[];
 function flush(){if(run.points.length>1)out.push(run);run={points:[],nodeIds:[]};}
 for(let i=0;i<points.length;i++){
  if(!inBox(points[i],bounds)){flush();continue;}
  if(run.nodeIds.at(-1)===ids[i])continue;
  run.points.push(points[i]);run.nodeIds.push(ids[i]);
 }
 flush();return out;
}
function segmentGraph(ways){
 const nodes=new Map(),edges=new Map(),reverse=new Map();
 const add=(map,id,v)=>{const list=map.get(id);if(list)list.push(v);else map.set(id,[v]);};
 for(const way of ways)for(let i=1;i<way.points.length;i++){
  const a=way.nodeIds[i-1],b=way.nodeIds[i],p=way.points[i-1],q=way.points[i];
  nodes.set(a,p);nodes.set(b,q);
  const len=d(p,q);
  const connect=(a,b)=>{const e={a,b,len,way};add(edges,a,e);add(reverse,b,e);};
  if(way.oneway>=0)connect(a,b);
  if(way.oneway<=0)connect(b,a);
 }
 return {nodes,edges,reverse};
}
function bfs(graph,id,back=false){
 const seen=new Set([id]),q=[id];
 for(let i=0;i<q.length;i++)for(const e of (back?graph.reverse:graph.edges).get(q[i])??[]){
  const n=back?e.a:e.b;if(!seen.has(n)){seen.add(n);q.push(n);}
 }
 return seen;
}
export function navigate(graph,start,end){
 const active=[[0,start]],dist=new Map([[start,0]]),prev=new Map();
 while(active.length){
  active.sort((a,b)=>b[0]-a[0]);const [cost,n]=active.pop();
  if(n===end)break;
  if(cost!==dist.get(n))continue;
  for(const e of graph.edges.get(n)??[]){
   const t=cost+e.len;if(t>=(dist.get(e.b)??Infinity))continue;
   dist.set(e.b,t);prev.set(e.b,e);active.push([t,e.b]);
  }
 }
 if(!dist.has(end))return null;
 const ids=[end],wayIds=[];
 while(ids.at(-1)!==start){const e=prev.get(ids.at(-1));wayIds.push(e.way.id);ids.push(e.a);}
 ids.reverse();wayIds.reverse();
 return {distance:Math.round(dist.get(end)),nodeIds:ids,wayIds,points:ids.map(i=>graph.nodes.get(i))};
}
export function createWest(base,raw,digest){
 if(raw.sha256!==sha||raw.license!=='ODbL-1.0'||JSON.stringify(raw.origin)!==JSON.stringify(base.origin))throw Error('West source provenance mismatch');
 const bounds=raw.bounds;
 const allRoads=[],structures=[];
 for(const [id,nodeIds,points,t] of raw.ways){
  // Exclude underground, elevated and conditionally permitted surfaces from
  // physics. Keep independently attributable grade-separated scenery.
  const dos=roadRuns(nodeIds,points,bounds);
  if(eligibility(t)){
   const dim=corridor(t), lanes=num(t.lanes,12);
   for(const run of dos) allRoads.push({id,name:text(t.name),nameKn:text(t['name:kn']),kind:t.highway,...run,
    width:round10(Math.max(2.5,Math.min(35,dim.width))),widthBasis:dim.widthBasis,level:0,oneway:direction(t),
    lanes:Number.isInteger(lanes)?lanes:undefined,surface:t.surface,maxSpeedKph:num(t.maxspeed,130),lit:t.lit==='yes'?true:t.lit==='no'?false:undefined,sidewalk:t.sidewalk,junction:t.junction});
  }else if(flag(t.bridge)||flag(t.tunnel)||(Number(t.layer)||0)){
   const isRail=rail.has(t.railway),dim=corridor(t,isRail),bridge=flag(t.bridge),tunnel=flag(t.tunnel);
   if(bridge&&tunnel)continue;
   const passage=t.tunnel==='building_passage',level=passage?0:tunnel?Math.min(-1,Number(t.layer)||0):bridge?Math.max(1,Number(t.layer)||0):Number(t.layer);
   if(!Number.isInteger(level)||Math.abs(level)>7)continue;
   const name=text(t.name);
   const grade=passage?'building-passage':tunnel?(/underpass/i.test(name)?'underpass':'tunnel'):bridge?(/flyover/i.test(name)?'flyover':'bridge'):level<0?'below-grade':'elevated';
   for(const [part,run] of dos.entries()) structures.push({id,part,kind:isRail?'rail':'road',className:isRail?t.railway:t.highway,name,nameKn:text(t['name:kn']),...run,
    width:round10(dim.width),widthBasis:dim.widthBasis,grade,level,tagBasis:tunnel?'tunnel':bridge?'bridge':'layer',levelRaw:t.layer,
    structureTag:tunnel?t.tunnel:bridge?t.bridge:t.layer,height:level<0?-Math.min(7,3.6+(-level-1)*.8):level>0?Math.min(9,(isRail?5.8:4.5)+(level-1)*1.35):0,scope:'central',source:'snapshot'});
  }
 }
 const initial=segmentGraph(allRoads);
 const targets=[...base.landmarks.map(x=>({id:x.id,name:x.name,nameKn:x.nameKn,point:[x.x,x.z],road:x.road,radius:200})),
  {id:'freedom-park',name:'Freedom Park',nameKn:'ಸ್ವಾತಂತ್ರ್ಯ ಉದ್ಯಾನ',point:project({lat:12.97724,lon:77.58331}),road:'',radius:270},
  {id:'majestic',name:'Majestic',nameKn:'ಮೆಜೆಸ್ಟಿಕ್',point:project({lat:12.97744,lon:77.57182}),road:'',radius:320},
  {id:'chickpet',name:'Chickpet',nameKn:'ಚಿಕ್ಕಪೇಟೆ',point:project({lat:12.96955,lon:77.57836}),road:'',radius:320},
 ];
 function matches(g,target,required){
  const choices=[];
  for(const [id, p] of g.nodes){
   if(required&&!required.has(id))continue;
   const dist=d(p,target.point);if(dist>target.radius)continue;
   for(const e of g.edges.get(id)??[]){
    if(e.len<15||e.way.width<4.1||e.way.kind==='service')continue;
    const cost=dist+(target.road&&e.way.name!==target.road?42:0)+Math.max(0,43-e.len)*.75;
    choices.push({id,p,e,cost});
   }
  }
  return choices.sort((a,b)=>a.cost-b.cost);
 }
 // Only ship corridors joined by the source graph to the Vidhana seed.
 // For route-picker locations require actual travel in both directions.
 let starts,graph,roads;
 for(const seed of matches(initial,targets[0]).slice(0,25)){
  const reachable=bfs(initial,seed.id),returnable=bfs(initial,seed.id,true);
  const targetNodes=new Set([...reachable].filter(n=>returnable.has(n)));
  const other=targets.slice(1).map(t=>matches(initial,t,targetNodes)[0]);
  if(other.some(x=>!x))continue;
  const connected=new Set([...reachable,...returnable]);
  roads=allRoads.filter(w=>w.nodeIds.some(n=>connected.has(n)));
  graph=segmentGraph(roads);starts=[seed,...other];break;
 }
 if(!starts)throw Error('No connected central-to-Majestic source route');
 const landmarks=targets.map(({id,name,nameKn},i)=>{
  const {id:nodeId,p,e}=starts[i],q=graph.nodes.get(e.b);
  return {id,name,nameKn,x:p[0],z:p[1],heading:Math.atan2(q[0]-p[0],p[1]-q[1]),nodeId,wayId:e.way.id,road:e.way.name,clearRun:Math.round(e.len)};
 });
 const routes=landmarks.flatMap(a=>landmarks.filter(b=>a.id!==b.id).map(b=>{
  const route=navigate(graph,a.nodeId,b.nodeId);
  if(!route)throw Error('Directed route disconnected: '+a.id+' -> '+b.id);
  return {from:a.id,to:b.id,...route};
 }));
 const buildings=[...base.buildings],greens=[...base.greens],water=[...base.water];
 const bmark=new Set(buildings.filter(b=>b.sourceType!=='relation').map(b=>b.id));
 const gmark=new Set(greens.map(b=>b.id)),wmark=new Set(water.map(b=>b.id));
 for(const [id,ring,t] of raw.rings){
  const area=polygonArea(ring);if(area<3)continue;
  const shape={id,rings:[ring],name:text(t.name)||undefined,nameKn:text(t['name:kn'])||undefined};
  if(t.building&&!['no','construction'].includes(t.building)&&!bmark.has(id)&&area>=9){
   const dim=dimensions(t,area);
   buildings.push({...shape,sourceType:'way',kind:t.building,height:round10(dim.height),heightBasis:dim.heightConfidence,
    minHeight:round10(dim.minHeight)||undefined,levels:num(t['building:levels'],120),roofShape:dim.roofShape||undefined,
    roofHeight:round10(dim.roofHeight)||undefined,roofOrientation:t['roof:orientation'],roofDirection:t['roof:direction'],
    wallColour:t['building:colour'],wallMaterial:t['building:material'],roofColour:t['roof:colour'],roofMaterial:t['roof:material']});
  }
  if(!gmark.has(id)&&area>=200&&(t.leisure==='park'||t.leisure==='garden'||t.natural==='wood'||t.landuse==='grass'))greens.push({...shape,kind:t.leisure??t.natural??t.landuse});
  if(!wmark.has(id)&&area>=160&&(t.water||t.landuse==='reservoir'||t.natural==='water'))water.push({...shape,kind:t.water??t.landuse??t.natural});
 }
 const signals=raw.signals.map(([id,[x,z],t])=>({id,x,z,kind:'traffic_signals',name:text(t.name),nameKn:text(t['name:kn']),signalTag:t.traffic_signals}));
 const length=roads.reduce((s,r)=>s+r.points.slice(1).reduce((s,p,i)=>s+d(p,r.points[i]),0),0);
 const stats={roadWays:roads.length,roadCentrelinesMetres:Math.round(length),projectedGameAreaKm2:Math.round((bounds[2]-bounds[0])*(bounds[3]-bounds[1])/1e4)/100,
   buildings:buildings.length,greens:greens.length,water:water.length,nodes:graph.nodes.size};
 const coverage={region,build,buildingsWithHeight:buildings.filter(x=>x.heightBasis==='Sourced').length,
  surfaceOnly:true,topology:'OSM raw node IDs',limits:'Western pilot, not municipal boundary. Closed-way outlines outside central, not a complete multipolygon inventory or a surveyed exterior model.'};
 return {...base,bounds,roads,buildings,greens,water,structures,signals,landmarks,routes,stats,coverage,detailCoverage:undefined,
  source:{...base.source,west:{snapshot:raw.snapshot,pbf:raw.source,sha256:raw.sha256,extractSha256:digest,license:raw.license,verifiedOutlineScope:'closed ways, plus original central building data'}}};
}

if(process.argv[1]&&new URL(import.meta.url).pathname===process.argv[1]){
 const raw=fs.readFileSync(process.argv[2]);
 const base=JSON.parse(fs.readFileSync(new URL('../public/ride/world.json',import.meta.url)));
 const next=createWest(base,JSON.parse(raw),createHash('sha256').update(raw).digest('hex'));
 fs.writeFileSync(process.argv[3]??new URL('../public/ride/world-west.json',import.meta.url),JSON.stringify(next)+'\n');
 console.log(JSON.stringify({stats:next.stats,coverage:next.coverage,starts:next.landmarks,routes:next.routes.filter(x=>x.from===next.defaultSpawn).map(({to,distance})=>({to,distance}))},null,2));
}
