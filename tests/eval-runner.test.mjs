import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sha256Hex, hashCanonical, planHashOf, quotaTable100, TARGET_100_QUOTAS,
  COMPLEXITY_LEVELS, GENRE_GROUPS, stratumKey, promptFingerprint,
  nearDuplicateScreen, buildFrozenSet, transitionItemState,
  exclusionCommitmentOf,
  markValidationUsedForTuning, validationRoleAudit }
  from '../adapters/threejs/detail/eval-freeze.js';
import { transferLedgerAudit, ablationLedgerAudit,
  pairedDifferenceStats, SUGGESTED_TARGETS }
  from '../adapters/threejs/detail/four-arm-eval.js';
import { runFourArmEval, runAblationEval }
  from '../adapters/threejs/detail/eval-runner.js';

const H = s => sha256Hex(s);
const DIMS = ['hook', 'composition', 'light', 'material', 'motion'];
const CAPS = { rounds: 3, candidates: 4, timeMin: 60, tokens: 100000 };
const SPENT = { rounds: 2, candidates: 2, timeMin: 30, tokens: 40000 };

// 合成候选描述符 (只有哈希/指纹, 无题面): 只验构建器通路,
// 不是真实独立题集, 更不许拿它宣称一百题已建成。
function syntheticCandidates(n = 100) {
  const out = [];
  let i = 0;
  for (const c of COMPLEXITY_LEVELS) for (const g of GENRE_GROUPS) {
    const quota = TARGET_100_QUOTAS[stratumKey(c, g)];
    for (let k = 0; k < quota && out.length < n; k++, i++)
      out.push({ id: 'syn-q' + i, complexity: c, genre: g,
        constraints: { externalAssets: false },
        promptHash: H('synthetic-prompt-' + i),
        shingles: [H('syn-shingle-' + i)],
        keywordHashes: [H('syn-kw-' + i)] });
  }
  return out;
}
const PLAN_PARTS = { rubric: { dims: DIMS },
  thresholds: { ...SUGGESTED_TARGETS },
  budget: { caps: { bareFirst: CAPS, skillFirst: CAPS,
    skillOptimized: CAPS, bareOptimized: CAPS } } };

test('25 配额表: 复杂度×题材合计 100, 每题材 20', () => {
  const t = quotaTable100();
  assert.equal(t.total, 100);
  assert.deepEqual(t.byComplexity, { simple: 25, medium: 45, complex: 30 });
  assert.ok(Object.values(t.byGenre).every(v => v === 20));
});

test('25 空集/小样本如实报缺口: 不发承诺, 不编题', () => {
  const empty = buildFrozenSet({ candidates: [], ...PLAN_PARTS,
    exclusionHashes: [] });
  assert.equal(empty.ready, false);
  assert.equal(empty.plan, null);
  assert.equal(empty.missingTotal, 100);
  assert.equal(empty.accepted, 0);
  const small = buildFrozenSet({ candidates: syntheticCandidates(6),
    ...PLAN_PARTS, exclusionHashes: [] });
  assert.equal(small.ready, false);
  assert.equal(small.accepted, 6);
  assert.equal(small.missingTotal, 94);
  assert.ok(small.issues.some(s => s.includes('不编题')));
  // 排除清单没给: 污染未查, 同样不就绪
  const unchecked = buildFrozenSet(
    { candidates: syntheticCandidates(100), ...PLAN_PARTS });
  assert.equal(unchecked.ready, false);
  assert.equal(unchecked.exclusionChecked, false);
});

