import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeOptions, capabilityFlags, estimateLoad, validateVfxSpec,
  minimalSnippet, createLifecycle, createWeaponTrailSampler,
  planCompaction, createSharedCache, impactBeatState,
  createImpactTrigger, maskEligibility,
} from '../adapters/threejs/systems/vfx-contract.js';

const schema = {
  size: { type: 'number', min: 0.25, max: 2, default: 1, meaning: 'scale' },
  count: { type: 'integer', min: 1, max: 64, default: 8 },
  color: { type: 'color', default: '#ff8800' },
  quality: { type: 'enum', values: ['low', 'medium', 'high'], default: 'medium' },
  glow: { type: 'boolean', default: true },
};

test('normalizeOptions defaults + clamp + issues', () => {
  const a = normalizeOptions(schema, {});
  assert.deepEqual(a.values, { size: 1, count: 8, color: '#ff8800', quality: 'medium', glow: true });
  assert.equal(a.issues.length, 0);
  const b = normalizeOptions(schema, { size: 99, count: 3.6, color: 'red', quality: 'ultra', bogus: 1 });
  assert.equal(b.values.size, 2);
  assert.equal(b.values.count, 4);
  assert.equal(b.values.color, '#ff8800');
  assert.equal(b.values.quality, 'medium');
  assert.deepEqual(b.issues.map(i => i.kind).sort(),
    ['clamped', 'color', 'enum', 'unknown-key']);
  const c = normalizeOptions(schema, { size: NaN, glow: 'yes' });
  assert.equal(c.values.size, 1); assert.equal(c.values.glow, true);
});

test('capabilityFlags from methods', () => {
  const f = capabilityFlags({ methods: ['attachWeapon', 'render', 'seek'],
    requiredRenderHook: true });
  assert.equal(f.attachWeapon, true); assert.equal(f.renderHook, true);
  assert.equal(f.sceneObject, true); assert.equal(f.prepare, false);
  assert.equal(capabilityFlags({ integrationType: 'postprocess' }).postprocess, true);
});

test('estimateLoad honest status', () => {
  assert.equal(estimateLoad({}).level, 'unassessed');
  assert.equal(estimateLoad({}).status, 'unassessed');
  const est = estimateLoad({ drawCalls: 4, particles: 500, fillRatio: 0.1, rtPasses: 0 });
  assert.equal(est.level, 'low'); assert.equal(est.status, 'estimated');
  const hi = estimateLoad({ drawCalls: 60, particles: 200000, fillRatio: 0.9, rtPasses: 3 });
  assert.equal(hi.level, 'high');
  const meas = estimateLoad({ measuredMs: 0.3, drawCalls: 999 });
  assert.equal(meas.status, 'measured'); assert.equal(meas.level, 'low');
});

test('validateVfxSpec catches ghost/hidden/drift', () => {
  const good = { id: 'x', parameters: { size: { min: 0, max: 2, default: 1 } },
    defaultOptions: { size: 1 }, methods: ['render'], requiredRenderHook: true,
    load: { level: 'low', status: 'estimated' } };
  assert.equal(validateVfxSpec(good).ok, true);
  const bad = { id: 'y', parameters: { size: { min: 2, max: 1, default: 5 }, speed: {} },
    defaultOptions: { size: 1, seed: 3 }, methods: [], hasAttachWeapon: true,
    load: { level: 'low' } };
  const kinds = validateVfxSpec(bad).issues.map(i => i.kind);
  for (const k of ['ghost-parameter', 'hidden-option', 'inverted-range',
    'default-out-of-range', 'capability-drift', 'load-status-missing'])
    assert.ok(kinds.includes(k), k);
});

test('minimalSnippet wires by capability', () => {
  const s = minimalSnippet({ id: 'fog', methods: ['prepare', 'render'], requiredRenderHook: true });
  assert.match(s, /fx\.prepare\(renderer\)/);
  assert.match(s, /fx\.render\(renderer, scene, camera\)/);
  assert.match(s, /fx\.dispose\(\)/);
  const w = minimalSnippet({ id: 'smear', methods: ['attachWeapon'] });
  assert.match(w, /attachWeapon/);
  assert.match(w, /renderer\.render/);
});

