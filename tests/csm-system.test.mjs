// csm-system 纯核真值断言: 分割/snapping/稳定拟合/审计/启用判定。
import {
  cascadeSplits, frustumSliceCorners, lightBasis, snapToTexel,
  sliceLightFit, cascadeAudit, singleMapTexel, shouldEnableCSM,
} from '../adapters/threejs/systems/csm-system.js';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// 分割: 单调覆盖 [near,far], 2-4 级
for (const cascades of [1, 2, 3, 4]) {
  const s = cascadeSplits({ near: 0.5, far: 160, cascades, lambda: 0.8 });
  ok(s.length === cascades + 1, `splits len ${cascades}`);
  ok(s[0] === 0.5 && s[cascades] === 160, `splits cover ${cascades}`);
  ok(s.every((v, i) => i === 0 || v > s[i - 1]), `splits monotonic ${cascades}`);
}
// lambda 退化: 0=均匀已知值, 1=对数已知值
{
  const u = cascadeSplits({ near: 1, far: 101, cascades: 4, lambda: 0 });
  ok(u.every((v, i) => near(v, 1 + 25 * i)), 'lambda0 uniform');
  const l = cascadeSplits({ near: 1, far: 16, cascades: 4, lambda: 1 });
  ok(l.every((v, i) => near(v, Math.pow(2, i))), 'lambda1 logarithmic');
  const p = cascadeSplits({ near: 1, far: 16, cascades: 4, lambda: 0.5 });
  ok(near(p[1], 0.5 * 2 + 0.5 * 4.75), 'lambda0.5 practical mix');
}
// 非法输入抛错
for (const bad of [{ near: 0, far: 10 }, { near: 5, far: 5 }, { near: 1, far: 10, cascades: 5 }]) {
  let threw = false;
  try { cascadeSplits(bad); } catch { threw = true; }
  ok(threw, 'splits rejects ' + JSON.stringify(bad));
}

// snapping: 量化后为 texel 整数倍; 微移 <texel/2 中心不动
{
  const texel = 0.008;
  for (const v of [0, 0.003, -1.2345, 37.77]) {
    const s = snapToTexel(v, texel);
    ok(near(s / texel, Math.round(s / texel), 1e-9), `snap multiple ${v}`);
    ok(Math.abs(s - v) <= texel / 2 + 1e-12, `snap within half texel ${v}`);
  }
  const base = snapToTexel(10.0, texel);
  ok(snapToTexel(10.0 + texel * 0.4, texel) === base, 'micro-move <texel/2 center still');
  ok(snapToTexel(10.0 + texel * 0.6, texel) !== base, 'move >texel/2 center steps one texel');
}

// 切片角点: 深度与半高解析
{
  const c = frustumSliceCorners({ fovYDeg: 90, aspect: 2, d0: 1, d1: 3 });
  ok(c.length === 8, 'corners 8');
  ok(c.slice(0, 4).every(p => near(p[2], -1)), 'near plane z');
  ok(c.slice(4).every(p => near(p[2], -3)), 'far plane z');
  ok(near(Math.max(...c.slice(4).map(p => Math.abs(p[1]))), 3), 'far half-height tan45*3');
  ok(near(Math.max(...c.slice(4).map(p => Math.abs(p[0]))), 6), 'far half-width aspect');
}

// 光基正交归一, 含近垂直光
for (const dir of [[-0.45, -1, -0.3], [0, -1, 0], [1, 0, 0], [0.2, -0.98, 0.1]]) {
  const b = lightBasis(dir);
  const d = (a, c) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2];
  ok(near(Math.hypot(...b.forward), 1) && near(Math.hypot(...b.right), 1) && near(Math.hypot(...b.up), 1),
    'basis unit ' + dir);
  ok(near(d(b.forward, b.right), 0, 1e-12) && near(d(b.forward, b.up), 0, 1e-12) && near(d(b.right, b.up), 0, 1e-12),
    'basis orthogonal ' + dir);
}