test('25 合成描述符凑满配额才 READY 并发 planHash; 题面不进产物', () => {
  const cands = syntheticCandidates(100);
  cands[0] = { ...cands[0], prompt: 'a synthetic lighthouse prompt text',
    promptHash: undefined, shingles: undefined, keywordHashes: undefined };
  const r = buildFrozenSet({ candidates: cands, ...PLAN_PARTS,
    exclusionHashes: [H('history-dev-1')] });
  assert.equal(r.ready, true, r.issues.join('; '));
  assert.equal(r.plan.role, 'validation');
  assert.equal(r.plan.planHash, planHashOf(r.plan));
  // 只存排除清单承诺不存清单本体, 承诺进 planHash
  assert.equal(r.plan.exclusionCommitment,
    exclusionCommitmentOf([H('history-dev-1')]));
  assert.ok(!('exclusionHashes' in r.plan));
  assert.notEqual(planHashOf({ ...r.plan,
    exclusionCommitment: exclusionCommitmentOf([]) }), r.plan.planHash);
  assert.ok(!JSON.stringify(r.plan).includes('lighthouse'));
  assert.equal(validationRoleAudit(r.plan).pass, true);
});

test('25 污染/同题候选被拒并报因; 近重复未确认阻断, 人工确认分流', () => {
  const cands = syntheticCandidates(100);
  const contaminated = buildFrozenSet({ candidates: cands, ...PLAN_PARTS,
    exclusionHashes: [cands[3].promptHash] });
  assert.equal(contaminated.ready, false);
  assert.deepEqual(contaminated.contaminated, ['syn-q3']);
  assert.ok(contaminated.rejected.some(x => x.id === 'syn-q3'));

  const dup = syntheticCandidates(100);
  dup[1] = { ...dup[1], shingles: dup[0].shingles,
    keywordHashes: dup[0].keywordHashes };
  const blocked = buildFrozenSet({ candidates: dup, ...PLAN_PARTS,
    exclusionHashes: [] });
  assert.equal(blocked.ready, false);
  assert.equal(blocked.nearDuplicate.pending.length, 1);
  const confirmedDistinct = buildFrozenSet({ candidates: dup, ...PLAN_PARTS,
    exclusionHashes: [], confirmations: [{ a: 'syn-q0', b: 'syn-q1',
      decision: 'distinct', by: 'human-reviewer-1' }] });
  assert.equal(confirmedDistinct.ready, true,
    confirmedDistinct.issues.join('; '));
  const confirmedDup = buildFrozenSet({ candidates: dup, ...PLAN_PARTS,
    exclusionHashes: [], confirmations: [{ a: 'syn-q0', b: 'syn-q1',
      decision: 'duplicate', by: 'human-reviewer-1' }] });
  assert.equal(confirmedDup.ready, false);
  assert.ok(confirmedDup.rejected.some(x => x.id === 'syn-q1'));
  // 无署名的 distinct 不清行
  const screen = nearDuplicateScreen(
    [{ id: 'a', promptHash: H('a'), stratum: 'simple:nature-scene',
       shingles: [H('s')], keywordHashes: [H('k')] },
     { id: 'b', promptHash: H('b'), stratum: 'simple:nature-scene',
       shingles: [H('s')], keywordHashes: [H('k')] }],
    { confirmations: [{ a: 'a', b: 'b', decision: 'distinct' }] });
  assert.equal(screen.pass, false);
  assert.equal(screen.pending[0].status, 'needs-human-confirmation');
});

test('25 状态单向流转执行; 验收集用于调参机械转开发集', () => {
  const item = { id: 'q', state: 'sealed', history: ['sealed'] };
  assert.equal(transitionItemState(item, 'consumed').ok, false);
  const revealed = transitionItemState(item, 'revealed').item;
  assert.equal(revealed.state, 'revealed');
  assert.equal(item.state, 'sealed'); // 纯函数不改原题
  const { plan } = buildFrozenSet({ candidates: syntheticCandidates(100),
    ...PLAN_PARTS, exclusionHashes: [] });
  const noReason = markValidationUsedForTuning(plan, {});
  assert.equal(noReason.ok, false);
  const marked = markValidationUsedForTuning(plan,
    { at: '2026-12-29', reason: 'synthetic tuning smoke', by: 'tester' });
  assert.equal(marked.ok, true);
  assert.equal(marked.plan.role, 'development');
  assert.ok(marked.plan.items.every(it => it.state === 'consumed'));
  assert.equal(validationRoleAudit(marked.plan).pass, false);
  // 删标记也瞒不住: consumed 题本身即证据
  const { tuningMark, ...stripped } = marked.plan;
  assert.equal(validationRoleAudit({ ...stripped, role: 'validation' })
    .pass, false);
});

