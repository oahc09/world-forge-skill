import{test}from'node:test';import assert from'node:assert/strict';
import{dials,directionAudit,refPlanAudit,checkPlan,checkFlags,slopAudit,roundDecision,motionAudit,shipProof}from'../adapters/threejs/detail/world-taste.js';

test('dials default and monotonic budgets',()=>{
  const d=dials();assert.deepEqual([d.realism,d.density,d.life],[6,7,6]);
  assert.ok(dials({density:10}).instanceScale>dials({density:1}).instanceScale);
  assert.equal(dials({realism:2}).materialTier,'flat');
  assert.throws(()=>dials({life:11}),RangeError);
});
test('one direction per phase, night needs day',()=>{
  const g={name:'golden',phase:'day',signature:'glint path',killsIt:['flat water']};
  assert.ok(directionAudit([g]).ok);
  assert.ok(directionAudit([g,{...g,phase:'night'}]).ok);
  assert.ok(!directionAudit([{...g,phase:'night'}]).ok);
  assert.ok(directionAudit([{...g,phase:'night'}],{nightBrief:true}).ok);
  assert.ok(!directionAudit([g,g]).ok);
});
test('refs per camera credited numeric never ship',()=>{
  const mk=(camera)=>({camera,credit:'A',license:'cc-by',source:'commons',observations:['shadow rgb 90,80,140']});
  assert.ok(refPlanAudit(['hero','wide'],[mk('hero'),mk('hero'),mk('wide'),mk('wide'),mk('wide')]).ok);
  assert.ok(!refPlanAudit(['hero'],[mk('hero')]).ok);
  assert.ok(!refPlanAudit(['hero'],[mk('hero'),{...mk('hero'),ship:true}]).ok);
  assert.ok(!refPlanAudit(['hero'],[mk('hero'),{...mk('hero'),observations:['nice']}]).ok);
});
test('check plan cameras slowmo proof',()=>{
  assert.deepEqual(checkPlan({moves:true,hasTimeScale:true}).cameras,['hero','wide','ground','away','motion']);
  assert.equal(checkPlan({moves:true}).slowmo,null);
  assert.equal(checkPlan().hud,0);
});
test('flags split must-fix from look-at',()=>{
  assert.equal(checkFlags({blank:true}).verdict,'must-fix');
  assert.equal(checkFlags({flatBottomThird:true}).verdict,'must-fix');
  assert.equal(checkFlags({greenHueSpread:0.01,foliageShare:0.4}).verdict,'look-at');
  assert.equal(checkFlags({fps:20,softwareRenderer:true}).verdict,'no-auto-flags-judge-by-eye');
  assert.ok(checkFlags({slowmoDelta:0}).warn.includes('slowmo-frozen-or-unwired'));
});
test('slop audit categories not averaged',()=>{
  assert.ok(slopAudit([]).done);
  const s=slopAudit(['one-green','foot-slide']);
  assert.equal(s.total,2);assert.equal(s.byCat.color.length,1);assert.equal(s.byCat.motion.length,1);
  assert.ok(!slopAudit(['mystery']).done);
});
test('two rounds then change approach',()=>{
  assert.equal(roundDecision({rounds:1,failing:true}),'fix-biggest-difference');
  assert.equal(roundDecision({rounds:2,failing:true}),'change-approach');
  assert.equal(roundDecision({rounds:5,failing:false}),'done');
});
test('motion slide rider idle slope',()=>{
  assert.ok(motionAudit({speed:3,stride:1.5,cyclesPerSec:2,riderParent:'hips',idleAmp:0.02,slopeAlign:0.5}).ok);
  assert.ok(motionAudit({speed:4,stride:1.5,cyclesPerSec:2}).issues.includes('foot-slide'));
  assert.ok(motionAudit({speed:3,stride:1.5,cyclesPerSec:2,riderParent:'root',idleAmp:0}).issues.length===2);
});
test('ship proof completeness',()=>{
  const p={contactSheetClean:true,heroVsRef:true,moves:true,slowmoStrip:true,remainingDiffs:'far hills sharper: budget',heroAtSec:0.5,hudParam:true,camParam:true};
  assert.ok(shipProof(p).ok);
  assert.ok(shipProof({...p,slowmoStrip:false}).missing.includes('slowmo-strip'));
  assert.ok(shipProof({...p,heroAtSec:2}).missing.includes('hero-not-first-second'));
});
