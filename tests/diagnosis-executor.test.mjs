// diagnosis-executor 单测:09映射/10结构判别/11五类根因/12修复执行/
// 13保护回退/14选优校准账 + 合成场景端到端闭环与 bypass 负对照。
// 合成场景只是测试夹具(参数化假场景+确定性假渲染指标),机制通用,
// 无案例特殊分支。注入已知缺陷:杯子粗糙度错误、花瓶位置悬浮。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createParameterRegistry, mapOpinionToParameter, mapOpinionsToParameters,
  summarizeDiagnosticViews, discriminateStructure, discriminateRootCause,
  getParameterValue, applyParameterChange, applyStructuralOperation, applyPlan, solveSupportContact,
  generateExecutablePlans, protectionCheck, SelectionCalibrationLedger,
  recordSelectionChoice, runDiagnosisLoop,
} from '../adapters/threejs/detail/diagnosis-executor.js';

// ---------- 合成场景夹具 ----------
const registryEntries = () => ([
  { path: 'cup.roughness', min: 0, max: 1, step: 0.05, nominalValue: 0.35,
    rootCause: 'material', dimension: 'material' },
  { path: 'cup.albedoValueSaturation', min: 0, max: 1, step: 0.05,
    nominalValue: 0.6, rootCause: 'material', dimension: 'material' },
  { path: 'cup.normalDetailScale', min: 0, max: 2, step: 0.1,
    nominalValue: 1, rootCause: 'material', dimension: 'material' },
  { path: 'key-light.intensity', min: 0, max: 3, step: 0.1, nominalValue: 1,
    rootCause: 'lighting', dimension: 'lighting' },
  { path: 'vase.position.y', min: 0, max: 3, step: 0.05, nominalValue: 0.9,
    rootCause: 'geometry', dimension: 'structure' },
  { path: 'scene.exposureEV', min: -3, max: 3, step: 0.1, nominalValue: 0,
    rootCause: 'exposure', dimension: 'exposure' },
  { path: 'scene.bloomThreshold', min: 0, max: 2, step: 0.05,
    nominalValue: 0.8, rootCause: 'post', dimension: 'post' },
]);
const syntheticScene = () => ({
  objects: {
    cup: { id: 'cup', params: { roughness: 0.95, albedoValueSaturation: 0.6,
      normalDetailScale: 1 }, position: { x: 0, y: 0.9, z: 0 },
      region: { x: 0.3, y: 0.4, w: 0.3, h: 0.3 } },
    vase: { id: 'vase', params: {}, position: { x: 1, y: 1.4, z: 0 },
      region: { x: 0.65, y: 0.2, w: 0.2, h: 0.5 } },
    'key-light': { id: 'key-light', params: { intensity: 1.3 } },
  },
  globals: { exposureEV: 0, bloomThreshold: 0.8 },
  parameterRegistry: registryEntries(),
});
const cupOpinion = (over = {}) => ({
  id: 'F-cup', objectId: 'cup', dimension: 'material', severity: 4,
  frameRef: 'frames/hero.png', viewId: 'hero',
  region: { x: 0.3, y: 0.4, w: 0.3, h: 0.3 },
  claim: '杯面整面发灰无高光层次', paramPath: 'cup.roughness', ...over,
});
const vaseOpinion = (over = {}) => ({
  id: 'F-vase', objectId: 'vase', dimension: 'structure', severity: 5,
  frameRef: 'frames/hero.png', viewId: 'hero',
  region: { x: 0.65, y: 0.2, w: 0.2, h: 0.5 },
  claim: '花瓶底与桌面之间有可见间隙', paramPath: 'vase.position.y', ...over,
});
const MATERIAL_PROBES = { baseColor: 'abnormal', lightMove: 'staysOnSurface',
  scope: 'singleObject', noBloom: 'symptomStays' };

