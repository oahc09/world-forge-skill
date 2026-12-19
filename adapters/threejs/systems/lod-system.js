// lod-system.js @approx — 距离/屏幕占比 LOD 分档 + 迟滞防抖 + 场景降级预设
// 规格: spec/perf-tiers.md (Low/Medium/High 成本表与预算档映射)。
// 原理: 几何细节的可见性由投影尺寸决定, 不是世界距离本身——
//   直径 2r 的包围球在距离 d、竖直 FOV θ、视口高 H 时投影直径
//     diameterPx = 2r·H / (2·d·tan(θ/2))        (physical, 针孔投影)
//   diameterFrac = diameterPx / H = r / (d·tan(θ/2))
// 同一把尺子量近处大物与远处小物 (与 detail/engine-kernels
// screenSpaceErrorPx 同源: 那里量简化误差像素, 这里量物件投影占比)。
// 距离只作上限闸 (超远物件不许占高档预算), 不作主判据:
// 纯距离分档会把远处巨物 (山体/塔) 误降、近处碎件误升。
// 迟滞: 升档须越过阈值×(1+h), 降档须跌破阈值×(1-h), h 默认 0.15
// (tuned); 阈值附近来回抖动不切换, 防 popping 闪烁。跨多档的
// 大跳变 (传送/切镜头) 不受迟滞阻挡, 一次到位。
// 纯函数核可 node 单测 (tests/lod-system.test.mjs); 场景适配部分
// 鸭子类型操作 Object3D, THREE 由调用方场景提供, 本件不 import。
// 诚实边界: 包围球占比是上界代理 (细长/镂空物件高估); 隐藏小件
// 省 draw 的幅度逐场景实测 (validation/perf-tiers-20261217),
// 真机帧时间 UNVERIFIED, 本件不宣称帧率收益。

export const LOD_TIERS = ['high', 'medium', 'low', 'culled'];
// diameterFrac 下限 (含): >=high 全细节, >=medium 中档, >=low 低档,
// 以下 culled (隐藏或只留 impostor)。tuned 起始带, 见 perf-tiers.md §5:
// frac 0.18≈600px 高画面里 108px 物件; 0.05≈30px; 0.012≈7px
// (7px 以下形体不可读, 只剩色点, 隐藏损失小于 draw 成本)。
export const LOD_THRESHOLDS = { high: 0.18, medium: 0.05, low: 0.012 };
export const LOD_HYSTERESIS = 0.15;
// 各档三角保留比起始带 (tuned): 资产三档生成时按此量级减面,
// 实际以资产 .md 声明为准; 预算估算 lodBudgetPlan 用。
export const LOD_TRI_FACTOR = { high: 1, medium: 0.45, low: 0.18, culled: 0 };

function finiteNonNeg(name, v) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0)
    throw new RangeError(`${name} must be a finite non-negative number, got ${JSON.stringify(v)}`);
  return v;
}
function positive(name, v) {
  finiteNonNeg(name, v);
  if (v === 0) throw new RangeError(`${name} must be > 0, got 0`);
  return v;
}
function checkThresholds(t) {
  for (const k of ['high', 'medium', 'low']) positive(`thresholds.${k}`, t?.[k]);
  if (!(t.high > t.medium && t.medium > t.low))
    throw new RangeError(`thresholds must satisfy high > medium > low, got ${JSON.stringify(t)}`);
  return t;
}

