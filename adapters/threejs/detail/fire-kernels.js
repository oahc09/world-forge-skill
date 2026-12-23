// detail/fire-kernels @bound PARTIAL
// 解析火焰纯核: 反应薄层段积分+质量归一体积积分、火蔓延三通道
// 网格 (接触 max/辐射环带/飞火哈希确定性, 防火带断言)、带历史
// 热材料体 (指数精确解/回火炭化结壳单调/大步细步一致)、风历史
// 积分+在途燃料时序 (年龄回溯/关阀尖端延迟)。
// 2026-12-22 吸收 maxliebscher/FireyJS (MIT, commit 93a4c30, 解析
// 体积火焰) 真缺口后原创实现: 未复制其代码/资产/文案, 其数值作者
// 自调不抄——本核只给公式与守恒账, 参数由 declare 按场景给。
// 规格 spec/fire-mechanisms.md。与既有件分工: detail/fluid-kernels
// 管欧拉气体场, systems/particle-fx 管火焰粒子呈现, 本件管解析
// 火焰的积分/蔓延/材料历史/燃料时序四本账。
// 参数卫生: 域外/非有限抛错明错, 不静默钳制。

const fin = (v, name) => {
  if (typeof v !== 'number' || !Number.isFinite(v))
    throw new RangeError(`fire: ${name} must be finite, got ${v}`);
  return v;
};
const pos = (v, name) => { fin(v, name); if (v <= 0) throw new RangeError(`fire: ${name} must be > 0, got ${v}`); return v; };
const nonNeg = (v, name) => { fin(v, name); if (v < 0) throw new RangeError(`fire: ${name} must be >= 0, got ${v}`); return v; };

// erf: Abramowitz-Stegun 7.1.26 有理近似 (|eps|<=1.5e-7), 够积分账用;
// 精度边界写明, 不冒充解析真值。
export function erf(x) {
  fin(x, 'x');
  if (x === 0) return 0;
  const s = x < 0 ? -1 : 1, a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
}

// ---- 反应薄层段积分 ----
// 火焰发光集中在燃料与氧相遇的反应薄层, 不是整团均匀发光: 沿
// 视线段 [s0,s1] 的密度取高斯薄层 rho(s)=M/(w*sqrt(pi))*
// exp(-((s-c)/w)^2), 段积分闭式 = M/2*[erf((s1-c)/w)-erf((s0-c)/w)]。
// 质量归一: 全线积分恒 = M, 与层宽 w 无关——改 w 只改分布不改
// 总量, 调「火焰胖瘦」不会偷偷增减总亮度预算。分段求和 = 整段
// (段积分可加), ray march 步长因此不影响总量, 只影响采样位置。
export function reactionLayerSegment({ s0, s1, center, width, mass = 1 } = {}) {
  fin(s0, 's0'); fin(s1, 's1'); fin(center, 'center');
  pos(width, 'width'); nonNeg(mass, 'mass');
  if (s1 < s0) throw new RangeError(`fire: s1 >= s0, got ${s0}..${s1}`);
  return mass / 2 * (erf((s1 - center) / width) - erf((s0 - center) / width));
}

export function reactionLayerDensity(s, { center, width, mass = 1 } = {}) {
  fin(s, 's'); fin(center, 'center'); pos(width, 'width'); nonNeg(mass, 'mass');
  const u = (s - center) / width;
  return mass / (width * Math.sqrt(Math.PI)) * Math.exp(-u * u);
}

// ---- 质量归一体积积分 ----
// 三维各向异性高斯团 (火焰体/烟团) 在轴对齐盒内的质量份额:
// 可分离, 逐轴 erf 份额相乘。sigma 改形状不改总质量 (全空间
// 积分恒 mass), 盒外份额如实报 outside 不吞。火焰拉长 (sigmaY
// 大) 与压扁同账, LOD 换 sigma 不跳亮度。
export function gaussianVolumeMass({ mass = 1, center, sigma, box } = {}) {
  nonNeg(mass, 'mass');
  for (const [v, n] of [[center, 'center'], [sigma, 'sigma']])
    if (!Array.isArray(v) || v.length !== 3) throw new TypeError(`fire: ${n} must be [x,y,z]`);
  center.forEach((v, i) => fin(v, `center[${i}]`));
  sigma.forEach((v, i) => pos(v, `sigma[${i}]`));
  if (!box || !Array.isArray(box.min) || !Array.isArray(box.max) ||
      box.min.length !== 3 || box.max.length !== 3)
    throw new TypeError('fire: box needs min[3]/max[3]');
  let fraction = 1;
  for (let i = 0; i < 3; i++) {
    fin(box.min[i], `box.min[${i}]`); fin(box.max[i], `box.max[${i}]`);
    if (box.max[i] < box.min[i]) throw new RangeError(`fire: box axis ${i} max < min`);
    const d = sigma[i] * Math.SQRT2;
    fraction *= 0.5 * (erf((box.max[i] - center[i]) / d) - erf((box.min[i] - center[i]) / d));
  }
  return { inside: mass * fraction, outside: mass * (1 - fraction), fraction };
}

