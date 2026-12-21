import type {RideStructure} from './world';
export type FlyoverStyle='hebbal'|'airport'|'domlur'|'richmond'|'yeshwanthpur'|'silk-ramp'|'concrete';
type Point3=[number,number,number];
export type RoadSolid={type:'shaft'|'cap'|'portal-cap'|'plinth'|'bearing'|'return',center:Point3,dimensions:Point3,yaw:number,color:number,chamfer?:number};
export type RoadVolumeClear=(x:number,z:number,radius:number,bottom:number,top:number)=>boolean;
const styles={
 hebbal:{span:34,web:.53,depth:1.18,pier:0x8c8b80,head:0xa39e90,base:0x77776d,edge:0xa7a193,soffit:0x737267},
 airport:{span:29.3,web:.57,depth:1.02,pier:0x96958a,head:0xa4a093,base:0x79776c,edge:0xa9a69a,soffit:0x79786e},
 domlur:{span:27,web:.62,depth:.98,pier:0x9a9489,head:0xa8a292,base:0x7d796e,edge:0xb1a899,soffit:0x747069},
 richmond:{span:20,web:.69,depth:.83,pier:0x969085,head:0xa19a89,base:0x807b6a,edge:0xaca38c,soffit:0x777168},
 yeshwanthpur:{span:27,web:.58,depth:1.03,pier:0x939591,head:0xa3a5a0,base:0x757772,edge:0xadaca6,soffit:0x747773},
 'silk-ramp':{span:32,web:.56,depth:1.26,pier:0x9b9b95,head:0xadaaa1,base:0x828681,edge:0xaaa79e,soffit:0x75746e},
 concrete:{span:33,web:.65,depth:.86,pier:0x929087,head:0xa3a092,base:0x77776d,edge:0xaaa294,soffit:0x76746b},
};
export const flyoverFinish=(variant:FlyoverStyle)=>styles[variant];
export function flyoverStyle(f:Pick<RideStructure,'name'>&Partial<Pick<RideStructure,'id'>>,hebbal=false):FlyoverStyle{
 if(f.id===369868961||f.id===369845099)return 'airport';
 if(hebbal)return 'hebbal';
 if(f.id===378425665||f.id===378468045)return 'yeshwanthpur';
 const name=f.name?.toLowerCase()??'';
 if(/\bdomlur\b.*\b(flyover|bridge)\b|\b(flyover|bridge)\b.*\bdomlur\b/.test(name))return 'domlur';
 if(/\brichmond\b.*\b(flyover|bridge)\b|\b(flyover|bridge)\b.*\brichmond\b/.test(name))return 'richmond';
 return 'concrete';
}
export function detailedRoadBridge(f:RideStructure){
 return f.kind==='road'&&f.motor===true&&f.height>0&&!!f.profile&&f.profile.length===f.points.length&&f.profile.every(Number.isFinite)&&
 ['bridge','flyover','elevated'].includes(f.grade);
}
export function planRoadBents(f:RideStructure,variant:FlyoverStyle,clear:RoadVolumeClear,limit=48):RoadSolid[]{
 if(!detailedRoadBridge(f)||f.width<3)return [];
 const profile=f.profile!,g=styles[variant],spans=[] as {i:number;from:number;to:number;dx:number;dz:number}[];
 let total=0;
 for(let i=1;i<f.points.length;i++){
  const a=f.points[i-1],b=f.points[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
  if(len<.05)continue;
  spans.push({i,from:total,to:total+len,dx:dx/len,dz:dz/len});total+=len;
 }
 const sample=(d:number)=>{
  const s=spans.find(s=>d>=s.from&&d<=s.to);
  if(!s)return;
  const a=f.points[s.i-1],b=f.points[s.i],u=(d-s.from)/(s.to-s.from);
  return {x:a[0]+(b[0]-a[0])*u,z:a[1]+(b[1]-a[1])*u,y:profile[s.i-1]+(profile[s.i]-profile[s.i-1])*u,dx:s.dx,dz:s.dz};
 };
 const out:RoadSolid[]=[], half=f.width*.5;
 let last=-Infinity;
 // Select along the measured OSM centerline, not once per polyline point.
 // Probe both directions and across the deck before omitting a whole bent.
 for(let d=Math.max(4,Math.min(total*.5,g.span*.5));d<=total-3&&out.length<limit;d+=g.span){
  for(const skew of [0,4,-4,8,-8,12,-12]){
   const at=d+skew;
   if(at<3||at>total-3||at-last<Math.min(12,g.span*.48))continue;
   const s=sample(at);if(!s||s.y<3.0)continue;
   const soffit=s.y-Math.min(g.depth,s.y*.9);
   // Give the bearings real space between the deck and the concrete head.
   const capTop=soffit-.10,capBottom=capTop-.47,yaw=Math.atan2(s.dx,s.dz);
   const place=(dx:number,height:number):Point3=>[s.x+s.dz*dx,height,s.z-s.dx*dx];
   const wide=(variant==='hebbal'||variant==='airport')&&f.width>=6.0;
   const paired=[-half*.45,half*.45];
   const search:{offsets:number[];portal:boolean}[]=(wide?[paired,[0]]:[[0]]).map(offsets=>({offsets,portal:false}));
   // Divided surface roads and curved ramps rarely share the deck centre.
   // Sweep at sub-metre steps under the deck to find a clear reservation;
   // do not add a shaft based on a road's lane count or name.
   const maxOffset=half-.64;
   for(let o=.55;o<=maxOffset+.001;o+=.50)search.push({offsets:[-o],portal:false},{offsets:[o],portal:false});
   if(maxOffset>.55)search.push({offsets:[-maxOffset],portal:false},{offsets:[maxOffset],portal:false});
   if(capBottom>4.1)for(const margin of [1.4,2.8,4.2,6]){
    const o=half+margin;if(o+.68<=11)search.push({offsets:[-o,o],portal:true});
   }
   let complete:RoadSolid[]|undefined;
   for(const {offsets,portal} of search){
    const pierWidth=portal?1.05:offsets.length===2?.71:
     variant==='richmond'?1.20:variant==='yeshwanthpur'?1.48:variant==='silk-ramp'?1.50:variant==='domlur'?1.08:.90;
    const footLength=variant==='hebbal'||variant==='airport'?1.46:1.20;
    const footingWidth=pierWidth*1.26;
    const reach=Math.max(...offsets.map(Math.abs))+footingWidth*.5+.10;
    const headHalf=Math.max(half*g.web,reach);
    if(!portal&&headHalf>half+.12)continue;
    const ok=(offset:number,radius:number,bottom:number,top:number)=>{
     const [x,,z]=place(offset,bottom);return clear(x,z,radius,bottom,top);
    };
    const footRadius=Math.hypot(footingWidth*.5,footLength*.5)+.10;
    if(!offsets.every(o=>ok(o,footRadius,-.08,capBottom)))continue;
    const capDepth=variant==='hebbal'||variant==='airport'?1.47:variant==='yeshwanthpur'?1.55:1.18;
    // Span the full head and bearings, including the small gap below the
    // deck. Check the first and last circles beyond the cap's end faces.
    const probes=Math.ceil(headHalf*2/.52);
    if(!Array.from({length:probes+1},(_,i)=>i*headHalf*2/probes-headHalf).every(o=>ok(o,capDepth*.5+.18,capBottom,soffit)))continue;
    complete=[{type:portal?'portal-cap':'cap',center:place(0,(capTop+capBottom)*.5),dimensions:[headHalf*2,.47,capDepth],yaw,color:g.head,chamfer:portal?.26:.16}];
    for(const o of offsets){
     complete.push({type:'plinth',center:place(o,.075),dimensions:[footingWidth,.30,footLength],yaw,color:g.base,chamfer:.09},
      {type:'shaft',center:place(o,(capBottom+.19)*.5),dimensions:[pierWidth,capBottom-.19,variant==='hebbal'||variant==='airport'?1.04:variant==='yeshwanthpur'?1.23:.85],yaw,color:g.pier,chamfer:variant==='richmond'?.06:.14});
    }
    const bearing=Math.min(headHalf*.65,half*g.web*.84);
    for(const o of [-bearing,bearing]){
     complete.push({type:'bearing',center:place(o,(capTop+soffit)*.5),dimensions:[.34,.10,.44],yaw,color:0x3f4240});
    }
    break;
   }
   if(complete){out.push(...complete);last=at;break;}
  }
 }
 // Short earth-retaining cheeks are restricted to mapped terminals.
 // Use split side returns so there is no arbitrary wall across a ramp.
 for(const end of [false,true])if(end?f.endPortal:f.startPortal){
  const s=sample(end?total-3.8:3.8);
  if(!s||s.y<.38||s.y>2.15)continue;
  const yaw=Math.atan2(s.dx,s.dz),height=s.y-.07;
  for(const side of [-1,1]){
   const offset=side*(half-.28),x=s.x+s.dz*offset,z=s.z-s.dx*offset;
   if(!clear(x,z,1.07,-.06,height))continue;
   out.push({type:'return',center:[x,height*.5,z],dimensions:[.38,height,1.65],yaw,color:g.head,chamfer:.08});
  }
 }
 return out;
}

/** Anchor small deck details to the map rather than restarting at each tile. */
export function flyoverDetailStations(a:readonly [number,number],b:readonly [number,number],spacing:number){
 const dx=b[0]-a[0],dz=b[1]-a[1],axis=Math.abs(dx)>=Math.abs(dz)?0:1;
 const u=a[axis],v=b[axis],low=Math.min(u,v),high=Math.max(u,v);
 const result:number[]=[];
 if(spacing<1||!Number.isFinite(spacing)||high-low<.045)return result;
 for(let x=Math.ceil(low/spacing)*spacing;x<high-.00001&&result.length<30;x+=spacing)result.push((x-u)/(v-u));
 return result;
}
