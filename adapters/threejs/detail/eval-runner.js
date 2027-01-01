// detail/eval-runner @bound PARTIAL 独立评测执行器
// (spec/eval-freeze-four-arm-mechanisms.md §3/§5, 任务 26-28):
// 四组对照与消融的注入式执行通路。生成与评审都由调用方注入
// (generate/review), 本件不内置任何生成器或评审, 更不编造分数:
// 注入什么、跑出什么、账怎么算, 全程留痕。开跑前先验 planHash
// 承诺、预算等额与污染证据 (排除清单承诺对账+开发集重叠+
// 近重复+验收集角色), 对不上直接拒绝执行且 generate 零调用
// (污染题集不浪费预算陪跑, synthetic 也不许绕过); 优化稿父
// 产物哈希链由执行顺序天然构造并经总账复核; 超时计负、缺臂
// 不缩分母、逐评审原始分原样入账, 口径全在 four-arm-eval
// 总账, 本件只负责把真实执行结果喂给它。
// 评审一律走盲评包: 全部产物生成完后统一建包, review ctx 只
// 给 {blindId, caseId, artifact, rubric},
// 绝不给 arm/skill/phase/ablation 等身份; 提交锁分哈希后才
// 揭盲分配到各臂。产物本体若自带身份标记, 执行器不改产物,
// 那是生成方的泄漏, 本件查不了 (见报告边界)。
// 合成注入 (确定性假生成器/假评审) 只证明通路能跑通, 明确标注
// synthetic 时结论封顶冒烟证据, 不是独立评审、不是真实胜率。
import { planHashAudit, hashCanonical, HASH_RE, frozenSetAudit,
  validationRoleAudit } from './eval-freeze.js';
import { ARMS, ARM_LABELS, DEFAULT_RUBRIC, budgetEqualityAudit,
  fourArmAudit, transferLedgerAudit, ablationLedgerAudit,
  buildBlindReviewPacket, blindReviewAudit } from './four-arm-eval.js';

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isTimeout = e => e?.code === 'TIMEOUT' || e?.timeout === true
  || /timeout/i.test(String(e?.message ?? ''));
const seedMissing = s => s === undefined || s === null
  || String(s).trim() === '';

// JSON 产物沿用规范摘要，图片等二进制按原始字节计算。先复制再
// 摘要，防止生成器复用同一缓冲区导致评审看到另一帧。
async function checkedArtifact(out, label, issues) {
  try {
    if (out.artifact == null) throw Error('缺少可复核的 artifact 本体，仅凭外部摘要不能验收');
    const artifact = out.artifact instanceof Uint8Array
      ? new Uint8Array(out.artifact) : jsonSnapshot(out.artifact);
    const artifactHash = artifact instanceof Uint8Array
      ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', artifact)),
        b => b.toString(16).padStart(2, '0')).join('')
      : hashCanonical(artifact);
    if (out.artifactHash !== undefined && out.artifactHash !== artifactHash)
      throw Error('artifactHash 与实际产物不符');
    return { status: 'scored-pending-review', artifactHash, artifact };
  } catch (e) {
    issues.push(label + ': ' + e.message);
    return { status: 'missing', artifactIssue: e.message };
  }
}

// 固定实际配置和结构化产物快照。仅收普通 JSON 对象，不能让函数、NaN 或
// undefined 在规范化时悄悄丢失。
function jsonSnapshot(value) {
  return JSON.parse(JSON.stringify(value, (_, v) => {
    if (v === null || typeof v === 'string' || typeof v === 'boolean'
        || Number.isFinite(v) || Array.isArray(v)
        || (isObj(v) && [Object.prototype, null].includes(Object.getPrototypeOf(v)))) return v;
    throw Error('期望 JSON 值或二进制产物');
  }));
}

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
  let config;
  if (ctx.ablation && isObj(out.config)) {
    try { config = jsonSnapshot(out.config); }
    catch { issues.push(`${ctx.caseId}: 消融配置不是 JSON 对象`); }
  }
  return { seed: out.seed, config, spent: out.spent ?? null,
    ...await checkedArtifact(out, ctx.caseId + ' ' + ctx.arm, issues) };
}

