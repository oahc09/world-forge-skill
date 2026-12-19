// systems/swash-detail @approx PARTIAL
// Swash 沙/前锋细部层:前锋面重建(滚筒)/detail 毫米细部+bank 双记账/
// transit 在途沙账本/石周冲刷/rills 冲沟线模型。纯函数与小类,零依赖,
// 可被 swash-system 主 sim 调用(本件不改主 sim,整合见 validation 报告)。
// 机制问题清单源自 spec/swash-system.md §7/§8 的 PARTIAL 项;实现原创,
// 常数标 measured/derived/tuned/artistic,经验式只取量级不冒充物理定律。
// 统一约定:dose=0 恒等回原状(bypass);凡改床面者返回体积账
// (eroded/deposited/exported),不静默吞沙。真 GPU 帧时间 UNVERIFIED。

export const DETAIL_CONST = {
  g: 9.81,              // m/s^2 measured
  rho: 1025,            // kg/m^3 海水 measured
  rhoS: 2650,           // kg/m^3 石英沙 measured
  d50: 0.0003,          // m 中值粒径 derived(滩沙 0.2-0.4mm)
  thetaC: 0.06,         // Shields 临界 derived(与主 sim 同口径)
  manning: 0.021,       // derived(与主 sim 同口径)
  rollerK: 6,           // 滚筒长/涌高 derived(文献量级 4-8,取中)
  parcelSpeed: 0.35,    // m/s 床载颗粒步进速度 derived(盐跃步长×频率量级)
  scourCapD: 1.25,      // 平衡冲刷深/石径上限 derived(圆柱冲刷量级 ~1.3D)
};

const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// =====================================================================
// 1) 前锋面重建 / 滚筒 roller-bore front reconstruction
// 原理:浅水求解器靠格式耗散把 bore 捕获成 1-2 格跳跃(spec §1.1),
// 直接渲染是楼梯崖、无滚筒曝气。重建层不回馈求解器(能量账不闭合,
// 画面账闭合,同 spec §2 声明),只把跳跃展开成长度 Lr~6*Hb 的
// S 形水面+趾部曝气带。关键约束是体积守恒:趾位由二分求解使窗口内
// 重建体积=原体积,否则水线位置/爬高会被渲染层偷改。
// 失败模式:弱 bore(Fr<~1.1)是 undular 波列无滚筒,硬套滚筒会
// 造出假白浪——用 Fr 门控强度;干滩舌尖(hAhead~0)RH 奇异,单独
// 走舌尖平滑分支,不冒充 bore。
// =====================================================================

/** Rankine-Hugoniot bore 速度:静水深 hAhead,后方水深 hBehind。
 *  c = sqrt(g*hBehind*(hBehind+hAhead)/(2*hAhead))。hAhead->0 奇异,
 *  调用方须先判舌尖。返回 {c, fr}(fr 相对前方浅水波速)。 */
export function boreSpeed(hAhead, hBehind, uAhead = 0) {
  const ha = Math.max(hAhead, 1e-4), hb = Math.max(hBehind, ha);
  const c = uAhead + Math.sqrt(DETAIL_CONST.g * hb * (hb + ha) / (2 * ha));
  return { c, fr: (c - uAhead) / Math.sqrt(DETAIL_CONST.g * ha) };
}

/** 滚筒强度门:Fr<1.08 undular 无滚筒,Fr>1.35 充分发展。tuned 门宽。 */
export function rollerStrength(fr) { return smooth(1.08, 1.35, fr); }

/** 滚筒长 Lr(m):~6*涌高,下限 2 格(否则重建无意义),上限防吞整滩。 */
export function rollerLength(boreH, dx) {
  return clamp(DETAIL_CONST.rollerK * boreH, 2 * dx, 4.0);
}

// S 形剖面:t=(xToe-x)/Lr,后方 t>>0 ->1,前方 ->0。smoothstep 截断
// 使窗口外严格恒等(不污染远场)。
function boreProfileT(t) { return smooth(-0.55, 0.75, t); }

/**
 * 1D 前锋重建。h 沿 +x(陆向)排列,bore 后方在小 x 侧。
 * 返回 {renderH, aeration, fronts:[{index,hAhead,hBehind,fr,strength,
 *   rollerLen,toeX,volErr,tongue}]}。dose=0 时 renderH 与 h 逐元相等、
 * aeration 全零。体积:每窗口内重建积分与原积分差 volErr(m^2,1D)。
 */
