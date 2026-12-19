#!/usr/bin/env node
// shadow-system 纯函数核单测: node tests/shadow.test.mjs
import {
  LIGHT_ANGULAR, angularDiameter, texelWorldSize, penumbraWidthWorld,
  penumbraRadiusTexels, shadowCalibration, pcssGLSL, patchShadowChunk,
  contactPatchGeometry, contactPatchAlpha, contactPatchColorLinear,
  mergedContactPatchGeometry, makeMergedContactPatches, addContactPatches,
} from '../adapters/threejs/systems/shadow-system.js';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, extra); }
};
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// 标定换算
ok('texel 90m/2048', near(texelWorldSize(90, 2048), 90 / 2048));
ok('penumbra gap=0 宽=0(接触锐利)', penumbraWidthWorld(0, LIGHT_ANGULAR.stylized) === 0);
ok('penumbra 公式 2*gap*tan(t/2)',
  near(penumbraWidthWorld(10, 0.05), 2 * 10 * Math.tan(0.025)));
ok('真实太阳 gap5m penumbra ~4.6cm',
  Math.abs(penumbraWidthWorld(5, LIGHT_ANGULAR.sun) - 0.0465) < 0.001,
  String(penumbraWidthWorld(5, LIGHT_ANGULAR.sun)));
ok('penumbra 随 gap 单调增',
  penumbraWidthWorld(2, 0.05) < penumbraWidthWorld(8, 0.05));
ok('radiusTexels = 半宽/texel',
  near(penumbraRadiusTexels(10, 0.05, 0.05), penumbraWidthWorld(10, 0.05) / 2 / 0.05));
ok('angularDiameter s=d 时 2atan(.5)',
  near(angularDiameter(2, 2), 2 * Math.atan(0.5)));
ok('angularDiameter 小角近似 s/d',
  Math.abs(angularDiameter(0.1, 10) - 0.01) < 0.0001);

// shadowCalibration 派生量
const cal = shadowCalibration({ extent: 90, mapSize: 2048, depthRange: 140, angular: 0.05, maxGapWorld: 20 });
ok('cal texelWorld', near(cal.texelWorld, 90 / 2048));
ok('cal normalBias=1.5 texel', near(cal.normalBias, 1.5 * 90 / 2048));
ok('cal bias=-0.5 texel/depthRange', near(cal.bias, -0.5 * (90 / 2048) / 140));
ok('cal eps=texel/depthRange', near(cal.epsDepth, (90 / 2048) / 140));
ok('cal maxRadius=penumbraRadius(gapMax) 未截断时',
  near(cal.maxRadiusTexels, penumbraRadiusTexels(20, 0.05, 90 / 2048)),
  String(cal.maxRadiusTexels));
ok('cal uniforms tanHalf', near(cal.uniforms.uPCSStanHalf.value, Math.tan(0.025)));
const calCap = shadowCalibration({ extent: 90, mapSize: 2048, depthRange: 140, angular: 0.12, maxGapWorld: 200 });
ok('cal maxRadius 封顶 40', calCap.maxRadiusTexels === 40);
const calFloor = shadowCalibration({ extent: 90, mapSize: 2048, depthRange: 140, angular: LIGHT_ANGULAR.moon, maxGapWorld: 1 });
ok('cal maxRadius 下限 minRadius', calFloor.maxRadiusTexels === calFloor.minRadiusTexels);
let threw = false;
try { shadowCalibration({ extent: 0, depthRange: 10 }); } catch { threw = true; }
ok('cal 非法 extent 抛错', threw);

// GLSL / chunk 变换
const fakeChunk = 'float texture2DCompare(sampler2D d, vec2 uv, float c){return 1.0;}\n' +
  'float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowBias, float shadowRadius, vec4 shadowCoord ) { return 1.0; }\n' +
  'float getPointShadow( sampler2D s ) { return 1.0; }';
const patched = patchShadowChunk(fakeChunk, { blockerTaps: 12, filterTaps: 16 });
ok('chunk 原 getShadow 改名保留', patched.includes('float getShadowPCSSOrig('));
ok('chunk 追加 PCSS getShadow 同签名',
  patched.includes('float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowBias, float shadowRadius, vec4 shadowCoord )'));
ok('chunk getPointShadow 不动', patched.includes('float getPointShadow('));
ok('chunk 幂等', patchShadowChunk(patched) === patched);
ok('GLSL blocker/filter tap 数烘入',
  pcssGLSL({ blockerTaps: 8, filterTaps: 24 }).includes('i < 8') &&
  pcssGLSL({ blockerTaps: 8, filterTaps: 24 }).includes('i < 24'));
