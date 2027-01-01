import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sha256Hex, planHashOf, exclusionCommitmentOf, hashCanonical }
  from '../adapters/threejs/detail/eval-freeze.js';
import { wilsonInterval, budgetEqualityAudit, mechanismReuseAudit,
  fourArmAudit, buildBlindReviewPacket, blindReviewAudit,
  SUGGESTED_TARGETS }
  from '../adapters/threejs/detail/four-arm-eval.js';

const H = s => sha256Hex(s);
const DIMS = ['hook', 'composition', 'light', 'material', 'motion'];
const reviews = v => ['j1', 'j2'].map(judgeId => ({ judgeId,
  blinded: true, scores: Object.fromEntries(DIMS.map(d => [d, v])) }));
const CAPS = { rounds: 3, candidates: 4, timeMin: 60, tokens: 100000 };
const spent = { rounds: 3, candidates: 2, timeMin: 40, tokens: 50000 };

function build({ n = 100, firstWins = 90, optWins = 85, reach = 80,
  reuseDirect = 85 } = {}) {
  const items = Array.from({ length: n }, (_, i) => ({
    id: 'q' + i, promptHash: H('p' + i), stratum: 'scene',
    family: 'f' + i, constraints: {}, state: 'sealed',
    history: ['sealed'], shingles: [H('sh' + i)] }));
  const plan = { role: 'validation',
    exclusionCommitment: exclusionCommitmentOf([]),
    items, quotas: { scene: n }, rubric: { dims: DIMS },
    thresholds: { ...SUGGESTED_TARGETS, targetCases: n },
    budget: { caps: { bareFirst: CAPS, skillFirst: CAPS,
      skillOptimized: CAPS, bareOptimized: CAPS } } };
  plan.planHash = planHashOf(plan);
  const arm = (id, name, v, parent) => ({ status: 'scored',
    artifactHash: H(id + name), ...(parent ? { parentHash: H(id + parent) } : {}),
    spent, reviews: reviews(v) });
  const cases = items.map((it, i) => ({ id: it.id, arms: {
    bareFirst: arm(it.id, 'A', 3),
    skillFirst: arm(it.id, 'B', i < firstWins ? 4 : 3),
    skillOptimized: arm(it.id, 'C', 4.6, 'B'),
    bareOptimized: arm(it.id, 'D', i < optWins ? 3.5 : 4.6, 'A'),
  }, original: { status: 'scored', artifactHash: H(it.id + 'O'),
      reviews: reviews(i < reach ? 4.6 : 4.9) } }));
  const results = { cases,
    flips: Array.from({ length: 10 }, (_, i) => ({ id: 'q' + i,
      winnerFirst: 'A', winnerSwapped: 'A' })),
    mechanismInstances: Array.from({ length: 100 }, (_, i) => ({
      mechanismId: 'mech', caseId: 'q' + i,
      mode: i < reuseDirect ? 'direct' : 'code-change',
      fileHash: H('mech-file') })),
    mechanismRegistry: { mech: H('mech-file') } };
  results.blindEvidence = makeBlindEvidence(results);
  return { plan, results };
}

// 按 cases 现状建盲评证据: 包内只有 blindId/caseId/artifactHash/
// order, 提交锁分后揭盲。负对照改分/改包后不重建, 审计须抓。
function makeBlindEvidence(results, seed = 'test-blind-seed') {
  const entries = [], submissionsByPair = new Map();
  for (const c of results.cases) {
    for (const arm of ['bareFirst', 'skillFirst', 'skillOptimized',
      'bareOptimized'])
      if (c.arms[arm].status === 'scored') {
        entries.push({ caseId: c.id, arm,
          artifactHash: c.arms[arm].artifactHash });
        submissionsByPair.set(c.id + '|' + arm, c.arms[arm].reviews);
      }
    if (c.original.status === 'scored') {
      entries.push({ caseId: c.id, arm: 'original',
        artifactHash: c.original.artifactHash });
      submissionsByPair.set(c.id + '|original', c.original.reviews);
    }
  }
  const { packet, sealedMapping } = buildBlindReviewPacket(
    { entries, seed });
  const submissions = [];
  for (const [blindId, sealed] of Object.entries(sealedMapping))
    for (const r of submissionsByPair.get(
        sealed.caseId + '|' + sealed.arm) ?? [])
      submissions.push({ blindId, judgeId: r.judgeId, blinded: r.blinded,
        scores: { ...r.scores } });
  return { packet, sealedMapping, submissions, seed,
    scoreLockHash: hashCanonical(submissions) };
}
// 最终验收默认传空排除清单 (与 build 的空清单承诺对账)。
const audit = (plan, results, opts = {}) =>
  fourArmAudit(plan, results, { exclusionHashes: [], ...opts });

