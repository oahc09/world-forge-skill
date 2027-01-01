// forms/stone-piece @approx 石块生命周期件:节理面交集形体+过程参数+同源坐标。
// 吸收原理(2026-12-17,maxliebscher/GeoloJS MIT,只读 README/THIRD_PARTY
// 文本未运行其代码,本件为原创实现):同一块岩从基岩→断裂石板→河卵石→
// 碎屑的身份连续性——source 地质坐标随顶点走(层理/风化色不随摆放旋转
// 漂移)、新鲜断面单独标记随 age 衰减、age/weathering/transport 三个
// 过程量驱动棱角磨圆、匹配破裂两侧 seam 顶点同源、接触沉降与
// fines(几何→覆盖纹理)过渡。与 forms/rock 分工:rock 管岩壁/巨石/
// 露头场景体量+坡积裙;本件管可搬运单石的过程形态与同源账本。
// 形体原理:半空间交集(2-3 组节理面+层面)给出真平面刻面,软最小
// (soft-min)与椭球半径混合,混合带宽随 transport/weathering 增大——
// 新鲜断块棱角分明,搬运越远越接近椭球卵石但保留刻面记忆。
// 2026-12-18 盲评回修(新 2.2<旧 rock 2.8):输因=纯半空间交集是凸的
// 圆角箱(枕头团块),无凹口/剪影不规则,且糙度 fbm 均匀叠加把刻面
// 磨平、层理色差弱、底尖悬空。回修三件:①块状 kind 加次级斜节理
// 切割面(大斜刻面截剪影,切割深度随 transport 变浅);②低频负向
// 凹陷 dent(只挖不凸,幅随 transport 衰减)给凹口与腔体暗部,刻面
// 中心糙度降至 0.38 倍保平面;③层理对比/逐面色差/腔体压暗/脚土色,
// 并导出 groundOffset 供宿主贴地摆放(原点石心契约不变)。
// THREE 由调用方注入;纯函数核(piecePlan/jointPlanes/radiusAt/
// matchingBreak/settlePiece/twoContactAngle/classifyFines/
// gravelCoverage/talusRunout/auditPiece/growthFaces)确定性可单测。
import { adaptiveSolid, auditRadialSolid } from '../detail/structure-runtime.js';
import { rng, clamp, lerp, stdMat, mesh } from './kit.js';
import { fbm3, strataBand } from './rock.js';

const KINDS = ['slab', 'boulder', 'pebble', 'chip', 'capstone',
  'menhir', 'field', 'talus'];
export function piecePlan(o = {}) {
  const kind = KINDS.includes(o.kind) ? o.kind : 'boulder';
  const def = { slab: [1.6, .32, .9], boulder: [1.4, 1.1, 1.2],
    pebble: [.24, .13, .19], chip: [.16, .07, .12],
    capstone: [2.2, .4, 1.4], menhir: [.55, 2.4, .42],
    field: [.8, .55, .65], talus: [.5, .38, .44] }[kind];
  const size = (o.size || def).map((v, i) => clamp(v ?? def[i], .02, 12));
  // 过程量缺省按 kind 给地质先验:卵石搬运远、石板新鲜、碎屑居中
  const prior = { slab: [.05, .15, .05], boulder: [.5, .5, .25],
    pebble: [.7, .4, .95], chip: [.2, .3, .35], capstone: [.6, .55, .1],
    menhir: [.65, .6, .05], field: [.55, .55, .3],
    talus: [.25, .35, .15] }[kind];
  return { kind, size, seed: o.seed ?? 1,
    age: clamp(o.age ?? prior[0], 0, 1),
    weathering: clamp(o.weathering ?? prior[1], 0, 1),
    transport: clamp(o.transport ?? prior[2], 0, 1),
    source: o.source ? [...o.source] : null,       // 地质源坐标(米)
    dip: clamp(o.dip ?? .06, -.5, .5),              // 层面倾角 dx/dy
    layerThickness: clamp(o.layerThickness ?? .55, .08, 3),
    fresh: o.fresh ?? (kind === 'slab' || kind === 'chip'),
    toolMarks: !!o.toolMarks,
    lod: ['near', 'mid', 'far'].includes(o.lod) ? o.lod : 'near' };
}

// 节理面组:种子旋转的近正交三组(花岗岩式)或层面+两组竖节理
// (沉积岩式,slab/capstone/chip);面距=该方向半幅×hash 收分,米制。
export function jointPlanes(plan) {
  const R = rng(plan.seed * 7919 + 13);
  const a = plan.size.map(v => v / 2);
  const rot = (v, ax, t) => { const c = Math.cos(t), s = Math.sin(t);
    if (ax === 0) return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
    if (ax === 1) return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
    return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]]; };
  const sedimentary = ['slab', 'capstone', 'chip', 'menhir'].includes(plan.kind);
  let axes = sedimentary
    ? [[0, 1, 0], [1, 0, 0], [0, 0, 1]]
    : [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  // 种子小角度倾斜:节理不与世界轴对齐(对齐读作切块模型)
  const tilt = .10 + R() * .16;
  axes = axes.map((v, i) => {
    let w = rot(v, i % 3, (R() - .5) * 2 * tilt);
    w = rot(w, (i + 1) % 3, (R() - .5) * 2 * tilt);
    const l = Math.hypot(...w); return w.map(x => x / l); });
  const planes = [];
  axes.forEach((n, i) => {
    for (const s of [1, -1]) {
      const nn = n.map(v => v * s);
      // 该方向椭球支撑距:面切在支撑距内(切掉棱角成刻面);切深方差
      // 拉大(.55-.95):等深六面=圆角箱,深浅不一才有主导面与不对称
      const support = Math.hypot(nn[0] * a[0], nn[1] * a[1], nn[2] * a[2]);
      const cut = (i === 0 && sedimentary) ? .995 : .55 + R() * .40;
      planes.push({ n: nn, d: support * cut, set: i,
        fresh: false });
    }
  });
  // 次级斜节理(仅块状 boulder/pebble):随机斜向大平面截剪影,治凸
  // 枕头;切割随 transport 变浅(搬运磨掉斜切面),pebble 近乎不切。
  if (!sedimentary) {
    const extra = 6;
    for (let i = 0; i < extra; i++) {
      const th = R() * Math.PI * 2, ph = Math.acos(R() * 2 - 1);
      const n = [Math.sin(ph) * Math.cos(th), Math.cos(ph),
        Math.sin(ph) * Math.sin(th)];
      const support = Math.hypot(n[0] * a[0], n[1] * a[1], n[2] * a[2]);
      const cut = lerp(.52, .94, plan.transport) + R() * .16;
      planes.push({ n, d: support * Math.min(cut, 1.02), set: 3 + i,
        fresh: false });
    }
  }
  // 新鲜断面:一块指定节理面(默认 +X 组正侧)标 fresh,色随 age 衰减
  if (plan.fresh) {
    const idx = planes.findIndex(p => p.set === (sedimentary ? 1 : 0)
      && p.n[0] + p.n[1] > 0);
    if (idx >= 0) planes[idx].fresh = true;
  }
  return planes;
}