// ---- 合成注入: 确定性假生成器/假评审, 只验执行器通路 ----
// 分数由臂别决定 (技能臂更高), 这是写死的冒烟夹具, 不是独立
// 评审、不是真实胜率, 任何引用都必须带 synthetic 标注。
function syntheticPlan(n = 6) {
  const items = Array.from({ length: n }, (_, i) => ({
    id: 'syn-case-' + i, promptHash: H('syn-case-prompt-' + i),
    stratum: stratumKey(COMPLEXITY_LEVELS[i % 3], GENRE_GROUPS[i % 5]),
    complexity: COMPLEXITY_LEVELS[i % 3], genre: GENRE_GROUPS[i % 5],
    family: 'syn-fam-' + i, constraints: {}, state: 'sealed',
    history: ['sealed'], shingles: [H('syn-case-sh-' + i)],
    keywordHashes: [H('syn-case-kw-' + i)] }));
  const quotas = {};
  for (const it of items) quotas[it.stratum] = (quotas[it.stratum] ?? 0) + 1;
  const plan = { role: 'validation', targetTotal: n, items, quotas,
    exclusionCommitment: exclusionCommitmentOf([]),
    rubric: { dims: DIMS },
    thresholds: { ...SUGGESTED_TARGETS, targetCases: n },
    budget: PLAN_PARTS.budget };
  plan.planHash = planHashOf(plan);
  return plan;
}
const ARM_SCORE = { bareFirst: 3, skillFirst: 4, skillOptimized: 4.6,
  bareOptimized: 3.5, original: 4.4 };
function syntheticHarness({ timeoutArm = null } = {}) {
  let generateCalls = 0;
  const reviewCtxs = [];
  const generate = async ctx => {
    generateCalls++;
    if (ctx.arm === timeoutArm && ctx.caseId === 'syn-case-0')
      return { status: 'timeout', spent: SPENT };
    const ablationBoost = ctx.ablation?.enabled ? 0.4 : 0;
    const quality = (ARM_SCORE[ctx.arm] ?? 4) + ablationBoost;
    // 产物只带 caseId 与 quality 数值, 不带 arm/ablation 身份:
    // 盲评评审只能看质量打分, 看不到实验组。
    return { artifact: { caseId: ctx.caseId, quality },
      ...(ctx.ablation ? { seed: ctx.seed,
        config: { [ctx.ablation.mechanismId]: ctx.ablation.enabled } } : {}),
      spent: SPENT };
  };
  const review = async ctx => {
    reviewCtxs.push(ctx);
    // 假评审只看产物 quality 打分 (写死的合成质量, 非独立评审)。
    const base = ctx.artifact.quality;
    return ['syn-judge-1', 'syn-judge-2'].map(judgeId => ({ judgeId, blinded: true,
      scores: Object.fromEntries(DIMS.map(d => [d, base])) }));
  };
  return { generate, review, reviewCtxs, calls: () => generateCalls };
}

