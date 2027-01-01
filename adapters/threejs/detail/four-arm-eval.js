// detail/four-arm-eval @exact PARTIAL 四组对照评测纯核
// (spec/eval-freeze-four-arm-mechanisms.md §3, 任务 26): 无技能首稿 A /
// 技能首稿 B / 技能优化 C / 无技能等预算优化 D 四臂总账。
// 已有件分工不重复: 配对增益账在 skill-eval.liftAccount, 翻转探针/
// 评审独立性/防刷分在 eval-parallel-gates, 预算账旧口径在
// verify.validateBudgetLedger (skill vs D 两臂); 本件补的是四臂
// 同账: 预算等额、优化稿父产物哈希链、逐评审逐维度原始分、指标
// 分子分母与 Wilson 区间、平局/超时/缺臂口径、机制复用率、
// 事后改阈值判负、单评审结论封顶。零依赖纯函数, fail-closed。
// 建议目标 (未实测, 不是已达成): 首稿胜率>=90%、等预算优化胜率
// >=85%、达到或超过原版>=80%、材质/动势均分>=4.5/5、严重退步率
// <=5%、机制无需改代码复用率>=85%。本机无独立评审, 真实 100 题
// 基线数字 BLOCKED 未跑; 本件只保证账算得对、刷不了分母。
import { frozenSetAudit, validationRoleAudit, hashCanonical,
  sha256Hex, seedCommitment } from './eval-freeze.js';
import { flipProbeAudit } from './eval-parallel-gates.js';

const isStr = v => typeof v === 'string' && v.trim().length > 0;
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const HASH_RE = /^[0-9a-f]{64}$/;
const round3 = v => v === null ? null : Math.round(v * 1000) / 1000;

export const ARMS = ['bareFirst', 'skillFirst', 'skillOptimized', 'bareOptimized'];
export const ARM_LABELS = { bareFirst: 'A 无技能首稿', skillFirst: 'B 技能首稿',
  skillOptimized: 'C 技能优化', bareOptimized: 'D 无技能等预算优化' };
// 预算四字段与 verify.validateBudgetLedger 同口径, 不另发明。
export const BUDGET_FIELDS = ['rounds', 'candidates', 'timeMin', 'tokens'];
export const DEFAULT_RUBRIC = ['hook', 'composition', 'light', 'material', 'motion'];
// 建议验收目标: 冻结时写进 plan.thresholds 才有约束力; 这里只是
// 参照线, plan 把线画低了本件会明说"低于建议目标", 不冒充达标。
export const SUGGESTED_TARGETS = { firstDraftWinRate: 0.90,
  optimizedWinRate: 0.85, reachOriginalRate: 0.80,
  materialMotionMean: 4.5, severeRegressionRate: 0.05,
  mechanismReuseRate: 0.85, targetCases: 100, minJudges: 2 };

// Wilson score 区间: 小样本比例的置信区间, 比正态近似诚实
// (90/100 的 95% 区间下限约 0.826, 不是 0.90 本身)。
export function wilsonInterval(k, n, z = 1.96) {
  if (!Number.isInteger(k) || !Number.isInteger(n) || n <= 0 || k < 0 || k > n)
    return null;
  const p = k / n, z2 = z * z, denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = z * Math.sqrt(p * (1 - p) / n + z2 / (4 * n * n)) / denom;
  return { lower: round3(Math.max(0, center - half)),
    upper: round3(Math.min(1, center + half)), z };
}

// ---------- 预算等额审计 ----------
// plan.budget.caps: {bareFirst:{...}, skillFirst:{...},
// skillOptimized:{...}, bareOptimized:{...}} 四字段。
// 首稿两臂等额、优化两臂等额 (优化臂 caps 含首稿已花还是增量,
// 由 plan.budget.optimizedCapsIncludeFirst 声明, 两种都须 C=D);
// 实耗逐题逐臂不超 caps。caps 不等额 = 投入不对称, 胜负作废。
export function budgetEqualityAudit(plan, cases) {
  const issues = [], caps = plan?.budget?.caps ?? {};
  for (const arm of ARMS) {
    if (!isObj(caps[arm])) { issues.push(`budget.caps.${arm} 缺失`); continue; }
    for (const f of BUDGET_FIELDS)
      if (!isNum(caps[arm][f]) || caps[arm][f] <= 0)
        issues.push(`budget.caps.${arm}.${f} 须正数`);
  }
  const eq = (x, y, label) => {
    if (!isObj(caps[x]) || !isObj(caps[y])) return;
    for (const f of BUDGET_FIELDS)
      if (caps[x][f] !== caps[y][f])
        issues.push(`${label} 预算不等额 ${f}: ${caps[x][f]} vs ${caps[y][f]}`);
  };
  eq('bareFirst', 'skillFirst', '首稿 A/B');
  eq('skillOptimized', 'bareOptimized', '优化 C/D');
  for (const c of cases ?? [])
    for (const arm of ARMS) {
      const a = c?.arms?.[arm];
      if (!isObj(a) || a.status === 'missing') continue;
      const spent = a.spent;
      if (!isObj(spent)) {
        issues.push(`${c.id} ${ARM_LABELS[arm]}: spent 实耗未登记`);
        continue;
      }
      for (const f of BUDGET_FIELDS) {
        if (!isNum(spent[f]) || spent[f] < 0)
          issues.push(`${c.id} ${ARM_LABELS[arm]}: spent.${f} 须非负数`);
        else if (isNum(caps[arm]?.[f]) && spent[f] > caps[arm][f])
          issues.push(`${c.id} ${ARM_LABELS[arm]}: spent.${f}=${spent[f]} 超 caps ${caps[arm][f]}`);
      }
    }
  return { pass: issues.length === 0, issues };
}

