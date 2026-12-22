// particle-system.js @approx — GPU 粒子生成件: 解析运动(零 CPU 更新) + 分层特效 + 软粒子
// 机制: 每粒子只存 origin + aSeed(phase,rand×3), 位置在顶点着色器由 (seed,time) 解析求值:
//   lifeT = fract(time/life + phase); pos = origin + drift*age + sway(sin) + fall/rise;
//   alpha = 生命周期淡入淡出 × 闪烁; size 随 lifeT 生长/收缩。CPU 每帧只更新 uTime 一个 uniform。
// 分层: makeParticleLayers 把 back/mid/front 三层(大小/不透明度/速度梯度)组装, 视差由真实深度产生,
//   不是贴图层; 近层大而淡、远层小而密, 同一风场参数共享保证运动一致。
// 软粒子: 采样深度预通道纹理(post-system makePostChain 暴露 depthTexture), 粒子与场景表面
//   距离 < softRange 时淡出, 治粒子穿插地面的硬边。无深度纹理时自动退化为普通粒子。
// 诚实边界: 点精灵无速度拉伸(雨丝/火花拖尾做不了, 需 quad 实例化); 无粒子间碰撞/地面堆积;
//   透明排序靠深度测试+不写深度, 密集叠加会过亮(additive 预设已压 opacity); SwiftShader 帧时间未测。
// 纯函数核可 node 单测(与 shader 同公式的 CPU 镜像), THREE 由调用方注入。

