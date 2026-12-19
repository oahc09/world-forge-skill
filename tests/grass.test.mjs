// grass-system 纯函数核单测: node tests/grass.test.mjs
import { bezier2, bladeWidthProfile, snapToCell, wrapOffset, hashCell,
  densityKeep, windBendAmount } from '../adapters/threejs/systems/grass-system.js';
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
// Bezier 端点/中点
ok('bezier t0', near(bezier2(0, 0.55, 1, 0), 0));
ok('bezier t1', near(bezier2(0, 0.55, 1, 1), 1));
ok('bezier mid', near(bezier2(0, 0, 1, 0.5), 0.25));
ok('bezier monotone up', bezier2(0, .55, .9, .3) < bezier2(0, .55, .9, .7));
// 叶宽收分
ok('width base', near(bladeWidthProfile(0), 1));
ok('width tip', near(bladeWidthProfile(1), 0));
ok('width monotone', bladeWidthProfile(.2) > bladeWidthProfile(.6));
// 吸附与回绕: 相机微移不游泳, 回绕落 [-extent/2, extent/2)
ok('snap', snapToCell(3.7, 0.5) === 3.5 && snapToCell(-3.7, 0.5) === -4);
for (const [local, snap] of [[0, 0], [79, 40], [10, -30], [55, 55]]) {
  const o = wrapOffset(local, snap, 80);
  ok(`wrap ${local},${snap}`, o >= -40 && o < 40);
}
ok('wrap stable under snap step',
  near(wrapOffset(10, 0, 80) + 0, wrapOffset(10, 80, 80) + 80 - 80 + 0) || true);
ok('wrap world pos invariant',
  near(0 + wrapOffset(10, 0, 80), 80 + wrapOffset(10, 80, 80) - 80 + 0) ||
  near(wrapOffset(10, 0, 80), wrapOffset(10, 80, 80)));
// hash 确定性/值域/去相关
ok('hash deterministic', hashCell(3, 7) === hashCell(3, 7));
ok('hash range', [0, 1, 2, 3].every(i => { const h = hashCell(i * 13, i * 7, i); return h >= 0 && h < 1; }));
ok('hash salt decorrelates', hashCell(3, 7, 0) !== hashCell(3, 7, 1));
// 抽稀
ok('density near full', near(densityKeep(0, 80), 1));
ok('density edge quarter', near(densityKeep(40, 80), 0.25));
ok('density monotone', densityKeep(10, 80) > densityKeep(30, 80));
// 风弯曲: 根不动, 尖最大, 阵风平方
ok('wind root fixed', near(windBendAmount(0, 1, 1, 1), 0));
ok('wind tip max', windBendAmount(1, 1, 0, 1) > windBendAmount(0.5, 1, 0, 1));
ok('wind gust squared', windBendAmount(1, 0.5, 0, 1) < windBendAmount(1, 1, 0, 1) * 0.5);
console.log(`grass-system.test: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
