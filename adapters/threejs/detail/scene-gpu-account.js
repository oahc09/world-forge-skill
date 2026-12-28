// detail/scene-gpu-account @exact PARTIAL 整场景 GPU 帧时账纯核
// (spec/eval-freeze-four-arm-mechanisms.md §4, 任务 20): 样本汇总
// (中位/p95 最近秩/p99/hitch)、disjoint 与非正样本丢弃率降级、
// 渲染器种类判定、缺钩子/软件后端 BLOCKED、样本不足 PARTIAL、
// p95 目标判定、A/B/A 对照比值。tools/gpu-verify.mjs --scene 是
// 采集端, 本件是判定端; 渲染器口径单源在此, gpu-verify 复用。
// 边界: 本机无真 GPU, 真实帧时数字未实测 (BLOCKED); 帧时只证
// 性能不证画面——快而丑的帧 p95 照样过, 不许拿帧时冒充画面证据。
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const round3 = v => v === null ? null : Math.round(v * 1000) / 1000;

// 渲染器种类: 与 gpu-verify 原口径逐字一致 (先排除已知软件/虚拟
// 后端, 再认已知硬件系列, 认不出判 unknown 保守阻断)。
// 这是名字匹配不是硬件身份证明: 名字能伪造, 结论须带此限定。
export function classifyRenderer(renderer = '') {
  if (/swiftshader|llvmpipe|softpipe|swrast|lavapipe|software|basic render|warp\b|virtualbox|vmware|virgl|virtual gpu|microsoft remote|mesa offscreen|cpu renderer/i.test(renderer))
    return 'software-or-virtual';
  return /\b(GeForce|Quadro|RTX|GTX|Radeon|Adreno|Mali|PowerVR)\b|Intel.*(Graphics|Iris|Arc)|Apple (M\d+|A\d+|GPU)|NVIDIA.*(Tesla|T\d{3,4}|[AH]\d{2,3})/i.test(renderer)
    ? 'hardware' : 'unknown';
}

// 最近秩分位: p95 = 排序后第 ceil(0.95*n) 个 (与 gpu-verify 既有
// 口径一致)。不用插值分位: 样本少时插值会编出没测到的帧时。
export function nearestRank(sortedAsc, q) {
  if (!sortedAsc.length) return null;
  const rank = Math.min(sortedAsc.length,
    Math.max(1, Math.ceil(q * sortedAsc.length)));
  return sortedAsc[rank - 1];
}

// 样本汇总。samples: 数字数组, 或 [{ms, disjoint}] 对象数组。
// disjoint (GPU 时钟事件期间样本不可信) 与非正/非有限样本丢弃
// 并计数: 丢弃率本身是证据质量指标, 丢太多说明这轮测量不可信。
export function summarizeSamples(samples) {
  const list = Array.isArray(samples) ? samples : [];
  const valid = [];
  let disjoint = 0, nonPositive = 0;
  for (const s of list) {
    const ms = isNum(s) ? s : s?.ms;
    if (s && typeof s === 'object' && s.disjoint === true) { disjoint++; continue; }
    if (!isNum(ms) || ms <= 0) { nonPositive++; continue; }
    valid.push(ms);
  }
  valid.sort((a, b) => a - b);
  const n = valid.length;
  const median = n === 0 ? null
    : n % 2 ? valid[(n - 1) / 2] : (valid[n / 2 - 1] + valid[n / 2]) / 2;
  const hitchThreshold = median === null ? null : 2 * median;
  const hitches = median === null ? 0
    : valid.filter(ms => ms > hitchThreshold).length;
  const discarded = disjoint + nonPositive;
  return {
    attempts: list.length, valid: n, discarded, disjoint, nonPositive,
    discardRate: list.length ? round3(discarded / list.length) : null,
    medianMs: round3(median),
    p95Ms: round3(nearestRank(valid, 0.95)),
    p99Ms: round3(nearestRank(valid, 0.99)),
    meanMs: n ? round3(valid.reduce((s, v) => s + v, 0) / n) : null,
    minMs: n ? round3(valid[0]) : null,
    maxMs: n ? round3(valid[n - 1]) : null,
    hitchCount: hitches,
    hitchRate: n ? round3(hitches / n) : null,
    hitchThresholdMs: round3(hitchThreshold),
    samplesMs: valid.map(round3),
  };
}

// 计时环形池: 固定容量, 满了覆盖最旧并计数。采集端用它保证长
// 采样不无限涨内存; overwritten>0 说明窗口被截断, 报告须声明
// 实际保留的是最近 capacity 个样本, 不是全程。
export function createTimingRing(capacity) {
  if (!Number.isInteger(capacity) || capacity <= 0)
    throw new TypeError('scene-gpu: ring capacity must be positive integer');
  const buf = new Array(capacity);
  let head = 0, size = 0, overwritten = 0;
  return {
    capacity,
    push(v) {
      if (size === capacity) overwritten++;
      buf[head] = v; head = (head + 1) % capacity;
      size = Math.min(size + 1, capacity);
    },
    values() {
      const start = size === capacity ? head : 0;
      return Array.from({ length: size },
        (_, i) => buf[(start + i) % capacity]);
    },
    get size() { return size; },
    get overwritten() { return overwritten; },
  };
}

