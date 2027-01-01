// transparent-system.js @approx — 透明介质生成件(spec/transparent-media.md 落地)。
// 界面+体积: Fresnel 精确式/Schlick(F0 由 IOR 导出, 能量守恒
// L=F*Lref+(1-F)*Ltrans) / Snell 矢量折射(TIR 返回 null, 临界角
// asin(n2/n1)) / Cauchy 色散 n(λ)=nd+B(1/λ²−1/λd²), Abbe 数标定 /
// Beer–Lambert 体积吸收 σa RGB(1/m, 场景单位换算 unitMeters 声明) /
// 厚度三来源: 几何壁厚器皿 lathe(外壁→杯口环→内壁连续剖面) +
// 常数 thickness 参数 + 路径 L=t/cosθt / 棱镜解析光线扇(逐波长
// 两次 Snell 求交, 光谱顺序与扇张角由 Cauchy 导出不手填) /
// 焦散光池 C1(亮环+光池+光谱彩边, 位置由调用方按光源方向偏移) /
// 影棚条光环境(亮条+暗带, 透明形体靠环境结构读出, spec 7)。
// 多层纪律(spec 8): 透射 pass 不含其他透射物体, 内层(液体/冰)
// 用 alpha 混合材质 makeLiquidMaterial 并 layerTransparent 排序,
// 禁止杯+酒+冰全 transmission 互相消失。
// 诚实边界: 透射为屏幕空间单次折射(three transmission pass),
// 无多重内反射/TIR 回退为环境反射; 焦散 C1 解析光池非光子映射;
// 色散材质内为 RGB 三射线, 真光谱只在棱镜解析扇(≥7 波长)。
// THREE 由调用方注入, 纯函数核可 node 单测。

const D2R = Math.PI / 180, R2D = 180 / Math.PI;
const clamp01 = x => Math.min(1, Math.max(0, x));

// 介质预设: nd=587.6nm 折射率, abbe=Vd, cauchyB μm², sigma=σa RGB 1/m
// IOR/Abbe/B measured 量级(spec 3.1 表); sigma estimated+tuned:
// 清玻璃微绿(绿吸收最低, 厚边发绿是真实签名), 彩色玻璃主吸收通道高。
export const MEDIA_PRESETS = {
  water:       { ior: 1.333, abbe: 55.8, cauchyB: 0.0031, sigma: [0.40, 0.07, 0.02] },
  ice:         { ior: 1.310, abbe: 55,   cauchyB: 0.0031, sigma: [0.35, 0.10, 0.05], scatter: 6 },
  fusedSilica: { ior: 1.458, abbe: 67.8, cauchyB: 0.0035, sigma: [0.05, 0.03, 0.04] },
  acrylic:     { ior: 1.491, abbe: 57.4, cauchyB: 0.0045, sigma: [0.08, 0.05, 0.06] },
  crownGlass:  { ior: 1.517, abbe: 64.2, cauchyB: 0.0042, sigma: [0.60, 0.25, 0.45] },
  sodaGlass:   { ior: 1.520, abbe: 59,   cauchyB: 0.0045, sigma: [0.70, 0.30, 0.50] },
  greenGlass:  { ior: 1.520, abbe: 59,   cauchyB: 0.0045, sigma: [6.0, 1.2, 4.5] },
  amberGlass:  { ior: 1.520, abbe: 59,   cauchyB: 0.0045, sigma: [0.8, 7.0, 22.0] },
  rubyGlass:   { ior: 1.520, abbe: 59,   cauchyB: 0.0045, sigma: [0.6, 26.0, 16.0] },
  cobaltGlass: { ior: 1.520, abbe: 59,   cauchyB: 0.0045, sigma: [20.0, 9.0, 0.7] },
  crystal:     { ior: 1.600, abbe: 40,   cauchyB: 0.0080, sigma: [0.35, 0.18, 0.30] },
  flintGlass:  { ior: 1.728, abbe: 28.4, cauchyB: 0.0130, sigma: [0.50, 0.30, 0.55] },
  sapphire:    { ior: 1.770, abbe: 72,   cauchyB: 0.0045, sigma: [0.05, 0.04, 0.05] },
  diamond:     { ior: 2.417, abbe: 32,   cauchyB: 0.0200, sigma: [0.02, 0.02, 0.03] },
  amber:       { ior: 1.540, abbe: 45,   cauchyB: 0.0060, sigma: [0.5, 3.5, 14.0] },
  jade:        { ior: 1.620, abbe: 50,   cauchyB: 0.0050, sigma: [3.0, 0.8, 2.2], scatter: 18 },
};