test('26 合成四组全流程: 6 题跑通, 分母恒 6, 父链与预算账齐全', async () => {
  const plan = syntheticPlan(6);
  const harness = syntheticHarness();
  const { generate, review } = harness;
  const originals = Object.fromEntries(plan.items.map(it =>
    [it.id, { artifact: { caseId: it.id, quality: ARM_SCORE.original } }]));
  const mechanismInstances = plan.items.flatMap(it => [
    { mechanismId: 'syn-mech-a', caseId: it.id, mode: 'direct',
      fileHash: H('syn-mech-a-file') },
    { mechanismId: 'syn-mech-b', caseId: it.id, mode: 'parameters',
      fileHash: H('syn-mech-b-file') }]);
  const r = await runFourArmEval({ plan, generate, review, originals,
    mechanismInstances,
    mechanismRegistry: { 'syn-mech-a': H('syn-mech-a-file'),
      'syn-mech-b': H('syn-mech-b-file') },
    flips: plan.items.map(it => ({ id: it.id, winnerFirst: 'B',
      winnerSwapped: 'B' })),
    exclusionHashes: [], synthetic: true });
  assert.equal(r.ran, true);
  assert.equal(r.synthetic, true);
  assert.ok(r.claimCeiling.includes('不构成验收证据'));
  assert.equal(r.denominator, 6);
  assert.equal(r.audit.metrics.firstDraftWinRate.wins, 6);
  assert.equal(r.audit.metrics.firstDraftWinRate.losses, 0);
  assert.equal(r.audit.metrics.optimizedWinRate.wins, 6);
  assert.equal(r.audit.metrics.reachOriginalRate.numerator, 6);
  assert.ok(r.audit.metrics.firstDraftWinRate.wilson95);
  for (const c of r.results.cases) {
    assert.equal(c.arms.skillOptimized.parentHash,
      c.arms.skillFirst.artifactHash);
    assert.equal(c.arms.bareOptimized.parentHash,
      c.arms.bareFirst.artifactHash);
    assert.equal(c.arms.skillFirst.reviews.length, 2);
  }
  assert.equal(r.budgetLedger.spentTotals.skillFirst.tokens, 6 * SPENT.tokens);
  // 盲评隔离: review ctx 无身份字段, 只有 blindId 等; 包内无身份
  assert.ok(harness.reviewCtxs.length > 0);
  for (const ctx of harness.reviewCtxs) {
    for (const k of ['arm', 'skill', 'phase', 'ablation', 'enabled',
      'mechanismId'])
      assert.ok(!(k in ctx), `review ctx 泄漏 ${k}`);
    assert.deepEqual(Object.keys(ctx).sort(),
      ['artifact', 'blindId', 'caseId', 'rubric']);
    assert.deepEqual(Object.keys(ctx.artifact).sort(),
      ['caseId', 'quality']);
  }
  assert.ok(!JSON.stringify(r.blindEvidence.packet)
    .includes('skillFirst'));
  assert.equal(r.audit.blind.pass, true);
  assert.equal(r.transfer.byGenre['nature-scene'].denominator, 4);
});

test('26 事后改阈值/预算不等额: 开跑前拒绝, generate 一次不调用', async () => {
  const plan = syntheticPlan(4);
  const tampered = { ...plan,
    thresholds: { ...plan.thresholds, firstDraftWinRate: 0.1 } };
  const h1 = syntheticHarness();
  const r1 = await runFourArmEval({ plan: tampered, ...h1,
    exclusionHashes: [], synthetic: true });
  assert.equal(r1.ran, false);
  assert.equal(h1.calls(), 0);
  const unequal = syntheticPlan(4);
  unequal.budget = { caps: { ...PLAN_PARTS.budget.caps,
    bareOptimized: { ...CAPS, tokens: 50000 } } };
  unequal.planHash = planHashOf(unequal);
  const h2 = syntheticHarness();
  const r2 = await runFourArmEval({ plan: unequal, ...h2,
    exclusionHashes: [], synthetic: true });
  assert.equal(r2.ran, false);
  assert.equal(h2.calls(), 0);
});

