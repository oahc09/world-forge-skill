// systems/swash-foam-sea @approx PARTIAL
// 泡沫 lace 气泡光学 + 缓坡远海场(SeaField)CPU 参考实现。
// 机制提炼自 Zicore/swash(MIT,2026-12-18 只读研究,见
// spec/swash-system.md §3/§5),代码与参数原创重写,未运行/未抄其
// 代码、参数与资产。PARTIAL:CPU f64 参考非 GPU 实时;lace 为程序
// 纹理+物质坐标场(可移植到 shader),缓坡场为离线/低频预计算,
// 真 GPU 帧时间 UNVERIFIED。f16 存储/迭代已证伪(见文末实验与
// validation/swash-deep-20261218/foam-sea/report.md),状态一律 f64
// (GPU 移植须 RGBA32F,不得用 half float 累积慢变量)。
//
// 分工:近岸求解 systems/swash-system(泡沫密度场/松弛带在彼);
// 本件补两件 PARTIAL:①泡沫的「样子」——双相位物质坐标防抽丝、
// 程序 lace 纹理、气泡层光学、Monahan 白浪帽标定衔接;
// ②远海的「来波」——逐分量稳态复振幅缓坡方程(折射/浅化/绕射/
// 破碎损耗),单向嵌套喂近岸松弛带(同一函数/时钟/增益)。
//
// 约定:坐标 x 沿岸、z 陆向(海在 z 小侧),与 swash-system 一致;
// 时间因子 e^{-iωt},eta=Re{phi*e^{-iωt}},phi=A*e^{i(k·r+phase)}
// 与 swash swellAt 的 amp*cos(k·r-ωt+phase) 同相位约定,可直替。

export const FOAM_SEA_CONST = {
  g: 9.81,               // m/s^2 measured
  rhoWater: 1025,        // kg/m^3 measured(海水)
  monahanCoef: 3.84e-6,  // Monahan&O'Muircheartaigh 1980:W=coef*U^3.41(份额)
  monahanExp: 3.41,      // 同上 derived(文献拟合,非原作参数)
  foamLife: 5.5,         // s 与 swash-system 泡沫衰减尺度对齐 tuned
  lacePeriod: 2.4,       // s 双相位重置周期 tuned(量级:剪切 0.5/s 时
                         //   单相位拉伸比 ~4,见 stats;更长抽丝份额陡升)
  bubbleRadius: 0.0007,  // m 新鲜泡沫气泡半径量级 derived(0.1-2mm)
  voidFraction: 0.75,    // 泡沫含气率 derived(新鲜 0.7-0.9,排液后降)
  backscatterFrac: 0.12, // 气泡散射后向份额 tuned(前向峰 g~0.8 的两通量折算)
  waterAbsorb: 2.5,      // 1/m 有效宽带吸收+膜排液损耗 tuned(纯水可见光
                         //   0.02-0.4,此为含杂质/老化泡沫的等效值,见报告)
  gammaBreak: 0.62,      // 破碎 H_b=gamma*h tuned(Hrms 0.42 与孤立波
                         //   0.78 之间,逐分量确定性场的折中)
};

const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** 确定性种子 RNG(mulberry32),纹理/抖动舍入共用,保证可复跑。 */
export function seededRng(seed = 1) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash2 = (seed, a, b) => {
  let h = (seed ^ Math.imul(a + 0x9E3779B9, 0x85EBCA6B) ^ Math.imul(b + 0xC2B2AE35, 0x27D4EB2F)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0x165667B1) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// =====================================================================
// 1a. Monahan 白浪帽标定:覆盖率是可标定量,不是阈值乱飘
// =====================================================================
// 原理:风浪破碎泡沫覆盖份额 W(U) 有实测律;渲染/诊断侧无论用什么
// 随机场(高斯场阈值、泡沫密度饱和函数),都应反解参数使期望覆盖
// =W,而不是手调阈值。U=10m/s 时 W≈1%,15 时≈4%,20 时≈11%。

/** Monahan 白浪帽覆盖份额 W(U10),U 为 10m 高风速 m/s。 */
export function monahanWhitecap(windU10) {
  if (!(windU10 > 0)) return 0;
  return Math.min(FOAM_SEA_CONST.monahanCoef * Math.pow(windU10, FOAM_SEA_CONST.monahanExp), 1);
}

/** 标准正态 CDF(erf 有理近似,绝对误差 <1e-6 量级)。 */
export function normCdf(z) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t
    * Math.exp(-z * z / 2);
  const erf = z >= 0 ? y : -y;
  return 0.5 * (1 + erf);
}
/** 标准正态分位(二分反解 CDF,单调性保证,精度 ~1e-9)。 */
export function normInv(p) {
  p = clamp(p, 1e-12, 1 - 1e-12);
  let lo = -10, hi = 10;
  for (let i = 0; i < 80; i++) { const m = 0.5 * (lo + hi); if (normCdf(m) < p) lo = m; else hi = m; }
  return 0.5 * (lo + hi);
}
/** 高斯诊断场阈值:场>thr 的份额恰为覆盖率 W。W=1% 时 thr≈2.33σ。 */
export function thresholdForCoverage(W) { return normInv(1 - clamp(W, 0, 1)); }
export function coverageForThreshold(thr) { return 1 - normCdf(thr); }

/** 泡沫密度场(>=0,如 swash foam 0..2)的期望覆盖:饱和函数
 *  p=1-exp(-gain*f) 的均值。gain=1 是未标定 bypass。 */
export function foamCoverageOfField(field, gain = 1) {
  let s = 0; for (const f of field) s += 1 - Math.exp(-gain * Math.max(f, 0));
  return field.length ? s / field.length : 0;
}
/** 反解 gain 使期望覆盖=目标 W(二分,单调)。场全零时无解返回 NaN
 *  并由调用方声明——标定不能凭空造泡沫。 */
export function calibrateFoamGain(field, targetW) {
  if (!(targetW > 0)) return 0;
  let fmax = 0; for (const f of field) if (f > fmax) fmax = f;
  if (!(fmax > 0)) return NaN;
  let lo = 0, hi = 1;
  while (foamCoverageOfField(field, hi) < targetW && hi < 1e7) hi *= 2;
  for (let i = 0; i < 70; i++) {
    const m = 0.5 * (lo + hi);
    if (foamCoverageOfField(field, m) < targetW) lo = m; else hi = m;
  }
  return 0.5 * (lo + hi);
}
/** 稳态覆盖的源率衔接:dW/dt=source-W/tau => source=W/tau。
 *  把 Monahan 覆盖翻译成 swash 泡沫源项量级(1/s)。 */
