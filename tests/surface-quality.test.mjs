// surface-quality 单测: 规则球面 PASS / 退化 FAIL / 硬折法线跳变 /
// 自相交检出 / 空与异常输入不崩 + 热力色与 fake THREE apply
import assert from 'node:assert';
import { auditSurfaceQuality, makeSurfaceQualityHeatmapColors,
  applySurfaceQualityHeatmap, makeSurfaceQualityAuditor,
  makeSurfaceQuality, surfaceQualityStart, surfaceQualityHeatRamp,
  normalizeSurfaceGeometry }
  from '../adapters/threejs/systems/surface-quality.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// 规则球面: 二十面体细分 3 次(1280 面), 法线=归一位置
function icosphere(subdiv = 3) {
  const t = (1 + Math.sqrt(5)) / 2;
  let verts = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
    .map(v => { const l = Math.hypot(...v); return v.map(x => x / l); });
  let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let s = 0; s < subdiv; s++) {
    const cache = new Map();
    const mid = (a, b) => {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (cache.has(key)) return cache.get(key);
      const m = verts[a].map((x, k) => (x + verts[b][k]) / 2);
      const l = Math.hypot(...m);
      verts.push(m.map(x => x / l));
      cache.set(key, verts.length - 1);
      return verts.length - 1;
    };
    const next = [];
    for (const [a, b, c] of faces) {
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = next;
  }
  return { position: verts.flat(), normal: verts.flat(),
    index: faces.flat() };
}
const CAM = { position: [0, 0, 6], fovDeg: 50, viewportHeightPx: 720 };

// 阈值表: 范围+起始档+tuned 标注, 不定死值
{
  const s = surfaceQualityStart();
  ok(Object.values(s).filter(v => typeof v === 'object')
    .every(v => Array.isArray(v.range) && typeof v.start === 'number' &&
      v.provenance === 'tuned'), '阈值全带范围/起始档/tuned');
  ok(s.note.includes('tuned'), '阈值表声明 tuned');
}

// 规则球面全 PASS(带相机六项齐全)
{
  const sphere = icosphere(3);
  const r = auditSurfaceQuality(sphere, { camera: CAM });
  ok(r.verdict === 'PASS', `球面 PASS 实得 ${r.verdict}: ` +
    r.summary.reasons.join(' | '));
  ok(r.complete && r.summary.unverified.length === 0, '六项齐全 complete');
  ok(Object.keys(r.metrics).length === 6, '六项指标');
  ok(Object.values(r.metrics).every(m => m.verdict === 'PASS'),
    '逐项 PASS');
  ok(r.metrics.curvature.dihedralDeg.p95 < 20, '球面二面角 p95 小');
  ok(r.metrics.triangleQuality.quality.p5 > 0.7, '球面三角质量高');
  ok(r.metrics.selfIntersection.count === 0 &&
    !r.metrics.selfIntersection.truncated, '球面无自相交且查完');
  ok(r.metrics.screenSpaceEdgeLength.edgePx.p95 > 0 &&
    r.metrics.screenSpaceEdgeLength.method ===
      'perspective-approx-upper-bound', '屏空间边长有值+方法声明');
  ok(r.metrics.silhouette.silhouetteEdgeCount > 10 &&
    r.metrics.silhouette.turnDeg.p95 < 25, '球面剪影边转角小');
  ok(r.notes.some(x => x.includes('approx')), 'approx 边界声明在报告');
  // BufferGeometry-like 形态同结果
  const like = { attributes: {
      position: { array: new Float32Array(sphere.position), itemSize: 3 },
      normal: { array: new Float32Array(sphere.normal), itemSize: 3 } },
    index: { array: new Uint32Array(sphere.index) } };
  ok(auditSurfaceQuality(like, { camera: CAM }).verdict === 'PASS',
    'BufferGeometry-like 输入 PASS');
  // 无相机: 屏空间+剪影 UNVERIFIED, 总判定不冒充 PASS
  const noCam = auditSurfaceQuality(sphere);
  ok(noCam.metrics.screenSpaceEdgeLength.verdict === 'UNVERIFIED',
    '无相机屏空间 UNVERIFIED');
  ok(noCam.metrics.silhouette.verdict === 'UNVERIFIED',
    '闭合无相机剪影 UNVERIFIED');
  ok(noCam.verdict === 'UNVERIFIED' && !noCam.complete,
    '不完整不冒充 PASS');
  ok(noCam.metrics.curvature.verdict === 'PASS', '无相机其余项照常');
}

