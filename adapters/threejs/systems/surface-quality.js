// surface-quality.js @approx — 曲面质量独立诊断(几何层, 与渲染诊断分工)
// 背景: ABYSS Material 诊断图 Grey 模式暴露口腕硬折线, 病因候选有五:
//   采样不足 / 折幅过大 / 曲率过快 / 自相交 / 法线不连续。diagnostic-
//   views 只答「形体在哪一渲染层消失」, 本件答「几何本身是否健康」:
//   六项独立指标逐项给 PASS/WARN/FAIL/UNVERIFIED + 修复指向, 不靠
//   肉眼在灰模里猜。organic-surface 等生成件的产物先过本件再进场景。
// 六项: curvature 曲率热力 / triangleQuality 三角形质量分布 /
//   normalContinuity 法线连续性 / selfIntersection 局部自相交 /
//   screenSpaceEdgeLength 屏幕空间边长 / silhouette 轮廓折线误差。
// 输入: BufferGeometry-like({attributes:{position,index?,normal?}},
//   getAttribute/getIndex 亦可)或普通对象/数组({position|positions,
//   index|indices, normal|normals}, 扁平或嵌套数组皆可)。纯几何
//   分析, 零外部依赖, 不 import three; THREE 只在 apply 热力色时
//   由调用方注入(duck-typing, fake THREE 可单测)。
// 诚实边界(approx, 逐项声明在返回 notes 里):
//   - 曲率是离散近似(二面角 + 伞形拉普拉斯), 不是解析主曲率;
//     二面角大也可能是有意硬边(立方体/机械件), 须 opts 声明放宽。
//   - 自相交用包围盒网格粗筛 + 三角形相交计数; 候选对超上限时
//     截断并声明 truncated, 未查完且零检出只给 UNVERIFIED 不冒充
//     PASS。共面重叠用投影 SAT 近似; 恰在边/顶点相切不计数。
//   - 屏空间边长无相机参数给 UNVERIFIED 不冒充; 无矩阵时用透视
//     近似式(边长按垂直视线估, 是上界, 不含透视缩短)。
//   - 轮廓误差用边界边/剪影边(相机可见性翻转边)转角统计近似,
//     不是渲染轮廓像素误差; 闭合网格无相机时无剪影边可评,
//     给 UNVERIFIED。方形有意直角轮廓会被判高转角, 须声明放宽。
//   - 拓扑按位置量化合并重合顶点(接缝复制顶点视为同一点),
//     量化容差 span*1e-6; 近而不重合的裂缝检不出, 属另一诊断。
// 阈值: 全部给范围 + 起始档并标 tuned(单题经验, 跨题未标定),
//   surfaceQualityStart() 返回范围表, opts.thresholds 逐项覆盖
//   起始档。不定死值: 阈值是提问工具, 不是合格线合同。

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clamp01 = v => clamp(v, 0, 1);
const DEG = 180 / Math.PI;
const isNum = v => typeof v === 'number' && Number.isFinite(v);

// ---- 阈值范围/起始档(tuned) ----
// 每项 {range:[warn 下沿, warn 上沿], start, failRange, failStart,
// unit, provenance:'tuned'}。start 是默认判定档, range 是按题材
// (生物软体取严/机械硬边取宽)可调区间, 超出区间须自声明理由。
export function surfaceQualityStart() {
  const t = (range, start, failRange, failStart, unit) =>
    ({ range, start, failRange, failStart, unit, provenance: 'tuned' });
  return {
    curvatureDihedralP95Deg: t([20, 40], 30, [45, 75], 60, 'deg'),
    curvatureHotEdgeFraction: t([0.01, 0.05], 0.02, [0.05, 0.2], 0.1, 'ratio'),
    triangleQualityP5: t([0.2, 0.45], 0.3, [0.05, 0.2], 0.1, 'q'),
    degenerateFraction: t([0, 0.001], 0, [0, 0.01], 0, 'ratio'),
    sliverFraction: t([0.02, 0.1], 0.05, [0.1, 0.3], 0.2, 'ratio'),
    normalJumpMaxDeg: t([18, 35], 25, [35, 60], 40, 'deg'),
    seamNormalJumpDeg: t([25, 45], 35, [45, 90], 60, 'deg'),
    selfIntersectionCount: t([0, 0], 0, [0, 4], 0, 'count'),
    screenEdgeP95Px: t([32, 128], 64, [128, 384], 192, 'px'),
    silhouetteTurnP95Deg: t([15, 35], 25, [35, 70], 45, 'deg'),
    silhouetteTurnMaxDeg: t([45, 90], 60, [70, 135], 90, 'deg'),
    maxSelfIntersectionChecks: t([50000, 1000000], 300000,
      [50000, 1000000], 300000, 'pairs'),
    note: '全部 tuned 起始档: 生物软体曲面取 range 下沿, 机械硬边/' +
      '有意直角轮廓取上沿或 opts.thresholds 覆盖并声明; 跨题未标定',
  };
}
function resolveThresholds(overrides = {}) {
  const start = surfaceQualityStart();
  const used = {};
  for (const k of Object.keys(start)) {
    if (k === 'note') continue;
    used[k] = isNum(overrides[k]) ? overrides[k] : start[k].start;
  }
  return { used, ranges: start };
}

