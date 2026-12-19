// forms/sdf-form @bound SDF 隐式融合形体生成件（理论-实践循环 R3）
// 串链：基元（球/胶囊/锥台胶囊/圆角盒/椭球近似/圆环）+ smooth-min 折叠组合
// → marching tetrahedra 提取 → 顶点焊接（MT 原生输出 non-indexed 无拓扑）
// → 场梯度法向 → 曲率审计（鞍部占比=交界圆角签名）→ QEM LOD。
// 核复用 detail/geometry-kernels（smoothMin/marchingTetrahedra/curvature/
// qemSimplify/buildAdjacency，203 断言）；本件补组合 DSL、焊接、配方与标定。
// 规格 spec/geometry-theory.md §1/§12；单测 tests/sdf-form.test.mjs。
// THREE 由调用方注入；纯函数核（prims/field/extract/audit/lod）零依赖可单测。
import {
  vadd, vsub, vscale, vdot, vlen, vnorm,
  sdfSphere, sdfCapsule, sdfRoundBox, smoothMin, sdfGradient,
  buildAdjacency, meshVolumeArea, curvature,
  qemSimplify, taubinSmooth,
} from '../detail/geometry-kernels.js';
import { stdMat, mesh } from './kit.js';

// ---------- 1. 基元 DSL ----------
// prim 描述符：{type, ..., k?, op?}。k=该基元并入时的 smooth-min 半径
// （缺省用组合级 k）；op:'sub' 为 smooth 差（挖眼窝/腹股沟等凹陷）。
export const sphere = (c, r, o = {}) => ({ type: 'sphere', c, r, ...o });
export const capsule = (a, b, r, o = {}) => ({ type: 'capsule', a, b, r, ...o });
// 锥台胶囊（round cone）：两端球半径 r1→r2 线性锥度，腿/颈/尾/耳的主力基元。
// 距离为 iq 解析式（精确距离，非近似）。
export const cone = (a, b, r1, r2, o = {}) => ({ type: 'cone', a, b, r1, r2, ...o });
export const roundBox = (c, half, r, o = {}) => ({ type: 'roundBox', c, half, r, ...o });
// 椭球：距离为 iq 近似（k0/k1 修正），|∇f|≠1 但符号与零集附近梯度方向可用；
// 查间隙/厚度时不可当真距离（与 smin 同级声明）。
export const ellipsoid = (c, radii, o = {}) => ({ type: 'ellipsoid', c, radii, ...o });
// 圆环：axis 为环面法向（单位向量），R 环半径，r 管半径。
export const torus = (c, axis, R, r, o = {}) => ({ type: 'torus', c, axis, R, r, ...o });

export function sdfPrim(p, prim) {
  switch (prim.type) {
    case 'sphere': return sdfSphere(p, prim.c, prim.r);
    case 'capsule': return sdfCapsule(p, prim.a, prim.b, prim.r);
    case 'roundBox': return sdfRoundBox(p, prim.c, prim.half, prim.r);
    case 'cone': {
      const ba = vsub(prim.b, prim.a), l2 = vdot(ba, ba);
      const pa = vsub(p, prim.a);
      const rr = prim.r1 - prim.r2;
      const a2 = l2 - rr * rr, il2 = 1 / l2;
      const y = vdot(pa, ba);
      const z = y - l2;
      const x2 = Math.max(0, vdot(pa, pa) - y * y * il2);
      const y2 = y * y * il2, z2 = z * z * il2;
      const k = Math.sign(rr) * rr * rr * x2;
      if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) - prim.r2;
      if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) - prim.r1;
      return (Math.sqrt(x2 * a2 * il2) + y * rr * il2) - prim.r1;
    }
    case 'ellipsoid': {
      const q = [(p[0] - prim.c[0]) / prim.radii[0],
                 (p[1] - prim.c[1]) / prim.radii[1],
                 (p[2] - prim.c[2]) / prim.radii[2]];
      const k0 = vlen(q);
      const k1 = vlen([q[0] / prim.radii[0], q[1] / prim.radii[1], q[2] / prim.radii[2]]);
      return k1 > 0 ? k0 * (k0 - 1) / k1 : -Math.min(...prim.radii);
    }
    case 'torus': {
      const q = vsub(p, prim.c);
      const h = vdot(q, prim.axis);
      const radial = Math.sqrt(Math.max(0, vdot(q, q) - h * h));
      return Math.hypot(radial - prim.R, h) - prim.r;
    }
    default: throw new Error(`sdf-form: unknown prim type ${prim.type}`);
  }
}

// smooth-max（差/交的圆角版）：smax(a,b,k) = -smin(-a,-b,k)
export const smoothMax = (a, b, k) => -smoothMin(-a, -b, k);

// 基元列 → 场函数。折叠顺序即列表顺序（smin 不满足结合律，顺序影响圆角
// 分配：大形先行、小特征后并，特征 k 单独调小保锐度）。
// 首个基元须为并（op 缺省）；sub 基元以 smoothMax(d, -prim, k) 挖除。
export function fieldFromPrims(prims, { k = 0.06 } = {}) {
  if (!prims.length) throw new Error('sdf-form: empty prims');
  return p => {
    let d = sdfPrim(p, prims[0]);
    for (let i = 1; i < prims.length; i++) {
      const prim = prims[i], kk = prim.k ?? k;
      const dp = sdfPrim(p, prim);
      d = prim.op === 'sub' ? smoothMax(d, -dp, kk) : smoothMin(d, dp, kk);
    }
    return d;
  };
}

