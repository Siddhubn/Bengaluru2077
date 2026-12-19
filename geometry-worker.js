import {ShapeUtils,Vector2} from './three.module.js';
import {project, inverse, polygonArea} from './geo.js';

const kinds=['buildings','roads','metro','green','water','density','edges'];
import {cleanLine,corridor,corridorStrip,dimensions,simpleRoof} from './geo-geometry.js';
import {enrichWayTags,loadWayTags} from './osm-way-tags.js';
export function buildGeometry(payload,wayTags=null,{indexed=false,far=false}={}) {
  const data=payload.elements??payload.features;
  if(!Array.isArray(data)) throw new Error('Invalid map tile');
  indexed=indexed||far;
  const indexLayers=new Set(['buildings','roads','metro','green','water']);
  const blocks=Object.fromEntries(kinds.map(k=>[k,{p:[],a:[],i:indexed&&indexLayers.has(k)?[]:null}]));
  const farRoof=[];
  const features=[], stations=[];
  const cells=new Map();
  const buildingRows=[];
  function vertex(b,[x,y,z],v) {
    const i=b.p.length/3;
    b.p.push(x,y,z);b.a.push(...v);
    return i;
  }
  function triangle(layer,p1,p2,p3,values) {
    const b=blocks[layer]; b.p.push(...p1,...p2,...p3);
    b.a.push(...values[0],...values[1],...values[2]);
  }
  function flatFaces(layer,footprint,faces,y,v,recordFar=false){
    const b=blocks[layer];
    if(!b.i){
      for(const f of faces)triangle(layer,...f.map(i=>[footprint[i][0],y,footprint[i][1]]),[v,v,v]);
      return;
    }
    const start=b.p.length/3;
    for(const [x,z] of footprint)vertex(b,[x,y,z],v);
    for(const face of faces){
      const a=start+face[0],b0=start+face[1],c=start+face[2];
      b.i.push(a,b0,c);if(recordFar)farRoof.push(a,b0,c);
    }
  }
  function shapedFaces(layer,faces,v,recordFar=false){
    const b=blocks[layer];
    if(!b.i){
      for(const face of faces)triangle(layer,...face,[v,v,v]);
      return;
    }
    const seen=new Map();
    for(const face of faces){
      const i=face.map(p=>{
        let i=seen.get(p);
        if(i===undefined){i=vertex(b,p,v);seen.set(p,i);}
        return i;
      });
      b.i.push(...i);if(recordFar)farRoof.push(...i);
    }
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
    flatFaces(layer,footprint,tri(points,holes),y,[id,1,flag,0]);
  }
  function ribbon(layer, points, width, y, id, rank, closed) {
    const b=blocks[layer], point=([x,z])=>[x,y,z];
    let prior;
    for(const {l0,r0,l1,r1,d0,d1} of corridorStrip(points,width,closed)){
      const a=[id,0,rank,d0],d=[id,1,rank,d0],c=[id,1,rank,d1],e=[id,0,rank,d1];
      if(b.i){
        const shared=prior&&prior.l1===l0&&prior.r1===r0;
        const i=shared?prior.l:vertex(b,point(l0),a),j=shared?prior.r:vertex(b,point(r0),d);
        const L=vertex(b,point(l1),e),R=vertex(b,point(r1),c);
        b.i.push(i,j,R,i,R,L);prior={l1,r1,l:L,r:R};
      }else{
        triangle(layer,point(l0),point(r0),point(r1),[a,d,c]);
        triangle(layer,point(l0),point(r1),point(l1),[a,c,e]);
      }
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
      shapedFaces('buildings',roof.faces,value,far);
      shapedFaces('buildings',roof.gables,side);
      for(const [a,b] of roof.lines)boundary(a,b,value);
    }else flatFaces('buildings',footprint,faces,y,value,far);
    if(minHeight>0)flatFaces('buildings',footprint,faces,minHeight,side);
    const buildings=blocks.buildings;
    for(const ring of [points,...holes]){
      const base=buildings.p.length/3;
      if(buildings.i)for(const [x,z] of ring){
        vertex(buildings,[x,minHeight,z],side);vertex(buildings,[x,y,z],side);
      }
      for(let i=0;i<ring.length;i++){
        const [x,z]=ring[i],[X,Z]=ring[(i+1)%ring.length];
        if(Math.hypot(X-x,Z-z)<.15)continue;
        const a=[x,minHeight,z],b=[X,minHeight,Z],c=[X,y,Z],d=[x,y,z];
        boundary(d,c,side);
        // Close rooftop volume with one vertical seam per distinct corner (no diagonals).
        const prev=ring[(i+ring.length-1)%ring.length];
        const l=Math.hypot(x-prev[0],z-prev[1]),r=Math.hypot(X-x,Z-z);
        if(l>.15&&r>.15&&(Math.abs((x-prev[0])*(Z-z)-(z-prev[1])*(X-x))/(l*r))>.22)
          boundary(a,d,value);
        if(buildings.i){
          const A=base+i*2,B=base+(i+1)%ring.length*2;
          buildings.i.push(A,B+1,B,A,A+1,B+1);
        }else{
          triangle('buildings',a,c,b,[side,side,side]);triangle('buildings',a,d,c,[side,side,side]);
        }
      }
    }
  }
  for(const [key,n] of cells) {
    const [x,z]=key.split(',').map(v=>Number(v)*150);
    const a=[x,.25,z],b=[x+150,.25,z],c=[x+150,.25,z+150],d=[x,.25,z+150],v=[-1,0,Math.min(1,n/80),n];
    triangle('density',a,b,c,[v,v,v]);triangle('density',a,c,d,[v,v,v]);
  }
  const indexFor=(indices,vertices)=>vertices<=65536?new Uint16Array(indices):new Uint32Array(indices);
  const entries=Object.entries(blocks).map(([k,v])=>{
    const buffers={p:new Float32Array(v.p),a:new Float32Array(v.a)};
    if(v.i)buffers.i=indexFor(v.i,v.p.length/3);
    return [k,buffers];
  });
  const geom=Object.fromEntries(entries);
  const geomFar={};
  if(farRoof.length){
    const {p,a}=geom.buildings;
    geomFar.buildings={p,a,i:indexFor(farRoof,p.length/3)};
  }
  const transfer=[...new Set([...entries.map(([,b])=>b),...Object.values(geomFar)].flatMap(b=>Object.values(b).map(v=>v.buffer)))];
  return {geom,geomFar,transfer,features,stations,counts:{buildings:built,
    roads:features.filter(x=>x.layer==='roads').length, rail:features.filter(x=>x.layer==='metro').length}};
}
function lineLength(points,closed){
  const n=points.length;
  return points.reduce((sum,[x,z],i)=>i||closed?sum+Math.hypot(x-points[(i+n-1)%n][0],z-points[(i+n-1)%n][1]):sum,0);
}
if(typeof self!=='undefined'){
  const supplemental=loadWayTags();
  self.onmessage=async({data:{id,payload,options}})=>{
    try {
      const {transfer,...out}=buildGeometry(payload,await supplemental,options);
      self.postMessage({id,...out},transfer);
    }catch(e){self.postMessage({id,error:e.message});}
  };
}
