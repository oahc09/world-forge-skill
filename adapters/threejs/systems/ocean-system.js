// systems/ocean-system @approx PARTIAL — FFT 谱合成海洋生成件
// (spec/water-rendering.md §19)。与 systems/water-system 分工:本件管
// 开阔海面(谱形波浪/级联/破碎泡沫历史/波峰透光),water-system 管
// 池塘/近岸(深度色/焦散/岸线/Snell 窗),真平面倒影仍 helpers/reflector。
// 机制提炼自 owenyuwono/poseidon(MIT)公开原理,原创重写:本件是
// CPU IFFT 参考实现(WebGL 可跑、纯函数核可单测),WebGPU compute
// Stockham 蝶形为移植路径(规格 §19.8),不宣称 GPU 帧时间。
// 核心链:JONSWAP×TMA×Donelan-Banner 方向谱(风海+涌浪双列)→
// 三级联不交波数带 → 色散 ω(k,d) 演化 → 波数加权 choppiness
// (四次滚降,雕涌浪不捏涟漪)+ 前后不对称 lean(压缩点前移至
// 波唇)→ 位移雅可比最小特征值 λmin 注入泡沫历史(衰减+空间
// 耗散+漂移平流,覆盖率对 Monahan 白浪分数标定)→ Jerlov 固有
// 光学性质扩散衰减 μ=√(3a(a+b(1-g))) 波峰透光三因子 → 精确
// Fresnel + GGX 膝部闪光 + 自合成空中透视(海面沉于天空之下)。
// 诚实边界:CPU 更新成本随 N²logN,大场景须移植 GPU;泡沫纹理为
// 程序噪声破碎非烘焙细胞纹理;无岸线/浅水破碎/船尾流;反射为
// 天空梯度 R1 无近景倒影;真机帧时间 UNVERIFIED。

// ---------- 确定性 RNG(种子流独立,禁逐帧重抽) ----------
export function oceanRng(seed = 1) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function gaussPair(rng) { // Box-Muller,一对独立 N(0,1)
  const u = Math.max(rng(), 1e-12), v = rng();
  const r = Math.sqrt(-2 * Math.log(u));
  return [r * Math.cos(2 * Math.PI * v), r * Math.sin(2 * Math.PI * v)];
}

// ---------- 谱形:风海/涌浪双列(Horvath 2015 经验谱族) ----------
// α 与峰频由风速 U、风区 F 导出,不是自由参数:风越大峰越长、
// 能量越高;振幅与波长独立乱调出「短而高」假浪(spec §3.2)。
export const jonswapAlpha = (windSpeed, fetch, g = 9.81) =>
  0.076 * Math.pow((g * fetch) / (windSpeed * windSpeed), -0.22);
export const jonswapPeakOmega = (windSpeed, fetch, g = 9.81) =>
  22 * Math.pow((windSpeed * fetch) / (g * g), -0.33);
// 色散与群速导数:ω²=gk·tanh(kd);dω/dk 谱密度 ω→k 换元用。
export const oceanOmega = (k, depth = 500, g = 9.81) =>
  Math.sqrt(g * k * Math.tanh(Math.min(k * depth, 20)));
export function oceanOmegaDeriv(k, depth = 500, g = 9.81) {
  const kd = Math.min(k * depth, 20), th = Math.tanh(kd);
  const ch = Math.cosh(kd), w = oceanOmega(k, depth, g);
  return w <= 0 ? 0 : g * (depth * k / (ch * ch) + th) / (2 * w);
}
// TMA 有限水深修正:浅水压低低频能量,深水→1。
export function tmaCorrection(omega, depth = 500, g = 9.81) {
  const wh = omega * Math.sqrt(depth / g);
  if (wh <= 1) return 0.5 * wh * wh;
  if (wh >= 2) return 1;
  const t = 2 - wh; return 1 - 0.5 * t * t;
}
// Donelan-Banner 方向扩散:峰频处最集中,两侧张开。
// s(ω)=9.77(ω/ωp)^-2.5 (ω>ωp) / 6.97(ω/ωp)^5 (ω≤ωp)。
export function spreadPower(omega, peakOmega) {
  const r = omega / peakOmega;
  return r > 1 ? 9.77 * Math.pow(r, -2.5) : 6.97 * Math.pow(r, 5);
}
// cos^{2s}(θ/2) 归一化因子多项式(Horvath 表拟合,∫D dθ=1)。
export function cosine2sNorm(s) {
  const s2 = s * s, s3 = s2 * s, s4 = s3 * s;
  return s < 5
    ? -0.000564 * s4 + 0.00776 * s3 - 0.044 * s2 + 0.192 * s + 0.163
    : -4.8e-8 * s4 + 1.07e-5 * s3 - 9.53e-4 * s2 + 5.9e-2 * s + 0.393;
}
// 涌浪方向集中项须带通:裸 tanh(ω/ωp) 在峰上饱和,使短风波也被
// 梳成平行纹(corduroy);峰上乘 ωp/ω 衰减,集中只给涌浪本体。
export const swellConcentration = (omega, peakOmega) => {
  const r = omega / peakOmega;
  return Math.tanh(Math.min(r, 20)) * Math.min(1 / Math.max(r, 1e-3), 1);
};
// 尾部滚降:教科书 JONSWAP ω^-5 尾在斜率谱上是平的(每倍频程
// 同等倾斜=自相似粗糙纹理,无主导波);峰上额外 ω^-tailFalloff
// 买主导尺度,但以 tailFloor 钳制下限防毛细涟漪被删成镜面铬。
export const tailRolloff = (omega, peakOmega, tailFalloff = 0, tailFloor = 1) =>
  Math.pow(Math.max(Math.min(peakOmega / omega, 1), tailFloor), tailFalloff);

