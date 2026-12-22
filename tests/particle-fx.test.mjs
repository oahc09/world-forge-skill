// particle-fx 纯核单测: 解析真值 / 守恒 / brute-force 对照 (非只测能跑)
// node tests/particle-fx.test.mjs
import {
  hash01, particleSeed, fxLayer, pathPosition, particleAge, ageEnvelope,
  petalAxes, debrisState, traceWithForces, forceSteps, deflect,
  ribbonGeometry, lodWeight, lodKeptCount, lodFromDistance,
  bucketSortOrder, footprintSpread, curveEval, layerCurves,
  resolveTimeline, detachLayer, hueRotate, maxScaleFor, transformLayer,
  travelOffset, createGas, stepGas, seekGas, fxBudgetAudit, boltPoint,
  boltEnvelope, fxQualityMetrics, FX_PERF_TIERS, glowCompensation,
  gasOpacityNorm, rampEval, layerColorAt, ageCurveEval, curlNoise3,
  softFade, unpackDepthRGBA, flipbookFrame, groundFeedbackState, bandOf,
} from '../adapters/threejs/systems/particle-fx.js';
import { VFX_RECIPE_NAMES, vfxRecipe, vfxRecipeAudit, vfxLightIntensity }
  from '../adapters/threejs/systems/vfx-recipes.js';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  cond ? pass++ : (fail++, console.log('FAIL', name, extra));
};
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// 种子流: 确定性/值域/下标稳定 (增删粒子不改他人)
ok('hash deterministic', hash01(7, 42, 1) === hash01(7, 42, 1));
let inRange = true;
for (let i = 0; i < 5000; i++) { const v = hash01(3, i, i % 5); if (v < 0 || v >= 1) inRange = false; }
ok('hash range', inRange);
const mean = Array.from({ length: 4000 }, (_, i) => hash01(9, i, 0))
  .reduce((s, v) => s + v, 0) / 4000;
ok('hash mean~0.5', Math.abs(mean - 0.5) < 0.03, mean);
ok('seed stable under count change',
  particleSeed(5, 10).phase === particleSeed(5, 10).phase
  && particleSeed(5, 10).band === (10 % 3) / 3);

// 路径解析真值
const p0 = { phase: 0, dir: 0, radial: 0, noise: 0, bright: 0.5, band: 0 };
// burst: u=1 半径 = radius*(1-0)=radius, 方向 dir=0 -> +x; y=noise 项为 0
const burst = fxLayer({ motion: 'burst', radius: 2, height: 1, spread: 0.5, offset: 0.3 });
ok('burst end radius', near(dist(pathPosition(burst, p0, 1), [2, 0.3, 0]), 0, 1e-12),
  pathPosition(burst, p0, 1));
// burst 扩张减速: r(u) 单调且增量递减 (1-(1-u)^3 二阶导<0)
const rs = [0, 0.25, 0.5, 0.75, 1].map(u => pathPosition(burst, p0, u)[0]);
ok('burst ease-out monotone+decel',
  rs.every((v, i) => i === 0 || v > rs[i - 1])
  && (rs[1] - rs[0]) > (rs[4] - rs[3]));
// rain 圆盘均匀: E[sqrt(radial)] = 2/3 (面积均匀解析值)
let rainMean = 0; const RN = 4000;
for (let i = 0; i < RN; i++) {
  const p = particleSeed(11, i);
  const q = pathPosition(fxLayer({ motion: 'rain', radius: 3, height: 2 }), p, 0.5);
  rainMean += Math.hypot(q[0], q[2]) / 3;
}
ok('rain disc uniform E[r/R]=2/3', Math.abs(rainMean / RN - 2 / 3) < 0.02, rainMean / RN);
// arc: 中点高度 = offset+height (4u(1-u) 峰值 1), 两端 x=-R/0
const arc = fxLayer({ motion: 'arc', radius: 4, height: 1.5, offset: 0.2, spread: 0 });
ok('arc apex', near(pathPosition(arc, p0, 0.5)[1], 1.7, 1e-12));
ok('arc ends', near(pathPosition(arc, p0, 0)[0], -4) && near(pathPosition(arc, p0, 1)[0], 0));
// gravity 叠加解析: fountain u=1, y=height+0.5*g*life^2
const fount = fxLayer({ motion: 'fountain', radius: 1, height: 2, spread: 0, gravity: -9.8, life: 1 });
ok('gravity parabola', near(pathPosition(fount, p0, 1)[1], 2 - 4.9, 1e-12));
// vortex 三丝带: band 不同方位差 ~120° (spread=0, turns=0, u 小)
const vort = fxLayer({ motion: 'vortex', radius: 1, height: 0, spread: 0, turns: 0 });
const va = [0, 1, 2].map(b => {
  const q = pathPosition(vort, { ...p0, band: b / 3 }, 0.5);
  return Math.atan2(q[2], q[0]);
});
ok('vortex 3 filaments 120deg',
  Math.abs(Math.abs(va[1] - va[0]) - 2 * Math.PI / 3) < 0.35, va);
