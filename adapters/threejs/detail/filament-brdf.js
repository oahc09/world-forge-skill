// detail/filament-brdf @exact/@bound Filament BRDF 纯核(无 THREE 依赖,node 可单测)
// 关联规格: spec/material-extensions.md(扩展瓣能量账/白炉判据)、
//   spec/light-and-material.md、spec/graphics-foundations.md(base PBR)。
// 公式口径: Filament 官方文档公开模型(GGX D / Smith GGX height-correlated V /
//   Schlick F / Lambert / clearcoat GGX+Kelemen / anisotropic GGX / Charlie+Neubelt
//   sheen / wrap diffuse),原创实现,不复制其源码。与 systems/filament-system.js
//   的 reflectance/f0/roughness clamp 数值口径一致,两处改动须同步核对。
// 约定: 颜色均为线性 RGB 数组 [r,g,b];evaluate 返回 BRDF 值 f(不含 NoL 与光色),
//   渲染方程 Lo = ∫ f · Li · NoL dω 由调用方乘。alpha = perceptualRoughness^2,
//   本核所有 D/V 的 roughness 入参均为 alpha(与 Filament brdf 函数同口径)。
// 诚实边界:
//   - 单次散射 GGX:高粗糙时能量丢失(furnace 积分 < f0),多重散射补偿
//     (Kulla-Conty / Filament multiscatter)不在本核,不得宣称白炉满能量。
//   - diffuse 能量补偿(2026-12-22 白炉实测修正):Filament 直射 base 口径
//     diffuse 不扣 Fresnel,44 类逐类 furnace 抓到亮色光滑电介质掠射
//     超能 1.23-1.46(glass/ceramic/eye/gem 等)。本核按 Filament IBL
//     能量补偿口径延伸到直射:diffuse 乘 (1-transmission)·(1-F(NoV))。
//     声明:这是补偿近似,非 Filament 直射原式;energyCompensation:false
//     可关回原式。已知代价:该因子只依赖 NoV,BRDF 互易性被打破
//     (f(L,V)/f(V,L) 掠射可达 2.4-3.7,2026-12-22 探针实测)——换取
//     白炉满能量(光滑白电介质 furnace≈1.0);对称双程 (1-F(NoV))
//     (1-F(NoL)) 会双扣内部反射回收、furnace 掉到≈0.93,故保留。
//   - 分层衰减(sheen/clearcoat,2026-12-22 深挖修正):上层瓣对 base
//     的双程衰减用该瓣方向反照率 E(NoV)/E(NoL) 的实测 LUT
//     (sheenDirectionalAlbedo/clearcoatDirectionalAlbedo,@bound),
//     att=(1-c·E(NoV))(1-c·E(NoL)),对称保互易。旧口径 sheen 常数
//     扣 0.5·max(sheenColor) 只扣 diffuse:窄 sheen(roughness 0.089)
//     白底掠射 furnace 1.12 超能、正入射又多扣;旧 clearcoat 用
//     Schlick F(NoV) 不看 cc 粗糙,粗清漆(roughness 1)掠射把 base
//     误杀(furnace 0.21,修正后回升)。LUT 由本核 furnaceIntegral
//     32768 样本测得(DFG 式),改瓣公式须重测 LUT。
//   - iridescence 以薄膜 F 替换 Schlick F(@bound):RGB 三波长近似,金属复折射率
//     未建模,以基底色保真重映射近似(厚度 0 恒等回 f0、掠射趋 1,
//     见 evaluate);hairDualLobe 为非 Filament 扩展(@approx,不保证能量归一)。
//   - 剂量钳制(2026-12-22 第三轮探针):sheenRoughness<0.089 时
//     Charlie+Neubelt 本身超能(黑底白 sheen r=0.02/NoV0.02 furnace
//     1.42,r=0.089 时 0.992)且与 LUT 首行脱钩,evaluate 钳
//     [0.089,1](D_Charlie 纯公式不钳);wrap>1 归一积分破 π
//     (w=2 时 0.889π)钳 [0,1];baseColor/subsurfaceColor/sheenColor
//     逐通道钳 [0,1](sheenColor=2 白底 furnace 1.35、base=1.5 时
//     1.48,与 F_Schlick f0 钳制同纪律);reflectance 钳 [0,1]
//     (负值旧版平方成正 f0 静默生效)。
//   - transmission 只是 diffuse 份额拆分(1-transmission),不是 BTDF:
//     反射侧 furnace 已验,反射+透射联合能量未验,透射瓣归宿主。
//   - wrap diffuse 不是真 BRDF:它替换渲染方程的 NoL 因子。NoL>0 时
//     diffuse 返回 albedo/π · g(NoL)/NoL,使 f·NoL = albedo/π · g(NoL);
//     NoL<=0 时 diffuse 分量为 0,背面透入份额只在附加字段
//     diffuseTimesNoL(= albedo/π · g(NoL),已含 clearcoat 衰减)里,
//     调用方组装 Lo 时用它替代 diffuse·NoL,不得两者都加。

