// detail/night-pool @bound PARTIAL 夜泳池纯核
// (spec/night-pool-mechanisms.md): 暗适应/水下灯耦合/静水/池体几何/
// 反射焦散分账/加载契约/夜色层次。浏览器实测加载成功进场景, 逐项机制未实测通则原创。
const verdict = i => ({ pass: i.length === 0, issues: i });
export function nightBudgetAudit({ mean, brightestZone, subjectReadable } = {}) {
  const issues = [];
  if (mean > 0.35) issues.push('平均亮度超夜档上限: 昼光化');
  if (!['water', 'lamp'].includes(brightestZone)) issues.push('最亮1%不在水面/灯源');
  if (!subjectReadable) issues.push('夜场主体不可读');
  return verdict(issues);
}
export function underwaterLampAudit({ lampOn, wallGlow, surfaceSpot, caustic } = {}) {
  const issues = [], vals = [wallGlow, surfaceSpot, caustic];
  if (!lampOn && vals.some(v => v > 0.01)) issues.push('关灯后辉光/亮斑/焦散未同灭: 非单源');
  if (lampOn && vals.some(v => !(v > 0))) issues.push('开灯三账须同亮');
  return verdict(issues);
}
export function stillWaterAudit({ input, amplitude, floor = 0.02 } = {}) {
  const issues = [];
  if (!input && amplitude > floor + 1e-9) issues.push('无输入波幅未回落地板: 常驻大波');
  if (input && !(amplitude > floor)) issues.push('交互未注入涟漪');
  return verdict(issues);
}
export function poolGeometryAudit({ waterY, deckY, lipMin = 0.03 } = {}) {
  const issues = [], lip = deckY - waterY;
  if (lip < lipMin) issues.push('水面与池沿同高读作玻璃板');
  return { ...verdict(issues), lip };
}
export function reflectionCausticAudit({ before, after } = {}) {
  const issues = [];
  if (after.reflection > before.reflection && after.caustic > before.caustic)
    issues.push('反射与焦散同涨: 能量账错');
  return verdict(issues);
}
export function loadingAudit({ state, progress, message, fallback } = {}) {
  const issues = [];
  if (state === 'loading' && progress == null && !message) issues.push('加载黑屏无字无进度');
  if (state === 'failed' && !fallback) issues.push('加载失败无重试/降级');
  return verdict(issues);
}
export function nightHueAudit({ hues, blackLevel } = {}) {
  const issues = [];
  if (!hues || new Set(hues).size < 3) issues.push('夜色压成单色: 无层次');
  if (!(blackLevel > 0)) issues.push('死黑无暗部');
  return verdict(issues);
}
export function sceneInteractionAudit({ dragWater, clickFlower, brushSkirt, keys } = {}) {
  const issues = [];
  if (!dragWater) issues.push('划水未弯折光线/涟漪');
  if (!clickFlower) issues.push('点木槿未开花瓣');
  if (!brushSkirt) issues.push('刷裙摆无反馈');
  for (const k of ['prev','next','pause','hide','sound']) if (!keys?.includes(k)) issues.push(`缺控件 ${k}`);
  return verdict(issues);
}
