// lod-system 纯核断言: 投影占比公式/分档/距离上限闸/迟滞防抖/
// 预算估算/场景降级预设 (鸭子类型假 Object3D) + 异常输入负对照。
import {
  LOD_THRESHOLDS, SCENE_TIER_PRESETS, screenShare, tierForShare,
  tierCapForDistance, coarserTier, selectTier, updateTier,
  lodBudgetPlan, applySceneTier,
} from '../adapters/threejs/systems/lod-system.js';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const throws = (fn, name) => {
  let threw = false;
  try { fn(); } catch { threw = true; }
  ok(threw, name);
};

// 投影公式真值: fovY=90 -> tan(45)=1, frac=radius/distance
{
  const s = screenShare({ radius: 2, distance: 10, fovYDeg: 90,
    viewportHeight: 600, viewportWidth: 960 });
  ok(near(s.diameterFrac, 0.2), 'frac r/d at fov90');
  ok(near(s.diameterPx, 120), 'diameterPx = frac*H');
  ok(near(s.shareArea, Math.PI / 4 * 0.04 * 600 / 960, 1e-12),
    'shareArea circle/viewport');
  // 距离翻倍占比减半; 半径翻倍占比翻倍 (physical 不变量)
  const s2 = screenShare({ radius: 2, distance: 20, fovYDeg: 90 });
  ok(near(s2.diameterFrac, s.diameterFrac / 2), 'distance x2 frac /2');
  const s3 = screenShare({ radius: 4, distance: 10, fovYDeg: 90 });
  ok(near(s3.diameterFrac, s.diameterFrac * 2), 'radius x2 frac x2');
  // distance=0 不 NaN, 按超屏处理; shareArea 封顶 1
  const s0 = screenShare({ radius: 1, distance: 0 });
  ok(s0.diameterFrac === Infinity && s0.shareArea === 1, 'distance0 capped');
  ok(tierForShare(s0.diameterFrac) === 'high', 'distance0 high');
}

// 分档边界: 阈值含下限
{
  ok(tierForShare(LOD_THRESHOLDS.high) === 'high', 'tier high bound incl');
  ok(tierForShare(LOD_THRESHOLDS.high - 1e-9) === 'medium', 'below high medium');
  ok(tierForShare(LOD_THRESHOLDS.medium) === 'medium', 'tier medium bound');
  ok(tierForShare(LOD_THRESHOLDS.low) === 'low', 'tier low bound');
  ok(tierForShare(LOD_THRESHOLDS.low - 1e-9) === 'culled', 'below low culled');
  ok(tierForShare(0) === 'culled', 'zero culled');
}

// 距离上限闸 + 组合: 远处巨物被 cap 压粗, 近处碎件不被距离抬升
{
  ok(tierCapForDistance(40) === 'high', 'cap 40 high');
  ok(tierCapForDistance(41) === 'medium', 'cap 41 medium');
  ok(tierCapForDistance(500) === 'culled', 'cap far culled');
  ok(coarserTier('high', 'low') === 'low', 'coarser picks low');
  ok(coarserTier('medium', 'medium') === 'medium', 'coarser same');
  const giant = selectTier({ radius: 30, distance: 150, fovYDeg: 50,
    distanceBands: { high: 40, medium: 90, low: 220 } });
  ok(giant.diameterFrac >= LOD_THRESHOLDS.high && giant.tier === 'low',
    'far giant capped to low despite share');
  const speck = selectTier({ radius: 0.01, distance: 3, fovYDeg: 50,
    distanceBands: { high: 40, medium: 90, low: 220 } });
  ok(speck.tier === 'culled', 'near speck culled by share not raised');
  const noCap = selectTier({ radius: 30, distance: 150, fovYDeg: 50 });
  ok(noCap.tier === 'high', 'no bands = share only');
}

