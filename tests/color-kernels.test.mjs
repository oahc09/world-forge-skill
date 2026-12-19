// color-kernels.test.mjs — 解析/标准锚点断言。运行：node tests/color-kernels.test.mjs
// 锚点来源：原色 xy 标准定义值推导的矩阵（与通行查表值对照）、
// ST 2084 PQ 码值、BT.2100 HLG 分段点、Sharma ΔE2000 标准测试对。
// 往返误差阈值 <1e-4（任务判据），实测应远小于此（双精度解析互逆）。
import * as K from '../adapters/threejs/detail/color-kernels.js';

let passed = 0, failed = 0;
function ok(cond, name, detail = '') {
  if (cond) { passed++; console.log(`  PASS ${name} ${detail}`); }
  else { failed++; console.log(`  FAIL ${name} ${detail}`); }
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const near3 = (a, b, tol) => a.every((v, i) => near(v, b[i], tol));
const fmt3 = (v) => `(${v.map((x) => x.toFixed(4)).join(', ')})`;
const section = (s) => console.log(`\n== ${s}`);

// ---------------------------------------------------------------- 原色矩阵
section('1. 原色矩阵推导与互转（sRGB/P3/Rec2020/ACEScg）');
{
  // sRGB RGB->XYZ 与通行查表值对照（D65）
  const m = K.rgbToXyzMatrix('srgb');
  ok(near3([m[0], m[1], m[2]], [0.4124, 0.3576, 0.1805], 5e-4), 'sRGB 矩阵第一行≈查表', fmt3([m[0], m[1], m[2]]));
  ok(near3([m[3], m[4], m[5]], [0.2126, 0.7152, 0.0722], 5e-4), 'sRGB 亮度权重行≈(0.2126,0.7152,0.0722)', fmt3([m[3], m[4], m[5]]));
  // 不变量：白 (1,1,1) -> 白点 XYZ（Y=1）
  for (const space of ['srgb', 'p3', 'rec2020', 'acescg']) {
    const w = K.rgbToXyz([1, 1, 1], space);
    const expect = K.xyToXyz(K.COLOR_SPACES[space].white);
    ok(near3(w, expect, 1e-9), `${space} 白映射到其白点`, fmt3(w));
  }
  // 锚点：sRGB 红 (1,0,0) 在 P3 / Rec2020 / ACEScg 的坐标
  const redP3 = K.convertPrimaries([1, 0, 0], 'srgb', 'p3');
  ok(near3(redP3, [0.8225, 0.0332, 0.0171], 5e-4), 'sRGB 红在 P3 ≈(0.8225,0.0332,0.0171)', fmt3(redP3));
  const red2020 = K.convertPrimaries([1, 0, 0], 'srgb', 'rec2020');
  ok(near3(red2020, [0.6274, 0.0691, 0.0164], 5e-4), 'sRGB 红在 Rec2020 ≈(0.6274,0.0691,0.0164)', fmt3(red2020));
  const redCg = K.convertPrimaries([1, 0, 0], 'srgb', 'acescg');
  ok(near3(redCg, [0.6131, 0.0702, 0.0206], 5e-4), 'sRGB 红在 ACEScg（含 D65->ACES 白适应）≈(0.6131,0.0702,0.0206)', fmt3(redCg));
  // sRGB 红在更宽色域内应域内（宽色域包窄色域的红方向）
  ok(K.inGamut(redP3) && K.inGamut(red2020) && K.inGamut(redCg), 'sRGB 红在 P3/2020/ACEScg 均域内');
  // 反向：P3 红回 sRGB 必域外（负分量）——裁剪/映射的必要性锚点
  const p3RedInSrgb = K.convertPrimaries([1, 0, 0], 'p3', 'srgb');
  console.log(`  [check] P3 红在 sRGB=${fmt3(p3RedInSrgb)} 域外量=${K.outOfGamutAmount(p3RedInSrgb).toFixed(4)}`);
  ok(!K.inGamut(p3RedInSrgb) && p3RedInSrgb[1] < 0, 'P3 红在 sRGB 域外（绿分量为负）');
  // 白点适应：sRGB 白 -> ACEScg 应仍是白 (1,1,1)；不适应则偏（bypass 对照）
  const whiteCg = K.convertPrimaries([1, 1, 1], 'srgb', 'acescg');
  ok(near3(whiteCg, [1, 1, 1], 1e-9), '适应后 sRGB 白在 ACEScg 仍为 (1,1,1)', fmt3(whiteCg));
  const whiteNoAdapt = K.xyzToRgb(K.rgbToXyz([1, 1, 1], 'srgb'), 'acescg');
  console.log(`  [check/bypass] 白转 ACEScg: 适应=${fmt3(whiteCg)} | 不适应(bypass)=${fmt3(whiteNoAdapt)}`);
  ok(!near3(whiteNoAdapt, [1, 1, 1], 1e-3), '不适应白点明显偏色（bypass 证明适应在工作）');
  // 往返：任意色四空间环游回原值，误差 <1e-4
  const samples = [[0.8, 0.2, 0.1], [0.1, 0.5, 0.9], [0.18, 0.18, 0.18], [2.5, 0.4, 0.05]];
  let maxErr = 0;
  for (const c of samples) {
    let v = K.convertPrimaries(c, 'srgb', 'p3');
    v = K.convertPrimaries(v, 'p3', 'rec2020');
    v = K.convertPrimaries(v, 'rec2020', 'acescg');
    v = K.convertPrimaries(v, 'acescg', 'srgb');
    maxErr = Math.max(maxErr, ...v.map((x, i) => Math.abs(x - c[i])));
  }
  console.log(`  [check] 四空间环游往返最大误差=${maxErr.toExponential(2)}`);
  ok(maxErr < 1e-4, '原色互转往返误差 <1e-4');
  // primariesMatrix 与 convertPrimaries 一致
  const viaMatrix = K.applyMatrix3(K.primariesMatrix('srgb', 'rec2020'), [1, 0, 0]);
  ok(near3(viaMatrix, red2020, 1e-12), 'primariesMatrix 与 convertPrimaries 一致');
  ok(near3(K.convertPrimaries([0.3, 0.4, 0.5], 'p3', 'p3'), [0.3, 0.4, 0.5], 0), '同空间互转恒等');
}

// ---------------------------------------------------------------- 传递函数
section('2. sRGB / PQ / HLG 编解码');
{
  ok(K.srgbEncode(0) === 0 && near(K.srgbEncode(1), 1, 1e-12), 'sRGB 编码端点 0->0, 1->1');
  ok(near(K.srgbEncode(0.18), 0.4614, 5e-4), 'sRGB 编码 0.18 线性≈0.4614（中灰锚点）', `=${K.srgbEncode(0.18).toFixed(4)}`);
  ok(near(K.srgbDecode(0.5), 0.2140, 5e-4), 'sRGB 解码 0.5≈0.2140（非 0.25，gamma 近似误差锚点）', `=${K.srgbDecode(0.5).toFixed(4)}`);
  // 分段点连续：线性段与幂段在 0.0031308 处衔接
  ok(near(K.srgbEncode(0.0031308), 0.04045, 1e-4), 'sRGB 分段点 0.0031308->0.04045 连续');
  // gamma 2.2 近似 vs 真 sRGB 的暗部误差（bypass 对照：近似不是等价）
  const gammaApprox = 0.02 ** (1 / 2.2);
  console.log(`  [check/bypass] 线性 0.02 编码: 真sRGB=${K.srgbEncode(0.02).toFixed(4)} | gamma2.2近似=${gammaApprox.toFixed(4)}`);
  ok(Math.abs(K.srgbEncode(0.02) - gammaApprox) > 0.01, 'gamma2.2 近似暗部与真 sRGB 差 >0.01（不可混用）');
  // 负值保符号不 NaN（色域外信号）
  ok(K.srgbEncode(-0.1) < 0 && Number.isFinite(K.srgbEncode(-0.1)), 'sRGB 编码负线性保符号不 NaN');

  // PQ 锚点：1000 nit 码值
  ok(near(K.pqEncode(1000), 0.7518, 5e-4), 'PQ 1000 nit 码值≈0.7518', `=${K.pqEncode(1000).toFixed(4)} (10bit≈${(K.pqEncode(1000) * 1023).toFixed(0)})`);
  ok(near(K.pqEncode(100), 0.5081, 5e-4), 'PQ 100 nit（SDR 参考白量级）码值≈0.5081', `=${K.pqEncode(100).toFixed(4)}`);
  ok(near(K.pqEncode(10000), 1, 1e-12) && near(K.pqEncode(0), 0, 1e-6),
    'PQ 端点 0 nit->≈0（公式值 c1^m2≈7e-7，非严格 0）, 10000 nit->1', `pq(0)=${K.pqEncode(0).toExponential(2)}`);
  ok(near(K.pqDecode(K.pqEncode(1000)), 1000, 1e-6), 'PQ 1000 nit 往返精确');
  // PQ 是绝对曲线：码值 0.75 不是「75% 亮度」而是约 1000/10000
  console.log(`  [check] PQ 码值 0.7518 解码=${K.pqDecode(0.7518).toFixed(1)} nit（峰值 10000 的 10%）`);
  ok(K.pqDecode(0.7518) > 900 && K.pqDecode(0.7518) < 1100, 'PQ 码值 0.75≈1000 nit 而非 7500 nit');

  // HLG 锚点：分段点 E=1/12 -> 0.5，E=1 -> 1
  ok(near(K.hlgEncode(1 / 12), 0.5, 1e-9), 'HLG 分段点 1/12->0.5');
  ok(near(K.hlgEncode(1), 1, 1e-6), 'HLG 1->1（名义峰值）');
  ok(K.hlgEncode(0) === 0, 'HLG 0->0');
  ok(near(K.hlgDecode(0.5), 1 / 12, 1e-9), 'HLG 解码 0.5->1/12');

  // 三曲线往返误差 <1e-4（全程采样）
  let maxErr = 0;
  for (let i = 0; i <= 100; i++) {
    const t = i / 100;
    maxErr = Math.max(maxErr, Math.abs(K.srgbDecode(K.srgbEncode(t)) - t));
    maxErr = Math.max(maxErr, Math.abs(K.hlgDecode(K.hlgEncode(t)) - t));
    const nit = t * 4000;
    maxErr = Math.max(maxErr, Math.abs(K.pqDecode(K.pqEncode(nit)) - nit) / 4000);
  }
  console.log(`  [check] sRGB/HLG/PQ 往返最大误差(归一)=${maxErr.toExponential(2)}`);
  ok(maxErr < 1e-4, '三传递函数往返误差 <1e-4');
  // 逐通道三元组版与标量版一致
  ok(near3(K.srgbEncode3([0.18, 0.5, 1]), [K.srgbEncode(0.18), K.srgbEncode(0.5), 1], 1e-12),
    'srgbEncode3 逐通道与标量版一致');
}

// ---------------------------------------------------------------- 色域处置
section('3. 色域判定 / 裁剪 vs 压缩');
{
  ok(K.inGamut([0, 0.5, 1]) && !K.inGamut([-0.01, 0.5, 0.5]) && !K.inGamut([1.2, 0, 0]),
    'inGamut 边界判定');
  ok(K.outOfGamutAmount([0.5, 0.5, 0.5]) === 0 && near(K.outOfGamutAmount([-0.2, 0.5, 1.3]), 0.3, 1e-12),
    'outOfGamutAmount 取最大越界量');
  const out = K.convertPrimaries([1, 0, 0], 'p3', 'srgb'); // P3 红，sRGB 域外
  const clipped = K.clipToGamut(out);
  const compressed = K.compressToGamut(out, 'srgb');
  console.log(`  [check/bypass] P3红->sRGB 原始=${fmt3(out)} 裁剪=${fmt3(clipped)} 压缩=${fmt3(compressed)}`);
  ok(K.inGamut(clipped) && K.inGamut(compressed), '裁剪与压缩结果均域内');
  // 梯度塌陷对照：两个不同的域外色裁剪后同色，压缩后仍可分
  const out2 = K.convertPrimaries([0.95, 0.02, 0.02], 'p3', 'srgb');
  const clipDist = Math.hypot(...K.clipToGamut(out).map((v, i) => v - K.clipToGamut(out2)[i]));
  const compDist = Math.hypot(...compressed.map((v, i) => v - K.compressToGamut(out2, 'srgb')[i]));
  console.log(`  [check/bypass] 两域外红处置后间距: 裁剪=${clipDist.toFixed(4)} | 压缩=${compDist.toFixed(4)}`);
  ok(compDist > clipDist, '压缩保留域外梯度间距优于裁剪（死色块对照）');
  // 压缩保亮度 Y（灰轴混合不变量）
  const m = K.rgbToXyzMatrix('srgb');
  const Y = (c) => m[3] * c[0] + m[4] * c[1] + m[5] * c[2];
  ok(near(Y(compressed), Y(out), 1e-9), '压缩保亮度 Y 不变', `Y=${Y(out).toFixed(4)}->${Y(compressed).toFixed(4)}`);
  ok(near3(K.compressToGamut([0.2, 0.3, 0.4], 'srgb'), [0.2, 0.3, 0.4], 0), '域内色压缩恒等');
}

// ---------------------------------------------------------------- ACES 近似
section('4. ACES filmic 近似（现有链参考，非 RRT+ODT）');
{
  ok(K.acesFilmicApprox(0) === 0, 'ACES 近似 0->0');
  ok(near(K.acesFilmicApprox(0.18), 0.267, 0.01), 'ACES 近似中灰 0.18≈0.267（曝光标定锚点）',
    `=${K.acesFilmicApprox(0.18).toFixed(4)}`);
  let mono = true, prev = -1;
  for (let i = 0; i <= 200; i++) {
    const v = K.acesFilmicApprox((i / 200) * 16);
    if (v < prev - 1e-12 || v > 1) mono = false;
    prev = v;
  }
  ok(mono, 'ACES 近似单调且输出 ∈[0,1]（HDR 16x 不溢出）');
  ok(K.acesFilmicApprox(16) > 0.95, 'ACES 近似高光肩部滚降趋近 1', `=${K.acesFilmicApprox(16).toFixed(4)}`);
}

// ---------------------------------------------------------------- ΔE2000
section('5. Lab 与 ΔE2000（Sharma 标准测试对）');
{
  // Sharma/Wu/Dalal 测试对 #1
  const d1 = K.deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485]);
  ok(near(d1, 2.0425, 1e-3), 'ΔE2000 Sharma 对#1 ≈2.0425', `=${d1.toFixed(4)}`);
  const d2 = K.deltaE2000([50, 3.1571, -77.2803], [50, 0, -82.7485]);
  ok(near(d2, 2.8615, 1e-3), 'ΔE2000 Sharma 对#2 ≈2.8615', `=${d2.toFixed(4)}`);
  ok(K.deltaE2000([50, 10, -20], [50, 10, -20]) === 0, '同色 ΔE2000=0');
  ok(near(K.deltaE2000([30, 20, 10], [60, -10, 30]),
          K.deltaE2000([60, -10, 30], [30, 20, 10]), 1e-9), 'ΔE2000 对称');
  // 白/黑 Lab 锚点
  ok(near3(K.rgbToLab([1, 1, 1], 'srgb'), [100, 0, 0], 1e-6), 'sRGB 白 Lab=(100,0,0)');
  ok(near3(K.rgbToLab([0, 0, 0], 'srgb'), [0, 0, 0], 1e-9), '黑 Lab=(0,0,0)');
  // 同数值三元组在不同原色下是不同颜色：P3 红 vs sRGB 红真色差显著；
  // 但裁剪入 sRGB 后恰与 sRGB 红重合（ΔE=0）——裁剪把色域差整个吞掉，
  // 这正是死色块/梯度塌陷的数值证据，压缩则保留可测间距。
  const dReds = K.deltaE2000(K.rgbToLab([1, 0, 0], 'p3'), K.rgbToLab([1, 0, 0], 'srgb'));
  const p3RedAsSrgb = K.convertPrimaries([1, 0, 0], 'p3', 'srgb');
  const dClipped = K.deltaE2000Rgb(K.clipToGamut(p3RedAsSrgb), [1, 0, 0], 'srgb');
  const dCompressed = K.deltaE2000Rgb(K.compressToGamut(p3RedAsSrgb, 'srgb'), [1, 0, 0], 'srgb');
  console.log(`  [check/bypass] P3红 vs sRGB红真ΔE=${dReds.toFixed(2)} | 裁剪后ΔE=${dClipped.toFixed(2)} | 压缩后ΔE=${dCompressed.toFixed(2)}`);
  ok(dReds > 1, 'P3 红与 sRGB 红真色差可感知（ΔE>1，色域差不是免费的）');
  ok(dClipped === 0 && dCompressed > 0, '裁剪吞掉全部色域差（ΔE=0），压缩保留间距');
  // 往返色差：转换环游后 ΔE≈0（与 §1 往返误差互证）
  let v = K.convertPrimaries([0.7, 0.25, 0.15], 'srgb', 'acescg');
  v = K.convertPrimaries(v, 'acescg', 'srgb');
  ok(K.deltaE2000Rgb(v, [0.7, 0.25, 0.15], 'srgb') < 1e-4, '转换往返 ΔE2000 <1e-4');
}

console.log(`\n==== ${passed} passed, ${failed} failed ====`);
process.exit(failed ? 1 : 0);
