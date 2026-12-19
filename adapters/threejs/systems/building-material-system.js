// building-material-system.js @approx — 建筑材质真换生成件(梦核线 v8)。
// 病灶: 墙/瓦/木/石全是纯色标量材质或一格贴图铺满整墙, 板缝砖缝瓦垄
// 不可辨(v3 教训: 换了看不出来=没换)。本件覆盖全盘建筑材质九类 +
// 窗单元/墙根积尘带/屋脊檐口排水槽构件 + 叶簇颗粒树冠。
// 机制: 每类一个周期场函数 sample(u,v,seed,variant)→{h,mul,mixK,tint,
// rough,alpha}; h 是唯一事实源, baseColor/normal/roughness/AO 同源派生
// (复用 pbr-texture.js 纯函数核 normalRGBA/aoRGBA/roughRGBA/pnoise/fbm)。
// tile 按真实米数标定(tileMeters), tileRepeatFor 按墙面米数算 repeat,
// 禁止一格铺满整墙。缝处高度落差 + baseColor 压暗 ≥25%(肉眼可辨纪律)。
// 约定同 pbr-texture: 场 v=0 为贴图顶(世界顶), v 向下; 周期 1 可平铺
// (woodBeam variant 'end' 端纹除外, 非平铺)。THREE 由调用方注入; 纯函
// 数核(规格表/tileRepeatFor/场采样/gradientAlphaAt)不依赖 DOM, node 可
// 测(tests/(宿主引擎适配测试，未随包)); canvas 只在 make* 里用,
// 无 document 时(node/SSR)退 DataTexture, 同一份 RGBA 仅行序翻转。
// 诚实边界: 程序化贴图非扫描材质, 近景 <2m 露馅; AO 为腔体近似无方向
// 性; 玻璃无真折射/透射场景(opacity+envMap 近似); 真实 GPU 帧时间
// UNVERIFIED(SwiftShader 未验)。来源: versus3 梦核 v8(评审分待主线填)。
import { pnoise, fbm, normalRGBA, aoRGBA, roughRGBA } from './pbr-texture.js';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const lerp = (a, b, t) => a + (b - a) * t;
const fract = x => x - Math.floor(x);
const sstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
// 逐格色差 hash(格坐标已取模 → 周期安全); 与 pbr-texture hash2 同族。
// 哈希纪律:无符号 >>>+Math.imul,有符号 >> 清最高位使输出恒 <0.5
// (过火砖 hash<0.08 实际 16%、siding 错缝 hash>0.5 永假)。
// 2026-12-17 修复后同种子逐格色差/过火砖分布会变,旧截图不可直接对照。
const hashCell = (x, y, s) => {
  let n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)
    + Math.imul(s | 0, 1442695041)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const seededRng = seed => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967295;
  };
};

