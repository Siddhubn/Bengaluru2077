import {repositoryFixtureUrl} from '../project-root.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {tsImport} from 'tsx/esm/api';

const {buildLibraryFacade,libraryExteriorDimensions,stateLibraryId,stateLibraryFront}=await tsImport('./src/ride/library-facade.ts',repositoryFixtureUrl);
const {buildLandmarkFacade,hasLandmarkFacade,landmarkFronts}=await tsImport('./src/ride/landmark-facades.ts',repositoryFixtureUrl);
const world=JSON.parse(readFileSync(new URL('./public/ride/world.json',repositoryFixtureUrl)));
const library=world.buildings.find(b=>b.id===stateLibraryId);
test('authored library details follow the mapped façade in one bounded opaque mesh',()=>{
 const ring=structuredClone(library.rings[0]);
 const model=buildLandmarkFacade(stateLibraryId,ring,-435,2,-308,library.height);
 assert.ok(hasLandmarkFacade(stateLibraryId));
 assert.deepEqual(landmarkFronts[stateLibraryId],stateLibraryFront);
 assert.equal(model.rotation.y,-.267);
 assert.equal(model.children.length,1);
 assert.deepEqual(ring,library.rings[0]);
 const {geometry,material}=model.children[0],pos=geometry.getAttribute('position');
 assert.ok(pos.count>1000&&pos.count<9000,pos.count);
 assert.ok(pos.array.every(Number.isFinite));
 assert.equal(geometry.getAttribute('color').count,pos.count);
 assert.equal(material.transparent,false);
 geometry.computeBoundingBox();
 assert.ok(geometry.boundingBox.min.y>-.01&&geometry.boundingBox.max.y<11);
 assert.ok(geometry.boundingBox.min.x> -20&&geometry.boundingBox.max.x<20);
 assert.ok(geometry.boundingBox.min.z> -31&&geometry.boundingBox.max.z<14);
 geometry.dispose();material.dispose();
});
test('authored portico fails closed on an incompatible footprint rather than drifting',()=>{
 assert.equal(buildLibraryFacade(library.rings[0].map(([x,z])=>[x+40,z]),-435,2,-308).children.length,0);
});

test('photograph-based roof pitch alters only visual dimensions of three library parts',()=>{
 const parts=world.buildingParts.filter(b=>b.parentId===stateLibraryId);
 const gable=parts.find(b=>b.id===373043388), finial=parts.find(b=>b.id===373043379);
 assert.deepEqual(libraryExteriorDimensions(gable),{height:13.4,minHeight:10});
 assert.deepEqual(libraryExteriorDimensions(finial),{height:14.25,minHeight:13.35});
 assert.equal(gable.height,20);assert.equal(finial.height,21.5);
 assert.deepEqual(libraryExteriorDimensions(library),{height:10,minHeight:undefined});
 assert.equal(parts.filter(p=>libraryExteriorDimensions(p).height!==p.height).length,3);
});