// ---- 输入归一化 ----
// 返回 {positions:Float64Array 扁平, normals|null, indices:Array,
// vertexCount, errors:[], invalidVertices}。异常输入不抛错:
// 空 -> vertexCount 0; 非有限坐标计数并保留(相关三角形后续剔除)。
function flattenVec3(input) {
  if (!input) return null;
  const arr = input.array ?? input;
  if (!arr || typeof arr.length !== 'number') return null;
  if (arr.length && Array.isArray(arr[0])) {
    const out = [];
    for (const v of arr) out.push(v?.[0], v?.[1], v?.[2]);
    return out;
  }
  return Array.from(arr);
}
function flattenIndex(input) {
  if (!input) return null;
  const arr = input.array ?? input;
  if (!arr || typeof arr.length !== 'number') return null;
  return Array.from(arr);
}
export function normalizeSurfaceGeometry(geometry) {
  const errors = [];
  if (!geometry || (typeof geometry !== 'object' && !Array.isArray(geometry)))
    return { positions: new Float64Array(0), normals: null, indices: [],
      vertexCount: 0, invalidVertices: 0, errors: ['empty-input'] };
  let posRaw, norRaw, idxRaw;
  if (Array.isArray(geometry)) {
    posRaw = geometry;
  } else {
    const getAttr = name => {
      try { return geometry.getAttribute?.(name) ?? null; }
      catch { return null; }
    };
    posRaw = getAttr('position') ?? geometry.attributes?.position ??
      geometry.position ?? geometry.positions ?? null;
    norRaw = getAttr('normal') ?? geometry.attributes?.normal ??
      geometry.normal ?? geometry.normals ?? null;
    let idxObj = null;
    try { idxObj = geometry.getIndex?.() ?? null; } catch { idxObj = null; }
    idxRaw = idxObj ?? geometry.index ?? geometry.indices ??
      geometry.indexArray ?? null;
  }
  const posFlat = flattenVec3(posRaw) ?? [];
  const vertexCount = Math.floor(posFlat.length / 3);
  if (posFlat.length % 3) errors.push('position-length-not-multiple-of-3');
  const positions = new Float64Array(vertexCount * 3);
  let invalidVertices = 0;
  for (let i = 0; i < vertexCount; i++) {
    let bad = false;
    for (let k = 0; k < 3; k++) {
      const v = posFlat[i * 3 + k];
      positions[i * 3 + k] = isNum(v) ? v : 0;
      if (!isNum(v)) bad = true;
    }
    if (bad) invalidVertices++;
  }
  let normals = null;
  const norFlat = flattenVec3(norRaw);
  if (norFlat) {
    if (Math.floor(norFlat.length / 3) === vertexCount && vertexCount > 0) {
      normals = new Float64Array(vertexCount * 3);
      for (let i = 0; i < vertexCount * 3; i++)
        normals[i] = isNum(norFlat[i]) ? norFlat[i] : 0;
    } else errors.push('normal-count-mismatch-ignored');
  }
  let indices = flattenIndex(idxRaw);
  if (!indices) {
    indices = [];
    for (let i = 0; i + 2 < vertexCount; i += 3)
      indices.push(i, i + 1, i + 2);
  }
  if (indices.length % 3) errors.push('index-length-not-multiple-of-3');
  indices = indices.slice(0, Math.floor(indices.length / 3) * 3);
  return { positions, normals, indices, vertexCount,
    invalidVertices, errors };
}

// ---- 向量/统计小核 ----
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = a => Math.hypot(a[0], a[1], a[2]);
const angleDeg = (a, b) => {
  const la = len(a), lb = len(b);
  if (!(la > 0) || !(lb > 0)) return null;
  return Math.acos(clamp(dot(a, b) / (la * lb), -1, 1)) * DEG;
};
function stats(values) {
  const v = values.filter(isNum).sort((a, b) => a - b);
  if (!v.length) return { count: 0, mean: null, p5: null, p50: null,
    p95: null, min: null, max: null };
  const pct = q => v[clamp(Math.floor(q * (v.length - 1) + 0.5),
    0, v.length - 1)];
  return { count: v.length,
    mean: v.reduce((s, x) => s + x, 0) / v.length,
    p5: pct(0.05), p50: pct(0.5), p95: pct(0.95),
    min: v[0], max: v[v.length - 1] };
}
const verdictRank = { PASS: 0, UNVERIFIED: 1, WARN: 2, FAIL: 3 };
function worstVerdict(list) {
  let w = 'PASS';
  for (const v of list) if (verdictRank[v] > verdictRank[w]) w = v;
  return w;
}

// ---- 内部建模: 面/边/拓扑 ----
// canon: 位置量化合并后的拓扑顶点 id(接缝复制顶点同 id)。
function buildModel(norm) {
  const { positions, normals, indices, vertexCount } = norm;
  const P = i => [positions[i * 3], positions[i * 3 + 1],
    positions[i * 3 + 2]];
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vertexCount; i++) {
    const p = P(i);
    for (let k = 0; k < 3; k++) {
      mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]);
    }
  }
  if (!vertexCount) { mn = [0, 0, 0]; mx = [0, 0, 0]; }
  const span = Math.max(len(sub(mx, mn)), 1e-12);
  const eps = Math.max(span * 1e-6, 1e-12);
  const canonOf = new Int32Array(vertexCount);
  const canonPos = [];
  const canonMembers = [];
  const keyToCanon = new Map();
  for (let i = 0; i < vertexCount; i++) {
    const p = P(i);
    const key = p.map(v => Math.round(v / eps)).join(',');
    let c = keyToCanon.get(key);
    if (c === undefined) {
      c = canonPos.length;
      keyToCanon.set(key, c);
      canonPos.push(p); canonMembers.push([]);
    }
    canonOf[i] = c; canonMembers[c].push(i);
  }
  const faces = [];
  let invalidTriangles = 0, degenerateTriangles = 0;
  const triTotal = indices.length / 3;
  for (let t = 0; t < triTotal; t++) {
    const idx = [indices[t * 3], indices[t * 3 + 1], indices[t * 3 + 2]];
    if (!idx.every(i => Number.isInteger(i) && i >= 0 && i < vertexCount)) {
      invalidTriangles++; continue;
    }
    const pts = idx.map(P);
    const e0 = sub(pts[1], pts[0]), e1 = sub(pts[2], pts[0]),
      e2 = sub(pts[2], pts[1]);
    const cr = cross(e0, e1), crLen = len(cr);
    const area = 0.5 * crLen;
    const edges = [len(e0), len(e2), len(e1)];
    const repeated = idx[0] === idx[1] || idx[1] === idx[2] ||
      idx[0] === idx[2] ||
      canonOf[idx[0]] === canonOf[idx[1]] ||
      canonOf[idx[1]] === canonOf[idx[2]] ||
      canonOf[idx[0]] === canonOf[idx[2]];
    // 质量 q=4√3·A/(a²+b²+c²): 等边 1, 退化 0(尺度无关)
    const denom = edges[0] ** 2 + edges[1] ** 2 + edges[2] ** 2;
    const quality = denom > 0 ? 4 * Math.sqrt(3) * area / denom : 0;
    const degenerate = repeated || !(area > 1e-14 * span * span) ||
      quality < 0.01;
    if (degenerate) degenerateTriangles++;
    const minEdge = Math.min(...edges), maxEdge = Math.max(...edges);
    faces.push({ index: t, idx, canon: idx.map(i => canonOf[i]), pts,
      normal: crLen > 0 ? cr.map(v => v / crLen) : [0, 0, 0],
      area, edges, quality, degenerate,
      aspect: minEdge > 0 ? maxEdge / minEdge : Infinity,
      centroid: [(pts[0][0] + pts[1][0] + pts[2][0]) / 3,
        (pts[0][1] + pts[1][1] + pts[2][1]) / 3,
        (pts[0][2] + pts[1][2] + pts[2][2]) / 3],
      bboxMin: [0, 1, 2].map(k => Math.min(...pts.map(p => p[k]))),
      bboxMax: [0, 1, 2].map(k => Math.max(...pts.map(p => p[k]))) });
  }
  // 边表(canon 拓扑): 边界=1 面, 内部=2 面, 非流形 >2 面
  const edgeMap = new Map();
  faces.forEach((f, fi) => {
    for (let e = 0; e < 3; e++) {
      const a = f.canon[e], b = f.canon[(e + 1) % 3];
      if (a === b) continue;
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      let rec = edgeMap.get(key);
      if (!rec) {
        rec = { a: Math.min(a, b), b: Math.max(a, b), faces: [],
          length: len(sub(canonPos[a], canonPos[b])) };
        edgeMap.set(key, rec);
      }
      rec.faces.push(fi);
    }
  });
  const edges = [...edgeMap.values()];
  // canon 邻接(拉普拉斯伞形邻居)
  const neighbors = canonPos.map(() => new Set());
  for (const e of edges) { neighbors[e.a].add(e.b); neighbors[e.b].add(e.a); }
  return { P, positions, normals, vertexCount, span, bbox: { min: mn, max: mx },
    canonOf, canonPos, canonMembers, faces, edges, neighbors,
    triTotal, invalidTriangles, degenerateTriangles };
}

