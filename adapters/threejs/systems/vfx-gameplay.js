// systems/vfx-gameplay @approx PARTIAL
// 玩法向特效九族: 预警 telegraph / 光束 beam / 斩击 slash / 投射物
// projectile / 冲击帧 impact-frame / 互动雾 ground-fog / 黑洞
// black-hole / 法阵喷发 rune-eruption / 齐射 volley。
// 2026-12-22 吸收 00GameDevs 特效库的
// 机制分类与生命周期思想后原创实现 (未复制其代码/资产/文案)。
// 纪律: 状态是 t 的纯函数 (scrub/倒带与连续播放一致); 视觉范围与
// 玩法判定共用同一几何真值 (telegraphContains), 禁止"看起来在圈外
// 却被打中"。THREE 由调用方注入。规格 spec/particles-and-post.md §1.11。

const finiteOr = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp01 = v => v === Infinity ? 1 : v === -Infinity ? 0
  : Math.min(1, Math.max(0, finiteOr(v, 0)));
// 参数卫生契约 (2026-12-22 深挖): 时长 0=跳过该相位 (合法), 负钳 0,
// 非有限回默认值; 纯核对有限 t 永不产 NaN/Infinity。合法参数零回归。
const dur = (v, d) => Math.max(0, finiteOr(v, d));
const nonNeg = (v, d) => Math.max(0, finiteOr(v, d));
const easeOut = u => 1 - (1 - u) * (1 - u);
const easeIn = u => u * u;

// ---------- 纯核: 生命周期状态 (t 秒, 纯函数) ----------

// 预警: 外框=完整危险范围 (恒显), 填色比例=倒数进度 (面积口径)。
// warn 期 fill 0->1; fire 期闪烁一帧量级后 done 消失。
export function telegraphState(t, { duration = 1.2, fireHold = 0.12 } = {}) {
  duration = dur(duration, 1.2); fireHold = dur(fireHold, 0.12);
  if (t < 0) return { phase: 'idle', fill: 0, alpha: 0, edge: 0 };
  if (t < duration) {
    const fill = clamp01(t / duration);
    // 末段边缘加速脉冲: 瞬时频率 6+26*fill^2 (rad/s), 相位取其积分
    // 6t+26t^3/(3*duration^2); 直接 t*freq(t) 会让实际频率冲到 84
    // (2026-12-22 探针实测), 读数加速失真。
    const phase = 6 * t + 26 * t ** 3 / (3 * duration * duration);
    const edge = 0.55 + 0.45 * Math.sin(phase);
    return { phase: 'warn', fill, alpha: 1, edge };
  }
  if (t < duration + fireHold)
    return { phase: 'fire', fill: 1, alpha: 1, edge: 1 };
  return { phase: 'done', fill: 1, alpha: 0, edge: 0 };
}

// 玩法判定真值: 与视觉外框同一几何。shape: circle|sector|rect。
// 坐标系: 指示器局部 XZ 平面, sector/rect 朝向 +X。
export function telegraphContains(shape, p, x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const okDim = v => Number.isFinite(v) && v >= 0;
  if (shape === 'circle')
    return okDim(p.radius) && x * x + z * z <= p.radius * p.radius;
  if (shape === 'sector') {
    if (!okDim(p.radius) || !(p.angle > 0) || !Number.isFinite(p.angle))
      return false;
    const r2 = x * x + z * z;
    if (r2 > p.radius * p.radius) return false;
    if (r2 < 1e-12) return true;
    const ang = Math.abs(Math.atan2(z, x));
    return ang <= p.angle / 2;
  }
  if (shape === 'rect')
    return okDim(p.length) && okDim(p.width)
      && x >= 0 && x <= p.length && Math.abs(z) <= p.width / 2;
  return false;
}

// 填色几何比例: circle 用半径 sqrt(fill) 使已填面积=fill (读数诚实);
// sector 用角度比例 (面积同样=fill); rect 用长度比例。
export function telegraphFillScale(shape, fill) {
  const f = clamp01(fill);
  if (shape === 'circle') return Math.sqrt(f);
  return f;
}

// 光束: 蓄力 (源点聚光, 无束) -> 发射 (束宽过冲回落) -> 持续 -> 消散。
export function beamState(t, { charge = 0.45, fire = 0.9, fade = 0.35 } = {}) {
  charge = dur(charge, 0.45); fire = dur(fire, 0.9); fade = dur(fade, 0.35);
  if (t < 0) return { phase: 'idle', width: 0, alpha: 0, orb: 0, impact: 0 };
  if (t < charge) {
    const u = t / charge;
    return { phase: 'charge', width: 0, alpha: 0, orb: easeIn(u), impact: 0 };
  }
  const ft = t - charge;
  if (ft < fire) {
    const u = ft / fire;
    // 发射瞬间宽度过冲 1.35 -> 1.0 (前 18%), 之后呼吸微抖
    const over = ft < 0.16 ? 1 + 0.35 * Math.sin((ft / 0.16) * Math.PI) : 1;
    const breathe = 1 + 0.05 * Math.sin(ft * 31);
    return { phase: 'fire', width: over * breathe, alpha: 1,
      orb: 1 - 0.4 * u, impact: Math.min(1, ft / 0.08) };
  }
  const dt = ft - fire;
  if (dt < fade) {
    const u = dt / fade;
    // fade 起点=fire 终点真值 (含呼吸相位/短 fire 未满的 impact),
    // 否则短 fire 时 width 跳变 0.36/impact 跳变 0.38 (探针实测)
    const overEnd = fire < 0.16 ? 1 + 0.35 * Math.sin((fire / 0.16) * Math.PI) : 1;
    const wEnd = overEnd * (1 + 0.05 * Math.sin(fire * 31));
    return { phase: 'fade', width: wEnd * (1 - easeOut(u)), alpha: 1 - u,
      orb: 0.6 * (1 - u), impact: Math.min(1, fire / 0.08) * (1 - u) };
  }
  return { phase: 'done', width: 0, alpha: 0, orb: 0, impact: 0 };
}

// 斩击弧: 扫掠头角从 -arc/2 到 +arc/2, 尾迹 alpha 沿角衰减;
// 扫完后整体淡出。head 为已扫比例 0..1。
export function slashState(t, { duration = 0.42, fade = 0.3 } = {}) {
  duration = dur(duration, 0.42); fade = dur(fade, 0.3);
  if (t < 0) return { phase: 'idle', head: 0, alpha: 0 };
  if (t < duration) {
    const u = t / duration;
    // 先快后慢: 刃口速度前段最高 (easeOut 的导数单调减)
    return { phase: 'sweep', head: easeOut(u), alpha: Math.min(1, u / 0.12) };
  }
  const dt = t - duration;
  if (dt < fade) return { phase: 'fade', head: 1, alpha: 1 - dt / fade };
  return { phase: 'done', head: 1, alpha: 0 };
}

