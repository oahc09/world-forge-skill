// material-router: tileMeters 44 类全覆盖 / repeatFor 反推 / visibilityAudit / autoTile
import assert from 'node:assert';
import { CATALOG, CATEGORIES, TILE_METERS, repeatFor, visibilityAudit, matchMaterial, heroColorClearance,
  makeLayeredMaterial, makeMaterial, applyToScene, materialResponse, saturationGuardParams, srgbToLinear, linearToSrgb, baseColorPixelSrgb,
  parseSrgbColor, desaturateLinear, tintMeanLinear, albedoPixelSrgb,
  targetColorMultiplier, saturationAudit, roughnessAudit }
  from '../adapters/threejs/materials/material-router.js';
import { pnoise, fbm } from '../adapters/threejs/systems/pbr-texture.js';
import { sampleBuildingField }
  from '../adapters/threejs/systems/building-material-system.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

ok(CATEGORIES.length === 44, '44 categories');
for (const name of CATEGORIES) {
  ok(Array.isArray(TILE_METERS[name]) && TILE_METERS[name].every(v => v > 0), name + ' tileMeters');
  ok(CATALOG[name].tileMeters === TILE_METERS[name], name + ' catalog tileMeters wired');
}
// repeat 反推:砖墙 12m x 6m / 1.2m = 10 x 5;草地 360m / 2m = 180(旧假换 repeat3 在此被纠正)
assert.deepStrictEqual(repeatFor('brick', [12, 6]), [10, 5]); n++;
assert.deepStrictEqual(repeatFor('grass', [360, 360]), [180, 180]); n++;
assert.deepStrictEqual(repeatFor('fabric', [0.1, 0.1]), [1, 1]); n++; // 小件下限1
assert.deepStrictEqual(repeatFor('grass', [10000, 10000]), [512, 512]); n++; // 上限防摩尔
assert.throws(() => repeatFor('nope', [1, 1])); n++;
assert.throws(() => repeatFor('grass', [0, 1])); n++;
// 可见性:非光滑类全部肉眼可辨,光滑类豁免且如实标注
const rows = visibilityAudit();
ok(rows.length === 44, 'audit 44 rows');
for (const r of rows) ok(r.ok, `${r.name} visible hStd=${r.hStd} tintStd=${r.tintStd}`);
ok(visibilityAudit('glass').smoothByDesign === true, 'glass smooth exempt');
ok(visibilityAudit('brick').hStd >= 0.04, 'brick height contrast');
// 路由回归
ok(matchMaterial('冰山') === 'ice', 'route ice');
ok(matchMaterial('红砖墙') === 'brick', 'route brick');
// hero 色距预检: umbrella-gate 水洼蓝并入青绿 hero、茶馆红砖并入红灯笼, 均须事前抓
ok(heroColorClearance('0aa38a',{categories:['water','stone']}).conflicts.join()==='water','water conflicts teal hero');
ok(heroColorClearance('c81e12',{categories:['brick','stone']}).conflicts.join()==='brick','brick conflicts red hero');
ok(heroColorClearance('0aa38a',{categories:['fabric']}).rows[0].skipped,'multiply tint skipped');
// ---- 2026-12-17 材质地板三项:fabric 面板缝+饱和保护 / stone 层理节理 / grass·leaf 双面透光 ----
const N = 96, mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const sd = a => { const mu = mean(a); return Math.sqrt(mean(a.map(v => (v - mu) ** 2))); };
const grid = fn => Array.from({ length: N }, (_, y) =>
  Array.from({ length: N }, (_, x) => fn(x / N, y / N, 0)));
