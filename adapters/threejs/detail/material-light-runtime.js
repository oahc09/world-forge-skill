// detail/material-light-runtime @approx
// 生成质量 04-07 的可运行参考实现与真实调用路径:材质多尺度响应、
// 材质环境耦合、复杂材质、光照空间层次。规格
// spec/generation-quality-mechanisms.md §04-§07。
// 分工:解析式与审计判据复用 detail/generation-quality 纯核
// (materialDistanceResponse / envCouplingWeights /
// complexMaterialAudit / lightingHierarchyPlan 等),法线方差转粗糙度
// 与 systems/specular-aa 对照,环境场通道来自
// systems/environment-field,材质参数名对齐 materials/material-router
// 消费的 MeshPhysicalMaterial 字段。本文件补的是「纯核结果怎么变成
// 宿主每帧/每材质真正消费的参数表」这一层:距离联动采样档、逐点
// 环境调制与 uniform/顶点色两条消费路、四瓣复杂材质的设备降级阶梯、
// 主体-背景分离的剂量反解与回滚判据。
// 零依赖、不 import THREE:输出纯数据参数表,宿主注入 THREE 后
// new THREE.MeshPhysicalMaterial(params) 或逐字段赋值即可;uniform
// 对象是 {value} 形状,顶点色是 Float32Array,均可直接挂载。
// 非法输入 fail-closed(抛错),不静默钳制坏输入;剂量触界时如实
// 报告 achievable=false 与残差,不假装达标。数值带为
// tuned/estimated 起始档,未跨题标定;未实渲,PARTIAL,不宣称画面达标。
import {
  materialDistanceResponse, materialDistanceAudit,
  envCouplingWeights, envCouplingAudit,
  complexMaterialAudit, thinFilmPhase,
  lightingHierarchyPlan, lightingHierarchyAudit,
} from './generation-quality.js';
import { specularAARoughness } from '../systems/specular-aa.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const clamp01 = x => clamp(x, 0, 1);
const finite = x => typeof x === 'number' && Number.isFinite(x);
function req(cond, msg) { if (!cond) throw new Error('material-light-runtime: ' + msg); }
function req01(name, v) { req(finite(v) && v >= 0 && v <= 1, name + ' outside [0,1]: ' + v); }
function reqColor(name, c, { positive = false } = {}) {
  req(Array.isArray(c) && c.length === 3 && c.every(finite), name + ' must be [r,g,b] numbers');
  for (const v of c) req(v >= 0 && v <= 1, name + ' channel outside [0,1]: ' + v);
  if (positive) for (const v of c) req(v > 0, name + ' channel must be > 0 for multiplier semantics');
  return [...c];
}
// 线性 RGB 数组 -> sRGB hex 数,MeshPhysicalMaterial 构造器可直接消费。
const linearToSrgb = c => c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
export function linearRgbToHex(rgb) {
  const [r, g, b] = reqColor('rgb', rgb);
  const byte = v => Math.round(clamp01(linearToSrgb(v)) * 255);
  return (byte(r) << 16) | (byte(g) << 8) | byte(b);
}

