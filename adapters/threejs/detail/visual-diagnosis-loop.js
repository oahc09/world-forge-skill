// detail/visual-diagnosis-loop @approx PARTIAL
// 09-14 视觉评价与自主修正闭环纯核:差异定位/三维结构诊断/材质根因
// 判别/修复策略选择/局部修复保护/候选选优校准。规格
// spec/visual-diagnosis-loop-mechanisms.md。深化而非重复既有件:VRE
// (spec/visual-reverse-engineering.md)给了差异表与实验卡的文字纪律,
// diagnostic-views 给了十模式定位层,score-loop 给了配对盲评与选优
// 程序,candidate-screen/eval-parallel-gates 给了候选筛选与评审独立
// 性/翻转探针;本核补的是把它们串成同一套对象编号/区域/视角/帧证据/
// 保护指标的机械账,使「局部变好但焦点构图氛围退步」能被机器抓住。
// 全部零依赖纯函数:只判证据账是否自洽,不判画面好不好。阈值均为
// estimated 起始带(与 score-loop 0.2 回归线、75% 稳定性门同口径),
// 未经独立评审样本标定;真 GPU 未验。非法输入 fail-closed:容器形状
// 错抛 TypeError,语义缺项记 issue 且 pass=false,绝不静默放行。
const isStr = v => typeof v === 'string' && v.trim().length > 0;
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const round3 = v => Math.round(v * 1000) / 1000;
const EPS = 1e-9;

function needArray(v, name) {
  if (!Array.isArray(v)) throw new TypeError(`visual-diagnosis-loop: ${name} must be an array`);
  return v;
}
function needObject(v, name) {
  if (!v || typeof v !== 'object' || Array.isArray(v))
    throw new TypeError(`visual-diagnosis-loop: ${name} must be an object`);
  return v;
}

// ---------- 共享身份:区域(归一化包围盒) ----------
// region={x,y,w,h},原点左上,坐标归一化到帧宽高。同一区域表示贯穿
// 09 定位、12 修复触及面、13 高分保护区,三处可机械对账。
export function regionIssues(region) {
  if (!region || typeof region !== 'object') return ['missing region'];
  const { x, y, w, h } = region;
  if (![x, y, w, h].every(isNum)) return ['region x/y/w/h must be finite numbers'];
  const issues = [];
  if (x < 0 || y < 0 || w <= 0 || h <= 0) issues.push('region origin/size out of range');
  if (x + w > 1 + EPS || y + h > 1 + EPS) issues.push('region exceeds frame');
  // 占满整帧的「定位」等于没定位:除构图/氛围类全局意见外不可执行。
  if (w * h > 0.9) issues.push('region covers >90% of frame: not a localization');
  return issues;
}
export function regionIoU(a, b) {
  if (regionIssues(a).length || regionIssues(b).length)
    throw new TypeError('visual-diagnosis-loop: regionIoU needs valid regions');
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const inter = ix * iy;
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? round3(inter / union) : 0;
}

// ---------- 09 视觉差异定位 ----------
// 评审意见结构化为对象 ID+区域+维度+严重度+帧证据+视角。缺任一
// 定位件的意见降级为不可执行(只能作方向参考,不许进修复清单);
// 审计定位覆盖率(条数与严重度加权两口径),高严重度未定位一票否决。
export const FINDING_DIMENSIONS = Object.freeze([
  'identity', 'silhouette', 'structure', 'proportion', 'material',
  'lighting', 'exposure', 'post', 'composition', 'focus', 'atmosphere', 'motion',
]);
// 全局维度允许整帧区域(构图/氛围本就是全帧关系),其余必须局部化。
const GLOBAL_DIMENSIONS = new Set(['composition', 'atmosphere']);

// T26. Associate RGB changes with the visible surfaces on both sides.
// IDs are decoded per frame: same names, not the same draw order, correspond.
// Shared pixels are counted once globally. This is not causal attribution.
export function locateDifferences(before, after, {threshold=20}={}) {
  const {width,height} = needObject(before,'before');
  if (!Number.isInteger(threshold) || threshold<1 || threshold>255)
    throw new RangeError('threshold must be an integer 1..255');
  for (const frame of [before,after]) {
    if (![width,height].every(x=>Number.isInteger(x) && x>0)
      || frame?.width !== width || frame?.height !== height
      || ![frame.rgb,frame.objectId].every(x=>x instanceof Uint8Array && x.length===4*width*height))
      throw new TypeError('frames require equal dimensions and RGBA byte buffers');
    const ids = needArray(frame.objects,'objects');
    if (ids[0]!==null || !ids.slice(1).every(isStr) || new Set(ids).size !== ids.length)
      throw new TypeError('expected unique object IDs and null background');
  }
  function owner(frame,i) {
    const a = frame.objectId;
    const name = frame.objects[a[i] | (a[i+1]<<8) | (a[i+2]<<16)];
    if (name === undefined) throw Error('unknown object ID in evidence');
    return name;
  }
  let changedPixels=0, backgroundPixels=0;
  const rows = new Map();
  function add(id,x,y,delta) {
    if (!rows.has(id)) rows.set(id,{pixels:0,maxDelta:0,x0:x,y0:y,x1:x,y1:y});
    const r=rows.get(id);
    r.pixels++;
    r.maxDelta=Math.max(r.maxDelta,delta);
    r.x0=Math.min(r.x0,x); r.x1=Math.max(r.x1,x);
    r.y0=Math.min(r.y0,y); r.y1=Math.max(r.y1,y);
  }
  const a=before.rgb,b=after.rgb;
  for (let i=0;i<a.length;i+=4) {
    const old=owner(before,i), now=owner(after,i);
    const delta=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
    if (delta<threshold) continue;
    changedPixels++;
    if (!old && !now) backgroundPixels++;
    const x=(i/4)%width, y=Math.floor(i/4/width);
    if (old) add(old,x,y,delta);
    if (now && now!==old) add(now,x,y,delta);
  }
  const findings=Array.from(rows,([objectId,r])=>({
    objectId, pixels:r.pixels, maxDelta:r.maxDelta,
    region:{x:r.x0/width,y:r.y0/height,w:(r.x1+1-r.x0)/width,h:(r.y1+1-r.y0)/height},
    frameRef:after.frameRef, beforeRef:before.frameRef, viewId:after.viewId,
  })).sort((a,b)=>b.pixels-a.pixels || b.maxDelta-a.maxDelta);
  return {changedPixels,backgroundPixels,findings};
}

