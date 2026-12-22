// material-extended:44 类(32+扩展12)/新类场值域与平铺/路由/可见性/
// layeredWeathering 单调与优先级/translucencyTerm/SSS_PRESETS/
// makeMaterial 掩码图·physical 透传·背光注入(假 THREE,写法同 material-router.test)
import assert from 'node:assert';
import { CATALOG, CATEGORIES, TILE_METERS, matchMaterial, visibilityAudit, makeMaterial }
  from '../adapters/threejs/materials/material-router.js';
import { EXTENDED, SSS_PRESETS, layeredWeathering, weatherMaskFields, translucencyTerm }
  from '../adapters/threejs/materials/extended.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const NEW = ['gem', 'carbonFiber', 'carPaint', 'eye', 'teeth', 'nail',
  'fruitSkin', 'oilFilm', 'soapBubble', 'silk', 'velvet', 'denim'];

// ---- 44 类齐全,新类字段齐全,tintMode 逐类声明,tileMeters 接线 ----
ok(CATEGORIES.length === 44, '44 categories, got ' + CATEGORIES.length);
assert.deepStrictEqual(Object.keys(EXTENDED).sort(), [...NEW].sort()); n++;
for (const name of NEW) {
  const e = CATALOG[name];
  ok(e && e.group === 'extended', name + ' in catalog as extended');
  for (const f of ['zh', 'keywords', 'color', 'roughness', 'metalness',
    'envMapIntensity', 'normalScale', 'height', 'tint', 'roughBase',
    'roughAmp', 'roughMode', 'physical', 'note', 'tintMode', 'tileMeters'])
    ok(e[f] !== undefined, `${name}.${f} present`);
  ok(e.tintMode === EXTENDED[name].tintMode
    && ['absolute', 'multiply'].includes(e.tintMode), name + ' tintMode declared ' + e.tintMode);
  ok(e.tileMeters === TILE_METERS[name], name + ' tileMeters wired');
  // Filament perceptualRoughness 下限 0.089
  ok(e.roughness >= .089 && e.roughBase >= .089, name + ' roughness floor .089');
  ok(e.keywords.some(k => /[一-鿿]/.test(k)) && e.keywords.some(k => /^[a-z ]+$/.test(k)),
    name + ' keywords zh+en');
}

// ---- height/tint 值域 [0,1] 与平铺接缝连续(两向,两种子)----
{
  const N = 64;
  const dd = (p, q) => Array.isArray(p)
    ? Math.max(...p.map((v, j) => Math.abs(v - q[j]))) : Math.abs(p - q);
  for (const name of NEW) {
    const e = CATALOG[name];
    for (const seed of [0, 3]) {
      let mn = 9, mx = -9, seam = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const h = e.height(x / N, y / N, seed), t = e.tint(x / N, y / N, seed);
        mn = Math.min(mn, h, ...t); mx = Math.max(mx, h, ...t);
      }
      for (let i = 0; i < N; i++) seam = Math.max(seam,
        dd(e.height(0, i / N, seed), e.height(1, i / N, seed)),
        dd(e.height(i / N, 0, seed), e.height(i / N, 1, seed)),
        dd(e.tint(0, i / N, seed), e.tint(1, i / N, seed)),
        dd(e.tint(i / N, 0, seed), e.tint(i / N, 1, seed)));
      ok(mn >= 0 && mx <= 1, `${name} seed${seed} range [${mn.toFixed(3)},${mx.toFixed(3)}]`);
      ok(seam < 1e-9, `${name} seed${seed} tileable seam=${seam}`);
    }
    // masks 场同样值域/平铺
    for (const [field, fn] of Object.entries(e.masks || {})) {
      let mn = 9, mx = -9, seam = 0;
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        const v = fn(x / 32, y / 32, 0); mn = Math.min(mn, v); mx = Math.max(mx, v);
      }
      for (let i = 0; i < 32; i++) seam = Math.max(seam,
        Math.abs(fn(0, i / 32, 0) - fn(1, i / 32, 0)),
        Math.abs(fn(i / 32, 0, 0) - fn(i / 32, 1, 0)));
      ok(mn >= 0 && mx <= 1 && seam < 1e-9, `${name}.masks.${field} range/seam`);
    }
  }
}

