// diagnostic-views.js @approx — 十模式诊断渲染(逐层定位信息丢失)
// 规格本体: spec/diagnostic-views.md(十模式表/定位流程/丢失签名表);
//   本文件只留 Three.js 参考实现与纯函数核, THREE 由调用方注入。
// 原理: 同一场景同一机位依次切到只保留一层信息的视图, 形体在哪一层
//   消失, 病灶就在那一层(几何/基础色/光照分量/辉光合成), 修对应层
//   不回结构层乱改。服务 object-analysis §4 关4 信息保留关:
//   几何存在不等于最终帧保留, 灰模重要形体在最终帧仍可见才 PASS。
// 约定(四条, 接入方声明):
//   1. 自定义 ShaderMaterial 声明 uniform uDiagMode(int):
//      0 正常 / 1 仅直接光 / 2 仅镜面 / 3 仅透射, 分量用
//      DIAGNOSTIC_GLSL.componentSelect 选取(见文件尾导出)。
//   2. bloom/additive 标记对象 userData.diag = 'bloom' 或 'additive',
//      模式 09 与 01-05 隐藏之; 未标记的 bloom pass 本件关不掉,
//      须宿主传 opts.onSetBloom(enabled) 回调关 post 链。
//   3. 基础色声明: mesh 或 material 的 userData.diagBaseColor
//      (贴图平均色自声明, hex 数值/rgb 数组/{r,g,b} 皆可) >
//      uniform uBaseColor/uColor/uAlbedo > material.color;
//      无声明在模式 05 显品红, 是未声明信号不是渲染错误。
//   4. 背景/地板等布景件标 userData.diag = 'backdrop': 01-05
//      隐藏之(不标则背景平面在 01 成整幅剪影吞主体、02 同灰
//      洗帧, 2026-12-17 玻璃琴实渲实证), opts.keepBackdrop 保留。
// 诚实边界(approx, 不冒充 RenderDoc 级帧捕获):
//   - 标准材质 06/07/08 是关环境/压 diffuse/压分量的近似隔离,
//     不是逐光源逐 BRDF 分量真值; 金属镜面靠保留 color 近似;
//     06 含直接光镜面高光(标准材质关不掉), 判 diffuse 时扣除。
//   - 08 非透射件压中性灰卡作透射源(全黑则无光可透、透射
//     本体不可见, 实渲实证后改): 判吸收/内层不判最终亮度;
//     alpha 透明不等于透射, 08 中成灰卡实心即无透射分量信号。
//   - 法线为 view 空间几何法线(MeshNormalMaterial), 法线贴图
//     细节不进; 深度为 view 距离线性化, near/far 默认按主体
//     距相机范围自动拟合(全程 near/far 线性化梯度被压没,
//     实渲实证), opts.near/far 显式给或 depthFit=false 回相机值。
//   - 01-05 材质替换不保留顶点位移 shader/自定义 onBeforeCompile
//     注入(蒙皮/实例化/morph 由标准材质 define 保留, 深度注入
//     走 onBeforeCompile 同样保留); Points/Line/Sprite 默认隐藏。
//   - 06-08 对标准材质是原地改属性+精确 restore, 诊断期间该
//     材质不得被其他场景并发渲染。restore 幂等, 可重复调用。
// 纯函数核(模式表/分量掩码/保留判定/定位)可 node 单测。

// ---- 纯函数核: 模式表 ----
// kind: geometry 几何层 / shading 着色层 / component 分量隔离 /
//       composite 合成层 / final 最终帧。approx=true 表示该模式
// 对标准材质场景是近似隔离, 结论强度按 spec 边界打折。
export const DIAGNOSTIC_MODES = [
  { index: 1, id: '01-silhouette', key: 'silhouette', name: '轮廓',
    kind: 'geometry', approx: false, diagUniform: 0,
    shows: '单色剪影与负空间, 去掉一切材质光照',
    hides: '内部结构/材质/光照/透明强度(透明件也成实心剪影)' },
  { index: 2, id: '02-gray', key: 'gray', name: '灰模',
    kind: 'geometry', approx: false, diagUniform: 0,
    shows: '中性光统一灰的形体起伏与部件分层',
    hides: '颜色/材质身份/透射/发光/后期' },
  { index: 3, id: '03-normal', key: 'normal', name: '法线',
    kind: 'geometry', approx: true, diagUniform: 0,
    shows: 'view 空间几何法线映射 RGB, 查面朝向与硬边翻转',
    hides: '法线贴图细节/材质/光照(approx: 无切线空间细节)' },
  { index: 4, id: '04-depth', key: 'depth', name: '深度',
    kind: 'geometry', approx: false, diagUniform: 0,
    shows: 'view 距离线性化灰度(近亮远暗), 查纵深层序与穿插',
    hides: '颜色/材质/光照; near/far 默认按主体范围拟合, 外钳制纯白/纯黑' },
  { index: 5, id: '05-base-color', key: 'baseColor', name: '基础色',
    kind: 'shading', approx: true, diagUniform: 0,
    shows: '无光照 albedo 声明色, 查色板与部件配色分工',
    hides: '光照/阴影/反射/透射; 贴图 albedo 须自声明平均色' },
  { index: 6, id: '06-direct', key: 'direct', name: '仅直接光',
    kind: 'component', approx: true, diagUniform: 1,
    shows: '直接光 diffuse+阴影, 查布光方向与阴影层序',
    hides: '环境/镜面环境反射/透射/自发光/bloom' },
  { index: 7, id: '07-specular', key: 'specular', name: '仅镜面',
    kind: 'component', approx: true, diagUniform: 2,
    shows: '镜面反射分量, 查高光带形态与粗糙度分工',
    hides: 'diffuse/透射/自发光; 标准材质压 diffuse 近似' },
  { index: 8, id: '08-transmission', key: 'transmission', name: '仅透射',
    kind: 'component', approx: true, diagUniform: 3,
    shows: '透射分量(非透射件压灰卡作透射源), 查厚度吸收与内层可见性',
    hides: 'diffuse/镜面/自发光; alpha 透明不算透射(灰卡实心为信号)' },
  { index: 9, id: '09-no-bloom', key: 'noBloom', name: '无辉光',
    kind: 'composite', approx: true, diagUniform: 0,
    shows: '完整画面去掉 bloom/additive 标记层, 查辉光掩盖',
    hides: '仅标记对象与宿主回调关的 bloom pass, 未标记关不掉' },
  { index: 10, id: '10-final', key: 'final', name: '最终',
    kind: 'final', approx: false, diagUniform: 0,
    shows: '恢复全部材质光照后期, 信息保留关的判定帧',
    hides: '无' },
];