// 退化三角 FAIL + 热力品红
{
  const geo = { position: [0, 0, 0, 1, 0, 0, 0, 1, 0,
      2, 0, 0, 3, 0, 0, 4, 0, 0], // 第二面共线退化
    index: [0, 1, 2, 3, 4, 5] };
  const r = auditSurfaceQuality(geo, { camera: CAM });
  ok(r.verdict === 'FAIL', '退化总判定 FAIL');
  ok(r.metrics.triangleQuality.verdict === 'FAIL' &&
    r.metrics.triangleQuality.degenerateCount === 1, '退化计数 1');
  ok(r.summary.fail.includes('triangleQuality'), 'summary 列 FAIL 项');
  const colors = makeSurfaceQualityHeatmapColors(geo);
  ok(colors.length === 18, '热力色每顶点 RGB');
  ok(colors[9] === 1 && colors[10] === 0 && colors[11] === 1,
    '退化入射顶点品红信号');
  // 重合顶点退化亦检出
  const dup = auditSurfaceQuality({ position: [0, 0, 0, 1, 0, 0, 1, 0, 0],
    index: [0, 1, 2] });
  ok(dup.metrics.triangleQuality.degenerateCount === 1, '重合顶点退化');
}

// 硬折面法线跳变: 分裂顶点(接缝)与共享平均法线两种
{
  // 两面 90° 硬折, 共享边顶点复制, 法线=各自面法线
  const split = {
    position: [0, 0, 0, 1, 0, 0, 0, 1, 0,   // 面 A: z=0
               0, 0, 0, 0, 1, 0, 0, 0, 1],  // 面 B: x=0
    normal: [0, 0, 1, 0, 0, 1, 0, 0, 1,
             1, 0, 0, 1, 0, 0, 1, 0, 0],
    index: [0, 1, 2, 3, 4, 5] };
  const r = auditSurfaceQuality(split, { camera: CAM });
  ok(r.metrics.normalContinuity.verdict === 'FAIL',
    `接缝硬折法线 FAIL 实得 ${r.metrics.normalContinuity.verdict}`);
  ok(r.metrics.normalContinuity.seamMaxJumpDeg > 80, '接缝跳变≈90°');
  // 共享顶点 + 平均法线跨折
  const shared = {
    position: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
    normal: [0.707, 0, 0.707, 0, 0, 1, 0.707, 0, 0.707, 1, 0, 0],
    index: [0, 1, 2, 0, 2, 3] };
  const r2 = auditSurfaceQuality(shared, { camera: CAM });
  ok(r2.metrics.normalContinuity.vertexFaceAngleDeg.max > 40,
    '平均法线与面法线夹角≈45°');
  ok(r2.metrics.normalContinuity.verdict === 'FAIL', '共享硬折法线 FAIL');
  // 放宽阈值声明后可降级(有意硬边路径)
  const relaxed = auditSurfaceQuality(split, { camera: CAM,
    thresholds: { seamNormalJumpDeg: 95, normalJumpMaxDeg: 95,
      curvatureDihedralP95Deg: 95, silhouetteTurnP95Deg: 95,
      silhouetteTurnMaxDeg: 179 } });
  ok(relaxed.metrics.normalContinuity.verdict === 'PASS',
    '阈值覆盖放宽有意硬边');
}

// 自相交检出: 两大三角交叉穿插
{
  const cross = {
    position: [-1, -1, 0, 1, -1, 0, 0, 1, 0,      // z=0 面
               0, -1, -1, 0, -1, 1, 0, 1, 0],     // x=0 面, 穿过前者
    index: [0, 1, 2, 3, 4, 5] };
  const r = auditSurfaceQuality(cross, { camera: CAM });
  ok(r.metrics.selfIntersection.count >= 1, '自相交计数≥1');
  ok(r.metrics.selfIntersection.verdict === 'FAIL', '自相交 FAIL');
  ok(r.metrics.selfIntersection.pairs.length >= 1, '相交对名单');
  // 共面重叠亦检出; 相邻共边不误报
  const coplanar = auditSurfaceQuality({
    position: [0, 0, 0, 2, 0, 0, 0, 2, 0,
               0.5, 0.5, 0, 2.5, 0.5, 0, 0.5, 2.5, 0],
    index: [0, 1, 2, 3, 4, 5] }, { camera: CAM });
  ok(coplanar.metrics.selfIntersection.count >= 1, '共面重叠检出');
  const quad = auditSurfaceQuality({
    position: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0],
    normal: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
    index: [0, 1, 2, 0, 2, 3] }, { camera: CAM });
  ok(quad.metrics.selfIntersection.count === 0, '共边相邻不误报自相交');
  // 截断声明: 上限压到 0 时零检出只给 UNVERIFIED
  const trunc = auditSurfaceQuality(icosphere(2),
    { camera: CAM, maxSelfIntersectionChecks: 0 });
  ok(trunc.metrics.selfIntersection.truncated &&
    trunc.metrics.selfIntersection.verdict === 'UNVERIFIED',
    '截断零检出 UNVERIFIED 不冒充 PASS');
}

