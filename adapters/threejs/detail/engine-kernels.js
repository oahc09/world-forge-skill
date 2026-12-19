// detail/engine-kernels @bound GAMES104《现代游戏引擎》深学（PPT 22/22下载、Piccolo源码对照用户决定不编译、580断言性质/暴力真值）
// 引擎核：BVH SAH剔除/LOD屏幕误差/变换脏传播/姿态混合/固定步长/空间哈希/LRU记账/SoA-AoS/绘制排序。规格 spec/engine-architecture.md。
// 原创纯函数核零依赖（深学 kernels 原样入包，仅改文件头）；单测 tests/engine-kernels.test.mjs。
// kernels.mjs — GAMES104 核心数据结构亲手实现（零依赖，纯函数/小状态对象）
// 原创实现，用于验证理解，不抄 Piccolo 源码。
// 约定：向量 [x,y,z]；AABB {min:[x,y,z], max:[x,y,z]}；
// 平面 {n:[x,y,z], d} 表示 n·p + d >= 0 为内侧（n 不必单位化，但剔除判据与尺度无关）。
// 四元数 [x,y,z,w]。矩阵为 16 元行主序仿射矩阵。

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- AABB ----------
export const aabbOf = (min, max) => ({ min: [...min], max: [...max] });
export function aabbUnion(a, b) {
  return {
    min: [0, 1, 2].map(i => Math.min(a.min[i], b.min[i])),
    max: [0, 1, 2].map(i => Math.max(a.max[i], b.max[i])),
  };
}
export function aabbSurfaceArea(b) {
  const d = [0, 1, 2].map(i => Math.max(0, b.max[i] - b.min[i]));
  return 2 * (d[0] * d[1] + d[1] * d[2] + d[2] * d[0]);
}
export const aabbCentroid = b => [0, 1, 2].map(i => (b.min[i] + b.max[i]) / 2);
// 保守剔除不变量：AABB 与任一平面完全在外侧才剔除；相交/相切一律保留（宁多画不误剔）。
// p-vertex：沿法线方向最远的角点若仍在外侧，整盒在外侧。
export function aabbOutsideFrustum(box, planes) {
  for (const { n, d } of planes) {
    const px = n[0] >= 0 ? box.max[0] : box.min[0];
    const py = n[1] >= 0 ? box.max[1] : box.min[1];
    const pz = n[2] >= 0 ? box.max[2] : box.min[2];
    if (n[0] * px + n[1] * py + n[2] * pz + d < 0) return true;
  }
  return false;
}
// 六平面视锥（轴对齐盒形视锥，便于解析真值测试）：x∈[x0,x1] 等
export function boxFrustum([x0, y0, z0], [x1, y1, z1]) {
  return [
    { n: [1, 0, 0], d: -x0 }, { n: [-1, 0, 0], d: x1 },
    { n: [0, 1, 0], d: -y0 }, { n: [0, -1, 0], d: y1 },
    { n: [0, 0, 1], d: -z0 }, { n: [0, 0, -1], d: z1 },
  ];
}

