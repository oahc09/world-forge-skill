// systems/swash-foam-sea 纯核单测
// node tests/swash-foam-sea.test.mjs
// 覆盖:Monahan 标定/lace 程序纹理/气泡光学/双相位防抽丝/
// 缓坡场(均匀波/浅化折射/绕射/破碎)/f16 证伪/单向嵌套拼接。
// 每机制含 bypass 或负对照;解析真值:色散/Snell/Green 浅化/KM 极限。
import {
  monahanWhitecap, thresholdForCoverage, coverageForThreshold,
  foamCoverageOfField, calibrateFoamGain, whitecapSourceRate, whitecapWeight,
  generateLaceTexture, foamOptics, foamThicknessFromDensity,
  createFoamLaceField, waveKinematics, shoalingFactor,
  createSeaField, makeSeaDriver, blendDrivers, nestingErrorBudget,
  quantizeF16, f16AccumulationExperiment, seededRng,
} from '../adapters/threejs/systems/swash-foam-sea.js';
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };
const near = (a, b, tol) => Math.abs(a - b) < tol;

// ---- Monahan 白浪帽标定 ----
ok('monahan U10 ~1%', near(monahanWhitecap(10), 0.0099, 0.0005));
ok('monahan U15 ~4%', near(monahanWhitecap(15), 0.039, 0.002));
ok('monahan U20 ~10%', near(monahanWhitecap(20), 0.105, 0.005));
ok('monahan zero wind', monahanWhitecap(0) === 0);
ok('gauss threshold 1% ~2.33sigma', near(thresholdForCoverage(0.01), 2.326, 0.01));
ok('threshold/coverage inverse', near(coverageForThreshold(thresholdForCoverage(0.04)), 0.04, 0.001));
{
  // 合成泡沫密度场:标定增益使期望覆盖=Monahan(12m/s),bypass 明显偏离
  const rng = seededRng(11);
  const field = Array.from({ length: 4000 }, () => Math.pow(rng(), 2) * 1.5);
  const W = monahanWhitecap(12);
  const gain = calibrateFoamGain(field, W);
  ok('calibrated coverage hits Monahan', near(foamCoverageOfField(field, gain), W, 0.001));
  ok('bypass gain=1 misses coverage', Math.abs(foamCoverageOfField(field, 1) - W) > 5 * W);
  ok('zero field cannot calibrate', Number.isNaN(calibrateFoamGain([0, 0, 0], 0.01)));
  // whitecapWeight 软饱和(2026-12-19 盲评 gain80 平台):零/单调/帽/梯度保留
ok('whitecapWeight zero', whitecapWeight(0) === 0 && whitecapWeight(-1) === 0);
ok('whitecapWeight monotone+cap', whitecapWeight(0.01) < whitecapWeight(0.04)
  && whitecapWeight(0.04) < whitecapWeight(0.5) && whitecapWeight(10) <= 0.92);
ok('whitecapWeight p99 readable', whitecapWeight(0.0417) > 0.8
  && whitecapWeight(0.0112) > 0.45 && whitecapWeight(0.0112) < 0.65);
ok('source rate = W/tau', near(whitecapSourceRate(10), monahanWhitecap(10) / 5.5, 1e-12));
}

// ---- 程序 lace 纹理 ----
{
  const lace = generateLaceTexture({});
  ok('lace coverage hits target', near(lace.coverage, lace.targetCoverage, 0.02));
  ok('lace mean near coverage', near(lace.mean, 0.55, 0.05));
  ok('lace has contrast (vs uniform bypass)', lace.std > 0.35);
  ok('lace tileable', near(lace.sample(0.13, 0.77), lace.sample(1.13, 1.77), 1e-9)
    && near(lace.sample(-0.87, 0.77), lace.sample(0.13, 0.77), 1e-6));
  const lace2 = generateLaceTexture({ seed: 7 });
  ok('lace deterministic seed', lace2.alpha[12345] === lace.alpha[12345]);
  const lace3 = generateLaceTexture({ seed: 99 });
  let diff = 0; for (let i = 0; i < lace.alpha.length; i += 97) diff += Math.abs(lace.alpha[i] - lace3.alpha[i]);
  ok('lace seed decorrelates', diff / (lace.alpha.length / 97) > 0.2);
  const laceThin = generateLaceTexture({ targetCoverage: 0.25 });
  ok('lace coverage adjustable', near(laceThin.coverage, 0.25, 0.02));
}

