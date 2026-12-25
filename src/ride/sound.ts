import type {BikePose} from './physics';
import {roadsterSpec} from './roadster-dynamics';

type RideSoundPose=Pick<BikePose,'rpm'|'speed'|'rideSurface'|'brakePressure'|'tireSlip'|'reversing'|'grounded'>;
const clamp=(value:number,max=1)=>Number.isFinite(value)?Math.min(max,Math.max(0,value)):0;
// Original modeled voice: a four-stroke, single-cylinder Xtreme 200R
// fires once per 720 degrees of crank rotation. Pulse timbre and horn
// pitch are modeled, not sampled or measured factory acoustics.
export const XTREME_HORN_HZ=420;
export const XTREME_HORN_GAIN=.19;
const surfaceTone={
 road:{g:.034,hz:1120},footpath:{g:.063,hz:710},divider:{g:.073,hz:480},ground:{g:.089,hz:390},
};

export function rideSoundMix(p:RideSoundPose,throttle:number,rain:number,covered:boolean,streetLife:boolean) {
 const rpm=clamp(p.rpm,10000),speed=clamp(p.speed,40),load=clamp(throttle),weather=clamp(rain),moving=clamp(speed/14);
 const surface=surfaceTone[p.rideSurface];
 return {
  engineHz:Math.max(8,rpm/120),engineG:p.reversing?.045:.083+load*.105+rpm*.0000025,
  motorHz:(covered?650:960)+load*1450+rpm*.12,
  crankHz:Math.max(16,rpm/60),mechanicalG:p.reversing?.006:.008+load*.013+rpm*.0000015,
  mechanicalHz:(covered?550:780)+rpm*.085,
  roadG:p.grounded?moving*(surface.g+weather*.028):0, roadHz:surface.hz+speed*22,
  windG:Math.pow(clamp(speed/26),1.8)*(covered?.032:.087),
  rainG:weather*(covered?.012:.085),
  brakeG:p.grounded?clamp(p.brakePressure)*clamp(speed/5)*(.008+clamp(p.tireSlip)*.07):0,
  cityG:streetLife?(covered?.004:.015)*(1-moving*.5):0,
 };
}

