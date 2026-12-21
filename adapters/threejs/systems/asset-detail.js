// asset-detail @approx PARTIAL
// 资产精细度管线 (2026-12-20 Unity VFX round6): 高分辨率程序化 PBR
// 四图 (color/normal/rough/AO 同源高度场, fbm 多倍频+裂纹/苔/磨损),
// 粒子侵蚀 sprite 多变体图集, 主体高精细纹理 (涡旋/水晶内含/余烬/
// 闪电芯), 真几何细节 (凹槽柱身/位移石板/破裂碎块)。纯程序化原创,
// 零外部资产。扩展 pbr-texture 的周期噪声纪律 (hash 无符号), 不重复
// 其 HEIGHT 预设: 本件面向 1024-2048 近景资产与主体纹理。
// 档位: base=现版 / tex=纹理档 / hi=纹理+几何+光影全档 /
// final=hi 骨 + 地板维病灶修复 (round6 第二阶段双盲后: 爆心高光/
// 碎块去塑料、门盘撕裂边+星尘降密、主弧锯齿、晶去塑料+去斜线;
// 光色克制回收舞台泛白)。默认 base 不改变任何现有画面;
// 调用方显式传 tier 才启用。
// 纯核: hiField/erosionAtlasField/assetPlan 可 node 单测; THREE 注入。

export const ASSET_TIERS = ['base', 'tex', 'hi', 'final'];
export function assetPlan(tier = 'base') {
  const t = ASSET_TIERS.includes(tier) ? tier : 'base';
  const full = t === 'hi' || t === 'final';
  return {
    tier: t,
    textureSize: t === 'base' ? 512 : 1024,
    subjectTextureSize: t === 'base' ? 0 : 1024,
    geometry: full,                // 真凹槽/位移/细分/多叶
    lighting: full,                // 补光/接触AO/阴影图/分级
    restrained: t === 'final',     // 克制光色: 舞台补光回收至 base 量级
    particleDetailBoost: t === 'base' ? 0 : t === 'tex' ? 0.7 : 1.0,
    shadowMapSize: full ? 4096 : 2048,
    declare: { triangleTop: 1500000, drawTop: 300 },
  };
}

