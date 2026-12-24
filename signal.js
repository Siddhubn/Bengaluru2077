// City Signal: nine deterministic chapters in a 125 s real-time timeline.
import * as T from './three.module.js';
import {project,inverse} from './geo.js';
import {streetPath} from './signal-activity.js';

const C=(title,kn,start,end,tile,lat,lon,shot,look,fov,note,key='')=>({title,kn,start,end,tile,lat,lon,shot,look,fov,note,key});
export const CHAPTERS=Object.freeze([
 C('Acquisition','ಬೆಂಗಳೂರು',0,8,'central',12.9773,77.5926,[[-1950,1760,2000],[-1300,1240,1470],[-740,815,950]],[[0,0,0],[30,0,20]],44,'Coordinates acquired. Central Bengaluru emerges from a dated OpenStreetMap snapshot.','acquire'),
 C('Reconstruction','ನಗರದ ನಕ್ಷೆ',8,20,'central',12.9743,77.5943,[[-740,815,950],[-620,710,870],[-250,525,660],[200,490,620]],[[0,0,0],[110,18,-80]],46,'Survey layers assemble: rail corridors, streets, building volumes, parks and water.','build'),
 C('Innovation District','ವೈಟ್‌ಫೀಲ್ಡ್',20,35,'whitefield',12.98423,77.73312,[[-820,530,1000],[-470,390,700],[-240,148,420],[-160,47,170]],[[0,4,0],[130,22,-140]],43,'Whitefield • commercial volumes follow mapped footprints. Façade details are illustrative.','innovation'),
 C('Street-Level Bengaluru','ಮಹಾತ್ಮ ಗಾಂಧಿ ರಸ್ತೆ',35,46,'central',12.9758,77.60544,[[275,16,110],[167,10,66],[79,7,32],[-55,13,18]],[[-130,8,10],[-240,13,-28]],57,'MG Road • vehicle movement is illustrative, not live traffic.','street'),
 C('Metro X-Ray','ನಮ್ಮ ಮೆಟ್ರೋ',46,60,'ulsoor',12.9751,77.6068,[[135,34,128],[84,45,151],[-40,64,170],[-168,87,125]],[[0,8,-30],[40,18,-70]],42,'Mahatma Gandhi Road station • an illustrative X-ray of mapped rail, not a surveyed station interior.','xray'),
 C('Connected Bengaluru','ನಮ್ಮ ಮೆಟ್ರೋ',60,72,'network',12.9280,77.6140,[[820,17800,3100],[270,21000,1680],[-800,23600,650]],[[-170,0,0],[80,0,-100]],53,'Mapped metro • color identifies known corridors. Dashes denote non-passenger Pink Line or construction and proposed alignments.','network'),
 C('Lakes and Green Spaces','ಹಲಸೂರು ಕೆರೆ',72,88,'ulsoor',12.9824,77.6192,[[360,239,-480],[330,156,-375],[285,101,-196],[260,78,38]],[[-65,0,0],[-180,0,55]],53,'Ulsoor Lake • the shoreline follows OpenStreetMap; ripples are generated in real time.','lake'),
 C('Bengaluru Heritage','ವಿಧಾನ ಸೌಧ',88,110,'central',12.979745,77.590617,[[606,241,535],[330,102,300],[199,57,175],[163,52,142],[131,41,122],[109,33,101]],[[0,15,0],[-15,23,-17]],36,'Vidhana Soudha • an original architectural approximation anchored to its mapped footprint.','heritage'),
 C('A City Reconstructed From Data','ಬೆಂಗಳೂರು',110,125,'central',12.979745,77.590617,[[112,36,107],[294,270,290],[780,665,870],[1910,1440,2110]],[[0,24,0],[0,32,0]],46,'namooru-RCB • a city reconstructed from data. Choose a location and keep exploring.','final')
]);
export const DURATION=125;
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
const ease=(a)=>a*a*(3-2*a);
const smoother=(a)=>a*a*a*(a*(a*6-15)+10);
export function chapterAt(time){return Math.max(0,CHAPTERS.findLastIndex(c=>time>=c.start));}
function curve(at, offsets) {
  return new T.CatmullRomCurve3(offsets.map(([x,y,z])=>new T.Vector3(at[0]+x,y,at[1]+z)),false,'centripetal');
}
const shots=CHAPTERS.map(c=>{
 const at=project(c);
 return {...c,at,camera:curve(at,c.shot), target:curve(at,c.look)};
});
const travelLens=new Set(['innovation','street','network','lake','heritage']);
const lookDummy=new T.Object3D();
export function sampleShot(time,{jump=false}={}){
 const i=chapterAt(time), s=shots[i], src=clamp((time-s.start)/(s.end-s.start));
 const frac=.16*ease(src)+.84*src;
 const position=s.camera.getPointAt(frac), target=s.target.getPointAt(frac);
 let fov=s.fov;
 if(s.key==='street'){
   const range=streetPath.length;
   const p=streetPath.at(range*(.27+.53*frac)), n=streetPath.at(range*(.40+.53*frac));
   position.set(p.x+p.dz*1.10,5.6+Math.sin(frac*Math.PI)*2.7,p.z-p.dx*1.10);
   target.set(n.x,7.4,n.z);
 }
 if(!jump&&i>0&&travelLens.has(s.key)){
  const delay=s.key==='network'?4:s.key==='heritage'?3.8:4.4;
  const t=clamp((time-s.start)/delay);
  if(t<1){
   const prior=shots[i-1], a=prior.camera.getPointAt(1), b=position.clone();
   const length=a.distanceTo(b), climb=Math.min(7500,Math.max(a.y,b.y,length*.30));
   position.lerpVectors(a,b,smoother(t)); position.y+=Math.max(0,climb-(a.y+b.y)*.30)*Math.sin(Math.PI*t)**2;
   target.lerpVectors(prior.target.getPointAt(1),target.clone(),smoother(t));
   fov=prior.fov+(s.fov-prior.fov)*ease(t);
  }
 }
 lookDummy.position.copy(position);lookDummy.lookAt(target);
 // Object3D looks down +Z, cameras down -Z.
 const facing=lookDummy.quaternion.clone().multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),Math.PI));
 const reveal=time<8?.12*ease(time/8):time<20?.12+.88*ease((time-8)/12):1;
 return {s,i,position,target,fov,facing,phase:reveal,xray:s.key==='xray'?Math.sin(Math.PI*src)**.65:0,transition:!jump&&travelLens.has(s.key)?Math.sin(Math.PI*clamp((time-s.start)/3.2))**7:0};
}

