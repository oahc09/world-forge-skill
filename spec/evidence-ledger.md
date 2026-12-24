# 效果证据台账（随包自洽版，截至 2026-12-22 §54）

本文件登记「这套流程到底测出过什么」，使拿到包的人不依赖包外
知识库也能核对。数字转录自包内既有记录（spec/theory-and-evidence.md 验证定数
台账、spec/first-draft-detail.md held-out 原文、
spec/first-draft-protocol.md §7 摘要），不新测、不补造；证据图、
案例原件、逐题 scores 在包外研究目录，不随包分发（包内 0 图，见 README），
故自洽性 = 每条数字可指认来源记录名与口径，而非随包附图复核。
评分除注明外为独立评审五维（hook/构图/光色/材质/运动）1–5 分
均值；作者自评通胀 0.2–0.7，不作定数。真实 GPU 帧时间全程
UNVERIFIED（SwiftShader 软件渲染）。

§1–§6 是定数链与口径警告，引用任何数字前先读 §5。§7 起是
2026-12-17 后的逐轮记录：本文件每节只留结论、状态与指针，
完整原文（分母、评审方式、输轮、PARTIAL 清单）在 `evidence/`
下三个明细文件，章节号不变（见文末 Detail Files）。各轮当时
的「未打包/未 push」与测试/文件计数是历史状态，当前态以
README 与 git 为准，不在本文件维护。

当前结论（2026-12-22）：九成未达（统一 12 题差 0.25、rerun11
差 0.09 未证实，§3/§4）；一稿胜者线未稳定过 3.5（§2）；材质维
始终最大差距；最新全流程复测 Standard 10 例 skill 约 4.0 对
bare 约 1.66、材质约 3.65，但同模型自盲、软件渲染、不打 Astra
百分比，效果层 PARTIAL 不摘（§50）。下一杠杆：IBL/反射剂量
标定（§50 bypass 对照）、模型精细度与光照中间调（§40/§50）。

## 1. 基准线（对照物是什么水平）

| 定数 | 分母/样本 | 口径与评审方式 | 来源记录 |
|---|---|---|---|
| 60 hottest 均分 3.63（去重 n=56 为 3.58）；hook 3.65/构图 3.71/光色 3.80/材质 3.53/运动 3.48；类别 3d 4.18、games 4.08、official 4.28、compare 3.01、agents 2.20 | 60 个热门案例逐个视觉审计（去重 56） | 视觉审计五维；热度样本非随机样本，无失败分母 | theory-and-evidence「证据基」 |
| 579 案例元数据：完整 prompt 34/579（5.9%），one-shot 约 65（11.2%，人类只委托一次、运行 18–162 分钟） | 579 条索引元数据 | 元数据编码；只能推导机制，不能证明平均成功率 | theory-and-evidence「证据基」 |
| 50 仓代码检验 M152/P113/X9/N26；分段匹配率反馈 74%、IR 68%、生成 58%、规格 46%、时钟 34%、修正 24% | 50 仓 × 六段 = 300 格 | 源码只读文本检验，未运行外部代码 | theory-and-evidence「证据基」 |
| 九成线口径：以样本均分 3.63 计九成 ≈ 3.27；以统一 12 题 Astra 列 4.47 计九成 ≈ 4.02 | 随对照集而变 | 「达九成」必须指认分母集，禁止跨集借线 | theory-and-evidence 定数台账 |

## 2. 新题一稿线（fresh / held-out，测泛化不测修复）

| 定数 | 分母/样本 | 口径与评审方式 | 来源记录 |
|---|---|---|---|
| fresh 2.97 → fresh2 3.23 → fresh3 3.50 → fresh4 3.63 | 每轮新题集（题数见各轮记录，本台账不补） | 全协议一稿，独立评审；轮次间题目不同，升幅混题材方差 | theory-and-evidence 定数台账 |
| held-out 一稿胜者线 2.90→3.10→3.00→3.40→3.20→3.70→2.80→3.30→3.00→3.50 | 10 次 held-out 新题，每题 3 候选选优 | 独立盲评胜者分；一稿成立线 3.5 仅两次触及（3.70/3.50），未稳定成立；报全线不报峰值 | first-draft-detail §7–§16、first-draft-protocol §7 |
| 茶馆题（第三次 held-out）：A 3.40 胜 / B 3.30 / C 2.60，均值 3.10，筛选增益 +0.30；bare 消融 2.50，同作者消融差 +0.90 | 单题 3 候选 + 1 bare 消融 | 独立盲评；**+0.30 是候选筛选增益（胜者−均值），不是技能增益；胜者 3.40 < 3.5，一稿未成立；+0.90 是同作者、同骨架去 GI/AO 的消融口径，不拆单项归因，不等于对无技能基线的增益** | first-draft-detail §9 |
| 多候选筛选上限约 +0.3（3.3→3.6），同题三候选分差可达 0.7，增益几乎全来自光色方向选对 | 2026-12-14 多候选实测题集 | 独立评审；只换光色不换形体上限不动（darkrpg 三候选 3.1–3.3） | first-draft-protocol §3 证据脚注、multi-candidate |

## 3. 三方对比线（versus，无技能 / 有技能 / Astra 原版）

skill 臂口径警告（全表适用）：versus 的有技能臂是「带技能迭代后的
产物」，不是一稿；与 Astra 原版的达标比只在该题集、该评审批次内成立。

| 定数 | 分母/样本 | 口径与评审方式 | 来源记录 |
|---|---|---|---|
| versus 六题：无技能 3.03 → 有技能 3.53（+0.50，5/6 提升，spider 风格题 −0.60）；Astra 原版 4.2–4.3，达标比约 77–86% | 6 题同题三臂 | 独立评审五维 | theory-and-evidence 定数台账 |
| versus2 三题：3.17 → 3.60 → Astra 4.33（83%）；细节专项后 3.77（87%） | 3 题 | 独立评审；专项后为迭代分，非一稿 | theory-and-evidence 定数台账 |
| versus3 六题：3.45 → 3.50（+0.05）→ Astra 4.37（80%）；材质 3.08 vs 4.25 最大差距 | 6 题 | 独立评审；判据型资产≠能力 | theory-and-evidence 定数台账 |
| versus4 六案例：无技能 3.10 → 有技能 3.47（+0.37）→ Astra 3.97（约 87%，胜场 4/6）；材质 2.83 vs 3.83 | 6 案例 | 独立评审 | theory-and-evidence 定数台账 |
| versus5/showcase20 五题重做：均 3.80，记录口径 skill 2.8–3.8 / Astra 4.4–4.8 | 5 题，20 轮迭代后重做 | 迭代分非一稿；区间为逐题范围，不在本台账内再算均值增益 | theory-and-evidence 定数台账；机制见 light-and-material R6–R10 等 |
| 统一对比 12 题：无技能 3.13 → 有技能 3.78 → Astra 4.47，达标比 84.5%，九成线差 0.25 未达；材质仍最大差距 | 12 题四步全流程统一口径 | 独立评审；剩余差距归因约 60–70% 先验、30–40% 流程执行、理论缺失接近 0（归因判断非测量） | theory-and-evidence 定数台账 |
| 扩大测试 19 题：一稿均分 2.56；冲九成五轮后 3.14（样本口径 87%，九成线 3.27 未达） | 19 题 | 独立评审；五轮后为迭代分 | theory-and-evidence 定数台账 |

## 4. 复跑迭代线（rerun，测修包后同题集变化）

| 定数 | 分母/样本 | 口径与评审方式 | 来源记录 |
|---|---|---|---|
| rerun10 开局：无技能 3.16 → 有技能 3.69（+0.53，胜 10/12）→ Astra 4.31，达标比 85.7%，九成差 0.19；迭代 10 轮终版 3.73（按开局标尺约 86–87%） | 12 题最新包重做 + 10 轮迭代（6 赢 2 平 5 输） | 独立评审；终判名义 92.4% 系评审漂移，不作达标证据；材质地板差 −0.70 | theory-and-evidence 定数台账 |
| rerun11 终判：无技能 3.35 → 有技能 3.78（+0.43，胜 9/12）→ Astra 4.29，达标比 88.0%±约 2pp，九成差 0.09 未证实达九成；材质 3.46 vs 4.33（−0.88） | 同 12 题续迭代 10 轮（1 赢 4 平 5 输） | 独立评审；结构收益真实（draw 479→53、影 texel 11.72→1.05cm）但感知探平台 | theory-and-evidence 定数台账 |
| AB5 同条件对照（2026-12-17，外部价值评估建议题）：无技能 2.66 → 有技能 Standard 档 3.52（Δ+0.86，胜 5/5，无退步）；维度 Δ 材质 +1.4 最大、运动 +0.1 最小；成本 B 约 2.5× 墙钟、三角 10–60× | 5 题（森林湖泊/古镇/雪山/机械装置/动态壁纸）同提示词同预算（一稿+至多一轮修 FAIL） | 独立盲评（作者自评 Δ+1.10 偏高，以盲评为准）；同模型自生成、A 臂先验污染、N=5 单评审、SwiftShader 非真 GPU，只作方向证据 | validation/ab5-20261217/report.md（包外） |
| 材质维轨迹 2.17 → 2.83 → 3.17 → 梦核线真换后 3.50；梦核线总分 3.30 → 3.50 → 3.60 | 跨轮次题集 | 独立评审；材质换了看不出来等于没换 | theory-and-evidence 定数台账 |
| 机制隔离：混合删株 mix8 跨题复现 +1.0（均衡删 40–45%）；崖灌木岩体穿插贴纸 1.5→3.5，剂量定版 2 块×0.85 | 机制隔离实验题 | 同题对照（check/bypass 式），非跨题均值 | geology-assets §12、theory-and-evidence |

## 5. 口径警告（引用任何一条定数前先读）

1. **筛选增益 ≠ 技能增益**：候选胜者 − 候选均值（如茶馆 +0.30、
   多候选上限 +0.3）只证明「挑得好」，不证明流程把每题都做强了；
   技能增益只能取同题无技能臂对照（versus/rerun 的 Δ）。
2. **评审漂移**：绝对分跨批次漂移可达约 ±0.5 量级（rerun10 名义
   92.4% 即漂移产物）；小差距（<0.2）须配对盲评判胜负，不比绝对分
   （spec/score-loop.md）。达标比带 ± 约 2pp 不确定度（rerun11 口径）。
