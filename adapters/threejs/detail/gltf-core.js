// detail/gltf-core @exact
// glTF 2.0 核心(非扩展)逐特性审计与语义求值纯核:默认值补全、通道打包、
// alpha 三模式、accessor/stride/sparse 合法性、primitive 属性与 morph 一致性、
// 动画插值求值(LINEAR/STEP/CUBICSPLINE)、skin/camera/scene 图审计。
// 只学 Khronos glTF 2.0 规范原理原创实现,不含加载器/解码器/渲染器:
// 二进制 GLB 容器与图片解码不在本核,宿主负责(规格里标降级/不支持)。
// 未知字段 fail-closed:每个审计都把不认识的键报进 issues,不静默吞。
// 规格 spec/gltf-core-mechanisms.md。数值语义 @exact(规范定义量),
// 插值/投影矩阵为解析式 @exact;警告阈值(坑提示)为 @bound 经验带。

import { admitExtensions } from './gltf-extensions.js';

const COMMON = ['name', 'extensions', 'extras'];
function unknownKeys(obj, allowed, where, issues) {
  for (const k of Object.keys(obj || {}))
    if (!allowed.includes(k) && !COMMON.includes(k))
      issues.push(`${where}: unknown field "${k}" (fail-closed, not silently dropped)`);
}
const isNum = x => typeof x === 'number' && Number.isFinite(x);
const in01 = x => isNum(x) && x >= 0 && x <= 1;
const isIdx = x => Number.isInteger(x) && x >= 0;

// ---------------------------------------------------------------- 常量表
export const COMPONENT_TYPES = { // componentType -> {name, bytes, kind}
  5120: { name: 'BYTE', bytes: 1, kind: 'int' },
  5121: { name: 'UNSIGNED_BYTE', bytes: 1, kind: 'uint' },
  5122: { name: 'SHORT', bytes: 2, kind: 'int' },
  5123: { name: 'UNSIGNED_SHORT', bytes: 2, kind: 'uint' },
  5125: { name: 'UNSIGNED_INT', bytes: 4, kind: 'uint' },
  5126: { name: 'FLOAT', bytes: 4, kind: 'float' },
};
export const TYPE_COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
export const PRIMITIVE_MODES = ['POINTS', 'LINES', 'LINE_LOOP', 'LINE_STRIP', 'TRIANGLES', 'TRIANGLE_STRIP', 'TRIANGLE_FAN'];
export const ALPHA_MODES = ['OPAQUE', 'MASK', 'BLEND'];
export const INTERPOLATIONS = ['LINEAR', 'STEP', 'CUBICSPLINE'];
export const ANIMATION_PATHS = ['translation', 'rotation', 'scale', 'weights'];
// 贴图色彩空间纪律:颜色类 sRGB,其余 linear;alpha 通道永远 linear。
export const TEXTURE_COLOR_SPACE = {
  baseColorTexture: 'srgb', emissiveTexture: 'srgb',
  metallicRoughnessTexture: 'linear', normalTexture: 'linear', occlusionTexture: 'linear',
};
// metallicRoughness 通道打包:R 未用,G=roughness,B=metallic。occlusion 用 R。
export const CHANNEL_PACKING = { metallicRoughnessTexture: { roughness: 'G', metallic: 'B' }, occlusionTexture: { occlusion: 'R' } };
export const SAMPLER_FILTERS = { mag: [9728, 9729], min: [9728, 9729, 9984, 9985, 9986, 9987] };
export const SAMPLER_WRAPS = [10497, 33071, 33648]; // REPEAT / CLAMP_TO_EDGE / MIRRORED_REPEAT

// 核心特性分母:status = supported(本核可求值语义)/audit(只审计合法性)/
// degrade(渲染语义归宿主,本核只声明)/unsupported(本核不做,明说)。
export const GLTF_CORE_FEATURES = [
  ['asset.version/minVersion', 'audit'], ['asset.generator/copyright', 'audit'],
  ['extensionsUsed/Required 未知扩展 fail-closed', 'audit'], ['extras/extensions 透传不吞', 'audit'],
  ['scene 默认索引', 'audit'], ['scene.nodes 根集合', 'audit'],
  ['node.children 树', 'audit'], ['node.matrix 列主序', 'supported'],
  ['node TRS 默认值与 T*R*S', 'supported'], ['matrix 与 TRS 互斥', 'audit'],
  ['node.weights morph 权重', 'supported'], ['node mesh/camera/skin 引用', 'audit'],
  ['坐标系 右手 Y-up +Z 前/米/弧度', 'degrade'],
  ['mesh.primitives 必填', 'audit'], ['mesh.weights 默认权重', 'supported'],
  ['attr POSITION', 'audit'], ['attr NORMAL', 'audit'], ['attr TANGENT vec4 w 手性', 'audit'],
  ['attr TEXCOORD_n', 'audit'], ['attr COLOR_n', 'audit'],
  ['attr JOINTS_n', 'audit'], ['attr WEIGHTS_n', 'audit'], ['attr 自定义 _ 前缀', 'audit'],
  ['primitive.indices 无符号标量', 'audit'], ['primitive 无 indices 顺序绘制', 'degrade'],
  ['primitive.mode 7 种拓扑', 'audit'], ['primitive.targets morph delta', 'supported'],
  ['primitive 无 material 用默认材质', 'supported'],
  ['accessor componentType 6 种', 'supported'], ['accessor type SCALAR..MAT4', 'supported'],
  ['accessor count/byteOffset', 'audit'], ['accessor normalized 映射', 'supported'],
  ['accessor min/max', 'audit'], ['accessor sparse 稀疏覆盖', 'audit'],
  ['accessor 无 bufferView=全零基底', 'audit'],
  ['bufferView byteOffset/byteLength', 'audit'], ['bufferView byteStride 交错', 'audit'],
  ['bufferView target 提示', 'degrade'], ['buffer byteLength/uri/data URI', 'audit'],
  ['GLB 二进制容器解析', 'unsupported'],
  ['baseColorFactor 线性 RGBA', 'supported'], ['baseColorTexture sRGB', 'supported'],
  ['metallicFactor 默认 1', 'supported'], ['roughnessFactor 默认 1', 'supported'],
  ['metallicRoughnessTexture G=rough B=metal', 'supported'],
  ['normalTexture 切线空间+scale', 'supported'], ['occlusionTexture R+strength 仅间接光', 'supported'],
  ['emissiveFactor 线性 RGB', 'supported'], ['emissiveTexture sRGB', 'supported'],
  ['alphaMode OPAQUE/MASK/BLEND', 'supported'], ['alphaCutoff 默认 0.5', 'supported'],
  ['doubleSided 背面剔除开关', 'degrade'], ['textureInfo index/texCoord', 'audit'],
  ['factor x texture 相乘', 'supported'],
  ['texture source/sampler 可缺省', 'audit'], ['image uri 或 bufferView+mimeType', 'audit'],
  ['image PNG/JPEG 解码', 'unsupported'],
  ['sampler magFilter', 'degrade'], ['sampler minFilter+mip 链', 'degrade'],
  ['sampler wrapS/wrapT', 'degrade'], ['sRGB vs linear 通道纪律', 'supported'],
  ['animation channel target node/path', 'audit'], ['animation sampler input 时间轴', 'audit'],
  ['interpolation LINEAR(旋转 slerp)', 'supported'], ['interpolation STEP', 'supported'],
  ['interpolation CUBICSPLINE 切线', 'supported'], ['animation weights 路径', 'supported'],
  ['skin joints 顺序=JOINTS 索引', 'audit'], ['skin inverseBindMatrices', 'audit'],
  ['skin skeleton 根提示', 'audit'], ['蒙皮权重归一与 jointMatrix', 'supported'],
  ['camera perspective yfov/znear/zfar/aspect', 'supported'],
  ['camera orthographic xmag/ymag', 'supported'], ['camera 节点 -Z 朝向 +Y 上', 'degrade'],
].map(([name, status]) => ({ name, status }));

