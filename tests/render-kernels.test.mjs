// kernels.test.mjs — 解析真值断言。运行：node kernels.test.mjs
// 阈值全部来自解析解（面积/平面/白炉/SH 正交/级数），不是调出来的。
// 每节打印 check/bypass 数值对照：机制开 vs 关，差多少。
import * as K from '../adapters/threejs/detail/render-kernels.js';

let passed = 0, failed = 0;
function ok(cond, name, detail = '') {
  if (cond) { passed++; console.log(`  PASS ${name} ${detail}`); }
  else { failed++; console.log(`  FAIL ${name} ${detail}`); }
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const section = (s) => console.log(`\n== ${s}`);

// ---------------------------------------------------------------- 投影
section('1. 透视投影与视口（101 讲4）');
{
  const m = K.perspectiveMatrix(Math.PI / 2, 16 / 9, 0.1, 100);
  const pNear = K.projectPoint(m, [0, 0, -0.1]);
  const pFar = K.projectPoint(m, [0, 0, -100]);
  ok(near(pNear.ndc[2], -1, 1e-9), '近平面 z_ndc=-1', `=${pNear.ndc[2]}`);
  ok(near(pFar.ndc[2], 1, 1e-9), '远平面 z_ndc=+1', `=${pFar.ndc[2]}`);
  // fovY=90° 时 y=depth 处恰在视锥上沿
  const pEdge = K.projectPoint(m, [0, 5, -5]);
  ok(near(pEdge.ndc[1], 1, 1e-9), 'fov 上沿 y_ndc=1', `=${pEdge.ndc[1]}`);
  const pC = K.projectPoint(m, [0, 0, -5]);
  ok(near(pC.ndc[0], 0, 1e-12) && near(pC.invW, 0.2, 1e-12), '中心点 ndc=0, invW=1/depth');
  // 深度非线性：等距深度步长在 z_ndc 上递减（精度集中近处）
  const zAt = (d) => K.projectPoint(m, [0, 0, -d]).ndc[2];
  const dzNear = zAt(1.1) - zAt(1.0), dzFar = zAt(50.1) - zAt(50.0);
  ok(dzNear > 100 * dzFar, 'z_ndc 精度集中近平面', `dz(1m)=${dzNear.toExponential(2)} dz(50m)=${dzFar.toExponential(2)} 比=${(dzNear / dzFar).toFixed(0)}x`);
  const [sx, sy] = K.viewportTransform([-1, 1, 0], 1920, 1080);
  ok(sx === 0 && sy === 0, 'NDC(-1,1)->屏幕(0,0) 左上');
  const [sx2, sy2] = K.viewportTransform([1, -1, 0], 1920, 1080);
  ok(sx2 === 1920 && sy2 === 1080, 'NDC(1,-1)->屏幕右下');
  // 射线反算与投影互逆
  const dir = K.eyeRayDirection(960, 270, 1920, 1080, Math.PI / 2, 16 / 9);
  const pOnRay = K.projectPoint(m, [dir[0] * 5, dir[1] * 5, dir[2] * 5]);
  const [rx, ry] = K.viewportTransform(pOnRay.ndc, 1920, 1080);
  ok(near(rx, 960, 1e-6) && near(ry, 270, 1e-6), 'eyeRayDirection 与 project 互逆', `->(${rx.toFixed(3)},${ry.toFixed(3)})`);
}

// ---------------------------------------------------------------- 光栅化
section('2. 光栅化与透视校正插值（101 讲5-6/9）');
{
  const tri = [
    { x: 10.3, y: 15.7, invW: 1, attrs: [1, 0, 0] },
    { x: 180.6, y: 30.2, invW: 1, attrs: [0, 1, 0] },
    { x: 60.9, y: 170.4, invW: 1, attrs: [0, 0, 1] },
  ];
  const analyticArea = K.triangleArea2D([10.3, 15.7], [180.6, 30.2], [60.9, 170.4]);
  const px1 = K.rasterizeTriangle(tri, { width: 200, height: 200, supersample: 1 });
  const px8 = K.rasterizeTriangle(tri, { width: 200, height: 200, supersample: 8 });
  const area1 = px1.reduce((s, p) => s + p.coverage, 0);
  const area8 = px8.reduce((s, p) => s + p.coverage, 0);
  console.log(`  [check/bypass] 解析面积=${analyticArea.toFixed(2)}  单采样覆盖=${area1.toFixed(2)} (误差${(100 * Math.abs(area1 - analyticArea) / analyticArea).toFixed(2)}%)  8x超采样=${area8.toFixed(2)} (误差${(100 * Math.abs(area8 - analyticArea) / analyticArea).toFixed(3)}%)`);
  ok(Math.abs(area8 - analyticArea) / analyticArea < 0.005, '超采样覆盖面积≈解析面积 (<0.5%)');
  ok(Math.abs(area8 - analyticArea) < Math.abs(area1 - analyticArea), '超采样比单采样更接近真值');
  // 重心坐标：质心处 lambda=1/3
  const centroid = [(10.3 + 180.6 + 60.9) / 3, (15.7 + 30.2 + 170.4) / 3];
  const lam = K.barycentric([10.3, 15.7], [180.6, 30.2], [60.9, 170.4], centroid);
  ok(lam.every((v) => near(v, 1 / 3, 1e-9)), '质心重心坐标=1/3');

  // 透视校正：眼空间平面 attr=x_eye，独立用射线-平面求交算真值
  const W = 200, H = 200, fov = Math.PI / 2;
  const m = K.perspectiveMatrix(fov, 1, 0.1, 100);
  const eye = [[-2, -1, -2], [2, -1, -2], [0, 2, -8]];
  const verts = eye.map((p) => {
    const pr = K.projectPoint(m, p);
    const [x, y] = K.viewportTransform(pr.ndc, W, H);
    return { x, y, invW: pr.invW, attrs: [p[0]] };
  });
  // 平面法线与方程 n·p = d
  const e1 = eye[1].map((v, i) => v - eye[0][i]);
  const e2 = eye[2].map((v, i) => v - eye[0][i]);
  const nrm = K.cross3(e1, e2);
  const dPlane = K.dot3(nrm, eye[0]);
  const truthAt = (px, py) => {
    const dir = K.eyeRayDirection(px, py, W, H, fov, 1);
    const t = dPlane / K.dot3(nrm, dir);
    return t * dir[0]; // x_eye 真值
  };
  for (const persp of [true, false]) {
    const pixels = K.rasterizeTriangle(verts, { width: W, height: H, perspectiveCorrect: persp });
    let maxErr = 0;
    for (const p of pixels) {
      if (p.coverage < 1) continue;
      maxErr = Math.max(maxErr, Math.abs(p.attrs[0] - truthAt(p.x + 0.5, p.y + 0.5)));
    }
    console.log(`  [check/bypass] ${persp ? '透视校正' : '仿射插值(bypass)'} attr=x_eye 最大误差=${maxErr.toExponential(3)}`);
    if (persp) ok(maxErr < 1e-6, '透视校正插值在平面上精确');
    else ok(maxErr > 0.05, '仿射插值误差显著 (>0.05，属性量程4)');
  }
}

// ---------------------------------------------------------------- BRDF
section('3. GGX D/G/F 与能量守恒（101 讲17 / 202 讲10）');
{
  for (const alpha of [0.2, 0.5, 1.0]) {
    const integral = K.ggxDProjectedIntegral(alpha, { nTheta: 256, nPhi: 64 });
    ok(near(integral, 1, 0.01), `D 归一化 ∫D(n·h)dω=1 alpha=${alpha}`, `=${integral.toFixed(4)}`);
  }
  // 互易性
  const n = [0, 0, 1];
  const l = K.normalize3([0.4, 0.2, 1]), v = K.normalize3([-0.3, 0.5, 1]);
  ok(near(K.ggxBRDF(n, l, v, 0.4, 0.04), K.ggxBRDF(n, v, l, 0.4, 0.04), 1e-12), 'BRDF 互易 fr(l,v)=fr(v,l)');
  ok(near(K.f0FromIOR(1.5), 0.04, 1e-9), '玻璃 F0=((1.5-1)/(1.5+1))^2=0.04');
  ok(near(K.f0FromIOR(1.33), 0.0201, 0.001), '水 F0≈0.020', `=${K.f0FromIOR(1.33).toFixed(4)}`);
  ok(K.fresnelSchlick(1, 0.04) === 0.04 && K.fresnelSchlick(0, 0.04) === 1, 'Schlick: 正入射=F0, 掠射=1');
  ok(K.MATERIAL_F0.gold[0] > 0.9 && K.MATERIAL_F0.glass[0] < 0.05, '金属 F0 高且带色 / 电介质 F0 低');
  // 白炉：单次散射方向反照率 <=1，且随 alpha 增大而漏能量
  const e005 = K.directionalAlbedoGGX(1, 0.05, 1, { nTheta: 512, nPhi: 64 });
  const e05 = K.directionalAlbedoGGX(1, 0.5, 1);
  const e10 = K.directionalAlbedoGGX(1, 1.0, 1);
  console.log(`  [check] 白炉 E(NoV=1): alpha=0.05 -> ${e005.toFixed(4)} | alpha=0.5 -> ${e05.toFixed(4)} | alpha=1 -> ${e10.toFixed(4)}`);
  ok(e005 <= 1.001 && e05 <= 1.001 && e10 <= 1.001, '白炉能量 <=1（不造能）');
  ok(e005 > 0.98, 'alpha->0 趋近理想镜面 E->1');
  ok(e10 < 0.5, 'alpha=1 单次散射漏掉一半以上能量（多重散射补偿的必要性）');
  // D 峰值随 alpha 变窄而升高（镜面极限）
  ok(K.ggxD(1, 0.05) > 50 * K.ggxD(1, 0.5), 'D 峰值 alpha=0.05 远高于 alpha=0.5',
    `${K.ggxD(1, 0.05).toFixed(1)} vs ${K.ggxD(1, 0.5).toFixed(2)}`);
  // Lambert π 因子
  const lam = K.hemisphereIntegrate((dir, NoL) => K.lambertBRDF(0.8) * NoL, { nTheta: 128, nPhi: 32 });
  const noPi = K.hemisphereIntegrate((dir, NoL) => 0.8 * NoL, { nTheta: 128, nPhi: 32 });
  console.log(`  [check/bypass] Lambert rho=0.8 半球积分=${lam.toFixed(4)} (真值0.8) | 漏除π=${noPi.toFixed(4)} (=${(noPi / lam).toFixed(3)}x)`);
  ok(near(lam, 0.8, 0.002), 'Lambert /π 后积分=albedo');
  ok(near(noPi / lam, Math.PI, 0.01), '漏除 π 过曝恰好 π 倍');
}

// ---------------------------------------------------------------- 多重散射
section('4. 多重散射补偿（202 讲10 Kulla-Conty）');
{
  const cache = {};
  for (const alpha of [0.5, 1.0]) {
    const ess = K.directionalAlbedoGGX(1, alpha, 1, { nTheta: 128, nPhi: 64 });
    const ms = K.hemisphereIntegrate(
      (dir, NoL) => K.multiscatterBRDF(NoL, 1, alpha, 1, cache) * NoL, { nTheta: 64, nPhi: 32 });
    console.log(`  [check/bypass] alpha=${alpha}: 单次=${ess.toFixed(4)} +补偿=${ms.toFixed(4)} = ${(ess + ms).toFixed(4)} (bypass关补偿=${ess.toFixed(4)})`);
    ok(near(ess + ms, 1, 0.01), `补偿后白炉回到 1 alpha=${alpha}`);
  }
  const msDielectric = K.hemisphereIntegrate(
    (dir, NoL) => K.multiscatterBRDF(NoL, 1, 1.0, 0.04, cache) * NoL, { nTheta: 64, nPhi: 32 });
  ok(msDielectric < 0.01, '电介质 F0=0.04 补偿量自动变小', `=${msDielectric.toFixed(5)}`);
}

// ---------------------------------------------------------------- split-sum
section('5. Split-sum BRDF LUT（202 讲5）');
{
  const [A05, B05] = K.integrateBRDFLUT(1, 0.05, 4096);
  ok(A05 + B05 > 0.99, 'roughness->0 时 A+B->1（镜面）', `=${(A05 + B05).toFixed(4)}`);
  let prev = Infinity, monotonic = true;
  for (const r of [0.1, 0.3, 0.5, 0.7, 1.0]) {
    const [A, B] = K.integrateBRDFLUT(1, r, 4096);
    if (A + B > prev + 0.005) monotonic = false;
    prev = A + B;
  }
  ok(monotonic, 'A+B 随 roughness 单调下降（能量漏损单调）');
  // 常量环境下 split-sum 分解是恒等式：F0*A+B 应等于直接积分（误差只剩采样）
  for (const [NoV, r] of [[0.5, 0.3], [0.5, 0.7], [0.2, 0.5]]) {
    const [A, B] = K.integrateBRDFLUT(NoV, r, 8192);
    const approx = 0.04 * A + B;
    const direct = K.directionalAlbedoGGX(NoV, r * r, 0.04);
    console.log(`  [check] NoV=${NoV} rough=${r}: LUT式=${approx.toFixed(4)} 直接积分=${direct.toFixed(4)} 差=${Math.abs(approx - direct).toExponential(2)}`);
    ok(Math.abs(approx - direct) < 0.005, `split-sum LUT 与直接积分一致 NoV=${NoV} r=${r}`);
  }
  const lut = K.generateBRDFLUT(8, 256);
  ok(lut.length === 8 && lut[0].length === 8 &&
     lut.flat().every(([A, B]) => A >= 0 && B >= 0 && A + B <= 1.01), 'LUT 8x8 形状与值域 [0,1]');
}

// ---------------------------------------------------------------- PCSS
section('6. PCSS 半影与 PCF 顺序（202 讲3-4）');
{
  ok(K.penumbraWidth(0.5, 5, 5) === 0, '接触处半影=0（接触影锐利）');
  ok(near(K.penumbraWidth(0.5, 5, 10), 0.5, 1e-12), '半影宽 = w_light*(dr-db)/db');
  ok(K.penumbraWidth(0.5, 2, 10) > K.penumbraWidth(0.5, 5, 10), '遮挡越靠近光源半影越宽');
  const bs = K.blockerSearch([3, 4, 9, 12], 10);
  ok(bs && near(bs.avgBlockerDepth, 16 / 3, 1e-9) && bs.blockerFraction === 0.75,
    'blocker search 平均遮挡深度', `avg=${bs?.avgBlockerDepth.toFixed(3)}`);
  ok(K.blockerSearch([11, 12], 10) === null, '无遮挡返回 null（全亮跳过滤波）');
  // PCF 顺序：先比较后平均 vs 先平均深度后比较（Jensen 坑）
  const depths = [1, 9], receiver = 5;
  const pcf = K.pcfAverage(depths.map((d) => (d < receiver ? 0 : 1)));
  const wrongOrder = (depths[0] + depths[1]) / 2 < receiver ? 0 : 1;
  console.log(`  [check/bypass] PCF先比较后平均=${pcf} | 先平均深度后比较(bypass)=${wrongOrder}`);
  ok(pcf === 0.5 && wrongOrder === 1, 'PCF 顺序不可换（滤波深度图系统性偏错）');
}

// ---------------------------------------------------------------- SH
section('7. 球谐投影/重建/旋转（202 讲6）');
{
  const cConst = K.projectSH(() => 1, 8192);
  ok(near(cConst[0], 2 * Math.sqrt(Math.PI), 0.01), '常数1投影 c00=2√π', `=${cConst[0].toFixed(4)}`);
  ok(cConst.slice(1).every((c) => Math.abs(c) < 0.01), '常数投影其余系数≈0');
  ok(near(K.reconstructSH(cConst, [0.3, 0.5, 0.8]), 1, 0.01), '常数重建精确');
  // 线性函数 f=z 在 l<=1 内精确
  const cLin = K.projectSH((d) => d[2], 8192);
  let maxErr = 0;
  for (const d of [[0, 0, 1], [1, 0, 0], K.normalize3([1, 2, 3]), K.normalize3([-2, 1, 0.5])]) {
    maxErr = Math.max(maxErr, Math.abs(K.reconstructSH(cLin, K.normalize3(d)) - K.normalize3(d)[2]));
  }
  ok(maxErr < 0.005, '线性函数 SH 重建精确', `maxErr=${maxErr.toExponential(2)}`);
  // 余弦卷积：均匀环境 L=1 的辐照度 = π（与 Lambert π 因子同源）
  const irr = K.shIrradianceCoeffs(cConst);
  ok(near(K.reconstructSH(irr, [0, 0, 1]), Math.PI, 0.02), '均匀环境辐照度=π');
  // 旋转：rotate 后重建 = 原函数在反向旋转方向的值
  const f = (d) => 1 + 0.5 * d[0] + 0.3 * d[0] * d[1] + 0.2 * d[1] * d[2];
  const coeffs = K.projectSH(f, 16384);
  const theta = 0.7;
  const rotated = K.rotateSHZ(coeffs, theta);
  let rotErr = 0;
  for (const d of [[1, 0, 0], [0, 1, 0], K.normalize3([1, 1, 1]), K.normalize3([-1, 2, 0.3])]) {
    const dir = K.normalize3(d);
    const back = [Math.cos(theta) * dir[0] + Math.sin(theta) * dir[1],
                  -Math.sin(theta) * dir[0] + Math.cos(theta) * dir[1], dir[2]];
    rotErr = Math.max(rotErr, Math.abs(K.reconstructSH(rotated, dir) - f(back)));
  }
  console.log(`  [check] SH 绕z旋转 ${theta}rad 重建最大误差=${rotErr.toExponential(2)}`);
  ok(rotErr < 0.01, 'SH 旋转与函数旋转等价（带内块对角）');
}

// ---------------------------------------------------------------- TAA
section('8. TAA resolve（202 讲12/14）');
{
  // 静止收敛（关钳制看纯指数累积）：误差按 (1-alpha)^t 衰减
  let hist = [[0, 0, 0]];
  const cur = [[1, 1, 1]];
  for (let t = 0; t < 28; t++) hist = K.taaResolve(cur, hist, 1, 1, { alpha: 0.1, clampHistory: false });
  const err28 = Math.abs(1 - hist[0][0]);
  console.log(`  [check] alpha=0.1 静止28帧后误差=${err28.toFixed(4)} (解析 0.9^28=${(0.9 ** 28).toFixed(4)})`);
  ok(near(err28, 0.9 ** 28, 1e-9), 'TAA 静止收敛服从 (1-alpha)^t');
  // 鬼影：突变后钳制使历史幅度有界
  const W = 5, H = 5;
  const before = Array.from({ length: W * H }, () => [0, 0, 0]);
  const after = Array.from({ length: W * H }, () => [1, 1, 1]);
  const clamped = K.taaResolve(after, before, W, H, { alpha: 0.1, clampHistory: true });
  const unclamped = K.taaResolve(after, before, W, H, { alpha: 0.1, clampHistory: false });
  console.log(`  [check/bypass] 突变1帧后: 钳制=${clamped[12][0].toFixed(3)} | 不钳制(bypass)=${unclamped[12][0].toFixed(3)} | 真值=1`);
  ok(clamped[12][0] > 0.99, '邻域钳制使鬼影1帧内基本消除（均匀区）');
  ok(unclamped[12][0] < 0.2, '不钳制鬼影显著（alpha=0.1 时只跟上10%）');
  // 方差削减：交替噪声输入，累积后方差下降
  let h2 = [[1, 1, 1]];
  const outs = [];
  for (let t = 0; t < 60; t++) {
    const c = [[1 + (t % 2 ? 0.5 : -0.5), 1, 1]];
    h2 = K.taaResolve(c, h2, 1, 1, { alpha: 0.1, clampHistory: false });
    if (t >= 30) outs.push(h2[0][0]);
  }
  const mean = outs.reduce((s, v) => s + v, 0) / outs.length;
  const variance = outs.reduce((s, v) => s + (v - mean) ** 2, 0) / outs.length;
  console.log(`  [check] 交替噪声方差: 输入=0.25 输出=${variance.toFixed(5)}`);
  ok(variance < 0.01, 'TAA 累积削减时域方差 >25x');
}

// ---------------------------------------------------------------- specular AA
section('9. Specular AA 法线方差->粗糙度');
{
  ok(K.specularAAAlpha(0.2, 0) === 0.2, '方差为零时修正恒等');
  const aFiltered = K.specularAAAlpha(0.1, 0.04);
  ok(near(aFiltered, Math.sqrt(0.01 + 0.04), 1e-12), "alpha'=sqrt(alpha^2+σ²)", `=${aFiltered.toFixed(4)}`);
  const dInt = K.ggxDProjectedIntegral(aFiltered, { nTheta: 256, nPhi: 64 });
  ok(near(dInt, 1, 0.01), '修正后 D 仍归一化（不造能不丢能）', `=${dInt.toFixed(4)}`);
  console.log(`  [check/bypass] D峰值: 原alpha=0.1 -> ${K.ggxD(1, 0.1).toFixed(2)} | 修正后alpha=${aFiltered.toFixed(3)} -> ${K.ggxD(1, aFiltered).toFixed(2)}`);
  ok(K.ggxD(1, aFiltered) < K.ggxD(1, 0.1) / 3, '修正后高光峰值下降、能量摊宽（治闪烁）');
  ok(K.normalVarianceFromGradients([0, 0, 0], [0, 0, 0]) === 0, '法线梯度为零方差为零');
  ok(K.specularAAAlpha(0.1, 10) <= Math.sqrt(0.01 + 0.25) + 1e-9, '方差 cap 防全场毛玻璃');
}

console.log(`\n==== ${passed} passed, ${failed} failed ====`);
process.exit(failed ? 1 : 0);
