// forms/factory @approx PARTIAL 工业厂房:锯齿屋顶/桁架/烟囱/管道
// 构件组装骨架(复用 forms/kit merge/M4 与 building 的构件纪律:
// 开口有进深、屋面有厚度、构件按模数重复;墙面材质叠
// systems/building-material-system,本件只给形体组装)。
// 覆盖缺口补齐(2026-12-17,spec/coverage-gaps.md §4):此前厂房
// 只有 mechanical-assets 一行尺度表与 building 民居形体,工业题
// 只能拿民居盒+烟囱冒充。本件身份四件:锯齿屋顶(斜坡面+竖直
// 高侧窗采光面交替)、外露桁架(节间模数+腹杆节奏)、锥台烟囱
// (收分+箍环+口沿)、正交管道(直管+弯头+支吊架节奏)。
// 诚实边界 PARTIAL:桁架为节间骨架近似(节点板/螺栓未做)、
// 无室内结构/设备、无锈蚀磨损场(材质层叠加)、未实渲标定/
// 未盲评。THREE 由调用方注入,纯函数核可 node 单测。
// 原点厂房地面中心,长轴 X(锯齿沿 X 重复),正立面 +Z。
import { rng, clamp, merge, M4, stdMat, mesh } from './kit.js';

export function factoryPlan(o = {}) {
  const bays = Math.round(clamp(o.bays ?? 4, 1, 24));
  const bayWidth = clamp(o.bayWidth ?? 9, 3, 30);   // m,锯齿节距模数
  return {
    bays, bayWidth,
    width: bays * bayWidth,                          // X 总宽
    depth: clamp(o.depth ?? 30, 8, 160),             // m,Z 纵深
    wallHeight: clamp(o.wallHeight ?? 7, 3, 40),     // m,檐口高
    roofRise: clamp(o.roofRise ?? 2.6, .6, 12),      // m,锯齿高差
    chimneyHeight: clamp(o.chimneyHeight ?? 34, 8, 160),
    chimneyRadius: clamp(o.chimneyRadius ?? 1.7, .4, 8),
    silo: o.silo !== false,
    pipes: o.pipes !== false,
    seed: o.seed ?? 1,
  };
}

// 锯齿屋顶剖面点列(纯函数):XY 平面自左檐口起,每节距:
// 斜坡升至脊 -> 竖直高侧窗面跌回檐口高。返回 [{x,y,kind}]。
export function sawtoothRoofPoints(plan) {
  const pts = [];
  const x0 = -plan.width / 2, y0 = plan.wallHeight;
  const slopeRun = plan.bayWidth * .82; // 斜坡水平投影占比
  for (let b = 0; b < plan.bays; b++) {
    const bx = x0 + b * plan.bayWidth;
    pts.push({ x: bx, y: y0, kind: 'eave' });
    pts.push({ x: bx + slopeRun, y: y0 + plan.roofRise, kind: 'ridge' });
    pts.push({ x: bx + plan.bayWidth, y: y0 + plan.roofRise, kind: 'clerestory-top' });
    // 下一节 eave 点即高侧窗面下口(竖直跌落段在相邻点间)
  }
  pts.push({ x: x0 + plan.width, y: y0, kind: 'eave' });
  return pts;
}

// 桁架杆件表(纯函数):跨度 span(X)、桁高 height、节间 panels。
// Pratt 式:下弦/上弦(微坡)/竖杆/斜腹杆(向跨中倾)。杆件
// {a:[x,y],b:[x,y],kind} 局部坐标,原点下弦左端。
export function trussMembers(o = {}) {
  const span = clamp(o.span ?? 24, 4, 120);
  const height = clamp(o.height ?? 2.2, .4, 12);
  const panels = Math.round(clamp(o.panels ?? 8, 2, 40));
  const members = [];
  const px = i => i / panels * span;
  const topY = i => height * (1 - .18 * Math.abs(i / panels - .5) * 2);
  for (let i = 0; i < panels; i++) {
    members.push({ a: [px(i), 0], b: [px(i + 1), 0], kind: 'bottom-chord' });
    members.push({ a: [px(i), topY(i)], b: [px(i + 1), topY(i + 1)],
      kind: 'top-chord' });
    // 斜腹杆:左半向右下、右半向左下(Pratt 受拉斜杆朝跨中)
    if (i < panels / 2)
      members.push({ a: [px(i), topY(i)], b: [px(i + 1), 0], kind: 'diagonal' });
    else
      members.push({ a: [px(i + 1), topY(i + 1)], b: [px(i), 0], kind: 'diagonal' });
  }
  for (let i = 0; i <= panels; i++)
    members.push({ a: [px(i), 0], b: [px(i), topY(i)], kind: 'vertical' });
  return { span, height, panels, members,
    panelWidth: span / panels };
}