// ---------- 04 材质多尺度响应:距离联动 + 采样档 ----------
// 调用路径:宿主每帧(或相机移动超阈值时)对每个材质按其代表距离
// 调 distanceMaterialResponse,把 effectiveNormalStrength 写进
// material.normalScale、effectiveRoughness 写进 material.roughness
// (applyDistanceResponse 代劳),sampling 给纹理的 mip/aniso 档;
// 逐像素的法线方差细化仍归 specular-aa 的 shader 注入,本件给的是
// 材质级粗档,两者同向不冲突(specularAaRoughness 字段即对照值)。
// enabled=false 是 bypass:常数响应不随距离变,远距判据必须抓到。
export function distanceMaterialResponse({
  distance, pixelFootprint, fovDeg = 45, screenHeightPx = 900,
  microFeatureSize, baseRoughness, normalStrength = 1,
  textureSizePx = null, textureWorldSpan = null,
  maxAnisotropy = 8, cosView = 1, enabled = true,
} = {}) {
  req01('baseRoughness', baseRoughness);
  req(finite(normalStrength) && normalStrength >= 0, 'normalStrength must be >= 0');
  req(finite(microFeatureSize) && microFeatureSize > 0, 'microFeatureSize must be > 0');
  req(finite(maxAnisotropy) && maxAnisotropy >= 1, 'maxAnisotropy must be >= 1');
  req(finite(cosView) && cosView > 0 && cosView <= 1, 'cosView outside (0,1]');
  if (textureSizePx !== null) req(finite(textureSizePx) && textureSizePx >= 1, 'textureSizePx must be >= 1');
  if (textureWorldSpan !== null) req(finite(textureWorldSpan) && textureWorldSpan > 0, 'textureWorldSpan must be > 0');
  // 足迹解析复用纯核;enabled=false 时仍算足迹供审计定位,但响应恒定。
  const core = materialDistanceResponse({
    roughness: baseRoughness, normalStrength, microFeatureSize,
    distance, pixelFootprint, fovDeg, screenHeightPx,
  });
  const fade = enabled ? core.fade : 1;
  const effectiveNormalStrength = enabled ? core.effectiveNormalStrength : normalStrength;
  const effectiveRoughness = enabled ? core.effectiveRoughness : baseRoughness;
  // 被足迹平均掉的法线方差(Toksvig 式,与纯核同账),供宿主与
  // specular-aa 的逐像素方差对照,避免两处重复计入时无账可查。
  const transferredVariance = enabled ? 0.25 * normalStrength * normalStrength * (1 - core.fade) : 0;
  // 采样档:mip 由足迹/纹素世界尺寸之比决定;没给纹理跨度时退化为
  // 足迹/微特征之比的相对档并如实标注 basis,不冒充绝对 mip。
  let mipLevel, mipBasis;
  if (textureSizePx !== null && textureWorldSpan !== null) {
    const texelWorld = textureWorldSpan / textureSizePx;
    mipLevel = clamp(Math.log2(Math.max(core.footprint / texelWorld, 1)), 0, Math.log2(textureSizePx));
    mipBasis = 'texture';
  } else {
    mipLevel = clamp(Math.log2(Math.max(core.ratio, 1)), 0, 12);
    mipBasis = 'relative-to-micro-feature';
  }
  // 各向异性由掠射角决定:足迹沿视线方向被拉长 1/cosView 倍,
  // 取不超过设备上限的最高 2 的幂档(three 的 anisotropy 语义)。
  const desiredAniso = Math.min(1 / Math.max(cosView, 1 / 16), maxAnisotropy);
  let anisotropy = 1;
  while (anisotropy * 2 <= desiredAniso) anisotropy *= 2;
  return {
    enabled, distance: distance ?? null,
    footprint: core.footprint, ratio: core.ratio, fade,
    baseRoughness, normalStrength,
    effectiveNormalStrength, effectiveRoughness,
    transferredVariance,
    // 对照:同一方差经 specular-aa 的 alpha 域公式得到的粗糙度。
    // 两式量级应同向;宿主若已注入 specular-aa,材质级粗糙度用
    // baseRoughness 即可,方差只在 shader 里计一次,别双计。
    specularAaRoughness: specularAARoughness(baseRoughness, transferredVariance),
    sampling: {
      mipLevel, mipBasis, anisotropy,
      minFilter: mipLevel > 0.5 ? 'LinearMipmapLinearFilter' : 'LinearFilter',
      generateMipmaps: true,
    },
  };
}
// 多距离审计:复用纯核的单调/远距收敛判据,另查 mip 随距离不降、
// aniso 不超设备上限。常数响应(bypass)的远距 fade=1 在此判负。
export function distanceResponseAudit(samples = [], { farFadeMax = 0.15, maxAnisotropy = 8 } = {}) {
  const issues = [];
  if (samples.length < 2) return { pass: false, issues: ['need >= 2 distance samples'] };
  for (const s of samples) req(finite(s.distance), 'each sample needs its distance for ordering');
  const core = materialDistanceAudit(samples, { farFadeMax });
  issues.push(...core.issues);
  const sorted = [...samples].sort((a, b) => a.distance - b.distance);
  for (let i = 1; i < sorted.length; i++)
    if (sorted[i].sampling.mipLevel < sorted[i - 1].sampling.mipLevel - 1e-9)
      issues.push('mip level falls with distance at ' + sorted[i].distance + ': sampling tier not distance-linked');
  for (const s of sorted)
    if (s.sampling.anisotropy > maxAnisotropy)
      issues.push('anisotropy ' + s.sampling.anisotropy + ' exceeds device cap ' + maxAnisotropy);
  return { pass: issues.length === 0, issues };
}
// 把响应写进宿主材质对象(注入式,不 import THREE):normalScale 是
// Vector2 形状时用 set,否则写 {x,y};roughness 直接赋值。返回回执
// 供宿主记账与 bypass 对照(关联动时写回的是常数)。
export function applyDistanceResponse(material, response) {
  req(material && typeof material === 'object', 'material object required');
  req(response && finite(response.effectiveNormalStrength) && finite(response.effectiveRoughness),
    'response from distanceMaterialResponse required');
  if (material.normalScale && typeof material.normalScale.set === 'function')
    material.normalScale.set(response.effectiveNormalStrength, response.effectiveNormalStrength);
  else material.normalScale = { x: response.effectiveNormalStrength, y: response.effectiveNormalStrength };
  material.roughness = response.effectiveRoughness;
  return { normalScale: response.effectiveNormalStrength, roughness: response.effectiveRoughness, enabled: response.enabled };
}

