// forms/tree @approx recipe 驱动阔叶树:四级枝序(干→骨干枝→分叉→梢)+黄金角叶序
// +冠形剖面函数+枝领膨大+地表根+冠层体素 AO+秋色进程+嵌套子集结构 LOD。
// 原理吸收自 ProcThreeTree v2.9.0(MIT,见 forms/tree.md 溯源),代码原创重写,
// 未复制其源码/预设数据。纯函数核(treeRecipe/branchPlan/leafPlan/canopyAO/
// lodPlan/auditTree)不依赖 THREE 可单测;makeTree 由调用方注入 THREE。
// 与 forms/pine(针叶层塔)、forms/palm(复叶)、systems/vegetation-system
// (七类低模形体件)分工:本件是参数化阔叶乔木,树种=recipe 参数组合非预设表。

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const GOLDEN = 2.399963229728653; // 黄金角 rad,叶序/枝序方位去相关

// 独立种子流:每条骨干枝按 (seed, index) 派生 RNG,增减枝数不移动已有枝
// (生长稳定性:新芽打开时旧枝不动);叶流与木流分离,改叶密度不动骨架。
function streamRng(seed, stream) {
  let s = (Math.imul(seed | 0, 2654435761) ^ Math.imul(stream | 0, 40503)) >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const hash01 = (n) => {
  let x = Math.imul(n | 0, 374761393);
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

export const TREE_CROWNS = ['round', 'oval', 'umbrella', 'weeping'];
export const TREE_HABITS = ['natural', 'sapling', 'old', 'windswept'];

// recipe 归一化:长度除 height 外皆相对量(以 10m 标本为基准的无量纲参数),
// 全部 clamp 到可生成带,非法输入回落默认而非 NaN 扩散。
export function treeRecipe(input = {}) {
  const num = (v, d, a, b) => clamp(Number.isFinite(+v) ? +v : d, a, b);
  const p = {
    seed: Math.floor(num(input.seed, 7, 0, 1e9)),
    height: num(input.height, 9, 1.5, 40), // m
    trunkRadius: num(input.trunkRadius, 0.34, 0.06, 1.6), // m @10m 基准,随 height 缩放
    crownStart: num(input.crownStart, 0.3, 0.05, 0.85), // 首枝高/树高
    spread: num(input.spread, 0.52, 0.08, 1.1), // 冠幅半径/树高
    lift: num(input.lift, 0.46, 0, 1), // 枝上扬
    droop: num(input.droop, 0.14, 0, 1), // 梢下垂
    bend: num(input.bend, 0.4, 0, 1.5), // 主干弯曲
    flare: num(input.flare, 0.6, 0, 2), // 根颈膨大
    surfaceRoots: num(input.surfaceRoots, 0.5, 0, 1),
    irregularity: num(input.irregularity, 0.5, 0, 1),
    branches: Math.round(num(input.branches, 17, 3, 64)), // 骨干枝数
    forks: Math.round(num(input.forks, 6, 1, 14)), // 每骨干枝分叉数
    shoots: Math.round(num(input.shoots, 5, 1, 12)), // 每分叉梢数
    leafSize: num(input.leafSize, 0.3, 0.05, 0.8), // m @10m 基准
    density: num(input.density, 1, 0, 2.5), // 叶量倍率
    autumn: num(input.autumn, 0, 0, 1), // 秋色进程
    detail: num(input.detail, 1, 0.15, 1), // 几何细分倍率
    crown: TREE_CROWNS.includes(input.crown) ? input.crown : 'round',
    habit: TREE_HABITS.includes(input.habit) ? input.habit : 'natural',
    leafColor: input.leafColor ?? 0x4e752d,
    tipColor: input.tipColor ?? 0xbdda58,
    barkColor: input.barkColor ?? 0x796955,
    lateColor: input.lateColor ?? 0xb84a1e, // 秋色晚期色
  };
  // habit=同一 recipe 的年龄/生境变换(参数空间平移,非另写生成器)
  if (p.habit === 'sapling') {
    p.height *= 0.55; p.trunkRadius *= 0.42; p.bend *= 0.5; p.spread *= 0.7;
    p.flare *= 0.4; p.lift = Math.min(1, p.lift + 0.16);
    p.branches = Math.max(5, Math.round(p.branches * 0.6));
    p.forks = Math.max(2, p.forks - 2); p.leafSize *= 1.15;
  } else if (p.habit === 'old') {
    p.trunkRadius *= 1.45; p.spread *= 1.14; p.bend *= 1.35; p.flare *= 1.35;
    p.density *= 0.78; p.irregularity = Math.max(0.8, p.irregularity);
  } else if (p.habit === 'windswept') {
    p.bend += 0.55; p.lift *= 0.66; p.irregularity = Math.min(1, p.irregularity * 1.3);
  }
  return p;
}

// 冠形剖面:u=枝在冠层内的相对高度(0 底 1 顶)→ 水平伸展倍率。
// 树种身份主要由剖面形状+lift/droop 决定,而非逐种写死几何。
export function crownProfile(u, crown = 'round') {
  u = clamp(u, 0, 1);
  switch (crown) {
    case 'oval': return Math.pow(1 - u, 0.52) * (0.55 + 0.5 * Math.sin(Math.PI * u));
    case 'umbrella': return 1 - 0.42 * u;
    case 'weeping': return 1 - 0.55 * u;
    default: return Math.pow(1 - u, 0.42) * (0.82 + 0.3 * Math.sin(Math.PI * u)); // round
  }
}

const v3 = (x, y, z) => [x, y, z];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scaleV = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return scaleV(a, 1 / l); };
const radial = (a) => [Math.cos(a), 0, Math.sin(a)];
// 沿折线按 t 取点(枝的附着点采样,附着图真实记录而非最近邻猜测)
export function samplePath(points, t) {
  const x = clamp(t, 0, 1) * (points.length - 1);
  const i = Math.min(points.length - 2, Math.floor(x));
  return add(points[i], scaleV(
    [points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1], points[i + 1][2] - points[i][2]],
    x - i));
}