// 烟囱剖面(纯函数):t 0 基座 -> 1 口沿,半径比:基座外扩裙边、
// 筒身线性收分、口沿微外翻。真实砖/砼烟囱收分约 1.5-2.5%。
export function chimneyRadiusRatio(t) {
  t = clamp(t, 0, 1);
  const skirt = 1 + .55 * Math.pow(Math.max(0, .06 - t) / .06, 2);
  const taper = 1 - .34 * t;
  const lip = 1 + .10 * Math.pow(Math.max(0, t - .94) / .06, 2);
  return skirt * taper * lip;
}

// 管道走向(纯函数):折线点列 -> 直管段(长度/方向)+弯头点+
// 支吊架站位(沿总长等距,模数 spacing)。正交走线由调用方保证,
// 本函数审计非正交段(工业管线沿网格走线纪律)。
export function pipeRun(points, o = {}) {
  const spacing = clamp(o.supportSpacing ?? 6, 1, 30);
  const segments = [], elbows = [];
  let total = 0, nonOrtho = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i], b = points[i + 1];
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len = Math.hypot(...d);
    const axes = d.filter(v => Math.abs(v) > 1e-9).length;
    if (axes > 1) nonOrtho++;
    segments.push({ a, b, length: len, ortho: axes <= 1 });
    total += len;
    if (i + 2 < points.length) elbows.push(points[i + 1]);
  }
  const supports = [];
  let acc = spacing / 2;
  for (const seg of segments) {
    let s = acc;
    while (s < seg.length) {
      const k = s / seg.length;
      supports.push(seg.a.map((v, c) => v + (seg.b[c] - v) * k));
      s += spacing;
    }
    acc = s - seg.length;
  }
  return { segments, elbows, supports, totalLength: total,
    nonOrthoSegments: nonOrtho };
}

export function factoryAudit(plan) {
  const slopeRun = plan.bayWidth * .82;
  const truss = trussMembers({ span: plan.depth, height: 2.2,
    panels: Math.max(4, Math.round(plan.depth / 3)) });
  return {
    bays: plan.bays,
    roofSlopeDeg: Math.atan2(plan.roofRise, slopeRun) * 180 / Math.PI,
    clerestoryRatio: (plan.bayWidth - slopeRun) / plan.bayWidth,
    chimneySlenderness: plan.chimneyHeight / (plan.chimneyRadius * 2),
    chimneyTopRatio: chimneyRadiusRatio(1) / chimneyRadiusRatio(.1),
    trussMembers: truss.members.length,
    trussPanelWidth: truss.panelWidth,
  };
}