// ---------- 05 材质环境耦合:逐点调制 + uniform/顶点色消费 ----------
// 调用路径:宿主从几何与环境场取逐点量(法线、归一高度、曲率、
// 遮蔽、湿度场、积尘源强弱),调 envCoupledMaterial 得到调制表;
// 消费二选一:envCouplingUniforms 生成 uniform 对象挂 onBeforeCompile
// 或 ShaderMaterial(逐材质一档,适合整体湿度/尘源随时间变),
// envCoupledBatch 把一批点烘成顶点色 + roughness/metalness 属性
// 数组(逐顶点一档,适合静态几何)。权重本体复用 envCouplingWeights:
// 湿尘互斥、总覆盖封顶、六权重和为一;积尘源在此后乘到 dust 上、
// 差额回填 base,守恒与互斥都不破。
const ENV_LAYER_DEFAULTS = {
  dustColor: [0.62, 0.56, 0.47],       // 干尘层色(线性)
  oxidationColor: [0.45, 0.23, 0.12],  // 氧化层色(线性)
  wetDarkening: 0.45,                  // 湿润压暗比例
  occlusionDarkening: 0.55,            // 遮蔽压暗比例
};
export function envCoupledMaterial({
  base, point = {}, fields = {}, maxCoverage = 0.85, enabled = true,
  dustColor = ENV_LAYER_DEFAULTS.dustColor,
  oxidationColor = ENV_LAYER_DEFAULTS.oxidationColor,
} = {}) {
  req(base && typeof base === 'object', 'base {albedo, roughness, metalness} required');
  const albedo = reqColor('base.albedo', base.albedo, { positive: true });
  req01('base.roughness', base.roughness);
  req01('base.metalness', base.metalness);
  const dust = reqColor('dustColor', dustColor);
  const oxide = reqColor('oxidationColor', oxidationColor);
  const { normal = [0, 1, 0], height01 = 0.5, curvature = 0, occlusion = 0 } = point;
  const { wetness = 0.5, dustSource = 1, exposure = 0.5 } = fields;
  req01('fields.dustSource', dustSource);
  // envCouplingWeights 内部校验 normal/height01/curvature/occlusion/
  // wetness/exposure/maxCoverage,坏输入在此抛错,不另写一份校验。
  let weights = envCouplingWeights({ normal, height01, curvature, occlusion, wetness, exposure, maxCoverage });
  if (!enabled) {
    weights = { wet: 0, dust: 0, wear: 0, oxidation: 0, occlusion: 0, base: 1 };
  } else if (dustSource < 1) {
    const removed = weights.dust * (1 - dustSource);
    weights = { ...weights, dust: weights.dust * dustSource, base: weights.base + removed };
  }
  // 逐层颜色:湿层是基底压暗,尘/氧化是异色层,磨损略提亮基底,
  // 遮蔽层压暗。albedoOut 是六权重对层色的加权和(权重和为一),
  // albedoMultiplier 供宿主乘到已有 albedo 贴图上。
  const layerColors = {
    base: albedo,
    wet: albedo.map(v => v * (1 - ENV_LAYER_DEFAULTS.wetDarkening)),
    dust,
    wear: albedo.map(v => clamp01(v * 1.08)),
    oxidation: oxide,
    occlusion: albedo.map(v => v * (1 - ENV_LAYER_DEFAULTS.occlusionDarkening)),
  };
  const albedoOut = [0, 1, 2].map(i =>
    Object.entries(weights).reduce((a, [k, w]) => a + w * layerColors[k][i], 0));
  const albedoMultiplier = albedoOut.map((v, i) => v / albedo[i]);
  // 粗糙度:尘与氧化变糙,湿膜与磨损变光;金属度:氧化层是非金属,
  // 按氧化权重扣减,湿膜轻微压低。全部封顶在 [0,1] 是物理域,
  // 不是把坏输入钳成合法——输入合法性已在上面 fail-closed。
  const roughness = clamp01(base.roughness
    + weights.dust * 0.25 + weights.oxidation * 0.20
    - weights.wet * 0.35 - weights.wear * 0.15);
  const metalness = clamp01(base.metalness * (1 - weights.oxidation * 0.85) * (1 - weights.wet * 0.10));
  return {
    enabled, weights,
    roughness, metalness,
    albedo: albedoOut, albedoMultiplier,
    oxidationBlend: weights.oxidation,
    coverage: 1 - weights.base,
  };
}
// uniform 消费路:纯 {value} 对象,宿主挂到 shader.uniforms 或
// ShaderMaterial.uniforms;shader 侧按 uEnvWeights 分量混合层色。
export function envCouplingUniforms(modulation) {
  req(modulation && modulation.weights, 'modulation from envCoupledMaterial required');
  const w = modulation.weights;
  return {
    uEnvWeights: { value: [w.wet, w.dust, w.wear, w.oxidation] },
    uEnvOcclusionBase: { value: [w.occlusion, w.base] },
    uEnvRoughnessMetalness: { value: [modulation.roughness, modulation.metalness] },
    uEnvAlbedoMultiplier: { value: [...modulation.albedoMultiplier] },
  };
}
// 顶点色消费路:一批点一次烘焙。points 每项 {point, fields};
// 返回调制表数组与可直接建 BufferAttribute 的 Float32Array
// (vertexColors 乘 albedo 贴图,roughnessMetalness 供自定义属性)。
export function envCoupledBatch(points = [], { base, maxCoverage = 0.85, enabled = true } = {}) {
  req(Array.isArray(points) && points.length > 0, 'points must be a non-empty array');
  const modulations = points.map(p => envCoupledMaterial({
    base, point: p.point ?? {}, fields: p.fields ?? {}, maxCoverage, enabled,
  }));
  const vertexColors = new Float32Array(points.length * 3);
  const roughnessMetalness = new Float32Array(points.length * 2);
  modulations.forEach((m, i) => {
    vertexColors.set(m.albedoMultiplier.map(v => clamp01(v)), i * 3);
    roughnessMetalness.set([m.roughness, m.metalness], i * 2);
  });
  return { modulations, vertexColors, roughnessMetalness };
}
// 方向性审计:耦合是否真的随几何量变。朝上干燥点应尘重于湿,
// 低凹湿润点应湿重于尘;关耦合(bypass)两点权重相同,在此判负。
export function envDirectionalAudit({ upDry, lowConcaveWet } = {}) {
  const issues = [];
  for (const [name, m] of Object.entries({ upDry, lowConcaveWet }))
    if (!m || !m.weights) issues.push(name + ' modulation missing');
  if (issues.length) return { pass: false, issues };
  const core = envCouplingAudit([upDry.weights, lowConcaveWet.weights]);
  issues.push(...core.issues);
  if (!(upDry.weights.dust > upDry.weights.wet))
    issues.push('up-facing dry point: dust ' + upDry.weights.dust.toFixed(3) + ' not above wet ' + upDry.weights.wet.toFixed(3));
  if (!(lowConcaveWet.weights.wet > lowConcaveWet.weights.dust))
    issues.push('low concave wet point: wet ' + lowConcaveWet.weights.wet.toFixed(3) + ' not above dust ' + lowConcaveWet.weights.dust.toFixed(3));
  if (!(lowConcaveWet.roughness < upDry.roughness))
    issues.push('wet point roughness not below dusty point: coupling not reaching material params');
  return { pass: issues.length === 0, issues };
}