// ---- 六项指标 ----

function curvatureMetric(m, th) {
  const dihedrals = [];
  let hot = 0, interior = 0;
  for (const e of m.edges) {
    if (e.faces.length !== 2) continue;
    const ang = angleDeg(m.faces[e.faces[0]].normal,
      m.faces[e.faces[1]].normal);
    if (ang === null) continue;
    interior++; dihedrals.push(ang);
    if (ang > 60) hot++;
  }
  // 伞形拉普拉斯: |邻居均值-自身| / 平均边长, 无量纲曲率代理
  const lapPerCanon = new Float64Array(m.canonPos.length);
  const lapValues = [];
  m.canonPos.forEach((p, c) => {
    const nb = [...m.neighbors[c]];
    if (!nb.length) return;
    const avg = [0, 0, 0]; let edgeSum = 0;
    for (const n of nb) {
      for (let k = 0; k < 3; k++) avg[k] += m.canonPos[n][k] / nb.length;
      edgeSum += len(sub(m.canonPos[n], p));
    }
    const meanEdge = edgeSum / nb.length;
    const v = meanEdge > 0 ? len(sub(avg, p)) / meanEdge : 0;
    lapPerCanon[c] = v; lapValues.push(v);
  });
  const d = stats(dihedrals), lap = stats(lapValues);
  const hotFraction = interior ? hot / interior : null;
  const reasons = [];
  let verdict = 'PASS';
  if (!interior) { verdict = 'UNVERIFIED';
    reasons.push('无内部边(单面/全边界), 二面角曲率无从评估'); }
  else {
    if (d.p95 > th.curvatureDihedralP95Deg) {
      verdict = 'WARN';
      reasons.push(`二面角 p95 ${d.p95.toFixed(1)}° > 起始档 ` +
        `${th.curvatureDihedralP95Deg}°: 曲率变化快于采样, 疑硬折线`);
    }
    if (hotFraction > th.curvatureHotEdgeFraction) {
      verdict = worstVerdict([verdict, 'WARN']);
      reasons.push(`>60° 热边占比 ${(hotFraction * 100).toFixed(1)}% ` +
        `> ${(th.curvatureHotEdgeFraction * 100).toFixed(1)}%`);
    }
    if (d.p95 > surfaceQualityStart().curvatureDihedralP95Deg.failStart &&
        th.curvatureDihedralP95Deg <=
          surfaceQualityStart().curvatureDihedralP95Deg.start) {
      verdict = 'FAIL';
      reasons.push(`二面角 p95 ${d.p95.toFixed(1)}° 超 FAIL 起始档 ` +
        `${surfaceQualityStart().curvatureDihedralP95Deg.failStart}°: ` +
        '折幅过大或采样严重不足');
    }
  }
  return { verdict, reasons, dihedralDeg: d, laplacian: lap,
    lapPerCanon, hotEdgeCount: hot, interiorEdgeCount: interior,
    hotEdgeFraction: hotFraction,
    hint: '加密折线区采样 / 减小单步折幅 / 平滑曲率梯度; 有意硬边' +
      '用 opts.thresholds 放宽并声明' };
}

function triangleQualityMetric(m, th) {
  const qs = m.faces.map(f => f.quality);
  const q = stats(qs);
  const aspects = stats(m.faces.map(f => f.aspect).filter(isNum));
  const slivers = m.faces.filter(f => !f.degenerate && f.quality < 0.2).length;
  const total = m.faces.length;
  const degenerateFraction = total ? m.degenerateTriangles / total : null;
  const sliverFraction = total ? slivers / total : null;
  const reasons = [];
  let verdict = 'PASS';
  if (!total) { verdict = 'UNVERIFIED'; reasons.push('无有效三角形'); }
  else {
    if (degenerateFraction > th.degenerateFraction) {
      verdict = 'FAIL';
      reasons.push(`退化三角形 ${m.degenerateTriangles}/${total}` +
        `(q<0.01/零面积/重合顶点): 法线与插值在此不可靠`);
    }
    if (q.p5 !== null && q.p5 < th.triangleQualityP5) {
      verdict = worstVerdict([verdict, 'WARN']);
      reasons.push(`质量 q 的 p5 ${q.p5.toFixed(3)} < 起始档 ` +
        `${th.triangleQualityP5}: 大量细长三角`);
    }
    if (sliverFraction > th.sliverFraction) {
      verdict = worstVerdict([verdict, 'WARN']);
      reasons.push(`细长三角(q<0.2)占比 ` +
        `${(sliverFraction * 100).toFixed(1)}% 过高`);
    }
  }
  return { verdict, reasons, quality: q, aspectRatio: aspects,
    degenerateCount: m.degenerateTriangles, degenerateFraction,
    sliverCount: slivers, sliverFraction, triangleCount: total,
    hint: '重剖分/边翻转消除退化与细长三角; 参数曲面极点汇聚处' +
      '改拓扑(扇形并点)而非留零面积面' };
}

