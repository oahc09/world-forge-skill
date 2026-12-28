// systems/environment-field + systems/ground-contact 纯核单测
// node tests/ground-contact.test.mjs
import {
  createEnvironmentField, bakeEnvironmentGrid, sampleEnvironmentGrid, environmentGridField,
  auditEnvironmentField, distToPolyline, fbm2,
  makeAnchorPotential, makePathPotential, makeLeewardPotential,
  combinePotentials,
} from '../adapters/threejs/systems/environment-field.js';
import {
  groundSurfaceAt, contactPlan, wetBandGeometry, scatterPlan, scatterLayout,
  auditGroundContact, GROUND_PALETTE, makeContactGroup,
  makeGroundMesh, makeScatterGroup, pathBandGeometry, SCATTER_KINDS,
} from '../adapters/threejs/systems/ground-contact.js';
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };

// ---- 环境场:溪谷形制(正弦水道+两岸遮阴) ----
const path = [];
for (let z = 22; z >= -40; z -= 2) path.push([Math.sin(z * 0.16) * 2.2, z]);
const field = createEnvironmentField({
  waterPath: path, waterHalfWidth: 1.9, moistureBase: 0.32, seed: 3,
  tauFn: (x, z) => { // 冠下遮阴:离水道 5-9m 带最阴
    const d = Math.abs(x - Math.sin(z * 0.16) * 2.2);
    return Math.max(0.15, 1 - Math.exp(-((d - 6.5) ** 2) / 18) * 0.8);
  },
});
const bank = field.sample(Math.sin(0) * 2.2 + 2.3, 0); // 近岸
const far = field.sample(16, 0);
const inWater = field.sample(0, 0);
ok('distWater sign', inWater.distWater < 0 && bank.distWater > 0 && far.distWater > bank.distWater);
ok('wetness decays from bank', bank.wetness > 0.5 && far.wetness < 0.05);
ok('moisture decays from water', bank.moisture > far.moisture);
ok('tau/shade complementary', Math.abs(bank.tau + bank.shade - 1) < 1e-9);
ok('moss zero in water', inWater.moss === 0);
ok('litter suppressed in water/wet', field.sample(2.1, 0).litter < field.sample(6.5, 0).litter);
ok('channels in [0,1]', ['wetness', 'moisture', 'litter', 'moss', 'gravel', 'tau']
  .every((k) => bank[k] >= 0 && bank[k] <= 1));
ok('deterministic sample', JSON.stringify(field.sample(3, -5))
  === JSON.stringify(field.sample(3, -5)));
ok('distToPolyline exact', Math.abs(distToPolyline(3, 4, [[0, 0], [0, 10]]) - 3) < 1e-9);
ok('fbm range', [0, 1.3, 7.7].every((v) => { const n = fbm2(v, v * 2); return n >= 0 && n <= 1; }));

// 坡度场:斜面 slope=tan,陡坡排水湿度低+碎石势高
const hill = createEnvironmentField({
  heightFn: (x) => x * 0.8, distWaterFn: () => 20, moistureBase: 0.4,
});
ok('slope from heightFn', Math.abs(hill.sample(0, 0).slope - 0.8) < 1e-6);
const flat = createEnvironmentField({ distWaterFn: () => 20, moistureBase: 0.4 });
ok('steep drains + gravel', hill.sample(0, 0).moisture < flat.sample(0, 0).moisture
  && hill.sample(0, 0).gravel > flat.sample(0, 0).gravel);

// 网格烘焙双线性≈直采
const grid = bakeEnvironmentGrid(field, { minX: -16, maxX: 16, minZ: -36, maxZ: 18, nx: 65, nz: 109 });
const gs = sampleEnvironmentGrid(grid, 4.3, -7.2), ds = field.sample(4.3, -7.2);
ok('grid approx direct', Math.abs(gs.moisture - ds.moisture) < 0.03
  && Math.abs(gs.distWater - ds.distWater) < 0.25);
const audit = auditEnvironmentField(field,
  Array.from({ length: 200 }, (_, i) => [(i % 20) - 10 + 0.5, -Math.floor(i / 20) * 3]));
ok('audit moisture decay', audit.moistureDecaysFromWater === true && audit.mossInWater === false);

