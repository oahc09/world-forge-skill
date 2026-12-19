// systems/swash-system @approx PARTIAL
// 近岸冲流+沙耦合 CPU 参考实现:交错网格浅水(面水深干湿)+泡沫输运+
// 沙湿度/凝聚滑塌/MPM床载/体积精确工具。机制提炼自 Zicore/swash
// (MIT,2026-12-18 只读研究,见 spec/swash-system.md),代码原创重写,
// 参数为文献量级+本包标定。PARTIAL:CPU 参考非 GPU 实时大网格,
// 无前锋面重建/detail细部/transit账本,真 GPU 帧时间 UNVERIFIED。
// 分工:开阔海面 systems/ocean-system,池塘解析水面 systems/water-system,
// 本件只管「波爬上沙滩」:bore/run-up/backwash/湿沙痕/侵蚀。

export const SWASH_CONST = {
  g: 9.81,            // m/s^2 measured
  dry: 0.0004,        // m 干阈值 tuned(速度存活门,h 本身连续趋零)
  manning: 0.021,     // 沙质明渠经验值 derived
  calm: 0.01,         // m^2/s 散度粘性 tuned(只杀汇聚短波)
  tanPhi: 0.675,      // 内摩擦 tan(34°) derived
  tanSat: 0.31,       // 饱和/水下休止 tan derived
  cohesion: 1000,     // Pa 湿沙表观凝聚力量级 derived(文献 0.3-2.5kPa)
  gamma: 16900,       // N/m^3 湿滩沙容重 derived
  foamLife: 5.5,      // s 泡沫衰减尺度 tuned
};

const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** 涌浪分量:解析海况(松弛带驱动源)。dirDeg 相对岸法线(+z 陆向)。 */
export function swellComponents({ hs = 0.42, period = 7.7, dirDeg = -9 } = {}) {
  // 双系统:主涌浪占 90% 能量单分量 + 年轻涌浪弱分量大角度错开波峰
  // (短波峰与 lull 同源,弱第二系统靠角度不靠能量)。
  const mk = (share, pMul, dOff, phase) => ({
    amp: hs * 0.5 * Math.sqrt(share), period: period * pMul,
    dirDeg: dirDeg + dOff, phase,
  });
  return [mk(0.90, 1.0, -5, 0), mk(0.06, 0.87, 32, 2.1), mk(0.04, 0.79, 48, 4.4)];
}

/** 解析涌浪面高+轨道速度近似(线性波,浅水 c=sqrt(g*d))。 */
export function swellAt(comps, x, z, t, depth = 2.2, sharpen = 0.18) {
  let eta = 0, u = 0, v = 0;
  const c = Math.sqrt(SWASH_CONST.g * Math.max(depth, 0.3));
  for (const w of comps) {
    const om = 2 * Math.PI / w.period, k = om / c;
    const th = w.dirDeg * Math.PI / 180, kx = k * Math.sin(th), kz = k * Math.cos(th);
    const ph = kx * x + kz * z - om * t + w.phase;
    // cnoidal 式窄峰平谷:二阶谐波(束缚波),sharpen 封顶防 rim 内提前破碎
    eta += w.amp * (Math.cos(ph) + sharpen * Math.cos(2 * ph));
    const orb = w.amp * c / Math.max(depth, 0.3) * Math.cos(ph);
    u += orb * Math.sin(th); v += orb * Math.cos(th);
  }
  return { eta, u, v };
}

/** 毛细桥强度:少量水即达峰、饱和塌陷(非单调,是湿沙立壁之源)。 */
export function bondStrength(moisture, saturated) {
  return smooth(0.03, 0.20, moisture) * (1 - smooth(0.85, 1.0, saturated));
}

/** Culmann 式临界坡 tan:壁越高越向内摩擦角回落;饱和只剩 tanSat。 */
export function criticalSlope({ wallH = 0.2, moisture = 0, saturated = 0, compaction = 0 }) {
  if (saturated > 0.7) return SWASH_CONST.tanSat;
  const bond = bondStrength(moisture, saturated);
  const compactF = compaction > 0 ? 1 - 0.7 * compaction : 1 + 1.5 * Math.min(-compaction, 1);
  const c = SWASH_CONST.cohesion * bond * compactF; // Pa
  // 临界坡增量 ~ c/(gamma*壁高):小壁可陡、大壁必塌
  const extra = c / (SWASH_CONST.gamma * Math.max(wallH, 0.04)) * 3.6;
  return Math.min(SWASH_CONST.tanPhi + extra, 6); // >~80° 视为直立
}

