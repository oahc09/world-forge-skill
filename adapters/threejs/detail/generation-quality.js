// detail/generation-quality @approx
// 生成质量突破 01-08 纯核:多尺度形体、结构拓扑、几何交界、
// 材质距离响应、材质环境耦合、复杂材质能量、光照空间层次、
// 自然分布。规格 spec/generation-quality-mechanisms.md。
// 深化而非重复:层级/关系本体在 systems/morphology 与
// spec/structure-generation.md,足迹衰减原理在
// spec/material-recipes.md §1,扩展瓣分账在
// spec/material-extensions.md,环境场在 systems/environment-field,
// 散布密度梯度在 spec/vegetation-and-forms.md §3;本文件只补
// 这八项此前缺的「生成参数 + 可机械审计判据」一层。
// 零依赖纯函数;非法输入 fail-closed(抛错或 issues 判负),
// 不静默钳制坏输入冒充正常。数值带为 tuned/estimated 起始档,
// 未跨题标定;真 GPU 与独立评审未验。
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const clamp01 = x => clamp(x, 0, 1);
const finite = x => typeof x === 'number' && Number.isFinite(x);
function req(cond, msg) { if (!cond) throw new Error('generation-quality: ' + msg); }
const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---------- 01 多尺度形体:主轮廓/中层结构/微观细节 ----------
// 层间特征尺度比约 4-8(每层在上一层表面上可读、又不与上一层
// 抢剪影);细节振幅逐层衰减且总和受剪影预算约束——微观细节
// 只能改表面读数,不能改主轮廓形状。
export const SCALE_LAYERS = ['primary', 'secondary', 'micro'];
export function multiScalePlan({ span = 1, budget = 1000, ratio = 6 } = {}) {
  req(finite(span) && span > 0, 'span must be > 0');
  req(finite(budget) && budget > 0, 'budget must be > 0');
  req(finite(ratio) && ratio >= 2.5 && ratio <= 16, 'ratio outside [2.5,16]');
  // 预算份额:主轮廓拿一半(身份),中层其次,微观最少——反过来
  // 分配正是「细节堆满、轮廓弱」的常见病。
  const shares = [0.5, 0.32, 0.18];
  const ampFrac = [0.08, 0.02, 0.005]; // 相对 span 的位移振幅上限
  const layers = SCALE_LAYERS.map((name, i) => ({
    name,
    featureSize: span / Math.pow(ratio, i),
    amplitude: span * ampFrac[i],
    budgetShare: shares[i],
    budgetUnits: Math.floor(budget * shares[i]),
  }));
  return { span, ratio, layers, silhouetteBudget: span * 0.04 };
}
export function multiScaleAudit({ span, layers = [], silhouetteTolerance } = {}) {
  const issues = [];
  if (!(finite(span) && span > 0)) return { pass: false, issues: ['span must be > 0'] };
  const tol = silhouetteTolerance ?? span * 0.04;
  const byName = new Map(layers.map(l => [l.name, l]));
  for (const name of SCALE_LAYERS) if (!byName.has(name)) issues.push('missing layer ' + name);
  if (issues.length) return { pass: false, issues };
  const ls = SCALE_LAYERS.map(n => byName.get(n));
  for (const l of ls) {
    if (!(l.featureSize > 0) || !(l.amplitude >= 0)) issues.push(l.name + ': bad featureSize/amplitude');
    if (!(l.budgetShare >= 0 && l.budgetShare <= 1)) issues.push(l.name + ': budgetShare outside [0,1]');
  }
  for (let i = 1; i < ls.length; i++) {
    const r = ls[i - 1].featureSize / ls[i].featureSize;
    if (!(r >= 2.5 && r <= 16)) issues.push(ls[i].name + ': scale ratio ' + r.toFixed(2) + ' outside [2.5,16], layers merge or gap');
    if (!(ls[i].amplitude < ls[i - 1].amplitude)) issues.push(ls[i].name + ': amplitude not below parent layer, detail fights silhouette');
    // 单层振幅不得超过自身特征尺寸的 35%,否则细节自交成噪声团。
    if (ls[i].amplitude > 0.35 * ls[i].featureSize) issues.push(ls[i].name + ': amplitude exceeds 0.35*featureSize');
  }
  const detailAmp = ls[1].amplitude + ls[2].amplitude;
  if (detailAmp > tol) issues.push('secondary+micro amplitude ' + detailAmp.toFixed(4) + ' > silhouette tolerance ' + tol.toFixed(4) + ': detail breaks main silhouette');
  const shareSum = ls.reduce((a, l) => a + l.budgetShare, 0);
  if (shareSum > 1 + 1e-9) issues.push('budget shares sum ' + shareSum.toFixed(3) + ' > 1');
  if (ls[2].budgetShare > ls[0].budgetShare) issues.push('micro budget exceeds primary: detail funded over identity');
  return { pass: issues.length === 0, detailAmplitude: detailAmp, shareSum, issues };
}

