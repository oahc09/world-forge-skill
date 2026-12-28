// systems/morphology.js @approx PARTIAL — 结构生成(morphology):
// 层级节点(primary/secondary/tertiary)+五类 relationships 约束
// (attachment/thickness_continuity/curvature_continuity/
// spatial_separation/shared_flow)+非均匀采样(变异系数 CV 可调,
// 0=规则解析基元版)+删结构开关。规格 spec/structure-generation.md。
// 本件管「组织层」:节点骨架/锚点/相位是事实源,几何只是投影;
// 具体形态离散化仍归专项件(organic-surface 薄膜、branch-curve
// 分支/曲线、tissue-system 毛流场),本件的 ribbon 几何是参考
// 投影,不是薄膜/管的替代。剂量起始档 tuned 未跨题标定。
// THREE 由调用方注入(零外部依赖),纯函数核可 node 单测。
import { rng } from '../forms/kit.js';
import { ASSEMBLY_LEVELS, levelBudget } from '../detail/assembly-frames.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const TAU = Math.PI * 2;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const norm = a => scale(a, 1 / (len(a) || 1));
const lerp3 = (a, b, t) => add(a, scale(sub(b, a), t));

export const LEVELS = ASSEMBLY_LEVELS;
export const mean = xs => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
export const cvOf = xs => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  if (!(Math.abs(m) > 1e-12)) return 0;
  return Math.sqrt(mean(xs.map(x => (x - m) ** 2))) / Math.abs(m);
};

// 非均匀权重:对数正态,均值归一到 1,目标变异系数 cv(0=全 1,
// 即规则解析基元版)。实际达成 CV 由 morphologyAudit 报数,
// 小样本(count<6)达成值偏离目标属预期,不冒充达标。
export function sampleWeights(count, cv, rand) {
  const n = Math.max(0, Math.round(count));
  if (n === 0) return [];
  const c = clamp(Number.isFinite(cv) ? cv : 0, 0, 0.9);
  if (c < 1e-9) return Array(n).fill(1);
  const sigma = Math.sqrt(Math.log(1 + c * c));
  const gauss = () => { // Box-Muller,走注入的种子流
    const u = Math.max(1e-12, rand()), v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
  };
  const w = Array.from({ length: n },
    () => Math.exp(sigma * gauss() - sigma * sigma / 2));
  const m = mean(w);
  return w.map(x => x / m);
}

// 起始档(spec/structure-generation.md §3/§4,tuned 未标定):
// 剂量分级 primary 最低、tertiary 最高由调用方按组覆盖
// variationScale 实现;此处给全局带与删结构起始剂量。
export function morphologyStart({ span = 1 } = {}) {
  const s = Math.max(1e-6, span);
  return {
    variation: { spacing: 0.32, width: 0.28, length: 0.22, curvature: 0.4 },
    prune: { fraction: 0.18, level: 'tertiary', mode: 'salience' },
    flow: { dir: [1, 0, 0.35], freq: 1.4 / s, amp: 0.035 * s, wave: 2.2 },
    separation: 0.6, thicknessRatioMax: 0.9,
  };
}
// 规则解析基元版(bypass/before):同组织结构,剂量全零、
// 不删结构、无共享流场——等角/等宽/等长/同卷的解析痕迹版。
export function uniformBaseline(opts = {}) {
  return { ...opts, variation: { spacing: 0, width: 0, length: 0, curvature: 0 },
    prune: { fraction: 0 }, flow: null };
}

