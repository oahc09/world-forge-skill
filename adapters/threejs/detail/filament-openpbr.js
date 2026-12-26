// detail/filament-openpbr @bound Filament×OpenPBR 统一能量账纯核(无 THREE 依赖)
// 关联规格: spec/filament-openpbr-mastery-mechanisms.md、
//   spec/material-extensions.md §9(Filament 基准)、spec/openpbr-mechanisms.md。
// 原理一句话:惊艳材质不是瓣多,是每一份入射光都有归宿——单次散射
//   specular(Filament GGX)+ 多重散射回收(Kulla-Conty)+ diffuse 界面
//   分账(OpenPBR albedo-scaling:乘 (1-E_spec(mu_o)) 而非 (1-F(mu_o)))
//   + coat 吸收/变暗/粗糙化 + EON 粗糙漫反射 + F82 金属边缘 + sheen。
//   旧核 filament-brdf 单次散射白炉实测(2026-12-26):白金属 rough=1/
//   NoV=1 只剩 0.307、rough=0.8 剩 0.555;白电介质掠射 NoV=0.1/rough=0.4
//   剩 0.633——丢的能量正是粗糙金属发灰、掠射粉体发暗的来源。
//   本核补回收账后白炉回到 ~1(单测锁定),且每瓣可单独 bypass 对照。
// 公式口径:GGX/Smith/Schlick/Charlie/Kelemen 复用 detail/filament-brdf;
//   EON/F82/coat 三件复用 detail/openpbr;多重散射 Kulla-Conty 2017
//   形式、DFG 分解 Karis split-sum 形式,均为公开模型定义原创实现,
//   不复制 Filament/OpenPBR 源码。颜色线性 RGB,alpha=roughness^2。
// 诚实边界:
//   - E(alpha,mu) 方向反照率由确定性重要性采样数值积分(@bound,
//     8192 样本 Hammersley,缓存);实时宿主应烘 DFG LUT 或用
//     envBRDFApproxKaris 解析近似(误差单测有界),不得逐像素积分。
//   - Kulla-Conty 是能量回收近似:保白炉与互易,不保高光形状细节;
//     aniso 时 E 用等效各向同性 alpha(形状归 ss 瓣,回收账近似)。
//   - diffuse 分账 (1-E_spec(mu_o)) 只扣出射侧(OpenPBR albedo-
//     scaling 同款),互易性代价与旧核 (1-F(mu_o)) 同类但量级小得多;
//     入射侧回收由 coat 变暗 Delta 与 ms 瓣分担,不许再叠 (1-F(mu_i))。
//   - transmission/SSS 体积传输归宿主;本核 wrap/EON 只管反射侧账。
import {
  alphaFromPerceptual, f0FromReflectance, F_Schlick, D_GGX,
  V_SmithGGXCorrelated, D_GGXAnisotropic, V_SmithGGXAnisotropic,
  D_Charlie, V_Neubelt, V_Kelemen, anisotropicAlphas,
  sheenDirectionalAlbedo, clearcoatDirectionalAlbedo,
} from './filament-brdf.js';
import {
  eonDiffuseBRDF, metalF82, coatAbsorption, coatDarkeningFactor,
  modulatedDarkeningFactor, coatRoughenedRoughness, effectiveBaseRoughness,
} from './openpbr.js';

const PI = Math.PI;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const saturate = x => clamp(x, 0, 1);
const isRGB = v => Array.isArray(v);
const mapRGB = (v, fn) => isRGB(v) ? [fn(v[0]), fn(v[1]), fn(v[2])] : fn(v);
function finite(name, x) {
  if (!Number.isFinite(x)) throw new TypeError(`${name} must be finite, got ${x}`);
  return x;
}

