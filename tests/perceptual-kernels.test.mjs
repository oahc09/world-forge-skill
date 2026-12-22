import {test} from 'node:test';import assert from 'node:assert';
import * as P from '../adapters/threejs/detail/perceptual-kernels.js';
test('handoff:远景权重随距离升,阴天hero淡出',()=>{
  assert.ok(P.handoffWeight(20000).farWeight>P.handoffWeight(1000).farWeight);
  assert.equal(P.handoffWeight(1000,{coverage:1}).farWeight,1);});
test('premultiplied:T=0只剩hero,T=1全加far',()=>{
  assert.deepEqual(P.premultipliedOver([.5,.5,.5],0,[1,1,1]),[.5,.5,.5]);
  assert.deepEqual(P.premultipliedOver([0,0,0],1,[.2,.3,.4]),[.2,.3,.4]);});
test('weather:覆盖>0.89破洞封死',()=>{
  assert.equal(P.weatherChannels({coverage:1,breaks:.8}).breaks,0);
  assert.ok(P.weatherChannels({coverage:.5,breaks:.8}).breaks>0.7);});
test('seed派生确定性',()=>assert.deepEqual(P.recipeSeedDerive(7),P.recipeSeedDerive(7)));
test('phaseClock闭合',()=>assert.equal(P.phaseClock(24,24).phi,0));
test('tide:M2极值导数≈0为slack,provenance透传',()=>{
  const r=P.tideHeight(0,[{periodH:P.TIDE_CONSTITUENTS.M2.periodH,ampM:1}]);
  assert.equal(r.state,'slack');assert.equal(r.provenance,'decorative');});
test('loopClosure:状态不等FAIL',()=>{
  assert.equal(P.loopClosureVerdict({x:1},{x:1}).verdict,'PASS');
  assert.equal(P.loopClosureVerdict({x:1},{x:2}).verdict,'FAIL');});
test('spectral:spread=0为白且权重和=1',()=>{
  const r=P.spectralBands(0);assert.ok(r.isWhite);assert.ok(Math.abs(r.weightSum-1)<1e-3);
  assert.ok(P.spectralBands(1).bands[9].offset>0);});
test('levelSet:梯度陡宽度细',()=>assert.ok(P.levelSetWidth(4).width<P.levelSetWidth(1).width));
test('scaleReveal对数端点',()=>{
  assert.ok(Math.abs(P.scaleReveal(0).height-1/12)<1e-3);
  assert.ok(Math.abs(P.scaleReveal(1).height-7)<1e-3);});
test('wavePacket:未到达amp=0,延迟=r/v',()=>{
  const r=P.wavePacket(0.04,0.5);assert.equal(r.amp,0);assert.equal(r.delaySec,1);
  assert.ok(P.wavePacket(0.04,1.01).arrived);});
test('gaitContacts逆解单调',()=>{
  const c=P.gaitContacts(t=>0.1*t,0.05,2);assert.equal(c.length,4);
  assert.ok(c.every((v,i)=>i===0||v>c[i-1]));});
test('layeredShutter缺理由FAIL',()=>{
  assert.equal(P.layeredShutter([{name:'web',samples:1,reason:'结构'}]).verdict,'PASS');
  assert.equal(P.layeredShutter([{name:'web',samples:9}]).verdict,'FAIL');});
test('declare缺项FAIL',()=>assert.equal(P.perceptualDeclareVerdict({}).verdict,'FAIL'));

// --- 2026-12-22 深挖:极端/模糊输入与假PASS修复 ---
test('域外抛错不产NaN:handoff/premult/phase/wave/scale',()=>{
  assert.throws(()=>P.handoffWeight(0,{clearRadiusM:0}));
  assert.throws(()=>P.handoffWeight(100,{coverage:NaN}));
  assert.throws(()=>P.handoffWeight(-1));
  assert.throws(()=>P.premultipliedOver([.5,.5,.5],.5,[1]));
  assert.throws(()=>P.phaseClock(1,0));assert.throws(()=>P.phaseClock(6,-24));
  assert.throws(()=>P.wavePacket(1,10,{speedMps:0}));
  assert.throws(()=>P.wavePacket(0,100,{damp:-1}));
  assert.throws(()=>P.scaleReveal(.5,{h0:0}));
  assert.throws(()=>P.recipeSeedDerive(7,2.5));
  assert.throws(()=>P.levelSetWidth(1,-.02));
  assert.equal(P.levelSetWidth(0).degenerate,true);});
test('tide:provenance只认三档,rateRatio相对量',()=>{
  assert.throws(()=>P.tideHeight(0,[{periodH:12,ampM:1}],'banana'));
  assert.throws(()=>P.tideHeight(0,[{periodH:0,ampM:1}]));
  const r=P.tideHeight(12.4206/4,[{periodH:12.4206,ampM:2}]);
  assert.ok(Math.abs(r.rateRatio-1)<1e-3); // 四分之一周期速率达理论最大
  assert.equal(r.state,'ebb');});