// ---- B 地面材质 ----
const b0 = groundSurfaceAt(field, 5, -3, { dose: 0 });
const baseRgb = [((GROUND_PALETTE.base >> 16) & 255) / 255,
  ((GROUND_PALETTE.base >> 8) & 255) / 255, (GROUND_PALETTE.base & 255) / 255];
ok('B bypass = base exactly', b0.color.every((v, i) => v === baseRgb[i]) && b0.roughness === 0.96);
const bBank = groundSurfaceAt(field, 2.3, 0, { dose: 1 });
const bFar = groundSurfaceAt(field, 14, 0, { dose: 1 });
ok('B wet bank darker + smoother', bBank.color[1] < bFar.color[1]
  && bBank.roughness < bFar.roughness - 0.15);
const bHalf = groundSurfaceAt(field, 5, -3, { dose: 0.5 });
const bFull = groundSurfaceAt(field, 5, -3, { dose: 1 });
ok('B dose interpolates', bHalf.color.every((v, i) =>
  Math.abs(v - (baseRgb[i] + bFull.color[i]) / 2) < 1e-9));
const shades = new Set();
for (let x = -12; x <= 12; x += 1.7) for (let z = -30; z <= 14; z += 2.3) {
  shades.add(groundSurfaceAt(field, x, z, {}).color.map((v) => v.toFixed(2)).join(','));
}
ok('B multi-scale variation', shades.size > 60);

// ---- C 接触计划 ----
const anchors = [
  { x: 6, z: -4, radius: 0.42, kind: 'tree', height: 1.2 },
  { x: -7, z: -10, radius: 0.5, kind: 'tree', height: 1.3 },
  { x: 2.8, z: 2, radius: 0.8, kind: 'rock' },
];
ok('C bypass empty', contactPlan(anchors, field, { dose: 0 }).length === 0);
const plan = contactPlan(anchors, field, {});
ok('C fins on trees only', plan[0].fins.length >= 5 && plan[1].fins.length >= 5
  && plan[2].fins.length === 0);
ok('C collar wider than trunk', plan.every((p) => p.collarRadius > p.radius * 1.8));
ok('C deterministic', JSON.stringify(contactPlan(anchors, field, {})) === JSON.stringify(plan));
ok('C fin geometry sane', plan[0].fins.every((f) => f.len > 0.5 && f.height > 0.5 && f.thick >= 0.05));

// ---- D 湿润带 ----
ok('D bypass empty', wetBandGeometry(path, field, { dose: 0 }).positions.length === 0);
const wet = wetBandGeometry(path, field, { inner: 1.75, outer: 3.4 });
ok('D band verts both banks', wet.positions.length === path.length * 4 * 2 * 3
  && wet.indices.length === (path.length - 1) * 3 * 2 * 2 * 3);
const alphas = [];
for (let i = 3; i < wet.colors.length; i += 4) alphas.push(wet.colors[i]);
ok('D alpha fades outward', Math.max(...alphas) > 0.8 && Math.min(...alphas) === 0);
ok('D foam broken not solid', wet.foam && wet.foam.colors.some((v, i) => i % 4 === 3 && v === 0)
  && wet.foam.colors.some((v, i) => i % 4 === 3 && v > 0.2));

// ---- E 环境散布 ----
ok('E bypass empty', scatterPlan(field, { dose: 0 }).length === 0);
const scatter = scatterPlan(field, {});
const byKind = (k) => scatter.filter((i) => i.kind === k);
ok('E counts placed', byKind('litter').length > 400 && byKind('moss').length > 80
  && byKind('pebble').length > 150);
ok('E nothing in stream', scatter.every((i) => i.distWater > -0.25)
  && byKind('litter').every((i) => i.distWater > 0.12));
const mean = (a, f) => a.reduce((t, v) => t + f(v), 0) / a.length;
ok('E moss wetter than litter', mean(byKind('moss'), (i) => i.moisture)
  > mean(byKind('litter'), (i) => i.moisture));
ok('E pebbles nearest water', mean(byKind('pebble'), (i) => i.distWater)
  < mean(byKind('litter'), (i) => i.distWater));
