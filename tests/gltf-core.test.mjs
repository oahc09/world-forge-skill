import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../adapters/threejs/detail/gltf-core.js';

test('分母:特性表计数与状态分布钉死', () => {
  const by = {};
  for (const f of g.GLTF_CORE_FEATURES) by[f.status] = (by[f.status] || 0) + 1;
  assert.equal(g.GLTF_CORE_FEATURES.length, 74);
  assert.deepEqual(by, { audit: 35, supported: 29, degrade: 8, unsupported: 2 });
  assert.equal(new Set(g.GLTF_CORE_FEATURES.map(f => f.name)).size, 74);
});

test('材质默认值钉死:空材质=白粗金属 OPAQUE', () => {
  const r = g.resolveMaterialDefaults({});
  assert.deepEqual(r.baseColorFactor, [1, 1, 1, 1]);
  assert.equal(r.metallicFactor, 1); assert.equal(r.roughnessFactor, 1);
  assert.deepEqual(r.emissiveFactor, [0, 0, 0]);
  assert.equal(r.alphaMode, 'OPAQUE'); assert.equal(r.alphaCutoff, 0.5);
  assert.equal(r.doubleSided, false); assert.equal(r.normalScale, 1); assert.equal(r.occlusionStrength, 1);
  const a = g.materialCoreAudit({ pbrMetallicRoughness: { baseColorFactor: [0.8, 0.1, 0.05, 1] } });
  assert.equal(a.pass, true);
  assert.ok(a.warnings.some(w => w.includes('metallicFactor omitted')));
});

test('factor x texture 与通道打包 G=rough B=metal', () => {
  const mat = { pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 0.8], metallicFactor: 0.9, roughnessFactor: 0.5 } };
  const a = g.materialCoreAudit(mat, { sample: { baseColor: [1, 0.5, 0, 0.5], metallicRoughness: [0, 0.4, 0.8] } });
  assert.equal(a.effective.roughness, 0.2); // 0.5 * G0.4
  assert.ok(Math.abs(a.effective.metallic - 0.72) < 1e-12); // 0.9 * B0.8
  assert.equal(a.effective.alpha, 0.4); // alpha 不做 sRGB 解码
  assert.ok(Math.abs(a.effective.baseColorLinear[1] - g.srgbToLinear(0.5)) < 1e-12);
  const e = g.channelPackingError([0, 0.4, 0.8]);
  assert.equal(e.correct.metallic, 0.8); assert.equal(e.swapped.metallic, 0.4);
  assert.ok(Math.abs(e.dMetallic - 0.4) < 1e-12);
  // 自称通道写反必须报
  const bad = g.materialCoreAudit(mat, { declaredChannels: { metallic: 'G', roughness: 'B' } });
  assert.equal(bad.pass, false); assert.equal(bad.issues.length, 2);
});

test('alpha 三模式语义与边界', () => {
  assert.deepEqual(g.alphaVerdict(0, 'OPAQUE'), { visible: true, blendAlpha: 1, discarded: false });
  assert.equal(g.alphaVerdict(0.49, 'MASK', 0.5).discarded, true);
  assert.equal(g.alphaVerdict(0.5, 'MASK', 0.5).visible, true); // 等号保留
  assert.equal(g.alphaVerdict(0.25, 'BLEND').blendAlpha, 0.25);
  assert.throws(() => g.alphaVerdict(0.5, 'ADD'));
  const a = g.materialCoreAudit({ alphaMode: 'MASK' }, { sample: { baseColor: [1, 1, 1, 0.3] } });
  assert.equal(a.effective.alphaVerdict.discarded, true);
});

test('材质坑与负对照:emissive 黑、cutoff 无效、未知字段、越界', () => {
  const em = g.materialCoreAudit({ emissiveTexture: { index: 0 } });
  assert.ok(em.warnings.some(w => w.includes('renders black')));
  assert.ok(g.materialCoreAudit({ alphaCutoff: 0.2 }).warnings.some(w => w.includes('ignored')));
  assert.equal(g.materialCoreAudit({ pbrMetallicRoughness: { metallicFactor: 1.5 } }).pass, false);
  assert.equal(g.materialCoreAudit({ alphaMode: 'blend' }).pass, false);
  assert.equal(g.materialCoreAudit({ specularFactor: 1 }).pass, false); // 未知字段 fail-closed
  assert.equal(g.materialCoreAudit({ emissiveFactor: [2, 0, 0] }).pass, false);
  assert.equal(g.materialCoreAudit({ occlusionTexture: { index: 0, strength: 2 } }).pass, false);
  // occlusion strength=0 完全不用 AO;strength=1 全用
  const occ = s => g.materialCoreAudit({ occlusionTexture: { index: 0, strength: s } }, { sample: { occlusion: 0.2 } }).effective.occlusion;
  assert.equal(occ(0), 1); assert.ok(Math.abs(occ(1) - 0.2) < 1e-12); assert.ok(Math.abs(occ(0.5) - 0.6) < 1e-12);
});

