// detail/pixel-world-kernels @bound PARTIAL
// 像素小世界纯核: 像素画纹理 mip 链 (EPX 上采样+投票下采样+整像素
// 纪律)、动态部件合并账 (part-id+矩阵调色板)、跨作品构图防重
// (多方位剪影 IoU)、逐像素颤动定位 (符号翻转计数+held 对照)。
// 2026-12-22 吸收 aimrdy/pixel-worlds (MIT, commit 1d24d86, 悬浮方块
// 小世界技能包, 零测试) 真缺口后原创实现: 未复制其代码/资产/文案/
// 调参值, EPX 为公开经典规则 (Eric's Pixel Expansion) 按原理重写。
// 规格 spec/pixel-world-mechanisms.md。与既有件分工: systems/scene-merge
// 管静态合并, 本件管动态部件的合并账; detail/pipeline-kernels 管通用
// mip/足迹, 本件管像素画调色板 id 的离散 mip (不做颜色平均)。
// 参数卫生: 域外/非有限/非整抛错明错, 不静默钳制。

const fin = (v, name) => {
  if (typeof v !== 'number' || !Number.isFinite(v))
    throw new RangeError(`pixel-world: ${name} must be finite, got ${v}`);
  return v;
};
const posInt = (v, name) => {
  if (!Number.isInteger(v) || v <= 0)
    throw new RangeError(`pixel-world: ${name} must be positive integer, got ${v}`);
  return v;
};
// 调色板 id 网格: 二维数组, 每格非负整数 id (不是颜色, 不可平均)。
function idGrid(grid, name = 'grid') {
  if (!Array.isArray(grid) || grid.length === 0)
    throw new TypeError(`pixel-world: ${name} must be non-empty 2D array`);
  const w = Array.isArray(grid[0]) ? grid[0].length : 0;
  if (w === 0) throw new TypeError(`pixel-world: ${name} rows must be non-empty arrays`);
  grid.forEach((row, y) => {
    if (!Array.isArray(row) || row.length !== w)
      throw new RangeError(`pixel-world: ${name} row ${y} width != ${w} (ragged grid)`);
    row.forEach((v, x) => {
      if (!Number.isInteger(v) || v < 0)
        throw new RangeError(`pixel-world: ${name}[${y}][${x}] must be palette id >= 0, got ${v}`);
    });
  });
  return { w, h: grid.length };
}

// ---- EPX 上采样 (2x) ----
// 每像素 P 扩成 2x2, 按四邻 (A上 B右 C左 D下) 决定四角取谁:
// 角只在「两邻同色且与另两邻都不同」时借邻色, 否则保持 P。
// 效果: 斜线台阶被补角磨顺, 平色区与孤点原样; 结果仍全是原调色板
// id, 不产生新色 (双线性会调出中间色, 像素画身份即毁)。越界邻
// 按 P 处理 (边缘不向外借色, 防边框被背景吃掉)。
export function epxUpscale(grid) {
  const { w, h } = idGrid(grid);
  const at = (x, y, fallback) =>
    (x < 0 || y < 0 || x >= w || y >= h) ? fallback : grid[y][x];
  const out = Array.from({ length: h * 2 }, () => new Array(w * 2));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = grid[y][x];
    const a = at(x, y - 1, p), b = at(x + 1, y, p);
    const c = at(x - 1, y, p), d = at(x, y + 1, p);
    out[y * 2][x * 2]         = (c === a && c !== d && a !== b) ? a : p;
    out[y * 2][x * 2 + 1]     = (a === b && a !== c && b !== d) ? b : p;
    out[y * 2 + 1][x * 2]     = (d === c && d !== b && c !== a) ? c : p;
    out[y * 2 + 1][x * 2 + 1] = (b === d && b !== a && d !== c) ? d : p;
  }
  return out;
}