// ---- GGX 方向反照率 E(alpha,mu_o;f0) @bound 数值积分 ----
// E = ∫ f_ss(mu_i,mu_o)·mu_i dω_i,f_ss=D·V·F_Schlick(LoH;f0)。
// 半角重要性采样:H~D·NoH,L=reflect(-V,H),估计量 f·NoL·4LoH/(D·NoH)。
// Hammersley 确定性序列同参同结果;结果缓存(alpha,mu,f0 三元组量化)。
const radicalInverse2 = i => {
  let f = 0.5, r = 0;
  while (i > 0) { r += f * (i & 1); i >>= 1; f *= 0.5; }
  return r;
};
const eCache = new Map();
// E 查表层:逐像素/逐样本积分不可行(探针实测 KC 的 E(mu_i) 每样本
// 8192 积分直接拖死),与 Filament DFG LUT 同理——(alpha,mu) 网格
// 预积分 + 双线性插值,f0 维用 DFG 分解 E=f0*A+B 只存 A/B 两表。
const E_ALPHAS = [0.008, 0.02, 0.04, 0.09, 0.16, 0.25, 0.36, 0.49, 0.64, 0.81, 1];
const E_MUS = [0.02, 0.05, 0.1, 0.2, 0.35, 0.5, 0.65, 0.8, 0.9, 1];
let eTable = null;
function buildETable() {
  eTable = E_ALPHAS.map(a => E_MUS.map(mu => {
    const E1 = ggxDirectionalAlbedoRaw(a, mu, 1, 8192);
    const Em = ggxDirectionalAlbedoRaw(a, mu, null, 8192); // F=(1-LoH)^5
    return [E1 - Em, Em];
  }));
}
function bracket(grid, x) {
  const v = clamp(x, grid[0], grid[grid.length - 1]);
  let i = 0; while (i < grid.length - 2 && v > grid[i + 1]) i++;
  return [i, (v - grid[i]) / (grid[i + 1] - grid[i])];
}
export function ggxDirectionalAlbedo(alpha, muO, f0 = 1) {
  finite('alpha', alpha); finite('muO', muO);
  if (!eTable) buildETable();
  const [ia, ta] = bracket(E_ALPHAS, clamp(alpha, 1e-4, 1));
  const [im, tm] = bracket(E_MUS, clamp(muO, 1e-3, 1));
  const cell = (i, j) => eTable[i][j];
  const A = (cell(ia, im)[0] * (1 - ta) + cell(ia + 1, im)[0] * ta) * (1 - tm)
    + (cell(ia, im + 1)[0] * (1 - ta) + cell(ia + 1, im + 1)[0] * ta) * tm;
  const B = (cell(ia, im)[1] * (1 - ta) + cell(ia + 1, im)[1] * ta) * (1 - tm)
    + (cell(ia, im + 1)[1] * (1 - ta) + cell(ia + 1, im + 1)[1] * ta) * tm;
  // F=f0+(f90-f0)m,f90=saturate(50 f0)(Filament):E=f0*A+f90*B
  return mapRGB(f0, c => saturate(c) * A + saturate(50 * saturate(c)) * B);
}
export function ggxDirectionalAlbedoRaw(alpha, muO, f0 = 1, samples = 8192) {
  finite('alpha', alpha); finite('muO', muO);
  const a = clamp(alpha, 1e-4, 1), mu = clamp(muO, 1e-3, 1);
  const key = `${a.toFixed(4)}|${mu.toFixed(4)}|${f0 === null ? 'm' : isRGB(f0) ? f0.map(c => c.toFixed(4)).join(',') : f0.toFixed(4)}|${samples}`;
  if (eCache.has(key)) return eCache.get(key);
  const Vx = Math.sqrt(Math.max(0, 1 - mu * mu)), Vz = mu; // V 在 xz 平面,N=+z
  let sum = isRGB(f0) ? [0, 0, 0] : 0;
  for (let i = 0; i < samples; i++) {
    const u1 = (i + 0.5) / samples, u2 = radicalInverse2(i);
    // GGX 半角采样:tan^2(theta_h)=a^2·u1/(1-u1)
    const cosH = 1 / Math.sqrt(1 + a * a * u1 / Math.max(1e-9, 1 - u1));
    const sinH = Math.sqrt(Math.max(0, 1 - cosH * cosH));
    const phi = 2 * PI * u2;
    const Hx = sinH * Math.cos(phi), Hy = sinH * Math.sin(phi), Hz = cosH;
    const VoH = Vx * Hx + Vz * Hz;
    if (VoH <= 0) continue;
    const Lx = 2 * VoH * Hx - Vx, Ly = 2 * VoH * Hy, Lz = 2 * VoH * Hz - Vz;
    if (Lz <= 0) continue;
    const D = D_GGX(Hz, a);
    const V = V_SmithGGXCorrelated(mu, Lz, a);
    // f·NoL·4VoH/(D·NoH) = V·F·NoL·4VoH/NoH(D 约掉,数值稳)
    const w = V * Lz * 4 * VoH / Math.max(1e-9, Hz);
    const F = f0 === null ? Math.pow(1 - saturate(VoH), 5) : F_Schlick(VoH, f0);
    if (isRGB(f0)) { for (let c = 0; c < 3; c++) sum[c] += w * F[c]; }
    else sum += w * F;
  }
  const E = isRGB(f0) ? sum.map(s => s / samples) : sum / samples;
  eCache.set(key, E);
  return E;
}
// 平均反照率 E_avg(alpha)=2∫E(mu)·mu dmu(Simpson 33 点,f0=1 口径)
const eavgCache = new Map();
export function ggxAverageAlbedo(alpha) {
  const a = clamp(finite('alpha', alpha), 1e-4, 1);
  const key = a.toFixed(4);
  if (eavgCache.has(key)) return eavgCache.get(key);
  const N = 32; let s = 0;
  for (let i = 0; i <= N; i++) {
    const mu = i / N;
    const w = (i === 0 || i === N) ? 1 : (i % 2 ? 4 : 2);
    s += w * ggxDirectionalAlbedo(a, Math.max(mu, 1e-3), 1, 4096) * mu;
  }
  const Eavg = clamp(2 * s / (3 * N), 0, 1);
  eavgCache.set(key, Eavg);
  return Eavg;
}
// Schlick 平均 Fresnel:F_avg=f0+(1-f0)/21(解析,见规格推导)
export const fresnelAverage = f0 => mapRGB(f0, c => saturate(c) + (1 - saturate(c)) / 21);

