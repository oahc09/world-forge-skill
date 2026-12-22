#!/usr/bin/env node
/**
 * prompt-fidelity-gate.mjs — prompt 保真门 (四杠杆, 2026-12-20).
 *
 * 病灶 (10 例 skill 列 vs 原版列差异分析, 包外 validation 记录):
 * 身份件缺失、数量不符、硬约束被违、场景身份错, 全是「帧按
 * 题材绘制、未逐条 declare 核对」的纯流程问题, 与渲染器无关;
 * 同批另三类共性: 空间类默认正面/侧面平面而非 3D 纵深、密度
 * 均匀撒点而非集中主体+背景负空间、每帧左上模板黑标签。本门
 * 把四杠杆机械化, 同一份 declare JSON 一次判完:
 *   1. 保真清单 items 逐条核对 — 违硬约束/身份件缺失/数量
 *      不符/场景身份错直接 FAIL, unverified 封顶 PARTIAL,
 *      present 无 evidence 不算 present (降 unverified)。
 *   2. representation 表示默认 — 空间/世界类默认 3d/isometric/
 *      perspective; 平面 front/side 须 styleReason 否则 FAIL;
 *      2d 域 (UI/图表/插画) 豁免但须明示 domain, 不许静默豁免。
 *   3. densityBudget 密度预算 — 主体内密度份额 vs 背景均匀
 *      撒点份额 + 负空间占幅靶; 均匀撒点超靶 WARN/FAIL。
 *      阈值是起始带 (tuned, 未校准), declare 可声明本题靶值,
 *      放宽靶值须 targetReason, 不许靠改靶过关不留痕。
 *   4. hud 纪律 — generic-black-label (模板黑标签) 禁止,
 *      直接 FAIL 无 waiver; UI 只能 integrated / none /
 *      declared-product-ui 三选一声明。
 *   5. composition 构图三声明 (2026-12-21 10 轮打磨回填) —
 *      主体占幅靶+实测、大平面低细节面盘点、背景语境层。
 *      病灶: 保真全 PASS 时主体仍偏小 (01 占宽 55%→73%、
 *      07 笼 72%→92%)、棚顶/垫料/底座大平面空白 (05 棚顶
 *      约 1/4 画面)、背景纯虚空无语境; 门查「有没有」不查
 *      「够不够大/空不空/有没有语境」即在此补。阈值 tuned
 *      起始带, 证据与取舍 spec/visual-design.md §6。
 *
 * 规格: spec/validation-protocol.md §15; 密度/负空间设计动作
 * spec/visual-design.md §6。流程位置: 段 2 declare 落清单与
 * 三声明, 段 8 像素/帧门同批跑本门复核 (SKILL.md 流程链)。
 *
 * 诚实边界: 本门查「声明是否逐条核对/证据是否在场/数字是否
 * 自洽」, 不看像素、不判声明真伪。evidence 写了「帧中可见」
 * 实际没有, 本门抓不到; 须与亲眼看帧/独立盲评合用, 门 PASS
 * 不等于画面保真, 门 FAIL 等于不得交付/不得进分母。
 *
 * 用法: node prompt-fidelity-gate.mjs <declare.json|-> [--json]
 * 输入形状见 promptFidelityGate() 注释。退出码 0=PASS/WARN/
 * PARTIAL, 1=FAIL, 2=用法/输入错误。
 */