export function whitecapSourceRate(windU10, tau = FOAM_SEA_CONST.foamLife) {
  return monahanWhitecap(windU10) / tau;
}
/** 破碎衰减率 alphaBreak(1/m 量级)-> 白帽着色权重(0..cap)。
 * 软饱和 cap*(1-exp(-gain*a)):线性 min(14a,0.92) 在 a>=0.066 即
 * 全白,浅水大面积洗白、远海场盲评输 bypass(2026-12-18 2.5<3.0);
 * 软饱和保留梯度,强破碎区仍近 cap。gain 为单变量迭代旋钮,
 * 默认值由 validation/polish-20261219/partial-iterate 配对盲评定。 */
export function whitecapWeight(alphaBreak, { gain = 80, cap = 0.92 } = {}) {
  if (!(alphaBreak > 0)) return 0;
  return cap * (1 - Math.exp(-gain * alphaBreak));
}

// =====================================================================
// 1b. 程序 lace 纹理:多尺度周期 Worley 气泡壁网络
// =====================================================================
// 原理:泡沫蕾丝=气泡壁( Plateau 边界)亮线网络+泡内薄膜暗孔。
// Worley F2-F1 在胞壁处为 0、泡心处大,exp(-((F2-F1)/w)^2) 给壁
// 亮线;多尺度叠加(大泡套小泡)避免单一粒径的规则感。抖动网格
// +周期距离 => 严格可平铺。阈值按目标覆盖率取分位数标定
// (与 1a 同一纪律:覆盖率先行,阈值反解),非手调。
// 尺度:laceScale=纹理一贴的米数(默认 0.6m),胞数 8/16/32 =>
// 气泡直径约 7.5/3.8/1.9cm,是泡沫团块尺度(非单个 mm 气泡,
// 单气泡进光学层 1c,不进纹理——尺度分工)。

export function generateLaceTexture(opts = {}) {
  const size = opts.size ?? 256;
  const seed = opts.seed ?? 7;
  const cellsList = opts.cells ?? [8, 16, 32];
  const weights = opts.weights ?? [0.55, 0.8, 1.0];
  const targetCoverage = opts.targetCoverage ?? 0.55; // 团块内 lace 覆盖
  const wallWidth = opts.wallWidth ?? 0.16;           // 胞单位
  const laceScale = opts.laceScale ?? 0.6;            // m/贴
  const field = new Float64Array(size * size);
  // 各尺度特征点(抖动网格,周期)
  const scales = cellsList.map((cells, si) => {
    const pts = new Float64Array(cells * cells * 2);
    for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
      const id = (j * cells + i) * 2;
      pts[id] = i + 0.15 + 0.7 * hash2(seed + si * 131, i, j);
      pts[id + 1] = j + 0.15 + 0.7 * hash2(seed + si * 131 + 17, i, j);
    }
    return { cells, pts, w: weights[si] ?? 1 };
  });
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let keep = 1; // 1-prod(1-w_i*wall_i):任一尺度壁亮则亮
    for (const sc of scales) {
      const u = x / size * sc.cells, v = y / size * sc.cells;
      const ci = Math.floor(u), cj = Math.floor(v);
      let f1 = 1e9, f2 = 1e9;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = ((ci + di) % sc.cells + sc.cells) % sc.cells;
        const jj = ((cj + dj) % sc.cells + sc.cells) % sc.cells;
        const id = (jj * sc.cells + ii) * 2;
        // 周期距离:特征点坐标按胞回绕到查询点邻域
        let px = sc.pts[id], py = sc.pts[id + 1];
        px += sc.cells * Math.round((u - px) / sc.cells);
        py += sc.cells * Math.round((v - py) / sc.cells);
        const d = Math.hypot(u - px, v - py);
        if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
      }
      const wall = Math.exp(-Math.pow((f2 - f1) / wallWidth, 2));
      const dome = 0.18 * clamp(1 - f1 / 0.9, 0, 1); // 泡内薄膜微亮
      keep *= 1 - sc.w * clamp(wall + dome, 0, 1);
    }
    field[y * size + x] = 1 - keep;
  }
  // 覆盖率标定:阈值=field 的 (1-target) 分位数
  const sorted = Float64Array.from(field).sort();
  const thr = sorted[clamp(Math.floor((1 - targetCoverage) * sorted.length), 0, sorted.length - 1)];
  const soft = opts.softness ?? 0.14;
  const alpha = new Float32Array(size * size);
  let mean = 0, cov = 0;
  for (let i = 0; i < field.length; i++) {
    const a = smooth(thr - soft, thr + soft, field[i]);
    alpha[i] = a; mean += a; if (a > 0.5) cov++;
  }
  mean /= field.length; cov /= field.length;
  let varSum = 0; for (const a of alpha) varSum += (a - mean) * (a - mean);
  const std = Math.sqrt(varSum / alpha.length);
  /** 周期双线性采样,u/v 以贴为单位(任意实数)。 */
  function sample(u, v) {
    const x = ((u % 1) + 1) % 1 * size - 0.5, y = ((v % 1) + 1) % 1 * size - 0.5;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const g = (i, j) => alpha[(((j % size) + size) % size) * size + (((i % size) + size) % size)];
    return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy)
      + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy;
  }
  return {
    size, alpha, field, mean, std, coverage: cov, threshold: thr, laceScale,
    targetCoverage, sample,
    sampleMeters(x, z) { return sample(x / laceScale, z / laceScale); },
  };
}

// =====================================================================
// 1c. 气泡层光学:两通量(Kubelka-Munk)+覆盖饱和+Fresnel
// =====================================================================
// 原理:泡沫=气泡散射层。单分散球散射系数 sigma=3*phi*Q/(4r)
// (数密度*截面),两通量后向散射 S=sigma*beta(beta 前向峰折算),
// 吸收 K=(1-phi)*a_eff。KM 有限层解析解给反射/透射/吸收三账
// 闭合(R0+T+A=1);厚度->0 回基底、->inf 回 R_inf=1+K/S-
// sqrt((K/S)^2+2K/S)。新鲜泡沫 R_inf~0.85、老化(气泡长大+
// 吸收升)降到 0.55-0.7,与实测泡沫反照率量级一致——这是标定
// 锚点,不是拟合自由度。视角:斜程 t/mu 增厚+顶面 Fresnel
// (粗糙折减),掠射更亮但不趋 1。覆盖率随厚度饱和
// cov=1-exp(-t/(5r)):一层气泡盖不满,数层才闭合。

