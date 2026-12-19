// weather-system 纯函数核单测: node tests/weather-system.test.mjs
// 天气状态机/太阳几何/雾积分/锋面/闪电通道/降水预算
// (spec/weather-system.md)。PARTIAL:只验纯核与接口契约,不验视觉。
import { WEATHER_PRESETS, weatherPreset, solarDeclinationDeg,
  sunDirectionAt, moonDirectionAt, lightingFactors,
  visibilityFromFog, fogDensityFromVisibility, fogTransmission,
  dropTerminalVelocity, streakLength, precipBudget,
  precipParticleAt, valueNoise2, cloudShadowAt, rainCellFactor,
  wetSurfaceParams, snowCoverFactor, rainbowFactor,
  lightningChannels, lightningBoltPoints, stormFrontPlan,
  stormFrontEvents, sampleStormFront, nextWeatherName,
  createWeatherState, setWeatherGoal, setStormFront, createStrike,
  stepWeather, weatherAudit, weatherSceneParams, makeWeather,
  WEATHER_GLSL, STORM_GLSL, airProfile, airTransmission, mistDepth,
  airColour, sunWindowFactor, thunderArrival, lensBlurRadius,
  stormFrontEventAt, stormBendAt, writeStormUniforms,
  setWeatherDirection, setWeatherHour, setRainbowColumn,
  createLeafRunoff, frontWallLayout }
  from '../adapters/threejs/systems/weather-system.js';

let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };
const near = (a, b, e) => Math.abs(a - b) <= e;

// ---- 预设与通道语义 ----
ok('presets 8', Object.keys(WEATHER_PRESETS).length === 8);
ok('storm is rain strengthened',
  WEATHER_PRESETS.storm.rain > WEATHER_PRESETS.rain.rain
  && WEATHER_PRESETS.storm.speed > WEATHER_PRESETS.rain.speed);
ok('snow no rain', WEATHER_PRESETS.snow.snow > 0
  && WEATHER_PRESETS.snow.rain === 0);
ok('fog independent of clouds', WEATHER_PRESETS.fog.fog > .8);
let threw = false;
try { weatherPreset('hail'); } catch { threw = true; }
ok('unknown preset throws', threw);

// ---- 太阳几何 ----
ok('declination solstices',
  near(solarDeclinationDeg(172), 23.44, .6)
  && near(solarDeclinationDeg(355), -23.44, .6));
const noon = sunDirectionAt({ hour: 12, day: 172, latitude: 39 });
ok('summer noon high south', noon[1] > .9 && noon[2] > 0
  && near(noon[0], 0, .05));
const morning = sunDirectionAt({ hour: 7, day: 172, latitude: 39 });
ok('morning east', morning[0] > .5 && morning[1] > 0);
const evening = sunDirectionAt({ hour: 19, day: 172, latitude: 39 });
ok('evening west', evening[0] < -.5);
const midnight = sunDirectionAt({ hour: 0, day: 172, latitude: 39 });
ok('midnight below horizon', midnight[1] < 0);
const winterNoon = sunDirectionAt({ hour: 12, day: 355, latitude: 39 });
ok('winter noon lower', winterNoon[1] < noon[1] - .4);
const sunUnit = [0, 6, 12, 18].every(h =>
  near(Math.hypot(...sunDirectionAt({ hour: h, day: 80 })), 1, 1e-9));
ok('sun unit all hours', sunUnit);
const moon = moonDirectionAt({ hour: 0, day: 172, latitude: 39 });
ok('moon up at midnight approx', moon[1] > 0);

// ---- 光照因子 ----
const lfClear = lightingFactors(.8, .05, 0);
const lfOver = lightingFactors(.8, .95, .3);
ok('clouds attenuate sunlight',
  lfOver.sunlight < lfClear.sunlight * .45);
ok('daylight noon', lfClear.daylight > .95);
const lfNight = lightingFactors(-.5, .1, 0);
ok('night factors', lfNight.night > .95 && lfNight.sunlight === 0
  && lfNight.moonlight > .5);
const lfDusk = lightingFactors(.015, .1, 0);
ok('sunset band peak', lfDusk.sunset > .8
  && lfDusk.horizon[0] > lfDusk.horizon[2]);