export function reconstructBore1D(h, dx, opts = {}) {
  const dose = opts.dose ?? 1;
  const n = h.length;
  const renderH = Float32Array.from(h);
  const aeration = new Float32Array(n);
  const fronts = [];
  if (dose <= 0 || n < 6) return { renderH, aeration, fronts };
  const minJump = opts.minJump ?? 0.035;
  // 检出:相邻跳跃为局部极大且超阈;间距小于滚筒长者只留最强
  const cand = [];
  for (let i = 1; i < n - 1; i++) {
    const jump = h[i] - h[i + 1];
    if (jump < minJump) continue;
    if (jump < (h[i - 1] - h[i]) || jump < (h[i + 1] - h[i + 2 < n ? i + 2 : i + 1])) continue;
    cand.push({ i, jump });
  }
  cand.sort((a, b) => b.jump - a.jump);
  const taken = [];
  for (const c of cand) {
    const hBehind = Math.max(h[c.i], h[Math.max(c.i - 1, 0)]);
    const hAhead = Math.max(h[Math.min(c.i + 2, n - 1)], 0);
    const boreH = hBehind - hAhead;
    if (boreH < minJump) continue;
    const Lr = rollerLength(boreH, dx);
    if (taken.some(t => Math.abs(t - c.i) * dx < Lr)) continue;
    taken.push(c.i);
    const tongue = hAhead < 0.03;
    const { fr } = boreSpeed(Math.max(hAhead, 0.02), hBehind);
    const strength = tongue ? 0.55 : rollerStrength(fr); // 舌尖泡沫弱于滚筒
    if (strength <= 0.01) continue;
    // 窗口:趾部初估在跳跃面 x=(i+1)*dx,窗口后方 1.1Lr/前方 0.7Lr
    const xFace = (c.i + 1) * dx;
    const i0 = Math.max(0, Math.floor((xFace - 1.1 * Lr) / dx));
    const i1 = Math.min(n - 1, Math.ceil((xFace + 0.7 * Lr) / dx));
    const hB = h[i0], hA = h[i1];
    let volOrig = 0;
    for (let k = i0; k <= i1; k++) volOrig += h[k] * dx;
    const profileVol = toeX => {
      let v = 0;
      for (let k = i0; k <= i1; k++)
        v += (hA + (hB - hA) * boreProfileT((toeX - (k + 0.5) * dx) / Lr)) * dx;
      return v;
    };
    // 趾位二分保体积:toe 右移体积单调增
    let lo = xFace - 1.2 * Lr, hi = xFace + 1.2 * Lr;
    for (let it = 0; it < 48; it++) {
      const mid = (lo + hi) / 2;
      if (profileVol(mid) < volOrig) lo = mid; else hi = mid;
    }
    const toeX = (lo + hi) / 2;
    const volErr = profileVol(toeX) - volOrig;
    const effDose = dose * strength;
    for (let k = i0; k <= i1; k++) {
      const x = (k + 0.5) * dx;
      const rec = hA + (hB - hA) * boreProfileT((toeX - x) / Lr);
      renderH[k] = lerp(h[k], Math.max(rec, 0), effDose);
      // 曝气:趾部峰值,后方指数衰减(滚筒尾),前方小量飞溅
      const d = (x - toeX) / Lr;
      const a = d <= 0 ? Math.exp(d / 0.45) : 0.35 * Math.exp(-d / 0.18);
      aeration[k] = Math.max(aeration[k], effDose * a);
    }
    fronts.push({
      index: c.i, hAhead, hBehind, boreH, fr, strength,
      rollerLen: Lr, toeX, volErr, tongue,
    });
  }
  fronts.sort((a, b) => a.index - b.index);
  return { renderH, aeration, fronts };
}

/** 2D 场重建:逐列沿 +z(陆向,行 j 增大)做 1D。输入主 sim 的
 *  h 数组(nx*nz)。返回 {renderH, aeration, fronts}(fronts 带列 i)。 */
export function reconstructBoreField(h, nx, nz, dx, opts = {}) {
  const renderH = Float32Array.from(h);
  const aeration = new Float32Array(nx * nz);
  const fronts = [];
  if ((opts.dose ?? 1) <= 0) return { renderH, aeration, fronts };
  const col = new Float32Array(nz);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) col[j] = h[j * nx + i];
    const r = reconstructBore1D(col, dx, opts);
    for (let j = 0; j < nz; j++) {
      renderH[j * nx + i] = r.renderH[j];
      aeration[j * nx + i] = r.aeration[j];
    }
    for (const f of r.fronts) fronts.push({ i, ...f });
  }
  return { renderH, aeration, fronts };
}

// =====================================================================
// 2) detail 毫米细部 + bank 双记账
// 原理:主网格 dx~0.18m 装不下波纹(波长 5-15cm/高 0.5-2cm)、脚印、
// 工具齿痕。细部层以 sub×sub 子格存相对主床面的 delta。双记账坑
// (spec §7):渲染用 bed+detail、侵蚀/工具改 bed,若 detail 的均值
// 已含在 bed 里又在 detail 里记一遍,体积翻倍、侵蚀先啃哪层无定义。
// 本件纪律:bank[cell] 恒等于该格 detail 子格体积和(hidden 份额,
// m^3);总账 = 主床体积 + bank 和;foldMean 把均值转入主床并清零
// bank(渲染不变、总账不变);侵蚀先吃正 detail 再吃主床。
// 失败模式:波长 <2 子格 Nyquist 混叠成假条纹——直接拒绝;细部坡
// 超休止角物理上立不住——幅值按波长封顶。
// =====================================================================

