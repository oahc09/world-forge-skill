// filament-brdf 纯核单测:解析值 / 不变量 / 负对照(AGENTS 口径)
// furnace 代表参数与数值表见末尾 console.log;掠射光滑电介质超能为
// Filament diffuse 不衰减的模型近似(文件头诚实边界),不进 <=1.05 门。
import { test } from 'node:test'; import assert from 'node:assert';
import {
  PERCEPTUAL_ROUGHNESS_MIN, clampPerceptualRoughness, alphaFromPerceptual,
  f0FromReflectance, reflectanceFromF0, f0FromIor, iorFromF0, anisotropicAlphas,
  F_Schlick, D_GGX, V_SmithGGXCorrelated, V_Kelemen,
  D_GGXAnisotropic, V_SmithGGXAnisotropic, D_Charlie, V_Neubelt,
  diffuseLambert, wrapDiffuse, thinFilmFresnelRGB, cauchyIor, beerLambert,
  burleyProfile, hairDualLobe, evaluateFilamentBRDF, furnaceIntegral,
  sheenDirectionalAlbedo, clearcoatDirectionalAlbedo,
} from '../adapters/threejs/detail/filament-brdf.js';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} ${a} vs ${b}`);
const nearRGB = (a, b, eps, msg) => a.forEach((c, i) => near(c, b[i], eps, `${msg}[${i}]`));
// Simpson 数值积分 ∫0^1 f(u) du
const simpson = (f, n = 20000) => {
  let s = f(0) + f(1);
  for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(i / n);
  return s / (3 * n);
};

test('roughness clamp + alpha = perceptual^2', () => {
  assert.equal(PERCEPTUAL_ROUGHNESS_MIN, 0.089);
  assert.equal(clampPerceptualRoughness(0), 0.089);
  assert.equal(clampPerceptualRoughness(2), 1);
  near(alphaFromPerceptual(0.5), 0.25, 1e-12);
  near(alphaFromPerceptual(0), 0.089 ** 2, 1e-12);
});

test('f0/reflectance/ior analytic + roundtrip', () => {
  near(f0FromReflectance(0.5), 0.04, 1e-12);          // 塑料/玻璃常用值
  near(f0FromReflectance(1), 0.16, 1e-12);
  near(reflectanceFromF0(0.04), 0.5, 1e-12);
  for (const r of [0.35, 0.5, 0.8]) near(reflectanceFromF0(f0FromReflectance(r)), r, 1e-12);
  near(f0FromIor(1.5), 0.04, 1e-12);                   // 玻璃正入射 4%
  near(f0FromIor(1), 0, 1e-12);
  for (const n of [1.33, 1.5, 2.4]) near(iorFromF0(f0FromIor(n)), n, 1e-9);
});

test('F_Schlick endpoints + f90 from f0', () => {
  nearRGB(F_Schlick(1, [0.04, 0.04, 0.04]), [0.04, 0.04, 0.04], 1e-12, 'normal=f0');
  nearRGB(F_Schlick(0, [0.04, 0.04, 0.04]), [1, 1, 1], 1e-12, 'grazing=f90=1');
  // 极低 f0:f90 = 50*mean(f0) < 1,掠射不满反射
  near(F_Schlick(0, 0.001), 0.05, 1e-12);
  // 金属 f0 逐通道:正入射保色,掠射趋白
  nearRGB(F_Schlick(1, [1, 0.71, 0.29]), [1, 0.71, 0.29], 1e-12);
  const g = F_Schlick(0.05, [1, 0.71, 0.29]);
  assert.ok(g[2] > 0.29 && g[0] <= 1, 'grazing whitens');
});

test('D_GGX analytic at NoH=1 + hemisphere normalization', () => {
  for (const a of [0.089 ** 2, 0.25, 1]) near(D_GGX(1, a), 1 / (Math.PI * a * a), 1e-9 * D_GGX(1, a));
  // ∫ D(NoH)·NoH dωh = 2π∫0^1 D(u)·u du = 1
  for (const a of [0.09, 0.25, 0.64, 1]) {
    const I = 2 * Math.PI * simpson(u => D_GGX(u, a) * u);
    near(I, 1, 0.01, `D norm alpha=${a}`);
  }
  assert.ok(D_GGX(1, 0.09) > D_GGX(0.9, 0.09) && D_GGX(0.9, 0.09) > D_GGX(0, 0.09));
});

test('V_SmithGGXCorrelated bounds + reciprocity', () => {
  // V = G/(4 NoV NoL) => G = 4·NoV·NoL·V ∈ (0,1]
  for (const a of [0.01, 0.25, 1]) for (const NoV of [0.05, 0.5, 1]) for (const NoL of [0.05, 0.5, 1]) {
    const G = 4 * NoV * NoL * V_SmithGGXCorrelated(NoV, NoL, a);
    assert.ok(G > 0 && G <= 1 + 1e-9, `G=${G} a=${a} NoV=${NoV} NoL=${NoL}`);
  }
  near(V_SmithGGXCorrelated(0.3, 0.8, 0.25), V_SmithGGXCorrelated(0.8, 0.3, 0.25), 1e-12, 'reciprocal');
  // 粗糙越大遮蔽越强
  assert.ok(V_SmithGGXCorrelated(0.5, 0.5, 1) < V_SmithGGXCorrelated(0.5, 0.5, 0.01));
  near(V_Kelemen(0.5), 1, 1e-12); near(V_Kelemen(1), 0.25, 1e-12);
});

test('anisotropic alphas + D reduces to isotropic + axis-swap symmetry', () => {
  assert.deepEqual(anisotropicAlphas(0.25, 0), [0.25, 0.25]);
  const [at, ab] = anisotropicAlphas(0.25, 0.8);
  near(at, 0.45, 1e-12); near(ab, 0.05, 1e-12);
  assert.equal(anisotropicAlphas(0.25, 1)[1], 0.001);   // 下限
  // at=ab=alpha 且 ToH^2+BoH^2+NoH^2=1 时退化为 D_GGX
  const NoH = 0.8, ToH = 0.6, BoH = 0;
  near(D_GGXAnisotropic(0.25, 0.25, NoH, ToH, BoH), D_GGX(NoH, 0.25), 1e-9);
  // 旋转交换:at<->ab 且 ToH<->BoH,D 不变(负对照:只换 alpha 不换方向应变)
  const d1 = D_GGXAnisotropic(0.45, 0.05, 0.7, 0.6, Math.sqrt(1 - 0.49 - 0.36));
  const d2 = D_GGXAnisotropic(0.05, 0.45, 0.7, Math.sqrt(1 - 0.49 - 0.36), 0.6);
  near(d1, d2, 1e-9, 'axis swap');
  const d3 = D_GGXAnisotropic(0.05, 0.45, 0.7, 0.6, Math.sqrt(1 - 0.49 - 0.36));
  assert.ok(Math.abs(d3 - d1) > 0.1 * d1, 'swap alpha only must differ');
  // V 各向同性退化 + 交换对称
  near(V_SmithGGXAnisotropic(0.25, 0.25, 0.6, 0, 0, 0.8, 0.8, 0.6),
    V_SmithGGXCorrelated(0.8, 0.6, 0.25), 1e-9);
});

test('Charlie sheen signature: zero at normal, max at grazing, normalized', () => {
  assert.equal(D_Charlie(0.5, 1), 0);
  assert.ok(D_Charlie(0.5, 0.05) > D_Charlie(0.5, 0.5), 'grazing > mid');
  assert.ok(D_Charlie(0.5, 0.5) > D_Charlie(0.5, 0.95), 'mid > near-normal');
  for (const r of [0.3, 0.5, 1]) {
    const I = 2 * Math.PI * simpson(u => D_Charlie(r, u) * u);
    near(I, 1, 0.01, `Charlie norm r=${r}`);
  }
  near(V_Neubelt(1, 1), 0.25, 1e-12);
  assert.ok(V_Neubelt(0.01, 0.01) <= 1 && V_Neubelt(0.01, 0.01) > V_Neubelt(1, 1));
});

test('Lambert + wrap normalization integral', () => {
  nearRGB(diffuseLambert([Math.PI, 0.5 * Math.PI, 0]), [1, 0.5, 0], 1e-12);
  assert.equal(wrapDiffuse(0.7, 0), 0.7);               // wrap=0 退化 NoL
  assert.equal(wrapDiffuse(-0.6, 0.5), 0);              // 背面截止
  // ∫_{NoL>-w} g dω = 2π∫_{-w}^1 g(x)dx = π(与 Lambert 同账)
  for (const w of [0.25, 0.5, 1]) {
    const n = 20000; let s = 0;
    for (let i = 0; i < n; i++) s += wrapDiffuse(-w + (1 + w) * (i + 0.5) / n, w);
    near(2 * Math.PI * s * (1 + w) / n, Math.PI, 0.005, `wrap norm w=${w}`);
  }
  // 正面被扣、背面透入:能量搬运不是新增
  assert.ok(wrapDiffuse(1, 0.5) < 1 && wrapDiffuse(-0.25, 0.5) > 0);
});

test('evaluate metallic workflow: diffuse killed, f0 = baseColor', () => {
  const geom = { NoV: 1, NoL: 1, NoH: 1, LoH: 1 };
  const metal = evaluateFilamentBRDF(
    { baseColor: [1, 0.71, 0.29], metallic: 1, perceptualRoughness: 0.35 }, geom);
  assert.deepEqual(metal.diffuse, [0, 0, 0]);
  const D = D_GGX(1, 0.35 ** 2), V = V_SmithGGXCorrelated(1, 1, 0.35 ** 2);
  nearRGB(metal.specular, [1, 0.71, 0.29].map(c => D * V * c), 1e-9, 'metal spec');
  const diel = evaluateFilamentBRDF(
    { baseColor: [0.8, 0.4, 0.2], metallic: 0, perceptualRoughness: 0.5, reflectance: 0.5 }, geom);
  nearRGB(diel.diffuse, [0.8, 0.4, 0.2].map(c => c / Math.PI * (1 - 0.04)), 1e-12, 'diel diffuse (energy-compensated 1-F0)');
  nearRGB(diel.specular, [1, 1, 1].map(() => D_GGX(1, 0.25) * V_SmithGGXCorrelated(1, 1, 0.25) * 0.04),
    1e-9, 'diel spec f0=0.04 achromatic');
  // specularColor 染色电介质 f0 逐通道
  const tinted = evaluateFilamentBRDF(
    { baseColor: [0.5, 0.5, 0.5], metallic: 0, perceptualRoughness: 0.5, specularColor: [0.1, 0.04, 0.02] }, geom);
  assert.ok(tinted.specular[0] > tinted.specular[1] && tinted.specular[1] > tinted.specular[2]);
  // total = 分量和
  nearRGB(metal.total, metal.diffuse.map((c, i) => c + metal.specular[i] + metal.clearcoat[i] + metal.sheen[i]), 1e-12);
});

test('clearcoat grazing attenuates base; negative control: off => base rebounds', () => {
  const base = { baseColor: [0.6, 0.2, 0.2], metallic: 0, perceptualRoughness: 0.6, reflectance: 0.5 };
  // 掠射几何:LoH 小 => Fc→1,base 应被 (1-Fc) 大幅衰减
  const graze = { NoV: 0.1, NoL: 0.1, NoH: 0.1, LoH: 0.1 };
  const on = evaluateFilamentBRDF({ ...base, clearCoat: 1, clearCoatRoughness: 0.1 }, graze);
  const off = evaluateFilamentBRDF({ ...base, clearCoat: 0 }, graze);
  assert.ok(on.clearcoat[0] > 0, 'cc lobe present');
  // 双程衰减 = (1-E_cc(NoV))(1-E_cc(NoL)),E_cc 为方向反照率 LUT
  // (2026-12-22 深挖:旧 Schlick F(NoV) 不看 cc 粗糙,粗清漆误杀 base)
  near(on.diffuse[0] / off.diffuse[0],
    (1 - clearcoatDirectionalAlbedo(0.1, 0.1)) ** 2, 1e-9, 'two-pass LUT attenuation');
  assert.ok(on.diffuse[0] < 0.5 * off.diffuse[0], 'grazing strongly attenuated');
  assert.ok(off.diffuse[0] > on.diffuse[0] && off.specular[0] > on.specular[0], 'base rebounds when cc off');
  assert.deepEqual(off.clearcoat, [0, 0, 0]);
  // 正入射 Fc=0.04,衰减仅 4%
  const front = { NoV: 1, NoL: 1, NoH: 1, LoH: 1 };
  const onF = evaluateFilamentBRDF({ ...base, clearCoat: 1, clearCoatRoughness: 0.1 }, front);
  const offF = evaluateFilamentBRDF(base, front);
  near(onF.diffuse[0] / offF.diffuse[0], 0.96 ** 2, 1e-9, 'normal two-pass attenuation');
});

test('sheen lobe in evaluate: grazing signature', () => {
  const p = { baseColor: [0.2, 0.2, 0.2], perceptualRoughness: 0.9, sheenColor: [0.5, 0.5, 0.5], sheenRoughness: 0.5 };
  const front = evaluateFilamentBRDF(p, { NoV: 1, NoL: 1, NoH: 1, LoH: 1 });
  assert.deepEqual(front.sheen, [0, 0, 0]);              // Charlie 正入射为 0
  const graze = evaluateFilamentBRDF(p, { NoV: 0.3, NoL: 0.3, NoH: 0.2, LoH: 0.5 });
  assert.ok(graze.sheen[0] > 0.01, 'sheen at grazing');
});

test('wrap in evaluate: diffuseTimesNoL carries back-side share', () => {
  const p = { baseColor: [0.8, 0.5, 0.4], perceptualRoughness: 0.8, wrap: 0.5, subsurfaceColor: [0.8, 0.5, 0.4] };
  const back = evaluateFilamentBRDF(p, { NoV: 1, NoL: -0.25, NoH: 0.4, LoH: 0.2 });
  assert.deepEqual(back.diffuse, [0, 0, 0]);             // BRDF 分量背面为 0
  nearRGB(back.diffuseTimesNoL, [0.8, 0.5, 0.4].map(c => c / Math.PI * wrapDiffuse(-0.25, 0.5) * (1 - 0.04)), 1e-12);
  const front = evaluateFilamentBRDF(p, { NoV: 1, NoL: 0.8, NoH: 0.95, LoH: 0.9 });
  nearRGB(front.diffuse.map(c => c * 0.8), front.diffuseTimesNoL, 1e-12, 'f*NoL identity');
});

test('thin film: bounded, thickness hue shift, zero-thickness limit', () => {
  for (const d of [0, 80, 200, 400, 800, 1500]) for (const cos of [1, 0.5, 0.1]) {
    const F = thinFilmFresnelRGB(cos, d, 1.3, 1.5);
    assert.ok(F.every(c => c >= 0 && c <= 1), `d=${d} cos=${cos} F=${F}`);
  }
  // 厚度 0 退化为空气-基底 Fresnel(正入射 f0FromIor(1.5)=0.04)
  nearRGB(thinFilmFresnelRGB(1, 0, 1.3, 1.5), [0.04, 0.04, 0.04], 1e-9, 'd=0 limit');
  // 随厚度变色:通道比改变(不是整体缩放)
  const a = thinFilmFresnelRGB(1, 300, 1.3, 1.5), b = thinFilmFresnelRGB(1, 400, 1.3, 1.5);
  assert.ok(Math.abs(a[0] / a[1] - b[0] / b[1]) > 0.5, `hue shift ${a} vs ${b}`);
  // iridescence 进 evaluate 只替换 F:total 仍有限且与无虹彩不同
  const geom = { NoV: 1, NoL: 1, NoH: 1, LoH: 1 };
  const ir = evaluateFilamentBRDF({ baseColor: [0.3, 0.3, 0.3], perceptualRoughness: 0.3, iridescence: 1, iridescenceThicknessNm: 400 }, geom);
  const no = evaluateFilamentBRDF({ baseColor: [0.3, 0.3, 0.3], perceptualRoughness: 0.3 }, geom);
  assert.ok(ir.specular.some((c, i) => Math.abs(c - no.specular[i]) > 1e-6));
});

test('cauchy + beer-lambert', () => {
  assert.ok(cauchyIor(0.4) > cauchyIor(0.7), 'blue bends more');
  near(cauchyIor(0.5876), 1.5168, 0.002, 'BK7 d-line magnitude');
  nearRGB(beerLambert([0, 1, 2], 0.5), [1, Math.exp(-0.5), Math.exp(-1)], 1e-12);
  assert.deepEqual(beerLambert([1, 1, 1], 0), [1, 1, 1]);
});

test('burley profile integral = albedo, monotone decay', () => {
  const albedo = [0.8, 0.5, 0.3], radius = [1, 0.5, 0.25];
  // ∫0^Rmax R(r)·2πr dr,变量替换 r = t/(1-t) 覆盖无穷远
  const I = [0, 0, 0], n = 40000;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, r = t / (1 - t), drdt = 1 / (1 - t) ** 2;
    const R = burleyProfile(r, albedo, radius);
    for (let c = 0; c < 3; c++) I[c] += R[c] * 2 * Math.PI * r * drdt / n;
  }
  nearRGB(I, albedo, 0.01, 'profile integral');
  assert.ok(burleyProfile(0, albedo, radius)[0] > burleyProfile(1, albedo, radius)[0]);
  assert.ok(burleyProfile(1, albedo, radius)[0] > burleyProfile(3, albedo, radius)[0]);
  // 半径大 => 剖面摊得开:远处相对更高
  assert.ok(burleyProfile(3, albedo, radius)[0] / burleyProfile(0, albedo, radius)[0]
    > burleyProfile(3, albedo, radius)[2] / burleyProfile(0, albedo, radius)[2]);
});

test('hair dual lobe: R narrow white, TRT wide colored, shift separation', () => {
  const p = { baseColor: [0.6, 0.3, 0.1] };
  const atPeakR = hairDualLobe(p, { ToH: Math.cos(Math.PI / 2 + (p.shiftR ?? -0.08)) });
  assert.ok(atPeakR.R[0] > 0.55, 'R peak near pi/2+shiftR');
  near(atPeakR.R[0], atPeakR.R[2], 1e-12, 'R achromatic');
  assert.ok(atPeakR.TRT[0] > atPeakR.TRT[2], 'TRT colored');
  // 偏离峰 0.3 rad:R 衰减远快于 TRT(窄/宽签名)
  const off = hairDualLobe(p, { ToH: Math.cos(Math.PI / 2 - 0.08 + 0.3) });
  assert.ok(off.R[0] / atPeakR.R[0] < 0.05, 'R narrow');
  assert.ok(off.TRT[0] / atPeakR.TRT[0] > 0.3, 'TRT wide');
  nearRGB(atPeakR.total, atPeakR.R.map((c, i) => c + atPeakR.TRT[i]), 1e-12);
  // ToL/ToV/LoV 推导路径与 ToH 直给一致(L=V 时 ToH=ToL)
  const via = hairDualLobe(p, { ToL: 0.2, ToV: 0.2, LoV: 1 });
  const direct = hairDualLobe(p, { ToH: 0.2 });
  nearRGB(via.total, direct.total, 1e-9, 'geom derivation');
});

test('furnace: no energy creation on representative params (<=1.05)', () => {
  const cases = {
    metalGold: { baseColor: [1.0, 0.71, 0.29], metallic: 1, perceptualRoughness: 0.35 },
    metalWhiteSmooth: { baseColor: [1, 1, 1], metallic: 1, perceptualRoughness: 0.089 },
    metalWhiteRough: { baseColor: [1, 1, 1], metallic: 1, perceptualRoughness: 1 },
    dielectric: { baseColor: [0.8, 0.8, 0.8], metallic: 0, perceptualRoughness: 0.5, reflectance: 0.5 },
    clearcoat: { baseColor: [0.2, 0.05, 0.05], metallic: 0, perceptualRoughness: 0.6, clearCoat: 1, clearCoatRoughness: 0.1 },
    sheen: { baseColor: [0.2, 0.2, 0.25], metallic: 0, perceptualRoughness: 0.9, sheenColor: [0.5, 0.5, 0.5], sheenRoughness: 0.5 },
    anisoMetal: { baseColor: [0.9, 0.9, 0.9], metallic: 1, perceptualRoughness: 0.4, anisotropy: 0.8 },
    wrapSSS: { baseColor: [0.8, 0.5, 0.4], metallic: 0, perceptualRoughness: 0.8, wrap: 0.5, subsurfaceColor: [0.8, 0.5, 0.4] },
    iridescent: { baseColor: [0.3, 0.3, 0.3], metallic: 0, perceptualRoughness: 0.3, iridescence: 1, iridescenceThicknessNm: 400 },
  };
  const rows = [];
  for (const [name, p] of Object.entries(cases)) {
    for (const NoV of [1, 0.5, 0.1]) {
      const F = furnaceIntegral(p, { NoV, samples: 8192 });
      rows.push(`${name} NoV=${NoV} ${F.map(x => x.toFixed(4)).join('/')}`);
      assert.ok(F.every(c => c >= 0 && c <= 1.05), `${name} NoV=${NoV} F=${F}`);
    }
  }
  console.log('furnace table:\n' + rows.join('\n'));
});

test('furnace: known values — smooth metal ~1, rough metal loses energy, diffuse = albedo', () => {
  // 光滑白金属:单次散射也近满能量
  const smooth = furnaceIntegral({ baseColor: [1, 1, 1], metallic: 1, perceptualRoughness: 0.089 }, { NoV: 1 });
  nearRGB(smooth, [1, 1, 1], 0.02, 'smooth metal');
  // 高粗糙白金属:单次散射丢能(多重散射补偿不在本核)——负对照式诚实值
  const rough = furnaceIntegral({ baseColor: [1, 1, 1], metallic: 1, perceptualRoughness: 1 }, { NoV: 1 });
  assert.ok(rough[0] > 0.2 && rough[0] < 0.5, `rough metal loss ${rough[0]}`);
  // 纯 diffuse(reflectance=0 => f0=0):furnace = albedo
  const diff = furnaceIntegral({ baseColor: [0.8, 0.4, 0.2], metallic: 0, perceptualRoughness: 0.9, reflectance: 0 }, { NoV: 0.7 });
  nearRGB(diff, [0.8, 0.4, 0.2], 0.01, 'pure diffuse');
  // wrap 与无 wrap 同账:diffuse 总量不变(只搬运角度分布)
  const w = furnaceIntegral({ baseColor: [0.8, 0.8, 0.8], perceptualRoughness: 0.9, reflectance: 0, wrap: 0.5, subsurfaceColor: [0.8, 0.8, 0.8] }, { NoV: 1 });
  near(w[0], 0.8, 0.03, 'wrap conserves diffuse energy');
  // 确定性:同参同结果
  const p = { baseColor: [0.5, 0.5, 0.5], metallic: 0.5, perceptualRoughness: 0.4 };
  assert.deepEqual(furnaceIntegral(p, { NoV: 0.6 }), furnaceIntegral(p, { NoV: 0.6 }));
});

test('furnace: grazing bright dielectric no longer creates energy (2026-12-22)', () => {
  // 44 类逐类白炉抓到 glass/ceramic/eye/gem 掠射 1.23-1.46:diffuse 补偿后须 <=1.05
  for (const p of [
    { baseColor: [0.9, 0.9, 0.9], perceptualRoughness: 0.089, reflectance: 0.53, transmission: 1 },
    { baseColor: [0.92, 0.9, 0.87], perceptualRoughness: 0.18, reflectance: 0.5, clearCoat: 1, clearCoatRoughness: 0.08 },
    { baseColor: [0.85, 0.8, 0.9], perceptualRoughness: 0.45, reflectance: 0.45, sheenColor: [1, 0.95, 0.9], sheenRoughness: 0.35 },
  ]) for (const NoV of [1, 0.5, 0.2]) {
    const F = furnaceIntegral(p, { NoV, samples: 8192 });
    assert.ok(Math.max(...F) <= 1.05, `NoV=${NoV} F=${F}`);
  }
  // 负对照:关补偿回 Filament 直射原式,掠射超能复现(证明补偿在起作用)
  const raw = furnaceIntegral({ baseColor: [0.92, 0.9, 0.87], perceptualRoughness: 0.18,
    reflectance: 0.5, clearCoat: 1, clearCoatRoughness: 0.08, energyCompensation: false },
    { NoV: 0.2, samples: 8192 });
  assert.ok(Math.max(...raw) > 1.05, `raw should over-create: ${raw}`);
});

test('layered LUT anchors: monotone in NoV, rough cc/sheen lower E', () => {
  // LUT 端点锚(改瓣公式须重测表,此锚防表与公式漂移)
  near(sheenDirectionalAlbedo(0.089, 0.02), 0.9915, 1e-9);
  near(sheenDirectionalAlbedo(0.35, 1), 0.0542, 1e-9);
  near(clearcoatDirectionalAlbedo(0, 1), 0.04, 1e-9);
  near(clearcoatDirectionalAlbedo(1, 0.02), 0.1855, 1e-9);
  for (const r of [0.089, 0.35, 1]) {
    let prev = -1;
    for (const NoV of [1, 0.7, 0.5, 0.3, 0.2, 0.1, 0.05, 0.02]) {
      const E = sheenDirectionalAlbedo(r, NoV);
      assert.ok(E >= prev && E >= 0 && E <= 1, `sheen E monotone r=${r} NoV=${NoV}`);
      prev = E;
    }
  }
  // 粗清漆方向反照率远低于光滑清漆(衰减须随之放松)
  assert.ok(clearcoatDirectionalAlbedo(1, 0.05) < 0.3 * clearcoatDirectionalAlbedo(0.05, 0.05));
  assert.ok(sheenDirectionalAlbedo(0.089, 0.05) > sheenDirectionalAlbedo(1, 0.05));
});

test('furnace: narrow white sheen on white base no longer creates energy', () => {
  // 2026-12-22 深挖探针:旧常数扣 0.5·max(sheenColor) 只扣 diffuse,
  // sheenRoughness 0.089 白底掠射 furnace 1.1222;LUT 双程衰减后 <=1.05
  for (const r of [0.089, 0.15, 0.35, 1]) for (const NoV of [1, 0.5, 0.2, 0.05, 0.02]) {
    const F = furnaceIntegral({ baseColor: [1, 1, 1], perceptualRoughness: 0.9,
      sheenColor: [1, 1, 1], sheenRoughness: r }, { NoV, samples: 16384 });
    assert.ok(Math.max(...F) <= 1.05, `sheenRough=${r} NoV=${NoV} F=${F}`);
  }
  // 负对照:关补偿 sheen 纯叠加,超能复现
  const raw = furnaceIntegral({ baseColor: [1, 1, 1], perceptualRoughness: 0.9,
    sheenColor: [1, 1, 1], sheenRoughness: 0.089, energyCompensation: false },
    { NoV: 0.02, samples: 16384 });
  assert.ok(Math.max(...raw) > 1.05, `raw sheen should over-create: ${raw}`);
  // sheen 衰减对称:交换 NoV/NoL,diffuse 衰减比不变(互易)
  const p = { baseColor: [0.8, 0.8, 0.8], perceptualRoughness: 0.9, reflectance: 0,
    sheenColor: [0.8, 0.8, 0.8], sheenRoughness: 0.2 };
  const off = { ...p, sheenColor: [0, 0, 0] };
  const ratio = (a, b) => evaluateFilamentBRDF(p, { NoV: a, NoL: b, NoH: 0.7, LoH: 0.6 }).diffuse[0]
    / evaluateFilamentBRDF(off, { NoV: a, NoL: b, NoH: 0.7, LoH: 0.6 }).diffuse[0];
  near(ratio(0.9, 0.15), ratio(0.15, 0.9), 1e-12, 'sheen attenuation reciprocal');
});

test('furnace: rough clearcoat no longer kills base (LUT attenuation)', () => {
  // 旧 Schlick 衰减:白底 rough.6 + ccRough1 掠射 furnace 0.212;
  // E_cc(1,0.05)=0.144,衰减放松后须明显回升且仍不超能
  const F = furnaceIntegral({ baseColor: [1, 1, 1], perceptualRoughness: 0.6,
    clearCoat: 1, clearCoatRoughness: 1 }, { NoV: 0.05, samples: 16384 });
  assert.ok(F[0] > 0.3 && F[0] <= 1.05, `rough cc furnace ${F[0]}`);
});

test('thin film edge inputs: no NaN at grazing / ior=1, negative thickness clamped', () => {
  for (const [cos, d, fi, bi] of [[0, 0, 1.3, 1], [0, 400, 1, 1.5], [0, 400, 1.3, 1.5], [1, -400, 1.3, 1.5]]) {
    const F = thinFilmFresnelRGB(cos, d, fi, bi);
    assert.ok(F.every(c => Number.isFinite(c) && c >= 0 && c <= 1), `cos=${cos} d=${d} fi=${fi} bi=${bi} F=${F}`);
  }
  nearRGB(thinFilmFresnelRGB(1, -400, 1.3, 1.5), thinFilmFresnelRGB(1, 0, 1.3, 1.5), 1e-12, 'negative d = 0');
  assert.ok(thinFilmFresnelRGB(0, 400, 1.3, 1.5)[0] > 0.99, 'grazing F->1');
  // F_Schlick f0>1 钳制不造能
  assert.ok(F_Schlick(0.5, [2, 1, 0.5]).every(c => c <= 1));
});

test('iridescence on metal preserves f0 tint at zero thickness', () => {
  // 旧直用 Fi:金正入射 specular 谱色被抹灰;重映射后厚度 0 恒等
  const geom = { NoV: 1, NoL: 1, NoH: 1, LoH: 1 };
  const gold = { baseColor: [1, 0.71, 0.29], metallic: 1, perceptualRoughness: 0.2 };
  const plain = evaluateFilamentBRDF(gold, geom);
  const film0 = evaluateFilamentBRDF({ ...gold, iridescence: 1, iridescenceThicknessNm: 0 }, geom);
  nearRGB(film0.specular, plain.specular, 1e-6, 'd=0 identity');
  const film400 = evaluateFilamentBRDF({ ...gold, iridescence: 1, iridescenceThicknessNm: 400 }, geom);
  assert.ok(film400.specular[0] > film400.specular[2], 'gold tint survives film');
  // 电介质恒等回 Fi:油膜档掠射 specular 不被重映射误杀
  const oil = { baseColor: [0.01, 0.01, 0.01], perceptualRoughness: 0.089, reflectance: 0.5 };
  const g2 = { NoV: 0.2, NoL: 0.2, NoH: 1, LoH: 0.2 };
  const ev = evaluateFilamentBRDF({ ...oil, iridescence: 1, iridescenceThicknessNm: 450 }, g2);
  assert.ok(ev.specular[0] > 1000, `dielectric film specular alive: ${ev.specular[0]}`);
});

test('dose clamps: sheenRoughness/wrap/colors/reflectance (2026-12-22 probe)', () => {
  // sheenRoughness<0.089:Charlie+Neubelt 黑底白 sheen 旧版 furnace
  // r=0.02/NoV0.02 达 1.42 超能;钳到 0.089 后与 r=0.089 恒等且 <=1.05
  const black = r => ({ baseColor: [0, 0, 0], reflectance: 0,
    sheenColor: [1, 1, 1], sheenRoughness: r });
  for (const NoV of [0.02, 0.05, 0.2]) {
    const F = furnaceIntegral(black(0.01), { NoV, samples: 16384 });
    assert.ok(F[0] <= 1.05, `narrow sheen clamped NoV=${NoV} F=${F[0]}`);
    near(F[0], furnaceIntegral(black(0.089), { NoV, samples: 16384 })[0], 1e-12, 'clamp identity');
  }
  // wrap>1:归一积分破 pi(w=2 时 0.889pi),钳 [0,1] 后与 w=1 恒等
  assert.equal(wrapDiffuse(0.3, 2), wrapDiffuse(0.3, 1));
  assert.equal(wrapDiffuse(0.3, -1), wrapDiffuse(0.3, 0));
  // 颜色 >1 钳制:sheenColor=2 旧版白底 furnace 1.35,base=1.5 时 1.48
  for (const p of [
    { baseColor: [1, 1, 1], perceptualRoughness: 0.9, sheenColor: [2, 2, 2], sheenRoughness: 0.35 },
    { baseColor: [1.5, 1.5, 1.5], perceptualRoughness: 0.5 },
    { baseColor: [0, 0, 0], perceptualRoughness: 0.9, wrap: 0.5, subsurfaceColor: [1.5, 1.5, 1.5] },
  ]) for (const NoV of [1, 0.2, 0.05]) {
    const F = furnaceIntegral(p, { NoV, samples: 8192 });
    assert.ok(Math.max(...F) <= 1.05, `color clamp NoV=${NoV} F=${F}`);
  }
  // reflectance 负值不再平方成正 f0;超 1 钳到 f0=0.16
  assert.equal(f0FromReflectance(-1), 0);
  near(f0FromReflectance(2), 0.16, 1e-12, 'reflectance clamp hi');
  near(f0FromReflectance(0.5), 0.04, 1e-12, 'reflectance 0.5 unchanged');
});
