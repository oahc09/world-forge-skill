// tech-detail-system.js @approx — 高密度科技细节生成件(spec/tech-detail.md 落地)。
// 病灶: 科技题材大面平涂(绿塑料板/黑面板)或小件乱撒(走线涂鸦/假字/
// 面条线/塑料栅栏)。机制: 五条因果链(电气/热/机械/信息/服役)同时可读 +
// 密度预算先行(像素下限/纹素密度/Micro覆盖率配额, spec §2)。
// 关键纪律: 同一份布局数据驱动贴图与几何——走线折线表同时生成板面贴图
// 与审计(角度/连通/keepout), 引脚表同时生成实例化引脚与焊盘, 刻字表
// 同时生成面板贴图与对齐审计。贴图经绘制命令表(cmds)双渲染: 浏览器
// canvas(真字) / node 光栅器(5x7点阵字, 可单测像素统计), 命令表是唯一事实源。
// 布线器为视觉级八方向A*(网格+keepout障碍+占用惩罚), 拓扑可信非EDA,
// 声明 @approx。THREE 由调用方注入, 纯函数核不依赖 DOM, node 可测
// (tests/tech-detail.test.mjs)。诚实边界: 线宽/字高按像素下限夸张
// (artistic, 见 densityPlan), 非真实电气尺寸; 真实 GPU 帧时间 UNVERIFIED。

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
export const seededRng = seed => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967295;
  };
};

// ---- §2 密度预算纯函数核 ----
// pxPerMeter: 目标平面每米像素数(透视恒等式, derived)
export const pxPerMeter = ({ screenH = 1080, fovDeg = 40, dist = 0.6 } = {}) =>
  screenH / (2 * Math.max(dist, 0.01) * Math.tan(fovDeg * Math.PI / 360));
export const featurePx = (sizeM, cam) => sizeM * pxPerMeter(cam);
// 可辨下限2px/读形下限3px(spec §2.1); 低于下限的特征不生成, 改密度替代
export const minFeatureM = (cam, px = 3) => px / pxPerMeter(cam);
// 纹素密度须≥pxPerMeter, 贴图边长向上取2的幂(spec §2.2)
export function texSizeFor(surfaceM, cam, cap = 2048) {
  let s = 128;
  while (s < surfaceM * pxPerMeter(cam) && s < cap) s *= 2;
  return s;
}
// 密度计划: 机位→档位/贴图/视觉线宽夸张量。真实0.15mm信号线在0.6m外
// 仅0.37px不可见, 视觉线宽=max(真实, 2.2px折算), 夸张倍数显式返回声明。
export function densityPlan({ screenH = 1080, fovDeg = 40, dist = 0.6,
  surfaceW = 0.24, realTraceM = 0.00015 } = {}) {
  const cam = { screenH, fovDeg, dist }, ppm = pxPerMeter(cam);
  const traceM = Math.max(realTraceM, 2.2 / ppm);
  const tier = traceM <= realTraceM * 2.2 ? 'hero' : traceM <= realTraceM * 6 ? 'mid' : 'far';
  return { pxPerMeter: Math.round(ppm), texSize: texSizeFor(surfaceW, cam),
    tier, traceM, exaggeration: +(traceM / realTraceM).toFixed(2),
    minFeatureM: minFeatureM(cam), glyphM: Math.max(0.0015, 7 / ppm) };
}
// 密度审计(spec §2.5/§11.1): 缺指标记 PARTIAL 不缩分母
export function densityAudit({ microCoverage, innerOuterRatio, featurePxMin,
  texelRatio, drawCalls } = {}) {
  const rows = [], miss = [];
  const chk = (name, v, pass, warn) => {
    if (v == null) { miss.push(name); return; }
    rows.push({ name, value: v, verdict: pass(v) ? 'PASS' : warn && warn(v) ? 'WARN' : 'FAIL' });
  };
  chk('microCoverage', microCoverage, v => v >= 0.15 && v <= 0.35, v => v >= 0.08 && v <= 0.5);
  chk('innerOuterRatio', innerOuterRatio, v => v >= 1.8, v => v >= 1.3);
  chk('featurePxMin', featurePxMin, v => v >= 2, v => v >= 1.5);
  chk('texelRatio', texelRatio, v => v >= 1, v => v >= 0.7);
  chk('drawCalls', drawCalls, v => v <= 40, v => v <= 80);
  const verdict = rows.some(r => r.verdict === 'FAIL') ? 'FAIL'
    : miss.length ? 'PARTIAL' : rows.some(r => r.verdict === 'WARN') ? 'WARN' : 'PASS';
  return { rows, missing: miss, verdict };
}

// ---- §4 封装引脚表: 节距恒定, 边长决定脚数 ----
// 坐标: 芯片中心原点, x右 y下(板面坐标), 返回引脚中心[{x,y,side}]
export function chipPins(kind, w, h, pitch = 0.0008) {
  const pins = [];
  const along = (len, p) => Math.max(2, Math.floor((len - p) / p) + 1);
  if (kind === 'qfp' || kind === 'qfn') {
    const nx = along(w, pitch), ny = along(h, pitch);
    for (let i = 0; i < nx; i++) { const x = -w / 2 + pitch / 2 + i * (w - pitch) / Math.max(1, nx - 1);
      pins.push({ x, y: -h / 2 - pitch * 0.55, side: 'n' }, { x, y: h / 2 + pitch * 0.55, side: 's' }); }
    for (let i = 0; i < ny; i++) { const y = -h / 2 + pitch / 2 + i * (h - pitch) / Math.max(1, ny - 1);
      pins.push({ x: -w / 2 - pitch * 0.55, y, side: 'w' }, { x: w / 2 + pitch * 0.55, y, side: 'e' }); }
  } else if (kind === 'soic' || kind === 'dip') {
    const n = along(w, pitch);
    for (let i = 0; i < n; i++) { const x = -w / 2 + pitch / 2 + i * (w - pitch) / Math.max(1, n - 1);
      pins.push({ x, y: -h / 2 - pitch * 0.55, side: 'n' }, { x, y: h / 2 + pitch * 0.55, side: 's' }); }
  } // bga: 底部阵列不可见, 返回空(扇出过孔密度宣告主控, spec §4)
  return pins;
}

