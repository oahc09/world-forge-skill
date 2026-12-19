// systems/canopy.js @approx PARTIAL — 通用植被/叶幕生成件:
// Forest > Stand > Crown > Branch > Cluster > Leaf 六级层级, 空隙是一等
// 实体(大窗口/枝间隙/叶簇空隙/透光薄区先生成, 叶簇再被空隙场拒绝/收缩/
// 提亮), 同一遮挡分布(沿太阳投影的光学深度场)驱动地面光斑/树干受光/
// 体积光束三处, 禁三处各写一套噪声。规格 spec/canopy-system.md。
// 病灶(2026-12-18 红杉四路线同撞叶幕墙): 喷雾卡均匀撒满冠体+背景叶墙
// 补密度 = 连续暗绿墙, 无天空窗口、无枝间负空间、逆光靠 emissive 糊。
// 本件反其道: 先定空隙尺度谱, 再填叶; 剪影/空隙由结构保证, 不靠纹理。
// 分工: 单株阔叶细节 forms/tree, 针叶层塔 forms/pine, 低模七类
// systems/vegetation-system, 分支图 systems/branch-curve(本件复用其
// Murray 半径), LOD 何时切档 systems/lod-system(本件出嵌套子集计划),
// 薄膜叶面 systems/organic-surface。本件管林分尺度叶幕组织与遮挡共享。
// THREE 由调用方注入, 纯函数核可 node 单测(tests/canopy.test.mjs)。
import { rng } from '../forms/kit.js';
import { murrayRadii } from './branch-curve.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clamp01 = (v) => clamp(v, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
const hash01 = (n) => {
  let x = Math.imul(n | 0, 374761393);
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / Math.max(1e-9, b - a));
  return t * t * (3 - 2 * t);
};
const norm3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

// 习性预设: 只给参数区间中点作起点(estimated+tuned, 须按参考调),
// 树种 = recipe 组合, 不是物种表。conifer=高干窄冠轮生垂枝喷雾簇
// (红杉/云杉族), broadleaf=低分叉宽冠团簇, umbrella=伞冠顶层密下空。
export const CANOPY_HABITS = {
  conifer: { crownStart: 0.42, crownRatio: 0.16, whorls: 14, branchesPerWhorl: 5,
    droop: 0.55, clusterScale: 1.15, clusterFlat: 0.55, leafSize: 0.16,
    trunkRatio: 0.021, shadeDepth: 0.75 },
  broadleaf: { crownStart: 0.34, crownRatio: 0.34, whorls: 7, branchesPerWhorl: 6,
    droop: 0.18, clusterScale: 1.0, clusterFlat: 0.8, leafSize: 0.3,
    trunkRatio: 0.03, shadeDepth: 0.6 },
  umbrella: { crownStart: 0.62, crownRatio: 0.42, whorls: 4, branchesPerWhorl: 8,
    droop: 0.3, clusterScale: 1.05, clusterFlat: 0.45, leafSize: 0.26,
    trunkRatio: 0.026, shadeDepth: 0.5 },
};
export const GAP_KINDS = ['window', 'branch', 'cluster', 'translucency'];

// 起始档: 范围由尺度/预算公式导出。height=成树高(m), areaM2=林地面积。
// 簇数上界由三角预算反推: 交叉三卡簇=6 三角, 枝段圆柱 6 边=12 三角。
export function canopyStart({ height = 30, areaM2 = 3600, triBudget = 300000 } = {}) {
  const h = Math.max(height, 2);
  return {
    treesPerHa: [80, 450],
    clusterRadiusM: [0.012 * h, 0.03 * h],
    gapWindowRadiusM: [0.1 * h, 0.3 * h],
    skyVisibleInEnvelope: [0.12, 0.45],
    maxClusters: Math.floor(triBudget / 6),
    note: '簇半径/窗口半径随树高缩放; skyVisible 带为起始带非物理常数, '
      + '密林下沿/疏林上沿, 须按参考图采样定靶后用 canopyMetrics 复核',
  };
}

export function canopyRecipe(input = {}) {
  const num = (v, d, a, b) => clamp(Number.isFinite(+v) ? +v : d, a, b);
  const habit = CANOPY_HABITS[input.habit] ? input.habit : 'conifer';
  const H = CANOPY_HABITS[habit];
  const p = {
    seed: Math.floor(num(input.seed, 7, 0, 1e9)),
    habit,
    // 林地: 以原点为中心, x∈[-w/2,w/2], z∈[-d/2,d/2], 地面 y=0(米)
    areaW: num(input.areaW, 64, 8, 400),
    areaD: num(input.areaD, 64, 8, 400),
    standsX: Math.round(num(input.standsX, 2, 1, 6)),
    standsZ: Math.round(num(input.standsZ, 2, 1, 6)),
    trees: Math.round(num(input.trees, 42, 1, 600)),
    height: num(input.height, habit === 'conifer' ? 42 : 14, 3, 90),
    heightVar: num(input.heightVar, 0.32, 0, 0.8),
    crownStart: num(input.crownStart, H.crownStart, 0.08, 0.85),
    crownRatio: num(input.crownRatio, H.crownRatio, 0.06, 0.7),
    whorls: Math.round(num(input.whorls, H.whorls, 2, 40)),
    branchesPerWhorl: Math.round(num(input.branchesPerWhorl,
      H.branchesPerWhorl, 2, 14)),
    droop: num(input.droop, H.droop, 0, 1.2),
    clusterScale: num(input.clusterScale, H.clusterScale, 0.3, 3),
    clusterFlat: num(input.clusterFlat, H.clusterFlat, 0.2, 1.2),
    leafSize: num(input.leafSize, H.leafSize, 0.04, 0.8),
    trunkRatio: num(input.trunkRatio, H.trunkRatio, 0.006, 0.08),
    // 空隙剂量: 0=叶墙对照(bypass), 1=起始档, >1 疏透
    gapDose: num(input.gapDose, 1, 0, 2.5),
    windowPerStand: num(input.windowPerStand, 1.2, 0, 6),
    branchGapsPerCrown: num(input.branchGapsPerCrown, 2, 0, 8),
    clusterGapsPerCrown: num(input.clusterGapsPerCrown, 5, 0, 24),
    thinPerCrown: num(input.thinPerCrown, 4, 0, 24),
    // 预算: 簇/叶硬顶, 超限截断并在 stats 声明(不静默)
    maxClusters: Math.round(num(input.maxClusters, 26000, 100, 200000)),
    leafBudget: Math.round(num(input.leafBudget, 0, 0, 400000)),
    leavesPerCluster: Math.round(num(input.leavesPerCluster, 14, 1, 80)),
    sunDir: norm3(Array.isArray(input.sunDir) && input.sunDir.length === 3
      && input.sunDir.every(Number.isFinite) ? input.sunDir : [0.42, 0.74, -0.52]),
    leafColor: input.leafColor ?? (habit === 'conifer' ? 0x2c4a26 : 0x4e752d),
    tipColor: input.tipColor ?? 0x9fbf57,
    barkColor: input.barkColor ?? 0x6b4a33,
  };
  if (p.sunDir[1] < 0.08) p.sunDir = norm3([p.sunDir[0], 0.08, p.sunDir[2]]);
  return p;
}

