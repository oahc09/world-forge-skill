// visual-diagnosis-loop 单测:09定位/10结构/11根因/12修复/13保护/14校准
// 正常/边界/负对照:缺定位、保护退步、评审不独立必须被抓,坏输入 fail-closed。
import { runDiagnosisLoop } from '../adapters/threejs/detail/diagnosis-executor.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  locateDifferences, regionIssues, regionIoU, findingLocalization, localizationCoverageAudit,
  structureDiagnosisAudit, materialRootCauseAudit, generateRepairPlans,
  repairPlanAudit, protectionAudit, selectionCalibrationAudit, diagnosisLoopAudit,
} from '../adapters/threejs/detail/visual-diagnosis-loop.js';

const finding = (over = {}) => ({
  id: 'F1', objectId: 'jelly-bell', dimension: 'material', severity: 4,
  frameRef: 'frames/final.png', viewId: 'hero',
  region: { x: 0.3, y: 0.2, w: 0.4, h: 0.35 },
  claim: '伞膜整面饱和粉,目标只占伞心小面积', ...over,
});

// ---------- 09 差异定位 ----------
test('09 完整定位可执行,覆盖率满分', () => {
  const r = localizationCoverageAudit([finding(), finding({ id: 'F2', severity: 2 })]);
  assert.equal(r.pass, true);
  assert.equal(r.coverage, 1);
  assert.equal(r.executableCount, 2);
});

test('09 缺定位降级不可执行:无对象/无区域/无帧证据/无视角', () => {
  for (const over of [{ objectId: '' }, { region: undefined },
    { frameRef: '' }, { viewId: undefined }, { claim: '' },
    { dimension: 'vibes' }, { severity: 9 }]) {
    const loc = findingLocalization(finding(over));
    assert.equal(loc.executable, false, JSON.stringify(over));
    assert.ok(loc.missing.length > 0);
  }
});

test('09 整帧区域不是定位,构图类全局意见例外', () => {
  const whole = { x: 0, y: 0, w: 1, h: 1 };
  assert.equal(findingLocalization(finding({ region: whole })).executable, false);
  assert.equal(findingLocalization(
    finding({ region: whole, dimension: 'composition' })).executable, true);
});

test('09 区域越界/NaN/负尺寸被抓;IoU 解析值', () => {
  assert.ok(regionIssues({ x: 0.8, y: 0, w: 0.4, h: 0.5 }).length);
  assert.ok(regionIssues({ x: NaN, y: 0, w: 0.4, h: 0.5 }).length);
  assert.ok(regionIssues({ x: 0, y: 0, w: -0.1, h: 0.5 }).length);
  assert.equal(regionIoU({ x: 0, y: 0, w: 0.5, h: 0.5 },
    { x: 0.25, y: 0, w: 0.5, h: 0.5 }), 0.333);
  assert.throws(() => regionIoU({ x: 2, y: 0, w: 0.5, h: 0.5 },
    { x: 0, y: 0, w: 0.5, h: 0.5 }), TypeError);
});

test('09 高严重度未定位一票否决,覆盖率达标也不放行', () => {
  const rows = [finding(), finding({ id: 'F2' }), finding({ id: 'F3' }),
    finding({ id: 'F4' }), finding({ id: 'F5', severity: 5, region: undefined })];
  const r = localizationCoverageAudit(rows);
  assert.equal(r.coverage, 0.8);
  assert.equal(r.pass, false);
  assert.deepEqual(r.downgraded, ['F5']);
});

test('09 未知对象/未知帧引用被抓;空清单与重复编号 fail-closed', () => {
  const r = localizationCoverageAudit([finding()],
    { knownObjectIds: ['other'], knownFrameRefs: ['frames/x.png'] });
  assert.equal(r.pass, false);
  assert.equal(localizationCoverageAudit([]).pass, false);
  assert.equal(localizationCoverageAudit([finding(), finding()]).pass, false);
  assert.throws(() => localizationCoverageAudit('nope'), TypeError);
  assert.throws(() => localizationCoverageAudit([], { minCoverage: 2 }), TypeError);
});

