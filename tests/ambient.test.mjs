// ambient-system 纯函数核单测: node --test ambient-system.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hexToLinear, linearToHex, hemiGradientAt, hemiEquirectData, hemiLightParams,
  splitAmbientBudget, ambientWashCheck, ENV_INTENSITY_TABLE, envIntensityFor,
  classifyAmbientType, heightAOFactor, normalSkyFactor, boxOcclusionAt,
  neighborOcclusionAt, vertexAOFactor, applyAOScale,
} from '../adapters/threejs/systems/ambient-system.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

test('hex<->linear 往返', () => {
  for (const hex of [0x000000, 0xffffff, 0x2f6fd6, 0x57b02a, 0x808080]) {
    assert.equal(linearToHex(hexToLinear(hex)), hex);
  }
  assert.ok(near(hexToLinear(0xffffff)[0], 1));
  assert.ok(hexToLinear(0x808080)[0] > 0.2 && hexToLinear(0x808080)[0] < 0.25); // sRGB 中灰线性 ~0.216
});

test('半球梯度: 端点钳制 + 地平强度峰 + 地面带地面色', () => {
  const zen = hemiGradientAt('day', 1), hor = hemiGradientAt('day', 0.08), gnd = hemiGradientAt('day', -0.18);
  assert.ok(near(zen.intensity, 0.62, 1e-9));
  assert.ok(hor.intensity > zen.intensity && hor.intensity > gnd.intensity, '地平段为强度峰');
  assert.ok(gnd.rgb[1] > gnd.rgb[2], '地面反弹偏绿(草地场景)');
  assert.ok(zen.rgb[2] > zen.rgb[0], '天顶偏蓝');
  assert.deepEqual(hemiGradientAt('day', 5).rgb, zen.rgb, '超界钳制');
  assert.throws(() => hemiGradientAt('nope', 0));
});

test('半球梯度: 强度曲线连续(相邻采样无跳变)', () => {
  let prev = hemiGradientAt('dusk', -1).intensity;
  for (let y = -0.98; y <= 1.001; y += 0.02) {
    const cur = hemiGradientAt('dusk', y).intensity;
    assert.ok(Math.abs(cur - prev) < 0.06, `y=${y.toFixed(2)} 跳变 ${prev}->${cur}`);
    prev = cur;
  }
});

test('equirect 数据: 尺寸/行序(行0=正下, 末行近天顶)/scale', () => {
  const { data, width, height } = hemiEquirectData('day', { width: 8, height: 16 });
  assert.equal(data.length, 8 * 16 * 4);
  const bottomB = data[2], topB = data[((height - 1) * width) * 4 + 2];
  assert.ok(topB > bottomB, '天顶蓝辐射 > 深地');
  const scaled = hemiEquirectData('day', { width: 8, height: 16, scale: 2 }).data;
  assert.ok(near(scaled[2], bottomB * 2, 1e-6));
});

test('hemiLightParams: 由梯度采样, 雪景地面反弹亮于昼景', () => {
  const day = hemiLightParams('day'), snow = hemiLightParams('snow');
  assert.ok(day.intensity > 0.5 && day.intensity < 0.9);
  const lum = hex => hexToLinear(hex).reduce((s, v) => s + v, 0);
  assert.ok(lum(snow.ground) > lum(day.ground));
});

test('预算分账 + 洗白审计', () => {
  const b = splitAmbientBudget(0.5, 0.78);
  assert.ok(near(b.ibl + b.hemi, 0.5) && b.ibl > b.hemi);
  assert.equal(splitAmbientBudget(0.5, 0).hemi, 0.5);
  // 病灶复现: hemi .55 + env 1.0 全场统一, key 3.6 -> 洗白
  assert.equal(ambientWashCheck({ key: 3.6, hemi: 0.55, envMean: 0.6 }).wash, true);
  // 标定后: hemi .11 + env 均值 .3 -> 不洗
  assert.equal(ambientWashCheck({ key: 3.6, hemi: 0.11, envMean: 0.3 }).wash, false);
});

