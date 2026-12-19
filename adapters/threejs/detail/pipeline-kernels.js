// detail/pipeline-kernels @bound GAMES106《现代图形绘制流水线原理与实践》深学（PPT 13/13·596页、作业HW0–HW5对照、homework0 lavapipe真跑出图、61断言）
// 流水线核：保属性QEM/mip+aniso足迹/BC1/绘制排序/frame graph分析。QEM去重：本件保属性工业版，geometry-kernels 位置版是其 uv/normal 权重=0 特例。
// 原创纯函数核零依赖（深学 kernels 原样入包，仅改文件头）；单测 tests/pipeline-kernels.test.mjs。
// kernels.mjs — GAMES106 核心算法亲手实现（原创，零依赖，纯函数核）
// 五件：保属性 QEM 简化 / mip 链+各向异性足迹 / BC1 块压缩 / 绘制提交排序 / frame graph 分析。
// 每件注释写定义与不变量；check/bypass 数值对照在 kernels.test.mjs 与 deep-notes.md。

// ---------- 小工具：线性代数 ----------
export function solveLinear(Ain, bin) {
  // 高斯消元 + 部分主元；奇异返回 null。不变量：不修改入参。
  const n = bin.length;
  const A = Ain.map(r => r.slice()), b = bin.slice();
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    if (Math.abs(A[piv][col]) < 1e-14) return null;
    [A[col], A[piv]] = [A[piv], A[col]]; [b[col], b[piv]] = [b[piv], b[col]];
    for (let r = col + 1; r < n; r++) {
      const f = A[r][col] / A[col][col];
      for (let c = col; c < n; c++) A[r][c] -= f * A[col][c];
      b[r] -= f * b[col];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let c = r + 1; c < n; c++) s -= A[r][c] * x[c];
    x[r] = s / A[r][r];
  }
  return x;
}
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len3 = a => Math.hypot(a[0], a[1], a[2]);

// ============================================================
// 1) 保属性 QEM 边折叠简化（Garland-Heckbert 1998 / Hoppe 1999 思想的原创实现）
// 定义：广义顶点 w = [x,y,z, u,v, nx,ny,nz] ∈ R^8。
// 每张面给三组仿射约束，误差是约束残差的加权平方和，天然是 w 的二次型：
//   位置：n̂·p − n̂·p0 = 0            （点到面平面的有符号距离）
//   UV  ：u − (αu·p + βu) = 0, v − (αv·p + βv) = 0   （UV 是位置的仿射函数）
//   法线：nk − (αk·p + βk) = 0, k=0..2
// 每条约束 e(w)=a·w+d 贡献 s·e²，累积成二次型 Q(w)=wᵀAw+2bᵀw+c。
// 折叠边 (i,j)：Q=Qi+Qj，最优 w* 解 Aw=−b；奇异/病态时退到端点与中点候选取最小。
// 不变量：① Q 半正定（平方和）② 折叠只合并二次型、误差单调累积
//         ③ link 条件 + 法向翻转检查保证拓扑与朝向不被破坏（近似，见 notes）
// 权重语义：weights.position/uv/normal 是量纲换算——UV 的 1 个单位值多少米，
// 这是保纹理减面最关键的标定，权重错了算法再对也保错东西。
// ============================================================
const DIM = 8;
function emptyQuadric() {
  return { A: Array.from({ length: DIM }, () => new Array(DIM).fill(0)), b: new Array(DIM).fill(0), c: 0 };
}
function addConstraint(Q, a, d, s) {
  if (s === 0) return;
  for (let i = 0; i < DIM; i++) {
    if (a[i] === 0) continue;
    for (let j = 0; j < DIM; j++) Q.A[i][j] += s * a[i] * a[j];
    Q.b[i] += s * a[i] * d;
  }
  Q.c += s * d * d;
}
function quadricError(Q, w) {
  // Q(w) = wᵀAw + 2bᵀw + c（b 项系数 2 漏写会让平面零误差断言当场抓包）
  let e = Q.c;
  for (let i = 0; i < DIM; i++) {
    let s = 2 * Q.b[i];
    for (let j = 0; j < DIM; j++) s += Q.A[i][j] * w[j];
    e += w[i] * s;
  }
  return e;
}
function affineCoeffs(P, s, n) {
  // 属性 s 在面内是仿射函数 s(p)=α·p+β。α 不唯一：α+t·n̂ 在面内等价，
  // 直接解 [p_i 1] 会选出 αz 爆炸的病态解（实测误差 NaN）。
  // 正确取法：α 约束在切平面内，即 α=曲面梯度 ∇s，模长最小且物理意义明确。
  const e1 = sub3(P[1], P[0]), e2 = sub3(P[2], P[0]);
  const u0 = len3(e1) > 1e-14 ? e1.map(x => x / len3(e1)) : [1, 0, 0];
  const v0 = cross3(n, u0); // 与 u0,n 正交的单位切向
  // α=a·u0+b·v0；α·e1=s1-s0, α·e2=s2-s0
  const sol = solveLinear(
    [[dot3(u0, e1), dot3(v0, e1)], [dot3(u0, e2), dot3(v0, e2)]],
    [s[1] - s[0], s[2] - s[0]]);
  if (!sol) return null;
  const alpha = [0, 1, 2].map(k => sol[0] * u0[k] + sol[1] * v0[k]);
  return [...alpha, s[0] - dot3(alpha, P[0])];
}

