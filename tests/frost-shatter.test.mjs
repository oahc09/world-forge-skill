import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sealCoverageAudit, shellThicknessAudit, crackOriginAudit, crackStageAudit,
  shardAudit, revealSyncAudit, residualAudit, stateAudit }
  from '../adapters/threejs/detail/frost-shatter.js';

test('覆盖序肢端先脸最后, 未满宣称已封FAIL', () => {
  const ok = [{ id: 'arm', zone: 'limb', coverage: 1 }, { id: 'chest', zone: 'torso', coverage: 0.9 }, { id: 'face', zone: 'face', coverage: 0.5 }];
  assert.equal(sealCoverageAudit(ok).pass, true);
  assert.equal(sealCoverageAudit(ok, { claimedSealed: true }).pass, false);
  assert.equal(sealCoverageAudit([{ id: 'f', zone: 'face', coverage: 1 }, { id: 'c', zone: 'torso', coverage: 0.4 }]).pass, false);
});
test('壳厚有界且剪影保留', () => {
  assert.equal(shellThicknessAudit({ thickness: 0.05, height: 1.8, opacity: 0.6, silhouetteKept: true }).pass, true);
  assert.equal(shellThicknessAudit({ thickness: 0.3, height: 1.8, opacity: 0.6, silhouetteKept: true }).pass, false);
  assert.equal(shellThicknessAudit({ thickness: 0.05, height: 1.8, opacity: 0.6, silhouetteKept: false }).pass, false);
});
test('裂源胸口且传播单调, 同帧均匀FAIL', () => {
  assert.equal(crackOriginAudit({ originZone: 'torso', cracks: [{ dist: 0.1, arrival: 0 }, { dist: 0.5, arrival: 0.2 }, { dist: 1, arrival: 0.5 }] }).pass, true);
  assert.equal(crackOriginAudit({ originZone: 'limb', cracks: [{ dist: 0, arrival: 0 }] }).pass, false);
  assert.equal(crackOriginAudit({ originZone: 'torso', cracks: [{ dist: 0, arrival: 0 }, { dist: 1, arrival: 0 }, { dist: 2, arrival: 0 }] }).pass, false);
});
test('裂纹分级单调, 跳级须冲击', () => {
  const seq = [{ level: 0, integrity: 1 }, { level: 1, integrity: 0.7 }, { level: 2, integrity: 0.2 }];
  assert.equal(crackStageAudit(seq).pass, true);
  assert.equal(crackStageAudit([{ level: 0, integrity: 1 }, { level: 2, integrity: 0.2 }]).pass, false);
  assert.equal(crackStageAudit([{ level: 0, integrity: 1 }, { level: 2, integrity: 0.2 }], { impactDeclared: true }).pass, true);
});
test('碎片守恒且不穿回体内', () => {
  assert.equal(shardAudit({ shellArea: 10, shards: [{ area: 4, normalVel: 1 }, { area: 5, normalVel: 2 }] }).pass, true);
  assert.equal(shardAudit({ shellArea: 10, shards: [{ area: 11, normalVel: 1 }] }).pass, false);
  assert.equal(shardAudit({ shellArea: 10, shards: [{ area: 1, normalVel: -1 }] }).pass, false);
});
test('揭示与破壳同步', () => {
  assert.equal(revealSyncAudit({ integrity: 0.3, reveal: 0.7 }).pass, true);
  assert.equal(revealSyncAudit({ integrity: 0.95, reveal: 1 }).pass, false);
  assert.equal(revealSyncAudit({ integrity: 0, reveal: 0.1 }).pass, false);
});
test('残霜半衰解析值与预算', () => {
  const v = residualAudit({ initial: 8, halfLife: 2, t: 4, budget: 3, declared: 2 });
  assert.equal(v.pass, true); assert.equal(v.expected, 2);
  assert.equal(residualAudit({ initial: 8, halfLife: 2, t: 0, budget: 3 }).pass, false);
});
test('四态三通道区分与重置清账', () => {
  const states = [
    { id: 'frozen', coverage: 1, crackLevel: 0, shards: 0 },
    { id: 'cracking', coverage: 0.9, crackLevel: 1, shards: 2 },
    { id: 'shattered', coverage: 0.2, crackLevel: 2, shards: 40 },
    { id: 'recovered', coverage: 0, crackLevel: 0, shards: 0 }];
  // frozen/recovered 仅 coverage 不同 -> 须靠残霜等额外通道, 此处应FAIL证明门有效
  assert.equal(stateAudit(states).pass, false);
  assert.equal(stateAudit(states.slice(0, 3), { reset: { shards: 0, residual: 0, coverage: 0 } }).pass, true);
  assert.equal(stateAudit(states.slice(0, 3), { reset: { shards: 3, residual: 0, coverage: 0 } }).pass, false);
});
