// systems/impact-kit @approx PARTIAL
// 冲击力通用件: 五拍时序包络 + trauma 震屏/FOV punch 纯函数 + 三值色板 +
// 次级层 (暗背衬/地面光池/冲击环/裂纹/碎屑/前景火花/速度线/rim 环)。
// 规格 spec/particles-and-post.md §1.12。全部 update(t) 纯函数, scrub 一致;
// 随机只来自种子哈希, 无逐帧随机。真 GPU 帧时间 UNVERIFIED。
import { clamp01, fade, hash01, TAU } from './particle-fx.js';

export const IMPACT_MODES = ['burst', 'sustain', 'column', 'ring', 'beam', 'orbit'];

// 参数卫生契约 (与 vfx-gameplay 同口径, 2026-12-22 打磨): 非有限
// 回默认/钳界, 合法参数零回归; 纯核对任意 t 不产 NaN/Infinity
// (t=Infinity 取余韵极限, 旧式 cos(Infinity) 使 scale=NaN)。
const finiteOr = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const timeOr = t => t === Infinity ? 1e4 : Math.max(0, finiteOr(t, 0));
const clampRange = (v, lo, hi, d) =>
  Math.min(hi, Math.max(lo, finiteOr(v, d)));

// 五拍包络: 蓄力(内吸) -> 峰值过冲 -> 沉降 -> 余韵。
// 返回 {phase, charge, punch, settle, afterglow, scale, glow}
// scale 峰值过冲 1.12-1.25 (overshoot 参数), glow 峰值 1 后指数衰减到余韵地板。
// anticipation=蓄力段秒数 (其后 peakAt-anticipation 为 telegraph
// 静止窗, 默认 0.07s 落 spec §1.12 的 50-110ms 带; 旧式该参数
// 从未被读, 相位界写死 u<0.72)。
export function impactEnvelope(t, { anticipation = 0.35, peakAt = 0.42,
  overshoot = 1.18, decay = 2.2, afterglowFloor = 0.22 } = {}) {
  peakAt = Math.max(0, finiteOr(peakAt, 0.42));
  anticipation = clampRange(anticipation, 0, peakAt, Math.min(0.35, peakAt));
  overshoot = clampRange(overshoot, 1, 1.5, 1.18);
  decay = Math.max(0, finiteOr(decay, 2.2)); // 负 decay 使 glow 指数爆炸 (探针 174)
  afterglowFloor = clampRange(afterglowFloor, 0, 1, 0.22);
  const tt = timeOr(t);
  if (tt < peakAt) {
    const u = peakAt > 0 ? tt / peakAt : 1;
    const charge = fade(u);
    // 内吸: 尺度先收到 ~0.82 再冲向峰值 (蓄力读数)。sin(pi*u)
    // 在 u=1 归零使 scale 终点=overshoot 与峰值段连续; 旧式
    // sin(0.72*pi*u) 终点只到 1.04, 峰值帧 scale 跳变 0.139。
    const scale = 1 - 0.18 * Math.sin(Math.PI * u)
      + (overshoot - 1) * Math.pow(u, 6);
    return { phase: tt < anticipation ? 'anticipation' : 'telegraph', charge,
      punch: Math.pow(u, 8), settle: 0,
      // afterglow 峰值段 exp(0)=1, 蓄力段以 u^8 爬升接续
      // (旧式恒 0 后在峰值跳 1)
      afterglow: Math.pow(u, 8),
      scale, glow: 0.25 + 0.75 * Math.pow(u, 4) };
  }
  const dt = tt - peakAt;
  const punch = Math.exp(-dt * 14);            // 1-3 帧峰值闪
  const settle = 1 - Math.exp(-dt * 5.5);      // 沉降进度
  const scale = 1 + (overshoot - 1) * Math.exp(-dt * 4.2)
    * Math.cos(dt * 9);                        // 过冲回摆一次
  const glow = Math.max(afterglowFloor * Math.exp(-dt * 0.55),
    Math.exp(-dt * decay));
  return { phase: dt < 0.09 ? 'climax' : dt < 0.8 ? 'payload' : 'aftermath',
    charge: 1, punch, settle, afterglow: Math.exp(-dt * 0.55),
    scale, glow };
}

