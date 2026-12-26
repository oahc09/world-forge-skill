#!/usr/bin/env node
/**
 * material-floor-gate.mjs — 材质地板专项门 (改进1, 2026-12-20).
 *
 * 病灶: 72h 10 例盲评材质维 1.55 为全线地板 (地板分盲评 2.03),
 * 胜出靠信息密度/构图/光色而非精致度。旧机制有 32 类 catalog 与
 * 路线 E 实测 (+0.88), 但「用不用 E、逐件引没引用标定、参数离
 * 起始带多远」全靠自觉。本门把三件事机械化:
 *   1. 路线 E (真实 CC0 PBR) 默认启用条件 — 满足条件即 REQUIRED,
 *      未启用须 waiver (无合法资产/风格不符) 且声明程序化兜底,
 *      结论封顶 PARTIAL, 不许静默跳过。
 *   2. 逐件材质类标定强制引用 — hero/support 件 (或占幅 >=2%)
 *      必须声明 materialClass (44 类之一, 或 custom+标定引用)、
 *      calibrationRef (catalog/router/recipes 指针)、surfaceMeters
 *      (repeat 由 TILE_METERS 反推, 禁猜)、三图 (base/normal/rough)。
 *      平涂 (flat) 的 hero/support 件直接 FAIL。
 *   3. 起始带是范围+公式不是死值 — 带心/带宽由 catalog 类参数与
 *      场景因子 (wetness/dust/stylization/iblScale) 推导; 带外
 *      须 deviation 记录 (场景因子+理由) 降 WARN, 无记录 FAIL。
 *
 * 规格: spec/material-recipes.md §7; 路线选择序
 * spec/representation-routes.md; 类参数源 catalog/material-catalog.md
 * 与 adapters/threejs/materials/material-router.js (CATALOG/TILE_METERS,
 * 本门直接 import, 不复制数值防双源漂移)。
 *
 * 诚实边界: 本门查「声明是否齐全/参数是否在带内/资产账是否齐」,
 * 不看图、不判材质好不好看。声明造假 (写了三图实际没贴) 本门
 * 抓不到, 须与 frame-gate/盲评材质维合用: 无盲评材质分时结论
 * 封顶 PARTIAL; claimPolished 且盲评材质 <3.0 直接 FAIL
 * (held-out 目标材质维盲评 >=3.0, 地板不靠平均补偿)。
 *
 * 用法: node material-floor-gate.mjs <declare.json|-> [--json]
 * 输入形状见 materialFloorGate() 注释。退出码 0=PASS/WARN/PARTIAL,
 * 1=FAIL, 2=用法/输入错误。
 */
import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOG, repeatFor } from '../adapters/threejs/materials/material-router.js';

