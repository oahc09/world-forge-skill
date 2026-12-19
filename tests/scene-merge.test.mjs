// systems/scene-merge 单测:材质签名/bake 顶点色/分桶守恒/跳过审计/
// 负行列式绕序/restore 可逆。fake THREE 只实现本件用到的面
// (Matrix4 列主序乘/逆/行列式、几何 clone+applyMatrix4、Object3D 树),
// 真 three 实渲量测见 systems/scene-merge.md(古镇 low draw 进档)。
import { mergeStaticScene, mergeSceneByMaterial, materialSignature }
  from '../adapters/threejs/systems/scene-merge.js';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

// ---- fake THREE ----
class Matrix4 {
  constructor(e) { this.elements = e ? [...e] :
    [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; }
  copy(m) { this.elements = [...m.elements]; return this; }
  multiplyMatrices(a, b) {
    const A = a.elements, B = b.elements, e = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      for (let k = 0; k < 4; k++) e[c * 4 + r] += A[k * 4 + r] * B[c * 4 + k];
    this.elements = e; return this;
  }
  determinant() {
    const e = this.elements;
    const m = (r, c) => e[c * 4 + r];
    return m(0,0)*(m(1,1)*(m(2,2)*m(3,3)-m(2,3)*m(3,2))
      -m(1,2)*(m(2,1)*m(3,3)-m(2,3)*m(3,1))
      +m(1,3)*(m(2,1)*m(3,2)-m(2,2)*m(3,1)))
      -m(0,1)*(m(1,0)*(m(2,2)*m(3,3)-m(2,3)*m(3,2))
      -m(1,2)*(m(2,0)*m(3,3)-m(2,3)*m(3,0))
      +m(1,3)*(m(2,0)*m(3,2)-m(2,2)*m(3,0)))
      +m(0,2)*(m(1,0)*(m(2,1)*m(3,3)-m(2,3)*m(3,1))
      -m(1,1)*(m(2,0)*m(3,3)-m(2,3)*m(3,0))
      +m(1,3)*(m(2,0)*m(3,1)-m(2,1)*m(3,0)))
      -m(0,3)*(m(1,0)*(m(2,1)*m(3,2)-m(2,2)*m(3,1))
      -m(1,1)*(m(2,0)*m(3,2)-m(2,2)*m(3,0))
      +m(1,2)*(m(2,0)*m(3,1)-m(2,1)*m(3,0)));
  }
  invert() { // Gauss-Jordan,测试矩阵规模小
    const n = 4, a = [];
    for (let r = 0; r < n; r++) {
      a.push([]);
      for (let c = 0; c < n; c++) a[r].push(this.elements[c * 4 + r]);
      for (let c = 0; c < n; c++) a[r].push(r === c ? 1 : 0);
    }
    for (let c = 0; c < n; c++) {
      let p = c;
      while (Math.abs(a[p][c]) < 1e-12) p++;
      [a[c], a[p]] = [a[p], a[c]];
      const d = a[c][c];
      for (let j = 0; j < 2 * n; j++) a[c][j] /= d;
      for (let r = 0; r < n; r++) if (r !== c) {
        const f = a[r][c];
        for (let j = 0; j < 2 * n; j++) a[r][j] -= f * a[c][j];
      }
    }
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++)
      this.elements[c * 4 + r] = a[r][n + c];
    return this;
  }
}
const trs = (x=0,y=0,z=0,ry=0,sx=1,sy=sx,sz=sx) => {
  const c = Math.cos(ry), s = Math.sin(ry);
  return new Matrix4([c*sx,0,-s*sx,0, 0,sy,0,0, s*sz,0,c*sz,0, x,y,z,1]);
};
class Object3D {
  constructor() {
    this.children = []; this.parent = null; this.visible = true;
    this.userData = {}; this.layers = { mask: 1 }; this.name = '';
    this.matrix = new Matrix4(); this.matrixWorld = new Matrix4();
  }
  onBeforeRender() {}
  onAfterRender() {}
  add(o) { if (o.parent) o.parent.remove(o); o.parent = this;
    this.children.push(o); return this; }
  remove(o) { const i = this.children.indexOf(o);
    if (i >= 0) { this.children.splice(i, 1); o.parent = null; } return this; }
  updateWorldMatrix(updateParents, updateChildren) {
    if (this.parent && updateParents) this.parent.updateWorldMatrix(true, false);
    if (this.parent) this.matrixWorld.multiplyMatrices(
      this.parent.matrixWorld, this.matrix);
    else this.matrixWorld.copy(this.matrix);
    if (updateChildren) for (const c of this.children)
      c.updateWorldMatrix(false, true);
  }
}
class BufferAttribute {
  constructor(array, itemSize, normalized = false) {
    this.array = array; this.itemSize = itemSize;
    this.count = array.length / itemSize; this.normalized = normalized;
  }
}
class BufferGeometry {
  constructor() {
    this.attributes = {}; this.index = null; this.groups = [];
    this.drawRange = { start: 0, count: Infinity };
    this.morphAttributes = {}; this.disposed = false;
  }
  setAttribute(n, a) { this.attributes[n] = a; return this; }
  setIndex(a) { this.index = a; return this; }
  clone() {
    const g = new BufferGeometry();
    for (const [n, a] of Object.entries(this.attributes))
      g.attributes[n] = new BufferAttribute(
        new a.array.constructor(a.array), a.itemSize, a.normalized);
    if (this.index) g.index = new BufferAttribute(
      new this.index.array.constructor(this.index.array), 1);
    g.groups = this.groups.map(x => ({ ...x }));
    return g;
  }
  applyMatrix4(m) {
    const e = m.elements, p = this.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.array[i*3], y = p.array[i*3+1], z = p.array[i*3+2];
      p.array[i*3]   = e[0]*x + e[4]*y + e[8]*z + e[12];
      p.array[i*3+1] = e[1]*x + e[5]*y + e[9]*z + e[13];
      p.array[i*3+2] = e[2]*x + e[6]*y + e[10]*z + e[14];
    }
    const n = this.attributes.normal;
    if (n) for (let i = 0; i < n.count; i++) {
      let x = e[0]*n.array[i*3] + e[4]*n.array[i*3+1] + e[8]*n.array[i*3+2];
      let y = e[1]*n.array[i*3] + e[5]*n.array[i*3+1] + e[9]*n.array[i*3+2];
      let z = e[2]*n.array[i*3] + e[6]*n.array[i*3+1] + e[10]*n.array[i*3+2];
      const l = Math.hypot(x, y, z) || 1;
      n.array[i*3] = x/l; n.array[i*3+1] = y/l; n.array[i*3+2] = z/l;
    }
    return this;
  }
  computeBoundingBox() {}
  computeBoundingSphere() {}
  dispose() { this.disposed = true; }
}
class Color {
  constructor(r=1,g=1,b=1) { this.isColor = true; this.r=r; this.g=g; this.b=b; }
  setRGB(r,g,b) { this.r=r; this.g=g; this.b=b; return this; }
  clone() { return new Color(this.r, this.g, this.b); }
}
class StdMat {
  constructor(o = {}) {
    this.type = 'MeshStandardMaterial'; this.uuid = 'm' + Math.random();
    this.name = ''; this.visible = true; this.userData = {};
    this.color = o.color || new Color(1,1,1);
    this.roughness = o.roughness ?? .9; this.metalness = o.metalness ?? 0;
    this.emissive = o.emissive || new Color(0,0,0);
    this.emissiveIntensity = o.emissiveIntensity ?? 1;
    this.map = o.map || null; this.transparent = !!o.transparent;
    this.opacity = o.opacity ?? 1; this.side = o.side ?? 0;
    this.vertexColors = !!o.vertexColors; this.fog = true;
    this.flatShading = !!o.flatShading; this.alphaTest = o.alphaTest ?? 0;
    this.depthWrite = o.depthWrite ?? true;
  }
  clone() {
    const m = new StdMat(); Object.assign(m, this);
    m.color = this.color.clone(); m.emissive = this.emissive.clone();
    m.userData = { ...this.userData }; m.disposed = false;
    return m;
  }
  dispose() { this.disposed = true; }
}
class Mesh extends Object3D {
  constructor(geo, mat) {
    super(); this.isMesh = true; this.geometry = geo; this.material = mat;
    this.castShadow = false; this.receiveShadow = false;
    this.renderOrder = 0; this.frustumCulled = true;
  }
}
const THREE = { Object3D, Group: Object3D, Mesh, BufferGeometry,
  BufferAttribute, Matrix4, Color };