// ---------- BVH（SAH 分箱 / 中点分割对照）----------
// items: [{id, min, max}]。节点 {bounds, left, right, ids|null, count}
// SAH 成本模型：C = Ct + (SA_L·n_L + SA_R·n_R)/SA_parent · Ci
// 直觉：随机射线/视锥命中子盒的概率 ∝ 子盒表面积（均匀方向假设下），
// 所以期望工作量按面积加权；中点分割只看几何中点，簇分布时会切出
// 「一侧挤满、一侧空旷大盒」的坏分割。分箱（binned SAH）把候选切面
// 从 O(n) 降到 B 个，构建 O(n·B) 近似最优，是工业界标准折中。
export function buildBVH(items, { maxLeaf = 4, strategy = 'sah', bins = 16 } = {}) {
  const pool = items.map(it => ({ id: it.id, bounds: aabbOf(it.min, it.max), c: aabbCentroid(it) }));
  const Ct = 1, Ci = 1;
  function build(list) {
    let bounds = list[0].bounds;
    for (let i = 1; i < list.length; i++) bounds = aabbUnion(bounds, list[i].bounds);
    const node = { bounds, left: null, right: null, ids: null, count: list.length };
    if (list.length <= maxLeaf) { node.ids = list.map(x => x.id); node.items = list; return node; }
    // 质心范围最大的轴
    let cMin = [...list[0].c], cMax = [...list[0].c];
    for (const x of list) for (let i = 0; i < 3; i++) {
      cMin[i] = Math.min(cMin[i], x.c[i]); cMax[i] = Math.max(cMax[i], x.c[i]);
    }
    let axis = 0;
    for (let i = 1; i < 3; i++) if (cMax[i] - cMin[i] > cMax[axis] - cMin[axis]) axis = i;
    const extent = cMax[axis] - cMin[axis];
    if (extent <= 1e-12) { node.ids = list.map(x => x.id); node.items = list; return node; }
    let leftList = null, rightList = null;
    if (strategy === 'midpoint') {
      const mid = (cMin[axis] + cMax[axis]) / 2;
      leftList = list.filter(x => x.c[axis] < mid);
      rightList = list.filter(x => x.c[axis] >= mid);
    } else {
      // 分箱 SAH：每箱累计 count 与 bounds，前缀/后缀扫描求最优切面
      const B = bins;
      const binCount = new Array(B).fill(0);
      const binBounds = new Array(B).fill(null);
      const scale = B / extent;
      for (const x of list) {
        let b = Math.floor((x.c[axis] - cMin[axis]) * scale);
        if (b >= B) b = B - 1;
        binCount[b]++;
        binBounds[b] = binBounds[b] ? aabbUnion(binBounds[b], x.bounds) : x.bounds;
      }
      const parentSA = aabbSurfaceArea(bounds) || 1e-12;
      let bestCost = Infinity, bestSplit = -1;
      // 后缀聚合
      const sufCount = new Array(B + 1).fill(0), sufBounds = new Array(B + 1).fill(null);
      for (let b = B - 1; b >= 0; b--) {
        sufCount[b] = sufCount[b + 1] + binCount[b];
        sufBounds[b] = binBounds[b]
          ? (sufBounds[b + 1] ? aabbUnion(binBounds[b], sufBounds[b + 1]) : binBounds[b])
          : sufBounds[b + 1];
      }
      let preCount = 0, preBounds = null;
      for (let b = 0; b < B - 1; b++) {
        preCount += binCount[b];
        preBounds = binBounds[b] ? (preBounds ? aabbUnion(preBounds, binBounds[b]) : binBounds[b]) : preBounds;
        const rc = sufCount[b + 1];
        if (preCount === 0 || rc === 0) continue;
        const cost = Ct + (aabbSurfaceArea(preBounds) * preCount +
          aabbSurfaceArea(sufBounds[b + 1]) * rc) / parentSA * Ci;
        if (cost < bestCost) { bestCost = cost; bestSplit = b; }
      }
      const leafCost = list.length * Ci;
      if (bestSplit < 0 || bestCost >= leafCost) { node.ids = list.map(x => x.id); node.items = list; return node; }
      leftList = []; rightList = [];
      for (const x of list) {
        let b = Math.floor((x.c[axis] - cMin[axis]) * scale);
        if (b >= B) b = B - 1;
        (b <= bestSplit ? leftList : rightList).push(x);
      }
    }
    if (!leftList.length || !rightList.length) {
      // 退化分割（中点策略簇分布常见）：按质心中位数强分，保证终止与平衡下限
      const sorted = [...list].sort((a, b) => a.c[axis] - b.c[axis]);
      const half = sorted.length >> 1;
      leftList = sorted.slice(0, half); rightList = sorted.slice(half);
    }
    node.left = build(leftList);
    node.right = build(rightList);
    return node;
  }
  if (!pool.length) return { bounds: aabbOf([0, 0, 0], [0, 0, 0]), left: null, right: null, ids: [], items: [], count: 0 };
  return build(pool);
}