// 整场景判定。report: {hookPresent, renderer, samples, warmupFrames?,
// timerQuery?: boolean}。opts: {targetP95Ms, minSamples=60,
// maxDiscardRate=0.1}。判定序 fail-closed:
// 缺钩子/软件或未知后端 -> BLOCKED (没测到真 GPU, 不是测了不行);
// 有效样本不足或丢弃率超限或无计时扩展 -> PARTIAL (测了但证据
// 不够硬); 无 p95 目标 -> PARTIAL 只报数; p95<=目标 PASS (恰等
// 通过), 超目标 FAIL。minSamples/maxDiscardRate 起始带 estimated。
export function sceneGpuVerdict(report = {},
  { targetP95Ms = null, minSamples = 60, maxDiscardRate = 0.1 } = {}) {
  const backend = classifyRenderer(report.renderer ?? '');
  const summary = summarizeSamples(report.samples);
  const base = { backend, renderer: report.renderer ?? '',
    summary, targetP95Ms, minSamples, maxDiscardRate,
    warmupFrames: report.warmupFrames ?? null };
  if (report.hookPresent !== true)
    return { ...base, verdict: 'BLOCKED',
      reason: '缺合作式钩子 window.__worldforgeProbe: 场景未接入测量, 无样本可判' };
  if (backend !== 'hardware')
    return { ...base, verdict: 'BLOCKED',
      reason: `渲染器判 ${backend} (${report.renderer || '未知'}): `
        + '软件/虚拟/未知后端帧时不代表真 GPU, 判 BLOCKED 不判慢' };
  if (report.failure)
    return { ...base, verdict: 'FAIL',
      reason: '场景 render 抛错: ' + report.failure };
  if (report.timerQuery === false)
    return { ...base, verdict: 'PARTIAL',
      reason: '无 EXT_disjoint_timer_query: 只有 CPU 墙钟, 不是 GPU 帧时' };
  if (summary.valid < minSamples)
    return { ...base, verdict: 'PARTIAL',
      reason: `有效样本 ${summary.valid} < ${minSamples}: p95 尾部不可信, 样本不足` };
  if (summary.discardRate !== null && summary.discardRate > maxDiscardRate)
    return { ...base, verdict: 'PARTIAL',
      reason: `丢弃率 ${summary.discardRate} > ${maxDiscardRate} `
        + `(disjoint ${summary.disjoint} + 非正 ${summary.nonPositive}): 测量环境不稳, 降级` };
  if (!isNum(targetP95Ms) || targetP95Ms <= 0)
    return { ...base, verdict: 'PARTIAL',
      reason: '未声明 p95 目标: 只报帧时分布, 不判过/不过' };
  const pass = summary.p95Ms <= targetP95Ms;
  return { ...base, verdict: pass ? 'PASS' : 'FAIL',
    reason: pass
      ? `p95 ${summary.p95Ms}ms <= 目标 ${targetP95Ms}ms (恰等算过)`
      : `p95 ${summary.p95Ms}ms > 目标 ${targetP95Ms}ms` };
}

// A/B/A 对照: 同场景 A 测两次夹 B 一次。A2/A 漂移超容差说明
// 机器状态在变 (热降频/后台负载), B/A 比值不可归因, 判 PARTIAL;
// 漂移内才报 B 相对 A 的中位/p95 比值 (<1 变快)。容差 estimated。
export function abaCompare(a, b, a2, { driftTolerance = 0.1 } = {}) {
  const sa = summarizeSamples(a?.samples ?? a);
  const sb = summarizeSamples(b?.samples ?? b);
  const sa2 = summarizeSamples(a2?.samples ?? a2);
  if (!sa.medianMs || !sb.medianMs || !sa2.medianMs)
    return { verdict: 'BLOCKED', a: sa, b: sb, a2: sa2,
      reason: 'A/B/A 任一侧无有效样本: 对照不成立' };
  const driftMedian = round3(sa2.medianMs / sa.medianMs);
  const driftP95 = round3(sa2.p95Ms / sa.p95Ms);
  const drifted = Math.abs(driftMedian - 1) > driftTolerance
    || Math.abs(driftP95 - 1) > driftTolerance;
  return {
    verdict: drifted ? 'PARTIAL' : 'PASS',
    a: sa, b: sb, a2: sa2, driftTolerance,
    drift: { medianRatio: driftMedian, p95Ratio: driftP95 },
    effect: { medianRatio: round3(sb.medianMs / sa.medianMs),
      p95Ratio: round3(sb.p95Ms / sa.p95Ms) },
    reason: drifted
      ? `A2/A 漂移 中位×${driftMedian} p95×${driftP95} 超容差 ${driftTolerance}: `
        + '机器状态在变, B/A 比值不可归因'
      : `A2/A 漂移在容差内, B/A 中位×${round3(sb.medianMs / sa.medianMs)} `
        + `p95×${round3(sb.p95Ms / sa.p95Ms)} 可归因于 B 的改动`,
  };
}
