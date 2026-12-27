// detail/self-form @approx
// 自己生成精细形体五路机制纯核:距离场分档融合/提取定格、参数曲面
// 超椭圆截面与拓扑自检、生物锚点完整性、表面查询射线吸附、厚度
// 分波长吸收、绒毛壳层与体积步数档位、按题材选路。规格
// spec/self-form-mechanisms.md,台账 §174,经验 R104。软件实渲量测
// 标定,真 GPU 未验。
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// 1. 融合半径按部位分档:半径须小于该部位最小特征尺寸,否则小特征
//    (耳/吻/尾尖)被熔掉;鞍部占比升向 ~40% 是蜡像化报警。
export function blendRadiusAudit(parts = []) {
  const issues = [];
  for (const p of parts) {
    if (!(p.radius > 0) || !(p.minFeature > 0)) { issues.push(p.name + ': bad radius/feature'); continue; }
    if (p.radius >= p.minFeature) issues.push(p.name + ': radius ' + p.radius + ' >= minFeature ' + p.minFeature + ', small feature melts');
  }
  const saddle = parts.length ? Math.max(...parts.map(p => p.saddleRatio ?? 0)) : 0;
  if (saddle > 0.40) issues.push('saddle ratio ' + saddle.toFixed(3) + ' > 0.40: wax-figure warning, shrink blend radius');
  return { pass: issues.length === 0, saddleRatio: saddle, issues };
}

// 平滑最小值(多项式):k 为融合半径,连接处长出圆润过渡。
export function smin(a, b, k) {
  if (!(k > 0)) return Math.min(a, b);
  const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1);
  return b * (1 - h) + a * h - k * h * (1 - h);
}

// 2. 提取盒逐轴定格:按包围盒逐轴算格数,格距由最小特征决定
//    (至少 2 格跨最小特征);返回场求值量级与远景降档警告。
export function extractionPlan({ bbox, minFeature, resolutionCap = 256 } = {}) {
  if (!bbox || bbox.length !== 3 || !(minFeature > 0)) throw new Error('extractionPlan: bad input');
  const cell = minFeature / 2;
  const cells = bbox.map(s => Math.ceil(s / cell));
  const capped = cells.some(c => c > resolutionCap);
  const evals = cells.reduce((a, c) => a * (c + 1), 1);
  return {
    cell, cells, evals, capped,
    note: capped ? 'resolution cap hit: small features lost, far-view tier only' : 'per-axis grid fits cap',
  };
}

// 3. 超椭圆截面点:指数 n=2 圆、n>2 趋圆角矩形、n<2 趋菱形。
export function superellipsePoint(theta, a, b, n) {
  if (!(a > 0) || !(b > 0) || !(n > 0)) throw new Error('superellipsePoint: bad input');
  const c = Math.cos(theta), s = Math.sin(theta), e = 2 / n;
  return [
    a * Math.sign(c) * Math.pow(Math.abs(c), e),
    b * Math.sign(s) * Math.pow(Math.abs(s), e),
  ];
}

// 4. 放样拓扑自检:退化/边界/非流形/自交必须为零;尖锐边登记
//    不隐藏(真开口的真实代价),但超预算要报。
export function loftTopologyAudit({ degenerate = 0, boundary = 0, nonManifold = 0, selfIntersect = 0, sharpEdges = 0, sharpBudget = 400 } = {}) {
  const issues = [];
  if (degenerate > 0) issues.push('degenerate faces ' + degenerate);
  if (boundary > 0) issues.push('boundary edges ' + boundary + ': loft not closed');
  if (nonManifold > 0) issues.push('non-manifold edges ' + nonManifold);
  if (selfIntersect > 0) issues.push('self-intersections ' + selfIntersect + ': parts interpenetrate');
  if (sharpEdges > sharpBudget) issues.push('sharp edges ' + sharpEdges + ' > budget ' + sharpBudget);
  return { pass: issues.length === 0, sharpEdges, issues };
}

