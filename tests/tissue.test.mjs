// tissue-system 纯函数核单测: node tests/tissue.test.mjs
import { diffusionProfile, TISSUE_PRESETS, beerLambert, sigmaFromAttenuation,
  wrapDiffuse, terminatorBand, backlightTransmission, skinColorFromPigments,
  SKIN_ZONES, kajiyaKay, hairLobes, flowFieldAt, clumpAssignment, strandColorAt,
  auditFlowAlignment, thinFilmPeak, wavelengthToRGB, featherHalfWidths,
  barbAngleDeg, scaleLayout, auditScaleOverlap }
  from '../adapters/threejs/systems/tissue-system.js';
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

// 扩散剖面: 随 r 衰减、长尾、半径大者扩散远; RGB 半径 R>G>B(红光穿透最深)
ok('diffusion decays', diffusionProfile(0.5, 1) > diffusionProfile(2, 1));
ok('diffusion long tail', diffusionProfile(6, 1) > 0);
ok('diffusion wider radius spreads', diffusionProfile(3, 2.2) > diffusionProfile(3, 0.6));
for (const [k, p] of Object.entries(TISSUE_PRESETS))
  ok(`preset ${k} R>G>B`, p.radiusMm[0] > p.radiusMm[1] && p.radiusMm[1] > p.radiusMm[2]);
ok('ear thinner-transmits than palm radius',
  TISSUE_PRESETS.ear.radiusMm[0] > TISSUE_PRESETS.palm.radiusMm[0]);

// Beer-Lambert: 零厚全透、厚衰减、σ 反推自洽
ok('beer zero thickness', beerLambert(0, [1, 2, 3]).every(v => near(v, 1)));
ok('beer decays', beerLambert(2, [0.5, 0.5, 0.5])[0] < beerLambert(1, [0.5, 0.5, 0.5])[0]);
const sig = sigmaFromAttenuation([0.8, 0.4, 0.2], 2);
ok('sigma roundtrip', beerLambert(2, sig).every((v, i) => near(v, [0.8, 0.4, 0.2][i], 1e-9)));

// wrap: 0 退化兰伯特、界线外仍有光、能量归一(正对光=1)
ok('wrap0 = lambert', near(wrapDiffuse(0.5, 0), 0.5) && near(wrapDiffuse(-0.5, 0), 0));
ok('wrap lights past terminator', wrapDiffuse(-0.3, 0.5) > 0);
ok('wrap normalized at ndotl=1', near(wrapDiffuse(1, 0.5), 1));
// 界线带: 带心在 -wrap/2、亮侧与深背光侧衰减
ok('band peak near -wrap/2', terminatorBand(-0.25, 0.5) > terminatorBand(0.6, 0.5)
  && terminatorBand(-0.25, 0.5) > terminatorBand(-1, 0.5));
ok('band in [0,1]', [ -1, -0.25, 0, 1 ].every(x => {
  const v = terminatorBand(x, 0.5); return v >= 0 && v <= 1; }));
// 背光透射: 对准光源+薄=强, 厚/不对准=弱(耳透红、躯干不透)
ok('backlight thin strong', backlightTransmission(1, 0.1) > 0.6);
ok('backlight thick weak', backlightTransmission(1, 1) < 0.1);
ok('backlight misaligned weak', backlightTransmission(0.2, 0.1) < 0.05);
ok('backlight monotone in thickness',
  backlightTransmission(1, 0.2) > backlightTransmission(1, 0.6));

// 血色双参数: 黑色素↑ 变暗且 R>B(偏暖); 血红蛋白↑ 更红(R/G↑); 脱氧偏紫青(B/G↑)
const base = skinColorFromPigments({ melanin: 0.2, hemoglobin: 0.3 });
const dark = skinColorFromPigments({ melanin: 1.0, hemoglobin: 0.3 });
ok('melanin darkens', dark[0] < base[0] && dark[1] < base[1] && dark[2] < base[2]);
ok('melanin warm R>B', dark[0] > dark[2] && base[0] > base[2]);
const pale = skinColorFromPigments({ melanin: 0.3, hemoglobin: 0.05 });
const flushed = skinColorFromPigments({ melanin: 0.3, hemoglobin: 0.9 });
ok('hemoglobin reddens R/G', flushed[0] / flushed[1] > pale[0] / pale[1]);
const oxy = skinColorFromPigments({ hemoglobin: 0.7, oxygenation: 0.95 });
const deoxy = skinColorFromPigments({ hemoglobin: 0.7, oxygenation: 0.1 });
ok('deoxy less red R/G', deoxy[0] / deoxy[1] < oxy[0] / oxy[1]);
ok('pigment params independent',
  skinColorFromPigments({ melanin: 0.2, hemoglobin: 0.9 })[0]
  !== skinColorFromPigments({ melanin: 0.9, hemoglobin: 0.2 })[0]);
ok('skin color in [0,1]', [...base, ...dark, ...flushed].every(v => v >= 0 && v <= 1));
// 分区表: 耳薄、掌厚、T区油、面颊血供高(同参=塑料的负对照)
ok('zone ear thin palm thick', SKIN_ZONES.ear.thickness < 0.2 && SKIN_ZONES.palm.thickness > 0.8);
ok('zone forehead oily', SKIN_ZONES.forehead.roughness < SKIN_ZONES.palm.roughness);
ok('zone cheek blood > back', SKIN_ZONES.cheek.blood > SKIN_ZONES.back.blood);
ok('zone vein deoxygenated', SKIN_ZONES.vein.oxygenation < 0.4);