3. **样本选择**：60 hottest 是热度样本、versus 题集是挑选的对照题、
   held-out 是单题序列——三者分母不同，禁止拼成一个「平均水平」；
   无失败分母的集合只能推导机制，不能报成功率。
4. **skill 臂非一稿**：versus/rerun/showcase 的有技能分含迭代轮次；
   一稿能力只看 §2 的 fresh/held-out 线，且胜者线未稳定过 3.5。
5. **消融口径**：bare 消融（如茶馆 +0.90）是同作者同骨架去机制的
   对照，证明机制在该题的贡献方向，不等于对独立无技能基线的增益，
   更不拆单项归因。
6. **证据图不随包**：截图与逐题原始分在包外研究目录；本台账每条
   指认来源记录名，数字与包内 spec 原文可互校，但包外原件的复核
   不在本包交付范围内，引用时不得声称「附图可验」。
7. **未达项明说**：九成未达（统一 12 题差 0.25、rerun11 差 0.09
   未证实）、一稿未稳定成立、材质维始终最大差距、真实 GPU 帧时间
   UNVERIFIED。引用增益时同句带未达项，不缩分母、不改口径。

## 6. 追加规则

新定数按 theory-and-evidence 使用规则追加：分母只增不减、注明题集/
评审方式/是否一稿/来源记录名；旧结论被推翻明说修正（如茶馆口径
修正见 first-draft-detail §9 与本文件 §2），不静默改数字。追加方式：完整记录写进 `evidence/` 明细文件（按日期续写或
新建），本文件只加一节编号标题 + 结论/状态/指针，保持主文件可
整读；章节号顺延（下一节 §55），不复用、不改旧号。

## 7. 2026-12-17 重新评价落地定数（P0-P3）

AB5 见 §4（不重复登记）。消融 A2.62/B流程3.00/C资产3.08/D完整3.56
（流程+0.38/资产+0.46/交互+0.10，B/C 差不可分辨）；覆盖外五题均分
3.08；性能分档湖泊进 mobile-low、古镇三档全 OVER；动态接缝比
1.419 vs 负对照 4.250。明细：evidence-ledger-2026-12-17-18.md §7。

## 8. 2026-12-17 流程改造登记（无效果宣称，待验证）

四瓶颈（介入太晚/候选差异小/缺视觉参照/门禁判错不判优）驱动：
1.5 段视觉设计、主体优先预算 50/20/15/10/5+主体独立达标门、卓越
量表与质量量表并列、可选外部视觉参考库。只登记改了什么，不登记
效果数字。§8.1 水母四组质量 A2.80/B2.90/C3.50/D3.80、卓越
2.30/2.70/3.00/3.40，设计单独抬卓越不抬质量；§8.2 E/F/G/H 参考
目标错位（真实摄影≠宣传图）降分，不证明参考无用；§8.3 1.6 段主体
结构研究+轮廓/结构/材质三关，ABYSS 结构步质量+0.40/卓越+0.60；
§8.4 材质双评审，透射该删、明暗分离该留（其实渲 UNVERIFIED 已被
§8.6 推翻）；§8.5 VRE 模块+玻璃琴自主验证质量 2.70→3.55、卓越
2.50→3.55（N=1 方向证据）；§8.6 diagnostic-views 十模式实渲闭环，
修背景吞剪影/深度梯度/透射全黑等缺陷，restore 像素级一致；§8.7
机械花园 VRE 第二题质量 3.40→3.55、卓越 −0.05，增益弱于玻璃琴；
§8.8 hash/光照/building 小项修复；§8.9 跨栋合并古镇 low draw
217→36、覆盖四类标定、catalog 机械核、四仓吸收，PARTIAL 为主。
明细：evidence-ledger-2026-12-17-18.md §8。

## 9. 2026-12-18 深实现轮（四路结果+盲评处置，PARTIAL 为主）

体积云+海洋 GPU、Codevember 三件、天气补深数值成立，画面未达标
不登记达标分。盲评处置：升级摘未盲评成分四项（proctree 树、
scene-merge、cloth、factory）；不摘五项（weather 命名 5/8<6/8、
poseidon moderate 机制增量低于可读阈值、geolo 新输旧为淘汰候选、
dune 天空竖直硬缝缺陷、exact-loop 无对照）。单评审自评降级，复评
须真独立评审。明细：evidence-ledger-2026-12-17-18.md §9。

## 10. 2026-12-18 优化轮四线（opt-20261218）

本轮不正式摘任何 PARTIAL，「建议升级」待真独立评审确认。§10.1
复盲评：geolo 保留不淘汰（新 3.00 vs 旧 3.07，推翻 §9 淘汰候选
判定）、dune 硬缝子项修复、weather front 保留、poseidon moderate
保留；两遍分歧均值 0.44。§10.2 iterate 胜轮入包（云 erosion 0.55、
sunIntensity 7），输/平挑战者淘汰不进默认——反例登记：worleyScale
4.2、foamSpread/Gain 剂量、fog clouds 0.22、sssGain 1.6、front
width 170 等勿再试同方向。§10.3 perf 七条建议入包。§10.4 held-out
三题质量均 3.23、卓越均 2.97（自评通胀），缺盐盘镜面/瀑布水幕/
巨蕨/极光带四件。明细：evidence-ledger-2026-12-17-18.md §10。

## 11. 2026-12-18 结构生成线 A（morphology，PARTIAL）

morphology 三级+五类 relationships+非均匀 CV 剂量入包；花跨题
before 规则版 vs after 结构版（petal spacingCV 0.167 等）组织层
剂量画面可指认，不证明效果增益。升级条件：≥2 新题 held-out 一稿
承载主体+独立盲评对照 uniformBaseline。明细：
evidence-ledger-2026-12-17-18.md §11。

### 外部报告口径

§12–16 为其他 agent 的实验记录，本地同步未重跑原场景。自主修正须看等预算对照，搜索换序和样本内重评不能当作泛化。Canopy 四题（银杏、雨林、竹林、废墟花园）均为正向，地被、落叶或藤蔓也有变化，只计整套方案收益，后续作为回归。天空可见 0.11% 与参考 13.31% 只用于对应机位诊断。验收见 spec/validation-protocol.md §11.1。

## 12. 2026-12-18 Autonomous8 八题自主诊断（机制改进登记）

A 无技能 2.76 / B 有技能一稿 2.93（胜 A 5/8）/ C B+诊断两轮 3.07 /
D A+等预算修正 2.95；顺序效应污染，增益打折不作定数。失败模式
转四项机制改进（前景巨面门+hero 占幅带、预算硬门+资产尺度 sanity、
VRE 构图根因序、烟羽 alpha 上限），效果待 held-out 验证。明细：
evidence-ledger-2026-12-17-18.md §12。

## 13. 2026-12-18 Search8 候选搜索（机制验证登记）

8 旧题五组：H 结构重设计最佳（质量 3.31/卓越 3.22，逐题最佳
6/8），质量 ≥3.50、卓越 ≥3.30、相对 I 增益 ≥+0.30 均未达。
机制入 spec/search-protocol.md，泛化须 held-out 新题双 fresh
judge 复验。明细：evidence-ledger-2026-12-17-18.md §13。

## 14. 2026-12-18 Canopy 多机位+性能+representation 规格整合

红杉五机位实测：默认仰角藏病灶（平视地面空场、逆光无透射亮边）；
性能账主帧 139 draw/139,782 tri、全 pass draw 上界 ≈254、LOD
对象 0。representation 六字段映射进 object-analysis §6+五视图
验收+性能账口径。效果未做同题对照，UNVERIFIED。明细：
evidence-ledger-2026-12-17-18.md §14。

## 15. 2026-12-18 Representation4 + Canopy6（执行原则沉淀）

四题五路线 A 冻结 2.96/B 真实结构 3.85/C 多尺度 3.91/D 参考驱动
3.54/E 混合资产 3.84：优先真实结构与多尺度，参考纠先验不保分，
资产补表面不补结构。Canopy6 F=D+E 4.25/卓越 4.05；空隙先行、
透光联动、控制几何投入。明细：evidence-ledger-2026-12-17-18.md §15。

## 16. 2026-12-18 Ground6 地面与接触（PARTIAL）

雨林溪谷 A 3.50 → F 组合 3.80（+0.30 压线不宣称稳过）；跨题
+0.48、Regression 废墟花园 −0.30，验收「严重回退 0」未达。
注意：跨题泛化当时用场景层等价实现，生成件本体复测未复现
（§25），+0.48 不得引为本体泛化证据。明细：
evidence-ledger-2026-12-17-18.md §16。

## 17. 2026-12-18 Zicore/swash 吸收（PARTIAL）

swash-system 浅水+泡沫+沙湿度原创重写，单测守恒成立；深入轮
八项未做全部升级，盲评 detail/foam 胜 bypass、sea field 输
bypass（视觉收益未成立）；音频听感 UNVERIFIED。明细：
evidence-ledger-2026-12-17-18.md §17。

## 18. 2026-12-18 tsubunova 粒子吸收（PARTIAL）

particle-fx 解析运动十二族等，覆盖母集団 63 项（implemented+
verified 30/adapted 9/spec-only 12/rejected 9/unverified 3）。
附 Geolo 全仓复查：扩 seed 盲评 8 seed 新 3.20>旧 rock 2.80、
8/8 胜，盲性不完全，PARTIAL 不摘（§9 淘汰候选至此撤销）。明细：
evidence-ledger-2026-12-17-18.md §18。

## 19. 2026-12-18 Unity VFX 学习与四道练习（PARTIAL，画面门未达）

VFX Graph+Shuriken 覆盖 70 项（implemented 7/adapted 17/
PARTIAL 41/rejected 3/unverified 2），保 scrub 纯函数不吸收 GPU
状态模拟。四道练习（爆炸/传送门/闪电/治愈）地板维均未达 3.5
画面门，瓶颈是主体形态与环境受光先验非机制缺件。后续 §21 过
3.5、§24/§34–§36 冲 4.0 未达。明细：
evidence-ledger-2026-12-19-20.md §19。

## 20. 2026-12-19 OpenAI human oversight 吸收（监督测量）

