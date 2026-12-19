// detail/color-kernels — 色彩管理纯函数核（零依赖，引擎无关）
// 规格 spec/color-management.md。原色矩阵互转（sRGB/P3/Rec2020/ACEScg）、
// sRGB/PQ/HLG 编解码、色域内外判定、ΔE2000。单测 tests/color-kernels.test.mjs。
//
// 约定（全文件一致）：
//   * RGB 三元组一律为线性光（未编码）分量，除非函数名带 Encode/Decode
//     或参数名带 code/nit；编码值与线性值混用是本文件要防的第一类错。
//   * 矩阵为行优先 3x3 数组 m[row*3+col]，作用于列向量 p' = M p。
//   * 原色/白点 xy 为标准定义值（derived 分级，见 spec §2）；矩阵由
//     xy 现场推导，不硬编码抄表——抄表抄错一位无人能查，推导可单测锚定。
//   * 白点不同才做色适应（Bradford）；同为 D65 的 sRGB/P3/Rec2020
//     互转不适应，ACEScg（ACES 白 ~D60）与三者互转必适应，漏适应
//     白点会偏（单测以白点映射锚定）。

// ---------------------------------------------------------------------------
// 1. 原色与白点定义（标准定义值，derived）
//
// sRGB 与 Rec.709 原色相同、传递函数不同——「sRGB 空间」指原色+传递
// 函数的组合，「线性 Rec.709」只指原色。本文件键名 srgb 指原色组。
// Display P3 = P3 原色 + D65 白 + sRGB 传递函数；DCI-P3 是 DCI 白
// (0.314, 0.351) + gamma 2.6，勿混。ACEScg = AP1 原色 + ACES 白。
// ---------------------------------------------------------------------------
export const COLOR_SPACES = {
  srgb: {
    primaries: [[0.64, 0.33], [0.30, 0.60], [0.15, 0.06]],
    white: [0.3127, 0.3290], // D65
  },
  p3: { // Display P3
    primaries: [[0.680, 0.320], [0.265, 0.690], [0.150, 0.060]],
    white: [0.3127, 0.3290], // D65
  },
  rec2020: {
    primaries: [[0.708, 0.292], [0.170, 0.797], [0.131, 0.046]],
    white: [0.3127, 0.3290], // D65
  },
  acescg: { // AP1
    primaries: [[0.713, 0.293], [0.165, 0.830], [0.128, 0.044]],
    white: [0.32168, 0.33767], // ACES 白（约 D60）
  },
};

function spaceDef(name) {
  const def = COLOR_SPACES[name];
  if (!def) throw new Error(`color-kernels: unknown color space "${name}"`);
  return def;
}

// xy 色度 -> XYZ（Y=1 归一）。X = x/y，Z = (1-x-y)/y。
export function xyToXyz([x, y]) {
  if (!(y > 0)) throw new Error('xyToXyz: y must be > 0');
  return [x / y, 1, (1 - x - y) / y];
}

// ---------------------------------------------------------------------------
// 2. 3x3 矩阵工具与 RGB<->XYZ 矩阵推导
//
// 推导：原色列向量 P = [R G B]（各原色 XYZ，Y=1），白点 W。
// 求缩放 S 使 P·S = W（R+G+B 按 S 加权恰为白），则 RGB->XYZ = P·diag(S)。
// 不变量：(1,1,1) 映射到白点 XYZ；单原色 (1,0,0) 的色度回到其 xy。
// ---------------------------------------------------------------------------
export function applyMatrix3(m, v) {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

export function multiplyMatrix3(a, b) { // a·b，先作用 b
  const out = new Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
    }
  }
  return out;
}

export function invertMatrix3(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-15) throw new Error('invertMatrix3: singular matrix');
  const s = 1 / det;
  return [
    A * s, -(b * i - c * h) * s, (b * f - c * e) * s,
    B * s, (a * i - c * g) * s, -(a * f - c * d) * s,
    C * s, -(a * h - b * g) * s, (a * e - b * d) * s,
  ];
}

const matrixCache = new Map();

