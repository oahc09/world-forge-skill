import {test} from 'node:test';
import assert from 'node:assert/strict';
import {capabilityAudit,deriveSimForEffect,motionExemplarAudit,brandSpecAudit,
  poseLeanControl,inputFallbackChain,styleTerritoryAudit,styleEraseStep,
  pipelineStageLedger,promptProvenance,subagentDivisionAudit}
  from '../adapters/threejs/detail/opus56-skill.js';

test('capability audit flags missing libs before generation',()=>{
  const r=capabilityAudit(['blender','three'],['blender','ffmpeg']);
  assert.equal(r.pass,false);assert.deepEqual(r.missing,['ffmpeg']);
  assert.equal(capabilityAudit(['a'],['a']).pass,true);
});
test('effect derives sim with observable criterion and budget tier',()=>{
  assert.equal(deriveSimForEffect('rain-deflect-by-body',0.5).tier,'analytic');
  assert.equal(deriveSimForEffect('rain-deflect-by-body',4).tier,'grid');
  assert.equal(deriveSimForEffect('rain-deflect-by-body',20).sim,'airflow-field');
  assert.throws(()=>deriveSimForEffect('nope',1),RangeError);
  assert.throws(()=>deriveSimForEffect('cloth-flutter',0),RangeError);
});
test('motion exemplar: identical passes, flat fails, anticipation detected',()=>{
  const ex=[0,-0.1,0.2,0.7,1.05,1];
  const same=motionExemplarAudit(ex,ex);
  assert.equal(same.rmse,0);assert.equal(same.pass,true);
  assert.equal(same.hasAnticipation,true);assert.equal(same.hasOvershoot,true);
  const flat=motionExemplarAudit(ex,[0,0,0,0,0,0]);
  assert.equal(flat.pass,false);assert.equal(flat.hasAnticipation,false);
  assert.throws(()=>motionExemplarAudit([0,1],[0,1]),RangeError);
});
test('brand spec missing fields is PARTIAL, never invent',()=>{
  const r=brandSpecAudit({logo:'l',primaryColor:'#00f'});
  assert.equal(r.complete,false);assert.ok(r.missing.includes('font'));
  assert.match(r.rule,/PARTIAL/);
  const full=brandSpecAudit({logo:'l',primaryColor:'#00f',font:'Inter',productName:'X',heroClaim:'fast'});
  assert.equal(full.complete,true);
});
test('pose lean deadzone, saturation, sign',()=>{
  assert.equal(poseLeanControl(2).control,0);
  assert.equal(poseLeanControl(25).control,1);
  assert.equal(poseLeanControl(-40).control,-1);
  assert.equal(poseLeanControl(-40).saturated,true);
  const mid=poseLeanControl(14).control;assert.ok(mid>0&&mid<1);
});
test('input fallback chain keeps same mapping, declares degradation',()=>{
  assert.equal(inputFallbackChain(['camera-pose','keyboard']).degraded,false);
  assert.equal(inputFallbackChain(['keyboard']).chosen,'keyboard');
  assert.equal(inputFallbackChain(['keyboard']).degraded,true);
  assert.throws(()=>inputFallbackChain([]),RangeError);
});
test('style territory fraction and win threshold',()=>{
  const r=styleTerritoryAudit(['styled','styled','real','styled'],{winFraction:0.6});
  assert.equal(r.fraction,0.75);assert.equal(r.win,true);
  assert.equal(styleTerritoryAudit(['real','real']).win,false);
});
test('style erase step clamps and reports stall',()=>{
  assert.equal(styleEraseStep(0.9,0.5,0,1).next,1);
  assert.equal(styleEraseStep(0.1,0,0.5,1).next,0);
  assert.equal(styleEraseStep(0.5,0.2,0.2,1).stalled,true);
});
test('pipeline ledger exposes over-budget and unaccepted stage',()=>{
  const ok=pipelineStageLedger([{name:'concept',budget:10,spent:8,accepted:true},
    {name:'rebuild',budget:20,spent:20,accepted:true}]);
  assert.equal(ok.pass,true);assert.equal(ok.totalSpent,28);
  const bad=pipelineStageLedger([{name:'concept',budget:10,spent:15,accepted:false}]);
  assert.equal(bad.pass,false);assert.equal(bad.issues.length,2);
});
test('prompt provenance tiers never mix denominators',()=>{
  assert.equal(promptProvenance('verbatim').weight,1);
  assert.ok(promptProvenance('reference').weight<promptProvenance('verbatim').weight);
  assert.throws(()=>promptProvenance('vibes'),RangeError);
});
test('subagent division catches file ownership conflict',()=>{
  const ok=subagentDivisionAudit([
    {agent:'render',files:['render.js'],interface:'frame(t)'},
    {agent:'audio',files:['audio.js'],interface:'cue(t)'}]);
  assert.equal(ok.pass,true);assert.equal(ok.files,2);
  const bad=subagentDivisionAudit([
    {agent:'a',files:['main.js'],interface:'x'},
    {agent:'b',files:['main.js']}]);
  assert.equal(bad.pass,false);assert.equal(bad.conflicts.length,1);
  assert.ok(bad.issues.some(i=>i.includes('no-interface')));
});
