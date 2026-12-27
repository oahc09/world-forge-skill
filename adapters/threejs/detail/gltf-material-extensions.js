// detail/gltf-material-extensions @exact
// glTF 材质类 KHR 扩展逐个审计/换算纯核(无 THREE 依赖)。
// 关联规格: spec/gltf-material-extensions-mechanisms.md、
//   spec/material-extensions.md(扩展瓣能量账)、spec/openpbr-mechanisms.md。
// 原理一句话:glTF 核心只有 metallic-roughness 一套账,扩展是往账上
//   加瓣/改 F0/改体积;每个扩展的默认值都必须等于"什么都不发生",
//   贴图通道打包与 factor 相乘是互操作的第一坑。本核只做参数审计、
//   通道打包审计与解析换算,不做着色求值(瓣本体归 filament-brdf /
//   filament-openpbr 核与宿主渲染器)。
// 状态口径:Khronos glTF 扩展注册表(2026-12-26 核对)。
//   ratified=已批准;release-candidate=候选版未批准;
//   initial-draft=初期草案参数未定;archived=已归档只读旧文件。
// 诚实边界:
//   - KHR_materials_subsurface 仍是 Initial Draft,参数未定型,
//     本核只登记状态并 fail-closed 明报,不臆造参数表。
//   - KHR_materials_retroreflection 已进注册表 ratified 名单但不在
//     本轮派工范围,登记为 known-out-of-scope,审计时明报不静默吞。
//   - 颜色均为线性 RGB(贴图 sRGB 解码归宿主),长度为 glTF 世界单位
//     (通常米),厚度为网格坐标空间单位,两者混用是 volume 第一坑。

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const clamp01 = x => Math.min(1, Math.max(0, x));
function finite(name, x) {
  if (!Number.isFinite(x)) throw new TypeError(`${name} must be finite, got ${x}`);
  return x;
}

// ---- 1. 扩展注册表:状态/宿主/参数默认值与取值域 ----
// host: material=挂 material.extensions;root+primitive=variants;
//   textureInfo=挂每个 textureInfo.extensions。
// params: [默认值, 下限, 上限, 选项]。上限 Infinity 表示无上界;
//   color3/color4 为逐通道域;texture 为 textureInfo 槽位(只查形状)。
export const EXTENSION_REGISTRY = Object.freeze({
  KHR_materials_unlit: { status: 'ratified', host: 'material', params: {} },
  KHR_materials_clearcoat: {
    status: 'ratified', host: 'material',
    params: {
      clearcoatFactor: [0, 0, 1],
      clearcoatTexture: ['texture'],
      clearcoatRoughnessFactor: [0, 0, 1],
      clearcoatRoughnessTexture: ['texture'],
      clearcoatNormalTexture: ['texture'],
    },
  },
  KHR_materials_transmission: {
    status: 'ratified', host: 'material',
    params: {
      transmissionFactor: [0, 0, 1],
      transmissionTexture: ['texture'],
    },
  },
  KHR_materials_volume: {
    status: 'ratified', host: 'material',
    params: {
      thicknessFactor: [0, 0, Infinity],
      thicknessTexture: ['texture'],
      attenuationDistance: [Infinity, 0, Infinity, { exclusiveMin: true }],
      attenuationColor: [[1, 1, 1], 0, 1, { color: 3 }],
    },
  },
  KHR_materials_ior: {
    status: 'ratified', host: 'material',
    params: { ior: [1.5, 0, Infinity, { iorDomain: true }] },
  },
  KHR_materials_specular: {
    status: 'ratified', host: 'material',
    params: {
      specularFactor: [1, 0, 1],
      specularTexture: ['texture'],
      specularColorFactor: [[1, 1, 1], 0, Infinity, { color: 3 }],
      specularColorTexture: ['texture'],
    },
  },
  KHR_materials_sheen: {
    status: 'ratified', host: 'material',
    params: {
      sheenColorFactor: [[0, 0, 0], 0, Infinity, { color: 3 }],
      sheenColorTexture: ['texture'],
      sheenRoughnessFactor: [0, 0, 1],
      sheenRoughnessTexture: ['texture'],
    },
  },
  KHR_materials_emissive_strength: {
    status: 'ratified', host: 'material',
    params: { emissiveStrength: [1, 0, Infinity] },
  },
  KHR_materials_iridescence: {
    status: 'ratified', host: 'material',
    params: {
      iridescenceFactor: [0, 0, 1],
      iridescenceTexture: ['texture'],
      iridescenceIor: [1.3, 1, Infinity],
      iridescenceThicknessMinimum: [100, 0, Infinity],
      iridescenceThicknessMaximum: [400, 0, Infinity],
      iridescenceThicknessTexture: ['texture'],
    },
  },
  KHR_materials_anisotropy: {
    status: 'ratified', host: 'material',
    params: {
      anisotropyStrength: [0, 0, 1],
      anisotropyRotation: [0, -Infinity, Infinity],
      anisotropyTexture: ['texture'],
    },
  },
  KHR_materials_dispersion: {
    status: 'ratified', host: 'material',
    params: { dispersion: [0, 0, Infinity] },
  },
  KHR_materials_diffuse_transmission: {
    status: 'release-candidate', host: 'material',
    params: {
      diffuseTransmissionFactor: [0, 0, 1],
      diffuseTransmissionTexture: ['texture'],
      diffuseTransmissionColorFactor: [[1, 1, 1], 0, 1, { color: 3 }],
      diffuseTransmissionColorTexture: ['texture'],
    },
  },
  KHR_materials_subsurface: { status: 'initial-draft', host: 'material', params: null },
  KHR_materials_pbrSpecularGlossiness: {
    status: 'archived', host: 'material',
    params: {
      diffuseFactor: [[1, 1, 1, 1], 0, 1, { color: 4 }],
      diffuseTexture: ['texture'],
      specularFactor: [[1, 1, 1], 0, 1, { color: 3 }],
      glossinessFactor: [1, 0, 1],
      specularGlossinessTexture: ['texture'],
    },
  },
  KHR_materials_variants: { status: 'ratified', host: 'root+primitive', params: null },
  KHR_texture_transform: {
    status: 'ratified', host: 'textureInfo',
    params: {
      offset: [[0, 0], -Infinity, Infinity, { color: 2 }],
      rotation: [0, -Infinity, Infinity],
      scale: [[1, 1], -Infinity, Infinity, { color: 2 }],
      texCoord: [null, 0, Infinity, { integer: true, optional: true }],
    },
  },
});

