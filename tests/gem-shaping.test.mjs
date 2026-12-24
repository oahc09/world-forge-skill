import{test}from'node:test';import assert from'node:assert/strict';
import{templateFit,guideLineClass,cutRate,scratchStage}
from'../adapters/threejs/detail/gem-shaping.js';
test('欠削过削分账过削权重双倍',()=>{
  const under=templateFit([{sd:0.1,area:1},{sd:0,area:1}]);
  const over=templateFit([{sd:-0.1,area:1},{sd:0,area:1}]);
  assert.ok(over.fitScore<under.fitScore);
  assert.equal(over.overVolume,0.1);assert.equal(under.done,false);
  assert.equal(templateFit([{sd:0,area:1}]).done,true)});
test('引导线三类',()=>{
  assert.equal(guideLineClass(0.5,true),'silhouette');
  assert.equal(guideLineClass(0.5,false),'front');
  assert.equal(guideLineClass(-0.5,false),'back')});
test('工具足迹匹配与过冲风险',()=>{
  assert.ok(cutRate('precision',1,0.15).rate>cutRate('disc',1,0.15).rate*0.2);
  assert.equal(cutRate('disc',1,0.1).overshootRisk,true);
  assert.throws(()=>cutRate('laser',1,1),RangeError)});
test('划痕阶段信号与横切有效',()=>{
  const s=[{angleDeg:0,depth:0.03},{angleDeg:10,depth:0.02}];
  assert.equal(scratchStage(s,90).readyForCloth,true);
  assert.equal(scratchStage(s,90).clothEffective,true);
  assert.equal(scratchStage(s,5).clothEffective,false)});