const rowSd = g => sd(g.map(mean));
const colSd = g => sd(g[0].map((_, x) => mean(g.map(r => r[x]))));
// 平铺纪律:新场 wrap 连续(height/tint, u 与 v 两向)
for (const [nm, fn] of [['stone.height', CATALOG.stone.height], ['stone.tint', CATALOG.stone.tint],
  ['grass.tint', CATALOG.grass.tint], ['fabric.tint', CATALOG.fabric.tint],
  ['tent.height', CATALOG.fabric.variants.tent.height], ['tent.tint', CATALOG.fabric.variants.tent.tint]]) {
  let mx = 0;
  const dd = (p, q) => Array.isArray(p) ? Math.max(...p.map((v, j) => Math.abs(v - q[j]))) : Math.abs(p - q);
  for (let i = 0; i < N; i++) mx = Math.max(mx,
    dd(fn(0, i / N, 0), fn(1, i / N, 0)), dd(fn(i / N, 0, 0), fn(i / N, 1, 0)));
  ok(mx < 1e-9, nm + ' tileable wrap diff=' + mx);
}
// fabric tent:缝沟低于幅面、明线针脚虚线起伏、缝处 tint 压暗;缝距=tileMeters 0.9m
const tent = CATALOG.fabric.variants.tent;
const colMean = (fn, u) => mean(Array.from({ length: N }, (_, y) => fn(u, y / N, 0)));
ok(colMean(tent.height, 0) < colMean(tent.height, .25) - .15, 'tent seam groove below panel');
ok(tent.height(.02, .35 / 60, 0) > tent.height(.02, .85 / 60, 0) + .1, 'tent stitch dash on/off');
ok(mean(tent.tint(0, .5, 0)) < mean(tent.tint(.25, .5, 0)) - .15, 'tent seam tint darkened');
assert.deepStrictEqual(repeatFor('fabric', [2.7, 1.8], { variant: 'tent' }), [3, 2]); n++; // 3 幅×2
assert.deepStrictEqual(repeatFor('fabric', [2.7, 1.8]), [9, 6]); n++; // 类级 0.3m 不变
ok(matchMaterial('橙色帐篷') === 'fabric', 'route tent->fabric');
// 饱和保护:高饱和橙红 sheen 收紧且 sheenColor 保色相(r>g>b);低饱和不动
const guard = saturationGuardParams(0xd94f26, { sheen: .45 });
ok(guard && guard.sheen <= .4, 'guard caps sheen ' + guard?.sheen);
ok(((guard.sheenColor >> 16) & 255) > ((guard.sheenColor >> 8) & 255)
  && ((guard.sheenColor >> 8) & 255) > (guard.sheenColor & 255), 'guard sheenColor keeps hue');
ok(saturationGuardParams(0x9a8f82, { sheen: .55 }) === null, 'guard no-op low saturation');
// stone 层理:行均值方差(层叠向)>>列均值,逐层冷暖色偏同理;tint 对比不回退
ok(rowSd(grid(CATALOG.stone.height)) > colSd(grid(CATALOG.stone.height)) * 1.4, 'stone strata anisotropy');
const warmCool = grid((u, v, s) => { const c = CATALOG.stone.tint(u, v, s); return c[0] - c[2]; });
ok(rowSd(warmCool) > colSd(warmCool) * 3, 'stone per-layer warm/cool');
ok(visibilityAudit('stone').tintStd >= .05, 'stone tintStd raised, no visibility regress');
ok(visibilityAudit('grass').tintStd >= .034, 'grass tintStd no regress vs 0.0344 baseline');
// grass 叶向 streak:tint 沿 u 梯度 > 沿 v(叶向拉长),破平色/阵列感
{
  const L = (u, v) => { const c = CATALOG.grass.tint(((u % 1) + 1) % 1, ((v % 1) + 1) % 1, 0);
    return (c[0] + c[1] + c[2]) / 3; };
  let du = 0, dv = 0; const e = 1 / N;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    du += Math.abs(L(x / N + e, y / N) - L(x / N - e, y / N));
    dv += Math.abs(L(x / N, y / N + e) - L(x / N, y / N - e));
  }
  ok(du > dv * 1.3, `grass blade-direction gradient ratio ${(du / dv).toFixed(2)}`);
}
// 双面+透光契约与 makeMaterial 接线(假 THREE,noMaps 避 DOM)
ok(CATALOG.grass.side === 'double' && CATALOG.leaf.side === 'double', 'grass/leaf double side');
ok(CATALOG.leaf.translucency.amount > CATALOG.grass.translucency.amount, 'leaf translucency > grass');
ok(((CATALOG.leaf.physical.attenuationColor >> 8) & 255)
  > ((CATALOG.leaf.physical.attenuationColor >> 16) & 255), 'leaf attenuation green-dominant');
