// detail/pbr-showcase @approx
// PBR 展现层审计:材质账对了不等于看得见。五路实渲探针(2026-12-26)量出的
// 展现条件:env 高光形状/预滤波能量守恒/金属甜区/F0 纪律/双瓣 IBL 等效粗糙/
// 软材质光向/舞台 bypass。规格 spec/pbr-showcase-mechanisms.md,台账 §158。
const clamp01 = x => Math.min(1, Math.max(0, x));

// 1. env 展现审计:同均值下对比由内容决定。健康带动态范围>=15、高光份额2-10%。
//    gradient(DR1.86)有形体无高光形状;uniform 对比1.10=灰塑料。
export function envShowcaseAudit({ dynamicRange, highlightShare } = {}) {
  if (!(dynamicRange > 0) || !(highlightShare >= 0)) throw new Error('envShowcaseAudit: bad input');
  const issues = [];
  if (dynamicRange < 15) issues.push('dynamic-range<15: no readable highlight shape');
  if (highlightShare < 0.02) issues.push('highlight-share<2%: strips too weak');
  if (highlightShare > 0.10) issues.push('highlight-share>10%: highlight floods, contrast collapses');
  return { pass: issues.length === 0, issues };
}

// 2. 预滤波模糊必须守恒:变宽按面积比降增益。旧 hero 式 blur 球面平均涨3.1倍
//    是能量泄漏不是材质变亮。gain = 1/(1+blur*k),k=5 为舞台探针标定(approx)。
export const conservedStripGain = (blur, k = 5) => 1 / (1 + Math.max(0, blur) * k);
export function envBlurEnergyAudit(meanSharp, meanBlurred, tol = 0.05) {
  if (!(meanSharp > 0)) throw new Error('envBlurEnergyAudit: bad mean');
  const drift = Math.abs(meanBlurred / meanSharp - 1);
  return { pass: drift <= tol, drift };
}

// 3. 金属展现:metallic 必须=1(0.5 边缘被漫反射洗亮,0 对比1.5 vs 真金12);
//    粗糙甜区0.35-0.55,r>0.65 洗白成奶油,r<0.2 底部死黑全靠 env。
export function metalShowcaseAudit({ metallic = 1, roughness = 0.45 } = {}) {
  const issues = [];
  if (metallic !== 1) issues.push('metallic!=1: diffuse washes the edge');
  if (roughness > 0.65) issues.push('roughness>0.65: contrast collapses, cream ball');
  if (roughness < 0.2) issues.push('roughness<0.2: black bottom unless env carries it');
  return { pass: issues.length === 0, sweet: roughness >= 0.35 && roughness <= 0.55, issues };
}

// 4. 双瓣(包浆)IBL 等效粗糙:第二瓣不进 split-sum 会拖低均值;
//    IBL 用加权等效粗糙采样补回(探针 r0.25+0.8/w0.5 -> 0.52,均值0.475->0.701)。
export function dualLobeIblRoughness(r1, r2, w2 = 0.5) {
  const w = clamp01(w2);
  return (1 - w) * r1 + w * r2;
}

// 5. 电介质 F0 纪律:reflectance 锁0.35-0.6(F0 0.02-0.05);=1 是钻石级0.16,
//    高光洗白发粉是塑料感第一病因。高光永不染色(金属除外)。
export function dielectricAudit({ reflectance = 0.5, specularTinted = false } = {}) {
  const issues = [];
  if (reflectance > 0.6) issues.push('reflectance>0.6: F0 too high, highlight washes pink');
  if (reflectance < 0.35) issues.push('reflectance<0.35: highlight starves');
  if (specularTinted) issues.push('dielectric specular must stay untinted');
  return { pass: issues.length === 0, issues };
}

// 6. 软材质光向:sheen 要正面/侧光(背光均值掉5.8倍熄火),透射/SSS 要背光+
//    厚度梯度(均匀厚度=发光塑料,薄/厚0.97;耦合后2.90)。sheen 粗糙可用带0.35-0.6。
export function softShowcaseAudit({ lobe, lightFromBehind = false, sheenRoughness = 0.5, thicknessGradient = 0 } = {}) {
  const issues = [];
  if (lobe === 'sheen') {
    if (lightFromBehind) issues.push('sheen dies under pure backlight');
    if (sheenRoughness < 0.35 || sheenRoughness > 0.6) issues.push('sheen roughness outside 0.35-0.6');
  } else if (lobe === 'transmission' || lobe === 'sss') {
    if (!lightFromBehind) issues.push(lobe + ' needs backlight to read');
    if (!(thicknessGradient > 0)) issues.push('uniform thickness reads as glowing plastic');
  } else throw new Error('softShowcaseAudit: unknown lobe ' + lobe);
  return { pass: issues.length === 0, issues };
}

// 7. 舞台 bypass 审计:full 对比应远高于平光(探针17.85 vs 6.79,2.6倍);
//    关 env 均值掉>=20% 说明 env 在干活;关 rim 只掉分离不掉亮度是正常签名。
export function stageBypassAudit({ fullContrast, flatContrast, envOffMeanDrop } = {}) {
  const issues = [];
  if (!(fullContrast >= flatContrast * 2)) issues.push('stage contrast <2x flat light: no stage');
  if (!(envOffMeanDrop >= 0.2)) issues.push('env-off drop <20%: env not carrying metal/clearcoat');
  return { pass: issues.length === 0, contrastRatio: fullContrast / flatContrast, issues };
}
