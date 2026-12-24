import {isAccessExpired} from '../../auth/client-access';
import {requestBuildingTile} from './tile-request';
import {planViewportTiles,type OverviewReason} from './viewport-tiles';
import type {Feature,Manifest,Status,View,Point} from './city-scene';
const shades={tag:'#9adab9',levels:'#76aeb7',estimated:'#557783'};
const border='#263e48', accent='#daffa9';
const tileId=/^-?\d{1,4}_-?\d{1,4}$/;
function contained(r:Point[],x:number,z:number) {
 let hit=false;
 for(let i=0,j=r.length-1;i<r.length;j=i++){
  const [a,b]=r[i],[c,d]=r[j];
  if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)hit=!hit;
 }
 return hit;
}
export function flatScene(canvas:HTMLCanvasElement,m:Manifest,report:(s:Status)=>void,pick:(v:Feature|null)=>void,onAccessExpired?:()=>void){
 const context=canvas.getContext('2d');if(!context)throw Error('Canvas is unavailable');
 const ctx=context;
 const tileIndex=new Map(m.tiles.filter(t=>tileId.test(t.id)).map(t=>[t.id,t]));
 const index=[...tileIndex.values()].map(t=>({...t,p:t.id.split('_').map(Number)}));
 const paths=['tag','levels','estimated'] as const;
 type Batch={records:Feature[];geometries:Record<keyof typeof shades,Path2D>};
 const loaded=new Map<string,Batch>(),pending=new Map<string,AbortController>(),failed=new Set<string>();
 const outline=new Path2D(),grid=new Path2D();
 function ringPath(p:Path2D,r:Point[],hole=false){
  if(!r?.length)return;
  const orient=r.reduce((sum,a,i)=>{const b=r[(i+1)%r.length];return sum+a[0]*b[1]-b[0]*a[1];},0);
  const step=(orient<0)!==hole?-1:1;
  p.moveTo(...r[0]);for(let i=1;i<r.length;i++)p.lineTo(...r[(i*step+r.length)%r.length]);p.closePath();
 }
 for(const p of m.boundary??[])ringPath(outline,p);
 for(const t of index){const x=t.p[0]*m.tileSize,z=t.p[1]*m.tileSize;grid.rect(x,z,m.tileSize,m.tileSize);}
 let graphics:Status['graphics']='initializing',visibleCanvas=false,retryEpoch=0;
 let view:View={x:0,z:0,span:2650,flat:true},selected:Feature|null=null,wanted:string[]=[],overview=false,hasView=false,visibleTiles=0,overviewReason:OverviewReason=null,disposed=false,expired=false,raf=0,last='',w=1,h=1;
 function draw(){
  raf=0;if(disposed)return;
  const d=Math.min(devicePixelRatio??1,1.5),s=h/Math.max(1,view.span);
  ctx.setTransform(d,0,0,d,0,0);ctx.fillStyle='#0b141b';ctx.fillRect(0,0,w,h);
  ctx.translate(w/2-view.x*s,h/2-view.z*s);ctx.scale(s,s);
  ctx.fillStyle='#14232a';ctx.fill(outline,'evenodd');ctx.strokeStyle='#5eaa9b';ctx.lineWidth=1/s;ctx.stroke(outline);
  if(overview){ctx.strokeStyle=border;ctx.stroke(grid);}
  else for(const b of loaded.values())for(const key of paths){
   ctx.fillStyle=shades[key];ctx.fill(b.geometries[key]);  // consistent winding keeps overlaps filled and courtyards open
  }
  if(selected){
   const p=new Path2D();for(const r of selected.rings)ringPath(p,r);
   ctx.strokeStyle=accent;ctx.lineWidth=2/s;ctx.stroke(p);
  }
  if(visibleCanvas){graphics='ready';status();}
 }
 function invalidate(){if(!disposed&&!raf)raf=requestAnimationFrame(draw);}
 function status(){
  if(disposed)return;
  const s={graphics,shown:[...loaded.values()].reduce((n,b)=>n+b.records.length,0),loading:pending.size,failed:failed.size,overview,visibleTiles,selectedTiles:wanted.length,readyTiles:loaded.size,overviewReason};
  const key=JSON.stringify(s);if(key!==last){last=key;report(s);}
 }
 function expireAccess(){
  if(disposed||expired)return;
  expired=true;for(const c of pending.values())c.abort();pending.clear();
  failed.clear();onAccessExpired?.();status();
 }
 function fetchTiles(){
  if(disposed||expired)return;
  for(const id of wanted){
   if(pending.size>=3)break;
   if(loaded.has(id)||pending.has(id)||failed.has(id))continue;
   const c=new AbortController(),attempt=retryEpoch;pending.set(id,c);
   const current=()=>!disposed&&!expired&&!c.signal.aborted&&pending.get(id)===c&&wanted.includes(id);
   requestBuildingTile(id,tileIndex.get(id)?.count,c.signal,12500).then(records=>{
    if(!current())return;
    const geometries={tag:new Path2D(),levels:new Path2D(),estimated:new Path2D()};
    for(const b of records)b.rings.forEach((r,i)=>ringPath(geometries[b.basis]??geometries.estimated,r,i>0));
    loaded.set(id,{records,geometries});invalidate();
   }).catch(error=>{
    // Cancellation for a prior view is not a failure of the current view.
    // A genuine timeout or network error leaves the parent un-aborted.
    if(!current())return;
    if(isAccessExpired(error)){expireAccess();return;}
    // A Retry click grants every outstanding tile a fresh attempt. A
    // pre-click failure can settle late; reuse healthy old responses but
    // do not let that failure undo the user's retry.
    if(attempt===retryEpoch)failed.add(id);
   }).finally(()=>{
    if(pending.get(id)===c)pending.delete(id);
    if(!disposed&&!expired){fetchTiles();status();}
   });
  }
  status();
 }
 function selectTiles(){
  const plan=planViewportTiles(m,{...view,flat:true},w,h);
  wanted=plan.wanted;visibleTiles=plan.visible.length;overviewReason=plan.overviewReason;overview=overviewReason!==null;
  for(const [id,c] of pending)if(!wanted.includes(id))c.abort();
  for(const id of loaded.keys())if(!wanted.includes(id))loaded.delete(id);
  for(const id of failed)if(!wanted.includes(id))failed.delete(id);
  fetchTiles();invalidate();
 }
 function viewTo(v:View){if(disposed||expired)return;view=v;hasView=true;selectTiles();}
 function size(){
  const r=canvas.getBoundingClientRect(),d=Math.min(devicePixelRatio??1,1.5);w=Math.max(1,r.width);h=Math.max(1,r.height);visibleCanvas=r.width>0&&r.height>0;
  canvas.width=Math.ceil(w*d);canvas.height=Math.ceil(h*d);if(hasView&&!disposed&&!expired)selectTiles();else invalidate();
 }
 const obs=new ResizeObserver(size);obs.observe(canvas);size();
 function select(value:Feature|null){selected=value;pick(value);invalidate();}
 function clear(){select(null);}
 function click(px:number,py:number){
  const r=canvas.getBoundingClientRect(),s=h/view.span;
  const x=(px-r.x-w/2)/s+view.x,z=(py-r.y-h/2)/s+view.z;
  let found:Feature|null=null;
  for(const v of loaded.values())for(const b of v.records){
   if(!b.rings?.[0]||!contained(b.rings[0],x,z)||b.rings.slice(1).some(r=>contained(r,x,z)))continue;
   if(!found||b.part&&!found.part||b.h>found.h)found=b;
  }
  select(found);
 }
 function retry(){if(disposed||expired)return;retryEpoch++;failed.clear();fetchTiles();}
 function destroy(){if(disposed)return;disposed=true;cancelAnimationFrame(raf);obs.disconnect();for(const c of pending.values())c.abort();pending.clear();loaded.clear();}
 return {viewTo,click,clear,select,retry,destroy};
}
