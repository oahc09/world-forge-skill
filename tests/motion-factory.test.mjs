import{test}from'node:test';import assert from'node:assert/strict';
import{routeAsset,turnaroundAudit,intakeAudit,cleanupPlan,silhouetteGate,
reviewRound,reviewStop,skipReport,effortChoice,movingContact,stepFlexChain,
stepFloat,sampleStride,sampleDynamics}
from'../adapters/threejs/detail/motion-factory.js';
test('分工路由脸身体不走代码',()=>{
  assert.equal(routeAsset('wall').route,'code');
  assert.equal(routeAsset('face').route,'image-to-3d');
  assert.equal(routeAsset('body-motion').route,'mocap');
  assert.equal(routeAsset('camera-motion').route,'code');
  assert.throws(()=>routeAsset('vibes'),RangeError)});
test('三视图门缺背视图与细节不一致都拦',()=>{
  const det=['scarf','backpack','belt','boots'];
  const view={pose:'A',light:'flat',background:'plain',details:det};
  assert.equal(turnaroundAudit({front:view,side:view,back:view},det).ok,true);
  assert.equal(turnaroundAudit({front:view,side:view},det).ok,false);
  const bad={...view,details:['scarf']};
  assert.equal(turnaroundAudit({front:view,side:view,back:bad},det).ok,false)});
test('入场审计只报不动',()=>{
  const m={triangles:90000,meshes:3,nonManifold:12,loose:0,
    heightM:1.9,targetHeightM:1.7,origin:[0,0.2,0],texturePx:1024};
  const r=intakeAudit(m);
  assert.equal(r.ok,false);assert.ok(r.issues.length>=3);
  assert.equal(m.triangles,90000)});
test('清理密度脸手优先剪影变就停',()=>{
  const p=cleanupPlan(['body','face','hands'],70000);
  assert.ok(p.density.face>p.density.body);
  assert.equal(p.keepSource,'SOURCE');
  assert.equal(silhouetteGate(0.99).ok,true);
  assert.equal(silhouetteGate(0.8).ok,false)});
test('评审只修最低分渲染没变不许涨分',()=>{
  const s={silhouette:9,proportions:6,materials:8,light:8,composition:9};
  const r=reviewRound(s,'h1','h1');
  assert.equal(r.lowest,'proportions');
  assert.equal(r.scoreRaiseAllowed,false);
  assert.equal(reviewRound(s,'h1','h2').scoreRaiseAllowed,true);
  assert.equal(reviewStop([{allPass:true}]).stop,true);
  assert.equal(reviewStop([r,r,r,r,r]).stop,true)});
test('跳步必须声明静默缩减判失败',()=>{
  assert.equal(skipReport(['a','b'],['a'],[{step:'b',why:'budget'}]).ok,true);
  const r=skipReport(['a','b'],['a']);
  assert.equal(r.ok,false);assert.deepEqual(r.silent,['b'])});
test('档位选满足门槛最便宜',()=>{
  const tiers=[{name:'low',score:59,cost:1},{name:'high',score:61,cost:2.12},
    {name:'max',score:65,cost:11.37}];
  assert.equal(effortChoice(tiers,61).tier,'high');
  assert.equal(effortChoice(tiers,99).tier,null)});

test('双动球高速对穿求首撞，随动系还原世界点',()=>{
  const a={from:[-5,0,0],to:[5,0,0],radius:1};
  const b={from:a.to,to:a.from,radius:1};
  const hit=movingContact(a,b);
  assert.equal(hit.t,.4);
  assert.deepEqual(hit.point,[0,0,0]);
  assert.equal(movingContact(a,{...b,to:[15,0,0]}).hit,false);
});
test('枝链回传扭矩、定长与相对限位，柔绳允许更大偏转',()=>{
  const {links}=stepFlexChain([{}, {angle:.3}],.001,{gravity:0});
  assert.ok(links[0].velocity>0&&links[1].velocity<0);
  const bend=stiffness=>stepFlexChain([{limit:.3,stiffness},{limit:.2,stiffness}],
    .3,{gravity:0,wind:6});
  const rope=bend(0),branch=bend(30);
  assert.ok(rope.points[2][0]>branch.points[2][0]);
  assert.ok(rope.links[0].angle<=.3&&rope.links[1].angle-rope.links[0].angle<=.2);
  assert.ok(Math.abs(Math.hypot(...rope.points[2].map((x,i)=>x-rope.points[1][i]))-1)<1e-12);
});
test('浮箱半浸平衡、流体反冲守恒、干地摩擦消能',()=>{
  const box={position:[0,0,0],velocity:[0,0,0],mass:500,area:1,height:1};
  const r=stepFloat({...box,flow:[2,0,0]});
  assert.equal(r.wet,.5);assert.equal(r.velocity[1],0);
  assert.ok(r.velocity[0]>0&&r.wake>0);
  assert.ok(Math.abs(500*r.velocity[0]+100*r.flow[0]-200)<1e-10);
  const dry=stepFloat({...box,waterY:-1,velocity:[1,0,0],bedY:-.5,wind:[1,0,0]});
  assert.ok(dry.grounded&&dry.wake===0&&dry.velocity[0]<.99);
});
test('四足着地锁足、腾空无支撑、过大步幅声明不可达',()=>{
  const a=sampleStride({distance:.1}),b=sampleStride({distance:.2});
  assert.ok(a.legs[0].contact&&b.legs[0].contact&&a.reachable);
  assert.ok(Math.abs(a.legs[0].x-b.legs[0].x)<1e-12);
  const footX=distance=>sampleStride({distance}).legs[0].x;
  assert.ok(Math.abs(footX(1)-footX(1-1e-6))/1e-6<1e-4);
  assert.ok(Number.isFinite(a.supportX)&&a.com[1]!==b.com[1]);
  const flight=sampleStride({distance:.45,gait:'quad.bound'});
  assert.ok(flight.airborne&&flight.supportX===null);
  assert.equal(sampleStride({distance:0,stride:5}).reachable,false);
});
test('风响应可倒采样，跨循环不突变且无风归零',()=>{
  const at=time=>sampleDynamics({time,seed:42});
  assert.deepEqual(at(8),at(0));
  assert.deepEqual(at(-.25),at(7.75));
  const h=.00001;
  for(const key of ['bend','wake']){
    assert.ok(Math.abs(at(h)[key]+at(-h)[key]-2*at(0)[key])<1e-8);
    assert.equal(sampleDynamics({time:1,wind:0})[key],0);
  }
});
