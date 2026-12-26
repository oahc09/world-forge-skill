// detail/eval-parallel-gates @bound PARTIAL 评测防自欺纯核
// (spec/eval-parallel-mechanisms.md): Tier2/3 可行性与结论封顶、评审独立性审计、
// 盲评左右翻转探针、指标防刷分、配对显著性、答案泄漏 lint。
// 全部零依赖纯函数: 只判证据账是否自洽, 不判画面好不好, 不冒充真跑 Tier2/3。
// 阈值均为 estimated 起始带, 未经人工标注样本标定。2026-12-26 评测线新增。
const isStr = v => typeof v === 'string' && v.trim().length > 0;
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const round3 = v => Math.round(v * 1000) / 1000;

// ---------- 1. Tier2/3 可行性: 缺什么、能宣称到哪 ----------
// env 每项 true=已实测具备, false=实测缺失, undefined=没查过。
// 没查过与缺失同判 BLOCKED: 「不知道有没有 Docker」不许当有。
export function tierFeasibilityAudit(env = {}) {
  const need = {
    tier2: [['embeddingProvider', 'embedding 服务(语义去重)'],
      ['chatProvider', 'chat 模型(簇内分析)']],
    tier3: [['agentProvider', 'agent 模型服务'], ['sandbox', '隔离沙箱(Docker 等)'],
      ['dataset', '评测题集'], ['heldOutSplit', 'held-out 切分'],
      ['pairedArms', '有/无技能配对两臂'], ['equalBudget', '两臂等预算']],
  };
  const tiers = {};
  for (const [tier, reqs] of Object.entries(need)) {
    const missing = [], unknown = [];
    for (const [key, label] of reqs) {
      if (env[key] === false) missing.push(label);
      else if (env[key] !== true) unknown.push(label);
    }
    tiers[tier] = {
      status: (missing.length || unknown.length) ? 'BLOCKED' : 'READY',
      missing, unknown,
    };
  }
  // 结论封顶: Tier3 没真跑, 最多宣称「记账法自洽/方向证据」, 不许宣称技能有效。
  const claimCeiling = tiers.tier3.status === 'READY'
    ? '可宣称配对 lift(仍须过显著性与防刷分门)'
    : '封顶 PARTIAL: 只许宣称记账法自洽与方向证据, 不许宣称技能有效';
  return { tiers, claimCeiling,
    pass: tiers.tier2.status === 'READY' && tiers.tier3.status === 'READY' };
}

// ---------- 2. 评审独立性审计 ----------
// round: { authorIds:[], generatorModel, judges:[{id, model, sessionId,
//   blinded, sawOtherScores, sawProcess, orderSeed}] }
export function judgeIndependenceAudit(round = {}) {
  const judges = Array.isArray(round.judges) ? round.judges : [];
  const issues = [], warnings = [];
  if (judges.length < 2) issues.push(`独立评审 ${judges.length} 名 <2: 结论降方向证据`);
  const ids = new Set(), sessions = new Set(), seeds = new Set();
  for (const j of judges) {
    if (!isStr(j?.id)) { issues.push('评审缺 id'); continue; }
    if (ids.has(j.id)) issues.push(`评审 ${j.id} 重复计数: 同一人不许算两名`);
    ids.add(j.id);
    if ((round.authorIds ?? []).includes(j.id))
      issues.push(`评审 ${j.id} 是作者本人: 自评不算盲评`);
    if (!isStr(j.sessionId)) issues.push(`评审 ${j.id} 缺 sessionId: 独立性不可证`);
    else if (sessions.has(j.sessionId))
      issues.push(`评审 ${j.id} 与他人同 session: 看过上下文不算独立`);
    else sessions.add(j.sessionId);
    if (j.blinded !== true) issues.push(`评审 ${j.id} 未声明盲评(blinded!==true)`);
    if (j.sawOtherScores === true) issues.push(`评审 ${j.id} 看过他人分数`);
    if (j.sawProcess === true) issues.push(`评审 ${j.id} 看过生成过程/自评`);
    if (j.orderSeed === undefined) warnings.push(`评审 ${j.id} 无呈现序种子: 顺序不可复现`);
    else if (seeds.has(j.orderSeed))
      warnings.push(`评审 ${j.id} 与他人同呈现序: 位置偏差同向叠加`);
    else seeds.add(j.orderSeed);
    if (isStr(round.generatorModel) && j.model === round.generatorModel)
      warnings.push(`评审 ${j.id} 与生成者同模型: 自我偏好风险, 宜换模型族`);
  }
  const models = new Set(judges.map(j => j?.model).filter(isStr));
  if (judges.length >= 2 && models.size === 1)
    warnings.push('全部评审同一模型: 一致可能只是同偏见, 非真独立');
  return { pass: issues.length === 0, issues, warnings,
    judgeCount: judges.length, distinctModels: models.size };
}

