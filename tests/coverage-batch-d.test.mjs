// coverage-batch-d 直引单测: node tests/coverage-batch-d.test.mjs
// 批次D 10件: helpers/gradient-sky, helpers/reflector, materials/built,
// materials/nature, materials/organic, materials/presets/water-curtain,
// materials/presets/water, systems/aim-casting, systems/skybox,
// systems/vegetation-system。
// 判据: 解析值/不变量/边界/负对照。THREE 为本地 stub(真实几何顶点/
// 矩阵/颜色数学,非渲染); PARTIAL: 不验实渲画面、GPU 与独立评审。
import { gradientSky, makeGradientSky }
  from '../adapters/threejs/helpers/gradient-sky.js';
import { reflectorPool, makeReflectorPool }
  from '../adapters/threejs/helpers/reflector.js';
import { BUILT } from '../adapters/threejs/materials/built.js';
import { NATURE } from '../adapters/threejs/materials/nature.js';
import { ORGANIC } from '../adapters/threejs/materials/organic.js';
import { fallMat, makeWaterCurtainMaterial }
  from '../adapters/threejs/materials/presets/water-curtain.js';
import { waterPool, makeWaterPool }
  from '../adapters/threejs/materials/presets/water.js';
import { makeAimIndicator, makeZoneIndicator }
  from '../adapters/threejs/systems/aim-casting.js';
import { SKY_PRESETS, skyPreset, sunDirection, makeSkybox }
  from '../adapters/threejs/systems/skybox.js';
import { seededRng, densityAt, scatterPlacements, flowerGeometry,
  shrubGeometry, broadleafGeometry, coniferGeometry, willowGeometry,
  lilyGeometry, reedGeometry, VEGETATION_KINDS, makeVegetation, bambooGeo }
  from '../adapters/threejs/systems/vegetation-system.js';

let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const vecNear = (a, b, e = 1e-9) =>
  a.length === b.length && a.every((x, i) => near(x, b[i], e));
const throws = fn => { try { fn(); return false; } catch { return true; } };

