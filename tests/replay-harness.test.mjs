// replay-harness 纯函数核单测: node tests/replay-harness.test.mjs
// 含 locomotion-system jumperStep 真实回放演示(只 import 不改被测件)。
import { canonicalize, hashString, hashState, validateEvent,
  createEventRecorder, serializeEventTable, parseEventTable,
  bucketEvents, replay, compareReplays, verifyDeterminism }
  from '../adapters/threejs/detail/replay-harness.js';
import { jumperStep } from '../adapters/threejs/systems/locomotion-system.js';
import { purePursuit, curvatureSpeedLimit, spawnSchedule, activateSchedule }
  from '../adapters/threejs/systems/nav-system.js';
import { timingMeter, meterError, holdCharge, softArmor, aoeTelegraph }
  from '../adapters/threejs/detail/gameplay-kernels.js';
import { createChaseCam, chaseStep }
  from '../adapters/threejs/systems/camera-feel.js';
import { walkPhase, footCycle, LEG_PHASES, phaseClock, bellEnv,
  gaitFrequency } from '../adapters/threejs/detail/leg-locomotion.js';
let pass = 0, fail = 0;
const ok = (n, c) => { c ? pass++ : (fail++, console.log('FAIL', n)); };
const neg = f => { let t = false; try { f(); } catch { t = true; } return t; };

// ---- 规范化与哈希 ----
ok('key order irrelevant', canonicalize({ b: 1, a: [2, { d: 4, c: 3 }] })
  === canonicalize({ a: [2, { c: 3, d: 4 }], b: 1 }));
ok('hash stable and sensitive', hashState({ x: 1 }) === hashState({ x: 1 })
  && hashState({ x: 1 }) !== hashState({ x: 2 }));
ok('hash hex16', /^[0-9a-f]{16}$/.test(hashString('abc')));
ok('neg zero folds', hashState({ x: -0 }) === hashState({ x: 0 }));
ok('quantize absorbs fp noise', hashState({ x: 0.1 + 0.2 })
  === hashState({ x: 0.3 }));
ok('quantize zero is exact', hashState({ x: 0.1 + 0.2 }, { quantize: 0 })
  !== hashState({ x: 0.3 }, { quantize: 0 }));
ok('typed array state', hashState({ v: new Float32Array([1, 2]) })
  === hashState({ v: [1, 2] }));
ok('nan rejected', neg(() => hashState({ x: NaN })));
ok('function rejected', neg(() => hashState({ f: () => 1 })));
ok('cycle rejected', neg(() => { const o = {}; o.self = o; hashState(o); }));
ok('class instance rejected', neg(() => hashState({ d: new Date(0) })));

// ---- 事件表录制与校验 ----
const rec = createEventRecorder();
rec.record(0.5, 'press', { key: 'jump' });
rec.record(0.1, 'axis', { x: 1 });
ok('recorder length and copy', rec.length === 2
  && rec.table()[0].payload.key === 'jump'
  && rec.table() !== rec.table());
ok('bad t rejected', neg(() => rec.record(-1, 'x'))
  && neg(() => validateEvent({ t: NaN, type: 'x' })));
ok('bad type rejected', neg(() => validateEvent({ t: 0, type: '' })));
ok('serialize roundtrip', JSON.stringify(parseEventTable(
  serializeEventTable(rec.table()))) === JSON.stringify(rec.table()));
ok('parse non-array rejected', neg(() => parseEventTable('{}')));

// ---- 落步:边界归属/同歩顺序/越界丢弃显式 ----
const bk = bucketEvents([
  { t: 2 / 60, type: 'edge' },
  { t: 0.001, type: 'early' },
  { t: 0.002, type: 'early2' },
  { t: 9, type: 'late' },
], { dt: 1 / 60, steps: 4 });
ok('boundary event in its step', bk.buckets[2][0].type === 'edge');
ok('same-step order kept', bk.buckets[0].map(e => e.type).join()
  === 'early,early2');
ok('out of range dropped explicit', bk.dropped.length === 1
  && bk.dropped[0].type === 'late');

// ---- 通用回放:计数器 step,两次一致与分歧定位 ----
const counterStep = (s, inputs) => {
  let { n } = s;
  for (const ev of inputs) if (ev.type === 'add') n += ev.payload.by;
  return { n: n + 1 };
};
const counterArgs = { initialState: () => ({ n: 0 }), step: counterStep,
  dt: 0.1, steps: 10,
  events: [{ t: 0.25, type: 'add', payload: { by: 5 } }] };