// ---------------------------------------------------------------- 色彩
export const srgbToLinear = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const linearToSrgb = c => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

// normalized 整数 -> [0,1] 或 [-1,1](有符号 -max 钳到 -1)。
export function normalizedDecode(value, componentType) {
  const t = COMPONENT_TYPES[componentType];
  if (!t || t.kind === 'float') throw new Error('normalizedDecode: not an integer componentType');
  const bits = t.bytes * 8;
  if (t.kind === 'uint') return value / (2 ** bits - 1);
  return Math.max(value / (2 ** (bits - 1) - 1), -1);
}

// ---------------------------------------------------------------- 材质核心
export function resolveMaterialDefaults(mat = {}) {
  const p = mat.pbrMetallicRoughness || {};
  return {
    baseColorFactor: p.baseColorFactor ?? [1, 1, 1, 1],
    baseColorTexture: p.baseColorTexture ?? null,
    metallicFactor: p.metallicFactor ?? 1,   // 坑:默认是金属,不是电介质
    roughnessFactor: p.roughnessFactor ?? 1, // 坑:默认全粗糙
    metallicRoughnessTexture: p.metallicRoughnessTexture ?? null,
    normalTexture: mat.normalTexture ?? null,
    normalScale: mat.normalTexture?.scale ?? 1,
    occlusionTexture: mat.occlusionTexture ?? null,
    occlusionStrength: mat.occlusionTexture?.strength ?? 1,
    emissiveFactor: mat.emissiveFactor ?? [0, 0, 0],
    emissiveTexture: mat.emissiveTexture ?? null,
    alphaMode: mat.alphaMode ?? 'OPAQUE',
    alphaCutoff: mat.alphaCutoff ?? 0.5,
    doubleSided: mat.doubleSided ?? false,
  };
}

// alpha 语义求值:OPAQUE 忽略 alpha;MASK alpha<cutoff 丢弃(等号保留);
// BLEND 输出 alpha 参与 over 合成。返回可见性与合成权重。
export function alphaVerdict(alpha, mode = 'OPAQUE', cutoff = 0.5) {
  if (!ALPHA_MODES.includes(mode)) throw new Error('alphaVerdict: bad alphaMode ' + mode);
  if (mode === 'OPAQUE') return { visible: true, blendAlpha: 1, discarded: false };
  if (mode === 'MASK') { const v = alpha >= cutoff; return { visible: v, blendAlpha: v ? 1 : 0, discarded: !v }; }
  return { visible: alpha > 0, blendAlpha: Math.min(1, Math.max(0, alpha)), discarded: false };
}

function textureInfoAudit(info, where, issues, extraAllowed = []) {
  if (info == null) return;
  unknownKeys(info, ['index', 'texCoord', ...extraAllowed], where, issues);
  if (!isIdx(info.index)) issues.push(`${where}: index must be a non-negative integer`);
  if (info.texCoord !== undefined && !isIdx(info.texCoord)) issues.push(`${where}: texCoord must be a non-negative integer`);
}

