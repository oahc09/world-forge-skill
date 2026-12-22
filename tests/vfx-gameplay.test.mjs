// vfx-gameplay 纯核单测: 生命周期真值 / 判定-视觉同几何 / scrub 纯函数
// node tests/vfx-gameplay.test.mjs
import {
  telegraphState, telegraphContains, telegraphFillScale,
  beamState, slashState, projectileState, VFX_GAMEPLAY_KINDS,
  impactFrameState, impactTimeWarp, wakeSamples, fogFieldAt,
  blackHoleRadii, blackHoleContains, lensDeflection, spiralInfall,
  blackHoleState, runeEruptionState, volleySchedule, volleyState,
  VFX_GAMEPLAY_KINDS_ALL, BLACK_HOLE_LENS_GLSL,
  makeBeam, makeGroundFog, makeBlackHole, makeRuneEruption, makeTelegraph,
} from '../adapters/threejs/systems/vfx-gameplay.js';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  cond ? pass++ : (fail++, console.log('FAIL', name, extra));
};
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

// telegraph: fill 单调, 面积口径, 相位边界
let mono = true, prev = -1;
for (let t = 0; t <= 1.2; t += 0.05) {
  const s = telegraphState(t, { duration: 1.2 });
  if (s.fill < prev) mono = false;
  prev = s.fill;
}
ok('telegraph fill monotonic', mono);
ok('telegraph fill mid', near(telegraphState(0.6, { duration: 1.2 }).fill, 0.5));
ok('telegraph fire phase', telegraphState(1.25, { duration: 1.2 }).phase === 'fire');
ok('telegraph done', telegraphState(2, { duration: 1.2 }).alpha === 0);
ok('telegraph idle', telegraphState(-1).phase === 'idle');
// circle 填色面积 = fill: 半径比 sqrt
ok('circle fill area', near(telegraphFillScale('circle', 0.25) ** 2, 0.25));
ok('sector fill linear', telegraphFillScale('sector', 0.25) === 0.25);

// 判定真值 = 视觉外框几何
ok('circle inside', telegraphContains('circle', { radius: 2 }, 1.9, 0));
ok('circle outside', !telegraphContains('circle', { radius: 2 }, 2.1, 0));
ok('sector centerline', telegraphContains('sector', { radius: 3, angle: 1.2 }, 2.5, 0));
ok('sector off-angle', !telegraphContains('sector', { radius: 3, angle: 1.2 }, 0.5, 2.5));
ok('sector behind', !telegraphContains('sector', { radius: 3, angle: 1.2 }, -1, 0));
ok('rect inside', telegraphContains('rect', { length: 4, width: 1.6 }, 3.9, 0.79));
ok('rect side out', !telegraphContains('rect', { length: 4, width: 1.6 }, 2, 0.81));
ok('rect behind out', !telegraphContains('rect', { length: 4, width: 1.6 }, -0.1, 0));

// beam: 蓄力无束, 发射过冲, 消散归零
ok('beam charge no width', beamState(0.2).width === 0 && beamState(0.2).orb > 0);
ok('beam orb grows', beamState(0.4).orb > beamState(0.1).orb);
const fire0 = beamState(0.45 + 0.08);
ok('beam overshoot', fire0.width > 1.2, fire0.width);
ok('beam sustain ~1', Math.abs(beamState(0.45 + 0.6).width - 1) < 0.06);
ok('beam impact on', beamState(0.6).impact === 1);
ok('beam done', beamState(5).phase === 'done' && beamState(5).alpha === 0);

// slash: head 单调到 1, 先快后慢 (前半程走过半)
mono = true; prev = -1;
for (let t = 0; t <= 0.42; t += 0.03) {
  const h = slashState(t).head;
  if (h < prev) mono = false;
  prev = h;
}
ok('slash head monotonic', mono);
ok('slash fast start', slashState(0.21).head > 0.7, slashState(0.21).head);
ok('slash done', slashState(2).alpha === 0);

// projectile: 相位序 flight->impact->residue->done, 残留渐暗
ok('proj flight', projectileState(0.4).phase === 'flight'
  && near(projectileState(0.4).u, 0.5));
ok('proj impact flash decays',
  projectileState(0.85).flash > projectileState(1.05).flash);
