// detail/gltf-material-extensions 单测:默认值钉死/取值域/换算恒等/负对照
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EXTENSION_REGISTRY, CHANNEL_PACKING, channelPackingAudit,
  auditMaterialExtensions, auditExtensionsUsed,
  iorToF0, f0ToIor, dielectricF0, specularFactorForF0,
  f0FromReflectance, reflectanceFromF0,
  volumeAttenuation, attenuationCurve, transmissionComboAudit,
  dispersionFromAbbe, abbeFromDispersion, dispersionIorAtWavelength,
  diffuseTransmissionSplit, anisotropyDecode,
  iridescenceThickness, emissiveRadiance,
  variantsAudit, selectVariantMaterial,
  textureTransformMatrix, applyTextureTransform, auditTextureTransform,
  specGlossToMetalRough, CATALOG_EXTENSION_MAP, catalogExtensionCoverage,
} from '../adapters/threejs/detail/gltf-material-extensions.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

test('注册表分母:16 个扩展,状态逐个钉死', () => {
  const names = Object.keys(EXTENSION_REGISTRY);
  assert.equal(names.length, 16);
  const byStatus = {};
  for (const r of Object.values(EXTENSION_REGISTRY)) byStatus[r.status] = (byStatus[r.status] || 0) + 1;
  assert.deepEqual(byStatus, {
    ratified: 13, 'release-candidate': 1, 'initial-draft': 1, archived: 1,
  });
  assert.equal(EXTENSION_REGISTRY.KHR_materials_diffuse_transmission.status, 'release-candidate');
  assert.equal(EXTENSION_REGISTRY.KHR_materials_subsurface.status, 'initial-draft');
  assert.equal(EXTENSION_REGISTRY.KHR_materials_pbrSpecularGlossiness.status, 'archived');
  assert.equal(EXTENSION_REGISTRY.KHR_materials_variants.host, 'root+primitive');
  assert.equal(EXTENSION_REGISTRY.KHR_texture_transform.host, 'textureInfo');
});

test('默认值补全:空扩展对象补出规范默认值', () => {
  const r = auditMaterialExtensions({
    KHR_materials_ior: {},
    KHR_materials_clearcoat: {},
    KHR_materials_volume: {},
    KHR_materials_specular: {},
    KHR_materials_sheen: {},
    KHR_materials_iridescence: {},
    KHR_materials_anisotropy: {},
    KHR_materials_dispersion: {},
    KHR_materials_emissive_strength: {},
    KHR_materials_transmission: {},
  });
  assert.equal(r.pass, true, r.issues.join(';'));
  assert.equal(r.resolved.KHR_materials_ior.ior, 1.5);
  assert.equal(r.resolved.KHR_materials_clearcoat.clearcoatFactor, 0);
  assert.equal(r.resolved.KHR_materials_clearcoat.clearcoatRoughnessFactor, 0);
  assert.equal(r.resolved.KHR_materials_volume.thicknessFactor, 0);
  assert.equal(r.resolved.KHR_materials_volume.attenuationDistance, Infinity);
  assert.deepEqual(r.resolved.KHR_materials_volume.attenuationColor, [1, 1, 1]);
  assert.equal(r.resolved.KHR_materials_specular.specularFactor, 1);
  assert.deepEqual(r.resolved.KHR_materials_sheen.sheenColorFactor, [0, 0, 0]);
  assert.equal(r.resolved.KHR_materials_iridescence.iridescenceIor, 1.3);
  assert.equal(r.resolved.KHR_materials_iridescence.iridescenceThicknessMinimum, 100);
  assert.equal(r.resolved.KHR_materials_iridescence.iridescenceThicknessMaximum, 400);
  assert.equal(r.resolved.KHR_materials_anisotropy.anisotropyStrength, 0);
  assert.equal(r.resolved.KHR_materials_dispersion.dispersion, 0);
  assert.equal(r.resolved.KHR_materials_emissive_strength.emissiveStrength, 1);
  assert.equal(r.resolved.KHR_materials_transmission.transmissionFactor, 0);
});