// ---------- 逐评审逐维度原始分审计 + 臂均分 ----------
// reviews: [{judgeId, blinded:true, scores:{dim:1..5}}]。
// 只收原始分, 汇总分不收 (汇总会掩盖分歧与缺维)。同一臂内评审
// id 重复、非盲、缺维、超量表都记 issue 且该臂判不可评。
// 单评审不判 issue 判封顶: 方向证据, 不许进达标结论。
function armScore(armData, rubric, minJudges, label, issues) {
  if (!isObj(armData) || armData.status === 'missing')
    return { state: 'missing', mean: null, dimMeans: null, judges: 0 };
  if (armData.status === 'timeout')
    return { state: 'timeout', mean: null, dimMeans: null, judges: 0 };
  if (armData.status !== 'scored') {
    issues.push(`${label}: status 非法 (${armData.status}), 须 scored/timeout/missing`);
    return { state: 'missing', mean: null, dimMeans: null, judges: 0 };
  }
  const reviews = Array.isArray(armData.reviews) ? armData.reviews : [];
  if (reviews.length === 0) {
    issues.push(`${label}: scored 但无逐评审原始分`);
    return { state: 'missing', mean: null, dimMeans: null, judges: 0 };
  }
  const seen = new Set(), dimSum = {}, dimCount = {};
  let valid = true;
  for (const r of reviews) {
    if (!isStr(r?.judgeId)) { issues.push(`${label}: 评审缺 judgeId`); valid = false; continue; }
    if (seen.has(r.judgeId)) {
      issues.push(`${label}: 评审 ${r.judgeId} 重复计数`); valid = false;
    }
    seen.add(r.judgeId);
    if (r.blinded !== true) {
      issues.push(`${label}: 评审 ${r.judgeId} 未声明盲评`); valid = false;
    }
    for (const dim of rubric) {
      const v = r.scores?.[dim];
      if (!isNum(v) || v < 1 || v > 5) {
        issues.push(`${label}: 评审 ${r.judgeId} 维度 ${dim} 分非法 (${v}), 须 1-5 原始分`);
        valid = false;
      } else {
        dimSum[dim] = (dimSum[dim] ?? 0) + v;
        dimCount[dim] = (dimCount[dim] ?? 0) + 1;
      }
    }
  }
  if (!valid) return { state: 'invalid', mean: null, dimMeans: null,
    judges: seen.size };
  const dimMeans = Object.fromEntries(rubric.map(d =>
    [d, dimSum[d] / dimCount[d]]));
  const mean = rubric.reduce((s, d) => s + dimMeans[d], 0) / rubric.length;
  return { state: 'scored', mean, dimMeans, judges: seen.size,
    enoughJudges: seen.size >= minJudges };
}

// 两臂逐题胜负: 平局不计胜; 超时计负 (对方 scored 即对方胜,
// 双超时/双缺失谁也不胜); 缺臂不缩分母 (调用方分母恒为冻结题数)。
function pairOutcome(x, y) {
  // 返回 'x' | 'y' | 'tie' | 'none'
  const xs = x.state === 'scored', ys = y.state === 'scored';
  if (xs && ys) return x.mean > y.mean ? 'x' : x.mean < y.mean ? 'y' : 'tie';
  if (xs && y.state === 'timeout') return 'x';
  if (ys && x.state === 'timeout') return 'y';
  return 'none';
}

// ---------- 机制复用率 ----------
// instances: [{mechanismId, caseId, mode, fileHash}] mode:
// direct(直接用)/parameters(只改公开参数)/code-change(改了代码)/
// failed(没用成)。registry: {mechanismId: 冻结时文件哈希}。
// 分母 = 全部机制×题实例; 分子 = direct/parameters 且 fileHash
// 与 registry 一致 (文件哈希佐证"真没改代码", 口头声明不算)。
export function mechanismReuseAudit(instances, registry) {
  const issues = [];
  if (!Array.isArray(instances) || instances.length === 0)
    return { pass: false, rate: null, numerator: 0, denominator: 0,
      issues: ['机制实例清单为空: 复用率无分母, 不许宣称'] };
  if (!isObj(registry) || Object.keys(registry).length === 0)
    issues.push('机制文件哈希 registry 缺失: "无需改代码"无佐证');
  let numerator = 0;
  const byMode = { direct: 0, parameters: 0, 'code-change': 0, failed: 0 };
  for (const inst of instances) {
    const label = `${inst?.mechanismId ?? '?'}@${inst?.caseId ?? '?'}`;
    if (!isStr(inst?.mechanismId) || !isStr(inst?.caseId)) {
      issues.push(`机制实例缺 mechanismId/caseId: ${label}`); continue;
    }
    if (!(inst.mode in byMode)) {
      issues.push(`${label}: mode 非法 (${inst.mode})`); continue;
    }
    byMode[inst.mode]++;
    if (inst.mode === 'direct' || inst.mode === 'parameters') {
      const expected = registry?.[inst.mechanismId];
      if (!HASH_RE.test(inst.fileHash ?? ''))
        issues.push(`${label}: 无文件哈希, 复用不计分子`);
      else if (expected !== undefined && inst.fileHash !== expected)
        issues.push(`${label}: 文件哈希与冻结 registry 不符 (改过代码), 复用不计分子`);
      else if (expected === undefined)
        issues.push(`${label}: 机制不在 registry 内, 复用不计分子`);
      else numerator++;
    }
  }
  const denominator = instances.length;
  return { pass: issues.length === 0, numerator, denominator,
    rate: round3(numerator / denominator),
    wilson: wilsonInterval(numerator, denominator), byMode, issues };
}

// ---------- 盲评包: 隔离实验组身份 ----------
// 旧口径 review ctx 直接带 arm, reviews 只靠 blinded:true 自报:
// 评审看得见身份, 自报盲评证明不了任何事。盲评包把身份拆开:
// packet 只含 {blindId, caseId, artifactHash, order} 给评审看,
// blindId 是种子派生的不透明哈希, order 由种子洗牌; 身份映射
// sealedMapping 单独密封, 只公布 mappingCommitment。评审提交
// submissions 后先锁分 (scoreLockHash = submissions 规范哈希),
// 再揭盲分配; 揭盲后改分会与锁分哈希或逐评审对账对不上。
// 边界: 本机制防的是流程上把身份递给评审、防揭盲后改分; 防不
// 了评审凭画面风格认出来源, 也防不了保管种子/映射的人造假。
const IDENTITY_KEYS = new Set(['arm', 'skill', 'phase', 'ablation',
  'enabled', 'mechanismid', 'mechanism', 'identity', 'group',
  'treatment', 'condition', 'original', 'bare', 'optimized']);
const IDENTITY_VALUES = ['barefirst', 'skillfirst', 'skilloptimized',
  'bareoptimized', 'original', 'bare', 'skill', 'optimized'];
// 递归扫身份泄漏: 字段名命中或字符串值含身份词都报。packet 与
// submissions 都过这把尺, 审计要能把混进去的 arm 字段扫出来。
export function identityLeakScan(value, path = '$', issues = []) {
  if (typeof value === 'string') {
    const low = value.toLowerCase();
    for (const w of IDENTITY_VALUES)
      if (low.includes(w)) {
        issues.push(`${path}: 值含实验组身份词 (${w}), 盲评包不得出现`);
        break;
      }
    return issues;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => identityLeakScan(v, `${path}[${i}]`, issues));
    return issues;
  }
  if (isObj(value))
    for (const [k, v] of Object.entries(value)) {
      if (IDENTITY_KEYS.has(k.toLowerCase()))
        issues.push(`${path}.${k}: 身份字段不得出现在盲评包/提交中`);
      identityLeakScan(v, `${path}.${k}`, issues);
    }
  return issues;
}
const blindIdOf = (seed, caseId, arm, artifactHash) =>
  sha256Hex(`worldforge-blind:${seed}:${caseId}:${arm}:${artifactHash}`);
const blindOrderKey = (seed, blindId) =>
  sha256Hex(`worldforge-blind-order:${seed}:${blindId}`);

