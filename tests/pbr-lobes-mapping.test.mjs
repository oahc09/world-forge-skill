// detail/pbr-lobes-mapping 单测:瓣/通道钉死、映射往返、lossy 清单、负对照、能量签名
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LOBES, LOBE_IDS, TEXTURE_CHANNELS, srgbToLinear, linearToSrgb,
  srgbRgbToLinear, linearRgbToSrgb, packORM, unpackORM, auditTextureChannels,
  gltfAnisotropicAlphas, openPBRAnisotropicAlphas, filamentAnisotropicAlphas,
  alphaRatioToFilament, alphaRatioToOpenPBR, alphaRatioToGltfStrength,
  gltfDielectricF0, mapGltfMaterial, mapThreeToGltf, whiteFurnaceAudit,
  lobeEnergySignatures,
} from '../adapters/threejs/detail/pbr-lobes-mapping.js';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) < eps, `${msg}: ${a} vs ${b}`);

test('瓣全集 18 个钉死,每瓣七件齐全', () => {
  assert.deepEqual([...LOBE_IDS], ['lambert', 'eon', 'ggx', 'multiscatter', 'metal-f82',
    'clearcoat', 'sheen', 'anisotropy', 'iridescence', 'transmission', 'volume',
    'diffuse-transmission', 'sss', 'specular', 'emissive', 'occlusion', 'normal',
    'second-roughness']);
  for (const l of LOBES)
    for (const k of ['principle', 'formula', 'sweet', 'energy', 'failure', 'gltf', 'filament', 'openpbr', 'three', 'lossy'])
      assert.ok(typeof l[k] === 'string' && l[k].length >= 1, `${l.id}.${k} 缺失`);
});

test('sRGB↔linear 分段传递函数:锚点与往返恒等', () => {
  near(srgbToLinear(0), 0, 1e-12, 'black');
  near(srgbToLinear(1), 1, 1e-12, 'white');
  near(srgbToLinear(0.5), 0.21404114, 1e-6, 'mid grey(数据贴图误标 sRGB 的代价)');
  near(srgbToLinear(0.04045), 0.04045 / 12.92, 1e-9, '分段点');
  for (const c of [0.01, 0.1, 0.35, 0.5, 0.8, 0.99])
    near(linearToSrgb(srgbToLinear(c)), c, 1e-9, `roundtrip ${c}`);
  const rgb = [0.2, 0.5, 0.9];
  linearRgbToSrgb(srgbRgbToLinear(rgb)).forEach((c, i) => near(c, rgb[i], 1e-9, `rgb[${i}]`));
  assert.throws(() => srgbToLinear(NaN), TypeError);
});

test('通道全表 19 槽钉死 + ORM 往返 + 审计负对照', () => {
  assert.equal(TEXTURE_CHANNELS.length, 19);
  const bySlot = Object.fromEntries(TEXTURE_CHANNELS.map(s => [s.slot, s]));
  assert.equal(bySlot.metallicRoughnessTexture.channels, 'G=roughness,B=metallic');
  assert.equal(bySlot.occlusionTexture.channels, 'R');
  assert.equal(bySlot.baseColorTexture.colorspace, 'sRGB');
  assert.equal(bySlot.emissiveTexture.colorspace, 'sRGB');
  assert.equal(bySlot.sheenRoughnessTexture.channels, 'A');
  assert.equal(bySlot.specularTexture.channels, 'A');
  assert.equal(bySlot.thicknessTexture.channels, 'G');
  assert.equal(bySlot.iridescenceThicknessTexture.channels, 'G');
  // 只有颜色贴图 sRGB,其余恒 linear
  const srgbSlots = TEXTURE_CHANNELS.filter(s => s.colorspace === 'sRGB').map(s => s.slot).sort();
  assert.deepEqual(srgbSlots, ['baseColorTexture', 'diffuseTransmissionColorTexture',
    'emissiveTexture', 'sheenColorTexture', 'specularColorTexture']);
  assert.deepEqual(unpackORM(packORM({ occlusion: 0.3, roughness: 0.6, metallic: 1 })),
    { occlusion: 0.3, roughness: 0.6, metallic: 1 });
  assert.deepEqual(auditTextureChannels({
    baseColorTexture: { colorspace: 'sRGB' }, metallicRoughnessTexture: { colorspace: 'linear' },
  }), []);
  // 负对照:数据贴图标 sRGB / 颜色贴图标 linear / 未知槽 都必须报
  assert.equal(auditTextureChannels({ metallicRoughnessTexture: { colorspace: 'sRGB' } }).length, 1);
  assert.equal(auditTextureChannels({ normalTexture: { colorspace: 'sRGB' } }).length, 1);
  assert.equal(auditTextureChannels({ baseColorTexture: { colorspace: 'linear' } }).length, 1);
  assert.equal(auditTextureChannels({ madeUpTexture: { colorspace: 'linear' } }).length, 1);
});