// 确定性假渲染:产物引用、多视角统计摘要、探针结果都由场景状态推出。
function makeRender({ probes = MATERIAL_PROBES, probeReveal = null } = {}) {
  let counter = 0;
  return (scene, context) => {
    counter++;
    const vaseY = scene.objects.vase.position.y;
    const views = ['front', 'left', 'back', 'right'].flatMap(viewId => ([
      { objectId: 'cup', viewId, depth: { coverage: 0.95, meanDepth: 2, sampleCount: 100 },
        normal: { dispersion: 0.1 },
        silhouette: { visibleFraction: 0.95, aspectRatio: 1, contactGap: 0 } },
      { objectId: 'vase', viewId, depth: { coverage: 0.9, meanDepth: 2.2, sampleCount: 100 },
        normal: { dispersion: 0.1 },
        silhouette: { visibleFraction: 0.9, aspectRatio: 0.5,
          contactGap: Math.max(0, Math.round((vaseY - 0.9) * 100) / 100) } },
    ]));
    return {
      artifactRef: `frames/${context.phase}-${context.opinionId}-${counter}.png`,
      diagnosticViews: views,
      probes: context.phase === 'probe' && probeReveal ? probeReveal : probes,
      mechanical: {
        targetScore: 5 - 3 * Math.abs(scene.objects.cup.params.roughness - 0.35),
        protection: protectionFixture(scene),
      },
    };
  };
}
function protectionFixture(scene, { glare = false } = {}) {
  const roughness = scene.objects.cup.params.roughness;
  return { focus: glare && roughness < 0.5 ? 3.8 : 4.2,
    composition: 4.0, color: 4.1, subjectIdentity: 4.5,
    passedStructures: [{ id: 'cup-rim', score: 4.6 }] };
}
// 确定性假评价:目标分由与名义值的距离推出,保护指标恒定(或眩光版)。
function makeEvaluate({ glare = false } = {}) {
  return ({ scene, opinion }) => ({
    targetScore: opinion.objectId === 'vase'
      ? 5 - 4 * Math.abs(scene.objects.vase.position.y - 0.9)
      : 5 - 3 * Math.abs(scene.objects.cup.params.roughness - 0.35),
    protection: protectionFixture(scene, { glare }),
    source: 'synthetic-fixture',
  });
}

// ---------- 09 参数注册表与意见映射 ----------
test('09 注册表校验:重复路径/坏范围/坏步长/名义值越界 fail-closed', () => {
  const reg = createParameterRegistry(registryEntries());
  assert.equal(reg.byPath.get('cup.roughness').step, 0.05);
  assert.throws(() => createParameterRegistry([
    ...registryEntries(), registryEntries()[0]]), TypeError);
  assert.throws(() => createParameterRegistry([
    { path: 'a.b', min: 1, max: 1, step: 0.1 }]), TypeError);
  assert.throws(() => createParameterRegistry([
    { path: 'a.b', min: 0, max: 1, step: 0 }]), TypeError);
  assert.throws(() => createParameterRegistry([
    { path: 'a.b', min: 0, max: 1, step: 0.1, nominalValue: 2 }]), TypeError);
  assert.throws(() => createParameterRegistry([
    { path: 'a.b', min: 0, max: 1, step: 0.1, rootCause: 'vibes' }]), TypeError);
});

test('09 意见映射到对象/区域/参数路径,含可调范围与步长', () => {
  const scene = syntheticScene();
  const row = mapOpinionToParameter(cupOpinion(), { scene });
  assert.equal(row.executable, true);
  assert.equal(row.paramPath, 'cup.roughness');
  assert.deepEqual(row.region, { x: 0.3, y: 0.4, w: 0.3, h: 0.3 });
  assert.equal(row.parameter.min, 0);
  assert.equal(row.parameter.max, 1);
  assert.equal(row.parameter.step, 0.05);
  const byName = mapOpinionToParameter(
    cupOpinion({ paramPath: undefined, parameter: 'roughness' }), { scene });
  assert.equal(byName.paramPath, 'cup.roughness');
});

test('09 无映射意见机械降级不可执行:未登记/歧义/对象对不上/缺定位', () => {
  const scene = syntheticScene();
  const cases = [
    cupOpinion({ paramPath: 'cup.shininess' }),
    cupOpinion({ paramPath: undefined }), // 同维度三个候选,歧义
    cupOpinion({ paramPath: 'vase.position.y' }), // 参数属于别的对象
    cupOpinion({ region: undefined, objectId: 'ghost' }),
    cupOpinion({ frameRef: '' }),
  ];
  for (const opinion of cases) {
    const row = mapOpinionToParameter(opinion, { scene });
    assert.equal(row.executable, false, JSON.stringify(opinion));
    assert.ok(row.missing.length > 0);
  }
  const batch = mapOpinionsToParameters([cupOpinion(), cases[0]], { scene });
  assert.deepEqual(batch.executable, ['F-cup']);
  assert.equal(batch.downgraded.length, 1);
});

// ---------- 10 多视角结构判别 ----------
const view = (objectId, viewId, over = {}) => ({
  objectId, viewId,
  depth: { coverage: 0.9, meanDepth: 2, sampleCount: 100 },
  normal: { dispersion: 0.1 },
  silhouette: { visibleFraction: 0.9, aspectRatio: 0.5, contactGap: 0 },
  ...over,
});
const fourViews = (objectId, over) =>
  ['a', 'b', 'c', 'd'].map(id => view(objectId, id, over));