// 匿名包仅隔离身份；评审还须明确确认未获知组别，声明随分数锁定。
// 评审异常/空回记 issue 且该条无提交, 盲评审计据此判负,
// 执行器不补分、不降评审数门槛。
async function collectBlindSubmissions(review, packet, artifactByBlindId,
  { rubric }, issues) {
  const submissions = [];
  for (const entry of packet.entries) {
    // item.constraints 可能含参考来源和原图摘要。评审只拿展示内容，
    // 不传冻结清单、机制开关或可关联原版的摘要。
    const ctx = { blindId: entry.blindId, caseId: entry.caseId,
      artifact: artifactByBlindId.get(entry.blindId) ?? null,
      rubric: [...rubric] };
    let out;
    try {
      out = await review(ctx);
    } catch (e) {
      issues.push(`${entry.caseId} ${entry.blindId}: review 异常 `
        + `(${e?.message ?? e}), 该产物无盲评提交`);
      continue;
    }
    const reviews = Array.isArray(out) ? out : out?.reviews;
    if (!Array.isArray(reviews) || reviews.length === 0) {
      issues.push(`${entry.caseId} ${entry.blindId}: review 未回逐评审原始分, 该产物无盲评提交`);
      continue;
    }
    for (const r of reviews)
      submissions.push({ blindId: entry.blindId,
        judgeId: r?.judgeId, blinded: out?.blinded === false ? false : r?.blinded,
        scores: r?.scores });
  }
  return submissions;
}

function finalizeArm(gen, reviews) {
  if (gen.status === 'timeout')
    return { status: 'timeout', spent: gen.spent,
      ...(gen.parentHash ? { parentHash: gen.parentHash } : {}) };
  if (gen.status !== 'scored-pending-review' || !reviews)
    return { status: 'missing', spent: gen.spent ?? null,
      ...(gen.artifactIssue ? { artifactIssue: gen.artifactIssue } : {}),
      ...(gen.artifactHash ? { artifactHash: gen.artifactHash } : {}),
      ...(gen.parentHash ? { parentHash: gen.parentHash } : {}) };
  return { status: 'scored', artifactHash: gen.artifactHash,
    ...(gen.parentHash ? { parentHash: gen.parentHash } : {}),
    spent: gen.spent, reviews };
}

