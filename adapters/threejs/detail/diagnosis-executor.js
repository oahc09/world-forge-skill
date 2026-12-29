// detail/diagnosis-executor @approx PARTIAL
// 09-14 视觉诊断与自主修复的可执行闭环:在 visual-diagnosis-loop
// 纯核(只判证据账是否自洽)之上补执行层——意见映射到参数路径、
// 多视角统计判别结构问题、五类根因探针判别、单变量参数/结构
// 修改、多方案逐案试修、保护指标守恒检查与自动回退、选优校准
// 账,以及把它们串起来的闭环驱动器 runDiagnosisLoop。规格
// spec/visual-diagnosis-loop-mechanisms.md §10。
// 纯核 + 注入式渲染/评价接口:render/evaluate 由调用方注入,本件
// 不依赖真实浏览器、不碰 THREE、不判画面好不好。机械指标只作
// 客观诊断,绝不冒充独立视觉评分;缺独立评审时结论封顶方向证据。
// 阈值均为 estimated 起始带,未经独立评审样本标定;真 GPU 未验。
// 非法输入 fail-closed:容器形状错抛 TypeError,越界/越步长抛
// RangeError,语义缺项机械降级并记录,绝不静默放行。场景形状:
// { objects: { [objectId]: { id, params: {...}, position: {x,y,z},
// region } }, globals: {...}, parameterRegistry: [...] }。
// 参数路径形如 "cup.roughness" / "vase.position.y" /
// "scene.exposureEV"(scene/globals 前缀指全局参数)。
import {
  findingLocalization, generateRepairPlans, ROOT_CAUSE_SIGNATURES,
} from './visual-diagnosis-loop.js';

const isStr = v => typeof v === 'string' && v.trim().length > 0;
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const round3 = v => Math.round(v * 1000) / 1000;
const EPS = 1e-9;
const clone = v => (typeof structuredClone === 'function'
  ? structuredClone(v) : JSON.parse(JSON.stringify(v)));

function needArray(v, name) {
  if (!Array.isArray(v)) throw new TypeError(`diagnosis-executor: ${name} must be an array`);
  return v;
}
function needObject(v, name) {
  if (!v || typeof v !== 'object' || Array.isArray(v))
    throw new TypeError(`diagnosis-executor: ${name} must be an object`);
  return v;
}

// ---------- 09 参数注册表与意见映射 ----------
// 注册表是「能改什么」的唯一事实源:每条登记对象.参数路径、可调
// 范围、步长,可选名义值 nominalValue(已知好值,修复剂量朝它走)、
// 根因归属 rootCause、维度 dimension。没登记的参数不许改——执行器
// 按路径改参数时查不到登记直接抛错,防手滑改到未声明的量。
export const EXECUTOR_ROOT_CAUSES = Object.freeze(
  ['material', 'lighting', 'exposure', 'post', 'geometry']);
const GLOBAL_PREFIXES = new Set(['scene', 'globals']);

export function createParameterRegistry(entries) {
  needArray(entries, 'parameterRegistry entries');
  const byPath = new Map();
  const normalized = entries.map((e, i) => {
    needObject(e, `parameterRegistry[${i}]`);
    if (!isStr(e.path) || !e.path.includes('.'))
      throw new TypeError(`diagnosis-executor: registry[${i}].path must be "object.parameter"`);
    if (byPath.has(e.path))
      throw new TypeError(`diagnosis-executor: duplicate parameter path ${e.path}`);
    if (!isNum(e.min) || !isNum(e.max) || e.min >= e.max)
      throw new TypeError(`diagnosis-executor: ${e.path} needs finite min < max`);
    if (!isNum(e.step) || e.step <= 0 || e.step > e.max - e.min)
      throw new TypeError(`diagnosis-executor: ${e.path} step must be in (0, max-min]`);
    const nominal = e.nominalValue ?? e.targetValue;
    if (nominal !== undefined && (!isNum(nominal) || nominal < e.min || nominal > e.max))
      throw new TypeError(`diagnosis-executor: ${e.path} nominalValue outside [min,max]`);
    if (e.rootCause !== undefined && !EXECUTOR_ROOT_CAUSES.includes(e.rootCause))
      throw new TypeError(`diagnosis-executor: ${e.path} rootCause must be one of ${EXECUTOR_ROOT_CAUSES.join('/')}`);
    const objectId = e.objectId ?? e.path.split('.')[0];
    const entry = Object.freeze({
      ...e, objectId,
      parameter: e.parameter ?? e.path.slice(e.path.indexOf('.') + 1),
      nominalValue: nominal,
      global: e.global === true || GLOBAL_PREFIXES.has(objectId),
    });
    byPath.set(e.path, entry);
    return entry;
  });
  return { entries: normalized, byPath };
}

function asRegistry(registry) {
  if (registry && registry.byPath instanceof Map && Array.isArray(registry.entries))
    return registry;
  return createParameterRegistry(registry ?? []);
}

const DIMENSION_TO_CAUSE = Object.freeze({
  material: 'material', lighting: 'lighting', exposure: 'exposure',
  post: 'post', structure: 'geometry', proportion: 'geometry',
  silhouette: 'geometry', identity: 'geometry',
});

// 意见→对象 ID/画面区域/参数路径映射表。定位部分复用纯核
// findingLocalization(对象/区域/维度/严重度/帧/视角/claim);
// 参数部分:显式 paramPath 优先,其次 parameter 名,其次同对象
// 同维度唯一登记项。无映射、映射歧义、对象对不上,一律机械
// 降级不可执行并写明缺什么,不许猜着修。声明了结构操作
// structuralOp 的意见可走结构映射(增删件/移动件)。
export function mapOpinionToParameter(opinion, { registry, scene } = {}) {
  needObject(opinion, 'opinion');
  const reg = asRegistry(registry ?? scene?.parameterRegistry);
  const sceneObject = scene?.objects?.[opinion.objectId];
  const region = opinion.region ?? sceneObject?.region;
  const knownObjectIds = [...new Set([
    ...reg.entries.map(e => e.objectId),
    ...Object.keys(scene?.objects ?? {}),
  ])];
  const loc = findingLocalization({ ...opinion, region },
    { knownObjectIds: knownObjectIds.length ? knownObjectIds : undefined });
  const missing = [...loc.missing];
  let entry = null;
  const explicitPath = opinion.paramPath ?? opinion.parameterPath;
  if (isStr(explicitPath)) {
    entry = reg.byPath.get(explicitPath) ?? null;
    if (!entry) missing.push(`parameterPath:${explicitPath} not in registry`);
    else if (!entry.global && entry.objectId !== opinion.objectId) {
      missing.push(`parameterPath:${explicitPath} belongs to ${entry.objectId}, not ${opinion.objectId}`);
      entry = null;
    }
  } else if (isStr(opinion.parameter)) {
    entry = reg.byPath.get(`${opinion.objectId}.${opinion.parameter}`)
      ?? reg.entries.find(e => e.objectId === opinion.objectId
        && e.parameter === opinion.parameter) ?? null;
    if (!entry) missing.push(`parameter:${opinion.parameter} not registered for ${opinion.objectId}`);
  } else if (opinion.structuralOp) {
    // 结构映射在下面单独判,这里不找参数。
  } else {
    const cause = DIMENSION_TO_CAUSE[opinion.dimension];
    const candidates = reg.entries.filter(e => e.objectId === opinion.objectId
      && (e.dimension === opinion.dimension
        || (cause && e.rootCause === cause)));
    if (candidates.length === 1) entry = candidates[0];
    else if (candidates.length > 1)
      missing.push(`parameter ambiguous for ${opinion.objectId}/${opinion.dimension}: `
        + `${candidates.map(c => c.path).join(',')} 须指明 paramPath`);
    else missing.push(`no registered parameter for ${opinion.objectId}/${opinion.dimension}`);
  }
  const structural = !entry && opinion.structuralOp
    ? validateStructuralOp(opinion.structuralOp) : null;
  if (structural?.issues.length) missing.push(...structural.issues);
  const kind = entry ? 'parameter' : structural && !structural.issues.length
    ? 'structural' : null;
  return {
    opinionId: opinion.id ?? null, objectId: opinion.objectId ?? null,
    region: region ?? null, dimension: opinion.dimension ?? null,
    kind, paramPath: entry?.path ?? null,
    parameter: entry ? {
      path: entry.path, objectId: entry.objectId, parameter: entry.parameter,
      min: entry.min, max: entry.max, step: entry.step,
      nominalValue: entry.nominalValue ?? null,
      rootCause: entry.rootCause ?? null,
    } : null,
    structuralOp: kind === 'structural' ? clone(opinion.structuralOp) : null,
    executable: missing.length === 0 && kind !== null,
    missing,
  };
}