test('10 统计摘要汇总深度/法线/轮廓,判别正常结构', () => {
  const views = fourViews('vase');
  const summary = summarizeDiagnosticViews(views).vase;
  assert.equal(summary.observedViewCount, 4);
  assert.equal(summary.visibleViewCount, 4);
  assert.equal(summary.depthCoverage, 0.9);
  const r = discriminateStructure({
    expectations: [{ objectId: 'vase', critical: true, targetRatio: 0.5 }],
    diagnosticViews: views });
  assert.equal(r.rows[0].verdict, 'OK');
  assert.equal(r.pass, true);
});

test('10 没观测不判不存在;多视角无轮廓判缺失;有遮挡者判遮挡', () => {
  const unobserved = discriminateStructure({
    expectations: [{ objectId: 'vase', critical: true }], diagnosticViews: [] });
  assert.equal(unobserved.rows[0].verdict, 'UNOBSERVED');
  const zeroSample = discriminateStructure({
    expectations: [{ objectId: 'vase', critical: true }],
    diagnosticViews: fourViews('vase', {
      depth: { coverage: 0, sampleCount: 0 },
      silhouette: { visibleFraction: 0 } }) });
  assert.equal(zeroSample.rows[0].verdict, 'UNOBSERVED');
  const missing = discriminateStructure({
    expectations: [{ objectId: 'vase', critical: true }],
    diagnosticViews: fourViews('vase', {
      silhouette: { visibleFraction: 0.01, aspectRatio: 0.5, contactGap: 0 } }) });
  assert.equal(missing.rows[0].verdict, 'MISSING');
  const occluded = discriminateStructure({
    expectations: [{ objectId: 'vase', critical: true }],
    diagnosticViews: fourViews('vase', { occluderId: 'shelf',
      silhouette: { visibleFraction: 0.01, aspectRatio: 0.5, contactGap: 0 } }) });
  assert.equal(occluded.rows[0].verdict, 'OCCLUDED');
  assert.deepEqual(occluded.rows[0].occluders, ['shelf']);
  const single = discriminateStructure({
    expectations: [{ objectId: 'vase' }],
    diagnosticViews: [view('vase', 'a', {
      silhouette: { visibleFraction: 0, aspectRatio: 0.5, contactGap: 0 } })] });
  assert.equal(single.rows[0].verdict, 'MISSING_OR_OCCLUDED');
});

test('10 比例错误与悬浮位置错误被区分', () => {
  const proportion = discriminateStructure({
    expectations: [{ objectId: 'vase', critical: true, targetRatio: 0.5 }],
    diagnosticViews: fourViews('vase', {
      silhouette: { visibleFraction: 0.9, aspectRatio: 0.7, contactGap: 0 } }) });
  assert.equal(proportion.rows[0].verdict, 'PROPORTION_OFF');
  assert.equal(proportion.rows[0].proportionDeviation, 0.4);
  const floating = discriminateStructure({
    expectations: [{ objectId: 'vase', critical: true, targetRatio: 0.5 }],
    diagnosticViews: fourViews('vase', {
      silhouette: { visibleFraction: 0.9, aspectRatio: 0.5, contactGap: 0.5 } }) });
  assert.equal(floating.rows[0].verdict, 'POSITION_OFF');
  const mixed = fourViews('vase', {
    silhouette: { visibleFraction: 0.9, aspectRatio: 0.5, contactGap: 0 } });
  mixed[0].silhouette = { ...mixed[0].silhouette, contactGap: -0.08 };
  const check = maxPenetration => discriminateStructure({
    expectations: [{ objectId: 'vase', maxPenetration }],
    diagnosticViews: mixed }).rows[0].verdict;
  assert.equal(check(), 'POSITION_OFF');
  assert.equal(check(0.08), 'OK');
});

// ---------- 11 五类根因判别 ----------
test('11 五类根因各自由探针预测表定论', () => {
  const cases = [
    ['material', MATERIAL_PROBES],
    ['lighting', { baseColor: 'normal', directOnly: 'abnormal',
      lightMove: 'movesWithLight', noBloom: 'symptomStays' }],
    ['exposure', { baseColor: 'normal', scope: 'wholeFrame',
      exposureSweep: 'scalesWithExposure', noBloom: 'symptomStays' }],
    ['post', { baseColor: 'normal', directOnly: 'normal',
      specularOnly: 'normal', postBypass: 'symptomGone' }],
    ['geometry', { grayModel: 'abnormal', silhouette: 'abnormal',
      depth: 'abnormal', baseColor: 'normal', scope: 'singleObject' }],
  ];
  for (const [cause, observations] of cases) {
    const r = discriminateRootCause({ objectId: 'cup', observations });
    assert.equal(r.verdict, 'CONCLUSIVE', cause);
    assert.equal(r.rootCause, cause);
    assert.equal(r.scores[cause].mismatch, 0);
  }
});

