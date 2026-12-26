// light-parallel-optics 纯核单测:解析值/不变量/负对照
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  obliqueProjection, planeToCameraSpace,
  froxelSliceDepths, froxelDepthToW, phaseHG, froxelSegment,
  integrateFroxelColumn, heightFogDensity, heightFogOpticalDepth,
  sssKernel, sssStepUV, sssDepthWeight,
} from '../adapters/threejs/detail/light-parallel-optics.js';

const persp = (fovY, aspect, near, far) => {
  const f = 1 / Math.tan(fovY / 2);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1,
    0, 0, 2 * far * near / (near - far), 0];
};
const apply = (m, p) => {
  const [x, y, z] = p;
  const w = m[3] * x + m[7] * y + m[11] * z + m[15];
  return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
          (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
          (m[2] * x + m[6] * y + m[10] * z + m[14]) / w];
};

test('斜切近平面:裁剪面上的点 NDC z=-1,保留侧>-1,剔除侧<-1', () => {
  const P = persp(1.0, 1.6, 0.1, 100);
  // 相机空间平面:法线 (0,1,0) 过 y=-2(地面在相机下方2m),保留 y>-2
  const C = [0, 1, 0, 2];
  const Q = obliqueProjection(P, C);
  const onPlane = apply(Q, [0.5, -2, -5]);
  assert.ok(Math.abs(onPlane[2] + 1) < 1e-9, `on plane z=${onPlane[2]}`);
  assert.ok(apply(Q, [0.5, -1, -5])[2] > -1, 'kept side inside');
  assert.ok(apply(Q, [0.5, -3, -5])[2] < -1, 'clipped side outside');
  // 侧平面不变:x/y NDC 与原投影一致
  const a = apply(P, [1, 0.5, -5]), b = apply(Q, [1, 0.5, -5]);
  assert.ok(Math.abs(a[0] - b[0]) < 1e-12 && Math.abs(a[1] - b[1]) < 1e-12);
});

test('planeToCameraSpace:恒等 view 不变,平移 view 正确', () => {
  const I = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  assert.deepEqual(planeToCameraSpace([0, 1, 0, 0], I), [0, 1, 0, 0]);
  // 相机在世界 y=3 处(view 平移 t=(0,-3,0)),地面 y=0 -> 相机空间 y=-3
  const V = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,-3,0,1];
  const c = planeToCameraSpace([0, 1, 0, 0], V);
  assert.ok(Math.abs(c[1] - 1) < 1e-12 && Math.abs(c[3] - 3) < 1e-12, JSON.stringify(c));
});

test('froxel 切片:端点精确,等比,逆映射往返', () => {
  const d = froxelSliceDepths(0.5, 128, 64);
  assert.equal(d.length, 65);
  assert.ok(Math.abs(d[0] - 0.5) < 1e-12 && Math.abs(d[64] - 128) < 1e-9);
  const r = d[1] / d[0];
  for (let k = 1; k < 64; k++) assert.ok(Math.abs(d[k + 1] / d[k] - r) < 1e-9);
  assert.ok(Math.abs(froxelDepthToW(d[32], 0.5, 128) - 0.5) < 1e-12);
  assert.equal(froxelDepthToW(0.1, 0.5, 128), 0);
  assert.equal(froxelDepthToW(999, 0.5, 128), 1);
});

test('HG 相位:g=0 各向同性,归一化积分=1,前向峰比解析', () => {
  assert.ok(Math.abs(phaseHG(0.3, 0) - 1 / (4 * Math.PI)) < 1e-12);
  // 数值积分 2π∫P dcos = 1
  let s = 0; const N = 20000;
  for (let i = 0; i < N; i++) { const c = -1 + 2 * (i + 0.5) / N; s += phaseHG(c, 0.6) * 2 / N; }
  assert.ok(Math.abs(2 * Math.PI * s - 1) < 2e-3, `integral=${2 * Math.PI * s}`);
  const ratio = phaseHG(1, 0.6) / phaseHG(-1, 0.6);
  const expect = Math.pow((1 + 0.6) / (1 - 0.6), 3);
  assert.ok(Math.abs(ratio / expect - 1) < 1e-9);
  assert.throws(() => phaseHG(0, 1), RangeError);
});