官方自述数据（披露率 <50%、理解答对 51%）驱动 validation §12：
D1–D5 决策分级、D2+ 强制披露、静默改分母判缺陷。效果当时未测，
抽查见 §22，规则修订见 §23。明细：
evidence-ledger-2026-12-19-20.md §20。

## 21. 2026-12-19 粒子主体形态打磨 round2（过 3.5 画面门）

参考研究先行+通用件（bandCount/lift/radialProfile/地面 cracks·
rune/energy 解耦）后双盲四道地板维均 3.5/3.5 过门、同批全胜旧
锚；地板恰 3.5 非 4，不宣称宣传图级。明细：
evidence-ledger-2026-12-19-20.md §21。

## 22. 2026-12-19 决策披露率首次抽查（PARTIAL）

回溯三轮 26 项 D2+ 决策：四要素全披露 0/26、至少提及 19/26
（73%）、真静默 0；最重未浮出为 Ground6 泛化测的不是入包件、
抬剂量再盲评+专项指标未浮出。建议 D3+ 四要素/D2 两要素，后经
用户拍板（§23）。明细：evidence-ledger-2026-12-19-20.md §22。

## 23. 2026-12-19 披露规则分级修订（用户拍板，效果未测）

validation §12.2 改为 D3+ 四要素全写、D2 只写改了什么+为什么
（不可逆或备选代价显著的 D2 升按 D3+）、汇报附决策清单 ≤8 行；
D3+ 目标 100% 与未披露降 PARTIAL 不变。首轮抽查见 §26。明细：
evidence-ledger-2026-12-19-20.md §23。

## 24. 2026-12-19 Unity VFX round3 冲4分（未达，stop）

终评地板维爆炸 3.5/3.0、门 3.5/3.5、闪电 3.0/3.0、治愈 3.0/3.0，
未达 4.0；瓶颈舞台/形体先验>机制。明细：
evidence-ledger-2026-12-19-20.md §24。

## 25. 2026-12-19 Ground6 本体复测/接触合并/废墟剂量（PARTIAL）

生成件本体跨题 1 胜 3 负均 ΔQ −0.09，未复现场景层 +0.48（§16）；
表达面修复后废墟/极地 Δ+0.10/+0.10 自盲压线，银杏/峡谷未复测
不宣称泛化。接触贴片合并 draw 241→176。明细：
evidence-ledger-2026-12-19-20.md §25。

## 26. 2026-12-19 披露率正式抽查（新规则首轮，PARTIAL）

分母 D3 10/D2 14：报告层清单模板已执行，汇报层清单仍缺，浮出
10/24、D3 目标 100% 未达、时点缺口未修；与 §22 口径不同不可直
接比改善。明细：evidence-ledger-2026-12-19-20.md §26。

## 27. 2026-12-19 PARTIAL 短板逐轮单变量迭代（PARTIAL 不摘）

swash 远海 whitecap gain80 入包、weather frontDark 0.85 入包
（与 rain 命名仍未完全分离）；poseidon ageTone 0.40–1.0 全平停
迭代，归因机制覆盖太稀，勿再调此向。明细：
evidence-ledger-2026-12-19-20.md §27。

## 28. 2026-12-19 Astra Worlds 挑战站+六世界吸收（PARTIAL）

挑战站案例清单未确认（SPA 抓取限制，不下不存在结论）；六世界
提炼路线 F 真实数据锚定+地标可识别性门+时间盒协议、相机飞行
交付契约。宣传片 CGI 与作者自述耗时不作定数。明细：
evidence-ledger-2026-12-19-20.md §28。

## 29. 2026-12-19 Astra Worlds 画廊 96 投稿逐个提炼（PARTIAL）

96 条元数据/95 封面/58 可玩世界静态文本分析（未运行外部代码、
作品未声明许可证只提炼抽象机制）；入包六 systems+四 detail 核，
全部未实渲、票数不作质量依据、不宣称效果提升。明细：
evidence-ledger-2026-12-19-20.md §29。

## 30. 2026-12-19 Camellia 提炼（PARTIAL）

MIT 只读深挖，原创 flower-organ/ray-bvh/caustic-grid/thin-sheet；
held-out 木槿 skill 杯形双层+焦散胜 bare 平瓣，地板如实。单图
PNG 与 grid 不一致事故 2026-12-20 闭合：单图与对照 grid 必须同源
同一步生成并机械断言相等。明细：
evidence-ledger-2026-12-19-20.md §30。

## 31. 2026-12-19 Vitrine 评估吸收（PARTIAL）

MIT 只读深挖，真增量五核（portal-render/planar-reflection/
slope-moments/comparison-gate/flight-dynamics）；接触账本/声音
传播/Blender adapter 登记按需吸收未落件。未独立评审。明细：
evidence-ledger-2026-12-19-20.md §31。

## 32. 2026-12-19 迭代升级：证据层+地板门（PARTIAL 子集升格）

数值核交叉验证（software-raster 零分歧、audio 谱比 1.000 听感仍
UNVERIFIED、governor 极限环修复、delivery 故障注入零违规）；
主体分离地板门 subject-separation-gate 校准 n=16、含 held-out
declared 判定 n=19 双零误判（旧写「校准 n=19」已纠正）。十件无一
摘 PARTIAL。明细：evidence-ledger-2026-12-19-20.md §32。

## 33. 2026-12-20 卡兹克圆明园工作流帖吸收（PARTIAL）

真缺口为生产期资源治理，入 detail/production-governor+规格；
held-out 模拟全并发峰值 128GB→分波 46GB、去重省 75.7%。帖中
数字为作者自述单例不作定数，真机生产链路 UNVERIFIED。明细：
evidence-ledger-2026-12-19-20.md §33。

## 34. 2026-12-20 Unity VFX round4 重做舞台冲4分（未达，stop）

暗舞台胜案+systems/vfx-stage，终评爆炸 3.0/3.0、门 3.5/3.5、
闪 3.5/3.5、治 3.0/3.0，4.0 差 0.5–1.0，瓶颈形态精致度+柱体
死黑。明细：evidence-ledger-2026-12-19-20.md §34。

## 35. 2026-12-20 Unity VFX round5 换形态路线冲4分（未达，stop）

每道 3 表示法候选纯换形态证伪（新图全输或平锚）；负向知识：
实体表示法不自动提升精致度，旧成立件不可替换只能增补。明细：
evidence-ledger-2026-12-19-20.md §35。

## 36. 2026-12-20 Unity VFX round6 资产精细度（未达4.0，stop）

三角约 4x+1024 四图地板维仅 +0.5（三道）；克制（降噪降亮）不
等于精致且压暗柱面。4.0 差 0.5–1.0 归因审美先验。明细：
evidence-ledger-2026-12-19-20.md §36。

## 37. 2026-12-20 72h 10 例测试 + 六条改进（PARTIAL）

skill 10/10 胜 bare 但仅 2 例逐字 prompt、8 例题材重构，该批
结论已按 validation §14.0 作废口径、引用须带标记，只测流程
完整性非画面上限。六条改进落机械门（material-floor/score-
calibration/frame-gate lint/双齐入选门等），净增益未验证。明细：
evidence-ledger-2026-12-19-20.md §37。

## 38. 2026-12-20 近 5 天 prompt+演示双齐 10 例 + 保真修复复测（PARTIAL）

A 级 7+B 级 3 分段报，skill 五维 3.01 vs bare 1.54、材质 2.18；
5 例保真偏差（身份件缺失/违硬约束/数量不符）只证明规格化构成
胜朴素构成。prompt-fidelity-gate 四杠杆后 3 例复测双盲 6/6 胜
旧帧、新五维 4.15 vs 旧 3.00。明细：
evidence-ledger-2026-12-19-20.md §38。

## 39. 2026-12-21 10 轮视觉打磨 + 模型/技能根因拆解（PARTIAL）

三题 r10 vs r0 盲评 6/6 胜（3.83 vs 3.27），但 r5 在两题胜 r10：
前 5 轮真增益、后 5 轮过头，无中途盲评看不出拐点。剩余差距
估计先验 35–45%、强制力 15–20%、组装/搜索各 10–15%（估计非
实测分解）。明细：evidence-ledger-2026-12-19-20.md §39。

## 40. 2026-12-21 光照四维（光照/地面反光/阴影/模型精细度，PARTIAL）

逐题量化中间调饥饿/无 IBL 洗亮/洗白；程序化 IBL+曝光下调+
反光对位等改进双盲 L 4.08 vs base 3.58、5/6 胜，05 中间调
像素仍 FAIL。回填 render-quality §5+declare lighting4+frame-gate
像素审计。明细：evidence-ledger-2026-12-19-20.md §40。

## 41. 2026-12-21 今日案例抓取 + 10 例三列测试（PARTIAL）

当日严格双齐仅 1 例完全核实+1 例条件通过，不硬凑。软件单帧
skill 20/20 胜 bare、五维 2.91 vs 1.69、材质 1.8。**警告：该批
skill 臂后查明未触发技能（手写 2D 单帧、零组装零门禁，§49），
不得引为技能效果证据**；全流程复测见 §50。明细：
evidence-ledger-2026-12-21-22.md §41。

## 42. 2026-12-21 比例/水体/色彩三方向打磨（PARTIAL）

detail/scale-audit+water-style+oklch 三纯核入包；Standard 一题
盲评 skill 3.2>bare 2.4、3.7>bypass 2.8，尺度锚增益未证实
（bypass 反更准）。明细：evidence-ledger-2026-12-21-22.md §42。

## 43a. 2026-12-21 GameDev-AI 材质目录吸收（PARTIAL）

46 skills 盘点只吸收材质 5+薄膜，入 detail/material-effects
六纯核；材质实验室双盲 skill 3.4/3.3 vs bypass 2.5/2.8、材质
4.0 vs 2.0/2.5，单题自盲 PARTIAL。明细：
evidence-ledger-2026-12-21-22.md §43a。

## 43b. 2026-12-21 四链接方法论吸收（PARTIAL）

cloud-atlas(MIT)/tideclock/tornasol-orbita/spider-view（后三者
无许可只学思想）共同方法论单一事实源多投影，入 perceptual
规格+十一核。真独立评审/真 GPU/听感 UNVERIFIED。明细：
evidence-ledger-2026-12-21-22.md §43b。