// ---------- 02 结构拓扑:支撑/连接/嵌套/分叉/连续性 ----------
// 节点边图审计。支撑是方向关系(谁托住谁),必须能沿支撑边
// 回溯到 grounded 根;连接/嵌套/分叉是无向连通;嵌套另查环与
// 多父;分叉查角度带;连续性查边上声明的连续间隙。
export const EDGE_TYPES = ['support', 'connect', 'nest', 'branch'];
export function topologyAudit({ nodes = [], edges = [], branchAngleRange = [15, 150], continuityTolerance = 1e-3 } = {}) {
  const issues = [];
  const ids = new Set();
  for (const n of nodes) {
    if (!n.id) { issues.push('node without id'); continue; }
    if (ids.has(n.id)) issues.push('duplicate node ' + n.id);
    ids.add(n.id);
  }
  if (!nodes.length) issues.push('empty graph');
  const supportParent = new Map(); // child -> [supporters]
  const nestParent = new Map();
  const adj = new Map([...ids].map(id => [id, new Set()]));
  for (const e of edges) {
    if (!EDGE_TYPES.includes(e.type)) { issues.push('unknown edge type ' + e.type); continue; }
    if (!ids.has(e.from) || !ids.has(e.to)) { issues.push(e.type + ' edge references unknown node ' + e.from + '->' + e.to); continue; }
    if (e.from === e.to) { issues.push('self-loop on ' + e.from); continue; }
    adj.get(e.from).add(e.to); adj.get(e.to).add(e.from);
    if (e.type === 'support') { // from 支撑 to
      if (!supportParent.has(e.to)) supportParent.set(e.to, []);
      supportParent.get(e.to).push(e.from);
    }
    if (e.type === 'nest') { // from 嵌套于 to 内
      if (nestParent.has(e.from)) issues.push(e.from + ': nested in multiple parents');
      nestParent.set(e.from, e.to);
    }
    if (e.type === 'branch') {
      if (!finite(e.angleDeg)) issues.push('branch ' + e.from + '->' + e.to + ': angleDeg missing');
      else if (e.angleDeg < branchAngleRange[0] || e.angleDeg > branchAngleRange[1])
        issues.push('branch ' + e.from + '->' + e.to + ': angle ' + e.angleDeg + ' outside [' + branchAngleRange + ']');
    }
    if (e.continuityGap !== undefined && !(finite(e.continuityGap) && e.continuityGap <= continuityTolerance))
      issues.push(e.type + ' ' + e.from + '->' + e.to + ': continuity gap ' + e.continuityGap + ' > ' + continuityTolerance);
  }
  // 悬空:非 grounded 节点必须沿支撑边回溯到 grounded 根。
  const grounded = new Set(nodes.filter(n => n.grounded).map(n => n.id));
  if (nodes.length && !grounded.size) issues.push('no grounded root: nothing is supported');
  const supported = new Set(grounded);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [child, parents] of supportParent)
      if (!supported.has(child) && parents.some(p => supported.has(p))) { supported.add(child); grew = true; }
  }
  const floating = [...ids].filter(id => !supported.has(id));
  for (const id of floating) issues.push(id + ': floating, no support path to grounded root');
  // 断连:无向连通分量应为 1(多主体须逐主体单独审计)。
  const seen = new Set(); let components = 0;
  for (const id of ids) {
    if (seen.has(id)) continue;
    components++;
    const stack = [id];
    while (stack.length) { const cur = stack.pop(); if (seen.has(cur)) continue; seen.add(cur); for (const nb of adj.get(cur)) stack.push(nb); }
  }
  if (components > 1) issues.push(components + ' disconnected components');
  // 非法嵌套:嵌套父链成环。
  for (const start of nestParent.keys()) {
    const chain = new Set(); let cur = start;
    while (nestParent.has(cur)) {
      if (chain.has(cur)) { issues.push('nesting cycle through ' + start); break; }
      chain.add(cur); cur = nestParent.get(cur);
    }
  }
  return { pass: issues.length === 0, components, floating, issues };
}