export function mapOpinionsToParameters(opinions, options = {}) {
  needArray(opinions, 'opinions');
  const rows = opinions.map(o => mapOpinionToParameter(o, options));
  return {
    rows,
    executable: rows.filter(r => r.executable).map(r => r.opinionId),
    downgraded: rows.filter(r => !r.executable)
      .map(r => ({ opinionId: r.opinionId, missing: r.missing })),
  };
}

// ---------- 10 多视角诊断输入与结构判别 ----------
// 输入是每视角的统计摘要,不是像素:深度(覆盖率/均值/采样数)、
// 法线(离散度)、轮廓(可见比例/长宽比/质心/支撑间隙 contactGap)。
// 判别器区分结构缺失/比例错误/遮挡/位置错误(悬浮);没观测
// (无视角或采样为零)判 UNOBSERVED,绝不判不存在——没看过和
// 看过但没有是两回事,修法也完全不同。
export function summarizeDiagnosticViews(diagnosticViews) {
  needArray(diagnosticViews, 'diagnosticViews');
  const byObject = new Map();
  for (const v of diagnosticViews) {
    if (!isStr(v?.objectId) || !isStr(v?.viewId)) continue;
    if (!byObject.has(v.objectId)) byObject.set(v.objectId, []);
    byObject.get(v.objectId).push(v);
  }
  const summaries = {};
  for (const [objectId, views] of byObject) {
    const observed = views.filter(v =>
      (isNum(v.depth?.sampleCount) ? v.depth.sampleCount > 0 : true)
      && (v.silhouette !== undefined || v.depth !== undefined));
    const visibleFraction = v => isNum(v.silhouette?.visibleFraction)
      ? v.silhouette.visibleFraction
      : isNum(v.silhouette?.areaFraction) ? v.silhouette.areaFraction : null;
    const fractions = observed.map(visibleFraction).filter(isNum);
    const mean = xs => xs.length ? round3(xs.reduce((s, x) => s + x, 0) / xs.length) : null;
    summaries[objectId] = {
      objectId, viewCount: views.length, observedViewCount: observed.length,
      visibleViewCount: fractions.filter(f => f >= 0.5).length,
      meanVisibleFraction: mean(fractions),
      maxVisibleFraction: fractions.length ? round3(Math.max(...fractions)) : null,
      depthCoverage: mean(observed.map(v => v.depth?.coverage).filter(isNum)),
      meanDepth: mean(observed.map(v => v.depth?.meanDepth).filter(isNum)),
      normalDispersion: mean(observed.map(v => v.normal?.dispersion).filter(isNum)),
      contactGap: observed.map(v => v.silhouette?.contactGap).filter(isNum).length
        ? round3(Math.max(...observed.map(v => v.silhouette?.contactGap).filter(isNum))) : null,
      aspectRatios: observed.map(v => v.silhouette?.aspectRatio).filter(isNum),
      occluders: [...new Set(observed.filter(v => isStr(v.occluderId)
        && (visibleFraction(v) ?? 1) < 0.5).map(v => v.occluderId))],
      views: observed.map(v => ({
        viewId: v.viewId, visibleFraction: visibleFraction(v),
        occluderId: v.occluderId ?? null,
        contactGap: isNum(v.silhouette?.contactGap) ? v.silhouette.contactGap : null,
        aspectRatio: isNum(v.silhouette?.aspectRatio) ? v.silhouette.aspectRatio : null,
        centroid: v.silhouette?.centroid ?? null,
      })),
    };
  }
  return summaries;
}

export function discriminateStructure({ expectations, diagnosticViews,
  invisibleThreshold = 0.05 } = {}) {
  needArray(expectations, 'expectations');
  const summaries = summarizeDiagnosticViews(diagnosticViews ?? []);
  const rows = expectations.map(exp => {
    needObject(exp, 'expectation');
    const s = summaries[exp.objectId];
    const issues = [];
    let verdict = 'OK';
    if (!s || s.observedViewCount === 0) {
      // 没观测不判不存在,也不判存在。
      return { objectId: exp.objectId ?? null, verdict: 'UNOBSERVED',
        summary: s ?? null,
        issues: [`${exp.objectId}: 无任何视角观测,不得判缺失也不得判存在`] };
    }
    const invisible = s.views.filter(v =>
      v.visibleFraction !== null && v.visibleFraction < invisibleThreshold);
    const invisibleUnoccluded = invisible.filter(v => !v.occluderId);
    const minVisibleViews = exp.minVisibleViews ?? (exp.critical ? 2 : 1);
    if (s.visibleViewCount === 0 && invisible.length === s.views.length) {
      if (invisibleUnoccluded.length >= 2
        || (invisibleUnoccluded.length >= 1 && s.observedViewCount >= 2
          && invisible.length === s.observedViewCount
          && invisibleUnoccluded.length === invisible.length)) {
        verdict = 'MISSING';
        issues.push(`${exp.objectId}: ${s.observedViewCount} 个视角均无轮廓且无遮挡者,判结构缺失`);
      } else if (invisibleUnoccluded.length === 0 && s.occluders.length) {
        verdict = 'OCCLUDED';
        issues.push(`${exp.objectId}: 各视角均被 ${s.occluders.join(',')} 遮挡,判遮挡不判缺失`);
      } else {
        verdict = 'MISSING_OR_OCCLUDED';
        issues.push(`${exp.objectId}: 单视角不可见分不清缺失与遮挡,补视角再判`);
      }
    } else if (s.visibleViewCount < minVisibleViews) {
      verdict = s.occluders.length ? 'OCCLUDED' : 'INSUFFICIENT_VIEWS';
      issues.push(`${exp.objectId}: 可见视角 ${s.visibleViewCount} < 要求 ${minVisibleViews}`
        + (s.occluders.length ? `,遮挡者 ${s.occluders.join(',')}` : ''));
    }
    // 位置错误:支撑间隙(悬浮)或质心偏移超容差。容差由期望
    // 声明,maxContactGap 默认 0.02(estimated,场景单位)。
    const maxGap = exp.maxContactGap ?? 0.02;
    if (verdict === 'OK' && s.contactGap !== null && s.contactGap > maxGap + EPS) {
      verdict = 'POSITION_OFF';
      issues.push(`${exp.objectId}: 支撑间隙 ${s.contactGap} > 容差 ${maxGap},悬浮/位置错误`);
    }
    if (verdict === 'OK' && exp.expectedCentroid && isNum(exp.centroidTolerance)) {
      const offsets = s.views.map(v => v.centroid).filter(c =>
        c && isNum(c.x) && isNum(c.y))
        .map(c => Math.hypot(c.x - exp.expectedCentroid.x, c.y - exp.expectedCentroid.y));
      if (offsets.length && Math.max(...offsets) > exp.centroidTolerance + EPS) {
        verdict = 'POSITION_OFF';
        issues.push(`${exp.objectId}: 轮廓质心偏移 ${round3(Math.max(...offsets))} > 容差 ${exp.centroidTolerance}`);
      }
    }
    // 比例错误:轮廓长宽比对目标比例,相对偏差超容差(默认 10%)。
    let proportionDeviation = null;
    const observedRatio = isNum(exp.observedRatio) ? exp.observedRatio
      : s.aspectRatios.length
        ? s.aspectRatios.reduce((a, b) => a + b, 0) / s.aspectRatios.length : null;
    if (isNum(exp.targetRatio) && exp.targetRatio > 0 && isNum(observedRatio)) {
      const tol = exp.ratioTolerance ?? 0.1;
      proportionDeviation = round3(Math.abs(observedRatio - exp.targetRatio) / exp.targetRatio);
      if (proportionDeviation > tol + EPS) {
        if (verdict === 'OK') verdict = 'PROPORTION_OFF';
        issues.push(`${exp.objectId}: 比例偏差 ${proportionDeviation} > 容差 ${tol}`
          + `(observed ${round3(observedRatio)} vs target ${exp.targetRatio})`);
      }
    }
    return { objectId: exp.objectId, verdict, summary: s,
      proportionDeviation, occluders: s.occluders, issues };
  });
  return { pass: rows.every(r => r.verdict === 'OK'), rows, summaries };
}