// ---------- 10 三维结构诊断 ----------
const views4 = [0, 90, 180, 270].map((a, i) =>
  ({ viewId: 'v' + i, azimuthDeg: a, elevationDeg: 10 }));
const structureInput = (over = {}) => ({
  structures: [{ objectId: 'mast', critical: true, targetRatio: 3, observedRatio: 3.1 }],
  views: views4,
  observations: views4.map(v => ({ objectId: 'mast', viewId: v.viewId, visibleFraction: 0.9 })),
  ...over,
});

test('10 多视角可见且比例在容差内通过', () => {
  const r = structureDiagnosisAudit(structureInput());
  assert.equal(r.pass, true);
  assert.equal(r.rows[0].verdict, 'OK');
  assert.equal(r.azimuthSectorsCovered, 4);
});

test('10 未观测不等于缺失;全视角不可见判缺失或遮挡并列遮挡者', () => {
  const unobs = structureDiagnosisAudit(structureInput({ observations: [] }));
  assert.equal(unobs.rows[0].verdict, 'UNOBSERVED');
  assert.equal(unobs.pass, false);
  const hidden = structureDiagnosisAudit(structureInput({
    observations: views4.map(v => ({ objectId: 'mast', viewId: v.viewId,
      visibleFraction: 0.1, occluderId: 'sail' })),
  }));
  assert.equal(hidden.rows[0].verdict, 'MISSING_OR_OCCLUDED');
  assert.deepEqual(hidden.rows[0].occluders, ['sail']);
});

test('10 关键结构可见视角不足、比例超容差、视角太集中被抓', () => {
  const oneView = structureDiagnosisAudit(structureInput({
    observations: [{ objectId: 'mast', viewId: 'v0', visibleFraction: 1 },
      ...views4.slice(1).map(v => ({ objectId: 'mast', viewId: v.viewId, visibleFraction: 0.2 }))],
  }));
  assert.equal(oneView.rows[0].verdict, 'INSUFFICIENT_VIEWS');
  const ratio = structureDiagnosisAudit(structureInput({
    structures: [{ objectId: 'mast', critical: true, targetRatio: 3, observedRatio: 3.6 }],
  }));
  assert.equal(ratio.rows[0].verdict, 'PROPORTION_OFF');
  assert.equal(ratio.rows[0].proportionDeviation, 0.2);
  const clustered = structureDiagnosisAudit(structureInput({
    views: [{ viewId: 'a', azimuthDeg: 0 }, { viewId: 'b', azimuthDeg: 20 }],
    observations: [{ objectId: 'mast', viewId: 'a', visibleFraction: 1 },
      { objectId: 'mast', viewId: 'b', visibleFraction: 1 }],
  }));
  assert.equal(clustered.pass, false);
  assert.ok(clustered.issues.some(m => m.includes('azimuth')));
});

test('10 比例恰在容差边界通过;坏观测值 fail-closed', () => {
  const edge = structureDiagnosisAudit(structureInput({
    structures: [{ objectId: 'mast', critical: true, targetRatio: 2,
      observedRatio: 2.2, ratioTolerance: 0.1 }],
  }));
  assert.equal(edge.rows[0].verdict, 'OK');
  const bad = structureDiagnosisAudit(structureInput({
    observations: [{ objectId: 'mast', viewId: 'v0', visibleFraction: 1.5 }],
  }));
  assert.equal(bad.pass, false);
  assert.throws(() => structureDiagnosisAudit({ structures: [] }), TypeError);
});

// ---------- 11 材质根因判别 ----------
test('11 材质根因:基础色异常+移灯症状不动+单件范围定论', () => {
  const r = materialRootCauseAudit({ objectId: 'jelly-bell', observations: {
    baseColor: 'abnormal', lightMove: 'staysOnSurface', scope: 'singleObject',
    noBloom: 'symptomStays' } });
  assert.equal(r.verdict, 'CONCLUSIVE');
  assert.equal(r.rootCause, 'material');
});