import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROMPT_FIDELITY = {
  kinds: ['identity', 'count', 'hard-constraint', 'scene-identity', 'interaction'],
  statuses: ['present', 'absent', 'violated', 'unverified'],
  // 空间/世界类默认表示 (表示路线选错后面全补不回来)
  spatialModes: ['3d', 'isometric', 'perspective'],
  planarModes: ['front', 'side', 'flat', 'flat-2d', '2d'],
  spatialDomains: ['spatial', 'world', 'scene', 'environment'],
  // 2d 域豁免枚举: 明示 domain 才豁免, 未声明不猜
  exempt2dDomains: ['2d-ui', 'ui', '2d-chart', 'chart',
    '2d-illustration', 'illustration'],
  hudModes: ['integrated', 'none', 'declared-product-ui'],
  // 密度预算起始靶 (tuned, 未校准: 源于差异分析「密度集中
  // 主体、背景留负空间」的方向判断, 无实测标定; 每轮盲评后
  // 应回写校准, 密集室内/满幅迷宫类题材在 declare 声明本题
  // 靶值+targetReason, 不改默认带迁就单题)
  densityTargets: {
    subjectDensityMin: 0.55,    // 主体内密度占全部密度元素份额靶
    backgroundScatterMax: 0.25, // 背景均匀撒点份额靶 (超靶 WARN)
    negativeSpaceMin: 0.20,     // 负空间占画幅面积份额靶
  },
  // 超靶容忍带: 偏离靶值 <= 此值 WARN, 超过 FAIL (tuned)
  densityFailMargin: 0.15,
  // composition 起始带 (tuned, 2026-12-21 三题 10 轮: 占幅
  // 提升是三题共同最大增益 R1; 大平面空白 05 棚顶约 0.25
  // 为最大空面, 0.15 以上无细节处理即 FAIL, 0.10 起 WARN;
  // 占幅靶下沿 <0.08 主体大概率偏小 WARN, 上沿 >0.92
  // 贴边裁切风险 WARN。占幅=主体 bbox 面积占画幅份额)
  composition: {
    occupancyLoWarn: 0.08,
    occupancyHiWarn: 0.92,
    planeShareFail: 0.15,
    planeShareWarn: 0.10,
    planeDetails: ['detailed', 'treated', 'plain'],
    backgroundModes: ['context', 'void'],
    // shot 镜头声明 (2026-12-21 今日10例回填): 原版首帧常是
    // 菜单/标题屏 (#1049) 或 3/4 主体肖像 (#1016/#918/#921),
    // 我方默认侧面立面+gameplay 帧, 帧型不一致时对比口径
    // 先错。azimuthDeg=机位相对主体正侧面的方位角, 0=纯侧面
    // 立面, 90=正前; 空间主体起始带 18-65 (3/4 视角读出纵深
    // 与第二面), 带外无 azimuthReason WARN (tuned)。
    shotTypes: ['menu', 'gameplay', 'portrait', 'topdown', 'hero'],
    azimuthBand: [18, 65],
  },
};

const r3 = v => +v.toFixed(3);
const hasText = v => typeof v === 'string' && v.trim().length > 0;
const isShare = v => typeof v === 'number' && Number.isFinite(v)
  && v >= 0 && v <= 1;

/**
 * 保真清单逐条判定。item 形状:
 * { id, kind, label, expectedCount?, actualCount?,
 *   status: 'present'|'absent'|'violated'|'unverified', evidence }
 * status 是「要求满足状态」不是「物体在场状态」: present =
 * 要求在帧中成立 (身份件可见/数量达标/硬约束被遵守如「无手」
 * 帧中确无手/场景身份对/交互可用); absent = 要求缺失;
 * violated = 硬约束被违或场景身份错; unverified = 未核对。
 * 数量件以 expectedCount/actualCount 数字为准, 数字不符时
 * status 写 present 也 FAIL (声明不许覆盖实数)。
 */