// 四组对照执行器。plan 须带冻结 planHash 与 exclusionCommitment;
// exclusionHashes 包外给并与承诺对账 (未给/不匹配/重叠/角色
// 非 validation 直接拒绝, generate 零调用, synthetic 同样)。
// generate(ctx) ctx 含 {caseId, item, arm, skill, phase,
// parentArtifactHash, parentArtifact, budgetCaps} (生成方知道
// 自己是哪臂是必要的); review(ctx) 只含 {blindId, caseId,
// artifact, rubric}, 不含身份。blindSeed 非
// synthetic 必给 (种子可预测=映射可猜), synthetic 缺省用标注
// 过的合成种子。originals: {caseId:{artifact, artifactHash?}}
// 原版与生成产物均须提交本体，进同一盲评包同轮盲评; originals 带现成 reviews 的
// 旧路不许绕过盲评包, 该原版记 missing 并记 issue (fail-closed)。
// mechanismInstances/Registry、flips 原样透传总账; 迁移账按冻结
// 题单分层自动补题材。synthetic=true 时全程标注合成冒烟。
export async function runFourArmEval({ plan, generate, review, prepareGray,
  originals = {}, mechanismInstances = null, mechanismRegistry = null,
  flips = null, synthetic = false, exclusionHashes = null,
  prompts = null, corpus = null, blindSeed = null } = {}) {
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
  // 污染预检: 承诺对账+开发集重叠+近重复+清单/配额 (frozenSetAudit
  // requireExclusionCommitment) 与验收集角色, 任一不过拒绝执行。
  const frozenPre = frozenSetAudit(plan, { exclusionHashes, prompts,
    corpus, requireExclusionCommitment: true });
  const rolePre = validationRoleAudit(plan);
  if (!frozenPre.pass || !rolePre.pass)
    return { ran: false, verdict: 'FAIL', synthetic,
      contamination: { frozen: frozenPre, role: rolePre },
      issues: [...frozenPre.issues, ...rolePre.issues,
        '污染/角色预检不过拒绝执行: 污染或已转开发集的题集不陪跑, generate 零调用'] };
  const syntheticSeed = synthetic && seedMissing(blindSeed);
  if (!synthetic && seedMissing(blindSeed))
    return { ran: false, verdict: 'FAIL', synthetic,
      issues: ['blindSeed 缺失拒绝执行: 非 synthetic 盲评种子须由保管方给, '
        + '种子可预测则身份映射可猜'] };
  const seed = syntheticSeed ? 'synthetic-blind-seed' : blindSeed;
  if (syntheticSeed)
    warnings.push('synthetic 盲评种子为默认合成种子 (已标注): 只证明通路, 映射可猜, 不构成盲评证据');
  const rubric = Array.isArray(plan.rubric?.dims) && plan.rubric.dims.length
    ? plan.rubric.dims : DEFAULT_RUBRIC;
  const minJudges = plan.thresholds?.minJudges ?? 2;
  const caps = plan.budget.caps;

  // 第一阶段: 全部生成 (四臂+原版产物), 此阶段不评审, 避免
  // 边生成边评审时评审从顺序/上下文猜身份。
  // Physical skill arms must clear their own gray stage before any candidate.
  const guardedGenerate = async ctx => {
    if (!ctx.skill || (synthetic && !prepareGray)) return generate(ctx);
    if (typeof prepareGray !== 'function') throw Error('missing gray preflight');
    const gray = await prepareGray(ctx);
    if (gray?.caseId !== ctx.caseId || gray.arm !== ctx.arm ||
        !HASH_RE.test(gray.digest ?? '') || !Array.isArray(gray.failed) || gray.failed.length ||
        !['form','frame','separation','perf'].every(k => ['PASS','WARN','OK'].includes(gray.gates?.[k])))
      throw Error('gray failed or unbound: return to structure');
    return generate({...ctx, gray});
  };
  const generated = [];
  for (const item of items) {
    const gen = {};
    // 首稿 A/B 先行, 优化 C/D 以本臂首稿产物为父; 父超时/缺失则
    // 子臂不跑记 missing, 不拿别稿冒充优化来历。
    for (const arm of ['bareFirst', 'skillFirst']) {
      gen[arm] = await generateArm(guardedGenerate, { caseId: item.id, item,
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
      gen[arm] = await generateArm(guardedGenerate, { caseId: item.id, item,
        arm, skill: arm === 'skillOptimized', phase: 'optimized',
        parentArtifactHash: gen[parent].artifactHash,
        parentArtifact: structuredClone(gen[parent].artifact),
        budgetCaps: caps[arm] }, issues);
      gen[arm].parentHash = gen[parent].artifactHash;
    }
    let originalGen = { status: 'missing' };
    const orig = originals?.[item.id];
    if (isObj(orig) && Array.isArray(orig.reviews)) {
      issues.push(`${item.id}: 原版给了现成 reviews, 正式口径不许绕过盲评包, `
        + '该原版记 missing (fail-closed); 请给原版产物走同轮盲评');
      originalGen = { status: 'missing',
        ...(HASH_RE.test(orig.artifactHash ?? '')
          ? { artifactHash: orig.artifactHash } : {}) };
    } else if (isObj(orig)
        && (orig.artifactHash || orig.artifact !== undefined)) {
      originalGen = await checkedArtifact(orig, item.id + ' original', issues);
    } else if (isObj(orig) && orig.status === 'timeout') {
      originalGen = { status: 'timeout', spent: orig.spent ?? null };
    } else warnings.push(`${item.id}: 原版参考位缺失, 达到率该题不计达到且分母不动`);
    generated.push({ item, gen, originalGen });
  }

  // 第二阶段: 建盲评包统一评审, 锁分后揭盲分配。
  const blindEntries = [], artifactByPair = new Map();
  for (const { item, gen, originalGen } of generated) {
    for (const arm of ARMS)
      if (gen[arm].status === 'scored-pending-review') {
        blindEntries.push({ caseId: item.id, arm,
          artifactHash: gen[arm].artifactHash });
        artifactByPair.set(`${item.id}|${arm}`,
          gen[arm].artifact ?? null);
      }
    if (originalGen.status === 'scored-pending-review') {
      blindEntries.push({ caseId: item.id, arm: 'original',
        artifactHash: originalGen.artifactHash });
      artifactByPair.set(`${item.id}|original`,
        originalGen.artifact ?? null);
    }
  }
  const { packet, sealedMapping } = buildBlindReviewPacket(
    { entries: blindEntries, seed });
  const artifactByBlindId = new Map(Object.entries(sealedMapping)
    .map(([blindId, s]) => [blindId,
      artifactByPair.get(`${s.caseId}|${s.arm}`) ?? null]));
  const submissions = await collectBlindSubmissions(review, packet,
    artifactByBlindId, { rubric }, issues);
  const scoreLockHash = hashCanonical(submissions);
  const blind = blindReviewAudit({ packet, sealedMapping, submissions,
    seed, scoreLockHash, rubric, minJudges });
  if (!blind.pass)
    issues.push(...blind.issues.map(s => '盲评包审计: ' + s));
  const blindEvidence = { packet, sealedMapping, submissions, seed,
    scoreLockHash, ...(syntheticSeed ? { syntheticSeed: true } : {}) };

  const cases = [];
  const spentTotals = Object.fromEntries(ARMS.map(a => [a,
    { rounds: 0, candidates: 0, timeMin: 0, tokens: 0, timeouts: 0,
      missing: 0 }]));
  for (const { item, gen, originalGen } of generated) {
    const arms = {};
    for (const arm of ARMS) {
      arms[arm] = finalizeArm(gen[arm],
        blind.mappedReviews[item.id]?.[arm] ?? null);
      const t = spentTotals[arm];
      if (arms[arm].status === 'timeout') t.timeouts++;
      if (arms[arm].status === 'missing') t.missing++;
      if (isObj(arms[arm].spent))
        for (const f of Object.keys(t))
          if (typeof arms[arm].spent[f] === 'number')
            t[f] += arms[arm].spent[f];
    }
    let original;
    if (originalGen.status === 'timeout')
      original = { status: 'timeout' };
    else if (originalGen.status === 'scored-pending-review'
        && blind.mappedReviews[item.id]?.original)
      original = { status: 'scored',
        artifactHash: originalGen.artifactHash,
        reviews: blind.mappedReviews[item.id].original };
    else original = { status: 'missing',
      ...(originalGen.artifactIssue ? { artifactIssue: originalGen.artifactIssue } : {}),
      ...(originalGen.artifactHash
        ? { artifactHash: originalGen.artifactHash } : {}) };
    cases.push({ id: item.id, arms, original });
  }
  const results = { cases, blindEvidence,
    ...(flips ? { flips } : {}),
    mechanismInstances, mechanismRegistry };
  const audit = fourArmAudit(plan, results,
    { exclusionHashes, prompts, corpus });
  const caseStrata = Object.fromEntries(items.map(it => [it.id, it.stratum]));
  const transfer = mechanismInstances
    ? transferLedgerAudit(mechanismInstances, mechanismRegistry,
      { caseStrata }) : null;
  if (!mechanismInstances)
    warnings.push('机制实例清单未提供: 复用率/迁移账无分母, 总账据此判负, 执行器不编实例');
  return { ran: true, synthetic,
    verdict: synthetic ? 'SYNTHETIC_SMOKE_' + audit.verdict : audit.verdict,
    denominator: items.length, results, audit, transfer, blindEvidence,
    budgetLedger: { caps, spentTotals,
      note: 'caps 等额已在开跑前校验; 实耗逐题逐臂登记, 超支由总账判硬伤' },
    issues: [...issues, ...audit.issues], warnings,
    claimCeiling: synthetic
      ? '合成注入冒烟: 只证明执行器通路跑通, 不是独立评审、不是真实胜率, 不构成验收证据'
      : '执行与记账通路证据; 盲评包隔离身份并锁分, 但评审凭风格认出来源、'
        + '保管方造假仍查不了, 评审真独立靠纪律与独立性审计' };
}

// 消融执行器: 逐机制逐题开/关各跑一遍 generate, 等预算 caps
// 同一份传两边。generate ctx 含 ablation:{mechanismId, enabled}
// (生成方知道开关是必要的); review 走盲评包: 全部 on/off 生成
// 完后统一建包, ctx 只给 {blindId, caseId, artifact,
// rubric}, 不给 enabled/mechanismId/arm。
// ctx.seed 指定生成种子，生成方返回实际 seed 与 config，全量配置
// 快照仅用于内账，不进盲评包。消融种子与盲评种子分离。
export async function runAblationEval({ plan = null, mechanisms = [],
  items = [], generate, review, caps = null, synthetic = false,
  seed = null, blindSeed = null } = {}) {
  const issues = [], warnings = [];
  if (typeof generate !== 'function' || typeof review !== 'function')
    return { ran: false, verdict: 'NOT_ATTRIBUTABLE', synthetic,
      issues: ['generate/review 注入缺失: 消融不跑'] };
  if (!isObj(caps))
    return { ran: false, verdict: 'NOT_ATTRIBUTABLE', synthetic,
      issues: ['等预算 caps 未声明: 消融拒绝执行, 等预算不可证'] };
  const syntheticSeed = synthetic && seedMissing(seed);
  if (!synthetic && seedMissing(seed))
    return { ran: false, verdict: 'NOT_ATTRIBUTABLE', synthetic,
      issues: ['seed 缺失拒绝执行: 非 synthetic 消融种子须显式给, '
        + '开/关随机条件相同要有据, generate 零调用'] };
  if (!syntheticSeed && !(typeof seed === 'string' || Number.isFinite(seed)))
    return { ran: false, verdict: 'NOT_ATTRIBUTABLE', synthetic,
      issues: ['消融种子须为非空字符串或有限数值'] };
  const usedSeed = syntheticSeed ? 'synthetic-ablation-seed' : seed;
  if (!synthetic && !seedMissing(blindSeed) && String(blindSeed) === String(usedSeed))
    return { ran: false, verdict: 'NOT_ATTRIBUTABLE', synthetic,
      issues: ['消融需独立 blindSeed，已公开给生成器的 seed 不可用于盲评'] };
  const usedBlindSeed = seedMissing(blindSeed)
    ? (synthetic ? 'synthetic-blind-seed' : crypto.randomUUID()) : blindSeed;
  if (syntheticSeed)
    warnings.push('synthetic 消融/盲评种子为默认合成种子 (已标注): 只证明通路, 不构成归因证据');
  const rubric = Array.isArray(plan?.rubric?.dims) && plan.rubric.dims.length
    ? plan.rubric.dims : DEFAULT_RUBRIC;
  const minJudges = plan?.thresholds?.minJudges ?? 2;
  const meanOf = reviews => {
    if (!reviews?.length) return null;
    let sum = 0, n = 0;
    for (const r of reviews) for (const d of rubric) {
      const v = r?.scores?.[d];
      if (typeof v !== 'number' || v < 1 || v > 5) return null;
      sum += v; n++;
    }
    return n ? sum / n : null;
  };

  // 第一阶段: 全部 on/off 生成, 证据字段随生成落账。
  const pending = [];
  for (const mechanismId of mechanisms) {
    for (const item of items) {
      const entry = { mechanismId, caseId: item.id, requestedSeed: usedSeed,
        onCaps: caps, offCaps: caps };
      const gens = {};
      for (const side of ['on', 'off']) {
        const enabled = side === 'on';
        const gen = await generateArm(generate, { caseId: item.id, item,
          arm: 'skillOptimized', skill: true, phase: 'optimized',
          parentArtifactHash: null, parentArtifact: null,
          budgetCaps: { ...caps }, seed: usedSeed,
          ablation: { mechanismId, enabled } }, issues);
        gens[side] = gen;
        entry[side + 'Spent'] = gen.spent ?? null;
        entry[side + 'ArtifactHash'] = gen.artifactHash ?? null;
        entry[side + 'Seed'] = gen.seed ?? null;
        const config = isObj(gen.config) ? gen.config : {};
        entry[side + 'Config'] = config;
        const { [mechanismId]: active, ...others } = config;
        entry[side + 'Enabled'] = active;
        entry[side + 'ConfigHash'] = hashCanonical(config);
        entry[side + 'OtherMechanismsHash'] = hashCanonical(others);
        entry[side + 'Status'] = gen.status === 'timeout' ? 'timeout'
          : gen.status === 'scored-pending-review' ? 'pending-review'
          : 'missing';
        entry[side + 'Score'] = null;
        entry[side + 'Reviews'] = [];
      }
      const keys = new Set([...Object.keys(entry.onConfig), ...Object.keys(entry.offConfig)]);
      entry.configDiff = { changedKeys: [...keys].filter(k =>
        !Object.hasOwn(entry.onConfig, k) || !Object.hasOwn(entry.offConfig, k)
        || hashCanonical(entry.onConfig[k]) !== hashCanonical(entry.offConfig[k])) };
      pending.push({ entry, gens });
    }
  }

  // 第二阶段: on/off 混进同一盲评包统一评审, 锁分后揭盲。
  // 内部 arm 标签只进密封映射, packet 与 review ctx 不出现。
  const blindEntries = [], artifactByPair = new Map();
  for (const { entry, gens } of pending)
    for (const side of ['on', 'off'])
      if (gens[side].status === 'scored-pending-review') {
        const arm = `${entry.mechanismId}:${side}`;
        blindEntries.push({ caseId: entry.caseId, arm,
          artifactHash: gens[side].artifactHash });
        artifactByPair.set(`${entry.caseId}|${arm}`,
          gens[side].artifact ?? null);
      }
  const { packet, sealedMapping } = buildBlindReviewPacket(
    { entries: blindEntries, seed: usedBlindSeed });
  const artifactByBlindId = new Map(Object.entries(sealedMapping)
    .map(([blindId, s]) => [blindId,
      artifactByPair.get(`${s.caseId}|${s.arm}`) ?? null]));
  const submissions = await collectBlindSubmissions(review, packet,
    artifactByBlindId, { rubric }, issues);
  const scoreLockHash = hashCanonical(submissions);
  const blind = blindReviewAudit({ packet, sealedMapping, submissions,
    seed: usedBlindSeed, scoreLockHash, rubric, minJudges });
  if (!blind.pass)
    issues.push(...blind.issues.map(s => '盲评包审计: ' + s));
  const blindEvidence = { packet, sealedMapping, submissions,
    seed: usedBlindSeed, scoreLockHash,
    ...(syntheticSeed ? { syntheticSeed: true } : {}) };

  const entries = pending.map(({ entry }) => {
    for (const side of ['on', 'off']) {
      if (entry[side + 'Status'] !== 'pending-review') continue;
      const reviews = blind.mappedReviews[entry.caseId]
        ?.[`${entry.mechanismId}:${side}`] ?? null;
      const mean = meanOf(reviews);
      entry[side + 'Reviews'] = reviews ?? [];
      entry[side + 'Status'] = mean === null ? 'missing' : 'scored';
      entry[side + 'Score'] = mean;
    }
    return entry;
  });
  const ledger = ablationLedgerAudit(entries, { mechanisms,
    caseIds: items.map(it => it.id), caps, rubric, minJudges });
  return { ran: true, synthetic,
    verdict: synthetic ? 'SYNTHETIC_SMOKE_' + ledger.verdict : ledger.verdict,
    entries, ledger, blindEvidence, issues: [...issues, ...ledger.issues],
    warnings,
    claimCeiling: synthetic
      ? '合成注入冒烟: 只证明消融通路跑通, 贡献量不是真实机制贡献'
      : ledger.claimCeiling };
}
