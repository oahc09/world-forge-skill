// systems/slash-fx — 斩击特效: 材质 trait 派生 + 刀路扫掠面 + 定向破碎波。
// 原理吸收自 slashfx (MIT, 2026-12-24): 七个材质 trait 按规则派生各层
// 剂量 (主导物质压制其余、发光+湍流+上升涌现燃烧、尖锐+湍流涌现放电),
// 刀身 base/tip 关键帧扫出曲面作载体, 破碎波沿路径尾->头定向推进,
// 双背景差分提取预乘 alpha 供 flipbook 导出。全部原创实现, 未复制
// 源码/预设数值/文案; 规格见 spec/particles-and-post.md §1.13。
// scrub 纯函数: 一切状态是 t 的解析函数, 无累积模拟。

const clamp01 = x => Math.min(1, Math.max(0, Number.isFinite(x) ? x : 0));
const clamp = (x, a, b) => Math.min(b, Math.max(a, Number.isFinite(x) ? x : a));
const smooth = (a, b, x) => { const u = clamp01((x - a) / (b - a)); return u * u * (3 - 2 * u); };
const sat = clamp01;

// ---- trait -> 层剂量派生 -------------------------------------------------
// traits: solidity/fluidity/energy/sharpness/glow/turbulence 0..1,
// weight -1..1 (正下落负上升)。返回各层剂量 0..1 与运动参数。
// 核心规则: 主导物质 owns body, 其余退让 (避免四不像混合带);
// 涌现相: glow*turbulence 高且上升 => burn; lines 尖锐湍流 => bolts;
// 低 glow 高湍流 => smoke (无液滴)。
export function deriveSlashLook(traits = {}) {
  const s = sat(traits.solidity), f = sat(traits.fluidity),
    e = sat(traits.energy), g = sat(traits.glow),
    sh = sat(traits.sharpness), tu = sat(traits.turbulence),
    w = clamp(traits.weight, -1, 1);
  const facets = smooth(0.35, 0.75, s);
  const burn = smooth(0.40, 0.52, g * tu) * smooth(0.05, 0.25, -w) * (1 - facets);
  const calm = 1 - burn;
  const sheet = smooth(0.3, 0.7, f) * (1 - 0.8 * facets) * calm;
  const lines = smooth(0.4, 0.8, e) * (1 - 0.85 * Math.max(facets, sheet));
  const bolts = smooth(0.35, 0.65, sh * tu) * smooth(0.5, 0.9, lines);
  const smoke = smooth(0.55, 0.75, tu * (1 - g));
  const weak = 1 - smooth(0, 0.5, Math.max(facets, sheet, lines, burn));
  const claws = sheet * smooth(0.4, 0.9, f) * smooth(0.2, 0.7, w) *
    (1 - smooth(0.6, 0.85, tu));
  return {
    facets, sheet: Math.max(sheet, weak * 0.8), lines, burn, bolts, claws,
    edges: sh * (facets + 0.35 * e * (1 - lines)) * calm,
    shards: facets,
    splash: sheet * smooth(0.4, 0.9, f),
    droplets: smooth(0.4, 1, f) * (1 - smoke) * calm,
    sparks: smooth(0.3, 0.9, e) * calm,
    wisps: (1 - bolts) * smooth(0.5, 0.95, tu) * (1 - s) *
      (0.35 + 0.65 * smoke) * calm,
    glints: facets * g,
    haze: g * (1 - 0.6 * sheet) * (1 - lines) * (1 - 0.75 * burn),
    star: sat(e + 0.6 * s - 0.7 * f) * calm * (1 - 0.6 * bolts) * (1 - burn),
    flash: (0.35 + 0.65 * g) * (1 - 0.6 * f) + 0.35 * claws,
    ring: (0.25 + 0.75 * e) * calm,
    swirl: smooth(0.4, 0.9, f) * calm,
    pool: g,
    dim: Math.max(lines * 0.8, (1 - g) * tu * 0.6, burn * 0.45),
    emission: 0.55 + 0.45 * g,
    gravity: w * 2.6,               // 刀长/秒^2
    drag: 2.2 + 1.4 * f - 0.8 * s,  // 1/秒
    spread: 0.6 + 0.3 * e + 0.2 * s + 0.2 * tu,
    curl: tu, jagged: sh * tu,
    breakStart: 0.34 + 0.04 * f,   // 参考秒 (swing 0.34 / life 1.10)
    breakSpan: 0.40 - 0.12 * e,
    smoke,
  };
}

