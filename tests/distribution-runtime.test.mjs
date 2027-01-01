import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  multiSpeciesDistribution, multiSpeciesAudit, buildHabitat,
  simulateAttachmentChain, windForceAt, windVelocityAt,
  sweptSphereVsSphere, discreteSphereCollision, resolveSweptMotion,
  composeFields, FIELD_PARAMS,
  temporalContinuityAudit,
  cameraFollowTrajectory, cameraJumpAudit,
} from '../adapters/threejs/detail/distribution-runtime.js';

test('habitat: deterministic roots, terrain contact, weather and resource response', () => {
  const options = {seed: 'hills', count: 96, heightAt: (x,z) => 0.2*x + 0.1*z};
  const a = buildHabitat(options);
  assert.deepEqual(buildHabitat({...options, time: 240}), a);
  assert.equal(a.survivors + a.culled.length, options.count);
  assert.ok(a.plants.some(p => p.competition > 0));
  assert.equal(new Set(a.plants.map(p => p.spread)).size, a.survivors);
  const b = buildHabitat({...options, time: 120, rain: 1});
  const shade = buildHabitat({...options, lightAt: () => 0});
  for (const [i,p] of a.plants.entries()) {
    const q = b.plants[i];
    assert.deepEqual([p.id,p.x,p.y,p.z,p.phase], [q.id,q.x,q.y,q.z,q.phase]);
    assert.equal(p.y, options.heightAt(p.x,p.z));
    assert.ok(Math.abs(p.slope - Math.hypot(0.2,0.1)) < 1e-10);
    assert.ok(p.green > q.green && p.wetness < q.wetness && p.erosion < q.erosion);
    assert.ok(shade.plants[i].scale < p.scale);
  }
  assert.throws(() => buildHabitat({heightAt: () => NaN}), /heightAt/);
});

test('habitat: use supplied sites, concavity retains water, boundary blends', () => {
  const sites = [-1,0,1].map(z => ({id: 's'+z, x: 0, z, orientation: 0,
    scale: 1, pressure: 0, vigor: 1}));
  const opts = {bounds: [-1,1,-1,1], rain: 0.5, sites};
  const valley = buildHabitat({...opts, heightAt: x => x*x}).plants;
  const ridge = buildHabitat({...opts, heightAt: x => -x*x}).plants;
  assert.equal(valley[0].zone, 0);
  assert.ok(valley[1].zone > 0 && valley[1].zone < 1);
  assert.equal(valley[2].zone, 1);
  assert.ok(valley[1].deposition > 0 && ridge[1].erosion > 0);
  assert.ok(valley[1].growth > ridge[1].growth);
  sites[1].pressure = 3;
  assert.ok(buildHabitat({...opts, heightAt: x => x*x}).plants[1].growth < valley[1].growth);
});

// 08 多物种共存:聚集+排斥+竞争+梯度+过渡五机制同场
const REGION = { minX: 0, maxX: 20, minZ: 0, maxZ: 20 };
const SPECIES = [
  { id: 'pine', count: 160, clusterStrength: 0.6, clusterCount: 8, clusterRadius: 1.4,
    exclusionRadius: 0.16, competitionWeight: 1.2, competitionRadius: 1.3,
    densityGradient: { direction: [1, 0], strength: 2.0 }, scaleRange: [0.8, 1.6] },
  { id: 'shrub', count: 240, clusterStrength: 0.55, clusterCount: 10, clusterRadius: 1.1,
    exclusionRadius: 0.09, competitionWeight: 0.6, competitionRadius: 0.85,
    densityGradient: { direction: [0, 1], strength: -1.6 },
    transition: { axis: 'x', center: 10, width: 6, densityRatio: 0.2 },
    scaleRange: [0.4, 0.9] },
  { id: 'fern', count: 200, clusterStrength: 0.7, clusterCount: 12, clusterRadius: 0.8,
    exclusionRadius: 0.06, competitionWeight: 0.3, competitionRadius: 0.55,
    scaleRange: [0.2, 0.5] },
];
const generate = (mechanisms = {}, seed = 42) =>
  multiSpeciesDistribution({ seed, region: REGION, species: SPECIES, mechanisms });