ok('GLSL 无 blocker 早退全亮', pcssGLSL().includes('blockerCount < 0.5'));
threw = false;
try { patchShadowChunk('float foo(){}'); } catch { threw = true; }
ok('chunk 无 getShadow 抛错(版本漂移守卫)', threw);

// 方向性接触贴片几何
// 2x4x2 物件在原点, 光从 +X 高处来(toLight 归一化 [.6,.8,0]) -> 影向 -X
const g1 = contactPatchGeometry({
  bbox: { min: [-1, 0, -1], max: [1, 4, 1] }, toLight: [0.6, 0.8, 0], groundY: 0,
});
ok('贴片影方向背离光源 (-X)', near(g1.dir[0], -1) && near(g1.dir[1], 0));
ok('贴片 shift=height*horiz/ly=3', near(g1.shift, 3), String(g1.shift));
ok('贴片中心沿影向偏移 shift/2', near(g1.center[0], -1.5) && near(g1.center[2], 0));
ok('贴片长 > 足迹长(拉长非圆斑)', g1.length > 2 + 3 && g1.length > g1.width,
  `${g1.length} x ${g1.width}`);
ok('贴片 angleZ 使 +X 对齐 -X (pi)', near(Math.abs(g1.angleZ), Math.PI));
ok('贴片未封顶', g1.capped === false);
// 光近垂直: 贴片≈足迹, shift≈0
const g2 = contactPatchGeometry({
  bbox: { min: [-2, 0, -1], max: [2, 3, 1] }, toLight: [0.01, 0.99995, 0], groundY: 0,
});
ok('垂直光 shift≈0', g2.shift < 0.05, String(g2.shift));
ok('垂直光长≈足迹+pad', Math.abs(g2.length - 4.3) < 0.2, String(g2.length));
// 低角度光封顶
const g3 = contactPatchGeometry({
  bbox: { min: [-1, 0, -1], max: [1, 10, 1] }, toLight: [0.99, 0.14, 0], groundY: 0, maxStretch: 3,
});
ok('低角度光 capped=true', g3.capped === true);
ok('低角度 shift 封顶 3x足迹全长', near(g3.shift, 6), String(g3.shift));
// 对角光向: 影方向归一化对角
const g4 = contactPatchGeometry({
  bbox: { min: [0, 0, 0], max: [2, 2, 2] }, toLight: [0.5, 0.7071, 0.5], groundY: 0,
});
ok('对角光影向 (-.707,-.707)',
  near(g4.dir[0], -Math.SQRT1_2, 1e-6) && near(g4.dir[1], -Math.SQRT1_2, 1e-6));
ok('对角贴片宽含足迹对角投影', g4.width > 2.8, String(g4.width));

// alpha 纯函数
ok('alpha 头部中心=1', contactPatchAlpha(0, 0) === 1);
ok('alpha 尾部=0', contactPatchAlpha(1, 0) === 0);
ok('alpha 横向边缘=0', contactPatchAlpha(0, 1) === 0 && contactPatchAlpha(0, -1) === 0);
let monoU = true, monoV = true;
for (let i = 0; i < 20; i++) {
  if (contactPatchAlpha(i / 20, 0) < contactPatchAlpha((i + 1) / 20, 0) - 1e-9) monoU = false;
  if (contactPatchAlpha(0.1, i / 20) < contactPatchAlpha(0.1, (i + 1) / 20) - 1e-9) monoV = false;
}
ok('alpha 沿 u 单调不增', monoU);
ok('alpha 沿 |v| 单调不增', monoV);
ok('alpha 头部平台 u<.25 全浓', contactPatchAlpha(0.2, 0) === 1);

// ---- 合并贴片(2026-12-19: N 贴片 1 draw,视觉等价) ----
const patchItems = [
  { bbox: { min: [-1, 0, -1], max: [1, 4, 1] }, toLight: [0.6, 0.8, 0], opacity: 0.34 },
  { bbox: { min: [4, 0.5, 2], max: [6, 3.5, 5] }, toLight: [0.5, 0.7071, 0.5],
    groundY: 0.5, opacity: 0.55, lift: 0.1, color: 0x1a2a4a },
  { bbox: { min: [-8, 0, 6], max: [-6, 10, 8] }, toLight: [0.99, 0.14, 0], opacity: 0.2, color: '#14200f' },
];
const mergedGeo = mergedContactPatchGeometry(patchItems);
ok('合并 draw 账:3 贴片 1 draw(逐件 3)',
  mergedGeo.stats.draws === 1 && mergedGeo.stats.legacyDraws === 3);
