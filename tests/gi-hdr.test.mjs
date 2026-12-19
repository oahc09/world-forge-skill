// gi-system 纯函数核单测: node --test tests/gi-hdr.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  shBasis, projectSH, evalSHIrradiance, blendSH, makeProbeGrid, probeWeights,
  sampleProbeGrid, cubeFacesToSamples, bounceFill, autoExposureOffset,
  adaptExposure, exposureMultiplier,
} from '../adapters/threejs/systems/gi-system.js';

const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
// 全方向均匀辐射 L 的样本集(Fibonacci 球面, weight=4π/N)
function uniformSamples(L, N = 4000) {
  const out = [], ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const y = 1 - (i + 0.5) / N * 2, r = Math.sqrt(1 - y * y), t = ga * i;
    out.push({ dir: [Math.cos(t) * r, y, Math.sin(t) * r], rgb: L, weight: 4 * Math.PI / N });
  }
  return out;
}

test('SH: 均匀辐射 L -> 任意法线 E/π = L(能量守恒)', () => {
  const c = projectSH(uniformSamples([0.8, 0.5, 0.3]));
  for (const n of [[0, 1, 0], [1, 0, 0], [0.577, 0.577, 0.577], [0, -1, 0]]) {
    const e = evalSHIrradiance(c, n);
    assert.ok(near(e[0], 0.8, 0.01) && near(e[1], 0.5, 0.01) && near(e[2], 0.3, 0.01), JSON.stringify(e));
  }
});

test('SH: 上半球亮/下半球暗 -> 朝上法线亮于朝下, 地面反弹染色可读', () => {
  const samples = uniformSamples([1, 1, 1]).map(s => ({
    ...s, rgb: s.dir[1] > 0 ? [0.6, 0.7, 0.9] : [0.1, 0.25, 0.05], // 天蓝/草绿反弹
  }));
  const c = projectSH(samples);
  const up = evalSHIrradiance(c, [0, 1, 0]), down = evalSHIrradiance(c, [0, -1, 0]);
  assert.ok(up[2] > up[0] && up[0] > down[0], '朝上吃天光');
  assert.ok(down[1] > down[2], '朝下吃草地反弹偏绿');
});

test('SH: 红墙单方向辐射 -> 朝墙法线带红, 背墙近零', () => {
  const samples = uniformSamples([0, 0, 0]).map(s => ({
    ...s, rgb: s.dir[0] > 0.7 ? [2, 0.2, 0.1] : [0, 0, 0],
  }));
  const c = projectSH(samples);
  const facing = evalSHIrradiance(c, [1, 0, 0]), away = evalSHIrradiance(c, [-1, 0, 0]);
  assert.ok(facing[0] > 0.3 && facing[0] > facing[1] * 3, '朝红墙面被染红');
  assert.ok(away[0] < facing[0] * 0.35, '背墙只剩低频泄漏');
});

test('blendSH 权重归一', () => {
  const a = projectSH(uniformSamples([1, 0, 0], 500));
  const b = projectSH(uniformSamples([0, 0, 1], 500));
  const m = blendSH([{ coeffs: a, weight: 3 }, { coeffs: b, weight: 1 }]);
  const e = evalSHIrradiance(m, [0, 1, 0]);
  assert.ok(near(e[0], 0.75, 0.02) && near(e[2], 0.25, 0.02));
});

test('探针网格: 三线性权重和=1, 角点单探针, 网格外钳制', () => {
  const g = makeProbeGrid({ min: [0, 0, 0], max: [10, 4, 10], counts: [3, 2, 3] });
  assert.equal(g.probes.length, 18);
  for (const p of [[0, 0, 0], [5, 2, 5], [3, 1, 7], [99, -5, 5]]) {
    const ws = probeWeights(g, p);
    assert.ok(near(ws.reduce((s, e) => s + e.weight, 0), 1, 1e-9), JSON.stringify(p));
  }
  assert.equal(probeWeights(g, [0, 0, 0]).length, 1);
  g.probes.forEach((pr, i) => pr.coeffs = projectSH(uniformSamples([i / 18, 0, 0], 200)));
  assert.ok(sampleProbeGrid(g, [5, 2, 5]) !== null);
  const empty = makeProbeGrid({ min: [0, 0, 0], max: [1, 1, 1], counts: [2, 2, 2] });
  assert.equal(sampleProbeGrid(empty, [0, 0, 0]), null, '未捕获探针返回 null 不造假');
});