const MODE_ALIASES = new Map();
for (const m of DIAGNOSTIC_MODES) {
  MODE_ALIASES.set(m.index, m);
  MODE_ALIASES.set(String(m.index), m);
  MODE_ALIASES.set(String(m.index).padStart(2, '0'), m);
  MODE_ALIASES.set(m.id, m);
  MODE_ALIASES.set(m.key, m);
  MODE_ALIASES.set(m.name, m);
}
// 模式解析: 接受 1-10 / '01' / '01-silhouette' / 'silhouette' / '轮廓'。
export function resolveDiagnosticMode(input) {
  if (input && typeof input === 'object' && input.key)
    input = input.key;
  const m = MODE_ALIASES.get(input) ??
    (typeof input === 'string' ? MODE_ALIASES.get(input.trim()) : undefined);
  if (!m) throw new RangeError(
    `unknown diagnostic mode: ${JSON.stringify(input)} ` +
    `(expect 1-10, key or name, e.g. 2 / 'gray' / '灰模')`);
  return m;
}

// 分量掩码: 该模式保留哪些画面分量。01-05 是无光照诊断视图,
// 五分量全关; 06/07/08 各留一分量(emissive 一律关, 自发光
// 不是直接光); 09 除 bloom 外全留; 10 全留。
export function componentMask(modeInput) {
  const m = resolveDiagnosticMode(modeInput);
  const off = { direct: false, specular: false, transmission: false,
    emissive: false, bloom: false };
  switch (m.key) {
    case 'direct': return { ...off, direct: true };
    case 'specular': return { ...off, specular: true };
    case 'transmission': return { ...off, transmission: true };
    case 'noBloom': return { direct: true, specular: true,
      transmission: true, emissive: true, bloom: false };
    case 'final': return { direct: true, specular: true,
      transmission: true, emissive: true, bloom: true };
    default: return off;
  }
}
// uDiagMode 约定值: 06->1 07->2 08->3, 其余 0(正常着色)。
export function diagModeUniformValue(modeInput) {
  return resolveDiagnosticMode(modeInput).diagUniform;
}

// 法线 -> RGB: 单位法线各分量 [-1,1] 映射 [0,1]。零向量无
// 朝向, 回退正对相机蓝 (0.5,0.5,1) 并由调用方知这是兜底。
export function normalToRGB(n) {
  const len = Math.hypot(n[0], n[1], n[2]);
  if (!(len > 0)) return [0.5, 0.5, 1];
  return [n[0] / len * 0.5 + 0.5, n[1] / len * 0.5 + 0.5,
    n[2] / len * 0.5 + 0.5];
}
// view 距离 -> [0,1] 线性深度(近 0 远 1), near/far 外钳制。
export function linearDepth01(viewDistance, near, far) {
  if (!(far > near)) throw new RangeError(
    `linearDepth01: far (${far}) must exceed near (${near})`);
  const t = (viewDistance - near) / (far - near);
  return Math.min(1, Math.max(0, t));
}
// 透视深度缓冲值 d in [0,1] -> view 距离(解析逆映射)。
export function viewDistanceFromDepth01(d, near, far) {
  if (!(far > near)) throw new RangeError(
    `viewDistanceFromDepth01: far (${far}) must exceed near (${near})`);
  const c = Math.min(1, Math.max(0, d));
  return near * far / (far - c * (far - near));
}

const asRGB = v => {
  if (Array.isArray(v) && v.length >= 3 &&
      v.slice(0, 3).every(x => Number.isFinite(x)))
    return [v[0], v[1], v[2]];
  if (v && Number.isFinite(v.r) && Number.isFinite(v.g) &&
      Number.isFinite(v.b)) return [v.r, v.g, v.b];
  if (Number.isFinite(v)) // hex 数值声明, 如 0xcfe4de(sRGB 直读)
    return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255,
      (v & 255) / 255];
  return null;
};
// 基础色声明提取, 优先级: mesh userData.diagBaseColor >
// material userData.diagBaseColor(自声明平均色) > uniform
// uBaseColor/uColor/uAlbedo > material.color。mesh 级声明是
// 真实场景的实际写法(共享材质逐件声明色, 玻璃琴实渲发现)。
// 无声明返回 null(模式 05 显品红信号, 不静默给灰)。
export function baseColorOf(material, meshUserData) {
  const meshDeclared = asRGB(meshUserData?.diagBaseColor);
  if (meshDeclared) return meshDeclared;
  if (!material) return null;
  const declared = asRGB(material.userData?.diagBaseColor);
  if (declared) return declared;
  const u = material.uniforms;
  if (u) for (const name of ['uBaseColor', 'uColor', 'uAlbedo']) {
    const c = asRGB(u[name]?.value);
    if (c) return c;
  }
  return asRGB(material.color);
}

