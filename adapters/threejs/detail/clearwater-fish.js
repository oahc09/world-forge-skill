// detail/clearwater-fish @bound PARTIAL 鱼类图鉴纯核
// (spec/clearwater-fish-mechanisms.md): 分母/发现三态/个体分件/出没条件/
// 稀有体型分账/重复捕获/图鉴可读/卡加载。浏览器实测卡加载未进主场景, 通则待验证。
const verdict = i => ({ pass: i.length === 0, issues: i });
export function denominatorAudit({ total, giants, discovered, claimedRate } = {}) {
  if (!(total > 0) || !(giants >= 0) || !(discovered >= 0)) throw new TypeError('clearwater-fish: 分母无效');
  const issues = [];
  if (giants > total) issues.push('巨型子集超总数');
  if (discovered > total) issues.push('已发现超总数');
  const rate = discovered / total;
  if (claimedRate != null && Math.abs(claimedRate - rate) > 1e-9) issues.push('完成率分母错: 须按总数算');
  return { ...verdict(issues), rate };
}
export function discoveryAudit(entries) {
  if (!Array.isArray(entries) || !entries.length) throw new TypeError('clearwater-fish: entries 非空');
  const issues = [], rank = { unseen: 0, seen: 1, collected: 2 };
  for (const e of entries) {
    if (!(e.state in rank)) issues.push(`${e.id} 状态非法`);
    if (e.state !== 'collected' && e.fullCard) issues.push(`${e.id} 未收录展示完整卡: 剧透`);
    if (e.prev && rank[e.state] < rank[e.prev]) issues.push(`${e.id} 发现状态倒退`);
  }
  return verdict(issues);
}
export function specimenAudit({ parts, total } = {}) {
  if (!parts || typeof parts !== 'object') throw new TypeError('clearwater-fish: parts 无效');
  const sum = Object.values(parts).reduce((s, v) => s + v, 0), issues = [];
  if (Object.keys(parts).length < 2) issues.push('个体卡只报总分不分件: 不可审计');
  if (Math.abs(sum - total) > 1e-9) issues.push(`分件和 ${sum} != 总分 ${total}`);
  return { ...verdict(issues), sum };
}
export function encounterAudit({ hint, actual, probability } = {}) {
  const issues = [], match = hint.water === actual.water && hint.time === actual.time && hint.weather === actual.weather;
  if (!match && probability > 0) issues.push('条件不满足概率须为零不是低概率');
  if (match && !(probability > 0)) issues.push('条件满足却永不出现: 提示撒谎');
  return verdict(issues);
}
export function raritySizeAudit(entries) {
  const issues = [];
  for (const e of entries) {
    if (e.giant && e.rarityDerivedFromSize) issues.push(`${e.id} 巨型自动稀有: 两轴混账`);
    if (e.rare && e.sizeDerivedFromRarity) issues.push(`${e.id} 稀有自动大: 两轴混账`);
  }
  return verdict(issues);
}
export function repeatCatchAudit({ best, candidate, replaced, unlocksBefore, unlocksAfter } = {}) {
  const issues = [];
  if (replaced && !(candidate > best)) issues.push('平/小纪录替换最佳: 刷屏');
  if (!replaced && candidate > best) issues.push('新纪录未替换');
  if (unlocksAfter !== unlocksBefore && candidate <= best) issues.push('重复捕获重复解锁');
  return verdict(issues);
}
export function journalReadAudit({ collected, total, filtered, filteredTotal, channels } = {}) {
  const issues = [];
  if (filtered > filteredTotal || filteredTotal > total) issues.push('筛选计数超全集');
  if (!channels || channels.length < 3) issues.push('已收未收只靠颜色: 须轮廓+标签+计数');
  return verdict(issues);
}

export function stuckLoadingAudit({ elapsedMs, budgetMs, enteredMain, fallback } = {}) {
  const issues = [];
  if (!enteredMain && elapsedMs > budgetMs && !fallback) issues.push('卡加载超预算无重试/降级/说明: 静默停滞');
  if (!enteredMain && elapsedMs > budgetMs) issues.push('未进主场景: 玩法机制未验证不作事实');
  return verdict(issues);
}
export function progressiveLoadingAudit({ counts, fps, enteredMain, lures } = {}) {
  const issues = [];
  if (!counts?.every((v,i)=>i===0||v>=counts[i-1])) issues.push('物种计数须单调渐进');
  if (counts?.at(-1) !== 36) issues.push('物种分母须36');
  if (!enteredMain && fps === 0) issues.push('计数满但渲染未启动: 加载门未解除');
  for (const l of ['popper','minnow','jig','worm']) if (!lures?.includes(l)) issues.push(`缺饵 ${l}`);
  return verdict(issues);
}
