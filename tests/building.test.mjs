// forms/building detail 三档构建期参数化单测: node tests/building.test.mjs
// 方法: fake THREE 几何桩只记三角数(公式与真 three 逐项校准 2026-12-17:
// box12 / cylinder 4·seg / sphere w(h-2)·2+2w / cone 3·seg / 三角棱柱 extrude 8),
// merge 后 position.count/3 即三角, children 数即 draw(mesh)数。
// 真 three 实测表见 adapters/threejs/forms/building.md 三档成本表。
import { building, makeBuilding } from '../adapters/threejs/forms/building.js';
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };

class Attr {
  constructor(arr, size) { this.array = arr; this.itemSize = size;
    this.count = arr.length / size; }
  getX(i) { return this.array[i * this.itemSize]; }
  getY(i) { return this.array[i * this.itemSize + 1]; }
  getZ(i) { return this.array[i * this.itemSize + 2]; }
}
class Geo {
  constructor(tris = 0) {
    const n = tris * 3;
    this.attributes = {
      position: new Attr(new Float32Array(n * 3), 3),
      normal: new Attr(new Float32Array(n * 3), 3),
      uv: new Attr(new Float32Array(n * 2), 2),
    };
  }
  setAttribute(name, a) { this.attributes[name] = a; }
  setIndex(idx) { this.index = idx; }
  clone() { const g = new Geo(0); g.attributes = this.attributes; return g; }
  toNonIndexed() { return this.clone(); }
  applyMatrix4() { return this; }
}
class Vec3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  clone() { return new Vec3(this.x, this.y, this.z); }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  length() { return Math.hypot(this.x, this.y, this.z); }
  normalize() { const l = this.length() || 1;
    return this.multiplyScalar(1 / l); }
}
class Mat4 {
  makeTranslation() { return this; }
  makeRotationX() { return this; }
  makeRotationY() { return this; }
  makeRotationZ() { return this; }
  multiply() { return this; }
  compose() { return this; }
}
class FakeColor {
  constructor(hex = 0) { this.hex = hex; }
  offsetHSL() { return this; }
  getHex() { return this.hex; }
  getHSL(hsl) { hsl.h = 0; hsl.s = 0; hsl.l = .5; return hsl; }
  setHSL() { return this; }
}
const THREE = {
  Group: class { constructor() { this.children = []; this.userData = {}; }
    add(m) { this.children.push(m); } },
  Mesh: class { constructor(geo, mat) { this.geometry = geo;
    this.material = mat; this.castShadow = false; this.receiveShadow = false; } },
  MeshStandardMaterial: class { constructor(o) { Object.assign(this, o); } },
  BoxGeometry: class extends Geo { constructor() { super(12); } },
  CylinderGeometry: class extends Geo {
    constructor(rt, rb, h, seg) { super(4 * seg); } },
  SphereGeometry: class extends Geo {
    constructor(r, w, h) { super(w * (h - 2) * 2 + 2 * w); } },
  ConeGeometry: class extends Geo { constructor(r, h, seg) { super(3 * seg); } },
  ExtrudeGeometry: class extends Geo { constructor() { super(8); } },
  Shape: class { constructor(pts) { this.pts = pts; } },
  Vector2: class { constructor(x, y) { this.x = x; this.y = y; } },
  Vector3: Vec3, Matrix4: Mat4,
  Quaternion: class { setFromUnitVectors() { return this; }
    setFromEuler() { return this; } },
  Euler: class { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } },
  Color: FakeColor,
  DataTexture: class { constructor() { this.repeat = { set() {} }; } },
  BufferGeometry: Geo, Float32BufferAttribute: Attr,
  SRGBColorSpace: 'srgb', RepeatWrapping: 1,
};
const stats = g => ({
  tris: g.children.reduce((s, m) => s + m.geometry.attributes.position.count / 3, 0),
  draw: g.children.length,
  cast: g.children.filter(m => m.castShadow).length,
});
const tiers = opts => Object.fromEntries(['low', 'medium', 'high'].map(t =>
  [t, stats(building(THREE, { ...opts, detail: t }))]));

const cases = {
  gable: {},
  hip: { roof: 'hip' },
  flat: { roof: 'flat' },
  woodAwningShutters: { w: 7, d: 5.4, floors: 3, seed: 3, awning: true,
    wallStyle: 'wood', shutters: true },
  snow: { snow: 1 },
  tower: { w: 5, d: 5, floors: 5, seed: 99, roof: 'hip' },
};
for (const [name, opts] of Object.entries(cases)) {
  const s = tiers(opts);
  ok(`${name} tris low<medium<high`,
    s.low.tris < s.medium.tris && s.medium.tris < s.high.tris);
  ok(`${name} low retention <=35%`, s.low.tris / s.high.tris <= .35);
  ok(`${name} medium retention 45-70%`,
    s.medium.tris / s.high.tris >= .45 && s.medium.tris / s.high.tris <= .70);
  ok(`${name} draw low<=medium<=high, low<high`,
    s.low.draw <= s.medium.draw && s.medium.draw <= s.high.draw
    && s.low.draw < s.high.draw);
  ok(`${name} casters low<medium<high (shadow submission)`,
    s.low.cast < s.medium.cast && s.medium.cast < s.high.cast);
  ok(`${name} low keeps material groups >=10`, s.low.draw >= 10);
}