// ---- 路由:中英关键词命中新类 + 旧类不被抢 ----
for (const [text, want] of [
  ['宝石', 'gem'], ['钻石戒指', 'gem'], ['diamond', 'gem'],
  ['碳纤维', 'carbonFiber'], ['carbon fiber panel', 'carbonFiber'],
  ['车漆', 'carPaint'], ['金属漆车身', 'carPaint'], ['car paint', 'carPaint'],
  ['眼睛', 'eye'], ['眼球', 'eye'], ['eye', 'eye'],
  ['牙齿', 'teeth'], ['teeth', 'teeth'],
  ['指甲', 'nail'], ['nail', 'nail'],
  ['果皮', 'fruitSkin'], ['苹果', 'fruitSkin'], ['apple', 'fruitSkin'],
  ['油膜', 'oilFilm'], ['oil slick', 'oilFilm'],
  ['肥皂泡', 'soapBubble'], ['泡泡', 'soapBubble'], ['soap bubble', 'soapBubble'],
  ['丝绸', 'silk'], ['绸缎', 'silk'], ['silk', 'silk'],
  ['天鹅绒', 'velvet'], ['velvet', 'velvet'],
  ['牛仔裤', 'denim'], ['denim', 'denim'],
  // 冲突回归:长词/原类优先
  ['象牙', 'bone'], ['柏油路面', 'asphalt'], ['绒毛', 'fur'], ['冰山', 'ice'],
]) ok(matchMaterial(text) === want, `route ${text} -> ${matchMaterial(text)} want ${want}`);

// ---- 可见性:新类 ok,光滑设计类如实豁免 ----
for (const name of NEW) {
  const r = visibilityAudit(name);
  ok(r.ok, `${name} visible hStd=${r.hStd} tintStd=${r.tintStd} smooth=${r.smoothByDesign}`);
}
for (const name of ['eye', 'teeth', 'nail', 'oilFilm', 'soapBubble'])
  ok(visibilityAudit(name).smoothByDesign === true, name + ' smooth exempt declared');
ok(visibilityAudit().length === 44, 'audit 44 rows');

// ---- layeredWeathering:四驱动单调性/优先级/upFacing 门控 ----
{
  const base = { colorScale: [.55, .55, .55], roughness: .3, metalness: 1, clearcoat: .2, normalScale: 1 };
  const ladder = (key, extra = {}) => [0, .25, .5, .75, 1]
    .map(v => layeredWeathering(base, { ...extra, [key]: v }));
  const mono = (rows, get, dir, msg) => ok(rows.every((r, i) =>
    i === 0 || (dir > 0 ? get(r) >= get(rows[i - 1]) : get(r) <= get(rows[i - 1]))), msg);
  // 湿润:降粗糙+升 clearcoat+压暗
  const wet = ladder('wet');
  mono(wet, r => r.roughness, -1, 'wet roughness down');
  mono(wet, r => r.clearcoat, 1, 'wet clearcoat up');
  mono(wet, r => r.colorScale[0], -1, 'wet darkens');
  ok(wet[4].roughness >= .089, 'wet roughness floor .089');
  // 氧化:降 metalness+升粗糙
  const ox = ladder('oxidation');
  mono(ox, r => r.metalness, -1, 'oxidation metalness down');
  mono(ox, r => r.roughness, 1, 'oxidation roughness up');
  ok(ox[4].metalness < .1, 'full oxidation near non-metal ' + ox[4].metalness);
  // 积尘:升粗糙+压 clearcoat/metalness
  const dust = ladder('dust');
  mono(dust, r => r.roughness, 1, 'dust roughness up');
  mono(dust, r => r.clearcoat, -1, 'dust clearcoat down');
  mono(dust, r => r.metalness, -1, 'dust metalness down');
  // 积雪:朝上面近白+去金属;upFacing=0 完全门控
  const snow = ladder('snow', { upFacing: 1 });
  mono(snow, r => r.colorScale[0], 1, 'snow brightens');
  mono(snow, r => r.metalness, -1, 'snow metalness down');
  const snowSide = layeredWeathering(base, { snow: 1, upFacing: 0 });
  ok(snowSide.masks.snow === 0 && snowSide.metalness === 1
    && snowSide.roughness === base.roughness, 'snow gated by upFacing=0');
  ok(layeredWeathering(base, { snow: 1 }).masks.snow === 1, 'snow upFacing default 1');
  // 优先级:雪盖湿(粗糙回升、clearcoat 被盖)、尘盖湿、氧化在湿之下仍降金属
  const wetOnly = layeredWeathering(base, { wet: 1 });
  const wetSnow = layeredWeathering(base, { wet: 1, snow: 1, upFacing: 1 });
  ok(wetSnow.roughness > wetOnly.roughness && wetSnow.clearcoat < wetOnly.clearcoat,
    'snow over wet priority');
  const wetDust = layeredWeathering(base, { wet: 1, dust: 1 });
  ok(wetDust.roughness > wetOnly.roughness && wetDust.clearcoat < wetOnly.clearcoat,
    'dust over wet priority');
  ok(layeredWeathering(base, { oxidation: 1, wet: 1 }).metalness < .1,
    'oxidation under wet still kills metalness');
  // 参数账:masks 有效权重 + 缺省 base
  const full = layeredWeathering({}, { dust: .5, snow: .8, wet: .3, oxidation: .2, upFacing: .5 });
  assert.deepStrictEqual(full.masks, { dust: .5, snow: .4, wet: .3, oxidation: .2 }); n++;
  ok(full.colorScale.length === 3 && full.roughness >= .089, 'weathering defaults sane');
  assert.throws(() => layeredWeathering(base, { wet: NaN })); n++;
}