// 一根枝的中心线:起点+位移+拱高(arch 正=上拱/负=下垂)+侧向粗糙弯曲,
// 端点钉死(附着点不漂移),中段平滑。level 0 干 / 1 骨干 / 2 分叉 / 3 梢。
function limbPath(origin, delta, arch, rough, rng, segments) {
  const L = len(delta);
  const phase = rng() * Math.PI * 2;
  const lat = norm([delta[2], 0, -delta[0]]);
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = add(origin, scaleV(delta, t));
    p[1] += L * arch * Math.sin(t * Math.PI);
    const wob = Math.sin(5 * t + phase) - Math.sin(phase);
    const q = add(p, scaleV(lat, L * rough * wob * 0.6));
    q[0] += (rng() * 2 - 1) * L * rough * 0.3;
    q[1] += (rng() * 2 - 1) * L * rough * 0.18;
    q[2] += (rng() * 2 - 1) * L * rough * 0.3;
    pts.push(q);
  }
  pts[0] = [...origin];
  pts[segments] = add(origin, delta);
  pts[segments][1] += 0; // 终点钉死:拱高只作用中段
  for (let i = 1; i < segments; i++) {
    pts[i] = add(scaleV(pts[i], 0.5),
      scaleV(add(pts[i - 1], pts[i + 1]), 0.25));
  }
  pts[0] = [...origin];
  return pts;
}