const PI = Math.PI;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const saturate = x => clamp(x, 0, 1);
const isRGB = v => Array.isArray(v);
const mapRGB = (v, fn) => isRGB(v) ? [fn(v[0]), fn(v[1]), fn(v[2])] : fn(v);

// ---- 参数化 @exact ----
// Filament perceptualRoughness 下限 0.089(fp16 精度 + 最小高光 + 抗走样)
export const PERCEPTUAL_ROUGHNESS_MIN = 0.089;
export const clampPerceptualRoughness = r => clamp(r, PERCEPTUAL_ROUGHNESS_MIN, 1);
export const alphaFromPerceptual = r => { const p = clampPerceptualRoughness(r); return p * p; };
// 电介质 reflectance r∈[0,1] -> f0 = 0.16·r^2(r=0.5 => f0=0.04,常用塑料/玻璃)
export const f0FromReflectance = r => { const c = saturate(r); return 0.16 * c * c; };
export const reflectanceFromF0 = f0 => Math.sqrt(Math.max(0, f0)) / 0.4;
// 正入射 Fresnel f0 = ((ior-1)/(ior+1))^2 及其逆(ior>=1)
export const f0FromIor = ior => { const t = (ior - 1) / (ior + 1); return t * t; };
export const iorFromF0 = f0 => { const s = Math.sqrt(clamp(f0, 0, 1)); return (1 + s) / Math.max(1e-6, 1 - s); };
// 各向异性 alpha 对(Filament 口径):at = alpha(1+a),ab = alpha(1-a),下限 0.001;
// a∈[-1,1],负值交换切线/副切线方向。aniso 只改 D/V 形状,不新增能量。
export function anisotropicAlphas(alpha, anisotropy) {
  const a = clamp(anisotropy, -1, 1);
  return [Math.max(alpha * (1 + a), 0.007921), Math.max(alpha * (1 - a), 0.007921)]; // Filament 移动 MIN_ROUGHNESS
}

// ---- Fresnel @exact(Schlick,f90 由 f0 推) ----
// f90 = saturate(50·mean(f0)) 量级(Filament:dot(f0, vec3(50·0.33)));
// f0>=0.02 时 f90=1(掠射全反射),极低 f0 时掠射也不满 1,防电介质边缘过亮。
export function F_Schlick(u, f0) {
  // f0 逐通道钳 [0,1]:specularColor/金属 baseColor 超 1 是非法输入,
  // 不钳则 F>1 直接造能(探针:F_Schlick(.5,[2,1,.5])[0]=1.97)
  const clamped = mapRGB(f0, c => saturate(c));
  const mean = isRGB(clamped) ? (clamped[0] + clamped[1] + clamped[2]) / 3 : clamped;
  const f90 = saturate(50 * mean);
  const m = Math.pow(1 - saturate(u), 5);
  return mapRGB(clamped, c => c + (f90 - c) * m);
}

// ---- GGX 分布与 Smith 可见性 @exact ----
// D_GGX(NoH, alpha):∫ D·NoH dωh = 1(半球归一,单测数值积分验证)
export function D_GGX(NoH, alpha) {
  const a = Math.max(alpha, 1e-4), n = saturate(NoH);
  const k = a / (1 - n * n + (a * n) * (a * n));
  return k * k / PI;
}
// V = G/(4·NoV·NoL),Smith height-correlated(非 separable 近似)
export function V_SmithGGXCorrelated(NoV, NoL, alpha) {
  const a2 = alpha * alpha;
  const lambdaV = NoL * Math.sqrt(Math.max(0, (NoV - a2 * NoV) * NoV + a2));
  const lambdaL = NoV * Math.sqrt(Math.max(0, (NoL - a2 * NoL) * NoL + a2));
  return 0.5 / Math.max(1e-6, lambdaV + lambdaL);
}
// clearcoat 用 Kelemen 可见性 V = 1/(4·LoH^2)
export const V_Kelemen = LoH => 0.25 / Math.max(1e-6, LoH * LoH);