export function simplifyQEM(mesh, { targetFaces, weights = { position: 1, uv: 1, normal: 0.25 } } = {}) {
  const nv = mesh.positions.length;
  const W = i => [...mesh.positions[i], ...mesh.uvs[i], ...mesh.normals[i]];
  const verts = Array.from({ length: nv }, (_, i) => ({ w: W(i), alive: true, version: 0, Q: emptyQuadric() }));
  let faces = mesh.indices.map(f => f.slice());
  const faceAlive = faces.map(() => true);

  // 初始化二次型：每面约束分发给三个顶点（面积加权）
  faces.forEach((f, fi) => {
    const P = f.map(i => mesh.positions[i]);
    const cr = cross3(sub3(P[1], P[0]), sub3(P[2], P[0]));
    const area2 = len3(cr);
    if (area2 < 1e-14) { faceAlive[fi] = false; return; }
    const n = cr.map(x => x / area2), area = area2 / 2;
    const attrs = [
      { vals: f.map(i => mesh.uvs[i][0]), slot: 3, wgt: weights.uv },
      { vals: f.map(i => mesh.uvs[i][1]), slot: 4, wgt: weights.uv },
      { vals: f.map(i => mesh.normals[i][0]), slot: 5, wgt: weights.normal },
      { vals: f.map(i => mesh.normals[i][1]), slot: 6, wgt: weights.normal },
      { vals: f.map(i => mesh.normals[i][2]), slot: 7, wgt: weights.normal },
    ].map(o => ({ ...o, coef: affineCoeffs(P, o.vals, n) })).filter(o => o.coef);
    for (const vi of f) {
      const Q = verts[vi].Q;
      addConstraint(Q, [n[0], n[1], n[2], 0, 0, 0, 0, 0], -dot3(n, P[0]), weights.position * area);
      for (const o of attrs) {
        const a = new Array(DIM).fill(0);
        a[0] = -o.coef[0]; a[1] = -o.coef[1]; a[2] = -o.coef[2]; a[o.slot] = 1;
        addConstraint(Q, a, -o.coef[3], o.wgt * area);
      }
    }
  });

  const incident = () => {
    const inc = Array.from({ length: nv }, () => []);
    faces.forEach((f, fi) => { if (faceAlive[fi]) for (const vi of f) inc[vi].push(fi); });
    return inc;
  };
  let inc = incident();
  const neighborsOf = v => {
    const s = new Set();
    for (const fi of inc[v]) for (const vi of faces[fi]) if (vi !== v) s.add(vi);
    return s;
  };

  function edgeCandidate(i, j) {
    const Q = emptyQuadric();
    for (let r = 0; r < DIM; r++) {
      for (let c = 0; c < DIM; c++) Q.A[r][c] = verts[i].Q.A[r][c] + verts[j].Q.A[r][c];
      Q.b[r] = verts[i].Q.b[r] + verts[j].Q.b[r];
    }
    Q.c = verts[i].Q.c + verts[j].Q.c;
    const cands = [verts[i].w, verts[j].w, verts[i].w.map((x, k) => (x + verts[j].w[k]) / 2)];
    // 正则化求解：ε 按迹缩放，平面区域 A 奇异时解退到近端点而非飞走
    let trace = 0; for (let r = 0; r < DIM; r++) trace += Q.A[r][r];
    const eps = 1e-9 * (trace / DIM + 1e-12);
    const Areg = Q.A.map((row, r) => row.map((x, c) => x + (r === c ? eps : 0)));
    const sol = solveLinear(Areg, Q.b.map(x => -x));
    if (sol && sol.every(Number.isFinite)) cands.push(sol);
    let best = null;
    for (const w of cands) {
      const e = quadricError(Q, w);
      if (!best || e < best.cost) best = { cost: Math.max(e, 0), w };
    }
    return best;
  }

  // 二叉堆（按 cost），条目带版本号，过期条目弹出时丢弃（lazy deletion）
  const heap = [];
  const hpush = e => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p].cost <= heap[i].cost) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const hpop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last; let i = 0;
      for (;;) { const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < heap.length && heap[l].cost < heap[m].cost) m = l;
        if (r < heap.length && heap[r].cost < heap[m].cost) m = r;
        if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; }
    }
    return top;
  };
  const pushEdge = (i, j) => {
    if (i === j || !verts[i].alive || !verts[j].alive) return;
    const { cost, w } = edgeCandidate(i, j);
    hpush({ i, j, cost, w, vi: verts[i].version, vj: verts[j].version });
  };
  const seenEdge = new Set();
  faces.forEach((f, fi) => {
    if (!faceAlive[fi]) return;
    for (let k = 0; k < 3; k++) {
      const i = f[k], j = f[(k + 1) % 3], key = i < j ? i * nv + j : j * nv + i;
      if (!seenEdge.has(key)) { seenEdge.add(key); pushEdge(i, j); }
    }
  });

  let aliveFaces = faceAlive.filter(Boolean).length;
  const errorHistory = [];
  let cumulative = 0;
  const banned = new Set();

  while (aliveFaces > targetFaces && heap.length) {
    const e = hpop();
    const { i, j } = e;
    if (!verts[i].alive || !verts[j].alive) continue;
    if (e.vi !== verts[i].version || e.vj !== verts[j].version) continue;
    const key = i < j ? i * nv + j : j * nv + i;
    if (banned.has(key)) continue;

    // link 条件：link(i)∩link(j) 必须恰等于边 (i,j) 的对顶点集，否则折叠改拓扑
    const ni = neighborsOf(i), nj = neighborsOf(j);
    const opposite = new Set();
    for (const fi of inc[i]) if (faces[fi].includes(j)) for (const vi of faces[fi]) if (vi !== i && vi !== j) opposite.add(vi);
    let linkOk = opposite.size > 0;
    for (const v of ni) if (v !== j && nj.has(v) && !opposite.has(v)) { linkOk = false; break; }
    if (!linkOk) { banned.add(key); continue; }

    // 法向翻转/退化检查：受影响面换新点后法向与旧法向点积须 > 0
    const newP = e.w.slice(0, 3);
    let flipOk = true;
    const affected = new Set([...inc[i], ...inc[j]]);
    for (const fi of affected) {
      const f = faces[fi];
      if (f.includes(i) && f.includes(j)) continue; // 将被删除的面
      const oldP = f.map(v => verts[v].w.slice(0, 3));
      const newF = f.map(v => (v === i || v === j) ? newP : verts[v].w.slice(0, 3));
      const on = cross3(sub3(oldP[1], oldP[0]), sub3(oldP[2], oldP[0]));
      const nn = cross3(sub3(newF[1], newF[0]), sub3(newF[2], newF[0]));
      if (len3(nn) < 1e-14 || dot3(on, nn) <= 0) { flipOk = false; break; }
    }
    if (!flipOk) { banned.add(key); continue; }

    // 执行折叠 j→i
    verts[i].w = e.w;
    for (let r = 0; r < DIM; r++) {
      for (let c = 0; c < DIM; c++) verts[i].Q.A[r][c] += verts[j].Q.A[r][c];
      verts[i].Q.b[r] += verts[j].Q.b[r];
    }
    verts[i].Q.c += verts[j].Q.c;
    verts[j].alive = false;
    verts[i].version++;
    for (const fi of affected) {
      faces[fi] = faces[fi].map(v => v === j ? i : v);
      if (new Set(faces[fi]).size < 3) { if (faceAlive[fi]) { faceAlive[fi] = false; aliveFaces--; } }
    }
    inc = incident();
    cumulative += e.cost;
    errorHistory.push({ faces: aliveFaces, cost: e.cost, cumulative });
    for (const nb of neighborsOf(i)) pushEdge(i, nb);
  }

  // 紧凑输出，法线归一化
  const remap = new Map(), positions = [], uvs = [], normals = [];
  verts.forEach((v, i) => {
    if (!v.alive) return;
    remap.set(i, positions.length);
    positions.push(v.w.slice(0, 3));
    uvs.push(v.w.slice(3, 5));
    const n = v.w.slice(5, 8), l = len3(n) || 1;
    normals.push(n.map(x => x / l));
  });
  const indices = [];
  faces.forEach((f, fi) => { if (faceAlive[fi]) indices.push(f.map(v => remap.get(v))); });
  return { positions, uvs, normals, indices, errorHistory, cumulativeError: cumulative };
}