test('11 后处理根因:分量帧正常+关 pass 症状消失定论', () => {
  const r = materialRootCauseAudit({ objectId: 'tentacle', observations: {
    baseColor: 'normal', directOnly: 'normal', specularOnly: 'normal',
    postBypass: 'symptomGone' } });
  assert.equal(r.verdict, 'CONCLUSIVE');
  assert.equal(r.rootCause, 'post');
});

test('11 曝光根因:整帧范围+扫曝光同向变化定论', () => {
  const r = materialRootCauseAudit({ objectId: 'scene', observations: {
    baseColor: 'normal', scope: 'wholeFrame',
    exposureSweep: 'scalesWithExposure', noBloom: 'symptomStays' } });
  assert.equal(r.verdict, 'CONCLUSIVE');
  assert.equal(r.rootCause, 'exposure');
});

test('11 证据不足不许定论:单探针/并列都给下一探针', () => {
  const thin = materialRootCauseAudit({ objectId: 'x',
    observations: { baseColor: 'abnormal' } });
  assert.equal(thin.verdict, 'INDETERMINATE');
  assert.equal(thin.rootCause, null);
  assert.ok(thin.nextProbe);
  const tied = materialRootCauseAudit({ objectId: 'x', observations: {
    baseColor: 'normal', noBloom: 'symptomStays' } });
  assert.equal(tied.verdict, 'INDETERMINATE');
});

test('11 头名被观测推翻不许定论;灰模异常先回结构', () => {
  const contra = materialRootCauseAudit({ objectId: 'x', observations: {
    baseColor: 'abnormal', scope: 'singleObject', lightMove: 'movesWithLight',
    postBypass: 'symptomGone' } });
  assert.equal(contra.verdict, 'INDETERMINATE');
  const geo = materialRootCauseAudit({ objectId: 'x', observations: {
    grayModel: 'abnormal', baseColor: 'abnormal' } });
  assert.equal(geo.verdict, 'GEOMETRY_FIRST');
});

test('11 坏探针词表/缺对象 fail-closed', () => {
  const bad = materialRootCauseAudit({ objectId: 'x',
    observations: { baseColor: 'pinkish', mood: 'dreamy' } });
  assert.equal(bad.verdict, 'INDETERMINATE');
  assert.ok(bad.issues.length >= 2);
  assert.equal(materialRootCauseAudit({ observations: {
    baseColor: 'abnormal', scope: 'singleObject',
    lightMove: 'staysOnSurface' } }).verdict, 'INDETERMINATE');
  assert.throws(() => materialRootCauseAudit({ observations: [] }), TypeError);
});

// ---------- 12 修复策略选择 ----------
const materialDiagnosis = () => materialRootCauseAudit({ objectId: 'jelly-bell',
  observations: { baseColor: 'abnormal', lightMove: 'staysOnSurface',
    scope: 'singleObject', noBloom: 'symptomStays' } });

test('12 按根因生成多案:单变量/增益/风险/验证/回滚齐全并排序', () => {
  const plans = generateRepairPlans({ finding: finding(),
    diagnosis: materialDiagnosis(), rollbackRef: 'snap/before-F1' });
  assert.ok(plans.length >= 2);
  assert.ok(plans.every(p => p.variables.length === 1 && p.rollbackRef
    && p.verification.metric && p.objectId === 'jelly-bell'));
  const audit = repairPlanAudit(plans, { diagnosis: materialDiagnosis() });
  assert.equal(audit.pass, true);
  assert.equal(audit.ranking.length, plans.length);
  assert.equal(audit.recommended, audit.ranking[0]);
});

