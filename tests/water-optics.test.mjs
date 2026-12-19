// water-system 光学深挖纯函数核单测(spec §18, 零依赖 node)
// 焦散聚焦度/体积散射 HG/Snell 窗/色散 Cauchy/水下光场/精确 Fresnel
import assert from 'node:assert';
import { WATER_IOR, WATER_N_RGB, CRITICAL_ANGLE, iorAtWavelength,
  fresnelExact, fresnelSchlick, snellWindow, hgPhase, hgPhaseNorm,
  inScatterFactor, causticIrradiance, gerstnerJacobian,
  underwaterLightField, dispersionFactors, waveComponent, SIGMA_PRESETS }
  from '../adapters/threejs/systems/water-system.js';

let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const near = (a, b, eps, m) => ok(Math.abs(a - b) < eps, `${m}: ${a} vs ${b}`);

// 色散 Cauchy: 实测锚点 n(656)=1.3311, n(589)=1.3330, n(486)=1.3371
near(iorAtWavelength(656), 1.3311, 0.0006, 'n red measured');
near(iorAtWavelength(589), 1.3330, 0.0006, 'n sodium measured');
near(iorAtWavelength(486), 1.3371, 0.0006, 'n blue measured');
ok(WATER_N_RGB[0] < WATER_N_RGB[1] && WATER_N_RGB[1] < WATER_N_RGB[2], 'n RGB order');
ok(WATER_N_RGB[2] - WATER_N_RGB[0] > 0.004 && WATER_N_RGB[2] - WATER_N_RGB[0] < 0.009,
   'delta n physical magnitude');
// 色散偏移因子: R 负 B 正, 物理倍率时量级 ~0.01
const df1 = dispersionFactors(1), df6 = dispersionFactors(6);
ok(df1[0] < 0 && df1[2] > 0 && Math.abs(df1[1]) < 1e-9, 'dispersion sign');
ok(Math.abs(df1[0]) < 0.02 && Math.abs(df6[0]) > 0.04, 'dispersion exaggeration scale');

// 临界角与 Snell 窗
near(CRITICAL_ANGLE * 180 / Math.PI, 48.61, 0.05, 'critical angle deg');
const w0 = snellWindow(0);
ok(w0.inside && Math.abs(w0.thetaAir) < 1e-9, 'snell center');
near(w0.compression, WATER_IOR, 0.01, 'snell compression center = n');
const w40 = snellWindow(40 * Math.PI / 180);
ok(w40.inside && w40.thetaAir > 55 * Math.PI / 180, 'snell 40->~59deg');
ok(w40.compression > w0.compression, 'compression grows to edge');
const wEdge = snellWindow(48 * Math.PI / 180);
ok(wEdge.inside && wEdge.compression > 4, 'edge compression diverges');
const wOut = snellWindow(55 * Math.PI / 180);
ok(!wOut.inside && wOut.fresnel === 1, 'outside TIR');
ok(snellWindow(30 * Math.PI / 180).fresnel < 0.05, 'window interior low fresnel');
ok(snellWindow(47 * Math.PI / 180).fresnel > 0.25, 'near edge fresnel rises');

// 精确 Fresnel: 空气→水正入射=F0, 与 Schlick 量级一致; 水→空气超临界=1
near(fresnelExact(1, 1, WATER_IOR), 0.0204, 0.001, 'exact F0');
near(fresnelExact(0.5, 1, WATER_IOR), fresnelSchlick(0.5), 0.02, 'exact~schlick 60deg');
ok(fresnelExact(Math.cos(50 * Math.PI / 180), WATER_IOR, 1) === 1, 'TIR exact');
ok(fresnelExact(Math.cos(80 * Math.PI / 180), 1, WATER_IOR) > 0.3, 'grazing high');

