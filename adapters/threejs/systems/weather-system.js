// systems/weather-system @approx PARTIAL 天气状态机+降水+雾/云影参数
// +湿润/积雪历史+锋面采样+闪电事件。规格 spec/weather-system.md。
// 机制提炼自 AllWeatherJS(MIT,commit 4876307)公开文档原理
// (2026-12-17 首吸 + 2026-12-18 文档层补深:锋面事件回调/
// 世界锚定降水/receiver/lens/米制滴径/core+halo 闪电/squall/
// stormBend/rainSkin/localAir/叶面径流/雷声到达,均网页只读),
// 本件原创重写:预设数值/包络/噪声/着色器为本包 tuned 起始档,
// 未复制其源码。去重:天空外观 systems/skybox、氛围粒子
// systems/particle-system、体积 slab systems/thickness-volume、
// 植被风弯 systems/motion-system windField、水体 water-system、
// 布光 lighting——本件只输出状态与参数,不复制其实现。
// 诚实边界 PARTIAL:2D 云+解析云影非体积云 raymarch;无大气散射
// LUT(太阳几何+因子近似);彩虹只给因子不绘制;无声音;叶面径流
// 只留 receiver 拦截接口无珠滴模拟;2026-12-18 盲评命名 5/8
// 后修复 front 云墙/fog 同源收敛(见 validation/fix-20261218),
// 复盲评未做 PARTIAL 不摘,真机帧时间 UNVERIFIED。
// THREE 由调用方注入,纯函数核可 node 单测。
// 约定:米/秒/度,Y 上,北=-Z 东=+X,direction=风去向方位角。
import { rng, clamp } from '../forms/kit.js';

const clamp01 = v => clamp(v, 0, 1);
const smooth = (a, b, v) => {
  const u = clamp01((v - a) / (b - a));
  return u * u * (3 - 2 * u);
};
const lerp = (a, b, t) => a + (b - a) * t;
const DEG = Math.PI / 180;

// ---- 预设(tuned 起始档,逐场景标定;结构纪律见规格 §1.1) ----
export const WEATHER_PRESETS = {
  clear:   { clouds: .06, rain: 0,   snow: 0,   fog: .02, storm: 0,   speed: 2.5 },
  fair:    { clouds: .32, rain: 0,   snow: 0,   fog: .05, storm: 0,   speed: 4 },
  cloudy:  { clouds: .78, rain: 0,   snow: 0,   fog: .12, storm: .05, speed: 5.5 },
  fog:     { clouds: .45, rain: 0,   snow: 0,   fog: .85, storm: 0,   speed: 1.2 },
  drizzle: { clouds: .72, rain: .28, snow: 0,   fog: .3,  storm: .05, speed: 4.5 },
  rain:    { clouds: .85, rain: .65, snow: 0,   fog: .35, storm: .2,  speed: 7 },
  storm:   { clouds: .96, rain: 1,   snow: 0,   fog: .45, storm: 1,   speed: 14 },
  snow:    { clouds: .8,  rain: 0,   snow: .7,  fog: .4,  storm: .1,  speed: 5 },
};
export const WEATHER_CHANNELS =
  ['clouds', 'rain', 'snow', 'fog', 'storm', 'speed'];
export function weatherPreset(name) {
  const p = WEATHER_PRESETS[name];
  if (!p) throw new Error('unknown weather preset: ' + name);
  return { ...p };
}
function clampGoal(g) {
  for (const k of ['clouds', 'rain', 'snow', 'fog', 'storm'])
    g[k] = clamp01(g[k] ?? 0);
  g.speed = clamp(g.speed ?? 0, 0, 45);
  return g;
}

// ---- 太阳/月亮几何(derived,规格 §2) ----
export function solarDeclinationDeg(day) {
  return -23.44 * Math.cos(2 * Math.PI / 365 * (day + 10));
}
export function sunDirectionAt({ hour = 12, day = 172, latitude = 39,
  north = 0 } = {}) {
  const phi = clamp(latitude, -90, 90) * DEG;
  const dec = solarDeclinationDeg(day) * DEG;
  const H = 15 * (hour - 12) * DEG;
  let x = -Math.cos(dec) * Math.sin(H);
  const y = Math.sin(phi) * Math.sin(dec)
    + Math.cos(phi) * Math.cos(dec) * Math.cos(H);
  let z = -(Math.sin(dec) * Math.cos(phi)
    - Math.cos(dec) * Math.sin(phi) * Math.cos(H));
  if (north) { // 罗盘整体旋转(顺时针,自上看)
    const c = Math.cos(north * DEG), s = Math.sin(north * DEG);
    const rx = x * c - z * s, rz = x * s + z * c;
    x = rx; z = rz;
  }
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}
export function moonDirectionAt(opts = {}) {
  // 简单对位近似(artistic):太阳时+12h、赤纬反号,不做月相。
  return sunDirectionAt({ ...opts, hour: (opts.hour ?? 12) + 12,
    day: ((opts.day ?? 172) + 182) % 365 });
}

// 光照因子(0-1 相对量,tuned;绝对强度归宿主 lighting/EV)。
export function lightingFactors(sunY, clouds = 0, fog = 0) {
  const daylight = smooth(-.12, .22, sunY);
  const cloudAtten = 1 - .82 * Math.pow(clamp01(clouds), 1.3);
  const fogAtten = 1 - .45 * clamp01(fog);
  const sunlight = clamp01(smooth(-.02, .35, sunY)
    * cloudAtten * fogAtten);
  const ambient = clamp01(daylight
    * (.32 + .5 * clamp01(clouds)) * (1 - .35 * clamp01(clouds))
    * fogAtten + .04 + Math.exp(-Math.pow((sunY - .015) / .085, 2)) * .16);
  const sunset = Math.exp(-Math.pow((sunY - .015) / .085, 2))
    * (1 - .6 * clamp01(clouds));
  const night = 1 - daylight;
  const moonlight = clamp01(night * (1 - .8 * clamp01(clouds)));
  // 地平线色(线性近似):昼/落日/夜三锚混合,云雾向灰收。
  const day = [.52, .64, .82], dusk = [.85, .42, .2],
    nightC = [.03, .045, .09];
  const grey = clamp01(clouds) * .55 + clamp01(fog) * .3;
  const horizon = [0, 1, 2].map(i => {
    let c = lerp(nightC[i], day[i], daylight);
    c = lerp(c, dusk[i], clamp01(sunset) * .75);
    const g = (day[0] + day[1] + day[2]) / 3 * (.35 + .65 * daylight);
    return lerp(c, g, clamp01(grey));
  });
  return { daylight, sunlight, ambient, sunset: clamp01(sunset),
    night, moonlight, horizon };
}

// ---- 雾:能见度/消光/有限路径积分(规格 §5) ----
export function visibilityFromFog(fog) {
  // 对数插值 20000m -> 80m(tuned 端点)
  return Math.exp(lerp(Math.log(20000), Math.log(80), clamp01(fog)));
}
export function fogDensityFromVisibility(visM) {
  // Koschmieder:2% 对比阈 beta=-ln(.02)/V (derived,1/m)
  return -Math.log(.02) / Math.max(visM, 1);
}
export function fogTransmission(distance, y0, y1, density, falloff = 0) {
  // rho(y)=density*exp(-falloff*y),y 沿段线性;解析段积分。
  const L = Math.max(0, distance);
  if (L === 0 || density <= 0) return 1;
  let tau;
  if (Math.abs(falloff) < 1e-6 || Math.abs(y1 - y0) < 1e-9) {
    tau = density * Math.exp(-falloff * y0) * L;
  } else {
    tau = density * L
      * (Math.exp(-falloff * y0) - Math.exp(-falloff * y1))
      / (falloff * (y1 - y0));
  }
  return Math.exp(-Math.max(0, tau));
}

// 双层空气剖面(localAir 机制):低层贴地雾+高层均匀霾,段积分
// 逐层解析求和。profile={layers:[{density,falloff,baseY}]},
// density 为 baseY 处消光 1/m。单雾纪律:与场景 FogExp2 二选一。
export function airProfile(fogOrState, lowY = 0) {
  const fog = typeof fogOrState === 'number' ? fogOrState
    : clamp01(fogOrState?.eff?.fog ?? fogOrState?.fog ?? 0);
  const beta = fogDensityFromVisibility(visibilityFromFog(fog));
  return { fog, layers: [
    { density: beta * .78, falloff: .045, baseY: lowY },
    { density: beta * .22, falloff: .004, baseY: lowY },
  ] };
}
export function mistDepth(distance, heightChange, density,
  falloff = 0, y0 = 0) {
  // 有限段光学深度 tau(非透射率):rho(y)=density*exp(-k*(y))
  const L = Math.max(0, distance);
  if (L === 0 || density <= 0) return 0;
  const y1 = y0 + heightChange;
  if (Math.abs(falloff) < 1e-6 || Math.abs(heightChange) < 1e-9)
    return density * Math.exp(-falloff * y0) * L;
  return Math.max(0, density * L
    * (Math.exp(-falloff * y0) - Math.exp(-falloff * y1))
    / (falloff * heightChange));
}
export function airTransmission(profile, distance, y0, y1) {
  let tau = 0;
  for (const L of profile.layers)
    tau += mistDepth(distance, y1 - y0, L.density, L.falloff,
      y0 - (L.baseY ?? 0));
  return Math.exp(-tau);
}
// 前向散射相位(Henyey-Greenstein 形状,g tuned)+空气色合成:
// surface/ambient/beam 为线性 RGB 数组,mu=cos(视线,光向),
// depth=光学深度,visibility=受光比例 0-1。
export function forwardPhase(mu, g = .55) {
  const d = 1 + g * g - 2 * g * clamp(mu, -1, 1);
  return (1 - g * g) / Math.pow(Math.max(d, 1e-4), 1.5) / 4;
}
export function airColour(surface, ambient, beam, mu, depth,
  visibility = 1) {
  const T = Math.exp(-Math.max(0, depth));
  const inscatter = (1 - T) * clamp01(visibility);
  const fwd = forwardPhase(mu);
  return [0, 1, 2].map(i => surface[i] * T
    + (ambient[i] * .55 + beam[i] * fwd) * inscatter);
}
// 太阳窗:朝太阳方向有限路径前向散射增亮因子(只加有限段)。
export function sunWindowFactor(mu, depth, visibility = 1) {
  return clamp01(forwardPhase(mu, .72) * (1 - Math.exp(
    -Math.max(0, depth))) * clamp01(visibility) * 1.4);
}
// 雷声到达(纯函数,无音频):声速 343 m/s(文档例 686m→2s),
// pan 由观察者右向量投影,距离软化高频/亮度因子。
export function thunderArrival(flash, observer = { x: 0, z: 0 },
  right = { x: 1, z: 0 }, at = 0) {
  const dx = flash.x - observer.x, dz = flash.z - observer.z;
  const distance = Math.hypot(dx, dz);
  const rl = Math.hypot(right.x, right.z) || 1;
  const pan = distance > 1e-6
    ? clamp((dx * right.x + dz * right.z) / rl / distance, -1, 1) : 0;
  const delay = distance / 343;
  return { distance, pan, delay, arrival: at + delay,
    strength: clamp01(flash.strength ?? .8),
    softness: clamp01(distance / 2400),
    level: clamp01((flash.strength ?? .8)
      * Math.exp(-distance / 1800)) };
}

// ---- 降水物理量(规格 §4) ----
export function dropTerminalVelocity(diameterM) {
  // Atlas 等雨滴终速近似(文献公式),d 米 -> m/s
  const d = clamp(diameterM, .0002, .006);
  return 9.65 - 10.3 * Math.exp(-600 * d);
}
export const streakLength = (speed, exposure = .015) =>
  Math.max(0, speed) * Math.max(0, exposure);

export const PRECIP_BUDGETS = {
  low:    { radius: 14, drops: 480,  flakes: 360,  contacts: 64,
            above: 9,  below: 5 },
  medium: { radius: 18, drops: 1400, flakes: 1000, contacts: 160,
            above: 10, below: 6 },
  high:   { radius: 22, drops: 2600, flakes: 1900, contacts: 280,
            above: 12, below: 7 },
};
export function precipBudget(quality = 'medium') {
  const b = PRECIP_BUDGETS[quality];
  if (!b) throw new Error('unknown precip quality: ' + quality);
  return { ...b };
}