test('11 证据不足判不确定并给下一探针;结构行喂几何探针', () => {
  const thin = discriminateRootCause({ objectId: 'cup',
    observations: { baseColor: 'abnormal' } });
  assert.equal(thin.verdict, 'INDETERMINATE');
  assert.equal(thin.rootCause, null);
  assert.ok(thin.nextProbe);
  const structure = discriminateStructure({
    expectations: [{ objectId: 'vase', critical: true }],
    diagnosticViews: fourViews('vase', {
      silhouette: { visibleFraction: 0.9, aspectRatio: 0.5, contactGap: 0.5 } }) });
  const geo = discriminateRootCause({ objectId: 'vase',
    observations: { baseColor: 'normal', scope: 'singleObject' },
    structureRow: structure.rows[0] });
  assert.equal(geo.rootCause, 'geometry');
  const unobserved = discriminateRootCause({ objectId: 'vase',
    observations: { baseColor: 'normal' },
    structureRow: { verdict: 'UNOBSERVED' } });
  assert.equal(unobserved.verdict, 'INDETERMINATE');
});

test('11 bypass 按维度猜根因并明确标记', () => {
  const r = discriminateRootCause({ objectId: 'cup', dimension: 'lighting',
    observations: MATERIAL_PROBES, bypass: true });
  assert.equal(r.verdict, 'BYPASSED');
  assert.equal(r.rootCause, 'lighting');
  assert.equal(r.bypassed, true);
});

// ---------- 12 修复执行器 ----------
test('12 参数修改单变量记录 diff 且不改输入场景', () => {
  const scene = syntheticScene();
  const { scene: next, diff } = applyParameterChange(scene, null,
    { path: 'cup.roughness', value: 0.35 });
  assert.equal(next.objects.cup.params.roughness, 0.35);
  assert.equal(scene.objects.cup.params.roughness, 0.95);
  assert.deepEqual([diff.before, diff.after, diff.delta], [0.95, 0.35, -0.6]);
  assert.equal(getParameterValue(next, 'scene.exposureEV'), 0);
  const stepped = applyParameterChange(scene, null,
    { path: 'cup.roughness', deltaSteps: -2 });
  assert.equal(stepped.diff.after, 0.85);
});

test('12 参数修改越界/越步长/未登记/无操作 fail-closed', () => {
  const scene = syntheticScene();
  assert.throws(() => applyParameterChange(scene, null,
    { path: 'cup.roughness', value: 1.2 }), RangeError);
  assert.throws(() => applyParameterChange(scene, null,
    { path: 'cup.roughness', value: 0.37 }), RangeError);
  assert.throws(() => applyParameterChange(scene, null,
    { path: 'cup.shininess', value: 0.5 }), TypeError);
  assert.throws(() => applyParameterChange(scene, null,
    { path: 'cup.roughness', value: 0.95 }), TypeError);
});

test('12 结构修改增删件/移动件声明式操作与 diff', () => {
  const scene = syntheticScene();
  const moved = applyStructuralOperation(scene,
    { type: 'moveObject', objectId: 'vase', to: { y: 0.9 } });
  assert.equal(moved.scene.objects.vase.position.y, 0.9);
  assert.equal(scene.objects.vase.position.y, 1.4);
  assert.equal(moved.diff.before.y, 1.4);
  const added = applyStructuralOperation(scene,
    { type: 'addObject', object: { id: 'lid', params: {} } });
  assert.ok(added.scene.objects.lid);
  const removed = applyStructuralOperation(scene,
    { type: 'removeObject', objectId: 'vase' });
  assert.equal(removed.scene.objects.vase, undefined);
  assert.throws(() => applyStructuralOperation(scene,
    { type: 'addObject', object: { id: 'cup' } }), TypeError);
  assert.throws(() => applyStructuralOperation(scene,
    { type: 'moveObject', objectId: 'ghost', to: { y: 1 } }), TypeError);
  assert.throws(() => applyStructuralOperation(scene,
    { type: 'teleport', objectId: 'vase' }), TypeError);
});