export function findingLocalization(finding, { knownObjectIds, knownFrameRefs } = {}) {
  needObject(finding, 'finding');
  const missing = [];
  if (!isStr(finding.id)) missing.push('id');
  if (!isStr(finding.objectId)) missing.push('objectId');
  else if (knownObjectIds && !knownObjectIds.includes(finding.objectId))
    missing.push(`objectId:${finding.objectId} not in scene registry`);
  if (!FINDING_DIMENSIONS.includes(finding.dimension)) missing.push('dimension');
  if (!isNum(finding.severity) || finding.severity < 1 || finding.severity > 5)
    missing.push('severity(1-5)');
  if (!isStr(finding.frameRef)) missing.push('frameRef');
  else if (knownFrameRefs && !knownFrameRefs.includes(finding.frameRef))
    missing.push(`frameRef:${finding.frameRef} not in evidence set`);
  if (!isStr(finding.viewId)) missing.push('viewId');
  const rIssues = regionIssues(finding.region)
    .filter(m => !(GLOBAL_DIMENSIONS.has(finding.dimension)
      && m.startsWith('region covers')));
  if (rIssues.length) missing.push(...rIssues.map(m => `region: ${m}`));
  if (!isStr(finding.claim)) missing.push('claim(可观察差异一句话)');
  return { id: finding.id ?? null, executable: missing.length === 0, missing };
}

export function localizationCoverageAudit(findings, {
  knownObjectIds, knownFrameRefs, minCoverage = 0.8, criticalSeverity = 4,
} = {}) {
  needArray(findings, 'findings');
  if (!isNum(minCoverage) || minCoverage < 0 || minCoverage > 1)
    throw new TypeError('visual-diagnosis-loop: minCoverage must be in [0,1]');
  const rows = findings.map(f => ({
    ...findingLocalization(f, { knownObjectIds, knownFrameRefs }),
    severity: isNum(f?.severity) ? f.severity : null,
    objectId: f?.objectId ?? null, dimension: f?.dimension ?? null,
  }));
  const issues = [];
  const ids = rows.map(r => r.id).filter(isStr);
  if (new Set(ids).size !== ids.length) issues.push('duplicate finding id: 编号不唯一无法对账');
  if (rows.length === 0) issues.push('no findings: 空清单不算定位完成');
  const executable = rows.filter(r => r.executable);
  const coverage = rows.length ? executable.length / rows.length : 0;
  const sevTotal = rows.reduce((s, r) => s + (r.severity ?? 0), 0);
  const sevCovered = executable.reduce((s, r) => s + (r.severity ?? 0), 0);
  const weightedCoverage = sevTotal > 0 ? sevCovered / sevTotal : 0;
  if (rows.length && coverage < minCoverage)
    issues.push(`localization coverage ${round3(coverage)} < ${minCoverage}: 多数意见不可执行,先补定位再修`);
  const criticalUnlocalized = rows.filter(r => !r.executable
    && r.severity !== null && r.severity >= criticalSeverity);
  if (criticalUnlocalized.length)
    issues.push(`${criticalUnlocalized.length} 条高严重度(>=${criticalSeverity})意见未定位: ${criticalUnlocalized.map(r => r.id).join(',')}`);
  return {
    pass: issues.length === 0, issues, rows,
    total: rows.length, executableCount: executable.length,
    coverage: round3(coverage), weightedCoverage: round3(weightedCoverage),
    downgraded: rows.filter(r => !r.executable).map(r => r.id),
  };
}

