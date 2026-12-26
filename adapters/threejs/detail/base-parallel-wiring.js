// detail/base-parallel-wiring @bound 底座线并行件(2026-12-26):花纹修复版+路由修复版+接线审计+变异抽样
// 病灶三件:①pattern-texture koi/sakura 按过期 fbm 值域归一→黑底锦鲤(见 spec/detail-polish R2);
// ②routing-precision 子串匹配 build→ui 误触发、嵌套词重复计数、资产裸名不可 import;
// ③机制写进包但 SKILL/路由索引查不到=生成时走不到(routing-precision/pattern-texture 本人即例)。
// 本件是修复版与审计纯核,不改共享实现;合并时按 patch 清单移植/登记。纯函数,可 node 单测。
import { pnoise, fbm } from '../systems/pbr-texture.js';
import { ROUTES } from './routing-precision.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* ---------- 1. 花纹修复:分位数阈值,不赌 fbm 值域 ----------
 * 理论:fbm 是多倍频 value noise 的归一加权和,值域恒 [0,1) 但分布
 * (均值/分位数)随 hash 实现与倍频数变;把阈值写死在旧分布上,上游
 * 一修 hash 下游全翻车(本次病灶)。分位数阈值只依赖「想要几成面积」,
 * 与分布形状解耦:先粗采样场、取分位数当阈值,再逐像素上色。
 * 阈值是标量,周期性/可平铺不受影响;同 seed 确定性不变。 */
// 解析分位数:sorted 升序数组,线性插值(与 numpy 默认 linear 同口径)
export function quantile(sorted, p) {
  if (!sorted.length) throw new Error('quantile: empty');
  const x = clamp(p, 0, 1) * (sorted.length - 1), i = Math.floor(x);
  return i + 1 < sorted.length ? lerp(sorted[i], sorted[i + 1], x - i) : sorted[i];
}
// 场分位数:grid×grid 粗采样 fn(u,v) 后取分位数。grid 须为整数倍周期采样,
// 采样点与最终像素同为 [0,1) 周期域,阈值对全图无偏。
export function fieldQuantile(fn, p, grid = 64) {
  const vals = new Float64Array(grid * grid);
  for (let y = 0; y < grid; y++) for (let x = 0; x < grid; x++)
    vals[y * grid + x] = fn(x / grid, y / grid);
  return quantile([...vals].sort((a, b) => a - b), p);
}
// 目标面积份额(设计带中值):koi 红 .25(带 .15–.35)/黑 .08(稀疏);
// sakura 瓣 .35/芯 .10。份额是参数不是魔法数,调用方可改,单测锁默认带。
export const PATTERN_TARGETS = {
  koi: { red: 0.25, black: 0.08 },
  sakura: { petal: 0.35, core: 0.10 },
};
// 工厂:先定阈值再返回逐像素函数 (u,v)→[r,g,b]。edge=过渡带宽(fbm 单位),
// 窄过渡=斑纹边缘可读;过宽则占比带被过渡色吃掉,单测以分类占比验。
export function makePatternFixed(kind, seed = 0, palette, targets) {
  const s = seed;
  if (kind === 'koi') {
    const p = palette ?? [[245, 242, 235], [205, 45, 32], [35, 32, 38]];
    const t = { ...PATTERN_TARGETS.koi, ...targets };
    const redField = (u, v) => fbm(u, v, 3, 4, s);
    const blackField = (u, v) => fbm(u, v, 5, 3, s + 11);
    const tRed = fieldQuantile(redField, 1 - t.red);
    const tBlack = fieldQuantile(blackField, 1 - t.black);
    return (u, v) => {
      let c = mix(p[0], p[1], smooth(tRed - 0.015, tRed + 0.015, redField(u, v)));
      c = mix(c, p[2], smooth(tBlack - 0.015, tBlack + 0.015, blackField(u, v)) * 0.92);
      const shade = 0.92 + 0.08 * fbm(u, v, 24, 2, s + 5);
      return c.map(x => x * shade);
    };
  }
  if (kind === 'sakura') {
    const p = palette ?? [[232, 170, 185], [250, 220, 228], [205, 110, 140]];
    const t = { ...PATTERN_TARGETS.sakura, ...targets };
    const petalField = (u, v) => fbm(u, v, 8, 3, s);
    const coreField = (u, v) => fbm(u, v, 16, 2, s + 4);
    const tPetal = fieldQuantile(petalField, 1 - t.petal);
    const tCore = fieldQuantile(coreField, 1 - t.core);
    return (u, v) => {
      let c = mix(p[0], p[1], smooth(tPetal - 0.03, tPetal + 0.03, petalField(u, v)));
      c = mix(c, p[2], smooth(tCore - 0.02, tCore + 0.02, coreField(u, v)) * 0.7);
      return c.map(x => x * (0.9 + 0.1 * pnoise(u, v, 48, s + 2)));
    };
  }
  throw new Error('makePatternFixed: only koi/sakura need quantile fix, got ' + kind);
}
// RGBA 出口与 patternRGBA 同形(size²×4,alpha 255),可直接替换调用点。
export function patternRGBAFixed(kind, size = 256, seed = 0, palette, targets) {
  const fn = makePatternFixed(kind, seed, palette, targets);
  const out = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const c = fn(x / size, y / size), i = (y * size + x) * 4;
    out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = 255;
  }
  return out;
}

