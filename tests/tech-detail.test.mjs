// tech-detail-system 纯函数核单测(零依赖 node): 密度预算/布线审计/
// 封装引脚/鳍片效率/线缆弯曲/面板对齐/光栅渲染像素统计
import assert from 'node:assert';
import { pxPerMeter, featurePx, minFeatureM, texSizeFor, densityPlan, densityAudit,
  chipPins, pcbLayout, auditTraces, finEfficiency, heatsinkLayout,
  cableCurve, minBendRadius, cableAudit, panelLayout, auditPanel,
  pcbDrawCmds, panelDrawCmds, rasterizeCmds }
  from '../adapters/threejs/systems/tech-detail-system.js';

let n = 0; const ok = (c, m) => { assert(c, m); n++; };
// 密度预算: 距离翻倍像素减半; 真实0.15mm线在0.6m外<1px(夸张规则依据)
ok(Math.abs(pxPerMeter({ dist: 0.6 }) / pxPerMeter({ dist: 1.2 }) - 2) < 0.01, 'ppm inverse dist');
ok(featurePx(0.00015, { dist: 0.6 }) < 1, 'real trace subpixel at 0.6m');
ok(minFeatureM({ dist: 0.6 }) > 0.001 && minFeatureM({ dist: 0.6 }) < 0.0014, 'min feature ~1.2mm');
ok(texSizeFor(0.24, { dist: 0.55 }) === 1024 && texSizeFor(0.24, { dist: 4 }) === 128, 'tex size by dist');
const plan = densityPlan({ dist: 0.55, surfaceW: 0.24 });
ok(plan.exaggeration > 3 && plan.traceM * plan.pxPerMeter >= 2.1, 'trace exaggerated to >=2.2px declared');
ok(densityPlan({ dist: 0.18 }).tier === 'hero' && densityPlan({ dist: 3 }).tier === 'far', 'tier by dist');
// 密度审计: 全过 PASS, 缺指标 PARTIAL 不缩分母, 超密 FAIL
ok(densityAudit({ microCoverage: 0.25, innerOuterRatio: 2.2, featurePxMin: 2.4, texelRatio: 1.4, drawCalls: 24 }).verdict === 'PASS', 'audit pass');
ok(densityAudit({ microCoverage: 0.25 }).verdict === 'PARTIAL', 'audit missing partial');
ok(densityAudit({ microCoverage: 0.6, innerOuterRatio: 2, featurePxMin: 3, texelRatio: 1, drawCalls: 10 }).verdict === 'FAIL', 'audit noisy fail');
// 封装引脚: 节距恒定边长决定脚数; BGA 无可见引脚
ok(chipPins('qfp', 0.02, 0.02, 0.0011).length >= 64, 'qfp pin count');
ok(chipPins('soic', 0.016, 0.006, 0.0016).length === 20, 'soic pin count');
ok(chipPins('bga', 0.034, 0.034).length === 0, 'bga hidden pins');
ok(chipPins('qfp', 0.04, 0.04, 0.0011).length > chipPins('qfp', 0.02, 0.02, 0.0011).length * 1.8, 'pins scale with size');
// PCB 布局+布线审计: 角度纪律/keepout/连通/覆盖率/线宽分级(spec §11.2)
const L = pcbLayout({ traceM: plan.traceM });
const A = auditTraces(L);
ok(A.traces > 90 && A.totalLenM > 6, 'trace count/length');
ok(A.angleBad === 0, 'all segments 0/45/90');
ok(A.keepoutCross === 0, 'no keepout crossing');
ok(A.anchoredRatio > 0.95, 'ends anchored to pads/vias');
ok(A.microCoverage >= 0.15 && A.microCoverage <= 0.35, 'micro coverage in quota ' + A.microCoverage);
ok(A.widths.length >= 3 && A.widths[A.widths.length - 1] > A.widths[0] * 2.5, 'width grades');
ok(L.vias.length > 60 && L.pads.length > 350 && L.passives.length > 60, 'via/pad/passive density');
ok(L.silk.length >= L.chips.length + L.caps.length, 'silk labels per device');
// 确定性: 同 seed 同布局
ok(auditTraces(pcbLayout({ traceM: plan.traceM })).totalLenM === A.totalLenM, 'seed deterministic');
// 鳍片: 效率随鳍高递减; 节距/高厚比审计
ok(finEfficiency({ height: 0.01 }) > finEfficiency({ height: 0.04 }), 'fin eta drops with height');
ok(finEfficiency({ height: 0.02 }) > 0.9, 'fin eta sane');
const hs = heatsinkLayout({});
ok(hs.gapOk && hs.aspectOk && hs.fins.length >= 14 && hs.areaGain > 5, 'heatsink layout');
ok(!heatsinkLayout({ pitch: 0.002, forced: false }).gapOk, 'natural convection gap floor');
ok(!heatsinkLayout({ finH: 0.04, finThick: 0.001 }).aspectOk, 'aspect cap');
// 线缆: 垂度量级; 弯曲半径审计(缓弯过/折角不过)
const c = cableCurve({ from: [0, 0.1, 0], to: [0.3, 0.1, 0], sagRatio: 0.07 });
ok(Math.abs(c.sag - 0.021) < 0.001 && c.pts[20][1] < 0.085, 'catenary sag');
ok(cableAudit({ pts: c.pts, diameter: 0.005, k: 6 }).pass, 'gentle bend pass');
ok(!cableAudit({ pts: [[0, 0, 0], [0.048, 0, 0], [0.05, 0, 0], [0.05, 0.002, 0], [0.05, 0.05, 0]], diameter: 0.005, k: 6 }).pass, 'kink fail');
ok(minBendRadius([[0, 0, 0], [1, 0, 0], [2, 0, 0]]) === Infinity, 'straight infinite R');
// 面板: 标签对齐控件中心线; 字高层级>=3档
const P = auditPanel(panelLayout({}));
ok(P.labelsAligned && P.tierCount >= 3 && P.labelCount >= 14, 'panel alignment/tiers');
// 光栅渲染: 贴图真有走线/金焊盘/丝印像素(非空图), 面板真有刻字像素
const cmds = pcbDrawCmds(L, 512), H = Math.round(512 * L.h / L.w);
const buf = rasterizeCmds(cmds, 512, H);
let tracePx = 0, goldPx = 0, silkPx = 0;
for (let i = 0; i < buf.length; i += 4) { const r = buf[i], g = buf[i + 1], b = buf[i + 2];
  if (g > 120 && r < 80) tracePx++; if (r > 170 && g > 130 && b < 120) goldPx++;
  if (r > 200 && g > 200 && b > 200) silkPx++; }
ok(tracePx > 8000 && goldPx > 2000 && silkPx > 500, `pcb raster trace/gold/silk ${tracePx}/${goldPx}/${silkPx}`);
const pbuf = rasterizeCmds(panelDrawCmds(panelLayout({}), 512), 512, Math.round(512 * 0.15 / 0.34));
let inkPx = 0;
for (let i = 0; i < pbuf.length; i += 4) if (pbuf[i] > 180 && pbuf[i + 1] > 180) inkPx++;
ok(inkPx > 800, 'panel engraving ink px ' + inkPx);
console.log(`tech-detail.test PASS ${n}/${n} (traces=${A.traces} len=${A.totalLenM}m coverage=${A.microCoverage} anchored=${A.anchoredRatio})`);