class FakeMat { constructor(p) { Object.assign(this, p); this.userData = {}; } }
const FakeTHREE = { MeshPhysicalMaterial: FakeMat, DoubleSide: 2, FrontSide: 0,
  Color: class { constructor(c) { this.c = c; } } };
const leafMat = makeMaterial(FakeTHREE, 'leaf', { noMaps: true });
ok(leafMat.side === 2 && leafMat.userData.translucency.amount === .5, 'makeMaterial leaf double+translucency');
ok(makeMaterial(FakeTHREE, 'grass', { noMaps: true, side: 'front' }).side === 0, 'opts.side overrides');
const tentMat = makeMaterial(FakeTHREE, 'fabric',
  { noMaps: true, variant: 'tent', color: 0xd94f26, surfaceMeters: [2.7, 1.8] });
assert.deepStrictEqual(tentMat.userData.repeat, [3, 2]); n++;
assert.deepStrictEqual(tentMat.userData.tileMeters, [.9, .9]); n++;
ok(tentMat.sheen <= .4 && tentMat.userData.saturationGuard?.saturation > .8, 'tent saturation guard wired');
ok(makeMaterial(FakeTHREE, 'fabric', { noMaps: true, color: 0xd94f26, saturationGuard: false })
  .userData.saturationGuard === null, 'saturationGuard opt-out');