ok('proj mark appears', projectileState(1.0).mark > 0.9);
ok('proj residue decays',
  projectileState(1.5).mark > projectileState(3.0).mark);
ok('proj done', projectileState(9).phase === 'done');

// scrub 纯函数: 同 t 多次求值深相等 (倒带一致)
for (const [name, fn, t] of [
  ['telegraph', telegraphState, 0.77], ['beam', beamState, 0.63],
  ['slash', slashState, 0.19], ['projectile', projectileState, 0.95]]) {
  ok(name + ' scrub pure',
    JSON.stringify(fn(t)) === JSON.stringify(fn(t)));
}
ok('kinds listed', VFX_GAMEPLAY_KINDS.length === 4);


// ---- 候选五族 ----
// 冲击帧: freeze 时钟近停+闪白峰, release 恢复, done 全零
ok('impact freeze slow', impactFrameState(0.03).timeScale < 0.1
  && impactFrameState(0.03).phase === 'freeze');
ok('impact flash peak early', impactFrameState(0.001).flash > 0.9);
ok('impact release recovers',
  impactFrameState(0.3).timeScale > impactFrameState(0.12).timeScale);
ok('impact done', impactFrameState(2).timeScale === 1
  && impactFrameState(2).flash === 0);
// 时间弯折: 事件内斜率=slowScale, 事件后总延迟恒定, 单调
const ev = [{ at: 1, hitStop: 0.1, slowScale: 0.1 }];
ok('warp before', near(impactTimeWarp(0.5, ev), 0.5));
ok('warp inside slope',
  near(impactTimeWarp(1.05, ev) - impactTimeWarp(1.0, ev), 0.005));
ok('warp after delay', near(impactTimeWarp(2, ev), 2 - 0.09));
let wmono = true, wp = -1;
for (let t = 0; t <= 3; t += 0.02) {
  const w = impactTimeWarp(t, [...ev, { at: 2, hitStop: 0.08, slowScale: 0.05 }]);
  if (w < wp - 1e-12) wmono = false;
  wp = w;
}
ok('warp monotonic multi', wmono);

// 贴地雾: 尾迹样本衰减/扩散, 密度凹陷, 位移推离, 无扰动=基底
const path = t => [Math.sin(t * 0.9) * 3, Math.cos(t * 0.7) * 2];
const wakes = wakeSamples(path, 2.0);
ok('wake count', wakes.length === 10);
ok('wake strength decays', wakes[0].strength > wakes[5].strength
  && wakes[5].strength > wakes[9].strength);
ok('wake radius grows', wakes[9].radius > wakes[0].radius);
const head = wakes[0];
const atHead = fogFieldAt(head.x, head.z, 2.0, wakes);
const noWake = fogFieldAt(head.x, head.z, 2.0, []);
ok('fog dent at disturber', atHead.density < noWake.density - 0.2,
  atHead.density + ' vs ' + noWake.density);
const side = fogFieldAt(head.x + 0.5, head.z, 2.0, wakes);
ok('fog push away', side.dx > 0);
ok('fog far unaffected',
  Math.abs(fogFieldAt(30, 30, 2.0, wakes).density
    - fogFieldAt(30, 30, 2.0, []).density) < 1e-9);
ok('fog density bounded', atHead.density >= 0 && noWake.density <= 1);

// 黑洞: 判定=视觉几何, 透镜偏折环附近峰/远衰减/视界内零, 螺旋内收
const radii = blackHoleRadii({});
ok('bh horizon contains', blackHoleContains(radii, 0.4, 0));
ok('bh horizon excludes', !blackHoleContains(radii, 0.7, 0));
ok('bh pull contains disc edge', blackHoleContains(radii, 2.5, 0, 'pull'));
ok('lens zero inside horizon', lensDeflection(0.3, radii) === 0);
ok('lens ring stronger than far',
  lensDeflection(radii.horizon * 1.45, radii) > lensDeflection(4, radii));
