import {isAccessExpired} from '../../auth/client-access';
import {requestBuildingTile} from './tile-request';
import {planViewportTiles,BUILDING_CAMERA_TILT,type OverviewReason} from './viewport-tiles';
import * as T from 'three';
import {buildingRoof} from '../../ride/building-volumes';
export type Point=[number,number];
export type Feature={id:number;type:'way'|'relation';h:number;base?:number;n?:string;basis:'tag'|'levels'|'estimated';part?:boolean;rings:Point[][];roof?:string;roofHeight?:number;material?:string;colour?:string};
export type Manifest={bounds:[number,number,number,number];origin:Point;tileSize:number;tiles:{id:string;count:number}[];count:number;outlineCount?:number;source:string;buildingParts?:number;region:string;boundary?:Point[][];areaKm2?:number;sourceDate?:string};
export type View={x:number;z:number;span:number;flat:boolean};
const idPattern=/^-?\d{1,4}_-?\d{1,4}$/;
export function validManifest(m:unknown):m is Manifest {
 if(!m||typeof m!=='object')return false;
 const a=m as Manifest,b=a.bounds;
 return Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[0]<b[2]&&b[1]<b[3]&&Array.isArray(a.origin)&&a.origin.length===2&&a.origin.every(Number.isFinite)&&Number.isFinite(a.count)&&typeof a.region==='string'&&typeof a.source==='string'&&Number.isFinite(a.tileSize)&&a.tileSize>=400&&a.tileSize<=5000&&Array.isArray(a.tiles)&&a.tiles.length<10000&&a.tiles.every(v=>v&&idPattern.test(v.id)&&Number.isInteger(v.count)&&v.count>0);
}
export type GraphicsState='initializing'|'ready'|'lost'|'restoring';
export type Status={graphics:GraphicsState;shown:number;loading:number;failed:number;overview:boolean;visibleTiles:number;selectedTiles:number;readyTiles:number;overviewReason:OverviewReason};
export function cityScene(canvas:HTMLCanvasElement,m:Manifest,report:(v:Status)=>void,pick:(v:Feature|null)=>void,onAccessExpired?:()=>void){
 const r=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});r.setPixelRatio(Math.min(devicePixelRatio,1.5));
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,1,250000);
 scene.background=new T.Color('#0b141b');scene.add(new T.HemisphereLight(0xd9e9ff,0x748a89,2.15));
 const sun=new T.DirectionalLight(0xfff1d1,2.25);sun.position.set(-180,270,90);scene.add(sun);
 const bounds=m.bounds,baseMat=new T.MeshBasicMaterial({color:'#111f28'});
 const ground=new T.Mesh(new T.PlaneGeometry(bounds[2]-bounds[0],bounds[3]-bounds[1]),baseMat);
 ground.rotation.x=-Math.PI/2;ground.position.set((bounds[0]+bounds[2])/2,-1,(bounds[1]+bounds[3])/2);scene.add(ground);
 const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.86,side:T.DoubleSide});
 const hiliteMat=new T.LineBasicMaterial({color:'#dbff9f',depthTest:false});let hilite:T.LineLoop|undefined;
 const tiles=m.tiles.map(v=>({...v,xy:v.id.split('_').map(Number)}));
 const index=new Map(tiles.map(v=>[v.id,v]));
 const grid:number[]=[],glow:number[]=[];
 for(const t of tiles){const [x,z]=t.xy.map(q=>q*m.tileSize),s=m.tileSize;
  grid.push(x,0,z,x+s,0,z,x+s,0,z,x+s,0,z+s,x+s,0,z+s,x,0,z+s,x,0,z+s,x,0,z);
  if(t.count>=40){const q=Math.min(s*.38,95+Math.sqrt(t.count)*5),cx=x+s/2,cz=z+s/2;glow.push(cx-q,0,cz,cx+q,0,cz,cx,0,cz-q,cx,0,cz+q);}
 }
 function lines(p:number[],color:string){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));const o=new T.LineSegments(g,new T.LineBasicMaterial({color}));scene.add(o);return o;}
 const gridMesh=lines(grid,'#243c46'),glowMesh=lines(glow,'#2d5960');
 if(Array.isArray(m.boundary)){
  const p:number[]=[];for(const ring of m.boundary)if(Array.isArray(ring)&&ring.length>=3&&ring.every(a=>Array.isArray(a)&&a.length===2&&a.every(Number.isFinite))){for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length];p.push(a[0],2,a[1],b[0],2,b[1]);}}
  if(p.length)lines(p,'#6caf9c');
 }
 const pending=new Map<string,AbortController>(),failed=new Set<string>();
 type Batch={records:Feature[]; cursor:number; p:number[]; c:number[]; cuts:{end:number;b:Feature}[];mesh?:T.Mesh};
 const loaded=new Map<string,Batch>();
 const colors={tag:new T.Color('#8bcba8'),levels:new T.Color('#6e9ca8'),estimated:new T.Color('#567581')};
 let view:View={x:0,z:0,span:2600,flat:false},wanted:string[]=[],disposed=false,expired=false,invalid=true,updated='',width=1,height=1,raf=0;
 let graphics:GraphicsState='initializing';
 let zoomedOut=false,hasView=false,visibleTiles=0,overviewReason:OverviewReason=null;const ray=new T.Raycaster(),vec=new T.Vector2();
 let retryEpoch=0;
 const retry=()=>{if(disposed||expired)return;retryEpoch++;failed.clear();requestTiles();};
 function status(){if(disposed)return;const meshes=[...loaded.values()].filter(b=>b.mesh),drawn=graphics==='ready';const v={graphics,shown:drawn?meshes.reduce((a,b)=>a+b.cuts.length,0):0,loading:pending.size+[...loaded.values()].filter(b=>!b.mesh).length,failed:failed.size,overview:zoomedOut,visibleTiles,selectedTiles:wanted.length,readyTiles:drawn?meshes.length:0,overviewReason};const key=JSON.stringify(v);if(key!==updated){updated=key;report(v);}}
 function deleteTile(id:string){const mesh=loaded.get(id)?.mesh;if(mesh){mesh.removeFromParent();mesh.geometry.dispose();invalid=true;}loaded.delete(id);}
 function expireAccess(){
  if(disposed||expired)return;
  expired=true;cancelAnimationFrame(raf);raf=0;for(const c of pending.values())c.abort();pending.clear();
  failed.clear();onAccessExpired?.();status();
 }
 function requestTiles(){
  if(disposed||expired||graphics==='lost')return;
  for(const id of wanted){
   if(pending.size>=3)break;
   if(loaded.has(id)||pending.has(id)||failed.has(id))continue;
   const c=new AbortController(),attempt=retryEpoch;pending.set(id,c);
   const current=()=>!disposed&&!expired&&!c.signal.aborted&&pending.get(id)===c&&wanted.includes(id);
   requestBuildingTile(id,index.get(id)?.count,c.signal,12000).then(records=>{
    if(!current())return;
    loaded.set(id,{records,cursor:0,p:[],c:[],cuts:[]});
   }).catch(error=>{
    // Cancellation for a prior view is not a failure of the current view.
    // A genuine timeout or network error leaves the parent un-aborted.
    if(!current())return;
    if(isAccessExpired(error)){expireAccess();return;}
    // Do not let a failure from before the user's retry re-mark a tile.
    // Successful in-flight responses can still complete normally.
    if(attempt===retryEpoch)failed.add(id);
   }).finally(()=>{
    if(pending.get(id)===c)pending.delete(id);
    if(!disposed&&!expired){requestTiles();status();}
   });
  }status();
 }
 function selectTiles(){
  const plan=planViewportTiles(m,view,width,height);
  wanted=plan.wanted;visibleTiles=plan.visible.length;overviewReason=plan.overviewReason;
  zoomedOut=overviewReason!==null;gridMesh.visible=zoomedOut;glowMesh.visible=zoomedOut;
  for(const [id,c] of pending)if(!wanted.includes(id))c.abort();
  for(const id of loaded.keys())if(!wanted.includes(id))deleteTile(id);
  for(const id of failed)if(!wanted.includes(id))failed.delete(id);
  requestTiles();status();
 }
 function append(batch:Batch,b:Feature){
  if(!['way','relation'].includes(b.type)||!Number.isFinite(b.id)||!Number.isFinite(b.h)||!Array.isArray(b.rings)||!b.rings.length)return;
  const rings=b.rings.map(r=>Array.isArray(r)&&r.length>=3&&r.every(q=>Array.isArray(q)&&q.length===2&&q.every(Number.isFinite))?r:[]).map(r=>r.length>3&&r[0][0]===r.at(-1)?.[0]&&r[0][1]===r.at(-1)?.[1]?r.slice(0,-1):r);
  if(rings[0].length<3)return;
  const a=rings.filter(r=>r.length>=3),points=a.flat(),draw=a.map(r=>r.map(([x,z])=>new T.Vector2(x,z)));
  const top=T.MathUtils.clamp(b.h,.6,350),base=T.MathUtils.clamp(Number.isFinite(b.base)?b.base??0:0,0,top-.2);
  const color=colors[b.basis]??colors.estimated;const roof=color.clone(),wall=color.clone().multiplyScalar(.7);
  if(typeof b.colour==='string'&&/^#[0-9a-f]{6}$/i.test(b.colour)){const tagged=new T.Color(b.colour);roof.lerp(tagged,.35);wall.lerp(tagged,.27);}
  const v=(p:Point,y:number,c:T.Color)=>{batch.p.push(p[0],y,p[1]);batch.c.push(c.r,c.g,c.b);};
  const shaped=b.roof&&b.roof!=='flat'?buildingRoof(a,{height:top,minHeight:base,part:b.part,roofShape:b.roof,roofHeight:b.roofHeight}):null;
  const eaves=shaped?.eaves??top;
  if(shaped){
   for(const face of shaped.faces)for(const [x,y,z] of face)v([x,z],y,roof);
   for(const face of shaped.gables)for(const [x,y,z] of face)v([x,z],y,wall);
  }else for(const tri of T.ShapeUtils.triangulateShape(draw[0],draw.slice(1))){const [p,q,s]=tri.map(i=>points[i]);const det=(q[0]-p[0])*(s[1]-p[1])-(q[1]-p[1])*(s[0]-p[0]);for(const a of det>0?[p,s,q]:[p,q,s])v(a,top,roof);}
  if(eaves>base+.05)for(const ring of a)for(let i=0;i<ring.length;i++){const p=ring[i],q=ring[(i+1)%ring.length];v(p,base,wall);v(p,eaves,wall);v(q,eaves,wall);v(p,base,wall);v(q,eaves,wall);v(q,base,wall);}
  batch.cuts.push({end:batch.p.length/9,b});
 }
 function schedule(){if(!disposed&&!expired&&graphics!=='lost'&&!raf)raf=requestAnimationFrame(paint);}
 function markLost(){
  if(disposed||expired||graphics==='lost')return;
  graphics='lost';invalid=true;cancelAnimationFrame(raf);raf=0;
  // Keep completed CPU/mesh resources and the camera/selection. Cancel only
  // in-flight work while the GPU is unavailable; restore will reselect tiles.
  for(const c of pending.values())c.abort();
  status();
 }
 function contextLost(event:Event){event.preventDefault();markLost();}
 function contextRestored(){
  if(disposed||expired||graphics!=='lost')return;
  // Three's own restore handler reinitializes its WebGL caches first.
  graphics='restoring';invalid=true;status();
  try{size();schedule();}catch{markLost();}
 }
 function paint(){
  raf=0;if(disposed||expired||graphics==='lost')return;
  if(r.getContext().isContextLost()){markLost();return;}
  let t=112,limit=performance.now()+5;
  for(const b of loaded.values()){
   if(b.mesh||t<=0||performance.now()>limit)continue;
   while(b.cursor<b.records.length&&t>0&&performance.now()<=limit){append(b,b.records[b.cursor++]);t--;}
   if(b.cursor===b.records.length){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));g.setAttribute('color',new T.Float32BufferAttribute(b.c,3));g.computeVertexNormals();b.mesh=new T.Mesh(g,material);scene.add(b.mesh);b.p=[];b.c=[];b.records=[];invalid=true;}
  }
  if(invalid){
   try{r.render(scene,camera);}catch{markLost();return;}
   if(r.getContext().isContextLost()){markLost();return;}
   // A restored context is not ready until a fresh render actually succeeds.
   graphics='ready';invalid=false;status();
  }
  schedule();
 }
 function projection(){
  const half=view.span/2,aspect=width/height;
  camera.left=-half*aspect;camera.right=half*aspect;camera.top=half;camera.bottom=-half;
  camera.position.set(view.x,Math.max(3500,view.span),view.z+(view.flat?.01:Math.max(3500,view.span)*BUILDING_CAMERA_TILT));
  camera.lookAt(view.x,0,view.z);camera.updateProjectionMatrix();camera.updateMatrixWorld();invalid=true;
 }
 function viewTo(v:View){if(disposed||expired)return;view=v;hasView=true;projection();selectTiles();}
 function size(){if(disposed||expired)return;const a=canvas.getBoundingClientRect();width=Math.max(1,a.width);height=Math.max(1,a.height);if(graphics!=='lost')r.setSize(width,height,false);projection();if(hasView&&!disposed&&!expired)selectTiles();}
 const resize=new ResizeObserver(size);resize.observe(canvas);size();
 function select(target:Feature|null){
  if(hilite){hilite.removeFromParent();hilite.geometry.dispose();hilite=undefined;}
  if(target){const g=new T.BufferGeometry().setFromPoints(target.rings[0].map(([x,z])=>new T.Vector3(x,Math.min(351,target.h+.5),z)));hilite=new T.LineLoop(g,hiliteMat);hilite.renderOrder=2;scene.add(hilite);}
  invalid=true;pick(target);
 }
 function clear(){select(null);}
 function click(px:number,py:number){
  if(disposed||expired||graphics!=='ready')return;
  const a=canvas.getBoundingClientRect();vec.set((px-a.x)/a.width*2-1,1-(py-a.y)/a.height*2);ray.setFromCamera(vec,camera);
  const b=[...loaded.values()].filter(v=>v.mesh), hit=ray.intersectObjects(b.map(v=>v.mesh!),false)[0];
  if(!hit){clear();return;}
  const record=b.find(v=>v.mesh===hit.object), face=hit.faceIndex??-1;
  const target=record?.cuts.find(v=>v.end>face)?.b;
  select(target??null);
 }
 function destroy(){if(disposed)return;disposed=true;cancelAnimationFrame(raf);canvas.removeEventListener('webglcontextlost',contextLost);canvas.removeEventListener('webglcontextrestored',contextRestored);resize.disconnect();for(const c of pending.values())c.abort();pending.clear();for(const id of loaded.keys())deleteTile(id);scene.traverse(o=>{if(o instanceof T.Mesh||o instanceof T.Line){o.geometry.dispose();const ms=Array.isArray(o.material)?o.material:[o.material];ms.forEach(m=>m.dispose());}});material.dispose();hiliteMat.dispose();r.dispose();}
 canvas.addEventListener('webglcontextlost',contextLost);canvas.addEventListener('webglcontextrestored',contextRestored);
 schedule();return {viewTo,click,clear,select,retry,destroy};
}
