'use client';
import {parsecJayanagarId,parsecJayanagarInspection} from '../../ride/parsec-jayanagar-source';
import {narayanaNethralayaId,narayanaNethralayaInspection} from '../../ride/narayana-nethralaya-source';
import {royalMeenakshiId,royalMeenakshiInspection} from '../../ride/royal-meenakshi-source';
import {gopalanArcadeId,gopalanArcadeInspection} from '../../ride/gopalan-arcade-source';
import {shantinagarBmtcHqId,shantinagarBmtcHqInspection} from '../../ride/shantinagar-bmtc-hq-source';
import {shantinagarTtmcId,shantinagarTtmcInspection} from '../../ride/shantinagar-ttmc-source';
import {fatimaBlockId,fatimaBlockInspection} from '../../ride/fatima-block-source';
import {useCallback,useEffect,useRef,useState} from 'react';
import {createRideBenchmark,buildRideBenchmarkReport,type RideBenchmark} from '../../ride/ride-benchmark';
import {cityRideContact} from '../../ride/city-ride-contact';
import {streetDetailsScope,type CityStreetSnapshot,type RideWorldMode} from '../../ride/street-details-scope';
import {selectLinkedStart,prepareLinkedStart,resolveLinkedBuilding,rideLinkNotice} from '../../ride/deep-link';
import {cockpitEntry,cockpitEscapeAction,focusAnchor,focusAvailable,preserveChangedCockpitFocus,nativeCockpitControl,returnCockpitFocus,type CockpitPanel,type FocusAnchor} from '../../ride/cockpit-panel-focus';
import {createRideReturnGate,type RideReturnPhase} from '../../ride/ride-return';
import {withRideDeadline} from '../../ride/request-deadline';
import {checkAccessResponse,isAccessExpired,rideAccessHref} from '../../auth/client-access';
import Link from 'next/link';
import {createRideSound} from '../../ride/sound';
import {detectRideDevice,rideNeedsRotation,usesLandscapeRide,touchDriveInputs,rideGamepadGate,usesTouchControls,type DriveAction,type RideControlMode} from '../../ride/input-device';
import {createRideLocationTracker,rideRoadLabel} from '../../ride/ride-location-hud';
import {getBengaluruClock} from '../../ride/bengaluru-clock';
import type {LiveWeather} from '../../ride/live-weather';
import {createRideWeatherClient,rideWeatherGrip,rideWeatherFreshness} from '../../ride/ride-weather-client';
import {isAboveGroundBuilding} from '../../ride/building-location';
import type {BikeInput,BikePose,RideBlockReason,BikeSurfaceKind} from '../../ride/physics';
import type {Point, Sector} from '../../ride/scene';
import hebbalLand from '../../ride/hebbal-landmarks.json';
import hebbalGrades from '../../ride/hebbal-grade-starts.json';
import {gradeRideLocations} from '../../ride/grade-location-catalog';
const hebbalGradeIds=new Set(hebbalGrades.map(g=>'grade-'+g.wayId));

