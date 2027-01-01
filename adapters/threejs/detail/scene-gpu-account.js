// detail/scene-gpu-account @exact PARTIAL 整场景 GPU 帧时账纯核
// (spec/eval-freeze-four-arm-mechanisms.md §4, 任务 20-24): 样本
// 汇总 (中位/p95 最近秩/p99/hitch)、disjoint 与非正样本丢弃率
// 降级、渲染器种类判定、证据可信度判定 (实测名定后端, 自报名
// 只作诊断)、缺钩子/软件后端/软件对照 BLOCKED、样本不足
// PARTIAL、p95 目标判定、A/B/A 对照比值、动态质量阶梯、资源
// 生命周期与分阶段计时汇总、探针 URL 参数解析。
// tools/gpu-verify.mjs --scene 是采集端, 本件是判定端; 渲染器
// 口径单源在此, gpu-verify 复用。
// 可信度口径 (P0 修复): 后端只由 measuredRenderer (采集端从真
// WebGL2 上下文 UNMASKED_RENDERER 读到的名字) 判定。场景自报
// claimedRenderer 与旧字段 renderer 一律只作 claimed 诊断, 永不
// 参与后端判定——旧报告只有 renderer 时按 claimed 处理, 无
// measuredRenderer 即后端 unknown 判 BLOCKED (迁移: 采集端须
// 显式写 measuredRenderer, 见 gpu-verify sceneProbe)。
// 边界: 本机无真 GPU, 真实帧时数字未实测 (BLOCKED); 帧时只证
// 性能不证画面——快而丑的帧 p95 照样过, 不许拿帧时冒充画面证据。
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const round3 = v => v === null ? null : Math.round(v * 1000) / 1000;
const asName = v => typeof v === 'string' ? v : '';

// 渲染器种类: 与 gpu-verify 原口径逐字一致 (先排除已知软件/虚拟
// 后端, 再认已知硬件系列, 认不出判 unknown 保守阻断)。
// 这是名字匹配不是硬件身份证明: 名字能伪造, 结论须带此限定。
// 所以名字必须来自采集端实测上下文, 不能来自场景自报。
export function classifyRenderer(renderer = '') {
  if (/swiftshader|llvmpipe|softpipe|swrast|lavapipe|software|basic render|warp\b|virtualbox|vmware|virgl|virtual gpu|microsoft remote|mesa offscreen|cpu renderer/i.test(renderer))
    return 'software-or-virtual';
  return /\b(GeForce|Quadro|RTX|GTX|Radeon|Adreno|Mali|PowerVR)\b|Intel.*(Graphics|Iris|Arc)|Apple (M\d+|A\d+|GPU)|NVIDIA.*(Tesla|T\d{3,4}|[AH]\d{2,3})/i.test(renderer)
    ? 'hardware' : 'unknown';
}