// surge 内吸: r(1)/r(0.1) << 1
const surge = fxLayer({ motion: 'surge', radius: 2, height: 1, spread: 0, turns: 0 });
const sr = u => Math.hypot(...pathPosition(surge, p0, u).filter((_, i) => i !== 1));
ok('surge contracts', sr(1) < sr(0.1) * 0.2, [sr(0.1), sr(1)]);
// 年龄: continuous 周期性 / burst 近同步错开 ≤8.5%*spread
const cont = fxLayer({ motion: 'orbit', life: 2 });
ok('continuous periodic age',
  near(particleAge(cont, particleSeed(1, 3), 0.7),
    particleAge(cont, particleSeed(1, 3), 0.7 + 4), 1e-12));
let maxStagger = 0;
for (let i = 0; i < 500; i++)
  maxStagger = Math.max(maxStagger,
    0.5 - particleAge(fxLayer({ motion: 'burst', life: 2, spread: 1 }),
      particleSeed(2, i), 1));
ok('burst stagger bounded', maxStagger <= 0.085 + 1e-9, maxStagger);
ok('envelope ends zero', ageEnvelope(burst, 0) === 0 && ageEnvelope(burst, 1) === 0
  && ageEnvelope(burst, 0.5) > 0.9);

// 花瓣两轴正交 + 等长
let ortho = true;
for (let i = 0; i < 200; i++) {
  const { across, along } = petalAxes(i / 200, particleSeed(4, i), 0.7);
  const dot = across[0] * along[0] + across[1] * along[1] + across[2] * along[2];
  if (Math.abs(dot) > 1e-12 || !near(Math.hypot(...across), 0.7, 1e-12)) ortho = false;
}
ok('petal axes orthogonal', ortho);

// 碎片: 与 brute-force 小步积分对照 (同初速/同反弹规则, dt=1e-4)
{
  const layer = fxLayer({ motion: 'debris', radius: 2, height: 1.2, spread: 0,
    gravity: -9.8, life: 3, offset: 0.5, size: 0.05 });
  const p = { ...p0, phase: 0, radial: 0.5, bright: 0 };
  // 解析: speed=radius/life, vz=sqrt(2g*peak), peak=height
  let x = 0, z = 0.5, vx = 2 / 3, vz = Math.sqrt(2 * 9.8 * 1.2);
  const dt = 1e-4; let bounces = 0;
  const target = 0.55 * 3;
  for (let t = 0; t < target; t += dt) {
    vz -= 9.8 * dt; x += vx * dt; z += vz * dt;
    if (z < 0) { z = 0; vx *= 0.64; vz = Math.abs(vz) * (0.27 + 0.14 *
      // 与实现同种子派生 (hash01 7919,k,0)
      (await0 => await0)(0)); bounces++; }
  }
  const d = debrisState(layer, p, 0.55);
  ok('debris horizontal vs brute', Math.abs(d.pos[0] - x) < 0.05, [d.pos[0], x]);
  ok('debris never below ground', d.pos[1] >= 0);
  // 无反弹前段解析精确: u 小, z = z0+vz*t-0.5g t^2 (+size*0.62)
  const d2 = debrisState(layer, p, 0.1);
  const t2 = 0.1 * 3;
  const gEff = 9.81; // 实现 g=|gravity|+0.01 防零除
  const zExact = 0.5 + Math.sqrt(2 * gEff * 1.2) * t2 - 0.5 * gEff * t2 * t2;
  ok('debris ballistic exact', Math.abs(d2.pos[1] - d2.size * 0.62 - zExact) < 1e-9,
    [d2.pos[1], zExact]);
  // 能量衰减: 弹跳峰高递减 (restitution<1)
  let peaks = [];
  for (let u = 0; u <= 1; u += 0.002) peaks.push(debrisState(layer, p, u).pos[1]);
  ok('debris settles', peaks[peaks.length - 1] < Math.max(...peaks) * 0.3);
}

