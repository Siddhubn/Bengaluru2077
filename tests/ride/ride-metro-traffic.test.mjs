import test from 'node:test';
import assert from 'node:assert/strict';
import {createMetroTraffic,metroRoutes,prepareMetroRoute,METRO_PITCH} from '../../src/ride/metro-traffic.ts';
import {metroDeckHeight,METRO_RAIL_TOP} from '../../src/ride/metro-deck-profile.ts';

test('six full directional routes preserve source track continuity and 169 relation stop members and one exact mapped terminal stop',()=>{
 assert.equal(metroRoutes.length,6);
 assert.deepEqual(metroRoutes.find(r=>r.id===19421927).stops.at(-1),[13046011008,'Rashtreeya Vidyalaya Road']);
 assert.equal(metroRoutes.reduce((a,r)=>a+r.stops.length,0),170);
 for(const r of metroRoutes){
  assert.ok(r.origin&&r.destination&&r.origin!==r.destination);
  const ids=new Map(r.points.map(([id],i)=>[id,i]));
  const indexes=r.stops.map(([id])=>ids.get(id));
  assert.ok(indexes.every((i,j)=>i!==undefined&&(j===0||i>indexes[j-1])));
  assert.equal(r.ways[0][1],0);
  assert.equal(r.ways.at(-1)[2],r.points.length-1);
  for(let i=1;i<r.ways.length;i++)assert.equal(r.ways[i][1],r.ways[i-1][2]);
 }
});
test('shared deck profile eliminates elevation steps at tagged boundaries',()=>{
 let changes=0;
 for(const r of metroRoutes)for(let i=1;i<r.ways.length;i++){
  const [a,,end,aLevel]=r.ways[i-1],[b,,,bLevel]=r.ways[i];
  if(aLevel===bLevel)continue;
  changes++;
  const [,x,z]=r.points[end];
  assert.ok(Math.abs(metroDeckHeight(a,x,z,aLevel*5.6)-metroDeckHeight(b,x,z,bLevel*5.6))<1e-4);
 }
 assert.ok(changes>20);
 assert.equal(metroDeckHeight(17,0,0,5.6),5.6);
});
test('simulated run dwells and accelerates between mapped stations without teleporting',()=>{
 for(const r of metroRoutes){
  const j=prepareMetroRoute(r),begin=j.phase(0),first=j.phase(20),move=j.phase(27),braking=j.phase(j.duration-21),arrive=j.phase(j.duration);
  assert.equal(begin.speed,0);assert.equal(first.distance,begin.distance);
  assert.ok(move.speed>5&&move.speed<10&&move.distance>first.distance);
  assert.ok(braking.speed>0&&braking.speed<2);
  assert.equal(arrive.speed,0);assert.ok(arrive.distance===j.stops.at(-1).distance&&arrive.distance<j.length);
  let prior=begin.distance;
  for(let t=2;t<j.duration;t+=2){const p=j.phase(t);assert.ok(p.distance>=prior-1e-6&&p.distance-prior<=40);prior=p.distance;}
 }
});
test('separate cars follow the rail and visibility budget is bounded',()=>{
 const j=prepareMetroRoute(metroRoutes[0]),poses=j.cars(1000);
 assert.equal(poses.length,6);
 for(let i=1;i<poses.length;i++)assert.ok(Math.hypot(poses[i].x-poses[i-1].x,poses[i].z-poses[i-1].z)>METRO_PITCH*.91);
 const p=j.sample(1000),height=metroDeckHeight(p.track,p.x,p.z,j.route.ways.find(w=>w[0]===p.track)[3]*5.6)+METRO_RAIL_TOP;
 assert.equal(p.y,height);
 const m=createMetroTraffic();let found=false;
 for(let t=0;t<220;t+=3){
  const count=m.visit(p.x,p.z,t,'Low',train=>{assert.equal(train.cars.length,6);assert.ok(train.cars.some(c=>c.visible));});
  assert.ok(count<=2);found ||=count>0;
 }
 assert.ok(found);
 assert.equal(m.visit(1e6,1e6,22,'High',()=>assert.fail()),0);
});