function normalContinuityMetric(m, th, curvature) {
  const reasons = [];
  let verdict = 'PASS';
  const hasNormals = !!m.normals;
  const vertexFaceAngles = [];
  let zeroNormals = 0;
  if (hasNormals) {
    const incident = Array.from({ length: m.vertexCount }, () => []);
    m.faces.forEach(f => f.idx.forEach(i => incident[i].push(f)));
    for (let i = 0; i < m.vertexCount; i++) {
      const n = [m.normals[i * 3], m.normals[i * 3 + 1],
        m.normals[i * 3 + 2]];
      if (!(len(n) > 0)) { if (incident[i].length) zeroNormals++; continue; }
      let worst = null;
      for (const f of incident[i]) {
        const a = angleDeg(n, f.normal);
        if (a !== null) worst = worst === null ? a : Math.max(worst, a);
      }
      if (worst !== null) vertexFaceAngles.push(worst);
    }
  }
  // 接缝跳变: 同一 canon 点的复制顶点法线两两夹角
  let seamMax = null, seamPairs = 0;
  if (hasNormals) {
    for (const members of m.canonMembers) {
      if (members.length < 2) continue;
      const cap = Math.min(members.length, 64);
      for (let i = 0; i < cap; i++) for (let j = i + 1; j < cap; j++) {
        const a = members[i], b = members[j];
        const ang = angleDeg(
          [m.normals[a * 3], m.normals[a * 3 + 1], m.normals[a * 3 + 2]],
          [m.normals[b * 3], m.normals[b * 3 + 1], m.normals[b * 3 + 2]]);
        if (ang === null) continue;
        seamPairs++;
        seamMax = seamMax === null ? ang : Math.max(seamMax, ang);
      }
    }
  }
  const vf = stats(vertexFaceAngles);
  const failStart = surfaceQualityStart().normalJumpMaxDeg.failStart;
  const seamFail = surfaceQualityStart().seamNormalJumpDeg.failStart;
  if (!m.faces.length) { verdict = 'UNVERIFIED';
    reasons.push('无有效三角形'); }
  else if (hasNormals) {
    if (vf.max !== null && vf.max > th.normalJumpMaxDeg) {
      verdict = 'WARN';
      reasons.push(`顶点法线与入射面法线最大夹角 ${vf.max.toFixed(1)}° ` +
        `> 起始档 ${th.normalJumpMaxDeg}°: 平滑法线跨硬折`);
    }
    if (vf.max !== null && vf.max > Math.max(failStart,
        th.normalJumpMaxDeg)) {
      verdict = 'FAIL';
      reasons.push(`法线跳变 ${vf.max.toFixed(1)}° 超 FAIL 起始档 ` +
        `${failStart}°: 灰模硬折线/明暗断裂来源`);
    }
    if (seamMax !== null && seamMax > th.seamNormalJumpDeg) {
      verdict = worstVerdict([verdict, 'WARN']);
      reasons.push(`接缝复制顶点法线跳变 ${seamMax.toFixed(1)}° ` +
        `> 起始档 ${th.seamNormalJumpDeg}°`);
    }
    if (seamMax !== null && seamMax > Math.max(seamFail,
        th.seamNormalJumpDeg)) {
      verdict = 'FAIL';
      reasons.push(`接缝法线跳变 ${seamMax.toFixed(1)}° 超 FAIL ` +
        `起始档 ${seamFail}°: 分裂硬边未声明或折幅过大`);
    }
    if (zeroNormals) {
      verdict = worstVerdict([verdict, 'WARN']);
      reasons.push(`${zeroNormals} 个顶点法线为零向量`);
    }
  } else {
    // 无顶点法线: 退化为面法线二面角代理, 结论强度打折声明
    const d = curvature.dihedralDeg;
    if (d.max === null) { verdict = 'UNVERIFIED';
      reasons.push('无顶点法线且无内部边, 法线连续性无从评估'); }
    else if (d.p95 > th.normalJumpMaxDeg) {
      verdict = 'WARN';
      reasons.push(`无顶点法线, 以二面角 p95 ${d.p95.toFixed(1)}° ` +
        '代理法线跳变(approx, 补法线后复测)');
    }
  }
  return { verdict, reasons,
    source: hasNormals ? 'vertex-normals' : 'face-dihedral-proxy',
    vertexFaceAngleDeg: vf, seamMaxJumpDeg: seamMax,
    seamPairCount: seamPairs, zeroNormalCount: zeroNormals,
    hint: '折线区加密并重算法线 / 有意硬边拆分顶点并声明 / ' +
      '接缝焊接法线; 不要靠材质平滑掩盖几何折' };
}

