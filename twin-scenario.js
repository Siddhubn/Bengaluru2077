import {measurePath,measurePolygon} from './twin-analysis.js';

const extent=[12.73,77.36,13.25,77.89];
const kinds={corridor:'LineString',park:'Polygon',station:'Point'};
const names={corridor:'Concept corridor',park:'Concept park',station:'Concept station'};
export const SCENARIO_LIMIT=30;
export const SCENARIO_POINTS=48;
const validPoint=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&
  p.lat>=extent[0]&&p.lat<=extent[2]&&p.lon>=extent[1]&&p.lon<=extent[3];
const clone=p=>({lat:p.lat,lon:p.lon});
export function validateSketch(kind,points){
  if(!Object.hasOwn(kinds,kind)||!Array.isArray(points)||!points.every(validPoint))return false;
  if(points.length>SCENARIO_POINTS)return false;
  if(kind==='station')return points.length===1;
  if(kind==='park')return points.length>=3&&(measurePolygon(points).areaM2??0)>=1;
  return points.length>=2&&measurePath(points).totalM>=1;
}
export function encodeScenario(sketches){
  return {type:'FeatureCollection',name:'Bengaluru 2077 hypothetical concepts',features:sketches.map(({kind,points})=>{
    const coords=points.map(({lat,lon})=>[lon,lat]);
    return {type:'Feature',properties:{kind,name:names[kind],classification:'Hypothetical'},
      geometry:{type:kinds[kind],coordinates:kind==='park'?[[...coords,coords[0]]]:kind==='station'?coords[0]:coords}};
  })};
}
export function decodeScenario(input){
  if(!input||input.type!=='FeatureCollection'||!Array.isArray(input.features)||input.features.length>SCENARIO_LIMIT)
    throw new Error('Expected up to 30 Bengaluru concept features.');
  return input.features.map(f=>{
    const k=f?.properties?.kind,g=f?.geometry;
    if(!Object.hasOwn(kinds,k)||f.type!=='Feature'||g?.type!==kinds[k]||!Array.isArray(g.coordinates))
      throw new Error('Use GeoJSON exported by the Scenario Sketch.');
    let coords=g.coordinates;
    if(k==='station')coords=[coords];
    if(k==='park'){
      if(coords.length!==1||!Array.isArray(coords[0])||coords[0].length<4
        ||JSON.stringify(coords[0][0])!==JSON.stringify(coords[0].at(-1)))throw new Error('Invalid park outline.');
      coords=coords[0].slice(0,-1);
    }
    const points=coords.map(pair=>Array.isArray(pair)&&pair.length===2?{lon:pair[0],lat:pair[1]}:null);
    if(!validateSketch(k,points))throw new Error('A concept is invalid or outside the Bengaluru atlas.');
    return {kind:k,points:points.map(clone)};
  });
}
export function createSketchbook(){
  let past=[],current=[],next=[];
  const set=value=>{past=[...past.slice(-24),current];current=value;next=[];};
  return {
    get features(){return current;},get undoable(){return !!past.length;},get redoable(){return !!next.length;},
    add(kind,points){if(current.length>=SCENARIO_LIMIT||!validateSketch(kind,points))return false;
      set([...current,{kind,points:points.map(clone)}]);return true;},
    undo(){if(!past.length)return false;next=[current,...next];current=past.pop();return true;},
    redo(){if(!next.length)return false;past.push(current);current=next.shift();return true;},
    reset(){if(current.length)set([]);},
    replace(input){set(decodeScenario(input));},export:()=>encodeScenario(current)
  };
}
