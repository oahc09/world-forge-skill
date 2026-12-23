// detail/gesture-recognize @bound PARTIAL
// 笔势识别→招式映射纯核: 等弧长重采样、归一化 (质心/尺度/
// 可选旋转不变)、相对特征 (闭合度/拐角/方向直方图/曲率),
// 模板匹配给排名与 margin。确定性: 同输入同输出, 无随机。
// 2026-12-22 吸收 Opus 5.6 六仓索引的机制思想后原创实现
// (JackChen-me games 名单 CC0, 作品归作者无许可声明): 只读
// 未运行外部代码, 未复制代码/常量。规格 spec/opus56-6repos-mechanisms.md。
// 参数卫生: 域外/非有限抛错明错, 不静默钳制。

const fin = (v, n) => { if (typeof v !== 'number' || !Number.isFinite(v)) throw new RangeError(`gesture-recognize: ${n} must be finite, got ${v}`); return v; };
const arr = (v, n) => { if (!Array.isArray(v)) throw new TypeError(`gesture-recognize: ${n} must be array`); return v; };
const pt = (p, n) => { if (!p) throw new TypeError(`gesture-recognize: ${n} null`); fin(p.x, `${n}.x`); fin(p.y, `${n}.y`); return p; };

export function strokeLength(points) {
  arr(points, 'points');
  let L = 0;
  for (let i = 1; i < points.length; i++) {
    pt(points[i - 1], `p${i - 1}`); pt(points[i], `p${i}`);
    L += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return L;
}

// 等弧长重采样到 n 点: 采样率/手速无关, 是模板匹配前提。
export function resampleStroke(points, n = 32) {
  arr(points, 'points');
  if (!Number.isInteger(n) || n < 2) throw new RangeError('gesture-recognize: n must be integer >=2');
  if (points.length < 2) throw new RangeError('gesture-recognize: stroke needs >=2 points');
  points.forEach((p, i) => pt(p, `p${i}`));
  const total = strokeLength(points);
  if (total <= 0) throw new RangeError('gesture-recognize: degenerate stroke (zero length)');
  const step = total / (n - 1);
  const out = [{ ...points[0] }];
  let acc = 0, prev = points[0];
  for (let i = 1; i < points.length && out.length < n; i++) {
    let cur = points[i];
    let d = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    while (acc + d >= step && out.length < n) {
      const t = d === 0 ? 0 : (step - acc) / d;
      const q = { x: prev.x + t * (cur.x - prev.x), y: prev.y + t * (cur.y - prev.y) };
      out.push(q);
      cur = { x: cur.x, y: cur.y };
      d = Math.hypot(cur.x - q.x, cur.y - q.y);
      prev = q; acc = 0;
    }
    acc += d; prev = points[i];
  }
  while (out.length < n) out.push({ ...points[points.length - 1] });
  return out;
}

// 归一化: 质心移原点、包围盒缩放到单位方; rotateInvariant 时
// 先按指示角 (质心→首点) 旋转对齐。非等比缩放会扭曲圆/方
// 区别, 故用等比缩放 (max 边) 保形。
export function normalizeStroke(points, { rotateInvariant = false } = {}) {
  arr(points, 'points');
  if (points.length < 2) throw new RangeError('gesture-recognize: stroke needs >=2 points');
  points.forEach((p, i) => pt(p, `p${i}`));
  const cx = points.reduce((s, p) => s + p.x, 0) / points.length;
  const cy = points.reduce((s, p) => s + p.y, 0) / points.length;
  let pts = points.map(p => ({ x: p.x - cx, y: p.y - cy }));
  if (rotateInvariant) {
    const ang = Math.atan2(pts[0].y, pts[0].x);
    const c = Math.cos(-ang), s = Math.sin(-ang);
    pts = pts.map(p => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c }));
  }
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const scale = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  if (scale <= 0) throw new RangeError('gesture-recognize: degenerate stroke (zero extent)');
  return pts.map(p => ({ x: p.x / scale, y: p.y / scale }));
}

// 相对特征: 全部无量纲, 与画布大小/位置无关。
// closure: 首尾距/路径长 (0=闭合环, ~1=直笔画);
// corners: 转角超阈值的拐角数; directionHist: 8 向弧长占比;
// meanCurvature: 平均转角 (弧度)。
export function strokeFeatures(points, { cornerAngleDeg = 60 } = {}) {
  arr(points, 'points'); fin(cornerAngleDeg, 'cornerAngleDeg');
  if (points.length < 3) throw new RangeError('gesture-recognize: features need >=3 points');
  const pts = resampleStroke(points, 64);
  const L = strokeLength(pts);
  const closure = Math.hypot(pts[63].x - pts[0].x, pts[63].y - pts[0].y) / L;
  const hist = new Array(8).fill(0);
  let corners = 0, turnSum = 0, turns = 0, lastCornerAt = -10;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x, dy = pts[i].y - pts[i - 1].y;
    const d = Math.hypot(dx, dy);
    if (d > 0) hist[((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8] += d / L;
  }
  // 窗口转角 (k=3): 重采样会把真拐角摊到相邻样本, 逐点转角
  // 各自不到阈值; 窗口向量看的是进出方向差, 不受摊薄影响。
  const K = 3;
  for (let i = K; i < pts.length - K; i++) {
    const a = { x: pts[i].x - pts[i - K].x, y: pts[i].y - pts[i - K].y };
    const b = { x: pts[i + K].x - pts[i].x, y: pts[i + K].y - pts[i].y };
    const la = Math.hypot(a.x, a.y), lb = Math.hypot(b.x, b.y);
    if (la === 0 || lb === 0) continue;
    const cos = Math.min(1, Math.max(-1, (a.x * b.x + a.y * b.y) / (la * lb)));
    const turn = Math.acos(cos);
    turnSum += turn; turns++;
    // 拐角去抖: 相邻采样点不重复计同一拐角
    if (turn * 180 / Math.PI >= cornerAngleDeg && i - lastCornerAt >= 4) { corners++; lastCornerAt = i; }
  }
  return { closure, corners, directionHist: hist, meanCurvature: turns ? turnSum / turns : 0, length: L };
}

// 模板匹配: 重采样+归一化后逐点平均距离, score=1/(1+dist)
// 单调映射到 (0,1]; 给排名与第一二名 margin, margin 太小
// 说明模板太像或笔画含糊, 调用方应拒识而不是硬选。
export function matchGesture(points, templates, { rotateInvariant = false, samples = 32 } = {}) {
  arr(templates, 'templates');
  if (!templates.length) throw new RangeError('gesture-recognize: templates empty');
  const cand = normalizeStroke(resampleStroke(points, samples), { rotateInvariant });
  const ranked = templates.map((t, i) => {
    if (!t || typeof t.name !== 'string' || !t.name) throw new TypeError(`gesture-recognize: templates${i}.name`);
    const tp = normalizeStroke(resampleStroke(t.points, samples), { rotateInvariant });
    let dist = 0;
    for (let k = 0; k < samples; k++) dist += Math.hypot(cand[k].x - tp[k].x, cand[k].y - tp[k].y);
    dist /= samples;
    return { name: t.name, dist, score: 1 / (1 + dist) };
  }).sort((a, b) => a.dist - b.dist || (a.name < b.name ? -1 : 1));
  return {
    best: ranked[0],
    ranked,
    margin: ranked.length > 1 ? ranked[1].dist - ranked[0].dist : Infinity,
  };
}