// ---------- 3. 盲评翻转探针(左右换序一致性) ----------
// pairs: [{id, winnerFirst, winnerSwapped}] winner 为候选身份 'A'|'B'|'tie'
// (已按身份重映射, 不是槽位)。firstSlotOfA: 首轮 A 在左('left')或右。
// 判读: 两序同选同一身份才算方向成立; 翻转=弃权, 不许记平局半分冒充胜场;
// 翻转全倒向同一槽位=位置偏差实锤(噪声翻转应两向大致均等)。
export function flipProbeAudit(pairs, { maxFlipRate = 0.25, minCoverage = 0.5 } = {}) {
  if (!Array.isArray(pairs) || pairs.length === 0)
    throw new TypeError('eval-parallel: pairs must be non-empty array');
  let consistentA = 0, consistentB = 0, flips = 0, ties = 0, invalid = 0;
  let flipToFirstSlot = 0, flipToSecondSlot = 0;
  for (const p of pairs) {
    const ok = ['A', 'B', 'tie'].includes(p?.winnerFirst)
      && ['A', 'B', 'tie'].includes(p?.winnerSwapped);
    if (!ok) { invalid++; continue; }
    if (p.winnerFirst === 'tie' && p.winnerSwapped === 'tie') { ties++; continue; }
    if (p.winnerFirst === p.winnerSwapped) {
      if (p.winnerFirst === 'A') consistentA++; else consistentB++;
      continue;
    }
    if (p.winnerFirst === 'tie' || p.winnerSwapped === 'tie') { ties++; continue; }
    flips++;
    // 首轮赢家身份在首轮占的槽位: A 的槽位已知则可判翻转倒向哪槽
    const firstWinnerSlot = p.firstSlotOfA === 'left'
      ? (p.winnerFirst === 'A' ? 'left' : 'right')
      : p.firstSlotOfA === 'right'
        ? (p.winnerFirst === 'A' ? 'right' : 'left') : null;
    if (firstWinnerSlot === 'left') flipToFirstSlot++;
    else if (firstWinnerSlot === 'right') flipToSecondSlot++;
  }
  const n = pairs.length, directional = consistentA + consistentB;
  const flipRate = flips / n, coverage = directional / n;
  const issues = [];
  if (invalid) issues.push(`${invalid} 对裁决非法/缺失: 不进分母冒充`);
  if (flipRate > maxFlipRate)
    issues.push(`翻转率 ${round3(flipRate)} > ${maxFlipRate}: 评审在判位置不在判内容`);
  if (coverage < minCoverage)
    issues.push(`方向覆盖率 ${round3(coverage)} < ${minCoverage}: 多数对判不出方向, 胜率不可信`);
  const slotKnown = flipToFirstSlot + flipToSecondSlot;
  if (slotKnown >= 4 && Math.max(flipToFirstSlot, flipToSecondSlot) / slotKnown >= 0.75)
    issues.push(`翻转 ${flipToFirstSlot}:${flipToSecondSlot} 单向倒槽: 位置偏差实锤(噪声应两向均等)`);
  return { pass: issues.length === 0, issues, total: n,
    consistentA, consistentB, flips, ties, invalid,
    flipRate: round3(flipRate), coverage: round3(coverage),
    // 只认一致胜场; 翻转弃权。tieHalfWinRate 仅作敏感性对照, 不许作标题胜率。
    winRateA: directional ? round3(consistentA / directional) : null,
    tieHalfWinRateA: round3((consistentA + flips / 2 + ties / 2) / n),
    flipToFirstSlot, flipToSecondSlot };
}