// 信息保留判定(关4 纯函数核): importantForms 每件
// {id, grayVisible, finalVisible}。灰模可见是分母(灰模都
// 不可见是轮廓/结构关问题, 不进本关分母但单独报告);
// 分母内任一件最终帧不可见即 FAIL 并列 lost 名单;
// 分母为空 verdict=UNVERIFIED(无重要形体声明不冒充 PASS)。
export function informationRetentionVerdict(importantForms = []) {
  const forms = Array.isArray(importantForms) ? importantForms : [];
  const denominator = forms.filter(f => f && f.grayVisible);
  const notInGray = forms.filter(f => f && !f.grayVisible)
    .map(f => f.id);
  const lost = denominator.filter(f => !f.finalVisible).map(f => f.id);
  const retained = denominator.filter(f => f.finalVisible).map(f => f.id);
  const verdict = denominator.length === 0 ? 'UNVERIFIED'
    : lost.length === 0 ? 'PASS' : 'FAIL';
  return { verdict, denominator: denominator.length,
    retained, lost, notInGray,
    retentionRate: denominator.length
      ? retained.length / denominator.length : null };
}

// 丢失层定位: visibility 为模式 key -> 是否可见(亲眼判或
// 像素代理)。按管线层序找形体消失层:
// geometry(01/02) -> baseColor(05) -> components(06/07/08
// 任一可见即分量层有贡献) -> noBloom(09) -> final(10)。
// 返回 {layer, fixAt}: fixAt 指回修层, 不回结构层乱改
// (geometry 层除外, 那是真结构问题回 1.6 段)。
export function localizeInformationLoss(visibility = {}) {
  const v = k => visibility[k] === true;
  const known = k => visibility[k] === true || visibility[k] === false;
  if (known('silhouette') && !v('silhouette') &&
      known('gray') && !v('gray'))
    return { layer: 'geometry', fixAt: 'structure',
      note: '轮廓/灰模皆不可见: 形体不存在或被遮挡, 回 1.6 段结构' };
  if (known('baseColor') && !v('baseColor'))
    return { layer: 'base-color', fixAt: 'material',
      note: '基础色层消失: albedo 与背景/邻件同色或未声明, 修配色分工' };
  const compKnown = ['direct', 'specular', 'transmission'].some(known);
  const compVisible = ['direct', 'specular', 'transmission'].some(v);
  if (compKnown && !compVisible)
    return { layer: 'lighting-components', fixAt: 'lighting-material',
      note: '三光照分量皆无贡献: 布光/材质参数使形体不发光不反射不透射' };
  if (known('noBloom') && !v('noBloom') && v('final'))
    return { layer: 'bloom-dependent', fixAt: 'composite',
      note: '无辉光即消失: 形体靠 bloom/additive 撑, 降辉光依赖或补实体' };
  if (known('final') && !v('final'))
    return { layer: 'final-composite', fixAt: 'composite',
      note: '分量层可见但最终帧消失: 合成/曝光/透明叠加/后期柔化吞没' };
  if (v('final'))
    return { layer: 'retained', fixAt: null,
      note: '最终帧可见: 信息保留成立' };
  return { layer: 'unknown', fixAt: null,
    note: '可见性记录不足: 先补 01/02/05/09/10 五帧再定位' };
}

// ---- GLSL 片段(自定义 shader 接入 uDiagMode 约定) ----
// 用法: fragment 顶部拼 uniformDecl + componentSelect, 主函数
// 分别算 direct/specular/transmission 三分量后
// color = diagSelect(direct, specular, transmission);
// 自发光在分量模式下被排除(约定), 需要时调用方在 uDiagMode==0
// 分支外自行加回并声明。normalColor/linearDepth 供自写
// 03/04 等价视图(与本件标准材质实现同口径)。
export const DIAGNOSTIC_GLSL = {
  uniformDecl: 'uniform int uDiagMode; // 0 normal 1 direct 2 specular 3 transmission',
  componentSelect: [
    'vec3 diagSelect(vec3 direct, vec3 specular, vec3 transmission) {',
    '  if (uDiagMode == 1) return direct;',
    '  if (uDiagMode == 2) return specular;',
    '  if (uDiagMode == 3) return transmission;',
    '  return direct + specular + transmission;',
    '}',
  ].join('\n'),
  normalColor: [
    'vec3 diagNormalColor(vec3 viewNormal) {',
    '  return normalize(viewNormal) * 0.5 + 0.5;',
    '}',
  ].join('\n'),
  linearDepth: [
    'float diagLinearDepth01(float viewDistance, float near, float far) {',
    '  return clamp((viewDistance - near) / (far - near), 0.0, 1.0);',
    '}',
  ].join('\n'),
};