// ---------- 03 几何交界:接缝/倒角/厚度/穿插/悬浮 ----------
// 穿插不是全错:浅埋(<= 半壁厚)是装配手段,穿透壁厚是破面;
// 悬浮间隙超容差且未声明悬吊即判负;倒角半径有下限(高光
// 读数)也有上限(超过半壁厚读作肥皂)。
export function junctionAudit(junctions = [], {
  minWallThickness = 0.002, minBevelRadius = 0.0005,
  maxGap = 0.001, maxPenetrationRatio = 0.5, maxSeamMismatch = 0.001,
} = {}) {
  const issues = [];
  if (!junctions.length) issues.push('empty junction list: audit has no denominator');
  for (const j of junctions) {
    const id = j.id ?? '(unnamed)';
    for (const k of ['penetrationDepth', 'gap', 'wallThickness', 'bevelRadius'])
      if (!finite(j[k]) || j[k] < 0) issues.push(id + ': ' + k + ' must be a finite number >= 0');
    if (issues.length && !finite(j.wallThickness)) continue;
    if (finite(j.wallThickness) && j.wallThickness < minWallThickness)
      issues.push(id + ': wall thickness ' + j.wallThickness + ' < minimum ' + minWallThickness + ' (zero-thickness tell)');
    if (finite(j.penetrationDepth) && finite(j.wallThickness) && j.penetrationDepth > maxPenetrationRatio * j.wallThickness)
      issues.push(id + ': penetration ' + j.penetrationDepth + ' exceeds ' + maxPenetrationRatio + '*wallThickness, through-wall interpenetration');
    if (finite(j.gap) && j.gap > maxGap && !j.suspended)
      issues.push(id + ': floating gap ' + j.gap + ' > ' + maxGap + ' and not declared suspended');
    if (j.suspended && !j.supportedBy) issues.push(id + ': declared suspended but no supportedBy');
    if (finite(j.bevelRadius) && j.bevelRadius < minBevelRadius)
      issues.push(id + ': bevel radius ' + j.bevelRadius + ' < minimum ' + minBevelRadius + ', knife edge reads CG');
    if (finite(j.bevelRadius) && finite(j.wallThickness) && j.bevelRadius > 0.5 * j.wallThickness)
      issues.push(id + ': bevel radius exceeds half wall thickness, reads as soap');
    if (j.seamMismatch !== undefined && !(finite(j.seamMismatch) && j.seamMismatch <= maxSeamMismatch))
      issues.push(id + ': seam mismatch ' + j.seamMismatch + ' > ' + maxSeamMismatch);
  }
  return { pass: issues.length === 0, count: junctions.length, issues };
}

