// detail/structure-runtime @approx
// 生成质量 01-03 的真实生成器调用路径:把 generation-quality 的
// 审计纯核接进生成流程——01 分层生成特征件清单并按观察距离衰减
// 微观层,02 生成时建拓扑图并修正违规(修正记 repairLog),03 对
// 两件包围盒算接触面并输出位置偏移与倒角参数。规格
// spec/generation-quality-mechanisms.md §01-03。
// 复用而非重写:层计划/三审计来自 generation-quality,种子流来自
// engine-kernels 的 mulberry32,层级名与 assembly-frames 的
// ASSEMBLY_LEVELS 同序(primary/secondary/tertiary≈micro)。
// 引擎无关纯计算,不 import THREE。Three 适配消费方式(注释):
// 01 每层特征件 -> 一个 InstancedMesh,矩阵由 position/scale/
// orientation 组装,amplitude 作位移/法线扰动强度上限;02 新增的
// support 边 -> 生成支撑件网格,nest/branch 边只作层级与朝向约束;
// 03 offset 加到可动件 mesh.position,bevelRadius 喂倒角盒几何或
// 边缘高光宽度,corrected 包围盒回写碰撞/拾取盒。
// 非法输入 fail-closed:结构性坏输入(未知引用、重复 id、非法
// 尺寸)抛错;可修正违规在 repair 开时修正并记录,关时原样交给
// 审计判负(bypass 对照),不静默钳制冒充正常。
// 数值带为 estimated/tuned 起始档,未跨题标定,PARTIAL:真 GPU
// 实渲与独立评审未验,不宣称画面达标。
import {
  multiScalePlan, multiScaleAudit, topologyAudit, junctionAudit, SCALE_LAYERS,
} from './generation-quality.js';
import { mulberry32 } from './engine-kernels.js';

const finite = x => typeof x === 'number' && Number.isFinite(x);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
function req(cond, msg) { if (!cond) throw new Error('structure-runtime: ' + msg); }
function vec3(v, name) {
  req(Array.isArray(v) && v.length === 3 && v.every(finite), name + ' must be [x,y,z] finite');
  return [v[0], v[1], v[2]];
}
// 字符串/数字种子 -> uint32(FNV-1a),再喂 mulberry32;每层独立
// 命名种子流,改一层件数不扰动其它层的位置序列。
function seedStream(seed, stream) {
  req(typeof seed === 'string' || finite(seed), 'seed must be a string or finite number');
  const s = String(seed) + '::' + stream;
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return mulberry32(h >>> 0);
}
function randomDirection(rand) {
  const z = rand() * 2 - 1, th = rand() * Math.PI * 2;
  const r = Math.sqrt(Math.max(0, 1 - z * z));
  return [r * Math.cos(th), r * Math.sin(th), z];
}

// ---------- 01 多尺度形体:分层生成 + 距离适配 ----------
// 输入主体描述 span/seed/层预算,输出三层特征件清单(位置/尺度/
// 振幅/父级)。距离适配只动微观层:观察距离超过参考距离后,
// 微观密度按 ref/dist 线性衰减、振幅按 sqrt(ref/dist) 衰减
// (estimated/tuned,未跨题标定);主轮廓与中层逐件不变,远距
// 剪影不漂移。微观件按生成顺序取前缀,远距清单是近距清单的
// 子集,不会远距冒出近距没有的细节。
export const DEFAULT_LAYER_BUDGET = Object.freeze({ primary: 6, secondary: 24, micro: 96 });
const MAX_FEATURES = 100000; // 防失控预算把生成器拖死,超限抛错不截断

export function distanceAdaptation({ span, viewDistance, referenceDistance } = {}) {
  req(finite(span) && span > 0, 'span must be > 0');
  req(finite(viewDistance) && viewDistance > 0, 'viewDistance must be > 0');
  const ref = referenceDistance ?? span * 3; // tuned:三倍跨度内微观全密度
  req(finite(ref) && ref > 0, 'referenceDistance must be > 0');
  const t = Math.min(1, ref / viewDistance);
  return { referenceDistance: ref, densityFactor: t, amplitudeFactor: Math.sqrt(t) };
}

