import {checkAtlasAccess,isAtlasAccessExpired} from './atlas-access.js';
// Supplemental ODbL tags from the same verified snapshot, restricted to aligned ways.
// This layer cannot add geometries, overwrite primary tags, or supply a new source ID.
export function enrichWayTags(feature,tags,ways) {
  if(!ways||feature.type!=='way'||!Array.isArray(feature.geometry))return tags;
  const first=feature.geometry[0],last=feature.geometry.at(-1);
  if(!first||!last)return tags;
  const match=ways[feature.id];
  if(!Array.isArray(match)||match.length!==8)return tags;
  const [lat1,lon1,lat2,lon2,highway,railway,building,extra]=match;
  if(first.lat!==lat1||first.lon!==lon1||last.lat!==lat2||last.lon!==lon2||
    (tags.highway??null)!==highway||(tags.railway??null)!==railway||(tags.building??null)!==building||
    !extra||typeof extra!=='object')return tags;
  return {...extra,...tags};
}
let loading;
export function loadWayTags() {
  return loading??=(async()=>{
    try{
      const res=await fetch(new URL('./osm-way-tags.json.gz',import.meta.url),{signal:AbortSignal.timeout(4000)});
      checkAtlasAccess(res);
      if(!res.ok)return null;
      const bytes=new Uint8Array(await res.arrayBuffer());
      let decoded;
      if(bytes[0]===0x1f&&bytes[1]===0x8b){
        if(typeof DecompressionStream!=='function')return null;
        decoded=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      }else decoded=new TextDecoder().decode(bytes);
      const doc=JSON.parse(decoded);
      return doc.snapshot==='2026-12-01'&&doc.license==='ODbL-1.0'?doc.ways:null;
    }catch(e){if(isAtlasAccessExpired(e))throw e;return null;} // Estimated width and flat roof fallback remain usable.
  })();
}
