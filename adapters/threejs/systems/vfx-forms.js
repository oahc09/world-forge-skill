// vfx-forms @approx PARTIAL
// Unity VFX round5 (2026-12-20) 形态表示层: 四道主体从 billboard/
// 贴图盘/条带/图标水晶换成实体形态表示。原理见
// spec/particles-and-post.md §1.10 形态表示判据。
// 组装包内件: forms/sdf-form(lobe 场计划)、systems/organic-surface
// (membrane 花瓣/火舌)、systems/branch-curve(平行移动标架管 +
// Murray 半径)、systems/thickness-volume(jade 透射光核)。
// 新写理由: 火球侵蚀壳 shader / 传送门隧道几何 / 闪电芯晕管 /
// 治愈花芽组合在包内无现成件, 属 VFX 形态层通用机制沉淀于此。
// 每道两个实体变体 (B/C), A=现粒子配方在 vfx-recipes。
// update(t) 为 t 纯函数 (scrub 一致); THREE 由调用方注入。
import { membraneGeometry, membraneMaterial } from './organic-surface.js';
import { parallelTransportFrames, murrayRadii } from './branch-curve.js';
import { makeThicknessMaterial } from './thickness-volume.js';
import { assetPlan, makeEmberTexture, fracturedShardGeometry }
  from './asset-detail.js';

export const VFX_FORM_VARIANTS = {
  explosion: ['particles', 'shell', 'hybrid', 'mix-shell', 'mix-crack'],
  portal: ['disc', 'tunnel', 'ribbon', 'mix-rings', 'mix-helix'],
  lightning: ['strip', 'tube', 'hybrid', 'mix-halo', 'mix-nodes'],
  heal: ['crystal', 'bud', 'core-ribbon', 'mix-bud', 'mix-ribbon'],
};
// blind1 后混合路线 (2026-12-20): 纯换形态输给旧形态 (熔岩球/卡通
// 贴纸盘/霓虹管/塑料白菜), mix-* = 旧形态成立部分为主体 + 新实体
// 只做内层破碎核/纵深/细晕/透瓣, 配套粒子层保留见 demo HIDE 表。

function rng(seed) { let s = (seed >>> 0) || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const clamp01 = v => v === Infinity ? 1 : v === -Infinity ? 0
  : Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
const smooth = (a, b, x) => {
  const t = b > a ? clamp01((x - a) / (b - a)) : (x >= b ? 1 : 0);
  return t * t * (3 - 2 * t); };

const NOISE_GLSL = `
float hash13(vec3 p){ p = fract(p * 0.3183099 + vec3(0.1, 0.17, 0.13));
  p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise3(vec3 p){ vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x),
                 mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x),
                 mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm3(vec3 p){ float v = 0.0, a = 0.55;
  for (int i = 0; i < 4; i++){ v += a * vnoise3(p); p = p * 2.17 + 11.3; a *= 0.55; }
  return v; }`;

// ================= 爆炸: SDF lobe 融合 + 噪声侵蚀体积壳 =================
// lobe 计划 = sdf-form 基元表 (sphere 中心/半径/k), 壳位移场与
// SDF smooth-min 同族: 方向高斯隆起近似融合面, 声明为近似而非
// 真等值面提取 (真提取走 forms/sdf-form buildSdfForm, 静态形)。
export function fireballShellPlan(seed = 42) {
  const rnd = rng(seed * 7919 + 13);
  const lobes = [{ c: [0, 0.12, 0], r: 0.78, heat: 1 }];
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2, e = (rnd() - 0.32) * 1.5;
    const d = 0.52 + rnd() * 0.34;
    lobes.push({ c: [Math.cos(a) * Math.cos(e) * d, Math.sin(e) * d + 0.1,
      Math.sin(a) * Math.cos(e) * d], r: 0.3 + rnd() * 0.3,
      heat: 0.55 + rnd() * 0.45 });
  }
  // 方向性喷射: 5 个锥向 (上/斜上为主, 非各向同性圆团)
  const jets = [];
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 + rnd() * 0.7;
    const tilt = 0.35 + rnd() * 0.55;
    jets.push({ dir: [Math.cos(a) * Math.sin(tilt), Math.cos(tilt),
      Math.sin(a) * Math.sin(tilt)], len: 0.7 + rnd() * 0.6 });
  }
  return { lobes, jets, k: 0.34 };
}

const SHELL_VERT = `
uniform float uTime; uniform float uGrow; uniform vec4 uLobes[10];
varying vec3 vDir; varying float vDisp; varying vec3 vN; varying vec3 vW;
${''}
float hash13v(vec3 p){ p = fract(p * 0.3183099 + vec3(0.1,0.17,0.13));
  p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise3v(vec3 p){ vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13v(i), hash13v(i+vec3(1,0,0)), f.x),
                 mix(hash13v(i+vec3(0,1,0)), hash13v(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash13v(i+vec3(0,0,1)), hash13v(i+vec3(1,0,1)), f.x),
                 mix(hash13v(i+vec3(0,1,1)), hash13v(i+vec3(1,1,1)), f.x), f.y), f.z); }
float fbm3v(vec3 p){ float v = 0.0, a = 0.55;
  for (int i = 0; i < 4; i++){ v += a * vnoise3v(p); p = p * 2.17 + 11.3; a *= 0.55; }
  return v; }
void main(){
  vec3 dir = normalize(position);
  float disp = (fbm3v(dir * 2.3 + vec3(0.0, -uTime * 0.55, 0.0) + 4.7) - 0.5) * 0.52;
  for (int i = 0; i < 10; i++){
    vec3 lc = uLobes[i].xyz;
    float d = distance(dir, normalize(lc + vec3(0.0, 0.001, 0.0)));
    disp += exp(-d * d * 3.4) * uLobes[i].w * 0.30;
  }
  disp += max(dir.y, 0.0) * 0.10;
  vDisp = disp;
  vDir = dir;
  vec3 p = position * (1.0 + disp) * uGrow;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * dir);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const SHELL_FRAG = `