// ---- Kulla-Conty 多重散射回收瓣 @bound ----
// f_ms=(1-E_o)(1-E_i)/(pi(1-E_avg)) · F_avg^2·E_avg/(1-F_avg(1-E_avg))
// F=1 时方向积分恒等于 1-E_o(白炉补满,单测锁);f0 小(电介质)回收
// 自动变小——物理上电介质多次散射被 diffuse 吸收主导,不许硬补。
export function kullaContyMultiscatter({ alpha, muO, muI, f0 }) {
  const a = clamp(finite('alpha', alpha), 1e-4, 1);
  const Eo = ggxDirectionalAlbedo(a, muO, 1);
  const Ei = ggxDirectionalAlbedo(a, muI, 1);
  const Eavg = ggxAverageAlbedo(a);
  const shape = (1 - Eo) * (1 - Ei) / (PI * Math.max(1e-6, 1 - Eavg));
  const Favg = fresnelAverage(f0);
  return mapRGB(Favg, F => shape * (F * F * Eavg) / Math.max(1e-9, 1 - F * (1 - Eavg)));
}

// ---- DFG / split-sum IBL @bound ----
// E(f0)=f0·A+B(Schlick 线性分解):A=E(1)-E(0),B=E(0)。
export function dfgAB(alpha, muO) {
  // E(f0)=f0*A+B(f90=1 域 f0>=0.02):两点解 A/B。注意 E(0)=0 是
  // Filament f90=saturate(50f0) 的结果,不能拿 E(0) 当 B。
  const E1 = ggxDirectionalAlbedo(alpha, muO, 1);
  const E04 = ggxDirectionalAlbedo(alpha, muO, 0.04);
  const A = (E1 - E04) / 0.96;
  return { A, B: E1 - A };
}
// Karis 解析近似(实时档):与数值 DFG 差单测有界(rough 全域 <0.05 量级)
export function envBRDFApproxKaris(roughness, muO) {
  const r = saturate(finite('roughness', roughness)), mu = saturate(muO);
  const c0 = [-1, -0.0275, -0.572, 0.022], c1 = [1, 0.0425, 1.04, -0.04];
  const rx = r * c0[0] + c1[0], ry = r * c0[1] + c1[1];
  const rz = r * c0[2] + c1[2], rw = r * c0[3] + c1[3];
  const a004 = Math.min(rx * rx, Math.pow(2, -9.28 * mu)) * rx + ry;
  return { A: -1.04 * a004 + rz, B: 1.04 * a004 + rw };
}
// split-sum:Lo_spec ≈ prefilteredEnv(roughness mip) · (f0·A+B) + ms 回收
// ms 项用平均环境近似:envAvg·(1-E_o)·F_ms 系数(与 KC 同账,防 IBL 粗糙发灰)
export function iblSplitSum({ prefiltered, envAverage = null, f0, roughness, muO, multiscatter = true }) {
  const alpha = alphaFromPerceptual(roughness);
  const { A, B } = dfgAB(alpha, muO);
  const ss = prefiltered.map((c, i) => c * ((isRGB(f0) ? f0[i] : f0) * A + B));
  if (multiscatter && !envAverage) throw new TypeError('iblSplitSum multiscatter requires envAverage');
  if (!multiscatter) return { specular: ss, multiscatter: [0, 0, 0] };
  const Eo = ggxDirectionalAlbedo(alpha, muO, 1);
  const Eavg = ggxAverageAlbedo(alpha);
  const Favg = fresnelAverage(f0);
  const ms = envAverage.map((c, i) => {
    const F = isRGB(Favg) ? Favg[i] : Favg;
    const k = (F * F * Eavg) / Math.max(1e-9, 1 - F * (1 - Eavg));
    return c * (1 - Eo) * k;
  });
  return { specular: ss.map((c, i) => c + ms[i]), multiscatter: ms };
}
export const roughnessToMip = (roughness, maxMip) =>
  (()=>{const r=clamp(finite('roughness',roughness),0,1);return Math.max(0,maxMip)*r*(2-r)})();