/** Meyer-Peter & Müller 床载 q (m^2/s),带薄层承载封顶。 */
export function bedloadQ(speed, depth) {
  if (speed < 0.05 || depth < 0.0006) return 0;
  const f = 0.00433 / Math.cbrt(Math.max(depth, 0.01)); // Manning 型摩擦
  const theta = f * speed * speed / 0.00486;            // Shields 数(d~0.3mm)
  const excess = theta - 0.06;
  if (excess <= 0) return 0;
  const q = 1.67e-4 * Math.pow(excess, 1.5);
  const cap = 0.1 * Math.min(depth, 0.12) * speed;      // 薄层带不动整格沙
  return q * cap / (q + cap);                            // 调和封顶
}

/** van Genuchten 型保留曲线:水位上高度 -> 表面湿度诊断。 */
export function retentionMoisture(heightAboveWT) {
  if (heightAboveWT <= 0) return 1;
  const a = 3.5, n = 4.5, m = 0.42;
  return Math.pow(1 + Math.pow(a * heightAboveWT, n), -m);
}

export function createSwashSim(opts = {}) {
  const nx = opts.nx ?? 160, nz = opts.nz ?? 160, dx = opts.dx ?? 0.18;
  const seaLevel = opts.seaLevel ?? 0;
  const comps = opts.swell ?? swellComponents(opts.sea ?? {});
  const rim = opts.rim ?? 4.5;              // m 松弛带宽(海侧)
  const manning = opts.manning ?? SWASH_CONST.manning;
  const N = nx * nz;
  const h = new Float32Array(N), u = new Float32Array(N), v = new Float32Array(N);
  const bed = new Float32Array(N), bed0 = new Float32Array(N);
  const moist = new Float32Array(N), compact = new Float32Array(N);
  const foam = new Float32Array(N), foamNew = new Float32Array(N);
  const rise = new Float32Array(N);         // dh/dt 诊断(泡沫源)
  // 默认滩剖面:海在 z<0 侧(行 j 小),陆向 +z;棚深约 2.2m,滩坡 ~1:12
  const bedFn = opts.bedFn ?? ((x, z) => {
    const zz = z - nz * dx * 0.42;
    return -2.2 + 2.9 * smooth(-14, 10, zz) + 0.05 * Math.sin(x * 0.35 + zz * 0.2);
  });
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const id = j * nx + i, x = i * dx, z = j * dx;
    bed[id] = bed0[id] = bedFn(x, z);
    h[id] = Math.max(seaLevel - bed[id], 0);
    moist[id] = retentionMoisture(bed[id] - (seaLevel + 0.15));
  }
  let time = 0, gain = opts.gain ?? 1;
  const surf = id => bed[id] + h[id];

  // 面水深:门槛=sill(两侧床高者),上游由速度符号/高水面定。
  // 干湿全由此涌现:干格床高于邻水面 => 面水深 0 => 水过不去。
  function faceDepth(idA, idB, vel) {
    const sill = Math.max(bed[idA], bed[idB]);
    const up = vel > 0 ? surf(idA) : vel < 0 ? surf(idB)
      : Math.max(surf(idA), surf(idB));
    return Math.max(up - sill, 0);
  }

  function momentum(dt) {
    const gdt = SWASH_CONST.g * dt / dx;
    const uNew = new Float32Array(u), vNew = new Float32Array(v);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const id = j * nx + i;
      // u 面:cell i 右面(i 与 i+1 之间)
      if (i < nx - 1) {
        const hf = faceDepth(id, id + 1, u[id]);
        if (hf <= SWASH_CONST.dry) uNew[id] = 0;
        else {
          let a = u[id] - gdt * (surf(id + 1) - surf(id));
          // 通量加权迎风平流(简化 Stelling 式):迎风差分
          const dudx = u[id] > 0
            ? (u[id] - (i > 0 ? u[id - 1] : u[id])) / dx
            : ((i + 2 < nx ? u[id + 1] : u[id]) - u[id]) / dx;
          const vbar = 0.25 * (v[id] + v[id + 1] + (j > 0 ? v[id - nx] + v[id - nx + 1] : 0));
          const dudz = vbar > 0
            ? (u[id] - (j > 0 ? u[id - nx] : u[id])) / dx
            : ((j + 1 < nz ? u[id + nx] : u[id]) - u[id]) / dx;
          a -= dt * (u[id] * dudx + vbar * dudz);
          // calm 散度粘性:只作用汇聚差
          const div = (u[id] - (i > 0 ? u[id - 1] : 0)) / dx;
          const divN = i + 1 < nx ? (u[id + 1] - u[id]) / dx : div;
          const calmCap = 0.07 * dx * dx / dt;
          a += clamp(SWASH_CONST.calm, 0, calmCap) * dt * (divN - div) / dx
            * smooth(0.015, 0.12, hf);
          // Manning 半隐式摩擦+薄膜层流阻力
          const spd = Math.hypot(a, vbar);
          const drag = SWASH_CONST.g * manning * manning * spd / Math.pow(Math.max(hf, 0.002), 4 / 3)
            + 3e-6 / (hf * hf);
          a /= 1 + dt * drag;
          const cap = Math.min(0.45 * dx / dt, 3.2 * Math.sqrt(SWASH_CONST.g * (hf + 0.02)));
          uNew[id] = clamp(a, -cap, cap);
        }
      } else uNew[id] = 0;
      // v 面:cell j 上面(j 与 j+1 之间,陆向)
      if (j < nz - 1) {
        const hf = faceDepth(id, id + nx, v[id]);
        if (hf <= SWASH_CONST.dry) vNew[id] = 0;
        else {
          let a = v[id] - gdt * (surf(id + nx) - surf(id));
          const dvdz = v[id] > 0
            ? (v[id] - (j > 0 ? v[id - nx] : v[id])) / dx
            : ((j + 2 < nz ? v[id + nx] : v[id]) - v[id]) / dx;
          const ubar = 0.25 * (u[id] + u[id + nx] + (i > 0 ? u[id - 1] + u[id + nx - 1] : 0));
          const dvdx = ubar > 0
            ? (v[id] - (i > 0 ? u[id - 1] * 0 + v[id - 1] : v[id])) / dx
            : ((i + 1 < nx ? v[id + 1] : v[id]) - v[id]) / dx;
          a -= dt * (ubar * dvdx + v[id] * dvdz);
          const div = (v[id] - (j > 0 ? v[id - nx] : 0)) / dx;
          const divN = j + 1 < nz ? (v[id + nx] - v[id]) / dx : div;
          const calmCap = 0.07 * dx * dx / dt;
          a += clamp(SWASH_CONST.calm, 0, calmCap) * dt * (divN - div) / dx
            * smooth(0.015, 0.12, hf);
          const spd = Math.hypot(ubar, a);
          const drag = SWASH_CONST.g * manning * manning * spd / Math.pow(Math.max(hf, 0.002), 4 / 3)
            + 3e-6 / (hf * hf);
          a /= 1 + dt * drag;
          const cap = Math.min(0.45 * dx / dt, 3.2 * Math.sqrt(SWASH_CONST.g * (hf + 0.02)));
          vNew[id] = clamp(a, -cap, cap);
        }
      } else vNew[id] = 0;
    }
    u.set(uNew); v.set(vNew);
  }

  function continuity(dt, tEnd) {
    const k = dt / dx;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const id = j * nx + i;
      const qR = i < nx - 1 ? faceDepth(id, id + 1, u[id]) * u[id] : 0;
      const qL = i > 0 ? faceDepth(id - 1, id, u[id - 1]) * u[id - 1] : 0;
      const qT = j < nz - 1 ? faceDepth(id, id + nx, v[id]) * v[id] : 0;
      const qB = j > 0 ? faceDepth(id - nx, id, v[id - nx]) * v[id - nx] : 0;
      const dh = -k * (qR - qL + qT - qB);
      rise[id] = dh / dt;
      h[id] = Math.max(h[id] + dh, 0);
    }
    // 松弛带:海侧 rim 内向解析海况松弛(造波+消波一体)
    if (gain > 0) {
      const rimCells = Math.max(1, Math.round(rim / dx));
      for (let j = 0; j < rimCells; j++) {
        const q = 1 - j / rimCells;                 // 边缘 1 -> 内侧 0
        const rate = 14 * q * q;                    // 1/s
        const w = 1 - Math.exp(-rate * dt);
        for (let i = 0; i < nx; i++) {
          const id = j * nx + i;
          if (seaLevel - bed[id] < 0.1) continue;   // 只在真海区,防沙上铺水
          const s = swellAt(comps, i * dx, j * dx, tEnd, Math.max(seaLevel - bed[id], 0.3));
          const hT = Math.max(seaLevel + gain * s.eta - bed[id], 0);
          h[id] += (hT - h[id]) * w;
          u[id] += (gain * s.u - u[id]) * w;
          v[id] += (gain * s.v - v[id]) * w;
        }
      }
    }
  }

  function foamStep(dt) {
    const decay = Math.exp(-dt / SWASH_CONST.foamLife);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const id = j * nx + i;
      // 半拉格朗日回溯(格心速度)
      const uc = 0.5 * (u[id] + (i > 0 ? u[id - 1] : 0));
      const vc = 0.5 * (v[id] + (j > 0 ? v[id - nx] : 0));
      const bx = clamp(i - uc * dt / dx, 0, nx - 1.001);
      const bz = clamp(j - vc * dt / dx, 0, nz - 1.001);
      const i0 = Math.floor(bx), j0 = Math.floor(bz), fx = bx - i0, fz = bz - j0;
      const s00 = foam[j0 * nx + i0], s10 = foam[j0 * nx + i0 + 1];
      const s01 = foam[(j0 + 1) * nx + i0], s11 = foam[(j0 + 1) * nx + i0 + 1];
      let f = ((s00 * (1 - fx) + s10 * fx) * (1 - fz)
        + (s01 * (1 - fx) + s11 * fx) * fz) * decay;
      // 源:破碎诊断(上升率×坡度)+舌尖(邻干格+上升+流速)
      if (h[id] > 0.005) {
        const slope = Math.abs(surf(Math.min(id + nx, N - 1)) - surf(id)) / dx;
        const brk = smooth(0.10, 0.36, rise[id]) * smooth(0.10, 0.34, slope);
        const tip = (j + 1 < nz && h[id + nx] <= SWASH_CONST.dry)
          ? smooth(0.02, 0.2, rise[id]) * smooth(0.25, 0.9, Math.hypot(uc, vc)) : 0;
        f += dt * (0.9 * brk + 0.7 * tip);
      }
      foamNew[id] = clamp(f, 0, 2);
    }
    foam.set(foamNew);
  }

  function sandStep(dt) {
    const wt = seaLevel + 0.15; // 地下水位(海平面+波浪泵升,静态近似)
    // 湿度:覆盖饱和快、干燥慢、保留曲线诊断兜底
    for (let id = 0; id < N; id++) {
      if (h[id] > 0.002) moist[id] += (1 - moist[id]) * (1 - Math.exp(-dt * 9));
      else {
        const target = retentionMoisture(bed[id] - wt);
        const rate = target > moist[id] ? 1.4 : 0.0042 * 12; // 回湿快/干燥延时摄影
        moist[id] += (target - moist[id]) * (1 - Math.exp(-dt * rate));
      }
      // 渗流交换:水位高于水面涌出,低于吸入(冲流退水加速)
      if (h[id] > 0.001 && bed[id] > wt) {
        const infil = (moist[id] > 0.6 ? 0.0011 : 0.0026) * dt;
        h[id] = Math.max(h[id] - infil, 0);
      }
    }
    // 滑塌:成对通量(守恒),临界坡随壁高/湿度/压实
    for (let iter = 0; iter < 3; iter++) {
      const dBed = new Float32Array(N);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const id = j * nx + i;
        for (const [di, dj] of [[1, 0], [0, 1]]) {
          const i2 = i + di, j2 = j + dj;
          if (i2 >= nx || j2 >= nz) continue;
          const id2 = j2 * nx + i2;
          const dh = bed[id] - bed[id2];
          if (Math.abs(dh) < 1e-6) continue;
          const hi = dh > 0 ? id : id2, lo = dh > 0 ? id2 : id;
          const wallH = Math.abs(dh);
          const sat = bed[hi] < wt ? 1 : 0;
          const crit = criticalSlope({
            wallH, moisture: moist[hi], saturated: sat, compaction: compact[hi],
          });
          const excess = wallH - crit * dx;
          if (excess <= 0) continue;
          const rate = sat ? 0.016 : moist[hi] > 0.5 ? 0.07 : 0.20;
          const move = Math.min(excess * 0.5 * rate * Math.min(dt * 60, 1.2), excess * 0.5);
          dBed[hi] -= move; dBed[lo] += move;
        }
      }
      for (let id = 0; id < N; id++) bed[id] += dBed[id];
    }
    // MPM 床载 Exner:q 散度改高程 + 自愈(故意非守恒,防滩被挖穿)
    const dBed = new Float32Array(N);
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const id = j * nx + i;
      if (h[id] < 0.01 || h[id] > 1.15) continue;
      const uc = 0.5 * (u[id] + u[id - 1]), vc = 0.5 * (v[id] + v[id - nx]);
      const spd = Math.hypot(uc, vc);
      const q = bedloadQ(spd, h[id]);
      if (q <= 0) continue;
      const qx = q * uc / spd, qz = q * vc / spd;
      const take = Math.min(q * dt / dx, 0.004);
      dBed[id] -= take;
      const di = qx > 0 ? 1 : -1, dj = qz > 0 ? 1 : -1;
      dBed[id + di] += take * Math.abs(qx) / (Math.abs(qx) + Math.abs(qz) + 1e-9);
      dBed[id + dj * nx] += take * Math.abs(qz) / (Math.abs(qx) + Math.abs(qz) + 1e-9);
    }
    for (let id = 0; id < N; id++) {
      bed[id] += dBed[id];
      if (h[id] > 0.02) bed[id] += (bed0[id] - bed[id]) * dt / 900; // 自愈 tau 900s
    }
  }

  function step(frameDt) {
    // CFL:重力波 0.62dx/(sqrt(g*hmax)+1.6),封顶慢动作不爆炸
    let hmax = 0.3;
    for (let id = 0; id < N; id += 7) if (h[id] > hmax) hmax = h[id];
    const dtMax = 0.62 * dx / (Math.sqrt(SWASH_CONST.g * hmax) + 1.6);
    const steps = Math.min(20, Math.max(1, Math.ceil(frameDt / dtMax)));
    const dt = Math.min(frameDt / steps, dtMax);
    for (let s = 0; s < steps; s++) {
      momentum(dt);                    // 前向-后向:先动量
      continuity(dt, time + dt * (s + 1)); // 再连续(用新速度)
    }
    foamStep(dt * steps);
    sandStep(dt * steps);
    time += dt * steps;
    return { dt, steps, simDt: dt * steps };
  }

  /** 体积精确工具:dig 挖碗 / pour 倒堆 / press 压平。返回实际体积 m^3。 */
  function tool(kind, cx, cz, radius, volume) {
    const rCells = Math.ceil(radius / dx);
    const ci = Math.round(cx / dx), cj = Math.round(cz / dx);
    const cells = [];
    for (let j = cj - rCells; j <= cj + rCells; j++)
      for (let i = ci - rCells; i <= ci + rCells; i++) {
        if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
        const d = Math.hypot(i - ci, j - cj) * dx / radius;
        if (d < 1) cells.push([j * nx + i, d]);
      }
    if (!cells.length || volume <= 0) return 0;
    // 形函数:dig 碗(底宽 0.55r)/pour 休止角堆/press 平顶;二分求幅值保体积
    const shape = d => kind === 'dig' ? Math.max(1 - Math.pow(Math.max(d - 0.3, 0) / 0.7, 2), 0)
      : kind === 'pour' ? Math.max(1 - d, 0) : Math.max(1 - d * d, 0);
    let lo = 0, hi = 2;
    for (let it = 0; it < 40; it++) {
      const mid = (lo + hi) / 2;
      let vol = 0;
      for (const [, d] of cells) vol += shape(d) * mid * dx * dx;
      if (vol < volume) lo = mid; else hi = mid;
    }
    const amp = (lo + hi) / 2;
    let actual = 0;
    for (const [id, d] of cells) {
      const delta = shape(d) * amp;
      bed[id] += kind === 'dig' ? -delta : delta;
      actual += delta * dx * dx;
      if (kind === 'pour') compact[id] = Math.max(compact[id], 0.8);
      if (kind === 'press') compact[id] = Math.min(compact[id], -0.4);
      if (kind === 'dig') moist[id] = Math.max(moist[id], 0.55); // 切面露湿
    }
    return actual;
  }

  function stats() {
    let vol = 0, wet = 0, foamCells = 0, maxRunupZ = 0, hmax = 0;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const id = j * nx + i;
      vol += h[id] * dx * dx;
      if (h[id] > SWASH_CONST.dry) { wet++; if (j * dx > maxRunupZ) maxRunupZ = j * dx; }
      if (foam[id] > 0.25) foamCells++;
      if (h[id] > hmax) hmax = h[id];
    }
    return { time, volume: vol, wetFrac: wet / N, foamFrac: foamCells / N, maxRunupZ, hmax };
  }

  return {
    nx, nz, dx, seaLevel, h, u, v, bed, bed0, moist, compact, foam,
    step, tool, stats, faceDepth,
    setGain(g) { gain = g; },
    get time() { return time; },
  };
}