// 三角形相交: 边-面严格内点穿越 + 共面投影 SAT(approx)
function segmentHitsTriangle(p0, p1, tri, eps) {
  const dir = sub(p1, p0);
  const e1 = sub(tri[1], tri[0]), e2 = sub(tri[2], tri[0]);
  const pv = cross(dir, e2);
  const det = dot(e1, pv);
  if (Math.abs(det) < eps) return false;
  const inv = 1 / det;
  const tv = sub(p0, tri[0]);
  // 重心坐标允许落在对方边上(对称穿越点常在边上), 但 t 必须
  // 严格内点: 相邻面只在共享边/顶点相接, t 在端点被排除防误报
  const u = dot(tv, pv) * inv;
  if (u < -1e-7 || u > 1 + 1e-7) return false;
  const qv = cross(tv, e1);
  const v = dot(dir, qv) * inv;
  if (v < -1e-7 || u + v > 1 + 1e-7) return false;
  const t = dot(e2, qv) * inv;
  return t > 1e-7 && t < 1 - 1e-7;
}
function coplanarOverlap(A, B, normal, eps) {
  const axis = Math.abs(normal[0]) > Math.abs(normal[1])
    ? (Math.abs(normal[0]) > Math.abs(normal[2]) ? 0 : 2)
    : (Math.abs(normal[1]) > Math.abs(normal[2]) ? 1 : 2);
  const proj = pts => pts.map(p =>
    [p[(axis + 1) % 3], p[(axis + 2) % 3]]);
  const a2 = proj(A), b2 = proj(B);
  const axes = [];
  for (const tri of [a2, b2]) for (let i = 0; i < 3; i++) {
    const e = [tri[(i + 1) % 3][0] - tri[i][0],
      tri[(i + 1) % 3][1] - tri[i][1]];
    axes.push([-e[1], e[0]]);
  }
  for (const ax of axes) {
    const la = Math.hypot(ax[0], ax[1]);
    if (!(la > 0)) continue;
    const range = tri => {
      const ds = tri.map(p => (p[0] * ax[0] + p[1] * ax[1]) / la);
      return [Math.min(...ds), Math.max(...ds)];
    };
    const ra = range(a2), rb = range(b2);
    if (Math.min(ra[1], rb[1]) - Math.max(ra[0], rb[0]) <= eps)
      return false; // 分离或仅相切
  }
  return true;
}
function trianglesIntersect(fa, fb, span) {
  const eps = Math.max(span * 1e-10, 1e-14);
  for (let k = 0; k < 3; k++) {
    if (fa.bboxMin[k] > fb.bboxMax[k] + eps ||
        fb.bboxMin[k] > fa.bboxMax[k] + eps) return false;
  }
  const A = fa.pts, B = fb.pts;
  for (let i = 0; i < 3; i++) {
    if (segmentHitsTriangle(A[i], A[(i + 1) % 3], B, eps)) return true;
    if (segmentHitsTriangle(B[i], B[(i + 1) % 3], A, eps)) return true;
  }
  // 共面: 两面法线平行且 B 顶点都在 A 平面内 -> 投影重叠判定
  if (Math.abs(dot(fa.normal, fb.normal)) > 1 - 1e-9 &&
      len(fa.normal) > 0) {
    const d = Math.abs(dot(sub(B[0], A[0]), fa.normal));
    if (d <= Math.max(span * 1e-9, 1e-12))
      return coplanarOverlap(A, B, fa.normal, eps);
  }
  return false;
}
function selfIntersectionMetric(m, th, opts) {
  const maxChecks = isNum(opts.maxSelfIntersectionChecks)
    ? opts.maxSelfIntersectionChecks : th.maxSelfIntersectionChecks;
  const faces = m.faces.filter(f => !f.degenerate);
  const n = faces.length;
  const reasons = [];
  if (n < 2) return { verdict: 'UNVERIFIED',
    reasons: ['有效三角形不足 2, 自相交无从评估'], count: 0,
    checkedPairs: 0, candidatePairs: 0, truncated: false,
    sampled: false, pairs: [],
    hint: '补齐几何后复测' };
  // 包围盒均匀网格粗筛: 大面进 overflow 与全部面配对
  const cellsPerAxis = clamp(Math.round(Math.cbrt(n) * 2), 8, 64);
  const cell = Math.max(m.span / cellsPerAxis, 1e-12);
  const grid = new Map(), overflow = [];
  faces.forEach((f, i) => {
    const lo = f.bboxMin.map(v => Math.floor((v - m.bbox.min[0]) / cell));
    const hi = f.bboxMax.map(v => Math.floor((v - m.bbox.min[0]) / cell));
    // 注: 三轴共用 min[0] 原点只影响分桶一致性, 不影响正确性
    let cells = 1;
    for (let k = 0; k < 3; k++) cells *= (hi[k] - lo[k] + 1);
    if (cells > 512) { overflow.push(i); return; }
    for (let x = lo[0]; x <= hi[0]; x++)
      for (let y = lo[1]; y <= hi[1]; y++)
        for (let z = lo[2]; z <= hi[2]; z++) {
          const key = `${x},${y},${z}`;
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key).push(i);
        }
  });
  const candidateSet = new Set();
  let truncated = false;
  const addPair = (i, j) => {
    if (i === j || truncated) return;
    const a = Math.min(i, j), b = Math.max(i, j);
    const key = a * n + b;
    if (candidateSet.has(key)) return;
    if (candidateSet.size >= maxChecks) { truncated = true; return; }
    candidateSet.add(key);
  };
  for (const bucket of grid.values())
    for (let i = 0; i < bucket.length && !truncated; i++)
      for (let j = i + 1; j < bucket.length && !truncated; j++)
        addPair(bucket[i], bucket[j]);
  for (const i of overflow)
    for (let j = 0; j < n && !truncated; j++) addPair(i, j);
  let count = 0, checked = 0;
  const pairs = [];
  for (const key of candidateSet) {
    const a = Math.floor(key / n), b = key % n;
    checked++;
    if (trianglesIntersect(faces[a], faces[b], m.span)) {
      count++;
      if (pairs.length < 32)
        pairs.push([faces[a].index, faces[b].index]);
    }
  }
  let verdict = 'PASS';
  if (count > th.selfIntersectionCount) {
    verdict = 'FAIL';
    reasons.push(`检出自相交三角形对 ${count} 对` +
      (truncated ? '(截断下限, 实际更多)' : '') +
      ': 折幅穿过自身或部件穿插');
  } else if (truncated) {
    verdict = 'UNVERIFIED';
    reasons.push(`候选对超上限 ${maxChecks} 已截断, 零检出不冒充 ` +
      'PASS; 提高 opts.maxSelfIntersectionChecks 或分块审计');
  }
  return { verdict, reasons, count, checkedPairs: checked,
    candidatePairs: candidateSet.size, truncated,
    sampled: truncated, maxChecks, pairs,
    hint: '减小折幅/错开穿插部件/自碰撞修正; 有意穿插(插接结构)' +
      '用 opts.thresholds.selfIntersectionCount 声明容忍数' };
}