// 已知但不在本轮范围:审计命中时明报 out-of-scope,不当未知扩展误杀,
// 也不静默当已支持。
export const KNOWN_OUT_OF_SCOPE = Object.freeze({
  KHR_materials_retroreflection: 'ratified in registry, not in this batch scope',
});

// ---- 2. 贴图通道打包表(互操作第一坑:通道读错=参数全错位) ----
// channel: R/G/B/A/RGB;encoding: linear 数据图 / sRGB 颜色图 /
//   normal 切线空间法线图。factor 与贴图值相乘(不是替换)。
export const CHANNEL_PACKING = Object.freeze({
  clearcoatTexture: { ext: 'KHR_materials_clearcoat', channel: 'R', encoding: 'linear', multiplies: 'clearcoatFactor' },
  clearcoatRoughnessTexture: { ext: 'KHR_materials_clearcoat', channel: 'G', encoding: 'linear', multiplies: 'clearcoatRoughnessFactor' },
  clearcoatNormalTexture: { ext: 'KHR_materials_clearcoat', channel: 'RGB', encoding: 'normal', multiplies: 'clearcoatNormalTexture.scale' },
  transmissionTexture: { ext: 'KHR_materials_transmission', channel: 'R', encoding: 'linear', multiplies: 'transmissionFactor' },
  thicknessTexture: { ext: 'KHR_materials_volume', channel: 'G', encoding: 'linear', multiplies: 'thicknessFactor' },
  specularTexture: { ext: 'KHR_materials_specular', channel: 'A', encoding: 'linear', multiplies: 'specularFactor' },
  specularColorTexture: { ext: 'KHR_materials_specular', channel: 'RGB', encoding: 'sRGB', multiplies: 'specularColorFactor' },
  sheenColorTexture: { ext: 'KHR_materials_sheen', channel: 'RGB', encoding: 'sRGB', multiplies: 'sheenColorFactor' },
  sheenRoughnessTexture: { ext: 'KHR_materials_sheen', channel: 'A', encoding: 'linear', multiplies: 'sheenRoughnessFactor' },
  iridescenceTexture: { ext: 'KHR_materials_iridescence', channel: 'R', encoding: 'linear', multiplies: 'iridescenceFactor' },
  iridescenceThicknessTexture: { ext: 'KHR_materials_iridescence', channel: 'G', encoding: 'linear', multiplies: 'thickness range lerp' },
  anisotropyTexture: { ext: 'KHR_materials_anisotropy', channel: 'RG=direction,B=strength', encoding: 'linear', multiplies: 'anisotropyStrength' },
  diffuseTransmissionTexture: { ext: 'KHR_materials_diffuse_transmission', channel: 'A', encoding: 'linear', multiplies: 'diffuseTransmissionFactor' },
  diffuseTransmissionColorTexture: { ext: 'KHR_materials_diffuse_transmission', channel: 'RGB', encoding: 'sRGB', multiplies: 'diffuseTransmissionColorFactor' },
  diffuseTexture: { ext: 'KHR_materials_pbrSpecularGlossiness', channel: 'RGBA', encoding: 'sRGB', multiplies: 'diffuseFactor' },
  specularGlossinessTexture: { ext: 'KHR_materials_pbrSpecularGlossiness', channel: 'RGB=specular,A=glossiness', encoding: 'sRGB+linear', multiplies: 'specularFactor/glossinessFactor' },
});

