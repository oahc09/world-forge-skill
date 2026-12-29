// detail/eval-runner @bound PARTIAL 独立评测执行器
// (spec/eval-freeze-four-arm-mechanisms.md §3/§5, 任务 26-28):
// 四组对照与消融的注入式执行通路。生成与评审都由调用方注入
// (generate/review), 本件不内置任何生成器或评审, 更不编造分数:
// 注入什么、跑出什么、账怎么算, 全程留痕。开跑前先验 planHash
// 承诺与预算等额, 对不上直接拒绝执行 (事后改阈值判负, 不浪费
// 预算陪跑); 优化稿父产物哈希链由执行顺序天然构造并经总账复核;
// 超时计负、缺臂不缩分母、逐评审原始分原样入账, 口径全在
// four-arm-eval 总账, 本件只负责把真实执行结果喂给它。
// 合成注入 (确定性假生成器/假评审) 只证明通路能跑通, 明确标注
// synthetic 时结论封顶冒烟证据, 不是独立评审、不是真实胜率。
import { planHashAudit, hashCanonical, HASH_RE }
  from './eval-freeze.js';
import { ARMS, ARM_LABELS, DEFAULT_RUBRIC, budgetEqualityAudit,
  fourArmAudit, transferLedgerAudit, ablationLedgerAudit }
  from './four-arm-eval.js';

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isTimeout = e => e?.code === 'TIMEOUT' || e?.timeout === true
  || /timeout/i.test(String(e?.message ?? ''));

// 单臂生成: 返回 {status, artifactHash, spent, artifact?}。
// generate 抛超时或回 status:'timeout' 记超时 (计负); 其它异常
// 记 missing 并留因; 无 artifactHash 又无 artifact 可哈希记
// missing——执行器不替生成方编产物身份。spent 原样登记, 缺登记
// 由总账判硬伤, 执行器不填零冒充实耗。
async function generateArm(generate, ctx, issues) {
  let out;
  try {
    out = await generate(ctx);
  } catch (e) {
    if (isTimeout(e))
      return { status: 'timeout', spent: e.spent ?? null,
        error: 'generate timeout' };
    issues.push(`${ctx.caseId} ${ARM_LABELS[ctx.arm] ?? ctx.arm}: `
      + `generate 异常 (${e?.message ?? e}), 该臂记 missing`);
    return { status: 'missing', spent: null,
      error: String(e?.message ?? e) };
  }
  if (!isObj(out)) {
    issues.push(`${ctx.caseId} ${ctx.arm}: generate 未回对象, 该臂记 missing`);
    return { status: 'missing', spent: null };
  }
  if (out.status === 'timeout')
    return { status: 'timeout', spent: out.spent ?? null };
  const artifactHash = HASH_RE.test(out.artifactHash ?? '')
    ? out.artifactHash
    : out.artifact !== undefined ? hashCanonical(out.artifact) : null;
  if (!artifactHash) {
    issues.push(`${ctx.caseId} ${ctx.arm}: generate 未给 artifactHash/artifact, 该臂记 missing`);
    return { status: 'missing', spent: out.spent ?? null };
  }
  return { status: 'scored-pending-review', artifactHash,
    spent: out.spent ?? null,
    ...(out.artifact !== undefined ? { artifact: out.artifact } : {}) };
}

// 单臂评审: review 回逐评审原始分数组或 {reviews}。执行器不替
// 评审声明 blinded、不补维度、不汇总——原始分原样入账, 纪律由
// 总账查。评审异常/空回记 missing 并留因。
async function reviewArm(review, ctx, issues) {
  let out;
  try {
    out = await review(ctx);
  } catch (e) {
    issues.push(`${ctx.caseId} ${ctx.arm}: review 异常 (${e?.message ?? e}), 该臂记 missing`);
    return null;
  }
  const reviews = Array.isArray(out) ? out : out?.reviews;
  if (!Array.isArray(reviews) || reviews.length === 0) {
    issues.push(`${ctx.caseId} ${ctx.arm}: review 未回逐评审原始分, 该臂记 missing`);
    return null;
  }
  return reviews;
}

function finalizeArm(gen, reviews) {
  if (gen.status === 'timeout')
    return { status: 'timeout', spent: gen.spent,
      ...(gen.parentHash ? { parentHash: gen.parentHash } : {}) };
  if (gen.status !== 'scored-pending-review' || !reviews)
    return { status: 'missing', spent: gen.spent ?? null,
      ...(gen.artifactHash ? { artifactHash: gen.artifactHash } : {}),
      ...(gen.parentHash ? { parentHash: gen.parentHash } : {}) };
  return { status: 'scored', artifactHash: gen.artifactHash,
    ...(gen.parentHash ? { parentHash: gen.parentHash } : {}),
    spent: gen.spent, reviews };
}