// 骨架计划(纯数据):干/根/骨干枝/分叉/梢的中心线+半径+层级。
// 半径按 Murray 式标度递减:子枝半径 = 父半径×(0.46−0.26v) 量级,
// 保证逐级变细(单测锁单调),枝基另加 collar 膨大在几何层做。
export function branchPlan(input = {}) {
  const p = treeRecipe(input);
  const h = p.height, sc = h / 10;
  const trunkR = p.trunkRadius * sc;
  const rng0 = streamRng(p.seed, 1);
  const lean = p.habit === 'windswept' ? 0.16 : 0.03 * p.bend;
  const trunkTop = v3(h * lean, h * 0.97, 0);
  const trunk = limbPath(v3(0, 0, 0), trunkTop, 0, 0.012 + 0.02 * p.bend, rng0, 14);
  // 主干 S 弯:中段反弯、梢部归倾斜向(根锚定)
  for (let i = 1; i < trunk.length; i++) {
    const t = i / (trunk.length - 1);
    trunk[i][0] += h * 0.018 * p.bend * Math.sin(t * Math.PI * 1.6) * t;
    trunk[i][2] += h * 0.012 * p.bend * Math.sin(t * Math.PI * 1.3 + 1.7) * t;
  }
  const limbs = [{ points: trunk, radius: trunkR, level: 0, endRatio: 0.06 }];
  // 地表根:放射根趾,入地收细;数量/长度随 surfaceRoots
  const rootCount = Math.round(5 + 6 * p.surfaceRoots);
  for (let i = 0; i < rootCount; i++) {
    const rng = streamRng(p.seed, 100 + i);
    const a = i * GOLDEN + (rng() - 0.5) * 0.5;
    const reach = trunkR * (2.2 + 3.2 * p.surfaceRoots) * (0.8 + 0.5 * rng());
    const base = samplePath(trunk, 0.012);
    const delta = add(scaleV(radial(a), reach), v3(0, -trunkR * 0.9, 0));
    limbs.push({
      points: limbPath(base, delta, 0.05, 0.03, rng, 6),
      radius: trunkR * (0.3 + 0.16 * p.flare), level: 1, endRatio: 0.25, root: true,
    });
  }
  const offset = rng0() * Math.PI * 2;
  const scaffolds = [];
  for (let i = 0; i < p.branches; i++) {
    const rng = streamRng(p.seed, 1000 + i); // 独立流:枝数变化不移动旧枝
    const u = (i + 0.5) / p.branches; // 冠层内相对高度(确定性,不吃 rng)
    const a = i * GOLDEN + offset + (rng() * 2 - 1) * 0.3 * p.irregularity;
    const t = p.crownStart + (0.985 - p.crownStart) * u;
    const base = samplePath(trunk, t);
    const profile = crownProfile(u, p.crown);
    const reach = h * p.spread * profile * (0.88 + 0.24 * p.irregularity * (rng() * 2 - 1));
    let rise = (h - base[1]) * (p.lift * (0.55 + 0.4 * u) + 0.1 * u);
    if (p.crown === 'umbrella') rise = (h * 0.9 - base[1]) * (0.75 + 0.3 * p.lift);
    if (p.crown === 'weeping') rise *= 0.8;
    rise += h * 0.03 * (rng() * 2 - 1);
    const delta = add(scaleV(radial(a), reach * 0.78), v3(0, rise * 0.85, 0));
    if (p.habit === 'windswept') delta[0] += reach * 0.42; // 背风偏冠
    const radius = trunkR * (0.5 - 0.4 * u) * (0.9 + 0.2 * rng());
    const arch = (p.crown === 'weeping' ? 0.16 : 0.02) - 0.1 * p.droop * (1 - u)
      + 0.05 * (rng() * 2 - 1);
    const main = limbPath(base, delta, arch, 0.035, rng, 10);
    limbs.push({ points: main, radius, level: 1, endRatio: 0.12 });
    const scaffold = { index: i, u, azimuth: a, base, main, radius, forks: [] };
    const mainLen = len(delta);
    for (let f = 0; f < p.forks; f++) {
      const v = (f + 0.6) / p.forks;
      const anchor = samplePath(main, 0.22 + 0.76 * v);
      // 末叉延续父轴,其余左右交替分出(分叉平面逐级转,防平面扇)
      const phi = a + (f === p.forks - 1 ? (rng() * 2 - 1) * 0.15
        : (f % 2 ? 1 : -1) * (0.35 + (1 - v) * 0.95 + 0.3 * rng()));
      const ext = Math.max(h * 0.045, mainLen * (0.24 + 0.16 * (1 - v))) * (0.9 + 0.25 * rng());
      const fDelta = add(scaleV(radial(phi), ext * 0.85),
        v3(0, ext * (0.35 + 0.55 * p.lift - 0.5 * p.droop) * (0.7 + 0.6 * rng()), 0));
      if (p.habit === 'windswept') fDelta[0] += ext * 0.35;
      const fRadius = radius * (0.48 - 0.26 * v);
      const fork = limbPath(anchor, fDelta, -0.03 + 0.08 * (rng() * 2 - 1), 0.05, rng, 6);
      limbs.push({ points: fork, radius: fRadius, level: 2, endRatio: 0.15 });
      const forkRec = { anchor, points: fork, radius: fRadius, shoots: [] };
      for (let m = 0; m < p.shoots; m++) {
        const q = (m + 0.85) / p.shoots;
        const origin = samplePath(fork, q);
        const heading = phi + (m === p.shoots - 1 ? (rng() * 2 - 1) * 0.15
          : (m % 2 ? 1 : -1) * (0.7 + 0.7 * rng()));
        const sLen = (0.03 * h + 0.3 * ext) * (0.75 + 0.5 * rng());
        let sDelta = add(scaleV(radial(heading), sLen),
          v3(0, sLen * (0.45 + 0.6 * rng() - 1.5 * p.droop), 0));
        if (p.crown === 'weeping') {
          sDelta = add(scaleV(radial(heading), sLen * 0.45),
            v3(0, -Math.min(origin[1] * 0.85, sLen * (1.2 + p.droop)), 0));
        }
        if (p.habit === 'windswept') sDelta[0] += sLen * 0.4;
        const sRadius = Math.max(0.004 * sc, fRadius * 0.32);
        const shoot = limbPath(origin, sDelta,
          p.crown === 'weeping' ? 0.03 : 0.1, 0.06, rng, 4);
        limbs.push({ points: shoot, radius: sRadius, level: 3, endRatio: 0.4 });
        forkRec.shoots.push({ origin, points: shoot, radius: sRadius });
      }
      scaffold.forks.push(forkRec);
    }
    scaffolds.push(scaffold);
  }
  return { recipe: p, trunk, limbs, scaffolds };
}