// 结构判别结果可直接喂根因探针:结构异常时灰模/轮廓/深度探针
// 记 abnormal,结构正常且观测过记 normal。没观测不产生探针——
// 没看过不能当证据用。
export function probesFromStructureRow(row) {
  if (!row || row.verdict === 'UNOBSERVED') return {};
  if (['MISSING', 'MISSING_OR_OCCLUDED', 'PROPORTION_OFF', 'POSITION_OFF', 'OCCLUDED']
    .includes(row.verdict))
    return { grayModel: 'abnormal', silhouette: 'abnormal', depth: 'abnormal' };
  if (row.verdict === 'OK')
    return { grayModel: 'normal', silhouette: 'normal', depth: 'normal' };
  return {};
}

// ---------- 11 五类根因判别执行 ----------
// 材质/灯光/曝光/后处理四类签名复用纯核 ROOT_CAUSE_SIGNATURES,
// 新增几何类(灰模/轮廓/深度异常、基础色正常、单件范围、支撑
// 间隙)。探针预测表打分:匹配减矛盾。定论门与纯核同口径——
// 鉴别观测至少 2 项、头名匹配至少 2 项、头名零矛盾、与次名
// 分差至少 2;证据不足判 INDETERMINATE 并给下一探针(未观测且
// 头两名预测不同的探针)。bypass 时不判别、按意见维度猜根因,
// 结果明确标记 BYPASSED,供负对照记录错修。
const GEOMETRY_SIGNATURE = Object.freeze({
  symptoms: '结构缺失/比例错/悬浮/遮挡,灰模与轮廓深度帧就异常',
  predictions: {
    grayModel: 'abnormal', silhouette: 'abnormal', depth: 'abnormal',
    baseColor: 'normal', scope: 'singleObject', contact: 'gap',
  },
});
const EXECUTOR_SIGNATURES = Object.freeze({
  material: { predictions: { ...ROOT_CAUSE_SIGNATURES.material.predictions,
    silhouette: 'normal', depth: 'normal' } },
  lighting: { predictions: { ...ROOT_CAUSE_SIGNATURES.lighting.predictions,
    silhouette: 'normal', depth: 'normal' } },
  exposure: { predictions: { ...ROOT_CAUSE_SIGNATURES.exposure.predictions,
    silhouette: 'normal', depth: 'normal' } },
  post: { predictions: { ...ROOT_CAUSE_SIGNATURES.post.predictions,
    depth: 'normal' } },
  geometry: GEOMETRY_SIGNATURE,
});
const PROBE_VOCAB = Object.freeze({
  baseColor: ['abnormal', 'normal'], directOnly: ['abnormal', 'normal'],
  specularOnly: ['abnormal', 'normal'], grayModel: ['abnormal', 'normal'],
  depth: ['abnormal', 'normal'], silhouette: ['abnormal', 'normal'],
  noBloom: ['symptomGone', 'symptomStays'],
  postBypass: ['symptomGone', 'symptomStays'],
  lightMove: ['movesWithLight', 'staysOnSurface'],
  exposureSweep: ['scalesWithExposure', 'relativeContrastStays'],
  scope: ['singleObject', 'wholeFrame', 'brightAreasOnly'],
  contact: ['gap', 'grounded'],
});

export function discriminateRootCause({ objectId, observations = {},
  structureRow, dimension, bypass = false } = {}) {
  needObject(observations, 'observations');
  if (bypass) {
    const assumed = DIMENSION_TO_CAUSE[dimension] ?? null;
    return { verdict: assumed ? 'BYPASSED' : 'INDETERMINATE',
      rootCause: assumed, assumed: true, bypassed: true,
      objectId: objectId ?? null, scores: null, nextProbe: null,
      issues: [assumed
        ? `根因判别被 bypass:按意见维度 ${dimension} 猜根因 ${assumed},未经探针验证`
        : `根因判别被 bypass 且维度 ${dimension} 猜不出根因,不许修`] };
  }
  const issues = [];
  if (!isStr(objectId)) issues.push('missing objectId: 根因必须挂在定位对象上');
  const observed = { ...probesFromStructureRow(structureRow) };
  for (const [probe, value] of Object.entries(observations)) {
    if (!(probe in PROBE_VOCAB)) { issues.push(`unknown probe ${probe}`); continue; }
    if (!PROBE_VOCAB[probe].includes(value)) {
      issues.push(`probe ${probe}: value must be one of ${PROBE_VOCAB[probe].join('/')}`);
      continue;
    }
    observed[probe] = value; // 显式观测覆盖结构推导探针
  }
  const scores = {};
  for (const cause of EXECUTOR_ROOT_CAUSES) {
    let match = 0, mismatch = 0;
    for (const [probe, predicted] of Object.entries(EXECUTOR_SIGNATURES[cause].predictions)) {
      if (!(probe in observed)) continue;
      if (cause === 'exposure' && probe === 'scope'
        && observed[probe] === 'brightAreasOnly') { match += 0.5; continue; }
      if (observed[probe] === predicted) match++; else mismatch++;
    }
    scores[cause] = { match, mismatch, net: round3(match - mismatch) };
  }
  const ranked = [...EXECUTOR_ROOT_CAUSES].sort((a, b) =>
    scores[b].net - scores[a].net || scores[a].mismatch - scores[b].mismatch
    || a.localeCompare(b));
  const [top, second] = ranked;
  const nextProbe = Object.keys(PROBE_VOCAB).find(p => !(p in observed)
    && EXECUTOR_SIGNATURES[top].predictions[p]
    && EXECUTOR_SIGNATURES[second].predictions[p]
    && EXECUTOR_SIGNATURES[top].predictions[p]
      !== EXECUTOR_SIGNATURES[second].predictions[p])
    ?? Object.keys(PROBE_VOCAB).find(p => !(p in observed)
      && EXECUTOR_SIGNATURES[top].predictions[p]) ?? null;
  const margin = scores[top].net - scores[second].net;
  const conclusive = issues.length === 0
    && Object.keys(observed).length >= 2
    && scores[top].match >= 2 && scores[top].mismatch === 0 && margin >= 2;
  if (!conclusive) {
    const why = Object.keys(observed).length < 2
      ? `鉴别观测 ${Object.keys(observed).length} <2: 症状本身不定论`
      : scores[top].mismatch > 0
        ? `头名 ${top} 有 ${scores[top].mismatch} 项预测被观测推翻`
        : `头名 ${top} 与次名 ${second} 分差 ${round3(margin)} <2: 证据分不开`;
    return { verdict: 'INDETERMINATE', rootCause: null,
      objectId: objectId ?? null, scores, ranked, observed, nextProbe,
      issues: [...issues, why + (nextProbe ? `; 下一探针 ${nextProbe}` : '')] };
  }
  return { verdict: 'CONCLUSIVE', rootCause: top, objectId, scores, ranked,
    observed, margin: round3(margin), nextProbe: null, issues };
}

