// detail/linear-casting @bound PARTIAL
// 线性施法 (skillshot) 纯核: 瞄准解算/状态机、米制 SDF 指示器读数、
// travelling front 解析时钟、无量纲记录、snap 过冲、beam 三层权重、
// filament 折线噪声、角色 strip 分区、灯池/冷却/分数发射器预算契约、
// live 参数原地合并 (带原型污染防护)。
// 2026-12-22 吸收 achrefelouafi/LinearAbiltyCastingThreeJS
// (MIT, Copyright (c) 2026 mohamedachrefelouafi, commit 97f1de1)
// 的机制思想后原创实现: 只读未运行其代码, 未复制代码/资产/文案;
// 其 FBX/HDR/贴图资产不在 MIT 内, 不吸收。规格
// spec/linear-casting-mechanisms.md。
// 与源项目两处刻意不同: (1) 状态是 t 的纯函数可 scrub (源为 dt
// 积分+Math.random, 不可复现); (2) 读数诚实: zone 外唇=真半径,
// snap 过冲纯视觉且判定半径不变 (源 boundaryBias 使外唇越界)。
// 参数卫生: 域外/非有限抛错明错, 不静默钳制 (包内契约)。

const fin = (v, name) => {
  if (typeof v !== 'number' || !Number.isFinite(v))
    throw new RangeError(`linear-casting: ${name} must be finite, got ${v}`);
  return v;
};
const nonNeg = (v, name) => {
  fin(v, name);
  if (v < 0) throw new RangeError(`linear-casting: ${name} must be >= 0, got ${v}`);
  return v;
};
const clamp01 = v => Math.min(1, Math.max(0, v));
export const easeOutCubic = u => 1 - (1 - clamp01(u)) ** 3;
export const easeOutQuad = u => 1 - (1 - clamp01(u)) ** 2;

