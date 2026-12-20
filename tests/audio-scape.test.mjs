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
  // 回归:walls>0 即遮挡生效(不要求 occluded);occluded 单独=1 面墙;距离不重复衰减
  const wOnly = binauralCues(0, 5, { walls: 2 }), wBoth = binauralCues(0, 5, { walls: 2, occluded: true });
  const plain = binauralCues(0, 5), occOnly = binauralCues(0, 5, { occluded: true }), w1 = binauralCues(0, 5, { walls: 1 });
  ok('binaural walls>0 occludes without flag', wOnly.gainL === wBoth.gainL && wOnly.lowpassHzL === wBoth.lowpassHzL && wOnly.gainL < plain.gainL);
  ok('binaural occluded alone = 1 wall, no double distance',
    occOnly.gainL === w1.gainL && near(w1.gainL, plain.gainL * .45, 1e-12));
}
// 混音:solo 直通/增益界/权重和/窗单调/守卫
{
  const arr = new Float32Array([.3, -.5, .8, .1]), ones = new Float32Array(4).fill(1), mx = mixStems({ sea: ones, rain: ones }, 'storm');
  const pg = z => positionalGain(z, { z0: 0, z1: 10 });
  ok('mixStems solo passthrough', eqArr(mixStems({ music: arr }, 'solo'), arr));
  ok('preset gains in [0,1]', Object.values(MIXER_PRESETS).every(p => Object.values(p).every(g2 => g2 >= 0 && g2 <= 1)));
  // 峰值限幅:加权和 1.8 整段等比缩到 0.95,不削波;小混音逐位直通
  ok('mixStems peak limited to 0.95', mx.length === 4 && near(mx[3], .95, 1e-6)
    && Math.max(...mx.map(Math.abs)) <= .95 + 1e-6);
  ok('mixStems small mix passthrough exact',
    eqArr(mixStems({ sea: new Float32Array([.2, -.2]) }, 'storm'), new Float32Array([.16, -.16])));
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

// ---- 第1轮B组回归 + 解析真值(听感仍 UNVERIFIED,只验数值) ----
{ // 传递函数解析值:H(e^{jw}) 由系数直接算,独立于时域实现
  const H=(k,f)=>{const w=TAU*f/SR,c1=Math.cos(w),s1=Math.sin(w),c2=Math.cos(2*w),s2=Math.sin(2*w);
    const nr=k.b0+k.b1*c1+k.b2*c2,ni=-(k.b1*s1+k.b2*s2);
    const dr=1+k.a1*c1+k.a2*c2,di=-(k.a1*s1+k.a2*s2);
    return Math.hypot(nr,ni)/Math.hypot(dr,di);};
  const lp=biquadCoeffs('lowpass',1000,.707,0,SR),hp=biquadCoeffs('highpass',1000,.707,0,SR);
  const bp=biquadCoeffs('bandpass',1000,2,0,SR),pk=biquadCoeffs('peaking',1000,1,6,SR);
  ok('biquad analytic |H| LP DC=1 Nyq=0 HP DC=0',near(H(lp,0),1,1e-9)&&H(lp,SR/2)<1e-9&&H(hp,0)<1e-9);
  ok('biquad analytic BP center=1 peaking center=10^(dB/20)',
    near(H(bp,1000),1,1e-6)&&near(H(pk,1000),Math.pow(10,6/20),1e-6));
  ok('osc analytic RMS sine=1/sqrt2 square=1',
    near(rms(oscillator('sine',250,8000,SR)),Math.SQRT1_2,1e-3)
    &&near(rms(oscillator('square',250,8000,SR)),1,1e-9));
}
ok('guard non-finite audio',throws(()=>oscillator('sine',100,4,SR,NaN))
  &&throws(()=>oscillator('sine',100,2.5,SR))&&throws(()=>noise('white',3,()=>NaN))
  &&throws(()=>biquadCoeffs('peaking',1000,1,Infinity,SR))
  &&throws(()=>biquadCoeffs('lowpass',1000,Infinity,0,SR))
  &&throws(()=>ambienceBed('rain',16,SR,7,NaN))&&throws(()=>ambienceBed('rain',16,100))
  &&throws(()=>padCluster([3990],100,16,SR))&&throws(()=>bellPartials(100,[-1],[.3],16,SR))
  &&throws(()=>voiceFormant({roughness:NaN,dur:.01}))
  &&throws(()=>engineTone({spanHz:-100},16,SR))&&throws(()=>footstep('gravel',1000))
  &&throws(()=>footstep('constructor',SR))
  &&throws(()=>streetReverbIR({width:10,height:5,length:20},{src:[NaN,0]},SR))
  &&throws(()=>convolve(new Float32Array([NaN]),new Float32Array([1])))
  &&throws(()=>positionalGain(NaN))&&throws(()=>midiToFreq(NaN))
  &&throws(()=>renderTrack({bpm:NaN,bars:1,stepsPerBar:4,notes:[]}))
  &&throws(()=>envAdsr(8,{a:NaN},SR))&&throws(()=>envAdsr(8,{a:Infinity},SR)));
ok('mixStems prototype preset + empty + NaN stem',
  throws(()=>mixStems({sea:new Float32Array([.5])},'constructor'))
  &&throws(()=>mixStems({},'dawn'))
  &&throws(()=>mixStems({sea:new Float32Array([NaN])},'dawn')));
ok('applyBinaural bad cues guard',
  throws(()=>applyBinaural(new Float32Array([1]),{itdSec:0,gainL:NaN,gainR:1,lowpassHzL:1e3,lowpassHzR:1e3},SR))
  &&throws(()=>applyBinaural(new Float32Array([1]),{itdSec:0,gainL:1,gainR:1,lowpassHzL:-1e3,lowpassHzR:1e3},SR)));

// ---- 第4轮J组:模糊探针真 bug 回归 ----
// biquad/applyBinaural 非有限样本曾静默 NaN 且毒化 state:抛错且 state 未动
{const st={s1:.1,s2:-.2};
 ok('biquad non-finite sample throws, state untouched',
   throws(()=>biquad(new Float32Array([1,NaN,0]),{type:'lowpass',f0:1000},SR,st))
   &&throws(()=>biquad(new Float32Array([Infinity]),{type:'lowpass',f0:1000},SR))
   &&st.s1===.1&&st.s2===-.2);}
ok('applyBinaural non-finite mono throws',
  throws(()=>applyBinaural(new Float32Array([1,NaN]),binauralCues(0,1),SR))
  &&throws(()=>applyBinaural(new Float32Array([Infinity]),binauralCues(0,1),SR)));
// walls 口径与 nav occlusionCutoff 统一:NaN/负/Inf/字符串抛错,小数 floor
ok('occlusion walls guard nav parity',
  throws(()=>occlusionModel(NaN,5))&&throws(()=>occlusionModel(-1,5))
  &&throws(()=>occlusionModel(Infinity,5))&&throws(()=>occlusionModel('2',5))
  &&throws(()=>binauralCues(0,5,{walls:NaN}))&&throws(()=>binauralCues(0,5,{walls:-1}))
  &&occlusionModel(1.9,5).gain===occlusionModel(1,5).gain
  &&occlusionModel(1.9,5).lowpassHz===occlusionModel(1,5).lowpassHz);

// ---- 第6轮M组:极端量级(envAdsr 段长溢出 / biquad gainDb 域+系数溢出) ----
// a=1e308 旧版整段 NaN;gainDb=20000 旧版系数 Inf/NaN 毒化 state。
ok('M envAdsr magnitude guard',
  throws(() => envAdsr(100, { a: 1e308 }, 48000))
  && throws(() => envAdsr(100, { d: 1e308 }, 48000))
  && envAdsr(100, { a: 2e303, d: 2e303, r: 0 }, 48000).every(Number.isFinite)
  && envAdsr(100, { a: .01, d: .05, s: .7, r: .08 }, 48000).every(Number.isFinite));
{const st = { s1: .1, s2: -.2 };
 const k60 = biquadCoeffs('peaking', 1000, .7, 60, 48000);
 ok('M biquad gainDb domain + coeff overflow guard, state untouched',
   throws(() => biquadCoeffs('peaking', 1000, .7, 20000, 48000))
   && throws(() => biquadCoeffs('peaking', 1000, .7, 61, 48000))
   && throws(() => biquadCoeffs('peaking', 1000, .7, -61, 48000))
   && throws(() => biquadCoeffs('lowpass', 1000, 1e-320, 0, 48000))
   && Object.values(k60).every(Number.isFinite)
   && throws(() => biquad(new Float32Array([1, 0]), { type: 'peaking', f0: 1000, gainDb: 20000 }, 48000, st))
   && st.s1 === .1 && st.s2 === -.2);}


// ---- A线(2026-12-19)客观声学量测:FFT谱斜率/扫频截止/混音峰值(听感仍UNVERIFIED) ----
{
  const SR48=48000;
  const fftMag2=x=>{const n=x.length,re=Float64Array.from(x),im=new Float64Array(n);
    for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;
      if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}}
    for(let len=2;len<=n;len<<=1){const ang=-TAU/len;
      for(let i=0;i<n;i+=len)for(let k=0;k<len/2;k++){
        const wr=Math.cos(ang*k),wi=Math.sin(ang*k),ur=re[i+k],ui=im[i+k];
        const vr=re[i+k+len/2]*wr-im[i+k+len/2]*wi,vi=re[i+k+len/2]*wi+im[i+k+len/2]*wr;
        re[i+k]=ur+vr;im[i+k]=ui+vi;re[i+k+len/2]=ur-vr;im[i+k+len/2]=ui-vi;}}
    const out=new Float64Array(n/2);
    for(let i=0;i<n/2;i++)out[i]=re[i]*re[i]+im[i]*im[i];return out;};
  const slope=x=>{const seg=8192,acc=new Float64Array(seg/2);let cnt=0;
    for(let s=0;s+seg<=x.length;s+=seg/2){const w=new Float64Array(seg);
      for(let i=0;i<seg;i++)w[i]=x[s+i]*(.5-.5*Math.cos(TAU*i/(seg-1)));
      const m=fftMag2(w);for(let i=0;i<seg/2;i++)acc[i]+=m[i];cnt++;}
    const binHz=SR48/seg,pts=[];
    for(let f=100;f<=8000;f*=2){let s=0,c=0;
      for(let i=Math.floor(f/binHz);i<Math.floor(2*f/binHz);i++){s+=acc[i];c++;}
      pts.push([Math.log2(f),10*Math.log10(s/c)]);}
    const mx=pts.reduce((a,p)=>a+p[0],0)/pts.length,my=pts.reduce((a,p)=>a+p[1],0)/pts.length;
    return pts.reduce((a,p)=>a+(p[0]-mx)*(p[1]-my),0)/pts.reduce((a,p)=>a+(p[0]-mx)**2,0);};
  const n2=SR48*2;
  ok('A 噪声谱斜率 white~0 pink~-3.01 brown~-6 dB/oct',
    Math.abs(slope(noise('white',n2,mulberry32(1))))<.3
    &&Math.abs(slope(noise('pink',n2,mulberry32(1)))+3.01)<.3
    &&Math.abs(slope(noise('brown',n2,mulberry32(1)))+6.02)<.3);
  // 扫频稳态增益 vs 系数解析 |H(e^jw)|,及 LP 在 f0 处 -3.01dB
  const sweptDb=(fn,f)=>{const x=oscillator('sine',f,SR48,SR48),y=fn(x);
    return 20*Math.log10(rms(y.slice(SR48/2))/rms(x.slice(SR48/2)));};
  const analyticDb=(k,f)=>{const w=TAU*f/SR48;
    const nr=k.b0+k.b1*Math.cos(w)+k.b2*Math.cos(2*w),ni=-(k.b1*Math.sin(w)+k.b2*Math.sin(2*w));
    const dr=1+k.a1*Math.cos(w)+k.a2*Math.cos(2*w),di=-(k.a1*Math.sin(w)+k.a2*Math.sin(2*w));
    return 10*Math.log10((nr*nr+ni*ni)/(dr*dr+di*di));};
  let maxDev=0;
  for(const[type,f0,Q,g]of[['lowpass',1000,.707,0],['highpass',500,.707,0],
      ['bandpass',2000,2,0],['peaking',1000,1,6]]){
    const k=biquadCoeffs(type,f0,Q,g,SR48);
    for(const f of[f0/2,f0,f0*2])
      maxDev=Math.max(maxDev,Math.abs(
        sweptDb(x=>biquad(x,{type,f0,Q,gainDb:g},SR48),f)-analyticDb(k,f)));}
  ok('A biquad 扫频=解析传递函数(<0.01dB)',maxDev<.01);
  ok('A biquad LP f0 处 -3.01dB',
    Math.abs(sweptDb(x=>biquad(x,{type:'lowpass',f0:1000,Q:.707},SR48),1000)+3.01)<.05);
  // 遮挡截止可测:声称 lowpassHz 处实测增益应 -3.01dB(旧单极点 fc=16k 时偏 x1.49)
  let occDev=0;
  for(const[walls,dist]of[[0,0],[0,5],[1,0],[1,20],[2,5],[3,0]]){
    const occ=occlusionModel(walls,dist);
    const cues={itdSec:0,gainL:1,gainR:1,lowpassHzL:occ.lowpassHz,lowpassHzR:occ.lowpassHz};
    occDev=Math.max(occDev,Math.abs(
      sweptDb(x=>applyBinaural(x,cues,SR48).left,occ.lowpassHz)+3.01));}
  ok('A 遮挡低通声称截止处实测 -3.01dB(±0.1)',occDev<.1);
  // 混音全预设峰值<=0.95,storm 响度(RMS)最高
  const stems={sea:ambienceBed('sea',SR48,SR48,3,1),rain:ambienceBed('rain',SR48,SR48,4,1),
    wind:ambienceBed('wind',SR48,SR48,5,1),crowd:ambienceBed('stream',SR48,SR48,6,.8),
    music:padCluster([220,330,440],7,SR48,SR48),steps:footstep('gravel',SR48,3)};
  let peakOk=true;const rmsBy={};
  for(const p of Object.keys(MIXER_PRESETS)){const mix=mixStems(stems,p);
    let pk=0;for(const v of mix)pk=Math.max(pk,Math.abs(v));
    if(pk>.95+1e-9)peakOk=false;rmsBy[p]=rms(mix);}
  ok('A 混音全预设峰值<=0.95 且 storm RMS 最高',peakOk
    &&Object.entries(rmsBy).every(([p,v])=>p==='storm'||v<rmsBy.storm));
}

console.log(`audio-scape: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
