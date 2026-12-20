// systems/lighting2d @bound — 2D 光照与程序化法线 CPU oracle（原创参考实现）
//
// 定位：spec/lighting-2d.md 的纯函数核。无 THREE 依赖、无 DOM、无 GPU，
// 可在 Node headless 直接跑，用作 GPU/引擎实现对照的解析真值基准。
// 它不是渲染器：不做排序合成、不分配 RT、不承诺帧率。移植到引擎时
// 保留本文件的数学语义，把逐像素循环换成 shader / compute 即可。
//
// 坐标约定（全文件一致，改动即破坏契约）：
//   世界：x 向右，y 向上，z 朝观察者。法线 N = normalize(-dh/dx, -dh/dy, 1)。
//   数组：row-major，index = y * width + x。默认 rowDirection 'up' 表示
//   row 0 是数学 y 最小行；贴图数据（row 0 在顶部）传 'down'，gy 自动翻号。
//   颜色：一律线性空间 RGB（HDR 可 >1）。sRGB 只在输入解码/输出编码出现。
//   单位：dx/dy 是每 texel 的物理步长（与 height 同单位），range/radius
//   与 point 坐标同单位。强度是无量纲线性倍率，不是物理流明。
//
// 来源纪律：机制原理蒸馏自公开研究（见 spec/lighting-2d.md 来源表），
// 全部原创实现，未移植任何第三方代码，未复制预设值。

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const clamp01 = v => clamp(v, 0, 1);

/* ---------------- 向量小工具 ---------------- */

export function normalize3(v) {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (!(len > 0) || !Number.isFinite(len)) return [0, 0, 1];
  return [v[0] / len, v[1] / len, v[2] / len];
}

export function angleBetweenDeg(a, b) {
  const na = normalize3(a), nb = normalize3(b);
  const d = clamp(na[0] * nb[0] + na[1] * nb[1] + na[2] * nb[2], -1, 1);
  return Math.acos(d) * 180 / Math.PI;
}

/* 高度梯度 -> 法线。gx = dh/dx，gy = dh/dy（无量纲斜率）。 */
export function normalFromGradient(gx, gy) {
  return normalize3([-gx, -gy, 1]);
}

/* ---------------- 高度场梯度与法线 ----------------
   三种导数核在单位坡（h = x，dx = 1）上增益恒为 1：
     central: (hR - hL) / (2 dx)
     sobel:   加权差 / (8 dx)    权重 [1,2,1]
     scharr:  加权差 / (32 dx)   权重 [3,10,3]
   未归一化的原始权重会让同一 strength 在三核间差 8 倍 / 32 倍，
   这是已知反模式（spec §12），测试里有负对照锁死。
   boundary: 'clamp' 复制边缘（Neumann，坡度在边框减半但非零向量）
             'wrap'  周期平铺（可平铺纹理）
             'flat'  边框像素该轴梯度为 0（法线朝 +z，仍是单位向量）
   任何边界策略都不得产出零法线：1x1 / 2x2 输入也必须有单位法线。 */

const KERNEL_WEIGHTS = {
  central: null,
  sobel: [1, 2, 1],
  scharr: [3, 10, 3],
};
const KERNEL_NORM = { central: 2, sobel: 8, scharr: 32 };

function sampleField(field, width, height, x, y, boundary) {
  if (boundary === 'wrap') {
    const wx = ((x % width) + width) % width;
    const wy = ((y % height) + height) % height;
    return field[wy * width + wx];
  }
  const cx = clamp(x, 0, width - 1);
  const cy = clamp(y, 0, height - 1);
  return field[cy * width + cx];
}

export function heightGradient(field, width, height, opts = {}) {
  const kernel = opts.kernel ?? 'central';
  if (!(kernel in KERNEL_NORM)) throw new Error(`unknown kernel: ${kernel}`);
  const dx = opts.dx ?? 1;          // 物理单位 / texel（x 向）
  const dy = opts.dy ?? dx;         // 物理单位 / texel（y 向）
  const boundary = opts.boundary ?? 'clamp';
  const rowSign = (opts.rowDirection ?? 'up') === 'down' ? -1 : 1;
  const gx = new Float64Array(width * height);
  const gy = new Float64Array(width * height);
  const w = KERNEL_WEIGHTS[kernel];
  const norm = KERNEL_NORM[kernel];
  const at = (x, y) => sampleField(field, width, height, x, y, boundary);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (kernel === 'central') {
        gx[i] = boundary === 'flat' && (x === 0 || x === width - 1)
          ? 0 : (at(x + 1, y) - at(x - 1, y)) / (norm * dx);
        gy[i] = boundary === 'flat' && (y === 0 || y === height - 1)
          ? 0 : (at(x, y + 1) - at(x, y - 1)) / (norm * dy);
      } else {
        let sx = 0, sy = 0;
        for (let k = -1; k <= 1; k++) {
          sx += w[k + 1] * (at(x + 1, y + k) - at(x - 1, y + k));
          sy += w[k + 1] * (at(x + k, y + 1) - at(x + k, y - 1));
        }
        gx[i] = boundary === 'flat' && (x === 0 || x === width - 1)
          ? 0 : sx / (norm * dx);
        gy[i] = boundary === 'flat' && (y === 0 || y === height - 1)
          ? 0 : sy / (norm * dy);
      }
      gy[i] *= rowSign;
    }
  }
  return { gx, gy };
}

/* 高度场 -> 法线场。heightScale 把高度单位换算到与 dx 相同的物理单位；
   同一纹理在不同分辨率/显示尺寸下要保持坡度一致，靠的是 dx 与
   heightScale 的物理定义，不是靠调 strength 凑。strength 是艺术倍率。 */
export function heightToNormals(field, width, height, opts = {}) {
  const strength = opts.strength ?? 1;
  const heightScale = opts.heightScale ?? 1;
  const { gx, gy } = heightGradient(field, width, height, opts);
  const out = new Float64Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const n = normalFromGradient(gx[i] * heightScale * strength,
      gy[i] * heightScale * strength);
    out[i * 3] = n[0]; out[i * 3 + 1] = n[1]; out[i * 3 + 2] = n[2];
  }
  return out;
}

/* ---------------- 精确 EDT 与 JFA ----------------
   两种 SDF 不要混（spec §6）：sprite 局部轮廓距离（本节，可缓存、
   与光无关）vs 场景遮挡 SDF（随相机/几何变，供阴影与传输查询）。
   EDT 是 CPU 精确基准；JFA 是 GPU 近似传播，误差集中在种子竞争
   边界与细结构。高估距离会让 sphere tracing 跨过薄遮挡漏光，
   所以 JFA 结果不能默认当保守距离用。 */

function dt1d(f, spacing) {
  // 一维平方距离变换（抛物线下包络），f 为初始平方距离。
  const n = f.length;
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  let k = 0;
  v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + (q * spacing) ** 2) - (f[v[k]] + (v[k] * spacing) ** 2))
      / (2 * spacing * spacing * (q - v[k]));
    while (s <= z[k]) {
      k--;
      s = ((f[q] + (q * spacing) ** 2) - (f[v[k]] + (v[k] * spacing) ** 2))
        / (2 * spacing * spacing * (q - v[k]));
    }
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = (q - v[k]) * spacing;
    d[q] = dq * dq + f[v[k]];
  }
  return d;
}

/* 到最近种子像素中心的精确欧氏距离（物理单位）。seedMask 非零为种子。
   无种子时返回 Infinity（调用方必须处理空 mask，不得当 0 用）。 */
export function edtToSeeds(seedMask, width, height, opts = {}) {
  const dx = opts.dx ?? 1, dy = opts.dy ?? dx;
  const INF = 1e18;
  let cur = new Float64Array(width * height);
  for (let i = 0; i < cur.length; i++) cur[i] = seedMask[i] ? 0 : INF;
  // 先沿 x 逐行，再沿 y 逐列（可分离）。
  const row = new Float64Array(width);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) row[x] = cur[y * width + x];
    const d = dt1d(row, dx);
    for (let x = 0; x < width; x++) cur[y * width + x] = d[x];
  }
  const col = new Float64Array(height);
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) col[y] = cur[y * width + x];
    const d = dt1d(col, dy);
    for (let y = 0; y < height; y++) cur[y * width + x] = d[y];
  }
  const out = new Float64Array(width * height);
  for (let i = 0; i < out.length; i++) {
    out[i] = cur[i] >= INF / 2 ? Infinity : Math.sqrt(cur[i]);
  }
  return out;
}

/* 有符号距离：内部为正（到背景的距离），外部为负（到前景的距离）。
   距离量到像素中心；轮廓（像素边）约在 |d| = 0.5 texel 处。 */
export function signedDistanceField(mask, width, height, opts = {}) {
  const bg = new Uint8Array(width * height);
  const fg = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) fg[i] = 1; else bg[i] = 1;
  }
  const dIn = edtToSeeds(bg, width, height, opts);
  const dOut = edtToSeeds(fg, width, height, opts);
  const out = new Float64Array(width * height);
  for (let i = 0; i < out.length; i++) out[i] = mask[i] ? dIn[i] : -dOut[i];
  return out;
}

/* Jump Flood 近似：种子坐标以递减步长传播。返回到背景的近似距离与
   种子索引，供与 EDT 对照误差。extraPass 在步长 1 后再跑一轮步长 1
   （JFA+1 思路），只降误差不保证精确。 */
export function jfaDistanceToBackground(mask, width, height, opts = {}) {
  const dx = opts.dx ?? 1, dy = opts.dy ?? dx;
  let seed = new Int32Array(width * height).fill(-1);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) seed[y * width + x] = y * width + x;
    }
  }
  const dist2 = (i, s) => {
    if (s < 0) return Infinity;
    const px = i % width, py = (i / width) | 0;
    const sx = s % width, sy = (s / width) | 0;
    return ((px - sx) * dx) ** 2 + ((py - sy) * dy) ** 2;
  };
  let step = 1;
  while (step * 2 < Math.max(width, height)) step *= 2;
  const steps = [];
  for (let s = step; s >= 1; s = (s / 2) | 0) {
    steps.push(s);
    const next = Int32Array.from(seed);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        let best = seed[i], bestD = dist2(i, best);
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const nx = x + ox * s, ny = y + oy * s;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const cand = seed[ny * width + nx];
            const cd = dist2(i, cand);
            if (cd < bestD) { bestD = cd; best = cand; }
          }
        }
        next[i] = best;
      }
    }
    seed = next;
    if (s === 1) break;
  }
  if (opts.extraPass) {
    steps.push(1);
    const next = Int32Array.from(seed);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        let best = seed[i], bestD = dist2(i, best);
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const nx = x + ox, ny = y + oy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const cand = seed[ny * width + nx];
            const cd = dist2(i, cand);
            if (cd < bestD) { bestD = cd; best = cand; }
          }
        }
        next[i] = best;
      }
    }
    seed = next;
  }
  const distance = new Float64Array(width * height);
  for (let i = 0; i < distance.length; i++) {
    distance[i] = mask[i] ? Math.sqrt(dist2(i, seed[i])) : 0;
  }
  return { distance, seedIndex: seed, steps };
}

/* ---------------- Alpha 距离剖面法线 ----------------
   alpha 是覆盖率不是高度。轮廓内距离 d 决定剖面参数 t = d / radius，
   高度 h = H * profile(t)，梯度 ∇h = (H / radius) * profile'(t) * ∇d。
   圆剖面 profile(t) = sqrt(2t - t^2) 在 t -> 0 导数发散（轮廓处
   切线竖直），必须正则化：regularization δ 把分母换成
   sqrt(2t - t^2 + δ^2)，导数上限约 1/δ，再叠 maxDerivative 硬钳。
   δ 与钳值都是艺术/数值参数（tuned），不是物理常数。 */

export function profileHeight(t, profile = 'round', opts = {}) {
  const u = clamp01(t);
  const delta = opts.regularization ?? 0.08;
  switch (profile) {
    case 'linear': return u;
    case 'smoothstep': return u * u * (3 - 2 * u);
    case 'concave': return u * u;
    case 'round': {
      const raw = Math.sqrt(Math.max(0, 2 * u - u * u + delta * delta)) - delta;
      const top = Math.sqrt(1 + delta * delta) - delta;
      return raw / top;
    }
    default: throw new Error(`unknown profile: ${profile}`);
  }
}

export function profileDerivative(t, profile = 'round', opts = {}) {
  const u = clamp01(t);
  const delta = opts.regularization ?? 0.08;
  const maxD = opts.maxDerivative ?? 16;
  let d;
  switch (profile) {
    case 'linear': d = u >= 1 ? 0 : 1; break;
    case 'smoothstep': d = 6 * u * (1 - u); break;
    case 'concave': d = 2 * u; break;
    case 'round': {
      const top = Math.sqrt(1 + delta * delta) - delta;
      d = (1 - u) / (Math.sqrt(Math.max(0, 2 * u - u * u) + delta * delta) * top);
      break;
    }
    default: throw new Error(`unknown profile: ${profile}`);
  }
  return clamp(d, 0, maxD);
}

/* alpha -> 剖面法线。radius / height 与 dx 同物理单位。
   contourOffset（默认 0.5 texel）把像素中心距离修正到轮廓边。
   透明区法线给平法线（覆盖率为 0 时不应参与受光，但不得是零向量）。 */
export function alphaProfileNormals(alpha, width, height, opts = {}) {
  const threshold = opts.threshold ?? 0.5;
  const radius = opts.radius ?? 8;        // 剖面过渡宽（物理单位）
  const depth = opts.depth ?? radius;     // 剖面高度 H（物理单位）
  const profile = opts.profile ?? 'round';
  const dx = opts.dx ?? 1, dy = opts.dy ?? dx;
  const offset = opts.contourOffset ?? 0.5 * Math.min(dx, dy);
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) mask[i] = alpha[i] >= threshold ? 1 : 0;
  const bg = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) bg[i] = mask[i] ? 0 : 1;
  const dist = edtToSeeds(bg, width, height, { dx, dy });
  const { gx, gy } = heightGradient(dist, width, height,
    { kernel: 'central', dx, dy, boundary: 'clamp', rowDirection: opts.rowDirection });
  const out = new Float64Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    if (!mask[i] || !Number.isFinite(dist[i])) {
      out[i * 3 + 2] = 1;
      continue;
    }
    const t = clamp01(Math.max(0, dist[i] - offset) / radius);
    const slope = (depth / radius) * profileDerivative(t, profile, opts)
      * (opts.strength ?? 1);
    const gl = Math.hypot(gx[i], gy[i]);
    const ux = gl > 1e-9 ? gx[i] / gl : 0;
    const uy = gl > 1e-9 ? gy[i] / gl : 0;
    const n = normalFromGradient(ux * slope, uy * slope);
    out[i * 3] = n[0]; out[i * 3 + 1] = n[1]; out[i * 3 + 2] = n[2];
  }
  return { normals: out, distance: dist, mask };
}