const SPINE_N = 14;
// 骨架积分:切向绕 binormal 轴渐进弯曲(曲率向尖端增长,
// angle(s)=curl*s^1.5,无折点)+共享流场位移(amp*sin(phase
// +s*wave)*s^2,根部不动)。curl>0 向下弯(垂/张开),<0 上卷。
function buildSpine(node, flow) {
  const pts = [], binormal = [-Math.sin(node.azimuth), 0, Math.cos(node.azimuth)];
  let p = node.anchor.slice(), tangent = node.dir.slice();
  const ds = node.length / SPINE_N;
  for (let i = 0; i <= SPINE_N; i++) {
    const s = i / SPINE_N;
    let q = p;
    if (flow && flow.amp) {
      const d = flow.amp * Math.sin(node.phase + s * (flow.wave ?? 2.2)) * s * s;
      q = add(p, scale(norm(add(binormal, [0, 0.6, 0])), d));
    }
    pts.push(q);
    if (i === SPINE_N) break;
    const sNext = (i + 1) / SPINE_N;
    const dAng = node.curl * (Math.pow(sNext, 1.5) - Math.pow(s, 1.5));
    // 绕 binormal 旋转切向(Rodrigues,binormal 与切向近正交)
    tangent = norm(add(scale(tangent, Math.cos(dAng)),
      scale(cross(binormal, tangent), Math.sin(dAng))));
    p = add(p, scale(tangent, ds));
  }
  return pts;
}
export function spinePoint(node, t) {
  const pts = node.spine, x = clamp(t, 0, 1) * SPINE_N;
  const i = Math.min(SPINE_N - 1, Math.floor(x));
  return lerp3(pts[i], pts[i + 1], x - i);
}
export function spineTangent(node, t) {
  const e = 0.02;
  return norm(sub(spinePoint(node, Math.min(1, t + e)),
    spinePoint(node, Math.max(0, t - e))));
}
export const thicknessAt = (node, t) => node.thickness * (1 - 0.65 * clamp(t, 0, 1));

// 保序分离松弛:环布局角间隙下限由件宽/有效半径导出
// (宽件占大角距=共享周长预算的相关非均匀);从最大间隙
// 转移角度给违规间隙,总和守恒 2π。不可行(下限和>2π)
// 时保留违规,由 audit 报数,不静默挤压。
function relaxSeparation(items, minGaps) {
  const n = items.length;
  if (n < 2) return;
  const gaps = items.map((it, i) =>
    (items[(i + 1) % n].azimuth - it.azimuth + TAU) % TAU || TAU / n);
  for (let iter = 0; iter < 200; iter++) {
    let worst = -1, worstDeficit = 1e-9;
    for (let i = 0; i < n; i++) {
      const deficit = minGaps[i] - gaps[i];
      if (deficit > worstDeficit) { worstDeficit = deficit; worst = i; }
    }
    if (worst < 0) break;
    let donor = -1, donorSlack = 0;
    for (let i = 0; i < n; i++) {
      const slack = gaps[i] - minGaps[i];
      if (i !== worst && slack > donorSlack) { donorSlack = slack; donor = i; }
    }
    if (donor < 0) break; // 不可行,违规留给 audit
    const move = Math.min(worstDeficit, donorSlack);
    gaps[worst] += move; gaps[donor] -= move;
  }
  let az = items[0].azimuth;
  for (let i = 0; i < n; i++) { items[i].azimuth = az; az += gaps[i]; }
}

