import{test}from'node:test';import assert from'node:assert/strict';
import{gustBend,clothTug,thawStep,blossomReady,seedVortex,flickScatter,patchBudget,breezeGain}
from'../adapters/threejs/detail/tactile-patch.js';
test('扫风衰减与涟漪延迟',()=>{
  assert.ok(gustBend(1,0).bend>gustBend(1,0.2).bend);
  assert.equal(gustBend(1,0.5).bend,0);
  assert.ok(gustBend(1,0.3).delaySec>gustBend(1,0.1).delaySec)});
test('拽布钉边不动自由边动',()=>{
  assert.equal(clothTug(0.3,0,1).localDisp,0);
  assert.ok(clothTug(0.3,1,1).localDisp>clothTug(0.3,0.5,1).localDisp);
  assert.ok(clothTug(0.3,0,1).strain>clothTug(0.3,1,1).strain)});
test('慢描融霜快扫不融且回冻',()=>{
  const slow=thawStep(1,0.05,1),fast=thawStep(1,3,1);
  assert.ok(slow.frost<fast.frost);
  assert.ok(thawStep(0.2,0,10,0).frost>0.2)}); // no melt -> refreezes up
test('开花双门',()=>{
  assert.equal(blossomReady(2,0.2).ready,true);
  assert.equal(blossomReady(2,0.8).ready,false);
  assert.equal(blossomReady(0.5,0.2).ready,false)});
test('种子涡升空阈值与flick双门',()=>{
  assert.equal(seedVortex(2,0.2).airborne,false);
  assert.equal(seedVortex(30,0.3).airborne,true);
  assert.equal(flickScatter(1,1).scattered,true);
  assert.equal(flickScatter(0.1,1).scattered,false)});
test('一平方米预算与风声跟手',()=>{
  assert.equal(patchBudget(1,20000,'fine').ok,true);
  assert.equal(patchBudget(1,20000,'light').ok,false);
  assert.ok(breezeGain(2,0,1).gain>breezeGain(0,0,1).gain);
  assert.throws(()=>patchBudget(1,100,'mega'),RangeError)});
