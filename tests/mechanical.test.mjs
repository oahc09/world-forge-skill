// mechanical-system 纯函数核单测(零依赖 node)
import assert from 'node:assert';
import { involute, minTeethNoUndercut, gearParams, halfToothAngleAt,
  centerDistance, contactRatio, helicalOverlap, meshAngle2,
  planetaryRatioRingFixed, planetaryAssemblyOK, planetTeeth,
  bearingDims, bearingKinematics, CLEARANCE_GROUPS,
  grashof, fourBarSolve, transmissionRange, sliderCrank,
  itTolerance, fitClearance, toleranceStack, anisotropyParams,
  gearOutline } from '../adapters/threejs/systems/mechanical-system.js';

let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const near = (a, b, e, m) => ok(Math.abs(a - b) < e, `${m}: ${a} vs ${b}`);

// 渐开线与派生量
near(involute(20 * Math.PI / 180), 0.014904, 1e-5, 'inv20');
ok(minTeethNoUndercut(20) === 17, 'zmin17');
const g1 = gearParams({ module: 2, teeth: 36 });
const g2 = gearParams({ module: 2, teeth: 18 });
near(g1.pitchDia, 72, 1e-9, 'd=mz');
near(centerDistance(g1, g2), 54, 1e-9, 'a=m(z1+z2)/2');
near(g1.tipDia, 76, 1e-9, 'da=d+2m');
near(g1.rootDia, 67, 1e-9, 'df=d-2.5m');
ok(halfToothAngleAt(g1, g1.ra) < halfToothAngleAt(g1, g1.r), 'tooth narrows to tip');
ok(halfToothAngleAt(g1, g1.rf) > halfToothAngleAt(g1, g1.r), 'tooth widens to root');
// 重合度标准直齿 1.4–1.9
const eps = contactRatio(g1, g2);
ok(eps > 1.4 && eps < 1.9, `contactRatio ${eps}`);
// 侧隙减小齿厚; 变位增厚小齿轮齿根
ok(gearParams({ module: 2, teeth: 18, backlash: 0.1 }).toothThick <
   gearParams({ module: 2, teeth: 18, backlash: 0 }).toothThick, 'backlash thins');
ok(gearParams({ module: 2, teeth: 12 }).undercut, 'z12 undercut flagged');
ok(!gearParams({ module: 2, teeth: 12, profileShift: 0.5 }).undercut, 'shift cures');
ok(helicalOverlap(20, 15, 2) > 0.8 && helicalOverlap(30, 20, 2) > 1.6, 'helical overlap');
// 相位锁定: 转一圈小轮, 大轮转角比=齿数比, 无漂移
near(meshAngle2(g1, g2, Math.PI * 2) - meshAngle2(g1, g2, 0),
  -2 * Math.PI * 2, 1e-9, 'phase ratio z1/z2=2');
// 齿廓轮廓: 点数与半径带
const outline = gearOutline(g1);
ok(outline.length === 36 * 22, 'outline pts');
const radii = outline.map(([x, y]) => Math.hypot(x, y));
near(Math.max(...radii), g1.ra, 1e-6, 'outline tip');
near(Math.min(...radii), g1.rf, 1e-6, 'outline root');
// 行星: 齿圈固定传动比与装配条件
near(planetaryRatioRingFixed(24, 72), 4, 1e-9, 'planetary i=1+zr/zs');
ok(planetTeeth(24, 72) === 24, 'planet teeth');
ok(planetaryAssemblyOK(24, 72, 4) && !planetaryAssemblyOK(24, 72, 5), 'assembly divisibility');
// 轴承: 6204 规格与运动学阶次
const b = bearingDims(20, 62);
ok(b.outer === 47 && b.width === 14 && b.fromTable, '6204 dims');
ok(b.ballCount >= 7 && b.ballCount <= 10, `ballCount ${b.ballCount}`);
const kin = bearingKinematics(b);
ok(kin.cageRatio > 0.35 && kin.cageRatio < 0.5, `cage ${kin.cageRatio}`);
near(kin.bpfo + kin.bpfi, b.ballCount, 1e-9, 'BPFO+BPFI=z');
ok(CLEARANCE_GROUPS.C2[1] < CLEARANCE_GROUPS.C3[0] + 5, 'clearance order');
// 四连杆: Grashof 曲柄摇杆, 全程可装配, 传力角判据
const gr = grashof(0.85, 2.5, 1.9, 2.7);
ok(gr.grashof && gr.type === 'crank-rocker', `grashof ${gr.type}`);
ok(!grashof(2, 2, 2, 3.5).grashof, 'non-grashof');
const tr = transmissionRange(0.85, 2.5, 1.9, 2.7);
ok(tr && tr.muMin > 35, `muMin ${tr?.muMin}`);
ok(tr.rockerSwingDeg > 30 && tr.rockerSwingDeg < 90, `swing ${tr.rockerSwingDeg}`);
const s0 = fourBarSolve(0.85, 2.5, 1.9, 2.7, 0.7);
near(Math.hypot(s0.B[0] - s0.A[0], s0.B[1] - s0.A[1]), 2.5, 1e-9, 'coupler length const');
near(Math.hypot(s0.B[0] - 2.7, s0.B[1]), 1.9, 1e-9, 'rocker length const');
ok(fourBarSolve(3, 1, 1, 1, Math.PI) === null, 'unassemblable null');
// 曲柄滑块: 行程≈2r, 死点速度为零
const sc0 = sliderCrank(0.7, 2.4, 0), scPi = sliderCrank(0.7, 2.4, Math.PI);
near(sc0.x - scPi.x, 1.4, 1e-9, 'stroke=2r');
near(sc0.dxdTheta, 0, 1e-9, 'dead center v=0');
// 公差: IT 等级单调, 配合三类签名, 叠加 RSS<极值
ok(itTolerance(25, 7) > itTolerance(25, 6) && itTolerance(25, 6) > 10, 'IT monotonic');
near(itTolerance(25, 7), 21, 2.5, 'IT7@25≈21um');
ok(fitClearance('H7/g6').kind === 'clearance' && fitClearance('H7/g6').min === 7, 'H7/g6');
ok(fitClearance('H7/k6').kind === 'transition', 'H7/k6');
ok(fitClearance('H7/p6').kind === 'interference' && fitClearance('H7/p6').max < 0, 'H7/p6');
const stack = toleranceStack([21, 13, 25, 16]);
near(stack.worst, 75, 1e-9, 'worst stack');
ok(stack.rss < stack.worst && stack.ratio > 1.8, 'rss<worst');
// 各向异性: 拉丝强于抛光, 喷砂为零(各向同性对照)
ok(anisotropyParams({ process: 'brushed' }).anisotropy >
   anisotropyParams({ process: 'polished' }).anisotropy, 'brushed>polished');
ok(anisotropyParams({ process: 'blasted' }).anisotropy === 0, 'blasted isotropic');
console.log(`mechanical.test PASS ${n}/${n} (eps=${eps.toFixed(3)} muMin=${tr.muMin.toFixed(1)} swing=${tr.rockerSwingDeg.toFixed(1)})`);
