// ocean-system 纯函数核单测(spec/water-rendering.md §19, 零依赖 node)
// 谱形/级联带/choppiness+lean/λmin 泡沫历史/Monahan 标定/Jerlov 扩散/IFFT
import assert from 'node:assert';
import { SEA_PRESETS, jonswapAlpha, jonswapPeakOmega, oceanOmega,
  tmaCorrection, spreadPower, cosine2sNorm, swellConcentration, tailRolloff,
  directionalSpectrum, spectrumVariance, cascadePlan, modeLatticeAudit,
  choppinessWeight, leanCompressionPhase, jacobianMinEigen, whitecapCoverage, foamVisualCoverage,
  foamThresholdForCoverage, foamHistoryStep, foamTauForCascade,
  diffusionAttenuation, diffusionTransmittance, crestTransmittance,
  hgForwardPeak, ggxKnee, oceanRoughness, ampEnvelope, radialGridRadii,
  ifft2, createOceanCascade, makeOceanSurface }
  from '../adapters/threejs/systems/ocean-system.js';

let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const near = (a, b, eps, m) => ok(Math.abs(a - b) < eps, `${m}: ${a} vs ${b}`);

// 谱峰由风速/风区导出:风海 ~48m、涌浪 ~160m,分离比 ~3.3
const lam = (U, F) => 2 * Math.PI * 9.81 / jonswapPeakOmega(U, F) ** 2;
ok(lam(9.5, 80000) > 38 && lam(9.5, 80000) < 60, 'wind sea peak lambda');
ok(lam(14, 340000) > 130 && lam(14, 340000) < 200, 'swell peak lambda');
ok(lam(14, 340000) / lam(9.5, 80000) > 2.6, 'train separation');
ok(jonswapAlpha(14, 80000) > jonswapAlpha(6, 80000), 'alpha rises with wind');
near(oceanOmega(0.1, 500), Math.sqrt(9.81 * 0.1), 1e-6, 'deep dispersion');
ok(oceanOmega(0.1, 2) < oceanOmega(0.1, 500), 'shallow slows');
near(tmaCorrection(3, 500), 1, 1e-9, 'tma deep=1');
ok(tmaCorrection(0.2, 5) < 0.3, 'tma shallow cuts low freq');
// Donelan-Banner:峰处最集中;cos2s 归一化数值积分≈1
ok(spreadPower(1, 1) > spreadPower(2, 1) && spreadPower(1, 1) > spreadPower(0.5, 1),
  'spread peaks at peak');
for (const s of [1, 4, 10, 18]) {
  let sum = 0; const NT = 1440;
  for (let j = 0; j < NT; j++) {
    const th = -Math.PI + 2 * Math.PI * (j + 0.5) / NT;
    sum += cosine2sNorm(s) * Math.abs(Math.cos(th / 2)) ** (2 * s) * 2 * Math.PI / NT;
  }
  near(sum, 1, 0.06, `cos2s norm s=${s}`);
}
// 涌浪集中带通:峰上衰减(防 corduroy),峰下爬升
ok(swellConcentration(3, 1) < swellConcentration(1, 1), 'swell conc tapers above peak');
ok(swellConcentration(0.3, 1) < swellConcentration(1, 1), 'swell conc rises to peak');
// 尾滚降带地板:峰下=1,远尾钳在 floor^falloff 不归零
near(tailRolloff(0.5, 1, 0.9, 0.45), 1, 1e-9, 'tail below peak=1');
near(tailRolloff(100, 1, 0.9, 0.45), 0.45 ** 0.9, 1e-9, 'tail floor clamp');
ok(tailRolloff(2, 1, 0.9, 0.45) < 1 && tailRolloff(2, 1, 0.9, 0.45) > 0.45 ** 0.9,
  'tail mid rolloff');
// 谱方差:海况单调,Hs 量级合理
const hs = name => 4 * Math.sqrt(spectrumVariance(SEA_PRESETS[name]));
ok(hs('calm') < hs('moderate') && hs('moderate') < hs('rough'), 'Hs monotonic');
ok(hs('moderate') > 2 && hs('moderate') < 5, `Hs moderate ${hs('moderate')}`);
// 方向谱:顺风 >> 横风
{
  const sea = SEA_PRESETS.moderate, w = jonswapPeakOmega(sea.windSpeed, sea.fetch);
  const down = directionalSpectrum(w, sea.windDirDeg * Math.PI / 180, sea);
  const cross = directionalSpectrum(w, (sea.windDirDeg + 90) * Math.PI / 180, sea);
  ok(down > cross * 2, 'directional concentration');
}
// 级联带不交 + texel/重复审计
{
  const plan = cascadePlan([1024, 144, 24], 128);
  ok(plan[0].kHigh === plan[1].kLow && plan[1].kHigh === plan[2].kLow, 'bands disjoint');
  ok(plan.every(p => p.texelsPerShortest >= 6), 'shortest >=6 texels');
  ok(plan[0].repeatsOfLongest >= 4, 'longest repeats >=4');
  const audit = modeLatticeAudit(1024, 160, 50);
  ok(audit.bandModesInLobe > 15, 'swell band modes in lobe enough');
  ok(modeLatticeAudit(640, 172, 40).bandModesInLobe < audit.bandModesInLobe,
    'small tile fewer modes (corduroy risk)');
}
// choppiness 四次滚降:膝下近全、膝上落 floor、比二次更陡
near(choppinessWeight(0.01, 0.3, 0.18), 1, 0.01, 'chop swell full');
near(choppinessWeight(3, 0.3, 0.18), 0.18, 0.01, 'chop ripple floor');
ok(choppinessWeight(0.15, 0.3, 0.18) > 0.9, 'chop quartic keeps mid');
ok(choppinessWeight(0.6, 0.3, 0.18) < 0.3, 'chop quartic cuts chop');
// lean 压缩相位前移
near(leanCompressionPhase(0, 1), 0, 1e-9, 'lean0 crest center');
ok(leanCompressionPhase(0.62, 1) > 0.5 && leanCompressionPhase(0.62, 1) < 0.65,
  'lean phase ~32deg');
