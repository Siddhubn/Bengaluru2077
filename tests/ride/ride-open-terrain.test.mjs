import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync as read} from 'node:fs';
import {OPEN_GROUND_Y,obstacleIndex,groundPlaneLayout,CITY_GROUND_GRID_STEP} from '../../src/ride/open-terrain.ts';
import {createCityStream} from '../../src/ride/city-stream.ts';
import {GET as road} from '../../src/app/api/ride-city/route.ts';
import {GET as detail} from '../../src/app/api/ride-street-detail/route.ts';
import {GET as buildings} from '../../src/app/api/buildings/route.ts';
import {createMotorcycle} from '../../src/ride/physics.ts';

const mask=read('public/ride/open-water.json','utf8');
test('city ground mesh bounds and datum stay exact with bounded terrain tessellation (#1554)',()=>{
 const {bounds}=JSON.parse(read('data/ride-city/manifest.json'));
 const [minX,minZ,maxX,maxZ]=bounds,g=groundPlaneLayout(bounds,true);
 assert.equal(OPEN_GROUND_Y,-.12);
 assert.equal(CITY_GROUND_GRID_STEP,2400);
 assert.equal(g.width,maxX-minX+360);assert.equal(g.depth,maxZ-minZ+360);
 assert.equal(g.centerX,(minX+maxX)/2);assert.equal(g.centerZ,(minZ+maxZ)/2);
 assert.ok(g.width/g.segmentsX<=CITY_GROUND_GRID_STEP&&g.depth/g.segmentsZ<=CITY_GROUND_GRID_STEP);
 assert.ok(g.segmentsX*g.segmentsZ*2<=512,'bounded increase for the pinned whole-city plane');
 const legacy=groundPlaneLayout([-300,-500,600,700],false);
 assert.deepEqual(legacy,{width:1260,depth:1560,centerX:150,centerZ:100,segmentsX:42,segmentsZ:52});
});
test('building collision respects footprint holes, raised parts and grade',()=>{
 const square=(a,b)=>[[a,a],[b,a],[b,b],[a,b]];
 const inside=obstacleIndex([{id:1,rings:[square(0,15),square(6,9)],h:12},{id:2,rings:[square(18,22)],base:3,h:12}]);
 assert.equal(inside(3,3,0)?.id,1);assert.equal(inside(7,7,0),undefined);
 assert.equal(inside(20,20,0),undefined);assert.equal(inside(20,20,3.1)?.id,2);
 assert.equal(inside(3,3,-4),undefined);
});

test('Yelahanka dry road-to-road crossing is rideable on the actual city-wide map',async()=>{
 const routes={'/api/ride-city':road,'/api/ride-street-detail':detail,'/api/buildings':buildings,'/ride/open-water.json':()=>new Response(mask)};
 const prior=globalThis.fetch,abort=new AbortController();
 globalThis.fetch=p=>{const u=new URL(p,'http://test');return routes[u.pathname](new Request(u));};
 try{
 const city=await createCityStream(abort.signal);
 const a=[-110.67,-12484.07],b=[-91.68,-12498.16];
 for(const p of [a,[-715.97,-504.06]])await city.prime(...p);
 for(let j=0;j<22;j++){city.update(...a,0,0,true);await new Promise(r=>setTimeout(r,14));}
 assert.equal(city.waterCoverage(),'loaded');
 assert.equal(city.buildingCoverage(...a),'loaded');
 assert.equal(city.rideSurfaceAt(-100,-12492,0),undefined);
 for(let i=0;i<=27;i++){
  const z=i/27,x=a[0]+(b[0]-a[0])*z,w=a[1]+(b[1]-a[1])*z;
  assert.ok(city.citySurfaceAt(x,w,0),[x,w]);
  assert.ok(!city.buildingAt(x,w,0)&&!city.waterAt(x,w)&&!city.contactDetail(x,w,0,true));
 }
 assert.equal(city.citySurfaceAt(-100,-12492,0)?.kind,'ground');
 assert.equal(city.citySurfaceAt(-100,-12492,0)?.height,OPEN_GROUND_Y);
 assert.equal(city.citySurfaceAt(-100,-12492,4),undefined,'does not swap a high rider onto the ground');
 const sim=await createMotorcycle({spawn:{x:a[0],z:a[1],heading:Math.atan2(b[0]-a[0],a[1]-b[1])},
   heightAt:(x,z,y)=>city.citySurfaceAt(x,z,y,.5)?.height??y??0,
   movementContactAt:(x,z,y)=>{
    const s=city.citySurfaceAt(x,z,y);
    return {surface:s,blockedBy:s&&!city.buildingAt(x,z,s.height)?null:'road-edge'};
   }});
 try{
  let left=false,rejoined=false;
  for(let i=0;i<1600;i++){
   const s=sim.update(1/120,{throttle:.45,brake:0,steer:0});
   if(s.rideSurface==='ground')left=true;
   if(left&&s.rideSurface==='road'&&!s.crashed){rejoined=true;break;}
  }
  assert.ok(left&&rejoined,'physics crossed dry land and rejoined the other road');
 }finally{sim.dispose();}
 const tested=['indiranagar','hebbal','jayanagar','majestic'].map(id=>cityLandmark(id));
 for(const j of tested){
  await city.prime(...j);
  for(let r=0;r<18;r++){city.update(...j,0,0,true);await new Promise(q=>setTimeout(q,10));}
  let open=0;
  for(let x=-55;x<56;x+=10)for(let z=-55;z<56;z+=10){
   const a=j[0]+x,b=j[1]+z;
   if(city.citySurfaceAt(a,b,0)?.kind==='ground'&&!city.buildingAt(a,b,0))open++;
  }
  assert.ok(open>0,'local nonroad area is accessible');
 }
 }finally{abort.abort();globalThis.fetch=prior;}
});

const cityLandmark=id=>({indiranagar:[5010,-744],hebbal:[-422,-7928],jayanagar:[-1078,5148],majestic:[-2190,-622]})[id];

test('underpass audit exposes 25 added starts, while prior Hebbal roads remain',()=>{
 const m=JSON.parse(read('data/ride-city/manifest.json','utf8')),below=m.gradeStarts.filter(x=>x.level<0);
 assert.equal(m.stats.underpassExpandedCorridors,25);assert.equal(below.length,55);
 assert.ok([52032737,27932353,71523618,388813863,158623466].every(id=>below.some(s=>s.wayId===id)));
 assert.ok(m.gradeStarts.some(s=>s.wayId===693773359));
 assert.ok(m.stats.underpassShortApproach+m.stats.underpassOtherLevels+m.stats.underpassAmbiguousApproach>0);
});