export function generateMultiScaleFeatures({
  span = 1, seed = 1, ratio = 6, layerBudget = DEFAULT_LAYER_BUDGET,
  center = [0, 0, 0], viewDistance, referenceDistance, distanceAdapt = true,
} = {}) {
  req(layerBudget && typeof layerBudget === 'object' && !Array.isArray(layerBudget),
    'layerBudget must be an object {primary, secondary, micro}');
  for (const k of Object.keys(layerBudget))
    req(SCALE_LAYERS.includes(k), 'unknown layer in layerBudget: ' + k);
  const requested = {};
  let total = 0;
  for (const name of SCALE_LAYERS) {
    const n = layerBudget[name] ?? 0;
    req(Number.isInteger(n) && n >= 0, 'layerBudget.' + name + ' must be a non-negative integer');
    requested[name] = n; total += n;
  }
  req(requested.primary >= 1, 'layerBudget.primary must be >= 1: no silhouette, no subject');
  req(requested.micro === 0 || requested.secondary >= 1,
    'micro features need secondary parents: layerBudget.secondary must be >= 1');
  req(total <= MAX_FEATURES, 'layerBudget total ' + total + ' exceeds cap ' + MAX_FEATURES);
  const c = vec3(center, 'center');
  const plan = multiScalePlan({ span, ratio }); // span/ratio 非法在此抛错
  const dist = viewDistance ?? span * 3;
  const adapt = distanceAdapt
    ? distanceAdaptation({ span, viewDistance: dist, referenceDistance })
    : { referenceDistance: referenceDistance ?? span * 3, densityFactor: 1, amplitudeFactor: 1 };
  req(finite(dist) && dist > 0, 'viewDistance must be > 0');

  const layers = {};
  let parents = null;
  for (const [i, name] of SCALE_LAYERS.entries()) {
    const layerPlan = plan.layers[i];
    const rand = seedStream(seed, 'multiscale-' + name);
    const emitted = name === 'micro'
      ? Math.floor(requested.micro * adapt.densityFactor)
      : requested[name];
    const features = [];
    // 先按请求量生成完整序列再取前缀:远距子集关系由此成立,
    // 且同种子下近/远距同序号件位置一致(振幅另行衰减)。
    for (let k = 0; k < requested[name]; k++) {
      const dir = randomDirection(rand);
      const parent = parents ? parents[Math.floor(rand() * parents.length)] : null;
      const anchor = parent ? parent.position : c;
      // 子件落在父件尺度内(estimated:父尺度 0.35 倍半径内),
      // 主轮廓件落在 span/4 半径内,剪影由 primary 尺度决定。
      const spread = parent ? parent.scale * 0.35 : span * 0.25;
      const radius = spread * Math.cbrt(rand());
      const position = anchor.map((v, ax) => v + dir[ax] * radius);
      const scale = layerPlan.featureSize * (0.6 + 0.4 * rand()); // tuned 抖动带
      let amplitude = layerPlan.amplitude * (0.5 + 0.5 * rand());
      if (name === 'micro') amplitude *= adapt.amplitudeFactor;
      if (k < emitted) features.push({
        id: name + '-' + k, layer: name,
        parentId: parent ? parent.id : null,
        position, scale, amplitude, orientation: dir,
      });
    }
    layers[name] = features;
    if (features.length) parents = features;
    else if (name === 'secondary') parents = layers.primary; // micro=0 时不走到
  }
  // 生效层计划:微观振幅按距离衰减后仍须过 multiScaleAudit。
  const effectiveLayers = plan.layers.map(l => l.name === 'micro'
    ? { ...l, amplitude: l.amplitude * adapt.amplitudeFactor } : { ...l });
  const audit = multiScaleAudit({ span, layers: effectiveLayers });
  return {
    span, seed, ratio, viewDistance: dist,
    plan: { ...plan, layers: effectiveLayers },
    layers,
    features: SCALE_LAYERS.flatMap(n => layers[n]),
    counts: {
      requested: { ...requested },
      emitted: Object.fromEntries(SCALE_LAYERS.map(n => [n, layers[n].length])),
    },
    adaptation: { enabled: distanceAdapt, ...adapt },
    audit,
  };
}

// ---------- 02 结构拓扑:建图 + 违规修正 ----------
// 生成时先 buildStructureGraph 校验并建图(结构性坏输入抛错),
// 再 repairTopology 修正可修正违规:悬空补支撑/吸附支撑面、
// 嵌套环与多父断环、分叉角钳回合法带、断连补连接边、无根
// 补地面根、连续间隙收回容差。每处修正记 repairLog,不静默。
// repair=false 时原样返回并审计(bypass:审计必须抓到违规)。
export function buildStructureGraph({ nodes = [], edges = [] } = {}) {
  req(Array.isArray(nodes) && nodes.length > 0, 'nodes must be a non-empty array');
  req(Array.isArray(edges), 'edges must be an array');
  const ids = new Set();
  for (const n of nodes) {
    req(n && typeof n.id === 'string' && n.id, 'every node needs a string id');
    req(!ids.has(n.id), 'duplicate node id: ' + n.id);
    ids.add(n.id);
    if (n.position !== undefined) vec3(n.position, 'node ' + n.id + ' position');
    if (n.halfHeight !== undefined)
      req(finite(n.halfHeight) && n.halfHeight >= 0, 'node ' + n.id + ' halfHeight must be >= 0');
  }
  for (const e of edges) {
    req(e && ['support', 'connect', 'nest', 'branch'].includes(e.type),
      'unknown edge type: ' + (e && e.type));
    req(ids.has(e.from) && ids.has(e.to),
      e.type + ' edge references unknown node ' + e.from + '->' + e.to);
    req(e.from !== e.to, 'self-loop on ' + e.from);
    if (e.type === 'branch') req(finite(e.angleDeg), 'branch ' + e.from + '->' + e.to + ' needs angleDeg');
    if (e.continuityGap !== undefined)
      req(finite(e.continuityGap) && e.continuityGap >= 0, 'continuityGap must be >= 0');
  }
  return { nodes: structuredClone(nodes), edges: structuredClone(edges) };
}

