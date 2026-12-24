import{test}from'node:test';import assert from'node:assert/strict';
import{variantAssign,shellBlurRadius,transmissionOrder,softHardContrast}
from'../adapters/threejs/detail/nested-transmission.js';
test('变体均衡且同种子可复现',()=>{
  const a=variantAssign(125,4,7);assert.deepEqual(a,variantAssign(125,4,7));
  const c=[0,0,0,0];a.forEach(v=>c[v]++);
  assert.ok(Math.max(...c)-Math.min(...c)<=1);assert.equal(a.length,125)});
test('模糊随粗糙厚度增随距离减',()=>{
  assert.ok(shellBlurRadius(0.02,0.6,1)>shellBlurRadius(0.02,0.3,1));
  assert.ok(shellBlurRadius(0.02,0.6,1)>shellBlurRadius(0.02,0.6,4));
  assert.throws(()=>shellBlurRadius(0.02,1.5,1),RangeError)});
test('透射序远及近且overdraw账',()=>{
  const r=transmissionOrder([{depth:1,area:0.5},{depth:3,area:0.5},{depth:2,area:0.5}],1.2);
  assert.deepEqual(r.order,[1,2,0]);assert.equal(r.overdraw,1.5);
  assert.equal(r.withinBudget,false)});
test('软硬对比分开判',()=>{
  const good=softHardContrast(0.1,0.8,0.75);
  assert.equal(good.frameReads,true);assert.equal(good.contentSoftened,true);
  const bad=softHardContrast(0.75,0.8,0.1);
  assert.equal(bad.frameReads,false);assert.equal(bad.contentSoftened,false)});