export function fidelityItemsVerdict(items) {
  const fails = [], warns = [], partials = [], rows = [];
  if (!Array.isArray(items) || !items.length) {
    fails.push('items 为空: 无逐条保真清单, 保真不可判 (段 2 declare 先落清单)');
    return { rows, fails, warns, partials, coverage: 0,
      counts: { total: 0, present: 0, absent: 0, violated: 0, unverified: 0 } };
  }
  const seen = new Set();
  const counts = { total: items.length, present: 0, absent: 0, violated: 0, unverified: 0 };
  for (const it of items) {
    const row = { id: it?.id ?? '(unnamed)', kind: it?.kind ?? null,
      label: it?.label ?? null, status: it?.status ?? null, issues: [] };
    const bad = msg => { row.issues.push(msg); fails.push(`${row.id}: ${msg}`); };
    const partial = msg => { row.issues.push(msg); partials.push(`${row.id}: ${msg}`); };

    if (!hasText(it?.id)) bad('缺 id: 清单项须可指认');
    else if (seen.has(it.id)) bad(`id 重复 (${it.id}): 分母不许重计`);
    else seen.add(it.id);
    if (!PROMPT_FIDELITY.kinds.includes(it?.kind)) {
      bad(`kind=${it?.kind} 不在枚举 ${PROMPT_FIDELITY.kinds.join('|')} (无命中不猜)`);
    }
    if (!hasText(it?.label)) bad('缺 label: 逐条清单须写明核对对象 (回扣 prompt 原文)');
    if (!PROMPT_FIDELITY.statuses.includes(it?.status)) {
      bad(`status=${it?.status} 不在枚举 ${PROMPT_FIDELITY.statuses.join('|')}`);
      row.effectiveStatus = 'unverified'; counts.unverified++;
      rows.push(row); continue;
    }

    // 数量机械核对: 两数齐备时数字说了算
    let countMismatch = false, countUnverified = false;
    if (it.kind === 'count' || it.expectedCount !== undefined
      || it.actualCount !== undefined) {
      const { expectedCount: exp, actualCount: act } = it;
      if (exp !== undefined && !(Number.isInteger(exp) && exp >= 0)) {
        bad(`expectedCount=${exp} 非非负整数`);
      } else if (act !== undefined && !(Number.isInteger(act) && act >= 0)) {
        bad(`actualCount=${act} 非非负整数`);
      } else if (exp !== undefined && act !== undefined) {
        row.expectedCount = exp; row.actualCount = act;
        if (exp !== act) {
          countMismatch = true;
          bad(`数量不符: 期望 ${exp} 实际 ${act} (${it.label})`);
        }
      } else if (it.kind === 'count') {
        countUnverified = true; // 数量件缺实数 = 未核对, 不算达标
      }
    }

    let effective = it.status;
    if (it.status === 'present' && !hasText(it.evidence)) {
      effective = 'unverified';
      partial('present 无 evidence: 不算 present, 降 unverified (证据须指认帧/时刻/位置)');
    }
    if (countUnverified && effective === 'present') {
      effective = 'unverified';
      partial('count 件缺 expectedCount/actualCount 实数: 数量未核对, 降 unverified');
    }
    row.effectiveStatus = effective;
    counts[effective]++;

    if (!countMismatch) {
      if (effective === 'violated') {
        bad(it.kind === 'hard-constraint'
          ? `违硬约束: ${it.label} (硬约束被违直接 FAIL, 无 waiver)`
          : it.kind === 'scene-identity'
            ? `场景身份错: ${it.label}`
            : `要求被违: ${it.label}`);
      } else if (effective === 'absent') {
        bad(it.kind === 'identity' ? `身份件缺失: ${it.label}`
          : it.kind === 'scene-identity' ? `场景身份缺失/错位: ${it.label}`
          : it.kind === 'hard-constraint' ? `硬约束未成立: ${it.label}`
          : it.kind === 'count' ? `数量件缺失: ${it.label}`
          : `交互缺失: ${it.label}`);
      } else if (effective === 'unverified' && it.status === 'unverified') {
        partial(`unverified: ${it.label} 未核对, 结论封顶 PARTIAL`);
      }
    }
    rows.push(row);
  }
  const coverage = counts.total ? r3(counts.present / counts.total) : 0;
  return { rows, fails, warns, partials, coverage, counts };
}

/**
 * representation 判定。declare.representation:
 * { domain, mode, styleReason? }
 * domain: spatial|world|scene|environment (空间类) 或
 *   2d-ui|ui|2d-chart|chart|2d-illustration|illustration (2d 豁免域)
 * mode: 3d|isometric|perspective (空间默认) 或
 *   front|side|flat|flat-2d|2d (平面)
 * 空间类平面表示须 styleReason (风格/题材理由), 有理由降 WARN
 * 留痕, 无理由 FAIL; 2d 域平面豁免但 domain 必须明示——
 * mode 平面且 domain 未声明 = FAIL (不许静默冒充 2d 域)。
 * representation 整体未声明 = PARTIAL (未核对, 不假 PASS)。
 */
