import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as w from '../adapters/threejs/detail/working-history.js';

test('叙事公式四件齐', () => {
  assert.equal(w.narrativeFormulaAudit({ shots: 6, hookFinished: true, changeAndConsequence: true, approximationDeclared: true }).pass, true);
  assert.equal(w.narrativeFormulaAudit({ shots: 6, hookFinished: true }).pass, false);
});
test('路径安全拒绝穿越与exports', () => {
  assert.equal(w.safePathAudit('media/a.jpg').pass, true);
  assert.equal(w.safePathAudit('../a.jpg').pass, false);
  assert.equal(w.safePathAudit('/etc/passwd').pass, false);
  assert.equal(w.safePathAudit('exports/film.mp4').pass, false);
});
test('轨道采样线性余弦保持循环', () => {
  const tr = { keys: [[0, 0], [2, 10]] };
  assert.deepEqual(w.sampleTrack(tr, 1), [5]);
  assert.deepEqual(w.sampleTrack({ ...tr, ease: 'hold' }, 1), [0]);
  assert.ok(Math.abs(w.sampleTrack({ ...tr, ease: 'cosine' }, 1)[0] - 5) < 1e-9);
  assert.deepEqual(w.sampleTrack({ ...tr, loop: true }, 3), [5]);
  assert.throws(() => w.sampleTrack({ keys: [[0, 0]] }, 0));
  assert.throws(() => w.sampleTrack({ keys: [[1, 0], [1, 2]] }, 0));
});
test('平滑阶跃与脉冲', () => {
  assert.equal(w.smoothStep(0, 0, 1), 0); assert.equal(w.smoothStep(1, 0, 1), 1);
  assert.equal(w.pulse(2, 0, 1, 3, 4), 1); assert.equal(w.pulse(5, 0, 1, 3, 4), 0);
});
test('假剖切四法', () => {
  assert.equal(w.cutawayAudit({ method: 'slide-front', recoverable: true }).pass, true);
  assert.equal(w.cutawayAudit({ method: 'filler-shrink', recoverable: true }).pass, false);
  assert.equal(w.cutawayAudit({ method: 'csg', recoverable: true }).pass, false);
});
test('取模粒子相位', () => {
  assert.ok(w.phaseParticle(3, 0.5, { range: 2 }) >= 0 && w.phaseParticle(3, 0.5, { range: 2 }) < 2);
  assert.equal(w.phaseParticle(0, 2, { range: 2, speed: 1 }), 0);
});
test('变换表计数恒定', () => {
  assert.equal(w.transformTableAudit({ counts: [100, 100], hiddenOutOfFrustum: true }).pass, true);
  assert.equal(w.transformTableAudit({ counts: [100, 101], hiddenOutOfFrustum: true }).pass, false);
  assert.equal(w.transformTableAudit({ counts: [5000], hiddenOutOfFrustum: true }).pass, false);
});
test('时间网格四处一致', () => {
  assert.deepEqual(w.timeGridAudit([{ shots: 6, shotSeconds: 4.5 }, { shots: 6, shotSeconds: 4.5 }]), { pass: true, total: 27 });
  assert.equal(w.timeGridAudit([{ shots: 6, shotSeconds: 4.5 }, { shots: 6, shotSeconds: 5 }]).pass, false);
});
test('上传验证状态机', () => {
  const ok = { localHash: 'a', manifestHash: 'a', url: 'https://x.fal.media/f.mp4', verified: true, verifiedWrittenBeforeCheck: true };
  assert.equal(w.verifiedUploadAudit(ok).pass, true);
  assert.equal(w.verifiedUploadAudit({ ...ok, verifiedWrittenBeforeCheck: false }).pass, false);
  assert.equal(w.verifiedUploadAudit({ ...ok, url: 'https://evil.example/f.mp4' }).pass, false);
});
