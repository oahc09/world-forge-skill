// coverage-gaps 纯函数核单测: node tests/coverage-gaps.test.mjs
// 覆盖缺口四件(布料/海洋生物/沙丘尘墙/工业厂房,spec/coverage-gaps.md)
// PARTIAL:只验纯函数核与几何接口契约,不验视觉效果。
import { clothPlan, createClothState, stepCloth, clothAudit,
  clothGeometry, updateClothGeometry, makeCloth }
  from '../adapters/threejs/systems/cloth-system.js';
import { fishPlan, fishProfile, swimOffset, tailFinOutline, fishAudit,
  createSchool, stepSchool, schoolAudit, makeFish, makeFishSchool }
  from '../adapters/threejs/forms/fish.js';
import { dunePlan, duneProfile, duneHeightAt, duneShadeAt, duneAudit,
  dustWallPlan, dustAlphaAt, createDustWall, stepDustWall,
  dustWallAudit, makeDune, makeDustWall, makeDuneDust }
  from '../adapters/threejs/systems/dune-dust.js';
import { factoryPlan, sawtoothRoofPoints, trussMembers,
  chimneyRadiusRatio, pipeRun, factoryAudit, makeFactory }
  from '../adapters/threejs/forms/factory.js';

let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };
const near = (a, b, e) => Math.abs(a - b) <= e;

// ---- fake THREE(只够几何接口契约,非渲染) ----
class Vec3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  clone() { return new Vec3(this.x, this.y, this.z); }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  length() { return Math.hypot(this.x, this.y, this.z); }
  normalize() { const l = this.length() || 1; return this.multiplyScalar(1 / l); }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class Quat { setFromUnitVectors() { return this; } setFromEuler() { return this; } }
class Euler { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } }
class Mat4 {
  compose() { return this; } multiply() { return this; }
  makeTranslation() { return this; } makeRotationY() { return this; }
  makeRotationZ() { return this; } makeRotationX() { return this; }
}
class Attr {
  constructor(array, itemSize) {
    this.array = array instanceof Float32Array ? array
      : new Float32Array(array);
    this.itemSize = itemSize;
    this.count = this.array.length / itemSize;
  }
  getX(i) { return this.array[i * this.itemSize]; }
  getY(i) { return this.array[i * this.itemSize + 1]; }
  getZ(i) { return this.array[i * this.itemSize + 2]; }
  setXYZ(i, x, y, z) {
    this.array[i * 3] = x; this.array[i * 3 + 1] = y;
    this.array[i * 3 + 2] = z;
  }
}
class Geo {
  constructor(posArg) {
    const pos = Array.isArray(posArg) ? posArg : [0, 0, 0, 1, 0, 0, 0, 1, 0];
    this.attributes = {
      position: new Attr(pos, 3),
      normal: new Attr(pos.map(() => 0).map((_, i) => i % 3 === 1 ? 1 : 0), 3),
      uv: new Attr(new Float32Array(pos.length / 3 * 2), 2),
    };
    this.userData = {};
  }
  setAttribute(name, attr) { this.attributes[name] = attr; }
  setIndex(idx) { this.index = idx; }
  computeVertexNormals() {}
  computeBoundingSphere() {}
  clone() {
    const g = new Geo([...this.attributes.position.array]);
    g.attributes = { ...this.attributes };
    return g;
  }
  toNonIndexed() { return this.clone(); }
  applyMatrix4() { return this; }
}
class Obj {
  constructor() {
    this.children = []; this.userData = {};
    this.position = new Vec3(); this.rotation = new Euler(0, 0, 0);
    this.rotation.set = (x, y, z) => { this.rotation.x = x;
      this.rotation.y = y; this.rotation.z = z; };
  }
  add(c) { this.children.push(c); }
}
class Mesh extends Obj {
  constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; }
}
class Mat { constructor(o = {}) { Object.assign(this, o); }
  clone() { return new Mat({ ...this }); } }
