// systems/morphology 纯函数核单测: node tests/morphology.test.mjs
// 规格 spec/structure-generation.md:层级/五关系/非均匀剂量/删结构。
import { buildMorphology, morphologyAudit, morphologyStart,
  uniformBaseline, sampleWeights, cvOf, spinePoint } from
  '../adapters/threejs/systems/morphology.js';
import { rng } from '../adapters/threejs/forms/kit.js';
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };

// 花 morphology(跨题验证同构):primary 花托+花瓣轮,
// secondary 萼片/雄蕊簇,tertiary 瓣缘褶/花药
const flowerGroups = [
  { id: 'receptacle', level: 'primary', count: 1, length: 0.18, width: 0.22,
    thickness: 0.16, tilt: 1.2, curl: 0.05, color: [0.45, 0.55, 0.25] },
  { id: 'petals', level: 'primary', parent: 'receptacle', count: 8,
    attachT: 0.95, tilt: 0.18, length: 0.85, width: 0.38, thickness: 0.03,
    curl: 1.15, tangentBlend: 0.85, variationScale: 0.8, color: [0.92, 0.45, 0.6] },
  { id: 'sepals', level: 'secondary', parent: 'receptacle', count: 6,
    attachT: 0.55, tilt: -0.1, length: 0.5, width: 0.16, thickness: 0.025,
    curl: 0.55, tangentBlend: 0.8, color: [0.3, 0.55, 0.28] },
  { id: 'stamens', level: 'secondary', parent: 'receptacle', count: 15,
    attachT: 1, tilt: 1.15, length: 0.44, width: 0.035, thickness: 0.012,
    curl: -0.25, tangentBlend: 0.7, color: [0.95, 0.8, 0.3] },
  { id: 'petalFolds', level: 'tertiary', parent: 'petals', perParent: 3,
    layout: 'along', attachT: [0.3, 0.92], sideOffset: 0.55, tilt: 0.0,
    length: 0.2, width: 0.07, thickness: 0.012, curl: 1.1,
    tangentBlend: 0.35, color: [0.95, 0.56, 0.67] },
  { id: 'anthers', level: 'tertiary', parent: 'stamens', perParent: 1,
    attachT: 1, tilt: 1.1, length: 0.09, width: 0.05, thickness: 0.01,
    curl: 0.2, tangentBlend: 0.6, color: [0.9, 0.55, 0.15] },
];
const start = morphologyStart({ span: 1.7 });
const plan = buildMorphology({ seed: 7, groups: flowerGroups, ...start });
const audit = morphologyAudit(plan);

// 层级计数与删结构账
ok('primary count', audit.counts.primary === 9);
ok('secondary count', audit.counts.secondary === 21);
ok('tertiary pruned some', audit.prunedCount > 0
  && audit.counts.tertiary === 39 - audit.prunedCount);
ok('prune only tertiary', plan.pruned.every(id =>
  id.startsWith('petalFolds') || id.startsWith('anthers')));
ok('prune dose near fraction', Math.abs(audit.prunedCount / 39 - 0.18) < 0.03);

// 五类 relationships 可测定义
ok('attachment exact', audit.attachmentErrorMax < 1e-9);
ok('thickness continuity', audit.thicknessRatioMax <= 0.9 + 1e-9
  && audit.thicknessRatioMax > 0);
ok('curvature continuity bounded', audit.tangentAngleMaxDeg <= 60);
ok('separation no violations', audit.separationViolations === 0);
ok('shared flow residual zero', audit.flowPhaseResidualMax < 1e-9);

// 非均匀剂量达成(目标 spacing .32/width .28,小样本放宽带)
ok('petal spacing CV in band', audit.groups.petals.spacingCV > 0.12
  && audit.groups.petals.spacingCV < 0.6);
ok('petal width CV in band', audit.groups.petals.widthCV > 0.08
  && audit.groups.petals.widthCV < 0.55);
ok('stamen spacing CV nonzero', audit.groups.stamens.spacingCV > 0.1);
ok('curvature CV nonzero', audit.groups.petals.curvatureCV > 0.1);

// 同种子确定性 + 换种子形态变
const plan2 = buildMorphology({ seed: 7, groups: flowerGroups, ...start });
ok('deterministic same seed',
  JSON.stringify(plan.nodes.map(n => n.spine[7])) ===
  JSON.stringify(plan2.nodes.map(n => n.spine[7]))
  && JSON.stringify(plan.pruned) === JSON.stringify(plan2.pruned));
