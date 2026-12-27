import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  blendRadiusAudit, smin, extractionPlan, superellipsePoint,
  loftTopologyAudit, bioAnchorAudit, surfaceSnapAudit,
  thicknessAbsorption, shellLayerPlan, volumeStepPlan, selfFormRoute,
} from '../adapters/threejs/detail/self-form.js';

test('blend radius per part: radius below min feature, saddle alarm', () => {
  assert.equal(blendRadiusAudit([{ name: 'ear', radius: 0.02, minFeature: 0.05, saddleRatio: 0.317 }]).pass, true);
  assert.equal(blendRadiusAudit([{ name: 'ear', radius: 0.08, minFeature: 0.05 }]).pass, false);
  assert.equal(blendRadiusAudit([{ name: 'body', radius: 0.1, minFeature: 0.3, saddleRatio: 0.45 }]).pass, false);
});

test('smin blends below hard min at junction, equals min far away', () => {
  assert.ok(smin(0, 0, 0.1) < 0);
  assert.equal(smin(0, 1, 0.1), 0);
  assert.equal(smin(0.2, 0.5, 0), 0.2);
});

test('extraction plan per-axis grid and cap warning', () => {
  const ok = extractionPlan({ bbox: [1, 0.6, 0.4], minFeature: 0.02 });
  assert.equal(ok.capped, false); assert.deepEqual(ok.cells, [100, 60, 40]);
  const cap = extractionPlan({ bbox: [4, 4, 4], minFeature: 0.01 });
  assert.equal(cap.capped, true);
});

test('superellipse exponent morphs circle to rounded rect', () => {
  const [x2, y2] = superellipsePoint(Math.PI / 4, 1, 1, 2);
  assert.ok(Math.abs(Math.hypot(x2, y2) - 1) < 1e-9);
  const [x4] = superellipsePoint(Math.PI / 4, 1, 1, 4);
  assert.ok(x4 > x2);
});

test('loft topology audit zero-defect gate', () => {
  assert.equal(loftTopologyAudit({ sharpEdges: 305 }).pass, true);
  assert.equal(loftTopologyAudit({ boundary: 3 }).pass, false);
  assert.equal(loftTopologyAudit({ selfIntersect: 505 }).pass, false);
});

test('bio anchor completeness and hind leg rule', () => {
  const full = Object.fromEntries(['withers','croup','chest','bellyLine','shoulderPivot','hipPivot','head','neck'].map(k => [k, [0,0,0]]));
  full.hindLeg = { kneeInside: true, ankleHeight: 0.3 };
  assert.equal(bioAnchorAudit(full).pass, true);
  assert.equal(bioAnchorAudit({ head: [0,0,0] }).pass, false);
  full.hindLeg.kneeInside = false;
  assert.equal(bioAnchorAudit(full).pass, false);
});

test('surface snap audit counts floating sunk cross-joint', () => {
  assert.equal(surfaceSnapAudit([{ gap: 0.001 }, { gap: -0.001 }]).pass, true);
  const bad = surfaceSnapAudit([{ gap: 0.05 }, { gap: -0.05 }, { gap: 0, crossesJoint: true }]);
  assert.equal(bad.pass, false);
  assert.deepEqual([bad.floating, bad.sunk, bad.crossJoint], [1, 1, 1]);
});

test('thickness absorption thin bright thick deep and colored', () => {
  const r = thicknessAbsorption({});
  assert.ok(r.thinThickRatio > 1.5);
  assert.ok(r.thickRedGreen > 1.5);
  const flat = thicknessAbsorption({ thin: 0.5, thick: 0.5 });
  assert.ok(Math.abs(flat.thinThickRatio - 1) < 1e-9);
});

test('shell layers and volume steps tiers', () => {
  assert.equal(shellLayerPlan({ screenHeightPx: 450 }).layers, 16);
  assert.equal(shellLayerPlan({ screenHeightPx: 100 }).layers, 8);
  assert.ok(volumeStepPlan({ steps: 64 }).approxError < volumeStepPlan({ steps: 24 }).approxError);
});

test('route selection by subject kind', () => {
  assert.equal(selfFormRoute('creature').route, 'bio-anchor');
  assert.equal(selfFormRoute('jelly').route, 'soft-thickness');
  assert.equal(selfFormRoute('weather').route, 'volume');
  assert.equal(selfFormRoute('unknown-thing').route, null);
});
