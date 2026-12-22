// particle-fx.js @approx — 事件特效粒子生成件: 解析运动路径族 + 力场扰动积分 + 拖尾/排序/LOD/时序
// 机制来源: 2026-12-18 吸收 HarukiExplorer/tsubunova (MIT) 的原理后原创重写,
//   未采用其源码/预设值/部件表; 覆盖与处置见 spec/particles-and-post.md §1.9。
// 与 particle-system 的分工: particle-system = 常驻氛围粒子 (GPU 解析点精灵,
//   fract 周期无限循环); 本件 = 事件特效 (爆发/喷泉/旋涡/弹道/碎片/气体),
//   有 delay/life/linger 时间窗、层间事件链、力场与碰撞、拖尾 ribbon。
// 核心不变式 (scrub 一致性): 任意时刻 t 的状态是 (seed, t) 的纯函数——
//   解析路径闭式求值; 力场层从粒子出生起固定步长重积分到 t (步数只由 life
//   决定, 与帧率/播放历史无关), 拖尾采样同一次积分的过去点。
//   因此 seek/倒放/逐帧导出与连续播放逐位一致 (浮点同序运算前提下)。
// 坐标: Y-up 米制 (WorldForge 口径; 源仓为 Z-up 厘米, 冲突裁决见 spec §1.9)。
// 诚实边界: CPU 逐粒子求值, 预算内 (≤8192) 每帧全量重算在桌面 JS 可行,
//   移动端/真 GPU 帧时间 UNVERIFIED; 碰撞只支持地面平面+球 (网格 BVH 为
//   PARTIAL, 见 spec); 气体为 PIC-lite 参考实现非实时 GPU 流体。
// 纯函数核可 node 单测 (解析真值/守恒/brute-force 对照), THREE 由调用方注入。

export const TAU = Math.PI * 2;
// NaN 钳 0 (旧式 Math.min/max 透传 NaN, ageEnvelope/particleAge
// 等整条包络链被单个 NaN 污染); ±Infinity 仍钳到 1/0, 合法值不变
export const clamp01 = x => x === Infinity ? 1 : x === -Infinity ? 0
  : Math.min(1, Math.max(0, Number.isFinite(x) ? x : 0));
