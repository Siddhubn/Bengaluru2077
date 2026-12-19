import {ShapeUtils,Vector2} from './three.module.js';
import {project, inverse, polygonArea} from './geo.js';

const kinds=['buildings','roads','metro','green','water','density','edges'];
import {cleanLine,corridor,corridorStrip,dimensions,simpleRoof} from './geo-geometry.js';
import {enrichWayTags,loadWayTags} from './osm-way-tags.js';
export function buildGeometry(payload, wayTags=null) {
  const data=payload.elements??payload.features;
  if(!Array.isArray(data)) throw new Error('Invalid map tile');
  const blocks=Object.fromEntries(kinds.map(k=>[k,{p:[],a:[]}]));
  const features=[], stations=[];
  const cells=new Map();
  const buildingRows=[];
  function triangle(layer,p1,p2,p3,values) {
    const b=blocks[layer]; b.p.push(...p1,...p2,...p3);
    b.a.push(...values[0],...values[1],...values[2]);
  }
  function boundary(a,b,v){
    const e=blocks.edges;
    e.p.push(...a,...b);e.a.push(...v,...v);
  }
  function tri(points, holes) {
    const ring=ps=>ps.map(([x,z])=>new Vector2(x,z));
    return ShapeUtils.triangulateShape(ring(points),holes.map(ring));
  }
  function surface(layer, points, y, id, flag=0, holes=[]) {
    const footprint=points.concat(...holes);
    for(const f of tri(points,holes)) {
      const q=f.map(i=>[footprint[i][0],y,footprint[i][1]]);
      const v=[id,1,flag,0];
      triangle(layer,...q,[v,v,v]);
    }
  }
  function ribbon(layer, points, width, y, id, rank, closed) {
    const vertex=([x,z])=>[x,y,z];
    for(const {l0,r0,l1,r1,d0,d1} of corridorStrip(points,width,closed)){
      const a=[id,0,rank,d0],b=[id,1,rank,d0],c=[id,1,rank,d1],d=[id,0,rank,d1];
      triangle(layer,vertex(l0),vertex(r0),vertex(r1),[a,b,c]);
      triangle(layer,vertex(l0),vertex(r1),vertex(l1),[a,c,d]);
    }
  }
  const seenParts=new Set();
  for(const e of data){
    const t=enrichWayTags(e,e.tags??e.properties??{},wayTags);
    const shape=e.geometry??e.points??(Number.isFinite(e.lat)?[{lat:e.lat,lon:e.lon}]:[]);
    if(!Array.isArray(shape) || !shape.length)continue;
    const co=shape.map(p=>Array.isArray(p)?{lat:p[0],lon:p[1]}:p)
      .filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon));
    if(!co.length)continue;
    let points=co.map(project),closed=false;
    if(points.length>3 && Math.hypot(points[0][0]-points.at(-1)[0],points[0][1]-points.at(-1)[1])<.3) {
      closed=true;points=points.slice(0,-1);
    }
    points=cleanLine(points,closed);
    if(!points.length)continue;
    const [centX,centZ] = points.reduce(([x,z],[p,q])=>[x+p/points.length,z+q/points.length],[0,0]);
    const centre=inverse(centX,centZ);
    const isStation=(t.station==='subway'||t.subway==='yes'||t.station==='light_rail') && !!t.name;
    if(isStation) stations.push({id:e.id, name:t.name, kn:t['name:kn'], type:e.type??(points.length===1?'node':'way'), ...centre});
    const holes=(e.holes??[]).map(ring=>ring.filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)).map(project))
      .map(ring=>ring.length>3 && Math.hypot(ring[0][0]-ring.at(-1)[0],ring[0][1]-ring.at(-1)[1])<.3 ? ring.slice(0,-1):ring)
      .map(ring=>cleanLine(ring,true)).filter(ring=>ring.length>=3);
    const area=closed?Math.max(0,polygonArea(points)-holes.reduce((a,ring)=>a+polygonArea(ring),0)):0;
    const feature={id:e.id,type:e.type??(points.length===1?'node':'way'),tags:t,...centre,area};
    const index=features.length;
    if(((t.building&&t.building!=='no')||(t['building:part']&&t['building:part']!=='no')) && area>3 && area<1e6){
      // Dedup exact repeated projected rings for the same source way/relation only.
      // Separate real footprints that share their vertex positions remain distinct.
      if(e.id!=null){
        const at=points.reduce((best,p,i)=>p[0]<points[best][0]||(p[0]===points[best][0]&&p[1]<points[best][1])?i:best,0);
        const part=feature.type+':'+e.id+':'+points[at].join(',')+':'+area.toFixed(3);
        if(seenParts.has(part))continue;
        seenParts.add(part);
      }
      const h=dimensions(t,area);
      const roof=simpleRoof(points,holes,h,{...t,minHeight:h.minHeight});
      const bounds=points.reduce((b,[x,z])=>[Math.min(b[0],x),Math.min(b[1],z),Math.max(b[2],x),Math.max(b[3],z)],
        [Infinity,Infinity,-Infinity,-Infinity]);
      Object.assign(feature,h,{layer:'buildings',bounds,roofRendered:roof?h.roofShape:'flat',roofHeightBasis:roof?.roofHeightBasis??null});
      const key=[Math.floor(centX/150),Math.floor(centZ/150)].join(',');
      cells.set(key,(cells.get(key)||0)+1);
      buildingRows.push({points,holes,index,key,dimensions:h,roof});
    }else if(t.highway && points.length>1){
      const style=corridor(t);
      ribbon('roads',points,style.width,style.y,index,style.rank,closed);
      Object.assign(feature,style,{layer:'roads',length:lineLength(points,closed)});
    }else if(t.railway && points.length>1){
      const status=t['atlas:rail_status']==='construction'||t.railway==='construction'?1:t['atlas:rail_status']==='proposed'||t.railway==='proposed'?2:0;
      const style=corridor(t,true);
      ribbon('metro',points,style.width,style.y,index,status||(style.metro?0:3),closed);
      Object.assign(feature,style,{layer:'metro',length:lineLength(points,closed)});
    }else if(closed && area>20 && (t.natural==='water'||t.water||t.waterway==='riverbank')){
      surface('water',points,.15,index,0,holes);feature.layer='water';
    }else if(closed && area>20 && (t.leisure||t.landuse||t.natural==='wood')){
      surface('green',points,.18,index,0,holes);feature.layer='green';
    }else continue;
    features.push(feature);
  }
  let built=0;
  for(const row of buildingRows) {
    const {points,holes,index,key,dimensions:{height,minHeight,heightConfidence},roof}=row;
    const faces=tri(points,holes),footprint=points.concat(...holes);
    if(!faces.length)continue;
    built++;
    const intensity=Math.min(1,cells.get(key)/66), y=roof?.eaves??height;
    // Retain fractional density shading while reserving the integer part for confidence.
    const display=({Sourced:2,Derived:1,Estimated:0}[heightConfidence]??0)+intensity*.99;
    const value=[index,1,display,height], side=[index,0,display,height];
    if(roof){
      for(const face of roof.faces)triangle('buildings',...face,[value,value,value]);
      for(const face of roof.gables)triangle('buildings',...face,[side,side,side]);
      for(const [a,b] of roof.lines)boundary(a,b,value);
    }else for(const f of faces) triangle('buildings',...f.map(i=>[footprint[i][0],y,footprint[i][1]]),[value,value,value]);
    if(minHeight>0) for(const f of faces)triangle('buildings',...f.map(i=>[footprint[i][0],minHeight,footprint[i][1]]),[side,side,side]);
    for(const ring of [points,...holes]) for(let i=0;i<ring.length;i++){
      const [x,z]=ring[i],[X,Z]=ring[(i+1)%ring.length];
      if(Math.hypot(X-x,Z-z)<.15)continue;
      const a=[x,minHeight,z],b=[X,minHeight,Z],c=[X,y,Z],d=[x,y,z];
      boundary(d,c,side);
      // Close rooftop volume with one vertical seam per distinct corner (no diagonals).
      const prev=ring[(i+ring.length-1)%ring.length];
      const l=Math.hypot(x-prev[0],z-prev[1]),r=Math.hypot(X-x,Z-z);
      if(l>.15&&r>.15&&(Math.abs((x-prev[0])*(Z-z)-(z-prev[1])*(X-x))/(l*r))>.22)
        boundary(a,d,value);
      triangle('buildings',a,c,b,[side,side,side]);triangle('buildings',a,d,c,[side,side,side]);
    }
  }
  for(const [key,n] of cells) {
    const [x,z]=key.split(',').map(v=>Number(v)*150);
    const a=[x,.25,z],b=[x+150,.25,z],c=[x+150,.25,z+150],d=[x,.25,z+150],v=[-1,0,Math.min(1,n/80),n];
    triangle('density',a,b,c,[v,v,v]);triangle('density',a,c,d,[v,v,v]);
  }
  const entries=Object.entries(blocks).map(([k,v])=>[k,{p:new Float32Array(v.p),a:new Float32Array(v.a)}]);
  const geom=Object.fromEntries(entries);
  return {geom, transfer:entries.flatMap(([,v])=>[v.p.buffer,v.a.buffer]),features,stations,counts:{buildings:built,
    roads:features.filter(x=>x.layer==='roads').length, rail:features.filter(x=>x.layer==='metro').length}};
}
function lineLength(points,closed){
  const n=points.length;
  return points.reduce((sum,[x,z],i)=>i||closed?sum+Math.hypot(x-points[(i+n-1)%n][0],z-points[(i+n-1)%n][1]):sum,0);
}
if(typeof self!=='undefined'){
  const supplemental=loadWayTags();
  self.onmessage=async({data:{id,payload}})=>{
    try {
      const {transfer,...out}=buildGeometry(payload,await supplemental);
      self.postMessage({id,...out},transfer);
    }catch(e){self.postMessage({id,error:e.message});}
  };
}
