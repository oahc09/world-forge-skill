// systems/thickness-volume.js @approx — 厚度驱动透射材质 / 体积
// 介质近似:从 detail/jellyfish 专项提炼的通用生成件。
// 提炼来源:伞体 Fresnel alpha(掠射不透明、正视通透=厚度/路径的
// 廉价读法)+器官层心跳亮度(内部散射光池)。通用化:薄边透、厚心
// 浓的 Beer-Lambert 厚度场(玉石/树脂/冰/蜡/蜂蜜),与层叠 slab
// 体积近似(森林冠层/云雾/舞台光雾)。
// 复用标注(不重复造):界面 Fresnel/Beer/衰减对直接 import
// systems/transparent-system;玻璃器皿真透射用其 makeTransparent-
// Material;冰墙/雪/月身份场用 systems/material-identity;皮肤
// SSS 用 systems/tissue-system;氛围粒子用 systems/particle-system。
// 本件只补「厚度场→材质参数」与「slab 层叠体积」两块缺口。
// THREE 由调用方注入(零外部依赖),纯函数核可 node 单测。
import { beerTransmittance, attenuationPair, f0FromIOR, fresnelSchlick }
  from './transparent-system.js';
import { rng } from '../forms/kit.js';

export { beerTransmittance, attenuationPair, f0FromIOR, fresnelSchlick };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clamp01 = v => clamp(v, 0, 1);

// 厚度透射预设:sigma 为吸收系数 RGB(1/m,estimated 量级,须按参考
// 标定),scatter 为散射强度相对量(玉/蜡高=奶感,冰/树脂低=通透)。
export const THICKNESS_PRESETS = {
  jade: { ior: 1.62, sigma: [3.0, 0.8, 2.2], scatter: 0.75, roughness: 0.32,
    sheen: 0.4, clearcoat: 0.25 },
  resin: { ior: 1.54, sigma: [0.9, 1.6, 3.4], scatter: 0.28, roughness: 0.16,
    sheen: 0.1, clearcoat: 0.7 },
  ice: { ior: 1.31, sigma: [0.35, 0.10, 0.05], scatter: 0.35, roughness: 0.22,
    sheen: 0.2, clearcoat: 0.4 },
  wax: { ior: 1.44, sigma: [0.5, 1.1, 2.4], scatter: 0.9, roughness: 0.45,
    sheen: 0.6, clearcoat: 0.05 },
  honey: { ior: 1.50, sigma: [0.35, 1.8, 6.5], scatter: 0.18, roughness: 0.08,
    sheen: 0.05, clearcoat: 0.8 },
};

// 起始档:厚度取件尺寸的比例带,sigma 按目标透射反解范围,不定死。
// size=件特征尺寸(m);targetT=名义厚度处最弱通道透射目标带。
export function thicknessStart({ size = 0.2, preset = 'jade' } = {}) {
  const s = Math.max(size, 1e-4);
  const p = THICKNESS_PRESETS[preset] || THICKNESS_PRESETS.jade;
  const sigmaMax = Math.max(...p.sigma);
  return {
    thickness: [0.25 * s, 0.9 * s],
    targetT: [0.35, 0.75],
    sigmaScaleForTargetT: [0.35, 0.75].map(t =>
      -Math.log(t) / (sigmaMax * 0.55 * s)),
    roughness: [Math.max(0.03, p.roughness * 0.6), Math.min(0.7, p.roughness * 1.6)],
    note: 'sigmaScale=-ln(targetT)/(sigmaMax*名义厚度);件越大 sigmaScale 越小,防大件死黑小件无色',
  };
}

// 厚度场剖面:u∈[-1,1] 横向,v∈[0,1] 纵向。中心厚、边缘薄
// (花瓣/玉牌/冰片),edgeFloor 防边缘厚度为零导致透射除零/全透。
export function thicknessProfile(u, v, opts = {}) {
  const { maxThickness = 0.05, edgeFloor = 0.12, peakV = 0.5 } = opts;
  const across = Math.pow(Math.max(0, 1 - u * u), 0.7);
  const along = Math.exp(-Math.pow((v - peakV) / 0.55, 2));
  return maxThickness * (edgeFloor + (1 - edgeFloor) * across * along);
}

// 给已有几何写 aThickness 属性(按 uv 剖面),供自定义 shader 或
// 审计用。几何须有 uv;返回同一几何。
export function applyThicknessAttribute(THREE, geometry, opts = {}) {
  const uv = geometry.attributes.uv;
  if (!uv) throw new Error('applyThicknessAttribute needs uv attribute');
  const vals = [];
  for (let i = 0; i < uv.count; i++) {
    vals.push(thicknessProfile(uv.getX(i) * 2 - 1, uv.getY(i), opts));
  }
  geometry.setAttribute('aThickness',
    new THREE.Float32BufferAttribute(vals, 1));
  return geometry;
}

