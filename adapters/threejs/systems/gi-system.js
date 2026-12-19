// gi-system.js @approx — 全局光照(间接光)系统层: SH 辐照度探针网格 + 一次反弹填充 + 自动曝光
// 病灶: 只有 IBL/半球光 = 全场同一份环境光, 红墙旁的地面不带红、屋檐下与
//   空地同亮, 阴影侧是均匀灰而不是被周围表面染过的颜色——这就是"没有 GI"的读感。
// 三件:
//   1) SH L2 辐照度探针: 在场景若干点捕获 cubemap(HDR 线性), 投影成 9 系数/通道,
//      逐 mesh 按位置三线性混合探针, 注入 indirectDiffuse。探针捕获的是
//      "该点看到的全部表面反弹", 一次捕获 ≈ 一次反弹的漫反射 GI。
//   2) 一次反弹填充光 bounceFill: 无探针时的廉价档——由主导反弹面(地面/大墙)
//      的平均出射度推导方向填充, 色随反弹面走, 不是另编一组色。
//   3) 自动曝光 autoExposure: HDR 线性亮度对数均值 -> EV 偏移, 时间常数平滑,
//      钳制防雪景/夜景抽风。与 EV 标定(lighting.js)分工: EV 定基准, 本件只做
//      ±档内适应, 不是拿曝光救价值场塌陷。
// 诚实边界: 探针是静态捕获(动态物不进反弹, 移动光源须重捕); SH L2 只存低频
//   漫反射, 无镜面 GI(镜面仍靠 IBL/SSR/Reflector)。漏光治理: 调用方声明
//   AABB 遮挡体后, 采样段穿墙的探针权重清零并只在可见探针间重归一; 埋在
//   遮挡体内的探针标 invalid 剔除。未声明的薄墙/斜墙仍会漏, 接收面还须在
//   隔墙处切分且边长不大于探针间距一半, 否则顶点间插值会跨墙渗色。
// 精确度 @approx: SH 投影/求值是解析式(@exact 级数学), 探针密度/混合/曝光带
//   为起始预算须场景标定。THREE 注入, 纯函数核可单测。

// ---- SH L2 基函数(实球谐, 9 系数) ----
// 顺序: [00, 1-1(y), 10(z), 11(x), 2-2(xy), 2-1(yz), 20(3z^2-1), 21(xz), 22(x^2-y^2)]
const K = [0.28209479, 0.48860251, 0.48860251, 0.48860251,
  1.09254843, 1.09254843, 0.31539157, 1.09254843, 0.54627422];
export function shBasis([x, y, z]) {
  return [K[0], K[1] * y, K[2] * z, K[3] * x,
    K[4] * x * y, K[5] * y * z, K[6] * (3 * z * z - 1),
    K[7] * x * z, K[8] * (x * x - y * y)];
}
// 余弦瓣卷积系数 A_l: L0=π, L1=2π/3, L2=π/4。辐照度 E(n)=Σ A_l·c_lm·Y_lm(n)。
const A = [Math.PI, 2 * Math.PI / 3, 2 * Math.PI / 3, 2 * Math.PI / 3,
  Math.PI / 4, Math.PI / 4, Math.PI / 4, Math.PI / 4, Math.PI / 4];

// 样本投影: samples=[{dir:[x,y,z](单位), rgb:[r,g,b](线性 HDR 辐射亮度), weight(立体角)}]
// 返回 coeffs: 9×[r,g,b]。weight 总和应≈4π(全方向覆盖), 缺方向=该方向辐射为 0。
export function projectSH(samples) {
  const c = Array.from({ length: 9 }, () => [0, 0, 0]);
  for (const s of samples) {
    const y = shBasis(s.dir), w = s.weight;
    for (let i = 0; i < 9; i++) for (let ch = 0; ch < 3; ch++)
      c[i][ch] += s.rgb[ch] * y[i] * w;
  }
  return c;
}
// 求值: 返回 E(n)/π, 漫反射出射 = albedo × 本返回值(Lambert /π 已约掉)。
export function evalSHIrradiance(coeffs, n) {
  const y = shBasis(n), out = [0, 0, 0];
  for (let i = 0; i < 9; i++) {
    const f = A[i] * y[i] / Math.PI;
    for (let ch = 0; ch < 3; ch++) out[ch] += coeffs[i][ch] * f;
  }
  return out.map(v => Math.max(0, v));
}
export const blendSH = (list) => { // list=[{coeffs, weight}], 权重归一
  const tw = list.reduce((s, e) => s + e.weight, 0) || 1;
  const c = Array.from({ length: 9 }, () => [0, 0, 0]);
  for (const e of list) for (let i = 0; i < 9; i++) for (let ch = 0; ch < 3; ch++)
    c[i][ch] += e.coeffs[i][ch] * e.weight / tw;
  return c;
};

