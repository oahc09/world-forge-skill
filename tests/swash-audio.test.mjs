// systems/swash-audio 纯核单测(信号统计与契约;听感 UNVERIFIED 无真人听测)
// node tests/swash-audio.test.mjs
import {
  createSwashAudioProbe, createSwashSynth, renderSwashAudio, encodeWav,
  analyzePcm, envelopePeriod, seriesPeriod, itdSeconds, sectorOf, AUDIO_CONST,
} from '../adapters/threejs/systems/swash-audio.js';
import { createSwashSim } from '../adapters/threejs/systems/swash-system.js';
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };
const SR = 48000;

// ---- 扇区几何 ----
ok('sector +z=0', sectorOf(0, 5) === 0);
ok('sector +x=2', sectorOf(5, 0) === 2);
ok('sector -z=4', sectorOf(0, -5) === 4);
ok('sector -x=6', sectorOf(-5, 0) === 6);
ok('itd right positive', itdSeconds(Math.PI / 2) > 0.0005 && itdSeconds(Math.PI / 2) < 0.0008);
ok('itd front zero, back zero', itdSeconds(0) === 0 && Math.abs(itdSeconds(Math.PI)) < 1e-9);
ok('itd antisymmetric', Math.abs(itdSeconds(0.7) + itdSeconds(-0.7)) < 1e-12);
ok('itd wraps 270deg=-90deg', Math.abs(itdSeconds(3 * Math.PI / 2) - itdSeconds(-Math.PI / 2)) < 1e-12
  && itdSeconds(3 * Math.PI / 2) < -0.0005);