/* ---------------- RNM 法线融合 ----------------
   已编码法线不能直接相加。RNM（reoriented normal mapping）把 detail
   法线重定向到 base 表面朝向：detail 平坦时输出恒等于 base（单位元），
   这是可测不变量。高度可微且同单位时优先先加高度/梯度再求法线。 */
export function rnmCombine(base, detail, strength = 1) {
  const b = normalize3(base);
  const d = normalize3([detail[0] * strength, detail[1] * strength, detail[2]]);
  const tx = b[0], ty = b[1], tz = b[2] + 1;
  if (Math.abs(tz) < 1e-6) return d;
  const ux = -d[0], uy = -d[1], uz = d[2];
  const f = (tx * ux + ty * uy + tz * uz) / tz;
  return normalize3([tx * f - ux, ty * f - uy, tz * f - uz]);
}

/* ---------------- 法线变换 ----------------
   局部 -> 世界的 xy 线性映射 A（镜像/旋转/非均匀缩放/atlas 旋转的
   组合）作用到法线时用逆转置：n_xy' = A^{-T} n_xy，z 不变（高度场
   嵌入 diag(A, 1) 的逆转置）。只翻 UV 不翻法线是反模式。 */
export function transformNormal2D(normal, a) {
  // a = [a00, a01, a10, a11]，映射 [x, y] -> [a00 x + a01 y, a10 x + a11 y]
  const det = a[0] * a[3] - a[1] * a[2];
  if (Math.abs(det) < 1e-12) throw new Error('singular normal transform');
  const nx = (a[3] * normal[0] - a[2] * normal[1]) / det;
  const ny = (-a[1] * normal[0] + a[0] * normal[1]) / det;
  return normalize3([nx, ny, normal[2]]);
}

export const mirrorNormalX = n => transformNormal2D(n, [-1, 0, 0, 1]);
export const mirrorNormalY = n => transformNormal2D(n, [1, 0, 0, -1]);
export function rotateNormalZ(normal, degrees) {
  const r = degrees * Math.PI / 180;
  const c = Math.cos(r), s = Math.sin(r);
  return transformNormal2D(normal, [c, -s, s, c]);
}
/* atlas 中 sprite 被旋转 quarterTurns * 90° 存放时的法线校正。 */
export function atlasQuarterTurnNormal(normal, quarterTurns) {
  return rotateNormalZ(normal, ((quarterTurns % 4) + 4) % 4 * 90);
}

/* ---------------- 编码与色彩空间 ---------------- */

export const encodeNormalRGB = n => n.map(v => clamp01((v + 1) / 2));
export function decodeNormalRGB(rgb) {
  return normalize3(rgb.map(v => v * 2 - 1));
}
/* RG 只存 xy，z 重建正半球：仅适用于高度场法线（z >= 0）。 */
export const encodeNormalRG = n => [clamp01((n[0] + 1) / 2), clamp01((n[1] + 1) / 2)];
export function decodeNormalRG(rg) {
  const x = rg[0] * 2 - 1, y = rg[1] * 2 - 1;
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
  return normalize3([x, y, z]);
}

export const srgbToLinear = c => c <= 0.04045 ? c / 12.92
  : ((c + 0.055) / 1.055) ** 2.4;
export const linearToSrgb = c => c <= 0.0031308 ? c * 12.92
  : 1.055 * Math.max(0, c) ** (1 / 2.4) - 0.055;
export const premultiply = (rgb, a) => rgb.map(v => v * a);

/* ---------------- 直接光照 ----------------
   衰减 F（距离/灯形）与方向项 max(N·L, 0) 语义分离：可用 xy 距离
   做艺术衰减、3D L 做方向，但必须显式声明（attenuationDistance）。
   visibility 是几何可见率/透射（标量或 RGB），不是黑色混合。
   高光两档：'blinn' 经验档；'ggx' 只含 D/G/F 镜面瓣，缺能量补偿
   与漫反射耦合时不得称完整 PBR（spec §4）。 */

function attenuationFactor(light, dist) {
  const range = light.range ?? Infinity;
  switch (light.attenuation ?? 'smooth-window') {
    case 'none': return 1;
    case 'linear': return clamp01(1 - dist / range);
    case 'inverse-square': {
      const d = Math.max(dist, light.minDistance ?? 1e-3);
      const win = Number.isFinite(range) ? clamp01(1 - (dist / range) ** 4) ** 2 : 1;
      return win / (d * d);
    }
    case 'smooth-window': {
      if (!Number.isFinite(range)) return 1;
      const t = clamp01(1 - (dist / range) ** 2);
      return t * t;
    }
    default: throw new Error(`unknown attenuation: ${light.attenuation}`);
  }
}

function ggxSpecular(n, l, v, roughness, f0) {
  const alpha = Math.max(roughness * roughness, 1e-4);
  const h = normalize3([l[0] + v[0], l[1] + v[1], l[2] + v[2]]);
  const ndl = Math.max(0, n[0] * l[0] + n[1] * l[1] + n[2] * l[2]);
  const ndv = Math.max(0, n[0] * v[0] + n[1] * v[1] + n[2] * v[2]);
  const ndh = Math.max(0, n[0] * h[0] + n[1] * h[1] + n[2] * h[2]);
  const vdh = Math.max(0, v[0] * h[0] + v[1] * h[1] + v[2] * h[2]);
  if (ndl <= 0 || ndv <= 0) return [0, 0, 0];
  const a2 = alpha * alpha;
  const denom = ndh * ndh * (a2 - 1) + 1;
  const D = a2 / (Math.PI * denom * denom);
  const g1 = x => 2 * x / (x + Math.sqrt(a2 + (1 - a2) * x * x));
  const G = g1(ndl) * g1(ndv);
  const F = f0.map(f => f + (1 - f) * (1 - vdh) ** 5);
  const s = D * G / (4 * ndv);
  return F.map(f => s * f);
}

/* point: [x, y, z] 受光点（z 是灯高语义，不是真实几何高度）。
   lights[]: { type, position, direction（光传播方向）, color（线性）,
   intensity, range, attenuation, innerAngleDeg, outerAngleDeg,
   visibility（标量或 RGB）, cookie（标量倍率） }
   返回线性 HDR { rgb, diffuse, specular, perLight }，不做 tonemap。 */
export function evaluateDirectLight(input) {
  const point = input.point;
  const n = normalize3(input.normal);
  const albedo = input.albedo ?? [1, 1, 1];
  const emission = input.emission ?? [0, 0, 0];
  const ambient = input.ambient ?? [0, 0, 0];
  const view = normalize3(input.viewDir ?? [0, 0, 1]);
  const spec = input.specular ?? {};
  const diffuse = albedo.map((a, i) => a * ambient[i]);
  const specular = [0, 0, 0];
  const perLight = [];
  for (const light of input.lights ?? []) {
    let l, dist;
    if (light.type === 'directional') {
      const d = normalize3(light.direction ?? [0, 0, -1]);
      l = [-d[0], -d[1], -d[2]];
      dist = 0;
    } else {
      const p = light.position ?? [0, 0, 0];
      const delta = [p[0] - point[0], p[1] - point[1], (p[2] ?? 0) - (point[2] ?? 0)];
      dist = Math.hypot(delta[0], delta[1], delta[2]);
      l = dist > 1e-9 ? delta.map(v => v / dist) : [0, 0, 1];
      if ((light.attenuationDistance ?? '3d') === 'xy') {
        dist = Math.hypot(delta[0], delta[1]);
      }
    }
    let att = light.type === 'directional' ? 1 : attenuationFactor(light, dist);
    if (light.type === 'spot') {
      const axis = normalize3(light.direction ?? [0, 0, -1]);
      const cosA = -(l[0] * axis[0] + l[1] * axis[1] + l[2] * axis[2]);
      const inner = Math.cos((light.innerAngleDeg ?? 30) * Math.PI / 180);
      const outer = Math.cos((light.outerAngleDeg ?? 45) * Math.PI / 180);
      const t = clamp01((cosA - outer) / Math.max(inner - outer, 1e-6));
      att *= t * t * (3 - 2 * t);
    }
    att *= light.cookie ?? 1;
    const ndl = Math.max(0, n[0] * l[0] + n[1] * l[1] + n[2] * l[2]);
    const vis = light.visibility ?? 1;
    const visRgb = Array.isArray(vis) ? vis : [vis, vis, vis];
    const color = light.color ?? [1, 1, 1];
    const intensity = light.intensity ?? 1;
    const lightDiffuse = [0, 0, 0];
    const lightSpec = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const e = color[i] * intensity * att * visRgb[i];
      lightDiffuse[i] = albedo[i] * e * ndl;
      diffuse[i] += lightDiffuse[i];
    }
    if ((spec.model ?? 'blinn') !== 'none' && ndl > 0) {
      let sRgb;
      if (spec.model === 'ggx') {
        sRgb = ggxSpecular(n, l, view, spec.roughness ?? 0.35,
          spec.f0 ?? [0.04, 0.04, 0.04]);
        // GGX 瓣已含 N·L 分母约分，出射再乘入射辐照度与 N·L。
        sRgb = sRgb.map(v => v * ndl);
      } else {
        const h = normalize3([l[0] + view[0], l[1] + view[1], l[2] + view[2]]);
        const ndh = Math.max(0, n[0] * h[0] + n[1] * h[1] + n[2] * h[2]);
        const shininess = spec.shininess ?? 64;
        const s = (spec.strength ?? 0.25) * ndh ** shininess * ndl;
        sRgb = [s, s, s];
      }
      for (let i = 0; i < 3; i++) {
        lightSpec[i] = color[i] * intensity * att * visRgb[i] * sRgb[i];
        specular[i] += lightSpec[i];
      }
    }
    perLight.push({ ndl, attenuation: att, visibility: visRgb,
      diffuse: lightDiffuse, specular: lightSpec });
  }
  const rgb = [0, 1, 2].map(i => emission[i] + diffuse[i] + specular[i]);
  return { rgb, diffuse, specular, perLight };
}

/* ---------------- 面积光解析可见率 ----------------
   平行截线模型：发光段 x=0, y∈[-a,a]；挡板 x=b, y∈[-h,h]；
   接收点 (c, y), c>b。被挡发光段与 [-a,a] 求交得覆盖长度，
   V = 1 - blocked/(2a)。这是均匀线段位置加权的几何可见比例，
   不是角度/距离加权的精确辐照度。半影宽 w = 2a(c-b)/b 随接收
   距离线性生长，固定宽 blur 无法在所有距离同时成立。 */
export function segmentLightVisibility({ a, b, h, c, y }) {
  if (!(a > 0) || !(b > 0) || !(c > b)) {
    throw new Error('segmentLightVisibility needs a>0, b>0, c>b');
  }
  const k = b / c;
  const lo = Math.max(-a, (-h - k * y) / (1 - k));
  const hi = Math.min(a, (h - k * y) / (1 - k));
  return 1 - clamp01(Math.max(0, hi - lo) / (2 * a));
}

export function sampledSegmentVisibility({ a, b, h, c, y, samples = 4000 }) {
  const k = b / c;
  let visible = 0;
  for (let i = 0; i < samples; i++) {
    const q = -a + 2 * a * (i + 0.5) / samples;
    if (Math.abs((1 - k) * q + k * y) > h) visible++;
  }
  return visible / samples;
}

export const penumbraWidth = (a, b, c) => 2 * a * (c - b) / b;

/* 圆盘光被一条直边切掉的面积比例（t 为边到圆心的归一化距离，
   t∈[-1,1]）。多 caster 须求可见区域并集，不能把单边比例相乘。 */
export function circleSegmentBlockedFraction(t) {
  const u = clamp(t, -1, 1);
  return (Math.acos(u) - u * Math.sqrt(Math.max(0, 1 - u * u))) / Math.PI;
}

/* ---------------- 可见性后端原语（Tier 0-3 的 CPU 对照） ---------------- */

/* Tier 0：CPU 射线扇。均匀角采样对远处细遮挡不经济（横向间隔约
   r·Δθ），适合低端硬阴影 fallback，不作画质上限。segments 为
   [[x1,y1,x2,y2], ...]，返回每条射线的最近命中距离与端点。 */
export function raycastFan(origin, segments, rayCount, range) {
  const hits = [];
  for (let i = 0; i < rayCount; i++) {
    const ang = i / rayCount * Math.PI * 2;
    const dx = Math.cos(ang), dy = Math.sin(ang);
    let best = range;
    for (const s of segments) {
      const ex = s[2] - s[0], ey = s[3] - s[1];
      const denom = dx * ey - dy * ex;
      if (Math.abs(denom) < 1e-12) continue;
      const t = ((s[0] - origin[0]) * ey - (s[1] - origin[1]) * ex) / denom;
      const u = ((s[0] - origin[0]) * dy - (s[1] - origin[1]) * dx) / denom;
      if (t > 1e-9 && t < best && u >= 0 && u <= 1) best = t;
    }
    hits.push({ angle: ang, distance: best,
      point: [origin[0] + dx * best, origin[1] + dy * best] });
  }
  return hits;
}

/* Tier 1：径向 shadow atlas 查询。atlas[i] 是第 i 个角度 bin 上最近
   遮挡距离；PCF 在角度邻域平均比较结果。PCF 宽度以角度 texel 定义，
   不是物理面积光积分，半影宽不随接收距离自动正确生长。 */