// ---------- 12 修复执行器 ----------
// 通用参数修改:按注册路径改一个参数(单变量),校验范围与步长,
// 返回新场景(输入不被改动)与 diff 全账。结构修改:增删件/移动
// 件的声明式操作,同样返回新场景与 diff。多方案生成:按根因筛
// 注册参数,朝名义值/建议值走全剂量与半剂量等多个单变量方案,
// 每案带预期/风险/回滚点/验证口径;根因未定只许探针案。
function sceneObject(scene, objectId) {
  if (Array.isArray(scene?.objects))
    return scene.objects.find(o => o?.id === objectId);
  return scene?.objects?.[objectId];
}

function paramContainer(scene, path) {
  const parts = path.split('.');
  const [head, ...rest] = parts;
  if (GLOBAL_PREFIXES.has(head)) {
    scene.globals ??= {};
    return { container: scene.globals, keys: rest };
  }
  const obj = sceneObject(scene, head);
  if (!obj) throw new TypeError(`diagnosis-executor: object ${head} not in scene`);
  if (rest[0] === 'position' || rest[0] === 'params')
    return { container: obj, keys: rest };
  obj.params ??= {};
  return { container: obj.params, keys: rest };
}

export function getParameterValue(scene, path) {
  needObject(scene, 'scene');
  if (!isStr(path)) throw new TypeError('diagnosis-executor: path must be a string');
  const { container, keys } = paramContainer(clone(scene), path);
  let cur = container;
  for (const k of keys) {
    if (!cur || typeof cur !== 'object' || !(k in cur)) return undefined;
    cur = cur[k];
  }
  return cur;
}

function setParameterValue(scene, path, value) {
  const { container, keys } = paramContainer(scene, path);
  let cur = container;
  for (const k of keys.slice(0, -1)) { cur[k] ??= {}; cur = cur[k]; }
  cur[keys[keys.length - 1]] = value;
}

export function applyParameterChange(scene, registry, change) {
  needObject(scene, 'scene');
  needObject(change, 'change');
  const reg = asRegistry(registry ?? scene.parameterRegistry);
  const entry = reg.byPath.get(change.path);
  if (!entry)
    throw new TypeError(`diagnosis-executor: parameter ${change.path} not in registry,不许改未登记参数`);
  const before = getParameterValue(scene, change.path);
  if (!isNum(before))
    throw new TypeError(`diagnosis-executor: parameter ${change.path} has no numeric current value`);
  let after;
  if (isNum(change.value)) after = change.value;
  else if (isNum(change.deltaSteps)) after = before + change.deltaSteps * entry.step;
  else if (isNum(change.delta)) after = before + change.delta;
  else throw new TypeError('diagnosis-executor: change needs value, delta or deltaSteps');
  after = round3(after);
  if (after < entry.min - EPS || after > entry.max + EPS)
    throw new RangeError(`diagnosis-executor: ${change.path} ${after} outside [${entry.min},${entry.max}]`);
  const stepsFromMin = (after - entry.min) / entry.step;
  if (Math.abs(stepsFromMin - Math.round(stepsFromMin)) > 1e-6)
    throw new RangeError(`diagnosis-executor: ${change.path} ${after} off step ${entry.step} grid`);
  if (Math.abs(after - before) < EPS)
    throw new TypeError(`diagnosis-executor: ${change.path} change is a no-op (${before})`);
  const next = clone(scene);
  setParameterValue(next, change.path, after);
  return { scene: next, diff: {
    kind: 'parameter', path: change.path, objectId: entry.objectId,
    parameter: entry.parameter, before, after,
    delta: round3(after - before), steps: round3((after - before) / entry.step),
  } };
}

const STRUCTURAL_OP_TYPES = Object.freeze(['addObject', 'removeObject', 'moveObject']);
export function validateStructuralOp(op) {
  const issues = [];
  if (!op || typeof op !== 'object') return { issues: ['structuralOp must be an object'] };
  if (!STRUCTURAL_OP_TYPES.includes(op.type))
    issues.push(`structuralOp.type must be one of ${STRUCTURAL_OP_TYPES.join('/')}`);
  if (op.type === 'addObject' && !isStr(op.object?.id))
    issues.push('addObject needs object with id');
  if ((op.type === 'removeObject' || op.type === 'moveObject') && !isStr(op.objectId))
    issues.push(`${op.type} needs objectId`);
  if (op.type === 'moveObject') {
    const vec = op.to ?? op.delta;
    if (!vec || !['x', 'y', 'z'].some(k => isNum(vec[k])))
      issues.push('moveObject needs to/delta with numeric x/y/z');
  }
  return { issues };
}

export function applyStructuralOperation(scene, op) {
  needObject(scene, 'scene');
  const { issues } = validateStructuralOp(op);
  if (issues.length) throw new TypeError(`diagnosis-executor: ${issues.join('; ')}`);
  const next = clone(scene);
  if (Array.isArray(next.objects))
    next.objects = Object.fromEntries(next.objects.map(o => [o.id, o]));
  next.objects ??= {};
  let diff;
  if (op.type === 'addObject') {
    if (next.objects[op.object.id])
      throw new TypeError(`diagnosis-executor: addObject ${op.object.id} already exists`);
    next.objects[op.object.id] = clone(op.object);
    diff = { kind: 'structural', operation: 'addObject',
      objectId: op.object.id, before: null, after: clone(op.object) };
  } else if (op.type === 'removeObject') {
    if (!next.objects[op.objectId])
      throw new TypeError(`diagnosis-executor: removeObject ${op.objectId} not in scene`);
    diff = { kind: 'structural', operation: 'removeObject',
      objectId: op.objectId, before: clone(next.objects[op.objectId]), after: null };
    delete next.objects[op.objectId];
  } else {
    const obj = next.objects[op.objectId];
    if (!obj) throw new TypeError(`diagnosis-executor: moveObject ${op.objectId} not in scene`);
    const before = clone(obj.position ?? { x: 0, y: 0, z: 0 });
    const after = { ...before };
    for (const k of ['x', 'y', 'z']) {
      if (isNum(op.to?.[k])) after[k] = round3(op.to[k]);
      else if (isNum(op.delta?.[k])) after[k] = round3((before[k] ?? 0) + op.delta[k]);
    }
    if (['x', 'y', 'z'].every(k => Math.abs((after[k] ?? 0) - (before[k] ?? 0)) < EPS))
      throw new TypeError(`diagnosis-executor: moveObject ${op.objectId} is a no-op`);
    obj.position = after;
    diff = { kind: 'structural', operation: 'moveObject',
      objectId: op.objectId, before, after };
  }
  return { scene: next, diff };
}

export function applyPlan(scene, registry, plan) {
  needObject(plan, 'plan');
  if (Array.isArray(plan.variables) && plan.variables.length !== 1)
    throw new TypeError(`diagnosis-executor: plan ${plan.id} variables ${plan.variables.length} !=1,单变量纪律`);
  if (plan.kind === 'parameter')
    return applyParameterChange(scene, registry,
      { path: plan.paramPath, value: plan.value });
  if (plan.kind === 'structural')
    return applyStructuralOperation(scene, plan.operation);
  throw new TypeError(`diagnosis-executor: plan kind ${plan.kind} is not executable as a repair`);
}

