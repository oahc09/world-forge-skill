// coverage-batch-c 直引单测批次C: node tests/coverage-batch-c.test.mjs
// 目标10件(覆盖清单无直引表):detail/uv-pole、detail/vegetation-audit、
// detail/water-body、forms/camel、forms/palm、forms/person、forms/pine、
// helpers/camera-table、helpers/emissive-ladder、helpers/envmap-darkband。
// 判据:解析值/不变量/边界/负对照。THREE 为本文件内 stub(向量/矩阵/曲线/
// 几何生成/实例化记录),只验几何接口契约与统计不变量,不验视觉。
// PARTIAL:单测本文件/未实渲/未独立评审,真 GPU UNVERIFIED。
import { triplanarWeights, poleStretch, inPoleZone, cubeUV, applyCubeUV,
  hidePoleRotation, seamTriangles } from '../adapters/threejs/detail/uv-pole.js';
import { clusterDensity, colorVariation, lodTier, windSway }
  from '../adapters/threejs/detail/vegetation-audit.js';
import { fresnel, depthColor, waveBands, foamCheck, waterRoughness }
  from '../adapters/threejs/detail/water-body.js';
import { camel, makeCamel } from '../adapters/threejs/forms/camel.js';
import { palm, makePalm } from '../adapters/threejs/forms/palm.js';
import { person, makePerson } from '../adapters/threejs/forms/person.js';
import { pine, makePine, applyBacklight, applyContourRim,
  makeContourShell, applyAerialPerspective, makeCrownFringe }
  from '../adapters/threejs/forms/pine.js';
import { cameraTable, makeCameraTable }
  from '../adapters/threejs/helpers/camera-table.js';
import { emissive, breathe, makeEmissive, applyBreathe }
  from '../adapters/threejs/helpers/emissive-ladder.js';
import { envTexture, makeEnvTexture }
  from '../adapters/threejs/helpers/envmap-darkband.js';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  cond ? pass++ : (fail++, console.log('FAIL', name, detail)); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const throws = fn => { try { fn(); return false; } catch { return true; } };