// ---- 规格表: tileMeters=[宽,高] 一格贴图覆盖的真实米数(真实尺度标定) ----
// roughness 为粗糙度图 base(材质 roughness 置 1, 图已含 base, 同 pbr-texture
// applyPBR 约定); secondary 为 mixK 混向的第二色(砂浆/锈/苔/积尘土)。
export const BUILDING_MATERIALS = {
  // 横向挂板: 一格 2.4×1.6m, 8 行板 → 露面高 0.20m, 板段长 1.2m 错缝对接
  siding:    { tileMeters: [2.4, 1.6], roughness: 0.68, metalness: 0, normalStrength: 3.2, aoStrength: 3.5,
               defaultColor: 0xf3ead8, secondary: 0xd8cdb4, texSize: 512, roughAmp: 0.22, envMapIntensity: 0.5 },
  // 灰泥: 一格 2×2m 麻点凹坑+斑驳+垂流痕
  plaster:   { tileMeters: [2.0, 2.0], roughness: 0.92, metalness: 0, normalStrength: 2.6, aoStrength: 3.0,
               defaultColor: 0xf6efe2, secondary: 0xe2d5bd, texSize: 512, roughAmp: 0.18, envMapIntensity: 0.45 },
  // 砖: 一格 1.2×1.2m, 6 列×16 层 → 砖面 0.20×0.075m(近真实模数), 错缝
  brick:     { tileMeters: [1.2, 1.2], roughness: 0.88, metalness: 0, normalStrength: 3.6, aoStrength: 4.0,
               defaultColor: 0xb45a41, secondary: 0x8c7f6e, texSize: 512, roughAmp: 0.2, envMapIntensity: 0.45 },
  // 屋顶瓦: 一格 1.5×1.5m, 6 列×5 行 → 瓦宽 0.25m 露面长 0.30m, 瓦垄起伏
  roofTile:  { tileMeters: [1.5, 1.5], roughness: 0.82, metalness: 0, normalStrength: 3.8, aoStrength: 4.0,
               defaultColor: 0x9a4f3d, secondary: 0x6d7a52, texSize: 512, roughAmp: 0.22, envMapIntensity: 0.5 },
  // 木构件: 纹理沿 +U 为木纹纵向, 一格 1.8m 长 × 0.3m 面宽; variant 'end'=端纹
  woodBeam:  { tileMeters: [1.8, 0.3], roughness: 0.74, metalness: 0, normalStrength: 2.4, aoStrength: 2.5,
               defaultColor: 0x9a6b44, secondary: 0x7c5330, texSize: 512, roughAmp: 0.2, envMapIntensity: 0.5 },
  // 石基座: 一格 1.8×1.2m, 3×3 石块(0.6×0.4m)错缝砌筑+深缝
  stoneBase: { tileMeters: [1.8, 1.2], roughness: 0.95, metalness: 0, normalStrength: 3.4, aoStrength: 4.0,
               defaultColor: 0x9b968c, secondary: 0x5d564b, texSize: 512, roughAmp: 0.16, envMapIntensity: 0.4 },
  // 玻璃: 低粗糙+高 envMapIntensity+微法线+雨痕粗糙变化; 窗棂靠几何件
  glassWindow: { tileMeters: [1.0, 1.0], roughness: 0.08, metalness: 0, normalStrength: 0.7, aoStrength: 0.6,
               defaultColor: 0xbcd6dd, secondary: 0x9fb8c4, texSize: 256, roughAmp: 0.1, envMapIntensity: 1.6 },
  // 金属件: 高 metalness+拉丝+锈斑(锈处粗糙骤升, rough 通道直写)
  metalTrim: { tileMeters: [0.6, 0.6], roughness: 0.38, metalness: 0.9, normalStrength: 1.6, aoStrength: 2.0,
               defaultColor: 0xb9bec2, secondary: 0x6b3d22, texSize: 256, roughAmp: 0.25, envMapIntensity: 1.2 },
  // 墙根积尘带: 一格 2.4m 宽 × 0.6m 高, 底部渐变压暗+alpha 渐隐(防墙根飘)
  dustBand:  { tileMeters: [2.4, 0.6], roughness: 0.98, metalness: 0, normalStrength: 1.2, aoStrength: 2.0,
               defaultColor: 0x6e5c46, secondary: 0x4e4030, texSize: 256, roughAmp: 0.1, envMapIntensity: 0.3 },
};
export const BUILDING_KINDS = Object.keys(BUILDING_MATERIALS);

// 按墙面真实米数算 repeat: round 到最近整数格(单格尺度偏差 ≤ 半格),
// 下限 1。8m 宽墙: siding→3, brick→7, 绝不一格铺满。纯函数。
export function tileRepeatFor(kind, widthMeters, heightMeters) {
  const spec = BUILDING_MATERIALS[kind];
  if (!spec) throw new Error('building-material-system: unknown kind ' + kind);
  const w = Math.max(0.01, widthMeters || 0), h = Math.max(0.01, heightMeters || 0);
  return [Math.max(1, Math.round(w / spec.tileMeters[0])),
          Math.max(1, Math.round(h / spec.tileMeters[1]))];
}

// 积尘带 alpha 渐变: t=0 墙根底部 → t=1 带顶; 底部最实, 顶部渐隐到 0。
export function gradientAlphaAt(t, maxAlpha = 0.85) {
  return maxAlpha * Math.pow(1 - clamp(t, 0, 1), 1.7);
}

