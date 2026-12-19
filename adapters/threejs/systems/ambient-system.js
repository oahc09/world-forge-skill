// ambient-system.js @approx — 环境光系统层: 半球梯度 + IBL 逐材质标定 + 遮蔽烘焙
// 病灶: 全场统一 envMapIntensity=1 + HemisphereLight 再叠一份 = 双份环境光,
//   粗糙漫反射面(草地/墙面)被洗成荧光平色, 阴影侧与受光侧同亮, 形体发飘。
//   post-system 的接触 AO 只压物件自身 bbox 底部, 地面/邻近遮蔽(屋下/栅栏边/树下)全无。
// 本资产三件 + 预算纪律:
//   1) 半球光多段梯度: 天顶/上空/地平/地面反弹/深地五段色+强度曲线,
//      可生成 equirect 数据纹理 PMREM 成 IBL(无 cubemap 场景的环境光来源),
//      也可降级为 HemisphereLight 参数(两色是梯度的加权采样, 不是另编一组色)。
//   2) IBL 强度逐材质标定: 按 roughness/metalness/类型给 envMapIntensity,
//      粗糙漫反射压低(治洗白), 金属/玻璃/水保留(环境是其主光源)。
//   3) 环境遮蔽烘焙生成器: 顶点 AO = 高度带 × 法线天空可见度 × 邻近 bbox 遮蔽
//      (立体角代理 + 地面接触带 + 檐下带), 烘进 vertexColors; 地面可作接收面
//      (userData.ambientAO='receive'), 实例化物件按实例原点乘 instanceColor。
// 预算纪律: 环境光总量先定预算再分给 IBL/半球光(splitAmbientBudget),
//   两者各按"够亮"填满必然洗白; ambientWashCheck 给环境/主光比审计数。
// 诚实边界: 顶点色 AO 乘的是全部光照(含直射), 不是只乘间接光的真 AO,
//   强度须克制; bbox 遮蔽是立体角近似, 非射线烘焙, 凹凸细节靠 pbr-texture aoMap;
//   标定表是 @approx 经验带(单场景验证), 不是物理测量值。
// 纯函数核可 node 单测(ambient-system.test.mjs), THREE 由调用方注入。

const clamp01 = v => Math.max(0, Math.min(1, v));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep01 = t => { const s = clamp01(t); return s * s * (3 - 2 * s); };