// ---- §3 PCB 布局: Macro骨架→Meso器件→八方向布线→丝印 ----
// 板面坐标: x∈[-w/2,w/2], y∈[-h/2,h/2] y向下(贴图行序), 单位米。
export function pcbLayout({ w = 0.24, h = 0.16, seed = 7, netCount = 110,
  traceM = 0.0009 } = {}) {
  const rnd = seededRng(seed);
  const chips = [
    { kind: 'bga', x: -0.028, y: -0.012, w: 0.034, h: 0.034, hgt: 0.0022, label: 'U1', top: ['WF-9000', 'SOC 2416'] },
    { kind: 'qfp', x: 0.045, y: -0.032, w: 0.02, h: 0.02, hgt: 0.0016, label: 'U2', top: ['DRV-88'] },
    { kind: 'qfp', x: 0.048, y: 0.03, w: 0.016, h: 0.016, hgt: 0.0016, label: 'U3', top: ['IO-CTRL'] },
    { kind: 'soic', x: -0.075, y: 0.038, w: 0.016, h: 0.006, hgt: 0.0018, label: 'U4', top: ['AMP'] },
    { kind: 'soic', x: -0.075, y: -0.045, w: 0.016, h: 0.006, hgt: 0.0018, label: 'U5', top: ['PWR'] },
    { kind: 'qfn', x: 0.005, y: 0.045, w: 0.01, h: 0.01, hgt: 0.0012, label: 'U6', top: ['RF'] },
    { kind: 'qfn', x: -0.088, y: -0.005, w: 0.008, h: 0.008, hgt: 0.0012, label: 'U7', top: ['CLK'] },
  ];
  for (const c of chips) c.pins = chipPins(c.kind, c.w, c.h, c.kind === 'soic' ? 0.0016 : 0.0011)
    .map(p => ({ x: c.x + p.x, y: c.y + p.y, side: p.side }));
  // 电解电容群(电源路径, 左下) + 电感 + 晶振
  const caps = [];
  for (let i = 0; i < 6; i++) caps.push({ x: -0.1 + (i % 3) * 0.016, y: 0.055 + Math.floor(i / 3) * 0.017,
    r: 0.0045 + rnd() * 0.0015, hgt: 0.011 + rnd() * 0.004, label: 'C' + (i + 1) });
  const inductors = [{ x: -0.052, y: 0.058, w: 0.011, h: 0.011, hgt: 0.006, label: 'L1' },
                     { x: -0.036, y: 0.058, w: 0.009, h: 0.009, hgt: 0.005, label: 'L2' }];
  const crystal = { x: -0.058, y: -0.038, w: 0.01, h: 0.006, hgt: 0.002, label: 'Y1' };
  // 贴片阻容: 芯片周围成群, 朝向横/竖两组为限(spec §4)
  const passives = [];
  let pi = 0;
  for (const c of chips) {
    const n = c.kind === 'bga' ? 26 : 12;
    for (let i = 0; i < n; i++) {
      const side = Math.floor(rnd() * 4), t = rnd() - 0.5, off = 0.004 + rnd() * 0.007;
      const x = side < 2 ? c.x + t * c.w * 1.5 : c.x + (side === 2 ? -1 : 1) * (c.w / 2 + off);
      const y = side < 2 ? c.y + (side === 0 ? -1 : 1) * (c.h / 2 + off) : c.y + t * c.h * 1.5;
      if (Math.abs(x) > w / 2 - 0.006 || Math.abs(y) > h / 2 - 0.006) continue;
      passives.push({ x, y, rot: rnd() < 0.5 ? 0 : Math.PI / 2, label: (pi % 2 ? 'C' : 'R') + (10 + pi), pi: pi++ });
    }
  }
  // 接口件(板右缘, 与面板开孔对齐语义) + 排针(上缘 2.54模数)
  const connectors = [
    { kind: 'usb', x: w / 2 - 0.008, y: -0.045, w: 0.014, h: 0.016, hgt: 0.007, label: 'J1' },
    { kind: 'eth', x: w / 2 - 0.009, y: 0.005, w: 0.016, h: 0.02, hgt: 0.013, label: 'J2' },
    { kind: 'pwr', x: w / 2 - 0.007, y: 0.055, w: 0.012, h: 0.014, hgt: 0.01, label: 'J3' },
  ];
  const header = { x: -0.02, y: -h / 2 + 0.006, n: 16, pitch: 0.00254, label: 'J4' };
  const keepouts = [...chips, ...connectors, ...inductors, crystal].map(c =>
    ({ x0: c.x - c.w / 2 - 0.0015, x1: c.x + c.w / 2 + 0.0015, y0: c.y - c.h / 2 - 0.0015, y1: c.y + c.h / 2 + 0.0015 }));
  for (const c of caps) keepouts.push({ x0: c.x - c.r - 0.001, x1: c.x + c.r + 0.001, y0: c.y - c.r - 0.001, y1: c.y + c.r + 0.001 });
  // 焊盘池: 引脚+贴片两端+排针+接口脚
  const pads = [];
  for (const c of chips) for (const p of c.pins) pads.push({ x: p.x, y: p.y, r: 0.0007 });
  for (const p of passives) { const d = 0.0016, dx = Math.cos(p.rot) * d, dy = Math.sin(p.rot) * d;
    pads.push({ x: p.x - dx, y: p.y - dy, r: 0.0006 }, { x: p.x + dx, y: p.y + dy, r: 0.0006 }); }
  for (let i = 0; i < header.n; i++) pads.push({ x: header.x + (i - header.n / 2) * header.pitch, y: header.y, r: 0.0008 });
  for (const c of connectors) for (let i = 0; i < 6; i++)
    pads.push({ x: c.x - c.w / 2 - 0.002, y: c.y - c.h / 2 + (i + 0.5) * c.h / 6, r: 0.0007 });
  // 八方向A*布线: 网格节距=间距模数, keepout障碍, 已布占用惩罚保间距
  const pitch = 0.0022, gw = Math.floor(w / pitch), gh = Math.floor(h / pitch);
  const cell = (x, y) => [clamp(Math.round((x + w / 2) / pitch), 0, gw - 1), clamp(Math.round((y + h / 2) / pitch), 0, gh - 1)];
  const blocked = new Uint8Array(gw * gh), used = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const x = -w / 2 + gx * pitch, y = -h / 2 + gy * pitch;
    if (keepouts.some(k => x > k.x0 && x < k.x1 && y > k.y0 && y < k.y1)) blocked[gy * gw + gx] = 1;
  }
  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  function route(a, b) {
    const [ax, ay] = cell(a.x, a.y), [bx, by] = cell(b.x, b.y);
    const open = [[0, ax, ay]], came = new Map(), gScore = new Map([[ay * gw + ax, 0]]);
    const heur = (x, y) => Math.hypot(x - bx, y - by);
    const push = e => { open.push(e); let i = open.length - 1;
      while (i > 0) { const par = (i - 1) >> 1; if (open[par][0] <= open[i][0]) break;
        [open[par], open[i]] = [open[i], open[par]]; i = par; } };
    const pop = () => { const top = open[0], last = open.pop();
      if (open.length) { open[0] = last; let i = 0;
        for (;;) { const l = 2 * i + 1, r = l + 1; let m = i;
          if (l < open.length && open[l][0] < open[m][0]) m = l;
          if (r < open.length && open[r][0] < open[m][0]) m = r;
          if (m === i) break; [open[m], open[i]] = [open[i], open[m]]; i = m; } }
      return top; };
    let guard = 0;
    while (open.length && guard++ < 20000) {
      const [, cx, cy] = pop();
      if (cx === bx && cy === by) {
        const pts = []; let cur = cy * gw + cx;
        while (cur != null) { pts.push([-w / 2 + (cur % gw) * pitch, -h / 2 + Math.floor(cur / gw) * pitch]); cur = came.get(cur); }
        return pts.reverse();
      }
      const cg = gScore.get(cy * gw + cx);
      for (const [dx, dy, cost] of DIRS) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const ni = ny * gw + nx;
        if (blocked[ni] && !(nx === bx && ny === by)) continue;
        const ng = cg + cost + (used[ni] ? 6 : 0);
        if (ng < (gScore.get(ni) ?? 1e9)) { gScore.set(ni, ng); came.set(ni, cy * gw + cx); push([ng + heur(nx, ny), nx, ny]); }
      }
    }
    return null;
  }
  const simplify = pts => pts.filter((p, i) => {
    if (i === 0 || i === pts.length - 1) return true;
    const [ax, ay] = pts[i - 1], [bx, by] = p, [cx, cy] = pts[i + 1];
    return Math.abs((bx - ax) * (cy - by) - (by - ay) * (cx - bx)) > 1e-9;
  });
  const traces = [], vias = [];
  const freePads = pads.filter(p => !keepouts.some(k => p.x > k.x0 && p.x < k.x1 && p.y > k.y0 && p.y < k.y1));
  for (let n = 0; n < netCount; n++) {
    const a = freePads[Math.floor(rnd() * freePads.length)];
    // 目标: 邻近焊盘(总线/局部网)或随机过孔点(换层事件)
    let b;
    if (rnd() < 0.72) {
      const near = freePads.filter(p => { const d = Math.hypot(p.x - a.x, p.y - a.y); return d > 0.012 && d < 0.09; });
      if (!near.length) continue;
      b = near[Math.floor(rnd() * near.length)];
    } else {
      b = { x: (rnd() - 0.5) * (w - 0.02), y: (rnd() - 0.5) * (h - 0.02), via: true };
      if (keepouts.some(k => b.x > k.x0 && b.x < k.x1 && b.y > k.y0 && b.y < k.y1)) continue;
    }
    const raw = route(a, b);
    if (!raw || raw.length < 3) continue;
    // 端点肘弯接入网格: 焊盘→网格点只走轴向, 保角度纪律(spec §3.1)
    const pts = simplify([[a.x, a.y], [raw[0][0], a.y], ...raw,
      [b.x, raw[raw.length - 1][1]], [b.x, b.y]]);
    for (const [x, y] of raw) { const [gx, gy] = cell(x, y); used[gy * gw + gx] = 1; }
    traces.push({ pts, width: traceM, net: 'sig' });
    if (b.via) vias.push({ x: b.x, y: b.y });
  }
  // 电源粗线: 接口J3→电容群→主控旁(spec §3 线宽分级, 粗细有理由)
  const pwrPath = [[w / 2 - 0.016, 0.055], [0.07, 0.055], [0.055, 0.07], [-0.04, 0.07], [-0.055, 0.055]];  // 全段0/45°
  traces.push({ pts: pwrPath, width: traceM * 3.2, net: 'pwr' });
  traces.push({ pts: pwrPath.map(([x, y]) => [x, y + 0.004]), width: traceM * 2.4, net: 'gnd' });
  // 总线束: 主控→U2 等间距平行束(spec §3.4 数据总线签名)
  for (let i = 0; i < 8; i++) {
    const y0 = -0.026 + i * 0.0024;
    traces.push({ pts: [[-0.008, y0], [0.012, y0], [0.024, y0 - 0.012], [0.033, y0 - 0.012]], width: traceM, net: 'bus' });
  }
  // BGA扇出过孔环(密度宣告主控) + 板边缝合过孔
  const u1 = chips[0];
  for (let i = 0; i < 44; i++) { const a = i / 44 * Math.PI * 2, r = 0.021 + (i % 2) * 0.0035;
    vias.push({ x: u1.x + Math.cos(a) * r, y: u1.y + Math.sin(a) * r * 0.92 }); }
  for (let x = -w / 2 + 0.008; x < w / 2 - 0.004; x += 0.014) { vias.push({ x, y: -h / 2 + 0.004 }, { x, y: h / 2 - 0.004 }); }
  // 丝印: 位号与器件一一对应+框线+板名/版本(信息链)
  const silk = [];
  for (const c of [...chips, ...connectors, ...inductors, crystal])
    silk.push({ x: c.x - c.w / 2, y: c.y - c.h / 2 - 0.0032, text: c.label, size: 0.0028, align: 'left' });
  for (const c of caps) silk.push({ x: c.x - c.r, y: c.y - c.r - 0.003, text: c.label, size: 0.0024, align: 'left' });
  silk.push({ x: -w / 2 + 0.006, y: h / 2 - 0.007, text: 'WF-CTRL REV C', size: 0.0034, align: 'left' });
  silk.push({ x: w / 2 - 0.006, y: -h / 2 + 0.009, text: 'J1 USB  J2 ETH  J3 PWR', size: 0.0026, align: 'right' });
  const screws = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) =>
    ({ x: sx * (w / 2 - 0.006), y: sy * (h / 2 - 0.006), r: 0.0022 }));
  return { w, h, chips, caps, inductors, crystal, passives, connectors, header,
    keepouts, pads, traces, vias, silk, screws, traceM };
}
// 布线审计(spec §11.2): 角度纪律/连通/keepout穿越/Micro覆盖率
export function auditTraces(layout) {
  const { traces, pads, vias, keepouts, w, h } = layout;
  let angleBad = 0, segs = 0, cross = 0, len = 0, area = 0;
  const segRect = (a, b, k) => { // 线段与矩形内部相交(采样判, 视觉级)
    for (let t = 0.05; t < 1; t += 0.05) { const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
      if (x > k.x0 + 0.0008 && x < k.x1 - 0.0008 && y > k.y0 + 0.0008 && y < k.y1 - 0.0008) return true; }
    return false;
  };
  for (const tr of traces) for (let i = 0; i + 1 < tr.pts.length; i++) {
    const a = tr.pts[i], b = tr.pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1];
    const L = Math.hypot(dx, dy); if (L < 1e-6) continue;
    segs++; len += L; area += L * tr.width;
    const ang = Math.atan2(Math.abs(dy), Math.abs(dx)) * 180 / Math.PI;
    if (![0, 45, 90].some(t => Math.abs(ang - t) < 6)) angleBad++;
    if (tr.net === 'sig' && keepouts.some(k => segRect(a, b, k))) cross++;
  }
  const ends = traces.flatMap(t => [t.pts[0], t.pts[t.pts.length - 1]]);
  const anchored = ends.filter(([x, y]) =>
    pads.some(p => Math.hypot(p.x - x, p.y - y) < 0.0035) ||
    vias.some(v => Math.hypot(v.x - x, v.y - y) < 0.0035) ||
    Math.abs(x) > w / 2 - 0.02).length;
  const padArea = pads.length * Math.PI * 0.0007 ** 2 + vias.length * Math.PI * 0.0006 ** 2;
  return { traces: traces.length, segs, totalLenM: +len.toFixed(3),
    angleBad, keepoutCross: cross, anchoredRatio: +(anchored / Math.max(1, ends.length)).toFixed(3),
    microCoverage: +((area + padArea) / (w * h)).toFixed(3),
    widths: [...new Set(traces.map(t => +t.width.toFixed(5)))].sort((a, b) => a - b) };
}