const finiteOr = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
export const fade = x => { const t = clamp01(x); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;

// ---- 确定性种子流 ----
// 整数哈希 -> [0,1)。同一 (seed,index,salt) 永不变: LOD 抽稀/增删粒子
// 不改变其余粒子的相位与轨迹 (稳定下标纪律, spec §1.9)。
export function hash01(seed, index, salt = 0) {
  let x = (seed >>> 0) + Math.imul(index + 1, 0x9E3779B1) + Math.imul(salt + 1, 0x85EBCA6B);
  x ^= x >>> 16; x = Math.imul(x, 0x7FEB352D);
  x ^= x >>> 15; x = Math.imul(x, 0x846CA68B);
  x ^= x >>> 16;
  return (x >>> 8) / 16777216;
}
// 每粒子随机量最小集: phase 出生相位 / dir 方位 / radial 径向分位 /
// noise [-1,1] 对称扰动 / bright 亮度尺寸分位 / band 丝带分组 (I%3)。
export function particleSeed(seed, index) {
  return {
    phase: hash01(seed, index, 0), dir: hash01(seed, index, 1),
    radial: hash01(seed, index, 2), noise: hash01(seed, index, 3) * 2 - 1,
    bright: hash01(seed, index, 4), band: (index % 3) / 3, index,
  };
}
// 丝带分组: bandCount 条螺旋带 (2=双螺旋治愈/传送门, 3=默认三丝带),
// bandShift 整层相位偏移 (两层错开半圈叠双螺旋)。无 index 的手写
// 种子回退 p.band (旧单测兼容)。
export function bandOf(layer, p) {
  const n = Math.max(1, Math.round(layer.bandCount || 3));
  const idx = Number.isFinite(p.index) ? p.index : Math.round((p.band || 0) * 3);
  return (idx % n) / n + (layer.bandShift || 0);
}

// ---- 层参数 (规格层字段, 米/秒) ----
// motion 轨迹族; shape 精灵形; count/size/glow/life/radius/height/turns/
// spread/trail/gravity/offset/delay/linger; colorA->colorB 随龄混合。
export const FX_MOTIONS = ['vortex', 'orbit', 'burst', 'fountain', 'rain',
  'drift', 'nova', 'arc', 'surge', 'debris', 'gas', 'bolt'];
export const FX_SHAPES = ['spark', 'star', 'mist', 'shard', 'dust', 'petal',
  'flame', 'smoke', 'glow',
  // expand2 形态语言形状库 (索引追加, 旧形状逐位不变):
  // tongue 火舌泪滴 / crystal 多面冰晶 / mote 圆软光尘 /
  // wisp 魂雾侵蚀缕 / floc 尘絮团块
  'tongue', 'crystal', 'mote', 'wisp', 'floc'];
export const CONTINUOUS_MOTIONS = ['vortex', 'orbit', 'rain', 'drift', 'fountain'];
export const SPATIAL_MOTIONS = ['gas', 'debris']; // 占空间层预算 (≤6)
export const FX_LIMITS = {
  layers: 24, particles: 8192, spatialLayers: 6, keysPerLayer: 32,
  count: [1, 4096], size: [0.001, 1], glow: [0.01, 8], life: [0.1, 20],
  // height 上限 6: lightning 配方 bolt 层 height=5.6 (天顶落雷),
  // 旧上限 5 使 maxScaleFor=0.893, 恒等变换 scale=1 直接抛错
  radius: [0, 5], height: [-6, 6], turns: [-6, 6], spread: [0, 1],
  trail: [0, 1.5], gravity: [-9.8, 9.8], offset: [-5, 5], delay: [0, 30],
  linger: [0, 3],
};
export function fxLayer(partial = {}) {
  const l = {
    motion: 'burst', shape: 'spark', count: 240, size: 0.03, glow: 1,
    life: 1.6, radius: 1.2, height: 1, turns: 0, spread: 0.5, trail: 0,
    gravity: 0, offset: 0, delay: 0, linger: 0,
    colorA: [1, 0.85, 0.55], colorB: [1, 0.35, 0.1],
    blending: 'additive', trigger: -1, event: 'start', cueAt: 0,
    keys: [], forces: null, travel: null, name: '',
    // Unity VFX 映射补件 (spec §1.10): 多段渐变/随龄曲线/旋转/拉伸/软粒子
    ramp: null, sizeCurve: null, alphaCurve: null,
    spin: 0, stretch: 0, softRange: 0, opacity: 1,
    // 主体形态轮 (spec §1.10 形态判据): 螺旋带数/相位、整层上升、
    // vortex 径向剖面 (bell 钟形/column 柱体/cone 锥体)
    bandCount: 3, bandShift: 0, lift: 0, radialProfile: 'bell',
    // 宣传图轮: detail 团块内部明暗对比/侵蚀强度 (1=旧), segments
    // ribbon/bolt 折线段数, taper 拖尾收细率 (0.68=旧)
    detail: 1, segments: 8, taper: 0.68, lobe: 0, headTaper: 0,
    // bolt 锯齿折线幅度 (0=旧光滑 sin 主干; >0 节点哈希折角+粗细跳变,
    // 治主弧光剑感/分叉涂鸦线, round6 final)
    jag: 0,
    // expand2 拖尾连续性: streak 沿长条纹幅度 (1=旧, 0=连续光带),
    // trailFade 沿程能量衰减 (0.85=旧)
    streak: 1, trailFade: 0.85,
  };
  return Object.assign(l, partial);
}

// ---- 解析运动路径族 ----
// u = 归一化年龄 [0,1]; 返回层局部坐标 [x,y,z] (Y-up)。
// 每条路径是闭式函数: 无历史依赖, 任意 u 可求值, 拖尾即采样 u-δ。
// 设计要点 (原理): 径向分布用 sqrt(radial) 才是圆盘均匀 (面积元 r dr);
// burst/nova 用 1-(1-u)^3 减速扩张 (初速最高、末端趋停, 读作冲击波);
// vortex 三丝带 band 分组 + 相位扰动防成环; surge 半径收缩+高度 u^3
// 加速内吸。gravity 以 0.5*g*(u*life)^2 叠加 (g 为带符号加速度)。
export function pathPosition(layer, p, u) {
  const S = layer.spread, R0 = layer.radius * (1 - S * p.radial);
  const ang = TAU * (p.dir + u * layer.turns);
  let a = ang, r = R0, y = layer.height * u;
  switch (layer.motion) {
    case 'vortex': {
      a = TAU * (bandOf(layer, p) + (p.dir - 0.5) * S + layer.turns * u)
        + S * 0.52 * Math.sin(11 * u + p.noise * 4);
      // 径向剖面决定主体剪影: bell 两端收 (旋涡盘), column 近等径
      // (治愈光柱螺旋轮廓立得住), cone 上宽下窄 (吸入漏斗)
      const prof = layer.radialProfile === 'column'
        ? 0.74 + 0.34 * Math.sin(Math.PI * Math.min(1, u * 1.12))
        : layer.radialProfile === 'cone'
          ? 0.18 + 1.02 * u
          : 0.22 + 0.92 * Math.sin(2.3 * u);
      r *= prof + S * 0.16 * Math.sin(14 * u + p.phase * TAU);
      y += S * layer.height * 0.09 * p.noise;
      break;
    }
    case 'orbit':
      y = p.noise * layer.height + S * layer.height * Math.sin(a * 2);
      break;
    case 'burst': {
      const e = 1 - Math.pow(1 - u, 3);
      r *= e; y = layer.height * p.noise * (2 * u - u * u);
      break;
    }
    case 'nova': {
      const e = (1 - S * p.radial) * (1 - Math.pow(1 - u, 3));
      // lobe: 方向谐波叶瓣调制半径, 破球形贴纸轮廓 (爆炸撕裂感)
      const lobeK = 1 + (layer.lobe || 0) * (0.62 * Math.sin(3 * a + 1.3)
        + 0.38 * Math.sin(5 * a + 4.1) + 0.3 * Math.sin(2 * a - 0.7)
        + 0.45 * p.noise * Math.sin(4 * a + p.phase * TAU));
      r = layer.radius * e * lobeK * Math.sqrt(Math.max(0, 1 - p.noise * p.noise));
      a += S * e * (0.18 * Math.sin(7 * u + TAU * p.phase) + 0.28 * u * p.noise);
      y = layer.height * e * (p.noise + 0.085 * S * Math.sin(u * 12 + p.dir * TAU));
      break;
    }
    case 'fountain':
      r *= u; y *= 1 + S * 0.6 * p.noise;
      break;
    case 'rain':
      r = layer.radius * Math.sqrt(p.radial); y = layer.height * (1 - u);
      break;
    case 'drift':
      r = layer.radius * (Math.sqrt(p.radial) + S * 0.14 * Math.sin(u * 9 + p.noise * 4));
      y += p.noise * layer.height * S * 0.2;
      break;
    case 'arc': // 弹道: x 从 -radius 到 0, 抛物高 4u(1-u)*height (中点最高)
      return [layer.radius * (u - 1), layer.offset
        + 4 * u * (1 - u) * layer.height * (1 + 0.26 * p.noise * S)
        + 0.5 * layer.gravity * Math.pow(u * layer.life, 2),
        layer.radius * S * p.noise * 0.17];
    case 'surge':
      a = TAU * (bandOf(layer, p) + 0.08 * S * p.noise + u * layer.turns);
      r *= 1 - 0.94 * u * u;
      y = layer.height * (0.072 * Math.sin(u * 12 + p.dir * 2) + u * u * u
        + 0.22 * Math.sin(Math.PI * u) * p.radial);
      break;
    case 'bolt': return boltPoint(layer, p, u);
    default: break; // debris/gas 走各自求值器
  }
  const t = u * layer.life;
  // lift: 整层随龄上升 (火球蘑菇茎/烟柱), fade 缓入防起跳
  return [r * Math.cos(a),
    y + layer.offset + (layer.lift || 0) * fade(u) + 0.5 * layer.gravity * t * t,
    r * Math.sin(a)];
}

// 闪电折线: 主干 t∈[0,1] 自上而下, 弯曲包络 t(1-t) 两端锚定;
// 分叉在 fork 起点后以 spread 张开, 高频抖动幅度随 fork 增长。
// u 在此是沿折线参数 (非年龄): 调用方以 age 决定亮度包络 boltEnvelope。
export function boltPoint(layer, p, t) {
  const jag = layer.jag || 0;
  // 节点哈希折角: 9 个节点间分段线性偏移 (节点处真折角, 非光滑 sin);
  // 哈希与层无关, 芯/晕同节点对齐不分离。jag=0 时逐位旧路径。
  const nodeOff = (q, salt) => {
    const N = 9, x = q * N, n = Math.min(N - 1, Math.floor(x)), f = x - n;
    const h = k => { const s = Math.sin((k + salt * 17) * 127.1) * 43758.5453;
      return (s - Math.floor(s)) * 2 - 1; };
    return h(n) * (1 - f) + h(n + 1) * f;
  };
  const trunk = q => {
    const bend = q * (1 - q);
    // 折线力量感: 低频大弯 + 中频折角 + 高频抖, 两端 bend 锚定不漂移
    return [layer.radius * bend
        * (0.58 * Math.sin(6.3 * q + 1.7) + 0.42 * Math.sin(15.9 * q)
          + 0.2 * Math.sin(41.0 * q + 0.8)
          + jag * 2.6 * nodeOff(q, 1)),
      layer.offset + layer.height * (1 - q),
      layer.radius * bend
        * (0.5 * Math.cos(7.9 * q + 0.6) + 0.36 * Math.sin(19.7 * q + 2.1)
          + 0.17 * Math.cos(47.0 * q)
          + jag * 2.2 * nodeOff(q, 2))];
  };
  // spread>0.55 是分叉层: 每支从主干中段的真实分叉点出发, 向外下方
  // 锯齿延伸并在空中收尾。旧式全员从顶端渐张到地面会读成锥形蛛网。
  if (layer.spread > 0.55) {
    const start = 0.24 + 0.48 * p.phase;
    const origin = trunk(start);
    if (t <= 0) return origin;
    const arc = TAU * p.dir;
    const reach = layer.radius * (0.42 + 0.58 * p.radial);
    const drop = Math.min(layer.height * (0.16 + 0.2 * p.bright),
      Math.max(0.1, (origin[1] - layer.offset) * 0.55));
    const jagK = 1 + jag * 5;
    const jagOff = (0.06 * Math.sin(47 * t + 19 * p.phase)
      + 0.03 * Math.sin(97 * t + 7 * p.dir)
      + 0.035 * Math.sin(23 * t + 31 * p.phase) * t) * jagK;
    return [origin[0] + reach * t * Math.cos(arc) + jagOff,
      origin[1] - drop * (0.72 * t + 0.28 * t * t),
      origin[2] + reach * t * Math.sin(arc) - 0.62 * jagOff];
  }
  const q = trunk(t);
  const sway = layer.spread * 0.08 * Math.sin(41 * t + 17 * p.phase);
  return [q[0] + sway, q[1], q[2] - 0.58 * sway];
}
export const boltEnvelope = clock =>
  fade(clock * 45) * fade((1 - clock) * 2.6)
  * (0.31 + 0.13 * Math.sin(12 * clock)
    + 0.67 * Math.pow(0.5 + 0.5 * Math.cos(27 * clock + 0.6 * Math.sin(13 * clock)), 2));

// 年龄包络: 快攻慢衰 (burst 攻 1/80 寿命) 防生硬出现; 两端趋零。
export function ageEnvelope(layer, u) {
  if (layer.motion === 'bolt') return 1;
  const burst = layer.motion === 'burst' || layer.motion === 'nova';
  return fade(u * (burst ? 80 : 9)) * fade((1 - u) * 4);
}
// 粒子年龄: burst/nova 全员近同步 (phase 只错开 8.5%*spread);
// continuous 周期取模无限循环; 其余单程。
export function particleAge(layer, p, localTime) {
  // life<=0/非有限无年龄可言回 0; spread 钳 [0,1] 防 arc 分母
  // 1-0.46*spread 变负使年龄反转 (合法 spread 不变)
  if (!(layer.life > 0) || !Number.isFinite(layer.life)) return 0;
  const spread = clamp01(layer.spread);
  const clock = finiteOr(localTime, 0) / layer.life;
  if (layer.motion === 'burst' || layer.motion === 'nova')
    return clamp01(clock - 0.085 * p.phase * spread);
  if (CONTINUOUS_MOTIONS.includes(layer.motion))
    return ((clock + p.phase) % 1 + 1) % 1;
  if (layer.motion === 'arc' || layer.motion === 'surge')
    // 飞行类错峰: 全员同龄会沿同一轨迹叠成实心刃, phase 错开至多 46%*spread
    return clamp01((clock - p.phase * spread * 0.46)
      / (1 - spread * 0.46));
  return clamp01(clock);
}

// ---- 花瓣真 3D 姿态 ----
// slip: 滚转时侧滑 (两正交轴与相机无关, 侧视不塌成线);
// axis: yaw/tilt 随龄翻转, across 与 along 恒正交 (点积为零可单测)。
export function petalSlip(age, p, size, spread) {
  const sway = TAU * (age * (1.7 + 0.42 * p.noise) + p.phase);
  const a = TAU * p.phase + 0.37 * Math.sin(0.72 * sway);
  const slip = size * spread * (2.45 * Math.sin(sway) + 0.63 * Math.sin(2.1 * sway));
  return [slip * Math.cos(a), size * spread * 0.48 * Math.cos(2 * sway),
    slip * Math.sin(a)];
}
export function petalAxes(age, p, width) {
  const flutter = TAU * (p.phase + age * (1.55 + 0.52 * p.noise));
  const yaw = TAU * p.dir + 1.76 * age * p.noise + 0.54 * Math.sin(flutter);
  const tilt = 0.71 + 0.87 * Math.sin(flutter + 0.53) + 0.28 * Math.sin(2.63 * flutter);
  return {
    across: [-Math.sin(yaw) * width, 0, Math.cos(yaw) * width],
    along: [Math.cos(yaw) * Math.cos(tilt) * width, Math.sin(tilt) * width,
      Math.sin(yaw) * Math.cos(tilt) * width],
  };
}

// ---- 碎片解析弹跳 ----
// 抛射段闭式拼接: 每段由 (z0, vz) 解落地时刻 (二次方程), 落地后
// 水平速度 *=0.64, vz = |vz_land| * restitution_i (逐段种子派生)。
// 无逐帧积分, seek 与播放一致; 段数上限 4 (之后静止贴地)。
export function debrisState(layer, p, u) {
  const start = 0.095 * layer.spread * p.phase;
  const age = clamp01((u - start) / (1 - start));
  const s0 = age * layer.life;
  const g = Math.abs(layer.gravity) + 0.01;
  const dirA = TAU * p.dir;
  let speed = layer.radius * (1 + layer.spread * (1.4 * p.radial - 0.87)) / layer.life;
  let z0 = Math.max(0, layer.offset);
  const peak = Math.abs(layer.height) * (1 - layer.spread * 0.91 * p.bright);
  let vz = layer.gravity < 0 ? Math.sqrt(2 * g * peak) : peak / layer.life;
  let horiz = 0, spin = 0, s = s0, z = z0, bounces = 0;
  for (let k = 0; k < 4; k++) {
    const hit = layer.gravity < 0
      ? (vz + Math.sqrt(vz * vz + 2 * g * z0)) / g : layer.life;
    const dt = Math.min(hit, s);
    z = z0 + vz * dt - 0.5 * g * dt * dt * (layer.gravity < 0 ? 1 : -1);
    if (layer.gravity >= 0) z = z0 + vz * dt;
    horiz += dt * speed; spin += dt / (1 + k * 0.59);
    if (s <= hit) break;
    s -= hit; speed *= 0.64; bounces++;
    vz = Math.abs(vz - g * hit) * (0.27 + 0.14 * hash01(7919, k, Math.floor(p.phase * 1e6)));
    z0 = 0; z = 0;
  }
  const size = layer.size * (0.31 + 1.07 * p.radial * p.radial)
    * fade(age * 37) * fade((1 - age) * 4.3);
  return {
    pos: [horiz * Math.cos(dirA), Math.max(0, z) + size * 0.62, horiz * Math.sin(dirA)],
    size, spin, age, bounces,
    turn: TAU * (p.phase + layer.turns * spin * (0.55 + 1.42 * p.bright) / layer.life),
  };
}

// ---- 力场扰动积分 (从出生重积分, scrub 一致) ----
// 模型: 解析路径给出"自然速度" (有限差分), 力场只积分偏离量 drift:
//   v = (natural + drift + F*dt) / (1 + drag*dt)   (隐式阻力, 无条件稳定)
//   drift = v - natural
// 无力场时 v=natural 逐位回到解析路径 (可单测); 有力场时偏离平滑累积。
// 力: wind 恒定加速度; pull/spin 径向/切向涡旋场, 强度
//   q=1-d/range, w=smoothstep(q)/sqrt(d^2+(0.08*range)^2) (软化防中心奇点);
// gust 三角函数伪 curl 场 (分量依赖异轴, 近邻相干涡旋, 近似无散)。
// 碰撞: 地面平面 + 球, 步内扫掠求最早命中, deflect: 切向*(1-friction),
//   法向反弹仅当入射速度 > restSpeed (静止接触不抖, tuned 起始 1.2 m/s)。
// 步数 = clamp(24 + 14*life, 24, 72) 只由 life 决定 (确定性)。
export function forceSteps(life) {
  return Math.max(24, Math.min(72, 24 + Math.floor(life * 14)));
}
export function deflect(v, n, bounce, friction, restSpeed = 1.2) {
  const vn = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
  if (vn >= 0) return v;
  const rest = vn < -restSpeed ? bounce : 0;
  return [0, 1, 2].map(i => (v[i] - n[i] * vn) * (1 - friction) - n[i] * vn * rest);
}
export function traceWithForces(layer, p, age01, trail01, forces, segments = 8) {
  const f = Object.assign({
    wind: [0, 0, 0], drag: 0, pull: 0, spin: 0, gust: 0, range: 0,
    curl: 0, curlScale: 1,
    center: [0, 0, 0], floorY: null, sphere: null, bounce: 0.4, friction: 0.2,
    restSpeed: 1.2,
  }, forces || {});
  const steps = forceSteps(layer.life), dt = layer.life / steps;
  const dragK = 1 / (1 + f.drag * dt);
  const base = u => {
    let q = pathPosition(layer, p, clamp01(u));
    if (layer.shape === 'petal') {
      const s = petalSlip(clamp01(u), p, layer.size, layer.spread);
      q = [q[0] + s[0], q[1] + s[1], q[2] + s[2]];
    }
    return q;
  };
  const outside = q => {
    let [x, y, z] = q;
    if (f.sphere) {
      const d = [x - f.sphere.center[0], y - f.sphere.center[1], z - f.sphere.center[2]];
      const d2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2], r = f.sphere.radius;
      if (d2 < r * r) {
        const m = Math.sqrt(d2);
        const s = m > 1e-4 ? r / m : 0;
        x = f.sphere.center[0] + (m > 1e-4 ? d[0] * s : 0);
        y = f.sphere.center[1] + (m > 1e-4 ? d[1] * s : r);
        z = f.sphere.center[2] + (m > 1e-4 ? d[2] * s : 0);
      }
    }
    if (f.floorY !== null && y < f.floorY) y = f.floorY;
    return [x, y, z];
  };
  let basePoint = base(0), pos = outside(basePoint), drift = [0, 0, 0];
  const points = new Array(segments + 1).fill(null);
  let sample = trail01 > 0 ? segments : 0;
  const record = (s, began, until, stepVec, v) => {
    while (sample >= 0) {
      const target = (age01 - trail01 * (sample / segments)) * steps;
      if (target > s && s < steps) break;
      let mix = Math.max(began, target - (s - 1));
      if (mix > until && until < 1) break;
      const frac = mix <= until
        ? (mix - began) / Math.max(1e-9, 1 - began) : 1;
      const pt = mix <= until
        ? [pos[0] + stepVec[0] * frac, pos[1] + stepVec[1] * frac, pos[2] + stepVec[2] * frac]
        : [pos[0] + stepVec[0] + v[0] * dt * (mix - until),
           pos[1] + stepVec[1] + v[1] * dt * (mix - until),
           pos[2] + stepVec[2] + v[2] * dt * (mix - until)];
      points[sample] = outside(pt);
      if (sample === 0) return true;
      sample--;
    }
    return false;
  };
  for (let s = 1; s <= steps; s++) {
    const goal = base(s / steps);
    const natural = goal.map((g, i) => (g - basePoint[i]) / dt);
    basePoint = goal;
    const force = [...f.wind];
    if (f.range > 0 && (f.pull !== 0 || f.spin !== 0)) {
      const rel = pos.map((q, i) => q - f.center[i]);
      const d2 = rel[0] * rel[0] + rel[1] * rel[1] + rel[2] * rel[2];
      if (d2 < f.range * f.range) {
        const d = Math.sqrt(d2), q = 1 - d / f.range;
        const w = (q * q * (3 - 2 * q)) / Math.sqrt(d2 + 0.0064 * f.range * f.range);
        const tangent = [-rel[2], 0, rel[0]]; // Y-up: 绕竖轴切向
        for (let i = 0; i < 3; i++)
          force[i] += (tangent[i] * f.spin - rel[i] * f.pull) * w;
      }
    }
    if (f.gust > 0) {
      const u = (s / steps) * layer.life * 2.5 + p.phase * 0.35;
      const curl = [
        Math.sin(pos[1] * 0.9 + pos[2] * 0.35 + u),
        Math.cos(pos[0] * 0.7 - pos[2] * 0.55 - u * 1.3),
        Math.sin(pos[0] * 0.45 + pos[1] * 0.8 + u * 0.8)];
      for (let i = 0; i < 3; i++) force[i] += curl[i] * f.gust;
    }
    if (f.curl > 0) { // 真 curl noise (无散, 见 curlNoise3) 替代 gust 伪湍流
      const tt = (s / steps) * layer.life;
      const cn = curlNoise3(pos[0] * f.curlScale, pos[1] * f.curlScale,
        pos[2] * f.curlScale, tt * 0.7 + p.phase * 3.1);
      for (let i = 0; i < 3; i++) force[i] += cn[i] * f.curl;
    }
    let v = natural.map((n, i) => (n + drift[i] + force[i] * dt) * dragK);
    // 步内扫掠: 地面 + 球取最早命中 (单次 deflect; 网格多重命中为 PARTIAL)
    const stepVec = v.map(q => q * dt);
    let hit = 1, normal = [0, 1, 0];
    if (f.floorY !== null && stepVec[1] < 0 && pos[1] + stepVec[1] < f.floorY)
      hit = (f.floorY - pos[1]) / stepVec[1];
    if (f.sphere) {
      const rel = pos.map((q, i) => q - f.sphere.center[i]);
      const a = stepVec[0] ** 2 + stepVec[1] ** 2 + stepVec[2] ** 2;
      const b = rel[0] * stepVec[0] + rel[1] * stepVec[1] + rel[2] * stepVec[2];
      const d2 = rel[0] ** 2 + rel[1] ** 2 + rel[2] ** 2;
      if (a > 1e-9 && b < 0) {
        const disc = b * b - a * (d2 - f.sphere.radius ** 2);
        if (disc > 0) {
          const entry = Math.max(0, (-b - Math.sqrt(disc)) / a);
          if (entry < hit) {
            hit = entry;
            const n = rel.map((q, i) => q + stepVec[i] * hit);
            const m = Math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2) || 1;
            normal = n.map(q => q / m);
          }
        }
      }
    }
    if (hit < 1) v = deflect(v, normal, f.bounce, f.friction, f.restSpeed);
    if (record(s, 0, hit, stepVec, v)) return points;
    pos = outside(pos.map((q, i) => q + stepVec[i] * hit + v[i] * dt * (1 - hit)));
    drift = v.map((q, i) => q - natural[i]);
  }
  if (!points[0]) points[0] = pos;
  for (let i = 1; i <= segments; i++) if (!points[i]) points[i] = points[0];
  return points;
}