ok('horizon greys with fog',
  Math.abs(lightingFactors(.6, .2, .9).horizon[0]
    - lightingFactors(.6, .2, .9).horizon[2])
  < Math.abs(lightingFactors(.6, .2, 0).horizon[0]
    - lightingFactors(.6, .2, 0).horizon[2]));

// ---- 雾 ----
ok('visibility endpoints monotone',
  visibilityFromFog(0) > 15000 && visibilityFromFog(1) < 120
  && visibilityFromFog(.5) < visibilityFromFog(.2));
ok('koschmieder', near(fogDensityFromVisibility(1000),
  -Math.log(.02) / 1000, 1e-9));
ok('fog transmission zero dist', fogTransmission(0, 0, 0, .01) === 1);
ok('fog transmission uniform',
  near(fogTransmission(100, 5, 5, .004, 0), Math.exp(-.4), 1e-9));
// 高度雾解析积分 vs 数值积分对照(<1%)
{
  const L = 300, y0 = 2, y1 = 40, rho = .006, k = .03;
  let num = 0; const N = 4000;
  for (let i = 0; i < N; i++) {
    const y = y0 + (y1 - y0) * (i + .5) / N;
    num += rho * Math.exp(-k * y) * L / N;
  }
  ok('height fog analytic vs numeric',
    near(fogTransmission(L, y0, y1, rho, k), Math.exp(-num), .01));
  ok('height fog upward clearer',
    fogTransmission(L, y0, y1, rho, k)
    > fogTransmission(L, y0, y0, rho, k));
}

// ---- 降水物理量与预算 ----
ok('atlas terminal velocity',
  dropTerminalVelocity(.001) > 3.5 && dropTerminalVelocity(.001) < 4.5
  && dropTerminalVelocity(.005) > 8.5
  && dropTerminalVelocity(.005) < 9.5
  && dropTerminalVelocity(.0002) < dropTerminalVelocity(.002));
ok('streak length exposure', near(streakLength(9, .015), .135, 1e-9));
ok('budgets ordered',
  precipBudget('low').drops < precipBudget('medium').drops
  && precipBudget('medium').drops < precipBudget('high').drops
  && precipBudget('low').drops <= 500);
threw = false;
try { precipBudget('ultra'); } catch { threw = true; }
ok('unknown quality throws', threw);
{
  const b = precipBudget('medium');
  const p = precipParticleAt([.3, .2, .7, .5], 3.7,
    { kind: 'rain', center: [10, 5, -4], budget: b,
      windX: 4, windZ: -2 });
  ok('particle in volume',
    Math.abs(p.pos[0] - 10) <= b.radius
    && Math.abs(p.pos[2] + 4) <= b.radius
    && p.pos[1] <= 5 + b.above && p.pos[1] >= 5 - b.below);
  const p2 = precipParticleAt([.3, .2, .7, .5], 3.7,
    { kind: 'rain', center: [10, 5, -4], budget: b,
      windX: 4, windZ: -2 });
  ok('particle deterministic',
    p.pos.every((v, i) => v === p2.pos[i]));
  const snowP = precipParticleAt([.3, .2, .7, .5], 3.7,
    { kind: 'snow', center: [0, 5, 0], budget: b });
  ok('snow falls slower', snowP.fallSpeed < p.fallSpeed / 4);
}

// ---- 云影/雨胞/湿面 ----
ok('noise range', [0, 1, 5, 100].every(i => {
  const v = valueNoise2(i * 1.7, i * .3, 3);
  return v >= 0 && v <= 1;
}));
ok('cloud shadow zero clear',
  cloudShadowAt(10, 20, { clouds: 0 }) === 0);
{
  let maxSh = 0;
  for (let x = -600; x < 600; x += 37)
    maxSh = Math.max(maxSh,
      cloudShadowAt(x, x * .4, { clouds: .95, seed: 4 }));
  ok('cloud shadow occludes somewhere', maxSh > .4);
  const a = cloudShadowAt(100, 50, { clouds: .8, flow: [0, 0] });
  const b2 = cloudShadowAt(100 + 260, 50, { clouds: .8,
    flow: [260, 0] });
  ok('cloud shadow moves with flow', near(a, b2, 1e-9));
}
ok('rain cell factor range', (() => {
  for (let x = -800; x < 800; x += 53) {
    const v = rainCellFactor(x, -x, { seed: 2 });
    if (v < .3 || v > 1) return false;
  }
  return true;
})());
{
  const dry = wetSurfaceParams(0, .9), wet = wetSurfaceParams(1, .9);
  ok('wet darkens and glosses',
    wet.colorMul < dry.colorMul && wet.roughness < dry.roughness
    && wet.envMul > dry.envMul);
  ok('snow cover up-facing only',
    snowCoverFactor(1, 1) > .95 && snowCoverFactor(1, 0) === 0
    && snowCoverFactor(0, 1) === 0);
  const rb = rainbowFactor({ sunlight: .9, rain: .8, clouds: .2,
    viewDir: [0, .2, -1].map(v => v / Math.hypot(0, .2, -1)),
    sunDir: [0, .55, .835] });
  const rbAway = rainbowFactor({ sunlight: .9, rain: .8,
    clouds: .2, viewDir: [0, 0, 1], sunDir: [0, .55, .835] });
  ok('rainbow antisolar geometry', rb > rbAway * 2);
}