// 编译版标量场：基元参数捕获为标量、零数组分配。数组版 fieldFromPrims 每点
// 每基元分配多个临时数组，res96（91 万点×24 基元）实测提取 22s；编译版是
// 提取/梯度热路径的必需形态（数值与 sdfPrim 逐点一致，单测锁定）。
export function compilePrimXYZ(prim) {
  switch (prim.type) {
    case 'sphere': { const [cx, cy, cz] = prim.c, r = prim.r;
      return (x, y, z) => { const dx=x-cx, dy=y-cy, dz=z-cz; return Math.sqrt(dx*dx+dy*dy+dz*dz) - r; }; }
    case 'capsule': { const [ax, ay, az] = prim.a, r = prim.r;
      const bx = prim.b[0] - ax, by = prim.b[1] - ay, bz = prim.b[2] - az;
      const il2 = 1 / (bx * bx + by * by + bz * bz);
      return (x, y, z) => {
        const px = x - ax, py = y - ay, pz = z - az;
        let h = (px * bx + py * by + pz * bz) * il2;
        h = h < 0 ? 0 : h > 1 ? 1 : h;
        const dx=px-bx*h, dy=py-by*h, dz=pz-bz*h; return Math.sqrt(dx*dx+dy*dy+dz*dz) - r;
      }; }
    case 'cone': { const [ax, ay, az] = prim.a, r1 = prim.r1, r2 = prim.r2;
      const bx = prim.b[0] - ax, by = prim.b[1] - ay, bz = prim.b[2] - az;
      const l2 = bx * bx + by * by + bz * bz, il2 = 1 / l2;
      const rr = r1 - r2, a2 = l2 - rr * rr, srr = Math.sign(rr) * rr * rr;
      return (x, y, z) => {
        const px = x - ax, py = y - ay, pz = z - az;
        const yv = px * bx + py * by + pz * bz;
        const zv = yv - l2;
        const x2 = Math.max(0, px * px + py * py + pz * pz - yv * yv * il2);
        const y2 = yv * yv * il2, z2 = zv * zv * il2;
        const k = srr * x2;
        if (Math.sign(zv) * a2 * z2 > k) return Math.sqrt(x2 + z2) - r2;
        if (Math.sign(yv) * a2 * y2 < k) return Math.sqrt(x2 + y2) - r1;
        return Math.sqrt(x2 * a2 * il2) + yv * rr * il2 - r1;
      }; }
    case 'roundBox': { const [cx, cy, cz] = prim.c, [hx, hy, hz] = prim.half, r = prim.r;
      return (x, y, z) => {
        const qx = Math.abs(x - cx) - hx, qy = Math.abs(y - cy) - hy, qz = Math.abs(z - cz) - hz;
        const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
        return Math.sqrt(ox*ox+oy*oy+oz*oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
      }; }
    case 'ellipsoid': { const [cx, cy, cz] = prim.c, [rx, ry, rz] = prim.radii;
      const rmin = Math.min(rx, ry, rz);
      return (x, y, z) => {
        const qx = (x - cx) / rx, qy = (y - cy) / ry, qz = (z - cz) / rz;
        const k0 = Math.sqrt(qx*qx+qy*qy+qz*qz);
        const ex=qx/rx, ey=qy/ry, ez=qz/rz; const k1 = Math.sqrt(ex*ex+ey*ey+ez*ez);
        return k1 > 0 ? k0 * (k0 - 1) / k1 : -rmin;
      }; }
    case 'torus': { const [cx, cy, cz] = prim.c, [nx, ny, nz] = prim.axis, R = prim.R, r = prim.r;
      return (x, y, z) => {
        const qx = x - cx, qy = y - cy, qz = z - cz;
        const h = qx * nx + qy * ny + qz * nz;
        const radial = Math.sqrt(Math.max(0, qx * qx + qy * qy + qz * qz - h * h));
        const dr = radial - R; return Math.sqrt(dr*dr + h*h) - r;
      }; }
    default: throw new Error(`sdf-form: unknown prim type ${prim.type}`);
  }
}
export function compileFieldXYZ(prims, { k = 0.06 } = {}) {
  if (!prims.length) throw new Error('sdf-form: empty prims');
  const parts = prims.map(prim => {
    const [c, r] = primBounds(prim);
    return { f: compilePrimXYZ(prim), k: prim.k ?? k, sub: prim.op === 'sub', c, r,
      // 椭球近似距离可低于包围球下界，跳过不成立，恒精确求值
      noSkip: prim.type === 'ellipsoid' };
  });
  return (x, y, z) => {
    let d = parts[0].f(x, y, z);
    for (let i = 1; i < parts.length; i++) {
      const part = parts[i], kk = part.k;
      // 包围球下界跳过：smin 在 dp-d>=k 时恒等 d、smax 在 dp>=k-d 时恒等 d，
      // 下界已越阈则精确求值不改变结果（大形先行时多数基元被跳过）
      const reach = (part.sub ? kk - d : d + kk) + part.r;
      if (!part.noSkip && reach > 0) {
        const dx = x - part.c[0], dy = y - part.c[1], dz = z - part.c[2];
        if (dx*dx + dy*dy + dz*dz > reach * reach) continue;
      }
      const dp = part.f(x, y, z);
      if (part.sub) { // smoothMax(d,-dp,kk)
        const b = -dp;
        if (kk <= 0) { d = Math.max(d, b); continue; }
        let h = 0.5 + 0.5 * (d - b) / kk; h = h < 0 ? 0 : h > 1 ? 1 : h;
        d = b * (1 - h) + d * h + kk * h * (1 - h);
      } else if (kk <= 0) { if (dp < d) d = dp; }
      else {
        let h = 0.5 + 0.5 * (dp - d) / kk; h = h < 0 ? 0 : h > 1 ? 1 : h;
        d = dp * (1 - h) + d * h - kk * h * (1 - h);
      }
    }
    return d;
  };
}

// 基元包围盒（保守）：供自动定提取盒；椭球/圆环取外接球半径。
export function primBounds(prim) {
  switch (prim.type) {
    case 'sphere': return [vscale(prim.c, 1), prim.r];
    case 'capsule': return [vscale(vadd(prim.a, prim.b), 0.5),
      vlen(vsub(prim.b, prim.a)) / 2 + prim.r];
    case 'cone': return [vscale(vadd(prim.a, prim.b), 0.5),
      vlen(vsub(prim.b, prim.a)) / 2 + Math.max(prim.r1, prim.r2)];
    case 'roundBox': return [vscale(prim.c, 1),
      vlen(prim.half) + prim.r];
    case 'ellipsoid': return [vscale(prim.c, 1), Math.max(...prim.radii)];
    case 'torus': return [vscale(prim.c, 1), prim.R + prim.r];
    default: throw new Error(`sdf-form: unknown prim type ${prim.type}`);
  }
}
// 提取盒：全部基元并集 AABB + margin，再补成立方（MT 的 res 是逐轴标量，
// 非立方盒 → 体素各向异性、薄特征阈值随方向漂移；补立方是复用 MT 的硬约束）。
export function cubicBounds(prims, margin = 0.08) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const prim of prims) {
    const [c, r] = primBounds(prim);
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i], c[i] - r);
      hi[i] = Math.max(hi[i], c[i] + r);
    }
  }
  const side = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) + 2 * margin;
  const center = [0, 1, 2].map(i => (lo[i] + hi[i]) / 2);
  return {
    min: center.map(c => c - side / 2),
    max: center.map(c => c + side / 2),
    side, center,
  };
}