ok('合并三角守恒:2 tri/贴片', mergedGeo.stats.tris === 6
  && mergedGeo.indices.length === 18 && mergedGeo.positions.length === 36);
ok('合并空 items 零 draw 零几何', (() => {
  const e = mergedContactPatchGeometry([]);
  return e.stats.draws === 0 && e.positions.length === 0 && e.indices.length === 0;
})());
// 角点等价:独立按逐件版变换链复算 PlaneGeometry 角点
// (Rz(angleZ) 后 Rx(-PI/2),再加 center/lift),与合并烘入逐点比对
let cornerMaxErr = 0;
patchItems.forEach((it, k) => {
  const geo = contactPatchGeometry(it);
  const lift = it.lift ?? 0.03, gy = it.groundY ?? 0;
  const corners = [[-0.5, 0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, -0.5]];
  corners.forEach(([fx, fy], c) => {
    const x = fx * geo.length, y = fy * geo.width;
    const ca = Math.cos(geo.angleZ), sa = Math.sin(geo.angleZ);
    const rx = x * ca - y * sa, ry = x * sa + y * ca; // Rz
    const expect = [geo.center[0] + rx, gy + lift, geo.center[2] - ry]; // Rx(-90): z=-ry
    for (let a = 0; a < 3; a++)
      cornerMaxErr = Math.max(cornerMaxErr,
        Math.abs(mergedGeo.positions[(k * 4 + c) * 3 + a] - expect[a]));
  });
});
ok('合并角点=逐件变换链(误差<1e-12)', cornerMaxErr < 1e-12, String(cornerMaxErr));
ok('合并 uv 与 PlaneGeometry 同序',
  JSON.stringify(mergedGeo.uvs.slice(0, 8)) === JSON.stringify([0, 1, 1, 1, 0, 0, 1, 0]));
ok('合并索引绕序同 PlaneGeometry',
  JSON.stringify(mergedGeo.indices.slice(0, 6)) === JSON.stringify([0, 2, 1, 2, 3, 1])
  && JSON.stringify(mergedGeo.indices.slice(6, 12)) === JSON.stringify([4, 6, 5, 6, 7, 5]));
// 色偏烘入:顶点 rgb = color 的 linear 值(与逐件 material.color 同式),
// alpha = opacity;默认黑 rgb=0(与修前逐片元同式)
const linRef = (hex) => [16, 8, 0].map(sh => {
  const c = ((hex >> sh) & 255) / 255;
  return c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4);
});
ok('合并色偏烘入顶点 rgb(linear)+alpha=opacity,默认黑 rgb=0',
  patchItems.every((it, k) => {
    const exp = linRef(it.color === undefined ? 0
      : typeof it.color === 'string' ? parseInt(it.color.slice(1), 16) : it.color);
    return [0, 1, 2, 3].every(c => {
      const o = (k * 4 + c) * 4;
      return near(mergedGeo.colors[o], exp[0], 1e-12)
        && near(mergedGeo.colors[o + 1], exp[1], 1e-12)
        && near(mergedGeo.colors[o + 2], exp[2], 1e-12)
        && mergedGeo.colors[o + 3] === it.opacity;
    });
  }));
ok('colorLinear hex/字符串/数组 sRGB 同值,Color-like 原样(工作空间)',
  JSON.stringify(contactPatchColorLinear(0x1a2a4a))
    === JSON.stringify(contactPatchColorLinear('#1a2a4a'))
  && JSON.stringify(contactPatchColorLinear([0x1a / 255, 0x2a / 255, 0x4a / 255]))
    === JSON.stringify(contactPatchColorLinear(0x1a2a4a))
  && JSON.stringify(contactPatchColorLinear({ r: .1, g: .2, b: .3 })) === '[0.1,0.2,0.3]'
  && JSON.stringify(contactPatchColorLinear()) === '[0,0,0]');
ok('colorLinear 非法输入抛 TypeError(不静默渲黑)', (() => {
  try { contactPatchColorLinear('blue'); return false; }
  catch (e) { return e instanceof TypeError; }
})());
// 负对照:改 color 只改该贴片 rgb,不动几何/alpha/他贴片
const mergedGeo3 = mergedContactPatchGeometry(
  patchItems.map((it, i) => i === 0 ? { ...it, color: 0xff0000 } : it));
