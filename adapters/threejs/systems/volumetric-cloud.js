// systems/volumetric-cloud @approx PARTIAL — 体积云 raymarch 生成件
// (补 systems/weather-system 的诚实边界「2D 云+解析云影非体积云
// raymarch」;天气状态机/降水/雾仍归 weather-system,天空外观可与
// systems/skybox 二选一或本件 background 模式自带梯度天+太阳盘)。
// 机制提炼自公开原理原创重写:Schneider/Hillaire 云密度场
// (coverage remap + 高度梯度 + Worley 花椰菜调制/侵蚀沟槽 +
// weather 低频场;纯值噪声 fbm 云形偏团块,2026-12-18 实渲短板
// 修复:worleyAmt=0 关 Worley 作 bypass 对照)、
// Beer-Lambert 前向积分、双瓣 Henyey-Greenstein 相位、
// 多重散射八度近似(衰减/相位/权重逐八度放松)、powder 边缘
// 暗化、太阳方向短程光照 march、时序累积(半分辨率历史 RT +
// 方向重投影 + IGN 抖动 + 历史钳制)。无烘焙 3D 噪声纹理:
// 整数哈希值噪声 CPU/GLSL 同公式同种子,可逐像素对照。
// 尺度不变性:长度整体缩放 s 时 baseFreq/detailFreq/weatherScale
// 除以 s、density(消光系数 σ,1/m)除以 s,画面不变。
// 诚实边界:单层云 slab(无多层/卷云独立层)、无大气散射 LUT、
// 无云影投射到地面(云影仍 weather-system 解析式)、时序重投影
// 为远层近似(入云/近云时权重自动降低但仍有拖影风险)、场景
// 深度遮挡靠 background 模式先画+不写深度(透明物体排序不保证)、
// 真 GPU 帧时间 UNVERIFIED(SwiftShader 小分辨率实渲见 validation)。

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clamp01 = v => clamp(v, 0, 1);
const mix = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, v) => {
  const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t);
};
const remap01 = (v, lo, hi) => clamp01((v - lo) / Math.max(hi - lo, 1e-6));

// ---------- 预设(物理尺度:米;σ 为消光系数 1/m,estimated) ----------
export const CLOUD_PRESETS = {
  // 晴天积云:覆盖三成、云底平云顶圆、边缘侵蚀明显
  cumulusFair: { base: 1100, thickness: 850, coverage: 0.34,
    density: 0.030, baseFreq: 1 / 780, detailFreq: 1 / 95,
    // erosion 0.55:2026-12-18 iterate R2 盲评胜 0.42(3.25:2.75),范围 0.52-0.58 按场景尺度复核;其余预设未测不连带
    erosion: 0.55, weatherScale: 1 / 5200, weatherAmp: 0.55,
    type: 0.85, wind: [6, 1.5], worleyAmt: 0.85, worleyScale: 3.0 },
  // 层积云:覆盖高、顶平、底起伏小、侵蚀弱、Worley 弱(层状)
  stratocumulus: { base: 750, thickness: 420, coverage: 0.72,
    density: 0.045, baseFreq: 1 / 1100, detailFreq: 1 / 160,
    erosion: 0.22, weatherScale: 1 / 7000, weatherAmp: 0.35,
    type: 0.15, wind: [9, 2], worleyAmt: 0.45, worleyScale: 2.2 },
  // 风暴云墙:近全覆盖、厚、σ 大(暗部靠 ambient 托底,非黑死)
  storm: { base: 650, thickness: 1600, coverage: 0.92,
    density: 0.055, baseFreq: 1 / 950, detailFreq: 1 / 120,
    erosion: 0.35, weatherScale: 1 / 6000, weatherAmp: 0.25,
    type: 0.65, wind: [14, 4], worleyAmt: 0.7, worleyScale: 2.6 },
  // 高云薄层:σ 小、侵蚀强成絮状;非真卷云冰晶相位,PARTIAL
  cirrusThin: { base: 5200, thickness: 700, coverage: 0.42,
    density: 0.0045, baseFreq: 1 / 1600, detailFreq: 1 / 220,
    erosion: 0.62, weatherScale: 1 / 9000, weatherAmp: 0.6,
    type: 0.3, wind: [18, 3], worleyAmt: 0.35, worleyScale: 2.0 },
};

export function cloudParams(overrides = {}) {
  const p = { ...CLOUD_PRESETS.cumulusFair,
    seed: 7, sunDir: [0.45, 0.62, -0.64], sunColor: [1.0, 0.95, 0.88],
    // sunIntensity 7:iterate R3 盲评胜 10(3.75:3.00,whiteFrac .227->.174);范围 6.5-8 按时段/EV 标定不锁死,正午高 EV 取上沿、黄昏取下沿
    sunIntensity: 7, skyZenith: [0.16, 0.34, 0.66],
    skyHorizon: [0.72, 0.80, 0.90], groundColor: [0.32, 0.34, 0.30],
    ambientTop: [0.52, 0.60, 0.76], ambientBottom: [0.40, 0.43, 0.48],
    phaseG1: 0.80, phaseG2: -0.30, phaseMix: 0.70,
    msOctaves: 3, powderAmt: 0.85,
    // 值噪声 fbm 分布集中于 0.5±0.1(实测分位),须对比度整形
    // 才有 Perlin-Worley 式宽分布,否则 coverage remap 几乎全空
    shapeContrast: 2.2, weatherContrast: 1.7, detailContrast: 1.6,
    // Worley 花椰菜:worleyAmt 0=旧值噪声场(bypass),1=全量;
    // worleyScale=基础 Worley 频率/baseFreq(无量纲,尺度不变)
    worleyAmt: 0.85, worleyScale: 3.0,
    steps: 64, lightSteps: 6, maxDistance: 60000,
    ...overrides };
  const sl = Math.hypot(...p.sunDir) || 1;
  p.sunDir = p.sunDir.map(v => v / sl);
  p.coverage = clamp01(p.coverage);
  p.type = clamp01(p.type);
  p.worleyAmt = clamp01(p.worleyAmt ?? 0.85);
  p.worleyScale = Math.max(p.worleyScale ?? 3.0, 0.1);
  return p;
}

