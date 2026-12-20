import type {RideStructure} from './world';

// Existing bridge-tagged highway carriageways and ramps in the pinned
// 2026-12-01 city extract. Signs, construction and future alignments
// are deliberately not inferred from the names of nearby roads.
const HEBBAL_DECK_IDS=new Set([
 263612060,30213110,151675203,377832176,377832186,377852248,377852249,379862163,
 380720120,693773357,693773358,693773359,1420425473,1460084785,
]);
type Deck=Pick<RideStructure,'id'|'kind'|'height'|'motor'|'className'|'sourceTag'>;
type V3=[number,number,number];
export type HebbalSection={flange:number;web:number;underside:number;railTop:number;shoulder:number};
export type HebbalSolid={center:V3;dimensions:V3;yaw:number;type:'shaft'|'cap'};

export function isHebbalMotorDeck(f:Deck){
 return HEBBAL_DECK_IDS.has(f.id)&&f.kind==='road'&&f.motor===true&&f.height>0&&f.sourceTag!==undefined&&f.sourceTag!=='layer'&&(f.className==='trunk'||f.className==='trunk_link');
}
export function hebbalDeckSection(width:number):HebbalSection|null{
 if(!Number.isFinite(width)||width<2.5||width>30)return null;
 const edge=width/2;
 return {flange:edge,web:width*.35,underside:-(Math.min(.82,.44+width*.047)),railTop:.69,shoulder:edge-.20};
}

// A visual support is always subordinate to the existing route and source
// elevation. No pier position or height below is a survey measurement.
// Test both shaft footprints; reject the entire bent if either could
// encroach into surface traffic, a junction/shoulder or mapped water.
export function planHebbalBent(x:number,z:number,deckY:number,dx:number,dz:number,width:number,
 clear:(x:number,z:number,radius:number)=>boolean):HebbalSolid[]{
 const section=hebbalDeckSection(width),length=Math.hypot(dx,dz),grade=deckY+(section?.underside??0);
 if(!section||![x,z,deckY,dx,dz].every(Number.isFinite)||length<.05||grade<3.9)return [];
 const twin=width>=5.7,yaw=Math.atan2(dx,dz),pierWidth=twin?.68:.93,pierLength=.82;
 const capHeight=.47,crossbarBottom=grade-capHeight,xn=dz/length,zn=-dx/length;
 const legs=(twin?[-section.web*.63,section.web*.63]:[0]).map(o=>[x+xn*o,z+zn*o]);
 const collisionRadius=Math.hypot(pierWidth,pierLength)*.5+.34;
 if(legs.some(([px,pz])=>!clear(px,pz,collisionRadius)))return [];
 if(crossbarBottom<4.9&&!clear(x,z,section.web*.92))return [];
 const ground=-.06,shaftHeight=crossbarBottom-ground;
 const out:HebbalSolid[]=legs.map(([px,pz])=>({
  center:[px,ground+shaftHeight*.5,pz],dimensions:[pierWidth,shaftHeight,pierLength],yaw,type:'shaft',
 }));
 out.push({center:[x,crossbarBottom+capHeight*.5,z],dimensions:[section.web*1.79,capHeight,1.12],yaw,type:'cap'});
 return out;
}