// 空/异常输入不崩
{
  for (const bad of [null, undefined, {}, [], { position: [] },
      'x', 42, { position: [1, 2] }]) {
    const r = auditSurfaceQuality(bad);
    ok(r.verdict === 'UNVERIFIED', `空输入 UNVERIFIED: ${JSON.stringify(bad)}`);
  }
  const nan = auditSurfaceQuality({
    position: [0, 0, 0, 1, 0, 0, NaN, 1, 0], index: [0, 1, 2] });
  ok(nan.verdict === 'FAIL' && nan.invalidVertices === 1,
    'NaN 坐标 FAIL 且计数');
  const badIdx = auditSurfaceQuality({
    position: [0, 0, 0, 1, 0, 0, 0, 1, 0], index: [0, 1, 99] });
  ok(badIdx.invalidTriangles === 1, '坏索引计数不崩');
  ok(makeSurfaceQualityHeatmapColors(null).length === 0, '空热力色');
  ok(normalizeSurfaceGeometry(null).vertexCount === 0, '归一化空输入');
  // 普通嵌套数组 + 无索引(顺序三角)
  const nested = auditSurfaceQuality(
    { positions: [[0, 0, 0], [1, 0, 0], [0, 1, 0]] }, { camera: CAM });
  ok(nested.validTriangleCount === 1, '嵌套数组无索引可审计');
}

// 热力色: 球面分布/模式/色带端点
{
  const sphere = icosphere(2);
  for (const mode of ['curvature', 'quality', 'combined']) {
    const c = makeSurfaceQualityHeatmapColors(sphere, { mode });
    ok(c instanceof Float32Array &&
      c.length === sphere.position.length, `${mode} 热力色长度`);
    ok([...c].every(v => v >= 0 && v <= 1), `${mode} 热力色在 0..1`);
  }
  const blue = surfaceQualityHeatRamp(0), red = surfaceQualityHeatRamp(1);
  ok(blue[2] > blue[0] && red[0] > red[2], '色带蓝->红');
  ok(surfaceQualityHeatRamp(NaN).length === 3, '色带异常输入不崩');
}

// fake THREE apply + 控制器别名
{
  class FakeAttr {
    constructor(array, itemSize) {
      this.array = array; this.itemSize = itemSize;
      this.count = array.length / itemSize;
    }
  }
  const THREE = { Float32BufferAttribute: FakeAttr };
  const sphere = icosphere(1);
  const geo = { attributes: {
      position: { array: new Float32Array(sphere.position), itemSize: 3 },
      normal: { array: new Float32Array(sphere.normal), itemSize: 3 } },
    index: { array: new Uint32Array(sphere.index) },
    setAttribute(name, attr) { this.attributes[name] = attr; },
    getAttribute(name) { return this.attributes[name] ?? null; } };
  const { colors, restore } = applySurfaceQualityHeatmap(THREE, geo);
  ok(geo.attributes.color instanceof FakeAttr &&
    geo.attributes.color.itemSize === 3, 'apply 写 color 属性');
  ok(colors.length === sphere.position.length, 'apply 返回颜色数组');
  restore(); restore();
  ok(!geo.attributes.color, 'restore 移除且幂等');
  // 重载签名 (geometry, {THREE})
  const again = applySurfaceQualityHeatmap(geo, { THREE, mode: 'quality' });
  ok(geo.attributes.color instanceof FakeAttr, '重载签名可用');
  again.restore();
  const auditor = makeSurfaceQualityAuditor({ camera: CAM });
  ok(auditor.audit(icosphere(3)).verdict === 'PASS', '控制器 audit');
  ok(auditor.heatmapColors(icosphere(1)).length > 0, '控制器热力色');
  ok(makeSurfaceQuality === makeSurfaceQualityAuditor, 'make 别名');
  assert.throws(() => applySurfaceQualityHeatmap(null), TypeError); n++;
}

console.log(`surface-quality: ${n} passed, 0 failed`);