const THREE = {
  Group: Obj, Mesh, Points: Mesh, BufferGeometry: Geo,
  BufferAttribute: Attr, Float32BufferAttribute: Attr,
  BoxGeometry: class extends Geo {}, CylinderGeometry: class extends Geo {},
  SphereGeometry: class extends Geo {}, ConeGeometry: class extends Geo {},
  MeshStandardMaterial: Mat, MeshBasicMaterial: Mat, PointsMaterial: Mat,
  Vector3: Vec3, Quaternion: Quat, Euler, Matrix4: Mat4, DoubleSide: 2,
};

// ---- 布料 ----
{
  const plan = clothPlan({});
  ok('cloth plan clamps', clothPlan({ cols: 999 }).cols === 129
    && clothPlan({ pin: 'bogus' }).pin === 'top');
  const st = createClothState(plan);
  const y0 = clothAudit(st).minY;
  for (let i = 0; i < 90; i++) stepCloth(st, 1 / 60, {});
  const a = clothAudit(st);
  ok('cloth pinned drift zero', a.pinnedDrift === 0);
  ok('cloth hangs finite bounded stretch', a.finite
    && a.maxStretch < 1.35 && a.meanStretch > .8);
  ok('cloth bottom stays below top', a.minY < -plan.height * .8
    && near(y0, -plan.height, 1e-9));
  // 风力偏转 + 确定性
  const run = wind => {
    const s = createClothState(clothPlan({}));
    for (let i = 0; i < 90; i++)
      stepCloth(s, 1 / 60, { wind, gustAmp: 2.5 });
    return s;
  };
  const calm = run([0, 0, 0]), windy = run([0, 0, 6]);
  ok('cloth wind deflects', clothAudit(windy).maxAbsZ
    > clothAudit(calm).maxAbsZ + .05);
  const windy2 = run([0, 0, 6]);
  ok('cloth deterministic', [...windy.pos].every(
    (v, i) => v === windy2.pos[i]));
  // 地面钳制 + corners 钉扎
  const fs = createClothState(clothPlan({ pin: 'corners', floorY: -1.2 }));
  for (let i = 0; i < 120; i++) stepCloth(fs, 1 / 60, {});
  ok('cloth floor clamp', clothAudit(fs).minY >= -1.2 - 1e-9);
  // 几何接口
  const geo = clothGeometry(THREE, plan);
  updateClothGeometry(geo, st);
  ok('cloth geometry update writes pos',
    geo.attributes.position.array.length === plan.cols * plan.rows * 3
    && near(geo.attributes.position.array[1], st.pos[1], 1e-6));
  const api = makeCloth(THREE, {});
  api.step(1 / 60, { wind: [0, 0, 3] });
  ok('makeCloth api', api.mesh.name === 'cloth' && api.audit().finite);
}