test('解析段积分:均匀雾总透射=Beer-Lambert,粗步不漂;欧拉负对照漂移', () => {
  const sigma = 0.08, dist = 40, S = 0.05;
  for (const steps of [4, 16, 64, 512]) {
    const dz = dist / steps;
    const col = integrateFroxelColumn(Array.from({ length: steps }, () => ({ S, sigmaT: sigma, dz })));
    assert.ok(Math.abs(col.transmittance - Math.exp(-sigma * dist)) < 1e-12, `steps=${steps} T`);
    const analytic = S / sigma * (1 - Math.exp(-sigma * dist));
    assert.ok(Math.abs(col.inScatter - analytic) < 1e-9, `steps=${steps} L=${col.inScatter} vs ${analytic}`);
  }
  // 负对照:欧拉 S*dz 步进在 4 步时高估 >20%
  let L = 0, T = 1; const dz = dist / 4;
  for (let i = 0; i < 4; i++) { L += T * S * dz; T *= Math.exp(-sigma * dz); }
  const analytic = S / sigma * (1 - Math.exp(-sigma * dist));
  assert.ok(L / analytic > 1.2, `euler overestimate x${(L / analytic).toFixed(2)}`);
  // sigma->0 退化
  assert.ok(Math.abs(froxelSegment(2, 0, 3).integral - 6) < 1e-12);
});

test('高度雾:贴地浓于高处;斜射线光学深度解析 vs 数值积分', () => {
  assert.ok(heightFogDensity(0.1, 0, 5) > heightFogDensity(0.1, 10, 5));
  const sigma0 = 0.12, H = 4, h0 = 1.5, dy = 0.2, dist = 30;
  const tau = heightFogOpticalDepth(sigma0, h0, dy, dist, H);
  let num = 0; const N = 100000;
  for (let i = 0; i < N; i++) num += heightFogDensity(sigma0, h0 + dy * dist * (i + 0.5) / N, H) * dist / N;
  assert.ok(Math.abs(tau / num - 1) < 1e-4, `tau=${tau} num=${num}`);
  // 同距离贴地水平看 vs 抬高看:贴地更浓(距离雾公式分不出来)
  assert.ok(heightFogOpticalDepth(sigma0, 0.2, 0, 30, H) >
            heightFogOpticalDepth(sigma0, 8, 0, 30, H) * 3);
});

test('SSS 核:逐通道归一,R 比 B 宽(二阶矩),对称', () => {
  const { offsets, weights } = sssKernel({});
  for (const w of weights) assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-12);
  const moment = w => Math.sqrt(w.reduce((a, wi, i) => a + wi * offsets[i] ** 2, 0));
  assert.ok(moment(weights[0]) > moment(weights[1]) && moment(weights[1]) > moment(weights[2]),
    `moments ${weights.map(moment)}`);
  for (const w of weights) for (let i = 0; i < w.length; i++)
    assert.ok(Math.abs(w[i] - w[w.length - 1 - i]) < 1e-12);
});

test('SSS 步长深度缩放:深度翻倍步长减半;防漏权重单调', () => {
  const a = sssStepUV(0.004, 0.5, 2.0), b = sssStepUV(0.004, 1.0, 2.0);
  assert.ok(Math.abs(a / b - 2) < 1e-12);
  assert.ok(sssDepthWeight(1, 1, 0.05) === 1);
  assert.ok(sssDepthWeight(1, 1.2, 0.05) < 0.01);
  assert.throws(() => sssKernel({ taps: 6 }), RangeError);
});
test('default pins: sss weight=0.55 center weight (mutation fix 2026-12-26)', () => {
  const k = sssKernel();
  assert.ok(Math.abs(k.weights[0][3] - 0.1003) < 2e-3);
  assert.ok(k.weights[0][3] < k.weights[1][3] && k.weights[1][3] < k.weights[2][3], 'R扩散最宽中心最低');
});