// ---- THREE stub: 只够接口契约与几何/矩阵数学,非渲染 ----
// 矩阵行主序存储(与 three 列主序不同,仅本 stub 内部一致)。
class Vector2 {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  set(x, y) { this.x = x; this.y = y; return this; }
}
class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  setScalar(s) { return this.set(s, s, s); }
  clone() { return new Vector3(this.x, this.y, this.z); }
  length() { return Math.hypot(this.x, this.y, this.z); }
  normalize() { const l = this.length() || 1;
    this.x /= l; this.y /= l; this.z /= l; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  fromBufferAttribute(attr, i) {
    return this.set(attr.getX(i), attr.getY(i), attr.getZ(i)); }
  applyMatrix4(m) {
    const e = m.elements, { x, y, z } = this;
    const w = e[12] * x + e[13] * y + e[14] * z + e[15];
    this.x = (e[0] * x + e[1] * y + e[2] * z + e[3]) / w;
    this.y = (e[4] * x + e[5] * y + e[6] * z + e[7]) / w;
    this.z = (e[8] * x + e[9] * y + e[10] * z + e[11]) / w;
    return this;
  }
  applyMatrix3(m) {
    const e = m.elements, { x, y, z } = this;
    this.x = e[0] * x + e[1] * y + e[2] * z;
    this.y = e[3] * x + e[4] * y + e[5] * z;
    this.z = e[6] * x + e[7] * y + e[8] * z;
    return this;
  }
}
class Euler {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class Quaternion {
  constructor(x = 0, y = 0, z = 0, w = 1) {
    this.x = x; this.y = y; this.z = z; this.w = w; }
  setFromEuler(e) { // XYZ 序: q = qx ⊗ qy ⊗ qz
    const cx = Math.cos(e.x / 2), sx = Math.sin(e.x / 2);
    const cy = Math.cos(e.y / 2), sy = Math.sin(e.y / 2);
    const cz = Math.cos(e.z / 2), sz = Math.sin(e.z / 2);
    this.x = sx * cy * cz + cx * sy * sz;
    this.y = cx * sy * cz - sx * cy * sz;
    this.z = cx * cy * sz + sx * sy * cz;
    this.w = cx * cy * cz - sx * sy * sz;
    return this;
  }
}
class Matrix4 {
  constructor() { this.elements =
    [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
  compose(p, q, s) {
    const { x, y, z, w } = q;
    const r = [
      1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
      2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
      2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
    this.elements = [
      r[0] * s.x, r[1] * s.y, r[2] * s.z, p.x,
      r[3] * s.x, r[4] * s.y, r[5] * s.z, p.y,
      r[6] * s.x, r[7] * s.y, r[8] * s.z, p.z,
      0, 0, 0, 1];
    return this;
  }
}
class Matrix3 {
  constructor() { this.elements = [1, 0, 0, 0, 1, 0, 0, 0, 1]; }
  getNormalMatrix(m4) { // 逆转置 = 余子式矩阵 / det
    const e = m4.elements;
    const a = e[0], b = e[1], c = e[2], d = e[4], f = e[5],
      g = e[6], h = e[8], i = e[9], j = e[10];
    const cof = [
      f * j - g * i, -(d * j - g * h), d * i - f * h,
      -(b * j - c * i), a * j - c * h, -(a * i - b * h),
      b * g - c * f, -(a * g - c * d), a * f - b * d];
    const det = a * cof[0] + b * cof[1] + c * cof[2] || 1;
    this.elements = cof.map(x => x / det);
    return this;
  }
}
class Color {
  constructor(hex) { this.isColor = true; this.r = 1; this.g = 1; this.b = 1;
    if (hex !== undefined) this.set(hex); }
  set(v) {
    if (v && v.isColor) { this.r = v.r; this.g = v.g; this.b = v.b; }
    else if (typeof v === 'number') this.setHex(v);
    return this;
  }
  setHex(hex) {
    this.r = ((hex >> 16) & 255) / 255;
    this.g = ((hex >> 8) & 255) / 255;
    this.b = (hex & 255) / 255;
    return this;
  }
  setHSL(h, s, l) {
    const f = n => {
      const k = (n + h * 12) % 12;
      return l - s * Math.min(l, 1 - l) *
        Math.max(-1, Math.min(k - 3, 9 - k, 1));
    };
    this.r = f(0); this.g = f(8); this.b = f(4);
    return this;
  }
  multiplyScalar(s) { this.r *= s; this.g *= s; this.b *= s; return this; }
  clone() { const c = new Color(); return c.set(this); }
  lerp(c, t) {
    this.r += (c.r - this.r) * t; this.g += (c.g - this.g) * t;
    this.b += (c.b - this.b) * t; return this;
  }
}
class BufferAttribute {
  constructor(array, itemSize) {
    this.array = array instanceof Float32Array ? array
      : new Float32Array(array);
    this.itemSize = itemSize;
    this.count = this.array.length / itemSize;
  }
  getX(i) { return this.array[i * this.itemSize]; }
  getY(i) { return this.array[i * this.itemSize + 1]; }
  getZ(i) { return this.array[i * this.itemSize + 2]; }
  setX(i, x) { this.array[i * this.itemSize] = x; }
  setZ(i, z) { this.array[i * this.itemSize + 2] = z; }
  setXYZ(i, x, y, z) {
    this.array[i * 3] = x; this.array[i * 3 + 1] = y;
    this.array[i * 3 + 2] = z;
  }
}
class BufferGeometry {
  constructor() { this.attributes = {}; this.index = null; this.disposed = false; }
  setAttribute(name, attr) { this.attributes[name] = attr; return this; }
  setIndex(idx) { this.index = Array.isArray(idx) ? idx : [...idx]; return this; }
  dispose() { this.disposed = true; }
  translate(x, y, z) {
    const p = this.attributes.position;
    for (let i = 0; i < p.count; i++)
      p.setXYZ(i, p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z);
    return this;
  }
  toNonIndexed() {
    if (!this.index) return this;
    const g = new BufferGeometry();
    for (const [name, attr] of Object.entries(this.attributes)) {
      const out = new Float32Array(this.index.length * attr.itemSize);
      this.index.forEach((vi, k) => {
        for (let c = 0; c < attr.itemSize; c++)
          out[k * attr.itemSize + c] = attr.array[vi * attr.itemSize + c];
      });
      g.setAttribute(name, new BufferAttribute(out, attr.itemSize));
    }
    return g;
  }
  computeVertexNormals() {
    const p = this.attributes.position;
    const nor = new Float32Array(p.count * 3);
    const tri = this.index || Array.from({ length: p.count }, (_, i) => i);
    const v = i => [p.getX(i), p.getY(i), p.getZ(i)];
    for (let t = 0; t + 2 < tri.length; t += 3) {
      const [a, b, c] = [v(tri[t]), v(tri[t + 1]), v(tri[t + 2])];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2],
        u[0] * w[1] - u[1] * w[0]];
      for (const vi of [tri[t], tri[t + 1], tri[t + 2]])
        for (let k = 0; k < 3; k++) nor[vi * 3 + k] += n[k];
    }
    for (let i = 0; i < p.count; i++) {
      const l = Math.hypot(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]);
      if (l > 0) for (let k = 0; k < 3; k++) nor[i * 3 + k] /= l;
      else nor[i * 3 + 1] = 1;
    }
    this.setAttribute('normal', new BufferAttribute(nor, 3));
    return this;
  }
}
function indexedGeo(pos, nor, idx, params) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setIndex(idx);
  g.parameters = params;
  return g;
}
class PlaneGeometry extends BufferGeometry {
  constructor(width = 1, height = 1) {
    super();
    const w = width / 2, h = height / 2;
    Object.assign(this, indexedGeo(
      [-w, -h, 0, w, -h, 0, w, h, 0, -w, h, 0],
      [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
      [0, 1, 2, 0, 2, 3], { width, height }));
  }
}
class SphereGeometry extends BufferGeometry {
  constructor(radius = 1, widthSegments = 16, heightSegments = 12) {
    super();
    const pos = [], nor = [], idx = [];
    for (let j = 0; j <= heightSegments; j++) {
      const phi = j / heightSegments * Math.PI;
      for (let i = 0; i <= widthSegments; i++) {
        const th = i / widthSegments * Math.PI * 2;
        const x = -radius * Math.cos(th) * Math.sin(phi);
        const y = radius * Math.cos(phi);
        const z = radius * Math.sin(th) * Math.sin(phi);
        pos.push(x, y, z);
        const l = Math.hypot(x, y, z) || 1;
        nor.push(x / l, y / l, z / l);
      }
    }
    for (let j = 0; j < heightSegments; j++)
      for (let i = 0; i < widthSegments; i++) {
        const a = j * (widthSegments + 1) + i, b = a + widthSegments + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    Object.assign(this, indexedGeo(pos, nor, idx,
      { radius, widthSegments, heightSegments }));
  }
}
class CylinderGeometry extends BufferGeometry {
  constructor(radiusTop = 1, radiusBottom = 1, height = 1,
    radialSegments = 12, heightSegments = 1) {
    super();
    const pos = [], nor = [], idx = [];
    for (let j = 0; j <= heightSegments; j++) {
      const t = j / heightSegments;
      const r = radiusBottom + (radiusTop - radiusBottom) * t;
      const y = -height / 2 + height * t;
      for (let i = 0; i <= radialSegments; i++) {
        const a = i / radialSegments * Math.PI * 2;
        pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
        nor.push(Math.sin(a), 0, Math.cos(a));
      }
    }
    for (let j = 0; j < heightSegments; j++)
      for (let i = 0; i < radialSegments; i++) {
        const a = j * (radialSegments + 1) + i, b = a + radialSegments + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    for (const [r, y, ny] of [[radiusTop, height / 2, 1],
      [radiusBottom, -height / 2, -1]]) {
      const center = pos.length / 3;
      pos.push(0, y, 0); nor.push(0, ny, 0);
      for (let i = 0; i <= radialSegments; i++) {
        const a = i / radialSegments * Math.PI * 2;
        pos.push(Math.sin(a) * r, y, Math.cos(a) * r); nor.push(0, ny, 0);
      }
      for (let i = 0; i < radialSegments; i++)
        if (ny > 0) idx.push(center, center + 1 + i, center + 2 + i);
        else idx.push(center, center + 2 + i, center + 1 + i);
    }
    Object.assign(this, indexedGeo(pos, nor, idx,
      { radiusTop, radiusBottom, height, radialSegments, heightSegments }));
  }
}
class IcosahedronGeometry extends BufferGeometry {
  constructor(radius = 1, detail = 0) {
    super();
    const t = (1 + Math.sqrt(5)) / 2;
    let verts = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
      .map(v => { const l = Math.hypot(...v);
        return v.map(x => x / l * radius); });
    let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const mid = (a, b) => {
      const m = a.map((x, i) => (x + b[i]) / 2);
      const l = Math.hypot(...m) || 1;
      return m.map(x => x / l * radius);
    };
    for (let d = 0; d < detail; d++) {
      const next = [];
      for (const [a, b, c] of faces) {
        const ab = verts.length; verts.push(mid(verts[a], verts[b]));
        const bc = verts.length; verts.push(mid(verts[b], verts[c]));
        const ca = verts.length; verts.push(mid(verts[c], verts[a]));
        next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
      }
      faces = next;
    }
    const pos = [], nor = [];
    for (const f of faces) for (const vi of f) {
      pos.push(...verts[vi]);
      const l = Math.hypot(...verts[vi]) || 1;
      nor.push(...verts[vi].map(x => x / l));
    }
    this.setAttribute('position', new BufferAttribute(pos, 3));
    this.setAttribute('normal', new BufferAttribute(nor, 3));
    this.parameters = { radius, detail };
  }
}
class Object3D {
  constructor() {
    this.children = []; this.userData = {}; this.name = '';
    this.position = new Vector3(); this.rotation = new Euler();
    this.scale = new Vector3(1, 1, 1); this.visible = true;
    this.renderOrder = 0; this.frustumCulled = true;
    this.castShadow = false; this.receiveShadow = false;
    this.matrix = new Matrix4();
  }
  add(...cs) { this.children.push(...cs); return this; }
  updateMatrix() {
    this.matrix.compose(this.position,
      new Quaternion().setFromEuler(this.rotation), this.scale);
  }
}
class Mesh extends Object3D {
  constructor(geometry, material) {
    super(); this.geometry = geometry; this.material = material; }
}
class InstancedMesh extends Object3D {
  constructor(geometry, material, count) {
    super(); this.geometry = geometry; this.material = material;
    this.count = count; this.matrices = []; this.colors = [];
  }
  setMatrixAt(i, m) { this.matrices[i] = { elements: [...m.elements] }; }
  setColorAt(i, c) { this.colors[i] = c.clone(); }
}
class Material {
  constructor(opts = {}) {
    Object.assign(this, opts); this.disposed = false;
    if (typeof this.color === 'number' && this.isBasic)
      this.color = new Color(this.color);
  }
  dispose() { this.disposed = true; }
}
class ShaderMaterial extends Material {}
class MeshPhysicalMaterial extends Material {}
class MeshStandardMaterial extends Material {}
class MeshBasicMaterial extends Material { constructor(o) {
  super({ ...o, isBasic: true }); } }
class Reflector extends Mesh {
  constructor(geometry, opts) { super(geometry, null); this.opts = opts; }
}
const THREE = {
  Vector2, Vector3, Euler, Quaternion, Matrix3, Matrix4, Color,
  BufferAttribute, Float32BufferAttribute: BufferAttribute, BufferGeometry,
  PlaneGeometry, SphereGeometry, CylinderGeometry, IcosahedronGeometry,
  Object3D, Group: Object3D, Mesh, InstancedMesh,
  ShaderMaterial, MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial,
  BackSide: 1, DoubleSide: 2, AdditiveBlending: 3,
};

// ---- helpers/gradient-sky ----
{
  ok('gradient-sky alias identity', makeGradientSky === gradientSky);
  const sky = gradientSky(THREE);
  ok('gradient-sky sphere shell', sky.geometry.parameters.radius === 90
    && sky.geometry.parameters.widthSegments === 32
    && sky.geometry.parameters.heightSegments === 16);
  ok('gradient-sky material flags', sky.material.side === THREE.BackSide
    && sky.material.depthWrite === false && sky.material.fog === false);
  const u = sky.material.uniforms.uSun.value;
  const raw = [-.62, .2, -.8], rl = Math.hypot(...raw);
  ok('gradient-sky default sun normalized analytic',
    vecNear([u.x, u.y, u.z], raw.map(x => x / rl), 1e-12));
  const u2 = gradientSky(THREE, [0, 3, 4]).material.uniforms.uSun.value;
  ok('gradient-sky sun 3-4-5 exact', vecNear([u2.x, u2.y, u2.z], [0, .6, .8]));
  const u3 = gradientSky(THREE, [5, 0, 0]).material.uniforms.uSun.value;
  const u4 = gradientSky(THREE, [1, 0, 0]).material.uniforms.uSun.value;
  ok('gradient-sky sun scale invariant',
    vecNear([u3.x, u3.y, u3.z], [u4.x, u4.y, u4.z])
    && vecNear([u3.x, u3.y, u3.z], [1, 0, 0]));
  const frag = sky.material.fragmentShader;
  ok('gradient-sky shader sun disc + bands',
    frag.includes('pow(s,700.)') && frag.includes('smoothstep(.25,.75,h)')
    && frag.includes('smoothstep(-.35,-.02,h)'));
  ok('gradient-sky distinct instances',
    gradientSky(THREE) !== sky
    && gradientSky(THREE).material !== sky.material);
}

// ---- helpers/reflector ----
{
  ok('reflector alias identity', makeReflectorPool === reflectorPool);
  const r = reflectorPool(THREE, Reflector, 10, 6);
  ok('reflector geometry dims', r.geometry.parameters.width === 10
    && r.geometry.parameters.height === 6);
  ok('reflector opts defaults', r.opts.clipBias === .003
    && r.opts.textureWidth === 512 && r.opts.textureHeight === 512
    && r.opts.color === 0x5f7684);
  ok('reflector laid flat', r.rotation.x === -Math.PI / 2);
  const r2 = reflectorPool(THREE, Reflector, 6, 10, 0x112233);
  ok('reflector w/d not symmetric + color passthrough',
    r2.geometry.parameters.width === 6
    && r2.geometry.parameters.height === 10 && r2.opts.color === 0x112233);
  const big = reflectorPool(THREE, Reflector, 1000, 1000);
  ok('reflector texture size invariant to pool size',
    big.opts.textureWidth === 512 && big.opts.textureHeight === 512);
}

// ---- materials 三库通用不变量 ----
function materialTable(name, table, expectKeys, { skyV = false } = {}) {
  const means = {};
  ok(`${name} keys exact`,
    JSON.stringify(Object.keys(table)) === JSON.stringify(expectKeys));
  const N = 16;
  for (const [k, e] of Object.entries(table)) {
    let rangeOk = true, wrapU = 0, wrapV = 0, hMin = 9, hMax = -9;
    const tintMean = [0, 0, 0];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const u = (i + .5) / N, v = (j + .5) / N, h = e.height(u, v, 3), c = e.tint(u, v, 3);
      if (!(h >= 0 && h <= 1) || c.length !== 3
        || c.some(x => !(x >= 0 && x <= 1))) rangeOk = false;
      hMin = Math.min(hMin, h); hMax = Math.max(hMax, h);
      c.forEach((x, ch) => tintMean[ch] += x / (N * N));
    }
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const d3 = (a, b) => Math.max(...a.map((x, ch) => Math.abs(x - b[ch])));
      wrapU = Math.max(wrapU, d3(e.tint(0, t, 3), e.tint(1, t, 3)),
        Math.abs(e.height(0, t, 3) - e.height(1, t, 3)));
      wrapV = Math.max(wrapV, d3(e.tint(t, 0, 3), e.tint(t, 1, 3)),
        Math.abs(e.height(t, 0, 3) - e.height(t, 1, 3)));
    }
    const fieldsOk = typeof e.zh === 'string' && e.zh.length > 0
      && Array.isArray(e.keywords) && e.keywords.length >= 3
      && Number.isInteger(e.color) && e.color >= 0 && e.color <= 0xffffff
      && e.roughness >= 0 && e.roughness <= 1
      && e.metalness >= 0 && e.metalness <= 1
      && e.envMapIntensity >= 0 && e.normalScale >= 0
      && e.roughBase === e.roughness && e.roughAmp >= 0
      && ['cavity-rough', 'cavity-smooth'].includes(e.roughMode)
      && typeof e.note === 'string' && e.note.length > 0;
    ok(`${name}.${k} fields`, fieldsOk);
    ok(`${name}.${k} height/tint in [0,1]`, rangeOk);
    ok(`${name}.${k} height not constant`, hMax - hMin > .01);
    ok(`${name}.${k} u-periodic seam exact`, wrapU <= 1e-9);
    if (skyV && k === 'sky')
      ok(`${name}.sky v non-periodic by design (negative)`, wrapV > .5);
    else ok(`${name}.${k} v-periodic seam exact`, wrapV <= 1e-9);
    ok(`${name}.${k} deterministic same seed`,
      e.height(.31, .47, 5) === e.height(.31, .47, 5)
      && vecNear(e.tint(.31, .47, 5), e.tint(.31, .47, 5), 0));
    means[k] = tintMean;
  }
  return means;
}

// ---- materials/built ----
{
  const builtMeans = materialTable('built', BUILT, ['wall', 'brick',
    'tile', 'concrete', 'asphalt', 'marble', 'metal', 'rust', 'glass',
    'plastic', 'rubber', 'ceramic']);
  // tint 是 albedo 本身: 均值应接近 color 兜底色
  for (const [k, e] of Object.entries(BUILT)) {
    const col = [((e.color >> 16) & 255) / 255,
      ((e.color >> 8) & 255) / 255, (e.color & 255) / 255];
    ok(`built.${k} tint mean approx color`,
      builtMeans[k].every((x, ch) => Math.abs(x - col[ch]) < .13));
  }
  ok('built metal only full metalness', BUILT.metal.metalness === 1
    && BUILT.rust.metalness === .15
    && Object.entries(BUILT).every(([k, e]) =>
      k === 'metal' || k === 'rust' || e.metalness === 0));
  ok('built glass transmission physical', BUILT.glass.physical.transmission === 1
    && BUILT.glass.physical.ior === 1.5
    && BUILT.glass.roughness < BUILT.ceramic.roughness);
  // 砖面中心高、灰缝低;砖面红度差 >> 灰缝
  const bhC = BUILT.brick.height(.125, .0625, 0);
  const bhM = BUILT.brick.height(0, .0625, 0);
  const btC = BUILT.brick.tint(.125, .0625, 0);
  const btM = BUILT.brick.tint(0, .0625, 0);
  ok('built brick face above mortar', bhC - bhM > .3);
  ok('built brick face redder than mortar',
    (btC[0] - btC[2]) > (btM[0] - btM[2]) + .2);
  ok('built tile ridge above groove',
    BUILT.tile.height(.0625, .5, 0) - BUILT.tile.height(0, .5, 0) > .3);
  const cer = BUILT.tile.variants.ceramicTile;
  ok('built ceramicTile variant smoother + clearcoat',
    cer.roughness === .22 && cer.roughness < BUILT.tile.roughness
    && cer.physical.clearcoat === .6
    && cer.height(.125, .125, 0) - cer.height(0, .125, 0) > .4);
  const mv = BUILT.metal.variants;
  ok('built metal F0 variants', Object.keys(mv).length === 8
    && mv.chrome.roughness === .06 && mv.iron.roughness === .55
    && mv.chrome.roughness < mv.gold.roughness
    && mv.gold.color === 0xd9a441);
  // 锈掩码: metalness 掩码与锈色同源 —— 掩码低处更锈(红>蓝差大)
  let lo = null, hi = null;
  for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) {
    const u = i / 40, v = j / 40, m = BUILT.rust.masks.metalness(u, v, 2);
    if (!lo || m < lo.m) lo = { m, u, v };
    if (!hi || m > hi.m) hi = { m, u, v };
  }
  const rustyTint = BUILT.rust.tint(lo.u, lo.v, 2);
  const bareTint = BUILT.rust.tint(hi.u, hi.v, 2);
  ok('built rust mask spans bare..rust',
    lo.m < .05 && hi.m > .95
    && (rustyTint[0] - rustyTint[2]) > (bareTint[0] - bareTint[2]) + .1);
  // 玻璃近乎全平 vs 砖起伏(负对照)
  const range = e => {
    let mn = 9, mx = -9;
    for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) {
      const h = e.height(i / 24, j / 24, 1);
      mn = Math.min(mn, h); mx = Math.max(mx, h);
    }
    return mx - mn;
  };
  ok('built glass flatter than brick (negative)',
    range(BUILT.glass) < .05 && range(BUILT.brick) > .4);
  ok('built seed changes texture',
    BUILT.wall.height(.3, .4, 0) !== BUILT.wall.height(.3, .4, 7));
}

