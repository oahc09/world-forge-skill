// material-identity.js @approx — 材质身份生成件(rerun11 方向① R1/R2)。
// 病灶(rerun10): 材质地板维 -0.70 最大差距; 冰墙靠单张 canvas 近似
// (R7 +0.1 已证路径但 emissive 均匀回填无深度), 玻璃碗是 Fresnel
// alpha 壳冒充透射(真透射未做), R4 饱和回收过暗(meanL .355)教训:
// 饱和与亮度必须联动标定, 只回收饱和必过暗。
// 本件把「身份」做成可测的生成参数, 而非逐题手调:
//  R1 冰/雪/月: 纯函数像素场(确定性种子, node 可测)生成
//     map/roughnessMap/emissiveMap 三图同源 —— 身份签名 =
//     冰: 块内纵向分带(霜顶>冰蓝>深带>节理)+块心次表面光池
//     (emissive 只在光池/裂纹, 不均匀回填)+裂纹脉+气泡+节理霜线,
//     粗糙度与霜/深带反相关(霜糙深滑);
//     雪: 蓝白斑驳+闪点 glint(emissive 只在闪点)+sheen 绒边;
//     月: 反照率斑(月海暗斑)+环形山(向阳 rim 亮/背阳影)+
//     明暗界线 terminator 渐变(R6 已证 +0.2 的机制参数化)。
//     建筑大面冰走近似档(spec/transparent-media 冰砌块墙: clearcoat
//     湿冰面+次表面回填+sheen 冷边, 无折射采样须声明), hero 冰件
//     真透射走 transparent-system。
//  R2 玻璃真透射: transmission=1(禁 opacity 冒充)+thickness 光学
//     路径随件尺寸+attenuation 体积吸收(色在体积不在表面, 薄淡
//     厚浓)+色散: Abbe 导出 δ=(nF-nC)/(nd-1)=1/Vd, three r160 无
//     dispersion 属性, 以 onBeforeCompile 把透射采样拆 RGB 三通道
//     按折射位移方向偏移(蓝弯多红弯少, spec 3.1 顺序); r167+
//     有 material.dispersion 时直接赋值同口径。iridescence 薄膜
//     只作微彩不冒充色散。亮度守卫: attenuationDistance 与
//     thickness 联动使最弱通道透射 T>=0.55, tint 先向白回收
//     0.45 再进吸收 —— 饱和靠体积吸收谱形(min 通道压低)不靠
//     压暗整体(R4 教训)。
// 嵌套件 alpha 预算(spec 嵌套 alpha 预算): alphaBudget() 反解单层
// alpha; 真透射档嵌套件互相不在透射 RT 内(spec 8), 靠不透明
// rim/hub 读嵌套, 须声明。
// THREE 由调用方注入, 纯函数核可 node 单测(tests/material-identity)。

const clamp01 = x => Math.min(1, Math.max(0, x));
const lerp = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const smooth = (lo, hi, x) => { const t = clamp01((x - lo) / (hi - lo)); return t * t * (3 - 2 * t); };

// 确定性种子 RNG(mulberry32) + 整数哈希(像素场无状态可复现)
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash2 = (x, y, seed) => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
// 可平铺 value noise: 周期 period(格), u/v 为格坐标
function vnoise(u, v, period, seed) {
  const xi = Math.floor(u), yi = Math.floor(v), xf = u - xi, yf = v - yi;
  const w = (a, b) => hash2(((a % period) + period) % period, ((b % period) + period) % period, seed);
  const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
  return lerp(lerp(w(xi, yi), w(xi + 1, yi), sx), lerp(w(xi, yi + 1), w(xi + 1, yi + 1), sx), sy);
}
function fbm(u, v, period, seed, oct = 4) {
  let a = 0, amp = 0.5, p = period, uu = u, vv = v;
  for (let i = 0; i < oct; i++) { a += amp * vnoise(uu, vv, p, seed + i * 101); uu *= 2; vv *= 2; p *= 2; amp *= 0.5; }
  return a / (1 - Math.pow(0.5, oct));
}

