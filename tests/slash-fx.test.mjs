// slash-fx 单测: trait 派生涌现相/扫掠面/破碎波/解析飞行/双背景 alpha/
// flipbook 契约/帧检查故障类 (原理吸收 slashfx MIT, 原创实现)
import assert from 'node:assert';
import { deriveSlashLook, SLASH_ELEMENT_PRESETS, sampleBladePath,
  bladePathMetrics, slashProfile, slashSlender, sweptRibbonData,
  slashPathPreset, breakupDeath, slashDecay, slashHead, flyPiece,
  alphaFromDualBackground, flipbookMeta, checkSlashFrames }
  from '../adapters/threejs/systems/slash-fx.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

// 涌现相: 发光+湍流+上升 => burn 主导, sheet 退让
const fire = deriveSlashLook(SLASH_ELEMENT_PRESETS.fire.traits);
ok(fire.burn > 0.8, 'fire burn 涌现');
ok(fire.sheet < 0.1, 'burn 时 sheet 退让');
ok(fire.gravity < 0, 'fire 上升重力为负');
// 同 trait 但下落 => 不燃烧 (涌现条件缺一不可)
const falling = deriveSlashLook({ ...SLASH_ELEMENT_PRESETS.fire.traits, weight: 0.6 });
ok(falling.burn < 0.05, '下落不涌现 burn');
// 固体主导: facets/shards 高, sheet/lines 被压制
const cry = deriveSlashLook(SLASH_ELEMENT_PRESETS.crystal.traits);
ok(cry.facets > 0.9 && cry.shards > 0.9, 'crystal facets 主导');
ok(cry.sheet < 0.25 && cry.lines < 0.3, '主导物质压制其余');
// 能量+尖锐+湍流 => bolts; 能量+平滑 => lines 无 bolts
const bolt = deriveSlashLook(SLASH_ELEMENT_PRESETS.lightning.traits);
ok(bolt.bolts > 0.5, 'lightning bolts 涌现');
const light = deriveSlashLook(SLASH_ELEMENT_PRESETS.light.traits);
ok(light.lines > 0.7 && light.bolts < 0.1, 'light lines 无 bolts');
// 流体主导: sheet/claws/droplets; 低 glow 湍流 smoke 无液滴
const water = deriveSlashLook(SLASH_ELEMENT_PRESETS.water.traits);
ok(water.sheet > 0.8 && water.droplets > 0.5, 'water sheet+droplets');
const shadow = deriveSlashLook(SLASH_ELEMENT_PRESETS.shadow.traits);
ok(shadow.smoke > 0.5 && shadow.droplets < 0.2, 'shadow smoke 无液滴');
ok(shadow.dim > 0.3, '低 glow 压暗舞台');
// 全部预设剂量有界有限
for (const [name, p] of Object.entries(SLASH_ELEMENT_PRESETS)) {
  const l = deriveSlashLook(p.traits);
  for (const [k, v] of Object.entries(l))
    ok(Number.isFinite(v), `${name}.${k} 有限`);
  ok(l.emission >= 0.55 && l.emission <= 1.0, `${name} emission 带`);
}
// 弱物质兜底: 全低 trait 仍有 sheet 身体 (不空特效)
const weak = deriveSlashLook({ solidity: 0, fluidity: 0, energy: 0, weight: 0, sharpness: 0, glow: 0, turbulence: 0 });
ok(weak.sheet >= 0.7, '弱物质 sheet 兜底');

// 刀路: 端点精确, 弧长/刀长为正, 剖面尖尾重头
const keys = slashPathPreset('sweep');
ok(keys.length >= 5, 'path keys 数');
const s0 = sampleBladePath(keys, 0), s1 = sampleBladePath(keys, 1);
ok(near(s0.base[0], keys[0].base[0], 1e-9), 'path 起点精确');
ok(near(s1.tip[1], keys.at(-1).tip[1], 1e-9), 'path 终点精确');
const met = bladePathMetrics(keys);
ok(met.arc > 1 && met.meanBlade > 0.5, 'arc/blade 度量');
ok(slashProfile(0) === 0 && slashProfile(0.85) > slashProfile(0.45), '剖面尖尾收腰重头');
ok(slashSlender(0) === 0 && slashSlender(3.3) > 0.8 && slashSlender(30) < 3.4, '细长约束有界');
// 扫掠带几何: 顶点/索引计数与 uv 范围
const rib = sweptRibbonData(keys, { segU: 20, segV: 4 });
ok(rib.positions.length === 21 * 5 * 3, 'ribbon 顶点数');
ok(rib.indices.length === 20 * 4 * 6, 'ribbon 索引数');
ok(Math.max(...rib.uvs.filter((_, i) => i % 2 === 0)) === 1, 'uv.x 到 1');
for (const name of ['sweep', 'spin', 'rising', 'overhead']) {
  const k = slashPathPreset(name);
  ok(bladePathMetrics(k).arc > 0.5, `${name} 路径弧长`);
  ok(k.every(key => key.base[1] > -0.5 && key.tip[1] > -0.5), `${name} 不入地`);
}