test('cubeFacesToSamples: 立体角总和≈4π, 均匀面投影守恒', () => {
  const size = 16;
  const faces = Array.from({ length: 6 }, () => {
    const data = new Float32Array(size * size * 4);
    for (let i = 0; i < size * size; i++) data.set([0.8, 0.5, 0.3, 1], i * 4);
    return { data, size };
  });
  const samples = cubeFacesToSamples(faces);
  assert.ok(near(samples.reduce((s, e) => s + e.weight, 0), 4 * Math.PI, 0.05));
  const e = evalSHIrradiance(projectSH(samples), [0, 1, 0]);
  assert.ok(near(e[0], 0.8, 0.02) && near(e[2], 0.3, 0.02));
});

test('bounceFill: 反弹色随主导面, 强度随出射度', () => {
  const f = bounceFill([
    { albedo: [0.5, 0.05, 0.03], area: 10, irradiance: [1, 1, 1], normal: [1, 0, 0] },
    { albedo: [0.4, 0.4, 0.4], area: 2, irradiance: [1, 1, 1], normal: [0, 1, 0] },
  ]);
  assert.ok(f.rgb[0] > f.rgb[1] * 2, '红墙主导 -> 填充偏红');
  assert.ok(f.dir[0] > 0.9, '方向朝反弹面法线');
  assert.equal(bounceFill([]).intensity, 0);
});

test('自动曝光: 几何均值锚中灰, 钳制, 适应平滑', () => {
  assert.ok(near(autoExposureOffset([0.18, 0.18, 0.18]), 0, 1e-9));
  assert.ok(near(autoExposureOffset([0.045, 0.045]), 2, 1e-9), '暗 2 档补 2 档');
  assert.equal(autoExposureOffset([1e-5]), 2, '极暗钳 +2');
  assert.equal(autoExposureOffset([100]), -2, '极亮钳 -2');
  assert.equal(autoExposureOffset([]), 0);
  // 高光点不污染: 99 个中灰 + 1 个太阳盘
  const xs = Array(99).fill(0.18); xs.push(50);
  assert.ok(Math.abs(autoExposureOffset(xs)) < 0.1);
  let cur = 0; for (let i = 0; i < 60; i++) cur = adaptExposure(cur, 1, 1 / 60, 0.8);
  assert.ok(cur > 0.65 && cur < 0.85, '1 秒适应约 71%');
  assert.equal(exposureMultiplier(1), 2);
});

import {
  segmentIntersectsBox, probeVisibleFrom, validateProbePlacement,
  sampleProbeGridDetailed, ambientStrengthCheck, AMBIENT_STRENGTH_CALIB,
  ambientForShadowWall, SHADOW_WALL_TIERS,
} from '../adapters/threejs/systems/gi-system.js';

test('ambient×strength 二维标定: 实测格复现 + 双份线前沿', () => {
  // 黄昏窄巷 6x5 实测(全场 meanR 相对无GI基线 %): 拟合最大误差 0.61pp
  const measured = [
    [0.62, 0, 0.0], [0.30, 0.55, 5.9], [0.30, 0.8, 10.1], [0.30, 1.1, 14.8],
    [0.20, 0.8, 8.9], [0.12, 0.8, 7.9], [0.05, 0.8, 7.1], [0.05, 1.1, 11.7],
    [0.62, 1.4, 22.8], [0.05, 0, -5.4],
  ];
  for (const [a, s, d] of measured) {
    const r = ambientStrengthCheck({ ambient: a, strength: s });
    assert.ok(Math.abs(r.deltaPct - d) <= 0.75, `a${a} s${s}: 预测${r.deltaPct.toFixed(1)} 实测${d}`);
  }
  // 前沿: s0.8 须 ambient<=~0.32; s1.1 任何 ambient>=0 都破线
  assert.ok(ambientStrengthCheck({ ambient: 0.2, strength: 0.8 }).withinBudget);
  assert.ok(!ambientStrengthCheck({ ambient: 0.45, strength: 0.8 }).withinBudget);
  assert.equal(ambientStrengthCheck({ ambient: 0, strength: 1.1 }).strengthAloneOver, true);
  assert.ok(ambientStrengthCheck({ ambient: 0.3, strength: 0.55 }).maxStrength > 0.7);
  assert.ok(AMBIENT_STRENGTH_CALIB.frontier.length >= 3);
});

test('漏光治理: 穿墙段遮挡, 同侧段可见, 擦边不误杀', () => {
  const wall = { min: [-0.1, 0, -3], max: [0.1, 5, 3] };
  assert.equal(segmentIntersectsBox([-2, 1, 0], [2, 1, 0], wall), true);
  assert.equal(segmentIntersectsBox([-2, 1, 0], [-1, 1, 0], wall), false);
  assert.equal(probeVisibleFrom([-2, 1, 0], [2, 1, 0], [wall]), false);
  assert.equal(probeVisibleFrom([-2, 1, 0], [-1, 4, 2], [wall]), true);
});