// ---- 火蔓延三通道网格 ----
// 蔓延三条物理通道分开记账, 不许混成一个扩散系数:
// 1) 接触: 相邻燃烧格传热, 取 max 不取 sum——被两面火夹住不会
//    双倍速点燃 (接触面饱和), sum 模型会让拐角先爆, 是假象。
// 2) 辐射: 距离 2 的环带隔空加热, 速率低于接触; 只看环带内有无
//    燃烧 (max 语义), 防火带窄于辐射程时辐射能跳过去——这正是
//    防火带宽度要按辐射程设计的理由, 审计会报。
// 3) 飞火: 燃烧格按确定性哈希 (格坐标+步号+种子) 掷飞火, 落点
//    由风偏移决定; 同种子逐位可复现, 不用 Math.random。
// 燃料为 0 的格 (防火带/已烧尽) 永不升温——防火带断言查的就是它。
// 状态: {w,h,fuel[],heat[]} 行主序; heat>=1 且 fuel>0 为燃烧中。
export function fireGridCreate({ w, h, fuel } = {}) {
  if (!Number.isInteger(w) || w <= 0 || !Number.isInteger(h) || h <= 0)
    throw new RangeError(`fire: w/h positive integers, got ${w}x${h}`);
  if (!Array.isArray(fuel) || fuel.length !== w * h)
    throw new RangeError(`fire: fuel length must be w*h=${w * h}`);
  fuel.forEach((v, i) => { fin(v, `fuel[${i}]`); if (v < 0 || v > 1) throw new RangeError(`fire: fuel[${i}] in [0,1], got ${v}`); });
  return { w, h, fuel: [...fuel], heat: new Array(w * h).fill(0), step: 0 };
}

function hash01(x, y, step, seed) {
  let n = (x * 374761393 + y * 668265263 + step * 2246822519 + seed * 3266489917) >>> 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function fireSpreadStep(grid, { dt, contactRate, radiationRate, emberProb = 0, emberHeat = 0.5, windOffset = [3, 0], burnRate, coolRate, seed = 1 } = {}) {
  if (!grid || !Array.isArray(grid.fuel) || !Array.isArray(grid.heat))
    throw new TypeError('fire: grid from fireGridCreate');
  pos(dt, 'dt'); nonNeg(contactRate, 'contactRate'); nonNeg(radiationRate, 'radiationRate');
  fin(emberProb, 'emberProb');
  if (emberProb < 0 || emberProb > 1) throw new RangeError(`fire: emberProb in [0,1], got ${emberProb}`);
  nonNeg(emberHeat, 'emberHeat'); pos(burnRate, 'burnRate'); nonNeg(coolRate, 'coolRate');
  if (!Array.isArray(windOffset) || windOffset.length !== 2 ||
      !windOffset.every(Number.isInteger))
    throw new RangeError('fire: windOffset must be [int,int] cells');
  if (!Number.isInteger(seed)) throw new RangeError(`fire: seed integer, got ${seed}`);
  const { w, h } = grid;
  const burning = i => grid.heat[i] >= 1 && grid.fuel[i] > 0;
  const heat = [...grid.heat], fuel = [...grid.fuel];
  const ignitions = { contact: 0, radiation: 0, ember: 0 };
  const emberHits = new Set();
  // 飞火先掷: 落点集确定性, 与遍历顺序无关
  if (emberProb > 0) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!burning(y * w + x)) continue;
    if (hash01(x, y, grid.step, seed) < emberProb) {
      const tx = x + windOffset[0], ty = y + windOffset[1];
      if (tx >= 0 && ty >= 0 && tx < w && ty < h) emberHits.add(ty * w + tx);
    }
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (fuel[i] <= 0) { heat[i] = Math.max(0, heat[i] - coolRate * dt); continue; }
    if (burning(i)) {
      fuel[i] = Math.max(0, fuel[i] - burnRate * dt);
      if (fuel[i] === 0) heat[i] = Math.max(0, heat[i] - coolRate * dt);
      continue;
    }
    let contact = 0, radiation = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h && burning(ny * w + nx)) contact = contactRate; // max 语义
    }
    for (let dy = -2; dy <= 2 && !radiation; dy++) for (let dx = -2; dx <= 2; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== 2) continue;
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h && burning(ny * w + nx)) { radiation = radiationRate; break; }
    }
    const ember = emberHits.has(i) ? emberHeat : 0;
    const before = heat[i];
    heat[i] = Math.min(1, heat[i] + (contact + radiation) * dt + ember - coolRate * dt * (contact + radiation > 0 ? 0 : 1));
    heat[i] = Math.max(0, heat[i]);
    if (before < 1 && heat[i] >= 1) {
      // 归因: 贡献最大者记功, 平局接触优先 (近因)
      if (contact * dt >= radiation * dt && contact * dt >= ember) ignitions.contact++;
      else if (radiation * dt >= ember) ignitions.radiation++;
      else ignitions.ember++;
    }
  }
  return { grid: { w, h, fuel, heat, step: grid.step + 1 }, ignitions, emberLandings: emberHits.size };
}