// ---------- 06 复杂材质:四瓣参数生成 + 能量审计 + 降级阶梯 ----------
// 调用路径:宿主声明想要的四瓣(透射/薄膜/次表面/各向异性)与设备
// 档,complexMaterialParams 先用 complexMaterialAudit 做合法域与
// 能量审计(不合法抛错,不钳制),再按降级阶梯生成可直接喂
// MeshPhysicalMaterial 构造器的纯数据 params;three 没有真 SSS
// 字段,次表面与 wrap 降级走 extensions 子表供宿主 shader/SSS pass
// 消费(与 materials/extended 的 SSS_APPROXIMATION 口径一致:
// wrap 近似非真 BSSRDF)。每步降级都记进 degradations,不静默。
export const DEVICE_TIERS = ['high', 'medium', 'low', 'minimal'];
// 降级阶梯:先关最贵且最易替代的薄膜,再透射改 alpha、各向异性改
// 普通高光,最后次表面改 wrap diffuse。每一档保留主体可读性:
// 透射改 alpha 保留透明感,各向异性改普通高光保留高光面积
// (两轴粗糙度均方根),SSS 改 wrap+sheen 保留透光色感。
const TIER_CAPABILITIES = {
  high:    { thinFilm: true,  transmission: true,  anisotropy: true,  subsurface: true },
  medium:  { thinFilm: false, transmission: true,  anisotropy: true,  subsurface: true },
  low:     { thinFilm: false, transmission: false, anisotropy: false, subsurface: true },
  minimal: { thinFilm: false, transmission: false, anisotropy: false, subsurface: false },
};
export function complexMaterialParams({
  base, transmission = null, thinFilm = null, subsurface = null,
  anisotropy = null, deviceTier = 'high', capabilities = null,
} = {}) {
  req(base && typeof base === 'object', 'base {color, roughness, metalness} required');
  const color = reqColor('base.color', base.color);
  req01('base.roughness', base.roughness);
  req01('base.metalness', base.metalness);
  req(DEVICE_TIERS.includes(deviceTier), 'deviceTier must be one of ' + DEVICE_TIERS.join('/'));
  const caps = { ...TIER_CAPABILITIES[deviceTier] };
  if (capabilities !== null) {
    req(typeof capabilities === 'object', 'capabilities must be an object');
    for (const [k, v] of Object.entries(capabilities)) {
      req(k in caps, 'unknown capability ' + k);
      req(typeof v === 'boolean', 'capability ' + k + ' must be boolean');
      caps[k] = v;
    }
  }
  // 四瓣声明归一与逐项校验;没声明的瓣为零,不凭空开启。
  const trans = transmission ?? { amount: 0 };
  req01('transmission.amount', trans.amount);
  const ior = trans.ior ?? 1.5;
  const thickness = trans.thickness ?? subsurface?.thickness ?? null;
  if (thickness !== null) req(finite(thickness) && thickness > 0, 'thickness must be > 0');
  if (trans.attenuationColor !== undefined) reqColor('transmission.attenuationColor', trans.attenuationColor);
  if (trans.attenuationDistance !== undefined)
    req(finite(trans.attenuationDistance) && trans.attenuationDistance > 0, 'attenuationDistance must be > 0');
  if (thinFilm !== null) {
    req01('thinFilm.strength', thinFilm.strength ?? 1);
    if (thinFilm.ior !== undefined) req(finite(thinFilm.ior) && thinFilm.ior >= 1, 'thinFilm.ior must be >= 1');
  }
  if (subsurface !== null) {
    req(finite(subsurface.radius) && subsurface.radius > 0, 'subsurface.radius must be > 0');
    reqColor('subsurface.color', subsurface.color ?? [1, 0.6, 0.45]);
    req01('subsurface.wrap', subsurface.wrap ?? 0.5);
  }
  const anisoAmount = anisotropy?.amount ?? 0;
  req01('anisotropy.amount', anisoAmount);
  if (anisotropy?.rotation !== undefined) req(finite(anisotropy.rotation), 'anisotropy.rotation must be finite');
  // 能量分账:入射光先扣 Fresnel 反射 F0,进入材质的份额再分给
  // 透射与漫反射,三者之和恒不超过 1;透射声明超过 1-F0 时漫反射
  // 为负、能量和超 1,审计判负抛错,不钳制。
  const f0 = Math.pow((ior - 1) / (ior + 1), 2);
  req(trans.amount <= 1 - f0 + 1e-9,
    'energy: transmission ' + trans.amount + ' exceeds 1-F0=' + (1 - f0).toFixed(4)
    + ' for ior ' + ior + ', lobes double-counted');
  const diffuse = (1 - f0 - trans.amount) * (1 - base.metalness);
  const auditInput = {
    transmission: trans.amount, reflectance: f0, diffuse, ior,
    thinFilm: thinFilm ? { thicknessNm: thinFilm.thicknessNm, filmIor: thinFilm.ior ?? 1.4 } : null,
    subsurface: subsurface ? { radius: subsurface.radius, color: subsurface.color ?? [1, 0.6, 0.45] } : null,
    anisotropy: anisoAmount, tangentProvided: anisotropy?.tangentProvided ?? false,
    roughness: base.roughness, thickness,
  };
  const audit = complexMaterialAudit(auditInput);
  req(audit.pass, 'complex material rejected: ' + audit.issues.join('; '));
  const film = thinFilm ? thinFilmPhase(auditInput.thinFilm) : null;

  const params = {
    color: linearRgbToHex(color),
    roughness: base.roughness, metalness: base.metalness,
    ior, transmission: 0, thickness: thickness ?? 0,
    iridescence: 0, anisotropy: 0,
    transparent: false, opacity: 1,
  };
  const extensions = {};
  const degradations = [];
  // 透射:原生走 transmission+thickness+attenuation;降级改 alpha
  // 混合并关 depthWrite,排序风险如实记录。
  if (trans.amount > 0) {
    if (caps.transmission) {
      params.transmission = trans.amount;
      if (trans.attenuationColor) params.attenuationColor = linearRgbToHex(trans.attenuationColor);
      if (trans.attenuationDistance !== undefined) params.attenuationDistance = trans.attenuationDistance;
    } else {
      params.transparent = true;
      params.opacity = clamp01(1 - 0.85 * trans.amount);
      params.depthWrite = false;
      degradations.push({ lobe: 'transmission', fallback: 'alpha-blend', opacity: params.opacity,
        note: 'sorting/depth artifacts possible; keep renderOrder discipline' });
    }
  }
  // 薄膜:原生走 iridescence 三字段,厚度带以声明厚度为中心展开;
  // 降级直接关闭,靠 base 高光保留可读性。
  if (thinFilm) {
    if (caps.thinFilm) {
      params.iridescence = thinFilm.strength ?? 1;
      params.iridescenceIOR = thinFilm.ior ?? 1.4;
      params.iridescenceThicknessRange = [
        Math.max(50, thinFilm.thicknessNm * 0.7),
        Math.min(2000, thinFilm.thicknessNm * 1.3),
      ];
    } else {
      degradations.push({ lobe: 'thinFilm', fallback: 'off',
        note: 'interference color lost; base specular retained' });
    }
  }
  // 各向异性:原生走 anisotropy+rotation(切线标架已由审计把关);
  // 降级改普通高光,粗糙度取两轴均方根保留高光面积。
  if (anisoAmount > 0) {
    if (caps.anisotropy) {
      params.anisotropy = anisoAmount;
      params.anisotropyRotation = anisotropy.rotation ?? 0;
    } else {
      const [ax, ay] = audit.anisotropicRoughness;
      params.roughness = clamp01(Math.sqrt((ax * ax + ay * ay) / 2));
      degradations.push({ lobe: 'anisotropy', fallback: 'isotropic-highlight', roughness: params.roughness,
        note: 'highlight direction lost; highlight area preserved via RMS roughness' });
    }
  }
  // 次表面:three 无真 SSS 字段,原生档把剖面参数放 extensions 供
  // 宿主 SSS pass/wrap 注入消费;降级档改 wrap diffuse + sheen
  // 兜底透光色感。thickness 与透射共用同一字段,取较大者并记录。
  if (subsurface) {
    const sssColor = subsurface.color ?? [1, 0.6, 0.45];
    if (caps.subsurface) {
      extensions.subsurface = {
        radius: subsurface.radius, color: linearRgbToHex(sssColor),
        colorLinear: [...sssColor], wrap: subsurface.wrap ?? 0.5,
        note: 'host SSS pass or wrap injection consumes this; not a MeshPhysicalMaterial field',
      };
    } else {
      const wrap = subsurface.wrap ?? 0.5;
      extensions.wrapDiffuse = { wrap, color: linearRgbToHex(sssColor), colorLinear: [...sssColor] };
      params.sheen = clamp01(wrap * 0.5);
      params.sheenColor = linearRgbToHex(sssColor);
      params.sheenRoughness = 0.6;
      degradations.push({ lobe: 'subsurface', fallback: 'wrap-diffuse+sheen', wrap,
        note: 'no profile convolution; backlit glow approximated' });
    }
  }
  // 降级后复审能量:降级只能减瓣不能造能,复审不过说明实现有误。
  const degradedAudit = complexMaterialAudit({
    ...auditInput,
    transmission: params.transmission,
    diffuse: (1 - f0 - params.transmission) * (1 - base.metalness),
    thinFilm: caps.thinFilm ? auditInput.thinFilm : null,
    anisotropy: params.anisotropy,
    roughness: params.roughness,
  });
  req(degradedAudit.pass, 'degraded material failed energy audit: ' + degradedAudit.issues.join('; '));
  return {
    params, extensions, degradations,
    deviceTier, capabilities: caps,
    energy: { f0, diffuse, total: audit.energy, degradedTotal: degradedAudit.energy },
    film,
  };
}