test('12 根因未定论只生成探针案,修复案审计被拦', () => {
  const ind = materialRootCauseAudit({ objectId: 'jelly-bell',
    observations: { baseColor: 'abnormal' } });
  const plans = generateRepairPlans({ finding: finding(), diagnosis: ind,
    rollbackRef: 'snap/x' });
  assert.equal(plans.length, 1);
  assert.equal(plans[0].kind, 'probe');
  const repair = [{ id: 'P1', objectId: 'jelly-bell', rootCause: 'material',
    variables: ['roughness'], expectedGain: 0.3, risk: 0.2, rollbackRef: 's',
    verification: { viewId: 'hero', metric: 'materialScore', threshold: '+0.3' } }];
  assert.equal(repairPlanAudit(repair, { diagnosis: ind }).pass, false);
});

test('12 多变量/无回滚/无验证/增益非正/互斥不对称被抓', () => {
  const base = { id: 'P1', objectId: 'o', variables: ['roughness'],
    expectedGain: 0.3, risk: 0.2, rollbackRef: 's',
    verification: { viewId: 'hero', metric: 'm', threshold: '+0.3' } };
  for (const over of [{ variables: ['a', 'b'] }, { rollbackRef: '' },
    { verification: { metric: 'm' } }, { expectedGain: 0 }, { risk: 2 },
    { objectId: '' }]) {
    assert.equal(repairPlanAudit([{ ...base, ...over }]).pass, false,
      JSON.stringify(over));
  }
  const asym = repairPlanAudit([{ ...base, conflictsWith: ['P2'] },
    { ...base, id: 'P2' }]);
  assert.equal(asym.pass, false);
  const sym = repairPlanAudit([{ ...base, conflictsWith: ['P2'] },
    { ...base, id: 'P2', conflictsWith: ['P1'] }]);
  assert.equal(sym.pass, true);
});

test('12 未定位意见/无回滚点/编号对不上不许生成方案', () => {
  assert.throws(() => generateRepairPlans({ finding: finding({ region: undefined }),
    diagnosis: materialDiagnosis(), rollbackRef: 's' }), TypeError);
  assert.throws(() => generateRepairPlans({ finding: finding(),
    diagnosis: materialDiagnosis() }), TypeError);
  const other = materialRootCauseAudit({ objectId: 'other', observations: {
    baseColor: 'abnormal', lightMove: 'staysOnSurface',
    scope: 'singleObject', noBloom: 'symptomStays' } });
  assert.throws(() => generateRepairPlans({ finding: finding(),
    diagnosis: other, rollbackRef: 's' }), TypeError);
});

// ---------- 13 局部修复保护 ----------
const protectionInput = (over = {}) => ({
  before: { focus: 4.2, composition: 4.0, atmosphere: 3.8 },
  after: { focus: 4.25, composition: 4.0, atmosphere: 3.85 },
  target: { before: 2.8, after: 3.4 },
  contextBefore: { viewId: 'hero', cameraHash: 'cam1', seed: 7 },
  contextAfter: { viewId: 'hero', cameraHash: 'cam1', seed: 7 },
  regions: [{ id: 'bell-core', objectId: 'jelly-bell',
    region: { x: 0.4, y: 0.3, w: 0.2, h: 0.2 }, before: 4.5, after: 4.45 }],
  ...over,
});

test('13 保护守恒且目标提升判 KEEP', () => {
  const r = protectionAudit(protectionInput());
  assert.equal(r.verdict, 'KEEP');
  assert.equal(r.pass, true);
  assert.equal(r.targetGain, 0.6);
});

test('13 焦点退步超容差判回滚,目标涨再多不补偿', () => {
  const r = protectionAudit(protectionInput({
    after: { focus: 3.9, composition: 4.0, atmosphere: 3.85 },
    target: { before: 2.8, after: 4.8 } }));
  assert.equal(r.verdict, 'ROLLBACK');
  assert.equal(r.pass, false);
  assert.equal(r.regressions[0].metric, 'focus');
});