// ---------- 2. 提取：MT + 焊接 + 梯度法向 ----------
// 焊接：量化键 round(p/tol)，tol 缺省 h/8。MT 同一网格边交点由相邻四面体
// 各算一次（浮点末位差），不焊则无拓扑：欧拉/曲率/QEM 全失效。
// tol 过大误焊薄特征两侧（腿间间隙），过小留裂缝——h/8 为标定值（见 .md）。
export function weldMesh(positions, faces, tol) {
  const map = new Map(), outPos = [], remap = new Array(positions.length);
  for (let i = 0; i < positions.length; i++) {
    const p = positions[i];
    const key = `${Math.round(p[0] / tol)},${Math.round(p[1] / tol)},${Math.round(p[2] / tol)}`;
    let id = map.get(key);
    if (id === undefined) { id = outPos.length; map.set(key, id); outPos.push([...p]); }
    remap[i] = id;
  }
  const seen = new Set(), outFaces = [];
  let degenerate = 0;
  for (const f of faces) {
    const g = f.map(v => remap[v]);
    if (g[0] === g[1] || g[1] === g[2] || g[2] === g[0]) { degenerate++; continue; }
    const key = [...g].sort((a, b) => a - b).join('_');
    if (seen.has(key)) { degenerate++; continue; }
    seen.add(key); outFaces.push(g);
  }
  return { positions: outPos, faces: outFaces, degenerate };
}

