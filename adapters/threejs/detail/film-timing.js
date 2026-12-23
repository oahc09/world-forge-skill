// detail/film-timing @exact PARTIAL
// 影片 timing 单一时钟纯核: timing 文档校验、四角色交接账、导出帧计划、
// 弹簧过冲闭式解 (renderAt(t) 纯函数, 无积分状态)、导出硬检查、
// BT.709 打标校验、盲评 AB 翻转一致性。
// 2026-12-22 吸收 X 帖 sunset_evm 2135368155950125413 要点
// (主聊天读全文转述: 四角色 Director/Builder/Sound/Critic、
// timing.json 单一时钟纯函数 renderAt(t)、10s30fps 只导 300 帧、
// 弹簧过冲闭式、check.py 硬检查盲评 AB、BT.709 打标) 后原创实现:
// 未复制帖文/代码/常量, 数值皆公式推导。规格 spec/film-timing-mechanisms.md。
// 与既有件分工: detail/film-score 管乐谱/节拍/响度, systems/motion-system
// 管弹簧数值积分与帧序列指标, 本件管 timing 文件契约与导出门。
// 参数卫生: 域外/非有限抛错明错, 不静默钳制。

const fin = (v, name) => {
  if (typeof v !== 'number' || !Number.isFinite(v))
    throw new RangeError(`film-timing: ${name} must be finite, got ${v}`);
  return v;
};
const pos = (v, name) => { fin(v, name); if (v <= 0) throw new RangeError(`film-timing: ${name} must be > 0, got ${v}`); return v; };
const nonNeg = (v, name) => { fin(v, name); if (v < 0) throw new RangeError(`film-timing: ${name} must be >= 0, got ${v}`); return v; };
const arr = (v, name) => { if (!Array.isArray(v)) throw new TypeError(`film-timing: ${name} must be array`); return v; };

// ---- 导出帧计划 ----
// duration 秒 × fps = 帧数; 帧 i 的时刻 t=i/fps, i=0..count-1。
// 终点 t=duration 不导: 它是下一段的首帧, 导了就多一帧 (10s30fps
// 导 300 帧不是 301)。duration×fps 非整数时如实报 fractional,
// 不四舍五入冒充整帧 (改 duration 或 fps 到整数再导)。
export function framePlan(durationSec, fps) {
  pos(durationSec, 'durationSec'); pos(fps, 'fps');
  const exact = durationSec * fps;
  const count = Math.round(exact);
  const isInteger = Math.abs(exact - count) < 1e-9;
  return {
    durationSec, fps, exactFrames: exact, isInteger,
    count: isInteger ? count : null,
    firstT: 0,
    lastT: isInteger && count > 0 ? (count - 1) / fps : null,
    endpointT: durationSec, // 不导, 仅登记
    frameTime: i => {
      if (!Number.isInteger(i) || i < 0 || (isInteger && i >= count))
        throw new RangeError(`film-timing: frame index ${i} out of plan`);
      return i / fps;
    },
  };
}

// ---- timing 文档校验 ----
// timing.json 是单一时钟事实源: Director 写、Builder/Sound 只读查询、
// Critic 只查不改。文档形: {durationSec, fps, shots:[{id,start,dur}],
// cues:[{t,kind}], events:[{t,kind}]}; 时刻秒, 镜头相接无缝无叠、
// cue/event 落在 [0,duration) 内且按 t 升序 (乱序=双源漂移嫌疑)。
export function timingVerdict(doc) {
  if (!doc || typeof doc !== 'object') throw new TypeError('film-timing: doc must be object');
  pos(doc.durationSec, 'durationSec'); pos(doc.fps, 'fps');
  const issues = [];
  const plan = framePlan(doc.durationSec, doc.fps);
  if (!plan.isInteger) issues.push({ kind: 'non-integer-frames', exactFrames: plan.exactFrames });
  const shots = arr(doc.shots ?? [], 'shots');
  let cursor = 0;
  const ids = new Set();
  shots.forEach((s, i) => {
    if (!s || typeof s.id !== 'string' || !s.id) { issues.push({ i, kind: 'shot-no-id' }); return; }
    if (ids.has(s.id)) issues.push({ i, kind: 'shot-duplicate-id', id: s.id });
    ids.add(s.id);
    nonNeg(s.start, `shot${i}.start`); pos(s.dur, `shot${i}.dur`);
    if (Math.abs(s.start - cursor) > 1e-9)
      issues.push({ i, kind: s.start > cursor ? 'shot-gap' : 'shot-overlap', at: s.start, expect: cursor });
    cursor = s.start + s.dur;
  });
  if (shots.length && Math.abs(cursor - doc.durationSec) > 1e-9)
    issues.push({ kind: 'shots-total-mismatch', shotsEnd: cursor, durationSec: doc.durationSec });
  for (const field of ['cues', 'events']) {
    const list = arr(doc[field] ?? [], field);
    list.forEach((e, i) => {
      if (!e || typeof e.kind !== 'string' || !e.kind) { issues.push({ field, i, kind: 'no-kind' }); return; }
      fin(e.t, `${field}${i}.t`);
      if (e.t < 0 || e.t >= doc.durationSec) issues.push({ field, i, kind: 'out-of-duration', t: e.t });
      if (i > 0 && e.t < list[i - 1].t) issues.push({ field, i, kind: 'unsorted', t: e.t });
    });
  }
  return { pass: issues.length === 0, issues, plan };
}