export function createDetailBank(opts = {}) {
  const nx = opts.nx ?? 64, nz = opts.nz ?? 64, dx = opts.dx ?? 0.18;
  const sub = opts.sub ?? 4;
  const maxDetail = opts.maxDetail ?? 0.06;      // m 细部幅值帽 tuned
  const sx = nx * sub, sz = nz * sub, subDx = dx / sub;
  const subArea = subDx * subDx, cellArea = dx * dx;
  const detail = new Float32Array(sx * sz);
  const bank = new Float64Array(nx * nz);        // hidden 体积 m^3/主格

  const cellOfSub = (si, sj) => Math.floor(sj / sub) * nx + Math.floor(si / sub);
  function recomputeBankCell(cell) {
    const ci = cell % nx, cj = Math.floor(cell / nx);
    let v = 0;
    for (let sj = cj * sub; sj < (cj + 1) * sub; sj++)
      for (let si = ci * sub; si < (ci + 1) * sub; si++)
        v += detail[sj * sx + si] * subArea;
    bank[cell] = v;
    return v;
  }
  // 通用 stamp:fn(x,z,r01)->目标增量(m);实际增量(经幅值帽)入 bank
  function stamp(cx, cz, radius, fn, dose = 1) {
    if (dose <= 0 || radius <= 0) return 0;
    let addedVol = 0;
    const si0 = Math.max(0, Math.floor((cx - radius) / subDx));
    const si1 = Math.min(sx - 1, Math.ceil((cx + radius) / subDx));
    const sj0 = Math.max(0, Math.floor((cz - radius) / subDx));
    const sj1 = Math.min(sz - 1, Math.ceil((cz + radius) / subDx));
    const touched = new Set();
    for (let sj = sj0; sj <= sj1; sj++) for (let si = si0; si <= si1; si++) {
      const x = (si + 0.5) * subDx, z = (sj + 0.5) * subDx;
      const r = Math.hypot(x - cx, z - cz) / radius;
      if (r >= 1) continue;
      const id = sj * sx + si;
      const want = fn(x, z, r) * dose;
      const next = clamp(detail[id] + want, -maxDetail, maxDetail);
      const actual = next - detail[id];
      if (actual === 0) continue;
      detail[id] = next;
      addedVol += actual * subArea;
      touched.add(cellOfSub(si, sj));
    }
    for (const cell of touched) recomputeBankCell(cell);
    return addedVol;
  }

  /** 波纹 stamp:正弦脊,包络衰减。波长 <2.2 子格拒绝(混叠);
   *  幅值帽 amp<= wavelength*tanPhi/(2pi)*1.4(脊坡不超休止量级)。 */
  function stampRipple(cx, cz, radius, { wavelength = 0.09, amp = 0.008,
    dirDeg = 0, phase = 0, dose = 1 } = {}) {
    if (wavelength < 2.2 * subDx) return { addedVol: 0, rejected: 'nyquist' };
    const ampCap = wavelength * 0.675 / (2 * Math.PI) * 1.4;
    const a = Math.min(amp, ampCap);
    const th = dirDeg * Math.PI / 180, kx = Math.sin(th), kz = Math.cos(th);
    const k = 2 * Math.PI / wavelength;
    const addedVol = stamp(cx, cz, radius, (x, z, r) =>
      a * Math.sin(k * (kx * (x - cx) + kz * (z - cz)) + phase)
      * (1 - r * r) * (1 - r * r), dose);
    return { addedVol, ampUsed: a, ampCapped: a < amp };
  }

  /** 脚印/压痕:凹坑+隆起 rim,近零净体积(沙被挤开非消失)。 */
  function stampPrint(cx, cz, radius, { depth = 0.02, dose = 1 } = {}) {
    return stamp(cx, cz, radius, (x, z, r) => {
      const pit = -depth * Math.exp(-((r / 0.45) ** 2));
      const rim = depth * 0.42 * Math.exp(-(((r - 0.78) / 0.16) ** 2));
      return pit + rim;
    }, dose);
  }

  /** 按体积往细部层放沙(高斯权重),返回实际入账体积。 */
  function addVolumeAt(cx, cz, volume, radius, dose = 1) {
    if (dose <= 0 || volume === 0) return 0;
    // 先算权重和,再以深度增量 stamp;幅值帽截断部分如实少记
    let wSum = 0;
    const probe = (x, z, r) => { const w = Math.exp(-((r / 0.55) ** 2)); wSum += w; return 0; };
    stamp(cx, cz, radius, probe, 1); // dose=1 只为遍历,增量 0
    if (wSum <= 0) return 0;
    const depthPerW = volume * dose / (wSum * subArea);
    return stamp(cx, cz, radius,
      (x, z, r) => depthPerW * Math.exp(-((r / 0.55) ** 2)), 1);
  }

  /** 总账审计:bank 与 detail 实测和的漂移应 ~0(float32 量级)。 */
  function audit(mainBed) {
    let mainVol = 0, bankVol = 0, detailVol = 0;
    for (let id = 0; id < nx * nz; id++) { mainVol += mainBed[id] * cellArea; bankVol += bank[id]; }
    for (let id = 0; id < sx * sz; id++) detailVol += detail[id] * subArea;
    return {
      mainVol, hiddenVol: bankVol, totalVol: mainVol + bankVol,
      bankDrift: bankVol - detailVol,
    };
  }

  /** 把每格 detail 均值转入主床(detail 变零均值,bank->~0)。
   *  渲染面 bed+detail 逐子格不变,总账不变——双记账的正规消解。 */
  function foldMeanIntoMain(mainBed) {
    let moved = 0;
    for (let cell = 0; cell < nx * nz; cell++) {
      const mean = bank[cell] / cellArea;
      if (mean === 0) continue;
      mainBed[cell] += mean;
      moved += bank[cell];
      const ci = cell % nx, cj = Math.floor(cell / nx);
      for (let sj = cj * sub; sj < (cj + 1) * sub; sj++)
        for (let si = ci * sub; si < (ci + 1) * sub; si++)
          detail[sj * sx + si] -= mean;
      recomputeBankCell(cell);
    }
    return moved;
  }

  /** 侵蚀:removalDepth[cell] 为请求移除深度(m,>=0)。先吃正 detail
   *  (hidden 份额),余量吃主床。返回实际两路体积。dose=0 不动。 */
  function erode(mainBed, removalDepth, dose = 1) {
    let hiddenRemoved = 0, mainRemoved = 0;
    if (dose <= 0) return { hiddenRemoved, mainRemoved };
    for (let cell = 0; cell < nx * nz; cell++) {
      const want = (removalDepth[cell] || 0) * dose * cellArea;
      if (want <= 0) continue;
      const ci = cell % nx, cj = Math.floor(cell / nx);
      let posVol = 0;
      for (let sj = cj * sub; sj < (cj + 1) * sub; sj++)
        for (let si = ci * sub; si < (ci + 1) * sub; si++) {
          const d = detail[sj * sx + si];
          if (d > 0) posVol += d * subArea;
        }
      const takeHidden = Math.min(want, posVol);
      if (takeHidden > 0 && posVol > 0) {
        const keep = 1 - takeHidden / posVol;
        for (let sj = cj * sub; sj < (cj + 1) * sub; sj++)
          for (let si = ci * sub; si < (ci + 1) * sub; si++) {
            const id = sj * sx + si;
            if (detail[id] > 0) detail[id] *= keep;
          }
        hiddenRemoved += takeHidden;
        recomputeBankCell(cell);
      }
      const rest = want - takeHidden;
      if (rest > 0) { mainBed[cell] -= rest / cellArea; mainRemoved += rest; }
    }
    return { hiddenRemoved, mainRemoved };
  }

  /** 渲染床面(子格分辨率):mainBed 上采样 + detail。 */
  function renderBed(mainBed, out) {
    const o = out ?? new Float32Array(sx * sz);
    for (let sj = 0; sj < sz; sj++) for (let si = 0; si < sx; si++) {
      const cell = Math.floor(sj / sub) * nx + Math.floor(si / sub);
      o[sj * sx + si] = mainBed[cell] + detail[sj * sx + si];
    }
    return o;
  }

  return {
    nx, nz, dx, sub, subDx, sx, sz, detail, bank,
    stamp, stampRipple, stampPrint, addVolumeAt,
    audit, foldMeanIntoMain, erode, renderBed,
  };
}

