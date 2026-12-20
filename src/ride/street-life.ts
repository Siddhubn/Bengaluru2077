import * as T from 'three';
import type {CityStream,ContextTile} from './city-stream';
import type {WorldPoint,RideRoad,RideSignal,RideStructure} from './world';
import {createVehicleFleet,vehicleFootprint,type VehicleKind} from './vehicle-models';
import {matchBusStops,busApproachSpeed,passengerAt,BUS_DWELL_SECONDS,type StopPoint,type BusBerth} from './bus-service';
import {stable} from './streetscape';
import {angleDiff,driverAcceleration,stopSpeed,trafficLean,trafficProfile,trafficTurn,type Turn} from './traffic-motion';
import {detailedTraffic,type TrafficQuality} from './vehicle-lod';
type Lane={way:number;a:WorldPoint;b:WorldPoint;n:number;dx:number;dz:number;offset:number;width:number;limit:number;kind:string;y0:number;y1:number;layered:boolean};
type MappedStop=StopPoint&{bmtc?:boolean;kind?:string};
type Actor={lane:Lane;s:number;speed:number;skin:number;breed:number;phase:number;plan?:{next:Lane;turn:Turn};curve?:number;yaw?:number;lean?:number;pitch?:number;steer?:number;wheelAngle?:number;accel?:number;trip?:{berth:BusBerth<Lane>;dwell:number;served:boolean}};
const sq=(x:number,z:number)=>x*x+z*z;
const at=(l:Lane,s:number):WorldPoint=>[l.a[0]+l.dx*s+l.dz*l.offset,l.a[1]+l.dz*s-l.dx*l.offset];
function curbOffset(actor:Actor,s:number){
 const l=actor.lane,berth=actor.trip?.berth;
 if(!berth||berth.lane!==l)return 0;
 const w=Math.max(0,1-Math.abs(berth.s-s)/17);
 return (berth.offset-l.offset)*w*w*(3-2*w);
}
function curveSample(actor:Actor,along:number){
 const turn=actor.plan!.turn,l=actor.lane,p=turn.sample(along);
 const t=Math.min(1,Math.max(0,along/turn.length)),s=turn.end+along;
 const trim=curbOffset(actor,s)*(1-t*t*(3-2*t));
 return {x:p.x+l.dz*trim,z:p.z-l.dx*trim,yaw:p.yaw};
}
const actorAt=(actor:Actor):WorldPoint=>{
 if(actor.curve!==undefined&&actor.plan){const p=curveSample(actor,actor.curve);return [p.x,p.z];}
 const l=actor.lane,p=at(l,actor.s),trip=actor.trip;
 if(!trip||l!==trip.berth.lane)return p;
 const edge=curbOffset(actor,actor.s);
 return [p[0]+l.dz*edge,p[1]-l.dx*edge];
};
const levelAt=(l:Lane,s:number)=>l.y0+(l.y1-l.y0)*Math.min(1,Math.max(0,s/l.n));
function motionYaw(actor:Actor){
 if(actor.curve!==undefined&&actor.plan){
  const d=actor.curve,a=curveSample(actor,Math.max(0,d-.04)),b=curveSample(actor,Math.min(actor.plan.turn.length,d+.04));
  return Math.atan2(b.x-a.x,b.z-a.z);
 }
 const l=actor.lane,b=actor.trip?.berth;
 const forward=Math.atan2(l.dx,l.dz);
 if(!b||b.lane!==l)return forward;
 const d=actor.s-b.s,w=Math.max(0,1-Math.abs(d)/17);
 return forward+Math.atan((b.offset-l.offset)*6*w*(1-w)*-Math.sign(d)/17);
}
const coord=(p:WorldPoint)=>p.join(':');
export function signalPhase(t:number,id:number){const phase=((t+id%43)%43+43)%43;return phase<20?'green':phase<23?'amber':'red';}
export function motorOffset(road:Pick<RideRoad,'width'|'oneway'|'lanes'>){return road.oneway===0?road.width*.24:road.lanes&&road.lanes>=2?road.width*.25:0;}
export function lanesFor(road:RideRoad,walk=false,profile?:readonly number[]):Lane[]{
 const out:Lane[]=[];
 for(let i=1;i<road.points.length;i++){
  const a=road.points[i-1],b=road.points[i],n=Math.hypot(b[0]-a[0],b[1]-a[1]);if(n<.2)continue;
  const dir:1|-1=road.oneway===-1?-1:1;
  const limit=walk?1.36:Math.min(15,(road.maxSpeedKph||(/trunk|motorway/.test(road.kind)?58:road.kind==='service'?19:34))/3.6);
  const make=(sign:1|-1,offset:number)=>out.push({way:road.id,a:sign===1?a:b,b:sign===1?b:a,n,dx:sign*(b[0]-a[0])/n,dz:sign*(b[1]-a[1])/n,offset,width:road.width,limit,kind:road.kind,y0:profile?.[sign===1?i-1:i]??0,y1:profile?.[sign===1?i:i-1]??0,layered:!!profile});
  if(!walk){make(dir,motorOffset(road));if(!road.oneway)make(-1,motorOffset(road));}
  else if(road.kind==='ped-walk'){make(1,.22);make(-1,.22);}
  else{
   const side=road.width/2+.70;
   if(['yes','both','left'].includes(road.sidewalk||'')){make(1,side);make(-1,-side);}
   if(['yes','both','right'].includes(road.sidewalk||'')){make(1,-side);make(-1,side);}
  }
 }
 return out;
}
export const lanesForGrade=(s:RideStructure):Lane[]=>s.kind==='road'&&s.profile&&s.profile.length===s.points.length
 ?lanesFor({id:s.id,kind:s.className,name:s.name??'',nameKn:s.nameKn??'',points:s.points,nodeIds:s.nodeIds?.map(n=>n??0)??[],
   width:s.width,widthBasis:s.widthBasis,oneway:s.oneway??0,level:s.level,lanes:s.lanes,maxSpeedKph:s.maxSpeedKph},false,s.profile):[];
