// detail/identity-morph @bound PARTIAL
// 身份守恒变换纯核: 元素池一维 key 匹配重排、刚性件变形审计、
// 爆炸图装配编排、pass 门一致性、守恒/单调审计、闪烁与亮度跳
// 帧序列审计、精确欧氏距离变换与轮廓铺装点。
// 2026-12-22 吸收 dataelement/awesome-opus-5.6 索引 22 例
// (名单 CC0-1.0; 作品归作者, 多数无 LICENSE=保留权利) 的机制
// 思想后原创实现: 只读未运行外部代码, 未复制代码/资产/常量表。
// 规格 spec/opus56-mechanisms.md。
// 参数卫生: 域外/非有限抛错明错, 不静默钳制。

const fin = (v, name) => {
  if (typeof v !== 'number' || !Number.isFinite(v))
    throw new RangeError(`identity-morph: ${name} must be finite, got ${v}`);
  return v;
};
const pos = (v, name) => { fin(v, name); if (v <= 0) throw new RangeError(`identity-morph: ${name} must be > 0, got ${v}`); return v; };
const arr = (v, name) => { if (!Array.isArray(v)) throw new TypeError(`identity-morph: ${name} must be array`); return v; };
const clamp01 = v => Math.min(1, Math.max(0, v));
const pt = (p, name) => {
  if (!p) throw new TypeError(`identity-morph: ${name} null`);
  fin(p.x, `${name}.x`); fin(p.y, `${name}.y`);
  return p;
};

// ---- 元素池身份保持匹配 ----
// 同一批元素从构图 A 变构图 B: 按一维 key (默认 x+0.35y, 对角
// 波前) 排序后一对一配对, 元素身份不灭不生; 数量不等时多余者
// 显式列 unmatched, 不静默丢弃。key 权重是起始带, 非定数。
export function matchElements(source, target, keyWeightY = 0.35) {
  arr(source, 'source'); arr(target, 'target'); fin(keyWeightY, 'keyWeightY');
  const keyed = (list, name) => list.map((p, i) => {
    pt(p, `${name}${i}`);
    return { i, p, key: p.x + keyWeightY * p.y };
  }).sort((a, b) => a.key - b.key || a.i - b.i);
  const S = keyed(source, 'source'), T = keyed(target, 'target');
  const n = Math.min(S.length, T.length);
  const pairs = [];
  let totalDist = 0, maxDist = 0;
  for (let k = 0; k < n; k++) {
    const dx = T[k].p.x - S[k].p.x, dy = T[k].p.y - S[k].p.y;
    const dist = Math.hypot(dx, dy);
    totalDist += dist; maxDist = Math.max(maxDist, dist);
    pairs.push({ from: S[k].i, to: T[k].i, dist, delayKey: S[k].key });
  }
  return {
    pairs,
    unmatchedSource: S.slice(n).map(s => s.i),
    unmatchedTarget: T.slice(n).map(t => t.i),
    meanDist: n ? totalDist / n : 0,
    maxDist,
    identityPreserved: S.length === T.length,
  };
}

// alt 图阈值翻面: 每元素带阈值 th∈[0,1], dial 扫过时翻面成
// 第二幅图; 返回给定 dial 下已翻比例与翻面顺序 (th 升序)。
export function altFlipOrder(thresholds) {
  arr(thresholds, 'thresholds');
  thresholds.forEach((t, i) => { fin(t, `th${i}`); if (t < 0 || t > 1) throw new RangeError(`identity-morph: th${i} out of [0,1]`); });
  const order = thresholds.map((th, i) => ({ i, th })).sort((a, b) => a.th - b.th || a.i - b.i);
  return {
    order: order.map(o => o.i),
    flippedFraction: dial => {
      fin(dial, 'dial');
      return thresholds.length ? thresholds.filter(t => t <= dial).length / thresholds.length : 0;
    },
  };
}

// ---- 刚性件变形审计 ----
// 变形管线只存 position+quaternion、无 scale 槽位时, 缩放作弊
// 结构上不可能; 本审计验声明层: 每件 home/目标双账, scale 偏差
// 与 home 误差超 tol 即列名。互穿采样由宿主几何层做, 不在此冒充。
export function rigidPieceVerdict(pieces, tol = 1e-6) {
  arr(pieces, 'pieces'); pos(tol, 'tol');
  const issues = [];
  pieces.forEach((p, i) => {
    if (!p) { issues.push({ i, kind: 'null' }); return; }
    const hs = p.homeScale ?? 1, ts = p.targetScale ?? 1;
    fin(hs, `piece${i}.homeScale`); fin(ts, `piece${i}.targetScale`);
    if (Math.abs(ts - hs) > tol) issues.push({ i, id: p.id, kind: 'scale-change', homeScale: hs, targetScale: ts });
    if (p.homeError !== undefined) {
      fin(p.homeError, `piece${i}.homeError`);
      if (p.homeError > tol) issues.push({ i, id: p.id, kind: 'home-error', value: p.homeError });
    }
  });
  return { pass: issues.length === 0, issues, count: pieces.length };
}