// 默认 = high 旧量级逐数相等;未知 detail 回退 high;med 别名 = medium
{
  const def = stats(building(THREE, {}));
  const high = stats(building(THREE, { detail: 'high' }));
  ok('default == high tris/draw/cast',
    def.tris === high.tris && def.draw === high.draw && def.cast === high.cast);
  ok('default high old magnitude (gable 18.7k/20)',
    high.tris === 18716 && high.draw === 20);
  const unknown = stats(building(THREE, { detail: 'ultra' }));
  ok('unknown detail falls back to high', unknown.tris === high.tris);
  const med = stats(building(THREE, { detail: 'med' }));
  const medium = stats(building(THREE, { detail: 'medium' }));
  ok('med alias == medium', med.tris === medium.tris && med.draw === medium.draw);
  ok('makeBuilding alias same factory', makeBuilding === building);
  ok('userData.detail recorded',
    building(THREE, { detail: 'low' }).userData.detail === 'low'
    && building(THREE, {}).userData.detail === 'high');
}

// low 身份保留: 材质色相组不塌成单色, 亮窗 emissive 与玻璃材质仍在
{
  const g = building(THREE, { detail: 'low' });
  const colors = new Set(g.children.map(m => m.material.color));
  ok('low distinct material colors >=8', colors.size >= 8);
  ok('low lit window emissive kept',
    g.children.some(m => m.material.emissive !== undefined));
  ok('low glass material kept',
    g.children.some(m => m.material.roughness === .18));
}

// 确定性 + 换 seed 仍分档
{
  ok('deterministic same seed/detail',
    stats(building(THREE, { seed: 7, detail: 'low' })).tris
    === stats(building(THREE, { seed: 7, detail: 'low' })).tris);
  const s = tiers({ seed: 42, roof: 'hip', floors: 3 });
  ok('seed42 hip3 tris ordered', s.low.tris < s.medium.tris
    && s.medium.tris < s.high.tris);
}

// 古镇群组模拟 (validation/perf-tiers-20261217 town.html 13 栋参数逐字):
// 构建期三档总量对 mobile 预算档 (spec/perf-tiers.md §3) 的三角侧判定;
// draw 侧街景全帧实测见 building.md (含街面/灯/影图 pass, 本测只锁群组量级)。
{
  const town = detail => {
    let seed = 11;
    const rnd = () => { seed = (seed * 16807) % 2147483647;
      return seed / 2147483647; };
    const walls = [0xe6d3ae, 0xd9b98f, 0xcfa27e, 0xe2c8a4, 0xd4ae8c];
    const roofs = [0x7c4433, 0x8a4f38, 0x6e3d2e];
    let tris = 0, draw = 0, cast = 0;
    const add = g => { const s = stats(g);
      tris += s.tris; draw += s.draw; cast += s.cast; };
    for (let i = 0; i < 6; i++) {
      add(building(THREE, { w: 6 + rnd() * 1.6, d: 5.4, floors: 2 + (i % 2),
        seed: 10 + i, roof: i % 3 == 2 ? 'hip' : 'gable', wall: walls[i % 5],
        roofColor: roofs[i % 3], lit: .6, awning: i % 2 == 0,
        wallStyle: i % 3 == 1 ? 'wood' : 'plaster', shutters: i % 2 == 1, detail }));
      add(building(THREE, { w: 6 + rnd() * 1.6, d: 5.4,
        floors: 2 + ((i + 1) % 2), seed: 40 + i,
        roof: i % 3 == 1 ? 'hip' : 'gable', wall: walls[(i + 2) % 5],
        roofColor: roofs[(i + 1) % 3], lit: .55, awning: i % 2 == 1,
        wallStyle: i % 3 == 2 ? 'wood' : 'plaster', shutters: i % 2 == 0, detail }));
    }
    add(building(THREE, { w: 5, d: 5, floors: 5, seed: 99, roof: 'hip',
      wall: 0x9a7f74, roofColor: 0x4c3f58, lit: .35, detail }));
    return { tris, draw, cast };
  };
  const lo = town('low'), md = town('medium'), hi = town('high');
  ok('town13 tris low<medium<high', lo.tris < md.tris && md.tris < hi.tris);
  ok('town13 low tris within mobile-low cap 300k', lo.tris <= 300000);
  ok('town13 medium tris within mobile-mid cap 600k', md.tris <= 600000);
  ok('town13 low retention <=30%', lo.tris / hi.tris <= .30);
  ok('town13 draw low<high by >=30%', lo.draw <= hi.draw * .70);
  ok('town13 casters low<high by >=50%', lo.cast <= hi.cast * .50);
  console.log(`town13 low ${lo.tris}tri/${lo.draw}draw/${lo.cast}cast`
    + ` medium ${md.tris}/${md.draw}/${md.cast}`
    + ` high ${hi.tris}/${hi.draw}/${hi.cast}`);
}
console.log(`building.test: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
