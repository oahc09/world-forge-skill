// detail/openpbr @bound OpenPBR Surface 机制纯核(无 THREE 依赖,node 可单测)
// 关联规格: spec/openpbr-mechanisms.md(结构/参数/与 Filament 对照/缺口账)、
//   spec/material-extensions.md §9(Filament 基准不变,本核是互操作与补瓣层)。
// 来源: OpenPBR Surface specification v1.1.2(ASWF,academysoftwarefoundation
//   .github.io/OpenPBR,2026-12-22 只读规范文本,未下载/运行其 MaterialX
//   参考实现)。公式为规范公开的模型定义,本文件原创实现,不复制其代码。
// 约定: 颜色线性 RGB 数组;角度余弦 mu=cos(theta)∈[0,1](反射侧);
//   长度单位由调用方声明(OpenPBR 默认 cm,thin_film_thickness 恒 um)。
// 诚实边界:
//   - 本核只补 Filament 核没有的瓣与参数语义(EON 粗糙漫反射/F82 金属
//     边缘/coat 吸收与变暗/specular_weight IOR 调制/体积系数推导/Abbe
//     色散/薄壁/层权重树/双向参数转换),不替代 evaluateFilamentBRDF
//     的整瓣求值与白炉账;两核拼装时分账口径见规格 §4,防双扣。
//   - fuzz 的 Zeltner LTC 查表未吸收(表数据不在规范文本内):只给
//     albedo-scaling 层权重公式,fuzz 本体瓣归宿主或 sheen 近似(@approx)。
//   - SSS/透射体积只给参数→系数推导(mu_t/mu_s/mu_a/alpha/g),光传输
//     (BSSRDF/体积路径追踪)归宿主;GGX 多重散射补偿仍 PARTIAL。
//   - EON 补偿归一由白炉恒等式自导(见 eonDiffuseBRDF 注释),与规范
//     转录式差一个 pi 因子时以方向反照率积分=1 的实测为准,单测锁定。

