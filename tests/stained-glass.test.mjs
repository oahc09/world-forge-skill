import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  paneHash, shellLod, occluderTint, occluderTintPcf, stainedIncident, glassTint,
  paneField, leadFraction, cutBodyIntoPanes, paneAssembly, paneFlightPos,
  castSlide, castMix, hgPhase, volumeMarch,
  createLightCache, lightCacheFrame, lightCacheInvalidate,
} from '../adapters/threejs/detail/stained-glass.js';

test('paneHash 确定且域内', () => {
  assert.equal(paneHash(7, 1), paneHash(7, 1));
  assert.notEqual(paneHash(7, 1), paneHash(7, 2));
  for (let i = 0; i < 200; i++) { const v = paneHash(i, 3); assert.ok(v >= 0 && v < 1); }
});

test('shellLod 随距离单调展宽并钳制', () => {
  assert.equal(shellLod(-5), 0.8);
  assert.ok(shellLod(10) > shellLod(2));
  assert.equal(shellLod(1000), 4.2);
  assert.throws(() => shellLod(1, { lodMax: 0.1 }), RangeError);
});

test('occluderTint 同深受光/身后吃染色/石断光', () => {
  assert.deepEqual(occluderTint(0.5, 0.5, [0, 0, 0]), [1, 1, 1]); // 自身表面防 acne
  assert.deepEqual(occluderTint(0.6, 0.5, [0, 0, 0]), [0, 0, 0]); // 石后全黑
  assert.deepEqual(occluderTint(0.6, 0.5, [1, 0.2, 0.1]), [1, 0.2, 0.1]); // 玻璃染色
  assert.deepEqual(occluderTint(0.4, 0.5, [0, 0, 0]), [1, 1, 1]); // 遮挡者之前
});

test('occluderTintPcf 软边平均', () => {
  const c = occluderTintPcf([
    { receiverZ: 0.6, occluderZ: 0.5, tint: [0, 0, 0] },
    { receiverZ: 0.4, occluderZ: 0.5, tint: [0, 0, 0] },
  ]);
  assert.deepEqual(c, [0.5, 0.5, 0.5]);
  assert.throws(() => occluderTintPcf([]), TypeError);
});

test('stainedIncident 双层乘积且 tint 超 1 抛错', () => {
  assert.deepEqual(stainedIncident([4, 3, 2], [1, 0.5, 0], [0.5, 1, 1]), [2, 1.5, 0]);
  assert.deepEqual(stainedIncident([4, 3, 2], [0, 0, 0], [1, 1, 1]), [0, 0, 0]);
  assert.throws(() => stainedIncident([1, 1, 1], [1.2, 1, 1], [1, 1, 1]), RangeError);
});

test('glassTint 铅条压暗且钳 1', () => {
  const clear = glassTint([0.25, 0.04, 1], 0);
  assert.ok(clear[2] <= 1 && clear[0] > 0.25); // gamma 提亮
  const lead = glassTint([0.25, 0.04, 1], 1);
  assert.ok(lead[0] < clear[0] * 0.2);
  assert.throws(() => glassTint([1, 1, 1], 1.5), RangeError);
});

test('paneField 同点确定/周期环绕/铅条在缝心', () => {
  const a = paneField(1.3, 2.7), b = paneField(1.3, 2.7);
  assert.deepEqual(a, b);
  assert.equal(paneField(1.3 + 7, 2.7).paneId, a.paneId); // 周期
  assert.ok(a.leadMask >= 0 && a.leadMask <= 1);
  assert.ok(a.depth >= 0.12 && a.depth <= 1);
  // 缝心 gap≈0 处 leadMask 应接近 1: 扫网格找最小 gap 点
  let best = null;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const f = paneField(x / 64 * 7, y / 64 * 7);
    if (!best || f.gap < best.gap) best = f;
  }
  assert.ok(best.leadMask > 0.9, `gap=${best.gap} lead=${best.leadMask}`);
});

test('leadFraction 占幅合理且随铅宽增', () => {
  const f = leadFraction();
  assert.ok(f > 0.02 && f < 0.6, `leadFraction=${f}`);
  assert.ok(leadFraction({ leadW0: 0.1, leadW1: 0.3 }) > f);
});

test('cutBodyIntoPanes 三角守恒/顶点分裂/序坐标', () => {
  // 两三角共享边, 左右两片
  const positions = [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]];
  const uvs = [[0.9, 0.5], [0.5, 0.9], [0.1, 0.5], [0.5, 0.1]];
  const normals = positions.map(() => [0, 0, 1]);
  const index = [0, 1, 3, 1, 2, 3];
  const r = cutBodyIntoPanes({ positions, uvs, normals, index, paneIdAt: u => (u > 0.5 ? 1 : 2) });
  assert.equal(r.triangleCount, 2);
  assert.equal(r.index.length, 6);
  assert.ok(r.vertexFrom.length >= 4); // 缝上共享顶点分裂
  assert.equal(r.panes.length, 2);
  for (const p of r.panes) {
    assert.ok(p.orderCoord >= 0 && p.orderCoord <= 1);
    assert.equal(p.randoms.length, 3);
  }
  assert.throws(() => cutBodyIntoPanes({ positions, uvs, normals, index: [0, 1], paneIdAt: () => 0 }), RangeError);
});