function key(l:Lane){return l.way+'|'+coord(l.a)+'|'+coord(l.b)+'|'+l.offset;}
const kind=(a:Actor):VehicleKind=>a.trip?a.skin%3===0?'bus-ac':'bus':a.breed<3?'auto':a.breed===3?'scooter':a.breed===4?'motorcycle':a.breed<7?'suv':'hatchback';
export function streetLife(city:CityStream,height:(x:number,z:number)=>number){
 const group=new T.Group();
 const material=new T.MeshStandardMaterial({color:0xffffff,roughness:.76,vertexColors:false});
 const ink=new T.MeshBasicMaterial({color:0xffffff});
 const box=new T.BoxGeometry(1,1,1),human=new T.SphereGeometry(.5,7,5);
 const batch=(n:number,g:T.BufferGeometry=box,m:T.Material=material)=>{const a=new T.InstancedMesh(g,m,n);a.instanceMatrix.setUsage(T.DynamicDrawUsage);a.frustumCulled=false;a.count=0;group.add(a);return a;};
 const fleet=createVehicleFleet(group,32,true);
 const stopPoles=batch(24),stopSigns=batch(24),stopInk=batch(192,box,ink);
 const limbs=batch(104),heads=batch(26,human),bodies=batch(26),poles=batch(30),signalLenses=batch(90,box,ink);
 const labelCanvas=typeof document==='undefined'?null:document.createElement('canvas');
 if(labelCanvas){labelCanvas.width=512;labelCanvas.height=128;}
 const labelTexture=labelCanvas?new T.CanvasTexture(labelCanvas):null;
 if(labelTexture)labelTexture.colorSpace=T.SRGBColorSpace;
 const labelMesh=labelTexture?new T.Mesh(new T.PlaneGeometry(1.48,.37),new T.MeshBasicMaterial({map:labelTexture})):null;
 if(labelMesh){labelMesh.visible=false;group.add(labelMesh);}
 let labelId='';
 function updateStopLabel(px:number,pz:number){
  if(!labelMesh||!labelCanvas||!labelTexture)return;
  const nearest=nearStops.filter(({stop})=>stop.name!=='Mapped bus stop'&&stop.name.length>0)
   .reduce<(typeof nearStops)[number]|undefined>((best,s)=>!best||sq(s.stop.x-px,s.stop.z-pz)<sq(best.stop.x-px,best.stop.z-pz)?s:best,undefined);
  labelMesh.visible=!!nearest&&sq(nearest.stop.x-px,nearest.stop.z-pz)<44**2;
  if(!nearest||!labelMesh.visible)return;
  const {stop,yaw}=nearest;
  labelMesh.rotation.y=yaw;
  labelMesh.position.set(stop.x+Math.sin(yaw)*.06,height(stop.x,stop.z)+1.86,stop.z+Math.cos(yaw)*.06);
  if(labelId===stop.id)return;
  const ctx=labelCanvas.getContext('2d');if(!ctx)return;
  labelId=stop.id;ctx.fillStyle=stop.bmtc?'#174d89':'#304653';ctx.fillRect(0,0,512,128);
  ctx.fillStyle='#fff';ctx.font='600 40px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText(stop.name,256,65,480);
  labelTexture.needsUpdate=true;
 }
 const v=new T.Object3D(),color=new T.Color();
 function instance(mesh:T.InstancedMesh,x:number,y:number,z:number,w:number,h:number,d:number,theta:number,c:number,tilt=0){
  if(mesh.count>=mesh.instanceMatrix.count)return;
  v.position.set(x,y,z);v.scale.set(w,h,d);v.rotation.set(tilt,theta,0,'YXZ');v.updateMatrix();
  mesh.setMatrixAt(mesh.count,v.matrix);mesh.setColorAt(mesh.count,color.setHex(c));mesh.count++;
 }
 let generation=-1,center:WorldPoint=[Infinity,Infinity],localCars:Lane[]=[],localPeople:Lane[]=[],nearSignals:{mark:RideSignal;x:number;z:number;yaw:number}[]=[];
 let vehicleGraph=new Map<string,Lane[]>(),pedGraph=new Map<string,Lane[]>(),liveCars=new Set<string>(),livePeople=new Set<string>(),clock=0;
 let cars:Actor[]=[],people:Actor[]=[];
 const actorY=(a:Actor,x:number,z:number)=>{
  const l=a.lane;
  if(a.curve!==undefined&&a.plan&&(l.layered||a.plan.next.layered)){
   const {turn,next}=a.plan,t=a.curve/turn.length,from=l.layered?levelAt(l,turn.end):height(x,z),to=next.layered?levelAt(next,turn.enter):height(x,z);
   return from+(to-from)*t;
  }
  return l.layered?levelAt(l,a.s):height(x,z);
 };
 let visible: {x:number;y:number;z:number;dx:number;dz:number;width:number;length:number;speed:number}[]=[];
 let stops:MappedStop[]=[],nearStops:{stop:MappedStop;yaw:number}[]=[],berths:BusBerth<Lane>[]=[],fetchStarted=false,berthsDirty=false;
 const served=new Map<string,number>(), abort=new AbortController();
 function loadStops(){
  if(fetchStarted)return;
  fetchStarted=true;
  void fetch('/ride/bmtc.json',{signal:abort.signal}).then(r=>r.ok?r.json():null).then(data=>{
   if(!Array.isArray(data?.stops))return;
   stops=data.stops.filter((q:MappedStop)=>(q.kind==='platform'||q.kind==='bus_stop')&&Number.isFinite(q.x)&&Number.isFinite(q.z));
   berthsDirty=true;
  }).catch(()=>{}); // Ambient street life continues if the optional asset fails.
 }
 const selected=new Map<string,{roads:Lane[];walk:Lane[]}>();
 const linked=(lanes:Lane[])=>{const out=new Map<string,Lane[]>();for(const a of lanes){const k=coord(a.a),set=out.get(k);if(set)set.push(a);else out.set(k,[a]);}return out;};
 const collection=(tile:ContextTile)=>{
  let b=selected.get(tile.id);
  if(!b){
   b={roads:[...tile.roads.flatMap(r=>lanesFor(r)),...tile.structures.flatMap(lanesForGrade)],walk:[...tile.roads.filter(r=>r.sidewalk).flatMap(r=>lanesFor(r,true)),
   ...tile.walk.flatMap(r=>lanesFor({...r,kind:'ped-walk'},true))]};selected.set(tile.id,b);
  }
  return b;
 };
 function rebuild(x:number,z:number){
  for(const id of selected.keys())if(!city.roads.has(id))selected.delete(id);
  const road:Lane[]=[],walk:Lane[]=[],signals:RideSignal[]=[];
  for(const tile of city.roads.values()){
   if(x<tile.bounds[0]-300||x>tile.bounds[2]+300||z<tile.bounds[1]-300||z>tile.bounds[3]+300)continue;
   const a=collection(tile);
   const near=(l:Lane)=>Math.min(sq(l.a[0]-x,l.a[1]-z),sq(l.b[0]-x,l.b[1]-z))<290**2;
   road.push(...a.roads.filter(near));walk.push(...a.walk.filter(near));signals.push(...tile.signals.filter(s=>sq(s.x-x,s.z-z)<170**2));
  }
  berthsDirty=false;
  const nearbyStops=stops.filter(p=>sq(p.x-x,p.z-z)<190**2).sort((a,b)=>sq(a.x-x,a.z-z)-sq(b.x-x,b.z-z));
  nearStops=[];
  for(const stop of nearbyStops){
   if(nearStops.length>=24)break;
   if(city.isDrivable(stop.x,stop.z,.16)||nearStops.some(p=>sq(p.stop.x-stop.x,p.stop.z-stop.z)<4**2))continue;
   const r=city.nearestRoad(stop.x,stop.z,18);
   if(!r)continue;
   nearStops.push({stop,yaw:Math.atan2(r.x-stop.x,r.z-stop.z)});
  }
  berths=matchBusStops(stops.filter(p=>p.bmtc===true&&sq(p.x-x,p.z-z)<190**2).sort((a,b)=>sq(a.x-x,a.z-z)-sq(b.x-x,b.z-z)).slice(0,32),road,
   (x,z)=>!city.isDrivable(x,z,.20));
  vehicleGraph=linked(road);pedGraph=linked(walk);liveCars=new Set(road.map(key));livePeople=new Set(walk.map(key));
  localCars=road.filter(l=>l.n>=(l.layered?3.5:8)&&l.kind!=='service');localPeople=walk.filter(l=>l.n>=4);
  nearSignals=signals.sort((a,b)=>sq(a.x-x,a.z-z)-sq(b.x-x,b.z-z)).slice(0,18).flatMap(mark=>{
   const p=city.nearestRoad(mark.x,mark.z,14);if(!p)return [];
   const dx=p.b[0]-p.a[0],dz=p.b[1]-p.a[1],length=Math.hypot(dx,dz);
   for(const side of [1,-1])for(const extra of [.9,1.7,3]){
    const offset=side*(p.road.width/2+extra),u=p.x-dz/length*offset,v=p.z+dx/length*offset;
    if(!city.isDrivable(u,v,-.2))return [{mark,x:u,z:v,yaw:Math.atan2(dx,dz)}];
   }
   return [];
  });
 }
 let seed=8031,enabled=false;
 function spawn(buffer:Actor[],pool:Lane[],live:Set<string>,cap:number,px:number,pz:number,walk:boolean,py=0,blocked:Actor[]=[]){
  buffer=buffer.filter(a=>{const p=actorAt(a);return live.has(key(a.lane))&&sq(p[0]-px,p[1]-pz)<245**2;});
  const rnd=stable(seed++),grade=!walk?pool.filter(p=>p.layered):[];
  for(let i=0;i<80&&pool.length&&buffer.length<cap;i++){
   const choices=grade.length&&i%(Math.abs(py)>.65?2:4)===0?grade:pool;
   const lane=choices[Math.floor(rnd()*choices.length)],s=(.20+.60*rnd())*lane.n,[x,z]=at(lane,s),d=sq(x-px,z-pz);
   if(d<14**2||d>185**2||walk&&city.isDrivable(x,z,-.05)||blocked.some(a=>{const p=actorAt(a);return Math.abs(levelAt(lane,s)-levelAt(a.lane,a.s))<1.45&&sq(x-p[0],z-p[1])<15**2;})||buffer.some(a=>{const p=actorAt(a);return Math.abs(levelAt(lane,s)-levelAt(a.lane,a.s))<1.45&&sq(x-p[0],z-p[1])<(walk?2.8:13)**2;}))continue;
   buffer.push({lane,s,speed:walk?.8:3,skin:Math.floor(rnd()*6),breed:Math.floor(rnd()*10),phase:rnd()*Math.PI*2});
  }
  return buffer;
 }
 function nextLanes(l:Lane,graph:Map<string,Lane[]>,bus=false){
  return (graph.get(coord(l.b))??[]).filter(q=>Math.abs(q.y0-l.y1)<.55&&coord(q.b)!==coord(l.a)&&q.dx*l.dx+q.dz*l.dz>-.3&&Math.abs(q.offset-l.offset)<3.5&&(!bus||q.width>=6.8))
   .sort((a,b)=>(Number(b.way===l.way)-Number(a.way===l.way))*3+(b.dx-a.dx)*l.dx+(b.dz-a.dz)*l.dz);
 }
 function advanceWalk(a:Actor,dt:number,px:number,pz:number,py:number){
  const l=a.lane,[x,z]=actorAt(a),target=Math.abs(py)<1.1&&sq(x-px,z-pz)<3.5**2?.22:l.limit;
  a.speed+=Math.max(-2*dt,Math.min(1.3*dt,target-a.speed));a.s+=a.speed*dt;
  if(a.s<l.n)return true;
  const next=nextLanes(l,pedGraph)[0];if(!next)return false;
  a.lane=next;a.s=Math.min(a.s-l.n,next.n-.01);return true;
 }
 type TrafficFrame={x:number;z:number;y:number;yaw:number;speed:number;width:number;length:number};
 function advance(actor:Actor,dt:number,px:number,pz:number,py:number,frame:Map<Actor,TrafficFrame>){
  if(dt<=0)return true;
  dt=Math.min(dt,.05);
  const l=actor.lane,own=frame.get(actor)!,{x,z,y,yaw}=own,forward=Math.sin(yaw),alongZ=Math.cos(yaw);
  const trip=actor.trip,p=trafficProfile(kind(actor));
  const dwells=trip&&!trip.served&&trip.dwell>0;
  if(dwells){
   trip.dwell=Math.max(0,trip.dwell-dt);
   actor.accel=0;actor.lean=0;actor.pitch=0;actor.steer=0;
   if(!trip.dwell){trip.served=true;served.set(trip.berth.stop.id,clock);}
   return true;
  }
  const remaining=trip&&!trip.served?trip.berth.s-actor.s:Infinity;
  let target=l.limit*(.88+(actor.phase/(Math.PI*2))*.12),stopAt=remaining;
  if(remaining!==Infinity)target=busApproachSpeed(remaining,target);
  if(!actor.plan&&remaining===Infinity&&l.n-actor.s<Math.max(18,actor.speed*3)){
   for(const next of nextLanes(l,vehicleGraph,!!trip)){
    const turn=trafficTurn(l,next,trip?6:4.8,l.n-actor.s);
    if(!turn||turn.end+0.03<actor.s)continue;
    if(!l.layered&&!next.layered&&[.15,.35,.5,.65,.85].some(f=>{const q=turn.sample(f*turn.length);return !city.isDrivable(q.x,q.z,.15)||city.contactDetail(q.x,q.z,0,true)||city.contactMetro(q.x,q.z);}))continue;
    actor.plan={next,turn};break;
   }
  }
  const plan=actor.plan;
  if(plan){
   const curveLimit=Math.max(1.3,Math.min(plan.next.limit,Math.sqrt(p.lateral*plan.turn.radius)));
   target=Math.min(target,actor.curve!==undefined?curveLimit:Math.sqrt(curveLimit**2+2*p.comfortable*Math.max(0,plan.turn.end-actor.s)));
  }else if(remaining===Infinity){
   // If the loaded graph ends, brake inside the lane. Retire only out of the rider's near view.
   stopAt=Math.max(0,l.n-1-actor.s);
   if(stopAt<.08&&actor.speed<.15&&sq(x-px,z-pz)>75**2)return false;
  }
  if((!l.layered||Math.abs(levelAt(l,actor.s))<.45)&&actor.curve===undefined)for(const m of nearSignals){
   const dx=m.mark.x-x,dz=m.mark.z-z,d=dx*forward+dz*alongZ,cross=Math.abs(dx*alongZ-dz*forward);
   if(cross<6&&d>=own.length*.5+.16&&d<38&&signalPhase(clock,m.mark.id)!=='green')stopAt=Math.min(stopAt,Math.max(0,d-own.length*.5-2));
  }
  let lead:{gap:number;speed:number}|undefined;
  function yieldTo(o:TrafficFrame){
   if(Math.abs(y-o.y)>1.35)return;
   const dx=o.x-x,dz=o.z-z,d=dx*forward+dz*alongZ,cross=Math.abs(dx*alongZ-dz*forward);
   const angle=angleDiff(o.yaw,yaw),c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
   if(d<=0||d>Math.max(34,actor.speed*3.2)||cross>(own.width+c*o.width+s*o.length)*.5+.46)return;
   const gap=d-own.length*.5-(c*o.length+s*o.width)*.5;
   if(!lead||gap<lead.gap)lead={gap,speed:Math.max(0,o.speed*Math.cos(angle))};
  }
  yieldTo({x:px,z:pz,y:py,width:.86,length:2.2,speed:0,yaw});
  for(const [other,o] of frame)if(other!==actor)yieldTo(o);
  // At the curve entrance, reserve its short conflict zone against actors already using it.
  if(plan&&actor.curve===undefined&&plan.turn.end-actor.s<9){
   const stop=Math.max(0,plan.turn.end-actor.s-.18);
   for(const [other,o] of frame)if(other!==actor&&Math.abs(y-o.y)<1.35&&sq(x-o.x,z-o.z)<20**2){
    if([.3,.62,.95].some(f=>{const q=plan.turn.sample(f*plan.turn.length);return Math.abs(angleDiff(q.yaw,o.yaw))>.4&&sq(q.x-o.x,q.z-o.z)<((o.length+own.width)*.5+.45)**2;})){stopAt=Math.min(stopAt,stop);break;}
   }
  }
  if(stopAt!==Infinity)target=Math.min(target,stopSpeed(stopAt,p.comfortable));
  const requested=driverAcceleration(actor.speed,target,p,lead);
  const acceleration=actor.accel??0,limited=acceleration+Math.max(-dt*5.5,Math.min(dt*3,requested-acceleration));
  const before=actor.speed;
  actor.speed=Math.max(0,before+Math.min(limited,requested < -p.comfortable?requested:Infinity)*dt);
  let distance=(before+actor.speed)*.5*dt;
  if(lead&&distance>Math.max(0,lead.gap-.18+lead.speed*dt)){distance=Math.max(0,lead.gap-.18+lead.speed*dt);actor.speed=Math.min(actor.speed,Math.max(0,lead.speed));}
  if(stopAt!==Infinity&&distance>=stopAt){distance=stopAt;actor.speed=0;}
  actor.accel=(actor.speed-before)/dt;
  if(remaining!==Infinity&&remaining<=distance+.10&&(!lead||lead.gap>.8)){
   actor.s=trip!.berth.s;actor.speed=0;trip!.dwell=BUS_DWELL_SECONDS;
  }else if(plan&&(actor.curve!==undefined||actor.s+distance>=plan.turn.end)){
   actor.curve=actor.curve===undefined?actor.s+distance-plan.turn.end:actor.curve+distance;
   if(actor.curve>=plan.turn.length){
    actor.lane=plan.next;actor.s=Math.min(plan.next.n,plan.turn.enter+actor.curve-plan.turn.length);actor.curve=undefined;actor.plan=undefined;
   }
  }else actor.s+=distance;
  const newYaw=motionYaw(actor),rate=angleDiff(newYaw,yaw)/dt,smooth=1-Math.exp(-dt*8);
  actor.yaw=newYaw;
  actor.lean=(actor.lean??0)+((p.two?trafficLean(actor.speed,rate):Math.max(-.045,Math.min(.045,rate*actor.speed*.008)))-(actor.lean??0))*smooth;
  actor.pitch=(actor.pitch??0)+(Math.max(-.063,Math.min(.063,-actor.accel*.008))-(actor.pitch??0))*smooth;
  actor.steer=(actor.steer??0)+(Math.max(-.46,Math.min(.46,rate*2.4/Math.max(1.35,actor.speed)))-(actor.steer??0))*smooth;
  actor.wheelAngle=((actor.wheelAngle??0)+distance/p.radius)%(Math.PI*2);
  return true;
 }
 const clothes=[0xe5a05c,0x8f4956,0x6e899a,0xd6cbac,0x4b685a,0x984969];
 let check=0,closeActors=new Set<Actor>();
 function draw(px:number,pz:number,dt:number,quality:number,on:boolean,py=0,modelQuality:TrafficQuality='Auto'){
  for(const b of [limbs,heads,bodies,poles,signalLenses,stopPoles,stopSigns,stopInk])b.count=0;
  enabled=on;fleet.reset();visible=[];
  if(!on){if(labelMesh)labelMesh.visible=false;closeActors.clear();fleet.flush();return [0,0,0,0,0,0,0] as const;}
  loadStops();
  clock+=dt;check-=dt;
  if(berthsDirty||city.serial!==generation||sq(px-center[0],pz-center[1])>40**2){generation=city.serial;center=[px,pz];rebuild(px,pz);check=0;}
  if(check<=0){
   check=.83;
   const active=cars.filter(a=>a.trip&&liveCars.has(key(a.lane))&&(()=>{const p=actorAt(a);return sq(p[0]-px,p[1]-pz)<235**2;})()).slice(0,2);
   for(const [id,t] of served)if(clock-t>55)served.delete(id);
   if(quality>=4&&active.length<2){
    const berth=berths.find(b=>{const d=sq(b.stop.x-px,b.stop.z-pz),p=at(b.lane,Math.max(6,b.s-35));
     return d<145**2&&!served.has(b.stop.id)&&!active.some(a=>sq(a.trip!.berth.stop.x-b.stop.x,a.trip!.berth.stop.z-b.stop.z)<18**2)
      &&sq(p[0]-px,p[1]-pz)>17**2&&!cars.some(a=>{const q=actorAt(a);return sq(p[0]-q[0],p[1]-q[1])<16**2;});});
    if(berth)active.push({lane:berth.lane,s:Math.max(6,berth.s-35),speed:2,breed:0,skin:seed%6,phase:0,trip:{berth,dwell:0,served:false}});
   }
   const ambient=cars.filter(a=>!a.trip);
   cars=[...active,...spawn(ambient.slice(0,quality-active.length),localCars,liveCars,quality-active.length,px,pz,false,py,active)];
   const foot=Math.min(16,quality);
   people=spawn(people.slice(0,foot),localPeople,livePeople,foot,px,pz,true,py);
  }
  const positions=new Map(cars.map(a=>{const [x,z]=actorAt(a);return [a,{x,z,y:actorY(a,x,z),yaw:a.yaw??motionYaw(a),speed:a.speed,...vehicleFootprint(kind(a))}] as const;}));
  cars=cars.filter(a=>advance(a,dt,px,pz,py,positions));
  people=people.filter(a=>advanceWalk(a,dt,px,pz,py));
  const rendered=cars.map(a=>{
   const [x,z]=actorAt(a),y=actorY(a,x,z);
   return {a,x,z,y,distance:sq(x-px,z-pz)+(y-py)**2};
  });
  const selectedDetail=detailedTraffic(rendered,v=>v.distance,modelQuality,new Set(rendered.filter(v=>closeActors.has(v.a))));
  closeActors=new Set([...selectedDetail].map(v=>v.a));
  for(const item of rendered){
   const {a,x,y,z}=item,l=a.lane,type=kind(a);
   const shadowed=(Math.abs(l.y1-l.y0)/l.n)<.03;
   const yaw=a.yaw??motionYaw(a);
   fleet.add(type,x,y,z,yaw,a.speed<.8||(a.accel??0)<-.75,!!a.trip?.dwell,selectedDetail.has(item),shadowed,
    {lean:a.lean,pitch:(a.pitch??0)-Math.atan2(l.y1-l.y0,l.n),steer:a.steer,wheelAngle:a.wheelAngle});
   visible.push({x,y,z,dx:Math.sin(yaw),dz:Math.cos(yaw),speed:a.speed,...vehicleFootprint(type)});
  }
  fleet.flush();
  let dwelling=0, passengers=0;
  for(const a of cars){
   const trip=a.trip;if(!trip||!trip.dwell)continue;
   dwelling++;
   const b=trip.berth,yaw=Math.atan2(b.lane.dz,-b.lane.dx);
   for(let i=0;i<3;i++){
    const u=passengerAt(trip.dwell,i);if(u===null)continue;
    const x=b.stop.x+(b.door[0]-b.stop.x)*u+b.lane.dx*i*.34*(1-u);
    const z=b.stop.z+(b.door[1]-b.stop.z)*u+b.lane.dz*i*.34*(1-u);
    const y=height(x,z),step=u>0&&u<1?Math.sin(u*17)*.30:0;
    if(i===0&&u===0&&trip.dwell<BUS_DWELL_SECONDS-3.4)continue;
    passengers++;
    instance(heads,x,y+1.57,z,.24,.29,.24,yaw,0xa67557);
    instance(bodies,x,y+1.17,z,.38,.59,.25,yaw,clothes[i]);
    for(const side of [-1,1]){
     instance(limbs,x+Math.cos(yaw)*side*.10,y+.43,z-Math.sin(yaw)*side*.10,.135,.77,.125,yaw,0x313c47,step*side);
     instance(limbs,x+Math.cos(yaw)*side*.23,y+1.08,z-Math.sin(yaw)*side*.23,.106,.46,.10,yaw,clothes[i],-step*side);
    }
   }
  }
  let walkers=0;
  for(const a of people){
   const [x,z]=actorAt(a);
   // No animated pedestrian inside a traffic lane. Crossings are not simulated yet.
   if(city.isDrivable(x,z,.16))continue;
   walkers++;
   const y=city.rideSurfaceAt(x,z,0)?.height??height(x,z),yaw=Math.atan2(a.lane.dx,a.lane.dz),swing=Math.sin(a.s*6+a.phase)*.45;
   instance(heads,x,y+1.57,z,.24,.29,.24,yaw,[0x9d6a4e,0xa67557,0x744a35,0xba825d,0x8d5a40,0x97674a][a.skin]);
   instance(bodies,x,y+1.17,z,.39,.59,.25,yaw,clothes[a.skin]);
   for(const side of [-1,1]){
    const sx=Math.cos(yaw)*side,sz=-Math.sin(yaw)*side;
    instance(limbs,x+sx*.101,y+.43,z+sz*.101,.135,.77,.125,yaw,0x313c47,swing*side);
    instance(limbs,x+sx*.24,y+1.08,z+sz*.24,.106,.46,.10,yaw,clothes[a.skin],-swing*side*.7);
   }
  }
  updateStopLabel(px,pz);
  for(const {stop,yaw} of nearStops){
   const {x,z}=stop,y=height(x,z);
   instance(stopPoles,x,y+1.20,z,.085,2.4,.085,yaw,0x667b82);
   instance(stopSigns,x,y+2.31,z,.48,.55,.10,yaw,stop.bmtc?0x2763ad:0x405a65);
   // Small two-sided bus icon on mapped stop markers; no implied shelter or live service.
   for(const dir of [-1,1]){
    const cx=x+Math.sin(yaw)*.058*dir,cz=z+Math.cos(yaw)*.058*dir;
    instance(stopInk,cx,y+2.37,cz,.28,.18,.023,yaw,0xf1fbff);
    instance(stopInk,cx+Math.sin(yaw)*.016*dir,y+2.40,cz+Math.cos(yaw)*.016*dir,.20,.076,.023,yaw,stop.bmtc?0x2763ad:0x405a65);
    for(const k of [-1,1])instance(stopInk,cx+Math.cos(yaw)*k*.083,y+2.258,cz-Math.sin(yaw)*k*.083,.05,.05,.023,yaw,0xf1fbff);
   }
  }
  for(const s of nearSignals){
   const y=height(s.x,s.z),ph=signalPhase(clock,s.mark.id);
   instance(poles,s.x,y+1.65,s.z,.10,3.3,.10,s.yaw,0x46534f);
   instance(poles,s.x,y+3.44,s.z,.24,.62,.18,s.yaw,0x242c2b);
   for(const [i,status,onHex,off] of [[0,'red',0xff5140,0x713a35],[1,'amber',0xffcc62,0x715a33],[2,'green',0x5bfa91,0x345e4b]] as const)
    instance(signalLenses,s.x,y+3.63-i*.19,s.z,.185,.144,.19,s.yaw,status===ph?onHex:off);
  }
  for(const b of [limbs,heads,bodies,poles,signalLenses,stopPoles,stopSigns,stopInk]){b.instanceMatrix.needsUpdate=true;if(b.instanceColor)b.instanceColor.needsUpdate=true;}
  return [cars.length,walkers,cars.filter(a=>a.lane.layered&&Math.abs(levelAt(a.lane,a.s))>.6).length,dwelling,passengers,nearStops.length,closeActors.size] as const;
 }
 function contact(x:number,z:number,y=0){
  if(!enabled)return null;
  const a=visible.find(v=>{
   const dx=x-v.x,dz=z-v.z;
   if(Math.abs(v.y-y)>1.25)return false;
   return Math.abs(dx*v.dx+dz*v.dz)<v.length/2+.20&&Math.abs(dx*v.dz-dz*v.dx)<v.width/2+.18;
  });
  return a?[a.dx*a.speed,a.dz*a.speed] as const:null;
 }
 function dispose(){abort.abort();fleet.dispose();labelTexture?.dispose();labelMesh?.geometry.dispose();labelMesh?.material.dispose();group.removeFromParent();for(const o of [limbs,heads,bodies,poles,signalLenses,stopPoles,stopSigns,stopInk])o.dispose();material.dispose();ink.dispose();box.dispose();human.dispose();}
 return {group,draw,contact,dispose};
}