ok('lens decays far', lensDeflection(2, radii) > lensDeflection(5, radii));
ok('lens glsl exported', BLACK_HOLE_LENS_GLSL.includes('blackHoleLensUv'));
let spiralOk = true;
for (let seed = 1; seed <= 30; seed++) {
  const p = spiralInfall(seed, 1.7, radii);
  if (p.r < radii.horizon || p.r > radii.pull * 1.01) spiralOk = false;
}
ok('spiral radius in annulus', spiralOk);
ok('bh grow/sustain/collapse',
  blackHoleState(0.35).phase === 'grow'
  && blackHoleState(1.5).phase === 'sustain'
  && blackHoleState(3.6).phase === 'collapse'
  && blackHoleState(9).alpha === 0);

// 法阵喷发: 蓄力 fill 单调+转速升, 喷发柱过冲, 残留渐暗
mono = true; prev = -1;
for (let t = 0; t <= 1.1; t += 0.05) {
  const f = runeEruptionState(t).fill;
  if (f < prev) mono = false;
  prev = f;
}
ok('rune fill monotonic', mono);
ok('rune spin up', runeEruptionState(1.0).spin > runeEruptionState(0.2).spin);
ok('rune pillar overshoot', runeEruptionState(1.1 + 0.19).pillar > 1.1);
ok('rune no pillar in charge', runeEruptionState(0.5).pillar === 0);
ok('rune residue decays',
  runeEruptionState(2.4).mark > runeEruptionState(3.4).mark);
ok('rune done', runeEruptionState(9).alpha === 0);

// 齐射调度: 四模式确定性/计数/时序不变量
for (const mode of ['fan', 'ring', 'wave', 'homing']) {
  const a = volleySchedule({ mode, count: 9, seed: 3 });
  const b = volleySchedule({ mode, count: 9, seed: 3 });
  ok('volley ' + mode + ' deterministic',
    JSON.stringify(a) === JSON.stringify(b) && a.length === 9);
}
const fan = volleySchedule({ mode: 'fan', count: 7 });
ok('fan delays ascending', fan.every((s, i) => i === 0 || s.delay > fan[i - 1].delay));
ok('fan symmetric targets',
  near(fan[0].target[0], -fan[6].target[0]) && near(fan[3].target[0], 0));
const ringS = volleySchedule({ mode: 'ring', count: 8, radius: 2.6 });
ok('ring simultaneous on radius', ringS.every(s => s.delay === 0
  && near(Math.hypot(s.target[0], s.target[1]), 2.6, 1e-9)));
const wave = volleySchedule({ mode: 'wave', count: 9, perWave: 3, waveGap: 0.55 });
ok('wave gaps', wave[3].delay >= 0.55 && wave[6].delay >= 1.1
  && wave[6].target[1] < wave[0].target[1]);
ok('homing flagged', volleySchedule({ mode: 'homing', count: 4 })
  .every(s => s.homing));
ok('homing seed matters',
  JSON.stringify(volleySchedule({ mode: 'homing', count: 4, seed: 1 }))
  !== JSON.stringify(volleySchedule({ mode: 'homing', count: 4, seed: 2 })));
const vs = volleyState(0.5, fan, { flight: 0.85 });
ok('volley state counts', vs.launched >= 5 && vs.landed === 0 && !vs.done);
ok('volley done', volleyState(9, fan).done);
ok('kinds all nine', VFX_GAMEPLAY_KINDS_ALL.length === 9);

// 五族 scrub 纯函数
for (const [name, fn, t] of [
  ['impact', impactFrameState, 0.15], ['bh', blackHoleState, 1.2],
  ['rune', runeEruptionState, 1.3]]) {
  ok(name + ' scrub pure',
    JSON.stringify(fn(t)) === JSON.stringify(fn(t)));
}
ok('spiral scrub pure',
  JSON.stringify(spiralInfall(5, 2.2, radii))
  === JSON.stringify(spiralInfall(5, 2.2, radii)));

// ---- 2026-12-22 深挖: 包络连续性 / spinPhase / 极端参数 / 构建层 ----
// 相位边界连续性 (刻意 snap 除外: 生成 alpha/光束点火/命中切换/
// telegraph fire edge 闪满, 见 spec §1.11.1 清单)
const jumpAt = (fn, b, fields) => {
  const a = fn(b - 1e-7), c = fn(b + 1e-7);
  return Math.max(...fields.map(k => Math.abs(c[k] - a[k])));
};
ok('beam fade continuous default',
  jumpAt(t => beamState(t), 1.35, ['width', 'alpha', 'orb', 'impact']) < 1e-3);
