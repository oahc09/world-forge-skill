// audio-scape 纯函数核单测: node tests/audio-scape.test.mjs
import { oscillator, noise, biquad, biquadCoeffs, ambienceBed, padCluster,
  bellPartials, voiceFormant, VOWELS, engineTone, FOOTSTEPS, footstep,
  streetReverbIR, convolve, binauralCues, applyBinaural, occlusionModel,
  MIXER_PRESETS, mixStems, positionalGain, parseTrack, midiToFreq,
  renderTrack, envAdsr } from '../adapters/threejs/systems/audio-scape.js';
import { encodeWav, analyzePcm, mulberry32 } from '../adapters/threejs/systems/swash-audio.js';
let pass = 0, fail = 0; const ok = (n, c) => { c ? pass++ : (fail++, console.log('FAIL', n)); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e; const TAU = Math.PI * 2, SR = 8000; const rms = x => { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return Math.sqrt(s / x.length); };
const eqArr = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]); const throws = f => { try { f(); return false; } catch (e) { return true; } };
// 粗 DFT 单频幅值 + 倍频程栅格谱质心 + 过零率
const ampAt = (x, f) => { let re = 0, im = 0; for (let i = 0; i < x.length; i++) { const p = TAU * f * i / SR; re += x[i] * Math.cos(p); im -= x[i] * Math.sin(p); } return Math.hypot(re, im) / x.length; };
const centroid = x => { let sn = 0, sd = 0; for (let f = 80; f < 3900; f *= 2) { const a = ampAt(x, f); sn += f * a * a; sd += a * a; } return sd > 0 ? sn / sd : 0; };
const zcRate = (x, sr) => { let c = 0; for (let i = 1; i < x.length; i++) if ((x[i - 1] < 0) !== (x[i] < 0)) c++; return c / (x.length / sr); };
// 振荡器:频率峰/谐波/守卫
ok('osc f peak', ampAt(oscillator('sine', 200, 4096, SR), 200) > .45 && ampAt(oscillator('sine', 200, 4096, SR), 250) < .05);
ok('osc saw harmonics', ampAt(oscillator('saw', 200, 4096, SR), 400) > .1);
ok('osc guard', throws(() => oscillator('sine', 4500, 64, SR)) && throws(() => oscillator('wobble', 100, 64, SR)));
// 噪声:确定性/brown 低频占比>white(一阶低通能量比)/守卫
const lpFrac = x => { const y = biquad(x, { type: 'lowpass', f0: 1000, Q: .707 }, SR); return rms(y) ** 2 / rms(x) ** 2; };
ok('noise deterministic', eqArr(noise('white', 512, mulberry32(5)), noise('white', 512, mulberry32(5))) && eqArr(noise('brown', 512, mulberry32(5)), noise('brown', 512, mulberry32(5))));
ok('brown low frac > white', lpFrac(noise('brown', 4096, mulberry32(3))) > lpFrac(noise('white', 4096, mulberry32(3))) * 2);
ok('noise guard', throws(() => noise('green', 8, mulberry32(1))) && throws(() => noise('white', 8, null)));
// biquad:DC 增益 1/Nyquist 衰减/带通选择性/块渲染=整段(逐位)/守卫
{
  const lp = biquadCoeffs('lowpass', 1000, .707, 0, SR), ones = new Float32Array(512).fill(1), y = biquad(ones, { type: 'lowpass', f0: 1000, Q: .707 }, SR);
  const nyq = new Float32Array(4096); for (let i = 0; i < 4096; i++) nyq[i] = (i % 2) * 2 - 1;
  const bp = x => biquad(x, { type: 'bandpass', f0: 1000, Q: 2 }, SR);
  const x = noise('white', 512, mulberry32(8)), opt = { type: 'peaking', f0: 1200, Q: 2, gainDb: 6 };
  const full = biquad(x, opt, SR), st = { s1: 0, s2: 0 };
  const p1 = biquad(x.subarray(0, 256), opt, SR, st), p2 = biquad(x.subarray(256), opt, SR, st), cat = new Float32Array(512);
  cat.set(p1); cat.set(p2, 256);
  ok('biquad DC gain 1', near(y[500], 1, 1e-6) && near(lp.b0 + lp.b1 + lp.b2, 1 + lp.a1 + lp.a2, 1e-12));
  ok('biquad nyquist atten', rms(biquad(nyq, { type: 'lowpass', f0: 1000, Q: .707 }, SR)) < .05);
  ok('biquad bp selective', rms(bp(oscillator('sine', 1000, 4096, SR))) > 3 * rms(bp(oscillator('sine', 2500, 4096, SR))));
  ok('biquad blockwise bitwise', eqArr(full, cat));
  ok('biquad guard', throws(() => biquadCoeffs('notch', 500, 1, 0, SR)) && throws(() => biquadCoeffs('lowpass', 4500, 1, 0, SR)) && throws(() => biquadCoeffs('lowpass', 500, 0, 0, SR)));
}
// 环境床:质心序 underwater<rain/RMS 界/确定性/守卫
ok('bed centroid u < r', centroid(ambienceBed('underwater', 4096, SR, 9)) < centroid(ambienceBed('rain', 4096, SR, 9)));
let bounded = true;
for (const k of ['rain', 'wind', 'underwater', 'sea', 'stream']) { const bx = ambienceBed(k, 2048, SR, 4); if (!(rms(bx) > 0 && rms(bx) < .5)) bounded = false; }
ok('bed rms in (0,.5)', bounded);
ok('bed deterministic', eqArr(ambienceBed('wind', 1024, SR, 5), ambienceBed('wind', 1024, SR, 5)));
ok('bed guard', throws(() => ambienceBed('jazz', 64, SR)));
// 垫底/钟声:有界+确定性/主峰=f0/衰减/守卫
{
  const pad = padCluster([220, 277], 20, 4096, SR);
  let pmax = 0;
  for (let i = 0; i < pad.length; i++) pmax = Math.max(pmax, Math.abs(pad[i]));
  const bell = bellPartials(220, [1, 2.006, 3.014, .5], [.5, .6, .35, .9], 4096, SR);
  let best = 0, bestA = -1; for (let f = 200; f <= 240; f += 5) { const a = ampAt(bell, f); if (a > bestA) { bestA = a; best = f; } }
  ok('pad bounds deterministic', rms(pad) > 0 && pmax <= .710001 && eqArr(pad, padCluster([220, 277], 20, 4096, SR)));
  ok('bell main peak f0', best === 220);
  ok('bell decays', rms(bell.slice(2048)) < rms(bell.slice(0, 2048)) * .7);
  ok('bell guard', throws(() => bellPartials(-5, null, null, 64, SR)));
}
// 共振峰嗓音:f1/f2 谱峰(saw 谐波栅格上比)/确定性/VOWELS 形状/守卫
{
  const v = voiceFormant({ f0: 110, formants: [700, 1200, 2500], dur: .5, sr: SR, seed: 5, roughness: .2, breath: .1 });
  const vf = { f0: 110, formants: [700, 1200, 2500], dur: .2, sr: SR, seed: 5 };
  ok('formant f1 peak', ampAt(v, 660) > ampAt(v, 440) * 1.3 && ampAt(v, 770) > ampAt(v, 990) * 1.3);
  ok('formant f2 peak', ampAt(v, 1210) > ampAt(v, 1430) * 1.3);
  ok('formant deterministic', eqArr(voiceFormant(vf), voiceFormant(vf)));
  ok('VOWELS shape', Object.keys(VOWELS).length === 5 && Object.values(VOWELS).every(a => a.length === 3 && a[0] < a[1] && a[1] < a[2]));
  ok('formant guard', throws(() => voiceFormant({ f0: 110, formants: [700, 1200, 7500], dur: .2, sr: SR })));
}
// 引擎:挡内 zc 率单调/换挡回绕回落/跨 sr 一致/守卫
{
  const r = sp => zcRate(engineTone({ speed: sp, speedMax: 40, gears: 5 }, 4096, SR), SR);
  ok('engine mono gear monotonic', r(1) < r(3) && r(3) < r(5) && r(5) < r(7));
  ok('engine gear wrap drops', r(8.1) < r(7) * .6);
  ok('engine sr invariant', near(r(3), zcRate(engineTone({ speed: 3, speedMax: 40, gears: 5 }, 6144, 12000), 12000), r(3) * .12));
  ok('engine guard', throws(() => engineTone({ gears: 0 }, 64, SR)) && throws(() => engineTone({ speedMax: 0 }, 64, SR)));
}
// 脚步:短+尾小/质心 gravel>grass/确定性+种子区分/守卫
{
  const g = footstep('grass', SR, 3), gv = footstep('gravel', SR, 3);
  ok('footstep short tail small', g.length === 1280 && rms(g.slice(960)) < rms(g.slice(0, 640)) * .35);
  ok('footstep centroid gravel > grass', centroid(gv) > centroid(g));
  ok('footstep deterministic + seed varies', eqArr(g, footstep('grass', SR, 3)) && !eqArr(g, footstep('grass', SR, 4)));
  ok('footstep guard + table', throws(() => footstep('marble', SR)) && throws(() => footstep('grass', 0)) && Object.keys(FOOTSTEPS).length === 7);
}
// 街谷混响 IR:抽头延迟=声程/c/宽街首回声更迟/T60 反演/尾能量单调/天花/卷积/守卫
{
  const geo = { width: 6, height: 4, length: 18 };
  const { ir, taps, t60 } = streetReverbIR(geo, { src: [1, 0], listener: [-1, 0], reflectivity: .7, absorption: .3 }, SR);
  const exp = [6 / 343, 6 / 343, Math.hypot(2, 18) / 343, Math.hypot(2, 18) / 343].sort((a, b) => a - b);
  const got = taps.map(t => t.delaySec).sort((a, b) => a - b);  const mk = w2 => streetReverbIR({ ...geo, width: w2 }, { src: [.5, 0], listener: [-.5, 0] }, SR);
  const blk = Math.round(.02 * SR), s0 = Math.round((Math.max(...got) + .03) * SR), env2 = [];
  for (let s = s0; s + blk <= ir.length; s += blk) { let e = 0; for (let i = s; i < s + blk; i++) e += ir[i] * ir[i]; env2.push(Math.sqrt(e / blk)); }
  const ref = env2[0], cross = db => env2.findIndex(v2 => v2 <= ref * Math.pow(10, db / 20)), t6 = cross(-6), t36 = cross(-36);
  let mono2 = true, prev = Infinity;
  for (let s = s0; s + blk * 3 <= ir.length; s += blk * 3) { let e = 0; for (let i = s; i < s + blk * 3; i++) e += ir[i] * ir[i]; if (e > prev * 1.15) mono2 = false; prev = e; }
  const ct = streetReverbIR(geo, { src: [1, 0], listener: [-1, 0], ceiling: true }, SR).taps.find(t => t.wall === 'ceiling');
  const cv = convolve(new Float32Array([1, 0, 0]), new Float32Array([.5, -.2, .1, .05]));
  ok('IR tap delays = path/c', taps.length === 4 && ir[0] === 1 && got.every((d, i) => Math.abs(d * SR - exp[i] * SR) <= 1));
  ok('IR wider street later echo', Math.min(...mk(14).taps.map(t => t.delaySec)) > Math.min(...mk(4).taps.map(t => t.delaySec)));
  // IR 反演 T60:双阈(-6/-36dB)斜率外推,须落在 Sabine 值 35% 内
  ok('IR T60 est within 35%', t6 >= 0 && t36 > t6 && Math.abs(2 * (t36 - t6) * .02 - t60) / t60 < .35);
  ok('IR tail energy monotone', mono2);
  ok('IR ceiling tap', !!ct && Math.abs(ct.delaySec * SR - 5 / 343 * SR) <= 1);
  ok('convolve delta identity', cv.length === 6 && near(cv[0], .5, 1e-6) && near(cv[1], -.2, 1e-6) && near(cv[3], .05, 1e-6));
  ok('convolve + IR guard', throws(() => convolve(new Float32Array(1), new Float32Array(0))) && throws(() => convolve(new Float32Array(5000), new Float32Array(5000))) && throws(() => streetReverbIR(geo, { absorption: 1.2 }, SR)));
}
// 双耳/遮挡:ITD 界/翻转/对侧更暗/延迟落位/单调/守卫
{
  const c0 = binauralCues(0, 0), cR = binauralCues(Math.PI / 2, 0), cL = binauralCues(-Math.PI / 2, 0);
  const mono = new Float32Array(64); mono[0] = 1;
  const st2 = applyBinaural(mono, cR, SR);
  let iL = 0, iR = 0; for (let i = 0; i < 64; i++) { if (st2.left[i] > st2.left[iL]) iL = i; if (st2.right[i] > st2.right[iR]) iR = i; }
  const oc0 = occlusionModel(0, 5), oc1 = occlusionModel(1, 5), oc2 = occlusionModel(2, 5);
  ok('ITD zero bound flip', c0.itdSec === 0 && Math.abs(cR.itdSec) <= .00065 && near(cL.itdSec, -cR.itdSec, 1e-12) && Math.abs(cR.itdSec) > .0003);
  ok('opposite ear darker', cR.lowpassHzL < cR.lowpassHzR && cR.gainR > cR.gainL);
  ok('applyBinaural delay lands', iR === 0 && Math.abs(iL - Math.round(cR.itdSec * SR)) <= 1);
  ok('occlusion walls darker', oc2.lowpassHz < oc1.lowpassHz && oc1.lowpassHz < oc0.lowpassHz && oc0.gain > oc1.gain && oc1.gain > oc2.gain);
  ok('occlusion dist quieter + cues occluded', occlusionModel(1, 20).gain < occlusionModel(1, 2).gain && binauralCues(.5, 5, { occluded: true }).gainR < binauralCues(.5, 5).gainR);
  ok('binaural guard', throws(() => binauralCues(NaN, 1)) && throws(() => binauralCues(0, -1)));
}
// 混音:solo 直通/增益界/权重和/窗单调/守卫
{
  const arr = new Float32Array([.3, -.5, .8, .1]), ones = new Float32Array(4).fill(1), mx = mixStems({ sea: ones, rain: ones }, 'storm');
  const pg = z => positionalGain(z, { z0: 0, z1: 10 });
  ok('mixStems solo passthrough', eqArr(mixStems({ music: arr }, 'solo'), arr));
  ok('preset gains in [0,1]', Object.values(MIXER_PRESETS).every(p => Object.values(p).every(g2 => g2 >= 0 && g2 <= 1)));
  ok('mixStems weighted sum', mx.length === 4 && near(mx[3], 1.8, 1e-6));
  ok('mixStems guard', throws(() => mixStems({ music: arr }, 'party')) && throws(() => mixStems({ laser: arr }, 'solo')));
  ok('positionalGain window monotone', pg(-10) === 0 && pg(-4) < pg(-2) && pg(-2) < pg(0) && pg(0) === 1 && pg(5) === 1 && pg(12) > pg(14) && pg(16) === 0 && pg(-4) >= 0 && pg(7) <= 1);
  ok('positionalGain guard', throws(() => positionalGain(1, { z0: 5, z1: 5 })));
}
// 记谱:音名↔midi 往返/`.` 延续/`-` 休止/守卫/渲染长度/音符跨度/确定性
{
  const N12 = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const nameOf = m => N12[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
  const t1 = parseTrack('bpm=120\nC4 E4 G4 B4\nA4 F4 D4 bb3'), want = [60, 64, 67, 71, 69, 65, 62, 58];
  const t2 = parseTrack('bpm=60\nC4 . . - E4 .');
  const t3 = parseTrack('bpm=120\nC4 . . . E4 . . . G4 . . . B4 . . .\nA4 . . . G4 . . . E4 . . . C4 . . .');
  const t4 = parseTrack('bpm=60\nC4 . . - - - - -'), m4 = renderTrack(t4, { voice: 'pluck', sr: SR, stepsPerBeat: 4 });
  const rt = t1.notes.every((n2, i) => n2.midi === want[i] && parseTrack('bpm=90\n' + nameOf(want[i])).notes[0].midi === want[i]);
  ok('parse roundtrip', rt && t1.bars === 2 && t1.bpm === 120);
  ok('parse dot + rest', t2.notes.length === 2 && t2.notes[0].steps === 3 && t2.notes[1].step === 4 && t2.notes[1].steps === 2);
  ok('parse guard', throws(() => parseTrack('bpm=120\nH4 . . .')) && throws(() => parseTrack('bpm=120\nC4 . .\nE4 . . .')) && throws(() => parseTrack('bpm=9999\nC4')));
  ok('renderTrack length', renderTrack(t3, { voice: 'pluck', sr: SR, stepsPerBeat: 4 }).length === Math.round(2 * 4 * 4 * (60 / 480) * SR));
  ok('renderTrack note span', rms(m4.slice(2000)) > .05 && rms(m4.slice(8000)) < rms(m4.slice(0, 2000)) * .1);
  ok('renderTrack deterministic + guard', eqArr(m4, renderTrack(t4, { voice: 'pluck', sr: SR, stepsPerBeat: 4 })) && throws(() => renderTrack(t4, { voice: 'bell', sr: SR })));
  ok('midiToFreq A4', near(midiToFreq(69), 440, 1e-9));
}
// ADSR:峰值/平台/跨 sr 一致/守卫
{
  const e1 = envAdsr(8000, { a: .05, d: .1, s: .6, r: .1 }, SR), e2 = envAdsr(16000, { a: .05, d: .1, s: .6, r: .1 }, 16000);
  let peak = 0, pk2 = 0;
  for (let i = 0; i < 8000; i++) peak = Math.max(peak, e1[i]);
  for (let i = 0; i < 1600; i++) pk2 = Math.max(pk2, e2[i]);
  ok('adsr peak + sustain', near(peak, 1, 1e-6) && near(e1[3000], .6, 1e-6) && near(e1[7999], 0, 1e-6));
  ok('adsr sr invariant', near(e2[6000], .6, 1e-6) && near(peak, pk2, .005));
  ok('adsr guard', throws(() => envAdsr(100, { s: 1.5 }, SR)) && throws(() => envAdsr(0, {}, SR)));
}
// encodeWav → analyzePcm:头/RMS 一致
{
  const { left, right } = applyBinaural(footstep('gravel', SR, 6), binauralCues(Math.PI / 4, 2), SR);
  const bytes = encodeWav({ left, right, sampleRate: SR });
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const nW = dv.getUint32(40, true) / 4, L = new Float32Array(nW), R = new Float32Array(nW);
  for (let i = 0; i < nW; i++) { L[i] = dv.getInt16(44 + i * 4, true) / 32767; R[i] = dv.getInt16(46 + i * 4, true) / 32767; }
  const a2 = analyzePcm(L, R, SR);
  ok('wav header', String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && dv.getUint32(24, true) === SR && nW === left.length);
  ok('wav rms consistent', near(a2.rms, Math.sqrt((rms(left) ** 2 + rms(right) ** 2) / 2), 2e-3) && near(a2.rmsL, rms(L), 1e-6));
}
console.log(`audio-scape: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
