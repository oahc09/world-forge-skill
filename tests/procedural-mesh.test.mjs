import test from 'node:test';import assert from 'node:assert/strict';
import{meshAttributeAudit,signedVolume,tangentUvAudit,seamDecision,
normalMode,fractalBudget,mengerSolid,clampCount,colonizationStep,
pipeRadius,tubeBendAudit,regenerationAudit,animatedUpdateAudit}
from'../adapters/threejs/detail/procedural-mesh.js';
test('attribute audit',()=>{assert.equal(meshAttributeAudit(
 {positions:[[0,0,0]],normals:[[0,1,0]],indices:[0,0,0]}).verdict,'ok');
 assert.match(meshAttributeAudit({positions:[[0,0,0]],normals:[[0,1,0],[0,1,0]],
 indices:[0,0,5]}).verdict,/fail/)});
test('winding volume',()=>{const p=[[0,0,0],[1,0,0],[0,1,0],[0,0,1]];
 const i=[0,2,1,0,1,3,0,3,2,1,2,3];
 assert.equal(signedVolume(p,i).insideOut,false);
 assert.equal(signedVolume(p,[...i].reverse()).insideOut,true)});
test('tangent uv',()=>{assert.equal(tangentUvAudit(
 [{tangent:[1,0,0],uvDir:[1,0,0]}]).verdict,'ok');
 assert.match(tangentUvAudit([{tangent:[0,1,0],uvDir:[1,0,0]}])
 .verdict,/fail/)});
test('seam',()=>{const a={pos:[0,0,0],normal:[0,1,0],uv:[0,0]};
 assert.equal(seamDecision(a,{...a}).weld,true);
 assert.equal(seamDecision(a,{...a,uv:[1,0]}).weld,false)});
test('normal mode',()=>{assert.equal(normalMode({nonCoplanar:.01}).mode,
 'flat-per-triangle');assert.match(normalMode({dihedralDeg:10}).mode,/smooth/)});
test('fractal budget',()=>{assert.equal(fractalBudget('menger',2).solids,400);
 assert.equal(fractalBudget('sierpinski',3).solids,64);
 assert.match(fractalBudget('menger',6).verdict,/fail/)});
test('menger solid',()=>{assert.equal(mengerSolid(0,0,0,2),true);
 assert.equal(mengerSolid(1,1,0,1),false);assert.equal(mengerSolid(4,4,0,2),false)});
test('clamp count',()=>{assert.deepEqual(clampCount(999,{max:4}).value,4);
 assert.equal(clampCount(0,{max:4}).value,1)});
test('colonization',()=>{const r=colonizationStep([0,0,0],
 [[0,2,0],[0,.1,0],[9,9,9]],{influence:3,kill:.5});
 assert.equal(r.influencing,1);assert.equal(r.alive.length,2);
 assert.ok(Math.abs(r.dir[1]-1)<1e-9)});
test('pipe radius',()=>{assert.ok(Math.abs(pipeRadius([3,4])-5)<1e-9)});
test('tube bend',()=>{assert.equal(tubeBendAudit(
 {bendRadius:2,tubeRadius:1}).verdict,'ok');
 assert.match(tubeBendAudit({bendRadius:1,tubeRadius:1}).verdict,/fail/)});
test('regeneration',()=>{assert.equal(regenerationAudit(
 {rebuildOnUndo:true,rebuildOnParamChange:true}).verdict,'ok');
 assert.match(regenerationAudit({storesMeshData:true}).verdict,/fail/)});
test('animated update',()=>{assert.equal(animatedUpdateAudit(
 {path:'direct-proxy'}).copiesPerFrame,1);
 assert.match(animatedUpdateAudit({recreatesProxy:true}).verdict,/fail/)});
