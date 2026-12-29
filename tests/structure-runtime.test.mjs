import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateMultiScaleFeatures, distanceAdaptation,
  buildStructureGraph, repairTopology,
  resolveJunction, resolveJunctions, runStructurePipeline,
} from '../adapters/threejs/detail/structure-runtime.js';
import { topologyAudit, junctionAudit } from '../adapters/threejs/detail/generation-quality.js';

// ---------- 01 多尺度形体:分层生成 ----------
test('01 generates three parented layers within plan scale/amplitude bands', () => {
  const r = generateMultiScaleFeatures({ span: 2, seed: 'subj-1', layerBudget: { primary: 4, secondary: 16, micro: 64 } });
  assert.deepEqual(r.counts.emitted, { primary: 4, secondary: 16, micro: 64 });
  assert.equal(r.audit.pass, true, r.audit.issues.join(';'));
  const primaryIds = new Set(r.layers.primary.map(f => f.id));
  const secondaryIds = new Set(r.layers.secondary.map(f => f.id));
  for (const f of r.layers.primary) assert.equal(f.parentId, null);
  for (const f of r.layers.secondary) assert.ok(primaryIds.has(f.parentId), f.id);
  for (const f of r.layers.micro) assert.ok(secondaryIds.has(f.parentId), f.id);
  // 尺度逐层严格变小、振幅逐层衰减(与 multiScalePlan 层带对照)
  const maxScale = n => Math.max(...r.layers[n].map(f => f.scale));
  const maxAmp = n => Math.max(...r.layers[n].map(f => f.amplitude));
  assert.ok(maxScale('secondary') < Math.min(...r.layers.primary.map(f => f.scale)));
  assert.ok(maxScale('micro') < Math.min(...r.layers.secondary.map(f => f.scale)));
  assert.ok(maxAmp('micro') < maxAmp('secondary') && maxAmp('secondary') < maxAmp('primary'));
  for (const f of r.features) {
    assert.equal(f.position.length, 3);
    assert.ok(f.position.every(Number.isFinite) && f.scale > 0 && f.amplitude >= 0);
  }
});

test('01 same seed deep-equal, different seed differs', () => {
  const opts = { span: 3, seed: 42, layerBudget: { primary: 3, secondary: 9, micro: 27 } };
  assert.deepEqual(generateMultiScaleFeatures(opts), generateMultiScaleFeatures(opts));
  assert.notDeepEqual(
    generateMultiScaleFeatures(opts).features,
    generateMultiScaleFeatures({ ...opts, seed: 43 }).features);
});

test('01 far distance cuts micro density/amplitude, primary+secondary untouched', () => {
  const base = { span: 2, seed: 'dist', layerBudget: { primary: 4, secondary: 16, micro: 96 } };
  const near = generateMultiScaleFeatures({ ...base, viewDistance: 6 }); // = 参考距离 3*span
  const far = generateMultiScaleFeatures({ ...base, viewDistance: 24 }); // 4 倍参考距离
  assert.equal(near.counts.emitted.micro, 96);
  assert.equal(far.counts.emitted.micro, 24); // densityFactor = 6/24
  assert.deepEqual(far.layers.primary, near.layers.primary); // 主轮廓不漂移
  assert.deepEqual(far.layers.secondary, near.layers.secondary);
  // 远距微观是近距前缀子集:位置相同,振幅按 sqrt(1/4)=0.5 衰减
  for (let i = 0; i < far.layers.micro.length; i++) {
    assert.deepEqual(far.layers.micro[i].position, near.layers.micro[i].position);
    assert.ok(Math.abs(far.layers.micro[i].amplitude - near.layers.micro[i].amplitude * 0.5) < 1e-12);
  }
  assert.equal(far.audit.pass, true);
});

