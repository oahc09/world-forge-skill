import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyRenderer, nearestRank, summarizeSamples,
  createTimingRing, sceneEvidence, sceneGpuVerdict, abaCompare,
  parseSceneProbeParams, QUALITY_LADDER, nextQualityTier,
  summarizeRenderStages, resourceLifecycleVerdict, soakVerdict }
  from '../adapters/threejs/detail/scene-gpu-account.js';

const HW = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11)';
const SW = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))';
const samples = (n, ms) => Array.from({ length: n }, () => ms);
// 证据齐全的硬件报告: 实测名 + webgl2 + timerQuery 显式为 true。
const hwReport = (ms = 8, extra = {}) => ({ hookPresent: true,
  measuredRenderer: HW, webgl2: true, timerQuery: true,
  samples: samples(100, ms), ...extra });

test('渲染器口径: 硬件认, 软件/虚拟/未知保守', () => {
  assert.equal(classifyRenderer(HW), 'hardware');
  assert.equal(classifyRenderer('Apple M2'), 'hardware');
  assert.equal(classifyRenderer('ANGLE (Google, Vulkan SwiftShader)'),
    'software-or-virtual');
  assert.equal(classifyRenderer('llvmpipe (LLVM 17)'), 'software-or-virtual');
  assert.equal(classifyRenderer('Mystery GPU 9000'), 'unknown');
  assert.equal(classifyRenderer(''), 'unknown');
});

test('汇总: 中位/p95/p99 最近秩, hitch 两倍中位计数', () => {
  const s = summarizeSamples([1, 2, 3, 4, 100]);
  assert.equal(s.medianMs, 3);
  assert.equal(s.p95Ms, 100); // ceil(0.95*5)=5 最近秩, 不插值
  assert.equal(s.p99Ms, 100);
  assert.equal(s.hitchCount, 1);
  assert.equal(nearestRank([10, 20, 30], 0.5), 20);
  const even = summarizeSamples([2, 4]);
  assert.equal(even.medianMs, 3);
});

test('丢弃: disjoint 与非正样本计数, 丢弃率如实', () => {
  const s = summarizeSamples([{ ms: 5 }, { ms: 6, disjoint: true },
    { ms: 0 }, { ms: -1 }, { ms: NaN }, 7]);
  assert.equal(s.valid, 2);
  assert.equal(s.disjoint, 1);
  assert.equal(s.nonPositive, 3);
  assert.equal(s.discardRate, 0.667);
});

test('环形池: 满了覆盖最旧并计数, 顺序保最近窗口', () => {
  const ring = createTimingRing(3);
  [1, 2, 3, 4, 5].forEach(v => ring.push(v));
  assert.deepEqual(ring.values(), [3, 4, 5]);
  assert.equal(ring.overwritten, 2);
  assert.throws(() => createTimingRing(0), TypeError);
});

test('判定: 缺钩子/软件后端 BLOCKED, 样本不足/丢弃高 PARTIAL', () => {
  assert.equal(sceneGpuVerdict(hwReport(8, { hookPresent: false }),
    { targetP95Ms: 16.7 }).verdict, 'BLOCKED');
  assert.equal(sceneGpuVerdict(hwReport(8, { measuredRenderer: SW }),
    { targetP95Ms: 16.7 }).verdict, 'BLOCKED');
  assert.equal(sceneGpuVerdict(hwReport(8, { samples: samples(10, 8) }),
    { targetP95Ms: 16.7 }).verdict, 'PARTIAL');
  const dirty = [...samples(60, 8),
    ...Array.from({ length: 20 }, () => ({ ms: 8, disjoint: true }))];
  assert.equal(sceneGpuVerdict(hwReport(8, { samples: dirty }),
    { targetP95Ms: 16.7 }).verdict, 'PARTIAL');
  assert.equal(sceneGpuVerdict(hwReport(8, { timerQuery: false }),
    { targetP95Ms: 16.7 }).verdict, 'PARTIAL');
});

test('p95 目标边界: 恰等通过, 超一点 FAIL, 无目标只报数 PARTIAL', () => {
  const at = sceneGpuVerdict(hwReport(16.7), { targetP95Ms: 16.7 });
  assert.equal(at.verdict, 'PASS');
  assert.equal(at.summary.p95Ms, 16.7);
  const over = sceneGpuVerdict(hwReport(16.8), { targetP95Ms: 16.7 });
  assert.equal(over.verdict, 'FAIL');
  assert.equal(sceneGpuVerdict(hwReport(8)).verdict, 'PARTIAL');
});

