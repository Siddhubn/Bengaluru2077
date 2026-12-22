import * as T from 'three';

type P=[number,number,number];
type Sections=readonly (readonly [number,number,number,number,number])[];
// The fleet owns instancing, colours, and disposal. This module only supplies
// authored geometry to the same builder, in metres (+Z is the front).
interface AutoParts {
 add(g:T.BufferGeometry,color:number,x?:number,y?:number,z?:number,rx?:number,ry?:number,rz?:number):void;
 box(color:number,x:number,y:number,z:number,w:number,h:number,l:number,rx?:number,ry?:number,rz?:number):void;
 ellipsoid(color:number,x:number,y:number,z:number,w:number,h:number,l:number,segments?:number,rings?:number):void;
 panel(color:number,a:P,b:P,c:P,d:P):void;
 bar(color:number,a:P,b:P,r:number,steps?:number):void;
 bands(color:number,sections:Sections):void;
 roundedBands(color:number,sections:Sections):void;
 wheel(x:number,y:number,z:number,r:number,w:number,trim?:boolean):void;
}

export const AUTO_AXLES={front:1.054,rear:-.946,radius:.242,rearTrack:1.08} as const;
const green=0x07864f,greenDark=0x04623b,yellow=0xf1b91c,
 black=0x1e2324,canvas=0x2a2725,trim=0x444944,glass=0x39535d,
 ivory=0xf6e9ce,rubber=0x181d1d,seat=0x483e32;
const fz=AUTO_AXLES.front,rz=AUTO_AXLES.rear,r=AUTO_AXLES.radius;

