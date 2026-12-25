import {readFile,open} from 'node:fs/promises';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {protectedMapHeaders} from '../../../auth/protected-map-cache';
import {createImmutableTileReuse,TileReuseBusy} from '../../../server/immutable-tile-reuse';
export const runtime='nodejs';
export const dynamic='force-dynamic';

const root=join(process.cwd(),'data','city-buildings');
const pattern=/^-?\d{1,4}_-?\d{1,4}$/;
type Tile={id:string;count:number;parts:number;shard:number;offset:number;bytes:number;expandedBytes:number;sha256:string};
type Manifest={version:number;region:string;source:string;license:string;sourceUrl:string;sourceDate:string;sourceSha256:string;
 boundaryId:number;boundaryVersion:number;projection:string;origin:[number,number];bounds:[number,number,number,number];
 boundary:[number,number][][];areaKm2:number;tileSize:number;count:number;outlineCount:number;buildingParts:number;
 stats:Record<string,number>;tiles:Tile[]};
let pending:Promise<{manifest:Manifest;lookup:Map<string,Tile>}>|undefined;
// Only versioned packaged geometry is reused in this Node process. Every
// request still passes the access gate and emits private, no-store headers.
const decoded=createImmutableTileReuse({maxEntries:64,maxBytes:16*1024*1024,maxPending:256,maxActive:8});
async function index(){
 if(!pending)pending=readFile(join(root,'manifest.json'),'utf8').then(json=>{
  const manifest=JSON.parse(json) as Manifest;
  if(manifest.version!==1||manifest.boundaryId!==7902476||manifest.license!=='ODbL-1.0')throw Error('Building index provenance mismatch');
  const lookup=new Map<string,Tile>();
  for(const t of manifest.tiles){
   if(!pattern.test(t.id)||lookup.has(t.id)||![t.count,t.shard,t.offset,t.bytes,t.expandedBytes].every(Number.isSafeInteger)||
       t.count<=0||t.shard<0||t.shard>50||t.offset<0||t.bytes<=0||t.offset+t.bytes>5_700_000||
       t.expandedBytes<=0||t.expandedBytes>3_800_000||!/^[a-f0-9]{64}$/.test(t.sha256))throw Error('Invalid building index');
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
   return Response.json({...metadata,tiles:tiles.map(({id,count,parts})=>({id,count,parts}))},{headers:protectedMapHeaders});
  }
  const t=lookup.get(tile);
  if(!t)return Response.json({error:'No indexed buildings for this tile'},{status:404,headers:protectedMapHeaders});
  const etag='"'+t.sha256+'"';
  const headers={...protectedMapHeaders,'Content-Type':'application/json; charset=utf-8',ETag:etag};
  if(request.headers.get('if-none-match')===etag)return new Response(null,{status:304,headers});
  const data=await decoded.get(t.id+':'+t.sha256,async()=>{
   const b=Buffer.allocUnsafe(t.bytes);
   // Only a manifest-provided fixed shard number reaches the filesystem.
   const handle=await open(join(root,'footprints-'+String(t.shard).padStart(2,'0')+'.bin'),'r');
   try{
    for(let read=0;read<b.length;){
     const {bytesRead}=await handle.read(b,read,b.length-read,t.offset+read);
     if(bytesRead===0)throw Error('Truncated city building shard');
     read+=bytesRead;
    }
   }finally{await handle.close();}
   const data=gunzipSync(b,{maxOutputLength:t.expandedBytes});
   if(data.length!==t.expandedBytes)throw Error('Tile unpack length mismatch');
   return data.toString('utf8');
  });
  return new Response(data,{headers});
 }catch(error){
  if(error instanceof TileReuseBusy)return Response.json({error:'Bengaluru building tile loader is busy'},{status:503,headers:{...protectedMapHeaders,'Retry-After':'2'}});
  return Response.json({error:'Bengaluru building index or tile is unavailable'},{status:503,headers:protectedMapHeaders});
 }
}