// 纯函数: 投影直径 (像素) 与屏占比。radius/distance 同单位 (米)。
// distance=0 (相机在球心) 时占比封顶为 Infinity 语义 -> 返回大值,
// 不除零不 NaN; 调用方按 high 处理。
export function screenShare({ radius, distance, fovYDeg = 50,
    viewportHeight = 600, viewportWidth = 960 } = {}) {
  finiteNonNeg('radius', radius);
  finiteNonNeg('distance', distance);
  positive('fovYDeg', fovYDeg);
  if (fovYDeg >= 180) throw new RangeError(`fovYDeg must be < 180, got ${fovYDeg}`);
  positive('viewportHeight', viewportHeight);
  positive('viewportWidth', viewportWidth);
  const tanHalf = Math.tan((fovYDeg * Math.PI / 180) / 2);
  const diameterFrac = distance === 0 ? Infinity
    : radius / (distance * tanHalf);
  const diameterPx = diameterFrac * viewportHeight;
  // 面积占比近似: 圆投影面积 / 视口面积, 封顶 1 (超屏物件)。
  const shareArea = Math.min(1,
    (Math.PI / 4) * diameterFrac * diameterFrac
      * (viewportHeight / viewportWidth));
  return { diameterPx, diameterFrac, shareArea };
}

// 纯函数: 屏占比 -> 档位 (无迟滞的瞬时判据)。
export function tierForShare(diameterFrac, thresholds = LOD_THRESHOLDS) {
  if (typeof diameterFrac !== 'number' || Number.isNaN(diameterFrac)
      || diameterFrac < 0)
    throw new RangeError(`diameterFrac must be a non-negative number, got ${JSON.stringify(diameterFrac)}`);
  checkThresholds(thresholds);
  if (diameterFrac >= thresholds.high) return 'high';
  if (diameterFrac >= thresholds.medium) return 'medium';
  if (diameterFrac >= thresholds.low) return 'low';
  return 'culled';
}

// 纯函数: 距离 -> 档位上限闸。bands 为各档最远距离 (米, 含),
// 须 high < medium < low; 超 low 上限 -> culled。
// 只作 cap 用 (见文件头), 单独用它分档是反模式, 故命名带 Cap。
export function tierCapForDistance(distance,
    bands = { high: 40, medium: 90, low: 220 }) {
  finiteNonNeg('distance', distance);
  for (const k of ['high', 'medium', 'low']) positive(`bands.${k}`, bands?.[k]);
  if (!(bands.high < bands.medium && bands.medium < bands.low))
    throw new RangeError(`bands must satisfy high < medium < low, got ${JSON.stringify(bands)}`);
  if (distance <= bands.high) return 'high';
  if (distance <= bands.medium) return 'medium';
  if (distance <= bands.low) return 'low';
  return 'culled';
}

const tierIndex = t => {
  const i = LOD_TIERS.indexOf(t);
  if (i < 0) throw new RangeError(`unknown LOD tier: ${JSON.stringify(t)} (${LOD_TIERS.join('|')})`);
  return i;
};
// 两档取更粗者 (预算更省者)。
export function coarserTier(a, b) {
  return LOD_TIERS[Math.max(tierIndex(a), tierIndex(b))];
}

// 纯函数: 组合判据 = 屏占比档位, 再被距离上限闸压粗。
export function selectTier({ radius, distance, fovYDeg = 50,
    viewportHeight = 600, viewportWidth = 960,
    thresholds = LOD_THRESHOLDS, distanceBands = null } = {}) {
  const share = screenShare({ radius, distance, fovYDeg,
    viewportHeight, viewportWidth });
  let tier = tierForShare(share.diameterFrac, thresholds);
  if (distanceBands)
    tier = coarserTier(tier, tierCapForDistance(distance, distanceBands));
  return { tier, ...share };
}