// 确定性哈希 (种子流, 替代源项目 Math.random): 同 seed 同骰子。
export function castHash01(seed, index, salt = 0) {
  let h = (seed | 0) ^ Math.imul(index | 0, 0x9e3779b1) ^ Math.imul(salt | 0, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// ---------- 瞄准解算 ----------
// origin/hit 为地面平面点 {x,z} (高度由宿主地形回调另给, 本核只解
// 平面几何)。shape: 'line'|'zone' 共用同一解算与 cast 契约, zone
// 落点 = origin+direction*distance, 形态差异只在绘制件。
// valid=false 带 rejectReason 枚举 (非颜色单编码的依据);
// 超射程不 invalid, distance 钳到 range (箭头顶到最远, MOBA 惯例);
// minRange>range 是配置错误, 抛错不静默反转 clamp (源项目失败模式)。
export function aimResolve(origin, hit, { range, minRange = 0, shape = 'line', zoneRadius = 0, lastYaw = 0 } = {}) {
  fin(origin?.x, 'origin.x'); fin(origin?.z, 'origin.z');
  fin(range, 'range'); nonNeg(minRange, 'minRange');
  if (range <= 0) throw new RangeError('linear-casting: range must be > 0');
  if (minRange > range)
    throw new RangeError(`linear-casting: minRange ${minRange} > range ${range}`);
  if (shape !== 'line' && shape !== 'zone')
    throw new RangeError(`linear-casting: unknown shape ${shape}`);
  if (shape === 'zone') { fin(zoneRadius, 'zoneRadius'); if (zoneRadius <= 0) throw new RangeError('linear-casting: zoneRadius must be > 0 for zone'); }
  // hit 为 null = 射线打不到地面 (指向地平线以上): 保留上次朝向, invalid。
  if (hit == null)
    return { shape, valid: false, rejectReason: 'no-ground', yaw: lastYaw,
      direction: { x: Math.sin(lastYaw), z: Math.cos(lastYaw) },
      distance: minRange, rawDistance: 0,
      target: { x: origin.x + Math.sin(lastYaw) * minRange, z: origin.z + Math.cos(lastYaw) * minRange },
      zoneRadius: shape === 'zone' ? zoneRadius : 0, range };
  fin(hit.x, 'hit.x'); fin(hit.z, 'hit.z');
  const dx = hit.x - origin.x, dz = hit.z - origin.z;
  const raw = Math.hypot(dx, dz);
  if (raw < 1e-3) // 与施法者重合: 方向无定义, 保留上次 yaw
    return { shape, valid: false, rejectReason: 'too-close', yaw: lastYaw,
      direction: { x: Math.sin(lastYaw), z: Math.cos(lastYaw) },
      distance: minRange, rawDistance: raw,
      target: { x: origin.x + Math.sin(lastYaw) * minRange, z: origin.z + Math.cos(lastYaw) * minRange },
      zoneRadius: shape === 'zone' ? zoneRadius : 0, range };
  const direction = { x: dx / raw, z: dz / raw };
  const yaw = Math.atan2(direction.x, direction.z); // +Z 朝向约定
  const distance = Math.min(range, Math.max(minRange, raw));
  const valid = raw >= minRange;
  return { shape, valid, rejectReason: valid ? null : 'too-close', yaw, direction,
    distance, rawDistance: raw,
    target: { x: origin.x + direction.x * distance, z: origin.z + direction.z * distance },
    zoneRadius: shape === 'zone' ? zoneRadius : 0, range };
}

// 瞄准状态机纯 reducer: idle->armed->(cast|reject 保持 armed|cancel)。
// reveal 是 armT 的纯函数 (真实时间口径由调用方喂, 暂停时仍动画
// 是宿主选择喂 real dt 还是 sim dt, 本核不焊死)。
export function aimReveal(armT, { revealTime = 0.18 } = {}) {
  fin(armT, 'armT'); fin(revealTime, 'revealTime');
  if (revealTime <= 0) throw new RangeError('linear-casting: revealTime must be > 0');
  return clamp01(armT / revealTime);
}
export function aimTransition(state, event, aim = null) {
  if (state !== 'idle' && state !== 'armed')
    throw new RangeError(`linear-casting: unknown aim state ${state}`);
  switch (event) {
    case 'arm': return state === 'idle' ? { state: 'armed', emit: 'arm' } : { state, emit: null };
    case 'cancel': return state === 'armed' ? { state: 'idle', emit: 'cancel' } : { state, emit: null };
    case 'confirm': {
      if (state !== 'armed') return { state, emit: null };
      if (!aim || !aim.valid) return { state: 'armed', emit: 'reject', rejectReason: aim?.rejectReason ?? 'no-ground' };
      // cast 载荷是拷贝不是活引用 (源项目失败模式: 下一帧改已发事件)
      return { state: 'idle', emit: 'cast',
        cast: { direction: { ...aim.direction }, distance: aim.distance,
          target: { ...aim.target }, shape: aim.shape, zoneRadius: aim.zoneRadius } };
    }
    default: throw new RangeError(`linear-casting: unknown aim event ${event}`);
  }
}

// ---------- 米制 SDF 指示器读数 ----------
// 坐标: x=横向偏移 (米), y=沿瞄准线距离 (米, 施法者为 0)。
// shaftWidth/headWidth 为全宽 (源项目是半宽易误读, 本核改全宽口径)。
function sdBox(px, py, hx, hy) {
  const dx = Math.abs(px) - hx, dy = Math.abs(py) - hy;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
}
// 箭头轮廓 SDF: 箭杆 box ∪ 箭头三角 (半平面交的保守近似, 尖端
// 圆角由 round 膨胀给出; 精确三角 SDF 在 shader 件里, 本核给
// 读数/命中口径, 两者符号一致、量级一致)。
export function arrowSDF(x, y, { length, shaftWidth = 0.42, headLength = 0.9, headWidth = 1.1, startOffset = 0.35, round = 0.04 } = {}) {
  fin(x, 'x'); fin(y, 'y'); fin(length, 'length');
  if (length <= 0) throw new RangeError('linear-casting: length must be > 0');
  nonNeg(shaftWidth, 'shaftWidth'); nonNeg(headLength, 'headLength');
  nonNeg(headWidth, 'headWidth'); nonNeg(startOffset, 'startOffset'); nonNeg(round, 'round');
  const headLen = Math.min(headLength, Math.max(0, length - startOffset));
  const shaftEnd = length - headLen;
  const shaft = shaftEnd > startOffset
    ? sdBox(x, y - (startOffset + shaftEnd) / 2, shaftWidth / 2, (shaftEnd - startOffset) / 2)
    : Infinity;
  // 三角: 底边在 shaftEnd, 尖端在 length; 两斜边半平面 + 底边
  let tri = Infinity;
  if (headLen > 0) {
    const hw = headWidth / 2;
    const edgeLen = Math.hypot(hw, headLen);
    const dSide = (Math.abs(x) * headLen + (y - shaftEnd) * hw - hw * headLen) / edgeLen;
    const dBase = shaftEnd - y;
    const dTip = y - length;
    tri = Math.max(dSide, dBase, dTip);
    // 尖端/底角外侧用点距修正, 保证符号与量级可用
    if (tri > 0) {
      const cx = Math.min(Math.abs(x), hw * clamp01((length - y) / headLen));
      const cy = Math.min(Math.max(y, shaftEnd), length);
      tri = Math.hypot(Math.abs(x) - cx, y - cy) || tri;
    }
  }
  return Math.min(shaft, tri) - round;
}
// zone 边界带读数: 外唇 = 真半径 (诚实口径), 带向内生长;
// liner = 内唇 (玩家对内唇读数时与判定差一个带宽, 规格明示)。
export function zoneBoundary(radius, { thickness = 0.34 } = {}) {
  fin(radius, 'radius'); nonNeg(thickness, 'thickness');
  if (radius <= 0) throw new RangeError('linear-casting: radius must be > 0');
  const outer = radius, inner = Math.max(0, radius - thickness);
  return { outer, inner, liner: inner, thickness: outer - inner };
}
// chevron 相位: |x| 倾斜把横带变指向尖端的箭头纹; 返回 0..1 带内位置。
export function chevronPhase(x, y, t, { stripesPerMeter = 2.2, skew = 0.55, scrollSpeed = 1.6 } = {}) {
  fin(x, 'x'); fin(y, 'y'); fin(t, 't');
  const p = (y - Math.abs(x) * skew - t * scrollSpeed) * stripesPerMeter;
  return p - Math.floor(p);
}

// snap 过冲: outCubic 生长 × 晚峰 bump, u=1 严格落回 1 (承诺半径)。
// 峰值约 1.13 @ u≈0.74 (overshoot=0.16 时)。纯视觉, 判定半径不变;
// cancel 倒放不要重走此曲线 (会二次膨胀), 用 easeOutCubic 倒放。
export function snapOvershoot(u, { overshoot = 0.16, peakPow = 1.7 } = {}) {
  fin(u, 'u'); nonNeg(overshoot, 'overshoot'); fin(peakPow, 'peakPow');
  const c = clamp01(u);
  return easeOutCubic(c) * (1 + overshoot * Math.sin(Math.PI * c ** peakPow));
}

// ---------- travelling front 解析时钟 ----------
// 前锋以米/秒推进, 起步缓动按 age (非 u: 按 u 第一步乘零永不
// 出发, 源项目注释级坑)。ease(u)=outQuad(age/easeTime) 的解析
// 积分: front(t) 闭式, 可 scrub/倒带, 与帧率无关。
export function frontDistance(t, { speed, easeTime = 0.08 } = {}) {
  fin(t, 't'); fin(speed, 'speed'); fin(easeTime, 'easeTime');
  if (speed <= 0) throw new RangeError('linear-casting: speed must be > 0');
  if (easeTime < 0) throw new RangeError('linear-casting: easeTime must be >= 0');
  if (t <= 0) return 0;
  if (easeTime === 0) return speed * t;
  if (t < easeTime) {
    const u = t / easeTime;
    // ∫0^t (2s/e - s²/e²) ds = t²/e - t³/(3e²)
    return speed * (t * t / easeTime - t ** 3 / (3 * easeTime * easeTime));
  }
  const rampDist = speed * easeTime * (2 / 3); // t=easeTime 处积分值
  return rampDist + speed * (t - easeTime);
}
// 到达 length 的时刻 (frontDistance 的反函数, 触发时刻表用)。
export function frontArrivalTime(length, { speed, easeTime = 0.08 } = {}) {
  fin(length, 'length'); fin(speed, 'speed'); fin(easeTime, 'easeTime');
  if (length < 0) throw new RangeError('linear-casting: length must be >= 0');
  if (speed <= 0) throw new RangeError('linear-casting: speed must be > 0');
  if (length === 0) return 0;
  if (easeTime === 0) return length / speed;
  const rampDist = speed * easeTime * (2 / 3);
  if (length >= rampDist) return easeTime + (length - rampDist) / speed;
  // 二分反解单调段 (确定性, 60 次足够双精度)
  let lo = 0, hi = easeTime;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    (frontDistance(mid, { speed, easeTime }) < length) ? lo = mid : hi = mid;
  }
  return (lo + hi) / 2;
}
// 施法相位: travel -> impact(hold) -> fade -> done。
// fadeT 连续标量 0..1 impact, 1..2 fade (子类一条曲线跨两段)。
// charge>0 时前锋被扣住 (beam 第四拍: 蓄力期 advance 拒绝出发,
// impact 自然变持续段, 相位机不改)。
export function castFrontState(t, { length, speed, easeTime = 0.08, charge = 0, impact = 1.1, fade = 1.2 } = {}) {
  fin(t, 't'); fin(length, 'length');
  nonNeg(charge, 'charge'); nonNeg(impact, 'impact'); nonNeg(fade, 'fade');
  if (length <= 0) throw new RangeError('linear-casting: length must be > 0');
  if (t < 0) return { phase: 'idle', front: 0, u: 0, fadeT: 0, chargeU: 0 };
  if (t < charge)
    return { phase: 'charge', front: 0, u: 0, fadeT: 0, chargeU: charge > 0 ? t / charge : 1 };
  const tt = t - charge;
  const front = Math.min(length, frontDistance(tt, { speed, easeTime }));
  const u = front / length;
  const arrive = frontArrivalTime(length, { speed, easeTime });
  if (tt < arrive) return { phase: 'travel', front, u, fadeT: 0, chargeU: 1 };
  const it = tt - arrive;
  if (it < impact)
    return { phase: 'impact', front: length, u: 1, fadeT: impact > 0 ? it / impact : 1, chargeU: 1 };
  const ft = it - impact;
  if (ft < fade)
    return { phase: 'fade', front: length, u: 1, fadeT: 1 + (fade > 0 ? ft / fade : 1), chargeU: 1 };
  return { phase: 'done', front: length, u: 1, fadeT: 2, chargeU: 1 };
}
// 按米付清的地面事件数: 前锋每推进 step 米触发一枚贴花/发射批,
// 密度是每米不是每秒 (帧率无关)。返回 [0,front] 内应触发总数,
// 调用方与已触发数做差补发。
export function frontEventCount(front, step) {
  fin(front, 'front'); fin(step, 'step');
  if (step <= 0) throw new RangeError('linear-casting: step must be > 0');
  return front <= 0 ? 0 : Math.floor(front / step) + 1;
}

// ---------- 无量纲记录 ----------
// 记录只存骰子: along/lateral 分数 + jitter + 种子; 米/弧度/秒
// 每帧对 live 参数现算 (暂停拖参重塑已站立效果)。
// bias<1 向落点聚集 (along = r^bias), bias>1 向施法者聚集。
export function makeFrontRecords(seed, count, { bias = 1 } = {}) {
  fin(seed, 'seed'); fin(count, 'count'); fin(bias, 'bias');
  if (!Number.isInteger(count) || count < 0)
    throw new RangeError('linear-casting: count must be a non-negative integer');
  if (bias <= 0) throw new RangeError('linear-casting: bias must be > 0');
  const recs = [];
  for (let i = 0; i < count; i++) {
    recs.push({
      along: castHash01(seed, i, 1) ** bias,
      lateral: castHash01(seed, i, 2) * 2 - 1,
      jitterA: castHash01(seed, i, 3) * 2 - 1,
      jitterB: castHash01(seed, i, 4) * 2 - 1,
      variant: Math.floor(castHash01(seed, i, 5) * 3),
    });
  }
  recs.sort((a, b) => a.along - b.along);
  return recs;
}
// 记录 + live 尺寸 -> 世界量。heightCurve: 高度沿程爬升曲线指数
// (大=贴地到落点才爆发); widthProfile 同理横向张开。
export function resolveFrontRecord(rec, { length, width = 2.4, height = 3, heightCurve = 1.6, lean = 0.25 } = {}) {
  fin(rec?.along, 'rec.along'); fin(rec?.lateral, 'rec.lateral');
  fin(length, 'length'); nonNeg(width, 'width'); nonNeg(height, 'height');
  fin(heightCurve, 'heightCurve'); fin(lean, 'lean');
  const a = clamp01(rec.along);
  return {
    distance: a * length,
    lateralMeters: rec.lateral * (width / 2) * (0.35 + 0.65 * a),
    heightMeters: height * (0.12 + 0.88 * a ** heightCurve) * (1 + 0.3 * (rec.jitterA ?? 0)),
    leanRad: lean * (rec.jitterB ?? 0),
    variant: rec.variant ?? 0,
  };
}
// 形状参数 hash: 表达不了为 per-instance transform 的参数
// (facets/taper/...) 变了才重建几何; 返回稳定字符串键。
export function shapeHash(params) {
  if (!params || typeof params !== 'object')
    throw new RangeError('linear-casting: shapeHash needs an object');
  return Object.keys(params).sort()
    .map(k => `${k}=${fin(params[k], `shape.${k}`).toFixed(6)}`).join('|');
}

// ---------- beam 三层权重 ----------
// facing=|dot(view,normal)|: 1 视线沿管壁(轴向), 0 轮廓边。
// core 轴向加权 (实心光棒), shell 边缘加权 (空心鞘), halo 纯 rim。
// 三层塌成白管的判据: coreFill 过高且 coreWidth 接近 shellWidth
// 时 shell 不可读 —— beamLayerAudit 给可测警告而非靠眼。
export function beamLayerWeights(facing, { coreFill = 0.85, coreSharp = 1.6, shellRim = 0.9, shellFill = 0.35, edgePower = 2.2, haloRim = 0.5 } = {}) {
  fin(facing, 'facing');
  const f = clamp01(Math.abs(facing));
  const rim = 1 - f;
  return {
    core: clamp01(coreFill * (0.28 + 0.72 * f ** coreSharp)),
    shell: clamp01(rim ** edgePower * shellRim + shellFill * (0.12 + 0.88 * f)),
    halo: clamp01(rim ** 2 * haloRim),
  };
}
export function beamLayerAudit({ coreWidth = 0.32, shellWidth = 0.62, haloWidth = 1.0, coreFill = 0.85 } = {}) {
  nonNeg(coreWidth, 'coreWidth'); nonNeg(shellWidth, 'shellWidth');
  nonNeg(haloWidth, 'haloWidth'); fin(coreFill, 'coreFill');
  const warnings = [];
  if (!(coreWidth < shellWidth && shellWidth < haloWidth))
    warnings.push('layer-order: core<shell<halo 半径序被破坏, 三层不可分');
  if (coreWidth > 0.8 * shellWidth && coreFill > 0.7)
    warnings.push('white-tube: core 过宽过满, shell/coil 不可读');
  return { ok: warnings.length === 0, warnings };
}
// beam 半径剖面: near->far 张开 + 落点 flare + 呼吸 throb。
// 线圈/冲击盘/管体共用同一剖面函数才焊死不脱节。
export function beamRadiusAt(u, { radius = 0.45, nearScale = 0.55, flare = 1.7, flareStart = 0.82, throb = 0.04, t = 0 } = {}) {
  fin(u, 'u'); nonNeg(radius, 'radius'); fin(t, 't');
  const c = clamp01(u);
  const base = radius * (nearScale + (1 - nearScale) * easeOutCubic(c));
  const fl = c > flareStart ? 1 + (flare - 1) * ((c - flareStart) / (1 - flareStart)) ** 2 : 1;
  return base * fl * (1 + throb * Math.sin(t * 23 + c * 9));
}

// ---------- filament 折线噪声 ----------
// 线性插值 value noise (不 smoothstep: 拐角是闪电区别于软管的
// 全部理由)。频率以每米结数计, 与射程无关; restrike 跳种子,
// crawl 连续滑动, 双时钟防静态。
export function kinkNoise(s, seed, { knotsPerMeter = 1.4, octaves = 3 } = {}) {
  fin(s, 's'); fin(seed, 'seed'); fin(knotsPerMeter, 'knotsPerMeter');
  if (knotsPerMeter <= 0) throw new RangeError('linear-casting: knotsPerMeter must be > 0');
  let amp = 1, sum = 0, norm = 0, freq = knotsPerMeter;
  for (let o = 0; o < octaves; o++) {
    const p = s * freq;
    const i = Math.floor(p), f = p - i;
    const a = castHash01(seed, i, 11 + o) * 2 - 1;
    const b = castHash01(seed, i + 1, 11 + o) * 2 - 1;
    sum += amp * (a + (b - a) * f); // 线性: 保拐角
    norm += amp; amp *= 0.55; freq *= 2.13;
  }
  return sum / norm; // -1..1
}
export function filamentSeed(baseSeed, strand, t, { restrikeHz = 9 } = {}) {
  fin(baseSeed, 'baseSeed'); fin(t, 't'); nonNeg(restrikeHz, 'restrikeHz');
  const epoch = restrikeHz > 0 ? Math.floor(t * restrikeHz) : 0;
  return (baseSeed | 0) ^ Math.imul(strand | 0, 0x27d4eb2d) ^ Math.imul(epoch, 0x165667b1);
}
// 两端 pinch: 手端恒钉, 落端按 converge 钉 (落点偏了读作 bug)。
export function pinchFactor(u, { converge = 0.85, headPinch = 0.06 } = {}) {
  fin(u, 'u');
  const c = clamp01(u);
  const head = clamp01(c / Math.max(1e-6, headPinch));
  const tail = 1 - clamp01(converge) * clamp01((c - 0.9) / 0.1);
  return head * tail;
}

// ---------- 角色 strip 分区 ----------
// 一条 instanced strip 多角色: counts 决定累积边界, count=0 退役
// 该角色; f 为角色内开区间分数 (避免首尾同 bearing)。
export function stripRoleAt(index, counts) {
  if (!Array.isArray(counts) || counts.length === 0)
    throw new RangeError('linear-casting: counts must be a non-empty array');
  let acc = 0;
  for (let r = 0; r < counts.length; r++) {
    const c = counts[r];
    if (!Number.isInteger(c) || c < 0)
      throw new RangeError('linear-casting: counts must be non-negative integers');
    if (index >= acc && index < acc + c)
      return { role: r, local: index - acc, count: c, f: (index - acc + 0.5) / c };
    acc += c;
  }
  return null;
}

// ---------- 预算契约: 灯池 / 冷却 / 分数发射器 ----------
// 灯池: 固定容量常驻 (增删灯逼全材质重编译), 耗尽返回 null,
// 调用方每处判空 —— 灯是可降级氛围不是正确性依赖。
// release 后渐隐期被 acquire 不清零强度 (修源项目 pop 复活)。
export function makeLightPool(capacity = 6) {
  if (!Number.isInteger(capacity) || capacity <= 0)
    throw new RangeError('linear-casting: capacity must be a positive integer');
  const slots = Array.from({ length: capacity }, (_, i) => ({ id: i, busy: false, intensity: 0, fading: false }));
  return {
    capacity,
    acquire() {
      const s = slots.find(s => !s.busy);
      if (!s) return null;
      s.busy = true; s.fading = false; // intensity 保留渐隐残值, 由 set 驱动
      return s;
    },
    release(slot) { if (slot) { slot.busy = false; slot.fading = true; } },
    // 渐隐推进: 返回仍在亮的槽数; dt 秒, tau 衰减时间常数
    update(dt, { tau = 0.18 } = {}) {
      fin(dt, 'dt'); fin(tau, 'tau');
      let lit = 0;
      for (const s of slots) {
        if (s.fading && !s.busy) {
          s.intensity *= Math.exp(-Math.max(0, dt) / Math.max(1e-6, tau));
          if (s.intensity < 0.001) { s.intensity = 0; s.fading = false; }
        }
        if (s.intensity > 0) lit++;
      }
      return lit;
    },
    freeCount() { return slots.filter(s => !s.busy).length; },
  };
}
// 每槽独立冷却: 花一槽不锁其他槽; 时钟由调用方喂 (模拟秒)。
export function makeCooldowns(defs) {
  if (!defs || typeof defs !== 'object')
    throw new RangeError('linear-casting: cooldown defs object required');
  const readyAt = {};
  for (const [k, v] of Object.entries(defs)) { nonNeg(v, `cooldown.${k}`); readyAt[k] = -Infinity; }
  return {
    ready(id, t) { return t >= (readyAt[id] ?? -Infinity); },
    remaining(id, t) { return Math.max(0, (readyAt[id] ?? -Infinity) - t); },
    spend(id, t) {
      if (!(id in defs)) throw new RangeError(`linear-casting: unknown cooldown slot ${id}`);
      if (t < readyAt[id]) return false;
      readyAt[id] = t + defs[id];
      return true;
    },
  };
}
// 分数速率发射器: rate*dt 取整余数保留, 发射率与帧率无关;
// 上限钳制明示 (源项目 240/帧静默封顶与宣称矛盾, 本核返回 dropped)。
export function makeRateEmitter({ maxPerFrame = 512 } = {}) {
  let acc = 0;
  return {
    emit(rate, dt) {
      nonNeg(rate, 'rate'); fin(dt, 'dt');
      if (dt < 0) throw new RangeError('linear-casting: dt must be >= 0');
      acc += rate * dt;
      const want = Math.floor(acc);
      acc -= want;
      const n = Math.min(want, maxPerFrame);
      return { count: n, dropped: want - n };
    },
    reset() { acc = 0; },
  };
}

// ---------- live 参数原地合并 ----------
// 预设 deep-merge 进同一对象树保 live binding identity;
// 防原型污染 (__proto__/constructor/prototype 键拒绝) 与类型漂移
// (数值字段写字符串抛错) —— 源项目两处均无防护。
const POISON = new Set(['__proto__', 'constructor', 'prototype']);
export function mergeLiveSettings(target, patch, path = '') {
  if (!target || typeof target !== 'object' || !patch || typeof patch !== 'object')
    throw new RangeError('linear-casting: mergeLiveSettings needs objects');
  for (const [k, v] of Object.entries(patch)) {
    if (POISON.has(k)) throw new RangeError(`linear-casting: poison key ${path}${k}`);
    if (!(k in target)) continue; // 未知键忽略 (schema 由 target 定义)
    const cur = target[k];
    if (cur && typeof cur === 'object' && v && typeof v === 'object' && !Array.isArray(cur)) {
      mergeLiveSettings(cur, v, `${path}${k}.`);
    } else if (typeof cur === 'number') {
      fin(v, `${path}${k}`); target[k] = v;
    } else if (typeof cur === typeof v) {
      target[k] = v;
    } else {
      throw new RangeError(`linear-casting: type drift at ${path}${k}: ${typeof cur} <- ${typeof v}`);
    }
  }
  return target;
}
