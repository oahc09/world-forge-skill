// volumetric-cloud 纯函数核单测(零依赖 node)
// 密度场/coverage 单调/高度梯度/相位归一/多重散射/powder/
// raymarch 能量与 bypass/时序混合钳制/尺度不变性
import assert from 'node:assert';
import { CLOUD_PRESETS, cloudParams, cloudHash3, cloudNoise3,
  cloudFbm3, cloudWorley3, cloudWorleyFbm3,
  cloudHeightGradient, cloudCoverageAt, cloudShapeAt,
  cloudDensityAt, estimateCloudCoverage, phaseHG, cloudPhase,
  multiScatterPhase, powderTerm, sunOpticalDepth, cloudSkyBackground,
  marchCloud, compositeCloud, interleavedGradientNoise,
  clampCloudHistory, blendCloudTemporal, cloudTemporalAlpha,
  VOLUMETRIC_CLOUD_FRAG } from
  '../adapters/threejs/systems/volumetric-cloud.js';

let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const near = (a, b, eps, m) => ok(Math.abs(a - b) <= eps,
  `${m}: ${a} vs ${b}`);

// 哈希/噪声:确定性、值域、格点连续
near(cloudHash3(3, -5, 9, 7), cloudHash3(3, -5, 9, 7), 0, 'hash det');
ok(cloudHash3(3, -5, 9, 7) !== cloudHash3(3, -5, 10, 7), 'hash varies');
for (let i = 0; i < 200; i++) {
  const v = cloudNoise3(i * 0.37, i * 0.91, i * 0.53, 7);
  ok(v >= 0 && v <= 1, 'noise range');
  const f = cloudFbm3(i * 0.37, i * 0.91, i * 0.53, 4, 7);
  ok(f >= 0 && f <= 1, 'fbm range');
}
near(cloudNoise3(2, 3, 4, 7), cloudHash3(2, 3, 4, 7), 1e-12,
  'noise at lattice = hash');
ok(Math.abs(cloudNoise3(2.999, 3, 4, 7) -
  cloudNoise3(3.001, 3, 4, 7)) < 0.01, 'noise continuous');

// 高度梯度:底/顶为 0,内部峰;积云峰低于层云(顶圆早衰)
near(cloudHeightGradient(0, 0.85), 0, 1e-12, 'hg bottom 0');
near(cloudHeightGradient(1, 0.85), 0, 1e-12, 'hg top 0');
near(cloudHeightGradient(-0.2, 0.5), 0, 0, 'hg below 0');
const centroidAt = type => {
  let sum = 0, wsum = 0;
  for (let i = 1; i < 100; i++) {
    const v = cloudHeightGradient(i / 100, type);
    sum += v * i / 100; wsum += v;
  }
  return sum / wsum;
};
ok(centroidAt(0.9) < centroidAt(0.1), 'cumulus mass lower than strato');
ok(cloudHeightGradient(0.85, 0.9) < cloudHeightGradient(0.85, 0.1) * 0.5,
  'cumulus top decays earlier');
ok(cloudHeightGradient(0.35, 0.85) > 0.7, 'hg mid strong');

// coverage:0 全空、1 全满、单调(审计网格实测,非参数自证)
{
  const p0 = cloudParams({ coverage: 0 });
  near(estimateCloudCoverage(p0).meanShape, 0, 1e-12, 'cov0 empty');
  near(cloudCoverageAt(123, -456, p0), 0, 0, 'cov0 field 0');
  const p1 = cloudParams({ coverage: 1 });
  near(cloudCoverageAt(123, -456, p1), 1, 0, 'cov1 field 1');
  let prev = -1;
  for (const cov of [0.1, 0.34, 0.5, 0.72, 0.92]) {
    const a = estimateCloudCoverage(cloudParams({ coverage: cov }));
    ok(a.meanShape > prev, `coverage monotonic ${cov}`);
    ok(a.hitFraction >= 0 && a.hitFraction <= 1, 'hit frac range');
    prev = a.meanShape;
  }
}
// 密度:slab 外 0;σ=shape×density;风平移等价于反向移采样点
{
  const p = cloudParams({});
  near(cloudShapeAt(0, p.base - 10, 0, p), 0, 0, 'below slab 0');
  near(cloudShapeAt(0, p.base + p.thickness + 10, 0, p), 0, 0,
    'above slab 0');
  const y = p.base + p.thickness * 0.4;
  near(cloudDensityAt(300, y, -200, p),
    cloudShapeAt(300, y, -200, p) * p.density, 1e-15, 'sigma=shape*d');
  // 风: t 时刻 x 处 = 0 时刻 x-wind*t 处(weather/shape 同平移)
  near(cloudShapeAt(300, y, -200, p, 10),
    cloudShapeAt(300 - p.wind[0] * 10, y, -200 - p.wind[1] * 10, p, 0),
    1e-12, 'wind advection equiv');
  // 侵蚀只减不增
  const pNoErode = cloudParams({ erosion: 0 });
  let erodedLess = 0;
  for (let i = 0; i < 300; i++) {
    const x = i * 37.3 - 5000, z = i * 91.7 - 9000;
    ok(cloudShapeAt(x, y, z, p) <=
      cloudShapeAt(x, y, z, pNoErode) + 1e-12, 'erosion only cuts');
    if (cloudShapeAt(x, y, z, p) <
      cloudShapeAt(x, y, z, pNoErode) - 0.01) erodedLess++;
  }
  ok(erodedLess > 10, 'erosion actually cuts somewhere');
}