// 纯函数: 迟滞更新。prevTier 为当前档, diameterFrac 为本帧占比。
// 升档 (变细) 须 frac >= 目标档阈值×(1+h); 降档 (变粗) 须
// frac < 当前档阈值×(1-h); 带内保持 prevTier。prevTier=null 时
// 直接瞬时判据 (首帧/新物件无历史)。
// 不变量: frac 在任一阈值 ±h 带内往返抖动, 档位不变 (单测锁)。
export function updateTier(prevTier, diameterFrac,
    { thresholds = LOD_THRESHOLDS, hysteresis = LOD_HYSTERESIS } = {}) {
  checkThresholds(thresholds);
  finiteNonNeg('hysteresis', hysteresis);
  if (hysteresis >= 1)
    throw new RangeError(`hysteresis must be < 1, got ${hysteresis}`);
  const instant = tierForShare(diameterFrac, thresholds);
  if (prevTier == null) return instant;
  const pi = tierIndex(prevTier), ii = tierIndex(instant);
  if (ii === pi) return prevTier;
  if (ii < pi) {
    // 升档: 须越过 instant 档阈值的上迟滞边; 不够则只升到
    // 满足上边条件的最细档 (可能仍比 prev 细, 大跳变部分生效)。
    for (let i = ii; i < pi; i++) {
      const t = LOD_TIERS[i];
      if (t === 'culled' || diameterFrac >= thresholds[t] * (1 + hysteresis))
        return t;
    }
    return prevTier;
  }
  // 降档: 须跌破 prev 档阈值的下迟滞边才离开 prev; 跌得更深
  // 则继续降到 instant (大跳变一次到位)。
  if (prevTier !== 'culled'
      && diameterFrac >= thresholds[prevTier] * (1 - hysteresis))
    return prevTier;
  return instant;
}

// 纯函数: 一批物件的 LOD 预算估算。items: [{radius, distance, tris,
// drawCalls?}] (drawCalls 默认 1/件); 按 selectTier 分档后以
// LOD_TRI_FACTOR 估保留三角, culled 件 draw 记 0。
// 返回逐档计数与总量; 与 declare 预算档 cap 对账由调用方/perf 门做。
export function lodBudgetPlan(items, opts = {}) {
  if (!Array.isArray(items))
    throw new RangeError('items must be an array');
  const triFactor = { ...LOD_TRI_FACTOR, ...(opts.triFactor || {}) };
  for (const k of LOD_TIERS) finiteNonNeg(`triFactor.${k}`, triFactor[k]);
  const counts = { high: 0, medium: 0, low: 0, culled: 0 };
  let trisBefore = 0, trisAfter = 0, drawBefore = 0, drawAfter = 0;
  const rows = items.map((it, i) => {
    finiteNonNeg(`items[${i}].tris`, it?.tris);
    const draw = it.drawCalls ?? 1;
    finiteNonNeg(`items[${i}].drawCalls`, draw);
    const { tier, diameterFrac } = selectTier({ ...opts,
      radius: it.radius, distance: it.distance });
    counts[tier]++;
    trisBefore += it.tris;
    trisAfter += it.tris * triFactor[tier];
    drawBefore += draw;
    if (tier !== 'culled') drawAfter += draw;
    return { index: i, tier, diameterFrac: +diameterFrac.toFixed(4),
      trisAfter: Math.round(it.tris * triFactor[tier]) };
  });
  return { counts, trisBefore, trisAfter: Math.round(trisAfter),
    drawBefore, drawAfter, rows };
}

/* ---------- 场景适配 (鸭子类型 Object3D, 无 THREE import) ---------- */

// 场景级三档预设 (spec/perf-tiers.md §3 的运行时落点):
// thresholdScale>1 使物件更早降档 (同屏占比下更省);
// castShadowMinFrac: 小于此占比的物件不投影 (影图 draw 是
// renderer.info 的大头, 小件影子在影图 texel 下不可读);
// hideBelowFrac: 小于此占比直接隐藏 (culled 的场景档收紧版);
// transparentKeep: 透明层保留上限 (按占比取最大者, TBDR overdraw);
// hidePoints: 粒子层整层开关; shadowMapSize: 方向光影图边长。
export const SCENE_TIER_PRESETS = {
  high: { thresholdScale: 1, castShadowMinFrac: 0, hideBelowFrac: 0, hideCulled: false,
    transparentKeep: Infinity, hidePoints: false, shadowMapSize: null },
  medium: { thresholdScale: 1.6, castShadowMinFrac: 0.04, hideCulled: true,
    hideBelowFrac: 0.008, transparentKeep: 4, hidePoints: false,
    shadowMapSize: 1024 },
  low: { thresholdScale: 2.8, castShadowMinFrac: 0.10, hideCulled: true,
    hideBelowFrac: 0.02, transparentKeep: 2, hidePoints: true,
    shadowMapSize: 512 },
};