export function radialShadowVisibility(atlas, angleRad, distance, opts = {}) {
  const bins = atlas.length;
  const taps = opts.pcfTaps ?? 1;
  const bias = opts.bias ?? 0;
  const center = ((angleRad / (Math.PI * 2)) % 1 + 1) % 1 * bins;
  let sum = 0, count = 0;
  for (let t = -(taps - 1) / 2; t <= (taps - 1) / 2; t++) {
    const idx = ((Math.round(center + t) % bins) + bins) % bins;
    sum += distance <= atlas[idx] + bias ? 1 : 0;
    count++;
  }
  return sum / count;
}

/* Tier 3：SDF sphere tracing 软影经验式 min(k·d/t)。k 是艺术参数，
   结果不等于面积可见率；SDF 高估距离时会跨过薄遮挡漏光。 */
export function sdfSoftShadow(origin, dir, sdfFn, opts = {}) {
  const maxDist = opts.maxDist ?? 100;
  const k = opts.k ?? 8;
  const minStep = opts.minStep ?? 0.05;
  let t = opts.startDist ?? minStep;
  let vis = 1;
  for (let i = 0; i < 256 && t < maxDist; i++) {
    const d = sdfFn(origin[0] + dir[0] * t, origin[1] + dir[1] * t);
    if (d < 1e-4) return 0;
    vis = Math.min(vis, k * d / t);
    t += Math.max(d, minStep);
  }
  return clamp01(vis);
}

/* ---------------- Fluence 合并代数（RC / HRC 共同地基） ----------------
   F = (C, T)：C 是区间返回的辐射（线性 RGB），T 是透射（标量或
   RGB 彩色过滤）。近区间 a 与远区间 b 串联：a ⊕ b = (Ca + Ta·Cb,
   Ta·Tb)。结合律成立、交换律不成立：先遇不透明墙，后面的光不泄漏。
   方向平均必须在一致路径合并之后做，先平均 T 再乘远处 C 会造假可见。 */

export function makeFluence(rgb = [0, 0, 0], transmittance = 1) {
  return { rgb: [...rgb], transmittance };
}
export const emptyFluence = () => makeFluence([0, 0, 0], 1);
export const opaqueFluence = (emission = [0, 0, 0]) => makeFluence(emission, 0);

const tRgb = t => Array.isArray(t) ? t : [t, t, t];

export function fluenceOver(near, far) {
  const tn = tRgb(near.transmittance), tf = tRgb(far.transmittance);
  const rgb = near.rgb.map((c, i) => c + tn[i] * far.rgb[i]);
  const transmittance = Array.isArray(near.transmittance)
    || Array.isArray(far.transmittance)
    ? tn.map((v, i) => v * tf[i])
    : near.transmittance * far.transmittance;
  return { rgb, transmittance };
}

export function chainFluence(segments) {
  return segments.reduce((acc, s) => fluenceOver(acc, s), emptyFluence());
}

/* 同路径两条估计的加权混合（方向插值用）。混合 C 与 T 是近似，
   只在两条路径几何接近时成立，不得跨遮挡边界乱混。 */
export function fluenceBlend(a, b, w) {
  const ta = tRgb(a.transmittance), tb = tRgb(b.transmittance);
  const rgb = a.rgb.map((c, i) => c * (1 - w) + b.rgb[i] * w);
  const transmittance = Array.isArray(a.transmittance)
    || Array.isArray(b.transmittance)
    ? ta.map((v, i) => v * (1 - w) + tb[i] * w)
    : a.transmittance * (1 - w) + b.transmittance * w;
  return { rgb, transmittance };
}

/* ---------------- RC 布局与 HRC 内存估算 ----------------
   RC 示例布局（工程选择，非定理）：spacing 每级 ×2，方向数 ×4，
   区间长 ×4，probe 数每级约 ÷4，每级记录数近似恒定。
   记录数不是 GPU 采样次数：每条 ray 可能多次 march，merge 还读
   多个 probe。bytesPerRecord 默认 8（RGBA16F）。 */
export function rcLayout(opts = {}) {
  const width = opts.width ?? 512, height = opts.height ?? 512;
  const spacing0 = opts.spacing0 ?? 2;
  const directions0 = opts.directions0 ?? 4;
  const interval0 = opts.interval0 ?? 4;
  const levels = opts.levels ?? 5;
  const bytesPerRecord = opts.bytesPerRecord ?? 8;
  const rows = [];
  for (let k = 0; k < levels; k++) {
    const spacing = spacing0 * 2 ** k;
    const probesX = Math.ceil(width / spacing);
    const probesY = Math.ceil(height / spacing);
    const directions = directions0 * 4 ** k;
    const intervalStart = interval0 * (4 ** k - 1) / 3;
    const intervalEnd = intervalStart + interval0 * 4 ** k;
    const records = probesX * probesY * directions;
    rows.push({ k, spacing, probesX, probesY,
      probeCount: probesX * probesY, directions,
      intervalStart, intervalEnd, records,
      bytes: records * bytesPerRecord });
  }
  return { rows,
    totalRecords: rows.reduce((s, r) => s + r.records, 0),
    totalBytes: rows.reduce((s, r) => s + r.bytes, 0) };
}

/* HRC 参考实现布局的逻辑内存下界（derived，非实测显存）：
   s = W/2，n = log2(s)，8 segments，
   cache 记录 = 8 · Σ (s>>i)·s·((2<<i)+1)，每记录逻辑 12B
   （RGB FP16 辐射 + RGB FP16 透射）；双 radiance buffer 与最终
   输出每记录 6B。不含 world/occupancy/临时资源与对齐膨胀。
   这是某个参考布局的账，不是 HRC 理论必然下界；量级已足够说明
   该布局不可直接搬上手机（P3 研究项，不承诺量产）。 */
export function hrcMemoryEstimate(displaySize) {
  const s = displaySize / 2;
  const n = Math.round(Math.log2(s));
  let sum = 0;
  for (let i = 0; i <= n; i++) sum += (s >> i) * s * ((2 << i) + 1);
  const cacheRecords = 8 * sum;
  const cacheMiB = cacheRecords * 12 / 1048576;
  const radianceMiB = 2 * 8 * s * s * 2 * 6 / 1048576;
  const outputMiB = 4 * displaySize * displaySize * 6 / 1048576;
  return { displaySize, cacheRecords, cacheMiB, radianceMiB, outputMiB,
    totalMiB: cacheMiB + radianceMiB + outputMiB };
}

/* ---------------- 调度：light list 与 layer 分批 ----------------
   不让每个 sprite 遍历所有场景灯：先按 layer mask 与 range 筛选，
   再按影响度排序截断到预算上限，被截断的灯要计数上报（静默丢灯
   是反模式）。上限是引擎预算参数，不照搬任何引擎的固定数字。 */
export function selectLightsForItem(item, lights, opts = {}) {
  const maxLights = opts.maxLights ?? 8;
  const pos = item.position ?? [0, 0];
  const mask = item.layerMask ?? 0xffffffff;
  const candidates = [];
  lights.forEach((light, index) => {
    if (light.enabled === false) return;
    if (((light.layerMask ?? 0xffffffff) & mask) === 0) return;
    let influence = light.intensity ?? 1;
    if (light.type !== 'directional' && light.position) {
      const d = Math.hypot(light.position[0] - pos[0],
        light.position[1] - pos[1]);
      if (Number.isFinite(light.range) && d > light.range) return;
      influence /= 1 + d;
    }
    candidates.push({ index, light, influence });
  });
  candidates.sort((a, b) => b.influence - a.influence);
  return { selected: candidates.slice(0, maxLights),
    dropped: Math.max(0, candidates.length - maxLights),
    candidateCount: candidates.length };
}

/* 相邻 item 只有在影响灯集合等价时才合并为一个 lighting batch；
   排序层复制边界（breakBefore）阻断合并。不同排序层的遮挡不得
   错误共享同一份 light texture。 */
export function groupAdjacentByLightSet(items) {
  const groups = [];
  for (const item of items) {
    const signature = [...(item.lightIds ?? [])].sort().join(',');
    const last = groups[groups.length - 1];
    if (last && last.signature === signature && !item.breakBefore) {
      last.items.push(item);
    } else {
      groups.push({ signature, items: [item] });
    }
  }
  return groups;
}

/* ---------------- Cache key ----------------
   key 必须覆盖一切影响结果的输入：normal recipe 含来源/剖面/尺度/
   分辨率/边界/图集排布/坐标方向/算法版本，灯的位置颜色不在其中。
   稳定序列化与字段顺序无关。 */
export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

export function normalRecipeCacheKey(recipe) {
  const fields = ['source', 'profile', 'physicalScale', 'kernel', 'boundary',
    'rowDirection', 'width', 'height', 'atlasTransform', 'detailLayers',
    'seed', 'precision', 'algorithmVersion'];
  const picked = {};
  for (const f of fields) if (recipe[f] !== undefined) picked[f] = recipe[f];
  return `normal2d:${stableStringify(picked)}`;
}

export function visibilityCacheKey(input) {
  const fields = ['geometryVersion', 'transformVersion', 'layerMask',
    'lightId', 'lightPosition', 'lightRadius', 'backend', 'resolution'];
  const picked = {};
  for (const f of fields) if (input[f] !== undefined) picked[f] = input[f];
  return `vis2d:${stableStringify(picked)}`;
}

/* ================================================================
   第二轮深入实现（2026-12-18）：RC CPU 传输 / 几何半影 wedge /
   节点 DAG / deferred MRT CPU 模拟。全部原创，第三方只学原理。
   这些是 CPU oracle 原型：证明机制与误差量级，不证明 GPU/真机
   成本（PARTIAL/BLOCKED 状态见 spec §11/§13）。
   ================================================================ */

/* ---------------- RC CPU 传输 ----------------
   场景是 cell 网格（cell 坐标：cell (i,j) 占 [i,i+1)×[j,j+1)，
   y 向上，row j 即 y=j 行，与本文件 rowDirection 'up' 一致）：
   emission 线性 RGB 辐射、opacity 0..1（1=不透明）、albedo 供
   bounce。marchFluence 用 DDA 精确遍历 cell 序列（不是步进采样，
   不跨薄墙），区间 fluence 按 (C,T) 串联。半透明 cell 按均匀
   吸收介质：T=exp(-opacity·k·len)，自发贡献 E·(1-T)；k 是
   tuned 参数（absorptionK），不是物理常数。
   ray 离开网格 = 撞上 background 辐射（默认黑），T=0。 */

export function marchFluence(scene, origin, dir, t0, t1, opts = {}) {
  const { width: W, height: H, emission, opacity } = scene;
  const absorptionK = opts.absorptionK ?? 3;
  const background = opts.background ?? [0, 0, 0];
  let acc = emptyFluence();
  const px = origin[0] + dir[0] * t0, py = origin[1] + dir[1] * t0;
  let cx = Math.floor(px), cy = Math.floor(py);
  const stepX = dir[0] > 0 ? 1 : -1, stepY = dir[1] > 0 ? 1 : -1;
  const tDeltaX = Math.abs(dir[0]) > 1e-12 ? Math.abs(1 / dir[0]) : Infinity;
  const tDeltaY = Math.abs(dir[1]) > 1e-12 ? Math.abs(1 / dir[1]) : Infinity;
  let tMaxX = Math.abs(dir[0]) > 1e-12
    ? (dir[0] > 0 ? cx + 1 - px : px - cx) * tDeltaX : Infinity;
  let tMaxY = Math.abs(dir[1]) > 1e-12
    ? (dir[1] > 0 ? cy + 1 - py : py - cy) * tDeltaY : Infinity;
  let t = t0, guard = 0;
  while (t < t1 && guard++ < 1000000) {
    const adv = Math.min(tMaxX, tMaxY);
    const tNext = Math.min(t1, t + adv);
    const len = tNext - t;
    if (cx < 0 || cy < 0 || cx >= W || cy >= H) {
      return fluenceOver(acc, opaqueFluence(background));
    }
    const i = cy * W + cx;
    const o = opacity[i];
    if (o >= 1) {
      return fluenceOver(acc, opaqueFluence(
        [emission[i * 3], emission[i * 3 + 1], emission[i * 3 + 2]]));
    }
    if (o > 0 && len > 0) {
      const T = Math.exp(-o * absorptionK * len);
      acc = fluenceOver(acc, {
        rgb: [0, 1, 2].map(c => emission[i * 3 + c] * (1 - T)),
        transmittance: T,
      });
      if (acc.transmittance < 1e-6) return acc;
    }
    tMaxX -= adv; tMaxY -= adv;
    if (tMaxX <= 0) { cx += stepX; tMaxX = tDeltaX; }
    else { cy += stepY; tMaxY = tDeltaY; }
    t = tNext;
  }
  return acc;
}

/* 高采样方向积分 oracle：每 cell 中心 dirs 条射线全程 DDA，
   irradiance 定义为方向辐射均值（无量纲约定，RC 与 oracle 同
   定义才可比）。sampleStep>1 时只算子格（其余为 0，调用方知情）。
   它与 RC 共用 marchFluence（DDA 本身是精确 cell 遍历），独立
   的是采样/合并路径——对照测的是 cascade 合并与插值误差。 */
export function bruteForceIrradiance(scene, opts = {}) {
  const dirs = opts.directions ?? 720;
  const step = opts.sampleStep ?? 1;
  const { width: W, height: H } = scene;
  const diag = Math.hypot(W, H) + 2;
  const out = new Float64Array(W * H * 3);
  for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
    const acc = [0, 0, 0];
    for (let d = 0; d < dirs; d++) {
      const a = (d + 0.5) / dirs * Math.PI * 2;
      const f = marchFluence(scene, [x + 0.5, y + 0.5],
        [Math.cos(a), Math.sin(a)], 0, diag, opts);
      for (let c = 0; c < 3; c++) acc[c] += f.rgb[c] / dirs;
    }
    const i = (y * W + x) * 3;
    out[i] = acc[0]; out[i + 1] = acc[1]; out[i + 2] = acc[2];
  }
  return out;
}

