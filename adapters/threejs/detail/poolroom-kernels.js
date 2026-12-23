// detail/poolroom-kernels @bound PARTIAL
// 泳池后室 (poolroom/liminal) 纯核: 室内模数房间图生成 (连通/回路/
// 门洞对齐)、静水泳池一体化契约 (平面反射+Beer 吸收+焦散分账)、
// 瓷砖世界网格铺贴 (转角缝对齐+远距摩尔纹衰减)、第一人称涉水
// 漫游 (AABB 碰撞滑动/水深减速/帧率无关解析积分)。
// 2026-12-22 题材吸收: poolrooms-next.pages.dev 只能抓到加载空壳,
// 其引擎与画面未证实, 本件不声称复刻该站; 机制为泳池后室题材通则
// (模数瓷砖房/静水/荧光顶光/涉水漫游) 按原理原创实现, 未复制任何
// 代码/资产/文案。规格 spec/poolroom-mechanisms.md。与既有件分工:
// detail/water-body/caustics/planar-reflection 管单项光学原语, 本件管
// 「一池静水」的一体化能量分账契约与室内生成/漫游。
// 参数卫生: 域外/非有限抛错明错, 不静默钳制。

const fin = (v, name) => {
  if (typeof v !== 'number' || !Number.isFinite(v))
    throw new RangeError(`poolroom: ${name} must be finite, got ${v}`);
  return v;
};
const pos = (v, name) => { fin(v, name); if (v <= 0) throw new RangeError(`poolroom: ${name} must be > 0, got ${v}`); return v; };
const nonNeg = (v, name) => { fin(v, name); if (v < 0) throw new RangeError(`poolroom: ${name} must be >= 0, got ${v}`); return v; };
const posInt = (v, name) => {
  if (!Number.isInteger(v) || v <= 0) throw new RangeError(`poolroom: ${name} must be positive integer, got ${v}`);
  return v;
};
// 独立命名种子流 (mulberry32): 同种子逐位可复现, 不碰 Math.random
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- 模数房间图生成 ----
// 后室感来自模数重复 + 似曾相识的连通: 房间排在模数网格上, 先用
// 随机生成树保证全连通 (无孤岛房), 再按 loopProb 补边造回路 (能
// 绕圈才有「走不出去」感, 纯树只有死胡同)。门洞开在共享墙上,
// 两侧偏移由同一数值派生 (doorOffsetA==doorOffsetB), 对齐靠构造
// 不靠事后修; 审计函数独立复核, 手改图也能查。房间尺寸以模数
// moduleM 为单位 (如一格=一间), doorWidthM 必须小于墙长。
export function roomGraphGenerate({ cols, rows, seed = 1, loopProb = 0.25, moduleM = 6, doorWidthM = 1.2 } = {}) {
  posInt(cols, 'cols'); posInt(rows, 'rows');
  if (!Number.isInteger(seed)) throw new RangeError(`poolroom: seed must be integer, got ${seed}`);
  fin(loopProb, 'loopProb');
  if (loopProb < 0 || loopProb > 1) throw new RangeError(`poolroom: loopProb in [0,1], got ${loopProb}`);
  pos(moduleM, 'moduleM'); pos(doorWidthM, 'doorWidthM');
  if (doorWidthM >= moduleM) throw new RangeError('poolroom: doorWidthM must be < moduleM (wall length)');
  const rand = rng(seed);
  const id = (x, z) => z * cols + x;
  const rooms = [];
  for (let z = 0; z < rows; z++) for (let x = 0; x < cols; x++)
    rooms.push({ id: id(x, z), gx: x, gz: z, x: x * moduleM, z: z * moduleM, w: moduleM, d: moduleM });
  // 全部相邻边候选
  const candidates = [];
  for (let z = 0; z < rows; z++) for (let x = 0; x < cols; x++) {
    if (x + 1 < cols) candidates.push({ a: id(x, z), b: id(x + 1, z), dir: 'east' });
    if (z + 1 < rows) candidates.push({ a: id(x, z), b: id(x, z + 1), dir: 'south' });
  }
  // 随机生成树 (Kruskal+并查集): 先连通, 再补回路边
  const parent = rooms.map(r => r.id);
  const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
  const shuffled = [...candidates].sort(() => rand() - 0.5);
  const edges = [], rest = [];
  for (const e of shuffled) {
    const ra = find(e.a), rb = find(e.b);
    if (ra !== rb) { parent[ra] = rb; edges.push(e); } else rest.push(e);
  }
  for (const e of rest) if (rand() < loopProb) edges.push(e);
  const margin = doorWidthM / 2;
  const withDoors = edges.map(e => {
    // 门洞中心沿墙位置: 离墙角至少半门宽+模数余量, 两侧同值
    const offset = margin + rand() * (moduleM - doorWidthM);
    return { ...e, doorOffsetA: offset, doorOffsetB: offset, doorWidthM };
  });
  return { rooms, edges: withDoors, cols, rows, moduleM, seed };
}