// 投射物: 飞行 (头+拖尾) -> 命中 (闪光环扩张) -> 残留 (地面痕迹渐暗)。
export function projectileState(t,
  { flight = 0.8, impact = 0.35, residue = 2.2 } = {}) {
  flight = dur(flight, 0.8); impact = dur(impact, 0.35);
  residue = dur(residue, 2.2);
  if (t < 0) return { phase: 'idle', u: 0, head: 0, flash: 0, mark: 0 };
  if (t < flight)
    return { phase: 'flight', u: t / flight, head: 1, flash: 0, mark: 0 };
  const it = t - flight;
  if (it < impact) {
    const u = it / impact;
    return { phase: 'impact', u: 1, head: 0, flash: 1 - easeOut(u),
      mark: Math.min(1, u / 0.3) };
  }
  const rt = it - impact;
  if (rt < residue)
    return { phase: 'residue', u: 1, head: 0, flash: 0,
      mark: 1 - easeIn(rt / residue) };
  return { phase: 'done', u: 1, head: 0, flash: 0, mark: 0 };
}

// ---------- Three.js 构建 (THREE 注入) ----------

function basicMat(THREE, color, opacity, additive = true) {
  return new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: THREE.DoubleSide });
}

// 预警指示器: 平贴 XZ (y=0.02 防 z-fight; 斜面由调用方旋转 group)。
// 返回 {group, update(t)}; update 纯函数可 scrub。
export function makeTelegraph(THREE, opts = {}) {
  let { shape = 'circle', radius = 2.2, angle = 1.5, length = 4.5,
    width = 1.6, color = 0xff3b30, duration = 1.2, fireHold = 0.12 } = opts;
  if (!['circle', 'sector', 'rect'].includes(shape))
    throw new Error('unknown telegraph shape: ' + shape);
  radius = nonNeg(radius, 2.2); angle = nonNeg(angle, 1.5);
  length = nonNeg(length, 4.5); width = nonNeg(width, 1.6);
  const group = new THREE.Group();
  group.name = 'telegraph-' + shape;
  const seg = 64;
  // 外框: 完整危险范围轮廓 (恒显, 线宽靠双环/双边几何而非 lineWidth)
  const edgePts = [];
  if (shape === 'circle') {
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      edgePts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
    }
  } else if (shape === 'sector') {
    edgePts.push(new THREE.Vector3(0, 0, 0));
    for (let i = 0; i <= seg; i++) {
      const a = -angle / 2 + (i / seg) * angle;
      edgePts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
    }
    edgePts.push(new THREE.Vector3(0, 0, 0));
  } else {
    edgePts.push(
      new THREE.Vector3(0, 0, -width / 2), new THREE.Vector3(length, 0, -width / 2),
      new THREE.Vector3(length, 0, width / 2), new THREE.Vector3(0, 0, width / 2),
      new THREE.Vector3(0, 0, -width / 2));
  }
  const edgeGeo = new THREE.BufferGeometry().setFromPoints(edgePts);
  const edgeMat = new THREE.LineBasicMaterial({ color, transparent: true });
  const edge = new THREE.Line(edgeGeo, edgeMat);
  edge.position.y = 0.03;
  group.add(edge);
  // 填色: 面积比例=倒数进度
  let fillMesh;
  const fillMat = basicMat(THREE, color, 0.32, false);
  if (shape === 'circle') {
    fillMesh = new THREE.Mesh(new THREE.CircleGeometry(radius, seg), fillMat);
    fillMesh.rotation.x = -Math.PI / 2;
  } else if (shape === 'sector') {
    // 扇形 fan 几何, drawRange 按 fill 截取 (角度比例=面积比例)
    const pos = [0, 0, 0];
    const idx = [];
    for (let i = 0; i <= seg; i++) {
      const a = -angle / 2 + (i / seg) * angle;
      pos.push(Math.cos(a) * radius, 0, Math.sin(a) * radius);
      if (i < seg) idx.push(0, i + 1, i + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    fillMesh = new THREE.Mesh(g, fillMat);
  } else {
    fillMesh = new THREE.Mesh(new THREE.PlaneGeometry(length, width), fillMat);
    fillMesh.rotation.x = -Math.PI / 2;
    fillMesh.geometry.translate(length / 2, 0, 0);
  }
  fillMesh.position.y = 0.02;
  fillMesh.renderOrder = 5;
  group.add(fillMesh);
  const update = t => {
    const s = telegraphState(t, { duration, fireHold });
    group.visible = s.alpha > 0;
    edgeMat.opacity = s.alpha * (0.55 + 0.45 * s.edge);
    fillMat.opacity = 0.32 * s.alpha * (s.phase === 'fire' ? 2.2 : 1);
    const f = telegraphFillScale(shape, s.fill);
    if (shape === 'circle') fillMesh.scale.set(f, f, 1);
    else if (shape === 'sector')
      fillMesh.geometry.setDrawRange(0, Math.floor(seg * s.fill) * 3);
    else fillMesh.scale.set(f, 1, 1);
    return s;
  };
  update(0);
  return { group, update };
}

// 定向光束: 沿 +X 发射, 源点在原点, 命中点在 x=length。
// 芯 (白热细柱) + 晕 (彩色粗柱) + 源点蓄力球 + 命中扩散盘。
export function makeBeam(THREE, opts = {}) {
  let { length = 7, radius = 0.16, color = 0x66ccff,
    charge = 0.45, fire = 0.9, fade = 0.35 } = opts;
  length = nonNeg(length, 7); radius = nonNeg(radius, 0.16);
  const group = new THREE.Group();
  group.name = 'beam';
  const cyl = (r, mat) => {
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r, length, 20, 1, true), mat);
    m.rotation.z = Math.PI / 2; // Y 轴 -> X 轴
    m.position.x = length / 2;
    m.renderOrder = 8;
    return m;
  };
  const haloMat = basicMat(THREE, color, 0.2);
  const coreMat = basicMat(THREE, 0xffffff, 0.95);
  const halo = cyl(radius * 2.6, haloMat);
  const core = cyl(radius, coreMat);
  const orbMat = basicMat(THREE, color, 0.9);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(radius * 2.2, 24, 16), orbMat);
  orb.renderOrder = 9;
  const impactMat = basicMat(THREE, color, 0.8);
  const impact = new THREE.Mesh(new THREE.CircleGeometry(radius * 5, 32), impactMat);
  impact.rotation.y = Math.PI / 2;
  impact.position.x = length;
  impact.renderOrder = 9;
  group.add(halo, core, orb, impact);
  const update = t => {
    const s = beamState(t, { charge, fire, fade });
    const w = Math.max(0.0001, s.width);
    // 圆柱本地轴=Y, scale 在 rotation 之前作用: 宽度缩放必须落在
    // 本地 X/Z。旧式 (1,w,w) 缩的是长度+单侧径向, 过冲期光束
    // 伸长 35% 穿过命中点且截面椭圆 (2026-12-22 深挖查获)。
    halo.scale.set(w, 1, w);
    core.scale.set(w, 1, w);
    halo.visible = core.visible = s.width > 0.001;
    haloMat.opacity = 0.2 * s.alpha;
    coreMat.opacity = 0.95 * s.alpha;
    orb.visible = s.orb > 0.01;
    const os = 0.3 + s.orb;
    orb.scale.set(os, os, os);
    orbMat.opacity = 0.9 * Math.min(1, s.orb + 0.2);
    impact.visible = s.impact > 0.01;
    const is = 0.4 + 0.6 * s.impact;
    impact.scale.set(is, is, 1);
    impactMat.opacity = 0.8 * s.impact;
    return s;
  };
  update(0);
  return { group, update };
}