// ---- 海洋生物 ----
{
  const plan = fishPlan({});
  const a = fishAudit(plan);
  ok('fish profile peak forward', a.peakT > .25 && a.peakT < .55);
  ok('fish peduncle narrow', a.peduncleRatio < .3
    && a.noseRatio < a.peakH);
  ok('fish side-compressed', plan.heightRatio > plan.widthRatio);
  ok('swim head still tail swings', a.headTailAmpRatio < .12
    && a.tailAmp > .05);
  ok('swim period closed', near(swimOffset(plan, .8, .3),
    swimOffset(plan, .8, .3 + 1 / plan.swimFreqHz), 1e-9));
  const tail = tailFinOutline(plan);
  ok('tail fork outline', tail.length >= 7
    && Math.max(...tail.map(p => p[1])) > .2 * plan.length
    && Math.min(...tail.map(p => p[0])) < -plan.length * .6);
  const ray = fishPlan({ species: 'ray' });
  ok('ray wide flat', ray.widthRatio > .8 && ray.heightRatio < .15
    && fishProfile(ray, .5).halfWidth > .8);
  // boids-lite
  const school = createSchool({ count: 20, seed: 3 });
  for (let i = 0; i < 180; i++) stepSchool(school, 1 / 60);
  const sa = schoolAudit(school);
  ok('school finite cruise speed', sa.finite
    && near(sa.meanSpeed, school.params.speed, .25));
  ok('school no collapse', sa.minPairDist > .02);
  const s2 = createSchool({ count: 20, seed: 3 });
  for (let i = 0; i < 180; i++) stepSchool(s2, 1 / 60);
  ok('school deterministic', JSON.stringify(school.agents.map(x => x.pos))
    === JSON.stringify(s2.agents.map(x => x.pos)));
  const fish = makeFish(THREE, {});
  ok('makeFish group', fish.children.length === 2
    && fish.children[0].geometry.attributes.position.count > 100);
  const grp = makeFishSchool(THREE, { count: 6, seed: 2 });
  grp.step(1 / 60);
  ok('makeFishSchool', grp.group.children.length === 6
    && grp.audit().finite);
  // 回归(2026-12-17 实渲标定):鳐翼缘须比盘心中部薄——椭圆截面
  // 等厚读馒头。查 body 几何:|z| 外侧带的最大 |y| < 中心带一半。
  const rayMesh = makeFish(THREE, { species: 'ray', length: 2 });
  const rp = rayMesh.children[0].geometry.attributes.position.array;
  let yCenter = 0, yEdge = 0, zMax = 0;
  for (let k = 0; k < rp.length; k += 3)
    zMax = Math.max(zMax, Math.abs(rp[k + 2]));
  for (let k = 0; k < rp.length; k += 3) {
    const zr = Math.abs(rp[k + 2]) / zMax;
    if (zr < .25) yCenter = Math.max(yCenter, Math.abs(rp[k + 1]));
    if (zr > .8) yEdge = Math.max(yEdge, Math.abs(rp[k + 1]));
  }
  ok('ray wing edge thins', yCenter > 0 && yEdge < yCenter * .55);
}

// ---- 沙丘尘墙 ----
{
  const plan = dunePlan({});
  const a = duneAudit(plan);
  ok('dune lee steeper than windward', a.leeSlopeDeg > a.windwardSlopeDeg
    && a.slopeRatio > 1.8);
  ok('dune lee near repose band', a.leeSlopeDeg > 18
    && a.leeSlopeDeg < 40 && a.windwardSlopeDeg < 18);
  ok('dune profile crest max', near(duneProfile(plan, plan.crestAt), 1, 1e-9)
    && duneProfile(plan, .3) < .55 && duneProfile(plan, .97) < .2);
  // 脊顶高于低地(沿 x 扫描取极值,不依赖蜿蜒相位)
  let hMax = 0, hMin = Infinity;
  for (let x = -60; x <= 60; x += 1) {
    const h = duneHeightAt(plan, x, 0);
    hMax = Math.max(hMax, h); hMin = Math.min(hMin, h);
  }
  ok('dune height range', hMax > plan.height * .55 && hMin < plan.height * .2);
  ok('dune shade finite band', duneShadeAt(plan, 0, 0)
    .every(v => v > .4 && v < 1.35));
  const duneMesh = makeDune(THREE, { seg: 24 });
  ok('makeDune geometry', duneMesh.name === 'dune'
    && duneMesh.geometry.attributes.position.count === 25 * 25);
  // 尘墙
  const dp = dustWallPlan({});
  ok('dust alpha gradient', dustAlphaAt(dp, 0, 0) > .9
    && dustAlphaAt(dp, 1, 1) === 0
    && dustAlphaAt(dp, .2, 0) > dustAlphaAt(dp, .2, 1));
  const wall = createDustWall(dp);
  const wa0 = dustWallAudit(wall);
  ok('dust density bottom-heavy', wa0.bottomFrac > wa0.topFrac * 1.5
    && wa0.finite);
  stepDustWall(wall, 2);
  ok('dust front advances', near(wall.frontX, dp.advanceSpeed * 2, 1e-9));
  const wall2 = createDustWall(dp);
  // 2026-12-18 竖直硬缝回修:侧缘/前锋密度渐隐(均匀分布侧缘占比 10%)
  const edgeFrac = [...Array(dp.count).keys()]
    .filter(i => Math.abs(wall.pos[i * 3 + 2]) > dp.width * .45).length / dp.count;
  ok('dust lateral edge density tapered', edgeFrac < .04);
  const frontFrac = [...Array(dp.count).keys()]
    .filter(i => wall.pos[i * 3] > -dp.depth * .05).length / dp.count;
  ok('dust front feather band sparse', frontFrac < .03);
  ok('dust deterministic', [...wall.pos].every(
    (v, i) => v === wall2.pos[i]));
  const api = makeDustWall(THREE, { count: 64 });
  api.step(.5);
  ok('makeDustWall group', api.group.children.length === 4
    && api.audit().finite);
  const combo = makeDuneDust(THREE, { dune: { seg: 12 },
    dust: { count: 32 } });
  combo.step(.25);
  ok('makeDuneDust combo', combo.group.children.length === 2);
  // 回归(2026-12-17 实渲标定):step 不得覆写调用方起始偏移——
  // 旧版 step 写 group.position.x=frontX,组合件置于场地外的尘墙
  // 一 step 跳回原点压进场景中央。originX 为唯一入口。
  const placed = makeDustWall(THREE, { count: 16, originX: -128 });
  ok('dust originX initial', placed.group.position.x === -128);
  placed.step(2);
  ok('dust originX survives step',
    near(placed.group.position.x, -128 + dp.advanceSpeed * 2, 1e-9));
  ok('duneDust combo wall stays outside',
    combo.dustWall.group.position.x < -60);
}

