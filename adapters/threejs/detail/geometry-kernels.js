// detail/geometry-kernels @bound GAMES102《几何建模与处理基础》深学（PPT 29文件·约1750页、作业hw1–hw10对照、203断言解析真值）
// 几何核：B样条/邻接拓扑/余切拉普拉斯/曲率/Taubin/SDF+smooth-min/等值面/QEM位置版/平行移动loft。规格 spec/geometry-theory.md；同名 .md 为函数清单与失败模式。QEM去重：本件位置版地基，pipeline-kernels 保属性版为其权重推广。
// 原创纯函数核零依赖（深学 kernels 原样入包，仅改文件头）；单测 tests/geometry-kernels.test.mjs。
// kernels.mjs — GAMES102 核心算法亲手实现（原创，零依赖，纯函数）
// 约定：positions = [[x,y,z],...]，faces = [[i,j,k],...]（逆时针绕序，法向朝外）
// 每个函数注释写数学定义与不变量；check/bypass 数值对照在 kernels.test.mjs 与 deep-notes.md。

// ---------- 向量小工具 ----------
export const vadd=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
export const vsub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const vscale=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
export const vdot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const vcross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const vlen=a=>Math.hypot(a[0],a[1],a[2]);
export const vnorm=a=>{const l=vlen(a)||1;return vscale(a,1/l);};

// ---------- 1. B 样条（第5-6讲专题6） ----------
// Cox–de Boor 递推：N_{i,0}(t)=1_{t_i<=t<t_{i+1}}；
// N_{i,p}(t)= (t-t_i)/(t_{i+p}-t_i) N_{i,p-1} + (t_{i+p+1}-t)/(t_{i+p+1}-t_{i+1}) N_{i+1,p-1}
// 不变量：非负、单位分解 ΣN=1（定义域内）、支撑 [t_i,t_{i+p+1}]、节点重数 m 处 C^{p-m}。
export function bsplineBasis(i, p, t, knots) {
  if (p === 0) {
    // 右端点特例：t 等于末节点时归入最后一个非零区间，保证端点插值
    const last = knots[knots.length - 1];
    if (t === last) {
      let j = knots.length - 2;
      while (j > 0 && knots[j] === last) j--;
      return i === j ? 1 : 0;
    }
    return (t >= knots[i] && t < knots[i + 1]) ? 1 : 0;
  }
  let a = 0, b = 0;
  const d1 = knots[i + p] - knots[i];
  const d2 = knots[i + p + 1] - knots[i + 1];
  if (d1 > 0) a = (t - knots[i]) / d1 * bsplineBasis(i, p - 1, t, knots);
  if (d2 > 0) b = (knots[i + p + 1] - t) / d2 * bsplineBasis(i + 1, p - 1, t, knots);
  return a + b; // 0/0 约定为 0：重节点处分母为零的项整项丢弃
}
// clamped 节点向量：两端重数 p+1 => 端点插值控制点；内部均匀
export function clampedKnots(nCtrl, p) {
  const knots = [];
  for (let i = 0; i <= p; i++) knots.push(0);
  const inner = nCtrl - p - 1;
  for (let i = 1; i <= inner; i++) knots.push(i / (inner + 1));
  for (let i = 0; i <= p; i++) knots.push(1);
  return knots;
}
export function bsplinePoint(ctrl, p, knots, t) {
  const out = [0, 0, 0];
  for (let i = 0; i < ctrl.length; i++) {
    const w = bsplineBasis(i, p, t, knots);
    if (w !== 0) for (let d = 0; d < 3; d++) out[d] += w * ctrl[i][d];
  }
  return out;
}
// de Boor 算法：反复凸组合求值，数值稳定（全程凸组合，不出现大数相消）
// 不变量：与 bsplinePoint 数学等价（单测交叉验证），中间点全在控制点凸包内。
export function deBoor(ctrl, p, knots, t) {
  const n = ctrl.length - 1;
  let k = p;
  while (k < n && t >= knots[k + 1]) k++;
  if (t >= knots[knots.length - 1]) k = n;
  const d = [];
  for (let j = 0; j <= p; j++) d.push([...ctrl[k - p + j]]);
  for (let r = 1; r <= p; r++) {
    for (let j = p; j >= r; j--) {
      const i = k - p + j;
      const denom = knots[i + p - r + 1] - knots[i];
      const alpha = denom > 0 ? (t - knots[i]) / denom : 0;
      d[j] = vadd(vscale(d[j - 1], 1 - alpha), vscale(d[j], alpha));
    }
  }
  return d[p];
}

