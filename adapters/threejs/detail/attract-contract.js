// detail/attract-contract @bound PARTIAL
// Attract 自玩/demo-bot 验收契约纯核: 自玩相位与闲置归还、
// watchdog 卡死审计、接管干净度、demo 与正式同规则审计
// (防 demo 偷改难度)、机制覆盖窗、bot 分档分离验收、
// 多种子失败搜索账。
// 2026-12-22 吸收 Opus 5.6 六仓索引的机制思想后原创实现
// (JackChen-me games 名单 CC0 作品归作者; emilyduet/opus-demos
// CC BY-NC 4.0 禁商用; mehditalebidev showcase MIT): 只读未运行
// 外部代码, 未复制代码/资产/常量。规格 spec/opus56-6repos-mechanisms.md。
// 参数卫生: 域外/非有限抛错明错, 不静默钳制。

const fin = (v, n) => { if (typeof v !== 'number' || !Number.isFinite(v)) throw new RangeError(`attract-contract: ${n} must be finite, got ${v}`); return v; };
const pos = (v, n) => { fin(v, n); if (v <= 0) throw new RangeError(`attract-contract: ${n} must be > 0, got ${v}`); return v; };
const arr = (v, n) => { if (!Array.isArray(v)) throw new TypeError(`attract-contract: ${n} must be array`); return v; };
const obj = (v, n) => { if (!v || typeof v !== 'object' || Array.isArray(v)) throw new TypeError(`attract-contract: ${n} must be object`); return v; };

// ---- 自玩相位 ----
// attract 与 play 走同一代码路径, 区别只在输入源。相位由
// (now, lastInputAt) 纯函数决定: 从未输入或闲置超 idleReturnSec
// 回 attract; attract 内 loopT 为循环内时刻, 供确定性编排
// (如 60s 展示全部机制) 按 t 查询, 可 scrub 可复现。
export function attractPhase({ now, lastInputAt = null, idleReturnSec, attractLoopSec }) {
  fin(now, 'now'); pos(idleReturnSec, 'idleReturnSec'); pos(attractLoopSec, 'attractLoopSec');
  if (lastInputAt !== null) fin(lastInputAt, 'lastInputAt');
  const idle = lastInputAt === null ? Infinity : now - lastInputAt;
  if (idle < 0) throw new RangeError('attract-contract: lastInputAt after now');
  const phase = idle >= idleReturnSec ? 'attract' : 'play';
  return {
    phase,
    inputSource: phase === 'attract' ? 'bot' : 'player',
    idleSec: idle === Infinity ? null : idle,
    loopT: phase === 'attract' ? ((now % attractLoopSec) + attractLoopSec) % attractLoopSec : null,
    // 距归还还剩几秒 (play 相位); attract 相位为 0
    returnInSec: phase === 'play' ? idleReturnSec - idle : 0,
  };
}

// ---- watchdog 卡死审计 ----
// samples: [{t, progress}] progress 为单调量 (得分/关卡/位移累计)。
// 任一 stallSec 窗口内 progress 无增长即卡死段; attract 编排
// 必须自带 watchdog, 卡死要能被机械发现而不是靠人看。
export function watchdogVerdict(samples, stallSec) {
  arr(samples, 'samples'); pos(stallSec, 'stallSec');
  if (samples.length < 2) throw new RangeError('attract-contract: watchdog needs >=2 samples');
  let prevT = -Infinity, lastProgress = null, lastAdvanceT = null;
  const stalls = [];
  for (const [i, s] of samples.entries()) {
    obj(s, `samples${i}`); fin(s.t, `samples${i}.t`); fin(s.progress, `samples${i}.progress`);
    if (s.t < prevT) throw new RangeError('attract-contract: samples t must be non-decreasing');
    prevT = s.t;
    if (lastProgress === null || s.progress > lastProgress) {
      if (lastAdvanceT !== null && s.t - lastAdvanceT > stallSec)
        stalls.push({ from: lastAdvanceT, to: s.t, durSec: s.t - lastAdvanceT });
      lastProgress = s.progress; lastAdvanceT = s.t;
    }
  }
  const tail = samples[samples.length - 1].t - lastAdvanceT;
  if (tail > stallSec) stalls.push({ from: lastAdvanceT, to: samples[samples.length - 1].t, durSec: tail });
  return { pass: stalls.length === 0, stalls, maxStallSec: stalls.reduce((m, s) => Math.max(m, s.durSec), 0) };
}

// ---- 接管干净度 ----
// 首次真实输入接管时, 除控制源等白名单键外状态不得跳变:
// bot 攒的分数/位置/资源原样交玩家, 不重置不偷换。
export function takeoverAudit(before, after, allowedKeys = ['inputSource']) {
  obj(before, 'before'); obj(after, 'after'); arr(allowedKeys, 'allowedKeys');
  const allowed = new Set(allowedKeys);
  const issues = [];
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (allowed.has(k)) continue;
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k]))
      issues.push({ key: k, before: before[k], after: after[k] });
  }
  return { pass: issues.length === 0, issues };
}