test('12 多方案生成带预期/风险/回滚点;根因未定只许探针案', () => {
  const scene = syntheticScene();
  const opinion = cupOpinion();
  const mapping = mapOpinionToParameter(opinion, { scene });
  const diagnosis = discriminateRootCause(
    { objectId: 'cup', observations: MATERIAL_PROBES });
  const plans = generateExecutablePlans({ opinion, mapping, diagnosis,
    scene, rollbackRef: 'snapshot-F-cup' });
  assert.ok(plans.length >= 2);
  assert.ok(plans.every(p => p.variables.length === 1
    && p.expectedGain > 0 && p.risk >= 0 && p.risk <= 1
    && p.rollbackRef === 'snapshot-F-cup' && p.verification.metric));
  assert.equal(plans[0].paramPath, 'cup.roughness');
  assert.equal(plans[0].value, 0.35);
  const indeterminate = discriminateRootCause(
    { objectId: 'cup', observations: { baseColor: 'abnormal' } });
  const probeOnly = generateExecutablePlans({ opinion, mapping,
    diagnosis: indeterminate, scene, rollbackRef: 'snapshot-F-cup' });
  assert.equal(probeOnly.length, 1);
  assert.equal(probeOnly[0].kind, 'probe');
});

test('T27 墙面、抛物面多点接触取最严格约束，保留位置精度', () => {
  const scene = syntheticScene();
  const wall = {point:[.00043,0,0], surface:[0,0,0], normal:[2,0,0]};
  const fixed = applyStructuralOperation(scene, {type:'supportContact',objectId:'vase',samples:[wall]});
  assert.equal(fixed.scene.objects.vase.position.x, 1-.00043);
  assert.equal(scene.objects.vase.position.x, 1);
  // y = x²/2 的三条切面。两端穿入，中心悬空，不能用平均值。
  const samples = [-1,0,1].map(x => ({
    point:[x,.3,0], surface:[x,x*x/2,0], normal:[-x,1,0],
  }));
  const opinion = vaseOpinion({paramPath:undefined,contactSamples:samples});
  const mapping = mapOpinionToParameter(opinion,{scene});
  const diagnosis = discriminateRootCause({objectId:'vase',
    observations:{grayModel:'abnormal',contact:'penetration'}});
  const plans = generateExecutablePlans({opinion,mapping,diagnosis,scene,rollbackRef:'before'});
  assert.equal(plans.length,1);
  const {solution} = applyPlan(scene,null,plans[0]).diff;
  assert.deepEqual(solution.contacts,[0,2]);
  assert.ok(Math.abs(solution.delta[1]-.2)<1e-8 && solution.residuals[1]===.5);
  assert.throws(()=>solveSupportContact({samples:[wall],axis:[0,1,0]}),/outward axis/);
});

test('T28–30 按探针与实测量选旋钮，保持显式出血和其他参数', () => {
  function plansFor(defect,parameter,current,probes,fields={}) {
    const scene = syntheticScene();
    const diagnosis = discriminateRootCause({objectId:'cup',observations:probes});
    const path = 'scene.'+parameter;
    scene.globals[parameter]=current;
    scene.parameterRegistry=[{path,min:-4,max:10,step:.01,rootCause:diagnosis.rootCause}];
    const opinion = cupOpinion({paramPath:undefined,defect,...fields});
    const mapping=mapOpinionToParameter(opinion,{scene});
    assert.equal(mapping.paramPath,path);
    const plans=generateExecutablePlans({opinion,mapping,diagnosis,scene,rollbackRef:'before'});
    return plans.map(p=>applyPlan(scene,null,p).diff.after);
  }
  const rough={roughnessMap:'abnormal',baseColor:'normal',scope:'singleObject',depth:'normal'};
  const framing={framing:'abnormal',baseColor:'normal',scope:'singleObject'};
  const ev={exposureSweep:'scalesWithExposure',scope:'wholeFrame'};
  assert.equal(discriminateRootCause({objectId:'cup',observations:rough}).rootCause,'material');
  assert.equal(discriminateRootCause({objectId:'cup',observations:framing}).rootCause,'geometry');
  assert.equal(plansFor('plastic','roughness',.05,rough,{materialClass:'snow'})[0],.86);
  assert.equal(plansFor('textureScale','textureScale',2,rough,
    {tilePeriod:{observed:.6,desired:.3}})[0],4);
  assert.equal(plansFor('focusConflict','focusDistance',4,framing,{subjectDepth:2.5})[0],2.5);
  assert.equal(plansFor('clippedHighlights','exposureEV',1,ev,{measured:2,target:.5})[0],-1);
  assert.equal(plansFor('smallSubject','cameraDistance',4,framing,{measured:.1,target:.4})[0],2);
  const bbox={x0:-.1,y0:.3,x1:.5,y1:.7};
  assert.equal(plansFor('crop','cameraDistance',4,framing,{bbox})[0],5.22);
  assert.deepEqual(plansFor('crop','cameraDistance',4,framing,{bbox,bleed:true}),[]);
});