// 解析粒子位置(CPU 镜像,着色器同公式):世界锚定环绕回填——
// 种子是世界平铺坐标,相机小步移动时粒子世界位置不变,只在
// 跨越体积边缘时回填到对侧(2026-12-18 修正:旧式图案随相机
// 平移)。seed4=[phase,r1,r2,r3];center 相机眼位。
// dropDiameters=[min,max] 米制滴径均匀采样(Atlas 终速+接触半径);
// season=3/'winter' 粉雪滞空更久(终速折减)。
export function precipParticleAt(seed4, time, { kind = 'rain',
  center = [0, 0, 0], budget = PRECIP_BUDGETS.medium,
  windX = 0, windZ = 0, dropDiameters = null, season = 0 } = {}) {
  const [phase, r1, r2, r3] = seed4;
  const R = budget.radius, H = budget.above + budget.below;
  const winter = season === 3 || season === 'winter';
  let diameter = null, fall;
  if (kind === 'rain' && dropDiameters) {
    diameter = lerp(clamp(dropDiameters[0], .0002, .006),
      clamp(dropDiameters[1], .0002, .006), r3);
    fall = dropTerminalVelocity(diameter);
  } else {
    fall = kind === 'rain' ? 7 + 3 * r3
      : (.7 + .8 * r3) * (winter ? .62 : 1);
  }
  const sway = kind === 'snow'
    ? Math.sin(time * (.9 + r1) + phase * 6.283) * .55 : 0;
  const wrap = (v, span) => ((v % span) + span) % span - span / 2;
  const couple = kind === 'snow' ? .85 : .45;
  const x = center[0] + wrap((r1 - .5) * 2 * R - center[0]
    + windX * couple * time + sway, 2 * R);
  const z = center[2] + wrap((r2 - .5) * 2 * R - center[2]
    + windZ * couple * time + sway * .6, 2 * R);
  const y = center[1] + budget.above
    - (((phase * H + fall * time) % H) + H) % H;
  return { pos: [x, y, z], fallSpeed: fall, diameter,
    radius: diameter ? diameter / 2 : .0012,
    vel: [windX * couple, -fall, windZ * couple] };
}
// 镜头离焦足迹(纯函数):薄透镜 CoC 半径 px。focus 焦点距 m,
// aperture 入瞳直径 m,height 靶高 px,maxRadius 上限 px。
// alpha 随足迹面积反比稀释(能量守恒近似,着色器同口径)。
export function lensBlurRadius(depth, { focus = 0, aperture = 0,
  height = 1080, maxRadius = 28 } = {}) {
  if (!(focus > 0) || !(aperture > 0) || !(depth > .05)) return 0;
  // 像距差近似:CoC 角半径 ≈ (aperture/2)*|1/focus-1/depth|,
  // 乘焦距像素(f≈height,54° 量级 tuned)得 px。
  const r = aperture * .5 * Math.abs(1 / focus - 1 / depth) * height;
  return clamp(r, 0, Math.max(0, maxRadius));
}

// ---- 云影场(CPU 纯函数,GLSL 同公式见 WEATHER_GLSL) ----
const hash2 = (x, y, seed) => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)
    + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function valueNoise2(x, y, seed = 1) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(
    lerp(hash2(xi, yi, seed), hash2(xi + 1, yi, seed), u),
    lerp(hash2(xi, yi + 1, seed), hash2(xi + 1, yi + 1, seed), u), v);
}
export function cloudShadowAt(x, z, { flow = [0, 0], clouds = 0,
  seed = 1, scale = 1 / 260 } = {}) {
  // 返回直射光遮蔽 0..clouds;采样坐标随 flow 平移(与云同源)。
  const sx = (x - flow[0]) * scale, sz = (z - flow[1]) * scale;
  const n = valueNoise2(sx, sz, seed) * .62
    + valueNoise2(sx * 2.7 + 13.1, sz * 2.7 + 7.7, seed + 5) * .38;
  const cover = smooth(1.02 - clamp01(clouds) * .85,
    1.28 - clamp01(clouds) * .85, n);
  return cover * clamp01(clouds) * .92;
}

// 本地雨胞场:移动噪声调制观察者处雨强(0.3..1 倍)。
export function rainCellFactor(x, z, { flow = [0, 0], seed = 1 } = {}) {
  const n = valueNoise2((x - flow[0]) / 420, (z - flow[1]) / 420,
    seed + 11);
  return .3 + .7 * smooth(.25, .8, n);
}

// ---- 湿面/积雪/彩虹参数(规格 §7) ----
export function wetSurfaceParams(wetness, baseRoughness = .85) {
  const w = clamp01(wetness);
  return { colorMul: 1 - .35 * w,
    roughness: lerp(baseRoughness, Math.min(baseRoughness, .28),
      w * .85),
    envMul: 1 + .9 * w };
}
export function snowCoverFactor(snowCover, normalY) {
  return clamp01(snowCover) * smooth(.45, .85, normalY);
}
export function rainbowFactor({ sunlight = 0, rain = 0, clouds = 0,
  viewDir = null, sunDir = null } = {}) {
  let geom = 1;
  if (viewDir && sunDir) {
    // 主虹在反日点 42 度锥面(derived 几何)
    const dot = -(viewDir[0] * sunDir[0] + viewDir[1] * sunDir[1]
      + viewDir[2] * sunDir[2]);
    const ang = Math.acos(clamp(dot, -1, 1)) / DEG;
    geom = Math.exp(-Math.pow((ang - 42) / 6, 2));
  }
  return clamp01(sunlight * clamp01(rain)
    * (1 - clamp01(clouds) * .8) * geom * 1.6);
}

// ---- 闪电通道(纯函数,规格 §6.2;age 秒,接触为 0) ----
export function lightningChannels(age, strength = 1) {
  const s = clamp01(strength);
  const leader = clamp01((age + .116) / .116);
  let bolt = 0;
  if (age >= 0) {
    bolt = Math.exp(-age / .045)
      + .55 * Math.exp(-Math.pow(age - .09, 2) / .0012)
      + .3 * Math.exp(-Math.pow(age - .21, 2) / .002);
    bolt = clamp01(bolt);
  }
  const impact = age >= 0 ? clamp01(Math.exp(-age / .12)) : 0;
  const afterglow = age >= 0 ? clamp01(Math.exp(-age / .5)) : 0;
  return { leader, bolt: bolt * s, returnStroke: bolt * s,
    impact: impact * s, afterglow: afterglow * s,
    charge: clamp01(bolt * .85 + afterglow * .3) * s };
}
// 分叉折线点(种子中点位移,原创):返回 [[x,y,z],...] 主干+支叉段表
export function lightningBoltPoints({ seed = 1, top = [0, 120, 0],
  ground = [0, 0, 0], segments = 18 } = {}) {
  const R = rng(seed * 7919 + 13);
  const height = Math.max(Math.abs(top[1] - ground[1]), 1);
  const pts = [top];
  let p = top;
  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    const spread = Math.min(14, height * .13)
      * Math.sin(Math.PI * t) * (1 - t * .4);
    p = [lerp(top[0], ground[0], t) + (R() * 2 - 1) * spread,
      lerp(top[1], ground[1], t),
      lerp(top[2], ground[2], t) + (R() * 2 - 1) * spread];
    if (i === segments) p = [...ground];
    pts.push(p);
  }
  const branches = [];
  for (let b = 0; b < 3; b++) {
    const at = 4 + Math.floor(R() * (segments - 7));
    let bp = pts[at];
    const bs = Math.min(26, height * .24);
    const dir = [(R() * 2 - 1) * bs,
      -(height * .16 + R() * height * .14),
      (R() * 2 - 1) * bs];
    const line = [bp];
    for (let i = 1; i <= 5; i++) {
      bp = [bp[0] + dir[0] / 5 + (R() * 2 - 1) * 3,
        bp[1] + dir[1] / 5, bp[2] + dir[2] / 5
        + (R() * 2 - 1) * 3];
      line.push(bp);
    }
    branches.push(line);
  }
  return { main: pts, branches };
}

// ---- 锋面可采样场(规格 §6.1,包络原创) ----
export function stormFrontPlan(o = {}) {
  const plan = {
    seed: o.seed ?? 1,
    direction: o.direction ?? 217,          // 度,去向方位
    duration: clamp(o.duration ?? 30, 8, 3600), // s
    span: Math.max(30, o.span ?? 3300),     // m,序列内推进距
    origin: { x: o.origin?.x ?? 0, z: o.origin?.z ?? 0 },
    width: Math.max(40, o.width ?? 700),    // m,雨带半宽量级
  };
  // 两次接触事件(相对序列起点秒,种子确定,不可变语义)
  plan.events = Object.freeze(stormFrontEvents(plan));
  return plan;
}
export function stormFrontEvents(plan) {
  const R = rng(plan.seed * 104729 + 3);
  return [.46 + R() * .06, .62 + R() * .08]
    .map(p => p * plan.duration);
}
// 锋面事件世界位置(种子确定):雨带中心附近横向偏移。
export function stormFrontEventAt(plan, index) {
  const te = stormFrontEvents(plan)[index];
  const R = rng(plan.seed * 15485863 + index * 97 + 5);
  const th = plan.direction * DEG;
  const dir = [Math.sin(th), -Math.cos(th)];
  const center = (clamp01(te / plan.duration) - .5) * plan.span;
  const cross = (R() * 2 - 1) * plan.width * .8;
  return { time: te,
    x: plan.origin.x + dir[0] * center - dir[1] * cross,
    z: plan.origin.z + dir[1] * center + dir[0] * cross,
    strength: .6 + R() * .4 };
}
export function sampleStormFront(plan, elapsed, x = plan.origin.x,
  z = plan.origin.z, out = {}) {
  const p = clamp01(elapsed / plan.duration);
  const th = plan.direction * DEG;
  const dir = [Math.sin(th), -Math.cos(th)]; // 去向单位向量(x,z)
  const rel = [x - plan.origin.x, z - plan.origin.z];
  const along = rel[0] * dir[0] + rel[1] * dir[1];
  const cross = -rel[0] * dir[1] + rel[1] * dir[0];
  // 雨带中心沿轴位置:序列内自 -span/2 推到 +span/2
  const center = (p - .5) * plan.span;
  const s = along - center; // >0 在雨带前方(未到达)
  const crossFade = Math.exp(-Math.pow(cross / (plan.span * .9), 2));
  const band = Math.exp(-Math.pow(s / plan.width, 2)) * crossFade;
  // 阵风锋在雨带前方约 0.35*width 处先行,随后短暂平静
  const gustFront = Math.exp(
    -Math.pow((s - plan.width * .55) / (plan.width * .4), 2));
  const weight = smooth(0, .06, p) * (1 - smooth(.94, 1, p));
  const gust = clamp01((gustFront * .95 + band * .55) * crossFade);
  const rain = clamp01(band * 1.05);
  const speed = 3 + 13 * gust;
  out.elapsed = elapsed;
  out.progress = p; out.phase = p * 30; out.weight = weight;
  out.rain = rain; out.gust = gust;
  out.spray = clamp01(rain * gust * 1.2);
  out.clouds = clamp01(.35 + .65 * Math.max(band, gustFront * .7));
  out.storm = clamp01(band * .9);
  out.windX = dir[0] * speed; out.windZ = dir[1] * speed;
  out.speed = speed; out.along = along; out.cross = cross;
  // 可命名特征(2026-12-18 盲评修复):s=距雨带中心带符号距离,
  // shelf=阵风锋搁架云邻近度(峰在雨带前方 0.22*width,非雨强本身;
  // front 与 rain 的区别在空间结构不在强度,呈现层据此画云墙)。
  out.s = s; out.edgeOffset = plan.width * .22;
  out.shelf = clamp01(Math.exp(
    -Math.pow((s - plan.width * .22) / (plan.width * .5), 2))
    * crossFade);
  out.bolt = 0;
  for (const te of stormFrontEvents(plan)) {
    const age = elapsed - te;
    if (age > -.116 && age < 1.2)
      out.bolt = Math.max(out.bolt,
        lightningChannels(age, 1).bolt * crossFade);
  }
  return out;
}

// 搁架云墙布局(纯函数,呈现层与单测同口径):云墙立在雨带
// 前缘 edge=center+0.22*width,云盖向后延伸 span*0.85 并向后
// 渐清(冷锋后部转晴);高度随 width 缩放并钳制,防小场景云墙
// 压顶/大场景薄片。weight=0 时呈现层整层关闭(bypass)。
export function frontWallLayout(plan, elapsed) {
  const p = clamp01(elapsed / plan.duration);
  const th = plan.direction * DEG;
  const dir = [Math.sin(th), -Math.cos(th)];
  const centerAlong = (p - .5) * plan.span;
  const edgeAlong = centerAlong + plan.width * .22;
  const baseY = clamp(plan.width * .06, 10, 42);
  const topY = baseY + clamp(plan.width * .38, 55, 160);
  return { weight: smooth(0, .06, p) * (1 - smooth(.94, 1, p)),
    progress: p, dir, centerAlong, edgeAlong,
    edgePos: [plan.origin.x + dir[0] * edgeAlong,
      plan.origin.z + dir[1] * edgeAlong],
    baseY, topY, halfSpan: clamp(plan.span * .75, 300, 1200),
    canopyBack: plan.span * .85 };
}