/* ---------- 2. 路由修复:词界+嵌套去重+资产全路径 ----------
 * 理论:子串匹配不懂词界,短词(ui/night)必然在长词(build/nightingale)
 * 里假命中,且置信公式把假命中算成 CONFIDENT。英文键按「前后非字母数字」
 * 词界匹配;中文无词界,仍子串,但命中跨度被长词占用后短词不再重复计数
 * (雪山占用后「山」不另计),置信不灌水。 */
// 资产名→包内全路径(相对 adapters/threejs/);单测逐件验磁盘存在,
// 路由表增删资产时此处漏登会被单测拦下(裸名不可 import 的最后一公里)。
export const ASSET_PATHS = {
  'envmap-darkband': 'helpers/envmap-darkband.js',
  'material-router': 'materials/material-router.js',
  'transparent-system': 'systems/transparent-system.js',
  'section-terrain': 'detail/section-terrain.js',
  'vegetation-system': 'systems/vegetation-system.js',
  'skybox': 'systems/skybox.js',
  'water-system': 'systems/water-system.js',
  'reflector': 'helpers/reflector.js',
  'caustics': 'detail/caustics.js',
  'building': 'forms/building.js',
  'timber-kit': 'detail/timber-kit.js',
  'emissive-ladder': 'helpers/emissive-ladder.js',
  'forms/person': 'forms/person.js',
  'forms/camel': 'forms/camel.js',
  'feather-layer': 'detail/feather-layer.js',
  'mechanical-system': 'systems/mechanical-system.js',
  'instance-gradient': 'detail/instance-gradient.js',
  'lighting': 'systems/lighting.js',
};
const isAsciiKey = k => /^[\x00-\x7f]+$/.test(k);
// 单键命中跨度表:英文词界、中文子串;返回 [[start,end],...]
export function keySpans(text, key) {
  const t = String(text).toLowerCase(), k = key.toLowerCase(), spans = [];
  let from = 0;
  for (;;) {
    const i = t.indexOf(k, from);
    if (i < 0) break;
    const before = i > 0 ? t[i - 1] : '', after = t[i + k.length] ?? '';
    if (!isAsciiKey(k) || (!/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after)))
      spans.push([i, i + k.length]);
    from = i + 1;
  }
  return spans;
}
// 打分:每路由内长键优先占用跨度,重叠命中不重复计数;hits=去重后命中键数。
// 置信/歧义口径与原 routeScore 一致(第一名份额/前二差比<0.15),
// 只修匹配与计数,不偷偷改判据——对照实验只动一个变量。
export function routeScoreFixed(text) {
  const rows = ROUTES.map(r => {
    const cand = [];
    for (const k of r.keys) for (const sp of keySpans(text, k)) cand.push({ k, sp });
    cand.sort((a, b) => (b.sp[1] - b.sp[0]) - (a.sp[1] - a.sp[0]) || a.sp[0] - b.sp[0]);
    const taken = [], usedKeys = new Set();
    for (const c of cand) {
      if (usedKeys.has(c.k)) continue;
      if (taken.some(([a, b]) => c.sp[0] < b && a < c.sp[1])) continue;
      taken.push(c.sp); usedKeys.add(c.k);
    }
    return { id: r.id, form: r.form, assets: r.assets, hits: usedKeys.size, keys: [...usedKeys] };
  }).filter(r => r.hits > 0).sort((a, b) => b.hits - a.hits);
  if (!rows.length) return { routes: [], confidence: 0, verdict: 'NO_ROUTE_MEASURE_FIRST' };
  const total = rows.reduce((s, r) => s + r.hits, 0);
  const confidence = +(rows[0].hits / total).toFixed(3);
  const ambiguous = rows.length > 1 && (rows[0].hits - rows[1].hits) / total < 0.15;
  return {
    routes: rows, confidence, ambiguous,
    verdict: ambiguous ? 'AMBIGUOUS_DECLARE_BOTH' : confidence >= 0.5 ? 'CONFIDENT' : 'WEAK_NEAREST_NEIGHBOR',
  };
}
// 资产闭包(全路径版):去重、主路由在前;未登记资产名显式标 MISSING 不猜路径。
export function assetClosureFixed(routeResult) {
  const seen = new Set(), out = [];
  for (const r of routeResult.routes) for (const a of r.assets) {
    if (seen.has(a)) continue;
    seen.add(a);
    out.push({ name: a, path: ASSET_PATHS[a] ?? null, missing: !(a in ASSET_PATHS) });
  }
  return out;
}
// declare 可直接抄的路由计划:形式词+资产全路径+下一步动作。
// 无路由时不硬套,明确要求先测量/补路由行(与原 verdict 纪律一致)。
export function routePlan(text) {
  const r = routeScoreFixed(text);
  if (!r.routes.length) return { ...r, assets: [], next: ['NO_ROUTE:先测量/查参考,再定形式词,事后回填路由表'] };
  const assets = assetClosureFixed(r);
  const next = r.ambiguous
    ? ['AMBIGUOUS:declare 里双写候选形式词与取舍判据,不许只挑一个装确定']
    : ['declare 写明所选路由行与偏离项(change 栏)'];
  if (assets.some(a => a.missing)) next.push('有资产未登记全路径:先补 ASSET_PATHS 再组装');
  return { ...r, assets, next };
}