// ---------- 空隙场 ----------
// gap: {kind, center:[x,y,z], radii:[rx,ry,rz], strength, crownId|null}
// 椭球归一距离 q<1 为核内; cut 在核内→strength, 缘带(1..1.45)出 rim。
// branch 间隙另带方位扇区 {azimuth, azHalf, yBand:[lo,hi], crownCenter}。
export function gapFieldAt(gaps, p, crownId = null) {
  let cut = 0, rim = 0, thin = 0;
  for (const g of gaps) {
    if (g.crownId !== null && crownId !== null && g.crownId !== crownId) continue;
    if (g.kind === 'branch') {
      const dx = p[0] - g.crownCenter[0], dz = p[2] - g.crownCenter[2];
      const r = Math.hypot(dx, dz);
      if (r < g.innerR) continue;
      let da = Math.atan2(dz, dx) - g.azimuth;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      const azF = 1 - smooth(g.azHalf * 0.55, g.azHalf, Math.abs(da));
      const yF = smooth(g.yBand[0], g.yBand[0] + g.yBand[2], p[1])
        * (1 - smooth(g.yBand[1] - g.yBand[2], g.yBand[1], p[1]));
      const c = g.strength * azF * yF;
      if (c > cut) cut = c;
      rim = Math.max(rim, 4 * c * (1 - c) * g.strength);
      continue;
    }
    const qx = (p[0] - g.center[0]) / g.radii[0];
    const qy = (p[1] - g.center[1]) / g.radii[1];
    const qz = (p[2] - g.center[2]) / g.radii[2];
    const q = Math.sqrt(qx * qx + qy * qy + qz * qz);
    if (q > 1.5) continue;
    if (g.kind === 'translucency') {
      thin = Math.max(thin, g.strength * (1 - smooth(0.55, 1.25, q)));
      continue;
    }
    const c = g.strength * (1 - smooth(0.72, 1.18, q));
    if (c > cut) cut = c;
    rim = Math.max(rim, g.strength * smooth(0.8, 1.05, q)
      * (1 - smooth(1.05, 1.45, q)));
  }
  return { cut: clamp01(cut), rim: clamp01(rim), thin: clamp01(thin) };
}

// ---------- 生成 ----------
// 独立种子流: stand/crown/branch/cluster/gap 各自派生, 改一层剂量
// 不漂移其余层(配对归因); 同 seed 全确定。
function stream(seed, id) {
  return rng((Math.imul(seed | 0, 2654435761) ^ Math.imul(id | 0, 40503)) >>> 0 || 1);
}

