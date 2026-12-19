// specular-aa.js @approx — 着色闪烁治理: 法线方差 -> 粗糙度增量 (Toksvig/LEAN 思想)
// 来源: GAMES202 外观/抗锯齿 + detail/render-kernels specularAAAlpha 深学验证
//   (alpha 0.1->0.224 时 D 峰值 31.8->6.4 且 D 积分 1.0001 不造能不丢能)。
// 原理: 像素足迹内法线是分布不是单值。法线图细节被 mip 平均后若只用平均法线
//   +原粗糙度, 高光要么逐帧闪烁(峰值随机命中)要么远处发平(能量被平均掉)。
//   把法线分布方差 σ² 并入微表面分布宽度(斜率空间方差相加):
//     alpha' = sqrt(alpha² + min(k·σ², cap)),  alpha = roughness² (GGX alpha)
//   D 归一化 ∫D(h)(n·h)dω=1 对任意 alpha 成立, 故加宽只摊能量不造/丢能量。
// σ² 估计: 运行时 dFdx/dFdy(扰动后法线 normal) 的模长平方和(LEAN 简化版)。
//   与 three 内置 geometryRoughness 分工: 内置用 nonPerturbedNormal(几何法线)
//   导数治几何边缘/曲面别名, 线性相加; 本件用 normal_fragment_maps 之后的
//   扰动法线(法线图细节), 方差相加。两者叠加时几何分量有少量重复计入,
//   k 默认 0.5 已为此留折扣, 仍声明待场景标定(见 .md)。
// 诚实边界: σ² 由屏幕导数估, 是足迹内方差的量级代理不是真方差(真值要法线图
//   mip 方差图); 静帧/慢速相机有效, 快速运动靠 TAA; 不治几何锯齿(MSAA)、
//   不治纹理闪烁(mip/aniso)、不治 alpha 镂空边缘。
// 纯函数核可 node 单测, THREE 不注入(只操作 material 对象与 shader 字符串)。

export const SPECULAR_AA_DEFAULTS = { k: 0.5, cap: 0.25 };

// 纯函数: 与 render-kernels specularAAAlpha 同公式(alpha 域)。
export function specularAAAlpha(alpha, normalVariance, cap = SPECULAR_AA_DEFAULTS.cap) {
  return Math.sqrt(alpha * alpha + Math.min(Math.max(normalVariance, 0), cap));
}

// 纯函数: 感知粗糙度域版本。roughness r -> alpha=r² -> alpha' -> r'=sqrt(alpha')。
// 不变量: σ²=0 时恒等; r' 单调不减且 ≤1; k=0 恒等(bypass 等价)。
export function specularAARoughness(roughness, normalVariance, { k = SPECULAR_AA_DEFAULTS.k, cap = SPECULAR_AA_DEFAULTS.cap } = {}) {
  const r = Math.min(Math.max(roughness, 0), 1);
  const alpha = r * r;
  const a2 = specularAAAlpha(alpha, k * Math.max(normalVariance, 0), cap);
  return Math.min(Math.sqrt(a2), 1);
}

// 纯函数: 由法线屏幕导数估方差(与 render-kernels normalVarianceFromGradients 同式)。
export function normalVarianceFromGradients(dNdx, dNdy) {
  const sq = v => v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
  return sq(dNdx) + sq(dNdy);
}

const INJECT_MARKER = 'wfSpecularAA';
const NORMAL_MAPS_INCLUDE = '#include <normal_fragment_maps>';

