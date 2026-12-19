// particle-system + post-system 升级纯函数核单测: node tests/particle-post.test.mjs
import { mulberry32, lifecycleAlpha, sizeCurve, softFade, particlePreset,
  particleState, PARTICLE_PRESETS, accumulatedAlpha, smokeAlphaCap,
  smokeAlphaAudit, makeParticles } from '../adapters/threejs/systems/particle-system.js';
import { bloomThresholdFor, ssaoKernel, BLOOM_PRESETS, makePostChain } from '../adapters/threejs/systems/post-system.js';
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

// rng 确定性 + 值域
const r1 = mulberry32(42), r2 = mulberry32(42);
ok('rng deterministic', r1() === r2() && r1() === r2());
const r3 = mulberry32(1); let inRange = true;
for (let i = 0; i < 1000; i++) { const v = r3(); if (v < 0 || v >= 1) inRange = false; }
ok('rng range', inRange);

// 生命周期 alpha: 两端 0、中段 1
ok('alpha birth', near(lifecycleAlpha(0), 0));
ok('alpha mid', near(lifecycleAlpha(0.5), 1));
ok('alpha death', near(lifecycleAlpha(0.999), 0, 0.01));
ok('alpha monotone in', lifecycleAlpha(0.05) < lifecycleAlpha(0.1));

// 尺寸曲线
ok('size birth', near(sizeCurve(0), 0.4));
ok('size mid', near(sizeCurve(0.5), 1));
ok('size death', near(sizeCurve(1), 0.7));

// 软粒子淡出
ok('soft at surface', near(softFade(0, 1.2), 0));
ok('soft far', near(softFade(3, 1.2), 1));
ok('soft half', near(softFade(0.6, 1.2), 0.5));
ok('soft disabled', near(softFade(0, 0), 1));

// 预设完整性: 每预设字段齐全、参数有界
for (const [name, p] of Object.entries(PARTICLE_PRESETS)) {
  ok(`preset ${name} fields`, p.count > 0 && p.life > 0 && p.size > 0 &&
    p.opacity > 0 && p.opacity <= 1 && [0, 1, 2].includes(p.shape) &&
    ['normal', 'additive'].includes(p.blending) && p.drift.length === 3);
}
let threw = false; try { particlePreset('nope'); } catch { threw = true; }
ok('preset unknown throws', threw);
const cp = particlePreset('pollen'); cp.drift[0] = 99;
ok('preset copy isolation', PARTICLE_PRESETS.pollen.drift[0] !== 99);

// CPU 镜像: 周期性(time+life 同状态)、漂移方向、alpha 有界
const petal = particlePreset('petal');
const s0 = particleState(petal, [0, 5, 0], [0.3, 0.5, 0.5, 0.5], 2);
const s1 = particleState(petal, [0, 5, 0], [0.3, 0.5, 0.5, 0.5], 2 + petal.life);
ok('state periodic', near(s0.lifeT, s1.lifeT, 1e-9) && near(s0.pos[1], s1.pos[1], 0.2));
ok('petal falls', s0.pos[1] < 5);
const ember = particleState(particlePreset('ember'), [0, 0, 0], [0.5, 0.5, 0.5, 0.5], 1);
ok('ember rises', ember.pos[1] > 0);
let alphaBounded = true;
for (let t = 0; t < 30; t += 0.37)
  for (const name of Object.keys(PARTICLE_PRESETS)) {
    const st = particleState(particlePreset(name), [0, 0, 0], [0.7, 0.2, 0.9, 0.4], t);
    if (st.alpha < 0 || st.alpha > 1 || st.sizeMul <= 0) alphaBounded = false;
  }
ok('alpha/size bounded all presets', alphaBounded);

// bloom 阈值标定: 雪景高、夜景低、夹界
ok('bloom snow high', bloomThresholdFor({ mean: 0.9, p99: 1.4 }) > 1.4);
ok('bloom night low', bloomThresholdFor({ mean: 0.15, p99: 0.8 }) >= 0.84);
ok('bloom clamp hi', bloomThresholdFor({ mean: 5, p99: 9 }) === 1.6);
ok('bloom clamp lo', bloomThresholdFor({ mean: 0.01, p99: 0.1 }) === 0.7);
ok('bloom preset order', BLOOM_PRESETS.night.threshold < BLOOM_PRESETS.day.threshold &&
  BLOOM_PRESETS.day.threshold < BLOOM_PRESETS.snow.threshold);

// SSAO kernel: 半球(z≥0)、近密远疏、确定性
const k = ssaoKernel(16, 7);
ok('kernel count', k.length === 16);
ok('kernel hemisphere', k.every(v => v[2] >= 0));
const len = v => Math.hypot(...v);
ok('kernel near-dense', len(k[0]) < len(k[15]) && len(k[15]) <= 1.0001);
ok('kernel deterministic', JSON.stringify(ssaoKernel(16, 7)) === JSON.stringify(k));