test('glTF 电介质 F0 公式锚点(KHR specular+ior)', () => {
  near(gltfDielectricF0({ ior: 1.5 }).f0[0], 0.04, 1e-12, 'ior1.5→0.04');
  near(gltfDielectricF0({ ior: 1.33 }).f0[0], 0.02006, 1e-4, 'water');
  near(gltfDielectricF0({ ior: 1.5, specularFactor: 0 }).f0[0], 0, 1e-12, 'factor0 纯 diffuse');
  near(gltfDielectricF0({ ior: 1.5, specularFactor: 0.5 }).f90, 0.5, 1e-12, 'f90=factor');
  // specularColor>1 时乘积钳 1 再乘 factor(防造能)
  near(gltfDielectricF0({ ior: 1.5, specularFactor: 0.5, specularColorFactor: [100, 1, 1] }).f0[0], 0.5, 1e-12, 'clamp');
  near(gltfDielectricF0({ ior: 0, specularColorFactor: [0.2, 0.2, 0.2] }).f0[0], 0.2, 1e-12, 'ior0 兼容档');
});

test('anisotropy 三家 α 参数化:公式锚点与保比换算往返', () => {
  const g = gltfAnisotropicAlphas(0.5, 0.6); // α=0.25,αt=mix(.25,1,.36)=0.52
  near(g.alphaTangent, 0.52, 1e-12, 'gltf at'); near(g.alphaBitangent, 0.25, 1e-12, 'gltf ab');
  const o = openPBRAnisotropicAlphas(0.5, 0.5);
  near(o.alphaTangent ** 2 + o.alphaBitangent ** 2, 2 * 0.25 ** 2, 1e-12, 'openpbr 不变量 αt²+αb²=2α²');
  const f = filamentAnisotropicAlphas(0.5, 0.5);
  near(f.alphaTangent, 0.375, 1e-12, 'filament at'); near(f.alphaBitangent, 0.125, 1e-12, 'filament ab');
  // 保比:glTF ratio → filament/openpbr 强度 → 各自 α 比应回原 ratio
  const ratio = g.alphaTangent / g.alphaBitangent;
  const fa = filamentAnisotropicAlphas(0.5, alphaRatioToFilament(ratio));
  near(fa.alphaTangent / fa.alphaBitangent, ratio, 1e-9, 'filament 保比');
  const oa = openPBRAnisotropicAlphas(0.5, alphaRatioToOpenPBR(ratio));
  near(oa.alphaTangent / oa.alphaBitangent, ratio, 1e-9, 'openpbr 保比');
  near(alphaRatioToGltfStrength(0.5, ratio), 0.6, 1e-9, 'gltf 强度反解往返');
  // 负对照:三家同数值强度给不同 α 比(直抄必错的证据)
  const rG = gltfAnisotropicAlphas(0.5, 0.5), rO = openPBRAnisotropicAlphas(0.5, 0.5);
  near(rG.alphaTangent / rG.alphaBitangent, 1.75, 1e-12, 'gltf s=0.5 ratio');
  near(rO.alphaTangent / rO.alphaBitangent, 2, 1e-12, 'openpbr a=0.5 ratio');
  const rF = filamentAnisotropicAlphas(0.5, 0.5);
  near(rF.alphaTangent / rF.alphaBitangent, 3, 1e-12, 'filament a=0.5 ratio');
});