export function buildBlindReviewPacket({ entries = [], seed } = {}) {
  if (seed === undefined || seed === null || String(seed).trim() === '')
    throw new TypeError('four-arm-eval: blind seed required '
      + '(种子缺失/可预测则映射可猜, 拒绝建包)');
  if (!Array.isArray(entries))
    throw new TypeError('four-arm-eval: entries must be array');
  const seenPair = new Set(), sealedMapping = {};
  const rows = entries.map(e => {
    if (!isStr(e?.caseId) || !isStr(e?.arm)
        || !HASH_RE.test(e?.artifactHash ?? ''))
      throw new TypeError('four-arm-eval: blind entry needs '
        + 'caseId/arm/artifactHash(64 hex)');
    const pair = `${e.caseId}|${e.arm}`;
    if (seenPair.has(pair))
      throw new TypeError(`four-arm-eval: duplicate blind entry ${pair}`);
    seenPair.add(pair);
    const blindId = blindIdOf(seed, e.caseId, e.arm, e.artifactHash);
    if (sealedMapping[blindId])
      throw new TypeError('four-arm-eval: blindId collision');
    sealedMapping[blindId] = { caseId: e.caseId, arm: e.arm,
      artifactHash: e.artifactHash };
    return { blindId, caseId: e.caseId, artifactHash: e.artifactHash };
  });
  rows.sort((a, b) => blindOrderKey(seed, a.blindId)
    .localeCompare(blindOrderKey(seed, b.blindId)));
  const mappingCommitment = hashCanonical(sealedMapping);
  const seedCommit = seedCommitment(seed);
  const packet = { entries: rows.map((r, i) => ({ ...r, order: i })),
    mappingCommitment, seedCommitment: seedCommit };
  return { packet, sealedMapping, mappingCommitment,
    seedCommitment: seedCommit };
}

// submissions: [{blindId, judgeId, blinded:true, scores:{dim:1..5}}] (也收
// {blindId, reviews:[{judgeId, blinded:true, scores}]} 分组形, 锁分哈希始终按
// 传入的 submissions 原样规范哈希)。任一不过 pass=false 且
// mappedReviews 为空, 不返回可用映射。
export function blindReviewAudit({ packet, sealedMapping, submissions,
  seed, scoreLockHash, rubric = DEFAULT_RUBRIC, minJudges = 2,
  mappingCommitment = null } = {}) {
  const issues = [];
  const dims = Array.isArray(rubric) ? rubric
    : Array.isArray(rubric?.dims) ? rubric.dims : DEFAULT_RUBRIC;
  const fail = () => ({ pass: false, issues, mappedReviews: {},
    mappingCommitment: isObj(sealedMapping)
      ? hashCanonical(sealedMapping) : null });
  if (!isObj(packet) || !Array.isArray(packet.entries))
    issues.push('盲评包 packet 缺失/entries 非数组: 盲评未查, 不许称盲评');
  if (!isObj(sealedMapping))
    issues.push('密封映射 sealedMapping 缺失: 揭盲无据');
  if (!Array.isArray(submissions))
    issues.push('评审提交 submissions 缺失/非数组: 分数来历无据');
  if (seed === undefined || seed === null || String(seed).trim() === '')
    issues.push('盲评种子未揭: blindId/order 无法复现核对');
  if (issues.length) return fail();
  issues.push(...identityLeakScan(packet, 'packet'));
  issues.push(...identityLeakScan(submissions, 'submissions'));
  const actualCommitment = hashCanonical(sealedMapping);
  if (!HASH_RE.test(packet.mappingCommitment ?? ''))
    issues.push('盲评包缺 mappingCommitment: 映射可能事后换');
  else if (packet.mappingCommitment !== actualCommitment)
    issues.push('sealedMapping 与 mappingCommitment 不匹配: 映射被事后改动');
  if (mappingCommitment !== null
      && mappingCommitment !== actualCommitment)
    issues.push('sealedMapping 与外部公布的 mappingCommitment 不匹配');
  if (!HASH_RE.test(packet.seedCommitment ?? ''))
    issues.push('盲评包缺 seedCommitment: 种子可能事后挑');
  else if (packet.seedCommitment !== seedCommitment(seed))
    issues.push('揭的种子与 seedCommitment 不匹配');
  if (!HASH_RE.test(scoreLockHash ?? ''))
    issues.push('缺 scoreLockHash 锁分哈希: 先锁分后揭盲无据');
  else if (scoreLockHash !== hashCanonical(submissions))
    issues.push('scoreLockHash 与 submissions 不匹配: 锁分后分数被改动');
  // packet 与 sealedMapping 逐条对账 + 种子复现 blindId/order。
  const packetById = new Map();
  for (const e of packet.entries) {
    if (!HASH_RE.test(e?.blindId ?? '') || !isStr(e?.caseId)
        || !HASH_RE.test(e?.artifactHash ?? '')
        || !Number.isInteger(e?.order))
      issues.push(`盲评包条目非法 (blindId/caseId/artifactHash/order): ${e?.blindId ?? '(no-blindId)'}`);
    else if (packetById.has(e.blindId))
      issues.push(`盲评包 blindId 重复: ${e.blindId}`);
    else packetById.set(e.blindId, e);
    const extra = Object.keys(e ?? {}).filter(k =>
      !['blindId', 'caseId', 'artifactHash', 'order'].includes(k));
    if (extra.length)
      issues.push(`盲评包条目含多余字段 ${extra.join(', ')}: 包内只许 blindId/caseId/artifactHash/order`);
  }
  for (const blindId of Object.keys(sealedMapping))
    if (!packetById.has(blindId))
      issues.push(`密封映射含包外 blindId: ${blindId}`);
  const expectedOrder = [...packetById.keys()]
    .sort((a, b) => blindOrderKey(seed, a).localeCompare(blindOrderKey(seed, b)));
  expectedOrder.forEach((blindId, i) => {
    const e = packetById.get(blindId), sealed = sealedMapping[blindId];
    if (!sealed) {
      issues.push(`盲评包条目无密封映射: ${blindId}`); return;
    }
    if (sealed.caseId !== e.caseId
        || sealed.artifactHash !== e.artifactHash)
      issues.push(`${blindId}: 密封映射与包内 caseId/artifactHash 不符`);
    if (!isStr(sealed.arm))
      issues.push(`${blindId}: 密封映射缺 arm 身份`);
    else if (blindIdOf(seed, sealed.caseId, sealed.arm,
        sealed.artifactHash) !== blindId)
      issues.push(`${blindId}: blindId 不能由种子复现 (映射或种子被换)`);
    if (e.order !== i)
      issues.push(`${blindId}: order=${e.order} 与种子洗牌复现序 ${i} 不符`);
  });
  const sortedByOrder = [...packet.entries]
    .every((e, i, arr) => i === 0 || arr[i - 1].order < e.order);
  if (!sortedByOrder)
    issues.push('盲评包 entries 未按 order 升序排列');
  // 提交逐条核: blindId 在包内、评审不重复、维度齐全 1-5、
  // 每条至少 minJudges 名不同评审。
  const flat = [];
  for (const s of submissions) {
    if (Array.isArray(s?.reviews))
      for (const r of s.reviews)
        flat.push({ blindId: s.blindId, judgeId: r?.judgeId,
          blinded: s.blinded === false ? false : r?.blinded,
          scores: r?.scores });
    else flat.push(s);
  }
  const byBlind = new Map();
  for (const s of flat) {
    if (!packetById.has(s?.blindId)) {
      issues.push(`评审提交指向包外 blindId: ${s?.blindId ?? '(缺)'}`);
      continue;
    }
    if (!isStr(s.judgeId)) {
      issues.push(`${s.blindId}: 评审提交缺 judgeId`); continue;
    }
    if (s.blinded !== true) {
      issues.push(`${s.blindId}: 评审 ${s.judgeId} 非盲评或未确认盲态，禁止计分`); continue;
    }
    const list = byBlind.get(s.blindId) ?? [];
    if (list.some(r => r.judgeId === s.judgeId))
      issues.push(`${s.blindId}: 评审 ${s.judgeId} 重复提交`);
    for (const dim of dims) {
      const v = s.scores?.[dim];
      if (!isNum(v) || v < 1 || v > 5)
        issues.push(`${s.blindId} 评审 ${s.judgeId}: 维度 ${dim} 分非法 (${v}), 须 1-5`);
    }
    for (const dim of Object.keys(s.scores ?? {}))
      if (!dims.includes(dim))
        issues.push(`${s.blindId} 评审 ${s.judgeId}: 含量表外维度 ${dim}`);
    list.push({ judgeId: s.judgeId, blinded: s.blinded,
      scores: Object.fromEntries(dims.map(d => [d, s.scores?.[d]])) });
    byBlind.set(s.blindId, list);
  }
  for (const blindId of packetById.keys()) {
    const judges = new Set((byBlind.get(blindId) ?? [])
      .map(r => r.judgeId));
    if (judges.size < minJudges)
      issues.push(`${blindId}: 评审 ${judges.size} 名不足 ${minJudges} 名, 该产物盲评分不成立`);
  }
  if (issues.length) return fail();
  const mappedReviews = {};
  for (const [blindId, reviews] of byBlind) {
    const { caseId, arm } = sealedMapping[blindId];
    mappedReviews[caseId] ??= {};
    mappedReviews[caseId][arm] = [...reviews]
      .sort((a, b) => a.judgeId.localeCompare(b.judgeId));
  }
  return { pass: true, issues: [], mappedReviews,
    mappingCommitment: actualCommitment,
    entryCount: packetById.size, submissionCount: flat.length };
}