// ---- 场函数: (u,v,seed,variant) → {h,mul,mixK,tint,rough,alpha} ----
// h∈[0,1] 高度(缝低面高); mul baseColor 明暗乘子(缝处 ≤0.75 面处);
// mixK 混向 secondary 比例; tint 逐块色差乘子; rough 非 null 时直写粗糙
// 度图(金属锈/玻璃雨痕/积尘), 否则由腔体派生; alpha 非 null 时写 map A。
const FIELDS = {
  siding(u, v, s) {
    const rows = 8, segs = 2, row = Math.floor(v * rows) % rows, fy = fract(v * rows);
    const off = (row % 2) * 0.5 + (hashCell(row, 3, s) > 0.5 ? 0.25 : 0);
    const fx = fract(u * segs + off), seg = Math.floor(u * segs + off) % segs;
    const grain = fbm(u, v * rows, 6, 3, s);                    // 横向木纹(纵向高频)
    const shadow = sstep(0.14, 0, fy);                          // 板下阴影带(缝)
    const joint = sstep(0.008, 0, Math.min(fx, 1 - fx));        // 板端对接缝
    let h = 0.42 + 0.5 * Math.pow(fy, 1.15) - 0.18 * shadow - 0.3 * joint + (grain - 0.5) * 0.08;
    let mul = (1 - 0.44 * shadow) * (1 - 0.4 * joint) * (0.93 + 0.13 * grain)
      * (1 + 0.05 * sstep(0.9, 1, fy));                         // 板底缘受光
    mul *= 0.96 + 0.08 * fbm(u, v, 4, 3, s + 31);               // 大面斑驳
    return { h, mul, tint: 0.93 + 0.13 * hashCell(seg, row, s + 7) };
  },
  plaster(u, v, s) {
    const blotch = fbm(u, v, 5, 4, s);
    const pit = sstep(0.66, 0.78, fbm(u, v, 28, 2, s + 9));     // 麻点凹坑
    const streak = sstep(0.6, 0.86, fbm(u * 6, v, 4, 3, s + 17)); // 垂流痕
    const h = 0.35 + 0.5 * blotch - 0.45 * pit + 0.12 * (fbm(u, v, 64, 2, s + 3) - 0.5);
    const mul = (0.9 + 0.16 * blotch) * (1 - 0.32 * pit) * (1 - 0.12 * streak);
    return { h, mul, mixK: blotch * 0.3 + streak * 0.25 };
  },
  brick(u, v, s) {
    const cols = 6, rows = 16, row = Math.floor(v * rows) % rows, fy = fract(v * rows);
    const off = (row % 2) * 0.5, fx = fract(u * cols + off);
    const col = Math.floor(u * cols + off) % cols;
    const mx = sstep(0.05, 0.026, Math.min(fx, 1 - fx));        // 竖缝(砂浆下沉)
    const my = sstep(0.1, 0.055, Math.min(fy, 1 - fy));         // 横缝
    const mortar = Math.max(mx, my);
    const faceNoise = fbm(u, v, 40, 3, s + 5);
    const h = lerp(0.8 + 0.16 * faceNoise, 0.28 + 0.12 * fbm(u, v, 64, 2, s + 4), mortar);
    const burnt = hashCell(col, row, s + 23) < 0.08 ? 0.6 : 1;  // 偶发过火砖
    const tint = (0.88 + 0.24 * hashCell(col, row, s + 11)) * burnt;
    // 砂浆色偏灰褐且 mul 0.7: 缝线明暗差可辨, 不靠纯黑描边
    const mul = lerp(0.92 + 0.15 * faceNoise, 0.7, mortar);
    return { h, mul, mixK: mortar, tint };
  },
  roofTile(u, v, s, variant) {
    const cols = 6, rows = 5, row = Math.floor(v * rows) % rows, fy = fract(v * rows);
    const off = (row % 2) * 0.5, fx = fract(u * cols + off);
    const col = Math.floor(u * cols + off) % cols;
    const barrel = Math.pow(Math.sin(Math.PI * fx), 0.8);       // 瓦垄起伏
    const shadow = sstep(0.16, 0, fy);                          // 瓦唇下阴影(行缝)
    const groove = sstep(0.1, 0, Math.min(fx, 1 - fx));         // 瓦间沟槽
    let h = 0.28 + 0.46 * barrel + 0.26 * fy - 0.24 * shadow - 0.16 * groove
      + 0.06 * (fbm(u, v, 36, 2, s + 2) - 0.5);
    let mul = (1 - 0.46 * shadow) * (1 - 0.42 * groove) * (0.94 + 0.1 * barrel);
    if (variant === 'eave' && row === rows - 1) {               // 檐口行加深
      const deep = sstep(0.32, 0, fy);
      h -= 0.16 * deep; mul *= 1 - 0.36 * deep;
    }
    const moss = sstep(0.62, 0.8, fbm(u, v, 5, 3, s + 21));     // 苔斑
    return { h, mul: mul * (1 - 0.18 * moss), mixK: moss * 0.55,
             tint: 0.9 + 0.18 * hashCell(col, row, s + 13) };
  },
  woodBeam(u, v, s, variant) {
    if (variant === 'end') {                                    // 端纹(非平铺)
      const r = Math.hypot(u - 0.5, v - 0.5);
      const g = 0.5 + 0.5 * Math.sin((r * 9 + fbm(u, v, 4, 3, s) * 0.8) * Math.PI * 2);
      return { h: 0.58 + 0.22 * g, mul: 0.86 + 0.2 * g, mixK: sstep(0.42, 0.5, r) * 0.7 };
    }
    const rings = 0.5 + 0.5 * Math.sin((v * 7 + fbm(u, v, 4, 3, s) * 1.6) * Math.PI * 2);
    const streak = fbm(u, v * 10, 5, 3, s + 6);                 // 纵向木纹丝
    const crack = sstep(0.78, 0.9, fbm(u, v * 14, 3, 2, s + 5)); // 干裂纹
    const h = 0.52 + 0.26 * rings + 0.16 * (streak - 0.5) - 0.22 * crack;
    const mul = (0.87 + 0.2 * Math.pow(rings, 1.5)) * (0.94 + 0.12 * streak) * (1 - 0.32 * crack);
    return { h, mul, mixK: crack * 0.4 };
  },
  stoneBase(u, v, s) {
    const cols = 3, rows = 3, row = Math.floor(v * rows) % rows, fy = fract(v * rows);
    const off = (row % 2) * 0.5, fx = fract(u * cols + off);
    const col = Math.floor(u * cols + off) % cols;
    const mx = sstep(0.045, 0.012, Math.min(fx, 1 - fx));       // 深砌缝+倒角
    const my = sstep(0.06, 0.016, Math.min(fy, 1 - fy));
    const joint = Math.max(mx, my);
    const roughFace = 1 - Math.abs(2 * fbm(u, v, 10, 4, s) - 1); // 粗凿面棱脊
    const h = lerp(0.62 + 0.34 * roughFace + 0.08 * (fbm(u, v, 48, 2, s + 8) - 0.5),
                   0.22 + 0.1 * fbm(u, v, 40, 2, s + 4), joint);
    const mul = lerp(0.88 + 0.2 * roughFace, 0.58, joint);
    return { h, mul, mixK: joint, tint: 0.86 + 0.26 * hashCell(col, row, s + 19) };
  },
  glassWindow(u, v, s) {
    const streak = fbm(u * 8, v, 6, 2, s + 3);                  // 雨痕垂流
    const h = 0.5 + 0.07 * (fbm(u, v, 8, 2, s) - 0.5);          // 微法线
    return { h, mul: 0.95 + 0.08 * streak, mixK: sstep(0.6, 0.9, streak) * 0.35,
             rough: 0.05 + 0.13 * sstep(0.55, 0.88, streak) };
  },
  metalTrim(u, v, s) {
    const brush = pnoise(u, v * 24, 48, s + 1);                 // 拉丝(横向细纹)
    const rust = sstep(0.6, 0.78, fbm(u, v, 7, 4, s + 13));     // 锈斑
    const h = 0.5 + 0.14 * (brush - 0.5) + 0.2 * rust * fbm(u, v, 40, 2, s + 9);
    return { h, mul: lerp(0.94 + 0.12 * brush, 0.55, rust), mixK: rust * 0.85,
             rough: lerp(0.3 + 0.14 * brush, 0.88, rust) };
  },
  dustBand(u, v, s) {
    // 场 v=1 为墙根底部: 积尘向底部增强, alpha 由 gradientAlphaAt 给
    const blotch = fbm(u, v, 6, 3, s);
    const strength = Math.pow(sstep(0.15, 1, v), 1.35) * (0.72 + 0.45 * blotch);
    const h = 0.5 + 0.22 * (fbm(u, v, 24, 2, s + 6) - 0.5) * strength;
    return { h, mul: 1 - 0.4 * clamp(strength, 0, 1), mixK: clamp(strength, 0, 1) * 0.65,
             rough: 0.98, alpha: gradientAlphaAt(1 - v) * (0.8 + 0.35 * blotch) };
  },
};

