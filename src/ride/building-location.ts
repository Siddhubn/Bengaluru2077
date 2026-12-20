import mappedBelowGround from './buildings-underground.json';

// The PBF distinguishes an underground station envelope from an above-ground
// station/entrance. The older footprint pack lost these tags when extruding.
const underground=new Set(mappedBelowGround.features.map(({type,id})=>type+':'+id));

export function isAboveGroundBuilding(feature:{id:number;type?:string;sourceType?:string}){
 return !underground.has((feature.sourceType??feature.type??'way')+':'+feature.id);
}