// 半径场:dir 单位向量→表面半径(米)。硬交集 rMin=min(节理面半径,
// 椭球半径)给真刻面;磨圆只发生在棱上:当第二约束面与最近面接近
// (方向靠近两面交界)时按 transport 内收半径,刻面中心不动。
// (对数 soft-min 与 p 范数软最小都会整体收缩,已实测弃用。)
export function radiusAt(dir, plan, planes = jointPlanes(plan)) {
  const a = plan.size.map(v => v / 2);
  const rEll = 1 / Math.sqrt((dir[0] / a[0]) ** 2 + (dir[1] / a[1]) ** 2
    + (dir[2] / a[2]) ** 2);
  let rPlane = Infinity, freshHit = 0, planeSet = -1;
  const terms = [rEll * 1.10];
  for (const p of planes) {
    const dn = dir[0] * p.n[0] + dir[1] * p.n[1] + dir[2] * p.n[2];
    if (dn > 1e-4) {
      const r = p.d / dn;
      terms.push(r);
      if (r < rPlane) { rPlane = r; freshHit = p.fresh ? 1 : 0;
        planeSet = p.set; }
    }
  }
  const meanR = (a[0] + a[1] + a[2]) / 3;
  terms.sort((x, y) => x - y);
  const rMin = terms[0], rSecond = terms[1] ?? rMin * 2;
  const facet = rPlane <= rEll * 1.10 ? 1 : 0;
  const round01 = clamp(Math.pow(plan.transport, 1.2) * .85
    + plan.weathering * .30, 0, 1);
  const edgeProx = Math.exp(-(((rSecond - rMin) / (.18 * rMin)) ** 2));
  const edgePull = round01 * .13 * edgeProx;
  let r = rMin * (1 - edgePull);
  // 低频凹陷:半空间交集恒凸,真石须有凹口/腔体。只挖不凸的 dent
  // (fbm 正半部平滑门控),幅随 transport 衰减(卵石凹口被磨平);
  // 沉积 kind 减半(石板面须平)。dent 同时供顶点色腔体压暗。
  const dentN = fbm3(dir[0] * 1.35 + 4.7, dir[1] * 1.35,
    dir[2] * 1.35 - 2.3, { octaves: 3, seed: plan.seed * 17 + 3 });
  const dentGate = clamp((dentN + .05) / .55, 0, 1);
  const dent = dentGate * dentGate * (3 - 2 * dentGate)
    * .22 * (1 - .62 * plan.transport)
    * (['slab', 'capstone', 'chip', 'menhir'].includes(plan.kind) ? .45 : 1);
  r *= 1 - dent;
  // 表面糙度:搬运磨掉高频,风化添中频坑洼;刻面中心降幅保真平面
  // (均匀糙度曾把刻面磨成陶土,2026-12-18 盲评输因),棱边/非刻面
  // 保留全幅给剪影毛糙。幅值有界防自交。
  const amp = meanR * (.085 * (1 - .72 * plan.transport)
    + .045 * plan.weathering) * (facet ? .38 + .62 * edgeProx : 1);
  r += amp * fbm3(dir[0] * 2.6, dir[1] * 2.6, dir[2] * 2.6,
    { octaves: 3, seed: plan.seed * 31 + 7 });
  if (plan.toolMarks && facet) { // 平行凿痕:只刻刻面,沟深随 age 衰减
    const g = Math.sin((dir[0] * 14 + dir[1] * 3 + plan.seed) * Math.PI);
    r -= meanR * .012 * (1 - plan.age * .7) * Math.max(0, g) ** 3;
  }
  return { r: Math.max(r, meanR * .18), fresh: freshHit, edgePull,
    facet, dent, planeSet: facet ? planeSet : -1 };
}

// 棱角指数:刻面占比×(1-磨圆),验收 transport 单调磨圆用
export function angularity(plan, samples = 642) {
  const planes = jointPlanes(plan);
  const ga = Math.PI * (3 - Math.sqrt(5));
  let facet = 0, dev = 0, pull = 0;
  const a = plan.size.map(v => v / 2);
  for (let i = 0; i < samples; i++) {
    const y = 1 - (i / (samples - 1)) * 2, rad = Math.sqrt(1 - y * y);
    const dir = [Math.cos(ga * i) * rad, y, Math.sin(ga * i) * rad];
    const { r, facet: f, edgePull } = radiusAt(dir, plan, planes);
    facet += f; pull += edgePull;
    const rEll = 1 / Math.sqrt((dir[0] / a[0]) ** 2 + (dir[1] / a[1]) ** 2
      + (dir[2] / a[2]) ** 2);
    dev += Math.abs(r / rEll - 1);
  }
  return { facetFrac: facet / samples, radialDev: dev / samples,
    edgePull: pull / samples };
}

// ---- 匹配破裂:同一 seam 环同源生成墙侧与石板侧,绕序相反 ----
export function matchingBreak(o = {}) {
  const seed = o.seed ?? 1, R = rng(seed * 104729 + 3);
  const w = clamp(o.width ?? 1.7, .3, 8), h = clamp(o.height ?? 1.1, .2, 6);
  const depth = clamp(o.depth ?? .34, .08, 2);       // 石板厚(米)
  const wallDepth = clamp(o.wallDepth ?? 1.2, .2, 8);
  const N = Math.max(10, Math.round(o.seamPoints ?? 26));
  // seam 环在 z=0 平面:椭圆半径经 fbm 调制(节理走向不规则)
  const seam = [];
  for (let i = 0; i < N; i++) {
    const t = i / N * Math.PI * 2;
    const mod = 1 + .27 * fbm3(Math.cos(t) * 1.8, Math.sin(t) * 1.8, seed,
      { octaves: 2, seed: seed * 17 + 5 });
    seam.push([Math.cos(t) * w / 2 * mod, Math.sin(t) * h / 2 * mod, 0]);
  }
  // 体:seam 环 + 多道调制环(径向 fbm+中心漂移,防原木感)+背心点;
  // cap 扇面封 seam(两侧同顶点反绕序);顶点色:cap 新鲜泛白、
  // 侧面层理带(按 y),两侧同源色账。
  const body = (dirZ, len, taper) => {
    const pos = [], idx = [], col = [];
    const rings = 4;
    const ringStart = [];
    for (let k = 0; k <= rings; k++) {
      ringStart.push(pos.length / 3);
      const t = k / rings;
      const sc = 1 + (taper - 1) * t;
      const drift = .06 * Math.sin(t * 2.1 + seed);
      seam.forEach((p, i) => {
        const ang = i / N * Math.PI * 2;
        const mod = k === 0 ? 1 : 1 + .13 * fbm3(Math.cos(ang) * 2.2,
          Math.sin(ang) * 2.2, seed + dirZ * 3 + t * 2.4,
          { octaves: 2, seed: seed * 23 + 11 });
        const x = p[0] * sc * mod + drift, y = p[1] * sc * mod;
        pos.push(x, y, dirZ * len * t);
        const band = strataBand(y + .06 * x,
          { layerThickness: .42, seed });
        const base = band.hard < .34 ? [.46, .31, .21]
          : band.hard > .72 ? [.56, .48, .38] : [.40, .30, .24];
        const g = .88 + .2 * fbm3(x * 5, y * 5, dirZ * t * 3,
          { octaves: 2, seed: seed + 41 });
        col.push(...base.map(v => Math.min(v * g, 1.05)));
      });
    }
    const back = pos.length / 3; pos.push(0, 0, dirZ * len * 1.05);
    col.push(.42, .32, .25);
    // cap 内环(55% 缩放+色差)打散扇面辐条
    const capRing = pos.length / 3;
    seam.forEach((p, i) => {
      pos.push(p[0] * .55, p[1] * .55, 0);
      const g = .92 + .14 * fbm3(p[0] * 6, p[1] * 6, seed,
        { octaves: 2, seed: seed + 53 });
      col.push(.70 * g, .63 * g, .52 * g);
    });
    const capC = pos.length / 3; pos.push(0, 0, 0);
    col.push(.68, .61, .50);
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      for (let k = 0; k < rings; k++) {
        const a = ringStart[k] + i, b = ringStart[k] + j;
        const c = ringStart[k + 1] + j, d = ringStart[k + 1] + i;
        if (dirZ > 0) idx.push(a, b, c, a, c, d);
        else idx.push(a, c, b, a, d, c);
      }
      const li = ringStart[rings] + i, lj = ringStart[rings] + j;
      if (dirZ > 0) idx.push(li, lj, back);
      else idx.push(li, back, lj);
      // seam cap:石板侧朝 -Z、墙侧朝 +Z,绕序相反;cap 顶点色新鲜
      if (dirZ > 0) idx.push(i, capRing + j, j, i, capRing + i, capRing + j,
        capC, capRing + j, capRing + i);
      else idx.push(i, j, capRing + j, i, capRing + j, capRing + i,
        capC, capRing + i, capRing + j);
    }
    // seam 环顶点色改新鲜(断面 rim),两侧一致
    for (let i = 0; i < N; i++) {
      col[i * 3] = .70; col[i * 3 + 1] = .63; col[i * 3 + 2] = .52;
    }
    return { positions: pos, indices: idx, colors: col };
  };
  const slab = body(1, depth, .93);
  const wall = body(-1, wallDepth, 1.04);
  // 审计:seam 逐点偏差(构造同源应为 0)、cap 法向点积(应为 -1)
  let maxDev = 0;
  for (let i = 0; i < N; i++) {
    const s = slab.positions.slice(i * 3, i * 3 + 3);
    const t = wall.positions.slice(i * 3, i * 3 + 3);
    maxDev = Math.max(maxDev, Math.hypot(s[0] - t[0], s[1] - t[1], s[2] - t[2]));
  }
  return { seam, slab, wall, depth, wallDepth,
    audit: { seamMaxDev: maxDev, seamPoints: N,
      slabTris: slab.indices.length / 3, wallTris: wall.indices.length / 3 } };
}