// sample: 可选的已采样纹素(宿主采样后喂入)验证 factor x texture 与通道打包。
//   baseColor/emissive: sRGB 编码 [r,g,b,(a)];metallicRoughness/occlusion: linear。
// declaredChannels: 调用方自称的通道映射,写反(G/B 互换等)必须报。
export function materialCoreAudit(mat = {}, { sample = null, declaredChannels = null } = {}) {
  const issues = [], warnings = [];
  unknownKeys(mat, ['pbrMetallicRoughness', 'normalTexture', 'occlusionTexture', 'emissiveTexture', 'emissiveFactor', 'alphaMode', 'alphaCutoff', 'doubleSided'], 'material', issues);
  const p = mat.pbrMetallicRoughness || {};
  unknownKeys(p, ['baseColorFactor', 'baseColorTexture', 'metallicFactor', 'roughnessFactor', 'metallicRoughnessTexture'], 'pbrMetallicRoughness', issues);
  const r = resolveMaterialDefaults(mat);
  if (!(Array.isArray(r.baseColorFactor) && r.baseColorFactor.length === 4 && r.baseColorFactor.every(in01)))
    issues.push('baseColorFactor must be linear RGBA each in [0,1]');
  if (!in01(r.metallicFactor)) issues.push('metallicFactor outside [0,1]');
  if (!in01(r.roughnessFactor)) issues.push('roughnessFactor outside [0,1]');
  if (!(Array.isArray(r.emissiveFactor) && r.emissiveFactor.length === 3 && r.emissiveFactor.every(in01)))
    issues.push('emissiveFactor must be linear RGB each in [0,1] (HDR emissive needs an extension)');
  if (!ALPHA_MODES.includes(r.alphaMode)) issues.push('alphaMode must be OPAQUE|MASK|BLEND');
  if (!in01(r.alphaCutoff)) issues.push('alphaCutoff outside [0,1]');
  if (typeof r.doubleSided !== 'boolean') issues.push('doubleSided must be boolean');
  if (!isNum(r.normalScale)) issues.push('normalTexture.scale must be a number');
  if (!in01(r.occlusionStrength)) issues.push('occlusionTexture.strength outside [0,1]');
  textureInfoAudit(r.baseColorTexture, 'baseColorTexture', issues);
  textureInfoAudit(r.metallicRoughnessTexture, 'metallicRoughnessTexture', issues);
  textureInfoAudit(r.normalTexture, 'normalTexture', issues, ['scale']);
  textureInfoAudit(r.occlusionTexture, 'occlusionTexture', issues, ['strength']);
  textureInfoAudit(r.emissiveTexture, 'emissiveTexture', issues);
  // 常见坑(警告,不判死)
  if (mat.pbrMetallicRoughness && p.metallicFactor === undefined && !r.metallicRoughnessTexture)
    warnings.push('metallicFactor omitted defaults to 1 (rough metal, not dielectric)');
  if (r.emissiveTexture && r.emissiveFactor.every(v => v === 0))
    warnings.push('emissiveTexture with emissiveFactor [0,0,0] renders black (factor multiplies texture)');
  if (r.alphaMode !== 'MASK' && mat.alphaCutoff !== undefined)
    warnings.push('alphaCutoff is ignored unless alphaMode is MASK');
  if (r.alphaMode === 'OPAQUE' && Array.isArray(r.baseColorFactor) && r.baseColorFactor[3] < 1)
    warnings.push('alphaMode OPAQUE ignores baseColor alpha < 1');
  if (declaredChannels) {
    const want = { ...CHANNEL_PACKING.metallicRoughnessTexture, ...CHANNEL_PACKING.occlusionTexture };
    for (const [k, v] of Object.entries(declaredChannels))
      if (want[k] && want[k] !== v) issues.push(`channel packing wrong: ${k} must read ${want[k]}, declared ${v}`);
  }
  // factor x texture 语义求值(颜色贴图先 sRGB 解码再乘线性 factor;alpha 不解码)
  let effective = null;
  if (sample) {
    const bc = sample.baseColor || [1, 1, 1, 1];
    const mr = sample.metallicRoughness || [0, 1, 1];
    const em = sample.emissive || [1, 1, 1];
    const occ = sample.occlusion ?? 1;
    effective = {
      baseColorLinear: [0, 1, 2].map(i => r.baseColorFactor[i] * srgbToLinear(bc[i])),
      alpha: r.baseColorFactor[3] * (bc[3] ?? 1),
      roughness: r.roughnessFactor * mr[1], // G
      metallic: r.metallicFactor * mr[2],   // B
      occlusion: 1 + r.occlusionStrength * (occ - 1), // strength=0 时完全不用 AO
      emissiveLinear: [0, 1, 2].map(i => r.emissiveFactor[i] * srgbToLinear(em[i])),
    };
    effective.alphaVerdict = alphaVerdict(effective.alpha, r.alphaMode, r.alphaCutoff);
  }
  return { pass: issues.length === 0, issues, warnings, resolved: r, effective };
}

// 通道打包写反的量测:正确读法 vs G/B 互换读法的 metallic/roughness 误差。
export function channelPackingError(texelRGB, metallicFactor = 1, roughnessFactor = 1) {
  const correct = { roughness: roughnessFactor * texelRGB[1], metallic: metallicFactor * texelRGB[2] };
  const swapped = { roughness: roughnessFactor * texelRGB[2], metallic: metallicFactor * texelRGB[1] };
  return { correct, swapped, dMetallic: Math.abs(correct.metallic - swapped.metallic), dRoughness: Math.abs(correct.roughness - swapped.roughness) };
}

// ---------------------------------------------------------------- accessor/buffer
export function accessorElementBytes(acc) {
  const t = COMPONENT_TYPES[acc?.componentType], n = TYPE_COMPONENTS[acc?.type];
  if (!t || !n) throw new Error('accessorElementBytes: bad componentType/type');
  if (String(acc.type).startsWith('MAT')) {
    const side = Math.sqrt(n);
    return side * Math.ceil(side * t.bytes / 4) * 4;
  }
  return t.bytes * n;
}

export function bufferAudit(buf = {}, index = 0) {
  const issues = [];
  unknownKeys(buf, ['uri', 'byteLength'], `buffers[${index}]`, issues);
  if (!isIdx(buf.byteLength) || buf.byteLength === 0) issues.push(`buffers[${index}]: byteLength must be a positive integer`);
  if (buf.uri !== undefined && typeof buf.uri !== 'string') issues.push(`buffers[${index}]: uri must be a string`);
  // uri 缺省只在 GLB 里合法(指 BIN chunk);纯 JSON 审计无法确认,报警告级 issue 由调用方决定
  return { pass: issues.length === 0, issues, embedded: buf.uri === undefined, dataUri: typeof buf.uri === 'string' && buf.uri.startsWith('data:') };
}

export function bufferViewAudit(bv = {}, buffers = null, index = 0) {
  const issues = [];
  unknownKeys(bv, ['buffer', 'byteOffset', 'byteLength', 'byteStride', 'target'], `bufferViews[${index}]`, issues);
  if (!isIdx(bv.buffer)) issues.push(`bufferViews[${index}]: buffer index required`);
  if (!isIdx(bv.byteLength) || bv.byteLength === 0) issues.push(`bufferViews[${index}]: byteLength must be positive`);
  const off = bv.byteOffset ?? 0;
  if (!isIdx(off)) issues.push(`bufferViews[${index}]: byteOffset must be a non-negative integer`);
  if (bv.byteStride !== undefined && !(Number.isInteger(bv.byteStride) && bv.byteStride >= 4 && bv.byteStride <= 252 && bv.byteStride % 4 === 0))
    issues.push(`bufferViews[${index}]: byteStride must be a multiple of 4 in [4,252]`);
  if (bv.target !== undefined && ![34962, 34963].includes(bv.target))
    issues.push(`bufferViews[${index}]: target must be 34962 (ARRAY_BUFFER) or 34963 (ELEMENT_ARRAY_BUFFER)`);
  if (buffers && isIdx(bv.buffer) && buffers[bv.buffer] && off + bv.byteLength > buffers[bv.buffer].byteLength)
    issues.push(`bufferViews[${index}]: byteOffset+byteLength exceeds buffer byteLength`);
  return { pass: issues.length === 0, issues };
}

