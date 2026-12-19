// systems/portal-gates @approx PARTIAL 光追状态门 + 奇偶双时段门
// 机制提炼自 spec/codevember-mechanisms.md #15 Mirage(拱门光线状态变换)
// 与 #29 Portal(穿门奇偶翻转时段,材质双算无第二绘);PolyForm
// Noncommercial 只学机制,原创实现。两门同族:射线携带状态,穿门变换状态。
//  A) 状态变换门(光追):门对 A/B 为刚性标架,穿门射线原点/方向经
//     相对标架变换(绕 up 轴 180 度等价的真旋转,det=+1)到出口门,
//     同时状态 phase(时段 0..1)按门 phaseShift 平移、throughput 按
//     transmission 缩放。traceScene 为 CPU 参考光追(球+地面+天空),
//     证明状态随射线走而非场景复制一份。
//  B) 奇偶门(光栅/shader 友好):不传送,只数视线到命中点间穿过门
//     孔径的次数,奇偶决定时段——shader 里即双算材质按 parity varying
//     选择,无第二遍绘制。parityAt 为解析计数(孔径内/外、命中后不计)。
// 诚实边界 PARTIAL:门为平面矩形/圆形孔径(拱形轮廓靠 alpha/几何裁剪,
// 本件不含)、无门框遮挡的解析阴影、traceScene 为参考实现非 GPU 光追、
// 多门嵌套奇偶在解析层成立但感知未盲评、掠射/孔径边缘 epsilon 策略
// 须调用方声明(默认孔径内缩 1e-4 防边缘闪烁)。
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const norm = a => mul(a, 1 / (len(a) || 1e-12));
function guard(c, m) { if (!c) throw new Error('portal-gates: ' + m); }

