# stylize-system @approx
状态: PARTIAL（未独立评审，真 GPU/真机 UNVERIFIED；分级见 spec/astra-gallery-mechanisms.md §15）

> 参考实现（可移植）：理论/参数见 spec/astra-gallery-mechanisms.md §7，本文件只留用法与验证记录。
来源: 2026-12-19 Astra Worlds 画廊提炼（世界 #31 #48 #26 #13 #05 #01 #32，见规格 §1）;
单测 tests/stylize-system.test.mjs（断言数运行取，不存放）,独立评审待定,未实渲验证。

## 机制（纯函数核,零依赖）
- **Oklab**: 线性sRGB→LMS→立方根→Lab 两个矩阵（Ottosson 公开定义=公共数学,白点 D65 锚定）。
  与 detail/color-kernels 的 CIE Lab 并列不重复:那边供验收 ΔE2000,这边供实时量化
  （感知均匀,L/C 天然分离）。失败模式:把 sRGB 编码值当线性光喂进来,量化色板整体偏亮。
- **分离量化+有序抖动**: posterizeOklab 在 Oklab 空间对明度 L 与色度幅值 C 分别量化
  （lSteps/cSteps 非对称）,色相不动;bayer 阈值在量化前加到 L/C 上,幅度明度略大于色度
  （ditherAmpL/ditherAmpC 非对称,防色块发灰）。**cSteps 默认 28、起始带 26–40**
  （2026-12-19 第2轮D组色块矩阵标定:色度网格铺满 [0,1] 而真实 C≲0.35,
  cSteps=11 时淡色整片量成灰、18 仍灰化+膨胀;判据 stepC/2<Cmin ⇔
  cSteps>1+1/(2·Cmin),Cmin=.02→≥27,探针 28 灰化 0/色度误差均值 .009）。
  **amp 以量化步长为单位**（实际量=amp×step×(bayer-.5),峰峰值=amp 步）,
  默认 .25/.15 步、起始带 ampL .1–.3/ampC .05–.2 且 ampC<ampL（同轮探针:
  平色棋盘分裂色阶占比≈amp,.4→40% 平灰分裂成两级棋盘噪,.25→24%）;
  2026-12-19 前 amp 是 Oklab 绝对单位,.4≈4.4 步峰峰,平灰输出噪声带且红偏——
  旧调用方数值不变即自动落入合理量级,要复现旧幅度须 amp=旧值/step（不推荐）。
  色度抖动按 min(1,C/stepC) 门控:C=0 零注入（否则 hue=0 假色度沿 +a 轴注入）,
  C≥1 步全量。ditherPhase 由调用方按像素给（如 ((x&3)+((y&3)<<2))/16）,
  经标量保住 bayer 的 2D 有序结构。失败模式:amp>1 过抖,亮/暗端被钳、均值偏;
  cSteps 下探带外淡色发灰。
- **高度色带**: heightBand 按 stops 硬分档,抖动抖「边界高度」而非颜色插值——版画感来自硬边。
  无抖动时边界归下档。
- **toon 光带**: toonRamp 阶梯系数;keyFillBands 固定 key/fill 双方向光带（key 三档阶梯,
  fill 侧平滑带,gain 起始带 .35）;双面法线翻转由调用方在算 ndl 前做（n·eye<0 则翻）。
  styleBlend 同一材质卡通↔写实连续混合,k 钳 [0,1],标量或逐通道皆可。
- **阴影=色相偏移**: shadowHueShift 深影偏 cool（天光）浅影偏 warm（反弹光）,输出按原 luma
  重标定——阴影不破坏画面明度结构。失败模式:阴影色本身 luma=0（纯黑）会抛错,是守卫不是 bug。
  lit 与影色支撑集不交（如纯蓝×纯红,v=0）时乘性 tint 搬不动色相、保 luma 无解,
  按 v→0+ 连续延拓返 lit 本身（曾除零 NaN）。