// 锋面树冠弯曲(CPU 镜像,STORM_GLSL 同口径):弯曲量 ∝
// heightFraction²,方向与雨带推进同源;返回世界 XZ 位移(米)。
export function stormBendAt(plan, elapsed, x, z,
  heightFraction = 1, treeHeight = 1, out = [0, 0]) {
  const s = sampleStormFront(plan, elapsed, x, z, {});
  const hf = clamp01(heightFraction);
  const amp = (s.gust * .16 + s.rain * .05) * s.weight
    * treeHeight * hf * hf;
  const th = plan.direction * DEG;
  out[0] = Math.sin(th) * amp; out[1] = -Math.cos(th) * amp;
  return out;
}
// storm uniform 打包:axis=(dirX,dirZ,originX,originZ),
// timing=(elapsed,duration,span,width);passage=null 时清零
// (宿主每帧调用,退出锋面不残留弯曲)。axis/timing 可为
// {x,y,z,w} 或 [4] 数组,就地写入返回。
export function writeStormUniforms(passage, plan, axis, timing) {
  const set = (v, a, b, c, d) => {
    if (Array.isArray(v)) { v[0] = a; v[1] = b; v[2] = c; v[3] = d; }
    else { v.x = a; v.y = b; v.z = c; v.w = d; }
    return v;
  };
  if (!passage || !plan) {
    set(axis, 0, 0, 0, 0); set(timing, 0, 0, 0, 0);
  } else {
    const th = plan.direction * DEG;
    set(axis, Math.sin(th), -Math.cos(th),
      plan.origin.x, plan.origin.z);
    set(timing, passage.elapsed ?? 0, plan.duration,
      plan.span, plan.width);
  }
  return { axis, timing };
}

// ---- 预报转移(确定性纯函数,季节概率表 tuned) ----
const FORECAST = {
  // [clear,fair,cloudy,fog,drizzle,rain,storm,snow] 季节基线
  summer: [.3, .3, .14, .03, .07, .1, .06, 0],
  spring: [.18, .3, .2, .06, .1, .11, .02, .03],
  autumn: [.12, .26, .24, .1, .1, .13, .03, .02],
  winter: [.14, .24, .24, .1, .04, .06, .01, .17],
};
export const SEASON_NAMES = ['summer', 'spring', 'autumn', 'winter'];
export function nextWeatherName({ season = 0, hour = 12,
  current = 'fair' } = {}, index = 0, seed = 1) {
  const name = typeof season === 'number'
    ? SEASON_NAMES[((season % 4) + 4) % 4] : season;
  const base = FORECAST[name] || FORECAST.summer;
  const names = Object.keys(WEATHER_PRESETS);
  const w = base.map((v, i) => {
    let x = v;
    if (names[i] === current) x *= 2.2;        // 持续性
    if (names[i] === 'fog' && hour > 9 && hour < 17) x *= .35;
    if (names[i] === 'storm' && hour > 12 && hour < 20) x *= 1.7;
    return x;
  });
  const total = w.reduce((a, b) => a + b, 0);
  let r = hash2(index | 0, seed | 0, 977) * total;
  for (let i = 0; i < names.length; i++) {
    r -= w[i];
    if (r <= 0) return names[i];
  }
  return names[names.length - 1];
}

// ---- 状态机(规格 §1/§8:单一状态源,复用对象零分配) ----
export function createWeatherState(o = {}) {
  const presetName = typeof o.preset === 'string'
    ? o.preset : 'fair';
  const goal = clampGoal({ ...weatherPreset(presetName),
    ...(typeof o.preset === 'object' ? o.preset : {}) });
  const st = {
    seed: o.seed ?? 1,
    time: 0,
    hour: ((o.hour ?? 17.667) % 24 + 24) % 24,
    day: ((Math.round(o.day ?? 225) - 1) % 365 + 365) % 365 + 1,
    latitude: clamp(o.latitude ?? 39, -90, 90),
    north: o.north ?? 0,
    season: o.season ?? 0,
    direction: o.direction ?? 249,
    timeScale: Math.max(0, o.timeScale ?? 1),
    transition: Math.max(0, o.transition ?? 3),
    forecastEvery: o.forecastEvery ?? 0,
    localRain: !!o.localRain,
    flashes: o.flashes !== false,
    onLightning: o.onLightning || null,
    preset: presetName,
    goal, base: { ...goal }, eff: { ...goal },
    wetness: 0, fabric: 0, leafWater: 0, snowCover: 0,
    gust: 0, windX: 0, windZ: 0, wind: 0,
    flow: [0, 0], airTravel: 0,
    sun: [0, 1, 0], moon: [0, -1, 0],
    sunlight: 0, ambient: 0, daylight: 0, moonlight: 0,
    sunset: 0, night: 0, horizon: [0, 0, 0], tint: [1, 1, 1],
    visibility: 20000, fogDensity: 0, rainbow: 0,
    // 可见水滴柱(宿主可设,雨后滞留慢衰减;天空侧乘阳光)
    rainbowColumn: clamp01(o.rainbow ?? 0),
    charge: 0, flash: null, strike: null,
    frontPlan: o.stormFront || null, frontElapsed: 0,
    passage: null, front: 0,
    observer: { x: 0, z: 0 },
    _rng: rng((o.seed ?? 1) * 2654435761 % 4294967296),
    _strikeId: 0, _forecastIdx: 0, _forecastAt: 0,
    _coolUntil: 0, _frontFired: 0,
  };
  refreshDerived(st);
  return st;
}
export function setWeatherGoal(st, nameOrPatch, { immediate = false }
  = {}) {
  if (typeof nameOrPatch === 'string') {
    st.goal = clampGoal(weatherPreset(nameOrPatch));
    st.preset = nameOrPatch;
  } else {
    st.goal = clampGoal({ ...st.goal, ...nameOrPatch });
    st.preset = 'custom';
  }
  st.frontPlan = null; st.passage = null; // 手动接管取消锋面
  if (immediate) {
    st.base = { ...st.goal };
    st.eff = { ...st.base }; // eff 同步,历史通道不动
    refreshDerived(st);
  }
  return st;
}
export function setStormFront(st, plan) {
  st.frontPlan = plan || null;
  st.frontElapsed = 0;
  st._frontFired = 0;
  if (!plan) st.passage = null;
  return st;
}
// 即时改风向(不旋转/瞬移云场,flow 积分连续)/太阳时(不滚日)
export function setWeatherDirection(st, degrees) {
  st.direction = ((degrees % 360) + 360) % 360;
  refreshDerived(st);
  return st;
}
export function setWeatherHour(st, hour) {
  st.hour = ((hour % 24) + 24) % 24;
  refreshDerived(st);
  return st;
}
export function setRainbowColumn(st, v) {
  st.rainbowColumn = clamp01(v);
  refreshDerived(st);
  return st;
}
// 宿主/测试注入一次闪电(事件通道同自动触发)
export function createStrike(st, { age = -.116, strength = 1,
  x = null, z = null, atTime = null } = {}) {
  const R = st._rng;
  const sx = x ?? st.observer.x + (R() * 2 - 1) * 420;
  const sz = z ?? st.observer.z - 180 - R() * 420;
  st.strike = { id: ++st._strikeId,
    time: atTime ?? (st.time + age),
    age, strength: clamp01(strength),
    source: { x: sx, y: 0, z: sz }, cloudY: 115,
    cloudX: sx + (R() * 2 - 1) * 60, cloudZ: sz + (R() * 2 - 1) * 60,
    ...lightningChannels(age, strength) };
  st.flash = { id: st.strike.id, time: st.strike.time,
    x: sx, y: 0, z: sz, strength: st.strike.strength };
  if (st.onLightning) st.onLightning({ ...st.flash });
  return st.strike;
}
function refreshDerived(st) {
  st.sun = sunDirectionAt(st);
  st.moon = moonDirectionAt(st);
  const lf = lightingFactors(st.sun[1], st.eff.clouds, st.eff.fog);
  Object.assign(st, { sunlight: lf.sunlight, ambient: lf.ambient,
    daylight: lf.daylight, moonlight: lf.moonlight,
    sunset: lf.sunset, night: lf.night, horizon: lf.horizon,
    tint: lf.horizon });
  st.visibility = visibilityFromFog(st.eff.fog);
  st.fogDensity = fogDensityFromVisibility(st.visibility);
  // 彩虹=水滴柱×阳光×云抑制(柱由雨补充/宿主设定,慢衰减滞留)
  st.rainbow = clamp01(st.rainbowColumn * st.sunlight
    * (1 - st.eff.clouds * .8) * 1.6);
  const th = st.direction * DEG;
  const ground = st.eff.speed * (.5 + .25 * st.gust)
    * (1 + .35 * st.eff.storm * st.gust);
  st.windX = Math.sin(th) * ground;
  st.windZ = -Math.cos(th) * ground;
  st.wind = clamp01(st.gust * (0.5 + st.eff.speed / 16)) * 2;
  st.front = clamp01(st.eff.rain * .7 + st.eff.clouds * .3);
}
const approach = (cur, target, tau, dt) =>
  tau <= 0 ? target : target + (cur - target) * Math.exp(-dt / tau);

export function stepWeather(st, dt, observer = null) {
  if (!(dt >= 0) || !Number.isFinite(dt))
    throw new RangeError('stepWeather dt must be finite >=0: ' + dt);
  dt = Math.min(dt, 86400);
  if (observer) {
    if (!Number.isFinite(observer.x) || !Number.isFinite(observer.z))
      throw new RangeError('observer x/z must be finite');
    st.observer = { x: observer.x, z: observer.z };
  }
  // 预报(确定性转移;锋面期间背景预报照走)
  if (st.forecastEvery >= 1 && dt > 0) {
    st._forecastAt += dt;
    while (st._forecastAt >= st.forecastEvery) {
      st._forecastAt -= st.forecastEvery;
      const keepFront = st.frontPlan;
      const name = nextWeatherName(st, ++st._forecastIdx, st.seed);
      st.goal = clampGoal(weatherPreset(name));
      st.preset = name;
      st.frontPlan = keepFront;
    }
  }
  // 控制通道指数趋近(解析,帧率无关)
  for (const k of WEATHER_CHANNELS)
    st.base[k] = approach(st.base[k], st.goal[k], st.transition, dt);
  // 锋面混合
  if (st.frontPlan) {
    st.frontElapsed += dt;
    const s = sampleStormFront(st.frontPlan, st.frontElapsed,
      st.observer.x, st.observer.z, st.passage || {});
    st.passage = s;
    const w = s.weight;
    st.eff = {
      clouds: lerp(st.base.clouds, s.clouds, w),
      rain: lerp(st.base.rain, s.rain, w),
      snow: st.base.snow * (1 - w),
      fog: clamp01(st.base.fog + w * .18 * s.rain),
      storm: lerp(st.base.storm, s.storm, w),
      speed: lerp(st.base.speed, s.speed, w),
    };
    if (s.progress >= 1) { st.frontPlan = null; st.passage = null; }
  } else {
    st.eff = { ...st.base };
    st.passage = null;
  }
  if (st.localRain && st.eff.rain > 0)
    st.eff.rain *= rainCellFactor(st.observer.x, st.observer.z,
      { flow: st.flow, seed: st.seed });
  // 时钟与阵风(解析,种子确定)
  st.time += dt;
  const solarDt = dt * st.timeScale;
  st.hour += solarDt / 3600;
  while (st.hour >= 24) { st.hour -= 24; st.day = st.day % 365 + 1; }
  const t = st.time, ph = (st.seed % 97) * 1.37;
  st.gust = clamp01(.5 + .32 * Math.sin(t * .37 + ph)
    + .18 * Math.sin(t * 1.13 + ph * 2.1)
    + .25 * st.eff.storm * Math.sin(t * .53 + ph * .7));
  refreshDerived(st);
  // flow 积分(云层风速,改向不跳变)
  const th = st.direction * DEG;
  st.flow[0] += Math.sin(th) * st.eff.speed * dt;
  st.flow[1] += -Math.cos(th) * st.eff.speed * dt;
  st.airTravel += st.eff.speed * dt;
  // 历史通道:湿快干慢(非对称 tau,tuned)
  const hist = (cur, target, tauWet, tauDry) =>
    approach(cur, target, target > cur ? tauWet : tauDry, dt);
  st.wetness = hist(st.wetness, clamp01(st.eff.rain * 1.15), 45, 240);
  st.fabric = hist(st.fabric, clamp01(st.eff.rain), 90, 600);
  st.leafWater = hist(st.leafWater, clamp01(st.eff.rain * 1.2),
    20, 180);
  const meltTau = st.eff.rain > .3 ? 140 : 420;
  st.snowCover = hist(st.snowCover, clamp01(st.eff.snow * 1.1),
    180, meltTau);
  // 水滴柱:雨中补充(τ60),雨停慢散(τ300)——雨后虹滞留
  st.rainbowColumn = hist(st.rainbowColumn,
    clamp01(st.eff.rain * 1.1), 60, 300);
  refreshDerived(st);
  // 闪电:事件步长契约 dt<=0.25,大跳变不积压
  if (st.strike) {
    st.strike.age += dt;
    Object.assign(st.strike,
      lightningChannels(st.strike.age, st.strike.strength));
    if (st.strike.age > 1.6) st.strike = null;
  }
  // 锋面接触事件进同一事件通道(回调绝对时间+递增 id);
  // 一步跨多事件只报最近一个,age>1.6 不补发(不积压雷声)。
  if (st.frontPlan && st.flashes) {
    const evs = stormFrontEvents(st.frontPlan);
    let latest = -1;
    for (let i = st._frontFired; i < evs.length; i++)
      if (st.frontElapsed >= evs[i]) latest = i;
    if (latest >= 0) {
      st._frontFired = latest + 1;
      const age = st.frontElapsed - evs[latest];
      if (age <= 1.6 && !st.strike) {
        const at = stormFrontEventAt(st.frontPlan, latest);
        createStrike(st, { age, strength: at.strength,
          x: at.x, z: at.z, atTime: st.time - age });
        st._coolUntil = Math.max(st._coolUntil, st.time + 2.5);
      }
    }
  } else if (st.frontPlan) {
    // flashes=false:事件同关,只推进已消费计数
    const evs = stormFrontEvents(st.frontPlan);
    while (st._frontFired < evs.length
      && st.frontElapsed >= evs[st._frontFired]) st._frontFired++;
  }
  if (st.flashes && dt > 0 && dt <= .25 && !st.strike
    && st.eff.storm > .25 && st.time >= st._coolUntil) {
    const rate = Math.pow(st.eff.storm, 2) * .22; // /s tuned
    if (st._rng() < rate * dt) {
      createStrike(st, { strength: .55 + st._rng() * .45 });
      st._coolUntil = st.time + 2.5 + st._rng() * 6;
    }
  }
  st.charge = st.strike ? st.strike.charge
    : (st.passage ? st.passage.bolt * .8 : 0);
  return st;
}
export function weatherAudit(st) {
  const chans = {};
  let finite = true, inRange = true;
  for (const k of WEATHER_CHANNELS) {
    chans[k] = st.eff[k];
    if (!Number.isFinite(st.eff[k])) finite = false;
    if (k !== 'speed' && (st.eff[k] < 0 || st.eff[k] > 1))
      inRange = false;
  }
  const sunLen = Math.hypot(...st.sun);
  return { preset: st.preset, time: st.time, hour: st.hour,
    channels: chans, wetness: st.wetness, snowCover: st.snowCover,
    gust: st.gust, windX: st.windX, windZ: st.windZ,
    sunlight: st.sunlight, ambient: st.ambient,
    visibility: st.visibility, charge: st.charge,
    sunUnit: Math.abs(sunLen - 1) < 1e-9, finite, inRange,
    passage: st.passage ? { progress: st.passage.progress,
      rain: st.passage.rain, weight: st.passage.weight } : null };
}

