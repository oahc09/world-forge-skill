// detail/production-governor — 生产期资源治理纯核（PARTIAL，规格 spec/production-governance.md）
// 来源：2026-12-20 卡兹克圆明园工作流帖思路提炼，原创实现；帖中数字为作者自述，不作定数。
// 原理：运行时帧预算（perf-tiers）管「一帧画不画得动」，本核管「整个生产过程
// 会不会把机器/磁盘/钱包撑爆」——环境探针→资源预算→并发分波→资产引用去重→
// 中间文件生命周期→渲染阶梯估价→断点缺帧。全部纯函数，无 IO，宿主负责探针与执行。

const finite = (v, name) => {
  if (!Number.isFinite(v)) throw new TypeError(`${name} must be finite, got ${v}`);
  return v;
};
const nonnegative = (v, name) => {
  if (finite(v, name) < 0) throw new RangeError(`${name} must be nonnegative`);
  return v;
};

// 1) 并发分波：jobs 按 priority 降序贪心装入波次，每波峰值 RAM/VRAM 不超
//    budget*(1-reserve)。单 job 超顶不丢弃：单独成波并标 overBudget（须降规格或换机）。
export function planConcurrency({ ramGB, vramGB = Infinity, reserve = 0.2, jobs }) {
  nonnegative(ramGB, 'ramGB');
  if (vramGB !== Infinity) nonnegative(vramGB, 'vramGB');
  finite(reserve, 'reserve');
  if (reserve < 0 || reserve >= 1) throw new RangeError('reserve in [0,1)');
  const capRam = ramGB * (1 - reserve), capVram = vramGB === Infinity ? Infinity : vramGB * (1 - reserve);
  const sorted = [...jobs].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  const waves = [];
  for (const job of sorted) {
    nonnegative(job.peakRamGB, `job ${job.id} peakRamGB`);
    const peakVram = nonnegative(job.peakVramGB === undefined ? 0 : job.peakVramGB,
      `job ${job.id} peakVramGB`);
    let placed = false;
    for (const w of waves) {
      if (w.peakRamGB + job.peakRamGB <= capRam && w.peakVramGB + peakVram <= capVram) {
        w.jobs.push(job.id); w.peakRamGB += job.peakRamGB; w.peakVramGB += peakVram; placed = true; break;
      }
    }
    if (!placed) waves.push({
      jobs: [job.id], peakRamGB: job.peakRamGB, peakVramGB: peakVram,
      overBudget: job.peakRamGB > capRam || peakVram > capVram,
    });
  }
  return { waves, capRamGB: capRam, capVramGB: capVram, maxParallel: Math.max(0, ...waves.map(w => w.jobs.length)) };
}

// 2) 资产引用去重：同 hash 只存一份，shots 改引用。返回唯一资产、节省字节、引用表。
//    hash 相同但 bytes 不同 = 数据不一致，抛错（防把不同资产误合并）。
export function dedupAssets(assets) {
  const byHash = new Map(), unique = [];
  let naiveBytes = 0;
  for (const a of assets) {
    naiveBytes += nonnegative(a.bytes, `asset ${a.id} bytes`);
    const hash = typeof a.hash === 'string' && a.hash.trim() ? a.hash : null;
    const prev = hash === null ? null : byHash.get(hash);
    if (prev) {
      if (prev.bytes !== a.bytes) throw new Error(`hash ${a.hash} bytes mismatch ${prev.bytes} vs ${a.bytes}`);
      prev.aliases.push(a.id);
      for (const s of a.shots ?? []) if (!prev.shots.includes(s)) prev.shots.push(s);
    } else {
      const asset = { id: a.id, hash: a.hash, bytes: a.bytes, aliases: [], shots: [...(a.shots ?? [])] };
      unique.push(asset);
      if (hash !== null) byHash.set(hash, asset);
    }
  }
  const storedBytes = unique.reduce((s, a) => s + a.bytes, 0);
  return { unique, naiveBytes, storedBytes, savedBytes: naiveBytes - storedBytes,
           savedRatio: naiveBytes ? (naiveBytes - storedBytes) / naiveBytes : 0 };
}

