// gesture-recognize 纯核单测: 重采样/归一化/特征/模板匹配。
// 判据=解析真值/恒等/负对照/确定性。
// node tests/gesture-recognize.test.mjs
import { strokeLength, resampleStroke, normalizeStroke, strokeFeatures, matchGesture }
  from '../adapters/threejs/detail/gesture-recognize.js';
let pass = 0, fail = 0;
const ok = (n, c, e = '') => { c ? pass++ : (fail++, console.log('FAIL', n, e)); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
const throws = (n, fn) => { try { fn(); ok(n, false, 'no throw'); } catch { ok(n, true); } };

const line = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
const circle = Array.from({ length: 65 }, (_, i) => {
  const a = i / 64 * Math.PI * 2; return { x: Math.cos(a), y: Math.sin(a) };
});
const vee = [{ x: 0, y: 1 }, { x: 0.5, y: 0 }, { x: 1, y: 1 }];
const square = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }, { x: 0, y: 0 }];

{
  ok('length line', near(strokeLength(line), 10));
  const r = resampleStroke(line, 11);
  ok('resample count+ends', r.length === 11 && near(r[0].x, 0) && near(r[10].x, 10) && near(r[5].x, 5));
  const seg = [];
  for (let i = 1; i < r.length; i++) seg.push(Math.hypot(r[i].x - r[i - 1].x, r[i].y - r[i - 1].y));
  ok('resample equal spacing', seg.every(d => near(d, 1, 1e-6)));
  throws('degenerate stroke', () => resampleStroke([{ x: 1, y: 1 }, { x: 1, y: 1 }]));
  throws('NaN point', () => resampleStroke([{ x: NaN, y: 0 }, { x: 1, y: 1 }]));
}
{
  const n = normalizeStroke([{ x: 100, y: 50 }, { x: 200, y: 50 }]);
  ok('normalize centroid+scale', near(n[0].x, -0.5) && near(n[1].x, 0.5) && near(n[0].y, 0));
  // 等比缩放保形: 方形归一化后仍是方形
  const sq = normalizeStroke(square);
  const xs = sq.map(p => p.x), ys = sq.map(p => p.y);
  ok('normalize keeps aspect', near(Math.max(...xs) - Math.min(...xs), 1) &&
    near(Math.max(...ys) - Math.min(...ys), 1));
}
{
  const fc = strokeFeatures(circle);
  ok('circle closed', fc.closure < 0.02 && fc.corners === 0);
  const fl = strokeFeatures(line.concat([{ x: 20, y: 0 }]));
  ok('line open', fl.closure > 0.99 && fl.corners === 0);
  const fv = strokeFeatures(vee);
  ok('vee one corner', fv.corners === 1);
  const fs = strokeFeatures(square);
  ok('square corners>=3', fs.corners >= 3 && fs.closure < 0.02);
  const histSum = fc.directionHist.reduce((s, v) => s + v, 0);
  ok('hist sums to 1', near(histSum, 1, 1e-6));
}
{
  const templates = [
    { name: 'circle', points: circle },
    { name: 'vee', points: vee },
    { name: 'line', points: [{ x: 0, y: 0 }, { x: 5, y: 0 }] },
  ];
  // 平移+缩放后的圆仍识别为圆 (位置/尺度不变)
  const moved = circle.map(p => ({ x: p.x * 37 + 500, y: p.y * 37 - 200 }));
  const m = matchGesture(moved, templates);
  ok('match circle invariant', m.best.name === 'circle' && m.best.dist < 0.01 && m.margin > 0.1);
  ok('match vee', matchGesture(vee.map(p => ({ x: p.x * 3, y: p.y * 3 })), templates).best.name === 'vee');
  // 旋转不变开关: 旋转 90° 的 V 仅在开启时命中
  const rot = vee.map(p => ({ x: -p.y, y: p.x }));
  ok('match rotated vee invariant', matchGesture(rot, templates, { rotateInvariant: true }).best.name === 'vee');
  ok('deterministic', JSON.stringify(matchGesture(moved, templates)) ===
    JSON.stringify(matchGesture(moved, templates)));
  throws('empty templates', () => matchGesture(vee, []));
}
console.log(`gesture-recognize: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
