import {repositoryFixtureUrl} from '../project-root.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {stationArt} from '../../src/ride/metro-station-art.ts';
import {metroStationBuildingIds,metroStationTileGeometry} from '../../src/ride/metro-station-exteriors.ts';

const source=JSON.parse(readFileSync(new URL('./src/ride/metro-stations.json',repositoryFixtureUrl)));
const station=id=>source.stations.find(s=>s.id===id);
const around=([x,z],r)=>[x-r,z-r,x+r,z+r];

test('operational exterior inventory includes all six in-bound Pink structures and bounds exclusions',()=>{
 assert.equal(source.source.city,7902476);
 assert.equal(source.source.license,'ODbL-1.0');
 assert.equal(source.stations.length,82);
 assert.equal(source.stations.reduce((n,s)=>n+s.bodies.length,0),83);
 assert.deepEqual(source.stations.filter(s=>s.bodies.some(b=>b.line==='pink')).map(s=>s.id),source.source.pinkOperationalAreas);
 assert.ok(source.source.outside.some(([,,n])=>n==='Electronic City'));
 assert.ok(!source.stations.some(s=>s.name==='Electronic City'));
 assert.equal(new Set(source.stations.map(s=>s.id)).size,82);
 assert.equal(new Set(source.stations.flatMap(s=>s.entrances.map(e=>e.id))).size,216);
});

test('Indiranagar station overlay keeps its OSM footprint and is owned once by its anchor tile',()=>{
 const s=station(9479561), b=s.bodies[0];
 assert.equal(b.footprint.id,169717853);
 assert.ok(metroStationBuildingIds.has(b.footprint.id));
 assert.equal(b.mode,'elevated');
 const [x,z]=b.center;
 const west=metroStationTileGeometry([x-120,z-120,x,z+120],()=>true);
 const east=metroStationTileGeometry([x,z-120,x+120,z+120],()=>true);
 assert.equal(west.bodies,0);
 assert.equal(east.bodies,1);
 assert.ok(east.portals>=2,'trains have open passages at both station ends');
 assert.ok(east.positions.length>500);
 assert.equal(east.positions.length,east.colors.length);
 assert.ok(east.positions.every(Number.isFinite));
 assert.ok(east.colors.every(q=>q>=0&&q<=1));
 assert.ok(east.signs.some(sign=>sign.name==='Indiranagar'&&sign.kn));
});

test('underground stations only render exteriors and unsafe ground geometry is omitted',()=>{
 const s=station(9479566), b=s.bodies[0],e=s.entrances[0];
 assert.equal(b.mode,'underground');
 assert.equal(metroStationTileGeometry(around(b.center,120)).bodies,0);
 const open=metroStationTileGeometry(around(e.at,.25)), unsafe=metroStationTileGeometry(around(e.at,.25),()=>true);
 assert.equal(open.entrances,1);
 assert.equal(open.bodies,0);
 assert.equal(unsafe.entrances,0);
 assert.equal(unsafe.positions.length,0);
 assert.ok(open.positions.filter((_,i)=>i%3===1).every(y=>y>=0&&y<3));
});

test('one mapped building never serves as two independently drawn interchange shells',()=>{
 const mapped=source.stations.flatMap(s=>s.bodies.flatMap(b=>b.footprint?[b.footprint.id]:[]));
 assert.equal(new Set(mapped).size,mapped.length);
 const jayadeva=source.stations.filter(s=>s.reference==='jayadeva');
 assert.equal(jayadeva.length,2);
 assert.deepEqual(jayadeva.map(s=>s.bodies[0].line),['yellow','pink']);
 assert.ok(jayadeva[1].bodies[0].tracks.every(t=>t[2]>jayadeva[0].bodies[0].tracks[0][2]));
});

test('Indiranagar approach boards remain above the carriageway and preserve station-specific blue signage',()=>{
 const s=station(9479561), g=metroStationTileGeometry(around(s.bodies[0].center,.5),()=>true);
 const signs=g.signs.filter(q=>q.kind==='approach');
 assert.ok(signs.length>=2);
 assert.ok(signs.every(q=>q.center[1]>6&&q.paint===stationArt(9479561).sign&&q.kn));
 assert.ok(signs.some((q,i)=>signs.some((b,j)=>j!==i&&(q.side*q.dx*b.side*b.dx+q.side*q.dz*b.side*b.dz)<-.9)));
 const heights=g.positions.filter((_,i)=>i%3===1);
 assert.ok(Math.max(...heights)>16.2,'curved ridge must stand above the fascia');
 assert.ok(Math.min(...heights)>6,'blocked roads must not acquire ground columns');
});
test('reference styles discriminate multiple known station façades without changing coverage',()=>{
 assert.equal(stationArt(9479559).entrance,'fold');
 assert.equal(stationArt(9493246).entrance,'split');
 assert.equal(stationArt(15643896).shape,'slope');
 assert.notEqual(stationArt(15643895).fascia,stationArt(15643896).fascia);
 assert.equal(station(15643895).entrances.find(e=>e.id===12654717187)?.ref,'B');
});