// 防火带断言: 带内格 (mask=true) 在任一步后 heat 必须为 0 且
// fuel 不变; 被辐射/飞火跳过带子点燃带外是合法的 (那是带宽不够),
// 带内自己烧起来才是实现错误。返回违规格坐标供定位。
export function firebreakAudit(before, after, mask) {
  if (!before || !after || before.w !== after.w || before.h !== after.h)
    throw new TypeError('fire: before/after grids same size');
  if (!Array.isArray(mask) || mask.length !== before.w * before.h)
    throw new RangeError('fire: mask length must be w*h');
  const violations = [];
  mask.forEach((m, i) => {
    if (!m) return;
    if (after.heat[i] > 0 || after.fuel[i] !== before.fuel[i])
      violations.push({ x: i % before.w, y: Math.floor(i / before.w), heat: after.heat[i] });
  });
  return { pass: violations.length === 0, violations };
}

// ---- 带历史热材料体 ----
// 一块材料 (木/金属/石) 的热历史不可逆: 炭化深度、结壳只增不减,
// 冷却再加热到回火温度记一次回火 (组织/颜色已变, 不是回到原样)。
// 温度走集总热容精确解 T(t)=Teq+(T0-Teq)e^{-t/tau} (Teq=环境+
// 热源*tau), 炭化增量 = k*∫max(T-Tchar,0)dt 解析积分 (指数曲线
// 穿越阈值时刻闭式), 所以一步大 dt 与百步小 dt 结果一致——
// 欧拉积分做不到, 帧率一变材料历史就变是假象。
// state {tempK, charDepthM, crust, reignitions, wasHot}
export function thermalBodyStep(state, env, dt) {
  if (!state || !env) throw new TypeError('fire: state/env required');
  pos(state.tempK, 'state.tempK'); nonNeg(state.charDepthM, 'state.charDepthM');
  nonNeg(state.crust, 'state.crust');
  if (!Number.isInteger(state.reignitions) || state.reignitions < 0)
    throw new RangeError('fire: state.reignitions non-negative integer');
  pos(env.ambientK, 'env.ambientK'); nonNeg(env.sourceKPerSec, 'env.sourceKPerSec');
  pos(env.tauSec, 'env.tauSec'); pos(env.charTempK, 'env.charTempK');
  nonNeg(env.charRate, 'env.charRate'); nonNeg(env.crustRate, 'env.crustRate');
  pos(env.reigniteTempK, 'env.reigniteTempK');
  pos(dt, 'dt');
  const teq = env.ambientK + env.sourceKPerSec * env.tauSec;
  const decay = Math.exp(-dt / env.tauSec);
  const tempK = teq + (state.tempK - teq) * decay;
  // ∫0^dt max(T(t)-Tchar,0) dt 解析: T 单调趋向 teq, 至多穿越一次
  const excessIntegral = (() => {
    const f = t => (teq - env.charTempK) * t +
      (state.tempK - teq) * env.tauSec * (1 - Math.exp(-t / env.tauSec));
    const above0 = state.tempK > env.charTempK, above1 = tempK > env.charTempK;
    if (above0 && above1) return f(dt);
    if (!above0 && !above1) return 0;
    // 穿越时刻: teq+(T0-teq)e^{-t/tau}=Tchar
    const ratio = (env.charTempK - teq) / (state.tempK - teq);
    const tc = -env.tauSec * Math.log(ratio);
    return above0 ? f(tc) : f(dt) - f(tc);
  })();
  const charDepthM = state.charDepthM + env.charRate * excessIntegral;
  // 结壳: 表面已炭化且仍高温时增厚, 单调; 用同一超温积分记账
  const crust = state.crust + (charDepthM > 0 ? env.crustRate * excessIntegral : 0);
  // 回火: 曾热过、凉到回火温度以下、再升回其上 = 一次回火
  const wasHot = state.wasHot || state.tempK >= env.reigniteTempK;
  const cooled = wasHot && state.tempK < env.reigniteTempK;
  const reignitions = state.reignitions + (cooled && tempK >= env.reigniteTempK ? 1 : 0);
  return {
    tempK, charDepthM, crust, reignitions,
    wasHot: wasHot || tempK >= env.reigniteTempK,
    equilibriumK: teq,
  };
}