// ---- 接触沉降:竖直落到地形函数上,embed 米制嵌入 ----
export function settlePiece(samples, terrainFn, o = {}) {
  const px = o.x ?? 0, pz = o.z ?? 0, embed = clamp(o.embed ?? .03, 0, 1);
  let lift = -Infinity;
  for (const s of samples)
    lift = Math.max(lift, terrainFn(px + s[0], pz + s[2]) - s[1]);
  const y = lift - embed;
  let contacts = 0, maxPen = 0;
  for (const s of samples) {
    const gap = (s[1] + y) - terrainFn(px + s[0], pz + s[2]);
    if (gap <= .012) contacts++;
    maxPen = Math.max(maxPen, -gap);
  }
  return { y, contacts, maxPenetration: maxPen,
    contactFrac: contacts / Math.max(samples.length, 1) };
}
// 盖石两点接触倾角:底面过左右支撑点(解析解,残差可测)
export function twoContactAngle({ halfSpan, leftY, rightY }) {
  const theta = Math.atan2(rightY - leftY, 2 * halfSpan);
  const predL = -Math.tan(theta) * halfSpan, predR = Math.tan(theta) * halfSpan;
  const mid = (leftY + rightY) / 2;
  return { theta, midY: mid,
    residual: Math.max(Math.abs(mid + predL - leftY),
      Math.abs(mid + predR - rightY)) };
}

// ---- fines:小于像素阈值的碎屑转覆盖记录(几何→纹理过渡) ----
export function classifyFines(pieces, metresPerPixel, o = {}) {
  const minPx = o.minPixels ?? 2.5;
  const geometry = [], fines = [];
  for (const p of pieces) {
    const d = p.diameter ?? Math.max(...(p.size || [.1]));
    if (d / Math.max(metresPerPixel, 1e-6) < minPx)
      fines.push({ x: p.x ?? 0, z: p.z ?? 0, diameter: d,
        area: Math.PI * (d / 2) ** 2, id: p.id ?? null });
    else geometry.push(p);
  }
  return { geometry, fines };
}
// 等面积方块覆盖:每粒以 sqrt(area) 方块按重叠面积摊入 texel,饱和 1
export function gravelCoverage(fines, o = {}) {
  const [ox, oz] = o.origin ?? [0, 0], [sx, sz] = o.span ?? [8, 4];
  const [rx, rz] = o.resolution ?? [256, 128];
  const grid = new Float32Array(rx * rz);
  const tw = sx / rx, th = sz / rz;
  for (const f of fines) {
    const side = Math.sqrt(f.area), half = side / 2;
    const x0 = f.x - half, x1 = f.x + half, z0 = f.z - half, z1 = f.z + half;
    const i0 = Math.max(0, Math.floor((x0 - ox) / tw));
    const i1 = Math.min(rx - 1, Math.floor((x1 - ox) / tw));
    const j0 = Math.max(0, Math.floor((z0 - oz) / th));
    const j1 = Math.min(rz - 1, Math.floor((z1 - oz) / th));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const oxl = Math.min(x1, ox + (i + 1) * tw) - Math.max(x0, ox + i * tw);
      const ozl = Math.min(z1, oz + (j + 1) * th) - Math.max(z0, oz + j * th);
      if (oxl > 0 && ozl > 0)
        grid[j * rx + i] = Math.min(1, grid[j * rx + i]
          + oxl * ozl / (tw * th));
    }
  }
  let covered = 0, sum = 0;
  for (const v of grid) { if (v > 0) covered++; sum += v; }
  return { grid, resolution: [rx, rz], coveredTexels: covered,
    meanCoverage: sum / grid.length,
    totalArea: sum * tw * th };
}

// ---- talus runout:有限动能头预算的碎块滚落(坡向转向+滚动损耗) ----
export function talusRunout(o = {}, terrainFn = () => 0) {
  const R = rng((o.seed ?? 1) * 31 + 7);
  let x = o.x ?? 0, z = o.z ?? 0;
  let head = clamp(o.head ?? 1.6, .05, 20);   // 动能头(米水头等价)
  const loss = clamp(o.rollingLoss ?? .42, .02, 2);  // 每米损耗
  const step = clamp(o.step ?? .18, .02, 1);
  const maxSteps = o.maxSteps ?? 400;
  let heading = o.heading ?? Math.PI / 2;     // 初始朝 +Z
  const path = [[x, terrainFn(x, z), z]];
  for (let i = 0; i < maxSteps && head > 0; i++) {
    const e = .25;
    const gx = (terrainFn(x + e, z) - terrainFn(x - e, z)) / (2 * e);
    const gz = (terrainFn(x, z + e) - terrainFn(x, z - e)) / (2 * e);
    const down = Math.atan2(-gz, -gx);        // 下坡方向(atan2 z,x)
    // 转向率受限:惯性不瞬间掉头;平地保持原向
    if (Math.hypot(gx, gz) > .02) {
      let d = down - heading;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      heading += clamp(d, -.5, .5) + (R() - .5) * .12;
    }
    const nx = x + Math.cos(heading) * step;
    const nz = z + Math.sin(heading) * step;
    const drop = terrainFn(x, z) - terrainFn(nx, nz);
    head += drop - loss * step;               // 下坡补头、上坡耗头
    x = nx; z = nz;
    path.push([x, terrainFn(x, z), z]);
    if (o.bounds && (Math.abs(x) > o.bounds[0] || Math.abs(z) > o.bounds[1]))
      break;
  }
  return { path, rest: [x, terrainFn(x, z), z], headLeft: Math.max(head, 0),
    runout: Math.hypot(x - (o.x ?? 0), z - (o.z ?? 0)) };
}

// ---- 审计:体积/水密/薄特征/生长面 ----
export function auditPiece(positions, indices) {
  const key = i => [0, 1, 2].map(k =>
    Math.round(positions[i * 3 + k] * 1e5)).join(',');
  const edgeCount = new Map();
  let volume = 0;
  const P = i => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]];
    const A = P(a), B = P(b), C = P(c);
    volume += (A[0] * (B[1] * C[2] - B[2] * C[1])
      - A[1] * (B[0] * C[2] - B[2] * C[0])
      + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6;
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const ku = key(u), kv = key(v);
      const ek = ku < kv ? ku + '|' + kv : kv + '|' + ku;
      edgeCount.set(ek, (edgeCount.get(ek) || 0) + 1);
    }
  }
  let openEdges = 0;
  for (const n of edgeCount.values()) if (n !== 2) openEdges++;
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3)
    for (let k = 0; k < 3; k++) {
      mn[k] = Math.min(mn[k], positions[i + k]);
      mx[k] = Math.max(mx[k], positions[i + k]);
    }
  const dims = mx.map((v, k) => v - mn[k]);
  return { tris: indices.length / 3, volume, openEdges,
    watertight: openEdges === 0, dims,
    thinRatio: Math.min(...dims) / Math.max(...dims) };
}
export function growthFaces(positions, indices, o = {}) {
  const groundY = o.groundY ?? -Infinity, minUp = o.minUp ?? .55;
  const ids = []; let area = 0;
  const P = i => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
  for (let t = 0; t < indices.length; t += 3) {
    const A = P(indices[t]), B = P(indices[t + 1]), C = P(indices[t + 2]);
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    const v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n);
    if (l < 1e-12) continue;
    const cy = (A[1] + B[1] + C[1]) / 3;
    if (n[1] / l >= minUp && cy > groundY) { ids.push(t / 3); area += l / 2; }
  }
  return { triangleIds: ids, count: ids.length, area };
}

