import {parsecJayanagarFacade,parsecJayanagarId,parsecJayanagarWall} from './parsec-jayanagar-facade';
import {narayanaNethralayaFacade,narayanaNethralayaId,narayanaNethralayaRenderHeight,narayanaNethralayaWall} from './narayana-nethralaya-facade';
import {royalMeenakshiWestFacade,royalMeenakshiWestWall} from './royal-meenakshi-west-facade';
import {royalMeenakshiFacade,royalMeenakshiId,royalMeenakshiRenderHeight,royalMeenakshiWall} from './royal-meenakshi-facade';
import {gopalanArcadeEastFacade,gopalanArcadeEastWall} from './gopalan-arcade-east-facade';
import {gopalanArcadeFacade,gopalanArcadeId,gopalanArcadeRenderHeight,gopalanArcadeWall} from './gopalan-arcade-facade';
import {shantinagarBmtcEastFacade} from './shantinagar-bmtc-hq-east-facade';
import {shantinagarBmtcHqId} from './shantinagar-bmtc-hq-source';
import {shantinagarBmtcHqFacade,shantinagarBmtcHqWall} from './shantinagar-bmtc-hq-facade';
import {shantinagarTtmcId} from './shantinagar-ttmc-source';
import {shantinagarTtmcFacade,shantinagarTtmcWall} from './shantinagar-ttmc-facade';
import {fatimaBlockFacade,fatimaBlockId,fatimaBlockRenderHeight,fatimaBlockWall} from './fatima-block-facade';
import {visvesvarayaTowerFacade,visvesvarayaTowerId} from './visvesvaraya-tower-facade';
import {prestigeMinskFacade,prestigeMinskMatches,prestigeMinskPodium} from './prestige-minsk-facade';
import {cubbonWoodlandTrees,cubbonWoodlandTile,cubbonTreeParts} from './cubbon-woodland';
import {childrensLibraryMatches,childrensLibraryGeometry} from './childrens-library';
import {stMarksCathedralPlan,cathedralShellMatches,cathedralPartMatches,cathedralGeometry} from './st-marks-cathedral';
import {umiyaLandmarkFacade,umiyaLandmarkId} from './umiya-landmark-facade';
import {flagPark,nationalFlagParkTile} from './national-flag-park';
import {marksquareNorthFacade,marksquareNorthId} from './marksquare-north-facade';
import {marksquareSouthFacade,marksquareSouthId} from './marksquare-facade';
import {garudaMallFacade,garudaMallId} from './garuda-mall-facade';
import {stPatrickChurchFacade,stPatrickChurchId,stPatrickChurchWall} from './st-patrick-church-facade';
import {evaMallRenderHeight,evaMallFacade,evaMallFrontWall,evaMallId} from './eva-mall-facade';
import {mayoHallFacade,mayoHallId,mayoHallWall} from './mayo-hall-facade';
import {ashokNagarGateTile,stPatrickGate} from './ashok-nagar-scenery';
import type {RideBenchmark} from './ride-benchmark';
import {golfClubTiles,golfClubShell,golfClubScenery,addGolfClubSigns} from './golf-club-scenery';
import {windsorShell,windsorTrees,windsorScenery,windsorDetailTile,addWindsorBridgeSigns} from './windsor-scenery';
import {guttahalliTile,guttahalliTiles} from './guttahalli-scenery';
import {palaceGroundTile,palaceGroundTiles,palaceShell} from './palace-grounds-scenery';
import {kodigehalliTile,kodigehalliTiles} from './kodigehalli-scenery';
import {sahakaranagarTile,sahakaranagarTiles,sahaShell} from './sahakaranagar-scenery';
import {hebbalCanopy,hebbalFrontages,hebbalIslands,hebbalLakeSource,hebbalShellMaterial,hebbalWaterMaterial} from './hebbal-scenery';
import {addCivicExteriorSigns,civicExteriorTile,civicRoofReplaced,civicShellMaterial} from './civic-exteriors';
import {drawKrPuramLandmark,krPuramCableSpan,preserveKrPuramRailClearance,silkBoardCrosshead,silkBoardRoad,silkBoardDisplayHeight,silkBoardHighRamp} from './flyover-landmarks';
import {bridgeSection,roadBridge,bridgeSeamNeighbors,bridgeParapetRuns} from './road-viaduct';
import {deckEdgeFrames,deckEdgePoint} from './road-deck-ribbon';
import {flyoverSupportIndex} from './flyover-collision';
import {planRoadBents,flyoverStyle,flyoverFinish,flyoverDetailStations,type RoadSolid} from './road-bents';
import {createInfrastructureMaterial} from './infrastructure-material';
import {addUnderpassVisuals,type UnderpassVisualRun} from './underpass-visuals';
import {underpassHasRoof,underpassRuns} from './underpass-runs';
import * as T from 'three';
import {OPEN_GROUND_Y,groundPlaneLayout} from './open-terrain';
import {getBengaluruClock,getRideLighting} from './bengaluru-clock';
import type {LiveWeather} from './live-weather';
import {coveredUnderpass,gradeHits} from './grade-contact';
import type { BikePose } from './physics';
import {riderDataStatus,type RideWorldStatus} from './ride-return';
import type { RideWorld, WorldPoint } from './world';
import {createRoadIndex} from './world';
import {civicRoof, closedRing, coversSurfaceStreet, facade, roadFinish} from './streetscape';
import {addStreetInfrastructure} from './infrastructure';
import {buildingRoof} from './building-volumes';
import {gpoId,gpoRenderHeights,gpoRenderRing} from './gpo-facade';
import {buildRideCanopy,type RideTree} from './ride-canopy';
import {createSceneryStream,distanceToScenery,validSceneryManifest,type SceneryTile} from './scenery-stream';
import {buildLandmarkFacade,hasLandmarkFacade,landmarkFronts,landmarkMaterial,openAssemblyPortico} from './landmark-facades';
import {libraryExteriorDimensions} from './library-facade';
import {boxDistance,tileBox,tileKey,COLLISION_BUILDING_MARGIN,COLLISION_DETAIL_MARGIN,LOCAL_ROAD_MARGIN,type CityStream,type BuildingTile,type ContextTile} from './city-stream';
import {streetDetailGeometry} from './detail-geometry';
import {speedHumpGeometry,speedHumpsInTile} from './speed-humps';
import {createSkywalkScenery} from './skywalks';
import {isHebbalMotorDeck} from './hebbal-geometry';
import hebbalLand from './hebbal-landmarks.json';
import {drawMetroViaduct,metroDeckNeighbors,metroTrack} from './metro-viaduct';
import {metroDeckHeight} from './metro-deck-profile';
import {metroStationTileGeometry,addMetroStationSigns} from './metro-station-exteriors';
import {elevatedMetroStationWays} from './metro-station-clearance';
import {createMetroTrainModel} from './metro-train-model';
import {createMetroTraffic,type MetroTrainPose} from './metro-traffic';
import {medianFurniture,metroFurniture,type StreetFurniture} from './street-furniture';
import {streetLife} from './street-life';
import {createPlayerMotorcycle} from './vehicle-models';
import {roadsterSpec} from './roadster-dynamics';
import {HEADLIGHT,headlightAim,headlightIntensity} from './headlight';
import type {TrafficQuality} from './vehicle-lod';
import type {Feature} from '../app/buildings/city-scene';
export type Point = WorldPoint;
export type Sector = RideWorld;
export function createScene(canvas:HTMLCanvasElement,world:Sector,heightAt:(x:number,z:number)=>number,city?:CityStream,benchmark?:RideBenchmark,onAccessExpired?:()=>void){
 const renderer=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'});
 const scene=new T.Scene();renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;
 const gl=renderer.getContext(), debug=gl.getExtension('WEBGL_debug_renderer_info');
 const software=!!debug&&/swiftshader|llvmpipe|software/i.test(String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)));
 const camera=new T.PerspectiveCamera(61,1,.06,1050);const fog=new T.FogExp2(0x99aba0,.0021);scene.fog=fog;
 const sun=new T.DirectionalLight(0xffe9b2,3.0);sun.position.set(-190,150,-110);scene.add(sun);
 const headlight=new T.SpotLight(0xffebd0,0,HEADLIGHT.range,HEADLIGHT.angle,HEADLIGHT.penumbra,HEADLIGHT.decay);scene.add(headlight,headlight.target);
 const tunnelFill=new T.PointLight(0xe6b971,0,20,1.45);scene.add(tunnelFill);

 const ambient=new T.HemisphereLight(0xc9e3d4,0x726657,2.15);scene.add(ambient);
 const structureFinish=createInfrastructureMaterial();
 const concreteMaterial=structureFinish.material;
 const surfaces=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.97,side:T.DoubleSide,polygonOffset:!!city,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
 surfaces.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vAsphalt;').replace('#include <begin_vertex>','#include <begin_vertex>\nvAsphalt=position.xz;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vAsphalt;').replace('#include <color_fragment>',`#include <color_fragment>
  vec2 pixel=floor(vAsphalt*22.0);
  float grain=fract(sin(dot(pixel,vec2(127.1,311.7)))*43758.5453);
  float fade=1.-smoothstep(.7,4.,length(fwidth(vAsphalt))*22.);
  float asphaltTone=sin(vAsphalt.x*1.13+sin(vAsphalt.y*.7))*sin(vAsphalt.y*.58);
  diffuseColor.rgb *= 1.0 + (grain-.5)*.14*fade + asphaltTone*.034;
  `);
 };
 const marking=new T.MeshBasicMaterial({color:0xcec7a4,side:T.DoubleSide,polygonOffset:!!city,polygonOffsetFactor:-2,polygonOffsetUnits:-4});
 const buildings=new T.MeshStandardMaterial({vertexColors:true,roughness:.9});
 buildings.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float facadeStyle; varying float vFacade; varying vec3 vRidePosition; varying vec3 vRideNormal;').replace('#include <begin_vertex>','#include <begin_vertex>\nvRidePosition=position; vRideNormal=normal; vFacade=facadeStyle;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float vFacade; varying vec3 vRidePosition; varying vec3 vRideNormal;').replace('#include <color_fragment>',`#include <color_fragment>
    if(abs(vRideNormal.y)<.27 && vFacade>3.5){
      float axis=abs(vRideNormal.x)>.63?vRidePosition.z:vRidePosition.x;
      float panel=abs(fract(axis/.78)-.5);
      diffuseColor.rgb *= .88 + .19*smoothstep(.08,.31,panel);
    } else if(abs(vRideNormal.y)<0.27 && vFacade>.5){
      vec2 p=vec2(abs(vRideNormal.x)>0.63?vRidePosition.z:vRidePosition.x,vRidePosition.y);
      vec2 unit=vFacade>2.5?vec2(3.35,4.):vFacade>1.5?vec2(2.15,3.3):vec2(3.0,3.2);
      vec2 bay=fract(p/unit); vec2 aa=clamp(fwidth(p/unit),vec2(.013),vec2(.12));
      float mid=abs(bay.x-.5);
      float xx=1.-smoothstep(.28-aa.x,.28+aa.x,mid);
      float top=vFacade>2.5?.74-.47*mid*mid:.79;
      float yy=smoothstep(.25-aa.y,.25+aa.y,bay.y)*(1.-smoothstep(top-aa.y,top+aa.y,bay.y));
      float sills=smoothstep(.83,.95,bay.y)*(1.-smoothstep(.96,1.,bay.y));
      float windowShade=.34+.24*fract(sin(dot(floor(p/unit),vec2(12.9898,78.233)))*43758.5453);
      vec3 windowBase=mix(diffuseColor.rgb*windowShade,vec3(.10,.19,.23),vFacade>1.5&&vFacade<2.5?.7:.32);
      diffuseColor.rgb=mix(diffuseColor.rgb*(1.+sills*.12),windowBase,xx*yy*.88);
    }`);
 };
 const groundLayout=groundPlaneLayout(world.bounds,!!city);
 const plane=new T.PlaneGeometry(groundLayout.width,groundLayout.depth,groundLayout.segmentsX,groundLayout.segmentsZ);
 plane.rotateX(-Math.PI/2);plane.translate(groundLayout.centerX,0,groundLayout.centerZ);
 const points=plane.getAttribute('position');for(let i=0;i<points.count;i++)points.setY(i,heightAt(points.getX(i),points.getZ(i))+(city?OPEN_GROUND_Y:-.055));
 plane.computeVertexNormals();
 const groundMaterial=new T.MeshStandardMaterial({color:0x65745a,roughness:1});
 // Terrain openings are local to mapped receivable underpass decks. Other
 // road meshes are undisturbed, including surface roads crossing over them.
 const MAX_CUTS=36,cuts=Array.from({length:MAX_CUTS},()=>new T.Vector4()),cutWidths=new Float32Array(MAX_CUTS);
 const cutCount={value:0};
 if(city)groundMaterial.onBeforeCompile=shader=>{
  shader.uniforms.cutCount=cutCount;shader.uniforms.cuts={value:cuts};shader.uniforms.cutWidths={value:cutWidths};
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 roadGround;').replace('#include <begin_vertex>','#include <begin_vertex>\nroadGround=position.xz;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
    varying vec2 roadGround;
    uniform int cutCount;
    uniform vec4 cuts[${MAX_CUTS}];
    uniform float cutWidths[${MAX_CUTS}];
   `).replace('#include <color_fragment>',`#include <color_fragment>
    for(int i=0;i<${MAX_CUTS};i++){
     if(i>=cutCount) break;
     vec2 a=cuts[i].xy,b=cuts[i].zw,v=b-a;
     float u=clamp(dot(roadGround-a,v)/max(.01,dot(v,v)),0.,1.);
     if(distance(roadGround,a+u*v)<cutWidths[i]) discard;
    }
    float dirt=sin(roadGround.x*.027 + sin(roadGround.y*.018))*sin(roadGround.y*.028);
    float speck=fract(sin(dot(floor(roadGround*8.),vec2(71.13,93.97)))*43758.5453)-.5;
    float grainFade=1.-smoothstep(.12,.55,length(fwidth(roadGround)));
    diffuseColor.rgb *= 1.+dirt*.09+speck*grainFade*.13;
   `);
 };
 scene.add(new T.Mesh(plane,groundMaterial));
 function landscape(shapes:Sector['greens'],color:number,lift:number, group:T.Group|T.Scene=scene, material?:T.Material){
  if(!shapes.length)return;
  const data:number[]=[];
  for(const shape of shapes){
   const r=shape.rings.map(r0=>r0.length>3&&r0[0][0]===r0.at(-1)![0]&&r0[0][1]===r0.at(-1)![1]?r0.slice(0,-1):r0).filter(r0=>r0.length>2);
   if(!r.length)continue;
   const v=r.flat(), asVector=r.map(group=>group.map(p=>new T.Vector2(...p)));
   for(const tri of T.ShapeUtils.triangulateShape(asVector[0],asVector.slice(1)))for(const k of tri){const [x,z]=v[k];data.push(x,heightAt(x,z)+lift,z);}
  }
  const mat=material??new T.MeshStandardMaterial({color,side:T.DoubleSide,roughness:lift>.02?.34:.95});
  group.add(mesh(data,mat));
 }
 if(!city){landscape(world.greens,0x526b43,.001);landscape(world.water,0x376474,.028);}


 type Tree=RideTree;
 type ExteriorBatch={b:number[],c:number[],styles:number[],mayoHall?:boolean,evaMall?:boolean,stPatrickChurch?:boolean,garudaMall?:boolean,marksquareSouth?:boolean,marksquareNorth?:boolean,umiyaLandmark?:boolean,stMarksCathedral?:boolean,childrensLibrary?:boolean,prestigeMinskFacades?:number[];visvesvarayaTower?:boolean;fatimaBlock?:boolean;shantinagarTtmc?:boolean;shantinagarBmtcHq?:boolean;shantinagarBmtcEast?:boolean;gopalanArcade?:boolean;gopalanArcadeEast?:boolean;royalMeenakshi?:boolean;royalMeenakshiWest?:boolean;narayanaNethralaya?:boolean;parsecJayanagar?:boolean};
 const grid=new Map<string,ExteriorBatch&{x:number,z:number,r:number[],rc:number[],m:number[],trees:Tree[],g?:T.Group}>();
 const infrastructure=addStreetInfrastructure(city?{...world,structures:[],signals:[]}:world,heightAt);scene.add(infrastructure.group);
 const life=city?streetLife(city,heightAt):undefined;if(life)scene.add(life.group);
 const trafficView=new T.Frustum(),trafficMatrix=new T.Matrix4(),trafficSphere=new T.Sphere(new T.Vector3());
 const trafficInView=(x:number,y:number,z:number,width:number,length:number)=>{trafficSphere.center.set(x,y+1.5,z);trafficSphere.radius=Math.hypot(width,length)*.5+2;return trafficView.intersectsSphere(trafficSphere);};
 const skywalks=city?createSkywalkScenery(heightAt):undefined;if(skywalks)scene.add(skywalks.group);
 const metroTraffic=city?createMetroTraffic():undefined,metroArt=city?createMetroTrainModel(scene,{maxTrains:5}):undefined;
 const metroPoses:MetroTrainPose[]=[];
 let metroTime=24; // Start the repeatable simulation with a train approaching Indiranagar.
 const terrainRoad=createRoadIndex(world);
 const trunkGeometry=new T.CylinderGeometry(.09,.16,1,5);
 const crownGeometry=new T.IcosahedronGeometry(1,1);
 const trunkMaterial=new T.MeshStandardMaterial({color:0x67604a,roughness:1});
 const crownMaterial=new T.MeshStandardMaterial({color:0xffffff,roughness:1});
 const treeColors=[0x597552,0x687f4d,0x526c4d,0x7b8951,0x466957].map(c=>new T.Color(c));
 const treeObject=new T.Object3D();
 let heritage:T.Group|undefined;
 const elevationDetails:T.Group[]=[];
 const mappedParts=world.buildingParts??[];
 const cathedral=city?stMarksCathedralPlan(world.buildings,mappedParts):undefined;
 const showing=[...world.buildings,...mappedParts.filter(b=>b.parentId!==undefined||(b.minHeight??0)<1.5)];
 // Keep raised parts in their parent structure’s streaming group. Otherwise
 // a dome one cell nearer the camera could outlive the hidden base walls.
 const sourceAnchor=new Map(world.buildings.map(b=>{
  const ring=closedRing(b.rings[0]??[]);
  const center=ring.reduce<Point>((p,q)=>[p[0]+q[0]/ring.length,p[1]+q[1]/ring.length],[0,0]);
  return [(b.sourceType??'way')+':'+b.id,center] as const;
 }));
 const size=Math.max(160,world.tileSize??200);
 const minskBaseCells=new Map<number,ReturnType<typeof cell>>();
 let evaMallBaseCell:ReturnType<typeof cell>|undefined,stPatrickChurchBaseCell:ReturnType<typeof cell>|undefined,marksquareSouthBaseCell:ReturnType<typeof cell>|undefined,marksquareNorthBaseCell:ReturnType<typeof cell>|undefined,umiyaLandmarkBaseCell:ReturnType<typeof cell>|undefined,stMarksCathedralBaseCell:ReturnType<typeof cell>|undefined,childrensLibraryBaseCell:ReturnType<typeof cell>|undefined;
 function cell(x:number,z:number){
  const i=Math.floor(x/size),j=Math.floor(z/size),key=i+':'+j;
  let c=grid.get(key);if(!c){c={x:(i+.5)*size,z:(j+.5)*size,r:[],rc:[],m:[],b:[],c:[],styles:[],trees:[]};grid.set(key,c);}return c;
 }
 function strip(dst:number[],ax:number,az:number,bx:number,bz:number,width:number,offset:number,lift:number){
  const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);if(len<.16)return;
  const nx=dz/len,nz=-dx/len;
  const a=[ax+nx*(offset-width),az+nz*(offset-width)],b=[bx+nx*(offset-width),bz+nz*(offset-width)],c=[bx+nx*(offset+width),bz+nz*(offset+width)],d=[ax+nx*(offset+width),az+nz*(offset+width)];
  for(const [x,z] of [a,b,c,a,c,d])dst.push(x,heightAt(x,z)+lift,z);
 }
 const pavement=new T.Color(0x98928a);

 function roadColour(target:number[],color:T.Color,count:number) {for(let i=0;i<count;i++)target.push(color.r,color.g,color.b);}
 function addRoads(roads:Sector['roads'],target:(x:number,z:number)=>Pick<ReturnType<typeof cell>,'r'|'rc'|'m'>,quick=false){
 const joints=new Map<number,number>();
 for(const road of roads)for(const id of new Set([road.nodeIds[0],road.nodeIds.at(-1)!]))if(id)joints.set(id,(joints.get(id)??0)+1);
 for(const road of roads){
  const color=new T.Color(roadFinish(road).color);
  const lanes=Number.isInteger(road.lanes)?Math.min(8,road.lanes!):0;
  const paths=road.sidewalk==='both'||road.sidewalk==='yes'?[1,-1]:road.sidewalk==='left'?[1]:road.sidewalk==='right'?[-1]:[];
  let distance=0;
  for(let i=1;i<road.points.length;i++){
   const a=road.points[i-1],b=road.points[i],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(len<.16)continue;
   const parts=quick?1:Math.ceil(len/17), dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
   const mix=(p:number):Point=>[a[0]+dx*p,a[1]+dz*p];
   const gapA=(joints.get(road.nodeIds[i-1])??0)>1?Math.min(road.width,10):0;
   const gapB=(joints.get(road.nodeIds[i])??0)>1?Math.min(road.width,10):0;
   for(let q=0;q<parts;q++){
    const u=q*len/parts,v=(q+1)*len/parts,[ax,az]=mix(u),[bx,bz]=mix(v), c=target((ax+bx)/2,(az+bz)/2);
    strip(c.r,ax,az,bx,bz,road.width/2,0,.031);roadColour(c.rc,color,6);
    for(const side of paths){
      const from=Math.max(u,gapA),to=Math.min(v,len-gapB);
      if(to-from>.16){strip(c.r,...mix(from),...mix(to),.78,side*(road.width/2+.78),.065);roadColour(c.rc,pavement,6);}
    }
    // Indian left-hand signage convention is visual only in free ride. Add
    // lane separators only where the source supplies lane count.
    for(let l=1;l<lanes;l++){
     const offset=road.width*(l/lanes-.5);
     if(road.width/lanes<2.25)continue;
     const k=Math.floor((distance+u)/7.1)*7.1;
     for(let cursor=k;cursor<distance+v;cursor+=7.1){
      const from=Math.max(cursor-distance,u,gapA),to=Math.min(cursor-distance+2.9,v,len-gapB);
      if(to-from<.18)continue;
      strip(c.m,...mix(from),...mix(to),.052,offset,.048);
     }
    }
   }
   distance+=len;
  }
  // The collision index uses rounded segment endcaps. Fill the same union at
  // mapped vertices so visibly connected junctions don't show ground wedges.
  const cap=road.width/2;
  for(const [x,z] of road.points){
   const c=target(x,z), steps=quick?7:9;
   for(let j=0;j<steps;j++){
    const a=j*Math.PI*2/steps,b=(j+1)*Math.PI*2/steps,p0:[number,number]=[x,z];
    for(const [a0,b0] of [p0,[x+Math.cos(a)*cap,z+Math.sin(a)*cap],[x+Math.cos(b)*cap,z+Math.sin(b)*cap]])c.r.push(a0,heightAt(a0,b0)+.031,b0);
   }
   roadColour(c.rc,color,steps*3);
  }
 }
 }
 if(!city)addRoads(world.roads,cell);
 function addBuilding(b:Sector['buildings'][number],batch?:ExteriorBatch){
  if(city&&(b.sourceType??'way')==='way'&&(elevatedMetroStationWays.has(b.id)||civicRoofReplaced(b.id)))return;
  // A single source-guarded visual replacement for the cathedral. The
  // dataset/collision still use the original parent and parts unchanged.
  if(cathedral&&cathedralPartMatches(b))return;
  if(cathedral&&cathedralShellMatches(b)){
   const ring=b.rings[0],ctr=ring.reduce<Point>((p,q)=>[p[0]+q[0]/ring.length,p[1]+q[1]/ring.length],[0,0]),c=batch??cell(...ctr);
   const detail=cathedralGeometry(cathedral,heightAt(...ctr));
   if(detail.positions.length){
    for(const v of detail.positions)c.b.push(v);for(const v of detail.colors)c.c.push(v);
    for(let i=0;i<detail.positions.length/3;i++)c.styles.push(0);
    if(batch)batch.stMarksCathedral=true;else stMarksCathedralBaseCell=cell(...ctr);
    return;
   }
  }
  if(city&&childrensLibraryMatches(b)){
   const ring=b.rings[0],ctr=ring.reduce<Point>((p,q)=>[p[0]+q[0]/ring.length,p[1]+q[1]/ring.length],[0,0]),c=batch??cell(...ctr);
   const model=childrensLibraryGeometry(b,heightAt(...ctr));
   if(model.positions.length){
    for(const v of model.positions)c.b.push(v);for(const v of model.colors)c.c.push(v);
    for(let i=0;i<model.positions.length/3;i++)c.styles.push(0);
    if(batch)batch.childrensLibrary=true;else childrensLibraryBaseCell=cell(...ctr);
    return;
   }
  }
  if(b.parentId===5284317&&[5518183,5518184,5519270,371511883].includes(b.id))return;
  const rings=b.rings.filter(r=>r.length>=3).map(closedRing);
  if(!rings.length || (b.kind==='train_station' && coversSurfaceStreet(rings,world.roads)))return;
  const ctr=rings[0].reduce((p,q)=>[p[0]+q[0]/rings[0].length,p[1]+q[1]/rings[0].length],[0,0]);
  const origin=b.part&&b.parentId!==undefined?sourceAnchor.get((b.parentType??'way')+':'+b.parentId):undefined;
  const normalDimensions=b.id===gpoId||b.parentId===gpoId?gpoRenderHeights(b):libraryExteriorDimensions(b);
  const evaHeight=city&&b.id===evaMallId&&!b.part?evaMallRenderHeight(b.id,b.sourceType??'way',rings[0],b.height,b.heightBasis):undefined;
  const fatimaHeight=city&&b.id===fatimaBlockId?fatimaBlockRenderHeight(b):undefined;
  const gopalanHeight=city&&b.id===gopalanArcadeId?gopalanArcadeRenderHeight(b):undefined;
  const royalHeight=city&&b.id===royalMeenakshiId?royalMeenakshiRenderHeight(b):undefined;
  const narayanaHeight=city&&b.id===narayanaNethralayaId?narayanaNethralayaRenderHeight(b):undefined;
  const renderHeight=evaHeight??fatimaHeight??gopalanHeight??royalHeight??narayanaHeight;
  const dimensions=renderHeight===undefined?normalDimensions:{...normalDimensions,height:renderHeight};
  const c=batch??cell(...(origin??[ctr[0],ctr[1]])), y=heightAt(ctr[0],ctr[1]), h=Math.max(.5,Math.min(dimensions.height,350));
  const floor=y+Math.max(b.part?0:-1,Math.min(dimensions.minHeight??(b.part?0:-1),h-.12));
  const {wall,roof,style}=facade(b);
  const curated=landmarkMaterial(b.id,b.parentId)??(city&&(b.sourceType??'way')==='way'?(civicShellMaterial(b.id)??hebbalShellMaterial(b.id)??sahaShell(b.id)??palaceShell(b.id)??windsorShell(b.id)??golfClubShell(b.id)):null);
  if(curated){wall.setHex(curated.wall);roof.setHex(curated.roof);}
  if(!batch&&!b.part&&hasLandmarkFacade(b.id)){
   const detailMesh=buildLandmarkFacade(b.id,rings[0],ctr[0],y,ctr[1],h);
   elevationDetails.push(detailMesh);scene.add(detailMesh);
   if(b.id===gpoId&&detailMesh.children.length)rings[0]=gpoRenderRing(rings[0]);
   if(b.id===5284317&&mappedParts.some(p=>p.id===5519270))rings[0]=openAssemblyPortico(rings[0]);
  }
  const partFacade=curated?0:b.part&&(b.volumeTag==='roof'||b.roofShape==='dome'||b.roofShape==='onion')?0:style, outline=rings.map(r=>r.map(x=>new T.Vector2(...x))), verts=rings.flat();
  const detailed=buildingRoof(rings,{...b,...dimensions,height:h});
  const eaves=y+(detailed?.eaves??h);
  const push=(p:Point,y0:number,color:T.Color,mode:number)=>{c.b.push(p[0],y0,p[1]);c.c.push(color.r,color.g,color.b);c.styles.push(mode);};
  const parsec=city&&b.id===parsecJayanagarId?parsecJayanagarFacade(b,y):undefined;
  const parsecWall=parsec?.positions.length?new T.Color(parsecJayanagarWall):undefined;
  const narayana=narayanaHeight===undefined?undefined:narayanaNethralayaFacade(b,y);
  const narayanaWall=narayana?.positions.length?new T.Color(narayanaNethralayaWall):undefined;
  const royal=royalHeight===undefined?undefined:royalMeenakshiFacade(b,y);
  const royalWall=royal?.positions.length?new T.Color(royalMeenakshiWall):undefined;
  const royalWest=royalHeight===undefined?undefined:royalMeenakshiWestFacade(b,y);
  const royalWestWall=royalWest?.positions.length?new T.Color(royalMeenakshiWestWall):undefined;
  const gopalan=gopalanHeight===undefined?undefined:gopalanArcadeFacade(b,y);
  const gopalanWall=gopalan?.positions.length?new T.Color(gopalanArcadeWall):undefined;
  const gopalanEast=gopalanHeight===undefined?undefined:gopalanArcadeEastFacade(b,y);
  const gopalanEastWall=gopalanEast?.positions.length?new T.Color(gopalanArcadeEastWall):undefined;
  const bmtcEast=city&&b.id===shantinagarBmtcHqId?shantinagarBmtcEastFacade(b,y):undefined;
  const bmtcHq=city&&b.id===shantinagarBmtcHqId?shantinagarBmtcHqFacade(b,y):undefined;
  const bmtcHqWall=bmtcHq?.positions.length?new T.Color(shantinagarBmtcHqWall):undefined;
  const ttmc=city&&b.id===shantinagarTtmcId?shantinagarTtmcFacade(b,y):undefined;
  const ttmcWall=ttmc?.positions.length?new T.Color(shantinagarTtmcWall):undefined;
  const fatima=fatimaHeight===undefined?undefined:fatimaBlockFacade(b,y);
  const fatimaWall=fatima?.positions.length?new T.Color(fatimaBlockWall):undefined;
  const vv=city&&b.id===visvesvarayaTowerId?visvesvarayaTowerFacade(b,y):undefined;
  const minsk=city&&prestigeMinskMatches(b)?prestigeMinskFacade(b,y):undefined;
  const minskPodiumWall=b.id===prestigeMinskPodium&&minsk?.positions.length?new T.Color(0x42749a):undefined;
  const mayo=city&&b.id===mayoHallId&&!b.part?mayoHallFacade(b.id,b.sourceType??'way',rings[0],y,eaves):undefined;
  const mayoWall=mayo?.positions.length?new T.Color(mayoHallWall):undefined;
  const eva=evaHeight===undefined?undefined:evaMallFacade(rings[0],y,evaHeight);
  const evaWall=eva?.positions.length?new T.Color(evaMallFrontWall):undefined;
  const church=city&&b.id===stPatrickChurchId&&!b.part?stPatrickChurchFacade(b.id,b.sourceType??'way',rings[0],y,b.height,b.heightBasis):undefined;
  const churchWall=church?.positions.length?new T.Color(stPatrickChurchWall):undefined;
  const garuda=city&&b.id===garudaMallId&&!b.part?garudaMallFacade(b.id,b.sourceType??'way',rings[0],y,b.height,b.heightBasis):undefined;
  const marksquare=city&&b.id===marksquareSouthId&&!b.part?marksquareSouthFacade(b.id,b.sourceType??'way',rings[0],y,b.height,b.heightBasis):undefined;
  const marksquareNorth=city&&b.id===marksquareNorthId&&!b.part?marksquareNorthFacade(b.id,b.sourceType??'way',rings[0],y,b.height,b.heightBasis):undefined;
  const umiyaLandmark=city&&b.id===umiyaLandmarkId&&!b.part?umiyaLandmarkFacade(b.id,b.sourceType??'way',rings[0],y,b.height,b.heightBasis):undefined;
  if(eaves-floor>.035)for(const ring of rings)for(let j=0;j<ring.length;j++){
   const a=ring[j],d=ring[(j+1)%ring.length],sourced=mayoWall&&ring===rings[0]&&mayo?.edges.has(j);
   const evaFront=evaWall&&ring===rings[0]&&eva?.edge===j;
   const churchFront=churchWall&&ring===rings[0]&&church?.edges.has(j);
   const minskFront=minskPodiumWall&&ring===rings[0]&&minsk?.edges.has(j);
   const vvFront=ring===rings[0]&&vv?.edges.has(j);
   const fatimaFront=fatimaWall&&ring===rings[0]&&fatima?.edges.has(j);
   const ttmcFront=ttmcWall&&ring===rings[0]&&ttmc?.edges.has(j);
   const gopalanFront=gopalanWall&&ring===rings[0]&&gopalan?.edges.has(j);
   const royalFront=royalWall&&ring===rings[0]&&royal?.edges.has(j);
   const narayanaFront=narayanaWall&&ring===rings[0]&&narayana?.edges.has(j);
   const parsecFront=parsecWall&&ring===rings[0]&&parsec?.edges.has(j);
   const royalWestFront=royalWestWall&&ring===rings[0]&&royalWest?.edges.has(j);
   const gopalanEastFront=gopalanEastWall&&ring===rings[0]&&gopalanEast?.edges.has(j);
   const bmtcHqFront=bmtcHqWall&&ring===rings[0]&&bmtcHq?.edges.has(j);
   const color=sourced?mayoWall:evaFront?evaWall:churchFront?churchWall:minskFront?minskPodiumWall:fatimaFront?fatimaWall:ttmcFront?ttmcWall:bmtcHqFront?bmtcHqWall:gopalanFront?gopalanWall:gopalanEastFront?gopalanEastWall:royalFront?royalWall:royalWestFront?royalWestWall:narayanaFront?narayanaWall:parsecFront?parsecWall:wall,face=sourced||evaFront||churchFront||minskFront||vvFront||fatimaFront||ttmcFront||bmtcHqFront||gopalanFront||gopalanEastFront||royalFront||royalWestFront||narayanaFront||parsecFront?0:partFacade;
   // These two photo-referenced frontages include complete, non-overlapping walls.
   // Retain the original below-ground skirt instead of drawing a second
   // coplanar wall behind the source-specific facade.
   const wallTop=narayanaFront||parsecFront?y:eaves;
   if(wallTop>floor){push(a,floor,color,face);push(a,wallTop,color,face);push(d,floor,color,face);push(d,floor,color,face);push(a,wallTop,color,face);push(d,wallTop,color,face);}
  }
  if(parsec?.positions.length){
   for(const v of parsec.positions)c.b.push(v);
   for(const v of parsec.colors)c.c.push(v);
   for(let i=0;i<parsec.positions.length/3;i++)c.styles.push(0);
   if(batch)batch.parsecJayanagar=true;
  }
  if(narayana?.positions.length){
   for(const v of narayana.positions)c.b.push(v);
   for(const v of narayana.colors)c.c.push(v);
   for(let i=0;i<narayana.positions.length/3;i++)c.styles.push(0);
   if(batch)batch.narayanaNethralaya=true;
  }
  if(royalWest?.positions.length){
   for(const v of royalWest.positions)c.b.push(v);
   for(const v of royalWest.colors)c.c.push(v);
   for(let i=0;i<royalWest.positions.length/3;i++)c.styles.push(0);
   if(batch)batch.royalMeenakshiWest=true;
  }
  if(royal?.positions.length){
   for(const v of royal.positions)c.b.push(v);
   for(const v of royal.colors)c.c.push(v);
   for(let i=0;i<royal.positions.length/3;i++)c.styles.push(0);
   if(batch)batch.royalMeenakshi=true;
  }
  if(gopalanEast?.positions.length){
   for(const v of gopalanEast.positions)c.b.push(v);
   for(const v of gopalanEast.colors)c.c.push(v);
   for(let i=0;i<gopalanEast.positions.length/3;i++)c.styles.push(0);
   if(batch)batch.gopalanArcadeEast=true;
  }
  if(gopalan?.positions.length){
   for(const v of gopalan.positions)c.b.push(v);
   for(const v of gopalan.colors)c.c.push(v);
   for(let i=0;i<gopalan.positions.length/3;i++)c.styles.push(0);
   if(batch)batch.gopalanArcade=true;
  }
  if(bmtcEast?.positions.length){
   for(const v of bmtcEast.positions)c.b.push(v);
   for(const v of bmtcEast.colors)c.c.push(v);
   for(let i=0;i<bmtcEast.positions.length/3;i++)c.styles.push(0);
   if(batch)batch.shantinagarBmtcEast=true;
  }
  if(bmtcHq?.positions.length){
   for(const v of bmtcHq.positions)c.b.push(v);
   for(const v of bmtcHq.colors)c.c.push(v);
   for(let i=0;i<bmtcHq.positions.length/3;i++)c.styles.push(0);
   if(batch)batch.shantinagarBmtcHq=true;
  }
  if(ttmc?.positions.length){
   for(const v of ttmc.positions)c.b.push(v);
   for(const v of ttmc.colors)c.c.push(v);
   for(let i=0;i<ttmc.positions.length/3;i++)c.styles.push(0);
   if(batch)batch.shantinagarTtmc=true;
  }
  if(fatima?.positions.length){
   for(const v of fatima.positions)c.b.push(v);
   for(const v of fatima.colors)c.c.push(v);
   for(let i=0;i<fatima.positions.length/3;i++)c.styles.push(0);
   if(batch)batch.fatimaBlock=true;
  }
  if(vv?.positions.length){
   for(const v of vv.positions)c.b.push(v);
   for(const v of vv.colors)c.c.push(v);
   for(let i=0;i<vv.positions.length/3;i++)c.styles.push(0);
   if(batch)batch.visvesvarayaTower=true;
  }
  if(minsk?.positions.length){
   for(const v of minsk.positions)c.b.push(v);
   for(const v of minsk.colors)c.c.push(v);
   for(let i=0;i<minsk.positions.length/3;i++)c.styles.push(0);
   if(batch)(batch.prestigeMinskFacades??=[]).push(b.id);
   else minskBaseCells.set(b.id,cell(...(origin??[ctr[0],ctr[1]])));
  }
  if(mayo?.positions.length){
   // Same buffered building chunk, same disposal and visibility lifecycle.
   for(const v of mayo.positions)c.b.push(v);
   for(const v of mayo.colors)c.c.push(v);
   for(let n=0;n<mayo.positions.length/3;n++)c.styles.push(0);
   if(batch)batch.mayoHall=true;
  }
  if(eva?.positions.length){
   for(const v of eva.positions)c.b.push(v);
   for(const v of eva.colors)c.c.push(v);
   for(let n=0;n<eva.positions.length/3;n++)c.styles.push(0);
   if(batch)batch.evaMall=true;else evaMallBaseCell=cell(...(origin??[ctr[0],ctr[1]]));
  }
  if(church?.positions.length){
   for(const v of church.positions)c.b.push(v);
   for(const v of church.colors)c.c.push(v);
   for(let n=0;n<church.positions.length/3;n++)c.styles.push(0);
   if(batch)batch.stPatrickChurch=true;else stPatrickChurchBaseCell=cell(...(origin??[ctr[0],ctr[1]]));
  }
  if(garuda?.positions.length){
   for(const v of garuda.positions)c.b.push(v);
   for(const v of garuda.colors)c.c.push(v);
   for(let n=0;n<garuda.positions.length/3;n++)c.styles.push(0);
   if(batch)batch.garudaMall=true;
  }
  if(marksquare?.positions.length){
   for(const v of marksquare.positions)c.b.push(v);
   for(const v of marksquare.colors)c.c.push(v);
   for(let n=0;n<marksquare.positions.length/3;n++)c.styles.push(0);
   if(batch)batch.marksquareSouth=true;else marksquareSouthBaseCell=cell(...(origin??[ctr[0],ctr[1]]));
  }
  if(marksquareNorth?.positions.length){
   for(const v of marksquareNorth.positions)c.b.push(v);
   for(const v of marksquareNorth.colors)c.c.push(v);
   for(let n=0;n<marksquareNorth.positions.length/3;n++)c.styles.push(0);
   if(batch)batch.marksquareNorth=true;else marksquareNorthBaseCell=cell(...(origin??[ctr[0],ctr[1]]));
  }
  if(umiyaLandmark?.positions.length){
   for(const v of umiyaLandmark.positions)c.b.push(v);
   for(const v of umiyaLandmark.colors)c.c.push(v);
   for(let n=0;n<umiyaLandmark.positions.length/3;n++)c.styles.push(0);
   if(batch)batch.umiyaLandmark=true;else umiyaLandmarkBaseCell=cell(...(origin??[ctr[0],ctr[1]]));
  }
  if(detailed){
   for(const face of detailed.faces)for(const [a,q,z] of face)push([a,z],y+q,roof,0);
   for(const face of detailed.gables)for(const [a,q,z] of face)push([a,z],y+q,wall,partFacade);
  }else for(const tri of T.ShapeUtils.triangulateShape(outline[0],outline.slice(1))){
    const [a,b0,c0]=tri.map(i=>verts[i]);const sign=(b0[0]-a[0])*(c0[1]-a[1])-(b0[1]-a[1])*(c0[0]-a[0]);for(const p of sign>0?[a,c0,b0]:[a,b0,c0])push(p,eaves,roof,0);
  }
  if(!batch&&b.id===5284317&&!b.part){
   const x=(77.59070442-world.origin[1])*111195.0802*Math.cos(world.origin[0]*Math.PI/180),z=(world.origin[0]-12.97971161)*111195.0802;
   if(!mappedParts.some(part=>part.parentId===b.id&&['dome','onion'].includes(part.roofShape??''))) {
    heritage=civicRoof(x,z,h,heightAt);scene.add(heritage);
   }
  }
 }
 for(const b of showing)addBuilding(b);
 const streamed=new Map<string,{tile:SceneryTile;data:Sector['buildings'];i:number;batch:ExteriorBatch;m?:T.Mesh}>();
 const manifest=validSceneryManifest(world.scenery)?world.scenery:undefined;
 let count=-1;
 const stream=manifest?createSceneryStream(manifest,{
  onAccessExpired,
  ready:(tile,data)=>streamed.set(tile.id,{tile,data,i:0,batch:{b:[],c:[],styles:[]}}),
  remove:id=>{
   const v=streamed.get(id);
   if(v?.m){v.m.geometry.dispose();v.m.removeFromParent();}
   streamed.delete(id);
  },
 }):undefined;
 function sceneryForMap(x:number,z:number){
  if(!stream)return [];
  return [...streamed.values()].filter(v=>v.m&&distanceToScenery(x,z,v.tile.bounds)<230).flatMap(v=>v.data);
 }
 function buildNearbyTiles(x:number,z:number,range:number){
  if(!stream)return;
  const budget=performance.now()+2.8;
  let touched=0,current=0;
  for(const [d,v] of [...streamed.values()].map(v=>[distanceToScenery(x,z,v.tile.bounds),v] as const).sort((a,b)=>a[0]-b[0])){
   if(v.m){v.m.visible=d<=range;if(v.m.visible)current++;continue;}
   if(d>range+135||touched>=48||performance.now()>budget)continue;
   for(;v.i<v.data.length&&touched<48&&performance.now()<budget;v.i++,touched++)addBuilding(v.data[v.i],v.batch);
   if(v.i===v.data.length){
    v.m=mesh(v.batch.b,buildings,v.batch.c,v.batch.styles);v.batch={b:[],c:[],styles:[]};
    v.m.visible=d<=range;if(v.m.visible)current++;scene.add(v.m);
   }
  }
  if(current!==count){count=current;canvas.dataset.sceneryTiles=String(count);}
 }
 for(const tree of (city?[]:manifest?.canopy??buildRideCanopy(world,terrainRoad)))cell(tree[0],tree[1]).trees.push(tree);
 buildings.side=T.DoubleSide;
 function mesh(data:number[],mat:T.Material,col?:number[],styles?:number[]){
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(data,3));if(col)geo.setAttribute('color',new T.Float32BufferAttribute(col,3));if(styles)geo.setAttribute('facadeStyle',new T.Float32BufferAttribute(styles,1));geo.computeVertexNormals();return new T.Mesh(geo,mat);
 }
 const known=new Set(showing.map(b=>(b.sourceType??'way')+':'+b.id));
 type ShellChunk={tile:BuildingTile;bounds:ReturnType<typeof tileBox>;features:Feature[];batch:ExteriorBatch;at:number;m?:T.Mesh};
 const shellChunks=new Map<string,ShellChunk[]>(), district=new Map<string,{tile:ContextTile;group:T.Group}>();
 const shellSize=180;
 const metroTiles=new Map<string,Set<number>>(),metroSpans=new Map<string,number>();
 const stationTiles=new Map<string,{bodies:number;entrances:number}>();
 const roadBentTiles=new Map<string,{bents:number;portals:number;trenchRuns:number;stays:number;silkBents:number;contact:ReturnType<typeof flyoverSupportIndex>}>();
 const detailedTiles=new Map<string,{group:T.Group;counts:Record<string,number>}>();
 type DeckCut={a:Point;b:Point;w:number};
 const cutTiles=new Map<string,DeckCut[]>();
 function detailMeshes(id:string){
  const tile=city?.details.get(id);if(!city||!tile)return;
  const b=streetDetailGeometry(tile.features,city.nearestRoad,(x,z)=>city.isDrivable(x,z)&&!city.contactDetail(x,z)),group=new T.Group();
  if(b.surface.length)group.add(mesh(b.surface,surfaces,b.colors));
  if(b.paint.length)group.add(mesh(b.paint,marking));
  scene.add(group);detailedTiles.set(id,{group,counts:b.counts});
 }
 function drawDecks(t:ContextTile,group:T.Group,line:{r:number[];rc:number[];m:number[];s:number[];sc:number[]}){
  const openings:DeckCut[]=[];cutTiles.set(t.id,openings);
  const metroWays=new Set<number>();let spanCount=0;
  const tone=new T.Color(0x8a8980),wall=new T.Color(0x858780),rails=new T.Color(0xb0a99c),asphalt=new T.Color(0x424a4a),railbed=new T.Color(0x777c76);
  type P3=[number,number,number];
  const quad=(a:P3,b:P3,c:P3,d:P3,col:T.Color,roadSkin=false)=>{
   (roadSkin?line.r:line.s).push(...a,...b,...c,...a,...c,...d);roadColour(roadSkin?line.rc:line.sc,col,6);
  };
  const pillarTone=new T.Color(0x777774);
  const cast=(o:RoadSolid)=>{
   const [w,h,d]=o.dimensions, [cx,cy,cz]=o.center,se=Math.sin(o.yaw),co=Math.cos(o.yaw);
   const p=(x:number,y:number,z:number):P3=>[cx+x*co+z*se,cy+y,cz-x*se+z*co];
   const edge=Math.max(.006,Math.min(o.chamfer??.014,w*.24,d*.24));
   const pts=[[-w*.5+edge,-d*.5],[w*.5-edge,-d*.5],[w*.5,-d*.5+edge],[w*.5,d*.5-edge],[w*.5-edge,d*.5],[-w*.5+edge,d*.5],[-w*.5,d*.5-edge],[-w*.5,-d*.5+edge]];
   const col=new T.Color(o.color), shade=col.clone().multiplyScalar(.76),edgeCol=col.clone().multiplyScalar(1.045);
   const taper=o.type==='portal-cap'?.965:o.type==='cap'?.92:1;
   const A=pts.map(([x,z])=>p(x*taper,-h*.5,z*taper)),B=pts.map(([x,z])=>p(x,h*.5,z));
   for(let i=0;i<A.length;i++){
    const j=(i+1)%A.length;
    quad(A[i],A[j],B[j],B[i],i%2?edgeCol:col);
    // Closed soffit/top. These caps have structural shadow without a black void.
    quad(p(0,-h*.5,0),A[j],A[i],A[i],shade);
    quad(p(0,h*.5,0),B[i],B[j],B[j],col);
   }
  };
  const support=(x:number,z:number,y:number,dx:number,dz:number)=>{
   const y0=-.24, end=y-.39;
   const corners=[[-.62,-.52],[.62,-.52],[.62,.52],[-.62,.52]].map(([u,v])=>[x+u*dx+v*dz,z+u*dz-v*dx] as Point);
   for(let j=0;j<4;j++){
    const a=corners[j],b=corners[(j+1)%4];
    quad([a[0],y0,a[1]],[b[0],y0,b[1]],[b[0],end,b[1]],[a[0],end,a[1]],pillarTone);
   }
  };
  const nearby=city?[...city.roads.values()].filter(q=>boxDistance((t.bounds[0]+t.bounds[2])/2,(t.bounds[1]+t.bounds[3])/2,q.bounds)<920):[t];
  const tracks=nearby.flatMap(q=>q.structures.filter(metroTrack));
  const trenchNeighbors=nearby.flatMap(q=>q.structures.filter(f=>f.height<0&&f.profile));
  const detailRuns:UnderpassVisualRun[]=[];
  const groundNodes=new Set(nearby.flatMap(q=>q.roads.flatMap(r=>r.nodeIds.filter(Boolean))));
  const portal=(f:ContextTile['structures'][number],edge:0|-1)=>{
   const node=f.nodeIds?.at(edge), a=f.profile?.at(edge);
   return a!==undefined&&Math.abs(a)<.025&&!!node&&groundNodes.has(node);
  };
  const concreteColors=new Map<number,T.Color>();
  const viaductFace=(a:P3,b:P3,c:P3,d:P3,value:number)=>{
   let color=concreteColors.get(value);if(!color){color=new T.Color(value);concreteColors.set(value,color);}
   quad(a,b,c,d,color);
  };
  const domlurRail=new T.Color(0x4e666e),capStone=new T.Color(0xb9b2a7),jointShade=new T.Color(0x535653),scupper=new T.Color(0x55564e),reflector=new T.Color(0xd7b15b);
  const localGrades=nearby.flatMap(q=>q.structures.filter(roadBridge));
  const railwayConflict=(x:number,z:number,pad:number,lo:number,hi:number)=>{
   if(hi<2.1)return false;
   for(const t of tracks)for(let i=1;i<t.points.length;i++){
    const a=t.points[i-1],b=t.points[i],r=pad+2.1;
    if(x<Math.min(a[0],b[0])-r||x>Math.max(a[0],b[0])+r||z<Math.min(a[1],b[1])-r||z>Math.max(a[1],b[1])+r)continue;
    const dx=b[0]-a[0],dz=b[1]-a[1],n=dx*dx+dz*dz;if(n<.01)continue;
    const u=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/n)),X=a[0]+u*dx,Z=a[1]+u*dz;
    if(Math.hypot(x-X,z-Z)>r)continue;
    const y=metroDeckHeight(t.id,X,Z,t.height);
    if(y>1.2&&lo<y+.30&&hi>y-.91)return true;
   }
   return false;
  };
  const clearVolume=(x:number,z:number,r:number,bottom:number,top:number,id:number)=>{
   if(!city||!city.insideCity(x,z)||(bottom<4.1&&city.isDrivable(x,z,-r)))return false;
   if(bottom<.20){
    for(const [ox,oz] of [[0,0],[r,0],[-r,0],[0,r],[0,-r]]){
     if(city.groundStatus(x+ox,z+oz)!=='loaded'||city.waterAt(x+ox,z+oz)||city.openTrenchAt(x+ox,z+oz)||
         city.contactMetro(x+ox,z+oz)||city.buildingAt(x+ox,z+oz,.2))return false;
    }
   }
   return !gradeHits(localGrades,x,z,r).some(h=>h.road.id!==id&&h.height>.14&&bottom<h.height+4&&top>h.height-.38)&&
    !railwayConflict(x,z,r,bottom,top);
  };
  const kr=drawKrPuramLandmark(t.id,viaductFace);
  let bentsDrawn=0,portalsDrawn=0,silkBents=0;
  const localSilk=t.structures.filter(silkBoardRoad);
  const silkEnvelope=localSilk.some(silkBoardHighRamp)?nearby.flatMap(q=>q.structures.filter(silkBoardRoad).map(r=>({
   ...r,profile:r.profile??r.points.map(([x])=>silkBoardDisplayHeight(r,x,r.height)),
  }))):[];
  if(localSilk.length)for(const p of t.metro){
   const cap=silkBoardCrosshead(p,localSilk);
   if(cap){cast(cap);silkBents++;}
  }
  const supportSolids:RoadSolid[]=[];
  for(const f of t.structures){
   if(metroTrack(f)){
    const n=drawMetroViaduct(f,metroDeckHeight,viaductFace,metroDeckNeighbors(f,tracks));
    if(n){metroWays.add(f.id);spanCount+=n;}
    continue;
   }
   const br=roadBridge(f);
   const positive=f.height>0,grade=f.profile;
   const silk=silkBoardRoad(f);
   const openRoad=positive&&f.kind==='road'&&f.motor===true;
   const roadColor=openRoad?new T.Color(roadFinish({kind:f.className}).color).lerp(asphalt,.41):asphalt;
   // Keep mapped motor underpasses visible even when source portals do
   // not provide a safe ride profile. The lane remains non-drivable.
   const sceneryUnderpass=!positive&&!grade&&f.motor&&!!f.name&&!!f.sourceTag&&!['layer','culvert','building_passage'].includes(f.sourceTag);
   if(!grade&&!positive&&!sceneryUnderpass)continue;
   const patterned=underpassRuns(f,trenchNeighbors);detailRuns.push(...patterned);
   const section=isHebbalMotorDeck(f), style=silk?'silk-ramp':flyoverStyle(f,section),finish=flyoverFinish(style);
   const fascia=new T.Color(finish.edge),footingShade=new T.Color(finish.soffit);
   const brSection=(height:number)=>{
    const base=bridgeSection(f.width*.5,height,section);
    const depth=(f.id===188340332||f.id===148319046)?.62:finish.depth;
    return {...base,web:f.width*.5*finish.web,bottom:-Math.min(depth,Math.max(0,height)*.90)};
   };
   const width=f.width/2, beginning=br&&portal(f,0), ending=br&&portal(f,-1);
   const frames=openRoad?deckEdgeFrames(f,localGrades):undefined;
   const seams=br?bridgeSeamNeighbors(f,localGrades):[];
   if(silkBoardHighRamp(f)){
    const visuals={...f,profile:f.points.map(([x])=>silkBoardDisplayHeight(f,x,f.height))};
    const solids=planRoadBents(visuals,'silk-ramp',(x,z,r,lo,hi)=>
     clearVolume(x,z,r,lo,hi,f.id)&&!gradeHits(silkEnvelope,x,z,r).some(h=>h.road.id!==f.id&&lo<h.height+4.1&&hi>h.height-1.3));
    for(const s of solids){cast(s);if(s.type==='cap'||s.type==='portal-cap')bentsDrawn++;}
   }
   if(br&&f.id!==188340332&&f.id!==148319046){
    const solids=planRoadBents({...f,startPortal:beginning,endPortal:ending},style,
     (x,z,r,lo,hi)=>preserveKrPuramRailClearance(f.id,x,z)&&clearVolume(x,z,r,lo,hi,f.id),style==='airport'?124:48);
    for(const s of solids){
     cast(s);supportSolids.push(s);
     if(s.type==='cap'||s.type==='portal-cap')bentsDrawn++;
     if(s.type==='portal-cap')portalsDrawn++;
    }
   }
   let distance=0;
   for(let i=1;i<f.points.length;i++){
    const a=f.points[i-1],b=f.points[i],dx=b[0]-a[0],dz=b[1]-a[1],n=Math.hypot(dx,dz);if(n<.05)continue;
    const fallback=sceneryUnderpass?Math.max(-4.2,f.height):f.height;
    const ny=grade?.[i-1]??silkBoardDisplayHeight(f,a[0],fallback),nz=grade?.[i]??silkBoardDisplayHeight(f,b[0],fallback);
    const start=distance;distance+=n;
    // Never place a support pillar in a mapped live lane. Steel/concrete
    // dimensions and spacing are visual approximations, not surveyed piers.
    if(positive&&f.kind==='rail'&&width>=2.4&&Math.min(ny,nz)>2.5){
     const candidate=Math.ceil((start+.001)/28)*28;
     if(candidate<distance){
      const u=(candidate-start)/n,cx=a[0]+dx*u,cz=a[1]+dz*u,cy=ny+(nz-ny)*u;
      if(clearVolume(cx,cz,1.0,0,cy-.35,f.id))support(cx,cz,cy,dx/n,dz/n);
     }
    }
    const at=(end:boolean,k:number,lift=0):P3=>{
     const c=end?b:a;
     const q=frames?deckEdgePoint(f,frames,end?i:i-1,k/width):[c[0]+dz*k/n,c[1]-dx*k/n];
     return [q[0],(end?nz:ny)+lift,q[1]];
    };
    const sample=(u:number,k:number,lift=0):P3=>{
     const A=at(false,k,lift),B=at(true,k,lift);
     return [A[0]+(B[0]-A[0])*u,A[1]+(B[1]-A[1])*u,A[2]+(B[2]-A[2])*u];
    };
    const deck=f.kind==='rail'?railbed:roadColor;
    quad(at(false,-width,.033),at(true,-width,.033),at(true,width,.033),at(false,width,.033),deck,f.kind==='road');
    if(!positive&&(grade||sceneryUnderpass)){
     const roof=underpassHasRoof(f,i);
     if(!patterned.length)for(const side of [-width,width]){
      quad(at(false,side),at(true,side),at(true,side,Math.max(.22,-nz+.22)),at(false,side,Math.max(.22,-ny+.22)),wall);
      quad(at(false,side-.12,Math.max(.22,-ny+.22)),at(true,side-.12,Math.max(.22,-nz+.22)),at(true,side+.12,Math.max(.22,-nz+.22)),at(false,side+.12,Math.max(.22,-ny+.22)),rails);
     }
     if(grade&&Math.min(ny,nz)<-.09&&!roof)openings.push({a,b,w:width+(patterned.length?.24:.08)});
    }else if(br){
     const from=brSection(ny),to=brSection(nz);
     for(const side of [-1,1]){
      const k=side*width, aEdge=at(false,k), bEdge=at(true,k);
      quad(aEdge,bEdge,at(true,side*to.web,to.bottom),at(false,side*from.web,from.bottom),fascia);
      if(from.parapet>.04||to.parapet>.04)for(const [begin,end] of bridgeParapetRuns(seams,aEdge,bEdge)){
       const mix=(a:number,b:number,u:number)=>a+(b-a)*u;
       const edgeHeight=(u:number)=>mix(from.parapet,to.parapet,u);
       const wallY=(u:number)=>edgeHeight(u)*(style==='domlur'?.36:1),cap=(u:number)=>mix(from.cap,to.cap,u);
       const inside=(u:number)=>sample(u,k,Math.max(0,wallY(u)-.095)+.034);
       const outer=(u:number)=>sample(u,k+side*cap(u),wallY(u)+.034);
       const base=(u:number)=>sample(u,k+side*cap(u),-.035);
       quad(sample(begin,k,.034),sample(end,k,.034),inside(end),inside(begin),silk?new T.Color(0x55504a):tone);
       quad(base(begin),base(end),outer(end),outer(begin),fascia);
       quad(inside(begin),inside(end),outer(end),outer(begin),capStone);
       // Close exposed barrier ends where a same-level branch joins.
       for(const u of [begin,end])if(u>0&&u<1)
        quad(sample(u,k,.034),base(u),outer(u),inside(u),fascia);
       if(silk&&Math.min(wallY(begin),wallY(end))>.4)for(const u of flyoverDetailStations(a,b,1.85)){
        const l=Math.max(begin,u-.32/n),r=Math.min(end,u+.32/n);
        if(r-l<.018)continue;
        const inset=k-side*.012;
        viaductFace(sample(l,inset,.09),sample(r,inset,.09),sample(r,inset,wallY(r)-.12),sample(l,inset,wallY(l)-.12),0xc39136);
       }
       if(style==='domlur'){
        // The Domlur curb carries open metal rails, not a full-height
        // expressway parapet. Keep rails outside the existing deck width.
        const railAt=(u:number)=>k+side*cap(u)*.65;
        for(const height of [.67,1]){
         const p=(u:number,lift:number)=>sample(u,railAt(u),.034+edgeHeight(u)*height+lift);
         quad(p(begin,-.026),p(end,-.026),p(end,.026),p(begin,.026),domlurRail);
        }
        if(Math.min(edgeHeight(begin),edgeHeight(end))>.4)for(const u of flyoverDetailStations(a,b,2.8)){
         const l=u-.035/n,r=u+.035/n;
         if(l<begin||r>end)continue;
         quad(sample(l,railAt(l),wallY(l)+.034),sample(r,railAt(r),wallY(r)+.034),
          sample(r,railAt(r),edgeHeight(r)+.06),sample(l,railAt(l),edgeHeight(l)+.06),domlurRail);
        }
       }
       if(Math.min(wallY(begin),wallY(end))>.555)for(const u of flyoverDetailStations(a,b,7.4)){
        const l=u-.116/n,r=u+.116/n,inner=k-side*.008;
        if(l<begin||r>end||r-l<.014)continue;
        quad(sample(l,inner,.43),sample(r,inner,.43),sample(r,inner,.49),sample(l,inner,.49),reflector);
        quad(sample(l,inner,.047),sample(r,inner,.047),sample(r,inner,.118),sample(l,inner,.118),scupper);
       }
      }
     }
     quad(at(false,-from.web,from.bottom),at(true,-to.web,to.bottom),at(true,to.web,to.bottom),at(false,from.web,from.bottom),footingShade);
     // Hairline transverse joints on the deck surface, independent of the
     // modeled stationary bearings. Never add physical bumps or gaps.
     if(Math.min(ny,nz)>1.1&&!krPuramCableSpan(f.id,(a[0]+b[0])/2,(a[1]+b[1])/2))for(const u of flyoverDetailStations(a,b,finish.span)){
      const l=Math.max(0,u-.045/n),r=Math.min(1,u+.045/n);
      const pt=(v:number,k:number)=>sample(v,k,.043);
      quad(pt(l,-width+.14),pt(r,-width+.14),pt(r,width-.14),pt(l,width-.14),jointShade);
     }
     const seam=beginning&&i===1?0:ending&&i===f.points.length-1?1:undefined;
     if(seam!==undefined&&n>.25){
      const delta=Math.min(.07/n,.24),u=seam?1-delta:0,v=seam?1:delta;
      const jb=(q:number,k:number)=>sample(q,k,.045);
      quad(jb(u,-width),jb(v,-width),jb(v,width),jb(u,width),jointShade);
     }
    }else if(openRoad){
     // Visual-only decks keep their actual packed alignment and independent
     // level. Structural fascia and edge protection don't open a route.
     const depth=silk?1.26:f.sourceTag==='viaduct'?1.04:.62;
     const bottom=silk?width*.56:width*.68;
     const top=silk?.88:f.width>8?.73:.47;
     const concrete=silk?0xaaa79e:finish.edge;
     for(const side of [-1,1]){
      const k=side*width;
      viaductFace(at(false,k),at(true,k),at(true,side*bottom,-depth),at(false,side*bottom,-depth),concrete);
      viaductFace(at(false,k,.033),at(true,k,.033),at(true,k,top),at(false,k,top),silk?0x55504a:finish.edge);
      viaductFace(at(false,k+side*.19,0),at(true,k+side*.19,0),at(true,k+side*.19,top),at(false,k+side*.19,top),concrete);
      viaductFace(at(false,k,top),at(true,k,top),at(true,k+side*.19,top),at(false,k+side*.19,top),silk?0xb0ada4:0xb4afa0);
      if(silk)for(const u of flyoverDetailStations(a,b,1.85)){
       const l=Math.max(0,u-.32/n),r=Math.min(1,u+.32/n),inset=k-side*.01;
       if(r-l<.018)continue;
       viaductFace(sample(l,inset,.09),sample(r,inset,.09),sample(r,inset,top-.12),sample(l,inset,top-.12),0xc39136);
      }
     }
     viaductFace(at(false,-bottom,-depth),at(true,-bottom,-depth),at(true,bottom,-depth),at(false,bottom,-depth),finish.soffit);
    }else{
     const parapet=f.kind==='rail'?.55:grade?.72:.38;
     for(const side of [-width,width]){
      quad(at(false,side,-.38),at(true,side,-.38),at(true,side,parapet),at(false,side,parapet),tone);
      quad(at(false,side-.14,parapet),at(true,side-.14,parapet),at(true,side+.14,parapet),at(false,side+.14,parapet),rails);
     }
     quad(at(false,width,-.38),at(true,width,-.38),at(true,-width,-.38),at(false,-width,-.38),tone);
    }
    if(f.kind==='rail')for(const side of [-.69,.69]){
     quad(at(false,side-.05,.08),at(true,side-.05,.08),at(true,side+.05,.08),at(false,side+.05,.08),rails);
    }
    if((grade||(openRoad&&!!f.lanes))&&f.width>=4.7){
     const mark=(offset:number,from:number,to:number)=>{
      const p=(u:number,o:number)=>sample(u,o,.055);
      const A=p(from,offset-.052),B=p(to,offset-.052),C=p(to,offset+.052),D=p(from,offset+.052);
      line.m.push(...A,...B,...C,...A,...C,...D);
     };
     for(const edge of [-width+.22,width-.22])mark(edge,0,1);
     const lanes=f.lanes&&f.width/f.lanes>=2.3?Math.min(6,f.lanes):!section&&f.width>=5.6?2:1;
     for(let l=1;l<lanes;l++)for(let p=Math.floor(start/8)*8;p<distance;p+=8){
      const m=Math.max(p,start),z=Math.min(p+3,distance);if(z-m>.14)mark(f.width*(l/lanes-.5),(m-start)/n,(z-start)/n);
     }
    }
   }
  }
  metroTiles.set(t.id,metroWays);metroSpans.set(t.id,spanCount);
  roadBentTiles.set(t.id,{bents:bentsDrawn,portals:portalsDrawn,trenchRuns:detailRuns.length,stays:kr.stays,silkBents,contact:flyoverSupportIndex(supportSolids)});
  if(detailRuns.length)addUnderpassVisuals(group,detailRuns);
 }
 function applyTerrainCuts(x:number,z:number){
  const near=[...cutTiles.values()].flat().map(c=>({c,d:Math.min(Math.hypot(c.a[0]-x,c.a[1]-z),Math.hypot(c.b[0]-x,c.b[1]-z))})).filter(c=>c.d<130).sort((a,b)=>a.d-b.d).slice(0,MAX_CUTS);
  cutCount.value=near.length;
  near.forEach(({c},i)=>{cuts[i].set(...c.a,...c.b);cutWidths[i]=c.w;});
 }
 const cleanStreet=(g:T.Group)=>{g.traverse(o=>{if(o instanceof T.InstancedMesh)o.dispose();else if(o instanceof T.Mesh){o.geometry.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])if(m!==surfaces&&m!==marking&&m!==concreteMaterial)m.dispose();}});g.removeFromParent();};

 function addDistrict(t:ContextTile){
  const group=new T.Group(),line={r:[] as number[],rc:[] as number[],m:[] as number[],s:[] as number[],sc:[] as number[]};
  const furniture:StreetFurniture={positions:[],colors:[]};
  addRoads(t.roads,()=>line,true);
  const flatQuad=(r:Point[],lift:number,color:T.Color)=>{
   for(const i of [0,1,2,0,2,3])line.r.push(r[i][0],lift,r[i][1]);
   roadColour(line.rc,color,6);
  };
  const joint=new T.Color(0x625f59),kerbLight=new T.Color(0xc6c5ba),kerbDark=new T.Color(0x343b3c),
    medianPaving=new T.Color(0x938c81),medianVerge=new T.Color(0x637049);
  const surfaceById=new Map(t.roads.map(r=>[r.id,r]));
  for(const {ring,roads} of t.form.junctions){
   const legs=roads.flatMap(id=>surfaceById.get(id)??[]);
   const color=legs.length?legs.reduce((p,r)=>p.add(new T.Color(roadFinish(r).color)),new T.Color(0,0,0)).multiplyScalar(.98/legs.length):joint;
   flatQuad(ring,.033,color);
  }
  for(const {ring} of t.form.medians){
   const width=Math.hypot(ring[3][0]-ring[0][0],ring[3][1]-ring[0][1]);
   flatQuad(ring,.237,width>1.42?medianVerge:medianPaving);
   medianFurniture(furniture,ring,'inferred');
   for(const [a,b] of [[ring[0],ring[1]],[ring[2],ring[3]]]){
    const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);if(length<.06)continue;
    // Anchor alternating faces to world distance, not to source segmentation.
    const axis=Math.abs(dx)>Math.abs(dz)?0:1, dir=b[axis]>a[axis]?1:-1;
    const steps=Math.max(1,Math.ceil(length/.9));
    for(let k=0;k<steps;k++){
     const u=k/steps,v=(k+1)/steps,x=a[0]+dx*u,z=a[1]+dz*u,X=a[0]+dx*v,Z=a[1]+dz*v;
     const color=Math.floor((Math.min(a[axis],b[axis])+length*(dir>0?u:1-v))/.85)%2===0?kerbLight:kerbDark;
     line.r.push(x,.033,z,X,.033,Z,X,.248,Z,x,.033,z,X,.248,Z,x,.248,z);roadColour(line.rc,color,6);
     strip(line.r,x,z,X,Z,Math.min(.095,width/6),0,.25);roadColour(line.rc,color,6);
    }
   }
  }
  for(const road of t.walk.filter(r=>!['footway','steps','pedestrian'].includes(r.kind)))for(let i=1;i<road.points.length;i++){
   const [a,z]=road.points[i-1],[b,w]=road.points[i];if(Math.hypot(b-a,w-z)<.16)continue;
   strip(line.r,a,z,b,w,.72,0,.018);roadColour(line.rc,pavement,6);
  }
  landscape(t.greens,0x526b43,.002,group);
  drawDecks(t,group,line);
  const humps=speedHumpGeometry(speedHumpsInTile(t.id));
  const stations=metroStationTileGeometry(t.bounds,(x,z)=>!city||!city.roads.has(tileKey(x,z,600))||city.isDrivable(x,z,-.35)||city.waterAt(x,z)||city.openTrenchAt(x,z));
  for(const n of stations.positions)line.s.push(n);
  for(const n of stations.colors)line.sc.push(n);
  addMetroStationSigns(group,stations.signs);
  const civic=civicExteriorTile(t.id,(x,z)=>city?.groundStatus(x,z)==='loaded'&&!city.isDrivable(x,z,-.64)&&!city.waterAt(x,z));
  if(civic.positions.length){
   group.add(mesh(civic.positions,concreteMaterial,civic.colors));
   addCivicExteriorSigns(group,civic.signs);
   group.userData.civic={roofs:civic.roofs,shells:civic.shells};
  }
  if(t.id===cubbonWoodlandTile){
   const grove=cubbonWoodlandTrees(t.id,world.greens,(x,z)=>
    !t.index.isDrivable(x,z,-1.2)&&!t.walkSurface(x,z,.65)&&!t.form.isJunction(x,z)&&!city?.waterAt(x,z));
   addCubbonWoodlandTrees(group,grove);
   group.userData.cubbonWoodland=grove.length;
  }
  const trees=hebbalCanopy(t.id);
  addTrees(group,trees);
  // Validate a platform board against any currently loaded motor/water data.
  const hebbal=hebbalFrontages(t.id,(x,z)=>t.index.isDrivable(x,z,-1.25)===false&&
   !t.form.isJunction(x,z)&&!city?.waterAt(x,z));
  if(hebbal.positions.length){
   group.add(mesh(hebbal.positions,concreteMaterial,hebbal.colors));
   addCivicExteriorSigns(group,hebbal.signs);
  }
  group.userData.hebbal=hebbal.buildings+hebbal.stationBoards+trees.length+(hebbal.positions.length>0?1:0);
  if(sahakaranagarTiles[t.id]){
   const local=sahakaranagarTile(t.id,heightAt,(x,z)=>!t.index.isDrivable(x,z,-.85)&&!t.form.isJunction(x,z)&&!city?.waterAt(x,z));
   addTrees(group,local.trees);
   if(local.positions.length)group.add(mesh(local.positions,concreteMaterial,local.colors));
   addCivicExteriorSigns(group,local.signs);
   group.userData.sahakaranagar={trees:local.trees.length,temple:local.temple,parks:local.parks,play:local.playgrounds};
  }
  if(kodigehalliTiles[t.id]){
   const local=kodigehalliTile(t.id,heightAt,
    (x,z)=>!t.index.isDrivable(x,z,-.3)&&!city?.waterAt(x,z),
    (x,z)=>t.index.isDrivable(x,z)&&!city?.waterAt(x,z));
   addTrees(group,local.trees);
   if(local.positions.length)group.add(mesh(local.positions,concreteMaterial,local.colors));
   addCivicExteriorSigns(group,local.signs);
   group.userData.kodigehalli={platforms:local.platforms,boards:local.signs.length/2,islands:local.islands,crossings:local.crossings,trees:local.trees.length};
  }
  if(t.id===flagPark.tile){
   const local=nationalFlagParkTile(t.id,(x,z)=>city?.citySurfaceAt(x,z,0,.75)?.height??heightAt(x,z),
    (x,z)=>!t.index.isDrivable(x,z,-.3)&&!t.form.isJunction(x,z)&&!city?.waterAt(x,z)&&!city?.openTrenchAt(x,z)&&city?.citySurfaceAt(x,z,0,.75)?.kind!=='road');
   if(local.stone.positions.length)group.add(mesh(local.stone.positions,concreteMaterial,local.stone.colors));
   if(local.cloth.positions.length)group.add(mesh(local.cloth.positions,new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.92,side:T.DoubleSide}),local.cloth.colors));
   group.userData.nationalFlagPark={fountains:local.fountains,masts:local.masts};
  }
  if(t.id===stPatrickGate.tile){
   const local=ashokNagarGateTile(t.id,heightAt,(x,z)=>!t.index.isDrivable(x,z,-.25)&&!t.form.isJunction(x,z)&&!city?.waterAt(x,z)&&!city?.openTrenchAt(x,z));
   if(local.positions.length)group.add(mesh(local.positions,concreteMaterial,local.colors));
   group.userData.stPatrickGate=local.gates;
  }
  if(palaceGroundTiles[t.id]||t.id==='-1_-5'){
   const local=palaceGroundTile(t.id,heightAt,(x,z)=>!t.index.isDrivable(x,z,-.3)&&!t.form.isJunction(x,z)&&!city?.waterAt(x,z));
   addTrees(group,local.trees);
   if(local.positions.length)group.add(mesh(local.positions,concreteMaterial,local.colors));
   addCivicExteriorSigns(group,local.signs);
   group.userData.palaceGrounds={palace:local.palace,trees:local.trees.length,walls:local.walls,gates:local.gates};
  }
  if(guttahalliTiles[t.id]){
   const local=guttahalliTile(t.id,heightAt,(x,z)=>!t.index.isDrivable(x,z,-.3)&&!t.form.isJunction(x,z)&&!city?.waterAt(x,z));
   addTrees(group,local.trees);
   if(local.positions.length)group.add(mesh(local.positions,concreteMaterial,local.colors));
   addCivicExteriorSigns(group,local.signs);
   group.userData.guttahalli={parks:local.parks+local.playgrounds,trees:local.trees.length,frontages:local.frontages,benches:local.benches,railSections:local.railSections,banyan:local.banyan};
  }
  if(windsorTrees[t.id]||t.id===windsorDetailTile){
   const local=windsorScenery(t.id,heightAt,(x,z)=>!t.index.isDrivable(x,z,-.45)&&!t.form.isJunction(x,z)&&!city?.waterAt(x,z));
   addTrees(group,local.trees);
   if(local.positions.length)group.add(mesh(local.positions,concreteMaterial,local.colors));
   addWindsorBridgeSigns(group,local.signs);
   group.userData.windsor={trees:local.trees.length,hotel:local.hotel,bridge:local.bridge,abutments:local.abutments,lion:local.lion};
  }
  if(golfClubTiles[t.id]){
   const local=golfClubScenery(t.id,heightAt,(x,z)=>!t.index.isDrivable(x,z,-.45)&&!t.form.isJunction(x,z)&&!city?.waterAt(x,z));
   if(local.ground.length)group.add(mesh(local.ground,surfaces,local.groundColors));
   if(local.positions.length)group.add(mesh(local.positions,concreteMaterial,local.colors));
   addTrees(group,local.trees);
   addGolfClubSigns(group,local.signs);
   group.userData.golfClub={areas:local.areas,flags:local.flags,edges:local.edges,trees:local.trees.length,shells:local.shells,boards:local.boards};
  }
  stationTiles.set(t.id,{bodies:stations.bodies,entrances:stations.entrances});
  if(humps.asphalt.length){
   const asphalt=new T.Color(0x53534d);
   for(const v of humps.asphalt)line.r.push(v);
   roadColour(line.rc,asphalt,humps.asphalt.length/3);
   for(const v of humps.paint)line.m.push(v);
  }
  for(const s of t.metro)metroFurniture({positions:line.s,colors:line.sc},s);
  if(line.s.length)group.add(mesh(line.s,concreteMaterial,line.sc));
  if(furniture.positions.length)group.add(mesh(furniture.positions,surfaces,furniture.colors));
  if(line.m.length)group.add(mesh(line.m,marking));
  if(line.r.length){const asphalt=mesh(line.r,surfaces,line.rc);asphalt.frustumCulled=false;group.add(asphalt);}
  scene.add(group);district.set(t.id,{tile:t,group});
 }
 function prepareShells(t:BuildingTile){
  const groups=new Map<string,ShellChunk>();
  for(const b of t.features){
   if(known.has(b.type+':'+b.id)||!b.rings[0]?.length||(b.type==='way'&&elevatedMetroStationWays.has(b.id)))continue;
   const [x,z]=b.rings[0][0];const id=tileKey(x,z,shellSize);let c=groups.get(id);
   if(!c){c={tile:t,bounds:tileBox(id,shellSize),features:[],batch:{b:[],c:[],styles:[]},at:0};groups.set(id,c);}
   c.features.push(b);
  }
  shellChunks.set(t.id,[...groups.values()]);
 }
 const hebbalWaterClock={value:0};
 const waterChunks=new Map<string,T.Group>();
 function buildWater(x:number,z:number,range:number){
  if(!city)return;
  for(const [id,group] of waterChunks){
   const b=city.waterGroups.get(id)?.bounds;
   if(!b||boxDistance(x,z,b)>range+230){cleanStreet(group);waterChunks.delete(id);}
  }
  for(const [id,t] of city.waterGroups)if(!waterChunks.has(id)&&boxDistance(x,z,t.bounds)<range+190){
   const group=new T.Group(),lake=t.shapes.filter(s=>s.sourceId===hebbalLakeSource);
   if(lake.length){
    landscape(t.shapes.filter(s=>s.sourceId!==hebbalLakeSource),0x376b74,.027,group);
    landscape(lake,0x486970,.027,group,hebbalWaterMaterial(hebbalWaterClock));
    const islands=hebbalIslands.map((r,id)=>({id,kind:'green',rings:[r]}));
    landscape(islands,0x48553a,.006,group);
    group.userData.hebbalLake=true;
   }else landscape(t.shapes,0x376b74,.027,group);
   scene.add(group);waterChunks.set(id,group);
  }
 }
 function buildCity(x:number,z:number,range:number){
  if(!city)return;
  for(const [id,sector] of district)if(!city.roads.has(id)){cleanStreet(sector.group);district.delete(id);cutTiles.delete(id);metroTiles.delete(id);metroSpans.delete(id);roadBentTiles.delete(id);stationTiles.delete(id);}
  const candidates=[...city.roads.values()].filter(t=>!district.has(t.id)&&boxDistance(x,z,t.bounds)<=range+100).sort((a,b)=>boxDistance(x,z,a.bounds)-boxDistance(x,z,b.bounds));
  if(candidates[0]){if(benchmark)benchmark.measure('street.mesh',()=>addDistrict(candidates[0]));else addDistrict(candidates[0]);}
  for(const g of district.values())g.group.visible=boxDistance(x,z,g.tile.bounds)<=range+150;
  for(const [id,d] of detailedTiles)if(!city.details.has(id)){cleanStreet(d.group);detailedTiles.delete(id);}
  const pendingDetails=[...city.details.keys()].filter(id=>!detailedTiles.has(id)&&boxDistance(x,z,tileBox(id,600))<range+60&&[...district.values()].some(d=>boxDistance(x,z,d.tile.bounds)<range)).sort((a,b)=>boxDistance(x,z,tileBox(a,600))-boxDistance(x,z,tileBox(b,600)));
  if(pendingDetails[0]){if(benchmark)benchmark.measure('detail.mesh',()=>detailMeshes(pendingDetails[0]));else detailMeshes(pendingDetails[0]);}
  let crossings=0,footpaths=0,barriers=0;
  for(const [id,d] of detailedTiles){
   d.group.visible=boxDistance(x,z,tileBox(id,600))<=range+48;
   if(d.group.visible){crossings+=d.counts.zebra??0;footpaths+=d.counts.footpath??0;for(const key of ['kerb','jersey_barrier','guard_rail','bollard','median'])barriers+=d.counts[key]??0;}
  }
  canvas.dataset.cityCrossings=String(crossings);canvas.dataset.cityFootpaths=String(footpaths);canvas.dataset.cityDividers=String(barriers+[...district.values()].reduce((n,d)=>n+d.tile.form.medians.length,0));
  const cubbonWoodland=district.get(cubbonWoodlandTile)?.group;
  canvas.dataset.cubbonWoodlandTrees=String(cubbonWoodland?.visible?cubbonWoodland.userData.cubbonWoodland??0:0);
  const flagParkGroup=district.get(flagPark.tile)?.group;
  canvas.dataset.nationalFlagFountains=String(flagParkGroup?.visible?flagParkGroup.userData.nationalFlagPark?.fountains??0:0);
  canvas.dataset.nationalFlagMasts=String(flagParkGroup?.visible?flagParkGroup.userData.nationalFlagPark?.masts??0:0);
  const patrick=district.get(stPatrickGate.tile)?.group;
  canvas.dataset.stPatrickGate=String(patrick?.visible?patrick.userData.stPatrickGate??0:0);
  const palace=[...district.values()].filter(d=>d.group.visible&&d.group.userData.palaceGrounds).map(d=>d.group.userData.palaceGrounds);
  canvas.dataset.palaceExterior=String(palace.reduce((n,d)=>n+d.palace,0));
  canvas.dataset.palaceGroundTrees=String(palace.reduce((n,d)=>n+d.trees,0));
  canvas.dataset.palaceGroundGates=String(palace.reduce((n,d)=>n+d.gates,0));
  canvas.dataset.palaceGroundWallSegments=String(palace.reduce((n,d)=>n+d.walls,0));
  const gutta=[...district.values()].filter(d=>d.group.visible&&d.group.userData.guttahalli).map(d=>d.group.userData.guttahalli);
  for(const name of ['parks','trees','frontages','benches','railSections','banyan'] as const)
   canvas.dataset['guttahalli'+name[0].toUpperCase()+name.slice(1)]=String(gutta.reduce((n,d)=>n+d[name],0));
  const windsor=[...district.values()].filter(d=>d.group.visible&&d.group.userData.windsor).map(d=>d.group.userData.windsor);
  for(const name of ['trees','hotel','bridge','abutments','lion'] as const)
   canvas.dataset['windsor'+name[0].toUpperCase()+name.slice(1)]=String(windsor.reduce((n,d)=>n+d[name],0));
  const golf=[...district.values()].filter(d=>d.group.visible&&d.group.userData.golfClub).map(d=>d.group.userData.golfClub);
  for(const name of ['areas','flags','edges','trees','shells','boards'] as const)
   canvas.dataset['golfClub'+name[0].toUpperCase()+name.slice(1)]=String(golf.reduce((n,d)=>n+d[name],0));
  const saha=[...district.values()].filter(d=>d.group.visible&&d.group.userData.sahakaranagar).map(d=>d.group.userData.sahakaranagar);
  canvas.dataset.sahakaranagarTrees=String(saha.reduce((n,d)=>n+d.trees,0));
  canvas.dataset.sahakaranagarTemple=String(saha.reduce((n,d)=>n+d.temple,0));
  canvas.dataset.sahakaranagarParkPieces=String(saha.reduce((n,d)=>n+d.parks+d.play,0));
  const activeStations=[...stationTiles].filter(([id])=>district.get(id)?.group.visible).map(([,s])=>s);
  canvas.dataset.cityMetroStations=String(activeStations.reduce((sum,s)=>sum+s.bodies,0));
  const civics=[...district.values()].filter(d=>d.group.visible).map(d=>d.group.userData.civic as {roofs:number;shells:number}|undefined);
  const kg=Object.keys(kodigehalliTiles).map(id=>district.get(id)?.group)
   .filter(g=>g?.visible&&g.userData.kodigehalli).map(g=>g!.userData.kodigehalli);
  canvas.dataset.kodigehalliPlatforms=String(kg.reduce((n,d)=>n+d.platforms,0));
  canvas.dataset.kodigehalliBoards=String(kg.reduce((n,d)=>n+d.boards,0));
  canvas.dataset.kodigehalliCrossings=String(kg.reduce((n,d)=>n+d.crossings,0));
  canvas.dataset.kodigehalliRefuges=String(kg.reduce((n,d)=>n+d.islands,0));
  canvas.dataset.kodigehalliParkTrees=String(kg.reduce((n,d)=>n+d.trees,0));
  canvas.dataset.hebbalScenery=String([...district.values()].filter(d=>d.group.visible).reduce((n,d)=>n+(d.group.userData.hebbal??0),0));
  canvas.dataset.hebbalLakeDetail=String([...waterChunks.values()].some(g=>g.userData.hebbalLake));
  canvas.dataset.cityCivicRoofs=String(civics.reduce((sum,s)=>sum+(s?.roofs??0),0));
  canvas.dataset.cityCivicExteriors=String(civics.reduce((sum,s)=>sum+(s?.shells??0),0));
  canvas.dataset.cityMetroEntrances=String(activeStations.reduce((sum,s)=>sum+s.entrances,0));
  canvas.dataset.cityJunctions=String([...district.values()].reduce((n,d)=>n+d.tile.form.junctions.length,0));
  canvas.dataset.metroPiers=String([...district.values()].reduce((n,d)=>n+d.tile.metro.reduce((a,p)=>a+p.columns.length,0),0));
  const supportCounts=[...roadBentTiles].filter(([id])=>district.get(id)?.group.visible).map(([,k])=>k);
  canvas.dataset.flyoverBents=String(supportCounts.reduce((n,x)=>n+x.bents,0));
  canvas.dataset.krPuramStays=String(supportCounts.reduce((n,x)=>n+x.stays,0));
  canvas.dataset.silkBoardSharedBents=String(supportCounts.reduce((n,x)=>n+x.silkBents,0));
  canvas.dataset.flyoverPortalBents=String(supportCounts.reduce((n,x)=>n+x.portals,0));
  canvas.dataset.underpassDetailRuns=String(supportCounts.reduce((n,x)=>n+x.trenchRuns,0));
  canvas.dataset.metroDeckSpans=String([...metroSpans].reduce((n,[id,m])=>n+(district.get(id)?.group.visible?m:0),0));
  canvas.dataset.mappedMetroPiers=String([...district.values()].reduce((n,d)=>n+d.tile.metro.filter(p=>p.source==='mapped-pier').length,0));
  applyTerrainCuts(x,z);
  for(const [id,chunks] of shellChunks)if(!city.buildings.has(id)){for(const c of chunks){c.m?.geometry.dispose();c.m?.removeFromParent();}shellChunks.delete(id);}
  for(const t of city.buildings.values())if(!shellChunks.has(t.id)){if(benchmark)benchmark.measure('buildings.prepareMesh',()=>prepareShells(t));else prepareShells(t);break;}
  const chunks=[...shellChunks.values()].flat().map(c=>({c,d:boxDistance(x,z,c.bounds)})).sort((a,b)=>a.d-b.d);
  const deadline=performance.now()+3.2,meshStarted=benchmark?performance.now():0;let work=0,rendered=0;
  for(const {c,d} of chunks){
   if(c.m){if(d>range+315){c.m.removeFromParent();c.m.geometry.dispose();c.m=undefined;c.at=0;}else{c.m.visible=d<=range;if(c.m.visible)rendered+=c.features.length;}continue;}
   if(d>range+30||work>=100||performance.now()>deadline)continue;
   while(c.at<c.features.length&&work<100&&performance.now()<deadline){
    const b=c.features[c.at++];work++;
    addBuilding({id:b.id,sourceType:b.type,height:b.h,minHeight:b.base,
     heightBasis:b.basis==='tag'?'Sourced':b.basis==='levels'?'Derived':'Estimated',part:b.part,
     roofShape:b.roof,roofHeight:b.roofHeight,wallMaterial:b.material,wallColour:b.colour,rings:b.rings},c.batch);
   }
   if(c.at===c.features.length){c.m=mesh(c.batch.b,buildings,c.batch.c,c.batch.styles);c.m.userData.mayoHallFacade=c.batch.mayoHall===true;c.m.userData.evaMallFacade=c.batch.evaMall===true;c.m.userData.stPatrickChurchFacade=c.batch.stPatrickChurch===true;c.m.userData.garudaMallFacade=c.batch.garudaMall===true;c.m.userData.marksquareSouthFacade=c.batch.marksquareSouth===true;c.m.userData.marksquareNorthFacade=c.batch.marksquareNorth===true;c.m.userData.umiyaLandmarkFacade=c.batch.umiyaLandmark===true;c.m.userData.stMarksCathedral=c.batch.stMarksCathedral===true;c.m.userData.childrensLibrary=c.batch.childrensLibrary===true;if(c.batch.prestigeMinskFacades)c.m.userData.prestigeMinskFacades=c.batch.prestigeMinskFacades;c.m.userData.visvesvarayaTower=c.batch.visvesvarayaTower===true;c.m.userData.fatimaBlock=c.batch.fatimaBlock===true;c.m.userData.shantinagarTtmc=c.batch.shantinagarTtmc===true;c.m.userData.shantinagarBmtcHq=c.batch.shantinagarBmtcHq===true;c.m.userData.shantinagarBmtcEast=c.batch.shantinagarBmtcEast===true;c.m.userData.gopalanArcade=c.batch.gopalanArcade===true;c.m.userData.gopalanArcadeEast=c.batch.gopalanArcadeEast===true;c.m.userData.royalMeenakshi=c.batch.royalMeenakshi===true;c.m.userData.royalMeenakshiWest=c.batch.royalMeenakshiWest===true;c.m.userData.narayanaNethralaya=c.batch.narayanaNethralaya===true;c.m.userData.parsecJayanagar=c.batch.parsecJayanagar===true;c.batch={b:[],c:[],styles:[]};scene.add(c.m);c.m.visible=d<=range;if(c.m.visible)rendered+=c.features.length;}
  }
  if(benchmark&&work){benchmark.sample('buildings.meshBatch',performance.now()-meshStarted);benchmark.count('buildings.meshedFeatures',work);}
  canvas.dataset.mayoHallFacade=String(chunks.some(({c})=>c.m?.visible&&c.m.userData.mayoHallFacade));
  canvas.dataset.evaMallFacade=String(!!evaMallBaseCell?.g?.visible||chunks.some(({c})=>c.m?.visible&&c.m.userData.evaMallFacade));
  canvas.dataset.stPatrickChurchFacade=String(!!stPatrickChurchBaseCell?.g?.visible||chunks.some(({c})=>c.m?.visible&&c.m.userData.stPatrickChurchFacade));
  canvas.dataset.garudaMallFacade=String(chunks.some(({c})=>c.m?.visible&&c.m.userData.garudaMallFacade));
  canvas.dataset.marksquareSouthFacade=String(!!marksquareSouthBaseCell?.g?.visible||chunks.some(({c})=>c.m?.visible&&c.m.userData.marksquareSouthFacade));
  canvas.dataset.marksquareNorthFacade=String(!!marksquareNorthBaseCell?.g?.visible||chunks.some(({c})=>c.m?.visible&&c.m.userData.marksquareNorthFacade));
  canvas.dataset.umiyaLandmarkFacade=String(!!umiyaLandmarkBaseCell?.g?.visible||chunks.some(({c})=>c.m?.visible&&c.m.userData.umiyaLandmarkFacade));
  canvas.dataset.stMarksCathedral=String(!!stMarksCathedralBaseCell?.g?.visible||chunks.some(({c})=>c.m?.visible&&c.m.userData.stMarksCathedral));
  canvas.dataset.childrensLibrary=String(!!childrensLibraryBaseCell?.g?.visible||chunks.some(({c})=>c.m?.visible&&c.m.userData.childrensLibrary));
  // No extra per-frame landmark collection in distant city districts.
  if(Math.abs(x-177)<range+150&&Math.abs(z+1166)<range+150){
   const minskIds=new Set([...minskBaseCells].filter(([,c])=>c.g?.visible).map(([id])=>id));
   let vvVisible=false;
   for(const {c} of chunks)if(c.m?.visible){
    if(c.m.userData.prestigeMinskFacades)for(const id of c.m.userData.prestigeMinskFacades)minskIds.add(id);
    if(c.m.userData.visvesvarayaTower)vvVisible=true;
   }
   canvas.dataset.prestigeMinskFacades=String(minskIds.size);
   canvas.dataset.visvesvarayaTower=String(vvVisible);
  }else{
   if(canvas.dataset.prestigeMinskFacades!=='0')canvas.dataset.prestigeMinskFacades='0';
   if(canvas.dataset.visvesvarayaTower!=='false')canvas.dataset.visvesvarayaTower='false';
  }
  if(Math.abs(x+653)<range+80&&Math.abs(z+2464)<range+80){
   canvas.dataset.fatimaBlock=String(chunks.some(({c})=>c.m?.visible&&c.m.userData.fatimaBlock));
  }else if(canvas.dataset.fatimaBlock!=='false')canvas.dataset.fatimaBlock='false';
  if(Math.abs(x-47)<range+120&&Math.abs(z-10778)<range+120){
   canvas.dataset.narayanaNethralaya=String(chunks.some(({c})=>c.m?.visible&&c.m.userData.narayanaNethralaya));
  }else if(canvas.dataset.narayanaNethralaya!=='false')canvas.dataset.narayanaNethralaya='false';
  if(Math.abs(x+1666)<range+120&&Math.abs(z-4916)<range+120){
   canvas.dataset.parsecJayanagar=String(chunks.some(({c})=>c.m?.visible&&c.m.userData.parsecJayanagar));
  }else if(canvas.dataset.parsecJayanagar!=='false')canvas.dataset.parsecJayanagar='false';
  if(Math.abs(x-100)<range+120&&Math.abs(z-10620)<range+120){
   canvas.dataset.royalMeenakshi=String(chunks.some(({c})=>c.m?.visible&&c.m.userData.royalMeenakshi));
   canvas.dataset.royalMeenakshiWest=String(chunks.some(({c})=>c.m?.visible&&c.m.userData.royalMeenakshiWest));
  }else{
   if(canvas.dataset.royalMeenakshi!=='false')canvas.dataset.royalMeenakshi='false';
   if(canvas.dataset.royalMeenakshiWest!=='false')canvas.dataset.royalMeenakshiWest='false';
  }
  if(Math.abs(x+8325)<range+120&&Math.abs(z-3950)<range+120){
   canvas.dataset.gopalanArcade=String(chunks.some(({c})=>c.m?.visible&&c.m.userData.gopalanArcade));
   canvas.dataset.gopalanArcadeEast=String(chunks.some(({c})=>c.m?.visible&&c.m.userData.gopalanArcadeEast));
  }else{
   if(canvas.dataset.gopalanArcade!=='false')canvas.dataset.gopalanArcade='false';
   if(canvas.dataset.gopalanArcadeEast!=='false')canvas.dataset.gopalanArcadeEast='false';
  }
  if(Math.abs(x+215)<range+100&&Math.abs(z-1850)<range+100){
   let ttmcVisible=false,bmtcHqVisible=false,bmtcEastVisible=false;
   for(const {c} of chunks)if(c.m?.visible){
    if(c.m.userData.shantinagarTtmc)ttmcVisible=true;
    if(c.m.userData.shantinagarBmtcHq)bmtcHqVisible=true;
    if(c.m.userData.shantinagarBmtcEast)bmtcEastVisible=true;
   }
   canvas.dataset.shantinagarTtmc=String(ttmcVisible);
   canvas.dataset.shantinagarBmtcHq=String(bmtcHqVisible);
   canvas.dataset.shantinagarBmtcEast=String(bmtcEastVisible);
  }else{
   if(canvas.dataset.shantinagarTtmc!=='false')canvas.dataset.shantinagarTtmc='false';
   if(canvas.dataset.shantinagarBmtcHq!=='false')canvas.dataset.shantinagarBmtcHq='false';
   if(canvas.dataset.shantinagarBmtcEast!=='false')canvas.dataset.shantinagarBmtcEast='false';
  }
  if(canvas.dataset.cityBuildings!==String(rendered))canvas.dataset.cityBuildings=String(rendered);
  if(canvas.dataset.cityRoadTiles!==String(district.size))canvas.dataset.cityRoadTiles=String(district.size);
  canvas.dataset.citySpeedHumps=String([...district.keys()].reduce((n,id)=>n+speedHumpsInTile(id).length,0));
 }
 // Called only after draw() has switched focus back to the rider. The
 // normal bounded streamer restores warm tiles or fetches cold ones, and
 // buildCity incrementally rebuilds the matching GPU geometry. Never use
 // distant inspector meshes or counts as evidence that the ride is ready.
 function riderWorldStatus(p:BikePose):RideWorldStatus{
  if(!city)return 'loaded';
  const {x,z}=p,y=p.y-.82,surface=city.citySurfaceAt(x,z,y),height=surface?.height??y;
  const ground=!surface?.grade&&Math.abs(height)<=.48;
  const coverage=riderDataStatus(city,p);
  if(coverage!=='loaded')return coverage;
  // Road/support collision meshes are built one district per frame. Wait
  // for each collision-relevant local road rather than the first distant mesh.
  if([...city.roads.values()].some(t=>boxDistance(x,z,t.bounds)<=LOCAL_ROAD_MARGIN&&!district.get(t.id)?.group.visible))return 'loading';
  if(ground&&[...city.details.keys()].some(id=>boxDistance(x,z,tileBox(id,600))<=COLLISION_DETAIL_MARGIN&&!detailedTiles.get(id)?.group.visible))return 'loading';
  if(height>-.85&&[...city.buildings.values()].some(t=>boxDistance(x,z,t.bounds)<=COLLISION_BUILDING_MARGIN&&
   (!shellChunks.has(t.id)||shellChunks.get(t.id)!.some(c=>boxDistance(x,z,c.bounds)<=LOCAL_ROAD_MARGIN&&!c.m?.visible))))return 'loading';
  return 'loaded';
 }
 function cityMap(x:number,z:number){
  if(!city)return undefined;
  const r=180,local=[...city.roads.values()].filter(t=>boxDistance(x,z,t.bounds)<r+65);
  const outlines=[...shellChunks.values()].flatMap(cs=>cs.filter(c=>c.m&&boxDistance(x,z,c.bounds)<r).flatMap(c=>c.features.map(b=>({id:b.id,rings:b.rings,height:b.h,heightBasis:(b.basis==='tag'?'Sourced':'Estimated') as 'Sourced'|'Estimated'}))));
  return {roads:local.flatMap(t=>t.roads),signals:local.flatMap(t=>t.signals),structures:local.flatMap(t=>t.structures),outlines};
 }
 const bike=createPlayerMotorcycle();scene.add(bike.root);const camGoal=new T.Vector3(),look=new T.Vector3(),desired=new T.Vector3();
 let lookAtBuilding:{x:number;z:number;distance:number;peak:number;yaw:number;street:boolean;fov?:number}|null=null;
 function viewBuilding(id:number|null,approach?:{x:number;z:number}) {
  if(id===null){lookAtBuilding=null;return true;}
  if(city&&id===parsecJayanagarId){
   // Camera only: on the public-road side of the observed museum frontage.
   lookAtBuilding={x:-1666.55,z:4915.75,distance:12,peak:7,yaw:0,street:true,fov:61};
   return true;
  }
  if(city&&id===narayanaNethralayaId){
   // Camera is on the building-facing side of the real Pink Line tracks.
   lookAtBuilding={x:46.95,z:10778.45,distance:17,peak:16.45,yaw:-1.804,street:true,fov:100};
   return true;
  }
  if(city&&id===royalMeenakshiId){
   // Only the new ride start alongside this separate western wing
   // selects this view. The original curved-front start stays unchanged.
   if(approach&&approach.x>22&&approach.x<55&&approach.z>10644&&approach.z<10680){
    lookAtBuilding={x:80,z:10658,distance:19,peak:18.6,yaw:-Math.PI/2,street:true,fov:82};
    return true;
   }
   // The mapped Pink Line tracks lie west of this camera (x≈50–56).
   // Frame only the new exterior inspection from the mall-facing side;
   // the viaduct and all riding cameras remain unchanged.
   lookAtBuilding={x:97,z:10622,distance:33,peak:20.18,yaw:-1.95,street:true,fov:70};
   return true;
  }
  if(city&&id===gopalanArcadeId){
   // Select this side only when the rider is on/near the adjacent east
   // corridor; the independently verified Mysore Road view is unchanged.
   if(approach&&approach.x>-8314&&approach.x<-8225&&approach.z>3984&&approach.z<4085){
    lookAtBuilding={x:-8315.6,z:4022,distance:25.6,peak:18.1,yaw:Math.PI/2,street:true,fov:70};
    return true;
   }
   // The mapped elevated metro tracks run at z≈3922–3926. Place only
   // this inspection camera on the mall-facing side of the viaduct,
   // with a wider lens rather than hiding or moving the real structure.
   lookAtBuilding={x:-8323,z:3949,distance:17,peak:18.1,yaw:Math.PI,street:true,fov:96};
   return true;
  }
  if(city&&id===shantinagarBmtcHqId){
   lookAtBuilding={x:-232,z:1836,distance:36,peak:21.7,yaw:2.92,street:true};
   return true;
  }
  if(city&&id===shantinagarTtmcId){
   lookAtBuilding={x:-197,z:1867,distance:42,peak:18.6,yaw:-3.0,street:true};
   return true;
  }
  // This verified source is in the citywide packed data, not the bundled
  // pilot world. Only the explicitly registered city view is available.
  if(city&&id===fatimaBlockId){
   lookAtBuilding={x:-652.7,z:-2464,distance:28,peak:15.5,yaw:.20,street:true};
   return true;
  }
  const shell=world.buildings.find(b=>b.id===id&&!b.part);
  const parts=mappedParts.filter(b=>b.parentId===id);
  const footprint=shell?[shell]:parts;if(!footprint.length)return false;
  const points=footprint.flatMap(b=>b.rings[0]??[]);if(!points.length)return false;
  const xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
  const loX=Math.min(...xs),hiX=Math.max(...xs),loZ=Math.min(...zs),hiZ=Math.max(...zs);
  const x=(loX+hiX)/2,z=(loZ+hiZ)/2,l=Math.hypot(hiX-loX,hiZ-loZ);
  const yaw=({5284317:.88,52032473:2.23,1124083558:2.19,52058543:1.58,446900:.48,3366845:.60,372861582:1.40,373431282:1.40,208745480:-.72} as Record<number,number>)[id]??1.08;
  const peak=Math.max(...[...footprint,...parts].map(b=>(b.id===gpoId||b.parentId===gpoId?gpoRenderHeights(b):libraryExteriorDimensions(b)).height));
  if(city&&id===1113115280){
   // The four mapped volumes share one public-facing visual composition.
   // Inspect the whole complex from the Cubbon Road side without relocating the rider.
   lookAtBuilding={x:177,z:-1166,distance:120,peak:59,yaw:.52,street:true};
   return true;
  }
  // This long rectangle is entered from its short east end via the mapped
  // pedestrian approach. Keep the ride inspection on that elevation only.
  if(city&&id===52059624){
   lookAtBuilding={x:hiX-.6,z,distance:13.8,peak,yaw:Math.PI/2,street:true};
   return true;
  }
  if(hasLandmarkFacade(id)){
   const front=landmarkFronts[id],dx=Math.sin(front.yaw),dz=Math.cos(front.yaw);
   // Aim from the street-side elevation; both buildings face the same
   // avenue from opposing sides. Keep portrait views legible without
   // having to back the camera through the opposite building.
   lookAtBuilding={x:x+dx*front.target,z:z+dz*front.target,distance:front.distance,peak,yaw:front.yaw,street:true};
  }else lookAtBuilding={x,z,distance:Math.max(l*.83,28),peak,yaw,street:false};
  return true;
 }
 let prevMode=-1, ticks=0, detail=500, density=software?11:20;const groupLimit=36;
 const toClean=new Set<T.Material>();
 function addTrees(g:T.Group, trees:Tree[]){
    if(!trees.length)return;
    const trunk=new T.InstancedMesh(trunkGeometry,trunkMaterial,trees.length), crown=new T.InstancedMesh(crownGeometry,crownMaterial,trees.length);
    trees.forEach(([x,z,h,color],i)=>{
      const y=heightAt(x,z);
      treeObject.position.set(x,y+h*.21,z);treeObject.scale.set(h*.26,h*.43,h*.26);treeObject.updateMatrix();trunk.setMatrixAt(i,treeObject.matrix);
      treeObject.position.set(x,y+h*.64,z);treeObject.scale.set(h*.40,h*.41,h*.33);treeObject.rotation.y=i*1.3;treeObject.updateMatrix();crown.setMatrixAt(i,treeObject.matrix);crown.setColorAt(i,treeColors[color]);
    });
    g.add(trunk,crown);
 }
 // One stem/branch batch and one crown batch for the two source parcels.
 // Wider lobed silhouettes and tapered branches better match the December
 // broadleaf canopy, without changing the existing tree art elsewhere.
 function addCubbonWoodlandTrees(g:T.Group,trees:Tree[]){
  if(!trees.length)return;
  const parts=trees.map(t=>({tree:t,...cubbonTreeParts(t)}));
  const stems=new T.InstancedMesh(trunkGeometry,trunkMaterial,parts.reduce((n,p)=>n+p.limbs.length,0));
  const crowns=new T.InstancedMesh(crownGeometry,crownMaterial,parts.reduce((n,p)=>n+p.crowns.length,0));
  const up=new T.Vector3(0,1,0),axis=new T.Vector3();
  let a=0,b=0;
  for(const {tree:[x,z],limbs,crowns:foliage} of parts){
   const y=heightAt(x,z);
   for(const {from:f,to:t,radiusScale:r} of limbs){
    axis.set(t[0]-f[0],t[1]-f[1],t[2]-f[2]);const length=axis.length();
    treeObject.position.set(x+(f[0]+t[0])/2,y+(f[1]+t[1])/2,z+(f[2]+t[2])/2);
    treeObject.quaternion.setFromUnitVectors(up,axis.normalize());
    treeObject.scale.set(r,length,r);treeObject.updateMatrix();stems.setMatrixAt(a++,treeObject.matrix);
   }
   for(const {at:p,scale,yaw,color} of foliage){
    treeObject.position.set(x+p[0],y+p[1],z+p[2]);treeObject.rotation.set(0,yaw,0);
    treeObject.scale.set(...scale);treeObject.updateMatrix();crowns.setMatrixAt(b,treeObject.matrix);crowns.setColorAt(b++,treeColors[color]);
   }
  }
  // Keep the reusable object in its original neutral orientation before
  // the ordinary, single-crown park instances are built.
  treeObject.rotation.set(0,0,0);
  g.add(stems,crowns);
 }
 function disposeChunk(g:T.Group){g.traverse(o=>{if(o instanceof T.InstancedMesh)o.dispose();else if(o instanceof T.Mesh)o.geometry.dispose();});}
 let trafficQuality:TrafficQuality='Auto';
 function setQuality(preset:string,constrained=false){if(constrained&&preset==='Auto')preset='Low';trafficQuality=preset==='High'?'High':preset==='Low'?'Low':'Auto';density=software?(preset==='Low'?7:11):preset==='Low'?9:preset==='High'?24:18;const factor=preset==='Low'?.75:preset==='High'?1.35:1;renderer.setPixelRatio(Math.min(software?(preset==='High'?.78:.58):preset==='High'?1.6:1.2,devicePixelRatio*factor));detail=software?Math.min(410,preset==='Low'?300:410):preset==='Low'?320:preset==='High'?690:500;resize();}
 function resize(){const {width,height}=canvas.getBoundingClientRect();renderer.setSize(Math.max(1,Math.floor(width)),Math.max(1,Math.floor(height)),false);camera.aspect=width/Math.max(1,height);camera.updateProjectionMatrix();}
 const obs=new ResizeObserver(resize);obs.observe(canvas);setQuality('Auto');
 let weather='Live',lighting=getRideLighting('Live'),sky=new T.Color(), clockUpdated=0, tunnelMix=0;
 let liveWeather:LiveWeather|undefined, cloudDensity=0, rainClock=0, rainStrength=0;
 const drops=software?74:170,rainGeo=new T.BufferGeometry(),rainVertices=new Float32Array(drops*6);
 const rainAttr=new T.BufferAttribute(rainVertices,3).setUsage(T.DynamicDrawUsage);
 rainGeo.setAttribute('position',rainAttr);
 const rainMaterial=new T.LineBasicMaterial({color:0xb8d5e2,opacity:.32,transparent:true,depthWrite:false});
 const rainLines=new T.LineSegments(rainGeo,rainMaterial);scene.add(rainLines);
 rainLines.visible=false;rainLines.frustumCulled=false;
 const jitter=(i:number)=>{const s=Math.sin(i*91.417)*32768;return s-Math.floor(s);};
 function drawRain(x:number,y:number,z:number,dt:number,covered:boolean){
  rainLines.visible=!covered&&rainStrength>.06;
  if(!rainLines.visible)return;
  rainClock+=dt;
  const wind=weather==='Live'?(liveWeather?.windKph??0):12, drift=Math.min(1.4,wind/21);
  const bearing=(weather==='Live'?(liveWeather?.windDirectionDeg??270):270)*Math.PI/180;
  const driftX=-Math.sin(bearing)*drift*.45,driftZ=Math.cos(bearing)*drift*.45;
  const count=Math.min(drops,Math.round(drops*(.27+.73*rainStrength)));
  rainGeo.setDrawRange(0,count*2);
  for(let i=0;i<count;i++){
   const j=i*6,fx=x+(jitter(i*7+11)-.5)*32, fz=z+(jitter(i*7+13)-.5)*32;
   const h=y+10-((rainClock*13+jitter(i*7+17)*14)%14),len=.45+.45*rainStrength;
   rainVertices[j]=fx;rainVertices[j+1]=h;rainVertices[j+2]=fz;
   rainVertices[j+3]=fx-driftX;rainVertices[j+4]=h+len;rainVertices[j+5]=fz-driftZ;
  }
  rainAttr.needsUpdate=true;
 }
 function refreshSky(){
  const clock=getBengaluruClock();lighting=getRideLighting(weather,clock);
  const conditions=weather==='Live'?liveWeather:undefined;
  cloudDensity=T.MathUtils.clamp((conditions?.cloudCoverPct??0)/100,0,1);
  lighting={...lighting,wet:lighting.wet||!!conditions?.isWet};
  const rainy=conditions&&['drizzle','rain','thunderstorm'].includes(conditions.condition);
  rainStrength=weather==='Wet'?.64:rainy?T.MathUtils.clamp(.22+(conditions?.precipitationMm??0)*.32,.18,1):0;
  const night=new T.Color(0x101e35),day=new T.Color(lighting.wet?0x8caaa7:0xb6c8b5);
  day.lerp(new T.Color(0x9ca6ac),cloudDensity*.62);
  sky=night.lerp(day,lighting.daylight).lerp(new T.Color(0xd19a78),.36*lighting.warmGlow);
  scene.background=sky;fog.color.copy(sky);
  fog.density=conditions?.isFoggy?T.MathUtils.clamp(2.1/Math.max(75,conditions.visibilityM??520),.00235,.021):lighting.wet?.0036+rainStrength*.0014:.00305-.00095*lighting.daylight+cloudDensity*.00045;
  canvas.dataset.weatherCondition=conditions?.condition??(weather==='Wet'?'rain':'unavailable');
  sun.position.set(...lighting.direction).multiplyScalar(225);
  sun.color.set(0xffefcd).lerp(new T.Color(0xffad77),lighting.warmGlow*.7);
  structureFinish.setWet(lighting.wet?Math.max(.55,rainStrength):0);
  surfaces.color.set(lighting.wet?0xbfcdd3:0xffffff);surfaces.roughness=lighting.wet?.39:.97;
  clockUpdated=Date.now();
  canvas.dataset.environment=weather;
  canvas.dataset.solarPhase=lighting.phase;
  canvas.dataset.bengaluruTime=clock.timeLabel;
 }
 function setWeather(value:string){weather=value;refreshSky();}
 function setLiveWeather(value?:LiveWeather){liveWeather=value;if(weather==='Live')refreshSky();}
 setWeather('Live');
 function draw(p:BikePose,dt:number,mode:number,snap=false,braking=false,playing=true,streetActivity=true){
  if(ticks++%12===0||snap){
   const fx=lookAtBuilding?.x??p.x,fz=lookAtBuilding?.z??p.z;infrastructure.updateNear(fx,fz,detail);for(const landmark of elevationDetails)landmark.visible=Math.hypot(landmark.position.x-fx,landmark.position.z-fz)<Math.min(detail,360);
   stream?.update(fx,fz,detail+200);
   canvas.dataset.citySkywalks=String(skywalks?.update(fx,fz,detail)??0);
   canvas.dataset.cityBellaryRoadCanopy=String(!!skywalks?.hasBellaryRoadCanopy());
   const sorted=[...grid.values()].map(c=>[Math.hypot(c.x-fx,c.z-fz),c] as const).sort((a,b)=>a[0]-b[0]);let active=0;
   for(const [dist,c] of sorted){
    const visible=dist<detail, activeNow=visible&&active++<groupLimit;
    if(activeNow&&!c.g){c.g=new T.Group();if(c.r.length)c.g.add(mesh(c.r,surfaces,c.rc));if(c.m.length)c.g.add(mesh(c.m,marking));if(c.b.length)c.g.add(mesh(c.b,buildings,c.c,c.styles));addTrees(c.g,c.trees);scene.add(c.g);}
    if(c.g){c.g.visible=activeNow;if(dist>detail+size*2){disposeChunk(c.g);c.g.removeFromParent();c.g=undefined;}}
   }
  }
  const cx=lookAtBuilding?.x??p.x,cz=lookAtBuilding?.z??p.z;
  if(city&&playing)hebbalWaterClock.value=(hebbalWaterClock.value+Math.min(.075,dt))%1024;
  if(city){city.update(cx,cz,p.heading,p.speed,snap);buildCity(cx,cz,detail);if(snap||ticks%7===0)buildWater(cx,cz,detail);}
  if(metroTraffic&&metroArt){
   if(playing)metroTime+=Math.min(.075,dt);
   metroPoses.length=0;
   let carsVisible=0;
   metroTraffic.visit(cx,cz,metroTime,trafficQuality,train=>{
    const cars=train.cars.map(car=>{
     if(!car.visible)return car;
     const a=Math.floor(car.x/600),b=Math.floor(car.z/600);
     const localX=car.x-a*600,localZ=car.z-b*600;
     const xNeighbor=localX<8?-1:localX>592?1:0,zNeighbor=localZ<8?-1:localZ>592?1:0;
     const ready=(i:number,j:number)=>{
      const key=i+'_'+j;
      return district.get(key)?.group.visible===true&&metroTiles.get(key)?.has(car.track)===true;
     };
     const deckReady=ready(a,b)||!!(xNeighbor&&ready(a+xNeighbor,b))||!!(zNeighbor&&ready(a,b+zNeighbor))||
       !!(xNeighbor&&zNeighbor&&ready(a+xNeighbor,b+zNeighbor));
     if(deckReady){carsVisible++;return car;}
     return {...car,visible:false};
    });
    if(cars.some(c=>c.visible))metroPoses.push({...train,cars});
   });
   metroArt.update(metroPoses);
   canvas.dataset.cityMetroTrains=String(metroPoses.length);
   canvas.dataset.cityMetroCars=String(carsVisible);
  }
  buildNearbyTiles(cx,cz,detail);
  const {x,y,z,heading}=p,s=Math.sin(heading),c=Math.cos(heading);if(heritage)heritage.visible=(lookAtBuilding?.x??p.x)<400&&(lookAtBuilding?.z??p.z)< -230;bike.root.position.set(x,y-(p.crashed?.36:0),z);bike.root.rotation.order='YXZ';bike.root.rotation.set(p.pitch,-heading,-p.lean);
  bike.front.position.set(0,roadsterSpec.frontRadius-.82+p.frontCompression*.35,-roadsterSpec.wheelbase/2);bike.rear.position.set(0,roadsterSpec.rearRadius-.82+p.rearCompression*.35,roadsterSpec.wheelbase/2);bike.front.rotation.y=-p.steer;
  bike.wheels[0].rotation.x=-p.frontWheelAngle;bike.wheels[1].rotation.x=-p.wheelAngle;
  bike.legs.forEach((leg,i)=>{
   const stride=p.reversing?Math.sin(p.wheelAngle*2+i*Math.PI):0;
   leg.position.y=p.reversing?-.25+Math.max(0,stride)*.12:-.112;
   leg.position.z=.24+stride*.17;
   leg.rotation.x=p.reversing?-.16-stride*.43:-.58;
  });
  bike.tail.emissiveIntensity=braking?1.25+p.brakePressure*2.4:.67;
  bike.root.visible=mode!==1||p.crashed;
  if(mode===0){const d=4.8+Math.min(p.speed,32)*.067;desired.set(x-s*d,y+1.95,z+c*d);look.set(x+s*4,y+.20,z-c*4);}
  if(mode===1){desired.set(x+s*.05,y+1.02,z-c*.05);look.set(x+s*26,y+.90,z-c*26);}
  if(mode===2){desired.set(x,y+58,z+30);look.set(x,y,z);}
  if(lookAtBuilding){
   const {x:lx,z:lz,distance,peak,yaw,street}=lookAtBuilding;
   desired.set(lx+Math.sin(yaw)*distance,heightAt(lx,lz)+Math.max(6,street?peak*.44:peak*.61),lz+Math.cos(yaw)*distance);
   look.set(lx,heightAt(lx,lz)+peak*(street?.44:.46),lz);
  }
  // Wider inspection lens on narrow screens, without changing riding FOV.
  const fov=lookAtBuilding?.fov??(lookAtBuilding?.street&&camera.aspect<.84?82:61);
  if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
  const deck=city?.sampleSurface(x,z,p.y-.82)?.grade;
  const under=mode!==2&&!lookAtBuilding&&(deck?.height??0)<-.25;
  const covered=under&&!!deck&&deck.height<-3.85&&coveredUnderpass(deck.road.sourceTag);
  if(Date.now()-clockUpdated>15000)refreshSky();
  tunnelMix+=((covered?1:under?.24:0)-tunnelMix)*(snap?1:1-Math.exp(-Math.min(.1,dt)*3.4));
  sun.intensity=(.025+(lighting.wet?1.2:2.8)*lighting.directSun)*(1-.91*tunnelMix)*(1-cloudDensity*.79);
  ambient.intensity=(.74+(lighting.wet?.91:1.31)*lighting.daylight)*(1-.58*tunnelMix);
  headlight.intensity=headlightIntensity(lighting.daylight,tunnelMix,lighting.wet);
  bike.lamp.emissiveIntensity=.54+(1-lighting.daylight)*1.1+tunnelMix*.55;
  bike.headlightMount.getWorldPosition(headlight.position);
  const beam=headlightAim(heading,p.steer,p.pitch);
  headlight.target.position.set(headlight.position.x+beam.x,headlight.position.y+beam.y,headlight.position.z+beam.z);
  tunnelFill.intensity=covered?7:0;tunnelFill.position.set(x,y+1.95,z);
  canvas.dataset.tunnelLighting=covered?'covered':under?'open':'outside';canvas.dataset.openWaterReady=String(city?.waterCoverage()==='loaded');
  const terrain=under
   ? (city?.sampleSurface(desired.x,desired.z,p.y-.82,.8)?.height??(p.y-.82))+.66
   : heightAt(desired.x,desired.z)+.65;
  desired.y=Math.max(desired.y,terrain);
  if(covered)desired.y=Math.min(desired.y,-.38);
  canvas.dataset.hebbalLake=String(Math.hypot(x-hebbalLand.lake.x,z-hebbalLand.lake.z)<850);canvas.dataset.rideSurface=p.rideSurface;canvas.dataset.crashed=String(p.crashed);
  if(city){canvas.dataset.riderHeading=p.heading.toFixed(4);canvas.dataset.riderHeight=p.y.toFixed(3);canvas.dataset.riderX=p.x.toFixed(2);canvas.dataset.riderZ=p.z.toFixed(2);}
  if(snap||prevMode!==mode)camGoal.copy(desired);else camGoal.lerp(desired,1-Math.exp(-Math.min(dt,.08)*(mode===1?16:7)));
  camera.position.copy(camGoal);camera.lookAt(look);prevMode=mode;
  if(life){
   // Use the camera that will render this very frame, not the previous
   // rider position, to protect visible stationary actors from retirement.
   camera.updateMatrixWorld(true);trafficView.setFromProjectionMatrix(trafficMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
   const [cars,walkers,deckCars,dwelling,passengers,stops,detailedVehicles,shelters]=life.draw(p.x,p.z,playing?dt:0,density,streetActivity&&!lookAtBuilding,p.y-.82,trafficQuality,trafficInView);
   canvas.dataset.cityTrafficStalled=String(life.stalledNearRider);canvas.dataset.cityVehicleDetail=String(detailedVehicles);canvas.dataset.cityVehicleQuality=trafficQuality;canvas.dataset.cityVehicles=String(cars);canvas.dataset.cityPedestrians=String(walkers);canvas.dataset.cityGradeTraffic=String(deckCars);canvas.dataset.cityBusesDwelling=String(dwelling);canvas.dataset.cityBusPassengers=String(passengers);canvas.dataset.cityBusStops=String(stops);canvas.dataset.cityBusShelters=String(shelters);canvas.dataset.cityBusData=life.busData;canvas.dataset.cityBusBerths=String(life.busBerths);
  }
  drawRain(x,y,z,dt,covered);
  if(benchmark){benchmark.measure('render.submit',()=>renderer.render(scene,camera));benchmark.gauge('render.drawCalls',renderer.info.render.calls);benchmark.gauge('render.triangles',renderer.info.render.triangles);benchmark.gauge('render.geometries',renderer.info.memory.geometries);benchmark.gauge('render.textures',renderer.info.memory.textures);}
  else renderer.render(scene,camera);
 }
 function dispose(){life?.dispose();delete canvas.dataset.cityTrafficStalled;delete canvas.dataset.cityBusData;delete canvas.dataset.cityBusBerths;skywalks?.dispose();delete canvas.dataset.citySkywalks;delete canvas.dataset.cityBellaryRoadCanopy;metroArt?.dispose();metroSpans.clear();metroTiles.clear();stationTiles.clear();roadBentTiles.clear();city?.dispose();for(const t of district.values())cleanStreet(t.group);district.clear();for(const d of detailedTiles.values())cleanStreet(d.group);detailedTiles.clear();cutTiles.clear();for(const g of waterChunks.values())cleanStreet(g);waterChunks.clear();stream?.dispose();delete canvas.dataset.sceneryTiles;obs.disconnect();infrastructure.group.removeFromParent();infrastructure.dispose();scene.traverse(o=>{if(o instanceof T.Mesh){if(o instanceof T.InstancedMesh)o.dispose();else o.geometry.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])toClean.add(m);}});for(const m of toClean)m.dispose();trunkGeometry.dispose();crownGeometry.dispose();trunkMaterial.dispose();crownMaterial.dispose();rainGeo.dispose();rainMaterial.dispose();concreteMaterial.dispose();renderer.dispose();}
 return {draw,dispose,setQuality,setWeather,setLiveWeather,viewBuilding,sceneryForMap,cityMap,riderWorldStatus,trafficContact:(x:number,z:number,y=0)=>life?.contact(x,z,y)??null,
  flyoverContact:(x:number,z:number,y=0)=>{
   const a=Math.floor(x/600),b=Math.floor(z/600);
   // Outer portal posts can belong to the adjacent deck tile.
   for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++)if(roadBentTiles.get(i+'_'+j)?.contact(x,z,y))return true;
   return false;
  },
  setColor:(color:string)=>bike.paint.color.set(color)};
}