export function generateForest(input = {}) {
  const p = canopyRecipe(input);
  const stands = [], crowns = [], branches = [], clusters = [], gaps = [];
  const sw = p.areaW / p.standsX, sd = p.areaD / p.standsZ;
  for (let iz = 0; iz < p.standsZ; iz++) for (let ix = 0; ix < p.standsX; ix++) {
    const id = stands.length;
    const r = stream(p.seed, 100 + id);
    stands.push({
      id, cx: -p.areaW / 2 + (ix + 0.5) * sw, cz: -p.areaD / 2 + (iz + 0.5) * sd,
      w: sw, d: sd, density: 0.55 + r() * 0.9, age: 0.6 + r() * 0.7,
      leanAzimuth: r() * TAU,
    });
  }
  // 大窗口先行: 林隙是光场中心, 位置在冠层高度带, 半径随树高
  if (p.gapDose > 0) for (const st of stands) {
    const r = stream(p.seed, 200 + st.id);
    const n = Math.round(p.windowPerStand * p.gapDose
      * (0.5 + hash01(p.seed + st.id * 17)));
    for (let i = 0; i < n; i++) {
      const rad = p.height * (0.11 + r() * 0.17) * Math.sqrt(p.gapDose);
      gaps.push({
        kind: 'window', crownId: null, standId: st.id,
        center: [st.cx + (r() - 0.5) * st.w * 0.8,
          p.height * (0.55 + r() * 0.4), st.cz + (r() - 0.5) * st.d * 0.8],
        radii: [rad, rad * (0.7 + r() * 0.5), rad],
        strength: 0.97,
      });
    }
  }
  // 冠: 竞争放置(最小距∝冠幅和) + 竞争压高, 非等距非等高
  const rPlace = stream(p.seed, 300);
  let attempts = 0;
  while (crowns.length < p.trees && attempts < p.trees * 60) {
    attempts++;
    const st = stands[Math.floor(rPlace() * stands.length)];
    if (rPlace() > st.density / 1.45) continue;
    const x = st.cx + (rPlace() - 0.5) * st.w * 1.04;
    const z = st.cz + (rPlace() - 0.5) * st.d * 1.04;
    let comp = 0, tooClose = false;
    const hTry = p.height * st.age;
    const crTry = hTry * p.crownRatio;
    for (const c of crowns) {
      const d = Math.hypot(x - c.x, z - c.z);
      const minD = (crTry + c.crownRadius) * 0.62;
      if (d < minD) { tooClose = true; break; }
      comp += Math.max(0, 1 - d / (crTry * 6)) ** 2;
    }
    if (tooClose) continue;
    const id = crowns.length;
    const r = stream(p.seed, 400 + id);
    const h = hTry * (1 - p.heightVar * 0.5 + r() * p.heightVar)
      / (1 + comp * 0.55);
    crowns.push({
      id, standId: st.id, x, z, height: h,
      crownRadius: h * p.crownRatio * (0.82 + r() * 0.4),
      crownBase: h * p.crownStart * (0.9 + r() * 0.2),
      trunkRadius: h * p.trunkRatio * (0.85 + r() * 0.4),
      lean: (r() - 0.5) * 0.05, leanAzimuth: st.leanAzimuth + (r() - 0.5),
      competition: comp, seed: Math.floor(r() * 1e9),
    });
  }
  // 窗口压冠: 林隙内树长不高/冠收小, 窗口才是真空隙而非簇级筛子
  for (const c of crowns) for (const g of gaps) {
    if (g.kind !== 'window') continue;
    const d = Math.hypot(c.x - g.center[0], c.z - g.center[2]);
    const f = 1 - smooth(g.radii[0] * 0.45, g.radii[0] * 1.05, d);
    if (f > 0) {
      c.height *= 1 - 0.42 * f;
      c.crownRadius *= 1 - 0.3 * f;
      c.crownBase = Math.min(c.crownBase, c.height * 0.6);
    }
  }
  // 每冠空隙(枝扇区/簇洞/透光薄区), 与簇生成同冠绑定
  if (p.gapDose > 0) for (const c of crowns) {
    const r = stream(p.seed, 500 + c.id);
    const crownH = c.height - c.crownBase;
    const nB = Math.round(p.branchGapsPerCrown * p.gapDose);
    for (let i = 0; i < nB; i++) {
      const y0 = c.crownBase + crownH * r() * 0.55;
      gaps.push({
        kind: 'branch', crownId: c.id, standId: c.standId,
        crownCenter: [c.x, 0, c.z], azimuth: r() * TAU,
        azHalf: 0.32 + r() * 0.4, innerR: c.crownRadius * 0.22,
        yBand: [y0, y0 + crownH * (0.3 + r() * 0.35), crownH * 0.09],
        strength: 0.95,
      });
    }
    const nC = Math.round(p.clusterGapsPerCrown * p.gapDose);
    for (let i = 0; i < nC; i++) {
      const a = r() * TAU, rr2 = c.crownRadius * Math.sqrt(r()) * 0.95;
      const rad = c.crownRadius * (0.3 + r() * 0.36);
      gaps.push({
        kind: 'cluster', crownId: c.id, standId: c.standId,
        center: [c.x + Math.cos(a) * rr2,
          c.crownBase + crownH * (0.15 + r() * 0.75), c.z + Math.sin(a) * rr2],
        radii: [rad, rad * (0.6 + r() * 0.6), rad], strength: 0.95,
      });
    }
    const nT = Math.round(p.thinPerCrown * p.gapDose);
    for (let i = 0; i < nT; i++) {
      const a = r() * TAU, rr2 = c.crownRadius * (0.4 + r() * 0.65);
      const rad = c.crownRadius * (0.3 + r() * 0.35);
      gaps.push({
        kind: 'translucency', crownId: c.id, standId: c.standId,
        center: [c.x + Math.cos(a) * rr2,
          c.crownBase + crownH * (0.3 + r() * 0.65), c.z + Math.sin(a) * rr2],
        radii: [rad, rad * 0.8, rad], strength: 0.85,
      });
    }
  }
  // 枝 + 簇: 簇只挂枝外段与冠壳, 经空隙场过滤; 边缘/孔缘簇 lodRank
  // 偏低(低档先保剪影与空隙,  interior 先抽稀)
  let rejected = 0, truncated = false;
  for (const c of crowns) {
    const r = stream(p.seed, 600 + c.id);
    const crownH = c.height - c.crownBase;
    const trunkR = c.trunkRadius;
    for (let w = 0; w < p.whorls; w++) {
      const u = p.whorls === 1 ? 0.5 : w / (p.whorls - 1); // 0 冠底 1 冠顶
      const y = c.crownBase + crownH * (0.04 + 0.92 * u)
        + (r() - 0.5) * crownH / p.whorls * 0.7;
      // 冠剖面: 针叶下宽上收(凹母线), 阔叶中段最宽, 伞冠顶平
      const prof = p.habit === 'conifer'
        ? 0.16 + 0.84 * Math.pow(1 - u, 0.95)
        : p.habit === 'umbrella' ? 0.55 + 0.45 * u
          : Math.pow(Math.sin(Math.PI * (0.12 + 0.8 * u)), 0.7);
      const nb = Math.max(2, Math.round(p.branchesPerWhorl
        * (0.65 + prof * 0.6) * (r() < 0.12 ? 0.5 : 1)));
      for (let b = 0; b < nb; b++) {
        const az = (b / nb) * TAU + w * 2.399963 + (r() - 0.5) * 0.5;
        const len = Math.max(0.3, c.crownRadius * prof * (0.8 + r() * 0.45));
        const droop = p.droop * len * (1 - u * 0.65);
        const dirx = Math.cos(az), dirz = Math.sin(az);
        const base = [c.x + Math.sin(c.leanAzimuth) * c.lean * y, y,
          c.z + Math.cos(c.leanAzimuth) * c.lean * y];
        const mid = [base[0] + dirx * len * 0.55, y + len * 0.1 - droop * 0.45,
          base[2] + dirz * len * 0.55];
        const tip = [base[0] + dirx * len, y + len * 0.16 - droop,
          base[2] + dirz * len];
        const [rMain] = murrayRadii(trunkR * (1 - u * 0.55), 0.62);
        const branch = {
          id: branches.length, crownId: c.id, standId: c.standId,
          level: 1, u, azimuth: az, points: [base, mid, tip],
          r0: Math.max(0.012, rMain * 0.5), r1: Math.max(0.006, rMain * 0.16),
          length: len,
        };
        branches.push(branch);
        // 簇沿枝外段: 密度外高内低, 尺度随枝长与冠幅
        const nCl = Math.max(2, Math.round(len / (c.crownRadius * 0.34)
          * 2.1 * p.clusterScale));
        for (let k = 0; k < nCl; k++) {
          if (clusters.length >= p.maxClusters) { truncated = true; break; }
          const t = 0.34 + 0.66 * Math.pow((k + r()) / nCl, 0.8);
          const px = lerp(lerp(base[0], mid[0], t), lerp(mid[0], tip[0], t), t)
            + (r() - 0.5) * len * 0.16;
          const py = lerp(lerp(base[1], mid[1], t), lerp(mid[1], tip[1], t), t)
            + (r() - 0.5) * len * 0.1;
          const pz = lerp(lerp(base[2], mid[2], t), lerp(mid[2], tip[2], t), t)
            + (r() - 0.5) * len * 0.16;
          const gf = gapFieldAt(gaps, [px, py, pz], c.id);
          const hsh = hash01(c.seed + clusters.length * 31 + k * 7 + w * 131);
          if (hsh < gf.cut) { rejected++; continue; }
          const edge = clamp01(t * 0.7 + prof * 0.3);
          const rad = c.crownRadius * 0.165 * p.clusterScale
            * (0.7 + r() * 0.65) * (1 - 0.62 * gf.cut) * (1 - 0.3 * gf.thin);
          clusters.push({
            id: clusters.length, crownId: c.id, standId: c.standId,
            branchId: branch.id, pos: [px, py, pz],
            radius: Math.max(0.08, rad),
            flat: p.clusterFlat * (0.8 + r() * 0.45),
            yaw: r() * TAU, pitch: (r() - 0.5) * 0.9 - p.droop * 0.25,
            u, t, edge,
            // shade: 冠内深/下层暗; transmission: 薄区+孔缘+外缘逆光透
            shade: clamp01(0.25 + u * 0.55 + edge * 0.3 - (1 - t) * 0.25),
            transmission: clamp01(gf.thin * 0.85 + gf.rim * 0.7
              + edge * edge * 0.3),
            rim: gf.rim, thin: gf.thin,
            tint: 0.82 + r() * 0.36, warm: r(),
            lodRank: clamp01(Math.pow(hash01(c.seed * 3 + clusters.length * 17),
              1 + edge * 0.7 + gf.rim * 1.0) * (1 - gf.rim * 0.35)),
          });
        }
        if (truncated) break;
      }
      if (truncated) break;
    }
    // 冠顶簇: 保穹顶剪影, 不被窗口以外的空隙吃掉太多
    if (!truncated) for (let k = 0; k < 5; k++) {
      if (clusters.length >= p.maxClusters) { truncated = true; break; }
      const a = r() * TAU, rr2 = c.crownRadius * 0.2 * r();
      const pos = [c.x + Math.cos(a) * rr2, c.height * (0.96 + r() * 0.05),
        c.z + Math.sin(a) * rr2];
      const gf = gapFieldAt(gaps, pos, c.id);
      if (hash01(c.seed + 9000 + k) < gf.cut * 0.8) { rejected++; continue; }
      clusters.push({
        id: clusters.length, crownId: c.id, standId: c.standId, branchId: -1,
        pos, radius: Math.max(0.08, c.crownRadius * 0.17 * p.clusterScale),
        flat: p.clusterFlat, yaw: r() * TAU, pitch: (r() - 0.5) * 0.5,
        u: 1, t: 1, edge: 1, shade: 0.95,
        transmission: clamp01(0.3 + gf.thin * 0.6 + gf.rim * 0.6),
        rim: gf.rim, thin: gf.thin, tint: 0.95 + r() * 0.3, warm: r(),
        lodRank: hash01(c.seed + 9100 + k) * 0.4,
      });
    }
  }
  // 叶层: 簇内采样, 预算封顶, lodRank 继承簇(嵌套子集)
  const leaves = [];
  if (p.leafBudget > 0 && clusters.length) {
    const per = Math.max(1, Math.min(p.leavesPerCluster,
      Math.floor(p.leafBudget / clusters.length)));
    for (const cl of clusters) {
      const r = stream(p.seed, 700 + cl.id);
      for (let i = 0; i < per && leaves.length < p.leafBudget; i++) {
        const a = r() * TAU, e = (r() - 0.5) * Math.PI;
        const rr2 = cl.radius * Math.pow(r(), 0.5);
        leaves.push({
          id: leaves.length, clusterId: cl.id, crownId: cl.crownId,
          pos: [cl.pos[0] + Math.cos(a) * Math.cos(e) * rr2,
            cl.pos[1] + Math.sin(e) * rr2 * cl.flat,
            cl.pos[2] + Math.sin(a) * Math.cos(e) * rr2],
          size: p.leafSize * (0.7 + r() * 0.7), yaw: r() * TAU,
          pitch: (r() - 0.5) * 1.6, shade: cl.shade, transmission: cl.transmission,
          lodRank: clamp01(cl.lodRank * 0.7 + r() * 0.3),
        });
      }
    }
  }
  return {
    recipe: p, stands, crowns, branches, clusters, leaves, gaps,
    stats: {
      stands: stands.length, crowns: crowns.length, branches: branches.length,
      clusters: clusters.length, leaves: leaves.length, gaps: gaps.length,
      gapRejected: rejected, truncated,
      gapByKind: Object.fromEntries(GAP_KINDS.map((k) =>
        [k, gaps.filter((g) => g.kind === k).length])),
    },
  };
}

