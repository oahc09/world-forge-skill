// detail/stained-glass @approx PARTIAL
// 彩绘玻璃光传输纯核: 光视角双层染色(孔径墙 shell × 室内遮挡
// inside)、Voronoi 铅条片场、按铅条切体(三角归片/顶点分裂/
// 并查集片分量)、逐片装配编排(鼻先序/熔铅热)、动物投彩
// 球极投影幻灯、体积步进分账、静/动缓存失效账。
// 2026-12-23 吸收 iamtechartist/threejs-stained-glass-animals
// (MIT, fdc8928) 机制思想后原创实现: 只读未运行外部代码,
// 未复制代码/资产/常量; 动物与石件为 Tripo/Blender 资产,
// 本核只做机制不含资产。规格 spec/stained-glass-mechanisms.md。
// 参数卫生: 域外/非有限抛错明错, 不静默钳制。

const fin = (v, name) => {
  if (typeof v !== 'number' || !Number.isFinite(v))
    throw new RangeError(`stained-glass: ${name} must be finite, got ${v}`);
  return v;
};
const pos = (v, name) => { fin(v, name); if (v <= 0) throw new RangeError(`stained-glass: ${name} must be > 0, got ${v}`); return v; };
const rgb = (c, name) => {
  if (!Array.isArray(c) || c.length !== 3) throw new TypeError(`stained-glass: ${name} must be [r,g,b]`);
  c.forEach((v, i) => { fin(v, `${name}[${i}]`); if (v < 0) throw new RangeError(`stained-glass: ${name}[${i}] must be >= 0`); });
  return c;
};
const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
// 确定性哈希: 整数种子 -> [0,1), 同种子同值(逐片随机不靠 RNG 顺序)
export function paneHash(seed, salt = 0) {
  fin(seed, 'seed'); fin(salt, 'salt');
  let h = (Math.imul(seed | 0, 2654435761) ^ Math.imul((salt | 0) + 1, 40503)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

// ---- 1. 光视角双层染色光传输 ----
// 原理: 方向光先穿孔径墙(玫瑰窗/侧窗), 到达点的入射色 =
// shell(墙在光视角下的像, 石黑/玻璃染色/洞白) × inside(室内
// 遮挡者在光视角下的像: 石黑/玻璃染色) × 光色。遮挡判定带
// depth bias: 接收点须严格位于遮挡者之后才吃染色, 与遮挡者
// 同深(自身表面)判受光, 防自阴影 acne。软度: 离孔径墙越远
// shell 采样 mip 越高(有限太阳角径的半影展宽代理), 线性带
// [lodNear, lodFar] 由调用方标定, 非定数。
export function shellLod(distBehindWall, { lodNear = 0.8, lodPerMeter = 0.14, lodMax = 4.2 } = {}) {
  fin(distBehindWall, 'distBehindWall'); fin(lodNear, 'lodNear');
  pos(lodPerMeter, 'lodPerMeter'); pos(lodMax, 'lodMax');
  if (lodMax < lodNear) throw new RangeError('stained-glass: lodMax < lodNear');
  return Math.min(lodMax, Math.max(lodNear, lodNear + lodPerMeter * Math.max(0, distBehindWall)));
}
// 单 tap: receiverZ/occluderZ 为光视角归一深度(越大越远离光源)
export function occluderTint(receiverZ, occluderZ, tint, bias = 0.0016) {
  fin(receiverZ, 'receiverZ'); fin(occluderZ, 'occluderZ'); rgb(tint, 'tint'); pos(bias, 'bias');
  return receiverZ > occluderZ + bias ? [...tint] : [1, 1, 1];
}
// 多 tap 平均(PCF 式软边): taps=[{receiverZ, occluderZ, tint}]
export function occluderTintPcf(taps, bias = 0.0016) {
  if (!Array.isArray(taps) || taps.length === 0) throw new TypeError('stained-glass: taps must be non-empty array');
  const s = [0, 0, 0];
  for (const t of taps) { const c = occluderTint(t.receiverZ, t.occluderZ, t.tint, bias); for (let k = 0; k < 3; k++) s[k] += c[k]; }
  return s.map(v => v / taps.length);
}
// 双层合成: 入射 = 光色 × shell × inside。分量乘积保证任一层
// 黑(石)即断光、玻璃层只染色不增能(tint 分量须 <=1 才守恒,
// 超 1 显式报错不静默钳, 增益应进光色账)。
export function stainedIncident(lightColor, shell, inside) {
  rgb(lightColor, 'lightColor'); rgb(shell, 'shell'); rgb(inside, 'inside');
  for (const [c, n] of [[shell, 'shell'], [inside, 'inside']])
    c.forEach((v, i) => { if (v > 1) throw new RangeError(`stained-glass: ${n}[${i}] > 1 breaks tint energy account`); });
  return [0, 1, 2].map(k => lightColor[k] * shell[k] * inside[k]);
}
// 玻璃体自身染色账: 透射 tint = 底色^gamma × gain 钳到 1,
// 铅条处乘 (1-leadBlock)。gamma<1 提亮深色玻璃(透射比反射亮)。
export function glassTint(base, leadMask, { gamma = 0.75, gain = 1.15, leadBlock = 0.85 } = {}) {
  rgb(base, 'base'); fin(leadMask, 'leadMask'); pos(gamma, 'gamma'); pos(gain, 'gain'); fin(leadBlock, 'leadBlock');
  if (leadMask < 0 || leadMask > 1) throw new RangeError('stained-glass: leadMask outside [0,1]');
  if (leadBlock < 0 || leadBlock > 1) throw new RangeError('stained-glass: leadBlock outside [0,1]');
  const f = 1 - leadBlock * leadMask;
  return base.map(c => Math.min(1, Math.pow(c, gamma) * gain) * f);
}

// ---- 2. Voronoi 铅条片场 ----
// 周期 Voronoi: 每格一种子点(哈希抖动), F2-F1 为到铅条的
// 距离代理; leadMask = 1 - smoothstep(w0, w1, F2-F1), 缝心 1。
// 逐片随机(倾斜/色深/条纹角)由片 id 哈希派生, 与采样顺序
// 无关。cells 为每边格数; 坐标 u,v 以格为单位, 周期环绕。
export function paneField(u, v, { cells = 7, leadW0 = 0.05, leadW1 = 0.14, seed = 11 } = {}) {
  fin(u, 'u'); fin(v, 'v');
  if (!Number.isInteger(cells) || cells < 1) throw new RangeError('stained-glass: cells must be positive integer');
  fin(leadW0, 'leadW0'); pos(leadW1, 'leadW1');
  if (leadW1 <= leadW0) throw new RangeError('stained-glass: leadW1 must be > leadW0');
  const iu = Math.floor(u), iv = Math.floor(v);
  let f1 = Infinity, f2 = Infinity, best = null;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ((iu + i) % cells + cells) % cells, cy = ((iv + j) % cells + cells) % cells;
    const id = cy * cells + cx;
    const px = iu + i + 0.12 + 0.76 * paneHash(id + seed * 131, 1);
    const py = iv + j + 0.12 + 0.76 * paneHash(id + seed * 131, 2);
    const d = Math.hypot(px - u, py - v);
    if (d < f1) { f2 = f1; f1 = d; best = id; } else if (d < f2) f2 = d;
  }
  const gap = f2 - f1;
  const leadMask = 1 - smooth((gap - leadW0) / (leadW1 - leadW0));
  return {
    paneId: best, f1, f2, gap, leadMask,
    tilt: [paneHash(best + seed * 131, 3) - 0.5, paneHash(best + seed * 131, 4) - 0.5, paneHash(best + seed * 131, 5) - 0.5],
    depth: 0.12 + 0.88 * Math.pow(paneHash(best + seed * 131, 6), 1.6),
    streakAngle: paneHash(best + seed * 131, 7) * Math.PI * 2,
  };
}
// 铅条占幅审计: 网格采样 leadMask 均值(铅条面积分数代理)
export function leadFraction({ cells = 7, samples = 128, ...opt } = {}) {
  if (!Number.isInteger(samples) || samples < 8) throw new RangeError('stained-glass: samples must be integer >= 8');
  let s = 0;
  for (let y = 0; y < samples; y++) for (let x = 0; x < samples; x++)
    s += paneField((x + 0.5) / samples * cells, (y + 0.5) / samples * cells, { cells, ...opt }).leadMask;
  return s / (samples * samples);
}

// ---- 3. 按铅条切体 ----
// 三角形按质心 UV 的片 id 归片; 顶点按 (原顶点, 片 id) 分裂
// (缝上点双份, 片才能独立飞); 并查集合并同片连通分量;
// 每分量出质心/平均法线/三随机/序坐标(沿 orderAxis 归一,
// 鼻端=1 先装)。positions/uvs/normals 为逐顶点数组, index 三角表,
// paneIdAt(u,v)->整数片 id 由调用方注入(纹理或 paneField)。
export function cutBodyIntoPanes({ positions, uvs, normals, index, paneIdAt, orderAxis = 0 }) {
  if (!Array.isArray(positions) || !Array.isArray(uvs) || !Array.isArray(index))
    throw new TypeError('stained-glass: positions/uvs/index must be arrays');
  if (typeof paneIdAt !== 'function') throw new TypeError('stained-glass: paneIdAt must be function');
  if (index.length % 3 !== 0) throw new RangeError('stained-glass: index length must be multiple of 3');
  if (![0, 1, 2].includes(orderAxis)) throw new RangeError('stained-glass: orderAxis must be 0/1/2');
  const from = [], seen = new Map(), up = [], outIndex = new Array(index.length);
  const root = a => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let t = 0; t < index.length / 3; t++) {
    const tri = [index[t * 3], index[t * 3 + 1], index[t * 3 + 2]];
    let u = 0, v = 0;
    for (const o of tri) {
      if (!positions[o] || !uvs[o]) throw new RangeError(`stained-glass: vertex ${o} missing position/uv`);
      u += uvs[o][0] / 3; v += uvs[o][1] / 3;
    }
    const id = paneIdAt(u, v);
    if (!Number.isInteger(id) || id < 0) throw new RangeError(`stained-glass: paneIdAt returned ${id}`);
    tri.forEach((o, k) => {
      const key = o + ':' + id;
      let n = seen.get(key);
      if (n === undefined) { n = from.length; from.push(o); up.push(n); seen.set(key, n); }
      outIndex[t * 3 + k] = n;
    });
    const r = root(outIndex[t * 3]);
    up[root(outIndex[t * 3 + 1])] = r; up[root(outIndex[t * 3 + 2])] = r;
  }
  let lo = Infinity, hi = -Infinity;
  for (const p of positions) { lo = Math.min(lo, p[orderAxis]); hi = Math.max(hi, p[orderAxis]); }
  const span = hi - lo || 1;
  const comp = new Map();
  from.forEach((o, i) => {
    const r = root(i);
    let s = comp.get(r);
    if (!s) comp.set(r, s = { c: [0, 0, 0], n: [0, 0, 0], count: 0, order: comp.size });
    for (let k = 0; k < 3; k++) { s.c[k] += positions[o][k]; s.n[k] += normals?.[o]?.[k] ?? 0; }
    s.count++;
  });
  const panes = [...comp.values()].map(s => {
    const c = s.c.map(v => v / s.count);
    const nl = Math.hypot(...s.n) || 1;
    return {
      centroid: c, normal: s.n.map(v => v / nl), vertexCount: s.count,
      randoms: [paneHash(s.order + 1, 11), paneHash(s.order + 1, 12), paneHash(s.order + 1, 13)],
      orderCoord: (hi - c[orderAxis]) / span, // 0=鼻端(轴最大值侧)先装, 1=尾端
    };
  });
  return { vertexFrom: from, index: outIndex, panes, triangleCount: index.length / 3 };
}

