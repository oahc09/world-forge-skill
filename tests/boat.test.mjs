// forms/boat 纯函数核单测: node tests/boat.test.mjs
import { boatPlan, halfBeamRatio, sheerRatio, keelRatio, boatAudit }
  from '../adapters/threejs/forms/boat.js';
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };
const plan = boatPlan({});
ok('defaults sane', plan.length > 4 && plan.beam < plan.length && plan.depth > 0);
ok('clamps', boatPlan({ length: 99 }).length === 30 && boatPlan({ length: 0 }).length === 2);
ok('bow tapers to point', halfBeamRatio(1) <= .05);
ok('stern stays wide flat', halfBeamRatio(0) >= .75);
ok('midship widest', halfBeamRatio(.45) >= .98
  && halfBeamRatio(.45) > halfBeamRatio(.9));
ok('sheer rises at bow', sheerRatio(1) > sheerRatio(.45) + .25);
ok('sheer rises slightly at stern', sheerRatio(0) > sheerRatio(.45));
ok('keel rises to stem', keelRatio(1) > keelRatio(.45) + .8);
ok('audit ratios', (() => { const a = boatAudit(plan);
  return a.bowWidthRatio <= .05 && a.sternWidthRatio >= .75
    && a.sheerRise > .25 && a.keelRise > .8; })());
ok('deterministic', JSON.stringify(boatAudit(boatPlan({ seed: 3 })))
  === JSON.stringify(boatAudit(boatPlan({ seed: 3 }))));
// 水线/涂装分带/轮廓(2026-12-17 lake-harbor 残差)
import { hullBandMultiplier, waterlineOutline } from '../adapters/threejs/forms/boat.js';
{
  const lum = c => c[0] * .3 + c[1] * .59 + c[2] * .11;
  ok('bottom darker than topside', lum(hullBandMultiplier(-.6)) < lum(hullBandMultiplier(.45)) * .5);
  ok('boot-top brighter than topside', lum(hullBandMultiplier(0)) > lum(hullBandMultiplier(.45)) * 1.25);
  ok('sheer band dark', lum(hullBandMultiplier(.95)) < lum(hullBandMultiplier(.15)) * .35);
  ok('strake shading varies', Math.abs(lum(hullBandMultiplier(.45, .5, .2)) - lum(hullBandMultiplier(.45, .5, .45))) > .02);
  const ol = waterlineOutline(plan, 28);
  ok('outline closed-ish bow narrow', ol.length === 58
    && Math.abs(ol[28][1]) < Math.abs(ol[14][1]) * .2
    && Math.abs(ol[0][1]) > Math.abs(ol[28][1]) * 4);
  const a = boatAudit(plan);
  ok('waterline audit', a.freeboardRatio > .8 && a.draftRatio > .9
    && a.bootTopBand[0] < 0 && a.bootTopBand[1] > 0);
}
// 绝对色分带+倒影尾迹(2026-12-17 estuary-ferry 残差)
import { hullBandColor, hullBandAudit, wakeAudit } from '../adapters/threejs/forms/boat.js';
{
  const a = hullBandAudit({ topside: 0xd84818 });
  ok('absolute boot bright', a.bootLum > .75);
  ok('absolute bands distinct', a.bootTopsideDist > .35 && a.antifoulTopsideDist > .12);
  ok('absolute edge sharp', a.edgeSharpness > .55);
  const lum = c => c[0]*.2126+c[1]*.7152+c[2]*.0722;
  ok('absolute antifoul dark red', lum(hullBandColor(-.5)) < .08
    && hullBandColor(-.5)[0] > hullBandColor(-.5)[2] * 2);
  const w = wakeAudit({ length: 6, beam: 2 });
  ok('kelvin angle', Math.abs(w.halfAngleDeg - 19.47) < .01
    && w.wakeLengthRatio > 1.8 && w.armSpreadAtEnd > 1.5);
}
console.log(`boat tests+abs/wake total ${pass} pass ${fail} fail`);
process.exit(fail ? 1 : 0);
