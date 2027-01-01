import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  distanceMaterialResponse, distanceResponseAudit, applyDistanceResponse,
  envCoupledMaterial, envCouplingUniforms, envCoupledBatch, envDirectionalAudit,
  complexMaterialParams, DEVICE_TIERS,
  lightingHierarchyRuntime, lightingSeparationAudit,
  materialLightRuntimePlan, linearRgbToHex, diskLightSamples, meterLight,
} from '../adapters/threejs/detail/material-light-runtime.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// ---------- 04 距离联动 ----------
const distArgs = d => ({
  distance: d, microFeatureSize: 0.01, baseRoughness: 0.4, normalStrength: 1,
  textureSizePx: 1024, textureWorldSpan: 2, maxAnisotropy: 8,
});
test('04 near keeps detail, far converges: normal down, roughness up, mip up', () => {
  const samples = [0.5, 5, 50].map(d => distanceMaterialResponse(distArgs(d)));
  assert.ok(samples[0].fade > 0.99, 'near fade keeps micro detail');
  assert.ok(samples[2].fade < 0.15, 'far fade converges, no shimmer');
  assert.ok(samples[2].effectiveNormalStrength < samples[0].effectiveNormalStrength);
  assert.ok(samples[2].effectiveRoughness > samples[0].effectiveRoughness,
    'averaged normal variance becomes roughness, not plastic flat');
  assert.ok(samples[2].transferredVariance > 0);
  assert.ok(samples[2].specularAaRoughness >= 0.4, 'specular-aa cross-check same direction');
  assert.equal(samples[0].sampling.mipBasis, 'texture');
  assert.ok(samples[2].sampling.mipLevel > samples[0].sampling.mipLevel);
  assert.equal(distanceResponseAudit(samples, { maxAnisotropy: 8 }).pass, true);
});
test('04 sampling tier: anisotropy from grazing angle, capped by device', () => {
  const face = distanceMaterialResponse({ ...distArgs(5), cosView: 1 });
  const grazing = distanceMaterialResponse({ ...distArgs(5), cosView: 0.2 });
  const extreme = distanceMaterialResponse({ ...distArgs(5), cosView: 0.05, maxAnisotropy: 4 });
  assert.equal(face.sampling.anisotropy, 1);
  assert.equal(grazing.sampling.anisotropy, 4);
  assert.equal(extreme.sampling.anisotropy, 4, 'device cap wins over grazing demand');
  const rel = distanceMaterialResponse({ distance: 50, microFeatureSize: 0.01, baseRoughness: 0.4 });
  assert.equal(rel.sampling.mipBasis, 'relative-to-micro-feature');
});
test('04 bypass: constant response is caught by far-fade criterion', () => {
  const samples = [0.5, 5, 50].map(d => distanceMaterialResponse({ ...distArgs(d), enabled: false }));
  assert.ok(samples.every(s => s.fade === 1 && s.effectiveRoughness === 0.4));
  const audit = distanceResponseAudit(samples);
  assert.equal(audit.pass, false);
  assert.ok(audit.issues.some(i => i.includes('far fade')));
});
test('04 apply writes into injected material object; bad input throws', () => {
  const mat = { normalScale: { x: 9, y: 9, set(x, y) { this.x = x; this.y = y; } }, roughness: 9 };
  const r = distanceMaterialResponse(distArgs(50));
  const receipt = applyDistanceResponse(mat, r);
  assert.equal(mat.normalScale.x, r.effectiveNormalStrength);
  assert.equal(mat.roughness, r.effectiveRoughness);
  assert.equal(receipt.enabled, true);
  assert.throws(() => distanceMaterialResponse({ distance: 5, microFeatureSize: 0.01, baseRoughness: 2 }));
  assert.throws(() => distanceMaterialResponse({ microFeatureSize: 0.01, baseRoughness: 0.4 }));
  assert.throws(() => distanceMaterialResponse({ ...distArgs(5), cosView: 0 }));
});