// ---------- 四指标(可测函数) ----------
// 视向正交投影光栅: 簇=圆盘, 冠包络=冠圆盘并集。指标分母是包络内
// 面积(不是全画幅, 防构图稀释)。cellM 决定尺度下限, 报告须带。
export function canopyMetrics(forest, { viewDir = [0, 0.12, 1], cellM = 0.35,
  maxCells = 220 } = {}) {
  const v = norm3(viewDir);
  const up0 = Math.abs(v[1]) > 0.92 ? [1, 0, 0] : [0, 1, 0];
  const right = norm3([up0[1] * v[2] - up0[2] * v[1],
    up0[2] * v[0] - up0[0] * v[2], up0[0] * v[1] - up0[1] * v[0]]);
  const up = [v[1] * right[2] - v[2] * right[1],
    v[2] * right[0] - v[0] * right[2], v[0] * right[1] - v[1] * right[0]];
  const proj = (p) => [p[0] * right[0] + p[1] * right[1] + p[2] * right[2],
    p[0] * up[0] + p[1] * up[1] + p[2] * up[2]];
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  const envDiscs = forest.crowns.map((c) => {
    const ctr = proj([c.x, (c.crownBase + c.height) / 2, c.z]);
    const ry = (c.height - c.crownBase) / 2;
    minX = Math.min(minX, ctr[0] - c.crownRadius);
    maxX = Math.max(maxX, ctr[0] + c.crownRadius);
    minY = Math.min(minY, ctr[1] - ry);
    maxY = Math.max(maxY, ctr[1] + ry);
    return { x: ctr[0], y: ctr[1], rx: c.crownRadius, ry };
  });
  const W = Math.max(1, maxX - minX), H = Math.max(1, maxY - minY);
  const cell = Math.max(cellM, W / maxCells, H / maxCells);
  const nx = Math.ceil(W / cell), ny = Math.ceil(H / cell);
  const env = new Uint8Array(nx * ny), cov = new Uint8Array(nx * ny);
  const splat = (grid, cx, cy, rx, ry) => {
    const x0 = Math.max(0, Math.floor((cx - rx - minX) / cell));
    const x1 = Math.min(nx - 1, Math.ceil((cx + rx - minX) / cell));
    const y0 = Math.max(0, Math.floor((cy - ry - minY) / cell));
    const y1 = Math.min(ny - 1, Math.ceil((cy + ry - minY) / cell));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = (minX + (x + 0.5) * cell - cx) / rx;
      const dy = (minY + (y + 0.5) * cell - cy) / ry;
      if (dx * dx + dy * dy <= 1) grid[y * nx + x] = 1;
    }
  };
  for (const d of envDiscs) splat(env, d.x, d.y, d.rx, d.ry);
  for (const cl of forest.clusters) {
    const q = proj(cl.pos);
    splat(cov, q[0], q[1], cl.radius, cl.radius * Math.max(0.45, cl.flat));
  }
  let envN = 0, covIn = 0;
  for (let i = 0; i < nx * ny; i++) if (env[i]) { envN++; if (cov[i]) covIn++; }
  // 连通域(4 邻): 遮挡块与包络内空隙块
  const components = (want) => {
    const seen = new Uint8Array(nx * ny), sizes = [];
    for (let s = 0; s < nx * ny; s++) {
      if (seen[s] || !env[s] || (cov[s] ? 1 : 0) !== want) continue;
      let n = 0; const stack = [s]; seen[s] = 1;
      while (stack.length) {
        const i = stack.pop(); n++;
        const x = i % nx, y = (i / nx) | 0;
        for (const j of [x > 0 ? i - 1 : -1, x < nx - 1 ? i + 1 : -1,
          y > 0 ? i - nx : -1, y < ny - 1 ? i + nx : -1]) {
          if (j >= 0 && !seen[j] && env[j] && (cov[j] ? 1 : 0) === want) {
            seen[j] = 1; stack.push(j);
          }
        }
      }
      sizes.push(n * cell * cell);
    }
    return sizes.sort((a, b) => b - a);
  };
  const occBlocks = components(1), gapBlocks = components(0);
  const gapScales = gapBlocks.map((a) => Math.sqrt(a));
  const bins = [0, 0, 0, 0, 0]; // <0.5 / 0.5-1 / 1-2 / 2-4 / >4 m(等效边长)
  for (const s of gapScales) bins[s < 0.5 ? 0 : s < 1 ? 1 : s < 2 ? 2 : s < 4 ? 3 : 4]++;
  const quantile = (arr, q) => arr.length
    ? arr[Math.min(arr.length - 1, Math.floor(q * arr.length))] : 0;
  const sortedScales = [...gapScales].sort((a, b) => a - b);
  // 轮廓: 遮挡区周长(与空/包络外相邻边) / sqrt(遮挡面积)
  let perimCells = 0;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    if (!cov[y * nx + x]) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= nx || yy >= ny || !cov[yy * nx + xx]) perimCells++;
    }
  }
  const covArea = covIn * cell * cell;
  let maxRun = 0;
  for (let y = 0; y < ny; y++) {
    let run = 0;
    for (let x = 0; x < nx; x++) {
      run = env[y * nx + x] && cov[y * nx + x] ? run + 1 : 0;
      if (run > maxRun) maxRun = run;
    }
  }
  return {
    cellM: +cell.toFixed(3), nx, ny,
    envelopeAreaM2: +(envN * cell * cell).toFixed(1),
    coverage: envN ? +(covIn / envN).toFixed(4) : 0,
    skyVisibleRatio: envN ? +(1 - covIn / envN).toFixed(4) : 0,
    maxContinuousOcclusion: {
      areaM2: +(occBlocks[0] || 0).toFixed(1),
      fracOfEnvelope: envN ? +((occBlocks[0] || 0) / (envN * cell * cell)).toFixed(4) : 0,
      maxRunM: +(maxRun * cell).toFixed(2), blocks: occBlocks.length,
    },
    gapScaleDistribution: {
      count: gapBlocks.length, bins,
      binEdgesM: [0.5, 1, 2, 4],
      medianM: +quantile(sortedScales, 0.5).toFixed(2),
      p90M: +quantile(sortedScales, 0.9).toFixed(2),
      largestM: +(gapScales[0] || 0).toFixed(2),
      largestAreaM2: +(gapBlocks[0] || 0).toFixed(1),
    },
    silhouetteComplexity: {
      perimeterM: +(perimCells * cell).toFixed(1),
      perimeterPerSqrtArea: covArea > 0
        ? +(perimCells * cell / Math.sqrt(covArea)).toFixed(2) : 0,
    },
  };
}