// ---- §7 散热鳍片: 鳍效率与节距下限 ----
// eta=tanh(mL)/(mL), m=sqrt(hP/(kAc)) (derived 经典传热学, spec §7)
export function finEfficiency({ hConv = 12, k = 180, thick = 0.0012, height = 0.02, width = 0.05 } = {}) {
  const P = 2 * (width + thick), Ac = width * thick;
  const m = Math.sqrt(hConv * P / (k * Ac));
  return +(Math.tanh(m * height) / (m * height)).toFixed(3);
}
export function heatsinkLayout({ w = 0.07, d = 0.05, baseH = 0.004, finH = 0.02,
  finThick = 0.0012, pitch = 0.0042, forced = true } = {}) {
  const thermalMinGap = forced ? 0.0015 : 0.004;   // 边界层下限量级(tuned)
  const gap = pitch - finThick;
  const n = Math.max(2, Math.floor((w - finThick) / pitch) + 1);
  const fins = Array.from({ length: n }, (_, i) =>
    ({ x: -w / 2 + finThick / 2 + i * (w - finThick) / (n - 1), thick: finThick, h: finH, d }));
  return { w, d, baseH, finH, finThick, pitch, gap, fins,
    aspect: +(finH / finThick).toFixed(1), efficiency: finEfficiency({ thick: finThick, height: finH, width: d }),
    areaGain: +((n * 2 * finH * d) / (w * d)).toFixed(2),
    gapOk: gap >= thermalMinGap, aspectOk: finH / finThick <= 20 };
}

