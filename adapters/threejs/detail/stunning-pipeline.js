// detail/stunning-pipeline @approx PARTIAL 惊艳流水线判定纯核（spec/stunning-pipeline-mechanisms.md）
// 证据: blind3 用户盲选 3/3 资产版胜; 样本小/单评审/非真GPU, PARTIAL。
export function blindVerdict(picks, key) {
  const ids = Object.keys(key);
  if (!ids.length) throw new Error('empty key');
  let wins = 0;
  for (const id of ids) {
    if (!(id in picks)) throw new Error(`missing pick ${id}`);
    if (!['A','B'].includes(picks[id])) throw new Error(`bad pick ${id}=${picks[id]}`);
    if (picks[id] === key[id]) wins++;
  }
  const total = ids.length, winRate = wins / total;
  return { wins, total, winRate, pipeline: total >= 3 && winRate >= 2/3 };
}
export function pipelineAudit(plan) {
  const need = { reference:'参考构图账', assets:'CC0资产许可登记', lockedControl:'同几何对照锁', blindSealed:'盲选key封存', recipeWriteback:'胜利recipe写回' };
  const missing = Object.keys(need).filter(k => !plan?.[k]);
  return { pass: missing.length === 0, missing: missing.map(k => need[k]) };
}