// ================= THREE stub =================
class Vec3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  setX(x) { this.x = x; return this; } setY(y) { this.y = y; return this; }
  setZ(z) { this.z = z; return this; }
  clone() { return new Vec3(this.x, this.y, this.z); }
  copy(v) { return this.set(v.x, v.y, v.z); }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s;
    this.z += v.z * s; return this; }
  crossVectors(a, b) { return this.set(a.y * b.z - a.z * b.y,
    a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  lengthSq() { return this.dot(this); }
  length() { return Math.sqrt(this.lengthSq()); }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
  normalize() { const l = this.length() || 1; return this.multiplyScalar(1 / l); }
  lerp(v, t) { this.x += (v.x - this.x) * t; this.y += (v.y - this.y) * t;
    this.z += (v.z - this.z) * t; return this; }
  applyQuaternion(q) {
    const { x, y, z } = this, qx = q.x, qy = q.y, qz = q.z, qw = q.w;
    const ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z,
      iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z;
    return this.set(ix * qw + iw * -qx + iy * -qz - iz * -qy,
      iy * qw + iw * -qy + iz * -qx - ix * -qz,
      iz * qw + iw * -qz + ix * -qy - iy * -qx); }
}
class Vec2 { constructor(x = 0, y = 0) { this.x = x; this.y = y; } }
class Euler {
  constructor(x = 0, y = 0, z = 0, order = 'XYZ') {
    this.x = x; this.y = y; this.z = z; this.order = order; }
  set(x, y, z, order) { this.x = x; this.y = y; this.z = z;
    if (order) this.order = order; return this; }
}
class Quat {
  constructor(x = 0, y = 0, z = 0, w = 1) {
    this.x = x; this.y = y; this.z = z; this.w = w; }
  clone() { return new Quat(this.x, this.y, this.z, this.w); }
  copy(q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; return this; }
  normalize() { const l = Math.hypot(this.x, this.y, this.z, this.w) || 1;
    this.x /= l; this.y /= l; this.z /= l; this.w /= l; return this; }
  setFromEuler(e) { // XYZ
    const c1 = Math.cos(e.x / 2), c2 = Math.cos(e.y / 2), c3 = Math.cos(e.z / 2),
      s1 = Math.sin(e.x / 2), s2 = Math.sin(e.y / 2), s3 = Math.sin(e.z / 2);
    this.x = s1 * c2 * c3 + c1 * s2 * s3;
    this.y = c1 * s2 * c3 - s1 * c2 * s3;
    this.z = c1 * c2 * s3 + s1 * s2 * c3;
    this.w = c1 * c2 * c3 - s1 * s2 * s3; return this; }
  setFromAxisAngle(axis, ang) { const s = Math.sin(ang / 2);
    this.x = axis.x * s; this.y = axis.y * s; this.z = axis.z * s;
    this.w = Math.cos(ang / 2); return this; }
  setFromUnitVectors(a, b) {
    let r = a.dot(b) + 1;
    if (r < 1e-8) { r = 0;
      if (Math.abs(a.x) > Math.abs(a.z)) { this.x = -a.y; this.y = a.x; this.z = 0; }
      else { this.x = 0; this.y = -a.z; this.z = a.y; } }
    else { this.x = a.y * b.z - a.z * b.y; this.y = a.z * b.x - a.x * b.z;
      this.z = a.x * b.y - a.y * b.x; }
    this.w = r; return this.normalize(); }
  multiply(q) { const a = this;
    const x = a.x * q.w + a.w * q.x + a.y * q.z - a.z * q.y,
      y = a.y * q.w + a.w * q.y + a.z * q.x - a.x * q.z,
      z = a.z * q.w + a.w * q.z + a.x * q.y - a.y * q.x,
      w = a.w * q.w - a.x * q.x - a.y * q.y - a.z * q.z;
    this.x = x; this.y = y; this.z = z; this.w = w; return this; }
}
class Mat4 {
  constructor() { this.elements = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; }
  clone() { const m = new Mat4(); m.elements = [...this.elements]; return m; }
  copy(m) { this.elements = [...m.elements]; return this; }
  compose(p, q, s) { const e = this.elements, { x, y, z, w } = q;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2,
      zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
    e[0] = (1 - (yy + zz)) * s.x; e[1] = (xy + wz) * s.x; e[2] = (xz - wy) * s.x; e[3] = 0;
    e[4] = (xy - wz) * s.y; e[5] = (1 - (xx + zz)) * s.y; e[6] = (yz + wx) * s.y; e[7] = 0;
    e[8] = (xz + wy) * s.z; e[9] = (yz - wx) * s.z; e[10] = (1 - (xx + yy)) * s.z; e[11] = 0;
    e[12] = p.x; e[13] = p.y; e[14] = p.z; e[15] = 1; return this; }
  makeBasis(x, y, z) { const e = this.elements;
    e[0] = x.x; e[1] = x.y; e[2] = x.z; e[3] = 0;
    e[4] = y.x; e[5] = y.y; e[6] = y.z; e[7] = 0;
    e[8] = z.x; e[9] = z.y; e[10] = z.z; e[11] = 0;
    e[12] = e[13] = e[14] = 0; e[15] = 1; return this; }
  setPosition(p) { const e = this.elements;
    e[12] = p.x; e[13] = p.y; e[14] = p.z; return this; }
  decompose(p, q, s) { const e = this.elements;
    s.set(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]),
      Math.hypot(e[8], e[9], e[10]));
    const inv = [1 / (s.x || 1), 1 / (s.y || 1), 1 / (s.z || 1)];
    const m00 = e[0] * inv[0], m01 = e[4] * inv[1], m02 = e[8] * inv[2],
      m10 = e[1] * inv[0], m11 = e[5] * inv[1], m12 = e[9] * inv[2],
      m20 = e[2] * inv[0], m21 = e[6] * inv[1], m22 = e[10] * inv[2];
    const tr = m00 + m11 + m22;
    if (tr > 0) { const t = Math.sqrt(tr + 1) * 2;
      q.w = t / 4; q.x = (m21 - m12) / t; q.y = (m02 - m20) / t; q.z = (m10 - m01) / t; }
    else if (m00 > m11 && m00 > m22) { const t = Math.sqrt(1 + m00 - m11 - m22) * 2;
      q.w = (m21 - m12) / t; q.x = t / 4; q.y = (m01 + m10) / t; q.z = (m02 + m20) / t; }
    else if (m11 > m22) { const t = Math.sqrt(1 + m11 - m00 - m22) * 2;
      q.w = (m02 - m20) / t; q.x = (m01 + m10) / t; q.y = t / 4; q.z = (m12 + m21) / t; }
    else { const t = Math.sqrt(1 + m22 - m00 - m11) * 2;
      q.w = (m10 - m01) / t; q.x = (m02 + m20) / t; q.y = (m12 + m21) / t; q.z = t / 4; }
    p.set(e[12], e[13], e[14]); return this; }
  multiplyMatrices(a, b) { const ae = [...a.elements], be = [...b.elements],
    e = this.elements;
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      e[c * 4 + r] = ae[r] * be[c * 4] + ae[4 + r] * be[c * 4 + 1]
        + ae[8 + r] * be[c * 4 + 2] + ae[12 + r] * be[c * 4 + 3];
    return this; }
  multiply(m) { return this.multiplyMatrices(this, m); }
  applyToVec(v, w = 1) { const e = this.elements, { x, y, z } = v;
    return v.set(e[0] * x + e[4] * y + e[8] * z + e[12] * w,
      e[1] * x + e[5] * y + e[9] * z + e[13] * w,
      e[2] * x + e[6] * y + e[10] * z + e[14] * w); }
}
class Color {
  constructor(c) { if (typeof c === 'number') {
      this.r = ((c >> 16) & 255) / 255; this.g = ((c >> 8) & 255) / 255;
      this.b = (c & 255) / 255; }
    else if (c instanceof Color) { this.r = c.r; this.g = c.g; this.b = c.b; }
    else { this.r = 1; this.g = 1; this.b = 1; } }
  clone() { const c = new Color(); c.r = this.r; c.g = this.g; c.b = this.b; return c; }
  copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
  lerp(c, t) { this.r += (c.r - this.r) * t; this.g += (c.g - this.g) * t;
    this.b += (c.b - this.b) * t; return this; }
  multiplyScalar(s) { this.r *= s; this.g *= s; this.b *= s; return this; }
  setScalar(s) { this.r = s; this.g = s; this.b = s; return this; }
  setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; }
  toArray() { return [this.r, this.g, this.b]; }
  getHex() { const f = v => Math.round(Math.min(1, Math.max(0, v)) * 255);
    return (f(this.r) << 16) | (f(this.g) << 8) | f(this.b); }
  setHSL(h, s, l) { h = ((h % 1) + 1) % 1;
    const f = n => { const k = (n + h * 12) % 12;
      return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    this.r = f(0); this.g = f(8); this.b = f(4); return this; }
  offsetHSL(dh, ds, dl) { const mx = Math.max(this.r, this.g, this.b),
      mn = Math.min(this.r, this.g, this.b), l = (mx + mn) / 2;
    let h = 0, s = 0; const d = mx - mn;
    if (d > 0) { s = d / (1 - Math.abs(2 * l - 1) || 1);
      if (mx === this.r) h = ((this.g - this.b) / d) % 6;
      else if (mx === this.g) h = (this.b - this.r) / d + 2;
      else h = (this.r - this.g) / d + 4; h /= 6; if (h < 0) h += 1; }
    return this.setHSL(h + dh, Math.min(1, Math.max(0, s + ds)),
      Math.min(1, Math.max(0, l + dl))); }
}
class Attr {
  constructor(array, itemSize) {
    this.array = array instanceof Float32Array ? array : new Float32Array(array);
    this.itemSize = itemSize; this.count = this.array.length / itemSize;
    this.needsUpdate = false; }
  getX(i) { return this.array[i * this.itemSize]; }
  getY(i) { return this.array[i * this.itemSize + 1]; }
  getZ(i) { return this.array[i * this.itemSize + 2]; }
  setX(i, v) { this.array[i * this.itemSize] = v; }
  setY(i, v) { this.array[i * this.itemSize + 1] = v; }
  setZ(i, v) { this.array[i * this.itemSize + 2] = v; }
  setXY(i, x, y) { this.setX(i, x); this.setY(i, y); }
  setXYZ(i, x, y, z) { this.setX(i, x); this.setY(i, y); this.setZ(i, z); }
  clone() { return new Attr(new Float32Array(this.array), this.itemSize); }
}
class Geo {
  constructor() { this.attributes = {}; this.index = null; this.userData = {}; }
  setAttribute(n, a) { this.attributes[n] = a; return this; }
  setIndex(idx) { this.index = Array.isArray(idx)
    ? { array: idx, count: idx.length, getX: i => idx[i] } : idx; return this; }
  computeVertexNormals() { const p = this.attributes.position;
    const n = new Float32Array(p.count * 3);
    const tri = (a, b, c) => {
      const ax = p.getX(a), ay = p.getY(a), az = p.getZ(a);
      const ux = p.getX(b) - ax, uy = p.getY(b) - ay, uz = p.getZ(b) - az;
      const vx = p.getX(c) - ax, vy = p.getY(c) - ay, vz = p.getZ(c) - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const i of [a, b, c]) { n[i * 3] += nx; n[i * 3 + 1] += ny; n[i * 3 + 2] += nz; } };
    if (this.index) for (let i = 0; i < this.index.count; i += 3)
      tri(this.index.getX(i), this.index.getX(i + 1), this.index.getX(i + 2));
    else for (let i = 0; i < p.count; i += 3) tri(i, i + 1, i + 2);
    for (let i = 0; i < p.count; i++) {
      const l = Math.hypot(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]) || 1;
      n[i * 3] /= l; n[i * 3 + 1] /= l; n[i * 3 + 2] /= l; }
    this.attributes.normal = new Attr(n, 3); return this; }
  clone() { const g = new Geo();
    for (const k in this.attributes) g.attributes[k] = this.attributes[k].clone();
    if (this.index) g.setIndex([...this.index.array]); return g; }
  toNonIndexed() { if (!this.index) return this.clone();
    const g = new Geo();
    for (const k in this.attributes) { const a = this.attributes[k], out = [];
      for (let i = 0; i < this.index.count; i++) { const j = this.index.getX(i);
        for (let c = 0; c < a.itemSize; c++) out.push(a.array[j * a.itemSize + c]); }
      g.attributes[k] = new Attr(out, a.itemSize); }
    return g; }
  applyMatrix4(m) { const p = this.attributes.position, v = new Vec3();
    for (let i = 0; i < p.count; i++) {
      v.set(p.getX(i), p.getY(i), p.getZ(i)); m.applyToVec(v);
      p.setXYZ(i, v.x, v.y, v.z); }
    const n = this.attributes.normal;
    if (n) for (let i = 0; i < n.count; i++) {
      v.set(n.getX(i), n.getY(i), n.getZ(i)); m.applyToVec(v, 0).normalize();
      n.setXYZ(i, v.x, v.y, v.z); }
    return this; }
  translate(x, y, z) { return this.applyMatrix4(
    new Mat4().setPosition(new Vec3(x, y, z))); }
  scale(x, y, z) { const m = new Mat4();
    m.elements[0] = x; m.elements[5] = y; m.elements[10] = z;
    return this.applyMatrix4(m); }
  rotateX(a) { return this.applyMatrix4(new Mat4().compose(new Vec3(),
    new Quat().setFromEuler(new Euler(a, 0, 0)), new Vec3(1, 1, 1))); }
  rotateY(a) { return this.applyMatrix4(new Mat4().compose(new Vec3(),
    new Quat().setFromEuler(new Euler(0, a, 0)), new Vec3(1, 1, 1))); }
  rotateZ(a) { return this.applyMatrix4(new Mat4().compose(new Vec3(),
    new Quat().setFromEuler(new Euler(0, 0, a)), new Vec3(1, 1, 1))); }
}
const buildGeo = (pos, idx, uv) => { const g = new Geo();
  g.setAttribute('position', new Attr(pos, 3));
  g.setAttribute('uv', new Attr(uv || new Float32Array(pos.length / 3 * 2), 2));
  if (idx) g.setIndex(idx); g.computeVertexNormals(); return g; };