// 迟滞防抖: 阈值 ±h 带内往返不切换; 越带才切; 大跳变一次到位
{
  const h = 0.15, tMed = LOD_THRESHOLDS.medium;
  // medium 档, frac 在 tMed*(1-h)..tMed 之间抖: 保持 medium
  let tier = 'medium';
  for (const f of [tMed * 0.9, tMed * 0.99, tMed * 0.87, tMed]) {
    tier = updateTier(tier, f, { hysteresis: h });
    ok(tier === 'medium', `hysteresis hold medium at ${f.toFixed(4)}`);
  }
  // 跌破下边 -> low
  ok(updateTier('medium', tMed * (1 - h) - 1e-6) === 'low',
    'below lower edge demotes');
  // low 档回升: frac 刚过 tMed 不升, 过 tMed*(1+h) 才升
  ok(updateTier('low', tMed * 1.05) === 'low', 'above threshold not enough to promote');
  ok(updateTier('low', tMed * (1 + h) + 1e-6) === 'medium',
    'above upper edge promotes');
  // 往返抖动序列全程不切换 (负对照: 无迟滞会切)
  let t2 = 'low', switches = 0;
  for (let i = 0; i < 50; i++) {
    const f = tMed * (i % 2 ? 1.08 : 0.94);
    const nt = updateTier(t2, f, { hysteresis: h });
    if (nt !== t2) switches++;
    t2 = nt;
  }
  ok(switches === 0, 'oscillation around threshold zero switches');
  ok(tierForShare(tMed * 1.08) !== tierForShare(tMed * 0.94),
    'negative control: instant tier would switch');
  // 大跳变: high -> culled / culled -> high 一次到位
  ok(updateTier('high', 0.001) === 'culled', 'big drop high->culled');
  ok(updateTier('culled', 0.9) === 'high', 'big rise culled->high');
  // 部分升档: culled, frac 过 low 上边但不过 medium 上边 -> low
  ok(updateTier('culled', LOD_THRESHOLDS.low * 1.2) === 'low',
    'partial promotion to low');
  // 首帧无历史 = 瞬时判据
  ok(updateTier(null, 0.1) === 'medium', 'null prev instant');
  // h=0 退化为瞬时判据 (bypass 等价)
  ok(updateTier('low', tMed * 1.01, { hysteresis: 0 }) === 'medium',
    'h=0 instant');
}

// 预算估算: 分档计数 + 三角保留 + culled draw 清零
{
  const plan = lodBudgetPlan([
    { radius: 5, distance: 10, tris: 10000 },   // frac~1.07 high
    { radius: 1, distance: 20, tris: 8000 },    // frac~0.107 medium
    { radius: 0.3, distance: 20, tris: 4000 },  // frac~0.032 low
    { radius: 0.05, distance: 50, tris: 2000, drawCalls: 3 }, // culled
  ], { fovYDeg: 50 });
  ok(plan.counts.high === 1 && plan.counts.medium === 1
    && plan.counts.low === 1 && plan.counts.culled === 1, 'plan counts');
  ok(plan.trisBefore === 24000, 'plan trisBefore');
  ok(plan.trisAfter === 10000 + 3600 + 720, 'plan trisAfter factors');
  ok(plan.drawBefore === 6 && plan.drawAfter === 3, 'plan draw culled zero');
}

// 场景降级预设 (鸭子类型): low 隐藏小件/关小件影/透明上限/粒子层
{
  const mkMesh = (radius, x, opts = {}) => ({
    isMesh: true, visible: true, castShadow: true,
    geometry: { boundingSphere: { radius, center: { x: 0, y: 0, z: 0 } } },
    material: { transparent: !!opts.transparent, type: 'MeshBasicMaterial' },
    matrixWorld: { elements: [1,0,0,0, 0,1,0,0, 0,0,1,0, x,0,0,1] },
    // 无 localToWorld: 中心变换须走 matrixWorld 手工算 (three 要求 Vector3)
    userData: {},
  });
  const hero = mkMesh(3, -12);              // d=12 frac~0.54 high
  const mid = mkMesh(0.5, -20);             // frac~0.054 medium 域
  const tiny = mkMesh(0.05, -20);           // frac~0.005 culled
  const mistA = mkMesh(10, -40, { transparent: true });
  const mistB = mkMesh(8, -45, { transparent: true });
  const mistC = mkMesh(6, -50, { transparent: true });
  const points = { ...mkMesh(5, -15), isMesh: false, isPoints: true };
  const light = { isDirectionalLight: true, castShadow: true,
    shadow: { mapSize: { x: 2048, y: 2048,
      set(a, b) { this.x = a; this.y = b; } }, map: null } };
  const all = [hero, mid, tiny, mistA, mistB, mistC, points, light];
  const root = { traverse(fn) { all.forEach(fn); },
    updateMatrixWorld() {} };
  const camera = { position: { x: 0, y: 0, z: 0 }, fov: 50 };
  const audit = applySceneTier(root, camera, 'low');
  ok(hero.visible && hero.castShadow, 'low: hero kept + casts');
  ok(tiny.visible === false, 'low: tiny hidden');
  ok(mid.visible === true && mid.castShadow === false,
    'low: mid kept visible, shadow off');
  ok(points.visible === false && audit.pointsHidden === 1,
    'low: points layer hidden');
  const mistVisible = [mistA, mistB, mistC].filter(m => m.visible).length;
  ok(mistVisible === SCENE_TIER_PRESETS.low.transparentKeep,
    'low: transparent keep cap');
  ok(light.shadow.mapSize.x === 512 && audit.shadowMapSize === 512,
    'low: shadow map 512');
  ok(audit.hidden >= 3 && audit.castShadowOff >= 1, 'low: audit counts');
  ok(hero.userData.wfLod.tier === 'high', 'low: wfLod stamped');
  // high 预设不改场景 (bypass 对照)
  const hero2 = mkMesh(3, -12), tiny2 = mkMesh(0.05, -20);
  const root2 = { traverse(fn) { [hero2, tiny2].forEach(fn); },
    updateMatrixWorld() {} };
  const audit2 = applySceneTier(root2, camera, 'high');
  ok(tiny2.visible && tiny2.castShadow && audit2.hidden === 0,
    'high: no-op bypass');
  // keepVisible 豁免隐藏
  const tiny3 = mkMesh(0.05, -20);
  const root3 = { traverse(fn) { [tiny3].forEach(fn); },
    updateMatrixWorld() {} };
  applySceneTier(root3, camera, 'low', { keepVisible: () => true });
  ok(tiny3.visible === true, 'keepVisible exempts hiding');
}