function supportedSet(nodes, edges) {
  const supported = new Set(nodes.filter(n => n.grounded).map(n => n.id));
  let grew = true;
  while (grew) {
    grew = false;
    for (const e of edges)
      if (e.type === 'support' && supported.has(e.from) && !supported.has(e.to)) {
        supported.add(e.to); grew = true;
      }
  }
  return supported;
}
function componentsOf(nodes, edges) {
  const adj = new Map(nodes.map(n => [n.id, new Set()]));
  for (const e of edges) { adj.get(e.from).add(e.to); adj.get(e.to).add(e.from); }
  const seen = new Set(), comps = [];
  for (const n of nodes) {
    if (seen.has(n.id)) continue;
    const comp = [], stack = [n.id];
    while (stack.length) {
      const cur = stack.pop();
      if (seen.has(cur)) continue;
      seen.add(cur); comp.push(cur);
      for (const nb of adj.get(cur)) stack.push(nb);
    }
    comps.push(comp);
  }
  return comps;
}
const nodeDist = (a, b) => (a.position && b.position)
  ? Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1], a.position[2] - b.position[2])
  : null;

export function repairTopology(input = {}, {
  repair = true, branchAngleRange = [15, 150], continuityTolerance = 1e-3,
  snapRadius = Infinity, groundY = null, allowSyntheticSupport = true,
  supportLength = 1,
} = {}) {
  req(Array.isArray(branchAngleRange) && branchAngleRange.length === 2 &&
    branchAngleRange.every(finite) && branchAngleRange[0] >= 0 &&
    branchAngleRange[0] < branchAngleRange[1] && branchAngleRange[1] <= 180,
  'branchAngleRange must be [lo, hi] within [0, 180]');
  req(finite(continuityTolerance) && continuityTolerance >= 0, 'continuityTolerance must be >= 0');
  req(snapRadius === Infinity || (finite(snapRadius) && snapRadius >= 0), 'snapRadius must be >= 0');
  req(groundY === null || finite(groundY), 'groundY must be finite or null');
  req(finite(supportLength) && supportLength > 0, 'supportLength must be > 0');
  const { nodes, edges } = buildStructureGraph(input);
  const auditOpts = { branchAngleRange, continuityTolerance };
  if (!repair) {
    return { nodes, edges, repairLog: [], audit: topologyAudit({ nodes, edges, ...auditOpts }) };
  }
  const repairLog = [];
  const byId = () => new Map(nodes.map(n => [n.id, n]));
  let syntheticSeq = 0;
  const freshId = base => {
    let id = base;
    while (byId().has(id)) id = base + '-' + (++syntheticSeq);
    return id;
  };

  // 分叉角钳回合法带(太小读作贴合、太大读作对穿)。
  for (const e of edges) {
    if (e.type !== 'branch') continue;
    const clamped = clamp(e.angleDeg, branchAngleRange[0], branchAngleRange[1]);
    if (clamped !== e.angleDeg) {
      repairLog.push({ kind: 'clamp-branch-angle', from: e.from, to: e.to, before: e.angleDeg, after: clamped });
      e.angleDeg = clamped;
    }
    if (e.continuityGap !== undefined && e.continuityGap > continuityTolerance) {
      repairLog.push({ kind: 'close-continuity-gap', from: e.from, to: e.to, before: e.continuityGap, after: continuityTolerance });
      e.continuityGap = continuityTolerance;
    }
  }
  for (const e of edges) {
    if (e.type === 'branch') continue;
    if (e.continuityGap !== undefined && e.continuityGap > continuityTolerance) {
      repairLog.push({ kind: 'close-continuity-gap', from: e.from, to: e.to, before: e.continuityGap, after: continuityTolerance });
      e.continuityGap = continuityTolerance;
    }
  }

  // 嵌套:按声明顺序保留不成环、不多父的边,断掉后来的违规边。
  {
    const nestParent = new Map(), kept = [];
    const createsCycle = (child, parent) => {
      let cur = parent;
      const seen = new Set();
      while (cur !== undefined && !seen.has(cur)) {
        if (cur === child) return true;
        seen.add(cur); cur = nestParent.get(cur);
      }
      return false;
    };
    for (const e of edges) {
      if (e.type !== 'nest') { kept.push(e); continue; }
      if (nestParent.has(e.from)) {
        repairLog.push({ kind: 'drop-multi-parent-nest', from: e.from, to: e.to, keptParent: nestParent.get(e.from) });
        continue;
      }
      if (createsCycle(e.from, e.to)) {
        repairLog.push({ kind: 'break-nest-cycle', from: e.from, to: e.to });
        continue;
      }
      nestParent.set(e.from, e.to); kept.push(e);
    }
    edges.length = 0; edges.push(...kept);
  }

  // 无 grounded 根:补一个地面根支撑最低件(无位置取首件),
  // 其余悬空件在下一步逐个获得支撑。
  if (!nodes.some(n => n.grounded)) {
    if (!allowSyntheticSupport) {
      repairLog.push({ kind: 'unrepairable', reason: 'no grounded root and synthetic support disabled' });
    } else {
      const lowest = [...nodes].sort((a, b) =>
        ((a.position?.[1] ?? 0) - (b.position?.[1] ?? 0)) || a.id.localeCompare(b.id))[0];
      const ground = {
        id: freshId('__ground'), grounded: true, synthetic: true,
        position: lowest.position
          ? [lowest.position[0], groundY ?? lowest.position[1] - supportLength, lowest.position[2]]
          : [0, groundY ?? -supportLength, 0],
      };
      nodes.push(ground);
      edges.push({ from: ground.id, to: lowest.id, type: 'support' });
      repairLog.push({ kind: 'add-ground-root', node: ground.id, supports: lowest.id });
    }
  }

  // 悬空:逐件修正,每修一件其支撑状态必翻转,循环必终止。
  // 顺序:吸附到支撑面(groundY 内) > 最近已支撑件补支撑边 >
  // 合成支撑件(grounded,落在件正下方并连回主分量)。
  for (let guard = 0; guard <= nodes.length + 2; guard++) {
    const supported = supportedSet(nodes, edges);
    const floating = nodes.filter(n => !supported.has(n.id));
    if (!floating.length) break;
    const node = floating[0];
    const map = byId();
    if (groundY !== null && node.position &&
        node.position[1] >= groundY && node.position[1] - groundY <= snapRadius) {
      const before = node.position[1];
      node.position = [node.position[0], groundY + (node.halfHeight ?? 0), node.position[2]];
      node.grounded = true;
      repairLog.push({ kind: 'snap-to-support-surface', node: node.id, beforeY: before, afterY: node.position[1], groundY });
      continue;
    }
    const candidates = [...supported].map(id => map.get(id))
      .map(c => ({ node: c, distance: nodeDist(node, c) }))
      .sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity) ||
        a.node.id.localeCompare(b.node.id));
    const nearest = candidates[0];
    if (nearest && (nearest.distance === null || nearest.distance <= snapRadius)) {
      if (!edges.some(e => e.type === 'support' && e.from === nearest.node.id && e.to === node.id))
        edges.push({ from: nearest.node.id, to: node.id, type: 'support' });
      repairLog.push({
        kind: 'add-support', node: node.id, supporter: nearest.node.id,
        distance: nearest.distance,
      });
      continue;
    }
    if (!allowSyntheticSupport) {
      repairLog.push({
        kind: 'unrepairable', node: node.id,
        reason: 'no supporter within snapRadius and synthetic support disabled',
      });
      break;
    }
    const support = {
      id: freshId(node.id + '__support'), grounded: true, synthetic: true,
      position: node.position
        ? [node.position[0], groundY ?? node.position[1] - supportLength, node.position[2]]
        : [0, groundY ?? -supportLength, 0],
    };
    nodes.push(support);
    edges.push({ from: support.id, to: node.id, type: 'support' });
    // 合成支撑件连回已有 grounded 件,免得修好悬空又多出分量。
    const anchor = nodes.find(n => n.grounded && n.id !== support.id);
    if (anchor) edges.push({ from: anchor.id, to: support.id, type: 'connect' });
    repairLog.push({ kind: 'add-synthetic-support', node: node.id, supporter: support.id, connectedTo: anchor?.id ?? null });
  }

  // 断连:最近跨分量件对补 connect 边(支撑已在上一步保证)。
  for (let guard = 0; guard <= nodes.length; guard++) {
    const comps = componentsOf(nodes, edges);
    if (comps.length <= 1) break;
    const map = byId();
    let best = null;
    for (const aId of comps[0]) for (const bId of comps[1]) {
      const d = nodeDist(map.get(aId), map.get(bId));
      if (!best || (d ?? Infinity) < (best.distance ?? Infinity))
        best = { from: aId, to: bId, distance: d };
    }
    edges.push({ from: best.from, to: best.to, type: 'connect' });
    repairLog.push({ kind: 'connect-component', from: best.from, to: best.to, distance: best.distance });
  }

  return { nodes, edges, repairLog, audit: topologyAudit({ nodes, edges, ...auditOpts }) };
}

