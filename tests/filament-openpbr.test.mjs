// detail/filament-openpbr 单测:解析值/不变量/白炉/负对照
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ggxDirectionalAlbedo, ggxDirectionalAlbedoRaw, ggxAverageAlbedo,
  fresnelAverage, kullaContyMultiscatter, dfgAB, envBRDFApproxKaris,
  iblSplitSum, roughnessToMip, evaluateUnifiedBRDF, materialRecipeAudit,
} from '../adapters/threejs/detail/filament-openpbr.js';
import { evaluateFilamentBRDF } from '../adapters/threejs/detail/filament-brdf.js';

const ri = i => { let f = .5, r = 0; while (i > 0) { r += f * (i & 1); i >>= 1; f *= .5; } return r; };
function furnace(evalFn, NoV, N = 30000) {
  const V = [Math.sqrt(1 - NoV * NoV), 0, NoV]; const s = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    const u1 = (i + .5) / N, u2 = ri(i);
    const r = Math.sqrt(u1), phi = 2 * Math.PI * u2;
    const L = [r * Math.cos(phi), r * Math.sin(phi), Math.sqrt(Math.max(0, 1 - u1))];
    const H = [L[0] + V[0], L[1] + V[1], L[2] + V[2]];
    const hl = Math.hypot(...H); H.forEach((_, j) => H[j] /= hl);
    const f = evalFn({ NoV, NoL: L[2], NoH: H[2], LoH: L[0] * H[0] + L[1] * H[1] + L[2] * H[2] });
    for (let c = 0; c < 3; c++) s[c] += f[c] * Math.PI / N;
  }
  return s;
}

test('E 方向反照率:光滑=1、粗糙正入射丢能、表与原始积分一致', () => {
  assert.ok(Math.abs(ggxDirectionalAlbedo(0.008, 1, 1) - 1) < 0.01);
  const rough = ggxDirectionalAlbedo(1, 1, 1);
  assert.ok(rough > 0.28 && rough < 0.34, `E(1,1)=${rough}`);
  // 表插值 vs 原始积分(防表错位)
  for (const [a, mu] of [[0.36, 0.5], [0.09, 0.1], [0.64, 0.8]]) {
    const tab = ggxDirectionalAlbedo(a, mu, 0.04);
    const raw = ggxDirectionalAlbedoRaw(a, mu, 0.04, 32768);
    assert.ok(Math.abs(tab - raw) < 0.02, `a=${a} mu=${mu} tab=${tab} raw=${raw}`);
  }
  // 电介质掠射 E 大幅回升(Fresnel),线性 f0 近似会错判此处
  assert.ok(ggxDirectionalAlbedo(0.04, 0.1, 0.04) > 0.35);
  assert.ok(ggxAverageAlbedo(1) > 0.35 && ggxAverageAlbedo(1) < 0.48);
  assert.ok(ggxAverageAlbedo(0.01) > 0.95);
});

test('fresnelAverage 解析值 f0+(1-f0)/21', () => {
  assert.ok(Math.abs(fresnelAverage(1) - 1) < 1e-12);
  assert.ok(Math.abs(fresnelAverage(0) - 1 / 21) < 1e-12);
  assert.ok(Math.abs(fresnelAverage(0.04) - (0.04 + 0.96 / 21)) < 1e-12);
});

test('Kulla-Conty:F=1 时方向积分补满 1-E_o;电介质回收自动小', () => {
  for (const [alpha, muO] of [[1, 1], [0.36, 0.5], [0.64, 0.1]]) {
    // 对 mu_i 余弦积分 f_ms*pi 应 = 1-E_o
    let s = 0; const N = 4000;
    for (let i = 0; i < N; i++) {
      const muI = Math.sqrt(1 - (i + 0.5) / N);
      s += kullaContyMultiscatter({ alpha, muO, muI, f0: 1 }) * Math.PI / N;
    }
    const expect = 1 - ggxDirectionalAlbedo(alpha, muO, 1);
    assert.ok(Math.abs(s - expect) < 0.03, `alpha=${alpha} muO=${muO} s=${s} expect=${expect}`);
  }
  const msMetal = kullaContyMultiscatter({ alpha: 1, muO: 1, muI: 1, f0: 1 });
  const msDiel = kullaContyMultiscatter({ alpha: 1, muO: 1, muI: 1, f0: 0.04 });
  assert.ok(msDiel < msMetal * 0.05, '电介质 ms 应远小于金属');
});