// ---- 颜色: sRGB hex <-> 线性 RGB(纯函数, 梯度在线性空间插值防中间发灰) ----
export function hexToLinear(hex) {
  const c = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map(v => v / 255);
  return c.map(v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
}
export function linearToHex(rgb) {
  const enc = v => {
    const s = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(Math.max(0, v), 1 / 2.4) - 0.055;
    return clamp(Math.round(s * 255), 0, 255);
  };
  return (enc(rgb[0]) << 16) | (enc(rgb[1]) << 8) | enc(rgb[2]);
}

// ---- 1) 半球多段梯度 ----
// stops: t = 法线/方向 y(-1 正下 .. 1 天顶); color sRGB hex; intensity 该段辐射强度
// (相对单位, 与 key 3.4-3.6 同口径: 昼景天顶 ~0.55, 地平带最亮, 地面反弹带地面色)。
// 强度曲线要点: 地平段强度峰(大气散射)但色去饱和; 地面段带场景主地面色
// (草地场景地面反弹应偏绿, 不是中性灰——阴影侧因此带环境色而非死灰)。
export const HEMI_PRESETS = {
  day: { stops: [
    { t: 1.00, color: 0x2f6fd6, intensity: 0.62 },   // 天顶深蓝
    { t: 0.45, color: 0x6fa8e8, intensity: 0.72 },   // 上空
    { t: 0.08, color: 0xcfe2f2, intensity: 0.85 },   // 地平亮带(峰)
    { t: -0.18, color: 0x9db38a, intensity: 0.42 },  // 地面反弹(草绿灰)
    { t: -1.00, color: 0x4c5a3c, intensity: 0.20 },  // 深地
  ] },
  overcast: { stops: [
    { t: 1.00, color: 0x9fb4c4, intensity: 0.95 },
    { t: 0.40, color: 0xbccbd6, intensity: 0.92 },
    { t: 0.05, color: 0xd6dde2, intensity: 0.88 },
    { t: -0.20, color: 0x8a8d84, intensity: 0.45 },
    { t: -1.00, color: 0x55584f, intensity: 0.22 },
  ] },
  dusk: { stops: [
    { t: 1.00, color: 0x2c3a6e, intensity: 0.30 },
    { t: 0.42, color: 0x6a5a8e, intensity: 0.38 },
    { t: 0.06, color: 0xe89058, intensity: 0.72 },   // 地平余晖峰
    { t: -0.18, color: 0x5e4a42, intensity: 0.26 },
    { t: -1.00, color: 0x2e2622, intensity: 0.12 },
  ] },
  night: { stops: [
    { t: 1.00, color: 0x101c3e, intensity: 0.16 },
    { t: 0.42, color: 0x1d2c52, intensity: 0.18 },
    { t: 0.06, color: 0x33436a, intensity: 0.24 },
    { t: -0.18, color: 0x232830, intensity: 0.10 },
    { t: -1.00, color: 0x101216, intensity: 0.05 },
  ] },
  snow: { stops: [
    { t: 1.00, color: 0x4a7ec2, intensity: 0.60 },
    { t: 0.45, color: 0x8fb4de, intensity: 0.72 },
    { t: 0.08, color: 0xe2ecf6, intensity: 0.88 },
    { t: -0.18, color: 0xe8eef4, intensity: 0.75 },  // 雪面反弹强(近地平亮度)
    { t: -1.00, color: 0xb9c6d4, intensity: 0.42 },
  ] },
};
export function hemiStops(preset) {
  if (Array.isArray(preset)) return preset;
  const p = HEMI_PRESETS[preset];
  if (!p) throw new Error('unknown hemi preset: ' + preset);
  return p.stops;
}
// 梯度采样: ny in [-1,1] -> {rgb 线性(未乘强度), intensity, radiance=rgb*intensity}
// 段间 smoothstep 过渡(强度曲线 C1 连续, 无硬带); 端点外钳制。
export function hemiGradientAt(preset, ny) {
  const stops = hemiStops(preset);
  const y = clamp(ny, -1, 1);
  let a = stops[stops.length - 1], b = stops[0];
  for (let i = 0; i < stops.length - 1; i++) {
    if (y <= stops[i].t && y >= stops[i + 1].t) { a = stops[i + 1]; b = stops[i]; break; }
  }
  const span = b.t - a.t;
  const s = span > 1e-6 ? smoothstep01((y - a.t) / span) : 0;
  const ca = hexToLinear(a.color), cb = hexToLinear(b.color);
  const rgb = [0, 1, 2].map(i => lerp(ca[i], cb[i], s));
  const intensity = lerp(a.intensity, b.intensity, s);
  return { rgb, intensity, radiance: rgb.map(v => v * intensity) };
}
// equirect 数据(纯函数): Float32 RGBA 线性 HDR, 行 0 = v0 = 正下(DataTexture 约定)。
// 横向恒定(半球梯度无方位变化; 要方位内容用 post-system cubemap)。
export function hemiEquirectData(preset, { width = 64, height = 32, scale = 1 } = {}) {
  const data = new Float32Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    const v = (row + 0.5) / height;
    const ny = Math.cos((1 - v) * Math.PI);
    const { radiance } = hemiGradientAt(preset, ny);
    for (let x = 0; x < width; x++) {
      const i = (row * width + x) * 4;
      data[i] = radiance[0] * scale; data[i + 1] = radiance[1] * scale;
      data[i + 2] = radiance[2] * scale; data[i + 3] = 1;
    }
  }
  return { data, width, height };
}
// 梯度 -> IBL: DataTexture(float 线性) PMREM 预过滤设为 scene.environment。
// 与 sceneCubemapIBL 二选一为主环境; 本件无场景内容(反射只有梯度), 适合
// 空场/远景/捕获污染大的场景, 或作 cubemap 之前的占位。
export function makeHemiEnv(THREE, renderer, preset, { scale = 1, width = 64, height = 32 } = {}) {
  const { data } = hemiEquirectData(preset, { width, height, scale });
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.needsUpdate = true;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(tex).texture;
  pmrem.dispose(); tex.dispose();
  return env;
}
// 梯度 -> HemisphereLight 参数(降级路径): sky 取上空加权采样, ground 取反弹段,
// intensity 取上半球强度均值近似。给了 IBL 就不要再全量加半球光(见预算)。
export function hemiLightParams(preset) {
  const sky = hemiGradientAt(preset, 0.55), ground = hemiGradientAt(preset, -0.35);
  const mean = [0.15, 0.45, 0.8].reduce((s, ny) => s + hemiGradientAt(preset, ny).intensity, 0) / 3;
  return { sky: linearToHex(sky.rgb), ground: linearToHex(ground.rgb), intensity: mean };
}
export function makeHemiLight(THREE, preset, { intensity = null } = {}) {
  const p = hemiLightParams(preset);
  return new THREE.HemisphereLight(p.sky, p.ground, intensity ?? p.intensity);
}

