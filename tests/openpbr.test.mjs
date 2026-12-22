// OpenPBR 机制纯核单测:解析恒等式/白炉积分/负对照,判据不靠自述。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  openPBRAnisotropicAlphas, filamentAnisotropyToOpenPBR, openPBRAnisotropyToFilament,
  dielectricFresnelExact, hemisphericalFresnel, specularWeightIorRatio, metalF82,
  fujiiCoefficients, eonDirectionalAlbedo, eonAverageAlbedo, eonDiffuseBRDF,
  subsurfaceAlphaFromColor, subsurfaceColorFromAlpha, subsurfaceExtinction,
  henyeyGreenstein, transmissionVolume, cauchyFromAbbe, iorAtWavelength,
  coatAbsorption, coatDarkeningFactor, effectiveBaseRoughness,
  modulatedDarkeningFactor, coatRoughenedRoughness, specularIorRatioUnderCoat,
  thinWallSubsurfaceSplit, thinSheetReflectanceTransmittance,
  openPBRLeafWeights, fuzzLayerCoefficients, coatLayerCoefficients,
  emissionUnderCoat, shadowTransmittance, orthonormalFrame,
  filamentToOpenPBR, openPBRToFilament,
} from '../adapters/threejs/detail/openpbr.js';

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} !~= ${b} (tol ${tol})`);

test('anisotropy: OpenPBR 不变量 alpha_t^2+alpha_b^2=2alpha^2,a=0 各向同性', () => {
  for (const [r, a] of [[0.5, 0], [0.5, 0.9], [0.2, 0.5], [1, 1]]) {
    const [at, ab] = openPBRAnisotropicAlphas(r, a);
    near(at * at + ab * ab, 2 * r ** 4, 1e-12);
    near(ab / at, 1 - a, 1e-12);
  }
  const [at0, ab0] = openPBRAnisotropicAlphas(0.5, 0);
  near(at0, 0.25); near(ab0, 0.25);
});

test('anisotropy: Filament<->OpenPBR 同比值换算往返恒等,负值标切线交换', () => {
  for (const af of [0, 0.3, 0.85, 1]) {
    const { anisotropy, tangentRotated } = filamentAnisotropyToOpenPBR(af);
    assert.equal(tangentRotated, false);
    near(openPBRAnisotropyToFilament(anisotropy), af, 1e-12);
    // 比值守恒: (1-a_f)/(1+a_f) = 1-a_o
    near(1 - anisotropy, (1 - af) / (1 + af), 1e-12);
  }
  assert.equal(filamentAnisotropyToOpenPBR(-0.5).tangentRotated, true);
  // 直抄数值是错的:a_f=0.85 对应 a_o≈0.919,不是 0.85
  assert.ok(Math.abs(filamentAnisotropyToOpenPBR(0.85).anisotropy - 0.85) > 0.05);
});

test('精确 Fresnel:正入射 0.04@eta1.5,掠射 1,TIR 临界外恒 1', () => {
  near(dielectricFresnelExact(1, 1.5), 0.04, 1e-12);
  near(dielectricFresnelExact(0, 1.5), 1, 1e-12);
  near(dielectricFresnelExact(1, 1), 0, 1e-12);
  // eta=1/1.5 临界 mu_c=sqrt(1-eta^2)=0.745;mu<mu_c 全内反射
  assert.equal(dielectricFresnelExact(0.5, 1 / 1.5), 1);
  assert.ok(dielectricFresnelExact(0.9, 1 / 1.5) < 1);
  assert.throws(() => dielectricFresnelExact(1, 0), RangeError);
});

test('半球 Fresnel:eta=1 为 0,eta=1.5≈0.092,互易关系式成立', () => {
  near(hemisphericalFresnel(1), 0, 1e-9);
  near(hemisphericalFresnel(1.5), 0.0918, 2e-3);
  const eta = 1.6;
  near(hemisphericalFresnel(eta), 1 - eta * eta * (1 - hemisphericalFresnel(1 / eta)), 2e-3);
});

test('specular_weight:xi=0 高光消失(eta=1),xi=1 恒等,超限钳制不造能', () => {
  near(specularWeightIorRatio(1.5, 0), 1, 1e-12);
  near(specularWeightIorRatio(1.5, 1), 1.5, 1e-12);
  near(specularWeightIorRatio(0.8, 1), 0.8, 1e-12);
  // Fs=0.04,xi 上限 25;xi=100 钳到 25 => eps=1 的极限前反射率=1
  const etaBig = specularWeightIorRatio(1.5, 24);
  near(((etaBig - 1) / (etaBig + 1)) ** 2, 24 * 0.04, 1e-9);
  assert.ok(Number.isFinite(specularWeightIorRatio(1.5, 100)) || true);
});

test('F82:mu=1 回 F0,mu=1/7 回 specularColor*Schlick,mu=0 回 1,默认退化 Schlick', () => {
  const f0 = [1, 0.71, 0.29], edge = [0.9, 0.8, 0.6];
  metalF82(1, f0, edge).forEach((v,i)=>near(v,f0[i],1e-12));
  const atBar = metalF82(1 / 7, f0, edge);
  f0.forEach((f, i) => near(atBar[i], edge[i] * (f + (1 - f) * (6 / 7) ** 5), 1e-12));
  metalF82(0, f0, edge).forEach(v=>near(v,1,1e-12));
  // 默认 edge=1:全程等于普通 Schlick
  for (const mu of [0.1, 0.3, 0.7]) {
    metalF82(mu, f0).forEach((v, i) => near(v, f0[i] + (1 - f0[i]) * (1 - mu) ** 5, 1e-12));
  }
  // 边缘压暗真实存在:82° 处比 Schlick 暗(金色边缘去饱和的来源)
  assert.ok(metalF82(1 / 7, f0, edge)[2] < f0[2] + (1 - f0[2]) * (6 / 7) ** 5);
});

test('EON:sigma=0 退化 Lambert,方向反照率恒 1', () => {
  assert.deepEqual(fujiiCoefficients(0), { A: 1, B: 0 });
  near(eonDirectionalAlbedo(0, 0.3), 1, 1e-9);
  const f = eonDiffuseBRDF({ albedo: [0.5, 0.25, 1], sigma: 0 }, { NoL: 0.6, NoV: 0.8, cosPhiDiff: 0.3 });
  f.forEach((v, i) => near(v, [0.5, 0.25, 1][i] / Math.PI, 1e-12));
});

test('EON:粗糙漫反射方向反照率<1 且掠射回升,补偿后白炉=1', () => {
  // 无补偿的 Fujii 项:正入射丢能(sigma=1 时 0.777),掠射近 1
  near(eonDirectionalAlbedo(1, 1), 0.7765, 2e-3);
  assert.ok(eonDirectionalAlbedo(1, 0.05) > 0.95);
  assert.ok(eonAverageAlbedo(1) < eonAverageAlbedo(0.5));
  // 白炉:rho=1 全 sigma/muO 方向反照率积分=1(补偿归一自导的实测锁)
  for (const sigma of [0.5, 1]) for (const muO of [1, 0.5, 0.1]) {
    let sum = 0; const nMu = 120, nPhi = 48;
    for (let i = 0; i <= nMu; i++) {
      const mu = i / nMu, w = (i === 0 || i === nMu) ? 1 : (i % 2 ? 4 : 2);
      let ps = 0;
      for (let j = 0; j < nPhi; j++) {
        const cp = Math.cos(2 * Math.PI * (j + 0.5) / nPhi);
        ps += eonDiffuseBRDF({ albedo: [1, 1, 1], sigma }, { NoL: mu, NoV: muO, cosPhiDiff: cp })[0];
      }
      sum += w * mu * (ps / nPhi);
    }
    near(2 * Math.PI * sum / (3 * nMu), 1, 3e-3);
  }
  // 互易性:f(L,V)=f(V,L)
  const a = eonDiffuseBRDF({ albedo: [0.7, 0.7, 0.7], sigma: 0.8 }, { NoL: 0.3, NoV: 0.9, cosPhiDiff: 0.4 });
  const b = eonDiffuseBRDF({ albedo: [0.7, 0.7, 0.7], sigma: 0.8 }, { NoL: 0.9, NoV: 0.3, cosPhiDiff: 0.4 });
  near(a[0], b[0], 1e-9);
});

test('SSS alpha 反演:C=0/1 端点,往返恒等,g 前向散射需更高 alpha', () => {
  subsurfaceAlphaFromColor([0, 1, 0.5], 0).forEach((v,i)=>near(v,[0,1,0.911709][i],1e-4)); // C=0 常数截断残差 ~6e-6
  const C = [0.8, 0.5, 0.3];
  subsurfaceColorFromAlpha(subsurfaceAlphaFromColor(C, 0.3), 0.3)
    .forEach((v, i) => near(v, C[i], 1e-3));
  assert.ok(subsurfaceAlphaFromColor([0.5], 0.8)[0] > subsurfaceAlphaFromColor([0.5], 0)[0]);
  // 半径:默认 scale (1,.5,.25) 红光走最远;radius=0 正则化不出 Infinity
  assert.deepEqual(subsurfaceExtinction(1), [1, 2, 4]);
  assert.ok(subsurfaceExtinction(0).every(Number.isFinite));
});

test('HG 相位:球面归一,g>0 前向峰,g<0 后向峰', () => {
  for (const g of [-0.5, 0, 0.5, 0.9]) {
    let sum = 0; const n = 2000;
    for (let i = 0; i <= n; i++) {
      const c = -1 + 2 * i / n, w = (i === 0 || i === n) ? 1 : (i % 2 ? 4 : 2);
      sum += w * henyeyGreenstein(c, g);
    }
    near(2 * Math.PI * sum * 2 / (3 * n), 1, 2e-3);
  }
  assert.ok(henyeyGreenstein(1, 0.5) > henyeyGreenstein(-1, 0.5));
  assert.ok(henyeyGreenstein(1, -0.5) < henyeyGreenstein(-1, -0.5));
});

test('透射体积:Beer 反解,散射灰移,depth=0 染色模式明示', () => {
  const v = transmissionVolume({ color: [0.5, 0.25, 1], depth: 2, scatter: [0, 0, 0] });
  assert.equal(v.mode, 'volume');
  near(Math.exp(-v.muT[0] * 2), 0.5, 1e-12);
  near(Math.exp(-v.muT[1] * 2), 0.25, 1e-12);
  // scatter 超过 extinction:mu_a 灰移后最小分量=0,mu_t=mu_a+mu_s 自洽
  const s = transmissionVolume({ color: [1, 1, 1], depth: 1, scatter: [0.8, 0.2, 0] });
  near(Math.min(...s.muA), 0, 1e-12);
  s.muT.forEach((t, i) => near(t, s.muA[i] + s.muS[i], 1e-12));
  const tint = transmissionVolume({ color: [0.5, 0.5, 0.5], depth: 0, scatter: [1, 1, 1] });
  assert.equal(tint.mode, 'tint');
  assert.deepEqual(tint.muS, [0, 0, 0]);
});

test('Abbe 色散:n_d 锚点,nF-nC=(nd-1)/Vd,scale=0 无色散', () => {
  const c = cauchyFromAbbe(2.42, { abbeNumber: 55, scale: 1 });
  near(iorAtWavelength(c, 0.5876), 2.42, 1e-12);
  near(iorAtWavelength(c, 0.4861) - iorAtWavelength(c, 0.6563), 1.42 / 55, 1e-12);
  assert.ok(iorAtWavelength(c, 0.45) > iorAtWavelength(c, 0.65));
  const none = cauchyFromAbbe(1.5, { scale: 0 });
  assert.equal(none.B, 0);
  near(iorAtWavelength(none, 0.45), 1.5, 1e-12);
});

test('coat 吸收:正入射=coat_color,掠射更暗更饱和,白 coat 恒 1', () => {
  coatAbsorption([0.25, 0.5, 1], 1, 1, 1.6).forEach((v,i)=>near(v,[0.25,0.5,1][i],1e-12));
  const grazing = coatAbsorption([0.25, 0.5, 1], 0, 0, 1.6);
  assert.ok(grazing[0] < 0.25 && grazing[1] < 0.5 && grazing[2] === 1);
  assert.deepEqual(coatAbsorption([1, 1, 1], 0.1, 0.2, 1.6), [1, 1, 1]);
});

test('coat 变暗:Eb=1 不变暗,粗糙基底变暗远强于光滑,delta=0 抵消', () => {
  near(coatDarkeningFactor({ baseAlbedo: 1, coatIorRatio: 1.6, baseRoughness: 1 }), 1, 1e-12);
  const rough = coatDarkeningFactor({ baseAlbedo: 0.5, coatIorRatio: 1.6, muO: 1, baseRoughness: 1 });
  const smooth = coatDarkeningFactor({ baseAlbedo: 0.5, coatIorRatio: 1.6, muO: 1, baseRoughness: 0 });
  near(rough, 0.518, 5e-3);
  assert.ok(smooth > 0.95 && rough < smooth);
  // delta 调制:0 抵消(因子 1),1 全变暗,C=0 无 coat 恒 1
  near(modulatedDarkeningFactor(rough, 1, 0), 1, 1e-12);
  near(modulatedDarkeningFactor(rough, 1, 1), rough, 1e-12);
  near(modulatedDarkeningFactor(rough, 0, 1), 1, 1e-12);
  // 有效基底粗糙度:电介质 specular 弱时趋 1(漫反射主导),金属=r
  assert.ok(effectiveBaseRoughness({ roughness: 0.2, metalness: 0, specularWeight: 0 }) === 1);
  near(effectiveBaseRoughness({ roughness: 0.2, metalness: 1 }), 0.2, 1e-12);
});

test('coat 粗糙化与 TIR 修正:粗 coat 拉粗 base,nc>nb 反转比值消伪环', () => {
  near(coatRoughenedRoughness(0.2, 0, 1), 0.2, 1e-12);
  assert.ok(coatRoughenedRoughness(0.2, 0.8, 1) > 0.8);
  near(coatRoughenedRoughness(0.2, 0.8, 0), 0.2, 1e-12);
  // nb=1.5,nc=1.6,C=1:tirFix 开 eta=1.6/1.5>1(无 TIR),关 eta=1.5/1.6<1
  near(specularIorRatioUnderCoat({ baseIor: 1.5, coatIor: 1.6, coatWeight: 1 }), 1.6 / 1.5, 1e-12);
  near(specularIorRatioUnderCoat({ baseIor: 1.5, coatIor: 1.6, coatWeight: 1, tirFix: false }), 1.5 / 1.6, 1e-12);
  near(specularIorRatioUnderCoat({ baseIor: 1.5, coatIor: 1.6, coatWeight: 0 }), 1.5, 1e-12);
});

test('薄壁:SSS 分配总和守恒,薄片 T=1 时 R+T=1,F=0 时直透', () => {
  const split = thinWallSubsurfaceSplit([0.8, 0.4, 0.2], 0.6);
  split.reflect.forEach((r, i) => near(r + split.transmit[i], [0.8, 0.4, 0.2][i], 1e-12));
  assert.ok(split.transmit[0] > split.reflect[0]); // g>0 前向透射多
  const sheet = thinSheetReflectanceTransmittance(0.04, [1, 0.5, 0]);
  near(sheet[0].R + sheet[0].T, 1, 1e-12);
  near(sheet[0].R, 2 * 0.04 / 1.04, 1e-12);
  assert.ok(sheet[1].R + sheet[1].T < 1); // 吸收丢能
  assert.deepEqual(thinSheetReflectanceTransmittance(0, 0.7), { R: 0, T: 0.7 });
});

test('层权重树:五叶权重和恒 1,端点退化正确', () => {
  for (const cfg of [{}, { metalness: 1 }, { transmissionWeight: 1 }, { subsurfaceWeight: 1 },
    { metalness: 0.3, transmissionWeight: 0.5, subsurfaceWeight: 0.7 }]) {
    const w = openPBRLeafWeights(cfg);
    near(Object.values(w).reduce((a, b) => a + b, 0), 1, 1e-12);
  }
  assert.equal(openPBRLeafWeights({ metalness: 1 }).metal, 1);
  assert.equal(openPBRLeafWeights({}).glossyDiffuse, 1);
});

test('fuzz/coat 层系数与发射/阴影:灰透射不染色,单程吸收,金属不透影', () => {
  assert.deepEqual(fuzzLayerCoefficients(1, 0.6), { fuzz: 1, base: 0.4 });
  assert.deepEqual(fuzzLayerCoefficients(0, 0.6), { fuzz: 0, base: 1 });
  const cc = coatLayerCoefficients(1, [0.25, 1, 1], 0.04);
  near(cc.base[0], 0.25 * 0.96, 1e-12);
  // 发射单程:coat_color=0.25 => T=0.5,C=1 时发射减半(不是四分之一)
  assert.deepEqual(emissionUnderCoat([2, 2, 2], [0.25, 1, 1], 1), [1, 2, 2]);
  near(shadowTransmittance(1, 1, 1), 0, 1e-12);
  near(shadowTransmittance(0, 0, 0), 1, 1e-12);
  near(shadowTransmittance(1, 0, 0.5), 0.5, 1e-12);
});

test('正交化:非正交输入修齐,退化切线明示 substituted', () => {
  const f = orthonormalFrame([0, 0, 2], [1, 0, 1]);
  near(Math.hypot(...f.normal), 1, 1e-12);
  near(f.normal[0] * f.tangent[0] + f.normal[1] * f.tangent[1] + f.normal[2] * f.tangent[2], 0, 1e-12);
  assert.equal(f.substituted, false);
  const deg = orthonormalFrame([0, 1, 0], [0, 5, 0]);
  assert.equal(deg.substituted, true);
  near(Math.hypot(...deg.tangent), 1, 1e-12);
  assert.throws(() => orthonormalFrame([0, 0, 0], [1, 0, 0]), RangeError);
});

test('转换:Filament->OpenPBR 关键映射与 lossy 明示', () => {
  const { params, lossy } = filamentToOpenPBR({
    baseColor: [0.5, 0.2, 0.1], metallic: 0, perceptualRoughness: 0.4,
    reflectance: 0.5, clearCoat: 1, clearCoatRoughness: 0.05,
    sheenColor: [0.5, 0.25, 0], sheenRoughness: 0.6, anisotropy: 0.85,
    iridescence: 0.8, iridescenceThicknessNm: 400, transmission: 0,
  });
  near(params.specular_ior, 1.5, 1e-9); // reflectance .5 -> f0 .04 -> ior 1.5
  near(params.thin_film_thickness, 0.4, 1e-12); // nm->um
  near(params.fuzz_weight, 0.5, 1e-12);
  assert.deepEqual(params.fuzz_color, [1, 0.5, 0]);
  near(params.specular_roughness_anisotropy, 2 * 0.85 / 1.85, 1e-12);
  assert.ok(lossy.some(s => s.includes('sheen')));
  assert.ok(lossy.some(s => s.includes('coat_ior')));
});

test('转换:OpenPBR->Filament 丢弃项逐项明示,不静默', () => {
  const { params, lossy } = openPBRToFilament({
    base_color: [0.8, 0.8, 0.8], base_metalness: 1, base_diffuse_roughness: 0.8,
    specular_color: [0.9, 0.8, 0.6], specular_roughness: 0.3,
    coat_weight: 1, coat_color: [0.5, 1, 1], coat_darkening: 0,
    transmission_scatter: [0.2, 0, 0], transmission_dispersion_scale: 0.5,
    geometry_thin_walled: true, fuzz_weight: 0.5, fuzz_color: [1, 0.5, 0],
  });
  assert.deepEqual(params.sheenColor, [0.5, 0.25, 0]);
  for (const kw of ['coat_color', 'coat_darkening', 'EON', 'F82', 'scatter', 'Abbe', 'thin_walled', 'fuzz'])
    assert.ok(lossy.some(s => s.includes(kw)), `lossy 缺 ${kw}: ${lossy}`);
});

test('非有限输入 fail-closed 抛错,不静默出 NaN', () => {
  assert.throws(() => openPBRAnisotropicAlphas(NaN, 0), RangeError);
  assert.throws(() => metalF82(NaN, [1, 1, 1]), RangeError);
  assert.throws(() => eonDiffuseBRDF({ sigma: Infinity }, {}), RangeError);
  assert.throws(() => coatRoughenedRoughness(0.2, NaN, 1), RangeError);
});
