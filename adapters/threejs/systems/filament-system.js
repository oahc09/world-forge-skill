// filament-system.js @bound — Filament 系统层迁移（Three.js r160 对照实测）
// 来源: Filament 官方文档理论笔记 + practice.md（Filament.md 全文 + shaders/src 只读）
// 诚实边界: Three r160 已内含多重散射补偿(computeMultiscattering)与 Lagarde specAO
//   (computeSpecularOcclusion, 但仅 USE_AOMAP&&USE_ENVMAP 时生效)。本资产不重复实现这两项,
//   只补: 金属 f0 查表 / roughness clamp / 无 aoMap 材质的 specAO / horizon occlusion(Three 无)
//   / EV 曝光标定 / 白炉自测 / dithering。纯函数核可 node 单测, THREE 由调用方注入。

export const ROUGHNESS_MIN = 0.089; // Filament perceptualRoughness 下限(fp16+最小高光+抗走样)

// 金属 f0 谱积分表(sRGB hex, 用作 metalness=1 的 baseColor; Filament 附录)
export const METAL_F0 = {
  silver: 0xf7f4e8, aluminum: 0xe8eaea, titanium: 0xc1baaf, iron: 0xc4c6c6,
  platinum: 0xd3cec6, gold: 0xffd891, brass: 0xf9e596, copper: 0xf7bc9e,
};
// 电介质 reflectance 预设(f0=0.16*r^2): 水.35 皮肤.42 眼.39 发.54 齿.6 塑料玻璃.5-.56 宝石.56-1
export const REFLECTANCE = { water: .35, skin: .42, eye: .39, hair: .54, teeth: .6, plastic: .5, glass: .53, gem: .8, default: .5 };

export const clampRoughness = r => Math.max(ROUGHNESS_MIN, Math.min(1, r));
export const f0FromReflectance = r => 0.16 * r * r;
export const reflectanceFromF0 = f0 => Math.sqrt(Math.max(0, f0)) / 0.4;
export const f0FromIOR = ior => ((ior - 1) / (ior + 1)) ** 2;

// 金属材质参数: baseColor=f0 查表值(不用纯色), metalness 近二值, roughness clamp
export function metalParams(name, roughness = .3, opts = {}) {
  const color = METAL_F0[name];
  if (color === undefined) throw new Error('unknown metal: ' + name);
  return { color, metalness: opts.metalness ?? 1, roughness: clampRoughness(roughness), ...opts.extra };
}

// ---- EV 曝光标定 ----
// EV100 = log2(N^2/t) - log2(ISO/100); 曝光乘子 = 1/(1.2 * 2^(EV100-EC))
// luxPerUnit: 场景光强 1 单位 = 多少 lux(方向光物理量级)。光强按 lux 写则 luxPerUnit=1;
//   归一化光强(太阳=3.4≈90000lx)则 luxPerUnit≈26470。锚点可复算, 不再随手 1.0。
export const ev100 = (aperture, shutterSec, iso = 100) =>
  Math.log2(aperture * aperture / shutterSec) - Math.log2(iso / 100);
export const exposureForEV = (ev, ec = 0, luxPerUnit = 1) =>
  luxPerUnit / (1.2 * Math.pow(2, ev - ec));
export function applyEV(renderer, { ev, ec = 0, luxPerUnit = 1 }) {
  renderer.toneMappingExposure = exposureForEV(ev, ec, luxPerUnit);
  return renderer.toneMappingExposure;
}

// ---- AO 两公式(JS 镜像, 与注入 GLSL 同式, 供单测/离线估算) ----
// Lagarde specAO: 粗糙面≈ao 原样; 光滑+掠射遮蔽最强(反射采样地平线半球), 治 IBL 漏光
export const specularAO = (noV, ao, roughness) =>
  Math.max(0, Math.min(1, Math.pow(noV + ao, Math.pow(2, -16 * roughness - 1)) - 1 + ao));
// Russell horizon occlusion: 反射向量指入几何表面时压暗间接镜面
export const horizonOcclusion = dotRN => { const h = Math.max(0, Math.min(1, 1 + dotRN)); return h * h; };