// claims: { 槽位名: 声称通道 }。逐项对表,读错通道直接 FAIL 明报。
export function channelPackingAudit(claims = {}) {
  const issues = [];
  for (const [slot, claimed] of Object.entries(claims)) {
    const spec = CHANNEL_PACKING[slot];
    if (!spec) { issues.push(`unknown texture slot: ${slot}`); continue; }
    if (claimed !== spec.channel) {
      issues.push(`${slot} channel is ${spec.channel} (${spec.encoding}), claimed ${claimed}`);
    }
  }
  return { pass: issues.length === 0, issues };
}

// ---- 3. 默认值补全与取值域审计(fail-closed) ----
// 输入 material.extensions 对象。未知扩展/未知参数/越域一律记 issue,
// 不静默忽略;resolved 给补全默认值后的参数(仅已知扩展)。
export function auditMaterialExtensions(extensions = {}) {
  if (!isObj(extensions)) throw new TypeError('extensions must be an object');
  const issues = [];
  const unknown = [];
  const resolved = {};
  for (const [name, body] of Object.entries(extensions)) {
    const reg = EXTENSION_REGISTRY[name];
    if (!reg) {
      if (KNOWN_OUT_OF_SCOPE[name]) issues.push(`${name}: known but out of scope (${KNOWN_OUT_OF_SCOPE[name]})`);
      else { unknown.push(name); issues.push(`unknown extension (fail-closed): ${name}`); }
      continue;
    }
    if (reg.host !== 'material') {
      issues.push(`${name} belongs on ${reg.host}, not material.extensions`);
      continue;
    }
    if (reg.status === 'initial-draft') {
      issues.push(`${name} is initial-draft: parameters not ratified, do not ship`);
      resolved[name] = { ...(isObj(body) ? body : {}) };
      continue;
    }
    if (reg.status === 'archived') issues.push(`${name} is archived: read legacy only, do not author new`);
    if (reg.status === 'release-candidate') issues.push(`${name} is release-candidate: not yet ratified`);
    if (!isObj(body)) { issues.push(`${name} body must be an object`); continue; }
    const out = {};
    for (const [param, spec] of Object.entries(reg.params)) {
      const [def, lo, hi, opt = {}] = spec;
      const v = body[param];
      if (v === undefined) { out[param] = Array.isArray(def) ? [...def] : def; continue; }
      if (def === 'texture') {
        if (!isObj(v) || !Number.isInteger(v.index) || v.index < 0) {
          issues.push(`${name}.${param} must be textureInfo with non-negative integer index`);
        } else out[param] = v;
        continue;
      }
      if (opt.color) {
        if (!Array.isArray(v) || v.length !== opt.color || v.some(c => !Number.isFinite(c))) {
          issues.push(`${name}.${param} must be ${opt.color} finite numbers`);
          continue;
        }
        v.forEach((c, i) => {
          if (c < lo || c > hi) issues.push(`${name}.${param}[${i}]=${c} outside [${lo},${hi}]`);
        });
        out[param] = [...v];
        continue;
      }
      if (!Number.isFinite(v) && v !== Infinity) {
        issues.push(`${name}.${param} must be a number, got ${v}`);
        continue;
      }
      if (opt.iorDomain) {
        if (v !== 0 && v < 1) issues.push(`${name}.ior=${v} invalid: 0 (spec-gloss compat) or >=1`);
        if (v === 0) issues.push('ior=0 is spec-gloss compatibility mode (Fresnel=1), not a physical IOR');
      } else if (opt.exclusiveMin ? !(v > lo) : v < lo) {
        issues.push(`${name}.${param}=${v} below ${opt.exclusiveMin ? '(' : '['}${lo}`);
      }
      if (v > hi) issues.push(`${name}.${param}=${v} above ${hi}`);
      out[param] = v;
    }
    for (const key of Object.keys(body)) {
      if (!(key in reg.params)) issues.push(`${name} unknown parameter (fail-closed): ${key}`);
    }
    resolved[name] = out;
  }
  // 跨扩展冲突:unlit 与任何 PBR 瓣同开无意义;spec/gloss 与
  // metal-rough 扩展族互斥(specular 规范明文禁止同开)。
  const names = Object.keys(extensions);
  const pbrLobes = names.filter(n => n.startsWith('KHR_materials_')
    && n !== 'KHR_materials_unlit' && n !== 'KHR_materials_emissive_strength'
    && n !== 'KHR_materials_variants');
  if (names.includes('KHR_materials_unlit') && pbrLobes.length) {
    issues.push(`KHR_materials_unlit with PBR extensions (${pbrLobes.join(',')}): unlit ignores lighting, lobes are dead weight`);
  }
  if (names.includes('KHR_materials_pbrSpecularGlossiness')) {
    const clash = pbrLobes.filter(n => n !== 'KHR_materials_pbrSpecularGlossiness');
    if (clash.length) issues.push(`pbrSpecularGlossiness must not combine with metal-rough extensions (${clash.join(',')})`);
  }
  const iri = resolved.KHR_materials_iridescence;
  if (iri && iri.iridescenceThicknessMinimum > iri.iridescenceThicknessMaximum) {
    issues.push('iridescenceThicknessMinimum > Maximum: thickness lerp inverted');
  }
  return { pass: issues.length === 0, issues, unknown, resolved };
}