// ---- 色空间双转换回归:multiply类线性分量直写sRGB canvas→采样再解码,
// 高饱和橙 f06414 读红(绿通道100→32)。修复后合成在线性、写前编码一次,
// 采样解码须回合成线性albedo,往返误差仅8bit量化。----
{
  const hexLin = h => [(h >> 16) & 255, (h >> 8) & 255, h & 255].map(v => srgbToLinear(v / 255));
  // tint=1:canvas像素须原样回目标色(±1量化),含橙/朱红/青绿/纯蓝高饱和色
  for (const h of [0xf06414, 0xc81e12, 0x0aa38a, 0x1248f0]) {
    const px = baseColorPixelSrgb('multiply', [1, 1, 1], hexLin(h), true);
    const want = [(h >> 16) & 255, (h >> 8) & 255, h & 255];
    ok(px.every((v, i) => Math.abs(v * 255 - want[i]) <= 1),
      `roundtrip ${h.toString(16)} got ${px.map(v => Math.round(v * 255))} want ${want}`);
  }
  // fabric真实tint采样:解码(canvas像素)≈线性基准×tint,误差<0.002
  // (双转换旧链误差>0.05);且橙色相保住:绿通道≈98/255而非读红的31/255
  const lin = hexLin(0xf06414), tint = CATALOG.fabric.tint(.3, .7, 0);
  const px = baseColorPixelSrgb('multiply', tint, lin, true);
  ok(px.every((v, i) => Math.abs(srgbToLinear(v) - lin[i] * tint[i]) < .002),
    'fabric dyed albedo roundtrip err small');
  const px95 = baseColorPixelSrgb('multiply', [.95, .95, .95], lin, true);
  ok(px95[1] * 255 > 90 && px95[1] * 255 < 105,
    'f06414 tint.95 green channel stays orange, got ' + Math.round(px95[1] * 255));
  // absolute无染色:tint已是sRGB绝对色,原样写不二次编码
  assert.deepStrictEqual(baseColorPixelSrgb('absolute', [.5, .25, .1], lin, false), [.5, .25, .1]); n++;
  // absolute中性染色(线性1/1.6抵补偿):像素回tint本身,往返误差小
  const neutral = baseColorPixelSrgb('absolute', [.5, .25, .1], [1 / 1.6, 1 / 1.6, 1 / 1.6], true);
  ok(neutral.every((v, i) => Math.abs(v - [.5, .25, .1][i]) < .002), 'absolute neutral dye identity');
  ok(Math.abs(linearToSrgb(srgbToLinear(.392)) - .392) < 1e-9, 'srgb codec inverse');
}
// ---- targetColor/desaturate/saturationAudit(2026-12-17 建筑色空间同修):
// absolute 类 opts.color 是线性乘子非目标色,按目标传压暗约 1/4;新路
// targetColor 反推乘子使 canvas sRGB 均值=目标,desaturate 配角压饱和 ----
{
  // 解析与压饱和纯函数
  assert.deepStrictEqual(parseSrgbColor(0xf06414), [240 / 255, 100 / 255, 20 / 255]); n++;
  assert.deepStrictEqual(parseSrgbColor('#0aa38a'), parseSrgbColor('0aa38a')); n++;
  assert.deepStrictEqual(parseSrgbColor([.1, .2, .3]), [.1, .2, .3]); n++;
  assert.throws(() => parseSrgbColor('red')); n++;
  assert.throws(() => parseSrgbColor([1, 2, 3])); n++;
  assert.deepStrictEqual(desaturateLinear([.5, .2, .1], 0), [.5, .2, .1]); n++;
  const gray = desaturateLinear([.5, .2, .1], 1);
  ok(gray[0] === gray[1] && gray[1] === gray[2], 'desaturate 1 -> pure gray');
  ok(Math.abs(gray[0] - (.2126 * .5 + .7152 * .2 + .0722 * .1)) < 1e-12,
    'desaturate keeps Rec709 luminance');
  assert.throws(() => desaturateLinear([0, 0, 0], 1.5)); n++;
  assert.throws(() => desaturateLinear([0, 0, 0], -0.1)); n++;
  // .9451:2026-12-17 pbr hash 修复后 fbm 均值 .25→.5,fabric tint
  // .88+.14·fbm 均值 .9152→.9451(旧值是偏置分布编码,非设计靶)
  ok(tintMeanLinear('fabric').every(v => Math.abs(v - .9451) < .001),
    'fabric tint mean linear ~0.9451');
  // targetColor 往返:absolute(brick/water/leaf/wood)与 multiply(fabric)
  // 两模式 canvas sRGB 均值回目标,误差 <=1/255(采样网格内二分精确解)
  for (const [nm, target] of [['brick', 0xb06048], ['brick', 0x8a8f96],
    ['water', 0x2a7a8c], ['leaf', 0x5a8a4a], ['wood', 0xa8763e],
    ['fabric', 0xf06414], ['fabric', 0x9a8f82], ['stone', 0x7a766c]]) {
    const plan = targetColorMultiplier(nm, target);
    ok(plan.roundtripError255 <= 1,
      `targetColor roundtrip ${nm} ${target.toString(16)} err=${plan.roundtripError255}`);
    ok(plan.clamped.every(c => !c), `targetColor unclamped ${nm}`);
  }
  // 色域外目标不假装达成:leaf 强染蓝乘子触顶,误差明报
  const oob = targetColorMultiplier('leaf', 0x2040e0);
  ok(oob.clamped[2] === true && oob.roundtripError255 > 10,
    `out-of-gamut clamped+reported err=${oob.roundtripError255}`);
  ok(oob.clipShare > 0, 'out-of-gamut clipShare reported');
  // desaturate 单调降 hiSat/meanS:multiply 染色与 absolute 染色/默认色三路
  const ladder = (nm, opts) => [0, .25, .5, .75, 1]
    .map(d => saturationAudit(nm, { ...opts, desaturate: d }));
  for (const [nm, opts] of [['fabric', { color: 0xf06414 }],
    ['brick', { color: 0xc81e12 }], ['water', { targetColor: 0x0aa38a }],
    ['water', {}]]) {
    const rows = ladder(nm, opts);
    ok(rows.every((r, i) => i === 0 || r.hiSat <= rows[i - 1].hiSat),
      `desaturate hiSat monotonic ${nm} ${rows.map(r => r.hiSat)}`);
    ok(rows.every((r, i) => i === 0 || r.meanS < rows[i - 1].meanS),
      `desaturate meanS strictly down ${nm} ${rows.map(r => r.meanS)}`);
    ok(rows[4].hiSat === 0 && rows[4].meanS === 0, `desaturate 1 gray ${nm}`);
  }
  ok(saturationAudit('fabric', { color: 0xf06414 }).hiSat > .3,
    'fabric dyed hiSat baseline high');
  ok(saturationAudit('brick', { color: 0xc81e12 }).hiSat === 1,
    'brick dyed hiSat saturated (absolute dye multiplies saturation)');
  // saturationAudit 形态:全类/子集/单类,默认 albedo 账
  ok(saturationAudit().length === 44, 'saturationAudit all 44');
  ok(saturationAudit(['sky', 'stone']).length === 2, 'saturationAudit subset');
  const waterRow = saturationAudit('water');
  ok(waterRow.hiSat === 0 && Math.abs(waterRow.meanS - .6726) < .01,
    `water default meanS ${waterRow.meanS}`);
  ok(saturationAudit('sky').hiSat > .03, 'sky default hiSat present');
  ok(saturationAudit('water', { targetColor: 0x0aa38a }).meanSrgb
    .every((v, i) => Math.abs(v - [10, 163, 138][i]) <= 1),
    'audit targetColor mean = target');
  assert.throws(() => saturationAudit('nope')); n++;
  assert.throws(() => saturationAudit('water',
    { color: 0x111111, targetColor: 0x222222 })); n++;
  assert.throws(() => saturationAudit('water', { desaturate: 2 })); n++;
  // 旧行为不变:albedoPixelSrgb desaturate=0 无 multiplier 时与旧函数逐像素等
  const lin = [0xf0, 0x64, 0x14].map(v => srgbToLinear(v / 255));
  for (const [mode, tint, base, over] of [
    ['multiply', [.9, .8, .7], lin, true],
    ['absolute', [.5, .25, .1], lin, true],
    ['absolute', [.5, .25, .1], lin, false]]) {
    assert.deepStrictEqual(
      albedoPixelSrgb(mode, tint, { baseLinear: base, hasOverride: over }),
      baseColorPixelSrgb(mode, tint, base, over)); n++;
  }
  // makeMaterial 接线(noMaps):targetColor/desaturate 进 userData,
  // 平色路按压饱和后色,旧 color 路逐字不变,互斥与越界抛错
  const tm = makeMaterial(FakeTHREE, 'brick',
    { noMaps: true, targetColor: 0xb06048 });
  ok(tm.color.c === 0xb06048 && tm.userData.targetColorPlan.roundtripError255 <= 1,
    'makeMaterial targetColor wired');
  const dm = makeMaterial(FakeTHREE, 'fabric',
    { noMaps: true, color: 0xf06414, desaturate: 1 });
  const dc = [(dm.color.c >> 16) & 255, (dm.color.c >> 8) & 255, dm.color.c & 255];
  ok(Math.max(...dc) - Math.min(...dc) <= 1, 'makeMaterial desaturate 1 gray flat color');
  ok(makeMaterial(FakeTHREE, 'brick', { noMaps: true, color: 0xb06048 }).color.c
    === 0xb06048, 'old opts.color flat path unchanged');
  ok(makeMaterial(FakeTHREE, 'brick', { noMaps: true }).userData.targetColorPlan
    === null, 'no targetColor -> plan null');
  assert.throws(() => makeMaterial(FakeTHREE, 'brick',
    { noMaps: true, color: 1, targetColor: 2 })); n++;
  assert.throws(() => makeMaterial(FakeTHREE, 'brick',
    { noMaps: true, desaturate: -1 })); n++;
  // makeMaterial 贴图路(假 DOM):canvas 均值实测回目标色;
  // 旧 color 同值传参均值显著压暗(病灶复现),且与旧像素函数采样均值一致
  class FakeColor {
    constructor(c) {
      this.c = c;
      const [r, g, b] = parseSrgbColor(c).map(srgbToLinear);
      this.r = r; this.g = g; this.b = b;
    }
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
  const FakeTHREE2 = { MeshPhysicalMaterial: FakeMat, DoubleSide: 2, FrontSide: 0,
    Color: FakeColor, RepeatWrapping: 1, SRGBColorSpace: 'srgb',
    ColorManagement: { enabled: true },
    CanvasTexture: class { constructor(c) {
      this.canvas = c; this.repeat = { set() {} }; } } };
  const canvasMean = mat => {
    const d = mat.map.canvas._img.data, m = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4)
      for (let k = 0; k < 3; k++) m[k] += d[i + k] / (d.length / 4);
    return m;
  };
  for (const [nm, target] of [['brick', 0xb06048], ['water', 0x2a7a8c],
    ['fabric', 0xf06414]]) {
    const m = canvasMean(makeMaterial(FakeTHREE2, nm,
      { targetColor: target, size: 128 }));
    const want = [(target >> 16) & 255, (target >> 8) & 255, target & 255];
    ok(m.every((v, i) => Math.abs(v - want[i]) <= 3),
      `canvas mean roundtrip ${nm} got ${m.map(v => Math.round(v))} want ${want}`);
  }
  const oldMean = canvasMean(makeMaterial(FakeTHREE2, 'brick',
    { color: 0xb06048, size: 128 }));
  ok(oldMean[1] < 96 * .5 && oldMean[2] < 72 * .35,
    `old opts.color darkens (disease repro) mean=${oldMean.map(v => Math.round(v))} vs target 176,96,72`);
  const directMean = [0, 0, 0], NN = 128;
  const baseLin = parseSrgbColor(0xb06048).map(srgbToLinear);
  for (let y = 0; y < NN; y++) for (let x = 0; x < NN; x++) {
    const px = baseColorPixelSrgb('absolute',
      CATALOG.brick.tint(x / NN, y / NN, 0), baseLin, true);
    for (let k = 0; k < 3; k++) directMean[k] += px[k] * 255 / (NN * NN);
  }
  ok(oldMean.every((v, i) => Math.abs(v - directMean[i]) <= 1),
    'old color canvas mean unchanged vs legacy pixel fn');
  const desatMean = canvasMean(makeMaterial(FakeTHREE2, 'water',
    { desaturate: 1, size: 64 }));
  ok(Math.max(...desatMean) - Math.min(...desatMean) <= 2,
    `desaturate 1 canvas gray mean=${desatMean.map(v => Math.round(v))}`);
  const state = { wetness: .8, wear: .2, seed: 3, size: 32 };
  const stone = materialResponse('stone', state), metal = materialResponse('metal', state);
  ok(stone.albedoScale < metal.albedoScale && stone.wearDelta < 0 && metal.wearDelta > 0,
    'porous darkening and polish vs metal scratches');
  assert.throws(() => materialResponse('stone', { wetness: NaN }), /wetness/);
  assert.throws(() => materialResponse('stone', { wear: 1.01 }), /wear/);
  class Color extends FakeColor {
    multiplyScalar(k) { this.r *= k; this.g *= k; this.b *= k; }
  }
  class Mat extends FakeMat {
    constructor(p) { super(p); this.color = new Color(p.color); }
  }
  const three = { ...FakeTHREE2, MeshPhysicalMaterial: Mat, Color };
  const wet = makeMaterial(three, 'stone', state);
  const pixels = m => m.roughnessMap.canvas._img.data.filter((_, i) => i % 4 === 1);
  const g = pixels(wet);
  const audit = roughnessAudit('stone', state);
  ok(Math.abs(g.reduce((a, b) => a + b, 0) / g.length / 255 - audit.mean) < .000051
    && wet.roughness === 1 && wet.color.r === stone.albedoScale && wet.clearcoat === stone.clearcoat,
    'roughness audit matches uploaded image and linear albedo factor');
  const dry = makeMaterial(three, 'stone', { size: 32, seed: 3 });
  const neutral = makeMaterial(three, 'stone', { ...state, wetness: 0, wear: 0 });
  assert.deepStrictEqual(pixels(neutral), pixels(dry));
  const baseline = pixels(dry);
  ok(new Set(Array.from(g, (x, i) => x - baseline[i])).size > 8, 'spatial response varies across tile');
  const mesh = { name: 'metal', isMesh: true, material: {} };
  const [row] = applyToScene({ MeshStandardMaterial: Mat, Color },
    { traverse: fn => fn(mesh) }, 'auto', { ...state, noMaps: true });
  assert.deepStrictEqual(row.materialResponse.fallbacks, ['scalar-only', 'standard-only']);
  ok(mesh.material.clearcoat === undefined && mesh.material.userData.physicalExtras.clearcoat > 0
    && mesh.material.roughness === row.materialResponse.roughness, 'standard fallback preserves scalar response');
  delete globalThis.document; delete globalThis.ImageData;
}
// ---- hash 分布锁(2026-12-17):pbr-texture hash2 与 building
// hashCell 有符号 >> 清最高位,输出恒 <0.5/均值 0.25(pnoise/fbm
// 值域 [0,.5]:built/nature 曾 ×2 补偿、organic pit 永不触发、
// 过火砖实际 16% 而非设计 8%)。修复(>>>+Math.imul)后同种子
// 纹理形态会变;built/nature 已去补偿,阈值按原设计口径。
{
  // 格点采样 pnoise = hash2 本体
  let sum = 0, gt = 0, mn = 1, mx = 0; const N = 128;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = pnoise(x / N, y / N, N, 3);
    sum += v; gt += v > .5; mn = Math.min(mn, v); mx = Math.max(mx, v);
  }
  ok(Math.abs(sum / (N * N) - .5) < .03, 'pbr hash mean ~0.5 ' + sum / (N * N));
  ok(mn >= 0 && mx < 1 && mx > .95, 'pbr hash range [0,1) max=' + mx);
  ok(gt / (N * N) > .42 && gt / (N * N) < .58, 'pbr hash upper half ' + gt / (N * N));
  ok(pnoise(.31, .77, 16, 5) === pnoise(.31, .77, 16, 5), 'pnoise deterministic');
  let fsum = 0;
  for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++)
    fsum += fbm(x / 96, y / 96, 6, 4, 0);
  ok(Math.abs(fsum / 9216 - .5) < .06, 'fbm mean ~0.5 ' + fsum / 9216);
  // organic pit 阈值按新值域核:th .72/.85 触发率稀疏但非零
  // (128² 网格实测 .165/.047,修复前恒 0)
  for (const [th, lo, hi] of [[.72, .08, .28], [.85, .01, .12]]) {
    let hit = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++)
      hit += pnoise(x / N, y / N, 96, 5) > th;
    const frac = hit / (N * N);
    ok(frac > lo && frac < hi, `pit th${th} trigger frac ${frac}`);
  }
  // building 过火砖概率回设计 8%(tint<.75 判定:burnt ≤.672/非 ≥.88;
  // 修复前实测 .163,修复后 .080)
  let burnt = 0, tot = 0;
  for (let s = 0; s < 200; s++)
    for (let row = 0; row < 16; row++) for (let col = 0; col < 6; col++) {
      const u = (((col + .5 - (row % 2) * .5) / 6) % 1 + 1) % 1;
      burnt += sampleBuildingField('brick', u, (row + .5) / 16, s).tint < .75;
      tot++;
    }
  ok(Math.abs(burnt / tot - .08) < .015, 'burnt brick frac ~0.08 ' + burnt / tot);
  // siding 逐格 tint=0.93+0.13·hashCell:上半区可达(max>1.0,旧恒 ≤.995)
  let tmax = 0, tsum = 0, tn = 0;
  for (let s = 0; s < 64; s++) for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const t = sampleBuildingField('siding', x / 16, y / 16, s).tint;
      tmax = Math.max(tmax, t); tsum += t; tn++;
    }
  ok(tmax > 1.0 && Math.abs(tsum / tn - .995) < .02,
    `siding tint hash upper half max=${tmax} mean=${tsum / tn}`);
}

