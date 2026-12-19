// systems/canopy 纯函数核单测: node tests/canopy.test.mjs
import { CANOPY_HABITS, GAP_KINDS, canopyStart, canopyRecipe,
  generateForest, gapFieldAt, canopyMetrics, buildOcclusion,
  sampleOcclusion, groundDapple, trunkLight, lightShafts,
  canopyLodPlan, auditCanopy } from '../adapters/threejs/systems/canopy.js';
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };

// recipe 归一化与起始档
const base = canopyRecipe({});
ok('recipe defaults', base.habit === 'conifer' && base.height > 0
  && Math.abs(Math.hypot(...base.sunDir) - 1) < 1e-9);
ok('recipe clamps', canopyRecipe({ height: 999 }).height === 90
  && canopyRecipe({ habit: 'bogus' }).habit === 'conifer'
  && canopyRecipe({ gapDose: -1 }).gapDose === 0);
ok('recipe NaN fallback', Number.isFinite(canopyRecipe({ height: NaN }).height));
ok('sun below horizon lifted', canopyRecipe({ sunDir: [1, -1, 0] }).sunDir[1] > 0);
const st = canopyStart({ height: 40, triBudget: 60000 });
ok('start scales with height', st.clusterRadiusM[1] > canopyStart({ height: 10 }).clusterRadiusM[1]
  && st.maxClusters === 10000);
ok('habits present', Object.keys(CANOPY_HABITS).length === 3);

// 层级完整 + 确定性 + 独立流(改 gapDose 不漂移冠位)
const f = generateForest({ seed: 7, leafBudget: 30000 });
ok('hierarchy counts', f.stands.length === 4 && f.crowns.length === 42
  && f.branches.length > 1000 && f.clusters.length > 3000 && f.leaves.length > 0);
ok('ids link upward', f.clusters.every((c) => c.crownId >= 0
  && c.standId >= 0 && (c.branchId === -1 || f.branches[c.branchId].crownId === c.crownId)));
ok('leaves link to clusters', f.leaves.every((l) => f.clusters[l.clusterId].crownId === l.crownId));
const f2 = generateForest({ seed: 7, leafBudget: 30000 });
ok('deterministic', JSON.stringify(f.clusters[100]) === JSON.stringify(f2.clusters[100])
  && f.stats.clusters === f2.stats.clusters);
const fOther = generateForest({ seed: 8 });
ok('seed changes forest', fOther.crowns[0].x !== f.crowns[0].x);
const fWall = generateForest({ seed: 7, gapDose: 0 });
ok('gap dose does not move crowns', fWall.crowns.every((c, i) =>
  Math.abs(c.x - f.crowns[i].x) < 1e-9 && Math.abs(c.z - f.crowns[i].z) < 1e-9));

// 空隙四类齐全 + 空隙场语义(核内 cut 高/缘 rim 高/远处零/透光不切)
ok('gap kinds all present', GAP_KINDS.every((k) => f.stats.gapByKind[k] > 0));
ok('wall bypass has no gaps', fWall.gaps.length === 0 && fWall.stats.gapRejected === 0);
const win = f.gaps.find((g) => g.kind === 'window');
ok('window core cuts', gapFieldAt(f.gaps, win.center).cut > 0.8);
ok('far from gaps is zero', gapFieldAt(f.gaps, [500, 500, 500]).cut === 0);
const thin = f.gaps.find((g) => g.kind === 'translucency');
const thinAt = gapFieldAt([thin], thin.center);
ok('translucency thins not cuts', thinAt.thin > 0.5 && thinAt.cut === 0);
const rimPt = [win.center[0] + win.radii[0] * 1.05, win.center[1], win.center[2]];
ok('gap rim brightens', gapFieldAt([win], rimPt).rim > 0.3);
ok('gaps reject clusters', f.stats.gapRejected > 500
  && f.clusters.length < fWall.clusters.length);
ok('rim clusters transmit more', (() => {
  const rim = f.clusters.filter((c) => c.rim > 0.4);
  const inner = f.clusters.filter((c) => c.rim === 0 && c.thin === 0);
  const avg = (a) => a.reduce((s, c) => s + c.transmission, 0) / Math.max(1, a.length);
  return rim.length > 20 && avg(rim) > avg(inner);
})());