test('取值域负对照:越域/未知扩展/未知参数全部 fail-closed 明报', () => {
  const cases = [
    [{ KHR_materials_clearcoat: { clearcoatFactor: 1.5 } }, 'above 1'],
    [{ KHR_materials_transmission: { transmissionFactor: -0.1 } }, 'below'],
    [{ KHR_materials_ior: { ior: 0.5 } }, 'invalid'],
    [{ KHR_materials_volume: { attenuationDistance: 0 } }, 'below'],
    [{ KHR_materials_volume: { attenuationColor: [1, 1, 2] } }, 'outside'],
    [{ KHR_materials_specular: { specularFactor: 1.4 } }, 'above 1'],
    [{ KHR_materials_iridescence: { iridescenceThicknessMinimum: 500 } }, 'inverted'],
    [{ KHR_materials_clearcoat: { bogusParam: 1 } }, 'unknown parameter'],
    [{ KHR_materials_mystery: {} }, 'unknown extension'],
    [{ KHR_materials_variants: {} }, 'belongs on root+primitive'],
    [{ KHR_texture_transform: {} }, 'belongs on textureInfo'],
    [{ KHR_materials_unlit: {}, KHR_materials_clearcoat: { clearcoatFactor: 1 } }, 'unlit'],
    [{ KHR_materials_pbrSpecularGlossiness: {}, KHR_materials_specular: {} }, 'must not combine'],
    [{ KHR_materials_subsurface: {} }, 'initial-draft'],
    [{ KHR_materials_retroreflection: {} }, 'out of scope'],
  ];
  for (const [ext, needle] of cases) {
    const r = auditMaterialExtensions(ext);
    assert.equal(r.pass, false, JSON.stringify(ext));
    assert.ok(r.issues.some(i => i.includes(needle)), `${needle} not in ${r.issues}`);
  }
  assert.deepEqual(auditMaterialExtensions({ KHR_materials_mystery: {} }).unknown,
    ['KHR_materials_mystery']);
});

test('通道打包表钉死 + 读错通道负对照', () => {
  assert.equal(CHANNEL_PACKING.clearcoatTexture.channel, 'R');
  assert.equal(CHANNEL_PACKING.clearcoatRoughnessTexture.channel, 'G');
  assert.equal(CHANNEL_PACKING.thicknessTexture.channel, 'G');
  assert.equal(CHANNEL_PACKING.transmissionTexture.channel, 'R');
  assert.equal(CHANNEL_PACKING.specularTexture.channel, 'A');
  assert.equal(CHANNEL_PACKING.specularColorTexture.channel, 'RGB');
  assert.equal(CHANNEL_PACKING.sheenRoughnessTexture.channel, 'A');
  assert.equal(CHANNEL_PACKING.iridescenceTexture.channel, 'R');
  assert.equal(CHANNEL_PACKING.iridescenceThicknessTexture.channel, 'G');
  assert.equal(CHANNEL_PACKING.anisotropyTexture.channel, 'RG=direction,B=strength');
  assert.equal(CHANNEL_PACKING.diffuseTransmissionTexture.channel, 'A');
  assert.equal(channelPackingAudit({ thicknessTexture: 'G', specularTexture: 'A' }).pass, true);
  const bad = channelPackingAudit({ thicknessTexture: 'R', sheenRoughnessTexture: 'RGB' });
  assert.equal(bad.pass, false);
  assert.equal(bad.issues.length, 2);
  assert.equal(channelPackingAudit({ nopeTexture: 'R' }).pass, false);
});

test('ior<->f0 解析值与往返恒等', () => {
  assert.ok(near(iorToF0(1.5), 0.04, 1e-12));
  assert.ok(near(iorToF0(1.0), 0, 1e-12));
  assert.ok(near(iorToF0(1.33), 0.020059, 1e-6));
  assert.ok(near(iorToF0(2.42), 0.172395, 1e-6));
  assert.equal(iorToF0(0), 1);
  assert.throws(() => iorToF0(0.5), RangeError);
  for (const ior of [1.33, 1.5, 1.76, 2.42]) {
    assert.ok(near(f0ToIor(iorToF0(ior)), ior, 1e-9));
  }
  assert.throws(() => f0ToIor(1), RangeError);
});