// 厚度→透射率:路径 L=thickness/cosT,cosT 由 Snell 近似
// (cosI 入射余弦)。掠射路径变长→更浓,与 Fresnel 同向叠加。
export function thicknessTransmittance(thickness, sigma, cosI = 1, ior = 1.5) {
  const sin2T = (1 - clamp01(cosI) ** 2) / (ior * ior);
  const cosT = Math.sqrt(Math.max(0.05, 1 - sin2T));
  return beerTransmittance(sigma, Math.max(0, thickness) / cosT);
}

// 材质参数核:预设+尺寸→引擎无关参数。亮度守卫(提炼自 material-
// identity R4 教训):名义厚度最弱通道透射低于 floor 时整体缩放
// sigma 下调,饱和靠吸收谱形不靠压暗;guarded 标志如实报告。
export function thicknessMaterialParams(opts = {}) {
  const { preset = 'jade', size = 0.2, thickness = null, sigmaScale = 1,
    brightnessFloor = 0.30, unitMeters = 1 } = opts;
  const p = typeof preset === 'string'
    ? (THICKNESS_PRESETS[preset] || THICKNESS_PRESETS.jade) : preset;
  const nominal = thickness ?? 0.55 * Math.max(size, 1e-4);
  let sigma = p.sigma.map(v => v * sigmaScale);
  let guarded = false;
  const weakest = Math.min(...thicknessTransmittance(nominal, sigma));
  if (weakest < brightnessFloor) {
    const k = Math.log(brightnessFloor) / Math.log(Math.max(weakest, 1e-6));
    sigma = sigma.map(v => v * k);
    guarded = true;
  }
  const att = attenuationPair(sigma, unitMeters);
  return {
    ior: p.ior, f0: f0FromIOR(p.ior), sigma, scatter: p.scatter,
    roughness: p.roughness, sheen: p.sheen, clearcoat: p.clearcoat,
    thickness: nominal, attenuationColor: att.color,
    attenuationDistance: att.distance, guarded,
    transmittanceAtNominal: thicknessTransmittance(nominal, sigma),
    transmittanceAtEdge: thicknessTransmittance(nominal * 0.12, sigma),
  };
}

// 厚度透射材质:MeshPhysicalMaterial transmission 档(禁 opacity
// 冒充)。scatter 以 sheen+thickness 组合近似次表面奶感,声明近似;
// 真 SSS 皮肤走 tissue-system,嵌套透射纪律见 transparent-system。
export function makeThicknessMaterial(THREE, opts = {}) {
  const params = thicknessMaterialParams(opts);
  const Mat = THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial;
  const mat = new Mat({
    color: opts.tint ?? 0xffffff, metalness: 0,
    roughness: params.roughness, transmission: 1,
    thickness: params.thickness, ior: params.ior,
    attenuationColor: new THREE.Color(...params.attenuationColor),
    attenuationDistance: params.attenuationDistance,
    sheen: params.scatter, sheenRoughness: 0.55,
    clearcoat: params.clearcoat, clearcoatRoughness: 0.18,
    envMapIntensity: opts.envMapIntensity ?? 1.0,
  });
  mat.userData.thicknessParams = params;
  return mat;
}

// ---- 体积介质近似(slab 层叠) ----

export const VOLUME_PRESETS = {
  canopy: { density: 1.6, color: [0.16, 0.34, 0.14], anisotropy: 0.25,
    heightFalloff: 0.4, softness: 0.65 },
  cloud: { density: 0.9, color: [0.92, 0.94, 0.97], anisotropy: 0.55,
    heightFalloff: 0.8, softness: 0.85 },
  stageHaze: { density: 0.45, color: [0.75, 0.78, 0.88], anisotropy: 0.7,
    heightFalloff: 0.25, softness: 0.95 },
  fogBank: { density: 0.7, color: [0.82, 0.86, 0.90], anisotropy: 0.4,
    heightFalloff: 1.2, softness: 0.9 },
  // 烟羽/蒸汽: 累积 alpha 上限 0.85 (Autonomous8 T1 黑气球:
  // 累积饱和成实心团, 内部流动不可见)。plan 超限等比缩放
  // 各层 alpha 并在 stats 报告, 不静默饱和。
  smoke: { density: 1.1, color: [0.16, 0.17, 0.18], anisotropy: 0.3,
    heightFalloff: 0.5, softness: 0.8, maxTotalAlpha: 0.85 },
};

