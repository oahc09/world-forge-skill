// der-rod 单测: node tests/der-rod.test.mjs
import { createRod, straightRodPoints, helixPoints }
  from '../adapters/threejs/systems/der-rod.js';
let pass = 0, fail = 0;
const ok = (n, c) => { c ? pass++ : (fail++, console.log('FAIL', n)); };
const near = (a, b, e) => Math.abs(a - b) < e;

// AD 精确梯度 vs 数值梯度(弯+扭+自然曲率全开的构型)
{
  const rod = createRod({ points: helixPoints(24, 0.35, 0.5, 1.5), EA: 2000, EI: 1, GJ: 0.8,
    naturalCurvature: [1.2, 0.4], naturalTwistRate: 0.5 });
  for (let i = 0; i < 24; i++) rod.theta[i] = 0.3 * Math.sin(i * 0.7);
  const num = rod.forcesNumeric(), ad = rod.forces();
  let e = 0, r = 0, et = 0, rt = 0;
  for (let k = 0; k < num.F.length; k++) { e = Math.max(e, Math.abs(num.F[k] - ad.F[k])); r = Math.max(r, Math.abs(num.F[k])); }
  for (let k = 0; k < num.tau.length; k++) { et = Math.max(et, Math.abs(num.tau[k] - ad.tau[k])); rt = Math.max(rt, Math.abs(num.tau[k])); }
  ok('AD grad = numeric grad (F)', e / r < 1e-5);
  ok('AD grad = numeric grad (tau)', et / rt < 1e-5);
  // 解析近似力:natW=0 时误差 <1%,tau 精确
  const rod2 = createRod({ points: helixPoints(24, 0.35, 0.5, 1.5), EA: 2000, EI: 1, GJ: 0.8 });
  for (let i = 0; i < 24; i++) rod2.theta[i] = 0.3 * Math.sin(i * 0.7);
  const n2 = rod2.forcesNumeric(), a2 = rod2.forcesAnalytic();
  let e2 = 0, r2 = 0;
  for (let k = 0; k < n2.F.length; k++) { e2 = Math.max(e2, Math.abs(n2.F[k] - a2.F[k])); r2 = Math.max(r2, Math.abs(n2.F[k])); }
  ok('analytic force approx natW=0 <1%', e2 / r2 < 0.01);
}
// 拉伸 Hooke:均匀拉长 1%,端部力 = EA*0.01
{
  const rod = createRod({ points: straightRodPoints(10, 1.01), EA: 1000, EI: 1, GJ: 0.8,
    restLengths: new Array(10).fill(0.1) });
  const { F } = rod.forces();
  ok('stretch Hooke end force', near(Math.abs(F[30]), 10, 0.05));
  ok('stretch energy', near(rod.energy().stretch, 0.5 * 1000 * 0.01 ** 2 * 1, 0.01));
}
// 悬臂梁端部挠度 vs Euler-Bernoulli delta=F L^3/(3EI)
{
  const rod = createRod({ points: straightRodPoints(20, 2), EA: 2e4, EI: 1, GJ: 0.8, rhoA: 0.05 });
  rod.relax({ pins: new Set([0, 1]), pinTheta: new Set([0]),
    pointForces: [{ index: 20, force: [0, -0.05, 0] }], dt: 0.001, damping: 3, maxSteps: 8000 });
  const tip = rod.points()[20], eb = 0.05 * 8 / 3;
  ok('cantilever deflection ~EB (0.85-1.05)', -tip[1] / eb > 0.85 && -tip[1] / eb < 1.05);
  ok('cantilever inextensible', Math.abs(tip[0] - 2) < 0.02);
}
// 扭转:端部力矩 T,平衡扭转梯度 dtheta/ds=T/GJ
{
  const rod = createRod({ points: straightRodPoints(20, 2), EA: 2e4, EI: 1, GJ: 0.8,
    rhoA: 0.05, twistInertiaPerLen: 0.01 });
  const pins = new Set(Array.from({ length: 21 }, (_, i) => i));
  for (let s = 0; s < 4000; s++)
    rod.step(0.002, { damping: 3, pins, pinTheta: new Set([0]), substeps: 1, // 位置全钉,拉伸 CFL 不适用
      pointTorques: [{ edge: 19, torque: 0.1 }] });
  const grad = (rod.theta[19] - rod.theta[0]) / 1.9;
  ok('twist gradient = T/GJ', near(grad, 0.1 / 0.8, 0.002));
}
// 自由杆能量守恒(辛积分漂移有界)+动量守恒(内力平移不变)
{
  const pts = straightRodPoints(16, 1.6);
  pts.forEach((p, i) => p[1] = 0.12 * Math.sin(i / 16 * Math.PI));
  const rod = createRod({ points: pts, EA: 800, EI: 0.3, GJ: 0.25, rhoA: 0.2 });
  const E0 = rod.energy().total + rod.kinetic();
  let maxDrift = 0;
  for (let s = 0; s < 3000; s++) {
    rod.step(0.0002, {});
    maxDrift = Math.max(maxDrift, Math.abs(rod.energy().total + rod.kinetic() - E0) / E0);
  }
  ok('free rod energy drift <1%', maxDrift < 0.01);
  ok('momentum conserved', rod.momentum().every(v => Math.abs(v) < 1e-9));
}
// 自然曲率/扭转 -> 螺旋:解析螺旋处能量近零,直杆松弛成螺旋能量大降
{
  const R = 0.3, pitch = 0.4, c = pitch / (2 * Math.PI), den = R * R + c * c;
  const kappa = R / den, tau = c / den;
  const helix = createRod({ points: helixPoints(60, R, pitch, 3), EA: 2e4, EI: 1, GJ: 0.8,
    naturalCurvature: [kappa, 0], naturalTwistRate: -tau });
  for (let i = 0; i < 60; i++) helix.theta[i] = 1.45 - tau * i * helix.l0[0];
  const Eh = helix.energy().total;
  const L = helix.l0.reduce((a, b) => a + b, 0);
  const straight = createRod({ points: straightRodPoints(30, L), EA: 2e4, EI: 1, GJ: 0.8,
    naturalCurvature: [kappa, 0], naturalTwistRate: -tau, rhoA: 0.05 });
  const E0 = straight.energy().total;
  ok('analytic helix near-zero energy', Eh < 0.02 * E0);
  const r = straight.relax({ pins: new Set([0, 1]), pinTheta: new Set([0]),
    dt: 0.0012, damping: 6, maxSteps: 6000, tolV: 3e-3 });
  const pts = straight.points();
  const endDist = Math.hypot(...pts[30].map((v, i) => v - pts[0][i]));
  ok('straight relaxes to coil (E drop >90%)', r.energy.total < 0.1 * E0);
  ok('coil end distance << length', endDist < 0.35 * L);
}
console.log(`der-rod ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