test('specular 口径:f0=min(iorF0*color,1)*factor,f90=factor', () => {
  const d = dielectricF0({});
  assert.ok(d.f0.every(c => near(c, 0.04, 1e-12)));
  assert.equal(d.f90, 1);
  const half = dielectricF0({ specularFactor: 0.5 });
  assert.ok(half.f0.every(c => near(c, 0.02, 1e-12)));
  assert.equal(half.f90, 0.5);
  const off = dielectricF0({ specularFactor: 0 });
  assert.deepEqual(off.f0, [0, 0, 0]);
  assert.equal(off.f90, 0);
  const clamped = dielectricF0({ ior: 0, specularColor: [2, 0.5, 0.5] });
  assert.deepEqual(clamped.f0, [1, 0.5, 0.5]);
  assert.ok(near(specularFactorForF0(0.04, 1.5), 1, 1e-12));
  assert.ok(specularFactorForF0(0.16, 1.5) > 1);
  assert.equal(specularFactorForF0(0.1, 1.0), Infinity);
});

test('Filament reflectance 桥:0.5<->f0 0.04<->ior 1.5 三口径一致', () => {
  assert.ok(near(f0FromReflectance(0.5), 0.04, 1e-12));
  assert.ok(near(reflectanceFromF0(0.04), 0.5, 1e-12));
  assert.ok(near(f0ToIor(f0FromReflectance(0.5)), 1.5, 1e-9));
});

test('volume attenuation:Beer-Lambert 恒等与边界', () => {
  const at = volumeAttenuation({ attenuationColor: [0.5, 0.25, 1], attenuationDistance: 2, thickness: 2 });
  assert.ok(near(at.transmittance[0], 0.5, 1e-12));
  assert.ok(near(at.transmittance[1], 0.25, 1e-12));
  assert.equal(at.transmittance[2], 1);
  const dbl = volumeAttenuation({ attenuationColor: [0.5, 0.5, 0.5], attenuationDistance: 1, thickness: 2 });
  assert.ok(near(dbl.transmittance[0], 0.25, 1e-12));
  const none = volumeAttenuation({ attenuationColor: [0.1, 0.1, 0.1], attenuationDistance: Infinity, thickness: 10 });
  assert.deepEqual(none.transmittance, [1, 1, 1]);
  const zero = volumeAttenuation({ attenuationColor: [0, 0.5, 1], attenuationDistance: 1, thickness: 0.1 });
  assert.equal(zero.transmittance[0], 0);
  const curve = attenuationCurve({
    attenuationColor: [0.8, 0.9, 0.95], attenuationDistance: 1, distances: [0, 1, 2, 4],
  });
  assert.deepEqual(curve[0].transmittance, [1, 1, 1]);
  for (let i = 1; i < curve.length; i++) {
    assert.ok(curve[i].transmittance[0] < curve[i - 1].transmittance[0]);
  }
  assert.throws(() => volumeAttenuation({ attenuationDistance: 0 }), RangeError);
  assert.throws(() => volumeAttenuation({ thickness: -1 }), RangeError);
});

test('transmission 组合合法性负对照', () => {
  assert.equal(transmissionComboAudit({
    transmissionFactor: 1, thicknessFactor: 0.4, ior: 1.5,
  }).pass, true);
  const dormant = transmissionComboAudit({ thicknessFactor: 1.2, transmissionFactor: 0 });
  assert.equal(dormant.pass, false);
  assert.ok(dormant.issues[0].includes('nothing to attenuate'));
  assert.equal(transmissionComboAudit({ dispersion: 0.36 }).pass, false);
  assert.equal(transmissionComboAudit({ transmissionFactor: 1, metallicFactor: 1 }).pass, false);
  assert.equal(transmissionComboAudit({ transmissionFactor: 1, alphaMode: 'BLEND' }).pass, false);
  const thin = transmissionComboAudit({ transmissionFactor: 1, dispersion: 0.36, thicknessFactor: 0 });
  assert.equal(thin.pass, true);
  assert.ok(thin.notes.some(n => n.includes('thin-walled')));
});