// ---------- 03 几何交界:接触面计算 + 位置/倒角修正 ----------
// 两件包围盒(或 center+size、或 surfacePoint+normal+size)进,
// 接触面/浅埋/倒角/壁厚出。修正:悬浮件落到接触面并浅埋、
// 穿透过深回退到浅埋带、刀锋边补倒角、肥皂倒角收回半壁厚、
// 薄壁加厚到下限、横向无重叠时对齐中心。声明悬吊(suspended
// + supportedBy)不移动。repair=false 原样审计判负(bypass)。
const AXES = ['x', 'y', 'z'];
function normalizePart(part, name) {
  req(part && typeof part.id === 'string' && part.id, name + ' needs a string id');
  let min, max;
  if (part.min !== undefined || part.max !== undefined) {
    min = vec3(part.min, name + '.min'); max = vec3(part.max, name + '.max');
  } else if (part.surfacePoint !== undefined) {
    // 表面点 + 外法线(须轴对齐)+ 尺寸 -> 包围盒:表面点在
    // 法线正侧面上,盒体向法线反侧延伸。
    const sp = vec3(part.surfacePoint, name + '.surfacePoint');
    const normal = vec3(part.normal, name + '.normal');
    const size = vec3(part.size, name + '.size');
    req(size.every(v => v > 0), name + '.size must be > 0 on every axis');
    const axis = normal.findIndex(v => Math.abs(Math.abs(v) - 1) < 1e-9);
    req(axis >= 0 && normal.every((v, i) => i === axis || Math.abs(v) < 1e-9),
      name + '.normal must be axis-aligned for surfacePoint form');
    const sign = Math.sign(normal[axis]);
    const center = sp.map((v, i) => i === axis ? v - sign * size[i] / 2 : v);
    min = center.map((v, i) => v - size[i] / 2);
    max = center.map((v, i) => v + size[i] / 2);
  } else if (part.center !== undefined || part.size !== undefined) {
    const center = vec3(part.center, name + '.center');
    const size = vec3(part.size, name + '.size');
    req(size.every(v => v > 0), name + '.size must be > 0 on every axis');
    min = center.map((v, i) => v - size[i] / 2);
    max = center.map((v, i) => v + size[i] / 2);
  } else {
    req(false, name + ' needs min/max, center/size, or surfacePoint/normal/size');
  }
  for (let i = 0; i < 3; i++)
    req(max[i] > min[i], name + ' bbox must have positive extent on ' + AXES[i]);
  return { id: part.id, min, max };
}
const boxCenter = b => b.min.map((v, i) => (v + b.max[i]) / 2);
const boxSize = b => b.min.map((v, i) => b.max[i] - v);