// λmin vs det:一向折叠被另一向拉伸掩盖时 det>0 而 λmin<0
{
  const lmin = jacobianMinEigen(-0.2, 0, 2.0);
  ok(lmin < 0 && (-0.2 * 2.0) < 0, 'eigen catches fold');
  const l2 = jacobianMinEigen(0.1, 0, 3.0); // det=0.3 看似压缩,λmin=0.1 更准
  near(l2, 0.1, 1e-9, 'eigen min axis');
  near(jacobianMinEigen(1, 0, 1), 1, 1e-9, 'flat=1');
}
// Monahan 覆盖率量级 + 阈值分位数标定命中覆盖
near(whitecapCoverage(10.5), 0.0117, 0.002, 'monahan 10.5');
ok(whitecapCoverage(20) > 0.08 && whitecapCoverage(6) < 0.003, 'monahan range');
{
  const samples = Array.from({ length: 10000 }, (_, i) => i / 10000);
  const thr = foamThresholdForCoverage(samples, 0.01);
  const cov = samples.filter(v => v < thr).length / samples.length;
  near(cov, 0.01, 0.002, 'threshold quantile hits coverage');
}
// 泡沫历史:注入深度活得久、衰减指数、空间耗散混合、τ 级联缩放
{
  const hard = foamHistoryStep(0, 0, -0.5, 0.01, 3.9);
  const soft = foamHistoryStep(0, 0, 0.7, 0.01, 3.9);
  ok(hard > soft * 3, 'deep injection');
  let f = 1; for (let i = 0; i < 390; i++) f = foamHistoryStep(f, f, 1, 0.01, 3.9);
  near(f, Math.exp(-1), 0.02, 'foam e-fold tau');
  const spread = foamHistoryStep(0, 1, 1, 0.5, 3.9, 1.3);
  ok(spread > 0.2 && spread < 0.65, 'spatial dissipation mixes');
  near(foamTauForCascade(576), 7.8, 1e-9, 'tau sqrt scale');
  ok(foamHistoryStep(0.5, 0.5, 1, 0, 3.9) >= 0, 'dt0 safe');
}
// Jerlov 扩散:μ 绿最小(保绿),薄唇暖(R/G 高)厚基玉(R/G 低)
{
  const mu = diffusionAttenuation('3C');
  ok(mu[1] < mu[2] && mu[1] < mu[0], 'mu green min');
  const thin = diffusionTransmittance(mu, 0.6), thick = diffusionTransmittance(mu, 3);
  ok(thin[0] / thin[1] > thick[0] / thick[1] * 1.8, 'thin warm thick jade');
  ok(thick[1] > thick[0] && thick[1] > thick[2], 'thick green survives');
  const muClear = diffusionAttenuation('1C');
  ok(muClear[2] < mu[2], 'clear blue attenuates less');
  const crest = crestTransmittance({ path: 0.6, cosSunView: 0.95 });
  ok(crest.every(v => v > 0 && v <= 1), 'crest transmittance bounded');
  near(hgForwardPeak(1), 1, 1e-9, 'hg peak normalized');
  ok(hgForwardPeak(0) < 0.2, 'hg side weak');
}
// GGX 膝部饱和 + 粗糙度账 + 包络界 + 径向半径
ok(ggxKnee(100) < 4 && ggxKnee(100) > ggxKnee(1), 'ggx knee saturates');
ok(oceanRoughness(0.1, 10) > oceanRoughness(0, 0), 'roughness grows');
ok(oceanRoughness(1, 100) <= 0.60, 'roughness cap');
for (let i = 0; i < 200; i++) {
  const e = ampEnvelope(i * 137.3, i * -291.7);
  ok(e >= 0.6 && e <= 1.4, 'envelope bounds');
}
{
  const r = radialGridRadii(320, 0.45, 30);
  ok(r[320] > 5000, `outer radius ${r[320]}`);
  ok(r[2] - r[1] < r[320] - r[319], 'spacing grows');
  ok([...r].every((v, i) => i === 0 || v > r[i - 1]), 'radii monotonic');
}
// IFFT:中心冲激→常数;单模式→余弦
{
  const N = 16, re = new Float64Array(N * N), im = new Float64Array(N * N);
  re[(N / 2) * N + N / 2] = 1; ifft2(re, im, N);
  // 归一化 IDFT:常数 1/N²,符号由调用方 (-1)^(x+y)  reconciles
  near(Math.abs(re[0]), 1 / (N * N), 1e-12, 'ifft impulse const');
  const re2 = new Float64Array(N * N), im2 = new Float64Array(N * N);
  re2[(N / 2) * N + N / 2 + 1] = 1; ifft2(re2, im2, N);
  near(Math.hypot(re2[0], im2[0]), 1 / (N * N), 1e-12, 'ifft mode magnitude');
}
// 级联实测方差对理论(种子固定,容差含模式抽样涨落)
{
  const sea = SEA_PRESETS.moderate, plan = cascadePlan([1024, 144, 24], 64);
  let meas = 0, theory = 0;
  [1024, 144, 24].forEach((L, i) => {
    const c = createOceanCascade({ N: 64, lengthScale: L, band: plan[i],
      sea, seed: 7 + i * 131, lambda: sea.lambda, lean: sea.lean });
    c.evolve(2.3);
    const a = c.audit();
    meas += a.sigmaH ** 2; theory += a.theorySigma ** 2;
    ok(Math.abs(a.meanH) < 1e-9, `cascade${i} mean zero`);
    ok(a.lMinMin < 1, `cascade${i} compression exists`);
  });
  const ratio = Math.sqrt(meas / theory);
  ok(ratio > 0.7 && ratio < 1.45, `sigma meas/theory ${ratio.toFixed(3)}`);
  // 泡沫历史预热后覆盖率量级对 Monahan(阈值自动标定口径)
  const c = createOceanCascade({ N: 64, lengthScale: 1024, band: plan[0],
    sea, seed: 7, lambda: sea.lambda, lean: sea.lean });
  const pool = [];
  for (let s = 0; s < 60; s++) { c.evolve(s / 30); c.updateFoam(1 / 30, [0.2, 0.15]);
    if (s === 30) pool.push(...c.fields.lMin); }
  const thr = foamThresholdForCoverage(pool, whitecapCoverage(sea.windSpeed));
  const cov = c.audit(thr).foamCoverage;
  ok(cov > 0.001 && cov < 0.08, `foam coverage ${cov} thr ${thr.toFixed(3)}`);
}

