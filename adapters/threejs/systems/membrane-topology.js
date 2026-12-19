// systems/membrane-topology @approx PARTIAL 膜融合拓扑手术近似
// 机制提炼自 spec/codevember-mechanisms.md #9 Membrane(膜链保长/面积/光滑,
// 融合=边交换拓扑手术,规格级);PolyForm Noncommercial 只学机制,原创实现。
// 本件实现可验证的手术子集:
//  1) 融合手术 fuseMembranes:两闭合膜在接触轴附近切除帽面,两条边界环
//     按绕轴角序缝合成颈部三角带——分量 2->1,Euler 示性数 4->2(亏格 0),
//     流形性(每边恰 2 面/有向边成对)由 meshStats 机械验收。
//  2) 边翻转 edgeFlipPass:内边在凸四边形内按 Delaunay 判据(对角和>pi)
//     翻转,拓扑不变量(chi/分量)不变,改善最小角——#9「边交换」原语。
//  3) 膜能量 membraneEnergy:张力 sigma*A + Helfrich 弯曲 (kappa/2)int(2H)^2,
//     余切拉普拉斯离散;球面解析值 8*pi*kappa 为数值验收锚。
//  4) 松弛 relaxMembrane:能量梯度下降(数值梯度太贵,用余切 Laplacian
//     力近似+面积/体积投影):体积投影保 V,报告面积漂移(保长/面积纪律)。
// 诚实边界 PARTIAL:无裂变(逆手术)实现、无自接触/厚度、无蛋白介导融合
// 动力学(颈半径为参数扫描非自由能极小)、缝合环顶点数不等时角序对应为
// 近似(可能产生细长三角,靠 edgeFlipPass+松弛修复)、未独立盲评。
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const norm = a => mul(a, 1 / (len(a) || 1e-12));
function guard(c, m) { if (!c) throw new Error('membrane-topology: ' + m); }

