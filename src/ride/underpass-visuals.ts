import * as THREE from 'three';

export type UnderpassPoint = Readonly<{x: number; y: number; z: number}>;
export type UnderpassVisualRun = Readonly<{
  id?: string | number; name?: string;
  points: readonly UnderpassPoint[];
  /** Total width of the existing road surface, not including these side details. */
  width: number;
  covered?: boolean; clearance?: number; roofY?: number; startPortal?: boolean; endPortal?: boolean;
  /** Add only edge and ceiling detail when the existing scene supplies structural walls/ceiling. */
  fixturesOnly?: boolean;
}>;

// Source-observed visual families; profile dimensions, fixture spacing and materials are illustrative.
// BDA Mekhri DPR plate 4-11: https://images.assettype.com/barandbench/import/2016/11/WP-No.-53613-of-2016-NBF-Part-1.pdf#page=64
// KR 2026 corporate drainage work: https://www.newindianexpress.com/cities/bengaluru/2026/Oct/17/bengaluru-central-city-corporation-ends-water-stagnation-at-kr-circle-underpass
// Mekhri original night photo: https://commons.wikimedia.org/wiki/File:Mekhri_Circle_underpass_at_night_(1).JPG
// CNR locally authored science art: https://timesofindia.indiatimes.com/city/bengaluru/wall-lessons-bengalurus-cnr-rao-underpass-now-tells-science-stories/articleshow/70734153.cms
type Finish = {wall: number; seam: number; coping: number; curb: number; fascia: number; family: string; grateEvery: number; lampEvery: number};
export function underpassFinish(name = ''): Finish {
  const n = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (/mekh?ri|meh?kri/.test(n)) return {family:'mekhri',wall:0x9b9b8f,seam:0x5e625c,coping:0xa6a898,curb:0xe5bf47,fascia:0x797e74,grateEvery:14,lampEvery:8};
  if (/krcircle|krishnaraja/.test(n)) return {family:'kr',wall:0x9e988c,seam:0x656056,coping:0xbab0a0,curb:0xeee5ce,fascia:0x8d8374,grateEvery:7,lampEvery:6.5};
  if (/dairycircle/.test(n)) return {family:'dairy',wall:0x798a94,seam:0x53656b,coping:0x9c9f95,curb:0xe4bc4f,fascia:0x507a96,grateEvery:13,lampEvery:9};
  if (/millers?road|millersunderpass/.test(n)) return {family:'rail',wall:0x8b8074,seam:0x62584f,coping:0x9b9285,curb:0xd9d5bf,fascia:0x777473,grateEvery:11,lampEvery:6};
  if (/cnrrao/.test(n)) return {family:'cnr',wall:0x979184,seam:0x625e54,coping:0xa4a59a,curb:0xe4bd45,fascia:0x797f74,grateEvery:11,lampEvery:8};
  return {family:'generic',wall:0x9b988e,seam:0x66645a,coping:0xaca79a,curb:0xe3c052,fascia:0x82847b,grateEvery:13,lampEvery:9};
}