const PI = Math.PI;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const saturate = x => clamp(x, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const isRGB = v => Array.isArray(v);
const mapRGB = (v, fn) => isRGB(v) ? [fn(v[0]), fn(v[1]), fn(v[2])] : fn(v);
function finite(name, x) {
  if (!Number.isFinite(x)) throw new RangeError(`openpbr: ${name} 非有限值 ${x}`);
  return x;
}

// ---- 各向异性参数化 @exact(OpenPBR 口径,与 Filament 不同) ----
// alpha_t = r^2·sqrt(2/(1+(1-a)^2)),alpha_b = (1-a)·alpha_t,a∈[0,1]。
// 不变量 alpha_t^2+alpha_b^2 = 2·alpha^2(alpha=r^2):关 aniso 降级时
// 只用 r 的各向同性高光与原高光感知接近。Filament 口径 at=alpha(1+a_f)、
// ab=alpha(1-a_f),a_f∈[-1,1](负值交换切线/副切线)。两口径 a 数值
// 不可直抄:同 alpha_b/alpha_t 比换算 a_o = 2|a_f|/(1+|a_f|)。
export function openPBRAnisotropicAlphas(roughness, anisotropy) {
  const r = saturate(finite('roughness', roughness));
  const a = saturate(finite('anisotropy', anisotropy));
  const alpha = r * r;
  const at = alpha * Math.sqrt(2 / (1 + (1 - a) * (1 - a)));
  return [at, (1 - a) * at];
}
export function filamentAnisotropyToOpenPBR(aFilament) {
  const a = clamp(finite('anisotropy', aFilament), -1, 1);
  return { anisotropy: 2 * Math.abs(a) / (1 + Math.abs(a)), tangentRotated: a < 0 };
}
export function openPBRAnisotropyToFilament(aOpenPBR) {
  const a = saturate(finite('anisotropy', aOpenPBR));
  // 比值 (1-a_o) = (1-a_f)/(1+a_f) => a_f = a_o/(2-a_o)
  return a / (2 - a);
}

// ---- 精确电介质 Fresnel @exact(非 Schlick,OpenPBR ground truth 口径) ----
// eta = 透射侧 IOR / 入射侧 IOR。eta<1 且超临界角 => 全内反射 F=1。
export function dielectricFresnelExact(mu, eta) {
  finite('mu', mu); finite('eta', eta);
  if (eta <= 0) throw new RangeError(`openpbr: eta 须 >0,得 ${eta}`);
  const c = saturate(mu);
  const sinT2 = (1 - c * c) / (eta * eta);
  if (sinT2 >= 1) return 1;
  const cosT = Math.sqrt(1 - sinT2);
  const rs = (c - eta * cosT) / (c + eta * cosT);
  const rp = (eta * c - cosT) / (eta * c + cosT);
  return saturate(0.5 * (rs * rs + rp * rp));
}
// 半球平均 Fresnel E_F(eta) = 2∫0^1 F(mu,eta)·mu dmu(Simpson 数值积分,
// 缓存;规范给 d'Eon 解析近似,本核数值积分更准且可单测恒等式
// E_F(eta) = 1 - eta^2(1 - E_F(1/eta)))。
const efCache = new Map();
export function hemisphericalFresnel(eta) {
  finite('eta', eta);
  if (eta <= 0) throw new RangeError(`openpbr: eta 须 >0,得 ${eta}`);
  const key = eta.toFixed(6);
  if (efCache.has(key)) return efCache.get(key);
  const n = 400; let sum = 0;
  for (let i = 0; i <= n; i++) {
    const mu = i / n;
    const w = (i === 0 || i === n) ? 1 : (i % 2 ? 4 : 2);
    sum += w * dielectricFresnelExact(mu, eta) * mu;
  }
  const v = saturate(2 * sum / (3 * n));
  efCache.set(key, v);
  return v;
}

// ---- specular_weight IOR 调制 @exact ----
// 正入射反射率 Fs 乘 xi 后反解等效 IOR 比 eta':xi=0 => eta'=1(高光
// 消失),xi=1 => eta'=eta,xi>1 增反射但钳 xi<=1/Fs(反射率不超 1)。
export function specularWeightIorRatio(eta, specularWeight) {
  finite('eta', eta); finite('specularWeight', specularWeight);
  if (eta <= 0) throw new RangeError(`openpbr: eta 须 >0,得 ${eta}`);
  const Fs = ((1 - eta) / (1 + eta)) ** 2;
  if (Fs === 0) return 1;
  const xi = clamp(specularWeight, 0, 1 / Fs);
  const eps = Math.sign(eta - 1) * Math.sqrt(xi * Fs);
  return (1 + eps) / (1 - eps);
}

// ---- 金属 F82-tint Fresnel @exact ----
// Schlick + 82°(mu=1/7)边缘修正:specularColor 是边缘反射率相对
// Schlick 曲线的分数(<=1,边缘不能比 Schlick 亮,防非物理亮边),
// specularWeight 整体乘。默认 (1,1) 退化为普通 Schlick。
export function metalF82(mu, f0, specularColor = [1, 1, 1], specularWeight = 1) {
  const c = saturate(finite('mu', mu));
  const w = saturate(finite('specularWeight', specularWeight));
  const muBar = 1 / 7;
  const shape = c * (1 - c) ** 6 / (muBar * (1 - muBar) ** 6);
  const schlick = x => mapRGB(f0, f => saturate(f) + (1 - saturate(f)) * (1 - x) ** 5);
  const F = schlick(c), Fbar = schlick(muBar);
  return F.map((f, i) => saturate(w * (f - shape * (Fbar[i] - saturate(specularColor[i]) * Fbar[i]))));
}

// ---- EON 能量守恒粗糙漫反射 @bound(Fujii Oren-Nayar + 补偿项) ----
// f_ON = rho/pi·(A + B·s/t),sigma=base_diffuse_roughness∈[0,1];
// sigma=0 退化 Lambert。方向反照率 Ehat(sigma,mu) 数值半球积分(缓存),
// 平均反照率 <Ehat>=2∫Ehat·mu dmu。补偿项 f_comp = K(1-Ehat_i)(1-Ehat_o),
// K 由白炉恒等式自导:rho=1 时总方向反照率恒 1 =>
// K = rho^2·<Ehat> / (pi·(1-<Ehat>)·(1-rho·(1-<Ehat>))) 逐通道。
// (规范转录的 rho_ms 式与此差 pi 因子;本核以积分实测锁定,见单测。)
export function fujiiCoefficients(sigma) {
  const s = saturate(finite('sigma', sigma));
  const A = 1 / (1 + (0.5 - 2 / (3 * PI)) * s);
  return { A, B: s * A };
}
const eonCache = new Map();
export function eonDirectionalAlbedo(sigma, muO) {
  const s = saturate(finite('sigma', sigma));
  const mo = saturate(finite('muO', muO));
  const key = `${s.toFixed(4)}|${mo.toFixed(4)}`;
  if (eonCache.has(key)) return eonCache.get(key);
  const { A, B } = fujiiCoefficients(s);
  const sinO = Math.sqrt(1 - mo * mo);
  const nMu = 160, nPhi = 64;
  let sum = 0;
  for (let i = 0; i <= nMu; i++) {
    const mu = i / nMu;
    const wMu = (i === 0 || i === nMu) ? 1 : (i % 2 ? 4 : 2);
    const sinI = Math.sqrt(Math.max(0, 1 - mu * mu));
    let phiSum = 0;
    for (let j = 0; j < nPhi; j++) {
      const cosPhi = Math.cos(2 * PI * (j + 0.5) / nPhi);
      const st = cosPhi * sinI * sinO;
      const sOverT = st <= 0 ? st : st / Math.max(mu, mo, 1e-9);
      phiSum += A + B * sOverT;
    }
    sum += wMu * mu * (phiSum / nPhi);
  }
  // E = ∫ f·mu dω = (1/pi)·2pi·∫mu·<A+B s/t>_phi dmu
  const v = clamp(2 * sum / (3 * nMu), 0, 1.5);
  eonCache.set(key, v);
  return v;
}
export function eonAverageAlbedo(sigma) {
  const s = saturate(finite('sigma', sigma));
  const key = `avg|${s.toFixed(4)}`;
  if (eonCache.has(key)) return eonCache.get(key);
  const n = 80; let sum = 0;
  for (let i = 0; i <= n; i++) {
    const mu = i / n;
    const w = (i === 0 || i === n) ? 1 : (i % 2 ? 4 : 2);
    sum += w * eonDirectionalAlbedo(s, mu) * mu;
  }
  const v = clamp(2 * sum / (3 * n), 0, 1.5);
  eonCache.set(key, v);
  return v;
}
// geom: NoL/NoV/cosPhiDiff(入射/出射方位角差余弦)。返回 RGB BRDF 值。
export function eonDiffuseBRDF({ albedo = [0.8, 0.8, 0.8], sigma = 0 } = {}, geom = {}) {
  const NoL = geom.NoL ?? 1, NoV = geom.NoV ?? 1;
  if (NoL <= 0 || NoV <= 0) return [0, 0, 0];
  const s = saturate(finite('sigma', sigma));
  const { A, B } = fujiiCoefficients(s);
  const sinI = Math.sqrt(Math.max(0, 1 - NoL * NoL));
  const sinO = Math.sqrt(Math.max(0, 1 - NoV * NoV));
  const st = clamp(geom.cosPhiDiff ?? 1, -1, 1) * sinI * sinO;
  const sOverT = st <= 0 ? st : st / Math.max(NoL, NoV, 1e-9);
  const shape = (A + B * sOverT) / PI;
  const Ei = eonDirectionalAlbedo(s, NoL);
  const Eo = eonDirectionalAlbedo(s, NoV);
  const Eavg = eonAverageAlbedo(s);
  return albedo.map(c0 => {
    const rho = saturate(c0);
    if (s === 0 || Eavg >= 1) return rho * shape;
    const K = rho * rho * Eavg / (PI * (1 - Eavg) * (1 - rho * (1 - Eavg)));
    return rho * shape + K * (1 - Ei) * (1 - Eo);
  });
}

// ---- SSS 参数→体积系数 @exact(van de Hulst 反演) ----
// subsurface_color C(观测反射色)与各向异性 g 反解单次散射反照率
// alpha;C=0=>alpha0,C=1=>alpha1。半径 r=radius·radiusScale 逐通道
// (默认单位 cm),mu_t=1/r。
export function subsurfaceAlphaFromColor(color, g = 0) {
  const gg = clamp(finite('g', g), -0.999, 0.999);
  return mapRGB(color, c0 => {
    const C = saturate(c0);
    const s = 4.09712 + 4.20863 * C - Math.sqrt(9.59217 + 41.6808 * C + 17.7126 * C * C);
    return saturate((1 - s * s) / (1 - gg * s * s));
  });
}
export function subsurfaceColorFromAlpha(alpha, g = 0) {
  const gg = clamp(finite('g', g), -0.999, 0.999);
  return mapRGB(alpha, a0 => {
    const a = saturate(a0);
    const s = Math.sqrt((1 - a) / Math.max(1e-12, 1 - a * gg));
    return saturate((1 - s) * (1 - 0.139 * s) / (1 + 1.17 * s));
  });
}
export function subsurfaceExtinction(radius, radiusScale = [1, 0.5, 0.25]) {
  finite('radius', radius);
  // r→0 为无限密介质(趋 glossy-diffuse):mu_t 正则化封顶,不出 Infinity
  return radiusScale.map(sc => 1 / Math.max(1e-4, Math.max(0, radius) * Math.max(0, sc)));
}
// Henyey-Greenstein 相位函数(球面归一 ∫p dω=1),g=平均偏转余弦
export function henyeyGreenstein(cosTheta, g) {
  const gg = clamp(finite('g', g), -0.999, 0.999);
  const c = clamp(finite('cosTheta', cosTheta), -1, 1);
  return (1 - gg * gg) / (4 * PI * (1 + gg * gg - 2 * gg * c) ** 1.5);
}

// ---- 透射体积系数 @exact(transmission_color/depth/scatter) ----
// depth=lambda>0:mu_t=-ln(T)/lambda,mu_s=S/lambda,mu_a=mu_t-mu_s,
// mu_a 有负分量时整体灰移使最小分量为 0(规范口径),mu_t 随之更新。
// depth=0:非物理常数染色模式,散射忽略,明示 mode='tint'。
export function transmissionVolume({ color = [1, 1, 1], depth = 0, scatter = [0, 0, 0] } = {}) {
  finite('depth', depth);
  if (depth <= 0) return { mode: 'tint', tint: color.map(saturate), muT: [0, 0, 0], muS: [0, 0, 0], muA: [0, 0, 0] };
  const muS = scatter.map(s => Math.max(0, s) / depth);
  let muA = color.map((t, i) => -Math.log(clamp(t, 1e-6, 1)) / depth - muS[i]);
  const minA = Math.min(...muA);
  if (minA < 0) muA = muA.map(a => a - minA);
  return { mode: 'volume', muS, muA, muT: muA.map((a, i) => a + muS[i]) };
}

// ---- Abbe 色散 @exact ----
// Vd=abbeNumber/scale(scale=0 无色散);Cauchy n(lambda)=A+B/lambda^2
// (lambda 单位 um),由 n_d(lambda_d=0.5876um)与 Vd 反解 A/B。
const LAMBDA_F = 0.4861, LAMBDA_D = 0.5876, LAMBDA_C = 0.6563;
export function cauchyFromAbbe(nd, { abbeNumber = 20, scale = 0 } = {}) {
  finite('nd', nd); finite('abbeNumber', abbeNumber); finite('scale', scale);
  if (scale <= 0 || abbeNumber <= 0) return { A: nd, B: 0, Vd: Infinity };
  const Vd = abbeNumber / saturate(scale);
  const B = (nd - 1) / (Vd * (1 / LAMBDA_F ** 2 - 1 / LAMBDA_C ** 2));
  return { A: nd - B / LAMBDA_D ** 2, B, Vd };
}
export const iorAtWavelength = (cauchy, lambdaUm) =>
  cauchy.A + cauchy.B / (finite('lambdaUm', lambdaUm) ** 2);

// ---- Coat 吸收/变暗/粗糙化/TIR 修正 @bound ----
// coat_color = 正入射双程透射率 T^2;斜入射路径变长:
// 因子 T^(1/mu_ti + 1/mu_to),mu_t 为折射进 coat 后的角度余弦。
export function coatAbsorption(coatColor, muI, muO, coatIorRatio) {
  finite('coatIorRatio', coatIorRatio);
  const muT = mu => Math.sqrt(Math.max(0, 1 - (1 - saturate(mu) ** 2) / (coatIorRatio ** 2)));
  const exponent = 1 / Math.max(1e-6, muT(muI)) + 1 / Math.max(1e-6, muT(muO));
  return coatColor.map(c => Math.sqrt(saturate(c)) ** exponent);
}
// coat 变暗:内反射使 base 多次被吸收,Delta=(1-K)/(1-Eb·K)。
// K 在光滑基底 Ks=F(mu_o,eta_c) 与粗糙基底 Kr=1-(1-E_F(eta_c))/eta_c^2
// 间按有效基底粗糙度 r_b 插值。Eb=1 时 Delta=1(白炉不丢能)。
export function coatDarkeningFactor({ baseAlbedo, coatIorRatio, muO = 1, baseRoughness = 1 }) {
  finite('coatIorRatio', coatIorRatio);
  const eta = coatIorRatio;
  const Kr = 1 - (1 - hemisphericalFresnel(eta)) / (eta * eta);
  const Ks = dielectricFresnelExact(muO, eta);
  const K = clamp(lerp(Ks, Kr, saturate(baseRoughness)), 0, 1);
  return mapRGB(baseAlbedo, Eb => (1 - K) / (1 - saturate(Eb) * K));
}
// 有效基底粗糙度估计:电介质侧 r_d=lerp(1,r,clamp(xi_s·Fs)),金属 r_m=r
export function effectiveBaseRoughness({ roughness, metalness = 0, specularWeight = 1, specularIorRatio = 1.5 }) {
  const r = saturate(finite('roughness', roughness));
  const Fs = ((1 - specularIorRatio) / (1 + specularIorRatio)) ** 2;
  const rd = lerp(1, r, saturate(specularWeight * Fs));
  return lerp(rd, r, saturate(metalness));
}
// 调制变暗因子:乘到 base BSDF 上(在 albedo-scaling 之外)。
// coatDarkening=1 物理变暗全开;=0 增益抵消变暗(观测色对齐输入色)。
export const modulatedDarkeningFactor = (delta, coatWeight, coatDarkening = 1) =>
  mapRGB(delta, d => lerp(1, d, saturate(coatWeight) * saturate(coatDarkening)));
// 粗 coat 使 base 高光变粗(双程卷积):r'_B=lerp(rB,(min(1,rB^4+2rC^4))^{1/4},C)
export function coatRoughenedRoughness(baseRoughness, coatRoughness, coatWeight) {
  const rB = saturate(finite('baseRoughness', baseRoughness));
  const rC = saturate(finite('coatRoughness', coatRoughness));
  return lerp(rB, Math.min(1, rB ** 4 + 2 * rC ** 4) ** 0.25, saturate(coatWeight));
}
// coat 下 base 电介质的等效 IOR 比:eta_s=lerp(nb/na, nb/nc 或 TIR 修正
// nc/nb, C)。nc>nb 时直用 nb/nc 会在粗糙界面造伪 TIR 亮环,规范建议
// 反转比值消环(默认开,tirFix:false 回原始比值作负对照)。
export function specularIorRatioUnderCoat({ baseIor, ambientIor = 1, coatIor, coatWeight, tirFix = true }) {
  const C = saturate(finite('coatWeight', coatWeight));
  const underCoat = (tirFix && coatIor > baseIor) ? coatIor / baseIor : baseIor / coatIor;
  return lerp(baseIor / ambientIor, underCoat, C);
}

// ---- 薄壁模式 @exact ----
// 薄壁 SSS:反射/透射漫反射份额按 g 分配,总和=S<=1 能量守恒。
export function thinWallSubsurfaceSplit(color, g = 0) {
  const gg = clamp(finite('g', g), -1, 1);
  return {
    reflect: mapRGB(color, c => 0.5 * saturate(c) * (1 - gg)),
    transmit: mapRGB(color, c => 0.5 * saturate(c) * (1 + gg)),
  };
}
// 薄壁玻璃薄片(光滑,双面同 F,单程吸收透射率 T):内反射几何级数闭式。
// T=1 时 R+Tt=1;F=0 时 R=0,Tt=T。
export function thinSheetReflectanceTransmittance(F, T) {
  const one = t0 => {
    const f = saturate(F), t = saturate(t0);
    const denom = 1 - (f * t) ** 2;
    return {
      R: saturate(f + (1 - f) ** 2 * t * t * f / denom),
      T: saturate((1 - f) ** 2 * t / denom),
    };
  };
  return Array.isArray(T) ? T.map(one) : one(T);
}

// ---- 层权重树与分层系数 @exact(albedo-scaling 口径) ----
// mix 树权重:metal/dielectric/translucent/subsurface/glossy-diffuse
// 五叶权重和恒 1(统计混合,不是能量账本身)。
export function openPBRLeafWeights({ metalness = 0, transmissionWeight = 0, subsurfaceWeight = 0 } = {}) {
  const M = saturate(metalness), T = saturate(transmissionWeight), S = saturate(subsurfaceWeight);
  return {
    metal: M,
    translucent: (1 - M) * T,
    subsurface: (1 - M) * (1 - T) * S,
    glossyDiffuse: (1 - M) * (1 - T) * (1 - S),
  };
}
// fuzz 层系数:f = F·f_fuzz + (1-F·E_fuzz_white)·f_base。
// 与 sheen 的关键区别:fuzz 透射是灰的(不染色 base),sheen 分账
// 逐通道染色衰减;fuzz 还能压暗(fuzz_color 暗时),sheen 只能加亮。
export const fuzzLayerCoefficients = (fuzzWeight, fuzzWhiteAlbedo) => ({
  fuzz: saturate(fuzzWeight),
  base: 1 - saturate(fuzzWeight) * saturate(fuzzWhiteAlbedo),
});
// coat 层系数:f = C·f_coat + lerp(1,T^2(1-E_coat),C)·f_base(逐通道)
export function coatLayerCoefficients(coatWeight, coatColor, coatAlbedo) {
  const C = saturate(coatWeight);
  return {
    coat: C,
    base: coatColor.map(c => lerp(1, saturate(c) * (1 - saturate(coatAlbedo)), C)),
  };
}
// 发射在 coat 之下:单程吸收 lerp(1,T_coat,C),T_coat=sqrt(coat_color)
export function emissionUnderCoat(emission, coatColor, coatWeight) {
  const C = saturate(coatWeight);
  return emission.map((e, i) => e * lerp(1, Math.sqrt(saturate(coatColor[i])), C));
}
// 透明阴影透射率近似:T=1-alpha·(1-(1-M)·T_dielectric)
export function shadowTransmittance(opacity, metalness, dielectricTransmittance) {
  const a = saturate(opacity), M = saturate(metalness);
  return mapRGB(dielectricTransmittance, t => saturate(1 - a * (1 - (1 - M) * saturate(t))));
}
// 法线/切线 Gram-Schmidt 正交化(退化切线时任选正交向量,明示 substituted)
export function orthonormalFrame(normal, tangent) {
  const norm = v => { const l = Math.hypot(...v); return l > 1e-12 ? v.map(c => c / l) : null; };
  const n = norm(normal);
  if (!n) throw new RangeError('openpbr: normal 退化为零向量');
  const d = tangent[0] * n[0] + tangent[1] * n[1] + tangent[2] * n[2];
  let t = norm(tangent.map((c, i) => c - d * n[i]));
  let substituted = false;
  if (!t) {
    substituted = true;
    const axis = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const da = axis[0] * n[0] + axis[1] * n[1] + axis[2] * n[2];
    t = norm(axis.map((c, i) => c - da * n[i]));
  }
  const b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
  return { normal: n, tangent: t, bitangent: b, substituted };
}

// ---- Filament 目录参数 <-> OpenPBR 参数转换 @approx(互操作层) ----
// 转换必带 lossy 清单:丢了什么逐项明说,不静默。颜色须已是线性 RGB
// (OpenPBR 默认 ACEScg,本包目录 sRGB 基色须先转线性+色域声明)。
export function filamentToOpenPBR(p = {}) {
  const lossy = [];
  const sheen = p.sheenColor ?? [0, 0, 0];
  const fuzzWeight = Math.max(...sheen);
  if (fuzzWeight > 0) lossy.push('sheen(Charlie,染色衰减/只加亮)->fuzz(LTC,灰透射/可压暗):瓣形与分账不同,近似');
  if ((p.wrap ?? 0) > 0) lossy.push('wrap SSS->subsurface:半径无标定映射,radius 须另给(cm)');
  if (p.transmission > 0) lossy.push('transmission_depth 单位:three attenuationDistance 世界单位 vs OpenPBR 默认 cm,须声明');
  lossy.push('base_diffuse_roughness=0:Lambert 无粗糙漫反射信息,EON 档须另标定');
  lossy.push('coat_ior=1.5 保 Filament clearcoat F0=0.04(OpenPBR 默认 1.6 会改高光)');
  const aniso = filamentAnisotropyToOpenPBR(p.anisotropy ?? 0);
  if (aniso.tangentRotated) lossy.push('anisotropy 负值:切线/副切线交换,geometry_tangent 须转 90°');
  if (p.coatColor) lossy.push('coatColor->coat_color:本转换写死白,染色丢失');
  if (p.specularFactor!==undefined && p.specularFactor!==1) lossy.push('specularFactor->specular_weight:写死1丢失');
  if (p.diffuseRoughness) lossy.push('diffuseRoughness->base_diffuse_roughness:写死0丢失');
  if (p.secondRoughness||p.diffuseTransmission||p.edgeColor) lossy.push('secondRoughness/diffuseTransmission/edgeColor:OpenPBR 无直接对应,丢弃');
  lossy.push('metadata:specVersion=1.1.2/色域/长度单位须随资产钉住');
  const f0 = 0.16 * saturate(p.reflectance ?? 0.5) ** 2;
  const iorFromReflectance = (1 + Math.sqrt(f0)) / (1 - Math.sqrt(f0));
  return {
    params: {
      base_weight: 1,
      base_color: (p.baseColor ?? [0.8, 0.8, 0.8]).map(saturate),
      base_metalness: saturate(p.metallic ?? 0),
      base_diffuse_roughness: saturate(p.diffuseRoughness ?? 0),
      specular_weight: p.specularFactor ?? 1,
      specular_color: p.specularColor ? p.specularColor.map(c => saturate(c / 0.04)) : [1, 1, 1],
      specular_roughness: saturate(p.perceptualRoughness ?? p.roughness ?? 0.3),
      specular_roughness_anisotropy: aniso.anisotropy,
      specular_ior: p.ior ?? iorFromReflectance,
      subsurface_weight: (p.wrap ?? 0) > 0 ? 1 : 0,
      subsurface_color: (p.subsurfaceColor ?? p.baseColor ?? [0.8, 0.8, 0.8]).map(saturate),
      subsurface_radius: p.subsurfaceRadiusCm ?? 1,
      subsurface_radius_scale: [1, 0.5, 0.25],
      subsurface_scatter_anisotropy: 0,
      transmission_weight: saturate(p.transmission ?? 0),
      transmission_color: (p.attenuationColor ?? [1, 1, 1]).map(saturate),
      transmission_depth: p.attenuationDistance ?? 0,
      transmission_scatter: [0, 0, 0],
      transmission_scatter_anisotropy: 0,
      transmission_dispersion_scale: 0,
      transmission_dispersion_abbe_number: 20,
      thin_film_weight: saturate(p.iridescence ?? 0),
      thin_film_thickness: (p.iridescenceThicknessNm ?? 500) / 1000,
      thin_film_ior: p.iridescenceIor ?? 1.4,
      coat_weight: saturate(p.clearCoat ?? 0),
      coat_color: (p.coatColor ?? [1,1,1]).map(saturate),
      coat_roughness: saturate(p.clearCoatRoughness ?? 0),
      coat_roughness_anisotropy: 0,
      coat_ior: 1.5,
      coat_darkening: p.coatDarkening ?? 1,
      fuzz_weight: saturate(fuzzWeight),
      fuzz_color: fuzzWeight > 0 ? sheen.map(c => saturate(c / fuzzWeight)) : [1, 1, 1],
      fuzz_roughness: saturate(p.sheenRoughness ?? 0.5),
      emission_luminance: p.emissionLuminance ?? 0,
      emission_color: p.emissionColor ?? [1, 1, 1],
      geometry_opacity: saturate(p.opacity ?? 1),
      geometry_thin_walled: !!p.thinWalled,
    },
    lossy,
  };
}
export function openPBRToFilament(q = {}) {
  const lossy = [];
  if ((q.coat_color ?? [1, 1, 1]).some(c => c < 1)) lossy.push('coat_color 吸收染色:Filament clearcoat 无此项,丢弃');
  if ((q.coat_darkening ?? 1) !== 1) lossy.push('coat_darkening:Filament 无对应,丢弃');
  if ((q.base_diffuse_roughness ?? 0) > 0) lossy.push('EON 粗糙漫反射->Lambert:掠射压平丢失');
  if ((q.specular_color ?? [1, 1, 1]).some(c => c < 1) && (q.base_metalness ?? 0) > 0)
    lossy.push('金属 F82 边缘色:Filament Schlick 无边缘修正,丢弃');
  if ((q.transmission_scatter ?? [0, 0, 0]).some(c => c > 0)) lossy.push('transmission_scatter 体积散射:three transmission 无此项,丢弃');
  if ((q.transmission_dispersion_scale ?? 0) > 0) lossy.push('Abbe 色散->three dispersion:量纲不同,须按材质另标定');
  if (q.geometry_thin_walled) lossy.push('thin_walled 薄壁模式:Filament/three 无一等公民,靠 side/opacity 近似');
  if ((q.fuzz_weight ?? 0) > 0) lossy.push('fuzz(LTC/可压暗)->sheen(Charlie/只加亮):近似');
  for (const [k,v] of Object.entries(q)) {
    if (['base_weight','specular_weight','coat_ior','coat_roughness_anisotropy','subsurface_radius','subsurface_radius_scale','subsurface_scatter_anisotropy','transmission_scatter_anisotropy','emission_luminance','emission_color','geometry_opacity','geometry_normal','geometry_tangent','geometry_coat_normal','geometry_coat_tangent'].includes(k) && v!==undefined && v!==null && v!==0 && v!==1)
      lossy.push(`${k}:Filament 无一等对应,丢弃须保留意图`);
  }
  if ((q.base_color??[]).some(c=>c>1)) lossy.push('base_color>1 钳制:能量/色域须声明');
  lossy.push('metadata:specVersion/色域/长度单位未随资产传递,转换结果须钉版本');
  const fuzzW = saturate(q.fuzz_weight ?? 0);
  return {
    params: {
      baseColor: (q.base_color ?? [0.8, 0.8, 0.8]).map(saturate),
      metallic: saturate(q.base_metalness ?? 0),
      perceptualRoughness: saturate(q.specular_roughness ?? 0.3),
      anisotropy: openPBRAnisotropyToFilament(q.specular_roughness_anisotropy ?? 0),
      ior: q.specular_ior ?? 1.5,
      clearCoat: saturate(q.coat_weight ?? 0),
      clearCoatRoughness: saturate(q.coat_roughness ?? 0),
      sheenColor: (q.fuzz_color ?? [1, 1, 1]).map(c => saturate(c) * fuzzW),
      sheenRoughness: saturate(q.fuzz_roughness ?? 0.5),
      iridescence: saturate(q.thin_film_weight ?? 0),
      iridescenceThicknessNm: (q.thin_film_thickness ?? 0.5) * 1000,
      iridescenceIor: q.thin_film_ior ?? 1.4,
      transmission: saturate(q.transmission_weight ?? 0),
      attenuationColor: (q.transmission_color ?? [1, 1, 1]).map(saturate),
      attenuationDistance: q.transmission_depth ?? 0,
      subsurfaceColor: (q.subsurface_color ?? q.base_color ?? [0.8, 0.8, 0.8]).map(saturate),
      wrap: (q.subsurface_weight ?? 0) > 0 ? 0.5 : 0,
      opacity: saturate(q.geometry_opacity ?? 1),
    },
    lossy,
  };
}
