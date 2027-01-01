// tools/visual-repair-loop 单测: 确定性软件渲染 + diagnosis-
// executor 真闭环。断言缺陷被定位、参数 diff 只动目标参数、修复
// 后机械指标改善、保护检查通过、保护失败时回退、同种子可复现。
// 机械指标只作客观诊断, 本测试不冒充独立视觉评分。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  runVisualRepairLoop, renderScene, buildRepairScene, encodePng,
} from '../tools/visual-repair-loop.mjs';

const outDir = () => mkdtemp(join(tmpdir(), 'worldforge-repair-'));

test('视觉闭环: 缺陷被定位, 根因判为 geometry 且定论', async () => {
  const dir = await outDir();
  const report = await runVisualRepairLoop(
    {outDir: dir, width: 480, height: 300});
  assert.equal(report.detection.defectDetected, true);
  assert.equal(report.detection.objectId, 'subject');
  assert.ok(report.detection.contactGapPx > 20,
    '悬浮间隙应 >20px, 实测 ' + report.detection.contactGapPx);
  assert.ok(report.detection.region.w > 0.15
    && report.detection.region.h > 0.2);
  assert.equal(report.probes.contact, 'gap');
  assert.equal(report.probes.grayModel, 'abnormal');
  assert.equal(report.probes.baseColor, 'normal');
  assert.equal(report.structure.verdict, 'POSITION_OFF');
  assert.equal(report.diagnosis.verdict, 'CONCLUSIVE');
  assert.equal(report.diagnosis.rootCause, 'geometry');
  assert.equal(report.mapping.executable, true);
  assert.equal(report.mapping.paramPath, 'subject.position.y');
});

test('视觉闭环: 只改目标参数, 指标改善, 保护通过并保留', async () => {
  const dir = await outDir();
  const report = await runVisualRepairLoop(
    {outDir: dir, width: 480, height: 300});
  assert.equal(report.verdict, 'REPAIRED');
  assert.equal(report.entryVerdict, 'REPAIRED');
  assert.ok(report.keptPlanId);
  // 参数 diff 只动 subject.position.y, 其余注册参数逐一不变
  assert.equal(report.parameterDiff.objectId, 'subject');
  assert.equal(report.parameterDiff.before.y, 1.4);
  assert.equal(report.parameterDiff.after.y, 0.85);
  assert.equal(report.parameterDiff.before.x,
    report.parameterDiff.after.x);
  for (const path of Object.keys(report.initialParams)) {
    if (path === 'subject.position.y') continue;
    assert.equal(report.finalParams[path], report.initialParams[path],
      path + ' 不应被改动');
  }
  assert.equal(report.finalParams['subject.position.y'], 0.85);
  // 机械指标改善: 间隙消除, 质心下移回构图区
  assert.equal(report.metricsAfter.contactGapWorld, 0);
  assert.ok(report.metricsDiff.contactGapPx < -30);
  assert.ok(report.metricsDiff.subjectCentroidY > 0.08);
  assert.ok(Number.isFinite(report.metricsBefore.whole.meanLuminance));
  assert.ok(Number.isFinite(
    report.metricsAfter.subject.highlightFraction));
  // 保护检查逐项通过
  const kept = report.attempts.find(a => a.verdict === 'KEPT');
  assert.ok(kept);
  assert.equal(kept.protection.verdict, 'KEEP');
  assert.deepEqual(kept.protection.regressions, []);
  assert.ok(kept.targetGain > 1);
  // 帧文件与报告真实落盘, PNG 魔数正确
  for (const name of ['before-defect.png', 'after.png',
    'probe-gray.png', 'probe-basecolor.png']) {
    const buf = await readFile(join(dir, name));
    assert.deepEqual([...buf.subarray(0, 4)], [137, 80, 78, 71], name);
    assert.ok(report.frames[name].sha256.length === 64);
  }
  const saved = JSON.parse(await readFile(join(dir, 'report.json'), 'utf8'));
  assert.equal(saved.verdict, 'REPAIRED');
  assert.ok(saved.disclaimer.includes('不冒充独立视觉评分'));
});