// ---------- 遮挡共享场 ----------
// 沿太阳方向把簇投影到地面: 每簇光学深度增量 ∝ 面积/投影拉长,
// 高斯核半径=簇半径。tau 场是唯一事实源: 地面光斑=exp(-tau),
// 树干受光=沿太阳回投采样, 光束=透射率局部极大处沿 -sun 拉柱。
export function buildOcclusion(forest, { sunDir = forest.recipe.sunDir,
  cellM = 0.8, extinction = 0.28 } = {}) {
  const sun = norm3(sunDir);
  const p = forest.recipe;
  const pad = p.height * 0.9;
  const minX = -p.areaW / 2 - pad, minZ = -p.areaD / 2 - pad;
  const nx = Math.ceil((p.areaW + pad * 2) / cellM);
  const nz = Math.ceil((p.areaD + pad * 2) / cellM);
  const tau = new Float32Array(nx * nz);
  for (const cl of forest.clusters) {
    const t = cl.pos[1] / Math.max(0.08, sun[1]);
    const gx = cl.pos[0] - sun[0] * t, gz = cl.pos[2] - sun[2] * t;
    const rad = cl.radius * (1 + Math.hypot(sun[0], sun[2]) / Math.max(0.2, sun[1]) * 0.35);
    const amp = extinction * (1 - cl.transmission * 0.55)
      * clamp(cl.radius * cl.radius / (cellM * cellM), 0.12, 1.15);
    const x0 = Math.max(0, Math.floor((gx - rad * 2 - minX) / cellM));
    const x1 = Math.min(nx - 1, Math.ceil((gx + rad * 2 - minX) / cellM));
    const z0 = Math.max(0, Math.floor((gz - rad * 2 - minZ) / cellM));
    const z1 = Math.min(nz - 1, Math.ceil((gz + rad * 2 - minZ) / cellM));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const dx = minX + (x + 0.5) * cellM - gx;
      const dz = minZ + (z + 0.5) * cellM - gz;
      tau[z * nx + x] += amp * Math.exp(-(dx * dx + dz * dz) / (rad * rad));
    }
  }
  const transmittance = new Float32Array(nx * nz);
  for (let i = 0; i < tau.length; i++) transmittance[i] = Math.exp(-tau[i]);
  return { sunDir: sun, cellM, nx, nz, minX, minZ, tau, transmittance };
}

