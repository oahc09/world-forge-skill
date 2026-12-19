// systems/scene-merge @approx — 场景级静态合并:跨组/跨栋按材质签名分桶,
// 把 N 个静态 mesh 冻成每桶 1 个 mesh,draw ∝ 桶数而非物件数。
// 规格:spec/perf-tiers.md §3/§7(draw 账)、spec/engine-architecture.md(提交账)。
// 原理:draw call 按 mesh×pass 付账(physical),同材质语义的几何拼进同一
// BufferGeometry 后主帧与影图各只提交一次;三角数不变,省的是提交不是面数。
// 两种模式:
//   bake(默认) diffuse 色烘进顶点色、材质 color 置白+vertexColors——
//     颜色不同但其余材质参数全同的 mesh 可同桶(建筑墙色/瓦色/街面色)。
//     顶点色在 three 里按线性工作空间直乘,烘入 material.color 的线性
//     分量即恒等变换,不经 sRGB 编解码;原有顶点色与材质色相乘保留。
//   exact 材质签名逐项全等(含 color)才同桶,零烘焙,适合不信任烘焙时。
// 签名 = material.type + 全部自有属性序列化(排除 uuid/name/version;
// bake 另排除 color/vertexColors):roughness/metalness/emissive+强度/
// 贴图身份(uuid)/side/transparent/opacity/blending/depth/stencil/
// alphaTest/flatShading/fog/userData/defines/clippingPlanes 全进签名,
// 任一不同即分桶——语义不靠「看起来差不多」合并。贴图不同(哪怕同族
// 程序纹理不同种子/repeat)永不同桶,纹理细节不丢、也不冒充能丢。
// 分桶键另含 castShadow/receiveShadow/renderOrder/layers.mask/属性集:
// 阴影提交与接收、透明排序档、层可见性逐桶守恒。负行列式(镜像缩放)
// 烘入几何时翻转三角形绕序(three applyMatrix4 不翻绕序,渲染器靠
// matrixWorld 行列式翻 frontFace,烘焙后须自理,否则面剔除反转)。
// 安全跳过(审计逐件记 reason,不静默):不可见子树、InstancedMesh
// (实例色/实例矩阵语义不展开)、SkinnedMesh/BatchedMesh、ShaderMaterial
// (uniform 不可序列化核验)、多材质(几何组只在材质数组时参与提交,
// 单材质 groups 如 BoxGeometry 六面组被渲染器忽略,合并丢组无语义损失)、
// drawRange、morph、
// customDepth/DistanceMaterial(影语义)、onBefore/AfterRender 自定义回调、
// 交错属性、材质自有函数(onBeforeCompile 等)、userData.noMerge/
// wfDynamic/wfPickable、filter 否决。透明默认跳过(合并改逐物排序为
// 逐桶排序),transparent:true 显式 opt-in 并在 audit.warnings 声明。
// 可逆:原 mesh 只摘除不 dispose,restore() 摘合并件(dispose 其几何与
// 克隆材质)并按原父节点+原序位放回;二次 restore 返回 false。
// 边界:静态冻结——合并后源物件的位移/显隐/材质动画不再生效,动态件
// 用 filter/userData 排除;拾取粒度变粗(合并件一个包围体),pickable
// 件排除;视锥剔除粒度变粗(桶包围体跨场景≈恒提交),可用 keyFn 按
// 空间格/栋号加键换剔除粒度,代价是桶数(draw)回升,declare 写明取舍。
// 顺序纪律:先 LOD/分档决策(applySceneTier 隐藏/关影)再合并——合并后
// 包围体是整桶尺度,逐 mesh LOD 判据失效(spec/perf-tiers.md §7)。
// THREE 由调用方注入,本件不 import;纯签名核可 node 单测。

const BAKE_TYPES = new Set([
  'MeshStandardMaterial', 'MeshPhysicalMaterial', 'MeshBasicMaterial',
  'MeshLambertMaterial', 'MeshPhongMaterial', 'MeshToonMaterial',
  'MeshMatcapMaterial',
]);
const SKIP_KEYS = new Set(['uuid', 'name', 'version']);
const texIds = new WeakMap();
let texSeq = 0;
function texId(t) {
  if (t.uuid) return t.uuid;
  if (!texIds.has(t)) texIds.set(t, `anon${++texSeq}`);
  return texIds.get(t);
}