test('envIntensityFor: 粗糙漫反射压低, 金属/玻璃保留(治统一强度)', () => {
  const grass = envIntensityFor({ roughness: 1, metalness: 0, type: 'terrain' });
  const wall = envIntensityFor({ roughness: 0.85, metalness: 0, type: 'plaster' });
  const glass = envIntensityFor({ roughness: 0.12, metalness: 0.1, type: 'glass' });
  const metal = envIntensityFor({ roughness: 0.25, metalness: 1 });
  assert.ok(grass < 0.3 && wall < 0.4, `草地 ${grass} 墙 ${wall} 应远低于统一强度 1`);
  assert.ok(glass > 1.0 && metal > 1.0, '玻璃/金属环境是主光, 不压');
  assert.ok(envIntensityFor({ roughness: 0.2, metalness: 0 }) > envIntensityFor({ roughness: 0.95, metalness: 0 }),
    '电介质越粗 env 越低(单调)');
  assert.ok(envIntensityFor({ roughness: 0.1, metalness: 1 }) > envIntensityFor({ roughness: 0.9, metalness: 1 }),
    '金属越粗 env 略降(单调)');
  for (const row of ENV_INTENSITY_TABLE) {
    const v = envIntensityFor({ roughness: (row.rough[0] + row.rough[1]) / 2, metalness: row.metalness, type: row.type });
    assert.ok(near(v, row.intensity, 0.02), `${row.type} 表带中心应回表值`);
  }
  assert.ok(envIntensityFor({ roughness: 0, metalness: 0, type: 'mirror' }) <= 1.6, '有界');
});

test('classifyAmbientType: userData 优先/透明/金属/名字/公式兜底', () => {
  assert.equal(classifyAmbientType({ userData: { ambientType: 'terrain' }, roughness: 0.2 }), 'terrain');
  assert.equal(classifyAmbientType({ transparent: true, opacity: 0.4 }), 'glass');
  assert.equal(classifyAmbientType({ metalness: 1, roughness: 0.2 }), 'metal');
  assert.equal(classifyAmbientType({ metalness: 1, roughness: 0.7 }), 'metalRough');
  assert.equal(classifyAmbientType({ name: 'grass-ground', roughness: 1 }), 'terrain');
  assert.equal(classifyAmbientType({ roughness: 0.8, metalness: 0 }), null);
});

test('高度带/法线因子: 底部暗/朝下暗/朝上全亮', () => {
  assert.ok(heightAOFactor(0) < heightAOFactor(0.14) && heightAOFactor(0.14) < heightAOFactor(1));
  assert.equal(heightAOFactor(1), 1);
  assert.equal(normalSkyFactor(1), 1);
  assert.ok(normalSkyFactor(0) > normalSkyFactor(-1));
  assert.ok(near(normalSkyFactor(0), 0.90, 1e-9));
});

const HOUSE = { min: [5, 0, -4], max: [16, 4.6, 3.5] }; // 主屋量级 bbox

test('boxOcclusionAt: 墙根地面接触带近>远, 远处为零', () => {
  const atWall = boxOcclusionAt([4.7, 0.1, 0], [0, 1, 0], HOUSE);
  const oneM = boxOcclusionAt([4.0, 0.1, 0], [0, 1, 0], HOUSE);
  const far = boxOcclusionAt([-30, 0.1, 0], [0, 1, 0], HOUSE);
  assert.ok(atWall > oneM && oneM > 0, `墙根 ${atWall} > 1m外 ${oneM} > 0`);
  assert.equal(far, 0);
});

test('boxOcclusionAt: 朝向遮蔽物的墙面 > 背向; 檐下 > 檐外', () => {
  const slab = { min: [0, 3, -2], max: [4, 3.3, 2] };
  const under = boxOcclusionAt([2, 2.6, 0], [1, 0, 0], slab);
  const beside = boxOcclusionAt([6.5, 2.6, 0], [1, 0, 0], slab);
  assert.ok(under > beside, `檐下 ${under} > 檐外 ${beside}`);
  const facing = boxOcclusionAt([4.2, 2, 0], [1, 0, 0], HOUSE);
  const back = boxOcclusionAt([4.2, 2, 0], [-1, 0, 0], HOUSE);
  assert.ok(facing > back, `朝向 ${facing} > 背向 ${back}`);
});