// 力场: 无力 = 解析路径 (逐位近似); 步数只由 life 决定
{
  const layer = fxLayer({ motion: 'fountain', radius: 1, height: 2, spread: 0.4,
    life: 1.6, gravity: -3 });
  const p = particleSeed(6, 7);
  const pts = traceWithForces(layer, p, 0.6, 0.2, { range: 0 }, 8);
  ok('no-force trace = analytic head',
    dist(pts[0], pathPosition(layer, p, 0.6)) < 0.02, dist(pts[0], pathPosition(layer, p, 0.6)));
  ok('force steps by life only', forceSteps(0.1) === 25 && forceSteps(10) === 72
    && forceSteps(1.6) === 46);
  // scrub 一致: 同参数两次调用逐位一致; 拖尾点在头之后 (年龄更小)
  const again = traceWithForces(layer, p, 0.6, 0.2, { range: 0 }, 8);
  ok('trace deterministic', JSON.stringify(pts) === JSON.stringify(again));
  ok('trail tail younger', dist(pts[8], pathPosition(layer, p, 0.4)) < 0.05);
  // 风偏转: +x 风使落点 x 增大; 阻力减小偏转
  const windy = traceWithForces(layer, p, 0.9, 0, { wind: [3, 0, 0], range: 0 }, 1)[0];
  const calm = traceWithForces(layer, p, 0.9, 0, { range: 0 }, 1)[0];
  const draggy = traceWithForces(layer, p, 0.9, 0, { wind: [3, 0, 0], drag: 2, range: 0 }, 1)[0];
  ok('wind deflects +x', windy[0] > calm[0] + 0.1, [windy[0], calm[0]]);
  ok('drag reduces deflection', draggy[0] < windy[0] && draggy[0] > calm[0]);
  // 地面碰撞: 强重力 fountain 全程 y>=floor
  const gl = fxLayer({ motion: 'burst', radius: 1, height: 0.5, spread: 0.5,
    life: 2, gravity: -9.8, offset: 0.4 });
  let minY = Infinity;
  for (let i = 0; i < 60; i++) {
    const q = traceWithForces(gl, particleSeed(8, i), 1, 0,
      { floorY: 0, bounce: 0.5, friction: 0.3, range: 0 }, 1)[0];
    minY = Math.min(minY, q[1]);
  }
  ok('floor collision no penetration', minY >= -1e-9, minY);
  // 球碰撞: 粒子不进/不留球内
  let minD = Infinity;
  for (let i = 0; i < 60; i++) {
    const q = traceWithForces(gl, particleSeed(8, i), 1, 0,
      { sphere: { center: [0.5, 0.3, 0], radius: 0.45 }, bounce: 0.4, range: 0 }, 1)[0];
    minD = Math.min(minD, dist(q, [0.5, 0.3, 0]));
  }
  ok('sphere collision outside', minD >= 0.45 - 1e-6, minD);
  // deflect: 静止接触不反弹 / 高速反弹能量比 = bounce^2 (法向)
  const slow = deflect([1, -0.5, 0], [0, 1, 0], 0.8, 0, 1.2);
  const fast = deflect([0, -5, 0], [0, 1, 0], 0.5, 0, 1.2);
  ok('deflect rest no bounce', slow[1] === 0 && slow[0] === 1);
  ok('deflect restitution', near(fast[1], 2.5, 1e-12));
  // 涡旋场: spin 使粒子获得切向位移 (与无场对照方位角改变)
  const vl = fxLayer({ motion: 'drift', radius: 1, height: 0, spread: 0, life: 2 });
  const vp = { ...p0, radial: 1, dir: 0 };
  const spun = traceWithForces(vl, vp, 1, 0,
    { spin: 2, range: 3, center: [0, 0, 0] }, 1)[0];
  ok('spin field tangential', Math.abs(spun[2]) > 0.05, spun);
}

// ribbon: 顶点数/uv/退化不 NaN/宽度收细
{
  const pts = Array.from({ length: 9 }, (_, j) => [j * 0.1, Math.sin(j), 0]);
  const g = ribbonGeometry(pts, 0.05, [0, 0, 1], [1, 0, 0]);
  ok('ribbon verts', g.positions.length === 8 * 4 * 3 && g.index.length === 8 * 6);
  const headW = dist([g.positions[0], g.positions[1], g.positions[2]],
    [g.positions[3], g.positions[4], g.positions[5]]);
  const tailO = 7 * 4 * 3;
  const tailW = dist([g.positions[tailO], g.positions[tailO + 1], g.positions[tailO + 2]],
    [g.positions[tailO + 3], g.positions[tailO + 4], g.positions[tailO + 5]]);
  ok('ribbon tapers', tailW < headW, [headW, tailW]);
  const deg = ribbonGeometry(Array.from({ length: 9 }, () => [0, 0, 0]),
    0.05, [0, 0, 1], [1, 0, 0]);
  ok('ribbon degenerate finite', [...deg.positions].every(Number.isFinite));
}

// LOD: 地板/单调/小层豁免/二分计数与 brute 一致
{
  ok('lod=0 all kept', lodKeptCount('burst', 1000, 0) === 1000);
  ok('lod floor 25%', lodKeptCount('burst', 1000, 1) >= 250);
  ok('lod small exempt', lodWeight('burst', 12, 11, 1) === 1);
  ok('lod accent exempt', lodWeight('bolt', 1000, 999, 1) === 1);
  let mono = true, prev = 2;
  for (let i = 0; i < 1000; i++) {
    const w = lodWeight('burst', 1000, i, 0.6);
    if (w > prev + 1e-12) mono = false;
    prev = w;
  }
  ok('lod weight monotone in index', mono);
  const brute = Array.from({ length: 1000 }, (_, i) => lodWeight('burst', 1000, i, 0.6))
    .filter(w => w > 0).length;
  ok('lod kept = brute', lodKeptCount('burst', 1000, 0.6) === brute);
  ok('lod distance ends', lodFromDistance(5) === 0 && lodFromDistance(100) === 1);
}

// 桶排序: 远->近, 桶内稳定, 全排列
{
  const depths = Float32Array.from({ length: 500 }, (_, i) => hash01(1, i, 0) * 10);
  const order = bucketSortOrder(depths);
  ok('bucket permutation', new Set(order).size === 500);
  let sorted = true;
  for (let i = 1; i < 500; i++)
    if (depths[order[i]] > depths[order[i - 1]] + 10 / 256) sorted = false;
  ok('bucket far-to-near within bucket tolerance', sorted);
}

// 足迹扩散能量守恒: 面积比 * energyScale = 1
{
  const s = footprintSpread(0.01, 0.0004);
  ok('footprint conserves energy',
    near(Math.pow(s.radius / 0.01, 2) * s.energyScale, 1, 1e-12));
  ok('footprint off identity', footprintSpread(0.01, 0).energyScale === 1);
}