// ---- 环境光预算: 总量先行, IBL 与半球光分账 ----
// total: 环境光总强度(相对 key 3.4-3.6, 昼景建议 0.35-0.55, 阴天可到 0.9,
// 夜景 0.12-0.25); iblShare: 给 IBL 的份额(有 cubemap/梯度 env 时 0.7-0.85,
// 半球光只补地面反弹色; 无 env 时 0, 全给半球光)。
export function splitAmbientBudget(total, iblShare = 0.78) {
  const s = clamp01(iblShare);
  return { total, ibl: total * s, hemi: total * (1 - s) };
}
// 洗白审计: 环境/主光比。昼景 >0.30 警告(阴影侧与受光侧同亮=平),
// 阴天/夜景主光弱, 阈值放宽由调用方给 maxRatio。
export function ambientWashCheck({ key = 3.5, hemi = 0, envMean = 0, maxRatio = 0.30 } = {}) {
  const ambient = hemi + envMean;
  const ratio = key > 0 ? ambient / key : Infinity;
  return { ambient, ratio, wash: ratio > maxRatio, maxRatio };
}

// ---- 2) IBL 强度逐材质标定 ----
// 标定表(roughness 典型带 -> envMapIntensity, base=1 即 scene.environmentIntensity=1
// 且 env 辐射为昼景量级时)。原则: 环境光对粗糙漫反射只是"阴影侧填充", 给多了
// 洗饱和; 对金属/玻璃/水是主光源, 给少了发死黑。emissive 面几乎不吃环境。
export const ENV_INTENSITY_TABLE = [
  { type: 'terrain',    rough: [0.9, 1.0],  metalness: 0, intensity: 0.22, note: '地面/草地大面, 洗白重灾区' },
  { type: 'vegetation', rough: [0.85, 1.0], metalness: 0, intensity: 0.24, note: '叶簇/草簇, 保饱和' },
  { type: 'fabric',     rough: [0.85, 1.0], metalness: 0, intensity: 0.26, note: '布/帘/帆' },
  { type: 'plaster',    rough: [0.7, 0.95], metalness: 0, intensity: 0.36, note: '灰泥/挂板墙' },
  { type: 'wood',       rough: [0.6, 0.9],  metalness: 0, intensity: 0.38, note: '木构/家具' },
  { type: 'stone',      rough: [0.55, 0.95], metalness: 0, intensity: 0.42, note: '石/混凝土/瓦' },
  { type: 'plastic',    rough: [0.25, 0.6], metalness: 0, intensity: 0.48, note: '塑料/漆面/饰条' },
  { type: 'skin',       rough: [0.4, 0.7],  metalness: 0, intensity: 0.42, note: '皮肤(次表面近似缺席, 环境略抬)' },
  { type: 'water',      rough: [0.02, 0.25], metalness: 0, intensity: 1.05, note: '水面反射靠环境' },
  { type: 'glass',      rough: [0.02, 0.3], metalness: 0, intensity: 1.25, note: '玻璃/窗, 反射内容靠环境' },
  { type: 'metalRough', rough: [0.45, 0.9], metalness: 1, intensity: 0.82, note: '粗糙金属/锈面' },
  { type: 'metal',      rough: [0.05, 0.45], metalness: 1, intensity: 1.12, note: '抛光金属, 环境即主光' },
  { type: 'mirror',     rough: [0.0, 0.08], metalness: 1, intensity: 1.30, note: '镜面/镀铬' },
  { type: 'emissive',   rough: [0.3, 1.0],  metalness: 0, intensity: 0.12, note: '自发光面不吃环境' },
];
const TYPE_ROW = Object.fromEntries(ENV_INTENSITY_TABLE.map(r => [r.type, r]));
// 连续标定: 无类型时按 roughness/metalness 公式; 有类型时以表值为锚,
// roughness 偏离表带中心时小幅修正(越粗越压漫反射, 金属越粗略降)。
export function envIntensityFor({ roughness = 0.8, metalness = 0, type = null } = {}) {
  const r = clamp01(roughness), m = clamp01(metalness);
  let v;
  const row = type ? TYPE_ROW[type] : null;
  if (row) {
    const centre = (row.rough[0] + row.rough[1]) / 2;
    const slope = row.metalness > 0.5 || row.type === 'glass' || row.type === 'water' ? -0.35 : -0.22;
    v = row.intensity + slope * (r - centre);
    if (m > 0.5 && row.metalness === 0 && row.type !== 'glass') v = lerp(v, 1.18 - 0.38 * r, m);
  } else {
    const dielectric = 0.62 - 0.34 * r;   // r=1 -> 0.28 粗糙漫反射
    const metal = 1.18 - 0.38 * r;        // r=0 -> 1.18, r=1 -> 0.80
    v = lerp(dielectric, metal, m);
  }
  return clamp(v, 0.08, 1.6);
}
// 类型推断: userData.ambientType 优先; 其次透明->glass, 强 emissive->emissive,
// 金属度->metal/metalRough, 名字关键词; 推不出返回 null 走公式。
const NAME_HINTS = [
  [/grass|terrain|ground|lawn|soil|earth/i, 'terrain'],
  [/leaf|foliage|canopy|vegetation|tree|bush/i, 'vegetation'],
  [/glass|window|pane/i, 'glass'],
  [/water|pool|lake|river/i, 'water'],
  [/wood|timber|plank|bark/i, 'wood'],
  [/stone|concrete|rock|brick|tile|shingle|roof/i, 'stone'],
  [/wall|plaster|siding|stucco/i, 'plaster'],
  [/cloth|fabric|curtain|canvas/i, 'fabric'],
];
export function classifyAmbientType(material) {
  if (!material) return null;
  if (material.userData?.ambientType) return material.userData.ambientType;
  if (material.transparent && (material.opacity ?? 1) < 0.9) return 'glass';
  const e = material.emissive, ei = material.emissiveIntensity ?? 1;
  if (e && ei > 0.6 && (e.r + e.g + e.b) > 0.25) return 'emissive';
  if ((material.metalness ?? 0) > 0.5) return (material.roughness ?? 0.5) > 0.45 ? 'metalRough' : 'metal';
  const name = material.name || '';
  for (const [re, type] of NAME_HINTS) if (re.test(name)) return type;
  return null;
}
// 全场景逐材质标定。base: 全局乘子(= 预算 ibl 份额的归一, 通常 1);
// userData.envIntensityLock=true 的材质不动(手工标定优先)。返回审计报告。
export function calibrateEnvIntensity(scene, { base = 1 } = {}) {
  const seen = new Set(); const rows = [];
  scene.traverse(o => {
    const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    for (const m of mats) {
      if (seen.has(m) || !(m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) continue;
      seen.add(m);
      if (m.userData?.envIntensityLock) { rows.push({ type: 'locked', value: m.envMapIntensity }); continue; }
      const type = classifyAmbientType(m);
      const value = base * envIntensityFor({ roughness: m.roughness ?? 0.8, metalness: m.metalness ?? 0, type });
      m.envMapIntensity = value;
      rows.push({ type: type || 'formula', value });
    }
  });
  const vals = rows.map(r => r.value);
  const byType = {};
  for (const r of rows) byType[r.type] = (byType[r.type] || 0) + 1;
  return {
    materials: rows.length, byType,
    min: vals.length ? Math.min(...vals) : 0,
    max: vals.length ? Math.max(...vals) : 0,
    mean: vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : 0,
  };
}

// ---- 3) 环境遮蔽烘焙 ----
// 高度带: 物件自身 bbox 归一高度 t, 底部 band 内压暗(post-system contactAOFactor 同式)。
export const heightAOFactor = (t, strength = 0.28, band = 0.28) =>
  1 - strength * (1 - smoothstep01(t / band));
// 法线天空可见度: 朝上全亮, 侧面半遮, 朝下最暗。strength 克制(乘全部光照)。
export const normalSkyFactor = (ny, strength = 0.20) =>
  1 - strength * (1 - (0.5 + 0.5 * clamp(ny, -1, 1)));
// 单个邻近 bbox 对顶点遮蔽(纯函数, boxes 为 {min:[x,y,z], max:[x,y,z]})。
// 三通道概率并集: 立体角代理(朝向遮蔽物的大面) + 地面接触带(立在地面上的
// 物件脚边压暗, 朝上接收面) + 檐下带(在遮蔽物 footprint 正下方)。
export function boxOcclusionAt(point, normal, box, { radius = 6, strength = 0.45 } = {}) {
  const [px, py, pz] = point, [nx, ny, nz] = normal;
  const cx = (box.min[0] + box.max[0]) / 2, cy = (box.min[1] + box.max[1]) / 2, cz = (box.min[2] + box.max[2]) / 2;
  const dx = cx - px, dy = cy - py, dz = cz - pz;
  const d = Math.hypot(dx, dy, dz);
  const R = 0.5 * Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]);
  if (d > radius + R) return 0;
  let occ = 0;
  // 立体角代理: 角半径大 + 法线朝向遮蔽物 => 天空被挡
  if (d > 1e-4) {
    const facing = clamp01((nx * dx + ny * dy + nz * dz) / d);
    const angular = (R * R) / (R * R + d * d);
    const falloff = Math.pow(clamp01(1 - Math.max(0, d - R) / radius), 1.5);
    occ = 1 - (1 - occ) * (1 - strength * angular * Math.pow(facing, 0.65) * falloff);
  }
  // 地面接触带: 接收面朝上且与物件脚同高, 水平距离越近越暗(屋墙根/栅栏脚/树干基)
  const dhx = Math.max(box.min[0] - px, 0, px - box.max[0]);
  const dhz = Math.max(box.min[2] - pz, 0, pz - box.max[2]);
  const dh = Math.hypot(dhx, dhz);
  const boxH = box.max[1] - box.min[1];
  if (ny > 0.5 && boxH > 0.4 && py <= box.min[1] + 0.6 && py >= box.min[1] - 1.2) {
    const tall = clamp01((box.max[1] - py) / 2.2);
    const contact = strength * 0.72 * Math.exp(-dh / 1.15) * tall * clamp01(ny);
    occ = 1 - (1 - occ) * (1 - contact);
  }
  // 檐下带: 顶点在 footprint 内(外扩 0.35)且低于底面, 越贴底越暗(屋檐/门廊顶下墙面)
  if (dh < 0.35 && py < box.min[1]) {
    const under = strength * 0.6 * Math.exp(-(box.min[1] - py) / 1.0) * (1 - dh / 0.35);
    occ = 1 - (1 - occ) * (1 - under);
  }
  return clamp01(occ);
}
// 多盒合并: 概率并集 1-prod(1-ci), 有界不爆黑。
export function neighborOcclusionAt(point, normal, boxes, opts = {}) {
  let keep = 1;
  for (const b of boxes) keep *= 1 - boxOcclusionAt(point, normal, b, opts);
  return clamp01(1 - keep);
}
// 顶点 AO 总因子: 三项相乘, 下限 minFactor 防死黑; 邻近遮蔽封顶 maxOcclusion
// (多部件场景小件并集会累积过头, 低模盒子只有角点采样, 封顶防整面压黑)。
export function vertexAOFactor({ heightT = 1, normalY = 1, occlusion = 0 } = {},
  { heightStrength = 0.28, band = 0.28, normalStrength = 0.20, minFactor = 0.42, maxOcclusion = 0.45 } = {}) {
  const f = heightAOFactor(heightT, heightStrength, band)
    * normalSkyFactor(normalY, normalStrength)
    * (1 - Math.min(clamp01(occlusion), maxOcclusion));
  return clamp(f, minFactor, 1);
}
// 顶点色乘的是全部光照(含直射), 真 AO 只乘间接光: 烘焙时按 applyScale 打折,
// 否则受光面被误压。0.7 为单场景标定值(@approx)。
export const applyAOScale = (factor, scale = 0.7) => 1 - (1 - clamp01(factor)) * clamp01(scale);