// ---- P0 可信度负对照 (外部 Review 复现场景) ----

test('负对照: 自报 RTX 4090 + 实测 SwiftShader 必须 BLOCKED', () => {
  const r = sceneGpuVerdict({ hookPresent: true, webgl2: true,
    timerQuery: true, measuredRenderer: SW,
    claimedRenderer: 'NVIDIA GeForce RTX 4090',
    rendererMismatch: true, samples: samples(120, 8) },
    { targetP95Ms: 16.7 });
  assert.equal(r.verdict, 'BLOCKED');
  assert.equal(r.backend, 'software-or-virtual');
  assert.equal(r.claimedBackend, 'hardware');
  assert.equal(r.rendererMismatch, true);
  assert.ok(r.anomalies.includes('renderer-mismatch'));
  assert.match(r.reason, /rendererMismatch/);
});

test('负对照: 旧字段 renderer 自报硬件、无实测名, 按 claimed 降级 BLOCKED', () => {
  // 迁移口径: 旧报告只有 renderer 时它只算 claimed, 后端
  // unknown; 采集端必须显式写 measuredRenderer 才能 PASS。
  const r = sceneGpuVerdict({ hookPresent: true, webgl2: true,
    timerQuery: true, renderer: 'NVIDIA GeForce RTX 4090',
    samples: samples(120, 8) }, { targetP95Ms: 16.7 });
  assert.equal(r.verdict, 'BLOCKED');
  assert.equal(r.backend, 'unknown');
  assert.equal(r.claimedRenderer, 'NVIDIA GeForce RTX 4090');
  assert.equal(r.measuredRenderer, '');
});

test('负对照: 软件对照 control=true 时实测硬件名也不许 PASS', () => {
  for (const extra of [{ control: true }, { softwareControl: true }]) {
    const r = sceneGpuVerdict(hwReport(8, extra),
      { targetP95Ms: 16.7 });
    assert.equal(r.verdict, 'BLOCKED');
    assert.match(r.reason, /软件对照/);
  }
  // 采集端经 opts 声明同样阻断。
  const viaOpts = sceneGpuVerdict(hwReport(8),
    { targetP95Ms: 16.7, control: true });
  assert.equal(viaOpts.verdict, 'BLOCKED');
  assert.equal(viaOpts.softwareControl, true);
});

test('负对照: timerQuery 缺字段或非 true 不得 PASS', () => {
  const missing = hwReport(8);
  delete missing.timerQuery;
  assert.equal(sceneGpuVerdict(missing,
    { targetP95Ms: 16.7 }).verdict, 'PARTIAL');
  assert.equal(sceneGpuVerdict(hwReport(8, { timerQuery: 'yes' }),
    { targetP95Ms: 16.7 }).verdict, 'PARTIAL');
});

test('负对照: webgl2 缺失/false/非 true 必须 BLOCKED', () => {
  const missing = hwReport(8);
  delete missing.webgl2;
  assert.equal(sceneGpuVerdict(missing,
    { targetP95Ms: 16.7 }).verdict, 'BLOCKED');
  assert.equal(sceneGpuVerdict(hwReport(8, { webgl2: false }),
    { targetP95Ms: 16.7 }).verdict, 'BLOCKED');
  assert.equal(sceneGpuVerdict(hwReport(8, { webgl2: 1 }),
    { targetP95Ms: 16.7 }).verdict, 'BLOCKED');
});

test('自报不一致: 实测硬件但自报软件/异类至少 PARTIAL 并记录异常', () => {
  const r = sceneGpuVerdict(hwReport(8,
    { claimedRenderer: 'SwiftShader' }), { targetP95Ms: 16.7 });
  assert.equal(r.verdict, 'PARTIAL');
  assert.equal(r.rendererMismatch, true);
  assert.ok(r.anomalies.includes('renderer-mismatch'));
  // 采集端标记不一致同样降级, 即使种类相同。
  const flagged = sceneGpuVerdict(hwReport(8,
    { claimedRenderer: 'NVIDIA GeForce RTX 4090',
      rendererMismatch: true }), { targetP95Ms: 16.7 });
  assert.equal(flagged.verdict, 'PARTIAL');
  // 自报与实测同类且未标记不一致: 不影响 PASS, 后端仍看实测。
  const ok = sceneGpuVerdict(hwReport(8,
    { claimedRenderer: 'NVIDIA GeForce RTX 4070' }),
    { targetP95Ms: 16.7 });
  assert.equal(ok.verdict, 'PASS');
  assert.equal(ok.backend, 'hardware');
});

