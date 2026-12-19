import {createRoadIndex,type RideWorld,type RideRoad,type RideShape,type RideLandmark,type RoadMatch,type WorldPoint,type WorldBounds,insideRideBounds} from './world';
import type {Feature} from '../app/buildings/city-scene';
import {insideCityLimit} from './city-limit';
import mappedPiers from './metro-piers.json';
import {metroFootprint,planMetroSupports,type PierRecord} from './metro-supports';
import {streetForm} from './street-form';
import {chooseDriveSurface,gradeHits} from './grade-contact';
import {detailObstacle,type DetailTile,type RoadDetail} from './road-detail';

export type StreetRecord=[number,string,number,-1|0|1,number,string,number,string,string,string,number,number,number,WorldPoint[],number[],{tag:string;motor:boolean}?,number[]?];
export type StreetTile={id:string;version:string;roads:StreetRecord[];walk:StreetRecord[];signals:[number,number,number][];structures:StreetRecord[];land:['water'|'green',WorldPoint[]][]};
export type ContextTile={id:string;bounds:WorldBounds;roads:RideRoad[];walk:RideRoad[];signals:NonNullable<RideWorld['signals']>;structures:NonNullable<RideWorld['structures']>;greens:RideShape[];water:RideShape[];index:ReturnType<typeof createRoadIndex>;form:ReturnType<typeof streetForm>;metro:ReturnType<typeof planMetroSupports>};
export type BuildingTile={id:string;bounds:WorldBounds;features:Feature[]};
type GradeStart={x:number;z:number;heading:number;wayId:number;nodeId:number;span:number;level:number;label:string};
type Index={gradeStarts?:GradeStart[];version:string;tileSize:number;origin:WorldPoint;bounds:WorldBounds;tiles:string[]};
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
async function getJson<T>(url:string,signal:AbortSignal):Promise<T>{
 const r=await fetch(url,{signal});if(!r.ok)throw Error('City scenery request failed: '+r.status);
 return r.json();
}
export function decodeStreetTile(raw:StreetTile,id:string,index:Pick<Index,'version'|'tileSize'|'bounds'>):ContextTile{
 if(raw.id!==id||raw.version!==index.version||![raw.roads,raw.walk,raw.signals,raw.structures,raw.land].every(Array.isArray))
  throw Error('Street tile revision or format mismatch');
 const road=(r:StreetRecord):RideRoad=>({id:r[0],kind:r[1],width:r[2],oneway:r[3],lanes:r[4]||undefined,surface:r[5]||undefined,maxSpeedKph:r[6]||undefined,
  name:r[7],nameKn:r[8],sidewalk:r[9]||undefined,level:r[10],widthBasis:r[12]?'OSM width':r[4]?'Tagged lanes':'Class estimate',points:r[13],nodeIds:r[14]});
 const roads=raw.roads.map(road);
 const roadIndex=createRoadIndex({roads,bounds:index.bounds}),form=streetForm(roads,roadIndex.isDrivable);
 const localPiers=metroByTile.get(id)??[], [ix,iz]=id.split('_').map(Number),adjacent:PierRecord[]=[];
 for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)adjacent.push(...(metroByTile.get((ix+dx)+'_'+(iz+dz))??[]));
 const structures:ContextTile['structures']=raw.structures.map((r,part)=>({id:r[0],part,kind:r[11]?'rail':'road',className:r[1],name:r[7],nameKn:r[8],
    points:r[13],nodeIds:r[14],width:r[2],widthBasis:'Class estimate',level:r[10],profile:r[16],sourceTag:r[15]?.tag,motor:r[15]?.motor,grade:r[10]<0?'underpass':r[11]?'elevated':'flyover',
    height:r[10]*5.6,tagBasis:'layer'}));
 const metro=planMetroSupports(structures,(x,z,r)=>!roadIndex.isDrivable(x,z,-r)&&!form.isJunction(x,z),localPiers,adjacent);
 const land=(kind:'water'|'green')=>raw.land.flatMap(([k,ring],i)=>k===kind?[{id:i,rings:[ring],kind}]:[]);
 return {id,bounds:tileBox(id,index.tileSize),roads,walk:raw.walk.map(road),signals:raw.signals.map(([id,x,z])=>({id,x,z,kind:'traffic_signals'})),greens:land('green'),water:land('water'),
   structures,index:roadIndex,form,metro};
}
export async function createCityStream(parent:AbortSignal){
 const index=await getJson<Index>('/api/ride-city?rev=street-junctions',parent);
 if(index.version!=='20261201-v2'||index.tileSize!==600||!Array.isArray(index.tiles)||index.tiles.length>6000||
    !index.tiles.every(t=>typeof t==='string'&&SHAPE.test(t))||index.origin[0]!==12.9716||index.origin[1]!==77.5946)throw Error('Bengaluru road index is unavailable.');
 const roads=new Map<string,ContextTile>(),buildings=new Map<string,BuildingTile>(), roadIds=new Set(index.tiles);
 const loads=new Map<string,AbortController>(),cooldown=new Map<string,number>();let buildingIds=new Set<string>(),detailIds=new Set<string>(),serial=0,closed=false,nextManifest=0,nextDetail=0,tick=0;
 const details=new Map<string,DetailTile>(),detailBlocks=new Map<string,RoadDetail[]>();
 const shared=new AbortController();
 const dispose=()=>{closed=true;shared.abort();for(const c of loads.values())c.abort();loads.clear();roads.clear();buildings.clear();details.clear();detailBlocks.clear();cooldown.clear();parent.removeEventListener('abort',dispose);};
 if(parent.aborted)dispose();else parent.addEventListener('abort',dispose,{once:true});
 function refreshBuildingIndex(){
  if(closed||buildingIds.size||performance.now()<nextManifest)return;
  nextManifest=performance.now()+8000;
  void getJson<{origin:WorldPoint;tileSize:number;tiles:{id:string}[]}>('/api/buildings',shared.signal).then(data=>{
   if(data.tileSize!==1200||data.origin[0]!==index.origin[0]||data.origin[1]!==index.origin[1]||!Array.isArray(data.tiles)||data.tiles.length>1000)throw Error('Incompatible building index');
   buildingIds=new Set(data.tiles.map(t=>t.id).filter(id=>SHAPE.test(id)));
  }).catch(()=>{});
 }
 refreshBuildingIndex();
 function refreshDetailIndex(){
  if(closed||detailIds.size||performance.now()<nextDetail)return;
  nextDetail=performance.now()+8000;
  void getJson<{origin:WorldPoint;tileSize:number;version:number;tiles:string[]}>('/api/ride-street-detail',shared.signal).then(d=>{
   if(d.version!==1||d.tileSize!==600||d.origin[0]!==index.origin[0]||d.origin[1]!==index.origin[1]||!Array.isArray(d.tiles)||d.tiles.length>3500)throw Error('Incompatible street detail index');
   detailIds=new Set(d.tiles.filter(id=>SHAPE.test(id)));
  }).catch(()=>{});
 }
 refreshDetailIndex();
 async function getRoad(id:string,signal:AbortSignal){
  const raw=await getJson<StreetTile>('/api/ride-city?rev=street-junctions&tile='+id,signal);
  const decoded=decodeStreetTile(raw,id,index);
  if(!signal.aborted&&!closed){roads.set(id,decoded);serial++;}
 }
 async function prime(x:number,z:number){
  await Promise.all(nearby(roadIds,600,x,z,150).map(async ({id})=>{if(!roads.has(id))await getRoad(id,shared.signal);}));
 }
 function update(x:number,z:number,heading:number,speed:number,force=false){
  if(closed)return;
  refreshBuildingIndex();refreshDetailIndex();
  const now=performance.now();if(!force&&now-tick<160)return;tick=now;
  const anticipation=Math.min(230,Math.max(50,speed*6)),ax=x+Math.sin(heading)*anticipation,az=z-Math.cos(heading)*anticipation;
  const wantRoad=nearby(roadIds,600,x,z,630).map(p=>({...p,distance:Math.min(p.distance,boxDistance(ax,az,tileBox(p.id,600))+50)})).sort((a,b)=>a.distance-b.distance);
  const wantBuilding=nearby(buildingIds,1200,x,z,620),wantDetail=nearby(detailIds,600,x,z,465);
  const keep=new Set([...wantRoad.map(p=>'r'+p.id),...wantBuilding.map(p=>'b'+p.id),...wantDetail.map(p=>'d'+p.id)]);
  for(const [key,c] of loads)if(!keep.has(key))c.abort();
  for(const [id,t] of roads)if(boxDistance(x,z,t.bounds)>920){roads.delete(id);serial++;}
  for(const [id,t] of buildings)if(boxDistance(x,z,t.bounds)>920)buildings.delete(id);
  for(const id of details.keys())if(boxDistance(x,z,tileBox(id,600))>780){details.delete(id);detailBlocks.delete(id);}
  for(const [key,until] of cooldown)if(until<=now)cooldown.delete(key);
  const load=(kind:'r'|'b'|'d',id:string)=>{
   const key=kind+id;if(loads.has(key)||cooldown.has(key)||(kind==='r'?roads.has(id):kind==='b'?buildings.has(id):details.has(id)))return;
   const own=new AbortController();loads.set(key,own);
   const timer=setTimeout(()=>own.abort('timeout'),12000);
   const p=kind==='r'?getRoad(id,own.signal):kind==='d'?getJson<DetailTile>('/api/ride-street-detail?tile='+id,own.signal).then(r=>{
    if(r.version!==1||r.id!==id||!Array.isArray(r.features)||r.features.length>20000)throw Error('Invalid street detail tile');
    if(!own.signal.aborted&&!closed){details.set(id,r);detailBlocks.set(id,r.features.filter(f=>['median','guard_rail','jersey_barrier','bollard'].includes(f.kind)));}
   }):getJson<{id:string;buildings:Feature[]}>('/api/buildings?tile='+id,own.signal).then(r=>{
    if(r.id!==id||!Array.isArray(r.buildings)||r.buildings.length>25000)throw Error('Invalid building tile');
    if(!own.signal.aborted&&!closed)buildings.set(id,{id,bounds:tileBox(id,1200),features:r.buildings});
   });
   void p.catch(()=>{if(!closed&&(!own.signal.aborted||own.signal.reason==='timeout'))cooldown.set(key,performance.now()+3800);}).finally(()=>{clearTimeout(timer);loads.delete(key);});
  };
  for(const {id} of wantRoad){if([...loads.keys()].filter(k=>k[0]==='r').length>=3)break;load('r',id);}
  for(const {id} of wantBuilding){if([...loads.keys()].filter(k=>k[0]==='b').length>=2)break;load('b',id);}
  for(const {id} of wantDetail){if([...loads.keys()].filter(k=>k[0]==='d').length>=2)break;load('d',id);}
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
 function contactDetail(x:number,z:number,pad=0){
  const i=Math.floor(x/600),j=Math.floor(z/600),xs=[i],zs=[j];
  if(x-i*600<2.5)xs.push(i-1);if((i+1)*600-x<2.5)xs.push(i+1);
  if(z-j*600<2.5)zs.push(j-1);if((j+1)*600-z<2.5)zs.push(j+1);
  for(const a of xs)for(const b of zs)if(detailBlocks.get(a+'_'+b)?.some(f=>detailObstacle(f,x,z,pad)))return true;
  for(const tile of roads.values())if(boxDistance(x,z,tile.bounds)<38&&tile.form.isMedian(x,z,pad))return true;
  return false;
 }
 function contactMetro(x:number,z:number){
  for(const tile of roads.values())if(boxDistance(x,z,tile.bounds)<38&&tile.metro.some(p=>metroFootprint(p,x,z)))return true;
  return false;
 }
 function boundaryStatus(x:number,z:number){
  return insideCityLimit(x,z)?groundStatus(x,z):'city-limit';
 }
 function groundStatus(x:number,z:number){
  const ids=nearby(roadIds,600,x,z,65);
  return ids.some(({id})=>!roads.has(id))?(ids.some(({id})=>cooldown.has('r'+id))?'retry':'loading'):'loaded';
 }
 return {bounds:index.bounds,roads,buildings,details,prime,update,dispose,nearestRoad,isDrivable,sampleSurface,nearbyDetails,contactDetail,contactMetro,groundStatus,boundaryStatus,insideCity:insideCityLimit,gradeStarts:index.gradeStarts??[],get serial(){return serial;},get buildingsReady(){return buildingIds.size>0;}};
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
 ['hebbal','Hebbal','ಹೆಬ್ಬಾಳ',13.0444,77.5968],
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
export async function readySpawn(city:CityStream,spot:RideLandmark):Promise<RideLandmark>{
 await city.prime(spot.x,spot.z);
 const wanted=city.nearestRoad(spot.x,spot.z,160);
 if(!wanted)throw Error('No mapped surface road near this start.');
 if(spot.id.startsWith('grade-')&&city.sampleSurface(spot.x,spot.z,0,.08))return spot;
 return {...spot,x:wanted.x,z:wanted.z,heading:wanted.heading,road:wanted.road.name||spot.name};
}