// ---- 拖尾 ribbon 几何 ----
// points[0]=头 .. points[N]=尾; 每段四边形, 边向 = 相机面内垂直于段向
// (side = normalize(up*dx - right*dy) 的三维等价: cross(eye, dir) 归一),
// 宽度向尾端收细至 32%。退化段 (头尾重合) 边向回退 cameraRight 防 NaN。
export function ribbonGeometry(points, width, eye, right, taper = 0.68, widthProfile = null) {
  const n = points.length - 1;
  const positions = new Float32Array(n * 4 * 3);
  const uvs = new Float32Array(n * 4 * 2);
  const index = new Uint32Array(n * 6);
  const sideOf = (a, b, w) => {
    const d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    let s = [eye[1] * d[2] - eye[2] * d[1], eye[2] * d[0] - eye[0] * d[2],
      eye[0] * d[1] - eye[1] * d[0]];
    const m = Math.hypot(...s);
    s = m > 1e-9 ? s.map(q => q / m * w) : right.map(q => q * w);
    return s;
  };
  let edge = sideOf(points[0], points[1], width);
  for (let j = 0; j < n; j++) {
    const u0 = j / n, u1 = (j + 1) / n;
    const next = sideOf(points[j], points[j + 2 > n ? n : j + 2],
      width * (widthProfile ? widthProfile(u1) : 1 - taper * u1));
    const quad = [
      [points[j], edge, -1, u0], [points[j], edge, 1, u0],
      [points[j + 1], next, 1, u1], [points[j + 1], next, -1, u1]];
    quad.forEach(([c, e, sgn, uu], k) => {
      const o = (j * 4 + k) * 3;
      positions[o] = c[0] + e[0] * sgn;
      positions[o + 1] = c[1] + e[1] * sgn;
      positions[o + 2] = c[2] + e[2] * sgn;
      uvs[(j * 4 + k) * 2] = sgn; uvs[(j * 4 + k) * 2 + 1] = uu;
    });
    index.set([j * 4, j * 4 + 1, j * 4 + 2, j * 4, j * 4 + 2, j * 4 + 3], j * 6);
    edge = next;
  }
  return { positions, uvs, index };
}

// ---- 距离 LOD: 稳定下标尾部先退 ----
// lod∈[0,1] (0 全细节)。保留地板 max(25%, 12 个); 其余按 rank 分 6 带
// 逐带 fade 权重 (权重乘 glow, 不硬切)。小层 (≤12) 与 accent 类
// (bolt/arc/surge/debris/gas) 不抽稀——抽掉小点缀毁可读性, 省不下填充。
const LOD_EXEMPT = ['bolt', 'arc', 'surge', 'debris', 'gas'];
export function lodWeight(motion, count, index, lod) {
  if (!(lod > 0) || count <= 12 || LOD_EXEMPT.includes(motion)) return 1;
  const floorCount = Math.max(12, Math.ceil(count / 4));
  if (index < floorCount) return 1;
  const rank = (index - floorCount + 0.5) / (count - floorCount);
  return fade(6 * (1 - lod) - 5 * rank);
}
export function lodKeptCount(motion, count, lod) {
  let lo = 0, hi = count; // 权重对 index 单调不增 -> 二分
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (lodWeight(motion, count, mid, lod) > 0) lo = mid + 1; else hi = mid;
  }
  return lo;
}
// 距离 -> lod: [full, far] 米内线性, 端点钳制 (起始带 tuned, 逐场景标定)
export const lodFromDistance = (distance, full = 12, far = 60) =>
  clamp01((distance - full) / Math.max(1e-6, far - full));

// ---- 深度桶排序 (alpha 层远->近) ----
// 256 桶计数排序: O(n), 桶内保持发射序 (稳定)。additive 层免排序
// (交换律), 只有 normal 混合大团需要; 排序只决定绘制序不改状态。
export function bucketSortOrder(depths, buckets = 256) {
  const n = depths.length;
  buckets = Math.min(65536, Math.max(1,
    Math.floor(finiteOr(buckets, 256))));
  let lo = Infinity, hi = -Infinity;
  for (const d of depths) if (Number.isFinite(d)) {
    if (d < lo) lo = d; if (d > hi) hi = d;
  }
  if (lo === Infinity) { lo = 0; hi = 0; }
  const span = hi - lo || 1;
  // 非有限深度 (相机后/NaN) 按最远处理先画, 不污染计数
  // (旧式 bucketOf(NaN)=NaN 使 order 出现重复下标+缺号)
  const bucketOf = d => Number.isFinite(d)
    ? Math.min(buckets - 1, Math.max(0,
        Math.floor((d - lo) / span * buckets)))
    : buckets - 1;
  const counts = new Uint32Array(buckets);
  for (const d of depths) counts[bucketOf(d)]++;
  const starts = new Uint32Array(buckets);
  let acc = 0;
  for (let b = buckets - 1; b >= 0; b--) { starts[b] = acc; acc += counts[b]; }
  const cursor = Uint32Array.from(starts);
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[cursor[bucketOf(depths[i])]++] = i;
  return order; // depths 大 (远) 在前
}

// ---- 亚像素足迹扩散 (能量守恒) ----
// 粒子投影半径 r 小于像素足迹时闪烁/消失: 扩到 sqrt(r^2+fp),
// 能量除以 (1+fp/r^2) 使总光量 (面积*亮度) 守恒。fp 单位为
// 世界半径平方 (由像素世界尺寸标定, tuned)。
export function footprintSpread(radius, footprint) {
  radius = Math.max(0, finiteOr(radius, 0));
  if (!(footprint > 0) || !Number.isFinite(footprint) || !(radius > 0))
    return { radius, energyScale: 1 };
  const k2 = 1 + footprint / (radius * radius);
  return { radius: radius * Math.sqrt(k2), energyScale: 1 / k2 };
}

// ---- 关键帧曲线 5 通道 ----
// key={channel, at∈[0,1], value, smooth}; 求值分段线性/smoothstep,
// 首 key 前/末 key 后 hold (不外推)。通道: glow/scale/color/progress/heat。
// progress 是时间重映射 (单调 0->1 端点锁定, 校验在 audit), 不是倍率。
export const CURVE_CHANNELS = ['glow', 'scale', 'color', 'progress', 'heat'];
export function curveEval(keys, channel, t, fallback) {
  if (!Number.isFinite(t)) return fallback;
  let prev = null;
  for (const k of keys || []) {
    if (!k || k.channel !== channel
      || !Number.isFinite(k.at) || !Number.isFinite(k.value)) continue;
    if (k.at > t) {
      if (!prev) return k.value;
      let f = (t - prev.at) / (k.at - prev.at);
      if (prev.smooth) f = f * f * (3 - 2 * f);
      return prev.value + (k.value - prev.value) * f;
    }
    prev = k;
  }
  return prev ? prev.value : fallback;
}
export function layerCurves(layer, t) {
  const keys = layer.keys || [];
  return {
    glow: curveEval(keys, 'glow', t, 1),
    scale: curveEval(keys, 'scale', t, 1),
    colorMix: curveEval(keys, 'color', t, -1),
    progress: curveEval(keys, 'progress', t, -1),
    heat: curveEval(keys, 'heat', t, 1),
  };
}

// ---- 事件链时序解析 ----
// 每层至多一父: trigger=父下标, event∈start/end/cue/follow,
// cueAt=父寿命分数, delay=事件后附加秒。绝对 delay 递归派生,
// 存档只存相对语义 (唯一事实源), 导出/运行时用派生值。
// follow 额外继承父轨迹参数 (radius/height/offset/gravity/life/progress keys)。
export function resolveTimeline(layers) {
  const out = layers.map(l => ({ ...l, absDelay: null }));
  const visiting = new Set();
  const resolve = i => {
    if (out[i].absDelay !== null) return out[i].absDelay;
    if (visiting.has(i)) throw new Error('trigger cycle at layer ' + i);
    visiting.add(i);
    const l = out[i];
    let base = 0;
    if (l.trigger >= 0) {
      if (l.trigger >= layers.length) throw new Error('trigger out of range: ' + i);
      const parent = out[l.trigger];
      const pDelay = resolve(l.trigger);
      const portion = l.event === 'end' ? 1 : l.event === 'cue' ? l.cueAt : 0;
      base = pDelay + parent.life * portion;
      if (l.event === 'follow') {
        for (const k of ['radius', 'height', 'offset', 'gravity', 'life'])
          l[k] = parent[k];
        const pProg = (parent.keys || []).filter(k => k.channel === 'progress');
        if (pProg.length)
          l.keys = [...(l.keys || []).filter(k => k.channel !== 'progress'), ...pProg];
        if (parent.motion === 'debris' || parent.motion === 'gas')
          l.obstacle = parent.size;
      }
    }
    visiting.delete(i);
    l.absDelay = base + (l.delay || 0);
    // cueAt/life/delay 非有限使 absDelay=NaN 静默毒化整条时序
    // (makeFxEffect duration 随之 NaN), 作者错误显式抛
    if (!Number.isFinite(l.absDelay))
      throw new Error('non-finite absDelay at layer ' + i);
    return l.absDelay;
  };
  layers.forEach((_, i) => resolve(i));
  return out;
}
// 解链冻结: 删除/解绑父时子层冻结已解析绝对时刻, 不级联消失。
export function detachLayer(layers, index) {
  const resolved = resolveTimeline(layers);
  return layers.map((l, i) => i === index
    ? { ...l, trigger: -1, event: 'start', delay: Math.min(30, resolved[i].absDelay) }
    : { ...l });
}

