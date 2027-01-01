#!/usr/bin/env node
/**
 * verify.mjs — 验证通路单一入口 (spec/verification-pipeline.md).
 * 聚合既有门与案例库 rerun, 不重写已验证门.
 *
 *   node tools/verify.mjs --level smoke|standard|full
 *       [--set smoke|versus|heldout|mechanism|finished|system|history|all]
 *       [--case <id>] [--limit n] [--case-lib <path>] [--scores <file>]
 *       [--declare <file>] [--stats <file>] [--density <metrics.json>]
 *       [--lint <file>[,<file>...]] [--shot <shot.png> [--night]]
 *       [--entry <index.html>] [--bypass <shot.png>] [--manual <review.json>]
 *       [--fidelity <declare.json>] [--material <declare.json>]
 *       [--calibration <scores.json>]
 *       [--subject x0,y0,x1,y1] [--subject-waive <reason>]
 *       [--jobs n] [--cache|--no-cache]
 *       [--skip L2,L3 --skip-reason <text>] [--dry-run] [--out <dir>] [--json]
 *   node tools/verify.mjs declare <declare.md|declare.json> [--json]
 *   node tools/verify.mjs stats <stats.json> [--json]
 *   node tools/verify.mjs density <metrics.json> [--json]
 *   node tools/verify.mjs separation <shot.png> [--subject x0,y0,x1,y1]
 *       [--declare <file>] [--waive <reason>] [--json]
 *   node tools/verify.mjs binding <entry.html> <shot.png> [--query q] [--json]
 *   node tools/verify.mjs transfer <plan.json> <results.json>  # 陌生题首稿配对账，见 validation-protocol §11.1
 *   node tools/verify.mjs frozen-set <plan.json> [--exclusion hashes.json]
 *       [--prompts prompts.json --scan <dir>]  # 冻结集总门, spec/eval-freeze-four-arm-mechanisms.md §2
 *   node tools/verify.mjs four-arm <plan.json> <results.json>  # 四组对照总账, 同规格 §3
 *   node tools/verify.mjs ledger <ledger.json> [--json]
 *   node tools/verify.mjs budget <budget.json> [--json]
 *   node tools/verify.mjs assembly <declare.json> [entry.html] [--json]
 *   node tools/verify.mjs trigger <trigger-plan.json> [--json]
 *   node tools/verify.mjs self-test [--json]
 * 保真/材质/校准三声明门进 L1 聚合 (2026-12-21 根因: 三门
 * 不在单一入口, 跑不跑靠执行者记得): 输入来源 = 显式
 * --fidelity/--material/--calibration 文件 > --declare JSON
 * 对应段 (fidelity/items、material/pieces、calibration);
 * 给了 --declare 或 standard/full 却无输入记 UNVERIFIED/
 * PARTIAL 不假 PASS, smoke 无 declare 记 SKIPPED 不降级。
 * 组装率/检索入账同批: declare assembly{adaptersUsed,
 * handwritten}+specsRead[] 与 --entry 实际 import 机械对账
 * (声明用了却没 import = FAIL; assetRoute=hybrid 零组装
 * = FAIL; specsRead 指向不存在文件 = FAIL), 组装率只报告
 * 不设阈值 (无标定靶, 先入账后定标)。
 * ledger/budget: 入选双齐门与 D 列等预算账机械校验
 * (spec/validation-protocol.md §14; 旧口径 B 级转述/题材重构/
 * Lite 单帧效果结论/随手 bare 净增益均作废, 本门按新口径判).
 * trigger specLoad: spec 装载预算分层声明 (core 按原型/
 * primary 主 spec/onDemand 按需, 逐份字节实测, 超档位上限
 * 或必读缺失或与 specsRead 对不上 = FAIL; 无 specLoad 旧
 * plan 封顶 PARTIAL 不 FAIL, §14.7).
 *
 * 层级: L0 静态 / L1 机械门 / L2 复跑对照 / L3 独立评审 / L4 终判报告.
 * 报告 schema v1: items[] 每项 status PASS/FAIL/WARN/BLOCKED/
 * UNVERIFIED/SKIPPED/CACHED + 数值 + 证据路径 + 耗时.
 * 退出码: 0 PASS 或 WARN, 1 FAIL 或 PARTIAL, 2 BLOCKED 或用法/IO.
 * 跳层必须 --skip-reason 声明, 结论降 PARTIAL, 不冒充 PASS
 * (smoke 档 L3/人工看图本不在合同内, 声明 SKIPPED 不降级;
 * standard/full 人工项无 --manual 声明记 UNVERIFIED 占位).
 * density-gate 进 L1: 基线逐题指标来源 = --density 映射 >
 * registry densityMetrics > 案例目录 density.json > 基线图
 * pixel-assert 实测 edgeShare (仅此一项可实测, 其余缺失记
 * PARTIAL/UNVERIFIED 不缩分母, 不编造 parts/预算指标).
 * subject-separation-gate 进 L1: declared 主体框来源优先级 =
 * --subject 显式 > declare subjectBox (json 字段 / md 行) >
 * registry 逐题 subjectBox; 框为可选输入, 无框记 UNVERIFIED/
 * PARTIAL 不假 PASS (auto 估计封顶 WARN 不作正式判定, 不跑),
 * 有框真判 PASS/WARN/FAIL, --subject-waive 显式豁免记 WARN.
 * 零依赖 Node. 案例库不在包内: --case-lib 或默认研究目录探测,
 * 找不到时 L2 记 BLOCKED, L0/L1 照常.
 */
import { isDeepStrictEqual } from 'node:util';
import { binding } from '../adapters/rerun-protocol.mjs';
export { binding };
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  rmSync, statSync, writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const TOOLS = dirname(fileURLToPath(import.meta.url));
const ROOT = join(TOOLS, '..');
const argv = process.argv.slice(2);
const has = k => argv.includes(k);
const opt = (k, d = null) => {
  const i = argv.indexOf(k);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : d;
};
// 可重复/逗号分隔的多值参数 (如 --lint a.js --lint b.html,c.js)
const multiOpt = k => {
  const out = [];
  argv.forEach((a, i) => {
    if (a === k && argv[i + 1] && !argv[i + 1].startsWith('--'))
      out.push(...argv[i + 1].split(',').filter(Boolean));
  });
  return out;
};
const sha = buf => createHash('sha256').update(buf).digest('hex').slice(0, 16);
const now = () => Date.now();

function runNode(args, timeoutMs = 300000, env = process.env, input) {
  const t = now();
  const r = spawnSync(process.execPath, args,
    { env, input, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024 });
  return {
    code: r.status, ms: now() - t,
    out: (r.stdout || '') + (r.stderr || '') + (r.error?.message ?? ''),
    timedOut: !!(r.error && r.error.code === 'ETIMEDOUT'),
  };
}
function tail(text, n = 4) {
  return String(text || '').trim().split('\n').slice(-n).join(' | ').slice(0, 600);
}

/* ---------- 主体分离门 declared 框: 来源与校验 ---------- */
// 框是可选输入 (spec-first 声明, 紧贴主体): 优先级 --subject >
// declare subjectBox > registry 逐题 subjectBox. 无框不跑 auto
// 估计定论 (auto 可能选错主体, 门内封顶 WARN), verify 记
// UNVERIFIED/PARTIAL; 有框才真判. 豁免须显式理由, 记 WARN.
export function isSubjectBox(b) {
  return Array.isArray(b) && b.length === 4
    && b.every(v => typeof v === 'number' && Number.isFinite(v)
      && v >= 0 && v <= 1)
    && b[2] > b[0] && b[3] > b[1];
}
export function parseSubjectArg(s) {
  if (typeof s !== 'string') return null;
  const v = s.split(',').map(Number);
  return isSubjectBox(v) ? v : null;
}
// registry 逐题框字段: subjectBox | subject.box | rerun.subjectBox
export function caseSubjectBox(c) {
  const b = c?.subjectBox ?? c?.subject?.box ?? c?.rerun?.subjectBox ?? null;
  return b === null ? null : (isSubjectBox(b) ? b : 'invalid');
}
function runSeparation(shotPath, box, waive) {
  const args = [join(TOOLS, 'subject-separation-gate.mjs'), shotPath,
    '--subject', box.join(','), '--json'];
  if (waive) args.push('--waive', String(waive));
  const r = runNode(args, 60000);
  let parsed = null;
  try { parsed = JSON.parse(r.out); } catch { /* 下方按 exit 兜底 */ }
  // 无可解析 verdict = 门没跑起来/无输出 (如 Windows 入口判断
  // 失效 exit 0 空输出), 记 BLOCKED 不降 WARN 静默漏检.
  const verdict = parsed?.verdict || 'BLOCKED';
  const m = parsed?.metrics || {};
  return { verdict, code: r.code, ms: r.ms, metrics: parsed?.metrics ?? null,
    rows: parsed?.rows || [],
    tail: parsed
      ? `occ=${m.occupancy} eff=${m.effectiveShare} sepP75=${m.separationP75} ` +
        `boundP75=${m.boundaryP75}` +
        (parsed.rows?.some(x => x.verdict !== 'PASS')
          ? '; ' + parsed.rows.filter(x => x.verdict !== 'PASS')
            .map(x => `${x.verdict} ${x.name}`).join(', ') : '')
      : tail(r.out) };
}
// separation verdict -> verify item status (WAIVED 是显式豁免,
// 记 WARN 不计 PASS; PARTIAL 记 UNVERIFIED 降终判)
const separationStatus = v => v === 'PASS' ? 'PASS' : v === 'FAIL' ? 'FAIL'
  : v === 'BLOCKED' ? 'BLOCKED' : v === 'WARN' || v === 'WAIVED' ? 'WARN'
  : 'UNVERIFIED';

// lighting4 只映射有像素判据的字段，其余四维证据留给人工审计。
function lightingArgs(light, missing) {
  if (!light || typeof light !== 'object' || Array.isArray(light)) {
    missing.push('lighting4-invalid(object)');
    return [];
  }
  const { sceneClass, groundRoi, expectReflection, contacts } = light;
  const args = [];
  if (sceneClass === 'night' || sceneClass === 'bright')
    args.push('--scene', sceneClass);
  else if (sceneClass !== undefined && sceneClass !== 'day')
    missing.push('lighting4.sceneClass-invalid(night|bright|day)');
  if (groundRoi !== undefined) {
    if (isSubjectBox(groundRoi)) args.push('--ground-roi', groundRoi.join(','));
    else missing.push('lighting4.groundRoi-invalid([x0,y0,x1,y1])');
  }
  if (expectReflection === true && isSubjectBox(groundRoi))
    args.push('--expect-reflection');
  else if (expectReflection !== undefined && expectReflection !== false)
    missing.push('lighting4.expectReflection-invalid(boolean, true requires groundRoi)');
  if (contacts !== undefined && !Array.isArray(contacts))
    missing.push('lighting4.contacts-invalid(array)');
  else (contacts ?? []).forEach((c, i) => {
    if (!isSubjectBox(c?.box) || !Number.isFinite(c.groundY) ||
        c.groundY < 0 || c.groundY > 1 ||
        (c.shadow !== undefined && typeof c.shadow !== 'boolean'))
      missing.push(`lighting4.contacts[${i}]-invalid(box, groundY 0-1, shadow boolean)`);
    else args.push('--contact', `${c.box.join(',')}:${c.groundY}${c.shadow ? ':shadow' : ''}`);
  });
  return args;
}