// 材质属性序列化:不可核验的值(函数/NaN/循环)返回 null -> 整件跳过。
function ser(v, seen = new Set()) {
  if (v === null || v === undefined) return null;
  const t = typeof v;
  if (t === 'number') return Number.isFinite(v) ? String(v === 0 ? 0 : v) : undefined;
  if (t === 'string' || t === 'boolean') return JSON.stringify(v);
  if (t !== 'object') return undefined; // function/symbol/bigint
  if (v.isTexture) return `tex#${texId(v)}`;
  if (seen.has(v)) return undefined;
  seen.add(v);
  let out;
  if (Array.isArray(v)) {
    const parts = v.map(x => ser(x, seen));
    out = parts.includes(undefined) ? undefined : `[${parts.join(',')}]`;
  } else if (v.isColor) out = `c(${ser(v.r)},${ser(v.g)},${ser(v.b)})`;
  else if (v.isPlane) out = `pl(${ser(v.normal, seen)},${ser(v.constant)})`;
  else if (v.isVector2) out = `v2(${ser(v.x)},${ser(v.y)})`;
  else if (v.isVector3) out = `v3(${ser(v.x)},${ser(v.y)},${ser(v.z)})`;
  else if (v.isVector4) out = `v4(${ser(v.x)},${ser(v.y)},${ser(v.z)},${ser(v.w)})`;
  else if (v.isEuler) out = `eu(${ser(v.x)},${ser(v.y)},${ser(v.z)},${JSON.stringify(v.order)})`;
  else if (v.isMatrix3 || v.isMatrix4) out = `m(${[...v.elements].map(x => ser(x)).join(',')})`;
  else {
    const parts = [];
    for (const k of Object.keys(v).sort()) {
      if (v[k] === undefined) continue;
      const s = ser(v[k], seen);
      if (s === undefined) { out = undefined; parts.length = 0; break; }
      parts.push(`${k}:${s}`);
    }
    if (parts.length || Object.keys(v).length === 0) out = `{${parts.join(',')}}`;
  }
  seen.delete(v);
  return out;
}

// 材质签名:同签名 <=> 渲染语义全等(bake 时 color 除外,色走顶点)。
// 返回 null 表示含不可序列化语义,调用方必须跳过该 mesh。
export function materialSignature(mat, { mode = 'bake' } = {}) {
  if (!mat || typeof mat !== 'object') return null;
  const parts = [mat.type || 'Material'];
  for (const k of Object.keys(mat).sort()) {
    if (SKIP_KEYS.has(k)) continue;
    if (mode === 'bake' && (k === 'color' || k === 'vertexColors')) continue;
    const v = mat[k];
    if (v === undefined) continue;
    if (typeof v === 'function') return null; // onBeforeCompile 等自有回调
    const s = ser(v);
    if (s === undefined) return null;
    parts.push(`${k}=${s}`);
  }
  return parts.join('|');
}

function triCount(geo) {
  const n = geo.index ? geo.index.count : geo.attributes.position.count;
  return n / 3;
}

