// systems/branch-curve.js @approx — 分支网络生成 / 柔性曲线系统:
// 从 detail/jellyfish 专项提炼的通用生成件。
// 提炼来源:ribbon 触须(合并几何 1 drawcall、aPhase 属性驱动 shader
// 摆动、摆幅随 s^2 增长根部不动、frill 宽度波纹、边缘 alpha 收分)+
// canal 放射管(中心向外分支的条纹读法)。通用化:放射管→分支图
// (叶脉/血管/珊瑚/树枝,Murray 定律守半径三次方和),触须→柔性
// 曲线族(毛发/藤蔓/丝带,带/管两种截面)。
// 复用标注:单条曲线放样可用 forms/kit loft;毛发流场/成簇用
// systems/tissue-system;植被散布用 systems/vegetation-system。
// 本件管「图结构+合并几何」,不管散布与毛流场。
// THREE 由调用方注入(零外部依赖),纯函数核可 node 单测。
import { rng } from '../forms/kit.js';
import { flexBend } from './motion-system.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clamp01 = v => clamp(v, 0, 1);
const TAU = Math.PI * 2;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const norm = a => { const l = len(a) || 1; return scale(a, 1 / l); };

// 起始档:范围由尺度/预算公式导出。span=网络跨度,depth=分支层数。
// 段数上界 min(2^(depth+1), 预算):每段径向 6 边时三角≈段数*12。
export function branchStart({ span = 1, depth = 6, triBudget = 60000 } = {}) {
  const s = Math.max(span, 1e-3);
  return {
    depth: [4, 9],
    spreadDeg: [18, 48],
    lengthDecay: [0.68, 0.86],
    rootRadius: [0.012 * s, 0.05 * s],
    flowSplit: [0.35, 0.65],
    maxSegments: Math.min(Math.pow(2, depth + 1), Math.floor(triBudget / 12)),
    note: 'rootRadius 随 span 缩放;maxSegments 由三角预算反推,超限截断并在 stats 声明',
  };
}
export function curveStart({ span = 1 } = {}) {
  const s = Math.max(span, 1e-3);
  return {
    segments: [12, 48],
    curl: [0.1 * s, 0.6 * s],
    waveAmp: [0.02 * s, 0.18 * s],
    waveCount: [0.5, 3],
    swayAmp: [0.01 * s, 0.12 * s],
    widthRatio: [0.01, 0.08],
    note: 'curl/wave/sway 绝对量随 span 缩放;segments 按 waveCount 反推下限 8*waveCount',
  };
}

// Murray 定律分叉半径:流量 f:(1-f) 分配,r_child=r*f^(1/3),
// 守 r^3=r1^3+r2^3(血管/叶脉/树枝的最小功耗标度)。
export function murrayRadii(r, flowSplit = 0.5) {
  const f = clamp(flowSplit, 0.05, 0.95);
  return [r * Math.cbrt(f), r * Math.cbrt(1 - f)];
}

