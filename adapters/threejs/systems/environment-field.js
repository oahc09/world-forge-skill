// systems/environment-field @approx PARTIAL 跨系统共享环境场(2026-12-18 Ground6)
// 病灶:地面材质/接触/湿带/散布各写一套噪声与距离判断,同一点在
// 不同系统里湿度/遮挡互相矛盾(苔藓长在干处、落叶飘进水里)。
// 本件把环境数据收成单一事实源:高度/坡度/距水/遮挡tau(透射率,
// 与 systems/canopy 遮挡场同语义:1=全光,0=全阴)为输入通道,
// 湿度/湿润度/光照与三类散布势(litter/moss/gravel)为派生通道,
// 所有地面机制只采样本场,不再自带生态判断。纯核不依赖 THREE。
export const clamp01 = (v) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
// 确定性值噪声(整数哈希,无 Math.random;同种子逐位可复现)
export function hash2(ix, iz, seed = 0) {
  let h = (Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263)
    + Math.imul(seed | 0, 1442695041)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function valueNoise2(x, z, seed = 0) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
export function fbm2(x, z, { octaves = 4, seed = 0, lacunarity = 2.03, gain = 0.5 } = {}) {
  let sum = 0, amp = 0.5, norm = 0, fx = x, fz = z;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2(fx, fz, seed + i * 101);
    norm += amp; amp *= gain; fx *= lacunarity; fz *= lacunarity;
  }
  return norm > 0 ? sum / norm : 0;
}
// 点到折线距离(水道中心线用;distWater 语义=到水面边缘距离,
// 调用方用 halfWidth 把中心线距离换成边缘距离,水内为负)
export function distToPolyline(x, z, pts) {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const dx = bx - ax, dz = bz - az;
    const len2 = dx * dx + dz * dz || 1e-9;
    const t = clamp01(((x - ax) * dx + (z - az) * dz) / len2);
    best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
  }
  return best;
}
// ---- 可注入散布势工厂(2026-12-19 跨题复测缺口 2:势生态锁死) ----
// 势函数签名 (x,z,sample?)->[0,1];可作 createEnvironmentField 的
// channels 自定义通道,也可直接传 scatterPlan 的 kinds[k].potential。
// 锚点形制:[x,z] 点 / {x,z} 点 / {ax,az,bx,bz} 线段(墙脚/崖脚) /
// [[x,z],[x,z]] 线段。距离一律到锚点几何的欧氏距离(米)。
function anchorDist(x, z, a) {
  if (Array.isArray(a) && Array.isArray(a[0])) {
    return distToPolyline(x, z, a);
  }
  if (a && a.ax !== undefined) return distToPolyline(x, z, [[a.ax, a.az], [a.bx, a.bz]]);
  const ax = Array.isArray(a) ? a[0] : a.x, az = Array.isArray(a) ? a[1] : a.z;
  return Math.hypot(x - ax, z - az);
}
// 墙脚/崖脚/锚点堆积势:贴锚点最高,exp 衰减(radius=衰减长,米);
// inner>0 时锚点内侧(距<inner)势压低(碎石堆在墙脚外缘非墙心);
// cutoff>0 紧支撑:距>cutoff 势为零(末 30% 平滑收尾),防 exp 长尾
// 把碎石撒满全场——墙脚带宽由 cutoff 定,radius 定带内梯度。
export function makeAnchorPotential(anchors, {
  radius = 1.6, inner = 0, power = 1, cutoff = Infinity,
} = {}) {
  const list = anchors || [];
  return (x, z) => {
    let d = Infinity;
    for (const a of list) d = Math.min(d, anchorDist(x, z, a));
    if (!Number.isFinite(d) || d > cutoff) return 0;
    const ring = inner > 0 ? smoothstep(inner * 0.4, inner, d) : 1;
    const taper = Number.isFinite(cutoff) ? smoothstep(cutoff, cutoff * 0.7, d) : 1;
    return clamp01(Math.pow(Math.exp(-Math.max(0, d - inner) / radius), power)
      * ring * taper);
  };
}
// 路径势:沿折线带内最高(压实/踩踏/路缘积污),width=带半宽衰减长。
// invert:true 给"避路径"势(散布避开路面时用,或 accept 亦可)。
export function makePathPotential(path, { width = 1.1, invert = false } = {}) {
  return (x, z) => {
    if (!path || path.length < 2) return invert ? 1 : 0;
    const p = clamp01(Math.exp(-distToPolyline(x, z, path) / width));
    return invert ? 1 - p : p;
  };
}
// 背风堆积势(雪裙/落叶漂移尾):锚点下风侧椭圆高斯,峰在锚点下风
// offset 米处,length=顺风衰减长,width=横风宽。windDir=风吹向的
// 单位向量 [dx,dz](非单位自动归一)。上风侧势≈0(风蚀面)。
export function makeLeewardPotential(anchors, windDir, {
  offset = 1.2, length = 2.6, width = 1.4,
} = {}) {
  const wl = Math.hypot(windDir[0], windDir[1]) || 1;
  const wx = windDir[0] / wl, wz = windDir[1] / wl;
  const pts = (anchors || []).map((a) => (Array.isArray(a) && !Array.isArray(a[0])
    ? a : [a.x ?? a.ax, a.z ?? a.az]));
  return (x, z) => {
    let best = 0;
    for (const [ax, az] of pts) {
      const rx = x - ax, rz = z - az;
      const along = rx * wx + rz * wz;          // 顺风坐标
      const across = -rx * wz + rz * wx;        // 横风坐标
      const p = Math.exp(-(((along - offset) / length) ** 2)
        - ((across / width) ** 2));
      if (p > best) best = p;
    }
    return clamp01(best);
  };
}
// 势组合:max(并集)/mul(交集)/weighted 权重和钳制。floor=保底密度
// (势= floor+(1-floor)*p,花保底 0.45+0.55 甜点即此式)。
export function combinePotentials(fns, { mode = 'max', floor = 0 } = {}) {
  return (x, z, s) => {
    const vs = fns.map((f) => clamp01(f(x, z, s)));
    let p = mode === 'mul' ? vs.reduce((t, v) => t * v, 1)
      : mode === 'sum' ? clamp01(vs.reduce((t, v) => t + v, 0))
        : Math.max(0, ...vs);
    return clamp01(floor + (1 - floor) * p);
  };
}

