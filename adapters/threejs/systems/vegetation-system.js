// vegetation-system.js @approx — 植被渲染生成件(花/灌木/树/垂柳/睡莲/芦苇)。
// 病灶: 只有草叶阵列 + 树冠团块 + 花头小球 = 尖刺阵列/果冻团块/贴纸点,
// 缺"每株植物完整形体"(茎+叶+花、枝+冠、垂枝、莲叶缺口、芦苇穗)。
// 参考形态: 池塘花园式全程序化几何植被(绘本低多边形, 细节密度取胜)。
// 本资产三件:
//  1) 形体件: 每类植物一具合并几何(顶点色, flatShading), 茎叶花/干枝冠
//     齐全, 色差与明暗梯度烘进顶点色(冠下压暗/叶尖提亮/垂枝渐变)。
//  2) 实例化: 同类同变体一 InstancedMesh, instanceColor 逐株色差,
//     castShadow 真投影(标准材质, 非自定义 shader)。
//  3) 密度梯度散布: scatterPlacements 按距焦点距离衰减接受概率
//     (近密远疏)+ 最小间距网格哈希 + 遮罩函数(路/屋/水面挖空),
//     远景只留剪影类(针叶)不浪费细节件。
// 诚实边界: 静态形体无风动(风在 grass-system); 叶簇是低多边形团块非
// 叶卡 alpha; 睡莲/芦苇需调用方给水面。THREE 由调用方注入, 纯函数核
// (rng/密度/散布)可 node 单测(tests/(宿主引擎适配测试，未随包))。
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// ---- 纯函数核 ----
// 确定性 rng(mulberry32), 同种子同散布
export const seededRng = seed => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
// 密度梯度: 距焦点 d<=near 全密度 1, d>=far 降到 floor, 中间 smoothstep 衰减
export const densityAt = (d, near, far, floor = 0.12) => {
  if (d <= near) return 1;
  if (d >= far) return floor;
  const t = (d - near) / (far - near), s = t * t * (3 - 2 * t);
  return 1 - (1 - floor) * s;
};
// 散布: 区域内拒绝采样, 接受概率=densityFn(x,z), 最小间距网格哈希防重叠,
// maskFn 返回 0 处挖空。返回 [{x,z,scale,rotY,tint}] tint∈[0,1] 供色差。
export const scatterPlacements = ({ count, area, seed = 1, minDist = 0.4,
  densityFn = () => 1, maskFn = () => 1, scaleRange = [0.8, 1.25] }) => {
  const rnd = seededRng(seed), out = [], grid = new Map();
  const cell = Math.max(minDist, 0.01);
  const key = (x, z) => Math.floor(x / cell) + ',' + Math.floor(z / cell);
  let guard = count * 60;
  while (out.length < count && guard-- > 0) {
    const x = area.minX + rnd() * (area.maxX - area.minX);
    const z = area.minZ + rnd() * (area.maxZ - area.minZ);
    if (maskFn(x, z) <= 0) continue;
    if (rnd() > clamp(densityFn(x, z), 0, 1)) continue;
    let ok = true;
    for (let i = -1; i <= 1 && ok; i++) for (let j = -1; j <= 1 && ok; j++) {
      const bucket = grid.get(key(x + i * cell, z + j * cell));
      if (bucket) for (const p of bucket)
        if ((p.x - x) ** 2 + (p.z - z) ** 2 < minDist * minDist) { ok = false; break; }
    }
    if (!ok) continue;
    const p = { x, z, rotY: rnd() * Math.PI * 2, tint: rnd(),
      scale: scaleRange[0] + rnd() * (scaleRange[1] - scaleRange[0]) };
    out.push(p);
    const k = key(x, z);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(p);
  }
  return out;
};