// 叶计划:叶卡沿梢分布(梢是叶的载体,非冠内随机撒点——叶不脱离枝)。
// 每叶带 lodRank(黄金比分数序列):LOD 抽稀取 rank<keep 的嵌套子集,
// 低档叶集⊂高档叶集,切换不跳位;autumnOnset 由曝光(高+外+斑块噪声)决定,
// 秋色自外上向内下推进,同 seed 同进程。
export function leafPlan(input = {}, plan = null) {
  const bp = plan ?? branchPlan(input);
  const p = bp.recipe, h = p.height, sc = h / 10;
  const leaves = [];
  const perShoot = Math.max(0, Math.round(22 * p.density));
  let idx = 0;
  for (const s of bp.scaffolds) {
    for (const f of s.forks) {
      for (const sh of f.shoots) {
        const rng = streamRng(p.seed, 500000 + idx);
        for (let k = 0; k < perShoot; k++) {
          const t = 0.25 + 0.75 * ((k + rng()) / Math.max(1, perShoot));
          const base = samplePath(sh.points, t);
          const a = rng() * Math.PI * 2;
          const tilt = 0.5 + rng() * 0.9 - p.droop * 0.8;
          const dir = norm(add(scaleV(radial(a), Math.cos(tilt)), v3(0, Math.sin(tilt), 0)));
          const size = p.leafSize * sc * (0.8 + 0.5 * rng()) * (0.85 + 0.3 * t);
          const outer = clamp(Math.hypot(base[0], base[2]) / Math.max(0.01, h * p.spread), 0, 1);
          const high = clamp((base[1] / h - p.crownStart) / (1 - p.crownStart), 0, 1);
          const patch = hash01(Math.round(base[0] * 3.1) * 73856093
            ^ Math.round(base[1] * 2.7) * 19349663 ^ Math.round(base[2] * 3.3) * 83492791 ^ p.seed);
          const exposure = 0.34 * high + 0.24 * outer + 0.42 * patch;
          leaves.push({
            base, dir, size, roll: rng() * Math.PI * 2,
            shade: 0.72 + 0.45 * rng(), tipMix: rng(),
            autumnOnset: clamp(0.95 - exposure, 0.05, 0.9),
            lodRank: (idx * 0.61803398875 + k * 0.754877666) % 1,
          });
        }
        idx++;
      }
    }
  }
  return leaves;
}

