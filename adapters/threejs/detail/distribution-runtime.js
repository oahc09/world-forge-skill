// detail/distribution-runtime @approx
// 08 自然分布深化(多物种共存)+ 15-19 动态依附/运动基础纯核。
// 规格 spec/generation-quality-mechanisms.md 08 节与 15-19 节。
// 复用而非另起:单物种四机制本体在 detail/generation-quality 的
// naturalDistribution,本文件补多物种共存(物种表/种间排斥与竞争/
// 梯度方向/过渡带逐物种声明);共享风场复用 systems/motion-system
// 的 windField,帧序列指标复用其 frameSequenceStats/flickerIndex,
// 临界阻尼镜头复用其 springStep,平滑阶跃复用
// systems/environment-field 的 smoothstep。
// 零 THREE 依赖;非法输入 fail-closed 抛错,排斥放不下抛错不静默
// 减量,淘汰账目保留。数值带 tuned/estimated 起始档,未跨题标定;
// 未实渲,PARTIAL,不宣称画面达标。
import { windField, springStep, frameSequenceStats, flickerIndex }
  from '../systems/motion-system.js';
import { smoothstep, fbm2 } from '../systems/environment-field.js';

const finite = x => typeof x === 'number' && Number.isFinite(x);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const clamp01 = x => clamp(x, 0, 1);
function req(cond, msg) { if (!cond) throw new Error('distribution-runtime: ' + msg); }
function reqVec(v, n, name) {
  req(Array.isArray(v) && v.length === n && v.every(finite),
    name + ' must be a finite [' + n + '] vector');
  return v;
}
const sub = (a, b) => a.map((c, i) => c - b[i]);
const add = (a, b) => a.map((c, i) => c + b[i]);
const scaleV = (a, s) => a.map(c => c * s);
const dot = (a, b) => a.reduce((s, c, i) => s + c * b[i], 0);
const len = a => Math.hypot(...a);