// 斩击弧: XY 平面环带扇区, uv.x=角比例; shader 按 head 截断并沿角衰减,
// 刃口亮线在 head 处。group 朝向由调用方摆 (通常面对相机/沿挥砍面)。
export function makeSlashArc(THREE, opts = {}) {
  let { radius = 2.4, inner = 0.55, arc = 2.2, color = 0xbfe8ff,
    duration = 0.42, fade = 0.3 } = opts;
  radius = nonNeg(radius, 2.4); arc = nonNeg(arc, 2.2);
  inner = clamp01(finiteOr(inner, 0.55));
  const seg = 72;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const f = i / seg;
    const a = -arc / 2 + f * arc;
    const taper = Math.sin(Math.min(1, f * 1.15) * Math.PI * 0.5);
    const rOut = radius, rIn = radius * (1 - (1 - inner) * taper);
    pos.push(Math.cos(a) * rIn, Math.sin(a) * rIn, 0,
             Math.cos(a) * rOut, Math.sin(a) * rOut, 0);
    uv.push(f, 0, f, 1);
    if (i < seg) {
      const b = i * 2;
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uHead: { value: 0 }, uAlpha: { value: 0 },
      uColor: { value: new THREE.Color(color) },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv;' +
      ' gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: [
      'varying vec2 vUv; uniform float uHead; uniform float uAlpha;',
      'uniform vec3 uColor;',
      'void main(){',
      '  if (vUv.x > uHead) discard;',
      '  float tail = pow(vUv.x / max(uHead, 0.001), 2.2);',
      '  float edge = smoothstep(0.0, 0.25, vUv.y) *',
      '               (1.0 - smoothstep(0.75, 1.0, vUv.y));',
      '  float blade = smoothstep(0.92, 1.0, vUv.x / max(uHead, 0.001));',
      '  vec3 col = mix(uColor, vec3(1.0), blade * 0.8);',
      '  gl_FragColor = vec4(col, uAlpha * edge * (0.15 + 0.85 * tail));',
      '}',
    ].join('\n'),
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'slash-arc';
  mesh.renderOrder = 8;
  const group = new THREE.Group();
  group.add(mesh);
  const update = t => {
    const s = slashState(t, { duration, fade });
    mat.uniforms.uHead.value = s.head;
    mat.uniforms.uAlpha.value = s.alpha;
    group.visible = s.alpha > 0;
    return s;
  };
  update(0);
  return { group, update };
}

// 投射物: posFn(u)->[x,y,z] 解析轨迹 (调用方给, 保持 scrub 纯函数);
// 拖尾采样 posFn(u - k*dt) 历史点连成 ribbon 条带 (面朝 +Z 近似,
// 精确 billboard 归 particle-fx 拖尾件)。命中点 = posFn(1)。
export function makeProjectile(THREE, opts = {}) {
  let { posFn, color = 0xffa040, headRadius = 0.16, trail = 14,
    trailSpan = 0.3, flight = 0.8, impact = 0.35, residue = 2.2,
    markScale = 1 } = opts;
  headRadius = nonNeg(headRadius, 0.16);
  trail = Math.min(256, Math.max(2, Math.floor(finiteOr(trail, 14))));
  trailSpan = nonNeg(trailSpan, 0.3); markScale = nonNeg(markScale, 1);
  if (typeof posFn !== 'function')
    throw new Error('makeProjectile: posFn(u) required');
  const group = new THREE.Group();
  group.name = 'projectile';
  const headMat = basicMat(THREE, 0xffffff, 0.95);
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(headRadius, 20, 14), headMat);
  head.renderOrder = 9;
  const glowMat = basicMat(THREE, color, 0.45);
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(headRadius * 2.4, 20, 14), glowMat);
  glow.renderOrder = 8;
  // 拖尾条带
  const tPos = new Float32Array(trail * 2 * 3);
  const tIdx = [];
  for (let i = 0; i < trail - 1; i++) {
    const b = i * 2;
    tIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
  tGeo.setIndex(tIdx);
  const trailMat = basicMat(THREE, color, 0.55);
  const trailMesh = new THREE.Mesh(tGeo, trailMat);
  trailMesh.renderOrder = 7;
  trailMesh.frustumCulled = false;
  // 命中闪光环 + 地面残留痕 (平贴 XZ, 命中点投影)
  const end = posFn(1);
  const flashMat = basicMat(THREE, color, 0.9);
  const flash = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.55, 40), flashMat);
  flash.rotation.x = -Math.PI / 2;
  flash.position.set(end[0], 0.04, end[2]);
  flash.renderOrder = 8;
  const markMat = basicMat(THREE, 0x1a120c, 0.0, false);
  const mark = new THREE.Mesh(new THREE.CircleGeometry(0.85 * markScale, 32), markMat);
  mark.rotation.x = -Math.PI / 2;
  mark.position.set(end[0], 0.025, end[2]);
  mark.renderOrder = 4;
  group.add(trailMesh, glow, head, flash, mark);
  const update = t => {
    const s = projectileState(t, { flight, impact, residue });
    const p = posFn(s.u);
    head.position.set(p[0], p[1], p[2]);
    glow.position.copy(head.position);
    head.visible = glow.visible = s.head > 0;
    trailMesh.visible = s.head > 0 && s.u > 0.01;
    if (trailMesh.visible) {
      for (let i = 0; i < trail; i++) {
        const f = i / (trail - 1);
        const q = posFn(Math.max(0, s.u - f * trailSpan));
        const w = headRadius * 2.1 * (1 - f);
        tPos.set([q[0], q[1] - w, q[2], q[0], q[1] + w, q[2]], i * 6);
      }
      tGeo.attributes.position.needsUpdate = true;
    }
    flash.visible = s.flash > 0.01;
    const fs = 1 + (1 - s.flash) * 3.2;
    flash.scale.set(fs, fs, 1);
    flashMat.opacity = 0.9 * s.flash;
    mark.visible = s.mark > 0.01;
    markMat.opacity = 0.55 * s.mark;
    return s;
  };
  update(0);
  return { group, update };
}

export const VFX_GAMEPLAY_KINDS = ['telegraph', 'beam', 'slash', 'projectile'];

// ---------- 候选五族 (2026-12-22 第二批, 同源只学思想原创) ----------
// 冲击帧 / 互动贴地雾 / 黑洞扭曲 / 法阵喷发 / 齐射调度。

const hash01 = n => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

