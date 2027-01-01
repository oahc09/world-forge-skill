# 渲染质量提升总览清单（杠杆排名 + 口径裁决）

> 本文件是**索引与裁决层**，不是新理论：每行杠杆的原理、参数全表与
> 验收细节在「主 spec 章节」列指向的文件里，此处只给起始档一行数值、
> 验收工具与失败签名。数值全部抄自现有 spec/工具（2026-12-17 核对
> color-and-light / render-systems / first-draft-protocol / geology-assets
> 及 tools/first-draft-gate.mjs 源码）；本文件新定的只有排序与 §2 的
> 口径裁决规则，规则中新出现的组合方式标 tuned，数字本身不新编。
> 真实 GPU 帧时间一律 UNVERIFIED（SwiftShader 出图），下表不重复标注。

## 0. 排序口径与证据强度分级

排序 = 已验证增益 × 证据强度 × 适用面。窄域专项（删株、岩体穿插）
单项增益可以很大，但只在特定病灶场景成立，故排在通用杠杆之后并
在「适用条件」列写死触发条件——排名低不等于增益小，等于**先查
通用项、命中病灶再用专项**。正确性二值项（HDR 链序）增益不以
分数计，按「错了全场标定失效」排在材质细化之前。

证据强度：**A** 多题/跨题复现 + 独立评审；**B** 单题隔离实验或
配对盲评（单评审方差 0.3–0.5，只认轮内配对，geology-assets §10）；
**C** 数学/kernel 真值已验、感知增益未标定；**D** tuned 起始值/
作者自述。结论强度不超证据强度：B 级增益不许写成普适常数。

## 1. 杠杆总表（15 项）

