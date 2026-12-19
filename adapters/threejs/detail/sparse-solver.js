// detail/sparse-solver — CSR 稀疏矩阵 + CG/PCG + 几何求解三件（纯函数零依赖）
// 来源：GAMES102 深学 §10 下一杠杆①（hw7 Eigen 角色）；规格 spec/geometry-theory.md §11。
// 解锁：Tutte/调和参数化、CVT/Lloyd 散布、ARAP-lite 变形。泊松重建本件不做（见 .md）。
// 约定：positions=[[x,y,z]...]、faces=[[i,j,k]...] 与 geometry-kernels 一致；
// 矩阵为 CSR {n, rowPtr, colIdx, values}，行内列号升序；求解对象限 SPD。
import { cotanLaplacian, buildAdjacency } from './geometry-kernels.js';

// ---------- 1. CSR 构造与运算 ----------
export function csrFromTriplets(n, triplets) {
  const rows = Array.from({ length: n }, () => new Map());
  for (const [i, j, v] of triplets) {
    if (v !== 0) rows[i].set(j, (rows[i].get(j) || 0) + v);
  }
  const rowPtr = new Int32Array(n + 1);
  let nnz = 0;
  for (let i = 0; i < n; i++) { rowPtr[i] = nnz; nnz += rows[i].size; }
  rowPtr[n] = nnz;
  const colIdx = new Int32Array(nnz);
  const values = new Float64Array(nnz);
  for (let i = 0; i < n; i++) {
    const cols = [...rows[i].keys()].sort((a, b) => a - b);
    cols.forEach((j, k) => { colIdx[rowPtr[i] + k] = j; values[rowPtr[i] + k] = rows[i].get(j); });
  }
  return { n, rowPtr, colIdx, values };
}
export function csrFromDense(dense) {
  const n = dense.length;
  const trip = [];
  dense.forEach((row, i) => row.forEach((v, j) => { if (v !== 0) trip.push([i, j, v]); }));
  return csrFromTriplets(n, trip);
}
export function csrMatVec(A, x) {
  const y = new Float64Array(A.n);
  for (let i = 0; i < A.n; i++) {
    let s = 0;
    for (let k = A.rowPtr[i]; k < A.rowPtr[i + 1]; k++) s += A.values[k] * x[A.colIdx[k]];
    y[i] = s;
  }
  return y;
}
export function csrDiagonal(A) {
  const d = new Float64Array(A.n);
  for (let i = 0; i < A.n; i++) {
    for (let k = A.rowPtr[i]; k < A.rowPtr[i + 1]; k++) {
      if (A.colIdx[k] === i) { d[i] = A.values[k]; break; }
    }
  }
  return d;
}
export function csrEntry(A, i, j) {
  for (let k = A.rowPtr[i]; k < A.rowPtr[i + 1]; k++) {
    if (A.colIdx[k] === j) return A.values[k];
    if (A.colIdx[k] > j) break;
  }
  return 0;
}
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const norm = a => Math.sqrt(dot(a, a));

// 2D Poisson 五点拉普拉斯（内点 nx*ny），求解器标定夹具兼规格量测对象
export function poissonGridCSR(nx, ny) {
  const trip = [];
  const id = (i, j) => j * nx + i;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    trip.push([id(i, j), id(i, j), 4]);
    if (i > 0) trip.push([id(i, j), id(i - 1, j), -1]);
    if (i < nx - 1) trip.push([id(i, j), id(i + 1, j), -1]);
    if (j > 0) trip.push([id(i, j), id(i, j - 1), -1]);
    if (j < ny - 1) trip.push([id(i, j), id(i, j + 1), -1]);
  }
  return csrFromTriplets(nx * ny, trip);
}

