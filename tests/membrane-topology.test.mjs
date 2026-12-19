// membrane-topology 单测: node tests/membrane-topology.test.mjs
import { icosphere, mergeMeshes, meshStats, membraneEnergy, fuseMembranes,
  edgeFlipPass, minFaceAngle, relaxMembrane }
  from '../adapters/threejs/systems/membrane-topology.js';
let pass = 0, fail = 0;
const ok = (n, c) => { c ? pass++ : (fail++, console.log('FAIL', n)); };
const near = (a, b, e) => Math.abs(a - b) < e;

// 球:拓扑/面积/体积/Helfrich 弯曲能解析锚 8 pi kappa
{
  const s = icosphere(1.3, 3);
  const st = meshStats(s);
  ok('sphere chi=2 genus0 closed manifold',
    st.chi === 2 && st.genus === 0 && st.closed && st.manifold && st.components === 1);
  ok('sphere area', near(st.area, 4 * Math.PI * 1.69, 0.15));
  ok('sphere volume', near(st.volume, 4 / 3 * Math.PI * 1.3 ** 3, 0.12));
  const E = membraneEnergy(s, { kappa: 1 });
  ok('sphere bend energy = 8pi kappa (2%)', near(E.bend, 8 * Math.PI, 0.02 * 8 * Math.PI));
  // 弯曲能与半径无关(尺度不变性)
  const E2 = membraneEnergy(icosphere(0.4, 3), { kappa: 1 });
  ok('bend energy scale invariant', near(E2.bend, E.bend, 0.05 * E.bend));
}
// 融合手术:分量 2->1,chi 4->2,流形闭合,体积近守恒
{
  const a = icosphere(1, 3, [-0.95, 0, 0]), b = icosphere(1, 3, [0.95, 0, 0]);
  const pair = meshStats(mergeMeshes(a, b));
  ok('pair chi=4 components=2', pair.chi === 4 && pair.components === 2);
  for (const neck of [0.3, 0.45]) {
    const f = fuseMembranes(a, b, { neckRadius: neck });
    const st = meshStats(f);
    ok(`fused neck=${neck} chi=2 comp=1 genus0`, st.chi === 2 && st.components === 1 && st.genus === 0);
    ok(`fused neck=${neck} closed manifold`, st.closed && st.manifold && st.boundaryEdges === 0);
    ok(`fused neck=${neck} volume ~conserved`, Math.abs(st.volume - pair.volume) / pair.volume < 0.03);
    ok(`fused neck=${neck} area < pair area`, st.area < pair.area);
  }
  // 颈太小切不到帽 -> 抛错不静默
  let threw = false;
  try { fuseMembranes(a, b, { neckRadius: 0.001 }); } catch { threw = true; }
  ok('tiny neck guard throws', threw);
}
// 边翻转:拓扑不变量不变,最小角不恶化
{
  const a = icosphere(1, 2, [-0.95, 0, 0]), b = icosphere(1, 2, [0.95, 0, 0]);
  const f = fuseMembranes(a, b, { neckRadius: 0.5 });
  const before = meshStats(f), angBefore = minFaceAngle(f);
  const { mesh, flips } = edgeFlipPass(f);
  const after = meshStats(mesh);
  ok('flip keeps chi/components/manifold',
    after.chi === before.chi && after.components === before.components && after.manifold);
  ok('flip min angle not worse', minFaceAngle(mesh) >= angBefore - 1e-9);
  ok('flip count sane', flips >= 0 && flips < 1000);
}
// 松弛:能量单调降(回溯保证),体积投影守恒,面积漂移有界
{
  const a = icosphere(1, 2, [-0.95, 0, 0]), b = icosphere(1, 2, [0.95, 0, 0]);
  const f = fuseMembranes(a, b, { neckRadius: 0.45 });
  const r = relaxMembrane(f, { steps: 40, step: 0.06, sigma: 0.1, kappa: 1 });
  ok('relax energy decreases', r.energyAfter.total < r.energyBefore.total);
  ok('relax volume conserved', r.volumeDrift < 1e-9);
  ok('relax area drift bounded', Math.abs(r.areaDrift) < 0.15);
  const st = meshStats(r.mesh);
  ok('relax keeps topology', st.chi === 2 && st.manifold && st.closed);
}
console.log(`membrane-topology ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