// 毛发高光: T⊥H 最亮、T∥H 熄灭、双带峰位错开(shift)
ok('kk peak T perp H', near(kajiyaKay(0, 90), 1));
ok('kk zero T parallel H', near(kajiyaKay(1, 90), 0));
ok('kk narrower with exponent', kajiyaKay(0.3, 90) < kajiyaKay(0.3, 20));
const lobes = hairLobes(0);
ok('hair dual lobes both present', lobes.primary > 0 && lobes.secondary > 0);
ok('hair primary narrower than secondary',
  hairLobes(0.25).primary < hairLobes(0.25).secondary);
// 毛流场: 切向(⊥法线)、单位长、基向主导、毛旋改变近心方向、确定性
const n = [0, 0, 1];
const f1 = flowFieldAt([0.5, 0, 0], n, { baseDir: [0, -1, 0], droop: 0 });
ok('flow tangent', near(f1[2], 0, 1e-9));
ok('flow unit', near(Math.hypot(...f1), 1, 1e-9));
ok('flow follows base', f1[1] < -0.99);
const fWhorl = flowFieldAt([0, 0.1, 0], n,
  { baseDir: [0, -1, 0], droop: 0, whorlCenter: [0, 0, 0], whorlStrength: 0.9, whorlRadius: 0.35 });
ok('whorl deflects near center', Math.abs(fWhorl[0]) > 0.3);
const fFar = flowFieldAt([3, 0, 0], n,
  { baseDir: [0, -1, 0], droop: 0, whorlCenter: [0, 0, 0], whorlStrength: 0.9, whorlRadius: 0.35 });
ok('whorl fades far', Math.abs(fFar[0]) < 0.05);
ok('flow base parallel normal fallback',
  near(Math.hypot(...flowFieldAt([0, 0, 0], [0, 1, 0], { baseDir: [0, -1, 0] })), 1, 1e-9));
// 成簇与色带
const cl = clumpAssignment(500, 40, 5);
ok('clump ids in range', cl.every(c => c.clump >= 0 && c.clump < 40));
ok('clump deterministic', JSON.stringify(clumpAssignment(10, 4, 5))
  === JSON.stringify(clumpAssignment(10, 4, 5)));
ok('strand color endpoints', near(strandColorAt([0, 0, 0], [1, 0.5, 0], 1)[1], 0.5)
  && near(strandColorAt([0.2, 0, 0], [1, 0, 0], 0)[0], 0.2));
// 方向审计: 同向 PASS、随机/反向 FAIL(钢丝刷判据)
ok('audit aligned pass', auditFlowAlignment([[0, -1, 0], [1, 0, 0]],
  [[0, -1, 0], [1, 0, 0]]).pass);
ok('audit reversed fail', !auditFlowAlignment([[0, 1, 0]], [[0, -1, 0]]).pass);
ok('audit empty fail', !auditFlowAlignment([], []).pass);

// 结构色: 视角变斜峰值蓝移、峰值在可见光或 null、波长色
const peakFace = thinFilmPeak(1.0, 210), peakSlant = thinFilmPeak(0.75, 210);
ok('thin film peak visible', peakFace >= 380 && peakFace <= 780);
ok('thin film blue shift', peakSlant < peakFace);
ok('thin film locked order blue shift', thinFilmPeak(0.8, 320, 1.45, 2) < thinFilmPeak(1, 320, 1.45, 2));
ok('thin film extreme may null or visible',
  thinFilmPeak(0.05, 120) === null || thinFilmPeak(0.05, 120) >= 380);
ok('wavelength red', wavelengthToRGB(650)[0] > wavelengthToRGB(650)[2]);
ok('wavelength blue', wavelengthToRGB(460)[2] > wavelengthToRGB(460)[0]);
ok('wavelength out of range black', wavelengthToRGB(300).every(v => v === 0));
// 羽片: 外侧窄于内侧(飞羽)、中段最宽、根部绒毛段窄、羽枝角根陡尖浅
const mid = featherHalfWidths(0.5, 0.3, { asym: 0.55 });
ok('feather outer narrower', mid.outer < mid.inner && near(mid.outer / mid.inner, 0.55, 1e-9));
ok('feather mid widest', featherHalfWidths(0.5, 0.3).inner
  > featherHalfWidths(0.05, 0.3).inner);
ok('feather body symmetric-ish',
  featherHalfWidths(0.5, 0.3, { asym: 0.95 }).outer
  > featherHalfWidths(0.5, 0.3, { asym: 0.55 }).outer);
ok('barb angle root steeper', barbAngleDeg(0) > barbAngleDeg(1));

// 鳞片叠瓦: 计数、后行压前行 z 序、大小梯度、重叠率审计、半错位
const layout = scaleLayout({ rows: 11, cols: 15, width: 2.2, length: 1.7 });
ok('scale count', layout.length === 11 * 15);
const audit = auditScaleOverlap(layout, { length: 1.7, rows: 11 });
ok('scale overlap audit pass', audit.pass && audit.zOrdered);
ok('scale size gradient tail bigger',
  layout.filter(f => f.row === 10)[0].size > layout.filter(f => f.row === 0)[0].size);
ok('scale stagger rows offset',
  layout.find(f => f.row === 1 && f.col === 0).x
  !== layout.find(f => f.row === 0 && f.col === 0).x);
ok('scale deterministic', JSON.stringify(scaleLayout({ seed: 9 }))
  === JSON.stringify(scaleLayout({ seed: 9 })));
ok('scale audit empty fail', !auditScaleOverlap([]).pass);

console.log(`tissue.test: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