function screenSpaceMetric(m, th, opts) {
  const cam = opts.camera;
  const base = { hint: '近景边过长说明采样密度不足以表达曲率: ' +
    '按屏空间边长目标加密(起始档 p95 见阈值表), 或确认该面为平面' };
  if (!cam) return { ...base, verdict: 'UNVERIFIED',
    reasons: ['无相机参数(opts.camera), 屏空间边长不冒充评估'],
    edgePx: stats([]), method: null };
  const height = cam.viewportHeightPx ?? cam.heightPx ?? cam.height;
  const width = cam.viewportWidthPx ?? cam.widthPx ?? cam.width ??
    (height && cam.aspect ? height * cam.aspect : height);
  const px = [];
  let method = null, skipped = 0;
  const edgeEnds = m.edges.map(e =>
    [m.canonPos[e.a], m.canonPos[e.b], e.length]);
  if (Array.isArray(cam.projectionMatrix) &&
      (Array.isArray(cam.viewMatrix) || Array.isArray(cam.modelViewMatrix)) &&
      height > 0 && width > 0) {
    method = 'matrix-exact';
    const mul = (M, p) => {
      const [x, y, z] = p;
      return [M[0] * x + M[4] * y + M[8] * z + M[12],
        M[1] * x + M[5] * y + M[9] * z + M[13],
        M[2] * x + M[6] * y + M[10] * z + M[14],
        M[3] * x + M[7] * y + M[11] * z + M[15]];
    };
    const view = cam.modelViewMatrix ?? cam.viewMatrix;
    const project = p => {
      const v = mul(view, p), c = mul(cam.projectionMatrix,
        [v[0], v[1], v[2]]);
      // mul 对齐次分量近似: 投影矩阵 w 行由 z 项主导, 用完整式重算
      const w = cam.projectionMatrix[3] * v[0] +
        cam.projectionMatrix[7] * v[1] +
        cam.projectionMatrix[11] * v[2] + cam.projectionMatrix[15];
      if (!(w > 1e-12)) return null;
      return [(c[0] / w * 0.5 + 0.5) * width,
        (0.5 - c[1] / w * 0.5) * height];
    };
    for (const [a, b] of edgeEnds) {
      const pa = project(a), pb = project(b);
      if (!pa || !pb) { skipped++; continue; }
      px.push(Math.hypot(pb[0] - pa[0], pb[1] - pa[1]));
    }
  } else if (Array.isArray(cam.position) && height > 0 &&
      (isNum(cam.fovDeg) || isNum(cam.fov))) {
    method = 'perspective-approx-upper-bound';
    const fov = (cam.fovDeg ?? cam.fov) * Math.PI / 180;
    const focalPx = (height / 2) / Math.tan(fov / 2);
    for (const [a, b, length] of edgeEnds) {
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2,
        (a[2] + b[2]) / 2];
      const dist = len(sub(mid, cam.position));
      if (!(dist > 1e-9)) { skipped++; continue; }
      px.push(length * focalPx / dist);
    }
  } else if (height > 0 && isNum(cam.orthographicHeight)) {
    method = 'orthographic';
    const scale = height / cam.orthographicHeight;
    for (const [, , length] of edgeEnds) px.push(length * scale);
  } else {
    return { ...base, verdict: 'UNVERIFIED',
      reasons: ['相机参数不完整: 需 position+fovDeg+viewportHeightPx,' +
        '或 projectionMatrix+viewMatrix+视口, 或 orthographicHeight+视口'],
      edgePx: stats([]), method: null };
  }
  const s = stats(px);
  const reasons = [];
  let verdict = 'PASS';
  if (!s.count) { verdict = 'UNVERIFIED';
    reasons.push('无边可投影(空几何或全在相机后)'); }
  else {
    if (s.p95 > th.screenEdgeP95Px) {
      verdict = 'WARN';
      reasons.push(`屏空间边长 p95 ${s.p95.toFixed(1)}px > 起始档 ` +
        `${th.screenEdgeP95Px}px(${method}): 近景采样偏粗`);
    }
    const failStart = surfaceQualityStart().screenEdgeP95Px.failStart;
    if (s.p95 > Math.max(failStart, th.screenEdgeP95Px)) {
      verdict = 'FAIL';
      reasons.push(`屏空间边长 p95 ${s.p95.toFixed(1)}px 超 FAIL ` +
        `起始档 ${failStart}px: 轮廓/折线必然显形`);
    }
  }
  return { ...base, verdict, reasons, edgePx: s, method,
    skippedEdges: skipped };
}