// 冠层体素 AO:叶密度入粗体素场,自上而下传播衰减(上方叶遮下方),
// ao=0.16+0.84·exp(−k·密度);冠内暗、外层亮,替逐叶随机压暗的盐椒感。
export function canopyAO(points, height, { cells = 24, strength = 1.15 } = {}) {
  const N = cells, vox = new Float32Array(N * N * N);
  const cell = (v, shift) => clamp(Math.floor(((v / height + shift) * N) / 1.8), 0, N - 1);
  const index = (pt) => cell(pt[0], 0.9) + N * cell(pt[2], 0.9) + N * N * cell(pt[1], 0.05);
  for (const pt of points) vox[index(pt)] += 1;
  const normK = strength * 26 / Math.max(1, points.length) * 60;
  for (let y = N - 2; y >= 0; y--) {
    for (let z = 1; z < N - 1; z++) {
      for (let x = 1; x < N - 1; x++) {
        const i = x + z * N + y * N * N, j = i + N * N;
        vox[i] += 0.82 * (vox[j] * 0.42
          + 0.145 * (vox[j - 1] + vox[j + 1] + vox[j - N] + vox[j + N]));
      }
    }
  }
  return points.map((pt) => 0.16 + 0.84 * Math.exp(-vox[index(pt)] * normK * 0.02));
}

// 结构 LOD 计划:factor=目标三角保留比。木部按层级降段数/边数(细梢先消失、
// 骨架保留),叶按嵌套子集抽稀并放大补偿投影面积(keep^−0.43,封顶防叶卡
// 冲出冠外)。纯计划函数:几何层按此重建,不做通用网格简化。
export function lodPlan(input = {}, factor = 1) {
  const p = treeRecipe(input);
  const f = clamp(factor, 0.004, 1);
  const step = Math.sqrt(f);
  const keep = Math.min(1, Math.pow(f, 0.62) * 1.35);
  return {
    factor: f,
    leafKeep: keep,
    leafScale: Math.min(2.4, Math.pow(Math.max(keep, 1e-4), -0.43)),
    shootVisible: f >= 0.03,
    woodSeg: [Math.max(5, Math.round(14 * step)), Math.max(3, Math.round(10 * step)),
      Math.max(2, Math.round(6 * step)), Math.max(1, Math.round(4 * step))],
    woodSides: [Math.max(6, Math.round(20 * step)), Math.max(5, Math.round(12 * step)),
      Math.max(4, Math.round(8 * step)), 4],
    detail: p.detail,
  };
}

// 审计:骨架/叶计划的可测不变量(机械门判错,不判优)
export function auditTree(input = {}) {
  const bp = branchPlan(input);
  const leaves = leafPlan(input, bp);
  const p = bp.recipe;
  let taperOk = true, maxR = 0, crownR = 0, topY = 0;
  for (const s of bp.scaffolds) {
    if (s.radius >= bp.limbs[0].radius) taperOk = false;
    for (const f of s.forks) {
      if (f.radius >= s.radius) taperOk = false;
      for (const sh of f.shoots) if (sh.radius > f.radius) taperOk = false;
    }
  }
  for (const l of leaves) {
    crownR = Math.max(crownR, Math.hypot(l.base[0], l.base[2]));
    topY = Math.max(topY, l.base[1]);
  }
  maxR = bp.limbs[0].radius;
  const autumnFrac = leaves.length
    ? leaves.filter((l) => p.autumn > l.autumnOnset).length / leaves.length : 0;
  return {
    branches: bp.scaffolds.length, limbs: bp.limbs.length, leaves: leaves.length,
    taperOk, trunkRadius: maxR, crownRadius: crownR, crownTop: topY,
    crownAspect: crownR / Math.max(0.01, topY), autumnFrac,
    heightRatio: topY / p.height,
  };
}