/* ---------- 3. 接线审计:写进包≠生成时走得到 ----------
 * 一件机制要真生效,至少四处可达:入口(SKILL.md 或路由索引,生成时
 * 按这两处走)、资产索引(查生成件)、直引单测(import 被测模块)。
 * 缺入口=写了也走不到;缺单测=改坏没人拦。审计只查文本可达性,
 * 不判质量;词干匹配按非字母数字词界,防 'nature' 混进 'natural' 假可达。 */
export function mentionCount(text, stem) {
  const esc = stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return (String(text).match(new RegExp(`(?<![a-z0-9-])${esc}(?![a-z0-9-])`, 'g')) ?? []).length;
}
// items:[{name,stem,testFile?}];texts:{skill,routingIndex,assetIndex,tests}
// testFile 给定时按文件名查直引(测试文本含 import 路径),否则按 stem 查。
export function wiringAudit(items, texts) {
  return items.map(it => {
    const inSkill = mentionCount(texts.skill ?? '', it.stem) > 0;
    const inRouting = mentionCount(texts.routingIndex ?? '', it.stem) > 0;
    const inAsset = mentionCount(texts.assetIndex ?? '', it.stem) > 0;
    const inTests = (texts.tests ?? '').includes(it.testFile ?? it.stem);
    const missing = [];
    if (!inSkill && !inRouting) missing.push('entry(SKILL/routing-index)');
    if (!inAsset) missing.push('asset-index');
    if (!inTests) missing.push('direct-test');
    return {
      name: it.name, stem: it.stem, inSkill, inRouting, inAsset, inTests,
      missing, verdict: missing.length ? 'UNWIRED' : 'WIRED',
    };
  });
}

/* ---------- 4. 变异抽查工具 ----------
 * 理论:覆盖率只说「跑过」,变异说「改坏了测得出」。全量变异太贵,
 * 定点抽样:种子化无放回抽 k 个变异体,逐个跑断言,杀死率=
 * killed/(total-equivalent)。等价变异(行为不变)须人工登记剔除,
 * 不许混进分母稀释或灌水。 */
// 种子化抽样(mulberry32):同种子同抽样,可复跑可对账。
export function mutationSample(mutants, k, seed = 0) {
  let a = (seed >>> 0) || 1;
  const rnd = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const idx = mutants.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1));[idx[i], idx[j]] = [idx[j], idx[i]]; }
  return idx.slice(0, Math.min(k, idx.length)).sort((x, y) => x - y).map(i => mutants[i]);
}
export function mutationScore({ killed, total, equivalent = 0 }) {
  const denom = total - equivalent;
  if (denom <= 0) return { score: null, verdict: 'NO_NON_EQUIVALENT_MUTANTS' };
  const score = +(killed / denom).toFixed(3);
  return { score, verdict: score >= 0.8 ? 'STRONG' : score >= 0.5 ? 'WEAK_SPOT' : 'TESTS_DONT_BITE' };
}