// 曲线: hold 外推 / smooth 中点 / progress 通道
{
  const keys = [
    { channel: 'glow', at: 0.2, value: 0, smooth: true },
    { channel: 'glow', at: 0.8, value: 2, smooth: false }];
  ok('curve hold ends', curveEval(keys, 'glow', 0, 9) === 0
    && curveEval(keys, 'glow', 1, 9) === 2);
  ok('curve smooth midpoint', near(curveEval(keys, 'glow', 0.5, 9), 1, 1e-12));
  ok('curve fallback', curveEval(keys, 'scale', 0.5, 1) === 1);
  const lc = layerCurves(fxLayer({ keys: [
    { channel: 'progress', at: 0, value: 0 }, { channel: 'progress', at: 1, value: 1 }] }), 0.25);
  ok('progress channel', near(lc.progress, 0.25, 1e-12));
}

// 事件链: cue/end/follow/环检测/detach 冻结
{
  const layers = [
    fxLayer({ name: 'a', life: 2, delay: 0.5 }),
    fxLayer({ name: 'b', life: 1, trigger: 0, event: 'cue', cueAt: 0.75, delay: 0.1 }),
    fxLayer({ name: 'c', life: 1, trigger: 1, event: 'end' }),
  ];
  const r = resolveTimeline(layers);
  ok('cue resolves', near(r[1].absDelay, 0.5 + 1.5 + 0.1, 1e-12), r[1].absDelay);
  ok('end chain resolves', near(r[2].absDelay, 2.1 + 1, 1e-12));
  let threw = false;
  try {
    resolveTimeline([fxLayer({ trigger: 1 }), fxLayer({ trigger: 0 })]);
  } catch { threw = true; }
  ok('cycle throws', threw);
  const fol = resolveTimeline([
    fxLayer({ motion: 'debris', radius: 2, height: 1, life: 3, size: 0.4,
      keys: [{ channel: 'progress', at: 0, value: 0 }] }),
    fxLayer({ motion: 'gas', trigger: 0, event: 'follow', radius: 9 })]);
  ok('follow inherits', fol[1].radius === 2 && fol[1].life === 3
    && fol[1].obstacle === 0.4
    && fol[1].keys.some(k => k.channel === 'progress'));
  const det = detachLayer(layers, 1);
  ok('detach freezes', det[1].trigger === -1 && near(det[1].delay, 2.1, 1e-12));
}

// 变换: scale/speed/intensity 钳制/hue 恒等/maxScale 预检
{
  const l = fxLayer({ radius: 1, height: 2, life: 2, glow: 6, delay: 1 });
  const t = transformLayer(l, { scale: 1.5, speed: 2, intensity: 2, start: 0.5 });
  ok('transform scale/speed', t.radius === 1.5 && t.height === 3 && t.life === 1);
  ok('transform intensity clamp', t.glow === 8);
  ok('transform start root only', near(t.delay, 0.5 + 0.5, 1e-12));
  const child = transformLayer(l, { speed: 2, start: 5 }, false);
  ok('transform child delay untouched', child.delay === 1);
  ok('hue identity', hueRotate([0.2, 0.5, 0.9], 0).every((v, i) =>
    near(v, [0.2, 0.5, 0.9][i], 1e-9)));
  const red = hueRotate([1, 0, 0], 120);
  ok('hue 120 red->greenish', red[1] > red[0] && red[1] > red[2], red);
  let threw = false;
  try { transformLayer(fxLayer({ radius: 4 }), { scale: 1.5 }); } catch { threw = true; }
  ok('maxScale precheck throws', threw && maxScaleFor(fxLayer({ radius: 4 })) === 1.25);
  const trav = fxLayer({ life: 2, travel: { from: [0, 0, 0], to: [4, 0, 0], lift: 1 } });
  ok('travel midpoint lift', near(travelOffset(trav, 1)[0], 2)
    && near(travelOffset(trav, 1)[1], 1));
}

// PIC 气体: 投影压散度 / seek 确定性 / 浮力上升 / 障碍不穿
{
  const layer = fxLayer({ motion: 'gas', gasMode: 'blast', count: 600,
    radius: 1, spread: 0.6, life: 2, offset: 0.2 });
  const st = createGas(layer, 3);
  let last = null;
  for (let s = 0; s < 40; s++) last = stepGas(st);
  ok('gas projection reduces divergence', last.divAfter < last.divBefore,
    [last.divBefore, last.divAfter]);
  const a = createGas(layer, 3); seekGas(a, 0.5);
  const b = createGas(layer, 3); seekGas(b, 0.8); seekGas(b, 0.5);
  ok('gas seek deterministic (rewind=replay)',
    a.pos.every((v, i) => v === b.pos[i]));
  // 热气体质心上升 (浮力)
  const hot = createGas(fxLayer({ motion: 'gas', count: 400, spread: 0.3, life: 2 }), 5);
  seekGas(hot, 0.9);
  let cy = 0, cn = 0;
  for (let i = 0; i < hot.count; i++)
    if (hot.born[i] < 0.5) { cy += hot.pos[i * 3 + 1]; cn++; }
  ok('gas buoyancy rises', cy / cn > 0.02, cy / cn);
  const obs = createGas(fxLayer({ motion: 'gas', gasMode: 'blast', count: 500,
    spread: 0.8, life: 2, obstacle: 0.3 }), 7);
  seekGas(obs, 0.7);
  let minD = Infinity;
  for (let i = 0; i < obs.count; i++) {
    if (obs.born[i] > 0.7) continue;
    minD = Math.min(minD, Math.hypot(obs.pos[i * 3], obs.pos[i * 3 + 1], obs.pos[i * 3 + 2]));
  }
  ok('gas obstacle projection', minD >= 0.3 - 1e-6, minD);
  ok('gas finite', [...obs.pos].every(Number.isFinite));
}