const GLTF_SAMPLE = {
  baseColorFactor: [0.8, 0.2, 0.1], metallicFactor: 0, roughnessFactor: 0.4,
  emissiveFactor: [0.1, 0, 0], emissiveStrength: 2, normalScale: 1.2, occlusionStrength: 0.8,
  ior: 1.5, specularFactor: 0.8, specularColorFactor: [1, 0.9, 0.8],
  clearcoatFactor: 1, clearcoatRoughnessFactor: 0.1,
  sheenColorFactor: [0.5, 0.1, 0.1], sheenRoughnessFactor: 0.5,
  anisotropyStrength: 0.6, anisotropyRotation: 0.5,
  iridescenceFactor: 0.5, iridescenceIor: 1.3,
  iridescenceThicknessMinimum: 120, iridescenceThicknessMaximum: 350,
  transmissionFactor: 0.2, thicknessFactor: 0.5,
  attenuationColor: [0.9, 0.6, 0.3], attenuationDistance: 2,
  dispersion: 0.36, diffuseTransmissionFactor: 0.4,
  diffuseTransmissionColorFactor: [0.2, 0.8, 0.2],
};

test('glTF→三家映射:关键字段与单位换算', () => {
  const { filament, openpbr, three } = mapGltfMaterial(GLTF_SAMPLE);
  assert.deepEqual(filament.baseColor, [0.8, 0.2, 0.1]);
  near(filament.perceptualRoughness, 0.4, 1e-12, 'filament rough');
  near(filament.specularColor[0], 0.032, 1e-9, 'filament f0=0.04*0.8');
  near(openpbr.thin_film_thickness, 0.35, 1e-12, 'nm→µm');
  near(openpbr.coat_ior, 1.5, 1e-12, 'coat ior 钉 1.5 保外观');
  near(openpbr.fuzz_weight, 0.5, 1e-12, 'fuzz weight=max sheen');
  near(openpbr.transmission_dispersion_abbe_number, 20 / 0.36, 1e-9, 'dispersion→Abbe');
  near(three.sheen, 0.5, 1e-12, 'three sheen 强度分解');
  assert.deepEqual(three.sheenColor, [1, 0.2, 0.2]);
  assert.deepEqual(three.iridescenceThicknessRange, [120, 350]);
  near(three.emissiveIntensity, 2, 1e-12, 'emissive strength');
  // roughness 下限钳制
  near(mapGltfMaterial({ roughnessFactor: 0.02 }).filament.perceptualRoughness, 0.089, 1e-12, 'filament rough 下限');
  // ior 钳制(钻石)
  near(mapGltfMaterial({ ior: 2.42 }).three.ior, 2.333, 1e-12, 'three ior 上限');
});

test('lossy 清单钉死:已知丢失逐项在场,severity 合法', () => {
  const { lossy } = mapGltfMaterial(GLTF_SAMPLE);
  const fields = lossy.map(l => `${l.field}->${l.target}:${l.severity}`);
  for (const must of [
    'anisotropyStrength->filament/openpbr:approx',
    'anisotropyRotation->filament:dropped',
    'specularFactor/specularColorFactor->openpbr:approx',
    'dispersion->three/filament:approx',
    'diffuseTransmissionFactor->three:dropped',
    'clearcoatFactor->openpbr:approx',
    'sheenColorFactor->openpbr:approx',
    'occlusionStrength->openpbr:dropped',
    'base_diffuse_roughness(EON)->gltf->all:dropped',
    'subsurface(SSS)->gltf->all:dropped',
  ]) assert.ok(fields.includes(must), `lossy 缺 ${must};现有 ${fields.join(' | ')}`);
  for (const l of lossy) {
    assert.ok(['exact', 'approx', 'dropped'].includes(l.severity));
    assert.ok(l.reason.length > 8, `${l.field} lossy 理由太短`);
  }
  // 负对照:未知字段 fail-closed,不静默吞
  assert.throws(() => mapGltfMaterial({ subsurfaceRadius: 1 }), TypeError);
  assert.throws(() => mapThreeToGltf({ secondRoughness: 0.9 }), TypeError);
});