function silhouetteMetric(m, th, opts) {
  const cam = opts.camera;
  const camPos = Array.isArray(cam?.position) ? cam.position : null;
  const viewDir = Array.isArray(cam?.viewDirection)
    ? cam.viewDirection : null; // 表面指向相机的方向(平行光式)
  const selected = [];
  let boundaryCount = 0, silhouetteCount = 0;
  for (const e of m.edges) {
    if (e.faces.length === 1) {
      selected.push(e); boundaryCount++; continue;
    }
    if (e.faces.length === 2 && (camPos || viewDir)) {
      const mid = [(m.canonPos[e.a][0] + m.canonPos[e.b][0]) / 2,
        (m.canonPos[e.a][1] + m.canonPos[e.b][1]) / 2,
        (m.canonPos[e.a][2] + m.canonPos[e.b][2]) / 2];
      const toCam = camPos ? sub(camPos, mid) : viewDir;
      const s0 = dot(m.faces[e.faces[0]].normal, toCam);
      const s1 = dot(m.faces[e.faces[1]].normal, toCam);
      if ((s0 > 0) !== (s1 > 0)) { selected.push(e); silhouetteCount++; }
    }
  }
  const adjacency = new Map();
  for (const e of selected) {
    if (!adjacency.has(e.a)) adjacency.set(e.a, []);
    if (!adjacency.has(e.b)) adjacency.set(e.b, []);
    adjacency.get(e.a).push(e.b);
    adjacency.get(e.b).push(e.a);
  }
  // 转角在投影平面内量: 剪影是屏幕概念, 三角化剪影链在 3D 里
  // 天然锯齿(阶梯边转角不随加密消失), 投影后才对应可见折线;
  // 无相机时边界边退回 3D 转角(设计曲线, 转角本身有意义)。
  let basis = null;
  const viewAxis = camPos
    ? sub(camPos, [(m.bbox.min[0] + m.bbox.max[0]) / 2,
        (m.bbox.min[1] + m.bbox.max[1]) / 2,
        (m.bbox.min[2] + m.bbox.max[2]) / 2])
    : viewDir;
  if (viewAxis && len(viewAxis) > 0) {
    const w = viewAxis.map(v => v / len(viewAxis));
    const helper = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u0 = cross(helper, w), u = u0.map(v => v / len(u0));
    basis = { u, v: cross(w, u) };
  }
  const proj = p => basis ? [dot(p, basis.u), dot(p, basis.v)] : null;
  const turns = [];
  let branchPoints = 0, skippedTurns = 0;
  for (const [v, nb] of adjacency) {
    if (nb.length !== 2) { branchPoints++; continue; }
    let ang = null;
    if (basis) {
      const pv = proj(m.canonPos[v]);
      const d0 = proj(m.canonPos[nb[0]]).map((x, k) => x - pv[k]);
      const d1 = proj(m.canonPos[nb[1]]).map((x, k) => x - pv[k]);
      const l0 = Math.hypot(...d0), l1 = Math.hypot(...d1);
      if (l0 > 1e-9 * m.span && l1 > 1e-9 * m.span)
        ang = Math.acos(clamp((d0[0] * d1[0] + d0[1] * d1[1]) /
          (l0 * l1), -1, 1)) * DEG;
      else skippedTurns++;
    } else {
      ang = angleDeg(sub(m.canonPos[nb[0]], m.canonPos[v]),
        sub(m.canonPos[nb[1]], m.canonPos[v]));
    }
    if (ang !== null) turns.push(180 - ang); // 直线 0, 直角折 90
  }
  const s = stats(turns);
  const reasons = [];
  let verdict = 'PASS';
  if (turns.length < 3) {
    verdict = 'UNVERIFIED';
    reasons.push(camPos || viewDir
      ? '边界/剪影边转角样本不足 3, 轮廓折线无从评估'
      : '闭合网格无边界边且无相机剪影边, 轮廓折线不冒充评估' +
        '(传 opts.camera.position)');
  } else {
    if (s.p95 > th.silhouetteTurnP95Deg) {
      verdict = 'WARN';
      reasons.push(`轮廓转角 p95 ${s.p95.toFixed(1)}° > 起始档 ` +
        `${th.silhouetteTurnP95Deg}°: 轮廓折线显形(approx)`);
    }
    const failP95 = surfaceQualityStart().silhouetteTurnP95Deg.failStart;
    const failMax = surfaceQualityStart().silhouetteTurnMaxDeg.failStart;
    if (s.p95 > Math.max(failP95, th.silhouetteTurnP95Deg) ||
        s.max > Math.max(failMax, th.silhouetteTurnMaxDeg)) {
      verdict = 'FAIL';
      reasons.push(`轮廓转角 p95 ${s.p95.toFixed(1)}°/max ` +
        `${s.max.toFixed(1)}° 超 FAIL 起始档: 轮廓硬折`);
    } else if (s.max > th.silhouetteTurnMaxDeg) {
      verdict = worstVerdict([verdict, 'WARN']);
      reasons.push(`轮廓最大转角 ${s.max.toFixed(1)}° > 起始档 ` +
        `${th.silhouetteTurnMaxDeg}°`);
    }
  }
  return { verdict, reasons, turnDeg: s,
    boundaryEdgeCount: boundaryCount,
    silhouetteEdgeCount: silhouetteCount,
    evaluatedVertices: turns.length, branchPoints, skippedTurns,
    turnSpace: basis ? 'projected' : '3d-boundary',
    hint: '轮廓区加密采样使转角摊匀; 有意直角轮廓(方形/机械件)' +
      '用 opts.thresholds 放宽并声明' };
}

// ---- 主审计 ----
// auditSurfaceQuality(geometry, opts) -> 六项指标 + 总判定。
// opts: {camera, thresholds:{...起始档覆盖}, maxSelfIntersectionChecks}
// 总判定: 任一 FAIL -> FAIL; 否则任一 WARN -> WARN; 否则任一
// UNVERIFIED -> UNVERIFIED(不完整不冒充 PASS, complete=false);
// 全 PASS -> PASS。空输入 UNVERIFIED, 非有限坐标/坏索引 FAIL。
export function auditSurfaceQuality(geometry, opts = {}) {
  const { used: th, ranges } = resolveThresholds(opts.thresholds ?? {});
  const norm = normalizeSurfaceGeometry(geometry);
  const m = buildModel(norm);
  const notes = [
    'approx: 曲率=二面角+伞形拉普拉斯离散近似, 非解析主曲率',
    'approx: 自相交网格粗筛+三角相交, 截断时零检出=UNVERIFIED',
    'approx: 屏空间边长无矩阵时为透视上界近似, 无相机=UNVERIFIED',
    'approx: 轮廓误差=边界/剪影边转角统计, 非渲染像素误差',
    '阈值全部 tuned 起始档(见 thresholdRanges), 按题材覆盖并声明',
  ];
  if (!norm.vertexCount || !m.faces.length) {
    const empty = { verdict: 'UNVERIFIED',
      reasons: ['空几何或无有效三角形, 六项均无从评估'] };
    return { verdict: 'UNVERIFIED', complete: false,
      vertexCount: norm.vertexCount, triangleCount: 0,
      validTriangleCount: 0, span: m.span, bbox: m.bbox,
      metrics: { curvature: empty, triangleQuality: empty,
        normalContinuity: empty, selfIntersection: empty,
        screenSpaceEdgeLength: empty, silhouette: empty },
      summary: { fail: [], warn: [],
        unverified: ['curvature', 'triangleQuality',
          'normalContinuity', 'selfIntersection',
          'screenSpaceEdgeLength', 'silhouette'],
        reasons: empty.reasons },
      thresholds: th, thresholdRanges: ranges, notes,
      errors: norm.errors, invalidVertices: norm.invalidVertices,
      invalidTriangles: m.invalidTriangles };
  }
  const curvature = curvatureMetric(m, th);
  const metrics = {
    curvature,
    triangleQuality: triangleQualityMetric(m, th),
    normalContinuity: normalContinuityMetric(m, th, curvature),
    selfIntersection: selfIntersectionMetric(m, th, opts),
    screenSpaceEdgeLength: screenSpaceMetric(m, th, opts),
    silhouette: silhouetteMetric(m, th, opts),
  };
  delete metrics.curvature.lapPerCanon; // 内部数组不进报告(热力另取)
  const fail = [], warn = [], unverified = [], reasons = [];
  for (const [k, metric] of Object.entries(metrics)) {
    if (metric.verdict === 'FAIL') fail.push(k);
    else if (metric.verdict === 'WARN') warn.push(k);
    else if (metric.verdict === 'UNVERIFIED') unverified.push(k);
    for (const r of metric.reasons ?? []) reasons.push(`${k}: ${r}`);
  }
  let verdict = fail.length ? 'FAIL' : warn.length ? 'WARN'
    : unverified.length ? 'UNVERIFIED' : 'PASS';
  if (norm.invalidVertices > 0 || m.invalidTriangles > 0) {
    verdict = 'FAIL';
    reasons.unshift(`input: 非有限坐标顶点 ${norm.invalidVertices} 个,` +
      `坏索引三角形 ${m.invalidTriangles} 个`);
    if (!fail.includes('input')) fail.unshift('input');
  }
  const nonManifold = m.edges.filter(e => e.faces.length > 2).length;
  if (nonManifold) notes.push(
    `非流形边 ${nonManifold} 条(>2 面共边), 二面角/剪影统计跳过之`);
  return { verdict, complete: unverified.length === 0,
    vertexCount: norm.vertexCount,
    triangleCount: m.triTotal,
    validTriangleCount: m.faces.length,
    span: m.span, bbox: m.bbox, metrics,
    summary: { fail, warn, unverified, reasons },
    thresholds: th, thresholdRanges: ranges, notes,
    errors: norm.errors, invalidVertices: norm.invalidVertices,
    invalidTriangles: m.invalidTriangles,
    nonManifoldEdgeCount: nonManifold };
}

