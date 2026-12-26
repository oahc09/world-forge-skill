import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tierFeasibilityAudit, judgeIndependenceAudit, flipProbeAudit,
  pairedLiftStats, leakageAudit, antiGamingAudit, claimCeilingAudit }
  from '../adapters/threejs/detail/eval-parallel-gates.js';

test('tier: 没查过= BLOCKED, 全齐才 READY, 未跑封顶 PARTIAL', () => {
  assert.equal(tierFeasibilityAudit({}).tiers.tier3.status, 'BLOCKED');
  const ready = tierFeasibilityAudit({ embeddingProvider: true, chatProvider: true,
    agentProvider: true, sandbox: true, dataset: true, heldOutSplit: true,
    pairedArms: true, equalBudget: true });
  assert.equal(ready.pass, true);
  assert.match(tierFeasibilityAudit({ sandbox: false }).claimCeiling, /PARTIAL/);
});

test('judges: 作者/同session/单评审 FAIL, 同模型只警告', () => {
  const clean = judgeIndependenceAudit({ authorIds: ['a'], judges: [
    { id: 'j1', model: 'x', sessionId: 's1', blinded: true, orderSeed: 1 },
    { id: 'j2', model: 'y', sessionId: 's2', blinded: true, orderSeed: 2 }] });
  assert.equal(clean.pass, true);
  assert.equal(judgeIndependenceAudit({ authorIds: ['j1'], judges: [
    { id: 'j1', model: 'x', sessionId: 's1', blinded: true },
    { id: 'j2', model: 'y', sessionId: 's2', blinded: true }] }).pass, false);
  assert.equal(judgeIndependenceAudit({ judges: [
    { id: 'j1', model: 'x', sessionId: 's1', blinded: true }] }).pass, false);
});

test('flip: 一致胜率只认两序同选, 全翻转 FAIL 且胜率 null', () => {
  const ok = flipProbeAudit(Array.from({ length: 10 }, (_, i) => ({
    id: i, winnerFirst: i < 7 ? 'A' : 'B', winnerSwapped: i < 7 ? 'A' : 'B' })));
  assert.equal(ok.pass, true); assert.equal(ok.winRateA, 0.7);
  const bad = flipProbeAudit(Array.from({ length: 10 }, (_, i) => ({
    id: i, winnerFirst: 'A', winnerSwapped: 'B', firstSlotOfA: 'left' })));
  assert.equal(bad.pass, false); assert.equal(bad.winRateA, null);
});

test('stats: n<6 INDETERMINATE, n=10 全胜显著, 参半不显著', () => {
  assert.equal(pairedLiftStats([2, 2, 2]).verdict, 'INDETERMINATE');
  assert.equal(pairedLiftStats(Array(10).fill(0.5)).verdict, 'LIFT_SUPPORTED');
  assert.equal(pairedLiftStats([1,-1,1,-1,1,-1,1,-1,1,-0.9]).verdict, 'NOT_SIGNIFICANT');
});

test('leakage + anti-gaming: 泄漏/挑题/改阈值/预算不对等全拦, 干净放行', () => {
  assert.equal(leakageAudit({ generationRows: [{ id: 'q', criteria: 'x' }],
    heldOutIds: ['h'] }).pass, false);
  assert.equal(antiGamingAudit({ frozenDenominator: 10, reportedDenominator: 6 }).pass, false);
  assert.equal(antiGamingAudit({ budgetRatio: 2 }).pass, false);
  assert.equal(antiGamingAudit({ frozenDenominator: 10, reportedDenominator: 10,
    thresholdPredeclared: true, judgeCount: 2, budgetRatio: 1 }).pass, true);
});

test('ceiling: 仅 Tier3 未跑封顶 PARTIAL', () => {
  const r = claimCeilingAudit({ tier: { tiers: { tier3: { status: 'BLOCKED' } } },
    judges: { pass: true }, flip: { pass: true },
    stats: { verdict: 'LIFT_SUPPORTED' }, gaming: { pass: true } });
  assert.equal(r.level, 'PARTIAL');
});
test('默认钉死: maxFlipRate=0.25/minCoverage=0.5 (变异存活修复2026-12-26)', () => {
  const flip3 = [...Array(5)].map(() => ({ winnerFirst: 'A', winnerSwapped: 'A' }))
    .concat([...Array(3)].map(() => ({ winnerFirst: 'A', winnerSwapped: 'B' })));
  assert.equal(flipProbeAudit(flip3).pass, false, '翻转率0.375默认必须FAIL');
  const cov3 = [...Array(3)].map(() => ({ winnerFirst: 'A', winnerSwapped: 'A' }))
    .concat([...Array(5)].map(() => ({ winnerFirst: 'tie', winnerSwapped: 'tie' })));
  assert.equal(flipProbeAudit(cov3).pass, false, '覆盖率0.375默认必须FAIL');
});
