// detail/eval-freeze @exact PARTIAL 冻结评测集纯核
// (spec/eval-freeze-four-arm-mechanisms.md §2, 任务 25): 清单格式与
// 单向状态流转、planHash 总哈希承诺、排除清单重叠判污染、近重复标记、
// 包内泄漏扫描、种子承诺、密封折切分、配额与题数审计。
// 纪律: 题面本体不进包——清单只存 promptHash; 泄漏扫描只报题号与
// 路径, 永不回显题面。零依赖纯函数, fail-closed: 查不了的判未过,
// 不判通过。本件只证明账目自洽, 不证明题集真独立/真未泄漏:
// 哈希对得上只说明"与承诺一致", 题面是否早被看过它无从知道。
const isStr = v => typeof v === 'string' && v.trim().length > 0;
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
export const HASH_RE = /^[0-9a-f]{64}$/;

// ---------- SHA-256 (纯 JS, 同步; 浏览器与 Node 同结果) ----------
// 为什么不用宿主 crypto: detail 纯核要能在浏览器里同步算承诺哈希,
// 且同一输入在任何宿主必须逐位一致。实现按 FIPS 180-4, 单测对
// 已知向量 (空串/abc) 钉死, 不许悄悄漂移。
const K256 = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
const rotr = (x, n) => (x >>> n) | (x << (32 - n));
export function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text));
  const bitLen = bytes.length * 8;
  const padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 4, bitLen >>> 0);
  dv.setUint32(padded.length - 8, Math.floor(bitLen / 2 ** 32));
  let h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Uint32Array(64);
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K256[i] + w[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0;
      d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h = h.map((v, i) => (v + [a, b, c, d, e, f, g, hh][i]) | 0);
  }
  return h.map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

// 规范 JSON: 对象键排序、数组保序、undefined 字段剔除。哈希承诺的
// 前提是同一逻辑内容永远序列化成同一串, 否则改个键序就"事后改计划"。
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object')
    return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value))
    return '[' + value.map(canonicalJson).join(',') + ']';
  const keys = Object.keys(value).filter(k => value[k] !== undefined).sort();
  return '{' + keys.map(k =>
    JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
}
export const hashCanonical = value => sha256Hex(canonicalJson(value));

// ---------- 1. 状态单向流转 ----------
// sealed(密封未见) -> revealed(已揭给生成者) -> consumed(已消耗,
// 进回归集); 任一在役状态可判 contaminated(污染作废)或 retired
// (退役); consumed/contaminated 只能再退役。没有回头路: 揭过的题
// 不能再装没见过, 消耗过的题不能回流 held-out。
export const ITEM_STATES = ['sealed', 'revealed', 'consumed',
  'contaminated', 'retired'];
export const STATE_TRANSITIONS = {
  sealed: ['revealed', 'contaminated', 'retired'],
  revealed: ['consumed', 'contaminated', 'retired'],
  consumed: ['retired'],
  contaminated: ['retired'],
  retired: [],
};
export const canTransition = (from, to) =>
  (STATE_TRANSITIONS[from] ?? []).includes(to);

// history: 该题历次状态数组 (首项须 sealed)。逐跳核对合法性,
// 末项须与 item.state 一致; 无 history 时只核 state 本身合法并
// 标 unverified——没有流转记录就不能证明它没被揭过又塞回去。
export function stateHistoryAudit(item) {
  const issues = [];
  if (!ITEM_STATES.includes(item?.state))
    issues.push(`${item?.id ?? '(no-id)'}: state 非法 (${item?.state})`);
  const hist = item?.history;
  if (!Array.isArray(hist) || hist.length === 0)
    return { pass: issues.length === 0, verified: false, issues,
      note: '无流转记录: 状态合法但"从未揭过"不可证' };
  if (hist[0] !== 'sealed')
    issues.push(`${item.id}: history 首项须 sealed, 实为 ${hist[0]}`);
  for (let i = 1; i < hist.length; i++)
    if (!canTransition(hist[i - 1], hist[i]))
      issues.push(`${item.id}: 非法流转 ${hist[i - 1]} -> ${hist[i]} (单向, 不许回头/跳级)`);
  if (hist[hist.length - 1] !== item.state)
    issues.push(`${item.id}: history 末项 ${hist[hist.length - 1]} 与 state ${item.state} 不一致`);
  return { pass: issues.length === 0, verified: issues.length === 0, issues };
}