// 冲击帧: hit-stop 时钟缩放 + 闪白/剪影反相/径向速度线/色差/压暗
// 的时序包络。相位: freeze (时钟近停+闪白峰) -> release (速度线
// 扩张+色差衰减) -> done。timeScale 供调用方乘到游戏时钟;
// impactTimeWarp 给解析积分版 (scrub 时由墙钟 t 直接算游戏时)。
export function impactFrameState(t,
  { hitStop = 0.09, release = 0.28, slowScale = 0.06 } = {}) {
  hitStop = dur(hitStop, 0.09); release = dur(release, 0.28);
  slowScale = clamp01(finiteOr(slowScale, 0.06));
  if (t < 0) return { phase: 'idle', timeScale: 1, flash: 0, invert: 0,
    speedLines: 0, chroma: 0, darken: 0 };
  if (t < hitStop) {
    const u = t / hitStop;
    return { phase: 'freeze', timeScale: slowScale,
      flash: 1 - 0.55 * u, invert: 1 - u, speedLines: u * 0.6,
      chroma: 1 - 0.4 * u, darken: 0.35 * u };
  }
  const rt = t - hitStop;
  if (rt < release) {
    const u = rt / release;
    // speedLines 尾段 smoothstep 收至 0, 否则 release 末 0.6 跳变消失
    const tail = u < 0.7 ? 1
      : 1 - ((u - 0.7) / 0.3) ** 2 * (3 - 2 * (u - 0.7) / 0.3);
    return { phase: 'release',
      timeScale: slowScale + (1 - slowScale) * easeOut(u),
      flash: 0.45 * (1 - u) ** 2, invert: 0,
      speedLines: (0.6 + 0.4 * Math.sin(u * Math.PI)) * tail,
      chroma: 0.6 * (1 - u), darken: 0.35 * (1 - u) };
  }
  return { phase: 'done', timeScale: 1, flash: 0, invert: 0,
    speedLines: 0, chroma: 0, darken: 0 };
}

// 多个 hit-stop 事件的解析时间弯折: events=[{at, hitStop, slowScale}]
// (墙钟时刻)。返回游戏时; 单调不减, 事件外斜率 1, 事件内 slowScale。
// 事件须不重叠 (重叠时后者顺延到前者结束, 保持确定性)。
export function impactTimeWarp(t, events = []) {
  // 非有限 at 的事件丢弃; hitStop 负钳 0; slowScale 钳 [0,1]
  // (ss>1 会让游戏时超前墙钟, ss<0 倒流, 均破单调不变量)
  const ev = (Array.isArray(events) ? events : [])
    .filter(e => e && Number.isFinite(e.at))
    .sort((a, b) => a.at - b.at);
  let lost = 0, cursor = -Infinity;
  for (const e of ev) {
    const start = Math.max(e.at, cursor);
    const hs = dur(e.hitStop, 0.09), ss = clamp01(finiteOr(e.slowScale, 0.06));
    if (t <= start) break;
    const inside = Math.min(t, start + hs) - start;
    lost += inside * (1 - ss);
    cursor = start + hs;
    if (t <= cursor) break;
  }
  return t - lost;
}

// 互动贴地雾: 扰动尾迹样本 (解析路径在 t-age 处采样, scrub 纯函数)。
// posFn(t)->[x,z] 扰动体 (角色/投射物) 轨迹; 样本带 age, 强度随
// age 衰减 (留痕慢慢填回), 半径随 age 扩散。
export function wakeSamples(posFn, t,
  { samples = 10, step = 0.14, life = 1.4, radius = 1.1, strength = 1 } = {}) {
  samples = Math.min(512, Math.max(0, Math.floor(finiteOr(samples, 10))));
  step = step > 0 && Number.isFinite(step) ? step : 0.14;
  radius = nonNeg(radius, 1.1); strength = nonNeg(strength, 1);
  // life<=0 的极限: 只剩扰动点头部样本 (旧式 fade=1-0/0 产 NaN)
  if (!(life > 0) || !Number.isFinite(life)) {
    if (!samples) return [];
    const p = posFn(t);
    return [{ x: p[0], z: p[1], age: 0, radius, strength }];
  }
  const out = [];
  for (let i = 0; i < samples; i++) {
    const age = i * step;
    if (age > life) break;
    const p = posFn(t - age);
    const fade = 1 - age / life;
    out.push({ x: p[0], z: p[1], age,
      radius: radius * (1 + age * 0.9), strength: strength * fade * fade });
  }
  return out;
}

// 雾密度场纯核: 基底解析噪声 (正弦叠加, 与 shader 版同族不同参)
// 减扰动高斯凹陷; 返回 density 0..1 与位移向量 (推离扰动中心)。
export function fogFieldAt(x, z, t, wakes = [], { base = 0.72 } = {}) {
  if (!Number.isFinite(x) || !Number.isFinite(z))
    return { density: 0, dx: 0, dz: 0 };
  t = finiteOr(t, 0); base = clamp01(finiteOr(base, 0.72));
  let n = 0.5
    + 0.28 * Math.sin(x * 0.55 + t * 0.22) * Math.cos(z * 0.48 - t * 0.17)
    + 0.22 * Math.sin((x + z) * 0.31 - t * 0.13);
  let density = base * clamp01(n);
  let dx = 0, dz = 0;
  for (const w of Array.isArray(wakes) ? wakes : []) {
    // radius<=0 的高斯是零宽 delta, 跳过 (旧式中心点 0/0 产 NaN);
    // g 钳 2: 强度极端值不让位移向量爆炸 (合法 strength<=2 不变)
    if (!w || !(w.radius > 0) || !Number.isFinite(w.x)
      || !Number.isFinite(w.z) || !(w.strength > 0)) continue;
    const ex = x - w.x, ez = z - w.z;
    const d2 = ex * ex + ez * ez;
    const g = Math.min(2, w.strength * Math.exp(-d2 / (w.radius * w.radius)));
    density -= 0.85 * g;
    const d = Math.sqrt(d2) || 1e-6;
    dx += (ex / d) * g * 0.6;
    dz += (ez / d) * g * 0.6;
  }
  const mag = Math.hypot(dx, dz);
  if (mag > 2) { dx *= 2 / mag; dz *= 2 / mag; }
  return { density: clamp01(density), dx, dz };
}