/* RC cascade CPU 原型：spacing 每级 ×2、方向 ×2、区间长 ×2
   （布局是工程选择，见 rcLayout 的 ×4 示例；CPU 原型取 ×2 使
   方向分辨率增长更平缓）。合并模式 mergeMode：
   - 'bilinear'：远级 probe 双线性 + 方向插值（经典做法，
     薄墙漏光最重，实测量级见 spec §7.2）；
   - 'nearest'：最近 probe（漏光略降、块状误差升）；
   - 'occlusion'：双线性权重乘 endpoint→far probe 的透射，
     全被挡时回退精确 remarch；
   - 'remarch-occlusion'（默认）：远区间从真实端点精确 DDA
     重走（bilinear-fix 思想的 CPU 版），更远一级才采样，
     采样带遮挡权重。实测漏光均值约降至 bilinear 的 1/3，
     但薄墙后峰值漏光不归零——这是 RC 插值固有伪影，如实
     登记，不靠调亮度掩盖。
   返回 irradiance（方向辐射均值）+ levels 布局表。 */
export function rcTransportCPU(scene, opts = {}) {
  const { width: W, height: H } = scene;
  const spacing0 = opts.spacing0 ?? 1;
  const directions0 = opts.directions0 ?? 16;
  const interval0 = opts.interval0 ?? 2;
  const mergeMode = opts.mergeMode ?? 'remarch-occlusion';
  const diag = Math.hypot(W, H) + 2;
  const levels = [];
  let start = 0, len = interval0, spacing = spacing0, dirs = directions0;
  while (start < diag && levels.length < (opts.maxLevels ?? 8)) {
    const probesX = Math.max(1, Math.ceil(W / spacing));
    const probesY = Math.max(1, Math.ceil(H / spacing));
    levels.push({
      spacing, dirs, intervalStart: start, intervalEnd: start + len,
      probesX, probesY,
      data: new Float64Array(probesX * probesY * dirs * 4), // rgb+T
    });
    start += len; len *= 2; spacing *= 2; dirs *= 2;
  }
  for (const L of levels) {
    for (let py = 0; py < L.probesY; py++) {
      for (let px = 0; px < L.probesX; px++) {
        const pos = [(px + 0.5) * L.spacing, (py + 0.5) * L.spacing];
        for (let d = 0; d < L.dirs; d++) {
          const a = (d + 0.5) / L.dirs * Math.PI * 2;
          const f = marchFluence(scene, pos, [Math.cos(a), Math.sin(a)],
            L.intervalStart, L.intervalEnd, opts);
          const o = ((py * L.probesX + px) * L.dirs + d) * 4;
          L.data[o] = f.rgb[0]; L.data[o + 1] = f.rgb[1];
          L.data[o + 2] = f.rgb[2];
          L.data[o + 3] = Array.isArray(f.transmittance)
            ? f.transmittance[0] : f.transmittance;
        }
      }
    }
  }
  const sampleLevel = (L, pos, angle) => {
    const gx = pos[0] / L.spacing - 0.5, gy = pos[1] / L.spacing - 0.5;
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const fx = gx - x0, fy = gy - y0;
    const dirF = angle / (Math.PI * 2) * L.dirs - 0.5;
    const d0 = Math.floor(dirF), fd = dirF - d0;
    const out = [0, 0, 0, 0];
    let wSum = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const px = Math.min(L.probesX - 1, Math.max(0, x0 + i));
      const py = Math.min(L.probesY - 1, Math.max(0, y0 + j));
      let w = (i ? fx : 1 - fx) * (j ? fy : 1 - fy);
      if (mergeMode === 'nearest') {
        w = (i === (fx >= 0.5 ? 1 : 0) && j === (fy >= 0.5 ? 1 : 0)) ? 1 : 0;
      }
      if (w === 0) continue;
      if (mergeMode.includes('occlusion')) {
        const pc = [(px + 0.5) * L.spacing, (py + 0.5) * L.spacing];
        const d = [pc[0] - pos[0], pc[1] - pos[1]];
        const dist = Math.hypot(d[0], d[1]);
        if (dist > 1e-9) {
          const f = marchFluence(scene, pos,
            [d[0] / dist, d[1] / dist], 0, dist, opts);
          w *= Array.isArray(f.transmittance)
            ? f.transmittance[0] : f.transmittance;
        }
      }
      if (w === 0) continue;
      for (let k = 0; k < 2; k++) {
        const d = ((d0 + k) % L.dirs + L.dirs) % L.dirs;
        const wk = w * (k ? fd : 1 - fd);
        if (wk === 0) continue;
        const o = ((py * L.probesX + px) * L.dirs + d) * 4;
        for (let c = 0; c < 4; c++) out[c] += L.data[o + c] * wk;
        wSum += wk;
      }
    }
    if (mergeMode.includes('occlusion')) {
      if (wSum < 1e-6) return null; // 远 probe 全被挡，调用方 remarch
      return {
        rgb: [out[0] / wSum, out[1] / wSum, out[2] / wSum],
        transmittance: out[3] / wSum,
      };
    }
    return { rgb: [out[0], out[1], out[2]], transmittance: out[3] };
  };
  for (let k = levels.length - 2; k >= 0; k--) {
    const L = levels[k], far = levels[k + 1];
    for (let py = 0; py < L.probesY; py++) {
      for (let px = 0; px < L.probesX; px++) {
        const pos = [(px + 0.5) * L.spacing, (py + 0.5) * L.spacing];
        for (let d = 0; d < L.dirs; d++) {
          const a = (d + 0.5) / L.dirs * Math.PI * 2;
          const dir = [Math.cos(a), Math.sin(a)];
          const end = [pos[0] + dir[0] * L.intervalEnd,
            pos[1] + dir[1] * L.intervalEnd];
          let farF;
          if (mergeMode.startsWith('remarch')) {
            farF = marchFluence(scene, pos, dir,
              L.intervalEnd, far.intervalEnd, opts);
            const far2 = levels[k + 2];
            if (far2) {
              const end2 = [pos[0] + dir[0] * far.intervalEnd,
                pos[1] + dir[1] * far.intervalEnd];
              const beyond = sampleLevel(far2, end2, a)
                ?? marchFluence(scene, pos, dir,
                  far.intervalEnd, far2.intervalEnd, opts);
              farF = fluenceOver(farF, beyond);
            }
          } else {
            farF = sampleLevel(far, end, a)
              ?? marchFluence(scene, pos, dir,
                L.intervalEnd, far.intervalEnd, opts);
          }
          const o = ((py * L.probesX + px) * L.dirs + d) * 4;
          const near = {
            rgb: [L.data[o], L.data[o + 1], L.data[o + 2]],
            transmittance: L.data[o + 3],
          };
          const merged = fluenceOver(near, farF);
          L.data[o] = merged.rgb[0]; L.data[o + 1] = merged.rgb[1];
          L.data[o + 2] = merged.rgb[2];
          L.data[o + 3] = Array.isArray(merged.transmittance)
            ? merged.transmittance[0] : merged.transmittance;
        }
      }
    }
  }
  const L0 = levels[0];
  const irradiance = new Float64Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const acc = [0, 0, 0];
    for (let d = 0; d < L0.dirs; d++) {
      const a = (d + 0.5) / L0.dirs * Math.PI * 2;
      const f = sampleLevel(L0, [x + 0.5, y + 0.5], a)
        ?? { rgb: [0, 0, 0], transmittance: 1 };
      for (let c = 0; c < 3; c++) acc[c] += f.rgb[c] / L0.dirs;
    }
    const i = (y * W + x) * 3;
    irradiance[i] = acc[0]; irradiance[i + 1] = acc[1];
    irradiance[i + 2] = acc[2];
  }
  return {
    irradiance,
    levels: levels.map(({ data, ...rest }) => rest),
    mergeMode,
  };
}

/* 一跳 diffuse bounce（K11 CPU 部分）：direct = 原始 emission
   传输；bounceEmission 只由 albedo × 邻域 direct 入射生成
   （不透明 cell 的入射取四邻空 cell 均值，避免自发光冒充入射）；
   indirect = 只含 bounceEmission 的第二次传输。total = direct
   + indirect，原始 emission 只在 direct 出现一次，不重复累积。
   bounceScale ≤1 是能量分配系数（tuned）；albedo 逐通道 ≤1 时
   bounceEmission 逐通道 ≤ 入射，indirect 峰值 ≤ bounce 峰值
   （方向均值不超最大源辐射），能量不增可测。两跳以上把
   indirect 并入下一跳入射即可，但每跳单独分账。 */
export function rcBounceCPU(scene, opts = {}) {
  const { width: W, height: H, emission, opacity, albedo } = scene;
  if (!albedo) throw new Error('rcBounceCPU needs scene.albedo');
  const bounceScale = opts.bounceScale ?? 1;
  const direct = rcTransportCPU(scene, opts).irradiance;
  const bounceEmission = new Float64Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (opacity[i] < 1) continue;
    const acc = [0, 0, 0];
    let n = 0;
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (opacity[ni] >= 1) continue;
      for (let c = 0; c < 3; c++) acc[c] += direct[ni * 3 + c];
      n++;
    }
    if (n === 0) continue;
    for (let c = 0; c < 3; c++) {
      bounceEmission[i * 3 + c] =
        albedo[i * 3 + c] * (acc[c] / n) * bounceScale;
    }
  }
  const indirectScene = { width: W, height: H, emission: bounceEmission, opacity };
  const indirect = rcTransportCPU(indirectScene, opts).irradiance;
  const total = new Float64Array(W * H * 3);
  for (let i = 0; i < total.length; i++) total[i] = direct[i] + indirect[i];
  return { direct, indirect, total, bounceEmission };
}

/* ---------------- 几何半影 wedge / antumbra（Tier 2 CPU） ----------------
   线段光源 A->B、凸多边形 caster、接收点 P：被挡参数集是 t 的
   一个区间（凸性保证），用 caster 先裁到光线接收侧半平面 +
   接收点前方半平面，再把裁剪顶点从 P 投影到光线段上取
   [min,max]——解析区间，不是采样。多 caster 取区间并集，
   重叠遮挡不重复扣减（单 caster 可见率相乘是反模式）。
   圆盘光用弦积分：每条弦是线段光（解析区间），弦长加权，
   chords 越多越准（数值积分，误差可测）。
   退化：P 在 caster 内 -> 全挡 0；光段退化/多边形 <3 点 ->
   不挡；零长边不崩；光在 caster 内 -> 投影区间覆盖全段。 */

function pointInPolygon2D(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1])
      && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function clipHalfPlane2D(poly, origin, n) {
  const out = [];
  const dist = p => (p[0] - origin[0]) * n[0] + (p[1] - origin[1]) * n[1];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i], prev = poly[(i + poly.length - 1) % poly.length];
    const dc = dist(cur), dp = dist(prev);
    if (dc >= 0) {
      if (dp < 0) {
        const t = dp / (dp - dc);
        out.push([prev[0] + (cur[0] - prev[0]) * t,
          prev[1] + (cur[1] - prev[1]) * t]);
      }
      out.push(cur);
    } else if (dp >= 0) {
      const t = dp / (dp - dc);
      out.push([prev[0] + (cur[0] - prev[0]) * t,
        prev[1] + (cur[1] - prev[1]) * t]);
    }
  }
  return out;
}

/* 被挡参数集（第三轮修复）：旧实现把裁剪顶点从 P 投影到光段
   所在直线上取 t 的 [min,max] 再 clamp 到 [0,1]。当光段近径向
   （朝向接收点、透视缩短）时，切线交点 t 可全部落在段外同一侧
   （如 t∈[5.2,7.3]），clamp 后区间为空、全挡被误判为全亮，
   在影内形成斜亮带。正确做法：被挡集的边界只可能出现在
   射线 P->L(t) 过 caster 顶点的 t 处，故候选 t = {0,1} ∪
   {过顶点 t∈(0,1)}，逐子区间中点做射线-多边形相交判定，
   被挡子区间并集即精确被挡集（凸/凹均成立，凹可多区间）。 */
function rayHitsPolygon2D(P, Q, poly) {
  if (pointInPolygon2D(Q, poly)) return true;
  const d1 = [Q[0] - P[0], Q[1] - P[1]];
  for (let j = 0; j < poly.length; j++) {
    const a = poly[j], b = poly[(j + 1) % poly.length];
    const d2 = [b[0] - a[0], b[1] - a[1]];
    const den = d1[0] * d2[1] - d1[1] * d2[0];
    if (Math.abs(den) < 1e-18) continue;
    const t = ((a[0] - P[0]) * d2[1] - (a[1] - P[1]) * d2[0]) / den;
    const u = ((a[0] - P[0]) * d1[1] - (a[1] - P[1]) * d1[0]) / den;
    if (t > 1e-9 && t < 1 - 1e-9 && u >= 0 && u <= 1) return true;
  }
  return false;
}

export function blockedIntervalsOnSegment(P, A, B, poly) {
  if (!poly || poly.length < 3) return [];
  if (pointInPolygon2D(P, poly)) return [[0, 1]];
  const ld = [B[0] - A[0], B[1] - A[1]];
  if (ld[0] * ld[0] + ld[1] * ld[1] < 1e-18) return [];
  const cross = (u, v) => u[0] * v[1] - u[1] * v[0];
  const cuts = [0, 1];
  for (const v of poly) {
    const d = [v[0] - P[0], v[1] - P[1]];
    const den = cross(ld, d);
    if (Math.abs(den) < 1e-18) continue;
    // cross(A + t*ld - P, d) = 0  =>  t = cross(P - A, d) / cross(ld, d)
    const t = cross([P[0] - A[0], P[1] - A[1]], d) / den;
    if (t > 0 && t < 1) cuts.push(t);
  }
  cuts.sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const lo = cuts[i], hi = cuts[i + 1];
    if (hi - lo < 1e-12) continue;
    const tm = (lo + hi) / 2;
    const Q = [A[0] + ld[0] * tm, A[1] + ld[1] * tm];
    if (rayHitsPolygon2D(P, Q, poly)) {
      if (out.length && Math.abs(out[out.length - 1][1] - lo) < 1e-12) {
        out[out.length - 1][1] = hi;
      } else out.push([lo, hi]);
    }
  }
  return out;
}

