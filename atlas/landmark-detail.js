import * as T from './three.module.js';
import {project} from './geo.js';

// Original interpretive model. The source footprint and open courtyards are not redrawn.
export const VIDHANA = {
  osmId:5284317, name:'Vidhana Soudha', kannada:'ವಿಧಾನ ಸೌಧ',
  lat:12.97971161, lon:77.59070442, bearing:.813,
  label:'Architectural approximation · procedural model on an OpenStreetMap footprint',
  source:'https://www.openstreetmap.org/relation/5284317',
  architecture:'https://kla.kar.nic.in/council/vds.htm'
};

const vert=`
  varying vec3 vLocal;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vDepth;
  void main(){
    vLocal=position;
    vWorld=(modelMatrix*vec4(position,1.)).xyz;
    vNormal=normalize(mat3(modelMatrix)*normal);
    vec4 view=modelViewMatrix*vec4(position,1.);
    vDepth=-view.z;
    gl_Position=projectionMatrix*view;
  }`;
const faces=`
  uniform vec3 uTint;
  uniform vec3 uFogColor;
  uniform float uTime;
  uniform float uScan;
  uniform float uClean;
  varying vec3 vLocal;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vDepth;
  void main(){
    vec3 n=normalize(vNormal);
    float light=.55+.36*max(0.,dot(n,normalize(vec3(.64,.8,.40))));
    float grooves=(1.-smoothstep(.11,.22,abs(fract(vLocal.y/.69)-.5)))*.09;
    vec3 c=uTint*(light+grooves);
    float scan=exp(-abs(vLocal.x-(-125.+mod(uTime*39.,260.)))*.16)*uScan;
    if(uClean>.5)c=uTint*(.65+.35*light)*2.1;
    c+=scan*vec3(.39,.115,.019);
    c=mix(c,uFogColor,smoothstep(1650.,4800.,vDepth)*.85);
    gl_FragColor=vec4(c,1.);
  }`;
const wires=`
  uniform vec3 uTint;
  uniform vec3 uFogColor;
  uniform float uTime;
  uniform float uScan;
  uniform float uClean;
  varying vec3 vLocal;
  varying float vDepth;
  void main(){
    float scan=exp(-abs(vLocal.x-(-125.+mod(uTime*39.,260.)))*.15)*uScan;
    float range=1.-smoothstep(650.,2400.,vDepth);
    vec3 c=uTint*(.48+.52*range);
    c=mix(c,vec3(1.,.43,.19),scan*.75);
    c=mix(c,uFogColor,smoothstep(1650.,4000.,vDepth)*.93);
    gl_FragColor=vec4(c,range*(1.-uClean*.72));
  }`;

function capture() {
  const layers={stone:[],trim:[],recess:[],beacon:[]};
  const visibleLines=[], detailLines=[];
  function stash(geo,mat,edge=0){
    const g=geo.index?geo.toNonIndexed():geo;
    const p=g.attributes.position.array,n=g.attributes.normal.array;
    layers[mat].push({p,n});
    if(edge){
      const out=edge===2?detailLines:visibleLines;
      const lines=new T.EdgesGeometry(geo,edge===1?27:37);
      for(const x of lines.attributes.position.array)out.push(x);
      lines.dispose();
    }
    // Typed arrays remain valid after disposal.
    if(g!==geo)g.dispose();
    geo.dispose();
  }
  return {layers,visibleLines,detailLines,stash};
}

function ringOutline(lines,x,z,r,y,segments=28){
  for(let i=0;i<segments;i++){
    const a=i*Math.PI*2/segments,b=(i+1)*Math.PI*2/segments;
    lines.push(x+r*Math.cos(a),y,z+r*Math.sin(a),x+r*Math.cos(b),y,z+r*Math.sin(b));
  }
}