export function queryFrustumBVH(root, planes, stats = null) {
  const out = [];
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (stats) stats.visited++;
    if (aabbOutsideFrustum(node.bounds, planes)) continue;
    if (node.ids) {
      // 叶内逐项精确测试：节点相交只是保守粗筛，结果集必须与暴力全集逐项一致
      for (const it of node.items) {
        if (stats) stats.itemTests = (stats.itemTests || 0) + 1;
        if (!aabbOutsideFrustum(it.bounds, planes)) out.push(it.id);
      }
      continue;
    }
    stack.push(node.left, node.right);
  }
  return out;
}
export function bruteForceFrustum(items, planes) {
  return items.filter(it => !aabbOutsideFrustum(it, planes)).map(it => it.id);
}
export function bvhStats(root) {
  let nodes = 0, leaves = 0, maxDepth = 0;
  (function walk(n, d) {
    nodes++; maxDepth = Math.max(maxDepth, d);
    if (n.ids) { leaves++; return; }
    walk(n.left, d + 1); walk(n.right, d + 1);
  })(root, 0);
  return { nodes, leaves, maxDepth };
}

// ---------- LOD 屏幕空间误差 ----------
// 推导：竖直 FOV θ、视口高 H 像素，距离 d 处世界高度 h 的投影像素数
//   p = h / (2·d·tan(θ/2)) · H
// 几何误差 ε（简化前后表面最大偏移，米）代入 h 即得屏幕误差（像素）。
// 不变量：p ∝ ε、∝ H、∝ 1/d —— 距离翻倍误差减半，与物体绝对大小无关，
// 这正是「按像素误差选 LOD」优于「按距离选 LOD」的原因：阈值统一为像素，
// 近处大物体与远处小物体用同一把尺子，popping 幅度被阈值直接 bound 住。
export function screenSpaceErrorPx({ geometricError, distance, fovYDeg = 60, viewportHeight = 1080 }) {
  const tanHalf = Math.tan((fovYDeg * Math.PI / 180) / 2);
  return geometricError * viewportHeight / (2 * Math.max(distance, 1e-6) * tanHalf);
}
// levels: [{error, triangles}] 任意序；选满足屏幕误差<=阈值的最粗（三角最少）一级；
// 全不满足返回最细一级（误差最小）。
export function selectLOD(levels, distance, { thresholdPx = 1, fovYDeg = 60, viewportHeight = 1080 } = {}) {
  const sorted = [...levels].sort((a, b) => a.error - b.error); // 细→粗
  let chosen = sorted[0];
  for (const lv of sorted) {
    if (screenSpaceErrorPx({ geometricError: lv.error, distance, fovYDeg, viewportHeight }) <= thresholdPx)
      chosen = lv;
    else break;
  }
  return chosen;
}

// ---------- 变换层级脏传播 ----------
// 行主序 4x4。local = T·R·S（先缩放、再旋转、后平移，列向量约定下右乘先作用）。
export function mat4Identity() { return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; }
export function mat4Multiply(a, b) {
  const o = new Array(16).fill(0);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[r * 4 + k] * b[k * 4 + c];
    o[r * 4 + c] = s;
  }
  return o;
}
export function quatToMat4([x, y, z, w]) {
  const xx = x*x, yy = y*y, zz = z*z, xy = x*y, xz = x*z, yz = y*z, wx = w*x, wy = w*y, wz = w*z;
  return [
    1-2*(yy+zz), 2*(xy-wz),   2*(xz+wy),   0,
    2*(xy+wz),   1-2*(xx+zz), 2*(yz-wx),   0,
    2*(xz-wy),   2*(yz+wx),   1-2*(xx+yy), 0,
    0, 0, 0, 1,
  ];
}
export function composeTRS(t = [0,0,0], q = [0,0,0,1], s = [1,1,1]) {
  const r = quatToMat4(q);
  const m = mat4Identity();
  for (let row = 0; row < 3; row++)
    for (let col = 0; col < 3; col++) m[row * 4 + col] = r[row * 4 + col] * s[col];
  m[3] = t[0]; m[7] = t[1]; m[11] = t[2];
  return m;
}
export const mat4Translation = m => [m[3], m[7], m[11]];