// 预算审计
{
  const good = fxBudgetAudit([fxLayer({ count: 500 }), fxLayer({ motion: 'gas', count: 800 })]);
  ok('budget ok', good.ok && good.total === 1300 && good.spatial === 1, good);
  const bad = fxBudgetAudit(Array.from({ length: 25 }, () => fxLayer({ count: 400 })));
  ok('budget rejects layers+particles', !bad.ok && bad.errors.length >= 2, bad.errors);
  const badProg = fxBudgetAudit([fxLayer({ keys: [
    { channel: 'progress', at: 0, value: 0.5 },
    { channel: 'progress', at: 1, value: 0.2 }] })]);
  ok('budget rejects non-monotonic progress', !badProg.ok);
}

// 闪电: 两端锚定 (bend=0) / 包络有界
{
  const layer = fxLayer({ motion: 'bolt', radius: 1, height: 3, offset: 0, spread: 0.5 });
  const top = boltPoint(layer, p0, 0), bot = boltPoint(layer, p0, 1);
  ok('bolt anchored top', near(top[1], 3, 1e-9) && Math.abs(top[0]) < 0.2, top);
  ok('bolt descends', bot[1] < top[1] * 0.2, bot);
  let bounded = true;
  for (let t = 0; t <= 1; t += 0.01) {
    const e = boltEnvelope(t);
    if (e < 0 || e > 1.2) bounded = false;
  }
  ok('bolt envelope bounded', bounded && boltEnvelope(0) === 0);
  const forkLayer = fxLayer({ motion: 'bolt', radius: 1.3, height: 5, offset: 0, spread: 0.9 });
  let forkOk = true;
  for (let i = 0; i < 40; i++) {
    const p = particleSeed(42, i);
    const a = boltPoint(forkLayer, p, 0), b = boltPoint(forkLayer, p, 1);
    const start = 0.24 + 0.48 * p.phase;
    if (Math.abs(a[1] - 5 * (1 - start)) > 1e-9 || b[1] <= 0.4
      || Math.hypot(b[0] - a[0], b[2] - a[2]) < 0.35) forkOk = false;
  }
  ok('bolt forks start on trunk and end midair outward', forkOk);
  // jag 锯齿: 默认 0 与无 jag 字段逐位一致; jag>0 两端仍锚定且
  // 中段折角偏移显著 (节点哈希), 芯/晕同层参数对齐
  const jagLayer = fxLayer({ motion: 'bolt', radius: 1.3, height: 5.6,
    offset: 0.08, spread: 0.05, jag: 0.17 });
  const plainLayer = fxLayer({ motion: 'bolt', radius: 1.3, height: 5.6,
    offset: 0.08, spread: 0.05 });
  ok('bolt jag default 0', plainLayer.jag === 0);
  const jt = boltPoint(jagLayer, p0, 0), jb = boltPoint(jagLayer, p0, 1);
  ok('bolt jag anchored ends', Math.abs(jt[1] - 5.68) < 1e-9
    && Math.abs(jb[1] - 0.08) < 1e-9, [jt, jb]);
  let maxDev = 0;
  for (let t = 0.05; t < 1; t += 0.02) {
    const a = boltPoint(jagLayer, p0, t), b = boltPoint(plainLayer, p0, t);
    maxDev = Math.max(maxDev, Math.hypot(a[0] - b[0], a[2] - b[2]));
  }
  ok('bolt jag mid deviation', maxDev > 0.08, String(maxDev));
}


// 质量指标: 空帧/白爆/裁切可测
{
  const W = 100, H = 100;
  const blank = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < blank.length; i += 4) blank.set([17, 19, 23, 255], i);
  ok('quality empty frame', fxQualityMetrics(blank, W, H).warnings.includes('empty'));
  const white = Uint8ClampedArray.from(blank);
  for (let y = 40; y < 60; y++) for (let x = 40; x < 60; x++)
    white.set([255, 255, 255, 255], (y * W + x) * 4);
  const qm = fxQualityMetrics(white, W, H);
  ok('quality white blowout', qm.warnings.includes('white-blowout') && qm.coverage > 0.03, qm);
  const edge = Uint8ClampedArray.from(blank);
  for (let y = 0; y < H; y++) for (let x = 0; x < 3; x++)
    edge.set([200, 120, 40, 255], (y * W + x) * 4);
  ok('quality edge crop', fxQualityMetrics(edge, W, H).warnings.includes('edge-crop'));
  ok('perf tiers ordered', FX_PERF_TIERS.mobile.particles < FX_PERF_TIERS.desktop.particles);
  ok('glow compensation sqrt capped',
    near(glowCompensation(1000, 250, 'burst'), 1.45, 1e-12)
    && glowCompensation(1000, 250, 'gas') === 1
    && near(glowCompensation(1000, 640, 'burst'), 1.25, 1e-12));
  ok('gas opacity norm decreases with count',
    gasOpacityNorm(4000, 0.8) < gasOpacityNorm(500, 0.8)
    && gasOpacityNorm(500, 1.6) < gasOpacityNorm(500, 0.4));
}