// ---- §6 线缆: 悬链近似垂度 + 弯曲半径审计 ----
// from/to=[x,y,z]; 垂度=sagRatio*跨距(spec §6.2 3-12%); 中点下沉抛物线
export function cableCurve({ from = [0, 0, 0], to = [0.3, 0, 0], sagRatio = 0.07,
  lift = 0, segments = 40 } = {}) {
  const span = Math.hypot(to[0] - from[0], to[2] - from[2]);
  const sag = span * sagRatio, pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments, bell = 4 * t * (1 - t);        // 抛物线包络
    pts.push([from[0] + (to[0] - from[0]) * t,
              from[1] + (to[1] - from[1]) * t - sag * bell + lift * bell,
              from[2] + (to[2] - from[2]) * t]);
  }
  return { pts, span, sag };
}
// 逐点曲率半径(三点外接圆); 返回最小值, 审计 R>=k*D(spec §6.1)
export function minBendRadius(pts) {
  let min = Infinity;
  for (let i = 1; i + 1 < pts.length; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]];
    const ab = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const bc = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]);
    const ca = Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const area2 = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    if (area2 > 1e-12) min = Math.min(min, ab * bc * ca / (2 * area2));
  }
  return min;
}
export const cableAudit = ({ pts, diameter = 0.004, k = 6 } = {}) => {
  const R = minBendRadius(pts);
  return { minRadius: +R.toFixed(4), required: +(k * diameter).toFixed(4), pass: R >= k * diameter };
};

// ---- §5 面板布局: 刻字对齐网格/刻度/螺丝/通风孔 ----
// 坐标: x∈[-w/2,w/2], y∈[-h/2,h/2] y向下; 控件与标签共享中心线
export function panelLayout({ w = 0.34, h = 0.15, title = 'WF-9000', sub = 'CONTROL UNIT' } = {}) {
  const knobs = [-0.105, -0.045].map((x, i) => ({ x, y: 0.008, r: 0.016, label: i ? 'GAIN' : 'LEVEL', ticks: 11 }));
  const switches = [0.012, 0.048].map((x, i) => ({ x, y: 0.008, label: i ? 'MODE' : 'POWER' }));
  const leds = [0.088, 0.112, 0.136].map((x, i) =>
    ({ x, y: -0.028, r: 0.0032, label: ['RUN', 'WARN', 'LINK'][i], color: [0x2eff7a, 0xffb02e, 0x35c8ff][i] }));
  const labels = [
    { x: -w / 2 + 0.014, y: -h / 2 + 0.02, text: title, size: 0.011, align: 'left', tier: 1 },
    { x: -w / 2 + 0.014, y: -h / 2 + 0.033, text: sub, size: 0.0055, align: 'left', tier: 2 },
    { x: w / 2 - 0.014, y: -h / 2 + 0.02, text: 'SN 2416-008', size: 0.0045, align: 'right', tier: 3 },
    { x: w / 2 - 0.014, y: h / 2 - 0.012, text: 'DC 24V 2.5A', size: 0.0045, align: 'right', tier: 3 },
    { x: -w / 2 + 0.014, y: h / 2 - 0.012, text: 'CAUTION HOT SURFACE', size: 0.004, align: 'left', tier: 3 },
  ];
  for (const k of knobs) labels.push({ x: k.x, y: k.y + k.r + 0.013, text: k.label, size: 0.005, align: 'center', tier: 2 });
  for (const s of switches) labels.push({ x: s.x, y: s.y + 0.026, text: s.label, size: 0.005, align: 'center', tier: 2 },
    { x: s.x, y: s.y - 0.02, text: 'I', size: 0.004, align: 'center', tier: 3 },
    { x: s.x, y: s.y + 0.019, text: 'O', size: 0.004, align: 'center', tier: 3 });
  for (const l of leds) labels.push({ x: l.x, y: l.y + 0.011, text: l.label, size: 0.0038, align: 'center', tier: 3 });
  const vents = [];
  for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++)
    vents.push({ x: 0.075 + i * 0.0095, y: 0.028 + r * 0.009, w: 0.006, h: 0.003 });
  const screws = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) =>
    ({ x: sx * (w / 2 - 0.009), y: sy * (h / 2 - 0.009), r: 0.0032 }));
  return { w, h, knobs, switches, leds, labels, vents, screws };
}
export function auditPanel(layout) {
  const { labels, knobs, switches, leds } = layout;
  const tiers = [...new Set(labels.map(l => l.size))].sort((a, b) => b - a);
  const aligned = [...knobs, ...switches, ...leds].every(c =>
    labels.some(l => l.align === 'center' && Math.abs(l.x - c.x) < 1e-9));
  return { labelCount: labels.length, tierCount: tiers.length,
    tierRatio: +(tiers[0] / tiers[tiers.length - 1]).toFixed(2), labelsAligned: aligned };
}

