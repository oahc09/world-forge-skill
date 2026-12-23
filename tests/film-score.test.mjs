// film-score 纯核单测: 节拍网格/乐谱查询/量化/绑定账/事件账本/
// 响度门控/真峰/KS 拨弦/linger 借时。判据=解析真值/恒等/负对照。
// node tests/film-score.test.mjs
import {
  beatFrameGrid, shotGridVerdict, makeScoreQuery, quantizeToScale,
  liveQuantize, trackBindingVerdict, compileEventLedger,
  loudnessGated, truePeakDb, ksStringParams, perfTiming,
} from '../adapters/threejs/detail/film-score.js';

let pass = 0, fail = 0;
const ok = (n, c, e = '') => { c ? pass++ : (fail++, console.log('FAIL', n, e)); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
const throws = (n, fn) => { try { fn(); ok(n, false, 'no throw'); } catch { ok(n, true); } };

// 节拍网格: 160BPM@24fps=9 帧/拍整数; 100BPM@24=14.4 非整数
{
  const g = beatFrameGrid(160, 24);
  ok('grid 9fpb', g.framesPerBeat === 9 && g.isInteger && g.framesPerBar === 36);
  const g2 = beatFrameGrid(144, 24);
  ok('grid 10fpb', g2.framesPerBeat === 10 && g2.isInteger);
  const g3 = beatFrameGrid(100, 24);
  ok('grid non-int', !g3.isInteger && near(g3.framesPerBeat, 14.4));
  ok('grid nearest bpm', near(g3.nearestIntegerBpm, 24 * 60 / 14));
  throws('grid bpm 0', () => beatFrameGrid(0, 24));
  throws('grid NaN', () => beatFrameGrid(NaN, 24));
}
// 镜头网格审计
{
  const good = shotGridVerdict([{ start: 0, dur: 36 }, { start: 36, dur: 72 }, { start: 108, dur: 36 }], 36);
  ok('shots pass', good.pass && good.totalFrames === 144 && good.endFrame === 144);
  const gap = shotGridVerdict([{ start: 0, dur: 36 }, { start: 40, dur: 36 }], 36);
  ok('shots gap caught', !gap.pass && gap.issues[0].kind === 'gap');
  const off = shotGridVerdict([{ start: 0, dur: 40 }], 36);
  ok('shots off-grid caught', !off.pass && off.issues.some(i => i.kind === 'off-grid'));
  const overlap = shotGridVerdict([{ start: 0, dur: 72 }, { start: 36, dur: 36 }], 36);
  ok('shots overlap caught', !overlap.pass && overlap.issues[0].kind === 'overlap');
}
// 乐谱查询
{
  const q = makeScoreQuery([
    { t: 0, d: 0.5, m: 60, v: 1 }, { t: 0.6, d: 0.5, m: 64, v: 0.5 }, { t: 1.2, d: 1, m: 67, v: 0.8 },
  ]);
  ok('last', q.last(0.7).m === 64 && q.last(-0.1) === null && q.last(99).m === 67);
  ok('next', q.next(0.7).m === 67 && q.next(99) === null);
  ok('recent', q.recent(1.2, 0.6).length === 2);
  ok('active', q.active(0.65).length === 1 && q.active(0.55).length === 0);
  // env 解析值: t=0.6 decay=0.6: 0.5 + 1*exp(-1)
  ok('env analytic', near(q.env(0.6, 0.6), 0.5 + Math.exp(-1), 1e-12));
  ok('env far zero-ish', q.env(100, 0.1) === 0);
  throws('unsorted throws', () => makeScoreQuery([{ t: 1, d: 1, m: 60, v: 1 }, { t: 0, d: 1, m: 60, v: 1 }]));
  throws('v out of range', () => makeScoreQuery([{ t: 0, d: 1, m: 60, v: 2 }]));
}
// 量化
{
  const penta = [0, 2, 4, 7, 9];
  ok('quantize in-scale identity', quantizeToScale(64, penta) === 64);
  ok('quantize nearest low tie', quantizeToScale(63, penta) === 62); // 62/64 等距取低
  ok('quantize root shift', quantizeToScale(61, penta, 1) === 61);
  throws('quantize empty scale', () => quantizeToScale(60, []));
  ok('liveQuantize ceil', near(liveQuantize(0.61, 0.15), 0.75));
  ok('liveQuantize on-grid stays', near(liveQuantize(0.6, 0.15), 0.6));
  ok('liveQuantize floor/nearest', near(liveQuantize(0.61, 0.15, 'floor'), 0.6) && near(liveQuantize(0.68, 0.15, 'nearest'), 0.75));
  throws('liveQuantize bad mode', () => liveQuantize(0, 1, 'x'));
}
// 绑定账
{
  ok('binding pass', trackBindingVerdict([{ name: 'melody', consumer: 'steam' }, { name: 'pad', audioOnly: true }]).pass);
  const bad = trackBindingVerdict([{ name: 'a' }, { name: 'a', consumer: 'x' }, { name: 'b', consumer: 'y', audioOnly: true }]);
  ok('binding catches 3 kinds', !bad.pass && bad.issues.length === 3);
}
// 事件账本
{
  const r = compileEventLedger([
    { start: 0, dur: 36, events: [{ frame: 0, kind: 'hit' }, { frame: 9, kind: 'step' }] },
    { start: 36, dur: 72, events: [{ frame: 71, kind: 'hit' }] },
  ], ['hit', 'step']);
  ok('ledger compile', r.pass && r.events.length === 3 && r.events[2].frame === 107);
  const bad = compileEventLedger([{ start: 0, dur: 36, events: [{ frame: 36, kind: 'hit' }, { frame: 0, kind: 'nope' }] }], ['hit']);
  ok('ledger catches oob+unknown', !bad.pass && bad.issues.length === 2);
}
// 响度门控: 恒定块 ms=0.01 → LUFS=-0.691-20=-20.691
{
  const r = loudnessGated(new Array(10).fill(0.01));
  ok('lufs constant', near(r.lufs, -20.691, 1e-9) && r.gatedBlocks === 10);
  // 静默块被绝对门剔除, 不拉低
  const r2 = loudnessGated([...new Array(10).fill(0.01), ...new Array(10).fill(0)]);
  ok('lufs silence gated', near(r2.lufs, -20.691, 1e-9) && r2.gatedBlocks === 10);
  ok('lufs all silence -inf', loudnessGated([0, 0]).lufs === -Infinity);
  throws('lufs empty', () => loudnessGated([]));
}
// 真峰: 正弦峰值 0.5 → 约 -6.02dB, 过采样不低于样本峰
{
  const s = Array.from({ length: 480 }, (_, i) => 0.5 * Math.sin(2 * Math.PI * 440 * i / 48000));
  const tp = truePeakDb(s);
  ok('truepeak sine', tp > -6.1 && tp < -5.9, String(tp));
  ok('truepeak silence', truePeakDb([0, 0, 0]) === -Infinity);
  // 样本间峰: [0, 0.9, 0.9, 0] 过采样峰 > 0.9
  ok('truepeak intersample', truePeakDb([0, 0.9, 0.9, 0]) > 20 * Math.log10(0.9));
}
// KS 拨弦: 440Hz@48k period=109.09, rho 由 T60 解析
{
  const k = ksStringParams(440, 48000, 2, 0.5);
  ok('ks period', near(k.period, 48000 / 440));
  ok('ks delay+frac reconstruct', near(k.delayInt + k.frac + 0.5, k.period));
  ok('ks rho analytic', near(k.rho, Math.pow(10, -3 / 880), 1e-12));
  ok('ks allpass in (-1,1)', k.allpassCoeff > -1 && k.allpassCoeff < 1);
  ok('ks pick null', k.harmonicNull === 2);
  throws('ks pickPos edge', () => ksStringParams(440, 48000, 2, 1));
}
// linger 借时: 总时长守恒, 首音节不借, 超上限钳+登记
{
  const r = perfTiming([1, 1, 1], [0.3, 0.2, 0.9]);
  ok('perf starts', near(r.starts[0], 0) && near(r.starts[1], 1.2) && near(r.starts[2], 2.45));
  ok('perf total conserved', r.totalDur === 3);
  ok('perf issues', r.issues.length === 2);
  throws('perf length mismatch', () => perfTiming([1], [0, 0]));
}

console.log(`film-score: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
