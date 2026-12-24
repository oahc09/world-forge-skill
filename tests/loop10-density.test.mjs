import{test}from'node:test';import assert from'node:assert/strict';
import{LOOP10_TARGETS,densityVerdict,densityLoopAudit}
 from'../adapters/threejs/detail/loop10-density.js';
test('10 targets unique',()=>{assert.equal(LOOP10_TARGETS.length,10);
 assert.equal(new Set(LOOP10_TARGETS).size,10)});
test('saturated edge routes to form',()=>{
 assert.equal(densityVerdict({edge:.019,targetEdge:.02}).verdict,
  'saturated-route-to-form')});
test('sparse edge adds density',()=>{
 assert.equal(densityVerdict({edge:.01,targetEdge:.02}).verdict,'add-density')});
test('overshoot reduces density',()=>{
 assert.equal(densityVerdict({edge:.03,targetEdge:.02}).verdict,'reduce-density')});
test('domain errors throw',()=>{
 assert.throws(()=>densityVerdict({edge:-1,targetEdge:.02}),RangeError);
 assert.throws(()=>densityVerdict({edge:NaN,targetEdge:.02}),RangeError)});
test('audit counts kept rollbacks gains',()=>{
 const a=densityLoopAudit([
  {target:'base',all:49.15,train:51.42,held:46.87,kept:true},
  {target:'x',all:49.15,train:51.42,held:46.87,kept:false},
  {target:'y',all:49.59,train:51.58,held:47.6,kept:true}]);
 assert.equal(a.kept,1);assert.deepEqual(a.rollbacks,['x']);
 assert.ok(Math.abs(a.allGain-0.44)<1e-9)});
