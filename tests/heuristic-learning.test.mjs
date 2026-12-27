import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as h from '../adapters/threejs/detail/heuristic-learning.js';

test('候选分歧:全同决定探针无判别力', () => {
  assert.equal(h.candidateDivergenceAudit([['a', 'b'], ['a', 'c']]).pass, true);
  assert.equal(h.candidateDivergenceAudit([['a', 'b'], ['a', 'b']]).pass, false);
  assert.throws(() => h.candidateDivergenceAudit([['a']]));
  assert.throws(() => h.candidateDivergenceAudit([['a'], ['a', 'b']]));
});
test('调参两轮强制共同假设探针', () => {
  assert.equal(h.tuningStreakAudit(['probe', 'tune']).pass, true);
  assert.equal(h.tuningStreakAudit(['tune', 'tune']).pass, false);
  assert.equal(h.tuningStreakAudit(['tune', 'tune'], { assumptionProbePlanned: true }).pass, true);
  assert.equal(h.tuningStreakAudit(['tune', 'tune', 'structure']).streak, 0);
});
test('选择锦标赛隔离冻结留出', () => {
  const ok = { candidates: 4, isolated: true, frozenBeforeRank: true, holdoutReleasedAfterSelection: true, tieBreakPredeclared: true };
  assert.equal(h.selectionTournamentAudit(ok).pass, true);
  assert.equal(h.selectionTournamentAudit({ ...ok, holdoutReleasedAfterSelection: false }).pass, false);
  assert.equal(h.selectionTournamentAudit({ ...ok, isolated: false }).pass, false);
});
test('反馈带宽只许标量', () => {
  assert.equal(h.feedbackBandwidthAudit({ scalarFields: ['winRate'] }).pass, true);
  assert.equal(h.feedbackBandwidthAudit({ scalarFields: ['winRate'], leakedFields: ['opponentMoves'] }).pass, false);
  assert.equal(h.feedbackBandwidthAudit({}).pass, false);
});
test('四账改错必须入账', () => {
  const r = h.fixLedgerAudit({ fixed: 10, broken: 3, stillWrong: 5, stillRight: 82 });
  assert.equal(r.net, 7); assert.equal(r.pass, true);
  assert.equal(h.fixLedgerAudit({ fixed: 10, broken: 3, brokenReported: false }).pass, false);
  assert.throws(() => h.fixLedgerAudit({}));
});
test('协议敏感披露与扰动探针', () => {
  assert.equal(h.protocolSensitivityAudit({ tuningOverlapDisclosed: true }).pass, true);
  assert.equal(h.protocolSensitivityAudit({}).pass, false);
  assert.equal(h.protocolSensitivityAudit({ tuningOverlapDisclosed: true, claimRobust: true }).pass, false);
  assert.equal(h.protocolSensitivityAudit({ tuningOverlapDisclosed: true, claimRobust: true, perturbationProbeRun: true }).pass, true);
});
test('刷新最好后简化复测', () => {
  assert.equal(h.simplificationAudit({}).pass, true);
  assert.equal(h.simplificationAudit({ bestRefreshed: true }).pass, false);
  assert.equal(h.simplificationAudit({ bestRefreshed: true, deletionAttempted: true }).pass, false);
  assert.equal(h.simplificationAudit({ bestRefreshed: true, deletionAttempted: true, retested: true }).pass, true);
});
test('迁移规则三件套假说状态', () => {
  const ok = { trigger: '两轮调参无提升', check: '共同假设探针', boundary: '反馈便宜的域', status: 'hypothesis' };
  assert.equal(h.transferRuleAudit(ok).pass, true);
  assert.equal(h.transferRuleAudit({ ...ok, status: 'law' }).pass, false);
  assert.equal(h.transferRuleAudit({ ...ok, boundary: '' }).pass, false);
});