// 提取核：自备 marching tetrahedra（与 geometry-kernels 同 6 四面体剖分），
// 两处关键改动：①交点按网格边缓存共享——输出天然 indexed 水密拓扑，
// 不再事后量化焊接（量化焊接实测误焊薄特征、欧拉数奇数、退化面 ~10%）；
// ②朝向由四面体内侧质心判定，不逐面算场梯度（原核逐面 6 次场求值，
// res96 实测提取 22s 的主因之一）。field 可为数组版函数或带 .xyz 的编译版。
export function extractMesh(field, { min, max, res = 96, taubin = 0 } = {}) {
  const fxyz = field.xyz ?? ((x, y, z) => field([x, y, z]));
  const n = res + 1, side = max[0] - min[0], h = side / res;
  const step = [(max[0] - min[0]) / res, (max[1] - min[1]) / res, (max[2] - min[2]) / res];
  const val = new Float64Array(n * n * n);
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++)
    val[(k * n + j) * n + i] = fxyz(min[0] + i * step[0], min[1] + j * step[1], min[2] + k * step[2]);
  const positions = [], faces = [];
  const edgeCache = new Map(); // 网格边 (idA<idB) -> 顶点索引，共享交点=水密
  const gridPt = id => {
    const i = id % n, j = ((id / n) | 0) % n, k = (id / (n * n)) | 0;
    return [min[0] + i * step[0], min[1] + j * step[1], min[2] + k * step[2]];
  };
  const cutVertex = (idA, idB) => {
    const key = idA < idB ? idA * (n * n * n) + idB : idB * (n * n * n) + idA;
    let idx = edgeCache.get(key);
    if (idx !== undefined) return idx;
    const va = val[idA], vb = val[idB], t = va / (va - vb);
    const pa = gridPt(idA), pb = gridPt(idB);
    idx = positions.length;
    positions.push([pa[0] + t * (pb[0] - pa[0]),
                    pa[1] + t * (pb[1] - pa[1]),
                    pa[2] + t * (pb[2] - pa[2])]);
    edgeCache.set(key, idx);
    return idx;
  };
  const emit = (ia, ib, ic, insideCen) => {
    const a = positions[ia], b = positions[ib], c = positions[ic];
    const ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2];
    const vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2];
    const nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx;
    const dx = (a[0]+b[0]+c[0])/3 - insideCen[0];
    const dy = (a[1]+b[1]+c[1])/3 - insideCen[1];
    const dz = (a[2]+b[2]+c[2])/3 - insideCen[2];
    if (nx*dx + ny*dy + nz*dz < 0) faces.push([ia, ic, ib]);
    else faces.push([ia, ib, ic]);
  };
  // 立方体 8 角点网格偏移，6 四面体绕 0-6 主对角（相邻立方体共享面剖分一致）
  const nn = n * n;
  const off = [0, 1, 1 + n, n, nn, 1 + nn, 1 + n + nn, n + nn];
  const tets = [[0,1,2,6],[0,2,3,6],[0,3,7,6],[0,7,4,6],[0,4,5,6],[0,5,1,6]];
  for (let k = 0; k < res; k++) for (let j = 0; j < res; j++) {
    let base = (k * n + j) * n;
    for (let i = 0; i < res; i++, base++) {
      // 8 角点符号全同则跳过（绝大多数立方体在此退出，标量无分配）
      const v0 = val[base];
      let anyIn = v0 < 0, anyOut = v0 >= 0;
      for (let c = 1; c < 8 && !(anyIn && anyOut); c++) {
        if (val[base + off[c]] < 0) anyIn = true; else anyOut = true;
      }
      if (!anyIn || !anyOut) continue;
      const ids = off.map(o => base + o);
      for (const tet of tets) {
        const tIds = tet.map(x => ids[x]);
        const inside = tIds.filter(id => val[id] < 0);
        const outside = tIds.filter(id => val[id] >= 0);
        if (!inside.length || !outside.length) continue;
        const cen = [0, 0, 0];
        for (const id of inside) { const p = gridPt(id); cen[0] += p[0]; cen[1] += p[1]; cen[2] += p[2]; }
        cen[0] /= inside.length; cen[1] /= inside.length; cen[2] /= inside.length;
        if (inside.length === 1) {
          const a = inside[0];
          emit(cutVertex(a, outside[0]), cutVertex(a, outside[1]), cutVertex(a, outside[2]), cen);
        } else if (inside.length === 3) {
          const o = outside[0];
          emit(cutVertex(o, inside[0]), cutVertex(o, inside[1]), cutVertex(o, inside[2]), cen);
        } else {
          const [a, b] = inside, [c, d] = outside;
          const ac = cutVertex(a, c), ad = cutVertex(a, d);
          const bc = cutVertex(b, c), bd = cutVertex(b, d);
          emit(ac, bc, bd, cen); emit(ac, bd, ad, cen);
        }
      }
    }
  }
  // 去退化/重复面（场值恰为 0 的网格点会产生零面积面；计数如实报告）
  const seen = new Set(), cleanFaces = [];
  let degenerate = 0;
  for (const f of faces) {
    if (f[0] === f[1] || f[1] === f[2] || f[2] === f[0]) { degenerate++; continue; }
    const key = [...f].sort((a, b) => a - b).join('_');
    if (seen.has(key)) { degenerate++; continue; }
    seen.add(key); cleanFaces.push(f);
  }
  let pos = positions;
  if (taubin > 0) pos = taubinSmooth(pos, cleanFaces, taubin);
  // 场梯度法向：比网格估计高一阶光滑（spec §1）；|∇f| 异常小处回退 [0,1,0] 并计数
  let gradFallback = 0;
  const eps = h * 0.25;
  const normals = pos.map(p => {
    const gx = fxyz(p[0]+eps, p[1], p[2]) - fxyz(p[0]-eps, p[1], p[2]);
    const gy = fxyz(p[0], p[1]+eps, p[2]) - fxyz(p[0], p[1]-eps, p[2]);
    const gz = fxyz(p[0], p[1], p[2]+eps) - fxyz(p[0], p[1], p[2]-eps);
    const l = Math.hypot(gx, gy, gz);
    if (l < 1e-9) { gradFallback++; return [0, 1, 0]; }
    return [gx / l, gy / l, gz / l];
  });
  const { volume, area } = meshVolumeArea(pos, cleanFaces);
  return {
    positions: pos, faces: cleanFaces, normals, volume, area, h, res,
    rawFaces: faces.length, degenerate, gradFallback,
  };
}

