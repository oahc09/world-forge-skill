import{test}from'node:test';import assert from'node:assert/strict';
import{dungeonGraphAudit,clearanceAudit,dungeonIdentity,conductSurface,
reactiveTick,skinAudit,gripSolve}from'../adapters/threejs/detail/mengto-increment.js';
test('地牢连通且有环过,单线无环报',()=>{
  assert.equal(dungeonGraphAudit([{id:'a'},{id:'b'},{id:'c'}],
    [['a','b'],['b','c'],['c','a']]).ok,true);
  const r=dungeonGraphAudit([{id:'a'},{id:'b'}],[['a','b']]);
  assert.equal(r.ok,false);assert.ok(r.issues.some(i=>i.includes('无回路')));});
test('不连通报',()=>assert.equal(
  dungeonGraphAudit([{id:'a'},{id:'b'}],[]).ok,false));
test('净空审计宽通道过窄桥不过',()=>{
  const wide=['#####','#...#','#...#','#...#','#####'];
  assert.equal(clearanceAudit(wide,[1,2],[3,2]).ok,true);
  const narrow=['#####','#...#','##.##','#...#','#####'];
  assert.equal(clearanceAudit(narrow,[1,1],[3,3]).ok,false);});
test('种子流分流且含版本',()=>{
  const a=dungeonIdentity(42,'v1'),b=dungeonIdentity(42,'v1');
  assert.deepEqual(a,b);assert.notEqual(a.layout,a.decorate);
  assert.throws(()=>dungeonIdentity(42,''));});
test('反应表面同层传导跨层须作者边',()=>{
  const cells=[{id:'a',surface:'water',layer:0},{id:'b',surface:'water',layer:0},
    {id:'c',surface:'water',layer:1},{id:'d',surface:'stone',layer:0}];
  assert.deepEqual(conductSurface(cells,[['a','b'],['b','c'],['a','d']],'a'),['a','b']);
  assert.deepEqual(conductSurface(cells,
    [['a','b'],{0:'b',1:'c',authored:true}],'a'),['a','b','c']);});
test('对角无双正交路不传导',()=>{
  const cells=[{id:'a',surface:'water',layer:0},{id:'b',surface:'water',layer:0}];
  assert.deepEqual(conductSurface(cells,[{0:'a',1:'b',diagonal:true}],'a'),['a']);});
test('反应同tick不连锁',()=>{
  const next=reactiveTick({a:'wet',b:'dry'},
    [{cell:'a',from:'wet',to:'charged'},{cell:'b',from:'charged',to:'hurt'}]);
  assert.equal(next.a,'charged');assert.equal(next.b,'dry');});
test('蒙皮审计索引权重克隆',()=>{
  assert.equal(skinAudit([{id:'p',palette:[0,1],weights:[[0.5,0.5]]}],2).ok,true);
  const r=skinAudit([{id:'p',palette:[9],weights:[[0.2]],
    cloned:true}],2);
  assert.equal(r.ok,false);assert.ok(r.issues.length>=3);});
test('握把解算',()=>{
  assert.deepEqual(gripSolve([10,5],[1,0],0),[9,5]);
  const r=gripSolve([0,0],[1,0],Math.PI/2);
  assert.ok(Math.abs(r[0])<1e-9&&Math.abs(r[1]+1)<1e-9);});