// ---------- 整数哈希值噪声(CPU/GLSL 同公式,种子流独立) ----------
// uint32 哈希:JS Math.imul 与 GLSL uint 乘法同为模 2^32,格点值
// 逐位一致;插值 float64 vs float32 差异 <1e-6 量级。
export function cloudHash3(ix, iy, iz, seed = 7) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) +
    Math.imul(iz | 0, 1274126177) + Math.imul(seed | 0, 974634211);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
export function cloudNoise3(x, y, z, seed = 7) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy),
    uz = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t;
  const c000 = cloudHash3(ix, iy, iz, seed),
    c100 = cloudHash3(ix + 1, iy, iz, seed),
    c010 = cloudHash3(ix, iy + 1, iz, seed),
    c110 = cloudHash3(ix + 1, iy + 1, iz, seed),
    c001 = cloudHash3(ix, iy, iz + 1, seed),
    c101 = cloudHash3(ix + 1, iy, iz + 1, seed),
    c011 = cloudHash3(ix, iy + 1, iz + 1, seed),
    c111 = cloudHash3(ix + 1, iy + 1, iz + 1, seed);
  return L(L(L(c000, c100, ux), L(c010, c110, ux), uy),
    L(L(c001, c101, ux), L(c011, c111, ux), uy), uz);
}
export function cloudFbm3(x, y, z, octaves = 4, seed = 7) {
  let sum = 0, amp = 0.5, norm = 0, fx = x, fy = y, fz = z;
  for (let i = 0; i < octaves; i++) {
    sum += amp * cloudNoise3(fx, fy, fz, seed + i * 101);
    norm += amp; amp *= 0.5; fx *= 2.03; fy *= 2.03; fz *= 2.03;
  }
  return sum / norm; // [0,1]
}
// ---------- Worley 细胞噪声(CPU/GLSL 同公式) ----------
// 特征点偏移取哈希 uint 的三个字节(/255),JS >>> 与 GLSL uint
// 移位逐位一致,不走 float fract(大乘数跨端发散)。F1=到最近
// 特征点距离(格单位);1-F1 在特征点峰值、胞界归零=花椰菜瓣。
export function cloudHashU(ix, iy, iz, seed = 7) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) +
    Math.imul(iz | 0, 1274126177) + Math.imul(seed | 0, 974634211);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}
export function cloudWorley3(x, y, z, seed = 7) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let f1 = 1e9;
  for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx, cy = iy + dy, cz = iz + dz;
      const h = cloudHashU(cx, cy, cz, seed);
      const ddx = cx + (h & 255) / 255 - x;
      const ddy = cy + ((h >>> 8) & 255) / 255 - y;
      const ddz = cz + ((h >>> 16) & 255) / 255 - z;
      const d = ddx * ddx + ddy * ddy + ddz * ddz;
      if (d < f1) f1 = d;
    }
  return Math.sqrt(f1);
}
// Worley fbm 后对比度拉伸:原始 1-F1 分布集中 0.47±0.08
// (实测分位),不拉伸调制无力。基础形两八度(权重 .714/.286,
// Schneider 式递减),侵蚀细节一八度即可(胞界沟槽形已成立,
// 切片周长/面积只降约一成,哈希量减半——SwiftShader 时序
// 14 帧曾超时,算力须收敛;真 GPU 帧时间仍 UNVERIFIED)。
export function cloudWorleyFbm3(x, y, z, seed = 7, octaves = 2) {
  const w1 = 1 - Math.min(cloudWorley3(x, y, z, seed), 1);
  if (octaves < 2) return clamp01((w1 - 0.47) * 2.0 + 0.5);
  const w2 = 1 - Math.min(
    cloudWorley3(x * 2.03, y * 2.03, z * 2.03, seed + 101), 1);
  return clamp01((0.714 * w1 + 0.286 * w2 - 0.47) * 2.4 + 0.5);
}