// extensionsUsed/Required 对账:required 必须是 used 子集;
// 材质扩展一般只进 used 不进 required(核心材质是合法回退)。
export function auditExtensionsUsed({ used = [], required = [], present = [] } = {}) {
  const issues = [];
  for (const r of required) if (!used.includes(r)) issues.push(`extensionsRequired not in extensionsUsed: ${r}`);
  for (const p of present) if (!used.includes(p)) issues.push(`extension present but not declared in extensionsUsed: ${p}`);
  for (const u of used) {
    if (!EXTENSION_REGISTRY[u] && !KNOWN_OUT_OF_SCOPE[u]) issues.push(`unknown extension in extensionsUsed (fail-closed): ${u}`);
    if (u.startsWith('KHR_materials_') && required.includes(u)) {
      issues.push(`${u} in extensionsRequired: material extensions should stay optional (core material is the fallback)`);
    }
  }
  return { pass: issues.length === 0, issues };
}

// ---- 4. ior <-> f0 <-> specularFactor 换算 ----
// 电介质正入射反射率 f0=((ior-1)/(ior+1))^2。ior=0 特例=无穷大,
// f0=1(spec/gloss 兼容)。默认 ior 1.5 -> f0=0.04,这是核心
// metallic-roughness 写死的数,扩展只是把它放开。
export function iorToF0(ior) {
  finite('ior', ior);
  if (ior === 0) return 1;
  if (ior < 1) throw new RangeError(`ior must be 0 or >=1, got ${ior}`);
  const t = (ior - 1) / (ior + 1);
  return t * t;
}
export function f0ToIor(f0) {
  finite('f0', f0);
  if (f0 < 0 || f0 >= 1) throw new RangeError(`f0 must be in [0,1), got ${f0}`);
  const s = Math.sqrt(f0);
  return (1 + s) / (1 - s);
}
// KHR_materials_specular 完整口径:f0 = min(iorF0 * specularColor, 1)
//   * specularFactor;f90 = specularFactor(掠射反射率被 factor 压住,
//   不是 1)。specularFactor=0 => 纯漫反射;金属瓣不受影响。
export function dielectricF0({ ior = 1.5, specularFactor = 1, specularColor = [1, 1, 1] } = {}) {
  finite('specularFactor', specularFactor);
  const base = iorToF0(ior);
  const f0 = specularColor.map(c => Math.min(base * finite('specularColor', c), 1) * specularFactor);
  return { f0, f90: specularFactor };
}
// 反解:想在给定 ior 下得到目标标量 f0,需要的 specularFactor。
// 超过 1 说明单靠 factor 够不着(须抬 ior 或 specularColor>1)。
export function specularFactorForF0(targetF0, ior = 1.5) {
  finite('targetF0', targetF0);
  const base = iorToF0(ior);
  if (base === 0) return targetF0 === 0 ? 0 : Infinity;
  return targetF0 / base;
}
// Filament reflectance 口径桥:f0 = 0.16 * reflectance^2
// (reflectance 0.5 -> f0 0.04 = ior 1.5)。三口径对账用。
export const f0FromReflectance = r => 0.16 * finite('reflectance', r) ** 2;
export const reflectanceFromF0 = f0 => Math.sqrt(Math.max(0, finite('f0', f0))) / 0.4;