// ---- 统一求值:Filament 瓣 + OpenPBR 分账 ----
// params: baseColor/metallic/perceptualRoughness/reflectance/clearCoat/
//   clearCoatRoughness/coatColor/coatDarkening/sheenColor/sheenRoughness/
//   anisotropy/diffuseRoughness(EON sigma)/edgeColor(F82,specular_color)/
//   subsurfaceColor/wrap;开关 multiscatter/eon/f82/coatDarkeningOn
//   逐瓣 bypass(验收逐瓣关掉看签名,规格 §验收)。
// geom: NoV/NoL/NoH/LoH(+aniso ToH/BoH/ToV/BoV/ToL/BoL)
const UNIFIED_KEYS=new Set(['baseColor','metallic','perceptualRoughness','reflectance','clearCoat','clearCoatRoughness','coatColor','coatDarkening','coatIor','sheenColor','sheenRoughness','anisotropy','diffuseRoughness','edgeColor','subsurfaceColor','wrap','secondRoughness','secondRoughnessWeight','diffuseTransmission','diffuseTransmissionColor','specularFactor','multiscatter','eon','f82','coatDarkeningOn','tangentField']);
export function evaluateUnifiedBRDF(params = {}, geom = {}) {
  for (const k of Object.keys(params)) if (!UNIFIED_KEYS.has(k)) throw new TypeError(`unknown unified param ${k}:不静默吞,先转换或登记`);
  const mMix=saturate(params.metallic??0);
  if (mMix>0 && mMix<1) { // OpenPBR mix=BSDF 线性插值,非 f0 插值(粗糙半金属白炉坑0.777)
    const a=evaluateUnifiedBRDF({...params,metallic:0},geom), b=evaluateUnifiedBRDF({...params,metallic:1},geom);
    const out={}; for(const k of Object.keys(a)) out[k]=a[k].map((c,i)=>c*(1-mMix)+b[k][i]*mMix); return out;
  }
  const {
    baseColor = [0.5, 0.5, 0.5], metallic = 0, perceptualRoughness = 0.5,
    reflectance = 0.5, clearCoat = 0, clearCoatRoughness = 0,
    coatColor = [1, 1, 1], coatDarkening = 1, coatIor = 1.5,
    sheenColor = [0, 0, 0], sheenRoughness = 0.5, anisotropy = 0,
    diffuseRoughness = 0, edgeColor = null, subsurfaceColor = null, wrap = 0,
    secondRoughness = null, secondRoughnessWeight = 0,
    diffuseTransmission = 0, diffuseTransmissionColor = null, specularFactor = 1,
    multiscatter = true, eon = true, f82 = true, coatDarkeningOn = true,
  } = params;
  const NoV = clamp(geom.NoV ?? 1, 0, 1), NoL = geom.NoL ?? 1;
  const NoH = clamp(geom.NoH ?? 1, 0, 1), LoH = clamp(geom.LoH ?? 1, 0, 1);
  const m = saturate(metallic);
  const base = baseColor.map(saturate);
  const sheenCol = sheenColor.map(saturate);
  const sheenRoughC = clamp(sheenRoughness, 0.089, 1);
  // coat 粗糙化先行:base 有效粗糙被粗 coat 拉粗(OpenPBR §3)
  const roughEff = clearCoat > 0
    ? coatRoughenedRoughness(perceptualRoughness, clearCoatRoughness, clearCoat)
    : perceptualRoughness;
  const alpha = alphaFromPerceptual(roughEff);
  const f0Diel = f0FromReflectance(reflectance) * saturate(specularFactor);
  let f0 = base.map(c => f0Diel + (c - f0Diel) * m);
  // clearcoat 下 base f0 重算(Filament 官方:清漆 IOR1.5 界面把基底
  // 界面反射吃掉,f0=0.04->0);w<1 按权重插值(推导,白炉单测锁)
  if (clearCoat > 0) {
    const w = saturate(clearCoat);
    f0 = f0.map(c => {
      const sq = Math.sqrt(saturate(c));
      const under = ((1 - 5 * sq) / (5 - sq)) ** 2;
      return c + (under - c) * w;
    });
  }

  // diffuse 分账:(1-E_spec_diel(mu_o))——E 用电介质 f0 算(界面反射份额),
  // 金属 diffuse 本就为 0。EON 替换 Lambert 形状,分账因子不变。
  const EspeccDiel = ggxDirectionalAlbedo(alpha, Math.max(NoV, 1e-3), f0Diel);
  const dt = saturate(diffuseTransmission);
  const diffuseAlbedo = (subsurfaceColor ?? base).map(c =>
    saturate(c) * (1 - m) * (1 - EspeccDiel) * (1 - dt));
  let diffuse = [0, 0, 0], diffuseTimesNoL = [0, 0, 0];
  if (NoL > -1) {
    if (eon && diffuseRoughness > 0 && wrap === 0) {
      // cosPhiDiff 由 L·V=2LoH^2-1=NoL·NoV+sinI·sinO·cosPhi 反解;
      // 缺省 1 会把 EON s/t 项恒拉满(白炉掠射 1.56 超能,探针实测)
      const sinI = Math.sqrt(Math.max(0, 1 - NoL * NoL));
      const sinO = Math.sqrt(Math.max(0, 1 - NoV * NoV));
      const cosPhiDiff = geom.cosPhiDiff ?? clamp(
        (2 * LoH * LoH - 1 - NoL * NoV) / Math.max(1e-6, sinI * sinO), -1, 1);
      const f = eonDiffuseBRDF(
        { albedo: diffuseAlbedo, sigma: saturate(diffuseRoughness) },
        { NoL: Math.max(NoL, 0), NoV, cosPhiDiff });
      diffuse = NoL > 0 ? f : [0, 0, 0];
      diffuseTimesNoL = diffuse.map(c => c * Math.max(NoL, 0));
    } else if (wrap > 0) {
      const w = clamp(wrap, 0, 1);
      const g = Math.max(0, (NoL + w) / ((1 + w) * (1 + w)));
      diffuseTimesNoL = diffuseAlbedo.map(c => c / PI * g);
      diffuse = NoL > 0 ? diffuseAlbedo.map(c => c / PI * g / NoL) : [0, 0, 0];
    } else if (NoL > 0) {
      diffuse = diffuseAlbedo.map(c => c / PI);
      diffuseTimesNoL = diffuse.map(c => c * NoL);
    }
  }

  let specular = [0, 0, 0], ms = [0, 0, 0], sheen = [0, 0, 0], coat = [0, 0, 0];
  if (NoL > 0 && NoV > 0) {
    let D, V;
    if (anisotropy !== 0) {
      // fail-closed:缺切线分量时旧默认 0 使 D 爆炸(探针白炉>1e8),不静默
      for (const k of ['ToH','BoH','ToV','BoV','ToL','BoL'])
        if (!Number.isFinite(geom[k])) throw new TypeError(`anisotropy requires geom.${k}`);
      const nH=geom.ToH**2+geom.BoH**2+NoH**2;
      if (Math.abs(nH-1)>0.05) throw new RangeError(`anisotropy H not unit: |H|^2=${nH}`);
      const [at, ab] = anisotropicAlphas(alpha, anisotropy);
      D = D_GGXAnisotropic(at, ab, NoH, geom.ToH ?? 0, geom.BoH ?? 0);
      V = V_SmithGGXAnisotropic(at, ab, geom.ToV ?? 0, geom.BoV ?? 0,
        geom.ToL ?? 0, geom.BoL ?? 0, NoV, NoL);
    } else {
      D = D_GGX(NoH, alpha);
      V = V_SmithGGXCorrelated(NoV, NoL, alpha);
    }
    // 金属边缘 F82(电介质走 Schlick;edgeColor 缺省退化 Schlick)
    const F = (f82 && m > 0 && edgeColor)
      ? metalF82(LoH, f0, edgeColor.map(saturate), 1)
        .map((c, i) => F_Schlick(LoH, f0Diel) * (1 - m) + c * m)
      : F_Schlick(LoH, f0);
    specular = F.map(c => D * V * c);
    // secondRoughness 双瓣(Filament):同 f0 不同 alpha 凸组合,不新增能量
    if (secondRoughness !== null && secondRoughnessWeight > 0) {
      const a2 = alphaFromPerceptual(secondRoughness);
      const lobe2 = D_GGX(NoH, a2) * V_SmithGGXCorrelated(NoV, NoL, a2);
      const w2 = saturate(secondRoughnessWeight);
      specular = specular.map((c, i) => c * (1 - w2) + lobe2 * F[i] * w2);
    }
    if (multiscatter) {
      ms = kullaContyMultiscatter({ alpha, muO: NoV, muI: NoL, f0 });
      if (secondRoughness !== null && secondRoughnessWeight > 0) {
        // 双瓣各自回收(只按主瓣 alpha 回收时粗第二瓣丢能,白炉 0.71)
        const w2 = saturate(secondRoughnessWeight);
        const ms2 = kullaContyMultiscatter(
          { alpha: alphaFromPerceptual(secondRoughness), muO: NoV, muI: NoL, f0 });
        ms = ms.map((c, i) => c * (1 - w2) + ms2[i] * w2);
      }
      // 电介质 ms 与 diffuse 分账防双扣:ms 只回收 specular 份额,
      // diffuse 已按 (1-E_spec) 让出界面份额,两账不重叠(规格 §2)。
    }
    if (sheenCol.some(c => c > 0)) {
      const Ds = D_Charlie(sheenRoughC*sheenRoughC, NoH), Vs = V_Neubelt(NoV, NoL);
      sheen = sheenCol.map(c => Ds * Vs * c / Math.max(1, sheenDirectionalAlbedo(sheenRoughC, NoV))); // Charlie+Neubelt 掠射E>1,统一核归一守恒(Filament原样超能登记)
    }
    if (clearCoat > 0) {
      const alphaCC = alphaFromPerceptual(clearCoatRoughness);
      const Fc = F_Schlick(LoH, ((coatIor - 1) / (coatIor + 1)) ** 2);
      const lobe = saturate(clearCoat) * D_GGX(NoH, alphaCC) * V_Kelemen(LoH) * Fc;
      coat = [lobe, lobe, lobe];
    }
  }
  // 层衰减:sheen 双程 E 账;coat 双程 E 账 + 吸收 T^(路径) + 变暗 Delta。
  // coat 吸收/变暗只乘 base+sheen(穿 coat 的光),coat 高光本身不染色。
  if (sheenCol.some(c => c > 0)) {
    const Ev = sheenDirectionalAlbedo(sheenRoughC, NoV);
    const El = sheenDirectionalAlbedo(sheenRoughC, Math.max(NoL, 0));
    const att = sheenCol.map(c => 1 - c * Math.min(Ev,1)); // 单侧账,双程叠加白炉漏6-19%
    diffuse = diffuse.map((c, i) => c * att[i]);
    diffuseTimesNoL = diffuseTimesNoL.map((c, i) => c * att[i]);
    specular = specular.map((c, i) => c * att[i]);
    ms = ms.map((c, i) => c * att[i]);
  }
  if (clearCoat > 0) {
    const w = saturate(clearCoat);
    const attE = 1 - w * clearcoatDirectionalAlbedo(clearCoatRoughness, NoV); // 单侧
    const absorb = coatAbsorption(coatColor.map(saturate),
      Math.max(NoL, 1e-3), Math.max(NoV, 1e-3), coatIor);
    let delta = [1, 1, 1];
    if (coatDarkeningOn) {
      const rb = effectiveBaseRoughness({
        roughness: perceptualRoughness, metalness: m, specularIorRatio: 1.5 });
      delta = modulatedDarkeningFactor(
        coatDarkeningFactor({ baseAlbedo: base, coatIorRatio: coatIor, muO: NoV, baseRoughness: rb }),
        w, coatDarkening);
    }
    const att = absorb.map((c, i) => attE * (1 - w + w * c) * delta[i]);
    diffuse = diffuse.map((c, i) => c * att[i]);
    diffuseTimesNoL = diffuseTimesNoL.map((c, i) => c * att[i]);
    specular = specular.map((c, i) => c * att[i]);
    ms = ms.map((c, i) => c * att[i]);
    sheen = sheen.map((c, i) => c * att[i]);
  }
  const total = diffuse.map((c, i) => c + specular[i] + ms[i] + sheen[i] + coat[i]);
  // 漫透射出射(背光侧,已含 -NoL 因子,不进反射 total;联合白炉单测)
  const dtColor = (diffuseTransmissionColor ?? [1,1,1]).map(saturate);
  const diffuseTransmissionOut = dtColor.map(c =>
    dt * c * (1 - m) * Math.max(0, -NoL) / PI);
  return { diffuse, specular, multiscatter: ms, sheen, clearcoat: coat, total, diffuseTimesNoL, diffuseTransmissionOut };
}