## 44. 2026-12-21 粒子效果拓展 expand1 八道（PARTIAL）

vfx-recipes 4→12 道，机制族真不同；画面未达 3.5 门者保留
PARTIAL，expand2 后 0/8 过 3.5（§47 为当前判定）。明细：
evidence-ledger-2026-12-21-22.md §44。

## 45. 2026-12-21 分镜头渲染元素对照吸收（PARTIAL）

五类主体已覆盖，真缺口镜头级契约与小尺度介质核，入 shot-
elements 九核；FLIP/SPH 为 PIC-lite 近似、真光追与逐物体运动
模糊纯核仍缺，登记不冒充。明细：
evidence-ledger-2026-12-21-22.md §45。

## 46. 2026-12-21 六技能框架对照吸收（PARTIAL）

主体已覆盖，只补 pipeline-contracts 四契约核（坐标/单位/版本、
拼接板账、SSIM+帧时双门、镜头元数据+音画对齐）；bypass 当优化
双门 FAIL。明细：evidence-ledger-2026-12-21-22.md §46。

## 46b. 2026-12-21 交互高度场水体吸收（PARTIAL）

evanw/webgl-water 只学机制，入 detail/water-heightfield；修一轮
后盲评 2/2 胜 bypass（3.0/3.4 vs 2.7/2.9），地板维仍低于
bypass 如实保留。明细：evidence-ledger-2026-12-21-22.md §46b。

## 47. 2026-12-21 粒子形态语言升级 expand2（PARTIAL）

形状库+拖尾+成形体升级后双盲两轮地板 2.5–3.0、0/8 过 3.5，
参数轮回退已回滚；不以机制沉淀冒充画面达标。明细：
evidence-ledger-2026-12-21-22.md §47。

## 48. 2026-12-21 Windows CLI 三门入口修复 + verify BLOCKED（PARTIAL）

三声明门 Windows 路径拼接永不相等致 CLI 静默 exit 0（坏 JSON
也不报错），已改路径比较；verify 堵三处降级，无可解析 verdict
一律 BLOCKED。Windows 真机未亲验，待 push 后真机复测三门坏
JSON 非零退出。明细：evidence-ledger-2026-12-21-22.md §48。

## 49. 2026-12-21 trigger 预检 + specLoad 装载规则（PARTIAL）

病灶即 §41 假触发。trigger 预检开跑前逐项判档位/claim/管线/
表示/必备段/组装/装载/门禁；软件 2D 单帧或零组装只能标 skill-
heuristics-lite 且 claim=process-only。specLoad 三层装载预算
Lite 196,608B/Standard 262,144B/Pro 393,216B，字节实测对账；
门只查声明一致，不证明 spec 真读入或读懂。明细：
evidence-ledger-2026-12-21-22.md §49。

## 50. 2026-12-21 Standard 10 例全流程复测（PARTIAL）

同 §41 输入集补跑全流程：trigger PASS、specLoad ≤262,144B、
组装率 0.308–0.500、门全跑。双盲（同模型自盲非真独立）10 例
skill vs bare 20/20 胜、五维约 4.0 vs 约 1.66、材质约 3.65；
bypass 对照 8 胜/4 负/2 平，IBL/反射剂量为下一杠杆。#1016
frame FAIL 保留不调阈值；不打 Astra 百分比，效果层 PARTIAL。
明细：evidence-ledger-2026-12-21-22.md §50。

## 51. 2026-12-22 00GameDevs 特效库机制吸收（PARTIAL）

100 道特效只学机制分类与生命周期，逐件复制拒绝；真缺口玩法向
四族入 systems/vfx-gameplay（预警指示器/定向光束/斩击弧/投射
物），未独立盲评、机制演示级不冒充宣传图级；冲击帧/黑洞扭曲等
记候选未吸收。用户拍板先留本地，未打包未 push。明细：
evidence-ledger-2026-12-21-22.md §51。

## 52. 2026-12-22 00GameDevs 候选五族落地（PARTIAL）

用户拍板候选五族继续做：冲击帧（hit-stop 解析时间弯折）/
互动贴地雾（解析尾迹密度凹陷，bypass 对照）/黑洞（判定-
视觉同几何+透镜偏折纯核与 GLSL，RT 屏幕扭曲未接不冒充）/
法阵喷发（复用预警读数）/齐射调度（fan/ring/wave/homing
确定性发射表）入 systems/vfx-gameplay 共九族，单测 81/81，
exact demo 五族切换 headless errors=[]，截图亲眼修三轮。
未独立盲评、机制演示级；先留本地未打包未 push。明细：
evidence-ledger-2026-12-21-22.md §52。

## 53. 2026-12-22 PBR 全覆盖 + Filament BRDF 基准（PARTIAL）

用户定版全覆盖、BRDF 用 Filament：目录 32→44 类（宝石/碳纤维/车漆/
眼睛/牙齿/指甲/果皮/油膜/肥皂泡/丝绸/天鹅绒/牛仔），掩码图驱动、
分层风化、金属 aniso、锈 metalness 掩码、叶背光注入、specularColor、
diffuseTransmission、SSS 五预设（wrap 近似声明）全接线。Filament
模型族纯核 detail/filament-brdf（GGX/Smith 相关/Kelemen 清漆/Charlie
绒面/aniso GGX/wrap）+ furnaceIntegral。44 类逐类白炉首测掠射超能
1.23–1.46（直射原式近似），能量补偿（diffuse Fresnel/透射/sheen 分账
+ clearcoat 双程衰减，声明非直射原式）修复后全 ≤0.958，负对照可复现。
单测 filament-brdf 19/19、material-extended 441 断言、全量 94 文件绿、
drift PASS。实渲实验室双盲（自盲非真独立）全覆盖胜 bypass 12/14 类，
车漆/丝绸输后已调参未复盲；精致度 3.0–3.5，效果层 PARTIAL。
明细：validation/pbr-full-20261222/report.md（包外）。未打包未 push。

## 54. 2026-12-22 黑洞透镜+冲击帧 post 闭合（PARTIAL）

§52 两 PARTIAL 闭合：post-system opt-in 透镜扭曲（公式
import 单一来源，Bloom 前 HDR 域）+冲击帧反相/色差（ACES
后显示域），默认关旧链不变、量 0 恒等（impact-off 与
lens-on 逐字节相同）；particle-post 67、全量 94 文件复跑
对账全过、drift PASS，exact demo headless errors=[] 截图
亲眼弯折/反相成立。未独立盲评，真 GPU UNVERIFIED；先留
本地未打包未 push。明细：evidence-ledger-2026-12-21-22.md §54。

## 55. 2026-12-22 vfx-gameplay 九族+post 深挖细化（PARTIAL）

探针扫包络连续性/确定性/极端参数/默认关零回归后逐族细化
（spec/particles-and-post.md §1.11.1 原理/边界/失败模式）并修
真 bug: spin 当速率乘绝对 t 使黑洞坍缩期角速度 13-17 倍、
法阵符文反转（改解析积分 spinPhase）; 雾 shader push 死代码
（改位移采样）; 光束宽度 scale 轴错位过冲伸长穿命中点;
impact speedLines 末端跳变 0.6、rune 残留柱瞬间消失+alpha
跳变 0.4、beam 短 fire fade 跳变 0.36、telegraph 脉冲实际
频率 84 非标称 32; 极端参数 NaN 类（wake life0/fog radius0/
spiral horizon0/volley perWave0/warp slowScale 越界）全钳制,
未知 shape/mode 抛错; post aspect<=0 透镜静默失效、CPU 镜像
越界、setLens 部分更新重置 center、色差上限名实修正。
单测 vfx-gameplay 81->134、particle-post 67->75, 全量 95
文件绿（并行 impact-kit 在途）; 三套 exact demo 重建实渲
errors=[], bypass 像素差 fog 4.42%/lens 23.13%/impact
99.98%（t0.02）。drift FAIL 仅并行 impact-kit 未登记三项,
非本轮; verify smoke 100s 超时未完成。仍 PARTIAL: 未独立
盲评、真 GPU/移动帧时间 UNVERIFIED。只改本地未打包未 push。


## Detail Files

- `evidence/evidence-ledger-2026-12-17-18.md` — §7–§18 完整原文：重新评价/消融、水母与 VRE、深实现盲评处置、优化轮输轮清单、Autonomous8/Search8、Canopy/Representation/Ground6、swash、粒子吸收；查逐轮分母、评审方式、PARTIAL 清单时用 `muse.read` 打开。
- `evidence/evidence-ledger-2026-12-19-20.md` — §19–§40 完整原文：Unity VFX 四道与 round2–6、监督披露三轮、Ground6 本体复测、Astra Worlds/画廊、Camellia/Vitrine、地板门、生产期资源治理、72h/近 5 天案例、打磨根因、光照四维；查负向知识与被推翻结论的原记录时用 `muse.read` 打开。
- `evidence/evidence-ledger-2026-12-21-22.md` — §41–§54 完整原文：假触发与 trigger/specLoad 规则、Standard 10 例触发账、Windows CLI 修复、粒子 expand1/expand2、各机制吸收轮；查最新全流程证据与待真机复测项时用 `muse.read` 打开。

## 56. 2026-12-22 冲击力深度打磨 impact1（PARTIAL）

用户判定冲击力不足。参考量化五拍时序/hit-stop/trauma 震屏/
三值色板/选择性 bloom 落规格 §1.12 数值靶; 新通用件
systems/impact-kit (纯核包络/震屏/色板 + 次级层暗背衬/光池
裂纹/双环/碎屑/前景火花/速度线, 单测 120) + 21 道统一
impact 呈现 (暗舞台压暗/低机位近距/主体放大/FOV punch)。
三轮剂量修正: r1 次级层全面洗白回滚, r2 圈环抢戏, r3/final
降 rim/曝光/定向修。双盲评 42 图混旧锚: 新版 0/21 双过 3.5
(双过仅旧锚传送门/闪电), 对锚 14 胜 3 平 4 负, 地板均值
2.74 vs 2.24; gameplay 大涨幅含舞台占幅增益, 配方十二道
5 胜 3 平 4 负 (传送门裁切/闪电地面环稀释输锚)。
分离门 declared 框: 1 PASS (烟花) 16 WARN 4 FAIL 未调阈值。
exact demo 21 切换 headless errors=[], 全量 tests 95/95,
drift --strict PASS, 包内 0 图。PARTIAL: 未过 3.5 门不冒充
成品级; 真 GPU UNVERIFIED。只改本地未打包未 push。
明细 research/unity-vfx/impact1/ (PLAN/BLIND/shots)。