// ---- 几何合并(顶点色) ----
const _m4 = THREE => new THREE.Matrix4();
function xf(THREE, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  return _m4(THREE).compose(new THREE.Vector3(...p),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)),
    new THREE.Vector3(...s));
}
// parts: [{geo, m:Matrix4, color:hex | fn(x,y,z)->THREE.Color}]
function mergeParts(THREE, parts) {
  const pos = [], nor = [], col = [], c = new THREE.Color(), v = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo;
    const pa = g.attributes.position, na = g.attributes.normal;
    nm.getNormalMatrix(part.m);
    const base = typeof part.color === 'number' ? c.setHex(part.color)
      : (part.color && part.color.isColor ? part.color : null);
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i).applyMatrix4(part.m);
      pos.push(v.x, v.y, v.z);
      const n = new THREE.Vector3().fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
      nor.push(n.x, n.y, n.z);
      const cc = base || part.color(v.x, v.y, v.z);
      col.push(cc.r, cc.g, cc.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
const shade = (THREE, hex, f) => new THREE.Color(hex).multiplyScalar(f);
// 位移团块: icosahedron 顶点沿法线噪声位移, 破果冻球面
function blob(THREE, radius, detail, amp, rnd) {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const p = g.attributes.position, v = new THREE.Vector3(), seen = new Map();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = v.x.toFixed(3) + ',' + v.y.toFixed(3) + ',' + v.z.toFixed(3);
    if (!seen.has(k)) seen.set(k, 1 + (rnd() - 0.5) * 2 * amp);
    v.multiplyScalar(seen.get(k));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
// 弯叶/花瓣: 沿 +Y 生长, 尖端弯垂(+Z), 宽度收分, 中脉隆起
function leafGeo(THREE, len, wid, bend = 0.35) {
  const seg = 3, pos = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, w = wid * Math.sin(Math.PI * clamp(t * 1.15, 0, 1)) * (1 - t * 0.55);
    const y = len * t, z = bend * len * t * t;
    pos.push(-w, y, z, 0, y, z + wid * 0.35, w, y, z);
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 3;
    idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const STEM = 0x3f7a2c, LEAF = 0x4c9434, LEAF_D = 0x2f6b24, BARK = 0x5d4030;

// ---- 形体件 ----
// 花: type daisy(平展瓣+花心)/tulip(杯状瓣)/spike(穗状小花串, 薰衣草式)
export function flowerGeometry(THREE, { type = 'daisy', petal = 0xf6f2dc,
  center = 0xf2c94c, seed = 1 } = {}) {
  const rnd = seededRng(seed), parts = [], H = type === 'spike' ? 0.58 : 0.36;
  const lean = (rnd() - 0.5) * 0.22;
  parts.push({ geo: new THREE.CylinderGeometry(0.012, 0.02, H, 5),
    m: xf(THREE, [lean * H * 0.5, H / 2, 0], [0, 0, lean]), color: STEM });
  for (let i = 0; i < 2; i++) { // 茎叶
    const a = rnd() * 6.28;
    parts.push({ geo: leafGeo(THREE, 0.2, 0.045, 0.5),
      m: xf(THREE, [0, H * (0.25 + i * 0.22), 0], [0.9, a, 0]), color: i ? LEAF : LEAF_D });
  }
  const top = [lean * H, H, 0];
  if (type === 'spike') {
    for (let i = 0; i < 9; i++) {
      const t = i / 8, r = 0.062 * (1 - t * 0.6);
      parts.push({ geo: new THREE.IcosahedronGeometry(r, 0),
        m: xf(THREE, [top[0] + (rnd() - 0.5) * 0.03, H + 0.02 + t * 0.3, (rnd() - 0.5) * 0.03]),
        color: shade(THREE, petal, 0.8 + t * 0.45) });
    }
  } else if (type === 'tulip') {
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      parts.push({ geo: leafGeo(THREE, 0.23, 0.075, -0.25),
        m: xf(THREE, top, [0.35, a, 0]), color: shade(THREE, petal, 0.88 + rnd() * 0.24) });
    }
  } else {
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      parts.push({ geo: leafGeo(THREE, 0.2, 0.062, 0.3),
        m: xf(THREE, top, [1.25, a, 0]), color: shade(THREE, petal, 0.9 + rnd() * 0.2) });
    }
    parts.push({ geo: new THREE.SphereGeometry(0.062, 8, 6),
      m: xf(THREE, [top[0], H + 0.015, 0], [0, 0, 0], [1, 0.55, 1]), color: center });
  }
  return mergeParts(THREE, parts);
}
// 灌木: 暗核 + 叶簇壳层(颗粒质感)+ 可选花点, 球形修剪感
export function shrubGeometry(THREE, { seed = 1, leaf = 0x2e7d22, bloom = 0 } = {}) {
  const rnd = seededRng(seed), parts = [], R = 0.55;
  parts.push({ geo: blob(THREE, R * 0.92, 1, 0.1, rnd),
    m: xf(THREE, [0, R * 0.85, 0], [0, 0, 0], [1, 0.88, 1]), color: shade(THREE, leaf, 0.55) });
  const n = 64;
  for (let i = 0; i < n; i++) {
    const u = rnd() * 2 - 1, a = rnd() * 6.28, s = Math.sqrt(1 - u * u);
    if (u < -0.55) continue;
    const p = [s * Math.cos(a) * R, R * 0.85 + u * R * 0.88, s * Math.sin(a) * R];
    const lit = 0.75 + (u + 1) * 0.3 + rnd() * 0.25;
    parts.push({ geo: blob(THREE, 0.11 + rnd() * 0.07, 0, 0.3, rnd),
      m: xf(THREE, p, [rnd() * 3, rnd() * 3, 0]),
      color: (bloom && rnd() < 0.16) ? shade(THREE, bloom, 0.95)
        : shade(THREE, leaf, lit) });
  }
  return mergeParts(THREE, parts);
}
// 阔叶树: 干+枝+多团位移树冠(下暗上亮), 高约 4.6 单位
export function broadleafGeometry(THREE, { seed = 1, leaf = 0x2e7d22 } = {}) {
  const rnd = seededRng(seed), parts = [];
  parts.push({ geo: new THREE.CylinderGeometry(0.14, 0.3, 2.1, 7),
    m: xf(THREE, [0, 1.05, 0], [0, 0, (rnd() - 0.5) * 0.08]), color: BARK });
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + rnd();
    parts.push({ geo: new THREE.CylinderGeometry(0.045, 0.1, 1.5, 5),
      m: xf(THREE, [Math.cos(a) * 0.45, 2.3, Math.sin(a) * 0.45],
        [Math.sin(a) * 0.75, 0, Math.cos(a) * 0.75]), color: shade(THREE, BARK, 0.9) });
  }
  const clumps = 10;
  for (let i = 0; i < clumps; i++) {
    const t = i / (clumps - 1), a = i * 2.4 + rnd() * 0.6;
    const r = 1.35 - t * 0.55, rad = (1 - t * 0.55) * 0.95;
    const y = 2.7 + t * 1.9;
    parts.push({ geo: blob(THREE, r, 1, 0.16, rnd),
      m: xf(THREE, [Math.cos(a) * rad, y, Math.sin(a) * rad],
        [rnd() * 3, rnd() * 3, 0], [1, 0.82, 1]),
      color: shade(THREE, leaf, 0.85 + t * 0.45 + rnd() * 0.22) });
  }
  return mergeParts(THREE, parts);
}
// 针叶树: 干 + 锯齿裙边层叠(每层半径噪声+下垂), 高约 5.2
export function coniferGeometry(THREE, { seed = 1, leaf = 0x1f5c2e } = {}) {
  const rnd = seededRng(seed), parts = [];
  parts.push({ geo: new THREE.CylinderGeometry(0.1, 0.22, 1.2, 6),
    m: xf(THREE, [0, 0.6, 0]), color: BARK });
  const layers = 7;
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1), R = 1.5 * (1 - t * 0.78), y = 1.0 + t * 3.9;
    const seg = 14, pos = [], idx = [];
    for (let j = 0; j <= seg; j++) {
      const a = j / seg * Math.PI * 2, rr = R * (0.86 + rnd() * 0.28);
      pos.push(Math.cos(a) * rr * 0.25, y + 0.55, Math.sin(a) * rr * 0.25);
      pos.push(Math.cos(a) * rr, y - 0.12 - rnd() * 0.15, Math.sin(a) * rr);
    }
    for (let j = 0; j < seg; j++) {
      const a = j * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    parts.push({ geo: g, m: xf(THREE), color: shade(THREE, leaf, 0.7 + t * 0.55) });
  }
  return mergeParts(THREE, parts);
}
// 垂柳: 斜干 + 冠团 + 垂枝缎带(上深下亮黄绿), 高约 4.4
export function willowGeometry(THREE, { seed = 1, leaf = 0x5da244 } = {}) {
  const rnd = seededRng(seed), parts = [];
  parts.push({ geo: new THREE.CylinderGeometry(0.16, 0.34, 2.4, 7),
    m: xf(THREE, [0.15, 1.2, 0], [0, 0, -0.12]), color: shade(THREE, BARK, 1.1) });
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26 + rnd() * 0.5;
    parts.push({ geo: blob(THREE, 0.68 - i * 0.05, 1, 0.18, rnd),
      m: xf(THREE, [0.3 + Math.cos(a) * 0.75, 3.5 + (i % 2) * 0.45, Math.sin(a) * 0.75],
        [rnd() * 3, rnd() * 3, 0], [1, 0.7, 1]),
      color: shade(THREE, leaf, 0.8 + rnd() * 0.3) });
  }
  const strands = 96;
  for (let i = 0; i < strands; i++) {
    const a = rnd() * 6.28, rad = 0.35 + rnd() * 1.45;
    const x0 = 0.3 + Math.cos(a) * rad, z0 = Math.sin(a) * rad;
    const y0 = 3.9 - rad * 0.35 + rnd() * 0.4, len = 2.0 + rnd() * 1.4;
    const seg = 4, pos = [], idx = [], w = 0.065 + rnd() * 0.045;
    const sway = (rnd() - 0.5) * 0.3;
    for (let j = 0; j <= seg; j++) {
      const t = j / seg;
      const x = x0 + Math.cos(a) * t * t * 0.35 + sway * t * t;
      const z = z0 + Math.sin(a) * t * t * 0.35, y = y0 - len * t;
      pos.push(x - w * (1 - t * 0.6), y, z, x + w * (1 - t * 0.6), y, z);
    }
    for (let j = 0; j < seg; j++) {
      const b = j * 2;
      idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const base = new THREE.Color(leaf);
    parts.push({ geo: g, m: xf(THREE),
      color: (x, y) => base.clone().multiplyScalar(0.8 + clamp((y0 - y) / len, 0, 1) * 0.7) });
  }
  return mergeParts(THREE, parts);
}
// 睡莲: 缺口圆盘叶(扇形缺 wedge, 边缘上卷, 放射明暗)+ 可选莲花
export function lilyGeometry(THREE, { seed = 1, bloom = 0, leaf = 0x3d8a3a } = {}) {
  const rnd = seededRng(seed), parts = [], R = 0.42;
  const seg = 22, notch = 0.5, pos = [0, 0.015, 0], idx = [];
  for (let i = 0; i <= seg; i++) {
    const a = notch / 2 + (i / seg) * (Math.PI * 2 - notch);
    const rr = R * (0.94 + rnd() * 0.1);
    pos.push(Math.cos(a) * rr, 0.05 + Math.sin(i * 2.3) * 0.012, Math.sin(a) * rr);
  }
  for (let i = 1; i <= seg; i++) idx.push(0, i + 1, i);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const base = new THREE.Color(leaf);
  parts.push({ geo: g, m: xf(THREE),
    color: (x, y, z) => base.clone().multiplyScalar(0.8 + clamp(Math.hypot(x, z) / R, 0, 1) * 0.4) });
  if (bloom) {
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      parts.push({ geo: leafGeo(THREE, 0.16, 0.06, -0.3),
        m: xf(THREE, [0.08, 0.05, 0.05], [0.55, a, 0]),
        color: shade(THREE, bloom, 0.9 + rnd() * 0.25) });
    }
    parts.push({ geo: new THREE.SphereGeometry(0.04, 8, 6),
      m: xf(THREE, [0.08, 0.1, 0.05]), color: 0xf2c94c });
  }
  return mergeParts(THREE, parts);
}
// 芦苇: 高弯叶束 + 香蒲穗(棕棒+细尖), 高约 1.7
export function reedGeometry(THREE, { seed = 1, leaf = 0x5c9440 } = {}) {
  const rnd = seededRng(seed), parts = [];
  for (let i = 0; i < 11; i++) {
    const a = rnd() * 6.28, r = rnd() * 0.16;
    parts.push({ geo: leafGeo(THREE, 1.25 + rnd() * 0.55, 0.035, 0.45),
      m: xf(THREE, [Math.cos(a) * r, 0, Math.sin(a) * r],
        [(rnd() - 0.5) * 0.35, a, (rnd() - 0.5) * 0.35]),
      color: shade(THREE, leaf, 0.75 + rnd() * 0.5) });
  }
  for (let i = 0; i < 3; i++) {
    const a = rnd() * 6.28, r = 0.05 + rnd() * 0.12;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, h = 1.35 + rnd() * 0.3;
    parts.push({ geo: new THREE.CylinderGeometry(0.012, 0.018, h, 5),
      m: xf(THREE, [x, h / 2, z]), color: STEM });
    parts.push({ geo: new THREE.CylinderGeometry(0.035, 0.04, 0.3, 7),
      m: xf(THREE, [x, h + 0.1, z]), color: 0x6e4526 });
    parts.push({ geo: new THREE.CylinderGeometry(0.004, 0.012, 0.22, 4),
      m: xf(THREE, [x, h + 0.36, z]), color: 0xc9b083 });
  }
  return mergeParts(THREE, parts);
}