// ---- THREE 件 ----
const LOD_DETAIL = { near: 3, mid: 2, far: 1 };  // Three.js r160: 320/180/80 三角
export function stonePieceGeometry(THREE, o = {}) {
  const plan = piecePlan(o), planes = jointPlanes(plan);
  if (o.surface?.wallProfile != null) throw new Error('stone-piece: solid stones only');
  const solid = o.surface && adaptiveSolid({
    ...o.surface, minCore: 0, radiusAt: d => radiusAt(d, plan, planes).r,
  });
  const base = solid ? null : new THREE.IcosahedronGeometry(1, LOD_DETAIL[plan.lod]);
  const bp = base?.attributes.position;
  const vertexCount = solid ? solid.points.length : bp.count;
  const pos = [], col = [], src = [], fresh = [], idx = [];
  const srcC = plan.source || [0, 0, 0];
  // 灰褐色板(旧暖棕读陶土;灰褐+暖带才读石,2026-12-18 回修)
  const baseC = [.42, .36, .30], warm = [.48, .38, .28], pale = [.60, .55, .47];
  const freshC = [.70, .63, .52], mossC = [.22, .36, .17];
  // 一遍:半径场原始点+逐点账;底面压平(boulder 落地底,治底尖悬空);
  // bbox 归一到 plan.size(深节理切割曾把实际尺寸缩到名义 64%,
  // size 契约=size 即包围盒,宿主按 size 摆放/碰撞才成立)
  const raw = [], meta = [];
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vertexCount; i++) {
    const d = solid ? new THREE.Vector3(...solid.directions[i])
      : new THREE.Vector3(bp.getX(i), bp.getY(i), bp.getZ(i)).normalize();
    const m = radiusAt([d.x, d.y, d.z], plan, planes);
    const p = solid ? solid.points[i] : [d.x * m.r, d.y * m.r, d.z * m.r];
    if (!solid && plan.kind === 'boulder') {
      const floorY = -plan.size[1] * .28;
      if (p[1] < floorY) p[1] = floorY + (p[1] - floorY) * .42;
    }
    raw.push(p); meta.push({ d, ...m });
    p.forEach((v, k) => { mn[k] = Math.min(mn[k], v); mx[k] = Math.max(mx[k], v); });
  }
  const scl = plan.size.map((v, k) => v / Math.max(mx[k] - mn[k], 1e-6));
  const ctr = mn.map((v, k) => (v + mx[k]) / 2);
  let minY = Infinity;
  for (let i = 0; i < vertexCount; i++) {
    const { d, fresh: fr, dent, planeSet } = meta[i];
    const p = raw[i].map((v, k) => (v - ctr[k]) * scl[k]);
    minY = Math.min(minY, p[1]);
    pos.push(...p); if (!solid) idx.push(i);
    const s = [srcC[0] + p[0], srcC[1] + p[1], srcC[2] + p[2]];
    src.push(...s); fresh.push(fr);
    // 层理色按 source 坐标:搬运/旋转后带纹仍是原来的带。对比拉开
    // (旧 .62 混合+近色带读陶土渐变):带选混合 .85+带内明度梯度。
    const band = strataBand(s[1] + plan.dip * s[0],
      { layerThickness: plan.layerThickness, seed: plan.seed });
    const pick = band.hard < .34 ? warm : band.hard > .72 ? pale : baseC;
    let c = baseC.map((v, k) => lerp(v, pick[k], .85) * (.90 + .18 * band.frac));
    // 逐刻面色差:同一节理面的面同色调偏移,面与面可分辨(真石各
    // 断面风化程度不同);非刻面区无偏移。hash 由 set+seed 确定。
    if (planeSet >= 0) {
      const fh = Math.sin((planeSet + 1) * 127.1 + plan.seed * 311.7) * 43758.5453;
      const ft = .88 + .24 * (fh - Math.floor(fh));
      c = c.map(v => v * ft);
    }
    const grain = .86 + .26 * fbm3(s[0] * 6, s[1] * 6, s[2] * 6,
      { octaves: 2, seed: plan.seed + 41 });
    // 腔体压暗(dent 深处)+脚土(下部朝土色):接地与凹口可读
    const cavity = 1 - clamp(dent * 2.6, 0, .45);
    const soilK = clamp((-d.y - .25) / .75, 0, 1) * .5;
    c = c.map((v, k) => lerp(v * grain * cavity,
      [.30, .24, .18][k], soilK));
    // 新鲜断面泛白,随 age 氧化回落;顶面苔随 weathering×age 生长
    const freshK = fr * (1 - plan.age) * .85;
    c = c.map((v, k) => lerp(v, freshC[k], freshK));
    const mossK = plan.weathering * plan.age
      * clamp((d.y - .35) / .6, 0, 1)
      * clamp(fbm3(s[0] * 1.4, s[1] * 1.4, s[2] * 1.4,
        { octaves: 2, seed: plan.seed + 9 }) * 1.7 + .3, 0, 1);
    c = c.map((v, k) => lerp(v, mossC[k], mossK * .75));
    col.push(...c.map(v => clamp(v, 0, 1.1)));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aSource', new THREE.Float32BufferAttribute(src, 3));
  geo.setAttribute('aFresh', new THREE.Float32BufferAttribute(fresh, 1));
  geo.setIndex(solid ? solid.indices : idx);
  base?.dispose();
  geo.computeVertexNormals();
  // groundOffset:石心到最低点的距离,宿主 position.y=groundOffset-embed
  // 即贴地(原点石心契约不变;旧盲评按 size/2 摆放致底尖悬空)
  geo.userData = { plan, planes, groundOffset: -minY };
  if (solid) {
    const audit = auditRadialSolid(raw.map((_, i) => pos.slice(3*i, 3*i+3).map(Math.fround)),
      solid.indices, {center: ctr.map((x,k) => -x*scl[k]), minCore: o.surface.minCore});
    if (!audit.pass) throw new Error('stone-piece: invalid radial surface ' + JSON.stringify(audit));
    geo.userData.surface = {...audit, budgetLimited: solid.budgetLimited, triangles: solid.indices.length/3};
  }
  return geo;
}
export function makeStonePiece(THREE, o = {}) {
  const geo = stonePieceGeometry(THREE, o);
  const plan = geo.userData.plan;
  const m = mesh(THREE, geo, stdMat(THREE, 0xffffff, .95,
    { vertexColors: true, flatShading: !o.surface && plan.transport < .55 }));
  m.name = 'stone-piece-' + plan.kind;
  m.userData.plan = plan;
  m.userData.groundOffset = geo.userData.groundOffset;
  return m;
}
export function makeMatchingBreak(THREE, o = {}) {
  const mb = matchingBreak(o);
  const mk = (body, name, shade) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',
      new THREE.Float32BufferAttribute(body.positions, 3));
    geo.setIndex(body.indices);
    if (body.colors) geo.setAttribute('color',
      new THREE.Float32BufferAttribute(body.colors, 3));
    geo.computeVertexNormals();
    const m = mesh(THREE, geo, stdMat(THREE, 0xffffff, .95,
      { flatShading: true, vertexColors: !!body.colors }));
    m.name = name; return m;
  };
  const g = new THREE.Group();
  const wall = mk(mb.wall, 'break-wall', 0x8a6a52);
  const slab = mk(mb.slab, 'break-slab', 0xb59a7e);
  slab.position.z = o.gap ?? .55;   // 拉开看 seam;gap=0 即严丝合缝
  g.add(wall, slab);
  g.userData.audit = mb.audit;
  return g;
}

// ---- 2026-12-18 全仓复查增量(GeoloJS MIT 只读源码文本,原创实现) ----
// 通道隔离随机流:形态/破裂/工具痕/剥落各走 (seed,id,channel) 哈希流,
// 增删一通道不扰动其余通道,生成顺序与分块无关。
export function channelRng(seed, id, channel) {
  let h = 2166136261 >>> 0;
  const str = `${seed}|${id}|${channel}`;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i); h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// 安全约束棱边圆化:锐边两端点受压向邻居质心移动,行程预算封顶,