ok('负对照 color 变更隔离',
  JSON.stringify(mergedGeo3.positions) === JSON.stringify(mergedGeo.positions)
  && near(mergedGeo3.colors[0], 1, 1e-12) && mergedGeo3.colors[3] === 0.34
  && mergedGeo3.colors[16] === mergedGeo.colors[16]);
ok('合并法线恒 (0,1,0)',
  mergedGeo.normals.every((v, i) => v === (i % 3 === 1 ? 1 : 0)));
// 负对照:改 opacity 只改该贴片 alpha,不动几何(防烘入串位)
const mergedGeo2 = mergedContactPatchGeometry(
  patchItems.map((it, i) => i === 1 ? { ...it, opacity: 0.9 } : it));
ok('负对照 opacity 变更隔离',
  JSON.stringify(mergedGeo2.positions) === JSON.stringify(mergedGeo.positions)
  && mergedGeo2.colors[7] === 0.34 && mergedGeo2.colors[4 * 4 + 3] === 0.9);

// fake THREE 组装:addContactPatches 默认 1 mesh / merged:false 逐件
// 贴图走 DataTexture,无 document 依赖(node 直跑即证)
class FakeAttr { constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; } }
class FakeGeo {
  constructor() { this.attributes = {}; }
  setAttribute(n, a) { this.attributes[n] = a; }
  setIndex(i) { this.index = i; }
  computeBoundingSphere() { this.boundingSphere = {}; }
}
class FakeMesh {
  constructor(geometry, material) {
    this.geometry = geometry; this.material = material; this.userData = {};
    this.rotation = {}; this.position = { set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
  }
}
const FakeTHREE = {
  BufferGeometry: FakeGeo, Float32BufferAttribute: FakeAttr, Mesh: FakeMesh,
  PlaneGeometry: class extends FakeGeo { constructor(l, w) { super(); this.length = l; this.width = w; } },
  MeshBasicMaterial: class { constructor(opts) { Object.assign(this, opts); } },
  DataTexture: class { constructor(data, w, h, format) {
    this.data = data; this.width = w; this.height = h; this.format = format; } },
  RGBAFormat: 'rgba', LinearFilter: 'linear', LinearMipmapLinearFilter: 'linmip',
};
const fakeScene = () => ({ children: [], add(m) { this.children.push(m); } });
const sc1 = fakeScene();
const retMerged = addContactPatches(FakeTHREE, sc1, patchItems);
ok('addContactPatches 默认合并:场景 +1 mesh,返回 [mesh]',
  sc1.children.length === 1 && retMerged.length === 1 && retMerged[0] === sc1.children[0]);
ok('合并 mesh 材质/renderOrder 与逐件版同档',
  retMerged[0].renderOrder === 2 && retMerged[0].material.vertexColors === true
  && retMerged[0].material.transparent === true
  && retMerged[0].material.depthWrite === false
  && retMerged[0].material.polygonOffsetFactor === -2
  && retMerged[0].userData.patchCount === 3
  && retMerged[0].geometry.attributes.color.itemSize === 4);
const sc2 = fakeScene();
const retLegacy = addContactPatches(FakeTHREE, sc2, patchItems, { merged: false });
ok('负对照 merged:false 逐件 N mesh(旧行为)',
  sc2.children.length === 3 && retLegacy.length === 3
  && retLegacy.every(m => m.name === 'contact-patch' && m.renderOrder === 2));
ok('贴图 rgb 恒 255(色偏乘得入)、alpha 头浓尾零',
  (() => { const t = retMerged[0].material.map, d = t.data;
    let rgbWhite = true;
    for (let i = 0; i < d.length; i += 4)
      if (d[i] !== 255 || d[i + 1] !== 255 || d[i + 2] !== 255) rgbWhite = false;
    const midRow = 64 * t.width * 4;
    return rgbWhite && d[midRow + 3] > 250 && d[midRow + (t.width - 1) * 4 + 3] === 0
      && t.format === 'rgba' && t.generateMipmaps === true;
  })());
ok('逐件版材质 color 透传色偏(白贴图乘入生效)',
  retLegacy[1].material.color === 0x1a2a4a && retLegacy[0].material.color === 0x000000);
ok('合并空 items 不加 mesh', (() => {
  const sc = fakeScene();
  return addContactPatches(FakeTHREE, sc, []).length === 0 && sc.children.length === 0
    && makeMergedContactPatches(FakeTHREE, []) === null;
})());

console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