// 破碎波: 尾先头后单调, decay 0->1
ok(breakupDeath(0, 0, fire) < breakupDeath(1, 0, fire), '破碎波尾->头');
ok(breakupDeath(0.5, 1, fire) > breakupDeath(0.5, 0, fire), '横向错峰');
ok(slashDecay(0, 0.5, fire) === 0 && slashDecay(3, 0.5, fire) === 1, 'decay 两端');
ok(slashHead(0) === 0 && slashHead(0.34) === 1 && slashHead(0.1) > 0.1 / 0.34, 'head 先快后慢');

// 解析飞行: 阻尼使位移次线性, 重力方向随 weight, 纯函数
const f1 = flyPiece([0, 1, 0], [2, 0, 0], 0.5, water, 7);
const f2 = flyPiece([0, 1, 0], [2, 0, 0], 1.0, water, 7);
ok(f2.p[0] > f1.p[0] && f2.p[0] < 2 * f1.p[0] + 0.3, '阻尼次线性');
ok(f1.p[1] < 1, 'water 件下落');
const up = flyPiece([0, 1, 0], [0, 0, 0], 0.5, fire, 3);
ok(up.p[1] > 1, 'fire 件上升');
ok(near(flyPiece([0, 1, 0], [2, 0, 0], 0.5, water, 7).p[0], f1.p[0], 1e-12), '飞行纯函数');
ok(flyPiece([0, 0.1, 0], [0, -5, 0], 2, water, 1).p[1] >= 0.03, '不穿地');

// 双背景 alpha: 纯不透明 a=1, 纯透明 a=0, 半透明玻璃中间值
const opaque = alphaFromDualBackground([0.8, 0.2, 0.1], [0.8, 0.2, 0.1], 0.25);
ok(near(opaque.alpha, 1), '不透明 alpha=1');
const clear = alphaFromDualBackground([0, 0, 0], [0.25, 0.25, 0.25], 0.25);
ok(near(clear.alpha, 0), '透明 alpha=0');
// 预乘色 0.2 + a=0.5: 黑底 0.2, 灰底 0.2+0.5*0.25=0.325
const glass = alphaFromDualBackground([0.2, 0.2, 0.2], [0.325, 0.325, 0.325], 0.25);
ok(near(glass.alpha, 0.5, 1e-9), '半透明 alpha 还原');
ok(near(glass.premult[0], 0.2), '预乘色保留');

// flipbook 契约
const meta = flipbookMeta({ cols: 8, rows: 4, fps: 30, hitSeconds: 0.15 });
ok(meta.frames === 32 && meta.sheet[0] === 8 * 384, 'flipbook 网格');
ok(near(meta.duration, 32 / 30), 'flipbook 时长');
ok(meta.hitSeconds === 0.15, 'hit 时刻入契约');

// 帧检查故障类
const good = [2, 8, 20, 14, 8, 4, 2].map(m =>
  ({ meanLum: m, whiteFrac: 0.005, edgeTouch: false, subjectVisible: true }));
ok(checkSlashFrames(good).ok, '正常序列无故障');
const burnt = good.map((f, i) => i === 2 ? { ...f, whiteFrac: 0.09 } : f);
ok(checkSlashFrames(burnt).faults.some(x => x.startsWith('burnt')), '烧白检出');
const ret = [2, 8, 20, 10, 16, 4].map(m =>
  ({ meanLum: m, whiteFrac: 0, edgeTouch: false, subjectVisible: true }));
ok(checkSlashFrames(ret).faults.some(x => x.startsWith('brightness-return')), '亮度回升检出');
const cut = good.map((f, i) => i === 1 ? { ...f, edgeTouch: true } : f);
ok(checkSlashFrames(cut).faults.some(x => x.startsWith('cut-off')), '裁切检出');
ok(!checkSlashFrames([]).ok, '空序列故障');

console.log(`slash-fx: ${n} passed, 0 failed`);