export function resolveJunction({
  id, a, b, movable = 'b', wallThickness, bevelRadius = 0,
  targetEmbedRatio = 0.25, // tuned:浅埋带中点(审计上限 0.5 壁厚)
  preferredBevelRatio = 0.2, // tuned:倒角取壁厚两成
  minWallThickness = 0.002, minBevelRadius = 0.0005,
  maxGap = 0.001, maxPenetrationRatio = 0.5, maxSeamMismatch = 0.001,
  suspended = false, supportedBy = null, repair = true,
} = {}) {
  const A = normalizePart(a, 'a'), B = normalizePart(b, 'b');
  req(A.id !== B.id, 'junction parts must differ');
  req(movable === 'a' || movable === 'b', "movable must be 'a' or 'b'");
  req(finite(targetEmbedRatio) && targetEmbedRatio > 0 && targetEmbedRatio <= maxPenetrationRatio,
    'targetEmbedRatio must be in (0, maxPenetrationRatio]');
  req(finite(preferredBevelRatio) && preferredBevelRatio > 0 && preferredBevelRatio <= 0.5,
    'preferredBevelRatio must be in (0, 0.5]');
  req(finite(bevelRadius) && bevelRadius >= 0, 'bevelRadius must be >= 0');
  for (const [k, v] of Object.entries({ minWallThickness, minBevelRadius, maxGap, maxSeamMismatch }))
    req(finite(v) && v >= 0, k + ' must be >= 0');
  req(finite(maxPenetrationRatio) && maxPenetrationRatio > 0, 'maxPenetrationRatio must be > 0');
  if (suspended) req(typeof supportedBy === 'string' && supportedBy,
    'suspended junction must declare supportedBy');
  const fixed = movable === 'b' ? A : B;
  const moving = movable === 'b' ? B : A;
  // 壁厚:声明值优先,否则取两件最小边(estimated)。
  const wallBefore = wallThickness ?? Math.min(...boxSize(A), ...boxSize(B));
  req(finite(wallBefore) && wallBefore > 0, 'wallThickness must be > 0');

  const cA = boxCenter(A), cB = boxCenter(B);
  const overlap = [0, 1, 2].map(i => Math.min(A.max[i], B.max[i]) - Math.max(A.min[i], B.min[i]));
  // 接触轴:分离时取间隙最大轴,全重叠时取穿插最小轴(MTV)。
  const axis = overlap.indexOf(Math.min(...overlap));
  const sign = Math.sign(cB[axis] - cA[axis]) || 1; // B 相对 A 的侧向
  // 沿接触轴的有符号间距:正=悬浮间隙,负=埋入深度。
  const signedGap = (cB[axis] - cA[axis]) * sign -
    (boxSize(A)[axis] + boxSize(B)[axis]) / 2;
  const lateralAxes = [0, 1, 2].filter(i => i !== axis);
  const lateralGap = Math.max(0, ...lateralAxes.map(i => -overlap[i]));
  const gapBefore = Math.max(0, signedGap);
  const embedBefore = Math.max(0, -signedGap);

  const repairLog = [];
  const offset = [0, 0, 0];
  let wallAfter = wallBefore, bevelAfter = bevelRadius;
  const declaredSuspended = suspended && supportedBy;
  if (repair) {
    // 薄壁先加厚:壁厚下限与倒角下限(倒角<=半壁厚)共同决定。
    const wallFloor = Math.max(minWallThickness, 2 * minBevelRadius);
    if (wallAfter < wallFloor) {
      repairLog.push({ kind: 'thicken-wall', before: wallAfter, after: wallFloor });
      wallAfter = wallFloor;
    }
    if (bevelAfter < minBevelRadius) {
      bevelAfter = Math.min(0.5 * wallAfter,
        Math.max(minBevelRadius, preferredBevelRatio * wallAfter));
      repairLog.push({ kind: 'add-bevel', before: bevelRadius, after: bevelAfter });
    } else if (bevelAfter > 0.5 * wallAfter) {
      bevelAfter = 0.5 * wallAfter;
      repairLog.push({ kind: 'reduce-bevel', before: bevelRadius, after: bevelAfter });
    }
    if (!declaredSuspended) {
      const targetEmbed = targetEmbedRatio * wallAfter;
      // B 侧向移动量;可动件是 A 时取反。
      const shiftB = sign * (-targetEmbed - signedGap);
      offset[axis] = movable === 'b' ? shiftB : -shiftB;
      if (gapBefore > maxGap)
        repairLog.push({ kind: 'settle-to-contact', axis: AXES[axis], gapBefore, embedAfter: targetEmbed, offset: [...offset] });
      else if (embedBefore > maxPenetrationRatio * wallAfter)
        repairLog.push({ kind: 'retreat-to-shallow-embed', axis: AXES[axis], embedBefore, embedAfter: targetEmbed, offset: [...offset] });
      else if (Math.abs(offset[axis]) > 1e-12)
        repairLog.push({ kind: 'adjust-embed', axis: AXES[axis], embedBefore, embedAfter: targetEmbed, offset: [...offset] });
      // 横向无重叠:接触面为零,对齐中心才有面可接。
      if (lateralGap > 0) {
        const cF = boxCenter(fixed), cM = boxCenter(moving);
        for (const i of lateralAxes) offset[i] = cF[i] - cM[i];
        repairLog.push({ kind: 'align-lateral', lateralGapBefore: lateralGap, offset: [...offset] });
      }
    }
  }
  const correctedMoving = {
    id: moving.id,
    min: moving.min.map((v, i) => v + offset[i]),
    max: moving.max.map((v, i) => v + offset[i]),
  };
  const corrected = movable === 'b'
    ? { a: { id: A.id, min: [...A.min], max: [...A.max] }, b: correctedMoving }
    : { a: correctedMoving, b: { id: B.id, min: [...B.min], max: [...B.max] } };
  // 修正后按同一接触轴复测,不拿目标值冒充实测值。
  const cA2 = boxCenter(corrected.a), cB2 = boxCenter(corrected.b);
  const signedGapAfter = (cB2[axis] - cA2[axis]) * sign -
    (boxSize(corrected.a)[axis] + boxSize(corrected.b)[axis]) / 2;
  const overlapAfter = [0, 1, 2].map(i =>
    Math.min(corrected.a.max[i], corrected.b.max[i]) -
    Math.max(corrected.a.min[i], corrected.b.min[i]));
  const extents = lateralAxes.map(i => Math.max(0, overlapAfter[i]));
  const faceCenter = [0, 1, 2].map(i => {
    if (i === axis) return sign > 0 ? corrected.a.max[i] : corrected.a.min[i];
    return (Math.max(corrected.a.min[i], corrected.b.min[i]) +
      Math.min(corrected.a.max[i], corrected.b.max[i])) / 2;
  });
  const seamMismatch = Math.max(0, ...lateralAxes.map(i => -overlapAfter[i]));
  const junction = {
    id: id ?? (A.id + '--' + B.id),
    penetrationDepth: Math.max(0, -signedGapAfter),
    gap: Math.max(0, signedGapAfter),
    wallThickness: wallAfter,
    bevelRadius: bevelAfter,
    seamMismatch,
    ...(declaredSuspended ? { suspended: true, supportedBy } : {}),
  };
  const audit = junctionAudit([junction],
    { minWallThickness, minBevelRadius, maxGap, maxPenetrationRatio, maxSeamMismatch });
  return {
    id: junction.id, movableId: moving.id, fixedId: fixed.id,
    contact: {
      axis: AXES[axis], normal: [0, 1, 2].map(i => i === axis ? sign : 0),
      faceCenter, extents, area: extents[0] * extents[1],
    },
    wallThickness: { before: wallBefore, after: wallAfter },
    embedDepth: { before: embedBefore, target: targetEmbedRatio * wallAfter, after: junction.penetrationDepth },
    gap: { before: gapBefore, after: junction.gap },
    bevelRadius: { before: bevelRadius, after: bevelAfter },
    offset, corrected, junction, audit, repairLog,
  };
}