// ---- 组装:构件按材质分表合并(压 draw call,同 building 纪律) ----
export function factory(THREE, o = {}, mats = {}) {
  const plan = factoryPlan(o);
  const R = rng(plan.seed * 613 + 29);
  const g = new THREE.Group();
  const parts = { wall: [], roof: [], glass: [], steel: [], dark: [],
    brick: [], pipe: [], trim: [] };
  const box = (list, sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0) =>
    list.push({ geo: new THREE.BoxGeometry(sx, sy, sz),
      matrix: M4(THREE, x, y, z, rx, ry, rz) });
  const tube = (list, r, a, b, seg = 10, r2 = null) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const dir = B.clone().sub(A), len = dir.length();
    const mid = A.clone().add(B).multiplyScalar(.5);
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0), dir.normalize());
    list.push({ geo: new THREE.CylinderGeometry(r2 ?? r, r, len, seg),
      matrix: new THREE.Matrix4().compose(mid, q,
        new THREE.Vector3(1, 1, 1)) });
  };
  const W = plan.width, D = plan.depth, H = plan.wallHeight;
  // 墙身 + 基座 + 柱列(节间模数:柱距=锯齿节距)
  box(parts.wall, W, H, D, 0, H / 2, 0);
  box(parts.dark, W + .5, .7, D + .5, 0, .35, 0);
  for (let b = 0; b <= plan.bays; b++) {
    const x = -W / 2 + b * plan.bayWidth;
    box(parts.trim, .55, H, .55, x, H / 2, D / 2 + .1);
    box(parts.trim, .55, H, .55, x, H / 2, -D / 2 - .1);
  }
  // 窗带:每开间横向长窗(凹进暗框+玻璃+竖棂),正/背立面
  for (const sz of [1, -1]) for (let b = 0; b < plan.bays; b++) {
    const cx = -W / 2 + (b + .5) * plan.bayWidth;
    box(parts.dark, plan.bayWidth * .78, 2.1, .18, cx, H * .62,
      sz * (D / 2 + .02));
    box(parts.glass, plan.bayWidth * .74, 1.9, .1, cx, H * .62,
      sz * (D / 2 + .08));
    for (let mIdx = -2; mIdx <= 2; mIdx++)
      box(parts.trim, .09, 1.9, .06, cx + mIdx * plan.bayWidth * .15,
        H * .62, sz * (D / 2 + .14));
  }
  // 大门(正立面中开间):卷帘门横纹
  box(parts.dark, 4.6, 4.4, .2, 0, 2.2, D / 2 + .05);
  for (let i = 0; i < 7; i++)
    box(parts.trim, 4.6, .09, .06, 0, .5 + i * .58, D / 2 + .17);
  // 锯齿屋顶:斜坡板(有厚度)+竖直高侧窗玻璃面+脊压顶
  const pts = sawtoothRoofPoints(plan);
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    if (Math.abs(dx) < 1e-9) { // 竖直高侧窗面
      box(parts.glass, .12, Math.abs(dy) * .86, D, mx, my, 0);
      box(parts.trim, .2, .16, D, mx, Math.max(a.y, b.y), 0);
    } else if (dy > 0) { // 斜坡屋面板
      box(parts.roof, len + .3, .16, D + .5, mx, my + .06, 0, 0, 0, ang);
      // 屋面肋条(压型钢板节奏)
      const ribs = Math.floor(D / 1.5);
      for (let rIdx = 0; rIdx <= ribs; rIdx++)
        box(parts.trim, len, .07, .09, mx, my + .17,
          -D / 2 + rIdx * 1.5, 0, 0, ang);
    } else { // 高侧窗顶水平段
      box(parts.roof, len + .2, .16, D + .5, mx, my + .06, 0);
    }
  }
  // 山墙端封板(锯齿剖面挤出近似:z=±D/2 两端逐节竖板)
  for (const sz of [1, -1]) for (let b = 0; b < plan.bays; b++) {
    const cx = -W / 2 + (b + .5) * plan.bayWidth;
    box(parts.wall, plan.bayWidth, plan.roofRise * .55, .24,
      cx, H + plan.roofRise * .27, sz * (D / 2 - .12));
  }
  // 桁架:沿 Z 跨度,置于每条柱列线下(檐口内侧外露近似)
  const truss = trussMembers({ span: D, height: 2.0,
    panels: Math.max(4, Math.round(D / 3)) });
  for (let b = 0; b <= plan.bays; b++) {
    const x = -W / 2 + b * plan.bayWidth;
    for (const m of truss.members) {
      const r = m.kind.includes('chord') ? .11 : .07;
      tube(parts.steel, r,
        [x, H - 2.1 + m.a[1], -D / 2 + m.a[0]],
        [x, H - 2.1 + m.b[1], -D / 2 + m.b[0]], 6);
    }
  }
  // 烟囱:分段锥台放样(剖面比)+箍环+口沿+爬梯竖轨
  const chX = W / 2 + plan.chimneyRadius * 3.2, chZ = -D * .28;
  const chSegs = 10;
  for (let i = 0; i < chSegs; i++) {
    const t0 = i / chSegs, t1 = (i + 1) / chSegs;
    const y0 = t0 * plan.chimneyHeight, y1 = t1 * plan.chimneyHeight;
    tube(parts.brick, plan.chimneyRadius * chimneyRadiusRatio(t0),
      [chX, y0, chZ], [chX, y1, chZ], 18,
      plan.chimneyRadius * chimneyRadiusRatio(t1));
  }
  for (let i = 1; i <= 4; i++) {
    const t = i / 5, y = t * plan.chimneyHeight;
    tube(parts.dark, plan.chimneyRadius * chimneyRadiusRatio(t) + .07,
      [chX, y - .14, chZ], [chX, y + .14, chZ], 18);
  }
  tube(parts.dark, plan.chimneyRadius * chimneyRadiusRatio(1) * .92,
    [chX, plan.chimneyHeight - .3, chZ],
    [chX, plan.chimneyHeight + .05, chZ], 18); // 口内暗芯
  // 管道:沿背立面正交走线 + 下弯入墙 + 支吊架
  if (plan.pipes) {
    const py = H * .82, pz = -D / 2 - 1.6;
    const run = pipeRun([
      [-W / 2 - 3, py, pz], [W / 2 + 2, py, pz],
      [W / 2 + 2, py, chZ], [chX - plan.chimneyRadius - .4, py, chZ],
    ], { supportSpacing: 6 });
    for (const seg of run.segments)
      tube(parts.pipe, .34, seg.a, seg.b, 12);
    for (const e of run.elbows)
      parts.pipe.push({ geo: new THREE.SphereGeometry(.42, 12, 9),
        matrix: M4(THREE, e[0], e[1], e[2]) });
    for (const s of run.supports)
      tube(parts.steel, .06, [s[0], 0, s[2]], [s[0], s[1] - .3, s[2]], 6);
    // 第二根细管平行伴行
    const run2 = pipeRun([[-W / 2 - 3, py - .95, pz],
      [W / 2 + 2, py - .95, pz]], { supportSpacing: 6 });
    for (const seg of run2.segments)
      tube(parts.pipe, .2, seg.a, seg.b, 10);
  }
  // 筒仓(可选):圆筒+锥顶+环箍,置于侧翼
  if (plan.silo) {
    const sx = -W / 2 - 5.2, sz = D * .22, sr = 2.6, sh = H + 4.5;
    tube(parts.trim, sr, [sx, 0, sz], [sx, sh, sz], 20);
    parts.roof.push({ geo: new THREE.ConeGeometry(sr * 1.08, 2.0, 20),
      matrix: M4(THREE, sx, sh + 1.0, sz) });
    for (let i = 1; i <= 3; i++)
      tube(parts.dark, sr + .06, [sx, sh * i / 4 - .1, sz],
        [sx, sh * i / 4 + .1, sz], 20);
  }
  const matOf = {
    wall: mats.wall ?? stdMat(THREE, o.wallColor ?? 0xb9b0a0, .88),
    roof: mats.roof ?? stdMat(THREE, o.roofColor ?? 0x6d7a80, .62),
    glass: mats.glass ?? stdMat(THREE, 0x2c3e46, .24),
    steel: mats.steel ?? stdMat(THREE, 0x5a646c, .48),
    dark: mats.dark ?? stdMat(THREE, 0x3a3f44, .8),
    brick: mats.brick ?? stdMat(THREE, o.chimneyColor ?? 0x9a5a44, .9),
    pipe: mats.pipe ?? stdMat(THREE, 0x8b959c, .42),
    trim: mats.trim ?? stdMat(THREE, 0xd8d2c4, .8),
  };
  for (const [name, list] of Object.entries(parts)) {
    if (!list.length) continue;
    const m = mesh(THREE, merge(THREE, list), matOf[name]);
    m.name = `factory-${name}`;
    g.add(m);
  }
  g.userData.plan = plan;
  g.userData.audit = () => factoryAudit(plan);
  return g;
}

// 命名规范别名(2026-12-17):新代码用 makeX,旧名保留兼容。
export { factory as makeFactory };