precision highp float;
uniform float uTime; uniform float uAlpha; uniform float uSeed;
uniform float uErode; uniform float uFrag; uniform float uBoost;
uniform float uCore;
varying vec3 vDir; varying float vDisp; varying vec3 vN; varying vec3 vW;
${NOISE_GLSL}
vec3 ramp(float t){
  vec3 c = mix(vec3(0.05, 0.008, 0.002), vec3(0.55, 0.05, 0.004), smoothstep(0.0, 0.38, t));
  c = mix(c, vec3(1.0, 0.32, 0.03), smoothstep(0.38, 0.62, t));
  c = mix(c, vec3(1.0, 0.72, 0.22), smoothstep(0.62, 0.85, t));
  c = mix(c, vec3(1.0, 0.96, 0.82), smoothstep(0.85, 1.0, t));
  return c;
}
void main(){
  float n = fbm3(vDir * 3.6 + vec3(uSeed, -uTime * 0.8, uSeed * 0.7));
  float n2 = fbm3(vDir * 7.5 - vec3(0.0, uTime * 1.3, 0.0) + uSeed * 2.0);
  vec3 V = normalize(cameraPosition - vW);
  float ndv = abs(dot(normalize(vN), V));
  // final 爆心高光结构 (uCore=0 旧路径逐位不变): 朝向爆心的亮核 +
  // 火舌翻滚明暗分区 (噪声对比拉开, 非均匀团/非中心死暗)
  float coreK = uCore * pow(ndv, 2.4);
  float temp = clamp(0.26 + vDisp * 1.05 - (n - 0.5) * 0.85 - (n2 - 0.5) * 0.4
    + max(-vDir.y, 0.0) * 0.16
    + coreK * 0.66 - uCore * (n - 0.5) * 0.55 - uCore * (n2 - 0.5) * 0.5,
    0.0, 1.0);
  float erode = smoothstep(0.44 + uErode, 0.68 + uErode,
    n * 0.72 + vDisp * 0.55 + 0.30);
  // 碎裂: 高频胞格噪声切出间隙 (lobe 分离感, mix-crack 主用)
  float cell = fbm3(vDir * 8.5 + uSeed * 3.1);
  erode *= mix(1.0, smoothstep(0.30, 0.52, cell), uFrag);
  erode = mix(erode, max(erode, coreK * 0.8), uCore);
  float a = erode * pow(ndv, 0.85) * uAlpha;
  vec3 col = ramp(temp) * (0.75 + temp * 0.9) * uBoost
    * (1.0 + coreK * 1.9);
  gl_FragColor = vec4(col * a, a);
}`;

const SMOKE_FRAG = `
precision highp float;
uniform float uTime; uniform float uAlpha; uniform float uSeed;
uniform float uLift;
varying vec3 vDir; varying float vDisp; varying vec3 vN; varying vec3 vW;
${NOISE_GLSL}
void main(){
  float n = fbm3(vDir * 2.9 + vec3(uSeed * 1.7, -uTime * 0.42, 0.0));
  float cover = smoothstep(0.24, 0.54, n + vDir.y * 0.38);
  vec3 V = normalize(cameraPosition - vW);
  float ndv = abs(dot(normalize(vN), V));
  // final 烟心提亮分层 (uLift=0 旧路径): 中心烟退让露爆心, 烟体
  // 受火光暖染提亮 (暗外絮/亮内芯分层, 非死暗糊烟球)
  float a = cover * pow(ndv, 2.0) * uAlpha
    * (1.0 - uLift * pow(ndv, 2.0) * 0.52);
  // 暗冷烟与晚霞暖橙分离: 蓝灰暗部 + 底部受火光的暖边
  vec3 col = vec3(0.010, 0.014, 0.028) * (0.7 + n * 0.9);
  col += vec3(0.30, 0.09, 0.015) * pow(max(-vDir.y, 0.0), 2.0) * 0.55;
  col += vec3(0.03, 0.045, 0.09) * pow(1.0 - ndv, 2.0) * 0.5;
  col += uLift * (vec3(0.13, 0.055, 0.018) * (0.35 + n)
    + vec3(0.2, 0.07, 0.012) * pow(1.0 - ndv, 1.6));
  gl_FragColor = vec4(col * a, a);
}`;

export function makeFireballShell(THREE, { variant = 'hybrid', seed = 42, asset = 'base' } = {}) {
  const aPlan = assetPlan(asset);
  const mix = variant.startsWith('mix');
  const crack = variant === 'mix-crack';
  const plan = fireballShellPlan(seed);
  const group = new THREE.Group();
  const lobeVecs = plan.lobes.map(l => {
    const len = Math.hypot(...l.c) || 1;
    return new THREE.Vector4(l.c[0] / len, l.c[1] / len, l.c[2] / len,
      l.heat * l.r);
  });
  const mkShell = (frag, radius, order, alpha, erode = 0, fragK = 0) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: SHELL_VERT, fragmentShader: frag,
      transparent: true, depthWrite: false, side: THREE.FrontSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uTime: { value: 0 }, uGrow: { value: 1 },
        uAlpha: { value: alpha }, uSeed: { value: seed * 0.37 },
        uErode: { value: erode }, uFrag: { value: fragK },
        uBoost: { value: 1 }, uCore: { value: 0 }, uLift: { value: 0 },
        uLobes: { value: lobeVecs } },
    });
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 5), mat);
    mesh.renderOrder = order; mesh.userData.noDepth = true;
    group.add(mesh);
    return mat;
  };
  // mix: 壳降为内层破碎火核 (尺度 ~0.6x, 强侵蚀露间隙), 外层膨胀
  // 扩散交给粒子烟/火舌层; 纯壳大而实读熔岩球是 blind1 教训。
  const fireMat = mkShell(SHELL_FRAG, mix ? (crack ? 0.56 : 0.64) : 0.8,
    8, 0.97, mix ? 0.04 : 0, crack ? 0.7 : mix ? 0.22 : 0);
  const smokeMat = mkShell(SMOKE_FRAG, mix ? 1.08 : 1.04, 10,
    mix ? 0.34 : 0.97);
  if (mix) fireMat.uniforms.uBoost.value = 1.55;
  const fin = aPlan.tier === 'final';
  if (fin) { // 爆心亮核 + 烟心提亮 (地板维: 中心死暗/糊烟球)
    fireMat.uniforms.uCore.value = 1;
    smokeMat.uniforms.uLift.value = 1;
  }
  group.children[0].scale.set(1.06, mix ? 0.94 : 1.14, 1.06);
  group.children[1].scale.set(1.16, 1.02, 1.16);
  const fireY = mix ? 1.04 : 1.26, smokeY = mix ? 1.3 : 1.34;
  group.children[0].position.y = fireY;
  group.children[1].position.y = smokeY;
  // mix-crack: 壳裂成多瓣小壳沿喷射锥分离, 间隙随 t 张开
  const lobeShells = [];
  if (crack) {
    const lr = rng(seed * 53 + 3);
    plan.jets.forEach((jet, i) => {
      const mat = mkShell(SHELL_FRAG, 0.24 + lr() * 0.15, 8, 0.95, 0.06, 0.55);
      mat.uniforms.uBoost.value = fin ? 0.7 : 1.5; // final 烟退让后 lobe 壳亮蛋回收
      const mesh = group.children[group.children.length - 1];
      const dir = new THREE.Vector3(...jet.dir);
      mesh.userData.dir = dir;
      mesh.position.copy(dir).multiplyScalar(0.42);
      mesh.position.y += fireY - 0.12;
      mesh.rotation.y = i * 1.7;
      lobeShells.push({ mat, mesh, dir });
    });
  }

  const extras = [];
  if (variant === 'hybrid' || mix) {
    // 火舌: membrane 花瓣形薄膜沿喷射锥向, additive 温度渐变
    const tongueMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 1 } },
      vertexShader: `varying vec2 vUv;
        void main(){ vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `precision highp float;
        uniform float uTime; uniform float uAlpha; varying vec2 vUv;
        void main(){
          float edge = sin(vUv.x * 3.14159);
          float a = pow(edge, 1.8) * pow(1.0 - vUv.y, 1.7) * 0.2 * uAlpha;
          vec3 col = mix(vec3(1.0, 0.55, 0.12), vec3(0.8, 0.1, 0.01), vUv.y);
          gl_FragColor = vec4(col * a, a);
        }`,
    });
    const tongues = new THREE.Group();
    const rnd = rng(seed * 31 + 7);
    for (const jet of plan.jets) {
      for (let j = 0; j < 3; j++) {
        const m = new THREE.Mesh(membraneGeometry(THREE,
          { preset: 'petal', span: jet.len * (0.7 + rnd() * 0.4),
            segU: 14, segV: 12, widthRatio: 0.3, cup: 0.3, arch: 0.24 }),
          tongueMat);
        const dir = new THREE.Vector3(...jet.dir)
          .add(new THREE.Vector3(rnd() - 0.5, rnd() * 0.3, rnd() - 0.5)
            .multiplyScalar(0.45)).normalize();
        m.position.copy(dir).multiplyScalar(mix ? 0.42 : 0.6);
        m.position.y += mix ? 1.0 : 1.26;
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        m.rotateY(rnd() * Math.PI);
        m.renderOrder = 9; m.userData.noDepth = true;
        m.userData.baseQ = m.quaternion.clone();
        m.userData.phase = rnd() * 6.28;
        tongues.add(m);
      }
    }
    group.add(tongues);
    extras.push({ update(t, env) {
      tongueMat.uniforms.uTime.value = t;
      // final 烟退让后火舌薄膜暴露成亮蛋, alpha 收至 1.1 融入火团
      tongueMat.uniforms.uAlpha.value = env
        * (fin ? 0.45 : crack ? 2.6 : mix ? 2.0 : 1);
      tongues.children.forEach(m => {
        m.quaternion.copy(m.userData.baseQ);
        m.rotateX(Math.sin(t * 7 + m.userData.phase) * 0.09);
      });
    } });
    // 受光碎片: 实体 shard 弹道 (t 纯函数), 标准材质受点光。
    // final 去塑料: emissive 只读裂纹图 (暗岩面不洗平) + 大小层级。
    const emberTex = aPlan.tier !== 'base'
      ? makeEmberTexture(THREE, { size: aPlan.subjectTextureSize }) : null;
    // final 碎块不用纹理: icosa UV 采样落入裂纹亮区会整块发光读亮蛋,
    // 暗岩色 + 低 emissive + 点光受光面对比才是去塑料路径
    const shardMat = new THREE.MeshStandardMaterial({
      color: fin ? 0x1c130c : emberTex ? 0xffffff : 0x241812,
      roughness: fin ? 1 : 0.92, flatShading: true,
      envMapIntensity: fin ? 0.2 : 1,
      emissive: fin ? 0x903008 : emberTex ? 0xc2440e : 0x903008,
      emissiveIntensity: fin ? 0.22 : emberTex ? 0.38 : 0.14,
      ...(!fin && emberTex ? { map: emberTex, emissiveMap: emberTex } : {}) });
    const shards = [];
    const shardCount = aPlan.geometry ? 19 : 11;
    for (let i = 0; i < shardCount; i++) {
      const s = fin
        ? (i < 3 ? 0.034 + rnd() * 0.02
           : 0.014 + Math.pow(rnd(), 1.8) * 0.03)
        : 0.022 + rnd() * 0.042;
      const m = new THREE.Mesh(aPlan.geometry
        ? fracturedShardGeometry(THREE, { radius: s, seed: seed + i * 13 })
        : new THREE.IcosahedronGeometry(s, 0), shardMat);
      m.scale.set(1, 0.55 + rnd() * 0.6, 0.7 + rnd() * 0.5);
      m.castShadow = true;
      const a = rnd() * Math.PI * 2, sp = 1.1 + rnd() * 1.9;
      shards.push({ m, v: [Math.cos(a) * sp, 2.2 + rnd() * 2.0,
        Math.sin(a) * sp], spin: [rnd() * 9, rnd() * 9, rnd() * 9],
        delay: rnd() * 0.08 });
      group.add(m);
    }
    extras.push({ update(t) {
      for (const s of shards) {
        const lt = Math.max(0, t - 0.04 - s.delay);
        s.m.position.set(s.v[0] * lt,
          Math.max(0.04, 0.75 + s.v[1] * lt - 4.4 * lt * lt), s.v[2] * lt);
        s.m.rotation.set(s.spin[0] * lt, s.spin[1] * lt, s.spin[2] * lt);
        s.m.visible = t > 0.03 && t < 2.6;
      }
      shardMat.emissiveIntensity = fin
        ? 0.3 * Math.exp(-t * 1.1) + 0.05
        : (emberTex ? 0.55 : 0.14) * Math.exp(-t * 1.1) + (emberTex ? 0.08 : 0);
    } });
    // 尘环: 地面扩散环带 (噪声毛边, 暗暖尘非霓虹)
    const dustMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `varying vec3 vPos;
        void main(){ vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `precision highp float;
        uniform float uTime; varying vec3 vPos;
        ${NOISE_GLSL}
        void main(){
          float r = length(vPos.xz);
          float front = 0.4 + uTime * 3.4;
          float band = exp(-pow((r - front) * 1.5, 2.0));
          float n = fbm3(vec3(vPos.x * 1.6, 0.0, vPos.z * 1.6));
          float ang = atan(vPos.z, vPos.x);
          float gap = 0.25 + 0.75 * smoothstep(0.32, 0.62,
            fbm3(vec3(cos(ang) * 2.2, sin(ang) * 2.2, 7.0)));
          float a = band * (0.35 + 0.65 * n) * gap * exp(-uTime * 1.15)
            * smoothstep(0.03, 0.14, uTime) * 0.5;
          vec3 col = vec3(0.16, 0.10, 0.06);
          gl_FragColor = vec4(col * a, a);
        }`,
    });
    const dust = new THREE.Mesh(new THREE.CircleGeometry(3.8, 56), dustMat);
    dust.rotation.x = -Math.PI / 2; dust.position.y = 0.1;
    dust.renderOrder = 6; dust.userData.noDepth = true;
    group.add(dust);
    extras.push({ update(t) { dustMat.uniforms.uTime.value = t; } });
  }

  return { object3d: group, plan, update(t) {
    const grow = mix
      ? 0.5 + 0.78 * smooth(0.02, 0.46, t) + 0.22 * smooth(0.46, 1.5, t)
      : 0.45 + 0.62 * smooth(0.02, 0.5, t) + 0.16 * smooth(0.5, 1.6, t);
    const env = smooth(0.0, 0.09, t) * (1 - smooth(1.35, 2.5, t));
    for (const mat of [fireMat, smokeMat]) {
      mat.uniforms.uTime.value = t;
      mat.uniforms.uGrow.value = grow;
    }
    fireMat.uniforms.uAlpha.value = 0.96 * env;
    smokeMat.uniforms.uAlpha.value = (mix ? 0.34 : 0.97)
      * smooth(0.08, 0.5, t) * (1 - smooth(1.9, 3.0, t));
    group.children[0].position.y = fireY + smooth(0.1, 1.4, t) * 0.3;
    group.children[1].position.y = smokeY + smooth(0.1, 1.4, t) * 0.46;
    for (const L of lobeShells) {
      L.mat.uniforms.uTime.value = t;
      L.mat.uniforms.uGrow.value = grow;
      L.mat.uniforms.uAlpha.value = (fin ? 0.3 : 0.95) * env;
      const sep = 0.34 + 0.62 * smooth(0.04, 0.55, t);
      L.mesh.position.copy(L.dir).multiplyScalar(sep);
      L.mesh.position.y += fireY - 0.12 + smooth(0.1, 1.2, t) * 0.3;
    }
    group.children[0].rotation.y = t * 0.22;
    group.children[1].rotation.y = -t * 0.13;
    extras.forEach(x => x.update(t, env));
  } };
}

// ================= 传送门: 真三维隧道几何 / 丝带螺旋实体带 =================
export function portalTunnelPlan(seed = 42) {
  const rnd = rng(seed * 104729 + 3);
  const rings = [];
  for (let i = 0; i < 7; i++) {
    const u = i / 6;
    rings.push({ r: 1.52 * (1 - u * 0.62), z: -u * 1.55,
      tube: 0.04 - u * 0.018, tear: 0.03 + rnd() * 0.045,
      phase: rnd() * 6.28, spin: (i % 2 ? -1 : 1) * (0.1 + u * 0.22) });
  }
  return { rings, depth: 1.55, mouthR: 1.52, throatR: 0.58 };
}

function tornTorus(THREE, R, tube, tear, phase) {
  const geo = new THREE.TorusGeometry(R, tube, 10, 96);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const a = Math.atan2(y, x);
    const k = 1 + tear * Math.sin(a * 7 + phase)
      + tear * 0.6 * Math.sin(a * 13 + phase * 2.1);
    pos.setXYZ(i, x * k, y * k, z + tear * R * 0.5 * Math.sin(a * 5 + phase));
  }
  geo.computeVertexNormals();
  return geo;
}

function helixPoints(turns, r0, r1, z0, z1, phase, n = 90) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1), a = phase + u * turns * Math.PI * 2;
    const r = r0 + (r1 - r0) * u;
    pts.push([Math.cos(a) * r, Math.sin(a) * r, z0 + (z1 - z0) * u]);
  }
  return pts;
}

// 沿折线管 (平行移动标架, 半径逐点) 合并多条为一几何
function tubesGeometry(THREE, paths, radialSegs = 8) {
  const pos = [], nor = [], uvA = [], idx = [];
  let base = 0;
  for (const { points, radii } of paths) {
    const frames = parallelTransportFrames(points);
    points.forEach((pt, i) => {
      for (let j = 0; j <= radialSegs; j++) {
        const ang = j / radialSegs * Math.PI * 2;
        const off = [0, 1, 2].map(k => frames[i].normal[k] * Math.cos(ang)
          + frames[i].binormal[k] * Math.sin(ang));
        pos.push(pt[0] + off[0] * radii[i], pt[1] + off[1] * radii[i],
          pt[2] + off[2] * radii[i]);
        nor.push(...off);
        uvA.push(j / radialSegs, i / (points.length - 1));
      }
    });
    for (let i = 0; i < points.length - 1; i++)
      for (let j = 0; j < radialSegs; j++) {
        const a = base + i * (radialSegs + 1) + j;
        idx.push(a, a + radialSegs + 1, a + 1,
          a + 1, a + radialSegs + 1, a + radialSegs + 2);
      }
    base += points.length * (radialSegs + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvA, 2));
  g.setIndex(idx);
  return g;
}

const TUNNEL_WALL_FRAG = `
precision highp float;
uniform float uTime; uniform float uAlpha;
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){
  float streak = 0.5 + 0.5 * sin(vUv.x * 150.8 + vUv.y * 22.0 - uTime * 3.2);
  float flow = 0.5 + 0.5 * sin(vUv.y * 34.0 + uTime * 4.2 + sin(vUv.x * 25.1) * 2.0);
  vec3 V = normalize(cameraPosition - vW);
  float ndv = abs(dot(normalize(vN), V));
  float a = (0.1 + streak * flow * 0.3) * (1.0 - ndv * 0.55)
    * smoothstep(0.0, 0.25, vUv.y) * uAlpha;
  vec3 col = mix(vec3(0.05, 0.45, 1.0), vec3(0.42, 0.16, 0.95), vUv.y);
  gl_FragColor = vec4(col * a, a);
}`;
const TUNNEL_WALL_VERT = `
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){ vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w; }`;

export function makePortalTunnel(THREE, { variant = 'tunnel', seed = 42 } = {}) {
  const mix = variant.startsWith('mix');
  const plan = portalTunnelPlan(seed);
  const group = new THREE.Group();
  const spinners = [];
  // 喉部暗盘 (纵深消失点, 非平面贴纸面)
  const throatMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv;
      void main(){ vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `precision highp float;
      uniform float uTime; varying vec2 vUv;
      void main(){
        vec2 q = vUv * 2.0 - 1.0;
        float r = length(q);
        if (r > 1.0) discard;
        float ang = atan(q.y, q.x);
        float spiral = 0.5 + 0.5 * sin(ang * 3.0 + r * 10.0 - uTime * 2.4);
        vec3 col = mix(vec3(0.001, 0.004, 0.02), vec3(0.02, 0.16, 0.42),
          spiral * smoothstep(0.15, 0.95, r));
        float a = smoothstep(1.0, 0.9, r) * 0.97;
        gl_FragColor = vec4(col * a, a);
      }`,
  });
  // 暗内壁遮挡锥: BackSide 只画远内壁, 挡背景透见 (贴纸感根源)
  const occluder = new THREE.Mesh(
    new THREE.CylinderGeometry(plan.throatR * 1.02, plan.mouthR * 0.99,
      plan.depth, 64, 1, true),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.004, 0.014, 0.045),
      transparent: true, opacity: 0.86, depthWrite: false,
      side: THREE.BackSide }));
  occluder.rotation.x = -Math.PI / 2;
  occluder.position.z = -plan.depth / 2;
  occluder.renderOrder = 5; occluder.userData.noDepth = true;
  const throat = new THREE.Mesh(new THREE.CircleGeometry(0.66, 48), throatMat);
  throat.position.z = -plan.depth - 0.06;
  throat.renderOrder = 5; throat.userData.noDepth = true;
  // mix: 盘面涡旋 (vfx-recipes disc) 为主体居中, 本件只加 subtle
  // 纵深: 平滑深环/细螺旋管 + rim 厚度壳; 无尖刺碎片/波浪环
  // (blind1 卡通贴纸盘教训), 遮挡/喉盘由 disc 暗盘承担。
  if (!mix) { group.add(occluder); group.add(throat); }
  if (mix) {
    const rimShell = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.5, 0.34, 72, 1, true),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.04, 0.18, 0.48),
        transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide }));
    rimShell.rotation.x = Math.PI / 2; rimShell.position.z = -0.17;
    rimShell.renderOrder = 7; rimShell.userData.noDepth = true;
    group.add(rimShell);
    const rimBack = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.03, 8, 80),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.08, 0.34, 0.8),
        transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending,
        depthWrite: false }));
    rimBack.position.z = -0.34;
    rimBack.renderOrder = 7; rimBack.userData.noDepth = true;
    group.add(rimBack);
    if (variant === 'mix-rings') {
      [[1.28, -0.2, 0.14], [1.04, -0.48, 0.11], [0.79, -0.78, 0.085],
       [0.54, -1.06, 0.06]].forEach(([r, z, op], i) => {
        const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.011, 6, 80),
          new THREE.MeshBasicMaterial({
            color: new THREE.Color(0.1, 0.42, 0.95), transparent: true,
            opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
        m.position.z = z; m.renderOrder = 7; m.userData.noDepth = true;
        group.add(m);
        spinners.push(t => { m.rotation.z = t * (i % 2 ? -0.06 : 0.06); });
      });
    } else {
      const paths = [0, 1].map(j => {
        const pts = helixPoints(1.35, 1.34, 0.42, -0.06, -1.1,
          j * Math.PI);
        return { points: pts,
          radii: pts.map((_, i) => 0.03 * (1 - i / pts.length * 0.5)) };
      });
      const helix = new THREE.Mesh(tubesGeometry(THREE, paths, 7),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.45, 1.0),
          transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending,
          depthWrite: false }));
      helix.renderOrder = 7; helix.userData.noDepth = true;
      group.add(helix);
      spinners.push(t => { helix.rotation.z = t * 0.34; });
    }
  }

  if (mix) { /* 纵深件已加, 无隧道壁/丝带主体 */ }
  else if (variant === 'tunnel') {
    // 内壁锥壳: 厚度视差的载体
    const wallMat = new THREE.ShaderMaterial({
      vertexShader: TUNNEL_WALL_VERT, fragmentShader: TUNNEL_WALL_FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 1 } },
    });
    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(plan.throatR, plan.mouthR, plan.depth, 72, 1, true),
      wallMat);
    wall.rotation.x = -Math.PI / 2;
    wall.position.z = -plan.depth / 2;
    wall.renderOrder = 6; wall.userData.noDepth = true;
    group.add(wall);
    spinners.push(t => { wallMat.uniforms.uTime.value = t; });
    // 多层撕裂环 (半径/深度递减, 交替旋转)
    plan.rings.forEach((ring, i) => {
      const u = i / 6;
      const col = new THREE.Color(0.03 + u * 0.1, 0.2 - u * 0.08, 0.52 - u * 0.06);
      const m = new THREE.Mesh(tornTorus(THREE, ring.r, ring.tube,
        ring.tear, ring.phase),
        new THREE.MeshBasicMaterial({ color: col, transparent: true,
          opacity: 0.62 - u * 0.26, blending: THREE.AdditiveBlending,
          depthWrite: false }));
      m.position.z = ring.z;
      m.renderOrder = 8; m.userData.noDepth = true;
      group.add(m);
      spinners.push(t => { m.rotation.z = ring.phase + t * ring.spin; });
    });
    // 螺旋管带 (实体带沿隧道内壁盘旋入喉)
    const helixPaths = [0, 1, 2].map(j => {
      const pts = helixPoints(1.55, plan.mouthR * 0.94, plan.throatR * 1.05,
        -0.05, -plan.depth + 0.08, j * Math.PI * 2 / 3);
      return { points: pts,
        radii: pts.map((_, i) => 0.05 * (1 - i / pts.length * 0.55)) };
    });
    const helix = new THREE.Mesh(tubesGeometry(THREE, helixPaths, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.08, 0.42, 0.95),
        transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending,
        depthWrite: false }));
    helix.renderOrder = 8; helix.userData.noDepth = true;
    group.add(helix);
    spinners.push(t => { helix.rotation.z = t * 0.5; });
  } else {
    // 丝带螺旋实体带: 5 条宽带沿螺旋面盘旋, 带宽径向, 无隧道壁
    const ribbons = new THREE.Group();
    for (let j = 0; j < 5; j++) {
      const n = 110, pos = [], uvA = [], idx = [];
      const phase = j / 5 * Math.PI * 2;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1), a = phase + u * 2.1 * Math.PI * 2;
        const r = 1.5 * (1 - u * 0.6), z = -u * 1.25;
        const w = 0.34 * (1 - u * 0.45);
        pos.push(Math.cos(a) * (r - w / 2), Math.sin(a) * (r - w / 2), z,
          Math.cos(a) * (r + w / 2), Math.sin(a) * (r + w / 2), z - 0.1);
        uvA.push(0, u, 1, u);
        if (i < n - 1) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvA, 2));
      g.setIndex(idx); g.computeVertexNormals();
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        uniforms: { uTime: { value: 0 }, uPhase: { value: phase } },
        vertexShader: `varying vec2 vUv;
          void main(){ vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `precision highp float;
          uniform float uTime; uniform float uPhase; varying vec2 vUv;
          void main(){
            float edge = sin(vUv.x * 3.14159);
            float flow = 0.55 + 0.45 * sin(vUv.y * 40.0 - uTime * 5.0 + uPhase);
            float a = pow(edge, 1.4) * flow * 0.34
              * smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.8, vUv.y);
            vec3 col = mix(vec3(0.08, 0.55, 1.25), vec3(0.5, 0.22, 1.0), vUv.y);
            gl_FragColor = vec4(col * a, a);
          }`,
      });
      const m = new THREE.Mesh(g, mat);
      m.renderOrder = 8; m.userData.noDepth = true;
      ribbons.add(m);
      spinners.push(t => { mat.uniforms.uTime.value = t; });
    }
    group.add(ribbons);
    spinners.push(t => { ribbons.rotation.z = t * 0.42; });
    const rim = new THREE.Mesh(tornTorus(THREE, 1.52, 0.045, 0.035, 1.3),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.45, 0.95),
        transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending,
        depthWrite: false }));
    rim.renderOrder = 9; rim.userData.noDepth = true;
    group.add(rim);
    spinners.push(t => { rim.rotation.z = t * 0.18; });
  }
  // 门缘撕裂碎片 (实体小锥, 切向飞散感)
  const shardMat = new THREE.MeshStandardMaterial({ color: 0x0d2438,
    emissive: 0x1a6ab8, emissiveIntensity: 0.9, roughness: 0.4,
    flatShading: true });
  const rimShards = new THREE.Group();
  const rnd = rng(seed * 17 + 5);
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * Math.PI * 2 + rnd() * 0.2;
    const s = 0.05 + rnd() * 0.11;
    const m = new THREE.Mesh(new THREE.ConeGeometry(s * 0.42, s * 2.6, 5), shardMat);
    const r = plan.mouthR * (1.0 + rnd() * 0.09);
    m.position.set(Math.cos(a) * r, Math.sin(a) * r, -rnd() * 0.35);
    m.rotation.z = a - Math.PI / 2 + (rnd() - 0.5) * 0.7;
    m.rotation.x = (rnd() - 0.5) * 0.8;
    rimShards.add(m);
  }
  if (!mix) group.add(rimShards);
  spinners.push(t => { rimShards.rotation.z = t * 0.3; });
  // 隧道星点纵深
  {
    const n = 170, pos = new Float32Array(n * 3);
    const sr = rng(seed * 131 + 9);
    for (let i = 0; i < n; i++) {
      const u = sr(), a = sr() * Math.PI * 2;
      const r = Math.sqrt(sr()) * (plan.mouthR * (1 - u * 0.62)) * 0.9;
      pos.set([Math.cos(a) * r, Math.sin(a) * r, -u * plan.depth], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const stars = new THREE.Points(g, new THREE.PointsMaterial({
      color: new THREE.Color(0.65, 0.9, 1.35), size: 0.032, transparent: true,
      opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    stars.renderOrder = 7; stars.userData.noDepth = true;
    if (!mix) group.add(stars);
    spinners.push(t => { stars.rotation.z = -t * 0.22; });
  }
  return { object3d: group, plan, update(t) {
    throatMat.uniforms.uTime.value = t;
    spinners.forEach(f => f(t));
  } };
}

// ================= 闪电: 管状几何主通道 + 分叉细管 + 裂纹 =================
export function lightningPlan(seed = 42) {
  const rnd = rng(seed * 31337 + 11);
  const main = [], radii = [];
  const N = 17;
  let x = 0.3, z = -0.08;
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);
    const y = 5.9 * (1 - u);
    const sway = Math.sin(u * 4.6 + 0.6) * 0.2 * (1 - u * 0.5);
    // 锯齿: 交替符号横向踢 (光滑等宽读霓虹管是 blind1 教训)
    x += (i % 2 ? -1 : 1) * (0.1 + rnd() * 0.24) * (1 - u * 0.45)
      + (rnd() - 0.5) * 0.1;
    x = Math.max(-0.62, Math.min(0.72, x));
    z += (rnd() - 0.5) * 0.14;
    const px = i === N - 1 ? 0 : x + sway;
    const pz = i === N - 1 ? 0 : z;
    main.push([px, y, pz]);
    // Murray 式收分 + 节点隆起 (节点亮斑的几何来源)
    radii.push((0.07 * (1 - u * 0.62) + 0.012)
      * (i % 3 === 1 ? 1.45 : 1));
  }
  const branches = [];
  for (let b = 0; b < 5; b++) {
    const node = 5 + Math.floor(rnd() * 8);
    const [rMain, rSide] = murrayRadii(radii[node], 0.72);
    void rMain;
    const dirA = rnd() * Math.PI * 2;
    const pts = [main[node]], rs = [rSide];
    let p = [...main[node]];
    const len = 0.36 + rnd() * 0.36;
    for (let s = 1; s <= 6; s++) {
      const u = s / 6;
      // 分叉锯齿下垂: 横向交替踢 + 纵向下坠占主导
      p = [p[0] + Math.cos(dirA) * len * 0.1
          + (s % 2 ? -1 : 1) * (0.04 + rnd() * 0.11),
        p[1] - len * 0.3 * (0.75 + rnd() * 0.55),
        p[2] + Math.sin(dirA) * len * 0.08 + (rnd() - 0.5) * 0.1];
      pts.push([...p]);
      rs.push(rSide * (1 - u * 0.78));
    }
    branches.push({ points: pts, radii: rs, node });
  }
  const cracks = [];
  for (let c = 0; c < 10; c++) {
    let a = c / 10 * Math.PI * 2 + rnd() * 0.5;
    const pts = [[0, 0, 0]];
    let r = 0;
    for (let s = 1; s <= 5; s++) {
      r += 0.24 + rnd() * 0.3;
      a += (rnd() - 0.5) * 0.55;
      pts.push([Math.cos(a) * r, 0, Math.sin(a) * r]);
    }
    cracks.push(pts);
  }
  return { main, radii, branches, cracks };
}

const BOLT_VERT = `
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){ vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w; }`;

// 锯齿条带几何: 折线在 XY 平面内按段法向展开, 宽度逐点 (主弧白芯
// 成立件, blind1 锚胜因); 组旋转对相机后读作电弧面。
function ribbonGeometry(THREE, paths) {
  const pos = [], uvA = [], dimA = [], idx = [];
  let base = 0;
  for (const { points, widths, dim = 1 } of paths) {
    points.forEach((pt, i) => {
      const q = points[Math.min(i + 1, points.length - 1)];
      const o = points[Math.max(i - 1, 0)];
      let dx = q[0] - o[0], dy = q[1] - o[1];
      const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const w = widths[i] / 2;
      pos.push(pt[0] - dy * w, pt[1] + dx * w, pt[2],
        pt[0] + dy * w, pt[1] - dx * w, pt[2]);
      uvA.push(0, i / (points.length - 1), 1, i / (points.length - 1));
      dimA.push(dim, dim);
      if (i < points.length - 1) {
        const b = base + i * 2;
        idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    });
    base += points.length * 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvA, 2));
  g.setAttribute('aDim', new THREE.Float32BufferAttribute(dimA, 1));
  g.setIndex(idx);
  return g;
}

export function makeLightningBolt(THREE, { variant = 'tube', seed = 42 } = {}) {
  const mix = variant.startsWith('mix');
  const plan = lightningPlan(seed);
  const group = new THREE.Group();
  const thin = variant === 'hybrid' ? 0.72 : 1;
  const paths = [{ points: plan.main,
      radii: plan.radii.map(r => r * thin) },
    ...plan.branches.map(b => ({ points: b.points,
      radii: b.radii.map(r => r * thin) }))];
  const mats = { core: null, halo: null, node: null, ribbon: null };
  if (mix) {
    // mix: 锯齿白芯条带主弧 (旧成立件) + 管只作细晕 (mix-halo)
    // 或节点亮斑 (mix-nodes); 不等宽分叉下垂, 无光滑等宽管主体。
    group.rotation.y = 0.62; // 条带面朝相机机位
    const ribbonPaths = [
      { points: plan.main, dim: 1, widths: plan.main.map((_, i) => {
          const u = i / (plan.main.length - 1);
          return (0.155 * (1 - u * 0.55) + 0.02)
            * (i % 3 === 1 ? 1.3 : 1); }) },
      ...plan.branches.map(b => ({ points: b.points,
        widths: b.points.map((_, i) =>
          0.042 * (1 - i / (b.points.length - 1) * 0.8) + 0.005),
        dim: 0.38 })),
    ];
    mats.ribbon = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      uniforms: { uAlpha: { value: 0 }, uTime: { value: 0 } },
      vertexShader: `attribute float aDim; varying vec2 vUv; varying float vDim;
        void main(){ vUv = uv; vDim = aDim;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `precision highp float;
        uniform float uAlpha; uniform float uTime;
        varying vec2 vUv; varying float vDim;
        void main(){
          float across = abs(vUv.x * 2.0 - 1.0);
          float core = smoothstep(0.62, 0.12, across);
          float edge = smoothstep(1.0, 0.35, across);
          float streak = 0.82 + 0.18 * sin(vUv.y * 90.0 - uTime * 60.0);
          vec3 col = mix(vec3(0.2, 0.42, 1.15), vec3(1.05, 1.08, 1.15), core);
          float a = (core * 0.95 + edge * 0.3) * uAlpha * streak * vDim;
          gl_FragColor = vec4(col * a, a);
        }`,
    });
    const ribbon = new THREE.Mesh(ribbonGeometry(THREE, ribbonPaths),
      mats.ribbon);
    ribbon.renderOrder = 10; ribbon.userData.noDepth = true;
    group.add(ribbon);
    if (variant === 'mix-halo') {
      const haloPaths = paths.map(pth => ({ points: pth.points,
        radii: pth.radii.map(r => r * 0.85 + 0.014) }));
      mats.halo = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        uniforms: { uAlpha: { value: 0 } },
        vertexShader: BOLT_VERT,
        fragmentShader: `precision highp float;
          uniform float uAlpha; varying vec3 vN; varying vec3 vW; varying vec2 vUv;
          void main(){
            vec3 V = normalize(cameraPosition - vW);
            float ndv = abs(dot(normalize(vN), V));
            float a = pow(ndv, 1.8) * 0.16 * uAlpha;
            gl_FragColor = vec4(vec3(0.22, 0.45, 1.15) * a, a);
          }`,
      });
      const halo = new THREE.Mesh(tubesGeometry(THREE, haloPaths, 8),
        mats.halo);
      halo.renderOrder = 9; halo.userData.noDepth = true;
      group.add(halo);
    } else {
      mats.node = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.8, 0.92, 1.4), transparent: true,
        opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      plan.main.forEach((pt, i) => {
        if (i % 3 !== 1) return;
        const m = new THREE.Mesh(
          new THREE.SphereGeometry(0.055 + (i % 6 === 1 ? 0.03 : 0), 12, 8),
          mats.node);
        m.position.set(...pt);
        m.renderOrder = 11; m.userData.noDepth = true;
        group.add(m);
      });
    }
  } else {
  // 芯: 实体管, 亮度封顶不过曝 (中心 1.3 量级, 非白管)
  const coreMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uAlpha: { value: 0 } },
    vertexShader: BOLT_VERT,
    fragmentShader: `precision highp float;
      uniform float uAlpha; varying vec3 vN; varying vec3 vW; varying vec2 vUv;
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        float ndv = abs(dot(normalize(vN), V));
        vec3 col = mix(vec3(0.30, 0.48, 1.15), vec3(0.92, 0.97, 1.18),
          pow(ndv, 1.6));
        float a = uAlpha * (0.55 + 0.45 * ndv);
        gl_FragColor = vec4(col * a, a);
      }`,
  });
  mats.core = coreMat;
  const core = new THREE.Mesh(tubesGeometry(THREE, paths, 9), coreMat);
  core.renderOrder = 10; core.userData.noDepth = true;
  group.add(core);
  const haloPaths = paths.map(p => ({ points: p.points,
    radii: p.radii.map(r => r * 3.1 + 0.012) }));
  const haloMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    uniforms: { uAlpha: { value: 0 } },
    vertexShader: BOLT_VERT,
    fragmentShader: `precision highp float;
      uniform float uAlpha; varying vec3 vN; varying vec3 vW; varying vec2 vUv;
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        float ndv = abs(dot(normalize(vN), V));
        float a = pow(ndv, 2.1) * 0.30 * uAlpha;
        vec3 col = vec3(0.22, 0.42, 1.1);
        gl_FragColor = vec4(col * a, a);
      }`,
  });
  mats.halo = haloMat;
  const halo = new THREE.Mesh(tubesGeometry(THREE, haloPaths, 9), haloMat);
  halo.renderOrder = 9; halo.userData.noDepth = true;
  group.add(halo);
  const nodeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.75, 0.88, 1.35), transparent: true,
    opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  mats.node = nodeMat;
  plan.main.forEach((p, i) => {
    if (i % 3 !== 1) return;
    const m = new THREE.Mesh(new THREE.SphereGeometry(plan.radii[i] * 1.35, 12, 8),
      nodeMat);
    m.position.set(...p);
    m.renderOrder = 11; m.userData.noDepth = true;
    group.add(m);
  });
  }
  // 落点裂纹发光带 (地面实体带, 非贴图)
  const crackMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    uniforms: { uAlpha: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv;
      void main(){ vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `precision highp float;
      uniform float uAlpha; uniform float uTime; varying vec2 vUv;
      void main(){
        float edge = sin(vUv.x * 3.14159);
        float pulse = 0.75 + 0.25 * sin(uTime * 22.0 - vUv.y * 9.0);
        float a = pow(edge, 1.5) * (1.0 - vUv.y) * 0.85 * uAlpha * pulse;
        vec3 col = mix(vec3(0.85, 0.92, 1.2), vec3(0.25, 0.45, 1.1), vUv.y);
        gl_FragColor = vec4(col * a, a);
      }`,
  });
  {
    const pos = [], uvA = [], idx = [];
    let base = 0;
    for (const pts of plan.cracks) {
      pts.forEach((p, i) => {
        const q = pts[Math.min(i + 1, pts.length - 1)];
        const dx = q[0] - p[0], dz = q[2] - p[2];
        const l = Math.hypot(dx, dz) || 1;
        const w = 0.045 * (1 - i / pts.length * 0.75);
        pos.push(p[0] - dz / l * w, 0.02, p[2] + dx / l * w,
          p[0] + dz / l * w, 0.02, p[2] - dx / l * w);
        uvA.push(0, i / (pts.length - 1), 1, i / (pts.length - 1));
        if (i < pts.length - 1) {
          const b = base + i * 2;
          idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        }
      });
      base += pts.length * 2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvA, 2));
    g.setIndex(idx);
    const cracks = new THREE.Mesh(g, crackMat);
    cracks.renderOrder = 7; cracks.userData.noDepth = true;
    group.add(cracks);
  }
  return { object3d: group, plan, update(t) {
    // 闪烁包络: 预警后主弧 0.25-0.62 闪烁, 之后指数余辉
    let env = 0;
    if (t >= 0.25 && t < 0.62) {
      env = 0.72 + 0.28 * Math.sin(t * 95.0) * Math.sin(t * 37.0 + 1.7);
      env *= smooth(0.25, 0.3, t);
    } else if (t >= 0.62) env = Math.exp(-(t - 0.62) * 5.5) * 0.8;
    if (mats.core) mats.core.uniforms.uAlpha.value = env;
    if (mats.halo) mats.halo.uniforms.uAlpha.value = env;
    if (mats.ribbon) { mats.ribbon.uniforms.uAlpha.value = env;
      mats.ribbon.uniforms.uTime.value = t; }
    if (mats.node) mats.node.opacity = env * (mix ? 0.5 : 0.34);
    crackMat.uniforms.uAlpha.value = t < 0.25 ? 0
      : Math.exp(-Math.max(0, t - 0.35) * 1.5);
    crackMat.uniforms.uTime.value = t;
    group.visible = env > 0.01 || crackMat.uniforms.uAlpha.value > 0.02;
  } };
}

// ================= 治愈: 有机花芽 / 光核+螺旋实体丝带 =================
export function healBudPlan(seed = 42) {
  const rnd = rng(seed * 8191 + 17);
  const petals = [];
  for (let i = 0; i < 8; i++)
    petals.push({ ring: 0, angle: i / 8 * Math.PI * 2 + rnd() * 0.3,
      span: 1.18 + rnd() * 0.26, tilt: 0.44 + rnd() * 0.18,
      phase: rnd() * 6.28 });
  for (let i = 0; i < 6; i++)
    petals.push({ ring: 1, angle: i / 6 * Math.PI * 2 + 0.4 + rnd() * 0.3,
      span: 0.92 + rnd() * 0.22, tilt: 0.2 + rnd() * 0.14,
      phase: rnd() * 6.28 });
  return { petals, coreR: 0.36, coreY: 1.52 };
}

// 半透明去饱和瓣材 (mix): 厚度渐变 (根厚瓣尖薄透光) + 弱脉纹 +
// fresnel  rim; 不透明饱和绿读塑料白菜是 blind1 教训。
function translucentPetalMaterial(THREE, timeU, { base, tip, opacity }) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: timeU,
      uBase: { value: new THREE.Color(...base) },
      uTip: { value: new THREE.Color(...tip) },
      uOpacity: { value: opacity } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main(){ vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `precision highp float;
      uniform float uTime; uniform vec3 uBase; uniform vec3 uTip;
      uniform float uOpacity;
      varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        float fr = pow(1.0 - abs(dot(normalize(vN), V)), 2.0);
        float vein = pow(1.0 - abs(sin(vUv.x * 3.14159 * 7.0)), 14.0)
          * smoothstep(0.05, 0.35, vUv.y) * smoothstep(1.0, 0.7, vUv.y);
        vec3 col = mix(uBase, uTip, pow(vUv.y, 1.6));
        col += vec3(0.3, 0.45, 0.2) * fr * 0.38;
        col = mix(col, uTip * 1.25, vein * 0.14);
        float thick = 1.0 - vUv.y * 0.62;
        float a = uOpacity * thick * (0.62 + 0.38 * fr);
        gl_FragColor = vec4(col, a);
      }`,
  });
}

export function makeHealBud(THREE, { variant = 'bud', seed = 42 } = {}) {
  const mix = variant.startsWith('mix');
  const plan = healBudPlan(seed);
  const group = new THREE.Group();
  const timeU = { value: 0 };
  const spinners = [];
  // 光核: thickness-volume jade 透射 (去塑料: 透射+衰减谱形)
  const coreMat = makeThicknessMaterial(THREE,
    { preset: 'jade', size: 0.62, envMapIntensity: 0.85 });
  coreMat.emissive = new THREE.Color(0x1d5c26);
  coreMat.emissiveIntensity = 0.5;
  const coreR = mix ? 0.17 : plan.coreR;
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(coreR, 4),
    coreMat);
  core.scale.set(mix ? 1 : 0.82, mix ? 1.16 : 1.28, mix ? 1 : 0.82);
  const coreY = mix ? 1.16 : plan.coreY;
  core.position.y = coreY;
  core.castShadow = true;
  group.add(core);
  const innerMat = new THREE.MeshBasicMaterial({
    color: mix ? new THREE.Color(0.95, 1.45, 0.62)
      : new THREE.Color(0.72, 1.28, 0.6), transparent: true,
    opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  const inner = new THREE.Mesh(
    new THREE.IcosahedronGeometry(coreR * (mix ? 0.62 : 0.52), 3), innerMat);
  inner.scale.set(mix ? 1 : 0.8, mix ? 1.12 : 1.3, mix ? 1 : 0.8);
  inner.position.y = coreY;
  inner.renderOrder = 9; inner.userData.noDepth = true;
  group.add(inner);

  if (variant === 'bud' || variant === 'mix-bud') {
    // 花瓣膜: organic-surface membrane petal, 双环错相
    const outerMat = mix
      ? translucentPetalMaterial(THREE, timeU,
        { base: [0.012, 0.06, 0.022], tip: [0.05, 0.2, 0.08], opacity: 0.58 })
      : membraneMaterial(THREE, timeU,
        { base: 0x1d5c2e, edge: 0x9fd884, vein: 0xc8ec9e, opacity: 1,
          veinCount: 11, fresnelPow: 2.0 });
    const innerPetalMat = mix
      ? translucentPetalMaterial(THREE, timeU,
        { base: [0.024, 0.095, 0.036], tip: [0.08, 0.27, 0.11], opacity: 0.52 })
      : membraneMaterial(THREE, timeU,
        { base: 0x2e7a3e, edge: 0xc4ecae, vein: 0xe2f5ba, opacity: 1,
          veinCount: 9, fresnelPow: 2.2 });
    const petalGroup = new THREE.Group();
    for (const p of plan.petals) {
      const m = new THREE.Mesh(membraneGeometry(THREE,
        { preset: 'petal', span: p.span * (mix ? 0.84 : 1), segU: 26, segV: 20,
          widthRatio: (p.ring ? 0.52 : 0.58) * (mix ? 0.8 : 1), cup: 0.34, arch: 0.3,
          edgeWaveAmp: 0.03, twistDeg: p.ring ? 14 : 9, phase: p.phase }),
        p.ring ? innerPetalMat : outerMat);
      const holder = new THREE.Group();
      holder.rotation.y = p.angle;
      m.position.y = 0.42;
      m.rotation.x = p.tilt + (mix ? 0.14 : 0);
      m.castShadow = true;
      holder.add(m);
      holder.userData = { baseTilt: p.tilt + (mix ? 0.14 : 0), phase: p.phase, petal: m };
      petalGroup.add(holder);
    }
    group.add(petalGroup);
    spinners.push(t => {
      const open = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 / 3.6 - 1.2);
      petalGroup.children.forEach(h => {
        h.userData.petal.rotation.x = h.userData.baseTilt
          * (0.78 + open * 0.42)
          + Math.sin(t * 1.4 + h.userData.phase) * 0.035;
      });
      petalGroup.rotation.y = t * 0.16;
    });
    // 花蕊: curve tube + 尖端光珠
    const rnd = rng(seed * 43 + 2);
    const stamenPaths = [];
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2 + rnd() * 0.4;
      const lean = 0.3 + rnd() * 0.28;
      const sy = mix ? 0.8 : 1;
      stamenPaths.push({ points: [[0, 0.78 * sy, 0],
        [Math.cos(a) * lean * 0.4, 1.3 * sy, Math.sin(a) * lean * 0.4],
        [Math.cos(a) * lean, (1.62 + rnd() * 0.24) * sy, Math.sin(a) * lean]],
        radii: [0.016, 0.012, 0.008] });
    }
    const stamens = new THREE.Mesh(tubesGeometry(THREE, stamenPaths, 6),
      new THREE.MeshStandardMaterial({ color: 0x7ab84e, roughness: 0.55,
        emissive: 0x3d7a1e, emissiveIntensity: 0.35 }));
    group.add(stamens);
    const tipMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.05, 1.35, 0.62), transparent: true,
      opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    for (const path of stamenPaths) {
      const tip = new THREE.Mesh(new THREE.SphereGeometry(mix ? 0.022 : 0.045, 10, 8), tipMat);
      tip.position.set(...path.points[2]);
      tip.renderOrder = 10; tip.userData.noDepth = true;
      group.add(tip);
    }
    spinners.push(t => { stamens.rotation.y = -t * 0.1; });
    // 基座叶座: 低矮宽瓣环 (非字面茎)
    for (let i = 0; i < 6; i++) {
      const holder = new THREE.Group();
      holder.rotation.y = i / 6 * Math.PI * 2 + 0.3;
      const leaf = new THREE.Mesh(membraneGeometry(THREE,
        { preset: 'petal', span: mix ? 0.8 : 0.95, segU: 20, segV: 14,
          widthRatio: 0.72, cup: 0.2, arch: 0.16, twistDeg: 4 }),
        outerMat);
      leaf.position.y = 0.3;
      leaf.rotation.x = 1.18;
      leaf.castShadow = true;
      holder.add(leaf);
      group.add(holder);
    }
  } else {
    // 光核 + 螺旋实体丝带: 3 条宽带绕核上升 (实体带非粒子线);
    // mix-ribbon = 小芽裙 + 大螺旋丝带 (丝带降亮防洗白)
    const ribbons = new THREE.Group();
    for (let j = 0; j < 3; j++) {
      const n = 120, pos = [], uvA = [], idx = [];
      const phase = j / 3 * Math.PI * 2;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        const a = phase + u * 2.6 * Math.PI * 2;
        const r = 0.72 * Math.sin(Math.PI * (0.12 + u * 0.8)) + 0.14;
        const y = 0.35 + u * 2.55;
        const w = 0.44 * Math.sin(Math.PI * (0.08 + u * 0.84));
        pos.push(Math.cos(a) * r, y - w / 2, Math.sin(a) * r,
          Math.cos(a) * r, y + w / 2, Math.sin(a) * r);
        uvA.push(0, u, 1, u);
        if (i < n - 1) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvA, 2));
      g.setIndex(idx); g.computeVertexNormals();
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        uniforms: { uTime: timeU, uPhase: { value: phase } },
        vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vW;
          void main(){ vUv = uv;
            vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
            vN = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `precision highp float;
          uniform float uTime; uniform float uPhase;
          varying vec2 vUv; varying vec3 vN; varying vec3 vW;
          void main(){
            float edge = sin(vUv.x * 3.14159);
            float flow = 0.6 + 0.4 * sin(vUv.y * 34.0 - uTime * 4.4 + uPhase);
            vec3 V = normalize(cameraPosition - vW);
            float ndv = abs(dot(normalize(vN), V));
            float a = pow(edge, 1.5) * flow * (0.18 + ndv * 0.28) * ${mix ? '0.62' : '1.0'}
              * smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
            vec3 col = mix(vec3(0.18, 0.95, 0.3), vec3(1.0, 0.78, 0.3), vUv.y);
            gl_FragColor = vec4(col * a, a);
          }`,
      });
      const m = new THREE.Mesh(g, mat);
      m.renderOrder = 9; m.userData.noDepth = true;
      ribbons.add(m);
    }
    group.add(ribbons);
    spinners.push(t => { ribbons.rotation.y = t * 0.55; });
    // 瓣膜裙: 单环膜瓣托核
    const skirtMat = mix
      ? translucentPetalMaterial(THREE, timeU,
        { base: [0.014, 0.065, 0.025], tip: [0.06, 0.22, 0.09], opacity: 0.58 })
      : membraneMaterial(THREE, timeU,
        { base: 0x245e34, edge: 0xa8dc90, vein: 0xd2f0a8, opacity: 1,
          veinCount: 11 });
    for (let i = 0; i < 7; i++) {
      const holder = new THREE.Group();
      holder.rotation.y = i / 7 * Math.PI * 2;
      const petal = new THREE.Mesh(membraneGeometry(THREE,
        { preset: 'petal', span: mix ? 0.66 : 1.02, segU: 22, segV: 16,
          widthRatio: 0.6, cup: 0.36, arch: 0.26, twistDeg: 10 }),
        skirtMat);
      petal.position.y = 0.36;
      petal.rotation.x = 0.78;
      petal.castShadow = true;
      holder.add(petal);
      group.add(holder);
    }
  }
  return { object3d: group, plan, update(t) {
    timeU.value = t;
    const bob = Math.sin(t * 1.7) * 0.055;
    core.position.y = coreY + bob;
    inner.position.y = coreY + bob;
    core.rotation.y = t * 0.4;
    inner.rotation.y = -t * 0.65;
    const breathe = 0.5 + 0.5 * Math.sin(t * Math.PI);
    coreMat.emissiveIntensity = 0.42 + breathe * 0.3;
    innerMat.opacity = 0.4 + breathe * 0.28;
    spinners.forEach(f => f(t));
  } };
}

// 统一入口: form 名 -> 构建器 (A 变体由 vfx-recipes 现有件承担,
// 返回 null 告知调用方走配方; 未知 fx/variant 抛错不静默 null,
// 与 vfx-gameplay 未知 shape/mode 纪律一致, 防拼写错误静默无特效)
export function makeVfxForm(THREE, fx, variant, opts = {}) {
  if (!VFX_FORM_VARIANTS[fx])
    throw new Error('unknown vfx form: ' + fx);
  if (!VFX_FORM_VARIANTS[fx].includes(variant))
    throw new Error(`unknown vfx variant: ${fx}/${variant}`);
  if (fx === 'explosion' && variant !== 'particles')
    return makeFireballShell(THREE, { variant, ...opts });
  if (fx === 'portal' && variant !== 'disc')
    return makePortalTunnel(THREE, { variant, ...opts });
  if (fx === 'lightning' && variant !== 'strip')
    return makeLightningBolt(THREE, { variant, ...opts });
  if (fx === 'heal' && variant !== 'crystal')
    return makeHealBud(THREE, { variant, ...opts });
  return null;
}