// ---- 闪电通道与几何 ----
{
  const lead = lightningChannels(-.06, 1);
  ok('leader before contact', lead.leader > .3 && lead.leader < .7
    && lead.bolt === 0);
  const hit = lightningChannels(0, 1);
  ok('bolt at contact', hit.bolt > .9 && hit.charge > .7);
  const late = lightningChannels(1.2, 1);
  ok('afterglow decays', late.bolt < .05 && late.afterglow < .15);
  const pts = lightningBoltPoints({ seed: 5,
    top: [10, 115, -200], ground: [0, 0, -180] });
  ok('bolt reaches ground',
    pts.main[pts.main.length - 1].join() === '0,0,-180'
    && pts.branches.length === 3);
  const pts2 = lightningBoltPoints({ seed: 5,
    top: [10, 115, -200], ground: [0, 0, -180] });
  ok('bolt seeded deterministic',
    JSON.stringify(pts) === JSON.stringify(pts2));
}

// ---- 锋面采样 ----
{
  const plan = stormFrontPlan({ seed: 2026, direction: 90,
    duration: 30, span: 3300 });
  const early = sampleStormFront(plan, 2, 0, 0, {});
  const mid = sampleStormFront(plan, 15, 0, 0, {});
  const late = sampleStormFront(plan, 29.7, 0, 0, {});
  ok('front rain arrives then leaves',
    mid.rain > .7 && early.rain < mid.rain && late.weight < .2);
  const far = sampleStormFront(plan, 15, -1600, 0, {});
  ok('front spatial: dry behind/ahead sample differs',
    far.rain < mid.rain);
  const gustAhead = sampleStormFront(plan, 11.5, 0, 0, {});
  ok('gust precedes rain band',
    gustAhead.gust > gustAhead.rain * .8);
  ok('front events two seeded',
    stormFrontEvents(plan).length === 2
    && stormFrontEvents(plan)[0] < stormFrontEvents(plan)[1]);
  ok('front weight ends zero',
    sampleStormFront(plan, 30, 0, 0, {}).weight === 0);
}

// ---- 预报确定性 ----
ok('forecast deterministic',
  nextWeatherName({ season: 3, hour: 8, current: 'fair' }, 7, 42)
  === nextWeatherName({ season: 3, hour: 8, current: 'fair' }, 7, 42));
ok('forecast valid name',
  nextWeatherName({ season: 0, hour: 15, current: 'rain' }, 3, 1)
  in WEATHER_PRESETS);
{
  let snowCount = 0;
  for (let i = 0; i < 400; i++)
    if (nextWeatherName({ season: 3, hour: 10, current: 'cloudy' },
      i, 9) === 'snow') snowCount++;
  ok('winter forecast snows sometimes', snowCount > 10);
  let summerSnow = 0;
  for (let i = 0; i < 400; i++)
    if (nextWeatherName({ season: 0, hour: 10, current: 'cloudy' },
      i, 9) === 'snow') summerSnow++;
  ok('summer forecast never snows', summerSnow === 0);
}