test('paneAssembly 端点/鼻先/热冷却', () => {
  const nose = { orderCoord: 0, randoms: [0, 0, 0] };
  const tail = { orderCoord: 1, randoms: [0, 0, 0] };
  assert.ok(paneAssembly(nose, 0).release < paneAssembly(tail, 0).release);
  assert.equal(paneAssembly(nose, -1).k, 0);
  assert.equal(paneAssembly(nose, 10).k, 1);
  assert.equal(paneAssembly(nose, 10).loose, 0);
  const rel = paneAssembly(nose, 0).release, dur = paneAssembly(nose, 0).duration;
  const atSet = paneAssembly(nose, rel + dur).heat;
  const later = paneAssembly(nose, rel + dur + 2).heat;
  assert.ok(atSet > 0.9 && later < atSet * 0.1, `heat ${atSet} -> ${later}`);
  // goes 反向: t 大时 k 回 0(已回窗)
  assert.equal(paneAssembly(nose, 10, { goes: true }).k, 0);
});

test('paneFlightPos 端点精确/中途隆起', () => {
  const home = [0, 0, 0], body = [2, 0, 0], dir = [0, 1, 0];
  assert.deepEqual(paneFlightPos(home, body, dir, 1, { k: 0, bulge: 0 }), home);
  assert.deepEqual(paneFlightPos(home, body, dir, 1, { k: 1, bulge: 0 }), body);
  const mid = paneFlightPos(home, body, dir, 1, { k: 0.5, bulge: 1 });
  assert.deepEqual(mid, [1, 1, 0]);
});

test('castSlide 正下中心/衰减/天顶钳制', () => {
  const down = castSlide([0, -1, 0], 1, 4);
  assert.deepEqual(down.uv, [0.5, 0.5]);
  assert.ok(down.fall > 0.8);
  assert.equal(castSlide([0, -1, 0], 5, 4).fall, 0); // reach 外
  const up = castSlide([0, 1, 0], 1, 4);
  assert.equal(up.clamped, true);
  assert.ok(up.uv.every(Number.isFinite));
  assert.ok(castSlide([1, 0, 0], 3, 4).lod > castSlide([1, 0, 0], 1, 4).lod);
});

test('castMix 端点与域外', () => {
  assert.deepEqual(castMix([1, 0, 0], [0, 1, 0], 0), [1, 0, 0]);
  assert.deepEqual(castMix([1, 0, 0], [0, 1, 0], 1), [0, 1, 0]);
  assert.throws(() => castMix([1, 0, 0], [0, 1, 0], 2), RangeError);
});

test('hgPhase 前向强/钳制/域外', () => {
  assert.ok(hgPhase(1, 0.5) > hgPhase(-1, 0.5));
  assert.ok(hgPhase(0.999, 0.9) <= 0.5);
  assert.throws(() => hgPhase(2), RangeError);
});

test('volumeMarch 透射单调/步长递增/零密度无散射', () => {
  const r = volumeMarch({ far: 30, density: () => 0.05, lightAt: () => [1, 0.5, 0.25] });
  assert.ok(r.transmittance > 0 && r.transmittance < 1);
  assert.ok(r.scatter[0] > r.scatter[1] && r.scatter[1] > r.scatter[2]);
  for (let i = 1; i < r.stepSizes.length; i++) assert.ok(r.stepSizes[i] >= r.stepSizes[i - 1]);
  const clear = volumeMarch({ far: 30, density: () => 0, lightAt: () => [1, 1, 1] });
  assert.equal(clear.transmittance, 1);
  assert.deepEqual(clear.scatter, [0, 0, 0]);
  assert.throws(() => volumeMarch({ far: 0.1, density: () => 0, lightAt: () => [0, 0, 0] }), RangeError);
});

test('lightCache 静层只渲一次/失效重渲', () => {
  const c = createLightCache();
  assert.deepEqual(lightCacheFrame(c), ['draw-still', 'copy-still', 'draw-moving']);
  assert.deepEqual(lightCacheFrame(c), ['copy-still', 'draw-moving']);
  assert.equal(c.stillDraws, 1);
  lightCacheInvalidate(c);
  assert.deepEqual(lightCacheFrame(c), ['draw-still', 'copy-still', 'draw-moving']);
  assert.deepEqual(lightCacheFrame(c, { stillChanged: true })[0], 'draw-still');
});