// 透明上限只砍无光照叠加层, shader 水面主体不砍 (量测实证回归)
{
  const mk = (type) => ({ isMesh: true, visible: true, castShadow: false,
    geometry: { boundingSphere: { radius: 10, center: { x: 0, y: 0, z: 0 } } },
    material: { transparent: true, type }, userData: {},
    matrixWorld: { elements: [1,0,0,0, 0,1,0,0, 0,0,1,0, -30,0,0,1] } });
  const water = mk('ShaderMaterial');
  const mists = [mk('MeshBasicMaterial'), mk('MeshBasicMaterial'),
    mk('MeshBasicMaterial')];
  const root = { traverse(fn) { [water, ...mists].forEach(fn); },
    updateMatrixWorld() {} };
  const audit = applySceneTier(root,
    { position: { x: 0, y: 0, z: 0 }, fov: 50 }, 'low');
  ok(water.visible === true, 'shader water surface not capped');
  ok(mists.filter(m => m.visible).length === 2
    && audit.transparentHidden === 1, 'basic mist overlays capped to 2');
}

// 烘焙偏移几何: 包围球半径虚高时取包围盒半对角 (building 窗件实证)
{
  const win = { isMesh: true, visible: true, castShadow: true,
    geometry: { boundingSphere: { radius: 6, center: { x: 3, y: 4, z: 0 } },
      boundingBox: { min: { x: 2.6, y: 3.4, z: -0.05 },
        max: { x: 3.4, y: 4.6, z: 0.05 } } },
    material: {}, userData: {},
    matrixWorld: { elements: [1,0,0,0, 0,1,0,0, 0,0,1,0, -20,0,0,1] } };
  const root = { traverse(fn) { [win].forEach(fn); },
    updateMatrixWorld() {} };
  const camera = { position: { x: 0, y: 0, z: 0 }, fov: 50 };
  applySceneTier(root, camera, 'low');
  ok(win.userData.wfLod.diameterFrac < 0.1,
    'baked-offset part frac uses box not inflated sphere');
  ok(win.castShadow === false, 'baked-offset window shadow off at low');
}

// 异常输入负对照: 负数/NaN/类型错/阈值乱序一律抛错, 不静默分档
throws(() => screenShare({ radius: -1, distance: 10 }), 'reject negative radius');
throws(() => screenShare({ radius: 1, distance: NaN }), 'reject NaN distance');
throws(() => screenShare({ radius: 1, distance: 10, fovYDeg: 0 }), 'reject fov 0');
throws(() => screenShare({ radius: 1, distance: 10, fovYDeg: 180 }), 'reject fov 180');
throws(() => screenShare({ radius: '1', distance: 10 }), 'reject string radius');
throws(() => tierForShare(-0.1), 'reject negative frac');
throws(() => tierForShare(0.1, { high: 0.05, medium: 0.18, low: 0.01 }),
  'reject unordered thresholds');
throws(() => tierCapForDistance(-1), 'reject negative distance cap');
throws(() => tierCapForDistance(10, { high: 90, medium: 40, low: 220 }),
  'reject unordered bands');
throws(() => updateTier('ultra', 0.1), 'reject unknown prev tier');
throws(() => updateTier('low', 0.1, { hysteresis: 1 }), 'reject hysteresis 1');
throws(() => updateTier('low', 0.1, { hysteresis: -0.1 }), 'reject hysteresis neg');
throws(() => lodBudgetPlan('nope'), 'reject non-array items');
throws(() => lodBudgetPlan([{ radius: 1, distance: 10, tris: -5 }]),
  'reject negative tris');
throws(() => applySceneTier({ traverse() {} },
  { position: { x: 0, y: 0, z: 0 } }, 'ultra'), 'reject unknown scene tier');
throws(() => applySceneTier({ traverse() {} }, {}, 'low'),
  'reject missing camera position');

console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