type Station = UnderpassPoint & {s:number; rx:number; rz:number};
const finite = (p:UnderpassPoint) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
export function planUnderpass(run: UnderpassVisualRun) {
  const points: UnderpassPoint[] = [];
  for (const p of run.points) {
    const prior=points.at(-1);
    if (finite(p) && (!prior || Math.hypot(p.x-prior.x,p.z-prior.z)>0.045)) points.push(p);
  }
  if (points.length<2 || !Number.isFinite(run.width) || run.width<2 || run.width>80) return null;
  const half=run.width/2, covered=run.covered===true;
  const clearance=Number.isFinite(run.clearance) ? Math.max(3,Math.min(9,run.clearance!)) : 4.65;
  const finish=underpassFinish(run.name);
  const roof=(p:UnderpassPoint)=>Number.isFinite(run.roofY) ? run.roofY!-p.y : clearance;
  let s=0;
  const base: Station[]=points.map((p,i)=>{
    const q=points[Math.max(0,i-1)], r=points[Math.min(points.length-1,i+1)];
    const dl=Math.hypot(p.x-q.x,p.z-q.z), dr=Math.hypot(r.x-p.x,r.z-p.z);
    if(i>0)s+=dl;
    const lx=dl?(p.z-q.z)/dl:0,lz=dl?(q.x-p.x)/dl:0,rx=dr?(r.z-p.z)/dr:lx,rz=dr?(p.x-r.x)/dr:lz;
    const ln=Math.hypot(lx+rx,lz+rz);
    const nx=ln?(lx+rx)/ln:rx,nz=ln?(lz+rz)/ln:rz;
    const m=dl&&dr?Math.min(1.22,1/Math.max(.4,Math.abs(nx*rx+nz*rz))):1;
    return {...p,s,rx:nx*m,rz:nz*m};
  });
  const length=s;
  const samples:Station[]=[base[0]];
  for(let i=1;i<base.length;i++){
    const a=base[i-1],b=base[i],count=Math.ceil((b.s-a.s)/4.2);
    for(let j=1;j<count;j++){
      const t=j/count;
      samples.push({x:lerp(a.x,b.x,t),y:lerp(a.y,b.y,t),z:lerp(a.z,b.z,t),s:lerp(a.s,b.s,t),rx:lerp(a.rx,b.rx,t),rz:lerp(a.rz,b.rz,t)});
    }
    samples.push(b);
  }
  const at=(distance:number):Station=>{
    const d=THREE.MathUtils.clamp(distance,0,length);
    let lo=1,hi=base.length-1;
    while(lo<hi){const m=(lo+hi)>>1;if(base[m].s<d)lo=m+1;else hi=m;}
    const a=base[lo-1],b=base[lo],t=(d-a.s)/(b.s-a.s);
    return {x:lerp(a.x,b.x,t),y:lerp(a.y,b.y,t),z:lerp(a.z,b.z,t),s:d,rx:lerp(a.rx,b.rx,t),rz:lerp(a.rz,b.rz,t)};
  };
  return {samples,at,half,length,clearance,roof,covered,finish,startPortal:covered&&run.startPortal===true,endPortal:covered&&run.endPortal===true};
}
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
type Vec=readonly [number,number,number];
const offset=(p:Station,d:number,h:number):Vec=>[p.x+p.rx*d,p.y+h,p.z+p.rz*d];
class Batch {
  xyz:number[]=[]; rgb:number[]=[];
  quad(a:Vec,b:Vec,c:Vec,d:Vec,hex:number) {
    const ink=new THREE.Color(hex);
    for(const v of [a,b,c,a,c,d]){this.xyz.push(...v);this.rgb.push(ink.r,ink.g,ink.b);}
  }
  mesh(material:THREE.Material){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.xyz,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.rgb,3));
    g.computeVertexNormals();g.computeBoundingSphere();
    return new THREE.Mesh(g,material);
  }
}
function sheet(batch:Batch,a:Station,b:Station,d1:number,d2:number,h1:number,h2:number,hex:number){
  batch.quad(offset(a,d1,h1),offset(b,d1,h1),offset(b,d2,h2),offset(a,d2,h2),hex);
}
function wall(batch:Batch,a:Station,b:Station,d:number,lowA:number,lowB:number,highA:number,highB:number,hex:number){
  batch.quad(offset(a,d,lowA),offset(b,d,lowB),offset(b,d,highB),offset(a,d,highA),hex);
}
function roofSheet(batch:Batch,a:Station,b:Station,d1:number,d2:number,roof:(p:Station)=>number,lift:number,hex:number){
  batch.quad(offset(a,d1,roof(a)+lift),offset(b,d1,roof(b)+lift),offset(b,d2,roof(b)+lift),offset(a,d2,roof(a)+lift),hex);
}
function level(p:Station,height:number):Station { return {...p,y:height}; }
function beam(batch:Batch,a:Station,b:Station,d1:number,d2:number,yLow:number,yHigh:number,hex:number){
  sheet(batch,a,b,d1,d2,yHigh,yHigh,hex);
  sheet(batch,a,b,d2,d1,yLow,yLow,hex);
  wall(batch,a,b,d1,yLow,yLow,yHigh,yHigh,hex);
  wall(batch,b,a,d2,yLow,yLow,yHigh,yHigh,hex);
  for(const p of [a,b])batch.quad(offset(p,d1,yLow),offset(p,d2,yLow),offset(p,d2,yHigh),offset(p,d1,yHigh),hex);
}
function tone(hex:number,shift:number):number{
  const rgb=[hex>>16&255,hex>>8&255,hex&255].map(x=>Math.max(0,Math.min(255,x+shift)));
  return rgb[0]*65536+rgb[1]*256+rgb[2];
}
const railGlow=0xeef4de;
/** Adds a two-batch merged reference-inspired overlay. No collisions, live data or untagged roof. */
export function addUnderpassVisuals(parent:THREE.Group,runs:readonly UnderpassVisualRun[]){
  const group=new THREE.Group();group.name='Bengaluru underpass visual kit';
  const opaque=new Batch(),lit=new Batch();
  for(const run of runs){
    const p=planUnderpass(run);if(!p)continue;
    const {at,samples,half,length,finish:f,covered,roof}=p;
    const edge=half+.022; // Every vertical curb/wall is at or outside the existing skin.
    const structuralWall=edge+.20;
    const cap=(s:Station)=>covered?roof(s)+.16:Math.max(.145,.30-s.y);
    const top=(s:Station)=>covered?roof(s)+.16:Math.max(.105,.25-s.y);
    for(let i=1;i<samples.length;i++){
      const a=samples[i-1],b=samples[i],aTop=top(a),bTop=top(b);
      if(!covered&&Math.min(a.y,b.y)>-.10)continue;
      for(const side of [-1,1]){
        if(!run.fixturesOnly){
          const h0A=covered?.44:Math.min(aTop,.42),h0B=covered?.44:Math.min(bTop,.42);
          wall(opaque,a,b,structuralWall*side,.04,.04,h0A,h0B,tone(f.wall,-27));
          wall(opaque,a,b,structuralWall*side,h0A,h0B,aTop,bTop,tone(f.wall,[1,-6,4,0,-2][i%5]));
          opaque.quad(offset(a,structuralWall*side,aTop),offset(b,structuralWall*side,bTop),offset(b,(structuralWall+.31)*side,cap(b)),offset(a,(structuralWall+.31)*side,cap(a)),f.coping);
          wall(opaque,a,b,(structuralWall+.31)*side,.01,.01,cap(a),cap(b),tone(f.wall,-12));
          if(aTop>.50&&bTop>.50){
            const aSeam=at(Math.min(b.s,a.s+.048));
            wall(opaque,a,aSeam,(structuralWall-.003)*side,h0A,h0A,aTop,aTop,f.seam);
          }
          if(f.family==='rail'&&covered){
            for(let h=.70;h<Math.min(roof(a),roof(b));h+=.37) wall(opaque,a,b,(structuralWall-.004)*side,h,h,h+.015,h+.015,f.seam);
          }
        }
        sheet(opaque,a,b,edge*side,structuralWall*side,.093,.143,tone(f.coping,-16));
        sheet(opaque,a,b,edge*side,edge*side,.015,.093,tone(f.wall,-38));
      }
      if(covered&&!run.fixturesOnly) {
        roofSheet(opaque,a,b,-structuralWall,structuralWall,roof,0,tone(f.wall,-36));
        const cross=at(Math.min(b.s,a.s+.11));
        roofSheet(opaque,a,cross,-structuralWall,structuralWall,roof,-.026,tone(f.wall,-55));
      }
    }
    for(const side of [-1,1]){
      for(let d=.45;d+.8<length;d+=1.5){
        const a=at(d),b=at(d+.70);
        if(!covered&&Math.max(a.y,b.y)>-.36)continue;
        // A small dark/light curb band, not a solid object within the lane.
        const ink=f.curb;
        sheet(opaque,a,b,(edge-.003)*side,(edge-.003)*side,.020,.093,ink);
        sheet(opaque,a,b,(edge-.003)*side,(edge+.102)*side,.095,.121,ink);
      }
      for(let d=2;d+.60<length;d+=f.grateEvery){
        const a=at(d),b=at(d+.56);if(!covered&&Math.max(a.y,b.y)>-.24)continue;
        sheet(opaque,a,b,(edge+.018)*side,(edge+.168)*side,.145,.145,0x363833);
        for(let j=0;j<7;j++){
          const k=d+.031+j*.071;
          sheet(opaque,at(k),at(k+.018),(edge+.029)*side,(edge+.157)*side,.148,.148,0x777568);
        }
      }
      if(covered){
        // Surface-mounted service conduit and lit fixtures, all safely at the existing roof plane.
        const conduit=(half-.22)*side, lamp=(half-.62)*side;
        for(let i=1;i<samples.length;i++) roofSheet(opaque,samples[i-1],samples[i],conduit-.028,conduit+.028,roof,-.095,0x4b4840);
        for(let d=Math.min(3,length/2);d+.2<length;d+=f.lampEvery){
          const a=at(Math.max(.12,d-.50)),b=at(Math.min(length-.06,d+.50));
          beam(opaque,level(a,a.y+roof(a)),level(b,b.y+roof(b)),lamp-.115,lamp+.115,-.165,-.075,0x585b50);
          roofSheet(lit,at(Math.max(.15,d-.43)),at(Math.min(length-.09,d+.43)),lamp-.067,lamp+.067,roof,-.17,railGlow);
        }
      }
    }
    for(const d of [p.startPortal?0:-1,p.endPortal?length:-1]){
      if(d<0)continue;
      const a=at(d===0?0:Math.max(0,length-.27)),b=at(d===0?Math.min(length,.27):length);
      beam(opaque,level(a,a.y+roof(a)),level(b,b.y+roof(b)),-structuralWall-.18,structuralWall+.18,0,.37,f.fascia);
      for(const side of [-1,1]){
        const lo=side===1?structuralWall:-structuralWall-.18,hi=side===1?structuralWall+.18:-structuralWall;
        beam(opaque,level(a,a.y+roof(a)),level(b,b.y+roof(b)),lo,hi,Math.min(a.y,b.y)-Math.max(a.y+roof(a),b.y+roof(b))+.145,.02,tone(f.fascia,-12));
        // Safety bands are paint on the fascia's edge post rather than floating barriers.
        const post=at(d),mark=at(d===0?Math.min(length,.009):Math.max(0,length-.009));
        for(let h=.26;h<1.35;h+=.28){
          opaque.quad(offset(post,lo,h),offset(post,hi,h+.12),offset(mark,hi,h+.255),offset(mark,lo,h+.135),f.curb);
        }
      }
    }
  }
  if(opaque.xyz.length)group.add(opaque.mesh(new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.89})));
  if(lit.xyz.length)group.add(lit.mesh(new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide})));
  parent.add(group);
  return group;
}
