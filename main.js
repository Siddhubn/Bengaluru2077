import {checkAtlasAccess,isAtlasAccessExpired,atlasAccessHref} from './atlas-access.js';
import * as T from 'three';
import {OrbitControls} from './OrbitControls.js';
import {ORIGIN,project,inverse,distance,polygonArea,inside} from './geo.js';
import {GeometryWorkerError,workerClient} from './tile-store.js?v=nav2';
import {material,modes,palette,shared,palettes} from './shaders.js?v=nav2';
import {parseCoordinates, measurePath, measurePolygon, measurementGeoJSON, discoverSnapshot} from './twin-analysis.js';
import {createSectorPanel} from './twin-sector-panel.js';
import {createTwinCamera,encodeTwinView,readTwinView} from './twin-camera.js';
import {createWeatherFeed,formatLocalTime,localSunHour,solarPosition,WEATHER_ATTRIBUTION} from './twin-weather.js';
import {createSketchbook,validateSketch,SCENARIO_POINTS} from './twin-scenario.js';
import {createCitySignal} from './signal.js?v=export1';
import {createAtlasExport,createAttributedAtlasPng} from './atlas-export.js?v=export1';
import {createCityActivity} from './signal-activity.js';
import {createParkCanopy} from './park-canopy.js?v=nav2';
import {addGlassHouse,GLASSHOUSE} from './glasshouse-detail.js';
import {createMetroSignal} from './metro-signal.js?v=nav2';
import {addVidhanaSoudha,VIDHANA} from './landmark-detail.js';
const $=id=>document.getElementById(id), on=(id,type,fn)=>$(id)?.addEventListener(type,fn);
const put=(id,value)=>{if($(id))$(id).textContent=value;};
const status=s=>{if($('status')?.textContent!==s)put('status',s);};
const imageExport=createAtlasExport(({disabled,phase,message})=>{
 for(const [buttonId,statusId] of [['postcard','postcard-export-status'],['signal-frame','signal-export-status']]){
  const button=$(buttonId);if(button){const correctView=buttonId==='signal-frame'?document.body.dataset.signal==='active':document.body.dataset.signal==='explore';button.disabled=disabled||!correctView;button.dataset.exportState=phase;}
  if($(statusId)?.textContent!==message)put(statusId,message);
 }
});
const viewport=$('viewport');
const mobile=matchMedia('(pointer: coarse)').matches;
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
shared.uMotion.value=reduced?0:1;
const q=new URLSearchParams(location.search);
const accessController=new AbortController();let accessExpired=false;
let embeddedExperience=null;
try{
  if(window.parent!==window&&location.pathname==='/atlas/index.html'&&parent.location.origin===location.origin){
    const path=parent.location.pathname.replace(/\/$/,'');
    if(['/explore','/cinematic'].includes(path))embeddedExperience=path.slice(1);
  }
}catch{/* Public/third-party framed atlas must never offer private entry. */}
const resumeFilmTime=embeddedExperience==='cinematic'&&q.get('at')?.trim()&&Number.isFinite(Number(q.get('at')))?Math.max(0,Math.min(125,Number(q.get('at')))):null;
let resumeFilmPending=resumeFilmTime!==null;
const layerInputs=[...document.querySelectorAll('[data-layer]')];
const cutawayInput=$('infra-cutaway');
if(cutawayInput)cutawayInput.checked=q.get('cutaway')==='1';
const sharedView=readTwinView(q,layerInputs.map(input=>input.dataset.layer));
if(sharedView.layers)layerInputs.forEach(input=>{input.checked=sharedView.layers.has(input.dataset.layer);});
const num=(v,d,min,max)=>v!=null && v!=='' && Number.isFinite(Number(v)) ? Math.max(min,Math.min(max,Number(v))):d;
document.body.dataset.signal=q.has('view')||q.has('mode')||q.has('lat')||q.has('lon')?'explore':'ready';
let mode=[...modes,'signal'].includes(q.get('mode'))?q.get('mode'):'neon';
let when=num(q.get('hour'),20,0,24);
const location0={lat:num(q.get('lat'),ORIGIN[0],12.73,13.25),lon:num(q.get('lon'),ORIGIN[1],77.36,77.89)};
const selected={key:null,index:-1};
const linkedFeature=/^(way|relation)\/(\d{1,13})$/.exec(q.get('feature')??'');
let linkedFeaturePending=Boolean(linkedFeature);
const cache=new Map(), busy=new Map(), tileErrors=new Map(), effects=new Map();
let detailTiles=[],overviewTiles=[],labelsIndex=[],stationsIndex=[],searchIndex=[],placeIndexReady=false,fullIndex,placeIndexPhase='partial',discoverQuery;
let renderScale=0, surfaceWidth=0,surfaceHeight=0, lastCameraMove=-Infinity,lastLabels=-Infinity, labelsDirty=true;
let requestedTile=null, desiredTiles=new Set(), visibleTiles=new Set(), waitingFor='',firstLoadTile,peekTimer;
let workFrameMs=0,drawInterval=0,lastDrawAt=0,fastIntervals=0,quickRender=false,softwareGpu=false,nextPrefetch=0;
const documentIsExploring=()=>document.body.dataset.signal==='explore';

let scenarioActive=false,scenarioDraft=[],scenarioMesh;
const sketches=createSketchbook();
let navigation,surface,atlas, central, renderer, orbit,camera,scene, build, signal,landmark,glasshouse,activity,canopy,metroSignal,positionTween,touring,introStarted=-1,pulseStarted=-1;
let autoScale=1,slowIntervals=0,renderedAt=0,last=0,lastSeek=-Infinity,lastStats=-Infinity,lastMove=0,frames=0,tileHits=0,firstFrame=null,previousMapKey='';
let measure=false, measured=[], dragDistance=0, pointerDown=null,contextLost=false,renderFailed=false;
const layerNames={buildings:'Building',roads:'Road',metro:'Rail corridor',green:'Green space',water:'Water feature'};
const stage={lng:0,lat:0};
const worldPos=p=>{const [x,z]=project(p);return new T.Vector3(x,0,z);};
const layers=()=>new Set([...document.querySelectorAll('input[data-layer]:checked')].map(x=>x.dataset.layer));
const worldPoint=(x,z)=>inverse(x,z);
const heroPos=worldPos(VIDHANA);
const glassPos=worldPos(GLASSHOUSE);
const labels=document.createElement('div');labels.className='map-labels';viewport.append(labels);
const labelMap=new Map();
const clock=()=>performance.now()/1000;
function expireAtlas(error){
  if(!isAtlasAccessExpired(error)||!embeddedExperience)return false;
  if(accessExpired)return true;
  accessExpired=true;
  // Snapshot the selected view before stopping navigation; a waiting film
  // chapter uses the actual selected time, not the last successfully drawn frame.
  const film=signal?.active||(!documentIsExploring()&&embeddedExperience==='cinematic');
  const chosen=film?'cinematic':'explore';
  const search=film
    ?new URLSearchParams({at:String(signal?.active?signal.selectedTime:resumeFilmTime??0)})
    :orbit?new URL(getShare()).searchParams:q;
  accessController.abort();
  for(const job of busy.values())job.abort.abort();
  busy.clear();clearTimeout(peekTimer);touring=null;positionTween=null;
  navigation?.stop();if(orbit)orbit.enabled=false;
  renderer?.setAnimationLoop(null);imageExport.unavailable('Map access expired. Re-enter the passcode.');
  $('retry').hidden=true;status('Map access expired. Re-enter the passcode.');
  document.body.dataset.accessExpired='true';
  const dialog=$('atlas-access-renewal'),link=$('atlas-access-link');
  link.href=atlasAccessHref(chosen,search);
  dialog.addEventListener('cancel',e=>e.preventDefault(),{once:false});
  if(!dialog.open)dialog.showModal();
  return true;
}