// ---------- 05 环境耦合 ----------
const envBase = { albedo: [0.5, 0.4, 0.3], roughness: 0.7, metalness: 0.8 };
const upDryArgs = {
  base: envBase,
  point: { normal: [0, 1, 0], height01: 0.8, curvature: 0, occlusion: 0.1 },
  fields: { wetness: 0.05, dustSource: 1, exposure: 0.5 },
};
const lowWetArgs = {
  base: envBase,
  point: { normal: [0, 1, 0], height01: 0.05, curvature: -0.8, occlusion: 0.6 },
  fields: { wetness: 0.95, dustSource: 1, exposure: 0.5 },
};
test('05 weights conserve, coverage capped, wet/dust mutually exclusive', () => {
  for (const args of [upDryArgs, lowWetArgs]) {
    const m = envCoupledMaterial(args);
    const sum = Object.values(m.weights).reduce((a, b) => a + b, 0);
    assert.ok(near(sum, 1, 1e-9), 'six weights sum to 1');
    assert.ok(m.coverage <= 0.85 + 1e-9, 'total coverage capped, base share remains');
    assert.ok(m.weights.wet * m.weights.dust <= 0.08, 'wet and dry dust do not coexist');
    assert.equal(m.oxidationBlend, m.weights.oxidation);
    assert.ok(m.roughness >= 0 && m.roughness <= 1 && m.metalness >= 0 && m.metalness <= 1);
  }
  const up = envCoupledMaterial(upDryArgs), low = envCoupledMaterial(lowWetArgs);
  assert.ok(up.weights.dust > up.weights.wet, 'up-facing dry point collects dust');
  assert.ok(low.weights.wet > low.weights.dust, 'low concave wet point stays wet');
  assert.ok(low.roughness < up.roughness, 'wet film smoother than dust layer');
  assert.ok(up.metalness < envBase.metalness, 'oxidation eats metalness');
  assert.equal(envDirectionalAudit({ upDry: up, lowConcaveWet: low }).pass, true);
});
test('05 dust source gates dust without breaking conservation', () => {
  const noDust = envCoupledMaterial({ ...upDryArgs, fields: { ...upDryArgs.fields, dustSource: 0 } });
  assert.equal(noDust.weights.dust, 0);
  assert.ok(near(Object.values(noDust.weights).reduce((a, b) => a + b, 0), 1, 1e-9));
  assert.ok(noDust.weights.base > envCoupledMaterial(upDryArgs).weights.base);
});
test('05 consumption paths: uniforms object and baked vertex colors', () => {
  const m = envCoupledMaterial(lowWetArgs);
  const u = envCouplingUniforms(m);
  assert.deepEqual(u.uEnvWeights.value, [m.weights.wet, m.weights.dust, m.weights.wear, m.weights.oxidation]);
  assert.deepEqual(u.uEnvRoughnessMetalness.value, [m.roughness, m.metalness]);
  assert.equal(u.uEnvAlbedoMultiplier.value.length, 3);
  const batch = envCoupledBatch([
    { point: upDryArgs.point, fields: upDryArgs.fields },
    { point: lowWetArgs.point, fields: lowWetArgs.fields },
  ], { base: envBase });
  assert.equal(batch.vertexColors.length, 6);
  assert.equal(batch.roughnessMetalness.length, 4);
  assert.ok([...batch.vertexColors].every(v => v >= 0 && v <= 1));
  assert.equal(batch.modulations.length, 2);
});
test('05 bypass: coupling off makes both points identical and audit fails', () => {
  const up = envCoupledMaterial({ ...upDryArgs, enabled: false });
  const low = envCoupledMaterial({ ...lowWetArgs, enabled: false });
  assert.equal(up.weights.base, 1);
  assert.deepEqual(up.weights, low.weights);
  assert.equal(envDirectionalAudit({ upDry: up, lowConcaveWet: low }).pass, false);
  assert.throws(() => envCoupledMaterial({ ...upDryArgs, fields: { dustSource: 2 } }));
  assert.throws(() => envCoupledMaterial({ base: { albedo: [0, 0.4, 0.3], roughness: 0.7, metalness: 0 } }));
});

