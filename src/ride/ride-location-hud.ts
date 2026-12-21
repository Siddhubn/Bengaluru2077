import source from './ride-area-data.json';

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
