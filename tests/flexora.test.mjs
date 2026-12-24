import {test} from 'node:test';import assert from 'node:assert';
import {columnLoadShare,releaseDoseAudit,creepRelease,recoilAudit,
 plyCascade,layerLoadTransfer,representationSelect,weakZoneAudit,
 bakeCarryoverAudit} from '../adapters/threejs/detail/flexora.js';

test('slipped column sheds load to neighbours, conserved',()=>{
  const r=columnLoadShare([1,1,1,1,1],[2]);
  assert.equal(r.conserved,true);assert.equal(r.loads[2],0);
  assert.ok(r.loads[1]>r.loads[0]);
  assert.throws(()=>columnLoadShare([1],[0]))});
test('dose-response monotone with threshold',()=>{
  const r=releaseDoseAudit([{dose:1,dropped:99},{dose:2,dropped:59}]);
  assert.equal(r.verdict,'dose-response-ok');
  assert.equal(releaseDoseAudit([{dose:1,dropped:10},
    {dose:2,dropped:20}]).verdict,'non-monotone');
  const t=releaseDoseAudit([{dose:0.1,dropped:0},
    {dose:0.3,dropped:10},{dose:1,dropped:99}]);
  assert.equal(t.thresholdDose,0.3)});
test('creep: held grips still drop stitches, strength slows',()=>{
  const a=creepRelease({holdFrames:8,load:2,strength:1,alreadyDropped:73});
  const b=creepRelease({holdFrames:8,load:2,strength:2,alreadyDropped:73});
  assert.ok(a.added>0);assert.ok(b.added<a.added);
  assert.equal(creepRelease({holdFrames:8,load:0}).added,0)});
test('recoil: loops stay open, ladder unmoved, rim lift separate',()=>{
  const r=recoilAudit({openBefore:10,openAfter:9.5,
    ladderBefore:5,ladderAfter:5,rimLiftMm:6.1});
  assert.equal(r.verdict,'loops-stay-open');assert.equal(r.ladderMoved,false);
  assert.equal(recoilAudit({openBefore:10,openAfter:4,
    ladderBefore:5,ladderAfter:3}).verdict,'recoil-suspect')});
test('ply cascade breaks in strength order across frames',()=>{
  const r=plyCascade([{strength:16},{strength:17},
    {strength:18},{strength:19}],1);
  assert.equal(r.cascade,true);assert.equal(r.order[0].i,0);
  assert.ok(r.distinctFrames>1)});
test('layer transfer sheds outer load to inner, conserved',()=>{
  const r=layerLoadTransfer({outerLoad:10,innerLoad:5,outerBroken01:0.4});
  assert.equal(r.outer,6);assert.equal(r.inner,9)});
test('representation by visibility',()=>{
  assert.equal(representationSelect({featurePx:1}).mode,'sheet');
  assert.equal(representationSelect({featurePx:6,needStrand:true}).mode,'loops');
  assert.equal(representationSelect({featurePx:6,meshOpening:true}).mode,'fishnet');
  assert.equal(representationSelect({featurePx:6}).mode,'sheet')});
test('weak zone paint and refine bounds',()=>{
  assert.equal(weakZoneAudit({fixed:1,grips:1,weak:1}).verdict,'fitted');
  assert.deepEqual(weakZoneAudit({fixed:1,grips:0,weak:1}).missing,['grips']);
  assert.equal(weakZoneAudit({fixed:1,grips:1,weak:1,
    refinedOutsideWeak:2}).verdict,'refine-outside-weak')});
test('bake carryover: rig kept, silent loss fails',()=>{
  assert.equal(bakeCarryoverAudit({sourceEditable:true,cacheSeparate:true,
    carried:['uv','material','color']}).verdict,'bake-ok');
  assert.equal(bakeCarryoverAudit({sourceEditable:true,cacheSeparate:true,
    carried:['uv']}).verdict,'silent-carryover-loss');
  assert.equal(bakeCarryoverAudit({sourceEditable:false,cacheSeparate:true,
    carried:['uv','material','color']}).verdict,'rig-not-kept')});