export function accessorAudit(acc = {}, { bufferViews = null, buffers = null, semantic = null } = {}) {
  const issues = [], warnings = [];
  unknownKeys(acc, ['bufferView', 'byteOffset', 'componentType', 'normalized', 'count', 'type', 'max', 'min', 'sparse'], 'accessor', issues);
  const t = COMPONENT_TYPES[acc.componentType], n = TYPE_COMPONENTS[acc.type];
  if (!t) issues.push('componentType must be one of 5120/5121/5122/5123/5125/5126');
  if (!n) issues.push('type must be SCALAR|VEC2|VEC3|VEC4|MAT2|MAT3|MAT4');
  if (!isIdx(acc.count) || acc.count === 0) issues.push('count must be a positive integer');
  const byteOffset = acc.byteOffset ?? 0;
  if (!isIdx(byteOffset)) issues.push('byteOffset must be a non-negative integer');
  if (t && byteOffset % t.bytes !== 0) issues.push('byteOffset must align to component size');
  const normalized = acc.normalized ?? false;
  if (normalized && t && (t.kind === 'float' || acc.componentType === 5125))
    issues.push('normalized is only valid for integer types except UNSIGNED_INT');
  if (semantic === 'POSITION' && (!acc.min || !acc.max))
    issues.push('POSITION accessor must define min/max (bounding box source)');
  for (const k of ['min', 'max'])
    if (acc[k] !== undefined && !(Array.isArray(acc[k]) && acc[k].length === n && acc[k].every(isNum)))
      issues.push(`${k} must be ${n} numbers matching type`);
  if (acc.min && acc.max && n)
    for (let i = 0; i < n; i++) if (acc.min[i] > acc.max[i]) issues.push(`min[${i}] > max[${i}]`);
  const matrix = typeof acc.type === 'string' && acc.type.startsWith('MAT');
  let tailPadding = 0;
  let elementBytes = null, packedBytes = null, stride = null, spanBytes = null;
  if (t && n && isIdx(acc.count)) {
    elementBytes = accessorElementBytes(acc);
    // 每列起点按 4 字节对齐，最后一列之后允许省略尾部填充。
    if (matrix) tailPadding = (elementBytes - t.bytes * n) / Math.sqrt(n);
    packedBytes = elementBytes * acc.count;
    const bv = bufferViews && isIdx(acc.bufferView) ? bufferViews[acc.bufferView] : null;
    stride = bv?.byteStride ?? elementBytes; // 无 stride=紧密打包;有 stride=交错
    spanBytes = acc.count > 0 ? stride * (acc.count - 1) + elementBytes - tailPadding : 0;
    if (matrix && (((bv?.byteOffset ?? 0) + byteOffset) % 4 || stride % 4))
      issues.push('matrix columns must be 4-byte aligned');
    if (bv) {
      if (((bv.byteOffset ?? 0) + byteOffset) % t.bytes) issues.push('absolute accessor offset must align to component size');
      if (bv.byteStride !== undefined && bv.byteStride < elementBytes)
        issues.push('byteStride smaller than element size (elements would overlap)');
      if (byteOffset + spanBytes > bv.byteLength)
        issues.push('accessor data (byteOffset+span) exceeds bufferView byteLength');
      if (bv.byteStride !== undefined && semantic && !/^(POSITION|NORMAL|TANGENT|TEXCOORD|COLOR|JOINTS|WEIGHTS|_)/.test(semantic))
        warnings.push('byteStride is only meaningful for vertex attributes');
    } else if (acc.bufferView !== undefined && bufferViews) issues.push('bufferView index out of range');
    else if (acc.bufferView === undefined && !acc.sparse)
      warnings.push('no bufferView and no sparse: accessor reads as all zeros');
  }
  if (acc.sparse !== undefined) {
    const s = acc.sparse;
    unknownKeys(s, ['count', 'indices', 'values'], 'accessor.sparse', issues);
    if (!isIdx(s.count) || s.count === 0) issues.push('sparse.count must be a positive integer');
    if (isIdx(s.count) && isIdx(acc.count) && s.count > acc.count) issues.push('sparse.count exceeds accessor count');
    const si = s.indices || {}, sv = s.values || {};
    unknownKeys(si, ['bufferView', 'byteOffset', 'componentType'], 'sparse.indices', issues);
    unknownKeys(sv, ['bufferView', 'byteOffset'], 'sparse.values', issues);
    if (![5121, 5123, 5125].includes(si.componentType)) issues.push('sparse.indices componentType must be unsigned byte/short/int');
    if (!isIdx(si.bufferView) || !isIdx(sv.bufferView)) issues.push('sparse indices/values each need a bufferView');
    if (bufferViews) {
      const ibv = bufferViews[si.bufferView], vbv = bufferViews[sv.bufferView];
      if (!ibv || !vbv) issues.push('sparse bufferView index out of range');
      const indexSize = COMPONENT_TYPES[si.componentType]?.bytes;
      for (const [part, view, size] of [[si, ibv, indexSize], [sv, vbv, t?.bytes]]) {
        const offset = part.byteOffset ?? 0;
        if (!isIdx(offset) || (size && (offset % size || ((view?.byteOffset ?? 0) + offset) % size)))
          issues.push('sparse byteOffset invalid or misaligned');
        if (view && (view.byteStride !== undefined || view.target !== undefined))
          issues.push('sparse bufferView must not define byteStride or target');
      }
      if (vbv && matrix && ((vbv.byteOffset ?? 0) + (sv.byteOffset ?? 0)) % 4)
        issues.push('sparse matrix columns must be 4-byte aligned');
      if (ibv && isIdx(s.count) && (si.byteOffset ?? 0) + s.count * indexSize > ibv.byteLength)
        issues.push('sparse indices exceed their bufferView');
      if (vbv && elementBytes && isIdx(s.count) && (sv.byteOffset ?? 0) + s.count * elementBytes - tailPadding > vbv.byteLength)
        issues.push('sparse values exceed their bufferView');
    }
  }
  return { pass: issues.length === 0, issues, warnings, elementBytes, packedBytes, stride, spanBytes, normalized };
}