// ---------- 04 材质多尺度响应:距离/像素足迹联动 ----------
// 足迹原理见 material-recipes §1;此处给解析式:足迹与微特征
// 尺寸之比决定法线细节保留率,被足迹平均掉的法线方差转入
// 粗糙度(Toksvig 式),远距收敛防闪烁、近距保留细节。
export function materialDistanceResponse({
  roughness, normalStrength = 1, microFeatureSize,
  distance, pixelFootprint, fovDeg = 45, screenHeightPx = 900,
} = {}) {
  req(finite(roughness) && roughness >= 0 && roughness <= 1, 'roughness outside [0,1]');
  req(finite(normalStrength) && normalStrength >= 0, 'normalStrength must be >= 0');
  req(finite(microFeatureSize) && microFeatureSize > 0, 'microFeatureSize must be > 0');
  let footprint = pixelFootprint;
  if (footprint === undefined) {
    req(finite(distance) && distance > 0, 'distance or pixelFootprint required');
    req(finite(fovDeg) && fovDeg > 0 && fovDeg < 180 && screenHeightPx > 0, 'bad fov/screenHeightPx');
    footprint = 2 * distance * Math.tan(fovDeg * Math.PI / 360) / screenHeightPx;
  }
  req(finite(footprint) && footprint > 0, 'pixelFootprint must be > 0');
  const ratio = footprint / microFeatureSize;
  const fade = 1 / (1 + ratio * ratio); // 足迹=特征尺寸时保留一半
  const variance = 0.25 * normalStrength * normalStrength * (1 - fade);
  return {
    footprint, ratio, fade,
    effectiveNormalStrength: normalStrength * fade,
    effectiveRoughness: Math.sqrt(clamp01(roughness * roughness + variance)),
  };
}
export function materialDistanceAudit(samples = [], { farFadeMax = 0.15 } = {}) {
  const issues = [];
  if (samples.length < 2) return { pass: false, issues: ['need >= 2 distance samples'] };
  const sorted = [...samples].sort((a, b) => a.distance - b.distance);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].effectiveNormalStrength > sorted[i - 1].effectiveNormalStrength + 1e-9)
      issues.push('normal strength rises with distance at ' + sorted[i].distance + ': shimmer source');
    if (sorted[i].effectiveRoughness < sorted[i - 1].effectiveRoughness - 1e-9)
      issues.push('roughness falls with distance at ' + sorted[i].distance + ': averaged detail must widen lobe');
  }
  const far = sorted[sorted.length - 1];
  if (far.fade > farFadeMax) issues.push('far fade ' + far.fade.toFixed(3) + ' > ' + farFadeMax + ': micro detail still aliasing at far sample (bypass constant response fails here)');
  return { pass: issues.length === 0, issues };
}