// 元素预设: trait 组合示例 (自标定, 非源仓数值照搬)。颜色角色:
// body 沿路径渐变 / dark 阴影侧 / edge 边缘火花 / core 热芯 / floor 地面。
export const SLASH_ELEMENT_PRESETS = {
  fire:      { traits: { solidity: 0, fluidity: .65, energy: .3, weight: -.5, sharpness: .55, glow: .85, turbulence: .85 },
               colors: { body: 0xff6a10, dark: 0x3a0a04, edge: 0xff8a20, core: 0xfff0b8, floor: 0xe04a10 } },
  water:     { traits: { solidity: 0, fluidity: 1, energy: .1, weight: .85, sharpness: .3, glow: .45, turbulence: .5 },
               colors: { body: 0x48c8e2, dark: 0x122c70, edge: 0x8ce8f0, core: 0xe2ffff, floor: 0x2ab4cc } },
  lightning: { traits: { solidity: 0, fluidity: 0, energy: 1, weight: .1, sharpness: 1, glow: 1, turbulence: .8 },
               colors: { body: 0x58b8ff, dark: 0x140c3c, edge: 0x8a7cff, core: 0xf4f8ff, floor: 0x4a6cff } },
  crystal:   { traits: { solidity: .95, fluidity: .05, energy: .3, weight: .45, sharpness: .95, glow: .65, turbulence: .2 },
               colors: { body: 0xb496f0, dark: 0x46406e, edge: 0xa0e1ff, core: 0xeaf8ff, floor: 0x6e9be6 } },
  light:     { traits: { solidity: 0, fluidity: 0, energy: 1, weight: .15, sharpness: .85, glow: 1, turbulence: .2 },
               colors: { body: 0x3fece7, dark: 0x14061e, edge: 0xc5f6ff, core: 0xfff2fc, floor: 0x287a86 } },
  poison:    { traits: { solidity: 0, fluidity: .8, energy: .1, weight: -.3, sharpness: .2, glow: .4, turbulence: .85 },
               colors: { body: 0xa8e62a, dark: 0x1c0a30, edge: 0xc8f55a, core: 0xefffb0, floor: 0x6aa81e } },
  shadow:    { traits: { solidity: .1, fluidity: .55, energy: .55, weight: -.6, sharpness: .6, glow: .2, turbulence: .95 },
               colors: { body: 0x6a2fa8, dark: 0x07040e, edge: 0xb45cff, core: 0xdcb8ff, floor: 0x4c1e86 } },
};