// 3) 中间文件生命周期：source/final/被引用 永不删；intermediate 过期且未引用→回收候选；
//    backup 只留最近 keepBackups 份（按 ageDays 升序）。只产清单，删除由宿主确认执行。
export function retentionPlan(files, { intermediateMaxAgeDays = 7, keepBackups = 2 } = {}) {
  const keep = [], reclaim = [];
  const backups = files.filter(f => f.kind === 'backup').sort((a, b) => a.ageDays - b.ageDays);
  const backupKeep = new Set(backups.slice(0, keepBackups).map(f => f.path));
  for (const f of files) {
    finite(f.bytes, `file ${f.path} bytes`);
    if (f.kind === 'source' || f.kind === 'final' || f.referenced) keep.push(f.path);
    else if (f.kind === 'intermediate' && f.ageDays > intermediateMaxAgeDays) reclaim.push(f);
    else if (f.kind === 'backup' && !backupKeep.has(f.path)) reclaim.push(f);
    else keep.push(f.path);
  }
  return { keep, reclaim: reclaim.map(f => f.path),
           reclaimBytes: reclaim.reduce((s, f) => s + f.bytes, 0) };
}

// 4) 渲染阶梯估价：tiers=[{name, secPerFrame, width, height}] 按序预览→终渲。
//    原则：先廉价档定运镜/构图，再中档定光影，最后全档；regionFraction 局部重渲只算该比例像素。
//    返回每档总时长与相对终渲的试错成本比；farmMachines>1 时给理想并行时长（明说未计排队/上传）。
export function renderLadder({ durationSec, fps, tiers, farmMachines = 1, regionFraction = 1 }) {
  finite(durationSec, 'durationSec'); finite(fps, 'fps');
  if (regionFraction <= 0 || regionFraction > 1) throw new RangeError('regionFraction in (0,1]');
  const frames = Math.round(durationSec * fps);
  const rows = tiers.map(t => {
    const totalSec = frames * t.secPerFrame * regionFraction;
    return { name: t.name, frames, totalSec, farmSec: totalSec / Math.max(1, farmMachines),
             megapixels: (t.width * t.height) / 1e6 };
  });
  const finalSec = rows.length ? rows[rows.length - 1].totalSec : 0;
  for (const r of rows) r.costVsFinal = finalSec ? r.totalSec / finalSec : 0;
  return { frames, rows, note: 'farmSec 为理想并行，未计排队/上传/加载；secPerFrame 须代表帧实测后填' };
}

// 5) 断点缺帧：expected 帧号集合 vs present，返回缺失区间（闭区间）供局部补渲。
export function missingFrameRanges(firstFrame, lastFrame, present) {
  const have = new Set(present); const ranges = []; let start = null;
  for (let f = firstFrame; f <= lastFrame; f++) {
    if (!have.has(f) && start === null) start = f;
    if (have.has(f) && start !== null) { ranges.push([start, f - 1]); start = null; }
  }
  if (start !== null) ranges.push([start, lastFrame]);
  const missing = ranges.reduce((s, [a, b]) => s + (b - a + 1), 0);
  return { ranges, missing, total: lastFrame - firstFrame + 1 };
}

// 6) 增长审计：与上一版对账，超阈值分 intercept（明确技术错误，自动拦截）与
//    warn（潜在性能问题，交 agent 按优化前后实测判断，禁盲目降画质/删资产）。
export function growthAudit(prev, curr, { warnRatio = 1.5, interceptRatio = 3 } = {}) {
  const flags = [];
  for (const key of Object.keys(curr)) {
    const p = prev[key], c = curr[key];
    if (!Number.isFinite(p) || !Number.isFinite(c) || p <= 0) continue;
    const ratio = c / p;
    if (ratio >= interceptRatio) flags.push({ key, prev: p, curr: c, ratio, level: 'intercept' });
    else if (ratio >= warnRatio) flags.push({ key, prev: p, curr: c, ratio, level: 'warn' });
  }
  return { flags, verdict: flags.some(f => f.level === 'intercept') ? 'intercept'
           : flags.length ? 'warn' : 'ok' };
}

// 7) 实例化内存模型：N 个同类物件，逐个形变 vs P 个原型共享形变+逐实例变换。
//    原理：形变计算/网格数据按原型数付费，变换按实例数付费（小常数）。
export function instancingMemory({ count, prototypes, meshMB, deformMB, transformKB = 0.25 }) {
  finite(count, 'count'); finite(prototypes, 'prototypes');
  const naiveMB = count * (meshMB + deformMB);
  const instancedMB = prototypes * (meshMB + deformMB) + count * transformKB / 1024;
  return { naiveMB, instancedMB, ratio: instancedMB ? naiveMB / instancedMB : Infinity };
}
