// Usage: node scripts/audit-flyover-coverage.mjs [--list]
// Counts source ways, NOT individual real-world flyovers. A single flyover
// can have several ways; this also includes ordinary road bridges and ramps.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
const root=new URL('../data/ride-city/',import.meta.url);
const read=name=>readFileSync(new URL(name,root));
const manifest=JSON.parse(read('manifest.json'));
const overlay=JSON.parse(read('esteem-corridor.json'));
const ways=new Map(), shards=new Map();
for(const tile of manifest.tiles){
 const {shard,offset,bytes,id}=tile;
 if(!shards.has(shard))shards.set(shard,read('streets-'+String(shard).padStart(2,'0')+'.bin'));
 const {structures}=JSON.parse(gunzipSync(shards.get(shard).subarray(offset,offset+bytes)));
 const overlayProfiles=new Map((overlay.tiles[id]?.grades??[]).map(([part,way,profile])=>[part,{way,profile}]));
 for(const [part,r] of structures.entries()){
  const patch=overlayProfiles.get(part);
  if(patch&&patch.way!==r[0])throw Error('Esteem flyover overlay does not match the packed tile: '+id);
  if(r[11]||r[10]<=0||(r[15]?.motor!==true&&!patch))continue;
  const way=ways.get(r[0])??{way:r[0],name:r[7]||null,profiledParts:0,parts:0};
  way.parts++;
  if((patch?.profile??r[16])?.length===r[13].length)way.profiledParts++;
  ways.set(r[0],way);
 }
}
const records=[...ways.values()].sort((a,b)=>a.way-b.way);
const fully=records.filter(w=>w.profiledParts===w.parts).length;
const some=records.filter(w=>w.profiledParts>0).length;
const summary={snapshot:manifest.sourceDate,boundary:manifest.boundaryId,sourceWays:records.length,
 packedParts:records.reduce((n,w)=>n+w.parts,0),withProfilesOnEveryPart:fully,
 withProfilesOnSomeParts:some-fully,withoutProfiles:records.length-some};
console.log(JSON.stringify(process.argv.includes('--list')?{summary,ways:records}:summary,null,2));