test('13 高分区域退步判回滚;低分区域是修复对象不受保护', () => {
  const high = protectionAudit(protectionInput({
    regions: [{ id: 'core', region: { x: 0.4, y: 0.3, w: 0.2, h: 0.2 },
      before: 4.6, after: 4.2 }] }));
  assert.equal(high.verdict, 'ROLLBACK');
  const low = protectionAudit(protectionInput({
    regions: [{ id: 'weak', region: { x: 0.4, y: 0.3, w: 0.2, h: 0.2 },
      before: 2.5, after: 2.2 }] }));
  assert.equal(low.verdict, 'KEEP');
  assert.equal(low.regionRows[0].protected, false);
});

test('13 缺指标/前后条件不一致判 INDETERMINATE 不默认守恒', () => {
  assert.equal(protectionAudit(protectionInput({
    after: { focus: 4.25, composition: 4.0 } })).verdict, 'INDETERMINATE');
  assert.equal(protectionAudit(protectionInput({
    contextAfter: { viewId: 'side', cameraHash: 'cam1', seed: 7 },
  })).verdict, 'INDETERMINATE');
  const noCtx = protectionInput();
  delete noCtx.contextBefore; delete noCtx.contextAfter;
  assert.equal(protectionAudit(noCtx).verdict, 'INDETERMINATE');
  assert.throws(() => protectionAudit({ before: null, after: {} }), TypeError);
});

test('13 退步恰在容差边界不回滚', () => {
  const r = protectionAudit(protectionInput({
    after: { focus: 4.05, composition: 3.8, atmosphere: 3.6 } }));
  assert.equal(r.verdict, 'KEEP');
});

// ---------- 14 候选选优校准 ----------
const group = (id, over = {}) => ({
  groupId: id, autoWinner: 'A',
  judges: [{ judgeId: 'j1', winner: 'A', blinded: true },
    { judgeId: 'j2', winner: 'A', blinded: true }],
  flipPairs: [{ winnerFirst: 'A', winnerSwapped: 'A' }],
  scorePairs: [{ autoScore: 3.6, judgeScore: 3.5 }],
  ...over,
});
const fourGroups = () => ['g1', 'g2', 'g3', 'g4'].map(id => group(id));

test('14 一致率高+翻转稳+双评审判 CALIBRATED', () => {
  const r = selectionCalibrationAudit(fourGroups());
  assert.equal(r.verdict, 'CALIBRATED');
  assert.equal(r.agreementRate, 1);
  assert.equal(r.flipConsistency, 1);
  assert.equal(r.bias, 0.1);
});

test('14 自动选择与评审不一致被抓', () => {
  const groups = fourGroups();
  groups[0] = group('g1', { autoWinner: 'B' });
  groups[1] = group('g2', { autoWinner: 'B' });
  const r = selectionCalibrationAudit(groups);
  assert.equal(r.agreementRate, 0.5);
  assert.equal(r.verdict, 'MISCALIBRATED');
});

test('14 评审不独立必须被抓:看过自动结果/作者/未盲评', () => {
  for (const judgeOver of [{ sawAutoPick: true }, { isAuthor: true },
    { blinded: false }]) {
    const groups = fourGroups();
    groups[0] = group('g1', { judges: [
      { judgeId: 'j1', winner: 'A', blinded: true, ...judgeOver },
      { judgeId: 'j2', winner: 'A', blinded: true }] });
    const r = selectionCalibrationAudit(groups);
    assert.equal(r.pass, false, JSON.stringify(judgeOver));
    assert.equal(r.rows[0].independent, false);
    assert.equal(r.comparableGroups, 3);
  }
});

test('14 单评审封顶方向证据;样本太少不作校准结论', () => {
  const single = ['g1', 'g2', 'g3', 'g4'].map(id => group(id, {
    judges: [{ judgeId: 'only', winner: 'A', blinded: true }] }));
  const r = selectionCalibrationAudit(single);
  assert.equal(r.verdict, 'INSUFFICIENT_EVIDENCE');
  assert.ok(r.claimCeiling.includes('封顶'));
  assert.equal(selectionCalibrationAudit([group('g1')]).verdict,
    'INSUFFICIENT_EVIDENCE');
});

