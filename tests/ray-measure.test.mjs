import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linearHdrCompare, flickerSwimIndex, cameraPathPose, capturePlanAudit,
  mirrorReplacementWeight, lightPickPdf, topKLightLedger, capabilityAudit }
  from '../adapters/threejs/detail/ray-measure.js';

test('identical linear HDR: zero error, ratio 1', () => {
  const r = linearHdrCompare([0.1, 0.5, 2, 4, 0, 0.25], [0.1, 0.5, 2, 4, 0, 0.25]);
  assert.equal(r.relMSE, 0); assert.ok(Math.abs(r.meanRatio - 1) < 0.02);
});
test('highlight error visible in linear domain, bias sign kept', () => {
  const dark = linearHdrCompare([8, 8, 8], [4, 4, 4]);
  assert.ok(dark.bias < 0 && dark.relMSE > 0.2);
  const bright = linearHdrCompare([8, 8, 8], [16, 16, 16]);
  assert.ok(bright.bias > 0);
  assert.throws(() => linearHdrCompare([-1, 0, 0], [0, 0, 0]));
  assert.throws(() => linearHdrCompare([1, 2], [1, 2]));
});
test('flicker: static frames 0, alternating frames high', () => {
  assert.equal(flickerSwimIndex([[1, 1], [1, 1], [1, 1]]).index, 0);
  assert.ok(flickerSwimIndex([[1, 1], [2, 2], [1, 1]]).index > 0.5);
  assert.throws(() => flickerSwimIndex([[1]]));
});
test('camera path lands exactly go and return', () => {
  const a = [0, 0], b = [10, 4];
  assert.deepEqual(cameraPathPose(a, b, 0, 40), a);
  assert.deepEqual(cameraPathPose(a, b, 40, 40), b);
  assert.deepEqual(cameraPathPose(a, b, 80, 40), a);
  assert.deepEqual(cameraPathPose(a, b, 20, 40), cameraPathPose(a, b, 60, 40));
});
test('capture audit flags unsettled and single-frame', () => {
  assert.equal(capturePlanAudit({ frames: 512, settleFrames: 30, outputLast: 16, outputEvery: 16 }).ok, true);
  assert.equal(capturePlanAudit({ frames: 10, settleFrames: 0, outputLast: 1 }).ok, false);
  assert.equal(capturePlanAudit({ frames: 64, settleFrames: 0, outputLast: 4, outputEvery: 4, temporal: false }).ok, true);
});
test('mirror replacement: smooth metal 1, rough/dielectric 0, monotone', () => {
  assert.equal(mirrorReplacementWeight({ roughness: 0.02, metalness: 1 }), 1);
  assert.equal(mirrorReplacementWeight({ roughness: 0.5, metalness: 1 }), 0);
  assert.equal(mirrorReplacementWeight({ roughness: 0.02, metalness: 0 }), 0);
  const m = [0.05, 0.1, 0.15, 0.2].map(r => mirrorReplacementWeight({ roughness: r, metalness: 1 }));
  assert.ok(m.every((v, i) => i === 0 || v < m[i - 1]));
});
test('light pdf sums 1, nearer/brighter wins, topk ledger honest', () => {
  const lights = [{ power: 100, position: [0, 0, 0] }, { power: 100, position: [10, 0, 0] }, { power: 1, position: [0, 1, 0] }];
  const pdf = lightPickPdf(lights, [0, 0, 1]);
  assert.ok(Math.abs(pdf.reduce((s, x) => s + x.pdf, 0) - 1) < 1e-12);
  assert.ok(pdf[0].pdf > pdf[1].pdf);
  const led = topKLightLedger(lights, [0, 0, 1], 1);
  assert.ok(led.omittedFraction > 0 && led.omittedFraction < 1);
  assert.equal(topKLightLedger(lights, [0, 0, 1], 3).omittedFraction, 0);
  assert.throws(() => lightPickPdf([{ power: 0, position: [0, 0, 0] }], [0, 0, 0]));
});
test('capability audit: undeclared degradation fails', () => {
  const req = ['hwRayTracing', 'coopMatrix', 'ser'];
  assert.equal(capabilityAudit(req, { hwRayTracing: 1, coopMatrix: 1, ser: 1 }).ok, true);
  assert.equal(capabilityAudit(req, { hwRayTracing: 1 }).ok, false);
  assert.equal(capabilityAudit(req, { hwRayTracing: 1 }, { coopMatrix: 'denoiser off, noisy declared', ser: 'slower path' }).ok, true);
});