const det = verifyDeterminism(counterArgs, { runs: 3 });
ok('determinism 3 runs equal', det.equal && det.compared === 11
  && det.first.state.n === 15);
const tampered = replay({ ...counterArgs,
  events: [{ t: 0.35, type: 'add', payload: { by: 5 } }] });
const cmp = compareReplays(det.first, tampered);
ok('divergence located at step after event shift',
  !cmp.equal && cmp.firstDivergenceStep === 3);
ok('length divergence', compareReplays(det.first,
  replay({ ...counterArgs, steps: 8 })).firstDivergenceStep === 9);
ok('initial divergence step0', compareReplays(det.first,
  replay({ ...counterArgs, initialState: () => ({ n: 1 }) }))
  .firstDivergenceStep === 0);
// 闭包藏可变外部状态的假确定性须被抓住
let hidden = 0;
const fake = verifyDeterminism({ initialState: () => ({ n: 0 }),
  step: s => ({ n: s.n + (++hidden) }), dt: 0.1, steps: 3, events: [] });
ok('hidden closure state caught', !fake.equal
  && fake.firstDivergenceStep === 1);
// 原地改状态的 step 也支持
const inPlace = replay({ initialState: () => ({ n: 0 }),
  step: s => { s.n += 2; }, dt: 0.1, steps: 3, events: [] });
ok('in-place step supported', inPlace.state.n === 6
  && inPlace.hashes.length === 4);
ok('bad args rejected', neg(() => replay({ step: null, steps: 1,
  initialState: {} })) && neg(() => replay({ step: counterStep, steps: -1,
  initialState: {} })) && neg(() => verifyDeterminism(counterArgs,
  { runs: 1 })));

// ---- 真实演示:locomotion jumperStep 输入回放 ----
// 事件表:0.10s 按下跳跃、0.25s 松开、1.20s 再按、1.35s 松开;60Hz 固定步 2.5s。
// 状态含 jumper 内部态与积分量 y/vy 与事件计数,全部进哈希。
const JC = { jumpSpeed: 7.5, popSpeed: 2.5, popMax: 1,
  bufferTime: .12, coyoteTime: .1, releaseCut: .45 };
const jumpEvents = [
  { t: 0.10, type: 'jumpDown' }, { t: 0.25, type: 'jumpUp' },
  { t: 1.20, type: 'jumpDown' }, { t: 1.35, type: 'jumpUp' },
];
function jumpStep(state, inputs, ctx) {
  let { held } = state;
  let pressed = false;
  for (const ev of inputs) {
    if (ev.type === 'jumpDown') { pressed = true; held = true; }
    if (ev.type === 'jumpUp') held = false;
  }
  const grounded = state.y <= .001 && state.vy <= 0;
  const r = jumperStep(state.jumper,
    { jumpPressed: pressed, jumpHeld: held, grounded, vy: state.vy },
    JC, ctx.dt);
  let vy = (state.vy + r.jumpSpeed) * r.cutMul - 9.8 * ctx.dt;
  if (state.y <= 0 && vy < 0) vy = 0;
  const y = Math.max(0, state.y + vy * ctx.dt);
  return { jumper: r.state, y, vy, held,
    jumps: state.jumps + (r.events.includes('jump') ? 1 : 0),
    cuts: state.cuts + (r.events.includes('cut') ? 1 : 0),
    apex: Math.max(state.apex, y) };
}
const jumpArgs = { initialState: () => ({ jumper: {}, y: 0, vy: 0,
  held: false, jumps: 0, cuts: 0, apex: 0 }),
  events: jumpEvents, step: jumpStep, dt: 1 / 60, steps: 150 };
const jumpDet = verifyDeterminism(jumpArgs, { runs: 2 });
ok('locomotion replay twice identical hashes', jumpDet.equal
  && jumpDet.compared === 151);
ok('locomotion replay actually jumped twice with cuts',
  jumpDet.first.state.jumps === 2 && jumpDet.first.state.cuts === 2
  && jumpDet.first.state.apex > 1);
// 同一事件表序列化往返后回放哈希不变(落盘再回放同口径)
const jumpRoundtrip = replay({ ...jumpArgs,
  events: parseEventTable(serializeEventTable(jumpEvents)) });
