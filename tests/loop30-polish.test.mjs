import{test}from'node:test';import assert from'node:assert/strict';
import{LOOP30_TARGETS,DOSE_LADDER,closenessDistance,closenessScore,
 roundDecision,pickDose,loopAudit}
 from'../adapters/threejs/detail/loop30-polish.js';
const F={mean:[.4,.4,.4],lum:.4,std:.2,sat:.3,dark:.1,bright:.05,edge:.02,
 lh:Array(8).fill(1/8),hh:Array(12).fill(1/12),corner:.35,center:.45,
 top:.5,bot:.3,left:.4,right:.4,mid:.5};
test('30 targets unique, histogram last',()=>{
 assert.equal(LOOP30_TARGETS.length,30);
 assert.equal(new Set(LOOP30_TARGETS).size,30);
 assert.equal(LOOP30_TARGETS.at(-1),'histogram-partial');
 assert.equal(LOOP30_TARGETS[0],'exposure-mean')});
test('identical stats score 100 distance 0',()=>{
 assert.equal(closenessDistance(F,F),0);
 assert.equal(closenessScore(F,F),100)});
test('farther stats score lower',()=>{
 const g={...F,lum:.9,sat:.9,mean:[.9,.1,.1]};
 assert.ok(closenessScore(g,F)<closenessScore(F,F))});
test('domain errors throw',()=>{
 assert.throws(()=>closenessScore({...F,lum:NaN},F),RangeError);
 assert.throws(()=>closenessScore({...F,mean:[1,2]},F),RangeError);
 assert.throws(()=>closenessScore({...F,lh:[1]},F),RangeError)});
test('keep only on measured gain',()=>{
 assert.equal(roundDecision({baseTrain:40,candTrain:41}).keep,true);
 assert.equal(roundDecision({baseTrain:40,candTrain:40}).verdict,
  'rollback-no-gain');
 assert.equal(roundDecision({baseTrain:40,candTrain:39}).keep,false)});
test('case floor guard blocks metric gaming',()=>{
 const d=roundDecision({baseTrain:40,candTrain:42,perCaseDelta:[3,-5]});
 assert.equal(d.keep,false);assert.equal(d.verdict,'rollback-case-floor');
 assert.equal(d.worstCaseDelta,-5)});
test('pickDose returns best ladder dose',()=>{
 const b=pickDose(d=>100-Math.abs(d-0.35)*10);
 assert.equal(b.dose,0.35);assert.ok(DOSE_LADDER.includes(0.02))});
test('loopAudit counts kept/dips/gains',()=>{
 const a=loopAudit([{train:39,held:28,all:34,kept:true},
  {train:41,held:27,all:37,kept:true},
  {train:41,held:27,all:37,kept:false},
  {train:52,held:47,all:50,kept:true}]);
 assert.equal(a.rounds,3);assert.equal(a.kept,2);assert.equal(a.rollbacks,1);
 assert.equal(a.heldDips,1);assert.equal(a.trainGain,13);
 assert.equal(a.heldGain,19);assert.equal(a.allGain,16)});
test('loopAudit flags non-monotonic kept round',()=>{
 const a=loopAudit([{train:40,held:30,all:35,kept:true},
  {train:39,held:31,all:35,kept:true}]);
 assert.equal(a.trainMonotonic,false)});