function snapToStep(entry, value) {
  const snapped = entry.min
    + Math.round((value - entry.min) / entry.step) * entry.step;
  return round3(Math.min(entry.max, Math.max(entry.min, snapped)));
}

export function generateExecutablePlans({ opinion, mapping, diagnosis,
  registry, scene, rollbackRef, structureRow } = {}) {
  needObject(opinion, 'opinion');
  needObject(diagnosis, 'diagnosis');
  if (!isStr(rollbackRef))
    throw new TypeError('diagnosis-executor: rollbackRef required before generating plans');
  const reg = asRegistry(registry ?? scene?.parameterRegistry);
  const verification = { viewId: opinion.viewId, frameRef: opinion.frameRef,
    metric: 'targetScore', threshold: 'target improves and protection within tolerance' };
  if (diagnosis.verdict === 'INDETERMINATE' || !diagnosis.rootCause) {
    return [{ id: `${opinion.id}-probe`, kind: 'probe', opinionId: opinion.id,
      objectId: opinion.objectId, rootCause: null,
      variable: `probe:${diagnosis.nextProbe ?? 'unspecified'}`,
      variables: [`probe:${diagnosis.nextProbe ?? 'unspecified'}`],
      expectedGain: 0, risk: 0, score: 0, rollbackRef, verification,
      rationale: '根因未定论:只许跑鉴别探针,不许修' }];
  }
  const cause = diagnosis.rootCause;
  // 复用纯核模板先验(增益/风险 estimated),按变量名对到注册参数。
  let priors = {};
  try {
    const templates = generateRepairPlans({
      finding: { ...opinion, region: mapping?.region ?? opinion.region },
      diagnosis: cause === 'geometry'
        ? { verdict: 'GEOMETRY_FIRST', objectId: opinion.objectId }
        : { verdict: 'CONCLUSIVE', rootCause: cause, objectId: opinion.objectId },
      rollbackRef,
    });
    priors = Object.fromEntries(templates.map(t => [t.variable, t]));
  } catch { priors = {}; }

  const plans = [];
  const pushPlan = plan => {
    plan.score = round3(plan.expectedGain * (1 - plan.risk));
    plans.push(plan);
  };
  // 结构声明案:缺失补件、遮挡移件、意见自带结构操作。
  if (cause === 'geometry') {
    if (structureRow?.verdict === 'MISSING' && opinion.replacementObject?.id) {
      pushPlan({ id: `${opinion.id}-add-missing`, kind: 'structural',
        opinionId: opinion.id, objectId: opinion.objectId, rootCause: cause,
        operation: { type: 'addObject', object: clone(opinion.replacementObject) },
        variable: `addObject:${opinion.replacementObject.id}`,
        variables: [`addObject:${opinion.replacementObject.id}`],
        expectedGain: 0.45, risk: 0.4, rollbackRef, verification,
        rationale: '结构判别为缺失且声明了替代件:补件' });
    }
    if (structureRow?.verdict === 'OCCLUDED' && structureRow.occluders?.length
      && (opinion.occluderMoveTo || opinion.occluderDelta)) {
      const occluderId = structureRow.occluders[0];
      pushPlan({ id: `${opinion.id}-move-occluder`, kind: 'structural',
        opinionId: opinion.id, objectId: opinion.objectId, rootCause: cause,
        operation: { type: 'moveObject', objectId: occluderId,
          to: opinion.occluderMoveTo, delta: opinion.occluderDelta },
        variable: `moveObject:${occluderId}`,
        variables: [`moveObject:${occluderId}`],
        expectedGain: 0.4, risk: 0.45, rollbackRef, verification,
        rationale: `结构判别为遮挡:移开遮挡者 ${occluderId}` });
    }
    if (mapping?.kind === 'structural' && mapping.structuralOp) {
      pushPlan({ id: `${opinion.id}-declared-structural`, kind: 'structural',
        opinionId: opinion.id, objectId: opinion.objectId, rootCause: cause,
        operation: clone(mapping.structuralOp),
        variable: `${mapping.structuralOp.type}:${mapping.structuralOp.objectId ?? mapping.structuralOp.object?.id}`,
        variables: [`${mapping.structuralOp.type}:${mapping.structuralOp.objectId ?? mapping.structuralOp.object?.id}`],
        expectedGain: 0.4, risk: 0.35, rollbackRef, verification,
        rationale: '意见声明的结构操作' });
    }
  }
  // 参数案:同根因登记参数,朝建议值/名义值/声明方向走剂量。
  const candidates = reg.entries.filter(e => e.rootCause === cause
    && (e.objectId === opinion.objectId || e.global
      || ['lighting', 'exposure', 'post'].includes(cause)));
  const ordered = [...candidates].sort((a, b) =>
    (b.path === mapping?.paramPath) - (a.path === mapping?.paramPath)
    || a.path.localeCompare(b.path));
  for (const entry of ordered) {
    const current = getParameterValue(scene, entry.path);
    if (!isNum(current)) continue;
    const isMapped = entry.path === mapping?.paramPath;
    let target = isMapped && isNum(opinion.suggestedValue)
      ? opinion.suggestedValue : entry.nominalValue;
    if (!isNum(target) && (opinion.direction === 'increase'
      || opinion.direction === 'decrease')) {
      const dose = (opinion.doseSteps ?? 4) * entry.step;
      target = current + (opinion.direction === 'increase' ? dose : -dose);
    }
    if (!isNum(target)) continue; // 不知道朝哪改就不生成,防乱试
    target = snapToStep(entry, target);
    if (Math.abs(target - current) < EPS) continue; // 已在名义值
    const doseFraction = Math.abs(target - current) / (entry.max - entry.min);
    const prior = priors[entry.parameter];
    const baseGain = prior?.expectedGain ?? round3(0.2 + 0.5 * doseFraction);
    const variants = [{ suffix: 'full', value: target, gainScale: 1,
      risk: prior?.risk ?? round3(0.2 + 0.4 * doseFraction) }];
    if (isMapped) {
      const half = snapToStep(entry, current + (target - current) / 2);
      if (Math.abs(half - current) >= EPS && Math.abs(half - target) >= EPS)
        variants.push({ suffix: 'half', value: half, gainScale: 0.6,
          risk: round3((prior?.risk ?? 0.3) * 0.6) });
    }
    for (const v of variants) {
      const expectedGain = round3(baseGain * v.gainScale
        + (isMapped ? 0.05 : 0));
      if (entry.parameter.startsWith('position.')) {
        const axis = entry.parameter.split('.')[1];
        pushPlan({ id: `${opinion.id}-${entry.path}-${v.suffix}`,
          kind: 'structural', opinionId: opinion.id,
          objectId: opinion.objectId, rootCause: cause,
          operation: { type: 'moveObject', objectId: entry.objectId,
            to: { [axis]: v.value } },
          variable: entry.path, variables: [entry.path],
          paramPath: entry.path, value: v.value,
          expectedGain, risk: v.risk, rollbackRef, verification,
          rationale: `位置参数 ${entry.path} 由 ${current} 移到 ${v.value}(名义/建议值方向)` });
      } else {
        pushPlan({ id: `${opinion.id}-${entry.path}-${v.suffix}`,
          kind: 'parameter', opinionId: opinion.id,
          objectId: opinion.objectId, rootCause: cause,
          paramPath: entry.path, value: v.value,
          variable: entry.path, variables: [entry.path],
          expectedGain, risk: v.risk, rollbackRef, verification,
          rationale: `${entry.path} 由 ${current} 改到 ${v.value}`
            + (v.suffix === 'half' ? '(半剂量,先小步验证)' : '(全剂量到名义/建议值)') });
      }
    }
  }
  return plans.sort((a, b) => b.score - a.score || a.risk - b.risk
    || a.id.localeCompare(b.id));
}