// ---------- 2. 清单格式与配额/题数审计 ----------
// item: {id, promptHash(sha256 hex), stratum(分层), family?(同原题
// 变体组), constraints(约束对象: 资产禁令/画幅/时长等, 须显式声明,
// 空对象=显式无约束), state, history?, shingles?(近重复指纹哈希组)}
// 清单出现 prompt/promptVerbatim/text 字段即拒: 题面本体不进包。
const PROMPT_FIELDS = ['prompt', 'promptVerbatim', 'text', 'question'];
export function manifestAudit(manifest, { targetTotal = null } = {}) {
  const issues = [], warnings = [];
  const items = manifest?.items;
  if (!Array.isArray(items) || items.length === 0)
    return { pass: false, issues: ['manifest.items 须非空数组'], warnings,
      total: 0, strata: {} };
  const ids = new Set(), hashes = new Set(), strata = {};
  let unverifiedHistory = 0;
  for (const it of items) {
    const id = isStr(it?.id) ? it.id : '(no-id)';
    if (!isStr(it?.id)) issues.push('题缺 id');
    else if (ids.has(it.id)) issues.push(`${id}: id 重复`);
    else ids.add(it.id);
    if (!HASH_RE.test(it?.promptHash ?? ''))
      issues.push(`${id}: promptHash 须 64 位小写 hex sha256`);
    else if (hashes.has(it.promptHash))
      issues.push(`${id}: promptHash 与他题重复 (同题两号)`);
    else hashes.add(it.promptHash);
    if (!isStr(it?.stratum)) issues.push(`${id}: 缺分层 stratum`);
    else strata[it.stratum] = (strata[it.stratum] ?? 0) + 1;
    if (!isObj(it?.constraints))
      issues.push(`${id}: constraints 须显式对象 (无约束写 {}, 不许缺省猜)`);
    for (const f of PROMPT_FIELDS)
      if (it && f in it)
        issues.push(`${id}: 清单含题面字段 ${f}: 题面本体不进包, 只存 promptHash`);
    const sh = stateHistoryAudit(it ?? {});
    issues.push(...sh.issues);
    if (!sh.verified && sh.pass) unverifiedHistory++;
  }
  if (unverifiedHistory)
    warnings.push(`${unverifiedHistory} 题无流转记录: "从未揭过"不可证, 结论须带此限定`);
  // 配额: quotas 声明了就逐层对账, 层外有题/层内缺题都算漂移。
  const quotas = manifest?.quotas;
  if (!isObj(quotas) || Object.keys(quotas).length === 0)
    issues.push('manifest.quotas 缺失: 分层配额须冻结前声明');
  else {
    let quotaSum = 0;
    for (const [s, q] of Object.entries(quotas)) {
      if (!Number.isInteger(q) || q < 0) {
        issues.push(`配额 ${s}=${q} 须非负整数`); continue;
      }
      quotaSum += q;
      if ((strata[s] ?? 0) !== q)
        issues.push(`分层 ${s}: 配额 ${q} 实有 ${strata[s] ?? 0}`);
    }
    for (const s of Object.keys(strata))
      if (!(s in quotas)) issues.push(`分层 ${s} 未在配额内声明 (实有 ${strata[s]})`);
    if (quotaSum !== items.length)
      issues.push(`配额合计 ${quotaSum} != 题数 ${items.length}`);
  }
  const target = targetTotal ?? manifest?.targetTotal ?? null;
  if (target !== null && items.length !== target)
    issues.push(`题数 ${items.length} != 冻结目标 ${target} (分母不许事后缩)`);
  return { pass: issues.length === 0, issues, warnings,
    total: items.length, strata, targetTotal: target };
}

// ---------- 3. planHash 总哈希承诺 ----------
// 承诺覆盖: 题单(id/hash/分层/family/约束) + 配额 + 量表 + 阈值 +
// 预算。开跑前算好 planHash 公布/落盘; 跑完重算, 对不上=计划被
// 事后改过 (含改阈值), 整轮判负。state/history 不进承诺: 流转是
// 执行过程, 不是计划本身; 但题的增删换、约束改动必改哈希。
export function planHashOf(plan) {
  const items = [...(plan?.items ?? [])]
    .map(it => ({ id: it.id, promptHash: it.promptHash,
      stratum: it.stratum, family: it.family ?? null,
      constraints: it.constraints ?? null }))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return hashCanonical({ items, quotas: plan?.quotas ?? null,
    rubric: plan?.rubric ?? null, thresholds: plan?.thresholds ?? null,
    budget: plan?.budget ?? null });
}
export function planHashAudit(plan, expectedHash) {
  const actual = planHashOf(plan);
  if (!HASH_RE.test(expectedHash ?? ''))
    return { pass: false, actual, expected: expectedHash ?? null,
      issues: ['无冻结 planHash 承诺: 事后改计划无从查, 整轮不可判'] };
  const pass = actual === expectedHash;
  return { pass, actual, expected: expectedHash,
    issues: pass ? [] : ['planHash 不匹配: 题单/配额/量表/阈值/预算有一项被事后改动, 整轮判负'] };
}