test('sRGB 纪律量测:0.5 sRGB 解码约 0.214,不解码亮 2.3 倍', () => {
  assert.ok(Math.abs(g.srgbToLinear(0.5) - 0.214) < 0.001);
  assert.ok(Math.abs(g.linearToSrgb(g.srgbToLinear(0.37)) - 0.37) < 1e-9);
  assert.equal(g.TEXTURE_COLOR_SPACE.baseColorTexture, 'srgb');
  assert.equal(g.TEXTURE_COLOR_SPACE.metallicRoughnessTexture, 'linear');
});

test('accessor:字节数/stride 交错/normalized/sparse', () => {
  const acc = { bufferView: 0, componentType: 5126, count: 100, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 1] };
  const packed = g.accessorAudit(acc, { bufferViews: [{ buffer: 0, byteLength: 1200 }], semantic: 'POSITION' });
  assert.equal(packed.pass, true); assert.equal(packed.elementBytes, 12); assert.equal(packed.spanBytes, 1200);
  const interleaved = g.accessorAudit(acc, { bufferViews: [{ buffer: 0, byteLength: 100 * 32, byteStride: 32 }], semantic: 'POSITION' });
  assert.equal(interleaved.stride, 32); assert.equal(interleaved.spanBytes, 99 * 32 + 12);
  // stride 小于元素 / 超出 bufferView / POSITION 无 minmax 都报
  assert.equal(g.accessorAudit(acc, { bufferViews: [{ buffer: 0, byteLength: 9999, byteStride: 8 }] }).pass, false);
  assert.equal(g.accessorAudit(acc, { bufferViews: [{ buffer: 0, byteLength: 100 }] }).pass, false);
  assert.equal(g.accessorAudit({ componentType: 5126, count: 3, type: 'VEC3' }, { semantic: 'POSITION' }).pass, false);
  assert.equal(g.accessorAudit({ componentType: 5126, count: 3, type: 'SCALAR', normalized: true }).pass, false);
  assert.equal(g.accessorAudit({ componentType: 5125, count: 3, type: 'SCALAR', normalized: true }).pass, false);
  assert.equal(g.normalizedDecode(255, 5121), 1); assert.equal(g.normalizedDecode(0, 5121), 0);
  assert.equal(g.normalizedDecode(-128, 5120), -1); assert.equal(g.normalizedDecode(32767, 5122), 1);
  const sparse = { componentType: 5126, count: 10, type: 'VEC3', sparse: { count: 2, indices: { bufferView: 0, componentType: 5123 }, values: { bufferView: 1 } } };
  const bvs = [{ buffer: 0, byteLength: 4 }, { buffer: 0, byteLength: 24 }];
  assert.equal(g.accessorAudit(sparse, { bufferViews: bvs }).pass, true);
  assert.equal(g.accessorAudit(sparse, { bufferViews: bvs.slice(0, 1) }).pass, false);
  // 两个 MAT3/UBYTE 各跨 12 字节，最后一列末尾允许省去 1 字节。
  const mat = { type: 'MAT3', componentType: 5121, count: 2, bufferView: 0 };
  assert.equal(g.accessorElementBytes(mat), 12);
  const audit = byteLength => g.accessorAudit(mat, { bufferViews: [{ byteLength }] });
  assert.equal(audit(23).pass, true);
  assert.equal(audit(22).pass, false);
  const sparseMat = { ...sparse, type: 'MAT3', componentType: 5121 };
  assert.equal(g.accessorAudit(sparseMat, { bufferViews: [bvs[0], { byteLength: 22 }] }).pass, false);
  assert.equal(g.accessorAudit({ ...sparse, sparse: { ...sparse.sparse, count: 11 } }, { bufferViews: bvs }).pass, false);
  assert.equal(g.accessorAudit({ componentType: 5124, count: 1, type: 'SCALAR' }).pass, false); // INT 不是合法 componentType
});

