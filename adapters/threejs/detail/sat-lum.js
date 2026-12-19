// detail/sat-lum @bound 饱和×亮度联动标定: hiSat回收不许以过暗为代价
// 病灶(rerun10 R4 glass): 只压min通道/加alpha回收饱和, hiSat .023->.119
// 但meanL .430->.399、dark .452->.508, 盲评输-0.3(过暗失通透)。
// 原理: HSL S>.85 有两条路——暗侧 mn/mx<0.081(压min, 必暗)与
// 亮侧 (1-mx)/(1-mn)<0.081(抬max通道趋1, 越亮越饱和)。
// Astra靶(rerun10 crop实测): hiSat像素平均L glass .614/halo .952/
// pelican .912, 即饱和质量住在中亮带; 只走暗侧回收必然与亮度对冲。
// 联动公式: 先按 requiredGainForHiSat 抬max通道(光/曝光/albedo增益),
// 再以 minCrush 补足剩余饱和; 两者同轮, 单改其一判未联动。
// 纯函数, 颜色为sRGB 0-1三元组, 可node单测。帧统计口径与
// spec/color-and-light.md §11 一致: L=cbrt(相对亮度), dark<.38,
// mid .38-.72, bright>=.72, hiSat=HSL S>.85, neutral=S<=.12。

export const HISAT_S = 0.85;
// S>target 的通道比阈值: mn/mx < k 或 (1-mx)/(1-mn) < k, k=(1-S)/(1+S)
export const satRatioK = (targetS = HISAT_S) => (1 - targetS) / (1 + targetS);

const clamp01 = (v) => Math.min(1, Math.max(0, v));

export function hslSat([r, g, b]) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!d) return 0;
  const l = (mx + mn) / 2;
  return l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
}

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export function percL([r, g, b]) {
  const y = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return y > 0 ? Math.cbrt(y) : 0;
}

// 均匀增益g(光强/曝光/albedo同乘)使该像素进hiSat所需的最小g(亮侧路)。
// 解 (1-g*mx)/(1-g*mn)=k => g=(1-k)/(mx-k*mn)。已达标返回<=1;
// 灰像素(mx=mn)增益永远救不了饱和, 返回Infinity——须先给色度再谈增益。
export function requiredGainForHiSat(rgb, targetS = HISAT_S) {
  const mx = Math.max(...rgb), mn = Math.min(...rgb);
  if (mx - mn < 1e-6) return Infinity;
  if (hslSat(rgb) > targetS) return Math.min(1, (1 - satRatioK(targetS)) / (mx - satRatioK(targetS) * mn));
  const k = satRatioK(targetS);
  return (1 - k) / (mx - k * mn);
}

// 给定max通道, 暗侧路允许的min通道上限 mn < k*mx; 亮侧路要求
// mx > 1-k*(1-mn)。两式供shader/材质参数反解, 不靠试剂量。
export const minCapDarkSide = (mx, targetS = HISAT_S) => satRatioK(targetS) * mx;
export const maxFloorBrightSide = (mn, targetS = HISAT_S) => 1 - satRatioK(targetS) * (1 - mn);

// 联动变换: ①全通道乘gain抬max(亮度与亮侧饱和同涨, 通道比不变)
// ②min通道向0压crush比例, 其余通道按(min,max)仿射重映射保max不动。
// crush=0即纯增益(不丢通透), gain=1即R4式纯压min(必暗, 慎用)。
export function satLumBoost(rgb, { gain = 1, crush = 0 } = {}) {
  const scaled = rgb.map((c) => clamp01(c * gain));
  if (!crush) return scaled;
  const mx = Math.max(...scaled), mn = Math.min(...scaled);
  if (mx - mn < 1e-6) return scaled;
  const mn2 = mn * (1 - clamp01(crush));
  return scaled.map((c) => clamp01(mn2 + ((c - mn) * (mx - mn2)) / (mx - mn)));
}

// 嵌套透明层alpha预算: n层每层a的总不透明度与反解(玻璃碗列类)。
// 总光学深度定版后单层a=1-(1-T)^(1/n); 层数翻倍不减a=叠加平均洗粉。
export const stackedAlpha = (a, n) => 1 - (1 - a) ** n;
export const perLayerAlpha = (total, n) => 1 - (1 - total) ** (1 / n);

// 帧级联动判定: base/var/target同口径统计对象
// {meanL,dark,mid,bright,hiSat}。回收率以target为分母; var相对base
// hiSat涨而meanL跌超容差=DARK_SAT(R4教训), meanL涨而hiSat跌=
// BRIGHT_WASH(曝光洗白), 双涨或一涨一平=COUPLED。
export function satLumVerdict(base, variant, target, { lumTol = 0.01 } = {}) {
  const dHi = variant.hiSat - base.hiSat;
  const dL = variant.meanL - base.meanL;
  const dMid = variant.mid - base.mid;
  const gap = target.hiSat - base.hiSat;
  const recovery = gap > 1e-6 ? dHi / gap : 0;
  let verdict = 'FLAT';
  if (dHi > 0.005 && dL < -lumTol) verdict = 'DARK_SAT';
  else if (dL > lumTol && dHi < -0.005) verdict = 'BRIGHT_WASH';
  else if (dHi > 0.005 && dL >= -lumTol) verdict = 'COUPLED';
  else if (dHi < -0.005 && dL < -lumTol) verdict = 'REGRESS';
  return {
    dHiSat: +dHi.toFixed(3), dMeanL: +dL.toFixed(3), dMid: +dMid.toFixed(3),
    hiSatRecovery: +recovery.toFixed(3),
    lumGapToTarget: +(target.meanL - variant.meanL).toFixed(3),
    verdict,
  };
}

// 起始档(measured, rerun10 crop靶 + rerun11 satlum两轮标定, 须按题复标):
// gain为大面/hero增益量级(曝光或光强或albedo乘子三选一声明),
// crush为min通道压制比例上限; 超上限先查面积/光比, 不硬凑剂量。
export const SAT_LUM_START = {
  // 嵌套透明+夜景: R4纯压min档crush等效~.5过暗; 联动档gain补亮
  // (背景/桌面中带填充+碗体max抬升), crush回落.25-.35保通透
  'transparent-night': { gain: [1.15, 1.35], crush: [0.25, 0.35], hiSatMeanL: [0.55, 0.68] },
  // 昼景大面(海/天/路): Astra hiSat住bright带, gain1.1-1.3抬max趋1
  // 即回收大半, crush只补.1-.2; 曝光全场抬会洗白hero白部, 优先大面albedo。
  // 实测修正(rerun11 pelican): ACES压缩使sRGB域gain1.13只回收hiSat
  // .029->.046, 天空HDR域gain1.45穿ACES才到.089且hiSatMeanL .56->.82;
  // 大面在HDR域著色时gain起始带按1.3-1.5标, sRGB域albedo仍1.1-1.3。
  'daylight-large-surface': { gain: [1.1, 1.3], gainHDR: [1.3, 1.5], crush: [0.1, 0.2], hiSatMeanL: [0.8, 0.95] },
  // 高调产品黄(halo型): 体像素gain~1.11进hiSat, 但ACES高光去饱和
  // 使实测回收打折; 先hero局部光, 不动全场曝光(底已bright)
  'highkey-product': { gain: [1.08, 1.18], crush: [0.15, 0.3], hiSatMeanL: [0.85, 0.96] },
};