// 收集遮蔽盒(世界 AABB): 跳过透明/天空大盒/地面大面/接触影贴片;
// userData.aoOccluder=false 显式排除, =true 强制纳入。
function collectOccluders(THREE, scene, { maxOccluderDiag = 70 } = {}) {
  const boxes = [];
  scene.updateMatrixWorld(true);
  scene.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || !o.geometry?.attributes?.position) return;
    if (o.name === 'contact-shadow' || o.userData?.aoOccluder === false) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (o.userData?.aoOccluder !== true
      && !mats.every(m => m && (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) && !m.transparent)) return;
    const bb = new THREE.Box3().setFromObject(o);
    if (bb.isEmpty()) return;
    const size = bb.getSize(new THREE.Vector3());
    if (size.length() > maxOccluderDiag && o.userData?.aoOccluder !== true) return;
    if (size.y < 0.04) return; // 扁平贴片不遮蔽
    if (size.length() < 0.45 && o.userData?.aoOccluder !== true) return; // 小件(板条/把手)不遮蔽, 防并集累积
    boxes.push({ mesh: o, min: [bb.min.x, bb.min.y, bb.min.z], max: [bb.max.x, bb.max.y, bb.max.z] });
  });
  return boxes;
}
// 2D 空间网格: 盒按外扩 radius 的 footprint 入格, 顶点只查邻格(大地面 2 万顶点可跑)。
function buildGrid(boxes, radius) {
  const cell = Math.max(2, radius);
  const grid = new Map();
  boxes.forEach((b, i) => {
    const x0 = Math.floor((b.min[0] - radius) / cell), x1 = Math.floor((b.max[0] + radius) / cell);
    const z0 = Math.floor((b.min[2] - radius) / cell), z1 = Math.floor((b.max[2] + radius) / cell);
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      const k = ix + ',' + iz;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(i);
    }
  });
  return { grid, cell };
}