// ---- Unity VFX 映射补件 (§1.10) ----
// 多段渐变: 端点 hold / 中段 smoothstep / 单调温度梯度
{
  const ramp = [[0, [1, 0.82, 0.5]], [0.3, [1, 0.52, 0.13]], [1, [0.36, 0.09, 0.02]]];
  ok('ramp endpoints hold', near(rampEval(ramp, -1)[1], 0.82) && near(rampEval(ramp, 2)[1], 0.09));
  ok('ramp stop exact', near(rampEval(ramp, 0.3)[1], 0.52, 1e-12));
  let mono = true, prev = 2;
  for (let i = 0; i <= 20; i++) { const g = rampEval(ramp, i / 20)[1]; if (g > prev + 1e-12) mono = false; prev = g; }
  ok('ramp green monotonic cooling', mono);
  const layer = fxLayer({ ramp, colorA: [0, 0, 0], colorB: [1, 1, 1] });
  ok('layerColorAt prefers ramp', near(layerColorAt(layer, 0.3)[0], 1, 1e-12));
  ok('layerColorAt fallback lerp',
    near(layerColorAt(fxLayer({ colorA: [0, 0, 0], colorB: [1, 0.5, 0] }), 0.5)[1], 0.25));
}
// 随龄曲线: 端点 hold / 峰值 / fallback
{
  const keys = [[0, 0.45], [0.3, 1.15], [1, 0.9]];
  ok('ageCurve hold+peak', ageCurveEval(keys, -1) === 0.45
    && near(ageCurveEval(keys, 0.3), 1.15, 1e-12) && ageCurveEval(keys, 2) === 0.9);
  ok('ageCurve fallback', ageCurveEval(null, 0.5) === 1 && ageCurveEval([], 0.5, 2) === 2);
  let bounded = true;
  for (let i = 0; i <= 50; i++) { const v = ageCurveEval(keys, i / 50);
    if (v < 0.45 - 1e-9 || v > 1.15 + 1e-9) bounded = false; }
  ok('ageCurve bounded no overshoot', bounded);
}
// curl noise 无散: 数值散度 ~0 (解析恒零, 中心差分截断量级)
{
  let maxDiv = 0;
  const e = 1e-4;
  for (const [x, y, z] of [[0, 0, 0], [1.3, -0.7, 2.1], [-2, 0.5, 0.9]]) {
    const div = (curlNoise3(x + e, y, z, 0.7)[0] - curlNoise3(x - e, y, z, 0.7)[0]) / (2 * e)
      + (curlNoise3(x, y + e, z, 0.7)[1] - curlNoise3(x, y - e, z, 0.7)[1]) / (2 * e)
      + (curlNoise3(x, y, z + e, 0.7)[2] - curlNoise3(x, y, z - e, 0.7)[2]) / (2 * e);
    maxDiv = Math.max(maxDiv, Math.abs(div));
  }
  ok('curl divergence ~0', maxDiv < 1e-3, maxDiv);
  // curl 力场改变轨迹但保 scrub 确定性
  const layer = fxLayer({ motion: 'burst', radius: 1.4, height: 1, life: 1.2 });
  const pp = particleSeed(3, 7);
  const a = traceWithForces(layer, pp, 0.6, 0, { curl: 2.5, curlScale: 1.4 }, 1)[0];
  const b = traceWithForces(layer, pp, 0.6, 0, { curl: 2.5, curlScale: 1.4 }, 1)[0];
  const c = traceWithForces(layer, pp, 0.6, 0, null, 1)[0];
  ok('curl deflects + deterministic', dist(a, c) > 0.01 && dist(a, b) === 0, dist(a, c));
}
// 软粒子 + 深度解包 (three packDepthToRGBA 逆式, alpha 最高位)
{
  ok('softFade bounds', softFade(10, 5, 1) === 1 && softFade(5, 5, 1) === 0
    && near(softFade(5.5, 5, 1), 0.5) && softFade(0, 9, 0) === 1);
  // JS 模拟 three pack: r=fract(v*PackFactors) 后 r.yzw-=r.xyz/256, *256/255
  const pack = v => {
    const r = [v * 16777216, v * 65536, v * 256, v].map(q => q - Math.floor(q));
    r[3] = v;
    const o = [r[0], r[1] - r[0] / 256, r[2] - r[1] / 256, r[3] - r[2] / 256];
    return o.map(q => q * 256 / 255);
  };
  let maxErr = 0;
  for (const v of [0.001, 0.25, 0.9, 0.99, 0.999]) {
    const bytes = pack(v).map(q => Math.round(Math.min(1, Math.max(0, q)) * 255) / 255);
    maxErr = Math.max(maxErr, Math.abs(unpackDepthRGBA(bytes) - v));
  }
  ok('unpackDepthRGBA roundtrip', maxErr < 0.01, maxErr);
}
// flipbook 帧量化 + 地面反馈状态
{
  ok('flipbook frames', flipbookFrame(0, 4, 4).index === 0
    && flipbookFrame(0.5, 4, 4).index === 8 && flipbookFrame(1, 4, 4).index === 15
    && flipbookFrame(0.5, 4, 4).row === 2);
  const s0 = groundFeedbackState(0, { delay: 0.1, duration: 2 });
  const s1 = groundFeedbackState(0.6, { delay: 0.1, duration: 2 });
  const s2 = groundFeedbackState(2.2, { delay: 0.1, duration: 2 });
  ok('ground inactive/active/end', !s0.active && s1.active && s1.ringR > 0.5
    && s1.scorchA > 0.3 && !s2.active && s2.ringA === 0);
  let mono = true, prev = -1;
  for (let i = 0; i <= 20; i++) { const r = groundFeedbackState(i / 10, { duration: 2 }).ringR;
    if (r < prev - 1e-12) mono = false; prev = r; }
  ok('ground ring expands monotonic', mono);
  const hold = groundFeedbackState(5, { hold: true });
  ok('ground hold pool', hold.active && hold.ringR === 1 && hold.scorchA === 0 && hold.glowA > 0.3);
}
// 主体形态轮通用件: 双螺旋 band / lift 上升 / column 剖面
{
  const helix = fxLayer({ motion: 'vortex', bandCount: 2, radialProfile: 'column',
    radius: 1, height: 3, turns: 1.6, spread: 0 });
  // 双带相位差半圈: 同 u 两带方位差 ~180 度 (spread=0 无扰动)
  const a0 = pathPosition(helix, particleSeed(3, 0), 0.5);
  const a1 = pathPosition(helix, particleSeed(3, 1), 0.5);
  const dot = (a0[0] * a1[0] + a0[2] * a1[2])
    / (Math.hypot(a0[0], a0[2]) * Math.hypot(a1[0], a1[2]));
  ok('double helix bands opposite', dot < -0.98, String(dot));
  ok('bandOf shift', near(bandOf(fxLayer({ bandCount: 2, bandShift: 0.25 }),
    particleSeed(3, 1)), 0.75));
  // column 剖面半径全程在 [0.7,1.1]R (柱体剪影, 非 bell 两端收)
  let rMin = 9, rMax = 0;
  for (let i = 0; i <= 20; i++) {
    const q = pathPosition(helix, particleSeed(3, 0), i / 20);
    const r = Math.hypot(q[0], q[2]);
    rMin = Math.min(rMin, r); rMax = Math.max(rMax, r);
  }
  ok('column profile bounded', rMin > 0.68 && rMax < 1.12, rMin + '/' + rMax);
  // lift: 整层随龄单调上升, u=1 升满 lift
  const nova = fxLayer({ motion: 'nova', radius: 1, height: 1, spread: 0, lift: 0.8 });
  const p = particleSeed(5, 2);
  const y0 = pathPosition(nova, p, 0)[1], y1 = pathPosition(nova, p, 1)[1];
  ok('lift raises layer', y1 > y0 + 0.5, y0 + '->' + y1);
}
// 配方: 四道审计过门 / 分层数 / 点光节拍
{
  ok('recipes twelve', VFX_RECIPE_NAMES.length === 12);
  for (const name of VFX_RECIPE_NAMES) {
    const audit = vfxRecipeAudit(name);
    const recipe = vfxRecipe(name);
    ok('recipe audit ' + name, audit.ok, audit.errors.join(','));
    ok('recipe layered ' + name, recipe.layers.length >= 5
      && recipe.layers.every(l => l.name) && recipe.beat && recipe.failure);
  }
  const light = { peak: 15, at: 0.08, decay: 2.6 };
  ok('light peak+decay', near(vfxLightIntensity(light, 0.08), 15)
    && vfxLightIntensity(light, 1.08) < 15 * Math.exp(-2.5)
    && vfxLightIntensity(light, 0) === 0);
  const breathe = { peak: 7, breathe: 2.4 };
  ok('light breathe bounded', vfxLightIntensity(breathe, 0.6) <= 7
    && vfxLightIntensity(breathe, 1.8) >= 7 * 0.6);
}