test('26 超时计负且子臂不冒充; 原版缺失分母不动', async () => {
  const plan = syntheticPlan(4);
  const { generate, review } = syntheticHarness(
    { timeoutArm: 'skillFirst' });
  const r = await runFourArmEval({ plan, generate, review,
    exclusionHashes: [], synthetic: true });
  assert.equal(r.ran, true);
  assert.equal(r.denominator, 4);
  assert.equal(r.audit.metrics.firstDraftWinRate.wins, 3);
  assert.equal(r.audit.metrics.firstDraftWinRate.losses, 1);
  assert.equal(r.results.cases[0].arms.skillOptimized.status, 'missing');
  assert.equal(r.audit.metrics.reachOriginalRate.numerator, 0);
  assert.equal(r.audit.metrics.reachOriginalRate.denominator, 4);
  assert.ok(r.audit.metrics.severeRegressionRate.numerator >= 1);
});

test('27 迁移账: 按机制/题材拆复用率, 哈希不符不计分子, 题材不明报缺', () => {
  const instances = [
    { mechanismId: 'm1', caseId: 'q1', mode: 'direct',
      fileHash: H('m1'), genre: 'nature-scene' },
    { mechanismId: 'm1', caseId: 'q2', mode: 'parameters',
      fileHash: H('m1'), genre: 'architecture-space' },
    { mechanismId: 'm1', caseId: 'q3', mode: 'direct',
      fileHash: H('changed'), genre: 'nature-scene' },
    { mechanismId: 'm2', caseId: 'q4', mode: 'code-change',
      fileHash: H('m2'), genre: 'nature-scene' },
  ];
  const r = transferLedgerAudit(instances,
    { m1: H('m1'), m2: H('m2') });
  assert.equal(r.byMechanism.m1.numerator, 2);
  assert.equal(r.byMechanism.m1.denominator, 3);
  assert.equal(r.byGenre['nature-scene'].rate, 0.333);
  assert.deepEqual(r.genresCovered.sort(),
    ['architecture-space', 'nature-scene']);
  const unknown = transferLedgerAudit(
    [{ mechanismId: 'm1', caseId: 'qx', mode: 'direct',
       fileHash: H('m1') }], { m1: H('m1') });
  assert.equal(unknown.pass, false);
  assert.ok(unknown.issues.some(s => s.includes('题材不明')));
  // caseStrata 可补题材
  const filled = transferLedgerAudit(
    [{ mechanismId: 'm1', caseId: 'qx', mode: 'direct',
       fileHash: H('m1') }], { m1: H('m1') },
    { caseStrata: { qx: 'medium:vfx-abstract' } });
  assert.equal(filled.byGenre['vfx-abstract'].rate, 1);
});

// 证据齐全的消融条目: 负对照逐项破坏其中一项。
function validAblationEntry(mech, caseId, extra = {}) {
  const reviewsOf = v => ['j1', 'j2'].map(judgeId => ({ judgeId,
    blinded: true, scores: Object.fromEntries(DIMS.map(d => [d, v])) }));
  return { mechanismId: mech, caseId, onEnabled: true,
    offEnabled: false, onStatus: 'scored', offStatus: 'scored',
    onScore: 4.4, offScore: 4.0, onCaps: CAPS, offCaps: CAPS,
    onSpent: SPENT, offSpent: SPENT,
    onArtifactHash: H(mech + caseId + 'on-art'),
    offArtifactHash: H(mech + caseId + 'off-art'),
    requestedSeed: 'seed-1',
    onConfig: { [mech]: true }, offConfig: { [mech]: false },
    onConfigHash: hashCanonical({ [mech]: true }),
    offConfigHash: hashCanonical({ [mech]: false }),
    configDiff: { changedKeys: [mech] },
    onSeed: 'seed-1', offSeed: 'seed-1',
    onOtherMechanismsHash: hashCanonical({}), offOtherMechanismsHash: hashCanonical({}),
    onReviews: reviewsOf(4.4), offReviews: reviewsOf(4.0), ...extra };
}

