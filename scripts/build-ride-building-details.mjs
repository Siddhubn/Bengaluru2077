// Verified building parts augment, never replace, the existing mapped shells.
import {project,polygonArea} from '../atlas/geo.js';
import {osmMetres} from '../atlas/geo-geometry.js';
const point=p=>project(p).map(n=>Math.round(n*100)/100);
const label=v=>typeof v==='string'&&v.trim()?v.trim().normalize('NFC').slice(0,150):undefined;
const quantity=(v,max)=>typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v.trim())&&+v>0&&+v<=max?+v:undefined;
const colour=v=>typeof v==='string'&&/^(#[\da-f]{3}|#[\da-f]{6}|[a-z]{3,16})$/i.test(v.trim())?v.trim():undefined;
const material=v=>typeof v==='string'&&/^[a-z_:-]{2,30}$/i.test(v.trim())?v.trim():undefined;
const size=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max?v:undefined;
const meters=(v,min,max)=>size(osmMetres(v),min,max);
const key=(type,id)=>type+':'+id;
const bounds=r=>{
 let w=Infinity,n=Infinity,e=-Infinity,s=-Infinity;
 for(const [x,z] of r){w=Math.min(w,x);n=Math.min(n,z);e=Math.max(e,x);s=Math.max(s,z);}
 return [w,n,e,s];
};
const within=([x,z],[w,n,e,s],pad=0)=>x>=w-pad&&x<=e+pad&&z>=n-pad&&z<=s+pad;
const overlaps=(a,b,pad=0)=>a[0]<=b[2]+pad&&a[2]>=b[0]-pad&&a[1]<=b[3]+pad&&a[3]>=b[1]-pad;
function ring(source){
 const out=[];
 for(const p of source??[]){
  if(!Number.isFinite(p.lat)||!Number.isFinite(p.lon))return null;
  const q=point(p),prev=out.at(-1);
  if(!prev||q[0]!==prev[0]||q[1]!==prev[1])out.push(q);
 }
 const first=out[0],last=out.at(-1);
 if(out.length<4||first[0]!==last[0]||first[1]!==last[1])return null;
 out.pop();
 return polygonArea(out)>.18?out:null;
}
const inside=(p,r)=>{
 let inRing=false;const [x,z]=p;
 for(let i=0,j=r.length-1;i<r.length;j=i++){
  const [a,b]=r[i],[c,d]=r[j];
  if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)inRing=!inRing;
 }
 return inRing;
};
function distanceToBoundary(p,r){
 let best=Infinity;
 for(let i=0;i<r.length;i++){
  const a=r[i],b=r[(i+1)%r.length],dx=b[0]-a[0],dz=b[1]-a[1],len=dx*dx+dz*dz;
  const f=len?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/len)):0;
  best=Math.min(best,Math.hypot(p[0]-a[0]-dx*f,p[1]-a[1]-dz*f));
 }
 return best;
}
const mean=r=>[r.reduce((s,p)=>s+p[0],0)/r.length,r.reduce((s,p)=>s+p[1],0)/r.length];
const almostSame=(a,b,tolerance=.4)=>Math.abs(polygonArea(a)-polygonArea(b))<=Math.max(1,polygonArea(a)*.05)
  &&a.every(p=>distanceToBoundary(p,b)<=tolerance)&&b.every(p=>distanceToBoundary(p,a)<=tolerance);
function samples(r){
 return [...r,...r.map((p,i)=>{const b=r[(i+1)%r.length];return [(p[0]+b[0])*.5,(p[1]+b[1])*.5];})];
}
function belongs(part,parent,padding){
 const points=samples(part.rings[0]);
 const [outer,...holes]=parent.rings;
 const pl=points.length;
 if(!overlaps(part.bbox,parent.bbox,padding))return false;
 let hit=0;
 for(const p of points)if(within(p,parent.bbox,padding)
    &&(inside(p,outer)||distanceToBoundary(p,outer)<=padding)
    &&!holes.some(h=>inside(p,h)&&distanceToBoundary(p,h)>padding))hit++;
 return hit/pl>=.90;
}
function visualMeta(tags,minHeight,top){
 const shape=material(tags['roof:shape']),roofHeightRaw=meters(tags['roof:height'],.1,70);
 const width=top-minHeight;
 return {roofShape:shape,roofHeight:roofHeightRaw?Math.min(width,roofHeightRaw):undefined,roofHeightRaw,
   roofOrientation:material(tags['roof:orientation']),roofDirection:label(tags['roof:direction']),
   wallMaterial:material(tags['building:material']),wallColour:colour(tags['building:colour']),
   roofMaterial:material(tags['roof:material']),roofColour:colour(tags['roof:colour']),
   architecture:material(tags['building:architecture'])};
}
const apply=(base,meta)=>{for(const [k,v] of Object.entries(meta))if(v!==undefined)base[k]=v;};