test('buffer/bufferView 负对照', () => {
  assert.equal(g.bufferAudit({ byteLength: 100, uri: 'a.bin' }).pass, true);
  assert.equal(g.bufferAudit({ byteLength: 0 }).pass, false);
  assert.equal(g.bufferViewAudit({ buffer: 0, byteLength: 50, byteStride: 6 }).pass, false); // 非 4 倍数
  assert.equal(g.bufferViewAudit({ buffer: 0, byteLength: 50, byteOffset: 60 }, [{ byteLength: 100 }]).pass, false);
  assert.equal(g.bufferViewAudit({ buffer: 0, byteLength: 50, target: 1234 }).pass, false);
});

const quadAccessors = [
  { componentType: 5126, count: 4, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }, // POSITION
  { componentType: 5126, count: 4, type: 'VEC3' }, // NORMAL
  { componentType: 5126, count: 4, type: 'VEC2' }, // TEXCOORD_0
  { componentType: 5123, count: 6, type: 'SCALAR' }, // indices
  { componentType: 5126, count: 4, type: 'VEC3' }, // morph POSITION delta
];

test('primitive:属性齐全/mode/indices/morph 一致性', () => {
  const ok = g.primitiveAudit({ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, targets: [{ POSITION: 4 }] }, quadAccessors);
  assert.equal(ok.pass, true); assert.equal(ok.mode, 4); assert.equal(ok.vertexCount, 4); assert.equal(ok.targetCount, 1);
  assert.equal(g.PRIMITIVE_MODES.length, 7);
  assert.equal(g.primitiveAudit({ attributes: { POSITION: 0 }, mode: 7 }, quadAccessors).pass, false);
  assert.equal(g.primitiveAudit({ attributes: { NORMAL: 1 } }, quadAccessors).pass, false); // 无 POSITION
  assert.equal(g.primitiveAudit({ attributes: { POSITION: 0, FOO: 1 } }, quadAccessors).pass, false); // 未知语义
  assert.equal(g.primitiveAudit({ attributes: { POSITION: 0, _CUSTOM: 1 }, indices: 3 }, quadAccessors).pass, true);
  assert.equal(g.primitiveAudit({ attributes: { POSITION: 0, JOINTS_0: 1 } }, quadAccessors).pass, false); // JOINTS 须 VEC4 且成对
  assert.equal(g.primitiveAudit({ attributes: { POSITION: 0 }, targets: [{ POSITION: 4 }, { NORMAL: 1 }] }, quadAccessors).pass, false); // target 属性集不一致
  assert.equal(g.primitiveAudit({ attributes: { POSITION: 0 }, indices: 1 }, quadAccessors).pass, false); // indices 非标量无符号
  const mesh = g.meshAudit({ primitives: [{ attributes: { POSITION: 0 }, indices: 3, targets: [{ POSITION: 4 }] }], weights: [0.5] }, quadAccessors);
  assert.equal(mesh.pass, true);
  assert.equal(g.meshAudit({ primitives: [{ attributes: { POSITION: 0 }, targets: [{ POSITION: 4 }] }], weights: [0.5, 0.5] }, quadAccessors).pass, false);
  assert.deepEqual(g.morphBlend([1, 2], [[0.5, -1], [2, 0]], [0.5, 0.25]), [1.75, 1.5]);
});