// 宿主场景参数(纯函数):雾/天空覆盖/光强乘子,apply 归宿主。
export function weatherSceneParams(st) {
  const e = st.eff;
  // 2026-12-18 盲评修复:雾天天空/云色与雾色同源收敛(fogAmt),
  // 旧式云影 .37 vs 雾白地平线 .85 硬切;锋面时天空基底转亮
  // 破云(frontW),暗部交给搁架云墙空间结构,防 front=rain。
  const fogAmt = smooth(.25, .85, e.fog);
  const frontW = clamp01(st.passage?.weight ?? 0);
  const disp = st.horizon.map(c =>
    Math.pow(clamp(c, 0, 1.2), 1 / 2.2));
  return {
    fogDensity: st.fogDensity,
    // 雾色与地平线同源;浓雾时系数 .72→.95 与天空 hor 接缝
    fogColor: st.horizon.map(c => c * lerp(.72, .95, fogAmt)),
    visibility: st.visibility,
    skyOverrides: {
      // 天空色随云/雾灰化:horizon 线性近似转 display 喂
      // skybox(pow2.2 输出约定);晴空顶色留灰化地板防纯蓝过饱和
      ...(() => {
        const greyAmt = clamp01(e.clouds * .7 + e.fog * .85);
        const topBase = [lerp(.012, .22, st.daylight),
          lerp(.025, .38, st.daylight), lerp(.085, .62, st.daylight)];
        const mixG = (base, f, floor = 0) => base.map((c, i) =>
          clamp(lerp(c, disp[i] * f, Math.max(greyAmt, floor)),
            0, 1.05));
        const clearFloor = .35 * st.daylight * (1 - e.clouds);
        return { top: mixG(topBase,
            Math.max(lerp(.72, .98, fogAmt), .72 + .23 * frontW),
            clearFloor),
          mid: mixG(topBase.map(c => c * 1.5 + .08),
            Math.max(lerp(.88, 1.02, fogAmt), .88 + .17 * frontW),
            clearFloor * .6),
          hor: disp.map(c => clamp(c * 1.04, 0, 1.05)),
          low: disp.map(c => clamp(c * .82, 0, 1)) };
      })(),
      coverage: clamp(.64 - .47 * e.clouds + .10 * frontW, .1, .78),
      cloudAlpha: clamp((.5 + .5 * e.clouds)
        * (1 - .55 * fogAmt) * (1 - .18 * frontW), 0, 1),
      stars: clamp01(st.night * (1 - e.clouds) * 1.2),
      milkyWay: clamp01(st.night * (1 - e.clouds) * .6),
      discGain: 1.6 * clamp01(st.sunlight * 1.6 + st.moonlight * .5)
        * (1 - .7 * fogAmt),
      // 云受光/云影向雾色收敛:浓雾云层溶进雾,无暗云压白地
      cloudLit: [0, 1, 2].map(i => clamp(lerp(
        .25 + .8 * st.sunlight + st.horizon[i] * .25,
        disp[i] * 1.0, fogAmt * .85), 0, 1.1)),
      cloudShadow: [0, 1, 2].map(i => clamp(lerp(
        .1 + .45 * st.ambient + st.horizon[i] * .2,
        disp[i] * .92, fogAmt * .85), 0, 1.0)),
    },
    keyMul: clamp(.06 + 1.05 * st.sunlight + st.moonlight * .22
      + st.charge * .9, 0, 2.2),
    fillMul: clamp(.25 + 1.1 * st.ambient + st.charge * .8, 0, 2.2),
    // 黄昏曝光补偿:旧式地面主体过暗(盲评 dusk 主体 3)
    exposureMul: clamp(.72 + .38 * st.daylight + .16 * st.sunset
      + st.charge * .25, .5, 1.5),
    wet: wetSurfaceParams(st.wetness),
  };
}

// ---- 叶面径流珠滴池(纯函数核,无渲染依赖) ----
// leaves:[{surface(u,v,out),area?,visibility?}],u 横叶 v 茎→尖。
// 机制:直接雨按投影面积生珠、切向重力滑移(小珠钉扎)、
// 同叶合并(体积守恒)、边缘滴落转飞行、干空气 r² 蒸发、
// intercept 线段截获。简化声明:uv 空间滑移近似、网格最近点
// 截获,非逐三角形扫掠;目标 1-40 叶特写级。
export function createLeafRunoff(o = {}) {
  const leaves = o.leaves || [];
  const capacity = Math.max(1, o.capacity ?? 256);
  const groundAt = o.groundAt || (() => 0);
  const directRain = o.directRain !== false;
  const onImpact = o.onImpact || null;
  let R = rng((o.seed ?? 1) * 2654435761 % 4294967296);
  const drops = [];
  let nextId = 1, time = 0;
  const stats = { time: 0, count: 0, attached: 0, flying: 0,
    spawned: 0, merged: 0, dripped: 0, caught: 0, landed: 0,
    evaporated: 0, escaped: 0, overflow: 0 };
  const surf = (leaf, u, v) => {
    const out = { x: 0, y: 0, z: 0 };
    leaf.surface(clamp01(u), clamp01(v), out);
    return out;
  };
  function frame(leaf, u, v) {
    const e = .02, p = surf(leaf, u, v);
    const pu = surf(leaf, u + e, v), pv = surf(leaf, u, v + e);
    const tu = [(pu.x - p.x) / e, (pu.y - p.y) / e,
      (pu.z - p.z) / e];
    const tv = [(pv.x - p.x) / e, (pv.y - p.y) / e,
      (pv.z - p.z) / e];
    let n = [tu[1] * tv[2] - tu[2] * tv[1],
      tu[2] * tv[0] - tu[0] * tv[2], tu[0] * tv[1] - tu[1] * tv[0]];
    const nl = Math.hypot(...n) || 1;
    n = n.map(c => c / nl);
    if (n[1] < 0) n = n.map(c => -c);
    return { p, tu, tv, n,
      lu: Math.hypot(...tu) || 1e-6, lv: Math.hypot(...tv) || 1e-6 };
  }
  function place(d) {
    if (d.flying) return;
    const f = frame(leaves[d.leaf], d.u, d.v);
    d.x = f.p.x + f.n[0] * d.radius * .58;
    d.y = f.p.y + f.n[1] * d.radius * .58;
    d.z = f.p.z + f.n[2] * d.radius * .58;
    d.nx = f.n[0]; d.ny = f.n[1]; d.nz = f.n[2];
    d._f = f;
  }
  function addDrop(leafIndex, u, v, radius = .001) {
    if (drops.length >= capacity) { stats.overflow++; return null; }
    const d = { id: nextId++, leaf: leafIndex, u, v,
      radius: clamp(radius, .0002, .01), x: 0, y: 0, z: 0,
      nx: 0, ny: 1, nz: 0, flying: false,
      vx: 0, vy: 0, vz: 0, vu: 0, vv: 0, speed: 0, age: 0 };
    place(d); drops.push(d); stats.spawned++;
    return d;
  }
  function intercept(x0, y0, z0, x1, y1, z1, radius = .001,
    end = 1) {
    // 粗网格最近点:段上采样 vs 叶面网格,阈值=滴径+容差
    let best = null;
    for (let li = 0; li < leaves.length; li++) {
      if ((leaves[li].visibility ?? 1) <= 0) continue;
      for (let iu = 0; iu <= 6; iu++) for (let iv = 0; iv <= 10; iv++) {
        const u = iu / 6, v = iv / 10;
        const p = surf(leaves[li], u, v);
        // 解析点-段距离(段截到 end 比例)
        const ex = lerp(x0, x1, clamp01(end)) - x0,
          ey = lerp(y0, y1, clamp01(end)) - y0,
          ez = lerp(z0, z1, clamp01(end)) - z0;
        const len2 = ex * ex + ey * ey + ez * ez || 1e-12;
        const t = clamp(((p.x - x0) * ex + (p.y - y0) * ey
          + (p.z - z0) * ez) / len2, 0, 1);
        const dx = x0 + ex * t - p.x, dy = y0 + ey * t - p.y,
          dz = z0 + ez * t - p.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (!best || d2 < best.d2) best = { d2, li, u, v };
      }
    }
    if (best) { // 局部精修 uv(网格间距远大于滴径)
      let { li, u, v } = best, step = .09;
      const dist2 = (uu, vv) => {
        const p = surf(leaves[li], uu, vv);
        const ex = lerp(x0, x1, clamp01(end)) - x0,
          ey = lerp(y0, y1, clamp01(end)) - y0,
          ez = lerp(z0, z1, clamp01(end)) - z0;
        const len2 = ex * ex + ey * ey + ez * ez || 1e-12;
        const t = clamp(((p.x - x0) * ex + (p.y - y0) * ey
          + (p.z - z0) * ez) / len2, 0, 1);
        return (x0 + ex * t - p.x) ** 2 + (y0 + ey * t - p.y) ** 2
          + (z0 + ez * t - p.z) ** 2;
      };
      let bd = dist2(u, v);
      for (let it = 0; it < 40 && step > .001; it++) {
        let improved = false;
        for (const [du, dv] of [[step,0],[-step,0],[0,step],[0,-step]]) {
          const uu = clamp01(u + du), vv = clamp01(v + dv);
          const d2 = dist2(uu, vv);
          if (d2 < bd) { bd = d2; u = uu; v = vv; improved = true; }
        }
        if (!improved) step *= .5;
      }
      best = { d2: bd, li, u, v };
    }
    if (!best || best.d2 > Math.pow(radius + .012, 2)) return false;
    const d = addDrop(best.li, best.u, best.v, Math.max(radius, .0008));
    if (!d) return true; // 满池仍截获(overflow 已计)
    stats.caught++;
    if (onImpact) onImpact({ ...d }, best.li);
    return true;
  }
  function substep(w, dt) {
    const rain = clamp01(w.rain ?? 0);
    const leafWater = clamp01(w.leafWater ?? w.wetness ?? rain);
    // 直接雨生珠:率 ∝ 雨强×面积×可见度(细雨补生)
    if (directRain && rain > 0) {
      for (let li = 0; li < leaves.length; li++) {
        const leaf = leaves[li];
        const area = leaf.area ?? .01;
        const rate = rain * area * 2600
          * clamp01(leaf.visibility ?? 1);
        let n = rate * dt;
        while (n > 0) {
          if (R() < Math.min(n, 1))
            addDrop(li, R(), Math.pow(R(), .7), .0007 + R() * .0009);
          n -= 1;
        }
      }
    }
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.age += dt;
      if (d.flying) {
        d.vy -= 9.81 * dt;
        d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
        const g = groundAt(d.x, d.z);
        if (g != null && Number.isFinite(g) && d.y - d.radius <= g) {
          d.y = g + d.radius; stats.landed++;
          if (onImpact) onImpact({ ...d }, -1);
          drops.splice(i, 1);
        } else if (d.age > 4) { stats.escaped++; drops.splice(i, 1); }
        continue;
      }
      // 生长(叶面水膜汇入)与蒸发(r² 线性衰减)
      const grow = leafWater * rain * .0016 * dt;
      let r2 = d.radius * d.radius + grow * d.radius;
      if (rain < .05) r2 -= (1 - leafWater) * 2.2e-9 * dt * 60;
      d.radius = Math.sqrt(Math.max(r2, 0));
      if (d.radius < .00025) {
        stats.evaporated++; drops.splice(i, 1); continue;
      }
      place(d);
      const f = d._f;
      // 切向重力: g_t = g - (g·n)n,g=(0,-9.81,0)
      const gn = -9.81 * f.n[1];
      const gt = [0 - gn * f.n[0], -9.81 - gn * f.n[1],
        0 - gn * f.n[2]];
      const pin = .0016; // 钉扎阈:小珠表面张力锁住
      if (d.radius > pin) {
        const drive = (d.radius - pin) / pin;
        d.vu += (gt[0] * f.tu[0] + gt[1] * f.tu[1]
          + gt[2] * f.tu[2]) / (f.lu * f.lu) * dt * drive * .35;
        d.vv += (gt[0] * f.tv[0] + gt[1] * f.tv[1]
          + gt[2] * f.tv[2]) / (f.lv * f.lv) * dt * drive * .35;
      }
      const damp = Math.exp(-dt * 6);
      d.vu *= damp; d.vv *= damp;
      d.u += d.vu * dt; d.v += d.vv * dt;
      d.speed = Math.hypot(d.vu * f.lu, d.vv * f.lv);
      if (d.v >= 1 || d.u < 0 || d.u > 1 || d.v < 0) {
        // 边缘滴落:转飞行,初速沿切向+风
        d.flying = true; d.age = 0;
        d.vx = f.tv[0] * d.vv + f.tu[0] * d.vu + (w.windX ?? 0) * .3;
        d.vy = f.tv[1] * d.vv + f.tu[1] * d.vu - .05;
        d.vz = f.tv[2] * d.vv + f.tu[2] * d.vu + (w.windZ ?? 0) * .3;
        d.leaf = -1; stats.dripped++;
      }
    }
    // 合并:同叶近距体积守恒(成对,O(n²) 限小池)
    for (let i = 0; i < drops.length; i++) {
      const a = drops[i];
      if (a.flying) continue;
      for (let j = drops.length - 1; j > i; j--) {
        const b = drops[j];
        if (b.flying || b.leaf !== a.leaf) continue;
        const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
        if (dx * dx + dy * dy + dz * dz
          < Math.pow(a.radius + b.radius, 2) * 1.44) {
          const va = a.radius ** 3, vb = b.radius ** 3;
          a.u = (a.u * va + b.u * vb) / (va + vb);
          a.v = (a.v * va + b.v * vb) / (va + vb);
          a.radius = Math.cbrt(va + vb);
          drops.splice(j, 1); stats.merged++;
        }
      }
      place(a);
    }
  }
  return {
    drops, stats,
    get count() { return drops.length; },
    addDrop, intercept,
    reset() {
      drops.length = 0; time = 0; nextId = 1;
      R = rng((o.seed ?? 1) * 2654435761 % 4294967296);
      for (const k of Object.keys(stats)) stats[k] = 0;
    },
    update(w = {}, dt = 0) {
      if (!(dt > 0)) return stats;
      let remain = Math.min(dt, .1);
      time += remain;
      while (remain > 1e-9) {
        const h = Math.min(remain, 1 / 60);
        substep(w, h); remain -= h;
      }
      stats.time = time; stats.count = drops.length;
      stats.attached = drops.filter(d => !d.flying).length;
      stats.flying = stats.count - stats.attached;
      return stats;
    },
  };
}