// ---- 投票下采样 (1/2) ----
// 2x2 块取众数 id; 平票 (2-2 或 1-1-1-1) 取扫描序最先出现者
// (左上优先, 确定性且保锚点)。颜色平均会产生调色板外新色, 投票
// 保证 mip 每级仍是原调色板子集。奇数边长抛错: 先 EPX 补齐或裁切
// 是调用方的显式决定, 本核不偷偷丢一行。
export function voteDownscale(grid) {
  const { w, h } = idGrid(grid);
  if (w % 2 || h % 2)
    throw new RangeError(`pixel-world: voteDownscale needs even size, got ${w}x${h}`);
  const out = [];
  for (let y = 0; y < h; y += 2) {
    const row = [];
    for (let x = 0; x < w; x += 2) {
      const cells = [grid[y][x], grid[y][x + 1], grid[y + 1][x], grid[y + 1][x + 1]];
      const count = new Map();
      cells.forEach(v => count.set(v, (count.get(v) ?? 0) + 1));
      let best = cells[0], bestN = 0;
      for (const v of cells) if (count.get(v) > bestN) { best = v; bestN = count.get(v); }
      row.push(best);
    }
    out.push(row);
  }
  return out;
}

// mip 链: 逐级投票下采样到 1x1 或遇奇数边停 (如实报 stoppedAt,
// 不补造)。levels[0] 是原图拷贝。远距采样取哪级由足迹决定
// (pipeline-kernels), 本核只保证每级不引入新色。
export function pixelMipChain(grid) {
  idGrid(grid);
  const levels = [grid.map(r => [...r])];
  let cur = levels[0];
  while (cur.length > 1 && cur[0].length > 1 && cur.length % 2 === 0 && cur[0].length % 2 === 0) {
    cur = voteDownscale(cur);
    levels.push(cur);
  }
  const palette = g => [...new Set(g.flat())].sort((a, b) => a - b);
  return {
    levels,
    sizes: levels.map(g => ({ w: g[0].length, h: g.length })),
    palettePerLevel: levels.map(palette),
    stoppedAt: { w: cur[0].length, h: cur.length },
  };
}

// ---- 整像素纪律 ----
// 像素画上屏三纪律: 缩放整数倍 (非整数 = 有的像素宽 2 有的宽 3,
// 画面发毛且随位置呼吸)、偏移整数 (半像素偏移全图糊)、旋转只准
// 90° 倍数 (任意角旋转必然重采样)。unevenRatio 报非整数缩放下
// 宽窄像素的占比, 让 FAIL 有数可看而不是一句「不整」。
export function pixelDisciplineVerdict({ scale, offsetX = 0, offsetY = 0, rotationDeg = 0 } = {}) {
  fin(scale, 'scale'); fin(offsetX, 'offsetX'); fin(offsetY, 'offsetY'); fin(rotationDeg, 'rotationDeg');
  if (scale <= 0) throw new RangeError(`pixel-world: scale must be > 0, got ${scale}`);
  const issues = [];
  const frac = scale - Math.floor(scale);
  if (frac > 1e-9) issues.push({ kind: 'non-integer-scale', scale, unevenRatio: frac });
  if (scale < 1) issues.push({ kind: 'downscale-on-screen', scale }); // 缩小走 mip 链, 不靠采样器
  if (Math.abs(offsetX - Math.round(offsetX)) > 1e-9) issues.push({ kind: 'fractional-offset-x', offsetX });
  if (Math.abs(offsetY - Math.round(offsetY)) > 1e-9) issues.push({ kind: 'fractional-offset-y', offsetY });
  const rot = ((rotationDeg % 90) + 90) % 90;
  if (rot > 1e-9 && 90 - rot > 1e-9) issues.push({ kind: 'non-right-angle-rotation', rotationDeg });
  return { pass: issues.length === 0, issues };
}

