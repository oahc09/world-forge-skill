// portal-gates 单测: node tests/portal-gates.test.mjs
import { makeGateFrame, makeGate, rayGateHit, gateCrossings, parityAt,
  transformRayThroughGate, applyGateState, traceRay }
  from '../adapters/threejs/systems/portal-gates.js';
let pass = 0, fail = 0;
const ok = (n, c) => { c ? pass++ : (fail++, console.log('FAIL', n)); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

const gate = makeGate(makeGateFrame([0, 0.2, 0], [0, 0, 1]), { halfW: 0.7, halfH: 1.0 });
const gate2 = makeGate(makeGateFrame([0, 0.2, -4], [0, 0, 1]), { halfW: 0.7, halfH: 1.0 });

// 奇偶门:穿/不穿/命中后不计/双门回昼/孔径外/掠射
ok('parity through =1', parityAt([0, 0.2, 5], [0, 0, -1], [gate]) === 1);
ok('parity miss aperture =0', parityAt([2, 0.2, 5], [0, 0, -1], [gate]) === 0);
ok('parity gate behind hit not counted', parityAt([0, 0.2, 5], [0, 0, -1], [gate], 3) === 0);
ok('parity two gates =0 (back to day)', parityAt([0, 0.2, 5], [0, 0, -1], [gate, gate2]) === 0);
ok('parity base flips', parityAt([0, 0.2, 5], [0, 0, -1], [gate], Infinity, 1) === 0);
ok('grazing parallel no hit', rayGateHit([0, 0.2, 0.5], [1, 0, 0], gate) === null);
ok('crossings sorted by t', (() => {
  const cs = gateCrossings([0, 0.2, 5], [0, 0, -1], [gate2, gate]);
  return cs.length === 2 && cs[0].t < cs[1].t;
})());
ok('circular aperture', (() => {
  const cg = makeGate(makeGateFrame([0, 0, 0], [0, 0, 1]), { radius: 0.5 });
  return parityAt([0.3, 0.3, 5], [0, 0, -1], [cg]) === 1 &&
    parityAt([0.45, 0.45, 5], [0, 0, -1], [cg]) === 0;
})());

// 状态变换门:刚性(保距/保角)、对合 A->B->A 恒等、通量守恒
{
  const A = makeGate(makeGateFrame([0, 0, 0], [0, 0, 1]), {});
  const B = makeGate(makeGateFrame([5, 1, -3], [1, 0, 0]), {});
  const mkRay = (o, d) => ({ origin: o, dir: d.map(v => v / Math.hypot(...d)) });
  const r1 = mkRay([0.2, 0.3, 0], [0.1, 0.2, -1]);
  const r2 = mkRay([-0.4, 0.1, 0], [-0.2, 0.05, -1]);
  const o1 = transformRayThroughGate(r1, A, B), o2 = transformRayThroughGate(r2, A, B);
  const dBefore = Math.hypot(...r1.origin.map((v, i) => v - r2.origin[i]));
  const dAfter = Math.hypot(...o1.origin.map((v, i) => v - o2.origin[i]));
  ok('gate transform rigid (distance preserved)', near(dBefore, dAfter, 1e-12));
  const cosBefore = r1.dir.reduce((s, v, i) => s + v * r2.dir[i], 0);
  const cosAfter = o1.dir.reduce((s, v, i) => s + v * o2.dir[i], 0);
  ok('gate transform rigid (angle preserved)', near(cosBefore, cosAfter, 1e-12));
  ok('gate transform unit dir', near(Math.hypot(...o1.dir), 1, 1e-12));
  const back = transformRayThroughGate(o1, B, A);
  ok('A->B->A involution identity',
    back.origin.every((v, i) => near(v, r1.origin[i], 1e-12)) &&
    back.dir.every((v, i) => near(v, r1.dir[i], 1e-12)));
  // 状态:phase 平移取模,双穿回原时段,throughput 守恒/衰减
  let st = { phase: 0, throughput: 1, crossings: 0 };
  st = applyGateState(st, A); ok('phase day->night', near(st.phase, 0.5) && st.throughput === 1);
  st = applyGateState(st, A); ok('phase night->day wrap', near(st.phase, 0) && st.crossings === 2);
  const lossy = makeGate(A.frame, {}, { transmission: 0.8 });
  ok('throughput scales', near(applyGateState({ phase: 0, throughput: 1, crossings: 0 }, lossy).throughput, 0.8));
}

// 参考光追:奇偶门内夜/门外昼,bypass 面板对照,传送门命中出口侧物体
{
  const scene = { spheres: [{ c: [0, 0.1, -5], r: 1.1, albedo: [0.8, 0.35, 0.25] }],
    groundY: -1.2, gates: [gate] };
  const through = traceRay(scene, [0, 0.3, 6], [0, 0, -1], { mode: 'parity' });
  ok('parity trace through gate = night', through.state.phase === 0.5 && through.state.crossings === 1);
  const side = traceRay(scene, [2.6, 0.3, 6], [0, 0, -1], { mode: 'parity' });
  ok('parity trace beside gate = day sky', side.state.phase === 0 && side.color[2] > 0.7);
  const bypass = traceRay(scene, [0, 0.3, 6], [0, 0, -1], { mode: 'bypass' });
  ok('bypass gate is opaque panel', bypass.hit === 'gate-panel');
  ok('night darker than day', through.color[0] < 0.2);

  const entry = makeGate(makeGateFrame([0, 0.2, 0], [0, 0, 1]), { halfW: 0.7, halfH: 1.0 });
  const exit = makeGate(makeGateFrame([4, 0.2, -2], [1, 0, 0]), { halfW: 0.7, halfH: 1.0 });
  entry.pair = exit; exit.pair = entry;
  const tScene = { spheres: [{ c: [8, 0.3, -2], r: 1.0, albedo: [0.85, 0.3, 0.25] }],
    groundY: -1.2, gates: [entry, exit] };
  const tele = traceRay(tScene, [0, 0.3, 6], [0, 0, -1], { mode: 'teleport' });
  ok('teleport ray hits exit-side sphere', tele.hit === 'surface' && tele.state.crossings === 1);
  ok('teleport state phase shifted', tele.state.phase === 0.5 && tele.state.throughput === 1);
  const noTele = traceRay(tScene, [0, 0.3, 6], [0, 0, -1], { mode: 'bypass' });
  ok('teleport bypass blocked by panel', noTele.hit === 'gate-panel');
}
console.log(`portal-gates ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