// ---- 4. 逐片装配编排 ----
// 每片释放时刻 = base + spread*orderCoord + jitter*random,
// 时长 dur; k=smoothstep 进度; 位置 home->body 直线 + 垂直
// 弧 bulge*sin(pi k)(中途离面); 热: 落座瞬间峰值后指数冷却
// (熔铅), loose 阶段透光增益。纯函数 renderAt(t) 口径:
// 同 t 同结果, 可乱序求值。goes=true 为反向(回窗): k 取反,
// 释放序仍鼻先(orderCoord 小者先走)。
export function paneAssembly(pane, t, { base = 0.04, spread = 0.78, jitter = 0.2, durBase = 0.58, durSpread = 0.34, goes = false } = {}) {
  if (!pane || !Array.isArray(pane.randoms)) throw new TypeError('stained-glass: pane.randoms required');
  fin(t, 't'); fin(pane.orderCoord, 'pane.orderCoord');
  const rel = base + spread * pane.orderCoord + jitter * pane.randoms[0];
  const dur = durBase + durSpread * pane.randoms[1];
  pos(dur, 'dur');
  let q = clamp01((t - rel) / dur);
  if (goes) q = 1 - q;
  const k = smooth(q);
  const sinceSet = goes ? -Infinity : t - rel - dur;
  const heat = goes
    ? smooth((t - rel + 0.2) / 0.2) * k
    : q < 1 ? smooth((q - 0.75) / 0.25) : Math.exp(-1.7 * Math.max(0, sinceSet));
  return { release: rel, duration: dur, q, k, loose: 1 - k, heat, bulge: Math.sin(Math.PI * k) };
}
export function paneFlightPos(home, body, bulgeDir, bulgeAmp, asm) {
  for (const [p, n] of [[home, 'home'], [body, 'body'], [bulgeDir, 'bulgeDir']])
    if (!Array.isArray(p) || p.length !== 3) throw new TypeError(`stained-glass: ${n} must be [x,y,z]`);
  fin(bulgeAmp, 'bulgeAmp');
  return [0, 1, 2].map(i => home[i] + (body[i] - home[i]) * asm.k + bulgeDir[i] * bulgeAmp * asm.bulge);
}