// 持续型包络 (传送门/护盾/龙卷/光柱): 开场过冲后呼吸, 无单峰衰减。
export function sustainEnvelope(t, { openAt = 0.5, overshoot = 1.14,
  breatheHz = 0.45, breatheAmp = 0.05 } = {}) {
  openAt = Math.max(0, finiteOr(openAt, 0.5));
  overshoot = clampRange(overshoot, 1, 1.5, 1.14);
  breatheHz = Math.max(0, finiteOr(breatheHz, 0.45));
  breatheAmp = clampRange(breatheAmp, 0, 0.2, 0.05);
  const tt = timeOr(t);
  // openAt=0 为即时全开 (旧式 tt/0.01 使 t=0 仍 charge=0 半开)
  const open = openAt <= 0 ? 1 : fade(clamp01(tt / openAt));
  const over = (overshoot - 1) * Math.exp(-Math.max(0, tt - openAt) * 3.2)
    * (tt >= openAt ? 1 : Math.pow(tt / openAt, 6));
  const breathe = 1 + breatheAmp * Math.sin(tt * TAU * breatheHz)
    * open;
  return { phase: tt < openAt ? 'anticipation' : 'payload', charge: open,
    punch: Math.exp(-Math.abs(tt - openAt) * 12), settle: open,
    afterglow: open, scale: (0.86 + 0.14 * open + over) * breathe,
    glow: 0.35 + 0.65 * open };
}

// trauma 震屏 + FOV punch 纯函数。events: [{at, trauma, dir:[x,y]}]
// shake = trauma^2 (小事件几乎不动, 大事件猛跳), 方向沿力线 + 确定性噪声;
// FOV punch +deg 指数衰减 (tau ~0.2s)。返回相机偏移增量, 调用方叠加。
export function cameraImpact(t, events = [], { fovPerTrauma = 9,
  decayPerSec = 2.6, maxTrauma = 1 } = {}) {
  fovPerTrauma = Math.max(0, finiteOr(fovPerTrauma, 9));
  decayPerSec = Math.max(0, finiteOr(decayPerSec, 2.6));
  maxTrauma = Math.max(0, finiteOr(maxTrauma, 1));
  t = finiteOr(t, 0);
  let rawTrauma = 0, liveSq = 0, fov = 0, dx = 0, dy = 0;
  for (const e of Array.isArray(events) ? events : []) {
    if (!e || !Number.isFinite(e.at)) continue;
    const dt = t - e.at;
    if (dt < 0) continue;
    // trauma 负值旧式使 fovPunch 为负; 非有限整事件丢弃
    const tr = Math.max(0, finiteOr(e.trauma, 0));
    const live = Math.max(0, tr - decayPerSec * dt * tr);
    rawTrauma += live; liveSq += live * live;
    fov += Math.min(7, tr * fovPerTrauma) * Math.exp(-dt / 0.2);
    // dir 是方向须归一: [1,1] 旧式震幅多 √2 倍绕过封顶口径
    let d = [finiteOr(e.dir?.[0], 0.6), finiteOr(e.dir?.[1], 0.8)];
    const dn = Math.hypot(d[0], d[1]);
    d = dn > 0 ? [d[0] / dn, d[1] / dn] : [0.6, 0.8];
    const amp = live * live * 0.16;
    dx += d[0] * amp * Math.sin(t * 47 + e.at * 13);
    dy += d[1] * amp * Math.cos(t * 53 + e.at * 7);
  }
  const trauma = Math.min(maxTrauma, rawTrauma);
  // 震幅须与 trauma 同封顶: 旧式只封 trauma 读数, dx/dy 按
  // Σlive^2 无界叠加 (10 个 trauma=0.7 事件震幅 0.784, 为单
  // 事件 0.078 的 10 倍, trauma 读数却封顶 1)。按
  // capped^2/Σlive^2 缩放使总震幅 ∝ capped trauma^2;
  // 单事件 trauma<=maxTrauma 时因子=1 零回归。
  const shakeK = liveSq > trauma * trauma && liveSq > 0
    ? trauma * trauma / liveSq : 1;
  const roll = trauma * trauma * 0.012 * Math.sin(t * 39);
  return { trauma, shakeX: dx * shakeK, shakeY: dy * shakeK, roll,
    fovPunch: Math.min(7, Math.max(0, fov)) };
}

