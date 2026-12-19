// forms/fish @approx PARTIAL 海洋生物:鱼体剖面放样+尾鳍摆动相位
// +群游 boids-lite 骨架(鱼/鳐两型;水母已有 detail/jellyfish 与
// systems/organic-surface,不重复)。
// 覆盖缺口补齐(2026-12-17,spec/coverage-gaps.md §2):此前鱼只有
// detail/pattern-texture 斑纹层与 tissue 鳞片,无鱼体形体件——
// 椭球+锥尾读潜艇(同 boat 病灶)。本件:站位剖面放样(纺锤形
// 峰位前置/尾柄收窄/侧扁截面)+叉形尾鳍扇+背鳍/胸鳍扇+
// 反荫蔽顶点色(背暗腹亮)+行波摆动(振幅向尾增长,头近不动)。
// 诚实边界 PARTIAL:鳐为压扁宽体近似(无真实翼面波状推进网格
// 标定)、无鳃盖/眼/鳞片几何(材质层 tissue/pattern 叠加)、
// boids-lite 无避障/捕食/水流耦合、已实渲标定2026-12-17(§5)/未独立盲评。
// THREE 由调用方注入,纯函数核可 node 单测。原点鱼体中心,头朝 +X。
import { rng, clamp, stdMat, mesh } from './kit.js';

export function fishPlan(o = {}) {
  const species = o.species === 'ray' ? 'ray' : 'fish';
  const length = clamp(o.length ?? (species === 'ray' ? 1.6 : .8), .05, 12);
  return {
    species, length,
    // 体高/体长、体宽/体长起始档 estimated:鱼侧扁高>宽,
    // 鳐宽>>高。真实种属须按参考重算(步4尺度)。
    heightRatio: clamp(o.heightRatio ?? (species === 'ray' ? .08 : .30), .03, .8),
    widthRatio: clamp(o.widthRatio ?? (species === 'ray' ? .95 : .16), .03, 1.6),
    tailRatio: clamp(o.tailRatio ?? (species === 'ray' ? .9 : .28), .05, 2),
    swimFreqHz: clamp(o.swimFreqHz ?? 1.6, .1, 12),
    swimAmpRatio: clamp(o.swimAmpRatio ?? .10, 0, .4), // 尾尖侧摆/体长
    seed: o.seed ?? 1,
  };
}

// 站位 t:0 鼻尖 -> 1 尾柄末。剖面比(相对最大半高/半宽):
// 鱼:峰位 t≈.38(鳃盖后),鼻圆钝、尾柄收至 .18;鳐:盘面峰位
// 中段、边缘羽化收薄。纯函数,审计峰位与收分。
export function fishProfile(plan, t) {
  t = clamp(t, 0, 1);
  if (plan.species === 'ray') {
    const disc = Math.pow(Math.sin(Math.PI * Math.pow(t, .8)), .55);
    return { halfHeight: Math.max(disc, .02), halfWidth: Math.max(
      Math.pow(Math.sin(Math.PI * (0.08 + .84 * t)), .7), .02) };
  }
  const nose = Math.pow(1 - Math.pow(Math.max(0, .38 - t) / .38, 2), .5);
  const tail = 1 - .82 * Math.pow(Math.max(0, t - .38) / .62, 1.35);
  const h = clamp(Math.min(nose, tail), .04, 1);
  // 宽度峰位略靠前(鳃盖最宽),尾柄更窄
  const noseW = Math.pow(1 - Math.pow(Math.max(0, .30 - t) / .30, 2), .5);
  const tailW = 1 - .88 * Math.pow(Math.max(0, t - .30) / .70, 1.2);
  const w = clamp(Math.min(noseW, tailW), .03, 1);
  return { halfHeight: h, halfWidth: w };
}

// 行波摆动:侧向偏移 z(t,time),振幅 ∝ t^1.8(头近不动、尾最大),
// 波长约 1.1 体长(相位沿体滞后),周期闭合。t 可 >1(尾鳍外延)。
export function swimOffset(plan, t, time, phase = 0) {
  const amp = plan.swimAmpRatio * plan.length
    * Math.pow(clamp(t, 0, 1.4), 1.8);
  const k = 2 * Math.PI / 1.1;
  return amp * Math.sin(k * t - 2 * Math.PI * plan.swimFreqHz * time + phase);
}

// 鳐翼面拍动:垂向偏移随 |x01|(盘缘最大),与尾摆同频反相近似。
export function rayFlapOffset(plan, x01, time, phase = 0) {
  return .16 * plan.length * Math.pow(clamp(Math.abs(x01), 0, 1), 1.6)
    * Math.sin(-2 * Math.PI * plan.swimFreqHz * .55 * time + phase);
}