test('08 multi-species: all mechanisms hold on survivors, ledger conserved', () => {
  const result = generate();
  const audit = multiSpeciesAudit(result, { expectClustered: true });
  assert.equal(audit.pass, true, audit.issues.join('; '));
  assert.equal(result.instances.length + result.culled.length, 600);
  assert.ok(result.culled.length > 0, 'competition must cull someone');
  assert.ok(result.culled.every(p => p.culledReason.includes('competition')));
  assert.equal(audit.exclusionViolations, 0);
  // 逐物种聚集成立;总体指数被种间交错拉低,只报告不判据
  assert.ok(audit.meanSpeciesClusterIndex > 1.05);
  for (const sp of SPECIES)
    assert.ok(audit.perSpecies[sp.id].clusterIndex > 1.05, sp.id + ' clustered');
  // 梯度方向: pine 沿 +x 增密,shrub 沿 +z 减密
  assert.ok(audit.perSpecies.pine.gradientDensityRatio > 1.5);
  assert.ok(audit.perSpecies.shrub.gradientDensityRatio < 0.67);
  // 过渡带后密度显著低于带前(声明 ratio 0.2)
  assert.ok(audit.perSpecies.shrub.transitionDensityRatio < 0.5);
  // 实例清单字段:位置/物种/尺度在声明范围内/朝向在 [0,2pi)
  for (const p of result.instances) {
    const sp = SPECIES.find(s => s.id === p.species);
    assert.ok(p.scale >= sp.scaleRange[0] && p.scale <= sp.scaleRange[1]);
    assert.ok(p.orientation >= 0 && p.orientation < Math.PI * 2);
  }
  // 三物种都存活共存,没有一物种被排斥/竞争清零
  for (const sp of SPECIES) assert.ok(audit.perSpecies[sp.id].survivors > 50);
});

test('08 deterministic: same seed deep-equal, different seed differs', () => {
  assert.deepEqual(generate({}, 42).instances, generate({}, 42).instances);
  assert.notDeepEqual(generate({}, 42).instances, generate({}, 43).instances);
});

test('08 bypass: competition off keeps everyone, exclusion off overlaps', () => {
  const on = generate();
  const noCompetition = generate({ competition: false });
  assert.equal(noCompetition.culled.length, 0);
  assert.equal(noCompetition.instances.length, 600);
  assert.ok(noCompetition.instances.length > on.instances.length);
  const noExclusion = generate({ exclusion: false });
  const auditOff = multiSpeciesAudit(noExclusion);
  assert.ok(auditOff.exclusionViolations > 0,
    'exclusion off must produce overlapping pairs');
  assert.ok(auditOff.minPairDistance < multiSpeciesAudit(on).minPairDistance);
});

test('08 bypass: clustering off drops cluster index to random', () => {
  // 单物种无梯度无过渡时聚集指数不受其他机制混杂,作干净对照
  const one = [{ id: 'grass', count: 300, clusterStrength: 0.85, clusterCount: 6,
    clusterRadius: 0.7, exclusionRadius: 0.05, competitionWeight: 0.2,
    competitionRadius: 0.4 }];
  const clustered = multiSpeciesAudit(
    multiSpeciesDistribution({ seed: 9, species: one }), { expectClustered: true });
  const uniform = multiSpeciesAudit(
    multiSpeciesDistribution({ seed: 9, species: one, mechanisms: { clustering: false } }),
    { expectClustered: true });
  assert.equal(clustered.pass, true, clustered.issues.join('; '));
  assert.equal(uniform.pass, false, 'uniform bypass must fail clustering audit');
  assert.ok(clustered.meanSpeciesClusterIndex > uniform.meanSpeciesClusterIndex + 0.15);
});

test('08 infeasible exclusion throws instead of silently reducing count', () => {
  assert.throws(() => multiSpeciesDistribution({
    seed: 1, region: { minX: 0, maxX: 2, minZ: 0, maxZ: 2 },
    species: [{ id: 'tree', count: 50, exclusionRadius: 0.9 }],
    maxAttemptsPerInstance: 200,
  }), /could not place/);
  // 硬边界过渡(width=0)、重复物种、零梯度方向全部 fail-closed
  assert.throws(() => multiSpeciesDistribution({ species: [
    { id: 'a', count: 1, transition: { axis: 'x', center: 1, width: 0, densityRatio: 0.5 } }] }));
  assert.throws(() => multiSpeciesDistribution({ species: [
    { id: 'a', count: 1 }, { id: 'a', count: 1 }] }));
  assert.throws(() => multiSpeciesDistribution({ species: [
    { id: 'a', count: 1, densityGradient: { direction: [0, 0], strength: 1 } }] }));
});