test('漏光治理: 红探针在墙后时暗侧采样不带红, 同侧采样带红', () => {
  const wall = { min: [-0.1, 0, -3], max: [0.1, 5, 3] };
  const g = makeProbeGrid({ min: [-2, 1, 0], max: [2, 1, 0], counts: [3, 1, 1] });
  // 左探针中性暗, 中探针埋墙内, 右探针强红(墙后亮红房)
  g.probes[0].coeffs = projectSH(uniformSamples([0.05, 0.05, 0.06], 500));
  g.probes[1].coeffs = projectSH(uniformSamples([3, 0, 0], 500));
  g.probes[2].coeffs = projectSH(uniformSamples([2.5, 0.1, 0.05], 500));
  const placement = validateProbePlacement(g, [wall]);
  assert.equal(placement.invalid, 1, '墙内探针剔除');
  const darkSide = sampleProbeGridDetailed(g, [-0.4, 1, 0], { occluders: [wall] });
  const darkE = evalSHIrradiance(darkSide.coeffs, [0, 1, 0]);
  assert.ok(darkSide.occludedWeight > 0, '审计记录被遮权重');
  assert.ok(darkE[0] < 0.12, `暗侧不漏红 E=${darkE}`);
  g.probes.forEach(p => p.invalid = false); // 旧档: 不剔墙内探针、不做可见性
  const naive = sampleProbeGridDetailed(g, [-0.4, 1, 0]);
  assert.ok(evalSHIrradiance(naive.coeffs, [0, 1, 0])[0] > 0.8, '无治理对照确实漏红');
  const redSide = sampleProbeGridDetailed(g, [1.6, 1, 0], { occluders: [wall] });
  assert.ok(evalSHIrradiance(redSide.coeffs, [0, 1, 0])[0] > 1.5, '同侧红染色保留');
});

test('漏光治理: 可见权重不足回退最近同侧探针, 全遮返回 null', () => {
  const wall = { min: [-0.1, 0, -3], max: [0.1, 5, 3] };
  const g = makeProbeGrid({ min: [-4, 1, 0], max: [4, 1, 0], counts: [3, 1, 1] });
  g.probes.forEach((p, i) => p.coeffs = projectSH(uniformSamples([i, 0.1, 0.1], 300)));
  validateProbePlacement(g, [wall]);
  const s = sampleProbeGridDetailed(g, [-0.2, 1, 0], { occluders: [wall] });
  assert.ok(s.coeffs && evalSHIrradiance(s.coeffs, [0, 1, 0])[0] < 0.2, '只用左探针');
  const sealed = makeProbeGrid({ min: [2, 1, 0], max: [4, 1, 0], counts: [2, 1, 1] });
  sealed.probes.forEach(p => p.coeffs = projectSH(uniformSamples([2, 0, 0], 300)));
  const none = sampleProbeGridDetailed(sealed, [-2, 1, 0], { occluders: [wall] });
  assert.equal(none.coeffs, null, '全被墙遮时不造假回退');
});

test('ambient 阴影墙分档: 茶馆整面墙 ambient 0.25 判低, 分档内判 OK', () => {
  // 茶馆实测 shadowWall 最大暗连通域 0.448 = wall 档, 实际 ambient 0.25
  const tea = ambientForShadowWall({ shadowWallShare: 0.448, ambient: 0.25, strength: 0.55 });
  assert.equal(tea.tier, 'wall');
  assert.equal(tea.ambientOk, false);
  assert.ok(tea.budget.withinBudget, '双份账在线内仍判低: 上限管不了下限');
  // wall 档二选一: ambient 进带, 或低 ambient + bounceFill
  assert.equal(ambientForShadowWall({ shadowWallShare: 0.45, ambient: 0.38, strength: 0.45 }).ambientOk, true);
  assert.equal(ambientForShadowWall({ shadowWallShare: 0.45, ambient: 0.25, strength: 0.45, bounceFill: true }).ambientOk, true);
  assert.equal(ambientForShadowWall({ shadowWallShare: 0.45, ambient: 0.25, strength: 0.45 }).ambientOk, false);
  // 窄条阴影不许套 wall 档 ambient(洗白/双份)
  const narrow = ambientForShadowWall({ shadowWallShare: 0.10, ambient: 0.38, strength: 0.7 });
  assert.equal(narrow.tier, 'narrow'); assert.equal(narrow.ambientOk, false);
  assert.equal(ambientForShadowWall({ shadowWallShare: 0.10, ambient: 0.16, strength: 0.7 }).ambientOk, true);
  assert.equal(ambientForShadowWall({ shadowWallShare: 0.70, ambient: 0.30, strength: 0.45 }).tier, 'dominant');
  assert.equal(SHADOW_WALL_TIERS.length, 4);
});