// ---- 5. volume attenuation 量测(Beer-Lambert) ----
// sigma = -ln(attenuationColor)/attenuationDistance(逐通道);
// T(d) = exp(-sigma*d) = attenuationColor^(d/attenuationDistance)。
// attenuationDistance=Infinity 或 attenuationColor=白 => 不吸收。
// thickness 是网格空间、attenuationDistance 是世界空间:资产缩放
// 后厚度须同步缩放,否则颜色深度全错(常见坑)。
export function volumeAttenuation({ attenuationColor = [1, 1, 1], attenuationDistance = Infinity, thickness = 0 } = {}) {
  finite('thickness', thickness);
  if (thickness < 0) throw new RangeError(`thickness must be >=0, got ${thickness}`);
  if (!(attenuationDistance > 0)) throw new RangeError(`attenuationDistance must be >0, got ${attenuationDistance}`);
  const sigma = attenuationColor.map(c => {
    finite('attenuationColor', c);
    if (c < 0 || c > 1) throw new RangeError(`attenuationColor channel outside [0,1]: ${c}`);
    if (c === 1 || attenuationDistance === Infinity) return 0;
    if (c === 0) return Infinity;
    return -Math.log(c) / attenuationDistance;
  });
  const transmittance = sigma.map(s => (s === Infinity ? (thickness > 0 ? 0 : 1) : Math.exp(-s * thickness)));
  return { sigma, transmittance };
}
export function attenuationCurve({ attenuationColor = [1, 1, 1], attenuationDistance = 1, distances = [] } = {}) {
  return distances.map(d => ({
    distance: d,
    transmittance: volumeAttenuation({ attenuationColor, attenuationDistance, thickness: d }).transmittance,
  }));
}

// ---- 6. transmission + volume + ior + dispersion 组合合法性 ----
// 能量语义:transmission 把电介质漫反射份额换成透射份额(不是
// alpha 混合);volume 给透射份额加厚度吸收;ior 同时决定反射
// f0 与折射弯折;dispersion 让 ior 随波长变。金属不透射。
export function transmissionComboAudit({
  transmissionFactor = 0, thicknessFactor = 0, ior = 1.5,
  metallicFactor = 0, alphaMode = 'OPAQUE', dispersion = 0,
  diffuseTransmissionFactor = 0, doubleSided = false,
} = {}) {
  const issues = [];
  const notes = [];
  if (thicknessFactor > 0 && transmissionFactor === 0 && diffuseTransmissionFactor === 0) {
    issues.push('volume thickness>0 but transmission=0: attenuation has nothing to attenuate (skin/wax dormant-volume trap)');
  }
  if (dispersion > 0 && transmissionFactor === 0) {
    issues.push('dispersion>0 but transmission=0: no transmitted ray to split');
  }
  if (dispersion > 0 && thicknessFactor === 0) {
    notes.push('dispersion with zero thickness: thin-walled, angular separation has no volume to develop');
  }
  if (transmissionFactor > 0 && metallicFactor > 0) {
    issues.push(`transmission=${transmissionFactor} with metallic=${metallicFactor}: metals do not transmit, transmitted share only applies to dielectric part`);
  }
  if (transmissionFactor > 0 && alphaMode === 'BLEND') {
    issues.push('transmission with alphaMode BLEND: double transparency (refraction pass + alpha blend), usually a bug');
  }
  if (transmissionFactor > 0 && ior === 1) {
    notes.push('ior=1 with transmission: no refraction bend and f0=0, surface disappears except roughness blur');
  }
  if (thicknessFactor > 0 && doubleSided) {
    notes.push('volume boundary ignores doubleSided: closed solid assumed, back faces are the far boundary');
  }
  if (transmissionFactor > 0) {
    notes.push('transmission needs a transparent/refraction pass (scene color copy), not plain alpha sorting');
  }
  return { pass: issues.length === 0, issues, notes };
}

// dispersion 换算:dispersion = 20 / Abbe 数 Vd。0=关;真实材料
// 多在 [0,1](钻石/水约 0.36,冕牌玻璃约 0.33),>1 是夸张档。
export const dispersionFromAbbe = vd => 20 / finite('abbe', vd);
export const abbeFromDispersion = d => (d === 0 ? Infinity : 20 / finite('dispersion', d));
// Cauchy 两项近似:ior 在 d 线(587.56nm)为基准,波长 lambda(nm)
// 处 n = max(nd + (nd-1)/Vd * (523655/lambda^2 - 1.5168), 1)。
export function dispersionIorAtWavelength({ ior = 1.5, dispersion = 0, wavelengthNm } = {}) {
  finite('ior', ior); finite('dispersion', dispersion); finite('wavelengthNm', wavelengthNm);
  if (dispersion === 0) return ior;
  const vd = 20 / dispersion;
  return Math.max(ior + ((ior - 1) / vd) * (523655 / (wavelengthNm * wavelengthNm) - 1.5168), 1);
}