// 5. 生物锚点完整性:每体型一份锚点表,缺项物种读不出来;
//    后腿膝藏体内/踝高/趾着地是写死项。
export const BIO_ANCHORS = ['withers', 'croup', 'chest', 'bellyLine', 'shoulderPivot', 'hipPivot', 'head', 'neck'];
export function bioAnchorAudit(table = {}) {
  const issues = [];
  for (const k of BIO_ANCHORS) if (!table[k]) issues.push('missing anchor ' + k);
  if (table.hindLeg && table.hindLeg.kneeInside !== true) issues.push('hind knee must hide inside body, else reads as human in trousers');
  if (table.hindLeg && !(table.hindLeg.ankleHeight > 0)) issues.push('hind ankle height must be above ground');
  return { pass: issues.length === 0, issues };
}

// 6. 表面查询加射线吸附:查询只提议位置,吸附后距渲染网格的
//    残差须在容差内;浮空/下陷/跨关节计数必须为零。
export function surfaceSnapAudit(parts = [], { tolerance = 0.002 } = {}) {
  let floating = 0, sunk = 0, crossJoint = 0;
  for (const p of parts) {
    if (p.gap > tolerance) floating++;
    if (p.gap < -tolerance) sunk++;
    if (p.crossesJoint) crossJoint++;
  }
  const issues = [];
  if (floating) issues.push(floating + ' parts floating: snap to rendered mesh by raycast');
  if (sunk) issues.push(sunk + ' parts sunk below surface');
  if (crossJoint) issues.push(crossJoint + ' parts cross moving joints');
  return { pass: issues.length === 0, floating, sunk, crossJoint, issues };
}

// 7. 厚度分波长吸收:透射率 exp(-sigma_c * thickness),逐通道
//    sigma 不同使厚心变深变色;厚度常数时薄厚比恰为 1(等于没做)。
export function thicknessAbsorption({ sigma = [0.4, 1.2, 1.8], thin = 0.05, thick = 0.8 } = {}) {
  const t = d => sigma.map(s => Math.exp(-s * d));
  const thinT = t(thin), thickT = t(thick);
  const lum = v => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  return {
    thin: thinT, thick: thickT,
    thinThickRatio: lum(thinT) / Math.max(lum(thickT), 1e-9),
    thickRedGreen: thickT[0] / Math.max(thickT[1], 1e-9),
  };
}

// 8. 绒毛壳层档位:16 层性价比拐点,远景 8,特写至多 32。
export function shellLayerPlan({ screenHeightPx = 450, subjectFraction = 0.6 } = {}) {
  const px = screenHeightPx * subjectFraction;
  const layers = px < 120 ? 8 : px < 500 ? 16 : 32;
  return { layers, note: layers === 16 ? 'sweet spot: doubling layers gains little' : layers === 8 ? 'far view tier' : 'close-up tier, watch fill cost' };
}

// 9. 体积步进步数:40 步误差约 0.0015,64 步后不可分;
//    步数少只伤细节连贯不改整体浓淡。
export function volumeStepPlan({ steps = 40 } = {}) {
  const err = 0.0015 * Math.pow(40 / steps, 2);
  return { steps, approxError: err, note: steps >= 64 ? 'beyond visible difference' : steps < 24 ? 'detail coherence breaks, do not misread as density' : 'usable tier' };
}

// 10. 按题材选路:主体定主路,连接处借距离场融合。
export function selfFormRoute(kind) {
  const routes = {
    organic: 'sdf', creature: 'bio-anchor', vehicle: 'loft', vessel: 'loft',
    mechanical: 'hard-assembly', architecture: 'hard-assembly',
    jelly: 'soft-thickness', plush: 'soft-shell', weather: 'volume',
    vegetation: 'colonization', terrain: 'erosion-bake',
  };
  const route = routes[kind];
  if (!route) return { route: null, issues: ['unknown kind ' + kind + ': classify subject before generating'] };
  return { route, junction: 'sdf-blend', issues: [] };
}
