// thread-craft 纯核单测: 针织账/守恒/抽线/阶段序/朝向门。
// 判据=解析真值/负对照。
// node tests/thread-craft.test.mjs
import { knitPlan, yarnConservation, unravelPlan, processOrderVerdict, textOrientationVerdict }
  from '../adapters/threejs/detail/thread-craft.js';
let pass = 0, fail = 0;
const ok = (n, c, e = '') => { c ? pass++ : (fail++, console.log('FAIL', n, e)); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
const throws = (n, fn) => { try { fn(); ok(n, false, 'no throw'); } catch { ok(n, true); } };

{
  const k = knitPlan({ cols: 10, rows: 5, stitchLength: 0.02, rowTurnLength: 0.01 });
  ok('knit loops', k.loops === 50);
  ok('knit total', near(k.totalLength, (10 * 0.02 + 0.01) * 5));
  ok('knit row cumulative', near(k.lengthAtRow(0), 0.21) && near(k.lengthAtRow(4), k.totalLength));
  throws('knit bad cols', () => knitPlan({ cols: 0, rows: 5, stitchLength: 1 }));
  throws('knit row oob', () => k.lengthAtRow(5));
}
{
  const c = yarnConservation({ initial: 100, segments: [{ name: 'body', length: 60 }, { name: 'sleeve', length: 30 }], waste: 5 });
  ok('conservation remaining', c.pass && near(c.remaining, 5));
  const over = yarnConservation({ initial: 100, segments: [{ name: 'a', length: 120 }] });
  ok('conservation over caught', !over.pass && near(over.overBy, 20));
  throws('duplicate segment', () => yarnConservation({ initial: 10, segments: [{ name: 'a', length: 1 }, { name: 'a', length: 1 }] }));
}
{
  const u = unravelPlan(100, [30, 30, 40]);
  ok('unravel monotonic to zero', u.fullyUnraveled && u.steps[0].remaining === 70 && u.steps[2].fractionLeft === 0);
  throws('unravel overdraw', () => unravelPlan(100, [60, 60]));
  throws('unravel negative take', () => unravelPlan(100, [-1]));
}
{
  const stages = ['mold', 'pour', 'set', 'demold', 'finish'];
  ok('process order pass', processOrderVerdict(stages, stages).pass);
  const bad = processOrderVerdict(['mold', 'demold', 'pour', 'set', 'finish'], stages);
  ok('process out-of-order caught', !bad.pass && bad.issues.some(i => i.kind === 'out-of-order'));
  const skip = processOrderVerdict(['mold', 'pour', 'finish'], stages);
  ok('process missing caught', !skip.pass && skip.missing.length === 2);
  const dup = processOrderVerdict(['mold', 'mold', 'pour', 'set', 'demold', 'finish'], stages);
  ok('process duplicate caught', !dup.pass && dup.issues.some(i => i.kind === 'duplicate'));
}
{
  ok('orientation identity pass', textOrientationVerdict([1, 0, 0, 1]).pass);
  const mirror = textOrientationVerdict([-1, 0, 0, 1]);
  ok('orientation mirror caught', !mirror.pass && mirror.mirrored && mirror.determinant === -1);
  ok('orientation rotate90 pass', textOrientationVerdict([0, -1, 1, 0]).pass);
  ok('orientation degenerate', textOrientationVerdict([1, 2, 2, 4]).degenerate);
  throws('orientation bad shape', () => textOrientationVerdict([1, 0, 0]));
}
console.log(`thread-craft: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