export const MATERIAL_FLOOR = {
  // 占幅达到此值的件强制逐件标定 (hero/support 不论占幅)
  shareThreshold: 0.02,
  // 路线 E 默认启用: hero 表面占幅 / 近景投影像素阈值 (起始带, tuned)
  routeEHeroShare: 0.15,
  routeENearPx: 400,
  // repeat 与 TILE_METERS 反推值允许比值带 (整数周期取整+构图裁切)
  repeatRatioBand: [0.5, 2],
  // albedo 线性亮度物理范围 (color-and-light §13.1: 常见表面
  // 反射率约 0.04-0.9, derived 量级); 带外 FAIL, 贴边 WARN
  albedoLinearBand: [0.02, 0.95],
  albedoWarnBand: [0.04, 0.9],
  // polished 宣称的盲评材质维地板 (改进1 验证目标)
  polishedMaterialMin: 3.0,
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r3 = v => +v.toFixed(3);

/**
 * 起始带推导 (范围+公式, 非死值)。scene 因子均为 0..1 声明量:
 *   wetness     湿润度: 介电 rough 带心下移 0.35*w (湿面更滑,
 *               catalog sand/mud/stone 湿档备注同向), 金属只移 0.1*w
 *   dust        积灰/风化: rough 带心上移 0.12*d, env 带整体下压
 *   stylization 风格化程度: 带宽放宽 0.08*s (风格题不按写实带卡死)
 *   iblScale    场景 IBL 强度标定倍率 (默认 1): env 带心随之缩放
 * 返回每参数 {center, lo, hi, formula} — formula 写进报告可复核。
 */
export function startingBand(materialClass, scene = {}) {
  const e = CATALOG[materialClass];
  if (!e) throw new Error('unknown material category: ' + materialClass);
  const wet = clamp(scene.wetness ?? 0, 0, 1);
  const dust = clamp(scene.dust ?? 0, 0, 1);
  const sty = clamp(scene.stylization ?? 0, 0, 1);
  const ibl = scene.iblScale ?? 1;
  const isMetal = (e.metalness ?? 0) >= 0.85;
  const roughBase = e.roughBase ?? e.roughness ?? 0.8;
  const roughCenter = clamp(
    roughBase - (isMetal ? 0.1 : 0.35) * wet + 0.12 * dust, 0.03, 1);
  const roughHalf = Math.max(0.12, e.roughAmp ?? 0.12) + 0.08 * sty;
  const envCenter = (e.envMapIntensity ?? 1) * ibl * (1 - 0.3 * dust);
  const normalCenter = e.normalScale ?? 1;
  return {
    materialClass,
    roughness: {
      center: r3(roughCenter),
      lo: r3(clamp(roughCenter - roughHalf, 0.02, 1)),
      hi: r3(clamp(roughCenter + roughHalf, 0.02, 1)),
      formula: `roughBase ${roughBase} - ${isMetal ? 0.1 : 0.35}*wet ${wet} + 0.12*dust ${dust} ± max(0.12,roughAmp ${e.roughAmp ?? 0.12})+0.08*sty ${sty}`,
    },
    metalness: {
      center: e.metalness ?? 0,
      lo: r3(clamp((e.metalness ?? 0) - 0.15, 0, 1)),
      hi: r3(clamp((e.metalness ?? 0) + 0.15, 0, 1)),
      formula: `catalog metalness ${e.metalness ?? 0} ± 0.15 (导体/介电身份不许漂移)`,
    },
    envMapIntensity: {
      center: r3(envCenter),
      lo: r3(envCenter * 0.6), hi: r3(envCenter * 1.5),
      formula: `catalog env ${e.envMapIntensity ?? 1} * iblScale ${ibl} * (1-0.3*dust ${dust}) × [0.6,1.5]`,
    },
    normalScale: {
      center: normalCenter,
      lo: r3(normalCenter * 0.5), hi: r3(normalCenter * 1.6),
      formula: `catalog normal ${normalCenter} × [0.5,1.6]`,
    },
    tileMeters: e.tileMeters ?? null,
  };
}

/**
 * 路线 E 默认启用判定。输入 (declare.routeEContext):
 *   style: 'realistic'|'stylized'|'flat-illustration'|'ui'
 *   heroSurfaceShare: 最大单件材质表面占幅 0..1
 *   nearSurfacePx: 最近材质表面投影长边 px (无则 null)
 *   legalAssetAvailable: 有合法授权 (CC0 优先) 的对题材 PBR 资产
 *   proceduralVisibilityOk: 程序化件已过 visibilityAudit 且盲评
 *     材质维 >=3.0 的既往证据 (有证据才可不默认 E)
 * 返回 {decision:'required'|'recommended'|'not-required', reasons[]}
 * 规则: 写实/半写实 + 大面积或近景表面 + 有合法资产 => required;
 * 无合法资产 => recommended + waiver 路径 (程序化三件套兜底,
 * PARTIAL); flat/ui 风格或小表面 => not-required (E 反噬风险
 * 见 representation-routes 机制结论 4: 平铺无掩膜/物种错位)。
 */
export function routeEDecision(ctx = {}) {
  const reasons = [];
  const style = ctx.style ?? 'realistic';
  if (style === 'flat-illustration' || style === 'ui') {
    return { decision: 'not-required', reasons: [`style=${style}: 真实 PBR 与风格冲突, 走程序化/手绘`] };
  }
  const bigSurface = (ctx.heroSurfaceShare ?? 0) >= MATERIAL_FLOOR.routeEHeroShare;
  const nearSurface = (ctx.nearSurfacePx ?? 0) >= MATERIAL_FLOOR.routeENearPx;
  if (bigSurface) reasons.push(`hero 表面占幅 ${ctx.heroSurfaceShare} >= ${MATERIAL_FLOOR.routeEHeroShare}`);
  if (nearSurface) reasons.push(`近景表面投影 ${ctx.nearSurfacePx}px >= ${MATERIAL_FLOOR.routeENearPx}px`);
  if (!bigSurface && !nearSurface) {
    return { decision: 'not-required', reasons: ['无大面积/近景材质表面, 程序化标定足够'] };
  }
  if (ctx.proceduralVisibilityOk) {
    reasons.push('程序化件已有盲评材质 >=3.0 证据, E 降为可选');
    return { decision: 'recommended', reasons };
  }
  if (ctx.legalAssetAvailable === false) {
    reasons.push('无合法授权对题材资产: E 不可强启, 走 waiver+程序化三件套, 结论 PARTIAL');
    return { decision: 'recommended', reasons, waiverPath: true };
  }
  reasons.push('写实向大面积/近景表面 + 合法资产可得 => 路线 E 默认启用');
  return { decision: 'required', reasons };
}

const CALIBRATION_REF = /(material-catalog|material-router|material-recipes|render-systems|color-and-light)/;

/**
 * 材质地板门主判定。declare 形状:
 * {
 *   style, claimPolished?: bool, blindMaterialScore?: number|null,
 *   scene?: {wetness,dust,stylization,iblScale},
 *   routeEContext: {...routeEDecision 入参},
 *   routeE: {enabled: bool, waiver?: {reason, fallback}},
 *   pieces: [{
 *     id, role: 'hero'|'support'|'background'|'ui',
 *     screenShare: 0..1,
 *     materialClass: 44 类名 | 'custom',
 *     calibrationRef: 'catalog/material-catalog.md#stone' 等,
 *     source: 'routeE-pbr'|'procedural'|'flat',
 *     surfaceMeters: [w,h], repeat?: [x,y],
 *     maps: {baseColor,normal,roughness,ao} (bool),
 *     params: {roughness,metalness,envMapIntensity,normalScale,
 *              albedoLinear?: number|[r,g,b]},
 *     asset?: {license,sourceUrl,mask,speciesCheck,valueAlign},
 *     deviations?: [{param,reason,sceneFactor}],
 *     exempt?: string  // 豁免理由 (仅 background/ui 小件)
 *   }]
 * }
 * 返回 {verdict:'PASS'|'WARN'|'PARTIAL'|'FAIL', routeE, pieces[],
 *       coverage, fails[], warns[], notes[]}
 */
export function materialFloorGate(declare = {}) {
  const fails = [], warns = [], notes = [];
  const pieces = declare.pieces ?? [];
  if (!pieces.length) fails.push('pieces 为空: 无逐件材质声明, 地板不可判');

  // --- 路线 E 默认启用 ---
  const decision = routeEDecision({ style: declare.style, ...(declare.routeEContext ?? {}) });
  const routeE = declare.routeE ?? {};
  const anyRouteEPiece = pieces.some(p => p.source === 'routeE-pbr');
  if (decision.decision === 'required' && !routeE.enabled && !anyRouteEPiece) {
    if (routeE.waiver?.reason && routeE.waiver?.fallback) {
      warns.push(`路线 E required 但 waiver: ${routeE.waiver.reason}; 兜底 ${routeE.waiver.fallback} (结论封顶 PARTIAL)`);
      notes.push('routeE-waived');
    } else {
      fails.push('路线 E 默认启用条件成立但未启用且无 waiver{reason,fallback}: ' + decision.reasons.join('; '));
    }
  }
  if (decision.waiverPath && !anyRouteEPiece) notes.push('routeE-no-legal-asset');

  // --- 逐件标定 ---
  const rows = [];
  let declaredShare = 0, calibratedShare = 0;
  for (const p of pieces) {
    const row = { id: p.id ?? '(unnamed)', role: p.role ?? 'support', issues: [] };
    if (!['hero', 'support', 'background', 'ui'].includes(row.role))
      fails.push(row.id + ': role 非法');
    const share = p.screenShare ?? 0;
    declaredShare += share;
    // 豁免只对 background/ui 件有效 (sky 非 PBR 等), hero/support
    // 不可豁免; 无豁免的大占幅背景件照样强制标定
    const exempted = Boolean(p.exempt)
      && (row.role === 'background' || row.role === 'ui');
    const mandatory = !exempted && (row.role === 'hero' || row.role === 'support'
      || share >= MATERIAL_FLOOR.shareThreshold);
    row.mandatory = mandatory;
    if (!mandatory) {
      if (p.exempt) row.issues.push(`exempt: ${p.exempt}`);
      rows.push(row); continue;
    }
    const bad = msg => { row.issues.push(msg); fails.push(`${row.id}: ${msg}`); };
    const warn = msg => { row.issues.push(msg); warns.push(`${row.id}: ${msg}`); };

    if (p.source === 'flat') bad('hero/support 件平涂 (source=flat): 材质地板第一病灶');
    if (!p.materialClass) bad('缺 materialClass: 未归类不许上材质');
    else if (p.materialClass !== 'custom' && !CATALOG[p.materialClass]) {
      bad(`materialClass=${p.materialClass} 不在 44 类 catalog (无命中不猜, 用 custom+标定引用)`);
    }
    if (!p.calibrationRef || !CALIBRATION_REF.test(p.calibrationRef)) {
      bad('缺 calibrationRef 或未指向 catalog/router/recipes: 逐件标定强制引用');
    }
    if (p.materialClass === 'custom' && !p.calibrationRef) {
      bad('custom 类必须带 calibrationRef 说明标定来源');
    }
    // 三图: base+normal+rough 缺一 FAIL, ao 缺 WARN
    const maps = p.maps ?? {};
    for (const m of ['baseColor', 'normal', 'roughness']) {
      if (!maps[m]) bad(`缺 ${m} 图: 三图 (base/normal/rough) 为地板下限, 单 map 读作平涂`);
    }
    if (!maps.ao) warn('缺 ao 图 (接触/凹部遮蔽靠它, 建议补)');
    // surfaceMeters / repeat 反推
    if (p.materialClass && CATALOG[p.materialClass]) {
      if (!Array.isArray(p.surfaceMeters)) {
        bad('缺 surfaceMeters: repeat 禁止凭感觉猜, 须按 TILE_METERS 反推');
      } else if (Array.isArray(p.repeat)) {
        const expected = repeatFor(p.materialClass, p.surfaceMeters,
          { variant: p.variant });
        row.expectedRepeat = expected;
        p.repeat.forEach((r, i) => {
          const ratio = r / expected[i];
          if (ratio < MATERIAL_FLOOR.repeatRatioBand[0]
            || ratio > MATERIAL_FLOOR.repeatRatioBand[1]) {
            bad(`repeat[${i}]=${r} 与 TILE_METERS 反推 ${expected[i]} 比值 ${r3(ratio)} 出带 [0.5,2]: 尺度脱钩 (假换根因)`);
          }
        });
      }
    }
    // 路线 E 资产三账 (+授权账)
    if (p.source === 'routeE-pbr') {
      const a = p.asset ?? {};
      if (!a.license || !a.sourceUrl) bad('路线 E 资产缺授权账 {license,sourceUrl} (CC0 优先, CC BY 须署名登记)');
      if (!a.mask) bad('路线 E 资产缺掩膜账 mask: 平铺无掩膜反噬主体');
      if (!a.speciesCheck) bad('路线 E 资产缺物种/身份校正账 speciesCheck (松树皮≠红杉)');
      if (!a.valueAlign) bad('路线 E 资产缺明度对齐账 valueAlign (与程序化件接缝)');
    }
    // 起始带检查 (custom 类无 catalog 带, 只查 albedo 物理带)
    const params = p.params ?? {};
    const deviationFor = param => (p.deviations ?? [])
      .find(d => d.param === param && d.reason);
    if (p.materialClass && CATALOG[p.materialClass]) {
      const band = startingBand(p.materialClass, { ...(declare.scene ?? {}), ...(p.scene ?? {}) });
      row.band = band;
      for (const param of ['roughness', 'metalness', 'envMapIntensity', 'normalScale']) {
        const v = params[param];
        if (v === undefined) { warn(`params.${param} 未声明: 起始带 ${band[param].lo}-${band[param].hi} 无从核对`); continue; }
        if (v < band[param].lo || v > band[param].hi) {
          const dev = deviationFor(param);
          if (dev) warn(`${param}=${v} 出起始带 [${band[param].lo},${band[param].hi}], deviation 已登记: ${dev.reason}`);
          else bad(`${param}=${v} 出起始带 [${band[param].lo},${band[param].hi}] (${band[param].formula}) 且无 deviation 记录`);
        }
      }
    }
    if (params.albedoLinear !== undefined) {
      const alb = Array.isArray(params.albedoLinear)
        ? 0.2126 * params.albedoLinear[0] + 0.7152 * params.albedoLinear[1] + 0.0722 * params.albedoLinear[2]
        : params.albedoLinear;
      row.albedoLinearLum = r3(alb);
      const [flo, fhi] = MATERIAL_FLOOR.albedoLinearBand;
      const [wlo, whi] = MATERIAL_FLOOR.albedoWarnBand;
      if (alb < flo || alb > fhi) {
        if (deviationFor('albedoLinear')) warn(`albedo 线性亮度 ${r3(alb)} 出物理带, deviation 已登记`);
        else bad(`albedo 线性亮度 ${r3(alb)} 出物理带 [${flo},${fhi}]: 先查 albedo 再查曝光`);
      } else if (alb < wlo || alb > whi) {
        warn(`albedo 线性亮度 ${r3(alb)} 贴物理带边 [${wlo},${whi}] 外`);
      }
    }
    if (!row.issues.some(i => fails.some(f => f.startsWith(row.id + ':')))) {
      calibratedShare += share;
    }
    rows.push(row);
  }

  const coverage = declaredShare > 0
    ? r3(calibratedShare / declaredShare) : 0;

  // --- 盲评材质地板 (不靠平均) ---
  let partial = notes.length > 0;
  if (declare.blindMaterialScore === undefined || declare.blindMaterialScore === null) {
    partial = true;
    notes.push('无盲评材质分: 声明门 PASS 不等于材质地板过门, 结论封顶 PARTIAL');
  } else if (!Number.isFinite(declare.blindMaterialScore) || declare.blindMaterialScore < 1 || declare.blindMaterialScore > 5) {
    fails.push("blindMaterialScore 须为 [1,5] 有限数");
  } else if (declare.claimPolished
    && declare.blindMaterialScore < MATERIAL_FLOOR.polishedMaterialMin) {
    fails.push(`claimPolished 但盲评材质维 ${declare.blindMaterialScore} < ${MATERIAL_FLOOR.polishedMaterialMin}: 地板维不许被均值补偿`);
  }

  const verdict = fails.length ? 'FAIL'
    : partial ? 'PARTIAL'
    : warns.length ? 'WARN' : 'PASS';
  return {
    verdict, routeEDecision: decision, coverage,
    declaredShare: r3(declaredShare), pieces: rows, fails, warns, notes,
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
  const arg = process.argv[2];
  if (!arg) {
    console.error('usage: node material-floor-gate.mjs <declare.json|->');
    process.exit(2);
  }
  let declare;
  try {
    declare = JSON.parse(arg === '-' ? readFileSync(0, 'utf8') : readFileSync(arg, 'utf8'));
  } catch (e) {
    console.error('input error: ' + e.message);
    process.exit(2);
  }
  const result = materialFloorGate(declare);
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.verdict === 'FAIL' ? 1 : 0);
}
