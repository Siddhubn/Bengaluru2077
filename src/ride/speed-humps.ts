import packed from './speed-humps.json';

export type SpeedHump=[id:number,kind:'hump'|'bump'|'table',x:number,z:number,ux:number,uz:number,
  width:number,length:number,height:number,sourceRoads:number[],tile:string,taggedDimensions:number];
export const mappedSpeedHumps=packed.humps as unknown as SpeedHump[];
const cellSize=32;
const cells=new Map<string,SpeedHump[]>(),tiles=new Map<string,SpeedHump[]>();
const key=(a:number,b:number)=>a+'_'+b;
for(const h of mappedSpeedHumps){
 const x=Math.floor(h[2]/cellSize),z=Math.floor(h[3]/cellSize),k=key(x,z);
 if(!cells.has(k))cells.set(k,[]);
 cells.get(k)!.push(h);
 if(!tiles.has(h[10]))tiles.set(h[10],[]);
 tiles.get(h[10])!.push(h);
}
export function speedHumpsInTile(id:string):readonly SpeedHump[]{return tiles.get(id)??[];}
const unit=(v:number)=>Math.max(0,Math.min(1,v));
const ease=(u:number)=>.5-.5*Math.cos(Math.PI*unit(u));
export function speedHumpProfile(h:SpeedHump,along:number,across:number){
 const longitudinal=Math.abs(along),lateral=Math.abs(across),half=h[6]/2;
 if(longitudinal>=h[7]/2||lateral>=half)return 0;
 const flat=h[1]==='table'?h[7]*.27:0;
 const rise=1-ease((longitudinal-flat)/(h[7]/2-flat));
 return h[8]*rise*ease((half-lateral)/Math.min(.30,half*.40));
}

export function speedHumpHeight(x:number,z:number,loaded:(tile:string)=>boolean){
 const a=Math.floor(x/cellSize),b=Math.floor(z/cellSize);
 let y=0;
 for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++)for(const h of cells.get(key(i,j))??[]){
  const dx=x-h[2],dz=z-h[3];
  if(Math.abs(dx)>22||Math.abs(dz)>22||!loaded(h[10]))continue;
  y=Math.max(y,speedHumpProfile(h,dx*h[4]+dz*h[5],dx*h[5]-dz*h[4]));
 }
 return y;
}

/** Bounded per-road-tile geometry. The mesh and wheel contacts share the same profile. */
export function speedHumpGeometry(rows:readonly SpeedHump[]){
 const asphalt:number[]=[],paint:number[]=[];
 for(const h of rows){
  const sections=new Set(Array.from({length:17},(_,i)=>h[7]*(i/16-.5)));
  const flat=h[1]==='table'?h[7]*.27:0;
  if(flat){sections.add(-flat);sections.add(flat);}
  const points=[...sections].sort((a,b)=>a-b),half=h[6]/2,edge=Math.min(.30,half*.40);
  const bands=[-half,-half+edge,half-edge,half];
  const point=(a:number,c:number,raise:number)=>[
   h[2]+a*h[4]+c*h[5],
   .032+speedHumpProfile(h,a,c)+raise,
   h[3]+a*h[5]-c*h[4],
  ];
  const face=(to:number[],a:number,b:number,c:number,d:number,lift:number)=>{
   const A=point(a,c,lift),B=point(b,c,lift),C=point(b,d,lift),D=point(a,d,lift);
   to.push(...A,...B,...C,...A,...C,...D);
  };
  for(let i=1;i<points.length;i++)for(let j=1;j<bands.length;j++)face(asphalt,points[i-1],points[i],bands[j-1],bands[j],0);
  // Readable game markings, not a claim that each real hump has this paint.
  const n=Math.max(2,Math.min(9,Math.floor((h[6]-.40)/.9)));
  for(const side of [-1,1])for(let s=0;s<n;s++){
   const ctr=(s+.5)/n*(h[6]-edge*2)-half+edge, w=Math.min(.23,h[6]/n*.29);
   const mid=side*h[7]*.31,breadth=Math.min(.18,h[7]*.10);
   if(h[1]==='hump'){
    // Broken V pointing toward the crown, following Karnataka guidance
    // without guessing the condition or markings of an individual hump.
    const a=ctr-w,b=ctr+w,bias=(c:number)=>side*(Math.abs(c)/half)*h[7]*.11;
    const A=point(mid-breadth/2+bias(a),a,.010),B=point(mid+breadth/2+bias(a),a,.010);
    const C=point(mid+breadth/2+bias(b),b,.010),D=point(mid-breadth/2+bias(b),b,.010);
    paint.push(...A,...B,...C,...A,...C,...D);
   }else face(paint,mid-breadth/2,mid+breadth/2,ctr-w,ctr+w,.010);
  }
 }
 return {asphalt,paint};
}