export function rgbToXyzMatrix(space) {
  if (matrixCache.has(space)) return matrixCache.get(space);
  const { primaries, white } = spaceDef(space);
  const cols = primaries.map(xyToXyz);
  // P 列为原色 XYZ
  const P = [
    cols[0][0], cols[1][0], cols[2][0],
    cols[0][1], cols[1][1], cols[2][1],
    cols[0][2], cols[1][2], cols[2][2],
  ];
  const S = applyMatrix3(invertMatrix3(P), xyToXyz(white));
  const M = [
    P[0] * S[0], P[1] * S[1], P[2] * S[2],
    P[3] * S[0], P[4] * S[1], P[5] * S[2],
    P[6] * S[0], P[7] * S[1], P[8] * S[2],
  ];
  matrixCache.set(space, M);
  return M;
}

export function xyzToRgbMatrix(space) {
  return invertMatrix3(rgbToXyzMatrix(space));
}

export function rgbToXyz(rgb, space) {
  return applyMatrix3(rgbToXyzMatrix(space), rgb);
}

export function xyzToRgb(xyz, space) {
  return applyMatrix3(xyzToRgbMatrix(space), xyz);
}

// ---------------------------------------------------------------------------
// 3. Bradford 色适应（白点不同时）
//
// 机制：XYZ -> 锥响应（Bradford 矩阵）-> 按源/目标白点锥响应逐通道
// 缩放 -> 逆变换。不变量：源白点精确映射到目标白点；源=目标时恒等。
// Bradford 矩阵系数为标准定义值（derived）。
// ---------------------------------------------------------------------------
export const BRADFORD = [
  0.8951, 0.2664, -0.1614,
  -0.7502, 1.7135, 0.0367,
  0.0389, -0.0685, 1.0296,
];

export function chromaticAdaptationMatrix(fromWhiteXy, toWhiteXy) {
  if (fromWhiteXy[0] === toWhiteXy[0] && fromWhiteXy[1] === toWhiteXy[1]) {
    return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  }
  const src = applyMatrix3(BRADFORD, xyToXyz(fromWhiteXy));
  const dst = applyMatrix3(BRADFORD, xyToXyz(toWhiteXy));
  const scale = [
    dst[0] / src[0], 0, 0,
    0, dst[1] / src[1], 0,
    0, 0, dst[2] / src[2],
  ];
  return multiplyMatrix3(invertMatrix3(BRADFORD), multiplyMatrix3(scale, BRADFORD));
}

// 线性 RGB 原色互转：from 空间 -> XYZ ->（白点不同则适应）-> to 空间。
// 结果可含负分量或 >1，那是色域外信号，不是错误——裁剪/映射是
// 调用方在出口变换里的显式决定（spec §6），核函数不偷偷裁。
export function convertPrimaries(rgb, from, to) {
  if (from === to) return [...rgb];
  const adapt = chromaticAdaptationMatrix(spaceDef(from).white, spaceDef(to).white);
  const xyz = applyMatrix3(adapt, rgbToXyz(rgb, from));
  return xyzToRgb(xyz, to);
}

export function primariesMatrix(from, to) {
  if (from === to) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const adapt = chromaticAdaptationMatrix(spaceDef(from).white, spaceDef(to).white);
  return multiplyMatrix3(xyzToRgbMatrix(to), multiplyMatrix3(adapt, rgbToXyzMatrix(from)));
}

// ---------------------------------------------------------------------------
// 4. 传递函数编解码（逐通道，标量版 + 三元组版）
//
// 逐通道纪律：编码/解码对每个颜色通道独立施加同一标量曲线；alpha
// 永不编码；法线/粗糙度等数据贴图不解码（spec §3）。负线性值
// （色域外）在 sRGB 曲线下用线性段延拓保符号，避免 pow(负数)=NaN
// 把色域外信号变成黑洞。
// ---------------------------------------------------------------------------
export function srgbDecode(c) { // 编码值 -> 线性
  const a = Math.abs(c);
  const v = a <= 0.04045 ? a / 12.92 : ((a + 0.055) / 1.055) ** 2.4;
  return c < 0 ? -v : v;
}

export function srgbEncode(l) { // 线性 -> 编码值
  const a = Math.abs(l);
  const v = a <= 0.0031308 ? 12.92 * a : 1.055 * a ** (1 / 2.4) - 0.055;
  return l < 0 ? -v : v;
}

// PQ（SMPTE ST 2084 / BT.2100）：绝对亮度曲线，码值 1.0 = 10000 nit。
// 与 sRGB 的相对曲线本质不同：PQ 编码前必须先把线性值标定到 nit
// （spec §8 峰值标定），直接把 tonemap 后的 [0,1] 喂 PQ 是把
// 画面峰值宣称为 10000 nit。
const PQ_M1 = 2610 / 16384;
const PQ_M2 = (2523 / 4096) * 128;
const PQ_C1 = 3424 / 4096;
const PQ_C2 = (2413 / 4096) * 32;
const PQ_C3 = (2392 / 4096) * 32;

