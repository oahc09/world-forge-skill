// systems/swash-detail 纯核单测(前锋重建/detail bank/transit/冲刷/rills)
// node tests/swash-detail.test.mjs
import {
  boreSpeed, rollerStrength, rollerLength, reconstructBore1D,
  reconstructBoreField, createDetailBank, diffusionTimescale,
  planTransitPath, createTransitLedger, scourAmplification, shieldsTheta,
  equilibriumScourDepth, scourProfile, createScourState, applyScourStep,
  rillSeedSpacing, rillSection, traceRill, growRillNetwork, applyRillsToBed,
} from '../adapters/threejs/systems/swash-detail.js';
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// ---------- 1) 前锋面重建/滚筒 ----------
// RH:静水 0.2m,后方 0.5m -> c=sqrt(9.81*0.5*0.7/0.4)=2.93,Fr=2.09
{
  const { c, fr } = boreSpeed(0.2, 0.5);
  ok('bore RH speed', near(c, 2.929, 0.01) && near(fr, 2.091, 0.01));
  ok('bore weak fr->1', boreSpeed(0.4, 0.41).fr < 1.03);
  ok('roller gate undular', rollerStrength(1.02) === 0 && rollerStrength(1.5) === 1);
  ok('roller length scale', near(rollerLength(0.3, 0.18), 1.8, 1e-9)
    && rollerLength(0.01, 0.18) === 0.36);
}
{ // 合成阶跃 bore:体积守恒+剖面单调+曝气趾峰+dose0 恒等
  const dx = 0.1, n = 120, h = new Float32Array(n);
  for (let i = 0; i < n; i++) h[i] = i < 50 ? 0.55 : 0.18;
  const r = reconstructBore1D(h, dx, { dose: 1 });
  ok('bore detected', r.fronts.length === 1 && !r.fronts[0].tongue);
  const vol0 = h.reduce((s, x) => s + x, 0) * dx;
  const vol1 = r.renderH.reduce((s, x) => s + x, 0) * dx;
  ok('bore volume preserved', Math.abs(vol1 - vol0) / vol0 < 0.002);
  let mono = true;
  for (let i = 30; i < 75; i++) if (r.renderH[i + 1] > r.renderH[i] + 1e-6) mono = false;
  ok('bore profile monotonic', mono);
  ok('bore cliff softened', (r.renderH[49] - r.renderH[51]) < 0.5 * (h[49] - h[51]));
  let aMax = 0, aArg = -1;
  r.aeration.forEach((a, i) => { if (a > aMax) { aMax = a; aArg = i; } });
  ok('aeration toe peak', aMax > 0.7 && Math.abs(aArg * dx - r.fronts[0].toeX) < 0.35);
  const b = reconstructBore1D(h, dx, { dose: 0 });
  ok('bore dose0 identity', b.renderH.every((x, i) => x === h[i])
    && b.aeration.every(x => x === 0) && b.fronts.length === 0);
  // 负对照:静水/缓坡无假滚筒
  const flat = new Float32Array(n).fill(0.4);
  ok('flat no bore', reconstructBore1D(flat, dx).fronts.length === 0);
  const ramp = Float32Array.from({ length: n }, (_, i) => 0.6 - i * 0.002);
  ok('gentle ramp no bore', reconstructBore1D(ramp, dx).fronts.length === 0);
  // 弱 bore(undular):跳跃够阈但 Fr 低 -> 强度近零不重建
  const weak = new Float32Array(n);
  for (let i = 0; i < n; i++) weak[i] = i < 50 ? 0.86 : 0.80;
  const rw = reconstructBore1D(weak, dx);
  ok('weak bore no roller', rw.fronts.length === 0
    || rw.fronts[0].strength < 0.05);
  // 舌尖:前方干滩
  const tongue = new Float32Array(n);
  for (let i = 0; i < n; i++) tongue[i] = i < 50 ? 0.22 : 0;
  const rt = reconstructBore1D(tongue, dx);
  const tv0 = tongue.reduce((s, x) => s + x, 0) * dx;
  const tv1 = rt.renderH.reduce((s, x) => s + x, 0) * dx;
  ok('tongue detected+volume', rt.fronts.length === 1 && rt.fronts[0].tongue
    && Math.abs(tv1 - tv0) / tv0 < 0.005);
}
{ // 2D 场:dose0 恒等,场体积守恒
  const nx = 8, nz = 100, dx = 0.1, h = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++)
    h[j * nx + i] = j < 45 + (i % 3) ? 0.5 : 0.15;
  const r = reconstructBoreField(h, nx, nz, dx, { dose: 1 });
  const v0 = h.reduce((s, x) => s + x, 0), v1 = r.renderH.reduce((s, x) => s + x, 0);
  ok('field bore volume', Math.abs(v1 - v0) / v0 < 0.003 && r.fronts.length >= 6);
  const b = reconstructBoreField(h, nx, nz, dx, { dose: 0 });
  ok('field dose0 identity', b.renderH.every((x, i) => x === h[i]));
}