// ---- 探针网格 ----
export function makeProbeGrid({ min, max, counts }) { // counts=[nx,ny,nz]
  const probes = [];
  for (let iz = 0; iz < counts[2]; iz++) for (let iy = 0; iy < counts[1]; iy++)
    for (let ix = 0; ix < counts[0]; ix++) {
      const f = i => counts[i] === 1 ? 0.5 : [ix, iy, iz][i] / (counts[i] - 1);
      probes.push({ pos: [0, 1, 2].map(i => min[i] + (max[i] - min[i]) * f(i)), coeffs: null });
    }
  return { min, max, counts, probes };
}
// 三线性混合权重(纯函数): 返回 [{index, weight}], 网格外钳到边缘探针。
export function probeWeights(grid, pos) {
  const { min, max, counts } = grid, axes = [];
  for (let i = 0; i < 3; i++) {
    const span = max[i] - min[i] || 1;
    const t = Math.min(1, Math.max(0, (pos[i] - min[i]) / span)) * (counts[i] - 1);
    const i0 = Math.min(counts[i] - 1, Math.floor(t));
    axes.push([i0, Math.min(counts[i] - 1, i0 + 1), t - i0]);
  }
  const out = [];
  for (const [iz, wz] of [[axes[2][0], 1 - axes[2][2]], [axes[2][1], axes[2][2]]])
    for (const [iy, wy] of [[axes[1][0], 1 - axes[1][2]], [axes[1][1], axes[1][2]]])
      for (const [ix, wx] of [[axes[0][0], 1 - axes[0][2]], [axes[0][1], axes[0][2]]]) {
        const w = wx * wy * wz;
        if (w > 1e-6) out.push({ index: ix + counts[0] * (iy + counts[1] * iz), weight: w });
      }
  return out;
}
// ---- 探针漏光治理: AABB 遮挡体可见性权重 ----
// occluder={min:[x,y,z],max:[x,y,z]}。只认调用方声明的实体隔墙; 薄片/斜墙
// 须先包成 AABB 或分网格。padding 把墙体略扩, 防采样点贴墙时擦边穿透。
export function pointInBox(pos, box, padding = 0) {
  return pos.every((v, i) => v > box.min[i] - padding && v < box.max[i] + padding);
}
// 线段与 AABB 内部相交(slab 法)。端点在墙内也算遮挡; 仅擦过表面不算,
// 避免接收面与探针同侧贴墙时被自己的墙误杀。
export function segmentIntersectsBox(a, b, box, padding = 0.001) {
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 3; i++) {
    const lo = box.min[i] - padding, hi = box.max[i] + padding;
    const d = b[i] - a[i];
    if (Math.abs(d) < 1e-9) {
      if (a[i] <= lo || a[i] >= hi) return false;
      continue;
    }
    let ta = (lo - a[i]) / d, tb = (hi - a[i]) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 >= t1) return false;
  }
  return t1 > 0 && t0 < 1;
}
export const probeVisibleFrom = (pos, probePos, occluders = []) =>
  !occluders.some(box => segmentIntersectsBox(pos, probePos, box));