// ---- 动态部件合并账 ----
// scene-merge 合静态件 (烘死顶点); 动态部件 (风车叶片/浮岛/门) 合并
// 靠另一套账: 几何一次合并, 每顶点带 part-id 属性, 每部件的变换进
// 矩阵调色板 (uniform 数组), 动画只更新调色板里动的那几项, 不重传
// 几何。本核出计划账: 按材质分桶 (=draw call 数)、part-id 分配、
// 矩阵去重后的调色板、每部件顶点区间; 更新成本单独算 (changedIds
// 只付 16 float/件)。parts: [{id, materialId, vertexCount, matrix[16]}]
export function dynamicMergePlan(parts) {
  if (!Array.isArray(parts) || parts.length === 0)
    throw new TypeError('pixel-world: parts must be non-empty array');
  const seen = new Set();
  const palette = [], paletteKey = new Map();
  const buckets = new Map();
  let totalVertices = 0;
  const assignments = parts.map((p, partId) => {
    if (!p || typeof p.id !== 'string' || !p.id)
      throw new TypeError(`pixel-world: part ${partId} needs string id`);
    if (seen.has(p.id)) throw new RangeError(`pixel-world: duplicate part id ${p.id}`);
    seen.add(p.id);
    if (typeof p.materialId !== 'string' || !p.materialId)
      throw new TypeError(`pixel-world: part ${p.id} needs materialId`);
    posInt(p.vertexCount, `part ${p.id}.vertexCount`);
    if (!Array.isArray(p.matrix) || p.matrix.length !== 16)
      throw new RangeError(`pixel-world: part ${p.id}.matrix must be 16 numbers`);
    p.matrix.forEach((v, i) => fin(v, `part ${p.id}.matrix[${i}]`));
    const key = p.matrix.join(',');
    if (!paletteKey.has(key)) { paletteKey.set(key, palette.length); palette.push([...p.matrix]); }
    if (!buckets.has(p.materialId)) buckets.set(p.materialId, []);
    buckets.get(p.materialId).push(p.id);
    const vertexStart = totalVertices;
    totalVertices += p.vertexCount;
    return {
      id: p.id, partId, materialId: p.materialId,
      paletteIndex: paletteKey.get(key),
      vertexStart, vertexCount: p.vertexCount,
    };
  });
  return {
    assignments,
    palette,
    buckets: [...buckets.entries()].map(([materialId, partIds]) => ({ materialId, partIds })),
    drawCalls: buckets.size,
    totalVertices,
    // part-id 属性: 每顶点 1 个 float (或 ushort) 的常驻成本, 一次性
    partIdAttributeBytes: totalVertices * 4,
    paletteBytes: palette.length * 16 * 4,
  };
}

// 动画帧更新成本: 只重传动了的部件的调色板项 (去重后同矩阵只传
// 一份); 几何与 part-id 属性零重传——这正是动态合并省下的账。
export function mergeUpdateCost(plan, changedIds) {
  if (!plan || !Array.isArray(plan.assignments)) throw new TypeError('pixel-world: plan from dynamicMergePlan');
  if (!Array.isArray(changedIds)) throw new TypeError('pixel-world: changedIds must be array');
  const byId = new Map(plan.assignments.map(a => [a.id, a]));
  const dirtyPalette = new Set();
  for (const id of changedIds) {
    const a = byId.get(id);
    if (!a) throw new RangeError(`pixel-world: unknown part id ${id}`);
    dirtyPalette.add(a.paletteIndex);
  }
  return {
    changedParts: changedIds.length,
    dirtyPaletteEntries: dirtyPalette.size,
    uploadBytes: dirtyPalette.size * 16 * 4,
    geometryUploadBytes: 0,
  };
}

// ---- 跨作品构图防重: 多方位剪影 IoU ----
// 同一生成器批量出小世界时, 换色换材质掩盖不了骨架雷同; 剪影
// (二值占用) 从多个方位 (正/侧/俯) 算 IoU, 任一方位过阈即判重。
// 阈值由调用方声明 (起始带见 spec, tuned), 本核只算数与定位最重
// 方位。空剪影对空剪影 IoU 记 1 (两个空世界当然雷同), 不记 NaN。
export function silhouetteIoU(a, b) {
  const da = idGrid(a, 'silhouetteA'), db = idGrid(b, 'silhouetteB');
  if (da.w !== db.w || da.h !== db.h)
    throw new RangeError(`pixel-world: silhouette size mismatch ${da.w}x${da.h} vs ${db.w}x${db.h}`);
  let inter = 0, union = 0;
  for (let y = 0; y < da.h; y++) for (let x = 0; x < da.w; x++) {
    const pa = a[y][x] > 0, pb = b[y][x] > 0;
    if (pa && pb) inter++;
    if (pa || pb) union++;
  }
  return union === 0 ? 1 : inter / union;
}

