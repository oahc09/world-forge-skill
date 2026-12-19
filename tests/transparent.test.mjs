// transparent-system 纯函数核单测(零依赖 node)
import assert from 'node:assert';
import { MEDIA_PRESETS, f0FromIOR, fresnelSchlick, fresnelExact,
  criticalAngleDeg, brewsterAngleDeg, refractDir, plateShift, pathLength,
  iorAt, abbeFromCauchy, prismDeviation, prismMinDeviation,
  prismMinIncidence, thinFilmRGB, wavelengthToRGB, beerTransmittance,
  attenuationPair, prismFanPaths }
  from '../adapters/threejs/systems/transparent-system.js';

let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const near = (a, b, e, m) => ok(Math.abs(a - b) < e, `${m}: ${a} vs ${b}`);

// F0 查表(spec 2.2): 水 0.020 / 玻璃 0.043 / 钻石 0.172
near(f0FromIOR(1.333), 0.020, 0.001, 'F0 water');
near(f0FromIOR(1.52), 0.043, 0.001, 'F0 glass');
near(f0FromIOR(2.417), 0.172, 0.002, 'F0 diamond');
// Fresnel 精确式: 正入射=F0, 掠射→1, Brewster 处 rp=0 故 F<F0 量级
near(fresnelExact(1, 1, 1.52), f0FromIOR(1.52), 1e-9, 'exact normal=F0');
ok(fresnelExact(0.02, 1, 1.52) > 0.85, 'exact grazing'); // 精确式≈0.89, Schlick 高估≈0.91
const cosB = Math.cos(brewsterAngleDeg(1, 1.52) * Math.PI / 180);
near(brewsterAngleDeg(1, 1.52), 56.7, 0.2, 'brewster glass');
near(fresnelExact(cosB, 1, 1.52), 0.079, 0.005, 'brewster F=rs/2 (rp=0)');
// Schlick 与精确式同量级单调
ok(fresnelSchlick(1, 0.043) === 0.043 && fresnelSchlick(0, 0.043) === 1, 'schlick ends');
ok(Math.abs(fresnelSchlick(0.5, 0.043) - fresnelExact(0.5, 1, 1.52)) < 0.02, 'schlick~exact');
// TIR 临界角: 玻璃 41.1 / 水 48.6 / 钻石 24.4; 光疏→光密无
near(criticalAngleDeg(1.52), 41.1, 0.2, 'critical glass');
near(criticalAngleDeg(1.333), 48.6, 0.2, 'critical water');
near(criticalAngleDeg(2.417), 24.4, 0.2, 'critical diamond');
ok(criticalAngleDeg(1, 1.52) === null, 'no TIR entering');
// Snell 矢量: 正入射不弯折; 45° 入玻璃折射角 asin(sin45/1.52)=27.7°
// 玻璃内 50°>临界角 ⇒ null(TIR)
const d0 = refractDir([0, -1, 0], [0, 1, 0], 1 / 1.52);
near(d0[1], -1, 1e-9, 'snell normal straight');
const s45 = Math.SQRT1_2;
const d1 = refractDir([s45, -s45, 0], [0, 1, 0], 1 / 1.52);
near(Math.asin(d1[0]) * 180 / Math.PI, 27.7, 0.2, 'snell 45deg');
near(Math.hypot(...d1), 1, 1e-9, 'snell unit');
ok(refractDir([Math.sin(0.87), -Math.cos(0.87), 0], [0, 1, 0], 1.52) === null, 'snell TIR null');
// 平行平板: 正入射零位移, 斜入射位移>0 且<板厚
ok(plateShift(0.004, 0, 1.52) === 0, 'plate normal');
ok(plateShift(0.004, 45, 1.52) > 0.001 && plateShift(0.004, 45, 1.52) < 0.004, 'plate shift');
// 路径: 俯视=厚度, 掠射更长
near(pathLength(0.003, 1, 1.52), 0.003, 1e-9, 'path normal');
ok(pathLength(0.003, 0.2, 1.52) > 0.0038, 'path grazing longer');
// Cauchy: 蓝 n>红 n; nd 锚点; Abbe 反算与预设同量级(±25%)
for (const key of ['crownGlass', 'flintGlass', 'diamond', 'water']) {
  const p = MEDIA_PRESETS[key];
  ok(iorAt(p, 450) > iorAt(p, 587.6) && iorAt(p, 587.6) > iorAt(p, 650), `cauchy order ${key}`);
  near(iorAt(p, 587.6), p.ior, 1e-9, `cauchy anchor ${key}`);
  ok(Math.abs(abbeFromCauchy(p) / p.abbe - 1) < 0.25, `abbe consistent ${key}: ${abbeFromCauchy(p)} vs ${p.abbe}`);
}
// 火石色散强于冕牌: Δn(450-650) 至少 2.5 倍
const dn = p => iorAt(p, 450) - iorAt(p, 650);
ok(dn(MEDIA_PRESETS.flintGlass) > dn(MEDIA_PRESETS.crownGlass) * 2.5, 'flint dispersion');
// 棱镜最小偏向(spec 3.2): 冕牌 38.9 / 火石 59.4; 最小偏向入射对称
near(prismMinDeviation(60, 1.517), 38.9, 0.3, 'prism crown dmin');
near(prismMinDeviation(60, 1.728), 59.4, 0.3, 'prism flint dmin');
const dev = prismDeviation(60, prismMinIncidence(60, 1.728), 1.728);
near(dev.deviationDeg, prismMinDeviation(60, 1.728), 0.05, 'prism min symmetric');
// 水平入射等边火石棱镜第二面 TIR ⇒ null(经典陷阱)
ok(prismDeviation(60, 30, 1.728) === null, 'prism TIR trap');
// 光谱顺序: 紫偏向>红偏向, 扇张角火石>冕牌
const fan = p => prismDeviation(60, prismMinIncidence(60, p.ior), iorAt(p, 405)).deviationDeg
               - prismDeviation(60, prismMinIncidence(60, p.ior), iorAt(p, 650)).deviationDeg;