// ---------- 密度场:coverage remap × 高度梯度 − 侵蚀 ----------
// hf=(y-base)/thickness。积云顶圆(梯度早衰)、层云顶平(晚衰);
// 云底两者都快速起(平底),type 在两者间插值。
export function cloudHeightGradient(hf, type = 0.85) {
  if (hf <= 0 || hf >= 1) return 0;
  const bottom = smoothstep(0, 0.10 + 0.12 * type, hf);
  const top = mix(smoothstep(1, 0.78, hf), smoothstep(1, 0.42, hf), type);
  return bottom * top;
}
// weather 低频场调制局部覆盖:大片晴空洞与云团的来源
export function cloudCoverageAt(x, z, p, time = 0) {
  if (p.coverage <= 0) return 0;
  if (p.coverage >= 1) return 1;
  const wx = x - p.wind[0] * time, wz = z - p.wind[1] * time;
  const wRaw = cloudFbm3(wx * p.weatherScale, wz * p.weatherScale,
    17.31, 3, p.seed + 555);
  const w = clamp01((wRaw - 0.5) * p.weatherContrast + 0.5);
  return clamp01(p.coverage + (w - 0.5) * p.weatherAmp);
}
// 形状 d∈[0,1](未乘 σ);slab 外为 0。
// opts.detail=false 跳高频侵蚀(太阳光照 march 用:τ 积分由基础
// 形主导,细节侵蚀对光学深度是二阶量;CPU/GLSL 同分支保对齐)。
export function cloudShapeAt(x, y, z, p, time = 0,
    { detail: useDetail = true } = {}) {
  const hf = (y - p.base) / p.thickness;
  if (hf <= 0 || hf >= 1) return 0;
  const cov = cloudCoverageAt(x, z, p, time);
  if (cov <= 1e-4) return 0;
  const px = x - p.wind[0] * time, pz = z - p.wind[1] * time;
  const shapeRaw = cloudFbm3(px * p.baseFreq, y * p.baseFreq * 0.72,
    pz * p.baseFreq, 4, p.seed);
  let shape = clamp01((shapeRaw - 0.5) * p.shapeContrast + 0.5);
  const wAmt = p.worleyAmt ?? 0.85;
  if (wAmt > 0.01) {
    // 花椰菜调制:瓣心(Worley 高)抬升、胞界沟槽压低。乘性
    // (0.4+1.2w)保覆盖均值近不变(实测 hit 0.279→0.272、
    // 切片周长/面积 0.103→0.209,旧场纯团块),不靠加覆盖凑形。
    const wf = p.baseFreq * (p.worleyScale ?? 3.0);
    const wb = cloudWorleyFbm3(px * wf, y * wf * 0.85, pz * wf,
      p.seed + 313);
    shape = mix(shape, clamp01(shape * (0.4 + 1.2 * wb)), wAmt);
  }
  let d = remap01(shape, 1 - cov, 1);
  d *= cloudHeightGradient(hf, p.type);
  if (d <= 0 || !useDetail) return d;
  // 高频侵蚀:只啃边缘(remap 下限),云心保持实心——侵蚀量随
  // d→1 淡出(旧式云心也被啃,密度内凹读作团块灰腹),d≥0.95
  // 跳细节(连续:淡出因子在 0.95 处为 0,无跳变带)。
  const eroFade = 1 - smoothstep(0.80, 0.95, d);
  if (eroFade <= 0 || p.erosion <= 0) return d;
  let detail;
  if (wAmt >= 0.99) {
    detail = 1 - cloudWorleyFbm3(px * p.detailFreq, y * p.detailFreq,
      pz * p.detailFreq, p.seed + 717, 1); // 胞界沟槽处侵蚀最强
  } else {
    const detailRaw = cloudFbm3(px * p.detailFreq, y * p.detailFreq,
      pz * p.detailFreq, 3, p.seed + 909);
    detail = clamp01((detailRaw - 0.5) * p.detailContrast + 0.5);
    if (wAmt > 0.01) {
      const wd = cloudWorleyFbm3(px * p.detailFreq, y * p.detailFreq,
        pz * p.detailFreq, p.seed + 717, 1);
      detail = mix(detail, 1 - wd, wAmt);
    }
  }
  d = remap01(d, detail * p.erosion * eroFade, 1);
  return d;
}
export const cloudDensityAt = (x, y, z, p, time = 0) =>
  cloudShapeAt(x, y, z, p, time) * p.density; // σ,1/m

// 覆盖审计:中层高度网格平均 shape(确定性,check 用)
export function estimateCloudCoverage(p, { n = 48, extent = null,
    time = 0 } = {}) {
  const ext = extent ?? (3 / p.weatherScale);
  const y = p.base + p.thickness * 0.35;
  let sum = 0, hit = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const d = cloudShapeAt((i + 0.5) / n * ext - ext / 2, y,
      (j + 0.5) / n * ext - ext / 2, p, time);
    sum += d; if (d > 0.05) hit++;
  }
  return { meanShape: sum / (n * n), hitFraction: hit / (n * n) };
}

// ---------- 光照近似:双瓣 HG + 多重散射八度 + powder ----------
export function phaseHG(cosTheta, g) {
  const g2 = g * g;
  return (1 - g2) / (4 * Math.PI *
    Math.pow(Math.max(1 + g2 - 2 * g * cosTheta, 1e-6), 1.5));
}
export function cloudPhase(cosTheta, p) {
  return mix(phaseHG(cosTheta, p.phaseG2),
    phaseHG(cosTheta, p.phaseG1), p.phaseMix);
}
// 多重散射:第 i 八度衰减 exp(-τ·a^i)、相位 g·a^i、权重 b^i
// (a=0.5,b=0.55,Hillaire 式);权重归一,τ=0 时=加权相位不造能。
export function multiScatterPhase(tau, cosTheta, p) {
  let sum = 0, wSum = 0, a = 1, b = 1;
  for (let i = 0; i < p.msOctaves; i++) {
    const pi = mix(phaseHG(cosTheta, p.phaseG2 * a),
      phaseHG(cosTheta, p.phaseG1 * a), p.phaseMix);
    sum += b * Math.exp(-tau * a) * pi; wSum += b;
    a *= 0.5; b *= 0.55;
  }
  return sum / wSum;
}
// powder:薄边缘在背光侧额外暗化(单散射高估边缘亮度的修正)
export function powderTerm(shape, cosSunView, amt = 0.85) {
  const powder = 1 - Math.exp(-2 * clamp01(shape));
  const facing = clamp01(cosSunView * 0.5 + 0.5);
  return mix(1, mix(powder, 1, facing), amt);
}
// 太阳方向光学深度:指数增长步长短程 march(近处细、远处粗)
export function sunOpticalDepth(x, y, z, p, time = 0) {
  let tau = 0, t = 0, ds = p.thickness * 0.055;
  for (let i = 0; i < p.lightSteps; i++) {
    t += ds;
    tau += cloudShapeAt(x + p.sunDir[0] * t, y + p.sunDir[1] * t,
      z + p.sunDir[2] * t, p, time, { detail: false }) *
      p.density * ds;
    ds *= 1.65;
  }
  return tau;
}