// ---------- 3. 审计：拓扑 + 曲率分布 ----------
// 曲率口径（R3 实测推翻项）：MT 网格离散曲率（角亏）噪声极大——完美球面
// 鞍部面积占比 33%、四足 51%，四面体对角剖分把角度亏缺打散成正负噪声，
// 不能作团块/交界审计量。改场曲率：隐式曲面主曲率由 Hessian 投影到切平面
// 的特征值给出（形状算子 S=-(I-nnᵀ)H(I-nnᵀ)/|∇f|，符号约定球面 κ=+1/R），
// 在网格顶点抽样、面积加权。鞍部（K=κ1κ2<0）占比是交界圆角的曲率签名：
// 凸基元拼装 ≈0，smooth-min 交界全是鞍面。网格曲率保留为噪声诊断量。
export function fieldCurvatureAt(fxyz, p, eps = 2e-3) {
  const gx = (fxyz(p[0]+eps,p[1],p[2]) - fxyz(p[0]-eps,p[1],p[2])) / (2*eps);
  const gy = (fxyz(p[0],p[1]+eps,p[2]) - fxyz(p[0],p[1]-eps,p[2])) / (2*eps);
  const gz = (fxyz(p[0],p[1],p[2]+eps) - fxyz(p[0],p[1],p[2]-eps)) / (2*eps);
  const gl = Math.sqrt(gx*gx+gy*gy+gz*gz) || 1e-12;
  const n = [gx/gl, gy/gl, gz/gl];
  // Hessian：梯度中心差分（6 次梯度 × 6 次场求值）
  const grad = (x,y,z) => [
    (fxyz(x+eps,y,z)-fxyz(x-eps,y,z))/(2*eps),
    (fxyz(x,y+eps,z)-fxyz(x,y-eps,z))/(2*eps),
    (fxyz(x,y,z+eps)-fxyz(x,y,z-eps))/(2*eps)];
  const H = [[0,0,0],[0,0,0],[0,0,0]];
  for (let d = 0; d < 3; d++) {
    const pp = [...p], pm = [...p]; pp[d] += eps; pm[d] -= eps;
    const gp = grad(...pp), gm = grad(...pm);
    for (let r = 0; r < 3; r++) H[r][d] = (gp[r]-gm[r])/(2*eps);
  }
  // 切平面基 u,v；2x2 形状算子（取负号使凸面 κ>0：球 H=(I-nnᵀ)/R → κ=+1/R
  // 需 S=+PHP/|∇f|，此处直接用 + 号并以球面真值单测锁定符号）
  const axis = Math.abs(n[0]) < 0.9 ? [1,0,0] : [0,1,0];
  const u = vnorm(vsub(axis, vscale(n, vdot(axis, n))));
  const v = [n[1]*u[2]-n[2]*u[1], n[2]*u[0]-n[0]*u[2], n[0]*u[1]-n[1]*u[0]];
  const quad = (a, b) => {
    let s2 = 0;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) s2 += a[r]*H[r][c]*b[c];
    return s2 / gl;
  };
  const suu = quad(u,u), svv = quad(v,v), suv = quad(u,v);
  const tr = (suu+svv)/2, disc = Math.sqrt(Math.max(0, ((suu-svv)/2)**2 + suv*suv));
  const k1 = tr+disc, k2 = tr-disc;
  return { k1, k2, gaussian: k1*k2, mean: tr, normal: n };
}

export function auditMesh(positions, faces, { field = null, curvatureSamples = 1600 } = {}) {
  const adj = buildAdjacency(positions, faces);
  const seen = new Array(positions.length).fill(false);
  let components = 0;
  for (let s = 0; s < positions.length; s++) {
    if (seen[s] || !adj.vertexNeighbors[s].length) continue;
    components++;
    const stack = [s]; seen[s] = true;
    while (stack.length) {
      const v = stack.pop();
      for (const u of adj.vertexNeighbors[v]) if (!seen[u]) { seen[u] = true; stack.push(u); }
    }
  }
  // 顶点面积（重心 1/3 分配，标量实现）
  const areas = new Float64Array(positions.length);
  for (const f of faces) {
    const a = positions[f[0]], b = positions[f[1]], c = positions[f[2]];
    const ux=b[0]-a[0], uy=b[1]-a[1], uz=b[2]-a[2];
    const vx=c[0]-a[0], vy=c[1]-a[1], vz=c[2]-a[2];
    const area = 0.5*Math.hypot(uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx);
    areas[f[0]] += area/3; areas[f[1]] += area/3; areas[f[2]] += area/3;
  }
  const { volume, area } = meshVolumeArea(positions, faces);
  const out = {
    vertices: positions.length, faces: faces.length, components,
    euler: adj.euler, boundaryEdges: adj.boundaryEdges,
    nonmanifoldEdges: adj.nonmanifoldEdges, volume, area,
    saddleFrac: null, convexFrac: null, concaveFrac: null,
    meanCurvP50: null, meanCurvP95: null,
  };
  if (field) {
    const fxyz = field.xyz ?? ((x,y,z) => field([x,y,z]));
    const stride = Math.max(1, Math.floor(positions.length / curvatureSamples));
    let totalW = 0, saddle = 0, convex = 0, concave = 0;
    const hVals = [];
    for (let i = 0; i < positions.length; i += stride) {
      const { gaussian, mean } = fieldCurvatureAt(fxyz, positions[i]);
      const w = areas[i];
      totalW += w;
      if (gaussian < -1e-9) saddle += w;
      else if (mean < 0) concave += w;
      else convex += w;
      hVals.push([Math.abs(mean), w]);
    }
    hVals.sort((a,b) => a[0]-b[0]);
    const pct = q => { let acc = 0;
      for (const [val,w] of hVals) { acc += w; if (acc >= q*totalW) return val; }
      return hVals.length ? hVals[hVals.length-1][0] : 0; };
    out.saddleFrac = totalW ? saddle/totalW : 0;
    out.convexFrac = totalW ? convex/totalW : 0;
    out.concaveFrac = totalW ? concave/totalW : 0;
    out.meanCurvP50 = pct(0.5); out.meanCurvP95 = pct(0.95);
  }
  return out;
}
// MT 网格离散曲率鞍部占比（噪声诊断，勿作形体审计量——球面即 33%）
export function meshSaddleFrac(positions, faces) {
  const { gaussian, areas } = curvature(positions, faces);
  let total = 0, saddle = 0;
  for (let i = 0; i < positions.length; i++) {
    total += areas[i];
    if (gaussian[i] < -1e-9) saddle += areas[i];
  }
  return total ? saddle/total : 0;
}