function worldRadiusAndCenter(obj) {
  const geo = obj.geometry;
  if (!geo) return null;
  if (!geo.boundingSphere && geo.computeBoundingSphere)
    geo.computeBoundingSphere();
  if (!geo.boundingBox && geo.computeBoundingBox)
    geo.computeBoundingBox();
  const bs = geo.boundingSphere, bb = geo.boundingBox;
  if (!bs && !bb) return null;
  // 半径取包围球与包围盒半对角的较小者: 部件几何烘焙偏移时
  // (如 building 窗棂顶点在建筑局部坐标) 包围球半径虚高到
  // 整栋尺度, LOD 全判 high 失效 (perf-tiers 量测实证:
  // 窗件球半径 5-7m vs 盒半对角 <1m); 真球体则球半径更紧。
  let radius = bs ? bs.radius : Infinity;
  let localCenter = bs ? bs.center : null;
  if (bb) {
    const dx = bb.max.x - bb.min.x, dy = bb.max.y - bb.min.y,
      dz = bb.max.z - bb.min.z;
    const boxRadius = 0.5 * Math.hypot(dx, dy, dz);
    if (boxRadius < radius) {
      radius = boxRadius;
      localCenter = { x: (bb.min.x + bb.max.x) / 2,
        y: (bb.min.y + bb.max.y) / 2, z: (bb.min.z + bb.max.z) / 2 };
    }
  }
  // 世界缩放近似: matrixWorld 三列模长最大值 (非均匀缩放取上界)。
  const e = obj.matrixWorld?.elements;
  let scale = 1;
  if (e) scale = Math.max(
    Math.hypot(e[0], e[1], e[2]),
    Math.hypot(e[4], e[5], e[6]),
    Math.hypot(e[8], e[9], e[10]));
  // 中心世界坐标: 手工矩阵变换 (列主序), 不用 localToWorld——
  // 它要求宿主 Vector3 实例, 纯对象入参在 three 里抛错。
  let center = { x: localCenter.x, y: localCenter.y, z: localCenter.z };
  if (e) center = {
    x: e[0] * center.x + e[4] * center.y + e[8] * center.z + e[12],
    y: e[1] * center.x + e[5] * center.y + e[9] * center.z + e[13],
    z: e[2] * center.x + e[6] * center.y + e[10] * center.z + e[14],
  };
  return { radius: radius * scale, center };
}