// ---------- 4. 排除清单重叠判污染 ----------
// exclusionHashes: 历史已用/已泄/开发集题面的 promptHash 全集
// (包外维护)。与冻结集任一重叠即污染: 该题测的是背题不是泛化。
// 只报题号。排除清单没给 = 没查过, fail-closed 判未过不判干净。
export function exclusionOverlapAudit(items, exclusionHashes) {
  if (!Array.isArray(exclusionHashes))
    return { pass: false, checked: false, contaminated: [],
      issues: ['排除清单未提供: 污染未查, 不许宣称独立新题'] };
  const bad = exclusionHashes.filter(h => !HASH_RE.test(h ?? ''));
  const ex = new Set(exclusionHashes);
  const contaminated = (items ?? [])
    .filter(it => ex.has(it?.promptHash)).map(it => it.id);
  const issues = [];
  if (bad.length) issues.push(`排除清单含 ${bad.length} 个非法哈希: 清单本身不可信`);
  if (contaminated.length)
    issues.push(`${contaminated.length} 题与排除清单重叠判污染: ${contaminated.join(', ')}`);
  return { pass: issues.length === 0, checked: true, contaminated,
    exclusionCount: ex.size, issues };
}

// ---------- 5. 近重复标记 ----------
// 同一原题换说法/换种子不是新题。指纹 = 题面分片哈希组 shingles
// (包外算好入清单, 不含题面), Jaccard >= threshold 标记; 同 family
// 也标记。无指纹的题近重复不可查, 计入 unverified 并使整查未过
// ——查不了不等于没有。threshold 起始带 estimated, 未标定。
export function nearDuplicateAudit(items,
  { threshold = 0.8, requireFingerprint = true } = {}) {
  const list = items ?? [], pairs = [], unverified = [];
  const sets = list.map(it => {
    const sh = Array.isArray(it?.shingles)
      ? it.shingles.filter(h => HASH_RE.test(h ?? '')) : [];
    if (sh.length === 0) unverified.push(it?.id ?? '(no-id)');
    return new Set(sh);
  });
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = sets[i], b = sets[j];
      let sim = null;
      if (a.size && b.size) {
        let inter = 0;
        for (const h of a) if (b.has(h)) inter++;
        sim = inter / (a.size + b.size - inter);
      }
      const sameFamily = isStr(list[i]?.family)
        && list[i].family === list[j]?.family;
      if (sameFamily || (sim !== null && sim >= threshold))
        pairs.push({ a: list[i].id, b: list[j].id,
          similarity: sim === null ? null : +sim.toFixed(3),
          reason: sameFamily ? 'same-family' : 'shingle-jaccard' });
    }
  const issues = [];
  if (pairs.length)
    issues.push(`${pairs.length} 对近重复/同族变体: 不是独立新题, 须剔除或合并计数`);
  if (requireFingerprint && unverified.length)
    issues.push(`${unverified.length} 题无近重复指纹: 近重复未查清 (${unverified.join(', ')})`);
  return { pass: issues.length === 0, pairs, unverified, threshold, issues };
}

// ---------- 6. 包内泄漏扫描 ----------
// prompts: 包外题面 [{id, text}] (只在扫描时传入, 不落包);
// corpus: 包内文本 [{path, text}]。归一化后整题子串命中, 或
// 8 字分片覆盖率 >= 0.5, 判泄漏。只报 {id, path}, 永不回显题面
// ——扫描报告本身不能成为泄漏渠道。题面太短 (<12 归一化字符)
// 无法可靠判, 标 unverified 不判干净。
const normalize = s => String(s ?? '').toLowerCase()
  .replace(/[^a-z0-9一-鿿]/g, '');
export function leakageScan(prompts, corpus,
  { shingleSize = 8, coverageThreshold = 0.5 } = {}) {
  if (!Array.isArray(prompts) || !Array.isArray(corpus))
    return { pass: false, checked: false, hits: [], unverified: [],
      issues: ['泄漏扫描输入缺失 (题面或包内语料): 未查不许宣称未泄漏'] };
  const docs = corpus.map(d => ({ path: d?.path ?? '(unknown)',
    norm: normalize(d?.text) }));
  const hits = [], unverified = [];
  for (const p of prompts) {
    const norm = normalize(p?.text);
    if (norm.length < 12) { unverified.push(p?.id ?? '(no-id)'); continue; }
    const shingles = new Set();
    for (let i = 0; i + shingleSize <= norm.length; i++)
      shingles.add(norm.slice(i, i + shingleSize));
    for (const doc of docs) {
      if (doc.norm.includes(norm)) {
        hits.push({ id: p.id, path: doc.path, kind: 'verbatim' });
        continue;
      }
      let covered = 0;
      for (const sh of shingles) if (doc.norm.includes(sh)) covered++;
      const coverage = shingles.size ? covered / shingles.size : 0;
      if (coverage >= coverageThreshold)
        hits.push({ id: p.id, path: doc.path, kind: 'shingle-coverage',
          coverage: +coverage.toFixed(3) });
    }
  }
  const issues = [];
  if (hits.length)
    issues.push(`${hits.length} 处包内泄漏 (只报题号): ${[...new Set(hits.map(h => h.id))].join(', ')}`);
  if (unverified.length)
    issues.push(`${unverified.length} 题题面太短无法可靠扫描: ${unverified.join(', ')}`);
  return { pass: issues.length === 0, checked: true, hits, unverified,
    scannedDocs: docs.length, issues };
}