const plan3 = buildMorphology({ seed: 8, groups: flowerGroups, ...start });
ok('seed changes form',
  JSON.stringify(plan.nodes[3].spine[7]) !== JSON.stringify(plan3.nodes[3].spine[7]));

// 规则解析基元版(bypass/before):CV 全零、不删、无流场
const base = buildMorphology(uniformBaseline(
  { seed: 7, groups: flowerGroups, ...start }));
const baseAudit = morphologyAudit(base);
ok('baseline spacing CV zero', baseAudit.groups.petals.spacingCV < 1e-9
  && baseAudit.groups.stamens.spacingCV < 1e-9);
ok('baseline width/length/curvature CV zero',
  baseAudit.groups.petals.widthCV < 1e-9
  && baseAudit.groups.petals.lengthCV < 1e-9
  && baseAudit.groups.petals.curvatureCV < 1e-9);
ok('baseline no prune', baseAudit.prunedCount === 0
  && baseAudit.counts.tertiary === 39);
ok('baseline flow null', baseAudit.flowPhaseResidualMax === null);

// 采样核:CV 目标达成(大样本)/零剂量退化/均值归一
const w = sampleWeights(400, 0.35, rng(3));
ok('sampleWeights CV near target', Math.abs(cvOf(w) - 0.35) < 0.05);
ok('sampleWeights mean 1', Math.abs(w.reduce((a, b) => a + b, 0) / 400 - 1) < 1e-9);
ok('sampleWeights cv0 uniform',
  sampleWeights(9, 0, rng(3)).every(x => x === 1));

// 删结构 random 模式确定性 + 后代随删(删 secondary 带 tertiary)
const randPrune = buildMorphology({ seed: 5, groups: flowerGroups, ...start,
  prune: { fraction: 0.3, level: 'secondary', mode: 'random' } });
const randPrune2 = buildMorphology({ seed: 5, groups: flowerGroups, ...start,
  prune: { fraction: 0.3, level: 'secondary', mode: 'random' } });
ok('random prune deterministic',
  JSON.stringify(randPrune.pruned) === JSON.stringify(randPrune2.pruned));
const survivorIds = new Set(randPrune.nodes.map(n => n.id));
ok('descendants pruned with parent', randPrune.nodes.every(n =>
  !n.parentId || survivorIds.has(n.parentId)));

// 附着点在父骨架上(独立复算,不只信节点自报)
const byId = new Map(plan.nodes.map(n => [n.id, n]));
ok('anchor on parent spine recomputed', plan.nodes
  .filter(n => n.parentId && byId.has(n.parentId)).every(n => {
    const p = spinePoint(byId.get(n.parentId), n.attachT);
    return Math.hypot(p[0] - n.anchor[0], p[1] - n.anchor[1],
      p[2] - n.anchor[2]) < 1e-9;
  }));

// 父组未先行构建应报错,不静默生成孤儿
let threw = false;
try {
  buildMorphology({ groups: [{ id: 'x', level: 'tertiary', parent: 'nope' }] });
} catch { threw = true; }
ok('missing parent throws', threw);

// 修改投影骨架后重新测根部，旧 attachError 未变也须报偏差。
const shifted = structuredClone(plan);
shifted.budget = { tertiary: audit.counts.tertiary - 1 };
shifted.nodes.find(n => n.level === 'tertiary').spine[0][0] += 0.25;
const shiftedAudit = morphologyAudit(shifted);
ok('current spine drift', Math.abs(shiftedAudit.attachmentErrorMax - 0.25) < 1e-9);
ok('budget after pruning', shiftedAudit.overBudget.tertiary === 1);

console.log(`morphology: ${pass} pass, ${fail} fail`);
console.log('audit', JSON.stringify({
  counts: audit.counts, pruned: audit.prunedCount,
  petalSpacingCV: +audit.groups.petals.spacingCV.toFixed(3),
  petalWidthCV: +audit.groups.petals.widthCV.toFixed(3),
  tangentMax: +audit.tangentAngleMaxDeg.toFixed(1),
  thicknessMax: +audit.thicknessRatioMax.toFixed(3),
  sepViolations: audit.separationViolations }));
process.exit(fail ? 1 : 0);