// 尾鳍叉形轮廓(纯函数):XY 平面点列 [x,y],x 自尾柄向 -X 外延,
// 上下叶尖+中叉凹口;鳐为细长鞭尾退化为窄带(两点列仍闭合)。
export function tailFinOutline(plan) {
  const L = plan.length, tl = plan.tailRatio * L;
  const x0 = -L / 2;
  if (plan.species === 'ray') {
    const w = .012 * L;
    return [[x0, w], [x0 - tl, w * .3], [x0 - tl, -w * .3], [x0, -w]];
  }
  const h = .30 * L; // 尾鳍半高起始档 estimated
  return [
    [x0, .05 * L], [x0 - .55 * tl, .72 * h], [x0 - tl, h],
    [x0 - .62 * tl, .10 * h], [x0 - .58 * tl, 0],
    [x0 - .62 * tl, -.10 * h], [x0 - tl, -h],
    [x0 - .55 * tl, -.72 * h], [x0, -.05 * L],
  ];
}

export function fishAudit(plan) {
  let peakT = 0, peakH = 0;
  for (let i = 0; i <= 100; i++) {
    const t = i / 100, p = fishProfile(plan, t);
    if (p.halfHeight > peakH) { peakH = p.halfHeight; peakT = t; }
  }
  const tail = tailFinOutline(plan);
  const tailSpanY = Math.max(...tail.map(p => p[1]))
    - Math.min(...tail.map(p => p[1]));
  // 头/尾摆幅比:行波身份签名(头不动尾大摆)
  let headAmp = 0, tailAmp = 0;
  for (let i = 0; i < 40; i++) {
    const time = i / 40 / plan.swimFreqHz;
    headAmp = Math.max(headAmp, Math.abs(swimOffset(plan, .05, time)));
    tailAmp = Math.max(tailAmp, Math.abs(swimOffset(plan, 1.25, time)));
  }
  return { peakT, peakH, noseRatio: fishProfile(plan, 0).halfHeight,
    peduncleRatio: fishProfile(plan, 1).halfHeight,
    tailSpanRatio: tailSpanY / plan.length,
    headAmp, tailAmp, headTailAmpRatio: headAmp / Math.max(tailAmp, 1e-9) };
}

// ---- boids-lite:分离/对齐/凝聚+软边界,固定步确定性 ----
export function createSchool(o = {}) {
  const count = Math.round(clamp(o.count ?? 24, 1, 512));
  const R = rng((o.seed ?? 1) * 7919 + 13);
  const bounds = o.bounds ?? [6, 2.4, 6]; // 半 extents(m),中心原点
  const agents = [];
  for (let i = 0; i < count; i++) {
    const a = R() * Math.PI * 2;
    agents.push({
      pos: [(R() * 2 - 1) * bounds[0] * .7, (R() * 2 - 1) * bounds[1] * .7,
        (R() * 2 - 1) * bounds[2] * .7],
      vel: [Math.cos(a), (R() - .5) * .2, Math.sin(a)],
      phase: R() * Math.PI * 2,
    });
  }
  return { agents, bounds, time: 0, stepCount: 0,
    params: { neighborR: o.neighborR ?? 1.6, sepR: o.sepR ?? .45,
      sepW: o.sepW ?? 1.6, aliW: o.aliW ?? .8, cohW: o.cohW ?? .45,
      speed: o.speed ?? .9, maxForce: o.maxForce ?? 2.4 } };
}

export function stepSchool(state, dt) {
  const { agents, bounds, params: P } = state;
  const forces = agents.map(() => [0, 0, 0]);
  for (let i = 0; i < agents.length; i++) {
    let sep = [0, 0, 0], ali = [0, 0, 0], coh = [0, 0, 0], n = 0;
    for (let j = 0; j < agents.length; j++) {
      if (i === j) continue;
      const d = [agents[j].pos[0] - agents[i].pos[0],
        agents[j].pos[1] - agents[i].pos[1],
        agents[j].pos[2] - agents[i].pos[2]];
      const dist = Math.hypot(...d) || 1e-9;
      if (dist > P.neighborR) continue;
      n++;
      for (let c = 0; c < 3; c++) {
        ali[c] += agents[j].vel[c]; coh[c] += d[c];
        if (dist < P.sepR) sep[c] -= d[c] / (dist * dist);
      }
    }
    const f = forces[i];
    if (n) for (let c = 0; c < 3; c++)
      f[c] += sep[c] * P.sepW + (ali[c] / n - agents[i].vel[c]) * P.aliW
        + (coh[c] / n) * P.cohW;
    // 软边界:越界比例产生向心力(不硬钳,防贴墙列队)
    for (let c = 0; c < 3; c++) {
      const over = Math.abs(agents[i].pos[c]) / bounds[c];
      if (over > .8) f[c] -= Math.sign(agents[i].pos[c]) * (over - .8) * 6;
    }
    const fl = Math.hypot(...f);
    if (fl > P.maxForce) for (let c = 0; c < 3; c++) f[c] *= P.maxForce / fl;
  }
  agents.forEach((ag, i) => {
    for (let c = 0; c < 3; c++) {
      ag.vel[c] += forces[i][c] * dt;
      ag.pos[c] += ag.vel[c] * dt;
    }
    // 巡航速度归一(鱼群近恒速,转向靠力改向)
    const sp = Math.hypot(...ag.vel) || 1e-9;
    const target = P.speed;
    for (let c = 0; c < 3; c++)
      ag.vel[c] *= (sp + (target - sp) * Math.min(1, dt * 2)) / sp;
  });
  state.time += dt; state.stepCount++;
  return state;
}

