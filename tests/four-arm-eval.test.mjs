import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sha256Hex, planHashOf } from '../adapters/threejs/detail/eval-freeze.js';
import { wilsonInterval, budgetEqualityAudit, mechanismReuseAudit,
  fourArmAudit, SUGGESTED_TARGETS }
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
    family: 'f' + i, constraints: {}, state: 'sealed' }));
  const plan = { items, quotas: { scene: n }, rubric: { dims: DIMS },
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
  }, original: { status: 'scored', reviews: reviews(i < reach ? 4.6 : 4.9) } }));
  const results = { cases,
    flips: Array.from({ length: 10 }, (_, i) => ({ id: 'q' + i,
      winnerFirst: 'A', winnerSwapped: 'A' })),
    mechanismInstances: Array.from({ length: 100 }, (_, i) => ({
      mechanismId: 'mech', caseId: 'q' + i,
      mode: i < reuseDirect ? 'direct' : 'code-change',
      fileHash: H('mech-file') })),
    mechanismRegistry: { mech: H('mech-file') } };
  return { plan, results };
}

test('Wilson: 90/100 区间下限明显低于点估计, 非法输入 null', () => {
  const w = wilsonInterval(90, 100);
  assert.ok(w.lower > 0.8 && w.lower < 0.85, JSON.stringify(w));
  assert.ok(w.upper > 0.94 && w.upper <= 1);
  assert.equal(wilsonInterval(101, 100), null);
  assert.equal(wilsonInterval(0, 0), null);
});

test('全达标账 PASS: 分子分母与区间齐全', () => {
  const { plan, results } = build();
  const r = fourArmAudit(plan, results);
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
  assert.equal(fourArmAudit(a.plan, a.results)
    .metrics.firstDraftWinRate.meetsTarget, true);
  const b = build({ firstWins: 89 });
  const rb = fourArmAudit(b.plan, b.results);
  assert.equal(rb.metrics.firstDraftWinRate.meetsTarget, false);
  assert.equal(rb.verdict, 'FAIL');
  const c = build({ optWins: 84 });
  assert.equal(fourArmAudit(c.plan, c.results)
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
  const r = fourArmAudit(plan, results);
  assert.equal(r.metrics.firstDraftWinRate.numerator, 97);
  assert.equal(r.metrics.firstDraftWinRate.denominator, 100);
  assert.equal(r.metrics.firstDraftWinRate.ties, 1);
  assert.ok(r.metrics.severeRegressionRate.numerator >= 1);
});

test('事后改阈值: planHash 不匹配整轮判负', () => {
  const { plan, results } = build({ firstWins: 50 });
  plan.thresholds = { ...plan.thresholds, firstDraftWinRate: 0.4 };
  const r = fourArmAudit(plan, results);
  assert.equal(r.verdict, 'FAIL');
  assert.ok(r.issues.some(s => s.includes('planHash')));
});

test('预算不等额/超支、父哈希链断、单评审封顶全拦', () => {
  const a = build();
  a.plan.budget.caps.bareOptimized = { ...CAPS, tokens: 50000 };
  a.plan.planHash = planHashOf(a.plan);
  assert.equal(budgetEqualityAudit(a.plan, a.results.cases).pass, false);
  assert.equal(fourArmAudit(a.plan, a.results).verdict, 'FAIL');

  const b = build();
  b.results.cases[0].arms.skillOptimized.parentHash = H('someone-else');
  const rb = fourArmAudit(b.plan, b.results);
  assert.equal(rb.verdict, 'FAIL');
  assert.ok(rb.issues.some(s => s.includes('哈希链断')));

  const c = build();
  for (const row of c.results.cases)
    row.arms.skillFirst.reviews = row.arms.skillFirst.reviews.slice(0, 1);
  const rc = fourArmAudit(c.plan, c.results);
  assert.equal(rc.verdict, 'FAIL');
  assert.ok(rc.issues.some(s => s.includes('封顶')));
});

test('原始分纪律: 汇总分冒充/缺维/非盲判不可评', () => {
  const { plan, results } = build();
  results.cases[0].arms.skillFirst.reviews =
    [{ judgeId: 'j1', blinded: true, scores: { hook: 5 } },
     { judgeId: 'j2', blinded: false,
       scores: Object.fromEntries(DIMS.map(d => [d, 5])) }];
  const r = fourArmAudit(plan, results);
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
  assert.equal(fourArmAudit(a.plan, a.results).verdict, 'PARTIAL');
  const b = build();
  b.plan.thresholds = { ...b.plan.thresholds, firstDraftWinRate: 0.5 };
  b.plan.planHash = planHashOf(b.plan);
  const rb = fourArmAudit(b.plan, b.results);
  assert.ok(rb.warnings.some(s => s.includes('低于建议目标')));
});