// ---------- 2. 网格邻接与拓扑审计（第7讲专题13） ----------
// 拓扑与几何分离：邻接只由 faces 决定。流形条件：每边恰 2 个面（闭）或 1 个（边界）。
// 欧拉示性数 χ=V-E+F=2(1-g)，是最便宜的拓扑审计。
export function buildAdjacency(positions, faces) {
  const V = positions.length;
  const vertexFaces = Array.from({ length: V }, () => []);
  const vertexNeighbors = Array.from({ length: V }, () => new Set());
  const edges = new Map(); // "a_b"(a<b) -> {a,b,faces:[fi...]}
  faces.forEach((f, fi) => {
    for (let e = 0; e < 3; e++) {
      const a = f[e], b = f[(e + 1) % 3];
      vertexNeighbors[a].add(b); vertexNeighbors[b].add(a);
      const key = a < b ? a + '_' + b : b + '_' + a;
      if (!edges.has(key)) edges.set(key, { a: Math.min(a, b), b: Math.max(a, b), faces: [] });
      edges.get(key).faces.push(fi);
    }
    f.forEach(v => vertexFaces[v].push(fi));
  });
  let boundary = 0, nonmanifold = 0;
  for (const e of edges.values()) {
    if (e.faces.length === 1) boundary++;
    else if (e.faces.length > 2) nonmanifold++;
  }
  return {
    vertexFaces,
    vertexNeighbors: vertexNeighbors.map(s => [...s]),
    edges: [...edges.values()],
    boundaryEdges: boundary,
    nonmanifoldEdges: nonmanifold,
    euler: V - edges.size + faces.length,
  };
}
export function faceNormalArea(positions, f) {
  const [a, b, c] = f.map(i => positions[i]);
  const cr = vcross(vsub(b, a), vsub(c, a));
  return { normal: vnorm(cr), area: vlen(cr) / 2, cross: cr };
}
// 角度加权顶点法线：权重=面在该顶点的内角，对剖分不敏感（优于面积/均匀加权）
export function vertexNormals(positions, faces) {
  const n = positions.map(() => [0, 0, 0]);
  for (const f of faces) {
    const { normal } = faceNormalArea(positions, f);
    for (let e = 0; e < 3; e++) {
      const i = f[e], p = positions[i];
      const u = vnorm(vsub(positions[f[(e + 1) % 3]], p));
      const w = vnorm(vsub(positions[f[(e + 2) % 3]], p));
      const ang = Math.acos(Math.min(1, Math.max(-1, vdot(u, w))));
      n[i] = vadd(n[i], vscale(normal, ang));
    }
  }
  return n.map(vnorm);
}
export function meshVolumeArea(positions, faces) {
  // 散度定理：V = Σ (1/6) a·(b×c)（绕序朝外为正）
  let vol = 0, area = 0;
  for (const f of faces) {
    const [a, b, c] = f.map(i => positions[i]);
    vol += vdot(a, vcross(b, c)) / 6;
    area += faceNormalArea(positions, f).area;
  }
  return { volume: vol, area };
}