export function schoolAudit(state) {
  const { agents } = state;
  let minPair = Infinity, speedSum = 0;
  const dirSum = [0, 0, 0];
  agents.forEach((a, i) => {
    const sp = Math.hypot(...a.vel); speedSum += sp;
    if (sp > 1e-9) for (let c = 0; c < 3; c++) dirSum[c] += a.vel[c] / sp;
    for (let j = i + 1; j < agents.length; j++) {
      const d = Math.hypot(a.pos[0] - agents[j].pos[0],
        a.pos[1] - agents[j].pos[1], a.pos[2] - agents[j].pos[2]);
      minPair = Math.min(minPair, d);
    }
  });
  return { count: agents.length,
    minPairDist: agents.length > 1 ? minPair : null,
    meanSpeed: speedSum / agents.length,
    polarization: Math.hypot(...dirSum) / agents.length, // 1=同向
    finite: agents.every(a => a.pos.every(Number.isFinite)) };
}

// ---- 几何:站位放样椭圆截面+鳍扇,顶点色反荫蔽 ----
function fishGeometryData(plan, segT = 36, segR = 18) {
  const pos = [], col = [], uv = [], idx = [], tOf = [], x01Of = [];
  const dark = [.30, .42, .48], light = [1.05, 1.02, .92]; // 乘子
  for (let i = 0; i <= segT; i++) {
    const t = i / segT;
    const p = fishProfile(plan, t);
    const x = (.5 - t) * plan.length;
    const hh = p.halfHeight * plan.heightRatio * plan.length / 2;
    const hw = p.halfWidth * plan.widthRatio * plan.length / 2;
    for (let j = 0; j <= segR; j++) {
      const a = j / segR * Math.PI * 2;
      const z = Math.sin(a) * hw;
      // 鳐翼面外侧变薄:椭圆截面中部饱满读馒头(2026-12-17 实渲
      // 标定),厚度随 |z01| 衰减使翼缘羽化、盘面中部微隆。
      const thin = plan.species === 'ray'
        ? 1 - .62 * Math.pow(Math.abs(Math.sin(a)), 1.6) : 1;
      const y = Math.cos(a) * hh * thin;
      pos.push(x, y, z); tOf.push(t);
      x01Of.push(hw > 1e-9 ? z / (plan.widthRatio * plan.length / 2) : 0);
      const k = clamp(Math.cos(a) * .5 + .5, 0, 1); // 背1腹0
      col.push(...dark.map((d, c) => d + (light[c] - d) * (1 - k)));
      uv.push(t * 3, j / segR);
    }
  }
  for (let i = 0; i < segT; i++) for (let j = 0; j < segR; j++) {
    const a = i * (segR + 1) + j, b = a + segR + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  return { pos, col, uv, idx, tOf, x01Of };
}

function finGeometryData(plan) {
  // 尾鳍扇 + 背鳍(鱼)三角扇,XY 平面;鳐只鞭尾带
  const pos = [], col = [], idx = [], tOf = [], x01Of = [];
  const addFan = (outline, shade) => {
    const base = pos.length / 3;
    const cx = outline.reduce((s, p) => s + p[0], 0) / outline.length;
    const cy = outline.reduce((s, p) => s + p[1], 0) / outline.length;
    pos.push(cx, cy, 0); col.push(shade, shade, shade);
    tOf.push(clamp(.5 - cx / plan.length, 0, 1.6)); x01Of.push(0);
    for (const [x, y] of outline) {
      pos.push(x, y, 0); col.push(shade, shade, shade);
      tOf.push(clamp(.5 - x / plan.length, 0, 1.6)); x01Of.push(0);
    }
    for (let i = 0; i < outline.length; i++)
      idx.push(base, base + 1 + i, base + 1 + (i + 1) % outline.length);
  };
  addFan(tailFinOutline(plan), .55);
  if (plan.species === 'fish') {
    const L = plan.length, hh = plan.heightRatio * L / 2;
    addFan([[.12 * L, hh * .82], [-.05 * L, hh * 1.55],
      [-.28 * L, hh * .95], [-.30 * L, hh * .55]], .45); // 背鳍
    for (const s of [-1, 1]) { // 胸鳍:侧向小扇(z 展开经 x01 标记近似)
      const base = pos.length / 3;
      const pts = [[.28 * L, -hh * .25, s * .05 * L],
        [.10 * L, -hh * .75, s * .30 * L],
        [.02 * L, -hh * .45, s * .08 * L]];
      for (const p of pts) {
        pos.push(...p); col.push(.6, .6, .6);
        tOf.push(.3); x01Of.push(s * .6);
      }
      idx.push(base, base + 1, base + 2);
    }
  }
  return { pos, col, idx, tOf, x01Of };
}

function toGeometry(THREE, data) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',
    new THREE.Float32BufferAttribute(data.pos.slice(), 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(data.col, 3));
  if (data.uv) geo.setAttribute('uv',
    new THREE.Float32BufferAttribute(data.uv, 2));
  geo.setIndex(data.idx);
  geo.userData.basePos = data.pos.slice();
  geo.userData.tOf = data.tOf;
  geo.userData.x01Of = data.x01Of;
  if (geo.computeVertexNormals) geo.computeVertexNormals();
  return geo;
}