ok('E deterministic', JSON.stringify(scatterPlan(field, {})) === JSON.stringify(scatter));
ok('E dose scales counts', scatterPlan(field, { dose: 0.5 }).length < scatter.length * 0.75);
const noBank = scatterPlan(field, { accept: (x, z, s) => s.distWater > 3 });
ok('E accept constraint honored', noBank.every((i) => i.distWater > 3));

const ga = auditGroundContact({ plan, scatter, wet });
ok('audit summary', ga.contactAnchors === 3 && ga.fins >= 10 && ga.wetTris > 0
  && ga.mossMoisture > ga.litterMoisture);

// ---- C 组装 draw 账(2026-12-19 贴片合并:每锚一 draw -> 全组 1 draw) ----
class FakeAttr { constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; } }
class FakeGeo {
  constructor() { this.attributes = {}; }
  setAttribute(n, a) { this.attributes[n] = a; }
  setIndex(i) { this.index = i; }
  computeVertexNormals() {}
  computeBoundingSphere() {}
}
class FakeObj {
  constructor() { this.children = []; this.userData = {}; this.rotation = {};
    this.position = { set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; }
  add(m) { this.children.push(m); }
}
class FakeMesh extends FakeObj {
  constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; }
}
const FakeTHREE = {
  Group: FakeObj, Mesh: FakeMesh, BufferGeometry: FakeGeo,
  Float32BufferAttribute: FakeAttr,
  PlaneGeometry: class extends FakeGeo {},
  MeshStandardMaterial: class { constructor(o) { Object.assign(this, o); } },
  MeshBasicMaterial: class { constructor(o) { Object.assign(this, o); } },
  DataTexture: class { constructor(data, w, h) { this.data = data; this.width = w; this.height = h; } },
  RGBAFormat: 'rgba', LinearFilter: 'linear', LinearMipmapLinearFilter: 'linmip',
  Color: class { setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; } },
  DoubleSide: 2, SRGBColorSpace: 'srgb',
};
const bigPlan = contactPlan(
  Array.from({ length: 68 }, (_, i) => ({
    x: (i % 12) * 2 - 11, z: Math.floor(i / 12) * 3 - 14,
    radius: 0.45, kind: i % 3 ? 'tree' : 'rock', height: 1.2,
  })), field, {});
const cgMerged = makeContactGroup(FakeTHREE, bigPlan, {});
const cgLegacy = makeContactGroup(FakeTHREE, bigPlan, { mergePatches: false });
ok('C 贴片合并:68 锚 patchDraws=1(逐件 68)',
  cgMerged.userData.stats.patchDraws === 1
  && cgLegacy.userData.stats.patchDraws === 68
  && cgMerged.userData.stats.patches === 68);
ok('C 合并组子 mesh = 鳍+根盘+1 合并贴片,逐件组多 67',
  cgLegacy.children.length - cgMerged.children.length === 67
  && cgMerged.children.some(m => m.name === 'contact-patches-merged'
    && m.userData.patchCount === 68));
ok('C 合并贴片三角守恒 136', cgMerged.userData.stats.patchTris === 136
  && cgLegacy.userData.stats.patchTris === 136);
ok('C 合并贴片顶点 rgb=0x14200f linear 色偏(非纯黑/非白)',
  (() => { const m = cgMerged.children.find(x => x.name === 'contact-patches-merged');
    const c = m.geometry.attributes.color.array;
    const lin = (v) => { const x = v / 255;
      return x < 0.04045 ? x * 0.0773993808 : Math.pow(x * 0.9478672986 + 0.0521327014, 2.4); };
    return Math.abs(c[0] - lin(0x14)) < 1e-12 && Math.abs(c[1] - lin(0x20)) < 1e-12
      && Math.abs(c[2] - lin(0x0f)) < 1e-12 && c[3] === 0.34 && c[1] > c[0] && c[0] > c[2];
  })());
ok('C withPatches:false 零贴片 draw',
  makeContactGroup(FakeTHREE, bigPlan, { withPatches: false })
    .userData.stats.patchDraws === 0);