// =====================================================================
// 3) transit 在途沙账本
// 原理:工具/石块排开的沙若靠床面扩散(滑塌松弛+平整扩散)搬运,
// 扩散是无向的:峰值原地摊平、质心不动,到不了指定低处;且显式
// 扩散 dt 受 dx^2/(2D) 钳制。账本把排沙变成有向包裹:出发即从床面
// 扣除入账,沿最短路(代价=距离×上坡惩罚,障碍格禁行)以床载步进
// 速度有限速移动,到达才入床。总账 bed+inTransit 恒定,每包裹可
// 审计。失败模式:单包裹过大=定点账本回绕同类坑(spec §7)——
// 按 maxParcel 切分;目标不可达时拒绝出发而非半路消失。
// 诚实边界:账本不保证比扩散"快",保证的是方向性、到达时刻确定、
// 守恒可审计;速度参数是床载量级,不是传送。
// =====================================================================

/** 扩散特征时间 L^2/(2D)(s),与账本到达时间对照用。 */
export function diffusionTimescale(L, D) { return L * L / (2 * Math.max(D, 1e-9)); }

/** Dijkstra 最短路。costBed 给高程算上坡惩罚;blocked 为 Uint8Array
 *  或 null。返回 {path:[cellId...], dist(m), cost} 或 null 不可达。 */
export function planTransitPath(nx, nz, dx, from, to, { bed = null,
  blocked = null, uphillK = 6 } = {}) {
  const N = nx * nz;
  const dist = new Float64Array(N).fill(Infinity);
  const cost = new Float64Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const done = new Uint8Array(N);
  // 二叉堆(按 cost)
  const heap = [];
  const push = (c, id) => {
    heap.push([c, id]);
    let i = heap.length - 1;
    while (i > 0) { const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last; let i = 0;
      for (;;) { let m = i; const l = 2 * i + 1, r = l + 1;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; }
    }
    return top;
  };
  if (blocked && (blocked[from] || blocked[to])) return null;
  dist[from] = 0; cost[from] = 0; push(0, from);
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (heap.length) {
    const [c, id] = pop();
    if (done[id]) continue;
    done[id] = 1;
    if (id === to) break;
    const ci = id % nx, cj = Math.floor(id / nx);
    for (const [di, dj] of DIRS) {
      const i2 = ci + di, j2 = cj + dj;
      if (i2 < 0 || j2 < 0 || i2 >= nx || j2 >= nz) continue;
      const id2 = j2 * nx + i2;
      if (blocked && blocked[id2]) continue;
      if (di !== 0 && dj !== 0 && blocked
        && (blocked[cj * nx + i2] || blocked[j2 * nx + ci])) continue; // 不切角
      const stepLen = dx * Math.hypot(di, dj);
      let w = stepLen;
      if (bed) {
        const slope = (bed[id2] - bed[id]) / stepLen;
        if (slope > 0) w *= 1 + uphillK * slope;   // 上坡贵,下坡不打折到负
      }
      const nc = c + w;
      if (nc < cost[id2]) {
        cost[id2] = nc; dist[id2] = dist[id] + stepLen; prev[id2] = id;
        push(nc, id2);
      }
    }
  }
  if (!done[to]) return null;
  const path = [];
  for (let id = to; id !== -1; id = prev[id]) path.push(id);
  path.reverse();
  return { path, dist: dist[to], cost: cost[to] };
}