// 四组对照执行器。plan 须带冻结 planHash; generate(ctx) ctx 含
// {caseId, item, arm, skill, phase, parentArtifactHash,
// parentArtifact, budgetCaps}; review(ctx) ctx 含 {caseId, arm,
// artifactHash, artifact, rubric} (原版 arm='original')。
// originals: {caseId:{artifactHash, artifact?} 或 {status,reviews}}
// 原版参考位: 给了产物就走同一 review 注入同轮盲评, 给了现成
// reviews 就原样入账, 没给记 missing (达到率分母不动、不推断)。
// mechanismInstances/Registry、flips 原样透传总账; 迁移账按冻结
// 题单分层自动补题材。synthetic=true 时全程标注合成冒烟。
export async function runFourArmEval({ plan, generate, review,
  originals = {}, mechanismInstances = null, mechanismRegistry = null,
  flips = null, synthetic = false } = {}) {
  const issues = [], warnings = [];
  if (typeof generate !== 'function' || typeof review !== 'function')
    return { ran: false, verdict: 'FAIL', synthetic,
      issues: ['generate/review 注入缺失: 执行器不内置生成与评审, 无注入不跑'] };
  const hash = planHashAudit(plan, plan?.planHash);
  if (!hash.pass)
    return { ran: false, verdict: 'FAIL', synthetic, planHash: hash,
      issues: [...hash.issues, '承诺对不上拒绝执行: 先查计划被谁改过, 不陪跑'] };
  const budgetPre = budgetEqualityAudit(plan, []);
  if (!budgetPre.pass)
    return { ran: false, verdict: 'FAIL', synthetic,
      issues: [...budgetPre.issues, '预算不等额拒绝执行: 投入不对称的胜负作废'] };
  const items = Array.isArray(plan.items) ? plan.items : [];
  if (items.length === 0)
    return { ran: false, verdict: 'FAIL', synthetic,
      issues: ['plan.items 为空: 无冻结分母不跑'] };
  const rubric = Array.isArray(plan.rubric?.dims) && plan.rubric.dims.length
    ? plan.rubric.dims : DEFAULT_RUBRIC;
  const caps = plan.budget.caps;
  const cases = [];
  const spentTotals = Object.fromEntries(ARMS.map(a => [a,
    { rounds: 0, candidates: 0, timeMin: 0, tokens: 0, timeouts: 0,
      missing: 0 }]));
  for (const item of items) {
    const arms = {}, gen = {};
    // 首稿 A/B 先行, 优化 C/D 以本臂首稿产物为父; 父超时/缺失则
    // 子臂不跑记 missing, 不拿别稿冒充优化来历。
    for (const arm of ['bareFirst', 'skillFirst']) {
      gen[arm] = await generateArm(generate, { caseId: item.id, item,
        arm, skill: arm === 'skillFirst', phase: 'first',
        parentArtifactHash: null, parentArtifact: null,
        budgetCaps: caps[arm] }, issues);
    }
    for (const [arm, parent] of [['skillOptimized', 'skillFirst'],
      ['bareOptimized', 'bareFirst']]) {
      if (gen[parent].status !== 'scored-pending-review') {
        gen[arm] = { status: 'missing', spent: null };
        issues.push(`${item.id} ${ARM_LABELS[arm]}: 父首稿 ${parent} `
          + `${gen[parent].status}, 优化臂不跑记 missing`);
        continue;
      }
      gen[arm] = await generateArm(generate, { caseId: item.id, item,
        arm, skill: arm === 'skillOptimized', phase: 'optimized',
        parentArtifactHash: gen[parent].artifactHash,
        parentArtifact: gen[parent].artifact ?? null,
        budgetCaps: caps[arm] }, issues);
      gen[arm].parentHash = gen[parent].artifactHash;
    }
    for (const arm of ARMS) {
      const reviews = gen[arm].status === 'scored-pending-review'
        ? await reviewArm(review, { caseId: item.id, item, arm,
          artifactHash: gen[arm].artifactHash,
          artifact: gen[arm].artifact ?? null, rubric }, issues)
        : null;
      arms[arm] = finalizeArm(gen[arm], reviews);
      const t = spentTotals[arm];
      if (arms[arm].status === 'timeout') t.timeouts++;
      if (arms[arm].status === 'missing') t.missing++;
      if (isObj(arms[arm].spent))
        for (const f of Object.keys(t))
          if (typeof arms[arm].spent[f] === 'number')
            t[f] += arms[arm].spent[f];
    }
    let original = { status: 'missing' };
    const orig = originals?.[item.id];
    if (isObj(orig) && Array.isArray(orig.reviews))
      original = { status: orig.status ?? 'scored', reviews: orig.reviews };
    else if (isObj(orig) && (orig.artifactHash || orig.artifact !== undefined)) {
      const artifactHash = HASH_RE.test(orig.artifactHash ?? '')
        ? orig.artifactHash : hashCanonical(orig.artifact);
      const reviews = await reviewArm(review, { caseId: item.id, item,
        arm: 'original', artifactHash,
        artifact: orig.artifact ?? null, rubric }, issues);
      original = reviews ? { status: 'scored', artifactHash, reviews }
        : { status: 'missing', artifactHash };
    } else warnings.push(`${item.id}: 原版参考位缺失, 达到率该题不计达到且分母不动`);
    cases.push({ id: item.id, arms, original });
  }
  const results = { cases,
    ...(flips ? { flips } : {}),
    mechanismInstances, mechanismRegistry };
  const audit = fourArmAudit(plan, results);
  const caseStrata = Object.fromEntries(items.map(it => [it.id, it.stratum]));
  const transfer = mechanismInstances
    ? transferLedgerAudit(mechanismInstances, mechanismRegistry,
      { caseStrata }) : null;
  if (!mechanismInstances)
    warnings.push('机制实例清单未提供: 复用率/迁移账无分母, 总账据此判负, 执行器不编实例');
  return { ran: true, synthetic,
    verdict: synthetic ? 'SYNTHETIC_SMOKE_' + audit.verdict : audit.verdict,
    denominator: items.length, results, audit, transfer,
    budgetLedger: { caps, spentTotals,
      note: 'caps 等额已在开跑前校验; 实耗逐题逐臂登记, 超支由总账判硬伤' },
    issues: [...issues, ...audit.issues], warnings,
    claimCeiling: synthetic
      ? '合成注入冒烟: 只证明执行器通路跑通, 不是独立评审、不是真实胜率, 不构成验收证据'
      : '执行与记账通路证据; 评审真独立/真盲评仍靠评审纪律与独立性审计, 本件查不了人心' };
}

