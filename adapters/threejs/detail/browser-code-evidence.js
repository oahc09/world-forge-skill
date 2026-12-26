// detail/browser-code-evidence @bound PARTIAL 浏览器加载代码证据纯核
// (spec/browser-code-evidence-mechanisms.md): 证据五档越档/加载代码分母/
// 运行态标记/未授权镜像/分母冲突/能力门/变体分母/目标URL。阈值 estimated, 只学原理原创实现。
const verdict = issues => ({ pass: issues.length === 0, issues });
export const TIERS = { shell: 0, secondhand: 1, runtime: 2, bundle: 3, source: 4 };

// 1. 宣称档位不得高于证据档位; 「深挖」需 bundle 以上
export function evidenceTierAudit({ evidenceTier, claimedTier, claimedDeepDive = false } = {}) {
  if (!(evidenceTier in TIERS) || !(claimedTier in TIERS)) throw new TypeError('browser-code-evidence: tier 无效');
  const issues = [];
  if (TIERS[claimedTier] > TIERS[evidenceTier]) issues.push(`宣称 ${claimedTier} 高于证据 ${evidenceTier}: 越档`);
  if (claimedDeepDive && TIERS[evidenceTier] < TIERS.bundle) issues.push('未读加载代码/源码不许宣称深挖');
  return { ...verdict(issues), gap: TIERS[claimedTier] - TIERS[evidenceTier] };
}

// 2. 加载代码分母: 文件数/总字节/sourceMap/混淆/可读层齐全才不封顶
export function loadedCodeAudit({ files, totalBytes, sourceMap, obfuscated, readableLayer } = {}) {
  const issues = [];
  if (!(files > 0)) issues.push('bundle 文件数未报: 分母缺失');
  if (!(totalBytes > 0)) issues.push('bundle 总字节未报');
  if (typeof sourceMap !== 'boolean') issues.push('source map 有无未声明');
  if (typeof obfuscated !== 'boolean') issues.push('混淆程度未声明');
  if (!['strings', 'params', 'logic'].includes(readableLayer)) issues.push('可读层未声明(strings/params/logic)');
  if (obfuscated && readableLayer === 'logic' && !sourceMap) issues.push('混淆无 source map 宣称读懂逻辑: 不可信');
  return { ...verdict(issues), cappedPartial: issues.length > 0 };
}

// 3. 运行态反推必须标记实现未读; 通则臆补不得标亲验
export function runtimeClaimAudit(claims) {
  if (!Array.isArray(claims) || !claims.length) throw new TypeError('browser-code-evidence: claims 非空');
  const issues = [];
  for (const c of claims) {
    if (c.origin === 'runtime' && !c.implementationUnread) issues.push(`${c.id} 运行态反推未标实现未读`);
    if (c.origin === 'generic' && c.verified) issues.push(`${c.id} 通则臆补标亲验: 冒充`);
    if (!['runtime', 'generic', 'source', 'secondhand'].includes(c.origin)) issues.push(`${c.id} origin 无效`);
  }
  return verdict(issues);
}

// 4. 未授权镜像: 闭源原作+未授权移植 => 不得用作代码证据
export function mirrorLicenseAudit({ originalClosedSource, mirrorAuthorized, usedAsCodeEvidence } = {}) {
  const issues = [];
  if (originalClosedSource && !mirrorAuthorized && usedAsCodeEvidence)
    issues.push('闭源原作未授权镜像用作代码证据: 禁用');
  return verdict(issues);
}

// 5. 分母冲突: 多源不一致须并列登记, 不静默挑一
export function denominatorConflictAudit(entries) {
  if (!Array.isArray(entries) || !entries.length) throw new TypeError('browser-code-evidence: entries 非空');
  const issues = [], values = new Set(entries.map(e => e.value));
  for (const e of entries) if (!e.source || !e.date) issues.push('分母条目缺来源/日期');
  const conflict = values.size > 1;
  if (conflict && entries.some(e => e.presentedAsDefinitive))
    issues.push('分母冲突未决却 presentedAsDefinitive: 静默挑数');
  return { ...verdict(issues), conflict, values: [...values] };
}

// 6. 能力门: 渲染 API 不可用时须明说+保留壳层信息+给替代路径,
//    且不得把未渲染宣称成机制亲验 (webgpu.toys 三站实测)
export function capabilityGateAudit({ apiAvailable, explicitMessage, shellInfoRetained, alternativePath, claimedMechanismVerified } = {}) {
  const issues = [];
  if (!apiAvailable) {
    if (!explicitMessage) issues.push('API 不可用却无明示: 静默黑屏');
    if (!shellInfoRetained) issues.push('API 不可用时壳层信息(标题/变体名/目录)未保留');
    if (!alternativePath) issues.push('API 不可用无替代路径(下载版/换浏览器)');
    if (claimedMechanismVerified) issues.push('未渲染却宣称机制亲验: 越档');
  }
  return { ...verdict(issues), rendered: !!apiAvailable };
}

// 7. 变体分母: 壳层列出的具名变体只证分母与命名, 不证实现;
//    宣称数须与列名数一致, 重名判错
export function variantDenominatorAudit({ claimedCount, names, claimedImplementation } = {}) {
  if (!Array.isArray(names)) throw new TypeError('browser-code-evidence: names 数组');
  const issues = [];
  if (claimedCount !== names.length) issues.push(`宣称 ${claimedCount} 与列名 ${names.length} 不一致`);
  if (new Set(names).size !== names.length) issues.push('变体名重复');
  if (claimedImplementation) issues.push('仅壳层列名不许宣称实现方式已读');
  return { ...verdict(issues), count: names.length };
}

// 8. 目标 URL 对账: 打错域名/路径的 404 不是目标站证据
export function targetUrlAudit({ requestedUrl, visitedUrl, usedAsEvidence } = {}) {
  const issues = [], match = requestedUrl === visitedUrl;
  if (!match && usedAsEvidence) issues.push(`访问 ${visitedUrl} != 目标 ${requestedUrl}: 结果不得记到目标站头上`);
  return { ...verdict(issues), match };
}