// 确定性种子流(mulberry32,与 generation-quality 同族);每物种
// 独立命名流 seed:speciesId,增删物种不扰动其他物种的随机序列。
function seedRng(seed) {
  let h = 2166136261 >>> 0;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  let state = h >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- 08 多物种共存分布 ----------
// 物种表逐物种声明:count 目标株数、clusterStrength 聚集强度[0,1]、
// clusterCount/clusterRadius 聚集中心数与高斯半径、exclusionRadius
// 排斥半径(种间成对要求距离 >= ri+rj)、competitionWeight 竞争
// 权重(压邻居的强度)、competitionRadius 竞争半径、
// densityGradient {direction:[dx,dz], strength} 密度梯度(沿方向
// 指数密度比 exp(strength),strength 可负)、transition
// {axis:'x'|'z', center, width, densityRatio} 区域过渡带(带内
// smoothstep 从 1 渐变到 densityRatio,width 必须 >0,硬边界拒绝)、
// scaleRange [min,max] 尺度范围、vigorRange 活力范围。
// mechanisms 开关只供 bypass 对照(关竞争/关排斥/关聚集等),
// 正常生成全开;关掉哪项,审计指标必须能看出差异。
export function multiSpeciesDistribution({
  seed = 1,
  region = { minX: 0, maxX: 20, minZ: 0, maxZ: 20 },
  species = [],
  competitionThreshold = 0.18,
  maxAttemptsPerInstance = 3000,
  mechanisms = {},
} = {}) {
  const mech = { clustering: true, exclusion: true, competition: true,
    gradient: true, transition: true, ...mechanisms };
  req(region && finite(region.minX) && finite(region.maxX) && region.maxX > region.minX
    && finite(region.minZ) && finite(region.maxZ) && region.maxZ > region.minZ,
    'region needs minX<maxX and minZ<maxZ');
  req(Array.isArray(species) && species.length > 0, 'species table must be non-empty');
  req(finite(competitionThreshold) && competitionThreshold >= 0,
    'competitionThreshold must be >= 0');
  req(Number.isInteger(maxAttemptsPerInstance) && maxAttemptsPerInstance > 0,
    'maxAttemptsPerInstance must be a positive integer');
  const width = region.maxX - region.minX, depth = region.maxZ - region.minZ;

  const seenIds = new Set();
  const table = species.map(sp => {
    req(sp && typeof sp.id === 'string' && sp.id.length > 0, 'species needs an id');
    req(!seenIds.has(sp.id), 'duplicate species id ' + sp.id);
    seenIds.add(sp.id);
    const s = {
      id: sp.id,
      count: sp.count,
      clusterStrength: sp.clusterStrength ?? 0.6,
      clusterCount: sp.clusterCount ?? 5,
      clusterRadius: sp.clusterRadius ?? 1.2,
      exclusionRadius: sp.exclusionRadius ?? 0.15,
      competitionWeight: sp.competitionWeight ?? 1,
      competitionRadius: sp.competitionRadius ?? null,
      competitionThreshold: sp.competitionThreshold ?? competitionThreshold,
      densityGradient: sp.densityGradient ?? null,
      transition: sp.transition ?? null,
      scaleRange: sp.scaleRange ?? [0.8, 1.2],
      vigorRange: sp.vigorRange ?? [0.35, 1],
    };
    req(Number.isInteger(s.count) && s.count > 0, s.id + ': count must be a positive integer');
    req(finite(s.clusterStrength) && s.clusterStrength >= 0 && s.clusterStrength <= 1,
      s.id + ': clusterStrength outside [0,1]');
    req(Number.isInteger(s.clusterCount) && s.clusterCount > 0,
      s.id + ': clusterCount must be a positive integer');
    req(finite(s.clusterRadius) && s.clusterRadius > 0, s.id + ': clusterRadius must be > 0');
    req(finite(s.exclusionRadius) && s.exclusionRadius >= 0,
      s.id + ': exclusionRadius must be >= 0');
    req(finite(s.competitionWeight) && s.competitionWeight >= 0,
      s.id + ': competitionWeight must be >= 0');
    if (s.competitionRadius === null)
      s.competitionRadius = Math.max(0.6, 4 * s.exclusionRadius);
    req(finite(s.competitionRadius) && s.competitionRadius > 0,
      s.id + ': competitionRadius must be > 0');
    req(finite(s.competitionThreshold) && s.competitionThreshold >= 0,
      s.id + ': competitionThreshold must be >= 0');
    if (s.densityGradient) {
      reqVec(s.densityGradient.direction, 2, s.id + ' densityGradient.direction');
      req(len(s.densityGradient.direction) > 0, s.id + ': gradient direction must be non-zero');
      req(finite(s.densityGradient.strength)
        && Math.abs(s.densityGradient.strength) <= 4,
        s.id + ': gradient strength outside [-4,4]');
    }
    if (s.transition) {
      req(s.transition.axis === 'x' || s.transition.axis === 'z',
        s.id + ': transition axis must be x or z');
      req(finite(s.transition.center), s.id + ': transition center must be finite');
      req(finite(s.transition.width) && s.transition.width > 0,
        s.id + ': transition width must be > 0 (hard boundary is not a transition)');
      req(finite(s.transition.densityRatio)
        && s.transition.densityRatio >= 0 && s.transition.densityRatio <= 1,
        s.id + ': transition densityRatio outside [0,1]');
    }
    for (const [name, range] of [['scaleRange', s.scaleRange], ['vigorRange', s.vigorRange]]) {
      req(Array.isArray(range) && range.length === 2 && range.every(finite)
        && range[0] > 0 && range[1] >= range[0],
        s.id + ': ' + name + ' must be [min,max] with 0<min<=max');
    }
    return s;
  });
  const byId = new Map(table.map(s => [s.id, s]));

  // 梯度接受概率:沿方向归一坐标 u∈[0,1],密度因子
  // exp(strength*(u-0.5)),除以最大值归一到 <=1 做拒绝采样。
  const gradientAccept = (s, x, z) => {
    if (!mech.gradient || !s.densityGradient) return 1;
    const [dx, dz] = s.densityGradient.direction;
    const dl = Math.hypot(dx, dz), ux = dx / dl, uz = dz / dl;
    const corners = [[region.minX, region.minZ], [region.maxX, region.minZ],
      [region.minX, region.maxZ], [region.maxX, region.maxZ]]
      .map(([cx, cz]) => cx * ux + cz * uz);
    const lo = Math.min(...corners), hi = Math.max(...corners);
    const u = hi > lo ? ((x * ux + z * uz) - lo) / (hi - lo) : 0.5;
    const g = s.densityGradient.strength;
    return Math.exp(g * (u - 0.5)) / Math.exp(Math.abs(g) / 2);
  };
  const transitionAccept = (s, x, z) => {
    if (!mech.transition || !s.transition) return 1;
    const coord = s.transition.axis === 'x' ? x : z;
    const t = smoothstep(s.transition.center - s.transition.width / 2,
      s.transition.center + s.transition.width / 2, coord);
    return 1 + (s.transition.densityRatio - 1) * t;
  };

  // 每物种独立种子流与聚集中心;轮转放置(物种间交替下株),
  // 避免排在表前面的物种先占满排斥空间、后面的物种无处落脚。
  const streams = new Map(table.map(s => {
    const rand = seedRng(String(seed) + ':' + s.id);
    const centers = Array.from({ length: s.clusterCount }, () => [
      region.minX + rand() * width, region.minZ + rand() * depth]);
    return [s.id, { rand, centers, placed: 0 }];
  }));
  const gauss = rand =>
    Math.sqrt(-2 * Math.log(Math.max(rand(), 1e-12))) * Math.cos(2 * Math.PI * rand());

  const placedAll = [];
  let attempts = 0;
  const totalRequested = table.reduce((a, s) => a + s.count, 0);
  while (placedAll.length < totalRequested) {
    for (const s of table) {
      const stream = streams.get(s.id);
      if (stream.placed >= s.count) continue;
      const { rand, centers } = stream;
      let done = false;
      for (let attempt = 0; attempt < maxAttemptsPerInstance && !done; attempt++) {
        attempts++;
        let x, z;
        if (mech.clustering && rand() < s.clusterStrength) {
          const c = centers[Math.floor(rand() * s.clusterCount)];
          x = c[0] + gauss(rand) * s.clusterRadius;
          z = c[1] + gauss(rand) * s.clusterRadius;
        } else {
          x = region.minX + rand() * width;
          z = region.minZ + rand() * depth;
        }
        if (x < region.minX || x > region.maxX || z < region.minZ || z > region.maxZ) continue;
        if (rand() > gradientAccept(s, x, z)) continue;
        if (rand() > transitionAccept(s, x, z)) continue;
        if (mech.exclusion && placedAll.some(p =>
          Math.hypot(p.x - x, p.z - z)
            < s.exclusionRadius + byId.get(p.species).exclusionRadius)) continue;
        const vigor = s.vigorRange[0] + rand() * (s.vigorRange[1] - s.vigorRange[0]);
        placedAll.push({
          id: s.id + '-' + stream.placed, species: s.id, x, z,
          orientation: rand() * Math.PI * 2,
          scaleSeed: rand(), vigor,
        });
        stream.placed++;
        done = true;
      }
      // 放不下直接抛错,不静默减量:调用方要么放宽排斥/梯度/
      // 过渡,要么扩大区域,账目必须对得上请求数。
      req(done, 'could not place ' + s.id + ' instance ' + stream.placed + '/'
        + s.count + ': exclusion/gradient/transition infeasible for region');
    }
  }

  // 生长竞争:邻居压力 = Σ 竞争权重_j * vigor_j * (1-d/Rc_i),
  // growth = vigor/(1+pressure);低于阈值淘汰,淘汰账目保留
  // (含 pressure/growth 与原因),不静默删。尺度由生长量与随机
  // 种子共同决定并落在 scaleRange 内:被压制的个体长得小。
  for (const p of placedAll) {
    const s = byId.get(p.species);
    let pressure = 0;
    if (mech.competition) {
      for (const q of placedAll) {
        if (q === p) continue;
        const d = Math.hypot(p.x - q.x, p.z - q.z);
        if (d < s.competitionRadius)
          pressure += byId.get(q.species).competitionWeight * q.vigor
            * (1 - d / s.competitionRadius);
      }
    }
    p.pressure = pressure;
    p.growth = p.vigor / (1 + pressure);
    const t = clamp01(0.5 * p.scaleSeed + 0.5 * clamp01(p.growth));
    p.scale = s.scaleRange[0] + t * (s.scaleRange[1] - s.scaleRange[0]);
    delete p.scaleSeed;
  }
  const instances = [], culled = [];
  for (const p of placedAll) {
    const s = byId.get(p.species);
    if (mech.competition && p.growth < s.competitionThreshold)
      culled.push({ ...p, culledReason: 'competition: growth ' + p.growth.toFixed(3)
        + ' < threshold ' + s.competitionThreshold });
    else instances.push(p);
  }
  return {
    seed, region: { ...region }, mechanisms: mech,
    species: table, instances, culled, attempts,
    requested: totalRequested,
  };
}

// T33–38: 大区水分带 → 聚落 → 单株竞争。优先沿用已避让建筑的
// multiSpeciesDistribution 实例与压力；只在没有落点表时重新播种。
// 绝对时间采样保持株 ID 与根不动，天气不参与重抽；侵蚀/沉积为
// 局地适生性代理，不修改调用方地形。Y 向上，XZ 平面。
export function buildHabitat({
  seed = 1, bounds = [-10, 10, -10, 10], sites = null, count = sites?.length ?? 100,
  heightAt = () => 0, lightAt = () => 1, season = 0, moisture = 0.5,
  rain = 0, time = 0, yearSeconds = 240,
} = {}) {
  const [minX, maxX, minZ, maxZ] = reqVec(bounds, 4, 'bounds');
  const w = maxX - minX, d = maxZ - minZ;
  req(w > 0 && d > 0 && finite(w*d), 'bounds must have positive finite area');
  req(Number.isSafeInteger(count) && count >= 0, 'invalid count');
  req(sites === null || (Array.isArray(sites) && sites.length === count), 'invalid sites');
  req([season, moisture, rain].every(v => finite(v) && v >= 0 && v <= 1),
    'season, moisture, rain must be in [0,1]');
  req(finite(time) && time >= 0 && finite(yearSeconds) && yearSeconds > 0
    && finite(time/yearSeconds), 'invalid habitat clock');
  const cycle = (season + (time % yearSeconds) / yearSeconds) % 1;
  const spacing = Math.sqrt(w*d / Math.max(count, 1));
  const width = Math.min(w, d);
  const layout = sites !== null || !count ? { instances: sites ?? [], culled: [] }
    : multiSpeciesDistribution({
      seed, region: {minX, maxX, minZ, maxZ},
      species: [{ id: 'plant', count, clusterCount: Math.ceil(Math.sqrt(count)),
        clusterRadius: width * 0.095, exclusionRadius: spacing * 0.14,
        competitionRadius: spacing, competitionWeight: 0.65,
        transition: {axis: 'z', center: minZ + 0.55*d, width: 0.45*d, densityRatio: 0.58} }],
    });
  const eps = Math.min(0.25 * spacing, width * 0.05);
  const height = (x, z) => {
    const h = heightAt(x, z);
    req(finite(h), 'heightAt must return finite height');
    return h;
  };
  const ids = new Set();
  const noiseSeed = Math.floor(seedRng(seed + ':terrain')() * 2**32);
  const plants = layout.instances.map(({id, x, z, pressure, scale, orientation, vigor}) => {
    req(typeof id === 'string' && id.length && !ids.has(id), 'missing or duplicate site id');
    ids.add(id);
    req(finite(x) && x >= minX && x <= maxX && finite(z) && z >= minZ && z <= maxZ
      && finite(pressure) && pressure >= 0 && finite(orientation) && finite(scale) && scale > 0
      && finite(vigor) && vigor > 0, 'invalid site ' + id);
    const y = height(x, z);
    // 边沿用单侧差分，避免采到图幅外。两侧切坡差为局部汇水/脊部代理。
    function profile(lo, p, hi, sample) {
      const a = Math.max(lo, p - eps), b = Math.min(hi, p + eps);
      const ha = sample(a), hb = sample(b);
      const bend = p > a && b > p ? (hb-y)/(b-p) - (y-ha)/(p-a) : 0;
      return [(hb-ha)/(b-a), bend];
    }
    const [dx, bx] = profile(minX, x, maxX, a => height(a, z));
    const [dz, bz] = profile(minZ, z, maxZ, a => height(x, a));
    const slope = Math.hypot(dx, dz);
    req(finite(slope) && finite(bx+bz), 'invalid terrain gradient');
    const normal = scaleV([-dx, 1, -dz], 1 / Math.hypot(1, slope));
    const light = lightAt(x, z);
    req(finite(light) && light >= 0 && light <= 1, 'lightAt outside [0,1]');
    const u = (x-minX)/w, v = (z-minZ)/d;
    const zone = smoothstep(0.25, 0.75, v + 0.4*(fbm2(3*u, 3*v, {seed: noiseSeed})-0.5));
    const runoff = (0.4*moisture + 0.6*rain);
    const erosion = runoff * smoothstep(0, 1, slope - bx - bz);
    const deposition = runoff * smoothstep(0, 0.6, bx+bz) / (1+slope);
    const wetness = clamp01(moisture + 0.35*rain + 0.3*(zone-0.5)
      + 0.3*deposition - 0.4*erosion - 0.12*slope);
    const rand = seedRng(seed + ':habit:' + id);
    const phase = rand() * Math.PI * 2;
    const summer = 0.5 + 0.5*Math.cos(cycle*2*Math.PI + 0.2*Math.sin(phase));
    const resource = Math.sqrt(light * wetness) * (1-erosion) / (1+pressure);
    const growth = clamp01(vigor * resource * (0.32 + 0.68*summer));
    return { id, x, y, z, normal, slope, erosion, deposition, zone, wetness,
      competition: pressure, growth, green: clamp01(0.12 + 0.42*summer + 0.46*growth),
      yaw: orientation, phase, spread: 0.65 + 0.7*rand(), scale: scale*(0.65 + 0.85*growth) };
  });
  return { plants, requested: count, survivors: plants.length, culled: layout.culled, season: cycle };
}

// 审计只查淘汰后的存活点(放置点聚集、淘汰后变规则是已知病灶,
// 查放置点是自欺)。查:边界、种间排斥违规对数、最小点对距离、
// 总体与逐物种聚集指数(CSR 期望最近邻距/实测,>1 为聚集)、
// 逐物种梯度密度比(高密度端三分之一区 vs 低端,面积归一)、
// 过渡带两侧密度比、淘汰账目守恒(存活+淘汰=请求)。
export function multiSpeciesAudit(result, { expectClustered = null } = {}) {
  req(result && Array.isArray(result.instances) && Array.isArray(result.culled)
    && Array.isArray(result.species) && result.region,
    'audit needs a multiSpeciesDistribution result');
  const { region, species, instances, culled } = result;
  const issues = [];
  const byId = new Map(species.map(s => [s.id, s]));
  const width = region.maxX - region.minX, depth = region.maxZ - region.minZ;
  const area = width * depth;
  if (instances.length + culled.length !== result.requested)
    issues.push('ledger broken: survivors ' + instances.length + ' + culled '
      + culled.length + ' != requested ' + result.requested);
  if (instances.length < 2) issues.push('need >= 2 survivors to audit');

  let minPair = Infinity, exclusionViolations = 0;
  const nnSum = new Map(), nnCount = new Map();
  for (let i = 0; i < instances.length; i++) {
    const p = instances[i];
    if (!(p.x >= region.minX && p.x <= region.maxX
      && p.z >= region.minZ && p.z <= region.maxZ))
      issues.push(p.id + ' outside region');
    if (!byId.has(p.species)) issues.push(p.id + ': unknown species ' + p.species);
    let nn = Infinity;
    for (let j = 0; j < instances.length; j++) {
      if (i === j) continue;
      const q = instances[j];
      const d = Math.hypot(p.x - q.x, p.z - q.z);
      if (d < nn) nn = d;
      if (j > i) {
        if (d < minPair) minPair = d;
        const required = (byId.get(p.species)?.exclusionRadius ?? 0)
          + (byId.get(q.species)?.exclusionRadius ?? 0);
        if (d < required - 1e-9) exclusionViolations++;
      }
    }
    nnSum.set(p.species, (nnSum.get(p.species) ?? 0) + nn);
    nnCount.set(p.species, (nnCount.get(p.species) ?? 0) + 1);
    nnSum.set('*', (nnSum.get('*') ?? 0) + nn);
    nnCount.set('*', (nnCount.get('*') ?? 0) + 1);
  }
  if (result.mechanisms?.exclusion && exclusionViolations > 0)
    issues.push(exclusionViolations + ' exclusion-violating pairs among survivors');
  const clusterIndexOf = key => {
    const n = nnCount.get(key) ?? 0;
    if (n < 2) return null;
    const csr = 0.5 * Math.sqrt(area / n);
    return csr / (nnSum.get(key) / n);
  };
  const clusterIndex = clusterIndexOf('*');
  // 聚集判据逐物种查:多物种交错共存时总体最近邻多为异种邻居,
  // 总体指数被拉向 1,拿它判聚集会误杀真聚集(实测总体 1.01 而
  // 逐物种 1.6-1.9)。总体指数只报告,不作判据。
  const speciesClusterIndices = species
    .map(s => clusterIndexOf(s.id)).filter(v => v !== null);
  const meanSpeciesClusterIndex = speciesClusterIndices.length
    ? speciesClusterIndices.reduce((a, b) => a + b, 0) / speciesClusterIndices.length
    : null;
  if (expectClustered === true && !(meanSpeciesClusterIndex > 1.05))
    issues.push('mean per-species survivor cluster index '
      + (meanSpeciesClusterIndex?.toFixed(3) ?? 'n/a')
      + ' <= 1.05: declared clustering not present after culling');
  if (expectClustered === false && meanSpeciesClusterIndex > 1.3)
    issues.push('mean per-species survivor cluster index '
      + meanSpeciesClusterIndex.toFixed(3) + ' > 1.3: unexpected clumping');

  const perSpecies = {};
  for (const s of species) {
    const mine = instances.filter(p => p.species === s.id);
    const entry = {
      requested: s.count, survivors: mine.length,
      culled: culled.filter(p => p.species === s.id).length,
      clusterIndex: clusterIndexOf(s.id),
      gradientDensityRatio: null, transitionDensityRatio: null,
    };
    if (s.densityGradient && mine.length >= 6) {
      const [dx, dz] = s.densityGradient.direction;
      const dl = Math.hypot(dx, dz), ux = dx / dl, uz = dz / dl;
      const corners = [[region.minX, region.minZ], [region.maxX, region.minZ],
        [region.minX, region.maxZ], [region.maxX, region.maxZ]]
        .map(([cx, cz]) => cx * ux + cz * uz);
      const lo = Math.min(...corners), span = Math.max(...corners) - lo;
      const uOf = p => ((p.x * ux + p.z * uz) - lo) / span;
      const low = mine.filter(p => uOf(p) < 1 / 3).length;
      const high = mine.filter(p => uOf(p) > 2 / 3).length;
      // 两端三分之一区面积近似相等(轴向梯度精确,斜向近似),
      // 密度比直接用计数比;期望方向由 strength 符号决定。
      entry.gradientDensityRatio = low > 0 ? high / low : null;
    }
    if (s.transition && mine.length >= 6) {
      const coord = p => (s.transition.axis === 'x' ? p.x : p.z);
      const loEdge = s.transition.center - s.transition.width / 2;
      const hiEdge = s.transition.center + s.transition.width / 2;
      const axisLo = s.transition.axis === 'x' ? region.minX : region.minZ;
      const axisHi = s.transition.axis === 'x' ? region.maxX : region.maxZ;
      const before = mine.filter(p => coord(p) < loEdge).length;
      const after = mine.filter(p => coord(p) > hiEdge).length;
      const beforeArea = Math.max(loEdge - axisLo, 1e-9);
      const afterArea = Math.max(axisHi - hiEdge, 1e-9);
      entry.transitionDensityRatio = before > 0
        ? (after / afterArea) / (before / beforeArea) : null;
    }
    perSpecies[s.id] = entry;
  }
  return {
    pass: issues.length === 0, issues,
    survivors: instances.length, culled: culled.length,
    minPairDistance: minPair, exclusionViolations,
    clusterIndex, meanSpeciesClusterIndex, perSpecies,
  };
}

// ---------- 17 多物理场耦合接口(15 的力输入先行) ----------
// 参数表驱动:重力、风耦合(线性 k*(wind-v))、空气阻力(二次
// -0.5*rho*Cd*A*|v|v)、浮力(rho_fluid*V_submerged*|g|,方向与
// 重力反向)。enabled 逐场开关供单场关闭对照;返回分场力账目与
// 合力/加速度,关掉哪场合力恰好少那一场(账目可核)。
export const FIELD_PARAMS = {
  gravity: [0, -9.81, 0],
  windVelocity: [0, 0, 0],
  windCoupling: 0.6,      // 1/s 量级的线性耦合系数(乘质量)
  airDensity: 1.225, dragCoefficient: 0.47, dragArea: 0.1,
  fluidDensity: 1000, submergedVolume: 0,
};
export function composeFields({
  mass = 1, velocity = [0, 0, 0], params = {}, enabled = {},
} = {}) {
  req(finite(mass) && mass > 0, 'mass must be > 0');
  reqVec(velocity, 3, 'velocity');
  const p = { ...FIELD_PARAMS, ...params };
  reqVec(p.gravity, 3, 'params.gravity');
  reqVec(p.windVelocity, 3, 'params.windVelocity');
  for (const k of ['windCoupling', 'airDensity', 'dragCoefficient',
    'dragArea', 'fluidDensity', 'submergedVolume'])
    req(finite(p[k]) && p[k] >= 0, 'params.' + k + ' must be >= 0');
  const on = { gravity: true, wind: true, drag: true, buoyancy: true, ...enabled };
  const gLen = len(p.gravity);
  const forces = {
    gravity: on.gravity ? scaleV(p.gravity, mass) : [0, 0, 0],
    wind: on.wind ? scaleV(sub(p.windVelocity, velocity), mass * p.windCoupling)
      : [0, 0, 0],
    drag: on.drag
      ? scaleV(velocity, -0.5 * p.airDensity * p.dragCoefficient * p.dragArea
          * len(velocity))
      : [0, 0, 0],
    // 浮力方向与重力反向;g=0 时无浮力(无重力场就没有静水压梯度)。
    buoyancy: on.buoyancy && gLen > 0
      ? scaleV(p.gravity, -p.fluidDensity * p.submergedVolume) : [0, 0, 0],
  };
  const total = [0, 1, 2].map(i =>
    forces.gravity[i] + forces.wind[i] + forces.drag[i] + forces.buoyancy[i]);
  return { forces, total, acceleration: scaleV(total, 1 / mass), enabled: on };
}

// 风场力适配:把 motion-system 的共享 windField(x,z,t) 采样成
// composeFields 的 windVelocity,或直接作依附链的 windAt 力函数。
// 同一份风场喂草、粒子与依附链,各系统不再自带风判断。
export function windVelocityAt(x, z, t, windOpts = {}) {
  const w = windField(x, z, t, windOpts);
  return [w.x, 0, w.z];
}
export function windForceAt({ coupling = 0.6, windOpts = {} } = {}) {
  req(finite(coupling) && coupling >= 0, 'wind coupling must be >= 0');
  return (position, t, link) => {
    const w = windVelocityAt(position[0], position[2], t, windOpts);
    const m = link?.mass ?? 1;
    return scaleV(w, m * coupling);
  };
}

// ---------- 15 动态依附:多级关节链 ----------
// 点质量链:锚点(可动 anchorAt(t))经弹簧阻尼逐级连接,每节
// {mass,length,stiffness,damping};弹簧力成对作用(牛顿第三定律),
// 子节惯性经弹簧反作用传回父节,不是父拖子单向。固定步半隐式
// 积分,内部按最高固有频率自动分子步(h*omega<=0.2)防能量爆炸,
// 外层 dt 与步数由调用方声明。flexible=false 为刚性对照:距离
// 约束投影(PBD)使每节长度逐帧精确成立,锚点不脱离。
// 外力接口 forceAt(position,t,linkIndex,link)->[fx,fy,fz]
// (风场用 windForceAt 适配,重力/浮力等可用 composeFields 合成
// 后传入);gravity 单独声明便于能量账(动能+重力势+弹簧势)。
export function simulateAttachmentChain({
  anchor = [0, 0, 0], anchorAt = null,
  links = [], dt = 1 / 60, steps = 600,
  gravity = [0, -9.81, 0], forceAt = null,
  flexible = true, initialOffset = null, sampleEvery = 0,
} = {}) {
  reqVec(anchor, 3, 'anchor');
  reqVec(gravity, 3, 'gravity');
  req(Array.isArray(links) && links.length > 0, 'links must be non-empty');
  req(finite(dt) && dt > 0, 'dt must be > 0');
  req(Number.isInteger(steps) && steps > 0, 'steps must be a positive integer');
  req(anchorAt === null || typeof anchorAt === 'function', 'anchorAt must be a function');
  req(forceAt === null || typeof forceAt === 'function', 'forceAt must be a function');
  const chain = links.map((l, i) => {
    const link = { id: l.id ?? 'link-' + i, mass: l.mass ?? 1,
      length: l.length, stiffness: l.stiffness ?? 200, damping: l.damping ?? 2 };
    req(finite(link.mass) && link.mass > 0, link.id + ': mass must be > 0');
    req(finite(link.length) && link.length > 0, link.id + ': length must be > 0');
    req(finite(link.stiffness) && link.stiffness > 0, link.id + ': stiffness must be > 0');
    req(finite(link.damping) && link.damping >= 0, link.id + ': damping must be >= 0');
    return link;
  });
  if (initialOffset) reqVec(initialOffset, 3, 'initialOffset');
  const anchorPos = t => anchorAt ? reqVec(anchorAt(t), 3, 'anchorAt(t)') : anchor;
  // 初始位形:沿重力方向垂下(无重力沿 -y),末端加 initialOffset
  // 制造摆动;刚性模式先投影到约束上。
  const down = len(gravity) > 0 ? scaleV(gravity, 1 / len(gravity)) : [0, -1, 0];
  let positions = [];
  {
    let cursor = anchorPos(0);
    for (const link of chain) {
      cursor = add(cursor, scaleV(down, link.length));
      positions.push([...cursor]);
    }
    if (initialOffset)
      positions = positions.map((p, i) =>
        add(p, scaleV(initialOffset, (i + 1) / chain.length)));
  }
  let velocities = chain.map(() => [0, 0, 0]);

  const projectRigid = (pos, t) => {
    // PBD 距离约束投影:修正量按逆质量分配(锚点逆质量为零),
    // 迭代至整链同时定长。只动子节的顺序投影会在折叠位形下
    // 注入能量(实测总能量冲到初值两倍),逆质量分配不注入。
    const out = pos.map(p => [...p]);
    const anchorPoint = anchorPos(t);
    for (let iter = 0; iter < 100; iter++) {
      let maxErr = 0;
      for (let i = 0; i < chain.length; i++) {
        const parent = i === 0 ? anchorPoint : out[i - 1];
        const wParent = i === 0 ? 0 : 1 / chain[i - 1].mass;
        const wChild = 1 / chain[i].mass;
        const d = sub(out[i], parent);
        const dist = len(d) || 1e-12;
        const err = dist - chain[i].length;
        maxErr = Math.max(maxErr, Math.abs(err));
        const correction = scaleV(d, err / dist / (wParent + wChild));
        if (i > 0) out[i - 1] = add(out[i - 1], scaleV(correction, wParent));
        out[i] = add(out[i], scaleV(correction, -wChild));
      }
      if (maxErr < 1e-10) break;
    }
    return out;
  };
  if (!flexible) positions = projectRigid(positions, 0);

  const energyOf = (pos, vel, t) => {
    let e = 0, parent = anchorPos(t);
    for (let i = 0; i < chain.length; i++) {
      e += 0.5 * chain[i].mass * dot(vel[i], vel[i]);
      e += -chain[i].mass * dot(gravity, pos[i]); // 重力势 -m g·x
      const stretch = len(sub(pos[i], parent)) - chain[i].length;
      e += 0.5 * chain[i].stiffness * stretch * stretch;
      parent = pos[i];
    }
    return e;
  };
  const stretchOf = (pos, t) => {
    let parent = anchorPos(t), maxAbs = 0, anchorErr = 0;
    for (let i = 0; i < chain.length; i++) {
      const err = Math.abs(len(sub(pos[i], parent)) - chain[i].length);
      if (i === 0) anchorErr = err;
      maxAbs = Math.max(maxAbs, err);
      parent = pos[i];
    }
    return { maxAbs, anchorErr };
  };

  const omegaMax = Math.max(...chain.map(l => Math.sqrt(l.stiffness / l.mass)));
  const substeps = flexible ? Math.max(1, Math.ceil(dt * omegaMax / 0.2)) : 1;
  const h = dt / substeps;
  const initialEnergy = energyOf(positions, velocities, 0);
  let maxEnergy = initialEnergy, maxStretch = 0, maxAnchorError = 0;
  const samples = [];
  const record = (step, t) => {
    const s = stretchOf(positions, t);
    maxStretch = Math.max(maxStretch, s.maxAbs);
    maxAnchorError = Math.max(maxAnchorError, s.anchorErr);
    maxEnergy = Math.max(maxEnergy, energyOf(positions, velocities, t));
    if (sampleEvery > 0 && step % sampleEvery === 0)
      samples.push({ step, t, positions: positions.map(p => [...p]),
        velocities: velocities.map(v => [...v]) });
  };
  record(0, 0);

  for (let step = 1; step <= steps; step++) {
    const t = step * dt;
    if (flexible) {
      for (let subStep = 0; subStep < substeps; subStep++) {
        const ts = (step - 1) * dt + subStep * h;
        const forces = chain.map((link, i) => {
          let f = scaleV(gravity, link.mass);
          if (forceAt) f = add(f, reqVec(forceAt(positions[i], ts, i, link), 3, 'forceAt result'));
          return f;
        });
        // 弹簧阻尼成对作用:子节受拉向父节,父节受等大反向力
        // (锚点为固定端只受力不运动),惯性双向传递。
        let parentPos = anchorPos(ts), parentVel = [0, 0, 0];
        if (anchorAt) {
          const eps = 1e-4;
          parentVel = scaleV(sub(anchorPos(ts + eps), anchorPos(ts - eps)), 1 / (2 * eps));
        }
        for (let i = 0; i < chain.length; i++) {
          const link = chain[i];
          const d = sub(positions[i], parentPos);
          const dist = len(d) || 1e-12;
          const dir = scaleV(d, 1 / dist);
          const stretch = dist - link.length;
          const relVelAlong = dot(sub(velocities[i], parentVel), dir);
          const magnitude = link.stiffness * stretch + link.damping * relVelAlong;
          forces[i] = add(forces[i], scaleV(dir, -magnitude));
          if (i > 0) forces[i - 1] = add(forces[i - 1], scaleV(dir, magnitude));
          parentPos = positions[i]; parentVel = velocities[i];
        }
        velocities = velocities.map((v, i) =>
          add(v, scaleV(forces[i], h / chain[i].mass)));
        positions = positions.map((p, i) => add(p, scaleV(velocities[i], h)));
        for (const p of positions)
          req(p.every(finite), 'attachment chain diverged (non-finite position)');
      }
    } else {
      // 刚性:先按外力半隐式推进,再投影回定长约束,速度由
      // 投影前后位移反算(PBD),长度逐帧精确、能量不注入。
      const prev = positions.map(p => [...p]);
      velocities = velocities.map((v, i) => {
        let f = scaleV(gravity, chain[i].mass);
        if (forceAt) f = add(f, reqVec(forceAt(positions[i], t - dt, i, chain[i]), 3, 'forceAt result'));
        return add(v, scaleV(f, dt / chain[i].mass));
      });
      positions = positions.map((p, i) => add(p, scaleV(velocities[i], dt)));
      positions = projectRigid(positions, t);
      // 速度由投影位移反算并与旧速度各半混合:纯反算在折叠
      // 位形下会尖峰注入能量(实测总能量冲到初值 2.5 倍),
      // 混合等效关节阻尼,刚性对照只要求定长与有界。
      velocities = positions.map((p, i) =>
        scaleV(add(scaleV(sub(p, prev[i]), 1 / dt), velocities[i]), 0.5));
    }
    record(step, t);
  }
  const finalEnergy = energyOf(positions, velocities, steps * dt);
  return {
    flexible, dt, steps, substeps,
    positions, velocities, samples,
    initialEnergy, finalEnergy, maxEnergy,
    maxStretch, maxAnchorError,
    bounded: positions.every(p => p.every(finite))
      && Number.isFinite(maxEnergy),
  };
}

// ---------- 16 碰撞连续检测基础 ----------
// 扫掠球 vs 静止球:解 |p0 + t*d - c|^2 = (r+R)^2 取 [0,1] 内
// 最早根;快速运动一帧穿过障碍时离散端点检测两端都不重叠而
// 漏检,扫掠检测不漏。段-球同式(段即一帧位移)。
export function sweptSphereVsSphere({ from, to, radius, center, obstacleRadius } = {}) {
  reqVec(from, 3, 'from'); reqVec(to, 3, 'to'); reqVec(center, 3, 'center');
  req(finite(radius) && radius >= 0, 'radius must be >= 0');
  req(finite(obstacleRadius) && obstacleRadius >= 0, 'obstacleRadius must be >= 0');
  const d = sub(to, from), m = sub(from, center);
  const R = radius + obstacleRadius;
  const a = dot(d, d), b = 2 * dot(m, d), c = dot(m, m) - R * R;
  if (c <= 0) { // 起点已穿透:立即报告,法线沿中心连线推出
    const dist = len(m);
    const normal = dist > 1e-12 ? scaleV(m, 1 / dist) : [0, 1, 0];
    return { hit: true, t: 0, point: [...from], normal,
      penetration: R - dist, startedInside: true };
  }
  if (a < 1e-18) return { hit: false };
  const disc = b * b - 4 * a * c;
  if (disc < 0) return { hit: false };
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  if (t < 0 || t > 1) return { hit: false };
  const point = add(from, scaleV(d, t));
  const normal = scaleV(sub(point, center), 1 / R || 1);
  return { hit: true, t, point, normal, penetration: 0, startedInside: false };
}
// 离散检测(负对照用):只查端点重叠,快运动必然漏检穿透。
export function discreteSphereCollision({ position, radius, center, obstacleRadius } = {}) {
  reqVec(position, 3, 'position'); reqVec(center, 3, 'center');
  req(finite(radius) && radius >= 0 && finite(obstacleRadius) && obstacleRadius >= 0,
    'radii must be >= 0');
  const dist = len(sub(position, center));
  return { hit: dist < radius + obstacleRadius,
    penetration: Math.max(0, radius + obstacleRadius - dist) };
}
// 穿透修正:扫掠命中后停在接触点,剩余位移沿切平面滑动
// (restitution>0 时法向分量反弹),终点不进障碍内部。
export function resolveSweptMotion({
  from, to, radius, obstacles = [], restitution = 0,
} = {}) {
  reqVec(from, 3, 'from'); reqVec(to, 3, 'to');
  req(finite(radius) && radius >= 0, 'radius must be >= 0');
  req(finite(restitution) && restitution >= 0 && restitution <= 1,
    'restitution outside [0,1]');
  req(Array.isArray(obstacles), 'obstacles must be an array');
  let earliest = null, hitObstacle = null;
  for (const ob of obstacles) {
    const hit = sweptSphereVsSphere({ from, to, radius,
      center: ob.center, obstacleRadius: ob.radius });
    if (hit.hit && (!earliest || hit.t < earliest.t)) {
      earliest = hit; hitObstacle = ob;
    }
  }
  if (!earliest) return { position: [...to], hit: false, t: null, normal: null };
  const remaining = scaleV(sub(to, from), 1 - earliest.t);
  const normalComponent = dot(remaining, earliest.normal);
  // 法向分量:滑动去掉、反弹取负;切向分量保留。
  const corrected = add(earliest.point,
    add(scaleV(remaining, 1),
      scaleV(earliest.normal, -(1 + restitution) * normalComponent)));
  // 起点已穿透时先沿法线推出到表面再滑动。
  const pushed = earliest.startedInside
    ? add(corrected, scaleV(earliest.normal, earliest.penetration))
    : corrected;
  return { position: pushed, hit: true, t: earliest.t,
    normal: earliest.normal, obstacle: hitObstacle,
    startedInside: earliest.startedInside };
}

// ---------- 18 时间连续性审计 ----------
// 输入逐帧亮度数组(等长);查循环接缝(末帧->首帧差相对相邻
// 帧差中位的比值)与闪烁(逐帧均亮方差/变异系数+高频分量,
// 复用 motion-system 指标)。判据带为起始档:接缝比 <=2、
// 闪烁高频 <=0.05,超带判负并给出实测数。
export function temporalContinuityAudit(frames, {
  maxSeamRatio = 2, maxFlickerHighFreq = 0.05, maxFrameJumpRatio = 3,
} = {}) {
  req(Array.isArray(frames) && frames.length >= 3, 'frames must have >= 3 entries');
  const width = frames[0]?.length;
  req(Number.isInteger(width) && width > 0, 'frames must be non-empty brightness arrays');
  for (const f of frames) {
    req(Array.isArray(f) && f.length === width && f.every(v => finite(v) && v >= 0),
      'every frame must be an equal-length finite brightness array >= 0');
  }
  const stats = frameSequenceStats(frames,
    { seamPair: [frames.length - 1, 0] });
  const means = frames.map(f => f.reduce((a, b) => a + b, 0) / width);
  const mean = means.reduce((a, b) => a + b, 0) / means.length;
  const variance = means.reduce((a, v) => a + (v - mean) ** 2, 0) / means.length;
  const flicker = flickerIndex(means);
  const issues = [];
  if (stats.seamRatio > maxSeamRatio)
    issues.push('loop seam ratio ' + stats.seamRatio + ' > ' + maxSeamRatio
      + ': last-to-first frame jump breaks the loop');
  if (flicker.highFreq > maxFlickerHighFreq)
    issues.push('flicker high-frequency ' + flicker.highFreq + ' > '
      + maxFlickerHighFreq + ': per-frame brightness oscillation');
  if (stats.maxOverMedian > maxFrameJumpRatio)
    issues.push('max frame jump ratio ' + stats.maxOverMedian + ' > '
      + maxFrameJumpRatio + ': single-frame discontinuity');
  return {
    pass: issues.length === 0, issues,
    seamDiff: stats.seamDiff, seamRatio: stats.seamRatio,
    medianFrameDiff: stats.median, maxFrameDiff: stats.max,
    maxOverMedian: stats.maxOverMedian,
    meanBrightness: mean, brightnessVariance: variance,
    flickerCv: flicker.cv, flickerHighFreq: flicker.highFreq,
  };
}

// ---------- 19 动态镜头:跟随+焦点转移 ----------
// 目标轨迹为关键帧 {t, position, lookAt} 分段线性插值(焦点
// 转移即 lookAt 关键帧切换),镜头位置与注视点各走临界阻尼
// (zeta=1,复用 motion-system springStep)跟随:无过冲、无跳变,
// 速度连续。omega 越大跟随越紧。跳变检测独立审计采样序列的
// 单步位移与加速度,传送式跳变必须被抓。
export function cameraFollowTrajectory({
  targets = [], duration, dt = 1 / 60, omega = 3,
  initial = null,
} = {}) {
  req(Array.isArray(targets) && targets.length >= 1, 'targets must be non-empty');
  req(finite(dt) && dt > 0, 'dt must be > 0');
  req(finite(omega) && omega > 0, 'omega must be > 0');
  const keys = targets.map((k, i) => {
    req(finite(k.t) && k.t >= 0, 'target ' + i + ': t must be >= 0');
    reqVec(k.position, 3, 'target ' + i + ' position');
    reqVec(k.lookAt, 3, 'target ' + i + ' lookAt');
    return k;
  }).sort((a, b) => a.t - b.t);
  const end = duration ?? keys[keys.length - 1].t;
  req(finite(end) && end > 0, 'duration must be > 0');
  const targetAt = t => {
    if (t <= keys[0].t) return keys[0];
    if (t >= keys[keys.length - 1].t) return keys[keys.length - 1];
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1].t) i++;
    const a = keys[i], b = keys[i + 1];
    const u = (t - a.t) / Math.max(1e-9, b.t - a.t);
    return {
      position: a.position.map((c, j) => c + (b.position[j] - c) * u),
      lookAt: a.lookAt.map((c, j) => c + (b.lookAt[j] - c) * u),
    };
  };
  const start = initial ?? keys[0];
  reqVec(start.position, 3, 'initial position');
  reqVec(start.lookAt, 3, 'initial lookAt');
  let posState = start.position.map(x => ({ x, v: 0 }));
  let lookState = start.lookAt.map(x => ({ x, v: 0 }));
  const steps = Math.max(1, Math.round(end / dt));
  const samples = [];
  for (let step = 0; step <= steps; step++) {
    const t = step * dt;
    samples.push({
      t,
      position: posState.map(s => s.x),
      lookAt: lookState.map(s => s.x),
      velocity: posState.map(s => s.v),
      lookVelocity: lookState.map(s => s.v),
    });
    if (step === steps) break;
    const target = targetAt(t + dt);
    posState = posState.map((s, j) =>
      springStep(s, target.position[j], { omega, zeta: 1 }, dt));
    lookState = lookState.map((s, j) =>
      springStep(s, target.lookAt[j], { omega, zeta: 1 }, dt));
  }
  return { samples, dt, omega, duration: end };
}
export function cameraJumpAudit(samples, {
  maxStepDistance = null, maxAcceleration = null,
} = {}) {
  req(Array.isArray(samples) && samples.length >= 2, 'samples must have >= 2 entries');
  let maxStep = 0, maxAccel = 0, worstStepIndex = -1;
  for (let i = 1; i < samples.length; i++) {
    const dt = samples[i].t - samples[i - 1].t;
    req(finite(dt) && dt > 0, 'sample times must increase');
    reqVec(samples[i].position, 3, 'sample position');
    const stepDist = len(sub(samples[i].position, samples[i - 1].position));
    if (stepDist > maxStep) { maxStep = stepDist; worstStepIndex = i; }
    if (i >= 2) {
      const prevDt = samples[i - 1].t - samples[i - 2].t;
      const vNow = scaleV(sub(samples[i].position, samples[i - 1].position), 1 / dt);
      const vPrev = scaleV(sub(samples[i - 1].position, samples[i - 2].position), 1 / prevDt);
      maxAccel = Math.max(maxAccel, len(sub(vNow, vPrev)) / dt);
    }
  }
  const issues = [];
  if (maxStepDistance !== null && maxStep > maxStepDistance)
    issues.push('camera step ' + maxStep.toFixed(4) + ' > ' + maxStepDistance
      + ' at sample ' + worstStepIndex + ': teleport jump');
  if (maxAcceleration !== null && maxAccel > maxAcceleration)
    issues.push('camera acceleration ' + maxAccel.toFixed(3) + ' > '
      + maxAcceleration + ': velocity discontinuity');
  return { pass: issues.length === 0, issues,
    maxStepDistance: maxStep, maxAcceleration: maxAccel, worstStepIndex };
}
