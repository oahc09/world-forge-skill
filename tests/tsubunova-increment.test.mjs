import{test}from'node:test';import assert from'node:assert/strict';
import{createSkillSignal,weaponTrail,castIntercept,
gatheringPos}from'../adapters/threejs/detail/tsubunova-increment.js';
test('信号路由蓄力释放终端只认一次',()=>{
  const s=createSkillSignal();
  assert.equal(s.send('hit',0),false);assert.equal(s.state,'idle');
  assert.equal(s.send('charge',0),true);
  assert.equal(s.send('release',0.6),true);
  assert.ok(Math.abs(s.strength-0.5)<1e-9);
  assert.equal(s.send('hit',1),true);
  assert.equal(s.send('ground',1.1),false);assert.equal(s.terminal,'hit');});
test('cancel中断防挂着,未知信号不改状态',()=>{
  const s=createSkillSignal();s.send('charge',0);s.send('release',0.2);
  assert.equal(s.send('bogus',0.3),false);assert.equal(s.state,'flying');
  assert.equal(s.send('cancel',0.4),true);assert.equal(s.terminal,'cancel');});
test('武器拖尾静止不出传送清历史',()=>{
  const still=weaponTrail([{t:0,grip:[0,0],tip:[1,0]},
    {t:0.05,grip:[0,0],tip:[1,0]}],0.05);
  assert.equal(still.still,true);assert.deepEqual(still.segments,[]);
  const tp=weaponTrail([{t:0,grip:[0,0],tip:[1,0]},
    {t:0.05,grip:[9,0],tip:[10,0]},{t:0.1,grip:[9,0],tip:[10.5,0]}],0.1);
  assert.equal(tp.segments.length,2);});
test('拖尾过期采样裁剪',()=>{
  const r=weaponTrail([{t:0,grip:[0,0],tip:[0,0]},
    {t:1,grip:[0,0],tip:[1,0]},{t:1.05,grip:[0,0],tip:[1.4,0]}],1.05,0.18);
  assert.equal(r.segments.length,2);});
test('Cast拦截静止与移动目标',()=>{
  const hit=castIntercept([0,0,0],[10,0,0],0,[5,0,0],0.5);
  assert.equal(hit.hit,true);assert.ok(Math.abs(hit.t-0.45)<0.01);
  assert.equal(castIntercept([0,0,0],[10,0,0],0,[5,5,0],0.5).hit,false);
  const moving=castIntercept([0,0,0],[10,0,0],0,[5,0,0],0.5,[2,0,0]);
  assert.ok(moving.t>hit.t);});
test('聚集半径随年龄收缩',()=>{
  const e=[0,1,0];
  const d=t=>Math.hypot(...gatheringPos(0.3,t,e).map((v,i)=>v-e[i]));
  assert.ok(d(1.5)<d(0.1));});
