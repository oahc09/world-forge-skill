// taa-system.test.mjs — 纯函数真值断言。运行: node tests/taa-system.test.mjs
import {
  halton, jitterPixelOffset, jitterNDC, applyJitterToProjection,
  mat4Multiply, mat4Invert, transformPoint, reprojectUV,
  resolvePixel, varianceClipBounds, cameraJumped, TAA_RESOLVE_SHADER,
} from '../adapters/threejs/systems/taa-system.js';
import { taaResolve } from '../adapters/threejs/detail/render-kernels.js';

let passed = 0, failed = 0;
const ok = (c, name, d = '') => { if (c) { passed++; console.log(`  PASS ${name} ${d}`); } else { failed++; console.log(`  FAIL ${name} ${d}`); } };
const near = (a, b, t) => Math.abs(a - b) <= t;

console.log('== Halton 序列已知值');
ok(near(halton(1, 2), 0.5, 1e-12) && near(halton(2, 2), 0.25, 1e-12) && near(halton(3, 2), 0.75, 1e-12)
  && near(halton(4, 2), 0.125, 1e-12), 'Halton(2): 1/2,1/4,3/4,1/8');
ok(near(halton(1, 3), 1 / 3, 1e-12) && near(halton(2, 3), 2 / 3, 1e-12) && near(halton(3, 3), 1 / 9, 1e-12),
  'Halton(3): 1/3,2/3,1/9');

console.log('== jitter 幅度与确定性');
{
  let maxAbs = 0, sum = [0, 0];
  const N = 1024;
  for (let f = 0; f < N; f++) {
    const [px, py] = jitterPixelOffset(f);
    maxAbs = Math.max(maxAbs, Math.abs(px), Math.abs(py));
    sum[0] += px; sum[1] += py;
  }
  ok(maxAbs <= 0.5, 'jitter 每轴 ≤0.5px', `max=${maxAbs.toFixed(4)}`);
  ok(Math.abs(sum[0] / N) < 0.01 && Math.abs(sum[1] / N) < 0.01, '1024 帧均值≈0(无系统偏移)',
    `mean=(${(sum[0] / N).toFixed(4)},${(sum[1] / N).toFixed(4)})`);
  const a = jitterPixelOffset(7), b = jitterPixelOffset(7);
  ok(a[0] === b[0] && a[1] === b[1], '同 frame 同偏移(确定性)');
  const [dx, dy] = jitterNDC(0, 512, 512);
  ok(near(Math.abs(dx), 0, 1e-12) && near(dy, -(2 * (1 / 3 - 0.5)) / 512, 1e-12),
    'frame0: px=0, py=-1/6px 的 NDC 换算');
}

console.log('== 投影矩阵 jitter 注入/恢复');
{
  // 透视投影 fov90 aspect1 near0.1 far100 的 elements(列主序)
  const e = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1.002, -1, 0, 0, -0.2002, 0];
  const orig = [...e];
  const restore = applyJitterToProjection(e, 1, 512, 512);
  const p0 = transformPoint(orig, [0.3, -0.2, -5]);
  const p1 = transformPoint(e, [0.3, -0.2, -5]);
  const [ndx, ndy] = jitterNDC(1, 512, 512);
  ok(near(p1[0] - p0[0], ndx, 1e-9) && near(p1[1] - p0[1], ndy, 1e-9),
    'jitter 后投影点 NDC 位移=jitterNDC', `d=(${(p1[0] - p0[0]).toExponential(2)},${(p1[1] - p0[1]).toExponential(2)})`);
  restore();
  ok(e.every((v, i) => v === orig[i]), '恢复函数逐元素还原');
}

console.log('== 矩阵与重投影');
{
  // VP: 平移+透视的复合, 用已知矩阵验证乘法/求逆/恒等重投影
  const proj = [1.2, 0, 0, 0, 0, 1.6, 0, 0, 0, 0, -1.02, -1, 0, 0, -0.4, 0];
  const view = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -1, 2, -6, 1]; // 平移 (-1,2,-6)
  const vp = mat4Multiply(proj, view);
  const inv = mat4Invert(vp);
  const ident = mat4Multiply(vp, inv);
  let maxErr = 0;
  for (let i = 0; i < 16; i++) maxErr = Math.max(maxErr, Math.abs(ident[i] - (i % 5 === 0 ? 1 : 0)));
  ok(maxErr < 1e-9, 'VP·VP⁻¹=I', `maxErr=${maxErr.toExponential(2)}`);
  for (const [uv, d] of [[[0.5, 0.5], 0.9], [[0.2, 0.8], 0.99], [[0.9, 0.1], 0.5]]) {
    const prev = reprojectUV(uv, d, inv, vp);
    ok(near(prev[0], uv[0], 1e-9) && near(prev[1], uv[1], 1e-9),
      `恒等相机重投影 UV 不变 (${uv})`, `->(${prev[0].toFixed(6)},${prev[1].toFixed(6)})`);
  }
  // 相机右移 1m: 世界点在上一帧应出现在更右的 UV(prevUv.x > uv.x)
  const viewPrev = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 2, -6, 1]; // prev 相机 x=0, 当前 x=1
  const vpPrev = mat4Multiply(proj, viewPrev);
  const prev = reprojectUV([0.5, 0.5], 0.98, inv, vpPrev);
  ok(prev[0] > 0.5, '相机右移后历史 UV 右移(方向正确)', `prevUv.x=${prev[0].toFixed(4)}`);
  ok(mat4Invert(new Array(16).fill(0)) === null, '奇异矩阵求逆返回 null');
}

