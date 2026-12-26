import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rulesAudit, effortRoute, contextBudgetAudit, cachePrefixAudit,
  watchQaAudit, persistentRunAudit, steerAudit, briefAudit }
  from '../adapters/threejs/detail/astra-studio.js';

test('规则审计三分类: 约定KEEP/宽泛风格TEST/重复默认CUT/安全单列', () => {
  const v = rulesAudit([
    { id: 'arch', kind: 'convention' }, { id: 'fmt', kind: 'parsed-format' },
    { id: 'pretty', kind: 'broad-style' }, { id: 'obvious', kind: 'repeats-default' },
    { id: 'no-delete', kind: 'security' }]);
  assert.equal(v.pass, true);
  assert.deepEqual(v.table, { keep: ['arch', 'fmt'], test: ['pretty'], cut: ['obvious'], security: ['no-delete'] });
});
test('规则审计负对照: 新规则无失败证据FAIL, 未批准落盘FAIL', () => {
  assert.equal(rulesAudit([{ id: 'x', kind: 'new' }]).pass, false);
  assert.equal(rulesAudit([{ id: 'x', kind: 'new', failureEvidence: 'case-7 翻车' }]).pass, true);
  assert.equal(rulesAudit([{ id: 'a', kind: 'convention' }], { applyChanges: true }).pass, false);
  assert.equal(rulesAudit([{ id: 'a', kind: 'convention' }], { applyChanges: true, approved: true }).pass, true);
});
test('档位路由: 计划high/构建medium/错价高才max/persistent互斥', () => {
  assert.equal(effortRoute({ phase: 'plan' }).route, 'high');
  assert.equal(effortRoute({ phase: 'build' }).route, 'medium');
  assert.equal(effortRoute({ phase: 'build', errorCost: 'high' }).route, 'max');
  assert.equal(effortRoute({ phase: 'quick' }).route, 'low');
  assert.equal(effortRoute({ phase: 'long-run', persistent: true, effort: 'medium' }).pass, false);
  assert.equal(effortRoute({ phase: 'nope' }).pass, false);
});
test('上下文悬崖: 越线无交接FAIL, 有交接PASS, 喂整仓FAIL', () => {
  assert.equal(contextBudgetAudit({ inputTokens: 273000, cliff: 272000 }).pass, false);
  assert.equal(contextBudgetAudit({ inputTokens: 273000, cliff: 272000, handoffFile: 'STATE.md' }).pass, true);
  assert.equal(contextBudgetAudit({ inputTokens: 100000, cliff: 272000, scopedFiles: ['whole-repo'] }).pass, false);
  assert.equal(contextBudgetAudit({ inputTokens: 100000, cliff: 272000, scopedFiles: ['a.js'] }).pass, true);
});
test('缓存前缀: 冻结在前PASS, 易变在前或冻结含时间戳FAIL', () => {
  assert.equal(cachePrefixAudit([{ name: 'rules', frozen: true }, { name: 'turn', frozen: false }]).pass, true);
  assert.equal(cachePrefixAudit([{ name: 'turn', frozen: false }, { name: 'rules', frozen: true }]).pass, false);
  assert.equal(cachePrefixAudit([{ name: 'rules', frozen: true, volatileContent: true }]).pass, false);
});
const qa = { watchedFull: true, withSound: true,
  checks: { motion: 1, contact: 1, audioSync: 1, textReadable: 1, edges: 1 },
  issuesFound: [], secondWatchClean: true };
test('看片QA: 五查齐+第二遍干净才可停', () => {
  const v = watchQaAudit(qa); assert.equal(v.pass, true); assert.equal(v.canStop, true);
  assert.equal(watchQaAudit({ ...qa, secondWatchClean: null }).canStop, false);
  assert.equal(watchQaAudit({ ...qa, watchedFull: false }).pass, false);
  assert.equal(watchQaAudit({ ...qa, checks: { motion: 1 } }).pass, false);
  assert.equal(watchQaAudit({ ...qa, issuesFound: [{ what: 'jitter' }] }).pass, false);
  assert.equal(watchQaAudit({ ...qa, issuesFound: [{ what: 'jitter', atSeconds: 3.2 }] }).pass, true);
});
test('persistent准入: 四条件齐PASS, done不可测FAIL', () => {
  const ok = { measurableDone: true, budgetSet: true, spendAlert: true, isolated: true,
    approaches: 2, loserLogged: true, impossibleHandling: 'stop-and-report' };
  assert.equal(persistentRunAudit(ok).pass, true);
  assert.equal(persistentRunAudit({ ...ok, measurableDone: false }).pass, false);
  assert.equal(persistentRunAudit({ ...ok, approaches: 1 }).pass, false);
  assert.equal(persistentRunAudit({ ...ok, impossibleHandling: 'ship-smaller' }).pass, false);
});
test('转向不重启: 保目标截止只查受影响PASS, 改目标FAIL', () => {
  assert.equal(steerAudit({ goalKept: true, deadlineKept: true, recheckScope: 'affected-only' }).pass, true);
  assert.equal(steerAudit({ goalKept: false, deadlineKept: true, recheckScope: 'affected-only' }).pass, false);
});
test('brief七问: 齐PASS, 缺fallbackFAIL', () => {
  const b = { outcome: '20s MP4', audience: 'devs on X', feeling: 'clear sharp playful',
    limits: 'code only', doneCheck: 'second watch clean', timeBudget: 60, fallback: 'ship best + list gaps' };
  assert.equal(briefAudit(b).pass, true);
  const { fallback, ...rest } = b;
  assert.equal(briefAudit(rest).pass, false);
});

// 边界单测 (变异存活修复): 预警带 0.9 贴门, 0.9 改大 3 倍必须测出。
test('上下文悬崖预警带边界: 0.9 过 / 0.91 无交接不过 / 1.0 不过', () => {
  assert.equal(contextBudgetAudit({ inputTokens: 900, cliff: 1000 }).pass, true);
  assert.equal(contextBudgetAudit({ inputTokens: 910, cliff: 1000 }).pass, false);
  assert.equal(contextBudgetAudit({ inputTokens: 910, cliff: 1000, handoffFile: 'STATE.md' }).pass, true);
  assert.equal(contextBudgetAudit({ inputTokens: 1000, cliff: 1000 }).pass, false);
  assert.equal(contextBudgetAudit({ inputTokens: 1001, cliff: 1000 }).pass, false);
});