const triGeo = ({ uv = true, color = null } = {}) => {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(
    new Float32Array([0,0,0, 1,0,0, 0,1,0]), 3));
  g.setAttribute('normal', new BufferAttribute(
    new Float32Array([0,0,1, 0,0,1, 0,0,1]), 3));
  if (uv) g.setAttribute('uv', new BufferAttribute(
    new Float32Array([0,0, 1,0, 0,1]), 2));
  if (color) g.setAttribute('color', new BufferAttribute(
    new Float32Array(color), color.length / 3));
  g.setIndex(new BufferAttribute(new Uint16Array([0,1,2]), 1));
  return g;
};
const mkMesh = (mat, x=0, geoOpts) => {
  const m = new Mesh(triGeo(geoOpts), mat);
  m.matrix = trs(x); m.castShadow = m.receiveShadow = true;
  return m;
};

// ---- 签名 ----
{
  const a = new StdMat({ color: new Color(1,0,0), roughness: .9 });
  const b = new StdMat({ color: new Color(0,0,1), roughness: .9 });
  ok(materialSignature(a) === materialSignature(b), 'bake sig ignores color');
  ok(materialSignature(a,{mode:'exact'}) !==
     materialSignature(b,{mode:'exact'}), 'exact sig keeps color');
  const c = new StdMat({ roughness: .5 });
  ok(materialSignature(a) !== materialSignature(c), 'sig roughness splits');
  const d = new StdMat({ emissive: new Color(1,.5,0), emissiveIntensity: 2 });
  ok(materialSignature(a) !== materialSignature(d), 'sig emissive splits');
  const t1 = { isTexture: true, uuid: 't1' }, t2 = { isTexture: true, uuid: 't2' };
  ok(materialSignature(new StdMat({map:t1})) !==
     materialSignature(new StdMat({map:t2})), 'sig map identity splits');
  ok(materialSignature(new StdMat({map:t1})) ===
     materialSignature(new StdMat({map:t1})), 'sig same map equal');
  const e = new StdMat(); e.onBeforeCompile = () => {};
  ok(materialSignature(e) === null, 'sig function prop null');
  const f = new StdMat(); f.userData = { hero: true };
  ok(materialSignature(a) !== materialSignature(f), 'sig userData splits');
}