const gridGeo = (nu, nv, fn) => { const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    pos.push(...fn(i / nu, j / nv)); uv.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  return buildGeo(pos, idx, uv); };
class SphereGeometry extends Geo {
  constructor(r = 1, w = 8, h = 6, ps = 0, pl = Math.PI * 2, ts = 0, tl = Math.PI) {
    super(); const g = gridGeo(Math.max(3, w), Math.max(2, h), (u, v) => {
      const phi = ps + u * pl, th = ts + v * tl;
      return [-r * Math.cos(phi) * Math.sin(th), r * Math.cos(th),
        r * Math.sin(phi) * Math.sin(th)]; });
    this.attributes = g.attributes; this.index = g.index; } }
class CylinderGeometry extends Geo {
  constructor(rt = 1, rb = 1, h = 1, seg = 8, hseg = 1, open = false,
      ts = 0, tl = Math.PI * 2) {
    super(); const pos = [], idx = [];
    for (let j = 0; j <= hseg; j++) for (let i = 0; i <= seg; i++) {
      const a = ts + i / seg * tl, r = rb + (rt - rb) * (j / hseg);
      pos.push(r * Math.sin(a), -h / 2 + h * j / hseg, r * Math.cos(a)); }
    for (let j = 0; j < hseg; j++) for (let i = 0; i < seg; i++) {
      const a = j * (seg + 1) + i, b = a + seg + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b); }
    if (!open) for (const [r, y, flip] of [[rb, -h / 2, 1], [rt, h / 2, 0]]) {
      if (r <= 0) continue; const ci = pos.length / 3; pos.push(0, y, 0);
      const ring = pos.length / 3;
      for (let i = 0; i <= seg; i++) { const a = ts + i / seg * tl;
        pos.push(r * Math.sin(a), y, r * Math.cos(a)); }
      for (let i = 0; i < seg; i++)
        flip ? idx.push(ci, ring + i + 1, ring + i)
             : idx.push(ci, ring + i, ring + i + 1); }
    const g = buildGeo(pos, idx);
    this.attributes = g.attributes; this.index = g.index; } }
class ConeGeometry extends CylinderGeometry {
  constructor(r = 1, h = 1, seg = 8, hseg = 1, open = false) {
    super(0, r, h, seg, hseg, open); } }
class BoxGeometry extends Geo {
  constructor(w = 1, h = 1, d = 1, sx = 1, sy = 1, sz = 1) { super();
    const faces = [ // [origin, uAxis*len, vAxis*len, nu, nv]
      [[-w/2,-h/2,d/2],[w,0,0],[0,h,0],sx,sy], [[w/2,-h/2,-d/2],[-w,0,0],[0,h,0],sx,sy],
      [[w/2,-h/2,d/2],[0,0,-d],[0,h,0],sz,sy], [[-w/2,-h/2,-d/2],[0,0,d],[0,h,0],sz,sy],
      [[-w/2,h/2,d/2],[w,0,0],[0,0,-d],sx,sz], [[-w/2,-h/2,-d/2],[w,0,0],[0,0,d],sx,sz]];
    const pos = [], idx = [];
    for (const [o, ua, va, nu, nv] of faces) { const base = pos.length / 3;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++)
        pos.push(o[0] + ua[0] * i / nu + va[0] * j / nv,
          o[1] + ua[1] * i / nu + va[1] * j / nv,
          o[2] + ua[2] * i / nu + va[2] * j / nv);
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i, b = a + nu + 1;
        idx.push(a, a + 1, b, a + 1, b + 1, b); } }
    const g = buildGeo(pos, idx);
    this.attributes = g.attributes; this.index = g.index; } }
class TorusGeometry extends Geo {
  constructor(R = 1, tube = .4, rad = 8, tub = 12, arc = Math.PI * 2) {
    super(); const g = gridGeo(tub, rad, (u, v) => {
      const a = u * arc, b = v * Math.PI * 2, rr = R + tube * Math.cos(b);
      return [rr * Math.cos(a), rr * Math.sin(a), tube * Math.sin(b)]; });
    this.attributes = g.attributes; this.index = g.index; } }
const polyhedron = (verts, faces, r, detail) => {
  let vs = verts.map(v => { const l = Math.hypot(...v);
    return v.map(c => c / l * r); }), fs = faces;
  for (let d = 0; d < detail; d++) { const cache = new Map(), nf = [];
    const mid = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a;
      if (!cache.has(k)) { const m = vs[a].map((c, i) => (c + vs[b][i]) / 2);
        const l = Math.hypot(...m) || 1;
        cache.set(k, vs.length); vs.push(m.map(c => c / l * r)); }
      return cache.get(k); };
    for (const [a, b, c] of fs) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    fs = nf; }
  return buildGeo(vs.flat(), fs.flat()); };