// 起始档:层数由光学深度预算反推,单层 alpha 上限防层叠条纹。
export function volumeStart({ span = 10, preset = 'cloud' } = {}) {
  const p = VOLUME_PRESETS[preset] || VOLUME_PRESETS.cloud;
  const opticalDepth = p.density * Math.max(span, 0.1) * 0.12;
  return {
    layers: [clamp(Math.round(opticalDepth * 6), 6, 40),
      clamp(Math.round(opticalDepth * 14), 12, 80)],
    perLayerAlphaMax: 0.22,
    totalAlphaTarget: [0.45, 0.9],
    note: 'layers 随 density*span 反推;单层 alpha>0.22 易见 slab 条纹,须加层而非加 alpha',
  };
}

// Henyey-Greenstein 相位函数:g=0 各向同性 1/(4π),g>0 前向散射
// (云雾/舞台光束朝光源亮)。cosTheta=视线与光方向夹角余弦。
export function phaseHG(cosTheta, g = 0) {
  const gg = clamp(g, -0.95, 0.95);
  const denom = Math.pow(1 + gg * gg - 2 * gg * clamp(cosTheta, -1, 1), 1.5);
  return (1 - gg * gg) / (4 * Math.PI * Math.max(denom, 1e-6));
}

const hash3 = (x, y, z, seed) => {
  // 必须用无符号右移 >>>:有符号 >> 做 n^(n>>16) 会清掉最高位,
  // 输出恒 <0.5、均值 0.25(首版实测,密度场近乎为空)。
  let n = (Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263)
    ^ Math.imul(z | 0, 1442695041) ^ Math.imul(seed | 0, 974711)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const smooth = t => t * t * (3 - 2 * t);

// 确定性值噪声 fbm(3 倍频):同种子同场,可单测;非周期,大范围
// 平铺会露重复,须以 bounds 尺度选 frequency。
export function volumeNoise(point, { frequency = 0.35, seed = 1 } = {}) {
  let sum = 0, amp = 0.55, freq = frequency, normSum = 0;
  for (let oct = 0; oct < 3; oct++) {
    const x = point[0] * freq, y = point[1] * freq, z = point[2] * freq;
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = smooth(x - xi), yf = smooth(y - yi), zf = smooth(z - zi);
    let v = 0;
    for (let dx = 0; dx <= 1; dx++) {
      for (let dy = 0; dy <= 1; dy++) {
        for (let dz = 0; dz <= 1; dz++) {
          const w = (dx ? xf : 1 - xf) * (dy ? yf : 1 - yf) * (dz ? zf : 1 - zf);
          v += w * hash3(xi + dx, yi + dy, zi + dz, seed + oct * 17);
        }
      }
    }
    sum += v * amp;
    normSum += amp;
    amp *= 0.5;
    freq *= 2.1;
  }
  return sum / normSum;
}

// 密度场:噪声团块×高度衰减×径向衰减(椭球 bounds)。返回 0..density。
export function volumeDensityAt(point, opts = {}) {
  const { preset = 'cloud', center = [0, 0, 0], radii = [5, 2, 5],
    seed = 1, frequency = null } = opts;
  const p = typeof preset === 'string'
    ? (VOLUME_PRESETS[preset] || VOLUME_PRESETS.cloud) : preset;
  const d = [(point[0] - center[0]) / radii[0],
    (point[1] - center[1]) / radii[1], (point[2] - center[2]) / radii[2]];
  const r2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  if (r2 >= 1) return 0;
  const radial = Math.pow(1 - r2, 0.8);
  const height = Math.exp(-p.heightFalloff * Math.max(0, d[1]));
  const freq = frequency ?? 2.2 / Math.max(radii[0], 0.1);
  const noise = volumeNoise(point, { frequency: freq, seed });
  const shaped = Math.pow(clamp01((noise - 0.18) / 0.62), 1.2);
  return p.density * radial * height * shaped;
}

// Slab 计划:沿视线方向分层采样密度,每层 alpha=1-exp(-density*步长)
// 钳制上限,按远→近排序供透明混合。计划是事实源,几何是投影。
export function volumeSlabPlan(opts = {}) {
  const { preset = 'cloud', center = [0, 0, 0], radii = [5, 2, 5],
    layers = 24, viewDir = [0, 0, 1], seed = 1, perLayerAlphaMax = 0.22,
    maxTotalAlpha = null } = opts;
  const p = typeof preset === 'string'
    ? (VOLUME_PRESETS[preset] || VOLUME_PRESETS.cloud) : preset;
  const rand = rng(seed);
  const vd = (() => {
    const l = Math.hypot(...viewDir) || 1;
    return viewDir.map(v => v / l);
  })();
  const depth = 2 * Math.hypot(radii[0] * vd[0], radii[1] * vd[1], radii[2] * vd[2]);
  const step = depth / layers;
  const slabs = [];
  for (let i = 0; i < layers; i++) {
    // 椭球内拒绝采样:slab 中心必须落在体积内,沿视线切片+jitter
    // 会把大半中心甩到界外密度为零(首版实测 totalAlpha 0.005)。
    let local = [0, 0, 0];
    for (let tries = 0; tries < 24; tries++) {
      local = [rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1];
      if (local[0] ** 2 + local[1] ** 2 + local[2] ** 2 <= 0.72) break;
    }
    const pos = [center[0] + local[0] * radii[0],
      center[1] + local[1] * radii[1], center[2] + local[2] * radii[2]];
    const t = ((pos[0] - center[0]) * vd[0] + (pos[1] - center[1]) * vd[1]
      + (pos[2] - center[2]) * vd[2]) / Math.max(depth, 1e-6);
    const density = volumeDensityAt(pos, { preset: p, center, radii, seed });
    const alpha = Math.min(perLayerAlphaMax, 1 - Math.exp(-density * step));
    slabs.push({ pos, alpha, density, seed: rand(),
      size: Math.max(radii[0], radii[2]) * (0.55 + rand() * 0.5), depthT: t });
  }
  slabs.sort((a, b) => b.depthT - a.depthT);
  let totalAlpha = 1 - slabs.reduce((acc, s) => acc * (1 - s.alpha), 1);
  // 累积上限: 预设声明 maxTotalAlpha (smoke 0.85) 或调用方显式
  // 给 maxTotalAlpha 时, 超限按 (1-A) 对数比等比缩放各层 alpha
  // 使累积恰落上限, 缩放事实进 stats (饱和不静默)。
  const cap = maxTotalAlpha ?? p.maxTotalAlpha ?? null;
  let alphaScaled = false;
  if (cap !== null && totalAlpha > cap && totalAlpha < 1) {
    const k = Math.log(1 - cap) / Math.log(1 - totalAlpha);
    for (const s of slabs) s.alpha = 1 - Math.pow(1 - s.alpha, k);
    totalAlpha = 1 - slabs.reduce((acc, s) => acc * (1 - s.alpha), 1);
    alphaScaled = true;
  }
  return { slabs, totalAlpha, color: p.color, anisotropy: p.anisotropy,
    softness: p.softness, stats: { layers, step, truncatedAlpha:
      slabs.filter(s => s.alpha >= perLayerAlphaMax).length,
      maxTotalAlpha: cap, alphaScaled } };
}

// Slab 几何+材质:合并 billboard 四边形(1 drawcall),顶点着色器
// 从 viewMatrix 取右/上轴,片元径向软边+噪声团块。depthWrite 关,
// 须与场景透明件统一排序;近相机时 slab 穿切须靠 softFade 声明。
export function makeVolumeSlabs(THREE, opts = {}) {
  const plan = volumeSlabPlan(opts);
  const pos = [], corner = [], alpha = [], seedAttr = [], sizeAttr = [], idx = [];
  plan.slabs.forEach((s, i) => {
    const base = i * 4;
    for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(...s.pos);
      corner.push(cx, cy);
      alpha.push(s.alpha);
      seedAttr.push(s.seed);
      sizeAttr.push(s.size);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2));
  geometry.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alpha, 1));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seedAttr, 1));
  geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sizeAttr, 1));
  geometry.setIndex(idx);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(...plan.color) },
      uSoftness: { value: plan.softness },
      uTime: opts.timeU || { value: 0 },
    },
    vertexShader: `attribute vec2 aCorner; attribute float aAlpha;
      attribute float aSeed; attribute float aSize;
      varying vec2 vCorner; varying float vAlpha; varying float vSeed;
      void main(){ vCorner = aCorner; vAlpha = aAlpha; vSeed = aSeed;
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 p = position + (right * aCorner.x + up * aCorner.y) * aSize;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `varying vec2 vCorner; varying float vAlpha; varying float vSeed;
      uniform vec3 uColor; uniform float uSoftness;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){ float r = length(vCorner);
        float blob = 0.75 + 0.25 * hash(floor(vCorner * 3.0) + vSeed * 19.0);
        float a = vAlpha * blob * smoothstep(1.0, 1.0 - uSoftness, r);
        if (a < 0.003) discard;
        gl_FragColor = vec4(uColor, a); }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = opts.renderOrder ?? 20;
  mesh.frustumCulled = false;
  mesh.userData.volumePlan = plan;
  return mesh;
}
