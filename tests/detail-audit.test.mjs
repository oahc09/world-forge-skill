import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detailAudit, contactDarkening, detailDelta } from '../adapters/threejs/detail/detail-audit.js';

const img = (w, h, fn) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = fn(x, y), i = (y * w + x) * 4;
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
  }
  return { width: w, height: h, data };
};

test('flat image is FLAT with zero edge/microtexture (negative control)', () => {
  const a = detailAudit(img(64, 64, () => [120, 130, 140]));
  assert.equal(a.verdict, 'FLAT');
  assert.equal(a.edgeShare, 0); assert.equal(a.microTexture, 0); assert.equal(a.flatBlockShare, 1);
});

test('checkerboard has high edge+microtexture, not flat', () => {
  const a = detailAudit(img(64, 64, (x, y) => ((x >> 2) + (y >> 2)) % 2 ? [30, 30, 30] : [220, 220, 220]));
  assert.ok(a.edgeShare > 0.1, `edgeShare ${a.edgeShare}`);
  assert.ok(a.microTexture > 0.1); assert.ok(a.flatBlockShare < 0.2);
});

test('smooth gradient beats hard split on transitionRatio', () => {
  const grad = detailAudit(img(128, 64, x => { const v = Math.round(x / 127 * 255); return [v, v, v]; }));
  const hard = detailAudit(img(128, 64, x => x < 64 ? [20, 20, 20] : [235, 235, 235]));
  assert.ok(grad.smoothShare > 0.5); assert.ok(hard.hardShare > 0);
  assert.ok(grad.transitionRatio > hard.transitionRatio);
});

test('contact shadow band darker than sides; no shadow floats', () => {
  const bbox = { x0: 0.4, y0: 0.3, x1: 0.6, y1: 0.7 };
  const withShadow = img(100, 100, (x, y) => (y >= 70 && y < 76 && x >= 38 && x < 62) ? [60, 60, 60] : [200, 200, 200]);
  const noShadow = img(100, 100, () => [200, 200, 200]);
  assert.equal(contactDarkening(withShadow, bbox).verdict, 'CONTACT_SHADOW');
  assert.equal(contactDarkening(noShadow, bbox).verdict, 'FLOATING_RISK');
  assert.equal(contactDarkening(noShadow, { x0: 0, y0: 0, x1: 1, y1: 0.99 }).verdict, 'UNVERIFIED');
});

test('detailDelta signs follow added texture; invalid input throws', () => {
  const flat = img(64, 64, () => [150, 150, 150]);
  const tex = img(64, 64, (x, y) => { const v = 150 + ((x * 37 + y * 91) % 61) - 30; return [v, v, v]; });
  const d = detailDelta(flat, tex);
  assert.ok(d.diff.microTexture > 0); assert.ok(d.diff.flatBlockShare < 0);
  assert.throws(() => detailAudit({ width: 4, height: 4, data: [] }));
  assert.throws(() => detailAudit(img(16, 16, () => [0, 0, 0]), { edgeThreshold: 0.5, hardThreshold: 0.3 }));
  assert.throws(() => contactDarkening(flat, { x0: 0.6, y0: 0, x1: 0.4, y1: 1 }));
});
