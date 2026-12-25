/**
 * Derived analysis for the bundled OSM snapshot, not cadastral or live data.
 * WGS84 at the API boundary; angular measurements use a mean Earth sphere.
 */
import {distance, project, polygonArea, buildingHeight, inside} from './geo.js';

const RAD=Math.PI/180, R=6371008.8;
const valid=p=>p!=null && Number.isFinite(p.lat) && Number.isFinite(p.lon)
  && Math.abs(p.lat)<=90 && Math.abs(p.lon)<=180;
const shortest=r=>Math.atan2(Math.sin(r),Math.cos(r));

export function parseCoordinates(input) {
  const n='[+-]?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)';
  const m=new RegExp('^\\s*('+n+')(?:\\s*,\\s*|\\s+)('+n+')\\s*$').exec(String(input));
  if(!m)return null;
  const value={lat:Number(m[1]),lon:Number(m[2])};
  return valid(value)?value:null;
}

export function bearing(a,b) {
  if(!valid(a)||!valid(b)||distance(a,b)<.001)return null;
  const x=a.lat*RAD,y=b.lat*RAD,d=shortest((b.lon-a.lon)*RAD);
  const k=Math.sin(d)*Math.cos(y), l=Math.cos(x)*Math.sin(y)-Math.sin(x)*Math.cos(y)*Math.cos(d);
  return Math.hypot(k,l)<1e-12?null:(Math.atan2(k,l)/RAD+360)%360;
}
export function measurePath(points) {
  if(!Array.isArray(points)||!points.every(valid))throw new TypeError('Invalid WGS84 coordinates');
  const segments=points.slice(1).map((p,i)=>distance(points[i],p));
  return {segments,totalM:segments.reduce((a,b)=>a+b,0),bearingDeg:points.length<2?null:bearing(points.at(-2),points.at(-1))};
}

function localMetric(points) {
  const origin=points[0], lat0=points.reduce((n,p)=>n+p.lat/points.length,0)*RAD;
  return points.map(p=>[R*shortest((p.lon-origin.lon)*RAD)*Math.cos(lat0),R*(p.lat-origin.lat)*RAD]);
}
function simpleRing(ring) {
  const n=ring.length;
  const turn=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const box=(a,b,c)=>c.every((v,k)=>v>=Math.min(a[k],b[k])-1e-6 && v<=Math.max(a[k],b[k])+1e-6);
  function crosses(a,b,c,d) {
    const [p,q,r,s]=[turn(a,b,c),turn(a,b,d),turn(c,d,a),turn(c,d,b)];
    return (p*q<0&&r*s<0)|| Math.abs(p)<1e-6&&box(a,b,c)||Math.abs(q)<1e-6&&box(a,b,d)
      ||Math.abs(r)<1e-6&&box(c,d,a)||Math.abs(s)<1e-6&&box(c,d,b);
  }
  for(let i=0;i<n;i++) {
    const a=ring[i],b=ring[(i+1)%n];
    if(Math.hypot(a[0]-b[0],a[1]-b[1])<.001)return false;
    for(let j=i+2;j<n;j++)if(!(i===0&&j===n-1)&&crosses(a,b,ring[j],ring[(j+1)%n]))return false;
  }
  return n>=3&&polygonArea(ring)>.001;
}
export function measurePolygon(points) {
  const path=measurePath(points), ring=[...points];
  if(ring.length>1&&distance(ring[0],ring.at(-1))<.001)ring.pop();
  const perimeterM=path.totalM+(points.length>=3?distance(points[0],points.at(-1)):0);
  if(ring.length<3||!simpleRing(localMetric(ring)))return {areaM2:null,perimeterM};
  // Integral over linearly interpolated WGS84 boundary; suitable for city-scale sketches.
  const area=ring.reduce((sum,p,i)=>{
    const q=ring[(i+1)%ring.length];
    return sum+shortest((q.lon-p.lon)*RAD)*(Math.sin(p.lat*RAD)+Math.sin(q.lat*RAD));
  },0);
  return {areaM2:Math.abs(area)*R*R/2,perimeterM};
}
export function measurementGeoJSON(points,{polygon=false}={}) {
  const length=measurePath(points).totalM;
  if(!points.length)throw new RangeError('Select at least one coordinate');
  const coordinates=points.map(p=>[p.lon,p.lat]);
  const area=polygon?measurePolygon(points).areaM2:null;
  if(polygon&&area===null)throw new RangeError('Select a simple nondegenerate area');
  if(polygon&&(coordinates[0][0]!==coordinates.at(-1)[0]||coordinates[0][1]!==coordinates.at(-1)[1]))coordinates.push(coordinates[0]);
  return {type:'Feature',properties:{provenance:'Derived; approximate spherical measurement',
    ...(polygon?{area_m2:area,perimeter_m:measurePolygon(points).perimeterM}:{length_m:length})},
    geometry:{type:polygon?'Polygon':points.length===1?'Point':'LineString',
      coordinates:polygon?[coordinates]:points.length===1?coordinates[0]:coordinates}};
}
export function discoverNearby(places,center,{radiusM=1000,category,query='',limit=8}={}) {
  if(!valid(center)||!Number.isFinite(radiusM)||radiusM<0||!Number.isSafeInteger(limit)||limit<1)return [];
  const key=String(query).normalize('NFC').trim().toLowerCase(), found=[];
  for(const p of places??[]) {
    if(!valid(p)||(category&&category!==p.category)||key&&![p.name,p.kn,p.category].some(s=>String(s??'').normalize('NFC').toLowerCase().includes(key)))continue;
    const distanceM=distance(center,p);
    if(distanceM<=radiusM)found.push({...p,distanceM});
  }
  return found.sort((a,b)=>a.distanceM-b.distanceM||(String(a.id).localeCompare(String(b.id)))).slice(0,limit);
}