// ---------- 2. 预条件子 ----------
// Jacobi：M=diag(A)。只治对角尺度悬殊；对角恒定（如均匀拉普拉斯）时是标量倍，零增益。
export function jacobiPreconditioner(A) {
  const d = csrDiagonal(A);
  return {
    name: 'jacobi',
    apply(r) {
      const z = new Float64Array(A.n);
      for (let i = 0; i < A.n; i++) z[i] = r[i] / (d[i] || 1e-300);
      return z;
    },
  };
}
// IC(0)：不完全 Cholesky 零填充，L 稀疏模式 = A 下三角。主元非正时自动加移位重试
// （余切权重为负的钝角网格可能触发），移位量在返回对象 shift 字段如实报告。
export function ic0Preconditioner(A) {
  const diagIdx = new Int32Array(A.n).fill(-1);
  for (let i = 0; i < A.n; i++) {
    for (let k = A.rowPtr[i]; k < A.rowPtr[i + 1]; k++) {
      if (A.colIdx[k] === i) { diagIdx[i] = k; break; }
    }
  }
  const diagScale = Math.abs(A.values[diagIdx[0]]) || 1;
  for (let attempt = 0; attempt < 8; attempt++) {
    const shift = attempt === 0 ? 0 : Math.pow(10, -8 + attempt) * diagScale;
    const val = Float64Array.from(A.values);
    if (shift) for (let i = 0; i < A.n; i++) val[diagIdx[i]] += shift;
    let ok = true;
    for (let i = 0; i < A.n && ok; i++) {
      for (let kk = A.rowPtr[i]; kk < A.rowPtr[i + 1]; kk++) {
        const j = A.colIdx[kk];
        if (j >= i) break;
        let s = val[kk];
        let p = A.rowPtr[i];
        let q = A.rowPtr[j];
        while (p < kk && q < diagIdx[j]) {
          const cp = A.colIdx[p], cq = A.colIdx[q];
          if (cp === cq) { s -= val[p] * val[q]; p++; q++; }
          else if (cp < cq) p++;
          else q++;
        }
        val[kk] = s / val[diagIdx[j]];
      }
      let d = val[diagIdx[i]];
      for (let kk = A.rowPtr[i]; kk < diagIdx[i]; kk++) d -= val[kk] * val[kk];
      if (!(d > 0)) { ok = false; break; }
      val[diagIdx[i]] = Math.sqrt(d);
    }
    if (!ok) continue;
    const lPtr = new Int32Array(A.n + 1);
    for (let i = 0; i < A.n; i++) lPtr[i + 1] = lPtr[i] + (diagIdx[i] - A.rowPtr[i] + 1);
    const lIdx = new Int32Array(lPtr[A.n]);
    const lVal = new Float64Array(lPtr[A.n]);
    for (let i = 0; i < A.n; i++) {
      for (let kk = A.rowPtr[i]; kk <= diagIdx[i]; kk++) {
        lIdx[lPtr[i] + kk - A.rowPtr[i]] = A.colIdx[kk];
        lVal[lPtr[i] + kk - A.rowPtr[i]] = val[kk];
      }
    }
    const ltPtr = new Int32Array(A.n + 1);
    for (let k = 0; k < lIdx.length; k++) ltPtr[lIdx[k] + 1]++;
    for (let i = 0; i < A.n; i++) ltPtr[i + 1] += ltPtr[i];
    const ltIdx = new Int32Array(lIdx.length);
    const ltVal = new Float64Array(lIdx.length);
    const cursor = Int32Array.from(ltPtr);
    for (let i = 0; i < A.n; i++) {
      for (let k = lPtr[i]; k < lPtr[i + 1]; k++) {
        const dest = cursor[lIdx[k]]++;
        ltIdx[dest] = i;
        ltVal[dest] = lVal[k];
      }
    }
    const diagL = new Float64Array(A.n);
    for (let i = 0; i < A.n; i++) diagL[i] = val[diagIdx[i]];
    return {
      name: 'ic0',
      shift,
      apply(r) {
        const y = new Float64Array(A.n);
        for (let i = 0; i < A.n; i++) {
          let s = r[i];
          for (let k = lPtr[i]; k < lPtr[i + 1] - 1; k++) s -= lVal[k] * y[lIdx[k]];
          y[i] = s / diagL[i];
        }
        const z = new Float64Array(A.n);
        for (let i = A.n - 1; i >= 0; i--) {
          let s = y[i];
          for (let k = ltPtr[i] + 1; k < ltPtr[i + 1]; k++) s -= ltVal[k] * z[ltIdx[k]];
          z[i] = s / diagL[i];
        }
        return z;
      },
    };
  }
  throw new Error('ic0Preconditioner: pivot stays non-positive after shifts (matrix not SPD?)');
}
// SSOR：M = (D+ωL) D^-1 (D+ωU) / (ω(2-ω))，ω∈(0,2)，默认 1.2。
export function ssorPreconditioner(A, omega = 1.2) {
  const d = csrDiagonal(A);
  const scale = omega * (2 - omega);
  return {
    name: 'ssor',
    omega,
    apply(r) {
      const y = new Float64Array(A.n);
      for (let i = 0; i < A.n; i++) {
        let s = r[i];
        for (let k = A.rowPtr[i]; k < A.rowPtr[i + 1]; k++) {
          const j = A.colIdx[k];
          if (j < i) s -= omega * A.values[k] * y[j];
        }
        y[i] = s / d[i];
      }
      const z = new Float64Array(A.n);
      for (let i = A.n - 1; i >= 0; i--) {
        let s = d[i] * y[i];
        for (let k = A.rowPtr[i]; k < A.rowPtr[i + 1]; k++) {
          const j = A.colIdx[k];
          if (j > i) s -= omega * A.values[k] * z[j];
        }
        z[i] = scale * s / d[i];
      }
      return z;
    },
  };
}
export function makePreconditioner(A, kind) {
  if (!kind || kind === 'none') return null;
  if (kind === 'jacobi') return jacobiPreconditioner(A);
  if (kind === 'ic0') return ic0Preconditioner(A);
  if (kind === 'ssor') return ssorPreconditioner(A);
  if (typeof kind === 'object' && kind.apply) return kind;
  throw new Error('makePreconditioner: unknown kind ' + kind);
}

