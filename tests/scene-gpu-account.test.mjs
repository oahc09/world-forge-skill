import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyRenderer, nearestRank, summarizeSamples,
  createTimingRing, sceneGpuVerdict, abaCompare }
  from '../adapters/threejs/detail/scene-gpu-account.js';

const HW = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11)';
const samples = (n, ms) => Array.from({ length: n }, () => ms);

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
  assert.equal(sceneGpuVerdict({ hookPresent: false, renderer: HW,
    samples: samples(100, 8) }, { targetP95Ms: 16.7 }).verdict, 'BLOCKED');
  assert.equal(sceneGpuVerdict({ hookPresent: true,
    renderer: 'SwiftShader', samples: samples(100, 8) },
    { targetP95Ms: 16.7 }).verdict, 'BLOCKED');
  assert.equal(sceneGpuVerdict({ hookPresent: true, renderer: HW,
    samples: samples(10, 8) }, { targetP95Ms: 16.7 }).verdict, 'PARTIAL');
  const dirty = [...samples(60, 8),
    ...Array.from({ length: 20 }, () => ({ ms: 8, disjoint: true }))];
  assert.equal(sceneGpuVerdict({ hookPresent: true, renderer: HW,
    samples: dirty }, { targetP95Ms: 16.7 }).verdict, 'PARTIAL');
  assert.equal(sceneGpuVerdict({ hookPresent: true, renderer: HW,
    samples: samples(100, 8), timerQuery: false },
    { targetP95Ms: 16.7 }).verdict, 'PARTIAL');
});

test('p95 目标边界: 恰等通过, 超一点 FAIL, 无目标只报数 PARTIAL', () => {
  const at = sceneGpuVerdict({ hookPresent: true, renderer: HW,
    samples: samples(100, 16.7) }, { targetP95Ms: 16.7 });
  assert.equal(at.verdict, 'PASS');
  assert.equal(at.summary.p95Ms, 16.7);
  const over = sceneGpuVerdict({ hookPresent: true, renderer: HW,
    samples: samples(100, 16.8) }, { targetP95Ms: 16.7 });
  assert.equal(over.verdict, 'FAIL');
  assert.equal(sceneGpuVerdict({ hookPresent: true, renderer: HW,
    samples: samples(100, 8) }).verdict, 'PARTIAL');
});

test('A/B/A: 漂移内报比值, 漂移外 PARTIAL 不可归因, 缺样本 BLOCKED', () => {
  const ok = abaCompare(samples(60, 10), samples(60, 8), samples(60, 10.2));
  assert.equal(ok.verdict, 'PASS');
  assert.equal(ok.effect.medianRatio, 0.8);
  const drift = abaCompare(samples(60, 10), samples(60, 8), samples(60, 13));
  assert.equal(drift.verdict, 'PARTIAL');
  assert.equal(abaCompare([], samples(60, 8), samples(60, 10)).verdict,
    'BLOCKED');
});
