// detail/film-score @bound PARTIAL
// 乐谱驱动影片纯核: 整数帧节拍网格、乐谱事件查询层、音阶/网格量化、
// track→画面物绑定账、画面事件账本、BS.1770 门控响度、真峰估计、
// Karplus-Strong 拨弦参数、表演 linger 借时守恒。
// 2026-12-22 吸收 dataelement/awesome-opus-5.6 索引 22 例
// (名单 CC0-1.0; 作品归作者, 多数无 LICENSE=保留权利, 仅 bide/inkling
// 为 MIT) 的机制思想后原创实现: 只读未运行外部代码, 未复制代码/
// 歌词/角色/常量表。规格 spec/opus56-mechanisms.md。
// 参数卫生: 域外/非有限抛错明错, 不静默钳制。

const fin = (v, name) => {
  if (typeof v !== 'number' || !Number.isFinite(v))
    throw new RangeError(`film-score: ${name} must be finite, got ${v}`);
  return v;
};
const pos = (v, name) => { fin(v, name); if (v <= 0) throw new RangeError(`film-score: ${name} must be > 0, got ${v}`); return v; };
const nonNeg = (v, name) => { fin(v, name); if (v < 0) throw new RangeError(`film-score: ${name} must be >= 0, got ${v}`); return v; };
const arr = (v, name) => { if (!Array.isArray(v)) throw new TypeError(`film-score: ${name} must be array`); return v; };

// ---- 整数帧节拍网格 ----
// 选 BPM×fps 使帧/拍为整数, 镜头长/切点/Enter 全落网格倍数,
// 音画同步从浮点对齐问题变成整数断言问题。
export function beatFrameGrid(bpm, fps, beatsPerBar = 4) {
  pos(bpm, 'bpm'); pos(fps, 'fps'); pos(beatsPerBar, 'beatsPerBar');
  const framesPerBeat = fps * 60 / bpm;
  const nearestInt = Math.max(1, Math.round(framesPerBeat));
  return {
    framesPerBeat,
    framesPerBar: framesPerBeat * beatsPerBar,
    secPerBeat: 60 / bpm,
    isInteger: Math.abs(framesPerBeat - nearestInt) < 1e-9,
    // 与目标 BPM 最接近的整数网格 BPM (帧/拍取整反解)
    nearestIntegerBpm: fps * 60 / nearestInt,
    nearestFramesPerBeat: nearestInt,
  };
}

// 镜头表网格审计: 相接性 (首尾相接无缝无叠) + 每镜长为 unitFrames 倍数。
export function shotGridVerdict(shots, unitFrames) {
  arr(shots, 'shots'); pos(unitFrames, 'unitFrames');
  const issues = [];
  let cursor = 0, total = 0;
  shots.forEach((s, i) => {
    if (!s || !Number.isInteger(s.start) || !Number.isInteger(s.dur) || s.dur <= 0) {
      issues.push({ i, kind: 'bad-shot' }); return;
    }
    if (s.start !== cursor) issues.push({ i, kind: s.start > cursor ? 'gap' : 'overlap', at: s.start, expect: cursor });
    if (s.dur % unitFrames !== 0) issues.push({ i, kind: 'off-grid', dur: s.dur, unitFrames });
    cursor = s.start + s.dur; total += s.dur;
  });
  return { pass: issues.length === 0, issues, totalFrames: total, endFrame: cursor };
}

// ---- 乐谱事件查询层 ----
// 事件 {t,d,m,v} (t 秒, d 时长, m MIDI, v 力度 0..1), 按 t 升序。
// 画面每帧只查询乐谱, 不另写一份时间表: 音乐是唯一事实源。
export function makeScoreQuery(events) {
  arr(events, 'events');
  const ev = events.map((e, i) => {
    if (!e) throw new TypeError(`film-score: event ${i} null`);
    nonNeg(e.t, `event${i}.t`); pos(e.d, `event${i}.d`);
    fin(e.m, `event${i}.m`); fin(e.v, `event${i}.v`);
    if (e.v < 0 || e.v > 1) throw new RangeError(`film-score: event${i}.v out of [0,1]`);
    if (i > 0 && e.t < events[i - 1].t) throw new RangeError('film-score: events must be sorted by t');
    return { t: e.t, d: e.d, m: e.m, v: e.v };
  });
  const upper = t => { // 第一个 start > t 的下标
    let lo = 0, hi = ev.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; ev[mid].t <= t ? lo = mid + 1 : hi = mid; }
    return lo;
  };
  return {
    events: ev,
    last: t => { fin(t, 't'); const i = upper(t) - 1; return i >= 0 ? ev[i] : null; },
    next: t => { fin(t, 't'); const i = upper(t); return i < ev.length ? ev[i] : null; },
    recent: (t, windowSec) => {
      fin(t, 't'); pos(windowSec, 'windowSec');
      return ev.slice(0, upper(t)).filter(e => t - e.t <= windowSec);
    },
    // 指数衰减包络求和: 窗 = 5×decay 之外贡献 < e^-5≈0.7% 截断
    env: (t, decay) => {
      fin(t, 't'); pos(decay, 'decay');
      let s = 0;
      for (let i = upper(t) - 1; i >= 0; i--) {
        const age = t - ev[i].t;
        if (age > 5 * decay) break;
        s += ev[i].v * Math.exp(-age / decay);
      }
      return s;
    },
    active: t => { fin(t, 't'); return ev.filter(e => e.t <= t && t < e.t + e.d); },
  };
}