class IcosahedronGeometry extends Geo {
  constructor(r = 1, detail = 0) { super(); const t = (1 + Math.sqrt(5)) / 2;
    const v = [[-1,t,0],[1,t,0],[-1,-t,0],[1,-t,0],[0,-1,t],[0,1,t],[0,-1,-t],
      [0,1,-t],[t,0,-1],[t,0,1],[-t,0,-1],[-t,0,1]];
    const f = [[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],
      [11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],
      [4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
    const g = polyhedron(v, f, r, detail);
    this.attributes = g.attributes; this.index = g.index; } }
class OctahedronGeometry extends Geo {
  constructor(r = 1, detail = 0) { super();
    const v = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
    const f = [[0,2,4],[4,2,1],[1,2,5],[5,2,0],[4,3,0],[1,3,4],[5,3,1],[0,3,5]];
    const g = polyhedron(v, f, r, detail);
    this.attributes = g.attributes; this.index = g.index; } }
class LatheGeometry extends Geo {
  constructor(points, seg = 12) { super();
    const g = gridGeo(seg, points.length - 1, (u, v) => {
      const p = points[Math.round(v * (points.length - 1))], a = u * Math.PI * 2;
      return [p.x * Math.sin(a), p.y, p.x * Math.cos(a)]; });
    this.attributes = g.attributes; this.index = g.index; } }
class PlaneGeometry extends Geo {
  constructor(w = 1, h = 1) { super();
    const g = gridGeo(1, 1, (u, v) => [(u - .5) * w, (v - .5) * h, 0]);
    this.attributes = g.attributes; this.index = g.index; } }
class CatmullRomCurve3 {
  constructor(points) { this.points = points; this._arc = null; }
  getPoint(t) { const pts = this.points, n = pts.length - 1;
    const f = Math.min(.999999, Math.max(0, t)) * n, i = Math.floor(f), u = f - i;
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i],
      p2 = pts[Math.min(n, i + 1)], p3 = pts[Math.min(n, i + 2)];
    const cr = (a, b, c, d) => .5 * ((2 * b) + (-a + c) * u
      + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u ** 3);
    return new Vec3(cr(p0.x, p1.x, p2.x, p3.x), cr(p0.y, p1.y, p2.y, p3.y),
      cr(p0.z, p1.z, p2.z, p3.z)); }
  getPointAt(u) { if (!this._arc) { this._arc = [0]; let prev = this.getPoint(0);
      for (let i = 1; i <= 200; i++) { const p = this.getPoint(i / 200);
        this._arc.push(this._arc[i - 1] + p.distanceTo(prev)); prev = p; } }
    const target = u * this._arc[200]; let i = 1;
    while (i < 200 && this._arc[i] < target) i++;
    const span = this._arc[i] - this._arc[i - 1] || 1;
    return this.getPoint((i - 1 + (target - this._arc[i - 1]) / span) / 200); }
  getTangentAt(u) { const e = .001;
    return this.getPointAt(Math.min(1, u + e))
      .sub(this.getPointAt(Math.max(0, u - e))).normalize(); }
  computeFrenetFrames(seg) { const tangents = [], normals = [], binormals = [];
    for (let i = 0; i <= seg; i++) tangents.push(this.getTangentAt(i / seg));
    let n = new Vec3(0, 1, 0);
    if (Math.abs(tangents[0].y) > .9) n = new Vec3(1, 0, 0);
    n = n.clone().addScaledVector(tangents[0], -n.dot(tangents[0])).normalize();
    for (let i = 0; i <= seg; i++) {
      n = n.clone().addScaledVector(tangents[i], -n.dot(tangents[i]));
      if (n.lengthSq() < 1e-8) n = new Vec3(1, 0, 0)
        .addScaledVector(tangents[i], -tangents[i].x);
      n.normalize(); normals.push(n.clone());
      binormals.push(new Vec3().crossVectors(tangents[i], n).normalize()); }
    return { tangents, normals, binormals }; }
}
class Obj {
  constructor() { this.children = []; this.name = ''; this.userData = {};
    this.position = new Vec3(); this.rotation = new Euler();
    this.scale = new Vec3(1, 1, 1); this.castShadow = false;
    this.receiveShadow = false; this.renderOrder = 0; }
  add(c) { this.children.push(c); return this; }
  traverse(fn) { fn(this); for (const c of this.children) c.traverse(fn); }
}
class Mesh extends Obj {
  constructor(geo, mat) { super(); this.geometry = geo; this.material = mat;
    this.isMesh = true; } }
class InstancedMesh extends Mesh {
  constructor(geo, mat, count) { super(geo, mat); this.count = count;
    this.isInstancedMesh = true; this._mats = new Array(count);
    this._cols = new Array(count); this.instanceColor = null;
    this.instanceMatrix = { needsUpdate: false }; }
  setMatrixAt(i, m) { this._mats[i] = m.clone(); }
  getMatrixAt(i, m) { if (this._mats[i]) m.copy(this._mats[i]); }
  setColorAt(i, c) { this._cols[i] = c.clone();
    this.instanceColor = { needsUpdate: false }; }
  getColorAt(i, c) { if (this._cols[i]) c.copy(this._cols[i]); }
}
class Mat { constructor(o = {}) { Object.assign(this, o); }
  clone() { return new Mat({ ...this }); } }
class CanvasTexture { constructor(image) { this.image = image; } }
const THREE = { Group: Obj, Mesh, InstancedMesh, BufferGeometry: Geo,
  BufferAttribute: Attr, Float32BufferAttribute: Attr,
  InstancedBufferAttribute: Attr, SphereGeometry, ConeGeometry,
  CylinderGeometry, BoxGeometry, TorusGeometry, IcosahedronGeometry,
  OctahedronGeometry, LatheGeometry, PlaneGeometry, CatmullRomCurve3,
  MeshStandardMaterial: Mat, MeshBasicMaterial: Mat, ShaderMaterial: Mat,
  Vector2: Vec2, Vector3: Vec3, Quaternion: Quat, Euler, Matrix4: Mat4,
  Color, CanvasTexture, DoubleSide: 2, FrontSide: 0, BackSide: 1,
  AdditiveBlending: 2, EquirectangularReflectionMapping: 303,
  SRGBColorSpace: 'srgb' };

// 形体统计:bbox(实例顶点精确变换)/顶点/有限性/校验和
const stats = root => { const bb = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] };
  let verts = 0, instances = 0, finite = true, checksum = 0;
  const eat = (x, y, z) => { if (![x, y, z].every(Number.isFinite)) finite = false;
    checksum += x + y * 3 + z * 7;
    [x, y, z].forEach((v, i) => { bb.min[i] = Math.min(bb.min[i], v);
      bb.max[i] = Math.max(bb.max[i], v); }); };
  root.traverse(o => { if (!o.geometry) return;
    const p = o.geometry.attributes.position; if (!p) return;
    if (o.isInstancedMesh) { instances += o.count;
      const M = new Mat4(), v = new Vec3();
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M);
        for (let j = 0; j < p.count; j++) {
          v.set(p.getX(j), p.getY(j), p.getZ(j)); M.applyToVec(v);
          eat(v.x, v.y, v.z); } } }
    else { verts += p.count;
      for (let i = 0; i < p.count; i++)
        eat(p.getX(i) + o.position.x, p.getY(i) + o.position.y,
          p.getZ(i) + o.position.z); } });
  return { bb, verts, instances, finite, checksum,
    size: bb.max.map((v, i) => v - bb.min[i]),
    names: root.children.map(c => c.name) }; };