// ---- 提取器:合成假 sim ----
function fakeSim(nx, nz, dx) {
  const N = nx * nz;
  return { nx, nz, dx, time: 0, h: new Float32Array(N), u: new Float32Array(N),
    v: new Float32Array(N), bed: new Float32Array(N), foam: new Float32Array(N),
    moist: new Float32Array(N).fill(0.5) };
}
function patch(sim, ci, cj, r, fn) {
  for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
    if (i < 0 || j < 0 || i >= sim.nx || j >= sim.nz) continue;
    if (Math.hypot(i - ci, j - cj) <= r) fn(j * sim.nx + i, i, j);
  }
}
{ // 静默负对照:全干/静水 -> 能量 0、无事件
  const sim = fakeSim(40, 40, 0.2);
  const probe = createSwashAudioProbe({ listener: { x: 4, z: 4 } });
  sim.time = 0; probe.sample(sim);
  sim.time = 0.1; const f = probe.sample(sim);
  ok('silence dry energies zero', f.sectors.every(s => s.break === 0 && s.swash === 0 && s.foam === 0));
  ok('silence no events', f.events.length === 0);
  sim.h.fill(0.5); // 静水深水:无 rise 无流速
  sim.time = 0.2; probe.sample(sim);
  sim.time = 0.3; const f2 = probe.sample(sim);
  ok('still water near silent', f2.sectors.every(s => s.break < 1e-9 && s.swash < 1e-9 && s.foam === 0));
}
{ // 方向性:东侧冲流斑块 -> 扇区2 主导;西侧 -> 扇区6
  const mk = (ci) => {
    const sim = fakeSim(60, 60, 0.2);
    patch(sim, ci, 30, 6, id => { sim.h[id] = 0.12; sim.u[id] = 1.2; sim.foam[id] = 0.6; });
    const probe = createSwashAudioProbe({ listener: { x: 6, z: 6 } });
    sim.time = 0; probe.sample(sim);
    sim.time = 0.1; return probe.sample(sim);
  };
  const east = mk(48), west = mk(12);
  const argmax = f => f.sectors.reduce((a, s) => s.swash > f.sectors[a].swash ? s.index : a, 0);
  ok('east patch sector2 dominant', argmax(east) === 2 && east.sectors[2].swash > 0.05);
  ok('west patch sector6 dominant', argmax(west) === 6);
  ok('opposite sector quiet', east.sectors[6].swash < east.sectors[2].swash * 0.05);
  // 加权距离 ≈ 斑块距离(48*0.2-6=3.6m)
  ok('weighted dist approx', Math.abs(east.sectors[2].dist - 3.6) < 1.2);
  // 距离衰减:同斑块放远一倍,raw 能量显著降
  const near = mk(40), far = mk(54);
  // 线源衰减 w=1/(1+(d/7)^2) 本就平缓:d 2m->4.8m 理论比 ~0.74;
  // 须看全扇区总和(近斑块角宽大,单扇区有溢出不单调)
  const totRaw = f => f.sectors.reduce((a, s) => a + s.raw.swash, 0);
  ok('distance attenuation', totRaw(far) < totRaw(near) * 0.85);
}
{ // 能量量级:冲流 raw ∝ u^3(动能通量),流速翻倍 -> 约 8 倍
  const mk = (u) => {
    const sim = fakeSim(60, 60, 0.2);
    patch(sim, 44, 30, 6, id => { sim.h[id] = 0.12; sim.u[id] = u; });
    const probe = createSwashAudioProbe({ listener: { x: 6, z: 6 } });
    sim.time = 0; probe.sample(sim);
    sim.time = 0.1; return probe.sample(sim).sectors[2].raw.swash;
  };
  const ratio = mk(1.6) / mk(0.8);
  ok('swash raw ~u^3', ratio > 6 && ratio < 10);
}
{ // 事件:tongue 干->湿触发 + 冷却抑制重复 + 字段完整
  const sim = fakeSim(60, 60, 0.2);
  const probe = createSwashAudioProbe({ listener: { x: 6, z: 6 } });
  sim.time = 0; const f0 = probe.sample(sim);
  ok('first frame no events', f0.events.length === 0);
  patch(sim, 44, 30, 5, id => { sim.h[id] = 0.06; sim.v[id] = 1.1; sim.moist[id] = 0.8; });
  sim.time = 0.1; const f1 = probe.sample(sim);
  const tg = f1.events.filter(e => e.kind === 'tongue');
  ok('tongue event fired', tg.length >= 1);
  ok('event fields', tg.length && tg[0].energy > 0 && tg[0].energy <= 1
    && tg[0].size >= 0.3 && Math.abs(tg[0].wetness - 0.8) < 0.01
    && tg[0].dist > 2 && Math.abs(tg[0].azimuthDeg - 90) < 25);
  // 同位置再来一波(先退干再湿)但在冷却内 -> 不重复触发
  patch(sim, 44, 30, 5, id => { sim.h[id] = 0; });
  sim.time = 0.5; probe.sample(sim);
  patch(sim, 44, 30, 5, id => { sim.h[id] = 0.06; });
  sim.time = 0.6; const f2 = probe.sample(sim);
  ok('event cooldown suppresses', f2.events.filter(e => e.kind === 'tongue').length === 0);
  sim.time = 4.0; probe.sample(sim); // 冷却过期后需新转变
  patch(sim, 44, 30, 5, id => { sim.h[id] = 0; });
  sim.time = 4.1; probe.sample(sim);
  patch(sim, 44, 30, 5, id => { sim.h[id] = 0.06; });
  sim.time = 4.2; const f3 = probe.sample(sim);
  ok('event refires after cooldown', f3.events.some(e => e.kind === 'tongue'));
}
{ // slump 事件:床面骤降
  const sim = fakeSim(40, 40, 0.2);
  sim.bed.fill(0.5);
  const probe = createSwashAudioProbe({ listener: { x: 4, z: 4 } });
  sim.time = 0; probe.sample(sim);
  patch(sim, 26, 20, 4, id => { sim.bed[id] = 0.47; sim.moist[id] = 0.2; });
  sim.time = 0.1; const f = probe.sample(sim);
  ok('slump event fired', f.events.some(e => e.kind === 'slump' && e.wetness < 0.4));
}