/* 凸 caster 兼容接口：返回被挡集的外包区间（凹 caster 请用复数版）。 */
export function blockedIntervalOnSegment(P, A, B, poly) {
  const ivs = blockedIntervalsOnSegment(P, A, B, poly);
  if (!ivs.length) return null;
  return [ivs[0][0], ivs[ivs.length - 1][1]];
}

export function segmentLightVisibilityPolygons(P, A, B, casters) {
  const intervals = [];
  for (const poly of casters ?? []) {
    for (const iv of blockedIntervalsOnSegment(P, A, B, poly)) intervals.push(iv);
  }
  intervals.sort((a, b) => a[0] - b[0]);
  let blocked = 0, curLo = null, curHi = null;
  for (const [lo, hi] of intervals) {
    if (curLo === null) { curLo = lo; curHi = hi; }
    else if (lo <= curHi) curHi = Math.max(curHi, hi);
    else { blocked += curHi - curLo; curLo = lo; curHi = hi; }
  }
  if (curLo !== null) blocked += curHi - curLo;
  return clamp01(1 - blocked);
}

export function diskLightVisibilityPolygons(P, center, radius, casters, opts = {}) {
  const chords = opts.chords ?? 24;
  const axis = [center[0] - P[0], center[1] - P[1]];
  const al = Math.hypot(axis[0], axis[1]) || 1;
  const perp = [-axis[1] / al, axis[0] / al];
  const along = [axis[0] / al, axis[1] / al];
  let visArea = 0, area = 0;
  for (let i = 0; i < chords; i++) {
    const u = -1 + 2 * (i + 0.5) / chords;
    const half = Math.sqrt(Math.max(0, 1 - u * u)) * radius;
    const c = [center[0] + along[0] * u * radius,
      center[1] + along[1] * u * radius];
    const A = [c[0] - perp[0] * half, c[1] - perp[1] * half];
    const B = [c[0] + perp[0] * half, c[1] + perp[1] * half];
    const w = half * 2 * (2 * radius / chords);
    area += w;
    visArea += w * segmentLightVisibilityPolygons(P, A, B, casters);
  }
  return area > 0 ? clamp01(visArea / area) : 1;
}

/* ---------------- 节点 DAG 执行器（K03 CPU 部分） ----------------
   声明式 recipe 图：节点 {id,type,params,inputs}，field 统一
   {kind:'field',width,height,channels,data}（row 0 = 数学 y
   最小行，与本文件约定一致；渲染时自行翻转）。
   执行纪律：拓扑求值、环检测报错（带环路径）、cache key =
   type+params+输入 key（稳定序列化），改一参数只重算下游
   （dirty 传播，executions 计数可证），key 未变命中缓存不
   重算。生成节点全部 seed 确定性：同 recipe 同输出。
   这是材质生成工具链的执行核，不是编辑器；GPU bake 时把节点
   换 shader，图语义与 dirty/cache 纪律不变。 */

function makeField(width, height, channels, fill) {
  const data = new Float64Array(width * height * channels);
  if (fill) {
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const v = fill(x, y);
      const i = (y * width + x) * channels;
      if (Array.isArray(v)) for (let c = 0; c < channels; c++) data[i + c] = v[c] ?? 0;
      else data[i] = v;
    }
  }
  return { kind: 'field', width, height, channels, data };
}

function hashCell(ix, iy, seed) {
  let n = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263)
    + Math.imul(seed | 0, 974634211);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

const recipeNodeImpls = {
  const: (p) => makeField(p.width, p.height, p.channels ?? 1,
    () => p.value ?? 0),
  gradient: (p) => {
    const a = (p.angleDeg ?? 0) * Math.PI / 180;
    const ca = Math.cos(a), sa = Math.sin(a);
    return makeField(p.width, p.height, 1, (x, y) =>
      (p.offset ?? 0) + (p.scale ?? 1)
      * (x * ca + y * sa) / Math.max(p.width, p.height));
  },
  radial: (p) => makeField(p.width, p.height, 1, (x, y) => {
    const d = Math.hypot(x - (p.cx ?? p.width / 2),
      y - (p.cy ?? p.height / 2)) / (p.radius ?? 1);
    const t = clamp01(1 - d);
    return (p.amplitude ?? 1) * t ** (p.falloff ?? 2);
  }),
  stripes: (p) => {
    const a = (p.angleDeg ?? 0) * Math.PI / 180;
    const ca = Math.cos(a), sa = Math.sin(a);
    const period = p.period ?? 16, duty = p.duty ?? 0.5;
    return makeField(p.width, p.height, 1, (x, y) => {
      const u = ((x * ca + y * sa) % period + period) % period / period;
      return (p.amplitude ?? 1) * (u < duty ? 1 : 0);
    });
  },
  noise: (p) => {
    const cell = p.cell ?? 16, seed = p.seed ?? 1;
    return makeField(p.width, p.height, 1, (x, y) => {
      const gx = x / cell, gy = y / cell;
      const ix = Math.floor(gx), iy = Math.floor(gy);
      const fx = gx - ix, fy = gy - iy;
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const v00 = hashCell(ix, iy, seed), v10 = hashCell(ix + 1, iy, seed);
      const v01 = hashCell(ix, iy + 1, seed), v11 = hashCell(ix + 1, iy + 1, seed);
      const v = (v00 * (1 - sx) + v10 * sx) * (1 - sy)
        + (v01 * (1 - sx) + v11 * sx) * sy;
      return (p.offset ?? 0) + (p.amplitude ?? 1) * v;
    });
  },
  'shape-alpha': (p) => makeField(p.width, p.height, 1, (x, y) => {
    const cx = p.cx ?? p.width / 2, cy = p.cy ?? p.height / 2;
    let sdf;
    if ((p.shape ?? 'circle') === 'round-rect') {
      const hw = p.hw ?? p.width / 4, hh = p.hh ?? p.height / 4;
      const r = p.corner ?? 8;
      const qx = Math.abs(x - cx) - (hw - r);
      const qy = Math.abs(y - cy) - (hh - r);
      sdf = Math.hypot(Math.max(qx, 0), Math.max(qy, 0))
        + Math.min(Math.max(qx, qy), 0) - r;
    } else {
      sdf = Math.hypot(x - cx, y - cy) - (p.radius ?? p.width / 4);
    }
    return clamp01(0.5 - sdf);
  }),
  add: (p, [a, b]) => {
    if (a.width !== b.width || a.height !== b.height) {
      throw new Error('add: field size mismatch');
    }
    const channels = Math.max(a.channels, b.channels);
    return makeField(a.width, a.height, channels, (x, y) => {
      const i = y * a.width + x;
      return Array.from({ length: channels }, (_, c) =>
        a.data[i * a.channels + Math.min(c, a.channels - 1)]
        + b.data[i * b.channels + Math.min(c, b.channels - 1)]);
    });
  },
  scale: (p, [a]) => makeField(a.width, a.height, a.channels, (x, y) => {
    const i = (y * a.width + x) * a.channels;
    return Array.from({ length: a.channels }, (_, c) =>
      a.data[i + c] * (p.factor ?? 1) + (p.offset ?? 0));
  }),
  'height-normal': (p, [a]) => {
    const normals = heightToNormals(a.data, a.width, a.height, {
      kernel: p.kernel ?? 'sobel', dx: p.dx ?? 1, dy: p.dy ?? p.dx ?? 1,
      strength: p.strength ?? 1, heightScale: p.heightScale ?? 1,
      boundary: p.boundary ?? 'clamp',
    });
    return { kind: 'field', width: a.width, height: a.height, channels: 3, data: normals };
  },
  'profile-normal': (p, [a]) => {
    const { normals } = alphaProfileNormals(a.data, a.width, a.height, {
      radius: p.radius ?? 8, depth: p.depth ?? p.radius ?? 8,
      profile: p.profile ?? 'round', strength: p.strength ?? 1,
      dx: p.dx ?? 1,
    });
    return { kind: 'field', width: a.width, height: a.height, channels: 3, data: normals };
  },
  'rnm-fuse': (p, [base, detail]) => {
    if (base.channels !== 3 || detail.channels !== 3
      || base.width !== detail.width || base.height !== detail.height) {
      throw new Error('rnm-fuse: needs two same-size 3-channel normal fields');
    }
    return makeField(base.width, base.height, 3, (x, y) => {
      const i = (y * base.width + x) * 3;
      return rnmCombine(
        [base.data[i], base.data[i + 1], base.data[i + 2]],
        [detail.data[i], detail.data[i + 1], detail.data[i + 2]],
        p.strength ?? 1);
    });
  },
  /* 材质通道打包：albedo(3ch 或 1ch 广播)/roughness/emission
     分账输出，缺省通道用 params 常量。下游受光只读此结构，
     不回头猜通道语义。 */
  'material-pack': (p, inputs) => {
    const [albedoF, roughF, emissionF] = inputs;
    const { width, height } = albedoF;
    const albedo = new Float64Array(width * height * 3);
    const roughness = new Float64Array(width * height);
    const emission = new Float64Array(width * height * 3);
    for (let i = 0; i < width * height; i++) {
      for (let c = 0; c < 3; c++) {
        albedo[i * 3 + c] = albedoF.data[
          i * albedoF.channels + Math.min(c, albedoF.channels - 1)];
        emission[i * 3 + c] = emissionF
          ? emissionF.data[i * emissionF.channels
            + Math.min(c, emissionF.channels - 1)]
          : (p.emission?.[c] ?? 0);
      }
      roughness[i] = roughF ? roughF.data[i * roughF.channels]
        : (p.roughness ?? 0.5);
    }
    return { kind: 'material', width, height, albedo, roughness, emission };
  },
};

export class RecipeGraph {
  constructor(nodes) {
    this.nodes = new Map();
    this.dependents = new Map();
    this.cache = new Map(); // id -> {key, value}
    this.dirty = new Set();
    this.executions = new Map();
    this.cacheHits = 0;
    for (const node of nodes) {
      if (this.nodes.has(node.id)) {
        throw new Error(`duplicate node id: ${node.id}`);
      }
      if (!recipeNodeImpls[node.type]) {
        throw new Error(`unknown node type: ${node.type}`);
      }
      this.nodes.set(node.id, {
        id: node.id, type: node.type,
        params: { ...(node.params ?? {}) },
        inputs: [...(node.inputs ?? [])],
      });
      this.dirty.add(node.id);
      this.executions.set(node.id, 0);
    }
    for (const node of this.nodes.values()) {
      for (const input of node.inputs) {
        if (!this.dependents.has(input)) this.dependents.set(input, []);
        this.dependents.get(input).push(node.id);
      }
    }
  }

  setParam(id, key, value) {
    const node = this.nodes.get(id);
    if (!node) throw new Error(`unknown node: ${id}`);
    node.params[key] = value;
    // dirty 传播到全部下游（BFS），无关分支不动
    const queue = [id];
    while (queue.length) {
      const cur = queue.shift();
      if (this.dirty.has(cur) && cur !== id) continue;
      this.dirty.add(cur);
      for (const dep of this.dependents.get(cur) ?? []) queue.push(dep);
    }
  }

  evaluate(id) {
    const visiting = [];
    const visit = (nodeId) => {
      const node = this.nodes.get(nodeId);
      if (!node) throw new Error(`unknown node: ${nodeId}`);
      const cycleAt = visiting.indexOf(nodeId);
      if (cycleAt >= 0) {
        throw new Error(`cycle detected: ${
          [...visiting.slice(cycleAt), nodeId].join(' -> ')}`);
      }
      visiting.push(nodeId);
      const inputValues = node.inputs.map(visit);
      const inputKeys = node.inputs.map(i => this.cache.get(i)?.key ?? '?');
      visiting.pop();
      const key = `${node.type}:${stableStringify(node.params)}`
        + `:[${inputKeys.join(',')}]`;
      const cached = this.cache.get(nodeId);
      if (cached && cached.key === key) {
        this.cacheHits++;
        this.dirty.delete(nodeId);
        return cached.value;
      }
      const value = recipeNodeImpls[node.type](node.params, inputValues);
      this.executions.set(nodeId, this.executions.get(nodeId) + 1);
      this.cache.set(nodeId, { key, value });
      this.dirty.delete(nodeId);
      return value;
    };
    return visit(id);
  }

  executionCounts() {
    return Object.fromEntries(this.executions);
  }
}

/* ---------------- Deferred MRT CPU 模拟（K09） ----------------
   三 buffer（diffuse/normal/emission）+ coverage，alpha cutoff
   丢弃无覆盖 texel，顶层 sprite 覆盖下层（每像素只保留最终
   可见表面），加法灯光累积后合成——与 forward 同 shading
   函数对照：不透明场景应逐像素一致；透明叠层时下层法线/
   材质丢失，误差可量化（何时可用/禁用见 spec §7.5）。
   sprite: {alpha, albedo(3ch 场或 [r,g,b]), normal(3ch 场或
   [x,y,z]), emission, specular}，数组顺序 back-to-front。
   坐标：像素 (x,y)，y 向下为行序，灯 position 同像素坐标，
   z 为灯高语义（与 evaluateDirectLight 一致）。 */

function spritePixel(sprite, i, width) {
  const pick3 = (v, fallback) => {
    if (v === undefined) return fallback;
    if (Array.isArray(v) && typeof v[0] === 'number') return v;
    return [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]];
  };
  return {
    alpha: sprite.alpha[i],
    albedo: pick3(sprite.albedo, [1, 1, 1]),
    normal: pick3(sprite.normal, [0, 0, 1]),
    emission: pick3(sprite.emission, [0, 0, 0]),
    specular: sprite.specular ?? {},
    width,
  };
}

export function renderForwardCPU({ width, height, sprites, lights, ambient }) {
  const rgb = new Float64Array(width * height * 3);
  const alpha = new Float64Array(width * height);
  for (const sprite of sprites) {
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const px = spritePixel(sprite, i, width);
      if (px.alpha <= 0) continue;
      const shaded = evaluateDirectLight({
        point: [x, y, 0], normal: px.normal, albedo: px.albedo,
        emission: px.emission, ambient: ambient ?? [0, 0, 0],
        specular: px.specular, lights,
      }).rgb;
      for (let c = 0; c < 3; c++) {
        rgb[i * 3 + c] = shaded[c] * px.alpha
          + rgb[i * 3 + c] * (1 - px.alpha);
      }
      alpha[i] = px.alpha + alpha[i] * (1 - px.alpha);
    }
  }
  return { rgb, alpha };
}

