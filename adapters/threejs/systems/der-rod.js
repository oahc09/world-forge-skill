// systems/der-rod @approx PARTIAL 离散弹性杆(Discrete Elastic Rod)参考实现
// 机制提炼自 spec/codevember-mechanisms.md #4 Tangle(DER+接触摩擦,规格级);
// PolyForm Noncommercial 只学机制,本文件为原创实现,不抄代码/参数/资产。
// 理论骨架为公开的 Kirchhoff 杆离散化(Bergou et al. DER 族):中心线顶点
// x_i + 每边扭转角 theta_i 为自由度,参考标架沿杆平行移动(零参考扭转),
// 材料标架 d1/d2 由 theta 旋转参考标架得到;能量三项:
//   拉伸 E_s = sum_i EA/(2 l0_i) (|e_i|-l0_i)^2
//   弯曲 E_b = sum_i EI/(2 lbar_i) |omega_i - omega0_i|^2,
//     曲率双法向 kb = 2 t_{i-1}x t_i/(1+t_{i-1}.t_i),
//     omega = ((kb.d2_{i-1}+kb.d2_i)/2, -(kb.d1_{i-1}+kb.d1_i)/2)
//   扭转 E_t = sum_i GJ/(2 lbar_i) (theta_i-theta_{i-1}-m0_i)^2
// 力/力矩取能量中心差分数值梯度(参考实现:n<=~128 时 O(n^2)/步可接受,
// 换取弯曲-扭转耦合(含平行移动 holonomy)不漏项;生产移植应换解析梯度/
// 自动微分,能量式不变)。积分半隐式 Euler(辛,能量漂移有界)。
// 诚实边界 PARTIAL:无自接触/摩擦(#4 的接触未实现)、各向同性 EI、
// 无剪切(Kirchhoff 假设)、参考标架种子 u0 随时间平行移动更新、
// 未独立盲评/真实 GPU 帧时间 UNVERIFIED。
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const norm = a => { const l = len(a) || 1e-12; return mul(a, 1 / l); };
function guard(c, m) { if (!c) throw new Error('der-rod: ' + m); }
// Rodrigues 旋转:把 v 绕单位轴 k 转角 a
function rotAxis(v, k, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)));
}
// 平行移动:把方向 u 从切向 tFrom 搬到 tTo(最小旋转)
function transport(u, tFrom, tTo) {
  const ax = cross(tFrom, tTo), s = len(ax), c = Math.max(-1, Math.min(1, dot(tFrom, tTo)));
  if (s < 1e-12) return c > 0 ? u.slice() : mul(u, -1); // 反平行退化:翻转近似,声明边界
  return rotAxis(u, mul(ax, 1 / s), Math.atan2(s, c));
}