export function addBengaluruAuto(b:AutoParts,l:AutoParts,brake:AutoParts,detail:boolean){
 const n=detail?12:6, shell=(detail?b.roundedBands:b.bands).bind(b);
 // Rear-engine chassis, separate passenger floor and low front footwell.
 // Do not create a box that extends through the door openings or wheel wells.
 b.box(greenDark,0,.285,-.30,1.04,.135,1.76);
 b.box(rubber,0,.365,.01,1.02,.055,1.23);
 b.bands(green,[[.26,.69,-1.27,-1.02,.11],[.41,1.19,-1.322,-1.137,.06],[.77,1.26,-1.318,-1.04,.07],[.82,1.21,-1.28,-1.015,.06]]);
 // Sloping, rounded narrow driver's footshield. Green stamped apron and
 // distinct black twin-lamp mask (not the previous invented single headlamp).
 shell(green,[[.32,.63,.48,.95,.12],[.43,.91,.61,1.045,.14],[.67,1.09,.65,1.185,.15],[.81,1.11,.68,1.15,.12],[.88,1.08,.70,1.11,.13]]);
 b.bands(black,[[.59,.31,1.10,1.215,.035],[.68,.79,1.04,1.241,.06],[.79,1.11,1.034,1.228,.07],[.849,1.086,1.034,1.19,.06]]);
 // Tapered yellow brow carries indicators and plate underneath the actual
 // forward-inclined windshield; wrap around its shoulder.
 b.bands(yellow,[[.842,1.105,.67,1.153,.095],[.931,1.115,.64,1.126,.09]]);
 // Glass outline follows the front profile: narrower at roof, broad at base.
 // Inset dark seal with a separate baked reflection strip; no alpha sorting.
 const glassFace=(p:AutoParts,color:number,halfBottom:number,halfTop:number,y0:number,y1:number,offset:number,c=.05)=>{
  const z=(y:number)=>1.126-(y-.93)*.44+offset;
  const pts:P[]=[[-halfBottom+c,y0,z(y0)], [halfBottom-c,y0,z(y0)], [halfBottom,y0+c,z(y0+c)],
    [halfTop,y1-c,z(y1-c)], [halfTop-c,y1,z(y1)], [-halfTop+c,y1,z(y1)], [-halfTop,y1-c,z(y1-c)],[-halfBottom,y0+c,z(y0+c)]];
  const mid:P=[0,(y0+y1)/2,z((y0+y1)/2)];
  for(let i=0;i<pts.length;i++)p.panel(color,mid,pts[i],pts[(i+1)%pts.length],pts[(i+1)%pts.length]);
 };
 glassFace(b,black,.551,.501,.924,1.567,.01);
 glassFace(b,glass,.514,.466,.96,1.532,.016,.038);
 if(detail){
  const wz=(y:number)=>1.15-(y-.93)*.44;
  b.panel(0x5c7882,[-.45,.982,wz(.982)],[-.33,.982,wz(.982)],[-.08,1.512,wz(1.512)],[-.20,1.512,wz(1.512)]);
  b.bar(black,[.05,.966,wz(.966)+.012],[.25,1.286,wz(1.286)+.012],.008,5);
  b.bar(black,[.05,.966,wz(.966)+.013],[.18,1.16,wz(1.16)+.013],.006,5);
 }
 for(const s of [-1,1]){
  b.bar(yellow,[s*.55,.87,1.098],[s*.51,1.58,.835],.036,detail?8:5);
  // Substantial side steps and wheel arch bodywork, with actual rear tyre
  // aperture and forward entrance instead of a solid waist-high wall.
  b.box(greenDark,s*.576,.339,-.028,.139,.071,.92);
  const side=(x:number,y:number,z:number):P=>[s*x,y,z];
  // Sculpted bulging fender surrounds (rather than occludes) the rear tyre.
  for(let i=0;i<n;i++){
   const a=i*Math.PI/n,c=(i+1)*Math.PI/n;
   const arc=(x:number,q:number,t:number)=>side(x,r+q*Math.sin(t),rz+q*Math.cos(t));
   b.panel(green,arc(.623,r+.035,a),arc(.623,r+.035,c),arc(.623,r+.12,c),arc(.623,r+.12,a));
   b.panel(greenDark,arc(.495,r+.035,a),arc(.495,r+.035,c),arc(.623,r+.035,c),arc(.623,r+.035,a));
   b.panel(green,arc(.623,r+.12,a),arc(.623,r+.12,c),arc(.52,r+.135,c),arc(.52,r+.135,a));
  }
  b.panel(green,side(.626,.51,-1.205),side(.626,.51,-.671),side(.607,.817,-.62),side(.607,.817,-1.26));
  b.panel(green,side(.59,.37,-.675),side(.59,.37,-.43),side(.59,.82,-.44),side(.607,.817,-.67));
  if(detail)b.bar(greenDark,side(.594,.82,-.43),side(.612,.82,-1.24),.021,5);
  if(detail)b.bar(black,side(.54,.39,.465),side(.51,.89,.65),.028,5);
  // Rear yellow canvas quarter and black edge binding. Middle side area
  // remains genuinely open to driver/seat/handrail geometry.
  b.panel(yellow,side(.614,.82,-1.24),side(.614,.82,-.848),side(.614,1.49,-.733),side(.603,1.49,-1.16));
  // Close the fabric seams to the rounded rear and roof side edge. The
  // opening remains ahead of the quarter panel, never behind the seat.
  b.panel(yellow,side(.614,.82,-1.24),side(.61,.817,-1.275),side(.585,1.46,-1.28),side(.603,1.49,-1.16));
  b.panel(yellow,side(.585,1.46,-1.28),side(.613,1.53,-1.15),side(.62,1.56,-.96),side(.603,1.49,-1.16));
  b.panel(yellow,side(.603,1.49,-1.16),side(.62,1.56,-.96),side(.6194,1.56,-.733),side(.614,1.49,-.733));
  b.panel(canvas,side(.617,.92,-1.14),side(.617,.92,-.958),side(.617,1.39,-.879),side(.609,1.39,-1.097));
  b.bar(black,side(.615,.80,-.846),side(.613,1.52,-.734),.018,5);
  b.bar(black,side(.611,.389,.27),side(.594,1.50,.32),.018,5);
  if(detail)b.bar(trim,side(.599,.95,-.79),side(.599,.95,.24),.015,5);
  // Round pair of reflectors recessed within the moulded black mask.
  b.add(new T.CircleGeometry(.105,detail?12:8).scale(1,.91,1),black,s*.37,.756,1.249);
  b.add(new T.CircleGeometry(.077,detail?14:8),0xb4bebc,s*.37,.754,1.255);
  l.add(new T.CircleGeometry(.067,detail?14:8),ivory,s*.37,.754,1.257);
  if(detail){
   for(const x of [-.022,.022]) b.bar(0xcfd3cf,[s*.37+x,.713,1.259],[s*.37+x,.795,1.259],.004,4);
  }
  b.box(black,s*.434,.887,1.143,.182,.074,.015,0,s*.10);
  l.box(0xdd7e16,s*.433,.887,1.154,.15,.05,.014,0,s*.10);
  if(detail){
   b.box(0xecdac0,s*.386,.887,1.163,.025,.039,.006);
   b.bar(trim,side(.518,1.27,.984),side(.672,1.341,.923),.013,6);
   b.ellipsoid(black,s*.677,1.348,.927,.108,.152,.067,9,4);
   b.ellipsoid(0x65818d,s*.677,1.348,.89,.086,.125,.016,7,3);
  }else b.box(black,s*.66,1.347,.91,.094,.13,.055);
  // Stamped vertical rear lamp housings and separately instanced brakes.
  b.box(black,s*.437,.605,-1.332,.15,.231,.022);
  l.box(0xc42f2b,s*.437,.643,-1.345,.122,.104,.014);
  l.box(0xe29a34,s*.437,.544,-1.345,.122,.06,.014);
  brake.box(0xff5140,s*.437,.643,-1.359,.108,.094,.016);
  if(detail){
   b.box(greenDark,s*.574,.302,-1.226,.115,.13,.03);
   b.bar(0xbbb3a0,side(.565,.799,-1.237),side(.565,.799,-.96),.011,5);
  }
  b.wheel(s*AUTO_AXLES.rearTrack/2,r,rz,r,.139);
 }
 // Cabin furniture & a driver, rather than an empty ghost cab. The driver's
 // khaki shirt and handlebar silhouette are visible through the open sides.
 b.box(seat,0,.71,-.70,1.01,.12,.46);
 b.box(seat,0,.88,-.945,1.02,.365,.123,-.14);
 b.box(black,0,.65,.39,.47,.102,.33);
 b.box(seat,0,.835,.25,.46,.30,.096,-.12);
 b.ellipsoid(0x987d5b,0,.977,.407,.37,.43,.255,detail?9:7,detail?6:4);
 b.ellipsoid(0x78634c,0,1.255,.455,.176,.219,.179,detail?10:7,detail?6:4);
 if(detail)b.ellipsoid(0x302b25,0,1.335,.444,.18,.095,.18,7,3);
 for(const s of [-1,1]){
  b.bar(0x9e8969,[s*.14,1.093,.43],[s*.20,.985,.76],.052,detail?6:5);
  b.bar(0x524d46,[s*.101,.76,.45],[s*.155,.426,.81],.063,6);
 }
 b.bar(black,[-.254,.981,.753],[.254,.981,.753],.018,6);
 // Curved canopy in lateral cross-section, crowned at the centre, with
 // rolled dark leading edge and yellow roof/side fabric per 2026 photos.
 const roof=[[-1.28,1.46,1.57,.585],[-1.15,1.53,1.665,.613],[-.96,1.56,1.704,.62],
  [.56,1.56,1.704,.616],[.73,1.55,1.675,.535],[.854,1.535,1.598,.516]];
 const segments=detail?10:6;
 const pt=(row:number,i:number):P=>{
  const [z,y,h,w]=roof[row],t=i/segments*Math.PI;
  return [-w*Math.cos(t),y+(h-y)*Math.sin(t),z];
 };
 for(let row=0;row<roof.length-1;row++){
  for(let i=0;i<segments;i++)b.panel(row>=3?canvas:yellow,pt(row,i),pt(row,i+1),pt(row+1,i+1),pt(row+1,i));
 }
 for(const row of [0,roof.length-1]){
  const centre:P=[0,roof[row][1],roof[row][0]];
  for(let i=0;i<segments;i++)b.panel(row===0?yellow:canvas,centre,pt(row,i),pt(row,i+1),pt(row,i+1));
 }
 for(const s of [-1,1]){
  b.bar(canvas,[s*.60,1.56,-.96],[s*.616,1.56,.56],.016,5);
  if(detail)b.bar(yellow,[s*.566,1.595,-.96],[s*.562,1.595,.55],.009,5);
 }
 // Soft fabric back, small inset rear window, engine service grille and plate.
 b.panel(yellow,[-.61,.817,-1.275],[.61,.817,-1.275],[.585,1.46,-1.28],[-.585,1.46,-1.28]);
 b.box(canvas,0,1.23,-1.287,.74,.34,.017);
 b.box(glass,0,1.23,-1.30,.66,.265,.012);
 if(detail)b.panel(0x5a737e,[-.30,1.12,-1.308],[-.14,1.12,-1.308],[.07,1.343,-1.308],[-.075,1.343,-1.308]);
 b.box(greenDark,0,.618,-1.329,.608,.158,.012);
 if(detail)for(let i=0;i<5;i++)b.box(0x263e30,0,.567+i*.026,-1.341,.482,.011,.007);
 b.box(black,0,.339,-1.326,1.061,.055,.056);
 b.box(yellow,0,.454,-1.337,.236,.082,.017);
 b.box(yellow,0,.888,1.157,.235,.075,.015);
 // Low centre badge and radiator slots, left generic (no registration/brand).
 b.box(0x8d9b92,0,.788,1.245,.108,.046,.010);
 b.box(black,0,.682,1.235,.29,.11,.017);
 if(detail)for(let i=0;i<3;i++)b.box(trim,0,.652+i*.03,1.251,.20-i*.027,.008,.005);
 // A realistic arched front mudguard over the single rolling wheel.
 for(let i=0;i<n;i++){
  const a=.13+i*(Math.PI-.26)/n,c=.13+(i+1)*(Math.PI-.26)/n;
  const p=(x:number,q:number,t:number):P=>[x,r+q*Math.sin(t),fz+q*Math.cos(t)];
  b.panel(green,p(-.13,r+.045,a),p(-.13,r+.045,c),p(0,r+.072,c),p(0,r+.072,a));
  b.panel(green,p(0,r+.072,a),p(0,r+.072,c),p(.13,r+.045,c),p(.13,r+.045,a));
 }
 if(detail){
  b.bar(trim,[-.099,r,fz],[-.099,.53,fz-.168],.021,7);
  b.bar(trim,[.099,r,fz],[.099,.53,fz-.168],.021,7);
 }
 b.wheel(0,r,fz,r,.137);
}
