import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  multiScalePlan, multiScaleAudit, topologyAudit, junctionAudit,
  materialDistanceResponse, materialDistanceAudit,
  envCouplingWeights, envCouplingAudit,
  thinFilmPhase, complexMaterialAudit,
  lightingHierarchyPlan, lightingHierarchyAudit,
  naturalDistribution, distributionAudit,
} from '../adapters/threejs/detail/generation-quality.js';

// 01 多尺度形体
test('01 plan: three layers, ratio and budget shares conserve', () => {
  const plan = multiScalePlan({ span: 2, budget: 1000 });
  assert.equal(plan.layers.length, 3);
  assert.ok(Math.abs(plan.layers.reduce((a, l) => a + l.budgetShare, 0) - 1) < 1e-9);
  assert.equal(multiScaleAudit(plan).pass, true);
});
test('01 negative: detail amplitude breaking silhouette is caught', () => {
  const plan = multiScalePlan({ span: 1 });
  plan.layers[2].amplitude = 0.05; // 微观振幅吞剪影
  assert.equal(multiScaleAudit(plan).pass, false);
  const flat = multiScalePlan({ span: 1 });
  flat.layers[1].featureSize = flat.layers[0].featureSize / 1.2; // 层间尺度太近
  assert.equal(multiScaleAudit(flat).pass, false);
  assert.throws(() => multiScalePlan({ span: -1 }));
  assert.equal(multiScaleAudit({ span: 1, layers: [] }).pass, false);
});

// 02 结构拓扑
const goodGraph = {
  nodes: [
    { id: 'ground', grounded: true }, { id: 'trunk' }, { id: 'branchA' }, { id: 'leaf' },
  ],
  edges: [
    { from: 'ground', to: 'trunk', type: 'support' },
    { from: 'trunk', to: 'branchA', type: 'support' },
    { from: 'branchA', to: 'leaf', type: 'branch', angleDeg: 45, continuityGap: 0 },
    { from: 'trunk', to: 'leaf', type: 'support' },
  ],
};
test('02 supported connected graph passes', () => {
  assert.equal(topologyAudit(goodGraph).pass, true);
});
test('02 negative: floating, disconnected, nest cycle, bad branch angle caught', () => {
  const floating = structuredClone(goodGraph);
  floating.edges = floating.edges.filter(e => !(e.type === 'support' && e.to === 'leaf'));
  floating.edges.push({ from: 'branchA', to: 'leaf', type: 'connect' });
  // leaf 只连接不支撑 -> 悬空
  floating.edges = floating.edges.filter(e => !(e.type === 'branch'));
  assert.equal(topologyAudit(floating).pass, false);
  const disc = structuredClone(goodGraph);
  disc.nodes.push({ id: 'orphan', grounded: true });
  assert.equal(topologyAudit(disc).pass, false);
  const cycle = {
    nodes: [{ id: 'a', grounded: true }, { id: 'b' }],
    edges: [
      { from: 'a', to: 'b', type: 'support' },
      { from: 'a', to: 'b', type: 'nest' },
      { from: 'b', to: 'a', type: 'nest' },
    ],
  };
  assert.equal(topologyAudit(cycle).pass, false);
  const badAngle = structuredClone(goodGraph);
  badAngle.edges[2].angleDeg = 175;
  assert.equal(topologyAudit(badAngle).pass, false);
  assert.equal(topologyAudit({ nodes: [{ id: 'x' }], edges: [{ from: 'x', to: 'ghost', type: 'support' }] }).pass, false);
});

// 03 几何交界
test('03 shallow embed with bevel passes; suspended with support passes', () => {
  const r = junctionAudit([
    { id: 'panel', penetrationDepth: 0.001, gap: 0, wallThickness: 0.01, bevelRadius: 0.002, seamMismatch: 0.0002 },
    { id: 'lamp', penetrationDepth: 0, gap: 0.5, wallThickness: 0.01, bevelRadius: 0.001, suspended: true, supportedBy: 'cable' },
  ]);
  assert.equal(r.pass, true, r.issues.join(';'));
});
test('03 negative: through-wall, floating, zero wall, knife edge caught', () => {
  const base = { id: 'j', penetrationDepth: 0, gap: 0, wallThickness: 0.01, bevelRadius: 0.002 };
  assert.equal(junctionAudit([{ ...base, penetrationDepth: 0.009 }]).pass, false);
  assert.equal(junctionAudit([{ ...base, gap: 0.05 }]).pass, false);
  assert.equal(junctionAudit([{ ...base, wallThickness: 0 }]).pass, false);
  assert.equal(junctionAudit([{ ...base, bevelRadius: 0 }]).pass, false);
  assert.equal(junctionAudit([{ ...base, bevelRadius: 0.009 }]).pass, false); // 肥皂倒角
  assert.equal(junctionAudit([]).pass, false);
  assert.equal(junctionAudit([{ ...base, gap: NaN }]).pass, false);
});