// ---------- 13 局部保护 ----------
const protectionPair = (afterOver = {}) => ({
  before: { focus: 4.2, composition: 4.0, color: 4.1, subjectIdentity: 4.5,
    passedStructures: [{ id: 'cup-rim', score: 4.6 }] },
  after: { focus: 4.2, composition: 4.0, color: 4.1, subjectIdentity: 4.5,
    passedStructures: [{ id: 'cup-rim', score: 4.6 }], ...afterOver },
});

test('13 保护逐项守恒判 KEEP;任一超容差回滚且目标涨不补偿', () => {
  assert.equal(protectionCheck(protectionPair()).verdict, 'KEEP');
  for (const over of [{ focus: 3.9 }, { composition: 3.7 },
    { color: 3.8 }, { subjectIdentity: 4.3 },
    { passedStructures: [] }]) {
    const r = protectionCheck({ ...protectionPair(over), targetGain: 2 });
    assert.equal(r.verdict, 'ROLLBACK', JSON.stringify(over));
    assert.ok(r.regressions.length >= 1);
  }
  const missing = protectionCheck(protectionPair({ color: undefined }));
  assert.equal(missing.verdict, 'INDETERMINATE');
});

// ---------- 14 选优校准账 ----------
test('14 校准账:一致率/翻转一致性/错选原因/回退结果', () => {
  const ledger = new SelectionCalibrationLedger();
  for (let i = 0; i < 3; i++)
    recordSelectionChoice(ledger, { groupId: `g${i}`, systemChoice: 'after',
      judges: [{ judgeId: 'j1', winner: 'after', blinded: true },
        { judgeId: 'j2', winner: 'after', blinded: true }],
      flipPair: { winnerFirst: 'after', winnerSwapped: 'after' },
      rollbackResult: 'not-needed' });
  recordSelectionChoice(ledger, { groupId: 'g3', systemChoice: 'after',
    judges: [{ judgeId: 'j1', winner: 'before', blinded: true },
      { judgeId: 'j2', winner: 'before', blinded: true }],
    flipPair: { winnerFirst: 'before', winnerSwapped: 'after' },
    mischoiceReason: '焦点被高光抢走', rollbackResult: 'rolled-back' });
  const s = ledger.summary();
  assert.equal(s.agreementRate, 0.75);
  assert.equal(s.flipConsistency, 0.75);
  assert.equal(s.mischoices[0].reason, '焦点被高光抢走');
  assert.equal(s.rollbackResults['rolled-back'], 1);
});

test('14 评审看过系统结果作废不进分母;样本少封顶', () => {
  const ledger = new SelectionCalibrationLedger();
  recordSelectionChoice(ledger, { groupId: 'g0', systemChoice: 'after',
    judgeChoice: 'after', judgeId: 'j1', blinded: true,
    sawSystemChoice: true, flipPair: { winnerFirst: 'after', winnerSwapped: 'after' } });
  recordSelectionChoice(ledger, { groupId: 'g1', systemChoice: 'after',
    judgeChoice: 'after', judgeId: 'j1', blinded: true });
  const s = ledger.summary();
  assert.equal(s.voidedGroups, 1);
  assert.equal(s.comparableGroups, 1);
  assert.equal(s.flipPairs, 0);
  assert.ok(s.claimCeiling.includes('封顶'));
});

// ---------- 端到端闭环 ----------
test('端到端:粗糙度缺陷被定位、修复、指标改善、保护不退步', async () => {
  const scene = syntheticScene();
  const result = await runDiagnosisLoop({
    render: makeRender(), evaluate: makeEvaluate(),
    scene, opinions: [cupOpinion()], budget: { maxPlansPerOpinion: 3 },
  });
  assert.equal(result.verdict, 'REPAIRED');
  assert.equal(result.scene.objects.cup.params.roughness, 0.35);
  assert.equal(scene.objects.cup.params.roughness, 0.95); // 输入不被改动
  const entry = result.ledger.entries[0];
  assert.equal(entry.mapping.paramPath, 'cup.roughness');
  assert.equal(entry.diagnosis.rootCause, 'material');
  const kept = entry.attempts.find(a => a.verdict === 'KEPT');
  assert.ok(kept.beforeArtifactRef && kept.afterArtifactRef);
  assert.notEqual(kept.beforeArtifactRef, kept.afterArtifactRef);
  assert.deepEqual([kept.diff.before, kept.diff.after], [0.95, 0.35]);
  assert.ok(kept.targetGain > 0);
  assert.equal(kept.protection.verdict, 'KEEP');
  // 无独立评审:结论封顶方向证据,机械/注入指标不冒充独立评分。
  assert.ok(result.claimCeiling.includes('封顶方向证据'));
});

