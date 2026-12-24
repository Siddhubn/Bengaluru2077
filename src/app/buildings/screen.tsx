'use client';
import {useEffect,useRef,useState,type PointerEvent,type KeyboardEvent,type FormEvent} from 'react';
import {flatScene} from './flat-scene';
import {checkAccessResponse,isAccessExpired} from '../../auth/client-access';
import {buildingsAccessHref,parseBuildingsView} from './access-view';
import {cityScene,validManifest,type Manifest,type View,type Status,type Feature,type Point} from './city-scene';

const start:View={x:0,z:0,span:2650,flat:false};
const initialStatus:Status={graphics:'initializing',shown:0,loading:0,failed:0,overview:false,visibleTiles:0,selectedTiles:0,readyTiles:0,overviewReason:null};
const landmarks=[
 ['City centre',12.9716,77.5946],['Majestic',12.977,77.572],['Lalbagh',12.949,77.587],
 ['Indiranagar',12.978,77.640],['Yelahanka',13.100,77.595],['Whitefield',12.970,77.750],
 ['Jayanagar',12.927,77.589],['Kengeri',12.914,77.483],
] as const;
const format=new Intl.NumberFormat('en-IN'), meters=111195;
const toWorld=(origin:Point,lat:number,lon:number)=>({x:(lon-origin[1])*meters*Math.cos(origin[0]*Math.PI/180),z:(origin[0]-lat)*meters});
const toLatLon=(origin:Point,x:number,z:number)=>[origin[0]-z/meters,origin[1]+x/(meters*Math.cos(origin[0]*Math.PI/180))];
const labels={tag:'Mapped height tag',levels:'Inferred from mapped floor count',estimated:'Estimated height'};
function inside(ring:Point[],x:number,z:number){
 let hit=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const a=ring[i],b=ring[j];
  if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])hit=!hit;
 }
 return hit;
}
export default function BuildingsScreen(){
 const canvas=useRef<HTMLCanvasElement>(null),flatCanvas=useRef<HTMLCanvasElement>(null),engine=useRef<ReturnType<typeof cityScene>|null>(null);
 const [meta,setMeta]=useState<Manifest|null>(null),[error,setError]=useState(''),[attempt,retry]=useState(0);
 const [fallback,setFallback]=useState(false),[renewal,setRenewal]=useState('');
 const expiredRef=useRef(false),switchToFlat=useRef<()=>void>(()=>{}),chosenRef=useRef<Feature|null>(null);
 const [view,setView]=useState<View>(start),[status,setStatus]=useState<Status>(initialStatus);
 const [chosen,choose]=useState<Feature|null>(null),[message,setMessage]=useState(''),[location,setLocation]=useState('');
 const vref=useRef(view),pointers=useRef(new Map<number,{x:number;y:number}>()),drag=useRef(0);
 const fmt=(n:number)=>format.format(n);
 function pick(value:Feature|null){chosenRef.current=value;choose(value);}
 function clearPointers(){
  for(const id of pointers.current.keys()){
   for(const c of [canvas.current,flatCanvas.current])if(c?.hasPointerCapture(id))try{c.releasePointerCapture(id);}catch{}
  }
  pointers.current.clear();drag.current=0;
 }
 function permitted(m:Manifest,x:number,z:number){
  const [w,n,e,s]=m.bounds;
  return x>=w&&x<=e&&z>=n&&z<=s&&(!m.boundary?.length||m.boundary.some(r=>inside(r,x,z)));
 }
 function change(next:View,clear=true){
  if(expiredRef.current)return;
  const b=meta?.bounds;
  if(b){next={...next,x:Math.max(b[0],Math.min(b[2],next.x)),z:Math.max(b[1],Math.min(b[3],next.z)),span:Math.max(320,Math.min(Math.max(b[2]-b[0],b[3]-b[1])*2.5,next.span))};}
  else next={...next,span:Math.max(320,Math.min(45000,next.span))};
  vref.current=next;setView(next);
  if(clear)engine.current?.clear();
  engine.current?.viewTo(next);
 }
 useEffect(()=>{
  const ac=new AbortController();setError('');setStatus(initialStatus);expiredRef.current=false;setRenewal('');let app:ReturnType<typeof cityScene>|undefined,usingFlat=false;
  let manifest:Manifest|undefined;
  function expire(){
   if(ac.signal.aborted||expiredRef.current)return;
   expiredRef.current=true;ac.abort();clearPointers();pick(null);setError('');
   const v=vref.current,loc=manifest?toLatLon(manifest.origin,v.x,v.z):undefined;
   setRenewal(buildingsAccessHref(window.location.search,loc?{lat:loc[0],lon:loc[1],span:v.span,flat:v.flat}:undefined));
  }
  function report(value:Status){
   if(ac.signal.aborted||expiredRef.current)return;
   if(value.graphics==='lost')clearPointers();
   setStatus(value);
  }
  switchToFlat.current=()=>{
   if(ac.signal.aborted||expiredRef.current||usingFlat||!manifest||!flatCanvas.current)return;
   clearPointers();const selection=chosenRef.current;
   const previous=app;app=undefined;engine.current=null;previous?.destroy();
   setStatus(initialStatus);
   try{
    app=flatScene(flatCanvas.current,manifest,report,pick,expire);
    usingFlat=true;setFallback(true);
    vref.current={...vref.current,flat:true};setView(vref.current);
    engine.current=app;app.viewTo(vref.current);if(selection)app.select(selection);
    requestAnimationFrame(()=>{if(!ac.signal.aborted)flatCanvas.current?.focus({preventScroll:true});});
   }catch(e){app?.destroy();app=undefined;engine.current=null;setError(e instanceof Error?e.message:'The 2D map could not start.');}
  };
  fetch('/api/buildings',{cache:'no-store',signal:ac.signal}).then(async r=>{checkAccessResponse(r);if(!r.ok)throw Error('The building index did not load.');const m=await r.json();if(!validManifest(m))throw Error('The building index format is invalid.');if(ac.signal.aborted)return;manifest=m;setMeta(m);
   if(!canvas.current||!flatCanvas.current)return;
   let flat=false;
   try{
    if(!canvas.current.getContext('webgl2'))throw Error('WebGL is unavailable');
    app=cityScene(canvas.current,m,report,pick,expire);
   }catch{
    app=flatScene(flatCanvas.current,m,report,pick,expire);
    flat=true;
   }
   usingFlat=flat;setFallback(flat);
   if(flat){vref.current={...vref.current,flat:true};setView(vref.current);}
   const requested=parseBuildingsView(window.location.search);
   if(requested){
    const c=toWorld(m.origin,requested.lat,requested.lon);
    const [w,n,e,s]=m.bounds;
    // Existing location links must be within the city. A renewed camera may
    // have been panned to the bounding rectangle outside the polygon.
    if(permitted(m,c.x,c.z)||(requested.span!==undefined&&c.x>=w-.15&&c.x<=e+.15&&c.z>=n-.15&&c.z<=s+.15)){
     const span=Math.max(320,Math.min(Math.max(e-w,s-n)*2.5,requested.span??start.span));
     vref.current={x:Math.max(w,Math.min(e,c.x)),z:Math.max(n,Math.min(s,c.z)),span,flat:flat||!!requested.flat};setView(vref.current);
    }
   }
   engine.current=app;app.viewTo(vref.current);
  }).catch(e=>{if(isAccessExpired(e)){expire();return;}if(!ac.signal.aborted)setError(e instanceof Error?e.message:'The building index did not load.');});
  return()=>{ac.abort();switchToFlat.current=()=>{};app?.destroy();engine.current=null;};
 },[attempt]);
 useEffect(()=>{
  const c=fallback?flatCanvas.current:canvas.current;if(!c)return;
  const wheel=(e:WheelEvent)=>{e.preventDefault();const delta=e.deltaMode===1?e.deltaY*16:e.deltaY;const q=vref.current;change({...q,span:q.span*Math.exp(Math.max(-280,Math.min(280,delta))*.0017)});};
  c.addEventListener('wheel',wheel,{passive:false});return()=>c.removeEventListener('wheel',wheel);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[meta,fallback]);
 function jump(lat:number,lon:number){
  if(!meta||!Number.isFinite(lat)||!Number.isFinite(lon)){setMessage('Enter a latitude and longitude, for example 12.9716, 77.5946.');return;}
  const c=toWorld(meta.origin,lat,lon);
  if(!permitted(meta,c.x,c.z)){setMessage('That point is outside the mapped Bengaluru city boundary.');return;}
  setMessage(''); change({...vref.current,...c,span:2450});
 }
 function submit(e:FormEvent){e.preventDefault();const match=/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(location);jump(match?Number(match[1]):NaN,match?Number(match[2]):NaN);}
 function overview(){if(meta){const [w,n,e,s]=meta.bounds,c=fallback?flatCanvas.current:canvas.current,a=(c?.clientWidth??700)/Math.max(1,c?.clientHeight??430);change({...vref.current,x:(w+e)/2,z:(n+s)/2,span:1.08*Math.max(s-n,(e-w)/Math.max(.4,a)),flat:true});}}
 const zoom=(ratio:number)=>change({...vref.current,span:vref.current.span*ratio});
 function onKey(e:KeyboardEvent<HTMLCanvasElement>){if(expiredRef.current)return;
  const q=vref.current,d=q.span*.12;
  switch(e.key){
   case 'ArrowLeft':change({...q,x:q.x-d});break;case 'ArrowRight':change({...q,x:q.x+d});break;
   case 'ArrowUp':change({...q,z:q.z-d});break;case 'ArrowDown':change({...q,z:q.z+d});break;
   case '=':case '+':zoom(.76);break;case '-':zoom(1.32);break;
   case 'Enter': {const b=e.currentTarget.getBoundingClientRect();engine.current?.click(b.left+b.width/2,b.top+b.height/2);break;}
   case 'Escape':engine.current?.clear();break;default:return;
  }e.preventDefault();
 }
 function down(e:PointerEvent<HTMLCanvasElement>){if(expiredRef.current)return;if(e.pointerType==='mouse'&&e.button!==0)return;if(!pointers.current.size)drag.current=0;e.currentTarget.setPointerCapture(e.pointerId);pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});}
 function move(e:PointerEvent<HTMLCanvasElement>){if(expiredRef.current)return;const old=pointers.current.get(e.pointerId);if(!old)return;const all=pointers.current,next={x:e.clientX,y:e.clientY},other=[...all].find(([id])=>id!==e.pointerId)?.[1];all.set(e.pointerId,next);const q=vref.current,k=q.span/Math.max(1,e.currentTarget.clientHeight);
  const dx=next.x-old.x,dy=next.y-old.y;drag.current+=Math.abs(dx)+Math.abs(dy);
  if(other){const d=Math.hypot(old.x-other.x,old.y-other.y),nd=Math.hypot(next.x-other.x,next.y-other.y);if(d>10&&nd>10)zoom(d/nd);return;}
  if(drag.current>3)change({...q,x:q.x-dx*k,z:q.z-dy*k*(q.flat?1:1.17)});
 }
 function up(e:PointerEvent<HTMLCanvasElement>){if(expiredRef.current)return;const has=pointers.current.has(e.pointerId);pointers.current.delete(e.pointerId);if(has&&!pointers.current.size&&drag.current<7&&e.type==='pointerup')engine.current?.click(e.clientX,e.clientY);}
 const latlon=meta?toLatLon(meta.origin,view.x,view.z):null;
 const parts=meta?.buildingParts??0,total=meta?meta.outlineCount??Math.max(0,meta.count-parts):null;
 const areas=meta?landmarks.filter(([,lat,lon])=>{const p=toWorld(meta.origin,lat,lon);return permitted(meta,p.x,p.z);}):[];
 const limited=status.selectedTiles<status.visibleTiles;
 const partial=!status.overview&&(limited||status.failed>0);
 const coverage=status.visibleTiles?` · ${partial?'Partial coverage: ':''}${fmt(status.readyTiles)}/${fmt(status.visibleTiles)} indexed map tiles${limited?' · zoom in for detail':''}${status.failed?' · retry unavailable tiles':''}`:'';
 const graphicsRecovery=!fallback&&(status.graphics==='lost'||status.graphics==='restoring');
 const coverageText=renewal?'Map paused · access expired':error?'Map unavailable':!meta?'Loading Bengaluru…':
  status.graphics==='lost'?'3D graphics unavailable · waiting for restoration':status.graphics==='restoring'?'Restoring 3D graphics · waiting for a fresh frame':status.graphics==='initializing'?'Preparing map graphics…':
  status.overview?`${status.overviewReason==='budget'?'Wide-view overview':'City overview'} · ${fmt(status.visibleTiles)} indexed map tiles in or near view · zoom in for buildings`:
  !status.visibleTiles?'No indexed building tiles in this view':
  status.loading?`Loading nearby buildings… · ${fmt(status.shown)} drawn${coverage}`:
  `${fmt(status.shown)} building outlines and parts drawn nearby${coverage}`;

 return <section className="cb-shell">
  <header className="cb-hero"><div><div className="cb-eyebrow"><span aria-hidden="true"/> namooru-RCB / CITY INDEX</div><h1>Bengaluru buildings</h1><p>Explore mapped buildings across Bengaluru. Select an outline to see its OpenStreetMap record and where the height comes from.</p></div><a className="cb-link" href="/play">Back to the ride <span aria-hidden="true">↗</span></a></header>
  <div className="cb-stats"><div><span>Building outlines</span><strong>{total===null?'…':fmt(total)}</strong></div><div><span>Additional mapped parts</span><strong>{meta?fmt(parts):'…'}</strong></div><div><span>Map tiles</span><strong>{meta?fmt(meta.tiles.length):'…'}</strong></div><div className="cb-area"><span>Coverage boundary</span><strong>{meta?.region??'Loading dataset'}</strong></div></div>
  <section className="cb-workspace" aria-label="Bengaluru building explorer">
   <div className="cb-tools">
    <label htmlFor="cb-jump">Jump to an area</label><select id="cb-jump" disabled={!meta||!!renewal} value="" onChange={e=>{const p=areas.find(([name])=>name===e.target.value);if(p)jump(p[1],p[2]);}}><option value="" disabled>Choose an area</option>{areas.map(([name])=><option key={name}>{name}</option>)}</select>
    <form onSubmit={submit}><label htmlFor="cb-geo">Coordinates</label><input id="cb-geo" placeholder="12.9716, 77.5946" value={location} onChange={e=>setLocation(e.target.value)} disabled={!meta||!!renewal}/><button disabled={!meta||!!renewal}>Go</button></form>
    <div className="cb-switch"><button onClick={overview} disabled={!meta||!!renewal}>City overview</button>{!fallback&&<button type="button" onClick={()=>change({...vref.current,flat:!vref.current.flat})} aria-pressed={view.flat} disabled={!meta||!!renewal}>{view.flat?'Switch to 3D':'Top-down view'}</button>}</div>
   </div>
   {message&&<p className="cb-message" role="status">{message}</p>}
   <div className="cb-stage">
    <canvas hidden={fallback} ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onKeyDown={onKey} tabIndex={0} aria-label="Interactive city building map" aria-describedby="cb-map-help"/>
    <canvas hidden={!fallback} ref={flatCanvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onKeyDown={onKey} tabIndex={0} aria-label="Interactive 2D city building map" aria-describedby="cb-map-help"/>
    <div className="cb-hud" aria-hidden="true"><span><b>↑</b> NORTH{fallback?' · 2D MAP':''}</span><span>{latlon?`${latlon[0].toFixed(4)}, ${latlon[1].toFixed(4)}`:'—'}</span></div>
    <div className="cb-zoom"><button type="button" aria-label="Zoom in" disabled={!meta||!!renewal} onClick={()=>zoom(.75)}>+</button><button type="button" aria-label="Zoom out" disabled={!meta||!!renewal} onClick={()=>zoom(1.33)}>−</button></div>
    <div className="cb-current" role="status" data-visible-tiles={status.visibleTiles} data-selected-tiles={status.selectedTiles} data-ready-tiles={status.readyTiles} data-drawn-count={status.graphics==='ready'?status.shown:0} data-view-span={view.span} data-graphics={status.graphics} data-overview-reason={status.overviewReason??''} data-coverage={status.graphics!=='ready'?'unavailable':partial?'partial':status.overview?'overview':'requested'}>{coverageText}</div>
    {renewal&&<div className="cb-retry" role="alert"><p>Map access expired. Re-enter the passcode to return to this view.</p><a className="cb-link" href={renewal}>Re-enter passcode</a></div>}
    {!renewal&&!error&&graphicsRecovery&&<div className="cb-retry"><p>{status.graphics==='lost'?'The 3D graphics context was lost. It may recover automatically.':'Restoring the 3D map…'} You can keep your current view in 2D.</p><button type="button" onClick={()=>switchToFlat.current()}>Use 2D map</button></div>}
    {!renewal&&(error||!graphicsRecovery&&status.failed>0)&&<div className="cb-retry"><p>{error||'Some nearby tiles did not load.'}</p><button onClick={()=>error?retry(n=>n+1):engine.current?.retry()}>Try again</button></div>}
    {!renewal&&chosen&&<aside className="cb-inspector" aria-label="Selected building"><div><span>{chosen.part?'BUILDING PART':'BUILDING OUTLINE'}</span><button type="button" aria-label="Clear selected building" onClick={()=>engine.current?.clear()}>×</button></div><h2>{chosen.n||`OpenStreetMap ${chosen.type} ${chosen.id}`}</h2><p>{Math.round(chosen.h*10)/10} m · {labels[chosen.basis]??'Estimated height'}</p>{chosen.roof&&<p>Mapped roof: {chosen.roof}</p>}{chosen.material&&<p>Mapped material: {chosen.material}</p>}<a href={'https://www.openstreetmap.org/'+chosen.type+'/'+chosen.id} target="_blank" rel="noreferrer">Open source geometry ↗</a></aside>}
   </div>
   <div className="cb-legend"><div aria-label="Height provenance"><span><i className="tag"/> Mapped height tag</span><span><i className="levels"/> Inferred from floors</span><span><i className="estimated"/> Estimated</span></div><p id="cb-map-help">Drag or use arrows · Scroll, pinch, or use +/− to zoom · Select a building or press Enter to inspect the center</p><a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a></div>
  </section>
  <footer className="cb-footer"><p>Dataset: <a href="https://www.openstreetmap.org/relation/7902476">Bengaluru city boundary</a>{meta?.areaKm2?` · ${fmt(meta.areaKm2)} km²`:''}{meta?.sourceDate?` · ${meta.sourceDate} snapshot`:''} · <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</a></p><p>These are the records mapped in this snapshot, not every physical building. Missing heights are estimated. Façades are not scanned. Only the separately marked <a href="/play">ride area</a> is drivable.</p></footer>
 </section>;
}