// ---- materials/nature ----
{
  const means = materialTable('nature', NATURE, ['sky', 'grass', 'ice',
    'snow', 'water', 'leaf', 'sand', 'mud', 'stone', 'wood'],
    { skyV: true });
  ok('nature all dielectric metalness 0',
    Object.values(NATURE).every(e => e.metalness === 0));
  ok('nature ior water/ice analytic',
    NATURE.water.physical.ior === 1.33 && NATURE.ice.physical.ior === 1.31
    && NATURE.water.physical.transmission === .85);
  // sky 解析端点: v=0 云密度窗为 0 -> 纯地平色; v=1 纯天顶色
  ok('nature sky horizon/zenith exact',
    vecNear(NATURE.sky.tint(.3, 0, 2), [.98, .82, .62], 1e-12)
    && vecNear(NATURE.sky.tint(.3, 1, 2), [.16, .34, .66], 1e-9)
    && NATURE.sky.height(.3, 0, 2) === 0
    && near(NATURE.sky.height(.3, 1, 2), 0, 1e-9));
  ok('nature sky cloud mid-sky present',
    Math.max(...Array.from({ length: 50 },
      (_, i) => NATURE.sky.height(i / 50, .5, 2))) > .5);
  ok('nature sky non-PBR flags', NATURE.sky.envMapIntensity === 0
    && NATURE.sky.normalScale === 0 && NATURE.sky.roughness === 1
    && NATURE.sky.special === 'sky' && NATURE.sky.roughAmp === 0
    && Object.entries(NATURE).every(([k, e]) => k === 'sky' || e.roughAmp > 0));
  ok('nature tint hue ordering', means.grass[1] > means.grass[0]
    && means.grass[1] > means.grass[2]
    && means.sand[0] > means.sand[2] && means.ice[2] > means.ice[0]
    && means.snow.every(x => x > .8) && means.mud[0] < .35);
  ok('nature grass/leaf double side + translucency',
    NATURE.grass.side === 'double' && NATURE.leaf.side === 'double'
    && NATURE.grass.translucency.amount === .35
    && NATURE.leaf.translucency.amount === .5
    && NATURE.stone.side === undefined);
  ok('nature roughness ordering water<snow',
    NATURE.water.roughness === .08
    && NATURE.water.roughness < NATURE.ice.roughness
    && NATURE.ice.roughness < NATURE.snow.roughness);
}

