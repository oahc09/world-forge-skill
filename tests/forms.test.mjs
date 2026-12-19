// forms/tent+rock+grass-clump 纯函数核单测: node tests/forms.test.mjs
import { tentPlan, roofPoint, doorContains, guyPoints, seamStations }
  from '../adapters/threejs/forms/tent.js';
import { fbm3, valueNoise3, strataBand, strataOffset, rockDisplacement,
  talusProfile, rockPlan } from '../adapters/threejs/forms/rock.js';
import { clumpPlan, bladePlan, bladePoint, bladeColor, bladeWidthProfile,
  clumpPlacements } from '../adapters/threejs/forms/grass-clump.js';
import { displace } from '../adapters/threejs/forms/kit.js';
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

// ---- tent ----
const tp = tentPlan({});
ok('tent plan defaults', tp.width > 0 && tp.doorW < tp.width && tp.doorH < tp.height);
ok('tent plan clamps', tentPlan({ width: 99, height: .1, sag: 9 }).width === 4
  && tentPlan({ sag: 9 }).sag === .14);
const eave = roofPoint(tp, 1, .5, 0), ridgeMid = roofPoint(tp, 1, .5, 1);
const ridgeEnd = roofPoint(tp, 1, 0, 1), ridgeEnd2 = roofPoint(tp, -1, 1, 1);
ok('roof eave at ground edge', near(eave[0], tp.width / 2) && near(eave[1], tp.eaveY));
ok('roof ridge ends at full height', near(ridgeEnd[1], tp.height)
  && near(ridgeEnd2[1], tp.height) && near(ridgeEnd[0], 0));
ok('ridge sags mid-span', ridgeMid[1] < tp.height - tp.ridgeSag * .99);
const flat = tentPlan({ sag: 0 });
ok('panel belly sags vs flat', roofPoint(tp, 1, .5, .5)[1]
  < roofPoint(flat, 1, .5, .5)[1]);
ok('roof symmetric sides', near(roofPoint(tp, 1, .3, .6)[0],
  -roofPoint(tp, -1, .3, .6)[0]) && near(roofPoint(tp, 1, .3, .6)[1],
  roofPoint(tp, -1, .3, .6)[1]));
ok('door contains center low', doorContains(tp, 0, .3));
ok('door excludes outside width', !doorContains(tp, tp.doorW, .3));
ok('door excludes above apex', !doorContains(tp, 0, tp.doorH + .1));
ok('door pointed top narrows', !doorContains(tp, tp.doorW * .45, tp.doorH * .97)
  && doorContains(tp, 0, tp.doorH * .97));
const guy = guyPoints([0, 2, 0], [3, 0, 0], .06, 6);
ok('guy endpoints exact', near(guy[0][1], 2) && near(guy[6][0], 3)
  && near(guy[6][1], 0));
ok('guy sags below chord', guy[3][1] < 1 - .05);
const seams = seamStations(tp);
ok('seams inside span sorted', seams.length >= 2
  && seams.every((s, i) => s > 0 && s < 1 && (i === 0 || s > seams[i - 1])));

// ---- rock ----
ok('noise deterministic', valueNoise3(1.3, 2.7, .4, 5)
  === valueNoise3(1.3, 2.7, .4, 5));
ok('noise range', [0, 1, 2, 3, 4].every(i => {
  const v = valueNoise3(i * 1.7, i * .3, i * 2.9, i + 1);
  return v >= 0 && v < 1; }));
ok('noise continuous', Math.abs(valueNoise3(1, 1, 1, 3)
  - valueNoise3(1.001, 1, 1, 3)) < .01);
ok('fbm range', [0, 1, 2, 3].every(i => Math.abs(
  fbm3(i * 2.3, i * 1.1, i * .7, { seed: i + 2 })) <= 1));
ok('fbm seed decorrelates', fbm3(1, 2, 3, { seed: 1 })
  !== fbm3(1, 2, 3, { seed: 2 }));
const b0 = strataBand(.1, { layerThickness: .55 });
const b1 = strataBand(.1 + .55, { layerThickness: .55 });
ok('strata band increments by thickness', b1.index === b0.index + 1
  && near(b1.frac, b0.frac));
ok('strata hard in range', b0.hard >= 0 && b0.hard < 1);
ok('strata offset bounded', Math.abs(strataOffset(1.23,
  { layerThickness: .55, strataAmp: .09 })) <= .09 + 1e-9);
ok('strata offset zero at band edge', near(strataOffset(.55,
  { layerThickness: .55, strataAmp: .09 }), 0, 1e-9));
const rp = rockPlan({ variant: 'cliff', height: 7 });
ok('rock plan variant/derived', rp.variant === 'cliff' && rp.width > rp.height);
ok('rock plan bad variant falls back', rockPlan({ variant: 'x' }).variant === 'boulder');
const dirs = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [.57, .57, .57]];
ok('displacement bounded', dirs.every(d => {
  const v = rockDisplacement(d, rp); return v >= .58 && v <= 1.52; }));
ok('displacement deterministic', rockDisplacement(dirs[3], rp)
  === rockDisplacement(dirs[3], rp));
ok('displacement varies by direction',
  rockDisplacement(dirs[0], rp) !== rockDisplacement(dirs[1], rp));
