// material-identity 纯函数核单测(零依赖 node, rerun11 方向①)
import assert from 'node:assert';
import { IDENTITY_PRESETS, iceWallPixels, snowPixels, moonPixels, pixelStats,
  glassBowlParams, alphaBudget, rng } from '../adapters/threejs/systems/material-identity.js';

let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const near = (a, b, e, m) => ok(Math.abs(a - b) < e, `${m}: ${a} vs ${b}`);

// 确定性: 同种子逐字节一致, 异种子不同
const a = iceWallPixels({ size: 256, seed: 7 }), b = iceWallPixels({ size: 256, seed: 7 });
const c = iceWallPixels({ size: 256, seed: 8 });
ok(Buffer.from(a.map).equals(Buffer.from(b.map)), 'ice deterministic');
ok(!Buffer.from(a.map).equals(Buffer.from(c.map)), 'ice seed differs');

// 冰身份签名: 蓝优势(B>R), 块顶霜带亮于块底节理带, 光池 emissive 非均匀
const st = pixelStats(a.map);
ok(st.mean[2] > st.mean[0] + 0.15, `ice blue dominance ${st.mean}`);
const bandLum = (buf, size, v0, v1) => { let s = 0, k = 0;
  for (let y = Math.floor(v0 * size); y < v1 * size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4; s += buf[i] + buf[i + 1] + buf[i + 2]; k += 3; } return s / k / 255; };
// 行高 1/8: 块顶 v∈[0.105,0.125) 霜, 块底 v∈[0,0.02) 节理
ok(bandLum(a.map, 256, 0.105, 0.125) > bandLum(a.map, 256, 0, 0.02) + 0.15, 'ice frost top > joint');
const es = pixelStats(a.emissive);
ok(es.luminance > 0.01 && es.luminance < 0.25, `ice emissive pool-only ${es.luminance}`);
// 粗糙度反相关: 霜顶糙于深带中部
ok(bandLum(a.roughness, 256, 0.11, 0.125) > bandLum(a.roughness, 256, 0.03, 0.06), 'ice rough frost>deep');

// 雪身份: 近白蓝调, glint 稀有但存在, emissive 只在 glint
const sn = snowPixels({ size: 256, seed: 8 }), ss = pixelStats(sn.map);
ok(ss.luminance > 0.78 && ss.mean[2] >= ss.mean[0], `snow bright blue-white ${ss.mean}`);
let glints = 0; for (let i = 0; i < sn.emissive.length; i += 4) if (sn.emissive[i] > 0) glints++;
ok(glints > 20 && glints < 256 * 256 * 0.02, `snow glints sparse ${glints}`);

// 月身份: 亮面亮于暗面(terminator), 月海使均值低于高地色
const mo = moonPixels({ size: 256, seed: 11, phase: 0.72 });
const colLum = (buf, size, u0, u1) => { let s = 0, k = 0;
  for (let y = 0; y < size; y++) for (let x = Math.floor(u0 * size); x < u1 * size; x++) {
    const i = (y * size + x) * 4; s += buf[i] + buf[i + 1] + buf[i + 2]; k += 3; } return s / k / 255; };
ok(colLum(mo.map, 256, 0.05, 0.3) > colLum(mo.map, 256, 0.85, 0.98) * 3, 'moon terminator');
ok(pixelStats(mo.map).luminance < IDENTITY_PRESETS.moon.highland[0], 'moon mare darkens');

// 玻璃真透射参数: transmission=1 非 opacity, F0 查表, 厚度随尺寸
const red = glassBowlParams({ tint: [0.83, 0.16, 0.16], radius: 1.52, nested: 25 });
const small = glassBowlParams({ tint: [0.83, 0.16, 0.16], radius: 0.6, nested: 25 });
ok(red.transmission === 1, 'glass transmission=1');
near(red.f0, 0.043, 0.001, 'glass F0');
ok(red.thickness > small.thickness, 'glass thickness scales with size');
// 亮度守卫(R4 教训): 最弱通道 T>=0.55, 且大碗色更深(T 更低)但不黑
ok(Math.min(...red.predictedT) >= 0.55 - 1e-9, `glass brightness guard ${red.predictedT}`);
ok(red.predictedT[1] < small.predictedT[1], 'glass bigger bowl deeper tint');
// 色散 δ 由 Abbe 导出: 1/59*6, 蓝红顺序由注入方向保证(见 .md)
near(red.dispersionDelta, 6 / 59, 1e-9, 'dispersion delta from Abbe');
// 纯色 tint 吸收谱形: min 通道被压(饱和来源)而 max 通道近全透(亮度来源)
ok(red.predictedT[0] > 0.9 && red.predictedT[1] < 0.80, `glass spectral shape ${red.predictedT}`);

// alpha 预算: 25 碗 DoubleSide N_eff=50 -> 单层 alpha 小; 单层=总量
near(alphaBudget(1), 0.85, 1e-9, 'alphaBudget single');
ok(alphaBudget(50) > 0.03 && alphaBudget(50) < 0.05, `alphaBudget nested ${alphaBudget(50)}`);
ok(alphaBudget(2) > alphaBudget(50), 'alphaBudget monotonic');

// rng 确定性
const r1 = rng(42), r2 = rng(42);
ok(r1() === r2() && r1() === r2(), 'rng deterministic');

console.log(`material-identity: ${n} assertions PASS`);