| # | 杠杆 | 适用条件 | 起始档（一行数值） | 验收工具与阈值 | 失败签名 | 主 spec 章节 | 生成件 | 证据 |
|---|---|---|---|---|---|---|---|---|
| 1 | 取景夺权 | 一切封面/单主角题；先于材质 | 主导边占幅 0.55–0.95（封面 0.70–1.00、占高档 0.70–0.85）、UI≈0（≤1 行 caption） | `first-draft-gate form --hero-width/--hero-share`（+贴边裁切 `--bleed`）；declare 占幅与实测 bbox 偏差 ≤10% | 主体小、UI 盒子压主体、材质投入不可见 | light-and-material §材质形体；first-draft §1–2；graphics-foundations §FOV-占幅 | helpers/camera-table、detail/composition-anchor | A：五题 hook/构图普遍 3→4 |
| 2 | 价值场：中性底 + 高饱和强调 | 一切昼景/风格化题；调性开工前锁定 | target 口径：meanL 0.48–0.62、中带 ≥0.38、暗带 ≤0.30、中性 0.15–0.40、hiSat(S>0.85) 0.03–0.15、主族 top1 0.45–0.65 | `first-draft-gate target <ref.png>` 采靶、成品同命令对靶；灰度帧主体可分 | 中性过冲全场洗白（中性 95.5% 实证）或饱和摊中段无峰值、整幅偏暗中间调饥饿 | color-and-light §0–§3、§8；first-draft §1 | detail/color-order、detail/value-gradient | A：12 题诊断（暗带 +17.9pp、平涂 +18pp 为最大系统差） |
| 3 | 形体先行（灰模门） | 一切题；hero 无标准件时先建件再开题 | 灰模判据：纵深三层价值差 ≥0.10（form 门三分带 ≥0.06）、背景层顶带边缘 ≥0.02 或顶-中 ΔL ≥0.06 | `first-draft-gate form` 主角色 bbox + 纵深三层，任一 MISS 退出码 1；灰模帧亲眼看 | 团块靠纹理救、椭球+锥头读潜艇/火箭、代理 PASS 主角缺席 | first-draft §2、§14；vegetation-and-forms / biological-assets | forms/* 标准件、detail/proportion | A：held-out 全线教训（形体/材质地板决定胜者线） |
| 4 | 多候选筛选 | 一切一稿题；形体弱时须含构图/形体变体 | 默认 3 候选（光色×构图至少一维真不同）、多样性 <0.08 判同质、地板维 <3.0 淘汰 | `first-draft-gate candidates scores.json` 出均值/胜者/筛选增益；独立评审五维 | 同骨架换色温冒充 3 候选、增益收窄（+0.13 实证）、自评选优 | first-draft §3；multi-candidate | detail/candidate-screen | A：筛选增益约 +0.3 多题复现；增益不冒充整体变强 |
| 5 | IBL 标定 + EV 锚 | 一切 PBR 场景；金属/玻璃/水必接 | 环境总量昼景 0.35–0.55（IBL 占 0.7–0.85）；逐材质 地面/植被 0.22–0.24、墙 0.36、石瓦 0.42、塑料 0.48、金属 0.82–1.30、玻璃 1.25、水 1.05；R 晴空正午 0.15–0.30；EV100 正午 14/阴天 12–13/日落 10–11，EV 只做 ±0.3 档收尾 | 白炉比 0.95–1.05；金属球三段（天空亮部/暗带/地面色）可读；阴影采样比 ≈ R/(1+R) | 双份/三份环境光洗白、金属死黑或一片白、换 env 全场曝光漂移 | color-and-light §6.1–6.6；render-systems §2–3 | systems/ambient-system、skybox、lighting.makeEnvIBL（envmap-darkband 棚拍窗条专用档）、post-system sceneCubemapIBL | B：系统件标定 + 三题实测；系数 tuned |
| 6 | HDR 链序 + 输出变换所有权 | 一切带 post 链或自定义 shader 场景 | 全链线性 HDR、中间缓冲显式 HalfFloat、ACES+曝光+sRGB 只在输出级一次；太阳盘/emissive 核心 2–8、灯条 1.2–2.6、漫反射 ≤~1.2 | 探针法实测所有权（render-systems §7）+ 自定义 shader 清单逐项对表；lint 输出块 WARN 人工确认 | 缺块：天空/水发白且调曝光不动它；双块：局部过艳脱节；UnsignedByte 缓冲 >1 钳死无报错 | color-and-light §6.7；render-systems §7、§9.1；particles-and-post §2.1 | systems/post-system makePostChain | A：三题成对实证（补块/撤块双向） |
| 7 | 材质标定到肉眼可辨（tile 米制） | 一切程序材质；大面先查 | tileMeters 一周期真实米数反推 repeat（禁裸 repeat）；可见性 hStd ≥0.04 或 tintStd ≥0.02（光滑类豁免标注）；缝压暗 ≥25% | material-router `visibilityAudit()` 32 类全过；`saturationAudit`+`heroColorClearance` declare 必跑 | 假换：repeat 3 铺 360m 纹理不可读；换了看不出来=没换 | first-draft §8、§12–13；theory-and-evidence §验证定数台账 | materials/material-router（TILE_METERS/applyToScene autoTile） | B：32 类审计 + held-out 材质维 2.0→2.5→3.0 |
| 8 | 平涂治理 | flat[target] >0.48 或大面无梯度 | flat[target,800] ≤0.48；逐大面归因（天空/山体/地面分带）先行；接触/阴影/IBL 切梯度 | `first-draft-gate target` flat 项，同分辨率对照、报数带分辨率 | 平涂 80.6%（一格 48m）；只治小件不治占幅最大的两块 | color-and-light §0.4-6、§8–9 | systems/pbr-texture、shadow-system、ambient-system | B：盐田题 80.6%→53.2%→40.5%（spec 口径）单题迭代 |
| 9 | PCSS 接触影（变半径 + 接地） | 有方向光 + 英雄接地；阴天仍须接触影 | θ 风格化默认 0.05 rad（硬 0.01–0.03/软 0.10–0.15）；blocker 12 + filter 16 tap（移动 8/12）；半影半径封顶 40 texel；接触半径/footprint 0.05–0.15、接触带亮度比 0.55–0.80、贴片 opacity 0.30–0.55、AO 封顶 ≤0.45 | 接触硬化同帧（贴地锐/远离柔）；peter-panning 间距 ≤2px；bypass 关接触影悬浮感可感知 | 等宽糊影、贴地也虚发飘、acne 条纹、阴影纯黑（环境填充缺失非影参数） | color-and-light §4–5；render-systems §4 | systems/shadow-system（enablePCSSShadows）、post-system bakeContactAO | B：PCSS 影边过渡中位 4px/max 16px vs PCFSoft 1px |
| 10 | GI 染色 + ambient 阴影墙分档 | 室内外同框、红墙反弹、整面阴影墙 | shadowWall 分档：narrow<0.15 ambient 0.12–0.20；band 0.15–0.35 → 0.20–0.32；wall 0.35–0.55 → 0.32–0.45 或 0.20–0.30+bounceFill；dominant>0.55 → 0.40–0.55+bounceFill 必开；strength 0.55 任意 ambient 在双份线内、0.8 须 ambient ≤0.2 | form 门 `shadowWall` 实测 tier 对 declare；双份线全场 meanR 相对无 GI ≤+10%；染色 ROI 选阴影侧中性面 R/B 对照 | ambient 按双份线定压黑大墙（暗带 0.46 后墙近黑）；探针捕获成本爆炸 | render-systems §9.2–9.4；first-draft §9–11 | systems/gi-system（ambientForShadowWall/ambientStrengthCheck）、ambient-system 进深 AO | B：茶馆/山门两题分档成立；GI+AO 合并消融 +0.90 不拆单项 |
| 11 | bloom / ACES / 暗角联动 | 夜景/发光事件；emissive 与 bloom 同表标定 | bloom HDR 阈值约 1.0 起步或 p99 只溢最亮 ~1%、强度自然 0.2–0.5、扩散 0.5–0.7；emissive 核心/窗 2.6 起始（冰教堂回收档 2.0/1.75 + {thr 1.0, str 0.38, rad 0.5}）；暗角 0.2–0.35（上限约 0.45）、颗粒 0.01–0.03 | bloom 开启帧上复测暖占比/分带；邻面像素采样无染色超带；bypass 逐项关/开增益可指认 | bloom 染墙（冷墙变 beige）、白墙雪面整片溢光、CSS+输出级双暗角 .58 级压暗 | color-and-light §6.8；particles-and-post §2.2/2.5/2.6；render-systems §7 | systems/post-system（bloom 预设/bloomThresholdFor） | B：三题联动实测；预设值 tuned |
| 12 | 片元颗粒 surface + 叶簇场 | 团块冠层/崖面表面平、顶点颗粒块化 | 叶簇场簇约 0.45×0.2m + 0.18m 叶尖 + 1.1m 大簇、amp 1.25 已测组合档（1.45 显脏、1.85 过冲）；崖面颗粒多尺度 0.16/0.45/1.3m、均值 1、fwidth 淡出；顶点颗粒乘子 ±4% | 像素审计 changedFrac/MAD（增量认 MAD 不认 changedFrac>8）；明度/层界守恒 | amp 0.34 changedFrac 0.000 假机制；amp 1.5 霉斑；顶点 locus 块化+层界对比回落 | geology-assets §10、§12 | 无包内独立生成件（实验配方，落地中）；systems/vegetation-system 叶簇壳层为近亲非同件 | B：隔离实验专项；下探单独零转化不宣称平台 |
| 13 | 混合删株 mix8 | 植被拥挤、巨株压画面（150 株量级物集） | 总删量 40–45% 前沿内先删可见巨株 6–8 株（约 4–5%）+ 余量分层补足；排序键=可见投影面积×s²/dist²；嵌套幸存集（排序冻结、frac 截断） | 像素差分/foreCover；删量守恒对照；10 株无增量、16 株丰满塌陷为过冲边界 | 纯删大株丰满塌陷；非嵌套图案删 45% 的 MAD 反小于删 40%（图案混杂） | geology-assets §12 | 无包内生成件（实验配方，落地中） | B：跨题复现 +1.0；删株是使能项非增益项、清爽/丰满权衡前沿 |
| 14 | 岩体穿插破贴纸 | 崖灌木/扁椭球贴纸感、剪影地板 | 每丛 2 块崖色棱面岩块嵌入前缘、定版 2 块 ×0.85（areaProxy 约 2.0；×0.90→1.00 陡峭过冲）；depth/w 约 0.83 起始 | 专项盲评（1.5→3.5 为该专项分）；同面积咬合点数优先于单块面积 | 岩色靠崖/贴根下移负转化；横长棱片读悬空托盘；拥挤代价与删株同账未记 | geology-assets §12 | forms/rock（boulder/outcrop 可作岩块源，穿插配方本身落地中） | B：单场景专项破地板；身份串位为骨架依赖，先多骨架普查 |
| 15 | AA 链（specular AA / TAA / MSAA 兼容） | 高频法线闪烁、运动/交互题、composer 链 | MSAA：HDR RT 显式 samples（post-system 默认 4、0 关）；specular AA α'=√(α²+min(k·σ²,cap))、k 0.5/cap 0.25 起始；TAA α 0.1 起始、Halton jitter ≤0.5px、depthReject 0.05；TAA 开则 FXAA 关、MSAA 二选一（samples=0） | 微移 0.5° 两帧差分闪烁区；TAA 平移 60 帧时域方差较 FXAA 基线降 ≥50%、静止 16 帧 PSNR（起始带须标定）；bypass 三帧归因 | 开 post 未设 samples MSAA 静默失效只剩 FXAA；无 jitter 纯累积=模糊冒充 TAA；k 过大毛玻璃 | graphics-foundations §3；particles-and-post §2.1 | systems/specular-aa、taa-system、post-system | C：resolve/specular 数学真值已验（D 积分 1.0001），感知与帧时间未标定 |

使用顺序即开工顺序（first-draft §0 不可跳段）：declare 靶+预算
（#1 #2）→ 灰模门（#3）→ 3 候选（#4）→ 机械门禁 → 胜者叠
#5–#15 中命中病灶项 → 复跑全门。任一段 FAIL 回该段修，不许靠
后段补偿（形体团块不许靠纹理救、配色过冲不许靠后期饱和救）。

## 2. 口径冲突裁决（主口径写死，冲突处以本节为准）

### 2.1 hero 占幅量纲：宽 / 高 / 面积 share 三量分开，主导边定带

现有表述混了三种量：first-draft §1「占幅 0.55–0.95」未注量纲；
light-and-material「封面占幅 70–100%」「hero 占高 70–85%」
「cavaliers 占幅 55%+」；render-systems §7「主体占幅 >85% 宽」；
detail-polish「占幅 ≥40%」「标志物 ~30%」；form 门实测的却是
`--hero-width`（主角色 1–99 百分位稳健 bbox 宽/帧宽）与
`--hero-share`（主角色像素/全帧像素）。三者数值不可互比：
share 天然远小于边长占幅，拿 share 对 0.55 带必然假 FAIL。

**主口径（tuned 组合规则，数字均沿用上表）**：

1. declare 必须三量齐写：`heroW`（bbox 宽/帧宽）、`heroH`
   （bbox 高/帧高）、`heroShare`（像素占比），并预选**主导边**
   （宽或高，取主体长边方向）作为取景带判定量。起始带
   0.55–0.95、封面 0.70–1.00 只对主导边成立；「占高
   70–85%」是主导边=高时的子集表述，不另设带。
2. 机械门当前只查 heroW + heroShare（form 门）；主导边=高时
   heroH 靠灰模帧人工核对并在 log 记数，heroH 机械化落地中。
   heroShare 带由 declare 按题给（工具示例 0.005–0.40），
   禁止套用边长带。
3. detail-polish 的 ≥40%（默认帧材质帧）与 ~30%（仪式构图
   标志物）是非封面例外档：用例外档必须在 declare 预声明
   理由，事后降带=改口径 FAIL。
4. 贴边裁切（bleed）与 form 门 margin ≥0.02 冲突时以 declare
   为准：预声明 bleed 才许加 `--bleed` 跳过 margin 检查，
   未声明被裁切判构图事故。同时在交付尺寸检查承托面边缘、顶盖和附属结构，避免主体色框合格却截断关键轮廓。
5. 主角色 bbox ≠ 主体 bbox：hero 色只是主体一部分（如红伞面
   之于整伞）或含倒影（water v42 宽 0.89）时，declare 须注明
   色 bbox 与主体 bbox 的口径差，宽度带含此口径预声明。

### 2.2 target 工具阈值 vs spec 中性/分带：双口径并存，禁止混比

工具（first-draft-gate target/form）与 color-and-light §0.2 的
指标定义不同，不是同一量的两种精度：

| 量 | target 工具口径（源码） | spec §0.2 诊断口径 |
|---|---|---|
| 明度 | L = 线性亮度^(1/3) 近似（meanLstar） | CIE L* 归一化 0–1 |
| 分带 | 暗 L<0.38 / 中 0.38–0.72 / 亮 ≥0.72 | 暗 L*<0.25 / 中 0.25–0.65 / 亮 >0.65 |
| 中性 | HSL S<0.12 | HSV S≤0.15 |
| 高饱和 | HSL S>0.85（hiSat） | HSV S>0.85 面积 |
| 色相族 | 帧面积 share ≥0.02 计数 | 占有彩像素比 top1/top2 |
| 平涂 | 见 §2.4 flat[target] | 见 §2.4 flat[spec] |

阈值带因此不同源：target 带（meanL 0.48–0.62、中 ≥0.38、
暗 ≤0.30、中性 0.15–0.40、hiSat 0.03–0.15、flat ≤0.48）
是 first-draft §1 的一稿起始带；spec §1.3 中性昼景 0.20–0.40/
封面 0.05–0.20、§3.2 调性分带表、§3.6 中带 ≥30% 是 §0.2
口径下的诊断带。**主口径**：

1. declare 采靶、成品对靶、一稿判定**只认 target 工具口径**，
   报数标注 `target口径`；参考图与成品必须同命令同口径复算。
2. 12 题诊断、跨题研究结论**只认 spec §0.2 口径**，标注
   `spec口径`；Astra 平涂 41.1%、中性 20.5% 等数字不得直接
   拿去对 target 阈值判 PASS/FAIL。
3. 题材性偏离（盐田中性高、夜景暗带高）在 declare 预声明
   放宽**阈值带**，量测口径不变；禁止把 spec 带抄进 target
   判定凑达标，也禁止事后换口径。
4. saturationAudit 的 hiSat 与 target 同为 HSL S>0.85 同公式，
   但它是 albedo 账不是帧账（first-draft §13），与帧面 hiSat
   不可直接对账，光照/曝光另移。

### 2.3 法线强度量纲层级：三层分开报，跨层数值不可比

「法线强度」在包内至少三层，量纲不同：

| 层 | 量 | 现有数值 | 出处 |
|---|---|---|---|
| L1 派生层 | 高度场→法线图 Sobel 强度 strength | 细节 1.5–4、强凹凸 6–12 | render-systems §5；pbr-texture |
| L2 材质层 | normalScale 乘子（作用于已派生法线图） | catalog/router 类目 0.05–1.5（默认 1）；building-material 系统内 2.4–3.8（缝 3.2–3.8） | catalog/material-catalog；vegetation-and-forms 建筑表 |
| L3 片元层 | shader 内法线扰动 amp（叶簇/崖面颗粒） | 叶簇 amp 1.25 组合档；崖面颗粒多尺度均值 1 | geology-assets §10、§12 |

**主口径**：有效扰动 ≈ L1 × L2（再除以 tile 世界尺度与纹素
足迹的影响），L3 独立叠加。building-material 的 3.2–3.8 与
catalog 的 0.25–1.5 不矛盾——前者是该系统自带高度幅值下的
L2，后者是 router 高度场下的 L2，**跨系统搬数值必须连高度
幅值与 tileMeters 一起搬**。报告/declare 写「法线强度」必须
带层号（L1/L2/L3）+ tileMeters + repeat；每轮只调一层，
调完用 visibilityAudit（hStd/tintStd）或像素 MAD 验收肉眼
可辨，不许三层同调后归因。起伏相对尺度 <0.2% 只进法线、
0.2–2% 法线+bump、>2% 须真几何（detail-polish R22），
法线只骗光照不改轮廓。

### 2.4 flat 定义：一词三义，报数必须带口径后缀

1. **flat[target,800]**：工具口径。800px 宽等效采样步长
   `round(w/800)`，相邻采样 RGB 曼哈顿差（右+下）<12 的
   采样占比。阈值 ≤0.48 只对它成立。
2. **flat[spec,W×H]**：color-and-light §0.2 口径。L* 梯度模
   <0.005/像素的像素比。逐像素量、强分辨率依赖：同帧
   800×450 测 40.5%、960×600 测 46.9%（§8/§9 实证）。
   Astra 41.1% vs skill 59.1% 是此口径，只许同分辨率对照，
   报数必带分辨率。
3. **flatShading**：几何着色模式（逐面法线），与平涂占比
   无关，禁止简写 flat。flatShading 大三角切面是 geology
   §10 的病灶源，治法是平滑法线+片元扰动，不是降 flat 占比。

**主口径**：一稿门与 declare 用 flat[target,800]；诊断研究用
flat[spec,W×H]；裸写「flat=0.4」无后缀判口径不明，报告退回。
两口径数值接近纯属巧合（如盐田终版 spec 40.5%），不构成
换算关系，禁止互相代入阈值。

## 3. 与踩坑清单的关系

每行杠杆的失败签名在 spec/pitfalls.md 有对应坑条（症状/根因/
防法/机械检查）。杠杆表回答「先做什么、起始数值多少、怎么
验收」，pitfalls 回答「这一步最容易怎么翻车、机器怎么拦」。
新机制进包时两处同加：杠杆行（或并入已有行）+ 坑条，
缺一视为未落地。

### 2.5 片元颗粒层治 flat[target,800]（2026-12-17 rerun10 R2 实测）

**病灶**：flat 普遍高（cavaliers .660/moon-garden .614 vs Astra
.499/.050）不是纹理没画颗粒，是颗粒活在错误层级——canvas 纹理
在 minification 下被 mipmap 平均掉（沥青 repeat 6×44、512 画布，
texel<1px），大面只剩渐变。**颗粒必须活在片元层**（shader 注入
或等效的屏幕尺度 canvas），cell 在主体距离标定 2–4px，幅值使
相邻采样 RGB 曼哈顿差越过 flat 阈值 12。

**起始档（乘子均值 1，只加方差不动价值场）**：
- 地面类（路面/沙）：世界坐标 cell hash + 中频 value noise +
  粗斑 mottling + 冷暖 tint 四件同开；路面 freq≈26/m、amp≈.34、
  coarseAmp≈.16（暗面需大相对幅），沙 freq≈14/m、amp≈.22。
  fine 层按 `fwidth` 淡出防远处闪烁，粗斑不淡出（远山靠它：
  freq≈2.6/m、coarseAmp≈.22）。
- 天空类：细 hash 幅值封顶约 .03（.075 读电视雪花），flat 承载
  靠云/星云斑驳双倍频（amp≈.10）不靠细颗粒。暗夜空 speckle
  按**绝对 RGB 差**标定：浅色粒打在暗蓝底上相对幅天然过大，
  首版 moon 天空 meanL +.03/dark −.09/hiSat −.15 即雪花过冲
  签名；降幅同时加深底色保饱和，hiSat 守恒才算标定完成。
- 玻璃/穹顶：凝结/水痕 speckle map（repeat 6×3）+ opacity
  微升，颗粒 alpha 封顶约 .23，超了读白点污染。

**验收**：flat[target,800] 与 meanL/dark/hiSat 同报——flat 降而
价值场/饱和漂移是过冲不是收益。实测 cavaliers flat .660→.510
（Astra .499，价值场 Δ≤.007）；moon .614→.526（hiSat .220→.209
守恒，残差在月面大面属明暗界线形体问题，颗粒再加只重演雪花，
停颗粒线转形体线）。颗粒层只动表面，不救形体/构图 flat。

## 4. 系统启用决策表（R1 合体实测，2026-12-17）

> 证据：室内窗光+湿地面+远景街景+红墙角+高频金属同一场景
> 640×480 SwiftShader，ALL-ON 逐件 minus-one 差分 + BASE 全关
> （图 包外研究目录 astra-theory-kb/validation/worldforge-systems/loop-r1-*.png，预测/实测全账在包外
> research/theory-practice-loop/LOG.md R1 节；R4 黄昏渔港 held-out
> 复验同 LOG R4 节，修正已并入下表并标 R4）。下表「实测」列
> 只写本轮量到的数；无量测支撑的起始档标 tuned/待标定。
> 真机帧时间 UNVERIFIED。

### 4.1 场景条件 → 开哪几件 → 起始档 → 代价/冲突

| 场景条件 | 启用 | 参数起始档 | 代价 / 冲突（实测） |
|---|---|---|---|
| 运动/交互 + 高频法线低粗糙 | TAA + specular AA | TAA α=0.1、方差钳制 γ=1；specAA k=0.5/cap=0.25（tuned） | TAA 对齐闪烁 R1 −24%（4.25→3.22%），但 R4 高对比窗/灯户外夜景反升 +0.49pp（1.95→2.44%，钳制鬼影>收益）——不默认开，开前跑 minus-taa 差分验收；specAA 本场景足迹仅 0.01% 像素（法线 repeat 低时近乎无感，k 待高 repeat 场景标定）；FXAA 关、MSAA samples=0 |
| 大场景（半径>60m 或单图 texel>2cm） | CSM 3 级联 + PCF radius=2 | λ=0.8、2048²/级、maxFar=160 | texel 实测 R1 1.31/3.82/15.08cm、R4 1.19/3.44/13.61cm（held-out 成立）；与 PCSS 二选一不叠加；draw R1 +420、R4 new 560 vs minus-csm 326；低太阳时远 caster 影覆盖决定全场亮度（R4 单紧框码头过曝 201 vs CSM 29），meanLum 跨影覆盖不可比 |
| 小场景单英雄接地 | 单紧框 + PCSS（不用 CSM） | 见 §1 #9 | CSM 在小场景只付 draw 不买 texel |
| 室内窗/灯带面光 | LTC + 盒投影 + env 分账 | 窗 2.4×3.4m intensity=2.4（tuned）；scene.environmentIntensity=0.7 | env 不降档 meanLum +23.6%（双份窗光，env 是主填充不是微调）；LTC vs 等轴上点光 meanLum +2.0%、地面足迹室内 21.5% 像素、R4 户外小窗全场仅 1.7%（按 1–2% 预期）；盒投影本场景差 <5/255 不可测（env 平滑时收益小，待高对比 env 复验） |
| 凹角/接触发飘、IBL 平涂 | GTAO（半分辨率） | radius=1.6、intensity=1.0（tuned） | meanLum −3.9%；墙角 vis R1 0.93、R4 户外 radius=2.2 接触 vis 0.959 vs 开阔 0.975（差 0.016）——两轮皆弱，半径-尺度关系未标定，开前先量 vis 差、差<0.03 不值得付 pass |
| 彩色大面近场染色（红墙白地） | SSGI 半分辨率 + 探针降档 | strength=0.6、radius=2m、probeScale=0.7 | meanLum +0.9%（重分配）；对齐闪烁 +1.0pp（2.21→3.22%，与 SSR 并列最大新增高频源）；R/B 染色差 R1 0.001、R4 plus-ssgi meanLum −0.2%/闪烁 +0.11pp/足迹 0.68%（held-out：不开决策成立，接收面不在反弹主导区时收益≈0，先查几何再开） |
| 湿地面/抛光面近场倒影 | SSR（rough<0.4 掩码）+ 回退 IBL | steps=48、strength=1（tuned） | meanLum +1.9%、地面足迹 1.7% 像素；对齐闪烁 +1.0pp；TAA 只压掉约四分之一 SSR/SSGI 新增闪烁；R4 湿码头掠射+高对比光源 SSR 给边缘橙色描边伪影、闪烁 +0.55pp、minus-ssr 更干净——夜景/掠射/静帧优先关 SSR，足迹 R4 码头 ROI 3.04%/meanLum +0.52% |
| 全开合体 | 上七件 + Bloom + ACES | bloom day 档、曝光 1.05（tuned） | meanLum vs BASE +2.7%（分项相消：GTAO −3.9/SSGI +0.9/SSR +1.9/LTC +2.0/CSM +0.5/TAA +0.7，次可加不线性）；对齐闪烁 3.22% 高于 BASE 2.12%——屏幕空间件的新增高频误差超过 TAA 收益，合体不自动更稳 |

### 4.2 合体硬约束（违反即静默失效，R1 实证）

1. **注入顺序**：CSM `setupSceneMaterials()` 必须在 specular AA /
   盒投影注入之前。反序实测 specAA 注入 0/32、盒投影注入
   null，画面与 minus-specAA 像素级相同——addon 覆写
   onBeforeCompile 把先注入者整段吞掉且无报错。验收：查
   handle.lastInject.injected 计数，不看画面猜。
2. **env 分账入口**：three r186 用 `scene.environment` 时
   `material.envMapIntensity` 被 `scene.environmentIntensity`
   覆写（源码实查+探针：envMapIntensity 0/0.7/1/3 像素全同）。
   全局分账走 scene.environmentIntensity；逐材质增益须直挂
   `material.envMap` 后 envMapIntensity 才生效。
3. **TAA 无 post 插槽**：makePostChain 写死 RenderPass，合体
   须手搭 composer：TAAPass（替代 RenderPass）→GTAO→SSGI→
   SSR→Bloom→ACES，FXAA 关、HDR RT samples=0。深度预通道在
   composer 外以未 jitter 投影渲染，与 TAA 颜色帧错位 ≤0.5px
   （边缘光晕级，meanLum 测不出）。
4. **draw 账按几何提交次数算**：合体每帧几何提交 = 主帧 +
   深度预通道 + SSR 粗糙度预通道 + CSM 3 级联影图 ≈ 6×
   场景 mesh 数（本场景约 90 mesh → 863 draws，BASE 295）。
   预算先数 mesh 再谈 pass；per-mesh 系数实测合体 7.4–9.6/mesh
   （R4 560/76、R1 863/约90）、基线约 3.2/mesh（R4 359/111、
   R1 295/约90），casters/剔除决定落点；减 draw 先合并
   mesh/减 casters，不是关 quad pass。
5. **闪烁口径**：微移两帧差含合法运动位移（0.5°≈4px），
   原始差分被位移主导（BASE 10.0% vs ALL 11.9% 误导排序）；
   须整数平移对齐后再差分（对齐后 BASE 2.12% / ALL 3.22% /
   minus-TAA 4.25%），或用静止连续帧差。倒影饱和占比口径
   在深色饱和地面失效（地面本色即饱和），改用 minus-one
   差分足迹（|Δ|>16 像素占比）。R4 补：过曝裁剪压死闪烁差分
   （base meanLum 183 时对齐闪烁 0.72% 假低），差分前先查
   裁剪占比与影覆盖，两者不同口径的 meanLum/闪烁不可比。

### 4.3 CSM 启用审计实证（rerun11 perf R2，2026-12-17）

12 题终版按 §4.1 决策表逐题代码实查（texel=影框宽/mapSize
实算）：10 题启用判定正确；1 处真错配 pelican-funicular 影
60m/512 texel 11.72cm 超 2cm 靶 5.9 倍（shouldEnableCSM=
true）；次优登记未修：harukaze 无影图（sun 未 castShadow、
满场 castShadow 标记空转，户外接地缺影比 CSM 更基础）、
dreamcore-horror SSAO 应升 GTAO；CSM 边界 3 题（cavaliers/
moon texel 3.52cm、ice PCSS texel 4.49cm）记边界不强制——
hero 近景+contact 已接地时 CSM 只付 draw 不买感知。

错配变体验证（base/var 同副本+路径修正+冻结 t，统一 r186
three 隔离变量）：makeCSM 3 级联/2048²/λ0.8/maxFar160，
setupSceneMaterials 注入 105 材质且在 specAA 之前（§4.2-1
顺序），PCF radius=2。级联 texel 1.05/2.82/13.80cm，近景
11.72→1.05cm 进靶；雪地松树影/轨道影由糊块变清晰成形。
代价：renderer.info calls 145→419（3 级联影图每帧提交，
base 影图冻结使 2.9 倍为上限口径）；meanLum −5.0%（影覆盖
变实，跨影覆盖不可比，同 §4.1）；红梁铆钉变黑点（近级
自影，normalBias/小件标定残差）、远山暗带加重。配对盲评
3.6→3.6 平——**平分但有结构收益（texel 进靶、影成形），
叠入终版**；平分无结构收益者不叠（同轮 sat-pelican/mat-ice
判例）。真实 GPU 帧时间与 3×2048² 填充成本 UNVERIFIED，
须真机量。附带纪律：final 组装拷贝后相对 import 路径少一级
会静默烂（12 题中 6 题），组装须路径重写+存在性门，图以
shot.png 拷贝+来源哈希登记为准。

## 5. 光照四维审计（光照 / 地面反光 / 阴影 / 模型精细度，2026-12-21）

**首轮局部检查**（十题静帧试验，PARTIAL）。从主体上找一个最能辨别材质或空间关系的交界。沿用已有诊断帧，固定机位和主光，选命中的一行对照。每次只改变一个因素，既看局部也看交付尺寸。

先判交界传达的是空间厚度、材料差异、流动方向还是连接关系。复验时分别检查结构、表面响应和合成遮挡，按 §5.4 选择单项对照。局部问题与全图评分分开记录。

局部发硬时先看接触点至远端的影边变化。若全程同样锐利，保持接触处清晰，单独调光源角度或半影，再查高光是否仍遮住表面起伏。重复小件挤成一片时，先关掉一层小件看轮廓与空隙；主体更清楚就合并或减量，保留支撑和识别所需结构。上述检查复用现有帧，按症状选择。

若只能用平面近似，说明表现范围。读图改善不能证明三维几何、光学或碰撞正确。整套修稿同时改变多项时，只报告整套结果。

> 来源：用户 2026-12-21 指出与 Astra 的差距在「光照，地面反光，
> 阴影效果，模型精细度」。三题（01 雪景球 r5 / 05 夜雨加油站 r10 /
> 07 仓鼠 r5）对 Astra 原版帧像素量化（800×500 统一采样，lum01=
> Rec.709 亮度/255）+ 同题 ?L=1 四维改进实渲复测。阈值 tuned
> 起始带，n=3，PARTIAL；帧时机/构图不完全一致，像素量只作病灶
> 定位不作差距百分比。

### 5.1 量化病灶（基线 vs Astra 原版）

| 题 | 量 | 我方基线 | Astra | 病灶读法 |
|---|---|---|---|---|
| 05 夜雨 | p50 lum01 / dark08 / satMean | 0.078 / 0.509 / 0.649 | 0.150 / 0.156 / 0.552 | 中间调饥饿+霓虹过饱和：暗部占半幅、亮点靠霓虹硬撑，环境/填充不足 |
| 01 雪景球 | meanL / flatNeigh / edge | 0.229 / 0.878 / 0.047 | 0.162 / 0.824 / 0.058 | 背景洗亮+平涂：暗背景不够暗、主体细节密度不足 |
| 07 仓鼠 | lumStd / satMean / p5 | 0.116 / 0.179 / 0.602 | 0.143 / 0.232 / 0.556 | 洗白：影部不够深、主体饱和不足，提曝光只会更洗 |

三条共同教训：①夜景输在中间调不在亮点——再加 emissive/bloom
只会扩大 dark08 与 satMean；治法是环境光/填充/中间调材质
albedo 一起抬，霓虹相对收。②亮景输在影部与饱和不在曝光——
治法是加深接触影/AO、主体色饱和与明度分层。③edgeDensity
不能单独判精细度：05 我方 0.108 > Astra 0.074（雨丝/噪点虚高）
画面仍输；精细度判据 = flatNeigh + 主体 ROI 细节 + 亲眼，
edge 只报不判。

### 5.2 四维 declare 与验收（段 2 declare / 段 6 / 段 8）

画面类按适用项填写 `lighting4`。未声明的专项不判通过。无地面、无投影等情形注明不适用及理由，无需伪造区域或参数。下表数值针对对应实现，其他引擎按可观察结果对账。

JSON 机器字段见 [声明模板](spec-templates.md)。`verify --shot` 可读取 sceneClass、groundRoi、expectReflection 和 contacts。day 只测量，曝光、光源来源、材质和模型细节仍需人工复核。

| 维 | declare 必填 | 起始带/纪律 | 验收 |
|---|---|---|---|
| 光照链 | sceneClass(night/bright/day)、主光方向+色温、环境/填充来源、曝光 | 夜景 p50≥0.09、dark08≤0.42、satMean≤0.62；亮景 lumStd≥0.12、satMean≥0.20（WARN 带） | frame-gate `--scene night\|bright`；check/bypass 关填充看中间调塌陷 |
| 地面反光 | groundRoi、反光来源清单（每条条纹对应哪个光源）、地面粗糙度范围 | 条纹方向朝相机拉长、与光源 x 对位；湿面 roughness 0.05–0.35 分区、干区 0.5+，禁全地面一档光泽 | frame-gate `--ground-roi ... --expect-reflection` 代理量 + 亲眼对位；bypass 关反光层 |
| 阴影/AO | shadowTexelCm（影框宽/mapSize 实算）、接触影方案、AO 强度上限 | 近景 texel≤2cm 靶（§4.3）；接触带亮度比 0.55–0.80、AO 封顶≤0.45（§1 #9）；blob 影只作接触层不冒充方向影 | `--contact ...:shadow` 代理 + 影方向与主光一致亲眼判；bypass 关接触层看悬浮 |
| 模型精细度 | heroDetailBudget（主体大/中/小三尺度件数）、大平面盘点 | 主体先于环境（主体优先预算）；大平面须有尺度细节层（缝/颗粒/磨损）或声明负空间；flatNeigh≤0.86 WARN 带 | frame-gate detail-flat 行 + 主体 ROI 亲眼；灰模关先过（形体团块不许靠细节件救） |

### 5.3 修复顺序（命中病灶时）

中间调/影部（价值场）→ 反光对位与粗糙度分区 → 接触影/AO 层次
→ 模型细节件。一轮一维、check/bypass 成对出帧；四维同改无法
归因时至少留 ?L 开关做整体 bypass。SwiftShader 静帧结论不冒充
真 GPU：transmission/SSR/PCSS 质感与帧时 UNVERIFIED。

### 5.4 材质、光照和建筑重复感的局部复验

适用于主体轮廓已成立、交付尺寸仍显得塑料化或重复的场景。沿用 §5.2 的区域和光源记录。先固定镜头、种子、曝光、采样与输出尺寸，选一处问题区域和一处必须保留的区域。在交付尺寸并排看全图，再放大检查接缝与锚点。以下来自十题离线静帧试验，PARTIAL。

| 画面证据 | 优先隔离的变量 | 保留条件 |
|---|---|---|
| 相邻材质难分 | 固定照明，按材质模型分别开关轮廓、反射宽度、透射或纹理方向。先看形体响应，再看微结构。 | 交付尺寸下能辨材质，放大后纹理跟随表面。仅放大可见的变化不自动增加预算。 |
| 亮区吞掉对象 | 判断反射、辉光是否同时传达位置或运动方向。分别试光源范围、表面响应、合成层。 | 压低亮区后，原有方向、接触和焦点仍成立。 |
| 背光部分失去层次 | 检查遮挡顺序、间接受光来源与明度分离，逐层恢复照明。 | 暗部关系变清楚，未抹平光源方向或风格要求的剪影。 |
| 重复结构缺少层次 | 先列不可变的拓扑、间距和连接约束，按用途分组。只在允许变化的维度上改轮廓、磨损或附属件。 | 重复规律可读，连接点跟随母件变化。刻意整齐的结构不强行随机化。 |

对不依赖物理光照的表现方式，用明度分组、遮挡或图形节奏验证同一视觉关系。不要因缺少真实反射、阴影贴图或微法线直接判错。具体对照见 [材质与光照案例](../catalog/visual-diagnostic-examples.md#5-材质与光照案例)。

多项一起修改只能归为组合效果。分维评分与配对偏好分栏，复评只投偏好时不把旧分转给新图。动势复核见 spec/visual-reverse-engineering.md §3.6。

## 6. 可逐项关闭的光影参考实现

[石块标本](../examples/stone-study/scene.js) 用固定机位演示下列近似。用同一版几何、相同画幅、机位与质量档比较，`?lighting=0` 回到单主光与原半球光，`?skipLight=area,shadow` 可只关闭指定项。检查单个光源的影响时同时关闭 exposure 和 calibration，避免自动补偿掩盖差异。

| 开关 | 机制 | 验证边界 |
| --- | --- | --- |
| area | 远处圆面光分四向采样，总强度守恒，共享原阴影贴图像素预算 | 近距离光源另需考虑距离衰减和投影立体角 |
| shadow | 台面按遮挡物与接收面深度差做 PCSS，换质量档时重算世界单位对应纹素数 | 接触处影窄，离面后变宽，有限抽样可能有噪点 |
| bounce | 台面线性反照率乘主光入射量，给下半球一次反弹 | 开阔平面近似，不含遮挡传播 |
| reflection | 按台面颜色与高度、天光和灯板合成摄影棚环境，预过滤后供材质按粗糙度采样 | 不含场景物体互反射 |
| occlusion | 接触与外圈两级椭圆衰减跟随落点、主轴与尺寸，只压台面间接漫反射 | 单体落地近似，悬空物体禁用 |
| fog | 按视线距离做 Beer 衰减，叠加主光方向的 HG 单次散射，在线性空间先于曝光执行 | 固定相机、均匀介质，未模拟体积遮挡和多次散射 |
| exposure | 首次离屏渲染，取线性 HDR 亮度对数均值与 P98 限制曝光，单次最多 ±0.6 EV | 避免以已经色调映射的显示像素估算场景辐亮度 |
| calibration | 中心和两侧亮度差不足时按缺口提半球光、压背光，增量上限分别为 25%、18%，暗部超带回退 | 单次预测，两个光源都会影响主体与台面，调后仍要验帧 |

`window.__worldforgeProbe.runtime.lighting` 记录硬件接口可用性、测光输入与施加值。中心区域仅用于本例固定构图，迁移时换成主体遮罩与邻域。缺浮点渲染能力时跳过环境预过滤与 HDR 测光。读回失败时 meter 为空，保留原曝光与灯强。接口支持不证明硬件 GPU 身份。