// ---------- 05 材质环境耦合:湿/尘/磨损/氧化/遮蔽 ----------
// 权重由朝向/高度/曲率/遮蔽导出,不许均匀噪声平铺:积尘朝上、
// 湿润低处凹处、磨损凸处暴露处、氧化竖面流痕、遮蔽压暗。
// 湿与尘互斥竞争(湿面不积干尘),总覆盖守恒留基底份额。
export function envCouplingWeights({
  normal = [0, 1, 0], height01 = 0.5, curvature = 0, occlusion = 0,
  wetness = 0.5, exposure = 0.5, maxCoverage = 0.85,
} = {}) {
  req(Array.isArray(normal) && normal.length === 3 && normal.every(finite), 'normal must be [x,y,z]');
  const len = Math.hypot(...normal);
  req(len > 0.5 && len < 2, 'normal not near unit length');
  for (const [k, v] of Object.entries({ height01, occlusion, wetness, exposure }))
    req(finite(v) && v >= 0 && v <= 1, k + ' outside [0,1]');
  req(finite(curvature) && curvature >= -1 && curvature <= 1, 'curvature outside [-1,1] (concave<0<convex)');
  req(finite(maxCoverage) && maxCoverage > 0 && maxCoverage <= 1, 'maxCoverage outside (0,1]');
  const up = clamp01(normal[1] / len);
  const concave = clamp01(-curvature), convex = clamp01(curvature);
  let dust = up * up * (1 - 0.5 * occlusion) * (0.5 + 0.5 * height01);
  let wet = wetness * (0.3 + 0.7 * up) * (1 - 0.7 * height01) * (0.4 + 0.6 * concave);
  const wear = convex * (1 - occlusion) * exposure;
  const oxidation = (0.3 + 0.7 * (1 - up)) * (0.4 + 0.6 * wetness) * (1 - 0.5 * occlusion);
  const occlusionWeight = Math.pow(occlusion, 1.5);
  // 互斥:强者压弱者,湿面洗掉干尘、干尘面不显湿。
  if (wet >= dust) dust *= (1 - wet); else wet *= (1 - dust);
  const raw = { wet, dust, wear, oxidation, occlusion: occlusionWeight };
  const sum = Object.values(raw).reduce((a, b) => a + b, 0);
  const scale = sum > maxCoverage ? maxCoverage / sum : 1;
  const weights = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v * scale]));
  weights.base = 1 - Object.values(weights).reduce((a, b) => a + b, 0);
  return weights;
}
export function envCouplingAudit(samples = [], { mutualExclusionMax = 0.08 } = {}) {
  const issues = [];
  if (!samples.length) return { pass: false, issues: ['empty sample list'] };
  samples.forEach((w, i) => {
    let sum = 0;
    for (const k of ['wet', 'dust', 'wear', 'oxidation', 'occlusion', 'base']) {
      if (!finite(w[k]) || w[k] < 0 || w[k] > 1) issues.push('sample ' + i + ': ' + k + ' outside [0,1]');
      else sum += w[k];
    }
    if (Math.abs(sum - 1) > 1e-6) issues.push('sample ' + i + ': weights sum ' + sum.toFixed(4) + ' != 1, coverage not conserved');
    if (finite(w.wet) && finite(w.dust) && w.wet * w.dust > mutualExclusionMax)
      issues.push('sample ' + i + ': wet*dust ' + (w.wet * w.dust).toFixed(3) + ' > ' + mutualExclusionMax + ', wet and dry dust coexist');
  });
  return { pass: issues.length === 0, issues };
}