// ---- onBeforeCompile 注入: specAO(无 aoMap 时) + horizon(恒) ----
// 注入点 #include <aomap_fragment> 之后: 此处 reflectedLight/material/geometryNormal/
// geometryViewDir/nonPerturbedNormal 均在作用域内(r160 standard/physical 片元)。
// 有 aoMap 的材质 Three 已做 specAO, 只补 horizon, 防双重压暗。
export function injectFilamentAO(material, { ao = 1 } = {}) {
  const hasAoMap = !!material.aoMap;
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.uniforms.uFilamentAO = { value: ao };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        { // filament-system: horizon occlusion + specAO(no-aoMap path)
          vec3 fR = reflect(-geometryViewDir, geometryNormal);
          float fH = clamp(1.0 + dot(fR, nonPerturbedNormal), 0.0, 1.0);
          reflectedLight.indirectSpecular *= fH * fH;
          ${hasAoMap ? '' : `float fNoV = saturate(dot(geometryNormal, geometryViewDir));
          reflectedLight.indirectSpecular *= saturate(pow(fNoV + uFilamentAO, exp2(-16.0 * material.roughness - 1.0)) - 1.0 + uFilamentAO);`}
        }`)
      .replace('void main() {', 'uniform float uFilamentAO;\nvoid main() {');
  };
  material.customProgramCacheKey = () => 'filament-system-' + (hasAoMap ? 'horizon' : 'specao+horizon');
  material.needsUpdate = true;
  return material;
}

// 全场景系统层: clamp roughness + 注入 AO/horizon + dithering(防色带, Filament inline_dithering 对应项)
// aoProxy: 无 aoMap 材质的 specAO 输入(声明式腔体代理, 1=无遮蔽; 勿当烘焙 AO 冒充)
export function applyFilamentSystem(scene, { aoProxy = 0.92 } = {}) {
  const seen = new Set(); let n = 0;
  scene.traverse(o => {
    const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    for (const m of mats) {
      if (seen.has(m) || !(m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) continue;
      seen.add(m); n++;
      if (typeof m.roughness === 'number' && !m.roughnessMap) m.roughness = clampRoughness(m.roughness);
      m.dithering = true;
      injectFilamentAO(m, { ao: aoProxy });
    }
  });
  return n;
}

// ---- 白炉自测 ----
// 均匀白环境 + f0=1 金属球(粗糙度阶梯): 能量守恒时球面亮度=背景, 任意粗糙度不可分。
// 返回 {scene,camera,centers:[{roughness,x,y}]} 供截图后 furnaceVerdict 判读。
export function whiteFurnaceScene(THREE, renderer, roughnesses = [.089, .2, .4, .6, .8, 1], level = 128) {
  // level: 炉膛 sRGB 灰阶(默认中灰避 sRGB 裁切; 255=纯白炉但截图全裁切不可测)
  const c = document.createElement('canvas'); c.width = 64; c.height = 32;
  const g = c.getContext('2d'); g.fillStyle = `rgb(${level},${level},${level})`; g.fillRect(0, 0, 64, 32);
  const eq = new THREE.CanvasTexture(c);
  eq.mapping = THREE.EquirectangularReflectionMapping; eq.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(eq).texture;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color().setRGB(level/255, level/255, level/255, THREE.SRGBColorSpace);
  scene.environment = env;
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, .1, 100);
  camera.position.set(0, 0, 14);
  const centers = [];
  roughnesses.forEach((r, i) => {
    const x = (i - (roughnesses.length - 1) / 2) * 2.3;
    const s = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32),
      new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: r }));
    s.position.x = x; scene.add(s);
    centers.push({ roughness: r, worldX: x });
  });
  return { scene, camera, centers };
}
// samples: [{roughness, sphereLum, bgLum}] 线性或 sRGB 亮度均可(同域比值); tol 默认 6%
export function furnaceVerdict(samples, tol = .06) {
  const rows = samples.map(s => ({ ...s, ratio: s.sphereLum / s.bgLum }));
  return { pass: rows.every(r => Math.abs(r.ratio - 1) <= tol), rows };
}