// ---------- 06 复杂材质 ----------
const complexArgs = {
  base: { color: [0.8, 0.5, 0.4], roughness: 0.35, metalness: 0 },
  transmission: { amount: 0.8, ior: 1.5, thickness: 0.02, attenuationColor: [0.9, 0.6, 0.5], attenuationDistance: 0.05 },
  thinFilm: { thicknessNm: 400, ior: 1.4, strength: 0.9 },
  subsurface: { radius: 0.005, color: [1, 0.6, 0.45], wrap: 0.5, thickness: 0.02 },
  anisotropy: { amount: 0.6, rotation: 0.3, tangentProvided: true },
};
test('06 high tier: four lobes native, energy conserved, params pure data', () => {
  const r = complexMaterialParams({ ...complexArgs, deviceTier: 'high' });
  assert.equal(r.degradations.length, 0);
  assert.equal(r.params.transmission, 0.8);
  assert.equal(r.params.iridescence, 0.9);
  assert.deepEqual(r.params.iridescenceThicknessRange, [280, 520]);
  assert.equal(r.params.anisotropy, 0.6);
  assert.equal(r.params.anisotropyRotation, 0.3);
  assert.equal(r.extensions.subsurface.radius, 0.005);
  assert.ok(near(r.energy.f0, 0.04, 1e-12), 'Fresnel F0 for ior 1.5');
  assert.ok(r.energy.total <= 1 + 1e-9, 'transmission+reflectance+diffuse within 1');
  assert.ok(near(r.film.order, 2 * 1.4 * 400 / 550, 1e-9), 'thin film optical order');
  assert.deepEqual(JSON.parse(JSON.stringify(r.params)), r.params, 'params feed MeshPhysicalMaterial as-is');
  assert.equal(r.params.color, linearRgbToHex([0.8, 0.5, 0.4]));
});
test('06 degradation ladder: each tier drops the right lobes and records it', () => {
  const medium = complexMaterialParams({ ...complexArgs, deviceTier: 'medium' });
  assert.deepEqual(medium.degradations.map(d => d.lobe), ['thinFilm']);
  assert.equal(medium.params.iridescence, 0);
  assert.equal(medium.params.transmission, 0.8, 'transmission survives medium');
  const low = complexMaterialParams({ ...complexArgs, deviceTier: 'low' });
  assert.deepEqual(low.degradations.map(d => d.lobe), ['transmission', 'thinFilm', 'anisotropy']);
  assert.equal(low.params.transmission, 0);
  assert.equal(low.params.transparent, true);
  assert.ok(near(low.params.opacity, 1 - 0.85 * 0.8, 1e-9), 'transmission becomes alpha');
  assert.equal(low.params.anisotropy, 0);
  assert.ok(low.params.roughness > 0.3 && low.params.roughness < 0.45,
    'isotropic fallback keeps highlight area via RMS roughness');
  assert.ok(low.extensions.subsurface, 'SSS survives low tier');
  const minimal = complexMaterialParams({ ...complexArgs, deviceTier: 'minimal' });
  assert.deepEqual(minimal.degradations.map(d => d.lobe),
    ['transmission', 'thinFilm', 'anisotropy', 'subsurface']);
  assert.equal(minimal.extensions.subsurface, undefined);
  assert.equal(minimal.extensions.wrapDiffuse.wrap, 0.5, 'SSS becomes wrap diffuse');
  assert.ok(minimal.params.sheen > 0, 'sheen keeps backlit color readable');
  for (const tier of DEVICE_TIERS) {
    const r = complexMaterialParams({ ...complexArgs, deviceTier: tier });
    assert.ok(r.energy.degradedTotal <= 1 + 1e-9, tier + ' degraded energy still conserved');
  }
  const overridden = complexMaterialParams({
    ...complexArgs, deviceTier: 'minimal', capabilities: { thinFilm: true },
  });
  assert.equal(overridden.params.iridescence, 0.9, 'capability override beats tier');
});
test('06 illegal params fail closed, never clamped into legality', () => {
  assert.throws(() => complexMaterialParams({
    ...complexArgs, anisotropy: { amount: 0.6, tangentProvided: false },
  }), /tangent/);
  assert.throws(() => complexMaterialParams({ ...complexArgs, thinFilm: { thicknessNm: 10 } }), /thin film/);
  assert.throws(() => complexMaterialParams({
    ...complexArgs, subsurface: { radius: 0.05, thickness: 0.02 },
  }), /subsurface radius exceeds/);
  assert.throws(() => complexMaterialParams({
    ...complexArgs, transmission: { amount: 0.99, ior: 1.5, thickness: 0.02 },
  }), /energy/);
  assert.throws(() => complexMaterialParams({ ...complexArgs, deviceTier: 'ultra' }));
  assert.throws(() => complexMaterialParams({
    base: { color: [1, 1, 1], roughness: 2, metalness: 0 },
  }));
  assert.throws(() => complexMaterialParams({ ...complexArgs, capabilities: { raytracing: true } }));
});

