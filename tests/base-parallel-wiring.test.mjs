import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  quantile, fieldQuantile, makePatternFixed, patternRGBAFixed, PATTERN_TARGETS,
  ASSET_PATHS, keySpans, routeScoreFixed, assetClosureFixed, routePlan,
  mentionCount, wiringAudit, mutationSample, mutationScore,
} from '../adapters/threejs/detail/base-parallel-wiring.js';
import { PATTERN, patternRGBA } from '../adapters/threejs/detail/pattern-texture.js';
import { routeScore, ROUTES } from '../adapters/threejs/detail/routing-precision.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// 分类口径与 tests/pattern-texture.test.mjs 一致(koi),sakura 用最近色板。
function koiShares(rgba, size) {
  let black = 0, red = 0, white = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const [r, g, b] = [rgba[i], rgba[i + 1], rgba[i + 2]];
    if (r < 80 && g < 80 && b < 90) black++;
    else if (r > 120 && g < 90) red++;
    else if (r > 200 && g > 190) white++;
  }
  const n = size * size;
  return { black: black / n, red: red / n, white: white / n };
}
function sakuraShares(rgba, size) {
  const pal = [[232, 170, 185], [250, 220, 228], [205, 110, 140]];
  const c = [0, 0, 0];
  for (let i = 0; i < rgba.length; i += 4) {
    let best = 0, bd = Infinity;
    pal.forEach((p, j) => {
      const d = (rgba[i] - p[0]) ** 2 + (rgba[i + 1] - p[1]) ** 2 + (rgba[i + 2] - p[2]) ** 2;
      if (d < bd) { bd = d; best = j; }
    });
    c[best]++;
  }
  const n = size * size;
  return { base: c[0] / n, petal: c[1] / n, core: c[2] / n };
}

test('quantile 解析值:端点/中位/插值/空表负对照', () => {
  assert.equal(quantile([0, 10], 0), 0);
  assert.equal(quantile([0, 10], 1), 10);
  assert.equal(quantile([0, 10], 0.5), 5);
  assert.equal(quantile([1, 2, 3, 4], 0.25), 1.75);
  assert.equal(quantile([7], 0.9), 7);
  assert.throws(() => quantile([], 0.5));
  // 常量场分位数=常量本身(分布退化不崩)
  assert.equal(fieldQuantile(() => 0.42, 0.75, 8), 0.42);
});

test('koi 修复版:10 seed 逐个回设计带(白为主/红15-35%/黑稀疏)', () => {
  for (let seed = 0; seed < 10; seed++) {
    const s = koiShares(patternRGBAFixed('koi', 128, seed), 128);
    assert.ok(s.white > 0.5, `seed${seed} white=${s.white}`);
    assert.ok(s.red >= 0.15 && s.red <= 0.35, `seed${seed} red=${s.red}`);
    assert.ok(s.black >= 0.02 && s.black <= 0.15, `seed${seed} black=${s.black}`);
  }
});

test('sakura 修复版:10 seed 芯稀疏/瓣成片/底为主', () => {
  for (let seed = 0; seed < 10; seed++) {
    const s = sakuraShares(patternRGBAFixed('sakura', 128, seed), 128);
    assert.ok(s.base > 0.5, `seed${seed} base=${s.base}`);
    assert.ok(s.petal >= 0.18 && s.petal <= 0.45, `seed${seed} petal=${s.petal}`);
    assert.ok(s.core >= 0.03 && s.core <= 0.18, `seed${seed} core=${s.core}`);
  }
});

test('花纹负对照:旧归一同口径必落带外(断言真的咬人)', () => {
  // 旧实现黑占大头:若有人把修复版换回旧归一,上一测的带宽必 FAIL。
  const old = koiShares(patternRGBA('koi', 128, 0), 128);
  assert.ok(old.black > 0.6 && old.white < 0.02, JSON.stringify(old));
  // 目标份额可调且单调:红目标翻倍→红占比明显上升(参数不是摆设)
  const lo = koiShares(patternRGBAFixed('koi', 96, 0, undefined, { red: 0.1 }), 96);
  const hi = koiShares(patternRGBAFixed('koi', 96, 0, undefined, { red: 0.45 }), 96);
  assert.ok(hi.red > lo.red + 0.15, `${lo.red} -> ${hi.red}`);
  assert.deepEqual(PATTERN_TARGETS.koi, { red: 0.25, black: 0.08 });
  assert.throws(() => makePatternFixed('scales', 0), /only koi\/sakura/);
});