// ---------- 4. QEM LOD ----------
// ratios 如 [0.5, 0.25, 0.1]（相对原始面数），渐进链式：每档从上一档继续
// 折叠（progressive mesh 截断口径），兼治 QEM 耗时（25K 面单档约 5s，
// 链式三档约一档成本）。误差口径（R3 实测）：简化顶点 |f(p)| P95 随简化
// 加深反降（quadric 最优点贴回场面，代理量失效），改采样 Hausdorff：
// 原始顶点抽样到简化三角面的最近距离（空间哈希+点-三角距离）+ 体积漂移。
// |f| 仍报 errFieldP95 作参考不作判据。
function pointTriDist2(p, a, b, c) {
  // Ericson 最近点（重心区域判定），返回距离平方
  const ab=[b[0]-a[0],b[1]-a[1],b[2]-a[2]], ac=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
  const ap=[p[0]-a[0],p[1]-a[1],p[2]-a[2]];
  const d1=vdot(ab,ap), d2=vdot(ac,ap);
  if (d1<=0 && d2<=0) return vdot(ap,ap);
  const bp=[p[0]-b[0],p[1]-b[1],p[2]-b[2]];
  const d3=vdot(ab,bp), d4=vdot(ac,bp);
  if (d3>=0 && d4<=d3) return vdot(bp,bp);
  const vc=d1*d4-d3*d2;
  if (vc<=0 && d1>=0 && d3<=0) {
    const t=d1/(d1-d3), q=[a[0]+t*ab[0],a[1]+t*ab[1],a[2]+t*ab[2]];
    return (p[0]-q[0])**2+(p[1]-q[1])**2+(p[2]-q[2])**2;
  }
  const cp=[p[0]-c[0],p[1]-c[1],p[2]-c[2]];
  const d5=vdot(ab,cp), d6=vdot(ac,cp);
  if (d6>=0 && d5<=d6) return vdot(cp,cp);
  const vb=d5*d2-d1*d6;
  if (vb<=0 && d2>=0 && d6<=0) {
    const t=d2/(d2-d6), q=[a[0]+t*ac[0],a[1]+t*ac[1],a[2]+t*ac[2]];
    return (p[0]-q[0])**2+(p[1]-q[1])**2+(p[2]-q[2])**2;
  }
  const va=d3*d6-d5*d4;
  if (va<=0 && (d4-d3)>=0 && (d5-d6)>=0) {
    const t=(d4-d3)/((d4-d3)+(d5-d6));
    const q=[b[0]+t*(c[0]-b[0]),b[1]+t*(c[1]-b[1]),b[2]+t*(c[2]-b[2])];
    return (p[0]-q[0])**2+(p[1]-q[1])**2+(p[2]-q[2])**2;
  }
  const denom=1/(va+vb+vc), vv=vb*denom, ww=vc*denom;
  const q=[a[0]+ab[0]*vv+ac[0]*ww, a[1]+ab[1]*vv+ac[1]*ww, a[2]+ab[2]*vv+ac[2]*ww];
  return (p[0]-q[0])**2+(p[1]-q[1])**2+(p[2]-q[2])**2;
}
function sampledHausdorff(fromPos, toPos, toFaces, samples = 2000) {
  // 简化面按质心入空间哈希，查询扩环至候选距离 < 环半径
  const cell = 0.05, grid = new Map();
  const key = (x,y,z) => `${x},${y},${z}`;
  toFaces.forEach((f, fi) => {
    const a=toPos[f[0]], b=toPos[f[1]], c=toPos[f[2]];
    const k = key(Math.floor((a[0]+b[0]+c[0])/3/cell),
                  Math.floor((a[1]+b[1]+c[1])/3/cell),
                  Math.floor((a[2]+b[2]+c[2])/3/cell));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(fi);
  });
  const stride = Math.max(1, Math.floor(fromPos.length / samples));
  const dists = [];
  for (let i = 0; i < fromPos.length; i += stride) {
    const p = fromPos[i];
    const cx=Math.floor(p[0]/cell), cy=Math.floor(p[1]/cell), cz=Math.floor(p[2]/cell);
    let best = Infinity;
    for (let ring = 0; ring <= 8; ring++) {
      for (let dx=-ring; dx<=ring; dx++)
      for (let dy=-ring; dy<=ring; dy++)
      for (let dz=-ring; dz<=ring; dz++) {
        if (Math.max(Math.abs(dx),Math.abs(dy),Math.abs(dz)) !== ring) continue;
        const bucket = grid.get(key(cx+dx,cy+dy,cz+dz));
        if (!bucket) continue;
        for (const fi of bucket) {
          const f = toFaces[fi];
          const d2 = pointTriDist2(p, toPos[f[0]], toPos[f[1]], toPos[f[2]]);
          if (d2 < best) best = d2;
        }
      }
      if (best < (ring*cell)**2) break;
    }
    dists.push(Math.sqrt(best));
  }
  dists.sort((a,b) => a-b);
  return {
    p95: dists.length ? dists[Math.min(dists.length-1, Math.floor(0.95*dists.length))] : 0,
    max: dists.length ? dists[dists.length-1] : 0,
  };
}
export function lodTiers(positions, faces, field, ratios = [0.5, 0.25, 0.1]) {
  const base = meshVolumeArea(positions, faces);
  const sorted = [...ratios].sort((a,b) => b-a);
  let curPos = positions, curFaces = faces;
  const out = [];
  for (const ratio of sorted) {
    const target = Math.max(12, Math.round(faces.length * ratio));
    const simp = qemSimplify(curPos, curFaces, target);
    curPos = simp.positions; curFaces = simp.faces;
    const errs = curPos.map(p => Math.abs(field(p))).sort((a,b) => a-b);
    const { volume } = meshVolumeArea(curPos, curFaces);
    const adj = buildAdjacency(curPos, curFaces);
    const haus = sampledHausdorff(positions, curPos, curFaces);
    out.push({
      ratio, targetFaces: target, positions: curPos, faces: curFaces,
      hausdorffP95: haus.p95, hausdorffMax: haus.max,
      errFieldP95: errs.length ? errs[Math.min(errs.length-1, Math.floor(0.95*errs.length))] : 0,
      volumeDrift: base.volume ? (volume - base.volume) / base.volume : 0,
      euler: adj.euler, nonmanifoldEdges: adj.nonmanifoldEdges,
      boundaryEdges: adj.boundaryEdges,
    });
  }
  return out;
}