// 起始档(来源分级: 颜色 tuned 自 R7 实测档提亮一阶; 光学量 measured/
// derived 见 spec/transparent-media 2.2/3.1; 剂量 tuned 待 held-out)
export const IDENTITY_PRESETS = {
  iceWall: { tileMeters: 9.6, cols: 4, rows: 8,           // 块 2.4m 宽/行高 1.2m(R7)
    frost: [0.93, 0.98, 1.00], ice: [0.62, 0.80, 0.94], deep: [0.38, 0.58, 0.78],
    joint: [0.20, 0.42, 0.62], pool: [0.12, 0.48, 0.80],   // 次表面光池 emissive 色
    clearcoat: 0.80, clearcoatRoughness: 0.22, sheen: 0.5, sheenColor: 0x9fd4ff,
    iridescence: 0.22, emissiveIntensity: 1.10, envMapIntensity: 1.15 },
  snow: { base: [0.95, 0.97, 1.00], shadow: [0.72, 0.82, 0.96], glintThreshold: 0.9965,
    sheen: 1.0, sheenColor: 0xdceeff, clearcoat: 0.25, clearcoatRoughness: 0.5,
    emissiveIntensity: 0.9, envMapIntensity: 0.9 },
  moon: { highland: [0.72, 0.71, 0.69], mare: [0.34, 0.35, 0.38], craters: 90,
    terminatorSoftness: 0.18, roughness: 0.95 },
  glassBowl: { ior: 1.52, abbe: 59, transmission: 1.0, roughness: 0.03,
    clearcoat: 0.6, clearcoatRoughness: 0.12, iridescence: 0.35,
    iridescenceIOR: 1.3, iridescenceThicknessRange: [120, 420],
    specularIntensity: 1.3, envMapIntensity: 0.55, dispersionScale: 6, // tuned: 物理 δ=1/59 不可见, ×6 边缘微彩
    tintWhiteMix: 0.18, minTransmittance: 0.55 },          // 亮度守卫(R4 教训)
};

// ---- R1 纯函数像素场: 返回 RGBA buffer, row0 = v0(底), 可平铺 ----
function blank(size) { return new Uint8ClampedArray(size * size * 4); }
function put(buf, size, x, y, c) { const i = (y * size + x) * 4;
  buf[i] = c[0] * 255; buf[i + 1] = c[1] * 255; buf[i + 2] = c[2] * 255; buf[i + 3] = 255; }

