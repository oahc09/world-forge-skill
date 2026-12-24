import {test} from 'node:test';import assert from 'node:assert/strict';
import {tubeSection,tubeRunLedger,scaleOppression,menuDemoAudit}
 from '../adapters/threejs/detail/surf-tube.js';
const near=(a,b,e=1e-9)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);

test('管深: 倍率与危险率同涨, 危险率超线性',()=>{
 const shallow=tubeSection({depth01:0.2,riderSpeedMps:8});
 const deep=tubeSection({depth01:0.9,riderSpeedMps:8});
 assert.ok(deep.multiplier>shallow.multiplier);
 assert.ok(deep.hazardPerSec/shallow.hazardPerSec>deep.multiplier/shallow.multiplier);
 near(tubeSection({depth01:0,riderSpeedMps:8}).multiplier,1);
 assert.throws(()=>tubeSection({depth01:1.2,riderSpeedMps:8}),/depth01/)});
test('落唇追速: closeRatio 抬危险率, 最优停留缩短',()=>{
 const calm=tubeSection({depth01:0.6,riderSpeedMps:8,lipCloseMps:0});
 const closing=tubeSection({depth01:0.6,riderSpeedMps:8,lipCloseMps:8});
 near(closing.hazardPerSec,calm.hazardPerSec*2);
 near(closing.optimalDwellSec,calm.optimalDwellSec/2)});
test('期望入账有内点最优: 待太久反降',()=>{
 const s=tubeSection({depth01:0.8,riderSpeedMps:8});
 const opt=s.expectedBankedAt(s.optimalDwellSec);
 assert.ok(opt>s.expectedBankedAt(s.optimalDwellSec/4));
 assert.ok(opt>s.expectedBankedAt(s.optimalDwellSec*4));
 near(s.survivalAt(0),1);assert.ok(s.survivalAt(10)<s.survivalAt(1))});
test('整趟账: 出管才入账, 未兑现单列, 存活连乘',()=>{
 const r=tubeRunLedger([
  {depth01:0.5,riderSpeedMps:8,dwellSec:2},
  {depth01:0.8,riderSpeedMps:8,dwellSec:1,exit:true},
  {depth01:0.3,riderSpeedMps:8,dwellSec:1}]);
 assert.ok(r.bankedIfSurvive>0);assert.ok(r.atRiskUnbanked>0);
 assert.ok(r.survival>0&&r.survival<1);
 near(r.wipeoutProb,1-r.survival);
 assert.ok(r.expectedBanked<r.bankedIfSurvive);
 assert.ok(r.maxMultiplier>2)});
test('尺度压迫: 比值定档, 骑手可读地板独立判',()=>{
 const small=scaleOppression({waveHeightM:2,cameraDistanceM:20});
 const huge=scaleOppression({waveHeightM:12,lipOverhangM:4,faceAngleDeg:70,cameraDistanceM:20});
 assert.ok(huge.oppressionIndex>small.oppressionIndex);
 assert.equal(huge.tier,'oppressive');
 near(huge.ratio,12/1.7);
 const far=scaleOppression({waveHeightM:12,cameraDistanceM:400});
 assert.equal(far.riderReadable,false,'压迫不能靠把人缩没了买')});
test('菜单即演示: 同场景同时钟同规则才过',()=>{
 const ok=menuDemoAudit({menuSceneId:'reef',playSceneId:'reef',
  menuClockId:'sim',playClockId:'sim',worldAdvancesInMenu:true,
  menuParams:{wave:3},playParams:{wave:3},
  shownMechanisms:['tube','wipeout'],requiredMechanisms:['tube','wipeout']});
 assert.equal(ok.pass,true);near(ok.coverage,1)});
test('菜单即演示负对照: 冻结世界/偷改参数/接管跳变逐项抓',()=>{
 const bad=menuDemoAudit({menuSceneId:'menu',playSceneId:'reef',
  menuClockId:'ui',playClockId:'sim',worldAdvancesInMenu:false,
  menuParams:{wave:1},playParams:{wave:3},
  shownMechanisms:['tube'],requiredMechanisms:['tube','wipeout'],
  takeoverStateJump:5});
 assert.equal(bad.pass,false);
 for(const k of ['menu-not-same-scene','menu-not-same-clock','world-frozen-in-menu',
   'undeclared-param-diff:wave','mechanism-not-shown:wipeout','takeover-state-jump'])
  assert.ok(bad.issues.includes(k),k);
 const declared=menuDemoAudit({menuSceneId:'r',playSceneId:'r',menuClockId:'s',
  playClockId:'s',worldAdvancesInMenu:true,menuParams:{wave:1},
  playParams:{wave:3},declaredDiffs:['wave']});
 assert.equal(declared.pass,true,'声明过的差异不算作弊')});
