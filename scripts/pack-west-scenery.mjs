// Produce versioned, deterministic exterior tiles from the existing ODbL world.
// Source data, roads and spawn coordinates are not modified.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {buildRideCanopy} from '../src/ride/ride-canopy.ts';
const dir=new URL('../public/ride/',import.meta.url);
const read=(name)=>fs.readFileSync(new URL(name,dir));
const central=JSON.parse(read('world.json')), original=read('world-west.json'), source=JSON.parse(original);
const tileMeters=640;
const hash=buffer=>createHash('sha256').update(buffer).digest('hex');
const revision=hash(Buffer.concat([Buffer.from('west-scenery-v1:'+tileMeters+':'),original])).slice(0,12);
const sourceId=b=>(b.sourceType??'way')+':'+b.id;
const reserve=new Set(central.buildings.map(sourceId));
const bins=new Map(),base=[];
for(const b of source.buildings){
 if(reserve.has(sourceId(b))){base.push(b);continue;}
 const ring=b.rings[0];
 if(!ring?.length)throw new Error('Missing exterior footprint: '+b.id);
 const xs=ring.map(p=>p[0]),zs=ring.map(p=>p[1]);
 const center=[(Math.min(...xs)+Math.max(...xs))*.5,(Math.min(...zs)+Math.max(...zs))*.5];
 const x=Math.floor(center[0]/tileMeters),z=Math.floor(center[1]/tileMeters),id=x+'_'+z;
 let bin=bins.get(id);if(!bin){bin={id,x,z,buildings:[],bounds:[Infinity,Infinity,-Infinity,-Infinity]};bins.set(id,bin);}
 bin.buildings.push(b);
 for(const r of b.rings) for(const [px,pz] of r){
  bin.bounds[0]=Math.min(bin.bounds[0],px);bin.bounds[1]=Math.min(bin.bounds[1],pz);
  bin.bounds[2]=Math.max(bin.bounds[2],px);bin.bounds[3]=Math.max(bin.bounds[3],pz);
 }
}
const tiles=[];
const json=x=>JSON.stringify(x)+'\n';
for(const {id,x,z,buildings,bounds} of [...bins.values()].sort((a,b)=>a.x-b.x||a.z-b.z)){
 const name='west-'+revision+'-'+id+'.json';
 const obj={version:1,revision,id,buildings};
 const body=json(obj),bytes=Buffer.byteLength(body);
 if(bytes>400_000)throw new Error('Exterior tile exceeds transport limit: '+id);
 const blob=new URL(name,dir);
 fs.writeFileSync(blob,body);
 tiles.push({id,bounds,count:buildings.length,bytes,sha256:hash(body)});
}
const manifest={version:1,revision,tileMeters,sourceWorldSha256:hash(original),total:source.buildings.length,initial:base.length,coreBounds:central.bounds,canopy:buildRideCanopy(source).map(t=>[...t.slice(0,3).map(n=>Math.round(n*100)/100),t[3]]),tiles};
const body=json({...source,buildings:base,scenery:manifest});
fs.writeFileSync(new URL('world-west-stream.json',dir),body);
console.log(JSON.stringify({revision,tiles:tiles.length,initial:base.length,total:source.buildings.length,initialBytes:Buffer.byteLength(body),
 initialGzip:gzipSync(body).length,originalGzip:gzipSync(original).length,maxTileBytes:Math.max(...tiles.map(t=>t.bytes))},null,2));