export function representationVerdict(rep) {
  const fails = [], warns = [], partials = [], notes = [];
  if (!rep || typeof rep !== 'object') {
    partials.push('representation 未声明: 表示路线未核对 (空间类默认 3d/isometric/perspective), 结论封顶 PARTIAL');
    return { verdict: 'PARTIAL', fails, warns, partials, notes };
  }
  const { domain, mode, styleReason } = rep;
  const spatial = PROMPT_FIDELITY.spatialDomains.includes(domain);
  const exempt = PROMPT_FIDELITY.exempt2dDomains.includes(domain);
  if (domain !== undefined && !spatial && !exempt) {
    fails.push(`representation.domain=${domain} 不在枚举 (空间类 ${PROMPT_FIDELITY.spatialDomains.join('|')} / 2d 豁免域 ${PROMPT_FIDELITY.exempt2dDomains.join('|')}, 无命中不猜)`);
  }
  const spatialMode = PROMPT_FIDELITY.spatialModes.includes(mode);
  const planarMode = PROMPT_FIDELITY.planarModes.includes(mode);
  if (!spatialMode && !planarMode) {
    fails.push(`representation.mode=${mode} 不在枚举 ${[...PROMPT_FIDELITY.spatialModes, ...PROMPT_FIDELITY.planarModes].join('|')}`);
  } else if (planarMode && exempt) {
    notes.push(`2d 域豁免: domain=${domain} 明示, 平面表示 ${mode} 允许`);
  } else if (planarMode) {
    if (hasText(styleReason)) {
      warns.push(`空间类平面表示 mode=${mode}, styleReason 已声明: ${styleReason} (偏离默认留痕)`);
    } else {
      fails.push(`空间/世界类平面表示 mode=${mode} 无 styleReason: 默认须 3d/isometric/perspective, 平面正/侧视须声明风格理由 (2d 域须明示 domain 豁免)`);
    }
  } else if (domain === undefined) {
    partials.push(`representation.mode=${mode} 合空间默认但 domain 未声明: 域未核对, 结论封顶 PARTIAL`);
  }
  const verdict = fails.length ? 'FAIL' : partials.length ? 'PARTIAL'
    : warns.length ? 'WARN' : 'PASS';
  return { verdict, domain: domain ?? null, mode: mode ?? null,
    fails, warns, partials, notes };
}

/**
 * densityBudget 判定。declare.densityBudget:
 * { subjectDensityShare, backgroundScatterShare, negativeSpaceShare,
 *   targets?: {subjectDensityMin, backgroundScatterMax,
 *              negativeSpaceMin}, targetReason? }
 * 前两项是「密度元素份额」(主体内细节 vs 背景均匀撒点各占
 * 全部密度元素的比例), negativeSpaceShare 是负空间占画幅
 * 面积份额, 分母不同不要求三者求和为 1。靶值缺省用
 * PROMPT_FIDELITY.densityTargets (tuned 起始带); declare 靶值
 * 比默认带宽松 (撒点靶更高/主体与负空间靶更低) 须 targetReason,
 * 无理由 WARN 留痕。偏离靶值 <= densityFailMargin WARN, 超过
 * FAIL。份额缺失 PARTIAL, 出 [0,1] FAIL。
 */