function textEl(tag,value,className){
 const e=document.createElement(tag);e.textContent=value;if(className)e.className=className;return e;
}
function selectionPanel(title,subtitle,rows=[],link){
  const p=$('inspector');if(!p)return;
  p.replaceChildren(textEl('h3',title),textEl('p',subtitle,'inspect-subtitle'));
  if($('details-rail')?.querySelector('details')) $('details-rail').querySelector('details').open=true;
  const dl=document.createElement('dl');for(const [key,value] of rows)dl.append(textEl('dt',key),textEl('dd',value));
  p.append(dl);
  if(link && /^https:\/\/(www\.)?openstreetmap\.org\//.test(link)){
    const a=textEl('a','View on OpenStreetMap ↗');a.href=link;a.target='_blank';a.rel='noopener noreferrer';p.append(a);
  }
}
function elevationAt(p) {
  if(!surface||!inside(p,surface.bbox))return null;
  const [s,w,n,e]=surface.bbox,x=Math.min(surface.width-1,Math.floor((p.lon-w)/(e-w)*surface.width)),
    y=Math.min(surface.height-1,Math.floor((n-p.lat)/(n-s)*surface.height));
  return surface.metres[y*surface.width+x];
}
async function getSurface(){
  if(accessExpired||surface || getSurface.loading)return;
  getSurface.loading=true;
  try {
    const response=await fetch('./surface.json',{signal:AbortSignal.any([accessController.signal,AbortSignal.timeout(10000)])});
    checkAtlasAccess(response);
    if(!response.ok)throw new Error('Missing elevation data');
    const x=await response.json();
    if(accessExpired)return;
    if(x.metres.length!==x.width*x.height)throw new Error('Invalid elevation data');
    const bytes=Uint8Array.from(x.metres,v=>Math.round((v-x.minimum)/(x.maximum-x.minimum)*255));
    const texture=new T.DataTexture(bytes,x.width,x.height,T.RedFormat);
    texture.minFilter=T.LinearFilter;texture.magFilter=T.LinearFilter;texture.needsUpdate=true;
    const [s,w,n,e]=x.bbox;
    shared.uSurfaceBounds.value.set(...project({lat:n,lon:w}),...project({lat:s,lon:e}));
    shared.uSurface.value=texture;shared.uElevationOn.value=1;surface=x;
    const credit=$('surface-credit');
    if(credit){credit.querySelector('a').textContent=x.attribution;credit.hidden=!['natural','blueprint'].includes(mode);}
    if(stage.place)reportPlace(stage.place);
    lastMove=clock();
  }catch(error) {if(expireAtlas(error)||accessExpired)return;status('Elevation tiles are unavailable. Map geometry remains usable.');}
  finally{getSurface.loading=false;}
}
function reportPlace(p) {
  put('location-title',p.name);
  put('location-coordinates',p.lat.toFixed(4)+'° N  /  '+p.lon.toFixed(4)+'° E');
  let nearest=null;
  for(const s of stationsIndex){const d=distance(p,s);if(!nearest||d<nearest.d)nearest={s,d};}
  selectionPanel(p.name,p.kn||p.category||'Mapped location',[
    ['Coordinates',p.lat.toFixed(5)+', '+p.lon.toFixed(5)],
    ...(elevationAt(p)!=null?[['Surface elevation',elevationAt(p)+' m (coarse DSM)']]:[]),
    ['Nearest indexed metro station',nearest?nearest.s.name+' · '+(nearest.d/1000).toFixed(2)+' km straight line':'Not found in loaded tiles']
  ],p.sourceUrl);
}
function locate(p,move=true) {
  stage.place=p;selected.key=null;shared.uSelected.value=-1;
  reportPlace(p);if($('place'))$('place').value=p.id;
  if(move&&orbit){
    const model=mode==='signal'&&p.name===GLASSHOUSE.name?GLASSHOUSE:mode==='signal'&&p.name===VIDHANA.name?VIDHANA:null;
    const target=worldPos(model??p);
    if(model)target.y=model===VIDHANA?19:5;
    prioritize(p);
    focus(target,model===VIDHANA?285:model===GLASSHOUSE?155:p.tile&&p.tile!==central?.id?1550:1150,model===VIDHANA?.81:.4,model?31:undefined);
  }
}
function syncLayers(){
  lastMove=clock();const enabled=layers(), cinema=['ready','active'].includes(document.body.dataset.signal), isolate=cinema?'all':$('xray')?.value??'all';
  for (const tile of cache.values()) for(const mesh of tile.group.children){
    const k=mesh.userData.layer;
    if(k==='edges')mesh.visible=!tile.far&&shared.uSignal.value>0&&(cinema||enabled.has('buildings'))&&(isolate==='all'||isolate==='buildings');
    else if(k==='density')mesh.visible=!cinema&&mode==='density'&&isolate==='all';
    else mesh.visible=(cinema||enabled.has(k))&&(isolate==='all'||isolate===k);
    if(k==='buildings'){
      mesh.material.transparent=mode==='hologram'&&!cinema;
      mesh.material.depthWrite=mode!=='hologram'||cinema;
      mesh.material.needsUpdate=false;
    }
  }
  if($('layers'))$('layers').dataset.isolated=isolate;
  labelsDirty=true;
}
function setMode(id){
  if(![...modes,'signal'].includes(id))return;
  const cinema=['ready','active'].includes(document.body.dataset.signal);
  lastMove=clock();mode=id;const i=id==='signal'?0:modes.indexOf(id);palette(i);
  shared.uSignal.value=cinema?1:id==='signal'?2:0;
  shared.uSignalPhase.value=1;shared.uSignalXray.value=0;shared.uSignalGrain.value=0;
  document.body.dataset.mode=id;
  put('mode-legend',[
    'Mapped footprints, quieter colors, and approximate building proportions.',
    'Emissive city geometry. Light pulses are stylized, not live traffic.',
    'Translucent buildings with animated height scans.',
    'Building height gradient. Select a feature to see the source.',
    'Solid: mapped rail; dashed: tagged construction or proposal. Not service status.',
    'Wider lines mark major streets; pulses do not represent vehicles.',
    'Warm cells contain more mapped footprints per 150 m square.',
    'Parks, green spaces and water are emphasized; coverage is incomplete.',
    'Technical grid with Copernicus surface contours where available.',
    'Copernicus surface shading, not satellite imagery.',
  ][i]);
  if(id==='signal')put('mode-legend','Fine roof and courtyard outlines over mapped architectural volumes.');
  if($('surface-credit'))$('surface-credit').hidden=!(surface && ['natural','blueprint'].includes(id));
  if(renderer && ['natural','blueprint'].includes(id))void getSurface();
  document.querySelectorAll('button[data-mode]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.mode===id)));
  if($('mode')?.tagName==='SELECT')$('mode').value=id;
  if(scene){if(shared.uSignal.value>0)scene.background.setHex(0x040405);else scene.background.setHex(palettes[i][0]).multiplyScalar(.58);}
  syncLayers();
}
function setHour(value,daylight){
  lastMove=clock();when=Number(value);
  shared.uDay.value=daylight??Math.max(.02,Math.sin((when-6)/12*Math.PI));
  if($('sun'))$('sun').value=when;
  const minutes=Math.round(when*60);
  put('sun-text',String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0'));
}
function quality(quick=false) {
  if(!renderer)return;
  const chosen=$('quality')?.value||'auto';
  const sizeX=Math.max(1,viewport.clientWidth),sizeY=Math.max(1,viewport.clientHeight);
  const limit=({battery:.55,low:.75,medium:1,high:1.5,ultra:2.25})[chosen]??(softwareGpu?.66:mobile?1:1.25);
  const budget=chosen==='auto'?Math.sqrt((mobile?550000:1150000)/(sizeX*sizeY)):Infinity;
  const ratio=Math.round(Math.min(limit,budget,devicePixelRatio||1)*(chosen==='auto'?autoScale*(quick?.72:1):1)*100)/100;
  const raster=Math.max(.38,ratio);
  if(raster===renderScale&&sizeX===surfaceWidth&&sizeY===surfaceHeight)return;
  renderScale=raster;surfaceWidth=sizeX;surfaceHeight=sizeY;
  renderer.setDrawingBufferSize(sizeX,sizeY,renderScale);
  document.body.dataset.pixelRatio=renderScale;
  lastMove=clock();labelsDirty=true;
}
function focus(target,d=1450,az=orbit.getAzimuthalAngle(),tilt=Number($('tilt')?.value??55)){
  if(['street','drone'].includes(navigation?.mode))setCameraMode('orbit');
  const theta=(90-tilt)*Math.PI/180+.23;
  const delta=new T.Vector3().setFromSphericalCoords(d,theta,az);
  const end=target.clone().add(delta);
  lastCameraMove=clock();
  const acrossCity=target.distanceTo(orbit.target)>2200;
  if(reduced||acrossCity){ // Seek immediately; build the new sector without blocking the camera.
    positionTween=null;orbit.target.copy(target);camera.position.copy(end);orbit.update();lastMove=clock();return;
  }
  positionTween={start:clock(),time:.48,from:orbit.target.clone(),to:target.clone(),cameraFrom:camera.position.clone(),cameraTo:end};
}
function gotoHome(){
  if(!orbit)return;
  touring=null;put('tour-toggle','Start tour');selected.key=null;shared.uSelected.value=-1;
  stage.place=null;focus(worldPos({lat:ORIGIN[0],lon:ORIGIN[1]}),2200,.62,48);
  put('location-title','Central Bengaluru');put('location-coordinates','12.9716° N  /  77.5946° E');
  selectionPanel('Explore the city','Select a building or search for a landmark.');
}
function removeTile(id,tile){
  scene.remove(tile.group);
  tile.group.traverse(obj=>{
    obj.userData.far?.dispose();obj.userData.near?.dispose();obj.material?.dispose();
  });
  cache.delete(id);effects.delete(id);canopy?.forget(id);
  if(selected.key===id){selected.key=null;shared.uSelected.value=-1;}
}
function meshFor(layer,buff,id,far){
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.BufferAttribute(buff.p,3));
  geom.setAttribute('details',new T.BufferAttribute(buff.a,4));
  if(buff.i)geom.setIndex(new T.BufferAttribute(buff.i,1));
  if(buff.bounds){const [x,y,z,r]=buff.bounds;geom.boundingSphere=new T.Sphere(new T.Vector3(x,y,z),r);}
  else geom.computeBoundingSphere();
  const mat=material(layer);
  const mesh=layer==='edges'?new T.LineSegments(geom,mat):new T.Mesh(geom,mat);
  const farGeo=far?.i?new T.BufferGeometry():null;
  if(farGeo){
    farGeo.setAttribute('position',geom.attributes.position);
    farGeo.setAttribute('details',geom.attributes.details);
    farGeo.setIndex(new T.BufferAttribute(far.i,1));farGeo.boundingSphere=geom.boundingSphere;
  }
  mesh.userData={layer,id,near:geom,far:farGeo};
  mesh.onBeforeRender=()=>{
    const value=selected.key===id?1:0;
    if(mat.uniforms.uActive.value!==value){mat.uniforms.uActive.value=value;mat.uniformsNeedUpdate=true;}
  };
  return mesh;
}
function ingestEffects(id,data){
  if(!cache.has(id)&&!busy.has(id))return;
  effects.set(id,data);
  if(data.train)activity?.ingest({id},{elements:data.train});
  if(data.metro)metroSignal?.ingest({id},{preparedMetro:data.metro},stationsIndex);
  if(data.samples&&shared.uSignal.value>0)canopy?.ingest(id,data);
  lastMove=clock();
}
async function load(tile,priority='auto'){
  if(accessExpired||!build||busy.size>=2||cache.has(tile.id)||busy.has(tile.id)||(tileErrors.get(tile.id)??0)>Date.now())return;
  const abort=new AbortController();
  busy.set(tile.id,{abort,priority,started:clock()});
  try{
    const {geom,geomFar,features,stations,counts,cached,blocks,decodeMs,buildMs}=await build(tile,atlas.version??atlas.snapshot,abort.signal,priority);
    if(abort.signal.aborted)return;
    if(cached)tileHits++;
    const group=new T.Group();
    const hero=features.findIndex(f=>f.type==='relation'&&f.id===VIDHANA.osmId||f.type==='way'&&f.id===31226326);
    for(const [layer,buff] of Object.entries(geom))if(buff.p.length){
      const mesh=meshFor(layer,buff,tile.id,geomFar?.[layer]);
      mesh.material.uniforms.uHideDetail.value=hero;
      if(tile.overview&&['roads','metro','green','water'].includes(layer))mesh.position.y=-.1;
      group.add(mesh);
    }
    if(!group.children.length)throw new Error('No usable features in tile');
    scene.add(group);tileErrors.delete(tile.id);lastMove=clock();
    cache.set(tile.id,{group,features,stations,counts,tile,blocks,usedAt:clock(),far:false});
    if(linkedFeaturePending&&documentIsExploring()){
      const ix=features.findIndex(f=>f.type===linkedFeature[1]&&String(f.id)===linkedFeature[2]);
      if(ix>=0){linkedFeaturePending=false;inspectFeature(tile.id,ix);}
    }
    document.body.dataset.lastTile=tile.id;
    document.body.dataset.tileDecodeMs=decodeMs;
    document.body.dataset.tileBuildMs=buildMs;
    document.dispatchEvent(new CustomEvent('atlas:tile-ready',{detail:{id:tile.id,cached,decodeMs,buildMs}}));
    syncLayers();
    if(waitingFor===tile.id){waitingFor='';status(tile.label+' · map ready');}
    if(!tileErrors.size)$('retry').hidden=true;
  }catch(error){
    if(expireAtlas(error)||abort.signal.aborted||accessExpired)return;
    tileErrors.set(tile.id,Date.now()+12000);
    if(error instanceof GeometryWorkerError){
      status((cache.size?'Existing map remains usable. ':'')+'Map geometry worker unavailable. Retry or reload the atlas.');
    }else if(tile.id===waitingFor||!cache.size){
      status(cache.size?'Detail unavailable for '+tile.label+'. Existing map remains usable.':'Map data could not load. Retry to restore the map.');
    }
    $('retry').hidden=false;
    if(!cache.size&&!contextLost)imageExport.unavailable('Image export unavailable. Retry loading the mapped sector.');
    console.warn('Bengaluru atlas tile '+tile.id,error.message);
  }finally{
    if(busy.get(tile.id)?.abort===abort)busy.delete(tile.id);
    if(!accessExpired&&documentIsExploring()&&orbit)seek(worldPoint(orbit.target.x,orbit.target.z));
  }
}
function tileDistance(tile,at){
  const [s,w,n,e]=tile.bbox;
  return distance(at,{lat:T.MathUtils.clamp(at.lat,s,n),lon:T.MathUtils.clamp(at.lon,w,e)});
}
function nearestDetail(at,limit=350){
  let winner=null,h=limit;
  for(const tile of detailTiles){const d=tileDistance(tile,at);if(d<=h){winner=tile;h=d;}}
  return winner;
}
function prioritize(at){
  if(accessExpired||!atlas||!build||!orbit||!documentIsExploring())return;
  const tile=detailTiles.find(t=>t.id===at.tile&&tileDistance(t,at)<400)??nearestDetail(at);
  requestedTile=tile?{tile,until:clock()+2.2}:null;
  if(tile){
    if(cache.has(tile.id)){
      cache.get(tile.id).usedAt=clock();waitingFor='';status(tile.label+' · map ready');
    }else{
      waitingFor=tile.id;status('Loading '+tile.label+' detail…');
      // Don't let an off-route speculative fetch delay an explicit destination.
      if(!busy.has(tile.id)&&busy.size>=2){
        const disposable=[...busy].find(([id,v])=>id!==tile.id&&v.priority==='low')??
          [...busy].find(([id])=>id!==tile.id&&!visibleTiles.has(id)&&!overviewTiles.some(t=>t.id===id));
        if(disposable){disposable[1].abort.abort();busy.delete(disposable[0]);}
      }
      void load(tile,'high');
    }
  }else{
    waitingFor='';status('City overview · no detailed buildings mapped here');
  }
  seek(worldPoint(orbit.target.x,orbit.target.z));
}
function peekPlace(p){
  if(accessExpired||!orbit||!documentIsExploring())return;
  const tile=detailTiles.find(t=>t.id===p.tile)??nearestDetail(p);
  if(!tile||cache.has(tile.id)||busy.has(tile.id))return;
  clearTimeout(peekTimer);
  peekTimer=setTimeout(()=>{
    if(documentIsExploring()&&busy.size===0&&cache.size<(mobile?4:6))void load(tile,'low');
  },160);
}
function seek(at){
  if(accessExpired)return;
  if(!firstFrame&&busy.has(firstLoadTile?.id))return;
  const now=clock(),max=mobile?3:4;
  const d=camera.position.distanceTo(orbit.target);
  const visibleRange=Math.max(900,Math.min(6500,d*.8));
  const loadRange=d>5000?1450:320;
  const byDistance=detailTiles.map(t=>[t,tileDistance(t,at)]).sort((a,b)=>a[1]-b[1]);
  const nearby=byDistance.filter(([,d])=>d<=loadRange).slice(0,max).map(([t])=>t);
  const intent=requestedTile?.until>now?requestedTile.tile:null;
  const overview=overviewTiles[0];
  visibleTiles=new Set(byDistance.filter(([,d])=>d<=visibleRange).map(([t])=>t.id));
  desiredTiles=new Set([...nearby,...(intent?[intent]:[]),...overviewTiles].map(t=>t.id));
  for(const id of desiredTiles){const t=cache.get(id);if(t)t.usedAt=now;}
  // Keep recent areas resident without drawing their meshes outside the useful view.
  const candidates=[...cache.values()].filter(x=>!desiredTiles.has(x.tile.id))
    .sort((a,b)=>a.usedAt-b.usedAt);
  while(cache.size>(mobile?4:6)&&candidates.length){const t=candidates.shift();removeTile(t.tile.id,t);}
  if(intent)void load(intent,'high');
  for(const t of nearby)if(!cache.has(t.id)&&!busy.has(t.id)){void load(t,'high');break;}
  if(overview)void load(overview,'auto');
  if(!intent&&now>=nextPrefetch&&now-lastCameraMove>1.25&&cache.size<(mobile?3:5)&&busy.size===0){
    // One adjacent sector is prefetched only after visible geometry is available.
    const next=byDistance.find(([t,d])=>d>loadRange&&d<2200&&!cache.has(t.id)&&!tileErrors.has(t.id));
    if(next){nextPrefetch=now+5;void load(next[0],'low');}
  }
}
function adjustDetail(quick,cinema){
  const d=camera.position.distanceTo(orbit.target);
  for(const row of cache.values()){
    const visible=cinema||row.tile.overview||visibleTiles.has(row.tile.id)||requestedTile?.tile===row.tile||!firstFrame;
    if(row.group.visible!==visible){row.group.visible=visible;lastMove=clock();}
    if(!visible)continue;
    const edge=row.group.children.find(o=>o.userData.layer==='edges');
    const mesh=row.group.children.find(o=>o.userData.layer==='buildings');
    if(!mesh?.userData.far)continue;
    const threshold=quick?3100:5200;
    const far=!cinema&&navigation.mode!=='street'&&d>(row.far?threshold-500:threshold);
    if(row.far!==far){row.far=far;mesh.geometry=far?mesh.userData.far:mesh.userData.near;syncLayers();}
    if(mesh.material.uniforms.uEconomy){
      const value=!cinema&&(far||quick)?1:0;
      if(mesh.material.uniforms.uEconomy.value!==value){
        mesh.material.uniforms.uEconomy.value=value;mesh.material.uniformsNeedUpdate=true;
      }
    }
    if(edge&&far)edge.visible=false;
  }
}
function selectAt(clientX,clientY){
  if(!renderer||!cache.size)return;
  const rect=renderer.domElement.getBoundingClientRect(),r=new T.Raycaster();
  r.setFromCamera(new T.Vector2((clientX-rect.left)/rect.width*2-1,1-(clientY-rect.top)/rect.height*2),navigation.renderCamera());
  if(measure||scenarioActive){
    const hit=r.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),0),new T.Vector3());
    if(!hit)return;
    if(scenarioActive){
      const here=worldPoint(hit.x,hit.z);
      if(!inside(here,[12.73,77.36,13.25,77.89])){put('scenario-status','Stay inside the Bengaluru atlas extent.');return;}
      if($('scenario-kind').value==='station')scenarioDraft=[here];
      else if(scenarioDraft.length<SCENARIO_POINTS)scenarioDraft.push(here);
      drawScenario();return;
    }
    if(measured.length>=48){status('Measurement is limited to 48 points. Undo or start again.');return;}
    measured.push(hit);
    updateMeasure();return;
  }
  const meshes=[...cache.values()].filter(t=>t.group.visible).flatMap(t=>t.group.children.filter(o=>o.visible && !['density','edges'].includes(o.userData.layer)));
  const hit=r.intersectObjects(meshes,false)[0];if(!hit)return;
  const id=hit.object.userData.id;
  const index=hit.object.geometry.attributes.details.getX(hit.face.a);
  linkedFeaturePending=false;inspectFeature(id,index);
}
function inspectFeature(id,index){
  const f=cache.get(id)?.features[index];if(!f)return;
  stage.place=null;selected.key=id;selected.index=index;shared.uSelected.value=index;
  lastMove=clock();
  const title=f.tags.name??(layerNames[f.layer]+' #'+f.id);
  const rows=[['Coordinates',f.lat.toFixed(5)+', '+f.lon.toFixed(5)]];
  if(f.type==='relation'&&f.id===VIDHANA.osmId&&shared.uSignal.value>0)rows.push(['3D model',VIDHANA.label]);
  if(f.area>0)rows.push(['Footprint',Math.round(f.area).toLocaleString()+' m² (approx.)']);
  const sourceTile=cache.get(id).tile;
  rows.push(['Source','OpenStreetMap snapshot · '+String(atlas.snapshot)],['Source ID',f.type+' '+f.id]);
  if(f.heightConfidence)rows.push(['Height confidence',f.heightConfidence]);
  if(f.minHeight>0)rows.push(['Minimum height',f.minHeight.toFixed(1)+' m']);
  if(f.roofShape)rows.push(['Roof',f.roofShape+(f.roofRendered===f.roofShape?' · '+(f.roofHeightBasis??'representative form'):' · tag only')]);
  if(f.width>0)rows.push(['Corridor width',f.width.toFixed(1)+' m · '+f.widthBasis]);
  if(f.grade&&f.grade!=='Surface')rows.push(['Vertical position',f.grade+' · '+f.y.toFixed(1)+' m relative · '+f.gradeBasis]);
  if(f.length>0)rows.push(['Geometry length',f.length.toFixed(0)+' m · not a route']);
  if(sourceTile?.label)rows.push(['Coverage window',sourceTile.label]);
  if(f.height)rows.push(['Height',f.height.toFixed(1)+' m'],['Height source',f.basis],['Floors',f.tags['building:levels']??'Not tagged']);
  if(f.tags.highway)rows.push(
    ['Road class',f.tags.highway.replaceAll('_',' ')],['Surface',f.tags.surface??'Not in this snapshot'],
    ['One way',f.tags.oneway??'Not in this snapshot'],['Lanes',f.tags.lanes??'Not in this snapshot'],
    ['Speed limit',f.tags.maxspeed??'Not in this snapshot'],
    ['Structure',f.tags.bridge&&f.tags.bridge!=='no'?'Bridge tag':f.tags.tunnel&&f.tags.tunnel!=='no'?'Tunnel tag':'Not tagged']);
  if(f.tags.railway)rows.push(['OSM rail tag',f.tags.railway],['Service status','Not independently verified']);
  selectionPanel(title,layerNames[f.layer]||'Mapped feature',rows,'https://www.openstreetmap.org/'+f.type+'/'+f.id);
}
const showFallback=reason=>{
  imageExport.unavailable('Image export is unavailable. '+reason);
  if(!renderer){document.body.dataset.signal='explore';$('signal-open').disabled=true;}
  put('fallback-reason',reason);if($('fallback'))$('fallback').hidden=false;status(reason);document.body.dataset.fallback='true';
  if(!renderer)document.querySelectorAll('#intro,#pulse,#measure,#measure-start,#reset,#fullscreen,#postcard,#tour,#tour-toggle,#quality,#tilt,#sun,#xray,#camera-mode,#camera-fov,#confidence,#scenario-draw,#scenario-import,#infra-cutaway,[data-mode],[data-layer]').forEach(el=>{el.disabled=true;});
};
function map2d(){
  const c=$('minimap');if(!c?.getContext||!atlas)return;
  const ctx=c.getContext('2d');
  const w=c.width,h=c.height,maxRect=[12.78,77.46,13.24,77.78];
  const xy=({lat,lon})=>[(lon-maxRect[1])/(maxRect[3]-maxRect[1])*w,(maxRect[2]-lat)/(maxRect[2]-maxRect[0])*h];
  const here=orbit?worldPoint(orbit.target.x,orbit.target.z):location0;
  const keys=Math.round(here.lat*2800)+':'+Math.round(here.lon*2800)+':'+[...cache.keys()].join()+':'+(orbit?.getAzimuthalAngle()??0).toFixed(1);
  if(keys===previousMapKey)return;previousMapKey=keys;
  ctx.fillStyle='#08141c';ctx.fillRect(0,0,w,h);
  ctx.strokeStyle='#153642';ctx.lineWidth=.7;
  for(let i=0;i<w;i+=15){ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i,h);ctx.stroke();}
  for(let i=0;i<h;i+=15){ctx.beginPath();ctx.moveTo(0,i);ctx.lineTo(w,i);ctx.stroke();}
  for(const tile of atlas.tiles.filter(t=>!t.overview)){
    const [s,a,n,b]=tile.bbox,[x,y]=xy({lat:n,lon:a}),[X,Y]=xy({lat:s,lon:b});
    ctx.fillStyle=cache.has(tile.id)?'#28646d':'#223941';ctx.fillRect(x,y,X-x,Y-y);
    ctx.strokeStyle=cache.has(tile.id)?'#5fbbc8':'#46616a';ctx.strokeRect(x,y,X-x,Y-y);
  }
  ctx.fillStyle='#e5ce9a';
  for(const {p} of labelsIndex){if(!p.featured)continue;const [x,y]=xy(p);ctx.fillRect(x-1,y-1,2,2);}
  const [x,y]=xy(here),az=orbit?.getAzimuthalAngle()??0;
  ctx.save();ctx.translate(x,y);ctx.rotate(-az);ctx.fillStyle='#ecfdfc';ctx.beginPath();ctx.moveTo(0,-7);ctx.lineTo(4,5);ctx.lineTo(0,2);ctx.lineTo(-4,5);ctx.closePath();ctx.fill();ctx.restore();
  c.onclick=e=>{
    const r=c.getBoundingClientRect(),lat=maxRect[2]-(e.clientY-r.top)/r.height*(maxRect[2]-maxRect[0]),lon=maxRect[1]+(e.clientX-r.left)/r.width*(maxRect[3]-maxRect[1]);
    if(orbit){prioritize({lat,lon});focus(worldPos({lat,lon}),2400);}
  };
}
let measureLine;
function measurementPoints(){return measured.map(p=>worldPoint(p.x,p.z));}
function toggleMeasure(enabled){
  if(!renderer)return;
  if(enabled&&scenarioActive)cancelScenario();
  measure=enabled;stage.place=null;positionTween=null;measured=[];
  $('measure').setAttribute('aria-pressed',String(measure));viewport.classList.toggle('measuring',measure);
  put('measure-start',measure?'Finish':'Start');updateMeasure();
}
function updateMeasure(){
  if(measureLine){scene.remove(measureLine);measureLine.geometry.dispose();measureLine.material.dispose();measureLine=null;}
  lastMove=clock();
  if(!renderer)return;
  const polygon=$('measure-kind').value==='area',lng=measurementPoints();
  const path=measurePath(lng),area=polygon?measurePolygon(lng):null;
  $('measure-undo').disabled=!measured.length;
  $('measure-export').disabled=polygon?!(area?.areaM2>0):measured.length<2;
  if(!measured.length){if(measure)selectionPanel('Measure map','Click the map or focus it and press Enter to add a point at the screen centre. Up to 48. Straight-line geometry, not routing.');return;}
  const points=measured.map(p=>p.clone().setY(4));if(polygon&&points.length>2)points.push(points[0]);
  measureLine=new T.Line(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color:0xffc466,depthTest:false}));measureLine.renderOrder=4;scene.add(measureLine);
  const fmt=m=>m>=1000?(m/1000).toFixed(3)+' km':m.toFixed(1)+' m';
  const rows=[['Points',String(lng.length)],['Last coordinate',lng.at(-1).lat.toFixed(6)+', '+lng.at(-1).lon.toFixed(6)]];
  if(lng.length>=2){
    rows.push(['Path distance',fmt(path.totalM)]);
    if(Number.isFinite(path.bearingDeg))rows.push(['Last-segment bearing',path.bearingDeg.toFixed(1)+'°']);
    const a=elevationAt(lng[0]),b=elevationAt(lng.at(-1));
    if(a!=null&&b!=null)rows.push(['Surface difference',(b-a).toFixed(0)+' m (Copernicus DSM)']);
  }
  if(polygon&&lng.length>=3){
    rows.push(['Polygon area',area?.areaM2!=null?Math.round(area.areaM2).toLocaleString()+' m² (approx.)':'Invalid polygon: check for crossing segments']);
    if(area?.areaM2!=null)rows.push(['Perimeter',fmt(area.perimeterM)]);
  }
  selectionPanel('Measure map','Straight-line geometry. Surface samples include buildings and vegetation.',rows);
}
function exportMeasurement(){
  const data=measurementGeoJSON(measurementPoints(),{polygon:$('measure-kind').value==='area'});
  if(!data)return;
  saveGeoJSON(data,'namooru-RCB-measurement.geojson');
}
function saveGeoJSON(data,filename){
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/geo+json'}));
  const link=document.createElement('a');link.href=url;link.download=filename;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
}
function cancelScenario(){
  scenarioActive=false;scenarioDraft=[];
  viewport.classList.toggle('measuring',measure);
  drawScenario();
}
function setupScenario(){
  scenarioMesh=new T.Group();scene.add(scenarioMesh);
  const badge=textEl('span','HYPOTHETICAL OVERLAY','twin-scenario-badge');
  badge.id='scenario-badge';badge.hidden=true;viewport.append(badge);
  on('scenario-draw','click',()=>{
    if(scenarioActive){cancelScenario();return;}
    if(measure)toggleMeasure(false);
    $('scenario-visible').checked=true;scenarioActive=true;
    viewport.classList.add('measuring');drawScenario();
  });
  on('scenario-kind','change',()=>{scenarioDraft=[];drawScenario();});
  on('scenario-add','click',()=>{
    const kind=$('scenario-kind').value;
    if(!sketches.add(kind,scenarioDraft)){put('scenario-status','Cannot add the geometry, or this scenario already has 30 concepts.');return;}
    cancelScenario();
  });
  on('scenario-back','click',()=>{scenarioDraft.pop();drawScenario();});
  on('scenario-undo','click',()=>{sketches.undo();drawScenario();});
  on('scenario-redo','click',()=>{sketches.redo();drawScenario();});
  on('scenario-reset','click',()=>{sketches.reset();cancelScenario();});
  on('scenario-visible','change',()=>{if(!$('scenario-visible').checked&&scenarioActive)cancelScenario();else drawScenario();});
  on('scenario-export','click',()=>saveGeoJSON(sketches.export(),'namooru-RCB-hypothetical.geojson'));
  on('scenario-import','change',async e=>{
    const f=e.target.files?.[0];if(!f)return;e.target.value='';
    try{
      if(f.size>240000)throw new Error('Use an exported GeoJSON under 240 KB.');
      sketches.replace(JSON.parse(await f.text()));$('scenario-visible').checked=true;cancelScenario();
    }catch(e){put('scenario-status',e instanceof SyntaxError?'This file is not valid GeoJSON.':e.message);}
  });
}
function drawScenario(){
  if(!scenarioMesh)return;
  lastMove=clock();
  for(const obj of [...scenarioMesh.children]){
    scenarioMesh.remove(obj);obj.geometry.dispose();obj.material.dispose();
  }
  const kind=$('scenario-kind').value,visible=$('scenario-visible').checked;
  const all=[...sketches.features.map(f=>({...f,draft:false})),
    ...(scenarioDraft.length?[{kind,points:scenarioDraft,draft:true}]:[])];
  for(const feature of all){
    const coords=feature.points.map(p=>worldPos(p).setY(6));
    const color=feature.draft?0xffd5fb:0xf28bff;
    if(feature.kind==='station'||coords.length===1){
      const m=new T.Mesh(new T.RingGeometry(6,10,24).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color,side:T.DoubleSide,depthTest:false,depthWrite:false}));
      m.position.copy(coords[0]);m.renderOrder=13;scenarioMesh.add(m);continue;
    }
    const polygon=feature.kind==='park'&&validateSketch('park',feature.points);
    if(polygon&&!feature.draft){
      const xy=coords.map(p=>new T.Vector2(p.x,p.z));
      const positions=T.ShapeUtils.triangulateShape(xy,[]).flatMap(tri=>tri.flatMap(i=>[coords[i].x,6,coords[i].z]));
      const fill=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(positions,3));
      const polygonMesh=new T.Mesh(fill,new T.MeshBasicMaterial({color,transparent:true,opacity:.17,side:T.DoubleSide,depthTest:false,depthWrite:false}));
      polygonMesh.renderOrder=12;scenarioMesh.add(polygonMesh);
    }
    if(polygon)coords.push(coords[0]);
    const line=new T.Line(new T.BufferGeometry().setFromPoints(coords),
      new T.LineDashedMaterial({color,dashSize:10,gapSize:4,depthTest:false,depthWrite:false}));
    line.computeLineDistances();line.renderOrder=13;scenarioMesh.add(line);
  }
  scenarioMesh.visible=visible; $('scenario-badge').hidden=!visible||!all.length;
  const count=sketches.features.length;
  put('scenario-draw',scenarioActive?'Cancel drawing':'Draw');
  put('scenario-status',scenarioActive?'Click the map to sketch · '+scenarioDraft.length+' point(s).':
    count?count+' hypothetical concept(s) · '+(visible?'overlay visible':'source map only'):'No concepts drawn.');
  $('scenario-add').disabled=!scenarioActive||!validateSketch(kind,scenarioDraft);
  $('scenario-back').disabled=!scenarioDraft.length;
  $('scenario-undo').disabled=!sketches.undoable;$('scenario-redo').disabled=!sketches.redoable;
  $('scenario-reset').disabled=!count;$('scenario-export').disabled=!count;
}
function renderDiscover(){
  if(!discoverQuery||accessExpired)return;
  const list=$('discover-list'),{center,options}=discoverQuery;
  const result=discoverSnapshot(atlas.places,center,options,placeIndexPhase);
  put('discover-status',result.status);$('discover-status').hidden=false;
  if(!result.retry&&document.activeElement===$('discover-retry'))$('discover-run').focus({preventScroll:true});
  $('discover-retry').hidden=!result.retry;
  const activeId=list.contains(document.activeElement)?document.activeElement.dataset.placeId:null;
  list.replaceChildren();
  if(result.empty)list.append(textEl('li',result.empty));
  for(const p of result.items){
    const item=document.createElement('li'),button=textEl('button',p.name+' · '+Math.round(p.distanceM)+' m');
    button.type='button';button.dataset.placeId=p.id;button.onclick=()=>locate(p);item.append(button);list.append(item);
  }
  if(activeId)([...list.querySelectorAll('button')].find(b=>b.dataset.placeId===activeId)??$('discover-run')).focus({preventScroll:true});
}
function placeIndexPhaseChanged(phase){
  placeIndexPhase=phase;document.body.dataset.placeIndex=phase;renderDiscover();
}
function discover(){
  if(accessExpired||!atlas)return;
  // Keep the query that the user actually submitted, rather than rerunning
  // it at a moving camera centre when a slow background request completes.
  const center=orbit?worldPoint(orbit.target.x,orbit.target.z):stage.place??location0;
  discoverQuery={center:{lat:center.lat,lon:center.lon},options:{
    radiusM:Number($('discover-radius').value),category:$('discover-category').value||undefined,limit:8
  }};
  if(!placeIndexReady)void loadFullIndex();
  renderDiscover();
}
function matches(){
  const key=($('search')?.value??'').trim().toLowerCase();
  if(!key || !atlas){$('results')?.setAttribute('hidden','');return;}
  const list=$('results');list.replaceChildren();
  const coords=parseCoordinates(key);
  if(coords){
    const covered=inside(coords,[12.73,77.36,13.25,77.89]);
    const row=document.createElement('li');
    if(covered){const b=textEl('button','Go to '+coords.lat.toFixed(5)+', '+coords.lon.toFixed(5));b.type='button';
      b.onclick=()=>{locate({...coords,name:'Custom location',category:'Coordinates'});list.hidden=true;viewport.focus();};row.append(b);
    }else row.textContent='Coordinates are outside this Bengaluru atlas.';
    list.append(row);list.hidden=false;return;
  }
  const rank=({name,kn,p})=>name===key||kn===key?0:name.startsWith(key)?1:p.featured?2:3;
  for(const {p} of searchIndex.filter(({name,kn,category})=>name.includes(key)||kn.includes(key)||category.includes(key)).sort((a,b)=>rank(a)-rank(b)).slice(0,8)){
    const row=document.createElement('li'), b=textEl('button',p.name+(p.kn?' · '+p.kn:''));b.type='button';
    b.onclick=()=>{clearTimeout(peekTimer);locate(p);list.setAttribute('hidden','');$('search').value=p.name;viewport.focus();};
    b.onpointerenter=()=>peekPlace(p);
    b.onpointerleave=()=>clearTimeout(peekTimer);
    row.append(b);list.append(row);
  }
  if(!list.children.length)list.append(textEl('li',placeIndexReady?'No matches in this snapshot.':'Loading the full place index…'));
  if(!placeIndexReady)void loadFullIndex();
  list.removeAttribute('hidden');
}
function loadSearch(){
  const locations=atlas.places.filter(p=>p.featured && p.category!=='metro');
  for(const p of locations){
    const o=textEl('option',p.name+(p.kn?' · '+p.kn:'')); o.value=p.id;$('place')?.append(o);
  }
  on('search','focus',()=>void loadFullIndex());
  on('search','input',matches);
  on('search','keydown',e=>{
    const results=$('results');
    if(e.key==='ArrowDown'){const first=results?.querySelector('button');if(first){e.preventDefault();first.focus();}}
    if(e.key==='Enter'&&!results?.hidden){const first=results?.querySelector('button');if(first){e.preventDefault();first.click();}}
    if(e.key==='Escape')results?.setAttribute('hidden','');
  });
  on('results','keydown',e=>{
    const btns=[...$('results').querySelectorAll('button')],i=btns.indexOf(e.target);
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();(btns[i+(e.key==='ArrowDown'?1:-1)]??$('search')).focus();}
    if(e.key==='Escape'){$('results').hidden=true;$('search').focus();}
  });
  on('place','change',e=>{const p=atlas.places.find(p=>p.id===e.target.value);if(p)locate(p);});
  const tours=[
    ['Garden City','cubbon|lalbagh|ulsoor|bellandur','green'],
    ['Technology Corridor','manyata|whitefield|electronic|silk board','intel'],
    ['On the Metro Map','majestic|mg road|indiranagar|kr puram','metro'],
    ['Historic Bengaluru','vidhana|palace|museum|lalbagh','real'],
    ['Bengaluru After Dark','cubbon|ub city|koramangala|whitefield','neon'],
  ].map(([name,key,mode])=>({name,m:mode,cues:locations.filter(p=>new RegExp(key,'i').test(p.name)).slice(0,6)})).filter(x=>x.cues.length>1);
  for(const [i,tour] of tours.entries()){const o=textEl('option',tour.name);o.value=i;$('tour')?.append(o);}
  on('tour-toggle','click',()=>{
    if(!orbit)return;
    if(touring){touring=null;put('tour-toggle','Start tour');return;}
    const index=Number($('tour').value||0), tour=tours[index];if(!tour)return;
    setMode(tour.m);touring={tour,index:0,at:clock()+5};locate(tour.cues[0]);put('tour-toggle','Stop tour');
  });
  if(atlas.places.length)map2d();
  for(const id of ['tour','tour-toggle'])if($(id))$(id).disabled=!tours.length;
}
function updateLabels(){
  if(!orbit || !atlas)return;
  const w=surfaceWidth,h=surfaceHeight,candidates=[],displayCamera=navigation.renderCamera();
  const labelRange=Math.min(11000,camera.position.distanceTo(orbit.target)*1.8);
  for(const {p,pos} of labelsIndex){
    if(p.category==='metro' && mode!=='metro')continue;
    const dist=orbit.target.distanceTo(pos);
    if(dist>labelRange)continue;
    const projected=pos.clone().project(displayCamera);
    const x=(projected.x+1)*w/2,y=(1-projected.y)*h/2;
    if(projected.z>1||x<w*(w>760?.23:.16)||x>w*(w>760?.73:.84)||y<68||y>h-65)continue;
    candidates.push({p,x,y,dist});
  }
  const active=new Set(),taken=[];
  for(const {p,x,y} of candidates.sort((a,b)=>a.dist-b.dist)){
    if(taken.length>=6||taken.some(a=>Math.abs(a.x-x)<126&&Math.abs(a.y-y)<40)) continue;
    taken.push({x,y});active.add(p.id);
    let btn=labelMap.get(p.id);
    if(!btn){btn=textEl('button',p.name,'map-pin');btn.type='button';btn.tabIndex=-1;btn.onclick=()=>locate(p);labels.append(btn);labelMap.set(p.id,btn);}
    btn.hidden=false;btn.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%)';
  }
  for(const [id,btn] of labelMap)if(!active.has(id))btn.hidden=true;
}
function getShare(){
  const url=new URL(location.pathname,location.origin),here=orbit?worldPoint(orbit.target.x,orbit.target.z):location0;
  url.searchParams.set('view','explore');
  if(cutawayInput?.checked)url.searchParams.set('cutaway','1');
  url.searchParams.set('lat',here.lat.toFixed(6));url.searchParams.set('lon',here.lon.toFixed(6));
  url.searchParams.set('mode',mode);url.searchParams.set('hour',when);
  if(orbit){
    url.searchParams.set('az',orbit.getAzimuthalAngle().toFixed(4));
    url.searchParams.set('polar',orbit.getPolarAngle().toFixed(4));
    url.searchParams.set('distance',camera.position.distanceTo(orbit.target).toFixed(1));
  }
  return (navigation?encodeTwinView(url,{...navigation.capture(),layers:layers()}):url).href;
}
function postcard(){
  if(!renderer||contextLost||renderer.getContext().isContextLost()){
    imageExport.unavailable('Image export unavailable while the graphical view is offline.');return;
  }
  void imageExport.save(()=>createAttributedAtlasPng({
    render:()=>{
      renderer.render(scene,signal?.active?camera:navigation.renderCamera());
      if(contextLost||renderer.getContext().isContextLost())throw Error('Graphics context lost');
    },
    source:renderer.domElement,scenarioMesh,mode,signal:signal?.active,
    location:worldPoint(orbit.target.x,orbit.target.z),
    elevation:surface&&['natural','blueprint'].includes(mode)?surface:null,
    createCanvas:()=>document.createElement('canvas')
  }),blob=>{
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    try{
      link.href=url;link.download='namooru-RCB-postcard.png';document.body.append(link);link.click();
    }finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),6000);}
  });
}