// ---- 纯函数核 ----
export const mulberry32 = seed => () => {
  seed |= 0; seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
export const clamp01 = x => Math.max(0, Math.min(1, x));
export const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// 生命周期 alpha: fadeIn 内升、fadeOut 前降, 中段恒 1。lifeT∈[0,1)
export const lifecycleAlpha = (lifeT, fadeIn = 0.15, fadeOut = 0.3) =>
  smoothstep(0, fadeIn, lifeT) * (1 - smoothstep(1 - fadeOut, 1, lifeT));
// 尺寸曲线: 出生 growFrom 倍 → 中段 1 → 死亡 shrinkTo 倍
export const sizeCurve = (lifeT, growFrom = 0.4, shrinkTo = 0.7) =>
  lifeT < 0.5 ? growFrom + (1 - growFrom) * smoothstep(0, 0.5, lifeT)
              : 1 + (shrinkTo - 1) * smoothstep(0.5, 1, lifeT);
// 软粒子淡出因子: dist=场景表面与粒子的视距差(>0 粒子在表面前), <softRange 线性淡出
export const softFade = (dist, softRange) => softRange <= 0 ? 1 : clamp01(dist / softRange);

// 体积烟雾 alpha 饱和 (Autonomous8 T1 黑烟羽成巨型黑气球):
// 单粒子 alpha a、视线方向重叠数 N 时累积 alpha A=1-(1-a)^N。
// a=0.62/N=12 时 A≈1.0 实心团, 内部流动不可见、边缘光滑椭圆;
// 降到 0.34 仍 A≈0.99。病灶不在单粒子 alpha 数值大小感, 在
// 累积饱和。起始上限 (tuned): 累积 A<=0.85, 单粒子 a<=0.35;
// 给定预期重叠数反解单粒子 cap, 超 cap 在 makeParticles 钳制
// 并报告, 不靠作者凭感觉调 alpha。边缘侵蚀 (片元噪声) 是
// 第二杠杆, 不能替代累积上限 (饱和区侵蚀只毛边不透内部)。
export const SMOKE_ALPHA_LIMITS = { maxAccumulated: 0.85, maxPerParticle: 0.35 };
export const accumulatedAlpha = (perParticle, overlap) =>
  1 - Math.pow(1 - clamp01(perParticle), Math.max(0, overlap));
export function smokeAlphaCap(overlap,
    maxAccumulated = SMOKE_ALPHA_LIMITS.maxAccumulated) {
  const n = Math.max(1, overlap);
  return Math.min(SMOKE_ALPHA_LIMITS.maxPerParticle,
    1 - Math.pow(1 - clamp01(maxAccumulated), 1 / n));
}
export function smokeAlphaAudit({ perParticleAlpha, overlap,
    maxAccumulated = SMOKE_ALPHA_LIMITS.maxAccumulated } = {}) {
  const cap = smokeAlphaCap(overlap, maxAccumulated);
  const accumulated = accumulatedAlpha(perParticleAlpha, overlap);
  return { perParticleAlpha, overlap, cap: +cap.toFixed(4),
    accumulated: +accumulated.toFixed(4), maxAccumulated,
    ok: perParticleAlpha <= cap + 1e-9
      && accumulated <= maxAccumulated + 1e-9 };
}

// 预设: 运动/外观参数表。drift 世界单位/秒, swayAmp 世界单位, size 世界单位(直径),
// shape: 0 圆盘 1 花瓣椭圆(带旋转) 2 菱形火花; blending: 'normal'|'additive'
export const PARTICLE_PRESETS = {
  pollen:  { count: 900,  life: 14, drift: [0.35, 0.05, 0.12], swayAmp: 0.55, swayFreq: 0.5,
             size: 0.055, colorA: 0xfff6d8, colorB: 0xffe9a8, opacity: 0.75, shape: 0,
             blending: 'normal', twinkle: 0.35, fadeIn: 0.2, fadeOut: 0.35 },
  petal:   { count: 420,  life: 11, drift: [0.7, -0.32, 0.25], swayAmp: 0.9, swayFreq: 0.9,
             size: 0.16, colorA: 0xffd7e6, colorB: 0xfff1f5, opacity: 0.95, shape: 1,
             blending: 'normal', twinkle: 0, fadeIn: 0.08, fadeOut: 0.25 },
  firefly: { count: 260,  life: 9,  drift: [0.15, 0.08, 0.1], swayAmp: 1.1, swayFreq: 0.7,
             size: 0.09, colorA: 0xd8ff9a, colorB: 0x9fe870, opacity: 0.9, shape: 0,
             blending: 'additive', twinkle: 1, fadeIn: 0.25, fadeOut: 0.4 },
  snow:    { count: 2400, life: 16, drift: [0.4, -0.85, 0.15], swayAmp: 0.7, swayFreq: 0.8,
             size: 0.07, colorA: 0xffffff, colorB: 0xe8f1ff, opacity: 0.9, shape: 0,
             blending: 'normal', twinkle: 0.15, fadeIn: 0.1, fadeOut: 0.2 },
  ember:   { count: 500,  life: 4.5, drift: [0.25, 1.15, 0.05], swayAmp: 0.35, swayFreq: 1.6,
             size: 0.06, colorA: 0xffc46b, colorB: 0xff6a2a, opacity: 0.85, shape: 2,
             blending: 'additive', twinkle: 0.7, fadeIn: 0.05, fadeOut: 0.55 },
  dust:    { count: 700,  life: 20, drift: [0.08, 0.02, 0.05], swayAmp: 0.3, swayFreq: 0.3,
             size: 0.04, colorA: 0xfff2dd, colorB: 0xe8dcc4, opacity: 0.5, shape: 0,
             blending: 'normal', twinkle: 0.25, fadeIn: 0.3, fadeOut: 0.4 },
  // 烟羽/蒸汽柱: 大软团上升扩散。opacity 名义值故意高于 cap,
  // makeParticles 按 expectedOverlap 反解 cap 钳制 (见
  // SMOKE_ALPHA_LIMITS); 场景重叠数不同传 expectedOverlap 覆盖。
  smoke:   { count: 260,  life: 9, drift: [0.25, 1.1, 0.05], swayAmp: 0.5, swayFreq: 0.35,
             size: 1.6, colorA: 0x2a2d30, colorB: 0x8a9096, opacity: 0.34, shape: 0,
             blending: 'normal', twinkle: 0, fadeIn: 0.12, fadeOut: 0.45,
             expectedOverlap: 12, maxAccumulatedAlpha: 0.85 },
};
export const particlePreset = name => {
  const p = PARTICLE_PRESETS[name];
  if (!p) throw new Error('unknown particle preset: ' + name);
  return { ...p, drift: [...p.drift] };
};

// CPU 镜像: 与顶点着色器同公式, 供单测与审计(位置/alpha/尺寸随时间)
export function particleState(preset, origin, seed4, time) {
  const [phase, r1, r2, r3] = seed4;
  const lifeT = ((time / preset.life + phase) % 1 + 1) % 1;
  const age = lifeT * preset.life;
  const swayPh = r1 * Math.PI * 2;
  const pos = [
    origin[0] + preset.drift[0] * age * (0.6 + 0.8 * r2)
      + Math.sin(time * preset.swayFreq + swayPh) * preset.swayAmp * lifeT,
    origin[1] + preset.drift[1] * age * (0.7 + 0.6 * r3)
      + Math.sin(time * preset.swayFreq * 0.83 + swayPh * 1.7) * preset.swayAmp * 0.45 * lifeT,
    origin[2] + preset.drift[2] * age * (0.6 + 0.8 * r1)
      + Math.cos(time * preset.swayFreq * 0.91 + swayPh) * preset.swayAmp * 0.8 * lifeT,
  ];
  const tw = 1 - preset.twinkle * 0.5 * (0.5 + 0.5 * Math.sin(time * (2 + r2 * 3) + swayPh * 3));
  return { lifeT, pos, alpha: lifecycleAlpha(lifeT, preset.fadeIn, preset.fadeOut) * tw,
           sizeMul: sizeCurve(lifeT) * (0.6 + 0.8 * r3) };
}

// ---- GPU 粒子 ----
const VERT = `
attribute vec4 aSeed;
uniform float uTime, uLife, uSwayAmp, uSwayFreq, uSize, uPixelRatio, uTwinkle, uFadeIn, uFadeOut;
uniform vec3 uDrift;
varying float vAlpha; varying float vMix; varying float vRot; varying float vViewZ;
float sstep(float a, float b, float x){ float t = clamp((x-a)/(b-a), 0.0, 1.0); return t*t*(3.0-2.0*t); }
void main(){
  float phase = aSeed.x, r1 = aSeed.y, r2 = aSeed.z, r3 = aSeed.w;
  float lifeT = fract(uTime / uLife + phase);
  float age = lifeT * uLife;
  float swayPh = r1 * 6.2831853;
  vec3 pos = position;
  pos.x += uDrift.x * age * (0.6 + 0.8*r2) + sin(uTime*uSwayFreq + swayPh) * uSwayAmp * lifeT;
  pos.y += uDrift.y * age * (0.7 + 0.6*r3) + sin(uTime*uSwayFreq*0.83 + swayPh*1.7) * uSwayAmp*0.45 * lifeT;
  pos.z += uDrift.z * age * (0.6 + 0.8*r1) + cos(uTime*uSwayFreq*0.91 + swayPh) * uSwayAmp*0.8 * lifeT;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  vViewZ = -mv.z;
  float sizeMul = (lifeT < 0.5 ? mix(0.4, 1.0, sstep(0.0,0.5,lifeT))
                               : mix(1.0, 0.7, sstep(0.5,1.0,lifeT))) * (0.6 + 0.8*r3);
  gl_PointSize = uSize * sizeMul * uPixelRatio * 900.0 / max(vViewZ, 0.1);
  float tw = 1.0 - uTwinkle*0.5*(0.5 + 0.5*sin(uTime*(2.0+r2*3.0) + swayPh*3.0));
  vAlpha = sstep(0.0, uFadeIn, lifeT) * (1.0 - sstep(1.0-uFadeOut, 1.0, lifeT)) * tw;
  vMix = r2; vRot = swayPh + uTime * (0.4 + r1);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
precision highp float;
uniform vec3 uColorA, uColorB;
uniform float uOpacity, uShape, uSoftRange, uNear, uFar;
uniform sampler2D tDepth; uniform vec2 uResolution; uniform float uHasDepth;
varying float vAlpha; varying float vMix; varying float vRot; varying float vViewZ;
float linZ(float d){ return (2.0*uNear*uFar) / (uFar + uNear - (d*2.0-1.0)*(uFar-uNear)); }
void main(){
  vec2 pc = gl_PointCoord - 0.5;
  float fall;
  if (uShape > 1.5) {            // 菱形火花
    fall = 1.0 - (abs(pc.x) + abs(pc.y)) * 2.0;
  } else if (uShape > 0.5) {     // 花瓣椭圆(旋转)
    float c = cos(vRot), s = sin(vRot);
    vec2 q = mat2(c,-s,s,c) * pc;
    fall = 1.0 - length(q * vec2(1.6, 2.6)) * 2.0;
  } else {                        // 圆盘软边
    fall = 1.0 - length(pc) * 2.0;
  }
  if (fall <= 0.0) discard;
  float a = smoothstep(0.0, 0.55, fall) * vAlpha * uOpacity;
  if (uHasDepth > 0.5 && uSoftRange > 0.0) {
    float sceneZ = linZ(dot(texture2D(tDepth, gl_FragCoord.xy / uResolution), vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0))); // RGBADepthPacking 全通道解包, 与 post-system readDepth 同口径 (2026-12-22 修: 旧 .x 单通道+反转是错的)
    a *= clamp((sceneZ - vViewZ) / uSoftRange, 0.0, 1.0);
  }
  if (a < 0.003) discard;
  gl_FragColor = vec4(mix(uColorA, uColorB, vMix), a);
}`;

// area: {min:[x,y,z], max:[x,y,z]} 出生盒; seed 固定可复现
export function makeParticles(THREE, presetName, {
  area = { min: [-20, 0.3, -20], max: [20, 6, 20] }, seed = 1, count = null,
  sizeMul = 1, opacityMul = 1, softRange = 1.2, overrides = {},
  expectedOverlap = null, maxAccumulatedAlpha = null,
} = {}) {
  const p = { ...particlePreset(presetName), ...overrides };
  // 烟雾类预设 (带 expectedOverlap) 累积 alpha 钳制: 有效
  // opacity 不超过 cap, 钳制事实经 alphaAudit 报告不静默。
  const overlap = expectedOverlap ?? p.expectedOverlap ?? null;
  const maxAcc = maxAccumulatedAlpha ?? p.maxAccumulatedAlpha
    ?? SMOKE_ALPHA_LIMITS.maxAccumulated;
  const rawOpacity = p.opacity * opacityMul;
  const alphaAudit = overlap === null ? null
    : { ...smokeAlphaAudit({ perParticleAlpha: rawOpacity,
        overlap, maxAccumulated: maxAcc }),
        clamped: rawOpacity > smokeAlphaCap(overlap, maxAcc) };
  const effectiveOpacity = alphaAudit
    ? Math.min(rawOpacity, alphaAudit.cap) : rawOpacity;
  const n = count ?? p.count;
  const rnd = mulberry32(seed);
  const pos = new Float32Array(n * 3), sd = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++)
      pos[i * 3 + k] = area.min[k] + rnd() * (area.max[k] - area.min[k]);
    sd.set([rnd(), rnd(), rnd(), rnd()], i * 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(sd, 4));
  geo.boundingSphere = new THREE.Sphere(
    new THREE.Vector3(...area.min).add(new THREE.Vector3(...area.max)).multiplyScalar(0.5),
    new THREE.Vector3(...area.max).sub(new THREE.Vector3(...area.min)).length());
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
    blending: p.blending === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 }, uLife: { value: p.life },
      uDrift: { value: new THREE.Vector3(...p.drift) },
      uSwayAmp: { value: p.swayAmp }, uSwayFreq: { value: p.swayFreq },
      uSize: { value: p.size * sizeMul }, uPixelRatio: { value: 1 },
      uTwinkle: { value: p.twinkle }, uFadeIn: { value: p.fadeIn }, uFadeOut: { value: p.fadeOut },
      uColorA: { value: new THREE.Color(p.colorA) }, uColorB: { value: new THREE.Color(p.colorB) },
      uOpacity: { value: effectiveOpacity }, uShape: { value: p.shape },
      tDepth: { value: null }, uHasDepth: { value: 0 },
      uSoftRange: { value: softRange }, uNear: { value: 0.1 }, uFar: { value: 600 },
      uResolution: { value: new THREE.Vector2(800, 450) },
    },
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.userData.noDepth = true; // 深度预通道跳过(不给自己写深度)
  return {
    points, preset: p, alphaAudit, effectiveOpacity,
    update(time) { mat.uniforms.uTime.value = time; },
    setDepthTexture(tex, camera, w, h, pixelRatio = 1) {
      mat.uniforms.tDepth.value = tex;
      mat.uniforms.uHasDepth.value = tex ? 1 : 0;
      mat.uniforms.uNear.value = camera.near; mat.uniforms.uFar.value = camera.far;
      mat.uniforms.uResolution.value.set(w * pixelRatio, h * pixelRatio);
      mat.uniforms.uPixelRatio.value = pixelRatio;
    },
  };
}

// 分层特效: layers=[{preset, area, seed, count, sizeMul, opacityMul, softRange, overrides}]
// 典型三层: back 小而密 / mid 主层 / front 大而淡(近镜头氛围), 共享 update(time)
export function makeParticleLayers(THREE, layers) {
  const group = new THREE.Group();
  const parts = layers.map(l => {
    const sys = makeParticles(THREE, l.preset, l);
    group.add(sys.points);
    return sys;
  });
  return {
    group, parts,
    update(time) { for (const s of parts) s.update(time); },
    setDepthTexture(tex, camera, w, h, pr) {
      for (const s of parts) s.setDepthTexture(tex, camera, w, h, pr);
    },
  };
}
