import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cc0SourceAudit, textureIntakeAudit, texelDensityAudit, tilingRepetitionAudit,
  triplanarWeights, triplanarBlend, blendDetailNormal, detailNormalLayerAudit,
  coupledRoughness, roughnessCouplingAudit, hdriShowcaseAudit,
  materialRoute, NEW10_PRESCRIPTIONS, prescriptionAudit,
} from '../adapters/threejs/detail/photo-material.js';

test('cc0 source: dated CC0 outside package passes, stale/in-package fails', () => {
  assert.equal(cc0SourceAudit({ source: 'Poly Haven', license: 'CC0', assetCount: 878, checkedDate: '2026-12-27' }).pass, true);
  assert.equal(cc0SourceAudit({ source: 'Poly Haven', license: 'CC0', assetCount: 878 }).pass, false);
  assert.equal(cc0SourceAudit({ source: 'X', license: 'CC-BY', assetCount: 10, checkedDate: '2026-12-27' }).pass, false);
  assert.equal(cc0SourceAudit({ source: 'Poly Haven', license: 'CC0', assetCount: 878, checkedDate: '2026-12-27', inPackage: true }).pass, false);
});

test('texture intake: scale, baked light, colorspace, normal convention', () => {
  assert.equal(textureIntakeAudit({ tileMeters: 2, featureMeters: 1 }).pass, true);
  assert.equal(textureIntakeAudit({ tileMeters: 20, featureMeters: 1 }).pass, false);
  assert.equal(textureIntakeAudit({ tileMeters: 2, featureMeters: 1, albedoBakedLight: true }).pass, false);
  assert.equal(textureIntakeAudit({ tileMeters: 2, featureMeters: 1, dataSpace: 'srgb' }).pass, false);
  assert.equal(textureIntakeAudit({ tileMeters: 2, featureMeters: 1, normalConvention: 'directx-y' }).pass, false);
  assert.equal(textureIntakeAudit({ tileMeters: 2, featureMeters: 1, normalConvention: 'directx-y', flipYApplied: true }).pass, true);
});

test('texel density sweet zone and mip budget', () => {
  const ok = texelDensityAudit({ texturePx: 2048, tileMeters: 2, screenPxPerMeter: 512 });
  assert.equal(ok.pass, true); assert.equal(ok.texelsPerScreenPx, 2); assert.equal(ok.mipLevel, 1);
  assert.equal(texelDensityAudit({ texturePx: 512, tileMeters: 4, screenPxPerMeter: 512 }).pass, false);
  assert.equal(texelDensityAudit({ texturePx: 8192, tileMeters: 1, screenPxPerMeter: 256 }).pass, false);
});

test('tiling repetition needs macro variation beyond repeat 2', () => {
  assert.equal(tilingRepetitionAudit({ repeat: 2 }).pass, true);
  assert.equal(tilingRepetitionAudit({ repeat: 4 }).pass, false);
  assert.equal(tilingRepetitionAudit({ repeat: 4, macroVariation: true }).pass, true);
  assert.equal(tilingRepetitionAudit({ repeat: 8, macroVariation: true }).pass, false);
  assert.equal(tilingRepetitionAudit({ repeat: 8, macroVariation: true, stochasticRotation: true }).pass, true);
});

test('triplanar weights sum to 1 and favour dominant axis', () => {
  const w = triplanarWeights([0, 1, 0]);
  assert.deepEqual(w, [0, 1, 0]);
  const w2 = triplanarWeights([0.577, 0.577, 0.577]);
  assert.ok(Math.abs(w2.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  assert.equal(triplanarBlend([10, 20, 30], [0, 1, 0]), 20);
});

test('detail normal layering: flat detail returns base, scale band checked', () => {
  assert.deepEqual(blendDetailNormal([0, 0, 1], [0, 0, 1], 0.8), [0, 0, 1]);
  const tilted = blendDetailNormal([0, 0, 1], [0.3, 0, 0.95], 1);
  assert.ok(tilted[0] > 0 && Math.abs(Math.hypot(...tilted) - 1) < 1e-9);
  assert.equal(detailNormalLayerAudit({ baseFeatureMeters: 1, detailFeatureMeters: 0.05 }).pass, true);
  assert.equal(detailNormalLayerAudit({ baseFeatureMeters: 1, detailFeatureMeters: 0.5 }).pass, false);
});

test('roughness coupling signs: cavity rougher, wear and wet smoother', () => {
  assert.ok(coupledRoughness({ base: 0.6, cavity: 1 }) > 0.6);
  assert.ok(coupledRoughness({ base: 0.6, wear: 1 }) < 0.6);
  assert.ok(coupledRoughness({ base: 0.6, wetness: 1 }) < coupledRoughness({ base: 0.6, wear: 1 }));
  assert.equal(roughnessCouplingAudit({ cavityRough: 0.85, flatRough: 0.6, wornRough: 0.35 }).pass, true);
  assert.equal(roughnessCouplingAudit({ cavityRough: 0.4, flatRough: 0.6, wornRough: 0.35 }).pass, false);
});

test('hdri showcase: healthy band plus angular size and conservation', () => {
  assert.equal(hdriShowcaseAudit({ dynamicRange: 20, highlightShare: 0.06, brightAngularDeg: 20 }).pass, true);
  assert.equal(hdriShowcaseAudit({ dynamicRange: 2, highlightShare: 0.06 }).pass, false);
  assert.equal(hdriShowcaseAudit({ dynamicRange: 200, highlightShare: 0.03, brightAngularDeg: 20 }).pass, false);
  assert.equal(hdriShowcaseAudit({ dynamicRange: 20, highlightShare: 0.06, brightAngularDeg: 3 }).pass, false);
  assert.equal(hdriShowcaseAudit({ dynamicRange: 20, highlightShare: 0.06, prefilterMeanDrift: 0.4 }).pass, false);
  assert.equal(hdriShowcaseAudit({ dynamicRange: 20, highlightShare: 0.06, evsCapDeclared: false }).pass, false);
});

test('material routes: jelly/plush/metal are lobe problems, rust/rock are photo', () => {
  assert.equal(materialRoute('rustedMetal').route, 'photo');
  assert.equal(materialRoute('jelly').route, 'procedural');
  assert.ok(materialRoute('jelly').lobes.includes('transmission'));
  assert.equal(materialRoute('plush').route, 'hybrid');
  assert.ok(materialRoute('plush').lobes.includes('sheen'));
  assert.ok(materialRoute('machinedMetal').lobes.includes('anisotropy'));
  assert.throws(() => materialRoute('nope'));
});

test('new10 prescriptions cover 10 cases with valid verdicts', () => {
  const a = prescriptionAudit();
  assert.equal(a.pass, true, a.issues.join(';'));
  assert.equal(NEW10_PRESCRIPTIONS.length, 10);
  assert.equal(a.photo + a.hybrid + a.procedural, 10);
  assert.equal(a.photo, 2); // 战车/石灰岩湾真图为主,其余瓣/形体墙
});