// 相位:HG 数值积分归一(∫phase dΩ=1);前向瓣 >> 侧向
for (const g of [0, 0.5, 0.8, -0.3]) {
  let sum = 0; const NT = 4000;
  for (let i = 0; i < NT; i++) {
    const cosT = -1 + 2 * (i + 0.5) / NT;
    sum += phaseHG(cosT, g) * 2 * Math.PI * 2 / NT;
  }
  near(sum, 1, 0.02, `HG normalized g=${g}`);
}
{
  const p = cloudParams({});
  ok(cloudPhase(0.95, p) > cloudPhase(0, p) * 3, 'forward lobe');
  ok(cloudPhase(-0.9, p) > cloudPhase(0, p), 'back lobe (g2)');
  // 多重散射:τ=0 不造能(≈加权相位量级),大 τ 衰减慢于单散射
  const ms0 = multiScatterPhase(0, 0, p);
  ok(ms0 > 0 && ms0 < cloudPhase(0, p) * 1.6, 'ms tau0 bounded');
  const tau = 6;
  ok(multiScatterPhase(tau, 0, p) >
    Math.exp(-tau) * cloudPhase(0, p) * 5,
    'ms decays slower than single scatter');
  ok(multiScatterPhase(1, 0, p) > multiScatterPhase(4, 0, p),
    'ms monotonic in tau');
  const p1 = cloudParams({ msOctaves: 1 });
  near(multiScatterPhase(2, 0.3, p1),
    Math.exp(-2) * cloudPhase(0.3, p1), 1e-12,
    'ms 1 octave = single scatter');
}
// powder:shape 0→强暗化(背光侧),shape 1→≈1,向阳侧不暗化
ok(powderTerm(0, -1) < 0.2, 'powder thin backlit dark');
near(powderTerm(1, -1), 1 - 0.85 * Math.exp(-2), 0.02,
  'powder thick ~1');
near(powderTerm(0, 1), 1, 1e-12, 'powder sunward none');
ok(powderTerm(0.2, -1) < powderTerm(0.8, -1), 'powder monotonic');