// ---------- 5. 交界梯度测量（check/bypass 工具） ----------
// 点投影到零集：Newton 步 p -= f·∇f/|∇f|²（smin 场 |∇f|≠1 须除模长平方）。
export function projectToSurface(field, p, iters = 8, eps = 1e-4) {
  let q = [...p];
  for (let i = 0; i < iters; i++) {
    const g = sdfGradient(field, q, eps);
    const g2 = vdot(g, g);
    if (g2 < 1e-12) break;
    q = vsub(q, vscale(g, field(q) / g2));
  }
  return q;
}
// 沿给定路径点（先投影到表面）采样梯度方向，报相邻最大转角与总转角。
// 硬 min 交界：穿越交线时单步跳变大；smooth-min：转角摊到圆角带内。
export function gradientJumpAlong(field, pathPts, eps = 1e-4) {
  const dirs = pathPts.map(p => vnorm(sdfGradient(field, projectToSurface(field, p, 8, eps), eps)));
  let maxJump = 0, total = 0;
  for (let i = 1; i < dirs.length; i++) {
    const ang = Math.acos(Math.min(1, Math.max(-1, vdot(dirs[i - 1], dirs[i]))));
    maxJump = Math.max(maxJump, ang); total += ang;
  }
  return { maxJump, total, dirs };
}

// ---------- 6. 四足动物配方（团块问题全暴露：躯干-腿-颈-头-尾交界） ----------
// 坐标：+Z 头向、Y 上、原点地面中心，肩高约 1.05×scale，体长（鼻-尾尖）约 2.6。
// 基元数 ~24：大形先行（躯干椭球/胸/臀），肢体锥台胶囊两段+爪椭球，
// 耳/尾薄特征 k 单独调小保锐度。比例为起始带（tuned，未经独立评审）。
export function quadrupedPrims({ scale = 1 } = {}) {
  const s = scale, P = (x, y, z) => [x * s, y * s, z * s];
  const prims = [
    ellipsoid(P(0, 0.94, -0.02), [0.29 * s, 0.33 * s, 0.68 * s]),          // 躯干
    sphere(P(0, 0.90, 0.45), 0.29 * s),                                     // 胸
    sphere(P(0, 0.97, -0.48), 0.30 * s),                                    // 臀
    ellipsoid(P(0, 0.80, 0.00), [0.24*s, 0.25*s, 0.44*s]),                  // 腹垂（拉长椭球，球腹垂读作挂球）
    cone(P(0, 1.00, 0.55), P(0, 1.30, 0.90), 0.24 * s, 0.16 * s),          // 颈
    ellipsoid(P(0, 1.42, 1.00), [0.15 * s, 0.17 * s, 0.24 * s]),            // 头
    cone(P(0, 1.38, 1.12), P(0, 1.34, 1.38), 0.115 * s, 0.082 * s, { k: 0.04 * s }), // 吻
    sphere(P(0, 1.35, 1.40), 0.075 * s, { k: 0.03 * s }),                   // 鼻端
    capsule(P(0, 1.285, 1.08), P(0, 1.27, 1.30), 0.065 * s, { k: 0.045 * s }),// 下颌
  ];
  for (const side of [-1, 1]) {
    // 耳：薄特征（根 r=0.045→尖 0.012），分辨率下限由它反推
    prims.push(cone(P(side * 0.09, 1.53, 0.93), P(side * 0.135, 1.71, 0.89),
      0.055 * s, 0.024 * s, { k: 0.025 * s }));
    // 前腿：上段锥台（肩肌）+下段胶囊+爪
    prims.push(cone(P(side * 0.19, 0.80, 0.48), P(side * 0.20, 0.44, 0.49),
      0.135 * s, 0.078 * s));
    prims.push(capsule(P(side * 0.20, 0.46, 0.49), P(side * 0.20, 0.11, 0.50),
      0.056 * s, { k: 0.04 * s }));
    prims.push(ellipsoid(P(side * 0.20, 0.055, 0.56),
      [0.07 * s, 0.052 * s, 0.115 * s], { k: 0.035 * s }));
    // 后腿：大腿椭球（臀肌转折）+小腿锥台+爪，膝/踝折线靠两段轴向差
    prims.push(ellipsoid(P(side * 0.20, 0.72, -0.52),
      [0.125 * s, 0.26 * s, 0.19 * s]));
    prims.push(cone(P(side * 0.21, 0.50, -0.56), P(side * 0.21, 0.12, -0.50),
      0.075 * s, 0.052 * s, { k: 0.04 * s }));
    prims.push(ellipsoid(P(side * 0.21, 0.055, -0.43),
      [0.07 * s, 0.052 * s, 0.115 * s], { k: 0.035 * s }));
  }
  // 尾：薄特征（r 0.055→0.026），下垂后摆
  prims.push(cone(P(0, 1.06, -0.70), P(0, 0.80, -1.00), 0.058 * s, 0.030 * s,
    { k: 0.035 * s }));
  return prims;
}