// ---- 2026-12-19 表达面修复:势/种类/权重/mask/位移注入 + 负对照 ----
// 势工厂:墙脚线段/路径/背风方向性
const wallPot = makeAnchorPotential([{ ax: -5, az: 0, bx: 5, bz: 0 }], { radius: 1.6 });
ok('墙脚势贴墙高远墙低', wallPot(0, 0.3) > 0.8 && wallPot(0, 6) < 0.05);
const pathPot = makePathPotential([[0, -10], [0, 10]], { width: 1.1 });
ok('路径势带内高带外低+invert 反转', pathPot(0.2, 0) > 0.8 && pathPot(5, 0) < 0.02
  && makePathPotential([[0, -10], [0, 10]], { invert: true })(5, 0) > 0.98);
const leePot = makeLeewardPotential([[0, 0]], [1, 0], { offset: 1.2, length: 2.6, width: 1.4 });
ok('背风势下风峰上风零', leePot(1.2, 0) > 0.95 && leePot(-2.5, 0) < 0.15
  && leePot(1.2, 3) < leePot(1.2, 0) * 0.2);
ok('combine floor 保底式', Math.abs(combinePotentials([() => 0], { floor: 0.45 })(0, 0) - 0.45) < 1e-9
  && Math.abs(combinePotentials([() => 1], { floor: 0.45 })(0, 0) - 1) < 1e-9);
// 自定义通道:注入成功/覆盖内置抛错(负对照)/网格带通道
const dryField = createEnvironmentField({
  moistureBase: 0.3, seed: 6,
  channels: { wallFoot: wallPot, windLee: leePot },
});
ok('自定义通道进 sample', dryField.sample(0, 0.3).wallFoot > 0.8
  && dryField.channelNames.join() === 'wallFoot,windLee');
let shadowThrew = false;
try { createEnvironmentField({ channels: { moss: () => 1 } }); } catch { shadowThrew = true; }
ok('自定义通道覆盖内置抛错', shadowThrew);
const dryGrid = bakeEnvironmentGrid(dryField, { minX: -6, maxX: 6, minZ: -6, maxZ: 6, nx: 25, nz: 25 });
ok('网格烘焙带自定义通道', Math.abs(
  sampleEnvironmentGrid(dryGrid, 0, 0.3).wallFoot - dryField.sample(0, 0.3).wallFoot) < 0.08);
// 同一批候选共用网格场；无水场网格角点不能出现 Infinity * 0。
const baked = environmentGridField(dryGrid);
ok('网格场保留无水语义和自定义通道', baked.sample(6, 6).distWater === Infinity
  && baked.sample(0, 0).wallFoot === 1);
const region = { minX: -6, minZ: -6, maxX: 6, maxZ: 6 };
const rows = { count: 16, floor: 1, distribution: { mode: 'stratified' } };
const layout = (kinds, options = {}) => scatterLayout(baked,
  { bounds: region, counts: {}, kinds, ...options });
const strata = layout({ tuft: rows }).items;
ok('分层每格一件', new Set(strata.map(p =>
  Math.floor((p.x + 6) / 3) + 4 * Math.floor((p.z + 6) / 3))).size === 16);
const line = { count: 12, floor: 1, distribution: {
  mode: 'path', path: [[-6, 0], [-6, 0], [6, 0]], width: 0.2 } };
const group = { count: 12, floor: 1, distribution: {
  mode: 'cluster', centers: [[2, 0]], radius: 2 } };
const mixed = layout({ flower: line, tuft: group },
  { minDistance: 0.35, exclude: [{ x: 0, z: 0, radius: 1 }] });
ok('路径/聚类受禁区与跨类间距约束', mixed.items.length === 24
  && mixed.items.every((p, i) => Math.hypot(p.x, p.z) > 1
    && (p.kind === 'flower' ? Math.abs(p.z) <= 0.2 : Math.hypot(p.x - 2, p.z) <= 2)
    && mixed.items.slice(0, i).every(q => Math.hypot(p.x - q.x, p.z - q.z) >= 0.35)));
ok('命名流隔离且数组入口复用同一布局', JSON.stringify(strata) === JSON.stringify(
  scatterPlan(baked, { bounds: region, counts: {}, kinds: { flower: line, tuft: rows } })
    .filter(p => p.kind === 'tuft')));
const blocked = layout({ tuft: rows }, { minDistance: 20, maxAttemptsPerItem: 2 }).diagnostics[0];
ok('间距不可满足时按预算退出并报告缺口', blocked.attempts === 32
  && blocked.placed === 1 && blocked.shortfall === 15 && blocked.rejected.distance === 31);