// ---- 7. diffuse transmission 分账(Release Candidate) ----
// 薄片漫透射:入射漫反射份额按 factor 拆到背面,正面按
// (1-factor) 扣账(不扣=双计)。与 specular transmission 的区别:
// 漫透射无折射方向,叶/纸/蜡的背光晕;可与 volume 叠加。
export function diffuseTransmissionSplit({ factor = 0, color = [1, 1, 1] } = {}) {
  finite('factor', factor);
  if (factor < 0 || factor > 1) throw new RangeError(`diffuseTransmissionFactor outside [0,1]: ${factor}`);
  return {
    frontDiffuseShare: 1 - factor,
    backDiffuseShare: color.map(c => factor * finite('color', c)),
  };
}

// ---- 8. anisotropy 方向解码 ----
// 贴图 RG 存切线空间方向(编码 [0,1]->[-1,1]),B 存强度;
// anisotropyRotation 在切线平面内再旋转。方向是切线空间量:
// UV 镜像/切线翻转处方向必须跟着翻,否则高光带在接缝折断。
// 返回方向单位向量(切线,副切线分量)与有效强度。
export function anisotropyDecode({ texel = null, strength = 0, rotation = 0 } = {}) {
  finite('strength', strength); finite('rotation', rotation);
  let dir = [1, 0];
  let texStrength = 1;
  if (texel) {
    const [r, g, b] = texel;
    const x = 2 * finite('texel.r', r) - 1;
    const y = 2 * finite('texel.g', g) - 1;
    const len = Math.hypot(x, y);
    if (len < 1e-6) return { direction: [1, 0], strength: 0, degenerate: true };
    dir = [x / len, y / len];
    texStrength = clamp01(finite('texel.b', b));
  }
  const c = Math.cos(rotation);
  const s = Math.sin(rotation);
  return {
    direction: [c * dir[0] - s * dir[1], s * dir[0] + c * dir[1]],
    strength: clamp01(strength) * texStrength,
    degenerate: false,
  };
}

// ---- 9. iridescence 膜厚与 emissive 强度 ----
// 膜厚 = lerp(min, max, thicknessTexture.G),单位 nm。
// 无贴图时取 maximum(规范口径:贴图缺省按 1 采样)。
export function iridescenceThickness({ minimum = 100, maximum = 400, texelG = 1 } = {}) {
  finite('minimum', minimum); finite('maximum', maximum); finite('texelG', texelG);
  return minimum + (maximum - minimum) * clamp01(texelG);
}
// emissive 最终 = emissiveFactor * emissiveTexture(sRGB 解码后)
//   * emissiveStrength。核心 emissiveFactor 被钳 [0,1],HDR 亮度
//   只能靠 strength 放大;不认扩展的查看器会丢掉这份亮度。
export function emissiveRadiance({ emissiveFactor = [0, 0, 0], emissiveStrength = 1 } = {}) {
  finite('emissiveStrength', emissiveStrength);
  return emissiveFactor.map(c => finite('emissiveFactor', c) * emissiveStrength);
}

// ---- 10. variants 选择审计 ----
// 根 variants[{name}] + primitive mappings[{material, variants[]}]。
// 同一 primitive 内每个 variant 索引至多出现一次;无映射/无激活
// variant 时回退 primitive 自身 material。
export function variantsAudit({ variants = [], primitives = [], materialCount = 0 } = {}) {
  const issues = [];
  const names = variants.map(v => v && v.name);
  names.forEach((n, i) => { if (typeof n !== 'string' || !n) issues.push(`variants[${i}] missing name`); });
  const dup = names.filter((n, i) => n && names.indexOf(n) !== i);
  if (dup.length) issues.push(`duplicate variant names (lookup by name ambiguous): ${[...new Set(dup)].join(',')}`);
  primitives.forEach((prim, pi) => {
    const seen = new Set();
    for (const m of prim.mappings || []) {
      if (!Number.isInteger(m.material) || m.material < 0 || m.material >= materialCount) {
        issues.push(`primitive[${pi}] mapping material index ${m.material} outside [0,${materialCount})`);
      }
      for (const vi of m.variants || []) {
        if (!Number.isInteger(vi) || vi < 0 || vi >= variants.length) {
          issues.push(`primitive[${pi}] mapping variant index ${vi} outside [0,${variants.length})`);
        }
        if (seen.has(vi)) issues.push(`primitive[${pi}] variant ${vi} mapped more than once`);
        seen.add(vi);
      }
    }
  });
  return { pass: issues.length === 0, issues };
}
export function selectVariantMaterial(primitive, activeVariantIndex = null) {
  if (activeVariantIndex === null || activeVariantIndex === undefined) return primitive.material;
  for (const m of primitive.mappings || []) {
    if ((m.variants || []).includes(activeVariantIndex)) return m.material;
  }
  return primitive.material;
}

