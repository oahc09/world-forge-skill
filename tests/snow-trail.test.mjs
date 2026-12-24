import{test}from'node:test';import assert from'node:assert/strict';
import{makeSnowField,stampTrail,trailAudit,coverFidelity}
from'../adapters/threejs/detail/snow-trail.js';
test('压痕下陷边缘隆起体积守恒',()=>{
  const f=makeSnowField(21,21,1);const before=Float64Array.from(f.depth);
  const r=stampTrail(f,2,10,18,10,2,0.5);
  assert.ok(r.removed>0);assert.equal(r.conserved,true);
  const a=trailAudit(before,f.depth);
  assert.equal(a.conserved,true);assert.ok(a.minDepth<1);
  assert.ok(Math.max(...f.depth)>1)});
test('压痕不穿透雪深',()=>{
  const f=makeSnowField(11,11,0.2);stampTrail(f,1,5,9,5,2,10);
  assert.ok(Math.min(...f.depth)>=0)});
test('封面保真门',()=>{
  assert.equal(coverFidelity([0.5,0.4,0.3],[0.51,0.4,0.3]).ok,true);
  assert.equal(coverFidelity([0.5,0.4,0.3],[0.9,0.4,0.3]).ok,false)});
