import {recentTiles} from './recent-tiles';
import {checkAccessResponse,isAccessExpired} from '../auth/client-access';
import type {RideTree} from './ride-canopy';
import type {RideBuilding, WorldBounds} from './world';
export type SceneryTile={id:string;bounds:WorldBounds;count:number;bytes:number;sha256:string};
export type SceneryManifest={
 version:1;revision:string;tileMeters:number;sourceWorldSha256:string;total:number;initial:number;coreBounds:WorldBounds;canopy?:RideTree[];tiles:SceneryTile[];
};
type TileState={phase:'waiting'|'loading'|'ready'|'failed'; controller?:AbortController; buildings?:RideBuilding[]; next:number; attempts:number};
const tileId=/^-?\d{1,4}_-?\d{1,4}$/;
const rev=/^[a-f0-9]{12}$/;
const validBounds=(b:WorldBounds)=>Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[0]<=b[2]&&b[1]<=b[3];
export const distanceToScenery=(x:number,z:number,b:WorldBounds)=>Math.hypot(Math.max(b[0]-x,0,x-b[2]),Math.max(b[1]-z,0,z-b[3]));

export function validSceneryManifest(value:unknown):value is SceneryManifest{
 if(!value||typeof value!=='object')return false;
 const m=value as SceneryManifest;
 if(m.version!==1||!rev.test(m.revision)||!Number.isInteger(m.tileMeters)||m.tileMeters<200||m.tileMeters>1800||
   !validBounds(m.coreBounds)||!Array.isArray(m.tiles)||m.tiles.length>2000)return false;
 if(m.canopy&&(!Array.isArray(m.canopy)||m.canopy.length>60_000||m.canopy.some(t=>!Array.isArray(t)||t.length!==4||!t.every(Number.isFinite)||t[2]<1||t[2]>20||!Number.isInteger(t[3])||t[3]<0||t[3]>4)))return false;
 const seen=new Set<string>();
 for(const t of m.tiles){
  if(!t||!tileId.test(t.id)||seen.has(t.id)||!validBounds(t.bounds)||
      !Number.isInteger(t.count)||t.count<1||t.count>3600||!Number.isInteger(t.bytes)||t.bytes<1||t.bytes>400_000)return false;
  seen.add(t.id);
 }
 return true;
}
type LoaderOptions={
 read?:(url:string,signal:AbortSignal)=>Promise<unknown>;
 ready:(tile:SceneryTile,buildings:RideBuilding[])=>void;
 remove:(id:string)=>void;
 now?:()=>number;
 onAccessExpired?:()=>void;
};
function requireTile(data:unknown,tile:SceneryTile,revision:string):RideBuilding[]{
 const v=data as {version:number;id:string;revision:string;buildings:RideBuilding[]}|null;
 if(!v||v.version!==1||v.id!==tile.id||v.revision!==revision||!Array.isArray(v.buildings)||v.buildings.length!==tile.count)
  throw new Error('Scenery tile revision or shape mismatch');
 if(v.buildings.some(b=>!b||!Number.isFinite(b.id)||!Number.isFinite(b.height)||!Array.isArray(b.rings)||!b.rings.length||
   b.rings.some(r=>!Array.isArray(r)||r.length<3||r.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))))
  throw new Error('Invalid building geometry in scenery tile');
 return v.buildings;
}
export function createSceneryStream(manifest:SceneryManifest,opt:LoaderOptions){
 if(!validSceneryManifest(manifest))throw new Error('Invalid scenery manifest');
 const tiles=new Map(manifest.tiles.map(t=>[t.id,t]));
 const states=new Map<string,TileState>();
 const warm=recentTiles<RideBuilding[]>(18,10_000_000,rows=>512+rows.reduce((a,b)=>a+256+b.rings.reduce((n,r)=>n+96+r.length*120,0),0));
 const clock=opt.now??Date.now;
 const reader=opt.read??(async(url,signal)=>{
  const r=await fetch(url,{cache:'no-store',signal});checkAccessResponse(r);if(!r.ok)throw new Error('Scenery tile '+r.status);
  return r.json();
 });
 let active=0, disposed=false, accessExpired=false,wanted=new Set<string>(), pending:string[]=[];
 function pump(){
  while(!disposed&&!accessExpired&&active<3&&pending.length){
   const id=pending.shift()!;if(!wanted.has(id))continue;
   const s=states.get(id);
   if(!s||s.phase!=='waiting'&&s.phase!=='failed'||s.attempts>=3||s.next>clock())continue;
   s.phase='loading';s.attempts++;const abort=s.controller=new AbortController();active++;
   const tile=tiles.get(id)!;
   // Don't monopolize the three request slots on a stalled connection.
   const timer=setTimeout(()=>abort.abort(),6500);
   void (async()=>{
    try{
     const data=requireTile(await reader('/ride/west-'+manifest.revision+'-'+id+'.json',abort.signal),tile,manifest.revision);
     if(disposed||accessExpired||states.get(id)!==s)return;
     // A request for an old camera position cannot reinsert an evicted tile.
     if(abort.signal.aborted)throw new Error('Scenery request expired');
     opt.ready(tile,data);s.buildings=data;s.phase='ready';
    }catch(error){
     if(isAccessExpired(error)&&!disposed&&!accessExpired){accessExpired=true;pending=[];wanted.clear();for(const state of states.values())state.controller?.abort();opt.onAccessExpired?.();}
     else if(!accessExpired&&states.get(id)===s){s.phase='failed';s.next=clock()+1200*s.attempts;}
    }finally{clearTimeout(timer);active--;pump();}
   })();
  }
 }
 function update(x:number,z:number,radius:number){
  if(disposed||accessExpired||![x,z,radius].every(Number.isFinite))return;
  const range=Math.min(1000,Math.max(300,radius));
  const near=[...tiles.values()].map(t=>[t.id,distanceToScenery(x,z,t.bounds)] as const).sort((a,b)=>a[1]-b[1]);
  wanted=new Set(near.filter(([,d])=>d<=range).slice(0,18).map(([id])=>id));
  // Lease a few ready neighbours for short U-turns, cap both retained GPU
  // geometry and loaded JSON even in a dense district.
  const retained=new Set(near.filter(([id,d])=>wanted.has(id)||(states.get(id)?.phase==='ready'&&d<=range+manifest.tileMeters*.65)).slice(0,24).map(([id])=>id));
  for(const [id,s] of states){
   if(retained.has(id))continue;
   states.delete(id);s.controller?.abort();
   if(s.phase==='ready'){if(s.buildings)warm.put(id,s.buildings);opt.remove(id);}
  }
  pending=[...wanted];
  for(const id of pending)if(!states.has(id)){
   const buildings=warm.take(id);
   if(buildings){
    states.set(id,{phase:'ready',next:0,attempts:0,buildings});
    opt.ready(tiles.get(id)!,buildings);
   }else states.set(id,{phase:'waiting',next:0,attempts:0});
  }
  pump();
 }
 function dispose(){
  disposed=true;pending=[];wanted.clear();
  for(const [id,s] of states){s.controller?.abort();if(s.phase==='ready')opt.remove(id);}
  states.clear();warm.clear();
 }
 return {update,dispose};
}