// ---------- 4. 配对显著性: 符号翻转置换检验 ----------
// deltas: 每对 (withSkill - withoutSkill)。n<6 判 INDETERMINATE:
// 样本太小, 再大的均值差也分不清是技能还是运气(起始带 estimated)。
export function pairedLiftStats(deltas) {
  if (!Array.isArray(deltas) || deltas.length === 0
    || deltas.some(d => !isNum(d)))
    throw new TypeError('eval-parallel: deltas must be non-empty finite numbers');
  const n = deltas.length;
  const mean = deltas.reduce((s, d) => s + d, 0) / n;
  const wins = deltas.filter(d => d > 0).length;
  const losses = deltas.filter(d => d < 0).length;
  if (n < 6) return { verdict: 'INDETERMINATE', n, meanDelta: round3(mean),
    wins, losses, pValue: null,
    reason: `配对 n=${n} <6: 只报个案与方向, 不作显著性结论` };
  // 精确置换: 2^n 种符号翻转(n<=20 全枚举, 超出用确定性伪随机抽样 20000 次)
  const obs = Math.abs(deltas.reduce((s, d) => s + d, 0));
  let extreme = 0, total = 0;
  if (n <= 20) {
    total = 2 ** n;
    for (let mask = 0; mask < total; mask++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += (mask >> i) & 1 ? deltas[i] : -deltas[i];
      if (Math.abs(s) >= obs - 1e-12) extreme++;
    }
  } else {
    total = 20000; let seed = 0x9e3779b9;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    for (let t = 0; t < total; t++) {
      let s = 0;
      for (const d of deltas) s += rnd() < 0.5 ? d : -d;
      if (Math.abs(s) >= obs - 1e-12) extreme++;
    }
  }
  const p = extreme / total;
  return { verdict: p <= 0.05 && mean > 0 ? 'LIFT_SUPPORTED'
      : p <= 0.05 && mean < 0 ? 'REGRESSION_SUPPORTED' : 'NOT_SIGNIFICANT',
    n, meanDelta: round3(mean), wins, losses, pValue: round3(p),
    method: n <= 20 ? 'exact sign-flip permutation' : 'sampled sign-flip (seeded)' };
}

// ---------- 5. 答案泄漏 lint ----------
// generationRows: 发给生成者的行; 含判据/期望/答案键即泄漏(生成者照答案写)。
// tuneIds/heldOutIds 重叠 = held-out 被调过, 测的是背题。
export function leakageAudit({ generationRows = [], tuneIds = [], heldOutIds = [] } = {}) {
  const issues = [];
  const KEY = /expected|criteria|rubric|answer[_-]?key|判据|期望行为|答案/i;
  generationRows.forEach((row, i) => {
    for (const k of Object.keys(row ?? {}))
      if (KEY.test(k)) issues.push(`生成行 ${row?.id ?? i} 含答案键 ${k}: 生成者能照答案写`);
  });
  const held = new Set(heldOutIds);
  for (const id of tuneIds)
    if (held.has(id)) issues.push(`题 ${id} 同时在 tune 与 held-out: held-out 已污染`);
  if (heldOutIds.length === 0) issues.push('无 held-out 题: 泛化未测');
  return { pass: issues.length === 0, issues };
}