// ============================================================
// 2) mip 链 + 各向异性足迹
// 定义：mip[l+1] 是 mip[l] 的 2×2 盒式滤波（面积加权，奇数尺寸边缘按覆盖率加权）。
// 不变量：偶数尺寸时每级均值（能量/DC）严格守恒；总存储 = 原图 × (1+1/4+…)=4/3。
// 足迹：像素在纹理空间的映射雅可比 J=[[dudx,dudy],[dvdx,dvdy]]（单位：texel/像素），
// 奇异值 σmax≥σmin 是足迹椭圆长短半轴；λ=log2(σmax) 选 mip 层，
// 各向异性比 σmax/σmin 决定沿长轴的采样数（上限 maxAniso）。
// 朴素坑：只用 σmax 选层（各向同性）→ 斜面纹理糊；只用 σmin → 长轴欠采样闪烁。
// ============================================================
export function buildMipChain(img) {
  // img: {width,height,data:Float32Array RGB}
  const chain = [img];
  let cur = img;
  while (cur.width > 1 || cur.height > 1) {
    const w = Math.max(1, Math.ceil(cur.width / 2)), h = Math.max(1, Math.ceil(cur.height / 2));
    const data = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      // 面积加权：目标 texel 覆盖源 [2x,2x+2)×[2y,2y+2)，边缘截断后按实际面积归一
      let r = 0, g = 0, b = 0, wsum = 0;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const sx = 2 * x + dx, sy = 2 * y + dy;
        if (sx >= cur.width || sy >= cur.height) continue;
        const o = (sy * cur.width + sx) * 3;
        r += cur.data[o]; g += cur.data[o + 1]; b += cur.data[o + 2]; wsum++;
      }
      const o = (y * w + x) * 3;
      data[o] = r / wsum; data[o + 1] = g / wsum; data[o + 2] = b / wsum;
    }
    cur = { width: w, height: h, data };
    chain.push(cur);
  }
  return chain;
}
export function anisoFootprint(dudx, dvdx, dudy, dvdy, maxAniso = 16) {
  // J 的奇异值：σ² 是 JᵀJ 的特征值
  const a = dudx * dudx + dvdx * dvdx, b = dudx * dudy + dvdx * dvdy, c = dudy * dudy + dvdy * dvdy;
  const tr = a + c, det = a * c - b * b;
  const disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
  const sMax = Math.sqrt(Math.max(0, tr / 2 + disc));
  const sMin = Math.sqrt(Math.max(0, tr / 2 - disc));
  const ratio = sMin > 1e-9 ? sMax / sMin : maxAniso;
  return {
    sigmaMax: sMax, sigmaMin: sMin,
    lambda: Math.log2(Math.max(sMax, 1e-9)),
    anisoRatio: Math.min(ratio, maxAniso),
    taps: Math.max(1, Math.min(maxAniso, Math.ceil(ratio))),
  };
}