// ---- demo 与正式同规则审计 ----
// demo/bot 验收若偷改难度参数 (放慢敌人/多给资源), 验收
// 结论无效。所有参数差异必须显式声明并给理由; 未声明差异
// 即作弊嫌疑, 机械判 FAIL。declared: [{key, reason}]。
export function demoRulesAudit(playParams, demoParams, declared = []) {
  obj(playParams, 'playParams'); obj(demoParams, 'demoParams'); arr(declared, 'declared');
  const declaredMap = new Map();
  for (const [i, d] of declared.entries()) {
    obj(d, `declared${i}`);
    if (typeof d.key !== 'string' || !d.key) throw new TypeError(`attract-contract: declared${i}.key`);
    if (typeof d.reason !== 'string' || !d.reason) throw new TypeError(`attract-contract: declared${i}.reason required`);
    declaredMap.set(d.key, d.reason);
  }
  const undeclared = [], declaredDiffs = [];
  for (const k of new Set([...Object.keys(playParams), ...Object.keys(demoParams)])) {
    if (JSON.stringify(playParams[k]) === JSON.stringify(demoParams[k])) continue;
    const entry = { key: k, play: playParams[k], demo: demoParams[k] };
    if (declaredMap.has(k)) declaredDiffs.push({ ...entry, reason: declaredMap.get(k) });
    else undeclared.push(entry);
  }
  return { pass: undeclared.length === 0, undeclared, declaredDiffs };
}

// ---- 机制覆盖窗 ----
// attract 编排要在窗口内展示全部核心机制 (卖点全露面),
// shown: [{mechanism, t}], required: [name]。缺失与超时分开报。
export function mechanismCoverage(shown, required, windowSec) {
  arr(shown, 'shown'); arr(required, 'required'); pos(windowSec, 'windowSec');
  const firstAt = new Map();
  for (const [i, s] of shown.entries()) {
    obj(s, `shown${i}`); fin(s.t, `shown${i}.t`);
    if (typeof s.mechanism !== 'string' || !s.mechanism) throw new TypeError(`attract-contract: shown${i}.mechanism`);
    if (!firstAt.has(s.mechanism) || s.t < firstAt.get(s.mechanism)) firstAt.set(s.mechanism, s.t);
  }
  const missing = [], late = [];
  for (const name of required) {
    if (!firstAt.has(name)) missing.push(name);
    else if (firstAt.get(name) > windowSec) late.push({ mechanism: name, t: firstAt.get(name) });
  }
  return { pass: missing.length === 0 && late.length === 0, missing, late,
    coverage: required.length ? (required.length - missing.length) / required.length : 1 };
}

// ---- bot 分档分离验收 ----
// 难度曲线成立的机械判据: 按预期强弱序给 bot 分档跑分,
// 相邻档差须 >= minGap 且严格递增; 分不开说明难度旋钮
// 没真起作用或 bot 不分层。tiers 按弱→强序传入。
export function botSeparationVerdict(tiers, minGap) {
  arr(tiers, 'tiers'); fin(minGap, 'minGap');
  if (tiers.length < 2) throw new RangeError('attract-contract: botSeparation needs >=2 tiers');
  if (minGap < 0) throw new RangeError('attract-contract: minGap must be >= 0');
  const gaps = [], issues = [];
  tiers.forEach((t, i) => {
    obj(t, `tiers${i}`); fin(t.score, `tiers${i}.score`);
    if (i > 0) {
      const gap = t.score - tiers[i - 1].score;
      gaps.push(gap);
      if (gap < minGap) issues.push({ from: tiers[i - 1].name ?? i - 1, to: t.name ?? i, gap });
    }
  });
  return { pass: issues.length === 0, gaps, issues };
}

// ---- 多种子失败搜索账 ----
// 单种子跑通不算验收: results [{seed, ok, note?}] 汇总失败
// 种子清单与通过率; 失败种子必须留账可复现, 不许只报最好。
export function seedSearchAudit(results) {
  arr(results, 'results');
  if (!results.length) throw new RangeError('attract-contract: seedSearch needs >=1 result');
  const seen = new Set(), failures = [];
  let okCount = 0;
  for (const [i, r] of results.entries()) {
    obj(r, `results${i}`);
    if (r.seed === undefined) throw new TypeError(`attract-contract: results${i}.seed required`);
    const key = JSON.stringify(r.seed);
    if (seen.has(key)) throw new RangeError(`attract-contract: duplicate seed ${key}`);
    seen.add(key);
    if (typeof r.ok !== 'boolean') throw new TypeError(`attract-contract: results${i}.ok must be boolean`);
    if (r.ok) okCount++; else failures.push({ seed: r.seed, note: r.note ?? null });
  }
  return { total: results.length, okCount, passRate: okCount / results.length, failures,
    pass: failures.length === 0 };
}
