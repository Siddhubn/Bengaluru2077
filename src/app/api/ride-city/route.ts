import {readFile,open} from 'node:fs/promises';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import esteemCorridor from '../../../../data/ride-city/esteem-corridor.json';
import silkCorridor from '../../../../data/ride-city/silk-board-corridor.json';
import type {StreetTile} from '../../../ride/city-stream';
import {applyWindsorCorridor,windsorCorridor} from '../../../ride/windsor-corridor-overlay';
import {applyUnderpassGap,underpassGap} from '../../../ride/underpass-gap-overlay';
import {applyMaharaniUnderpass,maharaniUnderpass} from '../../../ride/maharani-underpass-overlay';
import {protectedMapHeaders} from '../../../auth/protected-map-cache';
export const runtime='nodejs';
export const dynamic='force-dynamic';

const root=join(process.cwd(),'data','ride-city');
const pattern=/^-?\d{1,4}_-?\d{1,4}$/;
type Tile={id:string;shard:number;offset:number;bytes:number;expandedBytes:number;sha256:string};
type Manifest={version:string;license:string;boundaryId:number;sourceSha256:string;sourceDate:string;gradeStarts?:typeof esteemCorridor.starts;origin:[number,number];bounds:[number,number,number,number];tileSize:number;tiles:Tile[]};
const overlayRevision=createHash('sha256').update(JSON.stringify(esteemCorridor)).digest('hex').slice(0,20);
const windsorRevision=createHash('sha256').update(JSON.stringify(windsorCorridor)).digest('hex').slice(0,20);
const underpassRevision=createHash('sha256').update(JSON.stringify(underpassGap)).digest('hex').slice(0,20);
const maharaniRevision=createHash('sha256').update(JSON.stringify(maharaniUnderpass)).digest('hex').slice(0,20);
const silkRevision=createHash('sha256').update(JSON.stringify(silkCorridor)).digest('hex').slice(0,20);
type CorridorTile={roads:StreetTile['roads'];grades:[number,number,number[]][]};
const corridorTiles=esteemCorridor.tiles as unknown as Record<string,CorridorTile>;
const silkTiles=silkCorridor.tiles as unknown as Record<string,CorridorTile>;
function applyPositivePatch(streets:StreetTile,patch:CorridorTile|undefined,allowLayerTwo=false){
 if(!patch)return;
 const known=new Set(streets.roads.map(r=>r[0]));
 for(const road of patch.roads){
  if(known.has(road[0]))throw Error('Corridor duplicates an existing way');
  streets.roads.push(road);known.add(road[0]);
 }
 for(const [part,way,heights] of patch.grades){
  const row=streets.structures[part];
  if(!row||row[0]!==way||(row[10]!==1&&!(allowLayerTwo&&row[10]===2))||row[11]||row[16]||!row[15]||
    heights.length!==row[13].length||heights.some(h=>!Number.isFinite(h)))throw Error('Corridor profile mismatch');
  row[15]={...row[15],motor:true};row[16]=heights;
 }
}
function overlayStreetTile(raw:string,tile:string){
 if(!corridorTiles[tile]&&!silkTiles[tile]&&!windsorCorridor.tiles[tile]&&!underpassGap.tiles[tile]&&!maharaniUnderpass.tiles[tile])return raw;
 const streets=JSON.parse(raw) as StreetTile;
 // Apply exact packed-row-index changes before any appended structure rows.
 applyPositivePatch(streets,corridorTiles[tile]);
 applyPositivePatch(streets,silkTiles[tile],true);
 return JSON.stringify(applyMaharaniUnderpass(applyWindsorCorridor(applyUnderpassGap(streets,tile),tile),tile));
}