// ---- 状态机推进 ----
{
  const st = createWeatherState({ preset: 'clear', hour: 12,
    day: 172, seed: 7 });
  ok('initial clear noon', st.eff.rain === 0 && st.sunlight > .7);
  setWeatherGoal(st, 'rain');
  stepWeather(st, 1 / 60, { x: 0, z: 0 });
  ok('transition gradual', st.eff.rain > 0 && st.eff.rain < .1);
  for (let i = 0; i < 60 * 60; i++) stepWeather(st, 1 / 60);
  ok('rain arrives', st.eff.rain > .6);
  ok('wetness builds', st.wetness > .45 && st.leafWater > st.fabric);
  const wetBefore = st.wetness;
  setWeatherGoal(st, 'clear', { immediate: true });
  ok('immediate keeps history', st.eff.rain === 0
    && st.wetness === wetBefore);
  stepWeather(st, 1 / 60);
  ok('history decays not snaps', st.wetness > wetBefore * .95);
  for (let i = 0; i < 60 * 240; i++) stepWeather(st, 1 / 60);
  ok('ground dries eventually', st.wetness < .25);
  const audit = weatherAudit(st);
  ok('audit sane', audit.finite && audit.inRange && audit.sunUnit);
}
{
  // 帧率无关:1x1s 与 60x1/60 通道趋近一致
  const a = createWeatherState({ preset: 'clear', seed: 3 });
  const b = createWeatherState({ preset: 'clear', seed: 3 });
  setWeatherGoal(a, 'storm'); setWeatherGoal(b, 'storm');
  stepWeather(a, 1);
  for (let i = 0; i < 60; i++) stepWeather(b, 1 / 60);
  ok('transition frame-rate independent',
    near(a.base.rain, b.base.rain, 1e-9)
    && near(a.base.clouds, b.base.clouds, 1e-9));
}
{
  const st = createWeatherState({ preset: 'snow', hour: 10,
    seed: 5 });
  setWeatherGoal(st, 'snow', { immediate: true });
  for (let i = 0; i < 60 * 120; i++) stepWeather(st, 1 / 60);
  ok('snow cover accumulates', st.snowCover > .35);
  setWeatherGoal(st, 'clear', { immediate: true });
  stepWeather(st, 1);
  ok('snow cover lingers', st.snowCover > .3);
}
{
  // 太阳时钟与 timeScale
  const st = createWeatherState({ hour: 23.9, timeScale: 3600 });
  stepWeather(st, 1);
  ok('hour wraps day rolls', st.hour < 1 && st.day === 226);
  const frozen = createWeatherState({ hour: 12, timeScale: 0,
    preset: 'rain' });
  const h0 = frozen.hour;
  stepWeather(frozen, 10);
  ok('timeScale 0 freezes sun not weather',
    frozen.hour === h0 && frozen.time === 10);
}
{
  // 风向:direction 90 = 向东吹(+X)
  const st = createWeatherState({ preset: 'rain', direction: 90,
    seed: 2 });
  setWeatherGoal(st, 'rain', { immediate: true });
  stepWeather(st, 1 / 60);
  ok('wind travels toward bearing',
    st.windX > 1 && Math.abs(st.windZ) < .1);
  const flow0 = [...st.flow];
  stepWeather(st, 1);
  ok('flow integrates wind', st.flow[0] > flow0[0]);
}
{
  // 锋面混入与手动取消
  const st = createWeatherState({ preset: 'fair', hour: 16,
    seed: 2026 });
  setStormFront(st, stormFrontPlan({ seed: 2026, duration: 30 }));
  for (let i = 0; i < 60 * 15; i++)
    stepWeather(st, 1 / 60, { x: 0, z: 0 });
  ok('front passage rains at observer',
    st.passage && st.eff.rain > .5);
  setWeatherGoal(st, 'clear');
  ok('manual set cancels front', st.frontPlan === null
    && st.passage === null);
}
{
  // 闪电:注入/衰减/关闪
  const st = createWeatherState({ preset: 'storm', seed: 8 });
  setWeatherGoal(st, 'storm', { immediate: true });
  let cb = null;
  st.onLightning = e => { cb = e; };
  createStrike(st, { age: 0, strength: 1, x: 10, z: -200 });
  ok('strike callback + charge', cb && cb.x === 10
    && st.strike.bolt > .9);
  st.flashes = false; // 隔离自动触发,只验注入事件衰减
  stepWeather(st, .1);
  ok('charge decays', st.charge < .9);
  for (let i = 0; i < 30; i++) stepWeather(st, .1);
  ok('strike expires', st.strike === null);
  const noFlash = createWeatherState({ preset: 'storm',
    flashes: false, seed: 8 });
  setWeatherGoal(noFlash, 'storm', { immediate: true });
  for (let i = 0; i < 600; i++) stepWeather(noFlash, 1 / 60);
  ok('flashes false no strikes', noFlash.strike === null
    && noFlash.charge === 0);
  // 大跳变不积压:dt=3600 一步完成且有限
  const jump = createWeatherState({ preset: 'storm', seed: 8 });
  stepWeather(jump, 3600);
  ok('large dt jump finite', Number.isFinite(jump.wetness)
    && jump.time === 3600);
  threw = false;
  try { stepWeather(jump, -1); } catch { threw = true; }
  ok('negative dt throws', threw);
}
{
  // 场景参数映射
  const clear = createWeatherState({ preset: 'clear', hour: 12,
    day: 172 });
  const storm = createWeatherState({ preset: 'storm', hour: 12,
    day: 172 });
  setWeatherGoal(storm, 'storm', { immediate: true });
  stepWeather(storm, 1 / 60);
  const pc = weatherSceneParams(clear), ps = weatherSceneParams(storm);
  ok('storm params dimmer denser',
    ps.keyMul < pc.keyMul && ps.fogDensity > pc.fogDensity
    && ps.skyOverrides.coverage < pc.skyOverrides.coverage
    && ps.skyOverrides.stars <= pc.skyOverrides.stars);
  ok('glsl export has both helpers',
    WEATHER_GLSL.includes('wfCloudShadow')
    && WEATHER_GLSL.includes('wfFogTransmission'));
}