test('Wilson: 90/100 区间下限明显低于点估计, 非法输入 null', () => {
  const w = wilsonInterval(90, 100);
  assert.ok(w.lower > 0.8 && w.lower < 0.85, JSON.stringify(w));
  assert.ok(w.upper > 0.94 && w.upper <= 1);
  assert.equal(wilsonInterval(101, 100), null);
  assert.equal(wilsonInterval(0, 0), null);
});

test('全达标账 PASS: 分子分母与区间齐全', () => {
  const { plan, results } = build();
  const r = audit(plan, results);
  assert.equal(r.verdict, 'PASS', r.issues.join('; '));
  assert.equal(r.metrics.firstDraftWinRate.numerator, 90);
  assert.equal(r.metrics.firstDraftWinRate.denominator, 100);
  assert.equal(r.metrics.optimizedWinRate.numerator, 85);
  assert.equal(r.metrics.reachOriginalRate.numerator, 80);
  assert.equal(r.metrics.materialMotionMean.value, 4.6);
  assert.equal(r.metrics.mechanismReuseRate.rate, 0.85);
});

test('边界: 恰好 90 胜达标, 89 胜不达标; 优化 85/84 同理', () => {
  const a = build({ firstWins: 90 });
  assert.equal(audit(a.plan, a.results)
    .metrics.firstDraftWinRate.meetsTarget, true);
  const b = build({ firstWins: 89 });
  const rb = audit(b.plan, b.results);
  assert.equal(rb.metrics.firstDraftWinRate.meetsTarget, false);
  assert.equal(rb.verdict, 'FAIL');
  const c = build({ optWins: 84 });
  assert.equal(audit(c.plan, c.results)
    .metrics.optimizedWinRate.meetsTarget, false);
});

test('平局不计胜/超时计负/缺臂不缩分母', () => {
  const { plan, results } = build({ firstWins: 100 });
  // q0 平局, q1 技能超时, q2 整题缺失: 胜场 97, 分母仍 100
  results.cases[0].arms.skillFirst.reviews = reviews(3);
  results.cases[1].arms.skillFirst = { status: 'timeout', spent };
  results.cases[1].arms.skillOptimized = { status: 'timeout',
    parentHash: H('q1B'), spent };
  results.cases.splice(2, 1);
  const r = audit(plan, results);
  assert.equal(r.metrics.firstDraftWinRate.numerator, 97);
  assert.equal(r.metrics.firstDraftWinRate.denominator, 100);
  assert.equal(r.metrics.firstDraftWinRate.ties, 1);
  assert.ok(r.metrics.severeRegressionRate.numerator >= 1);
});

test('事后改阈值: planHash 不匹配整轮判负', () => {
  const { plan, results } = build({ firstWins: 50 });
  plan.thresholds = { ...plan.thresholds, firstDraftWinRate: 0.4 };
  const r = audit(plan, results);
  assert.equal(r.verdict, 'FAIL');
  assert.ok(r.issues.some(s => s.includes('planHash')));
});