export function createRod(o = {}) {
  const pts = o.points;
  guard(Array.isArray(pts) && pts.length >= 3, 'points>=3');
  const n = pts.length - 1; // 边数
  const x = new Float64Array(3 * (n + 1)), v = new Float64Array(3 * (n + 1));
  pts.forEach((p, i) => { x.set(p, 3 * i); });
  if (o.velocities) o.velocities.forEach((p, i) => v.set(p, 3 * i));
  const theta = new Float64Array(n), omega = new Float64Array(n);
  if (o.theta) theta.set(o.theta);
  const l0 = new Float64Array(n);
  for (let i = 0; i < n; i++) l0[i] = len(sub(pts[i + 1], pts[i]));
  if (o.restLengths) l0.set(o.restLengths);
  guard([...l0].every(l => l > 1e-9), 'restLengths>0');
  const EA = o.EA ?? 1e4;      // N,轴向刚度(estimated 起始档,按材料标定)
  const EI = o.EI ?? 1.0;      // N m^2,弯曲刚度(各向同性)
  const GJ = o.GJ ?? 0.8;      // N m^2,扭转刚度
  const rhoA = o.rhoA ?? 0.05; // kg/m,线密度
  const twistInertiaPerLen = o.twistInertiaPerLen ?? rhoA * (o.radius ?? 0.02) ** 2 / 2; // kg m
  // 自然曲率 kappa=[k1,k2](1/m,材料标架分量,内部 omega0=kappa*lbar)与自然扭转率(rad/m)
  const natW = o.naturalCurvature ?? null; // [w1,w2] 全杆一致,或逐顶点数组
  const natM = o.naturalTwistRate ?? 0;    // rad/m,静止时 dtheta/ds(右手螺旋 Frenet 挠率 +tau 对应 -tau,见 .md)
  const mass = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++)
    mass[i] = rhoA * ((l0[i - 1] ?? 0) + (l0[i] ?? 0)) / 2 || rhoA * l0[0];
  // 参考标架种子:边 0 的参考方向 u0(随时间平行移动,见 step)
  let refDir = o.refDir ? norm(o.refDir.slice()) : null;
  if (!refDir) {
    const t0 = norm(sub(pts[1], pts[0]));
    const seed = Math.abs(t0[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    refDir = norm(sub(seed, mul(t0, dot(seed, t0))));
  }

  const P = i => [x[3 * i], x[3 * i + 1], x[3 * i + 2]];
  // 预分配 scratch:energy() 零分配(数值梯度每步调用 O(n) 次)
  const tA = new Float64Array(3 * n), elA = new Float64Array(n);
  const uA = new Float64Array(3 * n), d1A = new Float64Array(3 * n), d2A = new Float64Array(3 * n);
  function computeFrames() {
    for (let i = 0; i < n; i++) {
      const ex = x[3 * i + 3] - x[3 * i], ey = x[3 * i + 4] - x[3 * i + 1], ez = x[3 * i + 5] - x[3 * i + 2];
      const l = Math.hypot(ex, ey, ez) || 1e-12; elA[i] = l;
      tA[3 * i] = ex / l; tA[3 * i + 1] = ey / l; tA[3 * i + 2] = ez / l;
    }
    // u0 对当前 t0 正交化(数值梯度扰动时平滑),其后逐边平行移动
    let ux = refDir[0] - tA[0] * (refDir[0] * tA[0] + refDir[1] * tA[1] + refDir[2] * tA[2]);
    let uy = refDir[1] - tA[1] * (refDir[0] * tA[0] + refDir[1] * tA[1] + refDir[2] * tA[2]);
    let uz = refDir[2] - tA[2] * (refDir[0] * tA[0] + refDir[1] * tA[1] + refDir[2] * tA[2]);
    let ul = Math.hypot(ux, uy, uz) || 1e-12;
    uA[0] = ux / ul; uA[1] = uy / ul; uA[2] = uz / ul;
    for (let i = 1; i < n; i++) { // 平行移动标量内联(零分配)
      const ax0 = tA[3 * i - 3], ay0 = tA[3 * i - 2], az0 = tA[3 * i - 1];
      const bx0 = tA[3 * i], by0 = tA[3 * i + 1], bz0 = tA[3 * i + 2];
      let kx = ay0 * bz0 - az0 * by0, ky = az0 * bx0 - ax0 * bz0, kz = ax0 * by0 - ay0 * bx0;
      const sn = Math.hypot(kx, ky, kz), cs = Math.max(-1, Math.min(1, ax0 * bx0 + ay0 * by0 + az0 * bz0));
      let ux2 = uA[3 * i - 3], uy2 = uA[3 * i - 2], uz2 = uA[3 * i - 1];
      if (sn < 1e-12) { if (cs < 0) { ux2 = -ux2; uy2 = -uy2; uz2 = -uz2; } }
      else {
        kx /= sn; ky /= sn; kz /= sn;
        const ang = Math.atan2(sn, cs), ca = Math.cos(ang), sa = Math.sin(ang);
        const kd = kx * ux2 + ky * uy2 + kz * uz2;
        const cx2 = ky * uz2 - kz * uy2, cy2 = kz * ux2 - kx * uz2, cz2 = kx * uy2 - ky * ux2;
        ux2 = ux2 * ca + cx2 * sa + kx * kd * (1 - ca);
        uy2 = uy2 * ca + cy2 * sa + ky * kd * (1 - ca);
        uz2 = uz2 * ca + cz2 * sa + kz * kd * (1 - ca);
      }
      const l = Math.hypot(ux2, uy2, uz2) || 1e-12;
      uA[3 * i] = ux2 / l; uA[3 * i + 1] = uy2 / l; uA[3 * i + 2] = uz2 / l;
    }
    for (let i = 0; i < n; i++) {
      const tx = tA[3 * i], ty = tA[3 * i + 1], tz = tA[3 * i + 2];
      const wx = ty * uA[3 * i + 2] - tz * uA[3 * i + 1];
      const wy = tz * uA[3 * i] - tx * uA[3 * i + 2];
      const wz = tx * uA[3 * i + 1] - ty * uA[3 * i];
      const c = Math.cos(theta[i]), sn = Math.sin(theta[i]);
      d1A[3 * i] = uA[3 * i] * c + wx * sn; d1A[3 * i + 1] = uA[3 * i + 1] * c + wy * sn; d1A[3 * i + 2] = uA[3 * i + 2] * c + wz * sn;
      d2A[3 * i] = -uA[3 * i] * sn + wx * c; d2A[3 * i + 1] = -uA[3 * i + 1] * sn + wy * c; d2A[3 * i + 2] = -uA[3 * i + 2] * sn + wz * c;
    }
  }
  function frames() {
    computeFrames();
    const grab = A => Array.from({ length: n }, (_, i) => [A[3 * i], A[3 * i + 1], A[3 * i + 2]]);
    return { t: grab(tA), el: [...elA], u: grab(uA), d1: grab(d1A), d2: grab(d2A) };
  }
  function energy(parts = {}) {
    computeFrames();
    let stretch = 0, bend = 0, twist = 0;
    if (parts.stretch !== false) for (let i = 0; i < n; i++) stretch += EA / (2 * l0[i]) * (elA[i] - l0[i]) ** 2;
    for (let i = 1; i < n; i++) {
      const lbar = (l0[i - 1] + l0[i]) / 2;
      const ax = tA[3 * i - 3], ay = tA[3 * i - 2], az = tA[3 * i - 1];
      const bx = tA[3 * i], by = tA[3 * i + 1], bz = tA[3 * i + 2];
      const f = 2 / (1 + Math.max(-0.999999, ax * bx + ay * by + az * bz));
      const kx = (ay * bz - az * by) * f, ky = (az * bx - ax * bz) * f, kz = (ax * by - ay * bx) * f;
      const w1 = ((kx * d2A[3 * i - 3] + ky * d2A[3 * i - 2] + kz * d2A[3 * i - 1]) +
                  (kx * d2A[3 * i] + ky * d2A[3 * i + 1] + kz * d2A[3 * i + 2])) / 2;
      const w2 = -((kx * d1A[3 * i - 3] + ky * d1A[3 * i - 2] + kz * d1A[3 * i - 1]) +
                   (kx * d1A[3 * i] + ky * d1A[3 * i + 1] + kz * d1A[3 * i + 2])) / 2;
      const [k1, k2] = Array.isArray(natW?.[0]) ? natW[i] : (natW ?? [0, 0]);
      const a1 = k1 * lbar, a2 = k2 * lbar; // omega0=kappa*lbar(kb 无量纲~kappa*lbar)
      if (parts.bend !== false) bend += EI / (2 * lbar) * ((w1 - a1) ** 2 + (w2 - a2) ** 2);
      const dm = theta[i] - theta[i - 1] - natM * lbar;
      if (parts.twist !== false) twist += GJ / (2 * lbar) * dm * dm;
    }
    return { stretch, bend, twist, total: stretch + bend + twist };
  }
  // 数值梯度力/力矩:中心差分,eps 与能量尺度解耦取 1e-6(m/rad)
  function forcesNumeric(eps = 1e-6, parts = {}) {
    const F = new Float64Array(3 * (n + 1)), tau = new Float64Array(n);
    for (let k = 0; k < 3 * (n + 1); k++) {
      const s = x[k]; x[k] = s + eps; const ep = energy(parts).total;
      x[k] = s - eps; const em = energy(parts).total; x[k] = s;
      F[k] = -(ep - em) / (2 * eps);
    }
    for (let k = 0; k < n; k++) {
      const s = theta[k]; theta[k] = s + eps; const ep = energy(parts).total;
      theta[k] = s - eps; const em = energy(parts).total; theta[k] = s;
      tau[k] = -(ep - em) / (2 * eps);
    }
    return { F, tau };
  }
  // 反向模式 AD(tape)精确梯度:能量计算全程记录基本运算,反向扫一遍得
  // 全部 dE/dx,dE/dtheta,O(能量运算量)而非数值梯度 O(n) 次能量求值。
  // 平行移动用无三角 Rodrigues 形式 R v=v+k x v+k x(k x v)/(1+c),k=a x b。
  const TAPE_CAP = 1 << 17; // n<=~256 边足够,超限抛错不静默截断
  const tapeOp = new Int32Array(TAPE_CAP), tapeA = new Int32Array(TAPE_CAP), tapeB = new Int32Array(TAPE_CAP);
  const tapeVal = new Float64Array(TAPE_CAP), tapeGrad = new Float64Array(TAPE_CAP);
  function forces(eps = 1e-6, parts = {}) { // eps 仅兼容签名,AD 不用
    const op = tapeOp, aa = tapeA, bb = tapeB, val = tapeVal; let m = 0;
    const leaf = v0 => { if (m >= TAPE_CAP) throw new Error('der-rod: tape overflow'); val[m] = v0; op[m] = 0; return m++; };
    const bin = (o, i, j, v0) => { if (m >= TAPE_CAP) throw new Error('der-rod: tape overflow'); val[m] = v0; op[m] = o; aa[m] = i; bb[m] = j; return m++; };
    const addT = (i, j) => bin(1, i, j, val[i] + val[j]);
    const subT = (i, j) => bin(2, i, j, val[i] - val[j]);
    const mulT = (i, j) => bin(3, i, j, val[i] * val[j]);
    const divT = (i, j) => bin(4, i, j, val[i] / val[j]);
    const un = (o, i, v0) => { if (m >= TAPE_CAP) throw new Error('der-rod: tape overflow'); val[m] = v0; op[m] = o; aa[m] = i; return m++; };
    const sqrtT = i => un(5, i, Math.sqrt(Math.max(1e-300, val[i])));
    const sinT = i => un(6, i, Math.sin(val[i]));
    const cosT = i => un(7, i, Math.cos(val[i]));
    const C = v0 => leaf(v0);
    const scale = (i, s0) => mulT(i, C(s0));
    const vadd = (u, w) => [addT(u[0], w[0]), addT(u[1], w[1]), addT(u[2], w[2])];
    const vsub = (u, w) => [subT(u[0], w[0]), subT(u[1], w[1]), subT(u[2], w[2])];
    const vscale = (u, sIdx) => u.map(i => mulT(i, sIdx)); // sIdx 为 tape 索引(勿传标量)
    const vdot = (u, w) => addT(addT(mulT(u[0], w[0]), mulT(u[1], w[1])), mulT(u[2], w[2]));
    const vcross = (u, w) => [
      subT(mulT(u[1], w[2]), mulT(u[2], w[1])),
      subT(mulT(u[2], w[0]), mulT(u[0], w[2])),
      subT(mulT(u[0], w[1]), mulT(u[1], w[0]))];
    const vnorm = u => { const l = sqrtT(vdot(u, u)); return u.map(i => divT(i, l)); };
    const xIdx = Array.from({ length: 3 * (n + 1) }, (_, k) => leaf(x[k]));
    const thIdx = Array.from({ length: n }, (_, i) => leaf(theta[i]));
    const X = i => [xIdx[3 * i], xIdx[3 * i + 1], xIdx[3 * i + 2]];
    const t = [], el = [], u = [], d1 = [], d2 = [];
    for (let i = 0; i < n; i++) {
      const e = vsub(X(i + 1), X(i));
      const l = sqrtT(vdot(e, e)); el.push(l);
      t.push(e.map(k => divT(k, l)));
    }
    { const rd = refDir.map(C);
      u.push(vnorm(vsub(rd, vscale(t[0], vdot(rd, t[0]))))); }
    for (let i = 1; i < n; i++) {
      const k = vcross(t[i - 1], t[i]);
      const c = vdot(t[i - 1], t[i]);
      const kv = vcross(k, u[i - 1]);
      const kkv = vcross(k, kv);
      const denom = addT(C(1 + 1e-12), c);
      u.push(vnorm(vadd(vadd(u[i - 1], kv), kkv.map(q => divT(q, denom)))));
    }
    for (let i = 0; i < n; i++) {
      const w = vcross(t[i], u[i]);
      const cs = cosT(thIdx[i]), sn = sinT(thIdx[i]);
      d1.push(vadd(vscale(u[i], cs), vscale(w, sn)));
      d2.push(vadd(vscale(u[i], mulT(C(-1), sn)), vscale(w, cs)));
    }
    let E = C(0);
    if (parts.stretch !== false) for (let i = 0; i < n; i++) {
      const d = subT(el[i], C(l0[i]));
      E = addT(E, scale(mulT(d, d), EA / (2 * l0[i])));
    }
    for (let i = 1; i < n; i++) {
      const lbar = (l0[i - 1] + l0[i]) / 2;
      if (parts.bend !== false) {
        const sAB = vdot(t[i - 1], t[i]);
        const f = divT(C(2), addT(C(1 + 1e-12), sAB));
        const kb = vscale(vcross(t[i - 1], t[i]), f);
        const w1 = scale(addT(vdot(kb, d2[i - 1]), vdot(kb, d2[i])), 0.5);
        const w2 = scale(addT(vdot(kb, d1[i - 1]), vdot(kb, d1[i])), -0.5);
        const [k1, k2] = Array.isArray(natW?.[0]) ? natW[i] : (natW ?? [0, 0]);
        const r1 = subT(w1, C(k1 * lbar)), r2 = subT(w2, C(k2 * lbar));
        E = addT(E, scale(addT(mulT(r1, r1), mulT(r2, r2)), EI / (2 * lbar)));
      }
      if (parts.twist !== false) {
        const dm = subT(subT(thIdx[i], thIdx[i - 1]), C(natM * lbar));
        E = addT(E, scale(mulT(dm, dm), GJ / (2 * lbar)));
      }
    }
    const grad = tapeGrad; grad.fill(0, 0, m); grad[E] = 1;
    for (let q = m - 1; q >= 0; q--) {
      const gq = grad[q]; if (!gq) continue;
      const i = aa[q], j = bb[q];
      switch (op[q]) {
        case 1: grad[i] += gq; grad[j] += gq; break;
        case 2: grad[i] += gq; grad[j] -= gq; break;
        case 3: grad[i] += gq * val[j]; grad[j] += gq * val[i]; break;
        case 4: grad[i] += gq / val[j]; grad[j] -= gq * val[i] / (val[j] * val[j]); break;
        case 5: grad[i] += gq / (2 * val[q]); break;
        case 6: grad[i] += gq * Math.cos(val[i]); break;
        case 7: grad[i] -= gq * Math.sin(val[i]); break;
      }
    }
    const F = new Float64Array(3 * (n + 1)), tau = new Float64Array(n);
    for (let k = 0; k < 3 * (n + 1); k++) F[k] = -grad[xIdx[k]];
    for (let i = 0; i < n; i++) tau[i] = -grad[thIdx[i]];
    return { F, tau };
  }
  // 解析力:拉伸/扭转精确;弯曲经 kb Jacobian 链式求导,材料标架对 x 的
  // 变分(平行移动 holonomy 项)忽略——natW 大时误差显著(单测对照),relax 默认
  // 在 natW 非零时改用数值梯度力;natW=0 时该项近零。
  // 这是 DER-lite 常用近似;能量式本身不变。O(n)/步,relax/step 默认用此。
  function forcesAnalytic(parts = {}) {
    computeFrames();
    const F = new Float64Array(3 * (n + 1)), tau = new Float64Array(n);
    if (parts.stretch !== false) for (let i = 0; i < n; i++) {
      const f = EA / l0[i] * (elA[i] - l0[i]); // dE/dl
      for (let k = 0; k < 3; k++) {
        F[3 * i + k] += f * tA[3 * i + k];
        F[3 * i + 3 + k] -= f * tA[3 * i + k];
      }
    }
    for (let i = 1; i < n; i++) {
      const lbar = (l0[i - 1] + l0[i]) / 2;
      const a = [tA[3 * i - 3], tA[3 * i - 2], tA[3 * i - 1]];
      const b = [tA[3 * i], tA[3 * i + 1], tA[3 * i + 2]];
      const sAB = Math.max(-0.999999, dot(a, b)), f = 2 / (1 + sAB);
      const kb = mul(cross(a, b), f);
      const d1a = [d1A[3 * i - 3], d1A[3 * i - 2], d1A[3 * i - 1]];
      const d2a = [d2A[3 * i - 3], d2A[3 * i - 2], d2A[3 * i - 1]];
      const d1b = [d1A[3 * i], d1A[3 * i + 1], d1A[3 * i + 2]];
      const d2b = [d2A[3 * i], d2A[3 * i + 1], d2A[3 * i + 2]];
      if (parts.bend !== false) {
        const w1 = (dot(kb, d2a) + dot(kb, d2b)) / 2;
        const w2 = -(dot(kb, d1a) + dot(kb, d1b)) / 2;
        const [k1, k2] = Array.isArray(natW?.[0]) ? natW[i] : (natW ?? [0, 0]);
        const r1 = w1 - k1 * lbar, r2 = w2 - k2 * lbar;
        const cE = EI / lbar;
        // dE/dkb(标架固定):w1,w2 对 kb 线性
        const gkb = [0, 1, 2].map(k => cE * (r1 * (d2a[k] + d2b[k]) / 2 - r2 * (d1a[k] + d1b[k]) / 2));
        // J_a^T gkb = f*(b x gkb) - b*(kb.gkb)/(1+s);J_b^T gkb = -f*(a x gkb) - a*(kb.gkb)/(1+s)
        const kg = dot(kb, gkb) / (1 + sAB);
        const ga = sub(mul(cross(b, gkb), f), mul(b, kg));   // dE/da
        const gb = sub(mul(cross(a, gkb), -f), mul(a, kg));  // dE/db
        // 链到顶点:dE/dx_{i} += -(I-aa^T)/el_{i-1} ga + (I-bb^T)/el_i gb 的负号见下
        const proj = (t, gv, el) => mul(sub(gv, mul(t, dot(t, gv))), 1 / el);
        const pa = proj(a, ga, elA[i - 1]), pb = proj(b, gb, elA[i]);
        for (let k = 0; k < 3; k++) {
          F[3 * (i - 1) + k] += pa[k];       // x_{i-1}: -(-pa) 力=-dE/dx
          F[3 * i + k] += -pa[k] + pb[k];
          F[3 * i + 3 + k] += -pb[k];
        }
        // theta 力矩(弯曲部分,精确):dd1/dth=d2, dd2/dth=-d1
        tau[i - 1] -= cE * (r1 * (-dot(kb, d1a) / 2) + r2 * (-dot(kb, d2a) / 2));
        tau[i] -= cE * (r1 * (-dot(kb, d1b) / 2) + r2 * (-dot(kb, d2b) / 2));
      }
      if (parts.twist !== false) {
        const dm = theta[i] - theta[i - 1] - natM * lbar;
        const tt = GJ / lbar * dm;
        tau[i - 1] += tt; tau[i] -= tt;
      }
    }
    return { F, tau };
  }
  // opts: gravity[3], damping(1/s), pins:Set 顶点号, pinTheta:Set 边号,
  // pointForces:[{index,force[3]}], pointTorques:[{edge,torque}]
  function step(dt, opts = {}) {
    guard(dt > 0, 'dt>0');
    // 拉伸波速 CFL:显式积分 dt 须 < l0/sqrt(EA/rhoA),自动子步(上限声明:
    // 超上限仍不稳定,应改 minimize 准静态或降 EA/升 rhoA;生产用隐式积分)
    const cfl = 0.15 * Math.min(...l0) / Math.sqrt(EA / rhoA);
    const sub = opts.substeps ?? Math.min(400, Math.max(1, Math.ceil(dt / cfl)));
    if (sub > 1) { let e; for (let s = 0; s < sub; s++) e = step(dt / sub, { ...opts, substeps: 1 }); return e; }
    const g = opts.gravity ?? [0, 0, 0], damp = Math.exp(-(opts.damping ?? 0) * dt);
    const pins = opts.pins ?? new Set(), pinTheta = opts.pinTheta ?? new Set();
    const t0old = frames().t[0];
    const { F, tau } = forces();
    for (const pf of opts.pointForces ?? [])
      for (let k = 0; k < 3; k++) F[3 * pf.index + k] += pf.force[k];
    for (const pt of opts.pointTorques ?? []) tau[pt.edge] += pt.torque;
    for (let i = 0; i <= n; i++) {
      if (pins.has(i)) { v.fill(0, 3 * i, 3 * i + 3); continue; }
      for (let k = 0; k < 3; k++) {
        v[3 * i + k] = (v[3 * i + k] + dt * (F[3 * i + k] / mass[i] + g[k])) * damp;
        x[3 * i + k] += dt * v[3 * i + k];
      }
    }
    for (let i = 0; i < n; i++) {
      if (pinTheta.has(i)) { omega[i] = 0; continue; }
      const Ii = Math.max(1e-12, twistInertiaPerLen * l0[i]);
      omega[i] = (omega[i] + dt * tau[i] / Ii) * damp;
      theta[i] += dt * omega[i];
    }
    // 参考种子随边 0 切向平行移动(时间方向零参考扭转,DER 标准做法)
    refDir = norm(transport(refDir, t0old, frames().t[0]));
    return energy();
  }
  // 准静态平衡:最小化总势能 U=E - sum F.x - sum tau*theta(L-BFGS 两循环
  // 递推+Armijo 回溯;EA/EI 病态比下最速下降不可用)。悬臂/螺旋松弛走此路,
  // 不与显式积分的 CFL 硬碰。
  function minimize(opts = {}) {
    const pins = opts.pins ?? new Set(), pinTheta = opts.pinTheta ?? new Set();
    const maxIter = opts.maxIter ?? 500, tol = opts.tol ?? 1e-7, M = 10;
    const potential = () => {
      let U = energy().total;
      for (const pf of opts.pointForces ?? [])
        for (let k = 0; k < 3; k++) U -= pf.force[k] * x[3 * pf.index + k];
      for (const pt of opts.pointTorques ?? []) U -= pt.torque * theta[pt.edge];
      return U;
    };
    const grad = () => {
      const { F, tau } = forces();
      const g = new Float64Array(3 * (n + 1) + n);
      for (let k = 0; k < 3 * (n + 1); k++) g[k] = -F[k];
      for (const pf of opts.pointForces ?? [])
        for (let k = 0; k < 3; k++) g[3 * pf.index + k] -= pf.force[k];
      for (let i = 0; i < n; i++) g[3 * (n + 1) + i] = -tau[i];
      for (const pt of opts.pointTorques ?? []) g[3 * (n + 1) + pt.edge] -= pt.torque;
      for (const i of pins) g.fill(0, 3 * i, 3 * i + 3);
      for (const i of pinTheta) g[3 * (n + 1) + i] = 0;
      return g;
    };
    const applyDir = (d, alpha) => {
      for (let k = 0; k < 3 * (n + 1); k++) x[k] += alpha * d[k];
      for (let i = 0; i < n; i++) theta[i] += alpha * d[3 * (n + 1) + i];
    };
    let U = potential(), g = grad(), it = 0;
    const S = [], Y = [];
    for (; it < maxIter; it++) {
      const gn = Math.hypot(...g);
      if (gn < tol) break;
      // L-BFGS 方向 d=-H g
      const q = Float64Array.from(g), alphas = [];
      for (let j = S.length - 1; j >= 0; j--) {
        const rho = 1 / Y[j].reduce((a, yv, k) => a + yv * S[j][k], 0);
        const a = rho * S[j].reduce((acc, sv, k) => acc + sv * q[k], 0);
        alphas[j] = a;
        for (let k = 0; k < q.length; k++) q[k] -= a * Y[j][k];
      }
      let gamma = 1;
      if (S.length) {
        const j = S.length - 1;
        gamma = S[j].reduce((a, sv, k) => a + sv * Y[j][k], 0) /
          Math.max(1e-18, Y[j].reduce((a, yv) => a + yv * yv, 0));
      }
      const d = q.map(vv => -gamma * vv);
      for (let j = 0; j < S.length; j++) {
        const rho = 1 / Y[j].reduce((a, yv, k) => a + yv * S[j][k], 0);
        const beta = rho * Y[j].reduce((acc, yv, k) => acc + yv * d[k], 0);
        for (let k = 0; k < d.length; k++) d[k] += S[j][k] * (alphas[j] - beta);
      }
      for (const i of pins) d.fill(0, 3 * i, 3 * i + 3);
      for (const i of pinTheta) d[3 * (n + 1) + i] = 0;
      const gd = g.reduce((a, gv, k) => a + gv * d[k], 0);
      if (!(gd < 0)) { S.length = 0; Y.length = 0; continue; } // 非下降:清历史重试
      let a = 1, okStep = false;
      for (let bt = 0; bt < 60; bt++) {
        applyDir(d, a);
        const U2 = potential();
        if (U2 <= U + 1e-4 * a * gd) {
          const g2 = grad();
          const sk = d.map(vv => a * vv), yk = g2.map((gv, k) => gv - g[k]);
          if (sk.reduce((acc, sv, k) => acc + sv * yk[k], 0) > 1e-14) {
            S.push(sk); Y.push(yk);
            if (S.length > M) { S.shift(); Y.shift(); }
          }
          U = U2; g = g2; okStep = true; break;
        }
        applyDir(d, -a); a *= 0.5;
      }
      if (!okStep) break;
    }
    v.fill(0); omega.fill(0);
    return { iterations: it, potential: U, gradNorm: Math.hypot(...g), energy: energy() };
  }
  // 准静态松弛(动力学松弛+不可伸长投影):弯曲/扭转力显式积分,拉伸改为
  // 边长距离约束 Gauss-Seidel 投影(XPBD 式),绕开 EA 病态刚度。平衡态与
  // minimize 同一势能极小(约束流形上),收敛判据 max|v| 与投影残差。
  function relax(opts = {}) {
    const pins = opts.pins ?? new Set(), pinTheta = opts.pinTheta ?? new Set();
    const dt = opts.dt ?? 0.001, maxSteps = opts.maxSteps ?? 4000;
    const dampF = Math.exp(-(opts.damping ?? 2) * dt), projIter = opts.projIter ?? 30;
    const g = opts.gravity ?? [0, 0, 0];
    v.fill(0); omega.fill(0);
    let steps = 0, maxV = Infinity;
    const xOld = new Float64Array(x.length);
    for (; steps < maxSteps; steps++) {
      xOld.set(x);
      const { F, tau } = (opts.forceMode ?? 'ad') === 'numeric'
        ? forcesNumeric(1e-6, { stretch: false })
        : opts.forceMode === 'analytic' ? forcesAnalytic({ stretch: false })
        : forces(1e-6, { stretch: false });
      for (const pf of opts.pointForces ?? [])
        for (let k = 0; k < 3; k++) F[3 * pf.index + k] += pf.force[k];
      for (const pt of opts.pointTorques ?? []) tau[pt.edge] += pt.torque;
      maxV = 0;
      for (let i = 0; i <= n; i++) {
        if (pins.has(i)) { v.fill(0, 3 * i, 3 * i + 3); continue; }
        for (let k = 0; k < 3; k++) {
          v[3 * i + k] = (v[3 * i + k] + dt * (F[3 * i + k] / mass[i] + g[k])) * dampF;
          x[3 * i + k] += dt * v[3 * i + k];
        }
        maxV = Math.max(maxV, Math.hypot(v[3 * i], v[3 * i + 1], v[3 * i + 2]));
      }
      for (let i = 0; i < n; i++) {
        if (pinTheta.has(i)) { omega[i] = 0; continue; }
        // theta 人工惯量(准静态松弛的数值参数,非物理量):真实扭转惯量极小,
        // 显式积分必爆;放大惯量只改松弛路径不改平衡态
        const Ii = Math.max(twistInertiaPerLen * l0[i], opts.thetaInertia ?? 0.02);
        omega[i] = (omega[i] + dt * tau[i] / Ii) * dampF;
        theta[i] += dt * omega[i];
      }
      // 边长投影(逆质量加权,pin 逆质量 0)
      for (let it = 0; it < projIter; it++) {
        let maxErr = 0;
        for (let i = 0; i < n; i++) {
          const dx = x[3 * i + 3] - x[3 * i], dy = x[3 * i + 4] - x[3 * i + 1], dz = x[3 * i + 5] - x[3 * i + 2];
          const l = Math.hypot(dx, dy, dz) || 1e-12, err = (l - l0[i]) / l;
          maxErr = Math.max(maxErr, Math.abs(l - l0[i]));
          const wi = pins.has(i) ? 0 : 1 / mass[i], wj = pins.has(i + 1) ? 0 : 1 / mass[i + 1];
          const ws = wi + wj; if (!ws) continue;
          const ci = err * wi / ws, cj = err * wj / ws;
          x[3 * i] += dx * ci; x[3 * i + 1] += dy * ci; x[3 * i + 2] += dz * ci;
          x[3 * i + 3] -= dx * cj; x[3 * i + 4] -= dy * cj; x[3 * i + 5] -= dz * cj;
        }
        if (maxErr < 1e-10) break;
      }
      // XPBD 速度回写:投影后的位移定义速度(否则投影与速度互相打架发散)
      maxV = 0;
      for (let i = 0; i <= n; i++) {
        if (pins.has(i)) continue;
        for (let k = 0; k < 3; k++) v[3 * i + k] = (x[3 * i + k] - xOld[3 * i + k]) / dt;
        maxV = Math.max(maxV, Math.hypot(v[3 * i], v[3 * i + 1], v[3 * i + 2]));
      }
      if (maxV < (opts.tolV ?? 1e-4) && steps > 50) { steps++; break; }
    }
    v.fill(0); omega.fill(0);
    return { steps, maxV, energy: energy() };
  }
  function kinetic() {
    let ke = 0;
    for (let i = 0; i <= n; i++)
      ke += 0.5 * mass[i] * (v[3 * i] ** 2 + v[3 * i + 1] ** 2 + v[3 * i + 2] ** 2);
    for (let i = 0; i < n; i++) ke += 0.5 * twistInertiaPerLen * l0[i] * omega[i] ** 2;
    return ke;
  }
  function momentum() {
    const p = [0, 0, 0];
    for (let i = 0; i <= n; i++) for (let k = 0; k < 3; k++) p[k] += mass[i] * v[3 * i + k];
    return p;
  }
  const totalMass = [...mass].reduce((a, b) => a + b, 0);
  return {
    n, x, v, theta, omega, l0, mass, totalMass, EA, EI, GJ,
    points: () => Array.from({ length: n + 1 }, (_, i) => P(i)),
    frames, energy, forces, forcesNumeric, forcesAnalytic, step, minimize, relax, kinetic, momentum,
    get refDir() { return refDir.slice(); },
  };
}
// 直杆点列助手(沿 dir,总长 L,n 边)
export function straightRodPoints(n, L, origin = [0, 0, 0], dir = [1, 0, 0]) {
  const d = norm(dir);
  return Array.from({ length: n + 1 }, (_, i) => add(origin, mul(d, L * i / n)));
}
// 解析螺旋点列:半径 R,螺距 pitch(每圈轴向),圈数 turns——自然曲率/扭转
// 校验的解析对照(kappa=R/(R^2+c^2),tau=c/(R^2+c^2),c=pitch/2pi)
export function helixPoints(n, R, pitch, turns, origin = [0, 0, 0]) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = turns * 2 * Math.PI * i / n;
    return [origin[0] + R * Math.cos(a), origin[1] + pitch * turns * i / n,
      origin[2] + R * Math.sin(a)];
  });
}
export const makeDerRod = () => ({ createRod, straightRodPoints, helixPoints });