export function iceWallPixels({ size = 512, seed = 7 } = {}) {
  const P = IDENTITY_PRESETS.iceWall, map = blank(size), rough = blank(size), emis = blank(size);
  const bw = size / P.cols, bh = size / P.rows;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    const row = Math.floor(v * P.rows), off = (row % 2) * 0.5;
    const colF = u * P.cols + off, col = Math.floor(colF);
    const tx = colF - col, ty = v * P.rows - row;            // 块内坐标, ty=1 块顶
    const bh1 = hash2(col, row, seed), bh2 = hash2(col, row, seed + 55);
    // 纵向分带: 节理上沿深 -> 深带 -> 冰蓝 -> 霜顶
    let c = ty < 0.18 ? mix3(P.joint, P.deep, ty / 0.18)
      : ty < 0.55 ? mix3(P.deep, P.ice, (ty - 0.18) / 0.37)
      : mix3(P.ice, P.frost, Math.pow((ty - 0.55) / 0.45, 1.4));
    c = mix3(c, [c[0] * 0.92, c[1] * 0.97, Math.min(1, c[2] * 1.05)], bh1 * 0.7); // 块间色相抖
    const lum = 0.92 + bh2 * 0.16; c = [c[0] * lum, c[1] * lum, c[2] * lum];
    // strata 波纹分带(噪声翘曲的横纹)
    const warp = fbm(u * 6, v * 6, 6, seed + 3, 2);
    const strata = Math.sin((v * P.rows * 5 + warp * 1.6 + bh1 * 6.28) * 6.28318);
    const sAmt = 0.05 + 0.05 * bh2;
    c = c.map(ch => ch * (1 + strata * sAmt));
    // 块心次表面光池: 距块心(略偏下)越近越深蓝发光 —— 深度签名
    const dx = (tx - 0.5) * 2, dy = (ty - 0.38) * 2.4;
    const pool = Math.exp(-(dx * dx + dy * dy) * 2.6) * (0.55 + 0.45 * bh1);
    c = mix3(c, [0.20, 0.46, 0.74], pool * 0.45);
    // 裂纹脉: ridged fbm 薄亮线 + 邻侧暗线
    const ridge = Math.abs(fbm(u * 9 + bh1, v * 9, 9, seed + 9, 3) - 0.5);
    const crack = smooth(0.035, 0.0, ridge) * smooth(0.15, 0.45, ty);
    c = mix3(c, [0.94, 0.99, 1.0], crack * 0.75);
    // 气泡/杂质斑点
    const bub = hash2(x >> 1, y >> 1, seed + 21);
    if (bub > 0.992) c = mix3(c, [1, 1, 1], 0.55);
    else if (bub < 0.004) c = mix3(c, [0.08, 0.24, 0.42], 0.5);
    // 节理: 块底深缝 + 缝上霜亮线 + 竖缝
    const jointY = smooth(2.2 / bh, 0, ty), frostLine = smooth(0.012, 0, Math.abs(ty - 4.5 / bh));
    const jointX = smooth(1.6 / bw, 0, Math.min(tx, 1 - tx));
    c = mix3(c, P.joint, Math.max(jointY, jointX * 0.85));
    c = mix3(c, [0.90, 0.97, 1.0], frostLine * 0.8);
    const frostTop = smooth(0.90, 1.0, ty);
    c = mix3(c, P.frost, frostTop * 0.55);
    put(map, size, x, y, c.map(clamp01));
    // 粗糙度: 霜/节理糙, 深带滑, 裂纹中糙(与身份带反相关)
    const r = clamp01(0.14 + frostTop * 0.42 + Math.max(jointY, jointX) * 0.4
      + crack * 0.22 + (1 - ty) * 0.06 + warp * 0.10);
    put(rough, size, x, y, [r, r, r]);
    // emissive: 只光池 + 裂纹微光(不均匀回填)
    const e = pool * 0.85 + crack * 0.30;
    put(emis, size, x, y, P.pool.map(ch => ch * e));
  }
  return { map, roughness: rough, emissive: emis, size };
}

export function snowPixels({ size = 256, seed = 8 } = {}) {
  const P = IDENTITY_PRESETS.snow, map = blank(size), rough = blank(size), emis = blank(size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    const mottle = fbm(u * 5, v * 5, 5, seed, 4);
    const drift = fbm(u * 2, v * 7, 2, seed + 7, 3);          // 风纹横向拉长
    let c = mix3(P.shadow, P.base, clamp01(mottle * 0.75 + drift * 0.45));
    const glint = hash2(x, y, seed + 13) > P.glintThreshold ? 1 : 0;
    if (glint) c = [1, 1, 1];
    put(map, size, x, y, c);
    const r = glint ? 0.05 : clamp01(0.55 + mottle * 0.3);
    put(rough, size, x, y, [r, r, r]);
    put(emis, size, x, y, glint ? [0.85, 0.92, 1.0] : [0, 0, 0]);
  }
  return { map, roughness: rough, emissive: emis, size };
}