// 音高量化到音阶 (pitch-class 集合): 最近音级, 平局取低 (确定性)。
export function quantizeToScale(midi, scalePcs, rootPc = 0) {
  fin(midi, 'midi'); arr(scalePcs, 'scalePcs');
  if (!scalePcs.length) throw new RangeError('film-score: empty scale');
  const pcs = new Set(scalePcs.map(p => ((Math.round(p) % 12) + 12) % 12));
  const root = ((Math.round(rootPc) % 12) + 12) % 12;
  let best = null, bestDist = Infinity;
  for (let m = Math.floor(midi) - 12; m <= Math.ceil(midi) + 12; m++) {
    if (!pcs.has((((m - root) % 12) + 12) % 12)) continue;
    const d = Math.abs(m - midi);
    if (d < bestDist - 1e-12) { bestDist = d; best = m; }
  }
  return best;
}

// 实时事件吸附到时间网格 (如十六分音符): ceil 保证不早于演奏时刻。
export function liveQuantize(t, gridSec, mode = 'ceil') {
  nonNeg(t, 't'); pos(gridSec, 'gridSec');
  const q = t / gridSec;
  if (mode === 'ceil') return Math.ceil(q - 1e-9) * gridSec;
  if (mode === 'floor') return Math.floor(q + 1e-9) * gridSec;
  if (mode === 'nearest') return Math.round(q) * gridSec;
  throw new RangeError(`film-score: unknown mode ${mode}`);
}

// track 绑定账: 每条 track 必须声明画面消费者或显式纯音频,
// 防「音乐一份表、画面一份表」双源漂移。
export function trackBindingVerdict(tracks) {
  arr(tracks, 'tracks');
  const issues = [], seen = new Set();
  tracks.forEach((tr, i) => {
    if (!tr || typeof tr.name !== 'string' || !tr.name) { issues.push({ i, kind: 'no-name' }); return; }
    if (seen.has(tr.name)) issues.push({ i, kind: 'duplicate', name: tr.name });
    seen.add(tr.name);
    const hasConsumer = typeof tr.consumer === 'string' && tr.consumer.length > 0;
    if (!hasConsumer && tr.audioOnly !== true) issues.push({ i, kind: 'unbound', name: tr.name });
    if (hasConsumer && tr.audioOnly === true) issues.push({ i, kind: 'contradiction', name: tr.name });
  });
  return { pass: issues.length === 0, issues };
}

// ---- 画面事件账本 → 声音部门契约 ----
// 每镜声明 (localFrame, kind, opts); 汇总加镜偏移得全局帧。
// kind 必须在注册表内 (声音部门认得), localFrame 必须在镜内。
export function compileEventLedger(shots, kindRegistry) {
  arr(shots, 'shots');
  const kinds = new Set(arr(kindRegistry, 'kindRegistry'));
  const issues = [], events = [];
  shots.forEach((s, si) => {
    if (!s || !Number.isInteger(s.start) || !Number.isInteger(s.dur) || s.dur <= 0) {
      issues.push({ si, kind: 'bad-shot' }); return;
    }
    (s.events || []).forEach((e, ei) => {
      if (!e || !Number.isInteger(e.frame) || e.frame < 0 || e.frame >= s.dur) {
        issues.push({ si, ei, kind: 'frame-out-of-shot' }); return;
      }
      if (!kinds.has(e.kind)) { issues.push({ si, ei, kind: 'unknown-kind', value: e.kind }); return; }
      events.push({ frame: s.start + e.frame, localFrame: e.frame, shot: si, kind: e.kind, opts: e.opts || {} });
    });
  });
  events.sort((a, b) => a.frame - b.frame || a.shot - b.shot);
  return { pass: issues.length === 0, issues, events };
}

