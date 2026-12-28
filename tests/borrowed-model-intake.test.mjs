import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MODEL_SOURCES, licenseVerdict, catalogSnapshotAudit, borrowFiveCheck,
  gltfIntakeAudit, materialSlotMap, skeletonStaticizePlan, alignOccupancy,
  shapeRouteLadder, caseBorrowVerdict, routeDeclaration,
} from '../adapters/threejs/detail/borrowed-model-intake.js';

test('licenseVerdict: all-CC0 source needs no item license; per-item unknown fails closed', () => {
  assert.equal(licenseVerdict('polyhaven', {}, { commercial: true, redistributeStandalone: true }).borrowable, true);
  assert.equal(licenseVerdict('poly-pizza', {}, {}).borrowable, false);
  assert.equal(licenseVerdict('quaternius', {}, {}).borrowable, false);
  assert.throws(() => licenseVerdict('sketchfab-random', { license: 'CC0' }, {}), /未知模型源/);
});

test('licenseVerdict: CC-BY attribution, NC/ND/QAL boundaries', () => {
  const by = licenseVerdict('poly-pizza', { license: 'CC-BY' }, { commercial: true });
  assert.equal(by.borrowable, true);
  assert.ok(by.obligations.some(o => o.includes('署名')));
  assert.equal(licenseVerdict('poly-pizza', { license: 'CC-BY-NC' }, { commercial: true }).borrowable, false);
  assert.equal(licenseVerdict('poly-pizza', { license: 'CC-BY-NC' }, { commercial: false }).borrowable, true);
  assert.equal(licenseVerdict('poly-pizza', { license: 'CC-BY-ND' }, { modify: true }).borrowable, false);
  assert.equal(licenseVerdict('quaternius', { license: 'QAL' }, { redistributeStandalone: true }).borrowable, false);
  assert.equal(licenseVerdict('quaternius', { license: 'QAL' }, { embedInProduct: true, commercial: true }).borrowable, true);
  assert.equal(licenseVerdict('kenney', { license: 'CC0' }, {}).borrowable, true);
  assert.ok(MODEL_SOURCES.kenney.obligations.some(o => o.includes('robots')));
});

test('catalogSnapshotAudit: stale, zero-as-unknown, http failure', () => {
  const now = Date.parse('2026-12-27T00:00:00Z');
  assert.equal(catalogSnapshotAudit(
    { source: 'polyhaven', fetchedAt: '2026-12-27', counts: { models: 522 }, httpStatus: 200, licenseTextSeen: true },
    { now }).verdict, 'snapshot-ok');
  const stale = catalogSnapshotAudit(
    { source: 'polyhaven', fetchedAt: '2026-11-01', counts: { models: 521 } }, { now });
  assert.equal(stale.verdict, 'snapshot-stale-or-partial');
  const zero = catalogSnapshotAudit(
    { source: 'polyhaven', fetchedAt: '2026-12-27', counts: { models: 0, textures: null } }, { now });
  assert.ok(zero.warnings.some(w => w.includes('不记零')));
  assert.equal(catalogSnapshotAudit(
    { source: 'polyhaven', fetchedAt: '2026-12-27', counts: {}, httpStatus: 503 }, { now }).ok, false);
});

const CAR = { id: 'covered_car', source: 'polyhaven', license: 'CC0',
  dimsMm: [1789, 1411, 4380], tris: 12592, parts: ['body', 'wheels', 'cover'],
  components: 3, forward: '+Z', up: '+Y', rigged: false, identityMatch: 0.9 };

test('borrowFiveCheck: clean candidate borrows, mm dims converted', () => {
  const r = borrowFiveCheck(CAR, { targetDimsM: [1.8, 1.4, 4.4], maxTris: 60000,
    requiredParts: ['body', 'wheels'], identityParts: ['wheels'] });
  assert.equal(r.verdict, 'borrow');
  assert.equal(r.checks.length, 5);
  assert.ok(r.checks.every(c => c.status === 'pass'));
});

test('borrowFiveCheck: identity mismatch rejects even if five checks pass (covered car != war vehicle)', () => {
  const r = borrowFiveCheck({ ...CAR, identityMatch: 0.35 },
    { targetDimsM: [2.2, 1.6, 4.6], identityParts: ['turret', 'armor'] });
  assert.equal(r.verdict, 'reject');
  assert.ok(r.reasons.some(x => x.startsWith('identity')));
  assert.ok(r.reasons.some(x => x.startsWith('completeness')));
});