// 证据可信度评估: 把一份场景报告的身份字段归一化并列出阻断/
// 降级原因。sceneGpuVerdict 与 abaCompare 共用, 保证两条通路
// 口径一致。opts.control 是采集端声明的软件对照开关, 与报告内
// control/softwareControl 任一为 true 即视为软件对照。
// blocked: 证据根本不成立 (没测到真 GPU), 判 BLOCKED;
// partial: 测到了但证据不够硬, 至多 PARTIAL。
export function sceneEvidence(report = {}, { control = false } = {}) {
  const measuredRenderer = asName(report.measuredRenderer);
  // 旧字段 renderer 降级为 claimed: 它可能来自场景自报, 不可信。
  // 报告显式带 claimedRenderer (哪怕空串=未自报) 时不再回退旧
  // 字段, 免得采集端写的 renderer=实测名被误读成自报。
  const claimedRenderer = typeof report.claimedRenderer === 'string'
    ? report.claimedRenderer : asName(report.renderer);
  const backend = classifyRenderer(measuredRenderer);
  const claimedBackend = claimedRenderer
    ? classifyRenderer(claimedRenderer) : null;
  const softwareControl = control === true
    || report.control === true || report.softwareControl === true;
  // 不一致: 采集端已标记, 或自报种类与实测种类不同。自报只是
  // 诊断, 不一致本身说明场景的身份声明不可信。
  const rendererMismatch = report.rendererMismatch === true
    || (claimedBackend !== null && claimedBackend !== backend);
  const anomalies = [];
  if (rendererMismatch) anomalies.push('renderer-mismatch');
  if (softwareControl) anomalies.push('software-control');
  const blocked = [], partial = [];
  if (report.hookPresent !== true)
    blocked.push('缺合作式钩子 window.__worldforgeProbe: '
      + '场景未接入测量, 无样本可判');
  if (softwareControl)
    blocked.push('软件对照 (--software-control) 强制软件后端: '
      + '本轮是负对照, 无条件禁止硬件 PASS');
  if (report.webgl2 !== true)
    blocked.push('webgl2 非 true (缺失或上下文不是 WebGL2): '
      + '没有可信的 GPU 上下文证据');
  if (backend !== 'hardware')
    blocked.push(`实测渲染器判 ${backend} (${measuredRenderer || '无实测名'}): `
      + '软件/虚拟/未知后端帧时不代表真 GPU, 判 BLOCKED 不判慢'
      + (rendererMismatch
        ? `; 且自报 "${claimedRenderer}" 与实测不一致 (rendererMismatch)`
        : ''));
  if (report.timerQuery !== true)
    partial.push('timerQuery 非 true (缺字段或无 '
      + 'EXT_disjoint_timer_query): 只有 CPU 墙钟或未知计时来源, '
      + '不是可信 GPU 帧时');
  if (rendererMismatch && backend === 'hardware')
    partial.push(`自报渲染器 "${claimedRenderer}" 与实测 `
      + `"${measuredRenderer}" 不一致 (rendererMismatch): `
      + '身份声明不可信, 至少降级 PARTIAL');
  return { measuredRenderer, claimedRenderer, backend, claimedBackend,
    rendererMismatch, softwareControl, anomalies, blocked, partial };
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

// 整场景判定。report: {hookPresent, measuredRenderer,
// claimedRenderer?, renderer? (旧字段, 按 claimed), webgl2,
// timerQuery, control?/softwareControl?, rendererMismatch?,
// samples, warmupFrames?, failure?}。opts: {targetP95Ms,
// minSamples=60, maxDiscardRate=0.1, control}。判定序
// fail-closed: 证据阻断 (缺钩子/软件对照/webgl2 非 true/实测
// 后端非硬件) -> BLOCKED; render 抛错 -> FAIL; 证据降级
// (timerQuery 非 true/自报不一致) 或有效样本不足或丢弃率超限
// -> PARTIAL; 无 p95 目标 -> PARTIAL 只报数; p95<=目标 PASS
// (恰等通过), 超目标 FAIL。minSamples/maxDiscardRate 起始带
// estimated。缺字段一律按无效处理, 不默认有效。
export function sceneGpuVerdict(report = {},
  { targetP95Ms = null, minSamples = 60, maxDiscardRate = 0.1,
    control = false } = {}) {
  const ev = sceneEvidence(report, { control });
  const summary = summarizeSamples(report.samples);
  const base = { backend: ev.backend, claimedBackend: ev.claimedBackend,
    measuredRenderer: ev.measuredRenderer,
    claimedRenderer: ev.claimedRenderer,
    renderer: ev.measuredRenderer,
    rendererMismatch: ev.rendererMismatch,
    softwareControl: ev.softwareControl,
    anomalies: ev.anomalies,
    hookPresent: report.hookPresent === true,
    webgl2: report.webgl2 ?? null,
    timerQuery: report.timerQuery ?? null,
    summary, targetP95Ms, minSamples, maxDiscardRate,
    warmupFrames: report.warmupFrames ?? null };
  if (ev.blocked.length)
    return { ...base, verdict: 'BLOCKED', reason: ev.blocked.join('; ') };
  if (report.failure)
    return { ...base, verdict: 'FAIL',
      reason: '场景 render 抛错: ' + report.failure };
  if (ev.partial.length)
    return { ...base, verdict: 'PARTIAL', reason: ev.partial.join('; ') };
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

// A/B/A 对照: 同场景 A 测两次夹 B 一次。先查三侧证据: 任一侧
// 是裸样本数组 (无身份证据)、软件/虚拟/未知后端、软件对照、
// webgl2 非 true 或自报与实测种类不一致到阻断级, 对照整体
// BLOCKED; 任一侧 verdict 非 PASS (含 timerQuery 缺失、自报
// 不一致的 PARTIAL) 时整体不得 PASS, 按最重一侧降级。证据
// 全过后才看漂移: A2/A 漂移超容差说明机器状态在变 (热降频/
// 后台负载), B/A 比值不可归因, 判 PARTIAL; 漂移内才报 B
// 相对 A 的中位/p95 比值 (<1 变快)。容差 estimated。
export function abaCompare(a, b, a2,
  { driftTolerance = 0.1, control = false } = {}) {
  const sides = [['A', a], ['B', b], ['A2', a2]];
  const summaries = sides.map(([, s]) =>
    summarizeSamples(Array.isArray(s) ? s : s?.samples));
  const [sa, sb, sa2] = summaries;
  const evidence = sides.map(([name, s]) => {
    if (Array.isArray(s) || !s || typeof s !== 'object')
      return { name, blocked: ['裸样本无身份证据 (缺 measuredRenderer/'
        + 'webgl2/timerQuery): 无法证明测的是真 GPU'], partial: [],
        verdict: null, backend: 'unknown' };
    const ev = sceneEvidence(s, { control });
    return { name, ...ev, verdict: s.verdict ?? null };
  });
  const base = { a: sa, b: sb, a2: sa2, driftTolerance,
    evidence: evidence.map(e => ({ name: e.name, backend: e.backend,
      verdict: e.verdict, rendererMismatch: e.rendererMismatch ?? false,
      softwareControl: e.softwareControl ?? false,
      anomalies: e.anomalies ?? [] })) };
  const blockedSides = evidence.filter(e => e.blocked.length);
  if (blockedSides.length)
    return { ...base, verdict: 'BLOCKED',
      reason: 'A/B/A 证据阻断: ' + blockedSides
        .map(e => `${e.name} ${e.blocked.join('; ')}`).join(' | ') };
  if (!sa.medianMs || !sb.medianMs || !sa2.medianMs)
    return { ...base, verdict: 'BLOCKED',
      reason: 'A/B/A 任一侧无有效样本: 对照不成立' };
  const driftMedian = round3(sa2.medianMs / sa.medianMs);
  const driftP95 = round3(sa2.p95Ms / sa.p95Ms);
  const drifted = Math.abs(driftMedian - 1) > driftTolerance
    || Math.abs(driftP95 - 1) > driftTolerance;
  const ratios = { drift: { medianRatio: driftMedian, p95Ratio: driftP95 },
    effect: { medianRatio: round3(sb.medianMs / sa.medianMs),
      p95Ratio: round3(sb.p95Ms / sa.p95Ms) } };
  const failSides = evidence.filter(e => e.verdict === 'FAIL');
  if (failSides.length)
    return { ...base, ...ratios, verdict: 'FAIL',
      reason: `A/B/A ${failSides.map(e => e.name).join('/')} 侧判定 FAIL: `
        + '对照整体不通过, 比值仅作诊断' };
  const partialSides = evidence.filter(e => e.partial.length
    || (e.verdict !== null && e.verdict !== 'PASS'));
  if (partialSides.length)
    return { ...base, ...ratios, verdict: 'PARTIAL',
      reason: 'A/B/A 证据降级: ' + partialSides.map(e =>
        `${e.name} ${e.partial.join('; ')
          || '侧判定 ' + e.verdict}`).join(' | ')
        + '; 比值仅作诊断, 不判 PASS' };
  return {
    ...base, ...ratios,
    verdict: drifted ? 'PARTIAL' : 'PASS',
    reason: drifted
      ? `A2/A 漂移 中位×${driftMedian} p95×${driftP95} 超容差 ${driftTolerance}: `
        + '机器状态在变, B/A 比值不可归因'
      : `A2/A 漂移在容差内, B/A 中位×${ratios.effect.medianRatio} `
        + `p95×${ratios.effect.p95Ratio} 可归因于 B 的改动`,
  };
}

// 探针 URL 参数解析 (纯核): 场景页从 location.search 读
// ?probe=1&width=&height=&pixelRatio=&quality=。非法值回退
// null/默认, 不抛错; 数值钳在合理区间, 防 URL 把画布开到
// 显存爆炸。quality 只认 high/medium/low/auto。
export function parseSceneProbeParams(search = '') {
  const q = new URLSearchParams(
    typeof search === 'string' ? search.replace(/^\?/, '') : '');
  const dim = key => {
    const v = Number(q.get(key));
    return Number.isInteger(v) && v >= 64 && v <= 7680 ? v : null;
  };
  const pr = Number(q.get('pixelRatio'));
  const quality = q.get('quality');
  return {
    probe: q.get('probe') === '1' || q.get('probe') === 'true',
    width: dim('width'), height: dim('height'),
    pixelRatio: isNum(pr) && pr >= 0.25 && pr <= 4 ? pr : null,
    quality: ['high', 'medium', 'low', 'auto'].includes(quality)
      ? quality : 'high',
  };
}

// 动态质量阶梯 (纯核, 任务 22): p95 超目标先降像素比上限、
// 再降 MSAA 采样、再降阴影图尺寸, 一次只降一档防振荡; p95
// 远低于目标才升一档 (迟滞带 estimated)。floor 档是主体
// 下限: 像素比不低于 0.75、阴影图不低于 512 且不关阴影,
// 保证主体可读性不被动态降级吃掉; 到 floor 仍超目标如实
// 报 atFloor, 由调用方决定是否接受, 不继续往下砍。
export const QUALITY_LADDER = [
  { tier: 'high', pixelRatioCap: 2, msaaSamples: 4, shadowMapSize: 2048 },
  { tier: 'medium', pixelRatioCap: 1.5, msaaSamples: 2, shadowMapSize: 1024 },
  { tier: 'low', pixelRatioCap: 1, msaaSamples: 0, shadowMapSize: 512 },
  { tier: 'floor', pixelRatioCap: 0.75, msaaSamples: 0, shadowMapSize: 512 },
];

export function nextQualityTier({ p95Ms, targetP95Ms, tier = 'high' } = {}) {
  const idx = Math.max(0,
    QUALITY_LADDER.findIndex(t => t.tier === tier));
  const current = QUALITY_LADDER[idx];
  const hold = reason => ({ ...current, changed: false,
    atFloor: idx === QUALITY_LADDER.length - 1, reason });
  if (!isNum(p95Ms) || p95Ms <= 0 || !isNum(targetP95Ms)
      || targetP95Ms <= 0)
    return hold('无有效 p95/目标: 保持当前档, 不凭空降级');
  if (p95Ms > targetP95Ms * 1.05) {
    if (idx === QUALITY_LADDER.length - 1)
      return hold(`p95 ${p95Ms}ms 超目标 ${targetP95Ms}ms 且已到主体下限 `
        + 'floor: 不再降像素比/阴影, 如实报告超标');
    const next = QUALITY_LADDER[idx + 1];
    return { ...next, changed: true, atFloor: false,
      reason: `p95 ${p95Ms}ms 超目标 ${targetP95Ms}ms: `
        + `${current.tier} -> ${next.tier} (像素比上限 `
        + `${next.pixelRatioCap}, MSAA ${next.msaaSamples}, `
        + `阴影 ${next.shadowMapSize})` };
  }
  if (p95Ms < targetP95Ms * 0.6 && idx > 0) {
    const next = QUALITY_LADDER[idx - 1];
    return { ...next, changed: true, atFloor: false,
      reason: `p95 ${p95Ms}ms 远低于目标 ${targetP95Ms}ms: `
        + `${current.tier} -> ${next.tier} 升一档` };
  }
  return hold(`p95 ${p95Ms}ms 在目标 ${targetP95Ms}ms 迟滞带内: 保持 ${current.tier}`);
}

// 分阶段计时汇总 (纯核): stages 为 {阶段名: [ms...]} 或
// {阶段名: ms}。阶段计时通常是 CPU 提交侧或钩子自测, 只作
// 定位瓶颈的诊断, 不替代整帧 GPU 计时判定。
export function summarizeRenderStages(stages = {}) {
  const out = {};
  if (!stages || typeof stages !== 'object') return out;
  for (const [name, value] of Object.entries(stages)) {
    const list = Array.isArray(value) ? value
      : isNum(value) ? [value] : [];
    const s = summarizeSamples(list);
    out[name] = { valid: s.valid, medianMs: s.medianMs,
      p95Ms: s.p95Ms, maxMs: s.maxMs };
  }
  return out;
}

// 资源生命周期判定 (纯核, 任务 23): baseline/current 是
// {geometries, textures, programs} 计数 (如 renderer.info),
// disposed/created 是窗口内释放/新建计数, windowSamples 是
// 长运行窗口内周期采样的同形计数数组。dispose 后计数应回落
// 到基线附近 (容差内); 长运行窗口首尾增长超容差判泄漏嫌疑。
// 缺数据判 BLOCKED 不默认通过。这只查计数不查画面。
export function resourceLifecycleVerdict({
  baseline = null, current = null, disposed = null, created = null,
  windowSamples = null, tolerance = 2 } = {}) {
  const keys = ['geometries', 'textures', 'programs'];
  const counts = o => o && typeof o === 'object'
    && keys.every(k => isNum(o[k]) && o[k] >= 0)
    ? Object.fromEntries(keys.map(k => [k, o[k]])) : null;
  const base = counts(baseline), cur = counts(current);
  const window = Array.isArray(windowSamples)
    ? windowSamples.map(counts).filter(Boolean) : [];
  if ((!base || !cur) && window.length < 2)
    return { verdict: 'BLOCKED', growth: null,
      reason: '资源计数不全 (缺 baseline/current 对照且无长运行'
        + '窗口): 生命周期未测, 不默认通过' };
  const growth = {};
  let leaked = [];
  if (base && cur) {
    for (const k of keys) {
      growth[k] = cur[k] - base[k];
      if (growth[k] > tolerance) leaked.push(`${k} +${growth[k]}`);
    }
  }
  let windowGrowth = null;
  if (window.length >= 2) {
    windowGrowth = {};
    const first = window[0], last = window[window.length - 1];
    for (const k of keys) {
      windowGrowth[k] = last[k] - first[k];
      if (windowGrowth[k] > tolerance)
        leaked.push(`长运行窗口 ${k} +${windowGrowth[k]}`);
    }
  }
  const detail = { growth: base && cur ? growth : null, windowGrowth,
    disposed: isNum(disposed) ? disposed : null,
    created: isNum(created) ? created : null, tolerance,
    windowSize: window.length };
  if (leaked.length)
    return { ...detail, verdict: 'FAIL',
      reason: '资源计数未回落/持续增长: ' + leaked.join(', ')
        + ` (容差 ${tolerance}): 疑似 dispose 泄漏` };
  if (!base || !cur)
    return { ...detail, verdict: 'PARTIAL',
      reason: '只有长运行窗口无 dispose 前后对照: 未见增长, '
        + '但释放回落未证' };
  if (!isNum(disposed) || disposed <= 0)
    return { ...detail, verdict: 'PARTIAL',
      reason: '计数与基线一致且未见增长, 但本窗口未执行 dispose: '
        + '释放回落未证, 不判 PASS' };
  return { ...detail, verdict: 'PASS',
    reason: `dispose 后计数回落到基线容差 ${tolerance} 内`
      + (window.length >= 2 ? ', 长运行窗口无持续增长' : '') };
}

// 显式耐久测试必须同时覆盖运行期、释放后与冷启动基线。
export function soakVerdict(soak, seconds) {
  const window = soak?.windowSamples;
  const valid = o => ['geometries', 'textures', 'programs']
    .every(k => Number.isSafeInteger(o?.[k]) && o[k] >= 0);
  if (!Number.isSafeInteger(seconds) || seconds <= 0
      || !isNum(soak?.elapsedMs) || soak.elapsedMs < seconds * 1000
      || !Number.isSafeInteger(soak.frames) || soak.frames < seconds
      || !Array.isArray(window) || window.length < seconds + 1
      || !window.every(valid) || !valid(soak.baseline) || !valid(soak.current))
    return { verdict: 'BLOCKED', reason: '耐久测试时长、采样窗口或释放前后计数不完整' };
  const lifecycle = resourceLifecycleVerdict({ ...soak, tolerance: 0 });
  if (lifecycle.verdict === 'PASS'
      && (!Number.isSafeInteger(soak.disposed) ||
        !['geometries', 'textures', 'programs'].some(k => window.at(-1)[k] > soak.current[k])))
    return { ...lifecycle, verdict: 'PARTIAL', reason: '未观测到释放后资源减少，释放未证' };
  return lifecycle;
}