test('loopClosure:多键/NaN/嵌套/空不再假PASS,相位圆周距',()=>{
  assert.equal(P.loopClosureVerdict({x:1},{x:1,y:99}).verdict,'FAIL');
  assert.equal(P.loopClosureVerdict({x:NaN},{x:NaN}).verdict,'FAIL');
  assert.equal(P.loopClosureVerdict({cam:{x:0}},{cam:{x:9}}).verdict,'FAIL');
  assert.equal(P.loopClosureVerdict({cam:{x:0}},{cam:{x:0}}).verdict,'PASS');
  assert.equal(P.loopClosureVerdict({},{}).verdict,'FAIL');
  assert.equal(P.loopClosureVerdict({phi:.999},{phi:.001}).verdict,'FAIL');
  assert.equal(P.loopClosureVerdict({phi:.999},{phi:.001},.01,{circularKeys:['phi']}).verdict,'PASS');});
test('spectral:权重和严格=1(3/6/7带旧版漂移)',()=>{
  for(const n of[1,3,6,7,9,10,64])
    assert.ok(Math.abs(P.spectralBands(.5,n).weightSum-1)<1e-6,`bands=${n}`);
  assert.throws(()=>P.spectralBands(.5,0));assert.throws(()=>P.spectralBands(.5,2.5));});
test('gait:跳变跨多步同一时刻补齐,dt<=0不死循环',()=>{
  const c=P.gaitContacts(t=>t<.5?0:1,.1,1);
  assert.equal(c.length,10);assert.ok(c.every(v=>v===.5));
  assert.throws(()=>P.gaitContacts(t=>t,.1,1,0));
  assert.throws(()=>P.gaitContacts(t=>t,0,1));
  assert.throws(()=>P.gaitContacts(t=>NaN,.1,1));});
test('shutter/declare:空表与false声明不再真空PASS',()=>{
  assert.equal(P.layeredShutter([]).verdict,'FAIL');
  assert.equal(P.layeredShutter([{name:'a',samples:1.5,reason:'x'}]).verdict,'FAIL');
  assert.equal(P.perceptualDeclareVerdict({handoff:false,phaseClock:1,provenance:'model',
    loopHome:1,spectralSpread:0,perceptField:1}).verdict,'FAIL');
  assert.equal(P.perceptualDeclareVerdict({handoff:1,phaseClock:1,provenance:'banana',
    loopHome:1,spectralSpread:0,perceptField:1}).verdict,'FAIL');
  assert.equal(P.perceptualDeclareVerdict({handoff:1,phaseClock:1,provenance:'model',
    loopHome:1,spectralSpread:0,perceptField:1}).verdict,'PASS');});

// --- 2026-12-22 打磨轮C:±Inf/tol/gait首采样/declare 0 ---
test('±Inf 不产 NaN:非钳制量抛错,钳制量钳端点',()=>{
  assert.throws(()=>P.phaseClock(Infinity,24));
  assert.throws(()=>P.tideHeight(Infinity,[{periodH:12,ampM:1}]));
  assert.throws(()=>P.tideHeight(0,[{periodH:12,ampM:Infinity}]));
  assert.throws(()=>P.tideHeight(0,[])); // 空分潮旧版报 slack
  assert.throws(()=>P.wavePacket(1,Infinity));
  assert.throws(()=>P.premultipliedOver([Infinity],.5,[1]));
  assert.throws(()=>P.levelSetWidth(Infinity));
  assert.equal(P.handoffWeight(0,{coverage:Infinity}).farWeight,1); // coverage 声明钳制
  assert.equal(P.spectralBands(Infinity).isWhite,false);});
test('loopClosure tol=NaN/负与数组vs对象不再假PASS',()=>{
  assert.equal(P.loopClosureVerdict({a:0},{a:100},NaN).verdict,'FAIL');
  assert.equal(P.loopClosureVerdict({a:0},{a:0},-1).verdict,'FAIL');
  assert.equal(P.loopClosureVerdict({a:[1,2]},{a:{0:1,1:2}}).verdict,'FAIL');
  assert.equal(P.loopClosureVerdict({cam:{phi:.999}},{cam:{phi:.001}},.01,
    {circularKeys:['cam.phi']}).verdict,'PASS');});
test('gait 首采样已走距离不压 t=0 接触簇',()=>{
  const c=P.gaitContacts(t=>10+0.1*t,1,20,0.5); // d(0)=10,步界 11,12 在 t=10,20
  assert.deepEqual(c,[10,20]);});
test('declare 0 值未声明(spectralSpread=0 合法)',()=>{
  assert.equal(P.perceptualDeclareVerdict({handoff:0,phaseClock:1,provenance:'model',
    loopHome:1,spectralSpread:0,perceptField:1}).verdict,'FAIL');});