function showStats(now){
  const values=[...cache.values()];
  const sum=k=>values.reduce((a,b)=>a+(b.counts[k]??0),0);
  const fmt=x=>x.toLocaleString();
  put('stat-buildings',fmt(sum('buildings')));put('stat-roads',fmt(sum('roads')));
  const hasOverview=values.some(t=>t.tile.overview);
  put('stat-tiles',fmt(values.length));put('stat-metro',fmt(stationsIndex.filter(p=>p.tile?cache.has(p.tile):hasOverview).length));
  put('stat-draws',fmt(renderer.info.render.calls));put('stat-triangles',fmt(renderer.info.render.triangles));
  const fps=Math.round(frames/Math.max(.01,now-lastStats));
  put('stat-fps',fps||'–');
  // Adapt only when frames were actually requested. A static map deliberately draws
  // zero frames when idle; that is not a signal to lower its visual quality.
  if(documentIsExploring()&&$('quality')?.value==='auto'&&frames>0&&workFrameMs>0){
    const cost=Math.max(workFrameMs,drawInterval);
    slowIntervals=cost>35?slowIntervals+1:0;
    fastIntervals=cost<21?fastIntervals+1:0;
    if(slowIntervals>=2&&autoScale>.57){
      autoScale=Math.max(.57,autoScale-.13);slowIntervals=0;quality(quickRender);
    }else if(fastIntervals>=4&&autoScale<1&&!quickRender){
      autoScale=Math.min(1,autoScale+.08);fastIntervals=0;quality();
    }
  }
  lastStats=now;frames=0;
  document.body.dataset.tileCount=values.length;document.body.dataset.cacheHits=tileHits;
  document.body.dataset.renderTriangles=renderer.info.render.triangles;
  document.body.dataset.renderDraws=renderer.info.render.calls;document.body.dataset.fps=fps;
  if(firstFrame)document.body.dataset.firstFrame=Math.round(firstFrame*1000);
}
function streetBlocked(x,z,y){
  const key=Math.floor(x/64)+':'+Math.floor(z/64);
  for(const t of cache.values())for(const i of t.blocks.get(key)??[]){
    const f=t.features[i];
    const [a,b,c,d]=f.bounds;
    if(x>a+.25&&x<c-.25&&z>b+.25&&z<d-.25&&y<f.height&&y>=(f.minHeight??0))return true;
  }
  return false;
}
function guardCamera(p){
 const v=p.clone();
 if(v.y>380)return v;
 const key=Math.floor(v.x/64)+':'+Math.floor(v.z/64);
 for(const t of cache.values())for(const i of t.blocks.get(key)??[]){
    const f=t.features[i];
  const [x,z,X,Z]=f.bounds;
  if(v.x>x+.2&&v.x<X-.2&&v.z>z+.2&&v.z<Z-.2&&v.y<f.height+4)v.y=f.height+4;
 }
 return v;
}
function retryGeometry(){
  if(accessExpired)return false;
  if(!build.unavailable())return true;
  if(!build.restart()){
    status((cache.size?'Existing map remains usable. ':'')+'Map geometry worker unavailable. Reload the atlas to retry.');
    $('retry').hidden=false;
    return false;
  }
  // The failed generation may have left errors for multiple concurrent tiles.
  tileErrors.clear();
  $('retry').hidden=true;
  return true;
}
function signalRequest(ids){
 if(accessExpired)return;
 const allowed=new Set(ids);allowed.add(central.id);
 for(const [id,job] of busy)if(!allowed.has(id)){job.abort.abort();busy.delete(id);}
 if(cache.size>5)for(const [id,t] of cache)if(!allowed.has(id))removeTile(id,t);
 for(const id of ids){
  const tile=atlas.tiles.find(t=>t.id===id);
  if(!tile||cache.has(id)||busy.has(id))continue;
  void load(tile,'high');if(busy.size>=2)break;
 }
}
function frame(){
  if(accessExpired||contextLost||renderFailed||document.hidden)return;
  const now=clock();if(now-last<.012)return;last=now;
  const cin=signal?.active?signal.tick(now):null;
  if(cin?.waiting||cin?.exportWaiting){
    if(cin.failed||cin.exportFailed)imageExport.unavailable('Frame export unavailable. Retry the mapped sector.');
    else imageExport.loading('Waiting for the selected film sector to render…');
    // Keep the composited last good frame untouched. In-flight tile loads
    // can update scene resources, but no new visual frame is presented yet.
    return;
  }
  if(positionTween&&!cin){
    const q=T.MathUtils.clamp((now-positionTween.start)/positionTween.time,0,1),t=q*q*(3-2*q);
    orbit.target.lerpVectors(positionTween.from,positionTween.to,t);
    camera.position.lerpVectors(positionTween.cameraFrom,positionTween.cameraTo,t);
    if(q>=1)positionTween=null;
  }
  if(touring && !cin && now>=touring.at){
    const p=touring.tour.cues[++touring.index];
    if(p){locate(p);touring.at=now+5;}
    else{touring=null;put('tour-toggle','Start tour');}
  }
  if(!cin){navigation.tick(now);orbit.update();}
  const exploring=documentIsExploring();
  const cinema=!exploring;
  const cameraMoving=exploring&&(!!positionTween||now-lastCameraMove<.23);
  const quick=exploring&&(cameraMoving||(quickRender&&now-lastCameraMove<.55))&&$('quality')?.value==='auto'&&!softwareGpu;
  if(quick!==quickRender){quickRender=quick;quality(quick);}
  const interval=quick? .12:.24;
  if(exploring&&now-lastSeek>interval){
    const at=worldPoint(orbit.target.x,orbit.target.z);seek(at);map2d();lastSeek=now;
    if(!stage.place){
      put('location-coordinates',at.lat.toFixed(4)+'° N  /  '+at.lon.toFixed(4)+'° E');
      put('location-title',atlas.tiles.find(t=>!t.overview&&inside(at,t.bbox))?.label??'Bengaluru overview');
    }
    const heading=(360-Math.round(orbit.getAzimuthalAngle()*180/Math.PI)+360)%360;
    put('compass-heading',heading+'°');
  }
  shared.uTime.value=cin?signal.time:now;
  shared.uCenter.value.set(orbit.target.x,orbit.target.z);
  shared.uPulse.value=cin?.s?.key==='build'&&!reduced?Math.max(-1,(signal.time-10)*265):pulseStarted<0||now-pulseStarted>5?-1:(now-pulseStarted)*660;
  shared.uReveal.value=introStarted<0?1:Math.min(1,Math.max(.01,(now-introStarted)/3.3));
  const effect=shared.uPulse.value>=0||shared.uReveal.value<1;
  const ambient=exploring&&!reduced&&!quick&&['neon','hologram','metro','roads'].includes(mode);
  const ambientHz=$('quality')?.value==='battery'?12:autoScale<.80?20:26;
  const animated=exploring&&!reduced&&(effect||ambient);
  if(cin||cache.size)adjustDetail(quick||softwareGpu&&cameraMoving,cinema);
  const showModel=shared.uSignal.value>0&&cache.has('central')&&shared.uSignalPhase.value>.74;
  landmark?.update({time:cin?signal.time:now,enabled:showModel,reveal:shared.uSignalPhase.value,scan:cin?.s?.key==='heritage'?.60:0,clean:shared.uSignal.value>1,cameraDistance:camera.position.distanceTo(heroPos)});
  glasshouse?.update({enabled:shared.uSignal.value>0&&cache.has('lalbagh'),reveal:shared.uSignalPhase.value,cameraDistance:camera.position.distanceTo(glassPos)});
  if(cin?.s&&cin.refresh)activity?.update(cin.s.key,signal.time,{mobile});
  if(!cin&&activity)activity.group.visible=false;
  if(shared.uSignal.value>0){for(const [id,data] of effects)if(data.samples&&cache.has(id))canopy?.ingest(id,data);}
  canopy?.update({enabled:shared.uSignal.value>0&&shared.uSignalPhase.value>.84&&cin?.s?.key!=='network',cameraDistance:camera.position.distanceTo(orbit.target),quality:$('quality')?.value||'auto'});
  metroSignal?.update(cin?.s?.key==='network',reduced?0:(signal?.time??0));
  if(cin?.s?.key==='network')put('signal-data',metroSignal?.counts.segmentCount.toLocaleString()+' metro alignment segments');
  else if(cin?.refresh)put('signal-data',renderer.info.render.triangles.toLocaleString()+' rendered triangles');

  const battery=$('quality')?.value==='battery';
  const draw=cache.size&&(!battery||cin||now-renderedAt>=1/24)&&
    (cin?.refresh||(animated&&now-renderedAt>=1/ambientHz)||lastMove>renderedAt||positionTween||!firstFrame||!imageExport.hasFrame&&!cin?.waiting&&!cin?.exportWaiting);
  if(draw){
    const from=clock();
    try{
      renderer.render(scene,cin?camera:navigation.renderCamera());
      if(contextLost||renderer.getContext().isContextLost()){imageExport.unavailable('Graphics context lost. Image export is unavailable.');return;}
    }catch{renderFailed=true;showFallback('The graphical view could not render. Reload the atlas to retry.');return;}
    if(!cin?.waiting&&!cin?.exportWaiting)imageExport.rendered();
    frames++;renderedAt=clock();
    const work=(renderedAt-from)*1000,span=(renderedAt-lastDrawAt)*1000;
    workFrameMs=workFrameMs*.72+work*.28;
    drawInterval=span<250?drawInterval*.75+span*.25:work;
    lastDrawAt=renderedAt;
    if(!firstFrame){
      firstFrame=renderedAt;
      if($('signal-watch'))$('signal-watch').disabled=false;
      put('signal-ready-note',reduced?'Reduced motion is on. Select chapters at your own pace.':'Rendered live · no video playback · map data by OpenStreetMap contributors');
      if(resumeFilmPending){resumeFilmPending=false;signal.enter(false);signal.seek(resumeFilmTime);}
      setTimeout(()=>void loadFullIndex(),380);
    }
  }
  if(exploring&&(labelsDirty||cameraMoving)&&now-lastLabels>(cameraMoving?.115:.05)){
    lastLabels=now;labelsDirty=false;updateLabels();
  }
  if(now-lastStats>=.95)showStats(now);
}
function refreshCameraControls(){
  const id=navigation.mode;
  $('camera-mode').value=id;document.body.dataset.camera=id;
  $('twin-motion').hidden=!['street','drone'].includes(id);
  $('altitude-control').hidden=id!=='drone';
  if(id==='drone')$('camera-altitude').value=Math.round(camera.position.y);
  document.querySelectorAll('[data-move="up"],[data-move="down"]').forEach(b=>{b.hidden=id==='street';});
  $('tilt').disabled=id!=='orbit';
  const help={
    orbit:'Drag to orbit, right-drag or use arrow keys to pan, scroll or +/− to zoom.',
    map:'Orthographic and north-up. Drag or use arrow keys to pan, scroll, pinch or +/− to zoom.',
    drone:'Drag to look. Focus the map and use WASD or arrow keys to fly, Q/E to lower or raise altitude.',
    street:'Rendered street level, not photographs or routing. Drag to look; focus the map and use WASD or arrow keys to move. Obstacles are approximate.'
  }[id];
  put('camera-help',help);viewport.setAttribute('aria-label','Interactive '+({orbit:'orbit',map:'north-up',street:'street',drone:'drone'}[id])+' map');
  viewport.setAttribute('aria-describedby','camera-help');
}
function setCameraMode(id){
  if(!navigation)return;
  positionTween=null;
  if(navigation.mode!==id)navigation.setMode(id);
  refreshCameraControls();lastMove=clock();
}
function setupConditions(){
  const feed=createWeatherFeed(), output=$('weather-result');
  const source=textEl('a',WEATHER_ATTRIBUTION.source);source.href=WEATHER_ATTRIBUTION.sourceUrl;source.rel='noopener noreferrer';
  const license=textEl('a',WEATHER_ATTRIBUTION.license);license.href=WEATHER_ATTRIBUTION.licenseUrl;
  function showWeather(value){
    if(value.status==='not requested')return;
    if(value.status==='loading'){output.textContent='Requesting an attributed model estimate…';return;}
    const d=value.data;
    output.replaceChildren(textEl('p',d?
      d.condition+' · '+d.temperature.toFixed(1)+' °C · '+d.windSpeed.toFixed(1)+' km/h wind · '+d.precipitation.toFixed(1)+' mm precipitation':
      'Weather unavailable. The atlas and film work without it.'));
    if(d)output.append(textEl('p','Central Bengaluru model · '+formatLocalTime(d.modelTime,true)+' · '+value.ageMinutes+' min old · '+(value.fresh?'fresh':value.status==='available'?'stale':value.status)));
    output.append('Source: ',source,' · ',license,' · forecast model, not a live sensor.');
    put('weather-fetch',d?'Refresh conditions':'Retry conditions');
  }
  const update=()=>{
    const now=new Date();put('city-clock','Local clock · '+formatLocalTime(now,true));
    if(shared.uSunOn)shared.uSunOn.value=$('sun-sync').checked?1:0;
    if($('sun-sync').checked){
      const sun=solarPosition(now);
      setHour(localSunHour(now),Math.max(.02,Math.min(1,(sun.elevation+6)/35)));
      if(shared.uSunDir)shared.uSunDir.value.set(...sun.direction);
    }
    lastMove=clock();showWeather(feed.describe());
  };
  update();setInterval(update,30000);on('sun-sync','change',update);
  on('weather-fetch','click',async()=>{
    $('weather-fetch').disabled=true;
    const request=feed.refresh();showWeather(feed.describe());
    try{showWeather(await request);}finally{$('weather-fetch').disabled=false;}
  });
}
const fallbackAtlas={snapshot:'Dec 18, 2026',tiles:[{id:'central',label:'Central Bengaluru',url:'bengaluru-osm.json',bbox:[12.960,77.582,12.984,77.608]}],places:[]};
function setPlaceIndex(places){
  atlas.places=places;
  const glass=places.find(p=>p.id==='node-'+GLASSHOUSE.node);
  if(glass){glass.name=GLASSHOUSE.name;glass.featured=true;}
  stationsIndex=places.filter(p=>p.category==='metro');
  labelsIndex=places.filter(p=>p.featured||p.category==='metro').map(p=>({p,pos:worldPos(p).setY(32)}));
  searchIndex=places.map(p=>({p,name:p.name.toLowerCase(),kn:p.kn?.toLowerCase()??'',category:p.category?.toLowerCase()??''}));
  labelsDirty=true;previousMapKey='';
}
async function fetchIndex(file){
  const response=await fetch(file,{signal:AbortSignal.any([accessController.signal,AbortSignal.timeout(8000)])});
  checkAtlasAccess(response);
  if(!response.ok)throw new Error('Manifest unavailable');
  const a=await response.json();
  if(!a.tiles?.length||!Array.isArray(a.places)||!a.places.every(p=>p&&typeof p.name==='string'&&
    Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lon)&&Math.abs(p.lon)<=180&&
    (p.kn==null||typeof p.kn==='string')&&(p.category==null||typeof p.category==='string')))throw new Error('Invalid manifest');
  return a;
}
function loadFullIndex(){
  if(accessExpired||placeIndexReady)return Promise.resolve();
  if(fullIndex)return fullIndex;
  placeIndexPhaseChanged('loading');
  fullIndex=fetchIndex('./atlas-data.json').then(a=>{
    if(accessExpired)return;
    if(atlas.version&&a.version!==atlas.version)throw new Error('Inconsistent atlas revision');
    setPlaceIndex(a.places);placeIndexReady=true;
    placeIndexPhaseChanged('full');
    if($('search')?.value&&$('search')===document.activeElement)matches();
    map2d();lastMove=clock();
  }).catch(error=>{
    if(expireAtlas(error)||accessExpired||placeIndexReady)return;
    placeIndexPhaseChanged('unavailable');
    if(!$('results').hidden&&!$('results').querySelector('button'))
      $('results').replaceChildren(textEl('li','The full place index is unavailable. Curated places and coordinates still work.'));
  }).finally(()=>{fullIndex=null;});
  return fullIndex;
}
async function start(){
  try{atlas=await fetchIndex('./atlas-layout.json');}
  catch(error){
    if(expireAtlas(error))return;
    try{atlas=await fetchIndex('./atlas-data.json');placeIndexReady=true;}
    catch(error){if(expireAtlas(error))return;atlas={...fallbackAtlas};}
  }
  if(accessExpired)return;
  detailTiles=atlas.tiles.filter(t=>!t.overview);
  overviewTiles=atlas.tiles.filter(t=>t.overview);
  setPlaceIndex(atlas.places);
  if(placeIndexReady)placeIndexPhaseChanged('full');
  central=atlas.tiles.find(t=>t.id==='central')??atlas.tiles.find(t=>!t.overview)??atlas.tiles[0];
  put('snapshot-date',atlas.snapshot);
  loadSearch();createSectorPanel(atlas,{onAccessExpired:expireAtlas,accessSignal:accessController.signal});setupConditions();on('discover-run','click',discover);on('discover-retry','click',()=>void loadFullIndex());setMode(mode);setHour(when);
  $('minimap')?.addEventListener('keydown',e=>{ if(e.key==='Enter'||e.key===' '){e.preventDefault();$('place')?.focus();} });
  try{
    let preset='';try{preset=localStorage.getItem('bluru2077-quality')??'';}catch{}
    renderer=new T.WebGLRenderer({
      antialias:['high','ultra'].includes(preset),
      powerPreference:'high-performance'
    });
    const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
    softwareGpu=/swiftshader|llvmpipe|software|lavapipe/i.test(ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):'');
  }
  catch{showFallback('WebGL 2 is unavailable. Search mapped places and open them on OpenStreetMap.');void loadFullIndex();return;}
  const canvas=renderer.domElement;canvas.setAttribute('aria-label','Interactive 3D map of Bengaluru');viewport.prepend(canvas);
  scene=new T.Scene();scene.background=new T.Color();camera=new T.PerspectiveCamera(46,1,4,85000);
  orbit=new OrbitControls(camera,canvas);orbit.enableDamping=true;orbit.dampingFactor=.095;
  orbit.minDistance=80;orbit.maxDistance=42000;orbit.maxPolarAngle=Math.PI*.482;
  orbit.target.copy(worldPos(location0));orbit.target.y=sharedView.targetY;
  const isStreet=sharedView.view==='street';
  camera.position.copy(orbit.target).add(new T.Vector3().setFromSphericalCoords(
    num(q.get('distance'),2450,isStreet?5:sharedView.view==='drone'?16:80,42000),
    num(q.get('polar'),.99,.004,isStreet?2.68:Math.PI*.482),num(q.get('az'),.62,-Math.PI,Math.PI)));
  navigation=createTwinCamera({camera,orbit,viewport,mapCamera:new T.OrthographicCamera(-1,1,1,-1,.1,85000),
    invalidate:()=>{lastMove=clock();},
    allow:()=>!signal?.active&&!contextLost&&!positionTween&&document.body.dataset.signal==='explore',
    onMovement:()=>{stage.place=null;lastCameraMove=clock();}, reduced,
    canWalk:(from,to)=>streetBlocked(from.x,from.z,from.y)||!streetBlocked(to.x,to.z,to.y)
  });
  navigation.restore(sharedView);refreshCameraControls();
  $('camera-fov').value=sharedView.fov;$('camera-speed').value=sharedView.speed;setMode(mode);
  landmark=addVidhanaSoudha(scene);glasshouse=addGlassHouse(scene);activity=createCityActivity(scene);canopy=createParkCanopy(scene);metroSignal=createMetroSignal(scene);
  const ground=new T.Mesh(new T.PlaneGeometry(160000,160000).rotateX(-Math.PI/2),material('ground'));
  ground.position.y=-.5;ground.visible=!cutawayInput?.checked;scene.add(ground);setupScenario();
  cutawayInput?.addEventListener('change',()=>{ground.visible=Boolean(signal?.active)||!cutawayInput.checked;lastMove=clock();});
  signal=createCitySignal({camera,orbit,shared,request:signalRequest,ready:id=>cache.has(id)||(!atlas.tiles.some(t=>t.id===id)&&cache.has(central.id)),
    failed:id=>(build?.unavailable()||tileErrors.has(id))&&!cache.has(id),
    failureMessage:()=>build?.unavailable()?'Geometry worker unavailable. Retry tile or reload the atlas.':'Sector unavailable',
    retry:id=>{if(!retryGeometry())return;tileErrors.delete(id);signalRequest([id]);},
    invalidate:()=>{lastMove=clock();imageExport.loading('Waiting for the selected view to render…');},guard:guardCamera,canPlay:()=>!!firstFrame&&!contextLost,
    reset:()=>{setMode(mode);camera.position.y=Math.max(camera.position.y,65);orbit.target.y=0;},
    overlay:(enabled,quiet)=>{ground.visible=enabled||!cutawayInput?.checked;positionTween=null;touring=null;selected.key=null;shared.uSelected.value=-1;
      if(scenarioMesh)scenarioMesh.visible=!enabled&&$('scenario-visible').checked;
      if(enabled){if(scenarioActive)cancelScenario();if(scenarioMesh)scenarioMesh.visible=false;navigation.stop();if(navigation.mode!=='orbit')setCameraMode('orbit');shared.uSignal.value=1; shared.uSignalGrain.value=quiet?0:.6;scene.background.setHex(0x040405); syncLayers();}
      else setMode(mode);
    },reduced});
  const resize=()=>{camera.aspect=Math.max(1,viewport.clientWidth)/Math.max(1,viewport.clientHeight);camera.updateProjectionMatrix();quality();lastMove=clock();};
  new ResizeObserver(resize).observe(viewport);resize();
  build=workerClient(ingestEffects,{protectedAtlas:!!embeddedExperience});
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();contextLost=true;navigation.stop();showFallback('Graphics context lost. The map will resume if your browser restores the context.');});
  canvas.addEventListener('webglcontextrestored',()=>{contextLost=false;renderFailed=false;imageExport.loading('Graphics restored. Waiting for a new rendered image…');if($('fallback'))$('fallback').hidden=true;delete document.body.dataset.fallback;status('Graphics restored.');lastMove=clock();});
  canvas.addEventListener('pointerdown',e=>{pointerDown=[e.clientX,e.clientY];dragDistance=0;});
  canvas.addEventListener('pointermove',e=>{if(pointerDown)dragDistance=Math.max(dragDistance,Math.hypot(e.clientX-pointerDown[0],e.clientY-pointerDown[1]));});
  canvas.addEventListener('pointerup',e=>{if(pointerDown&&dragDistance<5&&e.button===0&&!signal?.active)selectAt(e.clientX,e.clientY);pointerDown=null;});
  canvas.addEventListener('pointercancel',()=>{pointerDown=null;});
  orbit.addEventListener('start',()=>{positionTween=null;requestedTile=null;stage.place=null;touring=null;lastCameraMove=clock();put('tour-toggle','Start tour');});
  orbit.addEventListener('change',()=>{lastMove=clock();lastCameraMove=lastMove;labelsDirty=true;});
  viewport.addEventListener('keydown',e=>{
    if(e.target!==viewport||signal?.active||accessExpired||contextLost||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey)return;
    if((measure||scenarioActive)&&e.key==='Enter'){
      e.preventDefault();const r=viewport.getBoundingClientRect();
      selectAt(r.left+r.width/2,r.top+r.height/2);return;
    }
    const arrow=['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key);
    const zoom=['+','-','='].includes(e.key);
    // Focused Street/Drone arrows are exclusively owned by createTwinCamera.
    // If it declined an event (a flight tween, etc.), never pan around it.
    if(arrow&&['street','drone'].includes(navigation.mode)){e.preventDefault();return;}
    if(zoom&&navigation.mode==='street'){e.preventDefault();return;}
    if(arrow||zoom){
      e.preventDefault();const delta=camera.position.distanceTo(orbit.target)*.065;
      if(e.key==='+'||e.key==='='||e.key==='-')camera.position.lerp(orbit.target,e.key==='-'?-.17:.17);
      else{
        const x=e.key==='ArrowLeft'?-delta:e.key==='ArrowRight'?delta:0,z=e.key==='ArrowUp'?-delta:e.key==='ArrowDown'?delta:0;
        camera.position.add(new T.Vector3(x,0,z));orbit.target.add(new T.Vector3(x,0,z));
      }
    }
  });
  on('reset','click',()=>{setCameraMode('orbit');gotoHome();});
  on('camera-mode','change',e=>{setCameraMode(e.target.value);viewport.focus({preventScroll:true});});
  on('camera-speed','input',e=>navigation.setSpeed(e.target.value));
  on('camera-fov','input',e=>navigation.setFov(e.target.value));
  on('camera-altitude','change',e=>navigation.setAltitude(e.target.value));
  for(const [direction,key] of Object.entries({forward:'KeyW',left:'KeyA',back:'KeyS',right:'KeyD',up:'KeyE',down:'KeyQ'}))
    navigation.bindPad(document.querySelector('[data-move="'+direction+'"]'),key);
  on('tilt','input',e=>focus(orbit.target,camera.position.distanceTo(orbit.target),orbit.getAzimuthalAngle(),Number(e.target.value)));
  try{const stored=localStorage.getItem('bluru2077-quality');if([...$('quality').options].some(x=>x.value===stored))$('quality').value=stored;}catch{}
  quality();
  on('quality','change',e=>{try{localStorage.setItem('bluru2077-quality',e.target.value);}catch{}quality();lastMove=clock();});
  on('confidence','change',e=>{
    if(shared.uConfidence)shared.uConfidence.value=e.target.checked?1:0;
    $('confidence-legend').hidden=!e.target.checked;lastMove=clock();
  });
  on('intro','click',()=>{
    if(reduced){status('Reduced motion is enabled. The static city view stays visible.');return;}
    if(introStarted>0&&clock()-introStarted<4){introStarted=-1;pulseStarted=-1;status('Intro skipped.');return;}
    introStarted=clock();pulseStarted=introStarted+.75;gotoHome();status('City Awakens · click again or press Escape to skip.');
  });
  on('pulse','click',()=>{if(reduced){status('Reduced motion is enabled.');return;}pulseStarted=clock();});
  on('measure','click',()=>toggleMeasure(!measure));
  on('measure-start','click',()=>{if(measure){measure=false;viewport.classList.remove('measuring');$('measure').setAttribute('aria-pressed','false');put('measure-start','Start');}else toggleMeasure(true);});
  on('measure-kind','change',updateMeasure);on('measure-undo','click',()=>{measured.pop();updateMeasure();});
  on('measure-export','click',exportMeasurement);
  on('retry','click',()=>{
    if(!retryGeometry())return;
    tileErrors.clear();$('retry').hidden=true;
    if(!cache.size)imageExport.loading('Retrying the first mapped sector…');
    if(!cache.size)void load(firstLoadTile??central,'high');
    else seek(worldPoint(orbit.target.x,orbit.target.z));
  });
  on('postcard','click',postcard);on('signal-frame','click',postcard);
  on('fullscreen','click',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{status('Fullscreen is unavailable in this browser.');}});
  renderer.setAnimationLoop(frame);
  firstLoadTile=documentIsExploring()?(nearestDetail(location0)||overviewTiles[0]||central):central;
  waitingFor=firstLoadTile.id;status('Loading '+firstLoadTile.label+'…');
  void load(firstLoadTile,'high');

}
on('mode','change',e=>setMode(e.target.value));
document.querySelectorAll('button[data-mode]').forEach(btn=>btn.addEventListener('click',()=>setMode(btn.dataset.mode)));
on('layers','change',syncLayers);on('xray','change',syncLayers);
on('sun','input',e=>{if($('sun-sync'))$('sun-sync').checked=false;if(shared.uSunOn)shared.uSunOn.value=0;setHour(e.target.value);});
on('share','click',async()=>{
  const url=getShare();
  try{await navigator.clipboard.writeText(url);status('Copied the current map view link.');}
  catch{selectionPanel('Share this map','Copy this URL to share the current view.',[['Link',url]]);}
});
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('search')?.focus();}
  if(e.key==='Escape'){if(scenarioActive)cancelScenario();touring=null;introStarted=-1;pulseStarted=-1;put('tour-toggle','Start tour');if($('results'))$('results').hidden=true;}
});
start().catch(error=>{if(expireAtlas(error)||accessExpired)return;showFallback('The atlas could not initialize. Reload to retry.');console.error(error);});
