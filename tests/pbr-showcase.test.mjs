import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../adapters/threejs/detail/pbr-showcase.js';

test('env 健康带与失效', () => {
  assert.equal(p.envShowcaseAudit({ dynamicRange: 19.6, highlightShare: 0.055 }).pass, true);
  assert.equal(p.envShowcaseAudit({ dynamicRange: 1.86, highlightShare: 0.05 }).pass, false);
  assert.equal(p.envShowcaseAudit({ dynamicRange: 20, highlightShare: 0.2 }).pass, false);
  assert.throws(() => p.envShowcaseAudit({}));
});
test('预滤波守恒:默认 k=5 钉死,泄漏被抓', () => {
  assert.equal(p.conservedStripGain(0), 1);
  assert.ok(Math.abs(p.conservedStripGain(0.85) - 1 / 5.25) < 1e-9);
  assert.equal(p.envBlurEnergyAudit(0.45, 0.452).pass, true);
  assert.equal(p.envBlurEnergyAudit(0.355, 1.855).pass, false); // 旧 hero 泄漏
});
test('金属甜区与失效', () => {
  assert.deepEqual(p.metalShowcaseAudit({}), { pass: true, sweet: true, issues: [] });
  assert.equal(p.metalShowcaseAudit({ metallic: 0.5 }).pass, false);
  assert.equal(p.metalShowcaseAudit({ roughness: 0.85 }).pass, false);
  assert.equal(p.metalShowcaseAudit({ roughness: 0.1 }).pass, false);
});
test('双瓣 IBL 等效粗糙探针值', () => {
  assert.ok(Math.abs(p.dualLobeIblRoughness(0.25, 0.8, 0.5) - 0.525) < 0.01);
  assert.equal(p.dualLobeIblRoughness(0.4, 0.4), 0.4);
});
test('电介质 F0 纪律默认钉死', () => {
  assert.equal(p.dielectricAudit({}).pass, true);
  assert.equal(p.dielectricAudit({ reflectance: 1 }).pass, false);
  assert.equal(p.dielectricAudit({ specularTinted: true }).pass, false);
});
test('软材质光向相反', () => {
  assert.equal(p.softShowcaseAudit({ lobe: 'sheen' }).pass, true);
  assert.equal(p.softShowcaseAudit({ lobe: 'sheen', lightFromBehind: true }).pass, false);
  assert.equal(p.softShowcaseAudit({ lobe: 'transmission', lightFromBehind: true, thicknessGradient: 1 }).pass, true);
  assert.equal(p.softShowcaseAudit({ lobe: 'transmission', lightFromBehind: true }).pass, false);
  assert.throws(() => p.softShowcaseAudit({ lobe: 'x' }));
});
test('舞台 bypass 签名', () => {
  const r = p.stageBypassAudit({ fullContrast: 17.85, flatContrast: 6.79, envOffMeanDrop: 0.39 });
  assert.equal(r.pass, true); assert.ok(r.contrastRatio > 2.6);
  assert.equal(p.stageBypassAudit({ fullContrast: 7, flatContrast: 6.79, envOffMeanDrop: 0.39 }).pass, false);
});