test('花纹不变量:确定性/周期平铺/alpha/尺寸', () => {
  const a = patternRGBAFixed('koi', 64, 3);
  assert.equal(a.length, 64 * 64 * 4);
  assert.ok(a.every((v, i) => i % 4 !== 3 || v === 255));
  assert.deepEqual([...patternRGBAFixed('koi', 32, 3)], [...patternRGBAFixed('koi', 32, 3)]);
  assert.notDeepEqual([...patternRGBAFixed('koi', 32, 3)], [...patternRGBAFixed('koi', 32, 4)]);
  for (const kind of ['koi', 'sakura']) {
    const fn = makePatternFixed(kind, 5);
    const c0 = fn(0, 0.37), c1 = fn(1, 0.37), d0 = fn(0.37, 0), d1 = fn(0.37, 1);
    assert.ok(c0.every((v, i) => Math.abs(v - c1[i]) < 1e-9), kind + ' u周期');
    assert.ok(d0.every((v, i) => Math.abs(v - d1[i]) < 1e-9), kind + ' v周期');
  }
  // 旧五型仍在(本件不删旧 API,合并时协调者决定去留)
  assert.deepEqual(Object.keys(PATTERN).sort(), ['crackle', 'feather', 'koi', 'sakura', 'scales']);
});

test('路由负对照:子串假命中被词界拦下(build/guide/nightingale)', () => {
  for (const t of ['build', 'building a house', 'guide', 'nightingale', 'mountainous', 'township']) {
    assert.equal(routeScoreFixed(t).verdict, 'NO_ROUTE_MEASURE_FIRST', t);
  }
  // 2026-12-26 修复已移植进 routing-precision 本体:旧病灶断言翻转,
  // 本体与修复版同口径(移植回归守卫)
  assert.equal(routeScore('build').verdict, 'NO_ROUTE_MEASURE_FIRST');
  // 真命中不误杀:独立词/连字符词/中英混排
  assert.equal(routeScoreFixed('ui').routes[0].id, 'ui');
  assert.equal(routeScoreFixed('UI面板').routes[0].hits, 2);
  assert.equal(routeScoreFixed('low-poly 浮岛').routes[0].hits, 2);
  assert.equal(routeScoreFixed('a camera, please').routes[0].id, 'product');
  assert.deepEqual(keySpans('build ui build', 'ui'), [[6, 8]]);
});

test('路由计数:嵌套词不重复(雪山≠雪山+山),置信解析值不变口径', () => {
  const land = routeScoreFixed('雪山地形 mountain');
  assert.equal(land.routes[0].id, 'landscape');
  assert.equal(land.routes[0].hits, 3); // 旧实现数 4(山重复)
  assert.equal(routeScore('雪山地形 mountain').routes[0].hits, 3); // 本体已移植去重
  assert.equal(land.confidence, 1);
  const mix = routeScoreFixed('CAMERA watch mountain');
  assert.equal(mix.routes[0].id, 'product');
  assert.equal(mix.confidence, 0.667);
  assert.equal(mix.verdict, 'CONFIDENT');
  const amb = routeScoreFixed('camera mountain');
  assert.equal(amb.ambiguous, true);
  assert.equal(amb.verdict, 'AMBIGUOUS_DECLARE_BOTH');
  // 歧义阈值边:4 对 3,差比 1/7≈0.143<0.15 须歧义(变异抽查存活体补的断言,
  // 阈值被改小到 0.01 时此断言必 FAIL);4 对 2 差比 0.333 不歧义。
  const edge = routeScoreFixed('camera watch speaker product mountain desert landscape');
  assert.equal(edge.routes[0].hits, 4);
  assert.equal(edge.routes[1].hits, 3);
  assert.equal(edge.ambiguous, true);
  assert.equal(routeScoreFixed('camera watch speaker product mountain desert').ambiguous, false);
  const weak = routeScoreFixed('camera watch mountain ocean town');
  assert.equal(weak.confidence, 0.4);
  assert.equal(weak.verdict, 'WEAK_NEAREST_NEIGHBOR');
  assert.deepEqual(routeScoreFixed('xyzzy plugh'),
    { routes: [], confidence: 0, verdict: 'NO_ROUTE_MEASURE_FIRST' });
});

test('资产全路径:路由表每个资产都登记且磁盘存在', () => {
  const names = [...new Set(ROUTES.flatMap(r => r.assets))];
  assert.equal(names.length, Object.keys(ASSET_PATHS).length, '登记表与路由表资产集等大');
  for (const n of names) {
    assert.ok(n in ASSET_PATHS, `未登记 ${n}`);
    assert.ok(existsSync(join(ROOT, 'adapters/threejs', ASSET_PATHS[n])),
      `${n} -> ${ASSET_PATHS[n]} 不存在`);
  }
  const plan = routePlan('锦鲤池塘');
  assert.deepEqual(plan.assets.map(a => a.path),
    ['systems/water-system.js', 'helpers/reflector.js', 'detail/caustics.js']);
  assert.ok(plan.assets.every(a => !a.missing));
  // 闭包去重:mountain+浮岛共用 section-terrain 只出现一次且在前
  const closure = assetClosureFixed(routeScoreFixed('mountain ocean 浮岛'));
  assert.equal(closure.filter(a => a.name === 'section-terrain').length, 1);
  assert.equal(closure[0].name, 'section-terrain');
  // 无路由计划不硬套资产
  const none = routePlan('xyzzy');
  assert.deepEqual(none.assets, []);
  assert.match(none.next[0], /NO_ROUTE/);
  // 歧义计划要求双写,不装确定
  assert.match(routePlan('camera mountain').next[0], /AMBIGUOUS/);
});