// ---- 纯函数核: 界面 ----
export const f0FromIOR = (n, n1 = 1) => ((n - n1) / (n + n1)) ** 2;
import { fresnelSchlick as schlick } from '../detail/render-kernels.js';
export const fresnelSchlick = (cosTheta, f0) => schlick(cosTheta, f0);
// 精确 Fresnel(非偏振): cosI 入射角余弦, n1→n2; TIR 时返回 1
export function fresnelExact(cosI, n1, n2) {
  const sin2T = (n1 / n2) ** 2 * (1 - cosI * cosI);
  if (sin2T >= 1) return 1;                              // 全内反射
  const cosT = Math.sqrt(1 - sin2T);
  const rs = ((n1 * cosI - n2 * cosT) / (n1 * cosI + n2 * cosT)) ** 2;
  const rp = ((n1 * cosT - n2 * cosI) / (n1 * cosT + n2 * cosI)) ** 2;
  return (rs + rp) / 2;
}
export const criticalAngleDeg = (n1, n2 = 1) =>
  n1 > n2 ? Math.asin(n2 / n1) * R2D : null;            // 光疏→光密无 TIR
export const brewsterAngleDeg = (n1, n2) => Math.atan2(n2, n1) * R2D;
// Snell 矢量折射: d 入射方向(单位), N 法线(迎光面), eta=n1/n2
// 返回折射方向或 null(TIR, 调用方回退反射, spec 2.3)
export function refractDir(d, N, eta) {
  const cosI = -(d[0] * N[0] + d[1] * N[1] + d[2] * N[2]);
  const k = 1 - eta * eta * (1 - cosI * cosI);
  if (k < 0) return null;
  const f = eta * cosI - Math.sqrt(k);
  return [eta * d[0] + f * N[0], eta * d[1] + f * N[1], eta * d[2] + f * N[2]];
}
// 平行平板横向位移(spec 2.1): 窗玻璃出射平行、只移位
export function plateShift(thickness, incidenceDeg, n) {
  const i = incidenceDeg * D2R, r = Math.asin(Math.sin(i) / n);
  return thickness * Math.sin(i - r) / Math.cos(r);
}
// 路径长度 L=t/cosθt(spec 5): 掠射边缘路径最长→最饱和
export function pathLength(thickness, cosI, n) {
  const sinT = Math.sqrt(Math.max(0, 1 - cosI * cosI)) / n;
  return thickness / Math.sqrt(Math.max(0.02, 1 - sinT * sinT));
}

// ---- 纯函数核: 色散 ----
const LAMBDA_D = 0.5876;                                  // μm
export const iorAt = (preset, lambdaNm) => {
  const l = lambdaNm / 1000;
  return preset.ior + preset.cauchyB * (1 / (l * l) - 1 / (LAMBDA_D ** 2));
};
export const abbeFromCauchy = preset =>
  (preset.ior - 1) / (iorAt(preset, 486.1) - iorAt(preset, 656.3));
// 棱镜偏向(spec 3.2): 返回 null 表示第二面 TIR 无出射
export function prismDeviation(apexDeg, incidenceDeg, n) {
  const r1 = Math.asin(Math.sin(incidenceDeg * D2R) / n);
  const r2 = apexDeg * D2R - r1;
  const s = n * Math.sin(r2);
  if (s >= 1 || r2 < 0) return null;
  const exit = Math.asin(s) * R2D;
  return { r1Deg: r1 * R2D, r2Deg: r2 * R2D, exitDeg: exit,
           deviationDeg: incidenceDeg + exit - apexDeg };
}
export const prismMinDeviation = (apexDeg, n) =>
  2 * Math.asin(n * Math.sin(apexDeg * D2R / 2)) * R2D - apexDeg;
// 最小偏向入射角 i=(A+δmin)/2, 光谱扇以此为中心最对称
export const prismMinIncidence = (apexDeg, n) =>
  (apexDeg + prismMinDeviation(apexDeg, n)) / 2;