// ============================================================
// 3) BC1/DXT1 块压缩编解码
// 定义：4×4 块 → 8 字节：两个 RGB565 端点 c0,c1 + 16 个 2-bit 索引。
// c0>c1（按 uint16 比较）时调色板 [c0,c1,⅔c0+⅓c1,⅓c0+⅔c1]（不透明模式）；
// c0≤c1 时 [c0,c1,½(c0+c1),透明]。本实现编码恒走不透明模式。
// 编码：PCA 主轴取端点（颜色分布的主方向），量化 565 后逐像素选最近调色板色。
// 不变量：固定码率 0.5 byte/px（RGBA 的 1/8）；随机访问 O(1)——这是块压缩
// 能进 GPU 纹理采样的根本原因，JPEG 类变长编码做不到。
// 误差来源：① 端点 565 量化 ② 16 色被压到一条线段上（色相弯曲的块必糊/偏色）
// ============================================================
const q565 = ([r, g, b]) => ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
const dq565 = v => {
  const r5 = (v >> 11) & 31, g6 = (v >> 5) & 63, b5 = v & 31;
  return [(r5 << 3) | (r5 >> 2), (g6 << 2) | (g6 >> 4), (b5 << 3) | (b5 >> 2)];
};
export function bc1Palette(c0, c1) {
  const a = dq565(c0), b = dq565(c1);
  if (c0 > c1) return [a, b,
    a.map((x, k) => Math.round((2 * x + b[k]) / 3)),
    a.map((x, k) => Math.round((x + 2 * b[k]) / 3))];
  return [a, b, a.map((x, k) => Math.round((x + b[k]) / 2)), null]; // null=透明
}
export function bc1EncodeBlock(px) {
  // px: 16×[r,g,b] 0..255 → Uint8Array(8)
  const mean = [0, 0, 0];
  for (const p of px) for (let k = 0; k < 3; k++) mean[k] += p[k] / 16;
  // 协方差主轴（幂迭代）
  const cov = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of px) { const d = p.map((x, k) => x - mean[k]);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cov[i][j] += d[i] * d[j]; }
  let axis = [1, 1, 1];
  for (let it = 0; it < 16; it++) {
    const n = [0, 1, 2].map(i => cov[i][0] * axis[0] + cov[i][1] * axis[1] + cov[i][2] * axis[2]);
    const l = len3(n); if (l < 1e-9) break; axis = n.map(x => x / l);
  }
  let lo = Infinity, hi = -Infinity, pLo = px[0], pHi = px[0];
  for (const p of px) {
    const t = dot3(p.map((x, k) => x - mean[k]), axis);
    if (t < lo) { lo = t; pLo = p; } if (t > hi) { hi = t; pHi = p; }
  }
  let c0 = q565(pHi.map(x => Math.max(0, Math.min(255, Math.round(x)))));
  let c1 = q565(pLo.map(x => Math.max(0, Math.min(255, Math.round(x)))));
  if (c0 < c1) [c0, c1] = [c1, c0];
  // 迭代重拟合（cluster-fit 思想）：分配索引 → 对端点做最小二乘 → 量化 → 再分配。
  // 调色板色 = α·A+(1-α)·B，α∈{1,0,2/3,1/3}，对 A,B 是线性的，每通道解 2×2。
  const ALPHA = [1, 0, 2 / 3, 1 / 3];
  let indices = new Array(16).fill(0);
  for (let iter = 0; iter < 3; iter++) {
    const pal = bc1Palette(c0 > c1 ? c0 : c0 + 1, c1);
    px.forEach((p, i) => {
      let best = 0, bd = Infinity;
      pal.forEach((c, ci) => { if (!c) return;
        const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2;
        if (d < bd) { bd = d; best = ci; } });
      indices[i] = best;
    });
    if (c0 === c1) break; // 纯色
    let saa = 0, sab = 0, sbb = 0;
    const rhs = [[0, 0], [0, 0], [0, 0]];
    px.forEach((p, i) => {
      const a = ALPHA[indices[i]], b = 1 - a;
      saa += a * a; sab += a * b; sbb += b * b;
      for (let k = 0; k < 3; k++) { rhs[k][0] += a * p[k]; rhs[k][1] += b * p[k]; }
    });
    const A = [], B = [];
    for (let k = 0; k < 3; k++) {
      const sol = solveLinear([[saa, sab], [sab, sbb]], rhs[k]);
      A.push(sol ? Math.max(0, Math.min(255, sol[0])) : dq565(c0)[k]);
      B.push(sol ? Math.max(0, Math.min(255, sol[1])) : dq565(c1)[k]);
    }
    let nc0 = q565(A.map(Math.round)), nc1 = q565(B.map(Math.round));
    if (nc0 < nc1) [nc0, nc1] = [nc1, nc0];
    if (nc0 === c0 && nc1 === c1) break;
    c0 = nc0; c1 = nc1;
  }
  const out = new Uint8Array(8);
  out[0] = c0 & 255; out[1] = c0 >> 8; out[2] = c1 & 255; out[3] = c1 >> 8;
  indices.forEach((best, i) => { out[4 + (i >> 2)] |= best << ((i & 3) * 2); });
  return out;
}
export function bc1DecodeBlock(bytes) {
  const c0 = bytes[0] | (bytes[1] << 8), c1 = bytes[2] | (bytes[3] << 8);
  const pal = bc1Palette(c0, c1);
  return Array.from({ length: 16 }, (_, i) => {
    const idx = (bytes[4 + (i >> 2)] >> ((i & 3) * 2)) & 3;
    return pal[idx] ?? [0, 0, 0, 0];
  });
}
export function psnr(a, b) {
  // a,b: 同长数值数组（0..255）
  let mse = 0;
  for (let i = 0; i < a.length; i++) mse += (a[i] - b[i]) ** 2;
  mse /= a.length;
  return mse === 0 ? Infinity : 10 * Math.log10(255 * 255 / mse);
}