// 纯函数: shader 字符串注入。锚点 normal_fragment_maps 之后(此时 normal 已是
// 扰动法线、roughnessFactor 已由 roughnessmap_fragment 定值、lights_physical
// 尚未消费)。找不到锚点原样返回并标记 injected=false, 不静默假装成功。
export function injectSpecularAA(shader, { k = SPECULAR_AA_DEFAULTS.k, cap = SPECULAR_AA_DEFAULTS.cap } = {}) {
  if (!shader.fragmentShader.includes(NORMAL_MAPS_INCLUDE)) {
    return { injected: false, reason: 'anchor normal_fragment_maps not found' };
  }
  if (shader.fragmentShader.includes(INJECT_MARKER)) {
    return { injected: false, reason: 'already injected' };
  }
  shader.uniforms.uWfSpecAA = { value: [k, cap] }; // x=k(待标定) y=cap
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {',
      `uniform vec2 uWfSpecAA; // ${INJECT_MARKER}: x=k y=cap\nvoid main() {`)
    .replace(NORMAL_MAPS_INCLUDE, `${NORMAL_MAPS_INCLUDE}
  { // ${INJECT_MARKER}: 法线方差->粗糙度, alpha'=sqrt(alpha^2+min(k*sigma2,cap))
    vec3 wfDNdx = dFdx( normal );
    vec3 wfDNdy = dFdy( normal );
    float wfSigma2 = dot( wfDNdx, wfDNdx ) + dot( wfDNdy, wfDNdy );
    float wfAlpha = roughnessFactor * roughnessFactor;
    float wfAlpha2 = sqrt( wfAlpha * wfAlpha + min( uWfSpecAA.x * wfSigma2, uWfSpecAA.y ) );
    roughnessFactor = min( sqrt( wfAlpha2 ), 1.0 );
  }`);
  return { injected: true };
}

// 给 MeshStandard/Physical 材质启用。串联已有 onBeforeCompile/customProgramCacheKey
// (保存旧回调先跑, 本件后注入; cacheKey 追加本件参数防程序缓存串扰)。
// opts.enabled=false 时不注入(bypass 对照用), 返回 handle.enabled=false。
// handle.setEnabled(false) 恢复旧回调(bypass); setParams 改 k/cap(需重编译, 已置 needsUpdate)。
export function applySpecularAA(material, { k = SPECULAR_AA_DEFAULTS.k, cap = SPECULAR_AA_DEFAULTS.cap, enabled = true } = {}) {
  const prevOnBeforeCompile = material.onBeforeCompile;
  const prevCacheKey = material.customProgramCacheKey;
  const state = { k, cap, enabled: false, lastInject: null };
  const install = () => {
    material.onBeforeCompile = (shader, renderer) => {
      if (prevOnBeforeCompile) prevOnBeforeCompile.call(material, shader, renderer);
      state.lastInject = injectSpecularAA(shader, { k: state.k, cap: state.cap });
    };
    material.customProgramCacheKey = () =>
      `${prevCacheKey ? prevCacheKey.call(material) : ''}|${INJECT_MARKER}:${state.k}:${state.cap}`;
    material.needsUpdate = true;
    state.enabled = true;
  };
  const uninstall = () => {
    material.onBeforeCompile = prevOnBeforeCompile;
    material.customProgramCacheKey = prevCacheKey;
    material.needsUpdate = true;
    state.enabled = false;
  };
  if (enabled) install();
  return {
    get enabled() { return state.enabled; },
    get lastInject() { return state.lastInject; },
    setEnabled(v) { if (v && !state.enabled) install(); else if (!v && state.enabled) uninstall(); },
    setParams({ k: nk, cap: ncap } = {}) {
      if (nk !== undefined) state.k = nk;
      if (ncap !== undefined) state.cap = ncap;
      if (state.enabled) material.needsUpdate = true;
    },
    dispose: uninstall,
  };
}

// 批量: scene traverse 所有 Standard/Physical 材质(去重), 返回 handle 数组。
// skip: (material, object)=>bool 排除(如天空/水面已有专用 AA 的材质)。
export function applySpecularAAToScene(scene, opts = {}) {
  const seen = new Set(); const handles = [];
  scene.traverse(o => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m || seen.has(m)) continue;
      if (!(m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) continue;
      if (opts.skip && opts.skip(m, o)) continue;
      seen.add(m);
      handles.push(applySpecularAA(m, opts));
    }
  });
  return handles;
}