export function sampleOcclusion(field, x, z) {
  const fx = clamp((x - field.minX) / field.cellM - 0.5, 0, field.nx - 1.001);
  const fz = clamp((z - field.minZ) / field.cellM - 0.5, 0, field.nz - 1.001);
  const x0 = Math.floor(fx), z0 = Math.floor(fz);
  const tx = fx - x0, tz = fz - z0;
  const at = (x, z) => field.transmittance[z * field.nx + x];
  return lerp(lerp(at(x0, z0), at(x0 + 1, z0), tx),
    lerp(at(x0, z0 + 1), at(x0 + 1, z0 + 1), tx), tz);
}

// 地面光斑: 直射光透射率(0 全影 1 全光), 与光束落点同源
export function groundDapple(field, points) {
  return points.map(([x, z]) => +sampleOcclusion(field, x, z).toFixed(4));
}
// 树干受光: 干上一点沿太阳回投到地面场采样(同一 tau, 不另算阴影)
export function trunkLight(field, crowns, heights01 = [0.15, 0.35, 0.55]) {
  const sun = field.sunDir;
  return crowns.map((c) => ({
    crownId: c.id,
    byHeight: heights01.map((h01) => {
      const y = c.height * h01, t = y / Math.max(0.08, sun[1]);
      return +sampleOcclusion(field, c.x - sun[0] * t, c.z - sun[2] * t).toFixed(4);
    }),
  }));
}
// 体积光束: 透射率局部极大且周围有遮挡对比处才出束(无对比=无束,
// 全亮天空下不假装光束); 束轴沿 -sun, 落点与 dapple 亮斑同位。
export function lightShafts(field, forest, { maxShafts = 14,
  minTransmittance = 0.5, minContrast = 0.26, maxRingMean = 0.74 } = {}) {
  const { nx, nz, cellM, minX, minZ, transmittance: T } = field;
  const cand = [];
  const R = Math.max(2, Math.round(3.2 / cellM));
  for (let z = R; z < nz - R; z++) for (let x = R; x < nx - R; x++) {
    const v = T[z * nx + x];
    if (v < minTransmittance || v > 0.985) continue; // 全透=空地非光隙
    let isMax = true, ringSum = 0, ringN = 0;
    for (let dz = -R; dz <= R && isMax; dz += R) for (let dx = -R; dx <= R; dx += R) {
      if (!dx && !dz) continue;
      const u = T[(z + dz) * nx + x + dx];
      ringSum += u; ringN++;
      if (u > v + 1e-6) isMax = false;
    }
    if (!isMax) continue;
    const contrast = v - ringSum / ringN;
    if (contrast < minContrast || ringSum / ringN > maxRingMean) continue;
    const wx = minX + (x + 0.5) * cellM, wz = minZ + (z + 0.5) * cellM;
    if (Math.abs(wx) > forest.recipe.areaW / 2
      || Math.abs(wz) > forest.recipe.areaD / 2) continue;
    cand.push({
      x: wx, z: wz,
      transmittance: +v.toFixed(4), contrast: +contrast.toFixed(4),
    });
  }
  cand.sort((a, b) => b.transmittance * b.contrast - a.transmittance * a.contrast);
  const picked = [];
  for (const c of cand) {
    if (picked.some((q) => Math.hypot(q.ground[0] - c.x, q.ground[2] - c.z) < 4.5)) continue;
    const topY = forest.recipe.height * 0.92;
    const t = topY / Math.max(0.08, field.sunDir[1]);
    picked.push({
      ground: [c.x, 0, c.z],
      top: [c.x + field.sunDir[0] * t, topY, c.z + field.sunDir[2] * t],
      dir: norm3([-field.sunDir[0], -field.sunDir[1], -field.sunDir[2]]),
      intensity: +(c.transmittance * clamp01(c.contrast * 2.4)).toFixed(4),
      transmittance: c.transmittance, contrast: c.contrast,
      radius: 0.8 + c.contrast * 2.2,
    });
    if (picked.length >= maxShafts) break;
  }
  return picked;
}