// 04 材质距离响应
test('04 near keeps detail, far converges: normal fades, roughness widens', () => {
  const mk = distance => ({ distance, ...materialDistanceResponse({ roughness: 0.3, normalStrength: 1, microFeatureSize: 0.002, distance }) });
  const samples = [mk(0.5), mk(5), mk(50)];
  assert.ok(samples[0].fade > 0.9);
  assert.ok(samples[2].fade < 0.15);
  assert.ok(samples[2].effectiveRoughness > samples[0].effectiveRoughness);
  assert.equal(materialDistanceAudit(samples).pass, true);
});
test('04 negative: bypass constant response fails far-fade audit', () => {
  const constant = [0.5, 5, 50].map(distance => ({
    distance, fade: 1, effectiveNormalStrength: 1, effectiveRoughness: 0.3,
  }));
  assert.equal(materialDistanceAudit(constant).pass, false);
  assert.throws(() => materialDistanceResponse({ roughness: 2, microFeatureSize: 0.01, distance: 1 }));
  assert.throws(() => materialDistanceResponse({ roughness: 0.3, microFeatureSize: 0, distance: 1 }));
});

// 05 材质环境耦合
test('05 up-facing gets dust, concave low gets wet, convex exposed gets wear', () => {
  const top = envCouplingWeights({ normal: [0, 1, 0], height01: 0.9, wetness: 0 });
  assert.ok(top.dust > top.wet);
  const hollow = envCouplingWeights({ normal: [0, 1, 0], height01: 0, curvature: -1, wetness: 1 });
  assert.ok(hollow.wet > hollow.dust);
  const edge = envCouplingWeights({ normal: [1, 0, 0], curvature: 1, occlusion: 0, exposure: 1, wetness: 0 });
  assert.ok(edge.wear > 0.3);
  assert.equal(envCouplingAudit([top, hollow, edge]).pass, true);
});
test('05 negative: non-conserved and wet+dust coexistence caught', () => {
  assert.equal(envCouplingAudit([{ wet: 0.5, dust: 0.5, wear: 0, oxidation: 0, occlusion: 0, base: 0.5 }]).pass, false);
  assert.equal(envCouplingAudit([{ wet: 0.4, dust: 0.4, wear: 0, oxidation: 0, occlusion: 0, base: 0.2 }]).pass, false);
  assert.throws(() => envCouplingWeights({ normal: [0, 0, 0] }));
  assert.throws(() => envCouplingWeights({ height01: 2 }));
});

// 06 复杂材质
test('06 legal transmission/film/sss/anisotropy passes, film phase analytic', () => {
  const film = thinFilmPhase({ thicknessNm: 300, filmIor: 1.4, wavelengthNm: 550 });
  assert.ok(Math.abs(film.opticalPathNm - 840) < 1e-9);
  const r = complexMaterialAudit({
    transmission: 0.8, reflectance: 0.04, diffuse: 0, ior: 1.5,
    thinFilm: { thicknessNm: 300 }, subsurface: { radius: 0.01, color: [1, 0.4, 0.3] },
    thickness: 0.05, anisotropy: 0.6, tangentProvided: true, roughness: 0.4,
  });
  assert.equal(r.pass, true, r.issues.join(';'));
});
test('06 negative: energy >1, sub-Fresnel, no tangent, sss overflow caught', () => {
  assert.equal(complexMaterialAudit({ transmission: 0.9, reflectance: 0.3 }).pass, false);
  assert.equal(complexMaterialAudit({ transmission: 0.9, reflectance: 0.001, ior: 1.5 }).pass, false);
  assert.equal(complexMaterialAudit({ anisotropy: 0.8, tangentProvided: false }).pass, false);
  assert.equal(complexMaterialAudit({ subsurface: { radius: 0.2 }, thickness: 0.05 }).pass, false);
  assert.equal(complexMaterialAudit({ thinFilm: { thicknessNm: 10 } }).pass, false);
  assert.equal(complexMaterialAudit({ ior: 0.5 }).pass, false);
});

