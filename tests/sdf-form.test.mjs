// sdf-form.test.mjs — 解析真值单测（node 直接跑）
// 真值来源：球/胶囊/椭球/圆环解析体积、基元轴上距离、球面主曲率 κ=1/R、
// 欧拉公式（球面 2/圆环 0）、硬 min 交界梯度跳变（拼装等价 bypass）。
// 标定背景：research/theory-practice-loop/LOG.md R3（假设-预测-实测账）。
import {
  sphere, capsule, cone, roundBox, ellipsoid, torus,
  sdfPrim, fieldFromPrims, compileFieldXYZ, cubicBounds,
  extractMesh, weldMesh, auditMesh, meshSaddleFrac, fieldCurvatureAt,
  lodTiers, projectToSurface, gradientJumpAlong,
  quadrupedPrims, buildSdfForm,
} from '../adapters/threejs/forms/sdf-form.js';

let count = 0, failed = 0;
function ok(cond, msg) { count++; if (!cond) { failed++; console.log('FAIL:', msg); } }
function approx(a, b, tol, msg) { ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, want ${b} ±${tol}`); }
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

// ---------- 1. 基元解析距离 ----------
{
  approx(sdfPrim([3, 0, 0], sphere([0, 0, 0], 1)), 2, 1e-12, 'sphere outside');
  approx(sdfPrim([0, 0, 0], sphere([0, 0, 0], 1)), -1, 1e-12, 'sphere center');
  approx(sdfPrim([0, 2, 0], capsule([0, -0.5, 0], [0, 0.5, 0], 0.3)), 1.2, 1e-12, 'capsule cap');
  approx(sdfPrim([0.5, 0, 0], capsule([0, -0.5, 0], [0, 0.5, 0], 0.3)), 0.2, 1e-12, 'capsule side');
  // 锥台：轴上两端外、侧面（R3 曾记错 iq 公式 y2/z2 系数，此三点锁定）
  const cn = cone([0, -0.5, 0], [0, 0.5, 0], 0.4, 0.15);
  approx(sdfPrim([0, 0.9, 0], cn), 0.25, 1e-9, 'cone beyond tip = |p-b|-r2');
  approx(sdfPrim([0, -0.9, 0], cn), 0.0, 1e-9, 'cone beyond base = |p-a|-r1');
  approx(sdfPrim([0, 0.5, 0], cn), -0.15, 1e-9, 'cone tip center');
  ok(sdfPrim([0.28, 0, 0], cn) > -0.02 && sdfPrim([0.28, 0, 0], cn) < 0.02,
    'cone side near surface at mid radius');
  approx(sdfPrim([1.5, 0, 0], roundBox([0, 0, 0], [0.5, 0.4, 0.3], 0.1)), 0.9, 1e-12, 'roundBox face');
  approx(sdfPrim([0.8, 0, 0], ellipsoid([0, 0, 0], [0.8, 0.5, 0.35])), 0, 1e-9, 'ellipsoid surface x');
  approx(sdfPrim([0, 0.5, 0], ellipsoid([0, 0, 0], [0.8, 0.5, 0.35])), 0, 1e-9, 'ellipsoid surface y');
  approx(sdfPrim([0.95, 0, 0], torus([0, 0, 0], [0, 1, 0], 0.7, 0.25)), 0, 1e-12, 'torus outer equator');
  approx(sdfPrim([0, 0.25, 0], torus([0, 0, 0], [0, 1, 0], 0.7, 0.25)),
    Math.hypot(0.7, 0.25) - 0.25, 1e-12, 'torus axis point');
}
// 编译版与数组版逐点一致（含 sub 与包围球跳过路径）
{
  const prims = [...quadrupedPrims({}),
    sphere([0, 1.0, 0.9], 0.2, { op: 'sub', k: 0.04 }),
    roundBox([0, 0.5, -0.5], [0.2, 0.2, 0.2], 0.05),
    torus([0, 1.6, 0], [0, 0, 1], 0.3, 0.08)];
  const fa = fieldFromPrims(prims, { k: 0.06 });
  const fx = compileFieldXYZ(prims, { k: 0.06 });
  let maxDiff = 0;
  for (let i = 0; i < 3000; i++) {
    const p = [(rnd() - 0.5) * 3, rnd() * 2.2 - 0.2, (rnd() - 0.5) * 3.4];
    maxDiff = Math.max(maxDiff, Math.abs(fa(p) - fx(p[0], p[1], p[2])));
  }
  ok(maxDiff < 1e-12, `compiled field matches array field (maxDiff ${maxDiff})`);
  const b = cubicBounds(prims, 0.08);
  approx(b.max[0] - b.min[0], b.max[1] - b.min[1], 1e-12, 'cubicBounds is cube (xy)');
  approx(b.max[0] - b.min[0], b.max[2] - b.min[2], 1e-12, 'cubicBounds is cube (xz)');
}

// ---------- 2. 提取解析真值：体积/面积/拓扑 ----------
{
  const exactV = 4 / 3 * Math.PI, exactA = 4 * Math.PI;
  const errs = [];
  for (const res of [32, 64]) {
    const f = fieldFromPrims([sphere([0, 0, 0], 1)]);
    f.xyz = compileFieldXYZ([sphere([0, 0, 0], 1)]);
    const m = extractMesh(f, { min: [-1.3, -1.3, -1.3], max: [1.3, 1.3, 1.3], res });
    errs.push(Math.abs(m.volume - exactV) / exactV);
    ok(Math.abs(m.area - exactA) / exactA < 0.01, `sphere area err res${res} <1%`);
    const a = auditMesh(m.positions, m.faces, { field: f });
    ok(a.euler === 2 && a.components === 1 && a.boundaryEdges === 0 && a.nonmanifoldEdges === 0,
      `sphere topology res${res}: euler2/comp1/watertight`);
    ok(a.saddleFrac < 0.01, `sphere field saddle ~0 (got ${a.saddleFrac})`);
    approx(a.meanCurvP50, 1, 0.05, `sphere mean curvature =1/R res${res}`);
  }
  ok(errs[0] < 0.01 && errs[1] < 0.002, `sphere volume errs ${errs.map(e => e.toFixed(4))}`);
  ok(errs[0] / errs[1] > 2 && errs[0] / errs[1] < 8, 'sphere volume err ~O(h^2)');
  // MT 网格离散曲率噪声诊断：球面鞍部占比应显著 >0（勿作审计量的证据）
  const f = fieldFromPrims([sphere([0, 0, 0], 1)]);
  f.xyz = compileFieldXYZ([sphere([0, 0, 0], 1)]);
  const m = extractMesh(f, { min: [-1.3, -1.3, -1.3], max: [1.3, 1.3, 1.3], res: 40 });
  ok(meshSaddleFrac(m.positions, m.faces) > 0.15, 'MT mesh curvature saddle noise >15% on sphere');
  const fc = fieldCurvatureAt(f.xyz, [0.6, 0.8, 0]);
  approx(fc.k1, 1, 0.02, 'field curvature k1 sphere');
  approx(fc.k2, 1, 0.02, 'field curvature k2 sphere');
}
{
  const cap = buildSdfForm([capsule([0, -0.6, 0], [0, 0.6, 0], 0.4)], { res: 56 });
  const exact = Math.PI * 0.16 * 1.2 + 4 / 3 * Math.PI * 0.064;
  ok(Math.abs(cap.audit.volume - exact) / exact < 0.01, 'capsule volume <1%');
  const ell = buildSdfForm([ellipsoid([0, 0, 0], [0.8, 0.5, 0.35])], { res: 56 });
  ok(Math.abs(ell.audit.volume - 4 / 3 * Math.PI * 0.8 * 0.5 * 0.35) /
     (4 / 3 * Math.PI * 0.8 * 0.5 * 0.35) < 0.01, 'ellipsoid volume <1%');
  const tor = buildSdfForm([torus([0, 0, 0], [0, 1, 0], 0.7, 0.25)], { res: 64 });
  ok(Math.abs(tor.audit.volume - 2 * Math.PI ** 2 * 0.7 * 0.0625) /
     (2 * Math.PI ** 2 * 0.7 * 0.0625) < 0.01, 'torus volume <1%');
  ok(tor.audit.euler === 0 && tor.audit.components === 1, 'torus euler=0 genus1');
  const sub = buildSdfForm([sphere([0, 0, 0], 1),
    sphere([0.8, 0, 0], 0.6, { op: 'sub', k: 0.05 })], { res: 48 });
  ok(sub.audit.volume < 4 / 3 * Math.PI * 0.95 && sub.audit.euler === 2, 'sub bite volume/euler');
  // weldMesh 工具：两三角共享边焊接
  const w = weldMesh([[0,0,0],[1,0,0],[0,1,0],[1,0,0],[1,1,0],[0,1,0]],
    [[0,1,2],[3,4,5]], 1e-6);
  ok(w.positions.length === 4 && w.faces.length === 2, 'weldMesh merges shared verts');
}

// ---------- 3. 交界梯度：smooth-min vs 硬 min（拼装 bypass） ----------
{
  const prims = quadrupedPrims({});
  const path = [];
  for (let i = 0; i <= 120; i++) path.push([0.20, 0.25 + i / 120 * 0.60, 0.62]);
  const hard = gradientJumpAlong(fieldFromPrims(prims, { k: 0 }), path);
  const smooth = gradientJumpAlong(fieldFromPrims(prims, { k: 0.06 }), path);
  ok(hard.maxJump > 0.4, `quad leg junction hard jump ${hard.maxJump.toFixed(3)} >0.4`);
  ok(smooth.maxJump < 0.12, `quad leg junction smooth jump ${smooth.maxJump.toFixed(3)} <0.12`);
  ok(hard.maxJump / smooth.maxJump > 5, 'junction gradient jump ratio >5x');
  const two = k => fieldFromPrims([sphere([-0.5, 0, 0], 0.7), sphere([0.5, 0, 0], 0.7)], { k });
  const arc = [];
  for (let i = 0; i <= 80; i++) { const a = -1.1 + i / 80 * 2.2;
    arc.push([Math.sin(a) * 0.9, Math.cos(a) * 0.9, 0]); }
  ok(gradientJumpAlong(two(0), arc).maxJump > 0.35, 'two-sphere hard jump >0.35');
  ok(gradientJumpAlong(two(0.4), arc).maxJump < 0.08, 'two-sphere smin k=0.4 jump <0.08');
  const f = fieldFromPrims(prims, { k: 0.06 });
  const proj = projectToSurface(f, [0.2, 0.5, 0.9]);
  ok(Math.abs(f(proj)) < 1e-6, 'projectToSurface lands on zero set');
}

// ---------- 4. 四足配方审计 + k 剂量 ----------
let quad56;
{
  const prims = quadrupedPrims({});
  ok(prims.length >= 20 && prims.length <= 28, `quad prim count ${prims.length}`);
  quad56 = buildSdfForm(prims, { k: 0.06, res: 56 });
  const a = quad56.audit;
  ok(a.euler === 2 && a.components === 1 && a.boundaryEdges === 0 && a.nonmanifoldEdges === 0,
    `quad topology euler${a.euler}/comp${a.components}/bnd${a.boundaryEdges}`);
  ok(a.saddleFrac > 0.25 && a.saddleFrac < 0.5,
    `quad saddle frac ${(a.saddleFrac * 100).toFixed(1)}% in 25-50%`);
  ok(quad56.mesh.gradFallback === 0, 'quad gradient normals no fallback');
  ok(quad56.mesh.degenerate === 0, 'quad extract no degenerate faces');
  const hard = buildSdfForm(prims, { k: 0, res: 48 });
  const smooth48 = buildSdfForm(prims, { k: 0.06, res: 48 });
  ok(smooth48.audit.volume > hard.audit.volume * 1.01,
    'smin fillet adds volume >1% vs hard union');
  ok(smooth48.audit.saddleFrac > hard.audit.saddleFrac * 1.8,
    'saddle frac smooth >> hard');
  // k 剂量：体积单调增、腿间间隙 k=0.12 仍未长膜（场值 >0）
  let prevV = 0, mono = true;
  for (const k of [0, 0.03, 0.06, 0.09, 0.12]) {
    const b = buildSdfForm(prims, { k, res: 40 });
    if (b.audit.volume < prevV) mono = false;
    prevV = b.audit.volume;
    if (k === 0.12) ok(b.field([0, 0.55, 0.49]) > 0.02, 'leg gap open at k=0.12');
  }
  ok(mono, 'volume monotonic in k');
  // 确定性：同参两次提取逐位一致
  const again = buildSdfForm(prims, { k: 0.06, res: 40 });
  const first = buildSdfForm(prims, { k: 0.06, res: 40 });
  ok(again.mesh.faces.length === first.mesh.faces.length &&
     again.audit.volume === first.audit.volume, 'deterministic extract');
  // Taubin 收尾体积漂移小（默认关的依据：梯度法向已够）
  const tb = buildSdfForm(prims, { k: 0.06, res: 48, taubin: 4 });
  ok(Math.abs(tb.audit.volume / smooth48.audit.volume - 1) < 0.01, 'taubin4 volume drift <1%');
}

// ---------- 5. QEM LOD ----------
{
  const tiers = lodTiers(quad56.mesh.positions, quad56.mesh.faces, quad56.field,
    [0.5, 0.25, 0.1]);
  ok(tiers.length === 3, 'lod tiers count');
  for (const t of tiers) {
    ok(Math.abs(t.faces.length - t.targetFaces) <= Math.max(4, t.targetFaces * 0.02),
      `lod ${t.ratio} faces ${t.faces.length}~${t.targetFaces}`);
    ok(t.euler === 2 && t.nonmanifoldEdges === 0 && t.boundaryEdges === 0,
      `lod ${t.ratio} topology preserved`);
    ok(Math.abs(t.volumeDrift) < 0.01, `lod ${t.ratio} volume drift <1%`);
  }
  ok(tiers[0].hausdorffP95 < tiers[1].hausdorffP95 &&
     tiers[1].hausdorffP95 < tiers[2].hausdorffP95, 'hausdorff P95 monotonic');
  ok(tiers[1].hausdorffP95 < 0.005, `lod25% hausdorff P95 ${tiers[1].hausdorffP95.toFixed(4)} <0.005`);
  ok(tiers[2].hausdorffMax < 0.05, `lod10% hausdorff max ${tiers[2].hausdorffMax.toFixed(4)} <0.05`);
}

// ---------- 6. 薄特征阈值（耳样锥台突起） ----------
{
  const fixture = (dx, r1) => buildSdfForm(
    [sphere([0, -0.25, 0], 0.32),
     cone([dx, 0, dx], [dx + 0.05, 0.22, dx], r1, r1 * 0.45, { k: 0.015 })],
    { k: 0.04, res: 56, margin: 0.05 });
  const thick = fixture(0.008, 0.05); // r1/h≈3
  ok(thick.audit.components === 1 && thick.audit.euler === 2, 'thin r/h~3 connected');
  const ymax = Math.max(...thick.mesh.positions.map(p => p[1]));
  approx(ymax, 0.22 + 0.05 * 0.45, 0.01, 'thin r/h~3 tip preserved');
  const thin = fixture(0.008, 0.016); // r1/h≈1，不利对齐
  ok(thin.audit.components >= 2, `thin r/h~1 disconnects (comp ${thin.audit.components})`);
  const mid = fixture(0.008, 0.022); // r1/h≈1.35：尖端缩短
  const midY = Math.max(...mid.mesh.positions.map(p => p[1]));
  ok(midY < 0.22 + 0.022 * 0.45 - 0.008, `thin r/h~1.35 tip shortened (${midY.toFixed(3)})`);
}

console.log(`sdf-form: ${count - failed}/${count} passed`);
if (failed) process.exit(1);
