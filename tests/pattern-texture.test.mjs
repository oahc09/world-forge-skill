import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PATTERN, patternRGBA }
  from '../adapters/threejs/detail/pattern-texture.js';

// 已知缺陷锁定 (2026-12-25, 用户此前明令等他说修再修, 本测不改实现):
// koi/sakura 按「fbm 实测 [.10,.42]」做 (fbm-.10)/.32 归一, 但
// pbr-texture 的 fbm 值域已变 (实测约 [.10,.87], 均值约 .53), 归一后
// 均值约 1.35, 红/黑阈值几乎恒触发: 设计是白底+红斑 15-35%+黑斑
// 稀疏, 现状是黑底锦鲤、白底近乎消失。规格与修法见
// spec/detail-polish.md R2 已知缺陷段。修实现时本测的占比带必须
// 同步改到设计带 (白底为主/红 15-35%/黑稀疏) 并亲眼看一帧,
// 不许只改测不改实现, 也不许只改实现不改测。
function koiShares(seed, size = 128) {
  const a = patternRGBA('koi', size, seed);
  let black = 0, red = 0, white = 0;
  for (let i = 0; i < a.length; i += 4) {
    const [r, g, b] = [a[i], a[i + 1], a[i + 2]];
    if (r < 80 && g < 80 && b < 90) black++;
    else if (r > 120 && g < 90) red++;
    else if (r > 200 && g > 190) white++;
  }
  const n = size * size;
  return { black: black / n, red: red / n, white: white / n };
}

test('koi 现状锁定: 黑占大头/白底近乎消失 (缺陷未修的证据)', () => {
  for (const seed of [0, 1, 2, 3, 4]) {
    const s = koiShares(seed);
    assert.ok(s.black > 0.6, `seed${seed} black=${s.black}`);
    assert.ok(s.white < 0.02, `seed${seed} white=${s.white}`);
    assert.ok(s.red > 0.05 && s.red < 0.4, `seed${seed} red=${s.red}`);
  }
  const s0 = koiShares(0);
  assert.ok(Math.abs(s0.black - 0.718) < 0.02, `seed0 black=${s0.black}`);
});

test('sakura 现状锁定: 芯色大面积触发 (同归一缺陷)', () => {
  const a = patternRGBA('sakura', 128, 0);
  let core = 0;
  for (let i = 0; i < a.length; i += 4)
    if (a[i] > 170 && a[i + 1] < 150) core++;
  assert.ok(core / (128 * 128) > 0.7);
});

test('五型确定性/平铺/非平涂 (与缺陷无关的不变量)', () => {
  assert.deepEqual(Object.keys(PATTERN).sort(),
    ['crackle', 'feather', 'koi', 'sakura', 'scales']);
  for (const kind of Object.keys(PATTERN)) {
    const a = patternRGBA(kind, 32, 0);
    assert.equal(a.length, 32 * 32 * 4);
    assert.ok(a.every((v, i) => i % 4 !== 3 || v === 255));
    const c0 = PATTERN[kind](0, 0.37, 3), c1 = PATTERN[kind](1, 0.37, 3);
    assert.ok(c0.every((v, i) => Math.abs(v - c1[i]) < 1e-9), kind);
  }
  assert.deepEqual([...patternRGBA('koi', 16, 1)], [...patternRGBA('koi', 16, 1)]);
  assert.throws(() => patternRGBA('bogus', 8));
});