// ---------------------------------------------------------------- mesh/primitive
const ATTR_RULES = [ // [正则, 允许 type, 允许 componentType|null=任意, 说明]
  [/^POSITION$/, ['VEC3'], [5126]],
  [/^NORMAL$/, ['VEC3'], [5126]],
  [/^TANGENT$/, ['VEC4'], [5126]], // xyz 切线 + w=±1 手性
  [/^TEXCOORD_\d+$/, ['VEC2'], [5126, 5121, 5123]],
  [/^COLOR_\d+$/, ['VEC3', 'VEC4'], [5126, 5121, 5123]],
  [/^JOINTS_\d+$/, ['VEC4'], [5121, 5123]],
  [/^WEIGHTS_\d+$/, ['VEC4'], [5126, 5121, 5123]],
  [/^_/, null, null], // 自定义属性
];
export function primitiveAudit(prim = {}, accessors = []) {
  const issues = [], warnings = [];
  unknownKeys(prim, ['attributes', 'indices', 'material', 'mode', 'targets'], 'primitive', issues);
  const mode = prim.mode ?? 4;
  if (!Number.isInteger(mode) || mode < 0 || mode > 6) issues.push('mode must be 0..6 (POINTS..TRIANGLE_FAN)');
  const attrs = prim.attributes || {};
  if (!attrs.POSITION && attrs.POSITION !== 0) issues.push('attributes.POSITION is required in practice (no vertices without it)');
  let vertexCount = null;
  for (const [name, idx] of Object.entries(attrs)) {
    const rule = ATTR_RULES.find(([re]) => re.test(name));
    if (!rule) { issues.push(`unknown attribute semantic "${name}" (custom attributes must start with _)`); continue; }
    const acc = accessors[idx];
    if (!acc) { issues.push(`attribute ${name}: accessor index out of range`); continue; }
    if (rule[1] && !rule[1].includes(acc.type)) issues.push(`${name} must be ${rule[1].join('|')}, got ${acc.type}`);
    if (rule[2] && !rule[2].includes(acc.componentType)) issues.push(`${name} componentType ${acc.componentType} not allowed`);
    if ((name.startsWith('TEXCOORD') || name.startsWith('COLOR') || name.startsWith('WEIGHTS')) && acc.componentType !== 5126 && !acc.normalized)
      warnings.push(`${name} integer accessor without normalized reads as raw integers, not [0,1]`);
    if (vertexCount === null) vertexCount = acc.count;
    else if (acc.count !== vertexCount) issues.push(`attribute ${name} count ${acc.count} != vertex count ${vertexCount}`);
    const sub = accessorAudit(acc, { semantic: name });
    for (const i of sub.issues) issues.push(`${name}: ${i}`);
  }
  // JOINTS_n 与 WEIGHTS_n 必须成对
  for (const name of Object.keys(attrs)) {
    const m = name.match(/^(JOINTS|WEIGHTS)_(\d+)$/);
    if (m && !(m[1] === 'JOINTS' ? `WEIGHTS_${m[2]}` : `JOINTS_${m[2]}` in attrs))
      issues.push(`${name} without its pair (JOINTS_n/WEIGHTS_n must come together)`);
  }
  if (!attrs.NORMAL && mode >= 4) warnings.push('no NORMAL: flat shading must be derived by host, smooth look lost');
  if (prim.indices !== undefined) {
    const acc = accessors[prim.indices];
    if (!acc) issues.push('indices accessor out of range');
    else {
      if (acc.type !== 'SCALAR' || ![5121, 5123, 5125].includes(acc.componentType))
        issues.push('indices must be SCALAR unsigned byte/short/int');
      if (acc.normalized) issues.push('indices must not be normalized');
      if (mode === 4 && acc.count % 3 !== 0) issues.push('TRIANGLES index count not a multiple of 3');
    }
  } else if (mode === 4 && vertexCount !== null && vertexCount % 3 !== 0)
    issues.push('non-indexed TRIANGLES vertex count not a multiple of 3');
  const targets = prim.targets || [];
  targets.forEach((tg, ti) => {
    for (const [name, idx] of Object.entries(tg)) {
      if (!['POSITION', 'NORMAL', 'TANGENT'].includes(name)) { issues.push(`targets[${ti}]: only POSITION/NORMAL/TANGENT deltas allowed, got ${name}`); continue; }
      const acc = accessors[idx];
      if (!acc) { issues.push(`targets[${ti}].${name}: accessor out of range`); continue; }
      if (vertexCount !== null && acc.count !== vertexCount) issues.push(`targets[${ti}].${name} count != vertex count`);
      if (attrs[name] === undefined && name !== 'POSITION') warnings.push(`targets[${ti}].${name} delta without base ${name} attribute`);
    }
    if (ti > 0 && Object.keys(tg).sort().join() !== Object.keys(targets[0]).sort().join())
      issues.push(`targets[${ti}] attribute set differs from targets[0] (all targets must match)`);
  });
  return { pass: issues.length === 0, issues, warnings, mode, modeName: PRIMITIVE_MODES[mode], vertexCount, targetCount: targets.length };
}

export function meshAudit(mesh = {}, accessors = []) {
  const issues = [];
  unknownKeys(mesh, ['primitives', 'weights'], 'mesh', issues);
  if (!Array.isArray(mesh.primitives) || mesh.primitives.length === 0) issues.push('mesh.primitives must be a non-empty array');
  const prims = (mesh.primitives || []).map(p => primitiveAudit(p, accessors));
  prims.forEach((r, i) => r.issues.forEach(x => issues.push(`primitives[${i}]: ${x}`)));
  const targetCount = prims[0]?.targetCount ?? 0;
  if (prims.some(r => r.targetCount !== targetCount)) issues.push('all primitives of a mesh must have the same morph target count');
  if (mesh.weights !== undefined && !(Array.isArray(mesh.weights) && mesh.weights.length === targetCount && mesh.weights.every(isNum)))
    issues.push(`mesh.weights must be ${targetCount} numbers (one per morph target)`);
  return { pass: issues.length === 0, issues, targetCount, primitives: prims };
}

// morph 求值:base + Σ w_i * delta_i(逐分量,weights 可超 [0,1] 外推)
export function morphBlend(base, deltas, weights) {
  if (deltas.length !== weights.length) throw new Error('morphBlend: deltas/weights length mismatch');
  return base.map((b, i) => b + deltas.reduce((s, d, k) => s + weights[k] * d[i], 0));
}