function shellOf(feature,centerX,centerZ,yaw,stash){
  const local=({lat,lon})=>{
    const [x,z]=project({lat,lon});
    const qq=x-centerX,rr=z-centerZ;
    return new T.Vector2(qq*Math.cos(yaw)-rr*Math.sin(yaw),-(qq*Math.sin(yaw)+rr*Math.cos(yaw)));
  };
  const make=p=>p.slice(0,-1).map(local);
  const contour=make(feature.geometry);
  if(contour.length<3)return;
  // The entrance projection in the ground outline includes the projecting portal/
  // paving. Set the high wall back so that modelled steps and colonnade are exposed.
  const envelope=contour.map(p=>new T.Vector2(p.x,Math.abs(p.x)<30?Math.max(p.y,-47):p.y))
    .filter((p,i,ps)=>i===0||!p.equals(ps[i-1]));
  const shape=new T.Shape(envelope);
  for(const ring of feature.holes??[])if(ring.length>4)shape.holes.push(new T.Path(make(ring)));
  const g=new T.ExtrudeGeometry(shape,{depth:21.5,bevelEnabled:false,curveSegments:4}).rotateX(-Math.PI/2);
  stash(g,'stone',1);
  return contour.map(p=>[p.x,-p.y]);
}

function merge(rows){
  const p=new Float32Array(rows.reduce((sum,row)=>sum+row.p.length,0));
  const n=new Float32Array(p.length);
  let offset=0;
  for(const row of rows){p.set(row.p,offset);n.set(row.n,offset);offset+=row.p.length;}
  return new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(p,3)).setAttribute('normal',new T.BufferAttribute(n,3));
}

function mkMat(tint,uniforms,fragment){
  return new T.ShaderMaterial({uniforms:{...uniforms,uTint:{value:new T.Color(tint).convertLinearToSRGB()}},
    vertexShader:vert,fragmentShader:fragment,side:T.DoubleSide,
    transparent:fragment===wires,depthWrite:fragment!==wires,
    polygonOffset:fragment===faces,polygonOffsetFactor:1,polygonOffsetUnits:1});
}

/** Create once after scene startup. To avoid z-fighting, suppress the base extrusion for relation 5284317.
 *  feature defaults to the committed City Atlas OSM extract. No live data call is made.
 */