## 57. 2026-12-22 冲击力三轮单变量差异实验 impact2（PARTIAL）

用户令续打3轮每轮找关键差异。轮1地面层级倒置(地面带亮像素
36.4%>主体25.9%): groundDose.36双盲0胜20平1负、均值2.56/2.57
证伪回滚。轮2噪声层(碎屑/速度线/火花): noiseDose.22双盲
1胜19平1负、均值2.607=锚证伪回滚。共同证据: 呈现剂量盲评
不可见。轮3弱主体缺凝聚核心: makeSubjectCore实体芯+rim壳+
光柱+轨道碎片(弱道大剂量)双盲10胜11平0负、地板均值
2.762 vs 2.488 (+0.27), 弱道impact/projectile/slash各+1.0,
双过3.5 frost/portal(新旧同)。成立, 保留轮3终局呈现。
残余: 核心白球过曝+碎片同质化。规格§1.12已登记判据。
exact demo每轮21切换errors=[]; 真GPU UNVERIFIED; 只改本地。
明细 research/unity-vfx/impact2/ (PLAN/round1-3)。

## 58. 2026-12-22 扣细节单变量轮 detail-polish（PARTIAL）

10 例逐例审计（主体/材质/边缘/接触/色彩过渡量化）后每例唯一单变量:
盘面细丝/hero车三级件/机身表面系统/fresnel边缘光/帆布缝线/室内接触影/
羽片层/锦鲤斑纹/犬毛毛流/接触影足迹。新增 detail/detail-audit 像素
审计纯核+spec/detail-polish R31（主体裁框防负空间误判），单测 5/5，
drift --strict PASS（tests96/adapters158/直引119）。审计下限 6 例全达、
4 例主判据达子判据未达（04 sep门量未重算/992两区/09全帧flat/10原ROI
mean）如实 PARTIAL。双盲评（同模型自盲非真独立，个别理由 confabulation
打折）新18/旧2/平0，对照上轮小剂量 8/0/12——变量落大面积主体表面后
可分辨性提高。992 旧帧相位不可复现已证，用同 t bypass 对照。
明细 validation/detail-polish-20261222/（包外）。真 GPU/真独立评审
UNVERIFIED，效果层 PARTIAL 不摘。只改本地未打包未 push。

## 59. 2026-12-22 细节打磨 impact3（PARTIAL）

用户判定整体还行、细节有差异。逐道 2x 裁切审计: 21/21 共用
通用白切面球核心+白三角碎片+梯形光柱三件套同质化, 近白
(min>=210) 超 2.5% 共 6 道 (beam/slash/impact/fog/blackhole/
rune)。轮A 语义核心变体 (19 variant 逐道形态+三值色小热芯
+碎片形状族分化+光柱收窄): 双盲对 impact2 轮3 锚 1胜20平
0负, 地板均值 2.726 vs 2.714 (+0.012), 过门 portal 1/21。
轮B 接触层 (暗接触盘+彩色过渡环): 双盲对轮A 1胜20平0负,
均值 2.857 vs 2.845 (+0.012)。两轮假设在盲评地板尺度证伪:
细节同质化裁切可见、修掉后地板维不涨 (与 impact2 剂量证伪
同型: 地板约束在主体内部精致度/形态先验)。语义变体保留为
细节沉淀 (用户细节诉求对症, demo ?round=0 可对照), 不宣称
画面过门。分离门 declared 中心框: 1 PASS/13 WARN/7 FAIL
未调阈值。tests 96/96, impact-kit 141, drift PASS, 包内
0 图。真 GPU UNVERIFIED。只改本地未打包未 push。
明细 research/unity-vfx/impact3/ (PLAN/audit/roundA/roundB)。

## 60. 2026-12-22 OpenPBR Surface 吸收（PARTIAL）

用户令学习 academysoftwarefoundation.github.io/OpenPBR。只读规范
全文 v1.1.2（未下载/运行 MaterialX 参考实现），对照 44 类目录与
Filament BRDF 核逐项找真缺口：EON 粗糙漫反射（Lambert 给不出粉体
掠射压平）、F82 金属边缘凹陷、coat 吸收染色/内反射变暗/粗糙化/
伪 TIR、specular_weight IOR 调制、SSS alpha 反演与透射体积散射
系数、Abbe 色散参数化、薄壁模式、fuzz≠sheen 语义、元数据纪律
（ACEScg/cm/µm）。原创落地 detail/openpbr 纯核+spec/openpbr-
mechanisms（42 参数全表/缺口账/拼装分账防双扣/双向转换 lossy
清单），单测 22 项：EON 白炉积分=1.000（补偿归一自导，规范转录式
差 pi 因子以实测锁）、F82 锚点、coat 变暗锚 Δ≈0.52（Eb0.5/η1.6
粗糙基底）、aniso 双口径往返恒等。探针抓 thinSheet 非 RGB 数组
NaN 已修。PARTIAL 保留：fuzz LTC 表未吸收（数据不在规范文本）、
目录 σ/coat_color/金属边缘色未标定、实渲对照与联合白炉未做、
GGX 多重散射补偿仍缺、真 GPU UNVERIFIED。基准决策：Filament
仍为 BRDF 基准，OpenPBR 作互操作+补瓣层不翻转全包语义。
只改本地未打包未 push。

## 61. 2026-12-22 LinearAbiltyCastingThreeJS 吸收（PARTIAL）

用户令吸收 achrefelouafi/LinearAbiltyCastingThreeJS。只读深挖
（commit 97f1de1，代码 MIT Copyright (c) 2026
mohamedachrefelouafi；FBX/HDR/贴图资产不在 MIT 内不吸收），
未运行/构建其代码，README 数字为作者自述不作定数。对照九族/
particle-fx/post-system：单点机制本包更深，真缺口在交互施法
工程层——玩家瞄准状态机统一 cast 契约、米制 SDF 指示器、
travelling front 时钟、无量纲记录+live 参数、snap 双时钟、
参数 ribbon 角色复用、beam facing 三层权重、灯池/冷却/分数
发射器预算契约。原创落地 detail/linear-casting 纯核+
systems/aim-casting 指示器件+spec/linear-casting-mechanisms，
单测 71 项（front 解析积分/反函数往返、米制恒宽、zone 外唇
诚实、snap 落回、合并原型污染防护等）。刻意不同于源：状态 t
纯函数可 scrub（源 dt 积分+Math.random）、读数诚实外唇=真半径
（源 boundaryBias 越界）、invalid 非颜色单编码、cast 载荷拷贝。
PARTIAL 保留：指示器件未实渲盲评、事件流式 GPU 粒子池/decal
池/distortion 通道/program prewarm 未落地、灯池无优先级抢占、
真 GPU UNVERIFIED。只改本地未打包未 push。

## 62. 2026-12-22 awesome-opus-5.6 22 例逐个拆解吸收（PARTIAL）

用户令逐个拆解 dataelement/awesome-opus-5.6（commit a55cbcc，名单
CC0-1.0 只覆盖名单，作品归作者；Opus 5.6 未正式发布、归属与耗时
均为作者自述无失败分母）。分母 22 件：3D 5/Web 3/动画带源码 7/
纯视频 7，作者集中于约 8 人。证据分级：动画 7 例+jazii 三例+
tiles+inkling 读源码文本（只读未运行）；3 个 claude.ai artifact
源码不可达只有描述层；纯视频 7 例只有 6 帧预览节选、机制推断
标强度。许可证仅 bide/inkling MIT，其余多无声明=保留权利，
同人 IP 不碰，全部只学抽象机制原创重写。理论提炼两轴：乐谱即
世界模型（整数帧节拍网格/乐谱查询层/track 绑定账/事件账本）与
身份守恒变换（元素池 key 匹配/刚性件无 scale 槽/爆炸装配/
pass 门同谓词/守恒单调账）。原创落地 detail/film-score（47 测）
+detail/identity-morph（39 测）+spec/opus56-mechanisms（22 例
逐个表/理论/缺口账），drift --strict PASS（spec 79/tests 100/
adapters 163，直引 123/163）。PARTIAL 保留：合成人声全链、deck
机制、FPS viewmodel、2D 手绘叙事、纸媒介、cel 头等登记未落地；
新核未实渲盲评，听感/真 GPU/真独立评审 UNVERIFIED。只改本地
未打包未 push。

## 63. 2026-12-22 Opus 5.6 六仓逐个拆解吸收（PARTIAL）

用户令逐个拆解 JackChen-me/awesome-claude-opus-5.6-games（41）、
emilyduet/opus-demos（16=4题×4强度）、flowith-ai/awesome-claude-opus-5.6
（679=作品306+对照373）、evalcases/awesome-claude-opus-5-6-cases（36）、
fengyiqicoder/awesome-opus-5.6（80）、mehditalebidev/claude-opus-5-6-showcase
（建成5）。毛数857仓间大量同作转载不报合并唯一数；模型归属/耗时全作者
自述无失败分母，对照帖无盲评禁止读作模型优劣。许可证：三仓名单CC0只
覆盖名单、evalcases无许可保留权利、emilyduet CC BY-NC禁商用、mehdi整体
MIT。去重：fengyiqi id1-23与已吸收22例同集、evalcases确切重复2、flowith
疑似同作14-17（标题改写须id对齐）。理论补三轴：验收即玩法、制造过程
即叙事、强度梯度只加验证深度。原创落地 detail/attract-contract（22测）+
detail/gesture-recognize（17测）+detail/voxel-mesh（21测）+detail/thread-craft
（20测）+spec/opus56-6repos-mechanisms。PARTIAL保留：地理数据管线/时间
冻结/风格前锋/塞流延迟/公平分配/照片消融/Blender DCC（定位冲突待裁决）
等登记未落地；四核未实渲盲评，真GPU/真独立评审UNVERIFIED。只改本地
未打包未push。

## 64. 2026-12-22 vfx-forge 吸收（PARTIAL）