// ---- 材质配方纪律审计(灵活运用门) ----
// 判据来源:Filament 参数语义 + OpenPBR 分账 + 本包目录标定纪律。
// 返回 issues 数组(空=过);不改参数,只报病名与修法方向。
export function materialRecipeAudit(p = {}) {
  const issues = [];
  const m = p.metallic ?? 0, r = p.perceptualRoughness ?? p.roughness ?? 0.5;
  const base = p.baseColor ?? [0.5, 0.5, 0.5];
  if (m > 0.05 && m < 0.95 && !p.metalnessMask)
    issues.push('metallic 半值无掩码:金属度是二值语义(导体/电介质),半值只许出现在掩码过渡像素');
  if (base.some(c => c > 0.95) && m === 0)
    issues.push('电介质 albedo>0.95:自然材料上限约 0.9(雪/白漆),先查曝光别靠 albedo 补亮');
  if (base.some(c => c < 0.02) && m === 0 && !(p.sheenColor ?? []).some(c => c > 0))
    issues.push('电介质 albedo<0.02 且无 sheen:形体会被吃掉,黑材质靠掠射瓣读形(丝绒/橡胶)');
  if (r < 0.089) issues.push('roughness<0.089:低于 Filament 下限,高光别名且 D 峰值爆炸');
  if (m === 1 && r > 0.6 && p.multiscatter === false)
    issues.push('粗糙金属关多重散射:白炉只剩三至五成,必发灰');
  if ((p.clearCoat ?? 0) > 0 && Math.abs(r - (p.clearCoatRoughness ?? 0)) < 0.05)
    issues.push('coat 与 base 粗糙度几乎相同:双层拉不开层次,等于单层加亮(车漆要粗底+镜面罩)');
  if ((p.sheenColor ?? []).some(c => c > 0) && base.every(c => c > 0.5))
    issues.push('sheen 叠亮底:丝绒做法是底近黑、颜色放 sheen 层,亮底+sheen 只会洗白');
  if ((p.diffuseRoughness ?? 0) > 0 && r < 0.3)
    issues.push('EON sigma>0 配光滑 specular:粗糙粉体漫反射与镜面高光矛盾,查题材(雪/沙/石膏才开)');
  if (p.edgeColor && m === 0)
    issues.push('edgeColor(F82)只对金属有义:电介质 specular_color 是首次反射染色,别混账');
  if ((p.anisotropy ?? 0) !== 0 && !p.tangentField)
    issues.push('anisotropy 无 tangentField 声明:拉丝方向场不对高光全废,先声明切线来源');
  return issues;
}

