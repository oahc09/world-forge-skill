import {test} from 'node:test'; import assert from 'node:assert';
import {macCormackCorrect,restWeights,combustionStep,vorticityForce,
  pressureDiagonal,atlasLayout,blackbodyColor,emissionForOpacity}
  from '../adapters/threejs/detail/fluid-kernels.js';
import {occupancySkip,lightStepLengths,segmentIntegral,diffusionWeights,
  centroidLight,erosionCompensate,depthUpsampleWeights,streakWeights,
  segmentProfile,curvedTrail} from '../adapters/threejs/detail/volume-kernels.js';
import {scarSample,scarFieldSample,pieceRevealOrder,pieceState,cascadeTimes}
  from '../adapters/threejs/detail/scar-reveal.js';
import {sunTransmittance,skyColor,alphaCoverageScale}
  from '../adapters/threejs/detail/spectral-air.js';

test('maccormack no new extrema, fallback',()=>{
  assert.ok(Math.abs(macCormackCorrect(1,0.8,0.9,0,1)-0.85)<1e-9);
  assert.equal(macCormackCorrect(1,0.99,0.5,0,1),0.99); // 超限回退
});
test('rest weights sum 1 reset zero',()=>{
  for(const p of [0,0.25,0.5,0.75]){const w=restWeights(p);
    assert.ok(Math.abs(w.w0+w.w1-1)<1e-9);}
  assert.equal(restWeights(0).w1,0); assert.equal(restWeights(0.5).w0,0);
});
test('combustion fuel monotonic, cold no burn',()=>{
  let s={temp:1,fuel:1,smoke:0,flame:0};
  for(let i=0;i<20;i++){const n=combustionStep(s,0.016);
    assert.ok(n.fuel<=s.fuel+1e-9); s=n;}
  assert.ok(s.smoke>0);
  assert.equal(combustionStep({temp:0.1,fuel:1,smoke:0,flame:0},0.016).burned,0);
});
test('vorticity perpendicular, zero grad',()=>{
  const f=vorticityForce([0,0,2],[1,0,0],1);
  assert.ok(Math.abs(f[0])<1e-9&&Math.abs(f[2])<1e-9&&f[1]!==0);
  assert.deepEqual(vorticityForce([1,2,3],[0,0,0]),[0,0,0]);
});
test('pressure diagonal boundaries',()=>{
  assert.equal(pressureDiagonal(Array(6).fill('internal')),6);
  assert.equal(pressureDiagonal(['solid','internal','internal','internal','internal','internal']),5);
  assert.throws(()=>pressureDiagonal(Array(6).fill('solid')));
});
test('atlas layout',()=>{const a=atlasLayout(64,64,9);
  assert.equal(a.width,192); assert.deepEqual(a.sliceOrigin(4),[64,64]);});
test('blackbody monotonic hue',()=>{
  const cold=blackbodyColor(2000), hot=blackbodyColor(10000), mid=blackbodyColor(6500);
  assert.ok(cold[0]>cold[2]); assert.ok(hot[2]>=hot[0]);
  assert.ok(Math.max(...mid)<=1);
});
test('emission scales with opacity',()=>{
  assert.ok(emissionForOpacity(2,0.5)>emissionForOpacity(2,0.1));});
test('occupancy skip lands on grid',()=>{
  assert.equal(occupancySkip(1.1,0.5),1.5); assert.equal(occupancySkip(0,0.5),0);});
test('light steps sum range increasing',()=>{
  const s=lightStepLengths(10,100); assert.ok(Math.abs(s.reduce((a,b)=>a+b,0)-100)<1e-6);
  assert.ok(s[9]>s[0]);});
test('segment integral beer',()=>{
  assert.ok(Math.abs(segmentIntegral(1,0,2)-2)<1e-9);
  assert.ok(segmentIntegral(1,1,10)<1.01&&segmentIntegral(1,1,10)>0.99);});
test('weights normalized',()=>{
  for(const w of [diffusionWeights(),streakWeights(),
    depthUpsampleWeights([0.25,0.25,0.25,0.25],[0,1,2,3])])
    assert.ok(Math.abs(w.reduce((a,b)=>a+b,0)-1)<1e-9);});
test('centroid energy conserved',()=>{
  const c=centroidLight([{pos:[0,0,0],energy:1,color:[1,0,0]},
    {pos:[2,0,0],energy:1,color:[0,0,1]}]);
  assert.deepEqual(c.pos,[1,0,0]); assert.equal(c.energy,2); assert.equal(c.radius,1);});
test('erosion compensate bounded',()=>{
  assert.equal(erosionCompensate(1,0),1); assert.ok(erosionCompensate(1,0.5)>0.5);});
test('segment profile degenerates',()=>{
  const p=segmentProfile(0,0,2,0.1); assert.ok(p.core>0.9);
  assert.ok(segmentProfile(5,0,2,0.1).core<0.01);});
test('curved trail clamp + dilution',()=>{
  const t=curvedTrail(2,0.1,1000,1); assert.equal(t.bow,1);
  assert.ok(t.dilution<1); assert.equal(curvedTrail(0,0.1,0,1).dilution,1);});
test('scar arrive heal',()=>{
  const s={radius:2,arrive:1,heal:2};
  assert.equal(scarSample(s,0.5,0),0); assert.ok(scarSample(s,1,0)>0.9);
  assert.equal(scarSample(s,3.1,0),0); assert.equal(scarSample(s,1,3),0);
  assert.ok(scarFieldSample([s],1,()=>0)>0.9);});
test('piece reveal order + state',()=>{
  const o=pieceRevealOrder([{id:'b',center:[2,0,0]},{id:'a',center:[0,0,0]}]);
  assert.equal(o[0].id,'a'); assert.equal(pieceState(0,0.01).state,'burning');
  assert.equal(pieceState(0.5,0.1).state,'hidden');
  assert.equal(pieceState(0,1).state,'formed');});
test('cascade times',()=>{
  const t=cascadeTimes([[1],[0,2],[1],[]],[0],0.1);
  assert.ok(Math.abs(t[2]-0.2)<1e-9); assert.equal(t[3],Infinity);});
test('sun transmittance sunset redder',()=>{
  const noon=sunTransmittance(60), dusk=sunTransmittance(2);
  assert.ok(dusk[2]/dusk[0] < noon[2]/noon[0]);
  const hazy=sunTransmittance(30,{haze:6});
  assert.ok(hazy[0]<sunTransmittance(30)[0]);});
test('sky color finite nonnegative twilight dims',()=>{
  const day=skyColor(40,10,0.5), night=skyColor(-4,10,0.5);
  day.forEach(v=>assert.ok(v>=0&&Number.isFinite(v)));
  assert.ok(night[0]<day[0]);});
test('alpha coverage scale bounded',()=>{
  const s=alphaCoverageScale([0.1,0.2,0.3,0.9],0.5);
  assert.ok(s>=0.5&&s<=8);});
test('domain errors throw',()=>{
  assert.throws(()=>blackbodyColor(-1)); assert.throws(()=>scarSample({radius:0,arrive:0},0,0));
  assert.throws(()=>sunTransmittance(NaN));});