// ---- Three.js 应用层 ----
// 收集场景对象: mesh(含 skinned/instanced)/light/bloom 标记/
// 非 mesh 可见物(Points/Line/Sprite)。duck-typing, 不 instanceof。
function collectScene(scene) {
  const out = { meshes: [], lights: [], bloomMarked: [], nonMesh: [],
    backdrop: [] };
  scene.traverse(obj => {
    if (!obj || obj === scene) return;
    const diag = obj.userData?.diag;
    if (diag === 'bloom' || diag === 'additive') out.bloomMarked.push(obj);
    if (diag === 'backdrop') out.backdrop.push(obj);
    if (obj.isLight) out.lights.push(obj);
    else if (obj.isMesh) out.meshes.push(obj);
    else if (obj.isPoints || obj.isLine || obj.isSprite) out.nonMesh.push(obj);
  });
  return out;
}
const materialsOf = mesh =>
  Array.isArray(mesh.material) ? mesh.material : [mesh.material];

// 深度范围自动拟合: 主体 mesh 包围球(无几何数据回退世界
// 原点)到相机距离的 min/max 加小边距。相机 near/far 全程
// 线性化会把主体梯度压没(near=0.1 far=100 时 10-15m 主体
// 全在 0.89-0.90 亮度, 实渲实证); 只用原点则大件伸出
// 范围被钳白、近端梯度仍挤。无 camera 位置返回 null。
function fitDepthRange(scene, meshes, camera, exclude) {
  if (!camera?.position || typeof camera.position.clone !== 'function')
    return null;
  scene.updateMatrixWorld?.(true);
  const cam = camera.position, tmp = cam.clone();
  let mn = Infinity, mx = -Infinity;
  for (const mesh of meshes) {
    if (exclude?.has(mesh) || typeof mesh.getWorldPosition !== 'function')
      continue;
    let d, r = 0;
    const bs = mesh.geometry?.boundingSphere ??
      (mesh.geometry?.computeBoundingSphere?.(),
        mesh.geometry?.boundingSphere);
    if (bs?.center && mesh.matrixWorld &&
        typeof tmp.copy === 'function') {
      const c = tmp.copy(bs.center).applyMatrix4(mesh.matrixWorld);
      const e = mesh.matrixWorld.elements;
      const scale = Math.max(
        Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]),
        Math.hypot(e[8], e[9], e[10]));
      d = Math.hypot(c.x - cam.x, c.y - cam.y, c.z - cam.z);
      r = (bs.radius ?? 0) * (scale || 1);
    } else {
      const p = mesh.getWorldPosition(tmp);
      d = Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z);
    }
    if (Number.isFinite(d)) {
      mn = Math.min(mn, d - r); mx = Math.max(mx, d + r);
    }
  }
  if (!Number.isFinite(mn) || !(mx > mn)) return null;
  const pad = (mx - mn) * 0.03 + 0.05;
  return { near: Math.max(0.01, mn - pad), far: mx + pad };
}

