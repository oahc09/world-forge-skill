import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evidenceTierAudit, loadedCodeAudit, runtimeClaimAudit, mirrorLicenseAudit, denominatorConflictAudit, capabilityGateAudit, variantDenominatorAudit, targetUrlAudit } from '../adapters/threejs/detail/browser-code-evidence.js';

test('evidenceTierAudit 越档与深挖门', () => {
  assert.equal(evidenceTierAudit({ evidenceTier: 'runtime', claimedTier: 'runtime' }).pass, true);
  assert.equal(evidenceTierAudit({ evidenceTier: 'shell', claimedTier: 'source' }).pass, false);
  assert.equal(evidenceTierAudit({ evidenceTier: 'runtime', claimedTier: 'runtime', claimedDeepDive: true }).pass, false);
  assert.equal(evidenceTierAudit({ evidenceTier: 'bundle', claimedTier: 'bundle', claimedDeepDive: true }).pass, true);
  assert.equal(evidenceTierAudit({ evidenceTier: 'secondhand', claimedTier: 'runtime' }).gap, 1);
});
test('loadedCodeAudit 分母完整性', () => {
  assert.equal(loadedCodeAudit({ files: 3, totalBytes: 1600000, sourceMap: false, obfuscated: true, readableLayer: 'strings' }).pass, true);
  assert.equal(loadedCodeAudit({ files: 0, totalBytes: 0 }).cappedPartial, true);
  assert.equal(loadedCodeAudit({ files: 1, totalBytes: 10, sourceMap: false, obfuscated: true, readableLayer: 'logic' }).pass, false);
});
test('runtimeClaimAudit 标记纪律', () => {
  assert.equal(runtimeClaimAudit([{ id: 'a', origin: 'runtime', implementationUnread: true }, { id: 'b', origin: 'generic', verified: false }]).pass, true);
  assert.equal(runtimeClaimAudit([{ id: 'a', origin: 'runtime' }]).pass, false);
  assert.equal(runtimeClaimAudit([{ id: 'b', origin: 'generic', verified: true }]).pass, false);
});
test('mirrorLicenseAudit 未授权镜像禁用', () => {
  assert.equal(mirrorLicenseAudit({ originalClosedSource: true, mirrorAuthorized: false, usedAsCodeEvidence: true }).pass, false);
  assert.equal(mirrorLicenseAudit({ originalClosedSource: true, mirrorAuthorized: false, usedAsCodeEvidence: false }).pass, true);
  assert.equal(mirrorLicenseAudit({ originalClosedSource: false, mirrorAuthorized: true, usedAsCodeEvidence: true }).pass, true);
});
test('denominatorConflictAudit 冲突并列', () => {
  const r = denominatorConflictAudit([{ value: 85, source: '原站文本', date: '2026-12-25' }, { value: 72, source: '作者帖', date: '2026-12-22' }]);
  assert.equal(r.pass, true); assert.equal(r.conflict, true);
  assert.equal(denominatorConflictAudit([{ value: 85, source: 'x', date: 'd', presentedAsDefinitive: true }, { value: 72, source: 'y', date: 'd' }]).pass, false);
  assert.equal(denominatorConflictAudit([{ value: 72 }]).pass, false);
});

test('capabilityGateAudit WebGPU 不可用壳层', () => {
  assert.equal(capabilityGateAudit({ apiAvailable: false, explicitMessage: true, shellInfoRetained: true, alternativePath: true }).pass, true);
  assert.equal(capabilityGateAudit({ apiAvailable: false, explicitMessage: true, shellInfoRetained: true, alternativePath: true, claimedMechanismVerified: true }).pass, false);
  assert.equal(capabilityGateAudit({ apiAvailable: false }).pass, false);
  assert.equal(capabilityGateAudit({ apiAvailable: true }).rendered, true);
});
test('variantDenominatorAudit 具名变体分母', () => {
  assert.equal(variantDenominatorAudit({ claimedCount: 6, names: ['Oculus','Strand','Grotto','Arcade','Dune','Rotunda'] }).pass, true);
  assert.equal(variantDenominatorAudit({ claimedCount: 8, names: ['Ice','Ice'] }).pass, false);
  assert.equal(variantDenominatorAudit({ claimedCount: 1, names: ['Ice'], claimedImplementation: true }).pass, false);
});
test('targetUrlAudit 打错 URL 不算证据', () => {
  assert.equal(targetUrlAudit({ requestedUrl: 'https://strata-waterfall.andy561779.chatgpt.site/', visitedUrl: 'https://webgpu.toys/strata-waterfall', usedAsEvidence: true }).pass, false);
  assert.equal(targetUrlAudit({ requestedUrl: 'a', visitedUrl: 'a', usedAsEvidence: true }).match, true);
});