// ================= detail/uv-pole =================
{
  ok('uv alias-free axis weights', JSON.stringify(triplanarWeights(1, 0, 0))
    === '[1,0,0]' && JSON.stringify(triplanarWeights(0, -1, 0)) === '[0,1,0]');
  const diag = triplanarWeights(1, 1, 1);
  ok('uv diag weights 1/3', diag.every(w => near(w, 1 / 3, 1e-12)));
  ok('uv weights sum=1 sweep', [[.3, -.8, .52], [2, 1, -1], [.01, .02, 5]]
    .every(n => near(triplanarWeights(...n).reduce((a, b) => a + b, 0), 1, 1e-12)));
  ok('uv weights sign invariant', JSON.stringify(triplanarWeights(-.6, .8, 0))
    === JSON.stringify(triplanarWeights(.6, -.8, 0)));
  ok('uv larger k sharper', triplanarWeights(.8, .6, 0, 8)[0]
    > triplanarWeights(.8, .6, 0, 2)[0]
    && near(triplanarWeights(.8, .6, 0, 2)[0], .64, 1e-12));
  ok('uv zero normal degenerate zeros',
    JSON.stringify(triplanarWeights(0, 0, 0)) === '[0,0,0]');
  ok('pole stretch equator/pole cap', poleStretch(0) === 1
    && near(poleStretch(60), 2, 1e-9) && poleStretch(90) === 1000);
  ok('pole stretch even+monotone', near(poleStretch(-80), poleStretch(80))
    && poleStretch(30) < poleStretch(60) && poleStretch(60) < poleStretch(80));
  // 解析阈值 acos(1/3)=70.5288°
  ok('pole zone threshold acos(1/3)', !inPoleZone(70) && inPoleZone(71)
    && !inPoleZone(70.52) && inPoleZone(70.54) && !inPoleZone(-70)
    && inPoleZone(-71));
  ok('pole zone custom limit', inPoleZone(61, 2) && !inPoleZone(59, 2));
  const faces = [[1,0,0,'px'],[-1,0,0,'nx'],[0,1,0,'py'],[0,-1,0,'ny'],
    [0,0,1,'pz'],[0,0,-1,'nz']];
  ok('cubeUV six face centers', faces.every(([x, y, z, f]) => {
    const c = cubeUV(x, y, z); return c.face === f && c.u === .5 && c.v === .5; }));
  ok('cubeUV tie prefers x then y', cubeUV(1, 1, 0).face === 'px'
    && cubeUV(0, 1, 1).face === 'py' && cubeUV(-1, -1, -1).face === 'nx');
  ok('cubeUV scale invariant', JSON.stringify(cubeUV(2, 1, -1))
    === JSON.stringify(cubeUV(1, .5, -.5)));
  let inRange = true;
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++)
    for (let k = -4; k <= 4; k++) { if (!i && !j && !k) continue;
      const c = cubeUV(i, j, k);
      if (c.u < 0 || c.u > 1 || c.v < 0 || c.v > 1) inRange = false; }
  ok('cubeUV uv in [0,1] grid', inRange);
  // applyCubeUV:duck-typed 几何
  const mkGeo = (pos, uvArr) => ({ attributes: {
    position: new Attr(pos, 3),
    ...(uvArr ? { uv: new Attr(uvArr, 2) } : {}) } });
  const g1 = mkGeo([1,0,0, 0,1,0, 0,0,-2], [9,9, 9,9, 9,9]);
  ok('applyCubeUV returns geo+needsUpdate',
    applyCubeUV(g1) === g1 && g1.attributes.uv.needsUpdate === true);
  ok('applyCubeUV axis centers .5', [0, 1, 2].every(i =>
    g1.attributes.uv.getX(i) === .5 && g1.attributes.uv.getY(i) === .5));
  const g2 = mkGeo([1, 1, 0], [0, 0]); applyCubeUV(g2, 4);
  ok('applyCubeUV scale multiplies', g2.attributes.uv.getX(0) === 2
    && g2.attributes.uv.getY(0) === 4); // px 面 u=z/x=0→.5*4,v=y/|x|=1→1*4
  ok('applyCubeUV no uv throws (负对照)',
    throws(() => applyCubeUV(mkGeo([1, 0, 0]))));
  ok('hidePole preferDown pi', JSON.stringify(hidePoleRotation()) === '[3.141592653589793,0,0]');
  ok('hidePole back-camera tilt', near(hidePoleRotation(
    { cameraDir: [0, 0, 1], preferDown: false })[0], Math.PI / 2)
    && near(hidePoleRotation({ cameraDir: [0, 1, 0], preferDown: false })[0], Math.PI)
    && near(hidePoleRotation({ cameraDir: [0, -1, 0], preferDown: false })[0], 0));
  ok('hidePole cameraDir y clamped', hidePoleRotation(
    { cameraDir: [0, 5, 0], preferDown: false })[0]
    === hidePoleRotation({ cameraDir: [0, 1, 0], preferDown: false })[0]);
  // seamTriangles:索引/非索引/空/恰 0.5 不算
  const seamGeo = (us, idx) => ({ attributes: { uv: new Attr(
    us.flatMap(u => [u, 0]), 2) }, index: idx
    ? { count: idx.length, getX: i => idx[i] } : null });
  const s1 = seamTriangles(seamGeo([.95, .05, .5, .1, .2, .3], [0, 1, 2, 3, 4, 5]));
  ok('seam indexed count/ratio', s1.bad === 1 && s1.total === 2 && s1.ratio === .5);
  const s2 = seamTriangles(seamGeo([0, .5, .25]));
  ok('seam span exactly .5 not bad', s2.bad === 0 && s2.total === 1);
  const s3 = seamTriangles(seamGeo([]));
  ok('seam empty ratio 0', s3.bad === 0 && s3.total === 0 && s3.ratio === 0);
}

// ================= detail/vegetation-audit =================
{
  ok('density grass boundaries', clusterDensity(399, 10).verdict === 'SPARSE'
    && clusterDensity(400, 10).verdict === 'OK'
    && clusterDensity(4000, 10).verdict === 'OK'
    && clusterDensity(4001, 10).verdict === 'CARPET');
  ok('density shrub/tree bands', clusterDensity(5, 10, 'shrub').verdict === 'OK'
    && clusterDensity(4, 10, 'shrub').verdict === 'SPARSE'
    && clusterDensity(2, 10, 'tree').verdict === 'OK'
    && clusterDensity(3, 10, 'tree').verdict === 'CARPET');
  ok('density perM2 rounding+zero', clusterDensity(1, 3).perM2 === .33
    && clusterDensity(0, 10).verdict === 'SPARSE');
  ok('density unknown kind throws (负对照)',
    throws(() => clusterDensity(1, 1, 'bogus')));
  ok('color cloned/garish/ok', colorVariation(0, 0).verdict === 'CLONED'
    && colorVariation(.03, .15).verdict === 'OK'
    && colorVariation(.07, .1).verdict === 'GARISH'
    && colorVariation(.03, .31).verdict === 'GARISH');
  ok('color boundaries strict', colorVariation(.005, 0).verdict === 'OK'
    && colorVariation(.06, .3).verdict === 'OK'
    && colorVariation(.004, .029).verdict === 'CLONED');
  ok('lod tiers boundaries', lodTier(221) === 'GEOMETRY'
    && lodTier(220) === 'ALPHA_CARD' && lodTier(61) === 'ALPHA_CARD'
    && lodTier(60) === 'SILHOUETTE' && lodTier(0) === 'SILHOUETTE'
    && lodTier(-5) === 'SILHOUETTE');
  ok('wind root fixed+zero wind', windSway(3, 4, 1.7, 0) === 0
    && windSway(3, 4, 1.7, 1, 0) === 0);
  let bounded = true;
  for (let i = 0; i < 200; i++) {
    const v = windSway(i * .37, i * .91, i * .13, .5, 2);
    if (Math.abs(v) > .06 * 2 * Math.pow(.5, 1.5) + 1e-4) bounded = false; }
  ok('wind amplitude bound .06*wind*h^1.5', bounded);
  ok('wind deterministic', windSway(1.2, 3.4, .7, .8)
    === windSway(1.2, 3.4, .7, .8));
  // 高度指数 1.5:同相位 h=1 与 h=.25 振幅比 8
  let ratioOk = false;
  for (let t = 0; t < 10 && !ratioOk; t += .05) {
    const a = windSway(2, 5, t, 1), b = windSway(2, 5, t, .25);
    if (Math.abs(a) > .03) ratioOk = near(a / b, 8, .05); }
  ok('wind height exponent ratio 8', ratioOk);
  const phases = new Set([0, 1, 2, 3, 4, 5].map(i => windSway(i * 3.1, i * 7.7, 1, 1)));
  ok('wind phase decorrelated by position', phases.size >= 5,
    'distinct=' + phases.size);
}