// opts: heightFn(x,z)->y; waterLevel; waterPath:[[x,z]..]+waterHalfWidth
// 或 distWaterFn(x,z)->边缘距离(负=水内); tauFn(x,z)->透射率[0,1]
// (缺省 1 全光;有 canopy 时传其遮挡场采样,一场多用);
// moistureBase 区域基线湿度; seed 噪声种子。
// channels:{名:(x,z,baseSample)->[0,1]} 自定义派生通道(风场/墙脚/
// 路径势等题材场),sample() 结果带同名键,网格烘焙一并带上;
// 不传则与旧版逐键等价。通道名不得覆盖内置键(覆盖抛错,防语义冒充)。
const BUILTIN_KEYS = new Set(['x', 'z', 'height', 'slope', 'aspect',
  'distWater', 'aboveWater', 'tau', 'shade', 'wetness', 'moisture',
  'light', 'litter', 'moss', 'gravel']);
export function createEnvironmentField(opts = {}) {
  const {
    heightFn = () => 0, waterLevel = 0, waterPath = null,
    waterHalfWidth = 0, distWaterFn = null, tauFn = null,
    moistureBase = 0.35, seed = 1, slopeEps = 0.35, channels = null,
  } = opts;
  const channelNames = channels ? Object.keys(channels) : [];
  for (const name of channelNames) {
    if (BUILTIN_KEYS.has(name)) {
      throw new Error(`environment-field channel "${name}" shadows builtin`);
    }
    if (typeof channels[name] !== 'function') {
      throw new Error(`environment-field channel "${name}" is not a function`);
    }
  }
  const distWaterAt = distWaterFn
    || (waterPath ? (x, z) => distToPolyline(x, z, waterPath) - waterHalfWidth
      : () => Infinity);
  function sample(x, z) {
    const height = heightFn(x, z);
    const dhx = (heightFn(x + slopeEps, z) - heightFn(x - slopeEps, z)) / (2 * slopeEps);
    const dhz = (heightFn(x, z + slopeEps) - heightFn(x, z - slopeEps)) / (2 * slopeEps);
    const slope = Math.hypot(dhx, dhz); // tan(倾角)
    const distWater = distWaterAt(x, z);
    const tau = tauFn ? clamp01(tauFn(x, z)) : 1;
    const shade = 1 - tau;
    const aboveWater = height - waterLevel;
    // 湿润度:近水+低洼(毛细/涨水带),坡陡排水快打折
    const wetness = clamp01(
      Math.exp(-Math.max(0, distWater) / 1.6)
      * smoothstep(1.4, 0.05, aboveWater)
      * (1 - 0.55 * smoothstep(0.25, 1.1, slope)));
    // 湿度:基线+近水衰减+遮阴保水-坡面排水+斑块噪声
    const moisture = clamp01(
      moistureBase
      + 0.5 * Math.exp(-Math.max(0, distWater) / 5.5)
      + 0.28 * shade
      - 0.3 * smoothstep(0.2, 1.0, slope)
      + (fbm2(x * 0.16, z * 0.16, { octaves: 3, seed }) - 0.5) * 0.22);
    const out = {
      x, z, height, slope, aspect: Math.atan2(dhz, dhx),
      distWater, aboveWater, tau, shade, wetness, moisture,
      light: tau,
      // 散布势:落叶=阴下(冠下)且不泡水;苔藓=潮湿+遮阴+缓坡;
      // 碎石=近岸冲刷带或陡坡崩落(题材势走 channels/kinds 注入)
      litter: clamp01(shade * (1 - wetness) * (1 - smoothstep(0.5, 1.2, slope))),
      moss: clamp01(moisture * (0.35 + 0.65 * shade)
        * (1 - smoothstep(0.35, 0.9, slope)) * (distWater > -0.2 ? 1 : 0)),
      gravel: clamp01(Math.max(
        Math.exp(-Math.max(0, distWater) / 1.8) * 0.9,
        smoothstep(0.55, 1.3, slope)) * (distWater > -0.6 ? 1 : 0)),
    };
    for (const name of channelNames) out[name] = clamp01(channels[name](x, z, out));
    return out;
  }
  return { sample, waterLevel, seed, moistureBase, channelNames, heightFn };
}
// 网格烘焙+双线性采样:散布拒绝采样/大地面逐顶点时避免重复求场
export const ENV_CHANNELS = ['height', 'slope', 'distWater', 'tau',
  'wetness', 'moisture', 'litter', 'moss', 'gravel'];