// roughnessAudit:名义 roughBase 不是图均值(cavity 单向偏移),剂量审计锚
{
  const rows = roughnessAudit();
  ok(rows.length === 44, 'roughnessAudit 44 rows');
  const by = Object.fromEntries(rows.map(r => [r.name, r]));
  ok(Math.abs(by.hair.meanShift - 0.084) < 0.01, 'hair mean shift max ' + by.hair.meanShift);
  ok(rows.every(r => r.name === 'hair' || Math.abs(r.meanShift) <= 0.065),
    'other classes meanShift <=0.065');
  ok(by.glass.clipLo > 0.8 && by.glass.flags.includes('clipLo'),
    'glass floor-clipped mirror grade ' + by.glass.clipLo);
  ok(by.brick.clipHi > 0.25 && by.brick.flags.includes('clipHi'), 'brick top-clipped');
  ok(by.sky.mean === 1 && by.sky.sd === 0, 'sky constant roughness');
  ok(roughnessAudit('glass').name === 'glass', 'single-name form');
  assert.throws(() => roughnessAudit('nope')); n++;
  // specularIntensity=4*reflectance^2 对齐(无 ior 类;有 ior 类 f0 由 ior 主导豁免)
  for (const name of CATEGORIES) {
    const ph = CATALOG[name].physical || {};
    if (ph.reflectance !== undefined && ph.specularIntensity !== undefined && ph.ior === undefined)
      ok(Math.abs(ph.specularIntensity - 4 * ph.reflectance ** 2) < 1e-9,
        `${name} specInt=4r^2 ${ph.specularIntensity} vs ${4 * ph.reflectance ** 2}`);
  }
}
// 周期分层表面共用掩码，检查实际贴图通道。
{
  class DataTexture {
    constructor(data){this.image={data};this.repeat={set:(x,y)=>{this.tile=[x,y];}};}
  }
  const T={...FakeTHREE,DataTexture,SRGBColorSpace:'srgb'};
  const bake=(opts={})=>makeLayeredMaterial(T,'plastic',
    {size:32,seed:4,coat:1,repeat:[3,2],...opts});
  const intact=bake(),chip=bake({wear:.8}),packed=chip.roughnessMap.image.data;
  ok(chip.map.colorSpace==='srgb'&&chip.normalMap.colorSpace===undefined
    && String(chip.map.tile)==='3,2','albedo sRGB, data linear, UV repeat');
  ok(chip.metalnessMap===chip.roughnessMap&&chip.clearcoatMap===chip.roughnessMap,
    'one texture, three physical channels');
  ok(packed.some((v,i)=>i%4===2&&v>200)&&packed.every((v,i)=>i%4!==2||Math.abs(v+packed[i-2]-255)<=1),
    'exposed metal replaces coating');
  ok(!Buffer.from(chip.normalMap.image.data).equals(intact.normalMap.image.data)
    && !Buffer.from(chip.map.image.data).equals(intact.map.image.data),'chip alters height and albedo');
  assert.deepStrictEqual(packed,bake({wear:.8}).roughnessMap.image.data);
  const snow=bake({snow:1,upFacing:0});
  assert.deepStrictEqual(snow.map.image.data,intact.map.image.data);
  assert.throws(()=>bake({dust:NaN}),/dust/);
  const jade=makeMaterial(T,'glass',{noMaps:true,medium:{sss:'jade',transmission:.32,ior:1.45}});
  ok(jade.transmission===.32&&jade.ior===1.45&&jade.attenuationDistance===.04
    &&jade.userData.translucency.thickness===.02,'volume and wrap share jade thickness');
  assert.throws(()=>makeMaterial(T,'glass',{noMaps:true,medium:{attenuationDistance:0}}),/attenuationDistance/);
  assert.throws(()=>makeMaterial(T,'metal',{noMaps:true,medium:{transmission:.5}}),/dielectric/);
}

console.log(`material-router.test PASS ${n} assertions`);