// ---- 热力顶点色 ----
// 色带: 蓝(健康)->青->绿->黄->红(病灶); 退化入射顶点品红信号
// (与 diagnostic-views 未声明显品红同约定: 信号不是配色)。
const RAMP = [[0.1, 0.25, 0.95], [0.05, 0.85, 0.95],
  [0.15, 0.85, 0.3], [0.98, 0.85, 0.1], [0.95, 0.15, 0.1]];
export function surfaceQualityHeatRamp(t) {
  const x = clamp01(isNum(t) ? t : 0) * (RAMP.length - 1);
  const i = Math.min(Math.floor(x), RAMP.length - 2);
  const f = x - i;
  return [0, 1, 2].map(k => RAMP[i][k] * (1 - f) + RAMP[i + 1][k] * f);
}
// makeSurfaceQualityHeatmapColors(geometry, opts) -> Float32Array
// (vertexCount*3, RGB 0..1)。opts.mode: 'curvature' 拉普拉斯热力 /
// 'quality' 入射三角最差质量(低=红) / 'combined'(默认) 两者取重。
// 归一化默认 p95 拉伸(热力图看分布), opts.normalize:'max' 用最大值,
// opts.curvatureScale 固定标尺(跨帧/跨件可比时用固定标尺声明)。
export function makeSurfaceQualityHeatmapColors(geometry, opts = {}) {
  const norm = normalizeSurfaceGeometry(geometry);
  const colors = new Float32Array(norm.vertexCount * 3);
  if (!norm.vertexCount) return colors;
  const m = buildModel(norm);
  const { used: th } = resolveThresholds(opts.thresholds ?? {});
  const curvature = curvatureMetric(m, th);
  const lap = curvature.lapPerCanon;
  const lapStats = stats([...lap]);
  const scale = isNum(opts.curvatureScale) && opts.curvatureScale > 0
    ? opts.curvatureScale
    : (opts.normalize === 'max' ? lapStats.max : lapStats.p95) || 1;
  const worstQuality = new Float64Array(norm.vertexCount).fill(1);
  const degenerateVertex = new Uint8Array(norm.vertexCount);
  for (const f of m.faces) for (const i of f.idx) {
    worstQuality[i] = Math.min(worstQuality[i], f.quality);
    if (f.degenerate) degenerateVertex[i] = 1;
  }
  const mode = opts.mode ?? 'combined';
  for (let i = 0; i < norm.vertexCount; i++) {
    let rgb;
    if (degenerateVertex[i]) rgb = [1, 0, 1];
    else {
      const heatC = clamp01(lap[m.canonOf[i]] / scale);
      const heatQ = clamp01(1 - worstQuality[i]);
      const heat = mode === 'curvature' ? heatC
        : mode === 'quality' ? heatQ : Math.max(heatC, heatQ);
      rgb = surfaceQualityHeatRamp(heat);
    }
    colors[i * 3] = rgb[0]; colors[i * 3 + 1] = rgb[1];
    colors[i * 3 + 2] = rgb[2];
  }
  return colors;
}
// applySurfaceQualityHeatmap(THREE, geometry, opts) -> {colors, restore}
// 也接受 applySurfaceQualityHeatmap(geometry, {THREE, ...opts})。
// 写 'color' 属性(vertexColors 材质消费); restore 还原原 color 属性。
export function applySurfaceQualityHeatmap(...args) {
  let THREE, geometry, opts;
  if (args[0] && (args[0].Float32BufferAttribute || args[0].BufferGeometry)) {
    [THREE, geometry, opts = {}] = args;
  } else {
    [geometry, opts = {}] = args;
    THREE = opts.THREE;
  }
  if (!geometry || typeof geometry !== 'object')
    throw new TypeError('applySurfaceQualityHeatmap: geometry required');
  const colors = makeSurfaceQualityHeatmapColors(geometry, opts);
  const prev = geometry.getAttribute?.('color') ??
    geometry.attributes?.color ?? null;
  const attr = THREE?.Float32BufferAttribute
    ? new THREE.Float32BufferAttribute(colors, 3)
    : { array: colors, itemSize: 3, count: colors.length / 3 };
  if (typeof geometry.setAttribute === 'function')
    geometry.setAttribute('color', attr);
  else {
    geometry.attributes = geometry.attributes ?? {};
    geometry.attributes.color = attr;
  }
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    if (typeof geometry.setAttribute === 'function' && prev)
      geometry.setAttribute('color', prev);
    else if (geometry.attributes) {
      if (prev) geometry.attributes.color = prev;
      else delete geometry.attributes.color;
    }
  };
  return { colors, restore };
}
// makeSurfaceQualityAuditor(opts) -> {audit, heatmapColors, applyHeatmap,
// thresholds} 控制器别名(与 makeDiagnosticViews 同风格): 固定
// camera/thresholds 后逐件审计生成件产物。
export function makeSurfaceQualityAuditor(baseOpts = {}) {
  return {
    thresholds: surfaceQualityStart(),
    audit: (geometry, opts = {}) =>
      auditSurfaceQuality(geometry, { ...baseOpts, ...opts }),
    heatmapColors: (geometry, opts = {}) =>
      makeSurfaceQualityHeatmapColors(geometry, { ...baseOpts, ...opts }),
    applyHeatmap: (THREE, geometry, opts = {}) =>
      applySurfaceQualityHeatmap(THREE, geometry, { ...baseOpts, ...opts }),
  };
}
export const makeSurfaceQuality = makeSurfaceQualityAuditor;