function rng(seed) { let s = (seed >>> 0) || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const clamp01 = x => Math.max(0, Math.min(1, x));

// 周期值噪声网格组 (8..256 格), 双线性 smoothstep 采样, 天然平铺。
function gridSet(seed, maxN = 256) {
  const rnd = rng(seed), grids = [];
  for (let n = 8; n <= maxN; n <<= 1) {
    const g = new Float32Array(n * n);
    for (let i = 0; i < g.length; i++) g[i] = rnd();
    grids.push([n, g]);
  }
  return grids;
}
function sampleGrid([n, g], u, v) {
  const fx = u * n, fy = v * n;
  const ix = Math.floor(fx), iy = Math.floor(fy);
  const tx = fx - ix, ty = fy - iy;
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const at = (a, b) => g[(((b % n) + n) % n) * n + (((a % n) + n) % n)];
  return at(ix, iy) * (1 - sx) * (1 - sy) + at(ix + 1, iy) * sx * (1 - sy)
    + at(ix, iy + 1) * (1 - sx) * sy + at(ix + 1, iy + 1) * sx * sy;
}
function fbmGrids(grids, u, v, from = 0) {
  let s = 0, a = 0.55, norm = 0;
  for (let i = from; i < grids.length; i++) {
    s += a * sampleGrid(grids[i], u, v); norm += a; a *= 0.55;
  }
  return s / norm;
}

// 同源四场: height/moss/crack/wear + lowH (AO 腔体代理的低频面)。
// kind: stone(柱/祭坛) slab(石板,含缝) rock(碎石/远山) metal(火盆)
export function hiField(kind = 'stone', size = 1024, seed = 7) {
  const S = size;
  const height = new Float32Array(S * S), moss = new Float32Array(S * S),
    crack = new Float32Array(S * S), wear = new Float32Array(S * S),
    lowH = new Float32Array(S * S);
  const gA = gridSet(seed), gB = gridSet(seed + 101), gC = gridSet(seed + 202, 64);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = y * S + x;
    const base = fbmGrids(gA, u, v);
    const fine = fbmGrids(gB, u, v, 3);           // 64..256 格细粒
    const ridged = 1 - Math.abs(2 * fbmGrids(gA, u, v, 1) - 1);
    let h = base * 0.58 + ridged * ridged * 0.24 + fine * 0.18;
    if (kind === 'slab') {                        // 板缝下沉 + 板面微倾
      const step = 0.25, dx = Math.min(u % step, step - (u % step)),
        dy = Math.min(v % step, step - (v % step));
      h -= 0.34 * Math.exp(-Math.min(dx, dy) * S / 5);
      h += ((Math.floor(u / step) * 7 + Math.floor(v / step) * 13) % 5 - 2) * 0.012;
    }
    if (kind === 'rock') h = base * 0.42 + ridged * ridged * 0.42 + fine * 0.16
      + 0.06 * Math.sin(v * 44 + base * 9);       // 岩层条带
    if (kind === 'metal') h = 0.5 + (fine - 0.5) * 0.22
      + 0.1 * Math.sin(u * 900 + fbmGrids(gC, u, v) * 14); // 拉丝划痕
    height[i] = h;
    lowH[i] = fbmGrids(gA, u, v, 0) * 0.58 + 0.3;
    const mN = fbmGrids(gC, u, v);
    moss[i] = kind === 'metal' ? clamp01((mN - 0.62) * 2.4) * 0.5  // 铜绿
      : clamp01((mN - 0.5) * 2.6) * clamp01((0.72 - h) * 2.2);
    wear[i] = clamp01((h - 0.58) * 2.4) * (0.4 + 0.6 * fbmGrids(gB, u, v, 2));
  }
  // 裂纹随机游走刻入 height+crack (wrap 平铺), 分叉
  const rnd = rng(seed + 55);
  const walks = kind === 'metal' ? 10 : 42;
  for (let w = 0; w < walks; w++) {
    let x = rnd() * S, y = rnd() * S, a = rnd() * 6.283;
    const len = (60 + rnd() * 260) * S / 1024;
    for (let j = 0; j < len; j++) {
      a += (rnd() - 0.5) * 0.55;
      x += Math.cos(a) * 1.6; y += Math.sin(a) * 1.6;
      const ix = ((Math.round(x) % S) + S) % S, iy = ((Math.round(y) % S) + S) % S;
      const i = iy * S + ix;
      crack[i] = Math.min(1, crack[i] + 0.85);
      height[i] -= 0.16;
      if (rnd() < 0.012) { // 分叉短枝
        let bx = x, by = y; const ba = a + (rnd() - 0.5) * 1.8;
        for (let k = 0; k < 26; k++) {
          bx += Math.cos(ba) * 1.6; by += Math.sin(ba) * 1.6;
          const jx = ((Math.round(bx) % S) + S) % S,
            jy = ((Math.round(by) % S) + S) % S, bi = jy * S + jx;
          crack[bi] = Math.min(1, crack[bi] + 0.6); height[bi] -= 0.1;
        }
      }
    }
  }
  return { kind, size: S, height, moss, crack, wear, lowH };
}