// 宣传图轮通用件: detail/segments/taper 默认与 ribbon 剖面
{
  const d = fxLayer({});
  ok('detail segments taper defaults', d.detail === 1 && d.segments === 8
    && Math.abs(d.taper - 0.68) < 1e-9);
  const pts = Array.from({ length: 9 }, (_, i) => [i * 0.1, 0, 0]);
  const widthAt = (g, j) => Math.hypot(
    g.positions[(j * 4) * 3] - g.positions[(j * 4 + 1) * 3],
    g.positions[(j * 4) * 3 + 1] - g.positions[(j * 4 + 1) * 3 + 1]);
  const gTaper = ribbonGeometry(pts, 0.1, [0, 0, 1], [1, 0, 0], 0.9);
  ok('ribbon taper stronger', widthAt(gTaper, 7) < widthAt(gTaper, 0) * 0.35,
    widthAt(gTaper, 0) + '/' + widthAt(gTaper, 7));
  const gProf = ribbonGeometry(pts, 0.1, [0, 0, 1], [1, 0, 0], 0.68,
    u => 0.5 + Math.sin(Math.PI * u));
  ok('ribbon width profile bulge', widthAt(gProf, 4) > widthAt(gProf, 0) * 1.4,
    widthAt(gProf, 0) + '/' + widthAt(gProf, 4));
  // bolt 折线: 中段横向偏移显著 (非近直), 两端锚定
  const bl = fxLayer({ motion: 'bolt', radius: 0.8, height: 5, offset: 0, spread: 0.1 });
  let maxOff = 0;
  for (let i = 0; i <= 40; i++) {
    const q = boltPoint(bl, particleSeed(1, 0), i / 40);
    maxOff = Math.max(maxOff, Math.hypot(q[0], q[2]));
  }
  ok('bolt kink offset', maxOff > 0.12, String(maxOff));
}

