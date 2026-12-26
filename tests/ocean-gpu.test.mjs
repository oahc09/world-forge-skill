// ocean-gpu 纯函数核单测(零依赖 node)
// 蝶形 IFFT vs CPU ifft2 / JS 镜像全场 vs createOceanCascade /
// 乘子解析关系 / 位反转 / GLSL 机制存在性
import assert from 'node:assert';
import { verdict } from '../tools/gpu-verify.mjs';
import { SEA_PRESETS, cascadePlan, ifft2, createOceanCascade,
  choppinessWeight } from '../adapters/threejs/systems/ocean-system.js';
import { OCEAN_GPU_FIELDS, createOceanSpectrumH0,
  oceanFieldMultipliers, evolveSpectrumJS, bitReverseIndex,
  butterflyStageJS, ifft2ButterflyJS, synthFieldsJS, fieldErrorStats,
  sampleFoamField, foamMaxFieldQuantile, foamThresholdFromQuantile,
  foamCoverageEstimate, foamThresholdForMeanCoverage,
  OCEAN_GPU_EVOLVE_FRAG, OCEAN_GPU_BUTTERFLY_FRAG,
  OCEAN_GPU_COMBINE_FRAG, OCEAN_GPU_FOAM_FRAG,
  OCEAN_GPU_SURFACE_FRAG } from
  '../adapters/threejs/systems/ocean-gpu.js';

let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const near = (a, b, eps, m) => ok(Math.abs(a - b) <= eps,
  `${m}: ${a} vs ${b}`);
let s = 12345;
const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0;
  return s / 4294967296; };

// 位反转:对合 + 已知值
near(bitReverseIndex(1, 3), 4, 0, 'bitrev 001->100');
near(bitReverseIndex(6, 3), 3, 0, 'bitrev 110->011');
for (let i = 0; i < 128; i++)
  near(bitReverseIndex(bitReverseIndex(i, 7), 7), i, 0, 'bitrev involution');

// 蝶形 IFFT vs CPU ifft2:随机谱,多尺寸,误差 ~float64 舍入
for (const N of [8, 32, 64, 128]) {
  const re = new Float64Array(N * N), im = new Float64Array(N * N);
  for (let i = 0; i < N * N; i++) { re[i] = rnd() * 2 - 1;
    im[i] = rnd() * 2 - 1; }
  const a = ifft2ButterflyJS(re, im, N);
  const re2 = Float64Array.from(re), im2 = Float64Array.from(im);
  ifft2(re2, im2, N);
  let mx = 0;
  for (let i = 0; i < N * N; i++)
    mx = Math.max(mx, Math.abs(a.re[i] - re2[i]),
      Math.abs(a.im[i] - im2[i]));
  ok(mx < 1e-12, `butterfly vs ifft2 N=${N} maxerr=${mx}`);
}
// 单模式解析:谱仅 k=(1,0) 处=1,其余 0 → 空间 = e^{2πix/N}/N²·N²?
// 归一化 IFFT:值=(1/N²)e^{i2πx/N};查振幅与相位推进
{
  const N = 16, re = new Float64Array(N * N), im = new Float64Array(N * N);
  re[1] = 1;
  const a = ifft2ButterflyJS(re, im, N);
  near(Math.hypot(a.re[0], a.im[0]), 1 / (N * N), 1e-15, 'mode amp');
  near(Math.atan2(a.im[1], a.re[1]), 2 * Math.PI / N, 1e-12,
    'mode phase advance +x (inverse sign)');
  near(a.re[N], a.re[0], 1e-15, 'mode constant along y');
}
// 蝶形 stage 数=log2N 每轴;双通道并行互不串扰
{
  const N = 32, data = new Float64Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    data[i * 4] = rnd(); data[i * 4 + 1] = rnd();
    // BA 通道全零 → 输出应恒零
  }
  let d = data;
  const logN = 5;
  for (let st = 0; st < logN; st++)
    d = butterflyStageJS(d, N, 0, st, st === logN - 1 ? 1 / N : 1);
  for (let st = 0; st < logN; st++)
    d = butterflyStageJS(d, N, 1, st, st === logN - 1 ? 1 / N : 1);
  let baMax = 0, rgMax = 0;
  for (let i = 0; i < N * N; i++) {
    baMax = Math.max(baMax, Math.abs(d[i * 4 + 2]), Math.abs(d[i * 4 + 3]));
    rgMax = Math.max(rgMax, Math.abs(d[i * 4]));
  }
  near(baMax, 0, 0, 'channels do not cross-talk');
  ok(rgMax > 0, 'RG channel alive');
}

