// shadow-system.js @bound — PCSS 软阴影 + 方向性接触影贴片 + 半径标定。
// 病灶: lighting.js fitShadow 紧框后阴影仍是等宽硬边(PCFSoft 固定 3x3 核,
// shadow.radius 在 PCFSoft 下无效, r160 源码 shadowmap_pars_fragment 已核);
// 径向接触影无方向性, 低角度光下接地影方向与真影打架。
// 本资产三件:
//  1) PCSS(percentage-closer soft shadows): onBeforeCompile 把
//     shadowmap_pars_fragment 里的 getShadow 改名保留, 追加同签名 PCSS 实现
//     (blocker search 平均遮挡深度 -> penumbra 半径 -> 变半径 PCF)。
//     选 PCSS 不选 VSM: VSM 的 radius/blurSamples 在 three 里可用, 但漏光
//     (light bleeding) 穿薄几何、且要求 caster 也 receive, 风格化场景里
//     漏光比硬边更显假; PCSS 只多采样深度图, 语义与 PCF 一致。
//  2) 方向性接触影贴片: 主实现已抽 systems/contact-patch.js(P1 与 lighting
//     双实现合并),本文件转发导出;按 bbox+光向投影扫掠,头浓尾淡含 penumbra。
//  3) 半径标定纯函数: texel 世界尺寸 / penumbra 宽度 / 光源角直径
//     三者换算可复算, normalBias/bias/eps 全部由 texel 派生, 不随手填。
// 诚实边界:
//  - PCSS 标定按方向光(ortho 深度线性)推导; spot 光深度非线性,
//    gap 换算是近似, 只保证单调变软, 不保证物理 penumbra 宽度。
//  - point 光不走 getShadow(getPointShadow 未改), 无 PCSS。
//  - renderer.shadowMap.type 须为 PCFShadowMap(或 Basic): VSM 深度打包
//    是分布矩而非深度, 与 PCSS 的 unpackRGBAToDepth 不兼容, 禁混用。
//  - shadow.radius 语义变更: PCSS 下是 penumbra 半径倍率(clamp .25..4),
//    默认 1 = 标定值。已按 PCF 语义调过 radius 的场景迁移时须重置为 1。
//  - blocker search 半径 = 标定 maxRadius; 搜索圈外的遮挡物不计入
//    平均深度, 极端低角度长影的 penumbra 会被 maxRadiusCap 截断(声明)。
// THREE 由调用方注入, 纯函数核可 node 单测(tests/shadow.test.mjs)。
import { fitShadow } from './lighting.js';
import { penumbraWidthWorld } from './contact-patch.js';
// P1 合并:方向接触影主实现抽 systems/contact-patch.js,此处转发导出保旧 import 路径
export { penumbraWidthWorld, contactPatchGeometry, contactPatchAlpha,
         contactPatchColorLinear, makeContactPatch, addContactPatches,
         mergedContactPatchGeometry, makeMergedContactPatches } from './contact-patch.js';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// ---- 光源角直径预设(弧度, 直径) ----
// sun/moon 为真实值(太阳 0.53°、月亮 0.52°): gap=5m 时 penumbra 宽仅
// ~4.6cm, 风格化场景几乎看不见变软; stylized/soft 是 artistic 放大,
// 声明非物理, 换取可读的接触锐利->远处柔和层次。
export const LIGHT_ANGULAR = {
  sun: 0.0093,        // 真实太阳角直径
  moon: 0.0090,       // 真实月亮角直径
  stylized: 0.05,     // artistic ~5.4x 真实, 默认推荐
  soft: 0.12,         // artistic ~13x, 阴天/大面积光源感
};
export const lightAngular = name => {
  const a = LIGHT_ANGULAR[name];
  if (a === undefined) throw new Error('unknown light angular preset: ' + name);
  return a;
};
// 有限尺寸光源(面光/聚光灯头)角直径: 尺寸 s、距离 d -> 2*atan(s/2d)
export const angularDiameter = (lightSize, distance) =>
  2 * Math.atan(lightSize / (2 * distance));

// ---- penumbra 标定(纯函数, 全部可复算) ----
// texel 世界尺寸: 阴影相机 ortho 框宽 extent / mapSize
export const texelWorldSize = (extent, mapSize) => extent / mapSize;
// penumbraWidthWorld 主实现在 systems/contact-patch.js(P1 合并),此处转发导出
// penumbra 半径(texel): PCF 采样圈半径 = 全宽一半 / texel 尺寸
export const penumbraRadiusTexels = (gapWorld, angular, texelWorld) =>
  (penumbraWidthWorld(gapWorld, angular) / 2) / texelWorld;