export function resolveJunctions(pairs = [], opts = {}) {
  req(Array.isArray(pairs) && pairs.length > 0,
    'pairs must be a non-empty array: empty junction list has no denominator');
  const results = pairs.map(p => resolveJunction({ ...opts, ...p }));
  const audit = junctionAudit(results.map(r => r.junction), opts);
  return { results, audit };
}

// ---------- 三项串联:生成 -> 拓扑修正 -> 交界修正 ----------
export function runStructurePipeline({ subject = {}, graph = null, junctions = null, repair = true } = {}) {
  const features = generateMultiScaleFeatures(subject);
  const topology = graph ? repairTopology(graph, { repair }) : null;
  const junction = junctions ? resolveJunctions(junctions, { repair }) : null;
  const pass = features.audit.pass &&
    (topology ? topology.audit.pass : true) &&
    (junction ? junction.audit.pass : true);
  return { features, topology, junction, pass };
}

// 将明确的承托/附着关系句转换为部件树。名称和尺寸由对象规格提供，
// 不推测缺失部件或尺寸。多父、环、未识别关系交回规格层处理。
export function partsFromBrief(brief, catalog) {
  req(typeof brief === 'string' && brief.trim() && catalog, 'missing brief or catalog');
  const nodes = new Map(), attached = new Set();
  function part(name) {
    req(Object.hasOwn(catalog, name), 'unknown part: ' + name);
    if (!nodes.has(name)) nodes.set(name, {...catalog[name], children: []});
    return nodes.get(name);
  }
  for (const line of brief.split(/[。；;，,\n]/).map(s=>s.trim()).filter(Boolean)) {
    const m = line.match(/^(.+?)\s*(支撑|承托|安装在|附着于)\s*(.+)$/);
    req(m, 'unresolved part relation: ' + line);
    const [,a,verb,b] = m;
    const [parent,child] = /支撑|承托/.test(verb) ? [a,b] : [b,a];
    req(parent !== child && !attached.has(child), 'ambiguous part parent');
    part(parent).children.push(part(child));
    attached.add(child);
  }
  const roots = [...nodes.keys()].filter(k=>!attached.has(k));
  req(roots.length === 1, 'expected one root');
  const parts = decomposeParts(nodes.get(roots[0]));
  req(parts.length === nodes.size, 'disconnected cycle');
  return parts;
}

