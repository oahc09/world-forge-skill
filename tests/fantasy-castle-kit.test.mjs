import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  facesFit, socketTableAudit, landingAudit, evalWhen, joinPartsAudit,
  stackSwapAudit, tintAlbedo, hexLuma, themeAudit, genFacesAudit,
  catalogAudit, skinBudgetAudit, conceptLockAudit,
} from '../adapters/threejs/detail/fantasy-castle-kit.js';

const SOCKETS = {
  open: { air: true },
  ground: { air: false, fits: ['wall_base', 'bridge_span'] },
  wall_base: { air: false, aligned: true },
  wall_top: { air: false, fits: ['wall_base'] },
  wall_edge: { air: false, fits: ['wall_edge', 'tower_side'] },
  wall_side: { air: true, above: ['empty'], align_as: undefined },
  gate_face: { air: true, align_as: 'wall_side' },
  tower_side: { air: true, fits: ['wall_edge', 'tower_side'], above: ['tower_side', 'parapet_side'] },
  parapet_side: { air: true, fits: ['parapet_side'] },
  bridge_link: { air: false, lands: true, carries: true, fits: ['wall_side', 'tower_side', 'bridge_link'] },
  bridge_span: { air: true },
};

test('facesFit: directed declaration, either side suffices; open meets air only', () => {
  assert.equal(facesFit('ground', 'wall_base', SOCKETS), true);
  assert.equal(facesFit('wall_base', 'ground', SOCKETS), true);
  assert.equal(facesFit('wall_edge', 'wall_side', SOCKETS), false);
  assert.equal(facesFit('open', 'wall_side', SOCKETS), true);
  assert.equal(facesFit('open', 'wall_edge', SOCKETS), false);
  assert.equal(facesFit('nope', 'wall_side', SOCKETS), false);
});

test('socketTableAudit: unknown targets and lands without above fail', () => {
  assert.equal(socketTableAudit(SOCKETS).pass, true);
  const bad = { ...SOCKETS, wall_top: { air: false, fits: ['wall_baes'] } };
  assert.equal(socketTableAudit(bad).pass, false);
  const noAbove = { ...SOCKETS, wall_side: { air: true } };
  assert.match(socketTableAudit(noAbove).issues.join(), /declares no above/);
});

test('landingAudit: bridge must not land under a cone roof', () => {
  assert.equal(landingAudit({ landsSocket: 'bridge_link', targetSocket: 'tower_side', aboveSocket: 'parapet_side' }, SOCKETS).pass, true);
  assert.equal(landingAudit({ landsSocket: 'bridge_link', targetSocket: 'tower_side', aboveSocket: 'empty' }, SOCKETS).pass, false);
  assert.equal(landingAudit({ landsSocket: 'bridge_link', targetSocket: 'wall_side', aboveSocket: 'empty' }, SOCKETS).pass, true);
});

test('evalWhen: alts, negation, empty, tag, variant pick', () => {
  assert.equal(evalWhen('e:tower_side', { socket: 'tower_side' }), true);
  assert.equal(evalWhen('n:!stairs_top|bridge_link', { socket: 'wall_edge' }), true);
  assert.equal(evalWhen('n:!stairs_top|bridge_link', { socket: 'bridge_link' }), false);
  assert.equal(evalWhen('u:empty', null), true);
  assert.equal(evalWhen('f:!#path', { socket: 'ground', tags: ['ground'] }), true);
  assert.equal(evalWhen('~2/4', null, 6), true);
  assert.equal(evalWhen('~2/4', null, 5), false);
  assert.throws(() => evalWhen('sideways', null));
});

test('joinPartsAudit: mesh naming and condition references', () => {
  const ok = [{ id: 'wall_straight', parts: [{ id: 'cap', mesh: 'wall_straight__cap', when: ['u:!wall_base'] }] }];
  assert.equal(joinPartsAudit(ok, SOCKETS).pass, true);
  const bad = [{ id: 'wall_straight', parts: [{ id: 'cap', mesh: 'cap_mesh', when: ['u:!wall_baes'] }] }];
  const r = joinPartsAudit(bad, SOCKETS);
  assert.equal(r.pass, false);
  assert.equal(r.issues.length, 2);
});

