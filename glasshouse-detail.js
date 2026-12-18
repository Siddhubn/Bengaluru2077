import * as T from './three.module.js';
import {project} from './geo.js';

export const GLASSHOUSE={id:31226326,node:347241683,name:'Lalbagh Glass House',kannada:'ಲಾಲ್ ಬಾಗ್ ಗಾಜಿನ ಮನೆ',
  lat:12.9498,lon:77.586561,bearing:-.24,source:'https://www.openstreetmap.org/way/31226326',
  point:'https://www.openstreetmap.org/node/347241683',architecture:'https://karnatakatourism.org/en/attractions/lalbagh-botanical-garden/',
  label:'Architectural approximation · iron-and-glass structure located using OpenStreetMap'};

export function addGlassHouse(scene) {
  const [x,z]=project(GLASSHOUSE),a=GLASSHOUSE.bearing,group=new T.Group();
  group.name=GLASSHOUSE.name+' · approximate exterior';
  group.position.set(x,.22,z);group.rotation.y=a;
  let beams=[],panes=[],accents=[];
  const seg=(dst,a,b)=>dst.push(...a,...b);
  const quad=(dst,a,b,c,d)=>dst.push(...a,...b,...c,...a,...c,...d);

  function hall({axis='x',begin,end,center,width,wall=4.7,rise=2.5,openEnds=false}){
    const bays=Math.max(1,Math.round((end-begin)/3.05));
    const at=(u,y,v)=>axis==='x'?[u,y,center+v]:[center-v,y,u];
    const e=width/2;
    const frame=u=>[
      at(u,0,-e),at(u,wall,-e),at(u,wall+rise,0),at(u,wall,e),at(u,0,e)
    ];
    for(let i=0;i<=bays;i++){
      const u=begin+(end-begin)*i/bays,pts=frame(u);
      for(let j=1;j<pts.length;j++)seg(beams,pts[j-1],pts[j]);
      // Faint tie rods and a web truss above the visitors' sight line.
      seg(beams,pts[1],pts[3]);
      seg(beams,at(u,wall+.23,-e*.49),pts[2]);seg(beams,at(u,wall+.23,e*.49),pts[2]);
      if(i===0)continue;
      const last=frame(begin+(end-begin)*(i-1)/bays);
      for(let j=0;j<pts.length;j++)seg(beams,last[j],pts[j]);
      for(let j=1;j<pts.length;j++)quad(panes,last[j-1],last[j],pts[j],pts[j-1]);
      for(const q of [-1,1]){
        for(const y of [2.15,3.6])seg(beams,at(u,y,q*e),at(begin+(end-begin)*(i-1)/bays,y,q*e));
        const mid=begin+(end-begin)*(i-.5)/bays;
        seg(beams,at(mid,0,q*e),at(mid,wall,q*e));
        seg(beams,at(mid,wall,q*e),at(mid,wall+rise,0));
      }
      if(i%3===0)seg(accents,at(u,2.15,e),at(begin+(end-begin)*(i-1)/bays,2.15,e));
    }
    if(!openEnds)for(const u of [begin,end]){
      const endPts=frame(u);
      quad(panes,endPts[0],endPts[1],endPts[3],endPts[4]);panes.push(...endPts[1],...endPts[2],...endPts[3]);
      for(let k=-3;k<=3;k++){const v=k/4*e;seg(beams,at(u,0,v),at(u,wall+rise*(1-Math.abs(v/e)),v));}
    }
  }
  hall({begin:-26.7,end:-8.1,center:-3.8,width:16.1});
  hall({begin:8.0,end:53.9,center:-5.5,width:13.7});
  hall({axis:'z',begin:3.8,end:26.5,center:1.3,width:15.7});
  hall({axis:'z',begin:-34.8,end:-10.8,center:-3.5,width:16.7});
  hall({begin:-8.1,end:8.1,center:-3.0,width:18.8,wall:6.2,rise:3.65,openEnds:true});

  const geometry=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(panes,3));
  const glass=new T.Mesh(geometry,new T.MeshBasicMaterial({color:0x54716e,transparent:true,opacity:.19,depthWrite:false,side:T.DoubleSide,toneMapped:false}));
  glass.userData.landmark=GLASSHOUSE;
  group.add(glass);
  for(const [p,color,opacity] of [[beams,0xaab6ba,.82],[accents,0xfbaf69,.72]]){
    const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(p,3));
    const mesh=new T.LineSegments(g,new T.LineBasicMaterial({color,transparent:true,opacity,depthWrite:false,toneMapped:false}));
    mesh.renderOrder=6;group.add(mesh);
  }
  // Exact plan shell, used only as a paving/skirt plane beneath the interpreted glass structure.
  const points=ROOF.map(ll=>{
    const [px,pz]=project(ll),dx=px-x,dz=pz-z;
    return new T.Vector2(dx*Math.cos(a)-dz*Math.sin(a),-(dx*Math.sin(a)+dz*Math.cos(a)));
  });
  const foundation=new T.Mesh(new T.ShapeGeometry(new T.Shape(points)).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({color:0x27312d,side:T.DoubleSide,toneMapped:false}));
  group.add(foundation);scene?.add(group);
  return {group,anchor:[x,z],feature:GLASSHOUSE,
    update({enabled=true,reveal=1,cameraDistance=0}={}){group.visible=enabled&&reveal>.07&&cameraDistance<3200;group.scale.y=Math.max(.01,Math.min(1,reveal));},
    dispose(){group.parent?.remove(group);group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});}
  };
}

// Source roof polygon © OpenStreetMap contributors (ODbL).
const ROOF=[{"lat":12.94996,"lon":77.586374},{"lat":12.949967,"lon":77.586347},{"lat":12.949815,"lon":77.586306},{"lat":12.94981,"lon":77.586328},{"lat":12.9498,"lon":77.586367},{"lat":12.949769,"lon":77.586489},{"lat":12.949577,"lon":77.586437},{"lat":12.949538,"lon":77.586589},{"lat":12.949696,"lon":77.586631},{"lat":12.949666,"lon":77.586751},{"lat":12.949747,"lon":77.586772},{"lat":12.949682,"lon":77.587026},{"lat":12.949675,"lon":77.587053},{"lat":12.949792,"lon":77.587084},{"lat":12.94987,"lon":77.586777},{"lat":12.949888,"lon":77.586782},{"lat":12.949924,"lon":77.58664},{"lat":12.950099,"lon":77.586687},{"lat":12.950138,"lon":77.586532},{"lat":12.949934,"lon":77.586477}];