// 黑洞: 判定半径与视觉同几何。horizon=事件视界 (捕获判定),
// pull=引力牵引外缘 (视觉吸积盘外缘同值), lens=透镜影响半径。
export function blackHoleRadii({ horizon = 0.55, pull = 2.6 } = {}) {
  horizon = nonNeg(horizon, 0.55);
  // pull 至少 1.6*horizon: 吸积盘内缘 1.5*horizon, pull 更小盘面
  // 内外缘反转、螺旋粒子全钉在视界环 (探针实测)
  pull = Math.max(horizon * 1.6, nonNeg(pull, 2.6));
  return { horizon, pull, lens: pull * 1.9 };
}
export function blackHoleContains(radii, x, z, zone = 'horizon') {
  const r = radii?.[zone];
  return Number.isFinite(r) && r >= 0 && Number.isFinite(x)
    && Number.isFinite(z) && x * x + z * z <= r * r;
}
// 屏幕空间透镜偏折量 (径向): r 处采样点应向外推的量。最大值在
// 视界外缘 (r=horizon+ 处 0.388*horizon*strength/0.32, 与视界内
// 恒等之间是刻意的不连续, 形成 Einstein 环式采样空环), 向外单调
// 衰减, 远场 ~1/r^2 (非 1/r, 2026-12-22 探针 log-log 斜率实测)。
export function lensDeflection(r, radii, { strength = 0.32 } = {}) {
  const horizon = radii?.horizon;
  strength = nonNeg(strength, 0.32);
  if (!(horizon > 0) || !Number.isFinite(r) || r <= horizon) return 0;
  const ring = horizon * 1.45;
  const fall = (ring * ring) / (r * r + 0.35 * ring * ring);
  return strength * horizon * fall;
}
// 螺旋吸入粒子解析轨迹: 半径指数衰减, 角速度随半径减小增长
// (角动量守恒近似), 积分闭式 theta = theta0 + k*(1/r - 1/r0)。
export function spiralInfall(seed, t, radii, { period = 3.2 } = {}) {
  period = period > 0 && Number.isFinite(period) ? period : 3.2;
  t = finiteOr(t, 0); seed = finiteOr(seed, 1);
  const inner = Math.max(nonNeg(radii?.horizon, 0.55) * 1.02, 1e-4);
  const pull = Math.max(inner * 1.05, nonNeg(radii?.pull, 2.6));
  const r0 = Math.max(inner * 1.05, pull * (0.55 + 0.45 * hash01(seed)));
  const th0 = hash01(seed + 77) * Math.PI * 2;
  const life = period * (0.7 + 0.6 * hash01(seed + 131));
  const u = ((t / life + hash01(seed + 57)) % 1 + 1) % 1;
  const r = Math.max(inner, r0 * Math.exp(-u * Math.log(r0 / inner)));
  const k = 2.4 * nonNeg(radii?.horizon, 0.55);
  const theta = th0 + k * (1 / r - 1 / r0) + t * 0.35;
  return { x: Math.cos(theta) * r, z: Math.sin(theta) * r, r, theta, u };
}
export function blackHoleState(t,
  { grow = 0.7, sustain = 2.6, collapse = 0.55 } = {}) {
  grow = dur(grow, 0.7); sustain = dur(sustain, 2.6);
  collapse = dur(collapse, 0.55);
  // spin 是角速度倍率, spinPhase 是其解析积分。构建层必须用
  // spinPhase 驱动旋转: 旧式 t*spin 在 collapse 期实际角速度
  // 13-17 倍 (探针实测), 盘面/粒子疯转且相位速度不连续。
  const phaseGrow = grow / 2, phaseSustain = phaseGrow + sustain;
  if (t < 0) return { phase: 'idle', scale: 0, alpha: 0, spin: 0, spinPhase: 0 };
  if (t < grow) {
    const u = t / grow;
    return { phase: 'grow', scale: easeOut(u), alpha: u, spin: u,
      spinPhase: t * t / (2 * grow) };
  }
  const st = t - grow;
  if (st < sustain)
    return { phase: 'sustain', scale: 1 + 0.03 * Math.sin(st * 2.1),
      alpha: 1, spin: 1, spinPhase: phaseGrow + st };
  const ct = st - sustain;
  if (ct < collapse) {
    const u = ct / collapse;
    // scale 起点=sustain 呼吸终值, 否则跳变 0.022 (探针实测)
    const base = 1 + 0.03 * Math.sin(sustain * 2.1);
    return { phase: 'collapse',
      scale: base * (1 - u) * (1 + 0.5 * Math.sin(u * Math.PI)),
      alpha: 1 - u, spin: 1 + u * 2,
      spinPhase: phaseSustain + ct + ct * ct / collapse };
  }
  return { phase: 'done', scale: 0, alpha: 0, spin: 0,
    spinPhase: phaseSustain + 2 * collapse };
}

// 法阵喷发: 蓄力 (法阵点亮+预警填色+转速上升) -> 喷发 (光柱冲起
// 过冲) -> 残留 (柱消散, 地面符文痕渐暗)。复用 telegraph 读数语义:
// charge 期 fill=喷发倒数, 判定半径=法阵半径同几何。
export function runeEruptionState(t,
  { charge = 1.1, erupt = 0.85, residue = 1.8 } = {}) {
  charge = dur(charge, 1.1); erupt = dur(erupt, 0.85);
  residue = dur(residue, 1.8);
  // spinPhase=spin 解析积分 (同 blackHoleState 纪律): 旧式
  // rotation=t*spin 使符文在 erupt 末/残留期实际反转 (探针实测
  // 角速度 -2.08), 与标称 spin 恒正矛盾。
  const phaseCharge = charge * (0.3 + 2.2 / 3);
  const phaseErupt = phaseCharge + erupt * 1.8;
  if (t < 0) return { phase: 'idle', fill: 0, glow: 0, pillar: 0,
    spin: 0, spinPhase: 0, mark: 0, alpha: 0 };
  if (t < charge) {
    const u = t / charge;
    return { phase: 'charge', fill: u, glow: 0.25 + 0.75 * easeIn(u),
      pillar: 0, spin: 0.3 + 2.2 * u * u,
      spinPhase: 0.3 * t + 2.2 * t ** 3 / (3 * charge * charge),
      mark: 0, alpha: 1 };
  }
  const et = t - charge;
  if (et < erupt) {
    const u = et / erupt;
    const over = u < 0.22 ? Math.sin((u / 0.22) * Math.PI * 0.5) * 1.18
      : 1.18 - 0.18 * ((u - 0.22) / 0.78);
    return { phase: 'erupt', fill: 1, glow: 1, pillar: over,
      spin: 2.5 - 1.4 * u,
      spinPhase: phaseCharge + 2.5 * et - 0.7 * et * et / erupt,
      mark: Math.min(1, u / 0.25), alpha: 1 };
  }
  const rt = et - erupt;
  if (rt < residue) {
    const u = rt / residue;
    // pillar 残留期 (1-u)^2 消散、alpha 收至 0: 旧式 pillar 1->0
    // 瞬间消失、alpha 0.4->0 跳变 (探针实测), 与"柱消散"规格矛盾
    return { phase: 'residue', fill: 1, glow: 1 - u, pillar: (1 - u) ** 2,
      spin: 1.1 * (1 - u),
      spinPhase: phaseErupt + 1.1 * (rt - rt * rt / (2 * residue)),
      mark: 1 - easeIn(u), alpha: 1 - u };
  }
  return { phase: 'done', fill: 1, glow: 0, pillar: 0, spin: 0,
    spinPhase: phaseErupt + residue * 0.55, mark: 0, alpha: 0 };
}

