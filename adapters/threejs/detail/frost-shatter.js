// detail/frost-shatter @bound PARTIAL 冰封与破冰纯核
// (spec/frost-shatter-mechanisms.md): 封壳覆盖序/壳厚剪影/胸口裂源/
// 裂纹分级/碎片守恒/揭示同步/残霜消退/状态可读重置。原站空壳、
// 源码未逐行深读(安全检查阻断), 按公开描述+通则原创, 阈值 estimated。
const verdict = issues => ({ pass: issues.length === 0, issues });
const in01 = v => typeof v === 'number' && v >= 0 && v <= 1;

// 1. 覆盖序: parts=[{id,zone:limb|torso|face,coverage}] 脸最后封满
export function sealCoverageAudit(parts, { claimedSealed = false } = {}) {
  if (!Array.isArray(parts) || !parts.length) throw new TypeError('frost-shatter: parts 非空数组');
  const issues = [];
  for (const p of parts) if (!in01(p?.coverage)) issues.push(`${p?.id} coverage 越界`);
  const avg = z => { const a = parts.filter(p => p.zone === z); return a.length ? a.reduce((s, p) => s + p.coverage, 0) / a.length : null; };
  const limb = avg('limb'), torso = avg('torso'), face = avg('face');
  if (face != null && torso != null && face > torso + 1e-9) issues.push('脸比躯干先封满: 识别先丢, 覆盖序错');
  if (torso != null && limb != null && torso > limb + 1e-9 && limb < 0.99) issues.push('躯干抢在肢端前封满: 覆盖序错');
  const total = parts.reduce((s, p) => s + p.coverage, 0) / parts.length;
  if (claimedSealed && total < 0.98) issues.push(`覆盖 ${(total * 100).toFixed(0)}% 未满不许宣称已封`);
  return { ...verdict(issues), total };
}

// 2. 壳厚相对身高 [0.01,0.08] estimated; 透明度随厚度跌
export function shellThicknessAudit({ thickness, height, opacity, silhouetteKept } = {}) {
  if (!(thickness > 0) || !(height > 0) || !in01(opacity)) throw new TypeError('frost-shatter: thickness/height/opacity 无效');
  const issues = [], rel = thickness / height;
  if (rel < 0.01) issues.push('壳太薄读作贴图');
  if (rel > 0.08) issues.push('壳太厚吞剪影');
  if (!silhouetteKept) issues.push('人物轮廓被壳抹平');
  if (rel > 0.04 && opacity > 0.85) issues.push('厚壳还近不透明: 人物不可见');
  return { ...verdict(issues), rel };
}

// 3. 裂源在躯干; 到达时间随距离单调
export function crackOriginAudit({ originZone, cracks } = {}) {
  if (!Array.isArray(cracks) || !cracks.length) throw new TypeError('frost-shatter: cracks 非空');
  const issues = [];
  if (originZone !== 'torso') issues.push('裂源不在躯干(胸口): 语义源错');
  const sorted = [...cracks].sort((a, b) => a.dist - b.dist);
  for (let i = 1; i < sorted.length; i++)
    if (sorted[i].arrival < sorted[i - 1].arrival - 1e-9) issues.push('远处裂纹先到: 传播序错');
  if (new Set(cracks.map(c => c.arrival)).size === 1 && cracks.length > 2)
    issues.push('全壳同帧均匀开裂: 无传播');
  return verdict(issues);
}

// 4. 分级单调 hairline0<cracked1<shattered2, 跳级须冲击声明
export function crackStageAudit(stages, { impactDeclared = false } = {}) {
  if (!Array.isArray(stages) || !stages.length) throw new TypeError('frost-shatter: stages 非空');
  const issues = [];
  for (let i = 1; i < stages.length; i++) {
    if (stages[i].level < stages[i - 1].level) issues.push('裂纹级倒退');
    if (stages[i].level - stages[i - 1].level > 1 && !impactDeclared) issues.push('跳级无冲击事件声明');
    if (stages[i].integrity > stages[i - 1].integrity + 1e-9) issues.push('级数涨完整度反涨: 两账不对');
  }
  return verdict(issues);
}

// 5. 碎片守恒: 总面积<=壳面积; 初速法向分量>=0(不穿回体内)
export function shardAudit({ shellArea, shards } = {}) {
  if (!(shellArea > 0) || !Array.isArray(shards) || !shards.length) throw new TypeError('frost-shatter: shellArea/shards 无效');
  const issues = [], total = shards.reduce((s, x) => s + x.area, 0);
  if (total > shellArea * 1.001) issues.push('碎片总面积超原壳: 不守恒');
  for (const s of shards) if (s.normalVel < 0) issues.push('碎片初速指向体内');
  return { ...verdict(issues), total, count: shards.length };
}

// 6. 揭示同步: reveal 与 1-integrity 差 <=0.25 estimated
export function revealSyncAudit({ integrity, reveal } = {}) {
  if (!in01(integrity) || !in01(reveal)) throw new TypeError('frost-shatter: integrity/reveal 0..1');
  const issues = [], broken = 1 - integrity;
  if (Math.abs(reveal - broken) > 0.25) issues.push(reveal > broken ? '壳还在人已全亮' : '壳全碎人仍冻色');
  return { ...verdict(issues), broken };
}

// 7. 残霜半衰: residual(t)=initial*0.5^(t/halfLife); 超预算 fail
export function residualAudit({ initial, halfLife, t, budget, declared } = {}) {
  if (!(initial >= 0) || !(halfLife > 0) || !(t >= 0) || !(budget >= 0)) throw new TypeError('frost-shatter: residual 参数无效');
  const expected = initial * Math.pow(0.5, t / halfLife), issues = [];
  if (declared != null && Math.abs(declared - expected) > 0.05 * Math.max(1, initial)) issues.push('残霜不按半衰消退');
  if (expected > budget) issues.push('残留超预算');
  return { ...verdict(issues), expected };
}

// 8. 四态三通道可区分 + 重置清账
export function stateAudit(states, { reset = null } = {}) {
  if (!Array.isArray(states) || states.length < 2) throw new TypeError('frost-shatter: states>=2');
  const issues = [];
  for (let i = 0; i < states.length; i++) for (let j = i + 1; j < states.length; j++) {
    const a = states[i], b = states[j];
    const channels = ['coverage', 'crackLevel', 'shards'].filter(k => a[k] !== b[k]).length;
    if (channels < 2) issues.push(`${a.id}/${b.id} 只靠颜色区分: 状态不可读`);
  }
  if (reset && (reset.shards !== 0 || reset.residual !== 0 || reset.coverage !== 0))
    issues.push('半重置: 碎片/残霜/覆盖未清');
  return verdict(issues);
}
