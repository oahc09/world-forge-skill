// vfx-forms 纯核单测: 形态计划确定性 / Murray 半径 / 隧道纵深 /
// 花芽双环。node tests/vfx-forms.test.mjs
import { VFX_FORM_VARIANTS, fireballShellPlan, portalTunnelPlan,
  lightningPlan, healBudPlan } from '../adapters/threejs/systems/vfx-forms.js';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  cond ? pass++ : (fail++, console.log('FAIL', name, extra));
};

// 每道 5 个表示法真不同 (A 现件 + B/C 实体 + blind1 后 2 混合)
for (const fx of ['explosion', 'portal', 'lightning', 'heal']) {
  ok(`${fx} 5 variants`, VFX_FORM_VARIANTS[fx].length === 5
    && new Set(VFX_FORM_VARIANTS[fx]).size === 5
    && VFX_FORM_VARIANTS[fx].filter(v => v.startsWith('mix-')).length === 2);
}

// 爆炸 lobe: 确定性 + 方向性喷射 (非各向同性: jet 方向有上倾分量)
const f1 = fireballShellPlan(42), f2 = fireballShellPlan(42);
ok('fireball deterministic', JSON.stringify(f1) === JSON.stringify(f2));
ok('fireball lobes=10', f1.lobes.length === 10);
ok('fireball jets directional', f1.jets.length === 5
  && f1.jets.every(j => j.dir[1] > 0.5 && j.len > 0.5));
ok('fireball lobe heat bounded', f1.lobes.every(l => l.heat > 0 && l.heat <= 1));

// 传送门隧道: 环半径/深度单调递减 = 真纵深非平面盘
const p = portalTunnelPlan(42);
ok('portal rings=7', p.rings.length === 7);
ok('portal ring radius decreases',
  p.rings.every((r, i) => i === 0 || r.r < p.rings[i - 1].r));
ok('portal ring depth increases',
  p.rings.every((r, i) => i === 0 || r.z < p.rings[i - 1].z));
ok('portal depth > mouth radius', p.depth > p.mouthR * 0.8);
ok('portal tear nonzero', p.rings.every(r => r.tear > 0.02));

// 闪电: 主通道落点归零 + 半径收分 + 分叉半径 Murray 小于母段
const l = lightningPlan(42), l2 = lightningPlan(42);
ok('lightning deterministic', JSON.stringify(l) === JSON.stringify(l2));
ok('lightning lands at origin',
  Math.abs(l.main[l.main.length - 1][0]) < 1e-9
  && l.main[l.main.length - 1][1] === 0);
ok('lightning radius tapers', l.radii[l.radii.length - 1] < l.radii[0]);
ok('lightning node bulge', l.radii.some((r, i) => i % 3 === 1 && r > 0.06));
ok('lightning branches=5', l.branches.length === 5);
ok('lightning main jagged sign alternates',
  l.main.slice(1, -1).some((p, i) =>
    (p[0] - l.main[i][0]) * (l.main[i + 2][0] - p[0]) < 0));
ok('branch droops (tip below node)',
  l.branches.every(b => b.points[b.points.length - 1][1] < b.points[0][1] - 0.4));
ok('branch jagged segments>=6',
  l.branches.every(b => b.points.length >= 7));
ok('branch radius < parent (Murray)',
  l.branches.every(b => b.radii[0] < l.radii[b.node]));
ok('branch tips taper',
  l.branches.every(b => b.radii[b.radii.length - 1] < b.radii[0] * 0.4));
ok('cracks radial', l.cracks.length === 10
  && l.cracks.every(c => Math.hypot(...c[c.length - 1]) > 0.8));

// 治愈花芽: 双环瓣 + 外环更张
const h = healBudPlan(42);
ok('heal petals 8+6', h.petals.filter(x => x.ring === 0).length === 8
  && h.petals.filter(x => x.ring === 1).length === 6);
const avg = ring => h.petals.filter(x => x.ring === ring)
  .reduce((s, x) => s + x.tilt, 0) / h.petals.filter(x => x.ring === ring).length;
ok('heal outer ring opens wider', avg(0) > avg(1));
ok('heal deterministic',
  JSON.stringify(healBudPlan(42)) === JSON.stringify(h));


// makeVfxForm: A 变体返回 null 走配方, 未知 fx/variant 抛错
{
  const { makeVfxForm } = await import(
    '../adapters/threejs/systems/vfx-forms.js');
  ok('form A variant null', makeVfxForm({}, 'explosion', 'particles') === null);
  let threwFx = false, threwVar = false;
  try { makeVfxForm({}, 'nope', 'hybrid'); } catch { threwFx = true; }
  try { makeVfxForm({}, 'explosion', 'typo'); } catch { threwVar = true; }
  ok('form unknown throws', threwFx && threwVar);
}

console.log(`vfx-forms: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
