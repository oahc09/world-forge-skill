import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sha256Hex, canonicalJson, canTransition, stateHistoryAudit,
  manifestAudit, planHashOf, planHashAudit, exclusionOverlapAudit,
  nearDuplicateAudit, leakageScan, seedCommitment, seedCommitmentAudit,
  sealedFoldSplit, frozenSetAudit, exclusionCommitmentOf,
  exclusionCommitmentAudit }
  from '../adapters/threejs/detail/eval-freeze.js';

const H = s => sha256Hex(s);
const item = (id, stratum = 'scene', extra = {}) => ({
  id, promptHash: H('prompt-' + id), stratum, family: 'fam-' + id,
  constraints: { externalAssets: false }, state: 'sealed',
  history: ['sealed'], shingles: [H('sh-' + id)], ...extra });
const plan = (items, extra = {}) => ({
  items, quotas: { scene: items.length },
  rubric: { dims: ['hook', 'composition', 'light', 'material', 'motion'] },
  thresholds: { firstDraftWinRate: 0.9 },
  budget: { caps: { skillFirst: { rounds: 3 } } }, ...extra });

test('sha256: 已知向量钉死, 规范 JSON 键序无关', () => {
  assert.equal(H(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(H('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(canonicalJson({ b: 1, a: { d: 2, c: 3 } }),
    canonicalJson({ a: { c: 3, d: 2 }, b: 1 }));
});

test('状态流转: 单向合法链过, 回头/跳级/终态外出全拦', () => {
  assert.equal(canTransition('sealed', 'revealed'), true);
  assert.equal(canTransition('revealed', 'sealed'), false);
  assert.equal(canTransition('sealed', 'consumed'), false);
  assert.equal(canTransition('retired', 'sealed'), false);
  assert.equal(stateHistoryAudit({ id: 'q', state: 'consumed',
    history: ['sealed', 'revealed', 'consumed'] }).pass, true);
  // 负对照: 揭过又塞回 sealed 装没见过
  assert.equal(stateHistoryAudit({ id: 'q', state: 'sealed',
    history: ['sealed', 'revealed', 'sealed'] }).pass, false);
  const noHist = stateHistoryAudit({ id: 'q', state: 'sealed' });
  assert.equal(noHist.pass, true); assert.equal(noHist.verified, false);
});

test('清单: 正常过; 题面进包/重号/配额漂移/题数缩水全拦', () => {
  const items = [item('q1'), item('q2')];
  assert.equal(manifestAudit(plan(items)).pass, true);
  assert.equal(manifestAudit(plan([item('q1', 'scene',
    { prompt: '题面本体' }), item('q2')])).pass, false);
  assert.equal(manifestAudit(plan([item('q1'), item('q1')])).pass, false);
  assert.equal(manifestAudit({ ...plan(items),
    quotas: { scene: 3 } }).pass, false);
  assert.equal(manifestAudit(plan(items),
    { targetTotal: 100 }).pass, false);
  assert.equal(manifestAudit(plan([item('q1', 'scene',
    { constraints: undefined })])).pass, false);
});

test('planHash: 改阈值/换题必变, 只改 state 不变; 无承诺判负', () => {
  const p = plan([item('q1'), item('q2')]);
  const h = planHashOf(p);
  assert.equal(planHashAudit(p, h).pass, true);
  const lowered = { ...p, thresholds: { firstDraftWinRate: 0.5 } };
  assert.equal(planHashAudit(lowered, h).pass, false);
  const swapped = plan([item('q1'), item('qX')]);
  assert.equal(planHashAudit(swapped, h).pass, false);
  const revealed = plan([item('q1', 'scene',
    { state: 'revealed', history: ['sealed', 'revealed'] }), item('q2')]);
  assert.equal(planHashOf(revealed), h);
  assert.equal(planHashAudit(p, null).pass, false);
});

test('排除清单: 重叠判污染只报题号, 没给清单判未查', () => {
  const items = [item('q1'), item('q2')];
  assert.equal(exclusionOverlapAudit(items, [H('old')]).pass, true);
  const bad = exclusionOverlapAudit(items, [items[0].promptHash]);
  assert.equal(bad.pass, false);
  assert.deepEqual(bad.contaminated, ['q1']);
  assert.equal(exclusionOverlapAudit(items, null).pass, false);
  assert.equal(exclusionOverlapAudit(items, ['not-a-hash']).pass, false);
});

test('近重复: 同族/指纹高相似标记, 无指纹判未查清', () => {
  const a = item('q1'), b = item('q2', 'scene', { family: a.family });
  assert.equal(nearDuplicateAudit([a, b]).pass, false);
  const sh = [H('s1'), H('s2'), H('s3'), H('s4')];
  const c = item('q3', 'scene', { shingles: sh });
  const d = item('q4', 'scene', { shingles: sh });
  const dup = nearDuplicateAudit([c, d]);
  assert.equal(dup.pass, false);
  assert.equal(dup.pairs[0].similarity, 1);
  assert.equal(nearDuplicateAudit([item('q5', 'scene',
    { shingles: undefined })]).pass, false);
  assert.equal(nearDuplicateAudit([item('q6'), item('q7')]).pass, true);
});

test('泄漏扫描: 逐字/分片命中只报题号不回显题面, 干净语料过', () => {
  const prompts = [{ id: 'q1',
    text: 'a lighthouse on a cliff at dawn with waves' }];
  const clean = leakageScan(prompts,
    [{ path: 'spec/x.md', text: 'generic rendering notes' }]);
  assert.equal(clean.pass, true);
  const leaked = leakageScan(prompts, [{ path: 'spec/y.md',
    text: 'example: A Lighthouse On A Cliff At Dawn With Waves!' }]);
  assert.equal(leaked.pass, false);
  assert.deepEqual(leaked.hits.map(h => h.id), ['q1']);
  assert.ok(!JSON.stringify(leaked).includes('lighthouse'));
  assert.equal(leakageScan(null, []).pass, false);
  assert.equal(leakageScan([{ id: 'q2', text: 'cat' }], []).pass, false);
});

test('种子承诺与密封折: 揭错种子拦, 分层轮转均衡且可复现', () => {
  const c = seedCommitment('seed-42');
  assert.equal(seedCommitmentAudit('seed-42', c).pass, true);
  assert.equal(seedCommitmentAudit('seed-43', c).pass, false);
  const items = Array.from({ length: 20 }, (_, i) =>
    item('q' + i, i < 10 ? 'scene' : 'object'));
  const a = sealedFoldSplit(items, { folds: 5, seed: 'seed-42' });
  const b = sealedFoldSplit(items, { folds: 5, seed: 'seed-42' });
  assert.deepEqual(a.folds, b.folds);
  assert.deepEqual(a.sizes, [4, 4, 4, 4, 4]);
  const withDead = sealedFoldSplit(
    [...items, item('qx', 'scene', { state: 'contaminated',
      history: ['sealed', 'contaminated'] })],
    { folds: 5, seed: 's' });
  assert.deepEqual(withDead.excluded, ['qx']);
});

test('总门: 全齐 PASS, 缺排除清单 FAIL (fail-closed)', () => {
  const p = plan([item('q1'), item('q2')]);
  p.planHash = planHashOf(p);
  assert.equal(frozenSetAudit(p,
    { exclusionHashes: [H('old')] }).verdict, 'PASS');
  assert.equal(frozenSetAudit(p, {}).verdict, 'FAIL');
  const tampered = { ...p, thresholds: { firstDraftWinRate: 0.1 } };
  assert.equal(frozenSetAudit(tampered,
    { exclusionHashes: [] }).verdict, 'FAIL');
});

test('排除清单承诺: 进 planHash, 旧 plan 哈希不变, 对账抓冒充', () => {
  const p = plan([item('q1'), item('q2')]);
  const legacyHash = planHashOf(p);
  const committed = { ...p,
    exclusionCommitment: exclusionCommitmentOf([H('dev-1'), H('dev-2')]) };
  // 承诺进总哈希: 换承诺必改 planHash; 排序无关
  assert.notEqual(planHashOf(committed), legacyHash);
  assert.equal(exclusionCommitmentOf([H('dev-2'), H('dev-1')]),
    committed.exclusionCommitment);
  assert.equal(exclusionCommitmentAudit(committed,
    [H('dev-2'), H('dev-1')]).pass, true);
  // 空清单冒充 / 未给清单 / 旧 plan 在最终验收口径下全不过
  assert.equal(exclusionCommitmentAudit(committed, []).pass, false);
  assert.equal(exclusionCommitmentAudit(committed, null).pass, false);
  assert.equal(exclusionCommitmentAudit(p, [],
    { requireCommitment: true }).pass, false);
  // frozenSetAudit: 带承诺的 plan 清单对不上判 FAIL;
  // requireExclusionCommitment 时旧 plan 无承诺也 FAIL
  committed.planHash = planHashOf(committed);
  assert.equal(frozenSetAudit(committed,
    { exclusionHashes: [H('dev-1'), H('dev-2')] }).verdict, 'PASS');
  assert.equal(frozenSetAudit(committed,
    { exclusionHashes: [] }).verdict, 'FAIL');
  p.planHash = legacyHash;
  assert.equal(frozenSetAudit(p, { exclusionHashes: [],
    requireExclusionCommitment: true }).verdict, 'FAIL');
});