// ---- 爆炸图装配编排 ----
// 零件注册表 {id, dir[3], dist, order}: 单参数 t∈[0,1] 驱动
// 拆(0→1)/合(1→0), 按 order 分窗 stagger, 窗内 smoothstep。
// dir 归一化在此做并登记原长, dist 为米制爆炸距离。
export function explodedAssembly(parts, t, stagger = 0.5) {
  arr(parts, 'parts'); fin(t, 't'); fin(stagger, 'stagger');
  if (stagger < 0 || stagger >= 1) throw new RangeError('identity-morph: stagger in [0,1)');
  const u = clamp01(t);
  const orders = parts.map(p => p?.order ?? 0);
  orders.forEach((o, i) => fin(o, `part${i}.order`));
  const maxOrder = Math.max(0, ...orders);
  return parts.map((p, i) => {
    if (!p || !Array.isArray(p.dir) || p.dir.length !== 3) throw new TypeError(`identity-morph: part${i}.dir must be [3]`);
    p.dir.forEach((c, k) => fin(c, `part${i}.dir${k}`));
    fin(p.dist, `part${i}.dist`);
    if (p.dist < 0) throw new RangeError(`identity-morph: part${i}.dist >= 0`);
    const len = Math.hypot(...p.dir);
    if (len === 0) throw new RangeError(`identity-morph: part${i}.dir zero`);
    const winStart = maxOrder ? stagger * (orders[i] / maxOrder) : 0;
    const winLen = 1 - stagger;
    const local = clamp01((u - winStart) / winLen);
    const eased = local * local * (3 - 2 * local);
    const d = p.dist * eased;
    return {
      id: p.id, i, amount: eased,
      offset: p.dir.map(c => c / len * d),
      dirWasUnit: Math.abs(len - 1) < 1e-9,
    };
  });
}

// ---- pass 门一致性 ----
// 通则: 生产 pass 的 gate 与消费读取的 gate 必须是同一谓词,
// 否则出现 stale buffer (写了不读/读了没写)。采样时刻全等才过。
export function passGateVerdict(producerGate, consumerGate, samples) {
  if (typeof producerGate !== 'function' || typeof consumerGate !== 'function')
    throw new TypeError('identity-morph: gates must be functions');
  arr(samples, 'samples');
  if (!samples.length) throw new RangeError('identity-morph: no samples (vacuous pass forbidden)');
  const mismatches = [];
  samples.forEach((s, i) => {
    const a = !!producerGate(s), b = !!consumerGate(s);
    if (a !== b) mismatches.push({ i, sample: s, producer: a, consumer: b });
  });
  return { pass: mismatches.length === 0, mismatches };
}

// ---- 守恒 / 单调审计通则 ----
// 守恒: in - out - Δstored ≈ 0 (水量/粒子数/碎片质量账)。
export function conservationVerdict(steps, tol) {
  arr(steps, 'steps'); pos(tol, 'tol');
  if (!steps.length) throw new RangeError('identity-morph: no steps');
  let worst = 0, worstAt = -1;
  steps.forEach((s, i) => {
    if (!s) throw new TypeError(`identity-morph: step${i} null`);
    fin(s.in, `step${i}.in`); fin(s.out, `step${i}.out`); fin(s.storedDelta, `step${i}.storedDelta`);
    const imbalance = Math.abs(s.in - s.out - s.storedDelta);
    if (imbalance > worst) { worst = imbalance; worstAt = i; }
  });
  return { pass: worst <= tol, worstImbalance: worst, worstAt };
}

// 单调: 损伤只增不愈、出水高度只升等。dir=+1 不减, -1 不增。
export function monotonicVerdict(values, dir = 1, tol = 0) {
  arr(values, 'values'); fin(tol, 'tol');
  if (dir !== 1 && dir !== -1) throw new RangeError('identity-morph: dir ±1');
  if (!values.length) throw new RangeError('identity-morph: no values');
  const violations = [];
  values.forEach((v, i) => {
    fin(v, `value${i}`);
    if (i > 0 && dir * (v - values[i - 1]) < -tol) violations.push({ i, from: values[i - 1], to: v });
  });
  return { pass: violations.length === 0, violations };
}

