import * as T from 'three';
import type {CityStream,ContextTile} from './city-stream';
import type {WorldPoint,RideRoad,RideSignal,RideStructure} from './world';
import {stable} from './streetscape';
type Lane={way:number;a:WorldPoint;b:WorldPoint;n:number;dx:number;dz:number;offset:number;limit:number;kind:string;y0:number;y1:number;layered:boolean};
type Actor={lane:Lane;s:number;speed:number;skin:number;breed:number;phase:number};
const sq=(x:number,z:number)=>x*x+z*z;
const at=(l:Lane,s:number):WorldPoint=>[l.a[0]+l.dx*s+l.dz*l.offset,l.a[1]+l.dz*s-l.dx*l.offset];
const levelAt=(l:Lane,s:number)=>l.y0+(l.y1-l.y0)*Math.min(1,Math.max(0,s/l.n));
const coord=(p:WorldPoint)=>p.join(':');
export function signalPhase(t:number,id:number){const phase=((t+id%43)%43+43)%43;return phase<20?'green':phase<23?'amber':'red';}
export function motorOffset(road:Pick<RideRoad,'width'|'oneway'|'lanes'>){return road.oneway===0?road.width*.24:road.lanes&&road.lanes>=2?road.width*.25:0;}
export function lanesFor(road:RideRoad,walk=false,profile?:readonly number[]):Lane[]{
 const out:Lane[]=[];
 for(let i=1;i<road.points.length;i++){
  const a=road.points[i-1],b=road.points[i],n=Math.hypot(b[0]-a[0],b[1]-a[1]);if(n<.2)continue;
  const dir:1|-1=road.oneway===-1?-1:1;
  const limit=walk?1.36:Math.min(15,(road.maxSpeedKph||(/trunk|motorway/.test(road.kind)?58:road.kind==='service'?19:34))/3.6);
  const make=(sign:1|-1,offset:number)=>out.push({way:road.id,a:sign===1?a:b,b:sign===1?b:a,n,dx:sign*(b[0]-a[0])/n,dz:sign*(b[1]-a[1])/n,offset,limit,kind:road.kind,y0:profile?.[sign===1?i-1:i]??0,y1:profile?.[sign===1?i:i-1]??0,layered:!!profile});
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
const SILVER=0xbfc7bf;
export function streetLife(city:CityStream,height:(x:number,z:number)=>number){
 const group=new T.Group();
 const material=new T.MeshStandardMaterial({color:0xffffff,roughness:.76,vertexColors:false});
 const ink=new T.MeshBasicMaterial({color:0xffffff});
 const box=new T.BoxGeometry(1,1,1),human=new T.SphereGeometry(.5,7,5);
 const batch=(n:number,g:T.BufferGeometry=box,m:T.Material=material)=>{const a=new T.InstancedMesh(g,m,n);a.instanceMatrix.setUsage(T.DynamicDrawUsage);a.frustumCulled=false;a.count=0;group.add(a);return a;};
 const shells=batch(120),lights=batch(216,box,ink),limbs=batch(120),heads=batch(24,human),bodies=batch(24),poles=batch(30),signalLenses=batch(90,box,ink);
 const v=new T.Object3D(),color=new T.Color();
 function instance(mesh:T.InstancedMesh,x:number,y:number,z:number,w:number,h:number,d:number,theta:number,c:number,tilt=0){
  if(mesh.count>=mesh.instanceMatrix.count)return;
  v.position.set(x,y,z);v.scale.set(w,h,d);v.rotation.set(tilt,theta,0,'YXZ');v.updateMatrix();
  mesh.setMatrixAt(mesh.count,v.matrix);mesh.setColorAt(mesh.count,color.setHex(c));mesh.count++;
 }
 let generation=-1,center:WorldPoint=[Infinity,Infinity],localCars:Lane[]=[],localPeople:Lane[]=[],nearSignals:{mark:RideSignal;x:number;z:number;yaw:number}[]=[];
 let vehicleGraph=new Map<string,Lane[]>(),pedGraph=new Map<string,Lane[]>(),liveCars=new Set<string>(),livePeople=new Set<string>(),clock=0;
 let cars:Actor[]=[],people:Actor[]=[];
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
 function spawn(buffer:Actor[],pool:Lane[],live:Set<string>,cap:number,px:number,pz:number,walk:boolean,py=0){
  buffer=buffer.filter(a=>{const p=at(a.lane,a.s);return live.has(key(a.lane))&&sq(p[0]-px,p[1]-pz)<245**2;});
  const rnd=stable(seed++),grade=!walk?pool.filter(p=>p.layered):[];
  for(let i=0;i<80&&pool.length&&buffer.length<cap;i++){
   const choices=grade.length&&i%(Math.abs(py)>.65?2:4)===0?grade:pool;
   const lane=choices[Math.floor(rnd()*choices.length)],s=(.20+.60*rnd())*lane.n,[x,z]=at(lane,s),d=sq(x-px,z-pz);
   if(d<14**2||d>185**2||walk&&city.isDrivable(x,z,-.05)||buffer.some(a=>{const p=at(a.lane,a.s);return Math.abs(levelAt(lane,s)-levelAt(a.lane,a.s))<1.45&&sq(x-p[0],z-p[1])<(walk?2.8:13)**2;}))continue;
   buffer.push({lane,s,speed:walk?.8:3,skin:Math.floor(rnd()*6),breed:Math.floor(rnd()*10),phase:rnd()*Math.PI*2});
  }
  return buffer;
 }
 function advance(actor:Actor,dt:number,graph:Map<string,Lane[]>,walk:boolean,px:number,pz:number,py:number,traffic:Actor[],frame:Map<Actor,{x:number;z:number;y:number;lane:Lane}>){
  const l=actor.lane,[x,z]=at(l,actor.s);let target=l.limit;
  if(!walk){
   const y=levelAt(l,actor.s);
   if(Math.abs(y)<.45)for(const m of nearSignals){
    const dx=m.mark.x-x,dz=m.mark.z-z,along=dx*l.dx+dz*l.dz,cross=Math.abs(dx*l.dz-dz*l.dx);
    if(cross<7&&along>=3&&along<26&&signalPhase(clock,m.mark.id)!=='green')target=Math.min(target,Math.max(0,(along-5)*.62));
   }
   function yieldTo(ax:number,az:number,ay:number,gap:number){
    if(Math.abs(y-ay)>1.35)return;
    const dx=ax-x,dz=az-z,dot=dx*l.dx+dz*l.dz;
    if(dot>0&&dot<28&&Math.abs(dx*l.dz-dz*l.dx)<2.15)target=Math.min(target,Math.max(0,(dot-gap)*.68));
   }
   yieldTo(px,pz,py,5.5);
   for(const other of traffic)if(other!==actor){const p=frame.get(other)!;yieldTo(p.x,p.z,p.y,other.breed===0?8.1:5.7);}
  }else if(Math.abs(py)<1.1&&sq(x-px,z-pz)<3.5**2){
   target=.22;
  }
  actor.speed+=Math.max(-dt*(walk?2:5.0),Math.min(dt*(walk?1.3:2.0),target-actor.speed));
  actor.s+=actor.speed*dt;
  if(actor.s<l.n)return true;
  const available=(graph.get(coord(l.b))??[]).filter(q=>Math.abs(q.y0-l.y1)<.55&&coord(q.b)!==coord(l.a)&&q.dx*l.dx+q.dz*l.dz>-.3&&Math.abs(q.offset-l.offset)<3.5);
  if(!available.length)return false;
  // Prefer staying on the same source road, with a gentle turn as fallback.
  available.sort((a,b)=>(Number(b.way===l.way)-Number(a.way===l.way))*3+(b.dx-a.dx)*l.dx+(b.dz-a.dz)*l.dz);
  actor.lane=available[0];actor.s=Math.min(actor.s-l.n,actor.lane.n-.01);return true;
 }
 const palette=[0xacb9b2,0x48596a,0x871b2c,0xd0b7a2,0x275947,0x464753];
 const clothes=[0xe5a05c,0x8f4956,0x6e899a,0xd6cbac,0x4b685a,0x984969];
 let check=0;
 function draw(px:number,pz:number,dt:number,quality:number,on:boolean,py=0){
  for(const b of [shells,lights,limbs,heads,bodies,poles,signalLenses])b.count=0;
  enabled=on;
  if(!on)return [0,0,0] as const;
  clock+=dt;check-=dt;
  if(city.serial!==generation||sq(px-center[0],pz-center[1])>40**2){generation=city.serial;center=[px,pz];rebuild(px,pz);check=0;}
  if(check<=0){
   check=.83;
   cars=spawn(cars.slice(0,quality),localCars,liveCars,quality,px,pz,false,py);
   const foot=Math.min(16,quality);
   people=spawn(people.slice(0,foot),localPeople,livePeople,foot,px,pz,true,py);
  }
  const positions=new Map(cars.map(a=>{const [x,z]=at(a.lane,a.s);return [a,{x,z,y:levelAt(a.lane,a.s),lane:a.lane}] as const;}));
  cars=cars.filter(a=>advance(a,dt,vehicleGraph,false,px,pz,py,cars,positions));
  people=people.filter(a=>advance(a,dt,pedGraph,true,px,pz,py,[],positions));
  function vehicle(a:Actor){
   const l=a.lane,[x,z]=at(l,a.s),y=l.layered?levelAt(l,a.s):height(x,z),yaw=Math.atan2(l.dx,l.dz),c=palette[a.skin];
   const bus=a.breed===0&&l.limit>=8,auto=a.breed===1||a.breed===2,bike=a.breed===3||a.breed===4;
   const w=bus?2.38:auto?1.30:bike?.61:1.73,length=bus?7.45:auto?2.28:bike?1.80:3.92;
   const put=(m:T.InstancedMesh,k:number,h:number,j:number,ww:number,hh:number,dd:number,hex:number)=>instance(m,x+l.dz*k+l.dx*j,y+h,z-l.dx*k+l.dz*j,ww,hh,dd,yaw,hex);
   if(bike){
    put(shells,0,.48,0,w,.30,length*.72,c);put(shells,0,.84,.03,.48,.45,.38,0x364752);put(shells,0,1.14,.02,.25,.24,.25,0x27302e);
    for(const j of [-.62,.62])put(shells,0,.26,j,.20,.50,.50,0x191d1c);
   }else{
    put(shells,0,bus?.61:.59,0,w,bus?.75:.52,length,auto?0x284c32:c);
    put(shells,0,bus?1.6:1.0,auto?-.19:0,w*.89,bus?1.02:.49,length*(bus?.93:auto?.70:.63),0x334b56);
    put(shells,0,bus?2.20:1.28,auto?-.19:0,w*.91,.16,length*(bus?.95:auto?.76:.65),auto?0xebbc32:bus?0x427789:c);
    for(const j of [-length*.31,length*.31])for(const i of [-1,1])put(shells,i*w*.45,.29,j,.22,.57,.55,0x222624);
   }
   for(const i of [-.32,.32]){put(lights,i*w,.62,length*.51,.13,.084,.09,0xffe5a4);put(lights,i*w,.62,-length*.51,.13,.092,.09,a.speed<.8?0xff6347:0xaf382d);}
  }
  cars.forEach(vehicle);
  let walkers=0;
  for(const a of people){
   const [x,z]=at(a.lane,a.s);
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
  for(const s of nearSignals){
   const y=height(s.x,s.z),ph=signalPhase(clock,s.mark.id);
   instance(poles,s.x,y+1.65,s.z,.10,3.3,.10,s.yaw,0x46534f);
   instance(poles,s.x,y+3.44,s.z,.24,.62,.18,s.yaw,0x242c2b);
   for(const [i,status,onHex,off] of [[0,'red',0xff5140,0x713a35],[1,'amber',0xffcc62,0x715a33],[2,'green',0x5bfa91,0x345e4b]] as const)
    instance(signalLenses,s.x,y+3.63-i*.19,s.z,.185,.144,.19,s.yaw,status===ph?onHex:off);
  }
  for(const b of [shells,lights,limbs,heads,bodies,poles,signalLenses]){b.instanceMatrix.needsUpdate=true;if(b.instanceColor)b.instanceColor.needsUpdate=true;}
  return [cars.length,walkers,cars.filter(a=>a.lane.layered&&Math.abs(levelAt(a.lane,a.s))>.6).length] as const;
 }
 function contact(x:number,z:number,y=0){
  if(!enabled)return null;
  const a=cars.find(a=>{
   const l=a.lane,[u,v]=at(l,a.s),dx=x-u,dz=z-v;
   if(Math.abs(levelAt(l,a.s)-y)>1.25)return false;
   const bus=a.breed===0&&l.limit>=8,auto=a.breed===1||a.breed===2,bike=a.breed===3||a.breed===4;
   return Math.abs(dx*l.dx+dz*l.dz)<(bus?4.14:auto?1.54:bike?1.28:2.31)&&Math.abs(dx*l.dz-dz*l.dx)<(bus?1.48:auto?.95:bike?.60:1.17);
  });
  return a?[a.lane.dx*a.speed,a.lane.dz*a.speed] as const:null;
 }
 function dispose(){group.removeFromParent();for(const o of [shells,lights,limbs,heads,bodies,poles,signalLenses])o.dispose();material.dispose();ink.dispose();box.dispose();human.dispose();}
 return {group,draw,contact,dispose};
}