// ---------- 3. CG / PCG ----------
// 解 SPD 系统 Ax=b。tol 为相对残差 ‖r‖/‖b‖（b=0 时退化为绝对残差）。
// 返回迭代数与真残差（重算 b-Ax，非递推残差），不以递推量冒充收敛证据。
export function conjugateGradient(A, b, opts = {}) {
  const tol = opts.tol ?? 1e-10;
  const maxIter = opts.maxIter ?? Math.max(1000, 10 * A.n);
  const precond = makePreconditioner(A, opts.precond ?? null);
  const x = opts.x0 ? Float64Array.from(opts.x0) : new Float64Array(A.n);
  const bNorm = norm(b) || 1;
  let r = Float64Array.from(b);
  const Ax0 = csrMatVec(A, x);
  for (let i = 0; i < A.n; i++) r[i] -= Ax0[i];
  let z = precond ? precond.apply(r) : Float64Array.from(r);
  let p = Float64Array.from(z);
  let rz = dot(r, z);
  let iterations = 0;
  let relResidual = norm(r) / bNorm;
  while (relResidual > tol && iterations < maxIter) {
    const Ap = csrMatVec(A, p);
    const pAp = dot(p, Ap);
    if (!(pAp > 0)) break;
    const alpha = rz / pAp;
    for (let i = 0; i < A.n; i++) { x[i] += alpha * p[i]; r[i] -= alpha * Ap[i]; }
    iterations++;
    relResidual = norm(r) / bNorm;
    if (relResidual <= tol) break;
    z = precond ? precond.apply(r) : Float64Array.from(r);
    const rzNew = dot(r, z);
    const beta = rzNew / rz;
    for (let i = 0; i < A.n; i++) p[i] = z[i] + beta * p[i];
    rz = rzNew;
  }
  const Ax = csrMatVec(A, x);
  let trueRes = 0;
  for (let i = 0; i < A.n; i++) trueRes += (b[i] - Ax[i]) ** 2;
  trueRes = Math.sqrt(trueRes);
  return {
    x, iterations,
    residual: trueRes,
    relResidual: trueRes / bNorm,
    converged: trueRes / bNorm <= tol,
    preconditioner: precond ? precond.name : 'none',
  };
}