test('14 翻转不一致与分数系统性高估被抓;平票组不进分母', () => {
  const flip = fourGroups().map(g => ({ ...g,
    flipPairs: [{ winnerFirst: 'A', winnerSwapped: 'B' }] }));
  assert.equal(selectionCalibrationAudit(flip).verdict, 'MISCALIBRATED');
  const biased = fourGroups().map(g => ({ ...g,
    scorePairs: [{ autoScore: 4.2, judgeScore: 3.5 }] }));
  const rb = selectionCalibrationAudit(biased);
  assert.equal(rb.bias, 0.7);
  assert.equal(rb.verdict, 'MISCALIBRATED');
  const tied = fourGroups();
  tied[0] = group('g1', { judges: [
    { judgeId: 'j1', winner: 'A', blinded: true },
    { judgeId: 'j2', winner: 'B', blinded: true }] });
  const rt = selectionCalibrationAudit(tied);
  assert.equal(rt.rows[0].consensus, null);
  assert.equal(rt.comparableGroups, 3);
  assert.throws(() => selectionCalibrationAudit('nope'), TypeError);
});

// ---------- 闭环聚合 ----------
test('闭环六段全过判 LOOP_CLOSED,缺段 PARTIAL 并指下一动作', () => {
  const diagnosis = materialDiagnosis();
  const plans = generateRepairPlans({ finding: finding(), diagnosis,
    rollbackRef: 'snap/x' });
  const full = diagnosisLoopAudit({
    localization: { findings: [finding()] },
    structure: structureInput(),
    rootCause: { objectId: 'jelly-bell', observations: {
      baseColor: 'abnormal', lightMove: 'staysOnSurface',
      scope: 'singleObject', noBloom: 'symptomStays' } },
    repairPlan: { plans, diagnosis },
    protection: protectionInput(),
    selection: { groups: fourGroups() },
  });
  assert.equal(full.verdict, 'LOOP_CLOSED');
  assert.equal(full.pass, true);

  const partial = diagnosisLoopAudit({ localization: { findings: [finding()] } });
  assert.equal(partial.verdict, 'PARTIAL');
  assert.equal(partial.pass, false);
  assert.ok(partial.nextAction.includes('多视角'));

  const open = diagnosisLoopAudit({
    localization: { findings: [finding({ region: undefined })] } });
  assert.equal(open.verdict, 'LOOP_OPEN_FAIL');
  assert.ok(open.nextAction.includes('定位'));
});

test('对象差异按稳定名跨帧对齐，保留遮挡边界两侧，背景单列',()=>{
  const rgba=values=>Uint8Array.from(values.flatMap(v=>[v&255,v>>8,0,255]));
  const before={width:2,height:2,objects:[null,'wheel','post'],
    rgb:rgba([10,10,10,10]),objectId:rgba([1,1,2,0])};
  const after={...before,objects:[null,'post','wheel'],
    rgb:rgba([30,29,60,70]),objectId:rgba([2,2,2,0])};
  const r=locateDifferences(before,after,{threshold:20});
  assert.equal(r.changedPixels,3);
  assert.equal(r.backgroundPixels,1);
  assert.deepEqual(r.findings.map(v=>[v.objectId,v.pixels]),[['wheel',2],['post',1]]);
  assert.deepEqual(r.findings[0].region,{x:0,y:0,w:.5,h:1});
  assert.deepEqual(r.findings[1].region,{x:0,y:.5,w:.5,h:.5});
  assert.equal(locateDifferences(before,before).changedPixels,0);
  assert.throws(()=>locateDifferences(before,{...after,width:1}),/dimensions/);
  assert.throws(()=>locateDifferences(before,{...after,objectId:rgba([1,256,2,0])}),/unknown/);
});