export function foamOptics(opts = {}) {
  const t = Math.max(opts.thicknessM ?? 0.01, 0);
  const r = Math.max(opts.bubbleRadiusM ?? FOAM_SEA_CONST.bubbleRadius, 1e-5);
  const phi = clamp(opts.voidFraction ?? FOAM_SEA_CONST.voidFraction, 0.05, 0.98);
  const mu = clamp(opts.cosView ?? 0.7, 0.02, 1);
  const substrate = clamp(opts.substrateAlbedo ?? 0.08, 0, 1);
  const age = clamp(opts.ageFactor ?? 0, 0, 1); // 0 新鲜 -> 1 老化排液
  const beta = opts.backscatterFrac ?? FOAM_SEA_CONST.backscatterFrac;
  const aEff = (opts.waterAbsorb ?? FOAM_SEA_CONST.waterAbsorb) * (1 + 5 * age);
  const rEff = r * (1 + 1.2 * age);             // 老化气泡并合长大
  const S = 3 * phi * beta / (4 * rEff);        // 1/m 后向散射
  const K = (1 - phi) * aEff;                   // 1/m 吸收
  const ratio = K / S;
  const a = 1 + ratio, b = Math.sqrt(Math.max(a * a - 1, 0));
  const rInf = a - b;
  const tSlant = t / Math.max(mu, 0.18);        // 斜程增厚(钳制防掠射发散)
  const km = (Rg, tt) => {
    if (tt <= 0) return Rg;
    if (b < 1e-9) { const s = S * tt; return (s + Rg) / (1 + s); } // K=0 极限
    const coth = 1 / Math.tanh(b * S * tt);
    return (1 - Rg * (a - b * coth)) / (a - Rg + b * coth);
  };
  const rLayer = km(0, tSlant);                 // 层自身反射(黑基底)
  const transmittance = tSlant <= 0 ? 1
    : b < 1e-9 ? 1 / (1 + S * tSlant)
    : b / (a * Math.sinh(b * S * tSlant) + b * Math.cosh(b * S * tSlant));
  const absorptance = Math.max(1 - rLayer - transmittance, 0);
  const rWithSubstrate = km(substrate, tSlant);
  const coverage = 1 - Math.exp(-t / (5 * rEff));
  // 顶面 Fresnel(精确非偏振,n=1.33),粗糙泡沫只取份额
  const n2 = 1.33, sinI2 = 1 - mu * mu, cosT = Math.sqrt(Math.max(1 - sinI2 / (n2 * n2), 0));
  const rs = Math.pow((mu - n2 * cosT) / (mu + n2 * cosT), 2);
  const rp = Math.pow((n2 * mu - cosT) / (n2 * mu + cosT), 2);
  const fresnel = 0.5 * (rs + rp) * (opts.fresnelShare ?? 0.35);
  const albedo = clamp((1 - coverage) * substrate
    + coverage * (fresnel + (1 - fresnel) * (1 - fresnel) * rWithSubstrate
      / Math.max(1 - fresnel * rWithSubstrate, 1e-6)), 0, 1);
  return {
    albedo, coverage, reflectance: rLayer, transmittance, absorptance,
    rInf, opticalDepth: S * tSlant, scatteringS: S, absorptionK: K,
    fresnel, thicknessM: t, bubbleRadiusM: rEff,
  };
}

/** swash 泡沫密度(0..2)->等效泡沫层厚 m:饱和映射,密度 1 约 1.3cm。 */
export function foamThicknessFromDensity(density, tMax = 0.02) {
  return tMax * (1 - Math.exp(-Math.max(density, 0)));
}

// =====================================================================
// 1d. 双相位物质坐标:防 lace 抽丝
// =====================================================================
// 原理:lace 纹理若钉在世界坐标,泡沫流过时纹理不动(假);若按
// 物质坐标平流(半拉格朗日回溯 uv 场),剪切/汇聚使纹理无限拉伸
// 抽丝(各向异性随时间无界增长)。双相位:两套 uv 场错开半周期
// 各自重置回恒等坐标,权重在重置时刻为 0(重置不可见),任一相位
// 年龄 <=周期 => 拉伸有界。代价:等权混合时双重影像+对比度下陷
// (两不相关图案平均,方差减半),以方差保持的对比度补偿
// alpha=m+(alpha-m)/sqrt(w0^2+w1^2) 抵消(钳制防过冲)。
// 失败模式:周期太长抽丝份额陡升;太短则纹理「游泳」且双影常驻;
// 强汇聚区面积比 <<1 纹理压缩成亮斑(须靠密度衰减而非坐标救)。