// ---------- 4. Dirichlet 消元（多 RHS 共用一次预条件子构建）----------
// fixed: Map<顶点号, 数值 | 数值数组>。B: RHS 数组的数组（每个长度 n）。
// 矩阵不变、只换 RHS 的场景（ARAP 每轮、参数化 u/v 两分量）必须走这里复用预条件子。
export function solveDirichletMulti(A, B, fixed, opts = {}) {
  const n = A.n;
  const isFixed = new Array(n).fill(false);
  for (const i of fixed.keys()) isFixed[i] = true;
  const freeId = new Int32Array(n).fill(-1);
  let nf = 0;
  for (let i = 0; i < n; i++) if (!isFixed[i]) freeId[i] = nf++;
  const fixedVal = (i, c) => {
    const v = fixed.get(i);
    return Array.isArray(v) || ArrayBuffer.isView(v) ? v[c] : v;
  };
  const trip = [];
  const rhs = B.map(b => Float64Array.from(b));
  for (let i = 0; i < n; i++) {
    for (let k = A.rowPtr[i]; k < A.rowPtr[i + 1]; k++) {
      const j = A.colIdx[k], v = A.values[k];
      if (!isFixed[i] && !isFixed[j]) trip.push([freeId[i], freeId[j], v]);
      else if (!isFixed[i] && isFixed[j]) {
        for (let c = 0; c < B.length; c++) rhs[c][i] -= v * fixedVal(j, c);
      }
    }
  }
  const Aff = csrFromTriplets(nf, trip);
  const precond = nf > 0 ? makePreconditioner(Aff, opts.precond ?? 'ic0') : null;
  const solutions = [];
  const infos = [];
  for (let c = 0; c < B.length; c++) {
    const x = new Float64Array(n);
    for (const i of fixed.keys()) x[i] = fixedVal(i, c);
    if (nf === 0) { solutions.push(x); infos.push({ iterations: 0, relResidual: 0, converged: true }); continue; }
    const bf = new Float64Array(nf);
    for (let i = 0; i < n; i++) if (!isFixed[i]) bf[freeId[i]] = rhs[c][i];
    const sol = conjugateGradient(Aff, bf, { ...opts, precond });
    for (let i = 0; i < n; i++) if (!isFixed[i]) x[i] = sol.x[freeId[i]];
    solutions.push(x);
    infos.push(sol);
  }
  return { solutions, infos, freeCount: nf, preconditioner: precond ? precond.name : 'none' };
}
export function solveDirichlet(A, b, fixed, opts = {}) {
  const { solutions, infos } = solveDirichletMulti(A, [b], fixed, opts);
  return { ...infos[0], x: solutions[0] };
}

// ---------- 5. 余切拉普拉斯 → CSR 刚度矩阵 ----------
// L_ii = Σ_j w_ij，L_ij = -w_ij，w_ij=(cotα+cotβ)/2（geometry-kernels cotanLaplacian）。
// L 半正定、零空间为常向量；加 Dirichlet 约束后正定可解。钝角边 w 可为负（见 .md 失败模式）。
export function cotanStiffnessCSR(positions, faces) {
  const { weights } = cotanLaplacian(positions, faces);
  const trip = [];
  weights.forEach((row, i) => {
    let diag = 0;
    for (const [j, w] of row) { trip.push([i, j, -w]); diag += w; }
    trip.push([i, i, diag]);
  });
  return { L: csrFromTriplets(positions.length, trip), weights };
}
// 均匀权重（umbrella）刚度：权重恒正，Tutte 嵌入定理的无翻转保证只对这类权重成立；
// 代价是算子不一致（加密不收敛，geometry-kernels 已实测 umbrella 误差为余切版 200 倍）。
export function uniformStiffnessCSR(positions, faces) {
  const { vertexNeighbors } = buildAdjacency(positions, faces);
  const trip = [];
  const weights = vertexNeighbors.map(nb => new Map(nb.map(j => [j, 1])));
  vertexNeighbors.forEach((nb, i) => {
    trip.push([i, i, nb.length]);
    nb.forEach(j => trip.push([i, j, -1]));
  });
  return { L: csrFromTriplets(positions.length, trip), weights };
}