// 标记埋进实体里的探针: 捕获点在墙内看到的是墙内表面, 必须剔除而不是混合。
export function validateProbePlacement(grid, occluders = []) {
  let invalid = 0;
  for (const probe of grid.probes) {
    probe.invalid = occluders.some(box => pointInBox(probe.pos, box));
    if (probe.invalid) invalid++;
  }
  return { total: grid.probes.length, invalid, valid: grid.probes.length - invalid };
}
// 带审计的采样: 返回混合系数 + 可见/被遮权重。可见权重过低时回退到最近的
// 可见探针(仍在同侧), 绝不为了凑满权重把墙后探针放回来; 全不可见返回 null。
export function sampleProbeGridDetailed(grid, pos, { occluders = [], normal = null, normalBias = 0 } = {}) {
  const samplePos = normal && normalBias
    ? pos.map((v, i) => v + normal[i] * normalBias) : pos;
  const entries = probeWeights(grid, samplePos)
    .filter(e => grid.probes[e.index].coeffs || grid.probes[e.index].invalid)
    .map(e => ({
      ...e,
      visible: !grid.probes[e.index].invalid
        && probeVisibleFrom(samplePos, grid.probes[e.index].pos, occluders),
    }));
  const visible = entries.filter(e => e.visible);
  const visibleWeight = visible.reduce((s, e) => s + e.weight, 0);
  const occludedWeight = entries.filter(e => !e.visible).reduce((s, e) => s + e.weight, 0);
  if (visibleWeight > 1e-4) {
    return {
      coeffs: blendSH(visible.map(e => ({ coeffs: grid.probes[e.index].coeffs, weight: e.weight }))),
      visibleWeight, occludedWeight, fallback: false,
      used: visible.map(e => e.index),
    };
  }
  let best = null, bestD2 = Infinity;
  grid.probes.forEach((probe, index) => {
    if (!probe.coeffs || probe.invalid) return;
    if (!probeVisibleFrom(samplePos, probe.pos, occluders)) return;
    const d2 = probe.pos.reduce((s, v, i) => s + (v - samplePos[i]) ** 2, 0);
    if (d2 < bestD2) { bestD2 = d2; best = index; }
  });
  if (best === null) return { coeffs: null, visibleWeight, occludedWeight, fallback: false, used: [] };
  return {
    coeffs: grid.probes[best].coeffs, visibleWeight, occludedWeight,
    fallback: true, used: [best],
  };
}
export function sampleProbeGrid(grid, pos, options = {}) {
  return sampleProbeGridDetailed(grid, pos, options).coeffs;
}

// cubemap 面像素 -> SH 样本(纯函数): faces=6×{data:Float32Array RGBA 线性, size}
// 面序 +X,-X,+Y,-Y,+Z,-Z(THREE CubeCamera 约定), 逐 texel 方向+立体角权重。
const FACE_DIR = [
  (u, v) => [1, -v, -u], (u, v) => [-1, -v, u],
  (u, v) => [u, 1, v], (u, v) => [u, -1, -v],
  (u, v) => [u, -v, 1], (u, v) => [-u, -v, -1],
];
export function cubeFacesToSamples(faces) {
  const samples = [];
  faces.forEach((face, fi) => {
    const n = face.size;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = (2 * (x + 0.5) / n) - 1, v = (2 * (y + 0.5) / n) - 1;
      const d = FACE_DIR[fi](u, v), len = Math.hypot(...d);
      const o = (y * n + x) * 4;
      samples.push({
        dir: d.map(c => c / len),
        rgb: [face.data[o], face.data[o + 1], face.data[o + 2]],
        // texel 立体角 ≈ (4/n²)/(1+u²+v²)^1.5, 全面总和≈4π
        weight: (4 / (n * n)) / Math.pow(1 + u * u + v * v, 1.5),
      });
    }
  });
  return samples;
}

// ---- 一次反弹填充(廉价档) ----
// surfaces=[{albedo:[r,g,b]线性, area, irradiance:[r,g,b](E/π 口径), normal:[x,y,z]}]
// 出射度 B=albedo×irradiance; 按面积加权平均色 + 面积加权平均方向 -> 填充光参数。
// 强度起始带: 反弹填充 ≈ 主光 0.08-0.25, 超 0.3 判洗白(同 ambient 预算纪律)。
export function bounceFill(surfaces, { strength = 1 } = {}) {
  let tw = 0; const col = [0, 0, 0], dir = [0, 0, 0];
  for (const s of surfaces) {
    const w = s.area; tw += w;
    for (let ch = 0; ch < 3; ch++) col[ch] += s.albedo[ch] * s.irradiance[ch] * w;
    for (let i = 0; i < 3; i++) dir[i] += s.normal[i] * w;
  }
  if (!tw) return { rgb: [0, 0, 0], dir: [0, 1, 0], intensity: 0 };
  const rgb = col.map(v => v / tw * strength);
  const len = Math.hypot(...dir) || 1;
  return { rgb, dir: dir.map(v => v / len), intensity: Math.max(...rgb) };
}