test('neighborOcclusionAt: 概率并集有界, 多盒 > 单盒', () => {
  const fence = { min: [3.9, 0, -1], max: [4.1, 1.1, 1] };
  const one = neighborOcclusionAt([4.5, 0.1, 0], [0, 1, 0], [HOUSE]);
  const two = neighborOcclusionAt([4.5, 0.1, 0], [0, 1, 0], [HOUSE, fence]);
  assert.ok(two > one && two < 1);
  assert.equal(neighborOcclusionAt([0, 0, 0], [0, 1, 0], []), 0);
});

test('vertexAOFactor: 三项组合有下限, 开阔朝上为 1', () => {
  assert.equal(vertexAOFactor({ heightT: 1, normalY: 1, occlusion: 0 }), 1);
  const worst = vertexAOFactor({ heightT: 0, normalY: -1, occlusion: 0.9 });
  assert.ok(worst >= 0.42 && worst < 0.55, `下限钳制 ${worst}`);
  assert.equal(vertexAOFactor({ occlusion: 0.9 }), vertexAOFactor({ occlusion: 0.45 }),
    '邻近遮蔽封顶: 多部件并集不累积过头');
  assert.ok(near(applyAOScale(0.5, 0.7), 0.65) && applyAOScale(1) === 1,
    '顶点色乘全部光照, 烘焙打折');
  const wallBase = vertexAOFactor({ heightT: 0, normalY: 0, occlusion: 0.2 });
  const wallTop = vertexAOFactor({ heightT: 1, normalY: 0, occlusion: 0 });
  assert.ok(wallBase < wallTop, '墙根暗于墙顶(梯度而非平色)');
});

import { depthSkyVisibility, transitionWeight, depthAOFactor } from '../adapters/threejs/systems/ambient-system.js';

test('进深可见度: 开口全开/一倍开口高约半/深处不归零/单调', () => {
  assert.equal(depthSkyVisibility(0, 2.4), 1);
  const v1 = depthSkyVisibility(2.4, 2.4), v2 = depthSkyVisibility(4.8, 2.4), v4 = depthSkyVisibility(9.6, 2.4);
  assert.ok(v1 > 0.45 && v1 < 0.62, `d=H ${v1}`);
  assert.ok(v1 > v2 && v2 > v4 && v4 > 0.10, '单调衰减且有反弹下限');
  // 同进深开口越高越亮(檐高/门高决定梯度尺度, 不是绝对米数)
  assert.ok(depthSkyVisibility(2.4, 4.8) > depthSkyVisibility(2.4, 1.2));
});

test('室内外过渡: 阈值中点半权重/带外饱和/窄带更陡', () => {
  assert.ok(near(transitionWeight(0, 0.9), 0.5, 1e-9));
  assert.equal(transitionWeight(-2, 0.9), 0);
  assert.equal(transitionWeight(2, 0.9), 1);
  assert.ok(transitionWeight(0.2, 0.2) > transitionWeight(0.2, 1.8), '窄带陡/宽带缓');
  let prev = -1;
  for (let s = -1; s <= 1.001; s += 0.1) { const w = transitionWeight(s, 0.9); assert.ok(w >= prev); prev = w; }
});

test('进深AO因子: 深暗于浅/近顶暗于近地/直射守卫/色温漂移/下限', () => {
  const shallow = depthAOFactor({ depth: 0.3, openingHeight: 2.4, heightT: 0.5 });
  const deep = depthAOFactor({ depth: 4, openingHeight: 2.4, heightT: 0.5 });
  assert.ok(deep.factor < shallow.factor && shallow.factor < 1);
  const top = depthAOFactor({ depth: 2.4, openingHeight: 2.4, heightT: 1 });
  const low = depthAOFactor({ depth: 2.4, openingHeight: 2.4, heightT: 0 });
  assert.ok(top.factor < low.factor, '近顶暗于近地(地面反弹补), 与墙下亮于墙上同向');
  const sunlit = depthAOFactor({ depth: 2.4, openingHeight: 2.4, heightT: 0.5, directShare: 1 });
  const shaded = depthAOFactor({ depth: 2.4, openingHeight: 2.4, heightT: 0.5, directShare: 0 });
  assert.ok(sunlit.factor > shaded.factor + 0.1, '直射区少压, 防假阴影');
  // 色温漂移: 深处 R/B 乘子比升高(蓝先衰减), 均值不额外压暗
  assert.ok(deep.rgb[0] / deep.rgb[2] > shallow.rgb[0] / shallow.rgb[2]);
  const mean = deep.rgb.reduce((s, v) => s + v, 0) / 3;
  assert.ok(Math.abs(mean / deep.factor - 1) < 0.03, `tint 均值≈1 不双份计账 ${mean / deep.factor}`);
  const extreme = depthAOFactor({ depth: 30, openingHeight: 2, heightT: 1 }, { strength: 1 });
  assert.ok(extreme.factor >= 0.30, '下限防死黑');
});