// buildMorphology:groups 须父组在前。每组:
// {id, level, parent(组id|null), count(根组总数/子组每父数
// perParent 优先), perParent, layout:'ring'|'along',
// radius(根环锚点半径), y(根环高度), attachT(子组附着位,
// along 为 [t0,t1] 沿父骨架分布), tilt(生长仰角 rad),
// sideOffset(along 件相对父方位的侧偏 rad,正负交替),
// length, width, thickness, curl, tangentBlend(0=全父切向
// 1=全自身方向), phase(组相位), variationScale(剂量倍率),
// color:[r,g,b]}
// variation={spacing,width,length,curvature} 目标 CV;
// flow={dir,freq,amp,wave}|null;prune={fraction,level,mode};
// separation=分离系数;thicknessRatioMax=厚度连续上限。
export function buildMorphology(opts = {}) {
  const seed = opts.seed ?? 1;
  const variation = { spacing: 0.32, width: 0.28, length: 0.22,
    curvature: 0.4, ...(opts.variation || {}) };
  const flow = opts.flow === undefined
    ? { dir: [1, 0, 0.35], freq: 1.4, amp: 0.035, wave: 2.2 } : opts.flow;
  const flowDir = flow ? norm(flow.dir || [1, 0, 0]) : null;
  const separation = opts.separation ?? 0.6;
  const ratioMax = opts.thicknessRatioMax ?? 0.9;
  const groups = opts.groups || [];
  const byGroup = new Map(), nodes = [];
  let uid = 0;

  for (const g of groups) {
    const level = LEVELS.includes(g.level) ? g.level : 'secondary';
    const vs = g.variationScale ?? 1;
    // 每组独立命名种子流:增删一组不移动其他组
    const rand = rng((seed * 2654435761 + [...g.id].reduce(
      (a, c) => a * 33 + c.charCodeAt(0), 7)) >>> 0);
    const parents = g.parent ? (byGroup.get(g.parent) || []) : [null];
    if (g.parent && parents.length === 0)
      throw new Error(`morphology: parent group "${g.parent}" not built before "${g.id}"`);
    const groupNodes = [];

    for (const parent of parents) {
      const count = Math.max(0, Math.round(
        parent ? (g.perParent ?? g.count ?? 1) : (g.count ?? 1)));
      if (count === 0) continue;
      const wSpacing = sampleWeights(count, variation.spacing * vs, rand);
      const wWidth = sampleWeights(count, variation.width * vs, rand);
      const wLength = sampleWeights(count, variation.length * vs, rand);
      const wCurl = sampleWeights(count, variation.curvature * vs, rand);
      // 相关非均匀:角距权重与宽度权重混合(宽件占大角距)
      const gapW = wSpacing.map((w, i) => Math.sqrt(w * wWidth[i]));
      const gapSum = gapW.reduce((a, b) => a + b, 0);
      const items = [];
      let az = (g.phaseAzimuth ?? 0) + (parent ? parent.azimuth : 0);
      for (let i = 0; i < count; i++) {
        const width = (g.width ?? 0.1) * wWidth[i];
        const node = {
          id: `${g.id}#${uid++}`, group: g.id, level,
          parentId: parent ? parent.id : null,
          azimuth: az, width,
          length: (g.length ?? 0.5) * wLength[i],
          thickness: g.thickness ?? 0.02,
          curl: (g.curl ?? 0.6) * wCurl[i],
          attachT: Array.isArray(g.attachT) ? g.attachT[0] : (g.attachT ?? 0.9),
          groupPhase: g.phase ?? 0, color: g.color || [0.8, 0.8, 0.8],
          layout: g.layout || 'ring',
          salience: 0, spine: null, anchor: null, dir: null, phase: 0,
          attachError: 0, thicknessRatio: 0, tangentAngleDeg: 0,
        };
        if (g.layout === 'along' && parent) {
          const [t0, t1] = Array.isArray(g.attachT) ? g.attachT : [0.25, 0.9];
          // 沿父骨架非均匀分布:间距权重累积映射到 [t0,t1]
          const cum = gapW.slice(0, i + 1).reduce((a, b) => a + b, 0) / gapSum;
          const prev = gapW.slice(0, i).reduce((a, b) => a + b, 0) / gapSum;
          node.attachT = t0 + (t1 - t0) * (prev + cum) / 2;
          node.azimuth = parent.azimuth
            + (i % 2 === 0 ? 1 : -1) * (g.sideOffset ?? 0.5);
        }
        items.push(node);
        az += TAU * gapW[i] / gapSum;
      }
      if (g.layout !== 'along' && count > 1) {
        const rEff = Math.max(0.05, (g.radius ?? 0) + (g.length ?? 0.5) * 0.4);
        const minGaps = items.map((it, i) => separation
          * (it.width + items[(i + 1) % count].width) / 2 / rEff);
        relaxSeparation(items, minGaps);
      }
      for (const node of items) {
        const tilt = g.tilt ?? 0.5;
        const ownDir = [Math.cos(node.azimuth) * Math.cos(tilt),
          Math.sin(tilt), Math.sin(node.azimuth) * Math.cos(tilt)];
        if (parent) {
          node.anchor = spinePoint(parent, node.attachT); // attachment:偏移=0
          const pTan = spineTangent(parent, node.attachT);
          const blend = clamp(g.tangentBlend ?? 0.65, 0, 1);
          if (g.layout === 'along') {
            // 沿父骨架件:与父切向混合,夹角对父切向量
            node.dir = norm(lerp3(pTan, ownDir, blend));
            node.tangentAngleDeg = Math.acos(clamp(dot(node.dir, pTan), -1, 1))
              * 180 / Math.PI;
          } else {
            // 环布局件:参考是父轴线而非父切向向量——直接与
            // pTan 混合会让全体子件偏向父倾斜侧(方位不对称)。
            // 仰角在父轴仰角与组 tilt 间插值,绕轴对称。
            const axisTilt = Math.asin(clamp(pTan[1], -1, 1));
            const effTilt = axisTilt + (tilt - axisTilt) * blend;
            node.dir = [Math.cos(node.azimuth) * Math.cos(effTilt),
              Math.sin(effTilt), Math.sin(node.azimuth) * Math.cos(effTilt)];
            node.tangentAngleDeg = Math.abs(effTilt - axisTilt) * 180 / Math.PI;
          }
          const pThick = thicknessAt(parent, node.attachT);
          node.thickness = Math.min(node.thickness, pThick * ratioMax);
          node.thicknessRatio = node.thickness / Math.max(1e-9, pThick);
          node.attachError = len(sub(node.anchor, spinePoint(parent, node.attachT)));
        } else {
          const r = g.radius ?? 0;
          node.anchor = [Math.cos(node.azimuth) * r, g.y ?? 0,
            Math.sin(node.azimuth) * r];
          node.dir = ownDir;
        }
        node.phase = flow
          ? dot(node.anchor, flowDir) * (flow.freq ?? 1.4) + node.groupPhase
          : node.groupPhase; // shared_flow:相位是空间场的函数
        node.salience = node.width * node.length;
        node.spine = buildSpine(node, flow);
        groupNodes.push(node); nodes.push(node);
      }
    }
    byGroup.set(g.id, groupNodes);
  }

  // 删结构:默认只删 tertiary(spec §4);salience 模式删
  // 显著性最低者,random 模式种子随机缺失;后代随删。
  const prune = opts.prune || { fraction: 0 };
  const pruned = [];
  let survivors = nodes;
  const fraction = clamp(prune.fraction ?? 0, 0, 0.9);
  if (fraction > 0) {
    const level = prune.level || 'tertiary';
    const candidates = nodes.filter(n => n.level === level);
    const k = Math.round(fraction * candidates.length);
    if (k > 0) {
      let ordered;
      if (prune.mode === 'random') {
        const rand = rng((seed * 40503 + 17) >>> 0);
        ordered = candidates.map(n => [rand(), n]).sort((a, b) => a[0] - b[0])
          .map(([, n]) => n);
      } else {
        // 显著性相对同组中位归一,跨组可比
        const med = new Map();
        for (const n of candidates) {
          if (!med.has(n.group)) {
            const ss = candidates.filter(c => c.group === n.group)
              .map(c => c.salience).sort((a, b) => a - b);
            med.set(n.group, ss[Math.floor(ss.length / 2)] || 1);
          }
        }
        ordered = [...candidates].sort((a, b) =>
          a.salience / med.get(a.group) - b.salience / med.get(b.group));
      }
      const removeIds = new Set(ordered.slice(0, k).map(n => n.id));
      let grew = true;
      while (grew) { // 后代随删
        grew = false;
        for (const n of nodes)
          if (n.parentId && removeIds.has(n.parentId) && !removeIds.has(n.id)) {
            removeIds.add(n.id); grew = true;
          }
      }
      for (const n of nodes) if (removeIds.has(n.id)) pruned.push(n.id);
      survivors = nodes.filter(n => !removeIds.has(n.id));
    }
  }
  return { nodes: survivors, pruned, groups: groups.map(g => g.id),
    flow, separation, seed, budget: opts.budget };
}