// 逐入射面折叠检查(法线点积/面积比)不合格步长减半,钉死集不动。
// 治减面后钝残体变鳍片;check:翻转面=0、行程≤预算、钉死位移=0。
export function safeEdgeRound(positions, indices, o = {}) {
  const pos = Float64Array.from(positions);
  const n = pos.length / 3, budget = o.budget ?? .02;
  const pinned = o.pinned || new Set();
  const cosThresh = Math.cos((o.angleDeg ?? 55) * Math.PI / 180);
  const P = (arr, i) => [arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]];
  const facesOf = Array.from({ length: n }, () => []);
  const neigh = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < indices.length; t += 3) {
    const tri = [indices[t], indices[t + 1], indices[t + 2]];
    tri.forEach(v => facesOf[v].push(t / 3));
    for (const [u, v] of [[0, 1], [1, 2], [2, 0]]) {
      neigh[tri[u]].add(tri[v]); neigh[tri[v]].add(tri[u]);
    }
  }
  const faceNormal = (arr, f) => {
    const A = P(arr, indices[f * 3]), B = P(arr, indices[f * 3 + 1]),
      C = P(arr, indices[f * 3 + 2]);
    const u = B.map((v, k) => v - A[k]), v = C.map((x, k) => x - A[k]);
    const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...cr) || 1e-12;
    return { n: cr.map(x => x / l), area: l / 2 };
  };
  const origN = [], origA = [];
  for (let f = 0; f < indices.length / 3; f++) {
    const { n: fn, area } = faceNormal(pos, f);
    origN.push(fn); origA.push(area);
  }
  const travelled = new Float64Array(n);
  let moved = 0;
  for (let iter = 0; iter < (o.iterations ?? 6); iter++) {
    const pressure = new Float64Array(n);
    const edgeSeen = new Set();
    for (let t = 0; t < indices.length; t += 3) {
      const tri = [indices[t], indices[t + 1], indices[t + 2]];
      for (const [u, v] of [[0, 1], [1, 2], [2, 0]]) {
        const a = tri[u], b = tri[v];
        const key = Math.min(a, b) + '|' + Math.max(a, b);
        if (edgeSeen.has(key)) continue; edgeSeen.add(key);
        // 共享此边的两面法线夹角
        const shared = facesOf[a].filter(f =>
          [0, 1, 2].some(k => indices[f * 3 + k] === b));
        if (shared.length !== 2) continue;
        const d = origN[shared[0]].reduce((s, x, k) =>
          s + x * origN[shared[1]][k], 0);
        if (d < cosThresh) { pressure[a]++; pressure[b]++; }
      }
    }
    let any = false;
    for (let i = 0; i < n; i++) {
      if (!pressure[i] || pinned.has(i) || travelled[i] >= budget) continue;
      const c = [0, 0, 0];
      neigh[i].forEach(j => { const q = P(pos, j);
        c[0] += q[0]; c[1] += q[1]; c[2] += q[2]; });
      const m = Math.max(neigh[i].size, 1);
      const target = c.map(v => v / m), cur = P(pos, i);
      let step = target.map((v, k) => (v - cur[k]) * .35);
      const sl = Math.hypot(...step);
      const room = budget - travelled[i];
      if (sl > room) step = step.map(v => v * room / sl);
      for (let attempt = 0; attempt < 6; attempt++) {
        const trial = Float64Array.from(pos);
        for (let k = 0; k < 3; k++) trial[i * 3 + k] += step[k];
        let safe = true;
        for (const f of facesOf[i]) {
          const { n: fn, area } = faceNormal(trial, f);
          const d = fn.reduce((s, x, k) => s + x * origN[f][k], 0);
          if (d < .35 || area < origA[f] * .18) { safe = false; break; }
        }
        if (safe) {
          for (let k = 0; k < 3; k++) pos[i * 3 + k] += step[k];
          travelled[i] += Math.hypot(...step); moved++; any = true;
          break;
        }
        step = step.map(v => v * .5);
      }
    }
    if (!any) break;
  }
  let flips = 0, minAreaRatio = Infinity;
  for (let f = 0; f < indices.length / 3; f++) {
    const { n: fn, area } = faceNormal(pos, f);
    if (fn.reduce((s, x, k) => s + x * origN[f][k], 0) <= 0) flips++;
    if (origA[f] > 0) minAreaRatio = Math.min(minAreaRatio, area / origA[f]);
  }
  return { positions: pos, moved,
    maxTravel: Math.max(...travelled), flips, minAreaRatio };
}

// 埋面剔除:对地形高度函数保留任一顶点高于地表-clearance 或跨越
// 地表的面;全埋面剔除。原索引/顶点 id 不变,碰撞/生长仍用原网格。
export function visibleIndices(positions, indices, terrainFn, o = {}) {
  const clearance = o.clearance ?? .015, kept = [];
  let culled = 0;
  for (let t = 0; t < indices.length; t += 3) {
    let above = false;
    for (let k = 0; k < 3; k++) {
      const i = indices[t + k];
      if (positions[i * 3 + 1] >=
        terrainFn(positions[i * 3], positions[i * 3 + 2]) - clearance)
        above = true;
    }
    if (above) kept.push(indices[t], indices[t + 1], indices[t + 2]);
    else culled++;
  }
  return { indices: kept, keptTris: kept.length / 3, culledTris: culled };
}

// 质量门控节理凸包:盒 6 半空间+7 角切(随机缺一角),三平面交点
// 枚举保留未切顶点;最小间距/每面≥3 顶点门控,拒绝采样有界回退。
// 最大面加冠避大平脸,扇心 maximin 避瘦长三角。固定组合型。
export function cleavageHull(o = {}) {
  const size = o.size || [1.2, .9, 1.0], a = size.map(v => v / 2);
  for (let attempt = 0; attempt < 60; attempt++) {
    const R = channelRng((o.seed ?? 1) + attempt * 131, 'hull', 'cleavage');
    const planes = [];
    for (let ax = 0; ax < 3; ax++) for (const s of [1, -1]) {
      const n = [0, 0, 0]; n[ax] = s;
      planes.push({ n, d: a[ax] * (.86 + R() * .14) });
    }
    const missing = Math.floor(R() * 8);
    let ci = 0;
    for (const sx of [1, -1]) for (const sy of [1, -1])
      for (const sz of [1, -1]) {
        if (ci++ === missing) continue;
        const n = [sx * (.7 + R() * .6), sy * (.7 + R() * .6),
          sz * (.7 + R() * .6)];
        const l = Math.hypot(...n), nn = n.map(v => v / l);
        const support = Math.abs(nn[0]) * a[0] + Math.abs(nn[1]) * a[1]
          + Math.abs(nn[2]) * a[2];
        planes.push({ n: nn, d: support * (.62 + R() * .26) });
      }
    const verts = [], seen = new Set();
    const solve3 = (p, q, r) => {
      const [A, B, C] = [p.n, q.n, r.n];
      const det = A[0] * (B[1] * C[2] - B[2] * C[1])
        - A[1] * (B[0] * C[2] - B[2] * C[0])
        + A[2] * (B[0] * C[1] - B[1] * C[0]);
      if (Math.abs(det) < 1e-9) return null;
      const x = [p.d, q.d, r.d], out = [0, 0, 0];
      const M = [A, B, C];
      for (let col = 0; col < 3; col++) {
        const m = M.map((row, ri) =>
          row.map((v, ci2) => ci2 === col ? x[ri] : v));
        out[col] = (m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
          - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
          + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])) / det;
      }
      return out;
    };
    for (let i = 0; i < planes.length; i++)
      for (let j = i + 1; j < planes.length; j++)
        for (let k = j + 1; k < planes.length; k++) {
          const v = solve3(planes[i], planes[j], planes[k]);
          if (!v) continue;
          if (planes.some(p =>
            v[0] * p.n[0] + v[1] * p.n[1] + v[2] * p.n[2] > p.d + 1e-7))
            continue;
          const key = v.map(x => Math.round(x * 1e5)).join(',');
          if (!seen.has(key)) { seen.add(key); verts.push(v); }
        }
    let minDist = Infinity;
    for (let i = 0; i < verts.length; i++)
      for (let j = i + 1; j < verts.length; j++)
        minDist = Math.min(minDist, Math.hypot(
          verts[i][0] - verts[j][0], verts[i][1] - verts[j][1],
          verts[i][2] - verts[j][2]));
    const faces = planes.map(p => verts.map((v, i) => [v, i])
      .filter(([v]) => Math.abs(v[0] * p.n[0] + v[1] * p.n[1]
        + v[2] * p.n[2] - p.d) < 1e-6).map(([, i]) => i));
    if (verts.length < 10 || minDist < .09 * Math.min(...size)
      || faces.some(f => f.length < 3)) continue;
    // 面三角化:质心角排序+扇;最大面加冠
    const pos = verts.flat(), idx = [];
    let largest = 0, largestArea = -1;
    const faceInfo = faces.map((f, fi) => {
      const c = [0, 0, 0];
      f.forEach(i => { c[0] += verts[i][0]; c[1] += verts[i][1];
        c[2] += verts[i][2]; });
      c.forEach((_, k) => c[k] /= f.length);
      const n = planes[fi].n;
      const ref = Math.abs(n[1]) < .9 ? [0, 1, 0] : [1, 0, 0];
      const u = [n[1] * ref[2] - n[2] * ref[1],
        n[2] * ref[0] - n[0] * ref[2], n[0] * ref[1] - n[1] * ref[0]];
      const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2],
        n[0] * u[1] - n[1] * u[0]];
      const sorted = [...f].sort((p, q) => {
        const ang = i => Math.atan2(
          (verts[i][0] - c[0]) * w[0] + (verts[i][1] - c[1]) * w[1]
            + (verts[i][2] - c[2]) * w[2],
          (verts[i][0] - c[0]) * u[0] + (verts[i][1] - c[1]) * u[1]
            + (verts[i][2] - c[2]) * u[2]);
        return ang(p) - ang(q);
      });
      let area = 0;
      for (let i = 1; i < sorted.length - 1; i++) {
        const A = verts[sorted[0]], B = verts[sorted[i]],
          C = verts[sorted[i + 1]];
        area += Math.hypot(
          (B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]),
          (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]),
          (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])) / 2;
      }
      if (area > largestArea) { largestArea = area; largest = fi; }
      return { sorted, c, area };
    });
    faceInfo.forEach(({ sorted, c }, fi) => {
      if (fi === largest) {
        const crown = pos.length / 3, n = planes[fi].n;
        pos.push(c[0] + n[0] * .07 * size[1], c[1] + n[1] * .07 * size[1],
          c[2] + n[2] * .07 * size[1]);
        for (let i = 0; i < sorted.length; i++)
          idx.push(crown, sorted[(i + 1) % sorted.length], sorted[i]);
      } else {
        for (let i = 1; i < sorted.length - 1; i++)
          idx.push(sorted[0], sorted[i + 1], sorted[i]);
      }
    });
    const audit = auditPiece(pos, idx);
    if (audit.volume <= 0) { // 绕序整体翻转保朝外
      for (let t = 0; t < idx.length; t += 3)
        [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
    }
    return { positions: pos, indices: idx, planes,
      audit: auditPiece(pos, idx), minVertexDist: minDist,
      vertexCount: verts.length, attempts: attempt + 1 };
  }
  throw new Error('cleavageHull: no gated hull in 60 attempts');
}

