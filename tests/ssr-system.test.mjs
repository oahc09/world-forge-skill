// ssr-system 单测: 步进求交真值 / miss 回退权重 / 边缘淡出单调 / Fresnel 已知值
import assert from 'node:assert';
import { fresnelSchlick, edgeFadeWeight, roughnessMask, ssrWeight,
  marchRayDepth, SSRShader } from '../adapters/threejs/systems/ssr-system.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b}`);

// Fresnel 已知值: 正入射=F0, 掠射=1, 中间单调
near(fresnelSchlick(1, 0.04), 0.04, 1e-12, '正入射 F0');
near(fresnelSchlick(0, 0.04), 1, 1e-12, '掠射=1');
ok(fresnelSchlick(0.2) > fresnelSchlick(0.8), '越掠射反射越强');
near(fresnelSchlick(0.5, 0), 0.03125, 1e-12, 'cos=0.5 解析值');

// 边缘淡出: 中心 1, 边缘 0, 单调, fadeWidth=0 恒 1(bypass)
near(edgeFadeWeight([0.5, 0.5], 0.08), 1, 1e-12, '中心淡出=1');
near(edgeFadeWeight([0, 0.5], 0.08), 0, 1e-12, '边缘淡出=0');
ok(edgeFadeWeight([0.02, 0.5]) < edgeFadeWeight([0.06, 0.5]), '淡出单调');
ok(edgeFadeWeight([0, 0], 0) === 1, 'fadeWidth=0 无淡出');

// 粗糙度掩码: >=0.4 严格 0, 低粗糙接近 1
ok(roughnessMask(0.4) === 0 && roughnessMask(0.9) === 0, '高粗糙零贡献');
ok(roughnessMask(0.1) > 0.99, '低粗糙全贡献');
ok(roughnessMask(0.3) > 0 && roughnessMask(0.3) < 1, '过渡带部分贡献');

// 回退权重: miss+回退=0(IBL 接管), miss+关回退>0(拉伸), hit 边缘权重<中心
ok(ssrWeight({ hit: false, fallback: true }) === 0, 'miss 回退权重 0');
ok(ssrWeight({ hit: false, fallback: false, cosTheta: 0.2 }) > 0, '关回退 miss 仍采样拉伸');
ok(ssrWeight({ uv: [0.01, 0.5] }) < ssrWeight({ uv: [0.5, 0.5] }), '边缘权重小于中心');
ok(ssrWeight({ roughness: 0.8 }) === 0, '高粗糙合成权重 0');

// 步进求交合成深度图: 墙 z=-10 占 uv 中心区, 其余天空
const project = p => [0.5 + p[0] / (-p[2]) * 0.5, 0.5 + p[1] / (-p[2]) * 0.5];
const depthAt = uv => (uv[0] > 0.4 && uv[0] < 0.6 && uv[1] > 0.4 && uv[1] < 0.6) ? -10 : null;
const hit = marchRayDepth({ origin: [0, 0, -5], dir: [0, 0, -1], project, depthAt });
ok(hit.hit, '正对墙命中');
near(hit.distance, 5, 0.05, '命中距离解析 5');
near(hit.uv[0], 0.5, 0.01, '命中 uv 中心');
// 偏开墙 miss(回退)
const miss = marchRayDepth({ origin: [3, 0, -5], dir: [0.3, 0, -0.95], project, depthAt, maxDistance: 8 });
ok(!miss.hit, '偏开墙 miss');
// 出屏 miss
const off = marchRayDepth({ origin: [0, 0, -5], dir: [0.9, 0, -0.44], project, depthAt });
ok(!off.hit && off.reason === 'offscreen', '出屏 miss 标 offscreen');
// 厚度: 射线步长跳过薄墙后方超 thickness 不误命中
const thin = marchRayDepth({ origin: [0, 0, -5], dir: [0, 0, -1], project, depthAt,
  stepSize: 3, growth: 1, thickness: 0.1, steps: 4 });
ok(!thin.hit || thin.distance <= 5.1, '大步长不深穿误命中');
// 地面反射几何: origin 在地面上方, 反射方向打中远处立面 z=-20
const depth2 = uv => uv[1] > 0.45 ? -20 : null;
const refl = marchRayDepth({ origin: [0, -1, -5], dir: [0, 0.28, -0.96], project, depthAt: depth2, thickness: 2 });
ok(refl.hit, '反射射线命中立面');

// shader 结构: 步进/二分/回退分支/mip bias 在位
const fs = SSRShader.fragmentShader;
ok(fs.includes('uFallback') && fs.includes('edgeFade'), 'shader 回退链在位');
ok(fs.includes('bias') && fs.includes('rMask'), 'shader mip bias+粗糙掩码');
ok(SSRShader.uniforms.uRoughThreshold.value === 0.4, '粗糙阈值起始带 0.4');

console.log(`ssr-system: ${n} passed, 0 failed`);