function canvasTex(THREE, rgba, w, h, { srgb = false, repeat = null, aniso = 8 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').putImageData(
    new ImageData(rgba instanceof Uint8ClampedArray ? rgba : new Uint8ClampedArray(rgba), w, h), 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  return t;
}

// 高精 PBR 四图: base 为线性 RGB 数组; mossK 苔强度; 返回可直接展开进
// MeshStandardMaterial 的 {map, normalMap, roughnessMap, aoMap}。
export function hiPbrMaps(THREE, { kind = 'stone', size = 1024, seed = 7,
  base = [0.2, 0.185, 0.17], mossK = 0.5, roughBase = 0.92,
  normalStrength = 3.2, repeat = null } = {}) {
  const f = hiField(kind, size, seed), S = size;
  const col = new Uint8ClampedArray(S * S * 4), nor = new Uint8ClampedArray(S * S * 4),
    rgh = new Uint8ClampedArray(S * S * 4), ao = new Uint8ClampedArray(S * S * 4);
  const at = (x, y) => f.height[(((y % S) + S) % S) * S + (((x % S) + S) % S)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, o = i * 4, h = f.height[i];
    const shade = 0.58 + 1.08 * clamp01(h);
    let r = base[0] * shade, g = base[1] * shade, b = base[2] * shade;
    const mk = f.moss[i] * mossK;
    if (kind === 'metal') { r = r * (1 - mk) + 0.1 * mk; g = g * (1 - mk) + 0.32 * mk; b = b * (1 - mk) + 0.26 * mk; }
    else { r = r * (1 - mk) + 0.09 * mk; g = g * (1 - mk) + 0.22 * mk; b = b * (1 - mk) + 0.07 * mk; }
    const wk = f.wear[i] * 0.35;                 // 磨损露亮面
    r += wk * 0.16; g += wk * 0.15; b += wk * 0.13;
    const ck = f.crack[i] * 0.75;                // 裂纹压暗
    r *= 1 - ck; g *= 1 - ck; b *= 1 - ck;
    col[o] = clamp01(r) * 255; col[o + 1] = clamp01(g) * 255;
    col[o + 2] = clamp01(b) * 255; col[o + 3] = 255;
    const hx = (at(x + 1, y) - at(x - 1, y)) * normalStrength;
    const hy = (at(x, y + 1) - at(x, y - 1)) * normalStrength;
    const inv = 1 / Math.hypot(hx, hy, 1);
    nor[o] = (-hx * inv * 0.5 + 0.5) * 255;
    nor[o + 1] = (hy * inv * 0.5 + 0.5) * 255;
    nor[o + 2] = (inv * 0.5 + 0.5) * 255; nor[o + 3] = 255;
    const rough = clamp01(roughBase + f.moss[i] * 0.08 - f.wear[i] * 0.3
      + f.crack[i] * 0.06 + (h - 0.5) * 0.08);
    rgh[o] = rgh[o + 1] = rgh[o + 2] = rough * 255; rgh[o + 3] = 255;
    const cavity = Math.max(0, f.lowH[i] - h) * 0.9 + f.crack[i] * 0.4;
    const aoV = clamp01(1 - cavity) * 255;
    ao[o] = ao[o + 1] = ao[o + 2] = aoV; ao[o + 3] = 255;
  }
  return {
    map: canvasTex(THREE, col, S, S, { srgb: true, repeat }),
    normalMap: canvasTex(THREE, nor, S, S, { repeat }),
    roughnessMap: canvasTex(THREE, rgh, S, S, { repeat }),
    aoMap: canvasTex(THREE, ao, S, S, { repeat }),
    field: f,
  };
}

// ---- 粒子侵蚀 sprite 多变体图集 (4x4: 烟/焰/火星/尘各 4 变体) ----
export function erosionAtlasField(size = 1024, seed = 9) {
  const S = size, cell = S / 4, alpha = new Float32Array(S * S);
  const kinds = ['smoke', 'flame', 'spark', 'dust'];
  for (let cy = 0; cy < 4; cy++) for (let cx = 0; cx < 4; cx++) {
    const grids = gridSet(seed + cy * 31 + cx * 7, 64);
    const kind = kinds[cy];
    for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) {
      const u = x / cell * 2 - 1, v = y / cell * 2 - 1;
      const r = Math.hypot(u, v * (kind === 'flame' ? 0.72 : 1));
      const n = fbmGrids(grids, x / cell, y / cell);
      const n2 = fbmGrids(grids, x / cell, y / cell, 2);
      let a;
      if (kind === 'smoke') a = clamp01((1 - r + (n - 0.5) * 0.85) * 1.7) * (0.45 + 0.55 * n2);
      else if (kind === 'flame') a = clamp01((1 - r + (n - 0.5) * 0.6) * 1.9) * clamp01(1.15 - v * 0.55);
      else if (kind === 'spark') a = Math.pow(clamp01(1 - r), 2.6) * (0.7 + 0.6 * n2)
        + Math.pow(clamp01(1 - Math.abs(u) * 6), 2) * clamp01(1 - Math.abs(v)) * 0.5;
      else a = clamp01((1 - r + (n - 0.5) * 1.1) * 1.25) * 0.55;
      alpha[(cy * cell + y) * S + cx * cell + x] = clamp01(a);
    }
  }
  return { size: S, cell, kinds, alpha };
}
export function makeErosionAtlas(THREE, { size = 1024, seed = 9 } = {}) {
  const f = erosionAtlasField(size, seed);
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < f.alpha.length; i++) {
    const v = f.alpha[i] * 255, o = i * 4;
    rgba[o] = rgba[o + 1] = rgba[o + 2] = 255; rgba[o + 3] = v;
  }
  const tex = canvasTex(THREE, rgba, size, size, {});
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.userData = { kinds: f.kinds, variants: 16, size };
  return tex;
}