// 15 动态依附链
const LINKS = Array.from({ length: 5 },
  () => ({ mass: 1, length: 0.5, stiffness: 400, damping: 1.5 }));

test('15 flexible chain: anchor holds, energy bounded over long run', () => {
  const r = simulateAttachmentChain({ anchor: [0, 3, 0], links: LINKS,
    dt: 1 / 60, steps: 6000, initialOffset: [0.8, 0, 0] });
  assert.equal(r.bounded, true);
  assert.ok(r.maxEnergy <= r.initialEnergy * 1.02,
    'energy must not explode: ' + r.maxEnergy + ' vs ' + r.initialEnergy);
  assert.ok(r.finalEnergy < r.initialEnergy, 'damping dissipates');
  assert.ok(r.maxStretch > 0.01, 'flexible chain actually stretches');
  assert.ok(r.maxStretch < 0.5, 'stretch stays bounded, anchor not detached');
});

test('15 rigid bypass: lengths exact, no stretch, energy bounded', () => {
  const r = simulateAttachmentChain({ anchor: [0, 3, 0], links: LINKS,
    dt: 1 / 60, steps: 3000, flexible: false, initialOffset: [0.8, 0, 0] });
  assert.ok(r.maxStretch < 1e-4, 'rigid lengths exact: ' + r.maxStretch);
  assert.ok(r.maxAnchorError < 1e-4);
  assert.ok(r.maxEnergy <= r.initialEnergy * 1.05);
  assert.equal(r.bounded, true);
});

test('15 wind force input and moving anchor transmit inertia, stay bounded', () => {
  const wind = simulateAttachmentChain({ anchor: [0, 3, 0], links: LINKS,
    dt: 1 / 60, steps: 12000, forceAt: windForceAt({ coupling: 0.8 }) });
  assert.equal(wind.bounded, true);
  assert.ok(Math.abs(wind.positions.at(-1)[0]) > 0.1,
    'wind displaces the chain end');
  const calm = simulateAttachmentChain({ anchor: [0, 3, 0], links: LINKS,
    dt: 1 / 60, steps: 1200 });
  assert.ok(Math.abs(calm.positions.at(-1)[0]) < 0.05, 'no wind, hangs still');
  const moving = simulateAttachmentChain({
    anchorAt: t => [Math.sin(t * 2) * 0.5, 3, 0], links: LINKS,
    dt: 1 / 60, steps: 600 });
  assert.equal(moving.bounded, true);
  assert.ok(Math.abs(moving.positions.at(-1)[0]) > 0.2,
    'anchor motion drags the chain (inertia transfer)');
  // 风场适配与 motion-system windField 同源
  const v = windVelocityAt(1, 2, 0.5);
  assert.ok(v.every(Number.isFinite) && v[1] === 0);
  assert.throws(() => simulateAttachmentChain({ links: [{ length: 0 }] }));
  assert.throws(() => simulateAttachmentChain({ links: LINKS, dt: 0 }));
});

test('15 stiff chain: automatic substeps keep fixed-step integration stable', () => {
  const stiff = Array.from({ length: 4 },
    () => ({ mass: 0.5, length: 0.4, stiffness: 5000, damping: 3 }));
  const r = simulateAttachmentChain({ anchor: [0, 2, 0], links: stiff,
    dt: 1 / 30, steps: 3000, initialOffset: [0.5, 0, 0] });
  assert.ok(r.substeps > 1, 'stiff chain substeps');
  assert.equal(r.bounded, true);
  assert.ok(r.maxEnergy <= r.initialEnergy * 1.02);
});