export function enrichRideBuildings(buildings,places,snapshot,boundary){
 const baseIndex=new Map(buildings.map(b=>[key(b.sourceType??'way',b.id),b]));
 const siteEntries=places.filter(p=>p.geometryBasis==='Mapped site perimeter')
  .map(p=>({...p,bbox:bounds(p.rings[0]),area:polygonArea(p.rings[0])}));
 const candidates=[], report={newNamedFootprints:0,matchedBuildingDetails:0,sourcePartAreas:0,partsWithoutHeight:0,duplicateParts:0,geometryRejected:0};
 for(const row of snapshot.areas){
  let base=baseIndex.get(key(row.type,row.id));
  const tags=row.tags;
  const polys=row.polygons.map(p=>{const outer=ring(p.geometry);return outer?[outer,...(p.holes??[]).map(ring).filter(Boolean)]:null;}).filter(Boolean);
  // These named OSM relations carry genuine building tags and a closed
  // footprint, unlike the separate park/High Court site outlines.
  if(!base&&row.type==='relation'&&[446900,3366845].includes(row.id)&&label(tags.name)&&tags.building&&polys.length===1){
    const top=meters(tags.height,3,350),minHeight=meters(tags.min_height,0,349)??0;
    if(top&&top>minHeight&&polys[0][0].every(p=>within(p,boundary,90))){
      base={id:row.id,sourceType:'relation',rings:polys[0],height:top,minHeight,heightBasis:'Sourced',
        name:label(tags.name),nameKn:label(tags['name:kn']),kind:material(tags.building),levels:quantity(tags['building:levels'],120),
        use:label(tags.amenity),useAttribute:tags.amenity?'amenity':undefined,detailSource:'pinned-osm-outline',
        ...visualMeta(tags,minHeight,top)};
      buildings.push(base);baseIndex.set(key(row.type,row.id),base);report.newNamedFootprints++;
    }
  }
  if(base&&polys.some(r=>r.length===base.rings.length&&almostSame(r[0],base.rings[0]))){
    const meta=visualMeta(tags,base.minHeight??0,base.height);
    if(Object.values(meta).some(v=>v!==undefined)){apply(base,meta);if(!base.detailSource)base.detailSource='pinned-osm-matched';report.matchedBuildingDetails++;}
  }
  const volumeTag=material(tags['building:part']);
  if(!volumeTag||volumeTag==='no')continue;
  report.sourcePartAreas++;
  // A feature tagged as both the building and the building part is an
  // existing base volume. Do not create a second copy of its geometry.
  if(base&&polys.every(r=>almostSame(r[0],base.rings[0]))){report.duplicateParts++;continue;}
  const levels=quantity(tags['building:levels'],120), floor=quantity(tags['building:min_level'],115);
  const explicitMin=meters(tags.min_height,0,349);
  const minHeight=explicitMin??(floor?floor*3.1:0), explicitTop=meters(tags.height,.2,350);
  const height=explicitTop??(levels?Math.round(levels*31)/10:undefined);
  if(height===undefined||height<minHeight+.12){report.partsWithoutHeight++;continue;}
  for(const [partIndex,rings] of polys.entries()){
   if(!rings[0].every(p=>within(p,boundary,90))){report.geometryRejected++;continue;}
   const area=polygonArea(rings[0]),bbox=bounds(rings[0]);
   candidates.push({id:row.id,sourceType:row.type,part:true,partIndex,volumeTag,name:label(tags.name),nameKn:label(tags['name:kn']),kind:material(tags.building),
     rings,bbox,area,height,minHeight,heightBasis:explicitTop===undefined?'Derived':'Sourced',
     minHeightBasis:explicitMin!==undefined?'OSM min_height tag':floor?'From tagged minimum level':'OSM default ground reference',
     levels,detailSource:'pinned-osm-part',...visualMeta(tags,minHeight,height)});
  }
 }
 const parents=buildings.map(b=>({...b,bbox:bounds(b.rings[0]),area:polygonArea(b.rings[0])}));
 const groupMembership=new Map();
 for(const group of snapshot.groups??[]){
  const outline=group.members.find(m=>m[2]==='outline');
  const base=outline&&baseIndex.get(key(outline[0]==='w'?'way':'relation',outline[1]));
  if(!base)continue;
  for(const [type,id,role] of group.members)if(role==='part')groupMembership.set(key(type==='w'?'way':'relation',id),base);
 }
 const selected=[];
 for(const c of candidates){
  // Reject repeated coincident footprints at the same height (distinct
  // vertical storeys on a shared footprint are still valid).
  if(selected.some(q=>Math.abs(q.height-c.height)<.12&&Math.abs(q.minHeight-c.minHeight)<.12
       &&overlaps(q.bbox,c.bbox,1)&&almostSame(q.rings[0],c.rings[0],.6)) ||
      parents.some(q=>Math.abs(q.height-c.height)<.12&&Math.abs((q.minHeight??0)-c.minHeight)<.12
        &&overlaps(q.bbox,c.bbox,1)&&almostSame(q.rings[0],c.rings[0],.6))){
    report.duplicateParts++;continue;
  }
  let parent=groupMembership.get(key(c.sourceType,c.id));
  if(parent)c.linkBasis='OSM building relation';
  if(!parent){
   const shape=parents.filter(p=>p.area>Math.min(c.area*.92,15)&&belongs(c,p,1.6)).sort((a,b)=>a.area-b.area)[0];
   if(shape){parent=baseIndex.get(key(shape.sourceType??'way',shape.id));c.linkBasis='Mapped footprint containment';}
  }
  if(parent){c.parentId=parent.id;c.parentType=parent.sourceType??'way';parent.partIds??=[];if(!parent.partIds.includes(c.id))parent.partIds.push(c.id);}
  const site=siteEntries.filter(s=>belongs(c,s,.35)||inside(mean(c.rings[0]),s.rings[0])).sort((a,b)=>a.area-b.area)[0];
  if(site)c.siteId=site.id;
  selected.push(c);
 }
 const buildingParts=selected.map(({bbox,area,...c})=>c);
 report.parts=buildingParts.length;
 report.sourceHeightParts=buildingParts.filter(p=>p.heightBasis==='Sourced').length;
 report.parentedParts=buildingParts.filter(p=>p.parentId!==undefined).length;
 report.siteLinkedParts=buildingParts.filter(p=>p.siteId!==undefined).length;
 report.baseFootprintsWithParts=buildings.filter(p=>p.partIds?.length).length;
 return {buildingParts,report};
}