export function moonPixels({ size = 512, seed = 11, phase = 0.72, sunAzimuth = -0.6 } = {}) {
  const P = IDENTITY_PRESETS.moon, map = blank(size), bump = blank(size);
  const rand = rng(seed), craters = [];
  for (let i = 0; i < P.craters; i++)
    craters.push({ x: rand(), y: rand(), r: 0.008 + Math.pow(rand(), 2.2) * 0.055, d: 0.5 + rand() * 0.5 });
  const sx = Math.cos(sunAzimuth), sy = Math.sin(sunAzimuth);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    const mare = smooth(0.52, 0.68, fbm(u * 3, v * 3, 3, seed + 5, 4));
    let c = mix3(P.highland, P.mare, mare);
    const grain = fbm(u * 24, v * 24, 24, seed + 9, 3);
    c = c.map(ch => ch * (0.90 + grain * 0.20));
    let hgt = grain * 0.3;
    for (const cr of craters) {                              // 环形山: 向阳 rim 亮/背阳内影
      let ddx = u - cr.x, ddy = v - cr.y;
      ddx -= Math.round(ddx); ddy -= Math.round(ddy);        // 平铺环绕
      const d = Math.hypot(ddx, ddy) / cr.r;
      if (d > 1.6) continue;
      const facing = d > 1e-4 ? (ddx * sx + ddy * sy) / (d * cr.r) : 0;
      const rim = Math.exp(-Math.pow(d - 1, 2) * 14) * cr.d;
      const bowl = smooth(1, 0.2, d) * cr.d;
      c = c.map(ch => ch * (1 + rim * facing * 0.55 - bowl * (0.30 - facing * 0.22)));
      hgt += rim * 0.7 - bowl * 0.6;
    }
    // 明暗界线: phase=亮面占比, 界线处软渐变(R6 机制)
    const term = smooth(phase + P.terminatorSoftness, phase - P.terminatorSoftness, u);
    c = c.map(ch => ch * (0.06 + 0.94 * term));
    put(map, size, x, y, c.map(clamp01));
    const b = clamp01(0.5 + hgt * 0.5); put(bump, size, x, y, [b, b, b]);
  }
  return { map, bump, size };
}

// 像素场统计(单测/验收共用): 均值/蓝优势/亮暗带
export function pixelStats(buf) {
  let r = 0, g = 0, b = 0; const n = buf.length / 4;
  for (let i = 0; i < buf.length; i += 4) { r += buf[i]; g += buf[i + 1]; b += buf[i + 2]; }
  return { mean: [(r / n) / 255, (g / n) / 255, (b / n) / 255],
    luminance: (0.2126 * r + 0.7152 * g + 0.0722 * b) / n / 255 };
}

// ---- R2 玻璃真透射参数(纯函数, 亮度守卫可测) ----
// tint: [r,g,b] 0..1 音名色; radius: 件半径(场景单位); nested: 嵌套层数
export function glassBowlParams({ tint = [1, 1, 1], radius = 1, nested = 1 } = {}) {
  const P = IDENTITY_PRESETS.glassBowl;
  const thickness = 0.06 + radius * 0.13;                    // 光学路径随件尺寸(大碗色深)
  const attColor = tint.map(ch => lerp(ch, 1, P.tintWhiteMix));
  // attenuationDistance 与 thickness 联动: T=attColor^(thickness/dist)
  // 最弱通道 T>=minTransmittance -> dist >= thickness*ln(minAtt)/ln(minT)
  const minAtt = Math.max(0.02, Math.min(...attColor));
  const distForGuard = thickness * Math.log(minAtt) / Math.log(P.minTransmittance);
  // 衰减距离是材料常数(不随件尺寸缩放, 否则 T 与厚度无关=厚薄同色);
  // 0.45 场景单位 tuned(dose4: 0.85 透射奶白, 饱和靠吸收加深),
  // 亮度守卫在高饱和 tint 时抬高至 T_min=0.55 地板
  const attenuationDistance = Math.max(0.45, distForGuard);
  const predictedT = attColor.map(ch => Math.pow(ch, thickness / attenuationDistance));
  const dispersionDelta = (1 / P.abbe) * P.dispersionScale;  // δ=(nF-nC)/(nd-1)=1/Vd, ×scale tuned
  return { transmission: P.transmission, thickness, ior: P.ior, roughness: P.roughness,
    attenuationColor: attColor, attenuationDistance, predictedT, dispersionDelta,
    clearcoat: P.clearcoat, clearcoatRoughness: P.clearcoatRoughness,
    iridescence: P.iridescence, iridescenceIOR: P.iridescenceIOR,
    iridescenceThicknessRange: P.iridescenceThicknessRange,
    specularIntensity: P.specularIntensity, envMapIntensity: P.envMapIntensity,
    nested, f0: Math.pow((P.ior - 1) / (P.ior + 1), 2) };
}
// 嵌套 alpha 预算(spec 嵌套 alpha 预算): 有效层数 -> 单层中心 alpha
export const alphaBudget = (nEff, aTotal = 0.85) =>
  nEff <= 1 ? aTotal : 1 - Math.pow(1 - aTotal, 1 / nEff);