// ---------- 四臂总账 (最终验收) ----------
// plan: 冻结计划 (含 items 题单/quotas/rubric/thresholds/budget/
// exclusionCommitment/role, 与 eval-freeze.planHashOf 同形)。
// results: {cases:[{id, arms:{...}, original:{status,reviews}}],
// flips:[...], mechanismInstances, mechanismRegistry,
// blindEvidence:{packet, sealedMapping, submissions, seed,
// scoreLockHash}}。分母恒 = plan.items 题数 (冻结分母),
// results 缺题/多题/重题都记 issue 且缺题按未胜计, 不缩分母。
// 最终验收内嵌污染与盲评证据链, 不许只在冻结/执行阶段查过就
// 当最终验收也查过: exclusionHashes 包外给并与冻结承诺对账,
// 排除清单未提供/承诺缺失或不匹配/任一题与开发集重叠/近重复
// 未查清/role 非 validation/有 consumed 题, 任一成立 verdict
// 不得 PASS (硬伤 FAIL; 没查同样 FAIL 并写清是没查)。
// prompts/corpus 任一提供才查包内泄漏, 成对要求沿用
// frozenSetAudit。blindEvidence 缺失封顶 PARTIAL, 提供但审计
// 不过 FAIL, 审计通过还要与 cases 各臂 reviews 逐评审逐维度
// 对账 (含原版 arm='original'), 防揭盲后改分。
export function fourArmAudit(plan, results,
  { expectedPlanHash = null, exclusionHashes = null,
    prompts = null, corpus = null } = {}) {
  const issues = [], warnings = [];
  const items = Array.isArray(plan?.items) ? plan.items : [];
  const rubric = Array.isArray(plan?.rubric?.dims) && plan.rubric.dims.length
    ? plan.rubric.dims : DEFAULT_RUBRIC;
  const thresholds = { ...SUGGESTED_TARGETS, ...(plan?.thresholds ?? {}) };
  const minJudges = thresholds.minJudges ?? 2;
  if (items.length === 0) issues.push('plan.items 为空: 无冻结分母');
  if (items.length !== (thresholds.targetCases ?? items.length))
    warnings.push(`冻结题数 ${items.length} != 目标 ${thresholds.targetCases}: `
      + '结论须按实际分母报, 不许称 100 题基线');
  for (const [key, suggested] of Object.entries(SUGGESTED_TARGETS)) {
    const v = thresholds[key];
    const weaker = key === 'severeRegressionRate' ? v > suggested
      : key === 'targetCases' || key === 'minJudges' ? v < suggested
      : v < suggested;
    if (weaker)
      warnings.push(`plan 阈值 ${key}=${v} 低于建议目标 ${suggested}: `
        + '过线也只许称"过自定线", 不许称达到建议目标');
  }
  // 污染证据链进最终验收: 清单/配额 + planHash 承诺 (事后改
  // 阈值/题单/预算/排除承诺对不上整轮判负) + 排除清单承诺
  // 对账 + 开发集重叠 + 近重复 + (成对提供时) 包内泄漏。
  const frozen = frozenSetAudit(plan, { expectedPlanHash,
    exclusionHashes, prompts, corpus,
    requireExclusionCommitment: true });
  const hash = frozen.parts.planHash;
  issues.push(...frozen.issues);
  const role = validationRoleAudit(plan);
  issues.push(...role.issues);
  const contamination = { checked: frozen.parts.exclusion.checked,
    exclusion: frozen.parts.exclusion,
    exclusionCommitment: frozen.parts.exclusionCommitment,
    nearDuplicate: frozen.parts.nearDuplicate,
    leakage: frozen.parts.leakage ?? null, role };

  const frozenIds = items.map(it => it.id);
  const frozenSet = new Set(frozenIds);
  const caseRows = Array.isArray(results?.cases) ? results.cases : [];
  const byId = new Map();
  for (const c of caseRows) {
    if (!isStr(c?.id)) { issues.push('results 含无 id 题行'); continue; }
    if (!frozenSet.has(c.id)) issues.push(`${c.id}: 不在冻结题单内 (多题不进分母也不许挑题)`);
    else if (byId.has(c.id)) issues.push(`${c.id}: results 重复题行`);
    else byId.set(c.id, c);
  }
  const budget = budgetEqualityAudit(plan, caseRows);
  issues.push(...budget.issues);

  const N = frozenIds.length;
  let firstWins = 0, firstTies = 0, firstLosses = 0, firstNone = 0;
  let optWins = 0, optTies = 0, optLosses = 0, optNone = 0;
  let reachOriginal = 0, severe = 0, singleJudgeCases = 0;
  let mmSum = 0, mmCount = 0, mmComplete = true;
  const rows = [];
  for (const id of frozenIds) {
    const c = byId.get(id);
    for (const name of [...ARMS, 'original']) {
      const data = name === 'original' ? c?.original : c?.arms?.[name];
      if (data?.artifactIssue) issues.push(`${id} ${name}: ${data.artifactIssue}`);
    }
    const scores = {};
    for (const arm of ARMS)
      scores[arm] = armScore(c?.arms?.[arm], rubric, minJudges,
        `${id} ${ARM_LABELS[arm]}`, issues);
    const original = armScore(c?.original, rubric, minJudges,
      `${id} 原版`, issues);
    // 父产物哈希链: 优化稿必须声明源自本臂首稿产物, 防拿另一稿
    // 冒充优化结果; 首稿超时/缺失时优化稿 scored 即链断。
    for (const [child, parent] of [['skillOptimized', 'skillFirst'],
      ['bareOptimized', 'bareFirst']]) {
      const childData = c?.arms?.[child], parentData = c?.arms?.[parent];
      if (childData?.status === 'scored' || childData?.status === 'timeout') {
        if (!HASH_RE.test(childData.parentHash ?? ''))
          issues.push(`${id} ${ARM_LABELS[child]}: 缺 parentHash 父产物哈希`);
        else if (childData.parentHash !== parentData?.artifactHash)
          issues.push(`${id} ${ARM_LABELS[child]}: parentHash 与 ${ARM_LABELS[parent]} artifactHash 不符 (哈希链断)`);
        if (childData.status === 'scored'
            && childData.artifactHash === parentData?.artifactHash)
          issues.push(`${id} ${ARM_LABELS[child]}: 产物与首稿哈希相同, 优化未发生`);
      }
      if (parentData?.status === 'scored'
          && !HASH_RE.test(parentData.artifactHash ?? ''))
        issues.push(`${id} ${ARM_LABELS[parent]}: 缺 artifactHash`);
    }
    const judged = [...ARMS.map(a => scores[a]), original]
      .filter(s => s.state === 'scored');
    if (judged.some(s => !s.enoughJudges)) singleJudgeCases++;
    const first = pairOutcome(scores.skillFirst, scores.bareFirst);
    if (first === 'x') firstWins++; else if (first === 'tie') firstTies++;
    else if (first === 'y') firstLosses++; else firstNone++;
    const opt = pairOutcome(scores.skillOptimized, scores.bareOptimized);
    if (opt === 'x') optWins++; else if (opt === 'tie') optTies++;
    else if (opt === 'y') optLosses++; else optNone++;
    // 达到或超过原版: 以技能优化稿 C 对原版同轮盲评分判, 平局算
    // 达到; 原版缺评/超时不推断, 该题不计达到且分母不动。
    if (scores.skillOptimized.state === 'scored'
        && original.state === 'scored'
        && scores.skillOptimized.mean >= original.mean) reachOriginal++;
    // 严重退步: 技能臂任一阶段低于对应无技能臂 >=0.5, 或技能臂
    // 超时而对方 scored。逐题只计一次。
    const severeFirst = (scores.skillFirst.state === 'scored'
        && scores.bareFirst.state === 'scored'
        && scores.bareFirst.mean - scores.skillFirst.mean >= 0.5)
      || (scores.skillFirst.state === 'timeout'
        && scores.bareFirst.state === 'scored');
    const severeOpt = (scores.skillOptimized.state === 'scored'
        && scores.bareOptimized.state === 'scored'
        && scores.bareOptimized.mean - scores.skillOptimized.mean >= 0.5)
      || (scores.skillOptimized.state === 'timeout'
        && scores.bareOptimized.state === 'scored');
    if (severeFirst || severeOpt) severe++;
    // 材质/动势均分: 技能优化稿 C 的 material+motion 逐评审原始分。
    const mm = scores.skillOptimized.dimMeans;
    if (mm && isNum(mm.material) && isNum(mm.motion)) {
      mmSum += mm.material + mm.motion; mmCount += 2;
    } else mmComplete = false;
    rows.push({ id,
      means: Object.fromEntries(ARMS.map(a =>
        [a, round3(scores[a].mean)])),
      originalMean: round3(original.mean),
      firstOutcome: first, optimizedOutcome: opt,
      severeRegression: severeFirst || severeOpt });
  }
  if (singleJudgeCases)
    issues.push(`${singleJudgeCases} 题评审不足 ${minJudges} 名: 单评审结论封顶方向证据, 不许判达标`);
  // 翻转探针: 缺了不判假, 判封顶——没查位置偏差的胜率不可信。
  let flip = null;
  if (Array.isArray(results?.flips) && results.flips.length) {
    flip = flipProbeAudit(results.flips);
    if (!flip.pass) issues.push(...flip.issues.map(s => '翻转探针: ' + s));
  } else warnings.push('无翻转探针数据: 位置偏差未查, 胜率结论封顶 PARTIAL');
  const reuse = mechanismReuseAudit(results?.mechanismInstances,
    results?.mechanismRegistry);
  issues.push(...reuse.issues);

  // 盲评证据: 缺失封顶 PARTIAL (分数来历只有 blinded 自报,
  // 不许 PASS); 提供但审计不过 FAIL; 审计通过后 mappedReviews
  // 必须与 cases 各臂 (含原版) reviews 逐评审逐维度一致, 且
  // 密封映射绑定的 artifactHash 须与各臂产物一致, 防揭盲后
  // 改分或拿别的产物的盲评分顶替。
  const blindEvidence = results?.blindEvidence ?? null;
  let blind = null;
  if (!isObj(blindEvidence)) {
    warnings.push('无盲评包证据 blindEvidence: 评审是否真隔离实验组身份未查, '
      + '结论封顶 PARTIAL, 不许 PASS');
  } else {
    blind = blindReviewAudit({ ...blindEvidence, rubric, minJudges });
    if (!blind.pass)
      issues.push(...blind.issues.map(s => '盲评包审计: ' + s));
    else {
      const sealedByPair = new Map(Object.values(
        blindEvidence.sealedMapping)
        .map(s => [`${s.caseId}|${s.arm}`, s]));
      for (const [caseId, arms] of Object.entries(blind.mappedReviews)) {
        if (!frozenSet.has(caseId))
          issues.push(`盲评映射含冻结题单外题 ${caseId}`);
        for (const arm of Object.keys(arms))
          if (![...ARMS, 'original'].includes(arm))
            issues.push(`盲评映射含未知实验组 ${caseId}|${arm}`);
      }
      for (const id of frozenIds) {
        const c = byId.get(id);
        for (const arm of [...ARMS, 'original']) {
          const data = arm === 'original' ? c?.original : c?.arms?.[arm];
          const label = `${id} ${arm === 'original' ? '原版' : ARM_LABELS[arm]}`;
          const mapped = blind.mappedReviews[id]?.[arm] ?? null;
          if (data?.status !== 'scored') {
            if (mapped)
              issues.push(`${label}: 状态 ${data?.status ?? '缺失'} 却有盲评提交, 账目不一致`);
            continue;
          }
          const sealed = sealedByPair.get(`${id}|${arm}`);
          if (!sealed || !mapped) {
            issues.push(`${label}: scored 但盲评包无对应提交, 分数来历无据`);
            continue;
          }
          if (!HASH_RE.test(data.artifactHash ?? ''))
            issues.push(`${label}: 缺 artifactHash, 盲评包无法绑定产物`);
          else if (sealed.artifactHash !== data.artifactHash)
            issues.push(`${label}: 盲评包 artifactHash 与产物不一致, 盲评分顶替嫌疑`);
          const caseReviews = new Map((Array.isArray(data.reviews)
            ? data.reviews : []).map(r => [r?.judgeId, r]));
          if (caseReviews.size !== mapped.length
              || mapped.some(r => !caseReviews.has(r.judgeId)))
            issues.push(`${label}: 揭盲评审集合与 cases reviews 不一致 (防揭盲后改分)`);
          else for (const r of mapped) {
            const cr = caseReviews.get(r.judgeId);
            if (cr.blinded !== true)
              issues.push(`${label}: 评审 ${r.judgeId} 在 cases 中未声明盲评`);
            for (const dim of rubric)
              if (cr.scores?.[dim] !== r.scores[dim])
                issues.push(`${label}: 评审 ${r.judgeId} 维度 ${dim} `
                  + `揭盲后改分 (锁分 ${r.scores[dim]} vs 入账 ${cr.scores?.[dim]})`);
          }
        }
      }
    }
  }

  const rateMetric = (num, target, higherBetter = true) => ({
    numerator: num, denominator: N,
    rate: N ? round3(num / N) : null,
    wilson95: wilsonInterval(num, N),
    target, meetsTarget: N > 0 && (higherBetter
      ? num / N >= target : num / N <= target) });
  const metrics = {
    firstDraftWinRate: { ...rateMetric(firstWins,
      thresholds.firstDraftWinRate), wins: firstWins, ties: firstTies,
      losses: firstLosses, undecided: firstNone,
      note: 'B 技能首稿胜 A 无技能首稿; 平局不计胜, 超时计负, 缺臂不缩分母' },
    optimizedWinRate: { ...rateMetric(optWins,
      thresholds.optimizedWinRate), wins: optWins, ties: optTies,
      losses: optLosses, undecided: optNone,
      note: 'C 技能优化胜 D 无技能等预算优化' },
    reachOriginalRate: { ...rateMetric(reachOriginal,
      thresholds.reachOriginalRate),
      note: 'C 均分 >= 原版同轮盲评均分 (平局算达到)' },
    severeRegressionRate: rateMetric(severe,
      thresholds.severeRegressionRate, false),
    materialMotionMean: {
      value: mmCount ? round3(mmSum / mmCount) : null,
      complete: mmComplete, target: thresholds.materialMotionMean,
      meetsTarget: mmComplete && mmCount > 0
        && mmSum / mmCount >= thresholds.materialMotionMean,
      note: 'C 的 material+motion 逐评审原始分均值; 缺一题即不完整不判达标' },
    mechanismReuseRate: { numerator: reuse.numerator,
      denominator: reuse.denominator, rate: reuse.rate,
      wilson95: reuse.wilson, target: thresholds.mechanismReuseRate,
      meetsTarget: reuse.rate !== null
        && reuse.rate >= thresholds.mechanismReuseRate,
      byMode: reuse.byMode },
  };
  const metricsPass = Object.values(metrics).every(m => m.meetsTarget);
  const integrityPass = issues.length === 0;
  // 封顶只封 PASS: 证据缺失 (翻转探针/盲评包) 时最高 PARTIAL,
  // 但指标本身没过线仍是 FAIL, 不拿封顶掩盖没达标。
  const capped = !flip || !blind;
  const verdict = !integrityPass ? 'FAIL'
    : !metricsPass ? 'FAIL'
    : capped ? 'PARTIAL' : 'PASS';
  return { pass: verdict === 'PASS', verdict, denominator: N,
    planHash: hash, budget, flip, reuse, metrics, rows,
    contamination, frozen, role, blind,
    blindEvidencePresent: isObj(blindEvidence),
    issues, warnings,
    claimCeiling: verdict === 'PASS'
      ? '账目与指标均过冻结线; 仍须带分母与 Wilson 区间报, 点估计不等于真值'
      : '未达冻结线或账目有硬伤: 只许报分子/分母与根因, 不许挑子集宣称达标' };
}

