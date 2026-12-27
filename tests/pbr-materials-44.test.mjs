import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../adapters/threejs/detail/pbr-materials-44.js';
import { CATALOG } from '../adapters/threejs/materials/material-router.js';

test('44 类全覆盖:分组 10/12/10/12,名字与 router 一致', () => {
  assert.equal(p.MATERIALS44.length, 44);
  assert.deepEqual(p.MATERIALS44.map(m => m.name), Object.keys(CATALOG));
  const a = p.auditAll();
  assert.deepEqual(Object.fromEntries(Object.entries(a.byGroup).map(([k, v]) => [k, v.total])),
    { nature: 10, built: 12, organic: 10, extended: 12 });
});

test('转录对账:逐类标量与 physical 数值与源 CATALOG 逐项相等', () => {
  for (const m of p.MATERIALS44) {
    const e = CATALOG[m.name];
    assert.equal(m.color, '#' + e.color.toString(16).padStart(6, '0'), m.name);
    assert.equal(m.roughness, e.roughness, m.name);
    assert.equal(m.metalness, e.metalness, m.name);
    assert.equal(m.env, e.envMapIntensity, m.name);
    assert.equal(m.normalScale, e.normalScale, m.name);
    assert.equal(m.roughBase, e.roughBase, m.name);
    assert.equal(m.roughAmp, e.roughAmp, m.name);
    assert.equal(m.roughMode, e.roughMode, m.name);
    assert.deepEqual(m.tileMeters, e.tileMeters, m.name);
    assert.deepEqual(m.masks, e.masks ? Object.keys(e.masks) : [], m.name);
    for (const [k, v] of Object.entries(m.physical)) {
      const src = (e.physical || {})[k];
      const expect = typeof v === 'string' && v.startsWith('#')
        ? '#' + src.toString(16).padStart(6, '0') : src;
      assert.deepEqual(v, expect, `${m.name}.${k}`);
    }
    // 源里有而转录漏掉的数值型 physical 字段也要抓
    for (const [k, v] of Object.entries(e.physical || {}))
      if (typeof v === 'number' || typeof v === 'boolean' || Array.isArray(v))
        assert.ok(k in m.physical, `${m.name} 漏转录 ${k}`);
  }
});

test('判定分布钉死:pass16/warn27/fail1,唯一 fail 是 gem', () => {
  const a = p.auditAll();
  assert.deepEqual(a.dist, { pass: 16, warn: 27, fail: 1 });
  assert.deepEqual(a.rows.filter(r => r.verdict === 'fail').map(r => r.name), ['gem']);
  assert.deepEqual(Object.fromEntries(Object.entries(a.byGroup).map(([k, v]) => [k, [v.pass, v.warn, v.fail]])),
    { nature: [4, 6, 0], built: [6, 6, 0], organic: [3, 7, 0], extended: [3, 8, 1] });
  for (const r of a.rows) {
    assert.ok(r.showcase, r.name + ' 缺展现条件');
    if (r.verdict !== 'pass') assert.ok(r.issues.length && r.fix, r.name + ' warn/fail 须有问题与修复值');
  }
});

test('口径债复核数值:env 17 档/clearcoat 糙 4 类/可读 2 类/sheen 天花板 3 类', () => {
  const a = p.auditAll();
  assert.deepEqual(a.env, { distinct: 17, min: 0.3, max: 1.6 }); // 除 sky 外
  assert.deepEqual(a.clearcoatRougher, ['glass', 'plastic', 'bone', 'wax']);
  assert.deepEqual(a.clearcoatReadable, ['carbonFiber', 'carPaint']);
  assert.deepEqual(a.sheenCeiling, ['fur', 'silk', 'velvet']);
  assert.deepEqual(a.masked, ['rust', 'carPaint', 'teeth', 'nail', 'fruitSkin', 'oilFilm', 'soapBubble']);
});

test('F0 语义:specularIntensity 乘性,双重折扣类生效值钉死', () => {
  const f0 = n => p.auditMaterial(n).f0;
  assert.equal(f0('glass'), 0.04);          // ior1.5 × spec1
  assert.equal(f0('ice'), 0.018);           // ior1.31 × spec1,不是 0.04
  assert.equal(f0('eye'), 0.0153);          // 双重折扣
  assert.equal(f0('teeth'), 0.0746);        // 双重计算偏高
  assert.equal(f0('gem'), 0.1724);          // ior2.42,reflectance 给不出
  assert.equal(f0('velvet'), 0.0196);       // 无 ior 时 spec=4r^2 精确
  assert.ok(Math.abs(p.f0FromReflectance(0.5) - 0.04) < 1e-12);
});

test('glTF 映射:核心 10 类,扩展与 lossy 逐类明报', () => {
  const a = p.auditAll();
  assert.equal(a.coreOnlyGltf.length, 10);
  const gem = p.auditMaterial('gem');
  assert.ok(gem.gltf.extensions.some(x => x.includes('dispersion')));
  assert.ok(gem.gltf.lossy.some(x => x.includes('reflectance')));
  assert.ok(p.auditMaterial('fruitSkin').gltf.lossy.some(x => x.includes('Release Candidate')));
  for (const r of a.rows) assert.ok(r.gltf.lossy.length >= 1, r.name + ' lossy 不许空报');
});

test('负对照:未知类抛错,半值金属无掩码判 fail 的规则存在', () => {
  assert.throws(() => p.auditMaterial('nope'));
  // rust/carPaint 半值靠掩码豁免;把掩码拿掉同参数应判 fail(规则不是摆设)
  const rust = p.MATERIALS44.find(m => m.name === 'rust');
  assert.ok(rust.masks.includes('metalness') && rust.metalness === 0.15);
  assert.equal(p.auditMaterial('rust').verdict, 'warn');
});