// ---------- 2) detail + bank ----------
{
  const bank = createDetailBank({ nx: 32, nz: 32, dx: 0.18, sub: 4 });
  const bed = new Float32Array(32 * 32).fill(0.5);
  const a0 = bank.audit(bed);
  const rip = bank.stampRipple(2.9, 2.9, 1.6, { wavelength: 0.1, amp: 0.008 });
  ok('ripple stamped', rip.addedVol !== undefined && bank.detail.some(d => Math.abs(d) > 0.003));
  const a1 = bank.audit(bed);
  ok('bank drift ~0', Math.abs(a1.bankDrift) < 1e-9);
  ok('hidden tracked', Math.abs(a1.hiddenVol - rip.addedVol) < 1e-9);
  // Nyquist 拒绝(子格 0.045m,波长 0.05<2.2 子格)
  const rej = bank.stampRipple(2.9, 2.9, 1.0, { wavelength: 0.05, amp: 0.005 });
  ok('ripple nyquist rejected', rej.rejected === 'nyquist' && rej.addedVol === 0);
  // 幅值帽:请求 5cm 高波纹被休止坡封顶
  const capped = bank.stampRipple(1.0, 1.0, 0.8, { wavelength: 0.12, amp: 0.05 });
  ok('ripple amp capped', capped.ampCapped && capped.ampUsed < 0.02);
  // 脚印近零净体积(挤开非消失)
  const bank2 = createDetailBank({ nx: 32, nz: 32, dx: 0.18, sub: 4 });
  const pv = bank2.stampPrint(2.9, 2.9, 0.22, { depth: 0.02 });
  const pitVol = 0.02 * Math.PI * (0.45 * 0.22) ** 2;
  ok('print near-zero net', Math.abs(pv) < 0.6 * pitVol && bank2.detail.some(d => d < -0.01)
    && bank2.detail.some(d => d > 0.002));
  // addVolumeAt 入账精确(未触帽)
  const bank3 = createDetailBank({ nx: 32, nz: 32, dx: 0.18, sub: 4 });
  const bed3 = new Float32Array(32 * 32).fill(0.2);
  const added = bank3.addVolumeAt(2.9, 2.9, 0.01, 0.9);
  ok('addVolume exact', near(added, 0.01, 1e-6)
    && near(bank3.audit(bed3).hiddenVol, 0.01, 1e-6));
  // foldMean:总账不变、渲染面不变、bank 清零
  const before = bank3.renderBed(bed3);
  const totBefore = bank3.audit(bed3).totalVol;
  bank3.foldMeanIntoMain(bed3);
  const after = bank3.renderBed(bed3);
  ok('fold total conserved', near(bank3.audit(bed3).totalVol, totBefore, 1e-7));
  ok('fold render unchanged', before.every((x, i) => near(x, after[i], 1e-6)));
  ok('fold bank cleared', Math.abs(bank3.audit(bed3).hiddenVol) < 1e-9);
  // 侵蚀先吃 hidden:放一堆 detail,侵蚀量小于 hidden 时主床不动
  const bank4 = createDetailBank({ nx: 16, nz: 16, dx: 0.2, sub: 4 });
  const bed4 = new Float32Array(16 * 16).fill(0.3);
  bank4.addVolumeAt(1.6, 1.6, 0.02, 0.7);
  const bedCopy = Float32Array.from(bed4);
  // 侵蚀集中在 detail 堆上(中心 7x7 格,深 0.02):请求 49*0.02*0.04=0.0392m3
  const removal = new Float32Array(16 * 16);
  for (let j = 5; j < 12; j++) for (let i = 5; i < 12; i++) removal[j * 16 + i] = 0.02;
  const er = bank4.erode(bed4, removal, 1);
  ok('erode hidden first', er.hiddenRemoved > 0.012 && er.hiddenRemoved <= 0.0201);
  ok('erode accounting', near(er.hiddenRemoved + er.mainRemoved, 49 * 0.02 * 0.04, 1e-6));
  const er0 = bank4.erode(bed4, removal, 0);
  ok('erode dose0 noop', er0.hiddenRemoved === 0 && er0.mainRemoved === 0);
  void bedCopy; void a0;
}