export function renderDeferredCPU({
  width, height, sprites, lights, ambient,
  alphaCutoff = 0.5, background = [0, 0, 0],
}) {
  const diffuse = new Float64Array(width * height * 3);
  const normalBuf = new Float64Array(width * height * 3);
  const emissionBuf = new Float64Array(width * height * 3);
  const coverage = new Uint8Array(width * height);
  const specularOf = new Array(width * height).fill(null);
  let discardedAlphaPixels = 0; // 0<alpha<cutoff 被丢弃的像素-层
  let layerLossPixels = 0;      // 有下层内容被顶层覆盖的像素
  for (const sprite of sprites) {
    for (let i = 0; i < width * height; i++) {
      const px = spritePixel(sprite, i, width);
      if (px.alpha <= 0) continue;
      if (px.alpha < alphaCutoff) { discardedAlphaPixels++; continue; }
      if (coverage[i]) layerLossPixels++;
      coverage[i] = 1;
      diffuse.set(px.albedo, i * 3);
      normalBuf.set(normalize3(px.normal), i * 3);
      emissionBuf.set(px.emission, i * 3);
      specularOf[i] = px.specular;
    }
  }
  const rgb = new Float64Array(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x;
    if (!coverage[i]) { rgb.set(background, i * 3); continue; }
    const shaded = evaluateDirectLight({
      point: [x, y, 0],
      normal: [normalBuf[i * 3], normalBuf[i * 3 + 1], normalBuf[i * 3 + 2]],
      albedo: [diffuse[i * 3], diffuse[i * 3 + 1], diffuse[i * 3 + 2]],
      emission: [emissionBuf[i * 3], emissionBuf[i * 3 + 1],
        emissionBuf[i * 3 + 2]],
      ambient: ambient ?? [0, 0, 0],
      specular: specularOf[i] ?? {}, lights,
    }).rgb;
    rgb.set(shaded, i * 3);
  }
  return {
    rgb,
    buffers: { diffuse, normal: normalBuf, emission: emissionBuf, coverage },
    stats: {
      coveredPixels: coverage.reduce((s, v) => s + v, 0),
      discardedAlphaPixels, layerLossPixels,
    },
  };
}

/* ---------------- 精致化通用件（第三轮） ----------------
   接触影 / 超采样 / 程序化微细节噪声。机制而非题材：
   - 接触影 = 物体 alpha 沿背光方向偏移后多级盒模糊，再乘
     (1-alpha) 只落在物体外侧的窄带+软尾；它解决「贴纸感」
     （物体与承托面无明暗耦合），与 wedge 投射影分账：
     投射影管方向性长影，接触影管贴合处的环境遮蔽。
   - 超采样 = 高倍率渲染后盒式降采样，边缘覆盖率由子像素
     采样自然产生，不靠 alpha 羽化猜。
   - value noise / fBm / cellular 是材质微细节的确定性原料，
     seed 固定可复现；多尺度叠加（macro/meso/micro）见规格。 */

function hashLattice(ix, iy, seed) {
  let n = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263)
    + Math.imul(seed | 0, 2246822519);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/* 平滑 value noise，x/y 以 cell 为单位，输出 [0,1)。 */
export function valueNoise2D(x, y, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hashLattice(ix, iy, seed), b = hashLattice(ix + 1, iy, seed);
  const c = hashLattice(ix, iy + 1, seed), d = hashLattice(ix + 1, iy + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/* fBm：octaves 层，lacunarity/gain 常规 2/0.5，输出约 [0,1)。 */
export function fbm2D(x, y, opts = {}) {
  const octaves = opts.octaves ?? 4, seed = opts.seed ?? 0;
  const lac = opts.lacunarity ?? 2, gain = opts.gain ?? 0.5;
  let amp = 1, freq = 1, sum = 0, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise2D(x * freq, y * freq, seed + o * 101);
    norm += amp; amp *= gain; freq *= lac;
  }
  return sum / norm;
}

/* Cellular (Worley)：返回 [F1, F2]（cell 单位距离）。
   F2-F1 小 = 靠近细胞边界，适合皮革毛孔/裂纹类微细节。 */
export function cellular2D(x, y, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let f1 = Infinity, f2 = Infinity;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ix + i, cy = iy + j;
    const px = cx + hashLattice(cx, cy, seed);
    const py = cy + hashLattice(cx, cy, seed + 7919);
    const d = Math.hypot(x - px, y - py);
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
  }
  return [f1, f2];
}

/* 可分离盒模糊（clamp 边界），radius 单位 px，passes 次近似高斯。 */
export function boxBlurField(field, width, height, radius, passes = 1) {
  let src = Float64Array.from(field);
  const r = Math.max(0, Math.round(radius));
  if (r === 0) return src;
  const tmp = new Float64Array(width * height);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < height; y++) {
      let acc = 0;
      for (let x = -r; x <= r; x++) acc += src[y * width + clamp(x, 0, width - 1)];
      for (let x = 0; x < width; x++) {
        tmp[y * width + x] = acc / (2 * r + 1);
        acc += src[y * width + clamp(x + r + 1, 0, width - 1)]
          - src[y * width + clamp(x - r, 0, width - 1)];
      }
    }
    for (let x = 0; x < width; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += tmp[clamp(y, 0, height - 1) * width + x];
      for (let y = 0; y < height; y++) {
        src[y * width + x] = acc / (2 * r + 1);
        acc += tmp[clamp(y + r + 1, 0, height - 1) * width + x]
          - tmp[clamp(y - r, 0, height - 1) * width + x];
      }
    }
  }
  return src;
}

/* 接触影场：alpha 偏移（背光方向，px）+ 模糊，输出遮蔽率 [0,1]，
   只作用于物体外侧（乘 1-alpha），物体内部恒 0。 */
export function contactShadowField(alpha, width, height, opts = {}) {
  const radius = opts.radius ?? 8;
  const offset = opts.offset ?? [0, 0];
  const strength = opts.strength ?? 1;
  const passes = opts.passes ?? 3;
  const shifted = new Float64Array(width * height);
  const ox = Math.round(offset[0]), oy = Math.round(offset[1]);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const sx = x - ox, sy = y - oy;
    if (sx >= 0 && sx < width && sy >= 0 && sy < height) {
      shifted[y * width + x] = alpha[sy * width + sx];
    }
  }
  const blurred = boxBlurField(shifted, width, height, radius, passes);
  const out = new Float64Array(width * height);
  for (let i = 0; i < width * height; i++) {
    out[i] = clamp01(blurred[i] * strength) * (1 - clamp01(alpha[i]));
  }
  return out;
}

/* 盒式降采样（超采样合成），factor 整数倍，channels 默认 3。 */
export function downsampleBox(field, width, height, factor, channels = 3) {
  const ow = Math.floor(width / factor), oh = Math.floor(height / factor);
  const out = new Float64Array(ow * oh * channels);
  const inv = 1 / (factor * factor);
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    for (let dy = 0; dy < factor; dy++) for (let dx = 0; dx < factor; dx++) {
      const si = ((y * factor + dy) * width + x * factor + dx) * channels;
      const oi = (y * ow + x) * channels;
      for (let c = 0; c < channels; c++) out[oi + c] += field[si + c] * inv;
    }
  }
  return { data: out, width: ow, height: oh };
}

/* ---------- 第四轮形体精致化通用件 ---------- */

/* 点到线段距离（px）：叶柄/缝线/折痕/拉链齿等胶囊形体的距离核。
   返回 {d, t}：d 距离，t 沿段参数 [0,1]（端点外 clamp）。 */
export function capsuleDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? clamp01(((px - ax) * dx + (py - ay) * dy) / len2) : 0;
  return { d: Math.hypot(px - (ax + dx * t), py - (ay + dy * t)), t };
}

/* 纸角卷起场：u/v 为角部局部坐标（px，朝角尖为正，折线为 u+v=foldAt）。
   返回 {height, underside, shadow}：height 卷起高度（px 量级，折线处 0、
   角尖最大，单调）；underside [0,1] 背面露出权重（折线外渐入）；
   shadow [0,1] 折线内侧自阴影权重（贴折线最强、向内衰减）。
   近似声明：高度场卷边非真实弯曲几何，角尖不回折覆盖。 */
export function cornerCurl(u, v, opts = {}) {
  const foldAt = opts.foldAt ?? 0;
  const lift = opts.lift ?? 24;
  const span = opts.span ?? 90;
  const s = (u + v - foldAt) / span; // 折线外为正
  const smooth01 = t => { const c = clamp01(t); return c * c * (3 - 2 * c); };
  const height = lift * Math.pow(smooth01(s), 1.35);
  const underside = smooth01(s * 2.2);
  const shadow = s < 0 ? Math.exp(s * 3.2) * 0.85 : 0;
  return { height, underside, shadow };
}

/* 色散闪点权重：小而锐的核心 + 短星芒，RGB 通道沿色散方向错位
   （R/B 沿 dir 反向偏移 fringe px，G 居中），避免 clip-art 白十字。
   dx/dy 相对闪点中心（px），dir 单位向量。返回 [r,g,b] 权重 [0,1]。 */
export function dispersionSparkle(dx, dy, opts = {}) {
  const core = opts.core ?? 1.6;      // 核心高斯 sigma（px，小=锐）
  const armLen = opts.armLen ?? 11;   // 星芒衰减长度（px）
  const armWidth = opts.armWidth ?? 0.85;
  const fringe = opts.fringe ?? 1.1;  // 通道错位（px）
  const dir = opts.dir ?? [0.8, 0.6];
  const dl = Math.hypot(dir[0], dir[1]) || 1;
  const ux = dir[0] / dl, uy = dir[1] / dl;
  const chan = off => {
    const cx = dx - ux * off, cy = dy - uy * off;
    const coreW = Math.exp(-(cx * cx + cy * cy) / (2 * core * core));
    const arm = (Math.exp(-(cy * cy) / (2 * armWidth * armWidth)) * Math.exp(-Math.abs(cx) / armLen)
      + Math.exp(-(cx * cx) / (2 * armWidth * armWidth)) * Math.exp(-Math.abs(cy) / armLen)) * 0.32;
    return clamp01(coreW + arm);
  };
  return [chan(-fringe), chan(0), chan(fringe)];
}

/* 沿闭合多边形周长等距布点（缝线针脚/铆钉/拉链齿）：spacing px，
   返回 [{x,y,angle}]，angle 为所在边方向。相邻点距 ≈ spacing
   （拐角处弦长略小）。 */
export function stitchPointsAlongPolygon(poly, spacing) {
  const pts = [];
  let acc = 0, next = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const segLen = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (segLen === 0) continue;
    while (next < acc + segLen) {
      const t = (next - acc) / segLen;
      pts.push({
        x: p[0] + (q[0] - p[0]) * t,
        y: p[1] + (q[1] - p[1]) * t,
        angle: Math.atan2(q[1] - p[1], q[0] - p[0]),
      });
      next += spacing;
    }
    acc += segLen;
  }
  return pts;
}

/* ---------- 第五轮庭院泛化通用件（宠物/树/房/装饰） ---------- */

/* 簇覆盖场（树冠叶簇/花丛/云团）：clusters=[{x,y,r,depth}] 圆簇并集的
   SDF 与最近簇信息。簇间天然留空隙（并集不填满包围形），是"叶幕墙"
   的反机制：覆盖率由簇半径/间距控制，depth 供前后层明暗分账。
   返回 {d, id, depth, local}：d 并集距离（负=内），local 为到最近簇
   中心的归一化距离 [0,1+]（簇内明暗剖面用）。空簇表 d=Infinity。 */
export function clusterCoverage(px, py, clusters) {
  let d = Infinity, id = -1, depth = 0, local = Infinity;
  for (let i = 0; i < clusters.length; i++) {
    const c = clusters[i];
    const dc = Math.hypot(px - c.x, py - c.y);
    const di = dc - c.r;
    if (di < d) { d = di; id = i; depth = c.depth ?? 0; local = dc / c.r; }
  }
  return { d, id, depth, local };
}

/* 瓦片/鳞片行着色：u 沿行方向（px），v 跨行（px，朝檐口增大）。
   返回 {shade, groove, row, phase}：shade 行内圆弧明暗 [0,1]（瓦面
   横截面近似半圆柱，phase 中心最亮），groove 行间凹槽权重 [0,1]
   （行界+列缝错位半瓦），row 行号，phase 列内相位 [0,1)。
   错位（stagger）使相邻行列缝不贯通，避免棋盘感。 */
export function scallopTile(u, v, opts = {}) {
  const tileW = opts.tileW ?? 34, rowH = opts.rowH ?? 26;
  const stagger = opts.stagger ?? 0.5;
  const row = Math.floor(v / rowH);
  const fv = v / rowH - row;
  const uu = u / tileW + (row % 2 === 0 ? 0 : stagger);
  const phase = uu - Math.floor(uu);
  const arc = Math.sin(phase * Math.PI); // 瓦横截面
  const lip = Math.exp(-fv * fv * 22);   // 行界上唇凹槽
  const seam = Math.exp(-Math.pow(Math.min(phase, 1 - phase) * tileW, 2) / 6);
  const groove = clamp01(lip * 0.85 + seam * 0.55);
  const shade = clamp01(0.35 + 0.65 * arc) * (1 - 0.45 * groove)
    * (0.82 + 0.18 * fv); // 行下缘受光、行界压暗
  return { shade, groove, row, phase };
}

/* 绒毛/毛发边缘覆盖：d 为形体 SDF（负=内），n 为 [0,1] 噪声样本
   （调用方按毛发走向采样，如各向异性拉伸的 fbm）。边缘带内用噪声
   扰动阈值产生丝缕状半透明 fringe，带外恒 0/1 不污染内部。
   fringe 宽度 px，strength 扰动幅度（<=fringe 时内部不破洞）。
   返回覆盖率 [0,1]。 */
export function furEdgeCoverage(d, n, opts = {}) {
  const fringe = opts.fringe ?? 5;
  const strength = opts.strength ?? fringe * 0.8;
  const pert = (n - 0.5) * 2 * strength; // n 大=毛长，覆盖向外扩
  const t = clamp01(0.5 - (d - pert) / Math.max(fringe, 1e-6));
  return t * t * (3 - 2 * t);
}