function skipReason(THREE, mesh, opts, protoCallbacks) {
  const ud = mesh.userData || {};
  if (ud.noMerge || ud.wfDynamic || ud.wfPickable) return 'userData-opt-out';
  if (mesh.isInstancedMesh) return 'instanced';
  if (mesh.isSkinnedMesh) return 'skinned';
  if (mesh.isBatchedMesh) return 'batched';
  if (Array.isArray(mesh.material)) return 'multi-material';
  const mat = mesh.material, geo = mesh.geometry;
  if (!mat || !geo || !geo.attributes || !geo.attributes.position) return 'no-geometry';
  if (mat.visible === false) return 'material-invisible';
  if (mat.type === 'ShaderMaterial' || mat.type === 'RawShaderMaterial')
    return 'shader-material';
  if (opts.mode === 'bake' && !BAKE_TYPES.has(mat.type)) return 'bake-unsupported';
  if (mat.transparent && !opts.transparent) return 'transparent-opt-out';
  if (mesh.customDepthMaterial || mesh.customDistanceMaterial)
    return 'custom-depth-material';
  if (protoCallbacks &&
      (mesh.onBeforeRender !== protoCallbacks.onBeforeRender ||
       mesh.onAfterRender !== protoCallbacks.onAfterRender))
    return 'render-callback';
  if (geo.morphAttributes && Object.keys(geo.morphAttributes).length)
    return 'morph';
  if (mesh.morphTargetInfluences && mesh.morphTargetInfluences.length)
    return 'morph';
  const full = geo.index ? geo.index.count : geo.attributes.position.count;
  // 单材质时渲染器忽略 geometry.groups(BoxGeometry 六面组照常合并);
  // 多材质已在上面跳过,组语义无从丢失。
  if (geo.drawRange && (geo.drawRange.start !== 0 ||
      geo.drawRange.count !== Infinity)) return 'draw-range';
  if (geo.attributes.position.itemSize !== 3) return 'position-itemsize';
  for (const a of Object.values(geo.attributes))
    if (a.isInterleavedBufferAttribute) return 'interleaved-attribute';
  if (full === 0) return 'empty-geometry';
  if (opts.filter && !opts.filter(mesh)) return 'filter';
  return null;
}

function attrKey(geo, mode) {
  const parts = [];
  for (const name of Object.keys(geo.attributes).sort()) {
    const a = geo.attributes[name];
    if (mode === 'bake' && name === 'color') {
      parts.push(`color:${a.itemSize === 4 ? 4 : 3}`);
      continue;
    }
    parts.push(`${name}:${a.itemSize}:${a.normalized ? 1 : 0}:${
      a.array ? a.array.constructor.name : '?'}`);
  }
  if (mode === 'bake' && !geo.attributes.color) parts.push('color:3');
  return parts.sort().join(',');
}

// 把一桶源 mesh 烘成单几何:世界变换相对 root 烘入,负行列式翻绕序,
// bake 模式写顶点色(材质线性色 × 原顶点色)。源几何不改动(clone 后变换)。
function buildBucketGeometry(THREE, bucket, rootInv, mode) {
  const attrNames = new Set();
  const prepared = bucket.map(mesh => {
    const rel = new THREE.Matrix4().multiplyMatrices(rootInv, mesh.matrixWorld);
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(rel);
    for (const n of Object.keys(geo.attributes)) attrNames.add(n);
    if (mode === 'bake') attrNames.add('color');
    return { mesh, geo, flip: rel.determinant() < 0 };
  });
  const totalVerts = prepared.reduce(
    (s, p) => s + p.geo.attributes.position.count, 0);
  const totalIdx = prepared.reduce((s, p) => s +
    (p.geo.index ? p.geo.index.count : p.geo.attributes.position.count), 0);
  const out = new THREE.BufferGeometry();
  for (const name of [...attrNames].sort()) {
    const ref = prepared.find(p => p.geo.attributes[name])?.geo.attributes[name];
    const itemSize = name === 'color' && mode === 'bake'
      ? (bucket[0].geometry.attributes.color?.itemSize === 4 ? 4 : 3)
      : ref.itemSize;
    const Ctor = name === 'color' && mode === 'bake'
      ? Float32Array : ref.array.constructor;
    const arr = new Ctor(totalVerts * itemSize);
    let off = 0;
    for (const p of prepared) {
      const n = p.geo.attributes.position.count;
      if (name === 'color' && mode === 'bake') {
        const c = p.mesh.material.color || { r: 1, g: 1, b: 1 };
        const src = p.geo.attributes.color;
        const hadVC = p.mesh.material.vertexColors && src;
        for (let i = 0; i < n; i++) {
          const o = (off + i) * itemSize;
          arr[o] = c.r * (hadVC ? src.array[i * src.itemSize] : 1);
          arr[o + 1] = c.g * (hadVC ? src.array[i * src.itemSize + 1] : 1);
          arr[o + 2] = c.b * (hadVC ? src.array[i * src.itemSize + 2] : 1);
          if (itemSize === 4)
            arr[o + 3] = hadVC && src.itemSize === 4 ? src.array[i * 4 + 3] : 1;
        }
      } else {
        const a = p.geo.attributes[name];
        // 属性集已进分桶键,同桶必齐;缺失只可能是 bake 新造 color(上支)。
        arr.set(a.array.subarray(0, n * itemSize), off * itemSize);
      }
      off += n;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, itemSize,
      name === 'color' && mode === 'bake' ? false : !!ref.normalized));
  }
  const idx = new (totalVerts > 65535 ? Uint32Array : Uint16Array)(totalIdx);
  let io = 0, vo = 0;
  for (const p of prepared) {
    const n = p.geo.attributes.position.count;
    const src = p.geo.index ? p.geo.index.array : null;
    const cnt = src ? src.length : n;
    for (let i = 0; i < cnt; i += 3) {
      const a = vo + (src ? src[i] : i);
      const b = vo + (src ? src[i + 1] : i + 1);
      const c = vo + (src ? src[i + 2] : i + 2);
      idx[io++] = a;
      idx[io++] = p.flip ? c : b;
      idx[io++] = p.flip ? b : c;
    }
    vo += n;
  }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  if (out.computeBoundingBox) out.computeBoundingBox();
  if (out.computeBoundingSphere) out.computeBoundingSphere();
  return out;
}

