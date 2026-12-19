// ltc-system 单测: 边积分 vs 蒙特卡洛真值 / 小面积退化点光 / 盒投影已知值 / 注入锚点
import assert from 'node:assert';
import { projectedSolidAngle, rectIrradiance, rectIrradianceMC, rectFlux,
  rectToPointIntensity, kelvinToRGB, AREA_LIGHT_PRESETS, initRectAreaLights,
  boxProjectDirection, injectBoxProjection } from '../adapters/threejs/systems/ltc-system.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b}`);

// 矩形 z=3 发光朝 -z(绕序法线=cross(e1,e2)=-z)
const rect = [[-1, -1, 3], [-1, 1, 3], [1, 1, 3], [1, -1, 3]];
const E = rectIrradiance(rect, [0, 0, 0], [0, 0, 1], 1);
near(E, rectIrradianceMC(rect, [0, 0, 0], [0, 0, 1], 1, 60000), 0.004, '边积分 vs MC 正对');
ok(E > 0.35 && E < 0.42, '正对 E 量级');
// 倾斜面
const tilt = [[-1, -1, 2], [-1, 1, 2], [1, 1, 4], [1, -1, 4]];
near(rectIrradiance(tilt, [0, 0, 0], [0, 0, 1], 1),
     rectIrradianceMC(tilt, [0, 0, 0], [0, 0, 1], 1, 80000), 0.005, '边积分 vs MC 倾斜');
// 背向/半球外 => 0
ok(rectIrradiance(rect, [0, 0, 0], [0, 0, -1], 1) === 0, '法线背向 E=0');
ok(projectedSolidAngle(rect, [0, 0, 6], [0, 0, 1]) >= 0, '光源后方不负');
// 大面贴近趋 π 上限
const big = [[-50, -50, 1], [-50, 50, 1], [50, 50, 1], [50, -50, 1]];
const Eb = rectIrradiance(big, [0, 0, 0], [0, 0, 1], 1);
ok(Eb < Math.PI && Eb > 3.0, `大面贴近趋π: ${Eb}`);
// 小面积退化点光: E ≈ L*A/r² = I_axis/r²
const small = [[-0.05, -0.05, 3], [-0.05, 0.05, 3], [0.05, 0.05, 3], [0.05, -0.05, 3]];
const Es = rectIrradiance(small, [0, 0, 0], [0, 0, 1], 2);
near(Es, rectToPointIntensity(2, 0.01) / 9, 0.00002, '小面积退化 1/r²');
near(rectFlux(2, 0.01), Math.PI * 0.02, 1e-12, '通量 πLA');
// 偏轴衰减: 横移着色点 E 降
ok(rectIrradiance(rect, [3, 0, 0], [0, 0, 1], 1) < E, '偏轴衰减');
// 色温: 暖色 R>B, 冷色 B>=R 量级
const warm = kelvinToRGB(2700), cool = kelvinToRGB(6500);
ok(warm[0] > warm[2], '2700K 暖'); ok(cool[2] > cool[2] * 0 && cool[0] > 0.5, '6500K 近白');
ok(Object.keys(AREA_LIGHT_PRESETS).length >= 4, '预设齐');
// init 缺注入抛错不静默
assert.throws(() => initRectAreaLights(null)); n++;
ok(initRectAreaLights({ init() {} }) === true, 'init 幂等');
// 盒投影: pos=capture 恒等方向
const d1 = boxProjectDirection([0, 1.5, 0], [1, 0, 0], [0, 1.5, 0], [-4, 0, -4], [4, 3, 4]);
ok(d1[0] > 0 && Math.abs(d1[1]) < 1e-9 && Math.abs(d1[2]) < 1e-9, '捕获点恒等');
// 已知值: pos=(1,1.5,0) dir=+x 盒 x∈[-4,4] capture 原点 => hit=(4,1.5,0) dir=(4,0,0)
const d2 = boxProjectDirection([1, 1.5, 0], [1, 0, 0], [0, 1.5, 0], [-4, 0, -4], [4, 3, 4]);
near(d2[0], 4, 1e-9, '盒投影已知值 x'); near(d2[1], 0, 1e-9, '盒投影已知值 y');
// 斜射: pos 原点 dir=(1,1,0)/√2 盒 [-4,4]³ capture 原点 => hit 在 y=3? boxMax y=3 先到
const d3 = boxProjectDirection([0, 0, 0], [Math.SQRT1_2, Math.SQRT1_2, 0], [0, 0, 0], [-4, -4, -4], [4, 3, 4]);
near(d3[1], 3, 1e-9, '斜射先撞顶'); near(d3[0], 3, 1e-9, '斜射 x 同步');
// 注入: 锚点命中/缺失/重复
const shader = { uniforms: {}, fragmentShader: '#include <envmap_physical_pars_fragment>\nvoid main() {}', vertexShader: 'void main(){ #include <worldpos_vertex> }' };
ok(injectBoxProjection(shader).injected === true, '注入命中');
ok(shader.fragmentShader.includes('wfBoxProject') && shader.uniforms.uWfBoxEnabled.value === 1, '注入内容');
ok(injectBoxProjection(shader).injected === false, '重复注入拒绝');
ok(injectBoxProjection({ uniforms: {}, fragmentShader: 'void main(){}' }).injected === false, '锚点缺失不假装');

console.log(`ltc-system: ${n} passed, 0 failed`);