// raymarch:能量界、bypass、错过 slab、覆盖单调、步数收敛
{
  const p = cloudParams({ base: 55, thickness: 70, density: 0.16,
    baseFreq: 1 / 70, detailFreq: 1 / 9, weatherScale: 1 / 420,
    coverage: 0.5 });
  const ro = [0, 8, 60];
  const rays = [];
  for (let j = 0; j < 12; j++) for (let i = 0; i < 12; i++) {
    const rd = [(i / 11 - 0.5) * 1.2, 0.08 + j / 11 * 0.55, -1];
    const l = Math.hypot(...rd);
    rays.push(rd.map(v => v / l));
  }
  let cloudRays = 0, sumAlpha = 0;
  for (const rd of rays) {
    const m = marchCloud(ro, rd, p, { time: 3, steps: 48 });
    ok(m.transmittance >= 0 && m.transmittance <= 1, 'T range');
    near(m.alpha, 1 - m.transmittance, 1e-12, 'alpha=1-T');
    ok(m.inscatter.every(v => v >= 0 && v < 20), 'inscatter bounded');
    if (m.alpha > 0.05) cloudRays++;
    sumAlpha += m.alpha;
    const bp = marchCloud(ro, rd, p, { time: 3, bypass: true });
    near(bp.transmittance, 1, 0, 'bypass T=1');
    ok(bp.inscatter.every(v => v === 0), 'bypass no inscatter');
  }
  ok(cloudRays > rays.length * 0.25,
    `clouds actually present ${cloudRays}/${rays.length}`);
  ok(sumAlpha / rays.length > 0.1, 'mean alpha meaningful');
  // 向下射线错过 slab
  const down = marchCloud(ro, [0, -0.5, -0.866], p, {});
  near(down.transmittance, 1, 0, 'down ray misses');
  ok(!down.hit, 'down ray no hit');
  // coverage 单调 → 平均 alpha 单调
  let prevA = -1;
  for (const cov of [0.15, 0.4, 0.7, 0.95]) {
    const pc = cloudParams({ ...p, coverage: cov });
    let s = 0;
    for (const rd of rays)
      s += marchCloud(ro, rd, pc, { time: 3, steps: 40 }).alpha;
    ok(s > prevA, `alpha monotonic cov=${cov}`);
    prevA = s;
  }
  // 步数收敛:48 vs 160 步平均 alpha 差小(积分收敛非步数造云)
  let dSum = 0;
  for (const rd of rays) {
    const a = marchCloud(ro, rd, p, { time: 3, steps: 48 }).alpha;
    const b = marchCloud(ro, rd, p, { time: 3, steps: 160 }).alpha;
    dSum += Math.abs(a - b);
  }
  ok(dSum / rays.length < 0.03,
    `step convergence ${dSum / rays.length}`);
  // 尺度不变性:长度×10、频率/10、σ/10,同相对射线 alpha 近似
  const pBig = cloudParams({ base: 550, thickness: 700,
    density: 0.016, baseFreq: 1 / 700, detailFreq: 1 / 90,
    weatherScale: 1 / 4200, coverage: 0.5, wind: [60, 15] });
  let dScale = 0;
  for (const rd of rays) {
    const a = marchCloud(ro, rd, p, { time: 0, steps: 64 }).alpha;
    const b = marchCloud([0, 80, 600], rd, pBig,
      { time: 0, steps: 64 }).alpha;
    dScale += Math.abs(a - b);
  }
  ok(dScale / rays.length < 0.02,
    `scale invariance ${dScale / rays.length}`);
  // 合成:alpha=1 时背景全遮,alpha=0 时=背景
  near(compositeCloud({ transmittance: 0, inscatter: [0.3, 0.4, 0.5] },
    [9, 9, 9])[1], 0.4, 1e-12, 'composite opaque');
  near(compositeCloud({ transmittance: 1, inscatter: [0, 0, 0] },
    [0.1, 0.2, 0.3])[2], 0.3, 1e-12, 'composite clear');
  // 太阳光学深度非负;云内点 > 晴空点(找一对)
  ok(sunOpticalDepth(0, 90, -100, p, 3) >= 0, 'sun tau >=0');
}
// 背景天:天顶比地平线蓝/暗,太阳方向最亮
{
  const p = cloudParams({});
  const zen = cloudSkyBackground([0, 1, 0], p);
  const hor = cloudSkyBackground([0, 0.02, -1], p);
  ok(zen[2] > zen[0], 'zenith blue');
  ok(hor[0] > zen[0], 'horizon brighter warm');
  const sun = cloudSkyBackground(p.sunDir, p);
  ok(sun[0] > 5, 'sun disc bright');
}
// 时序:IGN 值域/逐帧变化;钳制;混合;alpha 决策
for (let f = 0; f < 4; f++) for (let i = 0; i < 50; i++) {
  const v = interleavedGradientNoise(i, i * 3, f);
  ok(v >= 0 && v < 1, 'IGN range');
}
ok(interleavedGradientNoise(10, 10, 0) !==
  interleavedGradientNoise(10, 10, 1), 'IGN changes per frame');
{
  const clamped = clampCloudHistory([10, -5, 0.5], [0.5, 0.5, 0.5]);
  ok(clamped[0] < 1 && clamped[1] > 0, 'history clamped to neighborhood');
  near(clamped[2], 0.5, 1e-12, 'history inside kept');
  const blended = blendCloudTemporal([0.8, 0.8, 0.8], [1, 1, 1], 0.25);
  ok(blended.every(v => Math.abs(v - 0.85) < 1e-12),
    'blend moves to current');
  const dragged = blendCloudTemporal([0, 0, 0], [1, 1, 1], 0.25);
  ok(dragged.every(v => v > 0.7),
    'far history clamped, drag limited');
  near(cloudTemporalAlpha({ frame: 0 }), 1, 0, 'first frame alpha1');
  near(cloudTemporalAlpha({ frame: 5, cameraJump: true }), 1, 0,
    'jump alpha1');
  near(cloudTemporalAlpha({ frame: 5, valid: false }), 1, 0,
    'invalid alpha1');
  near(cloudTemporalAlpha({ frame: 5, base: 0.15 }), 0.15, 1e-12,
    'steady alpha=base');
  ok(cloudTemporalAlpha({ frame: 5, base: 0.15, alphaDiff: 0.9 }) >
    0.5, 'alphaDiff raises alpha');
}
// Worley:确定性/值域/F1 连续;fbm 拉伸后分布宽于原始集中带
{
  near(cloudWorley3(1.3, 2.7, -0.4, 7),
    cloudWorley3(1.3, 2.7, -0.4, 7), 0, 'worley det');
  ok(Math.abs(cloudWorley3(2.999, 3, 4, 7) -
    cloudWorley3(3.001, 3, 4, 7)) < 0.01, 'worley continuous');
  const vals = [];
  for (let i = 0; i < 2000; i++) {
    const f = cloudWorley3(i * 0.37, i * 0.11, i * 0.53, 7);
    ok(f >= 0 && f < 1.8, 'worley F1 range');
    vals.push(cloudWorleyFbm3(i * 0.37, i * 0.11, i * 0.53, 7));
  }
  ok(vals.every(v => v >= 0 && v <= 1), 'worley fbm range');
  vals.sort((a, b) => a - b);
  ok(vals[Math.floor(0.95 * vals.length)] -
    vals[Math.floor(0.05 * vals.length)] > 0.45,
    'worley fbm stretched wide distribution');
}
// 花椰菜 check:同场景参数 worleyAmt 0(bypass)vs 默认,切片
// 周长/面积显著升而覆盖 hit 近不变(形变非覆盖凑数)
{
  const base = { base: 55, thickness: 72, density: 0.15,
    baseFreq: 1 / 72, detailFreq: 1 / 9.5, weatherScale: 1 / 430,
    coverage: 0.46, type: 0.85, erosion: 0.42, wind: [1.6, 0.4] };
  const sliceStats = p => {
    let hit = 0, per = 0, tot = 0;
    for (const z of [-200, -60, 80, 220]) {
      let prevRow = null;
      for (let j = 0; j < 72; j += 2) {
        let prev = null; const row = [];
        for (let i = 0; i < 600; i += 2) {
          const h = cloudShapeAt(i - 300, 55 + j, z, p, 6) > 0.05;
          row.push(h); tot++; if (h) hit++;
          if (prev !== null && prev !== h) per++;
          prev = h;
        }
        if (prevRow) for (let i = 0; i < row.length; i++)
          if (prevRow[i] !== row[i]) per++;
        prevRow = row;
      }
    }
    return { hitFrac: hit / tot, perPerHit: per / Math.max(hit, 1) };
  };
  const off = sliceStats(cloudParams({ ...base, worleyAmt: 0 }));
  const on = sliceStats(cloudParams({ ...base }));
  ok(on.perPerHit > off.perPerHit * 1.4,
    `worley perimeter/hit ${off.perPerHit} -> ${on.perPerHit}`);
  ok(on.hitFrac > off.hitFrac * 0.7 && on.hitFrac < off.hitFrac * 1.3,
    `worley hit preserved ${off.hitFrac} -> ${on.hitFrac}`);
  // 细节侵蚀只减不增;detail:false(光照 march)≥ detail:true
  const p = cloudParams({ ...base });
  const y = p.base + p.thickness * 0.35;
  let cut = 0;
  for (let i = 0; i < 200; i++) {
    const x = i * 37.3 - 3000, z = i * 91.7 - 8000;
    const dFull = cloudShapeAt(x, y, z, p, 6);
    const dBase = cloudShapeAt(x, y, z, p, 6, { detail: false });
    ok(dFull <= dBase + 1e-12, 'detail erosion only cuts');
    if (dFull < dBase - 0.01) cut++;
  }
  ok(cut > 5, 'detail erosion actually cuts somewhere');
}
// 预设齐全且参数合法;GLSL 含关键机制(防空壳)
for (const [name, preset] of Object.entries(CLOUD_PRESETS)) {
  const p = cloudParams(preset);
  ok(p.thickness > 0 && p.density > 0 && p.coverage > 0, `preset ${name}`);
  const sl = Math.hypot(...p.sunDir);
  near(sl, 1, 1e-9, 'sunDir normalized');
}
for (const token of ['vcShape', 'vcMsPhase', 'vcSunTau', 'uHistory',
  'uBypass', 'vcIGN', 'vcWorley', 'vcWorleyFbm', 'uWorleyAmt'])
  ok(VOLUMETRIC_CLOUD_FRAG.includes(token), `GLSL has ${token}`);

console.log(`volumetric-cloud: ${n} assertions PASS`);