console.log('== resolve 与 kernel 一致 + 收敛/钳制');
{
  // 与 render-kernels taaResolve 同输入逐像素一致(3x3 图中心像素)
  const img = Array.from({ length: 9 }, (_, i) => [i / 9, 0.5, 1 - i / 9]);
  const hist = img.map(() => [2, -1, 0.5]); // 历史越界, 触发钳制
  const out = taaResolve(img, hist, 3, 3, { alpha: 0.1, clampHistory: true });
  const lo = [0, 0.5, 1 - 8 / 9], hi = [8 / 9, 0.5, 1];
  const mine = resolvePixel(img[4], hist[4], lo, hi, 0.1, true);
  ok(mine.every((v, k) => near(v, out[4][k], 1e-12)), 'resolvePixel 与 taaResolve 中心像素一致',
    `=${mine.map(v => v.toFixed(4)).join(',')}`);
  // 静止收敛: 常量当前值, 历史初值偏差按 (1-α)^t 衰减
  let h = [0, 0, 0];
  for (let t = 0; t < 28; t++) h = resolvePixel([1, 1, 1], h, [0, 0, 0], [1, 1, 1], 0.1, true);
  ok(near(1 - h[0], 0.9 ** 28, 1e-9), '28 帧残差=(1-α)^28 解析值', `=${(1 - h[0]).toFixed(4)}`);
  // 钳制: 历史远超邻域盒时输出有界; 关钳制鬼影幅度大
  const clamped = resolvePixel([0.5, 0.5, 0.5], [10, 10, 10], [0.4, 0.4, 0.4], [0.6, 0.6, 0.6], 0.1, true);
  const raw = resolvePixel([0.5, 0.5, 0.5], [10, 10, 10], [0.4, 0.4, 0.4], [0.6, 0.6, 0.6], 0.1, false);
  ok(clamped[0] <= 0.6 && raw[0] > 5, '钳制把鬼影压进邻域盒, 关钳制拖尾', `clamped=${clamped[0].toFixed(3)} raw=${raw[0].toFixed(2)}`);
  ok(resolvePixel([0.3, 0.6, 0.9], [9, 9, 9], [0, 0, 0], [1, 1, 1], 1, true).every((v, k) => v === [0.3, 0.6, 0.9][k]),
    'α=1 全取当前帧(重置语义)');
}

console.log('== 方差钳制界');
{
  const samples = Array.from({ length: 9 }, (_, i) => [i / 8, 0.5, 1]);
  const { lo, hi, mean } = varianceClipBounds(samples, 1.0);
  // 通道0: 均值 0.5, 方差 = mean(x²)-0.25; x=0..1 步长1/8
  const var0 = samples.reduce((s, v) => s + v[0] * v[0], 0) / 9 - 0.25;
  ok(near(mean[0], 0.5, 1e-12) && near(hi[0] - mean[0], Math.sqrt(var0), 1e-12),
    'mean±σ 解析值', `σ=${Math.sqrt(var0).toFixed(4)}`);
  ok(near(lo[1], 0.5, 1e-9) && near(hi[1], 0.5, 1e-9) && near(lo[2], 1, 1e-9) && near(hi[2], 1, 1e-9), '常数通道 σ=0 界塌缩到均值');
  const wide = varianceClipBounds(samples, 2.0);
  ok(wide.hi[0] > hi[0] && wide.lo[0] < lo[0], 'gamma 越大界越宽');
  ok(hi[0] < 1 && lo[0] > 0, '方差界严于 AABB 界[0,1](钳制更紧)');
}

console.log('== 相机跳变判定');
ok(cameraJumped(null, null, [0, 0, 0], [0, 0, -1]), '首帧判跳变(强制重置)');
ok(!cameraJumped([0, 0, 0], [0, 0, -1], [0.1, 0, 0], [0, 0, -1]), '微移不重置');
ok(cameraJumped([0, 0, 0], [0, 0, -1], [10, 0, 0], [0, 0, -1]), '位移超阈值重置');
ok(cameraJumped([0, 0, 0], [0, 0, -1], [0, 0, 0], [1, 0, 0]), '转向 90° 重置');

console.log('== resolve shader 关键段');
{
  const fs = TAA_RESOLVE_SHADER.fragmentShader;
  ok(fs.includes('uInvVP') && fs.includes('uPrevVP'), '深度反投影+上一帧 VP');
  ok(fs.includes('uClipGamma') && fs.includes('sigma'), '邻域方差钳制(mean±γσ)');
  ok(fs.includes('tMotion') && fs.includes('uUseMotion'), 'motion vector 接口预留');
  ok(fs.includes('hist.a') && fs.includes('uDepthReject'), '历史深度拒绝');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