// ---- weatherMaskFields:四场值域/平铺/确定性 ----
{
  const fields = weatherMaskFields(2);
  assert.deepStrictEqual(Object.keys(fields).sort(),
    ['dust', 'oxidation', 'snow', 'wet']); n++;
  for (const [k, fn] of Object.entries(fields)) {
    let mn = 9, mx = -9, seam = 0;
    for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
      const v = fn(x / 48, y / 48); mn = Math.min(mn, v); mx = Math.max(mx, v);
    }
    for (let i = 0; i < 48; i++) seam = Math.max(seam,
      Math.abs(fn(0, i / 48) - fn(1, i / 48)), Math.abs(fn(i / 48, 0) - fn(i / 48, 1)));
    ok(mn >= 0 && mx <= 1 && seam < 1e-9, `weatherMask ${k} range/seam`);
    ok(fn(.3, .7) === fn(.3, .7), `weatherMask ${k} deterministic`);
  }
}

// ---- translucencyTerm:背光>顺光,厚度衰减,零量为零,颜色通道 ----
{
  const back = translucencyTerm({ NoL: -1, VoL: -1, thickness: .03, translucency: .5 });
  const front = translucencyTerm({ NoL: 1, VoL: 1, thickness: .03, translucency: .5 });
  const side = translucencyTerm({ NoL: 0, VoL: 0, thickness: .03, translucency: .5 });
  ok(back[0] > side[0] && side[0] > front[0], `backlight>side>front ${back[0]} ${side[0]} ${front[0]}`);
  const thin = translucencyTerm({ NoL: -1, VoL: -1, thickness: .005, translucency: .5 });
  const thick = translucencyTerm({ NoL: -1, VoL: -1, thickness: .1, translucency: .5 });
  ok(thin[0] > back[0] && back[0] > thick[0], 'thickness attenuation monotonic');
  assert.deepStrictEqual(
    translucencyTerm({ NoL: -1, VoL: -1, thickness: 0, translucency: 0 }), [0, 0, 0]); n++;
  const green = translucencyTerm({ NoL: -1, VoL: -1, thickness: .03,
    translucency: { amount: .5 }, color: 0x7fb84a });
  ok(green[1] > green[0] && green[0] > green[2], 'translucency color channels (leaf green)');
}

// ---- SSS_PRESETS:五预设,剖面 R>G>B,wrap 档声明 ----
{
  assert.deepStrictEqual(Object.keys(SSS_PRESETS).sort(),
    ['fruit', 'jade', 'marble', 'skin', 'wax']); n++;
  for (const [k, p] of Object.entries(SSS_PRESETS)) {
    const [r, g, b] = p.profileRadiusMm;
    ok(r > g && g > b && b > 0, `${k} profile R>G>B ${p.profileRadiusMm}`);
    ok(p.wrap > 0 && p.wrap < 1 && p.thickness > 0 && p.attenuationDistance > 0,
      k + ' wrap/thickness/attenuation sane');
    ok(p.note.includes('非真 BSSRDF'), k + ' wrap approximation declared');
  }
}