export const SEA_PRESETS = {
  // 起始档(tuned,逐场景标定):双列分离比 λ涌/λ风≈3 时读作
  // 「涌浪上骑风海」;分离 <2.4 两列并成一坨,>4 风海成 garnish。
  calm:     { windSpeed: 6,  fetch: 50000,  windDirDeg: 40, scale: 0.42,
              swell: { windSpeed: 11, fetch: 300000, windDirDeg: 14, scale: 0.30 },
              lambda: 1.7, lean: 0.45 },
  moderate: { windSpeed: 9.5, fetch: 80000, windDirDeg: 42, scale: 0.58,
              swell: { windSpeed: 14, fetch: 340000, windDirDeg: 13, scale: 0.40 },
              lambda: 2.35, lean: 0.60 },
  rough:    { windSpeed: 14, fetch: 120000, windDirDeg: 45, scale: 0.55,
              swell: { windSpeed: 16, fetch: 420000, windDirDeg: 18, scale: 0.40 },
              lambda: 2.3, lean: 0.62 },
};
function trainParams(t, g) {
  return { ...t, alpha: jonswapAlpha(t.windSpeed, t.fetch, g),
    peakOmega: jonswapPeakOmega(t.windSpeed, t.fetch, g),
    gamma: t.gamma ?? 4.6, spreadBlend: t.spreadBlend ?? 0.8,
    swellAmt: t.swellAmt ?? 0.45, shortFade: t.shortFade ?? 0.08,
    tailFalloff: t.tailFalloff ?? 0.9, tailFloor: t.tailFloor ?? 0.45,
    dirRad: (t.windDirDeg ?? 0) * Math.PI / 180 };
}
// 单列方向谱 S(ω,θ) [m²·s/rad²]:JONSWAP×TMA×尾滚降×方向分布。
export function directionalSpectrum(omega, theta, train, depth = 500, g = 9.81) {
  if (omega <= 1e-6) return 0;
  const p = train.peakOmega ? train : trainParams(train, g);
  const sigma = omega <= p.peakOmega ? 0.07 : 0.09;
  const r = Math.exp(-((omega - p.peakOmega) ** 2) /
    (2 * sigma * sigma * p.peakOmega * p.peakOmega));
  const jon = p.scale * tmaCorrection(omega, depth, g) * p.alpha * g * g *
    Math.pow(omega, -5) * Math.exp(-1.25 * Math.pow(p.peakOmega / omega, 4)) *
    Math.pow(p.gamma, r) * tailRolloff(omega, p.peakOmega, p.tailFalloff, p.tailFloor) *
    Math.exp(-((p.shortFade * omega * omega / g) ** 2)); // 短波淡出 exp(-(fade·k)²)
  const dth = theta - p.dirRad;
  const s = spreadPower(omega, p.peakOmega) +
    swellConcentration(omega, p.peakOmega) * 16 * p.swellAmt * p.swellAmt;
  const dir = cosine2sNorm(s) * Math.pow(Math.abs(Math.cos(dth / 2)), 2 * s);
  const iso = (2 / Math.PI) * Math.cos(dth) ** 2; // 各向同性地板(双向)
  return jon * (iso * (1 - p.spreadBlend) + dir * p.spreadBlend);
}
// 谱方差数值积分(审计锚):σh²=∫∫S dωdθ,Hs=4σh。
export function spectrumVariance(sea, depth = 500, g = 9.81) {
  const trains = [trainParams(sea, g),
    trainParams({ ...sea.swell, swellAmt: 0.88, spreadBlend: 0.96,
      shortFade: 2.2, tailFalloff: 1.6, tailFloor: 0.16 }, g)];
  let v = 0; const NW = 160, NT = 72;
  for (let i = 0; i < NW; i++) {
    const w = 0.12 * Math.pow(3.2 / 0.12, (i + 0.5) / NW);
    const dw = w * Math.log(3.2 / 0.12) / NW;
    for (let j = 0; j < NT; j++) {
      const th = -Math.PI + 2 * Math.PI * (j + 0.5) / NT;
      for (const t of trains) v += directionalSpectrum(w, th, t, depth, g) * dw * 2 * Math.PI / NT;
    }
  }
  return v;
}

// ---------- 级联带设计(不交波数带,模式格计数审计) ----------
// 每级联最短波须 ≥6 texel(双线性导数近 Nyquist 印菱形纹);
// 最长波在 tile 内重复 ≥4 次(重复太少=衍射光栅 corduroy,
// 峰值波环上模式数太少波峰成无限直轨)。手递波长由上一级联
// 的最短波决定,带与带不交,能量不双计。
export function cascadePlan(lengthScales = [1024, 144, 24], N = 128) {
  const plan = []; let lambdaMax = lengthScales[0] / 4;
  for (let i = 0; i < lengthScales.length; i++) {
    const L = lengthScales[i], texel = L / N;
    const lambdaMin = Math.max(6 * texel, 0.35);
    plan.push({ lengthScale: L, texel, lambdaMin, lambdaMax,
      kLow: 2 * Math.PI / lambdaMax, kHigh: 2 * Math.PI / lambdaMin,
      repeatsOfLongest: L / lambdaMax, texelsPerShortest: lambdaMin / texel });
    lambdaMax = lambdaMin;
  }
  return plan;
}
// 波长 λ 的波在边长 L 的模式格上环半径指数与方向瓣内模式估计。
export function modeLatticeAudit(L, lambda, lobeDeg = 50) {
  const ring = L / lambda;
  const onRing = 2 * Math.PI * ring;
  // 谱峰有宽度:带内模式数按环带 [ring/√2, ring·√2] 面积×瓣占比计,
  // 只数单环会低估波峰包络自由度(波峰成有限弧靠带内拍频)。
  const bandModes = Math.PI * ((ring * Math.SQRT2) ** 2 - (ring / Math.SQRT2) ** 2)
    * lobeDeg / 360;
  return { ringIndex: ring, modesOnRing: onRing,
    modesInLobe: onRing * lobeDeg / 360, bandModesInLobe: bandModes };
}