// 乘子解析关系:dhx=i·kx、jxx=i·kx·dx 乘子、k=0 仅 h
{
  const m = oceanFieldMultipliers(0.3, -0.2,
    { lambda: 2.35, lean: 0.6, wind: [0.74, 0.67] });
  near(m[0][0], 1, 0, 'h mult 1');
  near(m[3][0], 0, 0, 'dhx mult re 0');
  near(m[3][1], 0.3, 1e-15, 'dhx mult = i kx');
  near(m[4][1], -0.2, 1e-15, 'dhz mult = i kz');
  // jxx = i kx * dxMult
  near(m[5][0], -0.3 * m[1][1], 1e-15, 'jxx re');
  near(m[5][1], 0.3 * m[1][0], 1e-15, 'jxx im');
  // 位移乘子模 = k̂·λ·sqrt(leanProj²+chop²) ≤ λ·sqrt(lean²+1)
  const k = Math.hypot(0.3, -0.2);
  const chop = choppinessWeight(k, 0.30, 0.18);
  ok(Math.hypot(...m[1]) <= 2.35 * Math.sqrt(0.36 + 1) + 1e-12,
    'disp mult bounded');
  ok(chop > 0.18 && chop < 1, 'chop weight range');
  const m0 = oceanFieldMultipliers(0, 0, {});
  ok(m0[0][0] === 1 && m0.slice(1).every(v => v[0] === 0 && v[1] === 0),
    'k=0 only h');
  // Hermitian: m(-k)=conj(m(k)) 对位移/导数成立(实场前提)
  const mp = oceanFieldMultipliers(0.3, -0.2,
    { lambda: 2.35, lean: 0.6, wind: [0.74, 0.67] });
  const mm = oceanFieldMultipliers(-0.3, 0.2,
    { lambda: 2.35, lean: 0.6, wind: [0.74, 0.67] });
  for (let f = 1; f < 8; f++) {
    near(mm[f][0], mp[f][0], 1e-15, `hermitian re f=${f}`);
    near(mm[f][1], -mp[f][1], 1e-15, `hermitian im f=${f}`);
  }
}