// ---- ambient × strength 二维标定(预算分账的量化版) ----
// 实测: 黄昏窄巷 6×5 网格(ambient 半球强度 0.05-0.62 × strength 0-1.4,
// 基线无 GI ambient 0.62)。全场 meanR 相对基线增量线性可分:
//   deltaPct ≈ -6.4 + 16.0·strength + 11.3·ambient  (最大误差 0.61pp)
// 兑换率: strength +0.1 ≈ +1.6pp, ambient -0.1 ≈ -1.13pp; strength +0.3
// 需 ambient -0.42 补偿——ambient 已降到 0.3 时无账可扣, strength 1.1 在
// 该场景任何 ambient 下都破 +10% 双份线(ambient 0.05 仍 +11.7%)。
// 染色纯度随 ambient 降低而升(蓝环境稀释反弹色): 同 strength 0.8,
// 青墙 R/B 在 ambient 0.62/0.3/0.2/0.12/0.05 时为 0.68/0.90/1.05/1.23/1.50;
// 代价阴影亮度 -2.4/0.1ambient。系数已跨场景验证(2026-12-16 檐下
// 庭院间接主导场景 9 格, 预测误差 ≤1.22pp, 间接主导不放大系数;
// 贴线格留 ~1pp 余量)。但感知最优 strength 按间接面画面占比分带:
// 窄条阴影 0.55-0.8, 大面积檐下/室内外同框 0.35-0.55(檐下盲评
// s0.55 最优、s0.8 洗白)。探针密度: 遮挡梯度场景 coarse 低读约
// 11%, 间距小于檐深/墙距量级(mid 档)即封顶。@approx。
export const AMBIENT_STRENGTH_CALIB = {
  intercept: -6.4, perStrength: 16.0, perAmbient: 11.3, baseAmbient: 0.62,
  // 可行前沿(双份线内+阴影亮度不低于基线, 按染色排序的实测格)
  frontier: [
    { ambient: 0.05, strength: 0.8, tealRB: 1.50, meanRDeltaPct: 7.1 },
    { ambient: 0.12, strength: 0.8, tealRB: 1.23, meanRDeltaPct: 7.9 },
    { ambient: 0.20, strength: 0.8, tealRB: 1.05, meanRDeltaPct: 8.9 },
    { ambient: 0.30, strength: 0.55, tealRB: 0.75, meanRDeltaPct: 5.9 },
  ],
};
export function ambientStrengthCheck({ ambient, strength, maxDeltaPct = 10,
  calib = AMBIENT_STRENGTH_CALIB } = {}) {
  const deltaPct = calib.intercept + calib.perStrength * strength + calib.perAmbient * ambient;
  // 给定 strength 时双份线内 ambient 上限; 给定 ambient 时 strength 上限
  const maxAmbient = (maxDeltaPct - calib.intercept - calib.perStrength * strength) / calib.perAmbient;
  const maxStrength = (maxDeltaPct - calib.intercept - calib.perAmbient * ambient) / calib.perStrength;
  return {
    deltaPct, withinBudget: deltaPct <= maxDeltaPct, maxDeltaPct,
    maxAmbient, maxStrength,
    // ambient 扣到 0 仍破线 = strength 本身超预算, 降 ambient 救不回
    strengthAloneOver: maxAmbient < 0,
  };
}