test('borrowFiveCheck: unit suspect and aspect distortion', () => {
  const mm = borrowFiveCheck({ ...CAR, dimsMm: undefined, dimsM: [1789, 1411, 4380] },
    { targetDimsM: [1.8, 1.4, 4.4] });
  assert.equal(mm.verdict, 'borrow-with-fixes');
  assert.ok(mm.fixes.some(f => f.id === 'unit-scale'));
  const stretched = borrowFiveCheck({ ...CAR, dimsMm: [900, 3000, 4380] },
    { targetDimsM: [1.8, 1.4, 4.4] });
  assert.equal(stretched.verdict, 'reject');
  assert.ok(stretched.reasons.some(x => x.startsWith('size')));
});

test('borrowFiveCheck: volume LOD fix vs hopeless over-budget reject', () => {
  const lod = borrowFiveCheck({ ...CAR, tris: 240000 }, { maxTris: 60000 });
  assert.equal(lod.verdict, 'borrow-with-fixes');
  assert.ok(lod.fixes.some(f => f.apply.includes('×0.25')));
  const huge = borrowFiveCheck({ ...CAR, tris: 900000 }, { maxTris: 60000 });
  assert.equal(huge.verdict, 'reject');
});

test('borrowFiveCheck: orientation name-vs-measured and yaw fix', () => {
  const r = borrowFiveCheck({ ...CAR, forward: '+Z', measuredForward: '-X' }, {});
  assert.equal(r.verdict, 'borrow-with-fixes');
  assert.ok(r.checks.find(c => c.id === 'orientation').detail.includes('名实不符'));
  assert.ok(r.fixes.some(f => f.id === 'yaw' && f.apply.includes('90')));
  const zup = borrowFiveCheck({ ...CAR, up: 'Z' }, {});
  assert.ok(zup.fixes.some(f => f.id === 'up-convert'));
});

test('borrowFiveCheck: skeleton needs, staticize plan, clone-transform risk', () => {
  const rigged = { ...CAR, rigged: true, joints: 65, skinnedMeshes: 2, rootScale: 0.01 };
  assert.equal(borrowFiveCheck(CAR, { needRigged: true }).verdict, 'reject');
  const bake = borrowFiveCheck(rigged, {});
  assert.equal(bake.verdict, 'borrow-with-fixes');
  assert.ok(bake.fixes.some(f => f.id === 'bake-skeleton'));
  assert.ok(bake.fixes.some(f => f.id === 'clone-transform'));
});