test('端到端:花瓶悬浮被结构判别、几何根因、移动修复', async () => {
  const result = await runDiagnosisLoop({
    render: makeRender({ probes: { baseColor: 'normal', scope: 'singleObject' } }),
    evaluate: makeEvaluate(), scene: syntheticScene(),
    opinions: [vaseOpinion()], budget: {},
  });
  assert.equal(result.verdict, 'REPAIRED');
  assert.equal(result.scene.objects.vase.position.y, 0.9);
  const entry = result.ledger.entries[0];
  assert.equal(entry.structure.verdict, 'POSITION_OFF');
  assert.equal(entry.diagnosis.rootCause, 'geometry');
  assert.equal(entry.attempts[0].diff.operation, 'moveObject');
});

test('端到端:两个已知缺陷一轮闭环全部修复', async () => {
  const render = (scene, context) => {
    const base = makeRender()(scene, context);
    base.probes = context.opinionId === 'F-vase'
      ? { baseColor: 'normal', scope: 'singleObject' } : MATERIAL_PROBES;
    return base;
  };
  const result = await runDiagnosisLoop({
    render, evaluate: makeEvaluate(), scene: syntheticScene(),
    opinions: [cupOpinion(), vaseOpinion()], budget: {},
  });
  assert.equal(result.verdict, 'REPAIRED');
  assert.deepEqual(result.repairedOpinionIds, ['F-cup', 'F-vase']);
  assert.equal(result.scene.objects.cup.params.roughness, 0.35);
  assert.equal(result.scene.objects.vase.position.y, 0.9);
});

test('端到端 bypass 保护:关保护时退步被抓并记录;开保护时回退改半剂量', async () => {
  const guarded = await runDiagnosisLoop({
    render: makeRender(), evaluate: makeEvaluate({ glare: true }),
    scene: syntheticScene(), opinions: [cupOpinion()], budget: {},
  });
  const guardedEntry = guarded.ledger.entries[0];
  assert.equal(guardedEntry.attempts[0].verdict, 'ROLLED_BACK_PROTECTION');
  assert.equal(guardedEntry.attempts[0].protection.regressions[0].metric, 'focus');
  assert.equal(guardedEntry.attempts[1].verdict, 'KEPT');
  assert.equal(guarded.scene.objects.cup.params.roughness, 0.65);

  const bypassed = await runDiagnosisLoop({
    render: makeRender(), evaluate: makeEvaluate({ glare: true }),
    scene: syntheticScene(), opinions: [cupOpinion()], budget: {},
    bypass: { protection: true },
  });
  const attempt = bypassed.ledger.entries[0].attempts[0];
  assert.equal(attempt.verdict, 'KEPT_PROTECTION_BYPASSED');
  assert.ok(attempt.protection.regressions.length >= 1);
  assert.equal(bypassed.ledger.bypassEvents[0].kind, 'protection');
  assert.equal(bypassed.scene.objects.cup.params.roughness, 0.35);
});

test('端到端 bypass 根因:关判别错修被记录并回退;开判别修对层', async () => {
  // 意见把症状误报成灯光维度,但探针证据指向材质。
  const opinion = cupOpinion({ dimension: 'lighting' });
  const discriminated = await runDiagnosisLoop({
    render: makeRender(), evaluate: makeEvaluate(),
    scene: syntheticScene(), opinions: [opinion], budget: {},
  });
  assert.equal(discriminated.ledger.entries[0].diagnosis.rootCause, 'material');
  assert.equal(discriminated.scene.objects.cup.params.roughness, 0.35);

  const bypassed = await runDiagnosisLoop({
    render: makeRender(), evaluate: makeEvaluate(),
    scene: syntheticScene(), opinions: [opinion], budget: {},
    bypass: { rootCauseDiscrimination: true },
  });
  const entry = bypassed.ledger.entries[0];
  assert.equal(entry.diagnosis.verdict, 'BYPASSED');
  assert.equal(entry.verdict, 'NO_REPAIR_KEPT');
  assert.ok(entry.wrongRepair);
  assert.equal(entry.wrongRepair.assumedRootCause, 'lighting');
  // 错修全部回退:粗糙度没动,灯光强度也恢复原值。
  assert.equal(bypassed.scene.objects.cup.params.roughness, 0.95);
  assert.equal(bypassed.scene.objects['key-light'].params.intensity, 1.3);
  assert.ok(entry.attempts.every(a => a.rollbackResult === 'rolled-back'));
});