test('28 消融合成全流程: 配对差与区间; 缺对照/不等预算不可归因', async () => {
  const plan = syntheticPlan(4);
  const harness = syntheticHarness();
  const { generate, review } = harness;
  const r = await runAblationEval({ plan,
    mechanisms: ['syn-mech-a', 'syn-mech-b'], items: plan.items,
    generate, review, caps: CAPS, synthetic: true });
  assert.equal(r.ran, true);
  assert.equal(r.verdict, 'SYNTHETIC_SMOKE_ATTRIBUTABLE', r.issues.join('; '));
  for (const ctx of harness.reviewCtxs) {
    for (const k of ['arm', 'skill', 'phase', 'ablation', 'enabled',
      'mechanismId', 'item'])
      assert.ok(!(k in ctx), `消融 review ctx 泄漏 ${k}`);
    assert.deepEqual(Object.keys(ctx).sort(),
      ['artifact', 'blindId', 'caseId', 'rubric']);
  }
  for (const ctx of r.blindEvidence.packet.entries)
    assert.deepEqual(Object.keys(ctx).sort(),
      ['artifactHash', 'blindId', 'caseId', 'order']);
  for (const e of r.entries) {
    assert.notEqual(e.onArtifactHash, e.offArtifactHash);
    assert.notEqual(e.onConfigHash, e.offConfigHash);
    assert.deepEqual(e.configDiff, { changedKeys: [e.mechanismId] });
    assert.equal(e.onSeed, e.offSeed);
    assert.equal(e.onOtherMechanismsHash, e.offOtherMechanismsHash);
    assert.equal(e.onReviews.length, 2);
    assert.ok(e.onReviews.every(x => x.blinded === true));
  }
  const contrib = r.ledger.perMechanism['syn-mech-a'].contribution;
  assert.equal(contrib.n, 4);
  assert.equal(contrib.mean, 0.4);
  assert.ok(contrib.ci95);
  assert.ok(r.claimCeiling.includes('不是真实机制贡献'));

  const entry = (mech, caseId, extra = {}) => validAblationEntry(
    mech, caseId, extra);
  const missing = ablationLedgerAudit(
    [entry('m', 'q1'), entry('m', 'q2', { offStatus: 'missing',
      offScore: null })],
    { mechanisms: ['m'], caseIds: ['q1', 'q2'], caps: CAPS });
  assert.equal(missing.verdict, 'NOT_ATTRIBUTABLE');
  assert.equal(missing.perMechanism.m.completePairs, 1);
  assert.equal(missing.perMechanism.m.denominator, 2);
  const unequal = ablationLedgerAudit(
    [entry('m', 'q1', { offCaps: { ...CAPS, tokens: 1 } })],
    { mechanisms: ['m'], caseIds: ['q1'], caps: CAPS });
  assert.equal(unequal.verdict, 'NOT_ATTRIBUTABLE');
  assert.ok(unequal.issues.some(s => s.includes('不等额')));
  const stats = pairedDifferenceStats([0.5, -0.1, 0, 0.3]);
  assert.deepEqual([stats.wins, stats.ties, stats.losses], [2, 1, 1]);
});

test('指纹: 题面指纹只出哈希组, 同题面同指纹', () => {
  const a = promptFingerprint('a lighthouse on a cliff at dawn');
  const b = promptFingerprint('a lighthouse on a cliff at dawn');
  assert.deepEqual(a, b);
  assert.ok(a.shingles.length > 0 && a.keywordHashes.length > 0);
  assert.ok(!JSON.stringify(a).includes('lighthouse'));
});