// ---------- 07 光照空间层次:剂量反解 + 灯光参数表 + 回滚判据 ----------
// 调用路径:宿主量出当前主体/背景亮度(线性)与暗部占比,声明目标
// 分离差,lightingHierarchyRuntime 反解补光增益与压背景剂量,连同
// 间接光强度、反射探针权重、接触阴影半径(相似三角形,复用纯核)、
// 体积介质密度与步数一起输出灯光参数表;宿主把 fillGain 乘到补光
// 强度、backgroundDimFactor 乘到背景/环境强度、probeWeights 写进
// 探针混合、contactShadowRadius 写进接触影、volumeDensity/steps
// 写进体积 pass。剂量有上下界:触界时 achievable=false 并给残差;
// 压背景压过头使暗部占比超带时 rollbackRequired=true,appliedDoses
// 给出回滚到带内的剂量,原剂量保留在 doses 里供审计判负。
export function lightingHierarchyRuntime({
  subjectLuminance, backgroundLuminance, targetSeparation,
  splitFill = 0.6, maxFillGain = 1.0, maxBackgroundDimFraction = 0.6,
  directIntensity = 1, indirectBase = 0.35, reflectionIntensity = 0.3,
  probes = [], probePoint = null,
  contact = null, volume = null,
  darkFractionBefore = 0, backgroundAreaFraction = 0.6,
  darkBand = [0, 0.55], enabled = true,
} = {}) {
  req(finite(subjectLuminance) && subjectLuminance >= 0, 'subjectLuminance must be >= 0');
  req(finite(backgroundLuminance) && backgroundLuminance >= 0, 'backgroundLuminance must be >= 0');
  req(finite(targetSeparation) && targetSeparation >= 0, 'targetSeparation must be >= 0');
  req01('splitFill', splitFill);
  req(finite(maxFillGain) && maxFillGain >= 0, 'maxFillGain must be >= 0');
  req01('maxBackgroundDimFraction', maxBackgroundDimFraction);
  for (const [k, v] of Object.entries({ directIntensity, indirectBase, reflectionIntensity }))
    req(finite(v) && v >= 0, k + ' must be >= 0');
  req01('darkFractionBefore', darkFractionBefore);
  req01('backgroundAreaFraction', backgroundAreaFraction);
  req(Array.isArray(darkBand) && darkBand.length === 2
    && darkBand[0] >= 0 && darkBand[1] <= 1 && darkBand[0] < darkBand[1],
    'darkBand must be [lo,hi] inside [0,1]');
  const currentSeparation = subjectLuminance - backgroundLuminance;
  const deficit = Math.max(0, targetSeparation - currentSeparation);
  // 反解:缺口按 splitFill 分给补光(抬主体)与压背景(降背景)。
  // 补光增益以主体亮度为分母换算成相对增益;主体全黑时补光无从
  // 按比例抬升,缺口全转压背景并如实记录。
  let fillGain = 0, backgroundDimFraction = 0, fillShare = splitFill;
  if (enabled && deficit > 0) {
    if (subjectLuminance <= 1e-9) fillShare = 0;
    if (backgroundLuminance <= 1e-9) fillShare = 1;
    const fillNeed = deficit * fillShare;
    const dimNeed = deficit * (1 - fillShare);
    fillGain = subjectLuminance > 1e-9 ? fillNeed / subjectLuminance : 0;
    backgroundDimFraction = backgroundLuminance > 1e-9 ? dimNeed / backgroundLuminance : 0;
    // 一侧触界时把剩余缺口转给另一侧,两侧都触界才判不可达。
    if (fillGain > maxFillGain) {
      const shortfall = (fillGain - maxFillGain) * subjectLuminance;
      fillGain = maxFillGain;
      if (backgroundLuminance > 1e-9) backgroundDimFraction += shortfall / backgroundLuminance;
    }
    if (backgroundDimFraction > maxBackgroundDimFraction) {
      const shortfall = (backgroundDimFraction - maxBackgroundDimFraction) * backgroundLuminance;
      backgroundDimFraction = maxBackgroundDimFraction;
      if (subjectLuminance > 1e-9)
        fillGain = Math.min(maxFillGain, fillGain + shortfall / subjectLuminance);
    }
  }
  const subjectAfter = subjectLuminance * (1 + fillGain);
  const backgroundAfter = backgroundLuminance * (1 - backgroundDimFraction);
  const achievedSeparation = subjectAfter - backgroundAfter;
  const achievable = achievedSeparation >= targetSeparation - 1e-9;
  // 暗部占比估计:压背景使背景区中原本临界的像素跌入暗部,按
  // 压暗比例与背景面积份额线性估计(tuned 代理,非直方图实测)。
  const darkFractionAfter = clamp01(darkFractionBefore
    + backgroundDimFraction * backgroundAreaFraction * 0.5);
  const rollbackRequired = darkFractionAfter > darkBand[1];
  // 回滚剂量:把压背景降到暗部占比恰回带内,补光同步补足分离缺口
  // (仍受上限约束,补不足则 achievable 随之变假,如实报告)。
  let appliedFillGain = fillGain, appliedDim = backgroundDimFraction;
  if (rollbackRequired) {
    const maxDimByDark = backgroundAreaFraction > 0
      ? Math.max(0, (darkBand[1] - darkFractionBefore) / (backgroundAreaFraction * 0.5))
      : 0;
    appliedDim = Math.min(backgroundDimFraction, maxDimByDark);
    const lostSeparation = (backgroundDimFraction - appliedDim) * backgroundLuminance;
    if (subjectLuminance > 1e-9)
      appliedFillGain = Math.min(maxFillGain, fillGain + lostSeparation / subjectLuminance);
  }
  const appliedSubject = subjectLuminance * (1 + appliedFillGain);
  const appliedBackground = backgroundLuminance * (1 - appliedDim);
  const appliedSeparation = appliedSubject - appliedBackground;
  const appliedDarkFraction = clamp01(darkFractionBefore
    + appliedDim * backgroundAreaFraction * 0.5);
  // 间接光:份额不得吞层次(纯核判据 indirect<=0.6),超了就把
  // 间接强度压回份额上限并记录,不静默。
  let indirectIntensity = indirectBase;
  let indirectCapped = false;
  const shareOf = ind => {
    const total = directIntensity + ind + reflectionIntensity;
    return total > 0 ? ind / total : 0;
  };
  if (shareOf(indirectIntensity) > 0.6) {
    // ind/(direct+ind+refl)=0.6 => ind=1.5*(direct+refl)
    indirectIntensity = 1.5 * (directIntensity + reflectionIntensity);
    indirectCapped = true;
  }
  // 反射探针权重:按探针点到各探针中心的距离 smooth 衰减后归一;
  // 无探针或全在半径外时权重全零,宿主回落平环境光须自知。
  let probeWeights = [];
  if (probes.length) {
    req(probePoint && Array.isArray(probePoint) && probePoint.length >= 2,
      'probePoint [x,y,z?] required when probes declared');
    const raw = probes.map(p => {
      req(p && Array.isArray(p.position) && finite(p.radius) && p.radius > 0,
        'each probe needs position and radius > 0');
      const d = Math.hypot(probePoint[0] - p.position[0], probePoint[1] - p.position[1],
        (probePoint[2] ?? 0) - (p.position[2] ?? 0));
      const t = clamp01(1 - d / p.radius);
      return t * t * (3 - 2 * t);
    });
    const sum = raw.reduce((a, b) => a + b, 0);
    probeWeights = sum > 0 ? raw.map(v => v / sum) : raw.map(() => 0);
  }
  // 接触阴影半径:相似三角形半影乘半径因子,因子出 [0.4,2.5] 带
  // 直接抛错(手调大 blob 不许借本件出厂)。
  let contactShadowRadius = null, penumbraRadius = null;
  if (contact) {
    const plan = lightingHierarchyPlan(contact);
    penumbraRadius = plan.penumbraRadius;
    const factor = contact.radiusFactor ?? 1;
    req(finite(factor) && factor >= 0.4 && factor <= 2.5,
      'contact.radiusFactor outside [0.4,2.5] geometric band');
    contactShadowRadius = penumbraRadius * factor;
  }
  // 体积介质:给目标透过率则反解密度(-ln T / 路径),给密度则
  // 正算光学厚度;密度触界如实标注,步数由纯核按光学厚度定。
  let volumePlan = null;
  if (volume) {
    req(finite(volume.pathLength) && volume.pathLength > 0, 'volume.pathLength must be > 0');
    const densityBounds = volume.densityBounds ?? [0, 2];
    req(Array.isArray(densityBounds) && densityBounds.length === 2
      && densityBounds[0] >= 0 && densityBounds[1] > densityBounds[0],
      'volume.densityBounds must be [lo,hi] with 0<=lo<hi');
    let density, densityClamped = false;
    if (volume.targetTransmittance !== undefined) {
      req(finite(volume.targetTransmittance) && volume.targetTransmittance > 0
        && volume.targetTransmittance <= 1, 'volume.targetTransmittance outside (0,1]');
      density = -Math.log(volume.targetTransmittance) / volume.pathLength;
    } else {
      req(finite(volume.density) && volume.density >= 0, 'volume.density or targetTransmittance required');
      density = volume.density;
    }
    if (density < densityBounds[0] || density > densityBounds[1]) {
      density = clamp(density, densityBounds[0], densityBounds[1]);
      densityClamped = true;
    }
    const opticalDepth = density * volume.pathLength;
    const steps = lightingHierarchyPlan({
      lightRadius: 1, lightDistance: 1, contactDistance: 0,
      opticalDepth, maxStepTau: volume.maxStepTau ?? 0.2,
    }).requiredVolumeSteps;
    volumePlan = {
      density, densityClamped, opticalDepth, steps,
      transmittance: Math.exp(-opticalDepth),
    };
  }
  // 份额账与纯核审计联动:份额和与间接上限、接触半径带、体积
  // 步数、探针覆盖一起过 lightingHierarchyAudit。
  const totalIntensity = directIntensity + indirectIntensity + reflectionIntensity
    + (volumePlan ? volumePlan.opticalDepth * 0.1 : 0);
  const shares = totalIntensity > 0 ? {
    direct: directIntensity / totalIntensity,
    indirect: indirectIntensity / totalIntensity,
    reflection: reflectionIntensity / totalIntensity,
    volume: (volumePlan ? volumePlan.opticalDepth * 0.1 : 0) / totalIntensity,
  } : { direct: 0, indirect: 0, reflection: 0, volume: 0 };
  const hierarchyAudit = lightingHierarchyAudit({
    shares,
    contactShadow: contact ? { ...contact, radius: contactShadowRadius } : null,
    volume: volumePlan ? { opticalDepth: volumePlan.opticalDepth, steps: volumePlan.steps } : null,
    probes, coveragePoints: probePoint ? [probePoint] : [],
  });
  return {
    enabled,
    currentSeparation, targetSeparation, deficit,
    doses: { fillGain, backgroundDimFraction },
    appliedDoses: { fillGain: appliedFillGain, backgroundDimFraction: appliedDim },
    subjectAfter, backgroundAfter, achievedSeparation,
    appliedSeparation, achievable,
    residualDeficit: Math.max(0, targetSeparation - appliedSeparation),
    darkFractionBefore, darkFractionAfter, appliedDarkFraction, darkBand: [...darkBand],
    rollbackRequired,
    indirectIntensity, indirectCapped,
    probeWeights, contactShadowRadius, penumbraRadius,
    volume: volumePlan, shares, hierarchyAudit,
  };
}
// 分离与暗部审计:达成目标分离差且暗部占比在带内才算过。关联动
// (bypass)分离差停在原地判负;压过头未回滚的剂量暗部超带判负。
export function lightingSeparationAudit(plan, { useApplied = true } = {}) {
  req(plan && finite(plan.targetSeparation), 'plan from lightingHierarchyRuntime required');
  const issues = [];
  const separation = useApplied ? plan.appliedSeparation : plan.achievedSeparation;
  const dark = useApplied ? plan.appliedDarkFraction : plan.darkFractionAfter;
  if (separation < plan.targetSeparation - 1e-9)
    issues.push('separation ' + separation.toFixed(4) + ' below target ' + plan.targetSeparation
      + ': subject does not separate from background');
  if (dark > plan.darkBand[1])
    issues.push('dark fraction ' + dark.toFixed(3) + ' above band hi ' + plan.darkBand[1]
      + ': background crushed, rollback required');
  if (dark < plan.darkBand[0])
    issues.push('dark fraction ' + dark.toFixed(3) + ' below band lo ' + plan.darkBand[0]
      + ': scene washed out, no dark anchor');
  if (!plan.hierarchyAudit.pass) issues.push(...plan.hierarchyAudit.issues);
  return { pass: issues.length === 0, separation, darkFraction: dark, issues };
}