export function createFoamLaceField(opts = {}) {
  const nx = opts.nx ?? 96, nz = opts.nz ?? 96, dx = opts.dx ?? 0.18;
  const period = opts.period ?? FOAM_SEA_CONST.lacePeriod; // Infinity=单相位 bypass
  const lace = opts.lace ?? generateLaceTexture(opts.laceOpts ?? {});
  const contrastComp = opts.contrastComp ?? true;
  const N = nx * nz;
  const dual = Number.isFinite(period);
  const phases = [];
  const mkPhase = (age, ox, oz) => {
    const uvx = new Float64Array(N), uvz = new Float64Array(N);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      uvx[j * nx + i] = i * dx + ox; uvz[j * nx + i] = j * dx + oz;
    }
    return { uvx, uvz, age, resets: 0 };
  };
  phases.push(mkPhase(0, 0, 0));
  if (dual) phases.push(mkPhase(period / 2, lace.laceScale * 0.37, lace.laceScale * 0.61));
  let time = 0;
  const weights = () => {
    if (!dual) return [1];
    const w = phases.map(p => Math.sin(Math.PI * clamp(p.age / period, 0, 1)));
    const s = w[0] + w[1];
    return s > 1e-9 ? [w[0] / s, w[1] / s] : [0.5, 0.5];
  };
  const sampleField = (arr, x, z) => {
    // 线性外推而非钳制:钳制会把域外物质坐标压平(det->0 假抽丝),
    // 外推对仿射场(恒等/剪切)精确,单步回溯距离有界故不过冲。
    const gx = x / dx, gz = z / dx;
    const i0 = clamp(Math.floor(gx), 0, nx - 2), j0 = clamp(Math.floor(gz), 0, nz - 2);
    const fx = gx - i0, fz = gz - j0;
    const id = j0 * nx + i0;
    return (arr[id] * (1 - fx) + arr[id + 1] * fx) * (1 - fz)
      + (arr[id + nx] * (1 - fx) + arr[id + nx + 1] * fx) * fz;
  };
  /** velFn(x,z,t)->{u,v} 格心速度 m/s。半拉格朗日回溯两相位 uv。 */
  function step(dt, velFn) {
    for (const p of phases) {
      const nxArr = new Float64Array(N), nzArr = new Float64Array(N);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const x = i * dx, z = j * dx, id = j * nx + i;
        const vel = velFn(x, z, time);
        const bx = x - vel.u * dt, bz = z - vel.v * dt;
        nxArr[id] = sampleField(p.uvx, bx, bz);
        nzArr[id] = sampleField(p.uvz, bx, bz);
      }
      p.uvx.set(nxArr); p.uvz.set(nzArr);
      p.age += dt;
      if (dual && p.age >= period) {
        // 重置:权重此刻为 0,跳变不可见;偏移去相关,防同图案复现
        p.age -= period; p.resets++;
        const ox = lace.laceScale * hash2(991, p.resets, phases.indexOf(p));
        const oz = lace.laceScale * hash2(997, p.resets, phases.indexOf(p));
        for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
          p.uvx[j * nx + i] = i * dx + ox; p.uvz[j * nx + i] = j * dx + oz;
        }
      }
    }
    time += dt;
  }
  /** lace alpha(0..1):双相位混合+对比度补偿。 */
  function sample(x, z) {
    const w = weights();
    let a = 0;
    for (let pi = 0; pi < phases.length; pi++) {
      const p = phases[pi];
      a += w[pi] * lace.sampleMeters(sampleField(p.uvx, x, z), sampleField(p.uvz, x, z));
    }
    if (dual && contrastComp) {
      const f = Math.min(1 / Math.sqrt(w[0] * w[0] + w[1] * w[1]), 1.45);
      a = lace.mean + (a - lace.mean) * f;
    }
    return clamp(a, 0, 1);
  }
  /** 泡沫外观合成:密度->层厚->光学,乘 lace 与覆盖标定增益。
   *  返回 alpha(混合权重)与 albedo(泡沫自身亮度)。 */
  function sampleFoam(x, z, o = {}) {
    const density = o.density ?? 1;
    const gain = o.gain ?? 1; // calibrateFoamGain 反解值
    const patch = 1 - Math.exp(-gain * Math.max(density, 0));
    const opt = foamOptics({
      thicknessM: foamThicknessFromDensity(density),
      cosView: o.cosView, substrateAlbedo: o.substrateAlbedo, ageFactor: o.ageFactor,
    });
    const laceA = sample(x, z);
    return {
      alpha: clamp(patch * (0.25 + 0.75 * laceA), 0, 1),
      albedo: opt.albedo, lace: laceA, patch, optics: opt,
    };
  }
  /** 拉伸诊断:物质坐标 Jacobian 奇异值比(各向异性)与面积比。
   *  fracStringing=可见权重下 aniso>5 的份额(抽丝判据)。 */
  function stats() {
    const w = weights();
    let frac = 0, anisoSum = 0, areaSum = 0, cnt = 0, maxAniso = 0;
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const id = j * nx + i;
      for (let pi = 0; pi < phases.length; pi++) {
        const p = phases[pi];
        const dudx = (p.uvx[id + 1] - p.uvx[id - 1]) / (2 * dx);
        const dudz = (p.uvx[id + nx] - p.uvx[id - nx]) / (2 * dx);
        const dvdx = (p.uvz[id + 1] - p.uvz[id - 1]) / (2 * dx);
        const dvdz = (p.uvz[id + nx] - p.uvz[id - nx]) / (2 * dx);
        const tr = dudx * dudx + dudz * dudz + dvdx * dvdx + dvdz * dvdz;
        const det = dudx * dvdz - dudz * dvdx;
        const disc = Math.sqrt(Math.max(tr * tr / 4 - det * det, 0));
        const sMax = Math.sqrt(tr / 2 + disc), sMin = Math.sqrt(Math.max(tr / 2 - disc, 1e-12));
        const aniso = sMax / sMin;
        frac += w[pi] * (aniso > 5 ? 1 : 0);
        anisoSum += w[pi] * aniso; areaSum += w[pi] * Math.abs(det);
        if (w[pi] > 0.05) maxAniso = Math.max(maxAniso, aniso);
      }
      cnt++;
    }
    return {
      time, weights: w, fracStringing: frac / cnt,
      meanAniso: anisoSum / cnt, meanAreaRatio: areaSum / cnt, maxAniso,
      ages: phases.map(p => p.age), resets: phases.map(p => p.resets),
    };
  }
  return { nx, nz, dx, period, lace, phases, step, sample, sampleFoam, stats, weights,
    get time() { return time; } };
}

// =====================================================================
// 2a. 线性波色散与运动学(缓坡场与解析驱动共用)
// =====================================================================
// omega^2=g*k*tanh(kh);c=omega/k;cg=c/2*(1+2kh/sinh(2kh))。
// 深水 k->omega^2/g,浅水 k->omega/sqrt(gh)。f64 牛顿求解。

export function waveKinematics(omega, depth) {
  const h = Math.max(depth, 0.05), g = FOAM_SEA_CONST.g;
  let k = omega * omega / g / Math.sqrt(Math.tanh(omega * omega * h / g)); // 初猜
  for (let i = 0; i < 50; i++) {
    const kh = k * h, th = Math.tanh(kh);
    const f = g * k * th - omega * omega;
    const df = g * (th + kh * (1 - th * th));
    const dk = f / df; k -= dk;
    if (Math.abs(dk) < 1e-13 * k) break;
  }
  const c = omega / k, kh = k * h;
  const cg = 0.5 * c * (1 + 2 * kh / Math.sinh(2 * kh));
  return { k, c, cg, wavelength: 2 * Math.PI / k, kh };
}
/** 浅化因子(能量通量守恒,含折射):A2/A1=sqrt(cg1 cosθ1/(cg2 cosθ2))。 */
export function shoalingFactor(omega, h1, h2, theta1Deg = 0) {
  const w1 = waveKinematics(omega, h1), w2 = waveKinematics(omega, h2);
  const sin2 = clamp(w2.c / w1.c * Math.sin(theta1Deg * Math.PI / 180), -1, 1);
  const theta2 = Math.asin(sin2);
  return {
    factor: Math.sqrt(w1.cg * Math.cos(theta1Deg * Math.PI / 180)
      / (w2.cg * Math.cos(theta2))),
    theta2Deg: theta2 * 180 / Math.PI, // Snell:sinθ/c 沿岸守恒
  };
}

// =====================================================================
// 2b. 缓坡方程 SeaField:逐分量稳态复振幅
// =====================================================================
// Berkhoff 缓坡方程 ∇·(c·cg·∇phi)+(k^2+i·2k·alpha)·c·cg·phi=0。
// 一式含折射(k 随深变+Snell)、浅化(cg 变)、绕射(椭圆型,非
// 抛物近似,影区有绕射填充)、反射(障碍/陡坡);alpha 为振幅
// 衰减率(1/m):破碎(饱和振幅迭代)+海绵吸收边界+底摩擦可选。
// 平面波代入得 phi~exp(i(k+i·alpha)s):衰减率与能量账
// D=2·alpha·F(F=½ρg·cg·|phi|^2)自洽,不是任意虚部。
// 边界:入射侧与侧/陆侧 Robin (d/dn-i·k)phi=(d/dn-i·k)phi_inc
// (总场-散射场:入射进、反射出);wall 选项全反射;障碍格
// phi=0+邻面 Neumann(防波堤/岛屿)。
// 求解:复 BiCGSTAB+移位 ILU(0) 预条件,矩阵自由,f64。初猜=入射波。
// 适用边界:缓坡假设 |∇h|/(kh)<<1;陡坡/强反射须全椭圆或
// Boussinesq;破碎为饱和型参数化,非逐波破碎;稳态场不接受
// 近岸反馈(单向嵌套,反射份额百分之几时成立,见嵌套误差账)。