// ---- ambient 按阴影墙画面占比分档(2026-12-16 茶馆 held-out 教训) ----
// 病灶: ambient 带 0.12-0.25 源自 gi-eaves(间接面窄条), 用到整面阴影墙
// 场景(茶馆檐下后墙)时 skill 版比 bare 更暗(暗带 0.46 vs 0.31, 后墙
// 近黑带), 而双份账面 delta 只有约 +5% 完全在线内——双份线管上限,
// 管不了阴影墙下限。ambient 下限由阴影墙占比定, 上限由双份线定,
// 两者冲突时不许压 ambient, 改补 bounceFill(朝阴影墙的定向反弹填充,
// 只抬阴影面不抬全场)或降 strength。shadowWallShare 估法: declare
// 预估构图占比, 成品用 first-draft-gate form 的 shadowWall 实测复核
// (最大暗连通域占画面比)。分档 @approx, 起始带须新题复测回写。
export const SHADOW_WALL_TIERS = [
  { maxShare: 0.15, tier: 'narrow', ambient: [0.12, 0.20], strength: [0.55, 0.80], bounceFill: 'none' },
  { maxShare: 0.35, tier: 'band', ambient: [0.20, 0.32], strength: [0.45, 0.65], bounceFill: 'optional' },
  { maxShare: 0.55, tier: 'wall', ambient: [0.32, 0.45], strength: [0.35, 0.55], bounceFill: 'or-ambient-low' },
  { maxShare: 1.01, tier: 'dominant', ambient: [0.40, 0.55], strength: [0.35, 0.50], bounceFill: 'mandatory' },
];
export function ambientForShadowWall({ shadowWallShare, ambient, strength,
  bounceFill = false } = {}) {
  const t = SHADOW_WALL_TIERS.find(x => shadowWallShare < x.maxShare)
    || SHADOW_WALL_TIERS[SHADOW_WALL_TIERS.length - 1];
  const out = { tier: t.tier, shadowWallShare,
    ambientRange: t.ambient, strengthRange: t.strength,
    bounceFill: t.bounceFill,
    // wall 档二选一: ambient 进带, 或 ambient 0.20-0.30 + bounceFill
    altAmbientRange: t.tier === 'wall' ? [0.20, 0.30] : null };
  if (ambient != null) {
    const inBand = ambient >= t.ambient[0] && ambient <= t.ambient[1];
    const altOk = t.tier === 'wall' && bounceFill
      && ambient >= 0.20 && ambient <= 0.30;
    out.ambientOk = inBand || altOk;
    out.ambientVerdict = out.ambientOk ? 'OK'
      : ambient < t.ambient[0]
        ? 'LOW: 阴影墙将近黑, 抬 ambient 或补 bounceFill, 不许只按双份线压 ambient'
        : 'HIGH: 查双份线与洗白';
  }
  if (strength != null)
    out.strengthOk = strength >= t.strength[0] && strength <= t.strength[1];
  if (ambient != null && strength != null)
    out.budget = ambientStrengthCheck({ ambient, strength });
  return out;
}

// ---- 自动曝光 ----
// luminances: HDR 线性亮度样本; 对数均值(几何均值)抗高光点污染。
// targetEVOffset: 把几何均值拉到 key(默认 0.18 中灰)的 EV 偏移, 钳 ±maxStops。
export function autoExposureOffset(luminances, { key = 0.18, maxStops = 2 } = {}) {
  const xs = luminances.filter(v => v > 1e-6);
  if (!xs.length) return 0;
  const geo = Math.exp(xs.reduce((s, v) => s + Math.log(v), 0) / xs.length);
  const stops = Math.log2(key / geo);
  return Math.min(maxStops, Math.max(-maxStops, stops));
}
// 时间适应: 指数平滑, tau 秒(亮适应快 0.4s / 暗适应慢 1.2s 起始带)。
export const adaptExposure = (current, target, dt, tau = 0.8) =>
  current + (target - current) * (1 - Math.exp(-dt / tau));
export const exposureMultiplier = stops => Math.pow(2, stops);