// ---- 绘制命令表: 布局→cmds(唯一事实源)→canvas/光栅双渲染 ----
// cmds 坐标为贴图像素, 由调用方按 texSize 缩放; op: rect/line/circle/text/ring
export function pcbDrawCmds(layout, S = 1024) {
  const { w, h } = layout, sx = S / w, sy = S * (h / w) / h;
  const X = x => (x + w / 2) * sx, Y = y => (y + h / 2) * sy;
  const cmds = [{ op: 'rect', x: 0, y: 0, w: S, h: S * h / w, fill: '#0a5c36' }];
  // 铺铜网格纹(地平面 hatch, 低对比密度底)
  for (let x = 0; x < S; x += 14) cmds.push({ op: 'line', pts: [[x, 0], [x, S * h / w]], width: 1, stroke: 'rgba(255,255,255,0.045)' });
  for (const tr of layout.traces) cmds.push({ op: 'line',
    pts: tr.pts.map(([x, y]) => [X(x), Y(y)]),
    width: Math.max(1.6, tr.width * sx), stroke: tr.net === 'pwr' ? '#d9a84e' : tr.net === 'gnd' ? '#0e7a46' : '#128a4c' });
  for (const p of layout.pads) cmds.push({ op: 'circle', x: X(p.x), y: Y(p.y), r: Math.max(1.8, p.r * sx), fill: '#d8b25a' });
  for (const v of layout.vias) { cmds.push({ op: 'circle', x: X(v.x), y: Y(v.y), r: 3.2, fill: '#c9a24d' },
    { op: 'circle', x: X(v.x), y: Y(v.y), r: 1.5, fill: '#06281a' }); }
  for (const c of [...layout.chips, ...layout.connectors])
    cmds.push({ op: 'rect', x: X(c.x - c.w / 2 - 0.0016), y: Y(c.y - c.h / 2 - 0.0016),
      w: (c.w + 0.0032) * sx, h: (c.h + 0.0032) * sy, stroke: 'rgba(255,255,255,0.75)', width: 1.6 });
  for (const s of layout.silk) cmds.push({ op: 'text', x: X(s.x), y: Y(s.y), text: s.text,
    size: s.size * sx, fill: 'rgba(255,255,255,0.92)', align: s.align });
  return cmds;
}
export function panelDrawCmds(layout, S = 1024) {
  const { w, h } = layout, sx = S / w, sy = S * (h / w) / h;
  const X = x => (x + w / 2) * sx, Y = y => (y + h / 2) * sy;
  const cmds = [{ op: 'rect', x: 0, y: 0, w: S, h: S * h / w, fill: '#363d45' }];
  // 拉丝方向线(沿长边, 低对比)
  for (let y = 0; y < S * h / w; y += 3) cmds.push({ op: 'line', pts: [[0, y], [S, y]], width: 1, stroke: 'rgba(255,255,255,0.05)' });
  cmds.push({ op: 'rect', x: 10, y: 10, w: S - 20, h: S * h / w - 20, stroke: 'rgba(255,255,255,0.22)', width: 2 });
  cmds.push({ op: 'line', pts: [[X(-w / 2 + 0.014), Y(-h / 2 + 0.042)], [X(w / 2 - 0.014), Y(-h / 2 + 0.042)]],
    width: 2, stroke: '#e8842c' });   // 品牌色线(10%配额亮点)
  for (const v of layout.vents) cmds.push({ op: 'rect', x: X(v.x - v.w / 2), y: Y(v.y - v.h / 2),
    w: v.w * sx, h: v.h * sy, fill: '#0c0e10' });
  for (const k of layout.knobs) for (let i = 0; i < k.ticks; i++) {
    const a = Math.PI * 0.75 + i / (k.ticks - 1) * Math.PI * 1.5, long = i % 5 === 0;
    const r0 = (k.r + 0.004) * sx, r1 = r0 + (long ? 11 : 6);
    cmds.push({ op: 'line', pts: [[X(k.x) + Math.cos(a) * r0, Y(k.y) + Math.sin(a) * r0],
      [X(k.x) + Math.cos(a) * r1, Y(k.y) + Math.sin(a) * r1]], width: long ? 2.4 : 1.6, stroke: 'rgba(235,240,245,0.9)' });
  }
  for (const l of layout.labels) cmds.push({ op: 'text', x: X(l.x), y: Y(l.y), text: l.text,
    size: l.size * sx, fill: l.tier === 1 ? '#f2f5f7' : 'rgba(220,228,235,0.88)', align: l.align, bold: l.tier === 1 });
  return cmds;
}
// 5x7 点阵字(光栅渲染用, canvas 路径用真字); 行串 '1'=笔画
const GLYPH = {
  A:'01110/10001/10001/11111/10001/10001/10001',B:'11110/10001/10001/11110/10001/10001/11110',
  C:'01110/10001/10000/10000/10000/10001/01110',D:'11100/10010/10001/10001/10001/10010/11100',
  E:'11111/10000/10000/11110/10000/10000/11111',F:'11111/10000/10000/11110/10000/10000/10000',
  G:'01110/10001/10000/10111/10001/10001/01111',H:'10001/10001/10001/11111/10001/10001/10001',
  I:'01110/00100/00100/00100/00100/00100/01110',J:'00111/00010/00010/00010/00010/10010/01100',
  K:'10001/10010/10100/11000/10100/10010/10001',L:'10000/10000/10000/10000/10000/10000/11111',
  M:'10001/11011/10101/10101/10001/10001/10001',N:'10001/11001/10101/10011/10001/10001/10001',
  O:'01110/10001/10001/10001/10001/10001/01110',P:'11110/10001/10001/11110/10000/10000/10000',
  Q:'01110/10001/10001/10001/10101/10010/01101',R:'11110/10001/10001/11110/10100/10010/10001',
  S:'01111/10000/10000/01110/00001/00001/11110',T:'11111/00100/00100/00100/00100/00100/00100',
  U:'10001/10001/10001/10001/10001/10001/01110',V:'10001/10001/10001/10001/10001/01010/00100',
  W:'10001/10001/10001/10101/10101/11011/10001',X:'10001/01010/00100/00100/00100/01010/10001',
  Y:'10001/01010/00100/00100/00100/00100/00100',Z:'11111/00001/00010/00100/01000/10000/11111',
  '0':'01110/10001/10011/10101/11001/10001/01110','1':'00100/01100/00100/00100/00100/00100/01110',
  '2':'01110/10001/00001/00010/00100/01000/11111','3':'11110/00001/00001/01110/00001/00001/11110',
  '4':'00010/00110/01010/10010/11111/00010/00010','5':'11111/10000/11110/00001/00001/10001/01110',
  '6':'01110/10000/10000/11110/10001/10001/01110','7':'11111/00001/00010/00100/01000/01000/01000',
  '8':'01110/10001/10001/01110/10001/10001/01110','9':'01110/10001/10001/01111/00001/00001/01110',
  '-':'00000/00000/00000/01110/00000/00000/00000','.':'00000/00000/00000/00000/00000/01100/01100',
  '/':'00001/00010/00010/00100/01000/01000/10000',':':'00000/01100/01100/00000/01100/01100/00000',
  '+':'00000/00100/00100/01110/00100/00100/00000',' ':'00000/00000/00000/00000/00000/00000/00000',
};
const hexRGB = c => c.startsWith('rgba') ? [...c.match(/[\d.]+/g).map(Number)]
  : [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16), 1];