// ---------- 10 三维结构诊断 ----------
// 多视角观测表审计结构缺失/比例偏差/遮挡。关键认识论区分:没观测
// 过(UNOBSERVED)不等于结构缺失;观测过但各视角都看不见才判
// MISSING_OR_OCCLUDED,且两者在观测表上不可分,必须回灰模/独立帧
// 区分,不许直接下「缺失」结论去补几何。
export function structureDiagnosisAudit({ structures, views, observations } = {}) {
  needArray(structures, 'structures');
  needArray(views, 'views');
  needArray(observations, 'observations');
  const issues = [];
  const viewIds = new Set();
  for (const v of views) {
    if (!isStr(v?.viewId)) { issues.push('view missing viewId'); continue; }
    if (viewIds.has(v.viewId)) issues.push(`duplicate viewId ${v.viewId}`);
    viewIds.add(v.viewId);
    if (v.azimuthDeg !== undefined && (!isNum(v.azimuthDeg) || v.azimuthDeg < 0 || v.azimuthDeg >= 360))
      issues.push(`view ${v.viewId}: azimuthDeg must be in [0,360)`);
    if (v.elevationDeg !== undefined && (!isNum(v.elevationDeg) || v.elevationDeg < -90 || v.elevationDeg > 90))
      issues.push(`view ${v.viewId}: elevationDeg must be in [-90,90]`);
  }
  // 方位扇区覆盖:8 扇区(45° 一格),只从一侧看的结构诊断不可信。
  const sectors = new Set(views.filter(v => isNum(v?.azimuthDeg))
    .map(v => Math.floor(v.azimuthDeg / 45)));
  const azimuthDeclared = views.some(v => isNum(v?.azimuthDeg));
  if (azimuthDeclared && sectors.size < 3)
    issues.push(`azimuth coverage ${sectors.size}/8 sectors <3: 视角太集中,遮挡与缺失分不清`);
  if (views.length < 2) issues.push('views <2: 单视角不许判三维结构');

  const obsByObject = new Map();
  for (const o of observations) {
    if (!isStr(o?.objectId) || !isStr(o?.viewId)) { issues.push('observation missing objectId/viewId'); continue; }
    if (!viewIds.has(o.viewId)) issues.push(`observation references unknown view ${o.viewId}`);
    if (!isNum(o.visibleFraction) || o.visibleFraction < 0 || o.visibleFraction > 1) {
      issues.push(`observation ${o.objectId}@${o.viewId}: visibleFraction must be in [0,1]`);
      continue;
    }
    if (!obsByObject.has(o.objectId)) obsByObject.set(o.objectId, []);
    obsByObject.get(o.objectId).push(o);
  }

  const rows = structures.map(s => {
    const rowIssues = [];
    if (!isStr(s?.objectId)) return { objectId: null, verdict: 'INVALID', issues: ['missing objectId'] };
    const obs = obsByObject.get(s.objectId) ?? [];
    const visibleViews = obs.filter(o => o.visibleFraction >= 0.5);
    const minVisibleViews = s.minVisibleViews ?? (s.critical ? 2 : 1);
    if (!Number.isInteger(minVisibleViews) || minVisibleViews < 1)
      rowIssues.push('minVisibleViews must be a positive integer');
    let verdict = 'OK';
    if (obs.length === 0) {
      verdict = 'UNOBSERVED';
      rowIssues.push(`${s.objectId}: 无任何视角观测,不得判缺失也不得判存在`);
    } else if (visibleViews.length === 0) {
      verdict = 'MISSING_OR_OCCLUDED';
      rowIssues.push(`${s.objectId}: ${obs.length} 个视角均不可见,回灰模/独立帧区分缺失与遮挡后再修`);
    } else if (visibleViews.length < minVisibleViews) {
      verdict = 'INSUFFICIENT_VIEWS';
      rowIssues.push(`${s.objectId}: 可见视角 ${visibleViews.length} < 要求 ${minVisibleViews}${s.critical ? '(关键结构)' : ''}`);
    }
    // 比例偏差:相对误差对目标容差,默认 10%(estimated;身份比例
    // 如头身比宜收紧到 5%,装饰比例可放宽,调用方显式声明)。
    let proportionDeviation = null;
    if (s.targetRatio !== undefined || s.observedRatio !== undefined) {
      const tol = s.ratioTolerance ?? 0.1;
      if (!isNum(s.targetRatio) || s.targetRatio <= 0 || !isNum(s.observedRatio) || s.observedRatio <= 0
        || !isNum(tol) || tol <= 0 || tol >= 1) {
        rowIssues.push(`${s.objectId}: targetRatio/observedRatio/ratioTolerance 非法`);
        if (verdict === 'OK') verdict = 'INVALID';
      } else {
        proportionDeviation = Math.abs(s.observedRatio - s.targetRatio) / s.targetRatio;
        if (proportionDeviation > tol + EPS) {
          if (verdict === 'OK') verdict = 'PROPORTION_OFF';
          rowIssues.push(`${s.objectId}: 比例偏差 ${round3(proportionDeviation)} > 容差 ${tol}`
            + `(observed ${s.observedRatio} vs target ${s.targetRatio})`);
        }
      }
    }
    const occluders = [...new Set(obs.filter(o => o.visibleFraction < 0.5 && isStr(o.occluderId))
      .map(o => o.occluderId))];
    return {
      objectId: s.objectId, critical: s.critical === true, verdict,
      observedViews: obs.length, visibleViews: visibleViews.length,
      maxVisibleFraction: obs.length ? round3(Math.max(...obs.map(o => o.visibleFraction))) : null,
      proportionDeviation: proportionDeviation === null ? null : round3(proportionDeviation),
      occluders, issues: rowIssues,
    };
  });
  for (const r of rows) issues.push(...r.issues);
  if (structures.length === 0) issues.push('no structures declared: 空结构表不算诊断完成');
  return {
    pass: issues.length === 0, issues, rows,
    viewCount: views.length, azimuthSectorsCovered: sectors.size,
  };
}