// ---- THREE 侧: 探针捕获 + 注入 ----
// 在每个探针点用 CubeCamera 捕获 HDR 线性场景(临时关 tonemap/输出变换/旧 env
// 防反馈, 同 post-system sceneCubemapIBL 纪律), 读回 6 面投影 SH。
// hide: 捕获时隐藏的对象(探针自身标记/前景大物); size 16 足够(SH 只存低频)。
// 捕获成本纪律(2026-12-16 茶馆 held-out 实证): 探针数×6 面×全场 draw,
// 小件场景(500 draw)SwiftShader 数分钟不返回。两件必做: 阴影图冻结
// (捕获期间光源不动, 每面重渲阴影是纯浪费) 与调用方 hide 小件 LOD
// (SH 只存低频, 小道具对辐照度贡献可忽略)。冻结后首面强制更新一次。
export function captureProbes(THREE, renderer, scene, grid, { size = 16, near = 0.1, far = 200, hide = [], occluders = [], simplifyMaterials = false } = {}) {
  validateProbePlacement(grid, occluders);
  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType });
  const cam = new THREE.CubeCamera(near, far, rt);
  const prevEnv = scene.environment, prevTone = renderer.toneMapping, prevCS = renderer.outputColorSpace;
  const prevShadowAuto = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  scene.environment = null;
  const hidden = hide.filter(o => o.visible); hidden.forEach(o => o.visible = false);
  // 材质简化(可选): Physical 多贴图材质逐探针面重跑是捕获成本大头,
  // SH 低频只需 albedo/roughness/emissive, 换 Standard 共享贴图捕获后恢复
  const swapped = [];
  if (simplifyMaterials) {
    const cache = new Map();
    scene.traverse(o => {
      if (!o.isMesh || !o.material?.isMeshPhysicalMaterial) return;
      if (!cache.has(o.material)) {
        const m = o.material;
        cache.set(m, new THREE.MeshStandardMaterial({
          map: m.map, color: m.color, roughness: m.roughness, metalness: m.metalness,
          emissive: m.emissive, emissiveIntensity: m.emissiveIntensity,
          transparent: m.transparent, opacity: m.opacity, side: m.side,
          vertexColors: m.vertexColors }));
      }
      swapped.push([o, o.material]);
      o.material = cache.get(o.material);
    });
  }
  const buf = new Uint16Array(size * size * 4);
  for (const probe of grid.probes) {
    if (probe.invalid) { probe.coeffs = null; continue; }
    cam.position.set(...probe.pos);
    cam.update(renderer, scene);
    const faces = [];
    for (let f = 0; f < 6; f++) {
      renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf, f);
      const data = new Float32Array(size * size * 4);
      for (let i = 0; i < buf.length; i++) data[i] = THREE.DataUtils.fromHalfFloat(buf[i]);
      faces.push({ data, size });
    }
    probe.coeffs = projectSH(cubeFacesToSamples(faces));
  }
  hidden.forEach(o => o.visible = true);
  for (const [o, m] of swapped) o.material = m;
  renderer.shadowMap.autoUpdate = prevShadowAuto;
  renderer.shadowMap.needsUpdate = true;
  scene.environment = prevEnv; renderer.toneMapping = prevTone; renderer.outputColorSpace = prevCS;
  rt.dispose();
  return grid;
}