export function densityBudgetVerdict(db) {
  const fails = [], warns = [], partials = [], notes = [];
  if (!db || typeof db !== 'object') {
    partials.push('densityBudget 未声明: 密度组织未核对 (主体内密度/均匀撒点/负空间占幅), 结论封顶 PARTIAL');
    return { verdict: 'PARTIAL', fails, warns, partials, notes };
  }
  const dflt = PROMPT_FIDELITY.densityTargets;
  const targets = { ...dflt, ...(db.targets ?? {}) };
  for (const [k, v] of Object.entries(targets)) {
    if (!isShare(v)) fails.push(`densityBudget.targets.${k}=${v} 非 [0,1] 份额`);
  }
  const loosened = targets.backgroundScatterMax > dflt.backgroundScatterMax
    || targets.subjectDensityMin < dflt.subjectDensityMin
    || targets.negativeSpaceMin < dflt.negativeSpaceMin;
  if (loosened && !hasText(db.targetReason)) {
    warns.push('densityBudget 靶值比默认起始带宽松且无 targetReason: 改靶须留痕 (题材理由), 不许靠改靶过关');
  } else if (loosened) {
    notes.push(`densityBudget 本题靶值放宽, targetReason: ${db.targetReason}`);
  }
  const margin = PROMPT_FIDELITY.densityFailMargin;
  const check = (field, value, target, dir, label) => {
    if (value === undefined) {
      partials.push(`densityBudget.${field} 未声明: ${label}未核对, 结论封顶 PARTIAL`);
      return;
    }
    if (!isShare(value)) {
      fails.push(`densityBudget.${field}=${value} 非 [0,1] 份额`);
      return;
    }
    const dev = dir === 'max' ? value - target : target - value;
    if (dev > margin) {
      fails.push(`${label} ${r3(value)} ${dir === 'max' ? '超' : '低于'}靶 ${target} 达 ${r3(dev)} (>容忍带 ${margin}, tuned): ${dir === 'max' ? '均匀撒点不计细节, 密度须回收进主体/负空间' : '密度组织偏离预算'}`);
    } else if (dev > 0) {
      warns.push(`${label} ${r3(value)} ${dir === 'max' ? '超' : '低于'}靶 ${target} (容忍带内, tuned 起始带)`);
    }
  };
  check('subjectDensityShare', db.subjectDensityShare,
    targets.subjectDensityMin, 'min', '主体内密度份额');
  check('backgroundScatterShare', db.backgroundScatterShare,
    targets.backgroundScatterMax, 'max', '背景均匀撒点份额');
  check('negativeSpaceShare', db.negativeSpaceShare,
    targets.negativeSpaceMin, 'min', '负空间占幅');
  if (isShare(db.subjectDensityShare) && isShare(db.backgroundScatterShare)
    && db.subjectDensityShare + db.backgroundScatterShare > 1.02) {
    warns.push(`主体内密度+背景撒点份额=${r3(db.subjectDensityShare + db.backgroundScatterShare)} >1: 分母口径存疑, 两份额须同分母 (全部密度元素)`);
  }
  const verdict = fails.length ? 'FAIL' : partials.length ? 'PARTIAL'
    : warns.length ? 'WARN' : 'PASS';
  return { verdict, targets, fails, warns, partials, notes };
}

/**
 * hud 判定。declare.hud: { mode, evidence?, reason? } 或字符串
 * 简写 mode。mode 只能 integrated (UI 与题材一体: 标题排版/
 * 游戏 HUD/产品按钮) / none (无 UI) / declared-product-ui
 * (产品 UI 本体, 须 evidence 或 reason 指认); generic-black-
 * label (模板黑底标签) 禁止, 直接 FAIL 无 waiver; 未声明
 * PARTIAL, 枚举外 FAIL。integrated 无 evidence 降 PARTIAL
 * (一体性未核对), none 不需 evidence。
 */
export function hudVerdict(hud) {
  const fails = [], warns = [], partials = [], notes = [];
  if (hud === undefined || hud === null) {
    partials.push('hud 未声明: UI 纪律未核对 (integrated|none|declared-product-ui 三选一), 结论封顶 PARTIAL');
    return { verdict: 'PARTIAL', fails, warns, partials, notes };
  }
  const h = typeof hud === 'string' ? { mode: hud } : hud;
  if (h.mode === 'generic-black-label') {
    fails.push('hud=generic-black-label: 模板黑标签禁止 (UI 须与题材一体或不出现, 无 waiver)');
  } else if (!PROMPT_FIDELITY.hudModes.includes(h.mode)) {
    fails.push(`hud.mode=${h.mode} 不在枚举 ${PROMPT_FIDELITY.hudModes.join('|')} (generic-black-label 禁止)`);
  } else if (h.mode === 'integrated' && !hasText(h.evidence)) {
    partials.push('hud=integrated 无 evidence: UI 一体性未核对, 结论封顶 PARTIAL');
  } else if (h.mode === 'declared-product-ui'
    && !hasText(h.evidence) && !hasText(h.reason)) {
    partials.push('hud=declared-product-ui 无 evidence/reason: 产品 UI 本体未指认, 结论封顶 PARTIAL');
  }
  const verdict = fails.length ? 'FAIL' : partials.length ? 'PARTIAL'
    : warns.length ? 'WARN' : 'PASS';
  return { verdict, mode: h.mode ?? null, fails, warns, partials, notes };
}