// ============================================================
// 4) 绘制提交排序与状态切换账
// 定义：不透明物按 (pipeline, material, mesh) 分组、组内 front-to-back（early-z 友好）；
// 透明物正确性优先：严格 back-to-front，不许为省状态切换打乱混合顺序。
// 切换代价模型（tuned 量级）：pipeline 10 / material(descriptor) 5 / mesh(buffer) 2。
// 不变量：排序只重排不透明段与透明段内部次序的合法部分；透明相对深度序不变。
// 朴素坑：全场景按材质排（透明混合错）、全按深度排（状态切换爆炸）、
//         以为 draw call 数就是全部成本（切换与带宽同样进账）。
// ============================================================
export const SWITCH_COST = { pipeline: 10, material: 5, mesh: 2 };
export function countSwitches(items) {
  let cost = 0, switches = 0;
  for (let i = 1; i < items.length; i++) {
    const a = items[i - 1], b = items[i];
    if (a.pipeline !== b.pipeline) { cost += SWITCH_COST.pipeline; switches++; }
    if (a.material !== b.material) { cost += SWITCH_COST.material; switches++; }
    if (a.mesh !== b.mesh) { cost += SWITCH_COST.mesh; switches++; }
  }
  return { cost, switches };
}
export function sortDrawItems(items) {
  const opaque = items.filter(i => !i.transparent).slice().sort((a, b) =>
    a.pipeline - b.pipeline || a.material - b.material || a.mesh - b.mesh || a.depth - b.depth);
  const transparent = items.filter(i => i.transparent).slice().sort((a, b) => b.depth - a.depth);
  return [...opaque, ...transparent];
}

