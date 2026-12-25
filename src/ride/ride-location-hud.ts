import source from './ride-area-data.json';
import busStopSource from './ride-bus-stop-labels.json';

type Kind='neighbourhood'|'quarter'|'suburb'|'village'|'hamlet'|'junction';
type AreaRow=readonly [id:number,x:number,z:number,kind:Kind,name:string];
const places=source.places as unknown as readonly AreaRow[];
const range:Record<Kind,number>={neighbourhood:625,quarter:1250,suburb:2250,village:1900,hamlet:650,junction:110};
const adjustment:Record<Kind,number>={neighbourhood:0,quarter:0,suburb:35,village:30,hamlet:10,junction:0};
const fallback='Bengaluru';
const margin=42;

/** Local map labels, not legal neighborhood boundaries. No network or device location. */
export function createRideAreaTracker(rows:readonly AreaRow[]=places){
 let current:AreaRow|undefined;
 return {
  reset(){current=undefined;},
  read(x:number,z:number){
   if(!Number.isFinite(x)||!Number.isFinite(z))return fallback;
   let candidate:AreaRow|undefined,lowest=Infinity,junction:AreaRow|undefined,nearJunction=Infinity;
   for(const row of rows){
    const d=Math.hypot(row[1]-x,row[2]-z);
    if(row[3]==='junction'){
     if(d<=range.junction+(row===current?14:0)&&d<nearJunction){junction=row;nearJunction=d;}
     continue;
    }
    const score=d+adjustment[row[3]];
    if(d<=range[row[3]]&&score<lowest){candidate=row;lowest=score;}
   }
   if(junction){current=junction;return junction[4];}
   if(current&&current[3]!=='junction'){
    const d=Math.hypot(current[1]-x,current[2]-z);
    if(d<=range[current[3]]&&d+adjustment[current[3]]<=lowest+margin)return current[4];
   }
   current=candidate;
   return candidate?.[4]??fallback;
  },
 };
}

type StopRow=readonly [id:string,x:number,z:number,name:string];
const stops=busStopSource.places as unknown as readonly StopRow[];
const stopRange=300,stopExitRange=325,stopSwitchMargin=25,stopCell=350;
const usableStop=(row:StopRow)=>typeof row[0]==='string'&&Number.isFinite(row[1])&&Number.isFinite(row[2])&&typeof row[3]==='string'&&!!row[3].trim()&&row[3].trim()!=='Mapped bus stop'&&!/^platform\s+\d+[a-z]?$/i.test(row[3].trim());
function indexStops(rows:readonly StopRow[]){
 const cells=new Map<string,StopRow[]>();
 for(const row of rows){
  if(!usableStop(row))continue;
  const key=Math.floor(row[1]/stopCell)+':'+Math.floor(row[2]/stopCell);
  const cell=cells.get(key);if(cell)cell.push(row);else cells.set(key,[row]);
 }
 return cells;
}
const defaultStopIndex=indexStops(stops);
/** Nearest named boarding point from the pinned map, not a claim about legal
 * locality, street connectivity, transit operator or live bus availability. */
export function createRideBusStopTracker(rows:readonly StopRow[]=stops){
 const cells=rows===stops?defaultStopIndex:indexStops(rows);let current:StopRow|undefined;
 return {
  reset(){current=undefined;},
  read(x:number,z:number,allow=true){
   if(!allow||!Number.isFinite(x)||!Number.isFinite(z)){current=undefined;return null;}
   const cx=Math.floor(x/stopCell),cz=Math.floor(z/stopCell);
   let nearest:StopRow|undefined,distance=Infinity,matched:StopRow|undefined,matchedDistance=Infinity;
   for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)for(const row of cells.get((cx+dx)+':'+(cz+dz))??[]){
    const d=Math.hypot(x-row[1],z-row[2]);
    if(d<=stopRange&&(d<distance||(d===distance&&nearest&&row[0]<nearest[0]))){nearest=row;distance=d;}
    if(current&&row[3]===current[3]&&d<=stopExitRange&&(d<matchedDistance||(d===matchedDistance&&matched&&row[0]<matched[0]))){matched=row;matchedDistance=d;}
   }
   // Opposing boarding points often share an exact name. Compare a new
   // candidate against the closest point with the *current name*, not a
   // stale platform on the other side of an intersection.
   if(matched&&(!nearest||nearest[3]===matched[3]||distance+stopSwitchMargin>=matchedDistance)){
    current=matched;return {name:matched[3],distance:Math.round(matchedDistance)};
   }
   current=nearest;
   return current?{name:current[3],distance:Math.round(distance)}:null;
  },
 };
}
export function createRideLocationTracker(areaRows:readonly AreaRow[]=places,stopRows:readonly StopRow[]=stops){
 const areas=createRideAreaTracker(areaRows),busStops=createRideBusStopTracker(stopRows);
 return {
  reset(){areas.reset();busStops.reset();},
  read(x:number,z:number,atSurface=true){
   const fallbackArea=areas.read(x,z),stop=busStops.read(x,z,atSurface);
   return stop?{area:stop.name,areaSource:'bus-stop' as const,stopDistance:stop.distance}:{area:fallbackArea,areaSource:'area' as const,stopDistance:null};
  },
 };
}

type Road={name?:string;nameKn?:string};
type Nearest={road:Road&{width:number};distance:number};
type Deck={road:Road&{level:number}};
function roadNames(road:Road,fallback:string){
 const name=road.name?.trim(),kn=road.nameKn?.trim();
 return {road:name||kn||fallback,roadKn:name&&kn&&name!==kn?kn:''};
}

export function rideRoadLabel(surface:'road'|'ground'|'footpath'|'divider',deck:Deck|undefined,nearest:Nearest|null){
 // The chosen level is the one the bike is on, not a road projected above/below it.
 if(deck)return roadNames(deck.road,deck.road.level<0?'Unnamed underpass':'Unnamed elevated road');
 if(surface==='ground')return {road:'Off road',roadKn:''};
 if(nearest&&nearest.distance<=nearest.road.width/2+(surface==='road'?1.7:7)){
  return roadNames(nearest.road,'Unnamed road');
 }
 return {road:surface==='footpath'?'Footpath':surface==='divider'?'Raised median':'Road name unavailable',roadKn:''};
}