let pending:Promise<{manifest:Manifest;lookup:Map<string,Tile>}>|undefined;
async function index(){
 if(!pending)pending=readFile(join(root,'manifest.json'),'utf8').then(json=>{
  const manifest=JSON.parse(json) as Manifest;
  if(manifest.version!=='20261201-v2'||manifest.boundaryId!==7902476||manifest.license!=='ODbL-1.0')throw Error('Street index provenance mismatch');
  if(esteemCorridor.atlasVersion!==manifest.version||esteemCorridor.boundaryId!==manifest.boundaryId||
     esteemCorridor.sourceSha256!==manifest.sourceSha256||esteemCorridor.sourceDate!==manifest.sourceDate||
     esteemCorridor.license!==manifest.license)throw Error('Esteem corridor provenance mismatch');
  if(windsorCorridor.atlasVersion!==manifest.version||windsorCorridor.boundaryId!==manifest.boundaryId||windsorCorridor.sourceSha256!==manifest.sourceSha256||windsorCorridor.sourceDate!==manifest.sourceDate||windsorCorridor.license!==manifest.license)throw Error('Windsor corridor provenance mismatch');
  if(underpassGap.version!==1||underpassGap.atlasVersion!==manifest.version||underpassGap.boundaryId!==manifest.boundaryId||underpassGap.sourceSha256!==manifest.sourceSha256||underpassGap.sourceDate!==manifest.sourceDate||underpassGap.license!==manifest.license)throw Error('Underpass overlay provenance mismatch');
  if(silkCorridor.version!==1||silkCorridor.atlasVersion!==manifest.version||silkCorridor.boundaryId!==manifest.boundaryId||silkCorridor.sourceSha256!==manifest.sourceSha256||silkCorridor.sourceDate!==manifest.sourceDate||silkCorridor.license!==manifest.license)throw Error('Silk Board corridor provenance mismatch');
  if(maharaniUnderpass.version!==1||maharaniUnderpass.atlasVersion!==manifest.version||maharaniUnderpass.boundaryId!==manifest.boundaryId||maharaniUnderpass.sourceSha256!==manifest.sourceSha256||maharaniUnderpass.sourceDate!==manifest.sourceDate||maharaniUnderpass.license!==manifest.license)throw Error('Maharani overlay provenance mismatch');
  const lookup=new Map<string,Tile>();
  for(const t of manifest.tiles){
   if(!pattern.test(t.id)||lookup.has(t.id)||![t.shard,t.offset,t.bytes,t.expandedBytes].every(Number.isSafeInteger)||
       t.shard<0||t.shard>50||t.offset<0||t.bytes<=0||t.offset+t.bytes>5_700_000||
       t.expandedBytes<=0||t.expandedBytes>900_000||!/^[a-f0-9]{64}$/.test(t.sha256))throw Error('Invalid street index');
   lookup.set(t.id,t);
  }
  return {manifest,lookup};
 }).catch(e=>{pending=undefined;throw e;});
 return pending;
}

export async function GET(request:Request){
 const tile=new URL(request.url).searchParams.get('tile');
 if(tile!==null&&!pattern.test(tile))return Response.json({error:'Invalid tile identifier'},{status:400,headers:protectedMapHeaders});
 try{
  const {manifest,lookup}=await index();
  if(tile===null){
   const {tiles,...metadata}=manifest;
   return Response.json({...metadata,gradeStarts:[...(metadata.gradeStarts??[]),...esteemCorridor.starts,...windsorCorridor.starts,...underpassGap.starts,...silkCorridor.starts,...maharaniUnderpass.starts],tiles:tiles.map(({id})=>id)},{headers:protectedMapHeaders});
  }
  const t=lookup.get(tile);
  if(!t)return Response.json({error:'No indexed streets for this tile'},{status:404,headers:protectedMapHeaders});
  const etag='"'+t.sha256+(corridorTiles[tile]?'-'+overlayRevision:'')+(windsorCorridor.tiles[tile]?'-'+windsorRevision:'')+(underpassGap.tiles[tile]?'-'+underpassRevision:'')+(silkTiles[tile]?'-'+silkRevision:'')+(maharaniUnderpass.tiles[tile]?'-'+maharaniRevision:'')+'"';
  const headers={...protectedMapHeaders,'Content-Type':'application/json; charset=utf-8',ETag:etag};
  if(request.headers.get('if-none-match')===etag)return new Response(null,{status:304,headers});
  const b=Buffer.allocUnsafe(t.bytes);
  // Only a manifest-provided fixed shard number reaches the filesystem.
  const handle=await open(join(root,'streets-'+String(t.shard).padStart(2,'0')+'.bin'),'r');
  try{
   for(let read=0;read<b.length;){
    const {bytesRead}=await handle.read(b,read,b.length-read,t.offset+read);
    if(bytesRead===0)throw Error('Truncated city street shard');
    read+=bytesRead;
   }
  }finally{await handle.close();}
  const data=gunzipSync(b,{maxOutputLength:t.expandedBytes});
  if(data.length!==t.expandedBytes)throw Error('Tile unpack length mismatch');
  return new Response(overlayStreetTile(data.toString('utf8'),tile),{headers});
 }catch{
  return Response.json({error:'Bengaluru street index or tile is unavailable'},{status:503,headers:protectedMapHeaders});
 }
}
