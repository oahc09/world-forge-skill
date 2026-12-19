// exact-loop @approx 纯函数核:精确循环构造与烘焙容差(原创实现)
// 原理提炼自 akella Codevember 2026 多日案例的公开说明(PolyForm
// Noncommercial,只学机制不抄代码/参数/资产),见 spec/codevember-mechanisms.md。
// 与 motion-system 分工:彼管相位/弹簧/风场,此管"循环如何构造性成立"——
// 螺旋平移、自相似缩放、年龄生命周期、烘焙关键帧容差、传播前沿场。
const TAU = Math.PI * 2;
const clamp01 = v => Math.min(1, Math.max(0, v));
function guard(cond, msg) { if (!cond) throw new Error('exact-loop: ' + msg); }

// 1) 螺旋循环:一周期后每节点前进 K 个节点+一个螺距,画面逐位复原。
//    返回 {phase, nodeShift(整数节点偏移), axial(轴向位移), angle}
export function screwLoop(t, T, { pitch = 1, nodesPerLoop = 8, turnsPerLoop = 1 } = {}) {
  guard(T > 0, 'T>0'); guard(Number.isInteger(nodesPerLoop) && nodesPerLoop > 0, 'nodesPerLoop int');
  guard(Number.isInteger(turnsPerLoop), 'turnsPerLoop int(非整数圈接缝必跳)');
  const phase = ((t % T) + T) % T / T;
  return { phase, nodeShift: Math.floor(phase * nodesPerLoop),
    axial: phase * pitch, angle: phase * turnsPerLoop * TAU };
}
// 节点索引在螺旋循环下的等价类:索引+K 与原索引同位(取模)
export function screwIndex(i, nodesPerLoop, total) {
  guard(total > 0 && nodesPerLoop > 0, 'positive');
  return ((i % total) + total) % total;
}

// 2) 自相似缩放循环:log 尺度匀速放大,一周期放大 1/scale 倍后层级轮换。
//    levels:每层 {level, scale, fade} fade 在层级交界淡入淡出防跳变。
export function selfSimilarLevels(t, T, { scale = 0.5, levels = 6 } = {}) {
  guard(T > 0 && scale > 0 && scale < 1, '0<scale<1');
  const phase = ((t % T) + T) % T / T;
  const out = [];
  for (let i = 0; i < levels; i++) {
    const e = i - phase; // 指数:phase=1 时每层恰落到下一层位置
    out.push({ level: i, scale: Math.pow(scale, e),
      fade: clamp01(Math.min(e + 1, levels - e)) });
  }
  return out;
}

// 3) 年龄生命周期:age01∈[0,1) 映射多阶段包络(出生/生长/成熟/衰退/回收)。
//    stages:[{until, value}] 分段线性;wrap 后逐位复原,适合菌/孢子/花开队列。
export function ageEnvelope(age01, stages) {
  guard(Array.isArray(stages) && stages.length > 0, 'stages');
  const a = ((age01 % 1) + 1) % 1;
  let prevT = 0, prevV = stages[0].value;
  for (const s of stages) {
    if (a <= s.until) {
      const span = Math.max(1e-9, s.until - prevT);
      return prevV + (s.value - prevV) * clamp01((a - prevT) / span);
    }
    prevT = s.until; prevV = s.value;
  }
  return stages[stages.length - 1].value;
}
// 个体年龄:出生相位错开,全局时钟一源
export function cohortAge(t, T, birthPhase) {
  guard(T > 0, 'T>0');
  return (((t / T - birthPhase) % 1) + 1) % 1;
}