// ---------- 3) transit 账本 ----------
{
  ok('diffusion timescale', near(diffusionTimescale(2, 0.02), 100, 1e-9));
  const nx = 40, nz = 40, dx = 0.18;
  const bed = new Float32Array(nx * nz).fill(0.4);
  // 障碍墙:中间一列留缺口
  const blocked = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) if (j !== 30) blocked[j * nx + 20] = 1;
  const from = 20 * nx + 8, to = 20 * nx + 32;
  const plan = planTransitPath(nx, nz, dx, from, to, { bed, blocked });
  ok('path around obstacle', plan && plan.path.every(id => !blocked[id])
    && plan.dist > 24 * dx); // 直线 4.32m,绕行更长
  ok('path unreachable', planTransitPath(nx, nz, dx, from, 20 * nx + 20,
    { bed, blocked }) === null);
  // 上坡惩罚:翻山 vs 绕平地,选绕行(代价口径)
  const bedHill = new Float32Array(nx * nz).fill(0);
  for (let j = 0; j < nz; j++) bedHill[j * nx + 20] = j < 34 ? 1.2 : 0;
  const planHill = planTransitPath(nx, nz, dx, from, to, { bed: bedHill });
  ok('path avoids steep climb', planHill.path.some(id => Math.floor(id / nx) >= 33));
  // 账本守恒全程 + 到达时刻
  const ledger = createTransitLedger({ nx, nz, dx, speed: 0.35, maxParcel: 0.004 });
  const bed2 = Float32Array.from(bed);
  const tot0 = ledger.audit(bed2).totalVol;
  const d0 = ledger.dispatch(bed2, from, to, 0.03, { blocked, dose: 0 });
  ok('dispatch dose0 refused', !d0.ok && near(ledger.audit(bed2).totalVol, tot0, 1e-12));
  const d = ledger.dispatch(bed2, from, to, 0.03, { blocked });
  ok('dispatch split parcels', d.ok && d.parcels === 8); // ceil(0.03/0.004)
  ok('in-transit accounted', near(ledger.audit(bed2).inTransit, 0.03, 1e-12)
    && near(ledger.audit(bed2).totalVol, tot0, 1e-9));
  let t = 0, arrived = 0;
  while (ledger.audit(bed2).inTransit > 1e-12 && t < 120) {
    const s = ledger.step(bed2, 0.25);
    arrived += s.arrivedVol; t += 0.25;
    if (!near(ledger.audit(bed2).totalVol, tot0, 1e-8)) break;
  }
  ok('transit conserved en route', near(ledger.audit(bed2).totalVol, tot0, 1e-8));
  ok('transit delivered all', near(arrived, 0.03, 1e-9)
    && near(bed2[to] - bed[to], 0.03 / (dx * dx), 1e-6));
  ok('transit eta finite-speed', near(t, d.eta, 0.5) && d.eta > 10 && d.eta < 25);
  // 沿途沉积守恒
  const ledger2 = createTransitLedger({ nx, nz, dx, speed: 0.5 });
  const bed3 = Float32Array.from(bed);
  const tot3 = ledger2.audit(bed3).totalVol;
  ledger2.dispatch(bed3, from, to, 0.02, {});
  for (let i = 0; i < 200 && ledger2.audit(bed3).inTransit > 1e-12; i++)
    ledger2.step(bed3, 0.2, { depositPerMeter: 0.15 });
  ok('along-path deposit conserved', near(ledger2.audit(bed3).totalVol, tot3, 1e-8)
    && ledger2.audit(bed3).delivered > 0.019);
}