// 审计:五类关系量 + 非均匀达成 CV(逐组)+层级计数+删除账。
// 审计量是代理,不代替亲眼判画面(spec §2)。
export function morphologyAudit(plan) {
  const nodes = plan.nodes;
  const byGroup = new Map(), byId = new Map(nodes.map(n => [n.id, n]));
  let attachmentErrorMax = 0;
  for (const n of nodes) {
    if (n.parentId != null) {
      const parent = byId.get(n.parentId);
      if (!parent) throw new Error('morphology: missing parent ' + n.parentId);
      const target = spinePoint(parent, n.attachT);
      attachmentErrorMax = Math.max(attachmentErrorMax,
        len(sub(n.anchor, target)), len(sub(n.spine[0], target)));
    }
    if (!byGroup.has(n.group)) byGroup.set(n.group, []);
    byGroup.get(n.group).push(n);
  }
  const groupStats = {};
  for (const [gid, ns] of byGroup) {
    // 间距 CV 只对同父环布局有定义:按 parentId 分桶取最大桶
    const buckets = new Map();
    for (const n of ns) {
      const key = n.parentId || 'root';
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(n);
    }
    let spacingCV = 0, minGapRatio = Infinity, violations = 0;
    for (const bucket of buckets.values()) {
      if (bucket.length < 3 || bucket[0].layout === 'along') continue;
      const sorted = [...bucket].sort((a, b) => a.azimuth - b.azimuth);
      const gaps = sorted.map((n, i) =>
        (sorted[(i + 1) % sorted.length].azimuth - n.azimuth + TAU) % TAU);
      if (gaps.some(g => g < 1e-9)) continue; // along 布局方位不环布
      spacingCV = Math.max(spacingCV, cvOf(gaps));
      const rEff = Math.max(0.05, mean(sorted.map(n => n.length)) * 0.4
        + mean(sorted.map(n => Math.hypot(n.anchor[0], n.anchor[2]))));
      sorted.forEach((n, i) => {
        const need = plan.separation
          * (n.width + sorted[(i + 1) % sorted.length].width) / 2 / rEff;
        minGapRatio = Math.min(minGapRatio, gaps[i] / Math.max(1e-9, need));
        if (gaps[i] < need - 1e-9) violations++;
      });
    }
    groupStats[gid] = {
      count: ns.length, level: ns[0].level, spacingCV,
      widthCV: cvOf(ns.map(n => n.width)),
      lengthCV: cvOf(ns.map(n => n.length)),
      curvatureCV: cvOf(ns.map(n => n.curl)),
      minGapRatio: Number.isFinite(minGapRatio) ? minGapRatio : null,
      separationViolations: violations,
    };
  }
  const flowDir = plan.flow ? norm(plan.flow.dir || [1, 0, 0]) : null;
  return {
    ...levelBudget(nodes, plan.budget),
    prunedCount: plan.pruned.length, prunedIds: plan.pruned,
    attachmentErrorMax,
    thicknessRatioMax: Math.max(0, ...nodes.map(n => n.thicknessRatio)),
    tangentAngleMaxDeg: Math.max(0, ...nodes.map(n => n.tangentAngleDeg)),
    flowPhaseResidualMax: flowDir ? Math.max(0, ...nodes.map(n =>
      Math.abs(n.phase - (dot(n.anchor, flowDir) * (plan.flow.freq ?? 1.4)
        + n.groupPhase)))) : null,
    separationViolations: Object.values(groupStats)
      .reduce((a, s) => a + s.separationViolations, 0),
    groups: groupStats,
  };
}