// ---- materials/organic ----
{
  const means = materialTable('organic', ORGANIC, ['fabric', 'skin',
    'hair', 'fur', 'leather', 'paper', 'feather', 'bone', 'shell',
    'wax']);
  ok('organic all dielectric', Object.values(ORGANIC)
    .every(e => e.metalness === 0));
  // tint 是乘子语义: 均值高(只压暗), 与 nature 绝对色不同
  ok('organic tint multiplier means high',
    Object.values(means).every(m => m.every(x => x > .65))
    && means.paper[0] > means.fur[0]);
  ok('organic fabric saturation guard + tent variant',
    ORGANIC.fabric.saturationGuard === true
    && vecNear(ORGANIC.fabric.variants.tent.tileMeters, [.9, .9], 0));
  // 帐篷缝沟: u=0 缝处高度/明度低于面板中部(沿 v 平均)
  let seamH = 0, offH = 0, seamT = 0, offT = 0, shaft = 0, mid = 0;
  for (let j = 0; j < 40; j++) {
    const v = j / 40, tent = ORGANIC.fabric.variants.tent;
    seamH += tent.height(0, v, 1); offH += tent.height(.5, v, 1);
    seamT += tent.tint(0, v, 1)[0]; offT += tent.tint(.5, v, 1)[0];
    shaft += ORGANIC.feather.height(0, v, 1);
    mid += ORGANIC.feather.height(.25, v, 1);
  }
  ok('organic tent seam groove darker/lower',
    seamH / 40 < offH / 40 - .1 && seamT < offT);
  ok('organic feather shaft at seam raised', shaft / 40 > mid / 40 + .1);
  ok('organic iridescence shell>feather',
    ORGANIC.shell.physical.iridescence === .9
    && ORGANIC.feather.physical.iridescence === .3
    && vecNear(ORGANIC.shell.physical.iridescenceThicknessRange,
      [120, 480], 0));
  ok('organic hair anisotropy + fur sheen full',
    ORGANIC.hair.physical.anisotropy === .7
    && ORGANIC.fur.physical.sheen === 1
    && ORGANIC.skin.normalScale < ORGANIC.leather.normalScale);
}