/**
 * composition 判定。declare.composition:
 * { subjectOccupancy: {target:[lo,hi], actual?, evidence?},
 *   largePlanes: [{id, share, detail:'detailed'|'treated'|'plain',
 *                  treatment?, evidence?}],
 *   backgroundContext: {mode:'context'|'void', layers?:[..],
 *                       evidence?, voidReason?} }
 * 三项缺一 PARTIAL (未盘点不假 PASS); 占幅实测出靶 FAIL;
 * 大平面 plain 且 share>=0.15 无 treatment FAIL (空白大面
 * 是 10 轮共同病灶, 须细节层/材质变化/语境件处理);
 * backgroundContext=void 无 voidReason FAIL (纯虚空背景
 * 须声明题材理由, 默认须有语境层)。
 */
export function compositionVerdict(comp) {
  const fails = [], warns = [], partials = [], notes = [];
  const C = PROMPT_FIDELITY.composition;
  if (!comp || typeof comp !== 'object') {
    partials.push('composition 未声明: 主体占幅靶/大平面盘点/背景语境未核对 (10 轮打磨三病灶), 结论封顶 PARTIAL');
    return { verdict: 'PARTIAL', fails, warns, partials, notes };
  }
  const occ = comp.subjectOccupancy;
  if (!occ || typeof occ !== 'object') {
    partials.push('composition.subjectOccupancy 未声明: 主体占幅无靶 (主体偏小是保真 PASS 后第一残差), 结论封顶 PARTIAL');
  } else {
    const t = occ.target;
    if (!Array.isArray(t) || t.length !== 2 || !t.every(isShare) || t[0] > t[1]) {
      fails.push(`subjectOccupancy.target=${JSON.stringify(t)} 非 [lo,hi] 份额带`);
    } else {
      if (t[0] < C.occupancyLoWarn)
        warns.push(`subjectOccupancy 靶下沿 ${t[0]} < ${C.occupancyLoWarn}: 主体占幅靶过低, 偏小风险 (tuned; 小主体题材在 evidence 说明)`);
      if (t[1] > C.occupancyHiWarn)
        warns.push(`subjectOccupancy 靶上沿 ${t[1]} > ${C.occupancyHiWarn}: 贴边裁切风险 (tuned)`);
      if (occ.actual === undefined) {
        partials.push('subjectOccupancy.actual 未声明: 占幅只有靶无实测 (bbox 面积份额, separation 门 occupancy 可作实测), 结论封顶 PARTIAL');
      } else if (!isShare(occ.actual)) {
        fails.push(`subjectOccupancy.actual=${occ.actual} 非 [0,1] 份额`);
      } else if (occ.actual < t[0] || occ.actual > t[1]) {
        fails.push(`主体占幅实测 ${r3(occ.actual)} 出靶 [${t[0]},${t[1]}]: ${occ.actual < t[0] ? '主体偏小, 先拉近机位/放大主体再谈细节 (R1 杠杆)' : '主体过大贴边, 留呼吸边距'}`);
      }
      if (occ.actual !== undefined && !hasText(occ.evidence))
        partials.push('subjectOccupancy 无 evidence: 占幅实测来源未指认 (帧/框), 结论封顶 PARTIAL');
    }
  }
  const planes = comp.largePlanes;
  if (!Array.isArray(planes)) {
    partials.push('composition.largePlanes 未声明: 大平面未盘点 (棚顶/地面/垫料/底座类大面逐件登记 share+detail), 结论封顶 PARTIAL');
  } else if (!planes.length) {
    notes.push('largePlanes=[] 声明无大平面: 亲眼复核, 声明不代替看帧');
  } else {
    for (const p of planes) {
      const id = hasText(p?.id) ? p.id : '(unnamed)';
      if (!hasText(p?.id)) fails.push('largePlanes 件缺 id: 大平面须可指认');
      if (!isShare(p?.share)) {
        fails.push(`largePlanes.${id} share=${p?.share} 非 [0,1] 份额`);
        continue;
      }
      if (!C.planeDetails.includes(p.detail)) {
        fails.push(`largePlanes.${id} detail=${p.detail} 不在枚举 ${C.planeDetails.join('|')}`);
        continue;
      }
      const treated = hasText(p.treatment) || hasText(p.evidence);
      if (p.detail === 'plain' && !treated && p.share >= C.planeShareFail)
        fails.push(`大平面 ${id} share=${r3(p.share)} detail=plain 无 treatment: 空白大面占幅>=${C.planeShareFail} 禁交付 (加细节层/材质变化/语境件, 或声明处理)`);
      else if (p.detail === 'plain' && !treated && p.share >= C.planeShareWarn)
        warns.push(`大平面 ${id} share=${r3(p.share)} detail=plain 无 treatment: 空白面偏大 (tuned WARN 线 ${C.planeShareWarn})`);
      else if (p.detail !== 'plain' && !treated)
        partials.push(`largePlanes.${id} detail=${p.detail} 无 treatment/evidence: 处理未指认, 结论封顶 PARTIAL`);
    }
  }
  const bg = comp.backgroundContext;
  if (!bg || typeof bg !== 'object') {
    partials.push('composition.backgroundContext 未声明: 背景语境未核对 (负空间份额达标不等于有语境), 结论封顶 PARTIAL');
  } else if (!C.backgroundModes.includes(bg.mode)) {
    fails.push(`backgroundContext.mode=${bg.mode} 不在枚举 ${C.backgroundModes.join('|')}`);
  } else if (bg.mode === 'void' && !hasText(bg.voidReason)) {
    fails.push('backgroundContext=void 无 voidReason: 纯虚空/平渐变背景须声明题材理由, 默认须语境层 (远景/地面/光斑/剪影至少一层)');
  } else if (bg.mode === 'context') {
    const layers = Array.isArray(bg.layers)
      ? bg.layers.filter(hasText) : [];
    if (!layers.length)
      partials.push('backgroundContext=context 但 layers 为空: 语境层未指认, 结论封顶 PARTIAL');
    else if (!hasText(bg.evidence))
      partials.push('backgroundContext 无 evidence: 语境层在帧中位置未指认, 结论封顶 PARTIAL');
    else notes.push(`背景语境层: ${layers.join('/')}`);
  } else {
    notes.push(`backgroundContext=void, voidReason: ${bg.voidReason}`);
  }
  const shot = comp.shot;
  if (!shot || typeof shot !== 'object') {
    partials.push('composition.shot 未声明: 首帧帧型(menu/gameplay/portrait/topdown/hero)+机位方位角未核对 (原版菜单屏/3/4肖像 vs 我方侧面立面帧型错位, 2026-12-21 今日10例), 结论封顶 PARTIAL');
  } else {
    if (!C.shotTypes.includes(shot.type))
      fails.push(`composition.shot.type=${shot.type} 不在枚举 ${C.shotTypes.join('|')}`);
    if (shot.refType !== undefined && !C.shotTypes.includes(shot.refType))
      fails.push(`composition.shot.refType=${shot.refType} 不在枚举 ${C.shotTypes.join('|')}`);
    else if (shot.refType && shot.type && shot.refType !== shot.type)
      warns.push(`首帧帧型与原版不一致: 我方 ${shot.type} vs 原版 ${shot.refType} — 对比口径先错, 结论须分帧型报 (菜单屏不与 gameplay 帧比画面)`);
    const az = shot.azimuthDeg;
    if (az === undefined) {
      partials.push('composition.shot.azimuthDeg 未声明: 机位方位角未核对 (纯侧面立面读不出纵深/第二面), 结论封顶 PARTIAL');
    } else if (typeof az !== 'number' || !Number.isFinite(az) || az < 0 || az > 90) {
      fails.push(`composition.shot.azimuthDeg=${az} 非 [0,90] 度`);
    } else if ((az < C.azimuthBand[0] || az > C.azimuthBand[1])
        && !hasText(shot.azimuthReason)) {
      warns.push(`机位方位角 ${az}° 出起始带 ${C.azimuthBand[0]}-${C.azimuthBand[1]}° 且无 azimuthReason: 纯侧面/正前立面读不出纵深 (tuned; 2d域/产品正视图在 azimuthReason 说明)`);
    } else if (hasText(shot.azimuthReason)) {
      notes.push(`机位方位角 ${az}°, azimuthReason: ${shot.azimuthReason}`);
    }
  }
  const verdict = fails.length ? 'FAIL' : partials.length ? 'PARTIAL'
    : warns.length ? 'WARN' : 'PASS';
  return { verdict, fails, warns, partials, notes };
}