// 16 连续碰撞
test('16 swept sphere catches fast pass-through that discrete misses', () => {
  const swept = sweptSphereVsSphere({ from: [-5, 0, 0], to: [5, 0, 0],
    radius: 0.5, center: [0, 0, 0], obstacleRadius: 0.5 });
  assert.equal(swept.hit, true);
  assert.ok(Math.abs(swept.t - 0.4) < 1e-9);
  assert.deepEqual(swept.normal, [-1, 0, 0]);
  // 负对照:离散检测两端都不重叠,整段穿透被漏检
  for (const x of [-5, 5])
    assert.equal(discreteSphereCollision({ position: [x, 0, 0], radius: 0.5,
      center: [0, 0, 0], obstacleRadius: 0.5 }).hit, false);
  // 擦边不命中与静止不命中
  assert.equal(sweptSphereVsSphere({ from: [-5, 1.1, 0], to: [5, 1.1, 0],
    radius: 0.5, center: [0, 0, 0], obstacleRadius: 0.5 }).hit, false);
  assert.equal(sweptSphereVsSphere({ from: [3, 0, 0], to: [3, 0, 0],
    radius: 0.5, center: [0, 0, 0], obstacleRadius: 0.5 }).hit, false);
});

test('16 penetration correction: slide, head-on stop, started-inside push-out', () => {
  const obstacle = [{ center: [0, 0, 0], radius: 0.5 }];
  const headOn = resolveSweptMotion({ from: [-5, 0, 0], to: [5, 0, 0],
    radius: 0.5, obstacles: obstacle });
  assert.equal(headOn.hit, true);
  assert.ok(Math.abs(headOn.position[0] + 1) < 1e-9, 'stops at surface');
  const slide = resolveSweptMotion({ from: [-5, 0.6, 0], to: [5, 0.6, 0],
    radius: 0.5, obstacles: obstacle });
  assert.equal(slide.hit, true);
  assert.ok(Math.hypot(...slide.position) >= 1 - 1e-9,
    'slide endpoint outside obstacle');
  assert.ok(slide.position[0] > -0.8, 'slide keeps tangential progress');
  const inside = resolveSweptMotion({ from: [0.2, 0, 0], to: [5, 0, 0],
    radius: 0.5, obstacles: obstacle });
  assert.equal(inside.startedInside, true);
  assert.ok(Math.hypot(...inside.position) >= 1 - 1e-9, 'pushed out');
  const free = resolveSweptMotion({ from: [-5, 3, 0], to: [5, 3, 0],
    radius: 0.5, obstacles: obstacle });
  assert.equal(free.hit, false);
  assert.deepEqual(free.position, [5, 3, 0]);
});

// 17 多物理场耦合
test('17 field composition: ledger sums, single-field off removes exactly it', () => {
  const base = { mass: 2, velocity: [1, 0, 0],
    params: { windVelocity: [5, 0, 0], submergedVolume: 0.001 } };
  const all = composeFields(base);
  for (let i = 0; i < 3; i++) {
    const sum = all.forces.gravity[i] + all.forces.wind[i]
      + all.forces.drag[i] + all.forces.buoyancy[i];
    assert.ok(Math.abs(sum - all.total[i]) < 1e-12);
    assert.ok(Math.abs(all.acceleration[i] - all.total[i] / 2) < 1e-12);
  }
  for (const field of ['gravity', 'wind', 'drag', 'buoyancy']) {
    const off = composeFields({ ...base, enabled: { [field]: false } });
    assert.deepEqual(off.forces[field], [0, 0, 0]);
    for (let i = 0; i < 3; i++)
      assert.ok(Math.abs((all.total[i] - off.total[i]) - all.forces[field][i]) < 1e-12,
        field + ' off removes exactly its force');
  }
  // 浮力平衡:排开水质量等于物质量时重力与浮力抵消
  const floating = composeFields({ mass: 2, velocity: [0, 0, 0],
    params: { submergedVolume: 0.002 },
    enabled: { wind: false, drag: false } });
  assert.ok(Math.abs(floating.total[1]) < 1e-9);
  // 阻力与速度反向且随速度平方增长
  const slow = composeFields({ velocity: [1, 0, 0],
    enabled: { gravity: false, wind: false, buoyancy: false } });
  const fast = composeFields({ velocity: [2, 0, 0],
    enabled: { gravity: false, wind: false, buoyancy: false } });
  assert.ok(slow.total[0] < 0);
  assert.ok(Math.abs(fast.total[0] / slow.total[0] - 4) < 1e-9);
  assert.ok(FIELD_PARAMS.gravity[1] < 0);
  assert.throws(() => composeFields({ mass: 0 }));
});