// ---------- LOD 嵌套子集 ----------
// keep∈(0,1]: 簇/叶按 lodRank 抽稀(低⊂高), 半径补偿 keep^-0.22 封顶
// 1.55(补偿过头会把空隙填回墙, 2026-12-18 首测 keep.15 天空比 .146→.04) 保覆盖与天空比不漂; 枝只降层级不删骨干。空隙是"缺席"故全档
// 一致, 这是低档不糊成墙的结构原因。
export function canopyLodPlan(forest, keep = 1) {
  const k = clamp(keep, 0.02, 1);
  const scaleComp = Math.min(1.55, Math.pow(k, -0.22));
  const clusters = forest.clusters.filter((c) => c.lodRank < k)
    .map((c) => ({ ...c, radius: c.radius * scaleComp }));
  const leaves = forest.leaves.filter((l) => l.lodRank < k);
  return {
    keep: k, scaleComp: +scaleComp.toFixed(3), clusters, leaves,
    branches: forest.branches, crowns: forest.crowns,
    triEstimate: clusters.length * 6 + leaves.length * 2
      + forest.branches.length * 24 + forest.crowns.length * 60,
  };
}
export function auditCanopy(forest) {
  const m = canopyMetrics(forest);
  const field = buildOcclusion(forest);
  const shafts = lightShafts(field, forest);
  let meanT = 0, meanN = 0;
  for (let z = 0; z < field.nz; z++) for (let x = 0; x < field.nx; x++) {
    const wx = field.minX + (x + 0.5) * field.cellM;
    const wz = field.minZ + (z + 0.5) * field.cellM;
    if (Math.abs(wx) <= forest.recipe.areaW / 2
      && Math.abs(wz) <= forest.recipe.areaD / 2) {
      meanT += field.transmittance[z * field.nx + x]; meanN++;
    }
  }
  meanT /= Math.max(1, meanN);
  return {
    ...forest.stats, metrics: m,
    meanGroundTransmittance: +meanT.toFixed(4), shafts: shafts.length,
    verdict: m.skyVisibleRatio < 0.05 ? 'WALL'
      : m.skyVisibleRatio > 0.6 ? 'SPARSE' : 'OK',
  };
}