test('lifecycle one-shot / continuous / hit / stop', () => {
  const a = createLifecycle({ duration: 1 });
  assert.equal(a.update(0.5).finished, false);
  assert.equal(a.update(0.6).finished, true);
  a.reset(); assert.equal(a.state.elapsed, 0);
  assert.equal(a.seek(0.25).progress, 0.25);
  const c = createLifecycle({ duration: 1, playback: 'continuous', tail: 0.3 });
  c.update(10); assert.equal(c.state.finished, false);
  c.stop(); assert.equal(c.update(0.31).finished, true);
  const h = createLifecycle({ duration: 5, hitEnd: 0.8 });
  h.update(0.5); h.hit();
  assert.equal(h.state.phase, 'hit');
  assert.equal(h.update(0.31).finished, true);
});

test('weapon trail sampler ribbon + teleport guard + capacity', () => {
  const s = createWeaponTrailSampler({ capacity: 4, lifetime: 0.2, coverage: 0.5 });
  s.push(0, [0, 0, 0], [0, 2, 0]);
  s.push(0.05, [1, 0, 0], [1, 2, 0]);
  const r = s.ribbon(0.05);
  assert.equal(r.count, 2);
  assert.equal(r.positions.length, 12);
  // inner = lerp(tip, base, 0.5) -> y=1 for first sample
  assert.equal(r.positions[1], 1);
  assert.ok(r.alphas[0] < r.alphas[2]); // older fainter
  // teleport: jump > 3x blade clears history
  s.push(0.1, [100, 0, 0], [100, 2, 0]);
  assert.equal(s.count, 1);
  // dt gap clears
  s.push(1.0, [100, 0, 0], [100, 2, 0]);
  assert.equal(s.count, 1);
  // capacity eviction
  for (let i = 1; i <= 6; i++) s.push(1.0 + i * 0.02, [100 + i * 0.1, 0, 0], [100 + i * 0.1, 2, 0]);
  assert.equal(s.count, 4);
  // expiry
  assert.equal(s.ribbon(10).count, 0);
  assert.equal(s.push(NaN, [0, 0, 0], [0, 1, 0]), false);
});

test('planCompaction order/ranges/saved', () => {
  const p = planCompaction([true, true, false, true, false, false, true]);
  assert.deepEqual(p.order, [0, 1, 3, 6]);
  assert.deepEqual(p.sourceRanges, [[0, 2], [3, 1], [6, 1]]);
  assert.ok(Math.abs(p.savedRatio - 3 / 7) < 1e-9);
  assert.equal(planCompaction([]).count, 0);
});

test('shared cache refcount', () => {
  let made = 0, disposed = 0;
  const cache = createSharedCache(() => ({ n: ++made }), () => disposed++);
  const a = cache.acquire('geo'), b = cache.acquire('geo');
  assert.equal(a, b); assert.equal(made, 1); assert.equal(cache.refCount('geo'), 2);
  assert.equal(cache.clearIfUnused(), false);
  cache.release('geo'); assert.equal(disposed, 0);
  cache.release('geo'); assert.equal(disposed, 1);
  assert.equal(cache.release('geo'), false);
  assert.equal(cache.clearIfUnused(), true);
});

test('impact beats + trigger idle-only', () => {
  const beats = [{ name: 'silhouette', dur: 0.05 }, { name: 'burst', dur: 0.1 },
    { name: 'release', dur: 0.2 }];
  assert.equal(impactBeatState(beats, 0.02).name, 'silhouette');
  assert.equal(impactBeatState(beats, 0.1).name, 'burst');
  assert.equal(impactBeatState(beats, 0.35).done, true);
  assert.equal(impactBeatState(beats, -1).done, true);
  const tr = createImpactTrigger(beats);
  assert.equal(tr.trigger(), true);
  assert.equal(tr.trigger(), false); // active, no queue
  tr.update(0.4);
  assert.equal(tr.active, false);
  assert.equal(tr.trigger(), true);
});

test('maskEligibility', () => {
  assert.equal(maskEligibility({ type: 'Mesh', materialType: 'MeshStandardMaterial' }).ok, true);
  assert.equal(maskEligibility({ type: 'SkinnedMesh' }).ok, true);
  assert.equal(maskEligibility({ materialType: 'ShaderMaterial' }).ok, false);
  assert.equal(maskEligibility({ displacement: true }).reason, 'displacement');
  assert.equal(maskEligibility({ type: 'Sprite' }).ok, false);
});