export function compositionDedupVerdict(candidateViews, existingViewsList, { threshold } = {}) {
  fin(threshold, 'threshold');
  if (threshold <= 0 || threshold > 1)
    throw new RangeError(`pixel-world: threshold must be in (0,1], got ${threshold}`);
  if (!Array.isArray(candidateViews) || candidateViews.length === 0)
    throw new TypeError('pixel-world: candidateViews must be non-empty array of silhouettes');
  if (!Array.isArray(existingViewsList))
    throw new TypeError('pixel-world: existingViewsList must be array');
  let worst = null;
  existingViewsList.forEach((views, workIndex) => {
    if (!Array.isArray(views) || views.length !== candidateViews.length)
      throw new RangeError(`pixel-world: existing[${workIndex}] view count != candidate ${candidateViews.length}`);
    const perView = candidateViews.map((v, i) => silhouetteIoU(v, views[i]));
    const maxIoU = Math.max(...perView);
    if (!worst || maxIoU > worst.maxIoU)
      worst = { workIndex, perView, maxIoU, meanIoU: perView.reduce((s, v) => s + v, 0) / perView.length };
  });
  return {
    pass: !worst || worst.maxIoU < threshold,
    threshold,
    worst,
    comparedWorks: existingViewsList.length,
  };
}

// ---- 逐像素颤动定位 ----
// 动画里「闪」有两种: 真运动 (像素值单调变) 与颤动 (增减符号反复
// 翻转, 如亚像素抖动/排序闪烁)。逐像素数 delta 符号翻转次数定位
// 颤动点; held 对照 = 同一帧静止重复渲染的序列, 它若也翻转, 说明
// 是渲染器不确定 (排序/浮点) 而非动画本身, 先修确定性再谈动画。
// frames: 数值网格序列 (如亮度), 至少 3 帧才谈得上翻转。
function flipStats(frames, name) {
  if (!Array.isArray(frames) || frames.length < 3)
    throw new RangeError(`pixel-world: ${name} needs >= 3 frames`);
  const h = frames[0]?.length, w = frames[0]?.[0]?.length;
  if (!h || !w) throw new TypeError(`pixel-world: ${name} frames must be 2D grids`);
  frames.forEach((f, i) => {
    if (!Array.isArray(f) || f.length !== h || f.some(r => !Array.isArray(r) || r.length !== w))
      throw new RangeError(`pixel-world: ${name}[${i}] size mismatch`);
    f.flat().forEach(v => fin(v, `${name} value`));
  });
  const flips = Array.from({ length: h }, () => new Array(w).fill(0));
  let totalFlips = 0, maxFlips = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let lastSign = 0;
    for (let t = 1; t < frames.length; t++) {
      const d = frames[t][y][x] - frames[t - 1][y][x];
      const sign = d > 0 ? 1 : d < 0 ? -1 : 0;
      if (sign !== 0 && lastSign !== 0 && sign !== lastSign) flips[y][x]++;
      if (sign !== 0) lastSign = sign;
    }
    totalFlips += flips[y][x];
    maxFlips = Math.max(maxFlips, flips[y][x]);
  }
  const hotspots = [];
  flips.forEach((row, y) => row.forEach((n, x) => { if (n > 0) hotspots.push({ x, y, flips: n }); }));
  hotspots.sort((a, b) => b.flips - a.flips);
  return { flips, totalFlips, maxFlips, hotspots, pixels: w * h, steps: frames.length - 1 };
}

export function temporalJitterAudit(frames, { heldFrames = null, maxFlipRate } = {}) {
  fin(maxFlipRate, 'maxFlipRate');
  if (maxFlipRate < 0 || maxFlipRate > 1)
    throw new RangeError(`pixel-world: maxFlipRate must be in [0,1], got ${maxFlipRate}`);
  const s = flipStats(frames, 'frames');
  // 翻转率: 每像素每步平均翻转 (上限 1), 跨分辨率/时长可比
  const flipRate = s.totalFlips / (s.pixels * Math.max(1, s.steps - 1));
  const held = heldFrames ? flipStats(heldFrames, 'heldFrames') : null;
  const heldFlipRate = held ? held.totalFlips / (held.pixels * Math.max(1, held.steps - 1)) : null;
  const issues = [];
  if (flipRate > maxFlipRate) issues.push({ kind: 'jitter-over-budget', flipRate, maxFlipRate });
  if (held && held.totalFlips > 0)
    issues.push({ kind: 'held-frame-not-deterministic', heldFlips: held.totalFlips });
  return {
    pass: issues.length === 0, issues,
    totalFlips: s.totalFlips, maxFlipsPerPixel: s.maxFlips, flipRate,
    hotspots: s.hotspots.slice(0, 16),
    heldFlipRate,
  };
}