export function addVidhanaSoudha(scene,feature=FALLBACK,options={}){
  if(!feature?.geometry?.length)feature=FALLBACK;
  const [x,z]=project(VIDHANA), yaw=VIDHANA.bearing;
  const group=new T.Group();group.name='Vidhana Soudha · original architectural approximation';
  group.position.set(x,options.ground??.1,z);group.rotation.y=yaw;
  const {layers,visibleLines,detailLines,stash}=capture();

  function box(mat,a,b,c,X,Y,Z,e=0){
    stash(new T.BoxGeometry(a,b,c).translate(X,Y,Z),mat,e);
  }
  function cylinder(mat,top,bottom,h,X,Y,Z,segments=14){
    stash(new T.CylinderGeometry(top,bottom,h,segments,1,false).translate(X,Y,Z),mat);
  }
  function line(points,detail=true){
    const out=detail?detailLines:visibleLines;
    for(let i=1;i<points.length;i++)out.push(...points[i-1],...points[i]);
  }
  function arched(X,Y,Z,w,h,mat='recess'){
    const r=w/2, foot=Y-h*.5, join=foot+h-r;
    const face=new T.Shape().moveTo(X-r,foot).lineTo(X+r,foot).lineTo(X+r,join);
    face.absarc(X,join,r,0,Math.PI,false).lineTo(X-r,foot);
    const g=new T.ShapeGeometry(face,9).translate(0,0,Z);
    stash(g,mat);
    line([[X-r,foot,Z+.03],[X-r,join,Z+.03],...Array.from({length:10},(_,i)=>{
      const a=Math.PI*(1-i/9);
      return [X+Math.cos(a)*r,join+Math.sin(a)*r,Z+.03];
    }),[X+r,foot,Z+.03]]);
  }
  function dome(X,Z,base,r,h,central=false){
    const profile=[[.94,0],[1,.07],[.99,.19],[.96,.30],[.92,.42],[.82,.53],[.70,.63],[.55,.73],[.34,.82],[.20,.88],[.12,.95],[0,1]];
    cylinder('trim',r*1.02,r*1.02,.58,X,base-.29,Z,32);
    cylinder('stone',r*.92,r*.92,2.4,X,base-1.78,Z,30);
    stash(new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x*r,y*h)),40).translate(X,base,Z),'stone');
    for(const [rr,yy] of profile.filter((_,i)=>[0,1,3,5,7,9].includes(i)))ringOutline(detailLines,X,Z,rr*r+.09,base+yy*h,40);
    for(let i=0;i<(central?16:8);i++){
      const a=i*Math.PI*2/(central?16:8);
      line(profile.map(([rr,yy])=>[X+Math.cos(a)*(rr*r+.10),base+yy*h,Z+Math.sin(a)*(rr*r+.10)]));
    }
    cylinder('trim',r*.045,r*.13,h*.16,X,base+h*1.04,Z,10);
    // Careful not to pass a do-it-yourself mesh off as an exact reproduction of the emblem.
    if(central){
      cylinder('trim',.62,.85,1.35,X,base+h*1.12,Z,12);
      cylinder('beacon',.44,.44,.35,X,base+h*1.18,Z,12);
    }
  }

  const hull=shellOf(feature,x,z,yaw,stash);
  const facadeAt=X=>{
    let far=-Infinity;
    for(let i=0;i<hull.length;i++){
      const p=hull[i],q=hull[(i+1)%hull.length];
      if((p[0]<=X&&q[0]>X)||(q[0]<=X&&p[0]>X)) {
        far=Math.max(far,p[1]+(q[1]-p[1])*(X-p[0])/(q[0]-p[0]));
      }
    }
    return Number.isFinite(far)?far:44;
  };

  // Trim and arched recesses follow the mapped wing wall rather than a made-up rectangle.
  for(const sign of [-1,1]){
    for(let j=0;j<9;j++){
      const X=sign*(37+j*5.6),Z=facadeAt(X)+.24;
      for(const Y of [5.1,11.5,17.7]){
        arched(X,Y,Z,2.45,3.65);
        box('trim',3.3,.28,.77,X,Y-1.88,Z-.02,2);
        box('trim',.18,2.08,.11,X,Y-.35,Z+.04);
      }
      box('trim',.70,20.7,.56,X+sign*2.67,10.7,facadeAt(X+sign*2.67)+.14,2);
    }
    for(const Y of [1.0,8.1,14.15,20.75,22.14]){
      for(let j=0;j<11;j++){
        const X=sign*(30.8+j*5.4),Z=facadeAt(X)+.24;
        box('trim',5.47,Y>20?.52:.24,.82,X,Y,Z,2);
      }
    }
    for(const [Z,X] of [[41,88],[-52,94]]){
      box('stone',14,5.2,15,sign*X,24.06,Z,1);
      box('trim',15.6,.6,16.2,sign*X,26.8,Z,1);
      dome(sign*X,Z,29.25,5.9,6.35);
    }
    dome(sign*49,25,24.4,3.7,4.6);
  }

  // The Legislature reports 45 steps, twelve 40-ft entrance columns and a 60-ft central dome.
  const porchWidth=62.18, stairs=45, stairRise=.145, stairTread=.456;
  const wall=47, columnZ=55.7;
  for(let i=0;i<stairs;i++){
    const top=(i+1)*stairRise, front=81.6-i*stairTread, back=58.7;
    box('stone',porchWidth,stairRise+.01,front-back,0,top-stairRise/2,(front+back)/2);
    if(i%3===0)line([[-porchWidth/2,top+.015,front+.01],[porchWidth/2,top+.015,front+.01]]);
  }
  box('trim',63.0,.68,10.5,0,stairs*stairRise-.34,54.1,1);
  const columnHeight=12.192, floor=stairs*stairRise;
  for(let i=0;i<12;i++){
    const X=(i-5.5)*5.15,Z=columnZ;
    box('trim',2.02,.50,2.02,X,floor+.24,Z,2);
    cylinder('trim',.825,.98,.48,X,floor+.72,Z);
    cylinder('stone',.67,.82,columnHeight-1.4,X,floor+1+(columnHeight-1.4)/2,Z,16);
    cylinder('trim',.98,.71,.62,X,floor+columnHeight-.50,Z);
    box('trim',1.74,.45,1.74,X,floor+columnHeight-.05,Z,2);
    for(const k of [-1,1])line([[X+k*.72,floor+1.1,Z+.3],[X+k*.62,floor+columnHeight-.8,Z+.3]]);
    if(i>0){
      arched(X-2.55,12.6,wall+.9,3.4,6.7);
      if(i%3===0)box('beacon',1.0,.10,.12,X-2.55,8.99,wall+1.05);
    }
  }

  for(const [a,b,c,Y] of [[61.5,1.0,13.5,19.35],[63.25,1.05,14.5,20.35],[65,.65,15.6,21.13],
    [52,2,14.8,22.38],[50,.72,15.8,23.77],[41,2.2,24.5,24.85],[34,.85,23.2,26.59]]){
    box('trim',a,b,c,0,Y,51.5,1);
  }
  // The central roof is a recognisable layered octagonal drum, not a generic cap or skyscraper.
  cylinder('stone',11.5,12.2,3.35,0,28.69,33.8,8);
  cylinder('trim',11.6,11.65,.65,0,30.55,33.8,8);
  for(let i=0;i<8;i++){
    const t=i*Math.PI/4;const a=Math.cos(t)*10.1,b=Math.sin(t)*10.1+33.8;
    cylinder('trim',.34,.44,3.2,a,32.2,b,10);
  }
  dome(0,33.8,34.25,18.288/2,12.2,true);

  // Self-contained hero material fits a shadow-heavy scan palette without demanding scene lights.
  const uniforms={uTime:{value:0},uScan:{value:.5},uClean:{value:0},uFogColor:{value:new T.Color(0x040405).convertLinearToSRGB()}};
  for(const [mat,color] of Object.entries({stone:0x25282f, trim:0x525961, recess:0x090b10, beacon:0xffa76f})){
    const g=merge(layers[mat]);const m=mkMat(color,uniforms,faces);
    const mesh=new T.Mesh(g,m);mesh.userData={source:VIDHANA.source,osmId:VIDHANA.osmId,landmark:VIDHANA};
    group.add(mesh);
  }
  const lineMeshes=[];
  for(const [array,color] of [[visibleLines,0x7b8792],[detailLines,0x9ca4ae]]){
    const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(array,3));
    // Wire vertex material shares the face interface; provide a harmless normal attribute.
    g.setAttribute('normal',new T.BufferAttribute(new Float32Array(array.length),3));
    const mesh=new T.LineSegments(g,mkMat(color,uniforms,wires));mesh.renderOrder=4;
    lineMeshes.push(mesh);group.add(mesh);
  }
  scene?.add(group);
  return {group,anchor:[x,z],feature:VIDHANA,
    update({time=0,enabled=true,reveal=1,scan=.50,clean=false,cameraDistance=0}={}){
      group.visible=Boolean(enabled && reveal>.07);
      group.scale.y=Math.max(.02,Math.min(1,reveal));
      uniforms.uTime.value=time;uniforms.uScan.value=scan;uniforms.uClean.value=clean?1:0;
      lineMeshes[1].visible=cameraDistance<990;
    },
    dispose(){group.parent?.remove(group);group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});}
  };
}