// 光栅渲染 cmds→RGBA(纯函数, node 可测); 供无 DOM 时 DataTexture
export function rasterizeCmds(cmds, W, H) {
  const buf = new Uint8ClampedArray(W * H * 4);
  const put = (x, y, col) => { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= W || y >= H) return;
    const [r, g, b, a = 1] = col, i = (y * W + x) * 4;
    buf[i] = r * a + buf[i] * (1 - a); buf[i + 1] = g * a + buf[i + 1] * (1 - a);
    buf[i + 2] = b * a + buf[i + 2] * (1 - a); buf[i + 3] = 255; };
  const disc = (cx, cy, r, col) => { for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++)
    if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) put(x, y, col); };
  for (const c of cmds) {
    if (c.op === 'rect' && c.fill) { const col = hexRGB(c.fill);
      for (let y = c.y; y < c.y + c.h; y++) for (let x = c.x; x < c.x + c.w; x++) put(x, y, col); }
    else if (c.op === 'rect' && c.stroke) { const col = hexRGB(c.stroke), t = c.width || 1;
      for (let i = 0; i < t; i++) { for (let x = c.x; x < c.x + c.w; x++) { put(x, c.y + i, col); put(x, c.y + c.h - i, col); }
        for (let y = c.y; y < c.y + c.h; y++) { put(c.x + i, y, col); put(c.x + c.w - i, y, col); } } }
    else if (c.op === 'line') { const col = hexRGB(c.stroke), r = Math.max(0.6, (c.width || 1) / 2);
      for (let i = 0; i + 1 < c.pts.length; i++) { const [ax, ay] = c.pts[i], [bx, by] = c.pts[i + 1];
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
        for (let s = 0; s <= steps; s++) disc(ax + (bx - ax) * s / steps, ay + (by - ay) * s / steps, r, col); } }
    else if (c.op === 'circle') disc(c.x, c.y, c.r, hexRGB(c.fill));
    else if (c.op === 'text') { const col = hexRGB(c.fill), px = Math.max(1, c.size / 7);
      const tw = c.text.length * 6 * px;
      let x0 = c.align === 'center' ? c.x - tw / 2 : c.align === 'right' ? c.x - tw : c.x;
      for (const ch of c.text.toUpperCase()) { const g = (GLYPH[ch] || GLYPH[' ']).split('/');
        for (let gy = 0; gy < 7; gy++) for (let gx = 0; gx < 5; gx++) if (g[gy][gx] === '1')
          for (let dy = 0; dy < px; dy++) for (let dx = 0; dx < px; dx++)
            put(x0 + (gx + (c.bold ? 0.4 : 0)) * px + dx, c.y - c.size + gy * px + dy, col);
        x0 += 6 * px; } }
  }
  return buf;
}
function cmdsTexture(THREE, cmds, W, H) {
  let tex;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    for (const cmd of cmds) {
      if (cmd.op === 'rect') { if (cmd.fill) { g.fillStyle = cmd.fill; g.fillRect(cmd.x, cmd.y, cmd.w, cmd.h); }
        else { g.strokeStyle = cmd.stroke; g.lineWidth = cmd.width || 1; g.strokeRect(cmd.x, cmd.y, cmd.w, cmd.h); } }
      else if (cmd.op === 'line') { g.strokeStyle = cmd.stroke; g.lineWidth = cmd.width || 1;
        g.lineJoin = g.lineCap = 'round'; g.beginPath();
        cmd.pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }
      else if (cmd.op === 'circle') { g.fillStyle = cmd.fill; g.beginPath(); g.arc(cmd.x, cmd.y, cmd.r, 0, 7); g.fill(); }
      else if (cmd.op === 'text') { g.fillStyle = cmd.fill; g.textAlign = cmd.align || 'left';
        g.font = `${cmd.bold ? '700 ' : '600 '}${cmd.size}px ui-monospace,Menlo,Consolas,monospace`;
        g.fillText(cmd.text, cmd.x, cmd.y); }
    }
    tex = new THREE.CanvasTexture(c);
  } else {
    const rgba = rasterizeCmds(cmds, W, H), flipped = new Uint8ClampedArray(rgba.length);
    for (let y = 0; y < H; y++) flipped.set(rgba.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
    tex = new THREE.DataTexture(flipped, W, H); tex.needsUpdate = true;
  }
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;  // 斜视走线不糊(spec §10)
  return tex;
}