// 07 光照层次
test('07 penumbra from similar triangles, volume steps from optical depth', () => {
  const plan = lightingHierarchyPlan({ lightRadius: 0.5, lightDistance: 10, contactDistance: 2, opticalDepth: 3 });
  assert.ok(Math.abs(plan.penumbraRadius - 0.1) < 1e-12);
  assert.equal(plan.requiredVolumeSteps, 15);
  const r = lightingHierarchyAudit({
    shares: { direct: 0.55, indirect: 0.25, reflection: 0.15, volume: 0.05 },
    contactShadow: { lightRadius: 0.5, lightDistance: 10, contactDistance: 2, radius: 0.1 },
    volume: { opticalDepth: 3, steps: 24 },
    probes: [{ position: [0, 0, 0], radius: 10 }],
    coveragePoints: [[1, 0, 0], [0, 2, 0]],
  });
  assert.equal(r.pass, true, r.issues.join(';'));
});
test('07 negative: oversized contact blob, too few steps, probe hole caught', () => {
  const base = { shares: { direct: 0.6, indirect: 0.2, reflection: 0.1, volume: 0.1 } };
  assert.equal(lightingHierarchyAudit({ ...base, contactShadow: { lightRadius: 0.5, lightDistance: 10, contactDistance: 2, radius: 1 } }).pass, false);
  assert.equal(lightingHierarchyAudit({ ...base, volume: { opticalDepth: 4, steps: 4 } }).pass, false);
  assert.equal(lightingHierarchyAudit({ ...base, probes: [{ position: [0, 0, 0], radius: 1 }], coveragePoints: [[9, 9, 0]] }).pass, false);
  assert.equal(lightingHierarchyAudit({ shares: { direct: 0.5, indirect: 0.8 } }).pass, false);
});

// 08 自然分布
test('08 deterministic seed, min distance held, clustering present, competition culls', () => {
  const opts = { seed: 'field-1', count: 150, width: 12, depth: 12, minDistance: 0.2, clusterStrength: 0.9, clusterRadius: 0.6, competitionThreshold: 0.1 };
  const a = naturalDistribution(opts);
  const b = naturalDistribution(opts);
  assert.deepEqual(a.points, b.points); // 同种子深相等
  const audit = distributionAudit(a.points, { width: 12, depth: 12, minDistance: 0.2, expectClustered: true });
  assert.equal(audit.pass, true, audit.issues.join(';') + ' clusterIndex=' + audit.clusterIndex);
  assert.ok(a.culled.length > 0, 'competition should cull some weak points');
  const other = naturalDistribution({ ...opts, seed: 'field-2' });
  assert.notDeepEqual(a.points, other.points);
});
test('08 transition band thins density across region', () => {
  const r = naturalDistribution({
    seed: 7, count: 200, width: 20, depth: 10, minDistance: 0.2, clusterStrength: 0,
    competitionThreshold: 0, transition: { center: 10, width: 4, densityRatio: 0.15 },
  });
  const left = r.points.filter(p => p.x < 8).length;
  const right = r.points.filter(p => p.x > 12).length;
  assert.ok(right < left * 0.6, `left=${left} right=${right}`);
});
test('08 negative: uniform bypass fails clustering audit, spacing violation caught', () => {
  const uniform = naturalDistribution({ seed: 3, count: 100, width: 12, depth: 12, minDistance: 0.5, clusterStrength: 0, competitionThreshold: 0 });
  assert.equal(distributionAudit(uniform.points, { width: 12, depth: 12, expectClustered: true }).pass, false);
  const crowded = [{ x: 1, z: 1 }, { x: 1.1, z: 1 }, { x: 5, z: 5 }];
  assert.equal(distributionAudit(crowded, { width: 10, depth: 10, minDistance: 0.5 }).pass, false);
  assert.throws(() => naturalDistribution({ count: 500, width: 2, depth: 2, minDistance: 1 }));
});