test('接线审计:四处可达才 WIRED,缺哪处报哪处(合成文本解析值)', () => {
  const texts = {
    skill: '用 detail/alpha 件',
    routingIndex: '题材→detail/beta',
    assetIndex: 'detail/alpha detail/beta detail/gamma',
    tests: 'import alpha from detail/alpha', // 合成直引文本(不写完整相对路径,免漂移门误报)
  };
  const [a, b, g] = wiringAudit([
    { name: 'alpha', stem: 'alpha', testFile: 'detail/alpha' },
    { name: 'beta', stem: 'beta', testFile: 'detail/beta' },
    { name: 'gamma', stem: 'gamma', testFile: 'detail/gamma' },
  ], texts);
  assert.equal(a.verdict, 'WIRED');
  assert.deepEqual(b.missing, ['direct-test']); // 入口+索引有,没单测
  assert.deepEqual(g.missing, ['entry(SKILL/routing-index)', 'direct-test']);
  // 词界防假可达:'nature' 不许被 'natural' 冒充
  assert.equal(mentionCount('natural nature', 'nature'), 1);
  assert.equal(mentionCount('detail/pattern-texture 件', 'pattern-texture'), 1);
  assert.equal(mentionCount('pattern-textures', 'pattern-texture'), 0);
});

test('接线审计实跑本包:routing-precision/pattern-texture 合并接线后 WIRED(2026-12-26翻转)', () => {
  const read = p => readFileSync(join(ROOT, p), 'utf8');
  const tests = readdirSync(join(ROOT, 'tests'))
    .filter(f => f.endsWith('.mjs'))
    .map(f => readFileSync(join(ROOT, 'tests', f), 'utf8')).join('\n');
  const rows = wiringAudit([
    { name: 'routing-precision', stem: 'routing-precision', testFile: 'detail/routing-precision.js' },
    { name: 'pattern-texture', stem: 'pattern-texture', testFile: 'detail/pattern-texture.js' },
    { name: 'world-director', stem: 'world-director', testFile: 'detail/world-director.js' },
    ...['shape-parallel-subject','material-parallel-core','light-parallel-optics',
      'cases-parallel-light-dose','absorb-parallel-upstream','base-parallel-wiring',
      'eval-parallel-gates'].map(n => ({ name: n, stem: n, testFile: 'detail/' + n + '.js' })),
  ], {
    skill: read('SKILL.md'),
    routingIndex: read('spec/routing-index.md'),
    assetIndex: read('catalog/asset-index.md'),
    tests,
  });
  // 2026-12-26 合并协调者已在 routing-index §8 接线(台账§151),断言翻转:
  // 若有人删路由行,本测当场 FAIL——接线防复发。
  assert.equal(rows[0].verdict, 'WIRED');
  assert.deepEqual(rows[0].missing, []);
  assert.equal(rows[1].verdict, 'WIRED');
  assert.deepEqual(rows[1].missing, []);
  assert.equal(rows[2].verdict, 'WIRED'); // 正对照:接好的件审计不误报
  // 七路并行件合并登记后全 WIRED,任一删登记当场 FAIL
  for (const r of rows.slice(3)) assert.equal(r.verdict, 'WIRED', r.name + ' missing ' + r.missing);
});

test('变异抽样/评分:种子确定性/无放回/解析值/等价剔除', () => {
  const mutants = Array.from({ length: 20 }, (_, i) => 'm' + i);
  const s1 = mutationSample(mutants, 5, 42);
  assert.deepEqual(s1, mutationSample(mutants, 5, 42));
  assert.equal(new Set(s1).size, 5);
  assert.notDeepEqual(s1, mutationSample(mutants, 5, 43));
  assert.equal(mutationSample(mutants, 99, 1).length, 20);
  assert.deepEqual(mutationScore({ killed: 9, total: 10 }), { score: 0.9, verdict: 'STRONG' });
  assert.deepEqual(mutationScore({ killed: 9, total: 12, equivalent: 2 }),
    { score: 0.9, verdict: 'STRONG' });
  assert.equal(mutationScore({ killed: 1, total: 10 }).verdict, 'TESTS_DONT_BITE');
  assert.equal(mutationScore({ killed: 0, total: 2, equivalent: 2 }).score, null);
});