// ---- 合成器 ----
const constFrame = (patchSec) => ({
  time: 0, events: [],
  sectors: Array.from({ length: 8 }, (_, k) => ({
    index: k, azimuthDeg: k * 45, break: 0, swash: 0, foam: 0, dist: 5,
    ...(patchSec[k] ?? {}),
  })),
});
function renderConst(frame, sec = 2, opts = {}) {
  const synth = createSwashSynth({ seed: 42, ...opts });
  synth.setFrame(frame);
  synth.renderBlock(SR / 2); // 增益平滑预热
  return synth.renderBlock(Math.round(sec * SR));
}
{ // 静默帧 -> 精确静默
  const { left, right } = renderConst(constFrame({}), 0.5);
  ok('synth silence exact', left.every(x => x === 0) && right.every(x => x === 0));
}
{ // 能量->rms 单调 + 量级(0.8 单扇区正面 break rms ~0.05-0.2)
  const lo = analyzePcm(...Object.values(renderConst(constFrame({ 0: { break: 0.25 } }))), SR);
  const hi = analyzePcm(...Object.values(renderConst(constFrame({ 0: { break: 0.8 } }))), SR);
  ok('rms monotonic in energy', hi.rms > lo.rms * 1.8);
  ok('rms magnitude sane', hi.rms > 0.04 && hi.rms < 0.25 && hi.peak < 1);
  ok('front sector L~R', Math.abs(hi.lrRatioDb) < 1.5);
}
{ // 方向性:右侧扇区(az90,heading0)-> 右耳响;左侧反之;ITD 左耳延迟
  const rightSrc = renderConst(constFrame({ 2: { swash: 0.8 } }));
  const aR = analyzePcm(rightSrc.left, rightSrc.right, SR);
  ok('right sector right ear louder', aR.lrRatioDb > 2);
  const leftSrc = renderConst(constFrame({ 6: { swash: 0.8 } }));
  ok('left sector left ear louder', analyzePcm(leftSrc.left, leftSrc.right, SR).lrRatioDb < -2);
  // ITD:互相关峰值 lag(左相对右延迟>0 表示声源右)
  const xcorrLag = (L, R) => {
    let best = -1e18, bestLag = 0;
    for (let lag = -60; lag <= 60; lag++) {
      let acc = 0;
      for (let i = 2000; i < 20000; i++) acc += L[i + lag] * R[i];
      if (acc > best) { best = acc; bestLag = lag; }
    }
    return bestLag;
  };
  const lag = xcorrLag(rightSrc.left, rightSrc.right);
  ok('itd left delayed for right source', lag > 8 && lag < 45);
  ok('itd magnitude ~woodworth', Math.abs(lag / SR - itdSeconds(Math.PI / 2)) < 0.00025);
  const lagL = xcorrLag(leftSrc.left, leftSrc.right);
  ok('itd right delayed for left source (sector6 wrap)', lagL < -8 && lagL > -45);
}
{ // 机制谱分离:foam 质心 > swash > break;频带占比和=1
  const c = mech => analyzePcm(...Object.values(
    renderConst(constFrame({ 0: { [mech]: 0.8 } }))), SR);
  const cb = c('break'), cs = c('swash'), cf = c('foam');
  ok('centroid ordering foam>swash>break',
    cf.spectralCentroidHz > cs.spectralCentroidHz
    && cs.spectralCentroidHz > cb.spectralCentroidHz);
  ok('bandFrac sums to 1', Math.abs(cb.bandFrac.reduce((a, b) => a + b, 0) - 1) < 0.02);
  ok('break low-band dominant', cb.bandFrac[0] + cb.bandFrac[1] > cf.bandFrac[0] + cf.bandFrac[1] + 0.15);
  // 空气吸收:远距离谱变闷
  const near = analyzePcm(...Object.values(renderConst(constFrame({ 0: { foam: 0.8, dist: 2 } }))), SR);
  // 空气吸收真实量级小:60m 质心仅降 ~7%(实测),120m 降 ~13%;
  // 海滩尺度(<30m)可忽略,远场才显现——按物理量级断言不夸大
  const far = analyzePcm(...Object.values(renderConst(constFrame({ 0: { foam: 0.8, dist: 120 } }))), SR);
  ok('air absorption dulls far', far.spectralCentroidHz < near.spectralCentroidHz * 0.92
    && far.bandFrac[5] < near.bandFrac[5]);
}
{ // 事件颗粒:静默底上 tongue 爆发;湿 slump 比干 slump 闷
  const burst = (ev) => {
    const synth = createSwashSynth({ seed: 9 });
    synth.setFrame(constFrame({}));
    synth.renderBlock(SR / 4);
    synth.scheduleEvent(ev, 0.3);
    return synth.renderBlock(SR);
  };
  const { left, right } = burst({ kind: 'tongue', energy: 0.9, size: 1.2, wetness: 0.7, dist: 4, azimuthDeg: 0 });
  const segRms = (a, b) => {
    let acc = 0; for (let i = a; i < b; i++) acc += left[i] ** 2 + right[i] ** 2;
    return Math.sqrt(acc / (2 * (b - a)));
  };
  ok('event burst above silence', segRms(0, SR * 0.25) === 0 && segRms(SR * 0.3, SR * 0.7) > 0.005);
  const dry = analyzePcm(...Object.values(burst(
    { kind: 'slump', energy: 0.9, size: 1, wetness: 0.05, dist: 3, azimuthDeg: 0 })), SR);
  const wet = analyzePcm(...Object.values(burst(
    { kind: 'slump', energy: 0.9, size: 1, wetness: 0.95, dist: 3, azimuthDeg: 0 })), SR);
  ok('wet slump duller than dry', wet.spectralCentroidHz < dry.spectralCentroidHz * 0.7);
  // 事件距离衰减
  const nearEv = analyzePcm(...Object.values(burst(
    { kind: 'break', energy: 0.9, size: 2, wetness: 0.9, dist: 3, azimuthDeg: 0 })), SR);
  const farEv = analyzePcm(...Object.values(burst(
    { kind: 'break', energy: 0.9, size: 2, wetness: 0.9, dist: 30, azimuthDeg: 0 })), SR);
  ok('event distance attenuation', farEv.rms < nearEv.rms * 0.5);
}
{ // 确定性:同种子逐样本一致,异种子不同
  const a = renderConst(constFrame({ 0: { break: 0.6, foam: 0.4 } }), 0.5);
  const b = renderConst(constFrame({ 0: { break: 0.6, foam: 0.4 } }), 0.5);
  const c2 = renderConst(constFrame({ 0: { break: 0.6, foam: 0.4 } }), 0.5, { seed: 43 });
  ok('deterministic same seed', a.left.every((x, i) => x === b.left[i]));
  ok('different seed differs', a.left.some((x, i) => x !== c2.left[i]));
}
{ // WAV 编码:头/长度/量化
  const { left, right } = renderConst(constFrame({ 0: { swash: 0.7 } }), 0.25);
  const wav = encodeWav({ left, right, sampleRate: SR });
  const dv = new DataView(wav.buffer);
  const tag = o => String.fromCharCode(...wav.slice(o, o + 4));
  ok('wav header', tag(0) === 'RIFF' && tag(8) === 'WAVE' && tag(36) === 'data'
    && dv.getUint16(22, true) === 2 && dv.getUint32(24, true) === SR
    && dv.getUint16(34, true) === 16);
  ok('wav length', wav.length === 44 + left.length * 4);
}
{ // 周期提取:合成 7.7s 调幅包络 + 序列版
  const series = Array.from({ length: 400 }, (_, i) =>
    1 + 0.8 * Math.sin(2 * Math.PI * i * 0.1 / 7.7));
  const p = seriesPeriod(series, 0.1, { minLag: 3, maxLag: 14 });
  ok('series period 7.7', Math.abs(p.periodSec - 7.7) < 0.25 && p.confidence > 0.5);
  const synth = createSwashSynth({ seed: 5 });
  const frames = [];
  for (let i = 0; i < 300; i++) {
    const e = 0.45 + 0.4 * Math.sin(2 * Math.PI * i * 0.1 / 7.7);
    frames.push({ ...constFrame({ 4: { break: e, swash: e } }), time: i * 0.1 });
  }
  const pcm = renderSwashAudio(frames, { durationSec: 30, seed: 5, headingDeg: 180 });
  const ep = envelopePeriod(pcm.left, pcm.right, SR, { minLag: 3, maxLag: 14 });
  ok('audio envelope period ~7.7', Math.abs(ep.periodSec - 7.7) < 0.6);
  ok('render finite bounded', pcm.left.every(Number.isFinite)
    && analyzePcm(pcm.left, pcm.right, SR).peak <= 1);
}
{ // 分位量测自洽
  const a = analyzePcm(...Object.values(renderConst(constFrame({ 0: { break: 0.7 } }))), SR);
  const q = a.shortRmsPct;
  ok('percentiles ordered', q.p10 <= q.p50 && q.p50 <= q.p90 && q.p90 <= q.p99 && q.p50 > 0);
}
{ // 集成:真 sim 短跑 -> 帧 -> PCM 有声、无 NaN、海侧扇区占优
  const sim = createSwashSim({ nx: 48, nz: 72, dx: 0.18 });
  const probe = createSwashAudioProbe({ listener: { x: 24 * 0.18, z: 72 * 0.18 * 0.58 } });
  const frames = [];
  for (let s = 0; s < 14 * 60; s++) {
    sim.step(1 / 60);
    if (s % 6 === 5) frames.push(probe.sample(sim));
  }
  const seaE = frames.reduce((a, f) => a + f.sectors[4].break + f.sectors[4].swash, 0);
  const landE = frames.reduce((a, f) => a + f.sectors[0].break + f.sectors[0].swash, 0);
  ok('sea sector dominates land', seaE > landE * 3);
  ok('energies bounded', frames.every(f => f.sectors.every(s =>
    s.break >= 0 && s.break < 1 && s.swash >= 0 && s.swash < 1 && s.foam >= 0 && s.foam < 1)));
  const pcm = renderSwashAudio(frames.slice(40), { durationSec: 8, seed: 3, headingDeg: 180 });
  const a = analyzePcm(pcm.left, pcm.right, SR);
  ok('sim-driven audio audible level', a.rms > 0.01 && a.rms < 0.6 && a.peak <= 1);
  ok('sim audio no NaN', pcm.left.every(Number.isFinite) && pcm.right.every(Number.isFinite));
}

console.log(`swash-audio: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