export function createTransitLedger(opts = {}) {
  const nx = opts.nx ?? 64, nz = opts.nz ?? 64, dx = opts.dx ?? 0.18;
  const speed = opts.speed ?? DETAIL_CONST.parcelSpeed;
  const maxParcel = opts.maxParcel ?? 0.004;   // m^3/包裹 切分上限 tuned
  const cellArea = dx * dx;
  let parcels = [];   // {vol, path, distTotal, travelled, to}
  let dispatched = 0, delivered = 0;

  const inTransit = () => parcels.reduce((s, p) => s + p.vol, 0);

  /** 出发:从 bed[from] 扣除 volume 入账。不可达/ dose=0 时拒绝且
   *  不动床面。返回 {ok, parcels:n, eta, path}。 */
  function dispatch(bed, from, to, volume, o = {}) {
    const dose = o.dose ?? 1;
    if (dose <= 0 || volume <= 0) return { ok: false, reason: 'dose/volume' };
    const plan = planTransitPath(nx, nz, dx, from, to, o);
    if (!plan) return { ok: false, reason: 'unreachable' };
    bed[from] -= volume / cellArea;
    dispatched += volume;
    let rest = volume, n = 0;
    while (rest > 1e-12) {
      const vol = Math.min(rest, maxParcel);
      parcels.push({ vol, path: plan.path, distTotal: plan.dist, travelled: 0, to });
      rest -= vol; n++;
    }
    return { ok: true, parcels: n, eta: plan.dist / speed, path: plan.path, dist: plan.dist };
  }

  /** 推进 dt:到达包裹入床。沿途沉积率 depositPerMeter(1/m,默认 0)
   *  把一部分沙沿途落下(落点=当前路径格),账目仍守恒。 */
  function step(bed, dt, o = {}) {
    const dose = o.dose ?? 1;
    let arrivedVol = 0, arrivedN = 0, alongVol = 0;
    if (dose <= 0 || dt <= 0) return { arrivedVol, arrivedN, alongVol, inTransit: inTransit() };
    const depRate = o.depositPerMeter ?? 0;
    const next = [];
    for (const p of parcels) {
      const adv = speed * dt * dose;
      p.travelled += adv;
      if (depRate > 0 && p.travelled < p.distTotal) {
        const drop = p.vol * (1 - Math.exp(-depRate * adv));
        // 当前所在格:按路径累计长度近似取格
        const frac = clamp(p.travelled / Math.max(p.distTotal, 1e-9), 0, 1);
        const cell = p.path[Math.min(p.path.length - 1,
          Math.floor(frac * p.path.length))];
        bed[cell] += drop / cellArea;
        p.vol -= drop; alongVol += drop; delivered += drop;
      }
      if (p.travelled >= p.distTotal) {
        bed[p.to] += p.vol / cellArea;
        arrivedVol += p.vol; arrivedN++; delivered += p.vol;
      } else next.push(p);
    }
    parcels = next;
    return { arrivedVol, arrivedN, alongVol, inTransit: inTransit() };
  }

  function audit(bed) {
    let bedVol = 0;
    for (let id = 0; id < nx * nz; id++) bedVol += bed[id] * cellArea;
    return {
      bedVol, inTransit: inTransit(), totalVol: bedVol + inTransit(),
      dispatched, delivered, parcelCount: parcels.length,
    };
  }

  return { nx, nz, dx, speed, dispatch, step, audit,
    get parcels() { return parcels; } };
}

// =====================================================================
// 4) 石周冲刷 scour around stone
// 原理:绕圆柱势流使两侧流速达 2U(床面剪切 ~速度^2 => Shields
// 放大 ~4x),上游马蹄涡在石基掏刷(表面流速低但涡剪切高),下游
// 尾流速度亏损区沉积。于是冲刷坑不是圆环:上游+两侧深、下游淤。
// 平衡深量级 ds~1.25D 上限(圆柱冲刷经验量级),清水冲刷在
// K^2*theta>thetaC 时即启动(远流未达临界也会掏)。冲流是往复流,
// 平衡深打折、尾流侧随流向翻转——按瞬时流向逐步推进,坑形是
// 两向叠加的自然结果,不另设往复模型。
// 失败模式:无平衡上限的 Exner 掏刷会无限挖穿;侵蚀沙静默消失
// 破坏总账——本件侵蚀量分尾流淤积+声明出口两路。
// =====================================================================

/** 局部流速放大 K。angleCos=与流向夹角余弦(1 下游,-1 上游),
 *  rOverR=r/R。石内返回 0。 */
export function scourAmplification(angleCos, rOverR) {
  if (rOverR < 1) return 0;
  const cosA = clamp(angleCos, -1, 1);
  const q = 1 / (rOverR * rOverR);                    // (R/r)^2
  const cos2 = 2 * cosA * cosA - 1;
  // 势流绕圆柱 |V|/U = sqrt(1 - 2q cos2phi + q^2)
  let k = Math.sqrt(Math.max(1 - 2 * q * cos2 + q * q, 0));
  // 马蹄涡:上游石基剪切放大(势流在此给 0,是错的——涡在掏)
  const horseshoe = 1.5 * Math.exp(-(((rOverR - 1) / 0.55) ** 2))
    * Math.max(0, -cosA) ** 2;
  k = Math.max(k, horseshoe);
  // 尾流亏损:下游近石区速度打折 => 沉积带
  const wake = 1 - 0.55 * Math.exp(-(rOverR - 1) / 1.2) * Math.max(0, cosA) ** 2;
  return Math.max(k * wake, 0.12);
}