// ---------- 3. 离散微分几何（第8讲专题14） ----------
// 余切拉普拉斯：Δx_i = (1/(2A_i)) Σ_j (cot α_ij + cot β_ij)(x_j - x_i) = -2 H_i n_i
// α,β 为边 ij 的两个对角。A_i 取重心面积（每面 1/3）；一致性：加密时收敛到光滑 Δ。
// 符号约定：球面外法向 n，H=+1/R，Δx 指向球心（=-2Hn）。umbrella 算子（均匀权重）
// 依赖采样密度、加密不收敛——bypass 对照见单测。
export function cotanLaplacian(positions, faces) {
  const V = positions.length;
  const weights = Array.from({ length: V }, () => new Map()); // w_ij=(cotα+cotβ)/2
  const areas = new Array(V).fill(0);
  const addW = (i, j, w) => weights[i].set(j, (weights[i].get(j) || 0) + w);
  for (const f of faces) {
    const { area } = faceNormalArea(positions, f);
    f.forEach(v => areas[v] += area / 3);
    for (let e = 0; e < 3; e++) {
      const i = f[e], j = f[(e + 1) % 3], k = f[(e + 2) % 3]; // 边 ij，对角在 k
      const u = vsub(positions[i], positions[k]);
      const w = vsub(positions[j], positions[k]);
      const cot = vdot(u, w) / (vlen(vcross(u, w)) || 1e-300); // cotθ=cos/sin
      addW(i, j, cot / 2); addW(j, i, cot / 2);
    }
  }
  const lap = positions.map((p, i) => {
    let s = [0, 0, 0];
    for (const [j, w] of weights[i]) s = vadd(s, vscale(vsub(positions[j], p), w));
    return vscale(s, 1 / (areas[i] || 1e-300)); // (1/A)Σ w_ij(x_j-x_i)，w 已含 1/2
  });
  return { weights, areas, laplacian: lap };
}
// 曲率：高斯 K_i=(2π-Σθ_i)/A_i（角亏，Theorema Egregium 的离散版，内在量）；
// 平均 H_i = -½ Δx_i·n_i（带符号，球面 +1/R）。主曲率由 H,K 解二次方程 κ=H±√(H²-K)。
export function curvature(positions, faces) {
  const { areas, laplacian } = cotanLaplacian(positions, faces);
  const normals = vertexNormals(positions, faces);
  const angleSum = new Array(positions.length).fill(0);
  for (const f of faces) for (let e = 0; e < 3; e++) {
    const p = positions[f[e]];
    const u = vnorm(vsub(positions[f[(e + 1) % 3]], p));
    const w = vnorm(vsub(positions[f[(e + 2) % 3]], p));
    angleSum[f[e]] += Math.acos(Math.min(1, Math.max(-1, vdot(u, w))));
  }
  const gaussian = angleSum.map((s, i) => (2 * Math.PI - s) / (areas[i] || 1e-300));
  const mean = laplacian.map((l, i) => -0.5 * vdot(l, normals[i]));
  const principal = mean.map((H, i) => {
    const disc = Math.max(0, H * H - gaussian[i]);
    return [H + Math.sqrt(disc), H - Math.sqrt(disc)];
  });
  return { gaussian, mean, principal, areas, normals };
}

// ---------- 4. 平滑去噪（第10讲专题16） ----------
// umbrella 算子 Δp = 邻居均值 - p。拉普拉斯平滑 x+=λΔx 是热扩散显式一步，
// 频谱上高频衰减快，但低频（整体形状）也衰减 => 体积收缩不可避免。
// Taubin λ/μ 双步：正步扩散、负步（μ<0,|μ|>λ）膨胀，传递函数
// f(k)=(1-λk)(1-μk) 设计成低频≈1、高频<1 => 去噪不缩水。
function umbrellaStep(positions, neighbors, step) {
  return positions.map((p, i) => {
    const nb = neighbors[i];
    if (!nb.length) return [...p];
    const avg = [0, 0, 0];
    nb.forEach(j => { avg[0] += positions[j][0]; avg[1] += positions[j][1]; avg[2] += positions[j][2]; });
    return vadd(p, vscale(vsub(vscale(avg, 1 / nb.length), p), step));
  });
}
export function laplacianSmooth(positions, faces, iterations, lambda = 0.5) {
  const { vertexNeighbors } = buildAdjacency(positions, faces);
  let pos = positions.map(p => [...p]);
  for (let it = 0; it < iterations; it++) pos = umbrellaStep(pos, vertexNeighbors, lambda);
  return pos;
}
export function taubinSmooth(positions, faces, iterations, lambda = 0.5, mu = -0.53) {
  const { vertexNeighbors } = buildAdjacency(positions, faces);
  let pos = positions.map(p => [...p]);
  for (let it = 0; it < iterations; it++) {
    pos = umbrellaStep(pos, vertexNeighbors, lambda);
    pos = umbrellaStep(pos, vertexNeighbors, mu);
  }
  return pos;
}

