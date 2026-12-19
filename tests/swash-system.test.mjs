// systems/swash-system 纯核单测
// node tests/swash-system.test.mjs
import {
  createSwashSim, swellComponents, swellAt, bondStrength,
  criticalSlope, bedloadQ, retentionMoisture, SWASH_CONST,
} from '../adapters/threejs/systems/swash-system.js';
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };

// ---- 纯函数核 ----
const comps = swellComponents({ hs: 0.42, period: 7.7 });
ok('swell energy share', Math.abs(comps[0].amp - 0.21 * Math.sqrt(0.9)) < 1e-9);
const s0 = swellAt(comps, 3, 2, 0), s1 = swellAt(comps, 3, 2, 3.85);
ok('swell oscillates', Math.abs(s0.eta - s1.eta) > 0.05);
ok('bond non-monotonic', bondStrength(0.5, 0) > 0.9 && bondStrength(0.5, 1) < 0.05
  && bondStrength(0.01, 0) < 0.1);
ok('crit dry=tanPhi', Math.abs(criticalSlope({ wallH: 0.3, moisture: 0 }) - SWASH_CONST.tanPhi) < 1e-9);
ok('crit wet small wall steep', criticalSlope({ wallH: 0.15, moisture: 0.6 }) > 2);
ok('crit wet tall wall falls to phi', criticalSlope({ wallH: 3, moisture: 0.6 }) < 1.0);
ok('crit saturated low', criticalSlope({ wallH: 0.15, moisture: 1, saturated: 1 }) === SWASH_CONST.tanSat);
ok('bedload threshold', bedloadQ(0.03, 0.3) === 0 && bedloadQ(1.2, 0.3) > 0);
ok('bedload capped thin', bedloadQ(3, 0.02) <= 0.1 * 0.02 * 3);
ok('retention curve', retentionMoisture(0) === 1
  && retentionMoisture(0.2) > 0.6 && retentionMoisture(1) < 0.25
  && retentionMoisture(0.5) > retentionMoisture(1));

// ---- 静水湖面不漂移(面水深+前向后向 well-balanced 湿区) ----
{
  const sim = createSwashSim({ nx: 48, nz: 48, dx: 0.2, gain: 0,
    bedFn: (x, z) => -1 + 0.04 * Math.sin(x) });
  const v0 = sim.stats().volume;
  for (let i = 0; i < 120; i++) sim.step(1 / 60);
  const st = sim.stats();
  ok('lake at rest volume', Math.abs(st.volume - v0) / v0 < 0.005);
  let umax = 0; for (const x of sim.u) umax = Math.max(umax, Math.abs(x));
  ok('lake at rest velocity', umax < 0.02);
}

// ---- 封闭域体积守恒(无驱动/无渗流区:床全在水位下) ----
{
  const sim = createSwashSim({ nx: 40, nz: 40, dx: 0.2, gain: 0,
    bedFn: () => -0.8 });
  // 初始扰动:一侧抬水
  for (let j = 0; j < 40; j++) for (let i = 0; i < 12; i++) sim.h[j * 40 + i] += 0.25;
  const v0 = sim.stats().volume;
  for (let i = 0; i < 240; i++) sim.step(1 / 60);
  ok('closed volume conserved', Math.abs(sim.stats().volume - v0) / v0 < 0.01);
  ok('no NaN', sim.h.every(Number.isFinite) && sim.u.every(Number.isFinite));
}

// ---- 涌浪驱动爬滩:湿区向陆推进+泡沫产生 ----
{
  const sim = createSwashSim({ nx: 64, nz: 96, dx: 0.18 });
  const r0 = sim.stats().maxRunupZ;
  let rMax = r0, foamMax = 0;
  for (let i = 0; i < 60 * 24; i++) {
    sim.step(1 / 60);
    if (i % 30 === 0) { const st = sim.stats(); rMax = Math.max(rMax, st.maxRunupZ); foamMax = Math.max(foamMax, st.foamFrac); }
  }
  ok('runup advances landward', rMax > r0 + 0.5);
  ok('foam generated', foamMax > 0.001);
  ok('stable hmax', sim.stats().hmax < 3.5);
}

// ---- 干沙堆停积角 / 湿壁保持 ----
{
  const mk = moistVal => {
    const sim = createSwashSim({ nx: 48, nz: 48, dx: 0.1, gain: 0, bedFn: () => 0.6 });
    sim.h.fill(0); sim.moist.fill(moistVal);
    sim.tool('pour', 2.4, 2.4, 0.8, 0.05);
    return sim;
  };
  const slopeOf = sim => {
    let mx = 0;
    for (let j = 0; j < 47; j++) for (let i = 0; i < 47; i++) {
      const id = j * 48 + i;
      mx = Math.max(mx, Math.abs(sim.bed[id] - sim.bed[id + 1]) / 0.1,
        Math.abs(sim.bed[id] - sim.bed[id + 48]) / 0.1);
    }
    return mx;
  };
  const dry = mk(0.02);
  for (let i = 0; i < 300; i++) dry.step(1 / 60);
  ok('dry pile slumps to repose', slopeOf(dry) < SWASH_CONST.tanPhi * 1.6);
  const wet = mk(0.6);
  const wetSlope0 = slopeOf(wet);
  for (let i = 0; i < 300; i++) wet.step(1 / 60);
  ok('wet pile keeps steeper', slopeOf(wet) > slopeOf(dry) * 1.15 || wetSlope0 <= slopeOf(dry));
}

// ---- 工具体积精确 ----
{
  const sim = createSwashSim({ nx: 64, nz: 64, dx: 0.1, gain: 0, bedFn: () => 0.5 });
  sim.h.fill(0);
  const vDig = sim.tool('dig', 3.2, 3.2, 0.7, 0.08);
  ok('dig volume exact', Math.abs(vDig - 0.08) / 0.08 < 0.01);
  const vPour = sim.tool('pour', 3.2, 3.2, 0.7, 0.08);
  ok('pour volume exact', Math.abs(vPour - 0.08) / 0.08 < 0.01);
}

// ---- CFL 子步:深水自动加步,封顶慢动作 ----
{
  const sim = createSwashSim({ nx: 32, nz: 32, dx: 0.05, gain: 0, bedFn: () => -2.2 });
  const r = sim.step(1 / 30);
  ok('cfl substeps', r.steps > 1 && r.dt <= 0.62 * 0.05 / (Math.sqrt(9.81 * 2.2) + 1.6) + 1e-9);
  const r2 = sim.step(5); // 极端帧:封顶 20 步慢动作不爆炸
  ok('slow-mo cap', r2.steps === 20 && r2.simDt < 5 && sim.h.every(Number.isFinite));
}

console.log(`swash-system: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