test('claimed 空串不回退旧字段: 采集端 renderer=实测名不算自报', () => {
  const r = sceneGpuVerdict(hwReport(8,
    { claimedRenderer: '', renderer: HW }), { targetP95Ms: 16.7 });
  assert.equal(r.verdict, 'PASS');
  assert.equal(r.claimedRenderer, '');
  assert.equal(r.rendererMismatch, false);
});

test('证据评估: sceneEvidence 与判定口径一致', () => {
  const ev = sceneEvidence({ hookPresent: true, webgl2: true,
    measuredRenderer: SW, claimedRenderer: HW });
  assert.equal(ev.backend, 'software-or-virtual');
  assert.equal(ev.rendererMismatch, true);
  assert.ok(ev.blocked.length >= 1);
  assert.ok(ev.partial.some(r => r.includes('timerQuery')));
});

test('A/B/A: 证据齐全且漂移内报比值, 漂移外 PARTIAL, 缺样本 BLOCKED', () => {
  const side = ms => ({ ...hwReport(ms), verdict: 'PASS' });
  const ok = abaCompare(side(10), side(8), side(10.2));
  assert.equal(ok.verdict, 'PASS');
  assert.equal(ok.effect.medianRatio, 0.8);
  const drift = abaCompare(side(10), side(8), side(13));
  assert.equal(drift.verdict, 'PARTIAL');
  assert.equal(abaCompare({ ...side(10), samples: [] },
    side(8), side(10)).verdict, 'BLOCKED');
});

test('A/B/A 负对照: 任一侧软件/自报异常/软件对照/裸样本不得 PASS', () => {
  const side = ms => ({ ...hwReport(ms), verdict: 'PASS' });
  // B 侧实测软件、自报硬件: 整体 BLOCKED。
  const swB = { ...side(8), measuredRenderer: SW,
    claimedRenderer: 'NVIDIA GeForce RTX 4090',
    rendererMismatch: true, verdict: 'BLOCKED' };
  assert.equal(abaCompare(side(10), swB, side(10)).verdict, 'BLOCKED');
  // A2 侧软件对照。
  assert.equal(abaCompare(side(10), side(8),
    { ...side(10), control: true }).verdict, 'BLOCKED');
  // 采集端 opts.control 全局软件对照。
  assert.equal(abaCompare(side(10), side(8), side(10),
    { control: true }).verdict, 'BLOCKED');
  // B 侧 timerQuery 缺字段: 至多 PARTIAL。
  const noTimer = side(8);
  delete noTimer.timerQuery;
  delete noTimer.verdict;
  assert.equal(abaCompare(side(10), noTimer, side(10)).verdict,
    'PARTIAL');
  // B 侧自报不一致 (实测硬件): 至多 PARTIAL。
  assert.equal(abaCompare(side(10),
    { ...side(8), claimedRenderer: 'SwiftShader', verdict: 'PARTIAL' },
    side(10)).verdict, 'PARTIAL');
  // 裸样本数组无身份证据: BLOCKED (迁移: 调用方须传完整报告)。
  assert.equal(abaCompare(samples(60, 10), samples(60, 8),
    samples(60, 10)).verdict, 'BLOCKED');
  // 任一侧 FAIL: 整体 FAIL, 比值仅诊断。
  assert.equal(abaCompare(side(10),
    { ...side(30), verdict: 'FAIL' }, side(10)).verdict, 'FAIL');
});

// ---- 任务 20-24 纯核: 参数 / 动态质量 / 阶段 / 生命周期 ----

test('探针参数: 合法值解析, 非法值回退, 数值钳制', () => {
  assert.deepEqual(
    parseSceneProbeParams('?probe=1&width=1920&height=1080'
      + '&pixelRatio=1.5&quality=low'),
    { probe: true, width: 1920, height: 1080, pixelRatio: 1.5,
      quality: 'low' });
  assert.deepEqual(parseSceneProbeParams(''),
    { probe: false, width: null, height: null, pixelRatio: null,
      quality: 'high' });
  const bad = parseSceneProbeParams(
    '?width=99999&height=-3&pixelRatio=99&quality=ultra');
  assert.equal(bad.width, null);
  assert.equal(bad.height, null);
  assert.equal(bad.pixelRatio, null);
  assert.equal(bad.quality, 'high');
});

