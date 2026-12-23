// voxel-mesh 纯核单测: 暴露面/贪心合并/AO/预算。
// 判据=解析真值 (单块 6 面/2x2x2=24 面/平板合并) /负对照。
// node tests/voxel-mesh.test.mjs
import { voxelSet, exposedFaces, greedyQuads, vertexAO, chunkBudgetAudit }
  from '../adapters/threejs/detail/voxel-mesh.js';
let pass = 0, fail = 0;
const ok = (n, c, e = '') => { c ? pass++ : (fail++, console.log('FAIL', n, e)); };
const throws = (n, fn) => { try { fn(); ok(n, false, 'no throw'); } catch { ok(n, true); } };

const cube2 = [];
for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) for (let z = 0; z < 2; z++)
  cube2.push({ x, y, z });
const slab = [];
for (let x = 0; x < 4; x++) for (let z = 0; z < 4; z++) slab.push({ x, y: 0, z });

{
  ok('single cube 6 faces', exposedFaces([{ x: 0, y: 0, z: 0 }]).length === 6);
  ok('adjacent pair 10 faces', exposedFaces([{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }]).length === 10);
  ok('2x2x2 24 faces', exposedFaces(cube2).length === 24);
  ok('empty 0 faces', exposedFaces([]).length === 0);
  throws('duplicate cell', () => voxelSet([{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }]));
  throws('non-integer coord', () => voxelSet([{ x: 0.5, y: 0, z: 0 }]));
}
{
  const g = greedyQuads(cube2);
  ok('2x2x2 greedy 6 quads', g.quadCount === 6 && g.faceCount === 24);
  ok('quad area conserved', g.quads.reduce((s, q) => s + q.w * q.h, 0) === 24);
  const s = greedyQuads(slab);
  // 4x4 平板: 顶/底各 1 quad, 四侧各 1 quad = 6
  ok('slab greedy 6 quads', s.quadCount === 6 && s.faceCount === 48);
  // 类型边界不跨合并: 半石半木平板顶面至少 2 quad
  const mixed = slab.map(c => ({ ...c, type: c.x < 2 ? 'stone' : 'wood' }));
  const gm = greedyQuads(mixed);
  const topQuads = gm.quads.filter(q => q.axis === 'y' && q.dir === 1);
  ok('type boundary not merged', topQuads.length === 2);
  ok('area conserved mixed', gm.quads.reduce((sum, q) => sum + q.w * q.h, 0) === gm.faceCount);
  ok('deterministic', JSON.stringify(greedyQuads(slab)) === JSON.stringify(greedyQuads(slab)));
}
{
  ok('ao open 3', vertexAO(false, false, false) === 3);
  ok('ao corner 2', vertexAO(false, false, true) === 2);
  ok('ao side 2', vertexAO(true, false, false) === 2);
  ok('ao both sides 0', vertexAO(true, true, false) === 0);
  ok('ao full 0', vertexAO(true, true, true) === 0);
  throws('ao non-boolean', () => vertexAO(1, false, false));
}
{
  const a = chunkBudgetAudit(slab, { maxQuads: 6 });
  ok('budget pass', a.pass && a.vertexCount === 24 && a.overBy === 0);
  const over = chunkBudgetAudit(slab, { maxQuads: 4 });
  ok('budget over reported', !over.pass && over.overBy === 2);
  throws('budget invalid', () => chunkBudgetAudit(slab, { maxQuads: 0 }));
}
console.log(`voxel-mesh: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