test('dispersion:20/Abbe 换算与波长 ior 排序', () => {
  assert.ok(near(dispersionFromAbbe(55), 0.363636, 1e-6));
  assert.ok(near(abbeFromDispersion(0.36), 55.5556, 1e-3));
  assert.equal(abbeFromDispersion(0), Infinity);
  const blue = dispersionIorAtWavelength({ ior: 2.42, dispersion: 0.36, wavelengthNm: 486.13 });
  const mid = dispersionIorAtWavelength({ ior: 2.42, dispersion: 0.36, wavelengthNm: 587.56 });
  const red = dispersionIorAtWavelength({ ior: 2.42, dispersion: 0.36, wavelengthNm: 656.27 });
  assert.ok(blue > mid && mid > red, `${blue} ${mid} ${red}`);
  assert.ok(near(mid, 2.42, 1e-3));
  assert.equal(dispersionIorAtWavelength({ ior: 1.5, dispersion: 0, wavelengthNm: 486 }), 1.5);
});

test('diffuse transmission 分账守恒', () => {
  const s = diffuseTransmissionSplit({ factor: 0.35, color: [1, 0.5, 0.25] });
  assert.ok(near(s.frontDiffuseShare, 0.65, 1e-12));
  assert.ok(near(s.backDiffuseShare[0], 0.35, 1e-12));
  assert.ok(near(s.frontDiffuseShare + s.backDiffuseShare[0], 1, 1e-12));
  assert.throws(() => diffuseTransmissionSplit({ factor: 1.2 }), RangeError);
});

test('anisotropy 解码:方向/强度/退化/旋转', () => {
  const east = anisotropyDecode({ texel: [1, 0.5, 0.8], strength: 0.5 });
  assert.ok(near(east.direction[0], 1, 1e-9) && near(east.direction[1], 0, 1e-9));
  assert.ok(near(east.strength, 0.4, 1e-12));
  const rot = anisotropyDecode({ strength: 1, rotation: Math.PI / 2 });
  assert.ok(near(rot.direction[0], 0, 1e-9) && near(rot.direction[1], 1, 1e-9));
  const deg = anisotropyDecode({ texel: [0.5, 0.5, 1], strength: 1 });
  assert.equal(deg.degenerate, true);
  assert.equal(deg.strength, 0);
});

test('iridescence 膜厚 lerp 与 emissive 强度', () => {
  assert.equal(iridescenceThickness({}), 400);
  assert.equal(iridescenceThickness({ texelG: 0 }), 100);
  assert.equal(iridescenceThickness({ minimum: 100, maximum: 800, texelG: 0.5 }), 450);
  assert.deepEqual(emissiveRadiance({ emissiveFactor: [1, 0.5, 0], emissiveStrength: 8 }), [8, 4, 0]);
});

test('variants 审计与选择回退', () => {
  const prim = { material: 0, mappings: [{ material: 1, variants: [0] }, { material: 2, variants: [1, 2] }] };
  assert.equal(variantsAudit({
    variants: [{ name: 'a' }, { name: 'b' }, { name: 'c' }],
    primitives: [prim], materialCount: 3,
  }).pass, true);
  assert.equal(selectVariantMaterial(prim, 0), 1);
  assert.equal(selectVariantMaterial(prim, 2), 2);
  assert.equal(selectVariantMaterial(prim, null), 0);
  assert.equal(selectVariantMaterial({ material: 5, mappings: [] }, 0), 5);
  const dup = variantsAudit({
    variants: [{ name: 'a' }],
    primitives: [{ material: 0, mappings: [{ material: 1, variants: [0] }, { material: 2, variants: [0] }] }],
    materialCount: 3,
  });
  assert.equal(dup.pass, false);
  assert.ok(dup.issues.some(i => i.includes('more than once')));
  const oob = variantsAudit({
    variants: [{ name: 'a' }],
    primitives: [{ material: 0, mappings: [{ material: 9, variants: [3] }] }],
    materialCount: 3,
  });
  assert.equal(oob.pass, false);
  assert.equal(oob.issues.length, 2);
});