// ---------- 6. Tutte / 调和参数化 ----------
// 边界环：只被一个面使用的有向边串成的环（圆盘拓扑假设；多环时取最长环并在返回中报告）。
export function boundaryLoop(positions, faces) {
  const edgeCount = new Map();
  const directed = [];
  for (const f of faces) {
    for (let e = 0; e < 3; e++) {
      const a = f[e], b = f[(e + 1) % 3];
      const key = a < b ? a + '_' + b : b + '_' + a;
      edgeCount.set(key, (edgeCount.get(key) || 0) + 1);
      directed.push([a, b, key]);
    }
  }
  const next = new Map();
  for (const [a, b, key] of directed) if (edgeCount.get(key) === 1) next.set(a, b);
  const loops = [];
  const seen = new Set();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop = [];
    let cur = start;
    while (cur !== undefined && !seen.has(cur)) { seen.add(cur); loop.push(cur); cur = next.get(cur); }
    if (loop.length >= 3) loops.push(loop);
  }
  loops.sort((a, b) => b.length - a.length);
  return { loop: loops[0] || [], loopCount: loops.length };
}
// 边界固定到单位圆（按边界边长比例布点），内部解调和方程 L u = 0, L v = 0。
// opts.weights: 'cotan'（默认，扭曲小但钝角可翻转）| 'uniform'（Tutte 保证无翻转）。
export function tutteParameterize(positions, faces, opts = {}) {
  const { loop, loopCount } = opts.boundary
    ? { loop: opts.boundary, loopCount: 1 }
    : boundaryLoop(positions, faces);
  if (loop.length < 3) throw new Error('tutteParameterize: no boundary loop (closed mesh needs a cut first)');
  let boundaryUV = opts.boundaryUV;
  if (!boundaryUV) {
    const lens = loop.map((v, i) => {
      const a = positions[v], b = positions[loop[(i + 1) % loop.length]];
      return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    });
    const total = lens.reduce((s, x) => s + x, 0) || 1;
    boundaryUV = [];
    let acc = 0;
    loop.forEach((v, i) => {
      const t = acc / total * 2 * Math.PI;
      boundaryUV.push([Math.cos(t), Math.sin(t)]);
      acc += lens[i];
    });
  }
  const fixed = new Map(loop.map((v, i) => [v, boundaryUV[i]]));
  const { L } = (opts.weights === 'uniform' ? uniformStiffnessCSR : cotanStiffnessCSR)(positions, faces);
  const zero = new Float64Array(positions.length);
  const { solutions, infos } = solveDirichletMulti(L, [zero, zero], fixed, opts);
  const uv = positions.map((_, i) => [solutions[0][i], solutions[1][i]]);
  return {
    uv, boundary: loop, boundaryUV, loopCount,
    solver: infos.map(s => ({ iterations: s.iterations, relResidual: s.relResidual, converged: s.converged })),
    distortion: distortionStats(positions, faces, uv),
  };
}
// 逐面雅可比奇异值 σ1≥σ2：σ1/σ2=各向异性扭曲（等角=1），det<0 为翻转。
export function distortionStats(positions, faces, uv) {
  const ratios = [];
  let flips = 0;
  for (const f of faces) {
    const [p0, p1, p2] = f.map(i => positions[i]);
    const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const l1 = Math.hypot(...e1) || 1e-300;
    const u1 = e1.map(x => x / l1);
    const cr = [
      e1[1] * (p2[2] - p0[2]) - e1[2] * (p2[1] - p0[1]),
      e1[2] * (p2[0] - p0[0]) - e1[0] * (p2[2] - p0[2]),
      e1[0] * (p2[1] - p0[1]) - e1[1] * (p2[0] - p0[0]),
    ];
    const lc = Math.hypot(...cr) || 1e-300;
    const n = cr.map(x => x / lc);
    const u2 = [
      n[1] * u1[2] - n[2] * u1[1],
      n[2] * u1[0] - n[0] * u1[2],
      n[0] * u1[1] - n[1] * u1[0],
    ];
    const X = [p0, p1, p2].map(p => {
      const d = [p[0] - p0[0], p[1] - p0[1], p[2] - p0[2]];
      return [d[0] * u1[0] + d[1] * u1[1] + d[2] * u1[2], d[0] * u2[0] + d[1] * u2[1] + d[2] * u2[2]];
    });
    const dm00 = X[1][0] - X[0][0], dm10 = X[1][1] - X[0][1];
    const dm01 = X[2][0] - X[0][0], dm11 = X[2][1] - X[0][1];
    const detDm = dm00 * dm11 - dm01 * dm10;
    if (Math.abs(detDm) < 1e-300) continue;
    const [q0, q1, q2] = f.map(i => uv[i]);
    const ds00 = q1[0] - q0[0], ds10 = q1[1] - q0[1];
    const ds01 = q2[0] - q0[0], ds11 = q2[1] - q0[1];
    const j00 = (ds00 * dm11 - ds01 * dm10) / detDm;
    const j01 = (-ds00 * dm01 + ds01 * dm00) / detDm;
    const j10 = (ds10 * dm11 - ds11 * dm10) / detDm;
    const j11 = (-ds10 * dm01 + ds11 * dm00) / detDm;
    const detJ = j00 * j11 - j01 * j10;
    if (detJ < 0) flips++;
    const a = j00 * j00 + j10 * j10;
    const b = j00 * j01 + j10 * j11;
    const c = j01 * j01 + j11 * j11;
    const tr = a + c;
    const disc = Math.sqrt(Math.max(0, tr * tr / 4 - (a * c - b * b)));
    const s1 = Math.sqrt(Math.max(0, tr / 2 + disc));
    const s2 = Math.sqrt(Math.max(0, tr / 2 - disc));
    ratios.push(s2 > 0 ? s1 / s2 : Infinity);
  }
  const sorted = [...ratios].sort((x, y) => x - y);
  const pick = q => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return {
    ratios,
    medianRatio: pick(0.5),
    p95Ratio: pick(0.95),
    maxRatio: sorted[sorted.length - 1],
    flips,
  };
}