test('白炉:统一核粗糙白金属/白电介质全域 ~1,旧核丢能作负对照', () => {
  for (const r of [0.4, 0.8, 1.0]) for (const NoV of [1, 0.5, 0.1]) {
    const wm = furnace(g => evaluateUnifiedBRDF(
      { baseColor: [1, 1, 1], metallic: 1, perceptualRoughness: r }, g).total, NoV);
    const wd = furnace(g => evaluateUnifiedBRDF(
      { baseColor: [1, 1, 1], metallic: 0, perceptualRoughness: r }, g).total, NoV);
    assert.ok(wm[0] > 0.97 && wm[0] < 1.03, `whiteMetal r=${r} NoV=${NoV} ${wm[0]}`);
    assert.ok(wd[0] > 0.97 && wd[0] < 1.04, `whiteDiel r=${r} NoV=${NoV} ${wd[0]}`);
  }
  const old = furnace(g => evaluateFilamentBRDF(
    { baseColor: [1, 1, 1], metallic: 1, perceptualRoughness: 1 }, g).total, 1);
  assert.ok(old[0] < 0.4, `旧核负对照应丢能 ${old[0]}`);
  // bypass:关 ms 回到丢能(逐瓣签名)
  const bypass = furnace(g => evaluateUnifiedBRDF(
    { baseColor: [1, 1, 1], metallic: 1, perceptualRoughness: 1, multiscatter: false }, g).total, 1);
  assert.ok(bypass[0] < 0.4);
});

test('白炉:coat/velvet/EON 组合不超能', () => {
  const coat = furnace(g => evaluateUnifiedBRDF(
    { baseColor: [0.5, 0.1, 0.1], perceptualRoughness: 0.4, clearCoat: 1, clearCoatRoughness: 0.1 }, g).total, 0.5);
  assert.ok(coat.every(c => c <= 1.02) && coat[0] > coat[1], JSON.stringify(coat));
  const velvet = furnace(g => evaluateUnifiedBRDF(
    { baseColor: [0.05, 0.01, 0.02], perceptualRoughness: 0.85, sheenColor: [0.6, 0.2, 0.25], sheenRoughness: 0.55 }, g).total, 0.1);
  assert.ok(velvet.every(c => c <= 1.02) && velvet[0] > 0.2, JSON.stringify(velvet));
  const snow = furnace(g => evaluateUnifiedBRDF(
    { baseColor: [0.9, 0.92, 0.95], perceptualRoughness: 0.85, diffuseRoughness: 0.8 }, g).total, 0.1);
  assert.ok(snow.every(c => c > 0.8 && c <= 1.02), JSON.stringify(snow));
});

test('DFG 分解与 Karis 近似误差有界', () => {
  for (const r of [0.1, 0.3, 0.6, 1]) for (const mu of [0.1, 0.5, 1]) {
    const d = dfgAB(r * r, mu);
    // E(f0)=f0*A+B 在 f0=0.04/1 两点与表一致
    assert.ok(Math.abs(0.04 * d.A + d.B - ggxDirectionalAlbedo(r * r, mu, 0.04)) < 0.005);
    assert.ok(Math.abs(d.A + d.B - ggxDirectionalAlbedo(r * r, mu, 1)) < 0.005);
    const k = envBRDFApproxKaris(r, mu);
    // Karis 是拟合近似:粗糙端误差可达 ~0.15,登记有界不冒充精确
    assert.ok(Math.abs(k.A - d.A) < 0.32 && Math.abs(k.B - d.B) < 0.12,
      `r=${r} mu=${mu} num=${d.A},${d.B} karis=${k.A},${k.B}`);
  }
  const ibl = iblSplitSum({ prefiltered: [1, 1, 1], envAverage: [1, 1, 1], f0: [1, 1, 1], roughness: 1, muO: 1 });
  assert.ok(ibl.specular[0] > 0.9 && ibl.specular[0] < 1.05, `IBL 白炉 ${ibl.specular[0]}`);
  const iblNoMs = iblSplitSum({ prefiltered: [1, 1, 1], envAverage: [1, 1, 1], f0: [1, 1, 1], roughness: 1, muO: 1, multiscatter: false });
  assert.ok(iblNoMs.specular[0] < 0.4);
  assert.equal(roughnessToMip(0.5, 8), 6); // Filament lod=L*r*(2-r)
});

