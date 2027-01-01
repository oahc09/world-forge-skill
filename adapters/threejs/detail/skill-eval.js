// detail/skill-eval @bound PARTIAL 技能自评纯核
// (spec/skill-eval-mechanisms.md): 规格重复/孤儿审计、装载预算对宿主上限、
// 有/无技能配对增益账、合成题集可用性门、目录分母快照纪律。
// NVIDIA SkillEvaluator(Apache-2.0)三层方法原创实现, 不引入其代码;
// Tier2 语义去重/Tier3 真跑需密钥/Docker 未做, 阈值 estimated 未标定。经验 R63。
const verdict = i => ({ pass: i.length === 0, issues: i });
const isStr = v => typeof v === 'string' && v.trim().length > 0;
const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'is',
  'spec', 'md', 'detail', 'partial', 'mechanisms']);

// 仅统计从示例、工具和测试入口静态可达的文件。外部宿主按需调用不在图中。
export function usageAudit(modules, imports, roots) {
  const closure = entries => {
    const seen = new Set(entries);
    for (const id of seen)
      for (const dep of imports.get(id) ?? []) seen.add(dep);
    return seen;
  };
  const examples = closure(roots.examples), tools = closure(roots.tools);
  const tests = closure(roots.tests);
  const rows = [...new Set(modules)].sort().map(id => ({
    id, example: examples.has(id), tool: tools.has(id), test: tests.has(id)
  }));
  const count = pred => rows.filter(pred).length;
  return { total: rows.length, example: count(r => r.example), tool: count(r => r.tool),
    both: count(r => r.example && r.tool),
    testsOnly: count(r => r.test && !r.example && !r.tool),
    unreached: count(r => !r.test && !r.example && !r.tool), rows };
}

// 分词: 拉丁词 + 中文二元组 (零依赖 TF-IDF 的词面近似, 非语义 embedding)
export function tokenize(text) {
  const s = String(text ?? '').toLowerCase(), out = [];
  for (const m of s.matchAll(/[a-z][a-z0-9-]{1,}/g))
    if (!STOP.has(m[0])) out.push(m[0]);
  const cjk = s.replace(/[^一-鿿]/g, '');
  for (let i = 0; i + 1 < cjk.length; i++) out.push(cjk.slice(i, i + 2));
  return out;
}

// 1. 规格重复对 + 孤儿 (无路由引用)。只报数不自动删。
export function overlapAudit(specs, { threshold = 0.15, routedIds = null } = {}) {
  if (!Array.isArray(specs) || specs.length === 0)
    throw new TypeError('skill-eval: specs must be non-empty array');
  const docs = specs.map(sp => {
    if (!isStr(sp?.id) || typeof sp?.text !== 'string')
      throw new TypeError('skill-eval: each spec needs id + text');
    const tf = new Map();
    for (const t of tokenize(sp.text)) tf.set(t, (tf.get(t) || 0) + 1);
    return { id: sp.id, routed: sp.routed, tf };
  });
  const df = new Map();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  const vec = docs.map(d => {
    const v = new Map(); let norm = 0;
    for (const [t, c] of d.tf) {
      const w = (1 + Math.log(c)) * Math.log((docs.length + 1) / (df.get(t) + 1) + 1);
      v.set(t, w); norm += w * w;
    }
    return { id: d.id, v, norm: Math.sqrt(norm) || 1 };
  });
  const pairs = [];
  for (let i = 0; i < vec.length; i++) for (let j = i + 1; j < vec.length; j++) {
    const [a, b] = vec[i].v.size <= vec[j].v.size ? [vec[i], vec[j]] : [vec[j], vec[i]];
    let dot = 0;
    for (const [t, w] of a.v) if (b.v.has(t)) dot += w * b.v.get(t);
    const cosine = dot / (vec[i].norm * vec[j].norm);
    if (cosine >= threshold)
      pairs.push({ a: vec[i].id, b: vec[j].id, cosine: +cosine.toFixed(3) });
  }
  pairs.sort((x, y) => y.cosine - x.cosine);
  const routed = routedIds ? new Set(routedIds) : null;
  const orphans = docs
    .filter(d => d.routed !== true && !(routed && routed.has(d.id)))
    .map(d => d.id);
  return { pairs, orphans, threshold, specCount: docs.length,
    verdict: `overlap pairs=${pairs.length} orphans=${orphans.length}/${docs.length}` };
}