/**
 * prompt 保真门主判定。declare 形状 (段 2 落盘, 段 8 复核):
 * {
 *   caseId?, promptRef?,
 *   items: [{id, kind, label, expectedCount?, actualCount?,
 *            status, evidence}],
 *   representation: {domain, mode, styleReason?},
 *   densityBudget: {subjectDensityShare, backgroundScatterShare,
 *                   negativeSpaceShare, targets?, targetReason?},
 *   hud: {mode, evidence?, reason?} | mode 字符串,
 *   composition: {subjectOccupancy:{target,actual,evidence},
 *                 largePlanes:[{id,share,detail,treatment}],
 *                 backgroundContext:{mode,layers,evidence}}
 * }
 * 也接受 declare.fidelity{...} 嵌套 (顶层缺 items 时展开)。
 * 返回 {verdict, coverage, counts, items[], representation,
 *       densityBudget, hud, composition, fails[], warns[],
 *       partials[], notes[]}
 * verdict 优先级 FAIL > PARTIAL > WARN > PASS。
 */
export function promptFidelityGate(declare = {}) {
  const d = (declare && typeof declare === 'object' && !Array.isArray(declare)
    && declare.fidelity && typeof declare.fidelity === 'object'
    && declare.items === undefined)
    ? { ...declare, ...declare.fidelity } : (declare ?? {});
  const items = fidelityItemsVerdict(d.items);
  const representation = representationVerdict(d.representation);
  const densityBudget = densityBudgetVerdict(d.densityBudget);
  const hud = hudVerdict(d.hud);
  const composition = compositionVerdict(d.composition);
  const fails = [...items.fails, ...representation.fails,
    ...densityBudget.fails, ...hud.fails, ...composition.fails];
  const warns = [...items.warns, ...representation.warns,
    ...densityBudget.warns, ...hud.warns, ...composition.warns];
  const partials = [...items.partials, ...representation.partials,
    ...densityBudget.partials, ...hud.partials, ...composition.partials];
  const notes = [...representation.notes, ...densityBudget.notes,
    ...hud.notes, ...composition.notes];
  const verdict = fails.length ? 'FAIL' : partials.length ? 'PARTIAL'
    : warns.length ? 'WARN' : 'PASS';
  return {
    verdict, coverage: items.coverage, counts: items.counts,
    items: items.rows, representation, densityBudget, hud,
    composition, fails, warns, partials, notes,
  };
}