// ============================================================
// 5) Frame graph 依赖分析与资源生命周期
// 定义：pass 声明 reads/writes；边由「最后写者→读者」与「写→写」顺序构成；
// 拓扑序即合法执行序；资源生命周期 = [首次使用 pass 序, 末次使用 pass 序]；
// 生命周期不重叠且同规格（size/format）的 transient 资源可 aliasing 共用一块内存。
// 不变量：无环才有拓扑序；aliasing 只合并区间不交的资源，峰值内存 ≤ 无 alias 总和。
// 这正是 Vulkan 显式同步/barrier 的上层抽象：图决定 barrier 插在哪、
// 哪些资源能复用、哪些 pass 能并行——手写 barrier 是把这张图记在脑子里。
// ============================================================
export function analyzeFrameGraph(passes) {
  const n = passes.length;
  const edges = Array.from({ length: n }, () => new Set());
  const lastWriter = new Map(), lastAccess = new Map();
  // RAW 边按全局写者表建：读者的生产者是声明序中它之前最后一个写者；
  // 若写者全在它之后，这是反馈依赖（如 a 读 y、b 写 y 且 b 读 a 的 x）→ 成环须检出。
  const writersOf = new Map();
  passes.forEach((p, i) => { for (const r of p.writes ?? []) {
    if (!writersOf.has(r)) writersOf.set(r, []);
    writersOf.get(r).push(i);
  } });
  passes.forEach((p, i) => {
    for (const r of p.reads ?? []) {
      const ws = (writersOf.get(r) ?? []).filter(w => w !== i);
      if (ws.length) {
        const before = ws.filter(w => w < i);
        edges[before.length ? before[before.length - 1] : ws[ws.length - 1]].add(i);
      }
      lastAccess.set(r, i);
    }
    for (const r of p.writes ?? []) {
      if (lastWriter.has(r)) edges[lastWriter.get(r)].add(i);
      if (lastAccess.has(r) && lastAccess.get(r) !== i) edges[lastAccess.get(r)].add(i); // WAR
      lastWriter.set(r, i); lastAccess.set(r, i);
    }
  });
  // Kahn 拓扑（同层保持声明序，确定性）
  const indeg = new Array(n).fill(0);
  edges.forEach(s => s.forEach(j => indeg[j]++));
  const order = [], ready = [];
  for (let i = 0; i < n; i++) if (indeg[i] === 0) ready.push(i);
  while (ready.length) {
    ready.sort((a, b) => a - b);
    const i = ready.shift(); order.push(i);
    for (const j of edges[i]) if (--indeg[j] === 0) ready.push(j);
  }
  if (order.length !== n) return { cyclic: true, order: null, lifetimes: null, aliasing: null };
  const pos = new Array(n); order.forEach((p, k) => pos[p] = k);
  const lifetimes = {};
  passes.forEach((p, i) => {
    for (const r of [...(p.reads ?? []), ...(p.writes ?? [])]) {
      const t = pos[i];
      if (!lifetimes[r]) lifetimes[r] = { first: t, last: t };
      lifetimes[r].first = Math.min(lifetimes[r].first, t);
      lifetimes[r].last = Math.max(lifetimes[r].last, t);
    }
  });
  return { cyclic: false, order, lifetimes, edges: edges.map(s => [...s]) };
}
export function aliasResources(resources, lifetimes) {
  // resources: [{name,size,format}]；贪心区间着色：同 format、区间不交才共槽
  const sorted = resources.slice().sort((a, b) => lifetimes[a.name].first - lifetimes[b.name].first);
  const slots = []; // {format,size,last,occupants[]}
  for (const r of sorted) {
    const lt = lifetimes[r.name];
    let slot = slots.find(s => s.format === r.format && s.last < lt.first);
    if (!slot) { slot = { format: r.format, size: 0, last: -1, occupants: [] }; slots.push(slot); }
    slot.size = Math.max(slot.size, r.size);
    slot.last = Math.max(slot.last, lt.last);
    slot.occupants.push(r.name);
  }
  const peakAliased = slots.reduce((s, x) => s + x.size, 0);
  const peakNaive = resources.reduce((s, r) => s + r.size, 0);
  return { slots, peakAliased, peakNaive };
}
