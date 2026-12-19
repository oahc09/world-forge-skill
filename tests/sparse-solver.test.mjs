// sparse-solver.test.mjs — 解析真值单测（node 直接跑）
// 真值来源：构造已知解 x*（b=Ax*）、平面参数化 σ=1、CVT 单点能量 1/6、
// ARAP 刚性变换能量零点、拉普拉斯行和为零/常向量零空间。
import {
  csrFromTriplets, csrFromDense, csrMatVec, csrDiagonal, csrEntry,
  poissonGridCSR, conjugateGradient, solveDirichlet, solveDirichletMulti,
  cotanStiffnessCSR, tutteParameterize, boundaryLoop, distortionStats,
  cvtLloyd, cvtEnergy, voronoiCells, optimalRotation, arapDeform, edgeStretchStats,
} from '../adapters/threejs/detail/sparse-solver.js';

let count = 0, failed = 0;
function ok(cond, msg) { count++; if (!cond) { failed++; console.log('FAIL:', msg); } }
function approx(a, b, tol, msg) { ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, want ${b} ±${tol}`); }
let seed = 42;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

function diskMesh(nr, nt, fn) {
  const pos = [[0, 0, fn(0, 0)]];
  const faces = [];
  for (let r = 1; r <= nr; r++) for (let t = 0; t < nt; t++) {
    const rad = r / nr, th = t / nt * 2 * Math.PI;
    const x = rad * Math.cos(th), y = rad * Math.sin(th);
    pos.push([x, y, fn(x, y)]);
  }
  const id = (r, t) => 1 + (r - 1) * nt + ((t % nt) + nt) % nt;
  for (let t = 0; t < nt; t++) faces.push([0, id(1, t + 1), id(1, t)]);
  for (let r = 1; r < nr; r++) for (let t = 0; t < nt; t++) {
    faces.push([id(r, t), id(r + 1, t + 1), id(r + 1, t)]);
    faces.push([id(r, t), id(r, t + 1), id(r + 1, t + 1)]);
  }
  return { positions: pos, faces };
}
function gridMesh(nx, ny, lx = 4, ly = 1) {
  const pos = [], faces = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) pos.push([i / (nx - 1) * lx, j / (ny - 1) * ly, 0]);
  const id = (i, j) => j * nx + i;
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    faces.push([id(i, j), id(i + 1, j), id(i, j + 1)]);
    faces.push([id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)]);
  }
  return { positions: pos, faces };
}

// ---------- 1. CSR 构造/运算 ----------
{
  const A = csrFromTriplets(3, [[0, 0, 2], [0, 0, 1], [0, 2, -1], [1, 1, 4], [2, 0, -1], [2, 2, 3], [1, 0, 0]]);
  approx(csrEntry(A, 0, 0), 3, 0, 'triplet duplicates merged');
  approx(csrEntry(A, 0, 1), 0, 0, 'missing entry is zero');
  const y = csrMatVec(A, [1, 2, 3]);
  approx(y[0], 0, 1e-12, 'matvec row0');
  approx(y[1], 8, 1e-12, 'matvec row1');
  approx(y[2], 8, 1e-12, 'matvec row2');
  const d = csrDiagonal(A);
  ok(d[0] === 3 && d[1] === 4 && d[2] === 3, 'diagonal extraction');
  const B = csrFromDense([[2, -1], [-1, 2]]);
  approx(csrMatVec(B, [1, 1])[0], 1, 1e-12, 'dense to csr matvec');
}

// ---------- 2. 已知解系统 + 预条件对比（Poisson 32x32）----------
{
  const A = poissonGridCSR(32, 32);
  const n = A.n;
  const xs = Array.from({ length: n }, (_, i) => Math.sin(i * 0.01) + (i % 7) / 7);
  const b = csrMatVec(A, xs);
  const results = {};
  for (const pc of [null, 'jacobi', 'ic0', 'ssor']) {
    const r = conjugateGradient(A, b, { tol: 1e-10, precond: pc });
    results[pc || 'cg'] = r;
    ok(r.converged && r.relResidual < 1e-9, `${pc || 'cg'} relResidual ${r.relResidual.toExponential(2)} < 1e-9`);
    const err = Math.max(...r.x.map((v, i) => Math.abs(v - xs[i])));
    ok(err < 1e-7, `${pc || 'cg'} solution err ${err.toExponential(2)} < 1e-7`);
  }
  console.log(`[poisson32] cg=${results.cg.iterations} jacobi=${results.jacobi.iterations} ic0=${results.ic0.iterations} ssor=${results.ssor.iterations}`);
  ok(results.cg.iterations >= 60 && results.cg.iterations <= 160, 'cg iterations in predicted band');
  ok(results.jacobi.iterations === results.cg.iterations, 'jacobi is scalar multiple on uniform laplacian: zero gain');
  ok(results.ic0.iterations < 0.6 * results.cg.iterations, 'ic0 cuts >40% iterations');
  ok(results.ssor.iterations < results.cg.iterations && results.ssor.iterations > results.ic0.iterations, 'ssor between cg and ic0');
}

// ---------- 3. 病态对角缩放：Jacobi 的主场 ----------
{
  const A = poissonGridCSR(32, 32);
  const n = A.n;
  const d = Array.from({ length: n }, (_, i) => Math.pow(10, 2 * ((i * 2654435761 % 1000) / 1000)));
  const trip = [];
  for (let i = 0; i < n; i++) for (let k = A.rowPtr[i]; k < A.rowPtr[i + 1]; k++) {
    trip.push([i, A.colIdx[k], A.values[k] * d[i] * d[A.colIdx[k]]]);
  }
  const A2 = csrFromTriplets(n, trip);
  const xs = Array.from({ length: n }, (_, i) => Math.sin(i * 0.01));
  const x2 = xs.map((v, i) => v / d[i]);
  const b2 = csrMatVec(A2, x2);
  const cg = conjugateGradient(A2, b2, { tol: 1e-10, maxIter: 10000 });
  const jac = conjugateGradient(A2, b2, { tol: 1e-10, precond: 'jacobi' });
  const ic0 = conjugateGradient(A2, b2, { tol: 1e-10, precond: 'ic0' });
  console.log(`[scaled] cg=${cg.iterations} jacobi=${jac.iterations} ic0=${ic0.iterations}`);
  ok(cg.converged && jac.converged && ic0.converged, 'scaled system all converge');
  ok(cg.iterations > 5 * jac.iterations, 'jacobi rescues diagonal scaling (>5x fewer iterations)');
  ok(ic0.iterations < jac.iterations, 'ic0 still beats jacobi on scaled system');
}

// ---------- 4. Dirichlet 消元 + 极值原理 ----------
{
  const A = poissonGridCSR(16, 16);
  const fixed = new Map([[0, 1], [15, -1], [240, 0.5], [255, 0]]);
  const sol = solveDirichlet(A, new Float64Array(A.n), fixed, { tol: 1e-11 });
  ok(sol.converged, 'dirichlet solve converged');
  for (const [i, v] of fixed) approx(sol.x[i], v, 0, `fixed value exact at ${i}`);
  const mx = Math.max(...sol.x), mn = Math.min(...sol.x);
  ok(mx <= 1 + 1e-9 && mn >= -1 - 1e-9, `harmonic max principle [${mn.toFixed(3)}, ${mx.toFixed(3)}]`);
  const multi = solveDirichletMulti(A, [new Float64Array(A.n), new Float64Array(A.n)],
    new Map([[0, [1, 2]], [255, [3, 4]]]), {});
  approx(multi.solutions[0][0], 1, 0, 'multi-rhs component 0 fixed');
  approx(multi.solutions[1][255], 4, 0, 'multi-rhs component 1 fixed');
}

// ---------- 5. 余切刚度矩阵不变量 ----------
{
  const hemi = diskMesh(8, 24, (x, y) => Math.sqrt(Math.max(0, 1 - x * x - y * y)) * 0.9);
  const { L } = cotanStiffnessCSR(hemi.positions, hemi.faces);
  const ones = new Float64Array(L.n).fill(1);
  const L1 = csrMatVec(L, ones);
  ok(Math.max(...L1.map(Math.abs)) < 1e-9, 'cotan stiffness annihilates constants (row sum zero)');
  let symErr = 0;
  for (let i = 0; i < L.n; i++) for (let k = L.rowPtr[i]; k < L.rowPtr[i + 1]; k++) {
    symErr = Math.max(symErr, Math.abs(L.values[k] - csrEntry(L, L.colIdx[k], i)));
  }
  ok(symErr < 1e-12, `cotan stiffness symmetric (err ${symErr.toExponential(2)})`);
  const v = Array.from({ length: L.n }, () => rnd() - 0.5);
  const Lv = csrMatVec(L, v);
  const quad = v.reduce((s, x, i) => s + x * Lv[i], 0);
  ok(quad >= -1e-9, `cotan stiffness PSD (v^T L v=${quad.toFixed(4)})`);
}

// ---------- 6. Tutte 参数化 ----------
{
  const flat = diskMesh(8, 24, () => 0);
  const rf = tutteParameterize(flat.positions, flat.faces, {});
  approx(rf.distortion.medianRatio, 1, 0.01, 'flat disk sigma ratio median = 1 (analytic)');
  ok(rf.distortion.flips === 0, 'flat disk no flips');
  rf.boundary.forEach((v, i) => {
    approx(rf.uv[v][0], rf.boundaryUV[i][0], 0, 'boundary uv exact u');
    approx(rf.uv[v][1], rf.boundaryUV[i][1], 0, 'boundary uv exact v');
    approx(Math.hypot(...rf.uv[v]), 1, 1e-12, 'boundary on unit circle');
  });
  const hemi = diskMesh(12, 36, (x, y) => Math.sqrt(Math.max(0, 1 - x * x - y * y)) * 0.9);
  const rc = tutteParameterize(hemi.positions, hemi.faces, { weights: 'cotan' });
  const ru = tutteParameterize(hemi.positions, hemi.faces, { weights: 'uniform' });
  console.log(`[tutte hemi] cotan med=${rc.distortion.medianRatio.toFixed(3)} p95=${rc.distortion.p95Ratio.toFixed(3)} uniform med=${ru.distortion.medianRatio.toFixed(3)} p95=${ru.distortion.p95Ratio.toFixed(3)}`);
  ok(rc.distortion.flips === 0 && ru.distortion.flips === 0, 'hemisphere no flips both weights');
  ok(rc.distortion.medianRatio < 1.5 && rc.distortion.p95Ratio < 3, 'cotan sigma within spec band (med<1.5 p95<3)');
  ok(rc.distortion.medianRatio < ru.distortion.medianRatio, 'cotan distortion beats uniform (consistent operator)');
  ok(rc.solver.every(s => s.converged), 'tutte internal solves converged');
  const tet = { positions: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]], faces: [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]] };
  ok(boundaryLoop(tet.positions, tet.faces).loop.length === 0, 'closed mesh has no boundary loop');
  let threw = false;
  try { tutteParameterize(tet.positions, tet.faces, {}); } catch { threw = true; }
  ok(threw, 'tutte on closed mesh throws (needs cut)');
  const stats = distortionStats(flat.positions, flat.faces, flat.positions.map(p => [p[0], p[1]]));
  approx(stats.medianRatio, 1, 1e-9, 'identity uv sigma ratio exactly 1');
}

// ---------- 7. CVT / Lloyd ----------
{
  approx(cvtEnergy([[0.5, 0.5]], [0, 0, 1, 1]), 1 / 6, 1e-12, 'single-point cvt energy = 1/6 (analytic)');
  const one = cvtLloyd([[0.2, 0.8]], { iterations: 5 });
  approx(one.points[0][0], 0.5, 1e-12, 'single point moves to centroid x');
  approx(one.points[0][1], 0.5, 1e-12, 'single point moves to centroid y');
  seed = 42;
  const pts = Array.from({ length: 64 }, () => [rnd(), rnd()]);
  const cvt = cvtLloyd(pts, { iterations: 50 });
  console.log(`[cvt] E ${cvt.energies[0].toFixed(5)} -> ${cvt.energies[cvt.energies.length - 1].toFixed(5)} drop=${(cvt.energyDrop * 100).toFixed(1)}% areaCV=${cvt.areaCV.toFixed(3)}`);
  for (let i = 1; i < cvt.energies.length; i++) {
    ok(cvt.energies[i] <= cvt.energies[i - 1] + 1e-12, `lloyd energy monotone step ${i}`);
  }
  ok(cvt.energyDrop > 0.35, 'cvt energy drop >35%');
  ok(cvt.areaCV < 0.2, 'cvt cell area CV < 0.2');
  approx(cvt.cellAreas.reduce((s, x) => s + x, 0), 1, 1e-9, 'voronoi cells tile unit square');
  ok(cvt.points.every(p => p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1), 'cvt points stay in domain');
  ok(voronoiCells(pts, [0, 0, 1, 1]).every(c => c.length >= 3), 'all voronoi cells non-empty');
}

// ---------- 8. ARAP-lite ----------
{
  const th = 37 * Math.PI / 180;
  const R = [[Math.cos(th), -Math.sin(th), 0], [Math.sin(th), Math.cos(th), 0], [0, 0, 1]];
  const pairs = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 2, 3]].map(a => ({
    a, w: 1,
    b: [R[0][0] * a[0] + R[0][1] * a[1], R[1][0] * a[0] + R[1][1] * a[1], a[2]],
  }));
  const Rest = optimalRotation(pairs);
  let rErr = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) rErr = Math.max(rErr, Math.abs(Rest[i][j] - R[i][j]));
  ok(rErr < 1e-9, `horn rotation recovery err ${rErr.toExponential(2)}`);

  const t = [0.5, -0.3, 0.8];
  const rigid = p => [R[0][0] * p[0] + R[0][1] * p[1] + t[0], R[1][0] * p[0] + R[1][1] * p[1] + t[1], p[2] + t[2]];
  const sheet = gridMesh(9, 7, 2, 1.5);
  const rh = new Map([0, 8, 54, 62].map(i => [i, rigid(sheet.positions[i])]));
  const rr = arapDeform(sheet.positions, sheet.faces, rh, { iterations: 10 });
  const rigidErr = Math.max(...rr.positions.map((p, i) =>
    Math.hypot(...p.map((x, d) => x - rigid(sheet.positions[i])[d]))));
  console.log(`[arap rigid] err=${rigidErr.toExponential(2)} E=${rr.energies[rr.energies.length - 1].toExponential(2)}`);
  ok(rigidErr < 1e-6, 'arap rigid transform recovered (err < 1e-6)');
  ok(rr.energies[rr.energies.length - 1] < 1e-12, 'arap rigid energy ~ 0');

  const bar = gridMesh(21, 4);
  const handles = new Map();
  for (let j = 0; j < 4; j++) {
    handles.set(j * 21, [...bar.positions[j * 21]]);
    handles.set(j * 21 + 20, [3.2, bar.positions[j * 21 + 20][1], 1.6]);
  }
  const bend = arapDeform(bar.positions, bar.faces, handles, { iterations: 30 });
  const stretch = edgeStretchStats(bar.positions, bar.faces, bend.positions);
  const { L } = cotanStiffnessCSR(bar.positions, bar.faces);
  const rhs = [0, 1, 2].map(d => csrMatVec(L, bar.positions.map(p => p[d])));
  const lap = solveDirichletMulti(L, rhs, handles, {});
  const lapPos = bar.positions.map((_, i) => [lap.solutions[0][i], lap.solutions[1][i], lap.solutions[2][i]]);
  const lapStretch = edgeStretchStats(bar.positions, bar.faces, lapPos);
  console.log(`[arap bend] stretch med=${(stretch.median * 100).toFixed(2)}% p95=${(stretch.p95 * 100).toFixed(2)}% laplacian med=${(lapStretch.median * 100).toFixed(2)}%`);
  for (let i = 1; i < bend.energies.length; i++) {
    ok(bend.energies[i] <= bend.energies[i - 1] + 1e-9, `arap energy monotone round ${i}`);
  }
  ok(stretch.median < 0.015 && stretch.p95 < 0.08, 'arap bend edge stretch bounded (med<1.5% p95<8%)');
  ok(stretch.median < 0.5 * lapStretch.median, 'arap beats laplacian edit by >2x median stretch');
  for (const [i, target] of handles) {
    approx(bend.positions[i][0], target[0], 1e-9, 'arap handle exact x');
    approx(bend.positions[i][2], target[2], 1e-9, 'arap handle exact z');
  }
}

console.log(`\n${count - failed}/${count} assertions passed`);
if (failed) process.exit(1);