function createSeaField(opts = {}) {
  const nx = opts.nx ?? 128, nz = opts.nz ?? 96, dx = opts.dx ?? 2;
  const N = nx * nz;
  const depthFn = opts.depthFn ?? (() => 8);
  const obstacleFn = opts.obstacleFn ?? (() => false);
  const depth = new Float64Array(N), solid = new Uint8Array(N);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const id = j * nx + i, x = i * dx, z = j * dx;
    depth[id] = depthFn(x, z);
    solid[id] = (depth[id] <= 0.02 || obstacleFn(x, z)) ? 1 : 0;
  }
  const comps = (opts.components ?? [{ amp: 0.2, period: 7.7, dirDeg: 0, phase: 0 }])
    .map(c => ({ amp: c.amp ?? 0.2, period: c.period ?? 7.7,
      dirDeg: c.dirDeg ?? 0, phase: c.phase ?? 0, omega: 2 * Math.PI / (c.period ?? 7.7) }));
  const spongeW = opts.spongeWidth ?? 24;      // m 侧/陆海绵宽
  const breaking = opts.breaking ?? true;
  const gamma = opts.gammaBreak ?? FOAM_SEA_CONST.gammaBreak;
  const breakRate = opts.breakRate ?? 0.06;    // alpha_b 尺度 tuned
  const landward = opts.landward ?? 'absorb';  // 'absorb'|'wall'
  const tol = opts.tol ?? 1e-8, maxIter = opts.maxIter ?? 2000;
  const quantize = opts.quantize ?? 'f64';     // 'f16' 仅作证伪实验
  const picard = breaking ? (opts.picard ?? 4) : 1;
  const alphaBreak = new Float64Array(N);      // 破碎衰减率场(共享)
  // 海绵衰减:到侧/陆边界距离的二次 ramp(入射侧不设,Robin 吸收)
  const alphaSponge = new Float64Array(N); // 形状 q^2(0..1),幅值逐分量定
  const spongeMax = opts.spongeMax ?? 1.6 / Math.max(spongeW, 1);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const dSide = Math.min(i, nx - 1 - i) * dx;
    const dLand = (nz - 1 - j) * dx;
    const d = Math.min(dSide, landward === 'absorb' ? dLand : 1e9);
    if (d < spongeW) { const q = 1 - d / spongeW; alphaSponge[j * nx + i] = q * q; }
  }

  function solveComponent(comp) {
    const { omega, amp, dirDeg, phase } = comp;
    const th = dirDeg * Math.PI / 180;
    // 入射波数以海侧平均深为准
    let hSea = 0, cnt = 0;
    for (let i = 0; i < nx; i++) if (!solid[i]) { hSea += depth[i]; cnt++; }
    hSea = cnt ? hSea / cnt : 8;
    const wkSea = waveKinematics(omega, hSea);
    const kx0 = wkSea.k * Math.sin(th), kz0 = wkSea.k * Math.cos(th);
    const p = new Float64Array(N), kk = new Float64Array(N);
    const diagRe = new Float64Array(N), diagIm = new Float64Array(N);
    const rhsRe = new Float64Array(N), rhsIm = new Float64Array(N);
    const phiInc = (x, z) => {
      const ph = kx0 * x + kz0 * z + phase;
      return [amp * Math.cos(ph), amp * Math.sin(ph)];
    };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const id = j * nx + i;
      if (solid[id]) { diagRe[id] = 1; continue; }
      const wk = waveKinematics(omega, Math.max(depth[id], 0.25));
      kk[id] = wk.k; p[id] = wk.c * wk.cg;
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const id = j * nx + i;
      if (solid[id]) continue;
      const x = i * dx, z = j * dx;
      // 海绵幅值钳制 alpha<=0.03k:实测 alpha=0.18k 时海绵梯度
      // 本身反射 R~0.21(驻波),0.03k 时 R~0.04。吸收主要靠
      // Robin,海绵只收掠射/角部散射——强海绵是已证伪路线。
      const alpha = alphaBreak[id]
        + alphaSponge[id] * Math.min(spongeMax, 0.03 * wkSea.k);
      let dRe = kk[id] * kk[id] * p[id], dIm = 2 * kk[id] * alpha * p[id];
      const faces = [
        [i - 1, j, -1, 0], [i + 1, j, 1, 0], [i, j - 1, 0, -1], [i, j + 1, 0, 1],
      ];
      for (const [ii, jj, nxr, nzr] of faces) {
        if (ii >= 0 && ii < nx && jj >= 0 && jj < nz) {
          const nid = jj * nx + ii;
          if (solid[nid]) continue; // 障碍面 Neumann(反射)
          const pf = 0.5 * (p[id] + p[nid]);
          dRe -= pf / (dx * dx);
        } else {
          // 域边界:陆侧 wall 时 Neumann;余 Robin 总场-散射场
          const isLand = nzr > 0;
          if (isLand && landward === 'wall') continue;
          const kb = kk[id];
          // 面心 Robin:(phi_g-phi_c)/dx-i kb(phi_g+phi_c)/2=g
          // => 耦合项 p/dx*(i kb phi_c+g)/(1-i kb dx/2)
          const den = 1 + (kb * dx / 2) * (kb * dx / 2);
          const invRe = 1 / den, invIm = (kb * dx / 2) / den; // 1/(1-i kb dx/2)
          const coef = p[id] / dx;
          dRe += coef * (-kb * invIm);
          dIm += coef * (kb * invRe);
          const [pr, pi] = phiInc(x + nxr * dx / 2, z + nzr * dx / 2);
          const kn = kx0 * nxr + kz0 * nzr;
          const gr = -(kn - kb) * pi, gi = (kn - kb) * pr; // g=i(kn-kb)phi_inc
          rhsRe[id] -= coef * (gr * invRe - gi * invIm);
          rhsIm[id] -= coef * (gr * invIm + gi * invRe);
        }
      }
      diagRe[id] = dRe; diagIm[id] = dIm;
    }
    // 面系数预计算(0=障碍/边界无耦合),算子应用零分配
    const cL = new Float64Array(N), cR = new Float64Array(N);
    const cD = new Float64Array(N), cU = new Float64Array(N);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const id = j * nx + i;
      if (solid[id]) continue;
      const inv = 0.5 / (dx * dx);
      if (i > 0 && !solid[id - 1]) cL[id] = (p[id] + p[id - 1]) * inv;
      if (i < nx - 1 && !solid[id + 1]) cR[id] = (p[id] + p[id + 1]) * inv;
      if (j > 0 && !solid[id - nx]) cD[id] = (p[id] + p[id - nx]) * inv;
      if (j < nz - 1 && !solid[id + nx]) cU[id] = (p[id] + p[id + nx]) * inv;
    }
    const apply = (xRe, xIm, yRe, yIm) => {
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const id = j * nx + i;
        if (solid[id]) { yRe[id] = xRe[id]; yIm[id] = xIm[id]; continue; }
        let yr = diagRe[id] * xRe[id] - diagIm[id] * xIm[id];
        let yi = diagRe[id] * xIm[id] + diagIm[id] * xRe[id];
        if (cL[id]) { yr += cL[id] * xRe[id - 1]; yi += cL[id] * xIm[id - 1]; }
        if (cR[id]) { yr += cR[id] * xRe[id + 1]; yi += cR[id] * xIm[id + 1]; }
        if (cD[id]) { yr += cD[id] * xRe[id - nx]; yi += cD[id] * xIm[id - nx]; }
        if (cU[id]) { yr += cU[id] * xRe[id + nx]; yi += cU[id] * xIm[id + nx]; }
        yRe[id] = yr; yIm[id] = yi;
      }
    };
    // 初猜=入射波(均匀深时近精确,浅化区仍是好起点)
    const xRe = new Float64Array(N), xIm = new Float64Array(N);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const id = j * nx + i;
      if (solid[id]) continue;
      const [pr, pi] = phiInc(i * dx, j * dx);
      xRe[id] = pr; xIm[id] = pi;
    }
    // 移位 ILU(0) 预条件:M=A+i*beta*k^2*p(移位使分解稳定,
    // Jacobi 对 Helmholtz 太弱:实测 >1000 步;ILU 后量级降十倍)
    const beta = opts.iluShift ?? 0.8;
    const dRe = new Float64Array(N), dIm = new Float64Array(N);
    const lLre = new Float64Array(N), lLim = new Float64Array(N);
    const lDre = new Float64Array(N), lDim = new Float64Array(N);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const id = j * nx + i;
      if (solid[id]) { dRe[id] = 1; continue; }
      let re = diagRe[id], im = diagIm[id] + beta * kk[id] * kk[id] * p[id];
      if (i > 0 && cL[id]) {
        const den = dRe[id - 1] * dRe[id - 1] + dIm[id - 1] * dIm[id - 1] || 1e-30;
        lLre[id] = cL[id] * dRe[id - 1] / den;
        lLim[id] = -cL[id] * dIm[id - 1] / den;
        re -= lLre[id] * cR[id - 1]; im -= lLim[id] * cR[id - 1];
      }
      if (j > 0 && cD[id]) {
        const den = dRe[id - nx] * dRe[id - nx] + dIm[id - nx] * dIm[id - nx] || 1e-30;
        lDre[id] = cD[id] * dRe[id - nx] / den;
        lDim[id] = -cD[id] * dIm[id - nx] / den;
        re -= lDre[id] * cU[id - nx]; im -= lDim[id] * cU[id - nx];
      }
      if (Math.hypot(re, im) < 1e-12) re = 1e-12;
      dRe[id] = re; dIm[id] = im;
    }
    const precFn = (inRe, inIm, outRe, outIm) => {
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const id = j * nx + i;
        let re = inRe[id], im = inIm[id];
        if (i > 0 && cL[id]) {
          re -= lLre[id] * outRe[id - 1] - lLim[id] * outIm[id - 1];
          im -= lLre[id] * outIm[id - 1] + lLim[id] * outRe[id - 1];
        }
        if (j > 0 && cD[id]) {
          re -= lDre[id] * outRe[id - nx] - lDim[id] * outIm[id - nx];
          im -= lDre[id] * outIm[id - nx] + lDim[id] * outRe[id - nx];
        }
        outRe[id] = re; outIm[id] = im;
      }
      for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
        const id = j * nx + i;
        let re = outRe[id], im = outIm[id];
        if (i < nx - 1 && cR[id]) re -= cR[id] * outRe[id + 1], im -= cR[id] * outIm[id + 1];
        if (j < nz - 1 && cU[id]) re -= cU[id] * outRe[id + nx], im -= cU[id] * outIm[id + nx];
        const den = dRe[id] * dRe[id] + dIm[id] * dIm[id] || 1e-30;
        outRe[id] = (re * dRe[id] + im * dIm[id]) / den;
        outIm[id] = (im * dRe[id] - re * dIm[id]) / den;
      }
    };
    const res = bicgstabComplex(apply, precFn, rhsRe, rhsIm, xRe, xIm,
      { tol, maxIter, quantize });
    const ampField = new Float64Array(N);
    for (let id = 0; id < N; id++) ampField[id] = Math.hypot(xRe[id], xIm[id]);
    return { comp, phiRe: xRe, phiIm: xIm, amp: ampField, k: kk, p,
      residual: res.residual, iterations: res.iterations, converged: res.converged };
  }

  // Picard 外循环:解场 -> 等效振幅 -> 破碎衰减 -> 重解(欠松弛)
  let fields = null;
  for (let it = 0; it < picard; it++) {
    fields = comps.map(solveComponent);
    if (!breaking) break;
    let maxChange = 0;
    for (let id = 0; id < N; id++) {
      if (solid[id]) continue;
      let a2 = 0; for (const f of fields) a2 += f.amp[id] * f.amp[id];
      const aEq = Math.sqrt(a2);                    // 能量等效振幅
      const aSat = gamma * Math.max(depth[id], 0.1) / 2;
      const excess = Math.pow(aEq / aSat, 2) - 1;
      const target = excess > 0
        ? Math.min(breakRate * excess / Math.max(depth[id], 0.5), 0.3) : 0;
      const next = alphaBreak[id] + 0.55 * (target - alphaBreak[id]);
      maxChange = Math.max(maxChange, Math.abs(next - alphaBreak[id]));
      alphaBreak[id] = next;
    }
    if (maxChange < 1e-5) break;
  }

  const sampleGrid = (arr, x, z) => {
    const gx = clamp(x / dx, 0, nx - 1.001), gz = clamp(z / dx, 0, nz - 1.001);
    const i0 = Math.floor(gx), j0 = Math.floor(gz), fx = gx - i0, fz = gz - j0;
    const id = j0 * nx + i0;
    return (arr[id] * (1 - fx) + arr[id + 1] * fx) * (1 - fz)
      + (arr[id + nx] * (1 - fx) + arr[id + nx + 1] * fx) * fz;
  };
  /** 单分量复振幅双线性采样(插 re/im,不插幅/相——相位回绕安全)。 */
  function sampleComponent(ci, x, z) {
    const f = fields[ci];
    return { re: sampleGrid(f.phiRe, x, z), im: sampleGrid(f.phiIm, x, z) };
  }
  /** 局地波数矢量 k=Im(∇phi/phi):折射方向由此读出。 */
  function localWavevector(ci, x, z) {
    const e = dx;
    const c = sampleComponent(ci, x, z);
    const cx1 = sampleComponent(ci, x + e, z), cx0 = sampleComponent(ci, x - e, z);
    const cz1 = sampleComponent(ci, x, z + e), cz0 = sampleComponent(ci, x, z - e);
    const grRe = (cx1.re - cx0.re) / (2 * e), grIm = (cx1.im - cx0.im) / (2 * e);
    const gzRe = (cz1.re - cz0.re) / (2 * e), gzIm = (cz1.im - cz0.im) / (2 * e);
    const den = Math.max(c.re * c.re + c.im * c.im, 1e-12);
    return {
      kx: (grIm * c.re - grRe * c.im) / den,
      kz: (gzIm * c.re - gzRe * c.im) / den,
      amp: Math.sqrt(den),
    };
  }
  /** 全分量合成 eta/u/v(t 时刻):u 幅值=omega*coth(kh)*|phi|,
   *  方向=局地波数方向,与 eta 同相(行进波)。 */
  function sample(x, z, t) {
    let eta = 0, u = 0, v = 0;
    const h = Math.max(sampleGrid(depth, x, z), 0.1);
    for (let ci = 0; ci < fields.length; ci++) {
      const f = fields[ci], om = f.comp.omega;
      const ph = sampleComponent(ci, x, z);
      const osc = ph.re * Math.cos(om * t) + ph.im * Math.sin(om * t); // Re phi e^{-iwt}
      eta += osc;
      const kv = localWavevector(ci, x, z);
      const kmag = Math.hypot(kv.kx, kv.kz);
      if (kmag > 1e-9 && kv.amp > 1e-9) {
        const kLoc = sampleGrid(f.k, x, z);
        const uAmp = om / Math.tanh(Math.max(kLoc * h, 0.02));
        u += uAmp * (kv.kx / kmag) * osc;
        v += uAmp * (kv.kz / kmag) * osc;
      }
    }
    return { eta, u, v };
  }
  /** 能量通量矢量(分量求和):F=½ρg·cg·|phi|^2·k̂,W/m。 */
  function energyFlux(x, z) {
    let fx = 0, fz = 0;
    const h = Math.max(sampleGrid(depth, x, z), 0.1);
    for (let ci = 0; ci < fields.length; ci++) {
      const f = fields[ci];
      const wk = waveKinematics(f.comp.omega, h);
      const kv = localWavevector(ci, x, z);
      const kmag = Math.hypot(kv.kx, kv.kz);
      if (kmag < 1e-9) continue;
      const F = 0.5 * FOAM_SEA_CONST.rhoWater * FOAM_SEA_CONST.g * wk.cg * kv.amp * kv.amp;
      fx += F * kv.kx / kmag; fz += F * kv.kz / kmag;
    }
    return { fx, fz, mag: Math.hypot(fx, fz) };
  }
  function stats() {
    let ampMax = 0, breakCells = 0, alphaMax = 0;
    for (let id = 0; id < N; id++) {
      for (const f of fields) ampMax = Math.max(ampMax, f.amp[id]);
      if (alphaBreak[id] > 1e-4) breakCells++;
      alphaMax = Math.max(alphaMax, alphaBreak[id]);
    }
    return {
      nx, nz, dx, ampMax, breakFrac: breakCells / N, alphaBreakMax: alphaMax,
      components: fields.map(f => ({ residual: f.residual,
        iterations: f.iterations, converged: f.converged })),
    };
  }
  return { nx, nz, dx, depth, solid, fields, alphaBreak, alphaSponge,
    sample, sampleComponent, localWavevector, energyFlux, stats, sampleGrid };
}
export { createSeaField };