// ---- 部件统一变换 (6 旋钮) ----
// scale 乘空间量 / speed 除时间量 / intensity 只乘 glow 并钳上限 /
// hue 旋转双色 / start 只加根层 delay (子层靠事件链跟随) / lift 加 offset。
// maxScale 预检: 由 schema 上限反推 scale 天花板, 超限报错不静默裁剪。
export function hueRotate(rgb, degrees) {
  const a = degrees * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const m = [
    [0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928],
    [0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283],
    [0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072]];
  return m.map(row => Math.max(0, row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2]));
}
export function maxScaleFor(layer) {
  let cap = 1.5;
  for (const k of ['radius', 'height', 'size', 'offset']) {
    const lim = FX_LIMITS[k === 'size' ? 'size' : k];
    const v = Math.abs(layer[k]);
    if (v > 0) cap = Math.min(cap, lim[1] / v);
  }
  if (Math.abs(layer.gravity) > 0)
    cap = Math.min(cap, FX_LIMITS.gravity[1] / Math.abs(layer.gravity));
  return cap;
}
export function transformLayer(layer, t = {}, isRoot = true) {
  const { scale = 1, start = 0, lift = 0, intensity = 1, hue = 0, speed = 1 } = t;
  // 旋钮作者错误显式抛 (同 maxScale 纪律): speed=0 旧式 life=Infinity,
  // scale=NaN 全层 NaN, intensity 负 glow 为负, 均静默产坏层
  for (const [k, v] of Object.entries({ scale, start, lift, intensity, hue, speed }))
    if (!Number.isFinite(v)) throw new Error(`transform ${k} non-finite`);
  if (scale <= 0) throw new Error('transform scale must be > 0');
  if (speed <= 0) throw new Error('transform speed must be > 0');
  if (intensity < 0) throw new Error('transform intensity must be >= 0');
  if (scale > maxScaleFor(layer) + 1e-9)
    throw new Error(`scale ${scale} exceeds maxScale ${maxScaleFor(layer).toFixed(3)}`);
  const l = { ...layer, keys: [...(layer.keys || [])] };
  for (const k of ['radius', 'height', 'size', 'offset', 'gravity']) l[k] *= scale;
  l.offset += lift;
  l.life /= speed; l.linger /= speed;
  if (isRoot) l.delay = (l.delay || 0) / speed + start;
  l.glow = Math.min(FX_LIMITS.glow[1], l.glow * intensity);
  if (hue) { l.colorA = hueRotate(l.colorA, hue); l.colorB = hueRotate(l.colorB, hue); }
  if (l.travel) l.travel = {
    from: l.travel.from.map(q => q * scale), to: l.travel.to.map(q => q * scale),
    lift: l.travel.lift * scale };
  return l;
}
// 发射器 travel 路径: from->to 线性 + 抛物 lift (4*lift*u(1-u) 中点最高)
export function travelOffset(layer, localTime) {
  if (!layer.travel) return [0, 0, 0];
  const u = clamp01(localTime / layer.life);
  return [0, 1, 2].map(i => lerp(layer.travel.from[i], layer.travel.to[i], u)
    + (i === 1 ? 4 * layer.travel.lift * u * (1 - u) : 0));
}

// ---- PIC-lite 气体 (particle-in-cell 参考实现) ----
// 粒子携带位置/速度/温度; 每步: 三线性 scatter 速度与热到 18^3 网格 ->
// 温度浮力注入 -> 压力投影 (Jacobi 迭代解泊松, 压散度) -> gather 回粒子
// 按 age 渐增混合因子 f (新生粒子保留弹道, 老粒子服从流场)。
// 这是"烟雾成团翻滚"的机制本体: 无投影则粒子各自直飞成喷泉,
// 有投影则速度场近无散、团块保持体积并卷吸。固定步长 1/96 生命分数,
// seek 时从 0 重放 (状态由 seed+步数决定, 与帧率无关)。
// 边界: 网格域 [-1.35,1.35]^3 层局部单位 (以 layer.radius 归一);
// 出域粒子只受 drag+curl 不再 gather。CPU 参考实现, 非 GPU 实时流体。
export const GAS_GRID = 18;
export function createGas(layer, seed = 1) {
  const n = Math.min(layer.count, 2048);
  const st = {
    layer, seed, frame: 0, count: n,
    pos: new Float32Array(n * 3), prev: new Float32Array(n * 3),
    vel: new Float32Array(n * 3), temp: new Float32Array(n),
    born: new Float32Array(n),
    grid: new Float32Array(GAS_GRID ** 3 * 3),
    weight: new Float32Array(GAS_GRID ** 3),
    heat: new Float32Array(GAS_GRID ** 3),
    pressure: new Float32Array(GAS_GRID ** 3),
    divergence: new Float32Array(GAS_GRID ** 3),
  };
  const blast = layer.gasMode === 'blast', dust = layer.gasMode === 'dust';
  for (let i = 0; i < n; i++)
    st.born[i] = hash01(seed, i, 11) * (dust ? 0.072 : blast ? 0.145 : 0.96);
  return st;
}
const gasCell = (x, y, z) => {
  const gx = x * 6.3 + 8.5, gy = y * 6.3 + 5.4, gz = z * 6.3 + 8.5;
  return [gx, gy, gz];
};
export function gasDivergence(st) {
  const N = GAS_GRID; let sum = 0, cnt = 0;
  for (let z = 1; z < N - 1; z++) for (let y = 1; y < N - 1; y++)
    for (let x = 1; x < N - 1; x++) {
      const k = x + N * y + N * N * z;
      sum += Math.abs(st.divergence[k]); cnt++;
    }
  return sum / cnt;
}
export function stepGas(st, passes = 5) {
  const { layer, seed } = st, N = GAS_GRID;
  const t = (st.frame + 1) / 96;
  const blast = layer.gasMode === 'blast', dust = layer.gasMode === 'dust';
  st.grid.fill(0); st.weight.fill(0); st.heat.fill(0); st.pressure.fill(0);
  const scatter = (i, fn) => {
    const [gx, gy, gz] = gasCell(st.pos[i * 3], st.pos[i * 3 + 1], st.pos[i * 3 + 2]);
    const ix = Math.floor(gx), iy = Math.floor(gy), iz = Math.floor(gz);
    if (ix < 1 || ix >= N - 2 || iy < 1 || iy >= N - 2 || iz < 1 || iz >= N - 2) return;
    const fx = gx - ix, fy = gy - iy, fz = gz - iz;
    for (let c = 0; c < 8; c++) {
      const w = ((c & 1) ? fx : 1 - fx) * ((c & 2) ? fy : 1 - fy)
        * ((c & 4) ? fz : 1 - fz);
      fn(ix + (c & 1) + N * (iy + ((c >> 1) & 1)) + N * N * (iz + ((c >> 2) & 1)), w);
    }
  };
  for (let i = 0; i < st.count; i++) {
    if (t < st.born[i]) continue;
    if (st.frame / 96 <= st.born[i]) { // 出生帧初始化
      const a = hash01(seed, i, 12) * TAU, h = hash01(seed, i, 13) * 2 - 1;
      const circ = Math.sqrt(Math.max(0, 1 - h * h));
      let dir = [circ * Math.cos(a), h, circ * Math.sin(a)];
      let speed = (blast ? 2.2 : 0.42) * (0.4 + 1.4 * layer.spread)
        * (0.35 + hash01(seed, i, 14));
      if (dust) {
        const band = 0.89 + 0.13 * Math.cos(6 * a) + 0.065 * Math.sin(13 * a);
        dir = [Math.cos(a), 0.012 + 0.038 * h, Math.sin(a)];
        const m = Math.hypot(...dir); dir = dir.map(q => q / m);
        speed = (4.4 + 5.5 * layer.spread) * (0.62 + 0.4 * hash01(seed, i, 14)) * band;
      }
      const r0 = (blast ? 0.46 : 1) * Math.sqrt(hash01(seed, i, 15)) * 0.35;
      st.pos.set(dir.map(q => q * r0), i * 3);
      st.vel.set([dir[0] * speed, dir[1] * speed + (dust ? 0.09 : blast ? 0.34 : 0.06),
        dir[2] * speed], i * 3);
      st.temp[i] = dust ? 0 : 0.73 + 0.45 * hash01(seed, i, 16);
    }
    st.prev.set(st.pos.subarray(i * 3, i * 3 + 3), i * 3);
    scatter(i, (k, w) => {
      st.weight[k] += w; st.heat[k] += w * st.temp[i];
      st.grid[k * 3] += st.vel[i * 3] * w;
      st.grid[k * 3 + 1] += st.vel[i * 3 + 1] * w;
      st.grid[k * 3 + 2] += st.vel[i * 3 + 2] * w;
    });
  }
  // 网格速度归一 + 浮力
  for (let k = 0; k < N ** 3; k++) if (st.weight[k] > 1e-5) {
    const inv = 1 / st.weight[k];
    st.grid[k * 3] *= inv; st.grid[k * 3 + 2] *= inv;
    st.grid[k * 3 + 1] = st.grid[k * 3 + 1] * inv + 0.47 * st.heat[k] * inv;
  }
  const div = () => {
    for (let z = 1; z < N - 1; z++) for (let y = 1; y < N - 1; y++)
      for (let x = 1; x < N - 1; x++) {
        const k = x + N * y + N * N * z;
        st.divergence[k] = 0.5 * (st.grid[(k + 1) * 3] - st.grid[(k - 1) * 3]
          + st.grid[(k + N) * 3 + 1] - st.grid[(k - N) * 3 + 1]
          + st.grid[(k + N * N) * 3 + 2] - st.grid[(k - N * N) * 3 + 2]);
      }
  };
  div();
  const divBefore = gasDivergence(st);
  for (let pass = 0; pass < passes; pass++)
    for (let z = 1; z < N - 1; z++) for (let y = 1; y < N - 1; y++)
      for (let x = 1; x < N - 1; x++) {
        const k = x + N * y + N * N * z;
        st.pressure[k] = (st.pressure[k + 1] + st.pressure[k - 1]
          + st.pressure[k + N] + st.pressure[k - N]
          + st.pressure[k + N * N] + st.pressure[k - N * N]
          - st.divergence[k]) / 6;
      }
  for (let z = 1; z < N - 1; z++) for (let y = 1; y < N - 1; y++)
    for (let x = 1; x < N - 1; x++) {
      const k = x + N * y + N * N * z;
      st.grid[k * 3] -= 0.5 * (st.pressure[k + 1] - st.pressure[k - 1]);
      st.grid[k * 3 + 1] -= 0.5 * (st.pressure[k + N] - st.pressure[k - N]);
      st.grid[k * 3 + 2] -= 0.5 * (st.pressure[k + N * N] - st.pressure[k - N * N]);
    }
  div();
  const divAfter = gasDivergence(st);
  // gather + 小尺度 curl + 轴向旋流 + 阻力
  for (let i = 0; i < st.count; i++) {
    if (t < st.born[i]) continue;
    const age = t - st.born[i];
    const vel = [st.vel[i * 3], st.vel[i * 3 + 1], st.vel[i * 3 + 2]];
    let gathered = false;
    const drift = [0, 0, 0]; let thermal = 0;
    scatter(i, (k, w) => {
      gathered = true;
      drift[0] += st.grid[k * 3] * w; drift[1] += st.grid[k * 3 + 1] * w;
      drift[2] += st.grid[k * 3 + 2] * w;
      thermal += w * st.heat[k] / (st.weight[k] + 1e-5);
    });
    if (gathered) {
      const f = dust ? 0.025 + 0.19 * fade(age * 3.3)
        : blast ? 0.065 + 0.35 * fade(age * 4) : 0.26;
      for (let a = 0; a < 3; a++) vel[a] += (drift[a] - vel[a]) * f;
      st.temp[i] = lerp(st.temp[i], thermal, 0.025);
    }
    const [px, py, pz] = [st.pos[i * 3], st.pos[i * 3 + 1], st.pos[i * 3 + 2]];
    const phase = t * 7;
    const curl = [
      Math.sin(1.95 * py + phase) + Math.cos(pz * 2.1 - phase),
      Math.sin(1.8 * pz - phase) + Math.cos(2.24 * px + phase),
      Math.sin(2.1 * px - phase) + Math.cos(1.87 * py)];
    const spin = layer.turns * 0.085 / (1 + 0.16 * (px * px + py * py + pz * pz));
    const dragK = blast ? 0.981 : 0.975;
    vel[0] = vel[0] * dragK + curl[0] * (0.04 + 0.11 * layer.spread) * 0.14 - pz * spin;
    vel[1] = vel[1] * dragK + curl[1] * (0.04 + 0.11 * layer.spread) * 0.14
      + 0.14 * st.temp[i] * 0.14;
    vel[2] = vel[2] * dragK + curl[2] * (0.04 + 0.11 * layer.spread) * 0.14 + px * spin;
    if (dust) {
      const brake = 1 - 0.036 * fade(age * 4.5);
      vel[0] *= brake; vel[2] *= brake;
      vel[1] = 0.92 * vel[1] + 0.12 * fade(age * 7) * 0.14;
    }
    // 障碍球投影: 推出球面并去掉入射法向速度 (切向流保留)
    if (layer.obstacle > 0) {
      const q = [px + vel[0] / 96, py + vel[1] / 96, pz + vel[2] / 96];
      const d2 = q[0] ** 2 + q[1] ** 2 + q[2] ** 2, r = layer.obstacle;
      if (d2 < r * r && d2 > 1e-12) {
        const m = Math.sqrt(d2), axis = q.map(v => v / m);
        const inward = vel[0] * axis[0] + vel[1] * axis[1] + vel[2] * axis[2];
        if (inward < 0) for (let a = 0; a < 3; a++) vel[a] -= axis[a] * inward;
        st.pos.set(axis.map(v => v * r), i * 3);
        st.vel.set(vel, i * 3);
        st.temp[i] *= blast ? 0.975 : 0.969;
        continue;
      }
    }
    st.pos[i * 3] += vel[0] / 96; st.pos[i * 3 + 1] += vel[1] / 96;
    st.pos[i * 3 + 2] += vel[2] / 96;
    if (blast && layer.offset >= 0 && st.pos[i * 3 + 1] < -layer.offset / Math.max(layer.radius, 1e-6)) {
      st.pos[i * 3 + 1] = -st.pos[i * 3 + 1] * 0.3;
      vel[1] = Math.abs(vel[1]) * 0.32;
    }
    st.vel.set(vel, i * 3);
    st.temp[i] *= blast ? 0.975 : 0.969;
  }
  st.frame++;
  return { divBefore, divAfter };
}
// seek 到生命分数 t: 目标步数 < 当前则重置重放 (确定性)
export function seekGas(st, t01, passes = 5) {
  const target = Math.max(0, Math.min(96 + Math.round((st.layer.linger / st.layer.life) * 96),
    Math.round(t01 * 96)));
  if (target < st.frame) {
    const fresh = createGas(st.layer, st.seed);
    Object.assign(st, fresh);
  }
  let stats = null;
  while (st.frame < target) stats = stepGas(st, passes);
  return stats;
}