test('预算不等额/超支、父哈希链断、单评审封顶全拦', () => {
  const a = build();
  a.plan.budget.caps.bareOptimized = { ...CAPS, tokens: 50000 };
  a.plan.planHash = planHashOf(a.plan);
  assert.equal(budgetEqualityAudit(a.plan, a.results.cases).pass, false);
  assert.equal(audit(a.plan, a.results).verdict, 'FAIL');

  const b = build();
  b.results.cases[0].arms.skillOptimized.parentHash = H('someone-else');
  const rb = audit(b.plan, b.results);
  assert.equal(rb.verdict, 'FAIL');
  assert.ok(rb.issues.some(s => s.includes('哈希链断')));

  const c = build();
  for (const row of c.results.cases)
    row.arms.skillFirst.reviews = row.arms.skillFirst.reviews.slice(0, 1);
  const rc = audit(c.plan, c.results);
  assert.equal(rc.verdict, 'FAIL');
  assert.ok(rc.issues.some(s => s.includes('封顶')));
});

test('原始分纪律: 汇总分冒充/缺维/非盲判不可评', () => {
  const { plan, results } = build();
  results.cases[0].arms.skillFirst.reviews =
    [{ judgeId: 'j1', blinded: true, scores: { hook: 5 } },
     { judgeId: 'j2', blinded: false,
       scores: Object.fromEntries(DIMS.map(d => [d, 5])) }];
  const r = audit(plan, results);
  assert.equal(r.verdict, 'FAIL');
  assert.equal(r.rows[0].means.skillFirst, null);
});

test('机制复用: 哈希不符/无 registry 不计分子, 分母全实例', () => {
  const inst = [
    { mechanismId: 'm', caseId: 'q1', mode: 'direct', fileHash: H('f') },
    { mechanismId: 'm', caseId: 'q2', mode: 'parameters', fileHash: H('f') },
    { mechanismId: 'm', caseId: 'q3', mode: 'direct', fileHash: H('changed') },
    { mechanismId: 'm', caseId: 'q4', mode: 'code-change', fileHash: H('f') },
  ];
  const r = mechanismReuseAudit(inst, { m: H('f') });
  assert.equal(r.numerator, 2); assert.equal(r.denominator, 4);
  assert.equal(r.rate, 0.5);
  assert.equal(mechanismReuseAudit([], {}).rate, null);
  assert.equal(mechanismReuseAudit(inst, null).numerator, 0);
});

test('无翻转探针封顶 PARTIAL; 阈值低于建议目标明说', () => {
  const a = build();
  delete a.results.flips;
  assert.equal(audit(a.plan, a.results).verdict, 'PARTIAL');
  const b = build();
  b.plan.thresholds = { ...b.plan.thresholds, firstDraftWinRate: 0.5 };
  b.plan.planHash = planHashOf(b.plan);
  const rb = audit(b.plan, b.results);
  assert.ok(rb.warnings.some(s => s.includes('低于建议目标')));
});

test('污染进最终验收: 指标全达标但题与开发集重叠也 FAIL', () => {
  const { plan, results } = build();
  // 承诺与清单一致地含 q0 的 promptHash: 冻结时就把开发题放进来
  plan.exclusionCommitment = exclusionCommitmentOf(
    [plan.items[0].promptHash]);
  plan.planHash = planHashOf(plan);
  const r = audit(plan, results,
    { exclusionHashes: [plan.items[0].promptHash] });
  assert.equal(r.metrics.firstDraftWinRate.meetsTarget, true);
  assert.equal(r.verdict, 'FAIL');
  assert.deepEqual(r.contamination.exclusion.contaminated, ['q0']);
  assert.ok(r.issues.some(s => s.includes('污染')));
});

test('污染没查清不许 PASS: 未给清单/承诺被换/旧 plan 无承诺全 FAIL', () => {
  const a = build();
  const noList = fourArmAudit(a.plan, a.results);
  assert.equal(noList.verdict, 'FAIL');
  assert.ok(noList.issues.some(s => s.includes('排除清单未提供')));
  // 冻结承诺是开发集清单, 验收拿空清单冒充
  const b = build();
  b.plan.exclusionCommitment = exclusionCommitmentOf([H('dev-1')]);
  b.plan.planHash = planHashOf(b.plan);
  const swapped = audit(b.plan, b.results);
  assert.equal(swapped.verdict, 'FAIL');
  assert.ok(swapped.issues.some(s => s.includes('承诺不匹配')));
  // 旧 plan 无承诺字段: 哈希口径不变, 但最终验收不能 PASS
  const c = build();
  delete c.plan.exclusionCommitment;
  c.plan.planHash = planHashOf(c.plan);
  const legacy = audit(c.plan, c.results);
  assert.equal(legacy.verdict, 'FAIL');
  assert.ok(legacy.issues.some(s => s.includes('exclusionCommitment')));
  // 近重复指纹缺失: 未查清同样 FAIL
  const d = build();
  delete d.plan.items[0].shingles;
  d.plan.planHash = planHashOf(d.plan);
  assert.equal(audit(d.plan, d.results).verdict, 'FAIL');
});