ok('serialized table replays identical',
  compareReplays(jumpDet.first, jumpRoundtrip).equal);
// 篡改第二次按下时刻 +3 步:分歧步应落在该事件步之后不久,不早于原事件步
const jumpTampered = replay({ ...jumpArgs, events: jumpEvents.map(ev =>
  ev.t === 1.20 ? { ...ev, t: 1.25 } : ev) });
const jumpCmp = compareReplays(jumpDet.first, jumpTampered);
ok('tampered press divergence located',
  !jumpCmp.equal && jumpCmp.firstDivergenceStep > Math.floor(1.20 * 60)
  && jumpCmp.firstDivergenceStep <= Math.floor(1.25 * 60) + 1);

// ---- 真实回放四件(2026-12-19 第2轮E组):事件表→两次哈希等→篡改定位 ----
// 口径:每件只 import 不改;状态全进哈希;篡改一事件时刻 +0.1s(6 步),
// 首分歧哈希下标应恰为原事件步+1(该步产出首次不同),不早不晚。
// 这只证固定步下 step 确定性可复现,不证真机帧时/听感/GPU(见
// spec/validation-protocol.md §13 与 astra-gallery-mechanisms §15 第5项)。

// (a) nav-system:纯追踪+曲率限速积分 + 刷怪表激活游标
{
  const path = Array.from({ length: 41 },
    (_, i) => ({ x: i * 2, y: 6 * Math.sin(i / 6) }));
  const table = spawnSchedule({ duration: 6, lanes: 3, rate: 2,
    kinds: [{ kind: 'ice', weight: 1 }, { kind: 'parcel', weight: 3 }] },
    48807);
  const navStep = (s, inputs, ctx) => {
    let cap = s.cap;
    for (const e of inputs) if (e.type === 'cap') cap = e.payload.v;
    const pp = purePursuit({ x: s.x, y: s.y, yaw: s.yaw }, path,
      Math.max(2, 4 + .3 * s.v), { wheelbase: 2.6 });
    const vLim = Math.min(cap, curvatureSpeedLimit(pp.curvature,
      { grip: .8 }));
    const v = s.v + Math.sign(vLim - s.v)
      * Math.min(Math.abs(vLim - s.v), 3 * ctx.dt);
    const yaw = s.yaw + v / 2.6 * Math.tan(pp.steer) * ctx.dt;
    const act = activateSchedule(table, ctx.t + ctx.dt, s.cursor);
    return { x: s.x + v * Math.cos(yaw) * ctx.dt,
      y: s.y + v * Math.sin(yaw) * ctx.dt, yaw, v, cap,
      cursor: act.cursor, spawned: [...s.spawned, ...act.spawned],
      maxSteer: Math.max(s.maxSteer, Math.abs(pp.steer)) };
  };
  const args = { initialState: () => ({ x: 0, y: 0, yaw: 0, v: 0, cap: 6,
      cursor: 0, spawned: [], maxSteer: 0 }),
    events: [{ t: .5, type: 'cap', payload: { v: 10 } },
      { t: 3, type: 'cap', payload: { v: 4 } }],
    step: navStep, dt: 1 / 60, steps: 360 };
  const det2 = verifyDeterminism(args, { runs: 2 });
  const fin = det2.first.state;
  ok('nav pursuit+spawn replay twice identical', det2.equal
    && det2.compared === 361);
  ok('nav replay actually drove and spawned whole table',
    fin.x > 25 && fin.maxSteer > .3 && fin.v === 4
    && fin.spawned.length === table.length && fin.cursor === table.length
    && fin.spawned.some(e => e.kind === 'ice'));
  const tam = replay({ ...args, events: args.events.map(e =>
    e.t === .5 ? { ...e, t: .6 } : e) });
  ok('nav tampered cap divergence at event step+1',
    compareReplays(det2.first, tam).firstDivergenceStep === 31);
}