test('glTF→Three→glTF 往返:可表字段恒等', () => {
  const { three } = mapGltfMaterial(GLTF_SAMPLE);
  const { gltf: back } = mapThreeToGltf(three);
  for (const k of ['metallicFactor', 'roughnessFactor', 'emissiveStrength', 'normalScale',
    'occlusionStrength', 'ior', 'specularFactor', 'clearcoatFactor', 'clearcoatRoughnessFactor',
    'sheenRoughnessFactor', 'anisotropyStrength', 'anisotropyRotation', 'iridescenceFactor',
    'iridescenceIor', 'iridescenceThicknessMinimum', 'iridescenceThicknessMaximum',
    'transmissionFactor', 'thicknessFactor', 'attenuationDistance', 'dispersion'])
    near(back[k], GLTF_SAMPLE[k], 1e-9, `roundtrip ${k}`);
  for (const k of ['baseColorFactor', 'emissiveFactor', 'specularColorFactor',
    'sheenColorFactor', 'attenuationColor'])
    back[k].forEach((c, i) => near(c, GLTF_SAMPLE[k][i], 1e-9, `roundtrip ${k}[${i}]`));
  // diffuseTransmission 进 Three 丢失:往返后不在场(已知丢失,lossy 已钉)
  assert.equal(back.diffuseTransmissionFactor, undefined);
  // Three 独有瓣反向丢失明示
  const rev = mapThreeToGltf({ diffuseRoughness: 0.8, retroreflectivity: 0.5 });
  assert.equal(rev.lossy.length, 2);
});

test('白炉判据:白电介质过、单次散射白粗糙金属丢能被抓(负对照)', () => {
  const diel = whiteFurnaceAudit({ baseColor: [1, 1, 1], perceptualRoughness: 0.5 }, { white: true });
  assert.ok(diel.pass, `white dielectric albedo=${diel.albedo}`);
  const metal = whiteFurnaceAudit({ baseColor: [1, 1, 1], metallic: 1, perceptualRoughness: 1 }, { white: true });
  assert.ok(!metal.pass && metal.under && !metal.over,
    `单次散射粗金属应 under(≈0.31,multiscatter 未开的账): ${metal.albedo}`);
});

test('逐瓣能量签名:18 瓣齐全,方向与量级钉死', () => {
  const rows = lobeEnergySignatures();
  assert.deepEqual(rows.map(r => r.lobe).sort(), [...LOBE_IDS].sort());
  const d = Object.fromEntries(rows.map(r => [r.lobe, r]));
  assert.ok(d.lambert.delta > 0.7, `lambert ${d.lambert.delta}`);
  assert.ok(d.eon.delta < -0.03 && d.eon.delta > -0.09, `eon 正面变暗 ${d.eon.delta}`);
  near(d.ggx.on, 1, 0.02, 'ggx 白金属白炉');
  assert.ok(d.multiscatter.off > 0.25 && d.multiscatter.off < 0.36, `ms off ${d.multiscatter.off}`);
  assert.ok(d.multiscatter.delta > 0.6, `ms delta ${d.multiscatter.delta}`);
  assert.ok(d['metal-f82'].delta < -0.05, `f82 凹陷 ${d['metal-f82'].delta}`);
  assert.ok(d.clearcoat.delta > 0.04, `clearcoat 掠射 ${d.clearcoat.delta}`);
  assert.ok(d.sheen.delta > 0.1, `sheen rim ${d.sheen.delta}`);
  assert.ok(Math.abs(d.anisotropy.delta) < 0.06, `aniso 形状瓣 ${d.anisotropy.delta}`);
  assert.ok(Math.abs(d.iridescence.delta) < 0.05, `iridescence 重分配 ${d.iridescence.delta}`);
  assert.ok(d.transmission.delta < -0.7, `transmission 拆份额 ${d.transmission.delta}`);
  near(d.volume.delta, -0.4667, 1e-3, 'volume 吸收');
  near(d['diffuse-transmission'].delta, 0.6, 1e-12, 'dt 份额');
  assert.ok(Math.abs(d.sss.delta) < 0.01, `wrap 总量守恒 ${d.sss.delta}`);
  assert.ok(d.specular.delta > 0.02 && d.specular.delta < 0.06, `specular ${d.specular.delta}`);
  near(d.emissive.delta, 1.7, 1e-12, 'emissive 源项');
  near(d.occlusion.delta, -0.48, 1e-12, 'ao 只扣间接');
  near(d.normal.delta, 0, 1e-12, 'normal 形状瓣');
  assert.ok(Math.abs(d['second-roughness'].delta) < 0.01, `second rough ${d['second-roughness'].delta}`);
  for (const r of rows) assert.ok(r.note.length > 8 && r.scenario.length > 8, `${r.lobe} 场景/注记`);
});
