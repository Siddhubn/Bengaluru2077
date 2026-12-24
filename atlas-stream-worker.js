import {isAtlasAccessExpired} from './atlas-access.js';
import {loadTileData} from './tile-data.js';
import {buildGeometry} from './geometry-worker.js?v=nav2';
import {loadWayTags} from './osm-way-tags.js';
import {sampleParkCanopy} from './park-canopy.js?v=nav2';
import {prepareMetroLines} from './metro-signal.js?v=nav2';

const pending=new Map();
const parks=new Set(['central','ulsoor','lalbagh','bellandur']);
function extent(buff){
  const p=buff.p;
  if(!p.length)return null;
  let a=Infinity,b=Infinity,c=Infinity,x=-Infinity,y=-Infinity,z=-Infinity;
  for(let i=0;i<p.length;i+=3){
    a=Math.min(a,p[i]);x=Math.max(x,p[i]);b=Math.min(b,p[i+1]);y=Math.max(y,p[i+1]);c=Math.min(c,p[i+2]);z=Math.max(z,p[i+2]);
  }
  return [(a+x)/2,(b+y)/2,(c+z)/2,Math.hypot(x-a,y-b,z-c)/2];
}
function spatialIndex(features){
  const bins=new Map();
  for(const [i,f] of features.entries()){
    if(!f.bounds)continue;
    const [a,b,c,d]=f.bounds,step=64;
    if((c-a)*(d-b)>750000)continue;
    for(let x=Math.floor(a/step);x<=Math.floor(c/step);x++)for(let z=Math.floor(b/step);z<=Math.floor(d/step);z++){
      const key=x+':'+z;
      if(!bins.has(key))bins.set(key,[]);
      bins.get(key).push(i);
    }
  }
  return bins;
}
function ancillary(tile,payload){
  const effects={},buffers=[];
  if(parks.has(tile.id))effects.samples=sampleParkCanopy(payload);
  if(tile.id==='network'){
    const {positions,details,...stats}=prepareMetroLines(payload.elements??[]);
    const p=new Float32Array(positions),a=new Float32Array(details);
    effects.metro={...stats,positions:p,details:a};buffers.push(p.buffer,a.buffer);
  }
  if(tile.id==='ulsoor')effects.train=(payload.elements??[]).filter(x=>
    x.tags?.railway==='subway'&&x.tags.tunnel!=='yes'&&x.tags.name?.includes('Reach 1'));
  if(Object.keys(effects).length)self.postMessage({type:'effects',tile:tile.id,effects},buffers);
}
self.onmessage=async({data:m})=>{
  const {id,tile,version,priority}=m;
  if(m.type==='cancel'){pending.get(id)?.abort();return;}
  const abort=new AbortController(),signal=abort.signal;
  pending.set(id,abort);
  try{
    const started=performance.now();
    const {payload,cached,bytes}=await loadTileData(tile,version,self.location.href,signal,{priority});
    const decoded=performance.now();
    let supplemental;
    try{supplemental=await loadWayTags();}
    catch(error){if(m.protectedAtlas||!isAtlasAccessExpired(error))throw error; supplemental=null;}
    signal.throwIfAborted();
    const {transfer,...out}=buildGeometry(payload,supplemental,{indexed:true,far:true});
    for(const group of [out.geom,out.geomFar])if(group)for(const buffer of Object.values(group))buffer.bounds=extent(buffer);
    out.blocks=spatialIndex(out.features);
    self.postMessage({id,...out,cached,bytes,decodeMs:Math.round(decoded-started),buildMs:Math.round(performance.now()-decoded)},transfer);
    // Film-only embellishments are not on the critical path for the base tile.
    setTimeout(()=>{try{ancillary(tile,payload);}catch{}},0);
  }catch(e){
    if(!signal.aborted)self.postMessage({id,error:e.message,...(isAtlasAccessExpired(e)?{code:e.code}:{})});
  }finally{
    pending.delete(id);
  }
};