/** 远流 Shields 数(Manning 剪切):theta = g n^2 U^2/(h^{1/3}(s-1)g d50) */
export function shieldsTheta(speed, depth, d50 = DETAIL_CONST.d50) {
  if (speed <= 0 || depth <= 0.005) return 0;
  const s = DETAIL_CONST.rhoS / DETAIL_CONST.rho;
  return DETAIL_CONST.manning ** 2 * speed * speed
    / (Math.cbrt(Math.max(depth, 0.01)) * (s - 1) * d50);
}

/** 平衡冲刷深(m)。Kmax~2 => theta>thetaC/4 即清水启动;
 *  oscillatory=往复流折减(冲流默认 0.65,tuned)。 */
export function equilibriumScourDepth({ diameter, speed, depth,
  oscillatory = 0.65, d50 = DETAIL_CONST.d50 }) {
  const theta = shieldsTheta(speed, depth, d50);
  const ratio = Math.sqrt(theta / DETAIL_CONST.thetaC); // ~U/Uc
  // ratio 0.5(清水启动)->0;ratio>=1.6 活床饱和->上限
  const f = smooth(0.5, 1.6, ratio);
  const depthF = clamp(depth / (0.6 * diameter), 0, 1);
  return DETAIL_CONST.scourCapD * diameter * f * depthF * oscillatory;
}

/** 坑形剖面:目标深占平衡深的份额。石基峰值、径向衰减、
 *  下游尾流区压低(淤积带不掏)。 */
export function scourProfile(angleCos, rOverR) {
  if (rOverR < 1) return 0;
  const radial = Math.exp(-(((rOverR - 1.12) / 0.85) ** 2));
  const wakeCut = 1 - 0.82 * Math.max(0, angleCos) ** 2
    * Math.exp(-(rOverR - 1) / 1.5);
  const sideBoost = 0.75 + 0.45 * (1 - angleCos * angleCos); // 两侧最深
  return clamp(radial * wakeCut * sideBoost, 0, 1.15);
}

export function createScourState(nx, nz) {
  return { nx, nz, depth: new Float32Array(nx * nz) }; // 已掏深(m,>=0)
}

/**
 * 冲刷一步:state.depth 向目标剖面指数逼近(只深不填,滞回——
 * 流弱时坑保留,回填是另一机制不冒充)。侵蚀体积:exportFrac 声明
 * 出口,其余淤到各石下游尾流带。dry/无流/dose=0 不动。
 * stones:[{x,z,R}],flow:{u,v,depth}。返回账目。
 */
export function applyScourStep(state, bed, dx, stones, flow, dt, opts = {}) {
  const dose = opts.dose ?? 1;
  const exportFrac = opts.exportFrac ?? 0.35;
  const tau = opts.tau ?? 45;                 // s 逼近时间常数 tuned
  const out = { eroded: 0, deposited: 0, exported: 0, maxDepth: 0 };
  const speed = Math.hypot(flow.u, flow.v);
  if (dose <= 0 || dt <= 0 || speed < 0.03 || flow.depth <= 0.01) return out;
  const { nx, nz } = state;
  const cellArea = dx * dx;
  const fx = flow.u / speed, fz = flow.v / speed;
  const theta = shieldsTheta(speed, flow.depth, opts.d50);
  const relax = 1 - Math.exp(-dt * dose / tau);
  const wakeWeights = [];                     // [cell, weight]
  for (const st of stones) {
    const dsEq = equilibriumScourDepth({
      diameter: 2 * st.R, speed, depth: flow.depth,
      oscillatory: opts.oscillatory, d50: opts.d50,
    });
    if (dsEq <= 0) continue;
    const reach = 3.2 * st.R;
    const i0 = Math.max(0, Math.floor((st.x - reach) / dx));
    const i1 = Math.min(nx - 1, Math.ceil((st.x + reach) / dx));
    const j0 = Math.max(0, Math.floor((st.z - reach) / dx));
    const j1 = Math.min(nz - 1, Math.ceil((st.z + reach) / dx));
    let stoneEroded = 0;
    const localWake = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = (i + 0.5) * dx - st.x, z = (j + 0.5) * dx - st.z;
      const r = Math.hypot(x, z), rr = r / st.R;
      if (rr < 1 || rr > 3.2) continue;
      const cosA = (x * fx + z * fz) / Math.max(r, 1e-9);
      const id = j * nx + i;
      const k = scourAmplification(cosA, rr);
      // 局部超临界才掏:清水区(K^2 theta<=thetaC)不动
      if (k * k * theta > DETAIL_CONST.thetaC) {
        const target = dsEq * scourProfile(cosA, rr);
        if (target > state.depth[id]) {
          const delta = (target - state.depth[id]) * relax;
          state.depth[id] += delta;
          bed[id] -= delta;
          stoneEroded += delta * cellArea;
          if (state.depth[id] > out.maxDepth) out.maxDepth = state.depth[id];
        }
      }
      // 尾流淤积权重:下游 1.2-3R、横向收窄
      const along = x * fx + z * fz, lat = -x * fz + z * fx;
      if (along > 1.1 * st.R && along < 3.2 * st.R) {
        const w = Math.exp(-(((along - 1.9 * st.R) / (0.9 * st.R)) ** 2))
          * Math.exp(-((lat / (0.85 * st.R)) ** 2));
        if (w > 0.01) localWake.push([id, w]);
      }
    }
    out.eroded += stoneEroded;
    const dep = stoneEroded * (1 - exportFrac);
    out.exported += stoneEroded * exportFrac;
    const wSum = localWake.reduce((s, [, w]) => s + w, 0);
    if (dep > 0 && wSum > 0) {
      for (const [id, w] of localWake) bed[id] += dep * w / wSum / cellArea;
      out.deposited += dep;
    } else if (dep > 0) { out.exported += dep; } // 无处淤则全出口,声明
    wakeWeights.push(...localWake);
  }
  return out;
}