// makePostChain MSAA: HDR RT 默认 samples=4(msaa 选项), msaa:0 时为 0。
// mock THREE/classes 只保留 makePostChain 实际触碰的面; WebGLRenderTarget
// 透传 options 并把 samples 落到实例属性(与真 Three 语义一致)。
class MockRT {
  constructor(w, h, options = {}) {
    this.width = w; this.height = h; this.options = options;
    this.samples = options.samples ?? 0;
    this.texture = {};
  }
  setSize(w, h) { this.width = w; this.height = h; }
}
class MockShaderPass {
  constructor(shader) {
    this.uniforms = Object.fromEntries(
      Object.entries(shader.uniforms).map(([k, v]) => [k, { value: v.value }]));
  }
}
const mockTHREE = {
  Vector2: class { constructor(x = 0, y = 0) { this.x = x; this.y = y; } },
  WebGLRenderTarget: MockRT,
  HalfFloatType: 'HalfFloat', LinearSRGBColorSpace: 'LinearSRGB', NoToneMapping: 'None',
};
const mockClasses = {
  EffectComposer: class { constructor(renderer, rt) { this.rt = rt; this.passes = []; }
    addPass(p) { this.passes.push(p); } setSize() {} render() {} },
  RenderPass: class { constructor(scene, camera) { this.scene = scene; this.camera = camera; } },
  ShaderPass: MockShaderPass,
  UnrealBloomPass: class { constructor(res, strength, radius, threshold) {
    this.resolution = res; this.strength = strength; this.radius = radius; this.threshold = threshold; } },
};
const mockRenderer = {
  toneMapping: null,
  getSize: v => { v.x = 800; v.y = 450; return v; },
  getPixelRatio: () => 1,
};
const postDefault = makePostChain(mockTHREE, mockRenderer, {}, {}, mockClasses, {});
ok('post hdrRT msaa default 4', postDefault.hdrRT.samples === 4);
const postNoMsaa = makePostChain(mockTHREE, mockRenderer, {}, {}, mockClasses, { msaa: 0 });
ok('post hdrRT msaa 0 off', postNoMsaa.hdrRT.samples === 0);

// 烟雾 alpha 饱和 (Autonomous8 T1 黑气球负对照): a=0.62/0.34 在
// 重叠 12 时累积近 1 实心; cap 反解后累积 <=0.85
ok('smoke accumulated saturates at 0.62x12',
  accumulatedAlpha(0.62, 12) > 0.99);
ok('smoke accumulated saturates at 0.34x12',
  accumulatedAlpha(0.34, 12) > 0.99);
ok('smoke cap keeps accumulated <=0.85',
  accumulatedAlpha(smokeAlphaCap(12), 12) <= 0.85 + 1e-9);
ok('smoke cap falls with overlap',
  smokeAlphaCap(24) < smokeAlphaCap(12)
    && smokeAlphaCap(12) < smokeAlphaCap(4));
ok('smoke audit rejects balloon alpha',
  !smokeAlphaAudit({ perParticleAlpha: 0.62, overlap: 12 }).ok);
ok('smoke audit accepts capped alpha',
  smokeAlphaAudit({ perParticleAlpha: smokeAlphaCap(12), overlap: 12 }).ok);
// makeParticles smoke 预设钳制: 名义 opacity 0.34 -> cap, 且报告
class MockGeo { setAttribute() {} }
class MockMat { constructor(o) { this.uniforms = o.uniforms; } }
const mockTHREE2 = {
  BufferGeometry: MockGeo,
  BufferAttribute: class { constructor(a, n) { this.array = a; this.itemSize = n; } },
  Sphere: class { constructor(c, r) { this.center = c; this.radius = r; } },
  Vector3: class { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
    add(v) { return new mockTHREE2.Vector3(this.x + v.x, this.y + v.y, this.z + v.z); }
    sub(v) { return new mockTHREE2.Vector3(this.x - v.x, this.y - v.y, this.z - v.z); }
    multiplyScalar(s) { return new mockTHREE2.Vector3(this.x * s, this.y * s, this.z * s); }
    length() { return Math.hypot(this.x, this.y, this.z); } },
  Vector2: class { constructor(x, y) { this.x = x; this.y = y; } set(x, y) { this.x = x; this.y = y; } },
  Color: class { constructor(c) { this.c = c; } },
  ShaderMaterial: MockMat,
  Points: class { constructor(g, m) { this.geometry = g; this.material = m; this.userData = {}; } },
  NormalBlending: 1, AdditiveBlending: 2,
};
const smokeSys = makeParticles(mockTHREE2, 'smoke', { count: 10 });
ok('smoke preset opacity clamped to cap',
  smokeSys.alphaAudit.clamped === true
    && smokeSys.effectiveOpacity <= smokeAlphaCap(12) + 1e-9
    && accumulatedAlpha(smokeSys.effectiveOpacity, 12) <= 0.85 + 1e-9);
const pollenSys = makeParticles(mockTHREE2, 'pollen', { count: 10 });
ok('non-smoke preset not clamped',
  pollenSys.alphaAudit === null && pollenSys.effectiveOpacity === 0.75);

console.log(`particle-post: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
