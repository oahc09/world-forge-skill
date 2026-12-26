// 直引补测批次B:detail 十件此前无直引单测的纯核/宿主件
// person-pose / proportion / reference-sampling / routing-precision /
// section-terrain / smooth-normals / style-unity / surface-relief /
// timber-kit / ui-restraint。
// 判据:解析值/不变量/边界归属/负对照,不抄实现阈值自证;THREE 用记录型 stub
// 只验几何接口契约(属性计数/索引偏移/实例缩放),不验渲染。PARTIAL:无实渲。
// 运行: node --test tests/coverage-batch-b.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  JOINT_LIMITS, jointCheck, contrapposto, comCheck, gaze,
} from '../adapters/threejs/detail/person-pose.js';
import {
  HEAD_UNITS, headUnits, partRatios, silhouetteTaper, proportionVerdict,
} from '../adapters/threejs/detail/proportion.js';
import {
  samplePalette, sampleValues, subjectBBox, declareTargets,
} from '../adapters/threejs/detail/reference-sampling.js';
import {
  ROUTES, routeScore, assetClosure,
} from '../adapters/threejs/detail/routing-precision.js';
import {
  STRATA, strataColor, terrainTop, sectionWalls, dioramaBlock,
} from '../adapters/threejs/detail/section-terrain.js';
import {
  smoothNormals, applySmoothNormals, CREASE_PRESETS,
} from '../adapters/threejs/detail/smooth-normals.js';
import {
  STYLE_AXES, STYLE_PRESETS, styleDistance, classifyStyle,
  unityVerdict, formMaterialClash,
} from '../adapters/threejs/detail/style-unity.js';
import {
  reliefTier, normalStrength, frequencyBands, texelUniformity,
} from '../adapters/threejs/detail/surface-relief.js';
import {
  timberWall, rafterRow, sidingRows, buildTimber, timberStats,
} from '../adapters/threejs/detail/timber-kit.js';
import {
  uiArea, hierarchy, textContrast, safeMargin, uiVerdict,
} from '../adapters/threejs/detail/ui-restraint.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const vecNear = (v, exp, eps = 1e-6) =>
  v.length === exp.length && v.every((x, i) => Math.abs(x - exp[i]) <= eps);