// 房间图审计: 连通分量/回路数 (E-V+分量)/死胡同/门洞对齐与越界。
// 生成器之外的手写图也过同一把尺; 门洞两侧偏移不等 = 墙上错位,
// 玩家会撞上半堵墙, 硬 FAIL。
export function roomGraphAudit(graph) {
  if (!graph || !Array.isArray(graph.rooms) || !Array.isArray(graph.edges))
    throw new TypeError('poolroom: graph needs rooms[] and edges[]');
  const ids = new Set(graph.rooms.map(r => r.id));
  if (ids.size !== graph.rooms.length) throw new RangeError('poolroom: duplicate room id');
  const adj = new Map(graph.rooms.map(r => [r.id, []]));
  const issues = [];
  graph.edges.forEach((e, i) => {
    if (!ids.has(e.a) || !ids.has(e.b)) { issues.push({ i, kind: 'edge-unknown-room' }); return; }
    if (e.a === e.b) { issues.push({ i, kind: 'self-loop' }); return; }
    adj.get(e.a).push(e.b); adj.get(e.b).push(e.a);
    fin(e.doorOffsetA, `edge${i}.doorOffsetA`); fin(e.doorOffsetB, `edge${i}.doorOffsetB`);
    pos(e.doorWidthM, `edge${i}.doorWidthM`);
    if (Math.abs(e.doorOffsetA - e.doorOffsetB) > 1e-9)
      issues.push({ i, kind: 'door-misaligned', a: e.doorOffsetA, b: e.doorOffsetB });
    const wall = graph.moduleM;
    if (wall !== undefined) {
      pos(wall, 'moduleM');
      for (const off of [e.doorOffsetA, e.doorOffsetB])
        if (off - e.doorWidthM / 2 < -1e-9 || off + e.doorWidthM / 2 > wall + 1e-9)
          issues.push({ i, kind: 'door-out-of-wall', offset: off, wall });
    }
  });
  const seen = new Set(); let components = 0;
  for (const r of graph.rooms) {
    if (seen.has(r.id)) continue;
    components++;
    const stack = [r.id]; seen.add(r.id);
    while (stack.length) for (const n of adj.get(stack.pop()))
      if (!seen.has(n)) { seen.add(n); stack.push(n); }
  }
  const deadEnds = graph.rooms.filter(r => adj.get(r.id).length === 1).length;
  const loopCount = graph.edges.length - graph.rooms.length + components;
  if (components > 1) issues.push({ kind: 'disconnected', components });
  return {
    pass: issues.length === 0, issues, components, loopCount, deadEnds,
    rooms: graph.rooms.length, edges: graph.edges.length,
  };
}