// ---- 预算审计 ----
// 硬预算 (起始值 tuned, 源仓同量级经本包口径换算): 层≤24/总粒子≤8192/
// 空间层≤6/键≤32。quad 估算含拖尾 8 段; overlap 估算 = Σcount*(2*size)^2
// / span^2 (全屏等效覆盖层数量级, 填充成本代理, 非帧时间实测)。
export function fxBudgetAudit(layers, span = 4) {
  // fail-closed: 非有限字段必须报错 (旧式 NaN 比较恒 false,
  // count/size/glow/life=NaN 审计 ok=true 放行, 门可被 NaN 绕过);
  // 求和以 finiteOr 计 0 使 total/quads/overlap 保持可读数值
  const errors = [];
  const spanOk = span > 0 && Number.isFinite(span);
  if (!spanOk) errors.push('span?');
  const total = layers.reduce((s, l) => s + finiteOr(l.count, 0), 0);
  const spatial = layers.filter(l => SPATIAL_MOTIONS.includes(l.motion)).length;
  const quads = layers.reduce((s, l) =>
    s + finiteOr(l.count, 0) * (l.trail > 0 ? 8 : 1), 0);
  const overlap = spanOk ? layers.reduce((s, l) =>
    s + finiteOr(l.count, 0)
      * Math.pow(2 * finiteOr(l.size, 0) * (l.motion === 'gas' ? 6 : 1), 2), 0)
    / (span * span) : Infinity;
  if (layers.length > FX_LIMITS.layers) errors.push('layers>' + FX_LIMITS.layers);
  if (total > FX_LIMITS.particles) errors.push('particles>' + FX_LIMITS.particles);
  if (spatial > FX_LIMITS.spatialLayers) errors.push('spatial>' + FX_LIMITS.spatialLayers);
  layers.forEach((l, i) => {
    if ((l.keys || []).length > FX_LIMITS.keysPerLayer) errors.push(`layer${i} keys>32`);
    if (!FX_MOTIONS.includes(l.motion)) errors.push(`layer${i} motion?`);
    // 全 FX_LIMITS 数值字段查 (旧式只查 7 项, height/turns/delay
    // 等越界不报; lightning height=5.6 已由上限 6 合法化)
    for (const k of ['count', 'size', 'glow', 'life', 'radius', 'height',
      'turns', 'spread', 'trail', 'gravity', 'offset', 'delay', 'linger'])
      if (!Number.isFinite(l[k]) || l[k] < FX_LIMITS[k][0]
        || l[k] > FX_LIMITS[k][1])
        errors.push(`layer${i} ${k}=${l[k]} out of range`);
    const prog = (l.keys || []).filter(k => k.channel === 'progress');
    for (let j = 1; j < prog.length; j++)
      if (prog[j].value < prog[j - 1].value) errors.push(`layer${i} progress non-monotonic`);
  });
  return { layers: layers.length, total, spatial, quads,
    overlap: +overlap.toFixed(3), ok: errors.length === 0, errors };
}


// ---- Unity VFX 映射补件: 渐变/随龄曲线/curl/软粒子/flipbook/地面反馈 ----
// 原理 (spec §1.10): 特效画面成立靠 over-lifetime 美术曲线而非恒定属性——
// 颜色多段温度梯度 (白热->橙->暗红->烟灰)、尺寸先涨后缩、alpha 快攻慢衰,
// 三者都是归一化年龄 u 的函数, 与 scrub 不变式兼容 (纯函数)。
// ramp stops: [[at,[r,g,b]],...] 按 at 升序; 端点外 hold 不外推。
export function rampEval(stops, u) {
  if (!stops || !stops.length) return [1, 1, 1];
  const t = clamp01(u);
  const clean = c => [0, 1, 2].map(k => finiteOr(c?.[k], 0));
  if (t <= stops[0][0]) return clean(stops[0][1]);
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const [a0, c0] = stops[i - 1], [a1, c1] = stops[i];
      const f = a1 > a0 ? (t - a0) / (a1 - a0) : 1;
      const g = f * f * (3 - 2 * f);
      const a = clean(c0), b = clean(c1);
      return [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * g);
    }
  }
  return clean(stops[stops.length - 1][1]);
}
// 层颜色: 有 ramp 用多段渐变 (u=年龄或 color 通道重映射值), 否则双色 lerp。
export function layerColorAt(layer, u) {
  if (layer.ramp) return rampEval(layer.ramp, u);
  const t = clamp01(u);
  return [0, 1, 2].map(k => layer.colorA[k] + (layer.colorB[k] - layer.colorA[k]) * t);
}
// 随龄曲线 keys: [[at,value],...] smoothstep 插值, 端点 hold。
export function ageCurveEval(keys, u, fallback = 1) {
  if (!keys || !keys.length) return fallback;
  const t = clamp01(u);
  if (t <= keys[0][0]) return finiteOr(keys[0][1], fallback);
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [a0, v0] = keys[i - 1], [a1, v1] = keys[i];
      const f = a1 > a0 ? (t - a0) / (a1 - a0) : 1;
      const a = finiteOr(v0, fallback), b = finiteOr(v1, fallback);
      return a + (b - a) * (f * f * (3 - 2 * f));
    }
  }
  return finiteOr(keys[keys.length - 1][1], fallback);
}
// curl noise: 每分量不依赖自身轴 => 散度恒零 (解析), 两倍频叠加。
// F=[sin(y)+cos(z), sin(z)+cos(x), sin(x)+cos(y)] 的散度逐项为零;
// 第二倍频同构 (轴轮换+相位) 仍无散。湍流不聚团/不抽空, 这是它胜过
// 随机力场的原因 (Unity VFX Noise/curl 的机制本体)。seed 作时间相位。
export function curlNoise3(x, y, z, seed = 0) {
  const a = 1.7, b = 3.9, t = seed;
  return [
    Math.sin(y * a + t) + Math.cos(z * a - t * 0.8)
      + 0.5 * (Math.sin(z * b - t * 1.3) + Math.cos(y * b + t)),
    Math.sin(z * a + t * 0.9) + Math.cos(x * a + t * 0.7)
      + 0.5 * (Math.sin(x * b + t * 1.1) + Math.cos(z * b - t)),
    Math.sin(x * a - t * 0.6) + Math.cos(y * a + t * 1.2)
      + 0.5 * (Math.sin(y * b + t * 0.8) + Math.cos(x * b + t * 1.4)),
  ];
}
// 软粒子深度淡出 (spec §1.5): 场景表面与粒子沿视线距离差 -> alpha 因子。
export const unpackDepthRGBA = rgba =>
  (rgba[0] / 16777216 + rgba[1] / 65536 + rgba[2] / 256 + rgba[3]) * (255 / 256);
export const softFade = (sceneDist, particleDist, range) =>
  range > 0 ? clamp01((sceneDist - particleDist) / range) : 1;
// flipbook 帧选择: u 量化到图集格 (帧中心采样约定, 与侵蚀溶解同族:
// 形状随龄离散演化; 本包程序化侵蚀 sprite 是其无纹理等价物)。
export function flipbookFrame(u, cols, rows) {
  cols = Math.max(1, Math.floor(finiteOr(cols, 1)));
  rows = Math.max(1, Math.floor(finiteOr(rows, 1)));
  const n = Math.max(1, cols * rows);
  const index = Math.min(n - 1, Math.floor(clamp01(u) * n));
  return { index, col: index % cols, row: Math.floor(index / cols) };
}
// 地面反馈状态 (冲击环/焦痕/光晕): t 的纯函数, hold=持续光池呼吸。
export function groundFeedbackState(t, { delay = 0, duration = 1.6, hold = false } = {}) {
  delay = finiteOr(delay, 0);
  duration = Math.max(0.01, finiteOr(duration, 1.6));
  t = finiteOr(t, 0);
  if (t < delay) return { active: false, ringR: 0, ringA: 0, scorchA: 0, glowA: 0 };
  if (hold) {
    const pulse = 0.85 + 0.15 * Math.sin((t - delay) * 2.6);
    return { active: true, ringR: 1, ringA: 0.34 * pulse, scorchA: 0, glowA: 0.92 * pulse };
  }
  const u = clamp01((t - delay) / duration);
  const expand = 1 - Math.pow(1 - Math.min(1, u * 1.7), 3);
  return {
    active: u < 1,
    ringR: 0.12 + 0.88 * expand,
    ringA: fade(u * 40) * fade((1 - u) * 2.4) * (1 - 0.45 * u),
    // 焦痕尾段 (u>0.82) 收至 0: 旧式 u=1 时 scorchA 仍 0.4,
    // active 翻 false 使焦痕一帧硬消失 (构建层 visible=active);
    // u<=0.82 剂量逐位不变, 焦痕仍 outlast 环/光晕
    scorchA: 0.8 * fade(u * 7) * (1 - 0.5 * fade((u - 0.45) * 2))
      * (1 - fade((u - 0.82) / 0.18)),
    glowA: Math.exp(-u * 4.5) * fade(u * 50) * fade((1 - u) * 6),
  };
}