// ---- bake 合并主路 ----
{
  const root = new Object3D();
  const cols = [new Color(1,0,0), new Color(0,.5,0), new Color(0,0,.25)];
  const meshes = cols.map((c, i) =>
    mkMesh(new StdMat({ color: c, roughness: .92 }), i * 3));
  meshes.forEach(m => root.add(m));
  const origPos = [...meshes[0].geometry.attributes.position.array];
  const h = mergeStaticScene(THREE, root);
  ok(h.merged.length === 1, 'bake 3->1 mesh');
  ok(h.audit.mergedSourceMeshes === 3 && h.audit.estMainDrawSaving === 2,
    'audit saving 2');
  ok(h.audit.estShadowDrawSaving === 2, 'audit shadow saving 2');
  ok(h.audit.trisMergedBefore === 3 && h.audit.trisMergedAfter === 3,
    'tris conserved');
  const g = h.merged[0].geometry;
  ok(g.attributes.position.count === 9, 'verts 9');
  const vc = g.attributes.color.array;
  ok(near(vc[0],1) && near(vc[1],0) && near(vc[9],0) && near(vc[10],.5) &&
     near(vc[20],.25), 'vertex colors baked linear');
  ok(h.merged[0].material.color.r === 1 &&
     h.merged[0].material.vertexColors === true, 'mat white+vertexColors');
  ok(h.merged[0].castShadow && h.merged[0].receiveShadow, 'shadow flags kept');
  ok(near(g.attributes.position.array[3], 1) &&
     near(g.attributes.position.array[9], 3), 'world offset baked');
  ok(root.children.length === 1 && root.children[0] === h.merged[0],
    'sources removed, merged mounted');
  ok(meshes[0].geometry.attributes.position.array.every(
    (v, i) => v === origPos[i]), 'source geometry untouched');
  // restore
  ok(h.restore() === true, 'restore true');
  ok(root.children.length === 3 &&
     root.children.every((m, i) => m === meshes[i]), 'restore order exact');
  ok(g.disposed && h.merged[0].material.disposed, 'merged disposed');
  ok(h.restore() === false, 'restore idempotent false');
}