/** A startup-index match is useful, but is never evidence that all nearby
 * snapshot places have been searched. The result cap remains unchanged. */
export function discoverSnapshot(places,center,options,phase){
  const items=discoverNearby(places,center,options),complete=phase==='full';
  const status=complete
    ?'Full place index available · showing up to '+(options?.limit??8)+' nearest matches.'
    :phase==='unavailable'
      ?'Partial results: full place index unavailable. Only startup places are included.'
      :'Partial results while the full place index loads. Only startup places are included.';
  const empty=items.length?'':complete?'No indexed places within this radius.':'No matches in the startup index. More places may exist.';
  return {items,status,empty,retry:phase==='unavailable'};
}

const positions=row=>{
  const geom=row.geometry??row.points??(valid(row)?[row]:[]);
  return Array.isArray(geom)?geom.map(p=>Array.isArray(p)?{lat:p[0],lon:p[1]}:p).filter(valid):[];
};
function clippedRing(ring,bbox) {
  for(const [axis,bound,sign] of [['lat',bbox[0],1],['lon',bbox[1],1],['lat',bbox[2],-1],['lon',bbox[3],-1]]) {
    const next=[];
    for(let i=0;i<ring.length;i++) {
      const a=ring[i],b=ring[(i+1)%ring.length],aIn=(a[axis]-bound)*sign>=0,bIn=(b[axis]-bound)*sign>=0;
      if(aIn)next.push(a);
      if(aIn!==bIn) {
        const t=(bound-a[axis])/(b[axis]-a[axis]);
        next.push({lat:a.lat+(b.lat-a.lat)*t,lon:a.lon+(b.lon-a.lon)*t,[axis]:bound});
      }
    }
    ring=next;
  }
  return ring;
}
function clippedLength(a,b,[s,w,n,e]) {
  let t0=0,t1=1;
  for(const [x,d,lo,hi] of [[a.lat,b.lat-a.lat,s,n],[a.lon,b.lon-a.lon,w,e]]) {
    if(d===0){if(x<lo||x>hi)return 0;continue;}
    const p=(lo-x)/d,q=(hi-x)/d;
    t0=Math.max(t0,Math.min(p,q));t1=Math.min(t1,Math.max(p,q));
    if(t0>=t1)return 0;
  }
  const at=t=>({lat:a.lat+(b.lat-a.lat)*t,lon:a.lon+(b.lon-a.lon)*t});
  return distance(at(t0),at(t1));
}
const isBuilding=t=>!!t.building&&t.building!=='no'&&(!t['building:part']||t['building:part']==='no');
const roadKinds=new Set(['motorway','motorway_link','trunk','trunk_link','primary','primary_link',
  'secondary','secondary_link','tertiary','tertiary_link','unclassified','residential','living_street',
  'service','road','track','pedestrian']);