// 烘焙入口: 逐接收网格顶点算因子乘入 color 属性(已有 vertexColors 乘入不覆盖)。
// 跳过: 透明/非 standard/天空大盒(diag>maxDiag 且未标 receive)/已烘几何(防重复乘)。
// 大地面: mesh.userData.ambientAO='receive' 纳入, 其自身高度带自动关闭(只吃邻近+法线)。
// 实例化: 按实例原点(法线朝上)算遮蔽乘 instanceColor。
export function bakeAmbientAO(THREE, scene, {
  strength = 0.45, radius = 6, heightStrength = 0.28, band = 0.28,
  normalStrength = 0.20, minFactor = 0.42, maxOcclusion = 0.45,
  applyScale = 0.7, maxDiag = 120, instances = true,
} = {}) {
  const occluders = collectOccluders(THREE, scene);
  const { grid, cell } = buildGrid(occluders, radius);
  const candidates = (x, z, self) => {
    const idx = grid.get(Math.floor(x / cell) + ',' + Math.floor(z / cell)) || [];
    const out = [];
    for (const i of idx) if (occluders[i].mesh !== self) out.push(occluders[i]);
    return out;
  };
  const done = new Set();
  let baked = 0, skipped = 0, vertices = 0, factorSum = 0, factorMin = 1, instanced = 0;
  const v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  scene.traverse(o => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (!mats.every(m => m && (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) && !m.transparent)) { skipped++; return; }
    if (o.isInstancedMesh) {
      if (!instances || o.userData?.ambientAOBaked) { skipped++; return; }
      o.userData.ambientAOBaked = true;
      const m4 = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      const col = new THREE.Color();
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); m4.decompose(p, q, s);
        p.applyMatrix4(o.matrixWorld);
        const occ = neighborOcclusionAt([p.x, p.y, p.z], [0, 1, 0],
          candidates(p.x, p.z, o), { radius, strength });
        const f = applyAOScale(clamp(1 - Math.min(occ, maxOcclusion), minFactor, 1), applyScale);
        if (o.instanceColor) o.getColorAt(i, col); else col.setRGB(1, 1, 1);
        o.setColorAt(i, col.multiplyScalar(f));
        vertices++; factorSum += f; factorMin = Math.min(factorMin, f);
      }
      if (o.instanceColor) o.instanceColor.needsUpdate = true;
      instanced++; baked++;
      return;
    }
    const geo = o.geometry;
    if (done.has(geo) || geo.userData?.ambientAOBaked) { skipped++; return; }
    geo.computeBoundingBox();
    const bb = geo.boundingBox, size = bb.getSize(new THREE.Vector3());
    const receive = o.userData?.ambientAO === 'receive';
    if ((size.length() > maxDiag && !receive) || (size.y < 0.04 && !receive)) { skipped++; return; }
    done.add(geo); geo.userData.ambientAOBaked = true;
    const pos = geo.attributes.position, nor = geo.attributes.normal;
    let col = geo.attributes.color;
    if (!col) {
      col = new THREE.BufferAttribute(new Float32Array(pos.count * 3).fill(1), 3);
      geo.setAttribute('color', col);
    }
    // 大面/扁平面关闭自身高度带(地面高度是地形起伏, 不是物件底部)
    const hStrength = (receive || size.y < 0.3 || size.length() > 60) ? 0 : heightStrength;
    nm.getNormalMatrix(o.matrixWorld);
    // 世界 bbox 高度归一(旋转物件用世界高度, 与 post-system 本地 bbox 的升级点)
    const wbb = new THREE.Box3().setFromObject(o);
    const wH = Math.max(1e-4, wbb.max.y - wbb.min.y);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      if (nor) n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); else n.set(0, 1, 0);
      const occ = neighborOcclusionAt([v.x, v.y, v.z], [n.x, n.y, n.z],
        candidates(v.x, v.z, o), { radius, strength });
      const f = applyAOScale(vertexAOFactor(
        { heightT: (v.y - wbb.min.y) / wH, normalY: n.y, occlusion: occ },
        { heightStrength: hStrength, band, normalStrength, minFactor, maxOcclusion }), applyScale);
      col.setXYZ(i, col.getX(i) * f, col.getY(i) * f, col.getZ(i) * f);
      vertices++; factorSum += f; factorMin = Math.min(factorMin, f);
    }
    col.needsUpdate = true;
    for (const m of mats) { m.vertexColors = true; m.needsUpdate = true; }
    baked++;
  });
  return {
    baked, skipped, instanced, occluders: occluders.length, vertices,
    meanFactor: vertices ? factorSum / vertices : 1, minFactor: factorMin,
  };
}