// ---- THREE 几何层(注入式) ----
// 枝管放样:平行移动标架(轴向投影传输,过竖直弯不翻转),半径剖面
// r(t)=r0·(end+(1−end)(1−t)^0.85),枝基 collar 膨大 exp 衰减(枝领),
// 干基 flare+纵脊调制,顶点色烘基部 AO/苔绿/脊亮沟暗。
function tubeInto(THREE, acc, points, radius, sides, endRatio, colorFn, flareAmt = 0) {
  const seg = points.length - 1;
  let axis = new THREE.Vector3(1, 0, 0);
  const P = points.map((q) => new THREE.Vector3(q[0], q[1], q[2]));
  const start = acc.pos.length / 3;
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const dir = P[Math.min(i + 1, seg)].clone().sub(P[Math.max(0, i - 1)]).normalize();
    if (Math.abs(axis.dot(dir)) > 0.97) axis.set(0, 0, 1);
    axis.addScaledVector(dir, -axis.dot(dir)).normalize();
    const other = new THREE.Vector3().crossVectors(dir, axis);
    const collar = 1 + 0.3 * Math.exp(-t * 9);
    let rad = radius * collar * (endRatio + (1 - endRatio) * Math.pow(1 - t, 0.85));
    rad *= 1 + flareAmt * Math.exp(-t * 14);
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const ridge = 1 + 0.045 * Math.sin(9 * a + 4 * t) + 0.03 * Math.sin(5 * a - 3 * t);
      const n = axis.clone().multiplyScalar(Math.cos(a)).addScaledVector(other, Math.sin(a));
      const q = P[i].clone().addScaledVector(n, rad * ridge);
      if (q.y < 0 && t > 0.02) q.y = Math.max(q.y, -0.02);
      acc.pos.push(q.x, q.y, q.z);
      acc.nor.push(n.x, n.y, n.z);
      acc.col.push(...colorFn(t, a, q));
      acc.uv.push(s / sides, t);
    }
  }
  for (let i = 0; i < seg; i++) {
    for (let s = 0; s < sides; s++) {
      const a = start + i * (sides + 1) + s, b = a + sides + 1;
      acc.idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
}

function geometryFrom(THREE, acc) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(acc.nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(acc.col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uv, 2));
  g.setIndex(acc.idx);
  g.computeBoundingSphere();
  return g;
}

const hexRGB = (hex) => [16, 8, 0].map((sh) => Math.pow(((hex >> sh) & 255) / 255, 2.2)); // sRGB→linear 顶点色