const GLTF = {
  asset: { version: '2.0' },
  extensionsUsed: ['KHR_materials_clearcoat', 'EXT_meshopt_compression'],
  extensionsRequired: ['EXT_meshopt_compression'],
  buffers: [{ uri: 'model.bin', byteLength: 1000 }],
  images: [{ uri: 'diffuse.png' }, { uri: 'data:image/png;base64,xx' }],
  textures: [{ source: 0 }],
  materials: [{ name: 'paint', pbrMetallicRoughness: { baseColorTexture: { index: 0 } },
    normalTexture: { index: 0 }, alphaMode: 'OPAQUE' },
    { name: 'glass', alphaMode: 'BLEND', doubleSided: true }],
  accessors: [
    { count: 300, min: [-1, 0, -2], max: [1, 1.5, 2] },
    { count: 600 }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
  nodes: [{ mesh: 0, skin: 0, scale: [0.01, 0.01, 0.01] }],
  skins: [{ joints: [0, 1, 2] }],
  animations: [{ channels: [], samplers: [] }],
};

test('gltfIntakeAudit: tris, bbox approx warning, required-extension reject', () => {
  const r = gltfIntakeAudit(GLTF, { maxTris: 100, targetHeightM: 3 });
  assert.equal(r.counts.tris, 200);
  assert.equal(r.verdict, 'intake-reject');
  assert.ok(r.issues.some(i => i.includes('EXT_meshopt_compression')));
  assert.equal(r.bbox.approx, true);
  assert.deepEqual(r.bbox.dimsM, [2, 1.5, 4]);
  assert.equal(r.align.scale, 2);
  assert.equal(r.lod.over, true);
  assert.equal(r.lod.tiers[1].tris, 100);
  const ok = gltfIntakeAudit(GLTF, { supportedExtensions: ['EXT_meshopt_compression', 'KHR_materials_clearcoat'] });
  assert.equal(ok.ok, true);
  assert.ok(ok.warnings.some(w => w.includes('外部文件')));
  const host = { supportedExtensions: GLTF.extensionsUsed, maxTris: 800 };
  assert.equal(gltfIntakeAudit({ ...GLTF, extensionsUsed: [] }, host).ok, false);
  const primitives = [{ mode: 5, indices: 1, attributes: { POSITION: 0 } },
    { mode: 6, attributes: { POSITION: 0 } }];
  const strips = gltfIntakeAudit({ ...GLTF, meshes: [{ primitives }] }, host);
  assert.equal(strips.counts.tris, 598 + 298);
  assert.equal(strips.lod.over, true);
});

test('materialSlotMap + skeletonStaticizePlan', () => {
  const slots = materialSlotMap(GLTF);
  assert.equal(slots[0].slots.baseColor, true);
  assert.ok(slots[1].missing.includes('normal'));
  assert.equal(slots[1].alphaMode, 'BLEND');
  const plan = skeletonStaticizePlan(GLTF);
  assert.equal(plan.needed, true);
  assert.equal(plan.joints, 3);
  assert.ok(plan.risks.some(x => x.includes('scale')));
  assert.equal(skeletonStaticizePlan({}).needed, false);
});

test('alignOccupancy: uniform scale, ground-center translate', () => {
  const a = alignOccupancy({ min: [-1, 0.5, -2], max: [1, 2, 2] }, { targetHeightM: 3 });
  assert.equal(a.scale, 2);
  assert.deepEqual(a.scaledDimsM, [4, 3, 8]);
  assert.equal(a.translate[1], -1);
  assert.throws(() => alignOccupancy({ min: [0, 0, 0], max: [1, 0, 1] }, { targetHeightM: 1 }), /高度为零/);
});

test('shapeRouteLadder: borrow subject + env split; fallback kinds honest', () => {
  const cliff = { id: 'coastal_cliff_01', source: 'polyhaven', license: 'CC0',
    dimsM: [18, 12, 9], tris: 40000, parts: ['cliff'], forward: '+Z', identityMatch: 0.8 };
  const r = shapeRouteLadder({ kind: 'landscape', candidates: [], envCandidates: [cliff] });
  assert.equal(r.env.route, 'env-borrow');
  assert.equal(r.subject.route, 'assembled-kit');
  const octo = shapeRouteLadder({ kind: 'soft-creature', candidates: [] });
  assert.equal(octo.subject.route, 'sdf-custom');
  assert.ok(octo.declaration.some(d => d.includes('无现成配方')));
  const car = shapeRouteLadder({ kind: 'vehicle', candidates: [CAR],
    need: { targetDimsM: [1.8, 1.4, 4.4] } });
  assert.equal(car.subject.route, 'borrow');
});

test('shapeRouteLadder: probe gate between borrow and SDF', () => {
  const probe = shapeRouteLadder({ kind: 'person', candidates: [], hasRefImage: true,
    probeAvailable: true, probeInput: { views: 1, occupancy: 0.6, providerLicense: 'MIT' } });
  assert.equal(probe.subject.route, 'image-to-3d-probe');
  assert.ok(probe.subject.probeWarnings.some(w => w.includes('背面')));
  const rejected = shapeRouteLadder({ kind: 'person', candidates: [], hasRefImage: true,
    probeAvailable: true, probeInput: { views: 1, occupancy: 0.1, providerLicense: 'unknown' } });
  assert.equal(rejected.subject.route, 'sdf-recipe');
  assert.ok(rejected.trail.some(t => t.includes('探针输入被拒')));
});

test('caseBorrowVerdict: prompt-forbidden closes borrow but keeps catalog axis', () => {
  const cliff = { id: 'coastal_cliff_01', source: 'polyhaven', license: 'CC0',
    dimsM: [18, 12, 9], tris: 40000, parts: ['cliff'], forward: '+Z', identityMatch: 0.8 };
  const cove = caseBorrowVerdict({ id: 'tropical-cove', kind: 'landscape',
    envCandidates: [cliff] });
  assert.equal(cove.usableVerdict, 'env-only');
  const tornado = caseBorrowVerdict({ id: 'kansas-tornado', kind: 'weather',
    promptAssetPolicy: 'forbidden', envCandidates: [cliff] });
  assert.equal(tornado.catalogVerdict, 'env-only');
  assert.equal(tornado.usableVerdict, 'none-by-prompt');
  assert.equal(tornado.subjectRoute, 'volume-procedural');
  assert.ok(tornado.declaration.some(d => d.includes('明禁外部模型')));
});

test('routeDeclaration: every route carries a ceiling statement', () => {
  for (const route of ['borrow', 'image-to-3d-probe', 'sdf-recipe', 'sdf-custom',
    'assembled-kit', 'volume-procedural', 'silhouette-billboard', 'env-borrow', 'procedural']) {
    const lines = routeDeclaration(route, {});
    assert.ok(lines.some(l => l.startsWith('上限声明:')), route);
  }
});