// ---- 母带测量: BS.1770 门控响度 (块均方输入) ----
// 两级门: 绝对 -70 LUFS, 相对 = 未门控响度 -10 LU。K 加权由宿主
// 在分块前完成; 本核只做门控积分, 常数 -0.691 为 BS.1770 标定。
export function loudnessGated(blockMeanSquares) {
  arr(blockMeanSquares, 'blocks');
  if (!blockMeanSquares.length) throw new RangeError('film-score: no blocks');
  blockMeanSquares.forEach((b, i) => nonNeg(b, `block${i}`));
  const lufs = ms => -0.691 + 10 * Math.log10(ms);
  const absGateMs = Math.pow(10, (-70 + 0.691) / 10);
  const aboveAbs = blockMeanSquares.filter(b => b > absGateMs);
  if (!aboveAbs.length) return { lufs: -Infinity, gatedBlocks: 0, totalBlocks: blockMeanSquares.length };
  const ungated = aboveAbs.reduce((a, b) => a + b, 0) / aboveAbs.length;
  const relGateMs = ungated * Math.pow(10, -10 / 10);
  const gated = aboveAbs.filter(b => b > relGateMs);
  const mean = gated.reduce((a, b) => a + b, 0) / gated.length;
  return { lufs: lufs(mean), gatedBlocks: gated.length, totalBlocks: blockMeanSquares.length };
}

// 真峰估计: 4× Catmull-Rom 过采样取峰 (近似, 非 sinc 精确;
// 交付门应留余量, 起始带真峰 ≤ -1 dBTP)。
export function truePeakDb(samples) {
  arr(samples, 'samples');
  if (!samples.length) throw new RangeError('film-score: no samples');
  samples.forEach((s, i) => fin(s, `sample${i}`));
  let peak = 0;
  const at = i => samples[Math.min(samples.length - 1, Math.max(0, i))];
  for (let i = 0; i < samples.length; i++) {
    peak = Math.max(peak, Math.abs(samples[i]));
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    for (let k = 1; k < 4; k++) {
      const u = k / 4, u2 = u * u, u3 = u2 * u;
      const v = 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
      peak = Math.max(peak, Math.abs(v));
    }
  }
  return peak === 0 ? -Infinity : 20 * Math.log10(peak);
}

// ---- Karplus-Strong 拨弦参数 ----
// 分数延迟全通调音: 周期 P=sr/f, 整数延迟 N=floor(P-0.5)(平均滤波
// 占半样本), 分数部分 fr 用一阶全通 C=(1-fr)/(1+fr) 补。
// 衰减 rho 由 T60 定: 每周期乘 rho, T60 内 P 周期数 = f*T60。
export function ksStringParams(freq, sampleRate, t60, pickPos = 0.5) {
  pos(freq, 'freq'); pos(sampleRate, 'sampleRate'); pos(t60, 't60');
  fin(pickPos, 'pickPos');
  if (pickPos <= 0 || pickPos >= 1) throw new RangeError('film-score: pickPos in (0,1)');
  const period = sampleRate / freq;
  if (period < 4) throw new RangeError('film-score: freq too high for sampleRate');
  const delayInt = Math.max(1, Math.floor(period - 0.5));
  const frac = period - 0.5 - delayInt;
  return {
    period,
    delayInt,
    frac,
    allpassCoeff: (1 - frac) / (1 + frac),
    rho: Math.pow(10, -3 / (freq * t60)),
    // 拨弦位置梳状: 激励 = 噪声 - 延迟 pickPos*P 的噪声, 谐波零点在 1/pickPos 倍频
    pickDelay: Math.max(1, Math.round(pickPos * period)),
    harmonicNull: 1 / pickPos,
  };
}

// ---- 表演 linger 借时 ----
// 每音节可延迟 lingerRatio×自身时值 (上限 capRatio, 起始带 0.45),
// 借的时间从前一音节的尾部出, 乐队节拍不变: 起始时刻平移,
// 总时长守恒。首音节无前借对象, linger 强制 0 并登记。
export function perfTiming(durations, lingerRatios, capRatio = 0.45) {
  arr(durations, 'durations'); arr(lingerRatios, 'lingerRatios');
  if (durations.length !== lingerRatios.length) throw new RangeError('film-score: length mismatch');
  pos(capRatio, 'capRatio');
  if (capRatio >= 1) throw new RangeError('film-score: capRatio < 1');
  const starts = [], issues = [];
  let cursor = 0;
  durations.forEach((d, i) => {
    pos(d, `dur${i}`); fin(lingerRatios[i], `linger${i}`);
    let linger = Math.min(Math.max(lingerRatios[i], 0), capRatio) * d;
    if (lingerRatios[i] > capRatio) issues.push({ i, kind: 'linger-capped' });
    if (i === 0 && linger > 0) { issues.push({ i, kind: 'first-no-borrow' }); linger = 0; }
    starts.push(cursor + linger);
    cursor += d;
  });
  return { starts, totalDur: cursor, issues };
}