// 摆动更新:只写 position(基形+行波/翼拍),法线重算。
export function updateFishGeometry(geo, plan, time, phase = 0) {
  const attr = geo.attributes.position;
  const base = geo.userData.basePos, tOf = geo.userData.tOf;
  const x01Of = geo.userData.x01Of;
  for (let k = 0; k < tOf.length; k++) {
    attr.array[k * 3] = base[k * 3];
    attr.array[k * 3 + 1] = base[k * 3 + 1]
      + (plan.species === 'ray'
        ? rayFlapOffset(plan, x01Of[k], time, phase) : 0);
    attr.array[k * 3 + 2] = base[k * 3 + 2]
      + swimOffset(plan, tOf[k], time, phase);
  }
  attr.needsUpdate = true;
  if (geo.computeVertexNormals) geo.computeVertexNormals();
  return geo;
}

export function fish(THREE, o = {}, mats = {}) {
  const plan = fishPlan(o);
  const g = new THREE.Group();
  let bodyM = mats.body ?? stdMat(THREE, o.color ?? 0x7fa8b8, .38);
  if (!bodyM.vertexColors && bodyM.clone) {
    bodyM = bodyM.clone(); bodyM.vertexColors = true;
  }
  const finM = mats.fin ?? stdMat(THREE, o.finColor ?? 0x5d8898, .5,
    { side: THREE.DoubleSide, vertexColors: true });
  const bodyGeo = toGeometry(THREE, fishGeometryData(plan));
  const finGeo = toGeometry(THREE, finGeometryData(plan));
  const body = mesh(THREE, bodyGeo, bodyM); body.name = 'fish-body';
  const fin = mesh(THREE, finGeo, finM); fin.name = 'fish-fin';
  g.add(body); g.add(fin);
  g.userData.plan = plan;
  g.userData.update = (time, phase = 0) => {
    updateFishGeometry(bodyGeo, plan, time, phase);
    updateFishGeometry(finGeo, plan, time, phase);
  };
  g.userData.update(0);
  return g;
}

// 群游组装:返回 {group,state,step(dt)};朝向由速度航向角近似
// (水平面 yaw + 俯仰),摆动相位逐鱼错开。
export function fishSchool(THREE, o = {}, mats = {}) {
  const state = createSchool(o);
  const group = new THREE.Group();
  const fishes = state.agents.map(() => {
    const f = fish(THREE, o, mats);
    group.add(f);
    return f;
  });
  const api = {
    group, state,
    step(dt) {
      stepSchool(state, dt);
      state.agents.forEach((ag, i) => {
        const f = fishes[i];
        f.position.set(...ag.pos);
        f.rotation.set(0, Math.atan2(-ag.vel[2], ag.vel[0]),
          Math.atan2(ag.vel[1], Math.hypot(ag.vel[0], ag.vel[2]) || 1e-9));
        f.userData.update(state.time, ag.phase);
      });
      return api;
    },
    audit() { return schoolAudit(state); },
  };
  api.step(0);
  return api;
}

// 命名规范别名(2026-12-17):新代码用 makeX,旧名保留兼容。
export { fish as makeFish, fishSchool as makeFishSchool };