// ---- 主体高精细纹理 ----
function polarTex(THREE, size, fn) {
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size * 2 - 1, v = y / size * 2 - 1;
    const [r, g, b, a] = fn(u, v, Math.hypot(u, v), Math.atan2(v, u));
    const o = (y * size + x) * 4;
    rgba[o] = clamp01(r) * 255; rgba[o + 1] = clamp01(g) * 255;
    rgba[o + 2] = clamp01(b) * 255; rgba[o + 3] = clamp01(a) * 255;
  }
  const t = canvasTex(THREE, rgba, size, size, { srgb: true });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
// 传送门涡旋: 多臂丝缕 + 径向能量断续 + 中心纵深暗核 (additive 叠加用)
export function makeVortexTexture(THREE, { size = 1024, seed = 5 } = {}) {
  const grids = gridSet(seed, 128);
  return polarTex(THREE, size, (u, v, r, ang) => {
    if (r > 1) return [0, 0, 0, 0];
    const swirl = ang * 3 + r * 9.5;
    const fil = Math.pow(0.5 + 0.5 * Math.sin(swirl + fbmGrids(grids, (u + 1) / 2, (v + 1) / 2) * 7), 3);
    const fil2 = Math.pow(0.5 + 0.5 * Math.sin(ang * 7 - r * 16 + 2), 6);
    const n = fbmGrids(grids, (u + 1) / 2, (v + 1) / 2, 2);
    const edge = Math.pow(clamp01((r - 0.72) / 0.28), 2) * (0.45 + 0.55 * n);
    const a = clamp01(fil * 0.5 + fil2 * 0.35 + edge * 0.8) * clamp01((1 - r) * 9);
    const depth = 0.25 + 0.75 * r;
    return [0.1 * depth + edge * 0.3, (0.55 * fil + 0.75 * edge) * depth,
      (1.0 * fil + 0.9 * edge) * depth, a];
  });
}
// 水晶内含: 生长纹 + 裂纹亮脉 + 气泡点 (map/emissiveMap 共用)。
// muted (final 去塑料): 降饱和/气泡闪点减量/明暗对比拉开, 切面读矿物
// 内含而非绿色闪粉塑料。
export function makeCrystalInclusionTexture(THREE, { size = 1024, seed = 13,
  muted = false } = {}) {
  const f = hiField('rock', size, seed);
  const rgba = new Uint8ClampedArray(size * size * 4);
  const rnd = rng(seed + 3), bubbles = new Float32Array(size * size);
  for (let i = 0; i < (muted ? 260 : 900); i++) {
    const x = Math.floor(rnd() * size), y = Math.floor(rnd() * size), rad = 1 + rnd() * 3;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++)
      if (dx * dx + dy * dy <= rad * rad)
        bubbles[(((y + dy) % size + size) % size) * size + (((x + dx) % size + size) % size)] = 0.8;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, o = i * 4;
    const growth = 0.5 + 0.5 * Math.sin((x / size * 3 + y / size * 9
      + f.height[i] * 4) * 6.283);
    const vein = f.crack[i];
    const shade = muted
      ? 0.16 + 0.78 * f.height[i] + growth * 0.22
      : 0.35 + 0.5 * f.height[i] + growth * 0.18;
    const sat = muted ? [0.3, 0.46, 0.36] : [0.16, 0.52, 0.34];
    const vk = muted ? 0.34 : 1, bk = muted ? 0.4 : 1;
    rgba[o] = clamp01(sat[0] * shade + vein * 0.55 * vk + bubbles[i] * 0.3 * bk) * 255;
    rgba[o + 1] = clamp01(sat[1] * shade + vein * 0.8 * vk + bubbles[i] * 0.45 * bk) * 255;
    rgba[o + 2] = clamp01(sat[2] * shade + vein * 0.6 * vk + bubbles[i] * 0.35 * bk) * 255;
    rgba[o + 3] = 255;
  }
  return canvasTex(THREE, rgba, size, size, { srgb: true });
}
// 余烬碎块: 暗岩 + 裂纹熔光。crackOnly=true 时只输出裂纹熔光
// (emissiveMap 专用: 同图共用会把暗岩面也洗成均匀橙塑料, final 拆分)。
export function makeEmberTexture(THREE, { size = 1024, seed = 21,
  crackOnly = false } = {}) {
  const f = hiField('rock', size, seed);
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const o = i * 4, glow = Math.pow(f.crack[i], 1.6);
    const shade = crackOnly ? 0 : 0.05 + 0.18 * f.height[i];
    rgba[o] = clamp01(shade + glow * 1.0) * 255;
    rgba[o + 1] = clamp01(shade * 0.82 + glow * 0.38) * 255;
    rgba[o + 2] = clamp01(shade * 0.7 + glow * 0.06) * 255;
    rgba[o + 3] = 255;
  }
  return canvasTex(THREE, rgba, size, size, { srgb: true });
}
// 闪电芯: 纵向丝缕 + 节点亮斑 (ribbon/地面电弧贴图)
export function makeBoltTexture(THREE, { width = 512, height = 1024, seed = 31 } = {}) {
  const grids = gridSet(seed, 128);
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = x / width * 2 - 1, v = y / height;
    const wob = (fbmGrids(grids, 0.5, v) - 0.5) * 0.35;
    const core = Math.exp(-Math.pow((u - wob) * 5.5, 2));
    const halo = Math.exp(-Math.pow((u - wob) * 2.0, 2));
    const fil = 0.6 + 0.7 * fbmGrids(grids, x / width, v, 3);
    const node = 0.75 + 0.45 * Math.sin(v * 90 + fbmGrids(grids, 0.2, v, 2) * 9);
    const a = clamp01((core * 1.1 + halo * 0.4) * fil * node);
    const o = (y * width + x) * 4;
    rgba[o] = clamp01(a * 0.82) * 255; rgba[o + 1] = clamp01(a * 0.9) * 255;
    rgba[o + 2] = clamp01(a * 1.05) * 255; rgba[o + 3] = a * 255;
  }
  const t = canvasTex(THREE, rgba, width, height, { srgb: true });
  t.wrapS = THREE.ClampToEdgeWrapping;
  return t;
}