// ---------- 06 复杂材质:透射/薄膜/次表面/各向异性 ----------
// 合法域与能量账,分账原则见 material-extensions §0;不合法
// fail-closed 判负,不钳制成合法值蒙混。
export function thinFilmPhase({ thicknessNm, filmIor = 1.4, wavelengthNm = 550, cosTheta = 1 } = {}) {
  req(finite(thicknessNm) && thicknessNm > 0, 'thicknessNm must be > 0');
  req(finite(filmIor) && filmIor >= 1, 'filmIor must be >= 1');
  req(finite(wavelengthNm) && wavelengthNm > 0, 'wavelengthNm must be > 0');
  req(finite(cosTheta) && cosTheta > 0 && cosTheta <= 1, 'cosTheta outside (0,1]');
  const opticalPathNm = 2 * filmIor * thicknessNm * cosTheta;
  return { opticalPathNm, order: opticalPathNm / wavelengthNm, phaseRad: 2 * Math.PI * opticalPathNm / wavelengthNm };
}
export function complexMaterialAudit({
  transmission = 0, reflectance = 0.04, diffuse = 0, ior = 1.5,
  thinFilm = null, subsurface = null, anisotropy = 0,
  tangentProvided = false, roughness = 0.5, thickness = null,
} = {}) {
  const issues = [];
  for (const [k, v] of Object.entries({ transmission, reflectance, diffuse, anisotropy, roughness }))
    if (!finite(v) || v < 0 || v > 1) issues.push(k + ' outside [0,1]');
  if (!finite(ior) || ior < 1 || ior > 2.5) issues.push('ior ' + ior + ' outside [1,2.5]');
  const energy = transmission + reflectance + diffuse;
  if (energy > 1 + 1e-9) issues.push('energy transmission+reflectance+diffuse = ' + energy.toFixed(3) + ' > 1: double-counted lobes');
  // Fresnel 正入射下限:声明反射低于 ior 决定的物理下限即假账。
  if (finite(ior) && ior >= 1) {
    const f0 = Math.pow((ior - 1) / (ior + 1), 2);
    if (transmission > 0 && reflectance < f0 - 1e-6)
      issues.push('reflectance ' + reflectance + ' below Fresnel F0 ' + f0.toFixed(4) + ' for ior ' + ior);
  }
  let film = null;
  if (thinFilm) {
    if (!(thinFilm.thicknessNm >= 50 && thinFilm.thicknessNm <= 2000))
      issues.push('thin film thickness ' + thinFilm.thicknessNm + 'nm outside visible interference band [50,2000]');
    else film = thinFilmPhase(thinFilm);
  }
  if (subsurface) {
    if (!(finite(subsurface.radius) && subsurface.radius > 0)) issues.push('subsurface radius must be > 0');
    if (thickness !== null && finite(subsurface.radius) && subsurface.radius > thickness)
      issues.push('subsurface radius exceeds material thickness: light exits everywhere, reads as glow');
    if (subsurface.color && !subsurface.color.every(c => finite(c) && c >= 0 && c <= 1))
      issues.push('subsurface color channel outside [0,1]');
  }
  if (anisotropy > 0.05 && !tangentProvided)
    issues.push('anisotropy ' + anisotropy + ' without tangent frame: highlight direction undefined');
  // 各向异性把粗糙度拆两轴,任一轴趋零出针状高光。
  const ax = roughness * Math.sqrt(1 + anisotropy), ay = roughness * Math.sqrt(Math.max(0, 1 - anisotropy));
  if (anisotropy > 0.05 && ay < 0.03) issues.push('anisotropic minor-axis roughness ' + ay.toFixed(3) + ' < 0.03: needle highlight aliasing');
  return { pass: issues.length === 0, energy, film, anisotropicRoughness: [ax, ay], issues };
}