test('01 bypass: distanceAdapt=false keeps full micro budget at far distance', () => {
  const base = { span: 2, seed: 'dist', layerBudget: { primary: 4, secondary: 16, micro: 96 }, viewDistance: 24 };
  const on = generateMultiScaleFeatures(base);
  const off = generateMultiScaleFeatures({ ...base, distanceAdapt: false });
  assert.equal(off.counts.emitted.micro, 96);
  assert.ok(on.counts.emitted.micro < off.counts.emitted.micro);
  assert.ok(Math.max(...on.layers.micro.map(f => f.amplitude)) <
    Math.max(...off.layers.micro.map(f => f.amplitude)));
  const ad = distanceAdaptation({ span: 2, viewDistance: 3 });
  assert.equal(ad.densityFactor, 1); // 参考距离内不衰减
});

test('01 invalid input fails closed', () => {
  assert.throws(() => generateMultiScaleFeatures({ span: 0 }));
  assert.throws(() => generateMultiScaleFeatures({ span: 1, ratio: 100 }));
  assert.throws(() => generateMultiScaleFeatures({ layerBudget: { primary: 0, secondary: 1, micro: 1 } }));
  assert.throws(() => generateMultiScaleFeatures({ layerBudget: { primary: 1, secondary: 0, micro: 5 } }));
  assert.throws(() => generateMultiScaleFeatures({ layerBudget: { primary: 1.5 } }));
  assert.throws(() => generateMultiScaleFeatures({ layerBudget: { primary: 1, bogus: 2 } }));
  assert.throws(() => generateMultiScaleFeatures({ viewDistance: -1 }));
  assert.throws(() => generateMultiScaleFeatures({ center: [0, 0] }));
});

// ---------- 02 结构拓扑:建图 + 修正 ----------
const brokenGraph = () => ({
  nodes: [
    { id: 'ground', grounded: true, position: [0, 0, 0] },
    { id: 'trunk', position: [0, 1, 0] },
    { id: 'branchA', position: [1, 2, 0] },
    { id: 'leaf', position: [2, 2.5, 0] },
    { id: 'shell', position: [0, 1.2, 0] },
  ],
  edges: [
    { from: 'ground', to: 'trunk', type: 'support' },
    { from: 'trunk', to: 'branchA', type: 'support' },
    { from: 'branchA', to: 'leaf', type: 'connect' }, // 只连不托:悬空
    { from: 'branchA', to: 'leaf', type: 'branch', angleDeg: 175 }, // 分叉角越界
    { from: 'trunk', to: 'shell', type: 'support' },
    { from: 'shell', to: 'trunk', type: 'nest' },
    { from: 'trunk', to: 'shell', type: 'nest' }, // 嵌套环
  ],
});

test('02 repair fixes floating, nest cycle and branch angle; audit all green', () => {
  const input = brokenGraph();
  const r = repairTopology(input);
  assert.equal(r.audit.pass, true, r.audit.issues.join(';'));
  assert.equal(topologyAudit(r).pass, true);
  const kinds = r.repairLog.map(x => x.kind);
  assert.ok(kinds.includes('add-support'), kinds.join(','));
  assert.ok(kinds.includes('break-nest-cycle'), kinds.join(','));
  assert.ok(kinds.includes('clamp-branch-angle'), kinds.join(','));
  const branch = r.edges.find(e => e.type === 'branch');
  assert.equal(branch.angleDeg, 150);
  assert.ok(r.edges.some(e => e.type === 'support' && e.to === 'leaf'));
  assert.deepEqual(input, brokenGraph()); // 输入不被改动
});

test('02 bypass: repair=false leaves violations for audit to catch', () => {
  const r = repairTopology(brokenGraph(), { repair: false });
  assert.deepEqual(r.repairLog, []);
  assert.equal(r.audit.pass, false);
  assert.ok(r.audit.floating.includes('leaf'));
  assert.ok(r.audit.issues.some(s => s.includes('nesting cycle')));
  assert.ok(r.audit.issues.some(s => s.includes('angle 175')));
});