// ---- 真几何细节 ----
// 凹槽柱身: 径向 flute 调制 + entasis 收分 + 崩边噪声 + 断柱锯齿顶
export function flutedShaftGeometry(THREE, { rTop = 0.34, rBot = 0.4, height = 4,
  flutes = 20, fluteDepth = 0.022, seed = 3, broken = false } = {}) {
  const geo = new THREE.CylinderGeometry(rTop, rBot, height, 128, 14, false);
  const pos = geo.attributes.position, rnd = rng(seed);
  const chipPhase = rnd() * 6.28;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.01) {
      const ang = Math.atan2(z, x), t = y / height + 0.5;
      const flute = -fluteDepth * Math.pow(0.5 + 0.5 * Math.cos(ang * flutes), 1.7);
      const entasis = 1 + 0.028 * Math.sin(t * Math.PI);
      const chip = 0.006 * Math.sin(ang * 13 + chipPhase + t * 21)
        * Math.sin(t * 17 + ang * 3);
      const nr = (r + flute + chip) * entasis;
      x *= nr / r; z *= nr / r;
    }
    if (broken && y > height / 2 - 0.01) {
      const a = Math.atan2(z, x);
      y -= 0.34 * (0.5 + 0.5 * Math.sin(a * 3 + seed))
        + 0.18 * Math.abs(Math.sin(a * 7 + seed * 2));
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}
// 位移石板: 顶面起伏 + 边沿倒角收分 (实例化共用一几何)
export function displacedSlabGeometry(THREE, { size = 0.98, thick = 0.1, seed = 8 } = {}) {
  const geo = new THREE.BoxGeometry(size, thick, size, 12, 1, 12);
  const pos = geo.attributes.position, grids = gridSet(seed, 32);
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const edge = Math.max(Math.abs(x), Math.abs(z)) / (size / 2);
    if (y > 0) {
      y += (fbmGrids(grids, x / size + 0.5, z / size + 0.5) - 0.5) * 0.035
        - Math.pow(Math.max(0, edge - 0.82) / 0.18, 2) * 0.028; // 倒角下沉
    }
    const taper = 1 - Math.max(0, edge - 0.9) * 0.35 * (y < 0 ? 1 : 0.3);
    pos.setXYZ(i, x * taper, y, z * taper);
  }
  geo.computeVertexNormals();
  return geo;
}
// 破裂碎块: detail1 位移 + 平面着色破裂面 (去六边形玩具)
export function fracturedShardGeometry(THREE, { radius = 0.05, seed = 4 } = {}) {
  let geo = new THREE.IcosahedronGeometry(radius, 1);
  geo = geo.toNonIndexed();
  const pos = geo.attributes.position, rnd = rng(seed);
  const dirs = [];
  for (let i = 0; i < 6; i++) dirs.push([rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1, 0.2 + rnd() * 0.45]);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = v.clone().normalize();
    let k = 0.82;
    for (const [x, y, z, a] of dirs) k += a * Math.max(0, n.x * x + n.y * y + n.z * z);
    pos.setXYZ(i, v.x * k, v.y * k * 0.72, v.z * k);
  }
  geo.computeVertexNormals(); // non-indexed => 面法线
  return geo;
}
// 多叶草簇: 弯曲叶面 (每叶 2 三角, 叶宽/弯度/朝向各异)
export function grassClumpGeometry(THREE, { leaves = 9, seed = 6 } = {}) {
  const rnd = rng(seed), verts = [], cols = [];
  for (let k = 0; k < leaves; k++) {
    const a = k / leaves * Math.PI * 2 + rnd() * 0.7;
    const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
    const w = 0.028 + rnd() * 0.02, h = 0.24 + rnd() * 0.16;
    const lean = 0.1 + rnd() * 0.16, mx = dx * lean * 0.5, mz = dz * lean * 0.5;
    const tipX = dx * lean, tipZ = dz * lean;
    // 两段叶: 基-中-尖, 中段收窄
    const quad = [
      [-px * w, 0, -pz * w], [px * w, 0, pz * w],
      [mx - px * w * 0.55, h * 0.55, mz - pz * w * 0.55],
      [mx + px * w * 0.55, h * 0.55, mz + pz * w * 0.55],
      [tipX, h, tipZ],
    ];
    const tris = [[0, 1, 2], [1, 3, 2], [2, 3, 4]];
    const dry = rnd();
    for (const tri of tris) for (const idx of tri) {
      verts.push(...quad[idx]);
      const tipK = idx === 4 ? 1 : idx >= 2 ? 0.55 : 0.15;
      cols.push(0.55 + dry * 0.7 + tipK * 0.35, 0.75 + tipK * 0.45, 0.42 + tipK * 0.2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return geo;
}

// 场景计数 (三角/draw 代理): 遍历 mesh, 实例化按 count 乘
export function sceneCounts(root) {
  let triangles = 0, draws = 0, meshes = 0;
  root.traverse(o => {
    if (!o.isMesh && !o.isPoints) return;
    meshes++; draws++;
    const g = o.geometry; if (!g) return;
    const idx = g.index ? g.index.count : (g.attributes.position?.count || 0);
    let tris = o.isPoints ? 0 : idx / 3;
    if (o.isInstancedMesh) tris *= o.count;
    if (g.isInstancedBufferGeometry) tris *= (g.instanceCount || 0);
    triangles += tris;
  });
  return { triangles: Math.round(triangles), draws, meshes };
}