// 门标架:{origin,right,up,normal} 正交归一(right x up = normal 约定由调用方保证,
// makeGateFrame 由 normal+upHint 构造)。孔径:{halfW,halfH} 矩形或 {radius} 圆。
export function makeGateFrame(origin, normal, upHint = [0, 1, 0]) {
  const n = norm(normal);
  const r = norm(cross(upHint, n));
  const u = cross(n, r);
  return { origin: origin.slice(), right: r, up: u, normal: n };
}
export function makeGate(frame, aperture = {}, state = {}) {
  return { frame, halfW: aperture.halfW ?? 0.6, halfH: aperture.halfH ?? 0.9,
    radius: aperture.radius ?? null,
    phaseShift: state.phaseShift ?? 0.5,       // 穿门时段平移(0.5=昼夜翻转)
    transmission: state.transmission ?? 1,     // 通量透射率(1=守恒)
    pair: state.pair ?? null };                // 状态门出口门(奇偶门不需要)
}
// 射线-门孔径求交:返回 {t,u,v} 或 null。eps:孔径内缩量;双面可穿。
export function rayGateHit(origin, dir, gate, eps = 1e-4) {
  const { frame } = gate;
  const denom = dot(dir, frame.normal);
  if (Math.abs(denom) < 1e-12) return null; // 掠射平行:不计穿门(声明策略)
  const t = dot(sub(frame.origin, origin), frame.normal) / denom;
  if (t <= 1e-9) return null;
  const p = add(origin, mul(dir, t));
  const rel = sub(p, frame.origin);
  const u = dot(rel, frame.right), v = dot(rel, frame.up);
  if (gate.radius != null) {
    if (u * u + v * v > (gate.radius - eps) ** 2) return null;
  } else if (Math.abs(u) > gate.halfW - eps || Math.abs(v) > gate.halfH - eps) return null;
  return { t, u, v, point: p };
}
// 奇偶门:数 origin->hitDist 间穿门次数(命中点之后的门不计)
export function gateCrossings(origin, dir, gates, hitDist = Infinity) {
  const hits = [];
  gates.forEach((g, gi) => {
    const h = rayGateHit(origin, dir, g);
    if (h && h.t < hitDist - 1e-9) hits.push({ ...h, gate: gi });
  });
  return hits.sort((a, b) => a.t - b.t);
}
export function parityAt(origin, dir, gates, hitDist = Infinity, base = 0) {
  return (base + gateCrossings(origin, dir, gates, hitDist).length) % 2;
}
// 状态变换门:射线穿 from 门后从 to 门出。局部坐标 (u,v,w)->(-u,v,-w)
// (绕 up 轴转 pi:进正面出正面),刚性真旋转,保长/保角/保手性。
export function transformRayThroughGate(ray, fromGate, toGate) {
  const f = fromGate.frame, g = toGate.frame;
  const rel = sub(ray.origin, f.origin);
  const local = [dot(rel, f.right), dot(rel, f.up), dot(rel, f.normal)];
  const dLocal = [dot(ray.dir, f.right), dot(ray.dir, f.up), dot(ray.dir, f.normal)];
  const flip = ([a, b, c]) => [-a, b, -c];
  const lo = flip(local), ld = flip(dLocal);
  const origin = add(g.origin, add(add(mul(g.right, lo[0]), mul(g.up, lo[1])), mul(g.normal, lo[2])));
  const dir = norm(add(add(mul(g.right, ld[0]), mul(g.up, ld[1])), mul(g.normal, ld[2])));
  return { origin, dir };
}
// 穿门状态变换:phase 平移取模,throughput 缩放,crossings 计数
export function applyGateState(state, gate) {
  return { phase: ((state.phase + gate.phaseShift) % 1 + 1) % 1,
    throughput: state.throughput * gate.transmission,
    crossings: state.crossings + 1 };
}
// ---- CPU 参考光追:球+地面棋盘+天空(phase 决定太阳/天色),门两种模式 ----
// scene:{spheres:[{c,r,albedo}], groundY, gates:[gate..]}
// opts:{mode:'parity'|'teleport'|'bypass', maxCrossings, basePhase}
// parity:命中着色时段=basePhase+穿门数*0.5(双算选择);teleport:真传送+
// 状态平移;bypass:门作不透明面板(对照)。
function skyColor(dir, phase) {
  // phase 0=正午,0.5=午夜;太阳方位随 phase 转半圈
  const sunA = phase * Math.PI * 2;
  const sunDir = norm([Math.sin(sunA) * 0.6, Math.cos(sunA), -0.35]);
  const day = Math.max(0, Math.cos(sunA));
  const t = Math.max(0, Math.min(1, dir[1] * 0.5 + 0.5));
  const daySky = [0.35 + 0.3 * t, 0.55 + 0.25 * t, 0.95];
  const nightSky = [0.015 + 0.03 * t, 0.02 + 0.04 * t, 0.07 + 0.08 * t];
  const mixv = daySky.map((c, i) => nightSky[i] + (c - nightSky[i]) * Math.min(1, day * 1.6));
  const sun = Math.pow(Math.max(0, dot(dir, sunDir)), 600) * 3 * day;
  const moonDir = norm([-0.4, 0.55, -0.6]);
  const moon = Math.pow(Math.max(0, dot(dir, moonDir)), 900) * 1.6 * (1 - day);
  // 夜空星:方向哈希(确定性,无 RNG 状态)
  let star = 0;
  if (day < 0.25) {
    const h = Math.sin(Math.floor(dir[0] * 220) * 127.1 + Math.floor(dir[1] * 220) * 311.7 +
      Math.floor(dir[2] * 220) * 74.7) * 43758.5453;
    star = (h - Math.floor(h)) > 0.997 ? 0.8 * (1 - day * 4) : 0;
  }
  return mixv.map(c => c + sun + moon + star);
}
function shadeHit(scene, hit, dir, phase) {
  const sunA = phase * Math.PI * 2;
  const sunDir = norm([Math.sin(sunA) * 0.6, Math.cos(sunA), -0.35]);
  const day = Math.max(0, Math.cos(sunA));
  const moonDir = norm([-0.4, 0.55, -0.6]);
  const lightDir = day > 0.15 ? sunDir : moonDir;
  const lightCol = day > 0.15 ? [1.15, 1.05, 0.9].map(c => c * Math.min(1, day * 1.8))
    : [0.35, 0.42, 0.6];
  const amb = day > 0.15 ? [0.32, 0.38, 0.48].map(c => c * Math.min(1, day * 1.8 + 0.15))
    : [0.14, 0.15, 0.22]; // 夜环境光:月背光下主体仍可读
  const ndl = Math.max(0, dot(hit.normal, lightDir));
  const spec = Math.pow(Math.max(0, dot(norm(sub(lightDir, dir)), hit.normal)), 42) * 0.35;
  return hit.albedo.map((c, i) => c * (amb[i] + lightCol[i] * ndl) + spec * lightCol[i]);
}
function intersectScene(scene, origin, dir) {
  let best = null;
  for (const s of scene.spheres ?? []) {
    const oc = sub(origin, s.c);
    const b = dot(oc, dir), c = dot(oc, oc) - s.r * s.r;
    const disc = b * b - c;
    if (disc < 0) continue;
    const t = -b - Math.sqrt(disc);
    if (t > 1e-6 && (!best || t < best.t)) {
      const p = add(origin, mul(dir, t));
      best = { t, point: p, normal: norm(sub(p, s.c)), albedo: s.albedo };
    }
  }
  const gy = scene.groundY ?? -1.2;
  if (Math.abs(dir[1]) > 1e-9) {
    const t = (gy - origin[1]) / dir[1];
    if (t > 1e-6 && (!best || t < best.t)) {
      const p = add(origin, mul(dir, t));
      const chk = (Math.floor(p[0] * 1.4) + Math.floor(p[2] * 1.4)) % 2 === 0;
      best = { t, point: p, normal: [0, 1, 0],
        albedo: chk ? [0.52, 0.56, 0.5] : [0.36, 0.42, 0.38] };
    }
  }
  return best;
}
export function traceRay(scene, origin, dir, opts = {}) {
  const mode = opts.mode ?? 'parity';
  const maxCrossings = opts.maxCrossings ?? 4;
  let state = { phase: opts.basePhase ?? 0, throughput: 1, crossings: 0 };
  let o = origin.slice(), d = norm(dir);
  for (let iter = 0; iter <= maxCrossings; iter++) {
    const hit = intersectScene(scene, o, d);
    const hitDist = hit ? hit.t : Infinity;
    if (mode === 'bypass') {
      // 门作不透明面板:孔径内命中=面板色
      for (const g of scene.gates ?? []) {
        const gh = rayGateHit(o, d, g);
        if (gh && gh.t < hitDist)
          return { color: [0.16, 0.15, 0.2], state, hit: 'gate-panel' };
      }
    } else if (mode === 'teleport') {
      let nearest = null;
      for (const g of scene.gates ?? []) {
        const gh = rayGateHit(o, d, g);
        if (gh && gh.t < hitDist && (!nearest || gh.t < nearest.h.t)) nearest = { g, h: gh };
      }
      if (nearest && nearest.g.pair && state.crossings < maxCrossings) {
        const atGate = { origin: nearest.h.point, dir: d };
        const out = transformRayThroughGate(atGate, nearest.g, nearest.g.pair);
        o = add(out.origin, mul(out.dir, 1e-4)); d = out.dir;
        state = applyGateState(state, nearest.g);
        continue;
      }
    } else { // parity:数穿门,时段=base+0.5*次数(phaseShift 取首门或 0.5)
      const crossings = gateCrossings(o, d, scene.gates ?? [], hitDist);
      const shift = scene.gates?.[0]?.phaseShift ?? 0.5;
      state = { phase: ((state.phase + shift * crossings.length) % 1 + 1) % 1,
        throughput: state.throughput, crossings: crossings.length };
    }
    const color = hit ? shadeHit(scene, hit, d, state.phase) : skyColor(d, state.phase);
    return { color: color.map(c => c * state.throughput), state,
      hit: hit ? 'surface' : 'sky' };
  }
  return { color: [0, 0, 0], state, hit: 'max-crossings' };
}
// 门框几何(渲染用):矩形环四条边框的中心线段,供调用方建 box/管
export function gateFrameSegments(gate, border = 0.09) {
  const { frame } = gate;
  const hw = gate.halfW + border / 2, hh = gate.halfH + border / 2;
  const corner = (u, v) => add(frame.origin, add(mul(frame.right, u), mul(frame.up, v)));
  const cs = [corner(-hw, -hh), corner(hw, -hh), corner(hw, hh), corner(-hw, hh)];
  return cs.map((c, i) => [c, cs[(i + 1) % 4]]);
}
export const makePortalGates = () => ({ makeGateFrame, makeGate, rayGateHit,
  gateCrossings, parityAt, transformRayThroughGate, applyGateState, traceRay,
  gateFrameSegments });