// 一键系统层: 标定 + 烘焙(顺序: 先烘焙再 cubemap 捕获更一致, 见 .md;
// 本函数供已接 env 的场景补齐两件)。返回两份审计报告。
export function applyAmbientSystem(THREE, scene, { base = 1, ao = {} } = {}) {
  const aoReport = bakeAmbientAO(THREE, scene, ao);
  const envReport = calibrateEnvIntensity(scene, { base });
  return { aoReport, envReport };
}

// ---- 4) AO 进深衰减 + 室内外过渡 ----
// 病灶(2026-12-16 檐下实测): 探针 GI 给出墙下/上亮度比 1.28 的量化梯度,
//   盲评却读不出进深, 门洞纯黑。原因: GI 是低频反弹染色, 不含天空可见度
//   随进深的衰减; 檐口到后墙、门口到室内深处, 环境光应单调变暗且色温
//   由天空冷蓝漂移到地面/墙面反弹暖色。探针加密补不了(密度 mid 已封顶)。
// 模型: 开口高 H, 进深 d。天空可见度 V(d/H)=floor+(1-floor)/(1+(d/H)^p)
//   ——开口立体角随 d/H 收缩的解析代理: d=0 全开, d=H 约半, d=2H 约三成,
//   深处不归零(floor=反弹光下限, 归零必死黑)。p 起始 1.35 @approx。
// 高度调制: 近天花板天空被檐/顶挡死且无地面反弹补, 遮蔽权重最高;
//   近地面有庭院/地板反弹填充, 权重打折——这正是墙下亮于墙上的来源,
//   进深 AO 必须与之同向, 均匀压暗会把已有梯度压平。
// 直射守卫: 顶点色乘全部光照, 门口阳光斑/檐外受光面被误压即假阴影;
//   directShare(该区直射占比估计 0..1)把有效强度打折, 受光区近乎不动。
// 室内外过渡: 阈值不是阶跃。signedDist s>0 为内, 过渡带宽 transition
//   (起始 0.9m≈门洞进深/檐影半影量级)内 smoothstep 混合; 带太窄读作
//   贴图接缝, 太宽室内外糊成一团。色温漂移与亮度衰减同权重: 深处
//   蓝通道衰减快于红通道(天空分量先死, 暖反弹留存), tint 均值≈1
//   只漂色不额外压暗, 防与 factor 双份计账。
export function depthSkyVisibility(depth, openingHeight, { power = 1.35, floor = 0.10, openingWidth = null, effectiveScale = null } = {}) {
  // 有限宽开口(门洞)按立体角收缩: 有效尺度 sqrt(H*W); 宽开口(檐下)只用 H
  const scale = effectiveScale ?? (openingWidth ? Math.sqrt(Math.max(0.1, openingHeight) * Math.max(0.1, openingWidth))
    : Math.max(0.1, openingHeight));
  const r = Math.max(0, depth) / scale;
  return floor + (1 - floor) / (1 + Math.pow(r, power));
}
export function transitionWeight(signedDist, transition = 0.9) {
  return smoothstep01((signedDist + transition / 2) / Math.max(0.05, transition));
}
// 单点进深 AO: 返回 {visibility, factor, rgb} rgb 为乘入顶点色的三通道
// (factor×tint 漂移)。strength 起始带: 檐下 0.45-0.65 / 室内 0.6-0.85,
// 超过必死黑(与 minFactor 下限同理); patch 只给朝上地面(门口亮斑衰减)。
export function depthAOFactor({ depth = 0, openingHeight = 2.4, heightT = 0.5,
  directShare = 0, normalY = 0, pointHeight = null, ceilingHeight = null } = {},
  { strength = 0.6, power = 1.35, floor = 0.10, minFactor = 0.30, openingWidth = null,
    tintWarm = [1.07, 0.99, 0.87], patchStrength = 0, patchRange = 1.4,
    heightDecay = 0 } = {}) {
  // 檐下连续衰减(2026-12-16 gi-depth 残差): 后墙上 depth 恒定, 旧模型只靠
  // heightWeight 0.62-1.0 给墙面梯度, AO 单独 low/up 仅约 1.08, 盲评读不出。
  // 物理量是檐口仰角: 墙面点越高, 到檐底的净空 gap=ceiling-y 越小, 可见天空
  // 立体角按 depth/gap 收缩。heightDecay 0..1 在旧尺度与仰角尺度间混合,
  // 与 strength 分开标定(strength 管整体压暗, heightDecay 管墙面梯度陡度);
  // 同开时 heightWeight 收窄防双份计账。gap 下限 0.3m 防贴顶奇点。
  const hd = clamp01(heightDecay);
  let effectiveScale = null;
  if (hd > 0) {
    const ceil = ceilingHeight ?? openingHeight;
    const y = pointHeight ?? clamp01(heightT) * ceil;
    const gap = clamp(ceil - y, 0.3, Math.max(0.3, openingHeight));
    const scaleOld = openingWidth ? Math.sqrt(Math.max(0.1, openingHeight) * Math.max(0.1, openingWidth))
      : Math.max(0.1, openingHeight);
    const scaleElev = openingWidth ? Math.sqrt(gap * Math.max(0.1, openingWidth)) : gap;
    effectiveScale = lerp(scaleOld, scaleElev, hd);
  }
  const visibility = depthSkyVisibility(depth, openingHeight, { power, floor, openingWidth, effectiveScale });
  const heightWeight = lerp(0.62 + 0.38 * clamp01(heightT), 0.85 + 0.15 * clamp01(heightT), hd); // 近顶最暗, 近地反弹补
  // 室内有限开口 strength 可 >1: 半球环境全量漏入须压回, minFactor 守底
  const eff = clamp(strength, 0, 1.6) * heightWeight * (1 - 0.75 * clamp01(directShare));
  let factor = clamp(1 - eff * (1 - visibility), minFactor, 1);
  if (patchStrength > 0 && normalY > 0.6) {
    // 门口/檐口地面亮斑: 开口处反弹最强, 向内指数衰减, 上限 1.14 防过曝贴片
    factor = Math.min(1.14, factor + patchStrength * Math.exp(-Math.max(0, depth) / patchRange));
  }
  const drift = 1 - visibility; // 越深漂移越满
  const rgb = tintWarm.map(t => factor * lerp(1, t, drift));
  return { visibility, factor, rgb };
}
// 场景烘焙: zones 声明开口(引擎无关规格的 threejs 落地)。
// zone: {origin:[x,y,z] 阈值面中心(地面), inward:[dx,dz] 向内水平方向,
//   openingHeight, halfWidth 横向半宽, heightRange:[y0,y1],
//   strength/transition/floor/tintWarm/patchStrength/directShare}
// 横向/竖向边缘 feather 平滑收口, 防 AO 区边界读作矩形贴片。
// 顺序: 探针捕获之后、渲染之前(只压接收面, 不污染反弹源捕获);
//   与 bakeAmbientAO 同乘顶点色, 两者强度须分账(邻近遮蔽管接触带,
//   进深管大尺度梯度, 同开时各自降一档)。
// 几何粒度: 接收面边长须 < transition/2 且 < 开口高/3, 否则梯度被
//   顶点插值抹平——审计返回 affected 顶点数与 meanFactor 供核查。
export function applyDepthAO(THREE, scene, zones, { feather = 0.5 } = {}) {
  const done = new Set();
  let baked = 0, affected = 0, vertices = 0, factorSum = 0, factorMin = 1;
  const v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  scene.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || !o.geometry?.attributes?.position) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (!mats.every(m => m && (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) && !m.transparent)) return;
    if (mats.some(m => (m.emissiveIntensity ?? 1) > 0.6 && m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.25)) return;
    const geo = o.geometry;
    if (done.has(geo) || geo.userData?.depthAOBaked) return;
    done.add(geo); geo.userData.depthAOBaked = true;
    const pos = geo.attributes.position, nor = geo.attributes.normal;
    let col = geo.attributes.color;
    if (!col) {
      col = new THREE.BufferAttribute(new Float32Array(pos.count * 3).fill(1), 3);
      geo.setAttribute('color', col);
    }
    nm.getNormalMatrix(o.matrixWorld);
    let touched = false;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      if (nor) n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); else n.set(0, 1, 0);
      let keep = [1, 1, 1];
      for (const z of zones) {
        const inw = z.inward, il = Math.hypot(inw[0], inw[1]) || 1;
        const ix = inw[0] / il, iz = inw[1] / il;
        const rx = v.x - z.origin[0], rz = v.z - z.origin[2];
        const s = rx * ix + rz * iz;                 // signedDist: >0 向内
        const lat = Math.abs(rx * -iz + rz * ix);    // 横向距开口轴
        const [y0, y1] = z.heightRange || [0, z.openingHeight];
        if (s < -(z.transition ?? 0.9) || lat > z.halfWidth + feather || v.y < y0 - feather || v.y > y1 + feather) continue;
        // 区交接: maxDepth 后淡出(檐下区到后墙面交棒室内区, 重叠乘必双份压暗)
        const depthW = z.maxDepth == null ? 1
          : 1 - smoothstep01((s - (z.maxDepth - feather)) / (2 * feather));
        if (depthW <= 0.001) continue;
        const latW = 1 - smoothstep01((lat - (z.halfWidth - feather)) / (2 * feather));
        const yW = smoothstep01((v.y - (y0 - feather)) / (2 * feather))
          * (1 - smoothstep01((v.y - (y1 - feather)) / (2 * feather)));
        const w = transitionWeight(s, z.transition ?? 0.9) * latW * yW * depthW;
        if (w <= 0.001) continue;
        const { rgb } = depthAOFactor(
          { depth: Math.max(0, s), openingHeight: z.openingHeight,
            heightT: clamp01((v.y - y0) / Math.max(0.1, y1 - y0)),
            directShare: z.directShare ?? 0, normalY: n.y,
            pointHeight: v.y, ceilingHeight: z.ceilingHeight ?? null },
          { strength: z.strength ?? 0.6, floor: z.floor ?? 0.10,
            power: z.power ?? 1.35, minFactor: z.minFactor ?? 0.30,
            openingWidth: z.openingWidth ?? null,
            tintWarm: z.tintWarm, patchStrength: z.patchStrength ?? 0,
            patchRange: z.patchRange ?? 1.4,
            heightDecay: z.heightDecay ?? 0 });
        for (let c = 0; c < 3; c++) keep[c] *= lerp(1, rgb[c], w);
      }
      if (keep[0] < 0.999 || keep[1] < 0.999 || keep[2] < 0.999 || keep[0] > 1.001) {
        touched = true; affected++;
        factorSum += (keep[0] + keep[1] + keep[2]) / 3;
        factorMin = Math.min(factorMin, keep[0], keep[1], keep[2]);
      }
      vertices++;
      col.setXYZ(i, col.getX(i) * keep[0], col.getY(i) * keep[1], col.getZ(i) * keep[2]);
    }
    if (touched) {
      col.needsUpdate = true;
      for (const m of mats) { m.vertexColors = true; m.needsUpdate = true; }
      baked++;
    }
  });
  return { baked, affected, vertices,
    meanFactor: affected ? factorSum / affected : 1, minFactor: factorMin, zones: zones.length };
}
