// detail/thread-craft @bound PARTIAL
// 线团/针织/浇铸制造过程纯核: 针织行列线长账、线长守恒
// 审计、抽线拆解单调账、浇铸阶段序审计、UV 文字朝向门
// (标签印反机械拦截)。
// 2026-12-22 吸收 Opus 5.6 六仓索引的机制思想后原创实现
// (evalcases 无许可证=保留权利; fengyiqicoder 名单 CC0 作品
// 归作者): 只读未运行外部代码, 未复制代码/常量。
// 规格 spec/opus56-6repos-mechanisms.md。
// 参数卫生: 域外/非有限抛错明错, 不静默钳制。

const fin = (v, n) => { if (typeof v !== 'number' || !Number.isFinite(v)) throw new RangeError(`thread-craft: ${n} must be finite, got ${v}`); return v; };
const pos = (v, n) => { fin(v, n); if (v <= 0) throw new RangeError(`thread-craft: ${n} must be > 0, got ${v}`); return v; };
const arr = (v, n) => { if (!Array.isArray(v)) throw new TypeError(`thread-craft: ${n} must be array`); return v; };
const obj = (v, n) => { if (!v || typeof v !== 'object' || Array.isArray(v)) throw new TypeError(`thread-craft: ${n} must be object`); return v; };

// ---- 针织行列账 ----
// 一根线逐行织: loops=cols*rows, 总线长=loops*stitchLength
// +每行换行余量。制造母题的账先于画面: 线不够织不完,
// 不是织到一半凭空续线。
export function knitPlan({ cols, rows, stitchLength, rowTurnLength = 0 }) {
  if (!Number.isInteger(cols) || cols <= 0) throw new RangeError('thread-craft: cols positive integer');
  if (!Number.isInteger(rows) || rows <= 0) throw new RangeError('thread-craft: rows positive integer');
  pos(stitchLength, 'stitchLength'); fin(rowTurnLength, 'rowTurnLength');
  if (rowTurnLength < 0) throw new RangeError('thread-craft: rowTurnLength >= 0');
  const loops = cols * rows;
  const perRow = cols * stitchLength + rowTurnLength;
  return { loops, perRowLength: perRow, totalLength: perRow * rows,
    // 第 r 行 (0 起) 织完时累计用线, 供过程动画按线长推进
    lengthAtRow: r => {
      if (!Number.isInteger(r) || r < 0 || r >= rows) throw new RangeError('thread-craft: row out of range');
      return perRow * (r + 1);
    } };
}

// ---- 线长守恒审计 ----
// 初始线长 = 各段占用 + 废料 + 剩余, 差超容差即账不平
// (抽线拆站/织字/织鞋都靠这本账防穿帮)。
export function yarnConservation({ initial, segments, waste = 0, tolerance = 1e-6 }) {
  pos(initial, 'initial'); arr(segments, 'segments'); fin(waste, 'waste'); fin(tolerance, 'tolerance');
  if (waste < 0 || tolerance < 0) throw new RangeError('thread-craft: waste/tolerance >= 0');
  let used = 0;
  const seen = new Set();
  segments.forEach((s, i) => {
    obj(s, `segments${i}`); pos(s.length, `segments${i}.length`);
    if (typeof s.name !== 'string' || !s.name) throw new TypeError(`thread-craft: segments${i}.name`);
    if (seen.has(s.name)) throw new RangeError(`thread-craft: duplicate segment ${s.name}`);
    seen.add(s.name); used += s.length;
  });
  const remaining = initial - used - waste;
  return { used, waste, remaining,
    pass: remaining >= -tolerance,
    overBy: Math.max(0, -remaining) };
}

// ---- 抽线拆解单调账 ----
// 依次抽走 takeLengths: 剩余单调不增、永不为负; 抽过头
// 抛错明错 (线团抽完还抽是过程穿帮)。
export function unravelPlan(totalLength, takeLengths) {
  pos(totalLength, 'totalLength'); arr(takeLengths, 'takeLengths');
  let remaining = totalLength;
  const steps = takeLengths.map((take, i) => {
    pos(take, `takeLengths${i}`);
    if (take > remaining + 1e-9)
      throw new RangeError(`thread-craft: take ${take} exceeds remaining ${remaining} at step ${i}`);
    remaining = Math.max(0, remaining - take);
    return { take, remaining, fractionLeft: remaining / totalLength };
  });
  return { steps, finalRemaining: remaining, fullyUnraveled: remaining <= 1e-9 };
}

// ---- 浇铸阶段序审计 ----
// 制造过程阶段不可乱序不可跳: mold→pour→set→demold→finish
// (可自定义序)。events 为实际发生序, 审计逆序/跳过/重复。
export function processOrderVerdict(events, stages) {
  arr(events, 'events'); arr(stages, 'stages');
  if (!stages.length) throw new RangeError('thread-craft: stages empty');
  const rank = new Map(stages.map((s, i) => [s, i]));
  if (rank.size !== stages.length) throw new RangeError('thread-craft: duplicate stage');
  const issues = [], seen = new Set();
  let maxRank = -1;
  events.forEach((e, i) => {
    if (!rank.has(e)) { issues.push({ index: i, stage: e, kind: 'unknown' }); return; }
    if (seen.has(e)) issues.push({ index: i, stage: e, kind: 'duplicate' });
    if (rank.get(e) < maxRank) issues.push({ index: i, stage: e, kind: 'out-of-order' });
    seen.add(e); maxRank = Math.max(maxRank, rank.get(e));
  });
  const missing = stages.filter(s => !seen.has(s));
  return { pass: issues.length === 0 && missing.length === 0, issues, missing };
}

// ---- UV 文字朝向门 ----
// 标签/印纹贴到曲面后文字镜像是经典失败样本。UV 变换
// 2x2 矩阵行列式为负=镜像翻转, 文字必反; 近零=退化压扁。
// m=[a,b,c,d] 对应 [a b; c d]。
export function textOrientationVerdict(m, { epsilon = 1e-9 } = {}) {
  arr(m, 'm');
  if (m.length !== 4) throw new RangeError('thread-craft: m must be [a,b,c,d]');
  m.forEach((v, i) => fin(v, `m${i}`)); fin(epsilon, 'epsilon');
  const det = m[0] * m[3] - m[1] * m[2];
  return {
    determinant: det,
    mirrored: det < -epsilon,
    degenerate: Math.abs(det) <= epsilon,
    pass: det > epsilon,
  };
}