// 分解对象规格中的 parts 树，生成装配帧需要的平表。继承父子关系，
// 仅缺省锚点时按上表面承托；每个部件必须显式声明身份和尺寸。
export function decomposeParts(root) {
  const parts = [], ids = new Set();
  function visit(node, parentId) {
    req(node && typeof node.id === 'string' && node.id.trim()
      && !ids.has(node.id), 'missing or duplicate part id');
    ids.add(node.id);
    const { children = [], ...part } = node;
    req(Array.isArray(children) && part.parentId === undefined, 'invalid parts tree');
    if (parentId !== null) {
      part.parentId = parentId;
      part.at ??= '+Y';
      part.anchor ??= '-Y';
    }
    parts.push(part);
    for (const child of children) visit(child, node.id);
  }
  visit(root, null);
  return parts;
}

const minus3 = (a,b) => a.map((x,i)=>x-b[i]);
const dot3 = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross3 = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const edgeKey = (a,b) => a < b ? a+','+b : b+','+a;

// 仅用于以中心为核、闭合三角球拓扑的实体。方向投影逐面正、
// 绕中心恰一圈可排除翻折及多重覆盖；非星形网格需另作相交检测。
export function auditRadialSolid(points, indices, { center = [0,0,0], minCore = 0 } = {}) {
  vec3(center,'center');
  req(finite(minCore) && minCore >= 0, 'invalid core diameter');
  req(points.length >= 4 && indices.length >= 12 && indices.length%3 === 0, 'invalid triangle list');
  const rel = points.map(p => minus3(vec3(p,'point'),center));
  const edges = new Map();
  let inverted = 0, degenerate = 0, volume = 0, solidAngle = 0, core = Infinity;
  for (let i=0;i<indices.length;i+=3) {
    const ids = [indices[i],indices[i+1],indices[i+2]];
    req(ids.every(j => Number.isInteger(j) && j>=0 && j<points.length), 'index out of range');
    for (let k=0;k<3;k++) {
      const u=ids[k], v=ids[(k+1)%3], key=edgeKey(u,v);
      const e=edges.get(key) ?? {count:0,balance:0};
      e.count++; e.balance += u<v ? 1 : -1;
      edges.set(key,e);
    }
    const [a,b,c] = ids.map(j=>rel[j]);
    const ab=minus3(b,a), ac=minus3(c,a), normal=cross3(ab,ac);
    const area2=Math.hypot(...normal);
    if (area2 <= 1e-10*Math.hypot(...ab)*Math.hypot(...ac)) { degenerate++; continue; }
    const det=dot3(a,normal);
    if (det<=0) inverted++;
    volume+=det/6;
    core=Math.min(core,2*det/area2);
    const x=Math.hypot(...a),y=Math.hypot(...b),z=Math.hypot(...c);
    solidAngle+=2*Math.atan2(det,x*y*z+dot3(a,b)*z+dot3(a,c)*y+dot3(b,c)*x);
  }
  const badEdges=[...edges.values()].filter(e=>e.count!==2 || e.balance!==0).length;
  const euler=points.length-edges.size+indices.length/3;
  const pass=!badEdges && !inverted && !degenerate && euler===2
    && finite(volume) && volume>0 && finite(core) && core>=minCore && Math.abs(solidAngle-4*Math.PI)<1e-6;
  return {pass, badEdges, inverted, degenerate, euler, solidAngle, volume, coreDiameter:core};
}

// Positive, C1-continuous profile over normalized direction height.
export function sectionCurve(profile) {
  req(Array.isArray(profile) && profile.length>=2 && profile.every((p,i)=>
    Array.isArray(p) && p.length===2 && p.every(finite) && p[1]>0
    && (!i || p[0]>profile[i-1][0])) && profile[0][0]===-1 && profile.at(-1)[0]===1,
    'invalid profile');
  const knots=profile.map(pair=>pair.slice());
  return y=>{
    req(finite(y) && y>=-1 && y<=1, 'height outside profile');
    const i=knots.findIndex((p,k)=>k>0 && p[0]>=y);
    const [a,b]=knots[i-1], [c,e]=knots[i], t=(y-a)/(c-a);
    return b+(e-b)*t*t*(3-2*t);
  };
}