import './ride.css';
import './ride-device.css';
import './ride-cockpit.css';
import './game-hud.css';
import {DriveControlFace,HudIcon,SpeedHud} from './ride-hud';
import InstallApp from '../../pwa/install';
import {RideGlyph,RideLocationPicker} from './location-picker';
const idle=():BikeInput=>({throttle:0,brake:0,steer:0});
const defaults={quality:'Auto',weather:'Live',handling:'balanced',paint:'#c51d2b',street:'On',controls:'Auto' as RideControlMode};
const cameraLabels=['Chase','Rider','Map view'];
const keys=new Set(['KeyW','ArrowUp','KeyS','ArrowDown','Space','KeyA','ArrowLeft','KeyD','ArrowRight','KeyC','KeyR','KeyB','KeyM','KeyH','Escape']);
type Command=(action:string,value?:string)=>void;
const pinnedViews=[
 {name:'Richmond Circle Flyover',lat:12.96516,lon:77.59929,osm:36851615,kind:'Road flyover'},
 {name:'K.R. Circle Underpass',lat:12.97576,lon:77.58766,osm:52032737,kind:'Road underpass'},
 {name:'Ananda Rao Flyover',lat:12.98066,lon:77.57421,osm:36884551,kind:'Road flyover'},
 {name:'Millers Road Underpass',lat:12.99456,lon:77.59594,osm:143364234,kind:'Road underpass'},
] as const;
function atlasLink(lat:number,lon:number,way:number,underground=false){return `/atlas/index.html?view=explore&lat=${lat}&lon=${lon}&distance=430&polar=0.93&feature=way%2F${way}${underground?'&cutaway=1':''}`;}
const buildingNames:Record<number,string>={1113115280:'Prestige Minsk Square',208745480:"St. Mark's Cathedral",52058543:'Bengaluru General Post Office',372861582:'UB Tower complex',373431282:'Concorde, UB City'};
const buildingName=(b:{id:number;name?:string})=>buildingNames[b.id]??b.name??'Mapped building';
const referenceExteriors=new Set([5284317,446900,52032473,52058543,208745480,52059624,1113115280,fatimaBlockId,shantinagarTtmcId,shantinagarBmtcHqId,gopalanArcadeId,royalMeenakshiId,narayanaNethralayaId,parsecJayanagarId]);
const buildingShowcase=[5284317,446900,3366845,52032473,52058543,372861582,373431282,1124083558];
const cityBuildingShowcase=[...buildingShowcase,208745480,52059624,1113115280,fatimaBlockId,shantinagarTtmcId,shantinagarBmtcHqId,gopalanArcadeId,royalMeenakshiId,narayanaNethralayaId,parsecJayanagarId];
// Packed-only sources are inspection candidates, never world/collision features.
const packedInspectionCandidates=[fatimaBlockInspection,shantinagarTtmcInspection,shantinagarBmtcHqInspection,gopalanArcadeInspection,royalMeenakshiInspection,narayanaNethralayaInspection,parsecJayanagarInspection];
const inspectionCandidates=(buildings:Sector['buildings'],city:boolean)=>city?[...buildings,...packedInspectionCandidates.filter(p=>!buildings.some(b=>b.id===p.id&&!b.part))]:buildings;
function StreetDetails({world,mode,snapshot,close,inspect}:{world:Sector;mode:RideWorldMode;snapshot:CityStreetSnapshot|null;close:()=>void;inspect:(id:number)=>void}){
 const city=mode==='city',scope=streetDetailsScope(world,mode,snapshot);
 const candidates=inspectionCandidates(world.buildings,city);
 return <section className="street-details" aria-label="Street infrastructure">
  <header><h2>Street details</h2><button type="button" onClick={close} id="ride-details-close" aria-label="Close street details">×</button></header>
  <p>{city?'Buildings, surface streets and signals stream around you. Traffic, people and Metro trains are simulated. The game uses mapped Purple, Green and Yellow tracks, not live arrivals. Mapped zebra crossings, footpaths and dividers render where tagged. Selected connected flyovers and underpasses are drivable with illustrative, unsurveyed grades.':'OpenStreetMap locations. Deck heights, depths and signal hardware are visual approximations, not live conditions.'}</p>
  {city&&<><p>Mapped skywalks cross above the street and are not bike routes. Speed humps use mapped locations and modeled profiles. Metro stations show only the exterior, including street entrances for underground stations.</p>
   <p><a href="/play?start=orion-skywalk">Orion skywalk</a> · <a href="/play?start=convent-humps">Convent Road humps</a> · <a href="/play?start=indiranagar-metro">Indiranagar Metro</a></p></>}
  <div className="map-key">
   <span><i className="surface-dot"/>Surface roads</span>
   <span><i className="elevated-dot"/>Elevated roads</span>
   <span><i className="rail-dot"/>Elevated metro</span>
   <span><i className="tunnel-dot"/>Below ground</span>
   <span><i className="signal-dot"/>Mapped signals</span>
  </div>
  <p className="street-scope" data-testid="street-stats">{scope.statistics}</p>
  <p className="street-scope" data-testid="street-routes">{scope.routes}</p>
  {world.coverage&&<p className="street-scope">West expansion · {world.stats.projectedGameAreaKm2} km² map window. Surface roads only. Exteriors use OpenStreetMap outlines and estimated heights where tags are missing.</p>}
  {world.scenery&&<p className="street-scope">Nearby buildings load as you ride. Routes stay available even if scenery is still loading.</p>}
  {city&&<><h3>Esteem Mall and Airport Road</h3><p><a href="/play?start=grade-369868961">Northbound flyover</a> · <a href="/play?start=grade-369845099">Southbound flyover</a> · <a href="/play?start=esteem-ground">Street below</a></p></>}
  <h3>{scope.inspection}</h3>
  <ul>{pinnedViews.map(s=><li key={s.osm}><a href={atlasLink(s.lat,s.lon,s.osm,s.kind.includes('underpass'))} target="_blank" rel="noreferrer">{s.name} ↗</a><a className="osm-way" href={`https://www.openstreetmap.org/way/${s.osm}`} target="_blank" rel="noreferrer" aria-label={`OpenStreetMap source for ${s.name}`}>OSM</a></li>)}</ul>
  <h3>Mapped building examples</h3>
  <p><Link href="/buildings">Explore the citywide building index ↗</Link></p>
  <p>Photo-referenced exteriors are hand-modeled. Other buildings use mapped outlines and available height and roof tags, with estimated details where needed.</p>
  <ul className="building-views">{(city?cityBuildingShowcase:buildingShowcase).flatMap(id=>candidates.filter(b=>b.id===id&&!b.part)).map(b=><li key={b.id}><div><a href={`https://www.openstreetmap.org/${b.sourceType??'way'}/${b.id}`} target="_blank" rel="noreferrer">{buildingName(b)} ↗</a><small>{referenceExteriors.has(b.id)?'Photo-referenced exterior':world.buildingParts?.some(p=>p.parentId===b.id)?'Mapped building parts':b.heightBasis==='Sourced'?'Tagged height':'Estimated height'}</small></div><button aria-label={`View ${buildingName(b)} in the ride`} onClick={()=>inspect(b.id)}>View</button></li>)}</ul>
 </section>;
}
type Display={speed:number;gear:number;rpm:number;blockedBy:RideBlockReason|null;area:string;areaSource:'area'|'bus-stop';stopDistance:number|null;road:string;roadKn:string;nearby:string; progress:number; tiles:string; reversing:boolean; grade:string; surface:BikeSurfaceKind;light:string;busRetrying:boolean;trafficStalled:boolean};
const initial:Display={speed:0,gear:1,rpm:0,blockedBy:null,area:'Bengaluru',areaSource:'area',stopDistance:null,road:'',roadKn:'',nearby:'',progress:0,tiles:'loaded',reversing:false,grade:'',surface:'road',light:'',busRetrying:false,trafficStalled:false};
// Contact is handled by physics. Announce only boundary/data conditions that
// the rider cannot infer from a visible object or from the bike slowing.
const boundaryLabels:Partial<Record<RideBlockReason,string>>={
 'city-limit':'Bengaluru city limit. The mapped city ends here. Turn back.',
 'loading':'Loading the street ahead. Hold here briefly.',
 'unavailable':'Street data did not load. Wait for retry or turn around.',
};
const fill=(el:HTMLCanvasElement,w:Sector,p:BikePose,path?:Point[],scenery:Sector['buildings']=[], city?:Pick<Sector,'roads'|'signals'|'structures'>)=>{
 const context=el.getContext('2d');if(!context)return;const ctx=context;
 const {width,height}=el;
 const span=260, scale=Math.min(width,height)/span;
 ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#111e1e';ctx.fillRect(0,0,width,height);
 ctx.save();ctx.translate(width/2,height/2);ctx.scale(scale,scale);ctx.translate(-p.x,-p.z);
 function draw(points:Point[]){
  ctx.beginPath();for(let i=0;i<points.length;i++)if(i)ctx.lineTo(...points[i]);else ctx.moveTo(...points[i]);ctx.stroke();
 }
 ctx.lineCap='round';ctx.lineJoin='round';
 const near=([x,z]:Point)=>Math.abs(x-p.x)<182&&Math.abs(z-p.z)<182;
 for(const b of [...w.buildings,...scenery]){
  if(!b.rings[0]?.some(near))continue;
  ctx.fillStyle=b.heightBasis==='Sourced'?'#75847c':'#384a43';
  ctx.beginPath();for(const ring of b.rings){
   if(!ring.length)continue;
   ctx.moveTo(...ring[0]);for(const pt of ring.slice(1))ctx.lineTo(...pt);ctx.closePath();
  }
  ctx.fill('evenodd');
 }
 ctx.strokeStyle='#879f92';ctx.lineWidth=2.1;
 for(const r of city?.roads??w.roads){if(r.points.some(near))draw(r.points);}
 for(const f of city?.structures??w.structures??[]){
  if(!f.points.some(near)||f.grade==='building-passage'||f.height===0)continue;
  ctx.strokeStyle=f.height<0?'#7fc3ff':f.kind==='rail'?'#d6a3e0':'#edba7a';
  ctx.lineWidth=f.height<0?2:3;
  ctx.setLineDash(f.height<0?[5,5]:[]);draw(f.points);ctx.setLineDash([]);
 }
 for(const f of city?.signals??w.signals??[]){
  if(!near([f.x,f.z]))continue;
  ctx.beginPath();ctx.fillStyle='#ffcb74';ctx.arc(f.x,f.z,3.2,0,Math.PI*2);ctx.fill();
 }
 if(path){ctx.strokeStyle='#bbf798';ctx.lineWidth=4;draw(path);}
 ctx.restore();ctx.save();ctx.translate(width/2,height/2);ctx.rotate(p.heading);
 ctx.fillStyle='#f3bb73';ctx.beginPath();ctx.moveTo(0,-9);ctx.lineTo(6,7);ctx.lineTo(0,4);ctx.lineTo(-6,7);ctx.fill();ctx.restore();
 ctx.fillStyle='#d7e6d7';ctx.font='bold 12px BLRMono, monospace';ctx.fillText('N ↑',9,17);
};
export default function RideScreen(){
 const canvas=useRef<HTMLCanvasElement>(null),map=useRef<HTMLCanvasElement>(null),cmd=useRef<Command>(()=>{}), settings=useRef(defaults),buttons=useRef(touchDriveInputs()),menu=useRef(false),mapChoice=useRef<boolean|null>(null),capture=useRef(new Map<number,HTMLButtonElement>()),deviceRef=useRef(detectRideDevice({}));
 const benchmarkRef=useRef<RideBenchmark|null>(null);
 const [benchmarkMode,setBenchmarkMode]=useState(false),[benchmarkStatus,setBenchmarkStatus]=useState('');
 const [citySnapshot,setCitySnapshot]=useState<CityStreetSnapshot|null>(null);
 const [attempt,retry]=useState(0),[world,setWorld]=useState<Sector|null>(null),[message,setMessage]=useState('Loading world and physics…'),[ready,setReady]=useState(false);
 const [accessRenewal,setAccessRenewal]=useState(''),renewalLink=useRef<HTMLAnchorElement>(null);
 useEffect(()=>{if(accessRenewal)renewalLink.current?.focus({preventScroll:true});},[accessRenewal]);
 const [pose,setPose]=useState<Display>(initial),[camera,setCamera]=useState(0),[paused,setPaused]=useState(false),[mapShown,showMap]=useState(true);
 const [localWeather,setLocalWeather]=useState<LiveWeather|null>(null);
 const [west,setWest]=useState(false),[cityMode,setCity]=useState(true),[startError,setStartError]=useState('');
 const [linkNotice,setLinkNotice]=useState<ReturnType<typeof rideLinkNotice>>(null);
 const [returnPhase,setReturnPhase]=useState<RideReturnPhase>('idle');
 const [toolsShown,showTools]=useState(false),[locationsShown,showLocations]=useState(false);
 const [rotationRequired,setRotationRequired]=useState(false);
 const rotation=useRef(false),rotationPrompt=useRef<HTMLElement>(null);
 const [garage,showGarage]=useState(false),[mapDetails,showDetails]=useState(false),[landmarkView,setLandmarkView]=useState(''),[places,setPlaces]=useState<string>(''),[destination,setDestination]=useState(''),[route,setRoute]=useState<string>(''),[prefs,setPrefs]=useState(defaults),[audio,setAudio]=useState(false),[audioUnavailable,setAudioUnavailable]=useState(false);
 const [device,setDevice]=useState(deviceRef.current),[lastTouch,setLastTouch]=useState(false),[,showHeld]=useState(0);
 const touchControls=usesTouchControls(prefs.controls,device,lastTouch);
 const modal=useRef(false),[modalOpen,setModalOpen]=useState(false);
 const panelRef=useRef<CockpitPanel|null>(null),returnAnchors=useRef<FocusAnchor[]>([]),focusEpoch=useRef(0);
 const focusPanelEntry=useCallback((panel:CockpitPanel|null)=>{
  if(panel&&panel!=='locations')focusAvailable(document.getElementById(cockpitEntry[panel]));
 },[]);
 const onModalChange=useCallback((open:boolean)=>{
  modal.current=open;cmd.current('clear-input');setModalOpen(open);
  if(!open)requestAnimationFrame(()=>{
   if(modal.current)return;
   if(rotation.current)rotationPrompt.current?.focus({preventScroll:true});
   else if(document.activeElement===document.body&&!document.querySelector('.ride-overlay[role="alertdialog"]')){
    if(panelRef.current)focusPanelEntry(panelRef.current);else focusAvailable(canvas.current);
   }
  });
 },[focusPanelEntry]);
 const mobileRide=usesLandscapeRide(device),compact=device.compact||mobileRide;
 useEffect(()=>{
  const coarse=matchMedia('(pointer: coarse)'),any=matchMedia('(any-pointer: coarse)'),portrait=matchMedia('(orientation: portrait)');
  const nav=navigator as Navigator&{deviceMemory?:number;userAgentData?:{platform:string}};
  const read=()=>{
   const next=detectRideDevice({platform:nav.userAgentData?.platform||nav.platform,userAgent:nav.userAgent,
    touchPoints:nav.maxTouchPoints,primaryCoarse:coarse.matches,anyCoarse:any.matches,width:innerWidth,height:innerHeight,
    cores:nav.hardwareConcurrency,memory:nav.deviceMemory});
   const before=deviceRef.current;deviceRef.current=next;
   if(before.constrained!==next.constrained)cmd.current('responsive-quality');
   const compactBefore=before.compact||usesLandscapeRide(before),compactAfter=next.compact||usesLandscapeRide(next);
   if(compactBefore!==compactAfter&&mapChoice.current===null){showMap(!compactAfter);cmd.current('map-default',String(!compactAfter));}
   const needs=rideNeedsRotation(next,innerWidth,innerHeight,window.screen.orientation?.type);
   if(needs!==rotation.current){rotation.current=needs;cmd.current('clear-input');setRotationRequired(needs);}

   if(JSON.stringify(before)!==JSON.stringify(next))setDevice(next);
  };
  const touch=(event:PointerEvent)=>{if(event.pointerType==='touch'||event.pointerType==='pen')setLastTouch(true);};
  read();window.addEventListener('resize',read);window.addEventListener('pointerdown',touch,{passive:true,capture:true});
  window.screen.orientation?.addEventListener?.('change',read);
  for(const query of [coarse,any,portrait]){
   if(query.addEventListener)query.addEventListener('change',read);else query.addListener(read);
  }
  return ()=>{window.removeEventListener('resize',read);window.removeEventListener('pointerdown',touch,true);
   window.screen.orientation?.removeEventListener?.('change',read);
   for(const query of [coarse,any,portrait]){if(query.removeEventListener)query.removeEventListener('change',read);else query.removeListener(read);}
  };
 },[]);
 const applyPanel=useCallback((panel:CockpitPanel|null)=>{
  panelRef.current=panel;menu.current=panel!==null;cmd.current('clear-input');
  showGarage(panel==='setup');showDetails(panel==='details');showTools(panel==='tools');showLocations(panel==='locations');
 },[]);
 const openPanel=useCallback((panel:CockpitPanel,source:HTMLElement)=>{
  // When a compact toolbar item opens a child section, that item is
  // hidden on close. Retain the actual originating menu trigger as a
  // second candidate (or the item itself if desktop resize reveals it).
  const parent=panelRef.current==='tools'?returnAnchors.current:[];
  returnAnchors.current=[focusAnchor(source),...parent];focusEpoch.current++;applyPanel(panel);
 },[applyPanel]);
 const closePanel=useCallback((restore:'origin'|'canvas'|'none'='origin')=>{
  const anchors=returnAnchors.current,epoch=++focusEpoch.current,closingFocus=document.activeElement;
  returnAnchors.current=[];applyPanel(null);
  if(restore==='none')return;
  requestAnimationFrame(()=>{
   if(epoch!==focusEpoch.current||panelRef.current||rotation.current||modal.current||document.querySelector('dialog[open],.ride-overlay[role="alertdialog"]'))return;
   // A native dialog may already have returned focus before this frame.
   // If the player has moved on to a visible control (e.g. a newly paused
   // Setup button), don't let a stale return reopen the previous panel.
   if(restore==='origin'&&preserveChangedCockpitFocus(closingFocus,document.activeElement,document.body))return;
   returnCockpitFocus(restore==='origin'?anchors:[],canvas.current);
  });
 },[applyPanel]);
 useEffect(()=>{cmd.current('clear-input');},[touchControls]);
 useEffect(()=>{
  if(!compact&&toolsShown)closePanel();
 },[compact,toolsShown,closePanel]);
 useEffect(()=>{
  if(!rotationRequired&&!accessRenewal&&!modal.current)focusPanelEntry(panelRef.current);
 },[garage,mapDetails,toolsShown,rotationRequired,accessRenewal,focusPanelEntry]);
 const closeCockpitPanel=useCallback(()=>closePanel(),[closePanel]);
 const choosePlace=useCallback((id:string)=>{
  if(rotation.current)return;
  closePanel('canvas');cmd.current('spawn',id);
 },[closePanel]);
 const wasRotated=useRef(false);
 useEffect(()=>{
  if(rotationRequired){wasRotated.current=true;rotationPrompt.current?.focus({preventScroll:true});}
  else if(wasRotated.current){
   wasRotated.current=false;
   if(!panelRef.current&&!modal.current&&!accessRenewal)focusAvailable(canvas.current);
  }
 },[rotationRequired,accessRenewal]);

 useEffect(()=>{
  let stop=false,frame=0,cleanup=()=>{};const abort=new AbortController();let benchmark:RideBenchmark|undefined;
  let sessionExpired=false,reentryStart:string|undefined,pauseForAccess=()=>{};
  const release=()=>{const dispose=cleanup;cleanup=()=>{};dispose();};
  function expire(){
   if(stop||sessionExpired)return;
   sessionExpired=true;cancelAnimationFrame(frame);
   try{pauseForAccess();}catch{}
   abort.abort();try{release();}catch{}
   setReady(false);setWorld(null);setCitySnapshot(null);setPaused(true);setReturnPhase('idle');setStartError('');setLinkNotice(null);setMessage('');setLocalWeather(null);
   closePanel('none');
   setAccessRenewal(rideAccessHref(window.location.search,reentryStart));
  }
  const read=async()=>{
   const params=new URLSearchParams(window.location.search),westMode=params.get('world')==='west',citywide=!westMode&&params.get('world')!=='central',full=params.get('scenery')==='full';
   benchmark=citywide&&params.get('benchmark')==='1'?createRideBenchmark():undefined;
   benchmarkRef.current=benchmark??null;setBenchmarkMode(!!benchmark);setBenchmarkStatus('');
   if(benchmark)window.__namooruRideBenchmark={snapshot:benchmark.snapshot,reset:benchmark.reset};
   setWest(westMode);setCity(citywide);setStartError('');
   const worldPath=westMode?(full?'/ride/world-west.json':'/ride/world-west-stream.json'):'/ride/world.json';
   const data:Sector=await withRideDeadline(abort.signal,async signal=>{
    let res=await fetch(worldPath,{cache:'no-store',signal});checkAccessResponse(res);
    if(!res.ok&&westMode&&!full){res=await fetch('/ride/world-west.json',{cache:'no-store',signal});checkAccessResponse(res);}
    if(!res.ok)throw new Error('World data is unavailable.');
    return res.json() as Promise<Sector>;
   });
   if(!data.landmarks.length||!data.roads.length||!data.buildings.length)throw new Error('The riding sector is incomplete.');
   data.buildings=data.buildings.filter(isAboveGroundBuilding);
   if(data.buildingParts)data.buildingParts=data.buildingParts.filter(isAboveGroundBuilding);
   const [{createScene},{createMotorcycle},{createRoadIndex,createRideNavigator,heightAt},{roadFinish},{createCityStream,cityLandmarks,curbPractice,hudsonBusStop,eglBusStop,readySpawn}]=await Promise.all([import('../../ride/scene'),import('../../ride/physics'), import('../../ride/world'),import('../../ride/streetscape'),import('../../ride/city-stream')]);
   if(stop||sessionExpired||!canvas.current)return;
   reentryStart=params.get('start')??undefined;
   const c=canvas.current, city=citywide?await createCityStream(abort.signal,benchmark,expire):undefined;
   if(stop||sessionExpired){city?.dispose();return;}
   if(city){cleanup=()=>city.dispose();const grades=gradeRideLocations(city.gradeStarts,hebbalGrades);
    data.landmarks=[...data.landmarks,...cityLandmarks,curbPractice,hudsonBusStop,eglBusStop,...grades];
    data.places=[...(data.places??[]),...hebbalLand.places.map(p=>({...p,sourceType:'way' as const,geometryBasis:'Mapped site perimeter' as const,kind:'landmark',rings:[]})),
     {...hebbalLand.lake,sourceType:'relation',geometryBasis:'Mapped site perimeter',rings:hebbalLand.lake.rings as Point[][]}];
   }
   const geo=city??createRoadIndex(data);
   const areaTracker=createRideLocationTracker();
   const navigatorGraph=city?null:createRideNavigator(data);
   const selection=selectLinkedStart(data.landmarks,data.defaultSpawn,params.get('start'));
   const initial=await prepareLinkedStart(selection,spot=>city?readySpawn(city,spot,abort.signal):Promise.resolve(spot),
    id=>{reentryStart=id;},abort.signal);
   let spawn=initial.spawn;
   benchmark?.sample('launch.spawnReady',performance.now());
   if(stop||sessionExpired){release();return;}
   let render:ReturnType<typeof createScene>|undefined;
   try{render=createScene(c,city?{...data,bounds:city.bounds}:data,heightAt,city,benchmark,expire);}catch{throw new Error('WebGL 2 is unavailable. Try a browser with hardware acceleration, or open the atlas or film.');}
   cleanup=()=>render?.dispose();
   const sim=await createMotorcycle({spawn,crashes:false,roadster:true,
    heightAt:(x,z,y)=>city?city.citySurfaceAt(x,z,y,.75)?.height??y??0:heightAt(x,z),
    movementContactAt:(x,z,y)=>city
     ?cityRideContact(city,x,z,y,(tx,tz,ty)=>settings.current.street==='On'?render?.trafficContact(tx,tz,ty):null,(px,pz,py)=>render?.flyoverContact(px,pz,py)??false)
     :{blockedBy:geo.isDrivable(x,z)?null:'road-edge'},
    surfaceGripAt:(x,z,y)=>{
     const g=city?.sampleSurface(x,z,y,.3)?.grade;if(g)return roadFinish({kind:g.road.className}).grip;
     if(city&&!city.isDrivable(x,z,-.04)&&city.rideSurfaceAt(x,z,y)?.approach)return .72;
     const match=geo.nearestRoad(x,z,13);return match?roadFinish(match.road).grip:1;
    }});
   if(stop||sessionExpired){sim.dispose();release();return;}
   let mode=0,halt=false,site:number|null=null,shown=mapChoice.current??!(deviceRef.current.compact||usesLandscapeRide(deviceRef.current)),goal:string='',path:Point[]|undefined, routeDistance=0,prev=performance.now(),lastUI=0,snap=true;
   let lastRoute=0,jump=0,loadingStart=false,clockUpdate=0,clock=getBengaluruClock(),jumpController:AbortController|undefined;
   showMap(shown);
   let weatherSample:LiveWeather|undefined;
   const applyWeatherGrip=()=>{
    const mode=settings.current.weather,grip=rideWeatherGrip(mode,weatherSample);
    sim.setSurfaceGrip(grip);c.dataset.weatherGrip=String(grip);
    c.dataset.weatherFreshness=rideWeatherFreshness(mode,weatherSample);
   };
   const weatherController=createRideWeatherClient({parent:abort.signal,onAccessExpired:expire,publish:sample=>{
    weatherSample=sample;setLocalWeather(sample??null);render?.setLiveWeather(sample);applyWeatherGrip();
   }});
   const sound=createRideSound(setAudio,()=>setAudioUnavailable(true));
   let storage:Storage|undefined;
   try{storage=window.localStorage;const savedV3=storage.getItem('blr-ride-prefs-3'),savedV2=storage.getItem('blr-ride-prefs-2'),raw=savedV3??savedV2??storage.getItem('blr-ride-prefs-1');if(raw){
    const saved=JSON.parse(raw),opt=(v:unknown,p:string[],fallback:string)=>p.includes(String(v))?String(v):fallback;
    settings.current={quality:opt(saved.quality,['Low','Auto','High'],'Auto'),weather:opt(!savedV3&&!savedV2&&saved.weather==='Day'?'Live':saved.weather,['Live','Day','Wet','Night'],'Live'),controls:opt(saved.controls,['Auto','Touch','Keyboard'],'Auto') as RideControlMode,handling:opt(saved.handling,['balanced','arcade','assisted','simulation'],'balanced'),street:opt(saved.street,['On','Off'],'On'),paint:savedV3&&typeof saved.paint==='string'&&/^#[0-9a-f]{6}$/i.test(saved.paint)?saved.paint:defaults.paint};
   }}catch{}
   const gamepad=rideGamepadGate();
   const clear=()=>{
    gamepad.suspend();held.clear();sound.setHorn(false);if(buttons.current.clear())showHeld(0);
    for(const [id,button] of capture.current){if(button.hasPointerCapture(id))button.releasePointerCapture(id);}
    capture.current.clear();sim.releaseDriveInput();
   };
   function apply(){
    const a=settings.current;
    weatherController.setMode(a.weather);render?.setQuality(a.quality,deviceRef.current.constrained);render?.setWeather(a.weather);render?.setColor(a.paint);sim.setPreset(a.handling as Parameters<typeof sim.setPreset>[0]);applyWeatherGrip();
    setPrefs({...a});
   }
   apply();
   function updateRoute(){
    const record=goal?navigatorGraph?.routeFrom(sim.getState().x,sim.getState().z,goal):null;path=record?.points;routeDistance=record?.distance??0;
    setRoute(path?(routeDistance>=1000?(routeDistance/1000).toFixed(2)+' km':Math.round(routeDistance)+' m'):'');
   }
   let benchmarkEpoch=0;
   const returnGate=createRideReturnGate();
   let afterReturn:{action:string;value?:string}|undefined;
   const beginReturn=()=>{
    returnGate.start(performance.now());setReturnPhase('loading');halt=true;clear();snap=true;setPaused(true);
    // Restore the rider as stream focus immediately, but do not update
    // physics until a rendered frame confirms the local world is ready.
    render?.viewBuilding(null);site=null;setLandmarkView('');
   };
   const inspectBuilding=(id:number)=>{
    const found=data.buildings.find(b=>b.id===id&&!b.part)??(citywide?packedInspectionCandidates.find(b=>b.id===id):undefined);
    if(!found||!render?.viewBuilding(id,sim.getState()))return false;
    site=id;halt=true;clear();snap=true;setPaused(true);setLandmarkView(buildingName(found));return true;
   };
   cmd.current=(action,value)=>{
    if(action==='clear-input'){clear();return;}
    if(sessionExpired)return;
    if(action==='responsive-quality'){render?.setQuality(settings.current.quality,deviceRef.current.constrained);return;}
    if(action==='retry-return'&&returnGate.phase==='failed'&&!loadingStart){const p=sim.getState();city?.retryLocal(p.x,p.z);beginReturn();return;}
    if(returnGate.phase!=='idle'&&['building','reset','pause','camera'].includes(action))return;
    if(returnGate.phase==='loading'&&action==='spawn')return;
    if(site!==null&&loadingStart&&['building','reset','pause','camera'].includes(action))return;
    if(action==='building'){
     if(loadingStart)return;
     if(inspectBuilding(Number(value)))setLinkNotice(null);
     return;
    }
    if(site!==null && (['reset','pause','camera'].includes(action)||(!city&&action==='spawn'))){
     if(city){
      afterReturn=action==='pause'?undefined:{action,value};beginReturn();return;
     }
     site=null;halt=false;render?.viewBuilding(null);clear();snap=true;setPaused(false);setLandmarkView('');
     if(action==='pause')return;
    }
    if(action==='camera'){mode=(mode+1)%3;setCamera(mode);}
    if(action==='pause'){halt=!halt;clear();setPaused(halt);}
    if(action==='map'){shown=!shown;mapChoice.current=shown;showMap(shown);}
    if(action==='map-default'&&mapChoice.current===null){shown=value==='true';showMap(shown);}
    if(action==='reset'){benchmarkEpoch++;sim.recoverHere();snap=true;clear();sound.recover();}
    if(action==='sound')void sound.toggle();
    if(action==='cancel-start'&&loadingStart){
     jump++;jumpController?.abort();jumpController=undefined;loadingStart=false;reentryStart=spawn.id;clear();
     setPose(p=>({...p,tiles:'loaded'}));setStartError('Start change cancelled. Your ride is still here.');c.focus({preventScroll:true});return;
    }
    if(action==='spawn'){
     const spot=data.landmarks.find(s=>s.id===value);if(!spot)return;benchmarkEpoch++;
     const recover=(land:typeof spawn)=>{
      const moved=sim.tryRelocate(land);
      if(!moved.ok){
       reentryStart=spawn.id;clear();
       setStartError(moved.reason==='loading'||moved.reason==='unavailable'
        ?'This start is not ready. Your ride is still here. Try again or choose another start.'
        :'This start is currently blocked. Your ride is still here. Try again or choose another start.');
       c.focus({preventScroll:true});return;
      }
      spawn=land;reentryStart=land.id;areaTracker.reset();setPlaces(land.id);setStartError('');setLinkNotice(null);snap=true;clear();updateRoute();
      // An explicitly chosen new start does not need the old, unavailable
      // neighborhood. After relocation, gate the new local rendered world.
      if(city&&(site!==null||returnGate.phase!=='idle')){afterReturn=undefined;beginReturn();}
      else c.focus({preventScroll:true});
     };
     if(!city){recover(spot);return;}
     const request=++jump;jumpController?.abort();const controller=jumpController=new AbortController();
     reentryStart=spot.id;loadingStart=true;clear();setStartError('');setPose(p=>({...p,tiles:'spawning'}));c.focus({preventScroll:true});
     void readySpawn(city,spot,controller.signal).then(land=>{if(!stop&&!sessionExpired&&request===jump){jumpController=undefined;loadingStart=false;setPose(p=>({...p,tiles:'loaded'}));recover(land);}}).catch(error=>{
      if(!stop&&!sessionExpired&&request===jump){jumpController=undefined;if(isAccessExpired(error)){expire();return;}reentryStart=spawn.id;loadingStart=false;setPose(p=>({...p,tiles:'loaded'}));setStartError('Could not load this start. Your ride is still here. Choose a start to retry.');}
     });
    }
    if(action==='goal'){goal=value??'';setDestination(goal);setPose(p=>({...p,progress:Infinity}));updateRoute();c.focus({preventScroll:true});}
    if(value&&['quality','weather','handling','paint','street','controls'].includes(action)){
     settings.current={...settings.current,[action]:value};apply();try{storage?.setItem('blr-ride-prefs-3',JSON.stringify(settings.current));}catch{}
    }
   };
   const held=new Set<string>();
   const keydown=(e:KeyboardEvent)=>{
    if(rotation.current||sessionExpired||modal.current||document.querySelector('dialog[open]'))return;
    if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing||e.defaultPrevented||!keys.has(e.code))return;
    const native=nativeCockpitControl(e.target);
    if(menu.current){
     if(e.code==='Escape'){
      const action=cockpitEscapeAction(native,e.defaultPrevented,e.isComposing,e.repeat);
      if(action==='close'){e.preventDefault();closePanel();return;}
      if(action==='leave-native'){
       const panel=panelRef.current,epoch=focusEpoch.current,target=e.target;
       requestAnimationFrame(()=>{
        if(!e.defaultPrevented&&epoch===focusEpoch.current&&panel===panelRef.current&&!rotation.current&&!modal.current&&document.activeElement===target)
         focusPanelEntry(panel);
       });
      }
     }
     return; // All other panel keys belong to their native controls.
    }
    if(native||e.target instanceof HTMLElement&&['BUTTON','A'].includes(e.target.tagName)&&e.code==='Space')return;
    e.preventDefault();if(e.repeat)return;held.add(e.code);
    if(e.code==='KeyC')cmd.current('camera');if(e.code==='KeyR')cmd.current('reset');if(e.code==='Escape')cmd.current('pause');if(e.code==='KeyM')cmd.current('map');
   };
   const focusInput=(e:FocusEvent)=>{if(nativeCockpitControl(e.target))clear();};
   const keyup=(e:KeyboardEvent)=>{held.delete(e.code);if(e.code==='KeyH')sound.setHorn(false);};
   let visibleAudio=true;
   pauseForAccess=()=>{halt=true;returnGate.cancel();afterReturn=undefined;loadingStart=false;jump++;jumpController?.abort();clear();sound.setVisible(false);};
   const visibility=()=>{
    const visible=!document.hidden&&!rotation.current;
    if(!visible){clear();if(benchmark){benchmarkEpoch++;benchmarkPrevious=undefined;}}
    if(visible!==visibleAudio){visibleAudio=visible;sound.setVisible(visible);}
   };
   const lost=(e:Event)=>{e.preventDefault();clear();weatherController.dispose();cancelAnimationFrame(frame);sound.setVisible(false);returnGate.cancel();setReturnPhase('idle');setReady(false);setMessage('The graphics context was lost. Restart the ride to recover.');};
   c.addEventListener('webglcontextlost',lost);window.addEventListener('keydown',keydown);window.addEventListener('keyup',keyup);window.addEventListener('blur',clear);window.addEventListener('focusin',focusInput);document.addEventListener('visibilitychange',visibility);
   cleanup=()=>{
    weatherController.dispose();delete c.dataset.weatherGrip;delete c.dataset.weatherFreshness;
    jumpController?.abort();const active=render;render=undefined;active?.dispose();sim.dispose();sound.dispose();
    c.removeEventListener('webglcontextlost',lost);window.removeEventListener('keydown',keydown);window.removeEventListener('keyup',keyup);window.removeEventListener('blur',clear);window.removeEventListener('focusin',focusInput);document.removeEventListener('visibilitychange',visibility);cmd.current=()=>{};clear();
   };
   let benchmarkPrevious:number|undefined,benchmarkFirst=true;
   function loop(now:number){
    if(stop||sessionExpired||!render)return;
    frame=requestAnimationFrame(loop);
    try{
    const dt=Math.min(.083,Math.max(0,(now-prev)/1000));prev=now;
    const visible=!document.hidden&&!rotation.current;
    if(visible!==visibleAudio)visibility();
    if(!visible){benchmarkPrevious=undefined;benchmark?.rideFrame(undefined,now,benchmarkEpoch);return;}
    const benchmarkStart=benchmark?performance.now():0;
    if(benchmark&&benchmarkPrevious!==undefined)benchmark.sample('frame.interval',now-benchmarkPrevious);
    if(benchmark)benchmarkPrevious=now;
    const input=idle();
    const ridden=!halt&&returnGate.phase==='idle'&&!loadingStart&&!menu.current&&!modal.current;
    if(ridden){
     const active=(action:DriveAction,...codes:string[])=>buttons.current.has(action)||codes.some(key=>held.has(key));
     let pad:Gamepad|null|undefined;try{pad=Array.from(navigator.getGamepads?.()??[]).find(p=>p?.connected);}catch{/* Embedded browser blocks gamepad access. */}
     pad=gamepad.read(pad);
     const thumb=pad?.axes[0]??0;
     input.steer=(active('right','KeyD','ArrowRight')?1:0)-(active('left','KeyA','ArrowLeft')?1:0);
     if(!input.steer&&Math.abs(thumb)>.14)input.steer=thumb;
     input.throttle=active('go','KeyW','ArrowUp')?1:pad?.buttons[7]?.value??0;
     input.brakeThenReverse=held.has('KeyS')||buttons.current.has('brake-reverse');
     input.brake=(held.has('ArrowDown')||held.has('Space'))?1:pad?.buttons[6]?.value??0;
     input.reverse=held.has('KeyB')?1:pad?.buttons[2]?.pressed?1:0;
    }
    const currentPose=sim.getState();weatherController.update(currentPose.x,currentPose.z);
    const p=ridden?sim.update(dt,input):currentPose;
    if(benchmark){benchmark.gauge('ride.inputThrottle',input.throttle);benchmark.gauge('ride.speedKph',Math.abs(p.speed)*3.6);benchmark.rideFrame(ridden?p:undefined,now,benchmarkEpoch);}
    const environment=settings.current.weather;
    const rain=environment==='Wet'?.6:environment==='Live'&&weatherSample?.isWet
      ?Math.max(.24,Math.min(1,(weatherSample.rainMm||weatherSample.precipitationMm)/2)):0;
    sound.update(now,p,input.throttle,rain,c.dataset.tunnelLighting==='covered',settings.current.street==='On',!ridden,ridden&&held.has('KeyH'));
    render.draw(p,dt,mode,snap,input.brake>0||p.brakePressure>.08,ridden,settings.current.street==='On');snap=false;
    if(returnGate.phase==='loading'){
     const returned=returnGate.check(now,render.riderWorldStatus(p));
     if(returned==='failed')setReturnPhase('failed');
     else if(returned==='idle'){
      // All drive inputs accrued during inspection/re-loading are stale.
      clear();halt=false;setPaused(false);setReturnPhase('idle');
      const next=afterReturn;afterReturn=undefined;
      if(next)cmd.current(next.action,next.value);
      if(!modal.current&&!menu.current&&!rotation.current)c.focus({preventScroll:true});
     }
    }
    if(benchmark&&benchmarkFirst){benchmark.sample('launch.firstRender',performance.now());benchmarkFirst=false;}
    if(now-lastUI>125){
      lastUI=now;if(now-clockUpdate>3500){clock=getBengaluruClock();clockUpdate=now;}if(goal&&now-lastRoute>800){lastRoute=now;updateRoute();}const activeDeck=city?.sampleSurface(p.x,p.z,p.y-.82)?.grade;
      const road=rideRoadLabel(p.rideSurface,activeDeck,activeDeck||p.rideSurface==='ground'?null:geo.nearestRoad(p.x,p.z,32));
      const dest=data.landmarks.find(s=>s.id===goal);
      const nearby=data.places?.map(place=>({place,d:Math.hypot(p.x-place.x,p.z-place.z)})).filter(x=>x.d<245).sort((a,b)=>a.d-b.d)[0]?.place;
      setPose({speed:Math.round(p.speed*3.6),gear:p.gear,rpm:p.rpm,blockedBy:p.blockedBy,...areaTracker.read(p.x,p.z,!activeDeck||Math.abs(activeDeck.height)<=.3),...road,nearby:nearby?.name??'',progress:dest?Math.hypot(dest.x-p.x,dest.z-p.z):0,tiles:loadingStart?'spawning':'loaded',reversing:p.reversing,surface:p.rideSurface,busRetrying:c.dataset.cityBusData==='retrying',trafficStalled:c.dataset.cityTrafficStalled==='true',light:clock.timeLabel+' · '+(clock.phase==='twilight'?'Twilight':clock.phase==='night'?'Night':'Daylight'),grade:activeDeck&&Math.abs(activeDeck.height)>.3?(activeDeck.height>0?'Flyover':'Underpass'):''});
      if(map.current&&shown){const cityMap=render.cityMap(p.x,p.z);fill(map.current,data,p,path,cityMap?.outlines??render.sceneryForMap(p.x,p.z),cityMap);}
    }
    if(benchmark)benchmark.sample('frame.cpuWork',performance.now()-benchmarkStart);
    }catch{weatherController.dispose();cancelAnimationFrame(frame);sound.setVisible(false);setReady(false);setMessage('The ride stopped unexpectedly. Reload the sector to recover.');}
   }
   setWorld(data);setCitySnapshot(city?.snapshotStats??null);setReady(true);setMessage('');setPlaces(spawn.id);
   const requested=params.get('building'),building=resolveLinkedBuilding(requested,citywide?cityBuildingShowcase:buildingShowcase,requested!==null?inspectionCandidates(data.buildings,citywide):data.buildings);
   const buildingUnavailable=requested!==null&&(!building||!inspectBuilding(building.id));
   setLinkNotice(rideLinkNotice(initial.issue,buildingUnavailable,spawn.name));
   frame=requestAnimationFrame(loop);
  };
  closePanel('none');setAccessRenewal('');setWorld(null);setCitySnapshot(null);setLinkNotice(null);setReady(false);setPaused(false);setReturnPhase('idle');setLandmarkView('');setCamera(0);showMap(true);setDestination('');setRoute('');setLocalWeather(null);setAudio(false);setAudioUnavailable(false);setMessage('Loading world and physics…');
  read().catch(e=>{if(!stop){if(isAccessExpired(e)){expire();return;}release();if(!sessionExpired)setMessage(e instanceof Error?e.message:'Could not start the ride.');}});
  return ()=>{stop=true;abort.abort();cancelAnimationFrame(frame);release();if(benchmark)delete window.__namooruRideBenchmark;benchmarkRef.current=null;};
 },[attempt]);
 const downloadBenchmark=()=>{
  const record=benchmarkRef.current,c=canvas.current;if(!record||!c)return;
  try{
   const report=buildRideBenchmarkReport(record,{
    start:places,quality:prefs.quality,street:prefs.street,environment:prefs.weather,handling:prefs.handling,
    controls:touchControls?'Touch':'Keyboard/controller',device:device.os,
    viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},canvas:{width:c.width,height:c.height}
   });
   const blob=new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'});
   const url=URL.createObjectURL(blob),link=document.createElement('a');
   link.href=url;link.download='namooru-ride-benchmark.json';document.body.appendChild(link);
   try{link.click();setBenchmarkStatus('Report download requested.');}
   finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),6000);}
  }catch{setBenchmarkStatus('Could not export the report. Try again.');}
 };
 const syncPressed=(changed:boolean)=>{if(changed)showHeld(buttons.current.mask());};
 const releasePointer=(id:number)=>{capture.current.delete(id);syncPressed(buttons.current.end(id));};
 const touch=(action:DriveAction,label:string)=><button type="button" aria-label={label}
  data-action={action} data-held={buttons.current.has(action)} disabled={paused||garage||mapDetails||toolsShown||locationsShown||modalOpen||rotationRequired||pose.tiles==='spawning'}
  onContextMenu={e=>e.preventDefault()}
  onPointerDown={e=>{
   if(modal.current||rotation.current||(e.pointerType==='mouse'&&e.button!==0))return;
   e.preventDefault();try{e.currentTarget.setPointerCapture(e.pointerId);capture.current.set(e.pointerId,e.currentTarget);}catch{return;}
   syncPressed(buttons.current.start(e.pointerId,action));
  }}
  onPointerUp={e=>releasePointer(e.pointerId)} onPointerCancel={e=>releasePointer(e.pointerId)} onLostPointerCapture={e=>releasePointer(e.pointerId)}
  onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();e.stopPropagation();if(!e.repeat&&!modal.current&&!rotation.current)syncPressed(buttons.current.start('key-'+action,action));}}}
  onKeyUp={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();syncPressed(buttons.current.end('key-'+action));}}}
  onBlur={()=>syncPressed(buttons.current.end('key-'+action))}
 ><DriveControlFace action={action}/></button>;
 const environmentLabel=prefs.weather==='Live'?(pose.light||'Live Bengaluru time')+(localWeather?' · '+localWeather.condition.replaceAll('-',' ')+' · '+Math.round(localWeather.temperatureC)+'°C'+(localWeather.stale?' (stale estimate)':''):' · weather unavailable'):prefs.weather==='Wet'?'Simulated wet road':prefs.weather==='Night'?'Simulated night':cityMode?'Simulated daylight · mapped streets · simulated street life':'Simulated daylight · interpreted scenery';
 const rideNotice=startError||(pose.tiles==='spawning'?'Loading your start…':pose.blockedBy?boundaryLabels[pose.blockedBy]:'')||(pose.trafficStalled&&pose.blockedBy==='traffic'?'Traffic is waiting for a mapped connection. Turn back or switch Street life off in Setup.':'')||linkNotice?.text;
 const showLinkNotice=!!linkNotice&&rideNotice===linkNotice.text;
 const useTool=(action:'map'|'camera'|'sound')=>{cmd.current(action);if(compact&&action!=='sound')closeCockpitPanel();};
 const pauseButton=<button type="button" className="cockpit-pause" title={paused?'Resume':'Pause'} aria-label={paused?'Resume ride':'Pause ride'} onClick={()=>{if(toolsShown)closePanel('none');cmd.current('pause');}} disabled={!ready||returnPhase!=='idle'} ><RideGlyph name={paused?'play':'pause'}/>{!mobileRide&&<span>{paused?'Resume':'Pause'}</span>}</button>;
 return <div className="ride" data-input={touchControls?"touch":"keyboard"} data-device-os={device.os} data-compact={compact} data-mobile-ride={mobileRide} data-rotation-required={rotationRequired} data-panel-open={toolsShown||garage||mapDetails||locationsShown} data-modal-open={modalOpen} data-paused={paused} data-return-phase={returnPhase} data-map-open={mapShown} onPointerDown={e=>{if(!rotation.current&&e.target===canvas.current)canvas.current?.focus();}}>
  <div className="ride-live-content" inert={rotationRequired||!!accessRenewal}>
  <canvas ref={canvas} className="ride-canvas" aria-label="Interactive three-dimensional motorcycle view" tabIndex={0}/>
  <section className="sector-tag" aria-label="Current location"><p className="hud-label"><HudIcon name="pin"/> FREE RIDE · {pose.areaSource==='bus-stop'?'NEAR BUS STOP':cityMode?'BENGALURU CITY':west?'MAJESTIC EXPANSION':'CENTRAL SECTOR'}</p><h1 data-testid="ride-area-name" data-area-source={pose.areaSource} title={pose.areaSource==='bus-stop'?`${pose.area} · mapped bus stop ${pose.stopDistance} m away`:pose.area}>{pose.area}</h1>{pose.road&&<p className="hud-road-name" data-testid="ride-road-name" title={pose.road}>{pose.road}</p>}{pose.grade&&<p className="road-nearby">{pose.grade} · estimated grade</p>}{pose.surface!=='road'&&<p className="road-nearby" data-testid="ride-surface">{pose.surface==='divider'?'Raised median · reduced grip':pose.surface==='ground'?'Open ground · reduced grip':'Footpath · reduced grip'}</p>}{pose.roadKn&&<p className="road-nearby road-kannada" lang="kn">{pose.roadKn}</p>}{pose.nearby&&<p className="road-nearby">Near {pose.nearby}</p>}<small>{environmentLabel}</small>{ready&&cityMode&&pose.busRetrying&&<span className="bmtc-data-status" role="status">Bus stops unavailable · retrying</span>}</section>
  <div className="ride-actions" aria-label="Ride controls">
   <button type="button" className="cockpit-search" id="ride-place-trigger" onClick={e=>locationsShown?closeCockpitPanel():openPanel('locations',e.currentTarget)}
    disabled={!ready||pose.tiles==='spawning'||returnPhase==='loading'} aria-label="Find a place" title="Find a place" aria-expanded={locationsShown} aria-haspopup="dialog">
    <RideGlyph name="search"/>{!mobileRide&&<span>Find a place</span>}
   </button>
   {mobileRide&&<button className="cockpit-map" type="button" aria-pressed={mapShown} aria-label="Ride map" title="Map" onClick={()=>useTool('map')} disabled={!ready}><RideGlyph name="map"/></button>}
   <InstallApp onDialogChange={onModalChange} blocked={rotationRequired||!!accessRenewal}/>
   {compact&&<><button type="button" className="cockpit-menu" id="ride-menu-trigger" onClick={e=>toolsShown?closeCockpitPanel():openPanel('tools',e.currentTarget)} disabled={!ready}
     aria-expanded={toolsShown} aria-label="Ride menu" title="Ride menu" aria-controls="ride-tools"><RideGlyph name="menu"/>{!mobileRide&&<span>Ride menu</span>}</button>{pauseButton}</>}
   <div id="ride-tools" className="ride-tools" hidden={compact&&!toolsShown} aria-label={compact?'Ride options':undefined} role={compact?'region':undefined}>
    {compact&&<div className="ride-menu-status"><span className="menu-kicker">COCKPIT / OPTIONS</span><strong>{pose.road||pose.area}</strong><small>{environmentLabel}</small></div>}
    <button id="ride-tools-first" onClick={()=>useTool('map')} disabled={!ready} aria-pressed={mapShown}><RideGlyph name="map"/><span>{compact?(mapShown?'Hide map & starts':'Map & starts'):'Map'}</span></button>
    <button onClick={()=>useTool('camera')} disabled={!ready||returnPhase!=='idle'}><HudIcon name="camera"/><span>Camera: {cameraLabels[camera]}</span></button>
    <button id="ride-details-trigger" onClick={e=>mapDetails?closePanel():openPanel('details',e.currentTarget)} aria-expanded={mapDetails} disabled={!ready||returnPhase!=='idle'}><HudIcon name="details"/><span>Street details</span></button>
    <button id="ride-setup-trigger" onClick={e=>garage?closePanel():openPanel('setup',e.currentTarget)} aria-expanded={garage} disabled={!ready}><HudIcon name="setup"/><span>Setup</span></button>
    <button onClick={()=>useTool('sound')} disabled={!ready||audioUnavailable} aria-pressed={audio} aria-label="Ride sound"><HudIcon name={audio?'sound':'muted'}/><span>{audio?'Sound: on':'Sound: off'}</span></button>
    <a className="sector-link" href={cityMode?'/play?world=west':'/play'}><HudIcon name="arrow"/>{cityMode?'Majestic routes':'City free ride'}</a>
    {!compact&&pauseButton}
    {mobileRide&&<>
     <button type="button" onClick={()=>{closeCockpitPanel();cmd.current('reset');}} disabled={!ready||returnPhase!=='idle'}><RideGlyph name="recover"/> Recover here</button>
     <Link className="sector-link" href="/explore">Explore map</Link><Link className="sector-link" href="/buildings">Buildings</Link>
     <Link className="sector-link" href="/cinematic">Watch</Link><Link className="sector-link" href="/">Home &amp; install</Link>
    </>}
    {compact&&<button onClick={closeCockpitPanel} type="button">Close menu</button>}
   </div>
  </div>
  {mapDetails&&world&&ready&&<StreetDetails world={world} mode={cityMode?'city':west?'west':'central'} snapshot={citySnapshot} close={closeCockpitPanel} inspect={id=>{closePanel('canvas');cmd.current('building',String(id));}}/>}
  {garage&&ready&&<section className="ride-setup" aria-label="Ride setup">
   <header className="game-panel-head"><div><small>RIDE CONFIGURATION</small><h2>Setup</h2></div><button type="button" id="ride-setup-close" onClick={closeCockpitPanel} aria-label="Close setup">×</button></header>
   <label>Handling<select aria-label="Handling" value={prefs.handling} onChange={e=>cmd.current('handling',e.target.value)}><option value="balanced">Balanced</option><option value="arcade">Arcade</option><option value="simulation">Simulation-inspired</option><option value="assisted">Assisted</option></select></label>
   <label>Controls<select aria-label="Controls" value={prefs.controls} onChange={e=>cmd.current('controls',e.target.value)}><option value="Auto">Auto ({touchControls?'Touch':'Keyboard / controller'})</option><option>Touch</option><option>Keyboard</option></select></label>
   <label>Quality<select aria-label="Quality" value={prefs.quality} onChange={e=>cmd.current('quality',e.target.value)}><option>Auto</option><option>Low</option><option>High</option></select></label>
   <label>Environment<select aria-label="Environment" value={prefs.weather} onChange={e=>cmd.current('weather',e.target.value)}><option value="Live">Live Bengaluru time and weather</option><option>Day</option><option>Wet</option><option>Night</option></select></label>
   {cityMode&&<label>Traffic and pedestrians<select aria-label="Street life" value={prefs.street} onChange={e=>cmd.current('street',e.target.value)}><option>On</option><option>Off</option></select></label>}
   <label>Tank finish<input aria-label="Tank finish" type="color" value={prefs.paint} onChange={e=>cmd.current('paint',e.target.value)}/></label>
   {audioUnavailable&&<small role="status">Sound is unavailable in this browser.</small>}
   {benchmarkMode&&<fieldset className="ride-benchmark-tools">
    <legend>Performance benchmark</legend>
    <p>Local only. Choose a quality and ride for 45 seconds, then return here to download the JSON report. Save before resetting; reset clears startup readings.</p>
    <button type="button" onClick={downloadBenchmark}>Download benchmark</button>
    <button type="button" onClick={()=>{benchmarkRef.current?.reset();setBenchmarkStatus('Measurements reset. Close Setup and ride to begin.');}}>Reset measurements</button>
    <small role="status" aria-live="polite">{benchmarkStatus}</small>
   </fieldset>}
  </section>}
  {ready&&<><SpeedHud speed={pose.speed} gear={pose.gear} rpm={pose.rpm} reversing={pose.reversing}/>
   {mapShown&&<section className="navmap" aria-label="Sector navigation"><div className="map-title"><span><RideGlyph name="map"/> RADAR</span><button type="button" aria-label="Hide map" onClick={()=>cmd.current('map')}>×</button></div><canvas width={222} height={168} ref={map} aria-label="North-up map: surface roads, mapped buildings, signals and grade-separated structures"/><label>Start<select aria-label="Start" disabled={returnPhase==='loading'||pose.tiles==='spawning'} value={places} onChange={e=>cmd.current('spawn',e.target.value)}>{world?.landmarks.filter(l=>!l.id.startsWith('grade-')).map(l=><option key={l.id} value={l.id}>{l.name}</option>)}{cityMode&&world?.landmarks.some(l=>hebbalGradeIds.has(l.id))&&<optgroup label="Hebbal flyover and ramps">{world.landmarks.filter(l=>hebbalGradeIds.has(l.id)).map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>}{cityMode&&world?.landmarks.some(l=>(l.gradeLevel??0)<0&&!l.gradeUnnamed)&&<optgroup label="Drivable underpasses">{world.landmarks.filter(l=>(l.gradeLevel??0)<0&&!l.gradeUnnamed).map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>}{cityMode&&world?.landmarks.some(l=>(l.gradeLevel??0)>0&&!hebbalGradeIds.has(l.id)&&!l.gradeUnnamed)&&<optgroup label="Other flyovers and bridges">{world.landmarks.filter(l=>(l.gradeLevel??0)>0&&!hebbalGradeIds.has(l.id)&&!l.gradeUnnamed).map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>}{cityMode&&world?.landmarks.some(l=>l.gradeUnnamed)&&<optgroup label="More mapped approaches (unnamed)">{world.landmarks.filter(l=>l.gradeUnnamed).map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>}</select></label>
   {cityMode?<small>Free ride · pick a neighborhood to start</small>:<label>Route<select aria-label="Route" value={destination} onChange={e=>cmd.current('goal',e.target.value)}><option value="">Free ride</option>{world?.landmarks.filter(l=>l.id!==places).map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>}
   {destination&&<p className="route-output">{route?pose.progress<16?'At destination':route+' mapped route':'Select a different start and destination'}</p>}</section>}
   <div className="instructions"><kbd>W</kbd> accelerate <kbd>S</kbd> brake / hold to reverse <kbd>B</kbd> reverse shortcut <kbd>A</kbd><kbd>D</kbd> steer <kbd>C</kbd> camera <kbd>R</kbd> recover <kbd>H</kbd> horn (sound on) <kbd>Esc</kbd> pause <button disabled={returnPhase!=='idle'} onClick={()=>cmd.current('reset')}>Recover here</button></div>
   {touchControls&&<section className="touch" aria-label="Touch driving controls">
    <div className="touch-steer">{touch('left','Steer left')}{touch('right','Steer right')}</div>
    {!mobileRide&&<button type="button" className="touch-recover" aria-label="Recover here" disabled={returnPhase!=='idle'} onClick={()=>cmd.current('reset')}>↻</button>}
    <div className="touch-pedals">{touch('brake-reverse','Brake or hold to reverse')}{touch('go','Accelerate')}</div>
   </section>}
   {rideNotice&&<p className="ride-boundary" data-testid={showLinkNotice?'ride-link-notice':undefined} data-actionable={pose.tiles==='spawning'||showLinkNotice} role="status">{rideNotice}{pose.tiles==='spawning'&&<> <button type="button" onClick={()=>cmd.current('cancel-start')}>Cancel start</button></>}{showLinkNotice&&<><button type="button" id="ride-link-place-trigger" disabled={returnPhase==='loading'} onClick={e=>openPanel('locations',e.currentTarget)}>Find another place</button>{linkNotice?.buildingUnavailable&&<Link href="/buildings">Explore buildings</Link>}<button type="button" aria-label="Dismiss link notice" onClick={()=>{setLinkNotice(null);canvas.current?.focus({preventScroll:true});}}>Dismiss</button></>}</p>}</>}
  {message&&<section className="ride-overlay" role="status"><p className="game-overline"><span className="hud-dot"/> NAMOORU-RCB / FREE RIDE</p><h2>{message.startsWith('Loading')?'The city awaits.':message}</h2>{message.startsWith('Loading')&&<div className="game-loading-track" aria-hidden="true"><span/></div>}{message.startsWith('Loading')?<><p>{message}</p><button type="button" onClick={()=>retry(a=>a+1)}>Restart loading</button></>:<><button className="primary" onClick={()=>retry(a=>a+1)}>Retry</button> <Link href={cityMode?"/play?world=central":"/explore"}>{cityMode?"Try the Central ride":"Open the atlas"}</Link></>}</section>}
  {ready&&returnPhase!=='idle'&&<section className="ride-overlay game-pause" aria-label="Returning to ride" role="status"><p className="game-overline"><span className="hud-dot"/> FREE RIDE / RETURNING</p><h2>{returnPhase==='loading'?'Loading your ride…':'Could not load your ride.'}</h2><p>Your bike is right where you left it. {returnPhase==='loading'?'Restoring the nearby streets and scenery before driving resumes.':'Check your connection and retry.'}</p>{returnPhase==='loading'?<div className="game-loading-track" aria-hidden="true"><span/></div>:<div className="game-pause-actions"><button type="button" className="primary" disabled={pose.tiles==='spawning'} onClick={()=>cmd.current('retry-return')}>Retry return</button><button type="button" id="ride-return-place-trigger" disabled={pose.tiles==='spawning'} onClick={e=>openPanel('locations',e.currentTarget)}>Choose another start</button></div>}</section>}
  {paused&&ready&&returnPhase==='idle'&&(landmarkView?<section className="building-view-banner" aria-label="Building view"><small>BUILDING VIEW · RIDER PAUSED</small><h2>{landmarkView}</h2><button onClick={()=>cmd.current('pause')}>Back to the ride</button></section>:!(garage||mapDetails||toolsShown||locationsShown)&&<section className="ride-overlay game-pause" aria-label="Ride paused"><p className="game-overline"><span className="hud-dot"/> FREE RIDE / PAUSED</p><h2>Take a breather.</h2><p>Your bike is right where you left it.</p><button className="primary game-resume" onClick={()=>cmd.current('pause')}><RideGlyph name="play"/> Resume ride</button><div className="game-pause-actions"><button id="ride-paused-setup-trigger" onClick={e=>openPanel('setup',e.currentTarget)}><HudIcon name="setup"/> Setup</button><button id="ride-paused-place-trigger" onClick={e=>openPanel('locations',e.currentTarget)}><RideGlyph name="search"/> Find a place</button></div></section>)}
  <footer className="ride-credit"><a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> · ODbL · {cityMode?'Simulated traffic and pedestrians':'No live traffic'}{prefs.weather==='Live'&&localWeather&&<> · <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo estimate</a></>}</footer>
  {locationsShown&&!rotationRequired&&world&&ready&&
   <RideLocationPicker places={world.landmarks} current={places} mobile={mobileRide} onChoose={choosePlace} onClose={closeCockpitPanel}/>}
  </div>
  {accessRenewal&&<section className="ride-overlay" role="alertdialog" aria-modal="true" aria-labelledby="ride-access-heading"><h2 id="ride-access-heading">Ride access expired</h2><p>Re-enter the passcode to return to your selected start. The ride is paused and no map requests will continue.</p><a ref={renewalLink} className="primary" href={accessRenewal}>Re-enter passcode</a></section>}
  {rotationRequired&&!accessRenewal&&<section ref={rotationPrompt} className="ride-rotation-gate" role="dialog" aria-modal="true"
   aria-labelledby="ride-rotate-heading" tabIndex={-1}>
   <div className="ride-rotation-card"><div className="ride-rotation-icon"><RideGlyph name="rotate"/></div>
    <small>NAMOORU-RCB · FREE RIDE</small><h1 id="ride-rotate-heading">Turn your device sideways</h1>
    <p>Riding on a phone or tablet requires landscape. If your screen doesn’t rotate, turn off rotation lock.</p>
    <small>Your position stays where you left it.</small>
    <Link href="/">Back to home</Link>
   </div>
  </section>}
 </div>;
}