test('门口亮斑: 只给朝上地面/向内衰减/有上限', () => {
  const door = depthAOFactor({ depth: 0.2, openingHeight: 2.1, heightT: 0, normalY: 1 },
    { patchStrength: 0.16 });
  const inner = depthAOFactor({ depth: 3, openingHeight: 2.1, heightT: 0, normalY: 1 },
    { patchStrength: 0.16 });
  const wall = depthAOFactor({ depth: 0.2, openingHeight: 2.1, heightT: 0, normalY: 0 },
    { patchStrength: 0.16 });
  assert.ok(door.factor > inner.factor, '亮斑向内衰减');
  assert.ok(door.factor <= 1.14 && wall.factor < door.factor, '墙面不吃亮斑');
});

test('有限宽开口: 门洞可见度低于同高宽开口; 室内强度>1 压回环境漏光且有下限', () => {
  const wide = depthSkyVisibility(5, 2.3);
  const door = depthSkyVisibility(5, 2.3, { openingWidth: 1.5, floor: 0.05 });
  assert.ok(door < wide - 0.05, `门洞 ${door} < 宽开口 ${wide}`);
  const room = depthAOFactor({ depth: 5, openingHeight: 2.3, heightT: 0.5 },
    { strength: 1.1, openingWidth: 1.5, floor: 0.05, minFactor: 0.16 });
  assert.ok(room.factor < 0.45 && room.factor >= 0.16, `室内深处因子 ${room.factor}`);
});

test('檐下连续衰减: heightDecay 拉开墙面梯度/与 strength 分账/贴顶不奇点', () => {
  // 后墙 depth 恒定 2.38, 檐高 3.45: 旧模型 low/up 仅约 1.08
  const mk = (y, hd, s = 0.55) => depthAOFactor(
    { depth: 2.38, openingHeight: 3.45, heightT: y / 3.45, pointHeight: y, ceilingHeight: 3.45 },
    { strength: s, heightDecay: hd });
  const ratio = hd => mk(0.5, hd).factor / mk(3.2, hd).factor;
  assert.ok(ratio(0) < 1.15, `旧梯度弱 ${ratio(0)}`);
  assert.ok(ratio(0.5) > ratio(0) + 0.05, `hd0.5 拉开 ${ratio(0.5)}`);
  assert.ok(ratio(1) > ratio(0.5) + 0.05, `hd1 更陡 ${ratio(1)}`);
  // 单调: 沿墙高连续衰减无跳变
  let prev = 2;
  for (let y = 0.2; y <= 3.41; y += 0.2) { const f = mk(y, 1).factor; assert.ok(f < prev, `y=${y}`); prev = f; }
  // strength 管整体: 降 strength 两端同抬, 梯度比变化小于 hd 效应
  assert.ok(mk(3.2, 1, 0.4).factor > mk(3.2, 1, 0.55).factor);
  assert.ok(Math.abs(ratio(1) - mk(0.5, 1, 0.4).factor / mk(3.2, 1, 0.4).factor) < 0.25);
  // 贴顶 gap 下限: y=ceiling 不归零不 NaN; 开口处 hd 不误压
  const top = mk(3.45, 1);
  assert.ok(Number.isFinite(top.factor) && top.factor >= 0.30, `贴顶 ${top.factor}`);
  const mouth = depthAOFactor({ depth: 0, openingHeight: 3.45, heightT: 0.9, pointHeight: 3.1, ceilingHeight: 3.45 },
    { strength: 0.55, heightDecay: 1 });
  assert.ok(mouth.factor > 0.98, `檐口不误压 ${mouth.factor}`);
});