export function mergeStaticScene(THREE, root, opts = {}) {
  const mode = opts.mode ?? 'bake';
  if (mode !== 'bake' && mode !== 'exact')
    throw new RangeError(`mode must be bake|exact, got ${JSON.stringify(mode)}`);
  const minBucket = opts.minBucketSize ?? 2;
  if (!Number.isInteger(minBucket) || minBucket < 1)
    throw new RangeError(`minBucketSize must be integer >=1, got ${minBucket}`);
  if (!root || root.isMesh)
    throw new TypeError('root must be a Group/Scene, not a Mesh');
  const o = { mode, transparent: !!opts.transparent, filter: opts.filter };
  const proto = THREE.Object3D ? new THREE.Object3D() : null;

  root.updateWorldMatrix(true, true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();

  // 规划相:只读遍历,场景未动;构建全成后才摘除(失败不留半成品)。
  const audit = {
    mode, scannedMeshes: 0, mergedSourceMeshes: 0, mergedMeshes: 0,
    singletonBuckets: 0, skipped: [], skippedByReason: {},
    trisMergedBefore: 0, trisMergedAfter: 0,
    verticesMergedBefore: 0, verticesMergedAfter: 0,
    estMainDrawSaving: 0, estShadowDrawSaving: 0,
    buckets: [], warnings: [],
  };
  const skip = (mesh, reason) => {
    audit.skipped.push({ name: mesh.name || '(unnamed)', reason });
    audit.skippedByReason[reason] = (audit.skippedByReason[reason] || 0) + 1;
  };
  const buckets = new Map();
  // mesh 的子 mesh 同样遍历(挂件),可见链向下传。
  const walkAll = (node, visibleChain) => {
    const vis = visibleChain && node.visible !== false;
    if (node !== root && node.isMesh) {
      audit.scannedMeshes++;
      if (!vis) skip(node, 'invisible');
      else {
        const reason = skipReason(THREE, node, o, proto);
        if (reason) skip(node, reason);
        else {
          const sig = materialSignature(node.material, { mode });
          if (sig === null) skip(node, 'unserializable-material');
          else {
            const key = [sig, node.castShadow ? 1 : 0,
              node.receiveShadow ? 1 : 0, node.renderOrder || 0,
              node.layers ? node.layers.mask : 1,
              attrKey(node.geometry, mode),
              opts.keyFn ? String(opts.keyFn(node)) : ''].join('\n');
            if (!buckets.has(key)) buckets.set(key, []);
            buckets.get(key).push(node);
          }
        }
      }
    }
    for (const child of [...(node.children || [])]) walkAll(child, vis);
  };
  walkAll(root, true);

  const plan = [];
  for (const bucket of buckets.values()) {
    if (bucket.length < minBucket) { audit.singletonBuckets++; continue; }
    plan.push(bucket);
  }
  if (o.transparent && plan.some(b => b[0].material.transparent))
    audit.warnings.push(
      'transparent merged: per-object sort becomes per-bucket sort; ' +
      'overlapping transparent surfaces may reorder');
  if (plan.length)
    audit.warnings.push(
      'static freeze: merged sources no longer move/hide/animate; ' +
      'frustum culling and picking granularity coarsen to bucket bounds');

  // 构建相:合并件全建好才动场景图。
  const built = plan.map((bucket, i) => {
    const src = bucket[0];
    const geo = buildBucketGeometry(THREE, bucket, rootInv, mode);
    const mat = src.material.clone();
    if (mode === 'bake') {
      if (mat.color && mat.color.setRGB) mat.color.setRGB(1, 1, 1);
      mat.vertexColors = true;
    }
    mat.name = `${opts.namePrefix ?? 'wf-merge'}-${i}`;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = mat.name;
    mesh.castShadow = !!src.castShadow;
    mesh.receiveShadow = !!src.receiveShadow;
    mesh.renderOrder = src.renderOrder || 0;
    if (mesh.layers && src.layers) mesh.layers.mask = src.layers.mask;
    mesh.frustumCulled = bucket.every(m => m.frustumCulled !== false);
    mesh.userData.wfSceneMerge = { sources: bucket.length, mode };
    const tris = bucket.reduce((s, m) => s + triCount(m.geometry), 0);
    audit.buckets.push({
      sources: bucket.length, castShadow: mesh.castShadow,
      receiveShadow: mesh.receiveShadow,
      transparent: !!src.material.transparent,
      materialType: src.material.type, tris,
      vertices: geo.attributes.position.count,
    });
    audit.mergedSourceMeshes += bucket.length;
    audit.trisMergedBefore += tris;
    audit.trisMergedAfter += triCount(geo);
    audit.verticesMergedBefore += bucket.reduce(
      (s, m) => s + m.geometry.attributes.position.count, 0);
    audit.verticesMergedAfter += geo.attributes.position.count;
    if (mesh.castShadow)
      audit.estShadowDrawSaving += bucket.length - 1;
    return { bucket, mesh };
  });
  audit.mergedMeshes = built.length;
  audit.estMainDrawSaving = audit.mergedSourceMeshes - audit.mergedMeshes;

  // 提交相:记录原父/原序位后摘源、挂合并件(root 直属,变换已烘相对 root)。
  const removed = [];
  for (const { bucket } of built)
    for (const m of bucket)
      removed.push({ mesh: m, parent: m.parent,
        index: m.parent ? m.parent.children.indexOf(m) : -1 });
  for (const r of removed) if (r.parent) r.parent.remove(r.mesh);
  for (const { mesh } of built) root.add(mesh);

  let restored = false;
  return {
    merged: built.map(b => b.mesh),
    audit,
    restore() {
      if (restored) return false;
      restored = true;
      for (const { mesh } of built) {
        if (mesh.parent) mesh.parent.remove(mesh);
        if (mesh.geometry.dispose) mesh.geometry.dispose();
        if (mesh.material.dispose) mesh.material.dispose();
      }
      // 同父按原序位升序放回,序位才逐个对齐。
      const byParent = new Map();
      for (const r of removed) {
        if (!r.parent) continue;
        if (!byParent.has(r.parent)) byParent.set(r.parent, []);
        byParent.get(r.parent).push(r);
      }
      for (const [parent, list] of byParent) {
        list.sort((a, b) => a.index - b.index);
        for (const r of list) {
          parent.add(r.mesh);
          const kids = parent.children;
          kids.splice(kids.indexOf(r.mesh), 1);
          kids.splice(Math.min(r.index, kids.length), 0, r.mesh);
        }
      }
      return true;
    },
  };
}

export { mergeStaticScene as mergeSceneByMaterial };
