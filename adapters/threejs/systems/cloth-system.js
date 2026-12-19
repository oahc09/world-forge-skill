// systems/cloth-system @approx PARTIAL 布料:verlet/XPBD 距离约束骨架
// (钉扎/风/重力,固定子步确定性步进)+网格几何更新接口。
// 覆盖缺口补齐(2026-12-17,spec/coverage-gaps.md §1):此前只有
// organic-surface membrane 解析薄膜(无动力学/无碰撞),布料题只能
// 解析曲面冒充。本件补动力学核:结构(经纬)+剪切(对角)约束,
// 可选弯曲(隔一格)约束;XPBD 柔度 compliance 控制拉伸刚度,
// 子步数而非迭代数决定刚度上限(XPBD 纪律)。
// 诚实边界 PARTIAL:无自碰撞/无与场景碰撞(仅可选地面平面 y>=floorY
// 钳制)、无撕裂/缝线拓扑、风力为逐粒子解析场非气动耦合、
// 已实渲标定2026-12-17(§5)/未独立盲评。THREE 由调用方注入,纯函数核可 node 单测。
import { clamp, stdMat } from '../forms/kit.js';

export function clothPlan(o = {}) {
  const cols = Math.round(clamp(o.cols ?? 17, 2, 129));
  const rows = Math.round(clamp(o.rows ?? 13, 2, 129));
  return {
    cols, rows,
    width: clamp(o.width ?? 2.4, .1, 60),       // m,经向跨度
    height: clamp(o.height ?? 1.6, .1, 60),     // m,纬向(垂向)跨度
    pin: ['top', 'corners', 'left', 'none'].includes(o.pin) ? o.pin : 'top',
    gravity: o.gravity ?? -9.8,                 // m/s^2,y 向
    damping: clamp(o.damping ?? .015, 0, .9),   // 每子步速度保留损失比
    substeps: Math.round(clamp(o.substeps ?? 8, 1, 64)),
    iterations: Math.round(clamp(o.iterations ?? 1, 1, 16)),
    // XPBD 柔度 alpha(m/N 量级,0=刚性投影);起始档 estimated:
    // 旗帜/窗帘 1e-7..1e-5,软垂坠 1e-4..1e-3,未标定。
    compliance: clamp(o.compliance ?? 1e-6, 0, 1),
    shear: o.shear !== false,
    bend: o.bend === true,
    floorY: o.floorY ?? null,                   // 可选地面钳制(m)
    seed: o.seed ?? 1,
  };
}

// 初始网格:XY 平面,原点在顶边中心,x∈[-w/2,w/2],y∈[-h,0]。
export function createClothState(plan) {
  const { cols, rows, width, height } = plan;
  const n = cols * rows;
  const pos = new Float64Array(n * 3);
  const prev = new Float64Array(n * 3);
  const pinned = new Uint8Array(n);
  const pinPos = new Float64Array(n * 3);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k = j * cols + i;
    pos[k * 3] = (i / (cols - 1) - .5) * width;
    pos[k * 3 + 1] = -(j / (rows - 1)) * height;
    pos[k * 3 + 2] = 0;
    const isPin = plan.pin === 'top' ? j === 0
      : plan.pin === 'corners' ? (j === 0 && (i === 0 || i === cols - 1))
      : plan.pin === 'left' ? i === 0 : false;
    pinned[k] = isPin ? 1 : 0;
  }
  prev.set(pos); pinPos.set(pos);
  const constraints = [];
  const dx = width / (cols - 1), dy = height / (rows - 1);
  const add = (a, b, kind) => {
    const ax = pos[a * 3], ay = pos[a * 3 + 1];
    const bx = pos[b * 3], by = pos[b * 3 + 1];
    constraints.push({ a, b, rest: Math.hypot(bx - ax, by - ay), kind, lambda: 0 });
  };
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k = j * cols + i;
    if (i + 1 < cols) add(k, k + 1, 'structural');
    if (j + 1 < rows) add(k, k + cols, 'structural');
    if (plan.shear && i + 1 < cols && j + 1 < rows) {
      add(k, k + cols + 1, 'shear');
      add(k + 1, k + cols, 'shear');
    }
    if (plan.bend) {
      if (i + 2 < cols) add(k, k + 2, 'bend');
      if (j + 2 < rows) add(k, k + 2 * cols, 'bend');
    }
  }
  return { plan, pos, prev, pinned, pinPos, constraints,
    time: 0, stepCount: 0, dx, dy };
}

// 确定性风场(纯函数):基风 + 正弦阵风(时间/空间相位,无随机)。
// env={wind:[x,y,z] m/s 量级加速度代理,gustAmp,gustFreqHz}。
export function clothWindAt(env, t, x, y) {
  const w = env?.wind ?? [0, 0, 0];
  const ga = env?.gustAmp ?? 0, gf = env?.gustFreqHz ?? .7;
  const g = ga * Math.sin(2 * Math.PI * gf * t + x * 1.7 + y * 2.3);
  return [w[0] + g * .35, w[1] + g * .12, w[2] + g];
}