// 废墟回归:无水缓坡旧 gravel 势 pebble 放 0,墙脚势注入后放满
const ruinBounds = { minX: -13, maxX: 13, minZ: -15, maxZ: 9 };
const oldPebble = scatterPlan(dryField, {
  seed: 6606, bounds: ruinBounds, counts: { litter: 0, moss: 0, pebble: 650 },
});
ok('负对照:旧生态势无水题 pebble≈0', oldPebble.length < 20);
const wallSegs = [{ ax: -7, az: -13.5, bx: 5, bz: -13.5 }, { ax: 8.5, az: -9, bx: 8.5, bz: 1 }];
const newPebble = scatterPlan(dryField, {
  seed: 6606, bounds: ruinBounds, counts: { litter: 0, moss: 0, pebble: 650 },
  kinds: {
    pebble: {
      potential: makeAnchorPotential(wallSegs, { radius: 1.6, inner: 0.5, cutoff: 4 }),
      tints: [0x8d8471, 0xb8b0a0], scale: [0.1, 0.32],
    },
  },
});
const distWall = (i) => Math.min(
  distToPolyline(i.x, i.z, [[-7, -13.5], [5, -13.5]]),
  distToPolyline(i.x, i.z, [[8.5, -9], [8.5, 1]]));
ok('墙脚势注入 pebble 放满且贴墙', newPebble.length === 650
  && mean(newPebble, distWall) < 2.2);
ok('碎石色/尺度可注入', newPebble.every((i) => [0x8d8471, 0xb8b0a0].includes(i.tint)
  && i.scale >= 0.1 && i.scale <= 0.32));
// 银杏金叶:仅换 tints,分布势不变
const gold = scatterPlan(field, {
  seed: 2202, bounds: { minX: -11, maxX: 11, minZ: -38, maxZ: 14 },
  counts: { litter: 400, moss: 0, pebble: 0 },
  kinds: { litter: { tints: [0xc78f14, 0xf6cf4a] } },
});
ok('落叶金色可注入', gold.length === 400
  && gold.every((i) => [0xc78f14, 0xf6cf4a].includes(i.tint)));
// 花保底:势恒 0 时 floor .45 放得出,floor 0 放不出(负对照)
const flowerFloor = scatterPlan(dryField, {
  seed: 5505, bounds: ruinBounds, counts: {},
  kinds: { flower: { count: 900, potential: () => 0, floor: 0.45 } },
});
const flowerNoFloor = scatterPlan(dryField, {
  seed: 5505, bounds: ruinBounds, counts: {},
  kinds: { flower: { count: 900, potential: () => 0, floor: 0 } },
});
ok('花保底密度 0.45 放满/无保底为零', flowerFloor.length === 900
  && flowerNoFloor.length === 0
  && flowerFloor.every((i) => Math.abs(i.potential - 0.45) < 1e-9));
// 自定义种类 ice:风场势+大尺度+冰色
const ice = scatterPlan(dryField, {
  seed: 9909, bounds: { minX: -17, maxX: 17, minZ: -17, maxZ: 12 }, counts: {},
  kinds: {
    ice: {
      count: 300, geometry: 'rock', scale: [0.12, 0.52],
      tints: [0xcfe4f2, 0xf2f8fc],
      potential: combinePotentials([makeLeewardPotential([[-5, -4], [3, -6]], [0.8, 0.35]),
        () => 0.25]),
    },
  },
});
ok('自定义种类 ice 放满', ice.length === 300 && ice.every((i) => i.kind === 'ice'));
ok('kinds dose=0 bypass 空', scatterPlan(dryField, {
  dose: 0, kinds: { flower: { count: 10 } },
}).length === 0);
ok('内置种类表含 flower/tuft', !!SCATTER_KINDS.flower && !!SCATTER_KINDS.tuft);
// B weights/microAmp/maskFn
const wetFull = groundSurfaceAt(field, 2.3, 0, { dose: 1 });
const wetHalf = groundSurfaceAt(field, 2.3, 0, {
  dose: 1, weights: { moss: 0.5, wetMud: 0.5 },
});
ok('湿度暗带减半:weights 使湿岸变亮', wetHalf.color[1] > wetFull.color[1] + 0.01);
const masked = groundSurfaceAt(field, 5, -3, {
  dose: 1, maskFn: () => ({ color: 0xff0000, amount: 1 }),
});
ok('maskFn amount=1 全覆盖', Math.abs(masked.color[0] - 1) < 1e-9
  && masked.color[1] === 0 && masked.color[2] === 0);