// ---- 原顶点色相乘 / emissive 分桶 ----
{
  const root = new Object3D();
  const m1 = mkMesh(new StdMat({ color: new Color(.5,.5,.5),
    vertexColors: true }), 0, { color: [.5,1,1, .5,1,1, .5,1,1] });
  const m2 = mkMesh(new StdMat({ color: new Color(.5,.5,.5),
    vertexColors: true }), 3, { color: [1,1,1, 1,1,1, 1,1,1] });
  root.add(m1); root.add(m2);
  const h = mergeStaticScene(THREE, root);
  const vc = h.merged[0].geometry.attributes.color.array;
  ok(near(vc[0], .25) && near(vc[1], .5) && near(vc[9], .5),
    'existing vertex color multiplied');
}
{
  const root = new Object3D();
  const lit = () => new StdMat({ emissive: new Color(1,.6,.2),
    emissiveIntensity: 1.15, roughness: .4 });
  root.add(mkMesh(lit(), 0)); root.add(mkMesh(lit(), 3));
  root.add(mkMesh(new StdMat({ roughness: .4 }), 6));
  root.add(mkMesh(new StdMat({ roughness: .4 }), 9));
  const h = mergeStaticScene(THREE, root);
  ok(h.merged.length === 2, 'emissive bucket separate');
  ok(h.merged.some(m => near(m.material.emissive.r, 1)),
    'emissive preserved in clone');
}

// ---- 分桶守恒:cast/renderOrder/layers/属性集/keyFn ----
{
  const root = new Object3D();
  const a = mkMesh(new StdMat(), 0), b = mkMesh(new StdMat(), 3);
  b.castShadow = false;
  const c = mkMesh(new StdMat(), 6), d = mkMesh(new StdMat(), 9);
  d.renderOrder = 2;
  const e = mkMesh(new StdMat(), 12), f = mkMesh(new StdMat(), 15);
  f.layers.mask = 2;
  [a,b,c,d,e,f].forEach(m => root.add(m));
  const h = mergeStaticScene(THREE, root);
  // a,c,e 同桶; b/d/f 各单例不动
  ok(h.merged.length === 1 && h.audit.mergedSourceMeshes === 3,
    'cast/order/layers split to singletons');
  ok(h.audit.singletonBuckets === 3, 'singletons counted');
  ok(root.children.includes(b) && root.children.includes(d) &&
     root.children.includes(f), 'singletons untouched');
}
{
  const root = new Object3D();
  root.add(mkMesh(new StdMat(), 0));
  root.add(mkMesh(new StdMat(), 3, { uv: false }));
  root.add(mkMesh(new StdMat(), 6));
  const h = mergeStaticScene(THREE, root);
  ok(h.audit.mergedSourceMeshes === 2, 'attribute set splits');
}
{
  const root = new Object3D();
  const a = mkMesh(new StdMat(), 0); a.userData.cell = 'A';
  const b = mkMesh(new StdMat(), 3); b.userData.cell = 'B';
  // userData 进签名本就会分桶;keyFn 用 name 演示空间格
  a.userData = {}; b.userData = {}; a.name = 'cellA'; b.name = 'cellB';
  root.add(a); root.add(b);
  const h = mergeStaticScene(THREE, root, { keyFn: m => m.name });
  ok(h.merged.length === 0 && h.audit.singletonBuckets === 2,
    'keyFn splits buckets');
}

// ---- 跳过审计 ----
{
  const root = new Object3D();
  const good1 = mkMesh(new StdMat(), 0), good2 = mkMesh(new StdMat(), 3);
  const inst = mkMesh(new StdMat(), 6); inst.isInstancedMesh = true;
  const skin = mkMesh(new StdMat(), 9); skin.isSkinnedMesh = true;
  const shader = mkMesh({ type: 'ShaderMaterial', visible: true,
    userData: {}, clone() { return this; } }, 12);
  const multi = mkMesh([new StdMat(), new StdMat()], 15);
  const trans = mkMesh(new StdMat({ transparent: true, opacity: .14 }), 18);
  const trans2 = mkMesh(new StdMat({ transparent: true, opacity: .14 }), 21);
  const hiddenGrp = new Object3D(); hiddenGrp.visible = false;
  hiddenGrp.add(mkMesh(new StdMat(), 24));
  const dyn = mkMesh(new StdMat(), 27); dyn.userData.wfDynamic = true;
  const filt = mkMesh(new StdMat(), 30); filt.name = 'hero';
  [good1, good2, inst, skin, shader, multi, trans, trans2, hiddenGrp, dyn,
   filt].forEach(m => root.add(m));
  const h = mergeStaticScene(THREE, root,
    { filter: m => m.name !== 'hero' });
  const R = h.audit.skippedByReason;
  ok(h.merged.length === 1, 'skip scene still merges good pair');
  ok(R.instanced === 1 && R.skinned === 1 && R['shader-material'] === 1 &&
     R['multi-material'] === 1 && R['transparent-opt-out'] === 2 &&
     R.invisible === 1 && R['userData-opt-out'] === 1 && R.filter === 1,
    'skip reasons audited');
  ok(root.children.includes(trans) && root.children.includes(inst),
    'skipped stay in scene');
  // transparent opt-in
  const h2 = mergeStaticScene(THREE, root, { transparent: true });
  ok(h2.merged.some(m => m.material.transparent), 'transparent opt-in merges');
  ok(h2.audit.warnings.some(w => w.includes('transparent')),
    'transparent warning declared');
}

