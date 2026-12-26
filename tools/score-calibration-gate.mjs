#!/usr/bin/env node
/**
 * score-calibration-gate.mjs — 自评校准硬门 (改进2, 2026-12-20).
 *
 * 病灶: 72h 10 例自评地板 2.45 vs 盲评 2.03, 高估 0.4; 全包
 * 既有口径自评通胀 0.2-0.7 (spec/score-loop.md §0)。旧纪律
 * 「自评只作迭代方向」靠自觉, 交付时仍报自评数。本门机械化:
 *   1. 交付分必须盲评口径: delivery.basis != 'blind' 即 FAIL
 *      (calibrated-self 只能作 provisional, 结论封顶 PARTIAL)。
 *   2. 自评只报校准区间: 校准点 = 自评 - 0.4, 区间 =
 *      [自评-0.7, 自评-0.2] (通胀带全宽), 地板维单独校准单独报,
 *      不许只报均值掩盖地板。
 *   3. 自评-盲评差 >0.2 触发复评: 均值差或地板维差任一
 *      |差| > 0.2 且无 reReview 记录 => FAIL (RE_REVIEW_REQUIRED);
 *      复评须第二盲评 (fresh judge), 复评后以复评盲分为交付口径
 *      并保留原差记录, 不许删账。
 * 规格: spec/score-loop.md §10; 验证口径
 * spec/validation-protocol.md §5/§6。
 *
 * 诚实边界: 本门查报分口径与校准账, 不判分数本身对不对;
 * 盲评是否真独立 (评审身份/匿名) 本门只查声明字段, 真伪靠
 * validation-protocol §10 程序与台账抽查。校准常数 0.4 来自
 * 单轮 10 例 (Lite 软件单帧), 是起始校准不是普适常数: 每轮
 * 盲评后应回写实测差, 差收敛到 <=0.2 后下调常数 (见 §10)。
 *
 * 用法: node score-calibration-gate.mjs <scores.json|-> [--json]
 * 退出码 0=PASS/WARN/PARTIAL, 1=FAIL, 2=用法/输入错误。
 */
import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CALIBRATION = {
  // 自评校准扣减点值 (72h 10 例实测高估 0.4, 起始校准)
  deduction: 0.4,
  // 通胀带 (score-loop §0 全包口径 0.2-0.7): 区间 = 自评 - 带
  inflationBand: [0.2, 0.7],
  // 自评-盲评差复评触发线 (改进2 验证目标: 下轮差 <=0.2)
  reReviewThreshold: 0.2,
  scale: [1, 5],
};

const r3 = v => +v.toFixed(3);
const clampScale = v => Math.min(CALIBRATION.scale[1],
  Math.max(CALIBRATION.scale[0], v));

/** 单分校准: 点值扣 0.4, 区间扣通胀带全宽, 钳制到量表并标注。 */
export function calibrateScore(selfScore) {
  if (!Number.isFinite(selfScore) || !(selfScore >= CALIBRATION.scale[0] && selfScore <= CALIBRATION.scale[1])) {
    throw new RangeError(`selfScore ${selfScore} 出五维量表 [1,5]`);
  }
  const rawPoint = selfScore - CALIBRATION.deduction;
  const rawLo = selfScore - CALIBRATION.inflationBand[1];
  const rawHi = selfScore - CALIBRATION.inflationBand[0];
  return {
    self: selfScore,
    calibrated: r3(clampScale(rawPoint)),
    interval: [r3(clampScale(rawLo)), r3(clampScale(rawHi))],
    clamped: rawPoint !== clampScale(rawPoint)
      || rawLo !== clampScale(rawLo) || rawHi !== clampScale(rawHi),
  };
}

/** 一组维度分校准: 逐维 + 均值 + 地板维 (地板不靠平均)。 */
export function calibrateDims(selfDims = {}) {
  const dims = {};
  for (const [k, v] of Object.entries(selfDims)) dims[k] = calibrateScore(v);
  const entries = Object.entries(selfDims);
  if (!entries.length) return { dims, mean: null, floor: null };
  const meanSelf = entries.reduce((s, [, v]) => s + v, 0) / entries.length;
  const [floorDim, floorSelf] = entries.reduce((a, b) => (b[1] < a[1] ? b : a));
  return {
    dims,
    mean: calibrateScore(r3(meanSelf)),
    floor: { dim: floorDim, ...calibrateScore(floorSelf) },
  };
}

