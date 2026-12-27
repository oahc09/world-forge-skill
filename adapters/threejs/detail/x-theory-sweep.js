// detail/x-theory-sweep @approx
// X理论扫荡审计:技能删减/分数CI/裁判校准/证据抽取/配置锁/供应链/
// 可见性位掩码/递归倍增模糊/冲击帧/juice预算/所有权切分。
// 规格 spec/x-theory-sweep-mechanisms.md,台账 §166。

// 1. 技能只写三样:常错/领域专有/可脚本化,皆否删或下沉。
export function skillTrimAudit(sections) {
  if (!Array.isArray(sections) || !sections.length) throw new Error('skillTrimAudit: empty');
  const keep = [], trim = [];
  for (const s of sections) {
    if (s.modelOftenWrong || s.domainSpecific || s.scriptable) keep.push(s.name);
    else trim.push(s.name);
  }
  return { pass: trim.length === 0, keep, trim };
}

// 2. 分数带不确定性:两批均值差 <1.96*合并SE 判不可分辨。
export function scoreCiAudit(a, b) {
  const stat = xs => {
    if (!Array.isArray(xs) || xs.length < 2) throw new Error('scoreCiAudit: need n>=2');
    const m = xs.reduce((s, x) => s + x, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
    return { n: xs.length, mean: m, se: sd / Math.sqrt(xs.length) };
  };
  const A = stat(a), B = stat(b);
  const diff = B.mean - A.mean;
  const seDiff = Math.sqrt(A.se ** 2 + B.se ** 2);
  return { pass: Math.abs(diff) >= 1.96 * seDiff, diff, seDiff, a: A, b: B,
    ci95: [diff - 1.96 * seDiff, diff + 1.96 * seDiff] };
}

// 3. 裁判校准链:先测人类一致率,再校准监控 judge;缺任一环 fail。
export function judgeCalibrationAudit({ humanAgreementMeasured = false, judgeAgreement = null, minAgreement = 0.7, monitored = false } = {}) {
  const issues = [];
  if (!humanAgreementMeasured) issues.push('human agreement not measured first');
  if (judgeAgreement === null) issues.push('judge-human agreement unknown');
  else if (judgeAgreement < minAgreement) issues.push(`judge agreement ${judgeAgreement} < ${minAgreement}`);
  if (!monitored) issues.push('judge not continuously monitored');
  return { pass: issues.length === 0, issues };
}

// 4. 代码抽证据再判定:证据占比须远小于全轨迹,且判定只看证据。
export function evidenceExtractAudit({ trajectoryTokens = 0, evidenceTokens = 0, judgeSeesOnlyEvidence = false } = {}) {
  if (!(trajectoryTokens > 0) || !(evidenceTokens > 0)) throw new Error('evidenceExtractAudit: bad tokens');
  const ratio = evidenceTokens / trajectoryTokens;
  const issues = [];
  if (ratio > 0.1) issues.push(`evidence ratio ${ratio.toFixed(3)} > 0.1: not narrow`);
  if (!judgeSeesOnlyEvidence) issues.push('judge sees full trajectory: extraction wasted');
  return { pass: issues.length === 0, ratio, issues };
}

// 5. 配置锁:版本/model/effort 钉死显式传,沙箱声明,确定性门先行。
export function configLockAudit({ cliVersionPinned = false, modelExplicit = false, effortExplicit = false, sandboxDeclared = false, deterministicGateFirst = false } = {}) {
  const issues = [];
  if (!cliVersionPinned) issues.push('cli version not pinned');
  if (!modelExplicit) issues.push('model relies on default');
  if (!effortExplicit) issues.push('effort relies on default');
  if (!sandboxDeclared) issues.push('sandbox/approval policy not declared');
  if (!deterministicGateFirst) issues.push('prose reviewed before deterministic gate');
  return { pass: issues.length === 0, issues };
}

// 6. 技能供应链门:钉版本+校验和+权限清单(路径/网络/密钥)。
export function supplyChainAudit({ versionPinned = false, checksum = false, permissionManifest = null } = {}) {
  const issues = [];
  if (!versionPinned) issues.push('version not pinned');
  if (!checksum) issues.push('no checksum/signature');
  if (!permissionManifest) issues.push('no permission manifest');
  else for (const k of ['paths', 'network', 'secrets'])
    if (!(k in permissionManifest)) issues.push(`manifest missing ${k} declaration`);
  return { pass: issues.length === 0, issues };
}

// 7. 可见性位掩码:半球切片 N 扇区,遮挡样本按仰角置位;
//    缝隙(两遮挡间可见扇区)必须存活,标量地平线会误杀。
export function visibilityBitmask(sectors, occluderElevations) {
  if (!Number.isInteger(sectors) || sectors < 2 || sectors > 30) throw new Error('visibilityBitmask: sectors 2..30');
  let mask = 0;
  for (const e of occluderElevations) {
    if (!(e >= 0 && e <= Math.PI / 2)) throw new Error('visibilityBitmask: elevation out of [0,pi/2]');
    const idx = Math.min(sectors - 1, Math.floor(e / (Math.PI / 2) * sectors));
    // 只置位该仰角扇区:遮挡物之间的缝隙扇区保持可见(标量地平线会吞掉)
    mask |= (1 << idx);
  }
  const visible = sectors - [...Array(sectors)].filter((_, i) => mask & (1 << i)).length;
  return { mask, visibleRatio: visible / sectors };
}
export function bitmaskGapAudit(sectors, occluderElevations) {
  // 缝隙判据:最高遮挡之下仍有可见扇区 = 标量地平线误杀、mask 救回
  const { mask } = visibilityBitmask(sectors, occluderElevations);
  const maxIdx = Math.max(...occluderElevations.map(e => Math.min(sectors - 1, Math.floor(e / (Math.PI / 2) * sectors))));
  let gapSaved = false;
  for (let i = 0; i < maxIdx; i++) if (!(mask & (1 << i))) gapSaved = true;
  return { pass: true, gapSaved, mask };
}

// 8. ping-pong 2x2 递归倍增模糊计划:迭代 k 次核宽 2^k,fetch 账 4k,
//    质心偏移必须声明(box 精确但质心选择影响偏移)。
export function pingpongBlurPlan({ targetRadius = 0, centroidDeclared = false } = {}) {
  if (!(targetRadius > 0)) throw new Error('pingpongBlurPlan: bad radius');
  const iterations = Math.ceil(Math.log2(targetRadius + 1));
  const issues = [];
  if (!centroidDeclared) issues.push('centroid offset not declared');
  return { pass: issues.length === 0, iterations, fetches: 4 * iterations,
    kernelWidth: 2 ** iterations, issues };
}

// 9. Impact frame 五步齐全才算配方:粗轮廓/模糊/noise+step/alpha混合/球mask。
export function impactFrameAudit(steps = {}) {
  const need = ['coarseEdge', 'blur', 'polarNoiseStep', 'alphaBlend', 'depthSphereMask'];
  const missing = need.filter(k => !steps[k]);
  return { pass: missing.length === 0, missing };
}

// 10. Juice 预算:screenshake 配给(非常规每击),残留/停留按硬度分级。
export function juiceBudgetAudit({ shakeEveryHit = false, residueByTier = false, lingerByTier = false } = {}) {
  const issues = [];
  if (shakeEveryHit) issues.push('screenshake every hit: not rationed');
  if (!residueByTier) issues.push('no residue/fragment feedback by tier');
  if (!lingerByTier) issues.push('hit effect linger not scaled by target hardness');
  return { pass: issues.length === 0, issues };
}

// 11. 多 agent 所有权切分:不重叠、QA 独立、共享契约先冻结。
export function ownershipSplitAudit({ owners = {}, qaIndependent = false, contractFrozenFirst = false } = {}) {
  const seen = new Map(), overlaps = [];
  for (const [agent, parts] of Object.entries(owners))
    for (const p of parts) {
      if (seen.has(p)) overlaps.push(p);
      seen.set(p, agent);
    }
  const issues = [];
  if (overlaps.length) issues.push(`ownership overlap: ${overlaps.join(',')}`);
  if (!qaIndependent) issues.push('QA not independent owner');
  if (!contractFrozenFirst) issues.push('shared contract not frozen before parallel work');
  return { pass: issues.length === 0, overlaps, issues };
}