// ---------- choppiness 波数加权 + lean 前后不对称 ----------
// 平坦 λ 的折叠项 λ·k·a 随 k 增长:雕得动涌浪时涟漪先捏成
// 折叠噪声并喷泡沫斑。四次滚降(非二次 Lorentzian,太缓)使
// 膝部成带边:膝下全雕、膝上落到 floor。
export function choppinessWeight(k, knee = 0.30, floor = 0.18) {
  const r = k / knee, r2 = r * r;
  return floor + (1 - floor) / (r2 * r2 + 1);
}
// lean:水平位移加同相分量(投影到风向保实场 m(-k)=conj(m(k))),
// 最大压缩相位由波峰 θ=0 前移至 atan2(lean, chop):前脸陡、
// 背脸成长坡,折叠落波唇而非波峰正中。lean 过大整前脸折叠
// 成白毯,起始档 0.45–0.62。
export const leanCompressionPhase = (lean, chop = 1) => Math.atan2(lean, chop);

// ---------- 泡沫:λmin 判据 + 历史状态 + 覆盖率标定 ----------
// 位移雅可比 J=[[jxx,jxz],[jxz,jzz]] 最小特征值:1=平水,0=尖点,
// <0=自交折叠。用 λmin 不用 det:det=λmin·λmax,一向折叠可被
// 另一向拉伸掩盖;λmin 无量纲、尺度局部,同一阈值通吃各级联
// (高度阈值不行:只有大级联有米级高度)。
export function jacobianMinEigen(jxx, jxz, jzz) {
  const half = (jxx + jzz) / 2;
  const disc = 0.5 * Math.sqrt((jxx - jzz) ** 2 + 4 * jxz * jxz);
  return half - disc;
}
// Monahan & O'Muircheartaigh 白浪覆盖分数 W=3.84e-6·U^3.41:
// 泡沫面积的标定靶,不是凭眼调阈值(U=10.5→~1%,15→4%,20→10%)。
export const whitecapCoverage = U => 3.84e-6 * Math.pow(Math.max(U, 0), 3.41);
// 视觉剂量覆盖(2026-12-18 盲评修复,artistic 声明):moderate
// 物理 W=0.83% 在低机位静帧低于可读阈(盲评增量≈0),呈现标定
// 用 W×4.2 钳 [0.4%,8.5%](calm .73%/moderate 3.48%/rough
// 8.5%);whitecapCoverage 物理审计口径不变,stats 双报。
export const foamVisualCoverage = U =>
  Math.min(0.085, Math.max(0.004, whitecapCoverage(U) * 4.2));
// 给定 λmin 样本与目标覆盖率,反解阈值(分位数)——标定工具。
export function foamThresholdForCoverage(lMinSamples, coverage) {
  const a = [...lMinSamples].sort((x, y) => x - y);
  if (!a.length) return 0.32;
  const idx = Math.min(a.length - 1, Math.max(0, Math.floor(coverage * a.length)));
  return a[idx];
}
// 泡沫历史单步(纯函数核):注入深度 f=1-λmin(硬破碎活得久,
// 不是二值旗),指数衰减 τ(海水 ~3.9s,按 √(L/144) 级联缩放:
// 大破碎相速大、泡沫寿命随载波周期),空间耗散向 tent 邻域混合
// (只衰减不扩散=原地硬边消失),漂移半拉格朗日回溯在网格版。
export function foamHistoryStep(fPrev, fTent, lMin, dt, tau, spread = 1.3) {
  const blurW = Math.min(dt * spread, 0.30);
  const mixed = fPrev + (fTent - fPrev) * blurW;
  const tauEff = Math.max(Math.min(tau, dt * 1500), 1e-3); // 半浮点防停滞上限同理
  const decayed = mixed * Math.exp(-dt / tauEff);
  const injected = Math.min((1 - lMin) * 1.03, 8);
  return Math.max(injected, decayed, 0);
}
export const foamTauForCascade = (L, baseTau = 3.9) => baseTau * Math.sqrt(L / 144);

// ---------- Jerlov 固有光学性质与扩散衰减 ----------
// a=吸收 b=散射 [1/m] @600/550/450nm,Solonenko & Mobley 2015
// Jerlov 沿岸水型表(事实数据,引用见 spec §19)。粒子相位
// g=0.924(Petzold):散射几乎不偏折,b 本身不衰减,约化
// b(1-g) 才计数;多次散射后光在扩散,衰减 μ=√(3a(a+b(1-g)))
// 而非束消光 a+b(后者过暗且杀绿——逆光波峰恰恰保绿)。
export const JERLOV_IOP = {
  '1C': { a: [0.236, 0.076, 0.105], b: [0.314, 0.365, 0.514] },
  '3C': { a: [0.239, 0.082, 0.154], b: [0.916, 1.060, 1.500] },
};
export const PARTICLE_G = 0.924;
export function diffusionAttenuation(type = '1C', g = PARTICLE_G) {
  const { a, b } = JERLOV_IOP[type];
  return a.map((av, i) => Math.sqrt(3 * av * (av + b[i] * (1 - g))));
}
export const diffusionTransmittance = (mu, d) =>
  mu.map(m => Math.exp(-m * Math.max(d, 0)));