// applyDiagnosticMode(THREE, scene, mode, opts) -> restore()
// 也接受 applyDiagnosticMode(scene, mode, {THREE, ...opts})。
// opts: camera(深度拟合/near/far 来源) / near / far / depthFit /
// background / silhouetteColor / grayColor / keepBackground /
// keepNonMesh / keepBackdrop / hideNonTransmissive /
// transmissionCardColor / onSetBloom(enabled)。
// restore.mode / restore.info 附模式与近似账(计数/未声明数)。
export function applyDiagnosticMode(...args) {
  let THREE, scene, modeInput, opts;
  if (args[0] && (args[0].MeshBasicMaterial || args[0].Scene)) {
    [THREE, scene, modeInput, opts = {}] = args;
  } else {
    [scene, modeInput, opts = {}] = args;
    THREE = opts.THREE;
  }
  if (!THREE) throw new TypeError(
    'applyDiagnosticMode: THREE must be injected (first arg or opts.THREE)');
  if (!scene || typeof scene.traverse !== 'function')
    throw new TypeError('applyDiagnosticMode: scene with traverse() required');
  const mode = resolveDiagnosticMode(modeInput);
  const info = { mode: mode.id, approx: mode.approx, meshes: 0,
    shaderDiagMaterials: 0, standardApproxMaterials: 0,
    undeclaredBaseColor: 0, hiddenBloom: 0, hiddenNonMesh: 0,
    hiddenBackdrop: 0, notes: [] };
  const undo = [];
  const created = [];
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    for (let i = undo.length - 1; i >= 0; i--) undo[i]();
    for (const m of created) m.dispose?.();
  };
  restore.mode = mode;
  restore.info = info;
  if (mode.key === 'final') {
    info.notes.push('final 模式不改场景; 切回最终帧靠 restore 上一模式');
    return restore;
  }

  const { meshes, lights, bloomMarked, nonMesh, backdrop } =
    collectScene(scene);
  info.meshes = meshes.length;
  const setVisible = (obj, visible) => {
    if (obj.visible === visible) return;
    const prev = obj.visible;
    obj.visible = visible;
    undo.push(() => { obj.visible = prev; });
  };
  const hideBloom = () => {
    for (const obj of bloomMarked) {
      if (obj.visible) info.hiddenBloom++;
      setVisible(obj, false);
    }
    if (typeof opts.onSetBloom === 'function') {
      opts.onSetBloom(false);
      undo.push(() => opts.onSetBloom(true));
      info.notes.push('bloom pass 由宿主 onSetBloom 回调关闭');
    } else if (mode.key === 'noBloom') {
      info.notes.push('未传 onSetBloom: 只隐藏标记对象, bloom pass 本身未关(approx)');
    }
  };
  const swapMaterials = (makeFor, swapOpts = {}) => {
    const cache = new Map();
    for (const mesh of meshes) {
      if (swapOpts.skip?.has(mesh)) continue;
      const prev = mesh.material;
      const next = materialsOf(mesh).map(mat => {
        const key = swapOpts.keyOf ? swapOpts.keyOf(mat, mesh) : mat;
        if (!cache.has(key)) {
          const made = makeFor(mat, mesh);
          cache.set(key, made);
          created.push(made);
        }
        return cache.get(key);
      });
      mesh.material = Array.isArray(prev) ? next : next[0];
      undo.push(() => { mesh.material = prev; });
      // InstancedMesh.instanceColor 会乘进替换材质(01/02 草绿漏进
      // 剪影/灰模, 机械花园第二场景实渲实证): 诊断替换期摘除,
      // restore 还原; 05 基础色保留(实例色即基础色变化)。
      if (mesh.instanceColor && !swapOpts.keepInstanceColor) {
        const prevIC = mesh.instanceColor;
        mesh.instanceColor = null;
        undo.push(() => { mesh.instanceColor = prevIC; });
      }
    }
  };
  const setBackground = color => {
    if (opts.keepBackground) return;
    const prevBg = scene.background;
    const prevFog = scene.fog;
    scene.background = color === null ? null : new THREE.Color(color);
    scene.fog = null;
    undo.push(() => { scene.background = prevBg; scene.fog = prevFog; });
  };

  if (['silhouette', 'gray', 'normal', 'depth', 'baseColor']
      .includes(mode.key)) {
    hideBloom();
    // 布景件隐藏: 背景/地板平面不藏则 01 整幅成剪影吞主体、
    // 02 与主体同灰洗帧(实渲实证)。keepBackdrop 显式保留。
    const backdropSet = new Set(backdrop);
    if (!opts.keepBackdrop)
      for (const obj of backdrop) {
        if (obj.visible) info.hiddenBackdrop++;
        setVisible(obj, false);
      }
    const swapSkip = opts.keepBackdrop ? null : backdropSet;
    // 环境关: 02 灰模标准材质会被 scene.environment 的 IBL
    // 洗亮(实渲实证), 其余替换材质不用 env, 统一关+restore。
    if ('environment' in scene && scene.environment) {
      const prevEnv = scene.environment;
      scene.environment = null;
      undo.push(() => { scene.environment = prevEnv; });
    }
    if (!opts.keepNonMesh)
      for (const obj of nonMesh) {
        if (obj.visible) info.hiddenNonMesh++;
        setVisible(obj, false);
      }
    setBackground(opts.background ?? 0x101014);
    if (mode.key === 'silhouette') {
      swapMaterials(mat => new THREE.MeshBasicMaterial({
        color: opts.silhouetteColor ?? 0xf2f2f2, fog: false,
        side: mat?.side ?? THREE.FrontSide }), { skip: swapSkip });
      info.notes.push('透明件成实心剪影: 只判外形不判最终可见强度');
    } else if (mode.key === 'gray') {
      for (const light of lights) setVisible(light, false);
      const ambient = new THREE.AmbientLight(0xffffff, 0.65);
      const key = new THREE.DirectionalLight(0xffffff, 1.6);
      key.position?.set?.(3, 5, 4);
      scene.add?.(ambient); scene.add?.(key);
      undo.push(() => { scene.remove?.(ambient); scene.remove?.(key); });
      swapMaterials(mat => new THREE.MeshStandardMaterial({
        color: opts.grayColor ?? 0x9a9a9a, roughness: 1, metalness: 0,
        fog: false, side: mat?.side ?? THREE.FrontSide }),
        { skip: swapSkip });
      info.notes.push('中性光为临时环境+方向光, 曝光近似只判形体不判光色');
    } else if (mode.key === 'normal') {
      // MeshNormalMaterial 无 fog 属性(传了刷警告), 雾已由
      // setBackground 关 scene.fog, 不必逐材质关。
      swapMaterials(mat => new THREE.MeshNormalMaterial({
        side: mat?.side ?? THREE.FrontSide,
        flatShading: false }), { skip: swapSkip });
      info.notes.push('view 空间几何法线; 法线贴图细节不进(approx)');
    } else if (mode.key === 'depth') {
      const fitted = (opts.near === undefined && opts.far === undefined &&
        opts.depthFit !== false)
        ? fitDepthRange(scene, meshes, opts.camera,
            new Set([...backdrop, ...bloomMarked]))
        : null;
      const near = opts.near ?? fitted?.near ?? opts.camera?.near ?? 0.1;
      const far = opts.far ?? fitted?.far ?? opts.camera?.far ?? 100;
      if (!(far > near)) throw new RangeError(
        `depth mode: far (${far}) must exceed near (${near})`);
      swapMaterials(mat => {
        const m = new THREE.MeshBasicMaterial({
          color: 0xffffff, fog: false,
          side: mat?.side ?? THREE.FrontSide });
        m.onBeforeCompile = shader => {
          shader.uniforms.uDiagNear = { value: near };
          shader.uniforms.uDiagFar = { value: far };
          shader.vertexShader = 'varying float vDiagViewZ;\n' +
            shader.vertexShader.replace('#include <project_vertex>',
              '#include <project_vertex>\n vDiagViewZ = -mvPosition.z;');
          shader.fragmentShader =
            'varying float vDiagViewZ;\n' +
            'uniform float uDiagNear;\nuniform float uDiagFar;\n' +
            shader.fragmentShader.replace('#include <color_fragment>',
              '#include <color_fragment>\n' +
              ' float diagT = clamp((vDiagViewZ - uDiagNear) /' +
              ' (uDiagFar - uDiagNear), 0.0, 1.0);\n' +
              // gamma 预编码抵消 sRGB 输出抬升, 否则线性值经
              // ACES+sRGB 全挤在近白区、梯度肉眼不可见(实渲实证)
              ' diffuseColor.rgb = vec3(pow(1.0 - diagT, 2.2));');
        };
        m.customProgramCacheKey = () => `diag-depth-${near}-${far}`;
        return m;
      }, { skip: swapSkip });
      // 深度值须字面可读: 借宿主 renderer 临时关 tonemapping
      if (opts.renderer && 'toneMapping' in opts.renderer) {
        const prevTM = opts.renderer.toneMapping;
        opts.renderer.toneMapping = THREE.NoToneMapping ?? 0;
        undo.push(() => { opts.renderer.toneMapping = prevTM; });
        info.notes.push('深度帧临时关宿主 tonemapping, restore 还原');
      }
      info.notes.push(`深度线性化 near=${near.toFixed(2)} far=${far.toFixed(2)}` +
        (fitted ? '(按主体范围自动拟合)' : '(opts/camera 声明)') +
        ', 近亮远暗');
    } else if (mode.key === 'baseColor') {
      swapMaterials((mat, mesh) => {
        const rgb = baseColorOf(mat, mesh?.userData);
        if (!rgb) info.undeclaredBaseColor++;
        const m = new THREE.MeshBasicMaterial({
          color: rgb ? new THREE.Color(rgb[0], rgb[1], rgb[2]) : 0xff00ff,
          fog: false, side: mat?.side ?? THREE.FrontSide,
          vertexColors: !!mat?.vertexColors });
        return m;
      }, { skip: swapSkip, keepInstanceColor: true,
        // 共享材质逐 mesh 声明色不同, 缓存键须含声明色
        keyOf: (mat, mesh) => {
          const rgb = baseColorOf(mat, mesh?.userData);
          return rgb ? `bc:${rgb.join(',')}:${mat?.side ?? ''}` : mat;
        } });
      if (info.undeclaredBaseColor)
        info.notes.push(`${info.undeclaredBaseColor} 个材质无基础色声明显品红` +
          '(补 material.color / uBaseColor / userData.diagBaseColor)');
      info.notes.push('贴图 albedo 不进本视图, 须自声明平均色(approx)');
    }
    return restore;
  }

  if (mode.key === 'noBloom') {
    hideBloom();
    return restore;
  }

  // 06/07/08 分量隔离
  hideBloom();
  const uniformValue = mode.diagUniform;
  const seen = new Set();
  const saveProp = (mat, prop) => {
    const prev = mat[prop];
    undo.push(() => { mat[prop] = prev; });
    return prev;
  };
  const saveColor = mat => {
    if (!mat.color) return;
    const prev = [mat.color.r, mat.color.g, mat.color.b];
    undo.push(() => { mat.color.r = prev[0]; mat.color.g = prev[1];
      mat.color.b = prev[2]; });
  };
  // 环境光照分量: 06/08 关 scene.environment, 07 保留(环境反射
  // 是镜面分量)。背景保留原样, 背景不算分量(声明)。
  if (mode.key !== 'specular' && 'environment' in scene) {
    const prevEnv = scene.environment;
    scene.environment = null;
    undo.push(() => { scene.environment = prevEnv; });
  }
  // 08 灰卡: 非透射 mesh 换中性灰 basic 作透射源。全黑背景
  // 无光可透, 透射本体只剩高光点、吸收/内层不可判(实渲
  // 实证后改口径); 灰卡实心即"无透射分量"信号(alpha 透明
  // 件亦然)。含 shader 约定/透射材质的 mesh 不换, 走原地
  // 隔离; hideNonTransmissive 时改为隐藏, 不出灰卡。
  const cardedMeshes = new Set();
  if (mode.key === 'transmission' && !opts.hideNonTransmissive) {
    const cardCache = new Map();
    for (const mesh of meshes) {
      const mats = materialsOf(mesh).filter(Boolean);
      const hasShader = mats.some(m => m.uniforms &&
        'uDiagMode' in m.uniforms);
      const hasTrans = mats.some(m => 'transmission' in m &&
        (m.transmission ?? 0) > 0);
      if (hasShader || hasTrans || mats.length === 0) continue;
      const side = mats[0]?.side ?? THREE.FrontSide;
      if (!cardCache.has(side)) {
        const card = new THREE.MeshBasicMaterial({
          color: opts.transmissionCardColor ?? 0x707070,
          fog: false, side });
        cardCache.set(side, card);
        created.push(card);
      }
      const prev = mesh.material;
      mesh.material = Array.isArray(prev)
        ? prev.map(() => cardCache.get(side)) : cardCache.get(side);
      undo.push(() => { mesh.material = prev; });
      cardedMeshes.add(mesh);
    }
    if (cardedMeshes.size)
      info.notes.push(`${cardedMeshes.size} 个非透射 mesh 压灰卡作透射源` +
        '(判吸收/内层, 不判最终亮度)');
  }
  for (const mesh of meshes) {
    if (cardedMeshes.has(mesh)) continue;
    for (const mat of materialsOf(mesh)) {
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);
      if (mat.uniforms && 'uDiagMode' in mat.uniforms) {
        const prev = mat.uniforms.uDiagMode.value;
        mat.uniforms.uDiagMode.value = uniformValue;
        undo.push(() => { mat.uniforms.uDiagMode.value = prev; });
        info.shaderDiagMaterials++;
        continue;
      }
      info.standardApproxMaterials++;
      const isPhysical = 'transmission' in mat;
      if (mode.key === 'direct') {
        // MeshBasicMaterial 无光照=自发光类, 分量模式一律压黑
        // (亮背景平面不压则污染 06, 实渲同型检查发现)。
        if (mat.isMeshBasicMaterial && mat.color) {
          saveColor(mat);
          mat.color.r = 0; mat.color.g = 0; mat.color.b = 0;
        }
        if ('envMapIntensity' in mat) { saveProp(mat, 'envMapIntensity');
          mat.envMapIntensity = 0; }
        if ('emissiveIntensity' in mat) { saveProp(mat, 'emissiveIntensity');
          mat.emissiveIntensity = 0; }
        if (isPhysical) {
          const t = mat.transmission ?? 0;
          saveProp(mat, 'transmission');
          mat.transmission = 0;
          // 透射件 diffuse 本近零: 关透射后 color 全量 diffuse
          // 会把玻璃碗变不透明白实心(实渲实证), 按 (1-t) 缩放。
          if (t > 0 && mat.color) {
            saveColor(mat);
            mat.color.r *= (1 - t); mat.color.g *= (1 - t);
            mat.color.b *= (1 - t);
          }
        }
      } else if (mode.key === 'specular') {
        // 压 diffuse: 非金属 color 置黑; 金属 color 是反射染色
        // 保留(金属 diffuse 本近零), 近似边界声明。
        if ((mat.metalness ?? 0) < 0.5 && mat.color) {
          saveColor(mat);
          mat.color.r = 0; mat.color.g = 0; mat.color.b = 0;
        }
        if ('emissiveIntensity' in mat) { saveProp(mat, 'emissiveIntensity');
          mat.emissiveIntensity = 0; }
        if (isPhysical) { saveProp(mat, 'transmission');
          mat.transmission = 0; }
      } else if (mode.key === 'transmission') {
        const transmissive = isPhysical && (mat.transmission ?? 0) > 0;
        if (opts.hideNonTransmissive && !transmissive) {
          setVisible(mesh, false);
          continue;
        }
        // 透射件 color 是透射染色, 压黑=透射光全黑(实渲实证:
        // 碗成黑锥), 必须保留; diffuse 本被 transmission 因子
        // 压制。非透射混合件(同 mesh 多材质)才压黑。
        if (!transmissive && mat.color) { saveColor(mat);
          mat.color.r = 0; mat.color.g = 0; mat.color.b = 0; }
        if ('metalness' in mat) { saveProp(mat, 'metalness');
          mat.metalness = 0; }
        if ('envMapIntensity' in mat) { saveProp(mat, 'envMapIntensity');
          mat.envMapIntensity = 0; }
        if ('emissiveIntensity' in mat) { saveProp(mat, 'emissiveIntensity');
          mat.emissiveIntensity = 0; }
      }
      if ('needsUpdate' in mat) mat.needsUpdate = true;
    }
  }
  info.notes.push(
    `分量隔离: shader 约定 ${info.shaderDiagMaterials} 个材质精确选取, ` +
    `标准材质 ${info.standardApproxMaterials} 个近似隔离(approx)`);
  if (mode.key === 'transmission')
    info.notes.push('alpha 透明不算透射; 非透射件灰卡实心是信号, ' +
      'opts.hideNonTransmissive 可隐藏');
  return restore;
}