// 齐射调度纯核: mode fan|ring|wave|homing, 返回确定性发射表
// [{delay, angle, target:[x,z], homing}]。seed 只影响 homing 抖动,
// 同 seed 同表 (scrub/回放一致)。target 为落点偏移 (局部 XZ)。
export function volleySchedule({ mode = 'fan', count = 7, seed = 1,
  spread = 1.1, radius = 2.6, interval = 0.09, waveGap = 0.55,
  perWave = 3 } = {}) {
  if (!['fan', 'ring', 'wave', 'homing'].includes(mode))
    throw new Error('unknown volley mode: ' + mode);
  count = Math.min(4096, Math.max(0, Math.floor(finiteOr(count, 7))));
  perWave = Math.max(1, Math.floor(finiteOr(perWave, 3)));
  spread = finiteOr(spread, 1.1); radius = nonNeg(radius, 2.6);
  interval = dur(interval, 0.09); waveGap = dur(waveGap, 0.55);
  seed = finiteOr(seed, 1);
  const out = [];
  for (let i = 0; i < count; i++) {
    const f = count === 1 ? 0.5 : i / (count - 1);
    if (mode === 'fan') {
      const a = -spread / 2 + f * spread;
      out.push({ delay: i * interval, angle: a,
        target: [Math.sin(a) * radius * 1.9, -Math.cos(a) * radius * 0.55],
        homing: false });
    } else if (mode === 'ring') {
      const a = (i / count) * Math.PI * 2;
      out.push({ delay: 0, angle: a,
        target: [Math.cos(a) * radius, Math.sin(a) * radius],
        homing: false });
    } else if (mode === 'wave') {
      const wave = Math.floor(i / perWave), j = i % perWave;
      const a = -spread / 2 + (perWave === 1 ? 0.5 : j / (perWave - 1)) * spread;
      out.push({ delay: wave * waveGap + j * interval, angle: a,
        target: [Math.sin(a) * radius * 1.7,
          -radius * 0.4 - wave * radius * 0.45], homing: false });
    } else { // homing
      const a = -spread / 2 + f * spread;
      const jx = (hash01(seed * 31 + i) - 0.5) * 1.6;
      const jz = (hash01(seed * 57 + i) - 0.5) * 1.6;
      out.push({ delay: i * interval * 1.6, angle: a,
        target: [jx, jz], homing: true });
    }
  }
  return out;
}
export function volleyState(t, schedule, { flight = 0.85 } = {}) {
  flight = dur(flight, 0.85);
  if (!Array.isArray(schedule))
    return { launched: 0, landed: 0, total: 0, done: true };
  let launched = 0, landed = 0;
  for (const s of schedule) {
    if (t >= s.delay) launched++;
    if (t >= s.delay + flight) landed++;
  }
  return { launched, landed, total: schedule.length,
    done: landed === schedule.length };
}

// ---------- 五族 Three.js 构建 ----------

// 冲击帧视觉: 相机朝向平面 shader (径向速度线+闪白+压暗 vignette)。
// 色差/反相由 post-system ImpactFrameShader 实渲 (2026-12-22
// 闭合): update 返回 state, 调用方 post.setImpact(state) 喂包络;
// 本件只画速度线/闪白/压暗。
export function makeImpactFrame(THREE, opts = {}) {
  let { size = 9, color = 0xffffff, hitStop, release, slowScale } = opts;
  size = nonNeg(size, 9);
  hitStop = dur(hitStop, 0.09); release = dur(release, 0.28);
  slowScale = clamp01(finiteOr(slowScale, 0.06));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false,
    uniforms: { uFlash: { value: 0 }, uLines: { value: 0 },
      uDarken: { value: 0 }, uExpand: { value: 0 },
      uColor: { value: new THREE.Color(color) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv;' +
      ' gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: [
      'varying vec2 vUv; uniform float uFlash; uniform float uLines;',
      'uniform float uDarken; uniform float uExpand; uniform vec3 uColor;',
      'void main(){',
      '  vec2 c = vUv - 0.5; float r = length(c) * 2.0;',
      '  float ang = atan(c.y, c.x);',
      '  float spokes = pow(abs(sin(ang * 36.0 + sin(ang * 7.0) * 2.0)), 24.0);',
      '  float band = smoothstep(0.25 + uExpand * 0.5, 0.75, r)',
      '             * (1.0 - smoothstep(0.95, 1.35, r));',
      '  float lines = spokes * band * uLines;',
      '  float flash = uFlash * (1.0 - smoothstep(0.0, 0.85, r));',
      '  float dark = uDarken * smoothstep(0.45, 1.25, r);',
      '  vec3 col = uColor * (lines + flash) - vec3(dark);',
      '  float a = clamp(lines + flash + dark, 0.0, 1.0);',
      '  gl_FragColor = vec4(col, a);',
      '}',
    ].join('\n'),
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size * 0.62), mat);
  mesh.name = 'impact-frame';
  mesh.renderOrder = 20;
  const group = new THREE.Group();
  group.add(mesh);
  const update = t => {
    const s = impactFrameState(t, { hitStop, release, slowScale });
    mat.uniforms.uFlash.value = s.flash;
    mat.uniforms.uLines.value = s.speedLines;
    mat.uniforms.uDarken.value = s.darken;
    mat.uniforms.uExpand.value =
      s.phase === 'release' ? clamp01((t - hitStop) / release) : 0;
    group.visible = s.phase !== 'idle' && s.phase !== 'done';
    return s;
  };
  update(0);
  return { group, update };
}