// ---------- 5. 隐式曲面 / SDF（第6讲专题9 延伸至曲面） ----------
// SDF 不变量：|∇f|=1（Eikonal），梯度即法向；布尔=逐点 min/max；
// smooth-min 多项式版把并集交界圆角化（半径 k），交界处 C¹（梯度连续），
// 硬 min 在交线处梯度跳变——这就是部件拼装交界生硬的数学本质。
export const sdfSphere = (p, c, r) => vlen(vsub(p, c)) - r;
export function sdfCapsule(p, a, b, r) {
  const pa = vsub(p, a), ba = vsub(b, a);
  const h = Math.min(1, Math.max(0, vdot(pa, ba) / vdot(ba, ba)));
  return vlen(vsub(pa, vscale(ba, h))) - r;
}
export function sdfRoundBox(p, c, half, r) {
  const q = [Math.abs(p[0] - c[0]) - half[0], Math.abs(p[1] - c[1]) - half[1], Math.abs(p[2] - c[2]) - half[2]];
  const outside = vlen([Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)]);
  return outside + Math.min(Math.max(q[0], Math.max(q[1], q[2])), 0) - r;
}
export function smoothMin(a, b, k) {
  if (k <= 0) return Math.min(a, b);
  const h = Math.min(1, Math.max(0, 0.5 + 0.5 * (b - a) / k));
  return b * (1 - h) + a * h - k * h * (1 - h);
}
export function sdfGradient(f, p, eps = 1e-4) {
  return [0, 1, 2].map(d => {
    const pp = [...p], pm = [...p];
    pp[d] += eps; pm[d] -= eps;
    return (f(pp) - f(pm)) / (2 * eps);
  });
}

// ---------- 6. 等值面提取：marching tetrahedra ----------
// 取舍：MT 无 256 情形表、无歧义面、实现短；代价是同分辨率面数约为 MC 的 2-3 倍、
// 三角形质量较差。单文件程序化场景生成期一次性成本，选 MT 保正确性。
// 每立方体沿主对角分 6 个四面体（相邻立方体共享面剖分一致 => 无裂缝）。
// 误差：线性插值交点，体积/面积误差 O(h²) 量级随分辨率收敛（单测实测阶数）。
export function marchingTetrahedra(f, min, max, res) {
  const n = res + 1;
  const step = [(max[0] - min[0]) / res, (max[1] - min[1]) / res, (max[2] - min[2]) / res];
  const val = new Float64Array(n * n * n);
  const pt = (i, j, k) => [min[0] + i * step[0], min[1] + j * step[1], min[2] + k * step[2]];
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++)
    val[(k * n + j) * n + i] = f(pt(i, j, k));
  const positions = [], faces = [];
  const interp = (p1, v1, p2, v2) => {
    const t = v1 / (v1 - v2);
    return [p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1]), p1[2] + t * (p2[2] - p1[2])];
  };
  const emit = (a, b, c) => {
    // 朝向校正：面法向须与场梯度同向（梯度指向场增大=向外）
    const cen = vscale(vadd(vadd(a, b), c), 1 / 3);
    const g = sdfGradient(f, cen, Math.min(...step) * 0.25);
    const nrm = vcross(vsub(b, a), vsub(c, a));
    const tri = vdot(nrm, g) < 0 ? [a, c, b] : [a, b, c];
    const base = positions.length;
    tri.forEach(p => positions.push(p));
    faces.push([base, base + 1, base + 2]);
  };
  const tet = (P, Vv) => {
    const inside = [0, 1, 2, 3].filter(i => Vv[i] < 0);
    const outside = [0, 1, 2, 3].filter(i => Vv[i] >= 0);
    if (!inside.length || !outside.length) return;
    const cut = (i, j) => interp(P[i], Vv[i], P[j], Vv[j]);
    if (inside.length === 1) {
      const i = inside[0];
      emit(cut(i, outside[0]), cut(i, outside[1]), cut(i, outside[2]));
    } else if (inside.length === 3) {
      const o = outside[0];
      emit(cut(o, inside[0]), cut(o, inside[1]), cut(o, inside[2]));
    } else {
      const [a, b] = inside, [c, d] = outside;
      const ac = cut(a, c), ad = cut(a, d), bc = cut(b, c), bd = cut(b, d);
      emit(ac, bc, bd); emit(ac, bd, ad);
    }
  };
  // 立方体 8 角点，6 四面体绕 0-6 主对角
  const corner = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
  const tets = [[0,1,2,6],[0,2,3,6],[0,3,7,6],[0,7,4,6],[0,4,5,6],[0,5,1,6]];
  for (let k = 0; k < res; k++) for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
    const P = corner.map(([di, dj, dk]) => pt(i + di, j + dj, k + dk));
    const Vv = corner.map(([di, dj, dk]) => val[((k + dk) * n + (j + dj)) * n + (i + di)]);
    if (Vv.every(v => v >= 0) || Vv.every(v => v < 0)) continue;
    for (const t of tets) tet(t.map(x => P[x]), t.map(x => Vv[x]));
  }
  const { volume, area } = meshVolumeArea(positions, faces);
  return { positions, faces, volume, area };
}