// ---------- 跨题材迁移账 (任务 27) ----------
// 在 mechanismReuseAudit 总账之上按机制、按题材/分层拆账: 每个
// 机制×题实例登记复用方式 (direct 直接复用 / parameters 仅改参数 /
// code-change 需改代码 / failed 没用成), 分子口径与总账一致
// (前两种且文件哈希与冻结 registry 一致才计)。题材来历: 实例自带
// genre/stratum, 或由 caseStrata[caseId] 查冻结题单; 查不到归
// unknown 并记 issue——题材不明不许宣称跨题材迁移。
const REUSE_MODES = ['direct', 'parameters', 'code-change', 'failed'];
function reuseNumeratorHit(inst, registry) {
  return (inst.mode === 'direct' || inst.mode === 'parameters')
    && HASH_RE.test(inst.fileHash ?? '')
    && registry?.[inst.mechanismId] === inst.fileHash;
}
export function transferLedgerAudit(instances, registry,
  { caseStrata = {} } = {}) {
  const overall = mechanismReuseAudit(instances, registry);
  const issues = [...overall.issues];
  const group = () => ({ numerator: 0, denominator: 0,
    byMode: { direct: 0, parameters: 0, 'code-change': 0, failed: 0 } });
  const byMechanism = {}, byGenre = {}, byStratum = {};
  let unknownGenre = 0;
  for (const inst of instances ?? []) {
    if (!isStr(inst?.mechanismId) || !isStr(inst?.caseId)
        || !REUSE_MODES.includes(inst.mode)) continue;
    const stratum = inst.stratum ?? caseStrata[inst.caseId] ?? null;
    const genre = inst.genre
      ?? (isStr(stratum) && stratum.includes(':')
        ? stratum.split(':')[1] : null);
    if (!genre) unknownGenre++;
    const hit = reuseNumeratorHit(inst, registry) ? 1 : 0;
    for (const [table, key] of [[byMechanism, inst.mechanismId],
      [byGenre, genre ?? 'unknown'], [byStratum, stratum ?? 'unknown']]) {
      const g = table[key] ?? (table[key] = group());
      g.denominator++; g.numerator += hit; g.byMode[inst.mode]++;
    }
  }
  const finish = table => Object.fromEntries(Object.entries(table)
    .map(([k, g]) => [k, { ...g,
      rate: g.denominator ? round3(g.numerator / g.denominator) : null,
      wilson95: wilsonInterval(g.numerator, g.denominator) }]));
  if (unknownGenre)
    issues.push(`${unknownGenre} 个机制实例题材不明 (实例未带 genre 且题单查不到分层): 跨题材结论不完整`);
  const genresCovered = Object.keys(byGenre).filter(g => g !== 'unknown');
  return { pass: issues.length === 0, overall,
    byMechanism: finish(byMechanism), byGenre: finish(byGenre),
    byStratum: finish(byStratum), genresCovered,
    issues,
    claimCeiling: '复用率只证机制文件未改代码地被用上, 不证画面因此变好; '
      + '单题材高复用不等于跨题材迁移, 须看 byGenre 分母' };
}