const el=id=>document.getElementById(id);
const timeLabel=x=>Math.floor(x/60)+':'+String(Math.floor(x%60)).padStart(2,'0');
export function createCitySignal({camera,orbit,shared,request,ready,failed,retry,failureMessage=()=>'Sector unavailable',invalidate,reset,guard,overlay,canPlay,reduced=false}){
 let active=false,playing=false,time=0,last=null,paintAt=-1,lastChapter=-1,directChapter=-1,pending=null,quiet=false,hidden=false,waiting=false,networkError=false,waitingTitle='',lastFailureMessage='';
 const timeline=el('signal-time'), buttons=el('signal-chapters'), facts=el('signal-facts'), root=document.body;
 const labels=CHAPTERS.map((s,i)=>{
   const b=document.createElement('button');b.type='button';b.textContent=String(i+1).padStart(2,'0');b.title=s.title;b.setAttribute('aria-label',s.title);
   b.onclick=()=>seek(reduced?Math.min(s.end-1,s.start+5):s.start+.02);buttons.append(b);return b;
 });
 const selectedTime=()=>pending?.time??time;
 const wanted=()=>{
   const i=chapterAt(selectedTime()),previous=lastChapter>=0?CHAPTERS[lastChapter].tile:null;
   const ids=[...new Set([CHAPTERS[i].tile,'network',CHAPTERS[i-1]?.tile,CHAPTERS[i+1]?.tile].filter(Boolean))];
   // Retain the prior displayed sector when it fits the existing four-tile
   // film request budget; do not expand the working set on a distant seek.
   if(previous&&ready(previous)&&ids.length<4&&!ids.includes(previous))ids.push(previous);
   return ids;
 };
 function playbackState(){
   const t=selectedTime(),b=el('signal-play');b.textContent=reduced?(t>=DURATION?'Replay':'Next still'):playing?'Pause':t>=DURATION?'Replay':'Play';
   b.setAttribute('aria-pressed',String(playing));
   el('signal-retry').hidden=!networkError;
   el('signal-state').textContent=networkError?failureMessage()+' · '+waitingTitle:waiting?'Loading mapped sector · '+waitingTitle:time>=DURATION?'Sequence complete':playing?'Live render':'Paused';
 }
 function showTime(t){
   // Round down to the slider's hundredth-second step, never into an unready chapter.
   const sliderTime=t===DURATION?DURATION:Math.min(CHAPTERS[chapterAt(t)].end-.01,Math.floor(t*100+1e-7)/100);
   timeline.value=sliderTime.toFixed(2);timeline.setAttribute('aria-valuetext',timeLabel(t)+' · '+CHAPTERS[chapterAt(t)].title);
   el('signal-clock').textContent=timeLabel(t)+' / '+timeLabel(DURATION);
 }
 function updateWaiting(chapter,wait){
   const err=wait&&failed(chapter.tile),title=wait?chapter.title:'',message=err?failureMessage():'';
   if(wait!==waiting||err!==networkError||title!==waitingTitle||message!==lastFailureMessage){
     waiting=wait;networkError=err;waitingTitle=title;lastFailureMessage=message;playbackState();
   }
 }
 function selectTime(t){
   pending={time:clamp(t,0,DURATION),direct:true};
   last=null;paintAt=-1;
   if(pending.time>=DURATION)playing=false;
   // A direct selection is visible on the timeline immediately, but the
   // caption/camera continue to describe the last actual rendered frame.
   showTime(pending.time);const chapter=CHAPTERS[chapterAt(pending.time)];
   updateWaiting(chapter,!ready(chapter.tile));invalidate();playbackState();
 }
 function enter(play=true){
   if(!canPlay())return;
   active=true;root.dataset.signal='active';orbit.enabled=false;
   const initial=time>=DURATION?0:time;
   playing=play&&!reduced;lastChapter=-1;directChapter=-1;
   timeline.max=DURATION;overlay(true,reduced);
   document.querySelector('.signal-panel')?.focus({preventScroll:true});
   selectTime(reduced?(initial||5):initial);
 }
 function leave(){
   if(!active&&root.dataset.signal!=='ready')return;
   active=false;playing=false;waiting=false;networkError=false;pending=null;last=null;root.dataset.signal='explore';orbit.enabled=true;
   camera.near=4;camera.fov=46;camera.updateProjectionMatrix();reset();
   overlay(false,false);invalidate();
   el('signal-open')?.focus({preventScroll:true});
 }
 function seek(t){
   if(!active)enter(false);
   if(!active||!Number.isFinite(t))return;
   selectTime(t);
 }
 function tick(now){
   if(!active)return null;
   // Latch the candidate before asking for its sector. A boundary cannot
   // advance either the playback clock or camera until that sector is ready.
   if(!pending){
     const next=playing&&last!==null?clamp(time+Math.min(.65,Math.max(0,now-last)),0,DURATION):time;
     pending={time:next,direct:false};
   }
   const chapter=CHAPTERS[chapterAt(pending.time)];
   request(wanted());
   const wait=!ready(chapter.tile);updateWaiting(chapter,wait);
   last=now;
   if(wait)return {active,waiting:true,failed:networkError,refresh:false};
   const next=pending;pending=null;
   const before=chapterAt(time);time=next.time;
   if(next.direct)directChapter=chapterAt(time);
   else if(before!==chapterAt(time))directChapter=-1;
   const ended=time>=DURATION&&playing;
   if(ended)playing=false;
   if(next.direct||ended)playbackState();
   if(Math.abs(paintAt-time)<.001&&!next.direct)return {active,waiting:false,refresh:false};
   // Explicit selection suppresses the incoming travel transition for the
   // entire selected chapter; natural playback crossings retain it.
   const state=sampleShot(time,{jump:directChapter===chapterAt(time)});paintAt=time;
   const {position,target,fov,facing,s,phase,xray,transition}=state;
   const adjusted=guard(position);
   camera.position.copy(adjusted);
   if(Math.abs(adjusted.y-position.y)<.15)camera.quaternion.copy(facing);
   else camera.lookAt(target);
   camera.near=adjusted.y<120?.80:4;camera.fov=fov;camera.updateProjectionMatrix();
   orbit.target.copy(target);
   shared.uSignal.value=1;shared.uSignalPhase.value=phase;
   shared.uSignalOrigin.value.set(...s.at);
   shared.uSignalRadius.value=s.key==='network'?8200:4800;
   shared.uSignalXray.value=xray;
   shared.uSignalGrain.value=quiet||reduced?0:.6+transition*.2;
   root.dataset.signalChapter=s.key;
   if(lastChapter!==state.i){
     labels.forEach((b,i)=>b.setAttribute('aria-current',i===state.i?'step':'false'));
     el('signal-sector').textContent=s.title;
     el('signal-kn').textContent=s.kn;
     el('signal-caption').textContent=s.note;
     lastChapter=state.i;
   }
   const p=inverse(adjusted.x,adjusted.z), heading=(Math.atan2(target.x-adjusted.x,-(target.z-adjusted.z))*180/Math.PI+360)%360;
   facts.textContent=p.lat.toFixed(5)+'° N   '+p.lon.toFixed(5)+'° E   /   '+Math.round(adjusted.y)+' m AGL   /   '+Math.round(heading)+'°   /   '+Math.round(fov)+'° FOV';
   showTime(time);
   root.style.setProperty('--signal-cut',String(quiet?0:transition*.11));
   // Only a ready sector reaches this frame; the renderer still owns the
   // final export-ready signal after a successful draw.
   return {...state,active,waiting:false,exportWaiting:false,exportFailed:false,refresh:true};
 }
 el('signal-watch').onclick=()=>enter(true);
 el('signal-open').onclick=()=>enter(true);
 el('signal-enter-atlas').onclick=leave;
 el('signal-explore').onclick=leave;
 el('signal-play').onclick=()=>{
   if(!active){enter(true);return;}
   const t=selectedTime();
   if(reduced){seek(t>=DURATION?0:Math.min(CHAPTERS[chapterAt(t)].end+.1,DURATION));return;}
   if(t>=DURATION){seek(0);playing=true;playbackState();return;}
   playing=!playing;last=null;playbackState();
 };
 el('signal-retry').onclick=()=>{retry(CHAPTERS[chapterAt(selectedTime())].tile);};
 el('signal-prev').onclick=()=>seek(CHAPTERS[Math.max(0,chapterAt(selectedTime())-1)].start+.02);
 el('signal-next').onclick=()=>seek(CHAPTERS[Math.min(CHAPTERS.length-1,chapterAt(selectedTime())+1)].start+.02);
 el('signal-replay').onclick=()=>{seek(0);playing=!reduced;playbackState();};
 timeline.oninput=e=>{playing=false;seek(Number(e.target.value));};
 el('signal-hud').onclick=()=>{hidden=!hidden;root.dataset.signalHud=hidden?'hidden':'visible';el('signal-hud').setAttribute('aria-pressed',String(hidden));};
 el('signal-clear').onclick=()=>{quiet=!quiet;paintAt=-1;el('signal-clear').setAttribute('aria-pressed',String(quiet));};
 el('signal-fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{el('signal-state').textContent='Fullscreen not available';}};
 document.addEventListener('visibilitychange',()=>{last=null;});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&active){e.preventDefault();leave();}});
 return {enter,leave,seek,tick,wanted,get active(){return active;},get time(){return time;},get selectedTime(){return selectedTime();},get playing(){return playing;}};
}
