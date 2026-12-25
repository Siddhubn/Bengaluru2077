import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { tsImport } from 'tsx/esm/api';
const {coversSurfaceStreet, roadFinish}=await tsImport('./src/ride/streetscape.ts',repositoryFixtureUrl);
const world=JSON.parse(readFileSync(new URL('public/ride/world.json',repositoryFixtureUrl),'utf8'));
test('surface rendering leaves the mapped Ambedkar Veedhi carriageway clear of its station footprint',()=>{
 const station=world.buildings.find(b=>b.id===323961213);
 assert.equal(station?.kind,'train_station');
 assert.equal(coversSurfaceStreet(station.rings,world.roads),true);
 const stationAway=[[[100,100],[101,100],[101,101],[100,101]]];
 assert.equal(coversSurfaceStreet(stationAway,[{points:[[10,10],[20,20]]}]),false);
});
test('tagged surfaces alter grip without inventing a surface for missing data',()=>{
 assert.ok(roadFinish({kind:'residential',surface:'paving_stones'}).grip < roadFinish({kind:'residential',surface:'asphalt'}).grip);
 assert.equal(roadFinish({kind:'residential'}).grip,1);
});