// ---------- 7. CVT / Lloyd（2D 精确 Voronoi 胞腔）----------
// 胞腔 = 域矩形被所有垂直平分半平面裁剪（Sutherland–Hodgman），质心与能量精确积分，
// 故 Lloyd 能量严格单调不增（采样版 Lloyd 只有统计单调）。O(n²·胞腔顶点)，n≤~500 适用。
function clipHalfPlane(poly, pi, pj) {
  const mx = (pi[0] + pj[0]) / 2, my = (pi[1] + pj[1]) / 2;
  const dx = pj[0] - pi[0], dy = pj[1] - pi[1];
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = (a[0] - mx) * dx + (a[1] - my) * dy;
    const db = (b[0] - mx) * dx + (b[1] - my) * dy;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
  }
  return out;
}
export function voronoiCells(points, domain) {
  const [xmin, ymin, xmax, ymax] = domain;
  return points.map((pi, i) => {
    let poly = [[xmin, ymin], [xmax, ymin], [xmax, ymax], [xmin, ymax]];
    points.forEach((pj, j) => { if (j !== i && poly.length) poly = clipHalfPlane(poly, pi, pj); });
    return poly;
  });
}
function polygonAreaCentroid(poly) {
  let a2 = 0, cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length];
    const cr = x0 * y1 - x1 * y0;
    a2 += cr; cx += (x0 + x1) * cr; cy += (y0 + y1) * cr;
  }
  const area = a2 / 2;
  if (Math.abs(area) < 1e-300) return { area: 0, centroid: poly[0] || [0, 0] };
  return { area, centroid: [cx / (6 * area), cy / (6 * area)] };
}
function cellEnergy(poly, c) {
  let e = 0;
  for (let i = 1; i + 1 < poly.length; i++) {
    const tri = [poly[0], poly[i], poly[i + 1]];
    const area = Math.abs(
      (tri[1][0] - tri[0][0]) * (tri[2][1] - tri[0][1])
      - (tri[2][0] - tri[0][0]) * (tri[1][1] - tri[0][1])) / 2;
    const d = tri.map(p => [p[0] - c[0], p[1] - c[1]]);
    let s = 0;
    d.forEach(v => { s += v[0] * v[0] + v[1] * v[1]; });
    for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) s += d[a][0] * d[b][0] + d[a][1] * d[b][1];
    e += area / 6 * s;
  }
  return e;
}
export function cvtEnergy(points, domain) {
  const cells = voronoiCells(points, domain);
  return cells.reduce((s, poly, i) => s + cellEnergy(poly, points[i]), 0);
}
export function cvtLloyd(pointsIn, opts = {}) {
  const domain = opts.domain ?? [0, 0, 1, 1];
  const maxIter = opts.iterations ?? 50;
  const tol = opts.tol ?? 1e-7;
  let points = pointsIn.map(p => [...p]);
  const energies = [cvtEnergy(points, domain)];
  let maxMove = Infinity;
  let iterations = 0;
  for (let it = 0; it < maxIter; it++) {
    const cells = voronoiCells(points, domain);
    maxMove = 0;
    points = points.map((p, i) => {
      const { area, centroid } = polygonAreaCentroid(cells[i]);
      if (Math.abs(area) < 1e-14) return p;
      maxMove = Math.max(maxMove, Math.hypot(centroid[0] - p[0], centroid[1] - p[1]));
      return centroid;
    });
    iterations++;
    energies.push(cvtEnergy(points, domain));
    if (maxMove < tol) break;
  }
  const cells = voronoiCells(points, domain);
  const cellAreas = cells.map(poly => Math.abs(polygonAreaCentroid(poly).area));
  const meanArea = cellAreas.reduce((s, x) => s + x, 0) / cellAreas.length;
  const sdArea = Math.sqrt(cellAreas.reduce((s, x) => s + (x - meanArea) ** 2, 0) / cellAreas.length);
  return {
    points, energies, iterations, maxMove, cellAreas,
    areaCV: meanArea > 0 ? sdArea / meanArea : 0,
    energyDrop: energies[0] > 0 ? 1 - energies[energies.length - 1] / energies[0] : 0,
  };
}