// ---- 气泡光学(KM 两通量) ----
{
  const o0 = foamOptics({ thicknessM: 0 });
  ok('optics t=0 returns substrate', near(o0.albedo, 0.08, 1e-9) && o0.coverage === 0);
  const oThin = foamOptics({ thicknessM: 0.001 });
  const oMid = foamOptics({ thicknessM: 0.01 });
  const oThick = foamOptics({ thicknessM: 0.03 });
  ok('optics albedo monotonic in thickness',
    oThin.albedo < oMid.albedo && oMid.albedo < oThick.albedo);
  ok('optics fresh thick albedo in measured band', oThick.albedo > 0.7 && oThick.albedo < 0.9);
  ok('optics rInf analytic', near(oThick.rInf,
    1 + oThick.absorptionK / oThick.scatteringS
    - Math.sqrt(Math.pow(oThick.absorptionK / oThick.scatteringS, 2)
      + 2 * oThick.absorptionK / oThick.scatteringS), 1e-12));
  ok('optics energy R+T+A=1', near(oMid.reflectance + oMid.transmittance + oMid.absorptance, 1, 1e-9));
  ok('optics coverage saturates', oThin.coverage < 0.4 && oThick.coverage > 0.99);
  const oGraze = foamOptics({ thicknessM: 0.01, cosView: 0.1 });
  const oNormal = foamOptics({ thicknessM: 0.01, cosView: 1 });
  ok('optics grazing brighter than normal', oGraze.albedo > oNormal.albedo + 0.1);
  ok('optics grazing not unity', oGraze.albedo < 0.95);
  const oAged = foamOptics({ thicknessM: 0.03, ageFactor: 1 });
  ok('optics aged darker', oAged.albedo < oThick.albedo - 0.1 && oAged.albedo > 0.4);
  const oBig = foamOptics({ thicknessM: 0.01, bubbleRadiusM: 0.002 });
  ok('optics bigger bubbles darker (fewer interfaces)', oBig.albedo < oMid.albedo - 0.1);
  ok('density->thickness saturates',
    foamThicknessFromDensity(0) === 0
    && foamThicknessFromDensity(1) > 0.01
    && foamThicknessFromDensity(10) <= 0.02);
}

// ---- 双相位物质坐标防抽丝 ----
{
  const shear = (x, z) => ({ u: 0.55 * (z - 5.7), v: 0.12 * Math.sin(x * 0.8) });
  const dual = createFoamLaceField({ nx: 64, nz: 64, dx: 0.18, period: 2.4 });
  ok('reset weight zero (invisible reset)', dual.weights()[0] === 0 && dual.weights()[1] === 1);
  for (let i = 0; i < 60 * 7.2; i++) dual.step(1 / 60, shear);
  const sd = dual.stats();
  ok('dual-phase stringing bounded', sd.fracStringing < 0.05 && sd.meanAniso < 3);
  ok('dual-phase area preserved (shear)', near(sd.meanAreaRatio, 1, 0.05));
  ok('dual-phase resets happened', sd.resets[0] >= 2 && sd.resets[1] >= 2);
  const single = createFoamLaceField({ nx: 64, nz: 64, dx: 0.18, period: Infinity });
  for (let i = 0; i < 60 * 7.2; i++) single.step(1 / 60, shear);
  const ss = single.stats();
  ok('bypass single-phase strings (negative control)',
    ss.fracStringing > 0.8 && ss.meanAniso > 10 * sd.meanAniso);
  // 等权混合对比度下陷与补偿
  const varOf = comp => {
    const f = createFoamLaceField({ nx: 32, nz: 32, dx: 0.18, contrastComp: comp });
    for (let i = 0; i < 36; i++) f.step(1 / 60, () => ({ u: 0, v: 0 })); // age=period/4 等权
    const rng = seededRng(42), vals = [];
    for (let i = 0; i < 4000; i++) vals.push(f.sample(rng() * 5.5, rng() * 5.5));
    const m = vals.reduce((a, b) => a + b) / vals.length;
    return { m, sd: Math.sqrt(vals.reduce((a, b) => a + (b - m) * (b - m), 0) / vals.length) };
  };
  const vc = varOf(true), vn = varOf(false);
  ok('contrast comp preserves variance', vc.sd > vn.sd * 1.1);
  ok('blend mean preserved', near(vc.m, 0.55, 0.03) && near(vn.m, 0.55, 0.03));
  const f0 = dual.sampleFoam(3, 3, { density: 0 });
  const f1 = dual.sampleFoam(3, 3, { density: 1.2 });
  ok('sampleFoam density gates alpha', f0.alpha === 0 && f1.alpha > 0.2 && f1.albedo > 0.4);
}

