// detail/astra-studio @bound PARTIAL Astra 工作室手册纯核
// (spec/astra-studio-mechanisms.md): 规则审计先删后加/effort 档位路由/
// 上下文悬崖交接/缓存前缀冻结/看片 QA 停机/persistent 准入转向/
// brief 七问。只学机制原创实现, 不复制 prompt 原文与价格表;
// 模型/价格/跑分作者自述不作定数, 阈值 estimated。
const isStr = v => typeof v === 'string' && v.trim().length > 0;
const verdict = issues => ({ pass: issues.length === 0, issues });

// 1. 规则审计: rules=[{id,kind,security?,failureEvidence?}]
// kind: convention|security|parsed-format -> KEEP; broad-style -> TEST;
// repeats-default -> CUT。安全规则单列永不触碰; 新增规则须有失败证据。
export function rulesAudit(rules, { approved = false, applyChanges = false } = {}) {
  if (!Array.isArray(rules) || rules.length === 0)
    throw new TypeError('astra-studio: rules must be non-empty array');
  const issues = [], table = { keep: [], test: [], cut: [], security: [] };
  for (const r of rules) {
    if (!isStr(r?.id)) { issues.push('规则缺 id'); continue; }
    if (r.security || r.kind === 'security') { table.security.push(r.id); continue; }
    if (['convention', 'parsed-format'].includes(r.kind)) table.keep.push(r.id);
    else if (r.kind === 'broad-style') table.test.push(r.id);
    else if (r.kind === 'repeats-default') table.cut.push(r.id);
    else if (r.kind === 'new') {
      if (!isStr(r.failureEvidence)) issues.push(`新规则 ${r.id} 无真实失败证据, 不许加回`);
      else table.keep.push(r.id);
    } else issues.push(`规则 ${r.id} kind 未知: ${r.kind}`);
  }
  if (applyChanges && !approved) issues.push('审计只出表: 未批准不许落盘改规则');
  return { ...verdict(issues), table };
}

// 2. 档位路由: phase plan|storyboard|build|hard-bug|quick|long-run
export function effortRoute({ phase, errorCost = 'normal', persistent = false, effort = null } = {}) {
  const issues = [];
  if (persistent && effort) issues.push('persistent 与固定 effort 互斥, 二选一');
  let route;
  if (persistent || phase === 'long-run') route = 'persistent';
  else if (['plan', 'storyboard', 'hard-bug'].includes(phase)) route = 'high';
  else if (phase === 'quick') route = 'low';
  else if (phase === 'build') route = errorCost === 'high' ? 'max' : 'medium';
  else { issues.push(`phase 未知: ${phase}`); route = null; }
  if (route === 'max' && errorCost !== 'high') issues.push('max 只许答错代价高于运行代价时');
  return { ...verdict(issues), route };
}

// 3. 上下文悬崖: cliff 由宿主声明传入 (数值不入包); 越线整单重算。
export function contextBudgetAudit({ inputTokens, cliff, handoffFile = null, scopedFiles = null } = {}) {
  const issues = [];
  if (!(inputTokens >= 0) || !(cliff > 0)) throw new TypeError('astra-studio: inputTokens/cliff 须为正数');
  const ratio = inputTokens / cliff;
  if (ratio > 1 && !isStr(handoffFile)) issues.push('越上下文悬崖: 先写短状态文件交接再继续, 不拖全记录');
  if (ratio > 0.9 && ratio <= 1 && !isStr(handoffFile)) issues.push('逼近悬崖 (>90%): 预备交接状态文件');
  if (scopedFiles != null && (!Array.isArray(scopedFiles) || scopedFiles.length === 0
    || scopedFiles.includes('*') || scopedFiles.includes('whole-repo')))
    issues.push('每步只喂当前步需要的文件, 不喂整仓');
  return { ...verdict(issues), ratio: Math.round(ratio * 1000) / 1000 };
}

// 4. 缓存前缀: sections=[{name,frozen,volatileContent?}] 冻结在前易变在后。
export function cachePrefixAudit(sections) {
  if (!Array.isArray(sections) || sections.length === 0)
    throw new TypeError('astra-studio: sections must be non-empty array');
  const issues = [];
  let seenVolatile = false;
  for (const s of sections) {
    if (s.frozen && seenVolatile) issues.push(`冻结段 ${s.name} 排在易变段之后, 前缀缓存全失效`);
    if (!s.frozen) seenVolatile = true;
    if (s.frozen && s.volatileContent) issues.push(`冻结段 ${s.name} 含时间戳/当轮变量, 顶部一改后面全全价`);
  }
  return verdict(issues);
}

// 5. 看片 QA: 五查齐全+时间戳+第二遍零问题才停。
export const WATCH_QA_CHECKS = Object.freeze(['motion', 'contact', 'audioSync', 'textReadable', 'edges']);
export function watchQaAudit({ watchedFull = false, withSound = false, checks = {}, issuesFound = [], secondWatchClean = null } = {}) {
  const issues = [];
  if (!watchedFull) issues.push('没看完整片不许报结论');
  if (!withSound) issues.push('须带声看 (音画同步查不了)');
  for (const c of WATCH_QA_CHECKS) if (!checks[c]) issues.push(`QA 缺查: ${c}`);
  for (const f of issuesFound)
    if (!(typeof f?.atSeconds === 'number' && f.atSeconds >= 0)) issues.push('问题缺时间戳, 查不了等于没查');
  const canStop = watchedFull && secondWatchClean === true;
  if (secondWatchClean === null) issues.push('停机须第二遍整片确认, 第一遍零问题不算停');
  return { ...verdict(issues), canStop };
}

// 6. Persistent 准入 + 转向不重启。
export function persistentRunAudit({ measurableDone = false, budgetSet = false, spendAlert = false,
  isolated = false, approaches = 0, loserLogged = false, impossibleHandling = null } = {}) {
  const issues = [];
  if (!measurableDone) issues.push('done 不可测不许开长跑 (做得更好跑几小时也证明不了)');
  if (!budgetSet || !spendAlert) issues.push('预算与花费提醒先设');
  if (!isolated) issues.push('长跑在空目录/分支隔离区, 不在真实工作区');
  if (approaches < 2 || !loserLogged) issues.push('至少试两条路线并记录输家为什么输');
  if (impossibleHandling !== 'stop-and-report') issues.push('目标不可能须停下报告, 不许缩小版冒充原目标');
  return verdict(issues);
}
export function steerAudit({ goalKept = false, deadlineKept = false, recheckScope = null } = {}) {
  const issues = [];
  if (!goalKept) issues.push('转向改了原目标: 须重新批准, 不是转向');
  if (!deadlineKept) issues.push('转向截止不变, 改截止须重新批准');
  if (recheckScope !== 'affected-only') issues.push('转向只重查受影响部分, 不全量重跑也不漏查');
  return verdict(issues);
}

// 7. Brief 七问: 产物/观众/感受/硬限/done/时限/做不到怎么办。
export const BRIEF_FIELDS = Object.freeze(
  ['outcome', 'audience', 'feeling', 'limits', 'doneCheck', 'timeBudget', 'fallback']);
export function briefAudit(brief = {}) {
  const issues = BRIEF_FIELDS.filter(f => !isStr(brief[f]) && !(typeof brief[f] === 'number' && brief[f] > 0))
    .map(f => `brief 缺 ${f}`);
  if (isStr(brief.feeling) && brief.feeling.trim().split(/[\s,，、]+/).filter(Boolean).length > 6)
    issues.push('feeling 三词加一参考, 写长了等于没定方向');
  return verdict(issues);
}