// ---------------------------------------------------------------- texture/image/sampler
export function samplerAudit(sampler = {}) {
  const issues = [], warnings = [];
  unknownKeys(sampler, ['magFilter', 'minFilter', 'wrapS', 'wrapT'], 'sampler', issues);
  const r = { magFilter: sampler.magFilter ?? null, minFilter: sampler.minFilter ?? null, wrapS: sampler.wrapS ?? 10497, wrapT: sampler.wrapT ?? 10497 };
  if (r.magFilter !== null && !SAMPLER_FILTERS.mag.includes(r.magFilter)) issues.push('magFilter must be 9728 NEAREST or 9729 LINEAR (no mip modes)');
  if (r.minFilter !== null && !SAMPLER_FILTERS.min.includes(r.minFilter)) issues.push('minFilter must be one of 9728/9729/9984/9985/9986/9987');
  for (const k of ['wrapS', 'wrapT']) if (!SAMPLER_WRAPS.includes(r[k])) issues.push(`${k} must be 10497 REPEAT, 33071 CLAMP_TO_EDGE or 33648 MIRRORED_REPEAT`);
  if (r.minFilter !== null && r.minFilter < 9984) warnings.push('minFilter without mipmaps: distant texture shimmers (host must still generate or accept aliasing)');
  return { pass: issues.length === 0, issues, warnings, resolved: r, usesMipmaps: r.minFilter !== null && r.minFilter >= 9984 };
}

export function imageAudit(image = {}, bufferViews = null) {
  const issues = [];
  unknownKeys(image, ['uri', 'mimeType', 'bufferView'], 'image', issues);
  const hasUri = image.uri !== undefined, hasBv = image.bufferView !== undefined;
  if (hasUri === hasBv) issues.push('image needs exactly one of uri / bufferView');
  if (hasBv) {
    if (!['image/png', 'image/jpeg'].includes(image.mimeType)) issues.push('bufferView image needs mimeType image/png or image/jpeg (core formats)');
    if (bufferViews && !bufferViews[image.bufferView]) issues.push('image bufferView out of range');
  }
  if (hasUri && image.mimeType !== undefined) issues.push('mimeType only applies to bufferView images');
  return { pass: issues.length === 0, issues, embedded: hasBv };
}

export function textureAudit(texture = {}, { images = null, samplers = null } = {}) {
  const issues = [];
  unknownKeys(texture, ['sampler', 'source'], 'texture', issues);
  if (texture.source !== undefined && images && !images[texture.source]) issues.push('texture.source image index out of range');
  if (texture.sampler !== undefined && samplers && !samplers[texture.sampler]) issues.push('texture.sampler index out of range');
  // source/sampler 都可缺省:无 sampler=REPEAT+宿主自动过滤;无 source 由扩展供图(核心下无图)
  return { pass: issues.length === 0, issues, hasSource: texture.source !== undefined, hasSampler: texture.sampler !== undefined };
}