// SDF 格形态学开运算去薄片:腐蚀(球邻域 min)后膨胀(max),探针
// 半径物理量;只去无支撑薄体,不填裂缝。blend<1 部分混合保平肩。
export function openingField(values, dims, o = {}) {
  const [nx, ny, nz] = dims, r = Math.max(1, Math.round(o.radiusCells ?? 1));
  const offs = [];
  for (let dz = -r; dz <= r; dz++) for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++)
      if (dx * dx + dy * dy + dz * dz <= r * r + .01) offs.push([dx, dy, dz]);
  const morph = (src, fn, init) => {
    const out = new Float32Array(src.length);
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        let v = init;
        for (const [dx, dy, dz] of offs) {
          const qx = x + dx, qy = y + dy, qz = z + dz;
          if (qx < 0 || qy < 0 || qz < 0 || qx >= nx || qy >= ny || qz >= nz)
            continue;
          v = fn(v, src[(qz * ny + qy) * nx + qx]);
        }
        out[(z * ny + y) * nx + x] = v;
      }
    return out;
  };
  const eroded = morph(values, Math.max, -Infinity); // SDF 内负:腐蚀=max
  const opened = morph(eroded, Math.min, Infinity); // 膨胀=min
  const blend = clamp(o.blend ?? 1, 0, 1), out = new Float32Array(values.length);
  let removed = 0;
  for (let i = 0; i < values.length; i++) {
    out[i] = values[i] * (1 - blend) + opened[i] * blend;
    if (values[i] < 0 && out[i] >= 0) removed++;
  }
  return { values: out, removedCells: removed, probeCells: r };
}

// 三材料脱落分区:marching tetrahedra 同格提取母岩外表面/脱落块
// 外表面/共享界面(同一批三角形反绕序发给两侧,seam 偏差构造为 0)。
// rockSdf<0 岩内,slabSdf<0 脱落块内(须大部在岩内)。
export function detachPartition(o = {}) {
  const res = o.res ?? 24, b = o.bounds || [[-1.6, -1, -1.2], [1.6, 1, 1.2]];
  const rockSdf = o.rockSdf || ((x, y, z) =>
    Math.max(Math.abs(y) - .85, Math.abs(z) - .9, x - .2) - .05);
  const slabSdf = o.slabSdf || ((x, y, z) =>
    Math.max(Math.abs(y - .1) - .34, Math.abs(z) - .55,
      Math.abs(x + .45) - .75));
  const dims = [res, Math.max(8, Math.round(res * .7)),
    Math.max(8, Math.round(res * .8))];
  const at = (i, j, k) => [0, 1, 2].map(ax =>
    b[0][ax] + (b[1][ax] - b[0][ax]) * [i, j, k][ax] / dims[ax]);
  const fields = { rock: new Map(), slab: new Map() };
  const sample = (name, fn, i, j, k) => {
    const key = i + ',' + j + ',' + k;
    if (!fields[name].has(key)) fields[name].set(key, fn(...at(i, j, k)));
    return fields[name].get(key);
  };
  const bodies = { parent: { pos: [], idx: [], weld: new Map() },
    slab: { pos: [], idx: [], weld: new Map() } };
  let interfaceTris = 0;
  const vert = (body, p, key) => {
    if (!body.weld.has(key)) {
      body.weld.set(key, body.pos.length / 3); body.pos.push(...p);
    }
    return body.weld.get(key);
  };
  // 四面体等值面:返回三角形点列(带边键,焊接保 seam 同源)
  const isoTris = (tet, vals) => {
    const inside = tet.map((_, i) => vals[i] < 0);
    const cnt = inside.filter(Boolean).length;
    if (cnt === 0 || cnt === 4) return [];
    const cut = (i, j) => {
      const t = vals[i] / (vals[i] - vals[j]);
      return { p: tet[i].p.map((v, k) => v + (tet[j].p[k] - v) * t),
        key: [tet[i].id, tet[j].id].sort().join('-') };
    };
    const ins = tet.map((_, i) => i).filter(i => inside[i]);
    const outs = tet.map((_, i) => i).filter(i => !inside[i]);
    if (cnt === 1) {
      const i = ins[0];
      return [[cut(i, outs[0]), cut(i, outs[1]), cut(i, outs[2])]];
    }
    if (cnt === 3) {
      const i = outs[0];
      return [[cut(i, ins[0]), cut(i, ins[2]), cut(i, ins[1])]];
    }
    const [a, bb] = ins, [c, d] = outs;
    return [[cut(a, c), cut(a, d), cut(bb, d)],
      [cut(a, c), cut(bb, d), cut(bb, c)]];
  };
  const orient = (tris, tet, vals) => tris.map(tri => {
    const ins = tet.filter((_, i) => vals[i] < 0);
    const ic = [0, 1, 2].map(k =>
      ins.reduce((s2, v) => s2 + v.p[k], 0) / Math.max(ins.length, 1));
    const tc = [0, 1, 2].map(k =>
      tri.reduce((s2, v) => s2 + v.p[k], 0) / 3);
    const u = tri[1].p.map((v, k) => v - tri[0].p[k]);
    const w = tri[2].p.map((v, k) => v - tri[0].p[k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2],
      u[0] * w[1] - u[1] * w[0]];
    const d = n.reduce((s2, v, k) => s2 + v * (tc[k] - ic[k]), 0);
    return d >= 0 ? tri : [tri[0], tri[2], tri[1]];
  });
  const emit = (body, tris, flip, fieldName) => {
    for (const tri of tris) {
      const ids = tri.map(v => vert(body, v.p, fieldName + ':' + v.key));
      if (flip) idxPush(body, ids[0], ids[2], ids[1]);
      else idxPush(body, ids[0], ids[1], ids[2]);
    }
  };
  const idxPush = (body, a, b2, c) => body.idx.push(a, b2, c);
  const TETS = [[0, 1, 3, 7], [0, 1, 5, 7], [0, 4, 5, 7],
    [0, 4, 6, 7], [0, 2, 6, 7], [0, 2, 3, 7]];
  for (let k = 0; k < dims[2]; k++) for (let j = 0; j < dims[1]; j++)
    for (let i = 0; i < dims[0]; i++) {
      const corners = [];
      for (let c = 0; c < 8; c++) {
        const ci = i + (c & 1), cj = j + ((c >> 1) & 1), ck = k + (c >> 2);
        corners.push({ p: at(ci, cj, ck), id: ci + ',' + cj + ',' + ck,
          rock: sample('rock', rockSdf, ci, cj, ck),
          slab: sample('slab', slabSdf, ci, cj, ck) });
      }
      for (const tetIdx of TETS) {
        const tet = tetIdx.map(c => corners[c]);
        const triC = tri => [0, 1, 2].map(k =>
          tri.reduce((s2, v) => s2 + v.p[k], 0) / 3);
        const rockTris = orient(isoTris(tet, tet.map(v => v.rock)),
          tet, tet.map(v => v.rock))
          .filter(tri => slabSdf(...triC(tri)) > 0);
        emit(bodies.parent, rockTris, false, 'rock');
        const slabTris = orient(isoTris(tet, tet.map(v => v.slab)),
          tet, tet.map(v => v.slab));
        const outer = slabTris.filter(tri => rockSdf(...triC(tri)) > 0);
        const iface = slabTris.filter(tri => rockSdf(...triC(tri)) <= 0);
        emit(bodies.slab, outer, false, 'slab');
        if (iface.length) {
          interfaceTris += iface.length;
          emit(bodies.slab, iface, false, 'slab');
          emit(bodies.parent, iface, true, 'slab');
        }
      }
    }
  const fix = body => {
    const a = auditPiece(body.pos, body.idx);
    if (a.volume < 0)
      for (let t = 0; t < body.idx.length; t += 3)
        [body.idx[t + 1], body.idx[t + 2]] = [body.idx[t + 2], body.idx[t + 1]];
    return { positions: body.pos, indices: body.idx,
      audit: auditPiece(body.pos, body.idx) };
  };
  return { parent: fix(bodies.parent), slab: fix(bodies.slab),
    interfaceTris, dims };
}