// 薄膜干涉反射权重 RGB(spec 3.3): 膜厚 nm, 一次半波损失
export function thinFilmRGB(thicknessNm, cosTheta = 1, nFilm = 1.38) {
  return [650, 550, 450].map(lam => {
    const phase = 4 * Math.PI * nFilm * thicknessNm * cosTheta / lam + Math.PI;
    return Math.sin(phase / 2) ** 2;
  });
}
// 波长→近似 RGB(光谱扇着色, 380–700nm 分段线性, 边缘衰减)
export function wavelengthToRGB(nm) {
  let r = 0, g = 0, b = 0;
  if (nm < 440) { r = (440 - nm) / 60; b = 1; }
  else if (nm < 490) { g = (nm - 440) / 50; b = 1; }
  else if (nm < 510) { g = 1; b = (510 - nm) / 20; }
  else if (nm < 580) { r = (nm - 510) / 70; g = 1; }
  else if (nm < 645) { r = 1; g = (645 - nm) / 65; }
  else r = 1;
  const edge = nm < 420 ? 0.35 + 0.65 * (nm - 380) / 40
             : nm > 660 ? 0.35 + 0.65 * (700 - nm) / 40 : 1;
  return [r * edge, g * edge, b * edge];
}

// ---- 纯函数核: 体积 ----
export const beerTransmittance = (sigma, L) =>
  sigma.map(s => Math.exp(-s * Math.max(0, L)));
// sigma(1/m) + 单位换算 → 引擎衰减色/距离对:
// coeff=-ln(color)/D=sigmaScene, 取 D=1/max(sigmaScene) 防 color 下溢
export function attenuationPair(sigma, unitMeters = 1) {
  const s = sigma.map(v => v * unitMeters);
  const m = Math.max(...s, 1e-6), D = 1 / m;
  return { color: s.map(v => Math.exp(-v * D)), distance: D };
}

// ---- 材质生成件 ----
// 真透射材质: transmission=1(非 opacity 冒充), F0 由 ior 导出,
// 厚度衰减由 sigma+unitMeters 标定, 色散 RGB 三射线强度由 Abbe 导出
// (three dispersion 参数: halfSpread=(ior-1)*0.025*dispersion,
//  物理 Δn 半宽≈(nd-1)/(2*Vd) 量级 ⇒ dispersion≈20/Vd, derived)。
export function makeTransparentMaterial(THREE, {
  preset = 'crownGlass', roughness = 0.05, thickness = 0.3,
  unitMeters = 0.1, dispersionScale = 1, tint = 0xffffff,
  envMapIntensity = 1.15, iridescence = 0, clearcoat = 0,
} = {}) {
  const p = typeof preset === 'string' ? MEDIA_PRESETS[preset] : preset;
  const att = attenuationPair(p.sigma, unitMeters);
  return new THREE.MeshPhysicalMaterial({
    color: tint, metalness: 0, roughness,
    transmission: 1, thickness, ior: p.ior,
    attenuationColor: new THREE.Color(...att.color),
    attenuationDistance: att.distance,
    dispersion: Math.min(2, 20 / p.abbe) * dispersionScale,
    envMapIntensity, specularIntensity: 1,
    iridescence, iridescenceIOR: 1.38,
    clearcoat, clearcoatRoughness: 0.08,
  });
}
// 内层液体/冰材质(spec 8): alpha 混合而非 transmission,
// 保证透过外层玻璃可见; 颜色是体积吸收的等效表达(深度感靠
// 液面高光+弯月面环, 不靠逐像素路径——声明近似)。
export function makeLiquidMaterial(THREE, {
  color = 0xb45a12, opacity = 0.86, roughness = 0.06, envMapIntensity = 0.55,
} = {}) {
  return new THREE.MeshPhysicalMaterial({
    color, metalness: 0, roughness, transparent: true, opacity,
    clearcoat: 0.4, clearcoatRoughness: 0.12,
    envMapIntensity, depthWrite: false,
  });
}
// 多层排序: 外层后画(高 renderOrder), 内层先画; 全部关深度写
export function layerTransparent(...meshesOuterToInner) {
  const n = meshesOuterToInner.length;
  meshesOuterToInner.forEach((m, i) => {
    m.renderOrder = 10 + (n - i);
    if (m.material) m.material.depthWrite = false;
  });
}

