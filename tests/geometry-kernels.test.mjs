// kernels.test.mjs — 解析真值单测（node 直接跑）
// 阈值全部来自解析解（球/环面曲率、体积面积、单位分解），不拍脑袋。
import {
  bsplineBasis, clampedKnots, bsplinePoint, deBoor, buildAdjacency,
  cotanLaplacian, curvature, laplacianSmooth, taubinSmooth, meshVolumeArea,
  sdfSphere, sdfCapsule, smoothMin, sdfGradient, marchingTetrahedra,
  qemSimplify, parallelTransportFrames, loftSweep, vlen, vsub, vdot, vnorm,
} from '../adapters/threejs/detail/geometry-kernels.js';

let count = 0, failed = 0;
function ok(cond, msg) { count++; if (!cond) { failed++; console.log('FAIL:', msg); } }
function approx(a, b, tol, msg) { ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, want ${b} ±${tol}`); }
const mean = xs => xs.reduce((s, x) => s + x, 0) / xs.length;
const median = xs => [...xs].sort((a, b) => a - b)[xs.length >> 1];

// ---------- 网格生成器（测试夹具） ----------
function icosphere(R, subdiv) {
  const t = (1 + Math.sqrt(5)) / 2;
  let pos = [[-1,t,0],[1,t,0],[-1,-t,0],[1,-t,0],[0,-1,t],[0,1,t],[0,-1,-t],[0,1,-t],[t,0,-1],[t,0,1],[-t,0,-1],[-t,0,1]]
    .map(p => vnorm(p).map(x => x * R));
  let faces = [[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],
    [3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
  for (let s = 0; s < subdiv; s++) {
    const cache = new Map();
    const mid = (a, b) => {
      const key = a < b ? a + '_' + b : b + '_' + a;
      if (!cache.has(key)) {
        const m = vnorm(pos[a].map((x, d) => (x + pos[b][d]) / 2)).map(x => x * R);
        cache.set(key, pos.length); pos.push(m);
      }
      return cache.get(key);
    };
    const nf = [];
    for (const [a, b, c] of faces) {
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = nf;
  }
  return { positions: pos, faces };
}
function torus(R, r, nu, nv) {
  const pos = [], faces = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const u = i / nu * 2 * Math.PI, v = j / nv * 2 * Math.PI;
    pos.push([(R + r * Math.cos(v)) * Math.cos(u), (R + r * Math.cos(v)) * Math.sin(u), r * Math.sin(v)]);
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * nv + j, b = ((i + 1) % nu) * nv + j, c = ((i + 1) % nu) * nv + (j + 1) % nv, d = i * nv + (j + 1) % nv;
    faces.push([a, b, d], [b, c, d]);
  }
  return { positions: pos, faces };
}

// ---------- 1. B 样条 ----------
{
  const ctrl = [[0,0,0],[1,2,0],[3,2,1],[4,0,1],[5,1,0],[6,0,0]];
  const p = 3, knots = clampedKnots(ctrl.length, p);
  for (let s = 0; s <= 20; s++) {
    const t = s / 20;
    let sum = 0;
    for (let i = 0; i < ctrl.length; i++) {
      const w = bsplineBasis(i, p, t, knots);
      ok(w >= -1e-12, `basis nonneg t=${t} i=${i}`);
      sum += w;
    }
    approx(sum, 1, 1e-10, `partition of unity t=${t}`);
    const a = bsplinePoint(ctrl, p, knots, t), b = deBoor(ctrl, p, knots, t);
    approx(vlen(vsub(a, b)), 0, 1e-10, `deBoor==basis t=${t}`);
  }
  // clamped 端点插值
  approx(vlen(vsub(bsplinePoint(ctrl, p, knots, 0), ctrl[0])), 0, 1e-12, 'endpoint interp start');
  approx(vlen(vsub(bsplinePoint(ctrl, p, knots, 1), ctrl[ctrl.length - 1])), 0, 1e-12, 'endpoint interp end');
  // 局部支撑：改 ctrl[0] 不影响 t>=knots[p+1] 之后（支撑 [t0,t_{p+1}]）
  const ctrl2 = ctrl.map((c, i) => i === 0 ? [9, 9, 9] : c);
  approx(vlen(vsub(bsplinePoint(ctrl, p, knots, 0.9), bsplinePoint(ctrl2, p, knots, 0.9))), 0, 1e-12, 'local support');
  // C2 连续数值检查：内部节点处二阶差分左右极限接近（三次 B 样条 C2）
  const tNode = knots[p + 1], h = 1e-3;
  const d2 = t => { const f = x => bsplinePoint(ctrl, p, knots, x);
    return f(t - h).map((v, d) => (f(t + h)[d] - 2 * f(t)[d] + v) / (h * h)); };
  ok(vlen(vsub(d2(tNode - 2 * h), d2(tNode + 2 * h))) < 5, 'C2 continuity at knot (numeric)');
  console.log('[bspline] unity/endpoint/local/C2 ok');
}

// ---------- 2. 拓扑审计 ----------
{
  const s = icosphere(1, 2);
  const adj = buildAdjacency(s.positions, s.faces);
  ok(adj.euler === 2, `sphere euler=2 got ${adj.euler}`);
  ok(adj.boundaryEdges === 0 && adj.nonmanifoldEdges === 0, 'sphere closed manifold');
  const tor = torus(2, 0.7, 24, 12);
  ok(buildAdjacency(tor.positions, tor.faces).euler === 0, 'torus euler=0 (genus1)');
  console.log(`[topology] sphere V=${s.positions.length} F=${s.faces.length} euler=${adj.euler}; torus euler=0`);
}

// ---------- 3. 曲率解析真值 ----------
{
  const R = 2;
  for (const subdiv of [2, 3]) {
    const s = icosphere(R, subdiv);
    const { gaussian, mean: H } = curvature(s.positions, s.faces);
    const gMed = median(gaussian), hMed = median(H);
    console.log(`[curvature] sphere R=${R} subdiv=${subdiv} K_med=${gMed.toFixed(4)} (true ${(1/R/R).toFixed(4)}) H_med=${hMed.toFixed(4)} (true ${(1/R).toFixed(4)})`);
    approx(gMed, 1 / (R * R), subdiv === 3 ? 0.01 : 0.03, `sphere K subdiv${subdiv}`);
    approx(hMed, 1 / R, subdiv === 3 ? 0.01 : 0.03, `sphere H subdiv${subdiv}`);
    // Gauss-Bonnet：Σ K_i A_i = 2πχ = 4π（精确恒等式，离散角亏版严格成立）
    const { areas } = curvature(s.positions, s.faces);
    approx(gaussian.reduce((sum, k, i) => sum + k * areas[i], 0), 4 * Math.PI, 1e-9, 'Gauss-Bonnet sum=4pi');
  }
  // 环面高斯曲率符号：外侧(v≈0) K>0，内侧(v≈π) K<0，解析 K=cos v/(r(R+r cos v))
  const Rt = 2, r = 0.7, nu = 48, nv = 24;
  const tor = torus(Rt, r, nu, nv);
  const { gaussian } = curvature(tor.positions, tor.faces);
  let signOk = 0, signTot = 0, maxRel = 0;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const v = j / nv * 2 * Math.PI;
    const kTrue = Math.cos(v) / (r * (Rt + r * Math.cos(v)));
    const k = gaussian[i * nv + j];
    if (Math.abs(kTrue) > 0.1) { signTot++; if (Math.sign(k) === Math.sign(kTrue)) signOk++; }
    if (Math.abs(kTrue) > 0.3) maxRel = Math.max(maxRel, Math.abs(k - kTrue) / Math.abs(kTrue));
  }
  console.log(`[curvature] torus K sign ${signOk}/${signTot}, max rel err (|K|>0.3) ${(maxRel*100).toFixed(1)}%`);
  ok(signOk === signTot, 'torus K sign distribution');
  ok(maxRel < 0.15, 'torus K magnitude approx');
  // bypass：umbrella（均匀权重）拉普拉斯在非均匀采样上偏离解析值更远
  const s = icosphere(1, 3);
  const { laplacian } = cotanLaplacian(s.positions, s.faces);
  const cotanErr = mean(laplacian.map(l => Math.abs(vlen(l) - 2))); // |Δx|=2H=2
  const adj = buildAdjacency(s.positions, s.faces);
  const umbErr = mean(s.positions.map((p, i) => {
    const nb = adj.vertexNeighbors[i];
    const avg = [0,0,0]; nb.forEach(j => { avg[0]+=s.positions[j][0]; avg[1]+=s.positions[j][1]; avg[2]+=s.positions[j][2]; });
    return Math.abs(vlen(vsub(avg.map(x => x / nb.length), p)) - 2); // 未归一化 umbrella 量纲即错
  }));
  console.log(`[bypass] |Δx| err cotan=${cotanErr.toFixed(4)} umbrella-unnorm=${umbErr.toFixed(4)} (true |Δx|=2)`);
  ok(cotanErr < 0.05 && umbErr > 10 * cotanErr, 'cotan consistent, umbrella not');
}

// ---------- 4. Taubin vs Laplacian 收缩 ----------
{
  const s = icosphere(1, 3);
  // 确定性径向噪声
  const noisy = s.positions.map((p, i) => {
    const n = Math.sin(i * 12.9898) * 43758.5453;
    const noise = (n - Math.floor(n) - 0.5) * 0.06;
    return p.map(x => x * (1 + noise));
  });
  const v0 = meshVolumeArea(noisy, s.faces).volume;
  const lap = laplacianSmooth(noisy, s.faces, 10, 0.5);
  const tau = taubinSmooth(noisy, s.faces, 10, 0.5, -0.53); // Taubin 有最优迭代窗:过多 mu 膨胀累积反增 RMS(实测扫描见 notes)
  const vLap = meshVolumeArea(lap, s.faces).volume;
  const vTau = meshVolumeArea(tau, s.faces).volume;
  const radialRMS = pos => Math.sqrt(mean(pos.map(p => (vlen(p) - 1) ** 2)));
  console.log(`[smooth] vol0=${v0.toFixed(4)} lap10=${vLap.toFixed(4)} (${((vLap/v0-1)*100).toFixed(1)}%) taubin10=${vTau.toFixed(4)} (${((vTau/v0-1)*100).toFixed(2)}%) radialRMS noisy=${radialRMS(noisy).toFixed(4)} taubin=${radialRMS(tau).toFixed(4)}`);
  ok(vLap < v0 * 0.9, 'laplacian shrinks significantly');
  ok(Math.abs(vTau / v0 - 1) < 0.02, 'taubin volume preserved <2%');
  ok(radialRMS(tau) < radialRMS(noisy) * 0.5, 'taubin denoises');
}

// ---------- 5. smooth-min 梯度连续 ----------
{
  const fHard = p => Math.min(sdfSphere(p, [-0.6,0,0], 0.8), sdfSphere(p, [0.6,0,0], 0.8));
  const fSmooth = p => smoothMin(sdfSphere(p, [-0.6,0,0], 0.8), sdfSphere(p, [0.6,0,0], 0.8), 0.4);
  // 沿交界上方路径采样梯度方向，量相邻方向最大跳变
  const maxJump = f => {
    let prev = null, mx = 0;
    for (let s = 0; s <= 100; s++) {
      const x = -0.5 + s / 100;
      const g = vnorm(sdfGradient(f, [x, 0.75, 0], 1e-4));
      if (prev) mx = Math.max(mx, Math.acos(Math.min(1, vdot(g, prev))));
      prev = g;
    }
    return mx;
  };
  const jHard = maxJump(fHard), jSmooth = maxJump(fSmooth);
  console.log(`[smin] gradient direction max jump hard=${jHard.toFixed(3)}rad smooth=${jSmooth.toFixed(3)}rad`);
  ok(jSmooth < jHard / 3, 'smooth-min gradient continuous vs hard min jump');
  // SDF Eikonal：球面附近 |∇f|≈1
  approx(vlen(sdfGradient(p => sdfSphere(p, [0,0,0], 1), [0.3, 0.5, 0.8])), 1, 1e-3, 'eikonal |grad|=1');
  approx(sdfCapsule([0, 2, 0], [0,-1,0], [0,1,0], 0.5), 0.5, 1e-12, 'capsule sdf');
}

// ---------- 6. 等值面收敛 ----------
{
  const f = p => sdfSphere(p, [0,0,0], 1);
  const vTrue = 4 / 3 * Math.PI, aTrue = 4 * Math.PI;
  const errs = [];
  for (const res of [16, 32, 64]) {
    const m = marchingTetrahedra(f, [-1.3,-1.3,-1.3], [1.3,1.3,1.3], res);
    const ve = Math.abs(m.volume - vTrue) / vTrue, ae = Math.abs(m.area - aTrue) / aTrue;
    errs.push({ res, ve, ae, faces: m.faces.length });
    console.log(`[mt] res=${res} faces=${m.faces.length} volErr=${(ve*100).toFixed(2)}% areaErr=${(ae*100).toFixed(2)}%`);
  }
  ok(errs[1].ve < errs[0].ve && errs[2].ve < errs[1].ve, 'volume error converges');
  ok(errs[2].ve < 0.005, 'volume err res64 <0.5%');
  ok(errs[2].ae < errs[0].ae, 'area error decreases overall');
  // smooth-min 双球熔接：体积大于硬并集（圆角添料），且水密（欧拉=2，需焊接 soup 顶点）
  const fS = p => smoothMin(sdfSphere(p, [-0.6,0,0], 0.8), sdfSphere(p, [0.6,0,0], 0.8), 0.4);
  const fH = p => Math.min(sdfSphere(p, [-0.6,0,0], 0.8), sdfSphere(p, [0.6,0,0], 0.8));
  const mS = marchingTetrahedra(fS, [-1.6,-1.1,-1.1], [1.6,1.1,1.1], 48);
  const mH = marchingTetrahedra(fH, [-1.6,-1.1,-1.1], [1.6,1.1,1.1], 48);
  console.log(`[mt] two-sphere vol hard=${mH.volume.toFixed(4)} smooth=${mS.volume.toFixed(4)}`);
  ok(mS.volume > mH.volume, 'smooth-min adds fillet volume');
}

// ---------- 7. QEM 简化 ----------
{
  const s = icosphere(1, 3); // 1280 面
  const target = 320;
  const out = qemSimplify(s.positions, s.faces, target);
  console.log(`[qem] faces ${s.faces.length} -> ${out.faces.length} (target ${target}), collapses=${out.errorHistory.length}`);
  ok(out.faces.length <= target && out.faces.length > target - 4, 'qem face count reaches target');
  const adj = buildAdjacency(out.positions, out.faces);
  ok(adj.euler === 2 && adj.nonmanifoldEdges === 0 && adj.boundaryEdges === 0, 'qem topology preserved');
  const { volume } = meshVolumeArea(out.positions, out.faces);
  approx(volume, 4 / 3 * Math.PI, 0.1, 'qem volume preserved (320面内接多面体体积亏缺~2%为离散下限)');
  // 误差单调：更激进简化 => 原顶点到简化网格距离更大（Hausdorff 近似，点-顶点上界代理）
  const hausdorffProxy = simp => mean(s.positions.map(p =>
    Math.min(...simp.positions.map(q => vlen(vsub(p, q))))));
  const out50 = qemSimplify(s.positions, s.faces, 640);
  const out12 = qemSimplify(s.positions, s.faces, 160);
  const e50 = hausdorffProxy(out50), e25 = hausdorffProxy(out), e12 = hausdorffProxy(out12);
  console.log(`[qem] hausdorff-proxy mean dist 50%=${e50.toFixed(4)} 25%=${e25.toFixed(4)} 12.5%=${e12.toFixed(4)}`);
  ok(e50 < e25 && e25 < e12, 'qem error monotone in simplification ratio');
  // 贪心误差序列总体上升（后折的边误差不小于先折的量级）
  const eh = out.errorHistory;
  ok(median(eh.slice(-50)) >= median(eh.slice(0, 50)), 'qem greedy error grows');
}

// ---------- 8. 平行移动标架 loft ----------
{
  // S 弯中心线（平面内曲率过零，Frenet 必翻转）
  const pts = [];
  for (let i = 0; i <= 60; i++) { const t = i / 60; pts.push([t * 4 - 2, Math.sin(t * Math.PI * 2) * 0.8, 0]); }
  const frames = parallelTransportFrames(pts);
  let maxStep = 0;
  for (let i = 1; i < frames.length; i++) {
    const ang = Math.acos(Math.min(1, Math.max(-1, vdot(frames[i].normal, frames[i - 1].normal))));
    maxStep = Math.max(maxStep, ang);
  }
  console.log(`[loft] S-curve PT frame max adjacent normal angle=${maxStep.toFixed(3)}rad`);
  ok(maxStep < 0.35, 'PT frame no flip at inflection');
  const loft = loftSweep(pts, s => 0.25 * (1 - 0.5 * s), 12);
  ok(loft.faces.length === 60 * 12 * 2, 'loft face count');
  // v 坐标=弧长单调，末端=总弧长
  const vEnd = loft.uvs[loft.uvs.length - 1][1];
  ok(vEnd > 4 && vEnd < 6, `loft arc-length v end=${vEnd.toFixed(2)}`);
  // 螺旋线：PT 标架总扭转远小于 Frenet（Frenet 扭转率 τ 恒定累积）
  const helix = [];
  for (let i = 0; i <= 120; i++) { const t = i / 120 * Math.PI * 4; helix.push([Math.cos(t), Math.sin(t), t * 0.3]); }
  const hf = parallelTransportFrames(helix);
  let twist = 0;
  for (let i = 1; i < hf.length; i++) {
    const T = hf[i].tangent;
    const prev = hf[i - 1].normal;
    const proj = vnorm([prev[0] - vdot(prev, T) * T[0], prev[1] - vdot(prev, T) * T[1], prev[2] - vdot(prev, T) * T[2]]);
    twist += Math.acos(Math.min(1, Math.max(-1, vdot(proj, hf[i].normal))));
  }
  console.log(`[loft] helix PT accumulated self-twist=${twist.toFixed(4)}rad`);
  ok(twist < 0.05, 'PT frame twist-free on helix');
}

console.log(`\n${count - failed}/${count} assertions passed`);
if (failed) process.exit(1);