// --- CLI ---
// 入口判断跨平台: 禁 `file://${process.argv[1]}` 拼接 — Windows
// argv[1] 是 D:\... 反斜杠+盘符, 与 file:///D:/... 永不相等,
// CLI 静默 exit 0 无输出 (2026-12-21 Windows 实测). 用路径比较,
// win32 大小写不敏感 (盘符/目录大小写不定).
let entryPath = process.argv[1] ? resolve(process.argv[1]) : '';
try { entryPath = realpathSync(entryPath); } catch { /* 不存在则保持原值 */ }
const selfPath = fileURLToPath(import.meta.url);
const isMain = !!entryPath && (process.platform === 'win32'
  ? entryPath.toLowerCase() === selfPath.toLowerCase()
  : entryPath === selfPath);
if (isMain) {
  const arg = process.argv.slice(2).find(a => a !== '--json');
  if (!arg) {
    console.error('usage: node prompt-fidelity-gate.mjs <declare.json|-> [--json]');
    process.exit(2);
  }
  let declare;
  try {
    declare = JSON.parse(arg === '-' ? readFileSync(0, 'utf8') : readFileSync(arg, 'utf8'));
  } catch (e) {
    console.error('input error: ' + e.message);
    process.exit(2);
  }
  if (!declare || typeof declare !== 'object' || Array.isArray(declare)) {
    console.error('input error: declare must be a JSON object');
    process.exit(2);
  }
  const result = promptFidelityGate(declare);
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.verdict === 'FAIL' ? 1 : 0);
}