// ================= detail/water-body =================
{
  ok('fresnel normal incidence f0', fresnel(1) === .02 && fresnel(1, .04) === .04);
  ok('fresnel grazing ->1', fresnel(0) === 1 && fresnel(-2) === 1);
  ok('fresnel cos clamped above', fresnel(5) === .02);
  ok('fresnel midpoint Schlick', fresnel(.5) === .0506); // .02+.98/32=.050625
  ok('fresnel monotone in cos', fresnel(.9) < fresnel(.5)
    && fresnel(.5) < fresnel(.1) && fresnel(.1) < fresnel(0));
  ok('depthColor surface white', JSON.stringify(depthColor(0)) === '[1,1,1]'
    && JSON.stringify(depthColor(-3)) === '[1,1,1]');
  const dc = depthColor(1);
  ok('depthColor 1m Beer values', near(dc[0], Math.exp(-2.5), 1e-4)
    && near(dc[1], Math.exp(-.8), 1e-4) && near(dc[2], Math.exp(-.35), 1e-4),
    JSON.stringify(dc));
  ok('depthColor red absorbed first', dc[0] < dc[1] && dc[1] < dc[2]
    && depthColor(5)[0] < depthColor(1)[0]);
  ok('depthColor zero sigma transparent',
    JSON.stringify(depthColor(10, [0, 0, 0])) === '[1,1,1]');
  const wb = waveBands();
  ok('waveBands lengths/amps', JSON.stringify(wb.map(w => w.len)) === '[8,2.5,0.7]'
    && JSON.stringify(wb.map(w => w.amp)) === '[0.06,0.025,0.008]');
  ok('waveBands dispersion v=sqrt(g/k)', wb.every(w =>
    near(w.k, 2 * Math.PI / w.len, 1e-3)
    && near(w.speed, Math.sqrt(9.81 * w.len / (2 * Math.PI)), .01)));
  ok('waveBands longer=faster', wb[0].speed > wb[1].speed
    && wb[1].speed > wb[2].speed);
  ok('foam boundaries', foamCheck(0).verdict === 'NO_FOAM'
    && foamCheck(.019).verdict === 'NO_FOAM' && foamCheck(.02).verdict === 'OK'
    && foamCheck(.25).verdict === 'OK' && foamCheck(.251).verdict === 'MILKY'
    && foamCheck(1).verdict === 'MILKY' && foamCheck(.1).coverage === .1);
  ok('roughness formula+cap', waterRoughness(0) === .05
    && waterRoughness(1) === .08 && waterRoughness(5) === .2
    && waterRoughness(100) === .4);
  ok('roughness monotone', waterRoughness(2) < waterRoughness(3));
}

// ================= helpers/camera-table =================
{
  ok('camera alias identity', makeCameraTable === cameraTable);
  const shots = [{ t: 0, pos: [0, 0, 0], look: [0, 0, -1], fov: 40 },
    { t: 2, pos: [10, 4, 0], look: [2, 0, -1], fov: 60 },
    { t: 4, pos: [10, 4, 10], look: [2, 2, -1], fov: 50 }];
  const pose = cameraTable(THREE, shots);
  const mkCam = () => ({ position: new Vec3(), lookArgs: null, fov: 0,
    projUpdates: 0, lookAt(x, y, z) { this.lookArgs = [x, y, z]; },
    updateProjectionMatrix() { this.projUpdates++; } });
  const cam = mkCam(); pose(cam, 0);
  ok('camera t0 exact shot', cam.position.x === 0 && cam.fov === 40
    && JSON.stringify(cam.lookArgs) === '[0,0,-1]' && cam.projUpdates === 1);
  pose(cam, 1); // 段中点 smoothstep k=.5
  ok('camera midpoint smoothstep .5', cam.position.x === 5
    && cam.position.y === 2 && cam.fov === 50
    && JSON.stringify(cam.lookArgs) === '[1,0,-1]');
  pose(cam, .5); // k=ss(.25)=.15625
  ok('camera quarter k=.15625', near(cam.position.x, 10 * .15625, 1e-12)
    && near(cam.fov, 40 + 20 * .15625, 1e-12));
  pose(cam, 3);
  ok('camera second segment midpoint', cam.position.z === 5 && cam.fov === 55);
  pose(cam, 99);
  ok('camera beyond end clamps last', cam.position.z === 10 && cam.fov === 50);
  pose(cam, -5);
  ok('camera before start clamps first', cam.position.x === 0 && cam.fov === 40);
  // 无 fov 段:不碰 fov/投影
  const pose2 = cameraTable(THREE, [{ t: 0, pos: [0, 0, 0], look: [0, 0, 0] },
    { t: 1, pos: [1, 0, 0], look: [0, 0, 0], fov: 90 }]);
  const cam2 = mkCam(); cam2.fov = 33; pose2(cam2, .5);
  ok('camera no-fov segment leaves fov', cam2.fov === 33
    && cam2.projUpdates === 0 && cam2.position.x === .5);
  ok('camera single shot throws (负对照)',
    throws(() => cameraTable(THREE, [shots[0]])(mkCam(), 0)));
}

// ================= helpers/emissive-ladder =================
{
  ok('emissive aliases identity', makeEmissive === emissive
    && applyBreathe === breathe);
  const levels = { core: 2.6, lamp: 2.2, window: 2.6, edge: .35, tint: .14 };
  ok('emissive ladder levels exact', Object.entries(levels).every(([k, v]) =>
    emissive(THREE, 0xff0000, k).emissiveIntensity === v));
  const m = emissive(THREE, 0x123456, 'bogus');
  ok('emissive unknown level defaults 1', m.emissiveIntensity === 1
    && m.color === 0x123456 && m.emissive === 0x123456 && m.roughness === .3);
  ok('emissive ordering core>lamp>edge>tint',
    emissive(THREE, 0, 'core').emissiveIntensity
      > emissive(THREE, 0, 'lamp').emissiveIntensity
    && emissive(THREE, 0, 'edge').emissiveIntensity
      > emissive(THREE, 0, 'tint').emissiveIntensity);
  const mat = { emissiveIntensity: 0 };
  breathe(mat, 2, 0); ok('breathe t0 = base', mat.emissiveIntensity === 2);
  breathe(mat, 2, Math.PI / 2 / 2.1);
  ok('breathe peak base+amp', near(mat.emissiveIntensity, 2.5, 1e-12));
  breathe(mat, 2, Math.PI / 2.1);
  ok('breathe half period back to base', near(mat.emissiveIntensity, 2, 1e-12));
  breathe(mat, 1, Math.PI / 2 / 1, 1, .25);
  ok('breathe custom speed/amp', near(mat.emissiveIntensity, 1.25, 1e-12));
}

