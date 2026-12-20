// 纯核补测(2026-12-20 缺口C):此前无直引单测的五件纯函数核
// detail/audit-gate、detail/candidate-screen、detail/color-order、
// detail/value-gradient、systems/filament-system(纯公式段)。
// 判据用解析真值/恒等式/负对照,不抄实现阈值自证;阈值带只验方向与边界归属。
// 运行: node --test tests/pure-kernels-coverage.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateGate, negativeControl, dimensionFloor, claimCheck,
} from '../adapters/threejs/detail/audit-gate.js';
import {
  RUBRIC, weightedScore, floorDim, screenCandidates, paretoFront,
  candidateDiversity, screeningGain,
} from '../adapters/threejs/detail/candidate-screen.js';
import {
  rgbToHsl, hueDist, hueRelation, roleShareVerdict, saturationVerdict,
  temperatureVerdict, colorOrderVerdict,
} from '../adapters/threejs/detail/color-order.js';
import {
  luminance, srgbLuminance, layerSteps, valueBands, aerialBlend,
  subjectContrast, valueVerdict,
} from '../adapters/threejs/detail/value-gradient.js';
import {
  ROUGHNESS_MIN, METAL_F0, clampRoughness, f0FromReflectance,
  reflectanceFromF0, f0FromIOR, metalParams, ev100, exposureForEV,
  specularAO, horizonOcclusion, furnaceVerdict,
} from '../adapters/threejs/systems/filament-system.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// ---- detail/audit-gate:分母冻结与地板维不被平均掩盖 ----
test('audit-gate aggregateGate:缺席/SKIP 必 PARTIAL,FAIL 优先于 PARTIAL', () => {
  const ok = aggregateGate(
    [{ name: 'a', status: 'PASS' }, { name: 'b', status: 'PASS' }],
    { required: ['a', 'b'] });
  assert.equal(ok.verdict, 'PASS');
  assert.equal(ok.denominator, 2);
  // required 缺席:已查项全 PASS 也不许冒充全查(缩分母负对照)
  const missing = aggregateGate([{ name: 'a', status: 'PASS' }],
    { required: ['a', 'b'] });
  assert.equal(missing.verdict, 'PARTIAL');
  assert.deepEqual(missing.missing, ['b']);
  assert.equal(missing.denominator, 2, '分母按 required 冻结,不按已查项');
  const skip = aggregateGate(
    [{ name: 'a', status: 'PASS' }, { name: 'b', status: 'SKIP' }],
    { required: ['a', 'b'] });
  assert.equal(skip.verdict, 'PARTIAL', 'SKIP 不计 PASS');
  const fail = aggregateGate(
    [{ name: 'a', status: 'FAIL' }, { name: 'b', status: 'SKIP' }],
    { required: ['a', 'b', 'c'] });
  assert.equal(fail.verdict, 'FAIL');
  const warn = aggregateGate([{ name: 'a', status: 'WARN' }]);
  assert.equal(warn.verdict, 'PASS_WITH_WARN');
});

test('audit-gate negativeControl/dimensionFloor/claimCheck', () => {
  const gate = x => ({ verdict: x > 0 ? 'PASS' : 'FAIL' });
  assert.equal(negativeControl(gate, -1, 1).verdict, 'GATE_VALID');
  // 恒 PASS 的摆设门必须被负对照抓出
  assert.equal(negativeControl(() => ({ verdict: 'PASS' }), -1, 1).verdict,
    'GATE_INVALID');
  // 平均达线但地板维塌陷:不得判 POLISHED
  const d = dimensionFloor(
    { hook: 5, composition: 5, light: 5, material: 5, motion: 2.5 });
  assert.equal(d.mean, 4.5);
  assert.equal(d.floorDim, 'motion');
  assert.equal(d.verdict, 'BELOW_FLOOR');
  assert.equal(dimensionFloor({ a: 4.5, b: 4.5 }).verdict, 'POLISHED');
  const c = claimCheck([
    { text: 'x', value: 1, method: '实测', n: 3 },
    { text: 'y', value: 2 },
    { text: 'z', value: 3, method: '实测', n: 0 },
  ]);
  assert.equal(c.unverified, 2, '缺方法或 n=0 均 UNVERIFIED');
  assert.equal(c.verdict, 'PARTIAL');
});