// ---------- 11 材质诊断:四类根因竞争假设判别 ----------
// 症状(发灰/发白/糊/塑料感)四类根因都能产生,靠症状定论必然误诊:
// 材质(albedo/粗糙度/法线)、灯光(方向/强度/阴影)、曝光(EV/
// tonemap)、后处理(bloom/DOF/雾)。判别靠鉴别观测:每类根因对一组
// 探针(诊断帧/扫参/移灯)有不同预测,观测与预测对账计分。证据不
// 足(探针太少、头名并列、头名自相矛盾)一律 INDETERMINATE 并给出
// 下一个最能区分头两名的探针,不许定论。
export const ROOT_CAUSES = Object.freeze(['material', 'lighting', 'exposure', 'post']);
// 探针结果词表(观测者按诊断帧/实验如实填,不许填推断):
// baseColor/directOnly/specularOnly/grayModel: 'abnormal'|'normal'
// noBloom/postBypass: 'symptomGone'|'symptomStays'
// lightMove: 'movesWithLight'|'staysOnSurface'
// exposureSweep: 'scalesWithExposure'|'relativeContrastStays'
// scope: 'singleObject'|'wholeFrame'|'brightAreasOnly'
export const ROOT_CAUSE_SIGNATURES = Object.freeze({
  material: {
    symptoms: '单件发灰/塑料感/颜色粘连/高光形态错,邻件正常',
    predictions: {
      baseColor: 'abnormal', lightMove: 'staysOnSurface',
      scope: 'singleObject', noBloom: 'symptomStays', postBypass: 'symptomStays',
    },
  },
  lighting: {
    symptoms: '形体在但明暗层序错/暗部全黑/高光落点错,换光位症状跟着走',
    predictions: {
      baseColor: 'normal', directOnly: 'abnormal', lightMove: 'movesWithLight',
      noBloom: 'symptomStays', postBypass: 'symptomStays',
    },
  },
  exposure: {
    symptoms: '整帧或全部亮区一起压暗/洗白,主体与背景同向变化',
    predictions: {
      baseColor: 'normal', scope: 'wholeFrame',
      exposureSweep: 'scalesWithExposure', noBloom: 'symptomStays',
      lightMove: 'staysOnSurface',
    },
  },
  post: {
    symptoms: '分量帧都正常、最终帧糊/晕/雾吞,关掉某 pass 症状消失',
    predictions: {
      baseColor: 'normal', directOnly: 'normal', specularOnly: 'normal',
      postBypass: 'symptomGone',
    },
  },
});
const PROBE_VOCAB = Object.freeze({
  baseColor: ['abnormal', 'normal'], directOnly: ['abnormal', 'normal'],
  specularOnly: ['abnormal', 'normal'], grayModel: ['abnormal', 'normal'],
  noBloom: ['symptomGone', 'symptomStays'], postBypass: ['symptomGone', 'symptomStays'],
  lightMove: ['movesWithLight', 'staysOnSurface'],
  exposureSweep: ['scalesWithExposure', 'relativeContrastStays'],
  scope: ['singleObject', 'wholeFrame', 'brightAreasOnly'],
});

export function materialRootCauseAudit({ objectId, observations = {} } = {}) {
  needObject(observations, 'observations');
  const issues = [];
  if (!isStr(objectId)) issues.push('missing objectId: 根因必须挂在 09 定位的对象上');
  const observed = {};
  for (const [probe, value] of Object.entries(observations)) {
    if (!(probe in PROBE_VOCAB)) { issues.push(`unknown probe ${probe}`); continue; }
    if (!PROBE_VOCAB[probe].includes(value)) {
      issues.push(`probe ${probe}: value must be one of ${PROBE_VOCAB[probe].join('/')}`);
      continue;
    }
    observed[probe] = value;
  }
  // 灰模就不正常 = 几何/结构问题,四类根因全不适用,先回 10。
  if (observed.grayModel === 'abnormal') {
    return {
      verdict: 'GEOMETRY_FIRST', rootCause: null, objectId: objectId ?? null,
      scores: null, issues: [...issues, 'grayModel abnormal: 先查结构(10),不许在材质/灯光里找'],
      nextProbe: null,
    };
  }
  const discriminating = Object.keys(observed).filter(p => p !== 'grayModel');
  const scores = {};
  for (const cause of ROOT_CAUSES) {
    let match = 0, mismatch = 0;
    for (const [probe, predicted] of Object.entries(ROOT_CAUSE_SIGNATURES[cause].predictions)) {
      if (!(probe in observed)) continue;
      // exposure 的 scope 预测 wholeFrame,brightAreasOnly 亦相容(亮区
      // 先 clipping),记半匹配不记矛盾。
      if (cause === 'exposure' && probe === 'scope' && observed[probe] === 'brightAreasOnly') {
        match += 0.5; continue;
      }
      if (observed[probe] === predicted) match++; else mismatch++;
    }
    scores[cause] = { match, mismatch, net: round3(match - mismatch) };
  }
  const ranked = [...ROOT_CAUSES].sort((a, b) =>
    scores[b].net - scores[a].net || scores[a].mismatch - scores[b].mismatch
    || a.localeCompare(b));
  const [top, second] = ranked;
  // 下一探针:未观测且头两名预测不同的探针,优先能一锤定音的。
  const nextProbe = Object.keys(PROBE_VOCAB).find(p =>
    p !== 'grayModel' && !(p in observed)
    && ROOT_CAUSE_SIGNATURES[top].predictions[p]
    && ROOT_CAUSE_SIGNATURES[second].predictions[p]
    && ROOT_CAUSE_SIGNATURES[top].predictions[p] !== ROOT_CAUSE_SIGNATURES[second].predictions[p])
    ?? Object.keys(PROBE_VOCAB).find(p => p !== 'grayModel' && !(p in observed)
      && ROOT_CAUSE_SIGNATURES[top].predictions[p]) ?? null;
  const margin = scores[top].net - scores[second].net;
  const conclusive = issues.length === 0
    && discriminating.length >= 2
    && scores[top].match >= 2
    && scores[top].mismatch === 0
    && margin >= 2;
  if (!conclusive) {
    const why = discriminating.length < 2
      ? `鉴别观测 ${discriminating.length} <2: 症状本身不定论`
      : scores[top].mismatch > 0
        ? `头名 ${top} 有 ${scores[top].mismatch} 项预测被观测推翻`
        : `头名 ${top} 与次名 ${second} 分差 ${round3(margin)} <2: 证据分不开`;
    return {
      verdict: 'INDETERMINATE', rootCause: null, objectId: objectId ?? null,
      scores, ranked, nextProbe,
      issues: [...issues, why + (nextProbe ? `; 下一探针 ${nextProbe}` : '')],
    };
  }
  return {
    verdict: 'CONCLUSIVE', rootCause: top, objectId,
    scores, ranked, margin: round3(margin), nextProbe: null, issues,
  };
}