// 输入方向 -> 半径，轮廓控制点用 [方向高度, 横截面倍率]。
// 平滑步在各节点导数为零，扭转和弯曲按高度渐变。每条边只判一次、
// 相邻面共享同一中点；任何预算裁剪均按边执行，防止 T 结。
export function adaptiveSolid({ radiusAt, pixelsPerUnit, errorPx=1, maxEdgePx=32,
  maxTriangles=2048, maxDepth=6, profile=[[-1,1],[1,1]],
  bend=0, twist=0, stretch=[1,1,1], minCore=0, wallProfile=null }={}) {
  req(typeof radiusAt==='function' && [errorPx,pixelsPerUnit,maxEdgePx].every(v=>finite(v)&&v>0),
    'invalid radial sampling');
  req(Number.isSafeInteger(maxTriangles) && maxTriangles>=8 &&
    Number.isSafeInteger(maxDepth) && maxDepth>=0 && maxDepth<=10, 'invalid mesh budget');
  const widthAt=sectionCurve(profile);
  const thicknessAt=wallProfile == null ? null : sectionCurve(wallProfile);
  req(vec3(stretch,'stretch').every(x=>x>0) && finite(bend) && finite(twist), 'invalid deformation');
  function sample(d) {
    const y=d[1], r=radiusAt(d);
    req(finite(r) && r>0, 'radius must be positive');
    const width=widthAt(y);
    const angle=y*twist, cs=Math.cos(angle), sn=Math.sin(angle);
    const p=[width*(cs*d[0]-sn*d[2])+bend*y*y,y,width*(sn*d[0]+cs*d[2])];
    return p.map((v,k)=>v*r*stretch[k]);
  }
  const limit=thicknessAt ? Math.floor(maxTriangles/2) : maxTriangles;
  req(limit>=8,'mesh budget cannot fit inner surface');
  const directions=[[1,0,0],[0,0,1],[-1,0,0],[0,0,-1],[0,1,0],[0,-1,0]];
  const points=directions.map(sample);
  let faces=[];
  for (let i=0;i<4;i++) faces.push([4,(i+1)%4,i],[5,i,(i+1)%4]);
  let budgetLimited=false;
  for(let level=0;level<maxDepth;level++){
    const candidates=new Map();
    for(const face of faces) for(let i=0;i<3;i++){
      const u=face[i],v=face[(i+1)%3],key=edgeKey(u,v);
      if(candidates.has(key))continue;
      const sum=directions[u].map((x,k)=>x+directions[v][k]), len=Math.hypot(...sum);
      const d=sum.map(x=>x/len), p=sample(d);
      const mid=points[u].map((x,k)=>(x+points[v][k])/2);
      const score=pixelsPerUnit*Math.max(Math.hypot(...minus3(p,mid))/errorPx,
        Math.hypot(...minus3(points[u],points[v]))/maxEdgePx);
      candidates.set(key,{key,d,p,score});
    }
    const selected=[...candidates.values()].filter(e=>e.score>1).sort((a,b)=>b.score-a.score);
    const available=Math.floor((limit-faces.length)/2);
    if(selected.length>available)budgetLimited=true;
    const mids=new Map();
    for(const {key,d,p} of selected.slice(0,available)){
      mids.set(key,points.length);points.push(p);directions.push(d);
    }
    if(!mids.size)break;
    const next=[];
    for(const face of faces){
      const edges=face.map((u,i)=>mids.get(edgeKey(u,face[(i+1)%3])));
      const count=edges.filter(Number.isInteger).length;
      if(!count){ next.push(face); continue; }
      // 循环平移，保持绕序。一边细分时令 AB 被分，两边时令 CA 不分。
      const k=count===2 ? (edges.indexOf(undefined)+1)%3 : edges.findIndex(Number.isInteger);
      const [a,b,c]=[0,1,2].map(j=>face[(j+k)%3]);
      const [m,n,l]=[0,1,2].map(j=>edges[(j+k)%3]);
      if(count===1)next.push([a,m,c],[m,b,c]);
      if(count===2)next.push([a,m,c],[m,n,c],[m,b,n]);
      if(count===3)next.push([a,m,l],[m,b,n],[l,n,c],[m,n,l]);
    }
    faces=next;
    if(budgetLimited)break;
  }
  const indices=faces.flat();
  const audit=auditRadialSolid(points,indices,{minCore});
  // Optional closed inner surface. Reverse its winding toward the cavity.
  // Thickness is measured along each sampled ray, not the face normal.
  let cavity=null;
  if (thicknessAt) {
    const inner=points.map((p,i)=>{
      const ratio=thicknessAt(directions[i][1])/Math.hypot(...p);
      req(ratio<1,'wall reaches center');
      return p.map(v=>v*(1-ratio));
    });
    const innerAudit=auditRadialSolid(inner,indices);
    cavity={points:inner, indices:indices.slice().reverse(), audit:innerAudit};
    audit.pass &&= innerAudit.pass;
    audit.materialVolume=audit.volume-innerAudit.volume;
  }
  return {points,directions,indices,audit,budgetLimited,cavity};
}