// ---- 帧序列审计: 闪烁与亮度跳 ----
// flash: 相邻帧亮度变化超 thresh 且方向反转记一次对向变化;
// WCAG 光敏起始带: >3 次/秒为危险 (本核只计数, 判定带由调用方声明)。
export function flashAudit(luma, fps, thresh = 0.1) {
  arr(luma, 'luma'); pos(fps, 'fps'); pos(thresh, 'thresh');
  luma.forEach((v, i) => { fin(v, `luma${i}`); if (v < 0 || v > 1) throw new RangeError(`identity-morph: luma${i} out of [0,1]`); });
  let flashes = 0, prevDir = 0;
  for (let i = 1; i < luma.length; i++) {
    const d = luma[i] - luma[i - 1];
    if (Math.abs(d) < thresh) continue;
    const dir = Math.sign(d);
    if (prevDir !== 0 && dir !== prevDir) flashes++;
    prevDir = dir;
  }
  const durSec = luma.length > 1 ? (luma.length - 1) / fps : 0;
  return { flashes, perSecond: durSec ? flashes / durSec : 0, durationSec: durSec };
}

// luma pop: 单帧跳变超 jump 且在 returnWindow 帧内回到跳前附近
// = 短暂 excursion (stale buffer/单帧闪错的典型签名)。
export function lumaPopAudit(luma, jumpThresh = 0.05, returnWindow = 3, returnTol = 0.02) {
  arr(luma, 'luma'); pos(jumpThresh, 'jumpThresh'); pos(returnTol, 'returnTol');
  if (!Number.isInteger(returnWindow) || returnWindow < 1) throw new RangeError('identity-morph: returnWindow int>=1');
  luma.forEach((v, i) => fin(v, `luma${i}`));
  const pops = [], jumps = [];
  for (let i = 1; i < luma.length; i++) {
    if (Math.abs(luma[i] - luma[i - 1]) < jumpThresh) continue;
    jumps.push(i);
    for (let j = i + 1; j <= Math.min(luma.length - 1, i + returnWindow); j++) {
      if (Math.abs(luma[j] - luma[i - 1]) <= returnTol) { pops.push({ at: i, returnedAt: j }); break; }
    }
  }
  return { pops, jumps, pass: pops.length === 0 };
}

// ---- 精确欧氏距离变换 (可分离抛物线下包络) ----
// mask: 二维 0/1 (1=区域内); 返回每格到最近区域外格的欧氏距离
// (格单位), 区域外为 0。沿等距线铺装/描边行走的距离场来源。
function edt1d(f) {
  const n = f.length, d = new Array(n), v = new Array(n), z = new Array(n + 1);
  let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) ** 2 + f[v[k]];
  }
  return d;
}
export function distanceTransform(mask) {
  arr(mask, 'mask');
  if (!mask.length || !Array.isArray(mask[0]) || !mask[0].length)
    throw new RangeError('identity-morph: empty mask');
  const h = mask.length, w = mask[0].length;
  mask.forEach((row, y) => {
    if (!Array.isArray(row) || row.length !== w) throw new RangeError('identity-morph: ragged mask');
    row.forEach((c, x) => { if (c !== 0 && c !== 1) throw new RangeError(`identity-morph: mask[${y}][${x}] must be 0/1`); });
  });
  const INF = 1e12;
  // 列向: 区域外格为源 (0), 内格 INF
  let grid = mask.map(row => row.map(c => c ? INF : 0));
  for (let x = 0; x < w; x++) {
    const col = edt1d(grid.map(r => r[x]));
    for (let y = 0; y < h; y++) grid[y][x] = col[y];
  }
  for (let y = 0; y < h; y++) grid[y] = edt1d(grid[y]);
  return grid.map(row => row.map(v => Math.sqrt(Math.min(v, INF))));
}

// 轮廓铺装点: 在距离场上取 dist≈level 的格 (等距线行),
// 按行扫描确定性输出; spacing 做最小间距贪心去密 (occupancy)。
export function isoContourPoints(distField, level, spacing = 1) {
  arr(distField, 'distField'); pos(level, 'level'); pos(spacing, 'spacing');
  const pts = [];
  distField.forEach((row, y) => {
    arr(row, `row${y}`);
    row.forEach((d, x) => {
      fin(d, `dist[${y}][${x}]`);
      if (Math.abs(d - level) < 0.5) pts.push({ x, y, d });
    });
  });
  if (spacing <= 1) return pts;
  const kept = [];
  for (const p of pts) {
    if (kept.every(q => Math.hypot(p.x - q.x, p.y - q.y) >= spacing)) kept.push(p);
  }
  return kept;
}