// HG 相位: 前向峰值 >> 各向同性 >> 后向; g=0 退化各向同性
near(hgPhaseNorm(0.3, 0), 1, 1e-9, 'hg g=0 isotropic');
ok(hgPhaseNorm(1, 0.85) > 20, 'hg forward peak');
ok(hgPhaseNorm(-1, 0.85) < 0.1, 'hg backward weak');
ok(hgPhaseNorm(0.9, 0.85) > hgPhaseNorm(0, 0.85), 'hg monotonic forward');
// 数值积分归一化 ∫p dΩ=1(高斯-勒让德粗积, 对数加密前向峰)
{
  let s = 0; const N = 20000;
  for (let i = 0; i < N; i++) { const mu = -1 + 2 * (i + 0.5) / N;
    s += hgPhase(mu, 0.85) * 2 * Math.PI * (2 / N); }
  near(s, 1, 0.03, 'hg normalized integral');
}

// 单次散射内散射: 红通道饱和快(1-exp(-σt L) 大)但渐近 σs/σt 小
// (吸收强), 故体积色偏蓝; L→∞ 趋 σs/σt
const isf = inScatterFactor(SIGMA_PRESETS.clear, 0.045, 3);
ok(isf[0] / (0.045 / 0.445) > isf[2] / (0.045 / 0.065), 'inscatter red saturates first');
ok(isf[2] > isf[0], 'inscatter asymptote blue-dominant');
const isfInf = inScatterFactor(SIGMA_PRESETS.clear, 0.045, 1e4);
near(isfInf[0], 0.045 / (0.40 + 0.045), 1e-6, 'inscatter asymptote sigmaS/sigmaT');
ok(inScatterFactor(SIGMA_PRESETS.clear, 0.045, 0).every(v => v === 0), 'inscatter zero path');

// 焦散聚焦度: detJ<1 亮、>1 暗、奇点 clamp
near(causticIrradiance(1), 1, 1e-9, 'caustic det=1');
ok(causticIrradiance(0.5) === 2, 'caustic focus gain');
ok(causticIrradiance(2) === 0.5, 'caustic stretch dark');
ok(causticIrradiance(0.01) === 3.2, 'caustic clamp');
// Gerstner 雅可比: 无波=1, 存在压缩区 det<1 与拉伸区 det>1, 陡波可折叠
const waves = [waveComponent(6.5, 0.03, 35, 2.6, 0.55),
               waveComponent(2.6, 0.016, 73, 2.6, 0.45)];
near(gerstnerJacobian([], [0, 0], 0), 1, 1e-9, 'jacobian flat');
let mn = 9, mx = -9;
for (let x = -8; x <= 8; x += 0.25) for (let z = -8; z <= 8; z += 0.25) {
  const d = gerstnerJacobian(waves, [x, z], 1.3); mn = Math.min(mn, d); mx = Math.max(mx, d); }
// 池塘缓波宏观雅可比仅 ±3% 量级(实测 0.967..1.033): 焦散聚焦主要来自
// 中尺度法线场而非长波, 这是 C1 亮网尺度须匹配中波波长的依据(spec §18.1)
ok(mn < 0.98 && mx > 1.02, `jacobian focus/stretch range ${mn.toFixed(3)}..${mx.toFixed(3)}`);
const steep = [waveComponent(2, 0.35, 0, 5, 1)];
ok(Math.min(...Array.from({ length: 41 }, (_, i) =>
  gerstnerJacobian(steep, [i * 0.1, 0], 0))) < 0, 'jacobian fold when oversteep');

// 水下光场: 深度衰减红先消失, 上行<<下行, 水平居中
const lf5 = underwaterLightField(5), lf20 = underwaterLightField(20);
ok(lf5.down[0] < lf5.down[1] && lf5.down[1] < lf5.down[2], 'lightfield red first');
ok(lf20.down[2] < lf5.down[2], 'lightfield depth decay');
ok(lf5.up[2] < lf5.horizontal[2] && lf5.horizontal[2] < lf5.down[2], 'lightfield angular order');
near(underwaterLightField(0).down[2], 1, 1e-9, 'lightfield surface =1');

console.log(`water-optics.test PASS ${n}/${n}`);