- **深度描边**: depthEdgeMask 右/下邻域深度差 > 阈值×(1+depth·depthScale):深度越大阈值越大,
  同样相对阶跃在任何距离都检出→距离无关线宽。neighboursDepth 传该像素的右/下邻域深度。
  **threshold/edgeThreshold 是相对量,无跨场景通用值**:起始带由场景量夹出
  g<threshold<j,g=连续表面逐像素相对梯度 max(Δd/(1+d·depthScale))
  （地面 2→42m:256 行 g≈.052、1080 行 .012;旧默认 .01≤g 故墨占 57%）,
  j=最小轮廓相对阶跃 (bg-d)/(1+d·depthScale)（远低对比 50→60m j≈.20）;
  典型带 .08–.3、默认 .15（2026-12-19 第2轮D组探针:地面干净且 50→60m
  轮廓检出,旧默认 .2 漏描它）。**深度须线性**:NDC/深度纹理值直喂无通用
  阈值（NDC 阶跃随距离衰减两个量级,默认阈值下墨占比恒 0）,先用
  ndcDepthToLinear(ndc,near,far) 转线性视距再描边。**深度三域**（第3轮G组，
  spec §15 第6项）:线性视距（描边输入）/[0,1] 深度纹理值（three/WebGPU，
  ndcDepthToLinear）/GL NDC z∈[−1,1]（detail/software-raster 的 fb.depth，
  clear=1，glNdcDepthToLinear）。任一 NDC 域直喂描边墨量恒 0；GL z 直喂
  ndcDepthToLinear 更阴险:z<0 抛错、z≥0 静默错约一半（探针 near=.5/far=200:
  6m 报 3.05m、60m 报 35.3m）。**墨线双口径**:depthEdgeMask 默认 'forward'
  （只查右/下邻域有向差，墨落近侧右/下两边，末行/末列永不落墨）与
  outlineThenPosterize 默认 'abs'（|差| 对所给邻域全判）同参数墨量差至 4 倍
  （探针 64×64、24×24 物体 6m/背景 60m:forward 47、abs 右/下邻域 95、
  abs 四邻域 188；两因子各 ×2——有向/绝对值×邻域边数，调 threshold 对不齐，
  低对比时 abs 远侧阈值按背景深度更严、倍数非恒定）。统一 opt-in:
  depthEdgeMask {mode:'abs'} 与 outline 四邻域逐像素等价；outline
  {edgeMode:'forward'} 只给右/下邻域（末行/末列不给邻域）与 mask 默认等价。
  默认不变:forward=1px 近侧细线，abs 四邻域≈2px 全周粗线，选口径即选线型。
- **厚涂笔触**: paintShade 一张笔触图三通道语义 R=明度扰动、G/B=冷暖偏移;全场共享同一张
  笔触图是风格一致性的来源。中性笔刷 (.5,.5,.5) 恒等;输出可能越 [0,1],裁剪由调用方显式做。
- **菲涅尔边光**: rimLight = color·strength·(1-|n·v|)^power（n/v 先归一,
  括号项钳 [0,1]:法线∥视线舍入使括号为负小量时 pow(负,分数)=NaN）。
- **链序**: outlineThenPosterize 先描边后量化——量化放描边之后,墨线不被抖动/色阶吃掉。
- **入参纪律（2026-12-19 打磨）**: 颜色须有限三元组、steps 须整数≥2、amp/threshold/power 等须有限
  且量纲合法,NaN 不再静默落首档/返 undefined/全墨,一律抛错。styleBlend 两侧形态须一致
  （标量×数组曾静默 NaN）。例外:depth 允许 Inf（天空远平面,与有限邻域差为 Inf 检出天际线;
  NaN 深度像素静默无边,调用方清 NaN）。负深度属错域（多半 NDC 直喂）不抛错以保
  直喂陷阱口径,但描边阈值钳 ≥0,平坦负深度不再全墨（结果仍无意义,先按域换算）。

## 用法
```js
const S = await import(A + 'stylize-system.js');
const cfg = { lSteps: 12, cSteps: 28, ditherAmpL: .25, ditherAmpC: .15 }; // amp 单位=量化步长
function shadePixel(rgb, depth, nb, px, py) { // depth/nb 须线性深度,NDC 先 ndcDepthToLinear
  const phase = ((px & 3) + ((py & 3) << 2)) / 16;  // bayer 相位,保 2D 有序结构
  return S.outlineThenPosterize(rgb, depth, nb,
    { ...cfg, edgeThreshold: .15, depthScale: 1, ditherPhase: phase }); // edgeThreshold 相对量,带 .08–.3
}
// software-raster 帧缓冲深度是 GL NDC z∈[-1,1]，先换算再描边（直连墨量恒 0）:
const linDepth = fb.depth.map(z => S.glNdcDepthToLinear(z, near, far));
const inkMask = S.depthEdgeMask(linDepth, fb.w, fb.h);            // forward 口径
const inkMaskAbs = S.depthEdgeMask(linDepth, fb.w, fb.h, { mode: 'abs' }); // 与 outline 四邻域等价
// three/WebGPU 深度纹理 [0,1] 则走 S.ndcDepthToLinear(d, near, far)。
const lit = S.keyFillBands(ndlKey, ndlFill);
const out = S.styleBlend(albedo.map(a => lit * a), pbrColor, uToon); // 两侧同为三元组,标量×数组会抛错
const shadow = S.shadowHueShift(c, warmShadow, coolShadow, visibility);
const band = S.heightBand(worldY, [[0, seaRGB], [6, shoreRGB], [24, rockRGB]], { ditherAmp: 1.5, ditherPhase: phase });
```