// 一次标定出全部阴影参数。extent=阴影框宽(2*radius), depthRange=相机
// far-near(世界单位), maxGapWorld=预期最大遮挡间距(决定搜索/滤波上限)。
export function shadowCalibration({
  extent, mapSize = 2048, depthRange, angular = LIGHT_ANGULAR.stylized,
  maxGapWorld = null, minRadiusTexels = 1.5, maxRadiusCap = 40,
} = {}) {
  if (!(extent > 0) || !(depthRange > 0)) throw new Error('shadowCalibration: extent/depthRange must be > 0');
  const texelWorld = texelWorldSize(extent, mapSize);
  const gapMax = maxGapWorld ?? extent * 0.35;
  const maxRadiusTexels = clamp(
    penumbraRadiusTexels(gapMax, angular, texelWorld), minRadiusTexels, maxRadiusCap);
  return {
    extent, mapSize, depthRange, angular, texelWorld,
    gapMaxWorld: gapMax,
    maxRadiusTexels,
    searchRadiusTexels: maxRadiusTexels,   // blocker 搜索圈 = 最大 penumbra 圈
    minRadiusTexels,
    normalBias: texelWorld * 1.5,          // 与 fitShadow 同口径
    bias: -(texelWorld / depthRange) * 0.5, // 半 texel 世界深度的归一化深度
    epsDepth: texelWorld / depthRange,      // blocker 须比接收面近 >1 texel 世界深度
    uniforms: {
      uPCSSDepthRange: { value: depthRange },
      uPCSSTexelWorld: { value: texelWorld },
      uPCSStanHalf: { value: Math.tan(angular / 2) },
      uPCSSMaxRadius: { value: maxRadiusTexels },
      uPCSSSearchRadius: { value: maxRadiusTexels },
      uPCSSMinRadius: { value: minRadiusTexels },
      uPCSSEps: { value: texelWorld / depthRange },
    },
  };
}

// 方向光一键标定: fitShadow 紧框 + PCSS 标定(读回相机 far-near)。
export function calibrateDirectionalShadow(light, {
  center = [0, 0, 0], radius = 30, mapSize = 2048,
  angular = LIGHT_ANGULAR.stylized, maxGapWorld = null, depth = null,
} = {}) {
  const fit = fitShadow(light, { center, radius, mapSize, depth });
  const cam = light.shadow.camera;
  const cal = shadowCalibration({
    extent: fit.extent, mapSize, depthRange: cam.far - cam.near,
    angular, maxGapWorld,
  });
  light.shadow.normalBias = cal.normalBias;
  light.shadow.bias = cal.bias;
  light.shadow.radius = 1; // PCSS 下 radius=penumbra 倍率, 标定值=1
  return { ...cal, fit };
}

export function enablePCSSShadows(THREE, renderer) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // 非 PCFSoft/VSM, 见文件头边界
  return renderer.shadowMap.type;
}