/** Three.js 参考渲染:沙面(干湿色)+水面(深度色+泡沫白),顶点色。 */
export function makeSwashBeach(THREE, sim, opts = {}) {
  const { nx, nz, dx } = sim;
  const mkMesh = (mat) => {
    const geo = new THREE.PlaneGeometry((nx - 1) * dx, (nz - 1) * dx, nx - 1, nz - 1);
    geo.rotateX(-Math.PI / 2);
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nx * nz * 3), 3));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    return mesh;
  };
  const sand = mkMesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
  const water = mkMesh(new THREE.MeshStandardMaterial({
    vertexColors: true, transparent: true, opacity: 0.82, roughness: 0.15, metalness: 0,
  }));
  const dry = opts.dryColor ?? [0.76, 0.66, 0.47], wet = opts.wetColor ?? [0.42, 0.34, 0.23];
  const shallow = opts.shallowColor ?? [0.35, 0.62, 0.60], deep = opts.deepColor ?? [0.05, 0.28, 0.38];
  function update() {
    const sp = sand.geometry.attributes.position, sc = sand.geometry.attributes.color;
    const wp = water.geometry.attributes.position, wc = water.geometry.attributes.color;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const id = j * nx + i;
      // PlaneGeometry rotateX(-90deg):行0 y 最大 -> z 最小,与 sim 行 j 同序
      const vid = j * nx + i;
      sp.setY(vid, sim.bed[id]);
      const m = clamp(sim.moist[id], 0, 1);
      sc.setXYZ(vid, dry[0] + (wet[0] - dry[0]) * m,
        dry[1] + (wet[1] - dry[1]) * m, dry[2] + (wet[2] - dry[2]) * m);
      const hh = sim.h[id];
      wp.setY(vid, hh > SWASH_CONST.dry ? sim.bed[id] + hh : sim.bed[id] - 0.05);
      const t = clamp(hh / 1.2, 0, 1), f = clamp(sim.foam[id], 0, 1);
      wc.setXYZ(vid,
        (shallow[0] + (deep[0] - shallow[0]) * t) * (1 - f) + 0.96 * f,
        (shallow[1] + (deep[1] - shallow[1]) * t) * (1 - f) + 0.97 * f,
        (shallow[2] + (deep[2] - shallow[2]) * t) * (1 - f) + 0.97 * f);
    }
    sp.needsUpdate = sc.needsUpdate = wp.needsUpdate = wc.needsUpdate = true;
    sand.geometry.computeVertexNormals();
    water.geometry.computeVertexNormals();
  }
  update();
  return { sand, water, update };
}