// ---- materials/presets/water-curtain ----
{
  ok('water-curtain alias identity', makeWaterCurtainMaterial === fallMat);
  const uT = { value: 0 };
  const m = fallMat(THREE, uT);
  ok('water-curtain flags', m.transparent === true
    && m.depthWrite === false && m.side === THREE.DoubleSide);
  ok('water-curtain uniforms defaults + uT identity',
    m.uniforms.uT === uT && m.uniforms.uSpeed.value === 1
    && m.uniforms.uAlpha.value === 1);
  const m2 = fallMat(THREE, uT, 2.5, .4);
  ok('water-curtain speed/alpha passthrough',
    m2.uniforms.uSpeed.value === 2.5 && m2.uniforms.uAlpha.value === .4
    && m2 !== m && m2.uniforms.uT === uT);
  ok('water-curtain shader streaks + edge fade',
    m.fragmentShader.includes('floor(vUv.x*90.)')
    && m.fragmentShader.includes('smoothstep(0.,.12,vUv.x)')
    && m.fragmentShader.includes('uT*uSpeed'));
}

// ---- materials/presets/water ----
{
  ok('water alias identity', makeWaterPool === waterPool);
  const g = waterPool(THREE, Reflector);
  ok('water group two layers reflector first', g.children.length === 2
    && g.children[0] instanceof Reflector
    && g.children[1] instanceof Mesh);
  const [r, tint] = g.children;
  ok('water default dims 34x13 both layers',
    r.geometry.parameters.width === 34
    && r.geometry.parameters.height === 13
    && tint.geometry.parameters.width === 34
    && tint.geometry.parameters.height === 13);
  ok('water reflector opts', r.opts.color === 0x5f7684
    && r.opts.clipBias === .003 && r.opts.textureWidth === 512);
  ok('water tint physical layer above reflector',
    tint.material instanceof MeshPhysicalMaterial
    && tint.material.color === 0x14303e
    && tint.material.transparent === true
    && tint.material.opacity === .42
    && tint.material.roughness === .08
    && tint.material.envMapIntensity === 1.4
    && tint.position.y === .03 && r.position.y === 0);
  ok('water both laid flat', r.rotation.x === -Math.PI / 2
    && tint.rotation.x === -Math.PI / 2);
  const g2 = waterPool(THREE, Reflector, 8, 5);
  ok('water custom dims propagate',
    g2.children.every(c => c.geometry.parameters.width === 8
      && c.geometry.parameters.height === 5));
}