// ---- fake THREE 接口契约 ----
class Vec {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class Attr {
  constructor(array, itemSize) {
    this.array = array instanceof Float32Array ? array
      : new Float32Array(array);
    this.itemSize = itemSize; this.needsUpdate = false;
  }
}
class Geo {
  constructor() { this.attributes = {}; this.instanceCount = 0;
    this.drawRange = null; this.disposed = false; }
  setAttribute(n, a) { this.attributes[n] = a; }
  setIndex() {}
  setDrawRange(a, b) { this.drawRange = [a, b]; }
  dispose() { this.disposed = true; }
}
class Obj {
  constructor(geo, mat) { this.geometry = geo; this.material = mat;
    this.children = []; this.position = new Vec();
    this.visible = true; this.parent = null; }
  add(...cs) { for (const c of cs) { c.parent = this;
    this.children.push(c); } }
  remove(c) { this.children = this.children.filter(x => x !== c); }
  traverse(fn) { fn(this); for (const c of this.children) c.traverse(fn); }
}
class Mat { constructor(o) { Object.assign(this, o); }
  dispose() { this.disposed = true; } }
class Color { constructor() { this.r = 1; this.g = 1; this.b = 1; }
  setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; } }
const FakeTHREE = {
  Vector3: Vec, Vector2: class { set(x, y) { this.x = x; this.y = y; } },
  Color, Group: class extends Obj { constructor() { super(null, null); } },
  Mesh: Obj, Points: Obj, LineSegments: Obj,
  BufferGeometry: Geo, InstancedBufferGeometry: Geo,
  Float32BufferAttribute: Attr, BufferAttribute: Attr,
  InstancedBufferAttribute: Attr, ShaderMaterial: Mat,
  LineBasicMaterial: Mat, AdditiveBlending: 2,
  DirectionalLight: class extends Obj {
    constructor(c, i) { super(null, null); this.intensity = i;
      this.target = new Obj(null, null); } },
};
{
  const wx = makeWeather(FakeTHREE, { quality: 'low', seed: 4,
    groundAt: () => 0, roofAt: (x, z) => x > 0 ? 3 : null });
  ok('makeWeather group layers', wx.group.children.length === 9);
  const st = createWeatherState({ preset: 'rain', hour: 12,
    seed: 4 });
  setWeatherGoal(st, 'rain', { immediate: true });
  st.wetness = .8;
  const camera = { position: new Vec(0, 3, 0) };
  for (let i = 0; i < 120; i++) {
    stepWeather(st, 1 / 60, { x: 0, z: 0 });
    wx.update(camera, st, 1 / 60);
  }
  ok('rain visible by intensity',
    wx.stats.rainVisible > 200
    && wx.stats.rainVisible <= wx.budget.drops);
  ok('contacts spawn with roof interception',
    wx.stats.contactsActive > 0 && wx.stats.intercepted > 0);
  ok('draws bounded', wx.stats.draws >= 2 && wx.stats.draws <= 7);
  createStrike(st, { age: 0, x: 5, z: -150 });
  wx.update(camera, st, 1 / 60);
  ok('lightning layer draws', wx.stats.draws >= 3);
  wx.dispose();
  ok('dispose traverses', wx.group.children
    .some(c => c.geometry && c.geometry.disposed));
}