test('scene 图:TRS 矩阵/互斥/环/双亲/孤儿', () => {
  assert.deepEqual(g.nodeLocalMatrix({}), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const m = g.nodeLocalMatrix({ translation: [1, 2, 3], scale: [2, 2, 2] });
  assert.equal(m[0], 2); assert.deepEqual(m.slice(12, 15), [1, 2, 3]); // 列主序平移在 12..14
  const ok = g.sceneGraphAudit({ scene: 0, scenes: [{ nodes: [0] }], nodes: [{ children: [1] }, { mesh: 0 }] });
  assert.equal(ok.pass, true); assert.deepEqual(ok.orphans, []);
  assert.equal(g.sceneGraphAudit({ scenes: [{ nodes: [0] }], nodes: [{ matrix: Array(16).fill(0), translation: [0, 0, 0] }] }).pass, false);
  assert.equal(g.sceneGraphAudit({ scenes: [{ nodes: [0] }], nodes: [{ children: [1] }, { children: [0] }] }).pass, false); // 环
  assert.equal(g.sceneGraphAudit({ scenes: [{ nodes: [0, 1] }], nodes: [{ children: [2] }, { children: [2] }, {}] }).pass, false); // 双亲
  assert.equal(g.sceneGraphAudit({ scenes: [{ nodes: [0] }], nodes: [{ skin: 0 }] }).pass, false); // skin 无 mesh
  assert.equal(g.sceneGraphAudit({ scenes: [{ nodes: [0] }], nodes: [{ rotation: [0, 0, 0, 2] }] }).pass, false); // 非单位四元数
  const orphan = g.sceneGraphAudit({ scenes: [{ nodes: [0] }], nodes: [{}, {}] });
  assert.equal(orphan.pass, true); assert.deepEqual(orphan.orphans, [1]);
});

test('asset:版本与未知必需扩展 fail-closed', () => {
  assert.equal(g.assetAudit({ asset: { version: '2.0' } }).pass, true);
  assert.equal(g.assetAudit({ asset: { version: '1.0' } }).pass, false);
  assert.equal(g.assetAudit({ asset: { version: '2.0' }, extensionsRequired: ['KHR_draco_mesh_compression'] }).pass, false);
  const required = { asset: { version: '2.0' }, extensionsRequired: ['KHR_draco_mesh_compression'] };
  const host = { supportedExtensions: required.extensionsRequired };
  assert.equal(g.assetAudit(required, host).pass, false);
  assert.equal(g.assetAudit({ ...required, extensionsUsed: required.extensionsRequired }, host).pass, true);
});

test('texture/image/sampler 审计与默认值', () => {
  const s = g.samplerAudit({});
  assert.equal(s.pass, true); assert.equal(s.resolved.wrapS, 10497); assert.equal(s.usesMipmaps, false);
  assert.equal(g.samplerAudit({ magFilter: 9987 }).pass, false); // mag 不能用 mip 模式
  assert.equal(g.samplerAudit({ minFilter: 9987, wrapT: 33071 }).usesMipmaps, true);
  assert.equal(g.samplerAudit({ wrapS: 12345 }).pass, false);
  assert.equal(g.imageAudit({ uri: 'a.png' }).pass, true);
  assert.equal(g.imageAudit({ bufferView: 0, mimeType: 'image/png' }, [{ buffer: 0, byteLength: 10 }]).pass, true);
  assert.equal(g.imageAudit({ bufferView: 0 }).pass, false);
  assert.equal(g.imageAudit({ uri: 'a.png', bufferView: 0, mimeType: 'image/png' }).pass, false);
  assert.equal(g.textureAudit({}, {}).pass, true); // source/sampler 可缺省
  assert.equal(g.textureAudit({ source: 5 }, { images: [{}] }).pass, false);
});

test('动画:插值求值 LINEAR/STEP/CUBICSPLINE/slerp', () => {
  const lin = { interpolation: 'LINEAR', times: [0, 1], values: [[0, 0, 0], [2, 4, 6]] };
  assert.deepEqual(g.sampleAnimation({ ...lin, t: 0.5 }), [1, 2, 3]);
  assert.deepEqual(g.sampleAnimation({ ...lin, t: -5 }), [0, 0, 0]); // 钳端点不外推
  assert.deepEqual(g.sampleAnimation({ interpolation: 'STEP', times: [0, 1], values: [[1], [2]], t: 0.99 }), [1]);
  // CUBICSPLINE 零切线 = smoothstep 形:u=0.5 处值 0.5,斜率 1.5
  const cubic = { interpolation: 'CUBICSPLINE', times: [0, 1], values: [[[0], [0], [0]], [[0], [1], [0]]] };
  assert.ok(Math.abs(g.sampleAnimation({ ...cubic, t: 0.5 })[0] - 0.5) < 1e-12);
  assert.ok(Math.abs(g.sampleAnimation({ ...cubic, t: 0.25 })[0] - 0.15625) < 1e-12);
  // 旋转 slerp:单位四元数到绕 Y 180 度,中点应为绕 Y 90 度
  const rot = g.sampleAnimation({ interpolation: 'LINEAR', path: 'rotation', times: [0, 1], values: [[0, 0, 0, 1], [0, 1, 0, 0]], t: 0.5 });
  assert.ok(Math.abs(rot[1] - Math.SQRT1_2) < 1e-9 && Math.abs(rot[3] - Math.SQRT1_2) < 1e-9);
});

test('动画审计:output 计数/CUBICSPLINE 三倍/weights/矩阵节点', () => {
  const accs = [
    { componentType: 5126, count: 3, type: 'SCALAR', min: [0], max: [1] },
    { componentType: 5126, count: 3, type: 'VEC3' },
    { componentType: 5126, count: 9, type: 'VEC3' },
    { componentType: 5126, count: 6, type: 'SCALAR' },
  ];
  assert.equal(g.animationSamplerAudit({ input: 0, output: 1 }, accs, { path: 'translation' }).pass, true);
  assert.equal(g.animationSamplerAudit({ input: 0, output: 1, interpolation: 'CUBICSPLINE' }, accs, { path: 'translation' }).pass, false);
  assert.equal(g.animationSamplerAudit({ input: 0, output: 2, interpolation: 'CUBICSPLINE' }, accs, { path: 'translation' }).pass, true);
  assert.equal(g.animationSamplerAudit({ input: 0, output: 3 }, accs, { path: 'weights', targetCount: 2 }).pass, true);
  assert.equal(g.animationSamplerAudit({ input: 0, output: 1 }, accs, { path: 'weights', targetCount: 2 }).pass, false);
  const anim = { channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }], samplers: [{ input: 0, output: 1 }] };
  assert.equal(g.animationAudit(anim, { accessors: accs, nodes: [{}] }).pass, true);
  assert.equal(g.animationAudit(anim, { accessors: accs, nodes: [{ matrix: Array(16).fill(0) }] }).pass, false);
  assert.equal(g.animationAudit({ channels: [{ sampler: 0, target: { node: 0, path: 'color' } }], samplers: [{ input: 0, output: 1 }] }, { accessors: accs, nodes: [{}] }).pass, false);
});