// ---- GLSL 片段(宿主材质注入:云影+高度雾,原创公式) ----
export const WEATHER_GLSL = /* glsl */`
float wfHash(vec2 p, float seed){
  return fract(sin(dot(p + seed, vec2(127.1, 311.7))) * 43758.5453);
}
float wfNoise(vec2 p, float seed){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wfHash(i, seed), wfHash(i + vec2(1, 0), seed), f.x),
    mix(wfHash(i + vec2(0, 1), seed),
      wfHash(i + vec2(1, 1), seed), f.x), f.y);
}
// 直射光云影遮蔽 0..clouds;flow 为风位移积分(米),与云同源。
float wfCloudShadow(vec2 worldXZ, vec2 flow, float clouds, float seed){
  vec2 p = (worldXZ - flow) / 260.0;
  float n = wfNoise(p, seed) * 0.62
    + wfNoise(p * 2.7 + vec2(13.1, 7.7), seed + 5.0) * 0.38;
  float cover = smoothstep(1.02 - clouds * 0.85,
    1.28 - clouds * 0.85, n);
  return cover * clouds * 0.92;
}
// 高度雾有限路径透射率:密度 rho0*exp(-k*y),段解析积分。
float wfFogTransmission(float dist, float y0, float y1,
  float density, float falloff){
  if (dist <= 0.0 || density <= 0.0) return 1.0;
  float tau;
  if (abs(falloff) < 1e-6 || abs(y1 - y0) < 1e-9)
    tau = density * exp(-falloff * y0) * dist;
  else
    tau = density * dist
      * (exp(-falloff * y0) - exp(-falloff * y1))
      / (falloff * (y1 - y0));
  return exp(-max(tau, 0.0));
}
// 有限段光学深度(localAir):heightChange 带符号,y0 相对层基面。
float wfMistDepth(float dist, float heightChange, float density,
  float falloff, float y0){
  if (dist <= 0.0 || density <= 0.0) return 0.0;
  float y1 = y0 + heightChange;
  if (abs(falloff) < 1e-6 || abs(heightChange) < 1e-9)
    return density * exp(-falloff * y0) * dist;
  return max(density * dist
    * (exp(-falloff * y0) - exp(-falloff * y1))
    / (falloff * heightChange), 0.0);
}
float wfForwardPhase(float mu, float g){
  float d = 1.0 + g * g - 2.0 * g * clamp(mu, -1.0, 1.0);
  return (1.0 - g * g) / pow(max(d, 1e-4), 1.5) * 0.25;
}
// 空气色合成:mu=cos(视线,光向),depth 光学深度,
// visibility 受光比例;单雾纪律,勿与场景 FogExp2 叠加同段。
vec3 wfAirColour(vec3 surface, vec3 ambient, vec3 beam, float mu,
  float depth, float visibility){
  float T = exp(-max(depth, 0.0));
  float ins = (1.0 - T) * clamp(visibility, 0.0, 1.0);
  return surface * T
    + (ambient * 0.55 + beam * wfForwardPhase(mu, 0.55)) * ins;
}
float wfSunWindow(float mu, float depth, float visibility){
  return clamp(wfForwardPhase(mu, 0.72)
    * (1.0 - exp(-max(depth, 0.0)))
    * clamp(visibility, 0.0, 1.0) * 1.4, 0.0, 1.0);
}
// 湿面水膜(rainSkin 机制,原创):chart 为贴合静止表面的米制
// 二维坐标,wetness 0 返回原色;须在一致控制流调用(用导数)。
// 菲涅耳水膜高光+细胞珠滴闪点,不写深度不改径流状态。
vec3 wfRainSkin(vec3 rgb, vec2 chart, vec3 n, vec3 view,
  vec3 sunDir, vec3 sunCol, vec3 skyCol, float wetness){
  float w = clamp(wetness, 0.0, 1.0);
  if (w <= 0.001) return rgb;
  vec3 N = normalize(n), V = normalize(view);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 dark = rgb * (1.0 - 0.35 * w);
  vec3 film = skyCol * (0.04 + 0.5 * fres) * w;
  vec3 H = normalize(V + normalize(sunDir));
  float spec = pow(max(dot(N, H), 0.0), 90.0) * w;
  vec2 cell = floor(chart * 140.0);
  float bead = step(0.93, wfHash(cell, 7.0))
    * pow(max(dot(N, H), 0.0), 240.0) * w * 2.0;
  return mix(rgb, dark + film + sunCol * (spec + bead), w);
}
`;
// 锋面顶点弯曲片段:宿主声明 uniform vec4 stormAxis/stormTiming
// 并每帧 writeStormUniforms 写入(passage 空时清零)。
// vertex.xz += stormBend(root.xz) * treeHeight * hf * hf;
export const STORM_GLSL = /* glsl */`
uniform vec4 stormAxis;   // dirX,dirZ,originX,originZ
uniform vec4 stormTiming; // elapsed,duration,span,width
vec2 stormCell(vec2 worldXZ){
  vec2 rel = worldXZ - stormAxis.zw;
  float along = dot(rel, stormAxis.xy);
  float cross = dot(rel, vec2(-stormAxis.y, stormAxis.x));
  float p = stormTiming.y > 0.0
    ? clamp(stormTiming.x / stormTiming.y, 0.0, 1.0) : 0.0;
  float center = (p - 0.5) * stormTiming.z;
  return vec2(along - center, cross);
}
float stormRain(vec2 worldXZ){
  if (stormTiming.y <= 0.0) return 0.0;
  vec2 c = stormCell(worldXZ);
  float band = exp(-pow(c.x / stormTiming.w, 2.0))
    * exp(-pow(c.y / (stormTiming.z * 0.9), 2.0));
  float p = clamp(stormTiming.x / stormTiming.y, 0.0, 1.0);
  float weight = smoothstep(0.0, 0.06, p)
    * (1.0 - smoothstep(0.94, 1.0, p));
  return clamp(band * 1.05, 0.0, 1.0) * weight;
}
vec2 stormBend(vec2 rootXZ){
  if (stormTiming.y <= 0.0) return vec2(0.0);
  vec2 c = stormCell(rootXZ);
  float gustFront = exp(-pow((c.x - stormTiming.w * 0.55)
    / (stormTiming.w * 0.4), 2.0));
  float band = exp(-pow(c.x / stormTiming.w, 2.0));
  float gust = clamp(gustFront * 0.95 + band * 0.55, 0.0, 1.0);
  float p = clamp(stormTiming.x / stormTiming.y, 0.0, 1.0);
  float weight = smoothstep(0.0, 0.06, p)
    * (1.0 - smoothstep(0.94, 1.0, p));
  float amp = (gust * 0.16 + stormRain(rootXZ) * 0.05) * weight;
  return stormAxis.xy * amp;
}
`;