// (b) gameplay-kernels:时机条按下评级 + 双环充能 + 软装甲 + AoE 预警
{
  const gpStep = (s, inputs, ctx) => {
    let { charge, pool, held, taken } = s;
    const hits = [...s.hits];
    for (const e of inputs) {
      if (e.type === 'press') {
        const pos = timingMeter(ctx.t, { period: 1 });
        hits.push({ ...meterError(pos, .5, { period: 1 }), pos });
      }
      if (e.type === 'hold') held = e.payload.on;
      if (e.type === 'hit') {
        const r = softArmor(e.payload.dmg, pool,
          { poolMax: 100, burstShare: .4, regenPerSec: 5 }, ctx.dt);
        pool = r.pool; taken += r.taken;
      }
    }
    charge = holdCharge(charge, held, ctx.dt);
    const aoe = aoeTelegraph(3, Math.max(0, 2.8 - ctx.t),
      { total: 1.5, urgentAt: .6 });
    return { charge, maxCharge: Math.max(s.maxCharge, charge), pool, held,
      hits, taken, aoeFill: aoe.fill, aoeUrgency: aoe.urgency };
  };
  const args = { initialState: () => ({ charge: 0, maxCharge: 0, pool: 100,
      held: false, hits: [], taken: 0, aoeFill: 0, aoeUrgency: 0 }),
    events: [{ t: .5, type: 'press' },
      { t: .6, type: 'hold', payload: { on: true } },
      { t: 1.5, type: 'press' },
      { t: 1.8, type: 'hit', payload: { dmg: 60 } },
      { t: 2.2, type: 'hold', payload: { on: false } },
      { t: 2.62, type: 'press' }],
    step: gpStep, dt: 1 / 60, steps: 180 };
  const det2 = verifyDeterminism(args, { runs: 2 });
  const fin = det2.first.state;
  ok('gameplay timing replay twice identical', det2.equal
    && det2.compared === 181);
  ok('gameplay replay grades/charge/armor/aoe actually ran',
    fin.hits.map(h => h.grade).join() === 'perfect,perfect,good'
    && fin.maxCharge === 1 && fin.taken > 30 && fin.taken < 60
    && fin.aoeFill === 1 && fin.aoeUrgency === 1);
  const tam = replay({ ...args, events: args.events.map(e =>
    e.t === 1.5 ? { ...e, t: 1.6 } : e) });
  ok('gameplay tampered press divergence at event step+1',
    compareReplays(det2.first, tam).firstDivergenceStep === 91);
}

// (c) camera-feel:chase 弹簧跟随,事件改速度/转率
{
  const camStep = (s, inputs, ctx) => {
    let { speed, yawRate } = s;
    for (const e of inputs) {
      if (e.type === 'speed') speed = e.payload.v;
      if (e.type === 'turn') yawRate = e.payload.r;
    }
    const yaw = s.yaw + yawRate * ctx.dt;
    const pos = [s.pos[0] + Math.sin(yaw) * speed * ctx.dt, 0,
      s.pos[2] + Math.cos(yaw) * speed * ctx.dt];
    const out = chaseStep(s.cam, { pos, yaw, vel: speed, accel: 0 },
      ctx.dt);
    return { cam: s.cam, pos, yaw, speed, yawRate,
      out: { pos: out.pos, lookAt: out.lookAt, roll: out.roll,
        fov: out.fov },
      maxFov: Math.max(s.maxFov, out.fov),
      maxRoll: Math.max(s.maxRoll, Math.abs(out.roll)) };
  };
  const args = { initialState: () => ({ cam: createChaseCam(),
      pos: [0, 0, 0], yaw: 0, speed: 4, yawRate: 0,
      out: { pos: [0, 0, 0], lookAt: [0, 0, 0], roll: 0, fov: 55 },
      maxFov: 55, maxRoll: 0 }),
    events: [{ t: 1, type: 'speed', payload: { v: 14 } },
      { t: 2, type: 'turn', payload: { r: .5 } },
      { t: 3.5, type: 'turn', payload: { r: -.3 } }],
    step: camStep, dt: 1 / 60, steps: 300 };
  const det2 = verifyDeterminism(args, { runs: 2 });
  const fin = det2.first.state;
  ok('camera chase replay twice identical', det2.equal
    && det2.compared === 301);
  ok('camera replay fov/roll/travel actually ran',
    Math.abs(fin.maxFov - 62) < .01 && fin.maxRoll > .05
    && fin.pos[2] > 50 && fin.out.pos.every(Number.isFinite));
  const tam = replay({ ...args, events: args.events.map(e =>
    e.t === 2 ? { ...e, t: 2.1 } : e) });
  ok('camera tampered turn divergence at event step+1',
    compareReplays(det2.first, tam).firstDivergenceStep === 121);
}

