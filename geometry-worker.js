import {ShapeUtils,Vector2} from './three.module.js';
import {project, inverse, polygonArea, buildingHeight} from './geo.js';

const kinds=['buildings','roads','metro','green','water','density','edges'];
const inSet=(value, choices)=>choices.includes(value);
function build(payload) {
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
  function ribbon(layer, points, halfWidth, y, id, rank) {
    let d=0;
    for(let i=1;i<points.length;i++){
      const [x,z]=points[i-1], [X,Z]=points[i], dx=X-x,dz=Z-z,l=Math.hypot(dx,dz);
      if(l<.1)continue;
      const u=dz/l*halfWidth,v=-dx/l*halfWidth;
      const a=[x-u,y,z-v],b=[x+u,y,z+v],c=[X+u,y,Z+v],e=[X-u,y,Z-v];
      const D=d+l;
      const l0=[id,0,rank,d],r0=[id,1,rank,d],r1=[id,1,rank,D],l1=[id,0,rank,D];
      triangle(layer,a,b,c,[l0,r0,r1]);triangle(layer,a,c,e,[l0,r1,l1]);d=D;
    }
  }
  for(const e of data){
    const t=e.tags??e.properties??{};
    const shape=e.geometry??e.points??(Number.isFinite(e.lat)?[{lat:e.lat,lon:e.lon}]:[]);
    if(!Array.isArray(shape) || !shape.length)continue;
    const co=shape.map(p=>Array.isArray(p)?{lat:p[0],lon:p[1]}:p)
      .filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon));
    if(!co.length)continue;
    let points=co.map(project),closed=false;
    if(points.length>3 && Math.hypot(points[0][0]-points.at(-1)[0],points[0][1]-points.at(-1)[1])<.3) {
      closed=true;points=points.slice(0,-1);
    }
    const [centX,centZ] = points.reduce(([x,z],[p,q])=>[x+p/points.length,z+q/points.length],[0,0]);
    const centre=inverse(centX,centZ);
    const isStation=(t.station==='subway'||t.subway==='yes'||t.station==='light_rail') && !!t.name;
    if(isStation) stations.push({id:e.id, name:t.name, kn:t['name:kn'], type:e.type??(points.length===1?'node':'way'), ...centre});
    const holes=(e.holes??[]).map(ring=>ring.filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)).map(project))
      .map(ring=>ring.length>3 && Math.hypot(ring[0][0]-ring.at(-1)[0],ring[0][1]-ring.at(-1)[1])<.3 ? ring.slice(0,-1):ring)
      .filter(ring=>ring.length>=3);
    const area=closed?Math.max(0,polygonArea(points)-holes.reduce((a,ring)=>a+polygonArea(ring),0)):0;
    const feature={id:e.id,type:e.type??(points.length===1?'node':'way'),tags:t,...centre,area};
    const index=features.length;
    if(t.building && t.building!=='no' && area>3 && area<1e6){
      const h=buildingHeight(t,area);
      const bounds=points.reduce((b,[x,z])=>[Math.min(b[0],x),Math.min(b[1],z),Math.max(b[2],x),Math.max(b[3],z)],
        [Infinity,Infinity,-Infinity,-Infinity]);
      Object.assign(feature,h,{layer:'buildings',bounds});
      const key=[Math.floor(centX/150),Math.floor(centZ/150)].join(',');
      cells.set(key,(cells.get(key)||0)+1);
      buildingRows.push({points,holes,index,key,h:h.height});
    }else if(t.highway && points.length>1){
      const rank= inSet(t.highway,['motorway','trunk','primary','motorway_link','trunk_link','primary_link']) ? 2 :
        inSet(t.highway,['secondary','secondary_link','tertiary','tertiary_link'])?1:0;
      const grade=t.bridge && t.bridge!=='no'? 4:0;
      ribbon('roads',closed?[...points,points[0]]:points,[1.7,3.5,6][rank],.45+rank*.14+grade,index,rank);
      feature.layer='roads';
    }else if(t.railway && points.length>1){
      let status= t['atlas:rail_status']==='construction'||t.railway==='construction'?1:t['atlas:rail_status']==='proposed'||t.railway==='proposed'?2:0;
      const metro=t.railway==='subway'||t.railway==='light_rail'||t.construction==='subway'||t.proposed==='subway'||t.subway==='yes';
      ribbon('metro',points,metro?2.7:1.8,2.8,index,status || (metro?0:3));feature.layer='metro';
    }else if(closed && area>20 && (t.natural==='water'||t.water||t.waterway==='riverbank')){
      surface('water',points,.15,index,0,holes);feature.layer='water';
    }else if(closed && area>20 && (t.leisure||t.landuse||t.natural==='wood')){
      surface('green',points,.18,index,0,holes);feature.layer='green';
    }else continue;
    features.push(feature);
  }
  let built=0;
  for(const row of buildingRows) {
    const {points,holes,index,key,h}=row;
    const faces=tri(points,holes),footprint=points.concat(...holes);
    if(!faces.length)continue;
    built++;
    const intensity=Math.min(1,cells.get(key)/66), y=Math.min(350,h);
    const value=[index,1,intensity,y];
    for(const f of faces) triangle('buildings',...f.map(i=>[footprint[i][0],y,footprint[i][1]]),[value,value,value]);
    for(const ring of [points,...holes]) for(let i=0;i<ring.length;i++){
      const [x,z]=ring[i],[X,Z]=ring[(i+1)%ring.length];
      if(Math.hypot(X-x,Z-z)<.15)continue;
      const a=[x,0,z],b=[X,0,Z],c=[X,y,Z],d=[x,y,z];
      const side=[index,0,intensity,y];
      boundary(d,c,side);
      // Close rooftop volume with one vertical seam per distinct corner (no diagonals).
      const prev=ring[(i+ring.length-1)%ring.length];
      const l=Math.hypot(x-prev[0],z-prev[1]),r=Math.hypot(X-x,Z-z);
      if(l>.15&&r>.15&&(Math.abs((x-prev[0])*(Z-z)-(z-prev[1])*(X-x))/(l*r))>.22)
        boundary(a,d,[index,1,intensity,y]);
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
self.onmessage=({data:{id, payload}})=>{
  try {const {transfer,...out}=build(payload); self.postMessage({id,...out},transfer);}
  catch(e){self.postMessage({id,error:e.message});}
};
