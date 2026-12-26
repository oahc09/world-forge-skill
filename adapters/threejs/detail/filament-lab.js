// detail/filament-lab @bound PARTIAL 织物实验室纯核
// (spec/filament-lab-mechanisms.md): 张力同源/破口阈值/计数复原/手势消歧/
// 松手回弹/参数隔离/环境分账/沙盒反馈。浏览器实测进主场景, 逐项交互未实测据公开介绍+通则原创。
const verdict = i => ({ pass: i.length === 0, issues: i });
// 阈值: 弹性涨阈值涨, 纱线越细(denier小)阈值跌, estimated
export function tearThreshold({ elasticity, denier } = {}) {
  if (!(elasticity >= 0 && elasticity <= 1) || !(denier > 0)) throw new TypeError('filament-lab: 参数无效');
  return 1 + elasticity * 1.2 * Math.min(1, denier / 40);
}
export function tensionAudit(samples) {
  const issues = [], s = [...samples].sort((a, b) => a.stretch - b.stretch);
  for (let i = 1; i < s.length; i++) {
    if (s[i].gauge < s[i - 1].gauge - 1e-9) issues.push('张力表与拉伸比非单调');
    if (s[i].sound < s[i - 1].sound - 1e-9) issues.push('摩擦音紧度与张力非同源');
  }
  return verdict(issues);
}
export function tearAudit({ stretch, elasticity, denier, torn } = {}) {
  const th = tearThreshold({ elasticity, denier }), issues = [];
  if (torn && stretch < th) issues.push('未过阈值先破');
  if (!torn && stretch >= th) issues.push('过阈值不破');
  return { ...verdict(issues), threshold: th };
}
export function repairAudit({ tearsBefore, tearsAfter, tensionAfter, hashBefore, hashAfter } = {}) {
  const issues = [];
  if (tearsAfter !== 0) issues.push('复原后破口未清');
  if (tensionAfter !== 0) issues.push('复原后张力未清');
  if (hashAfter !== hashBefore) issues.push('半复原: 哈希未回初始');
  return verdict(issues);
}
export function gestureAudit({ pinchFabric, orbitCamera } = {}) {
  return verdict(pinchFabric && orbitCamera ? ['捏布与转视角同帧生效: 手势未消歧'] : []);
}
export function reboundAudit({ elasticity, residual } = {}) {
  const issues = [], cap = 0.5 * (1 - elasticity) + 0.05;
  if (residual > cap + 1e-9) issues.push('高弹性残余形变过大');
  return { ...verdict(issues), cap };
}
export function paramIsolationAudit({ before, after, explicitReset } = {}) {
  const issues = [];
  if (!explicitReset && (before.tears !== after.tears || before.tension !== after.tension))
    issues.push('换材质/染色改了破口张力账');
  return verdict(issues);
}
export function envSwitchAudit({ wind, sideLight, wet, delta } = {}) {
  const issues = [];
  if (wind && (delta.brightness || delta.wetness)) issues.push('风串账到明暗/湿润');
  if (sideLight && (delta.sway || delta.wetness)) issues.push('侧光串账到摆动/湿润');
  if (wet && delta.sway) issues.push('泼水串账到摆动');
  return verdict(issues);
}
export function sandboxFeedbackAudit(samples) {
  const s = [...samples].sort((a, b) => a.stretch - b.stretch);
  const mono = k => s.every((v, i) => i === 0 || v[k] >= s[i - 1][k] - 1e-9);
  const n = ['gauge', 'sound', 'tears'].filter(mono).length;
  return { ...verdict(n >= 2 ? [] : ['沙盒反馈通道不足两路单调']), channels: n };
}
export function panelAudit({ colors, deniers, textures, skirts, shoes } = {}) {
  const issues = [];
  if (colors !== 12) issues.push('颜色分母须12');
  if (JSON.stringify(deniers) !== JSON.stringify([5,8,10,15,20,30,50,80,120])) issues.push('厚度档位须5-120D九档');
  if (textures !== 8) issues.push('纹理分母须8');
  if (skirts !== 4) issues.push('裙摆分母须4');
  if (shoes !== 5) issues.push('鞋履分母须5');
  return verdict(issues);
}
