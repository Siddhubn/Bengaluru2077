import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {parseCoordinates, bearing, measurePath, measurePolygon, measurementGeoJSON, discoverNearby, discoverSnapshot, summarizeTile} from '../../atlas/twin-analysis.js';

const point=(lat,lon)=>({lat,lon}), origin=point(12.97,77.59);
const box=[point(12.97,77.59),point(12.97,77.591),point(12.971,77.591),point(12.971,77.59)];
function near(a,b,inaccuracy=0.5){assert.ok(Math.abs(a-b)<inaccuracy,`${a} vs ${b}`);}
test('parses ordinary map coordinates and rejects extra or out-of-range values',()=>{
  assert.deepEqual(parseCoordinates(' 12.97, 77.59 '),origin);
  assert.deepEqual(parseCoordinates('12.97 77.59'),origin);
  for(const s of ['NaN,77','12.97,181','91,77','12.97,77.59,4','12.97, 1e2','10-20'])assert.equal(parseCoordinates(s),null);
});
test('multi-segment distance, compass bearing, and antimeridian edge',()=>{
  const result=measurePath(box.slice(0,3));
  near(result.segments[0],108.35);near(result.segments[1],111.195);
  near(result.totalM,219.545);near(result.bearingDeg,0);
  near(bearing(box[0],box[1]),90);assert.equal(bearing(origin,origin),null);
  near(measurePath([point(0,179.999),point(0,-179.999)]).totalM,222.39);
  assert.throws(()=>measurePath([point(91,77)]),TypeError);
});
test('area and perimeter preserve direction and accept a previously closed ring',()=>{
  const result=measurePolygon(box);
  near(result.areaM2,12048,5);near(result.perimeterM,439.1);
  near(measurePolygon([...box,box[0]]).areaM2,result.areaM2);
  near(measurePolygon([...box].reverse()).areaM2,result.areaM2);
});
test('rejects invalid rings instead of displaying misleading areas',()=>{
  for(const ring of [[box[0],box[2],box[1],box[3]],[box[0],box[1],box[0],box[2]],box.slice(0,2)])assert.equal(measurePolygon(ring).areaM2,null);
  assert.throws(()=>measurementGeoJSON(box.slice(0,2),{polygon:true}),RangeError);
});
test('GeoJSON uses longitude first and includes only documented derived metrics',()=>{
  const p=measurementGeoJSON(box,{polygon:true});
  assert.equal(p.geometry.type,'Polygon');
  assert.deepEqual(p.geometry.coordinates[0][0],[77.59,12.97]);
  assert.deepEqual(p.geometry.coordinates[0].at(-1),p.geometry.coordinates[0][0]);
  near(p.properties.area_m2,12048,5);near(p.properties.perimeter_m,439.1);
  assert.equal(measurementGeoJSON([origin]).geometry.type,'Point');
  assert.equal(measurementGeoJSON(box.slice(0,2)).geometry.type,'LineString');
});
test('live manifest searches support ranked nearest mapped places, categories and Kannada',()=>{
  const atlas=JSON.parse(readFileSync(new URL('./atlas/atlas-data.json',repositoryFixtureUrl)));
  const park=atlas.places.find(p=>p.name==='Cubbon Park');
  const [a]=discoverNearby(atlas.places,park,{category:'park',query:park.kn,radiusM:300});
  assert.equal(a.id,park.id);assert.equal(a.distanceM,0);
  const stations=discoverNearby(atlas.places,park,{category:'metro',radiusM:2000});
  assert.ok(stations.length>=2);assert.ok(stations.every((p,i)=>p.category==='metro'&&(!i||stations[i-1].distanceM<=p.distanceM)));
  assert.deepEqual(discoverNearby(atlas.places,park,{category:'metro',radiusM:1}),[]);
});
test('Discover distinguishes startup partial matches and no-match from full-index results',()=>{
  const startup=JSON.parse(readFileSync(new URL('./atlas/atlas-layout.json',repositoryFixtureUrl)));
  const full=JSON.parse(readFileSync(new URL('./atlas/atlas-data.json',repositoryFixtureUrl)));
  const center={lat:12.9716,lon:77.5946};
  const park={category:'park',radiusM:500,limit:8};
  const partial=discoverSnapshot(startup.places,center,park,'unavailable');
  assert.deepEqual(partial.items.map(p=>p.name),['Cubbon Park']);
  assert.match(partial.status,/Partial results.*unavailable/);assert.equal(partial.retry,true);
  const health={category:'health',radiusM:500,limit:8};
  const pending=discoverSnapshot(startup.places,center,health,'loading');
  assert.match(pending.status,/loads/);assert.match(pending.empty,/More places may exist/);
  assert.equal(pending.retry,false);
  const failed=discoverSnapshot(startup.places,center,health,'unavailable');
  assert.match(failed.empty,/startup index/);assert.equal(failed.retry,true);
  const recovered=discoverSnapshot(full.places,center,health,'full');
  assert.ok(recovered.items.length>0&&recovered.items.every(p=>p.category==='health'&&p.distanceM<=500));
  assert.equal(recovered.retry,false);assert.equal(recovered.empty,'');
  const parks=discoverSnapshot(full.places,center,park,'full');assert.ok(parks.items.length>partial.items.length);
  const metro=discoverSnapshot(full.places,center,{category:'metro',radiusM:500},'full');
  assert.equal(metro.empty,'No indexed places within this radius.');
  const broader=discoverSnapshot(full.places,center,{category:'metro',radiusM:2500},'full');
  assert.ok(broader.items.length>0&&broader.items.every(p=>p.distanceM<=2500));
});
test('analytical sectors clip lines, subtract courtyard area, and deduplicate source ids',()=>{
  const bbox=[12.97,77.59,12.972,77.592];
  const road={type:'way',id:1,tags:{highway:'residential'},geometry:[point(12.971,77.588),point(12.971,77.594)]};
  const path={type:'way',id:2,tags:{highway:'footway'},geometry:road.geometry};
  const building={type:'way',id:3,tags:{building:'yes',height:'15'},geometry:[...box,box[0]],
    holes:[[point(12.9702,77.5902),point(12.9702,77.5904),point(12.9704,77.5904),point(12.9704,77.5902),point(12.9702,77.5902)]]};
  const outside={type:'way',id:4,tags:{highway:'tertiary'},geometry:[point(12.974,77.58),point(12.975,77.60)]};
  const s=summarizeTile({bbox,elements:[road,road,path,outside,building,{...building,id:8,tags:{building:'yes','building:part':'yes'}}]});
  near(s.roadKm,.2167,.001);near(s.footprintM2,11566,10);assert.equal(s.buildingCount,1);
  assert.deepEqual(s.heights,{tagged:1,fromFloors:0,estimated:0});
  assert.throws(()=>summarizeTile({bbox:[0,0,0,2],elements:[]}),TypeError);
});
test('Central and Whitefield published sector tiles produce independent, plausible source-based totals',()=>{
  for(const name of ['central','whitefield']) {
    const payload=JSON.parse(gunzipSync(readFileSync(new URL(`./atlas/tile-${name}.json.gz`,repositoryFixtureUrl))));
    const totals=summarizeTile(payload);
    assert.ok(totals.buildingCount>100&&totals.footprintM2>1e4&&totals.roadKm>2);
    assert.equal(Object.values(totals.heights).reduce((a,b)=>a+b,0),totals.buildingCount);
    assert.equal(totals.snapshot,payload.captured);
  }
});