// 互动贴地雾: XZ 平面 shader, 扰动样本 uniform (最多 10 个),
// 密度凹陷+边缘软化; posFn(t)->[x,z] 解析轨迹保 scrub。
// bypass: opts.disturbance=0 或 update(t,{disturbance:0})。
export function makeGroundFog(THREE, opts = {}) {
  const { size = 13, color = 0xcfe0ee, posFn, disturbance = 1,
    height = 0.32, wakeStep = 0.14, wakeLife = 1.4,
    wakeRadius = 1.1, wakeStrength = 1 } = opts;
  if (typeof posFn !== 'function')
    throw new Error('makeGroundFog: posFn(t) required');
  const MAXW = 10;
  const wakeArr = Array.from({ length: MAXW },
    () => new THREE.Vector4(0, 0, 1, 0));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uDisturb: { value: disturbance },
      uColor: { value: new THREE.Color(color) },
      uWakes: { value: wakeArr } },
    vertexShader: 'varying vec2 vUv; varying vec2 vXZ;' +
      ' void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position,1.0);' +
      ' vXZ = wp.xz;' +
      ' gl_Position = projectionMatrix * viewMatrix * wp; }',
    fragmentShader: [
      'varying vec2 vUv; varying vec2 vXZ;',
      'uniform float uTime; uniform float uDisturb; uniform vec3 uColor;',
      'uniform vec4 uWakes[' + MAXW + '];',
      'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }',
      'float noise(vec2 p){ vec2 i = floor(p), f = fract(p);',
      '  f = f * f * (3.0 - 2.0 * f);',
      '  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x),',
      '             mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }',
      'void main(){',
      // 先算扰动凹陷+推离位移, 再在位移后的坐标采样噪声:
      // 旧版 push 累积后从未使用 (死代码), 雾纹不翻卷只有凹陷,
      // 与规格"推离位移 shader 同构"矛盾 (2026-12-22 深挖查获)。
      // 采样点减 push 使雾纹特征向外移 (纹理位移符号), 0.55 是
      // vXZ->p 的坐标缩放; push 软钳防多尾迹叠加过冲。
      '  float dent = 0.0; vec2 push = vec2(0.0);',
      '  for (int i = 0; i < ' + MAXW + '; i++) {',
      '    vec4 w = uWakes[i];',
      '    vec2 d = vXZ - w.xy;',
      '    float g = w.w * exp(-dot(d, d) / max(w.z * w.z, 1e-6));',
      '    dent += 1.35 * g;',
      '    push += normalize(d + vec2(1e-5)) * g * 0.6;',
      '  }',
      '  push = push / (1.0 + length(push)) * uDisturb;',
      '  vec2 p = (vXZ - push) * 0.55 + vec2(uTime * 0.05, -uTime * 0.035);',
      '  float n = noise(p) * 0.6 + noise(p * 2.3) * 0.28',
      '          + noise(p * 5.1) * 0.12;',
      '  float density = smoothstep(0.32, 0.85, n) - dent * uDisturb;',
      '  float edge = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x)',
      '             * smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.84, vUv.y);',
      '  float a = clamp(density, 0.0, 1.0) * edge * 0.62;',
      '  gl_FragColor = vec4(uColor * (0.85 + 0.3 * n), a);',
      '}',
    ].join('\n'),
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size * 0.8), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = height;
  mesh.name = 'ground-fog';
  mesh.renderOrder = 6;
  const group = new THREE.Group();
  group.add(mesh);
  // 扰动体标记 (小发光球, 让留痕来源可读; 展示件非雾本体)
  const markerMat = basicMat(THREE, 0xff9a3c, 0.95, false);
  const marker = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 12), markerMat);
  marker.renderOrder = 9;
  group.add(marker);
  const update = (t, o = {}) => {
    mat.uniforms.uTime.value = t;
    mat.uniforms.uDisturb.value = o.disturbance ?? disturbance;
    const wakes = wakeSamples(posFn, t, { samples: MAXW,
      step: wakeStep, life: wakeLife, radius: wakeRadius,
      strength: wakeStrength });
    wakes.forEach((w, i) => wakeArr[i].set(w.x, w.z, w.radius, w.strength));
    for (let i = wakes.length; i < MAXW; i++) wakeArr[i].set(0, 0, 1, 0);
    const p = posFn(t);
    marker.position.set(p[0], 0.42, p[1]);
    return { wakes: wakes.length, marker: p };
  };
  update(0);
  return { group, update };
}

// 黑洞: 视界黑球 + 光子环 + 吸积盘 shader (旋转条纹+多普勒亮侧)
// + 螺旋吸入粒子 (解析轨迹)。屏幕空间透镜需渲染目标后处理,
// 纯核 lensDeflection + GLSL 片段由 post-system BlackHoleLensShader
// import 复用实渲 (2026-12-22 闭合, 公式单一来源在本件)。
export const BLACK_HOLE_LENS_GLSL = [
  '// uv: 屏幕 uv; center: 黑洞屏幕中心; radii 以屏幕高为单位',
  'vec2 blackHoleLensUv(vec2 uv, vec2 center, float horizon,',
  '                     float strength, float aspect) {',
  '  vec2 d = uv - center; d.x *= aspect;',
  '  float r = length(d);',
  '  if (r <= horizon) return uv;',
  '  float ring = horizon * 1.45;',
  '  float defl = strength * horizon * (ring * ring)',
  '             / (r * r + 0.35 * ring * ring);',
  '  vec2 dir = d / max(r, 1e-5); dir.x /= aspect;',
  '  return uv + dir * defl;',
  '}',
].join('\n');

export function makeBlackHole(THREE, opts = {}) {
  let { horizon = 0.55, pull = 2.6, color = 0xffb36b,
    particles = 420, grow, sustain, collapse } = opts;
  const radii = blackHoleRadii({ horizon, pull });
  horizon = radii.horizon; pull = radii.pull;
  particles = Math.min(100000, Math.max(0, Math.floor(finiteOr(particles, 420))));
  const group = new THREE.Group();
  group.name = 'black-hole';
  const core = new THREE.Mesh(new THREE.SphereGeometry(horizon, 36, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000 }));
  core.renderOrder = 7;
  const ringMat = basicMat(THREE, 0xfff2d8, 0.95);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(horizon * 1.32, horizon * 0.07, 12, 64), ringMat);
  ring.rotation.x = Math.PI / 2 - 0.32;
  ring.renderOrder = 8;
  // 吸积盘: 环带 shader, uv.x=角, 条纹随 uSpin 流动, 一侧多普勒增亮
  const seg = 96;
  const pos = [], uvA = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const f = i / seg, a = f * Math.PI * 2;
    pos.push(Math.cos(a) * horizon * 1.5, 0, Math.sin(a) * horizon * 1.5,
             Math.cos(a) * pull, 0, Math.sin(a) * pull);
    uvA.push(f, 0, f, 1);
    if (i < seg) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
  }
  const discGeo = new THREE.BufferGeometry();
  discGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  discGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvA, 2));
  discGeo.setIndex(idx);
  const discMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 },
      uColor: { value: new THREE.Color(color) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv;' +
      ' gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: [
      'varying vec2 vUv; uniform float uTime; uniform float uAlpha;',
      'uniform vec3 uColor;',
      'void main(){',
      '  float ang = vUv.x * 6.28318;',
      '  float flow = fract(vUv.x * 3.0 - uTime * (0.55 - 0.3 * vUv.y)',
      '                     + sin(vUv.y * 14.0) * 0.08);',
      '  float streak = pow(flow, 1.6) * 0.65 + 0.5;',
      '  float radial = (0.25 + 0.75 * pow(1.0 - vUv.y, 1.5))',
      '               * (1.0 - smoothstep(0.72, 1.0, vUv.y));',
      '  float doppler = 0.55 + 0.75 * max(0.0, cos(ang - 0.7));',
      '  vec3 col = mix(vec3(1.0, 0.97, 0.9), uColor, vUv.y);',
      '  gl_FragColor = vec4(col * doppler,',
      '    uAlpha * radial * streak * doppler * 0.95);',
      '}',
    ].join('\n'),
  });
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.rotation.x = 0.32;
  disc.renderOrder = 6;
  // 螺旋吸入粒子
  const pPos = new Float32Array(particles * 3);
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({ color: 0xffd9a8, size: 0.055,
    transparent: true, opacity: 0.9, depthWrite: false,
    blending: THREE.AdditiveBlending });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  points.renderOrder = 8;
  group.add(disc, core, ring, points);
  const update = (t, o = {}) => {
    const s = blackHoleState(t, { grow, sustain, collapse });
    const sc = Math.max(0.0001, s.scale);
    group.visible = s.alpha > 0;
    core.scale.set(sc, sc, sc);
    ring.scale.set(sc, sc, sc);
    disc.scale.set(sc, 1, sc);
    discMat.uniforms.uTime.value = s.spinPhase;
    discMat.uniforms.uAlpha.value = s.alpha * (o.lens === 0 ? 0.35 : 1);
    ringMat.opacity = 0.95 * s.alpha;
    pMat.opacity = 0.9 * s.alpha;
    if (s.alpha <= 0) return { ...s, radii };
    for (let i = 0; i < particles; i++) {
      const p = spiralInfall(i + 1, s.spinPhase, radii);
      const lift = (hash01(i + 301) - 0.5) * 0.22 * (p.r / pull);
      pPos.set([p.x * sc, lift + Math.sin(p.theta) * p.r * 0.06, p.z * sc], i * 3);
    }
    pGeo.attributes.position.needsUpdate = true;
    return { ...s, radii };
  };
  update(0);
  return { group, update, radii };
}

