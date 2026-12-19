// kernels.test.mjs — 性质断言：解析真值/暴力全集对照，不测实现细节自证
import assert from 'node:assert';
import * as K from '../adapters/threejs/detail/engine-kernels.js';

let count = 0;
const metrics = {};
function ok(cond, msg) { count++; assert.ok(cond, msg); }
function eq(a, b, msg) { count++; assert.deepStrictEqual(a, b, msg); }
function near(a, b, eps, msg) { count++; assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`); }
const sorted = a => [...a].sort((x, y) => x - y);

// ---------- BVH 剔除 = 暴力全集（多场景多随机视锥）----------
function randomScene(seed, n, spread = 100) {
  const rng = K.mulberry32(seed); const items = [];
  for (let i = 0; i < n; i++) {
    const p = [rng() * spread, rng() * spread, rng() * spread];
    const s = 0.2 + rng() * 3;
    items.push({ id: i, min: p.map(v => v - s / 2), max: p.map(v => v + s / 2) });
  }
  return items;
}
for (const seed of [11, 22, 33]) {
  const items = randomScene(seed, 800);
  for (const strategy of ['sah', 'midpoint']) {
    const root = K.buildBVH(items, { strategy, maxLeaf: 4 });
    const rng = K.mulberry32(seed * 7);
    for (let q = 0; q < 60; q++) {
      const c = [rng() * 100, rng() * 100, rng() * 100];
      const half = 2 + rng() * 20;
      const planes = K.boxFrustum(c.map(v => v - half), c.map(v => v + half));
      eq(sorted(K.queryFrustumBVH(root, planes)), sorted(K.bruteForceFrustum(items, planes)),
        `BVH=${strategy} seed=${seed} q=${q} 必须与暴力一致（保守剔除不误剔）`);
    }
    // 全包视锥 = 全集；全外视锥 = 空集
    eq(sorted(K.queryFrustumBVH(root, K.boxFrustum([-10,-10,-10],[200,200,200]))).length, 800, '全包视锥返回全集');
    eq(K.queryFrustumBVH(root, K.boxFrustum([500,500,500],[600,600,600])).length, 0, '全外视锥返回空集');
  }
}
// 退化：空场景、单物、同质心多物（extent=0 不死循环）
eq(K.queryFrustumBVH(K.buildBVH([]), K.boxFrustum([0,0,0],[1,1,1])), [], '空 BVH');
{
  const same = Array.from({length: 50}, (_, i) => ({ id: i, min: [0,0,0], max: [1,1,1] }));
  const root = K.buildBVH(same, { strategy: 'sah' });
  eq(K.queryFrustumBVH(root, K.boxFrustum([-1,-1,-1],[2,2,2])).length, 50, '同质心退化场景全集');
  eq(K.queryFrustumBVH(root, K.boxFrustum([5,5,5],[6,6,6])).length, 0, '同质心退化场景空集');
}
// SAH vs 中点：大小混合场景（大面板+小物件）SAH 访问节点显著更少
{
  const rng = K.mulberry32(3); const items = []; let id = 0;
  for (let i = 0; i < 50; i++) { const p = [rng()*100, 0, rng()*100];
    items.push({ id: id++, min: [p[0]-15,-0.5,p[2]-15], max: [p[0]+15,0.5,p[2]+15] }); }
  for (let i = 0; i < 3000; i++) { const p = [rng()*100, rng()*20, rng()*100];
    items.push({ id: id++, min: p.map(v => v-0.3), max: p.map(v => v+0.3) }); }
  const r2 = K.mulberry32(4); const queries = [];
  for (let q = 0; q < 200; q++) { const c = [r2()*100, r2()*20, r2()*100];
    queries.push(K.boxFrustum(c.map(v => v-5), c.map(v => v+5))); }
  const res = {};
  for (const strategy of ['sah', 'midpoint']) {
    const root = K.buildBVH(items, { strategy, maxLeaf: 4 });
    let visited = 0, itemTests = 0;
    for (const planes of queries) {
      const st = { visited: 0, itemTests: 0 };
      K.queryFrustumBVH(root, planes, st);
      visited += st.visited; itemTests += st.itemTests;
    }
    res[strategy] = { visitedPerQuery: visited / 200, itemTestsPerQuery: itemTests / 200, ...K.bvhStats(root) };
  }
  metrics.bvhBigSmallMix = res;
  ok(res.sah.visitedPerQuery < 0.85 * res.midpoint.visitedPerQuery,
    `SAH 访问节点应显著少于中点: ${res.sah.visitedPerQuery} vs ${res.midpoint.visitedPerQuery}`);
  // 暴力对照：每查询逐项测试数 = 3050，BVH itemTests 应小两个数量级
  ok(res.sah.itemTestsPerQuery < 3050 / 20, 'BVH 逐项测试远少于暴力全集');
}

// ---------- LOD 屏幕误差：解析真值 + 单调性 ----------
{
  // ε=0.1m, d=10m, fov60, H=1080: p = 0.1*1080/(2*10*tan30°) = 108/11.547 = 9.353px
  near(K.screenSpaceErrorPx({ geometricError: 0.1, distance: 10, fovYDeg: 60, viewportHeight: 1080 }),
    0.1 * 1080 / (2 * 10 * Math.tan(Math.PI / 6)), 1e-9, '屏幕误差公式解析值');
  const e10 = K.screenSpaceErrorPx({ geometricError: 0.1, distance: 10 });
  const e20 = K.screenSpaceErrorPx({ geometricError: 0.1, distance: 20 });
  near(e20, e10 / 2, 1e-9, '距离翻倍误差减半');
  let prev = Infinity;
  for (let d = 1; d <= 200; d += 7) {
    const e = K.screenSpaceErrorPx({ geometricError: 0.05, distance: d });
    ok(e < prev, '屏幕误差随距离严格单调减'); prev = e;
  }
  const levels = [
    { error: 0.01, triangles: 10000 }, { error: 0.05, triangles: 3000 },
    { error: 0.2, triangles: 800 }, { error: 1.0, triangles: 100 },
  ];
  // 近处选最细、远处选最粗、中间单调变粗（三角数随距离单调不增）
  eq(K.selectLOD(levels, 2).triangles, 10000, '近处最细');
  eq(K.selectLOD(levels, 5000).triangles, 100, '远处最粗');
  let prevTri = Infinity;
  for (let d = 1; d <= 1000; d *= 1.5) {
    const tri = K.selectLOD(levels, d).triangles;
    ok(tri <= prevTri, 'LOD 三角数随距离单调不增'); prevTri = tri;
  }
  // 选出的等级屏幕误差 <= 阈值（除非已是最细仍超）
  for (const d of [30, 80, 200]) {
    const lv = K.selectLOD(levels, d, { thresholdPx: 1 });
    ok(K.screenSpaceErrorPx({ geometricError: lv.error, distance: d }) <= 1 || lv.error === 0.01,
      'LOD 选择满足像素阈值');
  }
  metrics.lodExample = { errAt10m: +e10.toFixed(3), errAt20m: +e20.toFixed(3) };
}

// ---------- 变换脏传播：计数精确 + 世界变换解析真值 ----------
{
  // 链 root->a->b->c 与旁支 root->x
  const tree = K.createTransformTree([
    { id: 'root', parent: null, t: [1, 0, 0] },
    { id: 'a', parent: 'root', t: [0, 2, 0] },
    { id: 'b', parent: 'a', t: [0, 0, 3] },
    { id: 'c', parent: 'b', t: [4, 0, 0] },
    { id: 'x', parent: 'root', t: [0, 9, 0] },
  ]);
  eq(K.updateTransforms(tree), 5, '首帧全重算');
  eq(K.mat4Translation(tree.map.get('c').world), [5, 2, 3], '世界平移=链上平移和');
  eq(K.updateTransforms(tree), 0, '静止帧零重算（整棵剪枝）');
  K.setLocal(tree, 'b', { t: [0, 0, 30] });
  eq(K.updateTransforms(tree), 2, '改 b 只重算 b,c 子树');
  eq(K.mat4Translation(tree.map.get('c').world), [5, 2, 30], '脏传播后世界变换正确');
  eq(K.mat4Translation(tree.map.get('x').world), [1, 9, 0], '旁支不受影响');
  K.setLocal(tree, 'root', { t: [10, 0, 0] });
  eq(K.updateTransforms(tree), 5, '改根全重算');
  // 旋转+缩放组合：绕 Z 90°，子节点 (1,0,0) -> (0,1,0)；父缩放 2 -> (0,2,0)
  const s = Math.SQRT1_2;
  const tree2 = K.createTransformTree([
    { id: 'p', parent: null, t: [0,0,0], q: [0,0,s,s], s: [2,2,2] },
    { id: 'k', parent: 'p', t: [1,0,0] },
  ]);
  K.updateTransforms(tree2);
  const wt = K.mat4Translation(tree2.map.get('k').world);
  near(wt[0], 0, 1e-9, '旋转缩放组合 x'); near(wt[1], 2, 1e-9, '旋转缩放组合 y');
  metrics.dirtyPropagation = { firstFrame: 5, staticFrame: 0, subtreeEdit: 2, rootEdit: 5 };
}

// ---------- 姿态混合：权重归一、端点精确、半球对齐、slerp 恒速 ----------
{
  eq(K.normalizeWeights([2, 2]).reduce((a, b) => a + b), 1, '权重归一和=1');
  near(K.normalizeWeights([1, 2, 3]).reduce((a, b) => a + b), 1, 1e-12, '三权重归一');
  const poseA = [{ t: [0,0,0], q: [0,0,0,1], s: [1,1,1] }, { t: [1,0,0], q: [0,0,0,1], s: [1,1,1] }];
  const poseB = [{ t: [2,0,0], q: [0,0,Math.SQRT1_2,Math.SQRT1_2], s: [3,1,1] },
                 { t: [1,2,0], q: [0,0,0,1], s: [1,1,1] }];
  eq(K.blendPoses([poseA, poseB], [1, 0]), poseA, '端点 w=1 精确');
  eq(K.blendPoses([poseA, poseB], [0, 5]), poseB, '端点 w 归一后精确');
  const mid = K.blendPoses([poseA, poseB], [1, 1]);
  eq(mid[0].t, [1,0,0], '平移中点');
  eq(mid[0].s, [2,1,1], '缩放中点');
  // 绕 Z 0°->90° 中点 = 45°: q=[0,0,sin22.5°,cos22.5°]
  near(mid[0].q[2], Math.sin(Math.PI / 8), 1e-9, 'slerp 中点角度');
  near(Math.hypot(...mid[0].q), 1, 1e-12, '混合四元数单位长');
  // q 与 -q 同旋转：混合不得抵消
  const poseNeg = [{ t: [0,0,0], q: [0,0,0,-1], s: [1,1,1] }, poseA[1]];
  const same = K.blendPoses([poseA, poseNeg], [1, 1]);
  near(Math.abs(same[0].q[3]), 1, 1e-9, '半球对齐：q/-q 混合仍为恒等旋转');
  // slerp 恒速：等分参数对应等角度增量（与 nlerp 对照）
  const q0 = [0,0,0,1], q1 = [0,0,Math.SQRT1_2,Math.SQRT1_2];
  const angleAt = t => 2 * Math.acos(Math.min(1, Math.abs(K.slerpQuat(q0, q1, t)[3])));
  near(angleAt(0.25), Math.PI / 8, 1e-9, 'slerp 1/4 处 22.5°');
  near(angleAt(0.5), Math.PI / 4, 1e-9, 'slerp 1/2 处 45°');
  // 三姿态混合权重和与单位长
  const poseC = [{ t: [0,3,0], q: [Math.SQRT1_2,0,0,Math.SQRT1_2], s: [1,2,1] }, poseA[1]];
  const tri = K.blendPoses([poseA, poseB, poseC], [2, 3, 5]);
  near(Math.hypot(...tri[0].q), 1, 1e-12, '三姿态混合单位长');
  near(tri[0].t[0], 0.3 * 2, 1e-12, '三姿态平移加权'); // w=[0.2,0.3,0.5], x=0.3*2
}

// ---------- 固定步长：帧率无关确定性 + 插值 + 死亡螺旋钳制 ----------
{
  function runAtFps(fps, seconds = 2) {
    const stepper = K.createFixedStepper({ dt: 1 / 120 });
    const state = { x: 0, v: 10 }; // 弹簧振子 x''=-k x，半隐式欧拉
    const step = dt => { state.v += -25 * state.x * dt; state.x += state.v * dt; };
    const frames = Math.round(fps * seconds);
    for (let f = 0; f < frames; f++) stepper.advance(1 / fps, step);
    return { ...state, steps: stepper.stepsTotal, simTime: stepper.simTime };
  }
  const r30 = runAtFps(30), r60 = runAtFps(60), r144 = runAtFps(144);
  eq(r30.steps, 240, '2s@dt=1/120 共 240 步');
  eq(r60.steps, 240, '60fps 步数一致');
  eq(r144.steps, 240, '144fps 步数一致');
  ok(r30.x === r60.x && r60.x === r144.x && r30.v === r144.v,
    '不同帧率轨迹逐位一致（确定性）');
  metrics.fixedStep = { x: +r30.x.toFixed(6), steps: r30.steps };
  // alpha 在 [0,1)，插值端点
  const st = K.createFixedStepper({ dt: 0.1 });
  const adv = st.advance(0.25, () => {});
  eq(adv.steps, 2, '0.25s@dt=0.1 走 2 步');
  near(adv.alpha, 0.5, 1e-9, 'alpha=余量/dt');
  eq(K.lerpVec3([0,0,0], [10,0,0], 0), [0,0,0], '插值 alpha=0 为 prev');
  eq(K.lerpVec3([0,0,0], [10,0,0], 1), [10,0,0], '插值 alpha=1 为 curr');
  // 死亡螺旋钳制：单帧 10s 只走 maxSteps 并报告丢弃
  const st2 = K.createFixedStepper({ dt: 1 / 120, maxSteps: 8 });
  const adv2 = st2.advance(10, () => {});
  eq(adv2.steps, 8, '钳制步数');
  ok(adv2.dropped > 9.9, '丢弃余量被报告（慢动作而非螺旋）');
  // bypass 对照：可变步长积分在不同帧率下结果不同（证明固定步长在工作）
  function runVariable(fps) {
    const state = { x: 0, v: 10 }; const dt = 1 / fps;
    for (let f = 0; f < fps * 2; f++) { state.v += -25 * state.x * dt; state.x += state.v * dt; }
    return state.x;
  }
  ok(Math.abs(runVariable(30) - runVariable(144)) > 1e-4, '可变步长帧率相关（bypass 对照）');
  metrics.variableStepDivergence = +Math.abs(runVariable(30) - runVariable(144)).toFixed(6);
}

// ---------- 空间哈希 = 暴力邻域 ----------
{
  const rng = K.mulberry32(99); const points = [];
  for (let i = 0; i < 2000; i++) points.push({ id: i, pos: [rng()*100, rng()*100, rng()*100] });
  const hash = K.createSpatialHash(5);
  for (const p of points) hash.insert(p.id, p.pos);
  let candTotal = 0;
  const r2 = K.mulberry32(5);
  for (let q = 0; q < 100; q++) {
    const c = [r2()*100, r2()*100, r2()*100];
    const radius = 1 + r2() * 9;
    const stats = { candidates: 0 };
    eq(hash.queryRadius(c, radius, stats), K.bruteForceRadius(points, c, radius),
      `空间哈希 q=${q} 与暴力一致`);
    candTotal += stats.candidates;
  }
  metrics.spatialHash = { candidatesPerQuery: +(candTotal / 100).toFixed(1), brutePerQuery: 2000 };
  ok(candTotal / 100 < 2000 / 5, '候选数远少于暴力全集');
  // 边界：恰在半径上、负坐标
  const h2 = K.createSpatialHash(2);
  h2.insert(1, [-3, 0, 0]); h2.insert(2, [3, 0, 0]); h2.insert(3, [3.01, 0, 0]);
  eq(h2.queryRadius([0,0,0], 3), [1, 2], '半径边界包含、负坐标正确');
}

// ---------- LRU 字节记账 ----------
{
  const cache = K.createResourceCache({ budgetBytes: 100 });
  cache.put('a', 40); cache.put('b', 40);
  eq(cache.residentBytes, 80, '字节账');
  const r = cache.put('c', 40); // 挤掉 LRU a
  eq(r.evicted, ['a'], '淘汰最久未用');
  eq(cache.residentBytes, 80, '淘汰后账平');
  ok(!cache.has('a') && cache.has('b') && cache.has('c'), '淘汰后驻留集');
  cache.get('b'); // b 变 MRU
  const r2 = cache.put('d', 40);
  eq(r2.evicted, ['c'], 'get 刷新新近度后淘汰 c');
  eq(cache.keysLRUtoMRU(), ['b', 'd'], 'LRU 顺序');
  const big = cache.put('huge', 101);
  ok(!big.stored && cache.residentBytes === 80, '超预算单品拒绝且不挤爆');
  cache.put('b', 10); // 更新已有：账调整且变 MRU
  eq(cache.residentBytes, 50, '更新已有条目字节账');
  eq(cache.keysLRUtoMRU(), ['d', 'b'], '更新刷新新近度');
  ok(cache.residentBytes <= 100, '不变量 resident<=budget');
}

// ---------- SoA/AoS 等价 + 绘制排序 ----------
{
  const rng = K.mulberry32(8); const n = 500;
  const aos = [], soa = { x: [], y: [], z: [], vx: [], vy: [], vz: [] };
  for (let i = 0; i < n; i++) {
    const e = { x: rng()*10, y: rng()*10, z: rng()*10, vx: rng(), vy: rng(), vz: rng(), hp: 100, name: 'e' + i };
    aos.push(e);
    soa.x.push(e.x); soa.y.push(e.y); soa.z.push(e.z);
    soa.vx.push(e.vx); soa.vy.push(e.vy); soa.vz.push(e.vz);
  }
  for (let s = 0; s < 120; s++) { K.integrateAoS(aos, 1/120); K.integrateSoA(soa, 1/120); }
  let maxDiff = 0;
  for (let i = 0; i < n; i++) maxDiff = Math.max(maxDiff,
    Math.abs(aos[i].x - soa.x[i]), Math.abs(aos[i].y - soa.y[i]), Math.abs(aos[i].z - soa.z[i]));
  ok(maxDiff === 0, 'SoA/AoS 数值逐位等价（布局不改语义）');
  // 字节账：AoS 每实体触碰整对象（含 hp/name 等无关字段），SoA 只触碰 6 个 double 流
  metrics.soaAos = { soaBytesPerEntity: 6 * 8, note: 'AoS 另带无关字段进缓存行，真收益须真机剖析' };

  const items = [
    { id: 1, materialId: 2, depth: 1, transparent: false },
    { id: 2, materialId: 1, depth: 2, transparent: false },
    { id: 3, materialId: 2, depth: 3, transparent: false },
    { id: 4, materialId: 1, depth: 1, transparent: true },
    { id: 5, materialId: 1, depth: 8, transparent: true },
  ];
  const sortedItems = K.sortDrawItems(items);
  eq(sortedItems.map(i => i.id), [2, 1, 3, 5, 4], '不透明按材质+前到后，透明后到前且在最后');
  eq(K.countStateSwitches(sortedItems.filter(i => !i.transparent)), 1, '不透明状态切换最小化');
  const naive = [...items].sort((a, b) => a.depth - b.depth);
  ok(K.countStateSwitches(naive.filter(i => !i.transparent)) >= 2, 'bypass：纯深度序状态切换更多');
}

console.log(`PASS ${count} assertions`);
console.log(JSON.stringify(metrics, null, 1));