// ---- 11. textureTransform 矩阵求值 ----
// uv' = T(offset) * R(rotation) * S(scale) * uv,旋转绕原点
// (0,0) 不是中心;glTF UV 原点在左上、V 向下,正 rotation 是
// UV 逆时针=图像顺时针。texCoord 覆盖 textureInfo.texCoord,
// 不认扩展的查看器用原 texCoord 回退(导出器应双写 UV 集)。
export function textureTransformMatrix({ offset = [0, 0], rotation = 0, scale = [1, 1] } = {}) {
  const [ox, oy] = offset; const [sx, sy] = scale;
  finite('offset.x', ox); finite('offset.y', oy);
  finite('rotation', rotation); finite('scale.x', sx); finite('scale.y', sy);
  const c = Math.cos(rotation);
  const s = Math.sin(rotation);
  const nz = x => (x === 0 ? 0 : x);
  return [
    [nz(c * sx), nz(s * sy), nz(ox)],
    [nz(-s * sx), nz(c * sy), nz(oy)],
  ];
}
export function applyTextureTransform(uv, transform = {}, baseTexCoord = 0) {
  const m = textureTransformMatrix(transform);
  const [u, v] = uv;
  finite('uv.u', u); finite('uv.v', v);
  return {
    uv: [m[0][0] * u + m[0][1] * v + m[0][2], m[1][0] * u + m[1][1] * v + m[1][2]],
    texCoord: transform.texCoord !== undefined && transform.texCoord !== null
      ? transform.texCoord : baseTexCoord,
  };
}
export function auditTextureTransform(transform = {}) {
  const issues = [];
  const reg = EXTENSION_REGISTRY.KHR_texture_transform;
  for (const key of Object.keys(transform)) {
    if (!(key in reg.params)) issues.push(`KHR_texture_transform unknown parameter (fail-closed): ${key}`);
  }
  if (transform.texCoord !== undefined
    && (!Number.isInteger(transform.texCoord) || transform.texCoord < 0)) {
    issues.push(`texCoord override must be non-negative integer, got ${transform.texCoord}`);
  }
  if (Array.isArray(transform.scale) && (transform.scale[0] === 0 || transform.scale[1] === 0)) {
    issues.push('scale component 0: UV collapses to a line, texture degenerates');
  }
  return { pass: issues.length === 0, issues };
}

// ---- 12. spec/gloss 归档转换(只读旧文件,lossy 明示) ----
// 旧工作流 diffuse/specular/glossiness -> metal-rough:
// roughness = 1-glossiness;baseColor 近似取 diffuse(金属件会错,
// 须按 specular 亮度反推 metallic,本核不臆测);精确路径是
// ior=0 + specular 扩展承接 specular 色,见规格 §5。
export function specGlossToMetalRough({ diffuseFactor = [1, 1, 1, 1], specularFactor = [1, 1, 1], glossinessFactor = 1 } = {}) {
  finite('glossinessFactor', glossinessFactor);
  return {
    baseColorFactor: [...diffuseFactor],
    roughnessFactor: 1 - clamp01(glossinessFactor),
    metallicFactor: 0,
    extensions: {
      KHR_materials_ior: { ior: 0 },
      KHR_materials_specular: { specularFactor: 1, specularColorFactor: [...specularFactor] },
    },
    lossy: [
      'metallic assumed 0: true metals in spec/gloss need per-texel conversion',
      'diffuse taken as baseColor verbatim: energy split differs from metal-rough authoring',
    ],
  };
}