// ================= helpers/envmap-darkband =================
{
  ok('envmap alias identity', makeEnvTexture === envTexture);
  ok('envmap no document throws (负对照)', throws(() => envTexture(THREE)));
  const rec = { gradients: [], fillRects: 0, arcs: [] };
  globalThis.document = { createElement: () => {
    const c = { width: 0, height: 0, getContext: () => ({
      createLinearGradient: (...a) => { const g = { args: a, stops: [],
        addColorStop: (o, col) => g.stops.push([o, col]) };
        rec.gradients.push(g); return g; },
      fillRect: () => rec.fillRects++, beginPath: () => {},
      arc: (...a) => rec.arcs.push(a), fill: () => {},
      set fillStyle(v) { rec.lastFill = v; } }) };
    rec.canvas = c; return c; } };
  try {
    const tex = envTexture(THREE);
    ok('envmap canvas 1024x512 equirect', rec.canvas.width === 1024
      && rec.canvas.height === 512 && tex.image === rec.canvas
      && tex.mapping === THREE.EquirectangularReflectionMapping
      && tex.colorSpace === THREE.SRGBColorSpace);
    ok('envmap sky gradient 5 stops dark band bottom',
      rec.gradients[0].stops.length === 5
      && rec.gradients[0].stops[0][1] === '#7fa8d8'
      && rec.gradients[0].stops[4][0] === 1
      && rec.gradients[0].stops[4][1] === '#2c2620');
    ok('envmap window strips 9 + dark bars 5 + bg',
      rec.gradients.length === 10 && rec.fillRects === 15,
      `grad=${rec.gradients.length} rects=${rec.fillRects}`);
    ok('envmap sun disc arc', rec.arcs.length === 1
      && rec.arcs[0][0] === 760 && rec.arcs[0][2] === 42);
  } finally { delete globalThis.document; }
}

// ================= forms/camel =================
{
  ok('camel alias identity', makeCamel === camel);
  const g = camel(THREE, {}), s = stats(g);
  ok('camel named buckets+blanket', ['fur', 'pale', 'belly', 'mid', 'mane',
    'dark', 'nail', 'blanket', 'red', 'cream', 'teal', 'leather', 'metal']
    .every(n => s.names.includes(n)), s.names.join(','));
  ok('camel geometry finite+dense', s.finite && s.verts > 5000,
    'verts=' + s.verts);
  ok('camel grounded, head above shoulder', s.bb.min[1] >= -.06 * 1.95
    && s.bb.min[1] <= .03 * 1.95 && s.bb.max[1] > 1.95
    && s.bb.max[1] < 1.5 * 1.95, JSON.stringify(s.bb));
  ok('camel body longer than wide (head +Z)', s.size[2] > s.size[0] * 1.5
    && s.bb.max[2] > -s.bb.min[2], JSON.stringify(s.size));
  const bare = stats(camel(THREE, { saddle: false }));
  ok('camel no-saddle drops saddle buckets', !bare.names.includes('blanket')
    && !bare.names.includes('red') && !bare.names.includes('leather')
    && bare.names.includes('cream') && bare.verts < s.verts);
  const kneel = stats(camel(THREE, { pose: 'kneel' }));
  ok('camel kneel lower than stand', kneel.bb.max[1] < s.bb.max[1] - .1
    && kneel.finite, `kneel=${kneel.bb.max[1]} stand=${s.bb.max[1]}`);
  const low = stats(camel(THREE, { detail: 0 }));
  ok('camel detail low fewer verts', low.verts < s.verts
    && stats(camel(THREE, { detail: 'low' })).verts === low.verts
    && stats(camel(THREE, { detail: 'bogus' })).verts === s.verts);
  const big = stats(camel(THREE, { height: 3.9 }));
  ok('camel height scale x2', near(big.size[1] / s.size[1], 2, .02)
    && big.verts === s.verts, `ratio=${big.size[1] / s.size[1]}`);
  ok('camel seed deterministic', stats(camel(THREE, { seed: 7 })).checksum
    === stats(camel(THREE, { seed: 7 })).checksum);
  ok('camel seed changes mane jitter', stats(camel(THREE, { seed: 7 })).checksum
    !== stats(camel(THREE, { seed: 8 })).checksum);
  const coatMat = camel(THREE, { coat: 0x224466 }).children
    .find(c => c.name === 'fur').material;
  ok('camel coat drives fur material', coatMat.color === 0x224466);
}

// ================= forms/palm =================
{
  ok('palm alias identity', makePalm === palm);
  const g = palm(THREE, {}), s = stats(g);
  ok('palm name+10 named children', g.name === 'palm'
    && JSON.stringify(s.names) === JSON.stringify(['trunk', 'roots',
      'leafScars', 'crownshaft', 'rachis', 'leaflets', 'dateStalk',
      'dates', 'skirtStubs', 'skirt']), s.names.join(','));
  ok('palm geometry finite', s.finite && s.verts > 1000 && s.instances > 100,
    `verts=${s.verts} inst=${s.instances}`);
  ok('palm crown near height, grounded', s.bb.max[1] > .95 * 7
    && s.bb.max[1] < 1.55 * 7 && s.bb.min[1] >= -.06 * 7,
    JSON.stringify(s.bb));
  ok('palm canopy wider than trunk', s.size[0] > 2 && s.size[2] > 2,
    JSON.stringify(s.size));
  const few = stats(palm(THREE, { fronds: 6 }));
  const many = stats(palm(THREE, { fronds: 24 }));
  ok('palm fronds scale leaflet instances', many.instances > few.instances * 1.5,
    `few=${few.instances} many=${many.instances}`);
  const straight = stats(palm(THREE, { lean: 0, seed: 3 }));
  const leaning = stats(palm(THREE, { lean: .35, seed: 3 }));
  const centerOff = st => Math.hypot((st.bb.min[0] + st.bb.max[0]) / 2,
    (st.bb.min[2] + st.bb.max[2]) / 2);
  ok('palm lean shifts crown off-axis', centerOff(leaning) > centerOff(straight),
    `straight=${centerOff(straight)} lean=${centerOff(leaning)}`);
  const big = stats(palm(THREE, { height: 14 }));
  ok('palm height scale x2', near(big.size[1] / s.size[1], 2, .03),
    `ratio=${big.size[1] / s.size[1]}`);
  ok('palm seed deterministic', stats(palm(THREE, { seed: 5 })).checksum
    === stats(palm(THREE, { seed: 5 })).checksum);
  ok('palm seed changes lean direction', stats(palm(THREE, { seed: 5 })).checksum
    !== stats(palm(THREE, { seed: 6 })).checksum);
}