// 波峰透光三因子:入射面 Fresnel(远脸,太阳穿入)× HG 前向
// 出口瓣(峰归一,g 只定宽不定高)× 扩散透射(折射路径长)。
// 薄唇 0.6m 暖近白、厚基 3m 玉绿——同一指数两采样,非两色卡。
export function hgForwardPeak(cosT, g = 0.62) {
  const r = ((1 - g) ** 2) / Math.max(1 + g * g - 2 * g * cosT, 1e-4);
  return r * Math.sqrt(r);
}
export function crestTransmittance({ path = 1.2, cosSunView = 0.8,
    type = '1C', entryFresnel = 0.05 } = {}) {
  const mu = diffusionAttenuation(type);
  const lobe = hgForwardPeak(cosSunView);
  return diffusionTransmittance(mu, path)
    .map(t => t * (1 - entryFresnel) * Math.min(lobe, 1));
}
// GGX 膝部压缩:x/(x+knee)·max——闪光路要有对比(核心:裙边
// 比),膝部在 Fresnel 之后施加,免保色 hold-back 决定闪光亮度。
export const ggxKnee = (x, knee = 3, max = 4) => x / (x + knee) * max;
// 斜率方差→粗糙度(Toksvig 记账):亚像素法线细节消失时能量
// 转入更宽高光瓣而非淡出法线(淡出=远景变镜面);footprint 项
// 兜底 mip 平均后方差趋零的远水。
export function oceanRoughness(slopeVar = 0, footprint = 0) {
  const r = Math.sqrt(0.075 ** 2 + 0.36 * Math.min(slopeVar, 0.25) +
    0.09 * (1 - Math.exp(-0.55 * footprint)));
  return Math.min(r, 0.60);
}
// 世界锚定振幅包络:FFT 海周期性(tile 重复),变异只能活在
// 世界坐标渲染侧;两不可通约尺度调制位移/法线/泡沫,均值 1。
export function ampEnvelope(x, z) {
  const n = (px, pz) => {
    const h = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
      return s - Math.floor(s); };
    const i = Math.floor(px), j = Math.floor(pz), fx = px - i, fz = pz - j;
    const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
    return h(i, j) * (1 - sx) * (1 - sz) + h(i + 1, j) * sx * (1 - sz) +
      h(i, j + 1) * (1 - sx) * sz + h(i + 1, j + 1) * sx * sz;
  };
  const v = 1 + (n(x / 1730, z / 1730) - 0.5) * 0.55 +
    (n(x / 613 + 0.37, z / 613) - 0.5) * 0.35;
  return Math.min(1.4, Math.max(0.6, v));
}
// 径向网格半径:dr(i)=spacing(1+i/soften)²,近密远疏到地平线;
// 角分辨率恒定→三角像素覆盖近似恒定;外圈远宽于最长波,
// 位移面自平为干净地平线而非波墙。
export function radialGridRadii(rings = 220, spacing = 0.35, soften = 41) {
  const radii = new Float64Array(rings + 1);
  for (let i = 1; i <= rings; i++) {
    const g = 1 + (i - 1) / soften;
    radii[i] = radii[i - 1] + spacing * g * g;
  }
  return radii;
}

// ---------- CPU IFFT(基-2,归一化逆变换;移植 GPU 蝶形同数学) ----------
export function ifft1d(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = 2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cwr = 1, cwi = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j, b = a + len / 2;
        const vr = re[b] * cwr - im[b] * cwi, vi = re[b] * cwi + im[b] * cwr;
        re[b] = re[a] - vr; im[b] = im[a] - vi;
        re[a] += vr; im[a] += vi;
        const nwr = cwr * wr - cwi * wi; cwi = cwr * wi + cwi * wr; cwr = nwr;
      }
    }
  }
  for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
export function ifft2(re, im, N) { // 行后列,原地
  const tr = new Float64Array(N), ti = new Float64Array(N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) { tr[x] = re[y * N + x]; ti[x] = im[y * N + x]; }
    ifft1d(tr, ti);
    for (let x = 0; x < N; x++) { re[y * N + x] = tr[x]; im[y * N + x] = ti[x]; }
  }
  for (let x = 0; x < N; x++) {
    for (let y = 0; y < N; y++) { tr[y] = re[y * N + x]; ti[y] = im[y * N + x]; }
    ifft1d(tr, ti);
    for (let y = 0; y < N; y++) { re[y * N + x] = tr[y]; im[y * N + x] = ti[y]; }
  }
}