// makeDiagnosticViews(THREE, {scene, camera, renderer, ...opts})
// -> {modes, apply(mode, opts) -> restore, restore(), current()}
// 控制器持有当前模式, apply 新模式先 restore 旧模式;
// apply('final') 即恢复。renderer 只作宿主声明位(本件不接管
// 渲染循环, 出帧由宿主在 apply 后 render 再 restore)。
export function makeDiagnosticViews(THREE, options = {}) {
  const { scene, ...baseOpts } = options;
  if (!scene) throw new TypeError('makeDiagnosticViews: options.scene required');
  let currentRestore = null;
  let currentMode = resolveDiagnosticMode('final');
  const controller = {
    modes: DIAGNOSTIC_MODES,
    current: () => currentMode,
    apply(modeInput, opts = {}) {
      const mode = resolveDiagnosticMode(modeInput);
      if (currentRestore) currentRestore();
      currentRestore = null;
      currentMode = mode;
      if (mode.key === 'final') {
        const noop = () => {};
        noop.mode = mode;
        noop.info = { mode: mode.id, approx: false, meshes: 0,
          shaderDiagMaterials: 0, standardApproxMaterials: 0,
          undeclaredBaseColor: 0, hiddenBloom: 0, hiddenNonMesh: 0,
          hiddenBackdrop: 0, notes: ['final 模式不改场景'] };
        return noop;
      }
      currentRestore = applyDiagnosticMode(
        THREE, scene, mode, { ...baseOpts, ...opts });
      const inner = currentRestore;
      const restore = () => {
        inner();
        if (currentRestore === inner) {
          currentRestore = null;
          currentMode = resolveDiagnosticMode('final');
        }
      };
      // 与 applyDiagnosticMode 的 restore 同口径附 mode/info
      // (实渲 harness 发现控制器版 info 丢失)。
      restore.mode = inner.mode;
      restore.info = inner.info;
      return restore;
    },
    restore() {
      if (currentRestore) currentRestore();
      currentRestore = null;
      currentMode = resolveDiagnosticMode('final');
    },
  };
  return controller;
}

