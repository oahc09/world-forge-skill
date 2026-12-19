// gtao-system 单测: 地平线解析值 / bent normal 符号 / 多反弹不变量 / shader 结构
import assert from 'node:assert';
import { horizonOcclusion, sliceVisibility, bentNormalFromHorizons,
  multiBounceAO, multiBounceTint, GTAOShader, GTAOCompositeShader } from '../adapters/threejs/systems/gtao-system.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b}`);

// 无遮挡 visibility=1
ok(horizonOcclusion(0) === 0, 'h=0 无遮挡');
ok(sliceVisibility(0, 0) === 1, '无遮挡 vis=1');
// 半空间遮挡解析: 单侧全遮挡 vis=0.5, 两侧全遮挡 vis=0
near(sliceVisibility(Math.PI / 2, 0), 0.5, 1e-12, '半空间 vis=0.5');
near(sliceVisibility(Math.PI / 2, Math.PI / 2), 0, 1e-12, '全遮挡 vis=0');
near(horizonOcclusion(Math.PI / 4), 0.25, 1e-12, 'h=45° occ=0.25');
// 单调
ok(sliceVisibility(0.3, 0) > sliceVisibility(0.9, 0), '地平线越高越暗');
ok(horizonOcclusion(-1) === 0 && horizonOcclusion(9) === 0.5, '钳制');
// bent normal: 无遮挡 = 法线
const N = [0, 1, 0], T = [1, 0, 0];
const b0 = bentNormalFromHorizons(N, T, 0, 0);
near(b0[0], 0, 1e-12, '无遮挡 bent x'); near(b0[1], 1, 1e-12, '无遮挡 bent=法线');
// 正侧遮挡 => 朝负侧偏转(符号)
const b1 = bentNormalFromHorizons(N, T, Math.PI / 2, 0);
ok(b1[0] < -0.5, `正侧挡 bent 朝负偏: ${b1[0]}`);
const b2 = bentNormalFromHorizons(N, T, 0, Math.PI / 2);
ok(b2[0] > 0.5, '负侧挡 bent 朝正偏');
// 对称遮挡不偏转但仍归一
const b3 = bentNormalFromHorizons(N, T, 0.8, 0.8);
near(b3[0], 0, 1e-12, '对称不偏'); near(Math.hypot(...b3), 1, 1e-12, 'bent 归一');
// 多反弹: vis=1 任意 albedo ≈1
for (const a of [0, 0.3, 0.7, 1]) near(multiBounceAO(1, a), 1, 0.002, `vis=1 albedo=${a}`);
// albedo=0 无反弹 ≈vis
near(multiBounceAO(0.4, 0), 0.4, 0.01, '黑 albedo 无反弹');
// 高 albedo 低 vis 回补 > vis
ok(multiBounceAO(0.3, 0.9) > 0.3, '高 albedo 回补');
ok(multiBounceAO(0.3, 0.9) > multiBounceAO(0.3, 0.2), 'albedo 越高回补越多');
// 染色比: strength=0 恒 1; 红 albedo 时 R 比 > B 比
const t0 = multiBounceTint(0.4, [0.9, 0.2, 0.1], 0);
ok(t0.every(x => x === 1), '多反弹关染色比=1');
const t1 = multiBounceTint(0.4, [0.9, 0.2, 0.1], 1);
ok(t1[0] > t1[2] && t1[2] >= 1, `红染色 R>B: ${t1}`);
// shader 结构: 地平线/弯曲/双边/多反弹开关在位
ok(GTAOShader.fragmentShader.includes('hPos') && GTAOShader.fragmentShader.includes('bentSum'), 'GTAO shader 地平线+bent');
ok(GTAOCompositeShader.fragmentShader.includes('uMultiBounce') && GTAOCompositeShader.fragmentShader.includes('linDepth'), '合成 shader 双边+多反弹');
ok(GTAOShader.uniforms.uDirections.value >= 4 && GTAOShader.uniforms.uSteps.value >= 4, '方向/步进默认');

console.log(`gtao-system: ${n} passed, 0 failed`);