// ---- 5. 动物投彩幻灯 ----
// 玻璃体把自身片色投到近处地面/墙: 方向球极投影到幻灯图
// (正下中心、无缝、近地拉伸自然), 分母钳制防天顶奇点;
// 衰减 (1-q)^2, q=(r/reach)^2; LOD 随距离增(投影像软化)。
// dir 为接收点相对动物中心的方向(未归一可), facingYaw 旋转
// 幻灯随身体朝向。返回 uv 与权重账, 采样由宿主做。
export function castSlide(dir, dist, reach, { facingYaw = 0, scale = 0.62, denomMin = 0.14 } = {}) {
  if (!Array.isArray(dir) || dir.length !== 3) throw new TypeError('stained-glass: dir must be [x,y,z]');
  dir.forEach((v, i) => fin(v, `dir[${i}]`));
  pos(dist, 'dist'); pos(reach, 'reach'); fin(facingYaw, 'facingYaw'); pos(scale, 'scale'); pos(denomMin, 'denomMin');
  const l = Math.hypot(...dir);
  if (l === 0) throw new RangeError('stained-glass: dir must be non-zero');
  let [x, y, z] = dir.map(v => v / l);
  const c = Math.cos(facingYaw), s = Math.sin(facingYaw);
  [x, z] = [x * c - z * s, x * s + z * c];
  const denom = Math.max(1 - y, denomMin);
  const uv = [x / denom * scale + 0.5, z / denom * scale + 0.5];
  const q = (dist / reach) ** 2;
  const fall = q >= 1 ? 0 : (1 - q) ** 2;
  return { uv, fall, lod: 0.7 + 0.32 * dist, clamped: 1 - y < denomMin };
}
// 平光与幻灯混合: slideWeight=0 纯平光(远/无幻灯), 1 纯投彩
export function castMix(plain, slide, slideWeight) {
  rgb(plain, 'plain'); rgb(slide, 'slide'); fin(slideWeight, 'slideWeight');
  if (slideWeight < 0 || slideWeight > 1) throw new RangeError('stained-glass: slideWeight outside [0,1]');
  return [0, 1, 2].map(k => plain[k] + (slide[k] - plain[k]) * slideWeight);
}