// ---- 13. 本包 44 类 physical 字段 -> glTF 扩展映射 ----
// 来源 catalog/material-catalog.md physical 列逐类抄录语义
// (translucency 注入项映射 diffuse_transmission 语义、
// subsurfaceColor 映射 subsurface 草案语义,均注明非等价)。
export const CATALOG_EXTENSION_MAP = Object.freeze({
  sky: ['KHR_materials_unlit'],
  grass: ['KHR_materials_sheen', 'KHR_materials_diffuse_transmission'],
  ice: ['KHR_materials_transmission', 'KHR_materials_volume', 'KHR_materials_ior', 'KHR_materials_specular'],
  snow: ['KHR_materials_sheen', 'KHR_materials_ior'],
  water: ['KHR_materials_transmission', 'KHR_materials_volume', 'KHR_materials_ior', 'KHR_materials_specular'],
  leaf: ['KHR_materials_clearcoat', 'KHR_materials_sheen', 'KHR_materials_transmission', 'KHR_materials_volume', 'KHR_materials_ior', 'KHR_materials_diffuse_transmission'],
  sand: [],
  mud: ['KHR_materials_clearcoat', 'KHR_materials_ior'],
  stone: [],
  wood: [],
  wall: [],
  brick: [],
  tile: [],
  concrete: [],
  asphalt: [],
  marble: ['KHR_materials_clearcoat'],
  metal: ['KHR_materials_anisotropy'],
  rust: [],
  glass: ['KHR_materials_transmission', 'KHR_materials_volume', 'KHR_materials_ior', 'KHR_materials_clearcoat', 'KHR_materials_specular'],
  plastic: ['KHR_materials_clearcoat'],
  rubber: [],
  ceramic: ['KHR_materials_clearcoat', 'KHR_materials_ior'],
  fabric: ['KHR_materials_sheen'],
  skin: ['KHR_materials_sheen', 'KHR_materials_volume', 'KHR_materials_ior', 'KHR_materials_specular'],
  hair: ['KHR_materials_sheen', 'KHR_materials_anisotropy'],
  fur: ['KHR_materials_sheen'],
  leather: ['KHR_materials_clearcoat', 'KHR_materials_sheen'],
  paper: ['KHR_materials_sheen'],
  feather: ['KHR_materials_sheen', 'KHR_materials_iridescence'],
  bone: ['KHR_materials_clearcoat', 'KHR_materials_sheen'],
  shell: ['KHR_materials_iridescence', 'KHR_materials_clearcoat', 'KHR_materials_ior', 'KHR_materials_specular'],
  wax: ['KHR_materials_volume', 'KHR_materials_ior', 'KHR_materials_clearcoat', 'KHR_materials_sheen'],
  gem: ['KHR_materials_transmission', 'KHR_materials_volume', 'KHR_materials_ior', 'KHR_materials_dispersion', 'KHR_materials_specular'],
  carbonFiber: ['KHR_materials_clearcoat', 'KHR_materials_anisotropy', 'KHR_materials_specular'],
  carPaint: ['KHR_materials_clearcoat', 'KHR_materials_specular'],
  eye: ['KHR_materials_clearcoat', 'KHR_materials_ior', 'KHR_materials_transmission', 'KHR_materials_volume', 'KHR_materials_specular'],
  teeth: ['KHR_materials_clearcoat', 'KHR_materials_transmission', 'KHR_materials_volume', 'KHR_materials_ior', 'KHR_materials_specular', 'KHR_materials_subsurface'],
  nail: ['KHR_materials_clearcoat', 'KHR_materials_transmission', 'KHR_materials_volume', 'KHR_materials_ior', 'KHR_materials_specular', 'KHR_materials_subsurface'],
  fruitSkin: ['KHR_materials_clearcoat', 'KHR_materials_sheen', 'KHR_materials_specular', 'KHR_materials_diffuse_transmission', 'KHR_materials_subsurface'],
  oilFilm: ['KHR_materials_iridescence', 'KHR_materials_ior', 'KHR_materials_specular'],
  soapBubble: ['KHR_materials_iridescence', 'KHR_materials_ior', 'KHR_materials_specular'],
  silk: ['KHR_materials_sheen', 'KHR_materials_anisotropy', 'KHR_materials_specular'],
  velvet: ['KHR_materials_sheen', 'KHR_materials_specular'],
  denim: ['KHR_materials_sheen', 'KHR_materials_specular'],
});
export function catalogExtensionCoverage() {
  const classes = Object.keys(CATALOG_EXTENSION_MAP);
  const perExtension = {};
  let withExtensions = 0;
  for (const exts of Object.values(CATALOG_EXTENSION_MAP)) {
    if (exts.length) withExtensions += 1;
    for (const e of exts) perExtension[e] = (perExtension[e] || 0) + 1;
  }
  return { classCount: classes.length, withExtensions, bareCore: classes.length - withExtensions, perExtension };
}