// ---- 风历史积分与年龄回溯 ----
// 火焰/烟的形状是风的历史, 不是当前风: 年龄 a 的粒子位置由过去
// a 秒的风积分决定。windSamples [{t,vx,vz}] 线性插值, 位移积分
// 梯形精确 (分段线性函数的积分闭式)。backtraceOrigin 反推出生点:
// 渲染时按年龄回溯取样燃料/温度, 阵风弯折自然出现, 不用逐帧
// 累积位置 (累积误差随帧率漂移)。
function windAt(samples, t) {
  if (t <= samples[0].t) return samples[0];
  const last = samples[samples.length - 1];
  if (t >= last.t) return last;
  let lo = 0, hi = samples.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; (samples[mid].t <= t ? lo = mid : hi = mid); }
  const a = samples[lo], b = samples[hi], u = (t - a.t) / (b.t - a.t);
  return { t, vx: a.vx + (b.vx - a.vx) * u, vz: a.vz + (b.vz - a.vz) * u };
}
function checkWindSamples(samples) {
  if (!Array.isArray(samples) || samples.length === 0)
    throw new TypeError('fire: windSamples non-empty array');
  samples.forEach((s, i) => {
    fin(s?.t, `windSamples[${i}].t`); fin(s?.vx, `windSamples[${i}].vx`); fin(s?.vz, `windSamples[${i}].vz`);
    if (i > 0 && s.t <= samples[i - 1].t)
      throw new RangeError('fire: windSamples t strictly increasing');
  });
}
export function windDisplacement(samples, t0, t1) {
  checkWindSamples(samples); fin(t0, 't0'); fin(t1, 't1');
  if (t1 < t0) throw new RangeError(`fire: t1 >= t0, got ${t0}..${t1}`);
  const cuts = [t0, ...samples.map(s => s.t).filter(t => t > t0 && t < t1), t1];
  let dx = 0, dz = 0;
  for (let i = 1; i < cuts.length; i++) {
    const a = windAt(samples, cuts[i - 1]), b = windAt(samples, cuts[i]);
    const dt = cuts[i] - cuts[i - 1];
    dx += (a.vx + b.vx) / 2 * dt;
    dz += (a.vz + b.vz) / 2 * dt;
  }
  return { dx, dz };
}
export function backtraceOrigin(samples, pos, t, ageSec) {
  fin(pos?.x, 'pos.x'); fin(pos?.z, 'pos.z'); fin(t, 't'); nonNeg(ageSec, 'ageSec');
  const d = windDisplacement(samples, t - ageSec, t);
  return { x: pos.x - d.dx, z: pos.z - d.dz };
}

// ---- 在途燃料时序 ----
// 关阀不等于火灭: 管道里在途燃料还要走完管长才到喷嘴, 火焰尖端
// 延迟 delay=管长/流速 后才开始收; 开阀同理延迟点火。塞流模型:
// 喷嘴流量 = 阀门指令延迟 delay; 带弥散 dispersionSec 时对指令
// 做滑动平均 (尖端渐收不是阶跃)。指令为分段常值 [{t,rate}],
// 平均积分解析, 不采样近似。
export function transitFuelRate(t, { commands, pipeLengthM, flowSpeedMps, dispersionSec = 0 } = {}) {
  fin(t, 't'); pos(pipeLengthM, 'pipeLengthM'); pos(flowSpeedMps, 'flowSpeedMps');
  nonNeg(dispersionSec, 'dispersionSec');
  if (!Array.isArray(commands) || commands.length === 0)
    throw new TypeError('fire: commands non-empty [{t,rate}]');
  commands.forEach((c, i) => {
    fin(c?.t, `commands[${i}].t`); nonNeg(c?.rate, `commands[${i}].rate`);
    if (i > 0 && c.t <= commands[i - 1].t)
      throw new RangeError('fire: commands t strictly increasing');
  });
  const delay = pipeLengthM / flowSpeedMps;
  const cmdAt = tt => {
    let rate = 0;
    for (const c of commands) { if (tt >= c.t) rate = c.rate; else break; }
    return rate;
  };
  const center = t - delay;
  if (dispersionSec === 0) return { rate: cmdAt(center), delaySec: delay };
  const a = center - dispersionSec / 2, b = center + dispersionSec / 2;
  const cuts = [a, ...commands.map(c => c.t).filter(tt => tt > a && tt < b), b];
  let integral = 0;
  for (let i = 1; i < cuts.length; i++)
    integral += cmdAt((cuts[i - 1] + cuts[i]) / 2) * (cuts[i] - cuts[i - 1]);
  return { rate: integral / dispersionSec, delaySec: delay };
}