// ---------- 7. 种子承诺 ----------
// 随机种子 (抽题/呈现序/折切分) 开跑前只公布承诺哈希, 跑完揭种子
// 复算: 防"跑完挑一个好看的种子"。种子本体不进包。
export const seedCommitment = seed =>
  sha256Hex('worldforge-seed-commitment:' + String(seed));
export function seedCommitmentAudit(seed, commitment) {
  if (!HASH_RE.test(commitment ?? ''))
    return { pass: false, issues: ['无种子承诺哈希: 种子可能事后挑'] };
  const pass = seedCommitment(seed) === commitment;
  return { pass, issues: pass ? [] :
    ['种子与承诺不匹配: 揭的不是冻结时那颗种子'] };
}

// ---------- 8. 密封折切分 ----------
// 分层轮转切折: 每层内按 sha256(seed|promptHash) 排序后轮转分到
// k 折, 每层各折题数差 <=1, 同种子同结果 (可复现), 种子未揭时
// 外人算不出哪题在哪折。用途: 分批揭题时每折构成可比, 防先揭
// 简单题刷进度。已污染/退役题不进折, 单列 excluded。
export function sealedFoldSplit(items, { folds = 5, seed = '' } = {}) {
  if (!Number.isInteger(folds) || folds < 2)
    throw new TypeError('eval-freeze: folds must be integer >= 2');
  const eligible = (items ?? []).filter(it =>
    ['sealed', 'revealed'].includes(it?.state));
  const excluded = (items ?? []).filter(it =>
    !['sealed', 'revealed'].includes(it?.state)).map(it => it.id);
  const byStratum = new Map();
  for (const it of eligible) {
    if (!byStratum.has(it.stratum)) byStratum.set(it.stratum, []);
    byStratum.get(it.stratum).push(it);
  }
  const out = Array.from({ length: folds }, () => []);
  for (const group of byStratum.values()) {
    const keyed = group.map(it =>
      ({ it, key: sha256Hex(seed + '|' + it.promptHash) }));
    keyed.sort((a, b) => a.key.localeCompare(b.key));
    const sorted = keyed.map(k => k.it);
    sorted.forEach((it, i) => out[i % folds].push(it.id));
  }
  const sizes = out.map(f => f.length);
  const balanced = Math.max(...sizes) - Math.min(...sizes) <= byStratum.size;
  return { folds: out, sizes, excluded, balanced,
    issues: balanced ? [] : ['折间题数失衡: 分层轮转被破坏'] };
}

// ---------- 9. 冻结集总门 ----------
// 合成判定: 清单/配额 + planHash 承诺 + 排除重叠 + 近重复 +
// (可选)泄漏扫描。任一硬伤 FAIL; 排除清单/指纹没给这类"没查"
// 同样 FAIL (fail-closed), 报告里写清是没查还是查出问题。
export function frozenSetAudit(plan, { expectedPlanHash = null,
  exclusionHashes = null, prompts = null, corpus = null } = {}) {
  const manifest = manifestAudit(plan);
  const hash = planHashAudit(plan, expectedPlanHash ?? plan?.planHash);
  const exclusion = exclusionOverlapAudit(plan?.items ?? [], exclusionHashes);
  const nearDup = nearDuplicateAudit(plan?.items ?? []);
  const leakage = (prompts !== null || corpus !== null)
    ? leakageScan(prompts, corpus) : null;
  const parts = { manifest, planHash: hash, exclusion, nearDuplicate: nearDup,
    ...(leakage ? { leakage } : {}) };
  const issues = Object.values(parts).flatMap(p => p.issues ?? []);
  const warnings = manifest.warnings ?? [];
  return { pass: issues.length === 0,
    verdict: issues.length === 0 ? 'PASS' : 'FAIL',
    total: manifest.total, strata: manifest.strata,
    planHash: hash.actual, parts, issues, warnings,
    claimCeiling: '只证明清单/承诺/污染账自洽; 题集真独立、真未被看过, '
      + '仍靠包外保管与揭题纪律, 本门无从证明' };
}