// ---------- 12 修复策略选择 ----------
// 按根因生成多种可验证修复方案:每案单变量、预期增益、风险、验证
// 方式(同视角同帧口径+指标+阈值)、回滚点。模板增益/风险是
// estimated 先验不是承诺;排序分=增益×(1-风险),同分低风险优先。
// 根因未定论(INDETERMINATE)时只许生成探针案,不许生成修复案——
// 这是 11 与 12 之间的机械闸,防「没查清就动手」。
export const REPAIR_TEMPLATES = Object.freeze({
  material: [
    { key: 'albedo-dose', variable: 'albedoValueSaturation', expectedGain: 0.4, risk: 0.25 },
    { key: 'roughness-dose', variable: 'roughness', expectedGain: 0.35, risk: 0.3 },
    { key: 'normal-detail-scale', variable: 'normalDetailScale', expectedGain: 0.3, risk: 0.4 },
  ],
  lighting: [
    { key: 'key-direction', variable: 'keyLightDirection', expectedGain: 0.45, risk: 0.35 },
    { key: 'fill-ratio', variable: 'fillRatio', expectedGain: 0.35, risk: 0.25 },
    { key: 'shadow-softness', variable: 'shadowSoftness', expectedGain: 0.25, risk: 0.2 },
  ],
  exposure: [
    { key: 'ev-shift', variable: 'exposureEV', expectedGain: 0.4, risk: 0.3 },
    { key: 'tonemap-shoulder', variable: 'tonemapShoulder', expectedGain: 0.35, risk: 0.35 },
  ],
  post: [
    { key: 'bloom-threshold-radius', variable: 'bloomThreshold', expectedGain: 0.35, risk: 0.25 },
    { key: 'dof-aperture', variable: 'dofAperture', expectedGain: 0.3, risk: 0.3 },
    { key: 'fog-density', variable: 'fogDensity', expectedGain: 0.3, risk: 0.3 },
  ],
  structure: [
    { key: 'proportion-scale', variable: 'partProportionScale', expectedGain: 0.45, risk: 0.4 },
    { key: 'layout-spacing', variable: 'layoutSpacing', expectedGain: 0.4, risk: 0.35 },
    { key: 'occluder-shift', variable: 'occluderPosition', expectedGain: 0.35, risk: 0.45 },
  ],
});

export function generateRepairPlans({ finding, diagnosis, rollbackRef } = {}) {
  needObject(finding, 'finding');
  needObject(diagnosis, 'diagnosis');
  const loc = findingLocalization(finding);
  if (!loc.executable)
    throw new TypeError(`visual-diagnosis-loop: finding not localized (${loc.missing.join(',')}), 不许生成修复案`);
  if (!isStr(rollbackRef))
    throw new TypeError('visual-diagnosis-loop: rollbackRef required before generating plans');
  if (diagnosis.verdict === 'INDETERMINATE') {
    return [{
      id: `${finding.id}-probe`, kind: 'probe', findingId: finding.id,
      objectId: finding.objectId, variable: `probe:${diagnosis.nextProbe ?? 'unspecified'}`,
      expectedGain: 0, risk: 0, rollbackRef,
      verification: { viewId: finding.viewId, frameRef: finding.frameRef,
        metric: 'rootCauseVerdict', threshold: 'CONCLUSIVE' },
      note: '根因未定论:只许跑鉴别探针,不许修',
    }];
  }
  const cause = diagnosis.verdict === 'GEOMETRY_FIRST' ? 'structure' : diagnosis.rootCause;
  const templates = REPAIR_TEMPLATES[cause];
  if (!templates)
    throw new TypeError(`visual-diagnosis-loop: no repair templates for rootCause ${cause}`);
  if (diagnosis.objectId && diagnosis.objectId !== finding.objectId)
    throw new TypeError('visual-diagnosis-loop: diagnosis objectId != finding objectId, 编号对不上');
  return templates.map(t => ({
    id: `${finding.id}-${t.key}`, kind: 'repair', findingId: finding.id,
    objectId: finding.objectId, rootCause: cause, variable: t.variable,
    variables: [t.variable], expectedGain: t.expectedGain, risk: t.risk,
    rollbackRef, touchesRegions: [finding.region],
    verification: { viewId: finding.viewId, frameRef: finding.frameRef,
      metric: `${finding.dimension}Score`, threshold: `+${t.expectedGain} within protection tolerances` },
    note: 'expectedGain/risk 为 estimated 先验,非承诺;合入须过 13 保护审计',
  }));
}