// ---- 负行列式绕序 / 嵌套与 root 变换 ----
{
  const root = new Object3D();
  const a = mkMesh(new StdMat(), 0);
  const b = mkMesh(new StdMat(), 0);
  b.matrix = trs(5, 0, 0, 0, -1, 1, 1); // 镜像
  root.add(a); root.add(b);
  const h = mergeStaticScene(THREE, root);
  const idx = h.merged[0].geometry.index.array;
  ok(idx[0]===0 && idx[1]===1 && idx[2]===2, 'normal winding kept');
  ok(idx[3]===3 && idx[4]===5 && idx[5]===4, 'mirrored winding flipped');
  const pos = h.merged[0].geometry.attributes.position.array;
  ok(near(pos[12], 4), 'mirrored x baked (5-1)');
}
{
  const root = new Object3D(); root.matrix = trs(10);
  const grp = new Object3D(); grp.matrix = trs(2);
  const a = mkMesh(new StdMat(), 0), b = mkMesh(new StdMat(), 3);
  grp.add(a); root.add(grp); root.add(b);
  const h = mergeStaticScene(THREE, root);
  const pos = h.merged[0].geometry.attributes.position.array;
  // a 世界 x=12,相对 root=2;b 世界 13,相对=3
  ok(near(pos[0], 2) && near(pos[9], 3), 'nested+root transform relative bake');
  h.restore();
  ok(grp.children[0] === a && root.children.includes(grp),
    'restore nested parent');
}

// ---- 单材质几何组(BoxGeometry 六面组)照常合并 ----
{
  const root = new Object3D();
  const a = mkMesh(new StdMat(), 0), b = mkMesh(new StdMat(), 3);
  a.geometry.groups = [{ start: 0, count: 3, materialIndex: 0 },
    { start: 0, count: 3, materialIndex: 1 }];
  b.geometry.groups = a.geometry.groups;
  root.add(a); root.add(b);
  const h = mergeStaticScene(THREE, root);
  ok(h.merged.length === 1 && h.audit.trisMergedAfter === 2,
    'single-material groups merge (renderer ignores groups)');
}

// ---- exact 模式 / 参数校验 / 别名 ----
{
  const root = new Object3D();
  root.add(mkMesh(new StdMat({ color: new Color(1,0,0) }), 0));
  root.add(mkMesh(new StdMat({ color: new Color(0,1,0) }), 3));
  root.add(mkMesh(new StdMat({ color: new Color(1,0,0) }), 6));
  const h = mergeStaticScene(THREE, root, { mode: 'exact' });
  ok(h.merged.length === 1 && h.audit.mergedSourceMeshes === 2,
    'exact merges only identical color');
  ok(h.merged[0].material.vertexColors === false &&
     near(h.merged[0].material.color.r, 1), 'exact keeps material as-is');
}
{
  let threw = 0;
  try { mergeStaticScene(THREE, new Object3D(), { mode: 'x' }); }
  catch { threw++; }
  try { mergeStaticScene(THREE, new Object3D(), { minBucketSize: 0 }); }
  catch { threw++; }
  try { mergeStaticScene(THREE, mkMesh(new StdMat())); } catch { threw++; }
  ok(threw === 3, 'invalid args throw');
  ok(mergeSceneByMaterial === mergeStaticScene, 'alias exported');
}

console.log(`scene-merge: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