// ---- Three.js 参考实现 (移植边界: 纯核可移植, 本段为 Three 绑定) ----
const FX_VERT = `
attribute vec3 iPos; attribute vec4 iData; attribute vec3 iCol;
attribute vec3 iVel; attribute float iSeed;
uniform float uFootprint; uniform float uStretch;
varying vec2 vUv; varying vec3 vCol; varying float vEnergy;
varying float vMix; varying float vSeed; varying float vViewZ;
void main(){
  vUv = position.xy; vMix = iData.z; vSeed = iSeed;
  float r = iData.x;
  float k2 = 1.0 + (r > 0.0 ? uFootprint / (r * r) : 0.0);
  float rr = r * sqrt(k2);
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  vViewZ = -mv.z;
  vec2 corner;
  if (uStretch > 0.0) { // 速度拉伸 billboard: 长轴对齐屏空间速度
    vec3 vv = (modelViewMatrix * vec4(iVel, 0.0)).xyz;
    float sp = length(vv.xy);
    vec2 dir = sp > 1e-4 ? vv.xy / sp : vec2(1.0, 0.0);
    float len = rr + min(sp * uStretch * 0.5, rr * 7.0);
    corner = dir * position.x * len + vec2(-dir.y, dir.x) * position.y * rr;
  } else {
    float c = cos(iData.w), sn = sin(iData.w);
    corner = mat2(c, -sn, sn, c) * position.xy * rr;
  }
  mv.xy += corner;
  vCol = iCol;
  vEnergy = iData.y / k2;
  gl_Position = projectionMatrix * mv;
}`;
const FX_FRAG = `
precision highp float;
uniform float uShape; uniform float uOpacity; uniform float uAlphaCap;
uniform float uNormal; uniform float uGlowK;
uniform float uSoftRange; uniform sampler2D uDepthTex; uniform float uDetail;
uniform vec2 uResolution; uniform vec2 uNearFar;
varying vec2 vUv; varying vec3 vCol; varying float vEnergy;
varying float vMix; varying float vSeed; varying float vViewZ;
float hash21(vec2 p){ p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x),
             mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.55;
  for (int i = 0; i < 3; i++){ v += a * vnoise(p); p = p * 2.13 + 17.7; a *= 0.5; }
  return v; }
float unpackDepth(vec4 rgba){ // three packDepthToRGBA 逆式: alpha 为最高位
  return dot(rgba, (255.0 / 256.0) / vec4(16777216.0, 65536.0, 256.0, 1.0)); }
void main(){
  vec2 q = vUv;
  vec2 uv = q * 0.5 + 0.5;
  float a;
  float shade = 1.0; // 团块内部明暗 (无此项火焰洗成均匀橙块)
  if (uShape < 0.5) a = smoothstep(1.0, 0.15, length(q));            // spark
  else if (uShape < 1.5) {                                           // star 四芒
    float ang = atan(q.y, q.x);
    float d = length(q) * (0.35 + 0.85 * pow(abs(sin(2.0 * ang)), 1.5));
    a = smoothstep(1.0, 0.15, d);
  }
  else if (uShape < 2.5) {                                           // mist
    float n = fbm(uv * 3.0 + vSeed * 19.0);
    a = smoothstep(1.0, 0.1, length(q) * 0.85 + (n - 0.5) * 0.45);
  }
  else if (uShape < 3.5) a = smoothstep(1.0, 0.15, abs(q.x) * 0.45 + abs(q.y)); // shard
  else if (uShape < 4.5) a = smoothstep(1.0, 0.15, length(q) * 1.4); // dust
  else if (uShape < 5.5) a = smoothstep(1.0, 0.15, length(q * vec2(0.62, 1.0))); // petal
  else if (uShape < 6.5) {                                           // flame 侵蚀溶解
    float n = fbm(uv * (2.4 + 1.7 * uDetail) + vSeed * 23.0 + vec2(0.0, -vMix * 1.6));
    float n2 = fbm(uv * (5.5 + 3.5 * uDetail) - vSeed * 31.0 + vec2(0.0, -vMix * 2.6));
    float d = length(vec2(q.x * (1.1 + 0.85 * max(q.y, 0.0)), q.y * 0.92 + 0.1));
    a = smoothstep(1.0, 0.2, d + (n - 0.5) * (0.55 + 0.55 * uDetail) + vMix * 0.5);
    a *= 0.66 + 0.5 * smoothstep(0.6, 0.0, d);                      // 白热核
    // 内部明暗结构: 亮团块/暗隙交错 (detail=1 旧式 0.42+1.05n 的强化版)
    shade = mix(0.42 + 1.05 * n,
      0.12 + 1.3 * pow(n * 0.72 + n2 * 0.45, 1.35), clamp(uDetail - 0.55, 0.0, 1.0));
  }
  else if (uShape < 7.5) {                                           // smoke 絮状侵蚀
    float n = fbm(uv * (2.2 + 1.4 * uDetail) + vSeed * 29.0 + vMix * 0.8);
    float n2 = fbm(uv * (5.0 + 3.0 * uDetail) + vSeed * 47.0 - vMix * 1.2);
    a = smoothstep(1.0, 0.05, length(q) + (n - 0.5) * (0.5 + 0.45 * uDetail) + vMix * 0.32);
    a = min(1.0, a * (1.25 + 0.55 * n)); // 烟芯 alpha 近 1 才压得住亮背景
    shade = mix(0.55 + 0.8 * n,
      0.22 + 1.25 * pow(n * 0.7 + n2 * 0.48, 1.25), clamp(uDetail - 0.55, 0.0, 1.0));
  }
  else if (uShape < 8.5) a = pow(smoothstep(1.0, 0.0, length(q)), 2.4); // glow
  else if (uShape < 9.5) {                                           // tongue 火舌
    // 泪滴剖面: 根部圆钝、尖端收细上飘; 噪声只向内侵蚀轮廓,
    // 内芯亮带沿中轴 (温度梯度), 尖端随龄撕裂脱离感
    float sway = (vnoise(vec2(vSeed * 31.0, q.y * 1.6 - vMix * 2.2)) - 0.5)
      * 0.55 * smoothstep(-0.2, 1.0, q.y);
    vec2 tq = vec2(q.x - sway, q.y);
    float width = mix(0.78, 0.06, smoothstep(-0.85, 1.0, tq.y));
    float d = length(vec2(tq.x / max(width, 0.05), (tq.y + 0.18) * 0.82));
    float n = fbm(uv * (3.0 + 2.0 * uDetail) + vSeed * 37.0
      + vec2(0.0, -vMix * 2.4));
    float erode = smoothstep(1.05, 0.35, d + (n - 0.5) * (0.5 + 0.4 * uDetail)
      + vMix * 0.42 * smoothstep(0.0, 1.0, tq.y));
    float coreBand = smoothstep(0.55, 0.0, abs(tq.x) / max(width, 0.05))
      * smoothstep(0.75, -0.55, tq.y);
    a = erode;
    shade = 0.38 + 1.15 * coreBand + 0.55 * pow(n, 1.6);
  }
  else if (uShape < 10.5) {                                          // crystal 冰晶
    // 多面切面: 菱形轮廓内 3 个切面明暗分区 + 中脊高光 + 内芯透亮,
    // 非白纸片 (切面对比是实体读数)
    float d = abs(q.x) * 0.52 + abs(q.y) * 0.92
      + 0.1 * abs(q.x * q.y);
    float facet = q.x > 0.12 * q.y ? 1.18 : (q.x < -0.28 * q.y ? 0.52 : 0.82);
    float ridge = smoothstep(0.09, 0.0, abs(q.x - 0.06 * q.y));
    float n = fbm(uv * 4.5 + vSeed * 43.0);
    a = smoothstep(1.0, 0.72, d + (n - 0.5) * 0.1);
    shade = facet * (0.72 + 0.5 * n) + ridge * 0.95
      + 0.5 * smoothstep(0.55, 0.0, length(q));
  }
  else if (uShape < 11.5) {                                          // mote 光尘
    // 圆软点: 小亮核+宽柔晕, 禁方形 (圣光/护盾光点)
    float d = length(q);
    a = pow(smoothstep(1.0, 0.0, d), 1.9) * 0.75
      + smoothstep(0.32, 0.0, d) * 0.85;
    shade = 0.85 + 0.6 * smoothstep(0.4, 0.0, d);
  }
  else if (uShape < 12.5) {                                          // wisp 魂雾
    // 竖向缕: 上下双端侵蚀收细, 边缘多层噪声破口, 无矩形硬切
    float sway = (vnoise(vec2(vSeed * 23.0, q.y * 1.3 - vMix * 1.6)) - 0.5)
      * 0.7 * (0.4 + 0.6 * abs(q.y));
    vec2 wq = vec2(q.x - sway, q.y);
    float width = mix(0.34, 0.92, smoothstep(1.0, -0.35, wq.y))
      * mix(1.0, 0.45, smoothstep(-0.55, -1.0, wq.y));
    float n = fbm(uv * (2.6 + 1.8 * uDetail) + vSeed * 53.0
      + vec2(0.0, -vMix * 1.8));
    float n2 = fbm(uv * (6.0 + 3.0 * uDetail) - vSeed * 61.0
      + vec2(0.0, -vMix * 2.8));
    float d = length(vec2(wq.x / max(width, 0.08), wq.y * 0.78));
    a = smoothstep(1.15, 0.15, d + (n - 0.5) * (0.62 + 0.45 * uDetail)
      + vMix * 0.3);
    a *= 0.55 + 0.65 * smoothstep(0.75, 0.0, d);
    shade = 0.3 + 1.05 * pow(n * 0.68 + n2 * 0.5, 1.3);
  }
  else {                                                             // floc 尘絮
    // 分层团块: 大絮+小絮双尺度侵蚀, 内部明暗, 边缘毛絮非糊片
    float n = fbm(uv * (2.0 + 1.3 * uDetail) + vSeed * 67.0 + vMix * 0.7);
    float n2 = fbm(uv * (5.5 + 3.2 * uDetail) + vSeed * 71.0 - vMix * 1.1);
    float d = length(q * vec2(0.92, 1.05));
    a = smoothstep(1.05, 0.05, d + (n - 0.5) * (0.58 + 0.5 * uDetail)
      + (n2 - 0.5) * 0.3 + vMix * 0.26);
    a = min(1.0, a * (1.15 + 0.6 * n));
    shade = 0.2 + 1.3 * pow(n * 0.66 + n2 * 0.52, 1.35);
  }
  a = min(a * uOpacity, uAlphaCap);
  if (uSoftRange > 0.0) { // 软粒子: 与场景表面交界深度淡出 (spec §1.5)
    float packed = unpackDepth(texture2D(uDepthTex, gl_FragCoord.xy / uResolution));
    float viewZ = (uNearFar.x * uNearFar.y)
      / ((uNearFar.y - uNearFar.x) * packed - uNearFar.y);
    a *= clamp((-viewZ - vViewZ) / uSoftRange, 0.0, 1.0);
  }
  if (a * vEnergy < 0.003) discard;
  // alpha 语义: additive 能量即 alpha; normal 混合 alpha 只随年龄包络
  // (vEnergy/uGlowK 还原), 不随亮度缩放——否则烟永远半透压不住亮背景
  float alphaF = uNormal > 0.5 ? clamp(vEnergy / max(uGlowK * 0.775, 0.001), 0.0, 1.0)
    : clamp(vEnergy, 0.0, 1.0);
  gl_FragColor = vec4(vCol * shade * vEnergy * a, a * alphaF);
}`;
const RIBBON_VERT = `
attribute vec2 aUv; attribute vec4 aData; attribute vec3 aCol;
uniform float uTrailFade;
varying vec2 vUv; varying vec3 vCol; varying float vEnergy;
void main(){
  vUv = aUv;
  vCol = aCol;
  vEnergy = aData.y * (1.0 - aUv.y * uTrailFade);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const RIBBON_FRAG = `