test('F82/coat 变暗/EON 逐瓣签名', () => {
  const geom = { NoV: 0.5, NoL: 0.5, NoH: 0.9, LoH: 1 / 7 };
  const withF82 = evaluateUnifiedBRDF(
    { baseColor: [0.95, 0.64, 0.54], metallic: 1, perceptualRoughness: 0.3, edgeColor: [0.5, 0.5, 0.5] }, geom);
  const noF82 = evaluateUnifiedBRDF(
    { baseColor: [0.95, 0.64, 0.54], metallic: 1, perceptualRoughness: 0.3, edgeColor: [0.5, 0.5, 0.5], f82: false }, geom);
  assert.ok(withF82.specular[0] < noF82.specular[0], '82° 边缘应有反射凹陷');
  const dark = evaluateUnifiedBRDF(
    { baseColor: [0.5, 0.1, 0.1], perceptualRoughness: 0.4, clearCoat: 1, clearCoatRoughness: 0.1 }, geom);
  const noDark = evaluateUnifiedBRDF(
    { baseColor: [0.5, 0.1, 0.1], perceptualRoughness: 0.4, clearCoat: 1, clearCoatRoughness: 0.1, coatDarkeningOn: false }, geom);
  assert.ok(dark.diffuse[0] < noDark.diffuse[0], 'coat 变暗应压 base');
  assert.ok(Math.abs(dark.clearcoat[0] - noDark.clearcoat[0]) < 1e-12, 'coat 高光不被变暗');
});

test('materialRecipeAudit 纪律门', () => {
  assert.deepEqual(materialRecipeAudit(
    { baseColor: [0.5, 0.1, 0.1], metallic: 0, perceptualRoughness: 0.42, clearCoat: 1, clearCoatRoughness: 0.06 }), []);
  assert.ok(materialRecipeAudit({ metallic: 0.5 }).length >= 1);
  assert.ok(materialRecipeAudit({ baseColor: [1, 1, 1], metallic: 0 }).length >= 1);
  assert.ok(materialRecipeAudit({ metallic: 1, perceptualRoughness: 0.8, multiscatter: false }).length >= 1);
  assert.ok(materialRecipeAudit({ anisotropy: 0.8 }).length >= 1);
  assert.ok(materialRecipeAudit({ anisotropy: 0.8, tangentField: 'uv' }).length === 0);
  assert.throws(() => ggxDirectionalAlbedo(NaN, 1, 1), TypeError);
});

test('secondRoughness 双瓣凸组合不造能 + coat 下 f0 重算', () => {
  const dual = furnace(g => evaluateUnifiedBRDF(
    { baseColor: [1, 1, 1], metallic: 1, perceptualRoughness: 0.2, secondRoughness: 0.9, secondRoughnessWeight: 0.5 }, g).total, 1);
  assert.ok(dual[0] > 0.95 && dual[0] < 1.03, `dual ${dual[0]}`);
  const geom = { NoV: 1, NoL: 1, NoH: 1, LoH: 1 };
  const coated = evaluateUnifiedBRDF(
    { baseColor: [0.5, 0.5, 0.5], perceptualRoughness: 0.3, clearCoat: 1, clearCoatRoughness: 0.3 }, geom);
  const bare = evaluateUnifiedBRDF({ baseColor: [0.5, 0.5, 0.5], perceptualRoughness: 0.3 }, geom);
  assert.ok(coated.specular[0] < bare.specular[0] * 0.2, '清漆下基底高光应近消失');
  assert.ok(coated.clearcoat[0] > 0);
});