ok('beam fade continuous short fire',
  jumpAt(t => beamState(t, { charge: .2, fire: .05, fade: .3 }), .25,
    ['width', 'alpha', 'orb', 'impact']) < 1e-3);
ok('impact release->done continuous',
  jumpAt(t => impactFrameState(t), .37,
    ['timeScale', 'flash', 'speedLines', 'chroma', 'darken']) < 1e-3);
ok('impact speedLines peak then zero',
  impactFrameState(.23).speedLines > .7
  && impactFrameState(.369).speedLines < .02);
ok('rune erupt->residue continuous',
  jumpAt(t => runeEruptionState(t), 1.95,
    ['pillar', 'glow', 'spin', 'spinPhase', 'mark', 'alpha']) < 1e-3);
ok('rune residue->done continuous',
  jumpAt(t => runeEruptionState(t), 3.75,
    ['pillar', 'glow', 'spinPhase', 'mark', 'alpha']) < 1e-3);
ok('rune pillar decays in residue',
  runeEruptionState(1.96).pillar > .9
  && runeEruptionState(2.8).pillar < runeEruptionState(2.2).pillar
  && runeEruptionState(2.8).pillar > 0);
ok('bh sustain->collapse continuous',
  jumpAt(t => blackHoleState(t), 3.3, ['scale', 'alpha', 'spinPhase']) < 1e-3);
ok('bh collapse->done phase continuous',
  jumpAt(t => blackHoleState(t), 3.85, ['scale', 'alpha', 'spinPhase']) < 1e-3);
// spinPhase 导数 = spin (旋转驱动量, 防 t*spin 疯转/反转回归)
for (const [name, fn, ts] of [
  ['bh', blackHoleState, [.35, 1.5, 3.6]],
  ['rune', runeEruptionState, [.5, 1.4, 2.8]]])
  for (const t of ts) {
    const h = 1e-6;
    const deriv = (fn(t + h).spinPhase - fn(t - h).spinPhase) / (2 * h);
    ok(`${name} spinPhase deriv=spin t=${t}`,
      near(deriv, fn(t).spin, 1e-4), deriv + ' vs ' + fn(t).spin);
  }
ok('rune spinPhase monotonic',
  [0, .5, 1.1, 1.5, 1.95, 2.8, 3.75, 9].every((t, i, a) => i === 0
    || runeEruptionState(t).spinPhase >= runeEruptionState(a[i - 1]).spinPhase));
// telegraph edge 相位=频率积分 (瞬时频率 6+26fill^2, 非 t*freq)
for (const t of [.3, .6, 1.1]) {
  const expect = .55 + .45 * Math.sin(6 * t + 26 * t ** 3 / (3 * 1.44));
  ok('telegraph edge phase integral t=' + t,
    near(telegraphState(t).edge, expect, 1e-12));
}
// 极端参数: 有限 t 永不产 NaN/Infinity
const allFinite = o => Object.values(o)
  .every(v => typeof v !== 'number' || Number.isFinite(v));
for (const [name, s] of [
  ['telegraph NaN dur', telegraphState(.5, { duration: NaN })],
  ['telegraph neg dur', telegraphState(.5, { duration: -1 })],
  ['beam NaN', beamState(.5, { charge: NaN, fire: -1, fade: Infinity })],
  ['slash NaN', slashState(.2, { duration: NaN, fade: -1 })],
  ['proj NaN', projectileState(.5, { flight: NaN, impact: -1 })],
  ['impact NaN', impactFrameState(.05, { hitStop: NaN, slowScale: 5 })],
  ['bh NaN', blackHoleState(.5, { grow: NaN, sustain: -1 })],
  ['rune NaN', runeEruptionState(.5, { charge: NaN, erupt: -1 })],
  ['spiral horizon0', spiralInfall(1, 0, blackHoleRadii({ horizon: 0 }))],
  ['fog radius0', fogFieldAt(0, 0, 0, [{ x: 0, z: 0, radius: 0, strength: 1 }])],
]) ok('extreme finite ' + name, allFinite(s), JSON.stringify(s));
ok('impact slowScale clamped', impactFrameState(.01, { slowScale: 5 }).timeScale === 1
  && impactFrameState(.01, { slowScale: -1 }).timeScale === 0);
