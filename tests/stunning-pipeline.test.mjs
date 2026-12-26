import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blindVerdict, pipelineAudit } from '../adapters/threejs/detail/stunning-pipeline.js';
const key = { '1':'A', '2':'B', '3':'A' };
test('blind3 真实盲选 1A2B3A = 3/3 流水线化', () => {
  const v = blindVerdict({ '1':'A', '2':'B', '3':'A' }, key);
  assert.equal(v.wins, 3); assert.equal(v.pipeline, true);
});
test('2/3 过门槛, 1/3 不过', () => {
  assert.equal(blindVerdict({'1':'A','2':'B','3':'B'}, key).pipeline, true);
  assert.equal(blindVerdict({'1':'A','2':'A','3':'B'}, key).pipeline, false);
});
test('缺选/坏边抛错不凑数', () => {
  assert.throws(() => blindVerdict({'1':'A'}, key));
  assert.throws(() => blindVerdict({'1':'C','2':'B','3':'A'}, key));
});
test('样本<3 不流水线化', () => {
  assert.equal(blindVerdict({'1':'A','2':'B'}, {'1':'A','2':'B'}).pipeline, false);
});
test('流水线五件齐全才 PASS, 缺件点名', () => {
  const full = { reference:1, assets:1, lockedControl:1, blindSealed:1, recipeWriteback:1 };
  assert.equal(pipelineAudit(full).pass, true);
  const r = pipelineAudit({ ...full, assets:0 });
  assert.equal(r.pass, false); assert.match(r.missing.join(), /许可/);
});