test('端到端:根因未定只跑探针不修改;探针揭示后定论修复', async () => {
  // 去掉多视角摘要,避免结构推导探针补足证据,制造真证据不足。
  const noViews = renderFn => (scene, context) => {
    const artifact = renderFn(scene, context);
    delete artifact.diagnosticViews;
    return artifact;
  };
  const thin = await runDiagnosisLoop({
    render: noViews(makeRender({ probes: { baseColor: 'abnormal' } })),
    evaluate: makeEvaluate(), scene: syntheticScene(),
    opinions: [cupOpinion()], budget: { maxProbeRounds: 0 },
  });
  assert.equal(thin.ledger.entries[0].verdict, 'INDETERMINATE_PROBE_ONLY');
  assert.equal(thin.scene.objects.cup.params.roughness, 0.95);

  const revealed = await runDiagnosisLoop({
    render: noViews(makeRender({ probes: { baseColor: 'abnormal' },
      probeReveal: { ...MATERIAL_PROBES, depth: 'normal', silhouette: 'normal' } })),
    evaluate: makeEvaluate(), scene: syntheticScene(),
    opinions: [cupOpinion()], budget: { maxProbeRounds: 1 },
  });
  assert.equal(revealed.verdict, 'REPAIRED');
  assert.ok(revealed.ledger.entries[0].probeAttempts.length >= 1);
  assert.equal(revealed.scene.objects.cup.params.roughness, 0.35);
});

test('端到端:无映射意见降级、预算闸门、缺评价时机械指标封顶', async () => {
  const downgraded = await runDiagnosisLoop({
    render: makeRender(), evaluate: makeEvaluate(),
    scene: syntheticScene(),
    opinions: [cupOpinion({ paramPath: 'cup.shininess' })], budget: {},
  });
  assert.deepEqual(downgraded.downgradedOpinionIds, ['F-cup']);
  assert.equal(downgraded.scene.objects.cup.params.roughness, 0.95);

  const budgeted = await runDiagnosisLoop({
    render: makeRender(), evaluate: makeEvaluate({ glare: true }),
    scene: syntheticScene(), opinions: [cupOpinion()],
    budget: { maxPlansPerOpinion: 1 },
  });
  assert.equal(budgeted.ledger.entries[0].attempts.length, 1);
  assert.equal(budgeted.verdict, 'ALL_ROLLED_BACK');

  const mechanical = await runDiagnosisLoop({
    render: makeRender(), scene: syntheticScene(),
    opinions: [cupOpinion()], budget: {},
  });
  assert.equal(mechanical.verdict, 'REPAIRED');
  assert.equal(mechanical.ledger.entries[0].baselineEvaluation.source, 'mechanical');
  assert.ok(mechanical.claimCeiling.includes('封顶方向证据'));
  assert.ok(mechanical.ledger.mechanicalNote.includes('不冒充独立视觉评分'));
});

test('端到端:独立评审进校准账;看过系统结果作废', async () => {
  const judged = await runDiagnosisLoop({
    render: makeRender(), evaluate: makeEvaluate(),
    scene: syntheticScene(), opinions: [cupOpinion()], budget: {},
    independentJudge: () => ({ choice: 'after', judgeId: 'j1', blinded: true,
      flipPair: { winnerFirst: 'after', winnerSwapped: 'after' } }),
  });
  assert.equal(judged.calibration.summary.comparableGroups, 1);
  assert.equal(judged.calibration.summary.agreementRate, 1);
  assert.equal(judged.calibration.summary.flipConsistency, 1);

  const contaminated = await runDiagnosisLoop({
    render: makeRender(), evaluate: makeEvaluate(),
    scene: syntheticScene(), opinions: [cupOpinion()], budget: {},
    independentJudge: () => ({ choice: 'after', judgeId: 'j1', blinded: true,
      sawSystemChoice: true }),
  });
  assert.equal(contaminated.calibration.summary.voidedGroups, 1);
  assert.equal(contaminated.calibration.summary.comparableGroups, 0);
  assert.equal(contaminated.calibration.summary.agreementRate, null);
});