// 注入探针 GI: indirectDiffuse += albedo×E(n)/π。
// mode='vertex'(默认): CPU 逐顶点按世界坐标混合 SH 并写入 9 个 vec3 属性,
//   大地面/长墙才有距墙衰减梯度; 接收面须细分(边长≤探针间距/2)且在隔墙
//   处切分。mode='mesh': 旧档, 整 mesh 共用中心系数, 只适合小件。
// occluders: AABB 隔墙列表, 穿墙探针权重清零(漏光治理); normalBias 沿法线
//   抬采样点防贴墙自遮。骨骼/实例化 mesh 自动退 mesh 档(顶点世界坐标不成立)。
// 与 scene.environment IBL 分工: IBL 管镜面+远景漫反射, 探针管近场反弹染色;
// 同开时须降 env 漫反射权重防双份环境光。strength 起始 0.6-1.0。
// 返回审计对象 {meshes, vertexMeshes, fallbackMeshes, invalidProbes,
//   occludedWeight, fallbackSamples}; 旧调用方只数 meshes 时取 .meshes。
export function applyProbeGI(THREE, scene, grid, {
  strength = 0.8, occluders = [], mode = 'vertex', normalBias = 0.03,
} = {}) {
  const audit = {
    meshes: 0, vertexMeshes: 0, fallbackMeshes: 0,
    invalidProbes: validateProbePlacement(grid, occluders).invalid,
    occludedWeight: 0, fallbackSamples: 0, samples: 0,
  };
  scene.updateMatrixWorld(true);
  const targets = [];
  scene.traverse(o => {
    if (o.isMesh && o.material?.isMeshStandardMaterial && !o.userData.noGI) targets.push(o);
  });
  for (const o of targets) {
    const useVertex = mode === 'vertex' && !o.isSkinnedMesh && !o.isInstancedMesh
      && o.geometry?.attributes?.position;
    let centerCoeffs = null;
    if (useVertex) {
      o.geometry = o.geometry.clone();
      const pos = o.geometry.attributes.position;
      const nrm = o.geometry.attributes.normal;
      const arrays = Array.from({ length: 9 }, () => new Float32Array(pos.count * 3));
      const v = new THREE.Vector3(), nv = new THREE.Vector3();
      const normalMatrix = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
      let any = false;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        let normal = null;
        if (nrm) {
          nv.fromBufferAttribute(nrm, i).applyMatrix3(normalMatrix).normalize();
          normal = [nv.x, nv.y, nv.z];
        }
        const s = sampleProbeGridDetailed(grid, [v.x, v.y, v.z],
          { occluders, normal, normalBias });
        audit.samples++; audit.occludedWeight += s.occludedWeight;
        if (s.fallback) audit.fallbackSamples++;
        if (!s.coeffs) continue;
        any = true;
        for (let k = 0; k < 9; k++) arrays[k].set(s.coeffs[k], i * 3);
      }
      if (!any) continue;
      arrays.forEach((arr, k) =>
        o.geometry.setAttribute('aGI' + k, new THREE.BufferAttribute(arr, 3)));
      audit.vertexMeshes++;
    } else {
      const center = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
      const s = sampleProbeGridDetailed(grid, [center.x, center.y, center.z], { occluders });
      audit.samples++; audit.occludedWeight += s.occludedWeight;
      if (s.fallback) audit.fallbackSamples++;
      centerCoeffs = s.coeffs;
      if (!centerCoeffs) continue;
      audit.fallbackMeshes++;
    }
    const mat = o.material = o.material.clone();
    if (mat.userData.giInjected) continue;
    mat.userData.giInjected = true;
    const prevCompile = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, renderer) => {
      if (prevCompile) prevCompile(sh, renderer);
      sh.uniforms.uGIStrength = { value: strength };
      if (!useVertex) sh.uniforms.uGICoeffs = { value: centerCoeffs.map(c => new THREE.Vector3(...c)) };
      const coeffDecl = useVertex
        ? Array.from({ length: 9 }, (_, k) => `attribute vec3 aGI${k}; varying vec3 vGI${k};`).join('\n')
        : '';
      const coeffPass = useVertex
        ? Array.from({ length: 9 }, (_, k) => `vGI${k} = aGI${k};`).join('\n')
        : '';
      const fragDecl = useVertex
        ? Array.from({ length: 9 }, (_, k) => `varying vec3 vGI${k};`).join('\n')
        : 'uniform vec3 uGICoeffs[9];';
      const coeffAt = useVertex
        ? (k => `vGI${k}`)
        : (k => `uGICoeffs[${k}]`);
      const terms = Array.from({ length: 9 }, (_, k) => `${coeffAt(k)} * (a[${k}]*y[${k}])`).join(' + ');
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          varying vec3 vGIWorldNormal;
          ${coeffDecl}`)
        .replace('#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
           vGIWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
           ${coeffPass}`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vGIWorldNormal; uniform float uGIStrength;
          ${fragDecl}
          vec3 giIrradiance(vec3 n){
            float y[9]; y[0]=0.28209479; y[1]=0.48860251*n.y; y[2]=0.48860251*n.z;
            y[3]=0.48860251*n.x; y[4]=1.09254843*n.x*n.y; y[5]=1.09254843*n.y*n.z;
            y[6]=0.31539157*(3.0*n.z*n.z-1.0); y[7]=1.09254843*n.x*n.z;
            y[8]=0.54627422*(n.x*n.x-n.y*n.y);
            float a[9]; a[0]=1.0; a[1]=0.6666667; a[2]=0.6666667; a[3]=0.6666667;
            a[4]=0.25; a[5]=0.25; a[6]=0.25; a[7]=0.25; a[8]=0.25;
            vec3 e = ${terms};
            return max(e, vec3(0.0));
          }`)
        .replace('#include <aomap_fragment>',
          `#include <aomap_fragment>
           reflectedLight.indirectDiffuse += diffuseColor.rgb *
             giIrradiance(normalize(vGIWorldNormal)) * uGIStrength;`);
    };
    mat.customProgramCacheKey = () => useVertex ? 'gi-probe-vertex' : 'gi-probe-mesh';
    audit.meshes++;
  }
  return audit;
}