// ---------- 4) 石周冲刷 ----------
{
  // 放大分布:两侧~2,上游马蹄>1.2,尾流<0.6,石内 0
  ok('K side ~2', near(scourAmplification(0, 1.0), 2, 0.05));
  ok('K upstream horseshoe', scourAmplification(-1, 1.05) > 1.2);
  ok('K wake deficit', scourAmplification(1, 1.4) < 0.6);
  ok('K inside stone 0', scourAmplification(0, 0.5) === 0);
  ok('K far ->1', near(scourAmplification(0, 6), 1, 0.05));
  ok('theta threshold', shieldsTheta(0.1, 0.3) < 0.06 && shieldsTheta(1.2, 0.3) > 0.06);
  // 平衡深:弱流清水启动门、强流封顶、干石为零
  const eqWeak = equilibriumScourDepth({ diameter: 0.6, speed: 0.25, depth: 0.4 });
  const eqMid = equilibriumScourDepth({ diameter: 0.6, speed: 0.8, depth: 0.4 });
  const eqStrong = equilibriumScourDepth({ diameter: 0.6, speed: 2.5, depth: 0.5 });
  ok('eq scour grows then caps', eqMid > eqWeak && eqStrong <= 1.25 * 0.6 * 0.65 + 1e-9
    && eqStrong > eqMid * 0.9);
  ok('eq scour dry zero', equilibriumScourDepth({ diameter: 0.6, speed: 1, depth: 0 }) === 0);
  ok('profile wake suppressed', scourProfile(1, 1.2) < 0.35 * scourProfile(0, 1.2)
    && scourProfile(-1, 1.12) > 0.5);
  // 一步步掏:守恒(床变=-出口)、坑深单调逼近不超平衡、两侧深于尾流
  const nx = 64, nz = 64, dx = 0.1;
  const bed = new Float32Array(nx * nz).fill(0);
  const state = createScourState(nx, nz);
  const stone = { x: 3.2, z: 3.2, R: 0.35 };
  const flow = { u: 0, v: 0.9, depth: 0.45 }; // 流向 +z
  const vol0 = bed.reduce((s, x) => s + x, 0) * dx * dx;
  let exported = 0, prevMax = 0, mono = true;
  for (let s = 0; s < 40; s++) {
    const r = applyScourStep(state, bed, dx, [stone], flow, 10, {});
    exported += r.exported;
    if (r.maxDepth < prevMax - 1e-9) mono = false;
    prevMax = Math.max(prevMax, r.maxDepth);
    if (!near(r.eroded, r.deposited + r.exported, 1e-9)) mono = false;
  }
  const vol1 = bed.reduce((s, x) => s + x, 0) * dx * dx;
  ok('scour mass accounting', near(vol0 - vol1, exported, 1e-7) && exported > 0);
  const eq = equilibriumScourDepth({ diameter: 0.7, speed: 0.9, depth: 0.45 });
  ok('scour depth bounded by eq', prevMax <= eq * 1.16 && prevMax > 0.4 * eq && mono);
  const cellAt = (x, z) => Math.round(z / dx - 0.5) * nx + Math.round(x / dx - 0.5);
  const sideD = state.depth[cellAt(3.2 + 0.42, 3.2)];
  const wakeD = state.depth[cellAt(3.2, 3.2 + 0.45)];
  const upD = state.depth[cellAt(3.2, 3.2 - 0.42)];
  ok('moat side/upstream > wake', sideD > wakeD * 1.8 && upD > wakeD * 1.5);
  // 负对照:dose0/干/弱流不动
  const bedB = Float32Array.from(bed), stB = createScourState(nx, nz);
  const rB = applyScourStep(stB, bedB, dx, [stone], flow, 10, { dose: 0 });
  ok('scour dose0 identity', rB.eroded === 0 && bedB.every((x, i) => x === bed[i]));
  const rDry = applyScourStep(createScourState(nx, nz), Float32Array.from(bed),
    dx, [stone], { u: 0, v: 0.9, depth: 0 }, 10, {});
  ok('scour dry noop', rDry.eroded === 0);
}