// ---- 器皿几何: 真实壁厚 lathe(spec 5) ----
// 剖面连续: 外壁底→外壁顶→杯口环→内壁顶→内壁底→轴心,
// 杯口环面可见、内外双层高光可数(验收 5)。半径/高为场景单位。
const VESSEL_PROFILES = {
  tumbler: { // 直筒杯: 厚底
    outer: [[0.001, 0], [0.42, 0], [0.46, 0.03], [0.48, 0.55], [0.50, 1.05], [0.505, 1.30]],
    wall: 0.035, base: 0.16 },
  bottle: { // 酒瓶: 肩+颈+唇
    outer: [[0.001, 0], [0.40, 0], [0.44, 0.04], [0.45, 0.85], [0.43, 1.18],
            [0.30, 1.48], [0.155, 1.72], [0.145, 2.05], [0.165, 2.12], [0.165, 2.22]],
    wall: 0.030, base: 0.10 },
  vase: { // 花瓶: 收腰喇叭口
    outer: [[0.001, 0], [0.34, 0], [0.42, 0.05], [0.50, 0.45], [0.44, 0.95],
            [0.30, 1.30], [0.28, 1.55], [0.38, 1.82], [0.44, 1.95]],
    wall: 0.028, base: 0.12 },
  wine: { // 葡萄酒杯: 底座+细茎+杯肚(茎实心, 肚壁厚)
    outer: [[0.001, 0], [0.36, 0], [0.37, 0.035], [0.10, 0.10], [0.045, 0.30],
            [0.045, 0.72], [0.09, 0.82], [0.34, 0.95], [0.47, 1.22], [0.48, 1.52],
            [0.40, 1.86], [0.36, 2.02]],
    wall: 0.022, base: 0.80 },
};
export function makeGlassVessel(THREE, {
  kind = 'tumbler', material, segments = 96, scale = 1,
} = {}) {
  const prof = VESSEL_PROFILES[kind];
  const outer = prof.outer, top = outer[outer.length - 1];
  const pts = outer.map(([r, y]) => new THREE.Vector2(r * scale, y * scale));
  // 杯口环 + 内壁(逆序, 半径减壁厚, 底部抬高 base 厚底)
  pts.push(new THREE.Vector2((top[0] - prof.wall) * scale, top[1] * scale));
  for (let i = outer.length - 1; i >= 0; i--) {
    const [r, y] = outer[i];
    if (y < prof.base) continue;
    pts.push(new THREE.Vector2(Math.max(0.001, r - prof.wall) * scale,
                               Math.max(y, prof.base) * scale));
  }
  pts.push(new THREE.Vector2(0.001, prof.base * scale));
  const geo = new THREE.LatheGeometry(pts, segments);
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = `glass-${kind}`;
  const height = top[1] * scale;
  // 内半径插值(液体填充贴壁用, spec 8 接触界面无缝)
  const innerRadiusAt = y => {
    const yy = y / scale;
    for (let i = 1; i < outer.length; i++) {
      if (yy <= outer[i][1]) {
        const [r0, y0] = outer[i - 1], [r1, y1] = outer[i];
        const t = y1 > y0 ? (yy - y0) / (y1 - y0) : 0;
        return Math.max(0.001, (r0 + (r1 - r0) * t - prof.wall) * scale);
      }
    }
    return Math.max(0.001, (top[0] - prof.wall) * scale);
  };
  return { mesh, kind, height, wall: prof.wall * scale,
           base: prof.base * scale, innerRadiusAt };
}
// 液体填充: 贴内壁 lathe 实心体, 顶面液面+边缘弯月面微抬(spec 8)
export function makeLiquidFill(THREE, vessel, {
  level = 0.75, material, segments = 72, meniscus = 0.012,
} = {}) {
  const yTop = vessel.base + (vessel.height - vessel.base) * level;
  const pts = [new THREE.Vector2(0.001, vessel.base + 0.002)];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const y = vessel.base + (yTop - vessel.base) * i / steps;
    pts.push(new THREE.Vector2(vessel.innerRadiusAt(y) * 0.995, y));
  }
  const rTop = vessel.innerRadiusAt(yTop) * 0.995;
  pts.push(new THREE.Vector2(rTop, yTop + meniscus));       // 弯月面爬壁
  pts.push(new THREE.Vector2(rTop * 0.82, yTop + meniscus * 0.25));
  pts.push(new THREE.Vector2(0.001, yTop));                  // 液面中心
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(pts, segments), material);
  mesh.name = 'liquid-fill';
  return { mesh, levelY: yTop };
}