precision highp float;
uniform float uStreak;
varying vec2 vUv; varying vec3 vCol; varying float vEnergy;
void main(){
  // 芯-晕两段剖面: 窄白芯 (能量>1 时靠 bloom 溢) + 宽柔边, 非均匀细线
  float core = smoothstep(0.42, 0.0, abs(vUv.x));
  float halo = smoothstep(1.0, 0.1, abs(vUv.x));
  // 沿长能量条纹: uStreak=1 旧 (bolt 节点亮斑); 烟花/飞弹设低值
  // 得连续光带 (虚线段是条纹调制过深, expand2)
  float streak = 1.0 + uStreak * (-0.2 + 0.34 * sin(vUv.y * 52.0 + vCol.r * 17.0)
    + 0.14 * sin(vUv.y * 131.0));
  float a = (halo * 0.55 + core * 0.85) * streak;
  if (a * vEnergy < 0.003) discard;
  gl_FragColor = vec4(vCol * vEnergy * a, a * clamp(vEnergy, 0.0, 1.0));
}`;
function fxMaterial(THREE, layer, ribbon) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: ribbon ? RIBBON_VERT : FX_VERT,
    fragmentShader: ribbon ? RIBBON_FRAG : FX_FRAG,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: layer.blending === 'additive'
      ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      uColorA: { value: new THREE.Vector3(...layer.colorA) },
      uColorB: { value: new THREE.Vector3(...layer.colorB) },
      uShape: { value: Math.max(0, FX_SHAPES.indexOf(layer.shape)) },
      uOpacity: { value: layer.opacity ?? 1 },
      uNormal: { value: layer.blending === 'additive' ? 0 : 1 },
      uGlowK: { value: layer.glow || 1 },
      // 烟雾累积 alpha 上限 (spec §1.4): 按预期重叠数反解单粒子 cap,
      // 防 A=1-(1-a)^N 饱和成实心气球; 非气体层 cap=1 不钳。
      uAlphaCap: { value: layer.motion === 'gas'
        ? 1 - Math.pow(1 - 0.85, 1 / Math.max(4, Math.min(60,
            layer.count * Math.pow(layer.size * 7, 2)
            / (Math.PI * Math.pow(Math.max(layer.radius, 0.2) * 1.3, 2)))))
        : 1 },
      uFootprint: { value: 0 }, uDetail: { value: layer.detail ?? 1 },
      uStretch: { value: layer.stretch || 0 },
      uStreak: { value: layer.streak ?? 1 },
      uTrailFade: { value: layer.trailFade ?? 0.85 },
      uSoftRange: { value: 0 }, uDepthTex: { value: null },
      uResolution: { value: new THREE.Vector2(960, 600) },
      uNearFar: { value: new THREE.Vector2(0.1, 100) },
    },
  });
  return mat;
}

// 单层: 返回 {object3d, update(time, camera), layer, audit}
// time 为效果全局秒; 层内 local = time - absDelay (resolveTimeline 后)。
export function makeFxLayer(THREE, layer, { seed = 1, lod = 0 } = {}) {
  const ribbon = layer.trail > 0 || layer.motion === 'bolt';
  const mat = fxMaterial(THREE, layer, ribbon);
  let object3d, posAttr, dataAttr, uvAttr = null, colAttr, velAttr = null, seedAttr = null;
  const segments = Math.max(2, Math.min(48, Math.round(layer.segments || 8)));
  if (ribbon) {
    const geo = new THREE.BufferGeometry();
    const verts = layer.count * segments * 4;
    posAttr = new THREE.BufferAttribute(new Float32Array(verts * 3), 3);
    uvAttr = new THREE.BufferAttribute(new Float32Array(verts * 2), 2);
    dataAttr = new THREE.BufferAttribute(new Float32Array(verts * 4), 4);
    colAttr = new THREE.BufferAttribute(new Float32Array(verts * 3), 3);
    const idx = new Uint32Array(layer.count * segments * 6);
    for (let i = 0; i < layer.count * segments; i++)
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('aUv', uvAttr);
    geo.setAttribute('aData', dataAttr);
    geo.setAttribute('aCol', colAttr);
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    object3d = new THREE.Mesh(geo, mat);
  } else {
    const base = new THREE.PlaneGeometry(2, 2);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.getAttribute('position'));
    posAttr = new THREE.InstancedBufferAttribute(new Float32Array(layer.count * 3), 3);
    dataAttr = new THREE.InstancedBufferAttribute(new Float32Array(layer.count * 4), 4);
    colAttr = new THREE.InstancedBufferAttribute(new Float32Array(layer.count * 3), 3);
    velAttr = new THREE.InstancedBufferAttribute(new Float32Array(layer.count * 3), 3);
    seedAttr = new THREE.InstancedBufferAttribute(new Float32Array(layer.count), 1);
    for (let i = 0; i < layer.count; i++)
      seedAttr.setX(i, hash01(seed, i, 41));
    posAttr.setUsage(THREE.DynamicDrawUsage);
    dataAttr.setUsage(THREE.DynamicDrawUsage);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    velAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', posAttr);
    geo.setAttribute('iData', dataAttr);
    geo.setAttribute('iCol', colAttr);
    geo.setAttribute('iVel', velAttr);
    geo.setAttribute('iSeed', seedAttr);
    geo.instanceCount = layer.count;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    object3d = new THREE.Mesh(geo, mat);
  }
  object3d.frustumCulled = false;
  object3d.userData.noDepth = true;
  const gas = layer.motion === 'gas' ? createGas(layer, seed) : null;
  const seeds = Array.from({ length: layer.count }, (_, i) => particleSeed(seed, i));

  function update(time, camera) {
    const local = time - (layer.absDelay ?? layer.delay ?? 0);
    const clockRaw = local / layer.life;
    const continuous = CONTINUOUS_MOTIONS.includes(layer.motion);
    const cycle = continuous && clockRaw > 0 ? Math.floor(clockRaw) : 0;
    const clock = continuous ? clockRaw - cycle : clamp01(clockRaw);
    const curves = layerCurves(layer, clamp01(clock));
    let effClock = clock;
    if (curves.progress >= 0 && clockRaw < cycle + 1)
      effClock = cycle + curves.progress;
    const alive = local >= 0 && (continuous
      || local < layer.life + (layer.linger || 0));
    object3d.visible = alive;
    if (!alive) return { alive: false, clock };
    const travel = travelOffset(layer, Math.max(0, local));
    const glowK = layer.glow * curves.glow;
    const sizeK = curves.scale;
    const right = camera ? new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).toArray() : [1, 0, 0];
    const up = camera ? new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).toArray() : [0, 1, 0];
    const eye = [right[1] * up[2] - right[2] * up[1],
      right[2] * up[0] - right[0] * up[2], right[0] * up[1] - right[1] * up[0]];
    const mixOf = u => curves.colorMix >= 0 ? curves.colorMix : u;

    if (gas) {
      const t01 = Math.min(1 + (layer.linger || 0) / layer.life, Math.max(0, clockRaw));
      seekGas(gas, Math.min(1, t01));
      const depths = new Float32Array(layer.count);
      const items = [];
      for (let i = 0; i < layer.count; i++) {
        const age = t01 - gas.born[i];
        const on = age > 0;
        const w = (0.3 + 0.82 * Math.max(0, age)) * layer.size * 6
          * (0.8 + 0.5 * hash01(seed, i, 17));
        const heat = clamp01(curves.heat * gas.temp[i]);
        const decay = fade(age * 55) * fade((1 - Math.min(1, t01)) * 5 + 0.2);
        const energy = on ? glowK * decay * 0.5 / (0.55 + Math.pow(w / (layer.size * 6), 2))
          * ageCurveEval(layer.alphaCurve, t01) : 0;
        const pos = [gas.pos[i * 3] * layer.radius + travel[0],
          gas.pos[i * 3 + 1] * layer.radius + layer.offset + travel[1],
          gas.pos[i * 3 + 2] * layer.radius + travel[2]];
        depths[i] = -(pos[0] * eye[0] + pos[1] * eye[1] + pos[2] * eye[2]);
        items.push({ pos, size: w * sizeK * ageCurveEval(layer.sizeCurve, t01),
          energy, mix: 1 - heat,
          rot: hash01(seed, i, 18) * TAU + (layer.spin || 0) * t01 * layer.life,
          col: layerColorAt(layer, 1 - heat), vel: [0, 0, 0], src: i });
      }
      const order = layer.blending === 'additive'
        ? items.map((_, i) => i) : bucketSortOrder(depths);
      order.forEach((src, dst) => {
        const it = items[src];
        posAttr.setXYZ(dst, ...it.pos);
        dataAttr.setXYZW(dst, it.size, it.energy, it.mix, it.rot);
        colAttr.setXYZ(dst, ...it.col);
        velAttr.setXYZ(dst, ...it.vel);
        seedAttr.setX(dst, hash01(seed, it.src, 41));
      });
    } else if (ribbon) {
      for (let i = 0; i < layer.count; i++) {
        const p = seeds[i];
        const w = lodWeight(layer.motion, layer.count, i, lod);
        let points, energy, mix;
        if (layer.motion === 'bolt') {
          points = Array.from({ length: segments + 1 },
            (_, j) => boltPoint(layer, p, j / segments));
          energy = glowK * boltEnvelope(clamp01(clockRaw)) * w;
          mix = mixOf(clock);
        } else {
          const age = particleAge(layer, p, effClock * layer.life);
          const trail01 = Math.min(layer.trail / layer.life, age);
          if (layer.forces) {
            points = traceWithForces(layer, p, age, trail01, layer.forces, segments);
          } else {
            points = Array.from({ length: segments + 1 }, (_, j) => {
              const u = Math.max(0, age - trail01 * j / segments);
              let q = pathPosition(layer, p, u);
              if (layer.shape === 'petal') {
                const s = petalSlip(u, p, layer.size, layer.spread);
                q = [q[0] + s[0], q[1] + s[1], q[2] + s[2]];
              }
              return q;
            });
          }
          energy = glowK * ageEnvelope(layer, age) * (0.35 + 0.85 * p.bright) * w;
          mix = mixOf(age);
        }
        points = points.map(q => [q[0] + travel[0], q[1] + travel[1], q[2] + travel[2]]);
        const width = layer.size * sizeK * (0.55 + 0.75 * p.bright)
          * ageCurveEval(layer.sizeCurve, mix);
        const col = layerColorAt(layer, mix);
        const e2 = energy * ageCurveEval(layer.alphaCurve, mix);
        const geo = ribbonGeometry(points, width, eye, right,
          layer.taper ?? 0.68,
          layer.motion === 'bolt'
            ? u => {
                const base = (0.5 + 0.85 * Math.sin(Math.PI * Math.min(1, u * 1.12)))
                  * (1 + 0.16 * Math.sin(u * 44 + p.phase * 19));
                if (!layer.jag) return base;
                // final 粗细层级: 节点哈希宽度跳变 (折角处粗/段中细),
                // 分叉另随 u 衰减收尾 (空间衰减, 非等粗涂鸦线)
                const n = Math.floor(u * 9);
                const s = Math.sin((n + 3) * 127.1) * 43758.5453;
                const nodeW = 0.55 + 0.85 * (s - Math.floor(s));
                const taperK = layer.spread > 0.55
                  ? Math.pow(1 - u, 0.65) : 1;
                return base * nodeW * taperK;
              }
            : (layer.headTaper > 0
              ? u => (1 - (layer.taper ?? 0.68) * u)
                  * Math.sqrt(Math.min(1, u / layer.headTaper + 0.04))
              : null));
        posAttr.array.set(geo.positions, i * segments * 4 * 3);
        uvAttr.array.set(geo.uvs, i * segments * 4 * 2);
        for (let v = 0; v < segments * 4; v++) {
          dataAttr.setXYZW(i * segments * 4 + v, width, e2, mix, 0);
          colAttr.setXYZ(i * segments * 4 + v, ...col);
        }
      }
    } else {
      const depths = new Float32Array(layer.count);
      const items = [];
      for (let i = 0; i < layer.count; i++) {
        const p = seeds[i];
        const w = lodWeight(layer.motion, layer.count, i, lod);
        let pos, size, energy, mix, rot = p.phase * TAU, vel = [0, 0, 0], ageU = 0;
        if (layer.motion === 'debris') {
          const d = debrisState(layer, p, clamp01(clockRaw));
          pos = d.pos; size = d.size * sizeK * 3; rot = d.turn; ageU = d.age;
          energy = glowK * fade(d.age * 37) * w; mix = mixOf(d.age);
          const d2 = debrisState(layer, p, clamp01(clockRaw + 0.01));
          vel = d2.pos.map((q, k) => (q - pos[k]) / (0.01 * layer.life));
        } else {
          const age = particleAge(layer, p, effClock * layer.life);
          if (layer.forces) {
            pos = traceWithForces(layer, p, age, 0, layer.forces, 1)[0];
          } else {
            pos = pathPosition(layer, p, age);
            if (layer.shape === 'petal') {
              const s = petalSlip(age, p, layer.size, layer.spread);
              pos = [pos[0] + s[0], pos[1] + s[1], pos[2] + s[2]];
              const axes = petalAxes(age, p, 1);
              rot = Math.atan2(axes.along[1], Math.hypot(axes.along[0], axes.along[2]));
            }
          }
          ageU = age;
          size = layer.size * sizeK * (0.55 + 0.75 * p.bright)
            * (0.65 + 0.35 * ageEnvelope(layer, age));
          energy = glowK * ageEnvelope(layer, age) * (0.35 + 0.85 * p.bright) * w;
          mix = mixOf(age);
          if (layer.stretch > 0) { // 解析速度有限差分 (力场偏离近似, 方向够用)
            const e = 0.012;
            const pa = pathPosition(layer, p, clamp01(age - e));
            const pb = pathPosition(layer, p, clamp01(age + e));
            vel = pb.map((q, k) => (q - pa[k]) / (2 * e * layer.life));
          }
          rot += (layer.spin || 0) * age * layer.life
            * (0.6 + 0.8 * p.bright) * (p.noise >= 0 ? 1 : -1);
        }
        size *= ageCurveEval(layer.sizeCurve, ageU);
        energy *= ageCurveEval(layer.alphaCurve, ageU);
        pos = [pos[0] + travel[0], pos[1] + travel[1], pos[2] + travel[2]];
        depths[i] = -(pos[0] * eye[0] + pos[1] * eye[1] + pos[2] * eye[2]);
        items.push({ pos, size, energy, mix, rot, vel,
          col: layerColorAt(layer, mix), src: i });
      }
      const order = layer.blending === 'additive'
        ? items.map((_, i) => i) : bucketSortOrder(depths);
      order.forEach((src, dst) => {
        const it = items[src];
        posAttr.setXYZ(dst, ...it.pos);
        dataAttr.setXYZW(dst, it.size, it.energy, it.mix, it.rot);
        colAttr.setXYZ(dst, ...it.col);
        velAttr.setXYZ(dst, ...it.vel);
        seedAttr.setX(dst, hash01(seed, it.src, 41));
      });
    }
    posAttr.needsUpdate = true;
    dataAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    if (velAttr) velAttr.needsUpdate = true;
    if (seedAttr) seedAttr.needsUpdate = true;
    if (uvAttr) uvAttr.needsUpdate = true;
    return { alive: true, clock, curves };
  }
  return { object3d, update, layer, material: mat,
    setFootprint(fp) { mat.uniforms.uFootprint.value = fp; },
    // 软粒子接法: 调用方每帧先渲深度预通道 (RGBADepthPacking, 隐藏
    // userData.noDepth), 再把纹理喂进来; range 世界单位 (spec §1.5)。
    setSoftDepth(tex, { near = 0.1, far = 100, width = 960, height = 600,
      range = layer.softRange || 0 } = {}) {
      if (!mat.uniforms.uDepthTex) return;
      mat.uniforms.uDepthTex.value = tex;
      mat.uniforms.uSoftRange.value = tex ? range : 0;
      mat.uniforms.uNearFar.value.set(near, far);
      mat.uniforms.uResolution.value.set(width, height);
    } };
}

// 整效果: resolveTimeline + 预算审计 + 逐层 update; renderOrder 按层序
// (层间定序, 层内 additive 免排 / normal 桶排)。
export function makeFxEffect(THREE, layers, { seed = 1, lod = 0 } = {}) {
  const resolved = resolveTimeline(layers.map(l => fxLayer(l)));
  const audit = fxBudgetAudit(resolved);
  const group = new THREE.Group();
  const parts = resolved.map((l, i) => {
    const part = makeFxLayer(THREE, l, { seed: seed + i * 1000003, lod });
    part.object3d.renderOrder = 10 + i;
    group.add(part.object3d);
    return part;
  });
  const duration = Math.max(...resolved.map(l =>
    (l.absDelay ?? 0) + finiteOr(l.life, 0) + finiteOr(l.linger, 0)), 0);
  return {
    group, parts, layers: resolved, audit, duration,
    update(time, camera) { for (const p of parts) p.update(time, camera); },
    setSoftDepth(tex, opt) { for (const p of parts) p.setSoftDepth(tex, opt); },
    setFootprint(fp) { for (const p of parts) p.setFootprint(fp); },
  };
}

// ---- 质量指标 (显示域像素, 查空帧/白爆/裁切) ----
// coverage: 与背景对比度>=14 的像素占比 (暗遮挡也计);
// white: min 通道>=235 占覆盖比 (白爆); edgeEnergy: 2% 边框
// 能量占比 (主体被裁切)。阈值 tuned 起始: white>0.16 警告,
// edgeEnergy>0.018 警告。pixels 为 RGBA Uint8 数组。
export function fxQualityMetrics(pixels, width, height, bg = [17, 19, 23]) {
  width = Math.max(0, Math.floor(finiteOr(width, 0)));
  height = Math.max(0, Math.floor(finiteOr(height, 0)));
  if (!pixels || width === 0 || height === 0)
    return { coverage: 0, white: 0, edgeEnergy: 0, warnings: ['empty'] };
  let covered = 0, white = 0, energy = 0, edgeEnergy = 0;
  const bx = Math.max(1, Math.floor(width * 0.02));
  const by = Math.max(1, Math.floor(height * 0.02));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    const contrast = Math.max(Math.abs(pixels[i] - bg[0]),
      Math.abs(pixels[i + 1] - bg[1]), Math.abs(pixels[i + 2] - bg[2]));
    if (contrast < 14) continue;
    covered++;
    if (Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) >= 235) white++;
    const e = contrast * contrast;
    energy += e;
    if (x < bx || x >= width - bx || y < by || y >= height - by) edgeEnergy += e;
  }
  const n = width * height;
  return {
    coverage: +(covered / n).toFixed(4),
    white: covered ? +(white / covered).toFixed(4) : 0,
    edgeEnergy: energy ? +(edgeEnergy / energy).toFixed(4) : 0,
    warnings: [
      ...(covered / n < 0.002 ? ['empty'] : []),
      ...(covered && white / covered > 0.16 ? ['white-blowout'] : []),
      ...(energy && edgeEnergy / energy > 0.018 ? ['edge-crop'] : []),
    ],
  };
}
// 性能档位起始预算 (tuned): 粒子/quad/全屏等效覆盖 screens。
// 减粒子后 glow 按 sqrt(旧/新) 补偿保总光量, 上限 1.45 倍且不超 glow 上限;
// 形态层 (gas/debris/bolt) 不补偿 (减数改变形体而非密度)。
export const FX_PERF_TIERS = {
  mobile: { particles: 1200, quads: 6000, screens: 2 },
  balanced: { particles: 3000, quads: 14000, screens: 4 },
  desktop: { particles: 6000, quads: 28000, screens: 8 },
};
export function glowCompensation(oldCount, newCount, motion) {
  oldCount = Math.max(0, finiteOr(oldCount, 0));
  newCount = Math.max(0, finiteOr(newCount, 0));
  if (['gas', 'debris', 'bolt'].includes(motion) || newCount >= oldCount) return 1;
  return Math.min(1.45, Math.sqrt(oldCount / Math.max(1, newCount)));
}
// 气体不透明度 count/尺寸双归一 (防累积过曝, 与 §1.4 cap 并用取小):
// opacity ∝ sqrt(1000/count) / (0.55 + w^2), w 为归一化宽度。
export const gasOpacityNorm = (count, w) =>
  Math.sqrt(1000 / Math.max(1, finiteOr(count, 1000)))
  / (0.55 + finiteOr(w, 0) ** 2);


// 地面反馈件 (Unity VFX decal/ground 层等价物): 冲击环+焦痕+光晕三平面,
// 状态由 groundFeedbackState(t) 纯函数驱动, scrub 一致。hold=true 为持续
// 光池 (传送门/治愈光圈)。焦痕 normal 混合压暗, 环/光 additive。
const GROUND_FRAG = `
precision highp float;
uniform float uMode; uniform float uAlpha; uniform vec3 uColor; uniform float uSeed;
varying vec2 vUv;
float hash21(vec2 p){ p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x),
             mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y); }