kevintngo/vfx-forge（MIT, Kevin Ngo, 52b2b79）只读深挖未运行：15 效
完整小场景，题材本包已有；真缺口引擎层四组原创落地
detail/fluid-kernels+volume-kernels（欧拉气体/体积链纯核）+
detail/scar-reveal（损伤场/逐片显形/级联）+detail/spectral-air
（光谱大气/alpha 覆盖率）+spec/vfx-forge-mechanisms，单测 23 项。
PARTIAL：GPU 流体编排/云顶场/远景图集/扭曲通道等登记未做，
未实渲盲评，真 GPU UNVERIFIED。只改本地未打包未 push。

## 65. 2026-12-22 X 帖 sunset_evm 四角色/timing 吸收（PARTIAL）

用户发 X 帖 sunset_evm/status/2135368155950125413，主聊天读全文
转述要点（四角色 Director/Builder/Sound/Critic、timing.json 单一
时钟纯函数 renderAt(t)、10s30fps 只导 300 帧、弹簧过冲闭式、
check.py 硬检查盲评 AB、BT.709 打标）；未复制帖文/代码/常量，
效果耗时类自述不作定数。对照已有 renderAt 原则/film-score 乐谱/
springStep 数值积分/盲评翻转教训，真缺口为 timing 文件契约与
导出门。原创落地 detail/film-timing 纯核（timingVerdict/四角色
交接账读旧版 FAIL/framePlan 终点不导非整数如实报/springClosedForm
解析解三档+过冲峰时 settle 公式/exportHardCheck 一票否决/
bt709TagVerdict 三标签成套 srgb 冒充硬错/blindABVerdict 位置
偏倚作废）+spec/film-timing-mechanisms，单测 13 项全过。
PARTIAL：未实渲短片盲评、709 只验声明值未验编码器写出与
播放器读回、四角色漂移率未测，真 GPU/听感 UNVERIFIED。
只改本地未打包未 push。

## 66. 2026-12-22 三链接吸收 pixel-worlds/poolroom/FireyJS（PARTIAL）

三源只读深挖后只补真缺口、原创实现（不复制代码/资产/文案/
调参值），只改本地未打包未 push。
1) aimrdy/pixel-worlds（MIT，1d24d86，零测试）：像素画 mip 链
（EPX 上采样+投票下采样+整像素纪律）、动态部件合并账
（part-id+矩阵调色板，scene-merge 只管静态）、多方位剪影 IoU
跨作品防重、逐像素颤动翻转定位+held 对照。落地
detail/pixel-world-kernels+spec/pixel-world-mechanisms，单测
12 项（含 EPX→投票往返恒等、单方位雷同即 FAIL、held 不确定
负对照）。
2) poolrooms-next.pages.dev（Poolcore 泳池后室站）：只能抓到
加载空壳，引擎与画面未证实，不声称复刻该站；机制为题材通则
原创：模数房间图（连通/回路/门洞对齐）、静水一体化契约
（Fresnel 反射+Beer 吸收+焦散分账不超支）、瓷砖世界网格
（转角缝对齐+远距摩尔纹衰减）、涉水漫游纯核（碰撞滑动/
水深减速/帧率无关解析积分）。落地 detail/poolroom-kernels+
spec/poolroom-mechanisms，单测 12 项（含断连/门错位/焦散
超支/转角错位负对照、30/120/7Hz 同终点）。
3) maxliebscher/FireyJS（MIT，93a4c30，数值作者自调不抄）：
反应薄层段积分+质量归一体积积分、蔓延三通道网格（接触 max/
辐射环带/飞火哈希确定性，防火带断言）、带历史热材料体
（指数精确解/炭化结壳单调/回火计数/大步细步一致）、风历史
积分年龄回溯+在途燃料关阀尖端延迟。落地 detail/fire-kernels+
spec/fire-mechanisms，单测 16 项（含接触不双倍、防火带篡改
负对照、一步与三百步同账）。
新单测合计 40 项全过，drift --strict PASS（spec 85/tests 109/
adapters 175、索引 175/175、台账至 §66），全量测试 499 pass/
0 fail（约 179s）。PARTIAL 保留：三核均未实渲盲评、效果层未验证；IoU 阈值/
摩尔纹带/涉水与蔓延参数为起始带未标定；poolroom 目标站未证。
真 GPU/真独立评审 UNVERIFIED。

## 67. 2026-12-22 至 12-23 Opus 5.6 五例/十例测试与细节 R32–R34（PARTIAL）

六仓案例挑 5 例（火把地牢/浮世绘赛车/冻结暴雨/夜市捞金鱼/
窗边猫，均有 prompt 与演示）Standard 全流程：trigger 预检全过、
每例组装 4–6 件，盲评 20/20 选技能版（图底栏 arm 标签泄盲，
只作弱证据）；原作图后补官方预览图入三列最后一列。差异主因
机位类型错位（远景沙盘 vs 贴身视角），沉淀 detail-polish R32
机位先对齐+pitfalls「远景沙盘默认」；五例各 3 轮单变量打磨后
盲评赢 3 输 2（暴雨/猫贴身特写放大形体材质短板，如实记输）。
再挑 10 例带逐字 prompt+官方效果图测试：trigger 全过、组装
4–5 件，盲评 40/40 选技能版（同泄盲弱证据），保真门后 5 例
因身份件缺失如实 FAIL、材质门 10 例 PARTIAL（程序化材质非
资产级）未凑绿；剩余差距媒介错位与密度账，沉淀 R33 媒介先
对齐+原作密度账+盲评清标签。十例各 3 轮细节打磨（媒介→密度
→光）盲评打磨后 16 胜打磨前 4 胜（标签已清、翻转一致），
沙鲸输（像原作不等于更好看）如实记，沉淀 R34 媒介层先行。
明细 validation/opus56-test5-20261222/、opus56-polish-20261222/、
opus56-test10-20261222/、opus56-detail-20261223/（均包外）。
PARTIAL 保留：同模型自盲非真独立评审、资产密度与形体差距、
真 GPU UNVERIFIED。只改本地未打包未 push。

## 68. 2026-12-23 补齐输的方向 R35 与 verify smoke 超时根因（PARTIAL）

十例打磨输/平三例补细节丰富度：沙鲸放大占半屏找回冲击力
（粒子 900→5700、前景沙脊、逆光金纹）、潜艇甲板收窄拉长
纵深+军舰三级件+海面真起伏、剑斗甲胄逐件分层+地面软边
反光+岩簇宝塔密度；盲评 6/6 选打磨后（左右互换同选），
沉淀 detail-polish R35。资产层差距保留：鲸写实皮肤、军舰
表面明暗、斗士比例姿态、真镜像反射，调参数补不了。
梳理时 verify smoke 110 秒超时未确认，今晨查清非卡死：
实测全程 128s（verify.test 91.7s 内含约 14 次 standard
复跑、syntax-smoke 185 次 spawn --check 占 17.2s、
gates.test 16.8s 顺序跑），110s 是调用方上限不够。
修法不降门：syntax-smoke 改单子进程 vm.SourceTextModule
批量 parse（185 文件 17.2s→0.23s，坏文件负对照实测能抓，
子进程无可解析输出记 FAIL）；smoke 两份测试并行跑
（standard/full 全量仍顺序，runner 失败逐份 FAIL）。
复跑 smoke PASS 47/47、SKIPPED 7（与修前同分母），
全程 107.6s。本机 1.5 核并行有争用（verify.test 并行下
104.6s），下一杠杆是 negativeControls 约 40 次 spawn
批量化，本轮未做。PARTIAL 保留：同模型自盲非真独立评审、
真 GPU UNVERIFIED。只改本地未打包未 push。

## 69. 2026-12-23 RayEngine 量测机制吸收（PARTIAL）

用户发 3dnchu 介绍文，追官方仓 juggrnaute/rayengine
（Apache-2.0，75dba9b）只读 README，未运行未读源码。
12 项机制处置：已有 5（同光题材/同渲染器纪律/混合光追
分账/降噪契约/真值原则）、补 5（线性 HDR 对账/冻时间
定路径采序列+settle 账/镜面主表面替换/按功率选光 pdf/
能力探针 fail-visible，detail/ray-measure 纯核单测 8 项）、
登记未做 2（打包传递闭包、MCP 编辑）。源帧数与驱动
宣称作者自述不作定数。PARTIAL 保留：未实渲、真光追
GPU/降噪质量/真值收敛 UNVERIFIED。只改本地未打包未 push。

## 70. 2026-12-23 jeantimex/fluid 粒子流体吸收（PARTIAL）

用户发仓（MIT，9daf3ae，约 4.5 万行）三线只读深挖：
SPH 双密度松弛、FLIP/APIC 四变体、渲染四路。20 项机制
处置已有 5/补 12/登记未做 3（GPU 编排、PCG、真表面
张力），shot-element 登记的真 FLIP/SPH 纯核缺口补齐：
detail/particle-fluid 单测 13 项。源缺陷修正后吸收：
压力改 Monaghan 逐对守动量、粘度归一化双缓冲、外推含
真零速、厚度弦长不截断、仿射钳制、补 CFL 子步与哈希
相邻碰撞审计。PARTIAL 保留：未实渲、真 GPU/帧时
UNVERIFIED、参数未标定。只改本地未打包未 push。


## 71. 2026-12-23 彩绘玻璃光传输机制吸收（PARTIAL）

用户发 iamtechartist/threejs-stained-glass-animals（MIT，
fdc8928，2026-12-22 建仓）只读深挖 light/mats/stag/post/
glass 全文与 animals/water/main/views/sound/fx 注释头，未运行
未复制；动物石件为 Tripo/Blender 资产不吸收。机制处置：已有
（透明介质/焦散/身份守恒/步态/水面反射/post/音景/机位）、
补 6 组（光视角双层染色 shell×inside+静动缓存、Voronoi 铅条
片场、按铅条切体+逐片装配熔铅热、投彩球极幻灯、体积步进
同源光束分账，detail/stained-glass 单测 16 项）、登记未做 2
（UI 厚玻璃 SDF 折射、五图材质 GPU 编排）。核心一致性：光束/
地面色块/投彩同源同一染色账。PARTIAL 保留：未实渲、真 GPU/
帧时 UNVERIFIED、软度/铅条占幅参数未标定。只改本地未打包
未 push。

## 72. 2026-12-23 GameDev-AI 全站对照吸收（PARTIAL）