// ---- detail/candidate-screen:地板门先于加权分 ----
test('candidate-screen:量表权重和=1,地板塌陷者高分也被淘汰并给理由', () => {
  assert.ok(near(Object.values(RUBRIC).reduce((s, w) => s + w, 0), 1));
  const all = v => ({ hook: v, composition: v, light: v, material: v, motion: v });
  assert.equal(weightedScore(all(4)), 4, '全维同分加权=该分(恒等)');
  assert.deepEqual(floorDim({ ...all(4), motion: 1 }), { dim: 'motion', value: 1 });
  const flashy = { id: 'flashy', scores: { ...all(5), motion: 1 } };
  const solid = { id: 'solid', scores: all(3.5) };
  assert.ok(weightedScore(flashy.scores) > weightedScore(solid.scores),
    '构造前提:flashy 加权分更高');
  const r = screenCandidates([flashy, solid], { floor: 3 });
  assert.equal(r.winner.id, 'solid', '地板门先于排序');
  assert.equal(r.rejected.length, 1);
  assert.match(r.rejected[0].reason, /motion/);
  assert.equal(screenCandidates([flashy], { floor: 3 }).verdict,
    'ALL_BELOW_FLOOR');
});

test('candidate-screen pareto/多样性/增益账', () => {
  const all = v => ({ hook: v, composition: v, light: v, material: v, motion: v });
  const cands = [
    { id: 'a', scores: all(4) },
    { id: 'b', scores: all(3) }, // 被 a 全维支配
    { id: 'c', scores: { ...all(3), hook: 5 } }, // hook 独高,不可支配
  ];
  assert.deepEqual(paretoFront(cands).sort(), ['a', 'c']);
  assert.equal(candidateDiversity([[0, 0]]).verdict, 'SINGLE');
  assert.equal(candidateDiversity([[0, 0], [0.01, 0.01]]).verdict, 'HOMOGENEOUS');
  assert.equal(candidateDiversity([[0, 0], [1, 1]]).verdict, 'DIVERSE');
  const g = screeningGain([{ scores: all(3) }, { scores: all(4) }]);
  assert.deepEqual(g, { mean: 3.5, best: 4, gain: 0.5 },
    '增益=胜者-均值,不冒充整体水平');
  const rejected = { id: 'rejected', scores: { ...all(5), material: 2 } };
  assert.deepEqual(screeningGain([rejected, { id: 'kept', scores: all(3.8) }]),
    { mean: 4.025, best: 3.8, gain: -0.225 });
  assert.deepEqual(screeningGain([rejected]), { mean: 4.25, best: null, gain: null });
});

// ---- detail/color-order:HSL 解析锚与份额/饱和/冷暖判读 ----
test('color-order rgbToHsl/hue:原色与灰的解析值,色相环距离对称', () => {
  assert.deepEqual(rgbToHsl(255, 0, 0), { h: 0, s: 1, l: 0.5 });
  assert.deepEqual(rgbToHsl(0, 255, 0), { h: 120, s: 1, l: 0.5 });
  assert.deepEqual(rgbToHsl(0, 0, 255), { h: 240, s: 1, l: 0.5 });
  const grey = rgbToHsl(128, 128, 128);
  assert.equal(grey.s, 0);
  assert.ok(near(grey.l, 128 / 255));
  assert.equal(hueDist(350, 10), 20, '跨 0 度取环上短距');
  assert.equal(hueDist(10, 350), hueDist(350, 10));
  assert.equal(hueDist(0, 180), 180);
  assert.equal(hueRelation(0, 30), 'analogous');
  assert.equal(hueRelation(0, 180), 'complementary');
  assert.equal(hueRelation(0, 120), 'triadic');
  assert.equal(hueRelation(0, 70), 'unrelated');
});