const maskZero = groundSurfaceAt(field, 5, -3, {
  dose: 1, maskFn: () => ({ color: 0xff0000, amount: 0 }),
});
const maskNone = groundSurfaceAt(field, 5, -3, { dose: 1 });
ok('maskFn amount=0 等价无 mask(负对照)',
  JSON.stringify(maskZero.color) === JSON.stringify(maskNone.color));
let grainVar0 = 0, grainVar1 = 0;
for (let x = -6; x <= 6; x += 0.37) {
  grainVar0 += Math.abs(groundSurfaceAt(field, x, 1.1, { microAmp: 0 }).color[1]
    - groundSurfaceAt(field, x + 0.19, 1.1, { microAmp: 0 }).color[1]);
  grainVar1 += Math.abs(groundSurfaceAt(field, x, 1.1, { microAmp: 1 }).color[1]
    - groundSurfaceAt(field, x + 0.19, 1.1, { microAmp: 1 }).color[1]);
}
ok('microAmp=0 颗粒变异显著小于 amp=1', grainVar0 < grainVar1 * 0.6);
// pathBand:贴地形(负高不浮空)+无泡沫
const dipField = createEnvironmentField({ heightFn: () => -0.4 });
const pb = pathBandGeometry([[0, -5], [0, 5]], dipField, { inner: 0, outer: 1 });
ok('pathBand 贴地形负高+无泡沫', pb.foam === null
  && pb.positions.every((v, i) => i % 3 !== 1 || v < -0.3));
ok('pathBand dose=0 空', pathBandGeometry([[0, -5], [0, 5]], dipField,
  { dose: 0 }).positions.length === 0);
// C collar 正名+collarScale+plan.y
const collarPlan = contactPlan(
  [{ x: 0, z: 0, radius: 0.5, kind: 'collar', collarScale: 2 }],
  createEnvironmentField({ heightFn: () => 1.7 }), {});
ok('collar 无鳍+倍率+y 贴地', collarPlan[0].fins.length === 0
  && collarPlan[0].y === 1.7
  && collarPlan[0].collarRadius > 0.5 * 1.85 * 1.8);

// makeGroundMesh 位移/micro 振幅(富 fake:真平面网格)
class PosAttr {
  constructor(arr) { this.array = arr; this.count = arr.length / 3; }
  getX(i) { return this.array[i * 3]; }
  getY(i) { return this.array[i * 3 + 1]; }
  getZ(i) { return this.array[i * 3 + 2]; }
  setY(i, v) { this.array[i * 3 + 1] = v; }
}
class FakePlane extends FakeGeo {
  constructor(w, d, sx, sz) {
    super();
    const arr = [];
    for (let j = 0; j <= sz; j++) for (let i = 0; i <= sx; i++) {
      arr.push(-w / 2 + w * i / sx, 0, -d / 2 + d * j / sz);
    }
    this.attributes.position = new PosAttr(arr);
    this.index = { count: sx * sz * 6 };
  }
  rotateX() {}
}
class FakeInstanced extends FakeMesh {
  constructor(geo, mat, n) { super(geo, mat); this.count = n; this.isInstancedMesh = true; }
  setMatrixAt() {}
  setColorAt() {}
}
const RichTHREE = {
  ...FakeTHREE,
  MeshStandardMaterial: class {
    constructor(o) { Object.assign(this, o); this.userData = {}; }
  },
  PlaneGeometry: FakePlane,
  InstancedMesh: FakeInstanced,
  Object3D: class {
    constructor() {
      this.position = { set() {} }; this.rotation = { set() {} };
      this.scale = { set() {} }; this.matrix = {};
    }
    updateMatrix() {}
  },
  Color: class {
    constructor(hex) { this.hex = hex; }
    setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; }
  },
  SphereGeometry: class extends FakeGeo {
    constructor() { super(); this.index = { count: 300 }; this.attributes.position = { count: 77 }; }
  },
  IcosahedronGeometry: class extends FakeGeo {
    constructor() { super(); this.index = { count: 60 }; this.attributes.position = { count: 42 }; }
  },
  ConeGeometry: class extends FakeGeo {
    constructor() { super(); this.index = { count: 30 }; this.attributes.position = { count: 12 }; }
  },
};
const hillField = createEnvironmentField({
  heightFn: (x, z) => x * 0.1 + z * 0.05, moistureBase: 0.3,
});
const gm = makeGroundMesh(RichTHREE, hillField, { width: 20, depth: 20, segX: 4, segZ: 4 });
const gp = gm.geometry.attributes.position;
let dispOk = true;
for (let i = 0; i < gp.count; i++) {
  if (Math.abs(gp.getY(i) - (gp.getX(i) * 0.1 + gp.getZ(i) * 0.05)) > 1e-9) dispOk = false;
}
ok('makeGroundMesh 按 heightFn 位移', dispOk && gm.userData.stats.displaced === true);
const gmFlat = makeGroundMesh(RichTHREE, hillField, {
  width: 20, depth: 20, segX: 4, segZ: 4, displace: false,
});
ok('displace:false 回旧平网(负对照)',
  gmFlat.geometry.attributes.position.array.every((v, i) => i % 3 !== 1 || v === 0));