// 法阵喷发: 地面法阵 (双环+刻度符文+旋转内环) + 蓄力预警填色
// (复用 makeTelegraph) + 喷发光柱 shader + 上升粒子 + 残留痕。
export function makeRuneEruption(THREE, opts = {}) {
  let { radius = 2.3, color = 0x7ae0ff, pillarHeight = 5.2,
    charge = 1.1, erupt = 0.85, residue = 1.8 } = opts;
  radius = nonNeg(radius, 2.3); pillarHeight = nonNeg(pillarHeight, 5.2);
  const group = new THREE.Group();
  group.name = 'rune-eruption';
  const tele = makeTelegraph(THREE,
    { shape: 'circle', radius, color, duration: charge });
  group.add(tele.group);
  const ringMat = basicMat(THREE, color, 0.9);
  const ring1 = new THREE.Mesh(new THREE.RingGeometry(radius * 0.97, radius, 72), ringMat);
  ring1.rotation.x = -Math.PI / 2; ring1.position.y = 0.035; ring1.renderOrder = 6;
  const ring2 = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.62, radius * 0.66, 72), ringMat);
  ring2.rotation.x = -Math.PI / 2; ring2.position.y = 0.035; ring2.renderOrder = 6;
  group.add(ring1, ring2);
  // 刻度符文: 沿环小盒, 随 spin 转动 (内环组)
  const glyphs = new THREE.Group();
  const glyphMat = basicMat(THREE, color, 0.95);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const long = i % 3 === 0;
    const g = new THREE.Mesh(
      new THREE.BoxGeometry(long ? 0.3 : 0.16, 0.03, 0.07), glyphMat);
    g.position.set(Math.cos(a) * radius * 0.81, 0.04, Math.sin(a) * radius * 0.81);
    g.rotation.y = -a;
    g.renderOrder = 6;
    glyphs.add(g);
  }
  group.add(glyphs);
  // 喷发光柱: 圆柱 shader, 竖向滚动条纹+顶底衰减
  const pillarMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 },
      uColor: { value: new THREE.Color(color) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv;' +
      ' gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: [
      'varying vec2 vUv; uniform float uTime; uniform float uAlpha;',
      'uniform vec3 uColor;',
      'void main(){',
      '  float cols = 0.6 + 0.4 * sin(vUv.x * 75.4 + sin(vUv.x * 18.85) * 3.0);',
      '  float scroll = fract(vUv.y * 1.4 - uTime * 1.3);',
      '  float streak = cols * (0.55 + 0.45 * pow(scroll, 1.6));',
      '  float vert = (1.0 - vUv.y) * smoothstep(0.0, 0.12, vUv.y);',
      '  vec3 col = mix(vec3(1.0), uColor, 0.55);',
      '  gl_FragColor = vec4(col, uAlpha * vert * streak * 0.75);',
      '}',
    ].join('\n'),
  });
  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.52, radius * 0.72, pillarHeight, 40, 1, true),
    pillarMat);
  pillar.position.y = pillarHeight / 2;
  pillar.renderOrder = 8;
  group.add(pillar);
  const markMat = basicMat(THREE, color, 0, false);
  const mark = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.9, 48), markMat);
  mark.rotation.x = -Math.PI / 2; mark.position.y = 0.028; mark.renderOrder = 4;
  group.add(mark);
  const update = t => {
    const s = runeEruptionState(t, { charge, erupt, residue });
    group.visible = s.alpha > 0;
    tele.update(Math.min(t, charge + 0.05));
    tele.group.visible = s.phase === 'charge' || s.phase === 'erupt';
    glyphs.rotation.y = s.spinPhase * 0.9;
    ringMat.opacity = 0.35 + 0.6 * s.glow;
    glyphMat.opacity = 0.3 + 0.7 * s.glow;
    pillar.visible = s.pillar > 0.01;
    pillar.scale.set(1, Math.max(0.0001, s.pillar), 1);
    pillar.position.y = pillarHeight * Math.max(0.0001, s.pillar) / 2;
    pillarMat.uniforms.uTime.value = t;
    pillarMat.uniforms.uAlpha.value = Math.min(1, s.pillar);
    mark.visible = s.mark > 0.01;
    markMat.opacity = 0.3 * s.mark;
    return s;
  };
  update(0);
  return { group, update };
}

// 齐射: 调度表驱动多投射物 (复用 makeProjectile 全生命周期)。
// origin 发射点, targetBase 落点中心; homing 目标由 targetFn(t)
// 给出移动目标, 轨迹在 u 处向 targetFn(发射时刻+u*flight) 收敛。
export function makeVolley(THREE, opts = {}) {
  const { mode = 'fan', count = 7, seed = 1, color = 0xff9a3c,
    origin = [0, 2.6, 2.8], targetBase = [0, 0, -1.2], flight = 0.85,
    arcHeight = 1.6, targetFn, ...schedOpts } = opts;
  const schedule = volleySchedule({ mode, count, seed, ...schedOpts });
  const group = new THREE.Group();
  group.name = 'volley-' + mode;
  const units = schedule.map((s, i) => {
    const o = [origin[0] + Math.sin(s.angle) * 0.55, origin[1], origin[2]];
    const tx = targetBase[0] + s.target[0];
    const tz = targetBase[2] + s.target[1];
    const posFn = s.homing && targetFn
      ? u => {
          const tp = targetFn(s.delay + u * flight);
          const bend = Math.sin(u * Math.PI) * (1 - u) * 1.4;
          return [
            o[0] + (tp[0] - o[0]) * u + Math.sin(s.angle) * bend,
            origin[1] + (0.15 - origin[1]) * u * u
              + Math.sin(Math.PI * u) * arcHeight * 0.7,
            origin[2] + (tp[1] - origin[2]) * u,
          ];
        }
      : u => [
          o[0] + (tx - o[0]) * u,
          origin[1] + (0.15 - origin[1]) * u * u
            + Math.sin(Math.PI * Math.min(1, u)) * arcHeight,
          origin[2] + (tz - origin[2]) * u,
        ];
    const unit = makeProjectile(THREE,
      { posFn, color, flight, headRadius: 0.085, trailSpan: 0.34, markScale: 0.55 });
    group.add(unit.group);
    return { ...s, unit };
  });
  const update = t => {
    for (const u of units) u.unit.update(t - u.delay);
    return volleyState(t, schedule, { flight });
  };
  update(0);
  return { group, update, schedule };
}

export const VFX_GAMEPLAY_KINDS_ALL = [
  'telegraph', 'beam', 'slash', 'projectile',
  'impact-frame', 'ground-fog', 'black-hole', 'rune-eruption', 'volley',
];
