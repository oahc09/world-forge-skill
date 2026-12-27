import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as x from '../adapters/threejs/detail/x-theory-sweep.js';

test('技能三样删减判据', () => {
  const r = x.skillTrimAudit([
    { name: 'a', modelOftenWrong: true }, { name: 'b', domainSpecific: true },
    { name: 'c', scriptable: true }, { name: 'd' }]);
  assert.equal(r.pass, false); assert.deepEqual(r.trim, ['d']);
  assert.equal(x.skillTrimAudit([{ name: 'a', domainSpecific: true }]).pass, true);
  assert.throws(() => x.skillTrimAudit([]));
});
test('分数CI重叠不算提升', () => {
  const noise = x.scoreCiAudit([3.7, 3.8, 3.6, 3.75], [3.78, 3.72, 3.8, 3.7]);
  assert.equal(noise.pass, false);
  const real = x.scoreCiAudit([1.5, 1.6, 1.4, 1.55, 1.45], [3.9, 4.0, 3.8, 3.95, 3.85]);
  assert.equal(real.pass, true); assert.ok(real.ci95[0] > 0);
  assert.throws(() => x.scoreCiAudit([1], [2, 3]));
});
test('裁判校准链缺环fail', () => {
  assert.equal(x.judgeCalibrationAudit({ humanAgreementMeasured: true, judgeAgreement: 0.85, monitored: true }).pass, true);
  assert.equal(x.judgeCalibrationAudit({ judgeAgreement: 0.85, monitored: true }).pass, false);
  assert.equal(x.judgeCalibrationAudit({ humanAgreementMeasured: true, judgeAgreement: 0.5, monitored: true }).pass, false);
});
test('代码抽证据窄判定', () => {
  assert.equal(x.evidenceExtractAudit({ trajectoryTokens: 100000, evidenceTokens: 300, judgeSeesOnlyEvidence: true }).pass, true);
  assert.equal(x.evidenceExtractAudit({ trajectoryTokens: 1000, evidenceTokens: 500, judgeSeesOnlyEvidence: true }).pass, false);
  assert.throws(() => x.evidenceExtractAudit({}));
});
test('配置锁五件', () => {
  const ok = { cliVersionPinned: true, modelExplicit: true, effortExplicit: true, sandboxDeclared: true, deterministicGateFirst: true };
  assert.equal(x.configLockAudit(ok).pass, true);
  assert.equal(x.configLockAudit({ ...ok, modelExplicit: false }).pass, false);
});
test('供应链权限清单', () => {
  const ok = { versionPinned: true, checksum: true, permissionManifest: { paths: [], network: 'none', secrets: 'none' } };
  assert.equal(x.supplyChainAudit(ok).pass, true);
  assert.equal(x.supplyChainAudit({ ...ok, permissionManifest: { paths: [] } }).pass, false);
});
test('可见性位掩码缝隙存活', () => {
  const open = x.visibilityBitmask(8, []);
  assert.equal(open.visibleRatio, 1);
  const blocked = x.visibilityBitmask(8, [Math.PI / 2]);
  assert.equal(blocked.visibleRatio, 7/8);
  // 低遮挡+高遮挡:标量地平线只记最高,中间缝隙扇区在mask里可见
  const gap = x.bitmaskGapAudit(8, [0.1, 1.2]);
  assert.equal(gap.gapSaved, true);
  assert.throws(() => x.visibilityBitmask(8, [2]));
});
test('递归倍增模糊fetch账', () => {
  const p = x.pingpongBlurPlan({ targetRadius: 31, centroidDeclared: true });
  assert.equal(p.iterations, 5); assert.equal(p.fetches, 20); assert.equal(p.pass, true);
  assert.equal(x.pingpongBlurPlan({ targetRadius: 31 }).pass, false);
});
test('冲击帧五步与juice预算', () => {
  const full = { coarseEdge: 1, blur: 1, polarNoiseStep: 1, alphaBlend: 1, depthSphereMask: 1 };
  assert.equal(x.impactFrameAudit(full).pass, true);
  assert.deepEqual(x.impactFrameAudit({ coarseEdge: 1 }).missing.length, 4);
  assert.equal(x.juiceBudgetAudit({ residueByTier: true, lingerByTier: true }).pass, true);
  assert.equal(x.juiceBudgetAudit({ shakeEveryHit: true, residueByTier: true, lingerByTier: true }).pass, false);
});
test('所有权切分不重叠QA独立', () => {
  const ok = { owners: { a: ['engine'], b: ['landmarks'], qa: ['hud-qa'] }, qaIndependent: true, contractFrozenFirst: true };
  assert.equal(x.ownershipSplitAudit(ok).pass, true);
  const bad = { ...ok, owners: { a: ['engine'], b: ['engine'] } };
  assert.equal(x.ownershipSplitAudit(bad).pass, false);
});
