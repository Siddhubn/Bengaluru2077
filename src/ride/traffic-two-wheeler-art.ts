import * as T from 'three';

type Point = [number, number, number];
export type TwoWheelerStyle = 'scooter' | 'motorcycle';

interface DetailParts {
 add(geometry: T.BufferGeometry, color: number, x?: number, y?: number, z?: number): void;
 box(color: number, x: number, y: number, z: number, w: number, h: number, d: number, rx?: number, ry?: number, rz?: number): void;
 bar(color: number, from: Point, to: Point, radius: number, segments?: number): void;
 panel(color: number, a: Point, b: Point, c: Point, d: Point): void;
 ellipsoid(color: number, x: number, y: number, z: number, w: number, h: number, d: number, segments?: number, rings?: number): void;
}

/** Use a rounded tire cross-section without altering the radius or axle placement. */
export function addTwoWheelerWheel(
 b: DetailParts, x: number, y: number, z: number, r: number, w: number,
 style: TwoWheelerStyle, front: boolean,
){
 const profile = [
  [.65,-.35],[.76,-.47],[.88,-.50],[.955,-.38],[.988,-.20],[1,0],
  [.988,.20],[.955,.38],[.88,.50],[.76,.47],[.65,.35],[.65,-.35],
 ].map(([radius, width])=>new T.Vector2(r*radius,w*width));
 b.add(new T.LatheGeometry(profile,16).rotateZ(Math.PI/2),0x202427,x,y,z);
 for(const s of [-1,1]){
  const ax=x+s*w*.45, angle=s*Math.PI/2;
  b.add(new T.RingGeometry(r*.63,r*.73,18).rotateY(angle),0x414b51,ax,y,z);
  b.add(new T.RingGeometry(r*.675,r*.70,18).rotateY(angle),0x919a9a,ax+s*.001,y,z);
  const spokes=style==='scooter'?5:6;
  for(let i=0;i<spokes;i++){
   const a=i*2*Math.PI/spokes, sin=Math.sin(a), cos=Math.cos(a);
   const p=(radius:number, offset:number):Point=>[ax+s*.002,y+r*(sin*radius+cos*offset),z+r*(cos*radius-sin*offset)];
   // Reverse winding on the opposite alloy face so spokes are outward-facing.
   const innerA=p(.175,-.055), innerB=p(.20,.060), outerA=p(.66,.092), outerB=p(.66,.019);
   if(s>0)b.panel(0x677279,innerA,innerB,outerA,outerB);
   else b.panel(0x677279,outerB,outerA,innerB,innerA);
  }
  const disc=style==='motorcycle'&&front&&s===-1;
  b.add(new T.CircleGeometry(r*(disc?.24:.27),16).rotateY(angle),0x3f4a4f,ax+s*.007,y,z);
  if(disc){
   b.add(new T.RingGeometry(r*.30,r*.41,24).rotateY(angle),0x939b9c,ax+s*.009,y,z);
   for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    b.add(new T.CircleGeometry(r*.015,4).rotateY(angle),0x343c41,ax+s*.010,y+Math.sin(a)*r*.365,z+Math.cos(a)*r*.365);
   }
  }
  b.add(new T.CircleGeometry(r*.105,10).rotateY(angle),0x989d9b,ax+s*.011,y,z);
 }
}

/** Bodywork references the Activa110 and Raider, not copies or scanned assets. */
export function addTwoWheelerFittings(b: DetailParts, lamp: DetailParts, scooter: boolean){
 const metal=0xa2adb1, frame=0x292f33, rubber=0x303637;
 const front=scooter?.689:.746, r=scooter?.221:.284;
 for(const s of [-1,1]){
  // Legs, sealing boots and axle hardware provide a continuous visible load path.
  b.bar(metal,[s*.087,r+.10,front-.027],[s*.109,.817,front-.175],.013,7);
  b.bar(frame,[s*.086,r,front],[s*.094,r+.20,front-.052],.023,7);
  b.ellipsoid(metal,s*.090,r,front,.027,.033,.033,8,5);
  b.ellipsoid(0x5b717e,s*.345,1.204,.352,.101,.046,.019,9,5);
  b.bar(0x292f32,[s*.225,1.015,.465],[s*.312,1.005,.476],.008,5);
  lamp.box(0xdd9b47,s*(scooter?.117:.129),.711,-.794,.031,.032,.021,0,s*.17);
 }
 b.ellipsoid(0x526b77,0,1.491,-.006,.242,.098,.066,12,6);
 if(scooter){
  b.ellipsoid(0xdce1d9,0,.755,.552,.345,.335,.128,14,8);
  b.ellipsoid(0x303a3e,0,.999,.43,.226,.074,.160,11,6);
  b.box(0x81979f,0,1.033,.43,.12,.008,.067,-.2);
  b.box(rubber,0,.402,.102,.343,.024,.35);
  for(const s of [-1,1]){
   b.bar(metal,[s*.194,.619,-.09],[s*.241,.604,-.58],.012,6);
   b.bar(0x354144,[s*.211,.386,.271],[s*.219,.382,-.053],.014,6);
   b.bar(0x525d59,[s*.155,.794,-.565],[s*.167,.828,-.746],.014,6);
   for(let i=0;i<4;i++)b.box(0x586361,s*.108,.417,-.022+i*.075,.096,.006,.012);
  }
  b.ellipsoid(frame,.130,.287,-.509,.104,.124,.43,10,6);
  b.bar(0x626b6b,[.177,.292,-.357],[.178,.322,-.706],.028,8);
  b.ellipsoid(0x444d49,-.135,.272,-.489,.107,.151,.417,10,6);
 }else{
  b.ellipsoid(0x2e5c79,0,.874,.132,.399,.257,.484,14,8);
  b.ellipsoid(0x30393b,0,.999,.148,.092,.014,.092,12,5);
  b.ellipsoid(0x889495,0,1.006,.148,.059,.007,.059,10,4);
  b.ellipsoid(0x30383b,0,.858,.572,.222,.151,.105,12,7);
  b.bar(0x626a70,[.146,.334,-.137],[.182,.364,-.797],.036,8);
  b.bar(metal,[.181,.356,-.445],[.200,.374,-.742],.020,7);
  b.ellipsoid(0x242a2c,-.123,.326,-.532,.101,.109,.424,9,5);
  for(let i=0;i<5;i++)b.box(0x60696d,0,.406+i*.031,.017,.278,.009,.219);
  for(const s of [-1,1]){
   b.bar(frame,[s*.113,.410,-.215],[s*.235,.410,-.215],.017,6);
   b.bar(0x617681,[s*.175,.805,.242],[s*.183,.740,-.032],.010,6);
   b.bar(0x525a5d,[s*.142,.816,-.435],[s*.142,.833,-.602],.007,5);
   lamp.box(0xeaae58,s*.163,.858,.607,.059,.028,.021,0,s*.12);
  }
  b.bar(frame,[-.114,.487,-.433],[-.110,.685,-.31],.019,6);
  for(let i=0;i<6;i++){
   const p=i*.025;
   b.ellipsoid(0x966c40,-.111,.505+p,-.42+p*.62,.051,.013,.051,8,4);
  }
 }
}