test('skin:顺序/IBM 计数/权重归一', () => {
  const accs = [{ componentType: 5126, count: 2, type: 'MAT4' }];
  assert.equal(g.skinAudit({ joints: [1, 2], inverseBindMatrices: 0 }, { accessors: accs, nodes: [{}, {}, {}] }).pass, true);
  assert.equal(g.skinAudit({ joints: [1, 1] }, { nodes: [{}, {}] }).pass, false);
  assert.equal(g.skinAudit({ joints: [1, 2, 3], inverseBindMatrices: 0 }, { accessors: accs, nodes: [{}, {}, {}, {}] }).pass, false);
  assert.ok(g.skinAudit({ joints: [0] }, { nodes: [{}] }).warnings.length > 0);
  assert.deepEqual(g.skinWeightsAudit([0.5, 0.5, 0, 0]).normalized, [0.5, 0.5, 0, 0]);
  assert.equal(g.skinWeightsAudit([0, 0, 0, 0]).pass, false);
  assert.ok(Math.abs(g.skinWeightsAudit([2, 2, 0, 0]).normalized[0] - 0.5) < 1e-12);
});

test('camera:透视/正交投影矩阵与负对照', () => {
  const persp = { type: 'perspective', perspective: { yfov: Math.PI / 2, aspectRatio: 2, znear: 0.1, zfar: 100 } };
  assert.equal(g.cameraAudit(persp).pass, true);
  const m = g.projectionMatrix(persp);
  assert.ok(Math.abs(m[5] - 1) < 1e-12); // yfov 90 度 f=1
  assert.ok(Math.abs(m[0] - 0.5) < 1e-12);
  assert.equal(m[11], -1);
  const inf = g.projectionMatrix({ type: 'perspective', perspective: { yfov: 1, znear: 0.5 } }, 1.5);
  assert.equal(inf[10], -1); assert.equal(inf[14], -1);
  const ortho = { type: 'orthographic', orthographic: { xmag: 2, ymag: 1, znear: 0, zfar: 10 } };
  const om = g.projectionMatrix(ortho);
  assert.equal(om[0], 0.5); assert.equal(om[5], 1); assert.ok(Math.abs(om[10] + 0.2) < 1e-12);
  assert.equal(g.cameraAudit({ type: 'perspective', perspective: { yfov: 0, znear: 0.1 } }).pass, false);
  assert.equal(g.cameraAudit({ type: 'perspective', perspective: { yfov: 1, znear: 1, zfar: 0.5 } }).pass, false);
  assert.equal(g.cameraAudit({ type: 'orthographic', orthographic: { xmag: 1, ymag: 1, znear: 0 } }).pass, false);
  assert.equal(g.cameraAudit({ type: 'perspective', perspective: { yfov: 1, znear: 0.1 }, orthographic: {} }).pass, false);
});