// ---------- 8. ARAP-lite（局部-全局交替）----------
// 对称 4x4 特征分解（Jacobi 旋转），供 Horn 四元数法求最优旋转。
function largestEigenvectorSym4(M) {
  const a = M.map(row => [...row]);
  const v = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) off += a[p][q] ** 2;
    if (off < 1e-28) break;
    for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) {
      if (Math.abs(a[p][q]) < 1e-300) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 4; k++) {
        const akp = a[k][p], akq = a[k][q];
        a[k][p] = c * akp - s * akq;
        a[k][q] = s * akp + c * akq;
      }
      for (let k = 0; k < 4; k++) {
        const apk = a[p][k], aqk = a[q][k];
        a[p][k] = c * apk - s * aqk;
        a[q][k] = s * apk + c * aqk;
      }
      for (let k = 0; k < 4; k++) {
        const vkp = v[k][p], vkq = v[k][q];
        v[k][p] = c * vkp - s * vkq;
        v[k][q] = s * vkp + c * vkq;
      }
    }
  }
  let best = 0;
  for (let i = 1; i < 4; i++) if (a[i][i] > a[best][best]) best = i;
  return [v[0][best], v[1][best], v[2][best], v[3][best]];
}
// Horn 法：求 R 使 Σ w|R a_k - b_k|² 最小。pairs = [{a, b, w}]，a=静止边向量，b=变形边向量。
export function optimalRotation(pairs) {
  let sxx = 0, sxy = 0, sxz = 0, syx = 0, syy = 0, syz = 0, szx = 0, szy = 0, szz = 0;
  for (const { a, b, w } of pairs) {
    sxx += w * a[0] * b[0]; sxy += w * a[0] * b[1]; sxz += w * a[0] * b[2];
    syx += w * a[1] * b[0]; syy += w * a[1] * b[1]; syz += w * a[1] * b[2];
    szx += w * a[2] * b[0]; szy += w * a[2] * b[1]; szz += w * a[2] * b[2];
  }
  const N = [
    [sxx + syy + szz, syz - szy, szx - sxz, sxy - syx],
    [syz - szy, sxx - syy - szz, sxy + syx, szx + sxz],
    [szx - sxz, sxy + syx, -sxx + syy - szz, syz + szy],
    [sxy - syx, szx + sxz, syz + szy, -sxx - syy + szz],
  ];
  const q = largestEigenvectorSym4(N);
  const ql = Math.hypot(...q) || 1;
  const [qw, qx, qy, qz] = q.map(x => x / ql);
  return [
    [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw), 2 * (qx * qz + qy * qw)],
    [2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw)],
    [2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw), 1 - 2 * (qx * qx + qy * qy)],
  ];
}
const applyR = (R, v) => [
  R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2],
  R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2],
  R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2],
];
// handles: Map<顶点号, [x,y,z]>。init 'auto'（默认：句柄两两距离保持=刚性句柄时
// 刚性拟合初始化一步精确，否则静止形 positions 初始化）| 'rigid-fit' | 'harmonic'
// | 'positions'。实测教训：非刚性句柄用 rigid-fit 或 harmonic 初始化都会落入
// 交替极小化固定点（弯曲条 E=0.400/0.045 对 positions 的 0.010，边长偏差 max 99%/11% 对 2%）。
// 每轮 global 步矩阵不变：Dirichlet 系统与预条件子在 solveDirichletMulti 内构建，
// 本件每轮重建（n 小时可忽略；大网格应缓存，见 .md 规模规则）。
export function arapDeform(positions, faces, handles, opts = {}) {
  const maxIter = opts.iterations ?? 30;
  const { L, weights } = cotanStiffnessCSR(positions, faces);
  let deformed;
  let initMode = opts.init ?? 'auto';
  if (initMode === 'auto') {
    const idx = [...handles.keys()];
    let rigid = idx.length >= 1;
    for (let a = 0; a < idx.length && rigid; a++) for (let b = a + 1; b < idx.length; b++) {
      const d0 = Math.hypot(...positions[idx[a]].map((x, d) => x - positions[idx[b]][d]));
      const d1 = Math.hypot(...handles.get(idx[a]).map((x, d) => x - handles.get(idx[b])[d]));
      if (Math.abs(d1 - d0) > 1e-6 * (1 + d0)) rigid = false;
    }
    initMode = rigid ? 'rigid-fit' : 'positions';
  }
  if (initMode === 'harmonic') {
    const rhs0 = [0, 1, 2].map(d => csrMatVec(L, positions.map(p => p[d])));
    const sol0 = solveDirichletMulti(L, rhs0, handles, opts);
    deformed = positions.map((_, i) => [sol0.solutions[0][i], sol0.solutions[1][i], sol0.solutions[2][i]]);
  } else if (initMode === 'rigid-fit' && handles.size >= 1) {
    const idx = [...handles.keys()];
    const cs = [0, 0, 0], ct = [0, 0, 0];
    idx.forEach(i => {
      for (let d = 0; d < 3; d++) { cs[d] += positions[i][d] / idx.length; ct[d] += handles.get(i)[d] / idx.length; }
    });
    const R = idx.length >= 3
      ? optimalRotation(idx.map(i => ({
          a: positions[i].map((x, d) => x - cs[d]),
          b: handles.get(i).map((x, d) => x - ct[d]),
          w: 1,
        })))
      : [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    deformed = positions.map(p => {
      const r = applyR(R, p.map((x, d) => x - cs[d]));
      return r.map((x, d) => x + ct[d]);
    });
  } else {
    deformed = positions.map(p => [...p]);
  }
  for (const [i, t] of handles) deformed[i] = [...t];
  const energies = [];
  let rotations = positions.map(() => [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  let solverIterations = 0;
  for (let it = 0; it < maxIter; it++) {
    rotations = positions.map((p, i) => {
      const pairs = [];
      for (const [j, w] of weights[i]) {
        pairs.push({
          a: p.map((x, d) => x - positions[j][d]),
          b: deformed[i].map((x, d) => x - deformed[j][d]),
          w,
        });
      }
      return pairs.length ? optimalRotation(pairs) : rotations[i];
    });
    let energy = 0;
    positions.forEach((p, i) => {
      for (const [j, w] of weights[i]) {
        const ra = applyR(rotations[i], p.map((x, d) => x - positions[j][d]));
        const db = deformed[i].map((x, d) => x - deformed[j][d]);
        energy += 0.5 * w * ((db[0] - ra[0]) ** 2 + (db[1] - ra[1]) ** 2 + (db[2] - ra[2]) ** 2);
      }
    });
    energies.push(energy);
    const rhs = [0, 1, 2].map(() => new Float64Array(positions.length));
    positions.forEach((p, i) => {
      for (const [j, w] of weights[i]) {
        const e = p.map((x, d) => x - positions[j][d]);
        const ri = applyR(rotations[i], e);
        const rj = applyR(rotations[j], e);
        for (let d = 0; d < 3; d++) rhs[d][i] += 0.5 * w * (ri[d] + rj[d]);
      }
    });
    const { solutions, infos } = solveDirichletMulti(L, rhs, handles, opts);
    solverIterations += infos.reduce((s, x) => s + x.iterations, 0);
    deformed = positions.map((_, i) => [solutions[0][i], solutions[1][i], solutions[2][i]]);
    if (it > 0 && Math.abs(energies[it] - energies[it - 1]) <= 1e-12 * (1 + Math.abs(energies[it]))) break;
  }
  return { positions: deformed, rotations, energies, solverIterations };
}
// 边长相对偏差统计（ARAP 验收量；对照组如拉普拉斯编辑同口径比较）
export function edgeStretchStats(positions, faces, deformed) {
  const { edges } = buildAdjacency(positions, faces);
  const devs = edges.map(({ a, b }) => {
    const l0 = Math.hypot(...positions[a].map((x, d) => x - positions[b][d]));
    const l1 = Math.hypot(...deformed[a].map((x, d) => x - deformed[b][d]));
    return l0 > 0 ? Math.abs(l1 / l0 - 1) : 0;
  }).sort((x, y) => x - y);
  const pick = q => devs[Math.min(devs.length - 1, Math.floor(q * devs.length))];
  return { median: pick(0.5), p95: pick(0.95), max: devs[devs.length - 1] };
}