// 一站式纯核：配方 → 场 → 提取 → 审计（+可选 LOD）。render 与单测共用。
export function buildSdfForm(prims, { k = 0.06, res = 96, margin = 0.08, taubin = 0, lod = null } = {}) {
  const field = fieldFromPrims(prims, { k });
  field.xyz = compileFieldXYZ(prims, { k });
  const bounds = cubicBounds(prims, margin);
  const meshData = extractMesh(field, { ...bounds, res, taubin });
  const audit = auditMesh(meshData.positions, meshData.faces, { field });
  const tiers = lod ? lodTiers(meshData.positions, meshData.faces, field, lod) : null;
  return { field, bounds, mesh: meshData, audit, tiers };
}

// ---------- 7. THREE 包装 ----------
// detail 0/1/2 → res 56/80/112（耳根 r=0.045：h 分别 0.050/0.035/0.025，
// detail0 耳尾声明畸变、detail2 才进 r≥1.5h 可信带，见 .md 分辨率档）。
export function sdfQuadruped(THREE, { scale = 1, k = 0.06, detail = 2, res = null,
  coat = 0x9a7b58, rough = 0.9, lodRatio = null } = {}) {
  const prims = quadrupedPrims({ scale });
  const useRes = res ?? [56, 80, 112][Math.min(2, Math.max(0, detail))];
  const built = buildSdfForm(prims, { k: k * scale, res: useRes, margin: 0.08 * scale });
  let { positions, faces, normals } = built.mesh;
  if (lodRatio) {
    const [tier] = lodTiers(positions, faces, built.field, [lodRatio]);
    positions = tier.positions; faces = tier.faces;
    normals = positions.map(p => vnorm(sdfGradient(built.field, p, built.mesh.h * 0.25)));
    built.lodTier = tier;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions.flat(), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals.flat(), 3));
  // SDF 件无天然 UV：给零 UV 保材质兼容，贴图须走三平面/顶点色/曲率派生通道
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(positions.length * 2), 2));
  g.setIndex(faces.flat());
  const m = mesh(THREE, g, stdMat(THREE, coat, rough));
  m.name = 'sdf-body';
  const group = new THREE.Group();
  group.add(m);
  group.userData.sdf = { audit: built.audit, bounds: built.bounds, res: useRes,
    h: built.mesh.h, primCount: prims.length, lodTier: built.lodTier ?? null };
  return group;
}

// 拼装对照版（bypass）：同基元逐个成网格硬穿插——交界折线/穿插线即病灶。
// 椭球=球非均匀缩放、锥台=圆柱+两端球、圆环=TorusGeometry。
export function assembledQuadruped(THREE, { scale = 1, coat = 0x9a7b58, rough = 0.9 } = {}) {
  const prims = quadrupedPrims({ scale });
  const group = new THREE.Group();
  const mat = stdMat(THREE, coat, rough);
  const addMesh = (geo, pos, quat = null, scl = null) => {
    const m = mesh(THREE, geo, mat);
    m.position.set(...pos);
    if (quat) m.quaternion.copy(quat);
    if (scl) m.scale.set(...scl);
    m.name = 'assembled-part';
    group.add(m);
  };
  const orientY = (a, b) => {
    const dir = new THREE.Vector3(...vsub(b, a)).normalize();
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  };
  for (const prim of prims) {
    if (prim.op === 'sub') continue; // 拼装版无挖除语义（本身即表示差）
    if (prim.type === 'sphere') addMesh(new THREE.SphereGeometry(prim.r, 24, 18), prim.c);
    else if (prim.type === 'ellipsoid')
      addMesh(new THREE.SphereGeometry(1, 28, 20), prim.c, null, prim.radii);
    else if (prim.type === 'capsule') {
      const len = vlen(vsub(prim.b, prim.a));
      addMesh(new THREE.CapsuleGeometry(prim.r, len, 6, 18),
        vscale(vadd(prim.a, prim.b), 0.5), orientY(prim.a, prim.b));
    } else if (prim.type === 'cone') {
      const len = vlen(vsub(prim.b, prim.a));
      addMesh(new THREE.CylinderGeometry(prim.r2, prim.r1, len, 20, 1, true),
        vscale(vadd(prim.a, prim.b), 0.5), orientY(prim.a, prim.b));
      addMesh(new THREE.SphereGeometry(prim.r1, 20, 14), prim.a);
      addMesh(new THREE.SphereGeometry(prim.r2, 16, 12), prim.b);
    } else if (prim.type === 'roundBox')
      addMesh(new THREE.BoxGeometry(prim.half[0] * 2, prim.half[1] * 2, prim.half[2] * 2), prim.c);
    else if (prim.type === 'torus') {
      const q = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 0, 1), new THREE.Vector3(...prim.axis).normalize());
      addMesh(new THREE.TorusGeometry(prim.R, prim.r, 14, 32), prim.c, q);
    }
  }
  group.userData.assembled = { primCount: prims.length, meshCount: group.children.length };
  return group;
}