// ---- makeMaterial 接线(假 THREE + 假 DOM,同 material-router.test 写法)----
{
  class FakeMat { constructor(p) { Object.assign(this, p); this.userData = {}; } }
  class FakeColor {
    constructor(c) { this.c = c; const v = typeof c === 'number' ? c : 0xffffff;
      this.r = ((v >> 16) & 255) / 255; this.g = ((v >> 8) & 255) / 255; this.b = (v & 255) / 255; }
  }
  globalThis.document = { createElement: () => {
    const cv = { width: 0, height: 0, _img: null,
      getContext: () => ({ createImageData: (w, h) =>
        ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
        putImageData(img) { cv._img = img; } }) };
    return cv;
  } };
  globalThis.ImageData = class {
    constructor(data, w, h) { this.data = data; this.width = w; this.height = h; }
  };
  const FakeTHREE = { MeshPhysicalMaterial: FakeMat, DoubleSide: 2, FrontSide: 0,
    Color: FakeColor, RepeatWrapping: 1, SRGBColorSpace: 'srgb', NoColorSpace: '',
    ColorManagement: { enabled: true },
    CanvasTexture: class { constructor(c) {
      this.canvas = c; this.repeat = { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } }; } } };

  // gem:transmission/ior/dispersion/specularColor 透传,reflectance 进 extras
  const gem = makeMaterial(FakeTHREE, 'gem', { size: 32 });
  ok(gem.transmission === 1 && gem.ior === 2.42 && gem.dispersion === 5,
    'gem transmission/ior/dispersion');
  ok(gem.specularColor === 0xffffff && gem.specularIntensity === 1, 'gem specular passthrough');
  ok(gem.userData.physicalExtras.reflectance === .95 && gem.reflectance === .95,
    'gem reflectance extras (not in ctor params)');
  ok(gem.userData.masksApplied.length === 0, 'gem no masks');

  // carPaint:clearcoat1/.05 + 漆片掩码图生成 + repeat 同步 + metalness 标量抬 1
  const paint = makeMaterial(FakeTHREE, 'carPaint', { size: 64, repeat: [3, 2] });
  ok(paint.clearcoat === 1 && paint.clearcoatRoughness === .05, 'carPaint clearcoat 1/.05');
  ok(paint.userData.masksApplied.includes('metalness')
    && paint.userData.masksApplied.includes('clearcoatRoughness'),
    'carPaint masksApplied ' + paint.userData.masksApplied);
  ok(paint.metalnessMap && paint.clearcoatRoughnessMap, 'carPaint mask maps generated');
  ok(paint.metalnessMap.wrapS === 1 && paint.metalnessMap.repeat.x === 3
    && paint.metalnessMap.repeat.y === 2, 'mask map repeat/wrap synced');
  ok(paint.metalness === 1, 'metalness scalar lifted for map');
  const px = paint.metalnessMap.canvas._img.data;
  let mn = 255, mx = 0;
  for (let i = 0; i < px.length; i += 4) { mn = Math.min(mn, px[i]); mx = Math.max(mx, px[i]); }
  ok(mx > 200 && mn < 80, `flake mask contrast [${mn},${mx}]`);
  // opts.masks 禁用 + 未知字段明报不抛错
  const paint2 = makeMaterial(FakeTHREE, 'carPaint',
    { size: 32, masks: { metalness: null, bogusField: () => .5 } });
  ok(!paint2.userData.masksApplied.includes('metalness')
    && paint2.userData.masksSkipped.includes('metalness')
    && paint2.userData.masksSkipped.includes('bogusField'),
    'opts.masks disable/unknown reported ' + paint2.userData.masksSkipped);
  ok(paint2.metalness === .55, 'metalness scalar back to entry when mask disabled');
  // opts.masks 自定义场(noMaps 时显式生成)
  const custom = makeMaterial(FakeTHREE, 'silk',
    { noMaps: true, size: 16, masks: { sheenRoughness: (u, v) => u * v } });
  ok(custom.sheenRoughnessMap && custom.userData.masksApplied.join() === 'sheenRoughness',
    'opts.masks custom field generated under noMaps');

  // rust:metalness 掩码与锈斑同源(图生成+标量抬 1);metal anisotropy 拉丝
  const rust = makeMaterial(FakeTHREE, 'rust', { size: 64 });
  ok(rust.metalnessMap && rust.userData.masksApplied.includes('metalness')
    && rust.metalness === 1, 'rust metalness mask wired');
  ok(makeMaterial(FakeTHREE, 'metal', { noMaps: true }).anisotropy === .85,
    'metal anisotropy .85 brushed');
  ok(makeMaterial(FakeTHREE, 'carbonFiber', { noMaps: true }).anisotropy === .8
    && makeMaterial(FakeTHREE, 'carbonFiber', { noMaps: true }).clearcoat === 1,
    'carbonFiber anisotropy+clearcoat');

  // 油膜/肥皂泡:physical transparent/opacity 尊重,iridescence 透传
  const oil = makeMaterial(FakeTHREE, 'oilFilm', { size: 32 });
  ok(oil.transparent === true && oil.opacity === .55 && oil.iridescence === 1
    && oil.iridescenceThicknessRange.join() === '100,800', 'oilFilm transparent/iridescence');
  ok(oil.userData.masksApplied.includes('iridescence') && oil.iridescenceMap,
    'oilFilm iridescence mask');
  const bubble = makeMaterial(FakeTHREE, 'soapBubble', { noMaps: true });
  ok(bubble.transparent === true && bubble.opacity === .28 && bubble.side === 2
    && bubble.depthWrite === false, 'soapBubble transparent/double/depthWrite');
  ok(makeMaterial(FakeTHREE, 'oilFilm', { noMaps: true, opacity: .8 }).opacity === .8,
    'opts.opacity overrides physical');

  // 眼/齿 reflectance 预设 + specularColor
  const eye = makeMaterial(FakeTHREE, 'eye', { noMaps: true });
  ok(eye.reflectance === .39 && eye.clearcoat === 1 && eye.specularColor === 0xffffff,
    'eye reflectance .39 tear film');
  const teeth = makeMaterial(FakeTHREE, 'teeth', { size: 32 });
  ok(teeth.reflectance === .6 && teeth.transmissionMap
    && teeth.userData.physicalExtras.subsurfaceColor !== undefined,
    'teeth reflectance .6 + transmission mask + subsurface extra');

  // leaf:diffuseTransmission router 补齐 + 背光注入(锚点在/不在)
  const leaf = makeMaterial(FakeTHREE, 'leaf', { noMaps: true });
  ok(leaf.userData.physicalExtras.diffuseTransmission === .5
    && leaf.diffuseTransmission === .5 && leaf.diffuseTransmissionColor === 0x7fb84a,
    'leaf diffuseTransmission filled by router');
  ok(typeof leaf.onBeforeCompile === 'function'
    && leaf.userData.translucencyInjected === null, 'leaf injection pending compile');
  const shader = { uniforms: {},
    fragmentShader: 'void main() {\n#include <opaque_fragment>\n}' };
  leaf.onBeforeCompile(shader);
  ok(leaf.userData.translucencyInjected === true
    && shader.fragmentShader.includes('uWfTranslucency')
    && shader.fragmentShader.includes('NUM_DIR_LIGHTS')
    && shader.uniforms.uWfTranslucency.value === .5
    && shader.uniforms.uWfTranslucencyThickness.value === .03,
    'leaf backlight GLSL injected');
  const leaf2 = makeMaterial(FakeTHREE, 'leaf', { noMaps: true });
  leaf2.onBeforeCompile({ uniforms: {}, fragmentShader: 'void main() {}' });
  ok(leaf2.userData.translucencyInjected === false, 'missing anchor reported, no throw');
  const leaf3 = makeMaterial(FakeTHREE, 'leaf',
    { noMaps: true, translucencyInjection: false });
  ok(leaf3.onBeforeCompile === undefined && leaf3.userData.translucencyInjected === false,
    'translucencyInjection opt-out');
  // fruitSkin 同样执行背光注入 + diffuseTransmission 类目声明
  const fruit = makeMaterial(FakeTHREE, 'fruitSkin', { size: 32 });
  ok(typeof fruit.onBeforeCompile === 'function'
    && fruit.userData.physicalExtras.diffuseTransmission === .35
    && fruit.clearcoatMap, 'fruitSkin translucency+diffuseTransmission+clearcoat mask');
  // 无 translucency 类不注入
  const silk = makeMaterial(FakeTHREE, 'silk', { noMaps: true });
  ok(silk.onBeforeCompile === undefined && silk.sheen === 1 && silk.anisotropy === .6,
    'silk sheen+anisotropy, no injection');
  const velvet = makeMaterial(FakeTHREE, 'velvet', { noMaps: true });
  ok(velvet.userData.saturationGuard && velvet.sheen < 1,
    'velvet deep-red saturationGuard caps sheen ' + velvet.sheen);
  ok(makeMaterial(FakeTHREE, 'velvet',
    { noMaps: true, saturationGuard: false }).sheen === 1, 'velvet sheen strong unguarded');

  delete globalThis.document; delete globalThis.ImageData;
}

// ---- reflectance -> three specularIntensity 对齐(无 ior 类)----
// Filament f0=.16r²,three f0=.04·specularIntensity => specInt=4r²。
// silk/velvet/denim 曾缺 specularIntensity,three 默认 1 使 f0 偏高
// 25%-104%(2026-12-22 深挖);有 ior 类(gem/eye/teeth/nail/soap)
// three 侧 f0 由 ior 主导,不在此恒等内。
for (const name of ['silk', 'velvet', 'denim']) {
  const ph = CATALOG[name].physical;
  ok(Math.abs(ph.specularIntensity - 4 * ph.reflectance ** 2) < 1e-9,
    name + ' specularIntensity=4*reflectance^2');
}

console.log(`material-extended.test PASS ${n} assertions`);