test('污染预检: 重叠/未给清单/承诺不匹配开跑前拒绝, generate 零调用', async () => {
  // 承诺与清单一致地含开发题: 预检判污染拒绝 (synthetic 不绕过)
  const contaminated = syntheticPlan(4);
  contaminated.exclusionCommitment = exclusionCommitmentOf(
    [contaminated.items[0].promptHash]);
  contaminated.planHash = planHashOf(contaminated);
  const h1 = syntheticHarness();
  const r1 = await runFourArmEval({ plan: contaminated, ...h1,
    exclusionHashes: [contaminated.items[0].promptHash],
    synthetic: true });
  assert.equal(r1.ran, false);
  assert.equal(h1.calls(), 0);
  assert.ok(r1.issues.some(s => s.includes('污染')));
  // 未给排除清单: 没查, 同样拒绝
  const h2 = syntheticHarness();
  const r2 = await runFourArmEval({ plan: syntheticPlan(4), ...h2,
    synthetic: true });
  assert.equal(r2.ran, false);
  assert.equal(h2.calls(), 0);
  // 拿空清单冒充冻结承诺
  const swapped = syntheticPlan(4);
  swapped.exclusionCommitment = exclusionCommitmentOf([H('dev-1')]);
  swapped.planHash = planHashOf(swapped);
  const h3 = syntheticHarness();
  const r3 = await runFourArmEval({ plan: swapped, ...h3,
    exclusionHashes: [], synthetic: true });
  assert.equal(r3.ran, false);
  assert.equal(h3.calls(), 0);
  // 非 synthetic 缺 blindSeed 拒绝 (种子可预测=映射可猜)
  const h4 = syntheticHarness();
  const r4 = await runFourArmEval({ plan: syntheticPlan(4), ...h4,
    exclusionHashes: [], synthetic: false });
  assert.equal(r4.ran, false);
  assert.equal(h4.calls(), 0);
});

test('原版现成 reviews 不许绕过盲评包: 记 missing 并报因', async () => {
  const plan = syntheticPlan(2);
  const { generate, review } = syntheticHarness();
  const originals = Object.fromEntries(plan.items.map(it => [it.id, {
    status: 'scored',
    reviews: ['j1', 'j2'].map(judgeId => ({ judgeId, blinded: true,
      scores: Object.fromEntries(DIMS.map(d => [d, 4.4])) })) }]));
  const r = await runFourArmEval({ plan, generate, review, originals,
    exclusionHashes: [], synthetic: true });
  assert.equal(r.ran, true);
  for (const c of r.results.cases)
    assert.equal(c.original.status, 'missing');
  assert.ok(r.issues.some(s => s.includes('绕过盲评包')));
  assert.equal(r.audit.metrics.reachOriginalRate.numerator, 0);
});

test('消融归因证据: 齐全才 ATTRIBUTABLE, 逐项破坏全 NOT_ATTRIBUTABLE', () => {
  const auditOne = e => ablationLedgerAudit([e],
    { mechanisms: ['m'], caseIds: ['q1'], caps: CAPS });
  assert.equal(auditOne(validAblationEntry('m', 'q1')).verdict,
    'ATTRIBUTABLE');
  const breaks = [
    ['同产物哈希', e => { e.offArtifactHash = e.onArtifactHash; }],
    ['同配置哈希', e => { e.offConfigHash = e.onConfigHash; }],
    ['configDiff 多键', e => {
      e.configDiff = { changedKeys: ['m', 'other-mech'] }; }],
    ['configDiff 错键', e => {
      e.configDiff = { changedKeys: ['other-mech'] }; }],
    ['种子不同', e => { e.offSeed = 'seed-2'; }],
    ['种子缺失', e => { delete e.onSeed; }],
    ['其他机制哈希不同', e => {
      e.offOtherMechanismsHash = H('others-changed'); }],
    ['分数与 reviews 复算不符', e => { e.onScore = 4.9; }],
    ['非盲评审', e => { e.onReviews[0].blinded = false; }],
    ['评审集合不同', e => { e.offReviews[1].judgeId = 'j3'; }],
    ['评审不足', e => { e.onReviews = e.onReviews.slice(0, 1); }],
    ['spent 缺失', e => { delete e.onSpent; }],
    ['spent 超 caps', e => {
      e.onSpent = { ...SPENT, tokens: CAPS.tokens + 1 }; }],
    ['产物哈希缺失', e => { delete e.onArtifactHash; }],
  ];
  for (const [name, breakIt] of breaks) {
    const e = validAblationEntry('m', 'q1');
    breakIt(e);
    const r = auditOne(e);
    assert.equal(r.verdict, 'NOT_ATTRIBUTABLE', name);
    assert.ok(r.perMechanism.m.issues.length > 0, name);
    // 完整配对差照报但不许称贡献
    assert.equal(r.perMechanism.m.completePairs, 1, name);
  }
});