// ---------- 07 光照层次 ----------
const lightArgs = {
  subjectLuminance: 0.4, backgroundLuminance: 0.35, targetSeparation: 0.25,
  darkFractionBefore: 0.3, darkBand: [0.1, 0.55],
  contact: { lightRadius: 0.1, lightDistance: 5, contactDistance: 0.5, radiusFactor: 1.5 },
  probes: [
    { position: [0, 0, 0], radius: 10 },
    { position: [8, 0, 0], radius: 10 },
  ],
  probePoint: [1, 0, 0],
  volume: { targetTransmittance: 0.6, pathLength: 10 },
};
test('07 separation dose solved backwards and lands on target', () => {
  const r = lightingHierarchyRuntime(lightArgs);
  assert.ok(near(r.currentSeparation, 0.05, 1e-9));
  assert.ok(near(r.appliedSeparation, 0.25, 1e-9), 'fill + background dim reach target delta');
  assert.ok(r.appliedDoses.fillGain > 0 && r.appliedDoses.backgroundDimFraction > 0);
  assert.equal(r.achievable, true);
  assert.equal(r.rollbackRequired, false);
  assert.equal(lightingSeparationAudit(r).pass, true);
  assert.ok(near(r.penumbraRadius, 0.01, 1e-12), 'similar-triangle penumbra');
  assert.ok(near(r.contactShadowRadius, 0.015, 1e-12));
  assert.ok(near(r.probeWeights.reduce((a, b) => a + b, 0), 1, 1e-9), 'probe weights normalized');
  assert.ok(r.probeWeights[0] > r.probeWeights[1], 'nearer probe weighs more');
  assert.ok(near(r.volume.transmittance, 0.6, 1e-9), 'density solved from transmittance');
  assert.ok(r.volume.steps >= 8);
  assert.equal(r.hierarchyAudit.pass, true);
});
test('07 dose bounds: unreachable target reported, not faked', () => {
  const r = lightingHierarchyRuntime({
    subjectLuminance: 0.4, backgroundLuminance: 0.35, targetSeparation: 2,
    maxFillGain: 0.1, maxBackgroundDimFraction: 0.1,
  });
  assert.equal(r.achievable, false);
  assert.ok(r.residualDeficit > 0);
  assert.ok(r.appliedDoses.fillGain <= 0.1 && r.appliedDoses.backgroundDimFraction <= 0.1);
  assert.equal(lightingSeparationAudit(r).pass, false);
});
test('07 over-crushing background triggers rollback to dark band', () => {
  const args = {
    subjectLuminance: 0.4, backgroundLuminance: 0.8, targetSeparation: 0.5,
    splitFill: 0, maxFillGain: 3, maxBackgroundDimFraction: 0.9,
    darkFractionBefore: 0.45, backgroundAreaFraction: 0.9, darkBand: [0.1, 0.55],
  };
  const r = lightingHierarchyRuntime(args);
  assert.ok(r.darkFractionAfter > 0.55, 'raw dose crushes dark fraction past band');
  assert.equal(r.rollbackRequired, true);
  assert.ok(r.appliedDarkFraction <= 0.55 + 1e-9, 'applied dose rolled back into band');
  assert.ok(r.appliedDoses.backgroundDimFraction < r.doses.backgroundDimFraction);
  assert.ok(near(r.appliedSeparation, 0.5, 1e-9), 'fill compensates rolled-back dimming');
  assert.equal(lightingSeparationAudit(r).pass, true);
  assert.equal(lightingSeparationAudit(r, { useApplied: false }).pass, false,
    'un-rolled-back dose judged negative by dark-band criterion');
});
test('07 indirect share capped, volume density clamp reported, bad contact throws', () => {
  const r = lightingHierarchyRuntime({
    subjectLuminance: 0.5, backgroundLuminance: 0.2, targetSeparation: 0.3,
    directIntensity: 1, indirectBase: 5, reflectionIntensity: 0.3,
    volume: { density: 5, pathLength: 2, densityBounds: [0, 1] },
  });
  assert.equal(r.indirectCapped, true);
  assert.ok(r.shares.indirect <= 0.6 + 1e-9, 'ambient does not wash out hierarchy');
  assert.equal(r.volume.density, 1);
  assert.equal(r.volume.densityClamped, true);
  assert.throws(() => lightingHierarchyRuntime({
    ...lightArgs, contact: { lightRadius: 0.1, lightDistance: 5, contactDistance: 0.5, radiusFactor: 10 },
  }), /radiusFactor/);
});
test('07 bypass: linkage off leaves separation short and audit fails', () => {
  const r = lightingHierarchyRuntime({ ...lightArgs, enabled: false });
  assert.equal(r.appliedDoses.fillGain, 0);
  assert.equal(r.appliedDoses.backgroundDimFraction, 0);
  assert.ok(r.appliedSeparation < r.targetSeparation);
  assert.equal(lightingSeparationAudit(r).pass, false);
});

