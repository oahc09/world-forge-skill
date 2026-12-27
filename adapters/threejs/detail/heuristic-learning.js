// detail/heuristic-learning @approx
// 启发式学习审计:反馈直接改代码时,探针要有判别力、选择要隔离、
// 反馈带宽要受控、协议要披露。规格 spec/heuristic-learning-mechanisms.md,台账 §161。

// 1. 候选分歧:所有候选在探针输入上决定全同 = 探针无判别力,换输入再比。
//    decisions: [[候选A在各探针的决定...],[候选B...],...]
export function candidateDivergenceAudit(decisions) {
  if (!Array.isArray(decisions) || decisions.length < 2) throw new Error('candidateDivergenceAudit: need >=2 candidates');
  const n = decisions[0].length;
  if (!n || decisions.some(d => d.length !== n)) throw new Error('candidateDivergenceAudit: ragged probes');
  let divergent = 0;
  for (let i = 0; i < n; i++) if (new Set(decisions.map(d => String(d[i]))).size > 1) divergent++;
  return { pass: divergent > 0, divergent, probes: n };
}

// 2. 调参 streak:同一结构只调参连续>=2轮,必须暂停查共同假设并提推翻实验。
export function tuningStreakAudit(roundKinds, { assumptionProbePlanned = false } = {}) {
  if (!Array.isArray(roundKinds)) throw new Error('tuningStreakAudit: bad input');
  let streak = 0;
  for (let i = roundKinds.length - 1; i >= 0 && roundKinds[i] === 'tune'; i--) streak++;
  const needsProbe = streak >= 2;
  return { pass: !needsProbe || assumptionProbePlanned, streak, needsProbe };
}

// 3. 选择锦标赛:候选隔离、提交冻结后排名、留出集选择后才释放、破平规则预定。
export function selectionTournamentAudit({ candidates = 0, isolated = false, frozenBeforeRank = false, holdoutReleasedAfterSelection = false, tieBreakPredeclared = false } = {}) {
  const issues = [];
  if (candidates < 2) issues.push('candidates<2: no tournament');
  if (!isolated) issues.push('candidates not isolated: leakage');
  if (!frozenBeforeRank) issues.push('not frozen before ranking');
  if (!holdoutReleasedAfterSelection) issues.push('holdout released before selection: selection contaminated');
  if (!tieBreakPredeclared) issues.push('tie-break not predeclared');
  return { pass: issues.length === 0, issues };
}

// 4. 反馈带宽:只许标量汇总(胜率/分数);泄漏对手细节/对照臂内容判 fail。
export function feedbackBandwidthAudit({ scalarFields = [], leakedFields = [] } = {}) {
  const issues = [];
  if (!scalarFields.length) issues.push('no scalar feedback declared');
  if (leakedFields.length) issues.push(`leaked beyond scalar: ${leakedFields.join(',')}`);
  return { pass: issues.length === 0, issues };
}

// 5. 四账:改对/改错/始终错/始终对同批样本;只报改对不报改错判 fail。
export function fixLedgerAudit({ fixed = 0, broken = 0, stillWrong = 0, stillRight = 0, brokenReported = true } = {}) {
  const total = fixed + broken + stillWrong + stillRight;
  if (!(total > 0)) throw new Error('fixLedgerAudit: empty ledger');
  const issues = [];
  if (broken > 0 && !brokenReported) issues.push('broken cases hidden');
  return { pass: issues.length === 0, net: fixed - broken, total, issues };
}

// 6. 协议敏感:调参用过的开局/案例必须披露;无扰动探针(sticky/翻转/换种子)不许宣称稳健。
export function protocolSensitivityAudit({ tuningOverlapDisclosed = false, perturbationProbeRun = false, claimRobust = false } = {}) {
  const issues = [];
  if (!tuningOverlapDisclosed) issues.push('tuning overlap undisclosed');
  if (claimRobust && !perturbationProbeRun) issues.push('robust claimed without perturbation probe');
  return { pass: issues.length === 0, issues };
}

// 7. 刷新最好成绩后必须尝试删减/合并旧规则并复测;只加不删是堆积。
export function simplificationAudit({ bestRefreshed = false, deletionAttempted = false, retested = false } = {}) {
  if (!bestRefreshed) return { pass: true, issues: [] };
  const issues = [];
  if (!deletionAttempted) issues.push('best refreshed but no simplification attempted');
  if (deletionAttempted && !retested) issues.push('simplified without retest');
  return { pass: issues.length === 0, issues };
}

// 8. 迁移规则三件套:触发条件+可复用检查+适用边界,状态必须是假说待检验。
export function transferRuleAudit({ trigger = '', check = '', boundary = '', status = '' } = {}) {
  const issues = [];
  if (!trigger) issues.push('no trigger condition');
  if (!check) issues.push('no reusable check');
  if (!boundary) issues.push('no boundary');
  if (status !== 'hypothesis') issues.push('transfer rule must stay hypothesis until new task tests it');
  return { pass: issues.length === 0, issues };
}