void main(){
  vec2 q = vUv * 2.0 - 1.0;
  float r = length(q);
  float a;
  if (uMode < 0.5) {          // 冲击环: 窄带 + 噪声毛边
    float n = vnoise(vec2(atan(q.y, q.x) * 4.0, r * 3.0) + uSeed);
    a = smoothstep(0.075, 0.0, abs(r - 0.94 + (n - 0.5) * 0.05));
  } else if (uMode < 1.5) {   // 焦痕: 中心实、边缘侵蚀
    float n = vnoise(vUv * 7.0 + uSeed) * 0.6 + vnoise(vUv * 15.0) * 0.4;
    a = smoothstep(1.0, 0.25, r + (n - 0.5) * 0.55);
  } else if (uMode < 2.5) {   // 光晕池: 柔径向
    a = pow(smoothstep(1.0, 0.0, r), 1.35) * 0.72
      + smoothstep(0.045, 0.0, abs(r - 0.72)) * 0.2;
  } else if (uMode < 3.5) {   // 裂纹辉光: 放射锯齿裂线, 向外衰减分叉感
    float ang = atan(q.y, q.x);
    float wob = vnoise(vec2(ang * 3.0, r * 2.2) + uSeed) - 0.5;
    float spokes = pow(abs(sin(ang * 7.0 + wob * 5.2 + uSeed)), 24.0);
    float spokes2 = pow(abs(sin(ang * 13.0 - wob * 7.0)), 40.0) * 0.6;
    float branch = smoothstep(0.62, 0.95, vnoise(q * 5.0 + uSeed));
    a = (spokes + spokes2) * smoothstep(1.0, 0.08, r)
      * (0.35 + 0.65 * branch) + pow(smoothstep(0.3, 0.0, r), 2.0) * 0.8;
  } else {                    // 符文环: 双环+刻度+内三角纹 (治愈/传送门锚点)
    float ang = atan(q.y, q.x);
    float ring1 = smoothstep(0.028, 0.0, abs(r - 0.92));
    float ring2 = smoothstep(0.02, 0.0, abs(r - 0.74));
    float ticks = smoothstep(0.82, 0.97, sin(ang * 24.0))
      * smoothstep(0.1, 0.02, abs(r - 0.83));
    float tri = smoothstep(0.03, 0.0, abs(r - 0.58
      - 0.1 * cos(ang * 3.0 + uSeed)));
    a = ring1 + ring2 * 0.8 + ticks * 0.9 + tri * 0.45;
  }
  a *= uAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor * a, a);
}`;
const GROUND_VERT = `
varying vec2 vUv;
void main(){ vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export function makeGroundFeedback(THREE, {
  radius = 2, color = [1, 0.6, 0.2], scorchColor = [0.02, 0.015, 0.01],
  ring = 1, scorch = 0.7, glow = 0.8, cracks = 0, rune = 0,
  delay = 0, duration = 1.6,
  hold = false, y = 0.02, seed = 1,
} = {}) {
  radius = Math.max(0, finiteOr(radius, 2));
  ring = Math.max(0, finiteOr(ring, 1));
  scorch = Math.max(0, finiteOr(scorch, 0.7));
  glow = Math.max(0, finiteOr(glow, 0.8));
  cracks = Math.max(0, finiteOr(cracks, 0));
  rune = Math.max(0, finiteOr(rune, 0));
  y = finiteOr(y, 0.02); seed = finiteOr(seed, 1);
  const group = new THREE.Group();
  const mk = (mode, col, additive, yy, order) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG,
      transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor,
      blendDst: additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
      uniforms: { uMode: { value: mode }, uAlpha: { value: 0 },
        uColor: { value: new THREE.Vector3(...col) },
        uSeed: { value: seed * 7.31 } },
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = yy;
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    mesh.userData.noDepth = true;
    group.add(mesh);
    return mesh;
  };
  const scorchMesh = mk(1, scorchColor, false, y, 4);
  const glowMesh = mk(2, color, true, y + 0.012, 5);
  const ringMesh = mk(0, color, true, y + 0.024, 6);
  const crackMesh = cracks > 0 ? mk(3, color, true, y + 0.018, 6) : null;
  const runeMesh = rune > 0 ? mk(4, color, true, y + 0.03, 6) : null;
  scorchMesh.scale.setScalar(radius * 0.85);
  glowMesh.scale.setScalar(radius);
  if (crackMesh) crackMesh.scale.setScalar(radius * 0.92);
  if (runeMesh) runeMesh.scale.setScalar(radius * 0.88);
  return {
    group,
    update(t) {
      const st = groundFeedbackState(t, { delay, duration, hold });
      group.visible = st.active;
      ringMesh.scale.setScalar(Math.max(0.001, radius * st.ringR));
      ringMesh.material.uniforms.uAlpha.value = st.ringA * ring;
      scorchMesh.material.uniforms.uAlpha.value = st.scorchA * scorch;
      glowMesh.material.uniforms.uAlpha.value = st.glowA * glow;
      // 裂纹随焦痕同衰减 (落点能量残留); 符文环 hold 呼吸/事件随环
      if (crackMesh) crackMesh.material.uniforms.uAlpha.value
        = Math.max(st.scorchA, st.glowA * 1.4) * cracks;
      if (runeMesh) runeMesh.material.uniforms.uAlpha.value
        = (hold ? 0.55 + 0.45 * st.glowA : st.ringA) * rune;
      return st;
    },
  };
}
