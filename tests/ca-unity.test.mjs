import {test} from 'node:test';import assert from 'node:assert';
import {particleRoute,particleBreakEven,bakeOnlyNormal,animeCaustic,
 causticAudit,causticBand} from '../adapters/threejs/detail/ca-unity.js';

test('few particles cpu, many instances gpu',()=>{
  assert.equal(particleRoute({perEffect:200,instances:2}).route,'cpu');
  assert.equal(particleRoute({perEffect:200,instances:100,
    instancing:true}).route,'gpu')});
test('gpu many instances without instancing fails',()=>{
  const r=particleRoute({perEffect:200,instances:100});
  assert.equal(r.verdict,'fail-no-instancing');
  assert.equal(r.instancingRequired,true)});
test('cpu readback forces cpu',()=>{
  assert.equal(particleRoute({perEffect:50000,instances:10,
    cpuReadback:true}).route,'cpu')});
test('break-even amortizes fixed cost, never-wins detected',()=>{
  const r=particleBreakEven({cpuPerInstance:1,gpuFixed:10,
    gpuPerInstance:0.5});
  assert.equal(r.breakEven,20);
  assert.equal(particleBreakEven({cpuPerInstance:1,gpuFixed:10,
    gpuPerInstance:1}).verdict,'gpu-never-wins')});
test('bake-only normal net saving subtracts lightmap growth',()=>{
  const r=bakeOnlyNormal({normalBytes:4e6,lightmapGrowthBytes:1e6});
  assert.equal(r.netSavedBytes,3e6);assert.equal(r.verdict,'ok')});
test('dynamic relight or view highlight invalidates bake-only',()=>{
  assert.equal(bakeOnlyNormal({normalBytes:4e6,dynamicRelight:true})
    .verdict,'invalid-conditions');
  assert.equal(bakeOnlyNormal({normalBytes:4e6,viewHighlight:true})
    .valid,false);
  assert.equal(bakeOnlyNormal({normalBytes:1e6,
    lightmapGrowthBytes:2e6}).verdict,'no-net-saving')});
test('anime caustic weak gradient kept, strong two tones',()=>{
  assert.equal(animeCaustic(0.3),0.3);
  assert.equal(animeCaustic(0.7),0.75);
  assert.equal(animeCaustic(0.95),1);
  assert.throws(()=>animeCaustic(0.5,{threshold:1}))});
test('caustic audit monotone two-tone weak-kept',()=>{
  const s=Array.from({length:101},(_,i)=>i/100);
  const r=causticAudit(s);
  assert.equal(r.strongTones,2);assert.equal(r.weakKept,true);
  assert.equal(r.monotone,true);assert.equal(r.verdict,'ok')});
test('hysteresis band prevents flicker at threshold',()=>{
  assert.equal(causticBand(0.58,'strong'),'strong');
  assert.equal(causticBand(0.62,'weak'),'weak');
  assert.equal(causticBand(0.9,'weak'),'strong')});