// 固定步推进:dt 由调用方给(建议 1/60),内部 substeps 等分。
// 同 (state,dt,env 序列) 逐位可复现:无随机、无墙钟。
export function stepCloth(state, dt, env = {}) {
  const { plan, pos, prev, pinned, pinPos, constraints } = state;
  const h = dt / plan.substeps;
  const keep = 1 - plan.damping;
  for (let s = 0; s < plan.substeps; s++) {
    const t = state.time + s * h;
    for (let k = 0; k < pinned.length; k++) {
      if (pinned[k]) {
        pos[k * 3] = pinPos[k * 3]; pos[k * 3 + 1] = pinPos[k * 3 + 1];
        pos[k * 3 + 2] = pinPos[k * 3 + 2];
        prev[k * 3] = pos[k * 3]; prev[k * 3 + 1] = pos[k * 3 + 1];
        prev[k * 3 + 2] = pos[k * 3 + 2];
        continue;
      }
      const i3 = k * 3;
      const wind = clothWindAt(env, t, pos[i3], pos[i3 + 1]);
      for (let c = 0; c < 3; c++) {
        const cur = pos[i3 + c];
        const vel = (cur - prev[i3 + c]) * keep;
        const acc = wind[c] + (c === 1 ? plan.gravity : 0);
        prev[i3 + c] = cur;
        pos[i3 + c] = cur + vel + acc * h * h;
      }
    }
    for (const con of constraints) con.lambda = 0;
    const alphaTilde = plan.compliance / (h * h);
    for (let it = 0; it < plan.iterations; it++) {
      for (const con of constraints) {
        const a3 = con.a * 3, b3 = con.b * 3;
        const wa = pinned[con.a] ? 0 : 1, wb = pinned[con.b] ? 0 : 1;
        const wSum = wa + wb;
        if (!wSum) continue;
        let dxv = pos[b3] - pos[a3], dyv = pos[b3 + 1] - pos[a3 + 1];
        let dzv = pos[b3 + 2] - pos[a3 + 2];
        const len = Math.hypot(dxv, dyv, dzv) || 1e-12;
        const C = len - con.rest;
        // XPBD:dlambda = (-C - alphaTilde*lambda)/(wSum + alphaTilde)
        const dLambda = (-C - alphaTilde * con.lambda) / (wSum + alphaTilde);
        con.lambda += dLambda;
        const nx = dxv / len, ny = dyv / len, nz = dzv / len;
        pos[a3] -= wa * dLambda * nx; pos[a3 + 1] -= wa * dLambda * ny;
        pos[a3 + 2] -= wa * dLambda * nz;
        pos[b3] += wb * dLambda * nx; pos[b3 + 1] += wb * dLambda * ny;
        pos[b3 + 2] += wb * dLambda * nz;
      }
    }
    if (plan.floorY !== null) {
      for (let k = 0; k < pinned.length; k++) {
        if (!pinned[k] && pos[k * 3 + 1] < plan.floorY)
          pos[k * 3 + 1] = plan.floorY;
      }
    }
  }
  state.time += dt;
  state.stepCount++;
  return state;
}

export function clothAudit(state) {
  const { pos, pinned, pinPos, constraints } = state;
  let maxStretch = 0, sumStretch = 0, pinnedDrift = 0, finite = true;
  let minY = Infinity, maxAbsZ = 0;
  for (const con of constraints) {
    if (con.kind !== 'structural') continue;
    const a3 = con.a * 3, b3 = con.b * 3;
    const len = Math.hypot(pos[b3] - pos[a3], pos[b3 + 1] - pos[a3 + 1],
      pos[b3 + 2] - pos[a3 + 2]);
    const st = len / con.rest;
    maxStretch = Math.max(maxStretch, st); sumStretch += st;
  }
  const nStruct = constraints.filter(c => c.kind === 'structural').length;
  for (let k = 0; k < pinned.length; k++) {
    const i3 = k * 3;
    if (!Number.isFinite(pos[i3] + pos[i3 + 1] + pos[i3 + 2])) finite = false;
    minY = Math.min(minY, pos[i3 + 1]);
    maxAbsZ = Math.max(maxAbsZ, Math.abs(pos[i3 + 2]));
    if (pinned[k]) pinnedDrift = Math.max(pinnedDrift, Math.hypot(
      pos[i3] - pinPos[i3], pos[i3 + 1] - pinPos[i3 + 1],
      pos[i3 + 2] - pinPos[i3 + 2]));
  }
  return { maxStretch, meanStretch: sumStretch / Math.max(nStruct, 1),
    pinnedDrift, finite, minY, maxAbsZ,
    particleCount: pinned.length, constraintCount: constraints.length,
    time: state.time, stepCount: state.stepCount };
}

// 网格几何:索引/UV 一次建好,updateClothGeometry 每帧只写 position。
export function clothGeometry(THREE, plan) {
  const { cols, rows } = plan;
  const pos = new Float32Array(cols * rows * 3);
  const uv = new Float32Array(cols * rows * 2);
  const idx = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k = j * cols + i;
    uv[k * 2] = i / (cols - 1); uv[k * 2 + 1] = 1 - j / (rows - 1);
    if (i + 1 < cols && j + 1 < rows) {
      const a = k, b = k + 1, c = k + cols, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

export function updateClothGeometry(geo, state) {
  const attr = geo.attributes.position;
  attr.array.set(state.pos);
  attr.needsUpdate = true;
  if (geo.computeVertexNormals) geo.computeVertexNormals();
  if (geo.computeBoundingSphere) geo.computeBoundingSphere();
  return geo;
}

// 返回 {mesh,state,plan,step(dt,env),update()} —— 非裸 mesh,见
// asset-index 返回形状警告:add 后断言子节点数增加。
export function cloth(THREE, o = {}, mats = {}) {
  const plan = clothPlan(o);
  const state = createClothState(plan);
  const geo = clothGeometry(THREE, plan);
  updateClothGeometry(geo, state);
  const mat = mats.cloth ?? stdMat(THREE, o.color ?? 0xb8a888, .92,
    { side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.name = 'cloth';
  const api = {
    mesh, state, plan,
    step(dt, env) { stepCloth(state, dt, env); updateClothGeometry(geo, state); return api; },
    update() { updateClothGeometry(geo, state); return api; },
    audit() { return clothAudit(state); },
  };
  return api;
}

// 命名规范别名(2026-12-17):新代码用 makeX。
export { cloth as makeCloth };