// ---------- 13 局部保护守恒检查 ----------
// 修改前后逐项查焦点/构图/色彩/主体身份/已通过结构:任一退步
// 超容差判 ROLLBACK,目标涨多少不补偿。缺指标判 INDETERMINATE
// 不默认守恒。已通过结构修后消失按退步到零计,不是缺数据。
// 分数口径与纯核一致(0-5 量级),容差 estimated 起始带。
export const PROTECTION_METRICS = Object.freeze(
  ['focus', 'composition', 'color', 'subjectIdentity']);
export function protectionCheck({ before, after, targetGain,
  tolerances = {} } = {}) {
  needObject(before, 'before protection');
  needObject(after, 'after protection');
  const tol = { focus: 0.15, composition: 0.2, color: 0.2,
    subjectIdentity: 0.1, passedStructure: 0.2, ...tolerances };
  const issues = [], regressions = [], rows = [];
  for (const metric of PROTECTION_METRICS) {
    const b = before[metric], a = after[metric];
    if (!isNum(b) || !isNum(a)) {
      issues.push(`protected metric ${metric} 缺修前/修后分数`);
      rows.push({ metric, before: b ?? null, after: a ?? null, delta: null });
      continue;
    }
    const delta = round3(a - b);
    rows.push({ metric, before: b, after: a, delta, tolerance: tol[metric] });
    if (delta < -tol[metric]) regressions.push({ metric, delta, tolerance: tol[metric] });
  }
  const beforeStructures = before.passedStructures ?? [];
  const afterStructures = after.passedStructures ?? [];
  if (!Array.isArray(beforeStructures) || !Array.isArray(afterStructures))
    issues.push('passedStructures must be arrays of {id, score}');
  else {
    const afterById = new Map(afterStructures.map(s => [s?.id, s]));
    for (const s of beforeStructures) {
      if (!isStr(s?.id) || !isNum(s?.score)) {
        issues.push('passedStructure 缺 id/score'); continue;
      }
      const a = afterById.get(s.id);
      const afterScore = isNum(a?.score) ? a.score : 0;
      const delta = round3(afterScore - s.score);
      rows.push({ metric: `passedStructure:${s.id}`, before: s.score,
        after: afterScore, delta, tolerance: tol.passedStructure });
      if (delta < -tol.passedStructure)
        regressions.push({ metric: `passedStructure:${s.id}`, delta,
          tolerance: tol.passedStructure });
    }
  }
  const verdict = regressions.length ? 'ROLLBACK'
    : issues.length ? 'INDETERMINATE' : 'KEEP';
  return { verdict, pass: verdict === 'KEEP', rows, regressions, issues,
    targetGain: isNum(targetGain) ? round3(targetGain) : null,
    note: verdict === 'ROLLBACK'
      ? '保护项退步超容差:自动回退到快照,目标增益不许补偿'
      : verdict === 'INDETERMINATE'
        ? '保护证据缺项:不许默认守恒,回退并补齐再判'
        : '保护项逐项守恒' };
}

// ---------- 14 选优校准账 ----------
// 每组记录系统选择、独立评审选择、错选原因、回退结果。评审
// 看过系统结果(或作者本人、未声明盲评)该组作废,不进一致率
// 与翻转一致性分母,但记录保留不删行。翻转一致性看换序后是否
// 还选同一身份。样本或评审太少封顶方向证据。
export class SelectionCalibrationLedger {
  constructor() { this.records = []; }
  record(entry) {
    needObject(entry, 'selection entry');
    if (!isStr(entry.groupId))
      throw new TypeError('diagnosis-executor: selection entry needs groupId');
    if (!isStr(entry.systemChoice))
      throw new TypeError('diagnosis-executor: selection entry needs systemChoice');
    const judges = Array.isArray(entry.judges) ? entry.judges
      : isStr(entry.judgeChoice) ? [{
          judgeId: entry.judgeId ?? 'judge-1', winner: entry.judgeChoice,
          blinded: entry.blinded, sawSystemChoice: entry.sawSystemChoice,
          isAuthor: entry.isAuthor,
        }] : [];
    const voidReasons = [];
    if (!judges.length) voidReasons.push('无独立评审裁决');
    for (const j of judges) {
      if (j.sawSystemChoice === true || j.sawAutoPick === true)
        voidReasons.push(`评审 ${j.judgeId} 看过系统选择结果`);
      if (j.isAuthor === true) voidReasons.push(`评审 ${j.judgeId} 是作者`);
      if (j.blinded !== true) voidReasons.push(`评审 ${j.judgeId} 未声明盲评`);
    }
    const votes = new Map();
    for (const j of judges) {
      const winner = j.winner ?? j.choice;
      if (isStr(winner)) votes.set(winner, (votes.get(winner) ?? 0) + 1);
    }
    const sorted = [...votes.entries()].sort((a, b) => b[1] - a[1]);
    const consensus = sorted.length
      && (sorted.length === 1 || sorted[0][1] > sorted[1][1])
      ? sorted[0][0] : null;
    const voided = voidReasons.length > 0;
    const agreed = !voided && consensus !== null
      ? consensus === entry.systemChoice : null;
    const flip = entry.flipPair
      ?? (Array.isArray(entry.flipChoices) && entry.flipChoices.length === 2
        ? { winnerFirst: entry.flipChoices[0], winnerSwapped: entry.flipChoices[1] }
        : null);
    const record = {
      groupId: entry.groupId, systemChoice: entry.systemChoice,
      judgeChoice: consensus, judges: clone(judges),
      voided, voidReasons, agreed,
      mischoiceReason: agreed === false
        ? (entry.mischoiceReason ?? 'unspecified') : null,
      mischoiceReasonMissing: agreed === false && !isStr(entry.mischoiceReason),
      rollbackResult: entry.rollbackResult ?? null,
      flipPair: flip,
      flipConsistent: !voided && flip
        ? flip.winnerFirst === flip.winnerSwapped : null,
    };
    this.records.push(record);
    return record;
  }
  summary() {
    const comparable = this.records.filter(r => r.agreed !== null);
    const flips = this.records.filter(r => r.flipConsistent !== null);
    const judgeIds = new Set(this.records.flatMap(r =>
      r.judges.map(j => j.judgeId).filter(isStr)));
    const rollbackResults = {};
    for (const r of this.records)
      if (r.rollbackResult)
        rollbackResults[r.rollbackResult] = (rollbackResults[r.rollbackResult] ?? 0) + 1;
    const agreementRate = comparable.length
      ? round3(comparable.filter(r => r.agreed).length / comparable.length) : null;
    const flipConsistency = flips.length
      ? round3(flips.filter(r => r.flipConsistent).length / flips.length) : null;
    const capped = comparable.length < 4 || judgeIds.size <= 1;
    return {
      totalGroups: this.records.length,
      comparableGroups: comparable.length,
      voidedGroups: this.records.filter(r => r.voided).length,
      agreementRate, flipConsistency, flipPairs: flips.length,
      distinctJudges: judgeIds.size,
      mischoices: this.records.filter(r => r.agreed === false)
        .map(r => ({ groupId: r.groupId, systemChoice: r.systemChoice,
          judgeChoice: r.judgeChoice, reason: r.mischoiceReason })),
      rollbackResults,
      claimCeiling: capped
        ? '封顶方向证据:可比组或独立评审太少,不许宣称选优已校准'
        : '可宣称本批候选上系统选择与独立评审的一致性(仍非画面达标证明)',
    };
  }
}
export function recordSelectionChoice(ledger, entry) {
  if (!(ledger instanceof SelectionCalibrationLedger))
    throw new TypeError('diagnosis-executor: ledger must be a SelectionCalibrationLedger');
  return ledger.record(entry);
}