ok(fan(MEDIA_PRESETS.flintGlass) > 1.5, `flint fan deg ${fan(MEDIA_PRESETS.flintGlass)}`);
ok(fan(MEDIA_PRESETS.flintGlass) > fan(MEDIA_PRESETS.crownGlass) * 2, 'fan flint>crown');
// 解析光线扇: 8 波长全出射, 出射角紫<红(朝底边弯更多), 路径 4 点
const { paths } = prismFanPaths({ size: 1.4, preset: 'flintGlass', incidenceDirDeg: 28 });
ok(paths.length === 8, `fan paths ${paths.length}`);
ok(paths.every(p => p.points.length === 4), 'fan points');
const byLam = [...paths].sort((a, b) => a.lambda - b.lambda);
ok(byLam[0].exitDirDeg < byLam[byLam.length - 1].exitDirDeg, 'violet bends more');
// Beer: 厚更暗; 绿玻璃绿通道透射最高; 衰减对反算 sigma
const T = beerTransmittance(MEDIA_PRESETS.greenGlass.sigma, 0.05);
ok(T[1] > T[0] && T[1] > T[2], 'green glass transmits green');
ok(beerTransmittance([1, 1, 1], 0).every(v => v === 1), 'beer zero');
const att = attenuationPair(MEDIA_PRESETS.amberGlass.sigma, 0.1);
att.color.forEach((c, i) =>
  near(-Math.log(c) / att.distance, MEDIA_PRESETS.amberGlass.sigma[i] * 0.1, 1e-9, 'attenuation roundtrip'));
// 薄膜: 膜厚变化色相流动(某通道权重显著变化), 权重∈[0,1]
const f1 = thinFilmRGB(300), f2 = thinFilmRGB(450);
ok(f1.every(v => v >= 0 && v <= 1) && f1.some((v, i) => Math.abs(v - f2[i]) > 0.3), 'thin film flows');
// 波长色: 红端红主导, 蓝端蓝主导
ok(wavelengthToRGB(650)[0] > 0.9 && wavelengthToRGB(470)[2] > 0.9, 'wavelength rgb');
console.log(`transparent.test PASS ${n}/${n}`);
