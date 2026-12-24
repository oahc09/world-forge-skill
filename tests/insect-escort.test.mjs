import{test}from'node:test';import assert from'node:assert/strict';
import{tripodGait,gaitPhaseFromDistance,elytraTransition,butterflyFlight,
escortTargets,escortLedger,layeredPathAudit}from'../adapters/threejs/detail/insect-escort.js';
test('三足步态两组三角支撑交替',()=>{
  const a=tripodGait(0.25),b=tripodGait(0.75);
  assert.equal(a.filter(l=>l.stance).length,3);
  assert.equal(b.filter(l=>l.stance).length,3);
  assert.notDeepEqual(a.filter(l=>l.stance).map(l=>l.id),
    b.filter(l=>l.stance).map(l=>l.id));});
test('相位由位移驱动',()=>assert.equal(gaitPhaseFromDistance(2,0.5),4));
test('鞘翅逐级开合,展开期禁移动,跳级拒绝',()=>{
  assert.equal(elytraTransition('closed','elytra-up').canMove,false);
  assert.equal(elytraTransition('wings-out','flying').canMove,true);
  assert.equal(elytraTransition('closed','flying').ok,false);});
test('蝴蝶扑翼升力滑翔掉高',()=>{
  assert.ok(butterflyFlight(0.3).verticalVelocity>0);
  assert.equal(butterflyFlight(0.8).mode,'glide');
  assert.ok(butterflyFlight(0.8).verticalVelocity<0);});
test('护送目标钳高度带+掉队追赶+卡住补救',()=>{
  const r=escortTargets([10,0,5],[
    {id:'ant',domain:'ground',pos:[0,0,0]},
    {id:'fly',domain:'air',pos:[9,0,1],stillSeconds:3}]);
  assert.equal(r[0].target[2],0);assert.ok(r[0].catchUp>1);
  assert.ok(r[1].target[2]<=3);assert.equal(r[1].stuck,true);});
test('高度带越移动域抛错',()=>
  assert.throws(()=>escortTargets([0,0,0],[{id:'x',domain:'ground',heightBand:[0,2]}])));
test('到家账本全员才完成',()=>{
  const r=escortLedger([{id:'a',pos:[0,0],arrivedAt:5},{id:'b',pos:[9,9]}],[0,0],1);
  assert.equal(r.complete,false);assert.deepEqual(r.missing,['b']);});
test('分层换层须经过渡点',()=>{
  const path=[{layer:'ground',at:'a'},{layer:'leaf',at:'stem'}];
  assert.equal(layeredPathAudit(path,[{from:'ground',to:'leaf',at:'stem'}]).ok,true);
  assert.equal(layeredPathAudit(path,[]).ok,false);});