// 网格:{positions:[[x,y,z]..], faces:[[i,j,k]..]} 面朝外(逆时针看外侧)
export function icosphere(R = 1, subdiv = 2, center = [0, 0, 0]) {
  const t = (1 + Math.sqrt(5)) / 2;
  let pos = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
    [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(p => norm(p));
  let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9],
    [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6],
    [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let s = 0; s < subdiv; s++) {
    const cache = new Map(), nf = [];
    const mid = (a, b) => {
      const key = a < b ? a + '_' + b : b + '_' + a;
      if (!cache.has(key)) { cache.set(key, pos.length); pos.push(norm(mul(add(pos[a], pos[b]), 0.5))); }
      return cache.get(key);
    };
    for (const [a, b, c] of faces) {
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = nf;
  }
  return { positions: pos.map(p => add(center, mul(p, R))), faces };
}
export function mergeMeshes(a, b) {
  const off = a.positions.length;
  return { positions: [...a.positions.map(p => p.slice()), ...b.positions.map(p => p.slice())],
    faces: [...a.faces.map(f => f.slice()), ...b.faces.map(f => f.map(i => i + off))] };
}
function prune(mesh) { // 删除孤立顶点并重映射
  const used = new Map(), pos = [];
  const faces = mesh.faces.map(f => f.map(i => {
    if (!used.has(i)) { used.set(i, pos.length); pos.push(mesh.positions[i].slice()); }
    return used.get(i);
  }));
  return { positions: pos, faces };
}
export function meshStats(mesh) {
  const { positions: P, faces: F } = mesh;
  const edgeCount = new Map(), directed = new Map();
  const key = (a, b) => a < b ? a + '_' + b : b + '_' + a;
  let area = 0, volume = 0;
  const usedV = new Set();
  for (const [a, b, c] of F) {
    usedV.add(a); usedV.add(b); usedV.add(c);
    for (const [u, w] of [[a, b], [b, c], [c, a]]) {
      edgeCount.set(key(u, w), (edgeCount.get(key(u, w)) ?? 0) + 1);
      directed.set(u + '>' + w, (directed.get(u + '>' + w) ?? 0) + 1);
    }
    area += 0.5 * len(cross(sub(P[b], P[a]), sub(P[c], P[a])));
    volume += dot(P[a], cross(P[b], P[c])) / 6;
  }
  const V = usedV.size, E = edgeCount.size, Fc = F.length;
  const chi = V - E + Fc;
  let boundaryEdges = 0, nonManifoldEdges = 0;
  for (const cnt of edgeCount.values()) {
    if (cnt === 1) boundaryEdges++;
    if (cnt > 2) nonManifoldEdges++;
  }
  let directedPaired = true;
  for (const [k, cnt] of directed) {
    const [u, w] = k.split('>');
    if ((directed.get(w + '>' + u) ?? 0) !== cnt) { directedPaired = false; break; }
  }
  // 连通分量(面邻接经边)
  const parent = F.map((_, i) => i);
  const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
  const edgeFaces = new Map();
  F.forEach((f, fi) => {
    for (const [u, w] of [[f[0], f[1]], [f[1], f[2]], [f[2], f[0]]]) {
      const k = key(u, w);
      if (edgeFaces.has(k)) { const o = edgeFaces.get(k); parent[find(fi)] = find(o); }
      else edgeFaces.set(k, fi);
    }
  });
  const components = new Set(F.map((_, i) => find(i))).size;
  // 闭合流形时 genus=(2*components-chi)/2
  const genus = boundaryEdges === 0 ? (2 * components - chi) / 2 : null;
  return { V, E, F: Fc, chi, components, genus, area, volume,
    boundaryEdges, nonManifoldEdges, manifold: nonManifoldEdges === 0 && directedPaired,
    closed: boundaryEdges === 0 };
}
// 余切拉普拉斯:返回每顶点 Lx_i=sum_j (cot a+cot b)/2 (x_j-x_i) 与混合面积
function cotan(mesh) {
  const { positions: P, faces: F } = mesh;
  const Lx = P.map(() => [0, 0, 0]), A = new Float64Array(P.length);
  for (const [a, b, c] of F) {
    const tri = [[a, b, c], [b, c, a], [c, a, b]];
    const faceArea = 0.5 * len(cross(sub(P[b], P[a]), sub(P[c], P[a])));
    for (const i of [a, b, c]) A[i] += faceArea / 3;
    for (const [i, j, k] of tri) { // 角 i 的余切权重作用于边 j-k
      const u = sub(P[j], P[i]), w = sub(P[k], P[i]);
      const cot = dot(u, w) / (len(cross(u, w)) || 1e-12);
      const d = mul(sub(P[k], P[j]), cot / 2);
      Lx[j] = add(Lx[j], d); Lx[k] = sub(Lx[k], d);
    }
  }
  return { Lx, A };
}
// 膜能量:sigma 表面张力(N/m),kappa 弯曲模量(J);球面弯曲能=8 pi kappa
export function membraneEnergy(mesh, { sigma = 0, kappa = 1 } = {}) {
  const st = meshStats(mesh);
  const { Lx, A } = cotan(mesh);
  let bend = 0;
  for (let i = 0; i < mesh.positions.length; i++) {
    if (A[i] <= 0) continue;
    const lap = mul(Lx[i], 1 / A[i]); // Lx 已含 cot/2 因子,除 A 得 Delta x,|.|=2H
    bend += (kappa / 2) * dot(lap, lap) * A[i];
  }
  return { tension: sigma * st.area, bend, total: sigma * st.area + bend,
    area: st.area, volume: st.volume };
}
// 融合手术:axis 为两中心连线方向(由 a 指向 b);neckRadius 决定切帽大小
// (帽半角 sin=neckRadius/R_eff,逐面质心判定)。返回新网格(不改输入)。
export function fuseMembranes(meshA, meshB, opts = {}) {
  const centerOf = mesh => {
    const c = [0, 0, 0];
    mesh.positions.forEach(p => { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; });
    return mul(c, 1 / mesh.positions.length);
  };
  const cA = opts.centerA ?? centerOf(meshA), cB = opts.centerB ?? centerOf(meshB);
  const axis = norm(opts.axis ?? sub(cB, cA));
  const neck = opts.neckRadius ?? 0.35;
  guard(neck > 0, 'neckRadius>0');
  // 切帽:质心方向与朝向对方的轴夹角 < capAngle 的面删除
  const cutCap = (mesh, center, dir) => {
    const R = Math.max(...mesh.positions.map(p => len(sub(p, center))));
    const cosCap = Math.sqrt(Math.max(0, 1 - Math.min(0.95, neck / R) ** 2));
    return mesh.faces.filter(f => {
      const cen = mul(add(add(mesh.positions[f[0]], mesh.positions[f[1]]), mesh.positions[f[2]]), 1 / 3);
      return dot(norm(sub(cen, center)), dir) <= cosCap;
    });
  };
  const facesA = cutCap(meshA, cA, axis);
  const facesB = cutCap(meshB, cB, mul(axis, -1));
  guard(facesA.length < meshA.faces.length && facesB.length < meshB.faces.length,
    'neckRadius too small: no cap cut');
  const merged = prune({ positions: [...meshA.positions, ...meshB.positions.map(p => p.slice())],
    faces: [...facesA, ...facesB.map(f => f.map(i => i + meshA.positions.length))] });
  // 提取两条边界环(有向边只出现一次者),按有向边走向排序
  const directed = new Map();
  for (const f of merged.faces)
    for (const [u, w] of [[f[0], f[1]], [f[1], f[2]], [f[2], f[0]]])
      directed.set(u + '>' + w, (directed.get(u + '>' + w) ?? 0) + 1);
  const nextOf = new Map();
  for (const f of merged.faces)
    for (const [u, w] of [[f[0], f[1]], [f[1], f[2]], [f[2], f[0]]])
      if (!directed.has(w + '>' + u)) nextOf.set(u, w);
  guard(nextOf.size >= 6, 'boundary loops too small');
  const loops = [], seen = new Set();
  for (const start of nextOf.keys()) {
    if (seen.has(start)) continue;
    const loop = []; let cur = start;
    while (!seen.has(cur)) { seen.add(cur); loop.push(cur); cur = nextOf.get(cur); guard(cur !== undefined, 'open boundary chain'); }
    loops.push(loop);
  }
  guard(loops.length === 2, 'expected 2 boundary loops, got ' + loops.length);
  // 绕轴角序:两环统一为绕 axis 逆时针(角递增),双指针缝合三角带
  const e1 = norm(cross(axis, Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const e2 = cross(axis, e1);
  const angleOf = i => Math.atan2(dot(merged.positions[i], e2), dot(merged.positions[i], e1));
  const orientLoop = loop => {
    const angs = loop.map(angleOf);
    let inc = 0;
    for (let i = 0; i < loop.length; i++) {
      let d = angs[(i + 1) % loop.length] - angs[i];
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      inc += d;
    }
    const seq = inc > 0 ? loop.slice() : loop.slice().reverse();
    // 旋转到最小角起点并展开角
    let mi = 0; seq.forEach((v, i) => { if (angleOf(v) < angleOf(seq[mi])) mi = i; });
    const rot = [...seq.slice(mi), ...seq.slice(0, mi)];
    const unwrapped = [angleOf(rot[0])];
    for (let i = 1; i <= rot.length; i++) {
      let a = angleOf(rot[i % rot.length]);
      while (a < unwrapped[i - 1] - 1e-9) a += 2 * Math.PI;
      unwrapped.push(a);
    }
    return { seq: rot, ang: unwrapped };
  };
  const LA = orientLoop(loops[0]), LB = orientLoop(loops[1]);
  const strip = [];
  let i = 0, j = 0;
  const na = LA.seq.length, nb = LB.seq.length;
  while (i < na || j < nb) {
    const a0 = LA.seq[i % na], b0 = LB.seq[j % nb];
    const nextA = i < na ? LA.ang[i + 1] : Infinity;
    const nextB = j < nb ? LB.ang[j + 1] : Infinity;
    if (nextA <= nextB) { strip.push([a0, LA.seq[(i + 1) % na], b0]); i++; }
    else { strip.push([a0, LB.seq[(j + 1) % nb], b0]); j++; }
  }
  // 定向自检:缝合带整体翻转若有向边配对失败(相对定向由角序保证,整体二选一)
  const tryMesh = flip => ({ positions: merged.positions,
    faces: [...merged.faces, ...strip.map(f => flip ? [f[0], f[2], f[1]] : f)] });
  let out = tryMesh(false);
  if (!meshStats(out).manifold) out = tryMesh(true);
  return prune(out);
}
// 边翻转:Delaunay 判据(共享边对角和>pi 且四边形凸)翻转,改善最小角
export function edgeFlipPass(mesh, maxFlips = 10000) {
  const P = mesh.positions.map(p => p.slice());
  let F = mesh.faces.map(f => f.slice());
  const key = (a, b) => a < b ? a + '_' + b : b + '_' + a;
  const angleAt = (i, j, k) => { // 角 jik
    const u = norm(sub(P[j], P[i])), w = norm(sub(P[k], P[i]));
    return Math.acos(Math.max(-1, Math.min(1, dot(u, w))));
  };
  let flips = 0;
  for (let pass = 0; pass < 20 && flips < maxFlips; pass++) {
    const edgeFaces = new Map();
    F.forEach((f, fi) => {
      for (const [u, w] of [[f[0], f[1]], [f[1], f[2]], [f[2], f[0]]]) {
        const k = key(u, w);
        if (!edgeFaces.has(k)) edgeFaces.set(k, []);
        edgeFaces.get(k).push(fi);
      }
    });
    let flippedThisPass = 0;
    const usedFace = new Set();
    for (const [k, fis] of edgeFaces) {
      if (fis.length !== 2 || flips >= maxFlips) continue;
      const [f1, f2] = fis;
      if (usedFace.has(f1) || usedFace.has(f2)) continue;
      const [u, w] = k.split('_').map(Number);
      const opp = f => f.find(v => v !== u && v !== w);
      const c = opp(F[f1]), d = opp(F[f2]);
      if (c === undefined || d === undefined || c === d) continue;
      if (angleAt(c, u, w) + angleAt(d, u, w) <= Math.PI + 1e-9) continue; // 已 Delaunay
      // 凸性:新对角线 c-d 须穿过 u-w 内部(四点共面近似:符号检验)
      const nrm = norm(cross(sub(P[w], P[u]), sub(P[c], P[u])));
      const s1 = dot(cross(sub(P[d], P[c]), sub(P[u], P[c])), nrm);
      const s2 = dot(cross(sub(P[d], P[c]), sub(P[w], P[c])), nrm);
      if (s1 * s2 >= 0) continue;
      // 定向:保持与原面一致的绕序——由原面中 u->w 方向决定
      const dirIn = f => { const i = f.indexOf(u); return f[(i + 1) % 3] === w; };
      const nf1 = dirIn(F[f1]) ? [u, d, c] : [w, d, c];
      const nf2 = dirIn(F[f1]) ? [w, c, d] : [u, c, d];
      // 校验有向边:新面应含 c->d 与 d->c 各一,且外边界方向与旧一致
      F[f1] = nf1; F[f2] = nf2;
      usedFace.add(f1); usedFace.add(f2);
      flips++; flippedThisPass++;
    }
    if (!flippedThisPass) break;
  }
  return { mesh: { positions: P, faces: F }, flips };
}
export function minFaceAngle(mesh) {
  const P = mesh.positions; let mn = Infinity;
  for (const [a, b, c] of mesh.faces)
    for (const [i, j, k] of [[a, b, c], [b, c, a], [c, a, b]]) {
      const u = norm(sub(P[j], P[i])), w = norm(sub(P[k], P[i]));
      mn = Math.min(mn, Math.acos(Math.max(-1, Math.min(1, dot(u, w)))));
    }
  return mn;
}
// 体积投影:绕质心均匀缩放恢复目标体积(保 V 纪律)
export function projectVolume(mesh, targetV) {
  const st = meshStats(mesh);
  guard(st.volume > 0 && targetV > 0, 'volume>0');
  const c = [0, 0, 0];
  mesh.positions.forEach(p => { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; });
  const cen = mul(c, 1 / mesh.positions.length);
  const s = Math.cbrt(targetV / st.volume);
  return { positions: mesh.positions.map(p => add(cen, mul(sub(p, cen), s))),
    faces: mesh.faces.map(f => f.slice()) };
}
// 松弛:余切 Laplacian 平滑(弯曲能梯度近似方向)+每步体积投影;
// step 为无量纲步长(相对局部边长),返回能量/面积漂移账
export function relaxMembrane(mesh, opts = {}) {
  const steps = opts.steps ?? 50, step = opts.step ?? 0.08;
  const sigma = opts.sigma ?? 0, kappa = opts.kappa ?? 1;
  let cur = { positions: mesh.positions.map(p => p.slice()), faces: mesh.faces.map(f => f.slice()) };
  const V0 = meshStats(cur).volume, E0 = membraneEnergy(cur, { sigma, kappa });
  let curE = E0.total, curStep = step, accepted = 0;
  for (let s = 0; s < steps; s++) {
    const { Lx, A } = cotan(cur);
    let okStep = false;
    for (let bt = 0; bt < 24; bt++) {
      let cand = { faces: cur.faces, positions: cur.positions.map((p, i) => {
        if (A[i] <= 0) return p;
        const lap = mul(Lx[i], 1 / A[i]); // Delta x,指向曲率中心
        const h = Math.sqrt(A[i]); // 局部尺度
        return add(p, mul(lap, curStep * h * h));
      }) };
      if (opts.keepVolume !== false && V0 > 0) cand = projectVolume(cand, V0);
      const candE = membraneEnergy(cand, { sigma, kappa }).total;
      if (candE <= curE + 1e-12) { cur = cand; curE = candE; okStep = true; accepted++; break; }
      curStep *= 0.5; // 能量上升(细长三角区 Laplacian 失稳):回溯减步
    }
    if (!okStep) break;
    curStep = Math.min(step, curStep * 1.3);
  }
  const E1 = membraneEnergy(cur, { sigma, kappa });
  return { mesh: cur, acceptedSteps: accepted, energyBefore: E0, energyAfter: E1,
    volumeDrift: Math.abs(meshStats(cur).volume - V0) / Math.abs(V0),
    areaDrift: (E1.area - E0.area) / E0.area };
}
export const makeMembraneTopology = () => ({ icosphere, mergeMeshes, meshStats,
  membraneEnergy, fuseMembranes, edgeFlipPass, minFaceAngle, projectVolume, relaxMembrane });