// 2. 入口+装载字节对各宿主上限; 超限判降级并点名。
// 与 detail/astra-studio 同名函数分工: 那件管 token 悬崖, 本件管包字节。
export function contextBudgetAudit(entryBytes, specBytes, hostLimits) {
  if (!(entryBytes >= 0) || !(specBytes >= 0))
    throw new TypeError('skill-eval: entryBytes/specBytes must be >= 0');
  const hosts = Array.isArray(hostLimits)
    ? hostLimits.map(h => ({ host: h.host, limitBytes: h.limitBytes }))
    : Object.entries(hostLimits ?? {}).map(([host, limitBytes]) => ({ host, limitBytes }));
  if (!hosts.length || hosts.some(h => !isStr(h.host) || !(h.limitBytes > 0)))
    throw new TypeError('skill-eval: hostLimits needs host + positive limitBytes');
  const total = entryBytes + specBytes;
  const results = hosts.map(h => ({ ...h, totalBytes: total,
    degraded: total > h.limitBytes,
    headroom: h.limitBytes - total }));
  const degraded = results.filter(r => r.degraded).map(r => r.host);
  return { ...verdict(degraded.map(h => `宿主 ${h} 装载超限判降级`)),
    totalBytes: total, results, degraded };
}
export const skillContextBudgetAudit = contextBudgetAudit;

// 3. 同题有/无技能配对增益账。缺一臂=INCOMPLETE 不算平不进分母;
// 显式 timeout=失败计负, 与没跑分开记; 有 INCOMPLETE 整账不 pass。
export function liftAccount(pairs) {
  if (!Array.isArray(pairs) || pairs.length === 0)
    throw new TypeError('skill-eval: pairs must be non-empty array');
  let wins = 0, losses = 0, ties = 0, timeouts = 0, deltaSum = 0, complete = 0;
  const incomplete = [], rows = [];
  for (const p of pairs) {
    if (!isStr(p?.id)) throw new TypeError('skill-eval: each pair needs id');
    if (p.status === 'timeout') {
      timeouts++; losses++;
      rows.push({ id: p.id, outcome: 'timeout-failure', delta: null });
      continue;
    }
    const ok = typeof p.withSkill === 'number' && Number.isFinite(p.withSkill)
      && typeof p.withoutSkill === 'number' && Number.isFinite(p.withoutSkill);
    if (!ok) {
      incomplete.push(p.id);
      rows.push({ id: p.id, outcome: 'INCOMPLETE', delta: null });
      continue;
    }
    const delta = p.withSkill - p.withoutSkill;
    complete++; deltaSum += delta;
    const outcome = delta > 0 ? 'win' : delta < 0 ? 'loss' : 'tie';
    if (outcome === 'win') wins++; else if (outcome === 'loss') losses++; else ties++;
    rows.push({ id: p.id, outcome, delta: +delta.toFixed(3) });
  }
  const issues = incomplete.length
    ? [`INCOMPLETE ${incomplete.length} 对未跑齐, 不许拿完整子集宣称增益`] : [];
  return { ...verdict(issues), wins, losses, ties, timeouts,
    incomplete, complete, total: pairs.length,
    meanDelta: complete ? +(deltaSum / complete).toFixed(3) : null, rows };
}