// T25. Share the standard vertex path (including skinning and instancing)
// and alpha test. Read linear channels before lights and output conversion.
function evidenceMaterial(T, source, first, channel, camera) {
  if (!source.isMeshStandardMaterial || source.transmissionMap)
    throw new TypeError('captureEvidence needs standard/physical material without transmissionMap');
  const mat = new T.MeshStandardMaterial();
  for (const field of ['side','visible','flatShading','map','alphaMap','alphaTest','opacity',
    'displacementMap','displacementScale','displacementBias','roughness','metalness',
    'roughnessMap','metalnessMap','vertexColors','wireframe']) mat[field] = source[field];
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      diagPass: channel, diagFirst: {value:first}, diagTransmission: {value:source.transmission ?? 0},
      diagRange: {value:new T.Vector2(camera.near,camera.far)},
    });
    shader.vertexShader = 'flat out highp int diagInstance;\n' + shader.vertexShader.replace(
      '#include <project_vertex>', `#include <project_vertex>
        diagInstance = 0;
        #ifdef USE_INSTANCING
          diagInstance = gl_InstanceID;
        #endif`);
    const marker = '#include <normal_fragment_begin>';
    if (!shader.fragmentShader.includes(marker)) throw Error('unsupported standard shader');
    shader.fragmentShader = `flat in highp int diagInstance;
      uniform highp int diagPass, diagFirst;
      uniform vec2 diagRange;
      uniform float diagTransmission;
      ` + shader.fragmentShader.split(marker)[0] + marker + `
      if (diagPass == 0) {
        float d = clamp((vViewPosition.z - diagRange.x) / (diagRange.y - diagRange.x), 0., 1.);
        gl_FragColor = vec4(vec3(d),1.);
      } else if (diagPass == 1) {
        gl_FragColor = vec4(normal * .5 + .5,1.);
      } else if (diagPass == 2) {
        gl_FragColor = vec4(roughnessFactor,metalnessFactor,diagTransmission,1.);
      } else {
        highp int code = diagFirst + diagInstance;
        gl_FragColor = vec4(float(code & 255),float((code >> 8) & 255),float(code >> 16),255.) / 255.;
      }
    }`;
  };
  return mat;
}

