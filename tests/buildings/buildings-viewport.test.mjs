import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildingViewport,planViewportTiles,BUILDING_TILE_BUDGET,BUILDING_OVERVIEW_TILE_LIMIT} from '../../src/app/buildings/viewport-tiles.ts';
import {flatScene} from '../../src/app/buildings/flat-scene.ts';
const real=JSON.parse(readFileSync('data/city-buildings/manifest.json','utf8'));
const view=(span,flat=true,x=0,z=0)=>({span,flat,x,z});
test('wide 1800×600 reported viewport correctly selects overview for the real 7000m rectangle',()=>{
 const rect=buildingViewport(view(7000),1800,600);
 assert.deepEqual(rect,{left:-10500,right:10500,top:-3500,bottom:3500});
 const plan=planViewportTiles(real,view(7000),1800,600);
 assert.ok(plan.visible.length>=108,'all 108 indexed core tiles plus possible edge contributors');
 assert.ok(plan.visible.includes('-9_-3'),'western visible tile is recognized');
 assert.ok(plan.visible.length>BUILDING_OVERVIEW_TILE_LIMIT);
 assert.equal(plan.overviewReason,'budget');
 assert.deepEqual(plan.wanted,[]);
});
test('normal wide view discloses bounded partial detail, narrow view loads all relevant tiles',()=>{
 const wide=planViewportTiles(real,view(2650,false),1366,520);
 assert.equal(wide.overviewReason,null);assert.ok(wide.visible.length>BUILDING_TILE_BUDGET);
 assert.equal(wide.wanted.length,BUILDING_TILE_BUDGET);
 assert.ok(wide.wanted.every(id=>wide.visible.includes(id)));
 const portrait=planViewportTiles(real,view(2650,true),390,600);
 assert.equal(portrait.overviewReason,null);assert.ok(portrait.visible.length<=BUILDING_TILE_BUDGET);
 assert.deepEqual(portrait.wanted,portrait.visible);
 assert.ok(!portrait.visible.includes('-9_-3'),'distant tiles not fetched for narrow view');
 const pan=planViewportTiles(real,view(2650,true,4800,2400),390,600);
 assert.notDeepEqual(pan.visible,portrait.visible);assert.ok(pan.wanted.length<=BUILDING_TILE_BUDGET);
});
test('3D ground projection and elevated footprint padding expand the correct visible depth',()=>{
 const flat=buildingViewport(view(2000),1000,500),tilted=buildingViewport(view(2000,false),1000,500);
 assert.equal(tilted.left,flat.left);assert.equal(tilted.right,flat.right);
 assert.ok(tilted.top<flat.top);assert.ok(tilted.bottom>flat.bottom+200);
 const atThreshold=planViewportTiles(real,view(7200),300,650);
 assert.equal(atThreshold.overviewReason,null);
 assert.equal(planViewportTiles(real,view(7201),300,650).overviewReason,'span');
});
test('2D engine reacts to ResizeObserver, panning and zoom without claiming full coverage or exceeding cap',async()=>{
 const names=['Path2D','ResizeObserver','devicePixelRatio','requestAnimationFrame','cancelAnimationFrame','fetch'];
 const old=names.map(n=>[n,Object.getOwnPropertyDescriptor(globalThis,n)]);
 let resize,dimensions={width:1800,height:600},scene,active=0,maxActive=0;
 const statuses=[],calls=[];
 class Path{moveTo(){}lineTo(){}closePath(){}rect(){}}
 class Observer{constructor(fn){resize=fn;}observe(){}disconnect(){}}
 Object.assign(globalThis,{Path2D:Path,ResizeObserver:Observer,devicePixelRatio:1,requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{}});
 const canvas={getContext:()=>({}),getBoundingClientRect:()=>({...dimensions,x:0,z:0})};
 const tiles=[];for(let i=-12;i<=12;i++)for(let j=-8;j<=8;j++)tiles.push({id:i+'_'+j,count:1});
 const manifest={origin:[12.9716,77.5946],bounds:[-18000,-12000,18000,12000],tileSize:1200,tiles,count:tiles.length,source:'fixture',region:'Fixture'};
 globalThis.fetch=async input=>{
  const id=new URL(input,'http://fixture').searchParams.get('tile');calls.push(id);active++;maxActive=Math.max(maxActive,active);
  await new Promise(r=>setTimeout(r,1));active--;
  return Response.json({id,buildings:[{id:1,type:'way',h:10,basis:'tag',rings:[[[1,1],[2,1],[2,2]]]}]});
 };
 const settle=async()=>{for(let i=0;i<30;i++)await new Promise(r=>setTimeout(r,2));};
 try{
  scene=flatScene(canvas,manifest,s=>statuses.push(s),()=>{});
  scene.viewTo(view(7000));assert.equal(statuses.at(-1).overviewReason,'budget');assert.equal(calls.length,0);
  dimensions={width:240,height:600};resize();await settle();
  const first=statuses.at(-1);assert.equal(first.overviewReason,null);assert.ok(first.visibleTiles>first.selectedTiles);assert.equal(first.selectedTiles,12);assert.equal(first.readyTiles,12);
  scene.viewTo(view(1200));await settle();const small=statuses.at(-1);assert.equal(small.visibleTiles,small.selectedTiles);assert.equal(small.readyTiles,small.visibleTiles);
  const before=calls.length;scene.viewTo(view(1200,true,6000,0));await settle();assert.ok(calls.length>before);
  assert.equal(statuses.at(-1).readyTiles,statuses.at(-1).selectedTiles);assert.ok(maxActive<=3);
  scene.viewTo(view(7201));assert.equal(statuses.at(-1).overviewReason,'span');assert.equal(statuses.at(-1).readyTiles,0);
 }finally{scene?.destroy();for(const [n,d] of old){if(d)Object.defineProperty(globalThis,n,d);else delete globalThis[n];}}
});