test('视觉闭环: 保护失败时回退, 最终参数回到缺陷状态', async () => {
  const dir = await outDir();
  const report = await runVisualRepairLoop({outDir: dir,
    width: 480, height: 300, protectionBias: {composition: -2}});
  assert.notEqual(report.verdict, 'REPAIRED');
  assert.equal(report.entryVerdict, 'NO_REPAIR_KEPT');
  assert.equal(report.keptPlanId, null);
  assert.ok(report.attempts.length >= 1);
  assert.ok(report.attempts.every(
    a => a.verdict === 'ROLLED_BACK_PROTECTION'));
  assert.ok(report.attempts.every(
    a => a.rollbackResult === 'rolled-back'));
  assert.ok(report.attempts[0].protection.regressions
    .some(r => r.metric === 'composition'));
  // 回退后场景参数与初始一致, 没有偷偷保留修复
  assert.deepEqual(report.finalParams, report.initialParams);
  assert.equal(report.parameterDiff, null);
  assert.deepEqual(report.metricsAfter, report.metricsBefore);
  assert.deepEqual(await readFile(join(dir, 'after.png')),
    await readFile(join(dir, 'before-defect.png')));
});

test('视觉闭环: 同种子确定性复现, 无缺陷时不误报', async () => {
  const a = await runVisualRepairLoop(
    {outDir: await outDir(), width: 320, height: 200, seed: 7});
  const b = await runVisualRepairLoop(
    {outDir: await outDir(), width: 320, height: 200, seed: 7});
  assert.equal(a.frames['before-defect.png'].sha256,
    b.frames['before-defect.png'].sha256);
  assert.equal(a.frames['after.png'].sha256,
    b.frames['after.png'].sha256);
  assert.equal(a.detection.contactGapPx, b.detection.contactGapPx);
  const clean = await runVisualRepairLoop({outDir: await outDir(),
    width: 320, height: 200, defect: 'none'});
  assert.equal(clean.verdict, 'NO_DEFECT_DETECTED');
  assert.equal(clean.detection.defectDetected, false);
});

test('平底箱体穿入需上移，修复后投影负间隙不误判', async () => {
  const r = await runVisualRepairLoop({shape: 'box', defect: 'penetrating',
    width: 320, height: 200, writeFiles: false});
  assert.equal(r.detection.contact, 'penetration');
  assert.equal(r.structure.verdict, 'POSITION_OFF');
  assert.equal(r.metricsBefore.contactGapWorld, -0.25);
  assert.equal(r.verdict, 'REPAIRED');
  assert.equal(r.metricsAfter.contactGapWorld, 0);
  assert.ok(r.metricsAfter.contactGapPx < 0);
  assert.ok(r.parameterDiff.after.y > r.parameterDiff.before.y);
});

test('软件渲染: 参数真的驱动像素 (粗糙度/位置改变帧)', () => {
  const scene = buildRepairScene({seed: 23});
  const base = renderScene(scene, {width: 320, height: 200});
  const glossy = structuredClone(scene);
  glossy.objects.subject.params.roughness = 0.05;
  const glossyFrame = renderScene(glossy, {width: 320, height: 200});
  assert.notEqual(Buffer.from(encodePng(base)).toString('hex'),
    Buffer.from(encodePng(glossyFrame)).toString('hex'));
  assert.ok(glossyFrame.stats.subject.meanLuminance
    !== base.stats.subject.meanLuminance);
  const grounded = structuredClone(scene);
  grounded.objects.subject.position.y = 0.8;
  const groundedFrame = renderScene(grounded, {width: 320, height: 200});
  assert.ok(base.stats.contactGapPx > 20);
  assert.ok(groundedFrame.stats.contactGapPx <= 0);
});

test('复合缺陷按接触、构图、曝光、材质复验，保留真实竞争和回退记录', async () => {
  const report = await runVisualRepairLoop({defect:'compound',width:320,height:200,writeFiles:false});
  assert.equal(report.verdict,'REPAIRED');
  assert.deepEqual(report.history.map(h=>h.id),['contact','framing','exposure','surface']);
  assert.ok(report.history.every(h=>h.final<=h.tolerance));
  const framing=report.history[1].ledger;
  assert.ok(framing.experience.some(e=>e.variable==='scene.fov'&&e.outcome.startsWith('ROLLED_BACK')));
  assert.ok(framing.experience.some(e=>e.variable==='scene.cameraDistance'&&e.outcome==='KEPT'));
  assert.equal(report.frames['reference.png'].sha256, report.frames['after.png'].sha256);
  assert.equal(report.frames['reference-side.png'].sha256, report.frames['after-side.png'].sha256);
});