// ---------- 5) rills ----------
{
  ok('spacing steeper denser', rillSeedSpacing(0.12) < rillSeedSpacing(0.02)
    && rillSeedSpacing(0.05) > 0.2 && rillSeedSpacing(0.05) < 0.45);
  const s1 = rillSection(2e-5), s2 = rillSection(2e-4);
  ok('section grows with q', s2.width > s1.width * 2 && s2.depth > s1.depth * 1.8
    && near(s1.width, 0.03, 1e-9));
  // 斜滩:z 大为高(陆),沟向 -z 流下,高程单调降,q 沿程增
  const nx = 80, nz = 120, dx = 0.18;
  const bed = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++)
    bed[j * nx + i] = j * dx * 0.09 + 0.03 * Math.sin(i * dx * 1.3);
  const pts = traceRill(bed, nx, nz, dx, { x: 7.2, z: 19, q: 8e-6 });
  ok('rill traces downhill', pts.length > 40 && pts[pts.length - 1].z < 6);
  let monoE = true;
  for (let k = 1; k < pts.length; k++) if (pts[k].elev > pts[k - 1].elev + 0.0011) monoE = false;
  ok('rill elev monotonic', monoE);
  ok('rill q accumulates', pts[pts.length - 1].q > pts[0].q * 3
    && pts[pts.length - 1].width > pts[0].width);
  // 负对照:平滩无沟
  const flatBed = new Float32Array(nx * nz).fill(0.5);
  ok('flat no rill', traceRill(flatBed, nx, nz, dx, { x: 7, z: 10 }).length === 0);
  // 沟网合并:两条相邻种子在汇流地形合并,流量守恒
  const bedV = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = i * dx;
    bedV[j * nx + i] = j * dx * 0.09 + 0.10 * Math.abs(x - 7.2); // V 谷汇流
  }
  const seeds = [{ x: 6.2, z: 19, q: 1e-5 }, { x: 8.2, z: 19, q: 1.2e-5 },
    { x: 7.2, z: 20, q: 0.8e-5 }];
  const net = growRillNetwork(bedV, nx, nz, dx, seeds);
  ok('rill network merges', net.merges >= 1 && net.channels.length === 3);
  // Qout = Qin + recharge*追踪总长(合并段未追踪不重复计)
  ok('rill discharge conserved',
    near(net.totalQout, net.totalQin + net.recharge * net.totalLen, 1e-9));
  // 刻蚀守恒 + dose0 恒等
  const bedC = Float32Array.from(bedV);
  const v0 = bedC.reduce((s, x) => s + x, 0) * dx * dx;
  const acc = applyRillsToBed(bedC, nx, nz, dx, net, {});
  const v1 = bedC.reduce((s, x) => s + x, 0) * dx * dx;
  ok('rill carve accounting', acc.carved > 0
    && near(acc.carved, acc.deposited + acc.exported, 1e-9)
    && near(v0 - v1, acc.exported, 1e-7));
  const bedD = Float32Array.from(bedV);
  const acc0 = applyRillsToBed(bedD, nx, nz, dx, net, { dose: 0 });
  ok('rill dose0 identity', acc0.carved === 0 && bedD.every((x, i) => x === bedV[i]));
}

console.log(`swash-detail: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