// nodes: [{id, parent|null, t,q,s}]。不变量：world = parentWorld · local；
// 脏标记双向：setLocal 标脏自身并向祖先标 hasDirtyDescendant（否则剪枝会漏掉深层脏节点）；
// update 只重算脏子树，干净且无脏后代的子树整棵剪掉。
export function createTransformTree(nodes) {
  const map = new Map();
  for (const n of nodes) map.set(n.id, {
    id: n.id, parent: n.parent ?? null, children: [],
    t: n.t ?? [0,0,0], q: n.q ?? [0,0,0,1], s: n.s ?? [1,1,1],
    local: null, world: null, dirty: true, hasDirtyDescendant: false,
  });
  const roots = [];
  for (const n of map.values()) {
    if (n.parent != null && map.has(n.parent)) map.get(n.parent).children.push(n);
    else roots.push(n);
  }
  return { map, roots, lastRecomputed: 0 };
}
export function setLocal(tree, id, { t, q, s } = {}) {
  const n = tree.map.get(id);
  if (t) n.t = t; if (q) n.q = q; if (s) n.s = s;
  n.dirty = true;
  let p = n.parent != null ? tree.map.get(n.parent) : null;
  while (p) { p.hasDirtyDescendant = true; p = p.parent != null ? tree.map.get(p.parent) : null; }
}
export function updateTransforms(tree) {
  let recomputed = 0;
  function walk(n, parentWorld, parentRecomputed) {
    if (!n.dirty && !n.hasDirtyDescendant && !parentRecomputed) return; // 整棵剪枝
    const must = n.dirty || parentRecomputed;
    if (must) {
      n.local = composeTRS(n.t, n.q, n.s);
      n.world = parentWorld ? mat4Multiply(parentWorld, n.local) : n.local;
      recomputed++;
    }
    for (const c of n.children) walk(c, n.world, must);
    n.dirty = false; n.hasDirtyDescendant = false;
  }
  for (const r of tree.roots) walk(r, null, false);
  tree.lastRecomputed = recomputed;
  return recomputed;
}