test('角色进最终验收: development/consumed 题集不许 PASS', () => {
  const a = build();
  a.plan.role = 'development';
  const ra = audit(a.plan, a.results);
  assert.equal(ra.verdict, 'FAIL');
  assert.ok(ra.issues.some(s => s.includes('开发集')));
  const b = build();
  b.plan.items[0] = { ...b.plan.items[0], state: 'consumed',
    history: ['sealed', 'revealed', 'consumed'] };
  const rb = audit(b.plan, b.results);
  assert.equal(rb.verdict, 'FAIL');
  assert.ok(rb.issues.some(s => s.includes('consumed')));
  assert.equal(rb.role.consumedCount, 1);
});

test('盲评包: 包内无身份, 混入 arm 字段被审计扫出', () => {
  const { results } = build({ n: 4 });
  const ev = results.blindEvidence;
  const packetJson = JSON.stringify(ev.packet);
  for (const w of ['bareFirst', 'skillFirst', 'skillOptimized',
    'bareOptimized', 'original', '"arm"', '"skill"'])
    assert.ok(!packetJson.includes(w), w);
  for (const e of ev.packet.entries)
    assert.deepEqual(Object.keys(e).sort(),
      ['artifactHash', 'blindId', 'caseId', 'order']);
  const ok = blindReviewAudit({ ...ev, rubric: DIMS, minJudges: 2 });
  assert.equal(ok.pass, true, ok.issues.join('; '));
  assert.equal(ok.mappedReviews.q0.skillFirst.length, 2);
  // 负对照: 包里塞回身份字段
  const leaked = structuredClone(ev);
  leaked.packet.entries[0].arm = 'skillFirst';
  const bad = blindReviewAudit({ ...leaked, rubric: DIMS, minJudges: 2 });
  assert.equal(bad.pass, false);
  assert.deepEqual(bad.mappedReviews, {});
  assert.ok(bad.issues.some(s => s.includes('身份')));
  // 负对照: 换种子揭盲, blindId/order 复现不了
  const wrongSeed = blindReviewAudit({ ...ev, seed: 'other-seed',
    rubric: DIMS, minJudges: 2 });
  assert.equal(wrongSeed.pass, false);
  // 负对照: 锁分后改提交分数, 锁分哈希对不上
  const tampered = structuredClone(ev);
  tampered.submissions[0].scores.hook = 1;
  assert.equal(blindReviewAudit({ ...tampered, rubric: DIMS,
    minJudges: 2 }).pass, false);
});

test('盲评进最终验收: 缺证据封顶 PARTIAL, 揭盲后改分 FAIL', () => {
  const a = build();
  delete a.results.blindEvidence;
  const capped = audit(a.plan, a.results);
  assert.equal(capped.verdict, 'PARTIAL');
  assert.ok(capped.warnings.some(s => s.includes('blindEvidence')));
  // 揭盲后把入账分改高: 与锁分提交逐评审对账抓出
  const b = build();
  b.results.cases[0].arms.skillFirst.reviews[0].scores.hook = 5;
  const rb = audit(b.plan, b.results);
  assert.equal(rb.verdict, 'FAIL');
  assert.ok(rb.issues.some(s => s.includes('揭盲后改分')));
  // 盲评证据本身审计不过 (提交被改且锁分未更新) 同样 FAIL
  const c = build();
  c.results.blindEvidence.submissions[0].scores.hook = 1;
  const rc = audit(c.plan, c.results);
  assert.equal(rc.verdict, 'FAIL');
  assert.ok(rc.issues.some(s => s.includes('盲评包审计')));
});