// ---------- THREE 适配 ----------
// 簇=交叉三卡 + 程序喷雾 alpha(DataTexture 针叶枝条纹, 无 canvas 依赖);
// 逆光透射走 onBeforeCompile 注入: align^5 * transmission(instanceColor
// 通道编码 shade/tint, transmission 烘进颜色暖度+单独属性 aTrans)。
function sprayTexture(THREE, seed = 7) {
  const S = 128, data = new Uint8Array(S * S * 4);
  const r = rng(seed);
  const put = (x, y, v) => {
    if (x < 0 || y < 0 || x >= S || y >= S) return;
    const i = (y * S + x) * 4;
    data[i] = 255; data[i + 1] = 255; data[i + 2] = 255;
    data[i + 3] = Math.max(data[i + 3], Math.round(255 * v));
  };
  // 主枝条放射 + 侧针: 细线结构, alphaTest 后是枝条剪影不是实心卡
  for (let b = 0; b < 26; b++) {
    const a = (b / 26) * TAU + (r() - 0.5) * 0.4;
    const len = S * (0.3 + r() * 0.2);
    for (let s = 0; s < len; s += 1.4) {
      const t = s / len;
      const x = S / 2 + Math.cos(a) * s + Math.sin(t * 5 + b) * 2.2;
      const y = S / 2 + Math.sin(a) * s * 0.82;
      put(Math.round(x), Math.round(y), 0.95);
      const nl = 3 + (1 - t) * 7;
      for (const sgn of [-1, 1]) for (let n = 0; n < nl; n++) {
        put(Math.round(x + Math.cos(a + sgn * 0.9) * n),
          Math.round(y + Math.sin(a + sgn * 0.9) * n), 0.85);
      }
    }
  }
  const tex = new THREE.DataTexture(data, S, S);
  tex.needsUpdate = true;
  return tex;
}
function crossedCards(THREE) {
  const pos = [], nor = [], uv = [], idx = [];
  for (let k = 0; k < 3; k++) {
    const a = k * Math.PI / 3, c = Math.cos(a), s = Math.sin(a);
    const base = pos.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(x * c, y, x * s); nor.push(-s, 0.35, c);
      uv.push((x + 1) / 2, (y + 1) / 2);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
const hexRgb = (hex) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255,
  (hex & 255) / 255];

export function makeCanopy(THREE, forest, { keep = 1, sunDir = forest.recipe.sunDir,
  transmissionStrength = 0.55, withShafts = true, withDapple = false,
  field = null } = {}) {
  const p = forest.recipe;
  const plan = canopyLodPlan(forest, keep);
  const group = new THREE.Group();
  group.name = 'canopy';
  const sun = norm3(sunDir);
  // 簇
  const clusterGeo = crossedCards(THREE);
  const aTrans = new Float32Array(plan.clusters.length);
  const leafMat = new THREE.MeshStandardMaterial({
    map: sprayTexture(THREE, p.seed), alphaTest: 0.34,
    side: THREE.DoubleSide, roughness: 0.95, metalness: 0,
  });
  leafMat.onBeforeCompile = (sh) => {
    sh.uniforms.uSunDir = { value: new THREE.Vector3(...sun) };
    sh.uniforms.uTrans = { value: transmissionStrength };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>',
        '#include <common>\nattribute float aTrans;varying float vTrans;'
        + 'varying vec3 vWorldPos;')
      .replace('#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvTrans=aTrans;'
        + 'vWorldPos=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>',
        '#include <common>\nuniform vec3 uSunDir;uniform float uTrans;'
        + 'varying float vTrans;varying vec3 vWorldPos;')
      .replace('#include <opaque_fragment>',
        'vec3 Vv=normalize(cameraPosition-vWorldPos);'
        + 'float align=clamp(dot(Vv,-uSunDir),0.,1.);'
        + 'vec3 transCol=mix(vec3(.30,.42,.10),diffuseColor.rgb*3.0,.45);'
        + 'outgoingLight+=transCol*pow(align,5.)*vTrans*uTrans;\n'
        + '#include <opaque_fragment>');
  };
  leafMat.customProgramCacheKey = () => 'canopy-transmission';
  const clustersMesh = new THREE.InstancedMesh(clusterGeo, leafMat,
    Math.max(1, plan.clusters.length));
  clustersMesh.name = 'canopy-clusters';
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  const e = new THREE.Euler(), v3 = new THREE.Vector3(), sc = new THREE.Vector3();
  const base = hexRgb(p.leafColor), tip = hexRgb(p.tipColor);
  plan.clusters.forEach((cl, i) => {
    e.set(cl.pitch, cl.yaw, 0); q.setFromEuler(e);
    v3.set(...cl.pos);
    sc.set(cl.radius, cl.radius * cl.flat, cl.radius);
    m4.compose(v3, q, sc);
    clustersMesh.setMatrixAt(i, m4);
    const sh = 0.2 + cl.shade * 0.62;
    const warm = cl.transmission * 0.45 + cl.warm * 0.15;
    clustersMesh.setColorAt(i, new THREE.Color(
      lerp(base[0], tip[0], warm) * sh * cl.tint,
      lerp(base[1], tip[1], warm) * sh * cl.tint,
      lerp(base[2], tip[2], warm) * sh * cl.tint));
    aTrans[i] = cl.transmission;
  });
  clusterGeo.setAttribute('aTrans',
    new THREE.InstancedBufferAttribute(aTrans, 1));
  clustersMesh.count = plan.clusters.length;
  clustersMesh.castShadow = true; clustersMesh.receiveShadow = true;
  group.add(clustersMesh);
  // 干 + 枝: 实例圆柱沿段定向
  const cyl = new THREE.CylinderGeometry(0.72, 1, 1, 6, 1);
  cyl.translate(0, 0.5, 0);
  const barkMat = new THREE.MeshStandardMaterial({
    color: p.barkColor, roughness: 0.96, flatShading: true });
  const segs = [];
  for (const c of forest.crowns) {
    segs.push({ a: [c.x, -0.4, c.z],
      b: [c.x + Math.sin(c.leanAzimuth) * c.lean * c.height, c.height,
        c.z + Math.cos(c.leanAzimuth) * c.lean * c.height],
      r: c.trunkRadius });
  }
  for (const b of forest.branches) {
    segs.push({ a: b.points[0], b: b.points[1], r: b.r0 });
    segs.push({ a: b.points[1], b: b.points[2], r: (b.r0 + b.r1) / 2 });
  }
  const wood = new THREE.InstancedMesh(cyl, barkMat, Math.max(1, segs.length));
  wood.name = 'canopy-wood';
  const upAxis = new THREE.Vector3(0, 1, 0), dirV = new THREE.Vector3();
  segs.forEach((s, i) => {
    dirV.set(s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]);
    const len = dirV.length() || 0.001;
    q.setFromUnitVectors(upAxis, dirV.normalize());
    v3.set(...s.a); sc.set(s.r, len, s.r);
    m4.compose(v3, q, sc);
    wood.setMatrixAt(i, m4);
  });
  wood.count = segs.length;
  wood.castShadow = true; wood.receiveShadow = true;
  group.add(wood);
  // 叶层(高档): 小卡实例
  let leafMesh = null;
  if (plan.leaves.length) {
    const lg = new THREE.PlaneGeometry(1, 0.62);
    const lm = new THREE.MeshStandardMaterial({
      color: new THREE.Color(p.leafColor).lerp(new THREE.Color(p.tipColor), 0.35), roughness: 0.9, side: THREE.DoubleSide });
    leafMesh = new THREE.InstancedMesh(lg, lm, plan.leaves.length);
    leafMesh.name = 'canopy-leaves';
    plan.leaves.forEach((lf, i) => {
      e.set(lf.pitch, lf.yaw, 0); q.setFromEuler(e);
      v3.set(...lf.pos); sc.set(lf.size, lf.size, lf.size);
      m4.compose(v3, q, sc);
      leafMesh.setMatrixAt(i, m4);
    });
    group.add(leafMesh);
  }
  // 遮挡共享: 光斑地面 + 光束, 与纯核同场
  const occ = field || buildOcclusion(forest, { sunDir: sun });
  let shafts = [];
  if (withDapple) {
    const S = 128, data = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const wx = -p.areaW / 2 + (x / (S - 1)) * p.areaW;
      const wz = -p.areaD / 2 + (y / (S - 1)) * p.areaD;
      const t = sampleOcclusion(occ, wx, wz);
      const i = (y * S + x) * 4;
      data[i] = Math.round(255 * (0.13 + t * 0.5));
      data[i + 1] = Math.round(255 * (0.16 + t * 0.46));
      data[i + 2] = Math.round(255 * (0.08 + t * 0.26));
      data[i + 3] = 255;
    }
    const tex = new THREE.DataTexture(data, S, S);
    tex.needsUpdate = true;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(p.areaW, p.areaD),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.name = 'canopy-dapple-ground';
    ground.receiveShadow = true;
    group.add(ground);
  }
  if (withShafts) {
    shafts = lightShafts(occ, forest);
    if (shafts.length) {
      const S = 64, data = new Uint8Array(S * S * 4);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const u = x / (S - 1), vv = y / (S - 1);
        const a = Math.pow(Math.sin(Math.PI * u), 2.4) * Math.pow(vv, 1.4) * 0.34;
        const i = (y * S + x) * 4;
        data[i] = 255; data[i + 1] = 240; data[i + 2] = 200;
        data[i + 3] = Math.round(255 * a);
      }
      const tex = new THREE.DataTexture(data, S, S);
      tex.needsUpdate = true;
      const shaftMat = new THREE.MeshBasicMaterial({
        map: tex, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
      const shaftGeo = new THREE.PlaneGeometry(1, 1);
      shaftGeo.translate(0, 0.5, 0);
      const shaftMesh = new THREE.InstancedMesh(shaftGeo, shaftMat,
        shafts.length * 2);
      shaftMesh.name = 'canopy-shafts';
      shafts.forEach((s, i) => {
        const len = Math.hypot(s.top[0] - s.ground[0],
          s.top[1] - s.ground[1], s.top[2] - s.ground[2]);
        for (let k = 0; k < 2; k++) {
          dirV.set(s.top[0] - s.ground[0], s.top[1] - s.ground[1],
            s.top[2] - s.ground[2]).normalize();
          q.setFromUnitVectors(upAxis, dirV);
          const roll = new THREE.Quaternion()
            .setFromAxisAngle(upAxis, k * Math.PI / 2 + i);
          q.multiply(roll);
          v3.set(...s.ground);
          sc.set(s.radius * 2, len, 1);
          m4.compose(v3, q, sc);
          shaftMesh.setMatrixAt(i * 2 + k, m4);
          shaftMesh.setColorAt(i * 2 + k,
            new THREE.Color(s.intensity, s.intensity, s.intensity));
        }
      });
      shaftMesh.renderOrder = 8;
      group.add(shaftMesh);
    }
  }
  return {
    group, field: occ, shafts,
    stats: {
      draws: group.children.length, clusters: plan.clusters.length,
      leaves: plan.leaves.length, woodSegments: segs.length,
      shafts: shafts.length, triEstimate: plan.triEstimate,
    },
  };
}
export const canopy = makeCanopy; // 名词工厂兼容别名