// ---- THREE 生成件 ----
const std = (THREE, o) => new THREE.MeshStandardMaterial(o);
function instanced(THREE, geo, mat, items, place) {
  const m = new THREE.InstancedMesh(geo, mat, items.length), M = new THREE.Matrix4(),
    Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), Sv = new THREE.Vector3(1, 1, 1);
  items.forEach((it, i) => { place(it, V, E, Sv); Q.setFromEuler(E); M.compose(V, Q, Sv); m.setMatrixAt(i, M); });
  m.instanceMatrix.needsUpdate = true; return m;
}
export function makeHeatsink(THREE, opts = {}) {
  const L = heatsinkLayout(opts), g = new THREE.Group();
  const alu = std(THREE, { color: 0x3d434b, metalness: 0.85, roughness: 0.42 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(L.w, L.baseH, L.d), alu);
  base.position.y = L.baseH / 2; g.add(base);
  const fins = instanced(THREE, new THREE.BoxGeometry(L.finThick, L.finH, L.d), alu, L.fins,
    (f, V, E, S) => { V.set(f.x, L.baseH + L.finH / 2, 0); E.set(0, 0, 0); S.set(1, 1, 1); });
  g.add(fins);
  // 热管: 铜管穿鳍下部(spec §7 结构签名), 弯折半径≥3管径
  const copper = std(THREE, { color: 0xb87333, metalness: 1, roughness: 0.3 });
  for (const z of [-L.d * 0.28, L.d * 0.28]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-L.w * 0.62, L.baseH * 0.5, z), new THREE.Vector3(-L.w * 0.45, L.baseH + 0.004, z),
      new THREE.Vector3(0, L.baseH + 0.005, z), new THREE.Vector3(L.w * 0.45, L.baseH + 0.004, z)]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.0022, 10), copper));
  }
  g.userData.layout = L;
  return g;
}
export function makePCB(THREE, { seed = 7, texSize = 1024, dist = 0.55, withHeatsink = true } = {}) {
  const plan = densityPlan({ dist, surfaceW: 0.24 });
  const layout = pcbLayout({ seed, traceM: plan.traceM });
  const { w, h } = layout, g = new THREE.Group();
  const board = new THREE.Mesh(new THREE.BoxGeometry(w, 0.0016, h),
    std(THREE, { color: 0x07402a, roughness: 0.55, metalness: 0.05 }));
  g.add(board);
  const H = Math.round(texSize * h / w);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    std(THREE, { map: cmdsTexture(THREE, pcbDrawCmds(layout, texSize), texSize, H), roughness: 0.5, metalness: 0.12 }));
  top.rotation.x = -Math.PI / 2; top.position.y = 0.0009; g.add(top);
  const Z = y => y; // 板面 y向下 → 世界 z 同向(贴图顶=-z, 见文件头约定)
  const chipMat = std(THREE, { color: 0x17191c, roughness: 0.62, metalness: 0.1 });
  for (const c of layout.chips) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.hgt, c.h), chipMat);
    m.position.set(c.x, 0.0008 + c.hgt / 2, Z(c.y)); g.add(m);
    // 顶面刻字+方向圆点(激光暗刻, spec §4): 小平面贴图
    const cmds = [{ op: 'rect', x: 0, y: 0, w: 256, h: 256, fill: '#17191c' },
      { op: 'circle', x: 26, y: 26, r: 9, fill: '#8a929c' },
      ...c.top.map((t, i) => ({ op: 'text', x: 24, y: 120 + i * 52, text: t, size: 40, fill: '#9aa3ad', align: 'left' }))];
    const label = new THREE.Mesh(new THREE.PlaneGeometry(c.w * 0.96, c.h * 0.96),
      std(THREE, { map: cmdsTexture(THREE, cmds, 256, 256), roughness: 0.62 }));
    label.rotation.x = -Math.PI / 2;  // 贴图顶朝-z, 字从+z机位正读(核图修正倒字)
    label.position.set(c.x, 0.0009 + c.hgt + 0.00004, Z(c.y)); g.add(label);
  }
  // 引脚实例化(单draw call): 与焊盘表同源
  const allPins = layout.chips.flatMap(c => c.pins);
  g.add(instanced(THREE, new THREE.BoxGeometry(0.00045, 0.00035, 0.0011),
    std(THREE, { color: 0xc8ccd2, metalness: 1, roughness: 0.32 }), allPins,
    (p, V, E, S) => { V.set(p.x, 0.0011, Z(p.y)); E.set(0, (p.side === 'e' || p.side === 'w') ? Math.PI / 2 : 0, 0); S.set(1, 1, 1); }));
  // 贴片阻容实例化: 本体+两端电极(电极并入焊盘贴图, 本体深色)
  g.add(instanced(THREE, new THREE.BoxGeometry(0.0032, 0.0011, 0.0016),
    std(THREE, { color: 0x2a2118, roughness: 0.5, metalness: 0.15 }), layout.passives,
    (p, V, E, S) => { V.set(p.x, 0.0014, Z(p.y)); E.set(0, -p.rot, 0); S.set(1, 1, 1); }));
  // 电解电容: 圆柱+顶面十字压痕以深色顶盖近似, 色带=实例色差
  const capMesh = instanced(THREE, new THREE.CylinderGeometry(1, 1, 1, 20),
    std(THREE, { color: 0x1c2f6e, roughness: 0.38, metalness: 0.35 }), layout.caps,
    (c, V, E, S) => { V.set(c.x, 0.0008 + c.hgt / 2, Z(c.y)); E.set(0, 0, 0); S.set(c.r, c.hgt, c.r); });
  g.add(capMesh);
  for (const c of layout.caps) { const topCap = new THREE.Mesh(new THREE.CylinderGeometry(c.r * 0.92, c.r * 0.92, 0.0006, 20),
      std(THREE, { color: 0xb9bec6, metalness: 1, roughness: 0.35 }));
    topCap.position.set(c.x, 0.0008 + c.hgt + 0.0003, Z(c.y)); g.add(topCap); }
  for (const c of [...layout.inductors, layout.crystal]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.hgt, c.h),
      std(THREE, c.label === 'Y1' ? { color: 0xc9ced6, metalness: 1, roughness: 0.28 }
        : { color: 0x6e4a26, roughness: 0.45, metalness: 0.4 }));
    m.position.set(c.x, 0.0008 + c.hgt / 2, Z(c.y)); g.add(m);
  }
  // 接口件: 金属壳+内舌片; 排针: 2.54模数针阵列实例化
  for (const c of layout.connectors) {
    const shell = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.hgt, c.h),
      std(THREE, { color: 0xcdd2d9, metalness: 0.55, roughness: 0.32 }));
    shell.position.set(c.x, 0.0008 + c.hgt / 2, Z(c.y)); g.add(shell);
    const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.002, c.hgt * 0.4, c.h * 0.55),
      std(THREE, { color: 0x14418c, roughness: 0.5 }));
    tongue.position.set(c.x + c.w / 2 + 0.0005, 0.0008 + c.hgt * 0.42, Z(c.y)); g.add(tongue);
  }
  const hdr = layout.header;
  g.add(instanced(THREE, new THREE.BoxGeometry(0.0006, 0.007, 0.0006),
    std(THREE, { color: 0xd8b25a, metalness: 1, roughness: 0.28 }),
    Array.from({ length: hdr.n }, (_, i) => i),
    (i, V, E, S) => { V.set(hdr.x + (i - hdr.n / 2) * hdr.pitch, 0.0043, Z(hdr.y)); E.set(0, 0, 0); S.set(1, 1, 1); }));
  const hdrBase = new THREE.Mesh(new THREE.BoxGeometry(hdr.n * hdr.pitch + 0.004, 0.0025, 0.0035), chipMat);
  hdrBase.position.set(hdr.x - hdr.pitch / 2, 0.002, Z(hdr.y)); g.add(hdrBase);
  // 板固定螺丝(机械链)
  g.add(instanced(THREE, new THREE.CylinderGeometry(0.0022, 0.0022, 0.0016, 16),
    std(THREE, { color: 0xaab0b8, metalness: 1, roughness: 0.35 }), layout.screws,
    (s, V, E, S) => { V.set(s.x, 0.0016, Z(s.y)); E.set(0, 0, 0); S.set(1, 1, 1); }));
  if (withHeatsink) {  // 主控散热: 热源-基板-鳍片路径连续(spec §7), 鳍向沿板长边
    const hs = makeHeatsink(THREE, { w: 0.052, d: 0.04, finH: 0.016, pitch: 0.0038 });
    hs.position.set(layout.chips[0].x, 0.0008 + layout.chips[0].hgt, Z(layout.chips[0].y));
    g.add(hs);
  }
  g.userData = { layout, plan, audit: auditTraces(layout) };
  return g;
}
export function makePanel(THREE, { texSize = 1024, title, sub } = {}) {
  const layout = panelLayout({ title, sub }), { w, h } = layout, g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.006),
    std(THREE, { color: 0x2c3138, roughness: 0.52, metalness: 0.25 }));
  g.add(body);
  const H = Math.round(texSize * h / w);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    std(THREE, { map: cmdsTexture(THREE, panelDrawCmds(layout, texSize), texSize, H), roughness: 0.48, metalness: 0.18 }));
  face.position.z = 0.0031; g.add(face);
  const Y = y => -y;  // 布局y向下→世界y向上
  for (const k of layout.knobs) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(k.r, k.r * 1.06, 0.018, 36),
      std(THREE, { color: 0x454c55, roughness: 0.4, metalness: 0.55 }));
    knob.rotation.x = Math.PI / 2; knob.position.set(k.x, Y(k.y), 0.012); g.add(knob);
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.0022, k.r * 0.72, 0.0012),
      std(THREE, { color: 0xe8842c, roughness: 0.5 }));
    mark.position.set(k.x, Y(k.y) + k.r * 0.55, 0.0215); g.add(mark);
    // 滚花: 旋钮侧面竖纹实例化(握持签名)
    g.add(instanced(THREE, new THREE.BoxGeometry(0.0016, 0.016, 0.0016),
      std(THREE, { color: 0x22262b, roughness: 0.5, metalness: 0.6 }),
      Array.from({ length: 28 }, (_, i) => i / 28 * Math.PI * 2),
      (a, V, E, S) => { V.set(k.x + Math.cos(a) * k.r, Y(k.y) + Math.sin(a) * k.r, 0.012); E.set(Math.PI / 2, 0, a); S.set(1, 1, 1); }));
  }
  for (const s of layout.switches) {
    const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.003, 6),
      std(THREE, { color: 0xaab0b8, metalness: 1, roughness: 0.35 }));
    nut.rotation.x = Math.PI / 2; nut.position.set(s.x, Y(s.y), 0.0045); g.add(nut);
    const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0026, 0.02, 12),
      std(THREE, { color: 0xc8ccd2, metalness: 1, roughness: 0.3 }));
    lever.rotation.x = Math.PI / 2 - 0.42; lever.position.set(s.x, Y(s.y) + 0.004, 0.013); g.add(lever);
  }
  for (const l of layout.leds) {
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(l.r * 1.7, l.r * 1.7, 0.0025, 20),
      std(THREE, { color: 0x111417, roughness: 0.4, metalness: 0.6 }));
    bezel.rotation.x = Math.PI / 2; bezel.position.set(l.x, Y(l.y), 0.004); g.add(bezel);
    const led = new THREE.Mesh(new THREE.SphereGeometry(l.r, 18, 12),
      std(THREE, { color: l.color, emissive: l.color, emissiveIntensity: 1.6, roughness: 0.3 }));
    led.position.set(l.x, Y(l.y), 0.0055); led.scale.z = 0.62; g.add(led);
  }
  g.add(instanced(THREE, new THREE.CylinderGeometry(0.0032, 0.0032, 0.0022, 18),
    std(THREE, { color: 0xaab0b8, metalness: 1, roughness: 0.35 }), layout.screws,
    (s, V, E, S) => { V.set(s.x, Y(s.y), 0.0038); E.set(Math.PI / 2, 0, 0); S.set(1, 1, 1); }));
  g.userData = { layout, audit: auditPanel(layout) };
  return g;
}
export function makeCable(THREE, { from, to, radius = 0.0022, color = 0x1a1c1f,
  sagRatio = 0.06, lift = 0, plugColor = 0x2a2e33 } = {}) {
  const { pts } = cableCurve({ from, to, sagRatio, lift, segments: 48 });
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 64, radius, 10),
    std(THREE, { color, roughness: 0.78, metalness: 0.02 })));
  // 两端插头+应力释放锥(spec §6.4), 沿曲线端点切向
  for (const t of [0, 1]) {
    const p = curve.getPoint(t), tan = curve.getTangent(t).multiplyScalar(t ? 1 : -1);
    const plug = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.9, radius * 1.9, radius * 7, 14),
      std(THREE, { color: plugColor, roughness: 0.45, metalness: 0.4 }));
    const relief = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.05, radius * 1.75, radius * 5, 14),
      std(THREE, { color, roughness: 0.8 }));
    relief.position.y = -radius * 5.6; plug.add(shell, relief);
    plug.position.copy(p).addScaledVector(tan, radius * 3);
    plug.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan);
    g.add(plug);
  }
  g.userData.audit = cableAudit({ pts, diameter: radius * 2, k: 6 });
  return g;
}
// 复合机: 开盖机箱(底盘+PCB+后立面板+线束+电源散热), 截图/场景组装入口
export function makeTechUnit(THREE, { seed = 7 } = {}) {
  const g = new THREE.Group();
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.012, 0.3),
    std(THREE, { color: 0x262b31, roughness: 0.52, metalness: 0.35 }));
  tray.position.y = -0.006; g.add(tray);
  for (const [x, z, w, d] of [[0, -0.147, 0.4, 0.006], [-0.197, 0, 0.006, 0.3], [0.197, 0, 0.006, 0.3]]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 0.045, d),
      std(THREE, { color: 0x33383f, roughness: 0.45, metalness: 0.65 }));
    wall.position.set(x, 0.016, z); g.add(wall);
  }
  const pcb = makePCB(THREE, { seed });
  pcb.position.set(-0.055, 0.012, 0.03); g.add(pcb);
  const panel = makePanel(THREE, {});
  panel.position.set(0, 0.085, -0.155); panel.rotation.x = -0.06; g.add(panel);
  // 电源模块: 盒+鳍片(鳍向竖直烟囱, spec §7)+风扇格栅环
  const psu = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.042, 0.15),
    std(THREE, { color: 0x2e343c, roughness: 0.5, metalness: 0.45 }));
  psu.position.set(0.148, 0.021, 0.012); g.add(psu);
  const hs = makeHeatsink(THREE, { w: 0.068, d: 0.12, finH: 0.02, pitch: 0.0046, forced: false });
  hs.position.set(0.148, 0.042, 0.012); g.add(hs);  // 鳍片竖直烟囱朝上
  // 线束: PCB接口→面板/电源, 颜色编码有语义(红正/黑负/信号蓝/地黄绿)
  const cables = [
    { from: [0.06, 0.026, -0.018], to: [0.1, 0.075, -0.162], color: 0xb3231b, radius: 0.0026 },
    { from: [0.06, 0.026, -0.008], to: [0.115, 0.07, -0.162], color: 0x14161a, radius: 0.0026 },
    { from: [0.06, 0.032, 0.035], to: [0.118, 0.046, -0.045], color: 0x1d4f9c, radius: 0.002 },
    { from: [-0.085, 0.024, -0.042], to: [-0.135, 0.042, -0.162], color: 0xd8a41c, radius: 0.0018 },
    { from: [0.11, 0.04, 0.07], to: [0.062, 0.028, 0.078], color: 0xb3231b, radius: 0.003 },
    { from: [0.11, 0.036, 0.088], to: [0.062, 0.024, 0.092], color: 0x14161a, radius: 0.003 },
  ];
  for (const c of cables) g.add(makeCable(THREE, { ...c, sagRatio: 0.05, lift: 0.012 }));
  g.userData = { pcbAudit: pcb.userData.audit, panelAudit: panel.userData.audit, plan: pcb.userData.plan };
  return g;
}