// 纯函数采样(补齐默认值, h/mul 钳位); node 单测缝/面/周期性用。
export function sampleBuildingField(kind, u, v, seed = 0, variant) {
  const fn = FIELDS[kind];
  if (!fn) throw new Error('building-material-system: unknown kind ' + kind);
  const r = fn(u, v, seed | 0, variant);
  return { h: clamp(r.h, 0, 1), mul: clamp(r.mul, 0, 1.3), mixK: clamp(r.mixK || 0, 0, 1),
           tint: r.tint === undefined ? 1 : r.tint,
           rough: r.rough === undefined ? null : clamp(r.rough, 0.03, 1),
           alpha: r.alpha === undefined ? null : clamp(r.alpha, 0, 1) };
}

// ---- 贴图生成(canvas 优先, 无 DOM 退 DataTexture; 同一份 RGBA) ----
function texFromRGBA(THREE, rgba, size, repeat, srgb) {
  let t;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas'); c.width = c.height = size;
    c.getContext('2d').putImageData(new ImageData(rgba, size, size), 0, 0);
    t = new THREE.CanvasTexture(c);                            // flipY 默认 true
  } else {
    const flipped = new Uint8ClampedArray(rgba.length);        // 行序翻转等价 flipY
    for (let y = 0; y < size; y++)
      flipped.set(rgba.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
    t = new THREE.DataTexture(flipped, size, size);
    t.needsUpdate = true;
  }
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  if (srgb && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const cloneTex = (t, repeat) => {
  const c = t.clone(); c.repeat.set(repeat[0], repeat[1]); c.needsUpdate = true; return c;
};

// 基础贴图组缓存(kind|seed|color|variant|size): 同材质多墙面只生成一次,
// 各墙 clone 贴图改 repeat(共享 image)。上限 24 组, 超限清空防膨胀。
const texCache = new Map();
function baseTextures(THREE, kind, spec, { color, seed, variant, size }) {
  const key = [kind, seed, color, variant || '', size].join('|');
  if (texCache.has(key)) return texCache.get(key);
  const base = new THREE.Color(color), sec = new THREE.Color(spec.secondary);
  const h = new Float32Array(size * size);
  const albedo = new Uint8ClampedArray(size * size * 4);
  const roughArr = new Uint8ClampedArray(size * size * 4);
  let hasRough = false;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const r = sampleBuildingField(kind, x / size, y / size, seed, variant);
    const i = y * size + x, o = i * 4;
    h[i] = r.h;
    const m = r.mul * r.tint;
    albedo[o]     = lerp(base.r, sec.r, r.mixK) * m * 255;
    albedo[o + 1] = lerp(base.g, sec.g, r.mixK) * m * 255;
    albedo[o + 2] = lerp(base.b, sec.b, r.mixK) * m * 255;
    albedo[o + 3] = (r.alpha === null ? 1 : r.alpha) * 255;
    if (r.rough !== null) { hasRough = true; const rv = r.rough * 255;
      roughArr[o] = roughArr[o + 1] = roughArr[o + 2] = rv; roughArr[o + 3] = 255; }
  }
  const set = {
    map: texFromRGBA(THREE, albedo, size, [1, 1], true),
    normalMap: texFromRGBA(THREE, normalRGBA(h, size, spec.normalStrength), size, [1, 1], false),
    roughnessMap: texFromRGBA(THREE, hasRough ? roughArr
      : roughRGBA(h, size, { base: spec.roughness, amp: spec.roughAmp, mode: 'cavity-rough' }),
      size, [1, 1], false),
    aoMap: texFromRGBA(THREE, aoRGBA(h, size, spec.aoStrength), size, [1, 1], false),
  };
  if (texCache.size >= 24) texCache.clear();
  texCache.set(key, set);
  return set;
}

// 主入口: kind 九类之一; opts {color, seed, sizeMeters:[w,h], repeat:[rx,ry]
// (直接指定优先于 sizeMeters), variant, size(贴图边长 px), opacity(glass)}。
// 返回 MeshStandardMaterial(glass 为 MeshPhysicalMaterial), 四图同源,
// wrap Repeat, anisotropy 4, map SRGB; roughness=1(图已含 base)。
export function makeBuildingMaterial(THREE, kind, opts = {}) {
  const spec = BUILDING_MATERIALS[kind];
  if (!spec) throw new Error('building-material-system: unknown kind ' + kind);
  const color = opts.color === undefined ? spec.defaultColor : opts.color;
  const seed = opts.seed === undefined ? 0 : opts.seed | 0;
  const size = opts.size || spec.texSize;
  let repeat = opts.repeat || (opts.sizeMeters
    ? tileRepeatFor(kind, opts.sizeMeters[0], opts.sizeMeters[1]) : [1, 1]);
  if (kind === 'dustBand') repeat = [repeat[0], 1];           // 纵向渐变不可平铺
  if (kind === 'woodBeam' && opts.variant === 'end') repeat = [1, 1]; // 端纹非平铺
  const set = baseTextures(THREE, kind, spec, { color, seed, variant: opts.variant, size });
  const params = {
    map: cloneTex(set.map, repeat),
    normalMap: cloneTex(set.normalMap, repeat),
    roughnessMap: cloneTex(set.roughnessMap, repeat),
    aoMap: cloneTex(set.aoMap, repeat),
    roughness: 1, metalness: spec.metalness,
    envMapIntensity: spec.envMapIntensity,
  };
  let mat;
  if (kind === 'glassWindow') {
    mat = new THREE.MeshPhysicalMaterial({ ...params,
      transparent: true, opacity: opts.opacity === undefined ? 0.55 : opts.opacity,
      clearcoat: 0.7, clearcoatRoughness: 0.12, side: THREE.DoubleSide });
  } else if (kind === 'dustBand') {
    mat = new THREE.MeshStandardMaterial({ ...params,
      transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  } else {
    mat = new THREE.MeshStandardMaterial(params);
  }
  mat.userData.buildingKind = kind;
  mat.userData.repeat = repeat;
  return mat;
}

// ---- 构件 ----
// 窗单元: 木框+窗棂网格+玻璃面, 原点在窗中心, 面向 +Z。
// opts {w,h,frameColor,glassColor,cols,rows,seed,opacity}
export function makeWindowUnit(THREE, opts = {}) {
  const w = opts.w || 1.2, h = opts.h || 1.5;
  const cols = Math.max(1, opts.cols || 2), rows = Math.max(1, opts.rows || 3);
  const fw = 0.09, depth = 0.12;                              // 框宽/框深(m)
  const frameMat = makeBuildingMaterial(THREE, 'woodBeam',
    { color: opts.frameColor === undefined ? 0xf0e7d3 : opts.frameColor,
      seed: opts.seed || 0, sizeMeters: [Math.max(w, h), 0.3] });
  const glassMat = makeBuildingMaterial(THREE, 'glassWindow',
    { color: opts.glassColor, seed: opts.seed || 0, opacity: opts.opacity,
      sizeMeters: [w, h] });
  const g = new THREE.Group();
  const box = (bw, bh, bd, x, y, z, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    g.add(m); return m;
  };
  box(w, fw, depth, 0, h / 2 - fw / 2, 0, frameMat);          // 上框
  box(w, fw, depth, 0, -h / 2 + fw / 2, 0, frameMat);         // 下框
  box(fw, h - 2 * fw, depth, -w / 2 + fw / 2, 0, 0, frameMat);
  box(fw, h - 2 * fw, depth, w / 2 - fw / 2, 0, 0, frameMat);
  box(w + 0.16, 0.06, 0.2, 0, -h / 2 - 0.02, 0.03, frameMat); // 窗台(外挑)
  const iw = w - 2 * fw, ih = h - 2 * fw, bar = 0.045;
  for (let i = 1; i < cols; i++)
    box(bar, ih, 0.05, -iw / 2 + iw * i / cols, 0, 0.01, frameMat);
  for (let j = 1; j < rows; j++)
    box(iw, bar, 0.05, 0, -ih / 2 + ih * j / rows, 0.01, frameMat);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(iw + 0.04, ih + 0.04), glassMat);
  glass.position.z = -depth / 2 + 0.03;                       // 玻璃退后框面
  g.add(glass);
  g.userData.glass = glass;
  return g;
}

// 墙根积尘带: 贴墙渐变贴片, 原点在墙根中心线底部, 面向 +Z, y 向上。
// 调用方把它放到墙面外 0.01~0.02m 处; polygonOffset+depthWrite false 防闪。
export function makeDustBand(THREE, opts = {}) {
  const width = opts.width || 4, height = opts.height || 0.6;
  const mat = makeBuildingMaterial(THREE, 'dustBand',
    { color: opts.color, seed: opts.seed || 0, sizeMeters: [width, 0.6] });
  const geo = new THREE.PlaneGeometry(width, height);
  geo.translate(0, height / 2, 0);                            // 原点在墙根底部
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  mesh.receiveShadow = true;
  return mesh;
}

// 屋脊/檐口/排水槽: kind 'ridge'|'eave'|'gutter', 沿 +X 长度 length,
// 原点在构件中心。ridge 半圆盖瓦条(roofTile), eave 檐口板(woodBeam),
// gutter 半管排水槽(metalTrim, 开口朝上)。
export function makeRoofTrim(THREE, opts = {}) {
  const length = opts.length || 4, kind = opts.kind || 'ridge';
  let mesh;
  if (kind === 'ridge') {
    const mat = makeBuildingMaterial(THREE, 'roofTile',
      { color: opts.color, seed: opts.seed || 0,
        repeat: [1, Math.max(1, Math.round(length / 0.45))] });
    mat.side = THREE.DoubleSide;
    const geo = new THREE.CylinderGeometry(0.15, 0.15, length, 14, 1, true, 0, Math.PI);
    geo.rotateZ(Math.PI / 2);                                 // 轴向→X, 拱面朝上
    geo.scale(1, 0.72, 1);
    mesh = new THREE.Mesh(geo, mat);
  } else if (kind === 'eave') {
    const mat = makeBuildingMaterial(THREE, 'woodBeam',
      { color: opts.color === undefined ? 0xf0e7d3 : opts.color,
        seed: opts.seed || 0, sizeMeters: [length, 0.3] });
    mesh = new THREE.Mesh(new THREE.BoxGeometry(length, 0.24, 0.045), mat);
  } else if (kind === 'gutter') {
    const mat = makeBuildingMaterial(THREE, 'metalTrim',
      { color: opts.color, seed: opts.seed || 0,
        repeat: [Math.max(1, Math.round(length / 0.6)), 1] });
    mat.side = THREE.DoubleSide;
    const geo = new THREE.CylinderGeometry(0.09, 0.09, length, 14, 1, true, Math.PI, Math.PI);
    geo.rotateZ(Math.PI / 2);                                 // 槽口朝上
    mesh = new THREE.Mesh(geo, mat);
  } else {
    throw new Error('building-material-system: unknown roof trim kind ' + kind);
  }
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.userData.trimKind = kind;
  return mesh;
}

// ---- 树冠簇(材质+簇颗粒强化版, 与 vegetation-system broadleaf 区分:
// 那边是整株实例化形体; 本件单株高颗粒密度, 叶簇=多面体小簇合并几何
// +顶点色逐簇色差/上下明暗, 枝干几何齐全, 非光滑锥/球) ----
function mergeParts(THREE, parts) {
  const pos = [], nor = [], col = [], v = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo;
    const pa = g.attributes.position, na = g.attributes.normal;
    nm.getNormalMatrix(part.m);
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i).applyMatrix4(part.m);
      pos.push(v.x, v.y, v.z);
      const n = new THREE.Vector3().fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
      nor.push(n.x, n.y, n.z);
      const c = part.color(v.x, v.y, v.z);
      col.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
const xf = (THREE, p, q, s) => new THREE.Matrix4().compose(
  new THREE.Vector3(...p), q || new THREE.Quaternion(), new THREE.Vector3(...(s || [1, 1, 1])));

// opts {radius(冠半径), seed, colors(叶色板), trunkColor, trunkHeight}
// 原点在地面树干基部。castShadow 开, 顶点色烘逐簇色差+冠下压暗。
export function makeTreeCanopy(THREE, opts = {}) {
  const radius = opts.radius || 1.6, seed = opts.seed || 0;
  const trunkHeight = opts.trunkHeight || 1.9;
  const colors = (opts.colors && opts.colors.length ? opts.colors
    : [0x5d8f4e, 0x6fa355, 0x4c7a42, 0x7fb069, 0x8fbc6a]).map(c => new THREE.Color(c));
  const trunkColor = new THREE.Color(opts.trunkColor === undefined ? 0x6e4f33 : opts.trunkColor);
  const rnd = seededRng(seed * 7919 + 17);
  const crownY = trunkHeight + radius * 0.72;
  // 枝干: 主干锥台 + 5~7 枝斜伸入冠
  const trunkParts = [];
  const trunkGeo = new THREE.CylinderGeometry(radius * 0.055, radius * 0.1, trunkHeight, 7);
  trunkParts.push({ geo: trunkGeo, m: xf(THREE, [0, trunkHeight / 2, 0]),
    color: (x, y) => trunkColor.clone().multiplyScalar(0.82 + 0.3 * (y / trunkHeight)) });
  const branchCount = 6;
  for (let i = 0; i < branchCount; i++) {
    const ang = (i / branchCount) * Math.PI * 2 + rnd() * 0.7;
    const tilt = 0.55 + rnd() * 0.5, blen = radius * (0.75 + rnd() * 0.45);
    const dir = new THREE.Vector3(Math.cos(ang) * Math.sin(tilt), Math.cos(tilt),
      Math.sin(ang) * Math.sin(tilt));
    const start = new THREE.Vector3(0, trunkHeight * (0.82 + rnd() * 0.16), 0);
    const mid = start.clone().addScaledVector(dir, blen / 2);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    trunkParts.push({ geo: new THREE.CylinderGeometry(radius * 0.018, radius * 0.04, blen, 5),
      m: xf(THREE, [mid.x, mid.y, mid.z], q),
      color: () => trunkColor.clone().multiplyScalar(0.9) });
  }
  // 叶簇: 壳层偏置分布的小多面体簇, 逐簇色差+高度明暗+顶点抖动颗粒
  const clusterCount = Math.round(70 + radius * 26);
  const leafParts = [];
  for (let i = 0; i < clusterCount; i++) {
    const theta = rnd() * Math.PI * 2, phi = Math.acos(2 * rnd() - 1);
    const rr = radius * (0.45 + 0.55 * Math.pow(rnd(), 0.55));  // 偏壳层, 内有填充
    const px = rr * Math.sin(phi) * Math.cos(theta);
    const py = rr * Math.cos(phi) * 0.82;                       // 冠体压扁
    const pz = rr * Math.sin(phi) * Math.sin(theta);
    const cr = radius * (0.15 + rnd() * 0.15);                  // 簇半径
    const geo = new THREE.IcosahedronGeometry(cr, 0);
    const p = geo.attributes.position, seen = new Map(), vv = new THREE.Vector3();
    for (let j = 0; j < p.count; j++) {                         // 簇内顶点位移破球面
      vv.fromBufferAttribute(p, j);
      const k = vv.x.toFixed(3) + ',' + vv.y.toFixed(3) + ',' + vv.z.toFixed(3);
      if (!seen.has(k)) seen.set(k, 0.78 + rnd() * 0.5);
      vv.multiplyScalar(seen.get(k));
      p.setXYZ(j, vv.x, vv.y, vv.z);
    }
    geo.computeVertexNormals();
    const baseCol = colors[Math.floor(rnd() * colors.length)];
    const ynorm = clamp((py / (radius * 0.82)) * 0.5 + 0.5, 0, 1);
    const shadeF = (0.66 + 0.52 * ynorm) * (0.9 + rnd() * 0.2); // 冠下压暗/冠顶提亮
    const q = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(rnd() * 3, rnd() * 3, rnd() * 3));
    leafParts.push({ geo, m: xf(THREE, [px, crownY + py, pz], q),
      color: (x, y, z) => baseCol.clone().multiplyScalar(
        shadeF * (0.92 + 0.16 * hashCell(Math.round(x * 40), Math.round(y * 40 + z * 13), seed))) });
  }
  const leafMat = new THREE.MeshStandardMaterial(
    { vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0,
      envMapIntensity: 0.45 });
  const trunkMat = new THREE.MeshStandardMaterial(
    { vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0,
      envMapIntensity: 0.4 });
  const leaves = new THREE.Mesh(mergeParts(THREE, leafParts), leafMat);
  const trunk = new THREE.Mesh(mergeParts(THREE, trunkParts), trunkMat);
  leaves.castShadow = leaves.receiveShadow = true;
  trunk.castShadow = trunk.receiveShadow = true;
  const g = new THREE.Group();
  g.add(trunk, leaves);
  const tris = (leaves.geometry.attributes.position.count
    + trunk.geometry.attributes.position.count) / 3;
  g.userData.stats = { clusters: clusterCount, tris };
  g.userData.leaves = leaves; g.userData.trunk = trunk;
  return g;
}