// 稳定拟合: 半径与相机朝向/位置无关; AABB 包含全部角点; snapping 整数倍
{
  const dir = [-0.45, -1, -0.3];
  const mk = (position, forward, right, up) => sliceLightFit(
    frustumSliceCorners({ position, forward, right, up, fovYDeg: 55, aspect: 1.5, d0: 2, d1: 14 }),
    dir, { mapSize: 2048 });
  const a = mk([0, 0, 0], [0, 0, -1], [1, 0, 0], [0, 1, 0]);
  const th = 0.7, f2 = [Math.sin(th), 0, -Math.cos(th)], r2 = [Math.cos(th), 0, Math.sin(th)];
  const b = mk([30, 5, -12], f2, r2, [0, 1, 0]);
  ok(near(a.radius, b.radius, 1e-9), 'radius orientation/position invariant');
  ok(near(a.extent, b.extent, 1e-9) && near(a.texelWorld, b.texelWorld, 1e-12), 'extent/texel invariant');
  const corners = frustumSliceCorners({ fovYDeg: 55, aspect: 1.5, d0: 2, d1: 14 });
  const basis = lightBasis(dir);
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  ok(corners.every(p => {
    const q = [dot(p, basis.right), dot(p, basis.up), dot(p, basis.forward.map(v => -v))];
    return q.every((v, k) => v >= a.aabb.min[k] - 1e-9 && v <= a.aabb.max[k] + 1e-9);
  }), 'aabb contains all corners');
  // extent 框(中心±extent/2)覆盖 AABB x/y(含 snapping 位移)
  ok([0, 1].every(k =>
    a.snappedCenterLight[k] - a.extent / 2 <= a.aabb.min[k] + 1e-9 &&
    a.snappedCenterLight[k] + a.extent / 2 >= a.aabb.max[k] - 1e-9), 'extent box covers aabb');
  ok([0, 1].every(k => near(a.snappedCenterLight[k] / a.texelWorld,
    Math.round(a.snappedCenterLight[k] / a.texelWorld), 1e-9)), 'snapped center texel multiple');
  // 相机沿光右轴微移 0.3 texel: snapping 中心不动; 关 snapping 中心跟移
  const shift = basis.right.map(v => v * a.texelWorld * 0.3);
  const c1 = mk(shift, [0, 0, -1], [1, 0, 0], [0, 1, 0]);
  ok(near(c1.snappedCenterLight[0], a.snappedCenterLight[0], 1e-9), 'micro pan snapped center still');
  const off = sliceLightFit(corners, dir, { mapSize: 2048, snapping: false });
  ok(off.snappedCenterLight.every((v, k) => near(v, off.centerLight[k])), 'bypass no snap = raw center');
}

// 审计: 近级 texel ≤ 远级, 数值可算; 100m 场景近级 ≤2cm 靶
{
  const audit = cascadeAudit({ near: 0.5, far: 160, cascades: 3, lambda: 0.8, mapSize: 2048 });
  ok(audit.rows.length === 3, 'audit rows');
  ok(audit.rows.every((r, i) => i === 0 || r.texelWorld >= audit.rows[i - 1].texelWorld),
    'texel non-decreasing by cascade');
  ok(audit.rows[0].texelWorld <= 0.02, `near texel <=2cm (${(audit.rows[0].texelWorld * 100).toFixed(2)}cm)`);
  ok(audit.rows.every(r => near(r.texelWorld, r.extent / 2048, 1e-15)), 'texel=extent/mapSize');
  console.log('audit splits', audit.splits.map(v => v.toFixed(2)).join('/'),
    'texel cm', audit.rows.map(r => (r.texelWorld * 100).toFixed(2)).join('/'));
}

// 单图对照与启用判定
ok(near(singleMapTexel(60, 2048), 120 / 2048), 'single map texel');
ok(shouldEnableCSM({ sceneRadius: 100 }).enabled === true, 'enable >60m');
ok(shouldEnableCSM({ sceneRadius: 61 }).reason === 'sceneRadius>60m', 'enable reason radius');
ok(shouldEnableCSM({ sceneRadius: 30 }).enabled === true, 'enable texel over target'); // 60/2048=2.9cm>2cm
ok(shouldEnableCSM({ sceneRadius: 15 }).enabled === false, 'small scene single box'); // 1.46cm
ok(shouldEnableCSM({ sceneRadius: 15, mapSize: 4096 }).enabled === false, 'small scene 4k single');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