ok('warp slowScale>1 clamped no ahead',
  near(impactTimeWarp(2, [{ at: 1, hitStop: .1, slowScale: 2 }]), 2));
ok('warp slowScale<0 clamped flat',
  near(impactTimeWarp(1.05, [{ at: 1, hitStop: .1, slowScale: -1 }]), 1));
ok('warp neg hitStop ignored',
  near(impactTimeWarp(2, [{ at: 1, hitStop: -.1, slowScale: 0 }]), 2));
ok('warp NaN event ignored',
  near(impactTimeWarp(2, [{ at: NaN, hitStop: .1 }]), 2));
ok('wake life0 single finite',
  wakeSamples(t => [t, 0], 1, { life: 0 }).length === 1
  && wakeSamples(t => [t, 0], 1, { life: 0 })[0].strength === 1);
ok('wake step0 falls back decaying',
  wakeSamples(t => [t, 0], 1, { step: 0 })[9].strength
  < wakeSamples(t => [t, 0], 1, { step: 0 })[0].strength);
ok('fog push capped', Math.hypot(
  fogFieldAt(.5, 0, 0, [{ x: 0, z: 0, radius: 1, strength: 1e6 }]).dx,
  fogFieldAt(.5, 0, 0, [{ x: 0, z: 0, radius: 1, strength: 1e6 }]).dz) <= 2);
ok('bh radii pull floor', blackHoleRadii({ horizon: 1, pull: .8 }).pull >= 1.6);
ok('lens neg horizon zero', lensDeflection(1, { horizon: -.5 }) === 0);
ok('lens max at horizon edge not ring',
  lensDeflection(.550001, radii) > lensDeflection(.55 * 1.45, radii));
ok('lens tail ~1/r^2',
  lensDeflection(8, radii) / lensDeflection(4, radii) < .3);
ok('contains neg dims false',
  !telegraphContains('circle', { radius: -2 }, 1, 0)
  && !telegraphContains('sector', { radius: 2, angle: -1 }, 0, 0)
  && !telegraphContains('rect', { length: -4, width: 1 }, -1, 0));
ok('volley perWave0 finite',
  volleySchedule({ mode: 'wave', count: 3, perWave: 0 })
    .every(s => Number.isFinite(s.delay) && s.target.every(Number.isFinite)));
ok('volley count floor', volleySchedule({ mode: 'fan', count: 7.5 }).length === 7);
let threwMode = false;
try { volleySchedule({ mode: 'typo', count: 2 }); } catch { threwMode = true; }
ok('volley unknown mode throws', threwMode);
ok('volley empty done', volleyState(0, []).done && volleyState(0, null).done);
// 默认包络有界扫掠 (有限 + alpha 类 <=1.18 过冲上限)
let bounded = true;
for (const fn of [telegraphState, beamState, slashState, projectileState,
  impactFrameState, blackHoleState, runeEruptionState])
  for (let t = -.5; t < 6; t += .01) {
    const s = fn(t);
    if (!allFinite(s)) bounded = false;
    for (const k of ['alpha', 'fill', 'flash', 'invert', 'chroma', 'glow', 'mark'])
      if (k in s && (s[k] < 0 || s[k] > 1)) bounded = false;
  }
ok('default envelopes bounded sweep', bounded);

// 构建层 stub: 只保留构建函数实际触碰的 THREE 面
class V3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; } }
class V4 { constructor(x, y, z, w) { this.set(x, y, z, w); }
  set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; } }
class Obj { constructor() { this.children = []; this.position = new V3();
    this.scale = new V3(1, 1, 1); this.rotation = { x: 0, y: 0, z: 0 };
    this.visible = true; }
  add(...o) { this.children.push(...o); } }
class Geo { constructor(...a) { this.args = a; }
  setAttribute(n, a) { (this.attributes ??= {})[n] = a; }
  setIndex() {} translate() {}
  setDrawRange(a, b) { this.drawRange = [a, b]; }
  setFromPoints() { return this; } }