// ---- Three.js 呈现层:雨丝/雪/接触/雾团/闪电各至多 1 draw ----
const RAIN_VERT = `
attribute vec4 aSeed;
uniform float uTime, uRadius, uAbove, uBelow, uExposure, uLengthMul;
uniform vec3 uCenter; uniform vec2 uWind;
uniform vec2 uDropRange; // 米制滴径[min,max],x<=0=宽景档
uniform vec4 uLens;      // focus,aperture,heightPx,maxRadiusPx
varying vec2 vUv; varying float vFade; varying float vSeed;
float wrap(float v, float span){
  return mod(v, span) - span * 0.5;
}
void main(){
  vUv = uv; vSeed = aSeed.w;
  float phase = aSeed.x, r1 = aSeed.y, r2 = aSeed.z, r3 = aSeed.w;
  float H = uAbove + uBelow;
  float fall = 7.0 + 3.0 * r3;
  float wid = 0.016 * (0.7 + 0.7 * r3);
  if (uDropRange.x > 0.0) {
    float d = mix(uDropRange.x, uDropRange.y, r3);
    fall = 9.65 - 10.3 * exp(-600.0 * d); // Atlas 终速
    wid = max(d * 2.2, 0.004);
  }
  vec3 pos;
  // 世界锚定:种子为世界平铺坐标,相机小步移动粒子不动
  pos.x = uCenter.x + wrap((r1 - 0.5) * 2.0 * uRadius - uCenter.x
    + uWind.x * 0.45 * uTime, 2.0 * uRadius);
  pos.z = uCenter.z + wrap((r2 - 0.5) * 2.0 * uRadius - uCenter.z
    + uWind.y * 0.45 * uTime, 2.0 * uRadius);
  pos.y = uCenter.y + uAbove - mod(phase * H + fall * uTime, H);
  vec3 vel = vec3(uWind.x * 0.45, -fall, uWind.y * 0.45);
  vec3 viewDir = normalize(cameraPosition - pos);
  vec3 axis = vel - viewDir * dot(vel, viewDir);
  float axisLen = max(length(axis), 1e-4);
  axis /= axisLen;
  vec3 side = normalize(cross(axis, viewDir));
  float len = length(vel) * uExposure * uLengthMul;
  float dist = length(cameraPosition - pos);
  // 镜头离焦:足迹扩散,宽度增、alpha 按面积稀释
  float blur = 0.0;
  if (uLens.x > 0.0 && uLens.y > 0.0)
    blur = clamp(uLens.y * 0.5 * abs(1.0 / uLens.x
      - 1.0 / max(dist, 0.05)) * uLens.z, 0.0, uLens.w);
  float pxWorld = dist / max(uLens.z, 1.0);
  float widEff = wid + blur * pxWorld * 2.0;
  vec3 world = pos + side * position.x * widEff
    + axis * position.y * len;
  float radial = length(pos.xz - uCenter.xz) / uRadius;
  vFade = (1.0 - smoothstep(0.72, 1.0, radial))
    * smoothstep(0.7, 2.2, dist) * wid / widEff;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;
const RAIN_FRAG = `
precision highp float;
uniform vec3 uColor; uniform float uOpacity;
varying vec2 vUv; varying float vFade; varying float vSeed;
void main(){
  float across = abs(vUv.x - 0.5) * 2.0;
  float ends = smoothstep(0.0, 0.25, vUv.y)
    * (1.0 - smoothstep(0.75, 1.0, vUv.y));
  float a = pow(max(1.0 - across, 0.0), 1.5) * ends
    * vFade * uOpacity;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, a);
}`;
const SNOW_VERT = `
attribute vec4 aSeed;
uniform float uTime, uRadius, uAbove, uBelow, uPixelRatio, uSize;
uniform float uFallMul; // 冬季粉雪 <1 滞空
uniform vec3 uCenter; uniform vec2 uWind;
varying float vFade; varying float vSeed;
float wrap(float v, float span){ return mod(v, span) - span * 0.5; }
void main(){
  vSeed = aSeed.w;
  float phase = aSeed.x, r1 = aSeed.y, r2 = aSeed.z, r3 = aSeed.w;
  float H = uAbove + uBelow;
  float fall = (0.7 + 0.8 * r3) * uFallMul;
  float sway = sin(uTime * (0.9 + r1) + phase * 6.283) * 0.55;
  vec3 pos;
  pos.x = uCenter.x + wrap((r1 - 0.5) * 2.0 * uRadius - uCenter.x
    + uWind.x * 0.85 * uTime + sway, 2.0 * uRadius);
  pos.z = uCenter.z + wrap((r2 - 0.5) * 2.0 * uRadius - uCenter.z
    + uWind.y * 0.85 * uTime + sway * 0.6, 2.0 * uRadius);
  pos.y = uCenter.y + uAbove - mod(phase * H + fall * uTime, H);
  vec4 mv = viewMatrix * vec4(pos, 1.0);
  float dist = max(-mv.z, 0.1);
  gl_PointSize = clamp(uSize * (0.55 + r3) * uPixelRatio
    * 320.0 / dist, 1.0, 22.0);
  float radial = length(pos.xz - uCenter.xz) / uRadius;
  vFade = (1.0 - smoothstep(0.7, 1.0, radial))
    * smoothstep(0.5, 1.8, dist);
  gl_Position = projectionMatrix * mv;
}`;
const SNOW_FRAG = `
precision highp float;
uniform float uOpacity;
varying float vFade; varying float vSeed;
void main(){
  vec2 pc = gl_PointCoord - 0.5;
  float d = length(pc) * 2.0;
  float a = smoothstep(1.0, 0.25, d) * vFade * uOpacity;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vec3(0.96, 0.98, 1.0), a);
}`;
const CONTACT_VERT = `
attribute float aAge; attribute float aKind;
uniform float uPixelRatio;
varying float vAge; varying float vKind;
void main(){
  vAge = aAge; vKind = aKind;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float dist = max(-mv.z, 0.1);
  float world = aKind > 0.5 ? mix(0.06, 0.42, aAge)
    : mix(0.05, 0.16, aAge);
  gl_PointSize = clamp(world * uPixelRatio * 320.0 / dist, 1.0, 64.0);
  gl_Position = projectionMatrix * mv;
}`;
const CONTACT_FRAG = `
precision highp float;
uniform float uOpacity;
varying float vAge; varying float vKind;
void main(){
  vec2 pc = gl_PointCoord - 0.5;
  float d = length(pc) * 2.0;
  float a;
  if (vKind > 0.5) // 涟漪环:半径随龄扩张
    a = smoothstep(0.22, 0.0, abs(d - vAge)) * (1.0 - vAge);
  else             // 喷溅/粉末:软团
    a = smoothstep(1.0, 0.1, d) * (1.0 - vAge) * 0.8;
  a *= uOpacity;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vec3(0.82, 0.9, 1.0), a);
}`;
const MIST_VERT = `
attribute vec4 aSeed;
uniform float uTime, uAmount;
uniform vec3 uCenter;
varying vec2 vUv; varying float vSeed; varying float vFade;
void main(){
  vUv = uv; vSeed = aSeed.w;
  float span = 340.0;
  vec2 rel = mod(aSeed.xy * span + vec2(uTime * 1.2, 0.0)
    - uCenter.xz, span) - span * 0.5;
  vec3 c = vec3(uCenter.x + rel.x, aSeed.z, uCenter.z + rel.y);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0],
    viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1],
    viewMatrix[2][1]);
  float w = 34.0 + aSeed.w * 46.0;
  float h = 5.0 + aSeed.w * 7.0;
  vec3 world = c + right * position.x * w + up * position.y * h;
  float radial = length(rel) / (span * 0.5);
  vFade = (1.0 - smoothstep(0.55, 1.0, radial)) * uAmount;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;
const MIST_FRAG = `
precision highp float;
uniform vec3 uColor; uniform float uTime;
varying vec2 vUv; varying float vSeed; varying float vFade;
float hash(vec2 p){
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
    mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main(){
  vec2 q = vUv - 0.5;
  float ellipse = smoothstep(0.5, 0.12,
    length(q * vec2(1.0, 2.6)));
  float n = noise(vUv * vec2(5.0, 2.0) + vSeed * 37.0
    + vec2(uTime * 0.014, 0.0)) * 0.65
    + noise(vUv * vec2(11.0, 4.0) - vSeed * 19.0) * 0.35;
  float a = ellipse * smoothstep(0.32, 0.85, n) * vFade * 0.22;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, a);
}`;