// ---- 6. 体积步进分账 ----
// 非均匀步: 边界 t(u)=t0+(far-t0)*u^1.5, 近处密远处疏;
// 每步透射 st=exp(-density*dt), 内散射 += T*(1-st)*L*phase。
// HG 相函数 g 前向散射; 钳制防正对光源爆值。审计: T 单调
// 降、总散射有界、步长单调增。
export function hgPhase(cosTheta, g = 0.5, cap = 0.5) {
  fin(cosTheta, 'cosTheta'); fin(g, 'g'); pos(cap, 'cap');
  if (g <= -1 || g >= 1) throw new RangeError('stained-glass: g outside (-1,1)');
  if (cosTheta < -1 || cosTheta > 1) throw new RangeError('stained-glass: cosTheta outside [-1,1]');
  const denom = Math.pow(1 + g * g - 2 * g * cosTheta, 1.5);
  return Math.min((1 - g * g) / denom * 0.25, cap);
}
export function volumeMarch({ steps = 22, t0 = 0.3, far, density, lightAt }) {
  if (!Number.isInteger(steps) || steps < 1) throw new RangeError('stained-glass: steps must be positive integer');
  fin(t0, 't0'); pos(far, 'far');
  if (far <= t0) throw new RangeError('stained-glass: far must be > t0');
  if (typeof density !== 'function' || typeof lightAt !== 'function')
    throw new TypeError('stained-glass: density/lightAt must be functions');
  let T = 1; const S = [0, 0, 0]; const bounds = [];
  const edge = u => t0 + (far - t0) * Math.pow(u, 1.5);
  for (let i = 0; i < steps; i++) {
    const a0 = edge(i / steps), a1 = edge((i + 1) / steps), dt = a1 - a0, tm = (a0 + a1) / 2;
    bounds.push(dt);
    const d = density(tm); fin(d, 'density(tm)');
    if (d < 0) throw new RangeError('stained-glass: density must be >= 0');
    const L = lightAt(tm); rgb(L, 'lightAt(tm)');
    const st = Math.exp(-d * dt);
    for (let k = 0; k < 3; k++) S[k] += T * (1 - st) * L[k];
    T *= st;
  }
  return { scatter: S, transmittance: T, stepSizes: bounds };
}

// ---- 7. 静/动光图缓存账 ----
// inside 光图: 静物层渲染一次缓存, 每帧拷贝静层再叠动层;
// 静物变更须显式 invalidate, 否则染色过期(账本记 redraws
// 与 stale 风险)。状态机纯核, 宿主执行拷贝/绘制。
export function createLightCache() {
  return { stillValid: false, stillDraws: 0, movingDraws: 0, copies: 0 };
}
export function lightCacheFrame(cache, { stillChanged = false } = {}) {
  if (!cache || typeof cache !== 'object') throw new TypeError('stained-glass: cache required');
  const ops = [];
  if (stillChanged) cache.stillValid = false;
  if (!cache.stillValid) { ops.push('draw-still'); cache.stillDraws++; cache.stillValid = true; }
  ops.push('copy-still'); cache.copies++;
  ops.push('draw-moving'); cache.movingDraws++;
  return ops;
}
export function lightCacheInvalidate(cache) {
  if (!cache || typeof cache !== 'object') throw new TypeError('stained-glass: cache required');
  cache.stillValid = false;
}