// ---------- 四项联动的一次调用路径 ----------
// 宿主一次声明材质与场景量,四项同场出参数表:距离响应决定本帧
// normalScale/roughness 基线,环境耦合在其上调制,复杂材质给
// MeshPhysicalMaterial 参数,光照层次给灯光剂量。任一节缺省则跳过
// 并在结果里记 null,不凭空补参数。
export function materialLightRuntimePlan({ distance = null, environment = null, complex = null, lighting = null } = {}) {
  return {
    distanceResponse: distance ? distanceMaterialResponse(distance) : null,
    envModulation: environment ? envCoupledMaterial(environment) : null,
    complexMaterial: complex ? complexMaterialParams(complex) : null,
    lighting: lighting ? lightingHierarchyRuntime(lighting) : null,
  };
}

// Projected distant disk, four equal-area quadrants. Preserve total light budget.
export function diskLightSamples(position, intensity, angularDiameter = 0.2) {
  req(Array.isArray(position) && position.length === 3 && position.every(finite)
    && Math.hypot(...position) > 0, 'nonzero light vector required');
  req(finite(intensity) && intensity >= 0 && finite(angularDiameter)
    && angularDiameter >= 0 && angularDiameter < Math.PI, 'invalid disk light');
  if (!angularDiameter) return [{position: [...position], intensity}];
  const d = Math.hypot(...position);
  const n = position.map(v => v / d);
  const cross = ([x,y,z], [a,b,c]) => [y*c-z*b, z*a-x*c, x*b-y*a];
  const axis = cross(n, Math.abs(n[1]) < 0.95 ? [0,1,0] : [1,0,0]);
  const u = axis.map(v => v / Math.hypot(...axis)), v = cross(n, u);
  const radius = d * Math.tan(angularDiameter / 2) / 2;
  return [[1,1],[1,-1],[-1,1],[-1,-1]].map(([a,b]) => ({
    position: position.map((x,i) => x + radius * (a*u[i] + b*v[i])),
    intensity: intensity / 4,
  }));
}