export function pqEncode(nit) { // nit -> 码值 [0,1]
  const L = Math.max(0, nit) / 10000;
  const Lp = L ** PQ_M1;
  return ((PQ_C1 + PQ_C2 * Lp) / (1 + PQ_C3 * Lp)) ** PQ_M2;
}

export function pqDecode(code) { // 码值 [0,1] -> nit
  const c = Math.min(1, Math.max(0, code));
  const cp = c ** (1 / PQ_M2);
  const num = Math.max(cp - PQ_C1, 0);
  const den = PQ_C2 - PQ_C3 * cp;
  return 10000 * (num / den) ** (1 / PQ_M1);
}

// HLG（BT.2100）：相对曲线，场景线性 E∈[0,1]（1 = 名义峰值，
// 标称 1000 nit，实际显示亮度由显示端 OOTF 决定，spec §8）。
// OETF 分段：E<=1/12 平方根段，其上对数段；两段在 E=1/12 处
// 值（0.5）与斜率连续。
const HLG_A = 0.17883277;
const HLG_B = 1 - 4 * HLG_A; // 0.28466892
const HLG_C = 0.5 - HLG_A * Math.log(4 * HLG_A); // 0.55991073

export function hlgEncode(e) { // 场景线性 [0,1] -> 码值 [0,1]
  const v = Math.max(0, e);
  return v <= 1 / 12 ? Math.sqrt(3 * v) : HLG_A * Math.log(12 * v - HLG_B) + HLG_C;
}

export function hlgDecode(code) { // 码值 [0,1] -> 场景线性
  const c = Math.max(0, code);
  return c <= 0.5 ? (c * c) / 3 : (Math.exp((c - HLG_C) / HLG_A) + HLG_B) / 12;
}

const map3 = (fn) => (rgb) => [fn(rgb[0]), fn(rgb[1]), fn(rgb[2])];
export const srgbDecode3 = map3(srgbDecode);
export const srgbEncode3 = map3(srgbEncode);
export const pqEncode3 = map3(pqEncode);
export const pqDecode3 = map3(pqDecode);
export const hlgEncode3 = map3(hlgEncode);
export const hlgDecode3 = map3(hlgDecode);

// ---------------------------------------------------------------------------
// 5. ACES filmic 近似（Narkowicz 拟合）——衔接现有链的参考实现
//
// 这是逐通道有理函数拟合，**不是** ACES RRT+ODT：无色域映射、无
// 红色修正/辉光修正，高饱和色相会漂移（蓝->紫一类）。现有链
// 「线性 HDR -> ACES -> sRGB」用的就是这一档（spec §7 对照）。
// 系数为拟合值（tuned）。输入为曝光后线性值，逐通道施加。
// ---------------------------------------------------------------------------
export function acesFilmicApprox(x) {
  const v = Math.max(0, x);
  return Math.min(1, Math.max(0, (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14)));
}
export const acesFilmicApprox3 = map3(acesFilmicApprox);

// ---------------------------------------------------------------------------
// 6. 色域内外判定与两种出口处置（裁剪 vs 压缩，spec §6）
//
// 判定口径：线性 RGB 全分量 ∈ [0,1]（含 eps 容差）为域内。
// 注意 >1 既可能是色域外也可能是 HDR 亮度未 tonemap——判定须在
// 出口变换的声明位置做（tonemap 后、编码前），位置错判定无意义。
// ---------------------------------------------------------------------------
export function inGamut(rgb, eps = 0) {
  return rgb.every((v) => v >= -eps && v <= 1 + eps);
}

// 域外量：最负分量与最大超 1 分量（0 = 域内）。验收时报分布
// （域外像素占比 + 域外量分位），不只报「有没有」。
export function outOfGamutAmount(rgb) {
  return Math.max(0, -Math.min(...rgb), Math.max(...rgb) - 1);
}

// 裁剪：逐通道钳到 [0,1]。最便宜，代价是色相漂移 + 饱和梯度压成
// 死色块（相邻域外色裁成同色）。只配「域外量小且非主体」的情形。
export function clipToGamut(rgb) {
  return rgb.map((v) => Math.min(1, Math.max(0, v)));
}