// ---- 棱镜几何 + 解析光谱扇(spec 3.2) ----
// 等边棱镜(顶角 60°)沿 z 拉伸, 平面法线(非索引几何)
export function makePrism(THREE, { size = 1.4, length = 1.1, material } = {}) {
  const h = size * Math.sqrt(3) / 2;
  const A = [0, h], B = [-size / 2, 0], C = [size / 2, 0];
  const z0 = -length / 2, z1 = length / 2;
  const quad = (p, q) => [ // p→q 边拉伸成面, 两三角
    [p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1],
    [p[0], p[1], z0], [q[0], q[1], z1], [p[0], p[1], z1]];
  const tri = (z, flip) => flip
    ? [[A[0], A[1], z], [C[0], C[1], z], [B[0], B[1], z]]
    : [[A[0], A[1], z], [B[0], B[1], z], [C[0], C[1], z]];
  const verts = [...quad(B, A), ...quad(A, C), ...quad(C, B),
                 ...tri(z0, true), ...tri(z1, false)].flat();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();                                // 非索引=平面法线
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'prism';
  return { mesh, apex: A, baseL: B, baseR: C, height: h };
}
// 逐波长解析追迹(2D, 棱镜局部坐标, 顶角朝上):
// 入射方向角 incidenceDirDeg(0=向右), entryT 入射点沿左面参数
// (0=底角,1=顶角)。返回每波长路径点列+RGB, TIR 波长剔除。
export function prismFanPaths({
  size = 1.4, preset = 'flintGlass', incidenceDirDeg = 28,
  entryT = 0.52, wavelengths = [650, 610, 580, 550, 510, 470, 440, 405],
  sourceDist = 3.2, screenDist = 4.2,
} = {}) {
  const p = typeof preset === 'string' ? MEDIA_PRESETS[preset] : preset;
  const h = size * Math.sqrt(3) / 2;
  const A = [0, h], B = [-size / 2, 0], C = [size / 2, 0];
  const entry = [B[0] + (A[0] - B[0]) * entryT, B[1] + (A[1] - B[1]) * entryT];
  const phi = incidenceDirDeg * D2R;
  const d0 = [Math.cos(phi), Math.sin(phi), 0];
  const source = [entry[0] - d0[0] * sourceDist, entry[1] - d0[1] * sourceDist];
  // 左面外法线 / 右面外法线(等边: 150° / 30°)
  const nL = [Math.cos(150 * D2R), Math.sin(150 * D2R), 0];
  const nR = [Math.cos(30 * D2R), Math.sin(30 * D2R), 0];
  const paths = [];
  for (const lam of wavelengths) {
    const n = iorAt(p, lam);
    const d1 = refractDir(d0, nL, 1 / n);
    if (!d1) continue;
    // 与右面求交: 右面过 A,C, 法线 nR
    const denom = d1[0] * nR[0] + d1[1] * nR[1];
    if (Math.abs(denom) < 1e-6) continue;
    const t = ((A[0] - entry[0]) * nR[0] + (A[1] - entry[1]) * nR[1]) / denom;
    if (t <= 0) continue;
    const exit = [entry[0] + d1[0] * t, entry[1] + d1[1] * t];
    // 出射点须落在右面线段内
    const segT = (exit[1] - C[1]) / (A[1] - C[1]);
    if (segT < 0 || segT > 1) continue;
    const d2 = refractDir(d1, [-nR[0], -nR[1], 0], n);      // 内→外
    if (!d2) continue;                                       // 第二面 TIR
    const end = [exit[0] + d2[0] * screenDist, exit[1] + d2[1] * screenDist];
    paths.push({ lambda: lam, ior: n, rgb: wavelengthToRGB(lam),
                 points: [source, entry, exit, end],
                 exitDirDeg: Math.atan2(d2[1], d2[0]) * R2D });
  }
  return { paths, entry, source, incidenceDirDeg };
}
// 光束/光谱带 ribbon: 路径折线→带宽面片, uv.y 横向软边,
// additive 混合; 白光束与彩色扇同机制(颜色逐路径)
export function makeBeamRibbons(THREE, paths, {
  width = 0.055, opacity = 0.85, z = 0, depthTest = true,
} = {}) {
  const pos = [], col = [], uv = [], idx = [];
  let base = 0;
  for (const path of paths) {
    const pts = path.points, rgb = path.rgb || [1, 1, 1];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[Math.min(i + 1, pts.length - 1)];
      const r = pts[Math.max(i - 1, 0)];
      let dx = q[0] - r[0], dy = q[1] - r[1];
      const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
      const w = (path.width ?? width) / 2;
      pos.push(p[0] - dy * w, p[1] + dx * w, z, p[0] + dy * w, p[1] - dx * w, z);
      col.push(...rgb, ...rgb);
      uv.push(i / (pts.length - 1), 0, i / (pts.length - 1), 1);
      if (i > 0) {
        const a = base + (i - 1) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    base += pts.length * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest, blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide, vertexColors: true,
    uniforms: { uOpacity: { value: opacity } },
    vertexShader: `varying vec2 vUv;varying vec3 vC;
      void main(){vUv=uv;vC=color;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float uOpacity;varying vec2 vUv;varying vec3 vC;
      void main(){float edge=sin(vUv.y*3.14159);
        float a=pow(edge,1.6)*uOpacity;
        gl_FragColor=vec4(vC*a,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>}`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'beam-ribbons'; mesh.renderOrder = 20;
  return mesh;
}

// ---- 焦散光池 C1(spec 6) ----
// 解析亮环+中心光池+光谱彩边(通道径向错位), additive 贴接收面;
// 调用方按光源方向把光池偏移到物体对侧, 光源动光池须跟着动。
export function makeCausticPatch(THREE, {
  radius = 0.85, strength = 0.75, tint = 0xfff2d8, spectral = 0.5,
} = {}) {
  const uniforms = {
    uStrength: { value: strength }, uSpectral: { value: spectral },
    uTint: { value: new THREE.Color(tint) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vUv;void main(){vUv=uv;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: /* glsl */`
      uniform float uStrength,uSpectral;uniform vec3 uTint;varying vec2 vUv;
      float pool(float r){
        float ring=exp(-pow((r-0.62)*4.2,2.0));        // 杯底亮环
        float core=exp(-r*r*3.4)*0.85;                 // 中心光池
        vec2 q=(vUv-0.5)*2.0;
        float web=0.72+0.28*sin(q.x*8.0+sin(q.y*6.0)*2.2)*sin(q.y*7.0+sin(q.x*5.0)*1.8);
        return (ring*web+core)*smoothstep(1.0,0.72,r);
      }
      void main(){
        vec2 p=(vUv-0.5)*2.0;float r=length(p);
        float dr=uSpectral*0.045;
        vec3 c=vec3(pool(max(r-dr,0.0)),pool(r),pool(r+dr)); // 彩边: 通道错位
        float a=uStrength;
        gl_FragColor=vec4(uTint*c*a,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.name = 'caustic-patch'; mesh.renderOrder = 3;
  return { mesh, uniforms };
}

// ---- 影棚条光环境(spec 7) ----
// 黑房间+竖条柔光箱+顶光+暗带: 反射有结构, 轮廓条高光可读。
// 返回 PMREM 纹理, 调用方 scene.environment=tex(背景另行布置)。
export function makeStudioEnv(THREE, renderer, {
  stripColor = 0xffffff, stripIntensity = 14, warmIntensity = 5,
} = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0c10);
  const strip = (w, h, x, y, z, ry, color, intensity) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    m.material.color = new THREE.Color(color).multiplyScalar(intensity);
    m.position.set(x, y, z); m.rotation.y = ry;
    scene.add(m);
  };
  strip(1.1, 9, -7, 2.5, 0, Math.PI / 2, stripColor, stripIntensity);   // 左竖条
  strip(0.7, 9, 7, 2.5, -1, -Math.PI / 2, 0xdfeaff, stripIntensity * 0.75); // 右竖条
  strip(9, 1.4, 0, 7, 0, 0, 0xfff4e0, warmIntensity);                    // 顶暖条
  strip(7, 2.2, 0, 2.2, -8, 0, 0xbfd4e6, warmIntensity * 0.55);          // 背景亮带
  strip(10, 1.0, 0, -4.5, 2, 0, 0x2a3442, 1.2);                          // 地面微光
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(scene, 0.04).texture;
  pmrem.dispose();
  return tex;
}