// 18 时间连续性
test('18 seamless loop passes, seam jump and flicker are caught', () => {
  const smooth = Array.from({ length: 24 }, (_, k) =>
    Array.from({ length: 16 }, (_, i) => 0.5 + 0.1 * Math.sin(2 * Math.PI * k / 24 + i)));
  const ok = temporalContinuityAudit(smooth);
  assert.equal(ok.pass, true, ok.issues.join('; '));
  assert.ok(ok.seamRatio <= 2 && ok.flickerHighFreq <= 0.05);
  // 线性爬升后跳回起点:相邻帧差均匀,只有接缝跳变
  const ramp = Array.from({ length: 24 }, (_, k) => Array(8).fill(0.2 + 0.02 * k));
  const seam = temporalContinuityAudit(ramp);
  assert.equal(seam.pass, false);
  assert.ok(seam.issues.some(s => s.includes('seam')));
  assert.ok(seam.seamRatio > 10);
  // 逐帧交替亮度:闪烁高频分量爆表
  const flicker = Array.from({ length: 24 }, (_, k) => Array(16).fill(k % 2 ? 0.8 : 0.3));
  const flick = temporalContinuityAudit(flicker);
  assert.equal(flick.pass, false);
  assert.ok(flick.issues.some(s => s.includes('flicker')));
  assert.ok(flick.brightnessVariance > 0.05);
  assert.throws(() => temporalContinuityAudit([[0.5], [0.5]]));
  assert.throws(() => temporalContinuityAudit([[0.5], [0.5, 0.5], [0.5]]));
});

// 19 动态镜头
test('19 critically damped follow: smooth, no overshoot, focus transfer lands', () => {
  const { samples } = cameraFollowTrajectory({
    targets: [
      { t: 0, position: [0, 2, 8], lookAt: [0, 1, 0] },
      { t: 2, position: [4, 2, 8], lookAt: [4, 1, 0] },
      { t: 4, position: [4, 3, 5], lookAt: [-3, 1, 0] },
    ],
    duration: 7, dt: 1 / 60, omega: 2.5,
  });
  const audit = cameraJumpAudit(samples,
    { maxStepDistance: 0.2, maxAcceleration: 20 });
  assert.equal(audit.pass, true, audit.issues.join('; '));
  const last = samples.at(-1);
  assert.ok(Math.hypot(last.position[0] - 4, last.position[1] - 3,
    last.position[2] - 5) < 0.05, 'camera settles on final target');
  assert.ok(Math.abs(last.lookAt[0] + 3) < 0.1, 'focus transfer lands');
  // 阶跃目标临界阻尼无过冲:单调逼近不越过目标
  const step = cameraFollowTrajectory({
    targets: [{ t: 0, position: [10, 0, 0], lookAt: [0, 0, 0] }],
    initial: { position: [0, 0, 0], lookAt: [0, 0, 0] },
    duration: 4, dt: 1 / 60, omega: 3,
  });
  const xs = step.samples.map(s => s.position[0]);
  assert.ok(xs.every(x => x <= 10 + 1e-9), 'no overshoot');
  assert.ok(xs.every((x, i) => i === 0 || x >= xs[i - 1] - 1e-9), 'monotonic');
  assert.ok(xs.at(-1) > 9.9);
});

test('19 jump audit catches teleport samples', () => {
  const { samples } = cameraFollowTrajectory({
    targets: [{ t: 0, position: [0, 2, 8], lookAt: [0, 1, 0] },
      { t: 3, position: [3, 2, 8], lookAt: [3, 1, 0] }],
    duration: 3, dt: 1 / 60, omega: 2.5,
  });
  const teleported = samples.map(s => ({ ...s, position: [...s.position] }));
  teleported[90].position[0] += 5;
  const audit = cameraJumpAudit(teleported, { maxStepDistance: 0.2 });
  assert.equal(audit.pass, false);
  assert.ok(audit.maxStepDistance > 4);
  assert.throws(() => cameraFollowTrajectory({ targets: [] }));
});