// 压缩（参考实现）：沿「等亮度灰轴」向灰点收缩色度——与灰
// [Y,Y,Y] 线性混合保亮度 Y（混合两端 Y 相同），二分求最大
// 保留比例。保色相方向、保亮度，代价是去饱和；梯度不塌。
// Y 用目标空间的亮度权重（rgbToXyz 矩阵第二行）。
export function compressToGamut(rgb, space = 'srgb') {
  if (inGamut(rgb)) return [...rgb];
  const m = rgbToXyzMatrix(space);
  const Y = m[3] * rgb[0] + m[4] * rgb[1] + m[5] * rgb[2];
  const gray = Math.min(1, Math.max(0, Y));
  let lo = 0, hi = 1; // lo 可行（灰点域内），hi 不可行
  for (let i = 0; i < 40; i++) {
    const t = (lo + hi) / 2;
    const mixed = rgb.map((v) => gray + (v - gray) * t);
    if (inGamut(mixed)) lo = t; else hi = t;
  }
  return rgb.map((v) => gray + (v - gray) * lo);
}

// ---------------------------------------------------------------------------
// 7. CIE Lab 与 ΔE2000（验收度量，spec §10）
//
// XYZ -> Lab 以参考白点归一（默认 D65，与 sRGB/P3/Rec2020 白一致；
// ACEScg 颜色先 convertPrimaries 到 D65 空间再算，或传其白点）。
// ΔE2000 按 Sharma/Wu/Dalal 公式实现，单测以其标准测试对锚定。
// ---------------------------------------------------------------------------
function labF(t) {
  const d = 6 / 29;
  return t > d ** 3 ? Math.cbrt(t) : t / (3 * d * d) + 4 / 29;
}

export function xyzToLab(xyz, whiteXy = COLOR_SPACES.srgb.white) {
  const w = xyToXyz(whiteXy);
  const fx = labF(xyz[0] / w[0]);
  const fy = labF(xyz[1] / w[1]);
  const fz = labF(xyz[2] / w[2]);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function rgbToLab(rgb, space = 'srgb') {
  return xyzToLab(rgbToXyz(rgb, space), spaceDef(space).white);
}

export function deltaE2000(lab1, lab2) {
  const [L1, a1, b1] = lab1;
  const [L2, a2, b2] = lab2;
  const rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cbar = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cbar ** 7 / (Cbar ** 7 + 25 ** 7)));
  const a1p = a1 * (1 + G);
  const a2p = a2 * (1 + G);
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const hue = (ap, b) => {
    if (ap === 0 && b === 0) return 0;
    const h = Math.atan2(b, ap) / rad;
    return h < 0 ? h + 360 : h;
  };
  const h1p = hue(a1p, b1);
  const h2p = hue(a2p, b2);
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp;
  if (C1p * C2p === 0) dhp = 0;
  else if (Math.abs(h2p - h1p) <= 180) dhp = h2p - h1p;
  else dhp = h2p - h1p + (h2p - h1p > 180 ? -360 : 360);
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad);
  const Lbarp = (L1 + L2) / 2;
  const Cbarp = (C1p + C2p) / 2;
  let hbarp;
  if (C1p * C2p === 0) hbarp = h1p + h2p;
  else if (Math.abs(h1p - h2p) <= 180) hbarp = (h1p + h2p) / 2;
  else hbarp = (h1p + h2p + (h1p + h2p < 360 ? 360 : -360)) / 2;
  const T = 1
    - 0.17 * Math.cos((hbarp - 30) * rad)
    + 0.24 * Math.cos(2 * hbarp * rad)
    + 0.32 * Math.cos((3 * hbarp + 6) * rad)
    - 0.20 * Math.cos((4 * hbarp - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hbarp - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cbarp ** 7 / (Cbarp ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lbarp - 50) ** 2) / Math.sqrt(20 + (Lbarp - 50) ** 2);
  const Sc = 1 + 0.045 * Cbarp;
  const Sh = 1 + 0.015 * Cbarp * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt(
    (dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2
    + Rt * (dCp / Sc) * (dHp / Sh),
  );
}

// 线性 RGB 两色色差：先各自转 Lab（同空间）再 ΔE2000。
// 跨空间比较先 convertPrimaries 统一到同一空间——直接拿不同
// 原色的同数值三元组比 ΔE 是把色域差误报成色差。
export function deltaE2000Rgb(rgb1, rgb2, space = 'srgb') {
  return deltaE2000(rgbToLab(rgb1, space), rgbToLab(rgb2, space));
}
