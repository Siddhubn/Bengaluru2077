import {polygonArea} from './geo.js';

export function osmMetres(value) {
  const s=String(value??'').trim();
  const a=/^(\d+(?:\.\d+)?|\.\d+)\s*(m|ft|')?$/i.exec(s);
  if(a) return Number(a[1])*(a[2]&&a[2].toLowerCase()!=='m'?.3048:1);
  const imperial=/^(\d+)\s*'\s*(\d+(?:\.\d+)?)\s*"$/.exec(s);
  if(imperial&&Number(imperial[2])<12) return Number(imperial[1])*.3048+Number(imperial[2])*.0254;
  return null;
}

export function dimensions(tags, area) {
  const h=osmMetres(tags.height);
  const part=tags['building:part'];
  const kind=tags.building || part;
  const floorCount=/^\d+(?:\.\d+)?$/.test(tags['building:levels'])?Number(tags['building:levels']):0;
  const floorHeight={industrial:4.4,warehouse:4.4,commercial:3.5,retail:3.6,office:3.5}[kind]??3.1;
  const minTag=osmMetres(tags.min_height);
  const minLevel=/^\d+(?:\.\d+)?$/.test(tags['building:min_level'])?Number(tags['building:min_level']):0;
  const plausibleBase=minTag!==null&&minTag<=350?minTag:Math.min(minLevel*floorHeight,340);
  const roof=osmMetres(tags['roof:height']);
  const classified={garage:3,shed:3,hut:3,house:6,residential:8,apartments:12,commercial:10,retail:6,industrial:8,warehouse:8,school:8}[kind];
  const inferred=(classified??7)+(area>650&&!['industrial','retail','shed','warehouse'].includes(kind)?3:0);
  const tagged=h>0 && h<=350 && h>plausibleBase;
  const height=tagged?h:Math.min(350,plausibleBase+(floorCount>0?floorCount*floorHeight+(roof>0&&roof<=25?roof:0):inferred));
  const minHeight=Math.min(plausibleBase,Math.max(0,height-.5));
  const roofShape=String(tags['roof:shape']??'').toLowerCase()||null;
  return {height,minHeight,roofShape,roofHeight:roof>0&&roof<=25?Math.min(roof,(height-minHeight)*.65):0,
    heightConfidence:tagged?'Sourced':floorCount>0?'Derived':'Estimated',
    basis:tagged?'OSM height tag':floorCount>0?'Estimated from tagged floors':'Estimated from footprint and type'};
}

const widths={motorway:14,trunk:12,primary:10,secondary:8,tertiary:6.5,residential:5,
  unclassified:4.7,service:3.4,living_street:3.8,pedestrian:3.4,footway:1.6,path:1.4,steps:1.6,cycleway:2.2,track:3};
const is=(tags,key)=>Boolean(tags[key])&&!['no','false','0'].includes(tags[key]);
export function corridor(tags, rail=false) {
  const t=tags.highway??'';
  const rank=/^(motorway|trunk|primary)(_|$)/.test(t)?2:/^(secondary|tertiary)(_|$)/.test(t)?1:0;
  const bridge=is(tags,'bridge'), tunnel=is(tags,'tunnel'), covered=is(tags,'covered');
  const level=/^-?[1-5]$/.test(tags.layer)?Number(tags.layer):0;
  const grade=tunnel?'Tunnel':bridge?'Bridge':level<0?'Lower layer':level>0?'Upper layer':covered?'Covered':'Surface';
  const levelUsed=tunnel?Math.min(-1,level):bridge?Math.max(1,level):level;
  // OSM layer expresses relative ordering, not a count of storeys. Provide a
  // nominal deck clearance and smaller separation for further ordering tiers.
  const displacement=levelUsed===0?0:Math.sign(levelUsed)*(4.5+1.7*(Math.abs(levelUsed)-1));
  const y=(rail?.84:.40+rank*.10)+displacement;
  const fromWidth=osmMetres(tags.width);
  const lanes=/^\d+$/.test(tags.lanes)?Number(tags.lanes):0;
  const isLink=t.endsWith('_link');
  const metro=tags.railway==='subway'||tags.railway==='light_rail'||tags.construction==='subway'||tags.proposed==='subway'||tags.subway==='yes';
  const useWidth=fromWidth>=.7&&fromWidth<=45;
  const useLanes=!useWidth&&!rail&&lanes>=1&&lanes<=12;
  const width=useWidth?fromWidth:useLanes?lanes*(rank===2?3.45:rank===1?3.1:2.9)+.5:
    rail?(metro?4.6:3.2):isLink?4.6:widths[t]??4.3;
  return {width,widthBasis:useWidth?'OSM width tag':useLanes?'Estimated from tagged lanes':'Estimated by class',
    y, rank,grade,gradeBasis:levelUsed?'Estimated vertical offset from OSM bridge, tunnel or layer tags':'Flat rendering datum; not surveyed',metro};
}

export function cleanLine(points, closed=false) {
  const out=[];
  for (const p of points) {
    if(!p.every(Number.isFinite))continue;
    if(!out.length||Math.hypot(p[0]-out.at(-1)[0],p[1]-out.at(-1)[1])>=.10)out.push(p);
  }
  if(closed&&out.length>1&&Math.hypot(out[0][0]-out.at(-1)[0],out[0][1]-out.at(-1)[1])<.10)out.pop();
  return out;
}

// Continuous metric strip: adjacent segments reuse the same offset corner, with
// a half-width and segment-length cap that prevents acute turns spiking outward.
export function corridorStrip(points, width, closed=false) {
  const line=cleanLine(points,closed);
  const n=line.length;
  if(n<2)return [];
  closed=closed&&n>2;
  const count=closed?n:n-1, segs=[], corners=[];
  const w=width/2;
  for(let i=0;i<count;i++){
    const [x,z]=line[i],[X,Z]=line[(i+1)%n];
    const d=Math.hypot(X-x,Z-z);
    segs.push([(Z-z)/d,(x-X)/d,d]);
  }
  for(let i=0;i<n;i++){
    const a=segs[i-1]??(closed?segs.at(-1):segs[0]), b=segs[i]??segs.at(-1);
    const scale=(x,z)=>({left:[line[i][0]-x,line[i][1]-z],right:[line[i][0]+x,line[i][1]+z]});
    const dot=a[0]*b[0]+a[1]*b[1];
    const norm=Math.hypot(a[0]+b[0],a[1]+b[1]);
    if(dot<-.95||norm<.001){
      corners.push({incoming:scale(a[0]*w,a[1]*w),outgoing:scale(b[0]*w,b[1]*w)});
      continue;
    }
    const miter=Math.min(2*w, Math.max(w,Math.min(a[2],b[2])*.8),w*2/norm);
    const mid=scale((a[0]+b[0])*miter/norm,(a[1]+b[1])*miter/norm);
    corners.push({incoming:mid,outgoing:mid});
  }
  let start=0;
  return segs.map(([, ,length],i)=>{
    const l=corners[i].outgoing, r=corners[(i+1)%n].incoming, d0=start;
    start+=length;
    return {l0:l.left,r0:l.right,l1:r.left,r1:r.right,d0,d1:start};
  });
}

function mid(a,b,t=.5){return [a[0]*(1-t)+b[0]*t,a[1]*(1-t)+b[1]*t];}
function length(a,b){return Math.hypot(b[0]-a[0],b[1]-a[1]);}

// Only reconstruct safely identifiable roof families; unsupported concave/holed,
// oriented or curved shapes retain their full source footprint and stay flat.
export function simpleRoof(points, holes, {roofShape,roofHeight,height}, orientation={}) {
  if(holes.length||orientation['roof:direction']||orientation['roof:orientation']||!['pyramidal','gabled','hipped'].includes(roofShape))return null;
  const n=points.length;
  const minSpan=Math.min(...points.map((p,i)=>length(p,points[(i+1)%n])));
  const renderedHeight=roofHeight||Math.min(minSpan*.19,(height-(orientation.minHeight??0))*.23,2.5);
  if(renderedHeight<.35)return null;
  const roofHeightBasis=roofHeight?'OSM roof:height tag':'Estimated from footprint span';
  const y=height-renderedHeight;
  const at=(p,h=y)=>[p[0],h,p[1]];
  if(roofShape==='pyramidal'&&n>=3&&n<=8) {
    const sign=(a,b,c)=>Math.sign((b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]));
    const turns=points.map((p,i)=>sign(p,points[(i+1)%n],points[(i+2)%n]));
    if(turns.some(s=>s===0||s!==turns[0]))return null;
    const center=points.reduce((p,q)=>[p[0]+q[0]/n,p[1]+q[1]/n],[0,0]);
    const peak=at(center,height);
    return {eaves:y,roofHeightBasis,faces:points.map((p,i)=>[at(p),at(points[(i+1)%n]),peak]),
      lines:points.map(p=>[at(p),peak]),gables:[]};
  }
  if(!['gabled','hipped'].includes(roofShape)||n!==4)return null;
  let [a,b,c,d]=points;
  if(length(a,b)<length(b,c))[a,b,c,d]=[b,c,d,a];
  const l=length(a,b), w=length(b,c);
  if(w<1||l<1||polygonArea([a,b,c,d])/(l*w)<.94||Math.abs(length(c,d)-l)/l>.09||Math.abs(length(d,a)-w)/w>.09)return null;
  const left=mid(d,a), right=mid(b,c);
  const inset=roofShape==='hipped'?Math.min(.48,w/l*.5):0;
  const p=at(mid(left,right,inset),height),q=at(mid(right,left,inset),height);
  const [A,B,C,D]=[a,b,c,d].map(p=>at(p));
  const sides=[[A,B,q],[A,q,p],[C,D,p],[C,p,q]], ends=[[D,A,p],[B,C,q]];
  return {eaves:y,roofHeightBasis,faces:roofShape==='hipped'?[...sides,...ends]:sides,
    gables:roofShape==='gabled'?ends:[],
    lines:roofShape==='hipped'?[[p,q],[A,p],[D,p],[B,q],[C,q]]:[[p,q],[A,p],[D,p],[B,q],[C,q]]};
}
