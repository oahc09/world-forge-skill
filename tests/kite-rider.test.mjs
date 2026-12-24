import{test}from'node:test';import assert from'node:assert/strict';
import{apparentWind,windWindowFactor,kiteLift,lineSag,chargeJump,landingCheck}
from'../adapters/threejs/detail/kite-rider.js';
test('表观风随骑手速度变',()=>{
  assert.equal(apparentWind([10,0],[0,0]).speed,10);
  assert.equal(apparentWind([10,0],[10,0]).speed,0);
  assert.ok(apparentWind([0,10],[10,0]).speed>10)});
test('风窗中央低空最大边缘为零',()=>{
  assert.ok(windWindowFactor(0,10)>windWindowFactor(60,10));
  assert.ok(Math.abs(windWindowFactor(90,10))<1e-9);
  assert.ok(Math.abs(windWindowFactor(0,90))<1e-9);
  assert.throws(()=>windWindowFactor(120,10),RangeError)});
test('升力平方律与绳垂度',()=>{
  assert.ok(Math.abs(kiteLift(20,10)/kiteLift(10,10)-4)<1e-9);
  assert.ok(lineSag(25,1000,0.1)<lineSag(25,100,0.1))});
test('蓄力跳钳制与落地斜坡判定',()=>{
  const j=chargeJump(2,5);assert.equal(j.capped,true);
  assert.ok(Math.abs(j.vy-6)<1e-9);
  assert.equal(landingCheck(5,20,25).ok,true);
  assert.equal(landingCheck(5,20,60).ok,false)});