export function bakeEnvironmentGrid(field, { minX, maxX, minZ, maxZ, nx = 65, nz = 65 } = {}) {
  const channels = [...ENV_CHANNELS, ...(field.channelNames || [])];
  const data = {};
  for (const ch of channels) data[ch] = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = minX + (maxX - minX) * i / (nx - 1);
    const z = minZ + (maxZ - minZ) * j / (nz - 1);
    const s = field.sample(x, z);
    for (const ch of channels) data[ch][j * nx + i] = s[ch];
  }
  return { minX, maxX, minZ, maxZ, nx, nz, data, channels, waterLevel: field.waterLevel };
}
// 保留纯数据网格可传输；包装后供地面、接触和散布共用 field.sample。
export function environmentGridField(grid) {
  return {
    waterLevel: grid.waterLevel ?? 0,
    channelNames: grid.channels.filter(name => !BUILTIN_KEYS.has(name)),
    sample: (x, z) => sampleEnvironmentGrid(grid, x, z),
  };
}
export function sampleEnvironmentGrid(grid, x, z) {
  const { minX, maxX, minZ, maxZ, nx, nz, data } = grid;
  const fx = clamp((x - minX) / (maxX - minX), 0, 1) * (nx - 1);
  const fz = clamp((z - minZ) / (maxZ - minZ), 0, 1) * (nz - 1);
  const i = Math.min(nx - 2, Math.floor(fx)), j = Math.min(nz - 2, Math.floor(fz));
  const tx = fx - i, tz = fz - j, out = { x, z };
  // 端点只读有效样本，避免无水场 Infinity × 0 产生 NaN。
  const mix = (a, b, t) => t === 0 ? a : t === 1 ? b : a * (1 - t) + b * t;
  for (const ch of (grid.channels || ENV_CHANNELS)) {
    const d = data[ch];
    const k = j * nx + i;
    out[ch] = mix(mix(d[k], d[k + 1], tx), mix(d[k + nx], d[k + nx + 1], tx), tz);
  }
  out.aboveWater = out.height - (grid.waterLevel ?? 0);
  const k = j * nx + i, h = data.height;
  const dx = mix(h[k + 1] - h[k], h[k + nx + 1] - h[k + nx], tz) * (nx - 1) / (maxX - minX);
  const dz = mix(h[k + nx] - h[k], h[k + nx + 1] - h[k + 1], tx) * (nz - 1) / (maxZ - minZ);
  out.aspect = Math.atan2(dz, dx);
  out.shade = 1 - out.tau;
  out.light = out.tau;
  return out;
}
// 审计:通道范围+生态一致性(湿度应随距水增大而降;水内苔藓势为零)
export function auditEnvironmentField(field, points) {
  const samples = points.map(([x, z]) => field.sample(x, z));
  const range = {};
  for (const ch of ENV_CHANNELS) {
    const vs = samples.map((s) => s[ch]).filter(Number.isFinite);
    range[ch] = vs.length ? [Math.min(...vs), Math.max(...vs)] : null;
  }
  const near = samples.filter((s) => s.distWater >= 0 && s.distWater < 1);
  const far = samples.filter((s) => s.distWater > 8);
  const mean = (a, k) => (a.length ? a.reduce((t, s) => t + s[k], 0) / a.length : null);
  return {
    n: samples.length, range,
    moistureNearWater: mean(near, 'moisture'),
    moistureFarWater: mean(far, 'moisture'),
    moistureDecaysFromWater: near.length && far.length
      ? mean(near, 'moisture') > mean(far, 'moisture') : null,
    mossInWater: samples.some((s) => s.distWater <= -0.2 && s.moss > 0),
  };
}