// (d) leg-locomotion:位移相位钟 + 双足 footCycle + 相位包络
{
  const gait = LEG_PHASES.walk;
  const foot = p => footCycle(p, gait.duty, { stride: 1.4, lift: .18 });
  const legStep = (s, inputs, ctx) => {
    let speed = s.speed;
    for (const e of inputs) if (e.type === 'speed') speed = e.payload.v;
    const distance = s.distance + speed * ctx.dt;
    const phase = walkPhase(distance, 1.4);
    const feet = gait.phase.map(p => foot(phase + p));
    return { distance, speed, phase, feet,
      env: bellEnv(phaseClock(ctx.t, 1, 2)),
      freq: gaitFrequency(speed, 1.4),
      stanceFlips: s.stanceFlips
        + (feet[0].stance !== s.feet[0].stance ? 1 : 0),
      maxLift: Math.max(s.maxLift, feet[0].y, feet[1].y) };
  };
  const args = { initialState: () => ({ distance: 0, speed: 1.2, phase: 0,
      feet: [foot(0), foot(.5)], env: 0, freq: 0, stanceFlips: 0,
      maxLift: 0 }),
    events: [{ t: 1, type: 'speed', payload: { v: 2.8 } },
      { t: 3, type: 'speed', payload: { v: .7 } }],
    step: legStep, dt: 1 / 60, steps: 300 };
  const det2 = verifyDeterminism(args, { runs: 2 });
  const fin = det2.first.state;
  ok('leg phase-clock replay twice identical', det2.equal
    && det2.compared === 301);
  ok('leg replay cycles/stance/lift actually ran',
    Math.abs(fin.distance - 8.2) < 1e-9 && fin.stanceFlips >= 10
    && fin.maxLift > .17 && fin.phase >= 0 && fin.phase < 1);
  const tam = replay({ ...args, events: args.events.map(e =>
    e.t === 1 ? { ...e, t: 1.1 } : e) });
  ok('leg tampered speed divergence at event step+1',
    compareReplays(det2.first, tam).firstDivergenceStep === 61);
}

// ---- 第8轮量级守卫:canonicalize 吸附溢出 ----
// 旧版 1e308/1.7e308 都序列化成 "Infinity" 哈希碰撞;溢出原样 String(v)。
ok('R8 canonicalize huge finite no Infinity collision',
  canonicalize({ x: 1e308 }) === '{"x":1e+308}'
  && canonicalize({ x: -1e308 }) === '{"x":-1e+308}'
  && hashState({ x: 1e308 }) !== hashState({ x: 1.7e308 })
  && hashState({ x: 1e308 }) === hashState({ x: 1e308 }));
ok('R8 canonicalize quantize guards',
  neg(() => canonicalize({ x: 1 }, { quantize: Infinity }))
  && canonicalize({ x: 1 }, { quantize: 1e-320 }) === '{"x":1}'
  && canonicalize({ x: 2 }, { quantize: 1e-320 }) === '{"x":2}');

// ---- C线回归:typed array 初态值传/工厂同哈希,step 读到真 typed array ----
{ const a = replay({ initialState: { v: new Float32Array([1, 2]) },
    step: s => ({ v: new Float32Array([s.v[0] + 1, s.v[1]]) }), steps: 2 });
  const b = replay({ initialState: () => ({ v: new Float32Array([1, 2]) }),
    step: s => ({ v: new Float32Array([s.v[0] + 1, s.v[1]]) }), steps: 2 });
  ok('C typed-array init value==factory hash',
    JSON.stringify(a.hashes) === JSON.stringify(b.hashes)
    && a.state.v instanceof Float32Array && a.state.v[0] === 3);
  const c = replay({ initialState: { v: new Float32Array([1]) },
    step: s => { s.v[0] = 99; }, steps: 1, collectStates: true });
  ok('C collectStates typed-array snapshot isolated',
    c.states[0].v instanceof Float32Array && c.states[0].v[0] === 1); }

// ---- C线变异补测:R-M7 同 t 事件保持录制序 ----
{ const bk2 = bucketEvents([
    { t: 0.5, type: 'first' }, { t: 0.5, type: 'second' },
    { t: 0.5, type: 'third' }], { dt: 1 / 60, steps: 60 });
  ok('C same-t events keep record order',
    bk2.buckets[30].map(e => e.type).join() === 'first,second,third'); }

console.log((fail ? 'FAIL' : 'PASS') + ' replay-harness '
  + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