// Linear HDR samples, before tone mapping. Meter a subject and its local surround.
export function meterLight({subject, surround, targetSeparation = 0.18, key = 0.18,
  maxStops = 0.6, highlightLimit = 2} = {}) {
  for (const samples of [subject, surround])
    req(Array.isArray(samples) && samples.length && samples.every(x => finite(x) && x >= 0),
      'expected linear luminance samples');
  req(finite(key) && key > 0 && finite(maxStops) && maxStops >= 0
    && finite(highlightLimit) && highlightLimit > 0, 'invalid metering bounds');
  const mean = xs => xs.reduce((a,b) => a+b,0) / xs.length;
  const samples = [...subject, ...surround].sort((a,b) => a-b);
  const p98 = samples[Math.ceil(0.98 * samples.length) - 1];
  const logMean = Math.exp(mean(samples.map(x => Math.log(Math.max(1e-5, x)))));
  const stops = clamp(Math.log2(Math.min(key / logMean,
    highlightLimit / Math.max(1e-5,p98))), -maxStops, maxStops);
  const subjectLuminance = mean(subject), backgroundLuminance = mean(surround);
  const plan = lightingHierarchyRuntime({subjectLuminance, backgroundLuminance,
    targetSeparation, maxFillGain: 0.25, maxBackgroundDimFraction: 0.18,
    darkFractionBefore: samples.filter(x => x < 0.02).length / samples.length});
  return {subjectLuminance, backgroundLuminance, p98, logMean, stops,
    exposure: 2 ** stops, ...plan.appliedDoses};
}