function green(t) {
  return ['park','garden','nature_reserve'].includes(t.leisure)||['grass','forest','meadow','village_green','recreation_ground','allotments','orchard'].includes(t.landuse)
    ||['wood','grassland','scrub'].includes(t.natural);
}
/**
 * Tile-sector totals, not neighbourhood administrative boundaries. Roads are
 * clipped centreline segments; building count uses a representative point while
 * footprint and mapped land-use areas are clipped (not polygon-unioned). Do not
 * sum across overlapping tiles or use green/land-use totals as percentages.
 */
export function summarizeTile(payload,{bbox=payload?.bbox}={}) {
  if(!bbox||bbox.length!==4||!bbox.every(Number.isFinite)||bbox[0]>=bbox[2]||bbox[1]>=bbox[3]
    ||!valid({lat:bbox[0],lon:bbox[1]})||!valid({lat:bbox[2],lon:bbox[3]}))throw new TypeError('Invalid sector bounds');
  const [s,w,n,e]=bbox, areaKm2=R*R*(e-w)*RAD*(Math.sin(n*RAD)-Math.sin(s*RAD))/1e6;
  const source=payload.elements??payload.features;
  if(!Array.isArray(source))throw new TypeError('Missing sector features');
  const seen=new Set(), heights={tagged:0,fromFloors:0,estimated:0}, landUseM2={residential:0,commercial:0,industrial:0};
  let buildingCount=0,footprintM2=0,greenM2=0,roadM=0,metroM=0;
  for(const row of source) {
    const t=row.tags??row.properties??{}, outer=positions(row);
    if(outer.length<2)continue;
    const key=row.id!=null?String(row.type??'way')+'/'+row.id:null;
    if(key&&seen.has(key))continue;
    if(key)seen.add(key);
    const metro=['subway','light_rail'].includes(t.railway)||['subway','light_rail'].includes(t.construction)||['subway','light_rail'].includes(t.proposed);
    if(roadKinds.has(t.highway)||metro)for(let i=1;i<outer.length;i++) {
      const length=clippedLength(outer[i-1],outer[i],bbox);
      if(roadKinds.has(t.highway))roadM+=length;
      if(metro)metroM+=length;
    }
    if(outer.length<4||distance(outer[0],outer.at(-1))>.5||!(isBuilding(t)||green(t)||Object.hasOwn(landUseM2,t.landuse)))continue;
    outer.pop();
    const holes=(row.holes??[]).map(points=>positions({points}));
    const localArea=ring=>polygonArea(ring.map(project));
    const clippedArea=ring=>localArea(clippedRing(ring,bbox));
    const area=Math.max(0,clippedArea(outer)-holes.reduce((m,q)=>m+clippedArea(q),0));
    if(!area)continue;
    if(isBuilding(t)) {
      footprintM2+=area;
      const p=outer.reduce((r,q)=>({lat:r.lat+q.lat/outer.length,lon:r.lon+q.lon/outer.length}),{lat:0,lon:0});
      if(inside(p,bbox)) {
        buildingCount++;
        const h=buildingHeight(t,localArea(outer));
        const basis=h.confidence??h.basis??'';
        if(/^(?:sourced|OSM height tag)$/i.test(basis))heights.tagged++;
        else if(t['building:levels']&&/^\d+(?:\.\d+)?$/.test(String(t['building:levels']))&&Number(t['building:levels'])>0)heights.fromFloors++;
        else heights.estimated++;
      }
    }
    if(green(t))greenM2+=area;
    if(Object.hasOwn(landUseM2,t.landuse))landUseM2[t.landuse]+=area;
  }
  return {areaKm2,buildingCount,footprintM2,greenM2,roadKm:roadM/1000,roadKmPerKm2:roadM/1000/areaKm2,
    metroKm:metroM/1000,landUseM2,heights,source:'OpenStreetMap contributors',snapshot:payload.captured??payload.baseSnapshot??null,
    provenance:'Derived from a rectangular snapshot sector; area totals are clipped sums, not unique coverage'};
}