// ---- 刀路: base/tip 关键帧 ----------------------------------------------
// keys: [{base:[x,y,z], tip:[x,y,z]}] 等距分布于路径分数 u, Catmull-Rom 平滑。
function catmull(p0, p1, p2, p3, u) {
  const u2 = u * u, u3 = u2 * u;
  return [0, 1, 2].map(i => 0.5 * ((2 * p1[i]) + (-p0[i] + p2[i]) * u +
    (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * u2 +
    (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * u3));
}
export function sampleBladePath(keys, u) {
  const n = keys.length;
  const x = clamp01(u) * (n - 1);
  const i = Math.min(n - 2, Math.floor(x)), f = x - i;
  const at = j => keys[clamp(j, 0, n - 1)];
  return {
    base: catmull(at(i - 1).base, at(i).base, at(i + 1).base, at(i + 2).base, f),
    tip: catmull(at(i - 1).tip, at(i).tip, at(i + 1).tip, at(i + 2).tip, f),
  };
}
export function bladePathMetrics(keys, samples = 64) {
  let arc = 0, lenSum = 0, prev = null;
  for (let i = 0; i <= samples; i++) {
    const { base, tip } = sampleBladePath(keys, i / samples);
    const mid = base.map((b, k) => (b + tip[k]) / 2);
    if (prev) arc += Math.hypot(...mid.map((m, k) => m - prev[k]));
    prev = mid;
    lenSum += Math.hypot(...tip.map((t, k) => t - base[k]));
  }
  return { arc, meanBlade: lenSum / (samples + 1) };
}
// 扫掠面宽度剖面: 尖尾、收腰、重头 (u 路径分数)。
export function slashProfile(u) {
  u = clamp01(u);
  return smooth(0, 0.22, u) * (0.6 + 0.4 * smooth(0.5, 0.85, u)) *
    (1 - 0.30 * Math.exp(-(((u - 0.45) / 0.14) ** 2)));
}
// 细长约束: 斩击长宽比下限, 防短路径出胖团。arc 已走弧长(刀长单位)。
export function slashSlender(arcTravelled) {
  const x = Math.max(0, arcTravelled) / 3.3;
  return x / Math.pow(1 + x ** 4, 0.25);
}
// 扫掠带几何数据 (纯数组, 引擎无关): uv.x=u, uv.y=v(0 柄 1 尖)。
export function sweptRibbonData(keys, { segU = 96, segV = 12, width = 1 } = {}) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= segU; i++) {
    const u = i / segU;
    const { base, tip } = sampleBladePath(keys, u);
    const prof = slashProfile(u) * width;
    for (let j = 0; j <= segV; j++) {
      const v = j / segV;
      // v 映射到 base->tip, 剖面以中线为轴缩放宽度
      const vv = 0.5 + (v - 0.5) * prof;
      pos.push(...base.map((b, k) => b + (tip[k] - b) * vv));
      uv.push(u, v);
      if (i < segU && j < segV) {
        const a = i * (segV + 1) + j, b = a + segV + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  return { positions: pos, uvs: uv, indices: idx };
}

// 路径预设: 三角函数生成关键帧 (原创参数化, 非源仓数据)。
export function slashPathPreset(name, { radius = 1.6, blade = 1.5, height = 1.1 } = {}) {
  const keys = [], N = 13;
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);
    let base, tip;
    if (name === 'spin') {
      const a = Math.PI * (0.9 - 2.2 * u);
      base = [Math.cos(a) * radius * 0.35, height * (0.75 + 0.5 * u), Math.sin(a) * radius * 0.35];
      tip = [Math.cos(a) * (radius * 0.35 + blade), height * (0.8 + 0.55 * u), Math.sin(a) * (radius * 0.35 + blade)];
    } else if (name === 'rising') {
      const a = Math.PI * (0.75 - 1.1 * u);
      base = [Math.cos(a) * radius * 0.4, height * (0.25 + 1.5 * u), Math.sin(a) * radius * 0.4 - 0.4];
      tip = [Math.cos(a) * (radius * 0.4 + blade * 0.8), height * (0.35 + 1.9 * u), Math.sin(a) * (radius * 0.4 + blade * 0.8) - 0.4];
    } else if (name === 'overhead') {
      const a = Math.PI * (0.5 - 1.15 * u);
      base = [0.25 * Math.cos(a), height * 0.8 + Math.max(0, Math.sin(a)) * blade * 0.55, -0.3 - Math.cos(a) * 0.5];
      tip = [0.25 * Math.cos(a), Math.max(0.25, height * 0.8 + Math.sin(a) * blade * 1.1), -0.3 - Math.cos(a) * (0.5 + blade * 0.75)];
    } else { // sweep 正面横扫: 扫掠面朝向默认相机 (边缘视角滚向相机原则)
      const a = Math.PI * (0.88 - 1.05 * u);
      const tilt = 0.45; // 扫掠面倾斜, 保留纵深
      base = [Math.cos(a) * radius * 0.42,
        height + Math.sin(a) * radius * 0.42,
        Math.sin(a) * radius * 0.42 * tilt - 0.3];
      tip = [Math.cos(a) * (radius * 0.42 + blade),
        height + Math.sin(a) * (radius * 0.42 + blade),
        Math.sin(a) * (radius * 0.42 + blade) * tilt - 0.3];
    }
    keys.push({ base, tip });
  }
  return keys;
}

// ---- 定向破碎波 ----------------------------------------------------------
// 身体在路径分数 u、横向位置 h 处开始破碎的时刻: 尾->头波 + 横向错峰。
export function breakupDeath(u, h, look) {
  return look.breakStart + look.breakSpan * clamp01(u) + 0.07 * clamp01(h);
}
export function slashDecay(t, u, look, h = 0) {
  return sat((t - breakupDeath(u, h, look)) / 0.40);
}
// 挥砍头进度: 先快后慢 (刃口速度前段最高)。
export function slashHead(t, swing = 0.34) {
  const u = clamp01(t / Math.max(0.01, swing));
  return 1 - (1 - u) ** 2.2;
}

// ---- 松散件解析飞行 ------------------------------------------------------
// 阻尼+重力+侧向卷曲闭式解: p(t) 纯函数, scrub 安全。
export function flyPiece(p0, v0, age, look, seed = 0, bladeLen = 1) {
  const k = Math.max(0.2, look.drag);
  const e = Math.exp(-k * age), s = (1 - e) / k;
  const ph = ((seed * 2654435761) % 6283) / 1000;
  const curlAmp = look.curl * Math.min(age, 0.6) * 0.22 * bladeLen;
  const p = [
    p0[0] + v0[0] * s * bladeLen + Math.sin(age * 9 + ph) * curlAmp,
    Math.max(0.03, p0[1] + (v0[1] * s - look.gravity * (age - s) / k) * bladeLen),
    p0[2] + v0[2] * s * bladeLen + Math.cos(age * 9 + ph) * curlAmp,
  ];
  const v = [
    v0[0] * e * bladeLen,
    (v0[1] * e - look.gravity * (1 - e) / k) * bladeLen,
    v0[2] * e * bladeLen,
  ];
  return { p, v };
}

// ---- 双背景 alpha 提取 (flipbook 导出) -----------------------------------
// 同帧渲于黑底 cBlack 与灰底 cGrey(灰度 g): 差分给出背景透过率,
// 一条规则同时得到玻璃/烟/纯光的正确透明度。返回预乘色 + alpha。
export function alphaFromDualBackground(cBlack, cGrey, grey = 0.25) {
  // c = premult + (1-a)*bg => cGrey-cBlack = (1-a)*grey
  const diff = [0, 1, 2].map(i => cGrey[i] - cBlack[i]);
  const trans = clamp01((diff[0] + diff[1] + diff[2]) / 3 / Math.max(1e-6, grey));
  return { premult: [...cBlack], alpha: 1 - trans };
}
export function flipbookMeta({ cols = 8, rows = 4, fps = 30, cell = [384, 256],
  sizeMetres = 3.2, hitSeconds = 0.15, frames = null } = {}) {
  const n = frames ?? cols * rows;
  return {
    grid: [cols, rows], frames: n, fps, cell,
    sheet: [cols * cell[0], rows * cell[1]],
    sizeMetres, hitSeconds,
    duration: n / fps,
    blend: 'premultiplied (One, OneMinusSrcAlpha)',
  };
}

// ---- 特效帧检查 (check 故障类) -------------------------------------------
// frames: [{meanLum, whiteFrac, edgeTouch, subjectVisible}] 时间序列。
export function checkSlashFrames(frames, { peakIdx = null } = {}) {
  const faults = [];
  if (!frames.length) return { ok: false, faults: ['no-frames'] };
  const peak = peakIdx ?? frames.reduce((m, f, i) =>
    f.meanLum > frames[m].meanLum ? i : m, 0);
  frames.forEach((f, i) => {
    if (f.meanLum < 0.5 && i <= peak) faults.push(`empty-moment@${i}`);
    if (f.edgeTouch) faults.push(`cut-off@${i}`);
    if (f.whiteFrac > 0.025) faults.push(`burnt-white@${i}`);
    if (f.subjectVisible === false && i <= peak) faults.push(`subject-hidden@${i}`);
  });
  for (let i = peak + 2; i < frames.length; i++)
    if (frames[i].meanLum > frames[i - 1].meanLum * 1.15 + 1)
      faults.push(`brightness-return@${i}`);
  const tail = frames.slice(-3);
  if (tail.length === 3 &&
      Math.abs(tail[2].meanLum - tail[0].meanLum) < 0.3 && tail[2].meanLum > 2)
    faults.push('still-end');
  return { ok: faults.length === 0, faults, peakIdx: peak };
}

// ---- Three.js 参考实现 ---------------------------------------------------
const NOISE_GLSL = `
float hash21(vec2 p){ p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23);
  return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1,0)), f.x),
             mix(hash21(i + vec2(0,1)), hash21(i + vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++){ s += a * vnoise(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return s; }`;

export function makeSlashFx(THREE, opts = {}) {
  const preset = SLASH_ELEMENT_PRESETS[opts.element] || SLASH_ELEMENT_PRESETS.fire;
  const traits = { ...preset.traits, ...(opts.traits || {}) };
  const colors = { ...preset.colors, ...(opts.colors || {}) };
  const look = deriveSlashLook(traits);
  const keys = opts.keys || slashPathPreset(opts.path || 'sweep', opts);
  const swing = opts.swing ?? 0.34, life = opts.life ?? 1.10;
  const hit = opts.hit ?? 0.45;
  const group = new THREE.Group();
  group.name = 'slash-fx';

  // 扫掠带主体
  const data = sweptRibbonData(keys, { segU: 110, segV: 14 });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(data.uvs, 2));
  geo.setIndex(data.indices);
  const C = h => new THREE.Color(h);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uT: { value: 0 }, uHead: { value: 0 },
      uLook: { value: new THREE.Vector4(look.facets, look.sheet, look.lines, look.burn) },
      uBolts: { value: look.bolts }, uEdges: { value: look.edges },
      uBreak: { value: new THREE.Vector2(look.breakStart, look.breakSpan) },
      uTurb: { value: traits.turbulence }, uSharp: { value: traits.sharpness },
      uGlow: { value: traits.glow }, uEmission: { value: look.emission },
      uBody: { value: C(colors.body) }, uDark: { value: C(colors.dark) },
      uEdge: { value: C(colors.edge) }, uCore: { value: C(colors.core) },
    },
    vertexShader: `varying vec2 vUv;
      void main(){ vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uT, uHead, uBolts, uEdges, uTurb, uSharp, uGlow, uEmission;
      uniform vec4 uLook; uniform vec2 uBreak;
      uniform vec3 uBody, uDark, uEdge, uCore;
      ${NOISE_GLSL}
      void main(){
        float u = vUv.x, v = vUv.y;
        if (u > uHead) discard;
        // 定向破碎波: 尾->头 + 横向错峰, 噪声侵蚀阈值随龄推进
        float death = uBreak.x + uBreak.y * u + 0.07 * v;
        float decay = clamp((uT - death) / 0.40, 0.0, 1.0);
        float ero = fbm(vec2(u * 26.0, v * 7.0));
        if (ero < decay * 1.15 - 0.08) discard;
        float tail = pow(u / max(uHead, 0.001), 1.8);
        float vEdge = smoothstep(0.0, 0.22, v) * (1.0 - smoothstep(0.78, 1.0, v));
        vec3 col = uDark; float alpha = 0.0;
        // sheet: 沿流向条纹液面
        float streak = fbm(vec2(u * 9.0 - uT * 1.6, v * 16.0));
        float sheetA = uLook.y * vEdge * (0.35 + 0.65 * streak);
        col += mix(uDark, uBody, 0.35 + 0.65 * streak) * sheetA * 1.6;
        alpha += sheetA;
        // facets: 分面玻璃, 格内平色 + 格边亮线
        vec2 cell = vec2(u * 34.0, v * 6.0) + vec2(vnoise(vec2(u*7.0,v*3.0)), vnoise(vec2(u*5.0+9.0,v*4.0))) * 1.4;
        vec2 cid = floor(cell); vec2 cf = fract(cell);
        float fh = hash21(cid);
        float fedge = smoothstep(0.0, 0.14, min(min(cf.x, 1.0 - cf.x), min(cf.y, 1.0 - cf.y)));
        float facetA = uLook.x * vEdge;
        col += mix(uDark, uBody, 0.25 + 0.75 * fh) * facetA * (0.4 + 0.9 * fedge);
        col += uEdge * facetA * (1.0 - fedge) * uEdges * 1.4;
        alpha += facetA * (0.55 + 0.45 * fedge);
        // lines / bolts: 光线束, bolts 时锯齿偏移分叉
        float jag = uBolts * (vnoise(vec2(u * 46.0, 3.7)) - 0.5) * 0.42;
        float lineBand = 0.0;
        for (int i = 0; i < 5; i++){
          float c = 0.18 + 0.16 * float(i) + jag * (0.4 + 0.15 * float(i));
          lineBand += exp(-pow((v - c) / 0.035, 2.0));
        }
        float lineA = uLook.z * clamp(lineBand, 0.0, 1.2);
        col += mix(uBody, uCore, 0.55) * lineA * 1.5;
        alpha += lineA * 0.8;
        // burn: 火舌侵蚀 + 温度色阶 (暗->体->芯)
        float tongue = fbm(vec2(u * 14.0, v * 5.0 - uT * 2.4));
        float burnA = uLook.w * vEdge * smoothstep(0.25, 0.75, tongue + v * 0.35);
        vec3 temp = mix(uDark, uBody, smoothstep(0.2, 0.65, tongue));
        temp = mix(temp, uCore, smoothstep(0.72, 0.95, tongue) * 0.8);
        col += temp * burnA * 2.0;
        alpha += burnA;
        // 刃口亮线 (v 近尖 + head 处)
        float blade = smoothstep(0.86, 1.0, v) * uEdges;
        col += uEdge * blade * 0.9; alpha += blade * 0.5;
        float headGlow = smoothstep(0.9, 1.0, u / max(uHead, 0.001));
        col += uCore * headGlow * 0.7;
        alpha *= (0.25 + 0.75 * tail) * (1.0 - decay * 0.55);
        gl_FragColor = vec4(col * uEmission * (0.55 + 0.45 * uGlow), clamp(alpha, 0.0, 1.0));
      }`,
  });
  const ribbon = new THREE.Mesh(geo, mat);
  ribbon.name = 'slash-ribbon'; ribbon.renderOrder = 9;
  group.add(ribbon);

  // 松散件: 碎片/火花/液滴, 解析飞行 (种子确定性)
  const pieceCount = Math.round(260 * Math.max(look.shards, look.sparks, look.droplets, 0.15));
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(pieceCount * 3);
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({
    color: colors.edge, size: 0.032, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  });
  const points = new THREE.Points(pGeo, pMat);
  points.name = 'slash-pieces'; points.renderOrder = 10;
  group.add(points);
  const seeds = Array.from({ length: pieceCount }, (_, i) => {
    const r = n => ((i * 2654435761 + n * 40503) % 10000) / 10000;
    return { u: r(1), v: 0.35 + 0.65 * r(2), sp: 0.5 + r(3), ph: r(4) * 6.283 };
  });

  // 地面光池
  const poolMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uA: { value: 0 }, uColor: { value: C(colors.floor) },
      uSwirl: { value: look.swirl }, uT: { value: 0 } },
    vertexShader: `varying vec2 vP; void main(){ vP = position.xy;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vP; uniform float uA, uSwirl, uT; uniform vec3 uColor;
      void main(){ float r = length(vP);
        float sw = 0.75 + 0.25 * sin(atan(vP.y, vP.x) * 5.0 + r * 9.0 - uT * 3.0);
        float a = uA * smoothstep(1.0, 0.1, r) * mix(1.0, sw, uSwirl);
        gl_FragColor = vec4(uColor, a * 0.55); }`,
  });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(2.3, 48), poolMat);
  pool.rotation.x = -Math.PI / 2; pool.position.y = 0.02;
  pool.name = 'slash-pool'; pool.renderOrder = 7;
  group.add(pool);

  // 命中闪光
  const hitPos = sampleBladePath(keys, hit);
  const flashMat = new THREE.SpriteMaterial({
    color: colors.core, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const flash = new THREE.Sprite(flashMat);
  flash.position.set(...hitPos.tip.map((t, k) => (t + hitPos.base[k]) / 2));
  flash.name = 'slash-flash'; flash.renderOrder = 11;
  group.add(flash);

  const update = t => {
    const head = slashHead(t, swing);
    mat.uniforms.uT.value = t;
    mat.uniforms.uHead.value = head;
    const alive = t >= 0 && t <= life;
    group.visible = alive;
    // 松散件: 出生时刻 = 刃到达其 u 的时刻 (head 反解近似 u*swing)
    for (let i = 0; i < pieceCount; i++) {
      const sd = seeds[i];
      const birth = sd.u * swing * 0.9;
      const age = t - birth;
      if (age < 0 || age > 0.9) { pPos.set([0, -10, 0], i * 3); continue; }
      const at = sampleBladePath(keys, sd.u);
      const p0 = at.base.map((b, k) => b + (at.tip[k] - b) * sd.v);
      const tang = sampleBladePath(keys, Math.min(1, sd.u + 0.02));
      const dir = tang.tip.map((x, k) => x - at.tip[k]);
      const dl = Math.hypot(...dir) || 1;
      const v0 = dir.map(d => d / dl * sd.sp * look.spread * 1.6);
      v0[1] += 0.35 * sd.sp;
      const { p } = flyPiece(p0, v0, age, look, i + 1, 1);
      pPos.set(p, i * 3);
    }
    pGeo.attributes.position.needsUpdate = true;
    pMat.opacity = 0.55 * clamp01(1 - Math.max(0, t - swing) / (life - swing));
    poolMat.uniforms.uT.value = t;
    poolMat.uniforms.uA.value = look.pool * clamp01(t / swing) *
      clamp01(1 - Math.max(0, t - swing * 1.6) / (life - swing * 1.6)) * 0.8;
    const hitT = hit * swing;
    const fa = Math.exp(-(((t - hitT) / 0.09) ** 2)) * look.flash;
    flashMat.opacity = fa;
    const fs = 0.6 + 2.2 * clamp01((t - hitT) / 0.25 + 0.3);
    flash.scale.set(fs, fs, 1);
    return { head, look, alive };
  };
  update(0);
  return { group, update, look, traits, keys, swing, life, hit };
}