// ---- 2026-12-18 文档层补深 ----
{
  // 世界锚定:相机小步移动粒子世界位置不变
  const b = precipBudget('medium');
  const a = precipParticleAt([.3, .2, .7, .5], 3.7,
    { center: [0, 5, 0], budget: b });
  const c = precipParticleAt([.3, .2, .7, .5], 3.7,
    { center: [1.5, 5, -2], budget: b });
  ok('precip world anchored', near(a.pos[0], c.pos[0], 1e-9)
    && near(a.pos[2], c.pos[2], 1e-9));
  // 米制滴径:大滴更快,半径=直径/2
  const small = precipParticleAt([0, .5, .5, 0], 0,
    { budget: b, dropDiameters: [.001, .004] });
  const big = precipParticleAt([0, .5, .5, 1], 0,
    { budget: b, dropDiameters: [.001, .004] });
  ok('metric drop diameter atlas', big.fallSpeed > small.fallSpeed
    && near(big.radius, .002, 1e-9));
  const winterSnow = precipParticleAt([0, .5, .5, .5], 0,
    { kind: 'snow', budget: b, season: 3 });
  const summerSnow = precipParticleAt([0, .5, .5, .5], 0,
    { kind: 'snow', budget: b, season: 0 });
  ok('winter powder hangs', winterSnow.fallSpeed
    < summerSnow.fallSpeed * .8);
  ok('lens blur focus zero off-focus grows',
    lensBlurRadius(2, { focus: 2, aperture: .01 }) === 0
    && lensBlurRadius(10, { focus: 2, aperture: .01 }) > 1
    && lensBlurRadius(10, {}) === 0);
}
{
  // 双层空气:透射单调,前向散射朝阳更亮,太阳窗有限段
  const prof = airProfile(.6, 0);
  ok('air profile two layers', prof.layers.length === 2
    && airTransmission(prof, 10, 2, 2) > airTransmission(prof, 500, 2, 2)
    && airTransmission(prof, 0, 2, 2) === 1);
  ok('mist depth uniform limit',
    near(mistDepth(100, 0, .01, 0), 1, 1e-9));
  const toward = airColour([0, 0, 0], [.1, .1, .1], [1, 1, 1],
    .95, 1, 1);
  const away = airColour([0, 0, 0], [.1, .1, .1], [1, 1, 1],
    -.5, 1, 1);
  ok('air forward scattering', toward[0] > away[0] * 1.5);
  ok('sun window bounded', sunWindowFactor(.99, 2, 1) > .2
    && sunWindowFactor(.99, 0, 1) === 0
    && sunWindowFactor(-1, 2, 1) < .05);
  const th = thunderArrival({ x: 686, z: 0, strength: .9 },
    { x: 0, z: 0 }, { x: 1, z: 0 }, 10);
  ok('thunder delay 343 pan', near(th.delay, 2, 1e-9)
    && near(th.arrival, 12, 1e-9) && th.pan > .99
    && th.level < .9);
}
{
  // 锋面事件进回调+passage.elapsed+弯曲/uniform 清零
  const st = createWeatherState({ preset: 'fair', hour: 16,
    seed: 2026 });
  const plan = stormFrontPlan({ seed: 2026, duration: 30 });
  ok('front plan events frozen', plan.events.length === 2);
  const evAt = stormFrontEventAt(plan, 0);
  ok('front event world pos finite',
    Number.isFinite(evAt.x) && evAt.time === plan.events[0]);
  const seen = [];
  st.onLightning = e => seen.push(e);
  setStormFront(st, plan);
  for (let i = 0; i < 60 * 29; i++)
    stepWeather(st, 1 / 60, { x: 0, z: 0 });
  ok('front events fire callback', seen.length === 2
    && seen[1].id > seen[0].id && seen[0].time > 10);
  ok('passage elapsed', !st.passage
    || st.passage.elapsed > 28);
  const bend = stormBendAt(plan, 12, 0, 0, 1, 10);
  const bendBase = stormBendAt(plan, 12, 0, 0, 0, 10);
  ok('storm bend height squared', Math.hypot(...bend) > 0
    && Math.hypot(...bendBase) === 0);
  const axis = { x: 9, y: 9, z: 9, w: 9 };
  const timing = [9, 9, 9, 9];
  writeStormUniforms({ elapsed: 5 }, plan, axis, timing);
  ok('storm uniforms written', timing[0] === 5 && timing[1] === 30);
  writeStormUniforms(null, plan, axis, timing);
  ok('storm uniforms reset on null', axis.x === 0 && timing[0] === 0);
  ok('storm glsl helpers', STORM_GLSL.includes('stormBend')
    && STORM_GLSL.includes('stormRain'));
  ok('weather glsl local air + rain skin',
    WEATHER_GLSL.includes('wfAirColour')
    && WEATHER_GLSL.includes('wfRainSkin')
    && WEATHER_GLSL.includes('wfSunWindow'));
}
{
  // setDirection/setHour/rainbow 柱滞留
  const st = createWeatherState({ preset: 'rain', hour: 12,
    day: 172, seed: 6 });
  setWeatherDirection(st, 450);
  ok('setDirection wraps', st.direction === 90);
  const day0 = st.day;
  setWeatherHour(st, 25.5);
  ok('setHour no day roll', st.hour === 1.5 && st.day === day0);
  setWeatherHour(st, 12);
  setRainbowColumn(st, .9);
  ok('rainbow column times sunlight', st.rainbow > .05);
  setWeatherGoal(st, 'clear', { immediate: true });
  for (let i = 0; i < 60 * 30; i++) stepWeather(st, 1 / 60);
  ok('rainbow column lingers after rain', st.rainbowColumn > .5);
}
{
  // 叶面径流:生珠/合并/滴落/蒸发/intercept
  const leaf = { visibility: 1, area: .02,
    surface(u, v, out) {
      const w = .07 * Math.sin(Math.PI * Math.min(v, .999));
      out.x = (u - .5) * w; out.y = .42 - .18 * v;
      out.z = .16 * v;
    } };
  const runoff = createLeafRunoff({ leaves: [leaf], seed: 19,
    capacity: 128, groundAt: () => 0 });
  for (let i = 0; i < 35; i++)
    runoff.update({ rain: .9, leafWater: .9 }, .1);
  ok('runoff spawns beads', runoff.count > 3
    && runoff.stats.spawned > 3);
  const d0 = runoff.drops[0];
  ok('bead on surface', d0 && Number.isFinite(d0.x)
    && d0.radius > 0 && d0.ny > 0);
  const before = runoff.count;
  runoff.addDrop(0, .5, .5, .004);
  runoff.addDrop(0, .5, .5, .004);
  runoff.update({ rain: 0, leafWater: .5 }, 1 / 60);
  ok('bead coalescence', runoff.stats.merged > 0);
  // 边缘大珠滴落转飞行并落地
  runoff.addDrop(0, .5, .97, .006);
  let landed0 = runoff.stats.landed;
  for (let i = 0; i < 240; i++)
    runoff.update({ rain: .2, leafWater: .8 }, 1 / 60);
  ok('edge drip lands', runoff.stats.dripped > 0
    && runoff.stats.landed > landed0);
  const hit = runoff.intercept(0, .6, .08, 0, .3, .08, .001, 1);
  ok('runoff intercept segment', hit === true
    && runoff.stats.caught > 0);
  const miss = runoff.intercept(5, .6, 5, 5, .3, 5, .001, 1);
  ok('runoff intercept miss', miss === false);
  runoff.reset();
  ok('runoff reset', runoff.count === 0
    && runoff.stats.spawned === 0);
}
{
  // makeWeather 补深:volume/density/receiver/stats/repopulate
  let received = 0;
  const wx = makeWeather(FakeTHREE, { quality: 'low', seed: 4,
    groundAt: () => 0, squall: 'autumn',
    volume: { radius: 8, above: 5, below: 2.5 },
    rainDensity: 3, dropDiameters: [.0011, .0032],
    receiver: { intercept: () => { received++; return true; } } });
  ok('volume + density budget', wx.budget.radius === 8
    && wx.budget.drops === Math.ceil(480 * 3));
  const st = createWeatherState({ preset: 'storm', hour: 12,
    seed: 4 });
  setWeatherGoal(st, 'storm', { immediate: true });
  st.wetness = .9;
  const camera = { position: new Vec(0, 3, 0) };
  for (let i = 0; i < 120; i++) {
    stepWeather(st, 1 / 60, { x: 0, z: 0 });
    wx.advect(st, 1 / 60);
    wx.update(camera, st, 1 / 60,
      { focus: .47, aperture: .0086, height: 1080,
        maxRadius: 28, exposure: .0048, groundY: 0 });
  }
  ok('receiver fed segments', received > 0
    && wx.stats.received === received);
  ok('stats split contacts', wx.stats.impacts
    === wx.stats.contactsActive
    && wx.stats.rings + wx.stats.splashes + wx.stats.powder
      === wx.stats.contactsActive);
  ok('ground samples counted', wx.stats.groundSamples > 100);
  ok('squall layer active in storm', wx.stats.squallVisible > 0);
  const repop0 = wx.stats.repopulated;
  camera.position.x += 100;
  wx.update(camera, st, 1 / 60);
  ok('camera jump repopulates', wx.stats.repopulated > repop0);
  wx.dispose();
}