// 三值色板: 暗 rim / 饱和中体 / 近白热芯 (永不纯白)。输入主体色 [r,g,b] 线性域。
export function impactPalette(color) {
  // 负/非有限通道钳 0 (旧式负色产负 rim/body); 纯黑输入无色相,
  // body/core 退化为灰阶地板 0.25/0.82, 调用方应给带色相主体色
  const [r, g, b] = [0, 1, 2].map(i =>
    Math.max(0, finiteOr(color?.[i], 0)));
  const mx = Math.max(r, g, b, 1e-4);
  const sat = [r / mx, g / mx, b / mx];
  return {
    rim: sat.map(c => c * 0.16),                       // 暗饱和背衬
    body: sat.map(c => 0.25 + c * 0.75),              // 饱和中体
    core: sat.map(c => 0.82 + c * 0.18),              // 近白热芯 (带色偏)
    ground: sat.map(c => c * 0.55),                   // 地面光池
  };
}

// 选择性 bloom 纪律: threshold 只溢热芯 (HDR>1), strength/radius 克制带。
// strength 上限取 spec §1.12 带顶 0.45 (旧式 0.5 在 intensity>=1.43
// 越带; intensity=1 时 0.44 不变), 负/非有限 intensity 不产负强度。
export function bloomDiscipline(intensity = 1) {
  const i = clampRange(intensity, 0, 1.5, 1);
  return { threshold: 1.02, strength: Math.min(0.45, 0.3 + 0.14 * i),
    radius: 0.3 };
}

// 主体占幅靶: 峰值帧 bbox 高/宽占画幅下限 (持续型放宽)。
export function framingTarget(mode = 'burst') {
  return mode === 'sustain' || mode === 'orbit'
    ? { minHeightFrac: 0.45, minWidthFrac: 0.32 }
    : { minHeightFrac: 0.55, minWidthFrac: 0.35 };
}

