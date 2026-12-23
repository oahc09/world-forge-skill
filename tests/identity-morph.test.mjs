// identity-morph 纯核单测: 元素匹配/翻面/刚性件/爆炸装配/pass门/
// 守恒单调/闪烁亮度跳/EDT/等距铺装。判据=解析真值/恒等/负对照。
// node tests/identity-morph.test.mjs
import {
  matchElements, altFlipOrder, rigidPieceVerdict, explodedAssembly,
  passGateVerdict, conservationVerdict, monotonicVerdict,
  flashAudit, lumaPopAudit, distanceTransform, isoContourPoints,
} from '../adapters/threejs/detail/identity-morph.js';

let pass = 0, fail = 0;
const ok = (n, c, e = '') => { c ? pass++ : (fail++, console.log('FAIL', n, e)); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
const throws = (n, fn) => { try { fn(); ok(n, false, 'no throw'); } catch { ok(n, true); } };

// 元素匹配: 同构图恒等配对距离 0; 平移构图全配对
{
  const A = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }];
  const id = matchElements(A, A.map(p => ({ ...p })));
  ok('match identity', id.identityPreserved && id.maxDist === 0 && id.pairs.length === 4);
  const moved = matchElements(A, A.map(p => ({ x: p.x + 2, y: p.y })));
  ok('match translation', near(moved.meanDist, 2) && moved.unmatchedSource.length === 0);
  const fewer = matchElements(A, A.slice(0, 3));
  ok('match unmatched explicit', !fewer.identityPreserved && fewer.unmatchedSource.length === 1);
  // 确定性: 同输入同输出
  ok('match deterministic', JSON.stringify(matchElements(A, A)) === JSON.stringify(matchElements(A, A)));
  throws('match NaN', () => matchElements([{ x: NaN, y: 0 }], []));
}
// 翻面顺序
{
  const f = altFlipOrder([0.8, 0.1, 0.5]);
  ok('flip order', JSON.stringify(f.order) === '[1,2,0]');
  ok('flip fraction', near(f.flippedFraction(0.5), 2 / 3) && f.flippedFraction(-1) === 0 && f.flippedFraction(2) === 1);
  throws('flip th oob', () => altFlipOrder([1.5]));
}
// 刚性件审计
{
  ok('rigid pass', rigidPieceVerdict([{ id: 'a' }, { id: 'b', homeScale: 2, targetScale: 2, homeError: 0 }]).pass);
  const bad = rigidPieceVerdict([{ id: 'a', targetScale: 0.9 }, { id: 'b', homeError: 0.01 }]);
  ok('rigid catches scale+home', !bad.pass && bad.issues.length === 2 && bad.issues[0].id === 'a');
}
// 爆炸装配: t=0 全零, t=1 全满距, stagger 分窗顺序
{
  const parts = [
    { id: 'case', dir: [0, 1, 0], dist: 0.1, order: 0 },
    { id: 'gear', dir: [2, 0, 0], dist: 0.05, order: 1 },
    { id: 'back', dir: [0, -1, 0], dist: 0.1, order: 2 },
  ];
  const at0 = explodedAssembly(parts, 0);
  ok('explode t0 zero', at0.every(p => p.amount === 0 && p.offset.every(c => c === 0)));
  const at1 = explodedAssembly(parts, 1);
  ok('explode t1 full', at1.every(p => p.amount === 1));
  ok('explode dir normalized', near(at1[1].offset[0], 0.05) && at1[1].dirWasUnit === false);
  const mid = explodedAssembly(parts, 0.25, 0.5);
  ok('explode stagger order', mid[0].amount > mid[1].amount && mid[1].amount >= mid[2].amount);
  // 往返: t 与 1-t 对称 (smoothstep 对称性, stagger=0)
  const a = explodedAssembly(parts, 0.3, 0)[0].amount;
  const b = explodedAssembly(parts, 0.7, 0)[0].amount;
  ok('explode symmetric', near(a + b, 1, 1e-12));
  throws('explode zero dir', () => explodedAssembly([{ dir: [0, 0, 0], dist: 1 }], 0.5));
}
// pass 门一致性
{
  const gate = t => t >= 10 && t < 20;
  ok('passgate same pass', passGateVerdict(gate, gate, [0, 10, 15, 20, 30]).pass);
  const bad = passGateVerdict(gate, t => t >= 10, [0, 15, 25]);
  ok('passgate mismatch caught', !bad.pass && bad.mismatches.length === 1 && bad.mismatches[0].sample === 25);
  throws('passgate vacuous forbidden', () => passGateVerdict(gate, gate, []));
}
// 守恒/单调
{
  ok('conservation pass', conservationVerdict([{ in: 10, out: 7, storedDelta: 3 }, { in: 5, out: 8, storedDelta: -3 }], 1e-9).pass);
  const bad = conservationVerdict([{ in: 10, out: 7, storedDelta: 2 }], 0.1);
  ok('conservation leak caught', !bad.pass && near(bad.worstImbalance, 1));
  ok('monotonic damage', monotonicVerdict([0, 0.2, 0.2, 0.9]).pass);
  ok('monotonic heal caught', !monotonicVerdict([0, 0.5, 0.4]).pass);
  ok('monotonic decreasing', monotonicVerdict([3, 2, 2, 1], -1).pass);
  throws('monotonic empty', () => monotonicVerdict([]));
}
// 闪烁/亮度跳
{
  const strobe = Array.from({ length: 61 }, (_, i) => i % 2 ? 0.9 : 0.1);
  const f = flashAudit(strobe, 60);
  ok('flash strobe counted', f.flashes >= 58 && f.perSecond > 3, JSON.stringify(f));
  ok('flash calm zero', flashAudit(new Array(60).fill(0.5), 60).flashes === 0);
  const pop = lumaPopAudit([0.5, 0.5, 0.9, 0.5, 0.5]);
  ok('luma pop caught', !pop.pass && pop.pops[0].at === 2);
  ok('luma sustained jump not pop', lumaPopAudit([0.5, 0.5, 0.9, 0.9, 0.9, 0.9]).pass);
  throws('flash luma oob', () => flashAudit([2], 60));
}
// EDT: 5x5 全内、边框外源? 构造中心 3x3 内块, 外圈 0
{
  const mask = [
    [0, 0, 0, 0, 0],
    [0, 1, 1, 1, 0],
    [0, 1, 1, 1, 0],
    [0, 1, 1, 1, 0],
    [0, 0, 0, 0, 0],
  ];
  const d = distanceTransform(mask);
  ok('edt outside zero', d[0][0] === 0 && d[4][4] === 0);
  ok('edt edge cell 1', near(d[1][1], 1));
  ok('edt center 2', near(d[2][2], 2));
  // 对角真值: 单内格在 (2,2), 其余外 → 距离 1
  const single = distanceTransform([[0, 0, 0], [0, 1, 0], [0, 0, 0]]);
  ok('edt single', near(single[1][1], 1));
  // 大块解析: 7x7 内块居中 9x9, 中心距外 = 4
  const big = Array.from({ length: 9 }, (_, y) => Array.from({ length: 9 }, (_, x) => (x >= 1 && x <= 7 && y >= 1 && y <= 7) ? 1 : 0));
  ok('edt big center', near(distanceTransform(big)[4][4], 4));
  throws('edt ragged', () => distanceTransform([[1, 0], [1]]));
  throws('edt non-binary', () => distanceTransform([[2]]));
  const pts = isoContourPoints(d, 1);
  ok('iso contour ring', pts.length === 8, String(pts.length));
  const sparse = isoContourPoints(distanceTransform(big), 2, 2.5);
  ok('iso spacing greedy', sparse.length > 0 && sparse.every((p, i) => sparse.slice(0, i).every(q => Math.hypot(p.x - q.x, p.y - q.y) >= 2.5)));
}

console.log(`identity-morph: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