// ---------- 背景天(gradient + 太阳盘/晕;非大气 LUT) ----------
export function cloudSkyBackground(rd, p) {
  const h = clamp(rd[1], -1, 1);
  const t = Math.pow(clamp01(h), 0.55);
  let col = [0, 1, 2].map(i => mix(p.skyHorizon[i], p.skyZenith[i], t));
  if (h < 0) col = [0, 1, 2].map(i =>
    mix(p.skyHorizon[i], p.groundColor[i], clamp01(-h * 3)));
  const cosSun = rd[0] * p.sunDir[0] + rd[1] * p.sunDir[1] +
    rd[2] * p.sunDir[2];
  const disc = smoothstep(0.99955, 0.99985, cosSun);
  const halo = Math.pow(Math.max(cosSun, 0), 24) * 0.16 +
    Math.pow(Math.max(cosSun, 0), 350) * 0.9;
  for (let i = 0; i < 3; i++)
    col[i] += p.sunColor[i] * (disc * 18 + halo) *
      (p.sunIntensity / 10);
  return col;
}

// ---------- Raymarch 积分(CPU 参考实现,GLSL 同公式) ----------
// 前向 Beer-Lambert:每步 inscatter += T·(1-e^{-σds})·S,
// S=太阳项(MS 相位×powder)+环境项(高度梯度 ambient)。
// bypass=true 只移除云机制(密度恒 0),其余链路不变——对照帧用。
export function marchCloud(ro, rd, p, { time = 0, jitter = 0.5,
    steps = null, bypass = false } = {}) {
  const nSteps = steps ?? p.steps;
  const out = { transmittance: 1, alpha: 0, inscatter: [0, 0, 0],
    opticalDepth: 0, distance: p.maxDistance, hit: false,
    stepsUsed: 0 };
  if (bypass || p.coverage <= 0) return out;
  // slab 交: y∈[base, base+thickness]
  let t0 = 0, t1 = p.maxDistance;
  if (Math.abs(rd[1]) < 1e-6) {
    if (ro[1] < p.base || ro[1] > p.base + p.thickness) return out;
  } else {
    const ta = (p.base - ro[1]) / rd[1];
    const tb = (p.base + p.thickness - ro[1]) / rd[1];
    t0 = Math.max(Math.min(ta, tb), 0);
    t1 = Math.min(Math.max(ta, tb), p.maxDistance);
    if (t1 <= t0) return out;
  }
  out.hit = true;
  out.distance = (t0 + t1) / 2;
  const ds = (t1 - t0) / nSteps;
  const cosSunView = rd[0] * p.sunDir[0] + rd[1] * p.sunDir[1] +
    rd[2] * p.sunDir[2];
  let T = 1;
  const L = [0, 0, 0];
  for (let i = 0; i < nSteps; i++) {
    const t = t0 + (i + jitter) * ds;
    const x = ro[0] + rd[0] * t, y = ro[1] + rd[1] * t,
      z = ro[2] + rd[2] * t;
    const shape = cloudShapeAt(x, y, z, p, time);
    out.stepsUsed++;
    if (shape <= 1e-4) continue;
    const sigma = shape * p.density;
    const stepT = Math.exp(-sigma * ds);
    const absorb = 1 - stepT;
    const tauSun = sunOpticalDepth(x, y, z, p, time);
    const sunTerm = p.sunIntensity *
      multiScatterPhase(tauSun, cosSunView, p) *
      powderTerm(shape, cosSunView, p.powderAmt);
    const hf = clamp01((y - p.base) / p.thickness);
    for (let c = 0; c < 3; c++) {
      const ambient = mix(p.ambientBottom[c], p.ambientTop[c], hf);
      L[c] += T * absorb * (p.sunColor[c] * sunTerm + ambient);
    }
    T *= stepT;
    if (T < 0.008) break; // 早退:剩余贡献 <1%
  }
  out.transmittance = T;
  out.alpha = 1 - T;
  out.inscatter = L;
  out.opticalDepth = -Math.log(Math.max(T, 1e-9));
  return out;
}
export function compositeCloud(march, bg) {
  return [0, 1, 2].map(i =>
    bg[i] * march.transmittance + march.inscatter[i]);
}

// ---------- 时序:IGN 抖动 + 历史混合/钳制(纯函数核) ----------
// Interleaved Gradient Noise(Jimenez):逐帧换抖动相位,
// 时序累积后步进条纹被平均掉;单帧看是噪声不是条纹。
export function interleavedGradientNoise(x, y, frame = 0) {
  const inner = (x + frame * 17) * 0.06711056 +
    (y + frame * 29) * 0.00583715;
  const v = 52.9829189 * (inner - Math.floor(inner));
  return v - Math.floor(v);
}
export const cloudJitter = (x, y, frame = 0) =>
  interleavedGradientNoise(x, y, frame);
// 历史钳制:历史偏离当前帧过大(遮挡/云形突变)时拉回邻域,
// 防拖影;邻域宽度随当前亮度放宽(亮边不钳死银边)。
export function clampCloudHistory(history, current) {
  return history.map((h, i) => {
    const w = 0.22 * (Math.abs(current[i]) + 0.12);
    return clamp(h, current[i] - w, current[i] + w);
  });
}
export function blendCloudTemporal(history, current, alpha) {
  const hc = clampCloudHistory(history, current);
  return current.map((c, i) => mix(hc[i], c, clamp01(alpha)));
}
// alpha 决策:首帧/切镜=1(纯当前帧);正常累积=base;
// alpha 通道突变(云进出像素)时提高,防鬼影。
export function cloudTemporalAlpha({ frame = 0, base = 0.15,
    cameraJump = false, alphaDiff = 0, valid = true } = {}) {
  if (!valid || cameraJump || frame <= 0) return 1;
  return clamp(base + Math.max(0, alphaDiff - 0.25) * 1.2, base, 1);
}