// ---------- 级联场:h0 谱 → 演化 → 位移/导数/泡沫网格 ----------
export function createOceanCascade({ N = 128, lengthScale = 1024,
    band, sea = SEA_PRESETS.moderate, seed = 7, depth = 500, g = 9.81,
    lambda = 2.0, lean = 0.55, chopKnee = 0.30, chopFloor = 0.18,
    foamDecay = 3.9, foamSpread = 1.3 } = {}) {
  const L = lengthScale, dk = 2 * Math.PI / L;
  const trains = [trainParams(sea, g),
    trainParams({ ...sea.swell, swellAmt: 0.88, spreadBlend: 0.96,
      shortFade: 2.2, tailFalloff: 1.6, tailFloor: 0.16,
      scale: (sea.swell.scale ?? 0.34) *
        Math.pow(Math.min(1.7, Math.max(0.35, sea.windSpeed / 10.5)), 0.7) }, g)];
  const windRad = trains[0].dirRad;
  const wind = [Math.cos(windRad), Math.sin(windRad)];
  const rng = oceanRng(seed * 7919 + Math.round(L));
  const h0re = new Float64Array(N * N), h0im = new Float64Array(N * N);
  const kxA = new Float64Array(N * N), kzA = new Float64Array(N * N);
  const omA = new Float64Array(N * N);
  let variance = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const kx = (x - N / 2) * dk, kz = (y - N / 2) * dk;
    const k = Math.hypot(kx, kz);
    kxA[i] = kx; kzA[i] = kz; omA[i] = oceanOmega(Math.max(k, 1e-6), depth, g);
    if (k < band.kLow || k > band.kHigh || k < 1e-9) continue;
    const theta = Math.atan2(kz, kx), w = omA[i];
    let S = 0;
    for (const t of trains) S += directionalSpectrum(w, theta, t, depth, g);
    // S(ω,θ)→S(kx,kz):乘 (dω/dk)/k;模式方差=S_k·dk²
    const Sk = S * oceanOmegaDeriv(k, depth, g) / k;
    const modeVar = Sk * dk * dk;
    variance += modeVar;
    // E|h0|²=modeVar/2:gr,gi~N(0,1) 时 E|gr+i·gi|²=2,
    // 系数 c=√modeVar/2;演化后 E|H(k)|²=2E|h0|²=modeVar,
    // 空间方差=ΣmodeVar(单测以实测 σh 对理论值回归)。
    const c = Math.sqrt(modeVar) / 2;
    const [gr, gi] = gaussPair(rng);
    h0re[i] = gr * c; h0im[i] = gi * c;
  }
  const fields = { h: new Float64Array(N * N), dx: new Float64Array(N * N),
    dz: new Float64Array(N * N), dhx: new Float64Array(N * N),
    dhz: new Float64Array(N * N), jxx: new Float64Array(N * N),
    jxz: new Float64Array(N * N), jzz: new Float64Array(N * N),
    lMin: new Float64Array(N * N), foam: new Float64Array(N * N) };
  const tau = foamTauForCascade(L, foamDecay);
  function synth(packA, packB, outA, outB) {
    // packA/packB: 谱乘子函数 (i,kx,kz,k)->[re,im] 相对 H 的复乘子;
    // 两实场打包 A+iB 一次 IFFT(两者谱均 Hermitian)。
    const re = new Float64Array(N * N), im = new Float64Array(N * N);
    for (let i = 0; i < N * N; i++) {
      const [ar, ai] = packA(i), [br, bi] = packB(i);
      // (A + iB)·H
      const hr = Hre[i], hi = Him[i];
      const mr = ar - bi, mi = ai + br;
      re[i] = mr * hr - mi * hi; im[i] = mr * hi + mi * hr;
    }
    ifft2(re, im, N);
    const scale = N * N;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, sign = ((x + y) % 2 === 0) ? 1 : -1;
      outA[i] = re[i] * scale * sign; outB[i] = im[i] * scale * sign;
    }
  }
  let Hre = new Float64Array(N * N), Him = new Float64Array(N * N);
  function evolve(t) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const xm = (N - x) % N, ym = (N - y) % N, ic = ym * N + xm;
      const ph = omA[i] * t, c = Math.cos(ph), s = Math.sin(ph);
      // H(k,t)=h0(k)e^{-iωt}+conj(h0(-k))e^{iωt}
      Hre[i] = (h0re[i] * c + h0im[i] * s) + (h0re[ic] * c + h0im[ic] * s);
      Him[i] = (h0im[i] * c - h0re[i] * s) + (-h0im[ic] * c + h0re[ic] * s);
    }
    const chop = i => { const k = Math.hypot(kxA[i], kzA[i]);
      return k < 1e-9 ? 0 : choppinessWeight(k, chopKnee, chopFloor); };
    const leanP = i => { const k = Math.hypot(kxA[i], kzA[i]);
      return k < 1e-9 ? 0 : lean * chop(i) *
        (kxA[i] * wind[0] + kzA[i] * wind[1]) / k; };
    // 位移乘子 m_x=k̂x(leanProj+i·chop)·λ;m_z 同理 k̂z
    const dispMul = (comp) => i => {
      const k = Math.hypot(kxA[i], kzA[i]);
      if (k < 1e-9) return [0, 0];
      const kh = (comp === 0 ? kxA[i] : kzA[i]) / k;
      return [kh * leanP(i) * lambda, kh * chop(i) * lambda];
    };
    const deriv = (mul, axis) => i => {
      const [mr, mi] = mul(i), kk = axis === 0 ? kxA[i] : kzA[i];
      return [-kk * mi, kk * mr]; // i·k·m
    };
    const one = () => [1, 0];
    const dhxM = i => [0, kxA[i]], dhzM = i => [0, kzA[i]];
    synth(one, dispMul(0), fields.h, fields.dx);
    synth(dispMul(1), dhxM, fields.dz, fields.dhx);
    synth(dhzM, deriv(dispMul(0), 0), fields.dhz, fields.jxx);
    synth(deriv(dispMul(1), 0), deriv(dispMul(1), 1), fields.jxz, fields.jzz);
    for (let i = 0; i < N * N; i++) {
      fields.jxx[i] += 1; fields.jzz[i] += 1;
      fields.lMin[i] = jacobianMinEigen(fields.jxx[i], fields.jxz[i], fields.jzz[i]);
    }
    return fields;
  }
  function updateFoam(dt, drift = [0, 0]) {
    if (dt <= 0) return fields.foam;
    const prev = Float64Array.from(fields.foam), texel = L / N;
    const sample = (u, v) => {
      const x = ((u % 1) + 1) % 1 * N - 0.5, y = ((v % 1) + 1) % 1 * N - 0.5;
      const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
      const g = (xx, yy) => prev[(((yy % N) + N) % N) * N + (((xx % N) + N) % N)];
      return g(x0, y0) * (1 - fx) * (1 - fy) + g(x0 + 1, y0) * fx * (1 - fy) +
        g(x0, y0 + 1) * (1 - fx) * fy + g(x0 + 1, y0 + 1) * fx * fy;
    };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const u = (x + 0.5) / N - drift[0] * dt / L;
      const v = (y + 0.5) / N - drift[1] * dt / L;
      const tx = 1 / N;
      const tent = 0.25 * (sample(u + tx / 2, v + tx / 2) + sample(u - tx / 2, v + tx / 2) +
        sample(u + tx / 2, v - tx / 2) + sample(u - tx / 2, v - tx / 2));
      fields.foam[i] = foamHistoryStep(sample(u, v), tent, fields.lMin[i],
        dt, tau, foamSpread);
    }
    return fields.foam;
  }
  function sampleField(field, x, z) { // 世界坐标→tile 双线性(周期)
    const u = ((x / L) % 1 + 1) % 1 * N - 0.5;
    const v = ((z / L) % 1 + 1) % 1 * N - 0.5;
    const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
    const g = (xx, yy) => field[(((yy % N) + N) % N) * N + (((xx % N) + N) % N)];
    return g(x0, y0) * (1 - fx) * (1 - fy) + g(x0 + 1, y0) * fx * (1 - fy) +
      g(x0, y0 + 1) * (1 - fx) * fy + g(x0 + 1, y0 + 1) * fx * fy;
  }
  return { N, lengthScale: L, band, fields, variance, tau, evolve,
    updateFoam, sampleField,
    audit(foamThreshold = 0.32) {
      let mh = 0, vh = 0, foamCov = 0, lMinMin = 9;
      for (let i = 0; i < N * N; i++) { mh += fields.h[i]; }
      mh /= N * N;
      for (let i = 0; i < N * N; i++) { vh += (fields.h[i] - mh) ** 2;
        if (fields.foam[i] > 1 - foamThreshold) foamCov++;
        lMinMin = Math.min(lMinMin, fields.lMin[i]); }
      return { sigmaH: Math.sqrt(vh / (N * N)), theorySigma: Math.sqrt(variance),
        foamCoverage: foamCov / (N * N), lMinMin, meanH: mh };
    } };
}