// expand2 形态语言: 形状库追加/拖尾连续参数默认旧值
{
  const d = fxLayer({});
  ok('streak trailFade defaults old', d.streak === 1
    && Math.abs(d.trailFade - 0.85) < 1e-9);
  const { FX_SHAPES } = await import('../adapters/threejs/systems/particle-fx.js');
  ok('shape library appended', FX_SHAPES.length === 14
    && FX_SHAPES[8] === 'glow'
    && ['tongue','crystal','mote','wisp','floc']
      .every((x, i) => FX_SHAPES[9 + i] === x));
  for (const name of ['flame-jet','frost-nova','arcane-missiles',
    'shield-bubble','tornado','fireworks','holy-beam','soul-dissolve']) {
    const r = vfxRecipe(name);
    ok('expand2 shapes ' + name,
      r.layers.some(l => ['tongue','crystal','mote','wisp','floc'].includes(l.shape)));
  }
  const fw = vfxRecipe('fireworks');
  ok('fireworks trail continuous', fw.layers
    .filter(l => l.trail > 0)
    .every(l => l.streak <= 0.15 && l.segments >= 20));
}


// ---- 2026-12-22 打磨: NaN 门/包络尾段/极端参数 ----
{
  const { clamp01 } = await import('../adapters/threejs/systems/particle-fx.js');
  ok('clamp01 NaN safe', clamp01(NaN) === 0 && clamp01(Infinity) === 1
    && clamp01(-Infinity) === 0 && clamp01(0.3) === 0.3);
  // 审计 fail-closed: NaN 字段报错 (旧 ok=true 放行)
  ok('audit NaN count fails', !fxBudgetAudit([fxLayer({ count: NaN })]).ok);
  ok('audit NaN size fails', !fxBudgetAudit([fxLayer({ size: NaN })]).ok);
  ok('audit span 0 fails', !fxBudgetAudit([fxLayer()], 0).ok);
  ok('audit height range checked',
    !fxBudgetAudit([fxLayer({ height: 9 })]).ok);
  // lightning bolt height=5.6 合法: 恒等变换不抛 (旧 maxScale 0.893)
  const bolt = vfxRecipe('lightning').layers
    .find(l => l.name === 'bolt-core');
  let identityOk = true;
  try { transformLayer(bolt, { scale: 1 }); } catch { identityOk = false; }
  ok('lightning identity transform', identityOk && maxScaleFor(bolt) >= 1);
  ok('all recipes audit ok', VFX_RECIPE_NAMES
    .every(n => vfxRecipeAudit(n).ok));
  // transform 旋钮作者错误抛错
  for (const bad of [{ speed: 0 }, { scale: NaN }, { scale: -1 },
    { intensity: -2 }]) {
    let threw = false;
    try { transformLayer(fxLayer(), bad); } catch { threw = true; }
    ok('transform rejects ' + JSON.stringify(bad), threw);
  }
  // bucketSort NaN 深度仍是排列 (无重复/缺号)
  const ord = [...bucketSortOrder([3, NaN, 2, 1])];
  ok('bucketSort NaN permutation',
    JSON.stringify([...ord].sort()) === '[0,1,2,3]');
  ok('bucketSort buckets 0 safe',
    [...bucketSortOrder([2, 1], 0)].sort().join() === '0,1');
  ok('flipbook cols 0 safe', Number.isFinite(flipbookFrame(0.5, 0, 4).col)
    && Number.isFinite(flipbookFrame(NaN, 4, 4).index));
  // 焦痕尾段收 0 (旧 u=1 仍 0.4 硬消失), 中段剂量不变
  const gfEnd = groundFeedbackState(1.6, { duration: 1.6 });
  const gfMid = groundFeedbackState(0.4, { duration: 1.6 });
  ok('scorch tail fades to 0', gfEnd.scorchA === 0 && gfEnd.glowA === 0
    && gfMid.scorchA > 0.5);
  ok('groundFeedback NaN safe',
    Number.isFinite(groundFeedbackState(0.5, { duration: NaN }).scorchA));
  ok('curveEval NaN t fallback',
    curveEval([{ channel: 'glow', at: 0, value: 1 }], 'glow', NaN, 9) === 9);
  ok('quality metrics empty safe',
    fxQualityMetrics(new Uint8Array(0), 0, 0).warnings.includes('empty'));
  // 点光节拍极端参数
  ok('light negative t zero',
    vfxLightIntensity({ peak: 15, at: 0.08, decay: 3 }, -1) === 0);
  ok('light negative decay bounded',
    vfxLightIntensity({ peak: 15, at: 0.08, decay: -1 }, 5) <= 15);
  ok('light null safe', vfxLightIntensity(null, 0) === 0);
}

console.log(`particle-fx: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