// ---- 记录型 THREE stub(只够接口契约,非渲染) ----
class Attr {
  constructor(array, itemSize) {
    this.array = array instanceof Float32Array ? array : new Float32Array(array);
    this.itemSize = itemSize;
    this.count = this.array.length / itemSize;
  }
}
class BufferGeometry {
  constructor() { this.attributes = {}; this.index = null; this.normalsComputed = false; }
  setAttribute(name, attr) { this.attributes[name] = attr; }
  setIndex(idx) { this.index = idx; }
  computeVertexNormals() { this.normalsComputed = true; }
}
class MeshStandardMaterial { constructor(opts) { this.opts = opts; } }
class Mesh { constructor(geometry, material) { this.geometry = geometry; this.material = material; } }
class BoxGeometry { constructor(w, h, d) { this.size = [w, h, d]; } }
class InstancedMesh {
  constructor(geometry, material, count) {
    this.geometry = geometry; this.material = material; this.count = count;
    this.matrices = []; this.colors = [];
  }
  // 真 THREE 把矩阵拷进 instanceMatrix 数组;stub 同样快照,否则复用同一 Matrix4 会串值
  setMatrixAt(i, m) { this.matrices[i] = { pos: [...m.pos], scale: [...m.scale], euler: m.euler && [...m.euler] }; }
  setColorAt(i, c) { this.colors[i] = c; }
}
class Vector3 {
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class Euler { set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
class Quaternion { setFromEuler(e) { this.euler = e; return this; } }
class Matrix4 {
  compose(v, q, sv) {
    this.pos = [v.x, v.y, v.z];
    this.scale = [sv.x, sv.y, sv.z];
    this.euler = q.euler ? [q.euler.x, q.euler.y, q.euler.z] : null;
    return this;
  }
}
class Color {
  constructor(hex) { this.hex = hex; this.factor = 1; }
  clone() { const c = new Color(this.hex); c.factor = this.factor; return c; }
  multiplyScalar(s) { this.factor *= s; return this; }
}
const THREE = {
  BufferGeometry, Float32BufferAttribute: Attr, MeshStandardMaterial, Mesh,
  BoxGeometry, InstancedMesh, Matrix4, Quaternion, Euler, Vector3, Color,
};

// ================= detail/person-pose =================
test('person-pose jointCheck:限位表自洽,边界含端点,越界逐关节列名', () => {
  for (const [k, [lo, hi]] of Object.entries(JOINT_LIMITS)) assert.ok(lo < hi, k);
  assert.equal(JOINT_LIMITS.elbow[0], 0, '肘不反折');
  assert.equal(JOINT_LIMITS.knee[0], 0, '膝不反折');
  // 全关节贴上限/下限均 OK(端点包含)
  const atMax = Object.fromEntries(
    Object.entries(JOINT_LIMITS).map(([k, [, hi]]) => [k, hi]));
  assert.deepEqual(jointCheck(atMax), { violations: [], verdict: 'OK' });
  const atMin = Object.fromEntries(
    Object.entries(JOINT_LIMITS).map(([k, [lo]]) => [k, lo]));
  assert.equal(jointCheck(atMin).verdict, 'OK');
  // 负对照:肘超 0.01 即 BROKEN 且只列肘
  assert.deepEqual(jointCheck({ elbow: 145.01, knee: 90 }),
    { violations: ['elbow'], verdict: 'BROKEN' });
  assert.deepEqual(jointCheck({ elbow: -1, neck: 71 }).violations,
    ['elbow', 'neck']);
  // 未登记关节不判(契约:表外关节调用方自理,不得误报)
  assert.equal(jointCheck({ wrist: 999 }).verdict, 'OK');
  assert.equal(jointCheck({}).verdict, 'OK');
});

test('person-pose contrapposto:反号+幅值带,站桩/同倾/扭曲负对照', () => {
  assert.equal(contrapposto(0, 0).verdict, 'STIFF');
  assert.equal(contrapposto(0.5, -0.5).verdict, 'STIFF', '幅值<1 仍站桩');
  assert.equal(contrapposto(5, -3).verdict, 'ALIVE');
  assert.equal(contrapposto(-5, 3).verdict, 'ALIVE', '左右镜像同判');
  assert.equal(contrapposto(5, 3).verdict, 'LEANING', '同号=整体倾斜非对立式');
  assert.equal(contrapposto(12, -5).verdict, 'TWISTED');
  assert.equal(contrapposto(10, -10).verdict, 'ALIVE', '幅值=10 为带内端点');
  assert.equal(contrapposto(10.01, -1).verdict, 'TWISTED');
  assert.equal(contrapposto(1, -0.5).verdict, 'ALIVE', '幅值=1 脱离站桩');
});

test('person-pose comCheck:支撑区含端点,左右脚序无关,行走余量有界', () => {
  assert.equal(comCheck(0, -0.2, 0.2).verdict, 'BALANCED');
  assert.equal(comCheck(0.2, -0.2, 0.2).verdict, 'BALANCED', '投影贴脚边仍平衡');
  assert.equal(comCheck(0.21, -0.2, 0.2).verdict, 'FALLING');
  assert.equal(comCheck(0.1, 0.2, -0.2).verdict, 'BALANCED', '脚序交换不变');
  // 行走单脚期余量 0.25:0.45=0.2+0.25 贴边平衡,再外必倒
  assert.equal(comCheck(0.45, -0.2, 0.2, true).verdict, 'BALANCED');
  assert.equal(comCheck(0.46, -0.2, 0.2, true).verdict, 'FALLING');
  assert.equal(comCheck(0.45, -0.2, 0.2, false).verdict, 'FALLING',
    '静止不享行走余量(负对照)');
});

test('person-pose gaze:环绕角距解析值,25 度端点', () => {
  assert.deepEqual(gaze(350, 10), { offset: 20, verdict: 'LOCKED' },
    '跨 0 度环绕取小角');
  assert.deepEqual(gaze(10, 350), { offset: 20, verdict: 'LOCKED' }, '对称');
  assert.deepEqual(gaze(0, 180), { offset: 180, verdict: 'LOST' });
  assert.equal(gaze(0, 25).verdict, 'LOCKED');
  assert.equal(gaze(0, 25.1).verdict, 'LOST');
  assert.equal(gaze(720, 0).offset, 0, '整圈等价');
});

// ================= detail/proportion =================
test('proportion headUnits:头身比解析值与各 kind 带宽端点', () => {
  for (const [k, [lo, hi]] of Object.entries(HEAD_UNITS)) assert.ok(lo < hi, k);
  assert.deepEqual(headUnits(175, 25), { units: 7, verdict: 'OK' });
  assert.equal(headUnits(187.5, 25).verdict, 'OK', '7.5 为 adult 上端点');
  assert.equal(headUnits(174, 25).verdict, 'BIG_HEAD');
  assert.equal(headUnits(188, 25).verdict, 'PIN_HEAD');
  assert.equal(headUnits(120, 25, 'child').verdict, 'OK', '4.8 头身=儿童带');
  assert.equal(headUnits(120, 25, 'adult').verdict, 'BIG_HEAD',
    '同身材按成人带判大头(kind 不可混)');
  assert.equal(headUnits(62.5, 25, 'chibi').verdict, 'OK');
  assert.equal(headUnits(175, 25, 'unknown-kind').verdict, 'OK',
    '未知 kind 回退 adult 带');
  // 尺度不变性:身高头高同倍缩放 units 不变
  assert.equal(headUnits(350, 50).units, headUnits(175, 25).units);
});

test('proportion partRatios:部件比带宽端点,未知键跳过', () => {
  const ok = partRatios({ shoulderH: 0.25, waistShoulder: 0.7, legH: 0.48 });
  assert.equal(ok.verdict, 'OK');
  assert.ok(Object.values(ok.parts).every(p => p.ok));
  assert.equal(partRatios({ shoulderH: 0.22 }).verdict, 'OK', '下端点含');
  assert.equal(partRatios({ shoulderH: 0.28 }).verdict, 'OK', '上端点含');
  const off = partRatios({ shoulderH: 0.35, legH: 0.48 });
  assert.equal(off.verdict, 'OFF');
  assert.equal(off.parts.shoulderH.ok, false);
  assert.equal(off.parts.legH.ok, true, '只标坏件,不连坐');
  assert.equal(partRatios({ bodyShoulderH: 1.25 }).verdict, 'OK', '动物体长带');
  assert.deepEqual(partRatios({ tailH: 9 }), { parts: {}, verdict: 'OK' },
    '表外键跳过不误报');
});

test('proportion silhouetteTaper:恒宽=团块,单调=圆筒,有峰谷=收分', () => {
  assert.deepEqual(silhouetteTaper([1, 1]),
    { verdict: 'TOO_FEW' }, '少于 3 采样不判');
  const blob = silhouetteTaper([0.4, 0.4, 0.4, 0.4]);
  assert.equal(blob.contrast, 0);
  assert.equal(blob.verdict, 'BLOB');
  const tube = silhouetteTaper([0.2, 0.3, 0.4, 0.5]);
  assert.equal(tube.turns, 0, '单调无转向');
  assert.ok(near(tube.contrast, 0.6, 1e-9), '(max-min)/max 解析值');
  assert.equal(tube.verdict, 'TUBE');
  // 肩宽-腰窄-髋宽-踝窄:两次转向
  const shaped = silhouetteTaper([0.44, 0.3, 0.38, 0.16]);
  assert.equal(shaped.turns, 2);
  assert.equal(shaped.verdict, 'SHAPED');
  // 对比不足先于转向判:有峰谷但幅值<12% 仍团块
  assert.equal(silhouetteTaper([1, 0.95, 1, 0.95]).verdict, 'BLOB');
});

test('proportion proportionVerdict:任一坏件 FAIL,圆筒不单独否决', () => {
  const pass = proportionVerdict({
    height: 175, headH: 25,
    ratios: { shoulderH: 0.25 }, widths: [0.44, 0.3, 0.38, 0.16],
  });
  assert.equal(pass.verdict, 'PASS');
  assert.equal(proportionVerdict({ height: 120, headH: 25 }).verdict, 'FAIL',
    '大头单独否决');
  assert.equal(proportionVerdict({
    height: 175, headH: 25, widths: [0.4, 0.4, 0.4],
  }).verdict, 'FAIL', '团块轮廓单独否决');
  assert.equal(proportionVerdict({
    height: 175, headH: 25, ratios: { shoulderH: 0.4 },
  }).verdict, 'FAIL', '部件比 OFF 单独否决');
  // 现行契约:TUBE 只警告不否决(与 BLOB 区分),锁定防静默改口径
  assert.equal(proportionVerdict({
    height: 175, headH: 25, widths: [0.2, 0.3, 0.4, 0.5],
  }).verdict, 'PASS');
  const bare = proportionVerdict({ height: 175, headH: 25 });
  assert.equal(bare.parts, null);
  assert.equal(bare.silhouette, null);
});

// ================= detail/reference-sampling =================
const rgbaOf = pixels => pixels.flat();
const solid = (n, [r, g, b, a = 255]) =>
  rgbaOf(Array.from({ length: n }, () => [r, g, b, a]));

test('reference-sampling samplePalette:纯色解析靶,份额和=1,透明跳过', () => {
  const red = samplePalette(solid(8, [255, 0, 0]), { step: 1 });
  assert.equal(red.sampled, 8);
  assert.equal(red.palette.length, 1);
  assert.deepEqual(red.palette[0],
    { bucket: '0', share: 1, rgb: [255, 0, 0], h: 0, s: 1, l: 0.5 });
  // 红蓝各半:份额各 0.5 且和为 1,蓝 hue=240 落 8 号桶
  const half = samplePalette(
    [...solid(4, [255, 0, 0]), ...solid(4, [0, 0, 255])], { step: 1 });
  assert.equal(half.palette.length, 2);
  assert.ok(near(half.palette.reduce((s, p) => s + p.share, 0), 1, 1e-9));
  const blue = half.palette.find(p => p.bucket === '8');
  assert.deepEqual(blue.rgb, [0, 0, 255]);
  assert.equal(blue.h, 240);
  assert.equal(blue.share, 0.5);
  // 低饱和灰入 neutral 桶,不冒充色相
  const gray = samplePalette(solid(4, [128, 128, 128]), { step: 1 });
  assert.equal(gray.palette[0].bucket, 'neutral');
  assert.equal(gray.palette[0].s, 0);
  assert.equal(gray.palette[0].l, 0.502);
  // alpha<16 不计数;全透明=EMPTY 负对照
  const ghost = samplePalette(
    [...solid(4, [255, 0, 0, 0]), ...solid(2, [0, 0, 255])], { step: 1 });
  assert.equal(ghost.sampled, 2);
  assert.equal(ghost.palette[0].bucket, '8');
  assert.deepEqual(samplePalette(solid(4, [255, 0, 0, 0]), { step: 1 }),
    { palette: [], verdict: 'EMPTY' });
  // k 截断取份额前 k
  assert.equal(samplePalette(
    [...solid(4, [255, 0, 0]), ...solid(4, [0, 0, 255])],
    { step: 1, k: 1 }).palette.length, 1);
});

test('reference-sampling sampleValues:亮度解析值/分带/中位', () => {
  // 纯红线性亮度=0.2126(Rec.709 红系数),落中带且份额 1=塌陷
  const red = sampleValues(solid(4, [255, 0, 0]), { step: 1 });
  assert.equal(red.mean, 0.2126);
  assert.equal(red.median, 0.2126);
  assert.equal(red.bands.mid, 1);
  assert.equal(red.bands.verdict, 'COLLAPSED');
  // 黑白各半:均值 0.5,暗/亮带各半不塌陷
  const bw = sampleValues(
    [...solid(2, [0, 0, 0]), ...solid(2, [255, 255, 255])], { step: 1 });
  assert.equal(bw.mean, 0.5);
  assert.equal(bw.bands.dark, 0.5);
  assert.equal(bw.bands.bright, 0.5);
  assert.equal(bw.bands.verdict, 'OK');
  assert.equal(bw.n, 4);
  assert.deepEqual(sampleValues(solid(2, [0, 0, 0, 0]), { step: 1 }),
    { verdict: 'EMPTY' });
});

test('reference-sampling subjectBBox:已知色块包围盒解析值,均匀图无主体', () => {
  // 10x10 白底,黑块 x∈[2,5] y∈[3,6]
  const w = 10, h = 10, px = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    px.push(...(x >= 2 && x <= 5 && y >= 3 && y <= 6
      ? [0, 0, 0, 255] : [255, 255, 255, 255]));
  const box = subjectBBox(px, w, h, { step: 1 });
  assert.deepEqual(box.bbox, { x0: 0.2, y0: 0.3, x1: 0.5, y1: 0.6 });
  assert.equal(box.cx, 0.35);
  assert.equal(box.cy, 0.45);
  assert.equal(box.share, 0.09, '(0.5-0.2)*(0.6-0.3) 解析值');
  assert.deepEqual(subjectBBox(solid(100, [200, 200, 200]), 10, 10, { step: 1 }),
    { verdict: 'NO_SUBJECT' }, '均匀图不编造主体(负对照)');
});

test('reference-sampling declareTargets:靶对象组装与空图负对照', () => {
  const w = 16, h = 16, px = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    px.push(...(x >= 4 && x < 12 && y >= 4 && y < 12
      ? [0, 0, 0, 255] : [255, 255, 255, 255]));
  const t = declareTargets(px, w, h);
  assert.equal(t.verdict, 'OK');
  assert.equal(t.source, 'reference-sampling');
  assert.ok(t.palette.length >= 1);
  assert.ok(t.anchor && near(t.anchor.cx, 0.5, 0.08) && t.anchor.share > 0,
    '锚点在图心附近');
  assert.ok(t.meanLuminance > 0 && t.meanLuminance < 1);
  const empty = declareTargets(solid(256, [0, 0, 0, 0]), 16, 16);
  assert.equal(empty.verdict, 'EMPTY');
  assert.equal(empty.anchor, null);
});

// ================= detail/routing-precision =================
test('routing-precision routeScore:命中计数/置信解析值/大小写无关', () => {
  const ids = ROUTES.map(r => r.id);
  assert.equal(new Set(ids).size, ids.length, '路由 id 唯一');
  for (const r of ROUTES) {
    assert.ok(r.keys.length > 0 && r.assets.length > 0 && r.form, r.id);
  }
  // 雪山+地形+mountain=3 命中(山被雪山跨度占用不重复计,2026-12-26修复)
  const land = routeScore('雪山地形 mountain');
  assert.equal(land.routes[0].id, 'landscape');
  assert.equal(land.routes[0].hits, 3);
  assert.equal(land.confidence, 1);
  assert.equal(land.verdict, 'CONFIDENT');
  // camera+watch=2 vs mountain=1,置信 2/3
  const mix = routeScore('CAMERA watch mountain');
  assert.equal(mix.routes[0].id, 'product', '英文词大小写无关');
  assert.equal(mix.confidence, 0.667);
  assert.equal(mix.ambiguous, false);
  assert.equal(mix.verdict, 'CONFIDENT');
  // 命中数降序不变量
  const hits = mix.routes.map(r => r.hits);
  assert.deepEqual(hits, [...hits].sort((a, b) => b - a));
});

test('routing-precision routeScore:无路由/歧义/弱近邻三负对照', () => {
  assert.deepEqual(routeScore('xyzzy plugh'),
    { routes: [], confidence: 0, verdict: 'NO_ROUTE_MEASURE_FIRST' },
    '无命中不硬套形式词');
  const amb = routeScore('camera mountain');
  assert.equal(amb.ambiguous, true, '前二差 0<0.15');
  assert.equal(amb.verdict, 'AMBIGUOUS_DECLARE_BOTH');
  // product2 + 三路各1:置信 0.4<0.5 且前二差比 0.2 不歧义
  const weak = routeScore('camera watch mountain ocean town');
  assert.equal(weak.confidence, 0.4);
  assert.equal(weak.ambiguous, false);
  assert.equal(weak.verdict, 'WEAK_NEAREST_NEIGHBOR');
  // 词界修复(2026-12-26):build/guide 不再误认 ui,真 ui 不误杀
  assert.equal(routeScore('build').verdict, 'NO_ROUTE_MEASURE_FIRST');
  assert.equal(routeScore('guide').verdict, 'NO_ROUTE_MEASURE_FIRST');
  assert.equal(routeScore('ui 面板').routes[0].id, 'ui');
});

test('routing-precision assetClosure:去重且主路由资产在前', () => {
  const r = routeScore('mountain ocean 浮岛');
  assert.deepEqual(r.routes.map(x => x.id), ['landscape', 'water', 'diorama']);
  // section-terrain 被 landscape 与 diorama 共用,只出现一次且在首位
  // 全路径版(2026-12-26):declare 可直接抄,裸名不再出现
  assert.deepEqual(assetClosure(r), [
    'detail/section-terrain.js', 'systems/vegetation-system.js', 'systems/skybox.js',
    'systems/water-system.js', 'helpers/reflector.js', 'detail/caustics.js',
    'detail/instance-gradient.js',
  ]);
  assert.deepEqual(assetClosure(routeScore('xyzzy')), []);
});

// ================= detail/section-terrain =================
test('section-terrain STRATA/strataColor:厚度归一,层色锚点抗扰动', () => {
  assert.ok(near(STRATA.reduce((s, [, , th]) => s + th, 0), 1, 1e-9),
    '层厚占比和=1');
  for (const [, c] of STRATA)
    assert.ok(c.every(v => v >= 0 && v <= 1), '层色在 [0,1]');
  // 扰动幅值 ±0.03:表层/砂岩中段/基岩深处锚点不被层界噪声翻转
  for (const [u, seed] of [[0, 0], [0.7, 3], [0.3, 9]]) {
    assert.deepEqual(strataColor(0, seed, u), STRATA[0][1], 't=0 表土');
    assert.deepEqual(strataColor(0.55, seed, u), STRATA[2][1], 't=0.55 砂岩');
    assert.deepEqual(strataColor(0.99, seed, u), STRATA[3][1], 't=0.99 基岩');
  }
  assert.deepEqual(strataColor(0.3, 5, 0.4), strataColor(0.3, 5, 0.4),
    '同参确定性');
});

test('section-terrain terrainTop:网格计数/平坦草色/陡坡岩色/确定性', () => {
  const flat = terrainTop({ size: 10, seg: 4, hFn: () => 2 });
  assert.equal(flat.positions.length, 25 * 3);
  assert.equal(flat.colors.length, 25 * 3);
  assert.equal(flat.indices.length, 4 * 4 * 6);
  assert.ok(flat.heights.every(y => y === 2));
  assert.ok(flat.indices.every(i => i >= 0 && i < 25), '索引不越界');
  // 首行 x 从 -5 到 5 单调,z=-5
  assert.equal(flat.positions[0], -5);
  assert.equal(flat.positions[2], -5);
  assert.equal(flat.positions[4 * 3], 5);
  // 平坦坡度 0 全草色:颜色/草色三通道同倍率(只乘明暗扰动)
  const grass = [0.35, 0.62, 0.3];
  const c0 = flat.colors.slice(0, 3);
  const ratios = c0.map((v, i) => v / grass[i]);
  assert.ok(near(ratios[0], ratios[1], 1e-9) && near(ratios[1], ratios[2], 1e-9));
  assert.ok(ratios[0] >= 0.92 && ratios[0] <= 1.08, '扰动倍率有界');
  // h=2x 坡度=2>0.9 全岩色(中心顶点验)
  const steep = terrainTop({ size: 10, seg: 4, hFn: x => 2 * x });
  const rock = [0.45, 0.44, 0.46];
  const cc = steep.colors.slice(12 * 3, 12 * 3 + 3);
  const rr = cc.map((v, i) => v / rock[i]);
  assert.ok(near(rr[0], rr[1], 1e-9) && near(rr[1], rr[2], 1e-9),
    '陡坡判岩非草(负对照)');
  // 缺省 fbm 高度场同种子确定、有限
  const a = terrainTop({ seg: 8, seed: 7 }), b = terrainTop({ seg: 8, seed: 7 });
  assert.deepEqual(a.heights, b.heights);
  assert.ok(a.heights.every(Number.isFinite));
});

test('section-terrain sectionWalls:四壁计数/垂深/底部收分/绕序', () => {
  const top = terrainTop({ size: 4, seg: 2, hFn: () => 2 });
  const walls = sectionWalls(top, { depth: 4, rows: 2 });
  assert.equal(walls.positions.length, 4 * 3 * 3 * 3, '4壁×(rows+1)×(seg+1) 顶点');
  assert.equal(walls.indices.length, 4 * 2 * 2 * 6);
  assert.ok(walls.indices.every(i => i >= 0 && i < 36));
  // 北壁首顶点=顶面西北角(-2,2,-2),顶行色=表土
  assert.ok(vecNear(walls.positions.slice(0, 3), [-2, 2, -2]));
  assert.deepEqual(walls.colors.slice(0, 3), STRATA[0][1]);
  // 北壁底行首顶点:y=2-4=-2,x/z 按 taper=1-0.12 收分
  const bottom = walls.positions.slice(6 * 3, 6 * 3 + 3);
  assert.ok(vecNear(bottom, [-2 * 0.88, -2, -2 * 0.88], 1e-9));
  // 绕序:北壁首三角 [0,1,3],南壁(base=9)反绕 [9,12,10]
  assert.deepEqual(walls.indices.slice(0, 3), [0, 1, 3]);
  assert.deepEqual(walls.indices.slice(24, 27), [9, 12, 10]);
});

test('section-terrain dioramaBlock:THREE 合并契约与 topHeight 双线性', () => {
  const { mesh, topHeight } = dioramaBlock(THREE,
    { size: 10, seg: 4, rows: 2, depth: 4, hFn: () => 2 });
  const g = mesh.geometry;
  assert.equal(g.attributes.position.count, 25 + 60, '顶面+四壁顶点数');
  assert.equal(g.attributes.color.count, 85);
  assert.equal(g.index.length, 96 + 192);
  assert.ok(Math.max(...g.index) < 85, '合并索引不越界');
  assert.ok(Math.min(...g.index.slice(96)) >= 25, '壁索引已加顶面偏移');
  assert.equal(g.normalsComputed, true);
  assert.equal(mesh.material.opts.vertexColors, true);
  assert.equal(mesh.receiveShadow, true);
  assert.equal(topHeight(0, 0), 2);
  assert.equal(topHeight(100, 100), 2, '界外钳制不外推');
  // 线性高度场双线性精确复现:h=x+2z
  const lin = dioramaBlock(THREE,
    { size: 8, seg: 4, hFn: (x, z) => x + 2 * z });
  assert.ok(near(lin.topHeight(1, 1), 3, 1e-9));
  assert.ok(near(lin.topHeight(-4, -4), -12, 1e-9));
  assert.ok(near(lin.topHeight(0.3, -1.7), 0.3 - 3.4, 1e-9));
});

// ================= detail/smooth-normals =================
const FOLD_POS = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1];
const FOLD_IDX = [0, 1, 2, 0, 1, 3]; // 面法线 +Z 与 -Y,共享边 AB

test('smooth-normals:单三角法线解析值,全平滑角度加权对角', () => {
  const one = smoothNormals([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2]);
  for (let i = 0; i < 3; i++)
    assert.ok(vecNear([...one.slice(i * 3, i * 3 + 3)], [0, 0, 1], 1e-6));
  const n = smoothNormals(FOLD_POS, FOLD_IDX);
  const d = Math.SQRT1_2;
  // 共享顶点两面角权重相等(90°/45°)→ (0,-1,1)/√2;独占顶点保持面法线
  assert.ok(vecNear([...n.slice(0, 3)], [0, -d, d], 1e-6));
  assert.ok(vecNear([...n.slice(3, 6)], [0, -d, d], 1e-6));
  assert.ok(vecNear([...n.slice(6, 9)], [0, 0, 1], 1e-6));
  assert.ok(vecNear([...n.slice(9, 12)], [0, -1, 0], 1e-6));
  for (let i = 0; i < 4; i++)
    assert.ok(near(Math.hypot(...n.slice(i * 3, i * 3 + 3)), 1, 1e-6),
      '法线单位长不变量');
  // 绕序翻转法线反号(负对照:不是恒朝上)
  const flip = smoothNormals([0, 0, 0, 0, 1, 0, 1, 0, 0], [0, 1, 2]);
  assert.ok(vecNear([...flip.slice(0, 3)], [0, 0, -1], 1e-6));
});

test('smooth-normals:折痕角保留硬边,90 度边界归属', () => {
  // 接缝拆分顶点(同位置两份):折痕 40° 不合并,180° 合并
  const pos = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const idx = [0, 1, 2, 3, 4, 5];
  const hard = smoothNormals(pos, idx, { creaseDeg: 40 });
  assert.ok(vecNear([...hard.slice(0, 3)], [0, 0, 1], 1e-6), '硬边侧 A 保持 +Z');
  assert.ok(vecNear([...hard.slice(9, 12)], [0, -1, 0], 1e-6), '硬边侧 A′ 保持 -Y');
  const soft = smoothNormals(pos, idx, { creaseDeg: 180 });
  const d = Math.SQRT1_2;
  assert.ok(vecNear([...soft.slice(0, 3)], [0, -d, d], 1e-6));
  assert.ok(vecNear([...soft.slice(9, 12)], [0, -d, d], 1e-6),
    '全平滑接缝两份一致');
  // 两面夹角恰 90°:crease=90 不合并(dot<cos90),91 合并
  assert.ok(vecNear(
    [...smoothNormals(pos, idx, { creaseDeg: 90 }).slice(0, 3)],
    [0, 0, 1], 1e-6));
  assert.ok(vecNear(
    [...smoothNormals(pos, idx, { creaseDeg: 91 }).slice(0, 3)],
    [0, -d, d], 1e-6));
  // 预设序:机械<建筑<岩石<布料<有机=180
  assert.ok(CREASE_PRESETS.machine < CREASE_PRESETS.building
    && CREASE_PRESETS.building < CREASE_PRESETS.rock
    && CREASE_PRESETS.rock < CREASE_PRESETS.cloth
    && CREASE_PRESETS.cloth < CREASE_PRESETS.organic
    && CREASE_PRESETS.organic === 180);
});

test('smooth-normals:退化三角不产 NaN,applySmoothNormals 双路契约', () => {
  const degen = smoothNormals([0, 0, 0, 1, 0, 0, 2, 0, 0], [0, 1, 2]);
  assert.ok([...degen].every(Number.isFinite), '共线退化面法线有限(零向量)');
  assert.ok([...degen].every(v => v === 0));
  const mkGeo = index => ({
    attributes: { position: new Attr(FOLD_POS, 3) },
    index,
    setAttribute(name, attr) { this.attributes[name] = attr; },
  });
  const indexed = mkGeo({ array: FOLD_IDX });
  assert.equal(applySmoothNormals(indexed), indexed, '原地写回并返回同一几何');
  assert.equal(indexed.attributes.normal.count, 4);
  const d = Math.SQRT1_2;
  assert.ok(vecNear([...indexed.attributes.normal.array.slice(0, 3)],
    [0, -d, d], 1e-6));
  // non-indexed:顺序索引,每面独占顶点=面法线
  const soup = {
    attributes: { position: new Attr([0, 0, 0, 1, 0, 0, 0, 1, 0], 3) },
    index: null,
    setAttribute(name, attr) { this.attributes[name] = attr; },
  };
  applySmoothNormals(soup);
  assert.ok(vecNear([...soup.attributes.normal.array.slice(0, 3)],
    [0, 0, 1], 1e-6));
});

// ================= detail/style-unity =================
test('style-unity styleDistance:RMS 解析值/对称/缺轴默认中点', () => {
  const toon = STYLE_PRESETS.toon;
  assert.equal(styleDistance(toon, toon), 0, '自距为零');
  assert.equal(styleDistance(toon, STYLE_PRESETS.realistic),
    styleDistance(STYLE_PRESETS.realistic, toon), '对称');
  // 单轴差 0.6,其余相同:RMS=0.6/√6
  const shifted = { ...toon, realism: toon.realism + 0.6 };
  assert.ok(near(styleDistance(toon, shifted), 0.6 / Math.sqrt(6), 1e-4));
  assert.equal(styleDistance({}, {}), 0, '缺轴同默认 0.5 不产生假距离');
  assert.equal(STYLE_AXES.length, 6);
  for (const [name, p] of Object.entries(STYLE_PRESETS))
    for (const k of STYLE_AXES)
      assert.ok(p[k] >= 0 && p[k] <= 1, `${name}.${k} 在 [0,1]`);
});

test('style-unity classifyStyle:预设自归属/近邻/无主语言负对照', () => {
  for (const [name, p] of Object.entries(STYLE_PRESETS)) {
    const c = classifyStyle(p);
    assert.equal(c.preset, name);
    assert.equal(c.distance, 0);
    assert.equal(c.verdict, 'ON_LANGUAGE');
  }
  const nearToon = classifyStyle(
    { ...STYLE_PRESETS.toon, realism: STYLE_PRESETS.toon.realism + 0.4 });
  assert.equal(nearToon.preset, 'toon');
  assert.equal(nearToon.verdict, 'NEAR', '距 0.163 落 (0.12,0.28]');
  const zero = Object.fromEntries(STYLE_AXES.map(k => [k, 0]));
  assert.equal(classifyStyle(zero).verdict, 'ORPHAN', '全零向量无主语言');
  const one = Object.fromEntries(STYLE_AXES.map(k => [k, 1]));
  assert.equal(classifyStyle(one).verdict, 'ORPHAN', '全一向量无主语言');
});

test('style-unity unityVerdict:一件混搭即 FAIL 不取平均,漂移带', () => {
  const target = STYLE_PRESETS.toon;
  const unified = unityVerdict(
    [{ name: 'a', vec: target }, { name: 'b', vec: { ...target } }], target);
  assert.deepEqual(unified,
    { maxDistance: 0, offenders: [], verdict: 'UNIFIED' });
  // 9 件合规+1 件写实混入:平均会被稀释,最大值判读必须抓出
  const parts = Array.from({ length: 9 }, (_, i) => ({ name: `ok${i}`, vec: target }));
  parts.push({ name: 'realistic-prop', vec: STYLE_PRESETS.realistic });
  const mixed = unityVerdict(parts, target);
  assert.equal(mixed.verdict, 'MIXED_LANGUAGE');
  assert.deepEqual(mixed.offenders, ['realistic-prop']);
  assert.ok(mixed.maxDistance > 0.28);
  // 单轴偏 0.49→距≈0.20:无 offender 但超 0.18 漂移
  const drift = unityVerdict(
    [{ name: 'a', vec: { ...target, realism: target.realism + 0.49 } }], target);
  assert.equal(drift.verdict, 'DRIFTING');
  assert.deepEqual(drift.offenders, []);
  // 空场真空 UNIFIED(契约锁定:无件不判混搭)
  assert.equal(unityVerdict([], target).verdict, 'UNIFIED');
});

test('style-unity formMaterialClash:realism 差带宽端点', () => {
  assert.deepEqual(formMaterialClash({ realism: 0.15 }, { realism: 0.9 }),
    { realismGap: 0.75, verdict: 'CLASH' }, '卡通形+写实材必混搭');
  assert.equal(formMaterialClash({ realism: 0.45 }, { realism: 0.9 }).verdict,
    'TENSE', '差=0.45 为 TENSE 端点');
  assert.equal(formMaterialClash({ realism: 0.449 }, { realism: 0.9 }).verdict,
    'CLASH');
  assert.equal(formMaterialClash({ realism: 0.61 }, { realism: 0.9 }).verdict,
    'OK', '差 0.29 在 OK 带内');
  assert.equal(formMaterialClash({ realism: 0.59 }, { realism: 0.9 }).verdict,
    'TENSE', '差 0.31 入 TENSE 带(0.9-0.6 浮点略超 0.3,不锁假端点)');
  assert.equal(formMaterialClash({}, {}).realismGap, 0, '缺省同中点无假冲突');
});

// ================= detail/surface-relief =================
test('surface-relief reliefTier:相对幅值分档端点与尺度不变性', () => {
  assert.equal(reliefTier(0.001, 1).tier, 'NORMAL_ONLY');
  assert.equal(reliefTier(0.002, 1).tier, 'NORMAL_BUMP', '0.2% 端点入中档');
  assert.equal(reliefTier(0.019, 1).tier, 'NORMAL_BUMP');
  assert.equal(reliefTier(0.02, 1).tier, 'GEOMETRY', '2% 端点须真几何');
  assert.equal(reliefTier(0.1, 1).tier, 'GEOMETRY');
  // 同比例不同绝对尺度同档
  assert.equal(reliefTier(0.02, 10).tier, reliefTier(0.002, 1).tier);
  assert.equal(reliefTier(1, 50).ratio, 0.02);
});

test('surface-relief normalStrength:粗糙衰减解析值/单调/钳制', () => {
  assert.equal(normalStrength(1, 0), 1);
  assert.equal(normalStrength(1, 0.5), 0.7, '1*(1-0.5*0.6) 解析值');
  assert.equal(normalStrength(1, 1), 0.4);
  assert.ok(normalStrength(1, 0.2) > normalStrength(1, 0.8),
    '越粗法线强度越低');
  assert.equal(normalStrength(3, 0), 2, '上钳 2');
  assert.equal(normalStrength(0.1, 1), 0.2, '下钳 0.2');
  assert.equal(normalStrength(), 0.7, '缺省 base=1 rough=0.5');
});

test('surface-relief frequencyBands:份额归一/缺中带/微带过强优先级', () => {
  const ok = frequencyBands({ macro: 1, mid: 1, micro: 1 });
  assert.equal(ok.verdict, 'OK');
  assert.ok(near(ok.share.macro + ok.share.mid + ok.share.micro, 0.99, 0.02),
    '份额和≈1(两位舍入)');
  assert.equal(frequencyBands({ macro: 8, mid: 1, micro: 1 }).verdict,
    'NO_MID_PLASTIC', '中带 0.1<0.15=塑料');
  assert.equal(frequencyBands({ macro: 2, mid: 2, micro: 6 }).verdict,
    'NOISY', '微带 0.6>0.45=噪点');
  // 缺中带优先于噪点判读(先补结构再谈降噪)
  assert.equal(frequencyBands({ macro: 0, mid: 1, micro: 9 }).verdict,
    'NO_MID_PLASTIC');
  assert.equal(frequencyBands({ macro: 0, mid: 0, micro: 0 }).verdict,
    'NO_MID_PLASTIC', '全零不除零崩溃');
});

test('surface-relief texelUniformity:密度解析值,比值 2 端点', () => {
  const ok = texelUniformity(
    [{ tex: 1024, meters: 2 }, { tex: 512, meters: 1 }]);
  assert.deepEqual(ok.densities, [512, 512]);
  assert.equal(ok.ratio, 1);
  assert.equal(ok.verdict, 'OK');
  assert.equal(texelUniformity(
    [{ tex: 1024, meters: 1 }, { tex: 512, meters: 1 }]).verdict,
  'OK', '比值=2 为端点');
  const bad = texelUniformity(
    [{ tex: 2048, meters: 1 }, { tex: 512, meters: 1 }]);
  assert.equal(bad.ratio, 4);
  assert.equal(bad.verdict, 'MISMATCH');
  assert.equal(texelUniformity([{ tex: 256, meters: 1 }]).ratio, 1,
    '单件自洽');
});

// ================= detail/timber-kit =================
test('timber-kit timberWall:缺省构件计数/柱位/梁高/斜撑解析值', () => {
  const parts = timberWall();
  assert.deepEqual(timberStats(parts), { post: 5, beam: 3, brace: 4 });
  const posts = parts.filter(p => p.kind === 'post');
  assert.deepEqual(posts.map(p => +p.pos[0].toFixed(6)), [-3.6, -1.8, 0, 1.8, 3.6],
    '柱距 1.8m 等距');
  assert.ok(posts.every(p => p.len === 2.7 && p.section === 0.14
    && p.pos[1] === 1.35));
  const beams = parts.filter(p => p.kind === 'beam');
  assert.deepEqual(beams.map(p => p.pos[1]), [0.12, 2.7 * 0.55, 2.6]);
  assert.ok(beams.every(p => p.len === 7.2));
  const braces = parts.filter(p => p.kind === 'brace');
  const diag = Math.hypot(1.8, 2.7 * 0.45);
  assert.ok(braces.every(p => near(p.len, diag, 1e-9)), '斜撑长=勾股解析值');
  // 斜撑倾角交替反号
  const angs = braces.map(p => p.rot[2] - Math.PI / 2);
  assert.ok(angs[0] < 0 && angs[1] > 0 && near(angs[0], -angs[1], 1e-9));
  assert.ok(parts.every(p => p.shade >= 0.9 && p.shade <= 1.08),
    '逐件色差有界');
  // 同种子确定,异种子色差不同
  assert.deepEqual(timberWall({ seed: 5 }), timberWall({ seed: 5 }));
  assert.notDeepEqual(
    timberWall({ seed: 1 }).map(p => p.shade),
    timberWall({ seed: 2 }).map(p => p.shade));
  assert.equal(timberWall({ brace: false }).filter(p => p.kind === 'brace').length,
    0, 'brace=false 无斜撑');
});

test('timber-kit timberWall openings:洞口跳柱/框件/窗棂计数', () => {
  const parts = timberWall({ openings: [{ x: 0, w: 1.8, h: 1.2, sill: 0.9 }] });
  assert.deepEqual(timberStats(parts),
    { post: 6, beam: 5, brace: 2, mullion: 3 });
  const postXs = parts.filter(p => p.kind === 'post').map(p => p.pos[0]);
  assert.ok(!postXs.includes(0), '洞口中心不立整柱');
  assert.ok(postXs.includes(-0.9) && postXs.includes(0.9), '洞边框柱补位');
  const mullions = parts.filter(p => p.kind === 'mullion');
  assert.deepEqual(mullions.map(p => +p.pos[0].toFixed(2)), [-0.45, 0, 0.45]);
  assert.ok(mullions.every(p => p.len === 1.2 && p.pos[1] === 1.5),
    '窗棂长=洞高,中心=sill+h/2');
  // 无 sill(门洞)不加窗台梁
  const door = timberWall({ openings: [{ x: 0, w: 0.9, h: 2.1 }] });
  assert.equal(timberStats(door).beam, 4, '3 墙梁+1 过梁,无窗台');
});

test('timber-kit rafterRow/sidingRows:椽数/檩条解析位/挂板行数', () => {
  const rafters = rafterRow();
  assert.deepEqual(timberStats(rafters), { rafter: 17, purlin: 3 },
    'floor(7.2/0.45)+1=17 椽');
  const r0 = rafters[0];
  assert.equal(r0.pos[0], -3.6);
  assert.ok(near(r0.len, 4.1, 1e-9), '椽长=坡长+檐挑');
  assert.equal(r0.rot[0], 0.6);
  const purlinMid = rafters.find(p => p.kind === 'purlin'
    && near(p.pos[1], Math.sin(0.6) * 3.4 * 0.5, 1e-9));
  assert.ok(purlinMid, '中檩 y=sin(pitch)*slopeLen*0.5');
  assert.ok(near(purlinMid.pos[2], -Math.cos(0.6) * 3.4 * 0.5 + 0.7, 1e-9));
  assert.ok(near(purlinMid.len, 7.5, 1e-9), '檩长=墙宽+0.3');
  const siding = sidingRows();
  assert.equal(siding.length, 18, 'y=0.09 起步距 0.1476 至 <2.7 共 18 行');
  assert.ok(siding.every(p => p.section === 0.18 && p.len === 7.2
    && p.shade >= 0.88 && p.shade <= 1.1 && p.tilt >= 0 && p.tilt <= 0.01));
  const ys = siding.map(p => p.pos[1]);
  assert.ok(ys.every((y, i) => i === 0 || y > ys[i - 1]), '行高单调递增');
  assert.deepEqual(sidingRows({ seed: 4 }), sidingRows({ seed: 4 }), '同种子确定');
});

test('timber-kit buildTimber:实例计数/缩放规则/色差乘子/阴影', () => {
  const parts = [
    { kind: 'post', pos: [1, 1.35, 0], rot: [0, 0, 0], len: 2.7, section: 0.14, shade: 0.95 },
    { kind: 'siding', pos: [0, 0.5, -0.03], rot: [0, 0, Math.PI / 2], len: 7.2, section: 0.18, shade: 1.05 },
  ];
  const mesh = buildTimber(THREE, parts, { color: 0x112233, rough: 0.5 });
  assert.equal(mesh.count, 2);
  assert.equal(mesh.material.opts.color, 0x112233);
  assert.equal(mesh.material.opts.roughness, 0.5);
  assert.equal(mesh.castShadow, true);
  assert.equal(mesh.receiveShadow, true);
  // 普通件缩放=(section,len,section);挂板=(len,section,0.025)
  assert.deepEqual(mesh.matrices[0].scale, [0.14, 2.7, 0.14]);
  assert.deepEqual(mesh.matrices[0].pos, [1, 1.35, 0]);
  assert.deepEqual(mesh.matrices[1].scale, [7.2, 0.18, 0.025]);
  assert.deepEqual(mesh.matrices[1].euler, [0, 0, Math.PI / 2]);
  assert.equal(mesh.colors[0].factor, 0.95, '实例色=木色×shade');
  assert.equal(mesh.colors[1].factor, 1.05);
  // 整墙构件表可直接实例化,计数守恒
  const wall = timberWall();
  assert.equal(buildTimber(THREE, wall).count, wall.length);
  assert.equal(Object.values(timberStats(wall)).reduce((s, n) => s + n, 0),
    wall.length, 'stats 计数和=构件总数');
});

// ================= detail/ui-restraint =================
test('ui-restraint uiArea/hierarchy:面积与层级带宽端点/优先级', () => {
  assert.equal(uiArea(0.15).verdict, 'OK');
  assert.equal(uiArea(0.1501).verdict, 'HEAVY');
  assert.equal(uiArea(0.25).verdict, 'HEAVY');
  assert.equal(uiArea(0.2501).verdict, 'TAKEOVER');
  assert.equal(uiArea(0).verdict, 'OK');
  assert.equal(hierarchy(3, 6).verdict, 'OK');
  assert.equal(hierarchy(4, 2).verdict, 'TOO_DEEP');
  assert.equal(hierarchy(3, 7).verdict, 'WALL_OF_TEXT');
  assert.equal(hierarchy(4, 9).verdict, 'TOO_DEEP', '层级优先于字墙判读');
});

test('ui-restraint textContrast:WCAG 比值解析值/对称/大字阈值', () => {
  assert.deepEqual(textContrast(1, 0), { ratio: 21, verdict: 'READABLE' },
    '(1+0.05)/(0+0.05)=21 解析值');
  assert.equal(textContrast(0, 1).ratio, 21, '前景背景对称');
  assert.deepEqual(textContrast(0.5, 0.5), { ratio: 1, verdict: 'ILLEGIBLE' },
    '同亮度不可读(负对照)');
  // ratio=3.5:正文不达 4.5,大字达 3
  assert.equal(textContrast(0.125, 0).ratio, 3.5);
  assert.equal(textContrast(0.125, 0).verdict, 'ILLEGIBLE');
  assert.equal(textContrast(0.125, 0, true).verdict, 'READABLE');
  // ratio 显示 4.5 的浮点真值 4.4999… 略低于阈值,不锁假端点;两侧取证
  assert.equal(textContrast(0.175, 0).ratio, 4.5);
  assert.equal(textContrast(0.17, 0).verdict, 'ILLEGIBLE', 'ratio 4.4');
  assert.equal(textContrast(0.18, 0).verdict, 'READABLE', 'ratio 4.6');
});

test('ui-restraint safeMargin/uiVerdict:单项失败即 FAIL 负对照组', () => {
  assert.equal(safeMargin(0.04).verdict, 'OK');
  assert.equal(safeMargin(0.039).verdict, 'EDGE_HUGGING');
  const good = { share: 0.1, levels: 2, textLines: 3, fgL: 1, bgL: 0, margin: 0.06 };
  assert.equal(uiVerdict(good).verdict, 'PASS');
  // 逐项单独破坏,其余合规,总判必须 FAIL(不许平均掩盖)
  for (const [name, patch] of Object.entries({
    area: { share: 0.2 },            // HEAVY 亦否决,不只 TAKEOVER
    hierarchy: { levels: 5 },
    contrast: { fgL: 0.5, bgL: 0.5 },
    margin: { margin: 0.01 },
  })) {
    assert.equal(uiVerdict({ ...good, ...patch }).verdict, 'FAIL',
      `单项 ${name} 坏即 FAIL`);
  }
  const v = uiVerdict(good);
  assert.equal(v.area.verdict, 'OK');
  assert.equal(v.contrast.verdict, 'READABLE');
});