// T31-32 两个独立材质机制。首案有增益，但第二案增益更高。
const contest = (options = {}) => runDiagnosisLoop({
  scene: {objects: {'jelly-bell': {id:'jelly-bell', params:{roughness:1, saturation:1}}}},
  registry: ['roughness','saturation'].map(name => ({
    path:'jelly-bell.'+name, min:0, max:1, step:0.1, nominalValue:0.2,
    rootCause:'material', dimension:'material',
  })),
  opinions: [finding({paramPath:'jelly-bell.roughness'})],
  budget: {maxRounds:4, maxPlansPerOpinion:2},
  targetScore: 4.4,
  render(scene, context) {
    const {roughness, saturation} = scene.objects['jelly-bell'].params;
    return {artifactRef: [context.round, context.phase, context.planId].join('-'),
      probes: {baseColor:'abnormal', lightMove:'staysOnSurface',
        scope:'singleObject', noBloom:'symptomStays'},
      mechanical: {targetScore: 5 - 2*roughness - saturation,
        protection: {focus:4, composition:4, color:4, subjectIdentity:4}}};
  },
  ...options,
});

test('31–32 同基线选出增益较大的不同机制，重取证据后再修另一项', async () => {
  const samples = [];
  const r = await contest({refreshOpinion: ({scene, round}) => {
    samples.push([round, scene.objects['jelly-bell'].params.roughness]);
  }});
  const {entries, stopReason, experience} = r.ledger;
  assert.deepEqual(samples, [[1,1],[2,0.2]]);
  assert.equal(entries[0].selection.variables.length, 2);
  assert.equal(entries[0].attempts[0].verdict,'ROLLED_BACK_OUTRANKED');
  assert.equal(entries[0].attempts[1].plan.variable, 'jelly-bell.roughness');
  assert.equal(entries[0].attempts[1].verdict, 'KEPT');
  assert.ok(Math.abs(entries[1].finalScore - 4.4) < 1e-9);
  assert.deepEqual(r.repairedOpinionIds,['F1']);
  assert.equal(experience.length, r.ledger.attempts.length);
  assert.equal(stopReason,'TARGET_REACHED');
});

test('31–32 单视角退步或证据不齐不许保留，停机保留原场景', async () => {
  const r = await contest({evaluate: ({artifact, plan}) => ({
    ...artifact.mechanical, viewScores: !plan ? {front:2, side:3}
      : plan.variable.endsWith('saturation') ? {front:4, side:2} : {front:5},
  })});
  assert.deepEqual(r.ledger.attempts.map(a=>a.verdict), [
    'ROLLED_BACK_VIEW_REGRESSION','ROLLED_BACK_VIEW_INDETERMINATE']);
  assert.equal(r.ledger.stopReason,'NO_PROGRESS');
  assert.deepEqual(r.scene.objects['jelly-bell'].params,{roughness:1,saturation:1});
});

test('32 跨轮累计保护与共享预算均可中止，部分改善不冒充达标', async () => {
  const r = await contest({evaluate: ({artifact, scene}) => {
    const {roughness, saturation} = scene.objects['jelly-bell'].params;
    const focus = 4 - 0.1 * Number(roughness < 1) - 0.1 * Number(saturation < 1);
    return {...artifact.mechanical, protection:{...artifact.mechanical.protection,focus}};
  }});
  assert.equal(r.verdict,'PARTIAL_REPAIRED');
  assert.equal(r.ledger.entries[1].attempts[0].cumulativeProtection.verdict,'ROLLBACK');
  assert.equal(r.scene.objects['jelly-bell'].params.saturation,1);
  const short = await contest({budget:{maxRounds:4,maxRenders:2}});
  assert.equal(short.ledger.stopReason,'BUDGET_EXHAUSTED');
  assert.equal(short.ledger.budget.used.renders,2);
  assert.equal(short.ledger.entries[0].selection.complete,false);
});