/** 复 BiCGSTAB+移位 ILU(0) 预条件(矩阵自由)。quantize='f16' 时每步
 *  把迭代向量舍入到 half——仅作证伪实验,生产禁用。 */
function bicgstabComplex(apply, prec, bRe, bIm, xRe, xIm, o) {
  const N = bRe.length;
  const mk = () => new Float64Array(N);
  const rRe = mk(), rIm = mk(), rhRe = mk(), rhIm = mk();
  const pRe = mk(), pIm = mk(), vRe = mk(), vIm = mk();
  const sRe = mk(), sIm = mk(), tRe = mk(), tIm = mk();
  const phRe = mk(), phIm = mk(), shRe = mk(), shIm = mk();
  apply(xRe, xIm, tRe, tIm);
  let bNorm = 0;
  for (let i = 0; i < N; i++) {
    rRe[i] = bRe[i] - tRe[i]; rIm[i] = bIm[i] - tIm[i];
    rhRe[i] = rRe[i]; rhIm[i] = rIm[i];
    bNorm += bRe[i] * bRe[i] + bIm[i] * bIm[i];
  }
  bNorm = Math.sqrt(bNorm) || 1;
  const dot = (aRe, aIm, cRe, cIm) => { // conj(a)·c
    let re = 0, im = 0;
    for (let i = 0; i < N; i++) {
      re += aRe[i] * cRe[i] + aIm[i] * cIm[i];
      im += aRe[i] * cIm[i] - aIm[i] * cRe[i];
    }
    return [re, im];
  };
  const norm = (aRe, aIm) => Math.sqrt(dot(aRe, aIm, aRe, aIm)[0]);
  let rho = [1, 0], alpha = [1, 0], omega = [1, 0];
  let residual = norm(rRe, rIm) / bNorm, iterations = 0;
  const divC = (a, b) => { const d = b[0] * b[0] + b[1] * b[1] || 1e-300;
    return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
  const mulC = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
  for (let it = 0; it < o.maxIter; it++) {
    iterations = it + 1;
    const rhoNew = dot(rhRe, rhIm, rRe, rIm);
    if (Math.hypot(rhoNew[0], rhoNew[1]) < 1e-300) break;
    const beta = mulC(divC(rhoNew, rho), divC(alpha, omega));
    for (let i = 0; i < N; i++) {
      // p = r + beta*(p - omega*v)
      const qRe = pRe[i] - (omega[0] * vRe[i] - omega[1] * vIm[i]);
      const qIm = pIm[i] - (omega[0] * vIm[i] + omega[1] * vRe[i]);
      pRe[i] = rRe[i] + beta[0] * qRe - beta[1] * qIm;
      pIm[i] = rIm[i] + beta[0] * qIm + beta[1] * qRe;
    }
    prec(pRe, pIm, phRe, phIm);
    apply(phRe, phIm, vRe, vIm);
    alpha = divC(rhoNew, dot(rhRe, rhIm, vRe, vIm));
    for (let i = 0; i < N; i++) {
      sRe[i] = rRe[i] - (alpha[0] * vRe[i] - alpha[1] * vIm[i]);
      sIm[i] = rIm[i] - (alpha[0] * vIm[i] + alpha[1] * vRe[i]);
    }
    if (norm(sRe, sIm) / bNorm < o.tol) {
      for (let i = 0; i < N; i++) {
        xRe[i] += alpha[0] * phRe[i] - alpha[1] * phIm[i];
        xIm[i] += alpha[0] * phIm[i] + alpha[1] * phRe[i];
      }
      residual = norm(sRe, sIm) / bNorm;
      break;
    }
    prec(sRe, sIm, shRe, shIm);
    apply(shRe, shIm, tRe, tIm);
    omega = divC(dot(tRe, tIm, sRe, sIm), dot(tRe, tIm, tRe, tIm));
    for (let i = 0; i < N; i++) {
      xRe[i] += (alpha[0] * phRe[i] - alpha[1] * phIm[i])
        + (omega[0] * shRe[i] - omega[1] * shIm[i]);
      xIm[i] += (alpha[0] * phIm[i] + alpha[1] * phRe[i])
        + (omega[0] * shIm[i] + omega[1] * shRe[i]);
      rRe[i] = sRe[i] - (omega[0] * tRe[i] - omega[1] * tIm[i]);
      rIm[i] = sIm[i] - (omega[0] * tIm[i] + omega[1] * tRe[i]);
    }
    if (o.quantize === 'f16') {
      for (let i = 0; i < N; i++) { xRe[i] = quantizeF16(xRe[i]); xIm[i] = quantizeF16(xIm[i]); }
    }
    rho = rhoNew;
    residual = norm(rRe, rIm) / bNorm;
    if (residual < o.tol) break;
    if (Math.hypot(omega[0], omega[1]) < 1e-14) break;
  }
  // 真残差复算(迭代残差在量化/病态时不可信)
  apply(xRe, xIm, tRe, tIm);
  let trueRes = 0;
  for (let i = 0; i < N; i++) {
    const dr = bRe[i] - tRe[i], di = bIm[i] - tIm[i];
    trueRes += dr * dr + di * di;
  }
  trueRes = Math.sqrt(trueRes) / bNorm;
  return { residual: trueRes, iterations, converged: trueRes < Math.max(o.tol * 50, 1e-7) };
}

// =====================================================================
// 2c. 单向嵌套拼接:远海场 -> 近岸松弛带
// =====================================================================
// 拼接纪律(同 spec §5):同一函数、同一时钟、同一增益;混合区落
// 在松弛带内,求解器已被钉在驱动上,无缝是构造性的。单向:近岸
// 反射不回馈稳态场,误差账=反射能量份额 R^2(R~0.05 时 0.25%);
// 松弛带自身反射 >10% 才需特征边界(Flather)。

/** SeaField -> swellAt 形驱动 fn(x,z,t)->{eta,u,v}。
 *  origin 为 SeaField 坐标系在近岸域中的偏移(近岸点+origin=远海点)。 */
export function makeSeaDriver(sea, opts = {}) {
  const gain = opts.gain ?? 1;
  const ox = opts.originX ?? 0, oz = opts.originZ ?? 0;
  return (x, z, t) => {
    const s = sea.sample(x + ox, z + oz, t);
    return { eta: gain * s.eta, u: gain * s.u, v: gain * s.v };
  };
}
/** 两驱动在 z∈[z0,z1] 平滑混合(smoothstep,C1 端点)。
 *  硬切换(z0=z1)为 bypass:导数跳变=假波源。 */
export function blendDrivers(driverA, driverB, { z0 = 0, z1 = 6 } = {}) {
  return (x, z, t) => {
    const w = z1 > z0 ? smooth(z0, z1, z) : (z >= z0 ? 1 : 0);
    if (w <= 0) return driverA(x, z, t);
    if (w >= 1) return driverB(x, z, t);
    const a = driverA(x, z, t), b = driverB(x, z, t);
    return {
      eta: a.eta + (b.eta - a.eta) * w,
      u: a.u + (b.u - a.u) * w,
      v: a.v + (b.v - a.v) * w,
    };
  };
}
/** 嵌套误差账:单向忽略的反射能量、松弛钉扎残差、判据。 */
export function nestingErrorBudget(opts = {}) {
  const R = opts.beachReflection ?? 0.05;        // 近岸振幅反射率
  const relaxRate = opts.relaxRate ?? 14;        // 1/s 松弛带边缘速率
  const bandWidth = opts.bandWidth ?? 6;         // m
  const cg = opts.cg ?? 4;                       // m/s 群速
  const transit = bandWidth / Math.max(cg, 0.1); // 波穿带时间 s
  const pinResidual = Math.exp(-relaxRate * transit / 3); // 带内平均速率~边缘/3
  return {
    neglectedEnergyFrac: R * R,
    pinResidual,
    spliceMismatchFrac: pinResidual, // 混合区在带内时接缝误差量级
    needFlather: (opts.relaxReflection ?? 0) > 0.10,
    oneWayOk: R < 0.15,
  };
}

// =====================================================================
// 2d. f16 证伪:慢变量累积被 ULP 吞掉
// =====================================================================
// 负结果登记(防重试):half float 相对精度 2^-11≈0.05%,存快照
// 无妨;但迭代/累积更新量 <ULP/2 时状态冻结,误差=全部累积量。
// 缓坡场 Picard/迭代更新、泡沫慢衰减、沙账本都属此类。解法:
// 状态 f32/f64,或抖动(随机)舍入保期望——但方差注入稳态场,
// 仅作最后手段。本包一律 f64,GPU 移植 RGBA32F。

export function quantizeF16(x) {
  if (typeof Math.f16round === 'function') return Math.f16round(x);
  // 手工回退:经 DataView?无原生时用 2^-11 相对量化近似
  if (x === 0 || !Number.isFinite(x)) return x;
  const e = Math.floor(Math.log2(Math.abs(x)));
  const ulp = Math.pow(2, e - 10);
  return Math.round(x / ulp) * ulp;
}
/** 慢累积实验:x_{n+1}=Q(x_n+delta)。delta<ULP/2 时 f16 冻结;
 *  抖动舍入以概率 delta/ULP 进位,期望守恒。 */
export function f16AccumulationExperiment(opts = {}) {
  const x0 = opts.x0 ?? 1.0, delta = opts.delta ?? 0.0002;
  const steps = opts.steps ?? 5000, seed = opts.seed ?? 3;
  const exact = x0 + delta * steps;
  let xf = x0;
  for (let i = 0; i < steps; i++) xf = quantizeF16(xf + delta);
  const rng = seededRng(seed);
  let xd = x0;
  for (let i = 0; i < steps; i++) {
    const y = xd + delta;
    const ulp = Math.pow(2, Math.floor(Math.log2(Math.abs(y) || 1)) - 10);
    const lo = Math.floor(y / ulp) * ulp, hi = lo + ulp;
    if (hi > lo) xd = rng() < (y - lo) / (hi - lo) ? hi : lo;
    else xd = quantizeF16(y);
  }
  return {
    exact, f16: xf, dithered: xd,
    f16RelErr: Math.abs(xf - exact) / Math.abs(exact - x0 || 1),
    ditheredRelErr: Math.abs(xd - exact) / Math.abs(exact - x0 || 1),
    ulpAtX0: quantizeF16(x0 + Math.abs(x0) * 1e-3) - quantizeF16(x0),
  };
}