export function repairPlanAudit(plans, { diagnosis } = {}) {
  needArray(plans, 'plans');
  const issues = [];
  if (plans.length === 0) issues.push('no plans: 空方案集不算选过策略');
  const byId = new Map();
  for (const p of plans) {
    if (!isStr(p?.id)) { issues.push('plan missing id'); continue; }
    if (byId.has(p.id)) issues.push(`duplicate plan id ${p.id}`);
    byId.set(p.id, p);
  }
  const rows = plans.map(p => {
    const pIssues = [];
    if (!isStr(p?.id)) return { id: null, executable: false, issues: ['missing id'] };
    const vars = Array.isArray(p.variables) ? p.variables
      : isStr(p.variable) ? [p.variable] : [];
    if (vars.length !== 1)
      pIssues.push(`${p.id}: 变量数 ${vars.length} !=1,多变量同改无法归因`);
    if (p.kind !== 'probe') {
      if (!isNum(p.expectedGain) || p.expectedGain <= 0)
        pIssues.push(`${p.id}: expectedGain 必须是正数`);
      if (!isNum(p.risk) || p.risk < 0 || p.risk > 1)
        pIssues.push(`${p.id}: risk 必须在 [0,1]`);
      if (diagnosis?.verdict === 'INDETERMINATE')
        pIssues.push(`${p.id}: 根因未定论时修复案不可执行,先跑探针`);
      if (diagnosis?.rootCause && p.rootCause && p.rootCause !== diagnosis.rootCause)
        pIssues.push(`${p.id}: rootCause ${p.rootCause} 与诊断 ${diagnosis.rootCause} 不符`);
    }
    const v = p.verification;
    if (!v || !isStr(v.metric) || v.threshold === undefined || v.threshold === ''
      || (!isStr(v.viewId) && !isStr(v.frameRef)))
      pIssues.push(`${p.id}: verification 须含 metric/threshold 与 viewId 或 frameRef`);
    if (!isStr(p.rollbackRef)) pIssues.push(`${p.id}: missing rollbackRef,无回滚点不许执行`);
    if (!isStr(p.objectId)) pIssues.push(`${p.id}: missing objectId,方案没挂到定位对象`);
    for (const other of p.conflictsWith ?? []) {
      if (!byId.has(other)) pIssues.push(`${p.id}: conflictsWith 指向不存在的 ${other}`);
      else if (!(byId.get(other).conflictsWith ?? []).includes(p.id))
        pIssues.push(`${p.id}<->${other}: 互斥声明不对称,合并执行会漏检`);
    }
    const score = isNum(p.expectedGain) && isNum(p.risk)
      ? round3(p.expectedGain * (1 - p.risk)) : null;
    return { id: p.id, kind: p.kind ?? 'repair', executable: pIssues.length === 0,
      score, expectedGain: p.expectedGain ?? null, risk: p.risk ?? null, issues: pIssues };
  });
  for (const r of rows) issues.push(...r.issues);
  const ranking = rows.filter(r => r.executable && r.kind !== 'probe')
    .sort((a, b) => b.score - a.score || a.risk - b.risk || a.id.localeCompare(b.id))
    .map(r => r.id);
  return {
    pass: issues.length === 0 && ranking.length > 0
      || (issues.length === 0 && rows.length > 0 && rows.every(r => r.kind === 'probe')),
    issues, rows, ranking,
    recommended: ranking[0] ?? null,
  };
}