// ---- 四角色交接账 ----
// Director 定 timing/镜头, Builder 按 renderAt(t) 纯函数出帧,
// Sound 按同一 timing 的 cues 出声, Critic 跑硬检查+盲评 AB。
// 每角色声明产物与所读 timing 版本号 (hash/版本串由宿主给),
// 版本不一致 = 有人读了旧 timing, 硬 FAIL 不靠自觉。
export const FILM_ROLES = ['director', 'builder', 'sound', 'critic'];
export function roleHandoffVerdict(roles, timingVersion) {
  arr(roles, 'roles');
  if (typeof timingVersion !== 'string' || !timingVersion)
    throw new TypeError('film-timing: timingVersion must be non-empty string');
  const issues = [], seen = new Set();
  roles.forEach((r, i) => {
    if (!r || !FILM_ROLES.includes(r.role)) { issues.push({ i, kind: 'unknown-role', role: r?.role }); return; }
    if (seen.has(r.role)) issues.push({ i, kind: 'duplicate-role', role: r.role });
    seen.add(r.role);
    if (typeof r.artifact !== 'string' || !r.artifact) issues.push({ i, kind: 'no-artifact', role: r.role });
    // director 是 timing 作者, 其余三角色必须声明读的版本且与当前一致
    if (r.role !== 'director' && r.timingVersion !== timingVersion)
      issues.push({ i, kind: 'stale-timing', role: r.role, read: r.timingVersion ?? null, expect: timingVersion });
  });
  for (const role of FILM_ROLES) if (!seen.has(role)) issues.push({ kind: 'missing-role', role });
  return { pass: issues.length === 0, issues };
}

// ---- 弹簧过冲闭式解 ----
// 二阶系统 x''=-ω²(x-target)-2ζωx' 的解析解, t 纯函数:
// renderAt(t) 任意时刻直接求值, 不积分、不带状态、scrub/倒放/并行
// 导帧全一致 (数值积分 springStep 做不到)。三档: ζ<1 欠阻尼过冲、
// ζ=1 临界、ζ>1 过阻尼。from/to/v0 为阶跃起始值/目标/初速。
export function springClosedForm(t, { from = 0, to = 1, omega, zeta, v0 = 0 } = {}) {
  nonNeg(t, 't'); fin(from, 'from'); fin(to, 'to'); fin(v0, 'v0');
  pos(omega, 'omega'); nonNeg(zeta, 'zeta');
  const d = from - to;
  if (t === 0) return from;
  if (zeta < 1) {
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    const a = d, b = (v0 + zeta * omega * d) / wd;
    return to + Math.exp(-zeta * omega * t) * (a * Math.cos(wd * t) + b * Math.sin(wd * t));
  }
  if (zeta === 1) {
    return to + Math.exp(-omega * t) * (d + (v0 + omega * d) * t);
  }
  const s = Math.sqrt(zeta * zeta - 1);
  const r1 = -omega * (zeta - s), r2 = -omega * (zeta + s);
  const c1 = (v0 - r2 * d) / (r1 - r2), c2 = d - c1;
  return to + c1 * Math.exp(r1 * t) + c2 * Math.exp(r2 * t);
}

// 过冲量与峰时刻 (阶跃 from→to、v0=0 口径): ζ>=1 无过冲。
// 过冲比 = exp(-πζ/√(1-ζ²)), 峰时刻 = π/(ω√(1-ζ²)) (derived)。
export function springOvershoot(omega, zeta) {
  pos(omega, 'omega'); nonNeg(zeta, 'zeta');
  if (zeta >= 1) return { overshootRatio: 0, peakTime: Infinity };
  const k = Math.sqrt(1 - zeta * zeta);
  return { overshootRatio: Math.exp(-Math.PI * zeta / k), peakTime: Math.PI / (omega * k) };
}

// settle 时间估计: 包络 exp(-ζωt)/√(1-ζ²) 衰减至 tol (相对阶跃幅值)。
// ζ=0 无阻尼永不 settle, 如实 Infinity 不编数。
export function springSettleTime(omega, zeta, tol = 0.02) {
  pos(omega, 'omega'); nonNeg(zeta, 'zeta'); pos(tol, 'tol');
  if (tol >= 1) throw new RangeError('film-timing: tol < 1');
  if (zeta === 0) return Infinity;
  if (zeta < 1) return Math.log(1 / (tol * Math.sqrt(1 - zeta * zeta))) / (zeta * omega);
  // 过阻尼慢极点主导: exp(-ω(ζ-√(ζ²-1))t)
  const slow = omega * (zeta - Math.sqrt(zeta * zeta - 1));
  return Math.log(1 / tol) / slow;
}