// 消融执行器: 逐机制逐题开/关各跑一遍 generate+review, 等预算
// caps 同一份传两边。generate ctx 另含 ablation:{mechanismId,
// enabled}; 均分由逐评审原始分现算 (维度取 plan.rubric 或默认)。
export async function runAblationEval({ plan = null, mechanisms = [],
  items = [], generate, review, caps = null, synthetic = false } = {}) {
  const issues = [];
  if (typeof generate !== 'function' || typeof review !== 'function')
    return { ran: false, verdict: 'NOT_ATTRIBUTABLE', synthetic,
      issues: ['generate/review 注入缺失: 消融不跑'] };
  if (!isObj(caps))
    return { ran: false, verdict: 'NOT_ATTRIBUTABLE', synthetic,
      issues: ['等预算 caps 未声明: 消融拒绝执行, 等预算不可证'] };
  const rubric = Array.isArray(plan?.rubric?.dims) && plan.rubric.dims.length
    ? plan.rubric.dims : DEFAULT_RUBRIC;
  const meanOf = reviews => {
    if (!reviews) return null;
    let sum = 0, n = 0;
    for (const r of reviews) for (const d of rubric) {
      const v = r?.scores?.[d];
      if (typeof v !== 'number' || v < 1 || v > 5) return null;
      sum += v; n++;
    }
    return n ? sum / n : null;
  };
  const entries = [];
  for (const mechanismId of mechanisms) {
    for (const item of items) {
      const entry = { mechanismId, caseId: item.id,
        onEnabled: true, offEnabled: false,
        onCaps: caps, offCaps: caps };
      for (const side of ['on', 'off']) {
        const enabled = side === 'on';
        const gen = await generateArm(generate, { caseId: item.id, item,
          arm: 'skillOptimized', skill: true, phase: 'optimized',
          parentArtifactHash: null, parentArtifact: null,
          budgetCaps: caps, ablation: { mechanismId, enabled } }, issues);
        entry[side + 'Spent'] = gen.spent ?? null;
        if (gen.status === 'timeout') {
          entry[side + 'Status'] = 'timeout';
          entry[side + 'Score'] = null;
          continue;
        }
        if (gen.status !== 'scored-pending-review') {
          entry[side + 'Status'] = 'missing';
          entry[side + 'Score'] = null;
          continue;
        }
        const reviews = await reviewArm(review, { caseId: item.id, item,
          arm: 'skillOptimized', artifactHash: gen.artifactHash,
          artifact: gen.artifact ?? null, rubric,
          ablation: { mechanismId, enabled } }, issues);
        const mean = meanOf(reviews);
        entry[side + 'Status'] = mean === null ? 'missing' : 'scored';
        entry[side + 'Score'] = mean;
        entry[side + 'Reviews'] = reviews;
      }
      entries.push(entry);
    }
  }
  const ledger = ablationLedgerAudit(entries, { mechanisms,
    caseIds: items.map(it => it.id), caps });
  return { ran: true, synthetic,
    verdict: synthetic ? 'SYNTHETIC_SMOKE_' + ledger.verdict : ledger.verdict,
    entries, ledger, issues: [...issues, ...ledger.issues],
    claimCeiling: synthetic
      ? '合成注入冒烟: 只证明消融通路跑通, 贡献量不是真实机制贡献'
      : ledger.claimCeiling };
}