// makeTree(THREE, recipeInput, {lodFactor}) → Group(wood/foliage 两 mesh,
// 顶点色烘 AO/秋色,材质可由场景重绑;userData.stats/recipe/lodPlan)
export function makeTree(THREE, input = {}, { lodFactor = 1 } = {}) {
  const bp = branchPlan(input);
  const p = bp.recipe, h = p.height;
  const lod = lodPlan(input, lodFactor);
  const bark = hexRGB(p.barkColor);
  const woodAcc = { pos: [], nor: [], col: [], uv: [], idx: [] };
  for (const limb of bp.limbs) {
    if (limb.level === 3 && !lod.shootVisible) continue;
    // 按 LOD 计划重采样中心线段数(骨架同源,低档不重掷随机)
    const segN = lod.woodSeg[limb.level];
    const pts = [];
    for (let i = 0; i <= segN; i++) pts.push(samplePath(limb.points, i / segN));
    const sides = Math.max(4, Math.round(lod.woodSides[limb.level] * p.detail));
    tubeInto(THREE, woodAcc, pts, limb.radius, sides, limb.endRatio, (t, a, q) => {
      const ao = 0.55 + 0.45 * Math.min(1, q.y / (0.12 * h));
      const moss = 0.35 * Math.max(0, 1 - q.y / (0.2 * h)) * (0.6 + 0.4 * Math.sin(a * 4));
      const ridge = 0.92 + 0.13 * Math.sin(9 * a + 4 * t);
      const k = ao * ridge;
      return [bark[0] * k * (1 - 0.45 * moss), bark[1] * k * (1 + 0.05 * moss),
        bark[2] * k * (1 - 0.4 * moss)];
    }, limb.level === 0 ? p.flare * 0.55 : 0);
  }
  const allLeaves = leafPlan(input, bp);
  const leaves = allLeaves.filter((l) => l.lodRank < lod.leafKeep);
  const ao = canopyAO(leaves.map((l) => l.base), h);
  const leafC = hexRGB(p.leafColor), tipC = hexRGB(p.tipColor), lateC = hexRGB(p.lateColor);
  const gold = [0.91, 0.72, 0.18];
  const folAcc = { pos: [], nor: [], col: [], uv: [], idx: [] };
  const up = new THREE.Vector3(0, 1, 0);
  leaves.forEach((leaf, li) => {
    const base = new THREE.Vector3(...leaf.base);
    const dir = new THREE.Vector3(...leaf.dir);
    let side = new THREE.Vector3().crossVectors(dir, up);
    if (side.lengthSq() < 0.01) side.set(1, 0, 0);
    side.normalize().applyAxisAngle(dir, leaf.roll);
    const nrm = new THREE.Vector3().crossVectors(side, dir).normalize();
    const size = leaf.size * lod.leafScale;
    // 秋色:进程越过该叶 onset 后 绿→金→晚期色 平滑推进
    const at = clamp((p.autumn - leaf.autumnOnset) / 0.28, 0, 1);
    const dry = clamp((p.autumn - leaf.autumnOnset - 0.3) / 0.4, 0, 1);
    let col = leafC.map((c, i) => lerp(c, tipC[i], leaf.tipMix * 0.55));
    col = col.map((c, i) => lerp(c, gold[i], at * 0.85));
    col = col.map((c, i) => lerp(c, lateC[i], dry * 0.8));
    const k = leaf.shade * ao[li];
    const rows = 2;
    const start = folAcc.pos.length / 3;
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      const w = size * 0.42 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.95)) * (1 - t * 0.25);
      const center = base.clone().addScaledVector(dir, size * t);
      center.y -= size * 0.22 * t * t * (0.4 + p.droop); // 叶尖下弯
      const fold = size * 0.1 * (1 - t);
      for (const sgn of [-1, 0, 1]) {
        const q = center.clone().addScaledVector(side, sgn * w)
          .addScaledVector(nrm, sgn === 0 ? fold : 0); // 中脉隆起折 V
        folAcc.pos.push(q.x, q.y, q.z);
        folAcc.nor.push(nrm.x, nrm.y, nrm.z);
        const kk = k * (0.82 + 0.3 * t);
        folAcc.col.push(col[0] * kk, col[1] * kk, col[2] * kk);
        folAcc.uv.push(sgn * 0.5 + 0.5, t);
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 2; c++) {
        const a = start + r * 3 + c, b = a + 3;
        folAcc.idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  });
  const group = new THREE.Group();
  const wood = new THREE.Mesh(geometryFrom(THREE, woodAcc),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 }));
  wood.name = 'wood'; wood.castShadow = true; wood.receiveShadow = true;
  const foliage = new THREE.Mesh(geometryFrom(THREE, folAcc),
    new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide,
    }));
  foliage.name = 'foliage'; foliage.castShadow = true;
  group.add(wood, foliage);
  group.userData.recipe = p;
  group.userData.lodPlan = lod;
  group.userData.stats = {
    leaves: leaves.length, leavesTotal: allLeaves.length,
    limbs: bp.limbs.length,
    triangles: (woodAcc.idx.length + folAcc.idx.length) / 3,
    woodTriangles: woodAcc.idx.length / 3, leafTriangles: folAcc.idx.length / 3,
  };
  return group;
}
export const tree = makeTree; // 旧名词工厂兼容别名(README API 约定)
