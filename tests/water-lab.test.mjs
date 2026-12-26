import{test}from'node:test';import assert from'node:assert/strict';
import{layerState,tourAudit,simViewAudit,dualSolverAudit,splashAudit,
 refractionShift,causticApprox,foamStep,sprayPhase,scaleSeparation,
 viewContrastAudit}from'../adapters/threejs/detail/water-lab.js';
test('layer DAG memory',()=>{const L=[{id:'refl'},{id:'fresnel',parent:'refl'}];
 let s=layerState(L,{refl:false,fresnel:true});
 assert.equal(s.effective.fresnel,false);
 assert.deepEqual(s.disabledByParent,['fresnel']);
 assert.equal(s.remembered.fresnel,true);
 s=layerState(L,{refl:true,fresnel:true});
 assert.equal(s.effective.fresnel,true);
 assert.throws(()=>layerState([{id:'a',parent:'b'},{id:'b',parent:'a'}],{}));});
test('tour one layer steps',()=>{assert.equal(tourAudit(
 {steps:[[],['absorb'],['absorb','refl']]}).pass,true);
 assert.equal(tourAudit({steps:[[],['a','b']]}).pass,false);
 assert.equal(tourAudit({steps:[[],['a']],paused:true}).verdict,
  'pause-froze-simulation');
 assert.equal(tourAudit({steps:[[],['a']],reducedMotion:true}).pass,false);
 assert.equal(tourAudit({steps:[[],['a']],manualToggleAt:1}).exitedTour,true);});
test('sim view separation',()=>{assert.equal(simViewAudit({hashBefore:'x',
 hashAfterHide:'x',hashAfterTicks:'y',ticksWhileHidden:60}).pass,true);
 assert.equal(simViewAudit({hashBefore:'x',hashAfterHide:'z',
  hashAfterTicks:'y',ticksWhileHidden:60}).pass,false);
 assert.equal(simViewAudit({hashBefore:'x',hashAfterHide:'x',
  hashAfterTicks:'x',ticksWhileHidden:60}).pass,false);});
test('dual solver parity',()=>{const p={waveSpeed:1.2,dt:1/120};
 assert.equal(dualSolverAudit({gpuParams:p,cpuParams:{...p},
  samples:[{gpu:1,cpu:1.005}]}).pass,true);
 assert.equal(dualSolverAudit({gpuParams:p,cpuParams:{waveSpeed:1.3,dt:1/120},
  samples:[]}).verdict,'param-source-split');
 assert.equal(dualSolverAudit({gpuParams:p,cpuParams:p,
  samples:[{gpu:1,cpu:1.5}]}).pass,false);
 assert.equal(dualSolverAudit({gpuParams:p,cpuParams:p,samples:[],
  gpuAvailable:false}).pass,false);
 assert.equal(dualSolverAudit({gpuParams:p,cpuParams:p,samples:[],
  gpuAvailable:false,fallbackDeclared:true}).pass,true);});
test('splash volume',()=>{assert.equal(splashAudit({centreDelta:-8,
 neighbourDeltas:Array(8).fill(1)}).pass,true);
 assert.equal(splashAudit({centreDelta:-8,
  neighbourDeltas:Array(8).fill(0.5)}).pass,false);});
test('refraction shift',()=>{assert.equal(refractionShift({slope:0,depth:2}),0);
 assert.ok(refractionShift({slope:0.1,depth:1})>0);
 assert.ok(refractionShift({slope:-0.1,depth:1})<0);
 assert.equal(refractionShift({slope:10,depth:10}),0.05);});
test('caustic approx declared',()=>{assert.ok(
 causticApprox({edgeDistance:0}).brightness>
 causticApprox({edgeDistance:0.5}).brightness);
 assert.equal(causticApprox({edgeDistance:0,claimedRayTraced:true}).pass,false);});
test('foam history decay',()=>{assert.ok(Math.abs(
 foamStep(1,{dt:1.2,halfLife:1.2})-0.5)<1e-9);
 assert.equal(foamStep(0,{inject:2,dt:0}),1);});
test('spray phases',()=>{assert.equal(sprayPhase({stretch:1,velocity:3}),
 'coherent-sheet');
 assert.equal(sprayPhase({stretch:3,velocity:3}),'separated-droplets');
 assert.equal(sprayPhase({stretch:3,velocity:0.1}),'collapsing-sheet');});
test('scale separation + view contrast',()=>{
 assert.equal(scaleSeparation({gridCell:0.05,fineWavelength:0.01}).pass,true);
 assert.equal(scaleSeparation({gridCell:0.05,fineWavelength:0.1}).pass,false);
 assert.equal(viewContrastAudit({overhead:0.05,shoreline:0.6}).pass,true);
 assert.equal(viewContrastAudit({overhead:0.5,shoreline:0.55}).pass,false);});