// ---- PCSS GLSL ----
// 黄金角螺旋采样(无数组常量, 旋转角由 gl_FragCoord hash 给, 防同心环带)。
// blocker search: 圈内深度 < 接收深度-eps 的 texel 平均 = 平均遮挡深度;
// penumbra 半径 = gap*tan(theta/2)/texelWorld, clamp 到标定上下限;
// 变半径 PCF: 同螺旋圈内 compare 平均。无 blocker 直接全亮(早退)。
export function pcssGLSL({ blockerTaps = 12, filterTaps = 16 } = {}) {
  return /* glsl */`
uniform float uPCSSDepthRange;
uniform float uPCSSTexelWorld;
uniform float uPCSStanHalf;
uniform float uPCSSMaxRadius;
uniform float uPCSSSearchRadius;
uniform float uPCSSMinRadius;
uniform float uPCSSEps;
float pcssHash( vec2 p ) {
  return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}
float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
  shadowCoord.xyz /= shadowCoord.w;
  shadowCoord.z += shadowBias;
  bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
  if ( ! inFrustum || shadowCoord.z > 1.0 ) return 1.0;
  vec2 texel = vec2( 1.0 ) / shadowMapSize;
  float rot = pcssHash( gl_FragCoord.xy ) * 6.2831853;
  float depthSum = 0.0;
  float blockerCount = 0.0;
  for ( int i = 0; i < ${blockerTaps}; i ++ ) {
    float fi = float( i );
    float r = sqrt( ( fi + 0.5 ) / float( ${blockerTaps} ) ) * uPCSSSearchRadius;
    float a = fi * 2.399963 + rot;
    vec2 uv = shadowCoord.xy + vec2( cos( a ), sin( a ) ) * r * texel;
    float d = unpackRGBAToDepth( texture2D( shadowMap, uv ) );
    if ( d < shadowCoord.z - uPCSSEps ) { depthSum += d; blockerCount += 1.0; }
  }
  if ( blockerCount < 0.5 ) return 1.0;
  float avgBlockerDepth = depthSum / blockerCount;
  float gapWorld = max( shadowCoord.z - avgBlockerDepth, 0.0 ) * uPCSSDepthRange;
  float radiusTexels = gapWorld * uPCSStanHalf / uPCSSTexelWorld;
  radiusTexels *= clamp( shadowRadius, 0.25, 4.0 );
  radiusTexels = clamp( radiusTexels, uPCSSMinRadius, uPCSSMaxRadius );
  float lit = 0.0;
  for ( int i = 0; i < ${filterTaps}; i ++ ) {
    float fi = float( i );
    float r = sqrt( ( fi + 0.5 ) / float( ${filterTaps} ) ) * radiusTexels;
    float a = fi * 2.399963 - rot;
    vec2 uv = shadowCoord.xy + vec2( cos( a ), sin( a ) ) * r * texel;
    lit += texture2DCompare( shadowMap, uv, shadowCoord.z );
  }
  return lit / float( ${filterTaps} );
}
`;
}

// 把 three 的 shadowmap_pars_fragment 改造成 PCSS 版(纯字符串变换, 可单测):
// 原 getShadow 改名保留(不删, 版本漂移时改名失败即抛错而非静默硬边),
// 末尾追加同签名 PCSS getShadow。调用点(lights_fragment_begin)不变。
export function patchShadowChunk(chunk, opts = {}) {
  if (chunk.includes('uPCSSDepthRange')) return chunk; // 幂等
  const needle = 'float getShadow(';
  const first = chunk.indexOf(needle);
  if (first < 0 || chunk.indexOf(needle, first + 1) >= 0)
    throw new Error('patchShadowChunk: expected exactly one getShadow definition, three version drift?');
  return chunk.replace(needle, 'float getShadowPCSSOrig(') + pcssGLSL(opts);
}

// 给材质(单个或数组)注入 PCSS。链式保留已有 onBeforeCompile
// (filament-system 等注入可叠加); customProgramCacheKey 带 tap 数防串程序。
export function applyPCSS(THREE, materials, calibration, { blockerTaps = 12, filterTaps = 16 } = {}) {
  for (const [name, v] of [['blockerTaps', blockerTaps], ['filterTaps', filterTaps]])
    if (!Number.isInteger(v) || v < 4 || v > 32) throw new Error(`applyPCSS: ${name} must be int 4..32`);
  const list = Array.isArray(materials) ? materials : [materials];
  let applied = 0;
  for (const mat of list) {
    if (!mat || mat.userData?.pcssApplied) continue;
    const prevCompile = mat.onBeforeCompile;
    const prevKey = mat.customProgramCacheKey?.bind(mat);
    mat.onBeforeCompile = (shader, renderer) => {
      if (prevCompile) prevCompile.call(mat, shader, renderer);
      Object.assign(shader.uniforms, calibration.uniforms);
      const include = '#include <shadowmap_pars_fragment>';
      if (!shader.fragmentShader.includes(include))
        throw new Error('applyPCSS: fragment shader has no shadowmap_pars_fragment include');
      shader.fragmentShader = shader.fragmentShader.replace(
        include, patchShadowChunk(THREE.ShaderChunk.shadowmap_pars_fragment, { blockerTaps, filterTaps }));
    };
    mat.customProgramCacheKey = () =>
      (prevKey ? prevKey() : '') + `|pcss-${blockerTaps}-${filterTaps}`;
    mat.userData.pcssApplied = true;
    mat.needsUpdate = true;
    applied++;
  }
  return applied;
}

// 遍历场景给所有 standard/physical 材质注入(去重共享材质)。
export function applyPCSSToScene(THREE, scene, calibration, opts = {}) {
  const mats = new Set();
  scene.traverse(o => {
    if (!o.isMesh) return;
    for (const m of (Array.isArray(o.material) ? o.material : [o.material]))
      if (m && (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) mats.add(m);
  });
  return applyPCSS(THREE, [...mats], calibration, opts);
}