## 验证记录
- 单测覆盖: Oklab 白点(L≈1,a≈0,b≈0)/往返 1e-9/红a>0 蓝b<0 黄b>0/线性红公开样例锚定;
  bayer 2×2 已知矩阵+各档 n² 互异值域 [0,1);posterize 渐变 distinct≤lSteps、无抖动均值误差
  <半级、有抖动(16 相位平均)更接近、色相保持、幂等; heightBand 边界 16 相位混合比例恰 1/2;
  toonRamp 单调+取值个数=values 长度; shadowHueShift 全 visibility luma 保持 1e-6、vis=1 恒等;
  depthEdgeMask 平坦零/阶梯检出/2 倍深度同相对阶跃仍检出; paintShade 中性恒等+方向单调;
  rimLight 正对≈0 掠射 1; 链序=手工两步组合;守卫负对照（非法 n/档数/阈值序/掩码尺寸/零 luma）。
  回归（2026-12-19）: 文档示例 cfg 平灰 16 相位全中性/L 峰峰≤1 步/均值无红偏,
  ditherAmpC=2 平灰仍中性（无彩色门控）,近灰中性而真彩色保色度,amp=1 恰 1 步峰峰;
  描边默认参数斜面 5% 阶跃不墨、2 倍轮廓墨（outlineThenPosterize 与 depthEdgeMask 同）。
  第2轮D组标定回归:默认 cSteps 淡色(C≈.043)保色度>70%（cSteps=11 时量成 0）、
  默认 dither 平灰分裂 23/96 色阶（≈ampL）、NDC 深度直喂墨占比 0 而
  ndcDepthToLinear 后轮廓检出、默认阈值 .15 检出 50→60m 远轮廓。
  打磨回归（2026-12-19）:bayer phase NaN、steps 非整数/Inf、amp NaN、heightBand y NaN/stops 乱序、
  toonRamp x NaN、styleBlend 形态不一致、depthEdgeMask w 非整数/threshold NaN、rimLight 负 power
  （正对曾返 Inf）、outline 负 edgeThreshold（平坦区曾全墨）均抛错;depth=Inf 天空仍合法。
- 第3轮G组回归:墨量对账 47/95/188、mask abs=outline 四邻域逐像素、
  outline edgeMode:'forward'=mask 默认逐像素、forward 末行/末列不落墨（旧行为）、
  glNdcDepthToLinear 锚点与直喂错值、真 raster 场景（6m 物体/60m 背景）
  直连墨 0 而换算后检出且中心/角深度对账、未知 cfg 键抛错而共享 cfg 照常。
- 第4轮J组回归（模糊探针）: rimLight 法线∥视线+分数 power 不再 NaN（含大分量溢出）；
  shadowHueShift 支撑集不交返 lit 不 NaN；负深度平坦区两口径+outline 不再全墨；
  threshold=0 时 Inf 天空天际线仍检出（曾 0×Inf=NaN 吞边）。
- 失败模式: 量化链在 sRGB 编码域做会整体偏亮(必须线性光);描边若放量化之后会被抖动糊掉;
  深度描边用固定阈值时远处线变粗——必须 depthScale;amp 按旧绝对单位理解会过抖 10 倍量级;
  edgeThreshold 取 .01 量级墨线淹没斜面;NDC 深度直喂描边墨线恒 0（先按域线性化，
  GL z 走 glNdcDepthToLinear、[0,1] 走 ndcDepthToLinear，混用静默错约一半）;
  两描边口径混用墨量差至 4 倍（forward/abs 须显式选，见上）;
  cSteps 取 11 量级淡色发灰、ampL 取 .4 量级平色棋盘噪。
- UNVERIFIED: 未实渲验证（全部纯函数,无 GPU 环节）;Oklab 正向常数按公开定义手写
  （白点/往返/原色方向/公开样例四重锚定）,逆矩阵不抄 10 位舍入表、由正向矩阵载入时求精确逆
  （舍入表对合误差实测 ~2.6e-7,精确逆后往返达 float64 舍入级）;白点映射 (1±4e-8,0,0),
  由公开常数自身的 10 位舍入决定。lSteps/cSteps/抖动幅度/keyValues/fillGain/edgeThreshold/
  paintShade 冷暖半量因子 皆起始带(tuned),不是真理值。