// ---- 色散解析真值 ----
{
  const om = 2 * Math.PI / 7.7;
  const deep = waveKinematics(om, 100), shallow = waveKinematics(om, 0.5);
  ok('dispersion deep k=omega^2/g', near(deep.k, om * om / 9.81, 0.001));
  ok('dispersion shallow k=omega/sqrt(gh)', near(shallow.k, om / Math.sqrt(9.81 * 0.5), 0.01));
  ok('dispersion residual', near(9.81 * deep.k * Math.tanh(deep.k * 100), om * om, 1e-9));
  ok('cg deep = c/2', near(deep.cg, deep.c / 2, 0.01));
  ok('cg shallow -> c', shallow.cg / shallow.c > 0.95);
  const sh = shoalingFactor(2 * Math.PI / 8, 10, 2, 30);
  ok('snell refraction angle', near(sh.theta2Deg, 14.2, 0.5));
  ok('green shoaling factor', near(sh.factor, 1.24, 0.03));
}

// ---- 缓坡场:均匀深平面波 ----
const band = (sea, z0, z1, x0, x1) => {
  let a = [], kx = [], kz = [];
  for (let z = z0; z <= z1; z += 4) for (let x = x0; x <= x1; x += 4) {
    const kv = sea.localWavevector(0, x, z);
    a.push(kv.amp); kx.push(kv.kx); kz.push(kv.kz);
  }
  const mean = v => v.reduce((p, q) => p + q) / v.length;
  return { amp: mean(a), ang: Math.atan2(mean(kx), mean(kz)) * 180 / Math.PI,
    kx: mean(kx), kz: mean(kz) };
};
const seaUniform = createSeaField({ nx: 64, nz: 64, dx: 2, depthFn: () => 8,
  components: [{ amp: 0.2, period: 6, dirDeg: 0 }], breaking: false });
{
  const st = seaUniform.stats();
  ok('sea uniform converged', st.components[0].converged && st.components[0].residual < 1e-7);
  let amps = [];
  for (let j = 16; j < 48; j++) for (let i = 16; i < 48; i++) amps.push(seaUniform.fields[0].amp[j * 64 + i]);
  const mean = amps.reduce((a, b) => a + b) / amps.length;
  const R = (Math.max(...amps) - Math.min(...amps)) / (Math.max(...amps) + Math.min(...amps));
  ok('sea uniform amp = incident', near(mean, 0.2, 0.01));
  ok('sea uniform boundary reflection small', R < 0.1);
  const kv = seaUniform.localWavevector(0, 64, 64);
  ok('sea uniform kz = dispersion k',
    near(kv.kz, waveKinematics(2 * Math.PI / 6, 8).k, 0.01) && Math.abs(kv.kx) < 0.01);
  const s0 = seaUniform.sample(64, 64, 0), sHalf = seaUniform.sample(64, 64, 3);
  ok('sea eta oscillates with period', near(s0.eta, -sHalf.eta, 0.02) && Math.abs(s0.eta) > 0.05);
  ok('sea orbital v in phase with eta', Math.sign(s0.v) === Math.sign(s0.eta) && Math.abs(s0.u) < Math.abs(s0.v) * 0.1);
  const wk = waveKinematics(2 * Math.PI / 6, 8);
  const fluxAnalytic = 0.5 * 1025 * 9.81 * wk.cg * 0.04;
  ok('sea energy flux analytic magnitude',
    near(seaUniform.energyFlux(64, 64).fz, fluxAnalytic, fluxAnalytic * 0.35));
}

// ---- 缓坡场:浅化+折射 vs Snell/Green ----
{
  const sea = createSeaField({ nx: 128, nz: 96, dx: 2,
    depthFn: (x, z) => { const s = Math.min(Math.max((z - 30) / 100, 0), 1);
      return 10 + (2 - 10) * (s * s * (3 - 2 * s)); },
    components: [{ amp: 0.1, period: 8, dirDeg: 30 }], breaking: false, spongeWidth: 20 });
  const deep = band(sea, 8, 20, 112, 144), shallow = band(sea, 150, 166, 112, 144);
  const analytic = shoalingFactor(2 * Math.PI / 8, 10, 2, 30);
  ok('refraction bends toward normal', shallow.ang < deep.ang - 10);
  ok('refraction angle = Snell', near(shallow.ang, analytic.theta2Deg, 3));
  ok('kx conserved (alongshore invariant)', near(shallow.kx, deep.kx, 0.008));
  ok('shoaling amp ratio = Green+refraction',
    near(shallow.amp / deep.amp, analytic.factor, 0.18));
}