test('color-order 份额/饱和/冷暖:60-30-10 过,accent 泛滥与全场高饱和被抓', () => {
  const ordered = [
    { h: 210, s: 0.3, l: 0.4, share: 0.6 },
    { h: 200, s: 0.35, l: 0.5, share: 0.3 },
    { h: 30, s: 0.8, l: 0.55, share: 0.1 },
  ];
  assert.equal(roleShareVerdict(ordered).verdict, 'OK');
  assert.equal(colorOrderVerdict(ordered).verdict, 'PASS');
  const flooded = [
    { h: 210, s: 0.3, l: 0.4, share: 0.5 },
    { h: 200, s: 0.3, l: 0.5, share: 0.2 },
    { h: 30, s: 0.8, l: 0.5, share: 0.15 },
    { h: 120, s: 0.8, l: 0.5, share: 0.15 },
  ];
  assert.equal(roleShareVerdict(flooded).verdict, 'ACCENT_FLOOD');
  assert.equal(roleShareVerdict(
    [{ h: 0, s: 0.3, l: 0.5, share: 0.35 }, { h: 120, s: 0.3, l: 0.5, share: 0.35 },
     { h: 240, s: 0.3, l: 0.5, share: 0.3 }]).verdict, 'NO_DOMINANT');
  const shouting = [{ h: 0, s: 0.95, l: 0.5, share: 0.6 },
    { h: 180, s: 0.95, l: 0.5, share: 0.4 }];
  assert.equal(saturationVerdict(shouting).verdict, 'SHOUTING');
  const washed = [{ h: 210, s: 0.05, l: 0.5, share: 1 }];
  assert.equal(saturationVerdict(washed).verdict, 'WASHED');
  const allWarm = [{ h: 20, s: 0.6, l: 0.5, share: 1 }];
  assert.equal(temperatureVerdict(allWarm).verdict, 'ONE_SIDED');
  assert.equal(temperatureVerdict(allWarm, { declaredMono: true }).verdict,
    'DECLARED_MONO', '声明过的单色温不判 FAIL');
  // 低饱和不计冷暖:灰场 warmRatio 回中性 0.5
  assert.equal(temperatureVerdict(washed).warmRatio, 0.5);
});

// ---- detail/value-gradient:亮度系数与步进/空气透视恒等式 ----
test('value-gradient 亮度:Rec709 系数和=1,sRGB 白=1 黑=0 且单调', () => {
  assert.ok(near(luminance(1, 1, 1), 1));
  assert.equal(luminance(0, 0, 0), 0);
  assert.ok(near(srgbLuminance(255, 255, 255), 1, 1e-12));
  assert.equal(srgbLuminance(0, 0, 0), 0);
  // 中灰 sRGB 128 线性化约 0.2158(已知锚),远低于 128/255=0.502
  assert.ok(near(srgbLuminance(128, 128, 128), 0.2158, 1e-3));
  assert.ok(srgbLuminance(200, 200, 200) > srgbLuminance(100, 100, 100));
});

test('value-gradient 步进/分带/空气透视/对比', () => {
  assert.equal(layerSteps(0.2, 0.45, 0.7).verdict, 'OK');
  assert.equal(layerSteps(0.45, 0.47, 0.49).verdict, 'FLAT', '贴纸感负对照');
  assert.equal(layerSteps(0.2, 0.29, 0.45).verdict, 'WEAK');
  assert.equal(valueBands([]).verdict, 'EMPTY');
  assert.equal(valueBands([0.05, 0.1, 0.12]).verdict, 'COLLAPSED');
  const bands = valueBands([0.05, 0.5, 0.9]);
  assert.equal(bands.verdict, 'OK');
  assert.ok(near(bands.dark + bands.mid + bands.bright, 1, 1e-3));
  // 空气透视:距离 0 恒等,距离→∞ 收敛雾色,中间单调
  assert.equal(aerialBlend(0.2, 0.8, 0).value, 0.2);
  assert.ok(near(aerialBlend(0.2, 0.8, 1e6).value, 0.8, 1e-3));
  const mid = aerialBlend(0.2, 0.8, 50).value;
  assert.ok(mid > 0.2 && mid < 0.8);
  assert.equal(subjectContrast(0.8, 0.1).verdict, 'POPS');
  assert.equal(subjectContrast(0.5, 0.48).verdict, 'MERGED');
  assert.equal(subjectContrast(0.1, 0.8).ratio, subjectContrast(0.8, 0.1).ratio,
    '对比比值与亮暗方向无关');
  assert.equal(valueVerdict({ fg: 0.45, mg: 0.47, bg: 0.49 }).verdict, 'FAIL');
  assert.equal(valueVerdict({ fg: 0.2, mg: 0.45, bg: 0.7 }).verdict, 'PASS');
});