// ---- 静水泳池一体化契约 ----
// 一池静水三笔账必须分清且不超支: 入射光先在水面分反射/折射
// (Fresnel, 掠射全反射=镜面池面, 俯视多透射看池底); 折射光穿水
// 体按 Beer 定律逐通道吸收 (红光先被吃掉, 深水偏青); 到池底的
// 能量再分漫反射与焦散 (焦散是折射聚焦的再分配, 不是额外光源,
// 焦散份额只能从透射里切, 切超了就是凭空造光)。本核一次算清
// 三账并报能量守恒残差, 渲染层照账配权重, 不许各调各的。
export function stillPoolLedger({ depthM, viewCos, absorptionPerM, causticFraction, waterIor = 1.333 } = {}) {
  pos(depthM, 'depthM'); fin(viewCos, 'viewCos');
  if (viewCos <= 0 || viewCos > 1) throw new RangeError(`poolroom: viewCos in (0,1], got ${viewCos}`);
  if (!Array.isArray(absorptionPerM) || absorptionPerM.length !== 3)
    throw new TypeError('poolroom: absorptionPerM must be [r,g,b] per meter');
  absorptionPerM.forEach((v, i) => nonNeg(v, `absorptionPerM[${i}]`));
  fin(causticFraction, 'causticFraction');
  if (causticFraction < 0 || causticFraction > 1)
    throw new RangeError(`poolroom: causticFraction in [0,1] (分账不超支), got ${causticFraction}`);
  pos(waterIor, 'waterIor');
  if (waterIor < 1) throw new RangeError(`poolroom: waterIor >= 1, got ${waterIor}`);
  // Fresnel (Schlick): F0 由折射率导出, 不是调参
  const f0 = ((waterIor - 1) / (waterIor + 1)) ** 2;
  const reflectance = f0 + (1 - f0) * (1 - viewCos) ** 5;
  const transmittance = 1 - reflectance;
  // Snell 折射角 -> 水下光程 (斜看路径更长, 吸收更重)
  const sinI = Math.sqrt(1 - viewCos * viewCos);
  const sinT = sinI / waterIor;
  const cosT = Math.sqrt(1 - sinT * sinT);
  const pathM = depthM / cosT;
  const beer = absorptionPerM.map(a => Math.exp(-a * pathM));
  const toFloor = beer.map(b => transmittance * b);
  const caustic = toFloor.map(v => v * causticFraction);
  const diffuse = toFloor.map(v => v * (1 - causticFraction));
  return {
    reflectance, transmittance, pathM, beer,
    toFloor, caustic, diffuse,
    // 守恒残差: 反射+吸收+到池底 = 1 (逐通道), 应为 ~0
    energyResidual: beer.map((b, i) => reflectance + transmittance * (1 - b) + toFloor[i] - 1),
  };
}

// ---- 瓷砖世界网格铺贴 ----
// 瓷砖缝必须锚在世界坐标网格上 (不是每面墙各自从 0 铺): 转角处
// 两面墙的缝要对齐, 靠的是同一世界相位。tilePhase 给任意世界坐标
// 的砖内相位与到缝距离; auditTileWrap 沿房间周长走一圈, 报每个
// 转角的相位错位——墙长不是砖模数整数倍时, 要么声明切砖, 要么
// 缝在转角错开, 没有第三种 (假装没看见就是穿帮)。
export function tilePhase(worldCoord, { tileSizeM, groutWidthM = 0 } = {}) {
  fin(worldCoord, 'worldCoord'); pos(tileSizeM, 'tileSizeM'); nonNeg(groutWidthM, 'groutWidthM');
  if (groutWidthM >= tileSizeM) throw new RangeError('poolroom: groutWidthM must be < tileSizeM');
  const idx = Math.floor(worldCoord / tileSizeM);
  const local = worldCoord - idx * tileSizeM;
  const distToGrout = Math.min(local, tileSizeM - local);
  return {
    tileIndex: idx, localM: local, phase: local / tileSizeM,
    distToGroutM: distToGrout,
    inGrout: distToGrout < groutWidthM / 2,
  };
}

export function auditTileWrap({ segmentsM, tileSizeM, cutDeclared = [] } = {}) {
  if (!Array.isArray(segmentsM) || segmentsM.length === 0)
    throw new TypeError('poolroom: segmentsM must be non-empty array of wall lengths');
  pos(tileSizeM, 'tileSizeM');
  if (!Array.isArray(cutDeclared)) throw new TypeError('poolroom: cutDeclared must be array of segment indices');
  const cuts = new Set(cutDeclared);
  let phase = 0;
  const corners = [], issues = [];
  segmentsM.forEach((len, i) => {
    pos(len, `segmentsM[${i}]`);
    phase = (phase + len) % tileSizeM;
    const misalign = Math.min(phase, tileSizeM - phase);
    corners.push({ segment: i, phaseM: phase, misalignM: misalign, cutDeclared: cuts.has(i) });
    if (misalign > 1e-9 && !cuts.has(i))
      issues.push({ segment: i, kind: 'corner-seam-misaligned', misalignM: misalign });
    if (cuts.has(i)) phase = 0; // 切砖后相位重置, 下一段重新对齐
  });
  return { pass: issues.length === 0, issues, corners };
}

// 远距摩尔纹衰减: 砖缝是高频图案, 屏幕上一块砖不足约 2px 时
// 采样必然出摩尔纹/闪烁; 解法是按像素足迹把缝对比度淡到砖面
// 平均色 (等价于 mip 预滤波), 不是关掉纹理。pxPerTile 由透视
// 投影导出; fade 在 >=4px 全对比、<=1px 全淡出之间线性 (起始带
// tuned, 见 spec)。距离越远 fade 单调不增。
export function tileMoireFade({ tileSizeM, distanceM, screenHeightPx, fovDeg } = {}) {
  pos(tileSizeM, 'tileSizeM'); pos(distanceM, 'distanceM');
  posInt(screenHeightPx, 'screenHeightPx'); pos(fovDeg, 'fovDeg');
  if (fovDeg >= 180) throw new RangeError(`poolroom: fovDeg < 180, got ${fovDeg}`);
  const focalPx = screenHeightPx / (2 * Math.tan(fovDeg * Math.PI / 360));
  const pxPerTile = tileSizeM / distanceM * focalPx;
  const fade = Math.min(1, Math.max(0, (pxPerTile - 1) / 3));
  return { pxPerTile, groutFade: fade };
}