// 交错层理周期数据:冲刷组界截断纹层相位,通道=石英/铁/强度/导数
export function laminaData(size = 128, seed = 1) {
  const data = new Uint8ClampedArray(size * size * 4);
  const R = channelRng(seed, 'lamina', 'sets');
  const sets = Array.from({ length: 6 }, () => ({
    tilt: (R() - .5) * .5, phase: R() * 9, iron: .25 + R() * .6 }));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    const set = Math.min(5, Math.floor(v * 6));
    const sv = v * 6 - set;
    const warp = Math.sin(u * Math.PI * 2 * 2 + sets[set].phase) * .03;
    const lam = Math.sin((sv + sets[set].tilt * (u - .5) + warp) * 46
      + sets[set].phase) * .5 + .5;
    const trunc = sv < .06 ? 1 : 0;
    const i = (y * size + x) * 4;
    data[i] = 90 + lam * 130;                       // 石英
    data[i + 1] = 60 + sets[set].iron * 120 * (1 - lam) + trunc * 40; // 铁
    data[i + 2] = 70 + lam * 110;                   // 强度/浮雕
    data[i + 3] = 128 + Math.cos((sv + warp) * 46) * 90; // 垂直导数
  }
  return { data, size, sets: sets.length };
}
// 蜂窝孔隙周期数据:巢穴门控三代坑,通道=法线XY/浮雕/残存唇
export function poreData(size = 128, seed = 1) {
  const height = new Float32Array(size * size).fill(.82);
  const lip = new Float32Array(size * size);
  const R = channelRng(seed, 'pore', 'nests');
  const nests = Array.from({ length: 7 }, () => [R(), R()]);
  const splat = (cx, cy, rad, depth) => {
    const R2 = Math.ceil(rad * size);
    for (let dy = -R2; dy <= R2; dy++) for (let dx = -R2; dx <= R2; dx++) {
      const d = Math.hypot(dx, dy) / (rad * size);
      if (d > 1) continue;
      const x = ((Math.round(cx * size) + dx) % size + size) % size;
      const y = ((Math.round(cy * size) + dy) % size + size) % size;
      const i = y * size + x;
      const prof = Math.cos(d * Math.PI / 2) ** 1.6;
      height[i] = Math.min(height[i], .82 - depth * prof);
      if (d > .78 && dy < 0) lip[i] = Math.max(lip[i], (d - .78) * 4);
    }
  };
  for (const [nx, ny] of nests) {
    splat(nx, ny, .10 + R() * .05, .55);            // 一代大坑
    for (let s = 0; s < 5; s++)                     // 二代侧翼子坑
      splat(nx + (R() - .5) * .16, ny + (R() - .5) * .16,
        .035 + R() * .03, .4);
    for (let s = 0; s < 14; s++)                    // 三代针孔同巢
      splat(nx + (R() - .5) * .2, ny + (R() - .5) * .2,
        .008 + R() * .01, .3);
  }
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    const gx = height[y * size + (x + 1) % size]
      - height[y * size + (x - 1 + size) % size];
    const gy = height[((y + 1) % size) * size + x]
      - height[((y - 1 + size) % size) * size + x];
    data[i * 4] = 128 - gx * 160; data[i * 4 + 1] = 128 - gy * 160;
    data[i * 4 + 2] = height[i] * 255; data[i * 4 + 3] = lip[i] * 255;
  }
  return { data, size, nests: nests.length };
}

// ---- 复查第二批:精确接触/保护减面/节理迹线/碎石盖章/天空烘焙 ----
// 精确刻面接触:下表面三角 vs 上表面三角,候选=顶点入三角+边边交点
// (线性差最大值必在交集顶点,构造性无穿透,非采样近似)。
export function exactSettle(lowerTris, upperTris, o = {}) {
  const embed = clamp(o.embed ?? 0, 0, 1);
  const bary = (p, t) => {
    const [a, b, c] = t;
    const v0 = [b[0] - a[0], b[2] - a[2]], v1 = [c[0] - a[0], c[2] - a[2]];
    const v2 = [p[0] - a[0], p[2] - a[2]];
    const den = v0[0] * v1[1] - v1[0] * v0[1];
    if (Math.abs(den) < 1e-12) return null;
    const u = (v2[0] * v1[1] - v1[0] * v2[1]) / den;
    const v = (v0[0] * v2[1] - v2[0] * v0[1]) / den;
    if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) return null;
    return a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]);
  };
  let lift = -Infinity; const contacts = [];
  const consider = (x, z, lowerY, upperY, src) => {
    const need = upperY - lowerY;
    if (need > lift + 1e-9) { lift = need; contacts.length = 0; }
    if (Math.abs(need - lift) <= 1e-6) contacts.push({ x, z, src });
  };
  lowerTris.forEach((lt, li) => upperTris.forEach((ut, ui) => {
    for (const p of lt) { const y = bary(p, ut);
      if (y !== null) consider(p[0], p[2], p[1], y, ui); }
    for (const p of ut) { const y = bary(p, lt);
      if (y !== null) consider(p[0], p[2], y, p[1], ui); }
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const a = lt[i], b = lt[(i + 1) % 3], c = ut[j], d = ut[(j + 1) % 3];
      const r = [b[0] - a[0], b[2] - a[2]], s = [d[0] - c[0], d[2] - c[2]];
      const den = r[0] * s[1] - s[0] * r[1];
      if (Math.abs(den) < 1e-12) continue;
      const t = ((c[0] - a[0]) * s[1] - s[0] * (c[2] - a[2])) / den;
      const u = ((c[0] - a[0]) * r[1] - r[0] * (c[2] - a[2])) / den;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      consider(a[0] + r[0] * t, a[2] + r[1] * t,
        a[1] + (b[1] - a[1]) * t, c[1] + (d[1] - c[1]) * u, ui);
    }
  }));
  if (!isFinite(lift)) return { y: 0, contacts: [], maxPenetration: 0 };
  const y = lift - embed;
  let maxPen = 0;
  lowerTris.forEach(lt => upperTris.forEach(ut => {
    for (const p of lt) { const uy = bary(p, ut);
      if (uy !== null) maxPen = Math.max(maxPen, uy - (p[1] + y)); }
  }));
  const dedup = contacts.filter((c, i) => contacts.findIndex(q =>
    Math.hypot(q.x - c.x, q.z - c.z) < 1e-6) === i);
  return { y, contacts: dedup, maxPenetration: maxPen };
}