// ================= forms/person =================
{
  ok('person alias identity', makePerson === person);
  const g = person(THREE, {}), s = stats(g);
  ok('person named buckets', ['cloth', 'clothShade', 'skin', 'skinShade',
    'dark', 'eyeW', 'trim', 'leather', 'metal', 'hw', 'hwShade']
    .every(n => s.names.includes(n)), s.names.join(','));
  ok('person geometry finite+dense', s.finite && s.verts > 3000,
    'verts=' + s.verts);
  ok('person height approx param, feet at 0', s.bb.max[1] > .95 * 1.72
    && s.bb.max[1] < 1.25 * 1.72 && s.bb.min[1] >= -.04
    && s.bb.min[1] <= .04, JSON.stringify(s.bb));
  const sit = stats(person(THREE, { pose: 'sit' }));
  ok('person sit lower than stand, grounded', sit.bb.max[1] < s.bb.max[1] * .9
    && sit.bb.min[1] >= -.04 && sit.finite,
    `sit=${sit.bb.max[1]} stand=${s.bb.max[1]}`);
  const walk = stats(person(THREE, { pose: 'walk' }));
  ok('person walk differs from stand', walk.checksum !== s.checksum
    && walk.finite);
  const bare = stats(person(THREE, { headwear: 'none' }));
  ok('person headwear none drops hw buckets', !bare.names.includes('hw')
    && bare.verts < s.verts, bare.names.join(','));
  ok('person hood/cap produce hw', ['hood', 'cap'].every(h =>
    stats(person(THREE, { headwear: h })).names.includes('hw')));
  const short = stats(person(THREE, { robeLen: 0 }));
  ok('person robeLen changes cloth', short.checksum !== s.checksum
    && short.finite);
  const big = stats(person(THREE, { height: 3.44 }));
  ok('person height scale x2', near(big.size[1] / s.size[1], 2, .02),
    `ratio=${big.size[1] / s.size[1]}`);
  ok('person seed deterministic', stats(person(THREE, { seed: 9 })).checksum
    === stats(person(THREE, { seed: 9 })).checksum);
  const robeMat = person(THREE, { robe: 0x114422 }).children
    .find(c => c.name === 'cloth').material;
  ok('person robe color drives cloth', robeMat.color === 0x114422);
}

// ================= forms/pine =================
{
  ok('pine alias identity', makePine === pine);
  const g = pine(THREE, {}), s = stats(g);
  ok('pine spruce named children', ['wood', 'pads', 'tufts']
    .every(n => s.names.includes(n)) && !s.names.includes('snow'),
    s.names.join(','));
  ok('pine geometry finite+instanced', s.finite && s.instances > 100,
    `inst=${s.instances} verts=${s.verts}`);
  ok('pine height approx param', s.bb.max[1] > .85 * 6
    && s.bb.max[1] < 1.25 * 6 && s.bb.min[1] >= -.1 * 6,
    JSON.stringify(s.bb));
  for (const v of ['pine', 'young']) {
    const st = stats(pine(THREE, { variant: v }));
    ok(`pine variant ${v} builds`, st.finite && st.names.includes('pads')
      && st.bb.max[1] > .7 * 6, st.names.join(',')); }
  ok('pine unknown variant falls back spruce',
    stats(pine(THREE, { variant: 'bogus', seed: 4 })).checksum
    === stats(pine(THREE, { variant: 'spruce', seed: 4 })).checksum);
  const snowy = stats(pine(THREE, { snow: 1 }));
  ok('pine snow adds snow child', snowy.names.includes('snow')
    && snowy.instances > s.instances);
  const sparse = stats(pine(THREE, { detail: .25 }));
  ok('pine detail .25 fewer instances', sparse.instances < s.instances,
    `sparse=${sparse.instances} full=${s.instances}`);
  const big = stats(pine(THREE, { height: 12 }));
  ok('pine height scale x2', near(big.size[1] / s.size[1], 2, .03),
    `ratio=${big.size[1] / s.size[1]}`);
  ok('pine seed deterministic', stats(pine(THREE, { seed: 11 })).checksum
    === stats(pine(THREE, { seed: 11 })).checksum);
  ok('pine seed changes crown', stats(pine(THREE, { seed: 11 })).checksum
    !== stats(pine(THREE, { seed: 12 })).checksum);
  // shader 注入三件:链式保留 prev + uniforms + cache key
  const mkShader = () => ({ uniforms: {},
    vertexShader: '#include <beginnormal_vertex>\n#include <begin_vertex>',
    fragmentShader: '#include <emissivemap_fragment>\n#include <opaque_fragment>' });
  let prevCalls = 0;
  const mat = { onBeforeCompile: sh => { prevCalls++;
      sh.uniforms.uPrev = { value: 1 }; },
    customProgramCacheKey: () => 'base' };
  ok('pine applyBacklight returns mat', applyBacklight(THREE, mat, {}) === mat);
  applyContourRim(THREE, mat, {});
  applyAerialPerspective(THREE, mat, {});
  const sh = mkShader(); mat.onBeforeCompile(sh);
  ok('pine shader chain preserves prev', prevCalls === 1
    && sh.uniforms.uPrev.value === 1);
  ok('pine backlight uniforms+inject', sh.uniforms.uBlStrength.value === .38
    && near(sh.uniforms.uBlSun.value.length(), 1, 1e-9)
    && sh.fragmentShader.includes('totalEmissiveRadiance+=uBlStrength'));
  ok('pine contour rim uniforms+inject', sh.uniforms.uCrStrength.value === .6
    && sh.vertexShader.includes('attribute float aRimW')
    && sh.fragmentShader.includes('uCrStrength*vCrW'));
  ok('pine aerial uniforms+inject', sh.uniforms.uApDensity.value === .0032
    && sh.uniforms.uApStart.value === 15
    && sh.fragmentShader.includes('outgoingLight=mix(outgoingLight,apHaze'));
  ok('pine cache key accumulates', mat.customProgramCacheKey()
    === 'basepineBacklightpineContourRimaerialPersp',
    mat.customProgramCacheKey());
  // 轮廓壳 + 冠缘齿簇
  const tree = pine(THREE, { seed: 2 });
  const shell = makeContourShell(THREE, tree, {});
  ok('pine contour shell built', !!shell && shell.name === 'contourShell'
    && shell.material.depthWrite === false && shell.renderOrder === 6);
  ok('pine shell grid (bands+2)*sectors verts',
    shell.geometry.attributes.position.count === 18 * 28,
    'count=' + shell.geometry.attributes.position.count);
  const shellStats = stats(shell);
  // 壳底环 yMin-.06,yMin 含低垫 extY,包络可探到地面以下约 .1H(现状锁定)
  ok('pine shell finite within crown height', shellStats.finite
    && shellStats.bb.max[1] <= 6 * 1.1 && shellStats.bb.min[1] >= -.15 * 6,
    JSON.stringify(shellStats.bb));
  ok('pine shell empty group null (负对照)',
    makeContourShell(THREE, new THREE.Group(), {}) === null);
  const fringe = makeCrownFringe(THREE, pine(THREE, { seed: 2 }), {});
  ok('pine crown fringe built', !!fringe && fringe.name === 'crownFringe'
    && fringe.count >= 6, 'count=' + (fringe && fringe.count));
  const rimW = fringe.geometry.attributes.aRimW;
  ok('pine fringe aRimW per instance in [0,.9]', !!rimW
    && rimW.count === fringe.count
    && [...rimW.array].every(v => v >= 0 && v <= .9 + 1e-6), // float32 舍入
    'max=' + Math.max(...rimW.array) + ' count=' + rimW.count + '/' + fringe.count);
  ok('pine fringe instance colors set', !!fringe.instanceColor);
  ok('pine fringe empty group null (负对照)',
    makeCrownFringe(THREE, new THREE.Group(), {}) === null);
}

console.log(`coverage-batch-c: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
