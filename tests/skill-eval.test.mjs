import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usageAudit, overlapAudit, contextBudgetAudit, liftAccount,
  transferAudit, evalDatasetAudit, catalogSnapshotAudit }
  from '../adapters/threejs/detail/skill-eval.js';

test('接入审计区分示例、工具和仅测试，处理环和共享依赖', () => {
  const {rows, ...totals} = usageAudit(['a','b','c','d'], new Map([
    ['entry',['a']], ['a',['b']], ['b',['a']], ['cli',['b']], ['suite',['c']]
  ]), {examples:['entry'], tools:['cli'], tests:['suite']});
  assert.deepEqual(totals, {total:4, example:2, tool:2, both:2, testsOnly:1, unreached:1});
  assert.equal(rows[2].id, 'c');
});

test('transfer: 冻结原题组，超时保留分母，漏题与改名重用拒算', () => {
  const plan = { history: [{ id: 'old', family: 'used' }],
    heldOut: [{ id: 'a', family: 'one' }, { id: 'b', family: 'two' }] };
  const rows = [{ id: 'b', status: 'timeout', baseline: 4 },
    { id: 'a', status: 'scored', reuse: 'parameters', baseline: 3, candidate: 4 }];
  const r = transferAudit(plan, rows);
  assert.equal(r.reuseRate, 0.5);
  assert.deepEqual([r.paired.wins, r.paired.losses, r.paired.timeouts], [1, 1, 1]);
  assert.equal(transferAudit(plan, rows.slice(1)).ok, false);
  assert.equal(transferAudit(plan, [...rows, rows[1]]).ok, false);
  plan.heldOut[0].family = 'used';
  assert.equal(transferAudit(plan, rows).ok, false);
});

test('overlap: 同文余弦=1 被抓, 无关文不报, 孤儿被抓', () => {
  const same = '水面焦散泡沫岸线湿沙痕冲流波浪反射折射';
  const r = overlapAudit([
    { id: 'a', text: same, routed: true },
    { id: 'b', text: same, routed: true },
    { id: 'c', text: '齿轮轴承连杆拉丝精密机械公差模数', routed: false },
  ]);
  assert.equal(r.pairs.length, 1);
  assert.equal(r.pairs[0].cosine, 1);
  assert.deepEqual(r.orphans, ['c']);
  const routed = overlapAudit(
    [{ id: 'c', text: '齿轮轴承' }], { routedIds: ['c'] });
  assert.deepEqual(routed.orphans, []);
});

test('context budget: 72KB 入口对 64K 上限判降级点名, 12KB 判过', () => {
  const bad = contextBudgetAudit(72123, 0,
    [{ host: 'openclaw', limitBytes: 64000 }, { host: 'claude', limitBytes: 200000 }]);
  assert.equal(bad.pass, false);
  assert.deepEqual(bad.degraded, ['openclaw']);
  const ok = contextBudgetAudit(11975, 40000, { openclaw: 64000 });
  assert.equal(ok.pass, true);
  // 边界: 恰等上限不降级, 超 1 字节降级 (变异可测)
  assert.equal(contextBudgetAudit(64000, 0, { h: 64000 }).pass, true);
  assert.equal(contextBudgetAudit(64001, 0, { h: 64000 }).pass, false);
});

test('lift: 缺一臂 INCOMPLETE 不判平不进分母, 超时判失败不判缺口', () => {
  const r = liftAccount([
    { id: 'q1', withSkill: 4.0, withoutSkill: 3.0 },
    { id: 'q2', withSkill: 2.5, withoutSkill: 3.0 },
    { id: 'q3', withSkill: 3.0, withoutSkill: 3.0 },
    { id: 'q4', withSkill: 4.5 },
    { id: 'q5', status: 'timeout' },
  ]);
  assert.deepEqual([r.wins, r.losses, r.ties, r.timeouts], [1, 2, 1, 1]);
  assert.deepEqual(r.incomplete, ['q4']);
  assert.equal(r.complete, 3);
  assert.equal(r.meanDelta, 0.167);
  assert.equal(r.pass, false);
  const clean = liftAccount([{ id: 'q1', withSkill: 4, withoutSkill: 3 }]);
  assert.equal(clean.pass, true);
  assert.equal(clean.meanDelta, 1);
});

test('eval dataset: 缺判据/缺逐字 prompt/无 held-out 整集拒绝', () => {
  const good = [
    { id: 'a', promptVerbatim: '做一个黄昏海滨', criteria: '五维盲评', heldOut: false },
    { id: 'b', promptVerbatim: '做一个夜市', criteria: '五维盲评', heldOut: true },
  ];
  assert.equal(evalDatasetAudit(good).usable, true);
  assert.equal(evalDatasetAudit(good.map(c => ({ ...c, criteria: '' }))).usable, false);
  assert.equal(evalDatasetAudit(good.map(c => ({ ...c, heldOut: false }))).usable, false);
  const noMark = good.map(({ heldOut, ...c }) => c);
  assert.equal(evalDatasetAudit(noMark).usable, false);
});

test('catalog snapshot: 无日期判 stale, 超 30 天判 stale, 齐全新鲜判过', () => {
  const head = '快照 2026-12-25, 计数口径=作者公开文本, 数字作者自述';
  assert.equal(catalogSnapshotAudit(head, '2026-12-25').stale, false);
  assert.equal(catalogSnapshotAudit(head, '2027-02-01').stale, true);
  assert.equal(catalogSnapshotAudit('289 菜', '2026-12-25').stale, true);
  assert.equal(catalogSnapshotAudit('快照 2026-12-25', '2026-12-25').stale, true);
});