// ---------- 动画姿态混合 ----------
// 姿态 = 关节数组 [{t,q,s}]。混合不变量：权重归一（和=1）否则姿态整体缩放漂移；
// 旋转在四元数空间插值（slerp 恒速大圆弧；nlerp 是其近似，夹角大时速度不均）；
// q 与 -q 同一旋转，混合前须半球对齐（dot<0 翻号），否则插值走长弧甚至抵消为零。
export function quatNormalize(q) {
  const l = Math.hypot(...q) || 1;
  return q.map(v => v / l);
}
export function slerpQuat(a, b, t) {
  let [bx, by, bz, bw] = b;
  let dot = a[0]*bx + a[1]*by + a[2]*bz + a[3]*bw;
  if (dot < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; dot = -dot; }
  if (dot > 0.9995) return quatNormalize(a.map((v, i) => v + t * ([bx,by,bz,bw][i] - v)));
  const theta = Math.acos(Math.min(1, dot));
  const sin = Math.sin(theta);
  const wa = Math.sin((1 - t) * theta) / sin, wb = Math.sin(t * theta) / sin;
  return [wa*a[0]+wb*bx, wa*a[1]+wb*by, wa*a[2]+wb*bz, wa*a[3]+wb*bw];
}
export function normalizeWeights(weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) throw new Error('weights sum must be positive');
  return weights.map(w => w / sum);
}
export function blendPoses(poses, weights) {
  const w = normalizeWeights(weights);
  // 单一非零权重：端点精确返回（不经浮点混合）
  const nz = w.map((v, i) => [v, i]).filter(([v]) => v > 0);
  if (nz.length === 1) return structuredClone(poses[nz[0][1]]);
  const joints = poses[0].length;
  const out = [];
  for (let j = 0; j < joints; j++) {
    const t = [0,0,0], s = [0,0,0];
    for (let p = 0; p < poses.length; p++) {
      for (let i = 0; i < 3; i++) {
        t[i] += w[p] * poses[p][j].t[i];
        s[i] += w[p] * poses[p][j].s[i];
      }
    }
    let q;
    if (poses.length === 2) q = slerpQuat(poses[0][j].q, poses[1][j].q, w[1]);
    else {
      // 多姿态加权 nlerp（半球对齐到首个非零权重姿态）
      const ref = poses[nz[0][1]][j].q;
      const acc = [0,0,0,0];
      for (let p = 0; p < poses.length; p++) {
        let qp = poses[p][j].q;
        const dot = qp[0]*ref[0] + qp[1]*ref[1] + qp[2]*ref[2] + qp[3]*ref[3];
        if (dot < 0) qp = qp.map(v => -v);
        for (let i = 0; i < 4; i++) acc[i] += w[p] * qp[i];
      }
      q = quatNormalize(acc);
    }
    out.push({ t, q, s });
  }
  return out;
}

// ---------- 固定步长模拟 + 渲染插值 ----------
// 不变量：模拟只以 dt 整数步推进，与渲染帧率解耦 → 同输入序列在任何帧率下
// 轨迹逐位一致（确定性）；渲染用 alpha∈[0,1) 在 prev/curr 间插值，代价是
// 画面比模拟晚至多一个 dt（延迟换平滑）。accumulator 钳制防死亡螺旋：
// 单帧欠账超过 maxSteps 时丢弃余量（慢动作）而非越追越欠。
export function createFixedStepper({ dt = 1 / 120, maxSteps = 8 } = {}) {
  let acc = 0, simTime = 0, stepsTotal = 0;
  return {
    dt,
    advance(frameDt, stepFn) {
      acc += Math.max(0, frameDt);
      let steps = 0;
      const EPS = 1e-9;
      while (acc + EPS >= dt && steps < maxSteps) {
        stepFn(dt, simTime);
        simTime += dt; acc -= dt; steps++; stepsTotal++;
      }
      let dropped = 0;
      if (acc + EPS >= dt) { dropped = acc; acc = 0; } // 死亡螺旋钳制
      return { steps, alpha: acc / dt, simTime, dropped, stepsTotal };
    },
    get simTime() { return simTime; },
    get stepsTotal() { return stepsTotal; },
  };
}
export const lerp = (a, b, t) => a + (b - a) * t;
export const lerpVec3 = (a, b, t) => [lerp(a[0],b[0],t), lerp(a[1],b[1],t), lerp(a[2],b[2],t)];

// ---------- 空间哈希邻域查询 ----------
// 均匀网格：格边长 ≈ 查询半径时每查询只看 27 格；格太小→格数爆炸，
// 格太大→每格候选太多退化为暴力。更新 O(1)，适合动态对象（BVH 的互补）。
export function createSpatialHash(cellSize) {
  const cells = new Map();
  const pos = new Map();
  const key = (x, y, z) => `${x},${y},${z}`;
  const cellOf = p => [Math.floor(p[0]/cellSize), Math.floor(p[1]/cellSize), Math.floor(p[2]/cellSize)];
  return {
    insert(id, p) {
      pos.set(id, [...p]);
      const k = key(...cellOf(p));
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(id);
    },
    queryRadius(center, radius, stats = null) {
      const [cx, cy, cz] = cellOf(center);
      const span = Math.ceil(radius / cellSize);
      const out = [];
      for (let x = cx - span; x <= cx + span; x++)
      for (let y = cy - span; y <= cy + span; y++)
      for (let z = cz - span; z <= cz + span; z++) {
        const bucket = cells.get(key(x, y, z));
        if (!bucket) continue;
        for (const id of bucket) {
          if (stats) stats.candidates++;
          const p = pos.get(id);
          const d2 = (p[0]-center[0])**2 + (p[1]-center[1])**2 + (p[2]-center[2])**2;
          if (d2 <= radius * radius) out.push(id);
        }
      }
      return out.sort((a, b) => a - b);
    },
    get size() { return pos.size; },
  };
}
export function bruteForceRadius(points, center, radius) {
  return points
    .filter(p => (p.pos[0]-center[0])**2 + (p.pos[1]-center[1])**2 + (p.pos[2]-center[2])**2 <= radius*radius)
    .map(p => p.id).sort((a, b) => a - b);
}