test('diffuseTransmission 反射+透射联合不超能', () => {
  const params = { baseColor: [0.8, 0.8, 0.8], perceptualRoughness: 0.9, diffuseTransmission: 0.5 };
  const refl = furnace(g => evaluateUnifiedBRDF(params, g).total, 1);
  // 背光半球:NoL<0 采样透射出射
  let trans = 0; const N = 20000;
  for (let i = 0; i < N; i++) {
    const mu = Math.sqrt(1 - (i + 0.5) / N); // |NoL| 余弦分布
    const r = evaluateUnifiedBRDF(params, { NoV: 1, NoL: -mu, NoH: 0.5, LoH: 0.5 });
    trans += r.diffuseTransmissionOut[0] / N;
  }
  assert.ok(refl[0] + trans <= 1.03, `refl=${refl[0]} trans=${trans}`);
  assert.ok(trans > 0.05, '透射瓣应有量');
});

import { envContentDiagnosis, bentNormalDiffuseIBL, lobeSelectionAudit } from '../adapters/threejs/detail/filament-openpbr.js';
test('anisotropy 缺切线分量 fail-closed,不静默爆能', () => {
  assert.throws(() => evaluateUnifiedBRDF(
    { baseColor:[1,1,1], metallic:1, perceptualRoughness:.4, anisotropy:.8 },
    { NoV:1, NoL:1, NoH:1, LoH:1 }), TypeError);
});
test('env 诊断:均匀 env 判塑料风险,带高光形状过', () => {
  assert.ok(envContentDiagnosis(Array(64).fill(1)).issues.length>=1);
  const shaped=[...Array(60).fill(.2),...Array(4).fill(20)];
  assert.deepEqual(envContentDiagnosis(shaped).issues,[]);
});
test('bent normal:ao 低改采样方向且只缩放一次', () => {
  const seen=[]; const r=bentNormalDiffuseIBL({normal:[0,0,1],bentNormal:[1,0,0],ao:.25,
    envIrradiance:d=>{seen.push(d);return [2,2,2]}});
  assert.ok(seen[0][0]>0.5 && Math.abs(r.irradiance[0]-.5)<1e-12);
});
test('选瓣审计:缺瓣报病名带签名', () => {
  assert.equal(lobeSelectionAudit('carPaint',{clearCoat:1}).pass,false);
  assert.equal(lobeSelectionAudit('roughMetal',{multiscatter:1}).pass,true);
});
test('mastery2修复:mix白炉/wrap归一/未知参数/coat单侧', () => {
  const mix = furnace(g => evaluateUnifiedBRDF({baseColor:[1,1,1],metallic:.5,perceptualRoughness:1},g).total,1);
  assert.ok(mix[0]>0.95&&mix[0]<1.05,`mix ${mix[0]}`);
  for(const w of [.1,.5,1]){const f=furnace(g=>evaluateUnifiedBRDF({baseColor:[1,1,1],perceptualRoughness:.9,wrap:w,reflectance:0},g).diffuseTimesNoL.map(c=>c/Math.max(g.NoL,1e-6)),1);assert.ok(f[0]>0.7&&f[0]<1.1,`wrap${w} ${f[0]}`)}
  assert.throws(()=>evaluateUnifiedBRDF({base_weight:1},{}),TypeError);
  const coat=furnace(g=>evaluateUnifiedBRDF({baseColor:[1,1,1],perceptualRoughness:.6,clearCoat:1,clearCoatRoughness:.3,coatDarkening:0},g).total,1);
  assert.ok(coat[0]>0.93&&coat[0]<1.05,`coat ${coat[0]}`);
});