// ---------- 6. 指标防刷分总门 ----------
// claim: 一次「提升」宣称的账本。任一硬伤 -> pass=false, 宣称打回。
export function antiGamingAudit(claim = {}) {
  const issues = [], warnings = [];
  const c = claim;
  if (isNum(c.frozenDenominator) && isNum(c.reportedDenominator)
    && c.reportedDenominator < c.frozenDenominator && !isStr(c.dropReason))
    issues.push(`分母 ${c.frozenDenominator}->${c.reportedDenominator} 缩水且无淘汰理由: 挑题嫌疑`);
  if (isNum(c.droppedCases) && c.droppedCases > 0 && !isStr(c.dropReason))
    issues.push(`淘汰 ${c.droppedCases} 题无理由登记`);
  if (isNum(c.predeclaredThreshold) && isNum(c.usedThreshold)
    && c.usedThreshold !== c.predeclaredThreshold)
    issues.push(`阈值事后改动 ${c.predeclaredThreshold}->${c.usedThreshold}: 看分定线`);
  if (c.thresholdPredeclared !== true)
    warnings.push('阈值未声明预注册: 达标线可能事后画');
  if (c.selfScoreInClaim === true) issues.push('宣称含自评: 自评通胀 0.2-0.7 不进结论');
  if (isNum(c.judgeCount) && c.judgeCount < 2)
    issues.push(`评审 ${c.judgeCount} 名 <2: 单评审只作方向证据`);
  if (isNum(c.budgetRatio) && (c.budgetRatio > 1.25 || c.budgetRatio < 0.8))
    issues.push(`两臂预算比 ${c.budgetRatio} 不对等: 提升可能来自投入不对称`);
  if (isNum(c.anchorDrift) && Math.abs(c.anchorDrift) > 0.75)
    issues.push(`锚漂移 ${c.anchorDrift} >0.75: 跨轮校正不可信`);
  if (isNum(c.metricDelta) && isNum(c.preferenceDelta)
    && Math.sign(c.metricDelta) !== Math.sign(c.preferenceDelta)
    && c.metricDelta !== 0 && c.preferenceDelta !== 0)
    issues.push('指标涨而二选一偏好跌(或反之): 以偏好为主判, 冲突须登记');
  if (isNum(c.bestOfN) && c.bestOfN > 1 && c.selectionCorrected !== true)
    issues.push(`best-of-${c.bestOfN} 选优未校正: 挑最好的一次报=刷分`);
  if (isNum(c.reruns) && c.reruns > 1 && c.rerunRulePredeclared !== true)
    issues.push(`重跑 ${c.reruns} 次无预声明规则: 跑到好看为止嫌疑`);
  if (c.heldOutTuned === true) issues.push('held-out 被调过: 测的是背题不是泛化');
  if (c.scaleMixed === true) issues.push('量表混比(0-10 与五维 1-5 混均值): 口径错误');
  if (c.sameCasesForTuningAndClaim === true)
    issues.push('同批题既调参又宣称进步: 进步须 held-out 新题复现');
  if (isNum(c.floorDelta) && c.floorDelta < -0.5 && !isStr(c.floorReason))
    issues.push(`地板维退步 ${c.floorDelta} 无根因: 均值掩盖灾难退步`);
  return { pass: issues.length === 0, issues, warnings };
}

// ---------- 7. 结论封顶合成 ----------
// 把上面几门合成一句人话: 这轮最多能宣称什么。
export function claimCeilingAudit({ tier, judges, flip, stats, gaming } = {}) {
  const blockers = [];
  if (!tier || tier.tiers?.tier3?.status !== 'READY')
    blockers.push('Tier3 未真跑(缺密钥/沙箱/题集等)');
  if (!judges?.pass) blockers.push('评审独立性未过门');
  if (flip && !flip.pass) blockers.push('翻转探针未过门');
  if (!stats || stats.verdict !== 'LIFT_SUPPORTED')
    blockers.push(`配对显著性未成立(${stats?.verdict ?? '未算'})`);
  if (!gaming?.pass) blockers.push('防刷分门未过');
  const level = blockers.length === 0 ? 'CONFIRMED'
    : blockers.length === 1 && blockers[0].startsWith('Tier3') ? 'PARTIAL' : 'DIRECTION_ONLY';
  return { level, blockers,
    sentence: level === 'CONFIRMED' ? '可宣称技能带来配对提升(带分母与 p 值报)'
      : level === 'PARTIAL' ? '只许宣称记账自洽+方向证据, 技能有效性未证实'
      : '只许报个案与方向, 不许宣称提升' };
}