// ---------- 7. QEM 边折叠简化（第11讲专题19，作业9） ----------
// 每顶点二次型 Q=Σ 平面 (n,d) 的 [n nᵀ, -d n; -d nᵀ, d²]，误差 E(x)=xᵀAx+2bᵀx+c
// = Σ (n·x-d)²（到关联平面距离平方和）。边折叠新点取 argmin E（解 Ax=-b），
// 奇异时回退端点/中点取误差最小者。贪心取全局最小误差边 => 平面区先删、
// 特征边后删，面数花在曲率处。link 条件保拓扑；翻面检查保朝向。
// 本实现为位置版（无属性 quadric），注明降级：UV/颜色边界不保护。
function planeQuadric(n, d, w) {
  // 返回 {A:3x3,b:3,c}，E=xᵀAx+2bᵀx+c，权重 w=面面积
  const A = [[0,0,0],[0,0,0],[0,0,0]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) A[i][j] = w * n[i] * n[j];
  return { A, b: vscale(n, -w * d), c: w * d * d };
}
function quadricAdd(q1, q2) {
  const A = q1.A.map((row, i) => row.map((v, j) => v + q2.A[i][j]));
  return { A, b: vadd(q1.b, q2.b), c: q1.c + q2.c };
}
function quadricError(q, x) {
  const Ax = q.A.map(row => vdot(row, x));
  return vdot(x, Ax) + 2 * vdot(q.b, x) + q.c;
}
function quadricOptimum(q, fallbackPts) {
  const [a, b, c] = q.A;
  const det =
    a[0] * (b[1] * c[2] - b[2] * c[1]) -
    a[1] * (b[0] * c[2] - b[2] * c[0]) +
    a[2] * (b[0] * c[1] - b[1] * c[0]);
  const scale = Math.max(Math.abs(a[0]), Math.abs(b[1]), Math.abs(c[2]), 1e-300);
  let best = null, bestE = Infinity;
  if (Math.abs(det) > 1e-12 * scale ** 3) {
    // Cramer 解 Ax=-b
    const rhs = vscale(q.b, -1);
    const rep = col => q.A.map((row, i) => row.map((v, j) => j === col ? rhs[i] : v));
    const det3 = m =>
      m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
      m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
      m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const x = [det3(rep(0)) / det, det3(rep(1)) / det, det3(rep(2)) / det];
    best = x; bestE = quadricError(q, x);
  }
  for (const p of fallbackPts) {
    const e = quadricError(q, p);
    if (e < bestE) { bestE = e; best = [...p]; }
  }
  return { point: best, error: Math.max(0, bestE) };
}
export function qemSimplify(positionsIn, facesIn, targetFaces) {
  const pos = positionsIn.map(p => [...p]);
  const faces = facesIn.map(f => [...f]);
  const aliveV = new Array(pos.length).fill(true);
  const aliveF = new Array(faces.length).fill(true);
  const quadrics = pos.map(() => ({ A: [[0,0,0],[0,0,0],[0,0,0]], b: [0,0,0], c: 0 }));
  faces.forEach(f => {
    const { normal, area } = faceNormalArea(pos, f);
    const d = vdot(normal, pos[f[0]]);
    const q = planeQuadric(normal, d, area);
    f.forEach(v => quadrics[v] = quadricAdd(quadrics[v], q));
  });
  const vFaces = pos.map(() => new Set());
  faces.forEach((f, fi) => f.forEach(v => vFaces[v].add(fi)));
  const neighborsOf = v => {
    const s = new Set();
    for (const fi of vFaces[v]) if (aliveF[fi]) faces[fi].forEach(u => { if (u !== v) s.add(u); });
    return s;
  };
  // 二叉堆（懒删除：条目带两端版本号，过期跳过）
  const heap = [];
  const version = new Array(pos.length).fill(0);
  const hpush = e => { heap.push(e); let i = heap.length - 1;
    while (i > 0) { const par = (i - 1) >> 1; if (heap[par].cost <= heap[i].cost) break;
      [heap[par], heap[i]] = [heap[i], heap[par]]; i = par; } };
  const hpop = () => { const top = heap[0], last = heap.pop();
    if (heap.length) { heap[0] = last; let i = 0;
      for (;;) { let m = i; const l = 2 * i + 1, r = l + 1;
        if (l < heap.length && heap[l].cost < heap[m].cost) m = l;
        if (r < heap.length && heap[r].cost < heap[m].cost) m = r;
        if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } }
    return top; };
  const edgeCost = (a, b) => {
    const q = quadricAdd(quadrics[a], quadrics[b]);
    const mid = vscale(vadd(pos[a], pos[b]), 0.5);
    return quadricOptimum(q, [pos[a], pos[b], mid]);
  };
  const pushEdge = (a, b) => {
    if (a === b || !aliveV[a] || !aliveV[b]) return;
    const { point, error } = edgeCost(a, b);
    hpush({ cost: error, a, b, point, va: version[a], vb: version[b] });
  };
  const seen = new Set();
  faces.forEach(f => { for (let e = 0; e < 3; e++) {
    const a = f[e], b = f[(e + 1) % 3];
    const key = a < b ? a + '_' + b : b + '_' + a;
    if (!seen.has(key)) { seen.add(key); pushEdge(a, b); }
  }});
  let faceCount = faces.length;
  const errorHistory = [];
  while (faceCount > targetFaces && heap.length) {
    const e = hpop();
    const { a, b } = e;
    if (!aliveV[a] || !aliveV[b]) continue;
    if (e.va !== version[a] || e.vb !== version[b]) continue;
    // link 条件：link(a)∩link(b) 必须恰为边 ab 的两个对顶点，否则折叠改拓扑
    const na = neighborsOf(a), nb = neighborsOf(b);
    const common = [...na].filter(v => nb.has(v));
    const opp = new Set();
    for (const fi of vFaces[a]) if (aliveF[fi] && faces[fi].includes(b))
      faces[fi].forEach(v => { if (v !== a && v !== b) opp.add(v); });
    if (common.length !== opp.size || !common.every(v => opp.has(v))) {
      version[a]++; version[b]++; // 暂不可折，失效旧条目（邻居变化后会重新入堆）
      continue;
    }
    // 翻面检查：折叠后关联面法向不得反转
    let flip = false;
    const oldPos = pos[a];
    for (const fi of new Set([...vFaces[a], ...vFaces[b]])) {
      if (!aliveF[fi]) continue;
      const f = faces[fi];
      if (f.includes(a) && f.includes(b)) continue;
      const before = faceNormalArea(pos, f).normal;
      const nf = f.map(v => v === b ? a : v);
      const saved = pos[a]; pos[a] = e.point;
      const after = faceNormalArea(pos, nf).normal;
      pos[a] = saved;
      if (vdot(before, after) <= 0) { flip = true; break; }
    }
    if (flip) { version[a]++; version[b]++; continue; }
    // 执行折叠 b -> a
    pos[a] = e.point;
    quadrics[a] = quadricAdd(quadrics[a], quadrics[b]);
    aliveV[b] = false;
    for (const fi of [...vFaces[b]]) {
      if (!aliveF[fi]) continue;
      const f = faces[fi];
      if (f.includes(a)) { aliveF[fi] = false; faceCount--; f.forEach(v => vFaces[v].delete(fi)); }
      else { faces[fi] = f.map(v => v === b ? a : v); vFaces[a].add(fi); }
    }
    vFaces[b].clear();
    version[a]++;
    errorHistory.push(e.cost);
    neighborsOf(a).forEach(u => pushEdge(a, u));
  }
  // 压缩输出
  const remap = new Map();
  const outPos = [];
  pos.forEach((p, i) => { if (aliveV[i]) { remap.set(i, outPos.length); outPos.push(p); } });
  const outFaces = [];
  faces.forEach((f, fi) => { if (aliveF[fi]) outFaces.push(f.map(v => remap.get(v))); });
  return { positions: outPos, faces: outFaces, errorHistory };
}