// 四指标: 空隙开 vs 墙对照(bypass)方向正确
const mGap = canopyMetrics(f), mWall = canopyMetrics(fWall);
ok('sky visible in band', mGap.skyVisibleRatio > 0.12 && mGap.skyVisibleRatio < 0.5);
ok('gaps raise sky visible', mGap.skyVisibleRatio > mWall.skyVisibleRatio + 0.03);
ok('gaps break max occlusion',
  mGap.maxContinuousOcclusion.fracOfEnvelope < mWall.maxContinuousOcclusion.fracOfEnvelope);
ok('gaps raise silhouette complexity',
  mGap.silhouetteComplexity.perimeterPerSqrtArea
  > mWall.silhouetteComplexity.perimeterPerSqrtArea);
ok('gap scale distribution sane', mGap.gapScaleDistribution.count > 20
  && mGap.gapScaleDistribution.bins.reduce((a, b) => a + b, 0)
    === mGap.gapScaleDistribution.count
  && mGap.gapScaleDistribution.largestM > 3);
ok('coverage + sky = 1', Math.abs(mGap.coverage + mGap.skyVisibleRatio - 1) < 0.001);
const audit = auditCanopy(f);
ok('audit verdict ok', audit.verdict === 'OK' && audit.shafts > 0
  && audit.meanGroundTransmittance > 0.2 && audit.meanGroundTransmittance < 0.95);

// 遮挡共享: 同一场驱动光斑/树干/光束, 落点一致
const field = buildOcclusion(f);
ok('transmittance bounded', [...field.transmittance].every((v) => v > 0 && v <= 1));
ok('sample bilinear sane', sampleOcclusion(field, 0, 0) >= 0
  && sampleOcclusion(field, 0, 0) <= 1);
const shafts = lightShafts(field, f);
ok('shafts found with contrast', shafts.length >= 3
  && shafts.every((s) => s.contrast >= 0.26 && s.intensity > 0));
ok('shaft ground = dapple bright', groundDapple(field,
  shafts.map((s) => [s.ground[0], s.ground[2]]))
  .every((v, i) => Math.abs(v - shafts[i].transmittance) < 0.02 && v > 0.55));
ok('shaft axis anti-sun', shafts.every((s) => {
  const d = [s.top[0] - s.ground[0], s.top[1] - s.ground[1], s.top[2] - s.ground[2]];
  const l = Math.hypot(...d);
  return Math.abs(d[0] / l - field.sunDir[0]) < 1e-6
    && Math.abs(d[1] / l - field.sunDir[1]) < 1e-6;
}));
ok('shafts inside forest', shafts.every((s) =>
  Math.abs(s.ground[0]) <= f.recipe.areaW / 2
  && Math.abs(s.ground[2]) <= f.recipe.areaD / 2));
const trunks = trunkLight(field, f.crowns);
ok('trunk light varies', trunks.length === f.crowns.length
  && new Set(trunks.flatMap((t) => t.byHeight)).size > 20);
ok('wall forest darker ground', (() => {
  const wf = buildOcclusion(fWall);
  const pts = [[0, 0], [10, 10], [-12, 6], [6, -14], [-8, -10]];
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  return avg(groundDapple(field, pts)) >= avg(groundDapple(wf, pts)) - 0.02;
})());

// LOD 嵌套子集 + 低档天空比不糊墙
const planHi = canopyLodPlan(f, 0.6), planLo = canopyLodPlan(f, 0.15);
const hiIds = new Set(planHi.clusters.map((c) => c.id));
ok('lod nested subset', planLo.clusters.every((c) => hiIds.has(c.id))
  && planLo.clusters.length < planHi.clusters.length);
ok('lod scale comp capped', planLo.scaleComp > 1 && planLo.scaleComp <= 1.55);
const mLo = canopyMetrics({ ...f, clusters: planLo.clusters });
ok('low lod sky not wall', mLo.skyVisibleRatio > 0.1
  && Math.abs(mLo.skyVisibleRatio - mGap.skyVisibleRatio) < 0.12);
ok('lod tri drops', planLo.triEstimate < canopyLodPlan(f, 1).triEstimate);

// 预算截断声明 + 阔叶习性可生成
const capped = generateForest({ seed: 7, maxClusters: 500 });
ok('cluster cap declared', capped.clusters.length <= 500 && capped.stats.truncated);
const broad = generateForest({ seed: 3, habit: 'broadleaf', height: 14, trees: 30 });
ok('broadleaf generates', broad.crowns.length === 30 && broad.clusters.length > 1000
  && canopyMetrics(broad).skyVisibleRatio > 0.05);
const umb = generateForest({ seed: 3, habit: 'umbrella', height: 12, trees: 20 });
ok('umbrella generates', umb.clusters.length > 500);

console.log(`canopy: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