// ---------- 闭环驱动器 ----------
// runDiagnosisLoop({render, evaluate, scene, opinions, budget, ...})
// 渲染→采集→定位映射→结构判别→根因→多方案→逐案实际修改→
// 重渲染→评价→保留或回退,全账保留修复前后产物引用与参数 diff。
// render(scene, context) 返回 {artifactRef, diagnosticViews,
// probes/probesByObject, mechanical};evaluate({scene, artifact,
// opinion, plan, phase}) 返回 {targetScore, protection:{focus,
// composition, color, subjectIdentity, passedStructures}, source,
// independent}。evaluate 缺席时用 render 的 mechanical 指标作
// 客观诊断,结论封顶方向证据——机械指标不冒充独立视觉评分。
// independentJudge({before, after, opinion, plan}) 可选,返回
// {choice, judgeId, blinded, sawSystemChoice, flipPair,
// mischoiceReason} 进选优校准账。bypass:{protection,
// rootCauseDiscrimination} 只供负对照:关保护时退步照样被查出
// 并记录、只是不回退;关根因判别时按维度猜根因,错修被记录。
export async function runDiagnosisLoop({ render, evaluate, scene, opinions,
  budget = {}, registry, structureExpectations, independentJudge,
  independentEvaluation, bypass = {}, tolerances,
  minTargetGain = 0 } = {}) {
  if (typeof render !== 'function')
    throw new TypeError('diagnosis-executor: render(scene, context) must be injected');
  needObject(scene, 'scene');
  needArray(opinions, 'opinions');
  const reg = asRegistry(registry ?? scene.parameterRegistry);
  const limits = {
    maxOpinions: budget.maxOpinions ?? opinions.length,
    maxPlansPerOpinion: budget.maxPlansPerOpinion ?? 3,
    maxRenders: budget.maxRenders ?? 50,
    maxProbeRounds: budget.maxProbeRounds ?? 1,
  };
  for (const [k, v] of Object.entries(limits))
    if (!Number.isInteger(v) || v < 0)
      throw new TypeError(`diagnosis-executor: budget.${k} must be a non-negative integer`);
  const used = { renders: 0, evaluations: 0, plansTried: 0, probeRounds: 0 };
  const ledger = { entries: [], attempts: [], bypassEvents: [],
    budget: { limits, used, exhausted: [] } };
  const calibration = new SelectionCalibrationLedger();
  let current = clone(scene);
  let artifactCounter = 0;
  let sawIndependentEvaluation = independentEvaluation === true
    || evaluate?.independent === true;

  const doRender = async (sceneState, context) => {
    if (used.renders >= limits.maxRenders) return null;
    used.renders++;
    const raw = await render(clone(sceneState), context);
    const artifact = typeof raw === 'string' ? { artifactRef: raw }
      : needObject(raw, 'render result');
    return { ...artifact,
      artifactRef: artifact.artifactRef ?? artifact.frameRef
        ?? artifact.id ?? `artifact-${++artifactCounter}` };
  };
  const doEvaluate = async (sceneState, artifact, opinion, plan, phase) => {
    if (typeof evaluate === 'function') {
      used.evaluations++;
      const raw = needObject(await evaluate({ scene: clone(sceneState),
        artifact, opinion, plan: plan ?? null, phase }), 'evaluate result');
      if (raw.independent === true || raw.independentJudge === true)
        sawIndependentEvaluation = true;
      return { targetScore: isNum(raw.targetScore) ? raw.targetScore
          : isNum(raw.score) ? raw.score : null,
        protection: raw.protection ?? raw.protectedMetrics ?? null,
        source: raw.source ?? (raw.independent ? 'independent' : 'injected-evaluate') };
    }
    const mech = artifact.mechanical ?? {};
    return { targetScore: isNum(mech.targetScore) ? mech.targetScore : null,
      protection: mech.protection ?? null, source: 'mechanical' };
  };

  const queue = opinions.slice(0, limits.maxOpinions);
  if (opinions.length > queue.length)
    ledger.budget.exhausted.push(
      `opinions ${opinions.length} > maxOpinions ${limits.maxOpinions},超出部分未处理`);
  for (const opinion of queue) {
    const entry = { opinionId: opinion.id ?? null, objectId: opinion.objectId ?? null,
      verdict: null, attempts: [] };
    ledger.entries.push(entry);
    const baselineArtifact = await doRender(current,
      { phase: 'baseline', opinionId: opinion.id, viewId: opinion.viewId });
    if (!baselineArtifact) {
      entry.verdict = 'BUDGET_EXHAUSTED';
      ledger.budget.exhausted.push(`render budget exhausted at ${opinion.id}`);
      break;
    }
    entry.baselineArtifactRef = baselineArtifact.artifactRef;
    const baselineEval = await doEvaluate(current, baselineArtifact, opinion, null, 'baseline');
    entry.baselineEvaluation = baselineEval;

    // 09 定位映射:无映射机械降级,不进修复。
    const mapping = mapOpinionToParameter(opinion, { registry: reg, scene: current });
    entry.mapping = mapping;
    if (!mapping.executable) {
      entry.verdict = 'DOWNGRADED_UNMAPPED';
      continue;
    }
    // 10 结构判别:采集多视角统计摘要。
    const diagnosticViews = baselineArtifact.diagnosticViews
      ?? baselineArtifact.observations ?? opinion.diagnosticViews ?? [];
    const expectations = structureExpectations
      ?? current.structureExpectations
      ?? (diagnosticViews.some(v => v.objectId === opinion.objectId)
        ? [{ objectId: opinion.objectId, critical: true,
            targetRatio: opinion.targetRatio,
            ratioTolerance: opinion.ratioTolerance,
            maxContactGap: opinion.maxContactGap }] : []);
    const structure = expectations.length
      ? discriminateStructure({ expectations, diagnosticViews }) : null;
    const structureRow = structure?.rows.find(r => r.objectId === opinion.objectId) ?? null;
    entry.structure = structureRow;
    // 11 根因判别(或 bypass 猜根因)。
    let probes = { ...(opinion.probes ?? {}),
      ...(baselineArtifact.probesByObject?.[opinion.objectId]
        ?? baselineArtifact.probes ?? {}) };
    let diagnosis = discriminateRootCause({ objectId: opinion.objectId,
      observations: probes, structureRow, dimension: opinion.dimension,
      bypass: bypass.rootCauseDiscrimination === true });
    if (diagnosis.bypassed)
      ledger.bypassEvents.push({ opinionId: opinion.id,
        kind: 'rootCauseDiscrimination', assumedRootCause: diagnosis.rootCause });
    // 根因未定时跑探针案采集下一探针,预算内重试判别。
    let probeRounds = 0;
    while (diagnosis.verdict === 'INDETERMINATE' && diagnosis.nextProbe
      && probeRounds < limits.maxProbeRounds) {
      const probeArtifact = await doRender(current, { phase: 'probe',
        opinionId: opinion.id, probe: diagnosis.nextProbe, viewId: opinion.viewId });
      if (!probeArtifact) break;
      probeRounds++; used.probeRounds++;
      const fresh = { ...(probeArtifact.probesByObject?.[opinion.objectId]
        ?? probeArtifact.probes ?? {}) };
      entry.probeAttempts ??= [];
      entry.probeAttempts.push({ probe: diagnosis.nextProbe,
        artifactRef: probeArtifact.artifactRef, observations: fresh });
      if (!(diagnosis.nextProbe in fresh)) break;
      probes = { ...probes, ...fresh };
      diagnosis = discriminateRootCause({ objectId: opinion.objectId,
        observations: probes, structureRow, dimension: opinion.dimension });
    }
    entry.diagnosis = diagnosis;
    // 12 多方案生成:根因未定只许探针案,不实际修改。
    const snapshotRef = `snapshot-${opinion.id}`;
    const plans = generateExecutablePlans({ opinion, mapping, diagnosis,
      registry: reg, scene: current, rollbackRef: snapshotRef, structureRow });
    entry.plans = plans;
    if (!plans.length || plans.every(p => p.kind === 'probe')) {
      entry.verdict = diagnosis.verdict === 'INDETERMINATE'
        ? 'INDETERMINATE_PROBE_ONLY' : 'NO_EXECUTABLE_PLAN';
      continue;
    }
    // 逐案实际修改→重渲染→评价→保护检查→保留或回退。
    let kept = null;
    let lastAttempt = null;
    for (const plan of plans.slice(0, limits.maxPlansPerOpinion)) {
      const snapshot = clone(current);
      const attempt = { opinionId: opinion.id, planId: plan.id,
        plan: clone(plan), snapshotRef,
        beforeArtifactRef: baselineArtifact.artifactRef,
        beforeEvaluation: baselineEval };
      entry.attempts.push(attempt);
      ledger.attempts.push(attempt);
      lastAttempt = attempt;
      let applied;
      try {
        applied = applyPlan(current, reg, plan);
      } catch (err) {
        attempt.verdict = 'APPLY_FAILED';
        attempt.error = String(err?.message ?? err);
        attempt.rollbackResult = 'not-applied';
        continue;
      }
      used.plansTried++;
      attempt.diff = applied.diff;
      const afterArtifact = await doRender(applied.scene,
        { phase: 'candidate', opinionId: opinion.id, planId: plan.id,
          viewId: opinion.viewId });
      if (!afterArtifact) {
        attempt.verdict = 'BUDGET_EXHAUSTED';
        attempt.rollbackResult = 'rolled-back';
        ledger.budget.exhausted.push(`render budget exhausted at plan ${plan.id}`);
        current = snapshot;
        break;
      }
      attempt.afterArtifactRef = afterArtifact.artifactRef;
      const afterEval = await doEvaluate(applied.scene, afterArtifact, opinion, plan, 'candidate');
      attempt.afterEvaluation = afterEval;
      const targetGain = isNum(baselineEval.targetScore)
        && isNum(afterEval.targetScore)
        ? round3(afterEval.targetScore - baselineEval.targetScore) : null;
      attempt.targetGain = targetGain;
      // 13 保护检查:退步超容差自动回退,目标涨不补偿。
      const protection = baselineEval.protection && afterEval.protection
        ? protectionCheck({ before: baselineEval.protection,
            after: afterEval.protection, targetGain, tolerances })
        : { verdict: 'INDETERMINATE', pass: false, rows: [], regressions: [],
            issues: ['保护指标缺失:不许默认守恒'] };
      attempt.protection = protection;
      const targetImproved = targetGain !== null && targetGain > minTargetGain;
      if (targetImproved && protection.verdict === 'KEEP') {
        attempt.verdict = 'KEPT';
        attempt.rollbackResult = 'not-needed';
        current = applied.scene;
        kept = attempt;
        break;
      }
      if (targetImproved && protection.verdict === 'ROLLBACK'
        && bypass.protection === true) {
        // 负对照:关保护时退步照样被查出并记录,只是不回退。
        attempt.verdict = 'KEPT_PROTECTION_BYPASSED';
        attempt.rollbackResult = 'bypassed';
        ledger.bypassEvents.push({ opinionId: opinion.id, kind: 'protection',
          planId: plan.id, regressions: protection.regressions });
        current = applied.scene;
        kept = attempt;
        break;
      }
      attempt.verdict = protection.verdict === 'ROLLBACK'
        ? 'ROLLED_BACK_PROTECTION'
        : protection.verdict === 'INDETERMINATE'
          ? 'ROLLED_BACK_PROTECTION_INDETERMINATE'
          : 'ROLLED_BACK_NO_TARGET_GAIN';
      attempt.rollbackResult = 'rolled-back';
      current = snapshot; // 自动回退到快照
    }
    entry.verdict = kept ? 'REPAIRED' : 'NO_REPAIR_KEPT';
    entry.keptPlanId = kept?.planId ?? null;
    if (!kept && diagnosis.bypassed) {
      // 关根因判别导致的错修必须被记录,不许悄悄算「没修好」。
      entry.wrongRepair = { assumedRootCause: diagnosis.rootCause,
        dimension: opinion.dimension,
        reason: '根因判别被 bypass,按维度猜的根因修了但目标未改善,全部回退',
        attempts: entry.attempts.map(a => a.planId) };
    }
    // 14 选优校准:系统选择(保留 after / 回退 before)对独立评审。
    if (typeof independentJudge === 'function' && lastAttempt?.afterArtifactRef) {
      const judgeRaw = await independentJudge({
        opinion, plan: (kept ?? lastAttempt).plan,
        before: { artifactRef: baselineArtifact.artifactRef, evaluation: baselineEval },
        after: { artifactRef: (kept ?? lastAttempt).afterArtifactRef,
          evaluation: (kept ?? lastAttempt).afterEvaluation },
        // 不把系统选择传给评审:看过系统结果的裁决在校准账里作废。
      });
      if (judgeRaw) {
        entry.calibration = calibration.record({
          groupId: opinion.id, systemChoice: kept ? 'after' : 'before',
          judgeChoice: judgeRaw.choice ?? judgeRaw.winner,
          judges: judgeRaw.judges, judgeId: judgeRaw.judgeId,
          blinded: judgeRaw.blinded,
          sawSystemChoice: judgeRaw.sawSystemChoice,
          isAuthor: judgeRaw.isAuthor, flipPair: judgeRaw.flipPair,
          flipChoices: judgeRaw.flipChoices,
          mischoiceReason: judgeRaw.mischoiceReason,
          rollbackResult: kept ? kept.rollbackResult : 'rolled-back',
        });
      }
    }
  }

  const repaired = ledger.entries.filter(e => e.verdict === 'REPAIRED');
  const executable = ledger.entries.filter(e =>
    e.verdict !== 'DOWNGRADED_UNMAPPED');
  const verdict = repaired.length && repaired.length === executable.length
    ? 'REPAIRED'
    : repaired.length ? 'PARTIAL_REPAIRED'
      : ledger.entries.some(e => e.attempts.length) ? 'ALL_ROLLED_BACK'
        : 'NO_EXECUTABLE_REPAIR';
  const claimCeiling = sawIndependentEvaluation
    ? '独立评价已注入:结论可引用该评价,但仍只对本批意见与视角成立'
    : '封顶方向证据:无独立评审,机械/注入指标只作客观诊断,不冒充独立视觉评分';
  ledger.calibration = { records: calibration.records, summary: calibration.summary() };
  ledger.claimCeiling = claimCeiling;
  ledger.mechanicalNote = '机械指标只作客观诊断与回退判据,不冒充独立视觉评分;'
    + '画面是否变好归独立评审,真 GPU 未验';
  return { scene: current, verdict, ledger,
    calibration: ledger.calibration, claimCeiling,
    repairedOpinionIds: repaired.map(e => e.opinionId),
    downgradedOpinionIds: ledger.entries
      .filter(e => e.verdict === 'DOWNGRADED_UNMAPPED').map(e => e.opinionId) };
}