test('02 floating part snaps to support surface when groundY given', () => {
  const r = repairTopology({
    nodes: [
      { id: 'ground', grounded: true, position: [0, 0, 0] },
      { id: 'crate', position: [3, 0.4, 0], halfHeight: 0.25 },
    ],
    edges: [{ from: 'ground', to: 'crate', type: 'connect' }],
  }, { groundY: 0, snapRadius: 1 });
  assert.equal(r.audit.pass, true, r.audit.issues.join(';'));
  const crate = r.nodes.find(n => n.id === 'crate');
  assert.equal(crate.grounded, true);
  assert.equal(crate.position[1], 0.25); // 落到支撑面 + 半高
  assert.ok(r.repairLog.some(x => x.kind === 'snap-to-support-surface'));
});

test('02 synthetic support when no supporter within snapRadius; unrepairable is reported', () => {
  const graph = {
    nodes: [
      { id: 'ground', grounded: true, position: [0, 0, 0] },
      { id: 'far', position: [50, 5, 0] },
    ],
    edges: [{ from: 'ground', to: 'far', type: 'connect' }],
  };
  const r = repairTopology(graph, { snapRadius: 1 });
  assert.equal(r.audit.pass, true, r.audit.issues.join(';'));
  assert.ok(r.repairLog.some(x => x.kind === 'add-synthetic-support'));
  assert.ok(r.nodes.some(n => n.synthetic && n.grounded));
  const stuck = repairTopology(graph, { snapRadius: 1, allowSyntheticSupport: false });
  assert.equal(stuck.audit.pass, false); // 修不了明说,不静默放行
  assert.ok(stuck.repairLog.some(x => x.kind === 'unrepairable'));
});

test('02 disconnected component and missing ground root are repaired', () => {
  const disc = repairTopology({
    nodes: [
      { id: 'ground', grounded: true, position: [0, 0, 0] },
      { id: 'post', position: [0, 1, 0] },
      { id: 'orphan', grounded: true, position: [5, 0, 0] },
    ],
    edges: [{ from: 'ground', to: 'post', type: 'support' }],
  });
  assert.equal(disc.audit.pass, true, disc.audit.issues.join(';'));
  assert.ok(disc.repairLog.some(x => x.kind === 'connect-component'));
  const rootless = repairTopology({
    nodes: [{ id: 'a', position: [0, 1, 0] }, { id: 'b', position: [0, 2, 0] }],
    edges: [{ from: 'a', to: 'b', type: 'support' }],
  });
  assert.equal(rootless.audit.pass, true, rootless.audit.issues.join(';'));
  assert.ok(rootless.repairLog.some(x => x.kind === 'add-ground-root'));
});

test('02 structural bad input throws instead of being repaired away', () => {
  assert.throws(() => buildStructureGraph({ nodes: [{ id: 'a' }, { id: 'a' }], edges: [] }));
  assert.throws(() => repairTopology({
    nodes: [{ id: 'a', grounded: true }],
    edges: [{ from: 'a', to: 'ghost', type: 'support' }],
  }));
  assert.throws(() => repairTopology({
    nodes: [{ id: 'a', grounded: true }, { id: 'b' }],
    edges: [{ from: 'a', to: 'b', type: 'glue' }],
  }));
  assert.throws(() => repairTopology({ nodes: [], edges: [] }));
  assert.throws(() => repairTopology(brokenGraph(), { branchAngleRange: [150, 15] }));
});

// ---------- 03 几何交界:接触面 + 修正 ----------
const slab = { id: 'slab', min: [-1, -0.05, -1], max: [1, 0, 1] }; // 顶面 y=0
const blockAbove = gap => ({
  id: 'block', min: [-0.2, gap, -0.2], max: [0.2, gap + 0.4, 0.2],
});

test('03 floating part settles onto contact face with shallow embed', () => {
  const r = resolveJunction({ a: slab, b: blockAbove(0.05), wallThickness: 0.01, bevelRadius: 0.002 });
  assert.equal(r.audit.pass, true, r.audit.issues.join(';'));
  assert.equal(r.contact.axis, 'y');
  assert.ok(Math.abs(r.contact.area - 0.16) < 1e-9); // 0.4 x 0.4 接触面
  assert.ok(Math.abs(r.gap.before - 0.05) < 1e-9);
  assert.equal(r.gap.after, 0);
  assert.ok(Math.abs(r.embedDepth.after - 0.0025) < 1e-9); // 0.25 * 壁厚
  assert.ok(Math.abs(r.offset[1] - -0.0525) < 1e-9);
  assert.ok(Math.abs(r.corrected.b.min[1] - -0.0025) < 1e-9);
  assert.ok(r.repairLog.some(x => x.kind === 'settle-to-contact'));
});