test('textureTransform 矩阵:恒等/缩放平移/旋转绕原点/texCoord 覆盖', () => {
  assert.deepEqual(textureTransformMatrix({}), [[1, 0, 0], [0, 1, 0]]);
  const st = applyTextureTransform([0.5, 0.5], { offset: [0.25, 0], scale: [2, 1] });
  assert.deepEqual(st.uv, [1.25, 0.5]);
  const rot = applyTextureTransform([1, 0], { rotation: Math.PI / 2 });
  assert.ok(near(rot.uv[0], 0, 1e-9) && near(rot.uv[1], -1, 1e-9));
  const tc = applyTextureTransform([0, 0], { texCoord: 1 }, 0);
  assert.equal(tc.texCoord, 1);
  assert.equal(applyTextureTransform([0, 0], {}, 2).texCoord, 2);
  assert.equal(auditTextureTransform({ scale: [0, 1] }).pass, false);
  assert.equal(auditTextureTransform({ texCoord: -1 }).pass, false);
  assert.equal(auditTextureTransform({ bogus: 1 }).pass, false);
  assert.equal(auditTextureTransform({ offset: [0, 1], rotation: 1.57, scale: [0.5, 0.5] }).pass, true);
});

test('extensionsUsed 对账负对照', () => {
  assert.equal(auditExtensionsUsed({
    used: ['KHR_materials_clearcoat'], present: ['KHR_materials_clearcoat'],
  }).pass, true);
  assert.equal(auditExtensionsUsed({ used: [], required: ['KHR_materials_clearcoat'] }).pass, false);
  const req = auditExtensionsUsed({
    used: ['KHR_materials_clearcoat'], required: ['KHR_materials_clearcoat'],
  });
  assert.equal(req.pass, false);
  assert.ok(req.issues[0].includes('stay optional'));
  assert.equal(auditExtensionsUsed({ used: ['KHR_materials_mystery'] }).pass, false);
});

test('spec/gloss 转换:roughness=1-glossiness,lossy 明示', () => {
  const c = specGlossToMetalRough({ glossinessFactor: 0.8, specularFactor: [0.9, 0.8, 0.7] });
  assert.ok(near(c.roughnessFactor, 0.2, 1e-12));
  assert.equal(c.extensions.KHR_materials_ior.ior, 0);
  assert.deepEqual(c.extensions.KHR_materials_specular.specularColorFactor, [0.9, 0.8, 0.7]);
  assert.ok(c.lossy.length >= 2);
  const audit = auditMaterialExtensions(c.extensions);
  assert.ok(audit.issues.some(i => i.includes('compatibility mode')));
});

test('44 类映射分母与覆盖计数', () => {
  const cov = catalogExtensionCoverage();
  assert.equal(cov.classCount, 44);
  assert.equal(Object.keys(CATALOG_EXTENSION_MAP).length, 44);
  assert.equal(cov.withExtensions + cov.bareCore, 44);
  assert.ok(cov.withExtensions >= 30, `withExtensions=${cov.withExtensions}`);
  for (const exts of Object.values(CATALOG_EXTENSION_MAP)) {
    for (const e of exts) assert.ok(e in EXTENSION_REGISTRY, `unregistered ${e}`);
  }
  assert.ok(CATALOG_EXTENSION_MAP.gem.includes('KHR_materials_dispersion'));
  assert.ok(CATALOG_EXTENSION_MAP.glass.includes('KHR_materials_volume'));
  assert.deepEqual(CATALOG_EXTENSION_MAP.sand, []);
});