// 盲评剂量:视觉覆盖 moderate 可读档,物理靶不变
{
  near(foamVisualCoverage(9.5), 0.0348, 0.002, 'visual moderate');
  ok(foamVisualCoverage(6) < foamVisualCoverage(9.5)
    && foamVisualCoverage(9.5) < foamVisualCoverage(14)
    && foamVisualCoverage(14) <= 0.085
    && foamVisualCoverage(2) >= 0.004, 'visual dose monotone capped');
  ok(whitecapCoverage(9.5) < 0.01, 'physical target unchanged');
}
// makeOceanSurface 冒烟(THREE stub):防解构注释吞参类回归
{
  class V3 { constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z})}
    normalize(){const l=Math.hypot(this.x,this.y,this.z)||1;
      this.x/=l;this.y/=l;this.z/=l;return this} }
  class BA { constructor(a,n){this.array=a;this.itemSize=n} }
  class BG { constructor(){this.attributes={}}
    setAttribute(n,a){this.attributes[n]=a} setIndex(i){this.idx=i} dispose(){} }
  class SM { constructor(o){Object.assign(this,o)} dispose(){} }
  class Mesh { constructor(g,m){this.geometry=g;this.material=m} }
  class Sphere { constructor(c,r){this.center=c;this.radius=r} }
  const THREE={Vector3:V3,BufferAttribute:BA,BufferGeometry:BG,
    ShaderMaterial:SM,Mesh,Sphere,DoubleSide:2};
  const o=makeOceanSurface(THREE,{N:32,rings:24,sectors:32});
  const st=o.update(1.0,1/30);
  ok(st.verts===24*32+1 && st.sigmaH>0,'makeOceanSurface smoke');
  ok(o.uniforms.uFoamThreshold.value>0,'auto threshold set');
  ok(st.foamVisualTarget>st.whitecapTarget,'visual dose reported');
  const oOff=makeOceanSurface(THREE,{N:32,rings:24,sectors:32,
    foamGain:0,sssGain:0,glitterGain:0});
  const stOff=oOff.update(1.0,1/30);
  ok(stOff.foamCoverage.every(c=>c===0),'foamGain0 skips history');
}
console.log(`ocean-system.test PASS ${n}/${n}`);