// ---------- 消融实验账 (任务 28) ----------
// 逐机制开关对照: 每机制每题一对 (开 on / 关 off), 等预算 caps,
// 贡献量 = 配对差 (on-off) 均值 + 95% 区间 (正态近似, 小样本
// 只作方向证据并明说)。缺对照/缺题/超时/预算不等额/开关未声明,
// 该机制判不可归因: 完整配对的差照报但带分母, 不许称机制贡献。
export function pairedDifferenceStats(diffs) {
  const xs = (diffs ?? []).filter(isNum);
  const n = xs.length;
  if (n === 0) return { n: 0, mean: null, sd: null, ci95: null,
    wins: 0, ties: 0, losses: 0 };
  const mean = xs.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1
    ? Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1))
    : 0;
  const half = n > 1 ? 1.96 * sd / Math.sqrt(n) : null;
  return { n, mean: round3(mean), sd: round3(sd),
    ci95: half === null ? null
      : { lower: round3(mean - half), upper: round3(mean + half),
        method: 'normal-approx-1.96se', note: '小样本区间偏窄, 只作方向证据' },
    wins: xs.filter(d => d > 0).length,
    ties: xs.filter(d => d === 0).length,
    losses: xs.filter(d => d < 0).length };
}

// entries: [{mechanismId, caseId, onEnabled:true, offEnabled:false,
//   onStatus/offStatus:'scored'|'timeout'|'missing',
//   onScore/offScore, onCaps, offCaps, onSpent, offSpent,
//   onArtifactHash/offArtifactHash, onConfigHash/offConfigHash,
//   configDiff:{changedKeys:[mechanismId]}, onSeed/offSeed,
//   onOtherMechanismsHash/offOtherMechanismsHash,
//   onReviews/offReviews:[{judgeId, blinded:true, scores}]}]
// 只收 onScore/offScore 标量证明不了归因: 开关是否真切换、其他
// 条件是否相同、分数来历都无证据时, 配对差再大也可能是混杂
// 变量或编分。故每条必须带齐证据: 两边产物哈希合法且不同
// (相同=开关没改变产物)、配置哈希合法且不同、configDiff 恰好
// 一个键且命名该机制 (多键=混杂变量)、种子相同且显式、其他
// 机制哈希相同、实耗显式且不超 caps、逐评审原始分盲评且两边
// 评审集合相同、onScore/offScore 能由 reviews 按量表复算
// (容差 1e-6)。任一缺失该机制 NOT_ATTRIBUTABLE 并逐项报因;
// 完整配对差照报但不许称贡献。
// mechanisms/caseIds 给期望矩阵; 不给则以 entries 出现过的为准,
// 但此时"缺对照"只能查已出现机制的缺题, 报告会明说矩阵未冻结。
export function ablationLedgerAudit(entries,
  { mechanisms = null, caseIds = null, caps = null,
    rubric = DEFAULT_RUBRIC, minJudges = 2 } = {}) {
  const dims = Array.isArray(rubric) ? rubric
    : Array.isArray(rubric?.dims) ? rubric.dims : DEFAULT_RUBRIC;
  const issues = [];
  const list = Array.isArray(entries) ? entries : [];
  const mechIds = mechanisms ?? [...new Set(list.map(e => e?.mechanismId)
    .filter(isStr))];
  const cases = caseIds ?? [...new Set(list.map(e => e?.caseId)
    .filter(isStr))];
  if (!mechanisms || !caseIds)
    issues.push('消融期望矩阵 (mechanisms×caseIds) 未冻结声明: 缺对照只能查已出现项, 结论封顶');
  if (mechIds.length === 0 || cases.length === 0)
    issues.push('消融账为空: 无机制或无题, 不可归因');
  const byKey = new Map();
  for (const e of list) {
    const key = `${e?.mechanismId}|${e?.caseId}`;
    if (!isStr(e?.mechanismId) || !isStr(e?.caseId)) {
      issues.push('消融条目缺 mechanismId/caseId'); continue;
    }
    if (byKey.has(key)) issues.push(`${key}: 消融条目重复`);
    else byKey.set(key, e);
    if (!mechIds.includes(e.mechanismId) || !cases.includes(e.caseId))
      issues.push(`${key}: 不在冻结消融矩阵内`);
  }
  // 逐评审原始分核查并复算均分: 非盲/缺维/评审不足/重复都报因,
  // 复算不出返回 null。分数来历只认原始分, 标量自报不算证据。
  const reviewMean = (reviews, label, mechIssues) => {
    if (!Array.isArray(reviews) || reviews.length === 0) {
      mechIssues.push(`${label}: 缺逐评审原始分 reviews, 分数来历无据`);
      return null;
    }
    const seen = new Set();
    let sum = 0, n = 0, valid = true;
    for (const r of reviews) {
      if (!isStr(r?.judgeId)) {
        mechIssues.push(`${label}: 评审缺 judgeId`); valid = false; continue;
      }
      if (seen.has(r.judgeId)) {
        mechIssues.push(`${label}: 评审 ${r.judgeId} 重复计数`); valid = false;
      }
      seen.add(r.judgeId);
      if (r.blinded !== true) {
        mechIssues.push(`${label}: 评审 ${r.judgeId} 非盲评 (blinded 须 true)`);
        valid = false;
      }
      for (const dim of dims) {
        const v = r.scores?.[dim];
        if (!isNum(v) || v < 1 || v > 5) {
          mechIssues.push(`${label}: 评审 ${r.judgeId} 维度 ${dim} 分非法 (${v}), 须 1-5 原始分`);
          valid = false;
        } else { sum += v; n++; }
      }
    }
    if (seen.size < minJudges) {
      mechIssues.push(`${label}: 评审 ${seen.size} 名不足 ${minJudges} 名`);
      valid = false;
    }
    return valid && n ? sum / n : null;
  };
  const perMechanism = {};
  for (const mech of mechIds) {
    const diffs = [], mechIssues = [];
    let timeouts = 0, missingPairs = 0;
    for (const caseId of cases) {
      const e = byKey.get(`${mech}|${caseId}`);
      const label = `${mech}@${caseId}`;
      if (!e) {
        missingPairs++;
        mechIssues.push(`${label}: 缺对照条目, 不可归因`);
        continue;
      }
      if (e.onEnabled !== true || e.offEnabled !== false)
        mechIssues.push(`${label}: 开关未显式声明 (onEnabled 须 true, offEnabled 须 false)`);
      const onCaps = e.onCaps ?? caps, offCaps = e.offCaps ?? caps;
      if (!isObj(onCaps) || !isObj(offCaps))
        mechIssues.push(`${label}: 等预算 caps 未声明, 等预算不可证`);
      else for (const f of BUDGET_FIELDS) {
        if (!isNum(onCaps[f]) || onCaps[f] <= 0
            || !isNum(offCaps[f]) || offCaps[f] <= 0)
          mechIssues.push(`${label}: caps.${f} 须正数 (on=${onCaps[f]}, off=${offCaps[f]})`);
        else if (onCaps[f] !== offCaps[f])
          mechIssues.push(`${label}: 开/关预算不等额 ${f}: ${onCaps[f]} vs ${offCaps[f]}`);
      }
      for (const [side, spent, sideCaps] of [['on', e.onSpent, onCaps],
        ['off', e.offSpent, offCaps]]) {
        if (!isObj(spent)) {
          mechIssues.push(`${label}: ${side}Spent 实耗未显式登记, 等预算执行无据`);
          continue;
        }
        for (const f of BUDGET_FIELDS) {
          if (!isNum(spent[f]) || spent[f] < 0)
            mechIssues.push(`${label}: ${side}Spent.${f} 须非负数`);
          else if (isObj(sideCaps) && isNum(sideCaps[f])
              && spent[f] > sideCaps[f])
            mechIssues.push(`${label}: ${side} 实耗 ${f}=${spent[f]} 超 caps ${sideCaps[f]}`);
        }
      }
      if (e.requestedSeed == null || e.onSeed !== e.requestedSeed || e.offSeed !== e.requestedSeed)
        mechIssues.push(`${label}: 生成器实际种子与请求种子不一致或无记录`);
      for (const side of ['on', 'off']) {
        const config = e[side + 'Config'];
        if (!isObj(config) || !Object.hasOwn(config, mech) || config[mech] !== (side === 'on')) {
          mechIssues.push(`${label}: ${side} 实际配置缺失或机制开关不符`);
          continue;
        }
        const { [mech]: _, ...others } = config;
        if (hashCanonical(config) !== e[side + 'ConfigHash']
            || hashCanonical(others) !== e[side + 'OtherMechanismsHash'])
          mechIssues.push(`${label}: ${side} 配置或其它机制摘要与实际配置不一致`);
      }
      // 开关真切换证据: 产物与配置都必须真的变了, 且只变该机制。
      for (const [field, a, b] of [
        ['ArtifactHash', e.onArtifactHash, e.offArtifactHash],
        ['ConfigHash', e.onConfigHash, e.offConfigHash]]) {
        if (!HASH_RE.test(a ?? '') || !HASH_RE.test(b ?? ''))
          mechIssues.push(`${label}: on${field}/off${field} 须合法 64 位哈希, 开关切换无据`);
        else if (a === b)
          mechIssues.push(`${label}: on${field} 与 off${field} 相同, `
            + (field === 'ArtifactHash'
              ? '开关没改变产物, 不可归因' : '配置未切换, 不可归因'));
      }
      const changedKeys = e.configDiff?.changedKeys;
      if (!Array.isArray(changedKeys) || changedKeys.length !== 1
          || ![mech, `mechanism:${mech}`].includes(changedKeys[0]))
        mechIssues.push(`${label}: configDiff.changedKeys 须恰好一个键且命名该机制 `
          + `(${mech} 或 mechanism:${mech}), 实为 ${JSON.stringify(changedKeys ?? null)}: `
          + '多键/错键=混杂变量, 不可归因');
      const seedOk = v => v !== undefined && v !== null
        && String(v).trim() !== '';
      if (!seedOk(e.onSeed) || !seedOk(e.offSeed))
        mechIssues.push(`${label}: onSeed/offSeed 须显式登记, 随机条件相同无据`);
      else if (e.onSeed !== e.offSeed)
        mechIssues.push(`${label}: onSeed 与 offSeed 不同 (${e.onSeed} vs ${e.offSeed}), 随机条件不一致不可归因`);
      if (!HASH_RE.test(e.onOtherMechanismsHash ?? '')
          || !HASH_RE.test(e.offOtherMechanismsHash ?? ''))
        mechIssues.push(`${label}: onOtherMechanismsHash/offOtherMechanismsHash 须合法哈希, 其他机制相同无据`);
      else if (e.onOtherMechanismsHash !== e.offOtherMechanismsHash)
        mechIssues.push(`${label}: 其他机制哈希不同, 开/关之间还有别的机制变了, 不可归因`);
      const onOk = e.onStatus === 'scored' && isNum(e.onScore);
      const offOk = e.offStatus === 'scored' && isNum(e.offScore);
      if (e.onStatus === 'timeout' || e.offStatus === 'timeout') timeouts++;
      if (!onOk || !offOk) {
        missingPairs++;
        mechIssues.push(`${label}: 配对不完整 (on=${e.onStatus}/${e.onScore}, `
          + `off=${e.offStatus}/${e.offScore}), 该题差不可算`);
        continue;
      }
      // 分数来历: 两边评审集合相同, 标量分须能由原始分复算。
      const onMean = reviewMean(e.onReviews, `${label} on`, mechIssues);
      const offMean = reviewMean(e.offReviews, `${label} off`, mechIssues);
      const judgeSet = reviews => new Set((Array.isArray(reviews)
        ? reviews : []).map(r => r?.judgeId).filter(isStr));
      const onJudges = judgeSet(e.onReviews), offJudges = judgeSet(e.offReviews);
      if (onJudges.size !== offJudges.size
          || [...onJudges].some(j => !offJudges.has(j)))
        mechIssues.push(`${label}: on/off 评审集合不同, 评审差异混入配对差, 不可归因`);
      for (const [side, claimed, recomputed] of [['on', e.onScore, onMean],
        ['off', e.offScore, offMean]])
        if (recomputed !== null
            && Math.abs(claimed - recomputed) > 1e-6)
          mechIssues.push(`${label}: ${side}Score=${claimed} 与 reviews 复算 `
            + `${recomputed} 不符 (容差 1e-6), 分数来历不可信`);
      diffs.push(e.onScore - e.offScore);
    }
    const stats = pairedDifferenceStats(diffs);
    const attributable = mechIssues.length === 0
      && stats.n === cases.length && cases.length > 0;
    perMechanism[mech] = { attributable,
      verdict: attributable ? 'ATTRIBUTABLE' : 'NOT_ATTRIBUTABLE',
      denominator: cases.length, completePairs: stats.n,
      missingPairs, timeouts, contribution: stats,
      issues: mechIssues };
    issues.push(...mechIssues);
  }
  const allAttributable = mechIds.length > 0
    && Object.values(perMechanism).every(m => m.attributable);
  return { pass: allAttributable && issues.length === 0,
    verdict: allAttributable ? 'ATTRIBUTABLE' : 'NOT_ATTRIBUTABLE',
    mechanisms: mechIds, caseCount: cases.length,
    rubric: dims, minJudges,
    perMechanism, issues,
    claimCeiling: '贡献量是同题开/关配对差, 只在开关真切换、其他条件相同、'
      + '等预算且分数可复算时可归因; 区间为正态近似, 小样本不作显著性宣称' };
}