// 保护集端点减面:短边优先折到既有顶点(账本属性逐位保留),
// locked 顶点不折、邻居不折到 locked 上;翻面守卫;审计不过回退。
export function protectedDecimate(positions, indices, o = {}) {
  const target = o.targetTris ?? Math.floor(indices.length / 6);
  const locked = o.locked || new Set();
  let pos = positions.map(v => v), idx = [...indices];
  const alive = new Set(idx);
  let guard = 0;
  while (idx.length / 3 > target && guard++ < 4000) {
    const edges = new Map();
    for (let t = 0; t < idx.length; t += 3)
      for (const [u, v] of [[0, 1], [1, 2], [2, 0]]) {
        const a = idx[t + u], b = idx[t + v];
        const key = Math.min(a, b) + '|' + Math.max(a, b);
        if (!edges.has(key)) edges.set(key, [a, b]);
      }
    const sorted = [...edges.values()].sort((e1, e2) => {
      const len = e => Math.hypot(pos[e[0] * 3] - pos[e[1] * 3],
        pos[e[0] * 3 + 1] - pos[e[1] * 3 + 1],
        pos[e[0] * 3 + 2] - pos[e[1] * 3 + 2]);
      return len(e1) - len(e2);
    });
    let collapsed = false;
    for (const [a, b] of sorted) {
      if (locked.has(a) || locked.has(b)) continue;
      // link 条件:共同邻居恰为边两对顶点,否则折叠破流形
      const na = new Set(), nb = new Set(), opp = new Set();
      for (let t = 0; t < idx.length; t += 3) {
        const tri = idx.slice(t, t + 3);
        if (tri.includes(a)) tri.forEach(v => na.add(v));
        if (tri.includes(b)) tri.forEach(v => nb.add(v));
        if (tri.includes(a) && tri.includes(b))
          tri.forEach(v => { if (v !== a && v !== b) opp.add(v); });
      }
      const common = [...na].filter(v => nb.has(v) && v !== a && v !== b);
      if (common.length !== opp.size
        || common.some(v => !opp.has(v))) continue;
      const trial = [];
      for (let t = 0; t < idx.length; t += 3) {
        const tri = idx.slice(t, t + 3).map(v => v === a ? b : v);
        if (new Set(tri).size === 3) trial.push(...tri);
      }
      // 翻面守卫:受影响面法线与原法线点积>0
      let flip = false;
      const nrm = (arr, t) => {
        const A = arr.slice(t, t + 3).map(i =>
          [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]);
        const u = A[1].map((v, k) => v - A[0][k]);
        const w = A[2].map((v, k) => v - A[0][k]);
        return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2],
          u[0] * w[1] - u[1] * w[0]];
      };
      for (let t = 0; t < idx.length && !flip; t += 3) {
        if (!idx.slice(t, t + 3).includes(a)) continue;
        const mapped = idx.slice(t, t + 3).map(v => v === a ? b : v);
        if (new Set(mapped).size < 3) continue;
        const n0 = nrm(idx, t), n1 = nrm(mapped.concat(), 0);
        if (n0.reduce((s, v, k) => s + v * n1[k], 0) <= 0) flip = true;
      }
      if (flip) continue;
      idx = trial; collapsed = true; break;
    }
    if (!collapsed) break;
  }
  const audit = auditPiece(pos, idx);
  if (!audit.watertight || audit.volume <= 0)
    return { positions, indices, audit: auditPiece(positions, indices),
      fellBack: true };
  return { positions: pos, indices: idx, audit, fellBack: false };
}

// 节理迹线属性:带符号横向距离(相邻节理交替符号防伪零点)+强度,
// 窄于三角形的裂缝进着色(宿主按像素足迹积分发丝线)。
export function jointTrace(positions, planes) {
  const out = new Float32Array(positions.length / 3 * 2);
  for (let i = 0; i < positions.length / 3; i++) {
    const p = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
    let best = Infinity, sign = 1;
    planes.forEach((pl, pi) => {
      const d = p[0] * pl.n[0] + p[1] * pl.n[1] + p[2] * pl.n[2] - pl.d;
      if (Math.abs(d) < Math.abs(best)) {
        best = d; sign = pi % 2 ? -1 : 1;
      }
    });
    out[i * 2] = best * sign;
    out[i * 2 + 1] = clamp(1 - Math.abs(best) / .12, 0, 1);
  }
  return out;
}

// 碎石盖章周期数据:真实 chip 原型投影 max-height 盖章(wrap 无缝),
// 输出 albedo+normal;粒径档位由调用方分布驱动。
export function gravelStampData(o = {}) {
  const size = o.size ?? 128, count = o.count ?? 90;
  const R = channelRng(o.seed ?? 1, 'gravel', 'stamp');
  const height = new Float32Array(size * size);
  const shade = new Float32Array(size * size).fill(.55);
  for (let s = 0; s < count; s++) {
    const cx = R() * size, cy = R() * size;
    const rad = (o.minRad ?? 3) + R() * ((o.maxRad ?? 11) - (o.minRad ?? 3));
    const hgt = .35 + R() * .6, tone = .42 + R() * .4;
    const sides = 5 + Math.floor(R() * 4), rot = R() * Math.PI * 2;
    const R2 = Math.ceil(rad);
    for (let dy = -R2; dy <= R2; dy++) for (let dx = -R2; dx <= R2; dx++) {
      const ang = Math.atan2(dy, dx) - rot;
      const poly = Math.cos(Math.PI / sides)
        / Math.cos(((ang % (2 * Math.PI / sides))
          + 2 * Math.PI / sides) % (2 * Math.PI / sides) - Math.PI / sides);
      const d = Math.hypot(dx, dy) / (rad * poly);
      if (d > 1) continue;
      const x = ((Math.round(cx) + dx) % size + size) % size;
      const y = ((Math.round(cy) + dy) % size + size) % size;
      const i = y * size + x, h = hgt * (1 - d * d * .55);
      if (h > height[i]) { height[i] = h; shade[i] = tone; }
    }
  }
  const albedo = new Uint8ClampedArray(size * size * 4);
  const normal = new Uint8ClampedArray(size * size * 4);
  let covered = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    if (height[i] > .02) covered++;
    const gx = height[y * size + (x + 1) % size]
      - height[y * size + (x - 1 + size) % size];
    const gy = height[((y + 1) % size) * size + x]
      - height[((y - 1 + size) % size) * size + x];
    const v = shade[i] * (0.75 + height[i] * .45);
    albedo[i * 4] = v * 235; albedo[i * 4 + 1] = v * 215;
    albedo[i * 4 + 2] = v * 190; albedo[i * 4 + 3] = 255;
    normal[i * 4] = 128 - gx * 200; normal[i * 4 + 1] = 128 - gy * 200;
    normal[i * 4 + 2] = 235; normal[i * 4 + 3] = 255;
  }
  return { albedo, normal, size, coverage: covered / (size * size) };
}

// 世界空间天空可见性烘焙: Fibonacci 方向射线(暴力参考版,成本
// 有界声明),余弦加权+地面平面项;与 GTAO 分工:静态烘焙 vs 实时。
export function bakeSkyVisibility(positions, indices, o = {}) {
  const dirs = o.directions ?? 24, radius = o.radius ?? 3;
  const n = positions.length / 3, out = new Float32Array(n);
  const tris = [];
  for (let t = 0; t < indices.length; t += 3)
    tris.push([0, 1, 2].map(k => {
      const i = indices[t + k];
      return [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
    }));
  const rayTri = (o3, d, tri) => {
    const [a, b, c] = tri;
    const e1 = b.map((v, k) => v - a[k]), e2 = c.map((v, k) => v - a[k]);
    const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2],
      d[0] * e2[1] - d[1] * e2[0]];
    const det = e1.reduce((s, v, k) => s + v * p[k], 0);
    if (Math.abs(det) < 1e-12) return Infinity;
    const inv = 1 / det, tv = o3.map((v, k) => v - a[k]);
    const u = tv.reduce((s, v, k) => s + v * p[k], 0) * inv;
    if (u < 0 || u > 1) return Infinity;
    const q = [tv[1] * e1[2] - tv[2] * e1[1],
      tv[2] * e1[0] - tv[0] * e1[2], tv[0] * e1[1] - tv[1] * e1[0]];
    const v = d.reduce((s, x, k) => s + x * q[k], 0) * inv;
    if (v < 0 || u + v > 1) return Infinity;
    const t = e2.reduce((s, x, k) => s + x * q[k], 0) * inv;
    return t > 1e-4 ? t : Infinity;
  };
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const p = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
    let vis = 0, wsum = 0;
    for (let s = 0; s < dirs; s++) {
      const y = 1 - (s + .5) / dirs; // 上半球
      const rad = Math.sqrt(Math.max(0, 1 - y * y));
      const d = [Math.cos(ga * s) * rad, y, Math.sin(ga * s) * rad];
      let nearest = Infinity;
      for (const tri of tris) nearest = Math.min(nearest, rayTri(p, d, tri));
      const occ = nearest < radius ? 1 - nearest / radius : 0;
      vis += y * (1 - occ); wsum += y;
    }
    out[i] = clamp(vis / Math.max(wsum, 1e-9), 0, 1);
  }
  return out;
}