// ---- systems/aim-casting ----
{
  const aim = makeAimIndicator(THREE);
  const mesh = aim.group.children[0];
  ok('aim defaults uniforms', aim.uniforms.uShaftW.value === .42
    && aim.uniforms.uHeadLen.value === .9
    && aim.uniforms.uHeadW.value === 1.1
    && aim.uniforms.uStart.value === .35
    && aim.uniforms.uReveal.value === 0
    && aim.uniforms.uColor.value.r === 0x53 / 255);
  ok('aim initial hidden + mesh flags', aim.group.visible === false
    && mesh.rotation.x === -Math.PI / 2 && mesh.renderOrder === 5
    && mesh.frustumCulled === false
    && mesh.material.blending === THREE.AdditiveBlending
    && mesh.material.transparent === true
    && mesh.material.depthWrite === false
    && mesh.material.side === THREE.DoubleSide);
  ok('aim shader SDF + hatch invalid',
    mesh.material.fragmentShader.includes('sdTri')
    && mesh.material.fragmentShader.includes('fwidth(d)')
    && mesh.material.fragmentShader.includes('uInvalid'));
  aim.update({ distance: 5, yaw: .3, valid: true }, 1, 2, { x: 1, z: 2 });
  ok('aim update placement analytic',
    aim.group.visible === true
    && vecNear([aim.group.position.x, aim.group.position.y,
      aim.group.position.z], [1, .03, 2])
    && aim.group.rotation.y === .3
    && aim.uniforms.uLength.value === 5
    && near(aim.uniforms.uSize.value.x, 1.9)
    && near(aim.uniforms.uSize.value.y, 6.2)
    && near(aim.uniforms.uOrigin.value.x, -.95)
    && aim.uniforms.uOrigin.value.y === -.6
    && near(mesh.scale.x, 1.9) && near(mesh.scale.y, 6.2)
    && mesh.position.z === -2.5
    && aim.uniforms.uInvalid.value === 0
    && aim.uniforms.uTime.value === 2);
  aim.update({ distance: 5, yaw: 0, valid: false }, 1, 3);
  ok('aim invalid flag + default origin',
    aim.uniforms.uInvalid.value === 1
    && aim.group.position.x === 0 && aim.group.position.z === 0);
  aim.update({ distance: .05, yaw: 0, valid: true }, .001, 0);
  ok('aim boundary length clamp + reveal threshold',
    aim.uniforms.uLength.value === .2 && aim.group.visible === false);
  aim.update({ distance: 3, yaw: 0, valid: true }, .002, 0);
  ok('aim reveal just above threshold visible', aim.group.visible === true);
  const wide = makeAimIndicator(THREE, { shaftWidth: 2, headWidth: 1 });
  wide.update({ distance: 4, yaw: 0, valid: true }, 1, 0);
  ok('aim quad width follows wider of shaft/head',
    near(wide.uniforms.uSize.value.x, 2.8));
  aim.dispose();
  ok('aim dispose', mesh.geometry.disposed && mesh.material.disposed);

  const zone = makeZoneIndicator(THREE);
  const [disc, ring] = zone.group.children;
  ok('zone defaults', zone.group.visible === false
    && zone.uniforms.uRadius.value === 2
    && zone.uniforms.uThickness.value === .34
    && zone.uniforms.uSnap.value === 1
    && disc.renderOrder === 5 && ring.renderOrder === 5);
  const rp = ring.geometry.attributes.position;
  ok('zone reach ring strip counts', rp.count === 129 * 2
    && ring.geometry.index.length === 128 * 6);
  let ringOk = true;
  for (let i = 0; i < rp.count; i++) {
    const rad = Math.hypot(rp.getX(i), rp.getZ(i));
    if (!near(rad, i % 2 === 0 ? 1 : .985, 1e-6) || rp.getY(i) !== 0)
      ringOk = false;
  }
  ok('zone ring radii outer 1 inner .985', ringOk);
  ok('zone shader band inward + snap visual only',
    disc.material.fragmentShader.includes('outer=uRadius*uSnap')
    && disc.material.fragmentShader.includes('inner=max(0.0,outer-uThickness)'));
  zone.update({ target: { x: 3, z: 4 }, zoneRadius: 2, range: 7,
    valid: true }, 1, 1.5, { x: 1, z: 1 }, 1.1);
  ok('zone update analytic',
    zone.group.visible === true
    && vecNear([disc.position.x, disc.position.z], [2, 3])
    && near(disc.scale.x, 5.2) && near(zone.uniforms.uSize.value.x, 5.2)
    && zone.uniforms.uRadius.value === 2
    && zone.uniforms.uSnap.value === 1.1
    && ring.scale.x === 7
    && vecNear([zone.group.position.x, zone.group.position.y,
      zone.group.position.z], [1, .03, 1])
    && zone.uniforms.uInvalid.value === 0);
  const validCol = { ...ring.material.color };
  zone.update({ target: { x: 0, z: 0 }, zoneRadius: 1, distance: 6,
    valid: false }, 1, 0);
  ok('zone invalid color + range falls back to distance',
    zone.uniforms.uInvalid.value === 1 && ring.scale.x === 6
    && ring.material.color.r === 0xfb / 255
    && ring.material.color.r !== validCol.r);
  zone.update({ target: { x: 0, z: 0 }, zoneRadius: 0, range: 0,
    valid: true }, 0, 0);
  ok('zone boundary radius fallback/clamp + hidden',
    zone.uniforms.uRadius.value === 1 && ring.scale.x === .1
    && zone.group.visible === false);
  zone.update({ target: { x: 0, z: 0 }, zoneRadius: .01, range: 2,
    valid: true }, 1, 0);
  ok('zone tiny radius clamped .05', zone.uniforms.uRadius.value === .05);
  zone.dispose();
  ok('zone dispose all', disc.geometry.disposed && disc.material.disposed
    && ring.geometry.disposed && ring.material.disposed);
}

// ---- systems/skybox ----
{
  ok('skybox preset keys', JSON.stringify(Object.keys(SKY_PRESETS))
    === JSON.stringify(['night', 'dawn', 'day', 'dusk']));
  const fields = ['top', 'mid', 'hor', 'low', 'disc', 'halo', 'cloudLit',
    'cloudShadow', 'afterglow'];
  for (const [k, p] of Object.entries(SKY_PRESETS)) {
    ok(`skybox preset ${k} complete ranges`,
      fields.every(f => p[f].length === 3
        && p[f].every(x => x >= 0 && x <= 1.1))
      && p.discPow > 0 && p.discGain > 0
      && p.coverage >= 0 && p.coverage <= 1
      && p.cloudAlpha >= 0 && p.cloudAlpha <= 1
      && p.stars >= 0 && p.stars <= 1
      && p.milkyWay >= 0 && p.milkyWay <= 1);
  }
  ok('skybox stars night>day zero',
    SKY_PRESETS.night.stars === 1 && SKY_PRESETS.day.stars === 0
    && SKY_PRESETS.day.milkyWay === 0
    && SKY_PRESETS.dusk.stars > SKY_PRESETS.dawn.stars);
  ok('skybox skyPreset identity + unknown throws',
    skyPreset('night') === SKY_PRESETS.night
    && throws(() => skyPreset('bogus')));
  ok('skybox sunDirection analytic axes',
    vecNear(sunDirection(0, 0), [0, 0, -1])
    && vecNear(sunDirection(90, 0), [1, 0, 0], 1e-12)
    && vecNear(sunDirection(-90, 0), [-1, 0, 0], 1e-12)
    && vecNear(sunDirection(0, 90), [0, 1, 0], 1e-12)
    && vecNear(sunDirection(37, -90), [0, -1, 0], 1e-12));
  let unitOk = true, monoOk = true, prevY = -2;
  for (let el = -80; el <= 80; el += 10) {
    const d = sunDirection(123, el);
    if (!near(Math.hypot(...d), 1, 1e-12)) unitOk = false;
    if (d[1] <= prevY) monoOk = false;
    prevY = d[1];
  }
  ok('skybox sunDirection unit + elevation monotonic', unitOk && monoOk);
  ok('skybox sunDirection azimuth periodic',
    vecNear(sunDirection(30, 20), sunDirection(390, 20), 1e-12));

  const sky = makeSkybox(THREE);
  ok('skybox default shell', sky.geometry.parameters.radius === 400
    && sky.geometry.parameters.widthSegments === 48
    && sky.renderOrder === -10 && sky.frustumCulled === false
    && sky.name === 'skybox'
    && sky.material.side === THREE.BackSide
    && sky.material.depthWrite === false && sky.material.fog === false);
  const un = sky.material.uniforms;
  ok('skybox uniforms from night preset',
    vecNear([un.uTop.value.x, un.uTop.value.y, un.uTop.value.z],
      SKY_PRESETS.night.top, 0)
    && un.uStars.value === 1 && un.uMilky.value === .5
    && un.uCoverage.value === .52 && un.uTime.value === 0
    && near(un.uSun.value.length(), 1, 1e-12));
  ok('skybox userData uniforms identity + setTime',
    sky.userData.uniforms === un);
  sky.userData.setTime(4.5);
  ok('skybox setTime drives uTime', un.uTime.value === 4.5);
  const day = makeSkybox(THREE, 'day', { radius: 100, time: 2,
    sunDir: [0, 1, 0], overrides: { coverage: .9 } });
  ok('skybox day + overrides applied, preset unmutated',
    day.geometry.parameters.radius === 100
    && day.material.uniforms.uStars.value === 0
    && day.material.uniforms.uCoverage.value === .9
    && day.material.uniforms.uCloudAlpha.value
      === SKY_PRESETS.day.cloudAlpha
    && SKY_PRESETS.day.coverage === .5
    && vecNear([day.material.uniforms.uSun.value.x,
      day.material.uniforms.uSun.value.y,
      day.material.uniforms.uSun.value.z], [0, 1, 0]));
  ok('skybox unknown preset throws (negative)',
    throws(() => makeSkybox(THREE, 'bogus')));
  const frag = sky.material.fragmentShader;
  ok('skybox shader order stars<clouds<disc + linear out',
    frag.indexOf('uStars >') < frag.indexOf('fbm 云层')
    && frag.indexOf('fbm 云层') < frag.indexOf('uDisc * pow')
    && frag.includes('pow(max(c, vec3(0.)), vec3(2.2))'));
}