// 分支网络:递归二叉分叉,返回段表(图结构是唯一事实源,几何是投影)。
// planar=true 时方向锁 XY 平面(叶脉);tropism 向量逐层弯向(重力
// 下垂/趋光);asymmetry 主枝更直更长、侧枝更斜(珊瑚/树形)。
export function branchNetwork(opts = {}) {
  const p = { seed: 1, origin: [0, 0, 0], dir: [0, 1, 0], length: 1,
    rootRadius: 0.03, depth: 6, spreadDeg: 32, lengthDecay: 0.78,
    flowSplit: 0.55, planar: false, tropism: [0, 0, 0], tropismGain: 0.12,
    asymmetry: 0.35, jitter: 0.35, maxSegments: 4096, minRadius: 0.0015, ...opts };
  const rand = rng(p.seed);
  const segments = [];
  let truncated = false;
  const stack = [{ a: [...p.origin], dir: norm(p.dir), length: p.length,
    radius: p.rootRadius, depth: 0, parent: -1 }];
  while (stack.length) {
    const node = stack.pop();
    if (segments.length >= p.maxSegments) { truncated = true; break; }
    const b = add(node.a, scale(node.dir, node.length));
    const id = segments.length;
    const isTip = node.depth >= p.depth || node.radius <= p.minRadius;
    segments.push({ id, parent: node.parent, depth: node.depth,
      a: node.a, b, r0: node.radius, r1: node.radius * 0.82, tip: isTip });
    if (isTip) continue;
    const [rMain, rSide] = murrayRadii(node.radius * 0.92, p.flowSplit);
    const spread = p.spreadDeg * Math.PI / 180;
    // 正交基:planar 时转轴锁 Z,否则随机转轴
    let axis;
    if (p.planar) axis = [0, 0, 1];
    else {
      const ref = Math.abs(node.dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      axis = norm(cross(node.dir, ref));
      const roll = rand() * TAU;
      const axis2 = norm(cross(node.dir, axis));
      axis = norm(add(scale(axis, Math.cos(roll)), scale(axis2, Math.sin(roll))));
    }
    const rotate = (dir, ax, ang) => {
      const c = Math.cos(ang), s = Math.sin(ang);
      return norm(add(add(scale(dir, c), scale(cross(ax, dir), s)),
        scale(ax, dot(ax, dir) * (1 - c))));
    };
    const jit = () => 1 + (rand() - 0.5) * 2 * p.jitter * 0.5;
    const mainDir = rotate(node.dir, axis, -spread * (1 - p.asymmetry) * jit());
    const sideDir = rotate(node.dir, axis, spread * (1 + p.asymmetry * 0.4) * jit());
    const bend = d => {
      const bent = norm(add(d, scale(p.tropism, p.tropismGain)));
      return p.planar ? norm([bent[0], bent[1], 0]) : bent;
    };
    stack.push({ a: b, dir: bend(sideDir),
      length: node.length * p.lengthDecay * (1 - p.asymmetry * 0.25) * jit(),
      radius: rSide, depth: node.depth + 1, parent: id });
    stack.push({ a: b, dir: bend(mainDir),
      length: node.length * p.lengthDecay * jit(),
      radius: rMain, depth: node.depth + 1, parent: id });
  }
  const tips = segments.filter(s => s.tip);
  const bounds = { min: [Infinity, Infinity, Infinity],
    max: [-Infinity, -Infinity, -Infinity] };
  for (const s of segments) {
    for (const pt of [s.a, s.b]) {
      for (let i = 0; i < 3; i++) {
        bounds.min[i] = Math.min(bounds.min[i], pt[i]);
        bounds.max[i] = Math.max(bounds.max[i], pt[i]);
      }
    }
  }
  return { segments, tips, bounds,
    stats: { segmentCount: segments.length, tipCount: tips.length,
      maxDepth: Math.max(...segments.map(s => s.depth)), truncated } };
}

// 审计:Murray 残差(父 r^3 与子 r^3 和之比,应≈0.92^3≈0.78 因段内
// 收分 0.92 因子,声明在案)、总长、尖端半径单调小于根。
export function branchAudit(network) {
  const byParent = new Map();
  for (const s of network.segments) {
    if (s.parent >= 0) {
      if (!byParent.has(s.parent)) byParent.set(s.parent, []);
      byParent.get(s.parent).push(s);
    }
  }
  let worst = 0, checked = 0;
  for (const [pid, kids] of byParent) {
    if (kids.length !== 2) continue;
    const parent = network.segments[pid];
    const ratio = (Math.pow(kids[0].r0, 3) + Math.pow(kids[1].r0, 3))
      / Math.pow(parent.r0, 3);
    worst = Math.max(worst, Math.abs(ratio - Math.pow(0.92, 3)));
    checked++;
  }
  const totalLength = network.segments
    .reduce((sum, s) => sum + len(sub(s.b, s.a)), 0);
  return { murrayChecked: checked, murrayWorstResidual: worst, totalLength,
    tipRadiusMax: Math.max(...network.tips.map(s => s.r1)),
    rootRadius: network.segments[0] ? network.segments[0].r0 : 0 };
}

// 平行移动标架:沿折线传播法向(最小扭转),避免 Frenet 在直段/拐点
// 翻转。返回每点 {tangent, normal, binormal},三者正交归一。
export function parallelTransportFrames(points) {
  const n = points.length;
  const tangents = points.map((pt, i) => {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
    return norm(sub(b, a));
  });
  const ref = Math.abs(tangents[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let normal = norm(sub(ref, scale(tangents[0], dot(ref, tangents[0]))));
  return tangents.map(tangent => {
    normal = norm(sub(normal, scale(tangent, dot(normal, tangent))));
    const binormal = norm(cross(tangent, normal));
    return { tangent, normal: [...normal], binormal };
  });
}

// 段表→合并锥管几何(1 drawcall):每段 radialSegs 边,顶点色按深度
// 渐变,aDepth 属性供 shader。颜色由调用方色表或默认根深尖浅。
export function branchGeometry(THREE, network, opts = {}) {
  const { radialSegs = 6, rootColor = [0.36, 0.24, 0.16],
    tipColor = [0.55, 0.72, 0.38] } = opts;
  const pos = [], nor = [], col = [], dep = [], idx = [];
  const maxDepth = Math.max(1, network.stats.maxDepth);
  let base = 0;
  for (const s of network.segments) {
    const frames = parallelTransportFrames([s.a, s.b]);
    const ends = [{ pt: s.a, r: s.r0, f: frames[0] },
      { pt: s.b, r: s.r1, f: frames[1] }];
    const mixK = s.depth / maxDepth;
    const c = rootColor.map((v, i) => v + (tipColor[i] - v) * mixK);
    for (const end of ends) {
      for (let j = 0; j <= radialSegs; j++) {
        const ang = j / radialSegs * TAU;
        const off = add(scale(end.f.normal, Math.cos(ang)),
          scale(end.f.binormal, Math.sin(ang)));
        pos.push(...add(end.pt, scale(off, end.r)));
        nor.push(...off);
        col.push(...c);
        dep.push(mixK);
      }
    }
    for (let j = 0; j < radialSegs; j++) {
      const a = base + j, b = base + radialSegs + 1 + j;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    base += (radialSegs + 1) * 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aDepth', new THREE.Float32BufferAttribute(dep, 1));
  g.setIndex(idx);
  return g;
}

// 柔性曲线点:s∈[0,1] 根→尖。dir 主方向,curl 横向弯曲(二次),
// wave 沿程波纹,sway 时变摆动乘 s^2(根不动,提炼自触须 shader)。
export function flexibleCurvePoint(s, t = 0, opts = {}) {
  const p = { origin: [0, 0, 0], dir: [0, -1, 0], length: 1, curl: 0.25,
    curlDir: [1, 0, 0], waveAmp: 0.06, waveCount: 1.5, phase: 0,
    swayAmp: 0.05, swayFreq: 0.35, ...opts };
  const u = clamp01(s);
  const dir = norm(p.dir);
  const side = norm(sub(p.curlDir, scale(dir, dot(p.curlDir, dir))));
  const other = norm(cross(dir, side));
  let pt = add(p.origin, scale(dir, u * p.length));
  pt = add(pt, scale(side, p.curl * p.length * u * u
    + p.waveAmp * p.length * Math.sin(u * p.waveCount * TAU + p.phase) * u));
  const sway = flexBend(u, p.swayAmp * p.length, p.stiffness);
  pt = add(pt, scale(other,
    sway * Math.sin(TAU * p.swayFreq * t + p.phase + u * 2.2)));
  // 外场由调用方在当前时刻采样,只取垂直于静止主轴的分量。
  if (p.field !== undefined) {
    const f = p.field;
    if (!f || f.length !== 3 || ![f[0], f[1], f[2]].every(Number.isFinite) || !len(dir))
      throw new RangeError('flexibleCurvePoint: finite field[3] and nonzero dir required');
    const transverse = sub(f, scale(dir, dot(f, dir)));
    pt = add(pt, scale(transverse, flexBend(u, 1, p.stiffness)));
  }
  return pt;
}

export function flexibleCurvePoints(opts = {}, t = 0) {
  const segments = opts.segments || 24;
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    pts.push(flexibleCurvePoint(i / segments, t, opts));
  }
  return pts;
}

// 折线→锥管几何(藤蔓/血管/毛发束):半径根→尖收分,平行移动标架。
export function curveTubeGeometry(THREE, points, opts = {}) {
  const { radius0 = 0.02, radius1 = 0.004, radialSegs = 6 } = opts;
  const frames = parallelTransportFrames(points);
  const pos = [], nor = [], uv = [], idx = [];
  points.forEach((pt, i) => {
    const u = i / (points.length - 1);
    const r = radius0 + (radius1 - radius0) * u;
    for (let j = 0; j <= radialSegs; j++) {
      const ang = j / radialSegs * TAU;
      const off = add(scale(frames[i].normal, Math.cos(ang)),
        scale(frames[i].binormal, Math.sin(ang)));
      pos.push(...add(pt, scale(off, r)));
      nor.push(...off);
      uv.push(j / radialSegs, u);
    }
  });
  for (let i = 0; i < points.length - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * (radialSegs + 1) + j, b = a + radialSegs + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// 带状柔性曲线合并几何(丝带/触须/海草叶):strands 每项为
// flexibleCurvePoint 的 opts 加 width/frill。1 drawcall,aPhase/aS
// 属性驱动 strandMaterial 摆动(提炼自 jellyfish ribbon)。
export function ribbonStrandsGeometry(THREE, strands, opts = {}) {
  const segments = opts.segments || 28;
  const pos = [], uv = [], ph = [], idx = [];
  let base = 0;
  for (const strand of strands) {
    const pts = flexibleCurvePoints({ ...strand, segments }, 0);
    const frames = parallelTransportFrames(pts);
    const width = strand.width || 0.05;
    const frill = strand.frill || 0;
    pts.forEach((pt, i) => {
      const u = i / segments;
      let w = width * (1 - u * 0.85);
      if (frill) w *= 1 + frill * Math.sin(u * 26 + (strand.phase || 0));
      const side = frames[i].normal;
      pos.push(...add(pt, scale(side, -w / 2)), ...add(pt, scale(side, w / 2)));
      uv.push(0, u, 1, u);
      ph.push(strand.phase || 0, strand.phase || 0);
    });
    for (let i = 0; i < segments; i++) {
      const a = base + i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    base += (segments + 1) * 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aPhase', new THREE.Float32BufferAttribute(ph, 1));
  g.setIndex(idx);
  if (g.computeVertexNormals) g.computeVertexNormals();
  return g;
}

// 带材质:摆幅随 uv.y^2,边缘 alpha 收分(提炼自 ribbonMaterial,
// 颜色/不透明度参数化,不再写死水母粉紫)。
export function strandMaterial(THREE, timeU = { value: 0 }, opts = {}) {
  const { top = 0xd8f3dc, bot = 0x40916c, opacity = 0.85,
    swayAmp = 0.08, swayFreq = 0.5 } = opts;
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {
      uTime: timeU, uTop: { value: new THREE.Color(top) },
      uBot: { value: new THREE.Color(bot) },
      uOpacity: { value: opacity }, uSwayAmp: { value: swayAmp },
      uSwayFreq: { value: swayFreq },
    },
    vertexShader: `attribute float aPhase; varying vec2 vUv;
      uniform float uTime; uniform float uSwayAmp; uniform float uSwayFreq;
      void main(){ vUv = uv; vec3 p = position;
        float w = uv.y * uv.y;
        p.x += sin(6.2831853 * uSwayFreq * uTime + aPhase + uv.y * 5.0) * uSwayAmp * w;
        p.z += cos(6.2831853 * uSwayFreq * 0.83 * uTime + aPhase + uv.y * 4.0) * uSwayAmp * 0.7 * w;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `varying vec2 vUv;
      uniform vec3 uTop; uniform vec3 uBot; uniform float uOpacity;
      void main(){ float edge = sin(vUv.x * 3.14159);
        float a = uOpacity * edge * (1.0 - vUv.y * 0.55);
        gl_FragColor = vec4(mix(uTop, uBot, vUv.y), a); }`,
  });
}