/* 径向光晕衰减（路灯/窗光溢出）：dist/radius 归一化距离，
   返回 [0,1] 权重：中心 1、半径处 0，power 控制肩部陡缓，
   smoothstep 收尾保证边界无硬圈。物理声明：这是艺术光晕核，
   不是逆平方辐照度；直接光衰减仍走 evaluateDirectLight。 */
export function radialGlowFalloff(dist, radius, opts = {}) {
  if (!(radius > 0)) return 0;
  const t = clamp01(dist / radius);
  const power = opts.power ?? 2.2;
  const w = Math.pow(1 - t, power);
  return clamp01(w);
}

/* ---- 第六轮：绘画感重做通用件（用户否决图标风后） ---- */

/* 空气透视混合：depth01 0=近 1=远，颜色向 haze（天光/雾色）
   指数混合。strength 为远端最大混合比（<1 保形体可读）。
   远山/远树林先降饱和提亮再叠形体，禁糖果色平涂远景。 */
export function aerialPerspectiveMix(rgb, depth01, hazeRgb, opts = {}) {
  const strength = opts.strength ?? 0.72;
  const t = clamp01(depth01);
  const k = strength * (1 - Math.exp(-2.2 * t)) / (1 - Math.exp(-2.2));
  return rgb.map((c, i) => c + (hazeRgb[i] - c) * clamp01(k));
}

/* 透视地面尺度：y 为画面纵坐标，horizonY 地平线，groundY 前景底。
   返回 [min,max] 间的尺度因子（草簇/石板/栅栏高度随深度缩放），
   地平线处 min、前景底 max，非线性（近大远小加速）。 */
export function perspectiveScaleAtY(y, horizonY, groundY, opts = {}) {
  const min = opts.min ?? 0.32, max = opts.max ?? 1.85;
  const t = clamp01((y - horizonY) / Math.max(groundY - horizonY, 1e-6));
  return min + (max - min) * Math.pow(t, 1.55);
}

/* 叶簇/笔触 dab 受光因子：dab 位置相对太阳方向与高度的
   归一化 lit ∈ [0,1]，供多层叶簇选色（暗层/中层/暖亮层）。
   sunDir 为指向太阳的单位向量（画面坐标 y 向下）。 */
export function dabLightFactor(x, y, cx, cy, radius, sunDir = [-0.6, -0.8]) {
  const dx = (x - cx) / Math.max(radius, 1e-6);
  const dy = (y - cy) / Math.max(radius, 1e-6);
  const d = dx * sunDir[0] + dy * sunDir[1]; // 位移与指向太阳同向为正
  return clamp01(0.5 + d * 0.55);
}

/* ---- 第七轮：参考驱动通用件（明度团块/暖光冷影） ---- */

/* 明度五带占比：lum01 数组 -> [0,.15)/[.15,.35)/[.35,.6)/[.6,.85)/[.85,1]
   占比。参考成品暗带(<.35)合计约 .35-.5；中带独占 >.6 是发灰发平
   的机械信号（round6 实测暗部 .11/中带 .67，用户判太差）。 */
export function valueBandShares(lum01) {
  const edges = [0.15, 0.35, 0.6, 0.85];
  const counts = [0, 0, 0, 0, 0];
  for (const v of lum01) {
    let b = 0;
    while (b < 4 && v >= edges[b]) b++;
    counts[b]++;
  }
  const n = Math.max(lum01.length, 1);
  return counts.map(c => c / n);
}

/* 暖光冷影 split tone：亮部向暖（R 升 B 降）、影部向冷（B 升 R 降），
   强度随明度距中灰距离。rgb 为 [0,1] 线性或显示值均可（艺术分级，
   非物理光照；直接光仍走 evaluateDirectLight）。 */
export function splitToneGrade(rgb, opts = {}) {
  const warmAmt = opts.warm ?? 0.07, coolAmt = opts.cool ?? 0.08;
  const lum = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  const warm = clamp01((lum - 0.45) * 1.6);
  const cool = clamp01((0.4 - lum) * 1.8);
  return [
    clamp01(rgb[0] * (1 + warmAmt * warm - 0.03 * cool)),
    clamp01(rgb[1]),
    clamp01(rgb[2] * (1 - 0.06 * warm + coolAmt * cool)),
  ];
}

/* ---- 第八轮：地板修复通用件（不规则团块/流向） ---- */

/* 不规则团块多边形点列：半径逐顶点抖动，禁等大椭圆 dab 阵列
   （round7 树冠椭圆单元可辨是地板维主因之一）。rand 为 [0,1)
   随机源（注入以保确定性）；irr 为半径抖动幅度（0=椭圆，
   0.3 左右叶簇团块，>0.5 碎片化）。返回 [[x,y],...]。 */
export function irregularBlobPoints(cx, cy, rx, ry, ang, irr, rand, n = 14) {
  const ca = Math.cos(ang), sa = Math.sin(ang), pts = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * 2 * Math.PI;
    const rr = 1 + (rand() * 2 - 1) * irr;
    const lx = Math.cos(a) * rx * rr, ly = Math.sin(a) * ry * rr;
    pts.push([cx + lx * ca - ly * sa, cy + lx * sa + ly * ca]);
  }
  return pts;
}

/* 笔触流向角：团块长轴沿枝向/体表流向（自锚点径向 + 抖动），
   禁全图同向椭圆。jitter 为随机扰动弧度。 */
export function strokeFlowAngle(x, y, anchorX, anchorY, jitter = 0) {
  return Math.atan2(y - anchorY, x - anchorX) + jitter;
}

/* ---- 第九轮：主体形体标准件（参数化地标，非题材写死） ---- */

/* 坐姿猫形体地标：设计空间 x∈[0,120] 头在左、y∈[0,110] 地面到耳尖，
   按 height 缩放、flip 镜像。比例纪律（参考学习+三轮实测）：
   头高≈全身 1/4、颈肩厚、背 S 形、臀低位外凸、双前腿柱带爪、
   尾绕体侧有厚度。返回 {silhouette, landmarks} 供任意渲染器填充
   明暗团块/毛流；形体本身不保证精致——大图特写盲评仍暴露解剖
   先验上限（round9 标准件双评地板 1.8-2.1 vs 参考锚 4.5），
   标准件先过大图门再入场景，缩小隐藏缺陷不算过门。 */
export function catForm(height = 110, flip = 1) {
  const u = height / 110;
  const q = ([x, y]) => [flip * (x - 52) * u * 1.28, -y * u];
  const silhouette = [[16,88],[13,93],[20,98],[24,110],[34,99],[46,108],
    [54,95],[58,86],[60,74],[64,58],[72,40],[84,24],[94,12],[92,2],
    [70,0],[38,0],[24,1],[27,14],[30,30],[31,48],[29,62],[22,72],[15,79]].map(q);
  const landmarks = {
    earNear: q([24, 110]), earFar: q([46, 108]), eye: q([25, 84]),
    nose: q([14, 78]), jaw: q([22, 72]), chest: q([29, 48]),
    frontLegNear: [q([31, 46]), q([32, 6])], frontLegFar: [q([54, 44]), q([55, 7])],
    pawNear: q([38, 3]), pawFar: q([54, 3]), haunch: q([84, 24]),
    backMid: q([64, 58]), tailTip: q([12, 7]), tailBase: q([86, 12]),
  };
  return { silhouette, landmarks, headHeightRatio: 27 / 110 };
}

/* 树冠形体参数：枝骨架端点 + 明度团块中心 + 天空洞，按 radius 缩放。
   rand 注入保确定性。纪律：暗团连通但不压主体、亮簇只在受光侧、
   天空洞 3-5 个自然形、团块 irr≈0.3 禁椭圆阵列、软椭圆 dab
   在场景尺度同样成单元（round9 iter1 实测更差，已回退不规则团块）。 */
export function canopyForm(radius = 100, rand = Math.random, opts = {}) {
  const branches = [], ends = [];
  const grow = (x, y, ang, len, depth) => {
    const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
    branches.push([[x, y], [x2, y2], depth]);
    if (depth === 0) { ends.push([x2, y2]); return; }
    for (const da of [-0.42, 0.03, 0.44])
      grow(x2, y2, ang + da + (rand() - 0.5) * 0.18, len * (0.66 + rand() * 0.12), depth - 1);
  };
  grow(0, radius * 0.9, -Math.PI / 2 + 0.05, radius * 0.62, 3);
  const masses = [];
  for (const [ex, ey] of ends)
    for (let i = 0; i < 5; i++)
      masses.push({ x: ex + (rand() - 0.5) * radius * 0.9,
                    y: ey + (rand() - 0.5) * radius * 0.62,
                    r: radius * (0.26 + rand() * 0.2) });
  const holes = [[-0.78, -0.52, 0.17], [0.1, -0.78, 0.13], [0.72, -0.34, 0.15]]
    .map(([x, y, r]) => ({ x: x * radius, y: y * radius, r: r * radius }));
  return { branches, ends, masses, holes };
}

/* ---- 第十轮：混合资产合成（生成主体 + 程序化光照合成） ---- */

/* 色键 alpha：像素与键色距离的线性 ramp，lo 以下全透、hi 以上全实。
   键色选与主体互补的纯色（橘猫配青、绿冠配品红），背景须平色无渐变；
   ramp 太窄边缘锯齿、太宽吃毛发/叶缘，实测 lo≈95/255√3 量级起步
   再侵蚀 1-2px+羽化。候选相触时先按列谷切分再键控。 */
export function chromaKeyAlpha(pixel, key, lo = 95, hi = 215) {
  const d = Math.hypot(pixel[0] - key[0], pixel[1] - key[1], pixel[2] - key[2]);
  return Math.max(0, Math.min(1, (d - lo) / Math.max(hi - lo, 1e-6)));
}

/* 去溢色：只压键色色偏通道，不动主体本色。青键（橘主体）压 g/b 不
   超过 r；品红键（绿主体）仅当 r、b 同时偏高（品红 cast）才压，
   蓝绿影部与棕色树干不受影响。返回新像素（0-255）。 */
export function despillColor(pixel, key) {
  let [r, g, b] = pixel;
  if (key[1] > 200 && key[0] < 60 && key[2] > 200) {        // cyan key
    g = Math.min(g, r * 1.02); b = Math.min(b, g * 0.92);
  } else if (key[0] > 200 && key[1] < 60 && key[2] > 200) { // magenta key
    if (r > g * 0.92 && b > g * 0.78) { r = Math.min(r, g * 1.04); b = Math.min(b, g * 1.18 + 10); }
  }
  return [r, g, b];
}

/* 资产调色匹配参数：把生成资产拉向场景色板——降饱和、亮度、暖亮
   冷影 split tone 强度。生成资产通常饱和/锐度高于程序化场景，
   实测 sat 0.72-0.82 + 中值绘画化混合 0.55-0.65 融合最好；
   只降饱和不绘画化仍显贴纸，只绘画化不降饱和仍跳色。 */
export function gradeMatchParams(assetSat, sceneSat) {
  const sat = Math.max(0.5, Math.min(1, sceneSat / Math.max(assetSat, 1e-6)));
  return { saturation: sat, painterlyBlend: sat < 0.85 ? 0.62 : 0.45,
           warmHighlight: 0.05, coolShadow: 0.06 };
}

/* ---- 第十一轮：全场景风格统一（混合资产地板转移后） ---- */

/* 风格档位差：资产与底板在细节密度/饱和/锐度三轴的归一化距离。
   实测 round10 地板=风格统一（房子绘画感 vs 猫树写实感像贴入）：
   单轴差 >0.25 或总差 >0.35 时评审可感知贴入。输入均为 0-1 归一化
   指标（细节密度=高频能量占比、饱和均值、锐度=梯度均值归一）。 */
export function styleTierGap(asset, plate) {
  const dDetail = Math.abs(asset.detail - plate.detail);
  const dSat = Math.abs(asset.saturation - plate.saturation);
  const dSharp = Math.abs(asset.sharpness - plate.sharpness);
  const total = Math.sqrt(dDetail ** 2 + dSat ** 2 + dSharp ** 2);
  return { dDetail, dSat, dSharp, total, perceptible: total > 0.35 || Math.max(dDetail, dSat, dSharp) > 0.25 };
}

/* 绘画化梯度选档：按档位差给资产绘画化参数（中值混合/色块化位深/
   Kuwahara 混合/降饱和）。两向实测（round11）：纯 A 底板升级补不平
   细节密度差、纯 B 强绘画化（soft .95+posterize 5）形体发糊且溢色
   边被放大；胜向=A 底板材质升级 + B 中档（soft .75/median7/
   posterize6/kuwa .35）+ 全图统一后处理（global .32）——两向各走
   一半，差在中间相遇。gapTotal 越大档位越强，但 soft 上限 0.8、
   posterize 下限 6，超限先补底板而不是继续糊资产。 */
export function painterlyGradeParams(gapTotal) {
  const t = Math.max(0, Math.min(1, gapTotal / 0.6));
  return {
    soft: Math.min(0.8, 0.5 + 0.3 * t),
    median: t > 0.55 ? 7 : 5,
    posterizeBits: t > 0.4 ? 6 : 7,
    kuwahara: 0.2 + 0.2 * t,
    saturation: 0.84 - 0.08 * t,
    globalUnify: 0.22 + 0.14 * t,
    upgradePlate: gapTotal > 0.35,
  };
}

/* ---- 第十二轮：全混合资产（底板主体也生成） ---- */

/* 候选表列谷切分：一图多候选平色键表按列 alpha 覆盖找谷切分，
   候选相触时切在覆盖最小列而非等分线（round10 树冠相触、
   round12 房子/灌木表同法）。colCoverage=每列 alpha>阈值像素数，
   count=候选数，searchHalf=等分线两侧搜索半宽。返回 count-1 个切列。 */