// ---- systems/vegetation-system 纯核 ----
{
  const r1 = seededRng(42), r2 = seededRng(42), r3 = seededRng(43);
  const s1 = Array.from({ length: 100 }, () => r1());
  const s2 = Array.from({ length: 100 }, () => r2());
  ok('veg rng deterministic + range',
    vecNear(s1, s2, 0) && s1.every(x => x >= 0 && x < 1));
  ok('veg rng seed sensitivity', r3() !== s1[0]);
  const rMean = seededRng(7);
  let sum = 0; const M = 10000;
  for (let i = 0; i < M; i++) sum += rMean();
  ok('veg rng mean approx .5', Math.abs(sum / M - .5) < .02);
  ok('veg rng seed 0 / negative finite',
    Number.isFinite(seededRng(0)()) && Number.isFinite(seededRng(-1)()));

  ok('veg densityAt endpoints + midpoint analytic',
    densityAt(0, 2, 10) === 1 && densityAt(2, 2, 10) === 1
    && densityAt(10, 2, 10) === .12 && densityAt(99, 2, 10) === .12
    && near(densityAt(6, 2, 10), .56, 1e-12)
    && densityAt(-5, 2, 10) === 1
    && densityAt(10, 2, 10, .3) === .3);
  let mono = true, prev = 2;
  for (let d = 0; d <= 12; d += .5) {
    const v = densityAt(d, 2, 10);
    if (v > prev + 1e-12) mono = false;
    prev = v;
  }
  ok('veg densityAt monotonic nonincreasing', mono);

  const area = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };
  const placed = scatterPlacements({ count: 120, area, seed: 5,
    minDist: .4 });
  ok('veg scatter count + bounds + ranges', placed.length === 120
    && placed.every(p => p.x >= -10 && p.x <= 10 && p.z >= -10
      && p.z <= 10 && p.scale >= .8 && p.scale <= 1.25
      && p.rotY >= 0 && p.rotY < Math.PI * 2
      && p.tint >= 0 && p.tint < 1));
  let minOk = true;
  for (let i = 0; i < placed.length; i++)
    for (let j = i + 1; j < placed.length; j++)
      if (Math.hypot(placed[i].x - placed[j].x,
        placed[i].z - placed[j].z) < .4 - 1e-9) minOk = false;
  ok('veg scatter minDist pairwise', minOk);
  const again = scatterPlacements({ count: 120, area, seed: 5,
    minDist: .4 });
  ok('veg scatter deterministic deep equal',
    JSON.stringify(placed) === JSON.stringify(again));
  ok('veg scatter seed sensitivity',
    JSON.stringify(scatterPlacements({ count: 10, area, seed: 6 }))
      !== JSON.stringify(scatterPlacements({ count: 10, area, seed: 5 })));
  ok('veg scatter mask all zero empty (negative)',
    scatterPlacements({ count: 10, area, maskFn: () => 0 }).length === 0);
  ok('veg scatter density zero empty (negative)',
    scatterPlacements({ count: 10, area, densityFn: () => 0 }).length === 0);
  const half = scatterPlacements({ count: 60, area, seed: 3,
    maskFn: x => x < 0 ? 1 : 0 });
  ok('veg scatter mask half-plane', half.length === 60
    && half.every(p => p.x < 0));
  const biased = scatterPlacements({ count: 200, area, seed: 9,
    minDist: .1, densityFn: x => x < 0 ? 1 : .05 });
  ok('veg scatter density bias toward dense side',
    biased.filter(p => p.x < 0).length / biased.length > .8);
  ok('veg scatter impossible minDist terminates short',
    scatterPlacements({ count: 50,
      area: { minX: 0, maxX: 1, minZ: 0, maxZ: 1 },
      minDist: 10 }).length === 1);
  ok('veg scatter count 0 + custom scaleRange',
    scatterPlacements({ count: 0, area }).length === 0
    && scatterPlacements({ count: 20, area, scaleRange: [2, 2] })
      .every(p => p.scale === 2));
}

