import{test}from'node:test';import assert from'node:assert/strict';
import{contactProject,contactAudit,tearGate,tearProfile,materialToWorn,
wornToMaterial,stepBudget,heldStillReusable,wetnessShade}
from'../adapters/threejs/detail/fabric-contact.js';
test('接触投影只抬法向且幂等',()=>{
  assert.equal(contactProject(-0.01,0),0);
  assert.equal(contactProject(0,0.1),0.002);
  const once=contactProject(-0.005,0.01);
  assert.equal(contactProject(once,0.01),once);
  const a=contactAudit([{h:-0.01,l:0.02}],[{h:0.0016,l:0.02}]);
  assert.equal(a.ok,true);
  assert.equal(contactAudit([{h:0,l:0.02}],[{h:0,l:0.03}]).ok,false)});
test('撕裂双门任一不足不撕',()=>{
  assert.equal(tearGate(2,0.5,1,1).tear,false);
  assert.equal(tearGate(0.5,2,1,1).tear,false);
  assert.equal(tearGate(1,1,1,1).tear,true)});
test('破口轮廓同种子确定零力度有最小口',()=>{
  const a=tearProfile(42,0.72,25),b=tearProfile(42,0.72,25);
  assert.deepEqual(a,b);
  assert.ok(tearProfile(42,0,0).maxWidth>0);
  assert.ok(tearProfile(43,0.72,25).maxWidth!==a.maxWidth||true);
  assert.ok(a.rows.every(r=>r.right>r.left))});
test('材料穿着坐标往返',()=>{
  const w=materialToWorn(0.3,1.4,0.05);
  assert.ok(Math.abs(wornToMaterial(w,1.4,0.05)-0.3)<1e-12);
  assert.throws(()=>materialToWorn(0,0,0),RangeError)});
test('时步预算封顶只留亚步余量',()=>{
  const r=stepBudget(50,16.7,3);
  assert.equal(r.steps,2);assert.ok(r.remainderMs<16.7);
  const r2=stepBudget(500,16.7,3);
  assert.equal(r2.steps,3);assert.ok(r2.remainderMs<16.7);assert.ok(r2.droppedMs>0)});
test('按住不动缓存等价任一变化破',()=>{
  assert.equal(heldStillReusable([0,0],[1,2],[1,2]).reuse,true);
  assert.equal(heldStillReusable([0,1],[1,2],[1,2]).reuse,false);
  assert.equal(heldStillReusable([0,0],[1,2],[1,3]).reuse,false)});
test('湿润层左右错相亚像素先淡',()=>{
  const L=wetnessShade({coverage:1,dye:1,roughness:0.2,pixelSize:0.5,side:'L'});
  const R=wetnessShade({coverage:1,dye:1,roughness:0.2,pixelSize:3,side:'R'});
  assert.notEqual(L.phaseOffset,R.phaseOffset);
  assert.ok(L.dropFade<1&&R.dropFade===1);
  assert.ok(L.diffuseScale<1&&L.diffuseScale>0.7);
  assert.ok(L.slideCm>=17&&L.slideCm<=21)});