export function splitCandidateColumns(colCoverage, count = 3, searchHalf = 160) {
  const W = colCoverage.length, cuts = [];
  for (let i = 1; i < count; i++) {
    const c = Math.round(W * i / count);
    const lo = Math.max(0, c - searchHalf), hi = Math.min(W - 1, c + searchHalf);
    let best = lo;
    for (let x = lo; x <= hi; x++) if (colCoverage[x] < colCoverage[best]) best = x;
    cuts.push(best);
  }
  return cuts;
}

/* 资产路线判定：纯程序化 / 混合（主体生成）/ 全混合（底板主体也生成）。
   输入 floorGap=当前地板维距门差、plateFloor=地板是否在底板主体
   （房子/灌木/地面结构）、needsRelight/needsAnimation=是否需换光/动画
   （生成资产光向写死，强需求时不走全混合）。实测阶梯（庭院线）：
   纯程序化地板 2.5 -> 主体混合 3.0/3.5 -> 风格统一后处理 3.0/3.0
   -> 全混合（见 spec §14.14 定数）。 */
export function assetRouteDecision({ floorGap = 0, plateFloor = false,
                                     needsRelight = false, needsAnimation = false } = {}) {
  if (floorGap <= 0) return { route: 'procedural', reason: '地板已过门' };
  if (needsRelight || needsAnimation)
    return { route: 'hybrid-subject', reason: '需换光/动画：底板保持程序化，只生成主体并接受光向写死' };
  if (plateFloor)
    return { route: 'hybrid-full', reason: '地板在底板主体结构，后处理抹平不补结构' };
  return { route: 'hybrid-subject', reason: '地板在主体形体先验' };
}

/* ---- 第十三轮：构图纵深（全混合后地板转移到纵深/基底） ---- */

/* 纵深层计划：给定地平线 y 与画面高，返回五层（远山/树线/中景/主体/
   前景框景）的 y 带、空气透视混合量与细节密度倍率。判据：层数 <4 或
   中景带无元素时纵深塌陷（round12 空草坪+直地平线）；前景框景须虚化
   （blur>0）且只占角部，主体层密度=1 为基准。 */
export function depthLayerPlan(horizonY = 0.54, H = 1000) {
  const hy = horizonY * H;
  return [
    { name: 'far-ridge', y0: hy - 0.11 * H, y1: hy - 0.02 * H, haze: 0.55, density: 0.25, blur: 4 },
    { name: 'treeline',  y0: hy - 0.04 * H, y1: hy + 0.03 * H, haze: 0.32, density: 0.45, blur: 2 },
    { name: 'midground', y0: hy + 0.02 * H, y1: hy + 0.22 * H, haze: 0.14, density: 0.7,  blur: 0.6 },
    { name: 'subject',   y0: hy + 0.10 * H, y1: H,             haze: 0,    density: 1,    blur: 0 },
    { name: 'foreground',y0: H * 0.72,      y1: H * 1.08,      haze: 0,    density: 0.5,  blur: 7 },
  ];
}

/* 地平线起伏：多频正弦叠加的边缘 y(x)，amp 为总起伏像素。直地平线
   （amp=0）是程序化基底露馅判据；实测 amp≈10-16px@1600 宽可破直感
   又不抢主体。phases 须外部给定以保证确定性。 */
export function horizonUndulation(x, baseY, amp = 13, phases = [0.7, 0, 0]) {
  return baseY + amp * (0.62 * Math.sin(x / 230 + phases[0])
                      + 0.38 * Math.sin(x / 83 + phases[1]));
}

/* 重复感评分：同类资产实例参数（尺度/压扁/色相/翻转）两两差异均值。
   差异 <0.08 圆球成排可感知（round12 灌木）；变体须同时动尺度、squash、
   hue 三轴，单翻转不算变体。instances=[{scale,squash,hue,flip}]。 */
export function repetitionScore(instances) {
  if (!instances || instances.length < 2) return 1;
  let sum = 0, n = 0;
  for (let i = 0; i < instances.length; i++)
    for (let j = i + 1; j < instances.length; j++) {
      const a = instances[i], b = instances[j];
      sum += Math.abs(a.scale - b.scale) + Math.abs(a.squash - b.squash)
           + Math.abs(a.hue - b.hue) * 4 + (a.flip !== b.flip ? 0.03 : 0);
      n++;
    }
  return sum / n;
}

/* 纵深颗粒幅值：天空细、前景粗，amp(y) 线性插值。均匀颗粒是贴图感
   来源之一（round12 登记）；实测 2.2→5.6（@1000 高）与资产颗粒档匹配。 */
export function grainAmpAtDepth(y, H = 1000, ampSky = 2.2, ampFg = 5.6) {
  const t = Math.min(1, Math.max(0, y / H));
  return ampSky + (ampFg - ampSky) * t;
}

/* ---- 第十四轮：基底资产化（整幅背景板 vs 分层拼贴） ---- */

/* 背景板路线判定：整幅生成背景板（天空+远山+草地一体）vs 分层拼贴
   （A 天空远山 + B 草地羽化接缝）。判据：板地平线与主体接地点带
   错位 <=0.08H 时整幅融合最好（无接缝、光色一体）；错位大才分层
   并给出草地层下移量。实测（庭院 round14）：B 板地平线 ~0.45H、
   主体接地点 0.69-0.92H 整幅成立；L 分层接缝暗带可辨被淘汰。
   代价：整幅板光向/时段写死，换时段须重生成（同 §14.14）。 */
export function basePlateRoute({ plateHorizon = 0.45, targetHorizon = 0.52,
                                 H = 1000, needsRelight = false } = {}) {
  const shift = Math.round((targetHorizon - plateHorizon) * H);
  if (needsRelight) return { route: 'procedural-plate', shiftPx: 0,
    reason: '需换光：基底保持程序化，接受档位差' };
  if (Math.abs(plateHorizon - targetHorizon) <= 0.08)
    return { route: 'whole-plate', shiftPx: shift,
      reason: '地平线错位小，整幅板无接缝光色一体' };
  return { route: 'layered-plate', shiftPx: shift,
    reason: '地平线错位大，分层拼贴并羽化接缝（接缝暗带风险）' };
}

/* 候选表污染行检测：3x3 候选表切格时相邻行对象侵入本格（如秋千格
   顶部带入路灯底座）。rowCoverage=每行 alpha 覆盖像素数；从顶部找
   第一个覆盖归零/近零的空行带，返回应裁掉的顶部行数（无污染=0）。
   判据：顶部连通块与主体块之间必有空行带，裁到空带末尾。 */
export function cellContaminationCrop(rowCoverage, emptyMax = 2) {
  let y = 0;
  while (y < rowCoverage.length && rowCoverage[y] > emptyMax) y++;   // 污染块
  if (y === 0) return 0;
  let gap = 0;
  while (y + gap < rowCoverage.length && rowCoverage[y + gap] <= emptyMax) gap++;
  return gap >= 3 ? y + gap : 0;   // 无空带=同一主体，不裁
}

/* ---- 第十五轮：小件物理合理性（悬挂/支撑/接触） ---- */

/* 悬挂件物理检查：绳上端锚点必须落在可辨支撑物（枝干）上且有缠绕/
   遮挡交代，座板倾角 <=3°、两绳长度差 <=4%、绳与垂线夹角 <=4°。
   round14 秋千绳入冠无锚点+座板歪斜是 4.0 后地板；round15 一体
   树+秋千资产（绳缠横枝）修复。输入为像素/角度量测，返回逐项判据。 */
export function swingPhysicsCheck({ anchorOnBranch = false, anchorOccluded = false,
    seatTiltDeg = 0, ropeLenL = 1, ropeLenR = 1, ropeSwayDeg = 0 } = {}) {
  const lenDiff = Math.abs(ropeLenL - ropeLenR) / Math.max(ropeLenL, ropeLenR);
  const checks = {
    anchored: anchorOnBranch || anchorOccluded,
    seatLevel: Math.abs(seatTiltDeg) <= 3,
    ropesEqual: lenDiff <= 0.04,
    ropesVertical: Math.abs(ropeSwayDeg) <= 4,
  };
  return { ok: Object.values(checks).every(Boolean), checks, lenDiff };
}

/* 悬挂件修复路线：一体资产（支撑物+悬挂件同图生成，锚点天然成立）
   vs 修补合成（独立枝段资产贴入既有主体）。实测（round15）：修补
   路线枝段两端无处落、成悬空横杆（绞架感）淘汰；一体路线胜，
   代价是换掉既有主体资产、须重新调色对齐场景。仅当既有主体不可
   替换且枝段可两端入冠遮挡时才选修补。 */
export function hangRepairRoute({ subjectReplaceable = true,
    branchEndsOccludable = false } = {}) {
  if (subjectReplaceable) return { route: 'integrated-asset',
    reason: '一体资产锚点天然成立，修补枝段两端无落点' };
  if (branchEndsOccludable) return { route: 'patch-branch',
    reason: '主体不可替换且枝段两端可入冠遮挡' };
  return { route: 'remove-prop',
    reason: '锚点无交代的悬挂件宁删勿挂' };
}

/* ---- 第十六轮：同源整图 vs 拼贴合成 vs 纯程序化 ---- */

/* 三路线判定：目标地板 >4.0 且不需换光/交互/逐件可控时，同源整图
   生成（主体与环境同源光色）突破拼贴合成的贴入感地板；需换时段/
   动态光照/逐件编辑时回拼贴或纯程序化，接受地板上限。实测庭院：
   纯程序化 2.5 → 拼贴全混合 3.5/3.5 → 基底资产化 4.0/4.0 →
   同源整图 4.5/4.5（round16 双评审盲评）。代价：整图不可逐件改、
   光向时段写死、授权须复核、候选分母须报（6 候选选 1）。 */
export function wholeImageRoute({ targetFloor = 4.5, needsRelight = false,
    needsPerPartEdit = false, needsInteraction = false } = {}) {
  if (needsRelight || needsInteraction)
    return { route: 'procedural-or-collage',
      reason: '需换光/交互：同源整图光向写死，回程序化或拼贴' };
  if (needsPerPartEdit)
    return { route: 'collage-assets',
      reason: '需逐件可控：拼贴资产，接受贴入感地板约 4.0' };
  if (targetFloor > 4.0)
    return { route: 'whole-image-generated',
      reason: '目标地板 >4.0 且静态单帧：同源整图消贴入感' };
  return { route: 'collage-assets',
    reason: '目标 <=4.0：拼贴合成可控性更好' };
}

/* ---- 第十七轮：风格档位维（油画/AI 感扣分） ---- */

/* 用户判定 round16 同源整图盲评 4.5/4.5 仍「没达标：太油画/AI感」
   ——精致度维测不出风格档位错位，盲评量尺缺风格维。新增油画/AI
   感扣分维（5=干净克制无油画感，0=满屏油腻）：四信号各 0..1
   （辉光 bloom、笔触堆积 brushPileup、过饱和暖金 warmGold、
   细节无主次 detailFlat），加权扣分；任一信号 >=0.8 直接封顶
   2.5（单项油腻即出局，不靠平均稀释，与地板维同纪律）。
   风格方向先校准后冲分：方向未定前出真不同候选供用户选，
   盲评只作参考、用户判定为准。 */
export function oilAiStyleScore({ bloom = 0, brushPileup = 0,
    warmGold = 0, detailFlat = 0 } = {}) {
  const sig = { bloom, brushPileup, warmGold, detailFlat };
  const w = { bloom: 0.30, brushPileup: 0.30, warmGold: 0.25,
              detailFlat: 0.15 };
  let penalty = 0;
  for (const k in sig) penalty += w[k] * Math.min(1, Math.max(0, sig[k]));
  let score = 5 * (1 - penalty);
  const worst = Math.max(...Object.values(sig));
  if (worst >= 0.8) score = Math.min(score, 2.5);
  return { score: Math.round(score * 2) / 2,
           pass: score >= 3.5, worst };
}

/* ---- 第十八轮：A 清爽数字插画 recipe（用户选定方向打磨） ----
   干净色块/低饱和/无辉光无油画笔触是硬约束，细节密度靠
   结构填充不靠笔触堆积：草地不规则明暗团块（禁规整条纹）、
   石板暖灰不规则+草缝（禁蓝盘子）、前景框景+中景花带、
   猫柔影、屋瓦行列、藤蔓叶簇、树冠三层。编辑生成保守同构，
   候选区分度小，靠多候选+胜者变体逐项修丑点。 */
export function cleanDigitalRecipe() {
  return {
    style: 'clean-digital-illustration',
    hardBans: ['bloom-glow', 'oil-brush-pileup', 'oversaturated-warm-gold'],
    saturationMax: 0.55,
    ground: 'irregular-value-patches+flower-bands+foreground-frame',
    stones: 'warm-gray-irregular+grass-seams',
    canopyLayers: 3,
    shadow: 'soft-contact-no-hard-ellipse',
  };
}

/** 中景填充判据（§14.21）：结构填充不靠笔触；岛床/去圆球/路径咬合/猫融合四查。 */
export function midgroundFillCheck(m = {}) {
  const checks = {
    islandBeds: (m.islandBeds ?? 0) >= 2,
    shrubIrregular: (m.shrubHeightCV ?? 0) >= 0.25 && !(m.sphereShrubs ?? false),
    pathInterlock: (m.pathGroundcover ?? 0) >= 0.5,
    catBlend: (m.catContactShadow ?? 0) >= 0.5 && (m.catAmbientRim ?? 0) >= 0.3,
    lawnPatches: (m.lawnValuePatches ?? 0) >= 3,
  };
  const passed = Object.values(checks).filter(Boolean).length;
  return { checks, passed, total: 5, pass: passed >= 4 };
}

/** 构图密度判据（§14.22）：空地是骨架问题，编辑填充改不动，须换构图压缩空地占比。 */
export function compositionDensityCheck(m = {}) {
  const checks = {
    emptyGround: (m.emptyGroundShare ?? 1) <= 0.12,
    subjectShare: (m.subjectHeightShare ?? 0) >= 0.22,
    foregroundFrame: (m.foregroundFrameShare ?? 0) >= 0.15,
    groundDivided: (m.groundDividers ?? 0) >= 3,
    skyBand: (m.skyShare ?? 1) <= 0.35,
  };
  const passed = Object.values(checks).filter(Boolean).length;
  return { checks, passed, total: 5, pass: passed >= 4 };
}