// ---- 各向异性 GGX @exact(at=ab 时退化为 D_GGX,单测验证) ----
export function D_GGXAnisotropic(at, ab, NoH, ToH, BoH) {
  const a2 = at * ab;
  const dx = ab * ToH, dy = at * BoH, dz = a2 * NoH;
  const d2 = dx * dx + dy * dy + dz * dz;
  const b2 = a2 / Math.max(1e-12, d2);
  return a2 * b2 * b2 / PI;
}
export function V_SmithGGXAnisotropic(at, ab, ToV, BoV, ToL, BoL, NoV, NoL) {
  const lambdaV = NoL * Math.hypot(at * ToV, ab * BoV, NoV);
  const lambdaL = NoV * Math.hypot(at * ToL, ab * BoL, NoL);
  return 0.5 / Math.max(1e-6, lambdaV + lambdaL);
}

// ---- Sheen/cloth:Charlie D + Neubelt V @exact ----
// D_Charlie(alpha, NoH):alpha=sheenRoughness^2(Filament 源码口径,2026-12-26 纠正);
// 签名:NoH=1 时 D=0、掠射 NoH→0 最大(逆反射绒毛),半球归一 ∫D·NoH dω=1。
export function D_Charlie(roughness, NoH) {
  const r = Math.max(roughness, 1e-3), n = saturate(NoH);
  const invAlpha = 1 / r;
  const sin2h = Math.max(0, 1 - n * n);
  return (2 + invAlpha) * Math.pow(sin2h, invAlpha * 0.5) / (2 * PI);
}
export const V_Neubelt = (NoV, NoL) =>
  1 / Math.max(1e-6, 4 * (NoV + NoL - NoV * NoL)); // Filament 无 saturate

// ---- 分层瓣方向反照率 LUT @bound(DFG 式,本核 furnace 实测) ----
// E(NoV)=均匀入射下该瓣单独的方向反照率(sheenColor=1 / clearCoat=1)。
// 用途:上层对 base 的双程衰减 att=(1-c·E(NoV))(1-c·E(NoL))——无损
// 层的方向-半球透射率 T=1-E。表值 2026-12-22 由 furnaceIntegral
// 32768 样本测得(黑基底、reflectance=0 隔离单瓣),双线性插值、
// 边缘钳制;NoV<0.02 用 0.02 列(窄 sheen 已 0.99,误差 <1%)。
// 改 Charlie/Neubelt/Kelemen 公式必须重测本表(单测有端点锚)。
const LUT_NOV = [0.02, 0.05, 0.1, 0.2, 0.3, 0.5, 0.7, 1];
const SHEEN_E_ROUGH = [0.089, 0.15, 0.2, 0.35, 0.5, 0.75, 1];
const SHEEN_E = [ // 行=sheenRoughness,列=NoV;alpha=r^2 重测(>1=Charlie+Neubelt 掠射超能,衰减账须钳)
  [2.9006, 1.7896, 0.8539, 0.1880, 0.0343, 0.0004, 0.0000, 0.0000],
  [2.0307, 1.4940, 0.9514, 0.4005, 0.1621, 0.0195, 0.0011, 0.0000],
  [1.6381, 1.2889, 0.9116, 0.4779, 0.2483, 0.0569, 0.0083, 0.0000],
  [1.0732, 0.9235, 0.7486, 0.5155, 0.3600, 0.1685, 0.0672, 0.0049],
  [0.8375, 0.7471, 0.6393, 0.4891, 0.3811, 0.2296, 0.1278, 0.0312],
  [0.6642, 0.6084, 0.5417, 0.4474, 0.3773, 0.2716, 0.1905, 0.0935],
  [0.5882, 0.5451, 0.4940, 0.4221, 0.3687, 0.2873, 0.2230, 0.1414],
];
const CC_E_ROUGH = [0, 0.1, 0.25, 0.5, 0.75, 1];
const CC_E = [ // 行=clearCoatRoughness,列=NoV 升序
  [0.7921, 0.7425, 0.5936, 0.3517, 0.2006, 0.0700, 0.0423, 0.0400],
  [0.7669, 0.7275, 0.5878, 0.3503, 0.2002, 0.0700, 0.0423, 0.0400],
  [0.5954, 0.5126, 0.4307, 0.2889, 0.1788, 0.0686, 0.0418, 0.0391],
  [0.3922, 0.3173, 0.2426, 0.1569, 0.1060, 0.0533, 0.0360, 0.0329],
  [0.2571, 0.2047, 0.1516, 0.0940, 0.0636, 0.0354, 0.0255, 0.0220],
  [0.1855, 0.1444, 0.1042, 0.0628, 0.0422, 0.0238, 0.0166, 0.0123],
];
function lutE(rows, roughs, roughness, NoV) {
  const r = clamp(roughness, roughs[0], roughs[roughs.length - 1]);
  const u = clamp(NoV, LUT_NOV[0], 1);
  let i = 0; while (i < roughs.length - 2 && r > roughs[i + 1]) i++;
  let j = 0; while (j < LUT_NOV.length - 2 && u > LUT_NOV[j + 1]) j++;
  const tr = (r - roughs[i]) / (roughs[i + 1] - roughs[i]);
  const tu = (u - LUT_NOV[j]) / (LUT_NOV[j + 1] - LUT_NOV[j]);
  const a = rows[i][j] + (rows[i][j + 1] - rows[i][j]) * tu;
  const b = rows[i + 1][j] + (rows[i + 1][j + 1] - rows[i + 1][j]) * tu;
  return a + (b - a) * tr; // 原始E可>1(sheen掠射),衰减调用方钳
}
export const sheenDirectionalAlbedo = (sheenRoughness, NoV) =>
  lutE(SHEEN_E, SHEEN_E_ROUGH, sheenRoughness, NoV);