// =====================================================================
// 5) rills 冲沟线模型
// 原理:退潮/回流在滩面上汇成厘米宽冲沟(宽 2-6cm、深 0.5-2cm、
// 间距分米级),主网格 0.18m 一格装不下一条沟——网格模型只会把
// 侵蚀摊成均匀降低,丢掉沟网纹理与汇流加速。线模型:种子沿最陡
// 下降+惯性追踪折线,流量沿程汇入(q 增),宽~sqrt(q)、深~q^0.4
// (明渠水力几何量级),汇入已有沟时捕获合并(q 并入下游)。
// 刻蚀按抛物线断面体积入账,沟口扇形淤积+声明出口,守恒。
// 失败模式:平滩/洼地种子无坡无沟(返回空,不硬刻);惯性过大冲
// 上坡——高程单调门拦截;种子太密沟网糊成一片——间距规则给下限。
// =====================================================================

/** 建议种子间距(m):坡越陡沟越密,分米量级。derived/tuned。 */
export function rillSeedSpacing(slope) {
  return clamp(0.55 / (1 + 14 * Math.max(slope, 0)), 0.12, 0.55);
}

function bedAt(bed, nx, nz, dx, x, z) {
  const gx = clamp(x / dx - 0.5, 0, nx - 1.001);
  const gz = clamp(z / dx - 0.5, 0, nz - 1.001);
  const i0 = Math.floor(gx), j0 = Math.floor(gz);
  const fx = gx - i0, fz = gz - j0;
  const s = (i, j) => bed[clamp(j, 0, nz - 1) * nx + clamp(i, 0, nx - 1)];
  return lerp(lerp(s(i0, j0), s(i0 + 1, j0), fx),
    lerp(s(i0, j0 + 1), s(i0 + 1, j0 + 1), fx), fz);
}
function bedGrad(bed, nx, nz, dx, x, z) {
  const e = dx * 0.5;
  return {
    gx: (bedAt(bed, nx, nz, dx, x + e, z) - bedAt(bed, nx, nz, dx, x - e, z)) / (2 * e),
    gz: (bedAt(bed, nx, nz, dx, x, z + e) - bedAt(bed, nx, nz, dx, x, z - e)) / (2 * e),
  };
}

/** 水力几何:宽/深随流量。q0 处宽 w0=3cm、深 d0=8mm 量级。 */
export function rillSection(q, opts = {}) {
  const q0 = opts.q0 ?? 2e-5;               // m^3/s 参考流量 derived
  const t = Math.max(q, 0) / q0;
  return {
    width: clamp(0.03 * Math.sqrt(t), 0.008, 0.16),
    depth: clamp(0.008 * Math.pow(t, 0.4), 0.002, 0.045),
  };
}

/**
 * 追踪一条冲沟。seed:{x,z,q0 初始流量}。recharge=沿程汇入
 * (m^3/s 每 m)。返回 points:[{x,z,elev,slope,q,width,depth}]
 * 或 [] (无坡/洼地)。高程单调不增(容差 1mm)。
 */
export function traceRill(bed, nx, nz, dx, seed, opts = {}) {
  const ds = opts.ds ?? dx * 0.5;
  const maxLen = opts.maxLen ?? 30;
  const recharge = opts.recharge ?? 6e-6;
  const minSlope = opts.minSlope ?? 0.008;
  const inertia = opts.inertia ?? 0.62;
  let { x, z } = seed;
  let q = seed.q ?? 8e-6;
  let elev = bedAt(bed, nx, nz, dx, x, z);
  const g0 = bedGrad(bed, nx, nz, dx, x, z);
  if (Math.hypot(g0.gx, g0.gz) < minSlope) return [];
  let dirx = -g0.gx, dirz = -g0.gz;
  const gl = Math.hypot(dirx, dirz); dirx /= gl; dirz /= gl;
  const points = [];
  let travelled = 0;
  while (travelled <= maxLen) {
    const g = bedGrad(bed, nx, nz, dx, x, z);
    const slope = Math.hypot(g.gx, g.gz);
    const sec = rillSection(q, opts);
    points.push({ x, z, elev, slope, q, width: sec.width, depth: sec.depth });
    if (slope < minSlope * 0.6 && points.length > 2) break;  // 到平滩/海边
    if (slope > 1e-6) {
      const wx = -g.gx / slope, wz = -g.gz / slope;
      dirx = inertia * dirx + (1 - inertia) * wx;
      dirz = inertia * dirz + (1 - inertia) * wz;
      const dl = Math.hypot(dirx, dirz) || 1; dirx /= dl; dirz /= dl;
    }
    const nxp = x + dirx * ds, nzp = z + dirz * ds;
    if (nxp < dx || nzp < dx || nxp > (nx - 1) * dx || nzp > (nz - 1) * dx) break;
    const ne = bedAt(bed, nx, nz, dx, nxp, nzp);
    if (ne > elev + 0.001) break;              // 洼地/上坡:停,不硬冲
    x = nxp; z = nzp; elev = ne;
    q += recharge * ds;
    travelled += ds;
  }
  return points.length >= 3 ? points : [];
}