test('消融非 synthetic 缺 seed 拒绝执行, generate 零调用', async () => {
  const plan = syntheticPlan(2);
  const h = syntheticHarness();
  const r = await runAblationEval({ plan, mechanisms: ['syn-mech-a'],
    items: plan.items, ...h, caps: CAPS, synthetic: false });
  assert.equal(r.ran, false);
  assert.equal(h.calls(), 0);
});

test('消融按生成器实参和实际像素复核，盲态不由执行器代填', async () => {
  const run = (alter, blinded = true) => runAblationEval({
    mechanisms: ['m'], items: [{ id: 'test' }], plan: { rubric: { dims: ['x'] } },
    caps: CAPS, seed: 41, blindSeed: 'order-only', synthetic: true,
    generate({ seed, ablation: { enabled } }) {
      const out = { seed, config: { m: enabled, view: 1 },
        artifact: Uint8Array.of(enabled ? 97 : 98), spent: SPENT };
      alter(out, enabled);
      return out;
    },
    review: () => ['a', 'b'].map(judgeId => ({ judgeId, blinded, scores: { x: 4 } })),
  });
  const good = await run(() => {});
  assert.equal(good.ledger.verdict, 'ATTRIBUTABLE', good.issues.join());
  assert.equal(good.entries[0].onSeed, 41);
  assert.equal(good.entries[0].onArtifactHash, H('a'));
  for (const alter of [
    out => { out.seed = 42; },
    (out, enabled) => { if (enabled) out.config.view++; },
    out => { delete out.config; },
    (out, enabled) => { out.artifact = 'same'; out.artifactHash = H(String(enabled)); },
    out => { out.artifactHash = H('external'); delete out.artifact; },
  ]) assert.equal((await run(alter)).ledger.verdict, 'NOT_ATTRIBUTABLE');
  const flagged = await run(() => {}, false);
  assert.equal(flagged.ledger.verdict, 'NOT_ATTRIBUTABLE');
  assert.equal(flagged.blindEvidence.submissions[0].blinded, false);
});

test('四组执行器同步检查原版摘要与逐条盲态', async () => {
  const plan = syntheticPlan(1), harness = syntheticHarness();
  const r = await runFourArmEval({ plan, generate: harness.generate,
    review: async ctx => (await harness.review(ctx)).map(x => ({ ...x, blinded: false })),
    originals: { [plan.items[0].id]: { artifact: 'original', artifactHash: H('mismatch') } },
    exclusionHashes: [], synthetic: true });
  assert.equal(r.audit.verdict, 'FAIL');
  assert.ok(r.audit.issues.some(s => s.includes('artifactHash 与实际产物不符')));
  assert.ok(r.audit.issues.some(s => s.includes('非盲评')));
});

test('灰模失败阻断技能首稿和后续优化，保留无技能对照', async () => {
  const h=syntheticHarness(), called=[];
  const r=await runFourArmEval({plan:syntheticPlan(1),synthetic:true,exclusionHashes:[],
    review:h.review,generate:ctx=>{called.push(ctx.arm);return h.generate(ctx)},
    prepareGray:async ({caseId,arm})=>({caseId,arm,digest:'a'.repeat(64),failed:['form'],
      gates:{frame:'PASS',form:'CHECK',separation:'PASS',perf:'OK'}})});
  assert.deepEqual(called,['bareFirst','bareOptimized']);
  assert.ok(r.issues.some(x=>x.includes('return to structure')));
});