// ---- systems/filament-system 纯公式段:F0/EV/AO 解析锚 ----
test('filament F0:反射率往返恒等,IOR=1.5 水/玻璃量级,roughness 下限', () => {
  for (const r of [0.35, 0.5, 0.8, 1]) {
    assert.ok(near(reflectanceFromF0(f0FromReflectance(r)), r, 1e-12));
  }
  assert.ok(near(f0FromReflectance(0.5), 0.04), '默认电介质 f0=0.04');
  assert.ok(near(f0FromIOR(1.5), 0.04), '((1.5-1)/(1.5+1))^2=0.04');
  assert.ok(near(f0FromIOR(1.33), 0.0201, 1e-3), '水 IOR f0≈0.02');
  assert.equal(f0FromIOR(1), 0, '无界面无反射');
  assert.equal(clampRoughness(0), ROUGHNESS_MIN);
  assert.equal(clampRoughness(2), 1);
  assert.equal(clampRoughness(0.5), 0.5);
  assert.equal(metalParams('gold', 0.01).roughness, ROUGHNESS_MIN);
  assert.equal(metalParams('gold').color, METAL_F0.gold);
  assert.throws(() => metalParams('unobtainium'), /unknown metal/);
});

test('filament EV/specAO/horizon/白炉:档位恒等与单调性', () => {
  // f/16、1/125s、ISO100:EV=log2(256*125)=log2(32000)≈14.97(晴天十六法则量级)
  assert.ok(near(ev100(16, 1 / 125, 100), Math.log2(32000), 1e-12));
  assert.ok(near(ev100(16, 1 / 125, 400), ev100(16, 1 / 125, 100) - 2),
    'ISO 翻两番 EV 降 2 档');
  assert.ok(near(exposureForEV(10) / exposureForEV(11), 2),
    'EV 每加 1 档曝光减半');
  assert.ok(near(exposureForEV(10, 1), exposureForEV(9)), 'EC 补偿等价移 EV');
  // specAO:ao=1 无遮蔽恒 1;ao 越小越暗;掠射(noV 小)遮蔽更强
  assert.ok(near(specularAO(0.5, 1, 0.3), 1, 1e-12));
  assert.ok(specularAO(0.5, 0.2, 0.3) < specularAO(0.5, 0.8, 0.3));
  assert.ok(specularAO(0.05, 0.5, 0.1) < specularAO(0.95, 0.5, 0.1),
    '光滑面掠射 specAO 更强');
  assert.equal(horizonOcclusion(1), 1, '反射向量远离表面不压暗');
  assert.equal(horizonOcclusion(-1), 0, '反射向量扎入表面全压暗');
  assert.ok(near(horizonOcclusion(0), 1) && horizonOcclusion(-0.5) === 0.25);
  assert.equal(furnaceVerdict([{ roughness: 0.4, sphereLum: 100, bgLum: 100 }]).pass,
    true);
  assert.equal(furnaceVerdict([{ roughness: 0.4, sphereLum: 80, bgLum: 100 }]).pass,
    false, '白炉球面暗于背景 20% 判能量不守恒');
});
