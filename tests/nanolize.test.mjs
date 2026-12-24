import{test}from'node:test';import assert from'node:assert/strict';
import{firewallAudit,checkValidity,outcomeAccount,deliveryGate,
 repairDecision,scopeGate,acceptMode,toleranceVerdict,spaceAudit,
 needSet,dividerSync,leanAudit,REUSE_ORDER}
 from'../adapters/threejs/detail/nanolize.js';
const ROLES={controller:{seen:['state']},author:{seen:['spec','source'],
 freshContext:true},testDesigner:{seen:['original']},verifier:{isModel:false}};
test('firewall ok and breaches caught',()=>{
 assert.equal(firewallAudit(ROLES).pass,true);
 assert.equal(firewallAudit({...ROLES,author:{seen:['tests'],
  freshContext:true}}).verdict,'firewall-breach');
 assert.equal(firewallAudit({...ROLES,author:{seen:[],freshContext:true,
  isHost:true}}).verdict,'host-as-author');
 assert.equal(firewallAudit({...ROLES,verifier:{isModel:true}}).pass,false)});
test('check validity needs stability + knockout notice',()=>{
 assert.equal(checkValidity({runsOnOriginal:['pass','pass'],
  knockoutNoticed:true,publicBehavior:true}).valid,true);
 assert.equal(checkValidity({runsOnOriginal:['pass','fail'],
  knockoutNoticed:true,publicBehavior:true}).valid,false);
 assert.equal(checkValidity({runsOnOriginal:['pass','pass'],
  knockoutNoticed:false,publicBehavior:true}).verdict,'knockout-unnoticed');
 assert.throws(()=>checkValidity({runsOnOriginal:['pass'],
  knockoutNoticed:true,publicBehavior:true}),RangeError)});
test('unrun is gap never pass, timeout is failure',()=>{
 const a=outcomeAccount(['pass','pass','unrun','out-of-scope']);
 assert.equal(a.deliverable,false);assert.equal(a.gap,1);assert.equal(a.denom,3);
 assert.equal(outcomeAccount(['pass','timeout']).regression,1);
 assert.equal(outcomeAccount(['pass','pass']).deliverable,true)});
test('pass binds exact files, partial/sentinel rejected',()=>{
 assert.equal(deliveryGate({testedHash:'a',currentHash:'a',
  checksRun:10,checksTotal:10}).pass,true);
 assert.equal(deliveryGate({testedHash:'a',currentHash:'b',
  checksRun:10,checksTotal:10}).verdict,'edited-after-test');
 assert.equal(deliveryGate({testedHash:'a',currentHash:'a',
  checksRun:9,checksTotal:10}).verdict,'partial-run');
 assert.equal(deliveryGate({testedHash:'a',currentHash:'a',
  checksRun:10,checksTotal:10,sentinelOk:false}).pass,false)});
test('repair stop rules',()=>{
 assert.equal(repairDecision({rounds:1,noProgressStreak:0,failures:0}).stop,true);
 assert.equal(repairDecision({rounds:6,noProgressStreak:0,failures:2}).verdict,
  'round-limit-restore-best');
 assert.equal(repairDecision({rounds:2,noProgressStreak:3,failures:2}).stop,true);
 assert.equal(repairDecision({rounds:2,noProgressStreak:1,failures:2}).stop,false)});
test('functionality before compression',()=>{
 assert.equal(scopeGate({scopeFixed:true,sizeTargetMet:false,
  capabilitiesDropped:0,allChecksPass:true,stillShrinking:false}).pass,true);
 assert.equal(scopeGate({scopeFixed:true,sizeTargetMet:false,
  capabilitiesDropped:1,allChecksPass:true,stillShrinking:false}).pass,false);
 assert.equal(scopeGate({scopeFixed:true,sizeTargetMet:true,
  capabilitiesDropped:0,allChecksPass:true,stillShrinking:true}).pass,false)});
test('accept mode selection',()=>{
 assert.equal(acceptMode({}).mode,'visual');
 assert.equal(acceptMode({requested:'exact'}).mode,'exact');
 assert.equal(acceptMode({deterministic:false}).mode,'tolerance');
 assert.equal(acceptMode({framesAsPictures:false}).mode,'exact');
 assert.equal(acceptMode({hasSpace:true}).mode,'exact')});
test('tolerance: structural never, jitter re-render once',()=>{
 assert.equal(toleranceVerdict({structuralDiff:true,jitterMax:1,
  candidateDiff:0}).pass,false);
 assert.equal(toleranceVerdict({jitterMax:1,candidateDiff:.5}).pass,true);
 assert.equal(toleranceVerdict({jitterMax:1,candidateDiff:2}).verdict,
  're-render-once');
 assert.equal(toleranceVerdict({jitterMax:1,candidateDiff:2,
  secondDiff:2}).verdict,'different');
 assert.equal(toleranceVerdict({jitterMax:1,candidateDiff:2,
  secondDiff:.5}).renders,2)});
test('hidden space pool',()=>{
 assert.equal(spaceAudit({declared:3,totalValues:20,samples:2,
  outputsNameValue:true}).pass,true);
 assert.equal(spaceAudit({declared:15,totalValues:20,samples:2,
  outputsNameValue:true}).pass,false);
 assert.equal(spaceAudit({declared:0,totalValues:30,samples:5,
  outputsNameValue:true}).pass,false)});
test('trace need-set lists excluded by dir',()=>{
 const n=needSet({tracked:['a/x.js','a/y.js','b/z.js'],read:['a/x.js']});
 assert.deepEqual(n.keep,['a/x.js']);assert.equal(n.excludedByDir.a,1);
 assert.equal(needSet({tracked:['a'],read:[],traceAvailable:false}).verdict,
  'trace-unavailable-all-tracked')});
test('divider sync half-frame bound',()=>{
 assert.equal(dividerSync({tA:3,tB:3.01,fps:30,divider:.4}).pass,true);
 assert.equal(dividerSync({tA:3,tB:3.1,fps:30,divider:.4}).pass,false);
 assert.equal(dividerSync({tA:3,tB:3,fps:30,divider:.4,
  meshSameFrame:false}).verdict,'mesh-not-same-frame');
 assert.throws(()=>dividerSync({tA:0,tB:0,fps:30,divider:2}),RangeError)});
test('lean reuse order and never-cut',()=>{
 assert.equal(REUSE_ORDER.length,5);
 assert.equal(leanAudit({chosen:'built-in',available:['installed-package']}).pass,true);
 assert.equal(leanAudit({chosen:'minimal-new',available:['reuse-project']}).pass,false);
 assert.equal(leanAudit({chosen:'built-in',available:[],cut:['license']}).pass,false);
 assert.equal(leanAudit({chosen:'built-in',available:[],cut:['picture-quality']}).pass,false)});
