// exact-loop 单测: node tests/exact-loop.test.mjs
import { screwLoop, screwIndex, selfSimilarLevels, ageEnvelope, cohortAge,
  packKeyframes, packMaxError, onsetField, causticBrightness }
  from '../adapters/threejs/systems/exact-loop.js';
let pass = 0, fail = 0;
const ok = (n, c) => { c ? pass++ : (fail++, console.log('FAIL', n)); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

// 螺旋循环:周期复原/整数圈守卫
const s0 = screwLoop(0, 6, { pitch: 2, nodesPerLoop: 8 });
const s1 = screwLoop(6, 6, { pitch: 2, nodesPerLoop: 8 });
ok('screw wrap exact', s0.phase === s1.phase && s0.axial === s1.axial);
ok('screw half', near(screwLoop(3, 6, { pitch: 2 }).axial, 1));
let threw = false; try { screwLoop(0, 6, { turnsPerLoop: 0.5 }); } catch { threw = true; }
ok('screw int turns guard', threw);
ok('screw index mod', screwIndex(10, 8, 8) === 2 && screwIndex(-1, 8, 8) === 7);

// 自相似:phase=1 层级轮换(scale 序列整体移一位)
const A = selfSimilarLevels(0, 10, { scale: 0.5, levels: 5 });
const B = selfSimilarLevels(10, 10, { scale: 0.5, levels: 5 });
ok('selfsim wrap', A.every((l, i) => near(l.scale, B[i].scale)));
const C = selfSimilarLevels(5, 10, { scale: 0.5, levels: 5 });
ok('selfsim log uniform', near(C[1].scale / C[0].scale, 0.5) && near(C[2].scale / C[1].scale, 0.5));
ok('selfsim fade bounds', A.every(l => l.fade >= 0 && l.fade <= 1));

// 年龄包络:分段/回绕/队列错相
const stages = [{ until: 0.2, value: 0 }, { until: 0.5, value: 1 }, { until: 1, value: 0 }];
ok('age peak', near(ageEnvelope(0.5, stages), 1));
ok('age wrap', near(ageEnvelope(1.5, stages), 1) && near(ageEnvelope(-0.5, stages), 1));
ok('cohort stagger', near(cohortAge(2.5, 10, 0), 0.25) && near(cohortAge(2.5, 10, 0.25), 0));

// 烘焙容差:直线全压掉/曲线误差≤tol/容差0全保留
const line = Array.from({ length: 51 }, (_, i) => ({ t: i / 50, p: [i / 50, 0, 0] }));
ok('pack line 2 frames', packKeyframes(line, 1e-6).length === 2);
const curve = Array.from({ length: 201 }, (_, i) => {
  const t = i / 200; return { t, p: [t, Math.sin(t * Math.PI * 2), 0] }; });
const kept = packKeyframes(curve, 0.01);
ok('pack curve compresses', kept.length < 60 && kept.length > 4);
ok('pack error within tol', packMaxError(curve, kept) <= 0.0100001);
ok('pack tol0 keeps all-ish', packMaxError(curve, packKeyframes(curve, 0)) <= 1e-12);

// onset 场:均匀速度=距离/速度;快通道先到
const w = 21, h = 21, uni = new Float32Array(w * h).fill(1);
const on = onsetField(w, h, uni, [[10, 10]]);
ok('onset center 0', on[10 * w + 10] === 0);
ok('onset dist', near(on[10 * w + 20], 10, 0.6));
const chan = new Float32Array(w * h).fill(0.2);
for (let x = 0; x < w; x++) chan[10 * w + x] = 5; // 横向快脉络
const on2 = onsetField(w, h, chan, [[0, 10]]);
ok('onset vein faster', on2[10 * w + 20] < on2[0 * w + 20] * 0.5);
ok('onset monotone', on2[10 * w + 15] > on2[10 * w + 5]);

// 焦散:平面=1,聚焦>1,钳制
ok('caustic flat', near(causticBrightness(1, 0, 0, 0), 1));
ok('caustic focus bright', causticBrightness(1, -0.4, 0, -0.4) > 2);
ok('caustic cap', causticBrightness(1, -0.999, 0, -0.999) <= 8);

console.log(`exact-loop ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