test('动态质量: 超目标逐档降, 远低升一档, floor 下限不破', () => {
  const down = nextQualityTier({ p95Ms: 25, targetP95Ms: 16.7,
    tier: 'high' });
  assert.equal(down.tier, 'medium');
  assert.equal(down.changed, true);
  assert.ok(down.pixelRatioCap < QUALITY_LADDER[0].pixelRatioCap);
  const hold = nextQualityTier({ p95Ms: 16, targetP95Ms: 16.7,
    tier: 'medium' });
  assert.equal(hold.tier, 'medium');
  assert.equal(hold.changed, false);
  const up = nextQualityTier({ p95Ms: 5, targetP95Ms: 16.7,
    tier: 'low' });
  assert.equal(up.tier, 'medium');
  const floor = nextQualityTier({ p95Ms: 40, targetP95Ms: 16.7,
    tier: 'floor' });
  assert.equal(floor.tier, 'floor');
  assert.equal(floor.atFloor, true);
  assert.ok(floor.pixelRatioCap >= 0.75);
  assert.ok(floor.shadowMapSize >= 512);
  assert.equal(nextQualityTier({}).changed, false);
});

test('分阶段计时: 数组与标量都汇总, 非法值忽略', () => {
  const s = summarizeRenderStages({ shadow: [2, 2, 2], main: 8,
    junk: 'x' });
  assert.equal(s.shadow.medianMs, 2);
  assert.equal(s.main.p95Ms, 8);
  assert.equal(s.junk.valid, 0);
  assert.deepEqual(summarizeRenderStages(null), {});
});

test('资源生命周期: 回落 PASS, 增长 FAIL, 缺数据 BLOCKED', () => {
  const counts = (g, t, p) =>
    ({ geometries: g, textures: t, programs: p });
  assert.equal(resourceLifecycleVerdict({
    baseline: counts(10, 5, 3), current: counts(11, 5, 3),
    disposed: 40, created: 41 }).verdict, 'PASS');
  const leak = resourceLifecycleVerdict({
    baseline: counts(10, 5, 3), current: counts(30, 5, 3) });
  assert.equal(leak.verdict, 'FAIL');
  assert.match(leak.reason, /geometries \+20/);
  assert.equal(resourceLifecycleVerdict({
    windowSamples: [counts(10, 5, 3), counts(10, 5, 3),
      counts(25, 5, 3)] }).verdict, 'FAIL');
  assert.equal(resourceLifecycleVerdict({
    windowSamples: [counts(10, 5, 3), counts(10, 5, 3)] }).verdict,
    'PARTIAL');
  assert.equal(resourceLifecycleVerdict({}).verdict, 'BLOCKED');
  assert.equal(resourceLifecycleVerdict({
    baseline: counts(10, 5, 3) }).verdict, 'BLOCKED');
  // 未执行 dispose 时计数一致也只算 PARTIAL, 回落未证。
  assert.equal(resourceLifecycleVerdict({
    baseline: counts(10, 5, 3), current: counts(10, 5, 3),
    disposed: 0 }).verdict, 'PARTIAL');
});

test('耐久模式须测足时长、运行期增长、主动释放和冷启动回落', () => {
  const cold = { geometries: 0, textures: 0, programs: 0 };
  const live = { geometries: 2, textures: 1, programs: 3 };
  const run = { baseline: cold, current: cold, elapsedMs: 2000, frames: 120,
    disposed: 7, windowSamples: [live, live, live] };
  const check = patch => soakVerdict({ ...run, ...patch }, 2).verdict;
  assert.equal(check({}), 'PASS');
  assert.equal(check({ elapsedMs: 1999 }), 'BLOCKED');
  assert.equal(check({ baseline: null }), 'BLOCKED');
  assert.equal(check({ windowSamples: [live, live, { ...live, textures: 2 }] }), 'FAIL');
  assert.equal(check({ current: { ...cold, programs: 1 } }), 'FAIL');
  assert.equal(check({ disposed: 0 }), 'PARTIAL');
  assert.equal(check({ windowSamples: [cold, cold, cold] }), 'PARTIAL');
});