/* ---------- declare 解析器: 靶值/预算/hero 色机器可读校验 ---------- */
// 接受 declare.md (散文+数值带) 与 declare.json (结构化, 优先).
// 必填: heroColor 或 noHero 理由, 性能预算档, 至少 3 个数值靶.
// 缺必填 = FAIL (形体门/预算门无据可依), 缺可选账 = WARN.
export function parseDeclare(text, isJson) {
  const d = { targets: {}, missing: [], warnings: [] };
  if (isJson) {
    let j;
    try { j = JSON.parse(text); } catch (e) {
      return { ok: false, missing: ['valid-json'], warnings: [String(e.message)], targets: {} };
    }
    d.heroColor = j.heroColor || j.hero?.color || null;
    d.noHero = j.noHero || j.hero?.noHero || null;
    d.heroWidth = j.heroWidth || j.hero?.width || null;
    d.heroShare = j.heroShare || j.hero?.share || null;
    d.budgetTier = j.budgetTier || j.budget?.tier || null;
    d.budgetTris = j.budgetTris || j.budget?.tris || null;
    d.budgetDraw = j.budgetDraw || j.budget?.drawCalls || null;
    if (j.lighting4 !== undefined)
      d.lightingArgs = lightingArgs(j.lighting4, d.missing);
    d.ambient = j.ambient ?? null;
    d.shadowWall = j.shadowWall ?? null;
    // 方向三字段 (1.5 段视觉设计, spec/visual-design.md §4)
    d.conceptId = j.conceptId ?? j.concept?.id ?? null;
    d.subjectBudget = j.subjectBudget ?? null;
    d.assetRoute = j.assetRoute ?? null;
    d.foregroundOk = j.foregroundOk ?? null;
    // 主体分离门 declared 框 (可选): subjectBox:[x0,y0,x1,y1]
    // 归一化紧贴主体, 或 subject:{box:[...]}; subjectWaive 豁免理由.
    d.subjectBox = j.subjectBox ?? j.subject?.box ?? j.subjectBbox ?? null;
    d.subjectWaive = j.subjectWaive ?? j.subject?.waive ?? null;
    // 组装率/检索账 (2026-12-21): assembly{adaptersUsed[],
    // handwritten[]} + specsRead[] 实际读入 spec 清单
    d.assembly = j.assembly ?? null;
    d.specsRead = j.specsRead ?? null;
    Object.assign(d.targets, j.targets || {});
    for (const k of ['meanLstar', 'neutral', 'hiSat', 'flat', 'darkBand', 'midBand'])
      if (j[k] !== undefined) d.targets[k] = j[k];
  } else {
    const heroM = text.match(/(?:主角色|hero[-\s]?colou?r|hero\s*色)[^\n#]{0,24}#?([0-9a-fA-F]{6})\b/i)
      || text.match(/\*\*([0-9a-fA-F]{6})\*\*/);
    d.heroColor = heroM ? heroM[1].toLowerCase() : null;
    d.noHero = /no-hero|无\s*hero|无主角/i.test(text) ? 'declared-in-text' : null;
    const band = (re) => {
      const m = text.match(re);
      return m ? [parseFloat(m[1]), parseFloat(m[2])] : null;
    };
    d.heroWidth = band(/bbox\s*宽带?\s*\**\s*([\d.]+)\s*[–—-]\s*([\d.]+)/i)
      || band(/hero[-\s]?width[^\d]{0,8}([\d.]+)\s*[–—-]\s*([\d.]+)/i);
    d.heroShare = band(/share\s*(?:带|band)?\s*\**\s*([\d.]+)\s*[–—-]\s*([\d.]+)/i);
    const tier = text.match(/预算[^\n]{0,16}(mobile-low|mobile-mid|mobile|desktop|hero)/i)
      || text.match(/(mobile-low|mobile-mid|mobile|desktop|hero)\s*(?:档|三角|tier)/i);
    d.budgetTier = tier ? tier[1].toLowerCase() : null;
    const tris = text.match(/三角\s*[≤<]?\s*([\d.]+)\s*M/i);
    d.budgetTris = tris ? Math.round(parseFloat(tris[1]) * 1e6) : null;
    const draw = text.match(/draw\s*(?:call)?s?\s*[≤<]?\s*(\d+)/i);
    d.budgetDraw = draw ? parseInt(draw[1], 10) : null;
    const amb = text.match(/ambient[^\d]{0,12}([\d.]+)\s*[–—-]\s*([\d.]+)/i);
    d.ambient = amb ? [parseFloat(amb[1]), parseFloat(amb[2])] : null;
    const sw = text.match(/阴影墙(?:占比)?[^\d]{0,10}([\d.]+)/);
    d.shadowWall = sw ? parseFloat(sw[1]) : null;
    const cid = text.match(/conceptId\s*[:：=]?\s*`?([\w.-]+)/i)
      || text.match(/胜案\s*[:：]?\s*`?([A-Za-z][\w.-]*)/);
    d.conceptId = cid ? cid[1] : null;
    const sb = text.match(/subjectBudget[^\n]{0,40}?(\d+)\s*[/、]\s*(\d+)\s*[/、]\s*(\d+)\s*[/、]\s*(\d+)\s*[/、]\s*(\d+)/i)
      || text.match(/主体(?:优先)?预算[^\n]{0,40}?(\d+)\s*[/、]\s*(\d+)\s*[/、]\s*(\d+)\s*[/、]\s*(\d+)\s*[/、]\s*(\d+)/);
    d.subjectBudget = sb ? sb.slice(1).map(Number) : null;
    const ar = text.match(/assetRoute\s*[:：=]?\s*`?(procedural|hybrid)/i)
      || text.match(/路线(?:声明)?\s*[:：]?\s*(纯程序化|混合资产)/);
    d.assetRoute = ar ? ({ '纯程序化': 'procedural', '混合资产': 'hybrid' }[ar[1]] || ar[1].toLowerCase()) : null;
    if (!d.assetRoute && /assetRoute\s*[:：=]?\s*`?[\w-]+/i.test(text))
      d.assetRoute = 'invalid-enum';
    const fg = text.match(/foregroundOk\s*[:：=]\s*([^\n]+)/i);
    d.foregroundOk = fg ? fg[1].trim() : null;
    // declare.md 主体框行: `subjectBox: 0.28,0.21,0.72,0.79`
    // (或 主体框: ...), 与 json subjectBox 同义; 豁免 subjectWaive: 理由.
    const sbx = text.match(/(?:subjectBox|主体框)\s*[:：=]\s*\[?\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
    d.subjectBox = sbx ? sbx.slice(1).map(Number) : null;
    if (!d.subjectBox && /(?:subjectBox|主体框)\s*[:：=]/i.test(text))
      d.subjectBox = 'invalid-format';
    const swv = text.match(/subjectWaive\s*[:：=]\s*([^\n]+)/i);
    d.subjectWaive = swv ? swv[1].trim() : null;
    // declare.md 组装/检索账行: adaptersUsed: a, b / handwritten: c
    // / specsRead: spec/x.md, spec/y.md (逗号或顿号分隔)
    const listLine = name => {
      const m = text.match(new RegExp(name + '\\s*[:：=]\\s*([^\\n]+)', 'i'));
      return m ? m[1].split(/[,、]/).map(s => s.trim().replace(/`/g, ''))
        .filter(Boolean) : null;
    };
    const au = listLine('adaptersUsed'), hw = listLine('handwritten');
    d.assembly = (au || hw)
      ? { adaptersUsed: au ?? [], handwritten: hw ?? null } : null;
    d.specsRead = listLine('specsRead');
    const t = d.targets;
    t.meanLstar = band(/meanLstar\s*([\d.]+)\s*[–—-]\s*([\d.]+)/i);
    t.neutral = band(/中性\s*([\d.]+)\s*[–—-]\s*([\d.]+)/);
    t.hiSat = band(/hiSat\s*([\d.]+)\s*[–—-]\s*([\d.]+)/i);
    const flat = text.match(/平涂\s*[≤<]\s*([\d.]+)/);
    t.flat = flat ? [0, parseFloat(flat[1])] : null;
    const dark = text.match(/暗带\s*[≤<]\s*([\d.]+)/);
    t.darkBand = dark ? [0, parseFloat(dark[1])] : null;
    const mid = text.match(/中带\s*[≥>]\s*([\d.]+)/);
    t.midBand = mid ? [parseFloat(mid[1]), 1] : null;
    for (const k of Object.keys(t)) if (!t[k]) delete t[k];
  }
  if (!d.heroColor && !d.noHero) d.missing.push('heroColor-or-noHero');
  if (d.heroColor && !/^[0-9a-f]{6}$/i.test(d.heroColor)) d.missing.push('heroColor-hex6');
  if (!d.budgetTier && !d.budgetTris) d.missing.push('budgetTier-or-budgetTris');
  if (Object.keys(d.targets).length < 3)
    d.missing.push(`numericTargets>=3(got ${Object.keys(d.targets).length})`);
  if (d.heroColor && !d.heroWidth && !d.heroShare)
    d.warnings.push('hero 占幅带未声明 (form 门只能测存在不能对靶)');
  // Numeric targets/bands must be finite and ordered; strings,
  // NaN/Infinity (JSON null), reversed bands are not targets.
  const bandOk = b => Array.isArray(b) && b.length === 2
    && b.every(v => typeof v === 'number' && Number.isFinite(v)) && b[0] <= b[1];
  for (const [k, v] of Object.entries(d.targets))
    if (!bandOk(v) && !(typeof v === 'number' && Number.isFinite(v)))
      d.missing.push(`target-${k}-invalid`);
  for (const k of ['heroWidth', 'heroShare', 'ambient'])
    if (d[k] !== null && d[k] !== undefined && !bandOk(d[k]))
      d.missing.push(`${k}-invalid-band`);
  if (d.budgetTier && !['mobile-low', 'mobile-mid', 'mobile', 'desktop', 'hero'].includes(d.budgetTier))
    d.missing.push('budgetTier-enum(mobile-low|mobile-mid|mobile|desktop|hero)');
  for (const k of ['budgetTris', 'budgetDraw'])
    if (d[k] !== null && d[k] !== undefined
        && (typeof d[k] !== 'number' || !Number.isFinite(d[k]) || d[k] <= 0))
      d.missing.push(`${k}-invalid`);
  // 方向三字段: 缺失 WARN (历史 declare 无此字段不追溯误杀),
  // 给了但枚举/份额非法则 FAIL/WARN (spec/visual-design.md §4,
  // spec/visual-reference-library.md §5).
  if (d.assetRoute && !['procedural', 'hybrid'].includes(d.assetRoute))
    d.missing.push('assetRoute-enum(procedural|hybrid)');
  const sbArr = Array.isArray(d.subjectBudget) ? d.subjectBudget
    : (d.subjectBudget && typeof d.subjectBudget === 'object'
      ? ['subject', 'lightMaterial', 'environment', 'dynamic', 'decoration']
        .map(k => d.subjectBudget[k]) : null);
  if (sbArr) {
    if (sbArr.length !== 5 || sbArr.some(v => typeof v !== 'number'
        || !Number.isFinite(v) || v < 0 || v > 100))
      d.missing.push('subjectBudget-invalid(5 shares 0-100)');
    else if (Math.abs(sbArr.reduce((a, b) => a + b, 0) - 100) > 1)
      d.warnings.push(`subjectBudget 五份额和=${sbArr.reduce((a, b) => a + b, 0)} 偏离 100 (visual-design §4)`);
    d.subjectBudget = sbArr;
  }
  const dirMissing = ['conceptId', 'subjectBudget', 'assetRoute']
    .filter(k => d[k] === null || d[k] === undefined);
  if (dirMissing.length)
    d.warnings.push(`方向三字段未声明: ${dirMissing.join('/')} (1.5 段视觉设计, visual-design §4; 历史 declare 不追溯)`);
  if (d.ambient === null || d.ambient === undefined)
    d.warnings.push('ambient/阴影墙账未声明 (first-draft §0 必跑项)');
  // 主体框可选: 缺失只 WARN (separation 记 UNVERIFIED/PARTIAL,
  // 历史 declare 不追溯 FAIL); 给了但非法则 FAIL (坏框不许静默
  // 降级成无框绕过分离门).
  if (d.subjectBox !== null && d.subjectBox !== undefined
      && !isSubjectBox(d.subjectBox))
    d.missing.push('subjectBox-invalid([x0,y0,x1,y1] 归一化 0-1 且 x1>x0,y1>y0)');
  else if (!d.subjectBox && !d.subjectWaive)
    d.warnings.push('subjectBox 主体框未声明 (separation 分离门记 UNVERIFIED/PARTIAL, 不假 PASS)');
  // 组装/检索账缺失只 WARN (历史 declare 不追溯 FAIL; L1
  // assembly-ledger 项记 UNVERIFIED/PARTIAL 进分母)
  if (!d.assembly)
    d.warnings.push('assembly 组装账未声明 (adaptersUsed/handwritten; 组装率未入账, 资产库用了几件不可知)');
  if (!Array.isArray(d.specsRead) || !d.specsRead.length)
    d.warnings.push('specsRead 检索账未声明 (实际读入 spec 清单; 漏读与缺陷无法对照)');
  d.ok = d.missing.length === 0;
  return d;
}

/* ---------- declare 预算 × stats 实测交叉核 (硬门) ---------- */
// Autonomous8 T3: declare tri<600k/draw<300, 实测 1.74M/604 仍
// 交付。档位顶之外 declare 自设顶同样是顶: 两者同场时逐项对账,
// 超 declare 顶 = FAIL 禁交付, 不许事后抬 declare 口径。declare
// 未给数值顶 (只有档名) 时本核不判 (perf 档位顶已判), 如实标注。
export function checkDeclareBudget(declare, stats) {
  const fails = [], judged = [];
  if (!declare || !stats) return { ok: true, fails, judged, note: 'declare/stats 未同场, 未交叉核' };
  for (const [label, cap, actual] of [
    ['tris', declare.budgetTris, stats.tris],
    ['drawCalls', declare.budgetDraw, stats.drawCalls]]) {
    if (typeof cap !== 'number' || typeof actual !== 'number') continue;
    judged.push(label);
    if (actual > cap)
      fails.push(`${label} 实测 ${actual} > declare 预算 ${cap} (超支禁交付: 砍资产/LOD/合并, 不抬 declare)`);
  }
  return { ok: fails.length === 0, fails, judged,
    note: judged.length ? `已对账 ${judged.join('/')}`
      : 'declare 无数值预算顶, 仅 perf 档位顶判' };
}

/* ---------- stats 来源校验: 自报不冒充实测 ---------- */
export function checkStats(j) {
  const missing = [], errors = [];
  if (!j || typeof j !== 'object' || Array.isArray(j))
    return { ok: false, missing: ['stats-object'], errors: ['stats must be an object'],
      provenance: null, kind: 'invalid', note: 'stats 不是对象' };
  for (const k of ['tier', 'tris', 'drawCalls'])
    if (j[k] === undefined) missing.push(k);
  if (j.tier !== undefined && !['mobile-low', 'mobile-mid', 'mobile', 'desktop', 'hero'].includes(j.tier))
    errors.push(`tier must be mobile-low|mobile-mid|mobile|desktop|hero, got ${JSON.stringify(j.tier)}`);
  for (const k of ['tris', 'drawCalls', 'texMB'])
    if (j[k] !== undefined
        && (typeof j[k] !== 'number' || !Number.isFinite(j[k]) || j[k] < 0))
      errors.push(`${k} must be a finite non-negative number, got ${JSON.stringify(j[k])}`);
  for (const k of ['tris', 'drawCalls'])
    if (j[k] !== undefined && !Number.isSafeInteger(j[k])) errors.push(k + ' must be a safe integer');
  // Provenance is an exact enum, never substring matching ('not
  // measured' must not read as measured). Measured additionally
  // binds collection evidence: structured provenance
  // {kind:'measured', method:'renderer.info'|'rerun-harness',
  //  evidence:'<path|hash|run-id>'} or top-level evidence field.
  const prov = j.provenance ?? j.measuredBy ?? j.source ?? null;
  const LEGACY_MEASURED = new Set([
    'renderer.info', 'rerun-harness', 'rerun', 'harness', 'rerun.statsmeasured', 'window.__worldforgestats', 'measured', '实测',
    'renderer.info measured via shot harness',
    'renderer.info measured by rerun harness']);
  const SELF = new Set(['self-reported', 'self', 'author', '自报', 'estimated', 'estimate']);
  let declared = null, evidence = null;
  if (prov && typeof prov === 'object') {
    if (prov.kind === 'measured'
        && ['renderer.info', 'rerun-harness'].includes(prov.method))
      declared = 'measured';
    else if (SELF.has(prov.kind)) declared = 'self-reported';
    else errors.push(`provenance object invalid: need {kind:'measured',method:'renderer.info'|'rerun-harness',evidence} or kind self-reported`);
    evidence = prov.evidence ?? null;
  } else if (typeof prov === 'string') {
    if (LEGACY_MEASURED.has(prov.trim().toLowerCase())) declared = 'measured';
    else if (SELF.has(prov.trim().toLowerCase())) declared = 'self-reported';
    else if (prov.trim().toLowerCase() === 'not measured') declared = 'self-reported';
    else errors.push(`provenance not in enum: ${JSON.stringify(prov)} (substring claims rejected)`);
  } else if (prov !== null) {
    errors.push(`provenance must be enum string or structured object, got ${JSON.stringify(prov)}`);
  }
  evidence = evidence ?? j.evidence ?? j.measuredEvidence ?? null;
  const hasEvidence = typeof evidence === 'string' && evidence.trim().length > 0;
  const kind = errors.length ? 'invalid'
    : declared === 'measured' && hasEvidence ? 'measured'
    : declared === 'measured' ? 'measured-declared-no-evidence'
    : 'self-reported';
  return {
    ok: missing.length === 0 && errors.length === 0,
    missing, errors, provenance: prov, evidence: hasEvidence ? evidence : null,
    kind,
    note: kind === 'measured' ? '实测来源与证据已声明，待本轮采集值核对'
      : kind === 'measured-declared-no-evidence'
        ? '声明实测但无采集证据 (evidence): 按未验证处理, perf 结论 UNVERIFIED'
        : kind === 'invalid' ? `stats 无效: ${errors.join('; ')}`
        : '无实测来源声明: 按自报处理, perf 结论 UNVERIFIED, 须 rerun statsMeasured 或 renderer.info 证据',
  };
}

/* ---------- density-gate 聚合: 指标来源诚实, 缺失不缩分母 ---------- */
// 指标分三类来源, 逐字段可指认: 声明指标 (registry densityMetrics /
// 案例目录 density.json / --density 显式文件, parts 预算等场景计数
// 只能来自声明, 截图测不出); 实测指标 (pixel-assert 对基线图/
// --shot 实测 edgeShare, 覆盖声明值防自报冒充, 差值记录在案);
// 缺失指标 (density-gate 记 SKIP -> PARTIAL, verify 记 UNVERIFIED).
const DENSITY_KEYS = ['parts', 'edgeShare', 'subjectShare',
  'gradientRatio', 'tris', 'trisCap', 'seamRatio'];
export function isDensityMetrics(j) {
  return !!j && typeof j === 'object' && !Array.isArray(j)
    && DENSITY_KEYS.some(k => j[k] !== undefined);
}
// --density 文件两种形态: 单场景 metrics 对象, 或逐题映射
// {cases:{<caseId>:metrics}} / 裸 {<caseId>:metrics}.
export function parseDensityFile(j) {
  // 空对象 = 全指标缺失, 按单场景 PARTIAL 处理, 不算形态无效
  if (j && typeof j === 'object' && !Array.isArray(j)
      && Object.keys(j).length === 0) return { kind: 'single', metrics: {} };
  if (isDensityMetrics(j)) return { kind: 'single', metrics: j };
  const map = j && typeof j === 'object' && !Array.isArray(j)
    ? (j.cases && typeof j.cases === 'object' ? j.cases : j) : null;
  if (map && Object.keys(map).length
      && Object.values(map).every(v => isDensityMetrics(v)))
    return { kind: 'map', cases: map };
  return { kind: 'invalid' };
}
function runDensity(metrics) {
  const dir = mkdtempSync(join(tmpdir(), 'wf-density-'));
  try {
    const p = join(dir, 'metrics.json');
    writeFileSync(p, JSON.stringify(metrics ?? {}));
    const r = runNode([join(TOOLS, 'density-gate.mjs'), p, '--json'], 60000);
    let parsed = null;
    try { parsed = JSON.parse(r.out); } catch { /* 下方按 exit 兜底 */ }
    const verdict = parsed?.verdict || 'BLOCKED'; // 无输出不假 PASS
    return { verdict, code: r.code, ms: r.ms,
      fails: parsed?.fails ?? null, warns: parsed?.warns ?? null,
      missing: parsed?.missing, invalid: parsed?.invalid, defects: parsed?.defects,
      skips: parsed?.skips ?? null, rows: parsed?.rows || [],
      tail: parsed ? parsed.rows.filter(x => x.verdict !== 'PASS')
        .map(x => `${x.verdict} ${x.name} ${x.detail}`).join('; ')
        : tail(r.out) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
// density verdict -> verify item status (PARTIAL 无对应 status,
// 记 UNVERIFIED 使终判降 PARTIAL, detail 保留 PARTIAL 字样)
const densityStatus = v => v === 'PASS' ? 'PASS' : v === 'WARN' ? 'WARN'
  : v === 'FAIL' ? 'FAIL' : v === 'BLOCKED' ? 'BLOCKED' : 'UNVERIFIED';
// 实测 edgeShare 覆盖声明值; 返回合并指标 + 来源注记
function mergeMeasuredEdge(declared, measuredEdge) {
  const m = { ...(declared || {}) };
  let note = null;
  if (typeof measuredEdge === 'number' && Number.isFinite(measuredEdge)) {
    if (typeof m.edgeShare === 'number'
        && Math.abs(m.edgeShare - measuredEdge) > 0.02)
      note = `edgeShare 声明 ${m.edgeShare} 与实测 ${measuredEdge} 差 >0.02, 以实测为准`;
    m.edgeShare = measuredEdge;
  }
  return { metrics: m, note };
}

/* ---------- 组装率/检索入账: 声明 × 实际 import 对账 ---------- */
// 病灶 (2026-12-21 根因): 145 个 adapter 最近完整实渲使用率
// 0/145, declare assetRoute 与实际 import 无人对账; 72 份
// spec 实际读了哪几份无账, 漏读与缺陷分不开。本核只做机械
// 对账: 声明 adaptersUsed 必须能在 entry 文本 import 里指认
// (basename 或全串), assetRoute=hybrid 零组装 FAIL,
// specsRead 必须指向包内真实文件。组装率 =
// adaptersUsed/(adaptersUsed+handwritten) 只报告不判阈值
// (无标定靶, 先入账积累分布再定标, 不编造及格线)。
export function extractImports(text) {
  const specs = new Set(), aliases = new Map();
  const source = String(text ?? '').replace(/<!--[\s\S]*?-->/g, '');
  const scripts = [...source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
  // 先跳过注释和普通字符串，只采集静态导入和字面量动态导入。
  const tokens = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\bimport\s*(?:\(\s*|[\w$*,{}\s]*?\bfrom\s*)?['"]([^'"\r\n]+)['"]/g;
  for (const [, attrs, body] of scripts.length ? scripts : [['', '', source]]) {
    if (/\btype\s*=\s*['"]?importmap\b/i.test(attrs)) {
      try {
        for (const [key, value] of Object.entries(JSON.parse(body).imports ?? {}))
          if (typeof value === 'string') aliases.set(key, value);
      } catch { /* 无效映射不作导入证据 */ }
      continue;
    }
    const src = attrs.match(/(?:^|\s)src\s*=\s*['"]([^'"]+)['"]/i);
    if (src) { specs.add(src[1]); continue; }
    for (const m of body.matchAll(tokens)) if (m[1]) specs.add(m[1]);
  }
  return [...specs].map(s => {
    if (aliases.has(s)) return aliases.get(s);
    const prefix = [...aliases.keys()].filter(k => k.endsWith('/') && s.startsWith(k))
      .sort((a, b) => b.length - a.length)[0];
    return prefix ? aliases.get(prefix) + s.slice(prefix.length) : s;
  });
}
const adapterId = s => String(s).split(/[?#]/)[0]
  .replace(/^.*\badapters\/(?:threejs\/)?/, '').replace(/\.m?js$/, '');
const matchesAdapter = (path, name) => {
  const id = adapterId(name), actual = adapterId(path);
  return id === actual || (!id.includes('/') && actual.endsWith('/' + id));
};
export function checkAssembly(input = {}, entryText = null,
    specExists = null) {
  const fails = [], warns = [], partials = [], notes = [];
  const asm = input.assembly ?? null;
  const used = Array.isArray(asm?.adaptersUsed) ? asm.adaptersUsed : null;
  const handwritten = Array.isArray(asm?.handwritten)
    ? asm.handwritten : null;
  if (!asm) {
    partials.push('assembly 未声明: 组装率未入账 (adaptersUsed/handwritten), 结论封顶 PARTIAL');
  } else if (!used) {
    fails.push('assembly.adaptersUsed 非数组: 组装账形态无效');
  } else {
    if (input.assetRoute === 'hybrid' && !used.length)
      fails.push('assetRoute=hybrid 但 adaptersUsed 为空: 声明混合资产路线却零组装 (资产库使用率 0 不许冒充 hybrid)');
    if (input.assetRoute === 'procedural' && used.length)
      warns.push(`assetRoute=procedural 但 adaptersUsed ${used.length} 件: 路线声明与组装账不一致, 改声明或改账`);
    if (!handwritten)
      partials.push('assembly.handwritten 未声明: 组装率分母不全 (手写系统清单), 结论封顶 PARTIAL');
  }
  let importedAdapters = [];
  if (entryText === null || entryText === undefined) {
    partials.push('无 --entry: adaptersUsed 与实际 import 未对账, 结论封顶 PARTIAL');
  } else {
    importedAdapters = extractImports(entryText)
      .filter(s => s.includes('adapters/'));
    if (used) {
      const matched = new Set();
      for (const u of used) {
        const path = importedAdapters.find(p => matchesAdapter(p, u));
        if (!path)
          fails.push(`adaptersUsed 声明 ${u} 但 entry import 无此件: 声明组装未兑现`);
        else if (matched.has(adapterId(path)))
          fails.push(`adaptersUsed 重复计入 ${u}`);
        else matched.add(adapterId(path));
      }
      const undeclared = importedAdapters.filter(s => !matched.has(adapterId(s)));
      if (undeclared.length)
        warns.push(`entry 实际 import adapter 未入账: ${undeclared.join(', ')} (组装账不全)`);
    }
  }
  const specsRead = input.specsRead ?? null;
  if (!Array.isArray(specsRead) || !specsRead.length) {
    partials.push('specsRead 未声明: 实际读入 spec 清单未入账 (检索精度无数据), 结论封顶 PARTIAL');
  } else {
    if (new Set(specsRead).size !== specsRead.length)
      warns.push('specsRead 有重复条目: 检索账去重后再报');
    if (specExists) {
      for (const p of specsRead)
        if (!specExists(p))
          fails.push(`specsRead 指向不存在文件 ${p}: 检索账造假或路径错 (读没读先能指认)`);
    }
    notes.push(`specsRead ${specsRead.length} 份`);
  }
  const assemblyRate = used && handwritten
    && (used.length + handwritten.length) > 0
    ? +(used.length / (used.length + handwritten.length)).toFixed(3)
    : null;
  if (assemblyRate !== null)
    notes.push(`组装率 ${used.length}/${used.length + handwritten.length}=${assemblyRate} (只报告不判阈值)`);
  const verdict = fails.length ? 'FAIL' : partials.length ? 'PARTIAL'
    : warns.length ? 'WARN' : 'PASS';
  return { verdict, ok: verdict !== 'FAIL', assemblyRate,
    adaptersUsed: used, handwritten, importedAdapters,
    specsRead, fails, warns, partials, notes };
}
// 包内路径存在性 (specsRead 对账): 只许包内相对路径
function packageFileExists(p) {
  if (typeof p !== 'string' || p.includes('..')) return false;
  const abs = resolve(ROOT, p);
  return abs.startsWith(resolve(ROOT)) && existsSync(abs);
}

/* ---------- 三声明门聚合: 子进程跑既有门, 不重写判定 ---------- */
function runGateJson(toolFile, obj) {
  const dir = mkdtempSync(join(tmpdir(), 'wf-gate-'));
  try {
    const p = join(dir, 'input.json');
    writeFileSync(p, JSON.stringify(obj ?? {}));
    const r = runNode([join(TOOLS, toolFile), p, '--json'], 60000);
    let parsed = null;
    try { parsed = JSON.parse(r.out); } catch { /* exit 兜底 */ }
    // 无可解析 verdict (门无输出 exit 0 等) = BLOCKED, 不降 WARN.
    const verdict = parsed?.verdict || 'BLOCKED';
    const bad = parsed
      ? [...(parsed.fails || []), ...(parsed.partials || [])]
      : [];
    return { verdict, code: r.code, ms: r.ms, result: parsed,
      tail: parsed
        ? `${verdict}${bad.length ? ': ' + bad.slice(0, 4).join('; ') : ''}`
          + `${parsed.warns?.length ? '; WARN ' + parsed.warns.slice(0, 2).join('; ') : ''}`
        : tail(r.out) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const gateVerdictStatus = v => v === 'PASS' ? 'PASS' : v === 'WARN' ? 'WARN'
  : v === 'FAIL' ? 'FAIL' : v === 'BLOCKED' ? 'BLOCKED' : 'UNVERIFIED';

/* ---------- 人工项声明校验: 判断人工, 完整性机械 ---------- */
// 亲眼看图/灰模剪影/构图/主体可读不能机械化; --manual review.json
// 只机械校验声明完整性: reviewer、frames (路径存在或 sha256)、
// checks 四项 pass/fail 齐全。缺项 UNVERIFIED, 任一 fail 即 FAIL,
// 齐全 pass 也只证明「声明完整」, 不证明判断正确。
export const MANUAL_CHECKS = ['eyeball', 'silhouette', 'composition', 'legibility'];
export function validateManual(j) {
  const missing = [], failed = [];
  if (!j || typeof j !== 'object' || Array.isArray(j))
    return { ok: false, missing: ['manual-object'], failed };
  if (typeof j.reviewer !== 'string' || !j.reviewer.trim())
    missing.push('reviewer');
  const frames = Array.isArray(j.frames) ? j.frames : [];
  if (!frames.length) missing.push('frames>=1');
  for (const f of frames) {
    const p = typeof f === 'string' ? f : f?.path;
    const h = typeof f === 'object' ? f?.sha256 : null;
    if (p && existsSync(p)) continue;
    if (typeof h === 'string' && /^[0-9a-f]{64}$/i.test(h)) continue;
    missing.push(`frame-unresolvable:${p || JSON.stringify(f)}`);
  }
  const checks = (j.checks && typeof j.checks === 'object') ? j.checks : {};
  for (const k of MANUAL_CHECKS) {
    const v = checks[k];
    const verdict = typeof v === 'string' ? v : v?.verdict;
    if (verdict === 'pass') continue;
    if (verdict === 'fail') failed.push(k);
    else missing.push(`checks.${k}(pass|fail)`);
  }
  return { ok: missing.length === 0 && failed.length === 0, missing, failed };
}

/* ---------- 入选双齐门 + D 列等预算账 (validation §14) ---------- */
// 纯核: 输入为台账/预算账 JSON 对象, 输出 verdict+errors+warnings.
// 本门只查字段/枚举/窗口/等额等机械事实, 不查 prompt 是否真的
// 逐字、演示是否真的最终效果——那靠入账时的人工核实与证据链接,
// 机械门保证的是「没核实/没声明的进不了分母」.
export const DEMO_KINDS = ['video', 'screenshot', 'playable', 'renders'];
export const DATE_SOURCES = ['original-post', 'repo-commit',
  'author-page', 'publisher-page'];
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const nonEmpty = v => typeof v === 'string' && v.trim().length > 0;
function parseDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime())
    || d.toISOString().slice(0, 10) !== s ? null : s;
}

// 入选清单校验: prompt 逐字 + 最终效果演示双齐、日期逐个核实且
// 落冻结窗口、自包含 (外部输入须声明降级)、画面/世界域、
// 完整流程实渲档 (effect 结论只认 full, Lite 单帧作废).
export function validateCaseLedger(j) {
  const errors = [], warnings = [];
  if (!isObj(j)) return { ok: false, verdict: 'FAIL',
    errors: ['ledger-object'], warnings, selected: 0, rejected: 0 };
  const plan = isObj(j.plan) ? j.plan : {};
  if (!Number.isInteger(plan.targetN) || plan.targetN < 1)
    errors.push('plan.targetN(>=1 整数)');
  const win = isObj(plan.window) ? plan.window : {};
  const from = parseDate(win.from), to = parseDate(win.to);
  if (!from || !to || from > to)
    errors.push('plan.window{from,to}(YYYY-MM-DD 且 from<=to, 开跑前冻结)');
  const claim = plan.claim ?? 'effect';
  if (!['effect', 'process-only'].includes(claim))
    errors.push('plan.claim(effect|process-only)');
  if (!['full', 'lite-software-single-frame'].includes(plan.renderTier))
    errors.push('plan.renderTier(full|lite-software-single-frame)');
  else if (claim === 'effect' && plan.renderTier !== 'full')
    errors.push('render-tier-not-full: Lite/软件单帧不得作效果结论 (§14.1)');
  else if (plan.renderTier !== 'full')
    warnings.push('lite-tier-process-only: 只证流程完整性, 结论 PARTIAL');
  const cases = Array.isArray(j.cases) ? j.cases : null;
  if (!cases || !cases.length) errors.push('cases>=1');
  const seen = new Set();
  let selected = 0, rejected = 0;
  for (const c of cases ?? []) {
    const id = nonEmpty(c?.id) ? c.id : '(no-id)';
    if (!nonEmpty(c?.id)) { errors.push('case.id'); continue; }
    if (seen.has(c.id)) errors.push(`${id}: duplicate-id (同作品只计一题)`);
    seen.add(c.id);
    if (c.status === 'rejected') {
      rejected++;
      if (!nonEmpty(c.rejectReason))
        errors.push(`${id}: rejectReason (淘汰也记分母, 理由必填)`);
      continue;
    }
    if (c.status !== 'selected') {
      errors.push(`${id}: status(selected|rejected)`); continue;
    }
    selected++;
    for (const f of ['title', 'author', 'sourceUrl', 'attributionEvidence'])
      if (!nonEmpty(c[f])) errors.push(`${id}: ${f}`);
    // prompt 双齐之一: 逐字标记, 重构/转述/英译一律不入选
    if (c.promptKind !== 'verbatim')
      errors.push(`${id}: promptKind=${c.promptKind ?? '(缺)'} 非 verbatim`
        + ' (重构/转述/翻译作废, §14.1)');
    if (!nonEmpty(c.promptEvidence))
      errors.push(`${id}: promptEvidence (逐字证据出处)`);
    const hasText = nonEmpty(c.promptText);
    const hasRef = nonEmpty(c.promptRef)
      && typeof c.promptSha256 === 'string'
      && /^[0-9a-f]{64}$/i.test(c.promptSha256);
    if (!hasText && !hasRef)
      errors.push(`${id}: promptText 或 promptRef+promptSha256(64hex)`);
    // 演示双齐之二: 最终效果演示类型+引用
    if (!DEMO_KINDS.includes(c.demoKind))
      errors.push(`${id}: demoKind(${DEMO_KINDS.join('|')})`);
    if (!nonEmpty(c.demoRef)) errors.push(`${id}: demoRef (演示证据引用)`);
    // 日期核实: 逐个核实 + 来源非索引 + 落冻结窗口
    const pub = parseDate(c.publishedDate);
    if (!pub) errors.push(`${id}: publishedDate(YYYY-MM-DD 真日期)`);
    else if (from && to && (pub < from || pub > to))
      errors.push(`${id}: publishedDate ${pub} 在冻结窗口外`
        + ` [${from},${to}] (窗口外不得冒充, 扩窗须重新冻结)`);
    if (c.dateVerified !== true)
      errors.push(`${id}: dateVerified!=true (日期须逐个核实)`);
    if (!DATE_SOURCES.includes(c.dateSource))
      errors.push(`${id}: dateSource(${DATE_SOURCES.join('|')};`
        + ' 索引日期不算核实)');
    if (c.domain !== 'visual-world')
      errors.push(`${id}: domain=visual-world (画面/世界类适用域)`);
    const ext = Array.isArray(c.externalInputs) ? c.externalInputs : null;
    if (ext === null) errors.push(`${id}: externalInputs[] (无则空数组)`);
    else if (ext.length && !nonEmpty(c.degradationDeclared))
      errors.push(`${id}: 外部输入 ${ext.join(',')} 未声明降级`
        + ' (bare/skill 须同输入复现)');
    else if (ext.length)
      warnings.push(`${id}: 外部输入降级已声明: ${c.degradationDeclared}`);
    if (c.runTier !== undefined && c.runTier !== plan.renderTier)
      errors.push(`${id}: runTier=${c.runTier} 与 plan.renderTier`
        + `=${plan.renderTier} 不一致 (档位混比作废)`);
    if (c.caveats !== undefined && !Array.isArray(c.caveats))
      errors.push(`${id}: caveats[]`);
    for (const cv of Array.isArray(c.caveats) ? c.caveats : [])
      warnings.push(`${id}: caveat: ${cv}`);
  }
  let verdict = errors.length ? 'FAIL' : 'PASS';
  if (verdict === 'PASS' && selected < plan.targetN) {
    verdict = 'PARTIAL';
    warnings.push(`入选 ${selected} < targetN ${plan.targetN}:`
      + ' 缺口如实报, 不降入选条件凑数');
  }
  if (verdict === 'PASS' && plan.renderTier !== 'full')
    verdict = 'PARTIAL';
  return { ok: verdict === 'PASS', verdict, errors, warnings,
    selected, rejected, targetN: plan.targetN ?? null,
    claim, renderTier: plan.renderTier ?? null };
}


/* ---------- 技能触发预检 (2026-12-21 今日10例复盘) ----------
 * 病灶: 批量测试以 PIL 软件单帧手写10题, 零 declare/灰模/候选/
 * adapter/门禁, 却标 skill 臂——技能根本没被触发, 测的是
 * 执行者记忆里的启发式。开跑前 trigger plan 机械预检:
 * 档位/段/候选/管线/组装/检索/门禁计划不齐不许开跑;
 * 软件2D单帧或零组装只能标 skill-heuristics-lite 且
 * claim=process-only, 标 skill 作效果结论直接 FAIL。 */
export const TRIGGER_STAGES = ['1','1.5','1.6','2','3','4','5','6','7','8','9','10','11'];

/* ---------- spec 预算装载 (validation §14.7, 2026-12-21) ----------
 * 病灶: 72 份 spec 共 1,721,524B (2026-12-21 实测) 装不进
 * 单次执行, 库存≠脑中知识; specsRead 只记读了哪几份, 无
 * 装载预算则「全读」与「没读」都无账。trigger plan 增
 * specLoad 分层声明: core 必读核心 (按原型定集) / primary
 * 题材主 spec / onDemand 按需 (逐份 reason), 每份按整份
 * 文件字节实测计账 (节选也按整份计, 防低报), totalBytes
 * 声明须等于实测和, budgetBytes 不得超档位上限 (自抬上限
 * 无效, 升档或减装载)。上限 tuned 起始档, 依据实测分布:
 * 画面类 core 四份 109,272B, 单份最大 77,099B
 * (color-and-light), 中位 18,184B; Lite 192KiB 容 core+
 * 最大主 spec (186,371B), Standard 256KiB 再容约 3 份
 * 中位按需, Pro 384KiB 容双大主 spec+按需。字节≠token,
 * 上限是装载纪律不是上下文保证, 宿主上下文更小时在
 * budgetBytes 自设更低值。装载清单与 specsRead 双向对账:
 * 用了没装 / 装了没入 specsRead 均 FAIL。无 specLoad 的
 * 旧 plan 向后兼容: 不 FAIL, 但封顶 PARTIAL (effect 结论
 * 须有 specLoad 才许 PASS)。门只查声明×文件字节×清单
 * 一致, 不证明真读入上下文或读懂 (证据边界 §14.7)。 */
export const SPEC_LOAD_TIER_CAPS = { Lite: 192*1024,
  Standard: 256*1024, Pro: 384*1024 };
export const SPEC_LOAD_PROTOTYPES = ['spatial','static','playable',
  'film','system-sim','av','compare','tooling','research'];
const SPEC_LOAD_VISUAL_CORE = ['spec/routing.md',
  'spec/visual-design.md','spec/object-analysis.md',
  'spec/render-quality.md'];
export function specLoadCoreFor(prototype) {
  // 原型 core 集随 routing 启用阶段表: 无画面原型 1.5/1.6/6
  // 段不适用, 视觉四份不强制; 未声明原型默认画面类 (旧 plan
  // 兼容, 与既有 specsRead 必读四份口径一致)。
  if (['system-sim','av'].includes(prototype))
    return ['spec/routing.md','spec/scene-representation.md',
      'spec/validation-protocol.md'];
  if (['compare','tooling','research'].includes(prototype))
    return ['spec/routing.md','spec/validation-protocol.md'];
  return [...SPEC_LOAD_VISUAL_CORE];
}
function packageFileBytes(p) {
  if (!packageFileExists(p)) return null;
  try { const s = statSync(resolve(ROOT, p));
    return s.isFile() ? s.size : null; } catch { return null; }
}
export function validateSpecLoad(j, specsRead) {
  const errors = [], warnings = [];
  const claim = j.claim ?? 'effect';
  const sl = j.specLoad;
  if (sl === undefined || sl === null) {
    warnings.push('specLoad 未声明: 装载预算未入账 (旧 plan 兼容不 FAIL, '
      + '结论封顶 PARTIAL; effect 结论须补 specLoad 分层清单+字节+上限, §14.7)');
    return { errors, warnings, partial: true, summary: null };
  }
  if (!isObj(sl)) {
    errors.push('specLoad{core[],primary[],onDemand[],totalBytes,budgetBytes}');
    return { errors, warnings, partial: false, summary: null };
  }
  if (!SPEC_LOAD_PROTOTYPES.includes(j.prototype))
    errors.push(`prototype(${SPEC_LOAD_PROTOTYPES.join('|')})`
      + ' specLoad 分层必填 (core 集按原型定)');
  const layers = {};
  for (const layer of ['core','primary','onDemand']) {
    if (!Array.isArray(sl[layer])) {
      errors.push(`specLoad.${layer}[] (分层清单必填, 无则空数组)`);
      layers[layer] = [];
    } else layers[layer] = sl[layer];
  }
  if (!layers.primary.length && claim === 'effect')
    errors.push('specLoad.primary>=1: 题材主 spec 未装载'
      + ' (SKILL §8 路由表主 spec, effect 结论必填)');
  const entries = [], seen = new Set();
  const layerBytes = { core: 0, primary: 0, onDemand: 0 };
  for (const layer of ['core','primary','onDemand']) {
    for (const raw of layers[layer]) {
      const p = typeof raw === 'string' ? raw : raw?.path;
      if (!nonEmpty(p)) {
        errors.push(`specLoad.${layer} 条目须路径字符串或 {path,reason}`);
        continue;
      }
      if (seen.has(p)) errors.push(`specLoad 重复装载 ${p} (跨层去重)`);
      seen.add(p);
      if (p !== 'SKILL.md' && !/^(spec|catalog)\/[^/]+\.md$/.test(p))
        errors.push(`specLoad 只计 spec/catalog/SKILL.md: ${p}`);
      if (layer === 'onDemand' && !nonEmpty(raw?.reason))
        errors.push(`specLoad.onDemand ${p} 缺 reason (按需装载须声明用途)`);
      const bytes = packageFileBytes(p);
      if (bytes === null) {
        errors.push(`specLoad 不存在 ${p} (装载账造假或路径错)`);
        continue;
      }
      if (isObj(raw) && raw.bytes !== undefined && raw.bytes !== bytes)
        errors.push(`specLoad ${p} 声明 ${raw.bytes}B != 实测 ${bytes}B`
          + ' (逐份字节以文件实测为准)');
      entries.push({ path: p, layer, bytes });
      layerBytes[layer] += bytes;
    }
  }
  const coreReq = specLoadCoreFor(j.prototype);
  const coreSet = new Set(entries.filter(e => e.layer === 'core')
    .map(e => e.path));
  for (const must of coreReq)
    if (!coreSet.has(must))
      errors.push(`specLoad.core 缺 ${must} (必读核心缺失, 原型 ${j.prototype ?? '默认画面类'})`);
  for (const p of coreSet)
    if (!coreReq.includes(p))
      warnings.push(`specLoad.core 非必读 ${p}: 移 primary/onDemand 分层更准`);
  const measured = entries.reduce((a, e) => a + e.bytes, 0);
  const tierCap = SPEC_LOAD_TIER_CAPS[j.tier] ?? null;
  if (!Number.isInteger(sl.budgetBytes) || sl.budgetBytes <= 0)
    errors.push('specLoad.budgetBytes(>0 整数, 装载预算上限必填)');
  else if (tierCap !== null && sl.budgetBytes > tierCap)
    errors.push(`specLoad.budgetBytes ${sl.budgetBytes} 超 ${j.tier} 档上限`
      + ` ${tierCap} (自抬上限无效, 升档或减装载)`);
  if (!Number.isInteger(sl.totalBytes) || sl.totalBytes < 0)
    errors.push('specLoad.totalBytes(>=0 整数, 清单总字节必填)');
  else if (sl.totalBytes !== measured)
    errors.push(`specLoad.totalBytes 声明 ${sl.totalBytes} != 实测 ${measured}`
      + ' (逐份字节见 summary.entries, 改声明或改清单)');
  if (Number.isInteger(sl.budgetBytes) && measured > sl.budgetBytes)
    errors.push(`specLoad 超预算: 实测 ${measured}B > budgetBytes`
      + ` ${sl.budgetBytes}B (减 onDemand/换主 spec/升档, 不抬上限)`);
  // 双向对账: specsRead (计划/实际读入) × 装载清单
  const readSet = new Set(Array.isArray(specsRead) ? specsRead : []);
  for (const p of readSet)
    if (!seen.has(p))
      errors.push(`用了没装: specsRead ${p} 不在 specLoad 清单 (装载账不全)`);
  for (const p of seen)
    if (!readSet.has(p))
      errors.push(`装了不用: specLoad ${p} 不在 specsRead (装载未入检索账)`);
  const summary = { prototype: j.prototype ?? null,
    coreBytes: layerBytes.core, primaryBytes: layerBytes.primary,
    onDemandBytes: layerBytes.onDemand, totalBytes: measured,
    budgetBytes: sl.budgetBytes ?? null, tierCap, entries };
  return { errors, warnings, partial: false, summary };
}
export function validateTriggerPlan(j) {
  const errors=[], warnings=[];
  if (!isObj(j)) return {ok:false,verdict:'FAIL',errors:['trigger-plan-object'],warnings,utilization:0,specLoad:null};
  const tier=j.tier, claim=j.claim??'effect';
  if (!['Lite','Standard','Pro'].includes(tier)) errors.push('tier(Lite|Standard|Pro)');
  if (!['effect','process-only'].includes(claim)) errors.push('claim(effect|process-only)');
  if (claim==='effect' && tier==='Lite')
    errors.push('lite-effect-claim: Lite 结论不对外宣称效果, 升 Standard 或 claim=process-only');
  const pipe=j.renderPipeline;
  const software2d=['pil-2d','software-2d','software-single-frame','canvas-2d-handwritten'].includes(pipe);
  if (!nonEmpty(pipe)) errors.push('renderPipeline (threejs|engine|pil-2d|...)');
  if (software2d && claim==='effect')
    errors.push('software-2d-effect-claim: 软件2D单帧不是技能实渲, 不得作效果结论');
  const adapters=Array.isArray(j.adaptersPlanned)?j.adaptersPlanned:[];
  if (software2d && j.armLabel==='skill')
    errors.push('arm-label-skill-on-software-2d: 只能标 skill-heuristics-lite');
  if (!adapters.length && claim==='effect' && !nonEmpty(j.zeroAssemblyReason))
    errors.push('zero-assembly-effect-claim: 零组装须 zeroAssemblyReason 或降 process-only');
  if (!adapters.length && j.armLabel==='skill' && claim==='effect')
    errors.push('arm-label-skill-zero-assembly: 零组装手写不得标 skill 效果臂');
  const stages=new Set((Array.isArray(j.stagesPlanned)?j.stagesPlanned:[]).map(String));
  const required = tier==='Lite'
    ? ['1','1.5','1.6','2','3','5','6','7','8','11'] : TRIGGER_STAGES;
  const missing=required.filter(x=>!stages.has(x));
  if (missing.length) errors.push(`stages-missing:${missing.join(',')} (${tier} 必备段未计划)`);
  const minC = tier==='Lite'?1:3, minV = tier==='Lite'?1:3;
  if (!(j.concepts>=minC)) errors.push(`concepts>=${minC} (${tier} 概念案)`);
  if (!(j.variants>=minV)) errors.push(`variants>=${minV} (${tier} 变体候选)`);
  if (j.prototype!==undefined && !SPEC_LOAD_PROTOTYPES.includes(j.prototype))
    errors.push(`prototype(${SPEC_LOAD_PROTOTYPES.join('|')})`);
  const specs=Array.isArray(j.specsRead)?j.specsRead:[];
  for (const must of specLoadCoreFor(j.prototype))
    if (!specs.includes(must)) errors.push(`specsRead 缺 ${must} (检索未入账)`);
  for (const sp of specs) if (!packageFileExists(sp)) errors.push(`specsRead 不存在 ${sp}`);
  const load=validateSpecLoad(j,specs);
  errors.push(...load.errors); warnings.push(...load.warnings);
  const gates=new Set(Array.isArray(j.gatesPlanned)?j.gatesPlanned:[]);
  for (const g of ['prompt-fidelity','material-floor','frame','verify'])
    if (!gates.has(g)) errors.push(`gatesPlanned 缺 ${g}`);
  if (j.representation==='side-2d' && claim==='effect' && !nonEmpty(j.styleReason))
    errors.push('side-2d-no-style-reason: 空间类默认3D, 平面须 styleReason');
  const utilization = Math.round(100*(required.length-missing.length)/required.length)/100;
  if (software2d) warnings.push('software-2d: 只证启发式构成, 材质/光照/纵深不可比');
  const verdict=errors.length?'FAIL'
    :(claim==='process-only'||software2d||load.partial?'PARTIAL':'PASS');
  return {ok:verdict==='PASS',verdict,errors,warnings,tier:tier??null,claim,
    prototype:j.prototype??null,
    renderPipeline:pipe??null,adaptersPlanned:adapters.length,
    specsRead:specs.length,utilization,specLoad:load.summary};
}

// D 列等预算账校验: skill 臂与等预算 bare 臂 (D) 上限四字段
// (轮次/候选/时间/token) 逐项等额, 实耗不超上限, D 未用满
// 轮次须声明停止理由 (防投入不对称复发). 带 scores 时算胜率
// 单列与净增益判读 (Δnet=skill−D; Δgross=skill−随手 bare
// 只报不判). 本核判读只覆盖预算+分数两项, 入选门与 full 档
// 另由 validateCaseLedger 判, 全判据见 §14.3.
export const BUDGET_FIELDS = ['rounds', 'candidates', 'timeMin', 'tokens'];
export function validateBudgetLedger(j) {
  const errors = [], warnings = [];
  if (!isObj(j)) return { ok: false, verdict: 'FAIL',
    errors: ['budget-object'], warnings };
  const caps = isObj(j.plan?.caps) ? j.plan.caps : {};
  for (const f of BUDGET_FIELDS) {
    const v = caps[f];
    if (!Number.isFinite(v) || v <= 0)
      errors.push(`plan.caps.${f}(>0 数值, 两臂共享上限)`);
    else if ((f === 'rounds' || f === 'candidates')
        && !Number.isInteger(v))
      errors.push(`plan.caps.${f}(整数)`);
  }
  const cases = Array.isArray(j.cases) ? j.cases : null;
  if (!cases || !cases.length) errors.push('cases>=1');
  const seen = new Set();
  for (const c of cases ?? []) {
    const id = nonEmpty(c?.id) ? c.id : '(no-id)';
    if (!nonEmpty(c?.id)) { errors.push('case.id'); continue; }
    if (seen.has(c.id)) errors.push(`${id}: duplicate-id`);
    seen.add(c.id);
    const arms = isObj(c.arms) ? c.arms : {};
    for (const arm of ['skill', 'bareEqual']) {
      const a = arms[arm];
      if (!isObj(a)) { errors.push(`${id}: arms.${arm} 缺失`); continue; }
      if (a.caps !== undefined)
        for (const f of BUDGET_FIELDS)
          if (a.caps?.[f] !== caps[f])
            errors.push(`${id}: arms.${arm}.caps.${f}=${a.caps?.[f]}`
              + ` 与共享上限 ${caps[f]} 不等额 (等预算判据)`);
      const spent = isObj(a.spent) ? a.spent : {};
      for (const f of BUDGET_FIELDS) {
        const v = spent[f];
        if (!Number.isFinite(v) || v < 0)
          errors.push(`${id}: arms.${arm}.spent.${f}(>=0 数值, 实耗必填)`);
        else if (Number.isFinite(caps[f]) && v > caps[f])
          errors.push(`${id}: arms.${arm}.spent.${f}=${v}`
            + ` 超上限 ${caps[f]}`);
        else if ((f === 'rounds' || f === 'candidates')
            && !Number.isInteger(v))
          errors.push(`${id}: arms.${arm}.spent.${f}(整数)`);
      }
      if (arm === 'bareEqual'
          && Number.isFinite(spent.rounds)
          && Number.isFinite(caps.rounds)
          && spent.rounds < caps.rounds
          && !nonEmpty(a.stopReason))
        errors.push(`${id}: D 列未用满轮次 (${spent.rounds}/${caps.rounds})`
          + ' 且无 stopReason (收敛/预算耗尽须声明, 否则投入不对称不可判)');
    }
    const s = arms.skill?.spent, d = arms.bareEqual?.spent;
    if (isObj(s) && isObj(d))
      for (const f of ['tokens', 'timeMin'])
        if (Number.isFinite(s[f]) && Number.isFinite(d[f])
            && s[f] > 0 && d[f] < 0.5 * s[f])
          warnings.push(`${id}: D 列实耗 ${f}=${d[f]} 不足 skill 臂`
            + ` ${s[f]} 的一半, 判读须带 stopReason 声明`);
  }
  // 分数: 胜率单列 + 净增益判读 (可选段, 给了就全分母)
  let scoring = null;
  if (j.scores !== undefined) {
    const scores = Array.isArray(j.scores) ? j.scores : [];
    const byId = new Map(scores.map(x => [x?.id, x]));
    for (const id of seen)
      if (!byId.has(id))
        errors.push(`scores 缺 ${id} (分母全记录, 不挑题)`);
    const tally = key => {
      let win = 0, draw = 0, loss = 0, sum = 0, n = 0;
      const disasters = [];
      for (const x of scores) {
        if (!Number.isFinite(x?.skill) || !Number.isFinite(x?.[key]))
          continue;
        const d = x.skill - x[key];
        sum += d; n++;
        if (d > 0) win++; else if (d < 0) loss++; else draw++;
        if (key === 'bareEqual' && d <= -0.5) disasters.push(x.id);
      }
      return n ? { win, draw, loss, n, winRate: win / n,
        meanDelta: sum / n, disasters } : null;
    };
    for (const x of scores)
      if (!Number.isFinite(x?.skill) || !Number.isFinite(x?.bareEqual))
        errors.push(`scores.${x?.id}: skill/bareEqual 分数必填`);
    const vsEqual = tally('bareEqual');
    const vsCasual = tally('bareCasual');
    const reasons = [];
    if (vsEqual) {
      if (!(vsEqual.meanDelta > 0))
        reasons.push(`Δnet=${vsEqual.meanDelta.toFixed(3)}<=0`);
      if (!(vsEqual.win * 2 > vsEqual.n))
        reasons.push(`D 列胜场 ${vsEqual.win}/${vsEqual.n} 未过半`);
      if (vsEqual.disasters.length)
        reasons.push(`灾难退步题: ${vsEqual.disasters.join(',')}`
          + ' (skill 低于 D >=0.5, 须记录根因另判)');
    }
    scoring = {
      skillVsBareEqual: vsEqual,
      skillVsBareCasual: vsCasual,
      netGain: vsEqual && !reasons.length
        ? 'supported-by-budget-and-scores' : 'not-supported',
      netGainReasons: reasons,
      note: 'Δgross (vs 随手 bare) 只报不判; 净增益全判据'
        + ' 另含入选双齐门 PASS + full 实渲档 (§14.3)',
    };
    if (vsCasual && vsEqual
        && vsCasual.meanDelta > 0 && vsEqual.meanDelta <= 0)
      warnings.push('Δgross>0 而 Δnet<=0: 提升来自投入不对称,'
        + ' 技能净增益未证实');
  }
  const verdict = errors.length ? 'FAIL' : 'PASS';
  return { ok: verdict === 'PASS', verdict, errors, warnings,
    cases: seen.size, caps, scoring };
}

/* ---------- 负对照合成样本 (门失效先报门坏) ---------- */
const CRC_TABLE = (() => {
  const t = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function solidPng(w, h, rgb) {
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * (1 + w * 3) + 1 + x * 3;
    raw[o] = rgb[0]; raw[o + 1] = rgb[1]; raw[o + 2] = rgb[2];
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0))]);
}

// 主体块图: 冷背景 + 暖红主体块 (带内纹理), separation declared
// 负对照的好样本; 纯色图作同色伪装坏样本 (solidPng).
function blockPng(w, h) {
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const inBox = x >= w * 0.3 && x < w * 0.7 && y >= h * 0.25 && y < h * 0.75;
    const ring = ((x >> 3) + (y >> 3)) % 2 ? 1 : 0.72;
    const rgb = inBox
      ? [Math.round(215 * ring), Math.round(70 * ring), Math.round(45 * ring)]
      : [80, 115, 145];
    const o = y * (1 + w * 3) + 1 + x * 3;
    raw[o] = rgb[0]; raw[o + 1] = rgb[1]; raw[o + 2] = rgb[2];
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0))]);
}

function negativeControls() {
  const dir = mkdtempSync(join(tmpdir(), 'wf-verify-nc-'));
  const items = [];
  const add = (name, ok, detail, okDetail = '坏样本被抓 (门有效)') => items.push({
    layer: 'L1', name: `negative-control:${name}`,
    status: ok ? 'PASS' : 'FAIL',
    detail: ok ? okDetail : `门失效: ${detail}`,
  });
  try {
    const black = join(dir, 'black.png');
    writeFileSync(black, solidPng(320, 200, [0, 0, 0]));
    let r = runNode([join(TOOLS, 'frame-gate.mjs'), black], 60000);
    add('frame-gate-black', r.code !== 0, tail(r.out));
    r = runNode([join(TOOLS, 'pixel-assert.mjs'), black], 60000);
    add('pixel-assert-black', r.code !== 0, tail(r.out));
    const badJs = join(dir, 'bad.js');
    writeFileSync(badJs, 'let n=0; // 计数 n++;\nconsole.log(n);\n');
    r = runNode([join(TOOLS, 'first-draft-gate.mjs'), 'lint', badJs], 60000);
    add('lint-comment-swallow', r.code !== 0, tail(r.out));
    const authorScores = join(dir, 'scores.json');
    writeFileSync(authorScores, JSON.stringify({
      candidates: ['A', 'B', 'C'].map(id => ({ id, reviews: [
        { id: 'author', role: 'author', blind: true,
          scores: { hook: 4, composition: 4, light: 4, material: 4, motion: 4 } },
        { id: 'reviewer', role: 'independent', blind: true,
          scores: { hook: 4, composition: 4, light: 4, material: 4, motion: 4 } },
      ] })),
    }));
    r = runNode([join(TOOLS, 'first-draft-gate.mjs'), 'candidates', authorScores], 60000);
    add('candidates-author-scorer',
      r.code === 1 && /PARTIAL/.test(r.out) && /independent role/.test(r.out), tail(r.out));
    const badDeclare = parseDeclare('# declare\n随便写写, 没有靶没有预算。', false);
    add('declare-missing-required', !badDeclare.ok, JSON.stringify(badDeclare.missing));
    const dirDeclare = parseDeclare(JSON.stringify({
      heroColor: 'c0392b', heroWidth: [0.3, 0.6], budgetTier: 'desktop',
      targets: { meanLstar: [0.48, 0.62], neutral: [0.15, 0.4], hiSat: [0.03, 0.15] },
      ambient: [0.2, 0.4], conceptId: 'B',
      subjectBudget: [50, 20, 15, 10, 5], assetRoute: 'procedural' }), true);
    add('declare-direction-fields-ok',
      dirDeclare.ok && !dirDeclare.warnings.some(w => w.includes('方向三字段')),
      JSON.stringify(dirDeclare.warnings));
    const badRoute = parseDeclare(JSON.stringify({
      heroColor: 'c0392b', budgetTier: 'desktop',
      targets: { meanLstar: [0.48, 0.62], neutral: [0.15, 0.4], hiSat: [0.03, 0.15] },
      conceptId: 'A', subjectBudget: [50, 20, 15, 10, 5],
      assetRoute: 'mixed' }), true);
    add('declare-asset-route-enum', !badRoute.ok
      && badRoute.missing.some(m => m.startsWith('assetRoute-enum')),
      JSON.stringify(badRoute.missing));
    const legacyDeclare = parseDeclare(JSON.stringify({
      heroColor: 'c0392b', budgetTier: 'desktop',
      targets: { meanLstar: [0.48, 0.62], neutral: [0.15, 0.4], hiSat: [0.03, 0.15] } }), true);
    add('declare-direction-fields-legacy-warn',
      legacyDeclare.ok
        && legacyDeclare.warnings.some(w => w.includes('方向三字段')),
      JSON.stringify(legacyDeclare.warnings));
    const selfStats = checkStats({ tier: 'desktop', tris: 1, drawCalls: 1 });
    add('stats-self-reported', selfStats.kind === 'self-reported', selfStats.kind);
    const fakeStats = checkStats({ tier: 'desktop', tris: -1,
      drawCalls: -3, provenance: 'not measured' });
    add('stats-fake-measured-negative',
      !fakeStats.ok && fakeStats.kind === 'invalid', JSON.stringify(fakeStats));
    const noEv = checkStats({ tier: 'desktop', tris: 1, drawCalls: 1,
      provenance: 'renderer.info' });
    add('stats-measured-no-evidence',
      noEv.kind === 'measured-declared-no-evidence', noEv.kind);
    const missDim = join(dir, 'scores-missdim.json');
    const dims4 = { hook: 5, composition: 5, light: 5, material: 5 };
    writeFileSync(missDim, JSON.stringify({
      candidates: ['A', 'B', 'C'].map(id => ({ id, reviews: [
        { role: 'reviewer', blind: true, scores: dims4 },
        { id: 'j2', role: 'reviewer', blind: true, scores: dims4 },
      ] })) }));
    r = runNode([join(TOOLS, 'first-draft-gate.mjs'), 'candidates', missDim], 60000);
    add('candidates-missing-dim-anon-reviewers',
      r.code !== 0 && /PARTIAL/.test(r.out), tail(r.out));
    const negPerf = join(dir, 'perf-neg.json');
    writeFileSync(negPerf, JSON.stringify(
      { tier: 'desktop', tris: -1, drawCalls: -3 }));
    r = runNode([join(TOOLS, 'first-draft-gate.mjs'), 'perf', negPerf], 60000);
    add('perf-negative-invalid', r.code !== 0 && /INVALID/.test(r.out), tail(r.out));
    const sparse = runDensity({
      parts: [{ name: 'hero', tier: 'hero', parts: 3, smallParts: 1,
        budgetParts: 40, budgetSmall: 20 }],
      edgeShare: 0.01, gradientRatio: 2, tris: 100, trisCap: 1000,
      seamRatio: 0.001 });
    add('density-sparse-fail', sparse.verdict === 'FAIL' && sparse.code !== 0,
      JSON.stringify(sparse));
    const noMetrics = runDensity({});
    add('density-missing-metrics-partial',
      noMetrics.verdict === 'PARTIAL' && noMetrics.code !== 0
        && densityStatus(noMetrics.verdict) === 'UNVERIFIED',
      JSON.stringify(noMetrics));
    const badMetrics = runDensity({ edgeShare: 'high', tris: -5, trisCap: 0 });
    add('density-invalid-metrics-fail',
      badMetrics.verdict === 'FAIL' && badMetrics.code !== 0,
      JSON.stringify(badMetrics));
    const emptyManual = validateManual({});
    add('manual-attestation-incomplete',
      !emptyManual.ok && emptyManual.missing.length >= 3,
      JSON.stringify(emptyManual));
    r = runNode([join(TOOLS, 'first-draft-gate.mjs'), 'lint', '--self-test'], 120000);
    add('lint-self-test', r.code === 0, tail(r.out));
    // separation declared 负对照: 同色伪装 (纯色图+声明框) 必 FAIL,
    // 好主体块必 PASS, 坏框格式必被拒 (不静默降级无框).
    const sepBox = [0.3, 0.25, 0.7, 0.75];
    const camo = runSeparation(black, sepBox, null);
    add('separation-declared-camouflage-fail',
      camo.verdict === 'FAIL' && camo.code !== 0, JSON.stringify(camo));
    const goodShot = join(dir, 'sep-good.png');
    writeFileSync(goodShot, blockPng(320, 240));
    const sepGood = runSeparation(goodShot, sepBox, null);
    add('separation-declared-good-pass',
      sepGood.verdict === 'PASS' && sepGood.code === 0, JSON.stringify(sepGood),
      '好样本 PASS 不误杀 (门有效)');
    // 入选双齐门负对照: 重构 prompt / 日期未核实出窗 / Lite 效果
    // 结论必被抓; 双齐好样本必 PASS 不误杀 (validation §14).
    const ledgerBase = {
      plan: { targetN: 1, window: { from: '2026-12-11', to: '2026-12-14' },
        renderTier: 'full', claim: 'effect' },
      cases: [{ id: 'c1', title: 't', author: 'a',
        sourceUrl: 'https://example.invalid/p',
        attributionEvidence: 'author original post',
        promptKind: 'verbatim', promptText: 'make a scene',
        promptEvidence: 'original post full prompt',
        demoKind: 'video', demoRef: 'https://example.invalid/v',
        publishedDate: '2026-12-12', dateVerified: true,
        dateSource: 'original-post', domain: 'visual-world',
        externalInputs: [], status: 'selected' }] };
    add('ledger-dual-complete-good-pass',
      validateCaseLedger(ledgerBase).verdict === 'PASS',
      JSON.stringify(validateCaseLedger(ledgerBase).errors),
      '双齐好样本 PASS 不误杀 (门有效)');
    const recon = structuredClone(ledgerBase);
    recon.cases[0].promptKind = 'reconstructed';
    add('ledger-reconstructed-prompt-rejected',
      validateCaseLedger(recon).verdict === 'FAIL'
        && validateCaseLedger(recon).errors
          .some(e => e.includes('非 verbatim')),
      JSON.stringify(validateCaseLedger(recon).errors));
    const badDate = structuredClone(ledgerBase);
    badDate.cases[0].publishedDate = '2026-12-01';
    badDate.cases[0].dateVerified = false;
    badDate.cases[0].dateSource = 'index';
    add('ledger-unverified-out-of-window-date-rejected',
      validateCaseLedger(badDate).errors.length >= 3,
      JSON.stringify(validateCaseLedger(badDate).errors));
    const lite = structuredClone(ledgerBase);
    lite.plan.renderTier = 'lite-software-single-frame';
    add('ledger-lite-effect-claim-rejected',
      validateCaseLedger(lite).verdict === 'FAIL',
      JSON.stringify(validateCaseLedger(lite).errors));
    // 等预算账负对照: 上限不等额 / D 未用满无停止理由必被抓.
    const budgetBase = {
      plan: { caps: { rounds: 4, candidates: 3, timeMin: 60,
        tokens: 200000 } },
      cases: [{ id: 'c1', arms: {
        skill: { spent: { rounds: 4, candidates: 3, timeMin: 55,
          tokens: 180000 } },
        bareEqual: { spent: { rounds: 4, candidates: 3, timeMin: 58,
          tokens: 190000 } } } }],
      scores: [{ id: 'c1', skill: 3.5, bareEqual: 3.0, bareCasual: 2.0 }] };
    add('budget-equal-good-pass',
      validateBudgetLedger(budgetBase).verdict === 'PASS'
        && validateBudgetLedger(budgetBase).scoring
          .skillVsBareEqual.winRate === 1,
      JSON.stringify(validateBudgetLedger(budgetBase).errors),
      '等额好样本 PASS 不误杀 (门有效)');
    const unequal = structuredClone(budgetBase);
    unequal.cases[0].arms.bareEqual.caps =
      { rounds: 1, candidates: 1, timeMin: 10, tokens: 20000 };
    add('budget-unequal-caps-rejected',
      validateBudgetLedger(unequal).verdict === 'FAIL'
        && validateBudgetLedger(unequal).errors
          .some(e => e.includes('不等额')),
      JSON.stringify(validateBudgetLedger(unequal).errors));
    const idle = structuredClone(budgetBase);
    idle.cases[0].arms.bareEqual.spent.rounds = 1;
    add('budget-idle-d-no-stop-reason-rejected',
      validateBudgetLedger(idle).verdict === 'FAIL',
      JSON.stringify(validateBudgetLedger(idle).errors));
    // 三声明门聚合负对照: 空白大面/平涂 hero/自评交付必 FAIL,
    // 组装声明未兑现/hybrid 零组装/specsRead 造假必 FAIL,
    // 齐全组装账 PASS 不误杀 (2026-12-21 根因回填)。
    const fidBad = runGateJson('prompt-fidelity-gate.mjs', {
      items: [{ id: 'hero', kind: 'identity', label: '主体',
        status: 'present', evidence: '帧中可见' }],
      representation: { domain: 'spatial', mode: '3d' },
      densityBudget: { subjectDensityShare: 0.7,
        backgroundScatterShare: 0.15, negativeSpaceShare: 0.3 },
      hud: { mode: 'none' },
      composition: {
        subjectOccupancy: { target: [0.35, 0.75], actual: 0.55,
          evidence: 'bbox 份额' },
        largePlanes: [{ id: 'canopy-roof', share: 0.25,
          detail: 'plain' }],
        backgroundContext: { mode: 'void' } } });
    add('fidelity-blank-plane-void-bg-fail',
      fidBad.verdict === 'FAIL' && fidBad.code !== 0,
      JSON.stringify(fidBad.result?.fails));
    const matBad = runGateJson('material-floor-gate.mjs', {
      pieces: [{ id: 'hero', role: 'hero', screenShare: 0.4,
        source: 'flat' }] });
    add('material-flat-hero-fail',
      matBad.verdict === 'FAIL' && matBad.code !== 0,
      JSON.stringify(matBad.result?.fails));
    const calBad = runGateJson('score-calibration-gate.mjs', {
      selfDims: { hook: 4, material: 4 },
      delivery: { basis: 'self', mean: 4 } });
    // 门无输出/不可解析 verdict 记 BLOCKED 不降 WARN (Windows
    // 入口失效 exit 0 空输出漏检回归, 2026-12-21).
    const noOut = runGateJson('no-such-gate.mjs', {});
    add('gate-no-output-blocked-not-warn',
      noOut.verdict === 'BLOCKED' && noOut.result === null,
      `verdict=${noOut.verdict} code=${noOut.code}`);
    add('calibration-self-delivery-fail',
      calBad.verdict === 'FAIL' && calBad.code !== 0,
      JSON.stringify(calBad.result?.fails));
    const asmFake = checkAssembly({
      assetRoute: 'hybrid',
      assembly: { adaptersUsed: ['systems/lighting'],
        handwritten: ['scene'] },
      specsRead: ['spec/visual-design.md'] },
      '<script>import * as THREE from "three";</script>',
      packageFileExists);
    add('assembly-declared-not-imported-fail',
      asmFake.verdict === 'FAIL'
        && asmFake.fails.some(f => f.includes('未兑现')),
      JSON.stringify(asmFake.fails));
    const asmHybrid0 = checkAssembly({
      assetRoute: 'hybrid',
      assembly: { adaptersUsed: [], handwritten: ['all'] },
      specsRead: ['spec/no-such-spec.md'] },
      '<html>x</html>', packageFileExists);
    add('assembly-hybrid-zero-and-fake-spec-fail',
      asmHybrid0.verdict === 'FAIL' && asmHybrid0.fails.length >= 2,
      JSON.stringify(asmHybrid0.fails));
    const asmGood = checkAssembly({
      assetRoute: 'hybrid',
      assembly: { adaptersUsed: ['systems/lighting'],
        handwritten: ['scene-glue'] },
      specsRead: ['spec/visual-design.md', 'spec/routing.md'] },
      'import { x } from "../adapters/threejs/systems/lighting.js";',
      packageFileExists);
    add('assembly-good-pass', asmGood.verdict === 'PASS'
      && asmGood.assemblyRate === 0.5, JSON.stringify(asmGood),
      '齐全组装账 PASS 不误杀, 组装率入账 (门有效)');
    const trigBad = validateTriggerPlan({tier:'Lite',claim:'effect',
      armLabel:'skill',renderPipeline:'pil-2d',representation:'side-2d',
      stagesPlanned:['1','5','9','11'],concepts:1,variants:1,
      adaptersPlanned:[],specsRead:[],gatesPlanned:[]});
    add('trigger-pil-handwritten-skill-arm-rejected',
      trigBad.verdict==='FAIL' && trigBad.errors.length>=6,
      JSON.stringify(trigBad.errors),
      'PIL手写零组装标skill效果臂必FAIL (今日10例病灶)');
    // specLoad 装载预算 (§14.7): 分层齐全+字节实测+预算内 PASS;
    // 旧 plan 无 specLoad 封顶 PARTIAL 不 FAIL; 超预算/必读缺失/
    // 用了没装/装了不用/自抬上限/总字节造假必 FAIL。
    const trigCore = specLoadCoreFor('spatial');
    const trigSpecs = [...trigCore,'spec/water-rendering.md',
      'spec/pitfalls.md'];
    const loadBytes = ps => ps.reduce((a,p)=>a+packageFileBytes(p),0);
    const trigBase = {tier:'Standard',claim:'effect',prototype:'spatial',
      armLabel:'skill',renderPipeline:'threejs',representation:'3d',
      stagesPlanned:TRIGGER_STAGES,concepts:3,variants:3,
      adaptersPlanned:['systems/lighting','systems/shadow-system'],
      specsRead:trigSpecs,
      specLoad:{core:trigCore,primary:['spec/water-rendering.md'],
        onDemand:[{path:'spec/pitfalls.md',reason:'各段检查点'}],
        totalBytes:loadBytes(trigSpecs),
        budgetBytes:SPEC_LOAD_TIER_CAPS.Standard},
      gatesPlanned:['prompt-fidelity','material-floor','frame','verify']};
    const trigGood = validateTriggerPlan(structuredClone(trigBase));
    add('trigger-standard-full-pass',
      trigGood.verdict==='PASS' && trigGood.utilization===1
        && trigGood.specLoad.totalBytes===loadBytes(trigSpecs)
        && trigGood.specLoad.entries.length===trigSpecs.length,
      JSON.stringify(trigGood), 'Standard全段+specLoad预算内PASS不误杀');
    const trigOld = structuredClone(trigBase); delete trigOld.specLoad;
    const trigOldR = validateTriggerPlan(trigOld);
    add('trigger-legacy-no-specload-partial-not-fail',
      trigOldR.verdict==='PARTIAL'
        && trigOldR.warnings.some(w=>w.includes('specLoad 未声明')),
      JSON.stringify(trigOldR),
      '旧plan无specLoad封顶PARTIAL不误杀, effect须补才PASS');
    const trigOver = structuredClone(trigBase);
    for (const p of ['spec/color-and-light.md','spec/biological-assets.md']) {
      trigOver.specsRead.push(p);
      trigOver.specLoad.onDemand.push({path:p,reason:'负对照堆装载'});
    }
    trigOver.specLoad.totalBytes = loadBytes(trigOver.specsRead);
    const trigOverR = validateTriggerPlan(trigOver);
    add('trigger-specload-over-budget-rejected',
      trigOverR.verdict==='FAIL'
        && trigOverR.errors.some(e=>e.includes('超预算')),
      JSON.stringify(trigOverR.errors));
    const trigNoCore = structuredClone(trigBase);
    trigNoCore.specLoad.core = trigCore
      .filter(p=>p!=='spec/render-quality.md');
    trigNoCore.specsRead = trigSpecs
      .filter(p=>p!=='spec/render-quality.md');
    trigNoCore.specLoad.totalBytes = loadBytes(trigNoCore.specsRead);
    const trigNoCoreR = validateTriggerPlan(trigNoCore);
    add('trigger-specload-core-missing-rejected',
      trigNoCoreR.verdict==='FAIL'
        && trigNoCoreR.errors.some(e=>e.includes('specLoad.core 缺')),
      JSON.stringify(trigNoCoreR.errors));
    const trigUnloaded = structuredClone(trigBase);
    trigUnloaded.specsRead.push('spec/weather-system.md');
    const trigUnused = structuredClone(trigBase);
    trigUnused.specsRead = trigSpecs
      .filter(p=>p!=='spec/pitfalls.md');
    add('trigger-specload-reconcile-both-ways',
      validateTriggerPlan(trigUnloaded).errors
          .some(e=>e.includes('用了没装'))
        && validateTriggerPlan(trigUnused).errors
          .some(e=>e.includes('装了不用')),
      JSON.stringify([validateTriggerPlan(trigUnloaded).errors,
        validateTriggerPlan(trigUnused).errors]),
      'specsRead与装载清单双向对账');
    const trigRaise = structuredClone(trigBase);
    trigRaise.specLoad.budgetBytes = SPEC_LOAD_TIER_CAPS.Standard + 1;
    trigRaise.specLoad.totalBytes += 1;
    const trigRaiseR = validateTriggerPlan(trigRaise);
    add('trigger-specload-self-raise-and-fake-total-rejected',
      trigRaiseR.verdict==='FAIL'
        && trigRaiseR.errors.some(e=>e.includes('自抬上限'))
        && trigRaiseR.errors.some(e=>e.includes('totalBytes 声明')),
      JSON.stringify(trigRaiseR.errors));
    add('separation-bad-box-rejected',
      parseSubjectArg('0.9,0.9,0.1,0.1') === null
        && parseSubjectArg('0.3,0.25,0.7,0.75') !== null
        && !parseDeclare(JSON.stringify({
          heroColor: 'c0392b', budgetTier: 'desktop', subjectBox: [2, 0, 3, 1],
          targets: { meanLstar: [0.48, 0.62], neutral: [0.15, 0.4],
            hiSat: [0.03, 0.15] } }), true).ok,
      'bad subjectBox must FAIL declare, not degrade to no-box');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return items;
}

/* ---------- 子命令 ---------- */
const cmd = argv[0];
if (cmd === 'transfer') {
  const { transferAudit } = await import('../adapters/threejs/detail/skill-eval.js');
  let plan, rows;
  try {
    plan = JSON.parse(readFileSync(argv[1], 'utf8'));
    rows = JSON.parse(readFileSync(argv[2], 'utf8'));
  } catch (e) {
    console.error('usage: verify.mjs transfer <plan.json> <results.json> — ' + e.message);
    process.exit(2);
  }
  const report = transferAudit(plan, rows);
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
}
if (cmd === 'frozen-set' || cmd === 'four-arm') {
  // 冻结集 (任务25) 先于四组 (任务26): four-arm 的 planHash 承诺
  // 由 eval-freeze 定义, 事后改阈值在此判负。题面只经 --prompts
  // 包外文件进泄漏扫描, 输出只报题号不回显题面。最终验收
  // (four-arm) 与冻结集共用同一套污染证据入口: 开发集排除清单
  // 经 --exclusion 包外给, 与 plan 冻结的 exclusionCommitment
  // 对账; 不给清单 = 污染没查, 最终验收 fail-closed 不许 PASS,
  // 不许只在冻结那一步查过就当最终验收也查过。
  const readJson = p => JSON.parse(readFileSync(p, 'utf8'));
  const readExclusion = plan => {
    let exclusionHashes = plan.exclusionHashes ?? null;
    if (opt('--exclusion')) {
      const ex = readJson(opt('--exclusion'));
      exclusionHashes = Array.isArray(ex) ? ex : ex.hashes;
    }
    return exclusionHashes;
  };
  const readLeakageInputs = () => {
    if (!opt('--prompts') && !opt('--scan'))
      return { prompts: null, corpus: null };
    if (!opt('--prompts') || !opt('--scan'))
      throw Error('--prompts 与 --scan 须成对 (题面包外给, 语料扫包内)');
    const prompts = readJson(opt('--prompts'));
    const corpus = [];
    const walk = dir => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        const st = statSync(p);
        if (st.isDirectory()) walk(p);
        else if (st.size <= 2 * 1024 * 1024
            && /\.(md|js|mjs|json|txt|html)$/.test(name))
          corpus.push({ path: p, text: readFileSync(p, 'utf8') });
      }
    };
    walk(opt('--scan'));
    return { prompts, corpus };
  };
  try {
    if (cmd === 'frozen-set') {
      const { frozenSetAudit } = await import(
        '../adapters/threejs/detail/eval-freeze.js');
      const plan = readJson(argv[1]);
      const report = frozenSetAudit(plan,
        { exclusionHashes: readExclusion(plan), ...readLeakageInputs() });
      console.log(JSON.stringify(report, null, 2));
      process.exit(report.pass ? 0 : 1);
    }
    const { fourArmAudit } = await import(
      '../adapters/threejs/detail/four-arm-eval.js');
    const plan = readJson(argv[1]);
    const results = readJson(argv[2]);
    const report = fourArmAudit(plan, results,
      { exclusionHashes: readExclusion(plan), ...readLeakageInputs() });
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.verdict === 'PASS' ? 0 : 1);
  } catch (e) {
    console.error(`usage: verify.mjs ${cmd} ` + (cmd === 'frozen-set'
      ? '<plan.json> [--exclusion hashes.json] [--prompts p.json --scan dir]'
      : '<plan.json> <results.json> [--exclusion hashes.json] '
        + '[--prompts p.json --scan dir]') + ' — ' + e.message);
    process.exit(2);
  }
}
if (cmd === 'declare' || cmd === 'stats' || cmd === 'binding'
    || cmd === 'density' || cmd === 'separation' || cmd === 'self-test'
    || cmd === 'ledger' || cmd === 'budget' || cmd === 'assembly'
    || cmd === 'trigger') {
  let result, code = 0;
  if (cmd === 'declare') {
    const p = argv[1];
    if (!p || !existsSync(p)) { console.error('usage: verify.mjs declare <file>'); process.exit(2); }
    result = parseDeclare(readFileSync(p, 'utf8'), p.endsWith('.json'));
    result.file = p;
    code = result.ok ? 0 : 1;
  } else if (cmd === 'stats') {
    const p = argv[1];
    if (!p || !existsSync(p)) { console.error('usage: verify.mjs stats <file>'); process.exit(2); }
    let j;
    try { j = JSON.parse(readFileSync(p, 'utf8')); }
    catch (e) { console.error(`stats JSON 不可解析: ${e.message}`); process.exit(2); }
    result = checkStats(j);
    result.file = p;
    const perf = runNode([join(TOOLS, 'first-draft-gate.mjs'), 'perf', p], 60000);
    result.verified = false;
    if (perf.code !== 0) result.ok = false;
    result.perfExit = perf.code;
    result.perfTail = tail(perf.out);
    code = !result.ok || perf.code !== 0 ? 1 : 0;
  } else if (cmd === 'density') {
    const p = argv[1];
    if (!p || !existsSync(p)) { console.error('usage: verify.mjs density <metrics.json>'); process.exit(2); }
    let j;
    try { j = JSON.parse(readFileSync(p, 'utf8')); }
    catch (e) { console.error(`density JSON 不可解析: ${e.message}`); process.exit(2); }
    const parsed = parseDensityFile(j);
    if (parsed.kind === 'single') {
      result = { ...runDensity(parsed.metrics), file: p };
      code = result.verdict === 'PASS' || result.verdict === 'WARN' ? 0 : 1;
    } else if (parsed.kind === 'map') {
      const per = Object.entries(parsed.cases)
        .map(([id, m]) => ({ id, ...runDensity(m) }));
      result = { file: p, cases: per,
        verdict: per.some(x => x.verdict === 'FAIL') ? 'FAIL'
          : per.some(x => x.verdict === 'PARTIAL') ? 'PARTIAL'
          : per.some(x => x.verdict === 'WARN') ? 'WARN' : 'PASS' };
      code = result.verdict === 'PASS' || result.verdict === 'WARN' ? 0 : 1;
    } else {
      result = { file: p, verdict: 'INVALID',
        note: '既非单场景 metrics (parts/edgeShare/...) 也非逐题映射 {cases:{id:metrics}}' };
      code = 1;
    }
  } else if (cmd === 'separation') {
    const p = argv[1];
    if (!p || !existsSync(p)) {
      console.error('usage: verify.mjs separation <shot.png> [--subject x0,y0,x1,y1] [--declare <file>] [--waive <reason>]');
      process.exit(2);
    }
    // 框来源: --subject > --declare 的 subjectBox; 无框 PARTIAL
    // (不跑 auto 定论), 坏框 FAIL, 豁免 WAIVED.
    let box = null, source = null, waive = opt('--waive');
    if (opt('--subject') !== null) {
      box = parseSubjectArg(opt('--subject'));
      source = '--subject';
      if (!box) {
        result = { file: p, verdict: 'FAIL', source,
          note: '--subject 框非法: 须 x0,y0,x1,y1 归一化 0-1 且 x1>x0,y1>y0' };
        code = 1;
      }
    }
    if (!result && !box && opt('--declare')) {
      const dp = opt('--declare');
      if (!existsSync(dp)) {
        console.error(`declare 文件不存在: ${dp}`); process.exit(2);
      }
      const d = parseDeclare(readFileSync(dp, 'utf8'), dp.endsWith('.json'));
      if (d.subjectBox && !isSubjectBox(d.subjectBox)) {
        result = { file: p, verdict: 'FAIL', source: 'declare',
          note: 'declare subjectBox 非法 (坏框不降级无框)' };
        code = 1;
      } else if (d.subjectBox) { box = d.subjectBox; source = 'declare'; }
      waive = waive ?? d.subjectWaive ?? null;
    }
    if (!result) {
      if (!box && !waive) {
        result = { file: p, verdict: 'PARTIAL', source: null, box: null,
          note: '无 declared 主体框: separation 未判 (UNVERIFIED/PARTIAL, 不假 PASS; auto 估计不作正式判定), 补 --subject 或 declare subjectBox' };
        code = 1;
      } else if (!box && waive) {
        result = { file: p, verdict: 'WAIVED', source: null, box: null,
          waiver: waive, note: '显式豁免, 未判分离 (记 WARN 不计 PASS)' };
        code = 0;
      } else {
        const s = runSeparation(p, box, waive);
        result = { file: p, verdict: s.verdict, source, box,
          metrics: s.metrics, rows: s.rows, waiver: waive || null,
          note: s.tail };
        code = s.verdict === 'FAIL' ? 1 : s.verdict === 'BLOCKED' ? 2 : 0;
      }
    }
  } else if (cmd === 'binding') {
    const [entry, shot] = [argv[1], argv[2]];
    if (!entry || !existsSync(entry)) {
      console.error('usage: verify.mjs binding <entry.html> <shot.png> [--query q]');
      process.exit(2);
    }
    result = binding(resolve(entry), shot ? resolve(shot) : null,
      { query: opt('--query', ''), viewport: opt('--viewport', '960x600') });
    code = result.shotSha256 ? 0 : 1;
  } else if (cmd === 'ledger' || cmd === 'budget' || cmd === 'trigger') {
    const p = argv[1];
    if (!p || !existsSync(p)) {
      console.error(`usage: verify.mjs ${cmd} <${cmd}.json>`);
      process.exit(2);
    }
    let j;
    try { j = JSON.parse(readFileSync(p, 'utf8')); }
    catch (e) {
      console.error(`${cmd} JSON 不可解析: ${e.message}`);
      process.exit(2);
    }
    result = cmd === 'ledger' ? validateCaseLedger(j)
      : cmd === 'trigger' ? validateTriggerPlan(j)
      : validateBudgetLedger(j);
    result.file = p;
    code = result.ok ? 0 : 1;
  } else if (cmd === 'assembly') {
    const p = argv[1];
    if (!p || !existsSync(p)) {
      console.error('usage: verify.mjs assembly <declare.json|declare.md> [entry.html]');
      process.exit(2);
    }
    const d = parseDeclare(readFileSync(p, 'utf8'), p.endsWith('.json'));
    const entry = argv[2] && !argv[2].startsWith('--') ? argv[2] : null;
    if (entry && !existsSync(entry)) {
      console.error(`entry 文件不存在: ${entry}`); process.exit(2);
    }
    result = checkAssembly(d,
      entry ? readFileSync(entry, 'utf8') : null, packageFileExists);
    result.file = p; result.entry = entry;
    code = result.verdict === 'FAIL' || result.verdict === 'PARTIAL' ? 1 : 0;
  } else {
    const items = negativeControls();
    result = { items, pass: items.filter(i => i.status === 'PASS').length, total: items.length };
    code = result.pass === result.total ? 0 : 1;
  }
  if (has('--json')) console.log(JSON.stringify(result, null, 1));
  else console.log(JSON.stringify(result, null, 1));
  process.exit(code);
}

/* ---------- 通路主跑 ---------- */
const level = opt('--level', 'smoke');
if (!['smoke', 'standard', 'full'].includes(level)) {
  console.error('usage: verify.mjs --level smoke|standard|full [--set ...] (见文件头)');
  process.exit(2);
}
const setName = opt('--set', level === 'full' ? 'all' : 'smoke');
if (!['smoke', 'versus', 'heldout', 'mechanism', 'finished', 'system',
      'history', 'all'].includes(setName)) {
  console.error(`usage: --set 无效: ${setName}`); process.exit(2);
}
const limitRaw = opt('--limit');
const limit = limitRaw === null ? null : Number(limitRaw);
if (has('--case') && (!opt('--case') || opt('--case').startsWith('--'))) {
  console.error('--case 须提供案例 ID'); process.exit(2);
}
if (has('--limit') && (!Number.isSafeInteger(limit) || limit <= 0)) {
  console.error(`usage: --limit 须正整数, got ${limitRaw}`); process.exit(2);
}
const jobsRaw = opt('--jobs');
if (jobsRaw !== null && (!Number.isInteger(Number(jobsRaw)) || Number(jobsRaw) <= 0)) {
  console.error(`usage: --jobs 须正整数, got ${jobsRaw}`); process.exit(2);
}
const skip = new Set((opt('--skip', '') || '').split(',').filter(Boolean));
const skipReason = opt('--skip-reason', '');
for (const l of skip)
  if (!['L0', 'L1', 'L2', 'L3'].includes(l)) {
    console.error(`usage: --skip 层无效: ${l} (L0|L1|L2|L3)`); process.exit(2);
  }
if (skip.size && !skipReason) {
  console.error('--skip 必须带 --skip-reason 声明, 跳层不声明不许跑');
  process.exit(2);
}
function findCaseLib() {
  const explicit = opt('--case-lib') || process.env.WORLDFORGE_CASE_LIB;
  if (explicit) return existsSync(join(explicit, 'registry.json')) ? resolve(explicit) : null;
  const guess = join(homedir(), 'workspace/research/astra-theory-kb/case-library');
  return existsSync(join(guess, 'registry.json')) ? guess : null;
}
const caseLib = findCaseLib();
const items = [];
const push = (layer, name, status, detail, extra = {}) =>
  items.push({ layer, name, status, detail, ...extra });
const t0 = now();

/* L0 静态 */
if (!skip.has('L0')) {
  let r = runNode([join(TOOLS, 'drift-check.mjs'), '--strict'], 120000);
  push('L0', 'drift-check --strict', r.code === 0 ? 'PASS' : 'FAIL',
    tail(r.out), { ms: r.ms });
  // import/语法冒烟: adapters + tools 全部 node --check
  const jsFiles = [];
  const walk = d => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === 'archive') continue;
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(js|mjs)$/.test(e.name)) jsFiles.push(p);
    }
  };
  walk(join(ROOT, 'adapters')); walk(TOOLS);
  const t = now();
  // 批量语法解析: 单子进程 vm.SourceTextModule 逐文件 parse
  // (包 type:module, 与 node --check 同为 module goal; 185 次
  // spawn --check 实测 17s 是 smoke 超 110s 的主因之一)。
  // 子进程失败/输出不可解析 = FAIL 不假 PASS (fail-closed)。
  const syntaxScript = [
    'import vm from "node:vm"; import fs from "node:fs";',
    'const bad = [];',
    // Windows 安装路径较长，文件清单通过 stdin 传入，避免命令行长度上限。
    'for (const f of JSON.parse(fs.readFileSync(0, "utf8"))) {',
    '  try { new vm.SourceTextModule(fs.readFileSync(f, "utf8")); }',
    '  catch (e) { bad.push(f + ": " + e.message); } }',
    'console.log(JSON.stringify(bad));',
  ].join('\n');
  const sr = runNode(['--no-warnings', '--experimental-vm-modules',
    '--input-type=module', '-e', syntaxScript], 120000, process.env, JSON.stringify(jsFiles));
  let bad = null;
  try { bad = JSON.parse(sr.out.trim().split('\n').pop()); } catch { /* 下方 fail-closed */ }
  if (!Array.isArray(bad)) bad = [`syntax 子进程无可解析输出 (exit=${sr.code}): ${tail(sr.out, 2)}`];
  push('L0', 'syntax-smoke adapters+tools', bad.length ? 'FAIL' : 'PASS',
    `${jsFiles.length} 文件, 坏 ${bad.length}${bad.length ? ': ' + bad.join(',') : ''}`,
    { ms: now() - t });
  const testFiles = readdirSync(join(ROOT, 'tests'))
    .filter(f => f.endsWith('.test.mjs')).sort();
  const runTests = level === 'smoke'
    ? testFiles.filter(f => ['gates.test.mjs', 'verify.test.mjs'].includes(f))
    : testFiles;
  // smoke 两份测试互相独立 (各自 mkdtemp, 无共享状态) 并行跑;
  // standard/full 全量保持顺序跑, 不改变既有行为与资源占用。
  // 并行 runner 失败 = 逐份 FAIL (fail-closed), 不回退假 PASS。
  let testResults = null;
  if (runTests.length > 1 && runTests.length <= 2) {
    const runnerScript = [
      'const { spawn } = require("node:child_process");',
      'const files = process.argv.slice(1);',
      'Promise.all(files.map(f => new Promise(res => {',
      '  const t = Date.now(); let out = "";',
      '  const p = spawn(process.execPath, [f], { encoding: "utf8" });',
      '  const killer = setTimeout(() => p.kill("SIGKILL"), 600000);',
      '  p.stdout.on("data", d => { out += d; });',
      '  p.stderr.on("data", d => { out += d; });',
      '  p.on("error", e => { clearTimeout(killer);',
      '    res({ code: null, ms: Date.now() - t, out: String(e) }); });',
      '  p.on("close", code => { clearTimeout(killer);',
      '    res({ code, ms: Date.now() - t, out: out.slice(-4000) }); });',
      '}))).then(rs => console.log(JSON.stringify(rs)));',
    ].join('\n');
    const pr = runNode(['-e', runnerScript, '--',
      ...runTests.map(f => join(ROOT, 'tests', f))], 660000);
    try {
      const parsed = JSON.parse(pr.out.trim().split('\n').pop());
      if (Array.isArray(parsed) && parsed.length === runTests.length)
        testResults = parsed;
    } catch { /* 下方 fail-closed */ }
    if (!testResults)
      testResults = runTests.map(() => ({
        code: null, ms: pr.ms,
        out: `并行 test runner 无可解析输出 (exit=${pr.code}): ${tail(pr.out, 2)}`,
      }));
  }
  runTests.forEach((f, i) => {
    const rr = testResults ? testResults[i]
      : runNode([join(ROOT, 'tests', f)], 600000);
    push('L0', `test:${f}`, rr.code === 0 ? 'PASS' : 'FAIL',
      tail(rr.out, 2), { ms: rr.ms, evidence: join(ROOT, 'tests', f) });
  });
  if (level === 'smoke')
    push('L0', 'tests:full-suite', 'SKIPPED',
      `smoke 档只跑 gates+verify, 全量 ${testFiles.length} 份在 standard/full`);
} else {
  push('L0', 'L0', 'SKIPPED', `跳层声明: ${skipReason}`);
}

/* L1 机械门 */
let registry = null;
if (caseLib) {
  try { registry = JSON.parse(readFileSync(join(caseLib, 'registry.json'), 'utf8')); }
  catch { registry = null; }
}
if (registry && (!Array.isArray(registry.cases) || registry.cases.some(c => !c?.id)
    || new Set(registry.cases.map(c => c.id)).size !== registry.cases.length
    || (registry.sets?.smoke != null && !Array.isArray(registry.sets.smoke)))) registry = null;
let selExpected = 0, selMissingIds = [];
function selectCases() {
  if (!registry) return [];
  if (opt('--case')) {
    selExpected = 1;
    const c = registry.cases.find(x => x.id === opt('--case'));
    if (!c) selMissingIds = [opt('--case')];
    return c ? [c] : [];
  }
  let sel;
  if (setName === 'smoke') {
    const ids = (registry.sets?.smoke || []).slice(0, limit ?? Infinity);
    selExpected = ids.length;
    sel = ids.map(id => registry.cases.find(c => c.id === id)).filter(Boolean);
    selMissingIds = ids.filter(id => !registry.cases.some(c => c.id === id));
  } else if (setName === 'all') {
    sel = registry.cases.filter(c => c.status === 'rerunnable');
    selExpected = sel.length;
  } else {
    sel = registry.cases.filter(c => c.set === setName && c.status === 'rerunnable');
    selExpected = sel.length;
  }
  if (limit && setName !== 'smoke') { sel = sel.slice(0, limit); selExpected = sel.length; }
  return sel;
}
const sel = selectCases();
const invalidSelection = !sel.length || sel.length !== selExpected ||
  new Set(sel.map(c => c.id)).size !== selExpected;
let pendingStats = null;
const selEmpty = !!registry && sel.length === 0;
if (!skip.has('L1')) {
  for (const it of negativeControls()) items.push(it);
  let declareParsed = null;
  // --density 显式传入必跑 (任何 level): 单场景 metrics 或逐题映射;
  // 文件缺失/不可解析 BLOCKED, 形态无效 FAIL, 不静默忽略.
  let explicitDensity = null;
  const densityPath = opt('--density');
  if (densityPath) {
    if (!existsSync(densityPath)) {
      push('L1', 'density-gate:explicit', 'BLOCKED',
        `--density 文件不存在: ${densityPath}`);
    } else {
      let j = null;
      try { j = JSON.parse(readFileSync(densityPath, 'utf8')); } catch { /* BLOCKED */ }
      if (!j) push('L1', 'density-gate:explicit', 'BLOCKED',
        '--density JSON 不可解析');
      else {
        explicitDensity = parseDensityFile(j);
        if (explicitDensity.kind === 'invalid') {
          push('L1', 'density-gate:explicit', 'FAIL',
            '--density 形态无效: 须单场景 metrics (parts/edgeShare/gradientRatio/tris/trisCap/seamRatio) 或逐题映射 {cases:{<caseId>:metrics}}');
          explicitDensity = null;
        }
      }
    }
  }
  const declarePath = opt('--declare');
  let declareRaw = null;
  if (declarePath) {
    if (!existsSync(declarePath)) {
      push('L1', 'declare', 'BLOCKED', `declare 文件不存在: ${declarePath}`);
    } else {
      const text = readFileSync(declarePath, 'utf8');
      const d = parseDeclare(text, declarePath.endsWith('.json'));
      declareParsed = d;
      if (declarePath.endsWith('.json')) {
        try { declareRaw = JSON.parse(text); } catch { /* parseDeclare 已 FAIL */ }
      }
      push('L1', 'declare-parse', d.ok ? (d.warnings.length ? 'WARN' : 'PASS') : 'FAIL',
        `hero=${d.heroColor || d.noHero} budget=${d.budgetTier || d.budgetTris} ` +
        `targets=${Object.keys(d.targets).join(',')} missing=${d.missing.join(',') || '无'} ` +
        `warnings=${d.warnings.join('; ') || '无'}`,
        { evidence: resolve(declarePath), value: d });
    }
  }
  const statsPath = opt('--stats');
  if (statsPath) {
    if (!existsSync(statsPath)) {
      push('L1', 'stats', 'BLOCKED', `stats 文件不存在: ${statsPath}`);
    } else {
      let j = null;
      try { j = JSON.parse(readFileSync(statsPath, 'utf8')); } catch { /* 下方 BLOCKED */ }
      if (!j) push('L1', 'stats', 'BLOCKED', 'stats JSON 不可解析');
      else {
        const s = checkStats(j);
        const perf = runNode([join(TOOLS, 'first-draft-gate.mjs'), 'perf', statsPath], 60000);
        push('L1', 'stats-provenance',
          !s.ok || perf.code !== 0 ? 'FAIL' : 'UNVERIFIED',
          `${s.kind}; ${s.note}`, { evidence: resolve(statsPath), value: s });
        if (s.ok && perf.code === 0 && s.kind.startsWith('measured'))
          pendingStats = { item: items.at(-1), data: j };
        push('L1', 'perf-budget', perf.code === 0 ? 'PASS' : 'FAIL',
          tail(perf.out), { ms: perf.ms });
        if (declareParsed) {
          const cross = checkDeclareBudget(declareParsed, j);
          push('L1', 'declare-budget-cross',
            cross.judged.length ? (cross.ok ? 'PASS' : 'FAIL') : 'UNVERIFIED',
            cross.fails.join('; ') || cross.note,
            { evidence: resolve(statsPath), value: cross });
        }
      }
    }
  }
  // 段7 lint 进通路: --lint 显式文件必跑 (perf 已随 --stats 进通路)
  const lintFiles = multiOpt('--lint');
  if (lintFiles.length) {
    const missingLint = lintFiles.filter(f => !existsSync(f));
    if (missingLint.length) {
      push('L1', 'lint:explicit', 'BLOCKED',
        `lint 文件不存在: ${missingLint.join(',')}`);
    } else {
      const r = runNode([join(TOOLS, 'first-draft-gate.mjs'),
        'lint', ...lintFiles], 120000);
      push('L1', 'lint:explicit', r.code === 0 ? 'PASS' : 'FAIL',
        `${lintFiles.length} 文件; ${tail(r.out)}`, { ms: r.ms });
    }
  }
  // 段8 新场景帧门束: --shot 必跑 frame/pixel (+declare 在场跑 form
  // hero 实测; target 固定带只作 advisory WARN, 靶以 declare 为准);
  // pixel 实测 edgeShare 喂 density, 无 --density 时 density 只测
  // edgeShare 一项记 PARTIAL, 不假装密度全过.
  const shotPath = opt('--shot');
  const formHeroBox = has('--form-hero-box');
  const entryPath = opt('--entry');
  let shotEdge = null;
  if (shotPath) {
    if (!existsSync(shotPath)) {
      push('L1', 'shot-gates', 'BLOCKED', `--shot 文件不存在: ${shotPath}`);
    } else {
      const flags = declareParsed?.lightingArgs ?? [];
      const fr = runNode([join(TOOLS, 'frame-gate.mjs'), shotPath, '--json', ...flags], 60000);
      let frame;
      try { [frame] = JSON.parse(fr.out); } catch { /* 解码失败保留原始诊断 */ }
      const invalid = declareParsed?.missing.filter(k => k.startsWith('lighting4')) ?? [];
      const status = invalid.length || fr.code !== 0 || !frame ? 'FAIL' : frame.verdict;
      if (frame && !flags.includes('--expect-reflection')) {
        // 未声明反光预期时，ROI 只测量。
        for (const row of frame.lint)
          if (row.name === 'ground-reflection') row.verdict = 'METRICS';
      }
      const detail = frame ? [
        ...invalid, ...frame.fails, ...frame.warns,
        ...frame.lint.map(row => `${row.name}=${row.verdict}`),
        `mean=${frame.metrics.meanLum} dark=${frame.metrics.darkShare}`,
        '未测项不判，四维须人工复核',
      ].join(' | ') : tail(fr.out);
      push('L1', 'frame-gate:shot', status, detail,
        { ms: fr.ms, evidence: resolve(shotPath), value: frame });
      const pxArgs = [join(TOOLS, 'pixel-assert.mjs'), shotPath, '--json'];
      if (has('--night')) pxArgs.push('--night');
      if (has('--mono')) pxArgs.push('--mono');
      const px = runNode(pxArgs, 60000);
      let pxJson = null;
      try { pxJson = JSON.parse(px.out); } catch { /* 兜底 exit */ }
      shotEdge = pxJson?.[0]?.metrics?.edgeShare ?? null;
      push('L1', 'pixel-assert:shot', px.code === 0 ? 'PASS' : 'FAIL',
        pxJson?.[0]
          ? `edgeShare=${shotEdge} subject=${pxJson[0].metrics.subjectShare} ` +
            `dark=${pxJson[0].metrics.darkShare} fails=${(pxJson[0].fails || []).join('; ') || '无'}`
          : tail(px.out),
        { ms: px.ms, evidence: resolve(shotPath) });
      // 两道门共用主体框，避免形体代理与像素分离测到不同区域。
      const subjArg = opt('--subject');
      const subjWaive = opt('--subject-waive') ?? declareParsed?.subjectWaive ?? null;
      const rawBox = subjArg !== null ? parseSubjectArg(subjArg) : declareParsed?.subjectBox;
      const sepBox = isSubjectBox(rawBox) ? rawBox : null;
      const sepBad = !sepBox && (subjArg !== null || rawBox != null);
      const sepSource = subjArg !== null ? '--subject' : 'declare';
      if (formHeroBox && (!sepBox || !declareParsed)) {
        push('L1', 'form-gate:shot', sepBad ? 'FAIL' : 'UNVERIFIED',
          '--form-hero-box 需要有效主体框和含占幅带的 --declare');
      } else if (formHeroBox || declareParsed?.heroColor || declareParsed?.noHero) {
        const formArgs = [join(TOOLS, 'first-draft-gate.mjs'), 'form', shotPath];
        if (formHeroBox)
          formArgs.push('--hero-box', sepBox.join(','));
        else if (declareParsed.heroColor)
          formArgs.push('--hero-color', declareParsed.heroColor);
        else formArgs.push('--no-hero', String(declareParsed.noHero));
        if (declareParsed.heroWidth)
          formArgs.push('--hero-width', declareParsed.heroWidth.join('-'));
        if (declareParsed.heroShare)
          formArgs.push('--hero-share', declareParsed.heroShare.join('-'));
        if (declareParsed.foregroundOk)
          formArgs.push('--foreground-ok', String(declareParsed.foregroundOk));
        const fm = runNode(formArgs, 60000);
        push('L1', 'form-gate:shot', fm.code === 0 ? 'PASS' : 'FAIL',
          (formHeroBox ? `declared-box (${sepSource}): ` : '') + (fm.code === 0 ? tail(fm.out, 6) : fm.out.split('\n').filter(line=>line.includes('MISS')).join(' | ') || tail(fm.out, 6)),
          { ms: fm.ms });
      } else if (declareParsed) {
        push('L1', 'form-gate:shot', 'UNVERIFIED',
          'declare 无 heroColor/noHero: form 形体门未跑 (PARTIAL)');
      }
      const tg = runNode([join(TOOLS, 'first-draft-gate.mjs'),
        'target', shotPath, '--advisory'], 60000);
      push('L1', 'target-advisory:shot',
        /target .* PASS/.test(tg.out) ? 'PASS' : 'WARN',
        `固定带 advisory (declare 靶为准, MISS 不 FAIL): ${tail(tg.out, 3)}`,
        { ms: tg.ms });
      // 主体分离门: declared 框来源 --subject > declare subjectBox;
      // 无框 UNVERIFIED/PARTIAL 不假 PASS (不跑 auto 定论), 有框真判,
      // 坏框 FAIL, --subject-waive/declare subjectWaive 豁免记 WARN.
      if (sepBad) {
        push('L1', 'separation-gate:shot', 'FAIL',
          'declared 主体框非法: 须 [x0,y0,x1,y1] 归一化 0-1 且 x1>x0,y1>y0 (坏框不降级无框绕过)');
      } else if (!sepBox && !subjWaive) {
        push('L1', 'separation-gate:shot', 'UNVERIFIED',
          '无 declared 主体框 PARTIAL: separation 未判, 不假 PASS; ' +
          '补 --subject x0,y0,x1,y1 或 declare subjectBox (auto 估计封顶 WARN 不作正式判定)');
      } else if (!sepBox && subjWaive) {
        push('L1', 'separation-gate:shot', 'WARN',
          `separation 显式豁免未判 (记 WARN 不计 PASS): ${subjWaive}`);
      } else {
        const s = runSeparation(shotPath, sepBox, subjWaive);
        push('L1', 'separation-gate:shot', separationStatus(s.verdict),
          `${s.verdict} 框来源=${sepSource} box=${sepBox.join(',')} ${s.tail}` +
          (s.verdict === 'WAIVED' ? ` waived: ${subjWaive}` : ''),
          { ms: s.ms, evidence: resolve(shotPath),
            value: { verdict: s.verdict, source: sepSource, box: sepBox,
              metrics: s.metrics } });
      }
    }
  }
  if (!shotPath && formHeroBox) {
    push('L1', 'form-gate:explicit', 'BLOCKED', '--form-hero-box 须与 --shot 成对');
  }
  // --subject/--subject-waive 显式传入但无 --shot: 不静默丢弃
  if (!shotPath && (opt('--subject') !== null || opt('--subject-waive') !== null)) {
    push('L1', 'separation-gate:explicit', 'BLOCKED',
      '--subject/--subject-waive 须与 --shot 成对 (或用 separation 子命令单查)');
  }
  // 图码绑定: 显式场景模式 (给了 --shot 或 --entry) 必须成对绑定
  if (shotPath || entryPath) {
    if (shotPath && entryPath && existsSync(shotPath) && existsSync(entryPath)) {
      const b = binding(resolve(entryPath), resolve(shotPath),
        { query: opt('--query', ''), viewport: opt('--viewport', '960x600') });
      push('L1', 'binding:shot', 'PASS',
        `fingerprint=${b.fingerprint} entry=${b.entrySha256} shot=${b.shotSha256}`,
        { value: b });
    } else {
      push('L1', 'binding:shot', 'UNVERIFIED',
        `图码未绑定: --entry ${entryPath || '未给'} / --shot ${shotPath || '未给'} 须成对且存在 (PARTIAL)`);
    }
  }
  // check/bypass 对照: --bypass 与 --shot 必须真有差异 (假机制抓手)
  const bypassPath = opt('--bypass');
  if (bypassPath) {
    if (!shotPath || !existsSync(shotPath) || !existsSync(bypassPath)) {
      push('L1', 'bypass-diff', 'BLOCKED',
        '--bypass 须与存在的 --shot 成对');
    } else {
      const df = runNode([join(TOOLS, 'first-draft-gate.mjs'),
        'diff', shotPath, bypassPath, '--expect-change'], 60000);
      push('L1', 'bypass-diff', df.code === 0 ? 'PASS' : 'FAIL',
        tail(df.out), { ms: df.ms });
    }
  }
  // 保真/材质/校准三声明门进 L1 聚合 (2026-12-21: 三门此前
  // 不在单一入口, 跑不跑靠记得)。来源: 显式文件 > declare
  // JSON 对应段; 无输入时给了 --declare 或 standard/full 记
  // UNVERIFIED/PARTIAL 进分母, smoke 无 declare 记 SKIPPED。
  const declGates = [
    ['fidelity-gate', 'prompt-fidelity-gate.mjs', '--fidelity',
      r => r?.fidelity ?? (r?.items ? r : null),
      '保真清单/composition 三声明 (declare fidelity 段或 --fidelity)'],
    ['material-floor-gate', 'material-floor-gate.mjs', '--material',
      r => r?.material ?? (r?.pieces ? r : null),
      '逐件材质标定 (declare material/pieces 段或 --material)'],
    ['score-calibration-gate', 'score-calibration-gate.mjs',
      '--calibration', r => r?.calibration ?? null,
      '报分校准账 (declare calibration 段或 --calibration)'],
  ];
  for (const [name, tool, flag, pick, what] of declGates) {
    const explicit = opt(flag);
    let input = null, source = null, blocked = null;
    if (explicit) {
      if (!existsSync(explicit)) blocked = `${flag} 文件不存在: ${explicit}`;
      else {
        try { input = JSON.parse(readFileSync(explicit, 'utf8')); source = flag; }
        catch { blocked = `${flag} JSON 不可解析: ${explicit}`; }
      }
    } else if (declareRaw && pick(declareRaw)) {
      input = pick(declareRaw); source = 'declare';
    }
    if (blocked) push('L1', name, 'BLOCKED', blocked);
    else if (input) {
      const g = runGateJson(tool, input);
      push('L1', name, gateVerdictStatus(g.verdict),
        `来源=${source} ${g.tail}`
        + `${g.verdict === 'PARTIAL' ? ' (PARTIAL 不计 PASS)' : ''}`,
        { ms: g.ms, evidence: explicit ? resolve(explicit)
          : resolve(declarePath), value: g.result });
    } else if (declarePath || level !== 'smoke') {
      push('L1', name, 'UNVERIFIED',
        `${what}未声明 PARTIAL: 三声明门已进聚合, 无输入不假 PASS`);
    } else {
      push('L1', name, 'SKIPPED',
        'smoke 档无 --declare: 声明门合同外, 不降级; 给 declare 即必跑');
    }
  }
  // 组装率/检索入账: declare assembly+specsRead × --entry import
  if (declareParsed || entryPath || level !== 'smoke') {
    const entryText = entryPath && existsSync(entryPath)
      ? readFileSync(entryPath, 'utf8') : null;
    const a = checkAssembly(declareParsed ?? {}, entryText,
      packageFileExists);
    push('L1', 'assembly-ledger', gateVerdictStatus(a.verdict),
      `${a.verdict} 组装率=${a.assemblyRate ?? '未入账'} ` +
      `adaptersUsed=${a.adaptersUsed?.length ?? '未声明'} ` +
      `import实测=${a.importedAdapters.length} ` +
      `specsRead=${a.specsRead?.length ?? '未声明'}; ` +
      [...a.fails, ...a.partials, ...a.warns].slice(0, 4).join('; ')
      + `${a.verdict === 'PARTIAL' ? ' (PARTIAL 不计 PASS)' : ''}`,
      { evidence: declarePath ? resolve(declarePath) : undefined,
        value: a });
  } else {
    push('L1', 'assembly-ledger', 'SKIPPED',
      'smoke 档无 --declare/--entry: 组装账合同外, 不降级');
  }
  // --density 单场景必跑; 与 --shot 并存时 edgeShare 以实测覆盖声明
  if (explicitDensity?.kind === 'single') {
    const { metrics, note } = mergeMeasuredEdge(
      explicitDensity.metrics, shotEdge);
    const d = runDensity(metrics);
    push('L1', 'density-gate:explicit', densityStatus(d.verdict),
      `${d.verdict} fails=${d.fails} warns=${d.warns} skips=${d.skips}` +
      `${d.verdict === 'PARTIAL' ? ' (缺指标 PARTIAL, 不计 PASS)' : ''}` +
      `${note ? '; ' + note : ''}${d.tail ? '; ' + d.tail : ''}`,
      { ms: d.ms, evidence: resolve(densityPath), value: d });
  } else if (shotPath && existsSync(shotPath)
      && explicitDensity?.kind !== 'map') {
    const d = runDensity(shotEdge === null ? {} : { edgeShare: shotEdge });
    push('L1', 'density-gate:shot', densityStatus(d.verdict),
      `${d.verdict} 仅 pixel 实测 edgeShare=${shotEdge}, parts/预算等声明指标缺失` +
      ` (缺指标 PARTIAL, 须 --density 补齐才可 PASS); ${d.tail}`,
      { ms: d.ms, value: d });
  }
  // 人工项占位: 亲眼看图/灰模剪影/构图/主体可读不能机械化.
  // standard/full 无 --manual 声明记 UNVERIFIED (终判 PARTIAL),
  // 不默认 PASS; smoke 合同不含人工项, SKIPPED 不降级.
  const manualPath = opt('--manual');
  if (manualPath) {
    if (!existsSync(manualPath)) {
      push('L1', 'manual:visual-review', 'BLOCKED',
        `--manual 文件不存在: ${manualPath}`);
    } else {
      let j = null;
      try { j = JSON.parse(readFileSync(manualPath, 'utf8')); } catch { /* BLOCKED */ }
      if (!j) push('L1', 'manual:visual-review', 'BLOCKED',
        '--manual JSON 不可解析');
      else {
        const v = validateManual(j);
        push('L1', 'manual:visual-review',
          v.failed.length ? 'FAIL' : v.missing.length ? 'UNVERIFIED' : 'PASS',
          v.failed.length ? `人工判 FAIL: ${v.failed.join(',')}`
            : v.missing.length
              ? `人工声明不完整 PARTIAL, 缺: ${v.missing.join(',')}`
              : `人工声明完整 (reviewer=${j.reviewer}, frames=${j.frames.length}, ` +
                `${MANUAL_CHECKS.join('/')} 全 pass; 机械只验完整性, 判断本身人工)`,
          { evidence: resolve(manualPath), value: v });
      }
    }
  } else if (level === 'smoke') {
    push('L1', 'manual:visual-review', 'SKIPPED',
      'smoke 档合同不含人工看图项, 不降级; standard/full 须 --manual 声明或记 UNVERIFIED');
  } else {
    push('L1', 'manual:visual-review', 'UNVERIFIED',
      '人工项未声明 PARTIAL: 亲眼看帧/灰模剪影/构图审查/主体可读须 --manual review.json ' +
      '{reviewer,frames:[path|{path,sha256}],checks:{eyeball,silhouette,composition,legibility:pass|fail}}; 机械 PASS 不代替看图');
  }
  // standard/full: 对选定集基线图跑 frame/pixel/density 机械门 (不截图)
  if (level !== 'smoke' && registry && selEmpty) {
    push('L1', `baseline-gates:${setName}`, 'FAIL',
      `空选集: 预期 ${selExpected} 题, 实际 0 题` +
      (selMissingIds.length ? `, 缺失 id: ${selMissingIds.join(',')}` : '') +
      ' (空集不许 PASS)');
  } else if (level !== 'smoke' && registry && sel.length) {
    const kb = resolve(caseLib, '..');
    let checked = 0, failed = 0;
    const fails = [], declareWarns = [];
    const noBaseline = [], missingBaselineFile = [];
    // density 分母: 预期=选定集全集; 全指标实查/部分指标/无声明
    // 指标 (仅 edgeShare 实测)/无基线不可测 分开报, 缺失不缩分母.
    const dens = { full: 0, partial: 0, noDeclared: 0, unmeasurable: 0,
      failIds: [], warnIds: [], sources: {}, edgeNotes: [] };
    // separation 分母同口径: registry 逐题 subjectBox 有框真判,
    // 无框 PARTIAL/无基线不可测/坏框 FAIL 分开报, 缺失不缩分母.
    const sep = { judged: 0, noDeclared: 0, unmeasurable: 0,
      failIds: [], warnIds: [] };
    for (const c of sel) {
      // 声明指标来源优先级: --density 映射 > registry
      // densityMetrics/density > 案例目录 density.json. registry
      // 现无此字段时如实记缺失, 不编造 parts/预算.
      let declared = null, source = null;
      if (explicitDensity?.kind === 'map' && explicitDensity.cases[c.id]) {
        declared = explicitDensity.cases[c.id]; source = '--density-map';
      } else if (isDensityMetrics(c.densityMetrics || c.density
          || c.rerun?.densityMetrics)) {
        declared = c.densityMetrics || c.density || c.rerun.densityMetrics;
        source = 'registry';
      } else {
        const caseDir = c.entry ? dirname(join(kb, c.entry))
          : join(kb, 'validation', c.id);
        const densFile = join(caseDir, 'density.json');
        if (existsSync(densFile)) {
          try {
            const j = JSON.parse(readFileSync(densFile, 'utf8'));
            if (isDensityMetrics(j)) { declared = j; source = 'case-density.json'; }
          } catch { /* 不可解析按无声明指标记, 不冒充 */ }
        }
      }
      if (!c.baselineShot || !existsSync(join(kb, c.baselineShot))) {
        if (!c.baselineShot) noBaseline.push(c.id);
        else missingBaselineFile.push(c.id);
        // 无基线图: edgeShare 不可实测; 有声明指标仍跑 density
        // (edgeShare 用声明值), 无声明记不可测进分母.
        if (declared) {
          const d = runDensity(declared);
          dens.sources[source] = (dens.sources[source] || 0) + 1;
          if (d.verdict === 'FAIL') dens.failIds.push(c.id);
          else if (d.verdict === 'PARTIAL') dens.partial++;
          else { dens.full++; if (d.verdict === 'WARN') dens.warnIds.push(c.id); }
        } else dens.unmeasurable++;
        if (caseSubjectBox(c) === 'invalid') sep.failIds.push(`${c.id}(坏框)`);
        else sep.unmeasurable++;
        continue;
      }
      const shot = join(kb, c.baselineShot);
      checked++;
      const gate = c.rerun?.gate || {};
      const fr = runNode([join(TOOLS, 'frame-gate.mjs'), shot, ...(gate.frame || [])], 60000);
      const px = runNode([join(TOOLS, 'pixel-assert.mjs'), shot,
        ...(gate.pixel || ['--night']), '--json'], 60000);
      if (fr.code !== 0) { failed++; fails.push(`${c.id}:frame`); }
      if (px.code !== 0) { failed++; fails.push(`${c.id}:pixel`); }
      let measuredEdge = null;
      try { measuredEdge = JSON.parse(px.out)?.[0]?.metrics?.edgeShare ?? null; }
      catch { /* pixel 输出不可解析: edgeShare 不可测, density 缺项 */ }
      const { metrics, note } = mergeMeasuredEdge(declared, measuredEdge);
      if (note) dens.edgeNotes.push(`${c.id}:${note}`);
      const d = runDensity(metrics);
      if (source) dens.sources[source] = (dens.sources[source] || 0) + 1;
      if (d.verdict === 'FAIL') dens.failIds.push(`${c.id}(${d.tail})`);
      else if (!declared) dens.noDeclared++;
      else if (d.verdict === 'PARTIAL') dens.partial++;
      else { dens.full++; if (d.verdict === 'WARN') dens.warnIds.push(c.id); }
      // declare 在场则解析 (案例目录 declare.md); 历史 declare 格式
      // 先于机读规范, 不可解析记 WARN 不误杀, 新题显式 --declare
      // 传入时不可解析才 FAIL (堵绕过在新入口, 不追溯历史).
      const decl = join(kb, 'validation', c.id, 'declare.md');
      let declParsed = null;
      if (existsSync(decl)) {
        const d = parseDeclare(readFileSync(decl, 'utf8'), false);
        declParsed = d;
        if (!d.ok) declareWarns.push(`${c.id}:declare-legacy(${d.missing.join(',')})`);
      }
      // separation 逐题: registry subjectBox > 案例 declare.md
      // subjectBox; 无框 PARTIAL 进分母, 坏框 FAIL, 有框真判.
      const regBox = caseSubjectBox(c);
      const caseBox = regBox !== null ? regBox
        : (declParsed?.subjectBox
          ? (isSubjectBox(declParsed.subjectBox)
            ? declParsed.subjectBox : 'invalid') : null);
      if (caseBox === 'invalid') sep.failIds.push(`${c.id}(坏框)`);
      else if (!caseBox) sep.noDeclared++;
      else {
        const s = runSeparation(shot, caseBox, null);
        if (s.verdict === 'FAIL' || s.verdict === 'BLOCKED')
          sep.failIds.push(`${c.id}(${s.tail})`);
        else { sep.judged++; if (s.verdict !== 'PASS') sep.warnIds.push(c.id); }
      }
    }
    push('L1', `baseline-gates:${setName}`,
      missingBaselineFile.length || failed ? 'FAIL'
        : checked === 0 || noBaseline.length ? 'UNVERIFIED'
        : declareWarns.length ? 'WARN' : 'PASS',
      `预期 ${sel.length} 题, 基线图实查 ${checked} 题, 无基线登记 ${noBaseline.length}` +
      `${noBaseline.length ? ' (' + noBaseline.slice(0, 8).join(',') + ')' : ''}` +
      `, 基线文件缺失 ${missingBaselineFile.length}` +
      `${missingBaselineFile.length ? ' (' + missingBaselineFile.slice(0, 8).join(',') + ')' : ''}` +
      ` frame/pixel 门失败 ${failed}` +
      `${fails.length ? ': ' + fails.slice(0, 12).join(', ') : ''}` +
      `${declareWarns.length ? '; 历史 declare 不可机读 ' + declareWarns.length +
        ' 题: ' + declareWarns.slice(0, 6).join(', ') : ''}`);
    const densMissing = dens.partial + dens.noDeclared + dens.unmeasurable;
    push('L1', `density-gates:${setName}`,
      dens.failIds.length ? 'FAIL'
        : densMissing ? 'UNVERIFIED'
        : dens.warnIds.length ? 'WARN' : 'PASS',
      `预期 ${sel.length} 题, 全指标实查 ${dens.full} 题, 部分指标 PARTIAL ${dens.partial} 题, ` +
      `无声明指标仅 edgeShare 实测 PARTIAL ${dens.noDeclared} 题, 无基线不可测 ${dens.unmeasurable} 题, ` +
      `density FAIL ${dens.failIds.length} 题` +
      `${dens.failIds.length ? ': ' + dens.failIds.slice(0, 6).join(', ') : ''}` +
      `${dens.warnIds.length ? '; WARN ' + dens.warnIds.slice(0, 6).join(', ') : ''}` +
      `; 声明指标来源 ${JSON.stringify(dens.sources)} (registry 无 densityMetrics 字段时如实缺失, 不编造)` +
      `${dens.edgeNotes.length ? '; ' + dens.edgeNotes.slice(0, 4).join('; ') : ''}`,
      { value: dens });
    const sepMissing = sep.noDeclared + sep.unmeasurable;
    push('L1', `separation-gates:${setName}`,
      sep.failIds.length ? 'FAIL'
        : sepMissing ? 'UNVERIFIED'
        : sep.warnIds.length ? 'WARN' : 'PASS',
      `预期 ${sel.length} 题, declared 框实查 ${sep.judged} 题, ` +
      `无声明框 PARTIAL ${sep.noDeclared} 题, 无基线不可测 ${sep.unmeasurable} 题, ` +
      `separation FAIL ${sep.failIds.length} 题` +
      `${sep.failIds.length ? ': ' + sep.failIds.slice(0, 6).join(', ') : ''}` +
      `${sep.warnIds.length ? '; WARN ' + sep.warnIds.slice(0, 6).join(', ') : ''}` +
      `; 框来源 registry subjectBox > 案例 declare.md subjectBox (无框不跑 auto 定论, 不假 PASS)`,
      { value: sep });
  }
  // --density 映射中未被基线逐题覆盖的条目也必跑 (smoke 档/无
  // registry/映射含未选定题), 不因选集而静默丢弃显式输入.
  if (explicitDensity?.kind === 'map') {
    const baselineRan = level !== 'smoke' && registry && sel.length;
    const covered = baselineRan ? new Set(sel.map(c => c.id)) : new Set();
    const extra = Object.entries(explicitDensity.cases)
      .filter(([id]) => !covered.has(id));
    if (extra.length) {
      const per = extra.map(([id, m]) => ({ id, ...runDensity(m) }));
      const worst = per.some(x => x.verdict === 'FAIL') ? 'FAIL'
        : per.some(x => x.verdict === 'PARTIAL') ? 'PARTIAL'
        : per.some(x => x.verdict === 'WARN') ? 'WARN' : 'PASS';
      push('L1', 'density-gate:explicit-map', densityStatus(worst),
        `${worst} 显式映射 ${extra.length} 题未被基线覆盖已逐题跑: ` +
        per.map(x => `${x.id}=${x.verdict}`).join(', '),
        { evidence: resolve(densityPath), value: per });
    }
  }
} else {
  push('L1', 'L1', 'SKIPPED', `跳层声明: ${skipReason}`);
}

/* L2 复跑对照 */
function frameErrors(c, shot) {
  const gate = c.rerun?.gate || {};
  const errors = [];
  for (const [tool, flags] of [['frame-gate', gate.frame ?? []],
    ['pixel-assert', gate.pixel ?? ['--night']]]) {
    const result = runNode([join(TOOLS, tool + '.mjs'), shot, ...flags], 60000);
    if (result.code !== 0) errors.push(c.id + ':' + tool);
  }
  return errors;
}

// Only consume the child report at this invocation's unique path.
const runId = randomUUID();
function checkRerun(file) {
  if (!existsSync(file)) return ['UNVERIFIED', '缺少本轮报告，检查 rerun.mjs 是否支持 WORLDFORGE_REPORT_PATH'];
  let report;
  try { report = JSON.parse(readFileSync(file, 'utf8')); }
  catch { return ['FAIL', '复跑报告不可解析']; }
  if (report?.runId !== runId) return ['FAIL', 'runId 与本轮不符'];
  const rows = report.results;
  const ids = new Set(sel.map(c => c.id));
  if (!Array.isArray(rows) || report.total !== ids.size || rows.length !== ids.size ||
      rows.some(row => !ids.delete(row?.id)))
    return ['FAIL', '复跑案例 ID 重复、缺失或与选集不符'];
  const byId = new Map(rows.map(row => [row.id, row]));
  if (rows.some(row => !['PASS', 'CACHED', 'CHECK', 'BLOCKED'].includes(row.status)))
    return ['FAIL', '复跑失败或状态不合法'];
  if (rows.some(row => row.status === 'BLOCKED')) return ['BLOCKED', '存在受阻案例'];
  if (rows.some(row => row.status === 'CHECK')) return ['UNVERIFIED', '存在待复核案例'];
  const cached = rows.filter(row => row.status === 'CACHED').length;
  if (report.pass !== rows.length && report.pass !== rows.length - cached)
    return ['FAIL', 'PASS 计数与逐题记录不符'];
  for (const c of sel) {
    const row = byId.get(c.id);
    const b = row.binding;
    if (!b?.params || !b.shot || !b.entrySha256 || !b.shotSha256 || !b.fingerprint ||
        (row.status === 'CACHED' && (!row.cacheSource || has('--no-cache'))))
      return ['UNVERIFIED', c.id + ': 缺图码绑定或缓存来源无效'];
    try {
      const actual = binding(resolve(caseLib, '..', c.entry), resolve(dirname(file), b.shot), b.params);
      if (!actual.shotSha256 || b.entrySha256 !== actual.entrySha256 ||
          b.shotSha256 !== actual.shotSha256 || b.fingerprint !== actual.fingerprint ||
          (opt('--query', '') !== (b.params?.query ?? '')))
        return ['FAIL', c.id + ': 入口、截图哈希或参数不一致'];
      const errors = frameErrors(c, actual.shot);
      if (errors.length) return ['FAIL', errors.join(', ')];
    } catch { return ['FAIL', c.id + ': 图码证据不可读取']; }
  }
  if (pendingStats) {
    const { item, data } = pendingStats;
    const row = byId.get(data.caseId ?? (rows.length === 1 ? rows[0].id : null));
    const measured = row?.statsMeasured;
    if (row?.status === 'PASS' && measured &&
        ['tier', 'tris', 'drawCalls', 'texMB', 'probeCapture', 'pixels', 'shadowMapSize',
          'postPasses', 'transparentOverdraw'].every(k =>
          isDeepStrictEqual(data[k], measured[k]))) {
      item.status = 'PASS';
      item.detail = row.id + ': 本轮 statsMeasured 与预算输入一致';
      item.value.runId = runId;
    }
  }
  return ['PASS', rows.length + ' 题证据核对通过，缓存 ' + cached];
}
if (!skip.has('L2')) {
  if (caseLib && !registry) {
    push('L2', 'case-library', 'FAIL', 'registry.json 无效或案例 ID 重复');
  } else if (!caseLib) {
    push('L2', 'case-library', 'BLOCKED',
      '案例库未找到 (包外研究目录): 传 --case-lib 或设 WORLDFORGE_CASE_LIB');
  } else if (invalidSelection) {
    push('L2', 'selection', 'FAIL', '选集为空、重复或不完整，预期 ' + selExpected + '，实际 ' + sel.length);
  } else if (has('--dry-run')) {
    const kb = resolve(caseLib, '..');
    const missing = sel.filter(c => !c.entry || !statSync(join(kb, c.entry), { throwIfNoEntry: false })?.isFile());
    push('L2', `rerun-dry-run:${setName}`, missing.length ? 'FAIL' : 'UNVERIFIED',
      `选定 ${sel.length} 题, 入口缺失 ${missing.length}` +
      (limit ? ` (limit=${limit} 截断, 非全集)` : ''));
  } else {
    const args = [join(caseLib, 'rerun.mjs')];
    if (opt('--case')) args.push('--case', opt('--case'));
    else args.push('--set', setName);
    if (opt('--jobs')) args.push('--jobs', opt('--jobs'));
    if (has('--no-cache')) args.push('--no-cache');
    else args.push('--cache'); // 默认开缓存, 源码变哈希失效自动重跑
    if (opt('--query')) args.push('--query', opt('--query'));
    if (limit) args.push('--limit', String(limit));
    const timeout = level === 'full' ? 4 * 3600e3 : 3600e3;
    const file = join(caseLib, 'runs', 'rerun-' + runId, 'report.json');
    mkdirSync(dirname(file), { recursive: true });
    const r = runNode(args, timeout, { ...process.env,
      WORLDFORGE_PROTOCOL_URL: new URL('../adapters/rerun-protocol.mjs', import.meta.url).href,
      WORLDFORGE_RUN_ID: runId, WORLDFORGE_REPORT_PATH: file });
    const [status, detail] = r.timedOut ? ['BLOCKED', '复跑超时']
      : r.code !== 0 ? [r.code === 1 ? 'FAIL' : 'BLOCKED', '复跑退出码 ' + r.code + ' ' + tail(r.out)]
      : checkRerun(file);
    push('L2', 'rerun:' + setName, status, detail, { ms: r.ms, evidence: file });
    if (limit)
      push('L2', 'limit-note', 'WARN',
        `--limit=${limit} 截断选定集, 本轮非全集 ${setName}, 结论不代表整集`);
  }
} else {
  push('L2', 'L2', 'SKIPPED', `跳层声明: ${skipReason}`);
}

/* L3 独立评审 */
if (!skip.has('L3')) {
  const scoresPath = opt('--scores');
  if (scoresPath) {
    if (!existsSync(scoresPath)) {
      push('L3', 'candidates', 'BLOCKED', `scores 文件不存在: ${scoresPath}`);
    } else {
      const r = runNode([join(TOOLS, 'first-draft-gate.mjs'),
        'candidates', scoresPath, '--json'], 60000);
      let review = null;
      try { review = JSON.parse(r.out); } catch { /* retain gate diagnostic */ }
      push('L3', 'candidates-scorer-gate',
        r.code === 0 ? 'PASS' : review?.verdict === 'PARTIAL' ? 'UNVERIFIED' : 'FAIL',
        review ? [
          `${review.verdict}; 胜者 ${review.winner?.id ?? '—'}; 候选均值 ${review.candidateMean ?? '—'}; 筛选增益 ${review.screeningGain ?? '—'}`,
          ...review.ranking.map(row =>
            `${row.id}: ${row.reviewers.length} 位有效评审, 加权分极差 ${row.disagreement?.weighted ?? '—'}`),
          ...review.partialReasons, review.establishedNote,
        ].join('; ') : tail(r.out), { ms: r.ms, evidence: resolve(scoresPath), value: review });
      // 候选帧登记机械核: candidates[].frame|shot|image 登记时查
      // 存在+哈希互异 (变体同图冒充真不同可抓); 未登记记 WARN
      // 明示变体真不同未机械核, 不默认成立.
      let scoresJson = null;
      try { scoresJson = JSON.parse(readFileSync(scoresPath, 'utf8')); }
      catch { /* gate 已报 */ }
      const candList = Array.isArray(scoresJson)
        ? scoresJson : scoresJson?.candidates;
      if (Array.isArray(candList) && candList.length) {
        const frameOf = c => c?.frame || c?.shot || c?.image || null;
        const withFrame = candList.filter(c => frameOf(c));
        if (!withFrame.length) {
          push('L3', 'candidates-frames', 'WARN',
            '候选帧未登记 (candidates[].frame): 变体真不同/图码绑定未机械核, 仅评分完整性已核');
        } else {
          const base = dirname(resolve(scoresPath));
          const hashes = [], problems = [];
          for (const c of candList) {
            const f = frameOf(c);
            if (!f) { problems.push(`${c?.id ?? '?'}:无帧登记`); continue; }
            const p = existsSync(f) ? f : join(base, f);
            if (!existsSync(p)) { problems.push(`${c?.id ?? '?'}:帧不存在 ${f}`); continue; }
            hashes.push(sha(readFileSync(p)));
          }
          const dup = hashes.length - new Set(hashes).size;
          if (dup) problems.push(`候选帧哈希重复 ${dup} 处 (同图冒充变体)`);
          push('L3', 'candidates-frames',
            problems.length ? 'FAIL' : 'PASS',
            problems.length ? problems.join('; ')
              : `${hashes.length} 候选帧存在且哈希互异`);
        }
      }
    }
  } else if (registry) {
    // 选定的是案例，历史比较的单位是同集合的题。允许查回该题另一臂。
    const topicKey = c => c.title
      ? JSON.stringify([c.set, c.top, c.title])
      : JSON.stringify([c.id]);
    const byTopic = new Map(sel.map(c => [topicKey(c), { bare: [], skill: [] }]));
    for (const c of registry.cases) {
      if (!c.title || !Number.isFinite(c.score) || !['bare', 'skill'].includes(c.arm)) continue;
      byTopic.get(topicKey(c))?.[c.arm].push(c);
    }
    const pairs = [...byTopic.values()]
      .filter(p => p.bare.length === 1 && p.skill.length === 1)
      .map(p => ({ bare: p.bare[0], skill: p.skill[0] }));
    if (pairs.length) {
      const delta = pairs.reduce((a, p) => a + (p.skill.score - p.bare.score), 0) / pairs.length;
      const wins = pairs.filter(p => p.skill.score > p.bare.score).length;
      const disaster = pairs.filter(p => p.bare.score - p.skill.score >= 0.5).length;
      const pairIds = pairs.map(p => ({ bare: p.bare.id, skill: p.skill.id }));
      const complete = pairs.length === byTopic.size && selMissingIds.length === 0;
      push('L3', 'historical-paired-scores',
        !complete ? 'UNVERIFIED' : delta > 0 && wins > pairs.length / 2 && disaster === 0 ? 'PASS' : 'WARN',
        `本轮选定题历史配对 ${pairs.length}/${byTopic.size} 题: Δ=${delta.toFixed(2)} 胜场 ${wins}/${pairs.length} ` +
        `灾难退步 ${disaster}; 案例 ${pairIds.map(p => `${p.bare} / ${p.skill}`).join(', ')}` +
        '; 历史分非本轮新鲜评审, 新鲜结论须 --scores 独立盲评',
        { value: { pairs: pairs.length, selectedTopics: byTopic.size, pairIds,
          delta: +delta.toFixed(3), wins, disaster } });
    } else {
      push('L3', 'independent-review', 'UNVERIFIED',
        '本轮选定题无可唯一配对的历史 bare/skill 分数，且未提交 --scores');
    }
  } else {
    push('L3', 'independent-review', 'UNVERIFIED',
      '无 --scores 且案例库不可用: 独立评审未跑');
  }
} else {
  push('L3', 'L3', 'SKIPPED',
    level === 'smoke' && !skipReason
      ? 'smoke 档合同不含 L3' : `跳层声明: ${skipReason}`);
}
if (level === 'smoke' && !opt('--scores') && !skip.has('L3')) {
  // smoke 合同: L3 历史配对仅供参考, 不因 UNVERIFIED 降级;
  // 但如实标注口径.
  for (const it of items)
    if (it.layer === 'L3' && it.status === 'UNVERIFIED') {
      it.status = 'SKIPPED';
      it.detail += ' (smoke 档合同不含 L3, 不降级)';
    }
}

// Bind scene verification to a live task. A missing entry can only be backfilled.
const stamp=new Date().toISOString().replace(/[:.]/g,'-').slice(0,19);
const outDir=opt('--out')?resolve(opt('--out')):
  join(caseLib?join(caseLib,'runs'):process.cwd(),`verify-${stamp}-${runId}`);
let receipt;
if(has('--trace-stage')||has('--repair-code')){
  if(!opt('--shot')||!opt('--trace')||has('--repair-code')&&!opt('--repair-code')||
    has('--trace-stage')&&!['gray','candidate'].includes(opt('--trace-stage')))
    push('L1','trace-options','BLOCKED','--trace-stage gray|candidate 和 --repair-code 需要 --shot 与 --trace');
}
if(opt('--shot')||has('--trace')){
  const {taskTrace,update}=await import('../adapters/trace.mjs');
  const requested=opt('--trace');
  try{
    if(has('--trace')&&(!requested||!existsSync(join(requested,'events.jsonl'))))
      throw Error('missing --trace task');
    receipt=taskTrace(requested||join(outDir,'.world-forge'),null,'verify-backfill');
    if(receipt.owned)update(receipt.dir,'end','PARTIAL','missing-entry');
    const complete=receipt.source==='caller'&&receipt.mode!=='unknown';
    push('L1','trace-integrity',complete?'PASS':'UNVERIFIED',
      complete?'本轮入口及路由已核对':'入口缺失或来源未核实，补录不能证明触发',
      {evidence:receipt.dir,value:receipt});
  }catch(e){push('L1','trace-integrity','BLOCKED',e.message)}
}

/* L4 终判 */
const counts = {};
for (const it of items) counts[it.status] = (counts[it.status] || 0) + 1;
const partialSkip = [...skip].some(l => !(level === 'smoke' && l === 'L3'));
let verdict, exitCode;
if (counts.FAIL) { verdict = 'FAIL'; exitCode = 1; }
else if (counts.BLOCKED) { verdict = 'BLOCKED'; exitCode = 2; }
else if (counts.UNVERIFIED || partialSkip) { verdict = 'PARTIAL'; exitCode = 1; }
else if (counts.WARN) { verdict = 'PASS_WITH_WARN'; exitCode = 0; }
else { verdict = 'PASS'; exitCode = 0; }
const floorDims = [];
if (registry) {
  for (const c of sel)
    if (c.dims) for (const [k, v] of Object.entries(c.dims))
      if (typeof v === 'number' && v < 3.0) floorDims.push(`${c.id}:${k}=${v}`);
}
if(receipt&&!receipt.owned&&opt('--shot')&&existsSync(opt('--shot'))&&!items.some(i=>i.name==='trace-options')){
  try{
    const {recordShot}=await import('../adapters/trace.mjs');
    recordShot(receipt.dir,opt('--shot'),opt('--trace-stage','candidate'),opt('--repair-code'),verdict,items);
  }catch(e){
    push('L1','trace-shot','BLOCKED',e.message);
    counts.BLOCKED=(counts.BLOCKED||0)+1;
    if(!counts.FAIL){verdict='BLOCKED';exitCode=2;}
  }
}
const report = {
  schema: 'worldforge-verify/v1', runId, trace:receipt,
  stamp: new Date().toISOString(),
  level, set: setName, case: opt('--case'), limit,
  caseLib, verdict, exitCode,
  totalMs: now() - t0, counts, items,
  floorDimBelow3: floorDims.slice(0, 20),
  unverified: items.filter(i => ['UNVERIFIED', 'BLOCKED', 'SKIPPED'].includes(i.status))
    .map(i => `${i.layer} ${i.name}: ${i.detail}`),
  note: '机械 PASS 不代替看图; 自评不代替独立评审; 真实 GPU UNVERIFIED (SwiftShader); 历史定数不被复跑覆盖',
};
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 1));
const md = [
  `# 验证通路报告 ${stamp} level=${level} set=${setName}`,
  '',
  `终判 **${verdict}** (exit ${exitCode}), 耗时 ${(report.totalMs / 1000).toFixed(1)}s, ` +
  `计数 ${JSON.stringify(counts)}。${report.note}`,
  '',
  '| 层 | 项 | 状态 | 耗时s | 详情 |',
  '|---|---|---|---:|---|',
  ...items.map(i => `| ${i.layer} | ${i.name} | ${i.status} | ` +
    `${i.ms ? (i.ms / 1000).toFixed(1) : '-'} | ${String(i.detail).replace(/\|/g, '/')} |`),
  '',
  floorDims.length
    ? `地板维 (<3.0): ${floorDims.slice(0, 20).join(', ')}`
    : '地板维: 选定集无 dims 记录或无 <3.0 (无记录不等于达标)',
  '',
  '## 未验证/跳过清单',
  ...(report.unverified.length ? report.unverified.map(u => `- ${u}`) : ['- 无']),
].join('\n');
writeFileSync(join(outDir, 'report.md'), md);
if (has('--json')) console.log(JSON.stringify(report, null, 1));
else {
  console.log(md);
  console.log('报告:', join(outDir, 'report.md'));
}
process.exit(exitCode);