// ---- 缓坡场:绕射(防波堤缺口) ----
{
  const wall = (x, z) => Math.abs(z - 80) < 3 && Math.abs(x - 96) > 12;
  const sea = createSeaField({ nx: 96, nz: 80, dx: 2, depthFn: () => 6,
    obstacleFn: wall, components: [{ amp: 0.2, period: 6, dirDeg: 0 }], breaking: false });
  const ctrl = createSeaField({ nx: 96, nz: 80, dx: 2, depthFn: () => 6,
    components: [{ amp: 0.2, period: 6, dirDeg: 0 }], breaking: false });
  const gap = sea.localWavevector(0, 96, 110).amp;
  const shadow = sea.localWavevector(0, 46, 110).amp;
  const shadowCtrl = ctrl.localWavevector(0, 46, 110).amp;
  ok('diffraction gap transmits', gap > 0.75 * 0.2);
  ok('diffraction shadow reduced but filled (not ray-zero)',
    shadow < 0.55 * shadowCtrl && shadow > 0.15 * shadowCtrl);
}

// ---- 缓坡场:破碎损耗 vs bypass ----
{
  const mk = breaking => createSeaField({ nx: 48, nz: 96, dx: 2,
    depthFn: (x, z) => { const s = Math.min(Math.max((z - 20) / 140, 0), 1);
      return 6 + (0.8 - 6) * (s * s * (3 - 2 * s)); },
    components: [{ amp: 0.35, period: 7, dirDeg: 0 }], breaking, spongeWidth: 16 });
  const on = mk(true), off = mk(false);
  const ampOn = band(on, 160, 176, 40, 56).amp, ampOff = band(off, 160, 176, 40, 56).amp;
  ok('breaking caps shallow amp (soft saturation)', ampOn < 0.55 * ampOff && ampOn < 0.32);
  ok('breaking alpha active in surf zone', on.stats().alphaBreakMax > 0.02
    && on.stats().breakFrac > 0.05 && off.stats().alphaBreakMax === 0);
  ok('breaking dissipates energy flux',
    on.energyFlux(48, 168).fz < 0.4 * off.energyFlux(48, 168).fz);
}

// ---- f16 证伪 ----
{
  const exp = f16AccumulationExperiment({});
  ok('f16 slow accumulation freezes', exp.f16RelErr > 0.9);
  ok('dithered rounding recovers expectation', exp.ditheredRelErr < 0.05);
  ok('f16 snapshot storage error small', Math.abs(quantizeF16(0.2) - 0.2) / 0.2 < 0.001);
  const mk = quantize => createSeaField({ nx: 48, nz: 48, dx: 2,
    depthFn: (x, z) => 8 - 4 * z / 96,
    components: [{ amp: 0.2, period: 6, dirDeg: 10 }], breaking: false, quantize });
  const f64 = mk('f64'), f16 = mk('f16');
  ok('f64 solver residual tiny', f64.stats().components[0].residual < 1e-7);
  ok('f16 iterate residual floor (falsified)',
    f16.stats().components[0].residual > 100 * f64.stats().components[0].residual
    && !f16.stats().components[0].converged);
}

// ---- 单向嵌套拼接 ----
{
  const driver = makeSeaDriver(seaUniform, { gain: 1, originX: 10, originZ: 20 });
  const a = driver(54, 44, 1.3), b = seaUniform.sample(64, 64, 1.3);
  ok('driver = sea sample same clock/gain',
    near(a.eta, b.eta, 1e-12) && near(a.v, b.v, 1e-12));
  const other = (x, z, t) => ({ eta: 0.15 * Math.cos(0.1 * z - t), u: 0, v: 0.1 });
  const blended = blendDrivers(driver, other, { z0: 40, z1: 52 });
  const hard = blendDrivers(driver, other, { z0: 46, z1: 46 });
  const maxJump = fn => {
    let mj = 0, prev = fn(54, 38, 0).eta;
    for (let z = 38.25; z <= 54; z += 0.25) {
      const e = fn(54, z, 0).eta; mj = Math.max(mj, Math.abs(e - prev)); prev = e;
    }
    return mj;
  };
  ok('blend splice continuous vs hard switch',
    maxJump(blended) < 0.35 * maxJump(hard) && maxJump(hard) > 0.05);
  // 复振幅插值跨相位回绕连续(插 amp/phase 会在此跳变)
  let mj = 0, prev = seaUniform.sample(64, 20, 0).eta;
  for (let z = 20.5; z <= 110; z += 0.5) {
    const e = seaUniform.sample(64, z, 0).eta;
    mj = Math.max(mj, Math.abs(e - prev)); prev = e;
  }
  ok('complex interpolation phase-wrap safe', mj < 0.03);
  const budget = nestingErrorBudget({ beachReflection: 0.05, relaxReflection: 0.04 });
  ok('nesting one-way error budget',
    near(budget.neglectedEnergyFrac, 0.0025, 1e-12)
    && budget.pinResidual < 0.01 && budget.oneWayOk && !budget.needFlather);
  ok('nesting flather criterion',
    nestingErrorBudget({ relaxReflection: 0.2 }).needFlather);
}

console.log(`swash-foam-sea: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