// ---------- Three.js 海面:径向网格 + CPU 级联采样 + 光学着色 ----------
export function makeOceanSurface(THREE, { sea = SEA_PRESETS.moderate,
    seed = 7, N = 128, lengthScales = [1024, 144, 24],
    rings = 320, sectors = 256, spacing = 0.45, soften = 30,
    sunDir = [0.45, 0.62, -0.64], sunColor = [1.0, 0.92, 0.78],
    skyHorizon = [0.62, 0.74, 0.88], skyZenith = [0.16, 0.34, 0.66],
    palette = 0.35, // 0=沿岸绿(Jerlov 3C) 1=开阔蓝(1C 向)
    foamThreshold = null, foamGain = 1.5, sssGain = 1, glitterGain = 1,
    ageToneFloor = 0.68, // 老泡沫色调地板(2026-12-19 PARTIAL 迭代旋钮)
    hazeRange = 9000 } = {}) {
  const plan = cascadePlan(lengthScales, N);
  const cascades = plan.map((band, i) => createOceanCascade({
    N, lengthScale: band.lengthScale, band, sea, seed: seed + i * 131,
    lambda: sea.lambda ?? 2.0, lean: sea.lean ?? 0.55 }));
  const radii = radialGridRadii(rings, spacing, soften);
  const vcount = rings * sectors + 1;
  const base = new Float32Array(vcount * 2);
  const pos = new Float32Array(vcount * 3);
  const nor = new Float32Array(vcount * 3);
  const aux = new Float32Array(vcount * 4); // foam, crestRel, height, envelope
  const step = 2 * Math.PI / sectors;
  for (let i = 1; i <= rings; i++) {
    const off = (i % 2) * 0.5 * step; // 奇环半扇区错位,破辐条楔形纹
    for (let j = 0; j < sectors; j++) {
      const v = 1 + (i - 1) * sectors + j;
      base[v * 2] = radii[i] * Math.cos(j * step + off);
      base[v * 2 + 1] = radii[i] * Math.sin(j * step + off);
    }
  }
  const idx = [];
  // 逐三角按有向面积校正绕序(XZ 平面法线朝上):奇环半扇区错位
  // 使对角线方向逐环翻转,写死奇偶分支必有一半环带背面朝上
  // (实渲同心暗环伪影),机械校正根除。
  const pushTri = (a, b, c) => {
    const ax = base[a * 2], az = base[a * 2 + 1];
    const crossY = (base[b * 2 + 1] - az) * (base[c * 2] - ax) -
      (base[b * 2] - ax) * (base[c * 2 + 1] - az);
    if (crossY >= 0) idx.push(a, b, c); else idx.push(a, c, b);
  };
  for (let j = 0; j < sectors; j++) pushTri(0, 1 + j, 1 + (j + 1) % sectors);
  for (let i = 1; i < rings; i++) {
    const a = 1 + (i - 1) * sectors, b = 1 + i * sectors;
    for (let j = 0; j < sectors; j++) {
      const j2 = (j + 1) % sectors;
      pushTri(a + j, b + j, a + j2);
      pushTri(a + j2, b + j, b + j2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aNormal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('aAux', new THREE.BufferAttribute(aux, 4));
  geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), radii[rings]);
  const muClear = diffusionAttenuation('1C'), muTurbid = diffusionAttenuation('3C');
  const uniforms = {
    uSunDir: { value: new THREE.Vector3(...sunDir).normalize() },
    uSunColor: { value: new THREE.Vector3(...sunColor) },
    uSkyHorizon: { value: new THREE.Vector3(...skyHorizon) },
    uSkyZenith: { value: new THREE.Vector3(...skyZenith) },
    uPalette: { value: palette }, uFoamThreshold: { value: foamThreshold ?? 0.8 },
    uFoamGain: { value: foamGain }, uSssGain: { value: sssGain },
    uGlitterGain: { value: glitterGain }, uHazeRange: { value: hazeRange },
    uAgeToneFloor: { value: ageToneFloor },
    uMuClear: { value: new THREE.Vector3(...muClear) },
    uMuTurbid: { value: new THREE.Vector3(...muTurbid) },
    uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      attribute vec3 aNormal; attribute vec4 aAux;
      varying vec3 vWorld; varying vec3 vNormal; varying vec4 vAux;
      void main(){ vWorld=position; vNormal=aNormal; vAux=aAux;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: /* glsl */`
      precision highp float;
      uniform vec3 uSunDir,uSunColor,uSkyHorizon,uSkyZenith,uMuClear,uMuTurbid;
      uniform float uPalette,uFoamThreshold,uFoamGain,uSssGain,uGlitterGain,
        uHazeRange,uTime,uAgeToneFloor;
      varying vec3 vWorld; varying vec3 vNormal; varying vec4 vAux;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      float fbm(vec2 p){return noise(p)*.55+noise(p*2.17)*.28+noise(p*4.53)*.17;}
      // 精确介电 Fresnel(n=1.34 海水):Schlick 无临界角,水下窗外
      // 差 40 倍;此处双向共用一式,超临界 k<0 自动给 1。
      float fresnelExact(float cosI,float eta){
        float ci=abs(cosI);
        float k=1.0-eta*eta*(1.0-ci*ci);
        float ct=sqrt(max(k,0.0));
        float rs=(eta*ci-ct)/max(eta*ci+ct,1e-5);
        float rp=(eta*ct-ci)/max(eta*ct+ci,1e-5);
        return 0.5*(rs*rs+rp*rp); }
      vec3 skyGrad(vec3 d){
        float t=pow(clamp(d.y,0.0,1.0),0.55);
        return mix(uSkyHorizon,uSkyZenith,t); }
      void main(){
        vec3 V=normalize(cameraPosition-vWorld);
        float dist=length(cameraPosition-vWorld);
        // 亚格涟漪法线(细尺度,随 footprint 淡出防远景噪点)
        float foot=clamp(dist/260.0,0.0,1.0);
        vec2 rp=vWorld.xz*1.35+vec2(uTime*0.05,uTime*0.03);
        float e=0.35;
        float gx=fbm(rp+vec2(e,0.))-fbm(rp-vec2(e,0.));
        float gz=fbm(rp+vec2(0.,e))-fbm(rp-vec2(0.,e));
        vec3 N=normalize(vNormal+vec3(-gx,0.0,-gz)*0.38*(1.0-foot));
        if(!gl_FrontFacing) N=-N;
        float cosI=clamp(dot(N,V),0.0,1.0);
        float eta=gl_FrontFacing? (1.0/1.34) : 1.34;
        float F=fresnelExact(cosI,eta);
        // 反射:粗糙度随距离/斜率方差,镜面方向向平水放松(封顶
        // 留 1/4 几何法线,免远带死平),色度随瓣平均回收
        float rough=clamp(0.09+0.34*foot+0.18*(1.0-N.y),0.09,0.60);
        vec3 Nr=normalize(mix(N,vec3(0.,1.,0.),min(rough*1.7,0.74)));
        vec3 R=reflect(-V,Nr); R.y=abs(R.y);
        vec3 refl=skyGrad(R);
        float warm=max(refl.r-refl.b,0.0);
        refl=mix(refl,refl*vec3(0.86,0.99,1.16),clamp(warm*3.5,0.,0.8));
        float desat=clamp(rough*1.2,0.0,0.6);
        refl=mix(refl,vec3(dot(refl,vec3(.333)))*vec3(0.84,1.0,1.21),desat*0.62);
        refl*=vec3(0.42,0.56,0.74); // 海面自身滤镜:粗糙反射非天空原样
        // 水体:高度渐近坡道(禁 saturate 等高线)+水团游走三尺度
        float h=vAux.z;
        float lift=1.0-exp(-max(h+1.8,0.0)/1.35);
        float mass=fbm(vWorld.xz*0.0055)*0.6+fbm(vWorld.xz*0.021+7.3)*0.4;
        vec3 trough=mix(vec3(0.003,0.016,0.015),vec3(0.002,0.009,0.022),uPalette);
        vec3 body=mix(vec3(0.010,0.072,0.080),vec3(0.008,0.038,0.100),uPalette);
        vec3 crest=mix(vec3(0.150,0.470,0.430),vec3(0.120,0.340,0.530),uPalette);
        vec3 water=mix(trough,body,clamp(lift*1.15,0.0,1.0));
        water=mix(water,body*1.25,clamp((mass-0.5)*1.1,0.0,0.55));
        float shallow=clamp(vAux.y/1.15,0.0,1.0)*0.72;
        water=mix(water,crest,shallow*clamp(dot(N,uSunDir)*0.5+0.5,0.0,1.0));
        // 单次散射肩光(视角无关,填近黑到天空洗白之间的值域)
        float sunFace=clamp(dot(N,uSunDir),0.0,1.0);
        water*=0.58+0.50*sunFace; // 波面朝向价值差(背光面沉)
        water+=mix(vec3(0.070,0.260,0.245),vec3(0.060,0.165,0.380),uPalette)
          *uSunColor*(0.14+0.55*shallow)*sunFace;
        // 波峰透光三因子:入射 Fresnel×HG 前向瓣×扩散透射 exp(-μd)
        // 剂量(盲评修复):HG 纯前向瓣在 moderate 机位 cosSV~0.54
        // 仅 0.09 不可读;加多次散射各向同性地板 0.18 并放大
        // 前向瓣,thin 标尺收紧,系数 1.9->3.0,软钳防 golden 过曝
        float thin=clamp(vAux.y/0.50,0.0,1.0);
        float path=mix(2.6,0.55,thin);
        vec3 mu=mix(uMuTurbid,uMuClear,uPalette);
        vec3 trans=exp(-mu*path);
        float cosSV=clamp(dot(-V,uSunDir),-1.0,1.0);
        float rr=(0.38*0.38)/max(1.0+0.62*0.62-2.0*0.62*cosSV,1e-4);
        float hg=rr*sqrt(rr);
        float entry=1.0-fresnelExact(clamp(dot(uSunDir,N),0.0,1.0),1.0/1.34);
        float sssBreak=0.5+0.5*fbm(vWorld.xz*0.33+4.7);
        vec3 sssRaw=trans*uSunColor*entry
          *(0.10+0.90*min(hg*1.4,1.0))*thin*thin*2.2
          *sssBreak*uSssGain;
        vec3 sss=sssRaw/(1.0+sssRaw*1.1);
        // 太阳闪光 GGX 膝部(Fresnel 在压缩之后)
        vec3 H=normalize(V+uSunDir);
        float roughS=clamp(rough,0.17,0.40);
        float a2=pow(roughS,4.0);
        float ndh=max(dot(N,H),0.0);
        float ggx=a2/(3.14159*pow(ndh*ndh*(a2-1.0)+1.0,2.0));
        float spec=ggx/(ggx+2.6)*4.0*uGlitterGain;
        float hazePre=1.0-exp(-dist/uHazeRange);
        vec3 col=mix(water+sss,refl,clamp((F*0.74+0.02)*(1.0-0.38*hazePre),0.0,0.78)); // 近水 hold-back+远水保色
        col+=uSunColor*mix(vec3(1.0),uSunColor,0.75)*spec*max(F,0.09);
        // 泡沫:历史深度 f→覆盖,细胞噪声破碎边缘,年龄色调阶梯
        // (新帽亮/老筏暗),微起伏梯度投影太阳,下沉气泡羽流乳化
        float f=vAux.x*uFoamGain;
        float lace=fbm(vWorld.xz*0.80+vec2(uTime*0.008,-uTime*0.005))*0.62
                 +fbm(vWorld.xz*3.1)*0.38;
        float f0=max(1.0-uFoamThreshold,0.02);
        float cov=pow(smoothstep(f0*0.80,f0*1.15,f+(lace-0.5)*0.30*f0),0.7);
        float ageTone=mix(uAgeToneFloor,1.0,clamp(f/(3.0*f0),0.0,1.0));
        float relief=1.0+(lace-0.5)*0.30*clamp(uSunDir.y+0.35,0.0,1.0);
        vec3 foamCol=vec3(1.12,1.15,1.16)*(0.42+0.68*sunFace)*ageTone*relief
          *mix(vec3(1.0),uSunColor,0.35);
        float milk=smoothstep(0.3*f0,1.8*f0,f)*0.22;
        col=mix(col,mix(body,vec3(0.55,0.72,0.70),0.55),milk*(1.0-cov));
        col=mix(col,foamCol,clamp(cov,0.0,1.0));
        // 自合成空中透视:目标=地平线稍上天空×0.82(海沉于天之下,
        // 地平线是干净台阶非辉光带),最后施加,闪光泡沫不逃逸
        float haze=1.0-exp(-dist/uHazeRange);
        vec3 hazeTarget=skyGrad(normalize(vec3(-V.x,0.012,-V.z)))*0.55;
        col=mix(col,hazeTarget,clamp(haze,0.0,0.97));
        gl_FragColor=vec4(col,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  let stats = {};
  function update(t, dt = 0) {
    const t0 = performance.now();
    for (const c of cascades) c.evolve(t);
    if (foamGain > 0 && foamThreshold == null && !uniforms.uFoamThreshold.calibrated) {
      const pool = [];
      for (const c of cascades.slice(0, 2)) pool.push(...c.fields.lMin);
      // 标定折 foamGain:着色 f=foam*gain,阈值须同单位,
      // 否则默认 gain1.5 实际覆盖超靶(剂量失控)
      const thr0 = foamThresholdForCoverage(pool,
        foamVisualCoverage(sea.windSpeed));
      uniforms.uFoamThreshold.value = 1 - foamGain * (1 - thr0);
      uniforms.uFoamThreshold.calibrated = true;
    }
    if (dt > 0 && foamGain > 0) { // foamGain=0 关泡沫省历史成本
      // 二次标定:瞬时 λmin 阈值经历史累积覆盖超靶 ~1.7x,预热
      // 2.5s 后按泡沫历史场 f 分位数反解,使覆盖命中视觉剂量靶
      // foamVisualCoverage(物理 Monahan 靶 stats 双报)。
      const u = uniforms.uFoamThreshold;
      u.warm = (u.warm || 0) + dt;
      if (foamThreshold == null && u.warm > 2.5 && !u.calibrated2) {
        const pool = [];
        for (const c of cascades.slice(0, 2)) pool.push(...c.fields.foam);
        pool.sort((a, b) => a - b);
        const idx = Math.min(pool.length - 1,
          Math.floor((1 - foamVisualCoverage(sea.windSpeed)) * pool.length));
        u.value = 1 - foamGain * pool[idx]; u.calibrated2 = true;
      }
      const drift = [Math.cos(sea.windDirDeg * Math.PI / 180) * sea.windSpeed * 0.03,
        Math.sin(sea.windDirDeg * Math.PI / 180) * sea.windSpeed * 0.03];
      for (const c of cascades) c.updateFoam(dt, drift);
    }
    uniforms.uTime.value = t;
    for (let v = 0; v < vcount; v++) {
      const x = base[v * 2], z = base[v * 2 + 1];
      const env = ampEnvelope(x, z);
      let h = 0, dx = 0, dz = 0, dhx = 0, dhz = 0, foam = 0;
      for (const c of cascades) {
        h += c.sampleField(c.fields.h, x, z);
        dx += c.sampleField(c.fields.dx, x, z);
        dz += c.sampleField(c.fields.dz, x, z);
        dhx += c.sampleField(c.fields.dhx, x, z);
        dhz += c.sampleField(c.fields.dhz, x, z);
        foam = Math.max(foam, c.sampleField(c.fields.foam, x, z));
      }
      // 局部均高差(波唇突出量):±7m 四探针均值,非等高线推断
      let mean = 0;
      for (const [ox, oz] of [[7, 0], [-7, 0], [0, 7], [0, -7]]) {
        let hh = 0;
        for (const c of cascades) hh += c.sampleField(c.fields.h, x + ox, z + oz);
        mean += hh / 4;
      }
      const crestRel = (h - mean) * env;
      pos[v * 3] = x + dx * env; pos[v * 3 + 1] = h * env; pos[v * 3 + 2] = z + dz * env;
      const inv = 1 / Math.hypot(dhx * env, 1, dhz * env);
      nor[v * 3] = -dhx * env * inv; nor[v * 3 + 1] = inv; nor[v * 3 + 2] = -dhz * env * inv;
      aux[v * 4] = foam * env; aux[v * 4 + 1] = crestRel;
      aux[v * 4 + 2] = h * env; aux[v * 4 + 3] = env;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aNormal.needsUpdate = true;
    geo.attributes.aAux.needsUpdate = true;
    const audits = cascades.map(c => c.audit(uniforms.uFoamThreshold.value));
    stats = { verts: vcount, tris: idx.length / 3,
      sigmaH: Math.hypot(...audits.map(a => a.sigmaH)),
      theorySigma: Math.hypot(...audits.map(a => a.theorySigma)),
      foamCoverage: audits.map(a => +a.foamCoverage.toFixed(4)),
      lMinMin: Math.min(...audits.map(a => a.lMinMin)),
      foamThresholdUsed: +uniforms.uFoamThreshold.value.toFixed(3),
      whitecapTarget: +whitecapCoverage(sea.windSpeed).toFixed(4),
      foamVisualTarget: +foamVisualCoverage(sea.windSpeed).toFixed(4),
      outerRadius: radii[rings], updateMs: +(performance.now() - t0).toFixed(1) };
    return stats;
  }
  return { mesh, cascades, plan, uniforms, update,
    get stats() { return stats; },
    dispose() { geo.dispose(); mat.dispose(); } };
}