// 对场景按档位降级 (原地改 visible/castShadow/影图尺寸), 返回审计。
// camera: {position:{x,y,z}, fov} 鸭子类型。opts 可覆盖预设字段,
// prevTiers: Map<obj,tier> 传入时走迟滞更新并回写 (逐帧调用防抖);
// 不传则瞬时判据 (静帧/首帧)。keepVisible(obj) 返回 true 的物件
// 豁免隐藏 (hero/主体声明), 但仍记档位审计。
// 注意: 隐藏父节点会连带子节点; 本函数逐 mesh 判定, 组节点本身
// 不隐藏, 避免整组误杀。已 invisible 的物件不复活 (尊重作者开关),
// 只在审计里记 skippedInvisible。
export function applySceneTier(root, camera, tierName = 'high', opts = {}) {
  if (!SCENE_TIER_PRESETS[tierName])
    throw new RangeError(`unknown scene tier: ${JSON.stringify(tierName)} (high|medium|low)`);
  const preset = { ...SCENE_TIER_PRESETS[tierName], ...opts };
  const viewportHeight = opts.viewportHeight ?? 600;
  const viewportWidth = opts.viewportWidth ?? 960;
  const fovYDeg = opts.fovYDeg ?? camera?.fov ?? 50;
  const camPos = camera?.position;
  if (!camPos || ![camPos.x, camPos.y, camPos.z].every(Number.isFinite))
    throw new RangeError('camera.position {x,y,z} finite required');
  const thresholds = {
    high: LOD_THRESHOLDS.high * preset.thresholdScale,
    medium: LOD_THRESHOLDS.medium * preset.thresholdScale,
    low: LOD_THRESHOLDS.low * preset.thresholdScale,
  };
  if (root.updateMatrixWorld) root.updateMatrixWorld(true);
  const meshes = [], lights = [];
  root.traverse(o => {
    if (o.isMesh || o.isPoints) meshes.push(o);
    if (o.isDirectionalLight && o.castShadow) lights.push(o);
  });
  const audit = { tier: tierName, preset: { ...preset,
      transparentKeep: preset.transparentKeep === Infinity
        ? null : preset.transparentKeep },
    counts: { high: 0, medium: 0, low: 0, culled: 0 },
    hidden: 0, castShadowOff: 0, transparentHidden: 0,
    pointsHidden: 0, skippedInvisible: 0, shadowMapSize: null };
  const transparent = [];
  for (const obj of meshes) {
    if (obj.visible === false) { audit.skippedInvisible++; continue; }
    const wr = worldRadiusAndCenter(obj);
    if (!wr) continue;
    const distance = Math.hypot(wr.center.x - camPos.x,
      wr.center.y - camPos.y, wr.center.z - camPos.z);
    const { diameterFrac } = screenShare({ radius: wr.radius, distance,
      fovYDeg, viewportHeight, viewportWidth });
    const prev = opts.prevTiers?.get(obj) ?? null;
    const tier = updateTier(prev, diameterFrac,
      { thresholds, hysteresis: opts.hysteresis ?? LOD_HYSTERESIS });
    if (opts.prevTiers) opts.prevTiers.set(obj, tier);
    obj.userData = obj.userData || {};
    obj.userData.wfLod = { tier, diameterFrac: +diameterFrac.toFixed(4),
      distance: +distance.toFixed(2) };
    audit.counts[tier]++;
    const keep = opts.keepVisible ? !!opts.keepVisible(obj) : false;
    if (obj.isPoints && preset.hidePoints && !keep) {
      obj.visible = false; audit.pointsHidden++; audit.hidden++;
      continue;
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    // 透明上限只管无光照叠加层 (MeshBasicMaterial 雾片/光池/辉光):
    // shader/物理透明是表面主体 (水面/玻璃), 按占比砍会砍掉主体
    // 留下雾层 (perf-tiers 量测实证湖面被砍)。表面透明的档位
    // 成本走资产参数 (transmission 开关), 不走运行时隐藏。
    if (mats.some(m => m?.transparent && m?.type === 'MeshBasicMaterial'))
      transparent.push({ obj, diameterFrac, keep });
    if (!keep && ((preset.hideCulled && tier === 'culled')
        || diameterFrac < preset.hideBelowFrac)) {
      obj.visible = false; audit.hidden++;
      continue;
    }
    if (obj.castShadow && diameterFrac < preset.castShadowMinFrac) {
      obj.castShadow = false; audit.castShadowOff++;
    }
  }
  // 透明层上限: 按占比保留最大者, 其余隐藏 (keep 豁免不占名额)。
  if (Number.isFinite(preset.transparentKeep)) {
    const ranked = transparent.filter(t => !t.keep && t.obj.visible)
      .sort((a, b) => b.diameterFrac - a.diameterFrac);
    for (const t of ranked.slice(preset.transparentKeep)) {
      t.obj.visible = false;
      audit.transparentHidden++; audit.hidden++;
    }
  }
  if (preset.shadowMapSize) {
    for (const light of lights) {
      light.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      if (light.shadow.map) {
        light.shadow.map.dispose();
        light.shadow.map = null;
      }
    }
    if (lights.length) audit.shadowMapSize = preset.shadowMapSize;
  }
  return audit;
}