// ---------- GLSL(与上同公式;RawShaderMaterial GLSL3) ----------
export const VOLUMETRIC_CLOUD_VERT = /* glsl */`
precision highp float;
in vec3 position;
out vec2 vUv;
void main(){ vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const VOLUMETRIC_CLOUD_FRAG = /* glsl */`
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 fragColor;
uniform vec2 uResolution;
uniform mat4 uInvViewProj;
uniform vec3 uCamPos;
uniform mat4 uPrevViewProj;
uniform vec3 uPrevCamPos;
uniform sampler2D uHistory;
uniform float uHistoryAlpha;   // 1=不用历史
uniform float uTime;
uniform float uFrame;
uniform float uBypass;
uniform float uBackground;     // 1=合成到梯度天 0=预乘 alpha 输出
uniform float uBase, uThickness, uCoverage, uDensity;
uniform float uBaseFreq, uDetailFreq, uErosion;
uniform float uWeatherScale, uWeatherAmp, uType;
uniform vec2 uWind;
uniform float uSeed;
uniform vec3 uSunDir, uSunColor;
uniform float uSunIntensity;
uniform vec3 uSkyZenith, uSkyHorizon, uGroundColor;
uniform vec3 uAmbientTop, uAmbientBottom;
uniform float uPhaseG1, uPhaseG2, uPhaseMix, uPowderAmt;
uniform float uShapeContrast, uWeatherContrast, uDetailContrast;
uniform float uWorleyAmt, uWorleyScale;
uniform int uSteps, uLightSteps, uMsOctaves;
uniform float uMaxDistance;