// §11.1 仅核对已冻结的未见题清单与首稿账。历史完整性和盲评独立性另审。
export function transferAudit(plan, results) {
  const errors = [];
  const fail = () => ({ ok: false, verdict: 'FAIL', errors });
  const key = v => isStr(v) ? v.trim().normalize('NFC') : '';
  if (!Array.isArray(plan?.history) || !Array.isArray(plan?.heldOut)
      || !plan.heldOut.length || !Array.isArray(results)) {
    errors.push('expected history[], nonempty heldOut[], results[]');
    return fail();
  }
  const seen = new Set(), families = new Set(), ids = new Set();
  // family 是同一原题的变体组。历史中允许多个变体，新题每组只取一次。
  for (const group of ['history', 'heldOut']) {
    for (const row of plan[group]) {
      const id = key(row?.id), family = key(row?.family);
      if (!id || !family) { errors.push(group + ': id and family required'); continue; }
      if (group === 'heldOut') {
        if (seen.has(id) || families.has(family)) errors.push(id + ': reused id or family');
        ids.add(id);
      }
      seen.add(id);
      families.add(family);
    }
  }
  const reuse = { direct: 0, parameters: 0, code: 0, timeout: 0 };
  const scored = new Map();
  const validScore = x => Number.isFinite(x) && x >= 1 && x <= 5;
  for (const row of results) {
    const id = key(row?.id);
    if (!ids.has(id) || scored.has(id)) {
      errors.push(id + ': unexpected or duplicate result');
      continue;
    }
    if (row.status === 'timeout' && row.candidate == null && validScore(row.baseline)) {
      reuse.timeout++;
      scored.set(id, { id, status: 'timeout' });
    } else if (row.status === 'scored' && ['direct', 'parameters', 'code'].includes(row.reuse)
        && validScore(row.baseline) && validScore(row.candidate)) {
      reuse[row.reuse]++;
      scored.set(id, { id, withoutSkill: row.baseline, withSkill: row.candidate });
    } else errors.push(id + ': invalid first-draft result');
  }
  for (const id of ids) if (!scored.has(id)) errors.push(id + ': missing valid result');
  if (errors.length) return fail();
  const paired = liftAccount([...scored.values()]);
  return { ok: true, verdict: 'PASS', scope: 'ledger-only', reuse,
    reuseRate: (reuse.direct + reuse.parameters) / ids.size, paired };
}

// 4. 合成题集可用性: 逐字 prompt + 判据 + held-out 显式标记, 缺一整集拒绝。
export function evalDatasetAudit(cases) {
  if (!Array.isArray(cases) || cases.length === 0)
    throw new TypeError('skill-eval: cases must be non-empty array');
  const issues = [];
  let heldOut = 0;
  for (const c of cases) {
    const id = isStr(c?.id) ? c.id : '(no-id)';
    if (!isStr(c?.id)) issues.push('题缺 id');
    if (!isStr(c?.promptVerbatim)) issues.push(`${id} 缺逐字 prompt`);
    if (!isStr(c?.criteria)) issues.push(`${id} 缺判据`);
    if (typeof c?.heldOut !== 'boolean') issues.push(`${id} held-out 标记未显式声明`);
    else if (c.heldOut) heldOut++;
  }
  if (heldOut === 0) issues.push('整集无 held-out 题: 测的是背题不是泛化');
  return { ...verdict(issues), heldOut, total: cases.length,
    usable: issues.length === 0 };
}

// 5. 外部目录分母快照: 日期+口径+作者自述标记齐全且不超 30 天。
export function catalogSnapshotAudit(specHead, today) {
  const head = String(specHead ?? '');
  const issues = [];
  const m = head.match(/快照[^\d]*(\d{4}-\d{2}-\d{2})/)
    || head.match(/(\d{4}-\d{2}-\d{2})/);
  if (!m) issues.push('规格头无快照日期: 分母引用必过期');
  if (!/口径/.test(head)) issues.push('规格头无计数口径');
  if (!/作者自述|自述/.test(head)) issues.push('规格头无作者自述标记');
  let ageDays = null;
  if (m) {
    const t = Date.parse(today ?? new Date().toISOString().slice(0, 10));
    ageDays = Math.round((t - Date.parse(m[1])) / 86400000);
    if (!(ageDays >= 0)) issues.push('快照日期在未来或不可解析');
    else if (ageDays > 30) issues.push(`快照已 ${ageDays} 天超 30 天判 stale, 需复核分母`);
  }
  return { ...verdict(issues), snapshotDate: m?.[1] ?? null, ageDays,
    stale: issues.length > 0 };
}