const gmDose0 = makeGroundMesh(RichTHREE, hillField, {
  width: 20, depth: 20, segX: 4, segZ: 4, dose: 0,
});
ok('dose=0 位移保留+无注入', gmDose0.geometry.attributes.position.getY(24) !== 0
  && !gmDose0.material.onBeforeCompile);
const gmSnow = makeGroundMesh(RichTHREE, hillField, {
  width: 20, depth: 20, segX: 4, segZ: 4, microDetail: 0.15,
});
const fakeShader = {
  uniforms: {},
  vertexShader: '#include <common>\n#include <worldpos_vertex>',
  fragmentShader: '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>',
};
gmSnow.material.onBeforeCompile(fakeShader);
ok('microDetail 振幅进 uniform+shader', fakeShader.uniforms.uGroundMicro.value === 0.15
  && fakeShader.fragmentShader.includes('uGroundMicro')
  && gmSnow.material.userData.groundInjected === true);
const gmNoMicro = makeGroundMesh(RichTHREE, hillField, {
  width: 20, depth: 20, segX: 4, segZ: 4, microDetail: 0,
});
ok('microDetail:0 不注入(负对照)', !gmNoMicro.material.onBeforeCompile);
// makeScatterGroup 自定义种类/flower 两层/stats
ok('空间布局进入实例组装', makeScatterGroup(RichTHREE, mixed.items).userData.stats.draws === 3);
const sg = makeScatterGroup(RichTHREE, [...ice.slice(0, 10), ...flowerFloor.slice(0, 5)]);
ok('散布组装自定义种类+flower 两层 draw', sg.userData.stats.byKind.ice === 10
  && sg.userData.stats.byKind.flower === 5 && sg.userData.stats.draws === 3
  && sg.children.length === 3);
ok('散布组装空 items 零 draw', makeScatterGroup(RichTHREE, []).userData.stats.draws === 0);
// leafFlat 形制:2 tri 平叶 vs leaf 折 V 6 tri(银杏复测成本/读感档)
const flatLeaves = scatterPlan(field, {
  seed: 2202, bounds: { minX: -11, maxX: 11, minZ: -38, maxZ: 14 },
  counts: {}, kinds: { litter: { count: 50, geometry: 'leafFlat' } },
});
ok('leafFlat 种类注入', flatLeaves.length === 50
  && flatLeaves.every((i) => i.geometry === 'leafFlat'));
const sgFlat = makeScatterGroup(RichTHREE, flatLeaves);
const sgFold = makeScatterGroup(RichTHREE,
  flatLeaves.map((i) => ({ ...i, geometry: 'leaf' })));
ok('leafFlat 2 tri/片 vs leaf 6 tri/片',
  sgFlat.children[0].geometry.index.length === 6
  && sgFold.children[0].geometry.index.length === 18);

console.log(`ground-contact: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