// Stable identities, not generated UUIDs. Keep instance order fixed or
// supply persistent names for each instance.
export function captureEvidence(T, {renderer, scene, camera, frameRef, viewId}) {
  const gl = renderer.getContext();
  if (!renderer.capabilities.isWebGL2 || renderer.getRenderTarget() || renderer.getScissorTest()
    || renderer.xr.isPresenting || !renderer.autoClear || !(camera.far > camera.near))
    throw Error('captureEvidence requires a full WebGL2 screen frame');
  const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
  if (!width || !height || gl.isContextLost()) throw Error('unavailable drawing buffer');
  const objects = [null], names = new Set(), meshes = [];
  scene.traverseVisible(mesh => {
    if (!mesh.layers.test(camera.layers)) return;
    if (mesh.isLine || mesh.isPoints || mesh.isSprite) throw Error('unsupported non-mesh primitive');
    if (!mesh.isMesh) return;
    const id = mesh.userData.diagnosticId ?? mesh.name;
    const count = mesh.isInstancedMesh ? mesh.count : 1;
    if (typeof id !== 'string' || !id.trim() || !Number.isInteger(count) || count < 0
      || objects.length + count > 0x1000000) throw Error('missing diagnosticId or invalid count');
    meshes.push({mesh, original:mesh.material, first:objects.length});
    for (let i=0;i<count;i++) {
      const name = mesh.isInstancedMesh ? mesh.userData.diagnosticIds?.[i] ?? id+'#'+i : id;
      if (typeof name !== 'string' || !name.trim() || names.has(name))
        throw Error('invalid or duplicate diagnosticId: '+name);
      objects.push(name);
      names.add(name);
    }
  });
  const result = {width,height,frameRef,viewId,objects,near:camera.near,far:camera.far};
  function read(target) {
    const bytes = new Uint8Array(width*height*4);
    if (target) renderer.readRenderTargetPixels(target,0,0,width,height,bytes);
    else gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw Error('evidence readback failed');
    const stride = width*4, row = new Uint8Array(stride);
    for (let y=0;y<Math.floor(height/2);y++) {
      const a=y*stride, b=(height-y-1)*stride;
      row.set(bytes.subarray(a,a+stride));
      bytes.copyWithin(a,b,b+stride);
      bytes.set(row,b);
    }
    return bytes;
  }
  renderer.render(scene,camera);
  result.rgb = read(null);
  const background = scene.background, shadow = renderer.shadowMap.enabled;
  const clear = renderer.getClearColor(new T.Color()), alpha = renderer.getClearAlpha();
  const override = scene.overrideMaterial, materials = [], pass = {value:0};
  const target = new T.WebGLRenderTarget(width,height);
  try {
    renderer.shadowMap.enabled = false;
    scene.background = null;
    scene.overrideMaterial = null;
    renderer.setClearColor(0,0);
    for (const {mesh,original,first} of meshes) {
      const replace = mat => {
        const aux = evidenceMaterial(T,override ?? mat,first,pass,camera);
        materials.push(aux);
        return aux;
      };
      mesh.material = Array.isArray(original) ? original.map(replace) : replace(original);
    }
    renderer.setRenderTarget(target);
    for (const name of ['depth','normal','material','objectId']) {
      renderer.render(scene,camera);
      result[name] = read(target);
      pass.value++;
    }
    return result;
  } finally {
    for (const {mesh,original} of meshes) mesh.material = original;
    scene.background = background;
    scene.overrideMaterial = override;
    renderer.shadowMap.enabled = shadow;
    renderer.setRenderTarget(null);
    renderer.setClearColor(clear,alpha);
    for (const mat of materials) mat.dispose();
    target.dispose();
  }
}