const VERT = `varying vec2 vUv; void main(){ vUv=uv;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
// 地面光池: 中心热芯 -> 饱和中体 -> 暗 rim 三值径向, 噪声裂纹暗纹
const POOL_FRAG = `varying vec2 vUv; uniform vec3 uCore; uniform vec3 uBody;
uniform vec3 uRim; uniform float uGlow; uniform float uCrack;
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
void main(){ vec2 p=vUv*2.0-1.0; float r=length(p);
  float ang=atan(p.y,p.x);
  float crack=smoothstep(0.62,0.95,noise(vec2(ang*4.5,r*7.0)))
    *smoothstep(1.0,0.35,r)*uCrack;
  vec3 col=mix(uCore,uBody,smoothstep(0.0,0.45,r));
  col=mix(col,uRim,smoothstep(0.45,1.0,r));
  float a=(smoothstep(1.0,0.12,r)*0.34+crack*0.55)*uGlow;
  col+=uCore*crack*1.6;
  gl_FragColor=vec4(col*(0.45+uGlow*0.55),a); }`;
// 暗背衬光晕盘: 主体后暗饱和晕 + rim 亮边, 给剪影对比 (billboard)
const HALO_FRAG = `varying vec2 vUv; uniform vec3 uRim; uniform vec3 uBody;
uniform float uGlow;
void main(){ vec2 p=vUv*2.0-1.0; float r=length(p);
  float disc=smoothstep(1.0,0.55,r);
  float rim=smoothstep(0.16,0.0,abs(r-0.82));
  vec3 col=uRim*disc*0.9+uBody*rim*0.85;
  float a=(disc*0.10+rim*0.03)*uGlow;
  gl_FragColor=vec4(col,a); }`;

function radialLines(THREE, count, color, seed) {
  const pos = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + hash01(seed, i, 3) * 0.3;
    const r0 = 0.55 + hash01(seed, i, 4) * 0.3;
    const r1 = r0 + 0.5 + hash01(seed, i, 5) * 0.9;
    pos.set([Math.cos(a) * r0, Math.sin(a) * r0, 0,
      Math.cos(a) * r1, Math.sin(a) * r1, 0], i * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({
    color: new THREE.Color(...color), transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false }));
}

// 次级层套件。opts: color[r,g,b] radius 主体半径 height 主体高 mode
// intensity 0-1.5 peakAt 峰值时刻 seed groundY
export function makeImpactKit(THREE, opts = {}) {
  let { color = [1, 0.55, 0.2], radius = 2.2, height = 2.6,
    mode = 'burst', intensity = 1, peakAt = 0.42, seed = 11,
    groundY = 0, groundDose = 1, noiseDose = 1 } = opts;
  if (!IMPACT_MODES.includes(mode))
    throw new Error('unknown impact mode: ' + mode);
  radius = Math.max(0, finiteOr(radius, 2.2));
  height = Math.max(0, finiteOr(height, 2.6));
  intensity = clampRange(intensity, 0, 1.5, 1);
  peakAt = Math.max(0, finiteOr(peakAt, 0.42));
  seed = finiteOr(seed, 11); groundY = finiteOr(groundY, 0);
  groundDose = clampRange(groundDose, 0, 2, 1);
  const pal = impactPalette(color);
  const group = new THREE.Group();
  const sustain = mode === 'sustain' || mode === 'orbit' || mode === 'column';

  // 暗背衬光晕盘 (billboard, 主体后)
  const haloMat = new THREE.ShaderMaterial({ vertexShader: VERT,
    fragmentShader: HALO_FRAG, transparent: true, depthWrite: false,
    uniforms: { uRim: { value: new THREE.Vector3(...pal.rim) },
      uBody: { value: new THREE.Vector3(...pal.body) },
      uGlow: { value: 0 } } });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2.5, radius * 2.5),
    haloMat);
  halo.position.y = height * 0.52; halo.renderOrder = 1;
  halo.userData.noDepth = true;
  group.add(halo);

  // 地面光池 + 裂纹
  const poolMat = new THREE.ShaderMaterial({ vertexShader: VERT,
    fragmentShader: POOL_FRAG, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uCore: { value: new THREE.Vector3(...pal.core) },
      uBody: { value: new THREE.Vector3(...pal.body) },
      uRim: { value: new THREE.Vector3(...pal.rim) },
      uGlow: { value: 0 }, uCrack: { value: mode === 'burst' ? 1 : 0.45 } } });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(radius * 1.55, 48),
    poolMat);
  pool.rotation.x = -Math.PI / 2; pool.position.y = groundY + 0.03;
  pool.renderOrder = 2; pool.userData.noDepth = true;
  group.add(pool);

  // 冲击环 (地面扩张 + 竖直光学环 burst 双环)
  const ringMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(...pal.body), transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const groundRing = new THREE.Mesh(
    new THREE.RingGeometry(0.92, 1.0, 72), ringMat);
  groundRing.rotation.x = -Math.PI / 2; groundRing.position.y = groundY + 0.05;
  groundRing.renderOrder = 3; groundRing.userData.noDepth = true;
  group.add(groundRing);
  const airRing = new THREE.Mesh(new THREE.RingGeometry(0.94, 1.0, 72),
    ringMat.clone());
  airRing.position.y = height * 0.5; airRing.renderOrder = 3;
  airRing.userData.noDepth = true;
  group.add(airRing);

  // 碎屑 (实例化四面体, 解析弹道, 大小变体防均匀假)
  const debrisN = mode === 'burst' ? 90 : 42;
  const debris = new THREE.InstancedMesh(
    new THREE.TetrahedronGeometry(0.09),
    new THREE.MeshStandardMaterial({ color: 0x2a2320, roughness: 0.9,
      emissive: new THREE.Color(...pal.body), emissiveIntensity: 0.12 }),
    debrisN);
  debris.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(debris);
  const debrisSeed = Array.from({ length: debrisN }, (_, i) => ({
    a: hash01(seed, i, 1) * TAU, sp: 1.6 + hash01(seed, i, 2) * 3.4,
    up: 2.2 + hash01(seed, i, 6) * 3.6, s: 0.45 + hash01(seed, i, 7) * 1.5,
    rot: hash01(seed, i, 8) * TAU, delay: hash01(seed, i, 9) * 0.12 }));

  // 前景火花 (Points, 向相机侧漂移的大而虚的亮点层)
  const sparkN = 130;
  const sparkPos = new Float32Array(sparkN * 3);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({
    color: new THREE.Color(...pal.core), size: 0.055, transparent: true,
    opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  sparks.renderOrder = 6; sparks.userData.noDepth = true;
  group.add(sparks);
  const sparkSeed = Array.from({ length: sparkN }, (_, i) => ({
    a: hash01(seed, i, 11) * TAU, r: 0.3 + hash01(seed, i, 12) * radius,
    up: 0.8 + hash01(seed, i, 13) * 2.6, life: 0.7 + hash01(seed, i, 14) * 1.1,
    ph: hash01(seed, i, 15) }));

  // 速度线 (峰值帧放射, burst/beam)
  const lines = radialLines(THREE, 44, pal.core, seed);
  lines.position.y = height * 0.5; lines.scale.setScalar(radius);
  lines.renderOrder = 5; lines.userData.noDepth = true;
  group.add(lines);

  const dummy = new THREE.Object3D();
  function update(t, camera = null) {
    t = timeOr(t);
    const env = sustain
      ? sustainEnvelope(t, { openAt: peakAt })
      : impactEnvelope(t, { peakAt });
    const k = intensity;
    haloMat.uniforms.uGlow.value = (0.3 + 0.55 * env.glow) * k;
    if (camera) halo.quaternion.copy(camera.quaternion);
    poolMat.uniforms.uGlow.value = env.glow * k * 0.8 * groundDose;
    pool.scale.setScalar(0.55 + 0.45 * env.charge
      + 0.25 * env.punch);
    // 冲击环: 峰值后扩张衰减; 持续型呼吸环
    if (sustain) {
      const rr = radius * (1.02 + 0.1 * Math.sin(t * 2.4));
      groundRing.scale.setScalar(rr);
      groundRing.material.opacity = 0.20 * env.glow * k * groundDose;
      airRing.scale.setScalar(radius * 0.98);
      airRing.material.opacity = 0.015 * env.glow * k;
    } else {
      const dt = Math.max(0, t - peakAt);
      const rr = radius * (0.35 + 2.1 * (1 - Math.exp(-dt * 3.4)));
      groundRing.scale.setScalar(rr);
      groundRing.material.opacity = 0.5 * Math.exp(-dt * 2.6) * k * groundDose
        * (t >= peakAt ? 1 : 0);
      airRing.scale.setScalar(radius * (0.4 + 1.7 * (1 - Math.exp(-dt * 4.5))));
      airRing.material.opacity = 0.13 * Math.exp(-dt * 3.4) * k
        * (t >= peakAt ? 1 : 0);
    }
    if (camera) airRing.quaternion.copy(camera.quaternion);
    // 碎屑弹道: 峰值后飞出, 重力落回地面停住 (余韵焦痕层)
    for (let i = 0; i < debrisN; i++) {
      const d = debrisSeed[i];
      const lt = sustain ? ((t * 0.35 + d.delay * 4) % 2.4)
        : Math.max(0, t - peakAt - d.delay);
      const x = Math.cos(d.a) * d.sp * lt * 0.62;
      const z = Math.sin(d.a) * d.sp * lt * 0.62;
      let y = groundY + 0.25 + d.up * lt - 4.4 * lt * lt;
      const landed = y <= groundY + 0.05;
      if (landed) y = groundY + 0.05;
      const vis = sustain ? env.charge : (t >= peakAt ? 1 : 0);
      dummy.position.set(x, y, z);
      dummy.rotation.set(d.rot + lt * 3, d.rot * 2 + lt * 2.2, d.rot);
      dummy.scale.setScalar(d.s * vis * (0.42 + 0.18 * k) * (0.3 + 0.7 * noiseDose));
      dummy.updateMatrix();
      debris.setMatrixAt(i, dummy.matrix);
    }
    debris.instanceMatrix.needsUpdate = true;
    debris.material.emissiveIntensity = 0.05 + 0.3 * env.glow * k;
    // 前景火花: 循环上升漂移
    for (let i = 0; i < sparkN; i++) {
      const s = sparkSeed[i];
      const u = ((t / s.life) + s.ph) % 1;
      const a = s.a + t * (mode === 'orbit' ? 0.9 : 0.25);
      sparkPos[i * 3] = Math.cos(a) * s.r * (0.5 + u * 0.9);
      sparkPos[i * 3 + 1] = groundY + 0.15 + u * s.up;
      sparkPos[i * 3 + 2] = Math.sin(a) * s.r * (0.5 + u * 0.9);
    }
    sparkGeo.attributes.position.needsUpdate = true;
    sparks.material.opacity = (0.14 + 0.4 * env.glow) * k * noiseDose;
    // 速度线只在峰值窗出现
    lines.material.opacity = (mode === 'burst' || mode === 'beam')
      ? 0.75 * env.punch * k * noiseDose : 0.22 * env.punch * k * noiseDose;
    lines.scale.setScalar(radius * (0.8 + 0.55 * env.punch));
    if (camera) lines.quaternion.copy(camera.quaternion);
    return env;
  }
  return { group, update, palette: pal,
    stats: { debris: debrisN, sparks: sparkN, mode } };
}

// 主体凝聚核心: 语义变体实体芯 + 暗壳 + 小热芯 + 收窄光柱 + 形状族碎片。
// 弱主体道(只有线条/平面/雾)的凝聚锚点; dose 0-1.5 控制尺度与亮度。
// impact3 轮A: 通用白球/白三角/梯形柱同质化被逐道审计判为细节关键差异,
// variant 逐道语义形态 + 三值色 (暗壳/饱和中体/小热芯<=0.38coreR) +
// 碎片形状族分化。默认 variant='orb' 保留旧形态族但三值色收敛。
export const CORE_VARIANTS = ['orb', 'ember', 'eye', 'node', 'crystal',
  'flame', 'frost', 'rune-ring', 'hex', 'vortex', 'star', 'sun', 'soul',
  'warn', 'lens', 'blade', 'shatter', 'wisp', 'blackdisc'];
const SHARD_GEO = {
  crystal: t => new t.ConeGeometry(0.30, 1.15, 5),      // 冰片/晶屑
  frost: t => new t.ConeGeometry(0.26, 1.3, 4),
  flame: t => new t.BoxGeometry(0.14, 0.85, 0.14),      // 火星长条
  ember: t => new t.DodecahedronGeometry(0.34),         // 石块/余烬
  soul: t => new t.OctahedronGeometry(0.34),            // 魂屑
  wisp: t => new t.OctahedronGeometry(0.30),
  blade: t => new t.ConeGeometry(0.34, 1.1, 3),         // 刃片扁锥
  shatter: t => new t.TetrahedronGeometry(0.42),
};
function coreGeometry(THREE, variant, r) {
  switch (variant) {
    case 'ember': return new THREE.DodecahedronGeometry(r, 0);
    case 'eye': case 'rune-ring': return new THREE.TorusGeometry(r * 0.92, r * 0.30, 10, 36);
    case 'node': case 'star': return new THREE.OctahedronGeometry(r, 0);
    case 'crystal': case 'frost': return new THREE.ConeGeometry(r * 0.72, r * 2.5, 6);
    case 'flame': return new THREE.ConeGeometry(r * 0.78, r * 2.6, 12);
    case 'hex': return new THREE.CylinderGeometry(r * 0.85, r * 0.85, r * 1.5, 6);
    case 'vortex': return new THREE.ConeGeometry(r * 1.05, r * 2.4, 20, 1, true);
    case 'sun': return new THREE.CylinderGeometry(r, r, r * 0.22, 28);
    case 'soul': case 'wisp': return new THREE.SphereGeometry(r * 0.82, 18, 14);
    case 'warn': return new THREE.OctahedronGeometry(r, 0);
    case 'lens': return new THREE.OctahedronGeometry(r, 0);
    case 'blade': return new THREE.ConeGeometry(r * 0.55, r * 2.9, 4);
    case 'shatter': return new THREE.IcosahedronGeometry(r, 0);
    case 'blackdisc': return new THREE.SphereGeometry(r * 0.78, 24, 18);
    default: return new THREE.IcosahedronGeometry(r, 1);
  }
}
export function makeSubjectCore(THREE, opts = {}) {
  const { color = [1, 0.55, 0.2], radius = 2.2, height = 2.6,
    dose = 1, seed = 7, variant = 'orb', contact = 0 } = opts;
  if (!CORE_VARIANTS.includes(variant))
    throw new Error('unknown core variant: ' + variant);
  const pal = impactPalette(color);
  const group = new THREE.Group();
  const coreR = radius * 0.20 * dose;
  const cy = height * 0.52;
  // 三值色: 中体饱和带暗 (body*0.72) 而非近白; 热芯小而亮只占中心
  const bodyCol = pal.body.map(c => c * 0.72);
  const dark = variant === 'blackdisc' || variant === 'vortex';
  const core = new THREE.Mesh(coreGeometry(THREE, variant, coreR),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(...(dark ? pal.rim.map(c => c * 0.5) : bodyCol)),
      emissive: new THREE.Color(...pal.body),
      emissiveIntensity: dark ? 0.08 : 0.34,
      roughness: variant === 'soul' || variant === 'wisp' ? 0.6 : 0.32,
      flatShading: !['soul', 'wisp', 'blackdisc', 'sun', 'eye'].includes(variant),
      transparent: variant === 'vortex' || variant === 'wisp',
      opacity: variant === 'vortex' ? 0.5 : variant === 'wisp' ? 0.75 : 1,
      side: variant === 'vortex' ? THREE.DoubleSide : THREE.FrontSide }));
  core.position.y = cy;
  if (variant === 'node' || variant === 'star') core.scale.set(0.62, 1.65, 0.62);
  if (variant === 'lens') core.scale.set(1.7, 0.55, 0.55);
  if (variant === 'warn') core.scale.set(1.25, 0.72, 1.25);
  if (variant === 'soul') core.scale.set(0.85, 1.3, 0.85);
  if (variant === 'wisp') core.scale.set(1.25, 0.8, 1.25);
  if (variant === 'blade') core.rotation.z = 0.85;
  if (variant === 'sun') core.rotation.x = Math.PI / 2.6;
  if (variant === 'vortex') core.rotation.x = Math.PI; // 漏斗口朝上
  if (variant === 'eye') core.rotation.x = 0.25;
  if (variant === 'rune-ring') core.rotation.x = Math.PI / 2.15;
  group.add(core);
  // 晶簇副晶 (crystal/frost/heal 语义: 主晶+两副晶不对称)
  const subCrystals = [];
  if (variant === 'crystal' || variant === 'frost') {
    for (const [dx, dz, s, tilt] of [[-0.85, 0.25, 0.62, 0.38], [0.8, -0.3, 0.48, -0.45]]) {
      const sub = new THREE.Mesh(coreGeometry(THREE, variant, coreR * s),
        core.material);
      sub.position.set(dx * coreR, cy - coreR * 0.55, dz * coreR);
      sub.rotation.z = tilt; group.add(sub); subCrystals.push(sub);
    }
  }
  // 小热芯: 半径 <=0.38 coreR, 近白只占中心 (黑盘/涡/雾无热芯)
  let hot = null;
  if (!dark && variant !== 'wisp') {
    hot = new THREE.Mesh(new THREE.SphereGeometry(coreR * 0.36, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(...pal.core) }));
    hot.position.y = cy; hot.userData.noDepth = true;
    group.add(hot);
  }
  // 黑盘吸积环 / 门眼内环
  let disc = null;
  if (variant === 'blackdisc' || variant === 'eye') {
    disc = new THREE.Mesh(new THREE.TorusGeometry(coreR * 1.55, coreR * 0.16, 8, 44),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(...pal.body),
        transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending,
        depthWrite: false }));
    disc.position.y = cy;
    disc.rotation.x = variant === 'blackdisc' ? Math.PI / 2.35 : 0.25;
    disc.userData.noDepth = true; group.add(disc);
  }
  // 暗 rim 壳: 线框降不透明, 只给边缘分离不抢形态
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(coreR * 1.5, 0),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(...pal.rim),
      transparent: true, opacity: 0.16, wireframe: true,
      blending: THREE.AdditiveBlending, depthWrite: false }));
  shell.position.y = cy; shell.userData.noDepth = true;
  group.add(shell);
  // 光柱收窄降罩感: 半径减半、不透明减半, 柱只作能量读数
  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(coreR * 0.34, coreR * 0.72, height * 0.95, 20, 1, true),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(...pal.body),
      transparent: true, opacity: 0.07 * dose, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false }));
  pillar.position.y = height * 0.48; pillar.userData.noDepth = true;
  group.add(pillar);
  // 接触层 (轮B contact>0): 暗接触盘 + 彩色过渡环, 核心落地不悬空
  let contactDisc = null, contactRing = null;
  if (contact > 0) {
    contactDisc = new THREE.Mesh(new THREE.CircleGeometry(coreR * 2.6, 36),
      new THREE.MeshBasicMaterial({ color: 0x06070c, transparent: true,
        opacity: 0.42 * contact, depthWrite: false }));
    contactDisc.rotation.x = -Math.PI / 2; contactDisc.position.y = 0.04;
    contactDisc.renderOrder = 2; contactDisc.userData.noDepth = true;
    group.add(contactDisc);
    contactRing = new THREE.Mesh(new THREE.RingGeometry(coreR * 2.35, coreR * 2.95, 48),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(...pal.body),
        transparent: true, opacity: 0.30 * contact, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false }));
    contactRing.rotation.x = -Math.PI / 2; contactRing.position.y = 0.05;
    contactRing.renderOrder = 3; contactRing.userData.noDepth = true;
    group.add(contactRing);
  }
  // 碎片形状族分化 + 中体色 (非白三角)
  const shardN = 14;
  const shardGeoFn = SHARD_GEO[variant] || (t => new t.OctahedronGeometry(0.36));
  const shardGeo = shardGeoFn(THREE);
  shardGeo.scale(coreR, coreR, coreR);
  const shards = new THREE.InstancedMesh(shardGeo,
    new THREE.MeshStandardMaterial({ color: new THREE.Color(...bodyCol),
      emissive: new THREE.Color(...pal.body), emissiveIntensity: 0.10,
      flatShading: true, roughness: 0.35 }), shardN);
  shards.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(shards);
  const dummy = new THREE.Object3D();
  const baseScale = core.scale.clone();
  function update(t) {
    const pulse = 1 + 0.07 * Math.sin(t * 5.2);
    core.scale.copy(baseScale).multiplyScalar(pulse);
    if (variant !== 'blade' && variant !== 'sun' && variant !== 'vortex')
      core.rotation.y = t * (variant === 'eye' || variant === 'rune-ring' ? 0.5 : 0.9);
    shell.rotation.y = -t * 0.55; shell.rotation.z = t * 0.3;
    shell.scale.setScalar(1 + 0.05 * Math.sin(t * 5.2 + 1.2));
    pillar.material.opacity = (0.05 + 0.035 * Math.sin(t * 5.2)) * dose;
    if (hot) hot.scale.setScalar(1 + 0.16 * Math.sin(t * 5.2 + 0.6));
    if (disc) disc.rotation.z = t * 0.8;
    if (contactRing) {
      const cs = 1 + 0.08 * Math.sin(t * 3.1);
      contactRing.scale.setScalar(cs);
      contactRing.material.opacity = (0.24 + 0.10 * Math.sin(t * 3.1)) * contact;
    }
    for (let i = 0; i < shardN; i++) {
      const a = (i / shardN) * TAU + t * 1.35;
      const rr = coreR * (2.1 + 0.35 * Math.sin(t * 2.1 + i * 1.7));
      dummy.position.set(Math.cos(a) * rr,
        cy + Math.sin(a * 2 + t * 1.8) * coreR * 0.85,
        Math.sin(a) * rr);
      dummy.rotation.set(t * 2 + i, i * 1.3, t * 1.4);
      dummy.scale.setScalar(0.42 + hash01(seed, i, 21) * 0.5);
      dummy.updateMatrix(); shards.setMatrixAt(i, dummy.matrix);
    }
    shards.instanceMatrix.needsUpdate = true;
    return { pulse };
  }
  return { group, update, stats: { shards: shardN, coreR, variant,
    hotR: hot ? coreR * 0.36 : 0 } };
}
