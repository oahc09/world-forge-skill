import { test } from 'node:test';
import assert from 'node:assert';
import { makeHandlePool, makeOnceCompletion, toleranceTree, postChainAudit, variantBudget, deriveLobes } from '../adapters/threejs/detail/filament-mastery3.js';

test('handle stale detected after release+reuse', () => {
  const p = makeHandlePool(); const a = p.alloc(); p.release(a);
  const b = p.alloc(); assert.equal(b.id, a.id); assert.notEqual(b.gen, a.gen);
  assert.throws(() => p.check(a), /stale/); assert.ok(p.check(b));
});
test('completion exactly once, canceled named', () => {
  const c = makeOnceCompletion(); assert.ok(c.settle('canceled')); assert.equal(c.settle('ok'), false); assert.equal(c.state, 'canceled');
});
test('tolerance tree: small diff pass, big fail, mask counted', () => {
  const a = new Uint8Array(1000).fill(100);
  assert.ok(toleranceTree(a, new Uint8Array(1000).fill(103)).pass);
  const b = new Uint8Array(1000).fill(200); assert.equal(toleranceTree(a, b).pass, false);
  const m = new Uint8Array(1000).fill(1); const r = toleranceTree(a, b, { mask: m });
  assert.ok(r.pass && r.masked === 1000);
});
test('post chain order', () => {
  assert.ok(postChainAudit(['shadow','ssao','color','taa','bloom','colorGrading','fxaa','upscale']).pass);
  assert.equal(postChainAudit(['color','ssao']).pass, false);
  assert.equal(postChainAudit(['colorGrading','taa']).pass, false);
});
test('variant budget multiplies axes', () => {
  const r = variantBudget({ variantBits: 5, platforms: 3, apis: 2, budget: 100 });
  assert.equal(r.total, 192); assert.equal(r.pass, false);
});
test('derive lobes only written fields', () => {
  assert.deepEqual(deriveLobes(['baseColor','roughness'], { baseColor:'diffuse', roughness:'specular', sheenColor:'sheen' }), ['diffuse','specular']);
  assert.throws(() => deriveLobes(['nope'], {}), /unknown/);
});