/**
 * 沟网:逐种子追踪,新沟点进入已有沟捕获半径内则合并——流量并入
 * 被捕获点下游全程(宽/深重算),新沟在此终止。返回
 * {channels:[points...], merges, totalQin, totalQout}。
 * totalQout=各沟末端流量和;守恒:Qout = Qin + recharge*总长
 * (合并段未追踪,不重复计汇入)。
 */
export function growRillNetwork(bed, nx, nz, dx, seeds, opts = {}) {
  const capture = opts.capture ?? dx * 0.9;
  const recharge = opts.recharge ?? 6e-6;
  const channels = [];
  let merges = 0, totalLen = 0;
  for (const seed of seeds) {
    let pts = traceRill(bed, nx, nz, dx, seed, opts);
    if (!pts.length) continue;
    // 找最早捕获点
    let merged = false;
    outer:
    for (let pi = 2; pi < pts.length; pi++) {
      for (const ch of channels) {
        if (ch.mergedInto) continue; // 截断沟不再接流量,否则账断在半路
        for (let qi = 0; qi < ch.length; qi++) {
          if (Math.hypot(pts[pi].x - ch[qi].x, pts[pi].z - ch[qi].z) < capture) {
            const qAdd = pts[pi].q;
            for (let k = qi; k < ch.length; k++) {
              ch[k].q += qAdd;
              const sec = rillSection(ch[k].q, opts);
              ch[k].width = sec.width; ch[k].depth = sec.depth;
            }
            pts = pts.slice(0, pi + 1);
            merges++; merged = true;
            break outer;
          }
        }
      }
    }
    totalLen += (pts.length - 1) * (opts.ds ?? dx * 0.5); // 段数,非点数
    pts.mergedInto = merged;   // 已并入下游者末端流量不重复计入 Qout
    channels.push(pts);
  }
  const totalQin = seeds.reduce((s, sd) => s + (sd.q ?? 8e-6), 0);
  const totalQout = channels.reduce((s, ch) => s + (ch.mergedInto ? 0 : ch[ch.length - 1].q), 0);
  return { channels, merges, totalQin, totalQout, totalLen, recharge };
}

/**
 * 把沟网刻入床面:每段抛物线断面体积 (2/3)*w*d*len,落入最近格;
 * 单格刻深帽防针孔(超帽部分不刻、也不计入账)。沟口扇形淤积
 * (1-exportFrac),其余声明出口。dose=0 恒等。返回账目。
 * 注:沟宽<格宽时体积正确但形态糊——整合时应优先刻入 detail bank
 * (见报告),本函数是主网格回退路径。
 */
export function applyRillsToBed(bed, nx, nz, dx, network, opts = {}) {
  const dose = opts.dose ?? 1;
  const exportFrac = opts.exportFrac ?? 0.25;
  const maxCarve = opts.maxCarve ?? 0.05;
  const out = { carved: 0, deposited: 0, exported: 0 };
  if (dose <= 0) return out;
  const cellArea = dx * dx;
  const carveDepth = new Float32Array(nx * nz);
  for (const ch of network.channels) {
    let chCarved = 0;
    for (let k = 0; k < ch.length - 1; k++) {
      const a = ch[k], b = ch[k + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const vol = (2 / 3) * a.width * a.depth * len * dose;
      const ci = clamp(Math.round((a.x + b.x) / 2 / dx - 0.5), 0, nx - 1);
      const cj = clamp(Math.round((a.z + b.z) / 2 / dx - 0.5), 0, nz - 1);
      const id = cj * nx + ci;
      const wantDepth = vol / cellArea;
      const room = Math.max(maxCarve - carveDepth[id], 0);
      const actualDepth = Math.min(wantDepth, room);
      carveDepth[id] += actualDepth;
      bed[id] -= actualDepth;
      chCarved += actualDepth * cellArea;
    }
    out.carved += chCarved;
    // 沟口扇:末端下游高斯摊淤
    const end = ch[ch.length - 1];
    const dep = chCarved * (1 - exportFrac);
    out.exported += chCarved * exportFrac;
    if (dep > 0) {
      const R = 2.2 * dx, cells = [];
      let wSum = 0;
      const i0 = Math.max(0, Math.floor((end.x - R) / dx));
      const i1 = Math.min(nx - 1, Math.ceil((end.x + R) / dx));
      const j0 = Math.max(0, Math.floor((end.z - R) / dx));
      const j1 = Math.min(nz - 1, Math.ceil((end.z + R) / dx));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const w = Math.exp(-((Math.hypot((i + 0.5) * dx - end.x,
          (j + 0.5) * dx - end.z) / (1.1 * dx)) ** 2));
        cells.push([j * nx + i, w]); wSum += w;
      }
      for (const [id, w] of cells) bed[id] += dep * w / wSum / cellArea;
      out.deposited += dep;
    }
  }
  return out;
}