test('03 through-wall penetration retreats to shallow embed band', () => {
  const r = resolveJunction({ a: slab, b: blockAbove(-0.009), wallThickness: 0.01, bevelRadius: 0.002 });
  assert.equal(r.audit.pass, true, r.audit.issues.join(';'));
  assert.ok(Math.abs(r.embedDepth.before - 0.009) < 1e-9);
  assert.ok(Math.abs(r.embedDepth.after - 0.0025) < 1e-9);
  assert.ok(r.offset[1] > 0); // 向上回退
  assert.ok(r.repairLog.some(x => x.kind === 'retreat-to-shallow-embed'));
});

test('03 knife edge gains bevel, soap bevel and thin wall are corrected', () => {
  const knife = resolveJunction({ a: slab, b: blockAbove(0), wallThickness: 0.01, bevelRadius: 0 });
  assert.equal(knife.audit.pass, true, knife.audit.issues.join(';'));
  assert.ok(Math.abs(knife.bevelRadius.after - 0.002) < 1e-9); // 0.2 * 壁厚
  assert.ok(knife.repairLog.some(x => x.kind === 'add-bevel'));
  const soap = resolveJunction({ a: slab, b: blockAbove(0), wallThickness: 0.01, bevelRadius: 0.009 });
  assert.equal(soap.audit.pass, true, soap.audit.issues.join(';'));
  assert.ok(Math.abs(soap.bevelRadius.after - 0.005) < 1e-9); // 半壁厚上限
  const thin = resolveJunction({ a: slab, b: blockAbove(0), wallThickness: 0.0005, bevelRadius: 0 });
  assert.equal(thin.audit.pass, true, thin.audit.issues.join(';'));
  assert.ok(thin.wallThickness.after >= 0.002);
  assert.ok(thin.repairLog.some(x => x.kind === 'thicken-wall'));
});

test('03 bypass: repair=false fails audit on floating, penetration and knife edge', () => {
  for (const opts of [
    { b: blockAbove(0.05), bevelRadius: 0.002 },
    { b: blockAbove(-0.009), bevelRadius: 0.002 },
    { b: blockAbove(0), bevelRadius: 0 },
  ]) {
    const r = resolveJunction({ a: slab, wallThickness: 0.01, repair: false, ...opts });
    assert.deepEqual(r.offset, [0, 0, 0]);
    assert.deepEqual(r.repairLog, []);
    assert.equal(r.audit.pass, false, JSON.stringify(r.junction));
    assert.equal(junctionAudit([r.junction]).pass, false);
  }
});

test('03 declared suspended part is not moved; undeclared must settle', () => {
  const lamp = { id: 'lamp', center: [0, 0.5, 0], size: [0.2, 0.2, 0.2] };
  const r = resolveJunction({
    a: slab, b: lamp, wallThickness: 0.01, bevelRadius: 0.002,
    suspended: true, supportedBy: 'cable',
  });
  assert.equal(r.audit.pass, true, r.audit.issues.join(';'));
  assert.deepEqual(r.offset, [0, 0, 0]);
  assert.throws(() => resolveJunction({
    a: slab, b: lamp, wallThickness: 0.01, suspended: true, // 没写 supportedBy
  }));
});