// ---- systems/vegetation-system 几何件 ----
function geoStats(g) {
  const p = g.attributes.position, n = g.attributes.normal,
    c = g.attributes.color;
  let minY = 1e9, maxY = -1e9, maxR = 0, finite = true, unitN = true;
  const colors = new Set();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (![x, y, z].every(Number.isFinite)) finite = false;
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    maxR = Math.max(maxR, Math.hypot(x, z));
    if (Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) > 1e-3)
      unitN = false;
    colors.add([c.getX(i), c.getY(i), c.getZ(i)]
      .map(v => v.toFixed(3)).join(','));
  }
  return { count: p.count, minY, maxY, maxR, finite, unitN,
    colorKinds: colors.size,
    attrsOk: n.count === p.count && c.count === p.count
      && p.count % 3 === 0 };
}
{
  ok('veg kinds registry identity',
    JSON.stringify(Object.keys(VEGETATION_KINDS)) === JSON.stringify(
      ['flower', 'shrub', 'broadleaf', 'conifer', 'willow', 'lily', 'reed'])
    && VEGETATION_KINDS.flower === flowerGeometry
    && VEGETATION_KINDS.reed === reedGeometry);
  const geos = {
    flower: flowerGeometry(THREE, { seed: 2 }),
    shrub: shrubGeometry(THREE, { seed: 2, bloom: 0xf2c94c }),
    broadleaf: broadleafGeometry(THREE, { seed: 2 }),
    conifer: coniferGeometry(THREE, { seed: 2 }),
    willow: willowGeometry(THREE, { seed: 2 }),
    lily: lilyGeometry(THREE, { seed: 2 }),
    reed: reedGeometry(THREE, { seed: 2 }),
  };
  for (const [k, g] of Object.entries(geos)) {
    const s = geoStats(g);
    ok(`veg ${k} merged geo contract`, s.attrsOk && s.finite && s.unitN
      && s.count > 30 && s.colorKinds > 3);
  }
  const st = Object.fromEntries(Object.entries(geos)
    .map(([k, g]) => [k, geoStats(g)]));
  ok('veg heights ordering analytic bands',
    st.broadleaf.maxY > 4 && st.broadleaf.maxY < 5.6
    && st.broadleaf.minY > -.1
    && st.conifer.maxY > 5 && st.conifer.maxY < 5.8
    && st.willow.maxY > 3.8 && st.willow.minY > -.6
    && st.shrub.maxY > .8 && st.shrub.maxY < 1.5
    && st.reed.maxY > 1.3 && st.reed.maxY < 2.3
    && st.flower.maxY < .8);
  ok('veg lily flat disc radius',
    st.lily.maxY < .15 && st.lily.maxR > .35 && st.lily.maxR < .5);
  const spike = geoStats(flowerGeometry(THREE, { type: 'spike', seed: 2 }));
  const tulip = geoStats(flowerGeometry(THREE, { type: 'tulip', seed: 2 }));
  ok('veg flower spike taller than daisy, tulip distinct',
    spike.maxY > st.flower.maxY + .2
    && tulip.count !== st.flower.count);
  const lilyBloom = geoStats(lilyGeometry(THREE,
    { seed: 2, bloom: 0xf6f2dc }));
  ok('veg lily bloom adds geometry + height',
    lilyBloom.count > st.lily.count && lilyBloom.maxY > st.lily.maxY);
  const a1 = shrubGeometry(THREE, { seed: 8 }).attributes.position.array;
  const a2 = shrubGeometry(THREE, { seed: 8 }).attributes.position.array;
  const a3 = shrubGeometry(THREE, { seed: 9 }).attributes.position.array;
  ok('veg geometry seed determinism/sensitivity',
    a1.length === a2.length && a1.every((x, i) => x === a2[i])
    && (a1.length !== a3.length || a1.some((x, i) => x !== a3[i])));

  // makeVegetation 分桶/实例化
  const placements = [
    { kind: 'flower', x: 0, z: 0, scale: 1, rotY: 0, tint: 0 },
    { kind: 'flower', x: 1, z: 0, scale: 2, rotY: 1, tint: 1 },
    { kind: 'flower', variant: { petal: 0xff0000 }, x: 2, z: 0 },
    { kind: 'shrub', x: 3, z: 1, scale: 1.5 },
    { kind: 'shrub', x: 4, z: 1 },
    { kind: 'lily', x: 5, z: 2 },
  ];
  const veg = makeVegetation(THREE, placements);
  ok('veg makeVegetation buckets by kind+variant',
    veg.children.length === 4
    && veg.userData.stats.placements === 6
    && veg.userData.stats.buckets === 4);
  const expectTris = veg.children.reduce(
    (s, m) => s + m.geometry.attributes.position.count / 3 * m.count, 0);
  ok('veg makeVegetation tris accounting',
    veg.userData.stats.tris === expectTris && expectTris > 0
    && veg.children.reduce((s, m) => s + m.count, 0) === 6);
  const flowerMesh = veg.children.find(m => m.count === 2
    && m.geometry === veg.children[0].geometry);
  const e0 = flowerMesh.matrices[0].elements;
  const e1 = flowerMesh.matrices[1].elements;
  ok('veg instance matrix translation+scale',
    vecNear([e0[3], e0[7], e0[11]], [0, 0, 0])
    && vecNear([e1[3], e1[7], e1[11]], [1, 0, 0])
    && near(Math.hypot(e1[0], e1[4], e1[8]), 2, 1e-9));
  ok('veg instance tint extremes differ',
    flowerMesh.colors[0].g !== flowerMesh.colors[1].g);
  const lilyMesh = veg.children[veg.children.length - 1];
  ok('veg castShadow except lily, receive all',
    veg.children.slice(0, -1).every(m => m.castShadow === true)
    && lilyMesh.castShadow === false
    && veg.children.every(m => m.receiveShadow === true));
  ok('veg shared material contract',
    veg.children.every(m => m.material === veg.children[0].material)
    && veg.children[0].material.vertexColors === true
    && veg.children[0].material.flatShading === true
    && veg.children[0].material.roughness === .92
    && veg.children[0].material.side === THREE.DoubleSide);
  const noShadow = makeVegetation(THREE, placements,
    { castShadow: false });
  ok('veg castShadow opt off',
    noShadow.children.every(m => m.castShadow === false));
  const empty = makeVegetation(THREE, []);
  ok('veg empty placements', empty.children.length === 0
    && empty.userData.stats.tris === 0
    && empty.userData.stats.placements === 0);
  ok('veg unknown kind throws (negative)',
    throws(() => makeVegetation(THREE, [{ kind: 'bogus', x: 0, z: 0 }])));

  // bambooGeo 竹节隆起解析: 半径比 ∈[1,1.09], 两端比=1, 节处>1.05
  const bamboo = bambooGeo(THREE);
  ok('veg bamboo params', bamboo.parameters.radiusTop === .66
    && bamboo.parameters.radiusBottom === 1
    && bamboo.parameters.radialSegments === 8
    && bamboo.parameters.heightSegments === 36);
  const bp = bamboo.attributes.position;
  let ratioOk = true, maxRatio = 0, yMin = 9, yMax = -9, endOk = true;
  for (let i = 0; i < bp.count; i++) {
    const y = bp.getY(i), r = Math.hypot(bp.getX(i), bp.getZ(i));
    yMin = Math.min(yMin, y); yMax = Math.max(yMax, y);
    if (r < 1e-6) continue;
    const base = 1 + (.66 - 1) * y;
    const ratio = r / base;
    if (ratio < 1 - 1e-6 || ratio > 1.09 + 1e-6) ratioOk = false;
    maxRatio = Math.max(maxRatio, ratio);
    if ((near(y, 0, 1e-9) || near(y, 1, 1e-9)) && !near(ratio, 1, 1e-6))
      endOk = false;
  }
  ok('veg bamboo node bulge analytic', ratioOk && maxRatio > 1.05
    && endOk && near(yMin, 0) && near(yMax, 1));
}

console.log(`coverage-batch-d tests total ${pass} pass ${fail} fail`);
process.exit(fail ? 1 : 0);