type Voice={filter:BiquadFilterNode;gain:GainNode};
export function createRideSound(onEnabled:(enabled:boolean)=>void,onUnavailable:()=>void) {
 let ctx:AudioContext|undefined,master:GainNode|undefined,engine:OscillatorNode|undefined,engineVoice:Voice|undefined,mechanical:OscillatorNode|undefined,mechanicalVoice:Voice|undefined,horn:OscillatorNode|undefined,hornVoice:Voice|undefined;
 let voices:Record<'road'|'wind'|'rain'|'brake'|'city',Voice>|undefined;
 let enabled=false,disposed=false,visible=true,paused=false,hornActive=false,muteTimer:ReturnType<typeof setTimeout>|undefined,lastUpdate=-Infinity,lastSurface:RideSoundPose['rideSurface']|undefined,lastReverse=false,lastCurb=-Infinity;
 function makeGraph() {
  const Ctor=window.AudioContext??(window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
  if(!Ctor)throw Error('Web Audio unavailable');
  const audio=ctx=new Ctor(),comp=audio.createDynamicsCompressor();
  comp.threshold.value=-11;comp.knee.value=18;comp.ratio.value=3;comp.connect(audio.destination);
  master=audio.createGain();master.gain.value=0;master.connect(comp);
  const voice=(type:BiquadFilterType,hz:number,q=.65):Voice=>{
   const filter=audio.createBiquadFilter(),gain=audio.createGain();
   filter.type=type;filter.frequency.value=hz;filter.Q.value=q;gain.gain.value=0;
   filter.connect(gain);gain.connect(master!);
   return {filter,gain};
  };
  engine=audio.createOscillator();
  // A phase-aligned decaying exhaust pulse plus a much quieter crank/valve
  // component. Harmonics keep the low-rpm thump audible on small speakers.
  // This is original synthesis, calibrated to the documented 199.6cc single.
  const real=new Float32Array(25),imag=new Float32Array(25);
  for(let n=1;n<real.length;n++){
   const amplitude=(.78*Math.exp(-n/9)+.20*Math.exp(-(((n-6)/4)**2)))/Math.sqrt(n);
   const phase=-Math.atan(n*.62)-n*.17;
   real[n]=amplitude*Math.cos(phase);imag[n]=amplitude*Math.sin(phase);
  }
  engine.setPeriodicWave(audio.createPeriodicWave(real,imag));
  engine.frequency.value=roadsterSpec.idleRpm/120;engineVoice=voice('lowpass',960);
  engine.connect(engineVoice.filter);engine.start();
  mechanical=audio.createOscillator();
  mechanical.setPeriodicWave(audio.createPeriodicWave(new Float32Array(9),new Float32Array([0,.23,.40,.19,.35,.14,.18,.065,.05])));
  mechanical.frequency.value=roadsterSpec.idleRpm/60;mechanicalVoice=voice('bandpass',780,.9);
  mechanical.connect(mechanicalVoice.filter);mechanical.start();
  // Stock-style single electromagnetic motorcycle horn. 420 Hz is a
  // plausible conventional two-wheeler assumption, not a measured OEM tone.
  horn=audio.createOscillator();
  horn.setPeriodicWave(audio.createPeriodicWave(new Float32Array(9),new Float32Array([0,.92,.48,.32,.23,.14,.11,.055,.03])));
  horn.frequency.value=XTREME_HORN_HZ;hornVoice=voice('lowpass',3600,.8);
  horn.connect(hornVoice.filter);horn.start();
  const noise=audio.createBuffer(2,Math.ceil(audio.sampleRate*2.4),audio.sampleRate);
  for(let channel=0;channel<2;channel++){
   const data=noise.getChannelData(channel);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
  }
  const loop=audio.createBufferSource();loop.buffer=noise;loop.loop=true;
  voices={road:voice('bandpass',660,.7),wind:voice('lowpass',480),rain:voice('highpass',3300),brake:voice('bandpass',2150,1.35),city:voice('bandpass',240,.5)};
  for(const v of Object.values(voices))loop.connect(v.filter);
  loop.start();
 }
 function setHorn(held:boolean){
  const active=held&&enabled&&visible&&!paused&&!disposed&&ctx?.state==='running';
  if(!ctx||!hornVoice||active===hornActive)return;
  hornActive=active;
  const at=ctx.currentTime,param=hornVoice.gain.gain;
  param.cancelScheduledValues(at);
  param.setTargetAtTime(active?XTREME_HORN_GAIN:0,at,active?.009:.018);
 }
 function gate(){
  if(!ctx||!master)return;
  if(muteTimer!==undefined){clearTimeout(muteTimer);muteTimer=undefined;}
  const audio=ctx,active=enabled&&visible&&!paused&&!disposed,now=audio.currentTime;
  if(!active)setHorn(false);
  master.gain.cancelScheduledValues(now);
  master.gain.setTargetAtTime(active?.63:0,now,.025);
  if(active&&audio.state==='suspended')void audio.resume().catch(()=>{});
  else if(!active&&audio.state==='running'&&!disposed)
   muteTimer=setTimeout(()=>{muteTimer=undefined;void audio.suspend().catch(()=>{});},150);
 }
 async function toggle(){
  if(disposed)return;
  try{
   if(!ctx)makeGraph();
   enabled=!enabled;
   if(enabled&&ctx!.state!=='running'&&visible&&!paused)await ctx!.resume();
   if(disposed)return;
   gate(); onEnabled(enabled);
  }catch{
   enabled=false;gate();
   if(!disposed){onEnabled(false);onUnavailable();}
  }
 }
 function cue(kind:'curb'|'reverse'|'recover'){
  if(!ctx||!master||!enabled||!visible||paused||ctx.state!=='running')return;
  const a=ctx,now=a.currentTime,o=a.createOscillator(),g=a.createGain();
  const [start,end,span,peak]=kind==='curb'?[98,47,.12,.10]:kind==='reverse'?[335,495,.115,.034]:[425,615,.16,.043];
  o.type=kind==='curb'?'triangle':'sine';o.frequency.setValueAtTime(start,now);o.frequency.exponentialRampToValueAtTime(end,now+span);
  g.gain.value=.0001;g.gain.exponentialRampToValueAtTime(peak,now+.013);g.gain.exponentialRampToValueAtTime(.0001,now+span);
  o.connect(g);g.connect(master);o.onended=()=>{o.disconnect();g.disconnect();};o.start(now);o.stop(now+span+.015);
 }
 function update(now:number,p:RideSoundPose,throttle:number,rain:number,covered:boolean,streetLife:boolean,shouldPause:boolean,hornHeld=false){
  if(paused!==shouldPause){paused=shouldPause;gate();}
  setHorn(hornHeld);
  if(!enabled||!visible||paused||!ctx||!engine||!engineVoice||!mechanical||!mechanicalVoice||!voices||ctx.state!=='running'||now-lastUpdate<40)return;
  lastUpdate=now;
  const at=ctx.currentTime,mix=rideSoundMix(p,throttle,rain,covered,streetLife);
  const target=(node:AudioParam,value:number)=>node.setTargetAtTime(value,at,.065);
  target(engine.frequency,mix.engineHz);target(engineVoice.gain.gain,mix.engineG);target(engineVoice.filter.frequency,mix.motorHz);
  target(mechanical.frequency,mix.crankHz);target(mechanicalVoice.gain.gain,mix.mechanicalG);target(mechanicalVoice.filter.frequency,mix.mechanicalHz);
  target(voices.road.gain.gain,mix.roadG);target(voices.road.filter.frequency,mix.roadHz);
  target(voices.wind.gain.gain,mix.windG);target(voices.rain.gain.gain,mix.rainG);
  target(voices.brake.gain.gain,mix.brakeG);target(voices.city.gain.gain,mix.cityG);
  if(lastSurface&&lastSurface!==p.rideSurface&&(p.rideSurface==='footpath'||p.rideSurface==='divider')&&p.grounded&&p.speed>1.1&&now-lastCurb>330){
   lastCurb=now;cue('curb');
  }
  if(p.reversing&&!lastReverse)cue('reverse');
  lastSurface=p.rideSurface;lastReverse=p.reversing;
 }
 return {
  toggle,update,setHorn,recover:()=>cue('recover'),
  setVisible(value:boolean){visible=value;gate();},
  dispose(){disposed=true;enabled=false;gate();if(ctx)void ctx.close().catch(()=>{});},
 };
}