用户发 csdjk.github.io/GameDev-AI/?lang=zh。站点 SPA 文本
空壳，以数据包条目表（精选 40：特效15/后处理14/材质7/
渲染2/性能1/工具1）+README.zh-CN 为准，只读未运行未复制，
仓 MIT。2026-12-21 材质六机制已入包，本次逐类：已有
（材质7/特效15题材/暗角颗粒FXAA自动曝光眩光/草实例化）、
补 6 组（战争迷雾 LOS+记忆、UV 笔刷接缝+texel 密度、
Panini 投影、调色套件、SDF 粒子碰撞、网格粒子出生+
视差闪卡，detail/gamedev-catalog 单测 6 项）、登记未做
（Unity/URP 案例集逐条、社区/术语、复现包宿主工程）。
PARTIAL：未实渲、白平衡近似、网格 LOS 非多边形可见性。
只改本地未打包未 push。

## 73. 2026-12-23 《ひとつぶ》宝石研磨机制吸收（PARTIAL）

用户发 frontiergames.jp/games/hitotsubu。原站 JS 空壳
（辉光%/鉴定/削りすぎ%），玩法以公开介绍文为准：72 种
宝石 8 光学家族、粗磨去皮/细磨去雾/久磨同处永久云/
旋转引导/水洗鉴定/图鉴/宝石箱 24 锁定，未运行未复制。
已有：gem 材质类、transparent-media 折射火彩、UV 笔刷、
损伤场显形。补 detail/gem-polish 纯核单测 10 项：物体
空间四账场（皮/雾/永久云/粉尘）乘法辉光、双工具门控
（粗磨雾地板/细磨被皮挡）、过磨 heat 预警→损伤只增
双账鉴定、未磨质心引导转位、星光/猫眼/变彩/条纹
光学核、图鉴宝石箱账。登记未做：72 种参数表、合成音、
原石形体生成。PARTIAL：未实渲、参数起始带未标定、
原站手感未亲验。只改本地未打包未 push。

## 74. 2026-12-23 Blue Velocity 水上摩托机制吸收（PARTIAL）

用户发 bluevelocity.vercel.app。原站 JS 空壳（Starting up），玩法以
公开介绍文为准（PromptShipped 2026-12-22 收录，作者 @ajay_2512x，
模型归属站点说法未核实，prompt 未公开）：水上摩托热带海洋 13 岛、
三模式 free/trial 两圈/challenge 风暴漂浮物、点按跳长按加速、
空中旋转/后空翻/桶滚松手整平，未运行未复制。已有：海洋/浮力采样、
forms/boat、陆地车辆、跳跃/着陆判分、水花粒子。补 detail/watercraft
纯核单测 10 项：喷射转向（无油门不转向）+滑行抬升吃水+二次阻力
终速解析、波面斜率腾空弹道、特技整圈对齐才计分半圈摔零分、
点按/长按/Shift 消歧、水花发射账腾空为零、三模式检查点顺序计圈
+漂浮物种子散布避门。登记未做：岛屿地形碰撞、触摸布局、引擎声、
多机位表。PARTIAL：未实渲、参数起始带未标定、原站手感未亲验。
只改本地未打包未 push。

## 75. 2026-12-23 3DGS 提取未得+解析投影纯核补齐（PARTIAL）

用户发 splat-model.deepmint.studio（look=emerald-velvet-3d）
令提取 3DGS 文件。资产未取得：文本抓取 JS 空壳、搜索引擎
未索引、本机无 live browser；模型内容/格式/look 语义/
许可证全未证实，不凭链接字面猜。补包内真缺口（此前只有
explicit-api 确定性边界一段）：spec/gaussian-splat-mechanisms
提取协议+格式账，detail/gaussian-splat 纯核单测 10 项
（嗅探 magic 优先 gzip/zip 只算候选、PLY 头审计、.splat
32B 往返、资产审计、协方差、EWA 投影、排序并列裁决、
tile 键、前到后合成顺序负对照）。登记未做：SPZ/SOG/
KSPLAT 解码、PLY body 解码、GPU 排序编排。PARTIAL：
未实渲、真 GPU/帧时 UNVERIFIED。只改本地未打包未 push。

## 76. 2026-12-23 Pipeline 冲浪 + splat .spz 资产族浏览器实测吸收（PARTIAL）

两件此前文本抓取为空壳、浏览器实测补齐。Pipeline 冲浪：
管浪越深倍率与危险率同涨、浪尺度压迫、菜单即活演示。
补 detail/surf-tube 纯核单测 7 项：管深倍率二次/危险率
指数超线性+落唇追速比、期望入账内点最优 dwell*=1/hazard、
出管才兑现整趟账（未兑现单列/存活连乘）、尺度压迫指数
（浪高人身比+悬挑+陡面）四档+骑手可读地板、菜单即演示
六项审计（同场景同时钟/世界推进/同规则未声明差判作弊/
机制露面/接管不跳变，区别于 attract 自玩）。
splat-model 站：实测资产为 .spz 且 look 切换换资产本身
（一族模型非着色层），§75「资产未取得」更新：格式与
look 语义已证实，文件未下载、逐 look 字节/高斯数/许可证
仍未证实。补 detail/gaussian-splat 三函数单测增至 13 项：
classifyLookSwitch（资产族/着色层/mixed 判定定提取范围）、
auditSpzFamily（逐 look 一件/同资产挂两 look 报问题/
总量预算/缓存键带 look）、spzSwitchPlan（未缓存保旧资产
到 ready 原子换）。PARTIAL 保留：未实渲、参数起始带未
标定、原站手感/数值未亲验、SPZ 解码与真 GPU UNVERIFIED。
只改本地未打包未 push。

## 77. Opus56榜单吸收 PARTIAL
作者自述数字不作定数。补 era-genre 纯核5测。只改本地。

## 78. Opus56榜单技能相关深挖 PARTIAL
boss_leo长文全文复读,只学跟技能有关的:环境能力清单/效果驱动仿真派生/
动效范例锚定/品牌规格审计/体感倾斜输入/风格领地账/MCP管线账/
提示词溯源分级/子智能体分工契约,detail/opus56-skill纯核单测11项全过。
定价跑分面数耗时全作者自述不作定数;未实渲。只改本地未push。

## 79. sand3d 吸收 PARTIAL

Sandflow-ai/sand3d(Apache-2.0)只读深挖:与沙模拟无关,是LLM程序化
建模库架bpy(GPL依赖不引入,Blender adapter仍待裁决)。沙水流体
已有领先不吸收。真缺口原创落地detail/assembly-frames单测9项:
命名坐标系/bbox方向名/at保留、可执行关节限位耦合、构造标签u
存活丢弃明说、lay/snap/fill就座、step预算/介质可观察声明。
token倍数厂商自测不作定数;未实渲。只改本地未push。

## 80. Charge Open Movie Library 吸收 PARTIAL

MODELING HAPPY 介绍文只读:Blender短片Charge素材库两包合并、
CC BY改CC0(免署名可改编商用),工厂小物/建筑件/按材质分拣
废料+预组装/材质/烟爆特效。资产不下载不进包,只学接入账:
detail/asset-library单测10项全过——许可逐件判定(未知block)、
清单审计(source/version/hash/deps闭包/仿真缓存frameRange+fps)、
预组装展开叶子计数三角预算成环抛错、材质配额最大余数精确、
入场单位轴向归一尺度差>3倍报疑错。未实渲、未真下载核逐件
许可单位,PARTIAL。只改本地未push。

## 80b. aquarium_tank 吸收 PARTIAL

ft-lab/aquarium_tank(MIT)只读深挖:腔棘鱼全程序化,水/焦散/后处理已有不重做,物种坐标照片转录不搬。真缺口detail/aquarium-kernels单测9项:鳍条场同源/鳞片叠瓦+剖面S积分/对角鳍步态/shelter派生停留积分/玻璃污垢四通道/烘焙tile账。原作缺陷(假刚性头/alpha阴影分界不一致/绝对时间不可seek)不吸收;未实渲。只改本地未push。

## 81. 五链接吸收 2026-12-23（PARTIAL）

逐个只读：①tiny-wild.mindblown.ai 介绍页（本体 JS 空壳未试玩，
无开源许可）：异种护送+昆虫运动 detail/insect-escort 单测 8 项。
②MengTo/Skills（MIT）301→310 新增 9 件：地牢/反应表面/蒙皮审计
detail/mengto-increment 单测 9 项，第三方资产不在 MIT 内不吸收。
③studioziver day-052 官方玩法说明（无开放许可）：脆弱内嵌物挖掘
detail/fragile-excavation 单测 7 项。④06wj nocturne：原页 JS 空壳
仅标题「夜想曲·Nocturne」，公开搜索无介绍，玩法画面全部未证实，
不吸收不立项，待 live browser 实测再判。⑤tsubunova（MIT，
v5.0.1）：粒子本体 §18 已吸收不重做，补信号路由/武器拖尾/
Cast 拦截/聚集 detail/tsubunova-increment 单测 6 项，编辑器层不吸收。
新单测合计 30 项全过；未实渲，效果 PARTIAL。只改本地未 push。

## 82. 六链接吸收 2026-12-23（PARTIAL）

逐个只读：①webgpu.toys terrarium（一句介绍，本体空壳）：嵌套透射盒
阵列组装账 detail/nested-transmission 单测 4 项。②pgandslot 宝石研磨
職人（玩法说明完整，与 hitotsubu 不同游戏）：目标形模板贴合/四工具
减材/划痕方向 detail/gem-shaping 单测 4 项，手势映射登记未做。
③kitesurf golden hour（操作说明，本体空壳）：风筝-绳-人-板耦合
detail/kite-rider 单测 4 项。④studioziver play d=052：空壳无新材料，
增量未核实，维持 fragile-excavation 现状不立项。⑤antigravity-themes
（站体空壳，贡献指南）：双模式主题包 detail/theme-pack 单测 4 项。
⑥csdjk/GameDev-AI 增量：无确证新条目（精选三件为已登记 studies
曝光升级），补已登记雪轨+封面保真 detail/snow-trail 单测 3 项。
新单测合计 19 项全过；未实渲，效果 PARTIAL。只改本地未 push。