export const VEGETATION_KINDS = {
  flower: flowerGeometry, shrub: shrubGeometry, broadleaf: broadleafGeometry,
  conifer: coniferGeometry, willow: willowGeometry, lily: lilyGeometry,
  reed: reedGeometry,
};
// placements: [{kind, variant:{...geoOpts}, x,y,z, scale, rotY, tint}]
// 同 kind+variant 合并一 InstancedMesh; tint 逐株色差(0.85–1.12 亮度+微色相)
export function makeVegetation(THREE, placements, { castShadow = true } = {}) {
  const group = new THREE.Group();
  const buckets = new Map();
  for (const p of placements) {
    const k = p.kind + '|' + JSON.stringify(p.variant || {});
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(p);
  }
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.92, flatShading: true, side: THREE.DoubleSide });
  const d = new THREE.Object3D(), col = new THREE.Color();
  let tris = 0;
  for (const [k, list] of buckets) {
    const kind = k.split('|')[0];
    const geo = VEGETATION_KINDS[kind](THREE, list[0].variant || {});
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, i) => {
      d.position.set(p.x, p.y || 0, p.z);
      d.rotation.set(0, p.rotY || 0, 0);
      const s = p.scale || 1;
      d.scale.set(s, s * (p.scaleY || 1), s);
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
      const t = p.tint ?? 0.5;
      col.setHSL(0.26 + (t - 0.5) * 0.03, 0.25, 0.5).multiplyScalar(1.7 + (t - 0.5) * 0.35);
      // instanceColor 与顶点色相乘: 中性灰附近微调, 防整体染色
      col.lerp(new THREE.Color(1, 1, 1), 0.72);
      mesh.setColorAt(i, col);
    });
    mesh.castShadow = castShadow && kind !== 'lily';
    mesh.receiveShadow = true;
    tris += (geo.attributes.position.count / 3) * list.length;
    group.add(mesh);
  }
  group.userData.stats = { placements: placements.length, buckets: buckets.size, tris };
  return group;
}

// bambooGeo:2026-12-17 自 materials/presets/vegetation(已退役 archive/)迁入,保留导出。
// 竹节凸环几何:半径随 sin^18 节律隆起 9%,节纹与纹理对齐靠调用方 UV。
export function bambooGeo(THREE){const g=new THREE.CylinderGeometry(.66,1,1,8,36);g.translate(0,.5,0);const p=g.attributes.position;for(let i=0;i<p.count;i++){const y=p.getY(i),node=Math.pow(Math.abs(Math.sin(y*Math.PI*7)),18);const s=1+node*.09;p.setX(i,p.getX(i)*s);p.setZ(i,p.getZ(i)*s);}g.computeVertexNormals();return g;}