// ---------- 13 局部修复保护 ----------
// 修复前后保护指标守恒:焦点/构图/氛围三项全帧保护 + 高分区域
// (修前 >=4.0 的区域分数)逐区保护。任一保护项退步超容差判
// ROLLBACK,目标项涨多少都不许补偿——这正是「水杯白点修好、波浪
// 木纹抢焦点、评审选回旧版」那类事故的机械闸。缺指标或前后观测
// 条件(视角/机位/种子)不一致判 INDETERMINATE,不许默认守恒。
export const PROTECTED_METRICS = Object.freeze(['focus', 'composition', 'atmosphere']);
export function protectionAudit({
  before, after, regions = [], target, contextBefore, contextAfter,
  tolerances = {}, highScoreFloor = 4.0,
} = {}) {
  needObject(before, 'before');
  needObject(after, 'after');
  needArray(regions, 'regions');
  const issues = [], regressions = [];
  // 默认容差与 final-audit regression 的 0.2 同口径;焦点更敏感
  // (第一眼落点漂移评审最先感知)收紧到 0.15,均 estimated。
  const tol = { focus: 0.15, composition: 0.2, atmosphere: 0.2, region: 0.2, ...tolerances };
  for (const [k, v] of Object.entries(tol))
    if (!isNum(v) || v < 0) issues.push(`tolerance ${k} must be a non-negative number`);

  if (contextBefore || contextAfter) {
    for (const key of ['viewId', 'cameraHash', 'seed']) {
      const a = contextBefore?.[key], b = contextAfter?.[key];
      if (a === undefined || b === undefined)
        issues.push(`context ${key} 缺一侧: 前后不可比`);
      else if (a !== b)
        issues.push(`context ${key} 前后不一致(${a} vs ${b}): 不是同条件对照`);
    }
  } else {
    issues.push('missing contextBefore/contextAfter: 同视角同机位同种子未声明,保护结论不可比');
  }

  const rows = [];
  for (const metric of PROTECTED_METRICS) {
    const b = before[metric], a = after[metric];
    if (!isNum(b) || !isNum(a)) {
      issues.push(`protected metric ${metric} 缺修前/修后分数`);
      rows.push({ metric, before: b ?? null, after: a ?? null, delta: null });
      continue;
    }
    const delta = round3(a - b);
    rows.push({ metric, before: b, after: a, delta, tolerance: tol[metric] });
    if (delta < -tol[metric])
      regressions.push({ metric, delta, tolerance: tol[metric] });
  }
  const regionRows = regions.map(r => {
    const rIssues = [];
    if (!isStr(r?.id)) rIssues.push('region missing id');
    rIssues.push(...regionIssues(r?.region).filter(m => !m.startsWith('region covers')));
    if (!isNum(r?.before) || !isNum(r?.after)) rIssues.push(`region ${r?.id}: 缺修前/修后分数`);
    if (rIssues.length) { issues.push(...rIssues); return { id: r?.id ?? null, delta: null, protected: false }; }
    const delta = round3(r.after - r.before);
    const isProtected = r.before >= highScoreFloor;
    const tolerance = isNum(r.tolerance) ? r.tolerance : tol.region;
    if (isProtected && delta < -tolerance)
      regressions.push({ metric: `region:${r.id}`, delta, tolerance });
    return { id: r.id, objectId: r.objectId ?? null, before: r.before, after: r.after,
      delta, protected: isProtected, tolerance };
  });

  let targetGain = null;
  if (target !== undefined) {
    if (!isNum(target?.before) || !isNum(target?.after))
      issues.push('target 缺修前/修后分数');
    else targetGain = round3(target.after - target.before);
  }
  const verdict = regressions.length ? 'ROLLBACK'
    : issues.length ? 'INDETERMINATE' : 'KEEP';
  return {
    pass: verdict === 'KEEP', verdict, issues, regressions,
    rows, regionRows, targetGain,
    note: verdict === 'ROLLBACK'
      ? '保护项退步超容差:回滚,目标增益不许补偿'
      : verdict === 'INDETERMINATE'
        ? '证据缺项或前后不可比:不许默认守恒,补齐再判'
        : '保护项守恒,修复可保留(仍须独立评审判优)',
  };
}

// ---------- 14 候选选优校准 ----------
// 自动选择与独立评审一致性账:一致率、翻转探针一致性、评审独立性、
// 单评审封顶、分数偏差。深化 score-loop §9 选优程序与 §10 校准门:
// 那里规定了怎么选,这里审计自动选择器本身可不可信——一致率 <75%
// (score-loop 稳定性门同口径)先修评价器再放大候选数。评审看过
// 自动选择结果 = 不独立,该组一致率作废不进分母。
export function selectionCalibrationAudit(groups, {
  minAgreement = 0.75, minFlipConsistency = 0.75, minGroups = 4, maxAbsBias = 0.4,
} = {}) {
  needArray(groups, 'groups');
  const issues = [], warnings = [];
  let agree = 0, comparable = 0, flipConsistent = 0, flipTotal = 0;
  const judgeIds = new Set();
  const biasSamples = [];
  const rows = groups.map(g => {
    const gIssues = [];
    if (!isStr(g?.groupId)) gIssues.push('group missing groupId');
    if (!isStr(g?.autoWinner)) gIssues.push(`${g?.groupId}: missing autoWinner`);
    const judges = Array.isArray(g?.judges) ? g.judges : [];
    if (judges.length === 0) gIssues.push(`${g?.groupId}: 无独立评审裁决,自动选择无对照`);
    const seen = new Set();
    const votes = new Map();
    for (const j of judges) {
      if (!isStr(j?.judgeId) || !isStr(j?.winner)) { gIssues.push(`${g.groupId}: judge 缺 judgeId/winner`); continue; }
      if (seen.has(j.judgeId)) gIssues.push(`${g.groupId}: 评审 ${j.judgeId} 重复计数`);
      seen.add(j.judgeId);
      judgeIds.add(j.judgeId);
      if (j.blinded !== true) gIssues.push(`${g.groupId}: 评审 ${j.judgeId} 未声明盲评`);
      if (j.sawAutoPick === true)
        gIssues.push(`${g.groupId}: 评审 ${j.judgeId} 看过自动选择结果,一致率作废`);
      if (j.isAuthor === true) gIssues.push(`${g.groupId}: 评审 ${j.judgeId} 是作者,自评不算独立`);
      votes.set(j.winner, (votes.get(j.winner) ?? 0) + 1);
    }
    // 评审共识:严格多数;平票无共识,该组不进一致率分母并声明。
    let consensus = null;
    const sorted = [...votes.entries()].sort((a, b) => b[1] - a[1]);
    if (sorted.length && (sorted.length === 1 || sorted[0][1] > sorted[1][1]))
      consensus = sorted[0][0];
    const independent = !gIssues.some(m => m.includes('看过自动选择') || m.includes('是作者')
      || m.includes('未声明盲评'));
    let agreed = null;
    if (consensus && isStr(g?.autoWinner) && independent) {
      comparable++;
      agreed = consensus === g.autoWinner;
      if (agreed) agree++;
    }
    for (const p of g?.flipPairs ?? []) {
      if (!isStr(p?.winnerFirst) || !isStr(p?.winnerSwapped)) {
        gIssues.push(`${g.groupId}: flipPair 缺 winnerFirst/winnerSwapped`);
        continue;
      }
      flipTotal++;
      if (p.winnerFirst === p.winnerSwapped) flipConsistent++;
    }
    for (const s of g?.scorePairs ?? []) {
      if (!isNum(s?.autoScore) || !isNum(s?.judgeScore)) {
        gIssues.push(`${g.groupId}: scorePair 须含有限 autoScore/judgeScore`);
        continue;
      }
      biasSamples.push(s.autoScore - s.judgeScore);
    }
    issues.push(...gIssues);
    return { groupId: g?.groupId ?? null, autoWinner: g?.autoWinner ?? null,
      consensus, agreed, judgeCount: judges.length, independent };
  });

  const agreementRate = comparable ? round3(agree / comparable) : null;
  const flipConsistency = flipTotal ? round3(flipConsistent / flipTotal) : null;
  const bias = biasSamples.length
    ? round3(biasSamples.reduce((s, v) => s + v, 0) / biasSamples.length) : null;
  const mae = biasSamples.length
    ? round3(biasSamples.reduce((s, v) => s + Math.abs(v), 0) / biasSamples.length) : null;
  const singleJudge = judgeIds.size <= 1;
  if (singleJudge)
    warnings.push(`独立评审共 ${judgeIds.size} 名:结论封顶方向证据,不许宣称校准完成`);
  if (agreementRate !== null && agreementRate < minAgreement)
    issues.push(`auto-vs-judge agreement ${agreementRate} < ${minAgreement}: 先修评价器再放大候选数`);
  if (flipConsistency !== null && flipConsistency < minFlipConsistency)
    issues.push(`flip consistency ${flipConsistency} < ${minFlipConsistency}: 选择在判位置不在判内容`);
  if (bias !== null && Math.abs(bias) > maxAbsBias)
    issues.push(`score bias ${bias} 超 ±${maxAbsBias}: 自动分系统性${bias > 0 ? '高估' : '低估'},校准常数须回写`);
  else if (bias !== null && Math.abs(bias) > 0.2)
    warnings.push(`score bias ${bias} 超 0.2 复评线(score-loop §10 同口径)`);

  const insufficient = groups.length < minGroups || comparable === 0;
  if (groups.length < minGroups)
    warnings.push(`groups ${groups.length} < ${minGroups}: 样本太小,只报方向不作校准结论`);
  if (comparable === 0) issues.push('无可比组(共识缺失或评审不独立):一致率无分母');
  const verdict = issues.length ? 'MISCALIBRATED'
    : insufficient || singleJudge ? 'INSUFFICIENT_EVIDENCE' : 'CALIBRATED';
  return {
    pass: verdict === 'CALIBRATED', verdict, issues, warnings, rows,
    agreementRate, comparableGroups: comparable, totalGroups: groups.length,
    flipConsistency, flipPairs: flipTotal,
    bias, mae, distinctJudges: judgeIds.size,
    claimCeiling: singleJudge || insufficient
      ? '封顶方向证据:不许宣称自动选优已校准'
      : '可宣称本批候选上自动选择与独立评审一致(仍非画面达标证明)',
  };
}