// h0 + 全场镜像 vs CPU 级联:同种子同序,误差 ~1e-15
for (const [L, idx] of [[220, 0], [55, 1], [14, 2]]) {
  const sea = SEA_PRESETS.moderate;
  const plan = cascadePlan([220, 55, 14], 128);
  const casc = createOceanCascade({ N: 128, lengthScale: L,
    band: plan[idx], sea, seed: 7 + idx * 131,
    lambda: sea.lambda, lean: sea.lean });
  const h0 = createOceanSpectrumH0({ N: 128, lengthScale: L,
    band: plan[idx], sea, seed: 7 + idx * 131 });
  near(h0.variance, casc.variance, 1e-15, `variance L=${L}`);
  for (const t of [0, 2.5, 17.3]) {
    casc.evolve(t);
    const f = synthFieldsJS(h0,
      { lambda: sea.lambda, lean: sea.lean }, t);
    const errs = fieldErrorStats(f, casc.fields);
    for (const name of OCEAN_GPU_FIELDS)
      ok(errs[name].maxAbs < 1e-12,
        `synth vs cascade L=${L} t=${t} ${name} ${errs[name].maxAbs}`);
    const lerr = fieldErrorStats(f, casc.fields, ['lMin']);
    ok(lerr.lMin.maxAbs < 1e-12, `lMin L=${L} t=${t}`);
  }
}
// 场物理审计:σh≈理论、均值≈0、导数场与高度场有限差分一致
{
  const sea = SEA_PRESETS.rough;
  const plan = cascadePlan([220, 55, 14], 128);
  const h0 = createOceanSpectrumH0({ N: 128, lengthScale: 55,
    band: plan[1], sea, seed: 99 });
  const f = synthFieldsJS(h0, { lambda: sea.lambda, lean: sea.lean }, 4.2);
  const N = 128;
  let mean = 0, varH = 0;
  for (const v of f.h) mean += v;
  mean /= N * N;
  for (const v of f.h) varH += (v - mean) ** 2;
  const sigmaH = Math.sqrt(varH / (N * N));
  ok(Math.abs(mean) < 1e-9, `mean h ~0 ${mean}`);
  ok(Math.abs(sigmaH / Math.sqrt(h0.variance) - 1) < 0.25,
    `sigmaH vs theory ${sigmaH} vs ${Math.sqrt(h0.variance)}`);
  // dhx ≈ ∂h/∂x(中心差分,谱导数应接近;短波截断容差放宽)
  const dx = 55 / N;
  let err = 0, ref = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const fd = (f.h[y * N + ((x + 1) % N)] -
      f.h[y * N + ((x - 1 + N) % N)]) / (2 * dx);
    err += (fd - f.dhx[i]) ** 2; ref += f.dhx[i] ** 2;
  }
  ok(Math.sqrt(err / ref) < 0.35,
    `dhx vs finite diff rel ${Math.sqrt(err / ref)}`);
  // lMin ≤1 量级、折叠存在(rough 海况应有 lMin<0.6 的点)
  let lMinMin = 9;
  for (const v of f.lMin) lMinMin = Math.min(lMinMin, v);
  ok(lMinMin < 1, `compression exists lMinMin=${lMinMin}`);
  // 大级联 rough:真折叠区 lMin 显著 <1(泡沫注入来源)
  const planBig = cascadePlan([1024, 144, 24], 128);
  const h0Big = createOceanSpectrumH0({ N: 128, lengthScale: 1024,
    band: planBig[0], sea, seed: 7 });
  let bigMin = 9;
  for (let t = 0; t < 4; t++) {
    const fb = synthFieldsJS(h0Big,
      { lambda: sea.lambda, lean: sea.lean }, t * 1.7);
    for (const v of fb.lMin) bigMin = Math.min(bigMin, v);
  }
  ok(bigMin < 0.6, `folding exists big cascade lMinMin=${bigMin}`);
}
// 谱演化:H(-k)=conj(H(k))(实场),t=0 时 H=h0+conj(h0(-k))
{
  const sea = SEA_PRESETS.calm;
  const plan = cascadePlan([220, 55, 14], 64);
  const h0 = createOceanSpectrumH0({ N: 64, lengthScale: 55,
    band: plan[1], sea, seed: 3 });
  const { Hre, Him } = evolveSpectrumJS(h0, {}, 1.7);
  const N = 64;
  let mx = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, ic = ((N - y) % N) * N + ((N - x) % N);
    mx = Math.max(mx, Math.abs(Hre[ic] - Hre[i]),
      Math.abs(Him[ic] + Him[i]));
  }
  ok(mx < 1e-12, `H hermitian ${mx}`);
}
// 泡沫标定口径:表面 max 场分位数 + gain 折入命中覆盖靶;
// 旧口径(池化分位不折 gain)覆盖超靶一个量级(斑块偏大根因)
{
  // 合成双级联场:大级联宽平台 0.18±、小级联低值,仿 moderate
  const mkField = (N, L, fn) => {
    const data = new Float64Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++)
      data[j * N + i] = fn(i / N, j / N);
    return { data, N, lengthScale: L };
  };
  const big = mkField(128, 220, (u, v) =>
    0.16 + 0.10 * Math.sin(u * 25.1) * Math.cos(v * 18.8) +
    0.08 * Math.sin((u + v) * 43.0));
  const small = mkField(128, 55, (u, v) =>
    0.03 + 0.02 * Math.sin(u * 31.4 + v * 12.6));
  const fields = [big, small];
  const target = 0.01, gain = 1.5;
  const q = foamMaxFieldQuantile(fields, target);
  const thr = foamThresholdFromQuantile(q, gain);
  near(1 - thr, gain * q, 1e-15, 'gain folded into f0');
  const est = foamCoverageEstimate(fields, thr, gain);
  ok(est.meanCov > target * 0.3 && est.meanCov < target * 2.5,
    `calibrated meanCov near target ${est.meanCov} vs ${target}`);
  // 旧口径:池化 texel 分位 + 不折 gain
  const pool = [...big.data, ...small.data].sort((a, b) => a - b);
  const thrOld = 1 - pool[Math.floor((1 - target) * pool.length)];
  const estOld = foamCoverageEstimate(fields, thrOld, gain);
  ok(estOld.meanCov > est.meanCov * 5,
    `old calibration over-covers ${estOld.meanCov} vs ${est.meanCov}`);
  // 双线性周期采样:平移一个 lengthScale 不变;常数场恒定
  near(sampleFoamField(big, 13.7, -42.1),
    sampleFoamField(big, 13.7 + 220, -42.1 - 440), 1e-9,
    'foam sample periodic');
  const flat = mkField(16, 40, () => 0.25);
  near(sampleFoamField(flat, 3.3, 7.7), 0.25, 1e-12, 'flat field');
  near(foamMaxFieldQuantile([flat], 0.01), 0.25, 1e-12,
    'flat quantile');
  // meanCov 二分反解:精确命中靶(分位标定因 smoothstep 带
  // 面积积分系统性超靶,平台分布时尤甚)
  const thrSolve = foamThresholdForMeanCoverage(fields, target, gain);
  const estSolve = foamCoverageEstimate(fields, thrSolve, gain);
  near(estSolve.meanCov, target, target * 0.02,
    `meanCov solver hits target ${estSolve.meanCov}`);
  ok(Math.abs(estSolve.meanCov - target) <
    Math.abs(est.meanCov - target),
    'solver closer to target than quantile calibration');
  // gain 越大阈值越低(f0 越大)补偿着色放大
  ok(foamThresholdFromQuantile(0.3, 2) <
    foamThresholdFromQuantile(0.3, 1), 'gain compensates');
}
// GLSL 机制存在性(防空壳):蝶形/位反转/演化/合并符号/泡沫注入
for (const [name, src, tokens] of [
  ['evolve', OCEAN_GPU_EVOLVE_FRAG, ['uH0', 'tanh', 'chopWeight']],
  ['butterfly', OCEAN_GPU_BUTTERFLY_FRAG,
    ['bitReverse', 'texelFetch', 'uStage', 'uAxis']],
  ['combine', OCEAN_GPU_COMBINE_FRAG, ['lMin', 'uMode']],
  ['foam', OCEAN_GPU_FOAM_FRAG, ['injected', 'tent', 'sampleFoam']],
  ['surface', OCEAN_GPU_SURFACE_FRAG, ['laceFine', 'uFoamGain', 'milk']],
]) for (const token of tokens)
  ok(src.includes(token), `GLSL ${name} has ${token}`);

// 只测判定逻辑，真实浏览器另跑 gpu-verify。
const report = { webgl2: true, renderer: 'ANGLE (Intel, Intel(R) Graphics)',
  programs: ['EVOLVE', 'BUTTERFLY', 'COMBINE', 'SURFACE', 'FOAM'],
  pixels: { count: 512 * 512, mismatches: 0 },
  timing: { samplesMs: Array(12).fill(1) } };
ok(verdict(report) === 'PASS', 'complete GPU evidence');
for (const renderer of ['SwiftShader', 'llvmpipe', 'Microsoft Basic Render Driver', '', 'WebKit WebGL'])
  ok(verdict({ ...report, renderer }) === 'BLOCKED', 'no hardware proof: ' + renderer);
ok(verdict({ ...report, timing: {} }) === 'PARTIAL', 'timer unavailable');
ok(verdict({ ...report, pixels: { mismatches: 1 } }) === 'FAIL', 'pixel mismatch');
ok(verdict({ ...report, failure: 'compile' }) === 'FAIL', 'shader failure');

console.log(`ocean-gpu: ${n} assertions PASS`);