## 83. 丝与影 + Motion Factory 两链接吸收 2026-12-23（PARTIAL）

①csdjk LcLGenshinImpact viewer 文本抓取加载失败，追到仓
csdjk/LcL-SilkAndShade（MIT，00f8234）只读文本：Unity URP
风格化角色+实时织物交互，角色资产不随仓。已有 cloth/organic/
stylize/weather 不重做，补 detail/fabric-contact 单测 7 项：
局部接触投影（只改法向/幂等，折角全局反例明说）、撕裂双门、
破口种子轮廓与触发分离、材料-穿着坐标往返、时步封顶亚步余量、
按住缓存等价、表面润湿（绑 UV/左右错相/亚像素先淡）；
按需加载首屏账登记宿主工程。②@de1lymoon Opus 5.6 Motion
Factory 长文（x_post_fetch 全文）：发布定价跑分耗时全作者自述
不作定数，补 detail/motion-factory 单测 7 项：代码/生成/动捕
分工路由、三视图门、入场先报不动、清理序+脸手密度预算+
剪影停线、评审环渲染不变不许涨分、跳步声明、档位选最便宜
达标。未实渲、未亲验手感、未接 Blender/Tripo，PARTIAL。
只改本地未 push。

## 84. One Square Metre 吸收 2026-12-23（PARTIAL）

本体文本只抓到标题+Wash Day，玩法据 VibeGamer 介绍页核
（2026-12-22 发布，未实机、许可未证实）：三件研究共用悬浮
一平方米草皮，扫风/拽布、慢描融霜按住开花霜回冻、画圈
风涡升种子侧 flick 散。草布天气粒子音频已有不重做，补
detail/tactile-patch 单测 6 项：扫风衰减+涟漪延迟、拽布
钉边应变、融霜停留量+指数回冻+开花双门、种子涡升力比
+flick 双门、面积锁死画质预算、风声增益跟手。未实渲，
PARTIAL。只改本地未 push。

## 85. koukaniFX 吸收 2026-12-24（PARTIAL）

852wa/koukaniFX（Apache-2.0，17743d6）只读文本未运行未复制：
20 型作画风特效+6 転換题材不逐种搬，粒子/冲击帧/stylize/
film-timing 已有不重做。补 detail/cel-fx 单测 9 项：コマ打ち
ツメ 1→2→3/絵去重 hold 账/洋葱皮相邻絵/时间 warp 六式/
冲击帧反解 warp 锚定/运动出方×軌道×結末代数（候选分母只
报出方×軌道、vary 禁连发回転逆再生）/転換覆盖场有界位移
全覆保证+gap 拓宽必含全覆絵/セル重ね loop 出入缩放+角色
配色煙后置/配色槽别名/2 色墨级/配方 sanitize。未实渲未
试玩，PARTIAL。只改本地未 push。

## 86. world-taste + Neon River 两仓吸收 2026-12-24（PARTIAL）

①StarKnightt/world-taste（MIT，1b2dd55）只读文本：品味技能
与本包流程同构（declare/参考/检查/批评），作者世界数与画廊
质量自述不作定数，参考图不入包。补 detail/world-taste 单测
9 项：三旋钮预算映射、单方向昼夜分相、逐机位参考配额+
数字观察+不进产物、固定五机位检查 must-fix/look-at 分账
（软件渲染帧率不判）、slop 六类审计、每系统两轮换方法、
滑步/骑手/idle/坡贴运动账、交付证明四件。②iamtechartist/
threejs-neon-river（MIT，4470239）只读文本，Tripo/Blender
资产不吸收。补 detail/neon-river 单测 9 项：直布局环弯折
wrap+接缝整数周期、解析雾视线积分+发光穿雾、涌光前锋、
滑动波片整格+小数余量与发光片双账、镜面竖条不对称、
鼻路径弧长跟随+跃弧弹道、翼波相位滞后、可见性摆放避
UI/光池、淡出中点换机位、自适应分辨率地板、垂滴环铃
单事件。未实渲未试玩，PARTIAL。只改本地未 push。

## 87. SculptForge 吸收 2026-12-24（PARTIAL）

islandmed/SculptForge（GPL-3.0-or-later，d119f71）只读文本
未运行未复制，GPL 代码/资产不吸收，性能数字作者自测不作
定数。SDF/QEM/体素/splat 已有不重做，补 detail/sculpt-forge
单测 11 项：笔刷即配方（宽松钳制报告/严格拒绝）+dab 弧长
间距+衰减平台、mask/hidden 统一影响钩子+cavity 符号+对称
去重、属性惰性缺席=默认+拓扑逐属性命运账（voxel 声称
UV/组 exact 判不可能）+quad partner 互指共享边同组审计、
雕刻层 blendshape 合成与拍平保外观+LOD 链 blendshape 存
活、重拓扑选型（voxel 水密/quad 流向/decimate 保属性）+
分辨率由最小特征反推、预测笔画判 preview lag/pop 不只
surface lag+松手不堵、生成器入场裁图方图上限/焊缝/morph
转层/密钥不进命令行。未实渲未试玩，PARTIAL。只改本地
未 push。

## 88. pixel-art-surface-effects-lab 吸收 2026-12-24（PARTIAL）

kumi0708/pixel-art-surface-effects-lab（MIT，826c1a1，fork 自
rhinoc/xprite-phase MIT）只读文本未运行未复制，性能数字作者
自测不作定数。像素 mip/2D 光照/天气已有不重做，补
detail/pixel-phase 单测 12 项：内在几何反推（4 连通聚类+
精确 EDT O(W·H)+高度只由距离决定与明暗无关+法线/曲率/
腔/檐/描边是边界）、亲和到达场 G 带符号权重（雪腔负苔腔
正翻号前锋反向）+stage 四带/rank 1–254 双量化+进度只揭
开单调、跨层风遮蔽逆风射线+斜俯视足迹投影 y=Y−Z、描边
抬升/悬垂丝种子哈希/防直切有界扰动、调色板逐源色替换
守恒审计抓混色泄漏、PhaseMap 四通道打包往返、反事实审计
（明暗不变/风向翻转/无风角度无关）。未实渲，PARTIAL。只改
本地未 push。

## 89. OpenAI Animating Worlds 吸收 2026-12-24（PARTIAL）

openai.com/index/animating-worlds 官方文章只读，影片未加载
画面未亲验，模拟规模数字（900万网格/0.14mm/1200万光路）
官方自述不作定数。世界模型/时钟已有不重做，补
detail/animating-worlds 单测 10 项：元素独立编辑 keep 哈希
保全、导演力物理定姿 catch 涌现、双时网格 morph 法线重
归一、光学相机 boom/head/zoom+breathing+aperture比+focus
倒数、对数尺度桥拉镜、介质双面折射+TIR、纤维刚度/阻力
挠度、脱离状态翻滚、光照/天气/相机/外观逐轴局部性、
film→game 世界复用完整性。未实渲，PARTIAL。只改本地未 push。

## 90. VRRT-Mesh-Gaussian-Renderer 吸收 2026-12-24（PARTIAL）

uns1k1s/VRRT-Mesh-Gaussian-Renderer（MIT，只读 README 与
pass 结构未运行未复制，仓内 NVIDIA 源码不吸收）DX12
可变速率光追+可重光照高斯。FPS/加速比作者自述且着色
与对照不同，不作定数。3DGS 本体/BVH/量测已有不重做，
补 detail/vrrt 单测 10 项：恒定预算 0–16 spp 整数分配
总和精确+封顶再分配、tile 时间梯度预检+去遮挡显式、
历史累积计数封顶与重置、方向分桶调度、高斯+三角代理
配对审计（同变换/覆盖/材质齐）、排序复用条件、辐射
缓存资格、0spp 无历史判洞、性能对照非纯采样增益标记。
未实渲无真机，PARTIAL。只改本地未 push。

## 91. PrismForge 介绍文吸收 2026-12-24（PARTIAL）

CGbox 2026-12-24 介绍文只读，Blender 插件 PrismForge
（玻璃/饮品材质+几何节点焦散，EEVEE/Cycles）；107 材质/
21 饮品/24 形状/4 影棚为厂商自述，未购买未试用，无代码
资产吸收。玻璃透射/焦散本体已有不重做，补
detail/prism-forge 单测 10 项：旋转剖面体积↔液面高二分
反解+超容报账、倾斜液面溢出角、Beer-Lambert sigma+参考
厚度预设可比性审计、焦散集束 gain 预算+假真模式声明、
曲面标签包角/畸变预扭曲判据、依赖烘焙可移植审计。
未实渲，PARTIAL。只改本地未 push。

## 92. AnyHair 吸收 2026-12-24（PARTIAL）

baitouwuya/any-hair（Apache-2.0，只读 README 与 v1.4.0 release
notes 未运行未复制，站本体 WebGPU 空壳）多边形发块转真发丝
groom。27 样本/580–605 引导线/64k 绑定/5µm 导出为作者自述，
不作定数。毛发 BSDF/曲线本体已有不重做，补 detail/any-hair
单测 12 项：引导子发最大余数精确分配、头皮生根有符号距离
预清除、发束剖面根紧中展梢尖、束发喉口 smoothstep 收拢、
Hair Cards 三角/图集密度/头顶覆盖预算、XPBD 烘焙属性审计
（钉根前缀/弧长释放/曲率保持）、导出偏差最大值审计、发旋
流向与埋头根审计。未实渲，PARTIAL。只改本地未 push。

## 93. OP Nova 吸收 2026-12-24（PARTIAL）

ZSeven-W/op-nova（MIT，只读 README/docs/示例 JSON 未运行未
复制）AI 原生游戏引擎。通关回合/剩余生命为作者自述示例，
不作定数。生产治理/分工路由/交付账已有不重做，补
detail/op-nova 单测 13 项：确定性战斗步进（击杀取消反击/
半血 rage/能量封顶）+状态图 BFS 可解性与最短通关序列、
草稿/应用双态门+基线哈希乐观并发+未应用打包素材浏览器、
按类调度优先序≤8+自动补位+失败三级（试下一个/停/跳过）、
队列预览不生成+并行波次+战斗后合+永不自动应用、导出引用
闭包去重+预算预留、导入 caps+损失声明、性能对比固定轨迹
三段分账。未实渲未真机打包，PARTIAL。只改本地未 push。
