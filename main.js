import * as T from 'three';
import {OrbitControls} from './OrbitControls.js';
import {ORIGIN,project,inverse,distance,polygonArea,inside} from './geo.js';
import {getTile,workerClient} from './tile-store.js';
import {material,modes,palette,shared,palettes} from './shaders.js';
import {createCitySignal} from './signal.js';
import {createCityActivity} from './signal-activity.js';
import {createParkCanopy} from './park-canopy.js';
import {addGlassHouse,GLASSHOUSE} from './glasshouse-detail.js';
import {createMetroSignal} from './metro-signal.js';
import {addVidhanaSoudha,VIDHANA} from './landmark-detail.js';
const $=id=>document.getElementById(id), on=(id,type,fn)=>$(id)?.addEventListener(type,fn);
const put=(id,value)=>{if($(id))$(id).textContent=value;};
const status=s=>put('status',s);
const viewport=$('viewport');
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
shared.uMotion.value=reduced?0:1;
const q=new URLSearchParams(location.search);
const num=(v,d,min,max)=>v!=null && v!=='' && Number.isFinite(Number(v)) ? Math.max(min,Math.min(max,Number(v))):d;
document.body.dataset.signal=q.has('view')||q.has('mode')||q.has('lat')||q.has('lon')?'explore':'ready';
let mode=[...modes,'signal'].includes(q.get('mode'))?q.get('mode'):'neon';
let when=num(q.get('hour'),20,0,24);
const location0={lat:num(q.get('lat'),ORIGIN[0],12.73,13.25),lon:num(q.get('lon'),ORIGIN[1],77.36,77.89)};
const selected={key:null,index:-1};
const cache=new Map(), busy=new Map(), tileErrors=new Map();
let surface,atlas, central, renderer, orbit,camera,scene, build, signal,landmark,glasshouse,activity,canopy,metroSignal,positionTween,touring,introStarted=-1,pulseStarted=-1;
let autoScale=1,slowIntervals=0,renderedAt=0,last=0,lastSeek=-Infinity,lastStats=-Infinity,lastMove=0,frames=0,tileHits=0,firstFrame=null,previousMapKey='';
let measure=false, measured=[], dragDistance=0, pointerDown=null,contextLost=false;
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
  if(surface || getSurface.loading)return;
  getSurface.loading=true;
  try {
    const response=await fetch('./surface.json',{signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw new Error('Missing elevation data');
    const x=await response.json();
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
  }catch {status('Elevation tiles are unavailable. Map geometry remains usable.');}
  finally{getSurface.loading=false;}
}
function reportPlace(p) {
  put('location-title',p.name);
  put('location-coordinates',p.lat.toFixed(4)+'° N  /  '+p.lon.toFixed(4)+'° E');
  const stations=atlas.places.filter(p=>p.category==='metro').map(s=>({s,d:distance(p,s)})).sort((a,b)=>a.d-b.d);
  const nearest=stations[0];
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
    focus(target,model===VIDHANA?285:model===GLASSHOUSE?155:p.tile&&p.tile!==central?.id?1550:1150,model===VIDHANA?.81:.4,model?31:undefined);
    if (p.tile) {const tile=atlas?.tiles.find(t=>t.id===p.tile);if(tile)void load(tile);}
  }
}
function syncLayers(){
  lastMove=clock();const enabled=layers(), cinema=['ready','active'].includes(document.body.dataset.signal), isolate=cinema?'all':$('xray')?.value??'all';
  for (const tile of cache.values()) for(const mesh of tile.group.children){
    const k=mesh.userData.layer;
    if(k==='edges')mesh.visible=shared.uSignal.value>0&&(cinema||enabled.has('buildings'))&&(isolate==='all'||isolate==='buildings');
    else if(k==='density')mesh.visible=!cinema&&mode==='density'&&isolate==='all';
    else mesh.visible=(cinema||enabled.has(k))&&(isolate==='all'||isolate===k);
    if(k==='buildings'){
      mesh.material.transparent=mode==='hologram'&&!cinema;
      mesh.material.depthWrite=mode!=='hologram'||cinema;
      mesh.material.needsUpdate=false;
    }
  }
  if($('layers'))$('layers').dataset.isolated=isolate;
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
function setHour(value){
  lastMove=clock();when=Number(value);
  shared.uDay.value=Math.max(.02,Math.sin((when-6)/12*Math.PI));
  if($('sun'))$('sun').value=when;
  const minutes=Math.round(when*60);
  put('sun-text',String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0'));
}
function quality() {
  if(!renderer)return;
  const chosen=$('quality')?.value||'auto';
  const touch=matchMedia('(pointer: coarse)').matches;
  const limit=({low:.75,medium:1,high:1.5,ultra:2.25})[chosen]??(touch?1:1.4);
  const ratio=Math.min(limit,devicePixelRatio||1)*(chosen==='auto'?autoScale:1);
  renderer.setPixelRatio(ratio);
  renderer.setSize(viewport.clientWidth,viewport.clientHeight,false);
}
function focus(target,d=1450,az=orbit.getAzimuthalAngle(),tilt=Number($('tilt')?.value??55)){
  const theta=(90-tilt)*Math.PI/180+.23;
  const delta=new T.Vector3().setFromSphericalCoords(d,theta,az);
  const end=target.clone().add(delta);
  positionTween={start:clock(),time:reduced?.001:1.12,from:orbit.target.clone(),to:target.clone(),cameraFrom:camera.position.clone(),cameraTo:end};
}
function gotoHome(){
  if(!orbit)return;
  touring=null;put('tour-toggle','Start tour');selected.key=null;shared.uSelected.value=-1;
  stage.place=null;focus(worldPos({lat:ORIGIN[0],lon:ORIGIN[1]}),2200,.62,48);
  put('location-title','Central Bengaluru');put('location-coordinates','12.9716° N  /  77.5946° E');
  selectionPanel('Explore the city','Select a building or search for a landmark.');
}
function removeTile(id,tile){
  scene.remove(tile.group);tile.group.traverse(obj=>{obj.geometry?.dispose();obj.material?.dispose();});
  cache.delete(id);canopy?.forget(id); if(selected.key===id){selected.key=null;shared.uSelected.value=-1;}
}
function meshFor(layer,buff,id){
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.BufferAttribute(buff.p,3));
  geom.setAttribute('details',new T.BufferAttribute(buff.a,4));geom.computeBoundingSphere();
  const mat=material(layer);
  const mesh=layer==='edges'?new T.LineSegments(geom,mat):new T.Mesh(geom,mat);mesh.userData={layer,id};
  mesh.onBeforeRender=()=>{
    mesh.material.uniforms.uActive.value=selected.key===id?1:0;
    mesh.material.uniformsNeedUpdate=true;
  };
  return mesh;
}
async function load(tile){
  if(!build||cache.has(tile.id)||busy.has(tile.id)||(tileErrors.get(tile.id)??0)>Date.now())return;
  const abort=new AbortController();busy.set(tile.id,abort);
  try{
    const {payload,cached}=await getTile(tile,atlas.version??atlas.snapshot,abort.signal);
    if(cached)tileHits++;
    const {geom,features,stations,counts}=await build(payload,abort.signal);
    if(abort.signal.aborted)return;
    const group=new T.Group();activity?.ingest(tile,payload);canopy?.ingest(tile.id,payload);metroSignal?.ingest(tile,payload,atlas.places);
    const hero=features.findIndex(f=>f.type==='relation'&&f.id===VIDHANA.osmId||f.type==='way'&&f.id===31226326);
    for(const [layer,buff] of Object.entries(geom))if(buff.p.length){
      const mesh=meshFor(layer,buff,tile.id);
      mesh.material.uniforms.uHideDetail.value=hero;
      if(tile.overview && ['roads','metro','green','water'].includes(layer))mesh.position.y=-.1;
      group.add(mesh);
    }
    if(!group.children.length)throw new Error('No usable features in tile');
    scene.add(group);tileErrors.delete(tile.id);lastMove=clock();
    cache.set(tile.id,{group,features,stations,counts,tile,blocks:blockIndex(features)});
    syncLayers();
    if(stage.place)reportPlace(stage.place);
    if($('retry'))$('retry').hidden=true;
    status(cache.size+' map '+(cache.size===1?'tile':'tiles')+' loaded · static OSM snapshot');
  }catch(error){
    if(abort.signal.aborted)return;
    tileErrors.set(tile.id,Date.now()+12000);
    status(cache.size?'A map tile is unavailable. Loaded coverage remains usable.':'Map data could not load. Retry to restore the map.');
    if($('retry'))$('retry').hidden=false;
    console.warn('Bengaluru atlas tile '+tile.id,error.message);
  }finally{busy.delete(tile.id);}
}
function tileDistance(tile,at){
  const [s,w,n,e]=tile.bbox;
  return distance(at,{lat:T.MathUtils.clamp(at.lat,s,n),lon:T.MathUtils.clamp(at.lon,w,e)});
}
function seek(at){
  if(!firstFrame && busy.has(central.id))return;
  const all=atlas.tiles.filter(t=>!t.overview);
  const max=matchMedia('(pointer: coarse)').matches?3:5;
  const range=camera.position.distanceTo(orbit.target)>5000?1300:160;
  const needed=all.filter(t=>tileDistance(t,at)<=range || t.id===central.id && !firstFrame).sort((a,b)=>tileDistance(a,at)-tileDistance(b,at)).slice(0,max);
  const want=new Set(needed.map(t=>t.id));
  atlas.tiles.filter(t=>t.overview).forEach(t=>want.add(t.id));
  if(stage.place?.tile && positionTween)want.add(stage.place.tile);
  for(const [id,abort] of busy)if(!want.has(id))abort.abort();
  const stale=[...cache.values()].filter(t=>!want.has(t.tile.id)).sort((a,b)=>tileDistance(b.tile,at)-tileDistance(a.tile,at));
  while(cache.size+busy.size>=max+2 && stale.length){const t=stale.shift();removeTile(t.tile.id,t);}
  for(const tile of atlas.tiles)if(tile.overview)void load(tile);
  if(busy.size<2)needed.filter(t=>!cache.has(t.id)&&!busy.has(t.id)).slice(0,1).forEach(t=>void load(t));
}
function selectAt(clientX,clientY){
  if(!renderer||!cache.size)return;
  const rect=renderer.domElement.getBoundingClientRect(),r=new T.Raycaster();
  r.setFromCamera(new T.Vector2((clientX-rect.left)/rect.width*2-1,1-(clientY-rect.top)/rect.height*2),camera);
  if(measure){
    const hit=r.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),0),new T.Vector3());
    if(!hit)return;
    if(measured.length===4)measured=[];
    measured.push(hit);
    updateMeasure();return;
  }
  const meshes=[...cache.values()].flatMap(t=>t.group.children.filter(o=>o.visible && !['density','edges'].includes(o.userData.layer)));
  const hit=r.intersectObjects(meshes,false)[0];if(!hit)return;
  const id=hit.object.userData.id;
  const index=hit.object.geometry.attributes.details.getX(hit.face.a);
  const f=cache.get(id).features[index];if(!f)return;
  stage.place=null;selected.key=id;selected.index=index;shared.uSelected.value=index;
  lastMove=clock();
  const title=f.tags.name??(layerNames[f.layer]+' #'+f.id);
  const rows=[['Coordinates',f.lat.toFixed(5)+', '+f.lon.toFixed(5)]];
  if(f.type==='relation'&&f.id===VIDHANA.osmId&&shared.uSignal.value>0)rows.push(['3D model',VIDHANA.label]);
  if(f.area>0)rows.push(['Footprint',Math.round(f.area).toLocaleString()+' m² (approx.)']);
  if(f.height)rows.push(['Height',f.height.toFixed(1)+' m'],['Height source',f.basis],['Floors',f.tags['building:levels']??'Not tagged']);
  if(f.tags.highway)rows.push(['Road class',f.tags.highway.replaceAll('_',' ')]);
  if(f.tags.railway)rows.push(['OSM rail tag',f.tags.railway],['Service status','Not independently verified']);
  selectionPanel(title,layerNames[f.layer]||'Mapped feature',rows,'https://www.openstreetmap.org/'+f.type+'/'+f.id);
}
const showFallback=reason=>{
  if(!renderer){document.body.dataset.signal='explore';$('signal-open').disabled=true;}
  put('fallback-reason',reason);if($('fallback'))$('fallback').hidden=false;status(reason);document.body.dataset.fallback='true';
  if(!renderer)document.querySelectorAll('#intro,#pulse,#measure,#reset,#fullscreen,#postcard,#tour,#tour-toggle,#quality,#tilt,#sun,#xray,[data-mode],[data-layer]').forEach(el=>{el.disabled=true;});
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
  for(const p of atlas.places.filter(p=>p.featured)){const [x,y]=xy(p);ctx.fillRect(x-1,y-1,2,2);}
  const [x,y]=xy(here),az=orbit?.getAzimuthalAngle()??0;
  ctx.save();ctx.translate(x,y);ctx.rotate(-az);ctx.fillStyle='#ecfdfc';ctx.beginPath();ctx.moveTo(0,-7);ctx.lineTo(4,5);ctx.lineTo(0,2);ctx.lineTo(-4,5);ctx.closePath();ctx.fill();ctx.restore();
  c.onclick=e=>{
    const r=c.getBoundingClientRect(),lat=maxRect[2]-(e.clientY-r.top)/r.height*(maxRect[2]-maxRect[0]),lon=maxRect[1]+(e.clientX-r.left)/r.width*(maxRect[3]-maxRect[1]);
    if(orbit)focus(worldPos({lat,lon}),2400);
  };
}
let measureLine;
function updateMeasure(){
  if(measureLine){scene.remove(measureLine);measureLine.geometry.dispose();measureLine.material.dispose();measureLine=null;lastMove=clock();}
  if(!measured.length)return;
  const points=measured.map(p=>p.clone().setY(4));
  if(points.length>2)points.push(points[0]);
  const geo=new T.BufferGeometry().setFromPoints(points);
  lastMove=clock();
  measureLine=new T.Line(geo,new T.LineBasicMaterial({color:0xffc466,depthTest:false}));measureLine.renderOrder=4;scene.add(measureLine);
  const lng=measured.map(p=>worldPoint(p.x,p.z));
  const rows=lng.length>=2?[['Last segment',distance(lng.at(-2),lng.at(-1)).toFixed(1)+' m']]:[];
  if(lng.length>=3)rows.push(['Area',Math.round(polygonArea(measured.map(p=>[p.x,p.z]))).toLocaleString()+' m² (approx.)']);
  selectionPanel('Measure map','Click up to four points. This is not a navigable route.',rows);
}
function matches(){
  const key=($('search')?.value??'').trim().toLowerCase();
  if(!key || !atlas){$('results')?.setAttribute('hidden','');return;}
  const list=$('results');list.replaceChildren();
  const rank=p=>p.name.toLowerCase()===key||p.kn?.toLowerCase()===key?0:p.name.toLowerCase().startsWith(key)?1:p.featured?2:3;
  for(const p of atlas.places.filter(p=>[p.name,p.kn,p.category].some(label=>label?.toLowerCase().includes(key))).sort((a,b)=>rank(a)-rank(b)).slice(0,8)){
    const row=document.createElement('li'), b=textEl('button',p.name+(p.kn?' · '+p.kn:''));b.type='button';
    b.onclick=()=>{locate(p);list.setAttribute('hidden','');$('search').value=p.name;viewport.focus();};
    row.append(b);list.append(row);
  }
  if(!list.children.length)list.append(textEl('li','No matches in this snapshot.'));
  list.removeAttribute('hidden');
}
function loadSearch(){
  const locations=atlas.places.filter(p=>p.featured && p.category!=='metro');
  for(const p of locations){
    const o=textEl('option',p.name+(p.kn?' · '+p.kn:'')); o.value=p.id;$('place')?.append(o);
  }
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
  const w=viewport.clientWidth,h=viewport.clientHeight, candidates=[];
  for(const p of atlas.places){
    if(p.category==='metro' && mode!=='metro')continue;
    if(!p.featured && p.category!=='metro')continue;
    const pos=worldPos(p);const dist=orbit.target.distanceTo(pos);
    if(dist>Math.min(11000,camera.position.distanceTo(orbit.target)*1.8))continue;
    pos.y=32;pos.project(camera);
    const x=(pos.x+1)*w/2,y=(1-pos.y)*h/2;
    if(pos.z>1||x<w*(w>760?.23:.16)||x>w*(w>760?.73:.84)||y<68||y>h-65)continue;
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
  url.searchParams.set('lat',here.lat.toFixed(6));url.searchParams.set('lon',here.lon.toFixed(6));
  url.searchParams.set('mode',mode);url.searchParams.set('hour',when);
  if(orbit){
    url.searchParams.set('az',orbit.getAzimuthalAngle().toFixed(4));
    url.searchParams.set('polar',orbit.getPolarAngle().toFixed(4));
    url.searchParams.set('distance',camera.position.distanceTo(orbit.target).toFixed(1));
  }
  return url.href;
}
function postcard(){
  if(!renderer||contextLost||!firstFrame)return;
  renderer.render(scene,camera);
  const source=renderer.domElement,c=document.createElement('canvas');
  c.width=source.width;c.height=source.height;const a=c.getContext('2d');a.drawImage(source,0,0);
  const hasElevation=surface && ['natural','blueprint'].includes(mode);
  const panelHeight=Math.max(hasElevation?110:64,Math.floor(c.height/9)),x=Math.max(12,c.width/38);
  a.fillStyle='#09141e';a.fillRect(0,c.height-panelHeight,c.width,panelHeight);
  a.fillStyle='#8ef2ea';a.font='bold '+Math.min(28,Math.floor(c.width/24))+'px monospace';a.fillText('BENGALURU 2077  /  '+(signal?.active?'CITY SIGNAL':mode.toUpperCase()),x,c.height-panelHeight*.62);
  a.fillStyle='#f6ebd5';a.font=Math.min(17,Math.max(10,Math.floor(c.width/45)))+'px sans-serif';
  const p=worldPoint(orbit.target.x,orbit.target.z);
  a.fillText(p.lat.toFixed(4)+'° N, '+p.lon.toFixed(4)+'° E  ·  © OpenStreetMap contributors',x,c.height-panelHeight*.36);
  if(hasElevation) {
    a.font='10px sans-serif';const parts=surface.attribution.split(' ');let line='',base=c.height-panelHeight*.22;
    for(const word of parts){if(a.measureText(line+' '+word).width>c.width-2*x){a.fillText(line,x,base);line=word;base+=11;}else line+=(line?' ':'')+word;}
    a.fillText(line,x,base);
  }
  c.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='bengaluru2077-postcard.png';link.click();setTimeout(()=>URL.revokeObjectURL(url),6000);},'image/png');
}
function showStats(now){
  const values=[...cache.values()];
  const sum=k=>values.reduce((a,b)=>a+(b.counts[k]??0),0);
  const fmt=x=>x.toLocaleString();
  put('stat-buildings',fmt(sum('buildings')));put('stat-roads',fmt(sum('roads')));
  put('stat-tiles',fmt(values.length));put('stat-metro',fmt(atlas.places.filter(p=>p.category==='metro' && (p.tile ? cache.has(p.tile) : values.some(t=>t.tile.overview))).length));
  put('stat-draws',fmt(renderer.info.render.calls));put('stat-triangles',fmt(renderer.info.render.triangles));
  const fps=Math.round(frames/Math.max(.01,now-lastStats));
  put('stat-fps',fps||'–');
  if(firstFrame && $('quality')?.value==='auto' && !reduced){
    slowIntervals=(fps<24 && fps>0)?slowIntervals+1:0;
    if(slowIntervals>=3 && autoScale>.7){autoScale=Math.max(.7,autoScale-.15);slowIntervals=0;quality();}
  }
  lastStats=now;frames=0;
  document.body.dataset.tileCount=values.length;document.body.dataset.cacheHits=tileHits;
  document.body.dataset.renderTriangles=renderer.info.render.triangles;
  document.body.dataset.renderDraws=renderer.info.render.calls;document.body.dataset.fps=fps;
  if(firstFrame)document.body.dataset.firstFrame=Math.round(firstFrame*1000);
}
// A 64m spatial index limits the street camera obstruction check to nearby mapped footprints.
function blockIndex(features){
 const bins=new Map();
 for(const f of features){
  if(!f.bounds)continue;
  const [a,b,c,d]=f.bounds,step=64;
  if((c-a)*(d-b)>750000)continue;
  for(let x=Math.floor(a/step);x<=Math.floor(c/step);x++)for(let z=Math.floor(b/step);z<=Math.floor(d/step);z++){
   const key=x+':'+z;if(!bins.has(key))bins.set(key,[]);bins.get(key).push(f);
  }
 }
 return bins;
}
function guardCamera(p){
 const v=p.clone();
 if(v.y>380)return v;
 const key=Math.floor(v.x/64)+':'+Math.floor(v.z/64);
 for(const t of cache.values())for(const f of t.blocks.get(key)??[]){
  const [x,z,X,Z]=f.bounds;
  if(v.x>x+.2&&v.x<X-.2&&v.z>z+.2&&v.z<Z-.2&&v.y<f.height+4)v.y=f.height+4;
 }
 return v;
}
function signalRequest(ids){
 const allowed=new Set(ids);allowed.add(central.id);
 for(const [id,abort] of busy)if(!allowed.has(id))abort.abort();
 if(cache.size>5)for(const [id,t] of cache)if(!allowed.has(id))removeTile(id,t);
 if(busy.size>=2)return;
 for(const id of ids){
  const tile=atlas.tiles.find(t=>t.id===id);
  if(!tile||cache.has(id)||busy.has(id))continue;
  void load(tile);if(busy.size>=2)break;
 }
}
function frame(){
  if(contextLost||document.hidden)return;
  const now=clock();if(now-last<.013)return;last=now;
  const cin=signal?.active?signal.tick(now):null;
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
  if(!cin)orbit.update();
  if(!cin&&now-lastSeek>.36){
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
  const animated=!cin&&document.body.dataset.signal==='explore'&&!reduced && (['neon','hologram','metro','roads'].includes(mode) || shared.uPulse.value>=0 || shared.uReveal.value<1);
  const showModel=shared.uSignal.value>0&&cache.has('central')&&shared.uSignalPhase.value>.74;
  landmark?.update({time:cin?signal.time:now,enabled:showModel,reveal:shared.uSignalPhase.value,scan:cin?.s?.key==='heritage'?.60:0,clean:shared.uSignal.value>1,cameraDistance:camera.position.distanceTo(heroPos)});
  glasshouse?.update({enabled:shared.uSignal.value>0&&cache.has('lalbagh'),reveal:shared.uSignalPhase.value,cameraDistance:camera.position.distanceTo(glassPos)});
  if(cin?.s)activity?.update(cin.s.key,signal.time,{mobile:matchMedia('(pointer: coarse)').matches});
  if(!cin&&activity)activity.group.visible=false;
  canopy?.update({enabled:shared.uSignal.value>0&&shared.uSignalPhase.value>.84&&cin?.s?.key!=='network',cameraDistance:camera.position.distanceTo(orbit.target),quality:$('quality')?.value||'auto'});
  metroSignal?.update(cin?.s?.key==='network',reduced?0:(signal?.time??0));
  if(cin?.s?.key==='network')put('signal-data',metroSignal?.counts.segmentCount.toLocaleString()+' metro alignment segments');
  else if(cin?.refresh)put('signal-data',renderer.info.render.triangles.toLocaleString()+' rendered triangles');

  if(cache.size && (cin?.refresh || (animated && now-renderedAt>=1/42)||lastMove>renderedAt||positionTween||!firstFrame)){
    renderer.render(scene,camera);frames++;renderedAt=clock();
    if(!firstFrame){
      firstFrame=renderedAt;
      if($('signal-watch'))$('signal-watch').disabled=false;
      put('signal-ready-note',reduced?'Reduced motion is on. Select chapters at your own pace.':'Rendered live · no video playback · map data by OpenStreetMap contributors');
    }
  }
  if(!cin&&document.body.dataset.signal==='explore')updateLabels();
  if(now-lastStats>=.95)showStats(now);
}
const fallbackAtlas={snapshot:'Dec 18, 2026',tiles:[{id:'central',label:'Central Bengaluru',url:'bengaluru-osm.json',bbox:[12.960,77.582,12.984,77.608]}],places:[]};
async function start(){
  try{
    const response=await fetch('./atlas-data.json',{signal:AbortSignal.timeout(8000)});
    if(!response.ok)throw new Error('Manifest unavailable');
    atlas=await response.json();
    if(!atlas.tiles?.length || !Array.isArray(atlas.places))throw new Error('Invalid manifest');
  }catch{atlas=fallbackAtlas;}
  if(atlas.tiles.some(t=>t.id==='lalbagh')){
    const mapped=atlas.places.find(p=>p.id==='node-'+GLASSHOUSE.node);
    if(mapped){mapped.name=GLASSHOUSE.name;mapped.featured=true;}
  }
  central=atlas.tiles.find(t=>t.id==='central')??atlas.tiles.find(t=>!t.overview)??atlas.tiles[0];
  put('snapshot-date',atlas.snapshot);
  loadSearch();setMode(mode);setHour(when);
  $('minimap')?.addEventListener('keydown',e=>{ if(e.key==='Enter'||e.key===' '){e.preventDefault();$('place')?.focus();} });
  try{renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});}
  catch{showFallback('WebGL 2 is unavailable. Search mapped places and open them on OpenStreetMap.');return;}
  const canvas=renderer.domElement;canvas.setAttribute('aria-label','Interactive 3D map of Bengaluru');viewport.prepend(canvas);
  scene=new T.Scene();scene.background=new T.Color();camera=new T.PerspectiveCamera(46,1,4,85000);
  orbit=new OrbitControls(camera,canvas);orbit.enableDamping=true;orbit.dampingFactor=.095;
  orbit.minDistance=80;orbit.maxDistance=42000;orbit.maxPolarAngle=Math.PI*.482;
  orbit.target.copy(worldPos(location0));
  camera.position.copy(orbit.target).add(new T.Vector3().setFromSphericalCoords(num(q.get('distance'),2450,80,42000),num(q.get('polar'),.99,.02,Math.PI*.482),num(q.get('az'),.62,-Math.PI,Math.PI)));
  orbit.update();setMode(mode);
  landmark=addVidhanaSoudha(scene);glasshouse=addGlassHouse(scene);activity=createCityActivity(scene);canopy=createParkCanopy(scene);metroSignal=createMetroSignal(scene);
  signal=createCitySignal({camera,orbit,shared,request:signalRequest,ready:id=>cache.has(id)||(!atlas.tiles.some(t=>t.id===id)&&cache.has(central.id)),
    failed:id=>tileErrors.has(id)&&!cache.has(id),retry:id=>{tileErrors.delete(id);signalRequest([id]);},
    invalidate:()=>{lastMove=clock();},guard:guardCamera,canPlay:()=>!!firstFrame,
    reset:()=>{setMode(mode);camera.position.y=Math.max(camera.position.y,65);orbit.target.y=0;},
    overlay:(enabled,quiet)=>{positionTween=null;touring=null;selected.key=null;shared.uSelected.value=-1;
      if(enabled){shared.uSignal.value=1; shared.uSignalGrain.value=quiet?0:.6;scene.background.setHex(0x040405); syncLayers();}
      else setMode(mode);
    },reduced});
  const ground=new T.Mesh(new T.PlaneGeometry(160000,160000).rotateX(-Math.PI/2),material('ground'));
  ground.position.y=-.5;scene.add(ground);
  const resize=()=>{camera.aspect=Math.max(1,viewport.clientWidth)/Math.max(1,viewport.clientHeight);camera.updateProjectionMatrix();quality();lastMove=clock();};
  new ResizeObserver(resize).observe(viewport);resize();
  build=workerClient();
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();contextLost=true;showFallback('Graphics context lost. The map will resume if your browser restores the context.');});
  canvas.addEventListener('webglcontextrestored',()=>{contextLost=false;if($('fallback'))$('fallback').hidden=true;delete document.body.dataset.fallback;status('Graphics restored.');lastMove=clock();});
  canvas.addEventListener('pointerdown',e=>{pointerDown=[e.clientX,e.clientY];dragDistance=0;});
  canvas.addEventListener('pointermove',e=>{if(pointerDown)dragDistance=Math.max(dragDistance,Math.hypot(e.clientX-pointerDown[0],e.clientY-pointerDown[1]));});
  canvas.addEventListener('pointerup',e=>{if(pointerDown&&dragDistance<5&&e.button===0&&!signal?.active)selectAt(e.clientX,e.clientY);pointerDown=null;});
  canvas.addEventListener('pointercancel',()=>{pointerDown=null;});
  orbit.addEventListener('start',()=>{positionTween=null;stage.place=null;touring=null;put('tour-toggle','Start tour');});
  orbit.addEventListener('change',()=>{lastMove=clock();});
  viewport.addEventListener('keydown',e=>{
    if(e.target!==viewport||signal?.active)return;
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','+','-','='].includes(e.key)){
      e.preventDefault();const delta=camera.position.distanceTo(orbit.target)*.065;
      if(e.key==='+'||e.key==='='||e.key==='-')camera.position.lerp(orbit.target,e.key==='-'?-.17:.17);
      else{
        const x=e.key==='ArrowLeft'?-delta:e.key==='ArrowRight'?delta:0,z=e.key==='ArrowUp'?-delta:e.key==='ArrowDown'?delta:0;
        camera.position.add(new T.Vector3(x,0,z));orbit.target.add(new T.Vector3(x,0,z));
      }
    }
  });
  on('reset','click',gotoHome);
  on('tilt','input',e=>focus(orbit.target,camera.position.distanceTo(orbit.target),orbit.getAzimuthalAngle(),Number(e.target.value)));
  on('quality','change',quality);
  on('intro','click',()=>{
    if(reduced){status('Reduced motion is enabled. The static city view stays visible.');return;}
    if(introStarted>0&&clock()-introStarted<4){introStarted=-1;pulseStarted=-1;status('Intro skipped.');return;}
    introStarted=clock();pulseStarted=introStarted+.75;gotoHome();status('City Awakens · click again or press Escape to skip.');
  });
  on('pulse','click',()=>{if(reduced){status('Reduced motion is enabled.');return;}pulseStarted=clock();});
  on('measure','click',()=>{
    measure=!measure;stage.place=null;positionTween=null;measured=[];updateMeasure();
    $('measure').setAttribute('aria-pressed',String(measure));viewport.classList.toggle('measuring',measure);
    if(measure)selectionPanel('Measure map','Click two points for distance, or three to four for area.');
  });
  on('retry','click',()=>{tileErrors.clear();$('retry').hidden=true;if(!cache.size)void load(central);});
  on('postcard','click',postcard);on('signal-frame','click',postcard);
  on('fullscreen','click',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{status('Fullscreen is unavailable in this browser.');}});
  renderer.setAnimationLoop(frame);
  status('Loading Bengaluru map geometry…');
  void load(central);
}
on('mode','change',e=>setMode(e.target.value));
document.querySelectorAll('button[data-mode]').forEach(btn=>btn.addEventListener('click',()=>setMode(btn.dataset.mode)));
on('layers','change',syncLayers);on('xray','change',syncLayers);
on('sun','input',e=>setHour(e.target.value));
on('share','click',async()=>{
  const url=getShare();
  try{await navigator.clipboard.writeText(url);status('Copied the current map view link.');}
  catch{selectionPanel('Share this map','Copy this URL to share the current view.',[['Link',url]]);}
});
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('search')?.focus();}
  if(e.key==='Escape'){touring=null;introStarted=-1;pulseStarted=-1;put('tour-toggle','Start tour');if($('results'))$('results').hidden=true;}
});
start().catch(error=>{showFallback('The atlas could not initialize. Reload to retry.');console.error(error);});
