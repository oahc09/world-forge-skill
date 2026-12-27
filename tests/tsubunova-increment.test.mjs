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

import{impactResponse,sprayDir,createReplay,replayTiming,replayStateAt,
createSkillPool,chargePowerMap,flipbookTrimPlan,atlasLayout,buildTriBVH,
sweptTriangleHit,traceMeshCollisions,meshCollisionBudget,qualityTierPlan,
retentionAudit}from'../adapters/threejs/detail/tsubunova-increment.js';
test('冲击响应反射解析值与材质分化',()=>{
  const r=impactResponse({material:'water',path:'reflect',
    normal:[0,1,0],incoming:[1,-1,0]});
  assert.ok(Math.abs(r.reflected[0]-Math.SQRT1_2)<1e-9);
  assert.ok(Math.abs(r.reflected[1]-Math.SQRT1_2)<1e-9);
  assert.equal(r.spray,'droplets+ripples');
  const metal=impactResponse({material:'metal'});
  assert.ok(metal.bounce>r.bounce); // 金属弹火花 > 水
  assert.throws(()=>impactResponse({material:'bogus'}),RangeError);
  assert.throws(()=>impactResponse({normal:[0,0,0]}),RangeError);});
test('连锁三跳与分裂三向,喷溅锥内',()=>{
  const chain=impactResponse({path:'chain',reach:1.5});
  assert.equal(chain.followUp.length,3);
  const split=impactResponse({path:'split',normal:[0,1,0],incoming:[0,-1,0]});
  assert.equal(split.followUp.length,3);
  for(let i=0;i<50;i++){const d=sprayDir(chain,i/50,(i*37%50)/50);
    assert.ok(d[1]>0.3,'喷溅朝法线半球');}});
test('回放账本分支时钟与hit-stop追赶',()=>{
  const rep=createReplay({hold:1.1,contact:'hit',hitStop:0.1});
  const routes={chargeAuthored:1.2,flight:0.9,hit:0.98,guard:0.48};
  const timing=replayTiming(rep,routes);
  assert.ok(Math.abs(timing.total-2.98)<1e-9);
  const guard=replayTiming(createReplay({hold:1.1,contact:'guard'}),routes);
  assert.ok(Math.abs(guard.total-2.48)<1e-9); // 换接触总长变
  const frozen=replayStateAt(rep,routes,2.05); // 接触段 hit-stop 内
  assert.equal(frozen.stage,'hit');assert.equal(frozen.local,0);
  const end=replayStateAt(rep,routes,2.98);
  assert.equal(end.done,true);
  assert.throws(()=>createReplay({hitStop:0.2}),RangeError);});
test('技能池ticket迟到终端不误杀复用slot',()=>{
  const pool=createSkillPool(2);
  const a=pool.acquire(),b=pool.acquire();
  assert.equal(pool.acquire(),0); // 池满
  assert.equal(pool.resolve(a),true);
  const c=pool.acquire(); // 复用 a 的 slot, 新代际
  assert.notEqual(c,a);
  assert.equal(pool.resolve(a),false); // 迟到终端
  assert.equal(pool.activeCount(),2);
  assert.equal(pool.resolve(c),true);assert.equal(pool.resolve(b),true);
  assert.equal(pool.audit().leaked,0);});
test('蓄力映射端点',()=>{
  const tap=chargePowerMap(0),full=chargePowerMap(1.2),over=chargePowerMap(9);
  assert.equal(tap.intensity,0.52);assert.equal(full.intensity,1);
  assert.equal(over.power,1);assert.equal(full.radius,1);});
test('flipbook共同裁边保pivot与图集矩形排gutter',()=>{
  const plan=flipbookTrimPlan([[40,40,215,215],[60,50,200,210]],256);
  assert.equal(plan.inset,38);assert.equal(plan.tile,180);
  const full=flipbookTrimPlan([[0,0,255,255]],256);
  assert.equal(full.inset,0);
  const sub=flipbookTrimPlan([[40,40,215,215]],256,{subrange:true});
  assert.equal(sub.loop,false);
  const atlas=atlasLayout(64,180);
  assert.equal(atlas.cols,8);assert.equal(atlas.rects.length,64);
  assert.equal(atlas.rects[0].x,2); // gutter 排除在矩形外
  assert.ok(atlas.rects[63].u1<=1);});
test('网格三角扫掠解析命中与BVH等暴力',()=>{
  const tri=[[0,0,-1],[2,0,-1],[0,2,-1]];
  const hit=sweptTriangleHit([0.5,0.5,1],[0.5,0.5,-2],tri);
  assert.ok(Math.abs(hit.t-2/3)<1e-9);
  assert.deepEqual(hit.normal,[0,0,1]);
  assert.equal(sweptTriangleHit([3,3,1],[3,3,-2],tri),null);
  const tris=[];for(let i=0;i<40;i++)
    tris.push([[i,0,0],[i+0.8,0,0],[i,0.8,0]]);
  const bvh=buildTriBVH(tris);
  const r=traceMeshCollisions([5.2,0.2,1],[0,0,-4],0.5,bvh,{bounce:0.5});
  assert.equal(r.contacts.length,1);assert.equal(r.contacts[0].tri,5);
  assert.ok(r.vel[2]>0,'反弹回正');assert.ok(r.pos[2]>0,'无穿透');});
test('斜坡墙角双命中无穿透',()=>{
  // 地面 y=0 大三角 + 墙 x=1 大三角, 粒子斜射向墙角
  const ground=[[-3,0,-3],[3,0,-3],[0,0,3]];
  const wall=[[1,0,-3],[1,3,-3],[1,0,3]];
  const bvh=buildTriBVH([ground,wall]);
  const r=traceMeshCollisions([0,0.6,0],[3,-2,0],0.6,bvh,
    {bounce:0.45,friction:0.2});
  assert.ok(r.contacts.length>=1);
  assert.ok(r.pos[0]<=1.01&&r.pos[1]>=-0.01,'不穿墙不穿地 '+r.pos);});
test('碰撞乘积预算门',()=>{
  const ok=meshCollisionBudget([{name:'a',count:1000,tris:100}]);
  assert.equal(ok.ok,true);
  const over=meshCollisionBudget([{name:'a',count:8192,tris:4096}]);
  assert.equal(over.ok,false);assert.ok(over.hint.length>0);});
test('五档派生单调且锁层不削',()=>{
  const plan=qualityTierPlan([{name:'sparks',count:4000},
    {name:'locked',count:100,locked:true}]);
  assert.equal(plan.length,5);
  for(let i=1;i<5;i++)assert.ok(plan[i].visible<=plan[i-1].visible);
  assert.equal(plan[4].rows[1].count,100);
  assert.ok(plan[4].rows[0].glow>1,'减数 glow 补偿');});
test('六视角retention平面件被判低',()=>{
  const flat=retentionAudit([100,60,5,55,8,40]);
  assert.equal(flat.warn,true);assert.ok(flat.retention<0.12);
  const vol=retentionAudit([100,85,90,80,70,75]);
  assert.equal(vol.warn,false);});