// ---------- 资源字节记账 + LRU 淘汰 ----------
// 不变量：residentBytes <= budgetBytes 恒成立（超预算单品拒绝入驻，不挤爆全场）；
// get 刷新新近度；淘汰按最久未用顺序，直到新品放得下。
export function createResourceCache({ budgetBytes }) {
  const map = new Map(); // id -> bytes，迭代序 = LRU→MRU
  let resident = 0;
  const evictions = [];
  return {
    put(id, bytes) {
      if (bytes > budgetBytes) return { stored: false, reason: 'oversize', evicted: [] };
      if (map.has(id)) { resident -= map.get(id); map.delete(id); }
      const evicted = [];
      while (resident + bytes > budgetBytes && map.size) {
        const lru = map.keys().next().value;
        resident -= map.get(lru); map.delete(lru);
        evicted.push(lru); evictions.push(lru);
      }
      map.set(id, bytes); resident += bytes;
      return { stored: true, evicted };
    },
    get(id) {
      if (!map.has(id)) return null;
      const bytes = map.get(id);
      map.delete(id); map.set(id, bytes); // 刷新为 MRU
      return bytes;
    },
    has: id => map.has(id),
    get residentBytes() { return resident; },
    get size() { return map.size; },
    keysLRUtoMRU: () => [...map.keys()],
    evictions,
  };
}

// ---------- 数据导向：SoA vs AoS 批量积分（等价性 + 触碰字节账）----------
// 同一更新（半隐式欧拉 + 重力）两种布局：AoS 每实体对象字段相邻，
// 遍历时缓存行带入无关字段；SoA 同字段连续，SIMD/预取友好。
// 这里只证数值等价与字节账差异，真缓存收益须真机剖析（见 deep-notes）。
export function integrateAoS(entities, dt, gravity = -9.8) {
  for (const e of entities) {
    e.vy += gravity * dt;
    e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt;
  }
  return entities;
}
export function integrateSoA(soa, dt, gravity = -9.8) {
  const { x, y, z, vx, vy, vz } = soa;
  for (let i = 0; i < x.length; i++) {
    vy[i] += gravity * dt;
    x[i] += vx[i] * dt; y[i] += vy[i] * dt; z[i] += vz[i] * dt;
  }
  return soa;
}

// ---------- 绘制排序键 ----------
// 不透明：先按材质/程序分组（减状态切换），组内前→后（early-z 减 overdraw）；
// 透明：严格后→前（混合不可交换），材质分组让位于深度序。两队列目标相反，必须分开。
export function sortDrawItems(items) {
  const opaque = items.filter(i => !i.transparent)
    .sort((a, b) => (a.materialId - b.materialId) || (a.depth - b.depth));
  const transparent = items.filter(i => i.transparent)
    .sort((a, b) => b.depth - a.depth);
  return [...opaque, ...transparent];
}
export function countStateSwitches(sorted) {
  let n = 0;
  for (let i = 1; i < sorted.length; i++)
    if (sorted[i].materialId !== sorted[i - 1].materialId) n++;
  return n;
}