// 参考投影:骨架 ribbon(宽剖面根窄中宽尖收+横向 cup 折),
// 顶点色=node.color,合并单几何。薄膜/管的正式离散化归
// organic-surface/branch-curve,本投影只够结构关灰模与对照。
export function morphologyGeometry(THREE, plan, { cup = 0.35 } = {}) {
  const pos = [], col = [], idx = [];
  for (const node of plan.nodes) {
    const base = pos.length / 3;
    const binormal = [-Math.sin(node.azimuth), 0, Math.cos(node.azimuth)];
    for (let i = 0; i <= SPINE_N; i++) {
      const s = i / SPINE_N, c = node.spine[i];
      const tangent = spineTangent(node, s);
      const normal = norm(cross(binormal, tangent));
      const w = node.width * Math.pow(Math.sin(Math.PI * (0.06 + 0.88 * s)), 0.8);
      for (const u of [-1, 0, 1]) {
        const p = add(add(c, scale(binormal, u * w / 2)),
          scale(normal, cup * w * 0.18 * (1 - u * u)));
        pos.push(p[0], p[1], p[2]);
        const shade = 0.82 + 0.18 * s;
        col.push(node.color[0] * shade, node.color[1] * shade,
          node.color[2] * shade);
      }
    }
    for (let i = 0; i < SPINE_N; i++) for (let j = 0; j < 2; j++) {
      const a = base + i * 3 + j;
      idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
