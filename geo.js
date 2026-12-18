export const ORIGIN = [12.9716, 77.5946];
const R = 6371008.8, RAD = Math.PI / 180;
const SX = R * RAD * Math.cos(ORIGIN[0] * RAD), SY = R * RAD;
// Local equirectangular projection for Bengaluru, not a global Mercator scale.
export const project = ({lat, lon}) => [(lon - ORIGIN[1]) * SX, (ORIGIN[0] - lat) * SY];
export const inverse = (x,z) => ({lat:ORIGIN[0]-z/SY, lon:ORIGIN[1]+x/SX});
export function distance(a,b) {
  const d = Math.sin((b.lat-a.lat)*RAD/2)**2 + Math.cos(a.lat*RAD)*Math.cos(b.lat*RAD)*Math.sin((b.lon-a.lon)*RAD/2)**2;
  return 2*R*Math.asin(Math.sqrt(Math.min(1,d)));
}
export function polygonArea(p) {
  return Math.abs(p.reduce((a,q,i)=>{const n=p[(i+1)%p.length];return a+q[0]*n[1]-n[0]*q[1];},0))/2;
}
export function buildingHeight(tags, area) {
  const tag = String(tags.height??'').trim();
  let exact = /^([\d.]+)\s*(m|ft|')?$/.exec(tag);
  if(exact && Number(exact[1])>0) return {height:Number(exact[1])*(exact[2] && exact[2]!=='m' ? .3048 : 1),basis:'OSM height tag'};
  const floors = /^\d+(?:\.\d+)?$/.test(tags['building:levels']) ? Number(tags['building:levels']) : 0;
  if(floors > 0) return {height:floors*3.1,basis:'Estimated from tagged floors'};
  const kind=tags.building;
  const estimate={garage:3, shed:3, hut:3, house:6, residential:8, apartments:12, commercial:10, retail:6, industrial:8, school:8}[kind] ?? 7;
  return {height:estimate+(area>650 && !['industrial','retail','shed'].includes(kind)?3:0),basis:'Estimated from footprint and type'};
}
export const inside = (p,[s,w,n,e]) => p.lat>=s && p.lat<=n && p.lon>=w && p.lon<=e;