// ---------------------------------------------------------------- scene/node
export function nodeLocalMatrix(node = {}) {
  if (node.matrix) {
    if (!(Array.isArray(node.matrix) && node.matrix.length === 16 && node.matrix.every(isNum)))
      throw new Error('nodeLocalMatrix: matrix must be 16 numbers (column-major)');
    return [...node.matrix];
  }
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  // 列主序 T*R*S
  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

export function sceneGraphAudit(gltf = {}) {
  const issues = [], warnings = [];
  const nodes = gltf.nodes || [], scenes = gltf.scenes || [];
  const parent = new Map();
  nodes.forEach((node, i) => {
    unknownKeys(node, ['camera', 'children', 'skin', 'matrix', 'mesh', 'rotation', 'scale', 'translation', 'weights'], `nodes[${i}]`, issues);
    const hasMatrix = node.matrix !== undefined;
    const hasTRS = ['translation', 'rotation', 'scale'].some(k => node[k] !== undefined);
    if (hasMatrix && hasTRS) issues.push(`nodes[${i}]: matrix and TRS are mutually exclusive`);
    if (hasMatrix && !(Array.isArray(node.matrix) && node.matrix.length === 16)) issues.push(`nodes[${i}]: matrix must have 16 elements`);
    if (node.translation && !(node.translation.length === 3 && node.translation.every(isNum))) issues.push(`nodes[${i}]: translation must be vec3`);
    if (node.scale && !(node.scale.length === 3 && node.scale.every(isNum))) issues.push(`nodes[${i}]: scale must be vec3`);
    if (node.rotation) {
      if (!(node.rotation.length === 4 && node.rotation.every(isNum))) issues.push(`nodes[${i}]: rotation must be quaternion xyzw`);
      else {
        const len = Math.hypot(...node.rotation);
        if (Math.abs(len - 1) > 1e-4) issues.push(`nodes[${i}]: rotation quaternion not unit length (${len})`);
      }
    }
    for (const k of ['mesh', 'camera', 'skin'])
      if (node[k] !== undefined && !isIdx(node[k])) issues.push(`nodes[${i}].${k} must be an index`);
    if (node.skin !== undefined && node.mesh === undefined) issues.push(`nodes[${i}]: skin requires mesh on the same node`);
    if (node.weights !== undefined) {
      if (!node.weights.every(isNum)) issues.push(`nodes[${i}]: weights must be numbers`);
      const mesh = gltf.meshes?.[node.mesh];
      const tc = mesh?.primitives?.[0]?.targets?.length;
      if (tc !== undefined && node.weights.length !== tc) issues.push(`nodes[${i}]: weights length ${node.weights.length} != morph targets ${tc}`);
    }
    for (const c of node.children || []) {
      if (!nodes[c]) issues.push(`nodes[${i}]: child ${c} out of range`);
      else if (parent.has(c)) issues.push(`node ${c} has two parents (${parent.get(c)} and ${i}): scene must be a tree, not a DAG`);
      else parent.set(c, i);
    }
  });
  // 环检测(DFS 三色)
  const state = new Array(nodes.length).fill(0);
  const visit = i => {
    state[i] = 1;
    for (const c of nodes[i].children || []) {
      if (!nodes[c]) continue;
      if (state[c] === 1) issues.push(`cycle in node hierarchy at node ${c}`);
      else if (state[c] === 0) visit(c);
    }
    state[i] = 2;
  };
  nodes.forEach((_, i) => { if (state[i] === 0) visit(i); });
  scenes.forEach((scene, i) => {
    unknownKeys(scene, ['nodes'], `scenes[${i}]`, issues);
    for (const root of scene.nodes || []) {
      if (!nodes[root]) issues.push(`scenes[${i}]: root ${root} out of range`);
      else if (parent.has(root)) issues.push(`scenes[${i}]: root ${root} also has a parent (roots must be parentless)`);
    }
  });
  if (gltf.scene !== undefined && !scenes[gltf.scene]) issues.push('default scene index out of range');
  const reachable = new Set();
  const walk = i => { if (reachable.has(i) || !nodes[i]) return; reachable.add(i); (nodes[i].children || []).forEach(walk); };
  (scenes[gltf.scene ?? 0]?.nodes || []).forEach(walk);
  const orphans = nodes.map((_, i) => i).filter(i => !reachable.has(i));
  if (orphans.length && scenes.length) warnings.push(`nodes not reachable from default scene: ${orphans.join(',')} (legal, but usually dead weight)`);
  return { pass: issues.length === 0, issues, warnings, orphans, defaultScene: gltf.scene ?? 0 };
}

export function assetAudit(gltf = {}, { supportedExtensions = [] } = {}) {
  const issues = [], warnings = [];
  unknownKeys(gltf, ['asset', 'scene', 'scenes', 'nodes', 'cameras', 'animations', 'materials', 'meshes', 'skins', 'textures', 'images', 'samplers', 'accessors', 'bufferViews', 'buffers', 'extensionsUsed', 'extensionsRequired'], 'gltf', issues);
  const a = gltf.asset || {};
  unknownKeys(a, ['copyright', 'generator', 'version', 'minVersion'], 'asset', issues);
  if (a.version !== '2.0') issues.push(`asset.version must be "2.0", got ${JSON.stringify(a.version)}`);
  if (a.minVersion !== undefined && a.minVersion !== '2.0') warnings.push(`asset.minVersion ${a.minVersion}: reader may refuse`);
  const admission = admitExtensions(gltf, supportedExtensions);
  issues.push(...admission.issues);
  for (const ext of admission.reject)
    issues.push(`extensionsRequired "${ext}" not supported by host: must refuse, not render wrong`);
  for (const ext of admission.degrade)
    warnings.push(`extensionsUsed "${ext}" ignored: core fallback must still look plausible`);
  return { pass: issues.length === 0, issues, warnings };
}

// ---------------------------------------------------------------- animation
const PATH_OUTPUT = { translation: 'VEC3', rotation: 'VEC4', scale: 'VEC3', weights: 'SCALAR' };
export function animationSamplerAudit(sampler = {}, accessors = [], { path = null, targetCount = null } = {}) {
  const issues = [], warnings = [];
  unknownKeys(sampler, ['input', 'interpolation', 'output'], 'animation.sampler', issues);
  const interp = sampler.interpolation ?? 'LINEAR';
  if (!INTERPOLATIONS.includes(interp)) issues.push('interpolation must be LINEAR|STEP|CUBICSPLINE');
  const input = accessors[sampler.input], output = accessors[sampler.output];
  if (!input) issues.push('sampler.input accessor out of range');
  else {
    if (input.type !== 'SCALAR' || input.componentType !== 5126) issues.push('sampler.input must be SCALAR float (seconds)');
    if (!input.min || !input.max) issues.push('sampler.input must define min/max (time range)');
  }
  if (!output) issues.push('sampler.output accessor out of range');
  let keyframes = input?.count ?? null, valuesPerKeyframe = null;
  if (input && output) {
    const per = interp === 'CUBICSPLINE' ? 3 : 1; // in-tangent, value, out-tangent
    if (path === 'weights' && targetCount) valuesPerKeyframe = targetCount;
    else if (path && PATH_OUTPUT[path]) valuesPerKeyframe = 1;
    const expected = keyframes * per * (valuesPerKeyframe ?? 1);
    if (output.count !== expected)
      issues.push(`sampler.output count ${output.count} != keyframes(${keyframes}) x ${per}${valuesPerKeyframe > 1 ? ` x targets(${valuesPerKeyframe})` : ''} = ${expected}`);
    if (path && PATH_OUTPUT[path] && output.type !== PATH_OUTPUT[path])
      issues.push(`output type for ${path} must be ${PATH_OUTPUT[path]}, got ${output.type}`);
    if (output.componentType !== 5126) warnings.push('animation output not float: quantization steps may show');
  }
  return { pass: issues.length === 0, issues, warnings, interpolation: interp, keyframes };
}

export function animationAudit(anim = {}, { accessors = [], nodes = [], meshes = [] } = {}) {
  const issues = [];
  unknownKeys(anim, ['channels', 'samplers'], 'animation', issues);
  if (!anim.channels?.length || !anim.samplers?.length) issues.push('animation needs non-empty channels and samplers');
  (anim.channels || []).forEach((ch, i) => {
    unknownKeys(ch, ['sampler', 'target'], `channels[${i}]`, issues);
    if (!anim.samplers?.[ch.sampler]) issues.push(`channels[${i}]: sampler index out of range`);
    const t = ch.target || {};
    unknownKeys(t, ['node', 'path'], `channels[${i}].target`, issues);
    if (!ANIMATION_PATHS.includes(t.path)) issues.push(`channels[${i}]: path must be translation|rotation|scale|weights`);
    if (t.node !== undefined && nodes.length && !nodes[t.node]) issues.push(`channels[${i}]: target node out of range`);
    if (t.node !== undefined && nodes[t.node]?.matrix !== undefined)
      issues.push(`channels[${i}]: animated node must use TRS, not matrix`);
    const node = nodes[t.node];
    const targetCount = t.path === 'weights' ? meshes[node?.mesh]?.primitives?.[0]?.targets?.length ?? null : null;
    if (anim.samplers?.[ch.sampler]) {
      const sub = animationSamplerAudit(anim.samplers[ch.sampler], accessors, { path: t.path, targetCount });
      sub.issues.forEach(x => issues.push(`channels[${i}]: ${x}`));
    }
  });
  return { pass: issues.length === 0, issues };
}

function slerp(a, b, u) {
  let dot = a.reduce((s, v, i) => s + v * b[i], 0);
  const bb = dot < 0 ? b.map(v => -v) : b; dot = Math.abs(dot);
  if (dot > 0.9995) { const r = a.map((v, i) => v + u * (bb[i] - v)); const l = Math.hypot(...r); return r.map(v => v / l); }
  const th = Math.acos(Math.min(1, dot)), s = Math.sin(th);
  return a.map((v, i) => (Math.sin((1 - u) * th) * v + Math.sin(u * th) * bb[i]) / s);
}

// 动画求值:times 升序秒;values 每关键帧一个数组(CUBICSPLINE 为
// [inTangent, value, outTangent] 三元组数组)。区间外钳到端点(不外推)。
export function sampleAnimation({ interpolation = 'LINEAR', times, values, t, path = null }) {
  if (!INTERPOLATIONS.includes(interpolation)) throw new Error('sampleAnimation: bad interpolation');
  if (!times?.length || times.length !== values.length) throw new Error('sampleAnimation: times/values mismatch');
  const val = k => (interpolation === 'CUBICSPLINE' ? values[k][1] : values[k]);
  if (t <= times[0]) return [...val(0)];
  if (t >= times[times.length - 1]) return [...val(times.length - 1)];
  let k = 0; while (k < times.length - 2 && t >= times[k + 1]) k++;
  const dt = times[k + 1] - times[k], u = dt > 0 ? (t - times[k]) / dt : 0;
  if (interpolation === 'STEP') return [...val(k)];
  if (interpolation === 'LINEAR') {
    if (path === 'rotation') return slerp(values[k], values[k + 1], u);
    return values[k].map((v, i) => v + u * (values[k + 1][i] - v));
  }
  // CUBICSPLINE:三次 Hermite,切线按区间时长缩放
  const [, p0, m0] = values[k], [m1, p1] = values[k + 1];
  const u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
  const r = p0.map((v, i) => h00 * v + h10 * dt * m0[i] + h01 * p1[i] + h11 * dt * m1[i]);
  if (path === 'rotation') { const l = Math.hypot(...r); return r.map(v => v / l); } // 规范要求归一
  return r;
}

// ---------------------------------------------------------------- skin
export function skinAudit(skin = {}, { accessors = [], nodes = [] } = {}) {
  const issues = [], warnings = [];
  unknownKeys(skin, ['inverseBindMatrices', 'skeleton', 'joints'], 'skin', issues);
  if (!Array.isArray(skin.joints) || skin.joints.length === 0) issues.push('skin.joints must be a non-empty array');
  const joints = skin.joints || [];
  if (new Set(joints).size !== joints.length) issues.push('skin.joints contains duplicates (JOINTS index mapping breaks)');
  joints.forEach((j, i) => { if (nodes.length && !nodes[j]) issues.push(`joints[${i}] node ${j} out of range`); });
  if (skin.inverseBindMatrices !== undefined) {
    const acc = accessors[skin.inverseBindMatrices];
    if (!acc) issues.push('inverseBindMatrices accessor out of range');
    else {
      if (acc.type !== 'MAT4' || acc.componentType !== 5126) issues.push('inverseBindMatrices must be MAT4 float');
      if (acc.count !== joints.length) issues.push(`inverseBindMatrices count ${acc.count} != joints ${joints.length} (order must match joints array)`);
      if (acc.normalized) issues.push('inverseBindMatrices must not be normalized');
    }
  } else warnings.push('no inverseBindMatrices: identity bind assumed (only correct if joints are already in bind pose at origin)');
  if (skin.skeleton !== undefined && nodes.length && !nodes[skin.skeleton]) issues.push('skeleton node out of range');
  return { pass: issues.length === 0, issues, warnings, jointCount: joints.length };
}

// 蒙皮权重:规范期望和为 1;求值前归一,全零权重是坏数据(顶点塌到原点)。
export function skinWeightsAudit(weights4) {
  const sum = weights4.reduce((s, v) => s + v, 0);
  const issues = [];
  if (weights4.some(v => !(v >= 0))) issues.push('skin weight negative or NaN');
  if (sum === 0) issues.push('all-zero skin weights: vertex collapses to origin');
  return { pass: issues.length === 0, issues, sum, normalized: sum > 0 ? weights4.map(v => v / sum) : weights4 };
}

// ---------------------------------------------------------------- camera
export function cameraAudit(camera = {}) {
  const issues = [], warnings = [];
  unknownKeys(camera, ['orthographic', 'perspective', 'type'], 'camera', issues);
  if (!['perspective', 'orthographic'].includes(camera.type)) issues.push('camera.type must be perspective|orthographic');
  if (camera.type === 'perspective') {
    const p = camera.perspective || {};
    unknownKeys(p, ['aspectRatio', 'yfov', 'zfar', 'znear'], 'camera.perspective', issues);
    if (camera.orthographic) issues.push('perspective camera must not carry orthographic object');
    if (!(p.yfov > 0 && p.yfov < Math.PI)) issues.push('yfov must be in (0, PI) radians');
    if (!(p.znear > 0)) issues.push('znear must be > 0');
    if (p.zfar !== undefined && !(p.zfar > p.znear)) issues.push('zfar must be > znear when present');
    if (p.zfar === undefined) warnings.push('no zfar: infinite projection (depth precision differs, host must support)');
    if (p.aspectRatio !== undefined && !(p.aspectRatio > 0)) issues.push('aspectRatio must be > 0');
    if (p.zfar && p.znear && p.zfar / p.znear > 10000) warnings.push(`zfar/znear ratio ${Math.round(p.zfar / p.znear)}: depth precision will z-fight`);
  }
  if (camera.type === 'orthographic') {
    const o = camera.orthographic || {};
    unknownKeys(o, ['xmag', 'ymag', 'zfar', 'znear'], 'camera.orthographic', issues);
    if (camera.perspective) issues.push('orthographic camera must not carry perspective object');
    for (const k of ['xmag', 'ymag', 'zfar', 'znear']) if (!isNum(o[k])) issues.push(`orthographic.${k} is required`);
    if (isNum(o.zfar) && isNum(o.znear) && o.zfar <= o.znear) issues.push('orthographic zfar must be > znear');
    if (o.xmag === 0 || o.ymag === 0) issues.push('xmag/ymag must be non-zero (half extents)');
  }
  return { pass: issues.length === 0, issues, warnings };
}

// 投影矩阵(列主序,右手系,相机看 -Z,NDC z in [-1,1] OpenGL 约定)。
export function projectionMatrix(camera, viewportAspect = 1) {
  const audit = cameraAudit(camera);
  if (!audit.pass) throw new Error('projectionMatrix: ' + audit.issues.join('; '));
  if (camera.type === 'perspective') {
    const p = camera.perspective, aspect = p.aspectRatio ?? viewportAspect;
    const f = 1 / Math.tan(p.yfov / 2);
    const m = new Array(16).fill(0);
    m[0] = f / aspect; m[5] = f; m[11] = -1;
    if (p.zfar === undefined) { m[10] = -1; m[14] = -2 * p.znear; }
    else { m[10] = (p.zfar + p.znear) / (p.znear - p.zfar); m[14] = 2 * p.zfar * p.znear / (p.znear - p.zfar); }
    return m;
  }
  const o = camera.orthographic, m = new Array(16).fill(0);
  m[0] = 1 / o.xmag; m[5] = 1 / o.ymag; m[10] = -2 / (o.zfar - o.znear); m[15] = 1;
  m[14] = -(o.zfar + o.znear) / (o.zfar - o.znear);
  return m;
}