// ---------- 07 光照空间层次:间接/反射/接触阴影/体积 ----------
// 层次预算先行:接触阴影半径由光源角尺寸与遮挡距离的相似
// 三角形决定,不是手调常数;体积步数由光学厚度决定;反射
// 探针覆盖率可数;间接份额不得吞掉直射层次。
export function lightingHierarchyPlan({
  lightRadius, lightDistance, contactDistance, opticalDepth = 0, maxStepTau = 0.2,
} = {}) {
  req(finite(lightRadius) && lightRadius > 0, 'lightRadius must be > 0');
  req(finite(lightDistance) && lightDistance > 0, 'lightDistance must be > 0');
  req(finite(contactDistance) && contactDistance >= 0, 'contactDistance must be >= 0');
  req(finite(opticalDepth) && opticalDepth >= 0, 'opticalDepth must be >= 0');
  req(finite(maxStepTau) && maxStepTau > 0, 'maxStepTau must be > 0');
  return {
    penumbraRadius: lightRadius / lightDistance * contactDistance,
    requiredVolumeSteps: opticalDepth === 0 ? 0 : Math.max(8, Math.ceil(opticalDepth / maxStepTau)),
  };
}
export function lightingHierarchyAudit({
  shares = {}, contactShadow = null, volume = null,
  probes = [], coveragePoints = [], minProbeCoverage = 0.95,
} = {}) {
  const issues = [];
  const keys = ['direct', 'indirect', 'reflection', 'volume'];
  let shareSum = 0;
  for (const k of keys) {
    const v = shares[k] ?? 0;
    if (!finite(v) || v < 0 || v > 1) issues.push('share ' + k + ' outside [0,1]');
    else shareSum += v;
  }
  if (shareSum > 1 + 1e-9) issues.push('lighting shares sum ' + shareSum.toFixed(3) + ' > 1: hierarchy over budget');
  if ((shares.indirect ?? 0) > 0.6) issues.push('indirect share > 0.6: ambient washes out direct hierarchy');
  if (contactShadow) {
    const plan = lightingHierarchyPlan(contactShadow);
    const r = contactShadow.radius;
    if (!finite(r) || r <= 0) issues.push('contact shadow radius must be > 0');
    else if (plan.penumbraRadius > 0) {
      const ratio = r / plan.penumbraRadius;
      if (ratio < 0.4 || ratio > 2.5)
        issues.push('contact radius ' + r + ' is ' + ratio.toFixed(2) + 'x geometric penumbra ' + plan.penumbraRadius.toFixed(4) + ', outside [0.4,2.5]');
    }
  }
  if (volume) {
    const plan = lightingHierarchyPlan({ lightRadius: 1, lightDistance: 1, contactDistance: 0, opticalDepth: volume.opticalDepth ?? 0 });
    if (!finite(volume.steps) || volume.steps < plan.requiredVolumeSteps)
      issues.push('volume steps ' + volume.steps + ' < required ' + plan.requiredVolumeSteps + ' for opticalDepth ' + volume.opticalDepth);
  }
  let probeCoverage = null;
  if (coveragePoints.length) {
    if (!probes.length) issues.push('coverage points declared but no reflection probes');
    const covered = coveragePoints.filter(p => probes.some(pr =>
      finite(pr.radius) && pr.radius > 0 && Math.hypot(p[0] - pr.position[0], p[1] - pr.position[1], (p[2] ?? 0) - (pr.position[2] ?? 0)) <= pr.radius)).length;
    probeCoverage = covered / coveragePoints.length;
    if (probeCoverage < minProbeCoverage)
      issues.push('reflection probe coverage ' + probeCoverage.toFixed(3) + ' < ' + minProbeCoverage + ': uncovered area falls back to flat ambient');
  }
  return { pass: issues.length === 0, shareSum, probeCoverage, issues };
}