// squall:阵风携带层(落叶/花瓣+近地喷雾)单 draw,不生接触。
// aSeed.w<0.62 为叶/瓣(翻滚四边),其余为喷雾短 streak。
const SQUALL_VERT = `
attribute vec4 aSeed;
uniform float uTime, uAmount, uSpray, uGroundY;
uniform vec3 uCenter; uniform vec2 uWind;
varying vec2 vUv; varying float vKind; varying float vFade;
varying float vSeed;
float wrap(float v, float span){ return mod(v, span) - span * 0.5; }
void main(){
  vUv = uv; vSeed = aSeed.w;
  vKind = step(0.62, aSeed.w);
  float R = 26.0;
  float speed = 0.55 + aSeed.w * 0.7;
  vec3 pos;
  pos.x = uCenter.x + wrap((aSeed.y - 0.5) * 2.0 * R - uCenter.x
    + uWind.x * speed * uTime, 2.0 * R);
  pos.z = uCenter.z + wrap((aSeed.z - 0.5) * 2.0 * R - uCenter.z
    + uWind.y * speed * uTime, 2.0 * R);
  float bob = sin(uTime * (1.3 + aSeed.y * 2.0)
    + aSeed.x * 6.283) * 0.8;
  pos.y = mix(uGroundY + 0.4 + aSeed.x * 5.5 + bob,
    uGroundY + 0.12 + aSeed.x * 0.55, vKind);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0],
    viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1],
    viewMatrix[2][1]);
  float ang = uTime * (2.0 + aSeed.y * 5.0) + aSeed.x * 6.283;
  vec2 rot = vec2(cos(ang) * position.x - sin(ang) * position.y,
    sin(ang) * position.x + cos(ang) * position.y);
  float size = mix(0.14 + aSeed.z * 0.12, 0.5 + aSeed.z * 0.7, vKind);
  vec3 world = pos + (right * rot.x + up * rot.y) * size
    + vec3(uWind.x, 0.0, uWind.y) * position.x * vKind * 0.08;
  float radial = length(pos.xz - uCenter.xz) / R;
  vFade = (1.0 - smoothstep(0.65, 1.0, radial))
    * mix(uAmount, uSpray, vKind);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;
const SQUALL_FRAG = `
precision highp float;
uniform vec3 uLeafColor;
varying vec2 vUv; varying float vKind; varying float vFade;
varying float vSeed;
void main(){
  vec2 q = vUv - 0.5;
  float leaf = smoothstep(0.5, 0.32, length(q * vec2(1.0, 1.7)));
  float spray = smoothstep(0.5, 0.05, length(q * vec2(0.6, 2.4)));
  float a = mix(leaf, spray * 0.35, vKind) * vFade;
  if (a < 0.003) discard;
  vec3 col = mix(uLeafColor * (0.7 + vSeed * 0.6),
    vec3(0.85, 0.9, 0.97), vKind);
  gl_FragColor = vec4(col, a);
}`;
// 闪电 core+halo:实例化段四边,屏幕空间宽度,单 draw 深度测试。
const BOLT_VERT = `
attribute vec3 aFrom; attribute vec3 aTo; attribute float aBoltSeed;
uniform float uIntensity, uPixelRatio;
uniform vec2 uViewport;
varying vec2 vUv; varying float vSeed;
void main(){
  vUv = uv; vSeed = aBoltSeed;
  vec3 mid = mix(aFrom, aTo, position.y + 0.5);
  vec3 axis = normalize(aTo - aFrom);
  vec3 viewDir = normalize(cameraPosition - mid);
  vec3 side = normalize(cross(axis, viewDir));
  float dist = length(cameraPosition - mid);
  float widthPx = (2.0 + aBoltSeed * 2.0) * 7.0 * uPixelRatio;
  float widthWorld = widthPx * dist / max(uViewport.y, 1.0) * 0.9;
  vec3 world = mid + side * position.x * widthWorld;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;
const BOLT_FRAG = `
precision highp float;
uniform float uIntensity;
varying vec2 vUv; varying float vSeed;
void main(){
  float d = abs(vUv.x - 0.5) * 2.0;
  float core = smoothstep(0.16, 0.0, d);
  float halo = pow(max(1.0 - d, 0.0), 2.4) * 0.4;
  float a = (core + halo) * uIntensity;
  if (a < 0.004) discard;
  vec3 col = mix(vec3(0.62, 0.7, 1.0), vec3(1.0), core);
  gl_FragColor = vec4(col, a);
}`;

// 锋面搁架云墙+云盖(2026-12-18 盲评修复,单 draw 两 quad):
// aKind 0=云盖(雨带上方暗盖,向后渐清) 1=云墙(前缘竖直
// 搁架,下缘锯齿+滚轴亮带+墙下斜雨幕)。世界坐标由 uniform
// 构建(frontWallLayout 同口径),mesh 无变换;weight=0 整层关。
const FRONT_VERT = `
attribute float aKind;
uniform vec4 uFrontAxis;   // dirX,dirZ,originX,originZ
uniform vec4 uFrontTiming; // elapsed,duration,span,width
uniform float uFrontWeight;
varying vec2 vUv; varying float vKind; varying vec3 vWorld;
void main(){
  vUv = uv; vKind = aKind;
  float p = uFrontTiming.y > 0.0
    ? clamp(uFrontTiming.x / uFrontTiming.y, 0.0, 1.0) : 0.0;
  float span = uFrontTiming.z, width = uFrontTiming.w;
  float center = (p - 0.5) * span;
  float edge = center + width * 0.22;
  float baseY = clamp(width * 0.06, 10.0, 42.0);
  float topY = baseY + clamp(width * 0.38, 55.0, 160.0);
  float halfSpan = clamp(span * 0.75, 300.0, 1200.0);
  vec2 dir = uFrontAxis.xy;
  vec2 crossDir = vec2(-dir.y, dir.x);
  float cross = (uv.x - 0.5) * 2.0 * halfSpan;
  float along; float y;
  if (aKind < 0.5) { // 云盖:后远端 -> 前缘,向边缘下倾
    along = mix(edge - span * 0.85, edge, uv.y);
    y = mix(topY + 30.0, baseY + 34.0, uv.y);
  } else {           // 云墙:前缘竖直面,地面雨幕到云顶
    along = edge;
    y = mix(0.0, topY, uv.y);
  }
  vec2 xz = uFrontAxis.zw + dir * along + crossDir * cross;
  vWorld = vec3(xz.x, y, xz.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;
const FRONT_FRAG = `
precision highp float;
uniform float uTime, uFrontWeight, uFrontDark;
varying vec2 vUv; varying float vKind; varying vec3 vWorld;
float fhash(vec2 p){
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float fnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fhash(i), fhash(i + vec2(1, 0)), f.x),
    mix(fhash(i + vec2(0, 1)), fhash(i + vec2(1, 1)), f.x), f.y);
}
void main(){
  float dist = length(cameraPosition - vWorld);
  float crossFade = smoothstep(0.5, 0.30, abs(vUv.x - 0.5));
  float distFade = exp(-dist / 1500.0);
  // uFrontDark:搁架墙/云盖暗度乘子(1=原值;2026-12-19 front 命名
  // 互换 PARTIAL 迭代旋钮,压暗拉开与普通雨云的价值层)
  vec3 dark = vec3(0.17, 0.20, 0.26) * uFrontDark;
  vec3 mid = vec3(0.30, 0.35, 0.42) * uFrontDark;
  vec3 col; float a;
  if (vKind < 0.5) {
    // 云盖:近前缘最暗最实,向后(uv.y->0)破裂渐清
    float n = fnoise(vUv * vec2(26.0, 7.0) + uTime * 0.01) * 0.62
      + fnoise(vUv * vec2(63.0, 17.0) - uTime * 0.017) * 0.38;
    float body = smoothstep(0.28, 0.72, n + vUv.y * 0.42);
    a = body * (0.22 + 0.62 * vUv.y) * crossFade
      * smoothstep(1.0, 0.90, vUv.y); // 前缘羽化防直边
    col = mix(mid, dark, body * (0.4 + 0.6 * vUv.y));
  } else {
    // 云墙:锯齿下缘 + 滚轴亮带 + 墙下斜雨幕条纹
    float rag = 0.30 + 0.16 * fnoise(vec2(vUv.x * 34.0, 3.7)
      + uTime * 0.02);
    float shelf = smoothstep(rag - 0.05, rag + 0.13, vUv.y);
    float n = fnoise(vUv * vec2(48.0, 9.0) + uTime * 0.012);
    float roll = exp(-pow((vUv.y - rag - 0.10) / 0.07, 2.0));
    float streak = fnoise(vec2(vUv.x * 260.0 + vUv.y * 26.0
      - uTime * 0.55, vUv.y * 3.0));
    float curtain = (1.0 - shelf) * smoothstep(0.45, 0.85, streak)
      * 0.34 * smoothstep(0.0, 0.10, vUv.y);
    float topFade = smoothstep(1.0, 0.80,
      vUv.y + (n - 0.5) * 0.22);
    a = (shelf * (0.70 + 0.30 * n) * topFade + curtain)
      * crossFade;
    col = mix(vec3(0.52, 0.59, 0.68), dark, shelf);
    col = mix(col, vec3(0.55, 0.60, 0.68), roll * shelf * 0.65);
  }
  a *= uFrontWeight * distFade;
  if (a < 0.004) discard;
  gl_FragColor = vec4(col, a);
}`;

function seedBuffer(THREE, count, seed) {
  const R = rng(seed);
  const arr = new Float32Array(count * 4);
  for (let i = 0; i < count * 4; i++) arr[i] = R();
  return new THREE.InstancedBufferAttribute(arr, 4);
}
function quadGeometry(THREE, count, seed) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(
    [-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(
    [0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('aSeed', seedBuffer(THREE, count, seed));
  geo.instanceCount = 0;
  return geo;
}
const shaderMat = (THREE, vert, frag, uniforms) =>
  new THREE.ShaderMaterial({ vertexShader: vert,
    fragmentShader: frag, uniforms, transparent: true,
    depthWrite: false });

export function makeWeather(THREE, o = {}) {
  const budget = precipBudget(o.quality ?? 'medium');
  // 近景体积覆盖:同池预算浓缩到小体积(接触半径≤空中半径)
  if (o.volume) {
    if (o.volume.radius > 0) budget.radius = o.volume.radius;
    if (o.volume.above > 0) budget.above = o.volume.above;
    if (o.volume.below > 0) budget.below = o.volume.below;
  }
  const densityMul = v => clamp(Number.isFinite(v) ? v : 1, .05, 6);
  budget.drops = Math.ceil(budget.drops * densityMul(o.rainDensity));
  budget.flakes = Math.ceil(budget.flakes
    * densityMul(o.snowDensity));
  const contactR = Math.min(o.contactRadius ?? budget.radius * .55,
    budget.radius);
  const seed = o.seed ?? 1;
  const receiver = o.receiver || null;
  const stats = { quality: o.quality ?? 'medium', budget,
    rainVisible: 0, snowVisible: 0, contactsActive: 0, draws: 0,
    intercepted: 0, received: 0, rings: 0, splashes: 0, powder: 0,
    impacts: 0, groundSamples: 0, roofSamples: 0,
    squallVisible: 0, repopulated: 0, frontWall: 0 };
  const groundRaw = o.groundAt || (() => 0);
  const roofRaw = o.roofAt || null;
  const ringAt = o.ringAt || null;
  const groundAt = (x, z) => { stats.groundSamples++;
    return groundRaw(x, z); };
  const roofAt = roofRaw ? (x, z) => { stats.roofSamples++;
    return roofRaw(x, z); } : null;
  const group = new THREE.Group();
  group.name = 'weather';
  const baseUniforms = () => ({
    uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() },
    uWind: { value: new THREE.Vector2() },
    uRadius: { value: budget.radius },
    uAbove: { value: budget.above }, uBelow: { value: budget.below },
  });
  // 雨丝
  const dropRange = o.dropDiameters
    ? [clamp(o.dropDiameters[0], .0002, .006),
       clamp(o.dropDiameters[1], .0002, .006)] : null;
  const rainU = { ...baseUniforms(),
    uExposure: { value: o.exposure ?? .015 },
    uLengthMul: { value: o.lengthMul ?? 3.2 },
    uDropRange: { value: new THREE.Vector2(
      dropRange ? dropRange[0] : 0, dropRange ? dropRange[1] : 0) },
    uLens: { value: typeof THREE.Vector4 === 'function'
      ? new THREE.Vector4(0, 0, 1080, 28)
      : { x: 0, y: 0, z: 1080, w: 28 } },
    uColor: { value: new THREE.Color(0xcfe0f2) },
    uOpacity: { value: .5 } };
  const rainGeo = quadGeometry(THREE, budget.drops, seed * 31 + 7);
  const rainSeeds = rainGeo.attributes.aSeed.array;
  const rain = new THREE.Mesh(rainGeo,
    shaderMat(THREE, RAIN_VERT, RAIN_FRAG, rainU));
  rain.name = 'weather-rain'; rain.frustumCulled = false;
  rain.renderOrder = 20;
  // 雪
  const snowU = { ...baseUniforms(),
    uPixelRatio: { value: o.pixelRatio ?? 1 },
    uFallMul: { value: 1 },
    uSize: { value: .08 }, uOpacity: { value: .9 } };
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.Float32BufferAttribute(
    new Float32Array(budget.flakes * 3), 3));
  snowGeo.setAttribute('aSeed',
    new THREE.BufferAttribute(seedBuffer(THREE, budget.flakes,
      seed * 57 + 3).array, 4));
  snowGeo.setDrawRange(0, 0);
  const snow = new THREE.Points(snowGeo,
    shaderMat(THREE, SNOW_VERT, SNOW_FRAG, snowU));
  snow.name = 'weather-snow'; snow.frustumCulled = false;
  snow.renderOrder = 21;
  // 接触池 kind:1 涟漪环 / 0 喷溅或粉末(cPowder 区分统计)
  const cPos = new Float32Array(budget.contacts * 3);
  const cAge = new Float32Array(budget.contacts).fill(2);
  const cKind = new Float32Array(budget.contacts);
  const cPowder = new Uint8Array(budget.contacts);
  const cLife = new Float32Array(budget.contacts).fill(.5);
  const contactGeo = new THREE.BufferGeometry();
  contactGeo.setAttribute('position',
    new THREE.BufferAttribute(cPos, 3));
  contactGeo.setAttribute('aAge', new THREE.BufferAttribute(cAge, 1));
  contactGeo.setAttribute('aKind',
    new THREE.BufferAttribute(cKind, 1));
  const contactU = { uPixelRatio: { value: o.pixelRatio ?? 1 },
    uOpacity: { value: .75 } };
  const contacts = new THREE.Points(contactGeo,
    shaderMat(THREE, CONTACT_VERT, CONTACT_FRAG, contactU));
  contacts.name = 'weather-contacts'; contacts.frustumCulled = false;
  contacts.renderOrder = 19;
  // 雾团(世界补片:origin/radius 可调,地面无效点跳过)
  const mistCount = o.mistCount ?? 96;
  const mistRadius = o.mistRadius ?? 170;
  const mistOrigin = o.mistOrigin || { x: 0, z: 0 };
  const mistU = { uTime: { value: 0 },
    uCenter: { value: new THREE.Vector3() },
    uAmount: { value: 0 },
    uColor: { value: new THREE.Color(0xdfe8f2) } };
  const mistGeo = quadGeometry(THREE, mistCount, seed * 91 + 5);
  {
    const arr = mistGeo.attributes.aSeed.array;
    const R = rng(seed * 131 + 9);
    for (let i = 0; i < mistCount; i++) {
      const x = mistOrigin.x + (arr[i * 4] - .5) * mistRadius * 2;
      const z = mistOrigin.z + (arr[i * 4 + 1] - .5) * mistRadius * 2;
      const g = groundRaw(x, z);
      // 无效地面:高度压到地下不可见(跳过该雾团)
      arr[i * 4 + 2] = (g != null && Number.isFinite(g))
        ? g + 2 + R() * 6 : -1000;
    }
  }
  mistGeo.instanceCount = mistCount;
  const mist = new THREE.Mesh(mistGeo,
    shaderMat(THREE, MIST_VERT, MIST_FRAG, mistU));
  mist.name = 'weather-mist'; mist.frustumCulled = false;
  mist.renderOrder = 18;
  // squall 阵风携带层(落叶/花瓣+喷雾,单 draw 不生接触)
  const squallCount = o.squallCount ?? 420;
  const squallU = { uTime: { value: 0 }, uAmount: { value: 0 },
    uSpray: { value: 0 }, uGroundY: { value: 0 },
    uCenter: { value: new THREE.Vector3() },
    uWind: { value: new THREE.Vector2() },
    uLeafColor: { value: new THREE.Color(
      o.squall === 'spring' ? 0xf2c9d8 : 0xb56a32) } };
  const squallGeo = quadGeometry(THREE, squallCount, seed * 71 + 11);
  squallGeo.instanceCount = 0;
  const squallMat = shaderMat(THREE, SQUALL_VERT, SQUALL_FRAG,
    squallU);
  squallMat.side = THREE.DoubleSide;
  const squall = new THREE.Mesh(squallGeo, squallMat);
  squall.name = 'weather-squall'; squall.frustumCulled = false;
  squall.renderOrder = 17;
  // 闪电 core+halo 实例段(缓冲预分配复用,单 draw 深度测试)
  const BOLT_CAP = 40;
  const boltFrom = new Float32Array(BOLT_CAP * 3);
  const boltTo = new Float32Array(BOLT_CAP * 3);
  const boltSeed = new Float32Array(BOLT_CAP);
  const boltGeo = new THREE.InstancedBufferGeometry();
  boltGeo.setAttribute('position', new THREE.Float32BufferAttribute(
    [-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3));
  boltGeo.setAttribute('uv', new THREE.Float32BufferAttribute(
    [0, 0, 1, 0, 1, 1, 0, 1], 2));
  boltGeo.setIndex([0, 1, 2, 0, 2, 3]);
  boltGeo.setAttribute('aFrom',
    new THREE.InstancedBufferAttribute(boltFrom, 3));
  boltGeo.setAttribute('aTo',
    new THREE.InstancedBufferAttribute(boltTo, 3));
  boltGeo.setAttribute('aBoltSeed',
    new THREE.InstancedBufferAttribute(boltSeed, 1));
  boltGeo.instanceCount = 0;
  const boltU = { uIntensity: { value: 0 },
    uPixelRatio: { value: o.pixelRatio ?? 1 },
    uViewport: { value: new THREE.Vector2(
      o.viewport?.[0] ?? 960, o.viewport?.[1] ?? 600) } };
  const boltMat = shaderMat(THREE, BOLT_VERT, BOLT_FRAG, boltU);
  boltMat.blending = THREE.AdditiveBlending;
  const bolt = new THREE.Mesh(boltGeo, boltMat);
  bolt.name = 'weather-lightning'; bolt.frustumCulled = false;
  bolt.visible = false; bolt.renderOrder = 22;
  const flashLight = new THREE.DirectionalLight(0xdfe8ff, 0);
  flashLight.name = 'weather-flash-light';
  // 锋面搁架云墙+云盖(单 draw;frontWall:false 可关省 overdraw)
  const frontU = { uTime: { value: 0 }, uFrontWeight: { value: 0 },
    uFrontDark: { value: o.frontDark ?? 0.85 },
    uFrontAxis: { value: typeof THREE.Vector4 === 'function'
      ? new THREE.Vector4(0, 0, 0, 0) : { x: 0, y: 0, z: 0, w: 0 } },
    uFrontTiming: { value: typeof THREE.Vector4 === 'function'
      ? new THREE.Vector4(0, 0, 0, 0) : { x: 0, y: 0, z: 0, w: 0 } } };
  const frontGeo = new THREE.BufferGeometry();
  frontGeo.setAttribute('position', new THREE.Float32BufferAttribute(
    [-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0,
     -.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3));
  frontGeo.setAttribute('uv', new THREE.Float32BufferAttribute(
    [0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2));
  frontGeo.setAttribute('aKind', new THREE.Float32BufferAttribute(
    [0, 0, 0, 0, 1, 1, 1, 1], 1));
  frontGeo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  const frontMat = shaderMat(THREE, FRONT_VERT, FRONT_FRAG, frontU);
  frontMat.side = THREE.DoubleSide;
  const frontWall = new THREE.Mesh(frontGeo, frontMat);
  frontWall.name = 'weather-front-wall';
  frontWall.frustumCulled = false;
  frontWall.visible = false; frontWall.renderOrder = 15;
  group.add(frontWall, mist, squall, contacts, rain, snow, bolt,
    flashLight, flashLight.target);
  const R = rng(seed * 2654435761 % 4294967296);
  let spawnAcc = 0, cursor = 0, lastStrikeId = -1, time = 0;
  let prevEye = null, prevTime = null, recvCursor = 0;
  let squallTime = 0;
  function ringAllowed(x, z) {
    if (!ringAt) return true;
    if (!ringAt(x, z, .3)) return false;
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      if (!ringAt(x + Math.cos(a) * .3, z + Math.sin(a) * .3, 0))
        return false;
    }
    return true;
  }
  function spawnContacts(camera, st, dt) {
    // 紧凑体积接触超池:按期望到达率确定性抽样,留后续帧名额
    const density = Math.pow(18 / Math.max(budget.radius, 1), 2);
    const rate = (st.eff.rain * 130 + st.eff.snow * 40)
      * (budget.contacts / 160) * Math.min(density, 3);
    spawnAcc += rate * Math.min(dt, .25);
    let n = Math.floor(spawnAcc);
    spawnAcc -= n;
    const eye = camera.position;
    while (n-- > 0) {
      const x = eye.x + (R() * 2 - 1) * contactR;
      const z = eye.z + (R() * 2 - 1) * contactR;
      const g = groundAt(x, z);
      if (!Number.isFinite(g)) continue;
      // 台阶抑制:足迹角点高差过大不生接触(防跨坎悬空环)
      let stepBad = false;
      for (const [dx, dz] of [[.3, 0], [-.3, 0], [0, .3], [0, -.3]]) {
        const gc = groundAt(x + dx, z + dz);
        if (Number.isFinite(gc) && Math.abs(gc - g) > .35)
          stepBad = true;
      }
      if (stepBad) continue;
      if (roofAt) {
        let covered = roofAt(x, z) != null;
        if (!covered) for (const [dx, dz] of
          [[.25, .25], [-.25, .25], [.25, -.25], [-.25, -.25]])
          if (roofAt(x + dx, z + dz) != null) covered = true;
        if (covered) { stats.intercepted++; continue; }
      }
      const i = cursor; cursor = (cursor + 1) % budget.contacts;
      cPos[i * 3] = x; cPos[i * 3 + 1] = g + .03;
      cPos[i * 3 + 2] = z;
      const isRain = st.eff.rain >= st.eff.snow;
      const ring = isRain && st.wetness > .25 && ringAllowed(x, z);
      cKind[i] = ring ? 1 : 0;
      cPowder[i] = isRain ? 0 : 1;
      // 湿润抑制雪粉末寿命
      cLife[i] = ring ? .55 + R() * .3
        : (.3 + R() * .25) * (isRain ? 1 : 1 - st.wetness * .6);
      cAge[i] = 0;
    }
  }
  // receiver 截获:抽样可见雨滴本帧下落段(世界锚定解析位置),
  // 段被地面/屋檐截短;命中转入宿主池且不生地面接触。
  function feedReceiver(camera, st, dt) {
    if (!receiver || dt <= 0 || st.eff.rain <= 0) return;
    const visible = Math.round(budget.drops * clamp01(st.eff.rain));
    if (!visible) return;
    const eye = camera.position;
    const K = Math.min(64, visible);
    for (let k = 0; k < K; k++) {
      const idx = (recvCursor + k * 37) % visible;
      const s4 = [rainSeeds[idx * 4], rainSeeds[idx * 4 + 1],
        rainSeeds[idx * 4 + 2], rainSeeds[idx * 4 + 3]];
      const opts = { kind: 'rain',
        center: [eye.x, eye.y, eye.z], budget,
        windX: st.windX, windZ: st.windZ,
        dropDiameters: dropRange, season: st.season };
      const p1 = precipParticleAt(s4, time, opts);
      const p0 = precipParticleAt(s4, time - dt, opts);
      if (Math.abs(p1.pos[1] - p0.pos[1]) > 3) continue; // 回填跳变
      let end = 1, yEnd = p1.pos[1];
      const g = groundAt(p1.pos[0], p1.pos[2]);
      if (Number.isFinite(g) && p0.pos[1] > g && yEnd < g) {
        end = (p0.pos[1] - g) / Math.max(p0.pos[1] - yEnd, 1e-6);
        yEnd = g;
      }
      if (roofAt) {
        const rf = roofAt(p1.pos[0], p1.pos[2]);
        if (rf != null && p0.pos[1] > rf && yEnd < rf) {
          end = Math.min(end,
            (p0.pos[1] - rf) / Math.max(p0.pos[1] - yEnd, 1e-6));
          yEnd = rf;
        }
      }
      const xEnd = lerp(p0.pos[0], p1.pos[0], end);
      const zEnd = lerp(p0.pos[2], p1.pos[2], end);
      if (receiver.intercept(p0.pos[0], p0.pos[1], p0.pos[2],
        xEnd, yEnd, zEnd, p1.radius, end)) {
        stats.received++; stats.intercepted++;
      }
    }
    recvCursor = (recvCursor + K) % Math.max(visible, 1);
  }
  const api = {
    group, budget, stats,
    // squall 平流时钟(大帧分步调用,与 weather 同步长)
    advect(st, dt) { squallTime += Math.max(0, dt); return squallTime; },
    update(camera, st, dt = 0, optics = null) {
      time = st.time;
      const eye = camera.position;
      // 重铺判据:时间反转/步长>250ms/相机大跳变→丢弃旧接触
      if (prevEye && (dt > .25
        || (prevTime != null && time < prevTime - 1e-9)
        || Math.hypot(eye.x - prevEye.x, eye.z - prevEye.z)
          > budget.radius)) {
        cAge.fill(2); spawnAcc = 0; stats.repopulated++;
      }
      prevEye = { x: eye.x, z: eye.z }; prevTime = time;
      // 阵风通道调制有效风速(雪耦合强于雨,着色器内分账)
      const gustMul = .78 + .22 * clamp(st.wind ?? 0, 0, 2) / 2 * 2;
      for (const u of [rainU, snowU]) {
        u.uTime.value = time;
        u.uCenter.value.copy(eye);
        u.uWind.value.set(st.windX * gustMul, st.windZ * gustMul);
      }
      rainGeo.instanceCount =
        Math.round(budget.drops * clamp01(st.eff.rain));
      rainU.uOpacity.value = .34 + .42 * clamp01(st.eff.rain);
      rainU.uExposure.value = optics?.exposure ?? o.exposure ?? .015;
      if (optics) {
        const L = rainU.uLens.value;
        L.x = optics.focus ?? 0; L.y = optics.aperture ?? 0;
        L.z = optics.height ?? 1080; L.w = optics.maxRadius ?? 28;
      }
      snowGeo.setDrawRange(0,
        Math.round(budget.flakes * clamp01(st.eff.snow)));
      snowU.uOpacity.value = .65 + .35 * clamp01(st.eff.snow);
      snowU.uFallMul.value =
        (st.season === 3 || st.season === 'winter') ? .62 : 1;
      if (dt > 0) { spawnContacts(camera, st, dt);
        feedReceiver(camera, st, dt); }
      let active = 0, rings = 0, splashes = 0, powder = 0;
      for (let i = 0; i < budget.contacts; i++) {
        if (cAge[i] < 1) {
          cAge[i] += dt / cLife[i];
          if (cAge[i] < 1) {
            active++;
            if (cKind[i] > .5) rings++;
            else if (cPowder[i]) powder++;
            else splashes++;
          }
        }
      }
      contactGeo.attributes.position.needsUpdate = true;
      contactGeo.attributes.aAge.needsUpdate = true;
      contactGeo.attributes.aKind.needsUpdate = true;
      mistU.uTime.value = time;
      mistU.uCenter.value.copy(eye);
      mistU.uAmount.value = clamp01(
        st.eff.fog * .65 + st.wetness * (1 - st.eff.rain) * .3);
      // 雾团色与地平线同源(旧 *1.5+.18 纯白团压暗天)
      mistU.uColor.value.setRGB(...st.horizon.map(
        c => clamp(c * 1.18 + .06, 0, 1)));
      // 锋面云墙:plan+passage 驱动,退出/手动取消即清零关闭
      const frontOn = o.frontWall !== false && st.frontPlan
        && st.passage && st.passage.weight > .02;
      frontWall.visible = !!frontOn;
      stats.frontWall = frontOn ? 1 : 0;
      if (frontOn) {
        writeStormUniforms(st.passage, st.frontPlan,
          frontU.uFrontAxis.value, frontU.uFrontTiming.value);
        frontU.uFrontWeight.value = st.passage.weight;
        frontU.uTime.value = time;
      } else {
        writeStormUniforms(null, null, frontU.uFrontAxis.value,
          frontU.uFrontTiming.value);
        frontU.uFrontWeight.value = 0;
      }
      // squall:叶/瓣 opt-in;喷雾锋面期间自动(阵风可读 cue),
      // 非锋面仍须 o.squall/o.spray opt-in
      const sprayAmt = (o.squall || o.spray || st.passage)
        ? clamp01(st.passage?.spray
          ?? st.eff.rain * clamp01(st.gust) * .8) : 0;
      const leafAmt = o.squall ? clamp01(
        (st.passage?.gust ?? st.gust * st.eff.storm)
        + clamp01(st.wind ?? 0) * .18) : 0;
      squallU.uTime.value = squallTime || time;
      squallU.uCenter.value.copy(eye);
      squallU.uWind.value.set(st.windX, st.windZ);
      squallU.uGroundY.value = optics?.groundY
        ?? (Number.isFinite(groundRaw(eye.x, eye.z))
          ? groundRaw(eye.x, eye.z) : 0);
      squallU.uAmount.value = leafAmt;
      squallU.uSpray.value = sprayAmt;
      squallGeo.instanceCount = (leafAmt > .02 || sprayAmt > .02)
        ? squallCount : 0;
      stats.squallVisible = squallGeo.instanceCount;
      // 闪电:新事件写预分配段缓冲,通道驱动强度/光
      const strike = st.strike;
      if (strike && strike.id !== lastStrikeId) {
        lastStrikeId = strike.id;
        const g = groundAt(strike.source.x, strike.source.z);
        const gy = Number.isFinite(g) ? g : 0;
        const pts = lightningBoltPoints({ seed: seed + strike.id,
          top: [strike.cloudX, gy + (strike.cloudY ?? 115),
            strike.cloudZ],
          ground: [strike.source.x, gy, strike.source.z] });
        let segN = 0;
        for (const line of [pts.main, ...pts.branches])
          for (let i = 0; i + 1 < line.length
            && segN < BOLT_CAP; i++) {
            boltFrom.set(line[i], segN * 3);
            boltTo.set(line[i + 1], segN * 3);
            boltSeed[segN] = line === pts.main ? .2 : .7;
            segN++;
          }
        boltGeo.instanceCount = segN;
        boltGeo.attributes.aFrom.needsUpdate = true;
        boltGeo.attributes.aTo.needsUpdate = true;
        boltGeo.attributes.aBoltSeed.needsUpdate = true;
        flashLight.position.set(strike.source.x, 90,
          strike.source.z);
        flashLight.target.position.set(strike.source.x, 0,
          strike.source.z);
      }
      const boltI = strike ? strike.bolt : 0;
      bolt.visible = boltI > .01 && boltGeo.instanceCount > 0;
      boltU.uIntensity.value = clamp01(boltI);
      if (optics?.viewport) boltU.uViewport.value.set(
        optics.viewport[0], optics.viewport[1]);
      flashLight.intensity = st.charge * 1.2; // 与 keyMul charge 项分账,防双重打光过曝
      stats.rainVisible = rainGeo.instanceCount;
      stats.snowVisible = Math.round(
        budget.flakes * clamp01(st.eff.snow));
      stats.contactsActive = active;
      stats.rings = rings; stats.splashes = splashes;
      stats.powder = powder; stats.impacts = active;
      stats.draws = [rainGeo.instanceCount > 0,
        stats.snowVisible > 0, active > 0,
        mistU.uAmount.value > .01, bolt.visible,
        squallGeo.instanceCount > 0, frontWall.visible]
        .filter(Boolean).length;
      return stats;
    },
    dispose() {
      group.traverse(obj => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) obj.material.dispose();
      });
      if (group.parent) group.parent.remove(group);
    },
  };
  return api;
}
export { makeWeather as makeWeatherSystem };