// ---------- 闭环聚合:六段同一套编号,缺段 PARTIAL ----------
// stages 各段传对应审计的输入;任一段缺席判 PARTIAL 并指出下一动作,
// 不许用已查段冒充全环。nextAction 按 09→14 顺序给第一个未过段。
export function diagnosisLoopAudit(stages = {}) {
  needObject(stages, 'stages');
  const results = {};
  const run = (key, fn, input) => {
    if (input === undefined) { results[key] = { status: 'MISSING' }; return; }
    const r = fn(input);
    results[key] = { status: r.pass ? 'PASS' : 'FAIL', ...r };
  };
  run('localization09', i => localizationCoverageAudit(i.findings, i.options), stages.localization);
  run('structure10', i => structureDiagnosisAudit(i), stages.structure);
  run('rootCause11', i => {
    const r = materialRootCauseAudit(i);
    return { ...r, pass: r.verdict === 'CONCLUSIVE' || r.verdict === 'GEOMETRY_FIRST' };
  }, stages.rootCause);
  run('repairPlan12', i => repairPlanAudit(i.plans, { diagnosis: i.diagnosis }), stages.repairPlan);
  run('protection13', i => protectionAudit(i), stages.protection);
  run('selection14', i => selectionCalibrationAudit(i.groups, i.options), stages.selection);

  const order = ['localization09', 'structure10', 'rootCause11',
    'repairPlan12', 'protection13', 'selection14'];
  const nextActions = {
    localization09: '先把评审意见补齐对象/区域/帧证据定位,未定位意见不进修复',
    structure10: '补多视角观测或区分结构缺失与遮挡,比例偏差回结构层',
    rootCause11: '跑下一鉴别探针定根因,未定论不许修',
    repairPlan12: '补单变量/验证/回滚点,或按排序换下一方案',
    protection13: '保护项退步则回滚;证据缺项则补同条件前后分数再判',
    selection14: '修评价器或补独立评审样本,校准前不放大候选数',
  };
  const firstBad = order.find(k => results[k].status !== 'PASS');
  const verdict = !firstBad ? 'LOOP_CLOSED'
    : order.some(k => results[k].status === 'FAIL') ? 'LOOP_OPEN_FAIL' : 'PARTIAL';
  return {
    pass: verdict === 'LOOP_CLOSED', verdict, stages: results,
    nextAction: firstBad ? nextActions[firstBad] : '六段全过:仍须独立评审判优与真 GPU 复核,本环不证明惊艳',
  };
}