// ---- 2026-12-18 盲评修复:front 云墙/fog 同源 ----
{
  const fog = createWeatherState({ preset: 'fog', hour: 8.2,
    day: 172, seed: 2026, direction: 96, flashes: false });
  setWeatherGoal(fog, 'fog', { immediate: true });
  const pf = weatherSceneParams(fog);
  ok('fog sky converges to fog colour',
    Math.abs(pf.skyOverrides.top[2] - pf.skyOverrides.hor[2]) < .12
    && pf.skyOverrides.cloudShadow[0] > .6
    && pf.skyOverrides.cloudAlpha < .45
    && pf.fogColor[0] > fog.horizon[0] * .9);
  const clear = createWeatherState({ preset: 'clear', hour: 12.5,
    day: 172, seed: 2026, flashes: false });
  setWeatherGoal(clear, 'clear', { immediate: true });
  ok('clear top desaturated floor',
    weatherSceneParams(clear).skyOverrides.top[0] > .14);
  const plan = stormFrontPlan({ seed: 2026, direction: 96,
    duration: 30, span: 900, width: 240 });
  const atEdge = sampleStormFront(plan, 15, 53, 30, {});
  const atCenter = sampleStormFront(plan, 15, 0, 30, {});
  ok('shelf peaks ahead of rain band',
    atEdge.shelf > atCenter.shelf && atEdge.s > 0
    && Math.abs(atEdge.edgeOffset - 52.8) < 1e-9);
  const lay = frontWallLayout(plan, 15);
  ok('front wall layout ahead + heights',
    lay.weight === 1 && lay.edgeAlong > lay.centerAlong
    && lay.topY > lay.baseY && lay.halfSpan >= 300
    && frontWallLayout(plan, 30).weight === 0);
  const st = createWeatherState({ preset: 'fair', hour: 16,
    day: 172, seed: 2026, direction: 96, flashes: false });
  setStormFront(st, plan);
  for (let i = 0; i < 60 * 15; i++)
    stepWeather(st, 1 / 60, { x: 0, z: 30 });
  const pFront = weatherSceneParams(st);
  ok('front sky base brighter than storm-like',
    pFront.skyOverrides.coverage > .26
    && pFront.skyOverrides.top[0] > .5
    && pFront.skyOverrides.cloudAlpha < .85);
  const wx = makeWeather(FakeTHREE, { quality: 'low', seed: 4,
    groundAt: () => 0 });
  wx.update({ position: new Vec(0, 7.5, 36) }, st, 1 / 60);
  ok('front wall layer on + spray auto',
    wx.stats.frontWall === 1 && wx.stats.squallVisible > 0
    && wx.stats.draws <= 7);
  const wxOff = makeWeather(FakeTHREE, { quality: 'low', seed: 4,
    groundAt: () => 0, frontWall: false });
  wxOff.update({ position: new Vec(0, 7.5, 36) }, st, 1 / 60);
  ok('front wall opt-out', wxOff.stats.frontWall === 0);
  wx.dispose(); wxOff.dispose();
}

console.log(`weather-system: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