// ---- hash3 分布锁(2026-12-17):有符号 >> 做 n^(n>>16) 清最高位,
// 输出恒 <0.5、均值 0.25(kit 位移恒向内、rock fbm 恒偏负、
// strata hard 永达不到 pale 带 >0.72)。修复后同种子形态会变。
{
  // rock:整数格点 valueNoise3 = hash3 本体
  let sum = 0, gt = 0, mn = 1, mx = 0, N = 0;
  for (let x = -6; x < 6; x++) for (let y = -6; y < 6; y++)
    for (let z = -6; z < 6; z++) {
      const v = valueNoise3(x, y, z, 7);
      sum += v; gt += v > .5; mn = Math.min(mn, v); mx = Math.max(mx, v); N++;
    }
  ok('rock hash mean ~0.5', Math.abs(sum / N - .5) < .04);
  ok('rock hash range [0,1)', mn >= 0 && mx < 1 && mx > .9);
  ok('rock hash upper half populated', gt / N > .42 && gt / N < .58);
  ok('rock hash deterministic', valueNoise3(3, -2, 5, 7)
    === valueNoise3(3, -2, 5, 7));
  let fsum = 0;
  for (let i = 0; i < 400; i++) fsum += fbm3(i * .37, i * .53, i * .91, { seed: 3 });
  ok('fbm mean ~0 (not biased negative)', Math.abs(fsum / 400) < .1);
  const hards = [];
  for (let i = 0; i < 200; i++)
    hards.push(strataBand(i * .55 + .1, { layerThickness: .55, seed: 1 }).hard);
  ok('strata hard mean ~0.5', Math.abs(
    hards.reduce((a, b) => a + b, 0) / hards.length - .5) < .06);
  ok('strata hard both band tails reachable',
    hards.some(h => h > .72) && hards.some(h => h < .34));
  // kit:displace 沿法线位移 d=(hash-.5)*2*amp,amp=1 时 d∈[-1,1)
  const fakeGeo = pts => {
    const arr = pts.flat();
    return { attributes: {
      position: { count: pts.length,
        getX: i => arr[i * 3], getY: i => arr[i * 3 + 1],
        getZ: i => arr[i * 3 + 2],
        setXYZ: (i, x, y, z) => { arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z; } },
      normal: { getX: () => 1, getY: () => 0, getZ: () => 0 } },
      computeVertexNormals() {}, _arr: arr };
  };
  const pts = [];
  for (let i = 0; i < 1024; i++)
    pts.push([(i % 32) * .37, ((i / 32) | 0) * .53, (i % 7) * .91]);
  const run = () => {
    const g = fakeGeo(pts.map(p => [...p]));
    displace(null, g, 1, 1.3, 3);
    return pts.map((p, i) => g._arr[i * 3] - p[0]);
  };
  const d = run(), d2 = run();
  ok('kit displace mean ~0 (not always inward)',
    Math.abs(d.reduce((a, b) => a + b, 0) / d.length) < .08);
  ok('kit displace range [-amp,amp) both signs',
    Math.min(...d) >= -1 && Math.max(...d) < 1 && Math.max(...d) > .5
    && Math.min(...d) < -.5);
  ok('kit displace deterministic',
    d.every((v, i) => v === d2[i]));
}
ok('talus profile endpoints', near(talusProfile(0), 1) && near(talusProfile(1), 0));
ok('talus profile monotone concave', talusProfile(.25) > talusProfile(.5)
  && talusProfile(.5) > talusProfile(.75)
  && (talusProfile(0) - talusProfile(.25)) > (talusProfile(.75) - talusProfile(1)));

// ---- grass-clump ----
const cp = clumpPlan({});
const blades = bladePlan(cp);
ok('blade count', blades.length === cp.blades);
ok('blade plan deterministic', JSON.stringify(bladePlan(cp))
  === JSON.stringify(blades));
ok('blade plan seed differs', JSON.stringify(bladePlan(clumpPlan({ seed: 2 })))
  !== JSON.stringify(blades));
ok('blade ranges', blades.every(b => b.height > 0 && b.width > 0
  && b.r <= cp.radius && b.phase >= 0 && b.phase < 1));
ok('width profile endpoints', near(bladeWidthProfile(0), 1)
  && near(bladeWidthProfile(1), 0));
const bl = blades[0];
const baseP = bladePoint(bl, 0, 0), tipP = bladePoint(bl, 1, 0);
ok('blade base at ground ring', near(baseP[1], 0)
  && near(Math.hypot(baseP[0], baseP[2]), bl.r, 1e-9));
ok('blade tip rises then leans out', tipP[1] > bl.height * .5
  && Math.hypot(tipP[0] - baseP[0], tipP[2] - baseP[2]) > .01);
const tipL = bladePoint(bl, 1, -1), tipR = bladePoint(bl, 1, 1);
ok('blade tip converges', Math.hypot(tipL[0] - tipR[0],
  tipL[1] - tipR[1], tipL[2] - tipR[2]) < 1e-9);
const midL = bladePoint(bl, .3, -1), midC = bladePoint(bl, .3, 0);
ok('blade has width mid-span', Math.hypot(midL[0] - midC[0],
  midL[2] - midC[2]) > .001);
const straight = { ...bl, lean: 0 }, bent = { ...bl, lean: 1.1 };
ok('lean lowers and displaces tip', bladePoint(bent, 1, 0)[1]
  < bladePoint(straight, 1, 0)[1]);
const rootC = bladeColor(cp, bl, 0), tipC = bladeColor(cp, bl, 1);
ok('root darker than tip', rootC[1] < tipC[1]);
const dryPlan = clumpPlan({ dry: 1 }), greenPlan = clumpPlan({ dry: 0 });
ok('dry tip more straw', bladeColor(dryPlan, bl, 1)[0]
  > bladeColor(greenPlan, bl, 1)[0]);
const places = clumpPlacements({ seed: 3, count: 40, radius: 6 });
ok('placements within radius', places.length > 20
  && places.every(p => Math.hypot(p.x, p.z) <= 6));
ok('placements deterministic', JSON.stringify(places)
  === JSON.stringify(clumpPlacements({ seed: 3, count: 40, radius: 6 })));
console.log(`forms.test: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