// ---- 第一人称涉水漫游 ----
// 三件事: 墙碰撞滑动 (圆 vs AABB, 分轴移动保贴墙滑行不粘墙)、
// 水深减速 (越深越慢且眼高下沉, 涉水感的最小核)、帧率无关
// (速度向目标指数趋近用解析积分, 30Hz 与 120Hz 同输入同终点,
// 不是欧拉步的近似巧合)。state {x,z,vx,vz}; input {moveX,moveZ}
// 为期望方向 (模长<=1, 超出抛错不偷偷归一); walls [{minX,maxX,
// minZ,maxZ}]; depthM 为当前位置水深 (由宿主查池体), 本核只管
// 动力学不管地形。参数 drySpeedMps/wadeK/tauSec/eyeHeightM 由
// declare 给 (起始带见 spec), 本核只验域。
export function wadeSpeedFactor(depthM, { wadeK } = {}) {
  nonNeg(depthM, 'depthM'); pos(wadeK, 'wadeK');
  return 1 / (1 + wadeK * depthM);
}

export function wadeStep(state, input, dt, env) {
  if (!state || !input || !env) throw new TypeError('poolroom: state/input/env required');
  ['x', 'z', 'vx', 'vz'].forEach(k => fin(state[k], `state.${k}`));
  fin(input.moveX, 'input.moveX'); fin(input.moveZ, 'input.moveZ');
  const mag = Math.hypot(input.moveX, input.moveZ);
  if (mag > 1 + 1e-9) throw new RangeError(`poolroom: input magnitude <= 1, got ${mag}`);
  pos(dt, 'dt');
  const { drySpeedMps, wadeK, tauSec, radiusM, depthM, eyeHeightM, walls = [] } = env;
  pos(drySpeedMps, 'env.drySpeedMps'); pos(wadeK, 'env.wadeK'); pos(tauSec, 'env.tauSec');
  pos(radiusM, 'env.radiusM'); nonNeg(depthM, 'env.depthM'); pos(eyeHeightM, 'env.eyeHeightM');
  if (!Array.isArray(walls)) throw new TypeError('poolroom: env.walls must be array');
  walls.forEach((w, i) => {
    ['minX', 'maxX', 'minZ', 'maxZ'].forEach(k => fin(w?.[k], `walls[${i}].${k}`));
    if (w.minX >= w.maxX || w.minZ >= w.maxZ) throw new RangeError(`poolroom: walls[${i}] degenerate`);
  });
  const speed = drySpeedMps * wadeSpeedFactor(depthM, { wadeK });
  const tx = input.moveX * speed, tz = input.moveZ * speed;
  // 解析积分: v(t)=target+(v0-target)e^{-t/tau}, 位移闭式
  const decay = Math.exp(-dt / tauSec);
  const dispX = tx * dt + (state.vx - tx) * tauSec * (1 - decay);
  const dispZ = tz * dt + (state.vz - tz) * tauSec * (1 - decay);
  let vx = tx + (state.vx - tx) * decay;
  let vz = tz + (state.vz - tz) * decay;
  // 分轴碰撞: 先 x 后 z, 撞墙只清该轴速度, 另一轴继续滑
  const hits = (x, z) => walls.some(w =>
    x + radiusM > w.minX && x - radiusM < w.maxX &&
    z + radiusM > w.minZ && z - radiusM < w.maxZ);
  let x = state.x, z = state.z, collidedX = false, collidedZ = false;
  if (!hits(x + dispX, z)) x += dispX; else { collidedX = true; vx = 0; }
  if (!hits(x, z + dispZ)) z += dispZ; else { collidedZ = true; vz = 0; }
  return {
    x, z, vx, vz, speedMps: speed, collidedX, collidedZ,
    // 眼高随水深下沉但不没顶: 沉降量封顶眼高的一半 (声明式上限)
    eyeY: eyeHeightM - Math.min(depthM * 0.5, eyeHeightM * 0.5),
  };
}