// Frozen coordinates from City Atlas central OSM extract. Map data © OpenStreetMap contributors (ODbL).
const FALLBACK={"geometry":[{"lat":12.978858,"lon":77.590423},{"lat":12.978838,"lon":77.590442},{"lat":12.978787,"lon":77.590442},{"lat":12.97875,"lon":77.590404},{"lat":12.978751,"lon":77.590351},{"lat":12.978767,"lon":77.590334},{"lat":12.978737,"lon":77.590307},{"lat":12.978963,"lon":77.590064},{"lat":12.978941,"lon":77.590043},{"lat":12.979083,"lon":77.58989},{"lat":12.979104,"lon":77.589911},{"lat":12.979348,"lon":77.589647},{"lat":12.979375,"lon":77.589673},{"lat":12.979394,"lon":77.589654},{"lat":12.979446,"lon":77.589655},{"lat":12.979482,"lon":77.589693},{"lat":12.979481,"lon":77.589746},{"lat":12.979466,"lon":77.589761},{"lat":12.9799,"lon":77.590184},{"lat":12.979925,"lon":77.590208},{"lat":12.979953,"lon":77.590177},{"lat":12.979991,"lon":77.590214},{"lat":12.980022,"lon":77.590181},{"lat":12.980158,"lon":77.590313},{"lat":12.980125,"lon":77.590349},{"lat":12.980157,"lon":77.59038},{"lat":12.980134,"lon":77.590406},{"lat":12.980163,"lon":77.590435},{"lat":12.980609,"lon":77.590868},{"lat":12.98062,"lon":77.590857},{"lat":12.980671,"lon":77.590858},{"lat":12.980708,"lon":77.590896},{"lat":12.980707,"lon":77.590949},{"lat":12.980699,"lon":77.590956},{"lat":12.980712,"lon":77.590969},{"lat":12.980512,"lon":77.591186},{"lat":12.980437,"lon":77.591267},{"lat":12.980512,"lon":77.59134},{"lat":12.980426,"lon":77.591433},{"lat":12.980351,"lon":77.59136},{"lat":12.980283,"lon":77.591434},{"lat":12.980103,"lon":77.591629},{"lat":12.98008,"lon":77.591607},{"lat":12.980068,"lon":77.591619},{"lat":12.980016,"lon":77.591619},{"lat":12.97998,"lon":77.591581},{"lat":12.979981,"lon":77.591528},{"lat":12.97999,"lon":77.591519},{"lat":12.979558,"lon":77.591098},{"lat":12.979538,"lon":77.59108},{"lat":12.979538,"lon":77.591103},{"lat":12.979515,"lon":77.591126},{"lat":12.979484,"lon":77.591126},{"lat":12.979462,"lon":77.591102},{"lat":12.979462,"lon":77.591093},{"lat":12.979458,"lon":77.591099},{"lat":12.979409,"lon":77.591149},{"lat":12.979391,"lon":77.591169},{"lat":12.979384,"lon":77.591176},{"lat":12.979367,"lon":77.591192},{"lat":12.97936,"lon":77.591199},{"lat":12.979354,"lon":77.591193},{"lat":12.979205,"lon":77.591044},{"lat":12.979199,"lon":77.591037},{"lat":12.979205,"lon":77.591031},{"lat":12.979206,"lon":77.591029},{"lat":12.979219,"lon":77.591015},{"lat":12.979229,"lon":77.591005},{"lat":12.97924,"lon":77.590993},{"lat":12.979247,"lon":77.590986},{"lat":12.979295,"lon":77.590936},{"lat":12.979285,"lon":77.590933},{"lat":12.979263,"lon":77.59091},{"lat":12.979263,"lon":77.590878},{"lat":12.979286,"lon":77.590855},{"lat":12.979303,"lon":77.590855},{"lat":12.978858,"lon":77.590423}],"holes":[[{"lat":12.979221,"lon":77.589928},{"lat":12.979329,"lon":77.590034},{"lat":12.979114,"lon":77.590266},{"lat":12.979006,"lon":77.590161},{"lat":12.97889,"lon":77.590286},{"lat":12.979375,"lon":77.59076},{"lat":12.979414,"lon":77.590721},{"lat":12.979667,"lon":77.590443},{"lat":12.979824,"lon":77.590277},{"lat":12.979338,"lon":77.589802},{"lat":12.979221,"lon":77.589928}],[{"lat":12.980434,"lon":77.591089},{"lat":12.98054,"lon":77.590976},{"lat":12.980075,"lon":77.590519},{"lat":12.979918,"lon":77.590684},{"lat":12.979665,"lon":77.590962},{"lat":12.979625,"lon":77.591001},{"lat":12.980091,"lon":77.59146},{"lat":12.980196,"lon":77.591347},{"lat":12.980143,"lon":77.591296},{"lat":12.980383,"lon":77.591038},{"lat":12.980434,"lon":77.591089}]]};