test('stackSwapAudit: complementary layer pairs', () => {
  const ok = {
    plinth: { when: ['d:!wall_top'] }, sole: { when: ['d:wall_top'] },
    cap: { when: ['u:!wall_base'] }, fill: { when: ['u:wall_base'] },
  };
  assert.equal(stackSwapAudit(ok).pass, true);
  assert.equal(stackSwapAudit({ plinth: { when: ['d:!wall_top'] } }).pass, false);
  const skewed = { cap: { when: ['u:!wall_base'] }, fill: { when: ['u:empty'] } };
  assert.equal(stackSwapAudit(skewed).pass, false);
});

test('tintAlbedo: four areas, alpha 0 is area D, dimmer darkens', () => {
  const colors = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0.5, 0.5]];
  assert.deepEqual(tintAlbedo([1, 0, 0, 1], colors), [1, 0, 0]);
  assert.deepEqual(tintAlbedo([0, 0, 0, 0], colors), [0.5, 0.5, 0.5]);
  assert.deepEqual(tintAlbedo([0.86, 0, 0, 1], colors), [0.86, 0, 0]);
});

test('themeAudit: role coverage and additive-display luma floor', () => {
  const pieces = [{ id: 'wall', roles: ['stone', 'moss', 'timber', 'iron'] }];
  const ok = [{ id: 'timbermoss', colors: { stone: '#AEB39A', moss: '#7FA653', timber: '#9A6B42', iron: '#A9AFB8' } }];
  assert.equal(themeAudit(pieces, ok).pass, true);
  const dark = [{ id: 'grim', colors: { stone: '#2A2D33', moss: '#7FA653', timber: '#9A6B42', iron: '#A9AFB8' } }];
  assert.match(themeAudit(pieces, dark).issues.join(), /luma floor/);
  const missing = [{ id: 'hole', colors: { stone: '#AEB39A' } }];
  assert.equal(themeAudit(pieces, missing).pass, false);
  assert.ok(hexLuma('#FFFFFF') > 0.99 && hexLuma('#000000') === 0);
});

test('genFacesAudit + catalogAudit: shapes, ids, aliases', () => {
  const junction = {
    id: 'wall_junction', faces: [{ n: 'wall_side' }],
    gen_faces: [{ w: 1.0, faces: { n: 'wall_edge', e: 'wall_edge' } }, { w: 0.08, faces: { n: 'wall_edge' } }],
  };
  assert.equal(genFacesAudit(junction, SOCKETS).pass, true);
  assert.equal(genFacesAudit({ id: 'x', gen_faces: [{ w: 0, faces: {} }] }, SOCKETS).pass, false);
  const catalog = { pieces: [junction, { id: 'wall_straight', faces: [{ d: 'wall_base' }], solids: [[0, 0]] }], sockets: SOCKETS, aliases: { wall_corner: 'wall_junction' } };
  assert.equal(catalogAudit(catalog).pass, true);
  const dangling = { ...catalog, aliases: { wall_corner: 'wall_gone' } };
  assert.equal(catalogAudit(dangling).pass, false);
});

test('skinBudgetAudit + conceptLockAudit', () => {
  const skin = skinBudgetAudit({});
  assert.equal(skin.pass, true);
  assert.ok(Math.abs(skin.trisPerM2 - 12.5) < 0.01);
  assert.equal(skinBudgetAudit({ proud: 0 }).pass, false);
  const concept = { styles: ['a', 'b', 'c', 'd'], seedsPerStyle: 2, chosenRef: 'style_timbermoss_2.png', pieceRefs: ['wall_straight'], pieceIds: ['wall_straight'], promptsArchived: true };
  assert.equal(conceptLockAudit(concept).pass, true);
  assert.equal(conceptLockAudit({ ...concept, pieceRefs: [] }).pass, false);
});