test('03 lateral misalignment aligns centers; surfacePoint form works', () => {
  const side = { id: 'side', min: [2, 0.05, -0.2], max: [2.4, 0.45, 0.2] };
  const r = resolveJunction({ a: slab, b: side, wallThickness: 0.01, bevelRadius: 0.002 });
  assert.equal(r.audit.pass, true, r.audit.issues.join(';'));
  assert.ok(r.contact.area > 0);
  assert.ok(r.repairLog.some(x => x.kind === 'align-lateral'));
  const panel = {
    id: 'panel', surfacePoint: [0, 0.05, 0], normal: [0, -1, 0], size: [0.4, 0.1, 0.4],
  };
  const r2 = resolveJunction({ a: slab, b: panel, wallThickness: 0.01, bevelRadius: 0.002 });
  assert.equal(r2.audit.pass, true, r2.audit.issues.join(';'));
  assert.ok(Math.abs(r2.gap.before - 0.05) < 1e-9);
});

test('03 batch resolves all junctions; invalid input fails closed', () => {
  const { results, audit } = resolveJunctions([
    { a: slab, b: blockAbove(0.05), wallThickness: 0.01, bevelRadius: 0 },
    { a: slab, b: { ...blockAbove(-0.009), id: 'block2' }, wallThickness: 0.01, bevelRadius: 0.002 },
  ]);
  assert.equal(results.length, 2);
  assert.equal(audit.pass, true, audit.issues.join(';'));
  assert.throws(() => resolveJunctions([]));
  assert.throws(() => resolveJunction({ a: slab, b: { id: 'x', min: [0, 0, 0], max: [0, 1, 1] } }));
  assert.throws(() => resolveJunction({ a: slab, b: blockAbove(0), targetEmbedRatio: 0.9 }));
  assert.throws(() => resolveJunction({ a: slab, b: blockAbove(0), movable: 'c' }));
  assert.throws(() => resolveJunction({ a: slab, b: blockAbove(0), wallThickness: -1 }));
});

// ---------- 三项串联 ----------
test('pipeline chains generation, topology repair and junction repair', () => {
  const input = {
    subject: { span: 2, seed: 'pipe', layerBudget: { primary: 3, secondary: 9, micro: 27 }, viewDistance: 12 },
    graph: brokenGraph(),
    junctions: [{ a: slab, b: blockAbove(0.05), wallThickness: 0.01, bevelRadius: 0 }],
  };
  const on = runStructurePipeline(input);
  assert.equal(on.pass, true);
  assert.ok(on.features.counts.emitted.micro < 27); // 距离适配生效
  assert.ok(on.topology.repairLog.length > 0);
  assert.ok(on.junction.results[0].repairLog.length > 0);
  const off = runStructurePipeline({ ...input, repair: false });
  assert.equal(off.pass, false); // 关修正:拓扑与交界审计判负
});

test('02 multi-parent nest dropped and continuity gap closed, both logged', () => {
  const r = repairTopology({
    nodes: [
      { id: 'ground', grounded: true, position: [0, 0, 0] },
      { id: 'a', position: [0, 1, 0] },
      { id: 'b', position: [1, 1, 0] },
      { id: 'inner', position: [0, 1.1, 0] },
    ],
    edges: [
      { from: 'ground', to: 'a', type: 'support' },
      { from: 'ground', to: 'b', type: 'support', continuityGap: 0.05 },
      { from: 'a', to: 'inner', type: 'support' },
      { from: 'inner', to: 'a', type: 'nest' },
      { from: 'inner', to: 'b', type: 'nest' }, // 第二个嵌套父
    ],
  });
  assert.equal(r.audit.pass, true, r.audit.issues.join(';'));
  const kinds = r.repairLog.map(x => x.kind);
  assert.ok(kinds.includes('drop-multi-parent-nest'), kinds.join(','));
  assert.ok(kinds.includes('close-continuity-gap'), kinds.join(','));
  assert.equal(r.edges.filter(e => e.type === 'nest').length, 1);
});

test('03 movable=a moves the first part instead of the second', () => {
  const r = resolveJunction({
    a: blockAbove(0.05), b: slab, movable: 'a',
    wallThickness: 0.01, bevelRadius: 0.002,
  });
  assert.equal(r.audit.pass, true, r.audit.issues.join(';'));
  assert.equal(r.movableId, 'block');
  assert.ok(Math.abs(r.offset[1] - -0.0525) < 1e-9);
  assert.deepEqual(r.corrected.b.min, slab.min); // 固定件不动
});