// ---------- 四项联动 ----------
test('combined plan runs all four sections in one call path', () => {
  const plan = materialLightRuntimePlan({
    distance: distArgs(5), environment: upDryArgs,
    complex: { ...complexArgs, deviceTier: 'low' }, lighting: lightArgs,
  });
  assert.ok(plan.distanceResponse.effectiveRoughness >= 0.4);
  assert.ok(plan.envModulation.weights.dust > 0);
  assert.equal(plan.complexMaterial.degradations.length, 3);
  assert.equal(lightingSeparationAudit(plan.lighting).pass, true);
  const empty = materialLightRuntimePlan({});
  assert.deepEqual(empty, {
    distanceResponse: null, envModulation: null, complexMaterial: null, lighting: null,
  });
});

test('disk light covers distinct directions and conserves total intensity, even at the pole', () => {
  const samples = diskLightSamples([0, 3, 0], 4);
  assert.equal(new Set(samples.map(x => x.position.join())).size, 4);
  assert.equal(samples.reduce((sum,x) => sum+x.intensity, 0), 4);
  assert.deepEqual(diskLightSamples([1, 2, 3], 4, 0), [{position: [1,2,3], intensity: 4}]);
  assert.throws(() => diskLightSamples([0,0,0], 1));
});

test('HDR metering respects highlights, limits fill and leaves a separated subject alone', () => {
  const backlit = meterLight({subject: [0.01], surround: [0.2]});
  assert.equal(backlit.stops, 0.6);
  assert.equal(backlit.fillGain, 0.25);
  assert.ok(near(backlit.backgroundDimFraction, 1 / 6)); // dark-band rollback
  const bright = meterLight({subject: [4], surround: [0.001]});
  assert.equal(bright.stops, -0.6);
  assert.equal(bright.fillGain, 0);
  assert.equal(bright.backgroundDimFraction, 0);
  assert.throws(() => meterLight({subject: [NaN], surround: [0.2]}));
});