// ---------- 08 自然分布:聚集/排斥/竞争/区域过渡 ----------
// 确定性种子;聚集用中心+高斯偏移与均匀混合,排斥用最小间距
// 拒绝采样,竞争按邻居压力淘汰弱者,过渡带用 smoothstep 密度
// 因子而非硬边界。密度梯度本体见 vegetation-and-forms §3,
// 环境势场见 systems/environment-field,此处补四机制同场审计。
function seedRng(seed) {
  let h = 2166136261 >>> 0;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  let state = h >>> 0;
  return () => { // mulberry32
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function naturalDistribution({
  seed = 1, count = 100, width = 10, depth = 10, minDistance = 0.3,
  clusterStrength = 0.6, clusterCount = 5, clusterRadius = 1.2,
  competitionRadius = 0.8, competitionThreshold = 0.18,
  transition = null, // {center, width, densityRatio}: x 过渡带后密度倍率
} = {}) {
  req(Number.isInteger(count) && count > 0, 'count must be a positive integer');
  req(finite(width) && width > 0 && finite(depth) && depth > 0, 'width/depth must be > 0');
  req(finite(minDistance) && minDistance >= 0, 'minDistance must be >= 0');
  req(finite(clusterStrength) && clusterStrength >= 0 && clusterStrength <= 1, 'clusterStrength outside [0,1]');
  req(Number.isInteger(clusterCount) && clusterCount > 0, 'clusterCount must be a positive integer');
  req(finite(clusterRadius) && clusterRadius > 0, 'clusterRadius must be > 0');
  if (transition) {
    req(finite(transition.center) && finite(transition.width) && transition.width > 0, 'transition needs center and width > 0');
    req(finite(transition.densityRatio) && transition.densityRatio >= 0 && transition.densityRatio <= 1, 'transition densityRatio outside [0,1]');
  }
  const rand = seedRng(seed);
  const centers = Array.from({ length: clusterCount }, () => [rand() * width, rand() * depth]);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(rand(), 1e-12))) * Math.cos(2 * Math.PI * rand());
  const points = [];
  let attempts = 0;
  const maxAttempts = count * 300;
  while (points.length < count && attempts < maxAttempts) {
    attempts++;
    let x, z;
    if (rand() < clusterStrength) {
      const c = centers[Math.floor(rand() * clusterCount)];
      x = c[0] + gauss() * clusterRadius; z = c[1] + gauss() * clusterRadius;
    } else { x = rand() * width; z = rand() * depth; }
    if (x < 0 || x > width || z < 0 || z > depth) continue;
    if (transition) {
      const t = smoothstep(transition.center - transition.width / 2, transition.center + transition.width / 2, x);
      const density = 1 + (transition.densityRatio - 1) * t;
      if (rand() > density) continue;
    }
    if (minDistance > 0 && points.some(p => Math.hypot(p.x - x, p.z - z) < minDistance)) continue;
    points.push({ x, z, vigor: rand() });
  }
  req(points.length === count, 'could not place ' + count + ' points: minDistance/cluster settings infeasible for area');
  // 生长竞争:邻居压力压低生长量,低于阈值淘汰(账目保留)。
  for (const p of points) {
    let pressure = 0;
    for (const q of points) {
      if (q === p) continue;
      const d = Math.hypot(p.x - q.x, p.z - q.z);
      if (d < competitionRadius) pressure += (1 - d / competitionRadius) * q.vigor;
    }
    p.growth = p.vigor / (1 + pressure);
  }
  const survivors = points.filter(p => p.growth >= competitionThreshold);
  const culled = points.filter(p => p.growth < competitionThreshold);
  return { points: survivors, culled, centers, attempts };
}
export function distributionAudit(points = [], {
  width, depth, minDistance = 0, expectClustered = null,
} = {}) {
  const issues = [];
  if (points.length < 2) return { pass: false, issues: ['need >= 2 points'] };
  req(finite(width) && width > 0 && finite(depth) && depth > 0, 'width/depth must be > 0');
  let minPair = Infinity, nnSum = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!(p.x >= 0 && p.x <= width && p.z >= 0 && p.z <= depth)) issues.push('point ' + i + ' outside bounds');
    let nn = Infinity;
    for (let j = 0; j < points.length; j++) {
      if (i === j) continue;
      const d = Math.hypot(p.x - points[j].x, p.z - points[j].z);
      if (d < nn) nn = d;
      if (j > i && d < minPair) minPair = d;
    }
    nnSum += nn;
  }
  if (minDistance > 0 && minPair < minDistance - 1e-9)
    issues.push('min pair distance ' + minPair.toFixed(4) + ' < minDistance ' + minDistance + ': repulsion violated');
  const meanNN = nnSum / points.length;
  const csrMeanNN = 0.5 * Math.sqrt(width * depth / points.length); // 完全空间随机期望
  const clusterIndex = csrMeanNN / meanNN; // >1 聚集,<1 规则排斥
  if (expectClustered === true && clusterIndex <= 1.05)
    issues.push('cluster index ' + clusterIndex.toFixed(3) + ' <= 1.05: declared clustering not present (bypass uniform fails here)');
  if (expectClustered === false && clusterIndex > 1.3)
    issues.push('cluster index ' + clusterIndex.toFixed(3) + ' > 1.3: unexpected clumping');
  return { pass: issues.length === 0, minPairDistance: minPair, meanNearestNeighbor: meanNN, clusterIndex, issues };
}