// ---- THREE makers(THREE 注入) ----
function dataTex(THREE, buf, size, srgb) {
  const t = new THREE.DataTexture(buf, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true; return t;
}
const _pxCache = new Map();
const cachedPx = (key, gen) => { if (!_pxCache.has(key)) _pxCache.set(key, gen()); return _pxCache.get(key); };
export function makeIceWallMaterial(THREE, { w = 9.6, h = 9.6, seed = 7, size = 512 } = {}) {
  const P = IDENTITY_PRESETS.iceWall, px = cachedPx(`ice${seed}/${size}`, () => iceWallPixels({ size, seed }));
  const rep = [Math.max(0.5, w / P.tileMeters), Math.max(0.5, h / P.tileMeters)];
  const mk = (buf, srgb) => { const t = dataTex(THREE, buf, size, srgb); t.repeat.set(...rep); return t; };
  const map = mk(px.map, true);
  return new THREE.MeshPhysicalMaterial({ map, bumpMap: map, bumpScale: 0.35,
    roughnessMap: mk(px.roughness, false), roughness: 1.0, metalness: 0,
    emissiveMap: mk(px.emissive, true), emissive: 0xffffff, emissiveIntensity: P.emissiveIntensity,
    clearcoat: P.clearcoat, clearcoatRoughness: P.clearcoatRoughness,
    sheen: P.sheen, sheenColor: P.sheenColor, iridescence: P.iridescence, iridescenceIOR: 1.3,
    specularIntensity: 1.0, envMapIntensity: P.envMapIntensity });
}
export function makeSnowMaterial(THREE, { repeat = [10, 3], seed = 8, size = 256 } = {}) {
  const P = IDENTITY_PRESETS.snow, px = cachedPx(`snow${seed}/${size}`, () => snowPixels({ size, seed }));
  const mk = (buf, srgb) => { const t = dataTex(THREE, buf, size, srgb); t.repeat.set(...repeat); return t; };
  return new THREE.MeshPhysicalMaterial({ map: mk(px.map, true),
    roughnessMap: mk(px.roughness, false), roughness: 1.0, metalness: 0,
    emissiveMap: mk(px.emissive, true), emissive: 0xffffff, emissiveIntensity: P.emissiveIntensity,
    sheen: P.sheen, sheenColor: P.sheenColor,
    clearcoat: P.clearcoat, clearcoatRoughness: P.clearcoatRoughness,
    envMapIntensity: P.envMapIntensity });
}
export function makeMoonMaterial(THREE, { seed = 11, phase = 0.72, size = 512 } = {}) {
  const px = moonPixels({ size, seed, phase });
  return new THREE.MeshStandardMaterial({ map: dataTex(THREE, px.map, size, true),
    bumpMap: dataTex(THREE, px.bump, size, false), bumpScale: 0.6,
    roughness: IDENTITY_PRESETS.moon.roughness, metalness: 0 });
}
// hero 冰件身份叠加(保留调用方 map/vertexColors, 只补身份参数)
export function applyIceIdentity(mat, { emissive = 0x0e3d63, emissiveIntensity = 0.35 } = {}) {
  mat.clearcoat = 0.75; mat.clearcoatRoughness = 0.25;
  mat.sheen = 0.5; if (mat.sheenColor) mat.sheenColor.set(0x9fd4ff);
  mat.iridescence = 0.2; mat.iridescenceIOR = 1.31;
  if (mat.emissive) { mat.emissive.set(emissive); mat.emissiveIntensity = emissiveIntensity; }
  mat.envMapIntensity = 1.15; mat.needsUpdate = true; return mat;
}
// 玻璃真透射材质: transmission/厚度/体积吸收/色散三通道采样。
// 禁 opacity 冒充: transparent=false, 形体靠 Fresnel 边缘+条光环境读。
export function makeGlassTransmissionMaterial(THREE, { tint = [1, 1, 1], radius = 1, nested = 1 } = {}) {
  const p = glassBowlParams({ tint, radius, nested });
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0, roughness: p.roughness,
    transmission: p.transmission, thickness: p.thickness, ior: p.ior,
    attenuationColor: new THREE.Color(...p.attenuationColor),
    attenuationDistance: p.attenuationDistance,
    clearcoat: p.clearcoat, clearcoatRoughness: p.clearcoatRoughness,
    iridescence: p.iridescence, iridescenceIOR: p.iridescenceIOR,
    iridescenceThicknessRange: p.iridescenceThicknessRange,
    specularIntensity: p.specularIntensity, envMapIntensity: p.envMapIntensity,
    // 嵌套真透射(spec 8): 透射 RT 不含其他透射件, depthWrite=true 时
    // 前碗实心遮后碗读作粉彩盘(dose1 实证); nested>1 改 transparent
    // 混合(alpha=透射率导出, 非 opacity 冒充)+关深度写+FrontSide,
    // 后碗经前碗透射面叠读, rim/hub 不透明件锚定嵌套
    side: nested > 1 ? THREE.FrontSide : THREE.DoubleSide,
    transparent: nested > 1, depthWrite: nested <= 1 });
  if ('dispersion' in mat) mat.dispersion = p.dispersionDelta * 30; // r167+ 口径(≈5 起始档)
  // r160 色散注入: 透射采样拆 RGB, 沿折射位移方向偏移(蓝远红近)
  mat.userData.dispersionDelta = p.dispersionDelta;
  mat.userData.predictedT = p.predictedT;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDispersionDelta = { value: p.dispersionDelta };
    shader.fragmentShader = ('uniform float uDispersionDelta;\n' + shader.fragmentShader)
      .replace('vec4 transmittedLight = getTransmissionSample( refractionCoords, roughness, ior );',
        `vec2 straightCoord = gl_FragCoord.xy / transmissionSamplerSize;
         vec2 dispDir = refractionCoords - straightCoord;
         vec4 transmittedLight = vec4(
           getTransmissionSample( straightCoord + dispDir * (1.0 - uDispersionDelta), roughness, ior ).r,
           getTransmissionSample( refractionCoords, roughness, ior ).g,
           getTransmissionSample( straightCoord + dispDir * (1.0 + uDispersionDelta), roughness, ior ).b,
           1.0 );`);
    mat.userData.dispersionPatched =
      shader.fragmentShader.includes('uDispersionDelta') &&
      shader.fragmentShader.includes('dispDir');
  };
  mat.customProgramCacheKey = () => 'material-identity-glass-dispersion';
  // 演奏辉光: emissive 通道(非 opacity), setGlow(0..1)
  const glowColor = new THREE.Color(...tint.map(ch => lerp(ch, 1, 0.25)));
  mat.emissive = glowColor; mat.emissiveIntensity = 0.0;
  mat.userData.setGlow = (v) => { mat.emissiveIntensity = v * 0.85; };
  return mat;
}
