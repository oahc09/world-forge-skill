// forms/tree 纯函数核单测: node tests/tree.test.mjs
import { treeRecipe, crownProfile, branchPlan, leafPlan, canopyAO,
  lodPlan, auditTree, samplePath } from '../adapters/threejs/forms/tree.js';
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

// recipe 归一化与 habit 变换
const base = treeRecipe({});
ok('recipe defaults sane', base.height > 0 && base.branches >= 3 && base.crown === 'round');
ok('recipe clamps', treeRecipe({ height: 999 }).height === 40
  && treeRecipe({ density: -3 }).density === 0
  && treeRecipe({ crown: 'bogus' }).crown === 'round');
ok('recipe NaN fallback', Number.isFinite(treeRecipe({ height: NaN }).height));
const sap = treeRecipe({ habit: 'sapling' }), old = treeRecipe({ habit: 'old' });
ok('sapling smaller+thinner', sap.height < base.height && sap.trunkRadius < base.trunkRadius);
ok('old thicker+sparser', old.trunkRadius > base.trunkRadius && old.density < base.density);

// 冠形剖面:伞形下宽、卵形中段最宽、圆冠顶收
ok('umbrella wide base', crownProfile(0, 'umbrella') > crownProfile(1, 'umbrella'));
ok('oval mid widest', crownProfile(0.45, 'oval') > crownProfile(0, 'oval')
  && crownProfile(0.45, 'oval') > crownProfile(1, 'oval'));
ok('round top narrows', crownProfile(1, 'round') < 0.2);
ok('profile bounded', [0, .25, .5, .75, 1].every((u) =>
  ['round', 'oval', 'umbrella', 'weeping'].every((c) => {
    const v = crownProfile(u, c); return v >= 0 && v <= 1.25;
  })));

// 骨架确定性 + 独立流:增枝不移动旧枝(生长稳定性)
const p1 = branchPlan({ seed: 11, branches: 12 });
const p2 = branchPlan({ seed: 11, branches: 12 });
ok('plan deterministic', JSON.stringify(p1.scaffolds[3].main)
  === JSON.stringify(p2.scaffolds[3].main));
const p3 = branchPlan({ seed: 11, branches: 18 });
ok('branch independence', p1.scaffolds.every((s, i) =>
  near(s.azimuth, p3.scaffolds[i].azimuth, 0.35)
  && Math.abs(s.base[1] - p3.scaffolds[i].base[1]) < 2.2));
const pOther = branchPlan({ seed: 12, branches: 12 });
ok('seed changes skeleton', JSON.stringify(p1.scaffolds[0].main)
  !== JSON.stringify(pOther.scaffolds[0].main));

// 半径逐级递减 + 附着点在父枝上
const audit = auditTree({ seed: 5 });
ok('taper monotonic', audit.taperOk);
ok('audit leaves>0', audit.leaves > 500);
ok('crown top near height', audit.heightRatio > 0.7 && audit.heightRatio < 1.35);
const bp = branchPlan({ seed: 5 });
const f0 = bp.scaffolds[0].forks[0];
ok('fork anchor on scaffold', bp.scaffolds[0].main.some((pt) =>
  Math.hypot(pt[0] - f0.anchor[0], pt[1] - f0.anchor[1], pt[2] - f0.anchor[2]) < 1.2));
ok('samplePath endpoints', near(samplePath([[0, 0, 0], [2, 4, 0]], 0)[1], 0)
  && near(samplePath([[0, 0, 0], [2, 4, 0]], 1)[1], 4));

// 叶计划:叶挂梢、LOD 嵌套子集、秋色 onset 分布
const leaves = leafPlan({ seed: 5 }, bp);
ok('leaf count matches audit', leaves.length === audit.leaves);
ok('lodRank in [0,1)', leaves.every((l) => l.lodRank >= 0 && l.lodRank < 1));
const keepLo = leaves.filter((l) => l.lodRank < 0.3);
const keepHi = new Set(leaves.filter((l) => l.lodRank < 0.7));
ok('nested LOD subset', keepLo.every((l) => keepHi.has(l)) && keepLo.length < keepHi.size);
ok('autumn onset spread', leaves.some((l) => l.autumnOnset < 0.3)
  && leaves.some((l) => l.autumnOnset > 0.6));
const frac = (a) => auditTree({ seed: 5, autumn: a }).autumnFrac;
ok('autumn frac monotonic', frac(0) === 0 && frac(0.5) > 0.05 && frac(1) > frac(0.5));

// 冠层体素 AO:密簇中心比孤立点暗;AO 有界
const cluster = Array.from({ length: 400 }, (_, i) =>
  [Math.sin(i) * 0.4, 6 + (i % 7) * 0.1, Math.cos(i) * 0.4]);
const pts = [...cluster, [4.5, 8.5, 4.5]];
const ao = canopyAO(pts, 9);
ok('canopy AO bounded', ao.every((v) => v > 0.1 && v <= 1.01));
ok('canopy interior darker', ao[200] < ao[ao.length - 1]);

// 结构 LOD 计划:抽稀+面积补偿封顶+细梢先消失
const lodFull = lodPlan({}, 1), lodMid = lodPlan({}, 0.12), lodFar = lodPlan({}, 0.01);
ok('lod keep monotonic', lodFull.leafKeep >= lodMid.leafKeep
  && lodMid.leafKeep > lodFar.leafKeep);
ok('lod leaf scale compensates capped', lodMid.leafScale > 1 && lodFar.leafScale <= 2.4);
ok('lod shoots vanish far', lodFull.shootVisible && !lodFar.shootVisible);
ok('lod wood segs shrink', lodFar.woodSeg[0] < lodFull.woodSeg[0]
  && lodFar.woodSides[0] < lodFull.woodSides[0]);

// 冠形身份:伞形冠幅/高 > 卵形;垂柳叶位更低
const umb = auditTree({ seed: 3, crown: 'umbrella', spread: 0.7 });
const oval = auditTree({ seed: 3, crown: 'oval', spread: 0.34 });
ok('umbrella wider than oval', umb.crownAspect > oval.crownAspect);
const weep = leafPlan({ seed: 3, crown: 'weeping', droop: 0.9 });
const meanY = (ls) => ls.reduce((s, l) => s + l.base[1], 0) / ls.length;
ok('weeping leaves hang lower', meanY(weep) < meanY(leafPlan({ seed: 3 })));

console.log(`tree.test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