// ---- 工业厂房 ----
{
  const plan = factoryPlan({});
  const pts = sawtoothRoofPoints(plan);
  ok('sawtooth points', pts.length === plan.bays * 3 + 1
    && Math.max(...pts.map(p => p.y))
      === plan.wallHeight + plan.roofRise);
  ok('sawtooth clerestory vertical', pts.some((p, i) =>
    i + 1 < pts.length && Math.abs(pts[i + 1].x - p.x) < 1e-9
    || (i + 1 < pts.length && pts[i + 1].y < p.y
      && pts[i + 1].x - p.x < plan.bayWidth * .2)));
  const truss = trussMembers({ span: 30, panels: 10 });
  ok('truss members', truss.members.length === 10 * 3 + 11
    && near(truss.panelWidth, 3, 1e-9)
    && truss.members.some(m => m.kind === 'diagonal'));
  ok('chimney taper', chimneyRadiusRatio(.1) > chimneyRadiusRatio(.6)
    && chimneyRadiusRatio(.6) > chimneyRadiusRatio(.9)
    && chimneyRadiusRatio(0) > 1.3);
  const run = pipeRun([[0, 5, 0], [12, 5, 0], [12, 5, -8], [12, 1, -8]],
    { supportSpacing: 6 });
  ok('pipe run ortho', run.nonOrthoSegments === 0
    && run.elbows.length === 2 && near(run.totalLength, 24, 1e-9)
    && run.supports.length >= 3);
  ok('pipe run flags diagonal',
    pipeRun([[0, 0, 0], [3, 4, 0]]).nonOrthoSegments === 1);
  const a = factoryAudit(plan);
  ok('factory audit bands', a.roofSlopeDeg > 8 && a.roofSlopeDeg < 30
    && a.chimneySlenderness > 6 && a.trussMembers > 20);
  const f = makeFactory(THREE, {});
  ok('makeFactory assembled', f.children.length >= 6
    && f.children.every(c => c.name.startsWith('factory-')));
}

console.log(`coverage-gaps tests total ${pass} pass ${fail} fail`);
process.exit(fail ? 1 : 0);