export const clearcoatDirectionalAlbedo = (clearCoatRoughness, NoV) =>
  lutE(CC_E, CC_E_ROUGH, clearCoatRoughness, NoV);

// ---- Diffuse @exact ----
// Lambert:f_d = albedo/π(渲染方程乘 NoL 后半球积分 = albedo)
export const diffuseLambert = albedo => mapRGB(albedo, c => c / PI);
// Wrap diffuse 归一因子 g(NoL) = clamp((NoL+wrap)/(1+wrap)^2, 0, ∞):
// ∫_{NoL>-wrap} g dω = π,与 Lambert 的 ∫NoL dω 同账——光从侧面/背面
// 透入的份额由正面扣回,wrap=0 退化为 NoL。wrap∈[0,1] 典型。
export function wrapDiffuse(NoL, wrap) {
  const w = clamp(wrap, 0, 1); // w>1 帽超半球,∫g dω<π 归一破(探针 w=2:0.889π)
  return Math.max(0, (NoL + w) / ((1 + w) * (1 + w)));
}

// ---- 薄膜干涉 @bound(Airy 公式,RGB 三波长 650/550/450nm 近似) ----
// 栈:空气(n=1)/薄膜(filmIor,thicknessNm)/基底(baseIor,实折射率;
// 金属复折射率未建模)。逐通道 R=|r|^2<=1(无损栈),厚度 0 退化为
// 空气-基底 Fresnel。Belcour 思路的谱近似:真谱积分不在本核。
const FILM_LAMBDAS_NM = [650, 550, 450];
// 复数小工具:[re,im]
const cMul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cDiv = (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
const cSqrt = a => { const r = Math.hypot(a[0], a[1]); const s = Math.sqrt((r + a[0]) / 2), t = Math.sqrt(Math.max(0, (r - a[0]) / 2)); return [s, a[1] < 0 ? -t : t]; };
// 界面振幅 Fresnel(s/p),cosB 可为复数(TIR)
function interfaceR(na, nb, cosA, cosB) {
  const rs = cDiv([na * cosA - nb * cosB[0], -nb * cosB[1]], [na * cosA + nb * cosB[0], nb * cosB[1]]);
  const rp = cDiv([nb * cosA - na * cosB[0], -na * cosB[1]], [nb * cosA + na * cosB[0], na * cosB[1]]);
  return [rs, rp];
}
export function thinFilmFresnelRGB(cosTheta, thicknessNm, filmIor = 1.3, baseIor = 1.5) {
  // cosTheta 下限 1e-6:cos=0 且 filmIor=1 或 baseIor=1 时界面公式 0/0
  // 出 NaN(探针实测);掠射物理极限 F→1,钳后自然趋近。厚度负值钳 0,
  // ior<1 非物理钳 1(超材料不在本核)。
  thicknessNm = Math.max(0, thicknessNm);
  filmIor = Math.max(1, filmIor); baseIor = Math.max(1, baseIor);
  const cos0 = clamp(cosTheta, 1e-6, 1), sin0 = Math.sqrt(1 - cos0 * cos0);
  const sin1 = sin0 / filmIor, cos1 = Math.sqrt(Math.max(0, 1 - sin1 * sin1));
  const sin2 = sin0 / baseIor;
  const cos2 = cSqrt([1 - sin2 * sin2, 0]); // sin2>1 时为纯虚数(TIR)
  const [r01s, r01p] = interfaceR(1, filmIor, cos0, [cos1, 0]);
  const [r12s, r12p] = interfaceR(filmIor, baseIor, cos1, cos2);
  return FILM_LAMBDAS_NM.map(lambda => {
    const phase = 4 * PI * filmIor * thicknessNm * cos1 / lambda; // 2δ
    const e = [Math.cos(phase), Math.sin(phase)];
    const airy = (r01, r12) => {
      const num = [r01[0] + cMul(r12, e)[0], r01[1] + cMul(r12, e)[1]];
      const den0 = cMul(cMul(r01, r12), e);
      const r = cDiv(num, [1 + den0[0], den0[1]]);
      return r[0] * r[0] + r[1] * r[1];
    };
    return clamp(0.5 * (airy(r01s, r12s) + airy(r01p, r12p)), 0, 1);
  });
}
// Cauchy 色散 n(λ)=A+B/λ^2(λ 单位 μm;默认 A/B 为常见冕牌玻璃量级 @bound)
export const cauchyIor = (lambdaUm, A = 1.5046, B = 0.00420) => A + B / (lambdaUm * lambdaUm);
// Beer-Lambert 吸收透射率 exp(-σ·d),σ 与 d 单位互逆(调用方声明)
export const beerLambert = (sigma, d) => mapRGB(sigma, s => Math.exp(-Math.max(0, s) * Math.max(0, d)));

// ---- Burley SSS 扩散剖面 @bound(双指数形状,归一 @exact) ----
// R(r) = albedo/(20π·d^2) · (exp(-r/d) + exp(-r/(3d))),d=radiusRGB 逐通道。
// 系数取使 ∫0^∞ R(r)·2πr dr = albedo 恒等(形状同 Burley,半径定义与
// Burley 原文 d 的换算不同,搬数值须按积分对齐,不许直抄)。
export function burleyProfile(r, albedo, radius) {
  const rr = Math.max(0, r);
  return [0, 1, 2].map(i => {
    const d = Math.max(1e-6, radius[i]);
    return albedo[i] / (20 * PI * d * d) * (Math.exp(-rr / d) + Math.exp(-rr / (3 * d)));
  });
}

// ---- 毛发双带 @approx(非 Filament 扩展,Kajiya-Kay 思路) ----
// R 带:窄、白(角质层镜面);TRT 带:宽、带色(内反射)。shift 沿发丝
// 角度偏移(rad,R/TRT 反向为 Marschner 签名)。返回 lobe 值(峰值=强度),
// 不保证能量归一,调用方按艺术强度标定。geom 给 ToH,或 ToL/ToV/LoV 推 ToH。
export function hairDualLobe(params = {}, geom = {}) {
  const {
    baseColor = [0.2, 0.1, 0.05], roughnessR = 0.15, roughnessTRT = 0.35,
    shiftR = -0.08, shiftTRT = 0.12, strengthR = 0.6, strengthTRT = 0.5,
    specularColor = [1, 1, 1],
  } = params;
  let ToH = geom.ToH;
  if (ToH === undefined) {
    const denom = Math.sqrt(Math.max(1e-6, 2 + 2 * (geom.LoV ?? 0)));
    ToH = ((geom.ToL ?? 0) + (geom.ToV ?? 0)) / denom;
  }
  const phi = Math.acos(clamp(ToH, -1, 1)); // 切线与半角的夹角,峰在 π/2+shift
  const lobe = (rough, shift) => {
    const p = 2 / Math.max(1e-4, rough * rough);
    return Math.pow(Math.max(0, Math.sin(phi - shift)), p);
  };
  const R = specularColor.map(c => strengthR * lobe(roughnessR, shiftR) * c);
  const TRT = baseColor.map(c => strengthTRT * lobe(roughnessTRT, shiftTRT) * c);
  return { R, TRT, total: R.map((c, i) => c + TRT[i]) };
}

// ---- 主求值 @exact(base/clearcoat/aniso/sheen)+@bound(iridescence F 替换) ----
// params: baseColor[3] metallic perceptualRoughness reflectance(默认 0.5)
//   clearCoat clearCoatRoughness anisotropy[-1,1] sheenColor[3] sheenRoughness
//   subsurfaceColor[3]/wrap(可选) specularColor[3](可选,染色电介质 f0 逐通道,
//   替代 reflectance 推导) iridescence/iridescenceThicknessNm/iridescenceIor(可选)
// geom: NoV NoL NoH LoH ToH BoH ToV BoV ToL BoL(须几何自洽,本核不校验)
// 返回 {diffuse,specular,clearcoat,sheen,total} 均为 RGB BRDF 值;
// diffuse/specular/sheen 为 clearcoat 衰减后贡献,total 为四者之和。
export function evaluateFilamentBRDF(params = {}, geom = {}) {
  const {
    baseColor = [0.5, 0.5, 0.5], metallic = 0, perceptualRoughness = 0.5,
    reflectance = 0.5, clearCoat = 0, clearCoatRoughness = 0, anisotropy = 0,
    sheenColor = [0, 0, 0], sheenRoughness = 0.5,
    subsurfaceColor = null, wrap = 0, specularColor = null,
    iridescence = 0, iridescenceThicknessNm = 400, iridescenceIor = 1.3,
    transmission = 0, energyCompensation = true,
  } = params;
  const NoV = geom.NoV ?? 1, NoL = geom.NoL ?? 1, NoH = geom.NoH ?? 1, LoH = geom.LoH ?? 1;
  const alpha = alphaFromPerceptual(perceptualRoughness);
  const m = saturate(metallic);
  // 剂量钳制(见文件头):颜色逐通道 [0,1]、wrap [0,1]、
  // sheenRoughness [0.089,1](与 LUT 首行及能量门对齐)
  const base = baseColor.map(saturate);
  const sub = subsurfaceColor?.map(saturate) ?? null;
  const sheenCol = sheenColor.map(saturate);
  const wrapC = clamp(wrap, 0, 1);
  const sheenRoughC = clamp(sheenRoughness, PERCEPTUAL_ROUGHNESS_MIN, 1);

  // metallic 工作流:diffuse = base(1-m);f0 = mix(电介质 f0, base, m)
  const f0Diel = specularColor ?? [1, 1, 1].map(() => f0FromReflectance(reflectance));
  // diffuse 能量补偿:透射份额不进 diffuse;Fresnel 反射份额从 diffuse 扣
  // (只扣 NoV 侧保白炉,互易代价见文件头)。sheen 分账不在此常数扣,
  // 走下方方向反照率 LUT 双程衰减(spec §0/§3 账)。
  const fNoV = F_Schlick(saturate(NoV), f0Diel);
  const diffuseAlbedo = (sub ?? base).map((c, i) => c * (1 - m)
    * (energyCompensation
      ? (1 - saturate(transmission)) * (1 - fNoV[i]) : 1));
  const f0 = f0Diel.map((c, i) => c + (base[i] - c) * m);

  // diffuse(wrap>0 时按文件头恒等式返回;NoL<=0 时分量为 0,
  // 背面份额在 diffuseTimesNoL)
  let diffuse, diffuseTimesNoL;
  if (wrapC > 0) {
    const g = wrapDiffuse(NoL, wrapC);
    diffuseTimesNoL = diffuseAlbedo.map(c => c / PI * g);
    diffuse = NoL > 0 ? diffuseAlbedo.map(c => c / PI * g / NoL) : [0, 0, 0];
  } else {
    diffuse = NoL > 0 ? diffuseAlbedo.map(c => c / PI) : [0, 0, 0];
    diffuseTimesNoL = diffuse.map(c => c * NoL);
  }

  // specular:aniso 替换 D/V(替换型,不新增能量);其余 GGX+Smith
  let specular = [0, 0, 0], sheen = [0, 0, 0], clearcoat = [0, 0, 0];
  if (NoL > 0 && NoV > 0) {
    let D, V;
    if (anisotropy !== 0) {
      const [at, ab] = anisotropicAlphas(alpha, anisotropy);
      if(!['ToH','BoH','ToV','BoV','ToL','BoL'].every(k=>Number.isFinite(geom[k]))) throw new TypeError('anisotropy requires tangent components');
      D = D_GGXAnisotropic(at, ab, NoH, geom.ToH, geom.BoH);
      V = V_SmithGGXAnisotropic(at, ab, geom.ToV ?? 0, geom.BoV ?? 0,
        geom.ToL ?? 0, geom.BoL ?? 0, NoV, NoL);
    } else {
      D = D_GGX(NoH, alpha);
      V = V_SmithGGXCorrelated(NoV, NoL, alpha);
    }
    let F = F_Schlick(LoH, f0);
    if (iridescence > 0) { // @bound:F 替换,不进加法账
      const meanF0 = (f0[0] + f0[1] + f0[2]) / 3;
      const baseIor = iorFromF0(Math.max(0, meanF0));
      const Fi = thinFilmFresnelRGB(LoH, iridescenceThicknessNm, iridescenceIor, baseIor);
      // 基底色保真重映射:薄膜栈基底是实折射率,直用 Fi 会把金属 f0
      // 谱色抹成灰(金 49.7/35.3/14.4 → 26.1/32.5/28.3,探针实测)。
      // 分段线性:Fi<=Fmean 时按 Fi/Fmean 缩放到逐通道基底 Schlick,
      // Fi>Fmean 时按补数缩放到 1。锚点:Fi=Fmean(厚度 0 正入射)
      // 恒等回 f0_i,Fi=1→1,Fi=0→0(相消暗带保留),电介质逐通道
      // 基底=Fmean 时恒等回 Fi。
      const Fmean = F_Schlick(LoH, meanF0);
      const w = saturate(iridescence);
      F = F.map((c, i) => {
        const tinted = Fi[i] <= Fmean
          ? Fi[i] * c / Math.max(1e-6, Fmean)
          : 1 - (1 - Fi[i]) * (1 - c) / Math.max(1e-6, 1 - Fmean);
        return c + (saturate(tinted) - c) * w;
      });
    }
    specular = F.map(c => D * V * c);
    // sheen:Charlie+Neubelt;分账衰减在下方统一施加
    if (sheenCol.some(c => c > 0)) {
      const Ds = D_Charlie(sheenRoughC*sheenRoughC, NoH);
      const Vs = V_Neubelt(NoV, NoL);
      sheen = sheenCol.map(c => Ds * Vs * c / Math.max(1, sheenDirectionalAlbedo(sheenRoughC, NoV))); // 守恒归一:Filament原样掠射超能,本核偏离登记
    }
    // clearcoat:GGX+Kelemen+F0=0.04;分账衰减在下方统一施加
    if (clearCoat > 0) {
      const alphaCC = alphaFromPerceptual(clearCoatRoughness);
      const Fc = F_Schlick(LoH, 0.04);
      const lobe = saturate(clearCoat) * D_GGX(NoH, alphaCC) * V_Kelemen(LoH) * Fc;
      clearcoat = [lobe, lobe, lobe];
    }
  }
  // 分层双程衰减(energyCompensation 时):上层瓣方向反照率 E(NoV)/
  // E(NoL) 的 LUT 账,att=(1-c·E(NoV))(1-c·E(NoL)),入射/出射各穿
  // 一次上层,对称保互易。层序 clearcoat > sheen > base:cc 衰减
  // sheen+base,sheen 只衰减 base(diffuse+specular)。
  // energyCompensation:false 回 Filament 直射近似:sheen 纯叠加、
  // clearcoat 单程 (1-w·Fc(LoH))(掠射超能负对照,见单测)。
  if (energyCompensation) {
    if (sheenCol.some(c => c > 0)) {
      const Ev = sheenDirectionalAlbedo(sheenRoughC, NoV);
      const El = sheenDirectionalAlbedo(sheenRoughC, NoL);
      const att = sheenCol.map(c => (1 - c * Math.min(Ev,1)) * (1 - c * Math.min(El,1)));
      diffuse = diffuse.map((c, i) => c * att[i]);
      diffuseTimesNoL = diffuseTimesNoL.map((c, i) => c * att[i]);
      specular = specular.map((c, i) => c * att[i]);
    }
    if (clearCoat > 0) {
      const w = saturate(clearCoat);
      const att = (1 - w * clearcoatDirectionalAlbedo(clearCoatRoughness, NoV))
        * (1 - w * clearcoatDirectionalAlbedo(clearCoatRoughness, NoL));
      diffuse = diffuse.map(c => c * att);
      diffuseTimesNoL = diffuseTimesNoL.map(c => c * att);
      specular = specular.map(c => c * att);
      sheen = sheen.map(c => c * att);
    }
  } else if (clearCoat > 0 && NoL > 0 && NoV > 0) {
    const att = 1 - saturate(clearCoat) * F_Schlick(LoH, 0.04);
    diffuse = diffuse.map(c => c * att);
    diffuseTimesNoL = diffuseTimesNoL.map(c => c * att);
    specular = specular.map(c => c * att);
    sheen = sheen.map(c => c * att);
  }
  const total = diffuse.map((c, i) => c + specular[i] + clearcoat[i] + sheen[i]);
  return { diffuse, specular, clearcoat, sheen, total, diffuseTimesNoL };
}

// ---- 白炉方向反照率 @bound(数值积分,确定性采样) ----
// furnaceIntegral(params,{NoV,samples}) = ∫ f(L,V)·NoL dωL(RGB),
// 均匀白光入射下出射/入射比;<=1 为不超能(容差见单测)。
// 方法:余弦采样(diffuse/sheen 宽瓣)+ GGX 半角重要性采样(窄高光)
// 双策略 MIS(balance heuristic),Hammersley 确定性序列,同参同结果。
// wrap>0 时余弦策略换为 NoL>-wrap 的均匀帽采样(收背面透入份额)。
// 采样 alpha 取 base/clearcoat 较窄者;aniso 时采样分布为等效各向同性
// (pdf 按采样分布计,估计无偏,极端 aniso 方差较大)。
const radicalInverse2 = i => { let f = 0.5, r = 0; while (i > 0) { r += f * (i & 1); i >>= 1; f *= 0.5; } return r; };
export function furnaceIntegral(params = {}, { NoV = 1, samples = 8192 } = {}) {
  const wrap = clamp(params.wrap ?? 0, 0, 1); // 与 evaluate 同钳,采样帽不超半球
  const alpha = alphaFromPerceptual(params.perceptualRoughness ?? 0.5);
  const alphaCC = (params.clearCoat ?? 0) > 0
    ? alphaFromPerceptual(params.clearCoatRoughness ?? 0) : Infinity;
  const alphaS = Math.min(alpha, alphaCC);
  const V = [Math.sqrt(Math.max(0, 1 - NoV * NoV)), 0, NoV]; // N=(0,0,1),T=(1,0,0)
  const nA = Math.floor(samples / 2), nB = samples - nA;
  const acc = [0, 0, 0];

  const addSample = (L, pdfSelf, pdfOther, n) => {
    if (!(pdfSelf > 0)) return; // VoH<=0 的 GGX 样本:贡献 0,仍占样本数
    const NoL = L[2];
    if (NoL <= -wrap || (wrap === 0 && NoL <= 0)) return;
    const H = [V[0] + L[0], V[1] + L[1], V[2] + L[2]];
    const hl = Math.hypot(...H) || 1;
    const h = H.map(c => c / hl);
    const geom = {
      NoV, NoL, NoH: h[2], LoH: L[0] * h[0] + L[1] * h[1] + L[2] * h[2],
      ToH: h[0], BoH: h[1], ToV: V[0], BoV: 0, ToL: L[0], BoL: L[1],
    };
    const ev = evaluateFilamentBRDF(params, geom);
    const w = pdfSelf / Math.max(1e-12, pdfSelf + pdfOther);
    for (let i = 0; i < 3; i++) {
      // diffuse 用 diffuseTimesNoL(wrap 背面份额),其余瓣乘 NoL
      const integrand = ev.diffuseTimesNoL[i]
        + (ev.specular[i] + ev.clearcoat[i] + ev.sheen[i]) * NoL;
      acc[i] += integrand * w / (pdfSelf * n);
    }
  };
  const pdfGGX = L => { // 采样分布(等效各向同性 alphaS)的 L 空间 pdf
    const H = [V[0] + L[0], V[1] + L[1], V[2] + L[2]];
    const hl = Math.hypot(...H) || 1;
    const NoH = H[2] / hl, LoH = (L[0] * H[0] + L[1] * H[1] + L[2] * H[2]) / hl;
    return (LoH > 0 && NoH > 0) ? D_GGX(NoH, alphaS) * NoH / (4 * LoH) : 0;
  };
  const pdfA = L => wrap > 0
    ? (L[2] > -wrap ? 1 / (2 * PI * (1 + wrap)) : 0)
    : Math.max(0, L[2]) / PI;

  for (let i = 0; i < nA; i++) { // 策略 A:余弦 / wrap 均匀帽
    const u1 = (i + 0.5) / nA, phi = 2 * PI * radicalInverse2(i);
    let L;
    if (wrap > 0) {
      const z = 1 - u1 * (1 + wrap), r = Math.sqrt(Math.max(0, 1 - z * z));
      L = [r * Math.cos(phi), r * Math.sin(phi), z];
    } else {
      const r = Math.sqrt(u1);
      L = [r * Math.cos(phi), r * Math.sin(phi), Math.sqrt(1 - u1)];
    }
    addSample(L, pdfA(L), pdfGGX(L), nA);
  }
  for (let i = 0; i < nB; i++) { // 策略 B:GGX 半角重要性采样
    const u1 = (i + 0.5) / nB, phi = 2 * PI * radicalInverse2(i);
    const cosH = Math.sqrt((1 - u1) / (1 + (alphaS * alphaS - 1) * u1));
    const sinH = Math.sqrt(Math.max(0, 1 - cosH * cosH));
    const h = [sinH * Math.cos(phi), sinH * Math.sin(phi), cosH];
    const VoH = V[0] * h[0] + V[1] * h[1] + V[2] * h[2];
    const L = [2 * VoH * h[0] - V[0], 2 * VoH * h[1] - V[1], 2 * VoH * h[2] - V[2]];
    // 地平线下:无 wrap 时贡献 0(仍占样本数);wrap 时 NoL>-wrap 的
    // diffuse 份额真实存在,必须保留,否则 MIS 支撑集不一致产生偏差
    if (L[2] <= -wrap || (wrap === 0 && L[2] <= 0)) continue;
    addSample(L, pdfGGX(L), pdfA(L), nB);
  }
  return acc;
}