/**
 * 报分硬门。输入:
 * {
 *   selfDims: {hook,composition,light,material,motion} (1-5),
 *   blindDims?: 同上 | null,
 *   blindMeta?: {independent: bool, judges: number, anonymous: bool},
 *   delivery: {basis: 'blind'|'calibrated-self'|'self',
 *              mean?: number, floorDim?: string, floor?: number},
 *   reReview?: {done: bool, blindDims: {...}, note?: string}
 * }
 * 返回 {verdict, calibrated, diff, deliveryCheck, fails, warns, notes}
 */
export function scoreCalibrationGate(input = {}) {
  const fails = [], warns = [], notes = [];
  const selfDims = input.selfDims ?? {};
  if (!Object.keys(selfDims).length) fails.push('缺 selfDims: 无自评账不可校准');
  let calibrated = null;
  try { calibrated = calibrateDims(selfDims); }
  catch (e) { fails.push(e.message); }

  // --- 盲评有效性声明 ---
  const validDims = dims => dims && typeof dims === 'object' && !Array.isArray(dims)
    && Object.keys(dims).length > 0 && Object.values(dims).every(v =>
      Number.isFinite(v) && v >= CALIBRATION.scale[0] && v <= CALIBRATION.scale[1]);
  const blindDims = validDims(input.blindDims) ? input.blindDims : null;
  if (input.blindDims != null && !blindDims)
    fails.push('blindDims 须为非空维度表，分数须为 [1,5] 有限数');
  const reviewed = input.reReview?.done === true;
  if (reviewed && !blindDims) fails.push('复评须有原始 blindDims 和独立盲评声明');
  if (reviewed && !validDims(input.reReview.blindDims))
    fails.push('reReview.blindDims 缺失或非法: 复评无分或超出 [1,5]');
  if (reviewed && blindDims && validDims(input.reReview.blindDims)
    && Object.keys(blindDims).some(k => !Object.hasOwn(input.reReview.blindDims, k)))
    fails.push('复评缺少原盲评维度');
  for (const k of ['mean', 'floor']) {
    const v = input.delivery?.[k];
    if (v !== undefined && (!Number.isFinite(v) || v < 1 || v > 5))
      fails.push('delivery.' + k + ' 必须是 [1,5] 有限数');
  }
  if (blindDims) {
    const meta = input.blindMeta ?? {};
    if (meta.independent !== true) {
      fails.push('blindDims 未声明 independent=true: 非独立评审不算盲评口径');
    }
    if (!Number.isInteger(meta.judges) || meta.judges < 2) {
      warns.push(`盲评 judges=${meta.judges ?? 0} <2: 单评审结论降方向证据 (validation §5)`);
    }
    if (meta.anonymous !== true) warns.push('盲评未声明 anonymous=true');
  }

  // --- 自评-盲评差与复评触发 ---
  let diff = null;
  const effectiveBlind = (reviewed && blindDims && validDims(input.reReview.blindDims))
    ? input.reReview.blindDims : blindDims;
  if (blindDims && Object.keys(selfDims).length) {
    const common = Object.keys(selfDims).filter(k => Object.hasOwn(blindDims, k));
    if (!common.length) fails.push('selfDims 与 blindDims 无共同维度, 差不可算');
    else {
      const perDim = {};
      for (const k of common) perDim[k] = r3(selfDims[k] - blindDims[k]);
      const meanDiff = r3(common.reduce((s, k) => s + perDim[k], 0) / common.length);
      const floorDim = common.reduce((a, b) => (blindDims[b] < blindDims[a] ? b : a));
      const floorDiff = perDim[floorDim];
      const maxAbsDim = common.reduce((a, b) =>
        (Math.abs(perDim[b]) > Math.abs(perDim[a]) ? b : a));
      diff = { perDim, meanDiff, floorDim, floorDiff, maxAbsDim,
        maxAbsDiff: perDim[maxAbsDim] };
      const trigger = Math.abs(meanDiff) > CALIBRATION.reReviewThreshold
        || Math.abs(floorDiff) > CALIBRATION.reReviewThreshold;
      if (trigger && !reviewed) {
        fails.push(`RE_REVIEW_REQUIRED: 自评-盲评均值差 ${meanDiff} / 地板维(${floorDim})差 ${floorDiff}, 任一 |差|>${CALIBRATION.reReviewThreshold} 触发复评 (第二 fresh judge), 复评前交付分冻结`);
      } else if (trigger && reviewed) {
        notes.push(`原差 均值 ${meanDiff}/地板 ${floorDiff} 已复评, 交付口径改用复评盲分, 原差保留入账`);
      }
      if (meanDiff > CALIBRATION.inflationBand[1]) {
        warns.push(`均值高估 ${meanDiff} 超通胀带上沿 0.7: 校准常数可能低估, 本轮后回写`);
      }
    }
  }

  // --- 交付分口径 ---
  const delivery = input.delivery ?? {};
  let partial = false;
  if (!delivery.basis) {
    fails.push('缺 delivery.basis: 交付分必须声明口径 (blind/calibrated-self/self)');
  } else if (delivery.basis === 'self') {
    fails.push('delivery.basis=self: 自评原分不许作交付分 (高估 0.4 实测), 至少报校准区间, 正式交付须盲评');
  } else if (delivery.basis === 'calibrated-self') {
    partial = true;
    notes.push('delivery 为校准自评: 仅 provisional, 结论封顶 PARTIAL, 不作达标/选优依据');
    if (delivery.mean !== undefined && calibrated?.mean
      && Math.abs(delivery.mean - calibrated.mean.calibrated) > 0.05) {
      fails.push(`delivery.mean=${delivery.mean} 与校准点 ${calibrated.mean.calibrated} 不符: 校准自评须报自评-0.4 点值+区间`);
    }
  } else if (delivery.basis === 'blind') {
    if (!effectiveBlind) {
      fails.push('delivery.basis=blind 但无 blindDims/reReview.blindDims: 盲评口径无分可依');
    } else {
      const vals = Object.values(effectiveBlind);
      const blindMean = r3(vals.reduce((s, v) => s + v, 0) / vals.length);
      const [blindFloorDim, blindFloor] = Object.entries(effectiveBlind)
        .reduce((a, b) => (b[1] < a[1] ? b : a));
      if (delivery.mean !== undefined
        && Math.abs(delivery.mean - blindMean) > 0.05) {
        fails.push(`delivery.mean=${delivery.mean} 与盲评均值 ${blindMean} 不符 (>0.05): 交付分须等于盲评口径实算`);
      }
      if (delivery.floor === undefined || !delivery.floorDim) {
        fails.push('delivery 缺 floorDim/floor: 地板维必须单列, 不许只报均值掩盖地板');
      } else if (delivery.floorDim !== blindFloorDim
        || Math.abs(delivery.floor - blindFloor) > 0.05) {
        fails.push(`delivery 地板 ${delivery.floorDim}=${delivery.floor} 与盲评地板 ${blindFloorDim}=${blindFloor} 不符`);
      }
    }
  } else {
    fails.push(`delivery.basis=${delivery.basis} 非法 (blind/calibrated-self/self)`);
  }
  if (!blindDims && delivery.basis !== 'blind') {
    partial = true;
    notes.push('无盲评: 本轮分数只作迭代方向, 下轮自评-盲评差目标 <=0.2 无法验证');
  }

  const verdict = fails.length ? 'FAIL'
    : partial ? 'PARTIAL'
    : warns.length ? 'WARN' : 'PASS';
  return { verdict, calibrated, diff, fails, warns, notes };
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
    console.error('usage: node score-calibration-gate.mjs <scores.json|->');
    process.exit(2);
  }
  let input;
  try {
    input = JSON.parse(arg === '-' ? readFileSync(0, 'utf8') : readFileSync(arg, 'utf8'));
  } catch (e) {
    console.error('input error: ' + e.message);
    process.exit(2);
  }
  const result = scoreCalibrationGate(input);
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.verdict === 'FAIL' ? 1 : 0);
}