// ---- env 内容诊断 @bound ----
// 原理:split-sum 只搬运 env 形状,env 无可读高光形状时金属/车漆必塑料,
// 与 BRDF 无关。输入 env 亮度样本(线性),输出动态范围/高光份额/方向集中度。
export function envContentDiagnosis(samples) {
  if (!Array.isArray(samples) || samples.length < 16) throw new TypeError('env samples >=16');
  const lum = samples.map(s => Array.isArray(s) ? 0.2126*s[0]+0.7152*s[1]+0.0722*s[2] : s);
  if (lum.some(x => !Number.isFinite(x) || x < 0)) throw new TypeError('env luminance finite >=0');
  const sorted=[...lum].sort((a,b)=>a-b), mean=lum.reduce((a,b)=>a+b,0)/lum.length;
  const p50=sorted[Math.floor(.5*(sorted.length-1))], p99=sorted[Math.floor(.99*(sorted.length-1))], max=sorted.at(-1);
  const topShare=lum.filter(x=>x>4*Math.max(p50,1e-9)).length/lum.length;
  const issues=[];
  if (max/Math.max(p50,1e-9)<8) issues.push('env 动态范围<8:1:无可读高光形状,金属/车漆会塑料,加窗/柔光条/太阳盘');
  if (topShare===0) issues.push('env 无 >4x 中位亮区:高光无形状可反射');
  if (topShare>0.25) issues.push('env 亮区>25%:近均匀亮,反射读不出方向');
  return {mean,p50,p99,max,dynamicRange:max/Math.max(p50,1e-9),highlightShare:topShare,issues};
}
// ---- bent normal diffuse IBL @approx ----
// 凹处不该整体变暗,而应改采未遮挡方向的天光。visibility 决定锥宽:
// ao=1 沿 N 采;ao 低时沿 bent 方向采且能量按 ao 缩放(不双扣)。
export function bentNormalDiffuseIBL({normal,bentNormal,ao,envIrradiance}) {
  const norm=v=>{const l=Math.hypot(...v);if(!(l>0))throw new TypeError('zero normal');return v.map(x=>x/l)};
  const N=norm(normal),B=norm(bentNormal),a=saturate(finite('ao',ao));
  if (typeof envIrradiance!=='function') throw new TypeError('envIrradiance fn required');
  const dir=norm(N.map((x,i)=>x*a+B[i]*(1-a)));
  const irr=envIrradiance(dir);
  return {direction:dir,irradiance:irr.map(c=>c*a),ao:a,
    signature:'ao 低时采样方向偏向 bent 且能量只按 ao 缩一次;整体乘 ao 沿 N 采是旧病'};
}
// ---- 灵活选瓣审计 @bound ----
// 题材->必开瓣与 bypass 签名;关瓣无签名变化=没生效先查接线。
export const LOBE_SELECTION = Object.freeze({
  roughMetal:{require:['multiscatter'],signature:'关 ms 粗糙端发灰白炉<0.6'},
  carPaint:{require:['clearCoat','coatDarkening','envStripes'],signature:'关变暗 base 变浅;无 env 条纹倒影无形状'},
  powder:{require:['eon'],signature:'关 EON 掠射不回升'},
  velvet:{require:['sheen'],signature:'关 sheen rim 消失'},
  brushedMetal:{require:['anisotropy','tangentField'],signature:'转切线高光带跟着转'},
  copperCloseup:{require:['f82'],signature:'关 F82 82deg 凹陷消失'},
  leaf:{require:['diffuseTransmission'],signature:'关透射背光死黑'},
  patina:{require:['secondRoughness'],signature:'关第二瓣雾面高光消失'},
});
export function lobeSelectionAudit(subject,enabled={}) {
  const row=LOBE_SELECTION[subject]; if(!row) throw new RangeError(`unknown subject ${subject}`);
  const missing=row.require.filter(k=>!enabled[k]);
  return {subject,missing,signature:row.signature,pass:missing.length===0};
}