// ---------- 8. 平行移动标架 + loft 扫掠 ----------
// Frenet 标架在曲率过零/近直线处翻转；平行移动（rotation-minimizing）标架
// 把上一法向投影到新切平面：n' = normalize(n - (n·T')T')，扭转率恒为最小（≈0）。
// 不变量：相邻法向夹角只来自切向转角，无额外自旋；S 弯拐点不拧转。
export function parallelTransportFrames(points) {
  const tangents = points.map((p, i) => {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
    return vnorm(vsub(b, a));
  });
  // 初始法向：取与首切向最不平行的坐标轴投影
  const t0 = tangents[0];
  const axis = Math.abs(t0[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  let normal = vnorm(vsub(axis, vscale(t0, vdot(axis, t0))));
  const frames = [];
  for (let i = 0; i < points.length; i++) {
    const T = tangents[i];
    normal = vnorm(vsub(normal, vscale(T, vdot(normal, T))));
    const binormal = vcross(T, normal);
    frames.push({ tangent: T, normal: [...normal], binormal });
  }
  return frames;
}
// loft：中心线 + 半径剖面函数 r(s)（s=归一化弧长）+ 圆截面扫掠。
// UV：u=圆周角/2π，v=弧长（米制），纹素密度沿程恒定（弧长校正，见 notes 参数化）。
export function loftSweep(points, radiusFn, radialSegs = 16) {
  const frames = parallelTransportFrames(points);
  const arc = [0];
  for (let i = 1; i < points.length; i++) arc.push(arc[i - 1] + vlen(vsub(points[i], points[i - 1])));
  const total = arc[arc.length - 1] || 1;
  const positions = [], uvs = [], faces = [];
  points.forEach((p, i) => {
    const r = radiusFn(arc[i] / total);
    const { normal, binormal } = frames[i];
    for (let j = 0; j <= radialSegs; j++) {
      const th = j / radialSegs * Math.PI * 2;
      const dir = vadd(vscale(normal, Math.cos(th)), vscale(binormal, Math.sin(th)));
      positions.push(vadd(p, vscale(dir, r)));
      uvs.push([j / radialSegs, arc[i]]);
    }
  });
  const ring = radialSegs + 1;
  for (let i = 0; i < points.length - 1; i++) for (let j = 0; j < radialSegs; j++) {
    const a = i * ring + j, b = a + 1, c = a + ring, d = c + 1;
    faces.push([a, c, b], [b, c, d]);
  }
  return { positions, faces, uvs, frames };
}