float vcHash(ivec3 c, int seed){
  uint h = uint(c.x) * 374761393u + uint(c.y) * 668265263u
    + uint(c.z) * 1274126177u + uint(seed) * 974634211u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  h = h ^ (h >> 16u);
  return float(h) / 4294967295.0;
}
float vcNoise(vec3 p, int seed){
  ivec3 i = ivec3(floor(p));
  vec3 f = p - vec3(i);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float c000 = vcHash(i, seed);
  float c100 = vcHash(i + ivec3(1,0,0), seed);
  float c010 = vcHash(i + ivec3(0,1,0), seed);
  float c110 = vcHash(i + ivec3(1,1,0), seed);
  float c001 = vcHash(i + ivec3(0,0,1), seed);
  float c101 = vcHash(i + ivec3(1,0,1), seed);
  float c011 = vcHash(i + ivec3(0,1,1), seed);
  float c111 = vcHash(i + ivec3(1,1,1), seed);
  return mix(mix(mix(c000,c100,u.x), mix(c010,c110,u.x), u.y),
             mix(mix(c001,c101,u.x), mix(c011,c111,u.x), u.y), u.z);
}
float vcFbm(vec3 p, int octaves, int seed){
  float sum = 0.0, amp = 0.5, norm = 0.0;
  for(int i = 0; i < 4; i++){
    if(i >= octaves) break;
    sum += amp * vcNoise(p, seed + i * 101);
    norm += amp; amp *= 0.5; p *= 2.03;
  }
  return sum / norm;
}
uint vcHashU(ivec3 c, int seed){
  uint h = uint(c.x) * 374761393u + uint(c.y) * 668265263u
    + uint(c.z) * 1274126177u + uint(seed) * 974634211u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return h ^ (h >> 16u);
}
float vcWorley(vec3 p, int seed){
  ivec3 i = ivec3(floor(p));
  float f1 = 1e9;
  for(int dz = -1; dz <= 1; dz++)
  for(int dy = -1; dy <= 1; dy++)
  for(int dx = -1; dx <= 1; dx++){
    ivec3 c = i + ivec3(dx, dy, dz);
    uint h = vcHashU(c, seed);
    vec3 fp = vec3(c) + vec3(float(h & 255u),
      float((h >> 8u) & 255u), float((h >> 16u) & 255u)) / 255.0;
    vec3 d = fp - p;
    f1 = min(f1, dot(d, d));
  }
  return sqrt(f1);
}
float vcWorleyFbm(vec3 p, int seed, int octaves){
  float w1 = 1.0 - min(vcWorley(p, seed), 1.0);
  if(octaves < 2)
    return clamp((w1 - 0.47) * 2.0 + 0.5, 0.0, 1.0);
  float w2 = 1.0 - min(vcWorley(p * 2.03, seed + 101), 1.0);
  return clamp((0.714 * w1 + 0.286 * w2 - 0.47) * 2.4 + 0.5,
    0.0, 1.0);
}
float vcRemap(float v, float lo, float hi){
  return clamp((v - lo) / max(hi - lo, 1e-6), 0.0, 1.0);
}
float vcHeightGrad(float hf){
  if(hf <= 0.0 || hf >= 1.0) return 0.0;
  float bottom = smoothstep(0.0, 0.10 + 0.12 * uType, hf);
  float top = mix(smoothstep(1.0, 0.78, hf),
                  smoothstep(1.0, 0.42, hf), uType);
  return bottom * top;
}
float vcShape(vec3 p, bool useDetail){
  float hf = (p.y - uBase) / uThickness;
  if(hf <= 0.0 || hf >= 1.0) return 0.0;
  vec2 wp = p.xz - uWind * uTime;
  int seed = int(uSeed);
  float wRaw = vcFbm(vec3(wp * uWeatherScale, 17.31), 3, seed + 555);
  float w = clamp((wRaw - 0.5) * uWeatherContrast + 0.5, 0.0, 1.0);
  float cov = clamp(uCoverage + (w - 0.5) * uWeatherAmp, 0.0, 1.0);
  if(uCoverage <= 0.0) cov = 0.0;
  if(uCoverage >= 1.0) cov = 1.0;
  if(cov <= 1e-4) return 0.0;
  float shapeRaw = vcFbm(vec3(wp.x * uBaseFreq, p.y * uBaseFreq * 0.72,
                           wp.y * uBaseFreq), 4, seed);
  float shape = clamp((shapeRaw - 0.5) * uShapeContrast + 0.5, 0.0, 1.0);
  if(uWorleyAmt > 0.01){
    float wf = uBaseFreq * uWorleyScale;
    float wb = vcWorleyFbm(vec3(wp.x * wf, p.y * wf * 0.85,
                             wp.y * wf), seed + 313, 2);
    shape = mix(shape, clamp(shape * (0.4 + 1.2 * wb), 0.0, 1.0),
                uWorleyAmt);
  }
  float d = vcRemap(shape, 1.0 - cov, 1.0) * vcHeightGrad(hf);
  if(d <= 0.0 || !useDetail) return d;
  float eroFade = 1.0 - smoothstep(0.80, 0.95, d);
  if(eroFade <= 0.0 || uErosion <= 0.0) return d;
  float detail;
  vec3 dp = vec3(wp.x * uDetailFreq, p.y * uDetailFreq,
                 wp.y * uDetailFreq);
  if(uWorleyAmt >= 0.99){
    detail = 1.0 - vcWorleyFbm(dp, seed + 717, 1);
  } else {
    float detailRaw = vcFbm(dp, 3, seed + 909);
    detail = clamp((detailRaw - 0.5) * uDetailContrast + 0.5, 0.0, 1.0);
    if(uWorleyAmt > 0.01)
      detail = mix(detail, 1.0 - vcWorleyFbm(dp, seed + 717, 1),
                   uWorleyAmt);
  }
  return vcRemap(d, detail * uErosion * eroFade, 1.0);
}
float vcPhaseHG(float cosT, float g){
  float g2 = g * g;
  return (1.0 - g2) / (12.5663706 *
    pow(max(1.0 + g2 - 2.0 * g * cosT, 1e-6), 1.5));
}
float vcMsPhase(float tau, float cosT){
  float sum = 0.0, wSum = 0.0, a = 1.0, b = 1.0;
  for(int i = 0; i < 4; i++){
    if(i >= uMsOctaves) break;
    float pi = mix(vcPhaseHG(cosT, uPhaseG2 * a),
                   vcPhaseHG(cosT, uPhaseG1 * a), uPhaseMix);
    sum += b * exp(-tau * a) * pi; wSum += b;
    a *= 0.5; b *= 0.55;
  }
  return sum / wSum;
}
float vcSunTau(vec3 p){
  float tau = 0.0, t = 0.0, ds = uThickness * 0.055;
  for(int i = 0; i < 12; i++){
    if(i >= uLightSteps) break;
    t += ds;
    tau += vcShape(p + uSunDir * t, false) * uDensity * ds;
    ds *= 1.65;
  }
  return tau;
}
vec3 vcSky(vec3 rd){
  float h = clamp(rd.y, -1.0, 1.0);
  vec3 col = mix(uSkyHorizon, uSkyZenith, pow(clamp(h,0.0,1.0), 0.55));
  if(h < 0.0) col = mix(uSkyHorizon, uGroundColor, clamp(-h*3.0,0.0,1.0));
  float cosSun = dot(rd, uSunDir);
  float disc = smoothstep(0.99955, 0.99985, cosSun);
  float halo = pow(max(cosSun,0.0), 24.0) * 0.16
             + pow(max(cosSun,0.0), 350.0) * 0.9;
  return col + uSunColor * (disc * 18.0 + halo) * (uSunIntensity / 10.0);
}
float vcIGN(vec2 px, float frame){
  float v = 52.9829189 * fract((px.x + frame * 17.0) * 0.06711056
    + (px.y + frame * 29.0) * 0.00583715);
  return fract(v);
}
void main(){
  vec2 ndc = vUv * 2.0 - 1.0;
  vec4 wp4 = uInvViewProj * vec4(ndc, 1.0, 1.0);
  vec3 rd = normalize(wp4.xyz / wp4.w - uCamPos);
  vec3 ro = uCamPos;
  float T = 1.0;
  vec3 L = vec3(0.0);
  float dist = uMaxDistance;
  if(uBypass < 0.5 && uCoverage > 0.0){
    float t0 = 0.0, t1 = uMaxDistance;
    bool hit = true;
    if(abs(rd.y) < 1e-6){
      if(ro.y < uBase || ro.y > uBase + uThickness) hit = false;
    } else {
      float ta = (uBase - ro.y) / rd.y;
      float tb = (uBase + uThickness - ro.y) / rd.y;
      t0 = max(min(ta, tb), 0.0);
      t1 = min(max(ta, tb), uMaxDistance);
      if(t1 <= t0) hit = false;
    }
    if(hit){
      dist = (t0 + t1) * 0.5;
      float ds = (t1 - t0) / float(uSteps);
      float jitter = vcIGN(gl_FragCoord.xy, uFrame);
      float cosSV = dot(rd, uSunDir);
      for(int i = 0; i < 192; i++){
        if(i >= uSteps) break;
        float t = t0 + (float(i) + jitter) * ds;
        vec3 p = ro + rd * t;
        float shape = vcShape(p, true);
        if(shape <= 1e-4) continue;
        float sigma = shape * uDensity;
        float stepT = exp(-sigma * ds);
        float tauSun = vcSunTau(p);
        float powder = mix(1.0,
          mix(1.0 - exp(-2.0 * shape), 1.0,
              clamp(cosSV * 0.5 + 0.5, 0.0, 1.0)), uPowderAmt);
        float sunTerm = uSunIntensity * vcMsPhase(tauSun, cosSV) * powder;
        float hf = clamp((p.y - uBase) / uThickness, 0.0, 1.0);
        vec3 ambient = mix(uAmbientBottom, uAmbientTop, hf);
        L += T * (1.0 - stepT) * (uSunColor * sunTerm + ambient);
        T *= stepT;
        if(T < 0.008) break;
      }
    }
  }
  vec4 cur = (uBackground > 0.5)
    ? vec4(vcSky(rd) * T + L, 1.0)
    : vec4(L, 1.0 - T);
  // 时序:以 slab 中点距离近似重投影到历史帧(远层近似)
  if(uHistoryAlpha < 0.999){
    vec3 worldP = ro + rd * dist;
    vec4 prevClip = uPrevViewProj * vec4(worldP, 1.0);
    if(prevClip.w > 0.0){
      vec2 prevUv = prevClip.xy / prevClip.w * 0.5 + 0.5;
      if(all(greaterThanEqual(prevUv, vec2(0.0))) &&
         all(lessThanEqual(prevUv, vec2(1.0)))){
        vec4 hist = texture(uHistory, prevUv);
        float alphaDiff = abs(hist.a - cur.a);
        float alpha = clamp(uHistoryAlpha
          + max(0.0, alphaDiff - 0.25) * 1.2, uHistoryAlpha, 1.0);
        vec3 wdt = 0.22 * (abs(cur.rgb) + 0.12);
        hist.rgb = clamp(hist.rgb, cur.rgb - wdt, cur.rgb + wdt);
        cur = mix(hist, cur, alpha);
      }
    }
  }
  fragColor = cur;
}`;

export const VOLUMETRIC_CLOUD_COMPOSITE_FRAG = /* glsl */`
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uCloudTex;
uniform float uBackground;
void main(){
  vec4 c = texture(uCloudTex, vUv);
  fragColor = (uBackground > 0.5) ? vec4(c.rgb, 1.0) : c;
}`;

// HalfFloat 解码(readback 用;WebGL readPixels 半浮点须 Uint16)
export function halfToFloat(h) {
  const sign = (h >> 15) & 1, exp = (h >> 10) & 0x1f, frac = h & 0x3ff;
  if (exp === 0) return (sign ? -1 : 1) * frac / 1024 * 2 ** -14;
  if (exp === 31) return frac ? NaN : (sign ? -Infinity : Infinity);
  return (sign ? -1 : 1) * (1 + frac / 1024) * 2 ** (exp - 15);
}

// ---------- Three.js 集成:半分辨率历史 RT + 合成 quad ----------
// 用法:scene.add(cloud.mesh);每帧先 cloud.render(renderer,camera,
// {time}) 再 renderer.render(scene,camera)。background 模式 mesh
// 先画不写深度,场景不透明物体随后覆盖(云被山体遮挡正确);
// composite 模式输出预乘 alpha,宿主自行排序(透明物体风险自担)。
export function makeVolumetricCloud(THREE, opts = {}) {
  const { resolutionScale = 0.5, temporal = true, temporalAlpha = 0.15,
    background = true, ...paramOverrides } = opts;
  let params = cloudParams(paramOverrides);
  const quadGeo = new THREE.BufferGeometry();
  quadGeo.setAttribute('position', new THREE.BufferAttribute(
    new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const uniforms = {
    uResolution: { value: new THREE.Vector2(2, 2) },
    uInvViewProj: { value: new THREE.Matrix4() },
    uCamPos: { value: new THREE.Vector3() },
    uPrevViewProj: { value: new THREE.Matrix4() },
    uPrevCamPos: { value: new THREE.Vector3() },
    uHistory: { value: null },
    uHistoryAlpha: { value: 1 },
    uTime: { value: 0 }, uFrame: { value: 0 },
    uBypass: { value: 0 }, uBackground: { value: background ? 1 : 0 },
  };
  const paramUniforms = () => ({
    uBase: { value: params.base }, uThickness: { value: params.thickness },
    uCoverage: { value: params.coverage },
    uDensity: { value: params.density },
    uBaseFreq: { value: params.baseFreq },
    uDetailFreq: { value: params.detailFreq },
    uErosion: { value: params.erosion },
    uWeatherScale: { value: params.weatherScale },
    uWeatherAmp: { value: params.weatherAmp },
    uType: { value: params.type },
    uWind: { value: new THREE.Vector2(...params.wind) },
    uSeed: { value: params.seed },
    uSunDir: { value: new THREE.Vector3(...params.sunDir) },
    uSunColor: { value: new THREE.Vector3(...params.sunColor) },
    uSunIntensity: { value: params.sunIntensity },
    uSkyZenith: { value: new THREE.Vector3(...params.skyZenith) },
    uSkyHorizon: { value: new THREE.Vector3(...params.skyHorizon) },
    uGroundColor: { value: new THREE.Vector3(...params.groundColor) },
    uAmbientTop: { value: new THREE.Vector3(...params.ambientTop) },
    uAmbientBottom: { value: new THREE.Vector3(...params.ambientBottom) },
    uPhaseG1: { value: params.phaseG1 }, uPhaseG2: { value: params.phaseG2 },
    uPhaseMix: { value: params.phaseMix },
    uPowderAmt: { value: params.powderAmt },
    uShapeContrast: { value: params.shapeContrast },
    uWeatherContrast: { value: params.weatherContrast },
    uDetailContrast: { value: params.detailContrast },
    uWorleyAmt: { value: params.worleyAmt },
    uWorleyScale: { value: params.worleyScale },
    uSteps: { value: params.steps }, uLightSteps: { value: params.lightSteps },
    uMsOctaves: { value: params.msOctaves },
    uMaxDistance: { value: params.maxDistance },
  });
  Object.assign(uniforms, paramUniforms());
  const passMat = new THREE.RawShaderMaterial({
    vertexShader: VOLUMETRIC_CLOUD_VERT,
    fragmentShader: VOLUMETRIC_CLOUD_FRAG,
    uniforms, glslVersion: THREE.GLSL3,
    depthTest: false, depthWrite: false });
  const passScene = new THREE.Scene();
  const passCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const passMesh = new THREE.Mesh(quadGeo, passMat);
  passMesh.frustumCulled = false;
  passScene.add(passMesh);
  const compUniforms = { uCloudTex: { value: null },
    uBackground: { value: background ? 1 : 0 } };
  const compMat = new THREE.RawShaderMaterial({
    vertexShader: VOLUMETRIC_CLOUD_VERT,
    fragmentShader: VOLUMETRIC_CLOUD_COMPOSITE_FRAG,
    uniforms: compUniforms, glslVersion: THREE.GLSL3,
    depthTest: false, depthWrite: false,
    transparent: !background, premultipliedAlpha: !background });
  const mesh = new THREE.Mesh(quadGeo, compMat);
  mesh.frustumCulled = false;
  mesh.renderOrder = background ? -1000 : 1000;

  let rtA = null, rtB = null, frame = 0, bypass = false;
  let prevVP = null, prevCamPos = null, prevFwd = null;
  const stats = { passes: 0, rtWidth: 0, rtHeight: 0, frame: 0,
    alphaUsed: 1, bypass: false, resolutionScale };
  function ensureRTs(renderer) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const w = Math.max(2, Math.round(size.x * resolutionScale));
    const h = Math.max(2, Math.round(size.y * resolutionScale));
    if (rtA && rtA.width === w && rtA.height === h) return;
    rtA?.dispose(); rtB?.dispose();
    const mk = () => new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      depthBuffer: false, stencilBuffer: false });
    rtA = mk(); rtB = mk();
    frame = 0; prevVP = null;
    stats.rtWidth = w; stats.rtHeight = h;
  }
  function render(renderer, camera, { time = 0, bypass: bp = null } = {}) {
    if (bp !== null && bp !== bypass) { bypass = bp; frame = 0; }
    ensureRTs(renderer);
    camera.updateMatrixWorld();
    const vp = new THREE.Matrix4().multiplyMatrices(
      camera.projectionMatrix, camera.matrixWorldInverse);
    const invVP = vp.clone().invert();
    const fwd = new THREE.Vector3(0, 0, -1)
      .applyQuaternion(camera.quaternion);
    let jump = false;
    if (prevCamPos) {
      jump = prevCamPos.distanceTo(camera.position) >
          params.thickness * 0.6 ||
        (prevFwd && prevFwd.dot(fwd) < 0.7);
    }
    const alpha = cloudTemporalAlpha({ frame,
      base: temporal ? temporalAlpha : 1, cameraJump: jump });
    uniforms.uInvViewProj.value.copy(invVP);
    uniforms.uCamPos.value.copy(camera.position);
    if (prevVP) uniforms.uPrevViewProj.value.copy(prevVP);
    if (prevCamPos) uniforms.uPrevCamPos.value.copy(prevCamPos);
    uniforms.uHistory.value = rtB.texture;
    uniforms.uHistoryAlpha.value = alpha;
    uniforms.uTime.value = time;
    uniforms.uFrame.value = frame;
    uniforms.uBypass.value = bypass ? 1 : 0;
    uniforms.uResolution.value.set(rtA.width, rtA.height);
    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(rtA);
    renderer.render(passScene, passCam);
    renderer.setRenderTarget(prevTarget);
    compUniforms.uCloudTex.value = rtA.texture;
    // ping-pong:rtA 变历史
    [rtA, rtB] = [rtB, rtA];
    prevVP = vp; prevCamPos = camera.position.clone(); prevFwd = fwd;
    frame++;
    Object.assign(stats, { passes: 1, frame, alphaUsed: alpha,
      bypass });
    return stats;
  }
  return { mesh, uniforms, stats, render,
    get params() { return params; },
    setParams(patch) {
      params = cloudParams({ ...params, ...patch });
      const pu = paramUniforms();
      for (const k of Object.keys(pu)) uniforms[k].value = pu[k].value;
      frame = 0; // 参数突变不吃历史
    },
    setBypass(v) { if (v !== bypass) { bypass = v; frame = 0; } },
    // 验证用:读回当前云 RT(HalfFloat→Float32,慢,勿逐帧)
    readback(renderer) {
      const src = rtB; // render 后 rtB 为最新帧
      if (!src) return null;
      const raw = new Uint16Array(src.width * src.height * 4);
      renderer.readRenderTargetPixels(src, 0, 0, src.width,
        src.height, raw);
      const buf = new Float32Array(raw.length);
      for (let i = 0; i < raw.length; i++) buf[i] = halfToFloat(raw[i]);
      return { width: src.width, height: src.height, data: buf };
    },
    dispose() {
      rtA?.dispose(); rtB?.dispose();
      quadGeo.dispose(); passMat.dispose(); compMat.dispose();
    } };
}