// ---- BT.709 打标 ----
// 导出视频三标签必须成套: primaries/transfer/matrix 全 bt709,
// range 声明 tv(有限)/pc(全范围) 与实际编码一致。sRGB 传递函数
// ≠ BT.709 传递函数 (原色同、曲线不同), 标 srgb 冒充 709 是硬错;
// 未打标 (unknown) 播放器各猜各的, 同样硬错。标签名归一小写去连字符。
const normTag = v => typeof v === 'string' ? v.toLowerCase().replace(/[-_ .]/g, '') : null;
export function bt709TagVerdict(tags, { range = 'tv' } = {}) {
  if (!tags || typeof tags !== 'object') throw new TypeError('film-timing: tags must be object');
  if (range !== 'tv' && range !== 'pc') throw new RangeError(`film-timing: range tv|pc, got ${range}`);
  const issues = [];
  for (const field of ['primaries', 'transfer', 'matrix']) {
    const got = normTag(tags[field]);
    if (got !== 'bt709') issues.push({ field, kind: got === null ? 'untagged' : 'wrong-tag', got: tags[field] ?? null, expect: 'bt709' });
  }
  const gotRange = normTag(tags.range);
  const rangeAlias = { tv: 'tv', limited: 'tv', mpeg: 'tv', pc: 'pc', full: 'pc', jpeg: 'pc' };
  if (rangeAlias[gotRange] !== range)
    issues.push({ field: 'range', kind: gotRange === null ? 'untagged' : 'wrong-tag', got: tags.range ?? null, expect: range });
  return { pass: issues.length === 0, issues };
}

// ---- 导出硬检查 (check.py 同型) ----
// 机械项全过才准进盲评: timing 合法、导出帧数=计划帧数、
// 709 打标成套、音画时长差在容差内 (起始带 1 帧, tuned)。
// 任一 FAIL 整体 FAIL, 不平均、不降 WARN 蒙混。
export function exportHardCheck({ timing, exportedFrames, colorTags, colorRange = 'tv', audioDurationSec = null } = {}) {
  const checks = [];
  const tv = timingVerdict(timing);
  checks.push({ name: 'timing', pass: tv.pass, issues: tv.issues });
  if (!Number.isInteger(exportedFrames) || exportedFrames < 0)
    throw new RangeError(`film-timing: exportedFrames must be non-negative integer, got ${exportedFrames}`);
  checks.push({
    name: 'frame-count', pass: tv.plan.isInteger && exportedFrames === tv.plan.count,
    exportedFrames, expect: tv.plan.count,
  });
  const cv = bt709TagVerdict(colorTags, { range: colorRange });
  checks.push({ name: 'bt709-tags', pass: cv.pass, issues: cv.issues });
  if (audioDurationSec !== null) {
    nonNeg(audioDurationSec, 'audioDurationSec');
    const driftSec = Math.abs(audioDurationSec - timing.durationSec);
    checks.push({ name: 'av-duration', pass: driftSec <= 1 / timing.fps + 1e-9, driftSec, tolSec: 1 / timing.fps });
  }
  return { pass: checks.every(c => c.pass), checks };
}

// ---- 盲评 AB 翻转一致性 ----
// 同一对帧左右互换各评一次: 两次选同一帧才算真偏好,
// 两次都选同侧 = 位置偏倚, 该判作废不计胜负 (detail2 教训机械化)。
// pairs: [{id, first:'left'|'right'|'tie', flipped:'left'|'right'|'tie'}]
// first 中 left=A; flipped 中 left=B (已互换)。折算回 A/B 记账。
export function blindABVerdict(pairs) {
  arr(pairs, 'pairs');
  const issues = [];
  let aWins = 0, bWins = 0, ties = 0, biased = 0;
  const pick = v => (v === 'left' || v === 'right' || v === 'tie') ? v : null;
  pairs.forEach((p, i) => {
    const f = pick(p?.first), fl = pick(p?.flipped);
    if (!f || !fl) { issues.push({ i, kind: 'bad-pick' }); return; }
    const firstPick = f === 'tie' ? 'tie' : f === 'left' ? 'A' : 'B';
    const flippedPick = fl === 'tie' ? 'tie' : fl === 'left' ? 'B' : 'A';
    if (firstPick === 'tie' && flippedPick === 'tie') { ties++; return; }
    if (firstPick === flippedPick) { firstPick === 'A' ? aWins++ : bWins++; return; }
    biased++; // 两次选不同帧 (含一 tie 一选): 不一致, 作废
    issues.push({ i, id: p.id ?? null, kind: 'inconsistent', firstPick, flippedPick });
  });
  const judged = aWins + bWins + ties;
  return {
    pass: issues.length === 0, issues, aWins, bWins, ties, biased,
    // 一致率: 一致判 / 总判; <1 说明评审或画面差不可分辨, 不报胜负结论
    consistency: pairs.length ? judged / pairs.length : null,
  };
}