class Mat { constructor(o = {}) { Object.assign(this, o); } }
class Mesh extends Obj { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
const stubTHREE = {
  Group: Obj, Mesh, Line: Mesh, Points: Mesh,
  Vector3: V3, Vector4: V4, Color: class { constructor(c) { this.c = c; } },
  BufferGeometry: Geo, CylinderGeometry: Geo, SphereGeometry: Geo,
  CircleGeometry: Geo, PlaneGeometry: Geo, RingGeometry: Geo,
  BoxGeometry: Geo, TorusGeometry: Geo,
  Float32BufferAttribute: class { constructor(a, n) { this.array = a; this.itemSize = n; } },
  BufferAttribute: class { constructor(a, n) { this.array = a; this.itemSize = n; }
    setXYZ() {} },
  MeshBasicMaterial: Mat, LineBasicMaterial: Mat, ShaderMaterial: Mat,
  PointsMaterial: Mat,
  AdditiveBlending: 2, NormalBlending: 1, DoubleSide: 2, FrontSide: 0,
};
// 光束宽度缩放落在本地 X/Z (圆柱轴 Y), 长度轴恒 1
const beam = makeBeam(stubTHREE, {});
beam.update(.45 + .08);
const [halo, core] = beam.group.children;
ok('beam width scale axis', halo.scale.y === 1 && core.scale.y === 1
  && halo.scale.x > 1.2 && halo.scale.z === halo.scale.x,
  JSON.stringify(halo.scale));
// 雾 shader push 真正位移采样坐标 (非死代码) + bypass uniform
const fog = makeGroundFog(stubTHREE, { posFn: t => [Math.sin(t) * 3, 0] });
const fogMat = fog.group.children[0].material;
ok('fog shader push displaces sampling',
  fogMat.fragmentShader.includes('(vXZ - push)'));
fog.update(1, { disturbance: 0 });
ok('fog bypass uniform', fogMat.uniforms.uDisturb.value === 0);
// 黑洞盘 uTime = spinPhase (非 t*spin)
const bh = makeBlackHole(stubTHREE, { particles: 8 });
const bhState = bh.update(3.6);
ok('bh disc time is spinPhase',
  near(bh.group.children[0].material.uniforms.uTime.value,
    bhState.spinPhase, 1e-12));
// 法阵符文转角 = spinPhase*0.9 且单调不反转
const rune = makeRuneEruption(stubTHREE, {});
const glyphs = rune.group.children[3];
let prevRot = -Infinity, rotMono = true;
for (const t of [0, .5, 1.1, 1.5, 1.95, 2.8, 3.7]) {
  const s = rune.update(t);
  if (glyphs.rotation.y < prevRot - 1e-12) rotMono = false;
  if (!near(glyphs.rotation.y, s.spinPhase * .9, 1e-12)) rotMono = false;
  prevRot = glyphs.rotation.y;
}
ok('rune glyph rotation spinPhase monotonic', rotMono);
let threwShape = false;
try { makeTelegraph(stubTHREE, { shape: 'typo' }); } catch { threwShape = true; }
ok('telegraph unknown shape throws', threwShape);



// 构建层参数暴露: fireHold/slowScale/wakeStrength (默认不变)
{
  const tele = makeTelegraph(stubTHREE, { duration: 1, fireHold: 0.5 });
  ok('telegraph fireHold exposed', tele.update(1.3).phase === 'fire'
    && tele.update(1.6).phase === 'done');
  const teleDef = makeTelegraph(stubTHREE, { duration: 1 });
  ok('telegraph fireHold default', teleDef.update(1.3).phase === 'done');
  const { makeImpactFrame } = await import(
    '../adapters/threejs/systems/vfx-gameplay.js');
  const imp = makeImpactFrame(stubTHREE, { slowScale: 0.2 });
  ok('impactFrame slowScale exposed',
    Math.abs(imp.update(0.01).timeScale - 0.2) < 1e-12);
  const fogWeak = makeGroundFog(stubTHREE,
    { posFn: t => [0, 0], wakeStrength: 0.25 });
  fogWeak.update(2);
  const w0 = fogWeak.group.children[0].material.uniforms.uWakes.value[0];
  ok('fog wakeStrength exposed', Math.abs(w0.w - 0.25) < 1e-12);
}

console.log(`vfx-gameplay: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
