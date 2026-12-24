import{test}from'node:test';import assert from'node:assert/strict';
import{strikeOutcome,safeEnergy,detachedChunks,excavationComplete,
appraisal,gestureClassify}from'../adapters/threejs/detail/fragile-excavation.js';
test('冰厚足够重击不伤玻璃',()=>{
  assert.equal(strikeOutcome(5,2).damage,0);});
test('贴近重击必伤且分级',()=>{
  const r=strikeOutcome(5,0.05);assert.ok(r.damage>0);
  assert.notEqual(r.grade,'intact');});
test('安全力度随冰厚指数涨且与衰减互逆',()=>{
  assert.ok(safeEnergy(1)>safeEnergy(0.2));
  assert.ok(Math.abs(strikeOutcome(safeEnergy(0.5),0.5).transmitted-1)<1e-9);});
test('未断开碎块不掉断开才掉',()=>{
  const r=detachedChunks(['core','a','b','c'],
    [['core','a'],['a','b'],['b','c']],['a']);
  assert.deepEqual(r.detached,['b','c']);
  assert.deepEqual(detachedChunks(['core','a'],[['core','a']],[]).detached,[]);});
test('完成判定不要求敲满',()=>{
  assert.equal(excavationComplete(95,100,0.05).complete,true);
  assert.equal(excavationComplete(50,100,0.5).complete,false);});
test('鉴定价完好度折价损伤单报',()=>{
  assert.equal(appraisal(1000,0).price,1000);
  assert.equal(appraisal(1000,0.5).price,500);
  assert.equal(appraisal(1000,0.5).verdict,'damaged');});
test('手势消歧四类+取消区',()=>{
  assert.equal(gestureClassify({durationMs:100,displacement:2}),'tap');
  assert.equal(gestureClassify({durationMs:600,displacement:2}),'heavy-strike');
  assert.equal(gestureClassify({durationMs:300,displacement:80}),'rotate');
  assert.equal(gestureClassify({durationMs:800,displacement:90,
    angularSweepDeg:300,startedOutside:true}),'roll');
  assert.equal(gestureClassify({durationMs:200,displacement:16}),'cancel');});