// 4) 烘焙关键帧容差压缩:贪心保留使线性插值误差≤tol 的最少关键帧。
//    frames:[{t,p:[x,y,z]}] 返回保留帧;误差以位置欧氏距计(像素容差的
//    世界单位换算由调用方按投影尺度给 tol)。
export function packKeyframes(frames, tol) {
  guard(Array.isArray(frames) && frames.length >= 2, 'frames>=2');
  guard(tol >= 0, 'tol>=0');
  const keep = [frames[0]];
  let anchor = 0;
  for (let i = 2; i < frames.length; i++) {
    // 检查 anchor..i 之间所有帧对 anchor-i 直线的偏差
    let bad = false;
    const A = frames[anchor], B = frames[i];
    for (let j = anchor + 1; j < i && !bad; j++) {
      const f = (frames[j].t - A.t) / Math.max(1e-12, B.t - A.t);
      let d2 = 0;
      for (let k = 0; k < 3; k++) {
        const pred = A.p[k] + (B.p[k] - A.p[k]) * f;
        d2 += (pred - frames[j].p[k]) ** 2;
      }
      if (Math.sqrt(d2) > tol) bad = true;
    }
    if (bad) { keep.push(frames[i - 1]); anchor = i - 1; }
  }
  keep.push(frames[frames.length - 1]);
  return keep;
}
// 压缩后最大插值误差(验收用,应 ≤ tol)
export function packMaxError(frames, kept) {
  let max = 0, ki = 0;
  for (const f of frames) {
    while (ki < kept.length - 2 && kept[ki + 1].t < f.t) ki++;
    const A = kept[ki], B = kept[Math.min(ki + 1, kept.length - 1)];
    const u = clamp01((f.t - A.t) / Math.max(1e-12, B.t - A.t));
    let d2 = 0;
    for (let k = 0; k < 3; k++) d2 += (A.p[k] + (B.p[k] - A.p[k]) * u - f.p[k]) ** 2;
    max = Math.max(max, Math.sqrt(d2));
  }
  return max;
}

// 5) 传播前沿场(Dijkstra):onset[x,y]=腐蚀/生长/侵蚀到达时间。
//    speed:Float32Array(w*h) 局部速度(脉络通道快、平原慢),seeds:[[x,y],..]
export function onsetField(w, h, speed, seeds) {
  guard(w > 0 && h > 0 && speed.length === w * h, 'dims');
  const onset = new Float64Array(w * h).fill(Infinity);
  const heap = []; // [cost, idx] 二叉堆
  const push = (c, i) => { heap.push([c, i]); let n = heap.length - 1;
    while (n > 0) { const p = (n - 1) >> 1;
      if (heap[p][0] <= heap[n][0]) break;
      [heap[p], heap[n]] = [heap[n], heap[p]]; n = p; } };
  const pop = () => { const top = heap[0], last = heap.pop();
    if (heap.length) { heap[0] = last; let n = 0;
      for (;;) { let l = 2 * n + 1, r = l + 1, m = n;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === n) break; [heap[m], heap[n]] = [heap[n], heap[m]]; n = m; } }
    return top; };
  for (const [x, y] of seeds) { const i = y * w + x; onset[i] = 0; push(0, i); }
  const DIRS = [[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,Math.SQRT2],[1,-1,Math.SQRT2],[-1,1,Math.SQRT2],[-1,-1,Math.SQRT2]];
  while (heap.length) {
    const [c, i] = pop();
    if (c > onset[i]) continue;
    const x = i % w, y = (i / w) | 0;
    for (const [dx, dy, dist] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      const sp = Math.max(1e-6, (speed[i] + speed[ni]) / 2);
      const nc = c + dist / sp;
      if (nc < onset[ni]) { onset[ni] = nc; push(nc, ni); }
    }
  }
  return onset;
}

// 6) 焦散亮度解析式:光线管截面变化决定亮度 ∝ 1/|det(I+depth·H)|,
//    H 为波面 Hessian [[hxx,hxy],[hxy,hyy]];折叠处钳制防爆亮。
export function causticBrightness(depth, hxx, hxy, hyy, cap = 8) {
  const det = (1 + depth * hxx) * (1 + depth * hyy) - (depth * hxy) ** 2;
  return Math.min(cap, 1 / Math.max(1e-4, Math.abs(det)));
}
export const makeExactLoop = () => ({ screwLoop, screwIndex, selfSimilarLevels,
  ageEnvelope, cohortAge, packKeyframes, packMaxError, onsetField, causticBrightness });
