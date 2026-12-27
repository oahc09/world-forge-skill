# 效果证据台账（随包自洽版，截至 2026-12-27 §177）

本文件登记「这套流程到底测出过什么」，使拿到包的人不依赖包外
知识库也能核对。数字转录自包内既有记录（theory-and-evidence 定数台账、first-draft-detail held-out 原文、first-draft-protocol §7 及 §7 起逐轮记录），不新测、不补造；证据图、案例原件、逐题 scores 在包外，不随包分发（包内 0 图），故自洽性 = 每条数字可指认来源与口径，而非随包附图复核。评分除注明外为独立评审五维（hook/构图/光色/材质/运动）1–5 分均值；作者自评通胀 0.2–0.7 不作定数；同模型自盲只是弱证据。真实 GPU 帧时间全程 UNVERIFIED（SwiftShader）。


§1–§6 是定数链与口径警告，引用任何数字前先读 §5。§7 起每节一行结论、状态与被推翻标注，§7–§110 完整原文在文末 Detail Files 明细文件里，§111 起为一行索引、细节见各 spec 与 detail-polish，章节号不变。各轮当时的「未打包/未 push」与测试/文件计数是历史状态，当前态以 README 与 git 为准。

当前结论（2026-12-27，含 12-25 定数链）：新10例经多轮打磨后七例明禁外部资产案例自估约原作七成七到八成三（同模型自评、软件渲染、真 GPU 未验，§167–§177），九成与惊艳仍未证实；此前结论为：九成未达（统一 12 题差 0.25、rerun11
差 0.09 未证实，§3/§4）；一稿胜者线未稳定过 3.5（§2）；材质维始终最大差距。Standard 10 例 skill 约 4.0 对 bare 约 1.66、材质约 3.65，但同模型自盲、不打 Astra 百分比（§50）；PBR 44 类白炉全 ≤0.958、自盲胜 bypass 12/14 类、精致度 3.0–3.5（§53）；冲击/细节轮地板维仍多在 2.7–2.9、未过 3.5 门（§56–§59）；图谱打磨自盲胜出均为弱证据（§67/§96/§106）；Loop30 统计接近分 33.78→49.89/100、Loop10 存盘重测 49.15→49.59，不是视觉质量分，边缘密度已饱和（§108/§110）。效果层 PARTIAL 不摘。下一杠杆：IBL/反射剂量（§50）、模型精细度与光照中间调（§40/§50）、语义资产形体与摆放（§110）。待办：Windows 真机复测（§48）、pattern-texture 标定 bug（§102）、Nocturne 实测（§81）、Blender adapter 与 esp32 裁决（§63/§79/§95）。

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

新定数按 theory-and-evidence 规则追加：分母只增不减、注明题集/评审方式/是否一稿/来源；旧结论被推翻明说修正，不静默改数字。完整记录写进 `evidence/` 明细文件，本文件索引只加一行（节号+日期+结论/状态/被推翻标注）；章节号顺延（下一节 §178），不复用、不改旧号，撞号加字母后缀（§43a/§43b，drift-check 查重号）。Detail Files 永远在文末，新节加在它前面。

## 逐轮索引（§7–§177，2026-12-17 起；文末 Detail Files 后为 §135 等补记节）

### §7–§18（明细 evidence/evidence-ledger-2026-12-17-18.md）

- **§7** 12-17 重新评价：消融 A2.62/B流程3.00/C资产3.08/D完整3.56（流程+0.38/资产+0.46/交互+0.10，B/C 差不可分辨）；覆盖外五题均 3.08；性能分档与动态接缝比 1.419 vs 负对照 4.250。AB5 见 §4。
- **§8** 12-17 流程改造（无效果宣称）：视觉设计段、主体优先预算+独立达标门、卓越/质量双量表、参考库。8.1 水母：设计抬卓越不抬质量；8.2 参考目标错位（真实摄影≠宣传图）降分，不证明参考无用；8.3 主体结构研究 ABYSS 质量+0.40/卓越+0.60；8.4 材质双评审透射该删、明暗分离该留（其实渲 UNVERIFIED 已被 8.6 推翻）；8.5 VRE 玻璃琴 2.70→3.55/2.50→3.55（N=1）；8.6 diagnostic-views 十模式实渲闭环、restore 像素级一致；8.7 机械花园增益弱于玻璃琴；8.8 hash/光照/building 小项修复；8.9 跨栋合并古镇 low draw 217→36，PARTIAL 为主。
- **§9** 12-18 深实现 PARTIAL：盲评升级摘未盲评成分四项（proctree 树、scene-merge、cloth、factory），不摘五项（weather 命名 5/8<6/8、poseidon 增量低于可读阈值、geolo 新输旧、dune 天空硬缝、exact-loop 无对照）；单评审自评降级，复评须真独立评审。geolo/dune 判定后被 §10/§18 推翻。
- **§10** 12-18 优化轮不摘 PARTIAL：「建议升级」待真独立评审；geolo 保留不淘汰（新 3.00 vs 旧 3.07，推翻 §9）、dune 硬缝子项修复、weather/poseidon 保留，两遍分歧均 0.44；iterate 胜轮入包、输/平挑战者为反例登记（勿再试同方向，清单在明细）；held-out 三题质量均 3.23、卓越均 2.97（自评通胀）。
- **§11** 12-18 morphology PARTIAL：组织层剂量画面可指认，不证明效果增益；升级条件 ≥2 新题 held-out 承载主体+独立盲评对照 uniformBaseline。
- §12–§16 为其他 agent 实验记录，本地同步未重跑原场景：自主修正须看等预算对照，搜索换序与样本内重评不能当泛化；Canopy 四题只计整套方案收益；天空可见 0.11% 与参考 13.31% 只用于对应机位诊断；验收见 spec/validation-protocol.md §11.1。
- **§12** 12-18 Autonomous8：A2.76/B2.93（胜 A 5/8）/C3.07/D等预算2.95，顺序效应污染，增益打折不作定数；四项机制改进效果待 held-out 验证。
- **§13** 12-18 Search8：H 结构重设计最佳（质量 3.31/卓越 3.22，逐题最佳 6/8），质量 ≥3.50、卓越 ≥3.30、相对 I 增益 ≥+0.30 均未达；泛化须 held-out 双 fresh judge 复验。
- **§14** 12-18 Canopy：默认仰角藏病灶（平视空场、逆光无透射亮边）；主帧 139 draw/139,782 tri、全 pass draw 上界 ≈254、LOD 对象 0；representation 六字段入规格；效果未做同题对照 UNVERIFIED。
- **§15** 12-18 Representation4：A冻结2.96/B真实结构3.85/C多尺度3.91/D参考驱动3.54/E混合资产3.84——优先真实结构与多尺度，参考纠先验不保分，资产补表面不补结构；Canopy6 F=D+E 4.25/卓越 4.05。
- **§16** 12-18 Ground6 PARTIAL：雨林溪谷 3.50→3.80（+0.30 压线不宣称稳过），跨题 +0.48、Regression −0.30，「严重回退 0」未达。**+0.48 当时用场景层等价实现，生成件本体复测未复现（§25），不得引为本体泛化证据。**
- **§17** 12-18 swash PARTIAL：盲评 detail/foam 胜 bypass、sea field 输 bypass（视觉收益未成立）；音频听感 UNVERIFIED。
- **§18** 12-18 tsubunova 粒子 PARTIAL：覆盖母集団 63 项（implemented+verified 30/adapted 9/spec-only 12/rejected 9/unverified 3）；Geolo 扩 seed 盲评新 3.20>旧 2.80、8/8 胜，盲性不完全，PARTIAL 不摘，§9 淘汰候选撤销。

### §19–§40（明细 evidence/evidence-ledger-2026-12-19-20.md）

- **§19** 12-18 Unity VFX PARTIAL：覆盖 70 项（7/17/41/3/2），保 scrub 纯函数不吸收 GPU 状态模拟；四道练习地板维均未达 3.5，瓶颈是主体形态与环境受光先验非机制缺件（后 §21 过 3.5、§24/§34–§36 冲 4.0 未达）。
- **§20** 12-19 human oversight 吸收：官方自述（披露率 <50%、理解答对 51%）驱动 validation §12 决策分级；效果当时未测，抽查 §22、修订 §23。
- **§21** 12-19 粒子形态 round2：双盲四道地板维均 3.5/3.5 过门、同批全胜旧锚；地板恰 3.5 非 4，不宣称宣传图级。
- **§22** 12-19 披露抽查 PARTIAL：26 项 D2+ 四要素全披露 0/26、至少提及 19/26、真静默 0；最重未浮出为 Ground6 泛化测的不是入包件。
- **§23** 12-19 披露规则（用户拍板）：D3+ 四要素、D2 两要素（不可逆或备选代价显著升 D3+）、汇报附决策清单 ≤8 行；D3+ 目标 100% 与未披露降 PARTIAL 不变。
- **§24** 12-19 VFX round3 冲 4 未达 stop：地板维爆炸 3.5/3.0、门 3.5/3.5、闪电 3.0/3.0、治愈 3.0/3.0；瓶颈舞台/形体先验>机制。
- **§25** 12-19 Ground6 本体复测 PARTIAL：跨题 1 胜 3 负均 ΔQ −0.09，未复现 §16 的 +0.48；表达面修复后废墟/极地各 +0.10 自盲压线，银杏/峡谷未复测不宣称泛化；接触贴片合并 draw 241→176。
- **§26** 12-19 披露正式抽查 PARTIAL：分母 D3 10/D2 14，浮出 10/24、D3 目标 100% 未达、时点缺口未修；与 §22 口径不同不可直接比改善。
- **§27** 12-19 PARTIAL 单变量迭代：swash whitecap gain80、weather frontDark 0.85 入包（与 rain 命名仍未完全分离）；poseidon ageTone 全平停迭代，归因机制覆盖太稀，勿再调此向。
- **§28** 12-19 Astra Worlds PARTIAL：挑战站案例清单未确认（SPA 抓取限制，不下不存在结论）；六世界提炼真实数据锚定+地标可识别性门+时间盒+相机飞行契约；宣传片 CGI 与作者自述耗时不作定数。
- **§29** 12-19 Astra 画廊 96 投稿 PARTIAL：96 元数据/95 封面/58 可玩世界静态分析（未运行外部代码、无许可证只提炼抽象机制）；入包件全部未实渲，票数不作质量依据。
- **§30** 12-19 Camellia PARTIAL：held-out 木槿 skill 胜 bare；事故闭合（12-20）：单图与对照 grid 必须同源同一步生成并机械断言相等。
- **§31** 12-19 Vitrine PARTIAL：真增量五核入包；接触账本/声音传播/Blender adapter 登记未落件；未独立评审。
- **§32** 12-19 证据层+地板门 PARTIAL：数值核交叉验证成立（audio 谱比 1.000 听感仍 UNVERIFIED）；subject-separation-gate 校准 n=16、held-out declared n=19 双零误判（旧写「校准 n=19」已纠正）；十件无一摘 PARTIAL。
- **§33** 12-20 生产期资源治理 PARTIAL：held-out 模拟全并发峰值 128GB→分波 46GB、去重省 75.7%；源帖数字作者自述单例不作定数，真机生产链路 UNVERIFIED。
- **§34** 12-20 VFX round4 未达 stop：爆炸 3.0/3.0、门 3.5/3.5、闪 3.5/3.5、治 3.0/3.0，4.0 差 0.5–1.0。
- **§35** 12-20 VFX round5 未达 stop：纯换表示法证伪（新图全输或平锚）；实体表示法不自动提升精致度，旧成立件不可替换只能增补。
- **§36** 12-20 VFX round6 未达 stop：三角约 4x+1024 四图地板维仅 +0.5；克制（降噪降亮）不等于精致且压暗柱面；4.0 差归因审美先验。
- **§37** 12-20 72h 10 例 PARTIAL：skill 10/10 胜 bare 但仅 2 例逐字 prompt、8 例题材重构，**该批已按 validation §14.0 作废口径、引用须带标记**，只测流程完整性非画面上限；六条改进落机械门，净增益未验证。
- **§38** 12-20 近 5 天双齐 10 例 PARTIAL：A 级 7+B 级 3 分段报，skill 3.01 vs bare 1.54、材质 2.18；5 例保真偏差只证明规格化构成胜朴素构成；prompt-fidelity-gate 后 3 例复测双盲 6/6 胜旧帧、新 4.15 vs 旧 3.00。
- **§39** 12-21 10 轮打磨 PARTIAL：r10 vs r0 盲评 6/6 胜（3.83 vs 3.27）但 r5 在两题胜 r10——前 5 轮真增益、后 5 轮过头，无中途盲评看不出拐点；剩余差距估计先验 35–45%、强制力 15–20%、组装/搜索各 10–15%（估计非实测）。
- **§40** 12-21 光照四维 PARTIAL：中间调饥饿/无 IBL 洗亮/洗白逐题量化；程序化 IBL+曝光下调等双盲 L 4.08 vs base 3.58、5/6 胜，05 中间调像素仍 FAIL。

### §41–§54（明细 evidence/evidence-ledger-2026-12-21-22.md；§53 明细在包外）

- **§41** 12-21 今日案例 10 例 PARTIAL：当日严格双齐仅 1 例完全核实+1 例条件通过，不硬凑。**警告：该批 skill 臂后查明未触发技能（手写 2D 单帧、零组装零门禁，§49），20/20 胜、2.91 vs 1.69、材质 1.8 不得引为技能效果证据**；全流程复测见 §50。
- **§42** 12-21 比例/水体/色彩 PARTIAL：三纯核入包；Standard 一题盲评 skill 3.2>bare 2.4、3.7>bypass 2.8，尺度锚增益未证实（bypass 反更准）。
- **§43a** 12-21 GameDev-AI 材质 PARTIAL：46 skills 只吸收材质 5+薄膜；实验室双盲 skill 3.4/3.3 vs bypass 2.5/2.8、材质 4.0 vs 2.0/2.5，单题自盲。
- **§43b** 12-21 四链接方法论 PARTIAL：共同方法论单一事实源多投影（无许可三源只学思想）；真独立评审/真 GPU/听感 UNVERIFIED。
- **§44** 12-21 粒子 expand1 PARTIAL：vfx-recipes 4→12 道；画面判定以 §47 为准（0/8 过 3.5）。
- **§45** 12-21 分镜头对照 PARTIAL：真缺口镜头级契约与小尺度介质核；当时 FLIP/SPH 为 PIC-lite 近似（真纯核 §70 补齐）、真光追与逐物体运动模糊纯核仍缺，登记不冒充。
- **§46** 12-21 六技能框架 PARTIAL：只补 pipeline-contracts 四契约核；bypass 当优化双门 FAIL。
- **§46b** 12-21 高度场水体 PARTIAL：修一轮后盲评 2/2 胜 bypass（3.0/3.4 vs 2.7/2.9），地板维仍低于 bypass 如实保留。
- **§47** 12-21 粒子 expand2 PARTIAL：双盲两轮地板 2.5–3.0、0/8 过 3.5，参数轮回退已回滚；不以机制沉淀冒充画面达标。
- **§48** 12-21 Windows CLI PARTIAL：三声明门路径拼接永不相等致 CLI 静默 exit 0（坏 JSON 也不报错），已改路径比较；verify 无可解析 verdict 一律 BLOCKED。**Windows 真机未亲验，待复测三门坏 JSON 非零退出。**
- **§49** 12-21 trigger 预检 PARTIAL：开跑前逐项判档位/claim/管线/表示/必备段/组装/装载/门禁；软件 2D 单帧或零组装只能标 skill-heuristics-lite 且 claim=process-only；specLoad 预算 Lite 196,608B/Standard 262,144B/Pro 393,216B 字节实测对账；门只查声明一致，不证明 spec 真读入或读懂。
- **§50** 12-21 Standard 10 例全流程复测 PARTIAL：trigger PASS、组装率 0.308–0.500、门全跑；双盲（同模型自盲）20/20 胜、五维约 4.0 vs 约 1.66、材质约 3.65；bypass 对照 8 胜/4 负/2 平，IBL/反射剂量为下一杠杆；#1016 frame FAIL 保留不调阈值；不打 Astra 百分比。
- **§51** 12-22 00GameDevs PARTIAL：100 道特效只学机制分类与生命周期，逐件复制拒绝；玩法向四族入包，未独立盲评、机制演示级不冒充宣传图级。
- **§52** 12-22 候选五族 PARTIAL：冲击帧/互动贴地雾/黑洞/法阵喷发/齐射调度入包共九族（黑洞 RT 屏幕扭曲当时未接，后 §54 闭合）；未独立盲评、机制演示级。
- **§53** 12-22 PBR 全覆盖 PARTIAL：目录 44 类、Filament BRDF 纯核；44 类白炉首测掠射超能 1.23–1.46，能量补偿（声明非直射原式）后全 ≤0.958，负对照可复现；SSS 为 wrap 近似；实验室自盲全覆盖胜 bypass 12/14 类，车漆/丝绸输后调参未复盲；精致度 3.0–3.5。明细 validation/pbr-full-20261222/report.md（包外）。
- **§54** 12-22 黑洞透镜+冲击帧 post PARTIAL：§52 两项闭合，默认关旧链不变、量 0 恒等（逐字节相同）；未独立盲评，真 GPU UNVERIFIED。

### §55–§84（明细 evidence/evidence-ledger-2026-12-22-23.md）

- **§55** 12-22 vfx-gameplay/post 深挖 PARTIAL：修真 bug（spin 当速率乘绝对 t 使黑洞坍缩期角速度 13–17 倍、雾 shader 死代码、光束宽度轴错位、多处跳变、极端参数 NaN 类全钳制、未知 shape/mode 抛错）；bypass 像素差 fog 4.42%/lens 23.13%/impact 99.98%；verify smoke 超时当时未确认（根因 §68）。
- **§56** 12-22 impact1 PARTIAL：新版 0/21 双过 3.5，对锚 14 胜 3 平 4 负、地板均 2.74 vs 2.24；分离门 1 PASS/16 WARN/4 FAIL 未调阈值；未过门不冒充成品级。
- **§57** 12-22 impact2 PARTIAL：地面剂量、噪声剂量两轮双盲证伪回滚（呈现剂量盲评不可见）；弱主体凝聚核心 10 胜 11 平 0 负、地板 +0.27，成立保留；残余核心白球过曝+碎片同质化。
- **§58** 12-22 detail-polish PARTIAL：10 例单变量，审计下限 6 例全达、4 例主判据达子判据未达；自盲新 18/旧 2/平 0（个别理由 confabulation 打折）；992 旧帧相位不可复现，用同 t bypass 对照。
- **§59** 12-22 impact3 PARTIAL：语义核心变体、接触层两轮地板各 +0.012，假设在盲评地板尺度证伪——细节同质化裁切可见、修掉后地板不涨，地板约束在主体内部精致度/形态先验；变体保留为细节沉淀，不宣称过门。
- **§60** 12-22 OpenPBR PARTIAL：补 EON/F82/coat 吸收等真缺口，EON 白炉积分 1.000（规范转录式差 pi 因子以实测锁）；fuzz LTC 未吸收、目录参数未标定、实渲与联合白炉未做、GGX 多重散射补偿仍缺；Filament 仍为 BRDF 基准，OpenPBR 作互操作+补瓣层。
- **§61** 12-22 LinearCasting PARTIAL：真缺口在交互施法工程层；刻意不同于源（状态纯函数可 scrub、读数诚实外唇、invalid 非颜色单编码）；指示器件未实渲，GPU 粒子池/decal 池/distortion/prewarm 未落地。
- **§62** 12-22 awesome-opus-5.6 22 例 PARTIAL：分母 22（3D 5/Web 3/动画 7/纯视频 7），归属耗时作者自述无失败分母，许可证多无声明只学抽象机制；理论两轴乐谱即世界模型、身份守恒变换；新核未实渲盲评。
- **§63** 12-22 Opus 5.6 六仓 PARTIAL：毛数 857 仓间大量同作转载不报合并唯一数，归属/耗时作者自述、对照帖无盲评禁止读作模型优劣；理论补验收即玩法、制造过程即叙事、强度梯度只加验证深度；Blender DCC 定位冲突待裁决。
- **§64** 12-22 vfx-forge PARTIAL：题材已有，只补引擎层四组纯核；GPU 流体编排等登记未做，未实渲盲评。
- **§65** 12-22 sunset_evm timing PARTIAL：真缺口 timing 文件契约与导出门；未实渲短片盲评，BT.709 只验声明值未验编码器写出与播放器读回，四角色漂移率未测。
- **§66** 12-22 三链接 PARTIAL：pixel-worlds/poolroom/FireyJS 只补真缺口原创实现；poolroom 目标站只能抓到空壳、引擎画面未证实，不声称复刻；三核未实渲，阈值/参数起始带未标定。
- **§67** 12-22 至 12-23 Opus56 五例/十例 PARTIAL：盲评全选技能版但图底栏 arm 标签泄盲、只作弱证据；差异主因机位类型错位（远景沙盘 vs 贴身视角，R32）、媒介错位与密度账（R33/R34）；五例打磨后赢 3 输 2，十例打磨后16胜/打磨前4胜（标签已清、翻转一致），沙鲸输如实记；保真门 FAIL 与材质 PARTIAL 未凑绿。
- **§68** 12-23 R35+verify smoke PARTIAL：输/平三例补丰富度后盲评 6/6 选打磨后（左右互换同选）；资产层差距调参数补不了；smoke 超时根因非卡死（全程 128s 超调用方 110s 上限），syntax-smoke 批量 parse 17.2s→0.23s 后 smoke PASS 47/47、SKIPPED 7 同分母；下一杠杆 negativeControls spawn 批量化未做。
- **§69** 12-23 RayEngine PARTIAL：12 项机制已有 5/补 5/登记未做 2；源帧数与驱动宣称作者自述不作定数；未实渲，真光追/降噪/真值收敛 UNVERIFIED。
- **§70** 12-23 fluid PARTIAL：SPH/FLIP/APIC 纯核补齐 §45 登记缺口，源缺陷修正后吸收（逐对守动量等）；GPU 编排/PCG/真表面张力登记未做，未实渲、参数未标定。
- **§71** 12-23 彩绘玻璃 PARTIAL：补 6 组机制，光束/地面色块/投彩同源同一染色账；动物资产不吸收；未实渲、参数未标定。
- **§72** 12-23 GameDev-AI 全站 PARTIAL：以数据包条目表为准（精选 40），补 6 组；未实渲，白平衡近似、网格 LOS 非多边形可见性。
- **§73** 12-23 《ひとつぶ》宝石研磨 PARTIAL：玩法以公开介绍文为准、原站手感未亲验；补 gem-polish 纯核，未实渲、参数起始带未标定。
- **§74** 12-23 Blue Velocity PARTIAL：玩法以公开介绍文为准，模型归属未核实、prompt 未公开；补 watercraft 纯核，未实渲、原站手感未亲验。
- **§75** 12-23 3DGS PARTIAL：当时资产未取得、内容/格式/许可证全未证实（后 §76 更新）；补提取协议与解析投影纯核；SPZ/SOG/KSPLAT 解码等登记未做。
- **§76** 12-23 Pipeline 冲浪+splat PARTIAL：浏览器实测证实资产为 .spz 且 look 切换换资产本身；文件未下载，逐 look 字节/高斯数/许可证仍未证实；SPZ 解码与真 GPU UNVERIFIED。
- **§77** Opus56 榜单 PARTIAL：作者自述数字不作定数，补 era-genre 纯核。
- **§78** Opus56 榜单深挖 PARTIAL：只学与技能有关九项，定价/跑分/耗时作者自述不作定数，未实渲。
- **§79** sand3d PARTIAL：与沙模拟无关，是 LLM 程序化建模库架 bpy（GPL 依赖不引入，Blender adapter 仍待裁决）；token 倍数厂商自测不作定数，未实渲。
- **§80** Charge 素材库 PARTIAL：资产不下载不进包，只学接入账，许可逐件判定未知 block；未真下载核逐件许可与单位。
- **§80b** aquarium_tank PARTIAL：物种坐标转录不搬，原作缺陷（假刚性头/alpha 阴影分界不一致/绝对时间不可 seek）不吸收；未实渲。
- **§81** 12-23 五链接 PARTIAL：tiny-wild/MengTo 增量/fragile-excavation/tsubunova 增量入核；**Nocturne 原页空壳、玩法画面全部未证实，不吸收不立项，待 live browser 实测**；未实渲。
- **§82** 12-23 六链接 PARTIAL：terrarium/宝石研磨職人/kitesurf/主题包/GameDev-AI 增量入核，studioziver 无新材料维持现状；未实渲。
- **§83** 12-23 丝与影+Motion Factory PARTIAL：fabric-contact 与 motion-factory 入核；未实渲、未亲验手感、未接 Blender/Tripo。
- **§84** 12-23 One Square Metre PARTIAL：玩法据介绍页核、未实机、许可未证实；tactile-patch 入核，未实渲。

### §85–§115（§85–§111 明细 evidence/evidence-ledger-2026-12-24-25.md）

- **§85** 12-24 koukaniFX PARTIAL：20 型作画风特效不逐种搬，cel-fx 入核；未实渲未试玩。
- **§86** 12-24 world-taste+Neon River PARTIAL：品味技能与本包流程同构，参考图不入包、作者自述不作定数；两核入包，未实渲未试玩。
- **§87** 12-24 SculptForge PARTIAL：GPL-3.0 代码/资产不吸收，性能数字作者自测不作定数；sculpt-forge 入核，未实渲未试玩。
- **§88** 12-24 pixel-art-surface-effects-lab PARTIAL：pixel-phase 入核（内在几何反推/亲和到达场等）；未实渲。
- **§89** 12-24 Animating Worlds PARTIAL：官方文章只读、影片画面未亲验，模拟规模数字官方自述不作定数；animating-worlds 入核，未实渲。
- **§90** 12-24 VRRT PARTIAL：FPS/加速比作者自述且着色与对照不同，不作定数，仓内 NVIDIA 源码不吸收；vrrt 入核，未实渲无真机。
- **§91** 12-24 PrismForge PARTIAL：厂商介绍文，材质/饮品/形状数为厂商自述，未购买未试用、无代码资产吸收；prism-forge 入核，未实渲。
- **§92** 12-24 AnyHair PARTIAL：样本/引导线/导出数为作者自述不作定数，站本体 WebGPU 空壳；any-hair 入核，未实渲。
- **§93** 12-24 OP Nova PARTIAL：通关回合/剩余生命作者自述示例不作定数；op-nova 入核，未实渲未真机打包。
- **§94** 12-24 Astra 6.3 图谱 439 例 PARTIAL：全站 1312 条、6.3 共 439 例，prompt not-found 345（78.6%）、repo+prompt 双齐仅 41；归因多作者自述未独立复现；弱证据项（BIM/打印/联机等）只登记，未实渲。
- **§95** 12-24 Opus 5.6 图谱 72 例 PARTIAL：已覆盖 27/部分 35/真新 10，prompt 未找到 53，证据全作者自述；esp32 制造配合登记不做只留范围门；部分例其余 28 例登记未落地，未实渲未独立评审。
- **§96** 12-24 atlas5 打磨 PARTIAL：差距同族为表面细节密度与光色剂量；盲评去标签翻转自评 5/5 选打磨后（自盲弱证据）；winter/ton618 亮度均值接近原作、frame WARN→PASS；剩余资产层差距登记不冒充。
- **§97** 12-24 Tinyplanet PARTIAL：仓库无许可证只学思想原创实现，数字作者自述不作定数；Worker/PWA/真大气/glTF 写出登记宿主工程，未实渲。
- **§98** 12-24 Flexora/Battleworld/湖畔烟花 PARTIAL：烟花站本体空壳、玩法未亲验许可未证实，按题材通则原创不称复刻；NeDO 求解/真 API/真渲染登记宿主工程，未实渲。
- **§99** 12-24 FoodsJS PARTIAL：菜数/桌数/帧时作者自述且口径不一不作定数；外观模型非食品安全声明保留；未实渲。
- **§100** 12-24 slashfx PARTIAL：覆盖矩阵 72 项已有 25/真缺口 43/不适用 3/拒绝 1；七元素实渲亲眼、sweep 细线已修；液膜撕裂等真缺口登记，未独立盲评机制演示级。
- **§101** 12-24 CA.unity PARTIAL：报道文本只读、视频未亲验，ms 数讲者自述不作定数；ca-unity 入核，未实渲。
- **§102** 12-24 review 补测 PARTIAL：直引覆盖机械重导 220/220、无直引 0，全量 158 测试文件 fail=0；**pattern-texture fbm 归一标定 bug 登记未改实现，待视觉标定**；stub 非实渲。
- **§103** 12-24 LoL VFX 指南 PARTIAL：非官方阅读站，原文/图/演示/色板数值不复制，七段演示未亲验；lol-vfx 入核，未实渲。
- **§104** 12-24 Eteru VFX PARTIAL：419 号预设名未核实，预设数作者自述口径漂移不作定数；eteru-vfx 入核，未实渲。
- **§105** 12-24 ProceduralMeshDemos PARTIAL：星数/版本说明不作定数；procedural-mesh 入核，未实渲。
- **§106** 12-24 图谱十例打磨 PARTIAL：严格双齐 10 例 trigger 全 PASS 真组装，原作最后一列，盲评翻转自评 10/10 选打磨后弱证据；v8/cad 非严格降额外不进分母；无独立评审。
- **§107** 12-24 案例跑批固化 PARTIAL：流程固化为独立技能 worldforge-case-runner（不随本包分发）；未用真实批次复跑全程，提速幅度未量测。
- **§108** 12-24 Loop30 PARTIAL：统计接近分全集 33.78→49.89/100（train 39.19→52.57、held-out 28.37→47.21），前 10 轮占增益 72%；**指标是统计接近非视觉质量**，racing 例统计博弈实证；无独立评审。
- **§109** 12-25 nanolize PARTIAL：token 降幅/检查数/影片成本官方自述不作定数，rally 页画面未亲验；nanolize 入核，未实渲。
- **§110** 12-25 Loop10 密度迭代 PARTIAL：统计接近分 49.15（存盘重测，与 §108 内存 49.89 分账）→49.59，keep 6/10；边缘密度已饱和，剩余差距是语义资产形体摆放，图像空间密度补不了；无独立评审。
- **§111** 12-25 atlas10 加资产 PARTIAL：10 例回生成层真加几何件改形体，trigger 预检 10/10 PASS、亲眼验无破图；语义件比散布密度件更读作接近原作，散布件不占构图份额增益弱；照片级材质/毛发/车漆/真 GPU 未达，无独立评审。
- **§112** 12-25 water-shader-lab PARTIAL：MIT 只读 README、资产不入包，网格/tick 数作者自述不作定数；water-lab 入核，未实渲无真 GPU。
- **§113** 12-25 clothlab-3d PARTIAL：专有软件只读 README、未运行未复制，服装/姿态数作者自述不作定数；cloth-lab 入核，未实渲无真 GPU。

- **§114** 12-25 惊艳计划第2步形体锚点 PARTIAL（并行追加本节，若撞号按字母后缀避让）：六类主体各5比例锚点只记比例数、estimated不抄资产，剪影门纯核（占幅/三级起伏/等距齿/负空间）+语义预算（10语义件散布<=20%）入 detail/silhouette-anchor，单测7项过；held-out剪影盲评未真跑、阈值未标定、未实渲，报告包外 validation/stunning-20261225/step2-silhouette/report.md。
- **§115** 12-25 惊艳计划第3步材质标定 PARTIAL（并行追加本节，最大§查得114故续115，若撞号按字母后缀避让）：六招牌材质雪/车漆/毛发/皮肤/金属/玻璃 hero/support 剂量区间全标 estimated、未对真实照片标定，招牌规则（每例一个极致其余降档）+高光预算纯核（最亮1%质心落主体框且过半在框内）入 detail/material-calibration，单测7项过；标定板为 PIL 示意非实渲，未独立评审、真 GPU UNVERIFIED，报告包外 validation/stunning-20261225/step3-material/report.md。

- **§116** 12-25 惊艳计划执行 PARTIAL：第1步大胆版首轮5/10、相对量修正后9/10自盲弱证据（图像空间非生成层）；第2/3步见§114/§115；第4步见§117；经验R46/R47。

- **§117** 12-25 惊艳计划第4步合流 PARTIAL：新鲜10例严格双齐9/10（灯塔非逐字），trigger10/10 PASS三打法全开，盲评翻转10/10自盲弱证据；均值五维3.75/材质3.45/接近45.4，目标4.2/3.8/60未达，仅GPS一例全过；惊艳未证实，无独立评审真GPU未验，经验R47。

- **§118** 12-25 nano-code2video 深挖 PARTIAL：1159 文件分层只读（docs49全读/checks+common29逐行12527行/drivers等58定向/skill8全文/其余1008机制扫、kit大代码与tests正文未逐行、二进制未读，不冒充逐文件全读），数字作者自述；增量入 detail/nano-code2video（票据验真/评审校准/没看三态/发现闭环/QC计划解释/保护值/等待非失败/省票证明/成本缩放/冷读brief/系统纪律），用户明令以后GitHub项目全部深挖不停表面已记为规则并机械化 deepDiveAudit；未实渲未真跑harness。

- **§119** 12-25 证伪三假设 PARTIAL：A 规格越多越好装载层证伪（20 例每例读 5–8/140 份、装载中位 175755B core 占 61%、89/140 不在路由表、61/140 无互引，画面层盲评未跑）；B 经验写回部分证伪（R 明确外部引用 4/47、R39–R47 包内零引用索引曾停 R38，靠作者记忆+log 点名 11/20 生效）；C 纯核测过=有效证伪（12 纯核变异×3 存活 7/12、sat-lum 看得见却盲输）；经验 R48，明细包外 validation/falsify-20261225/，无独立评审真 GPU。

- **§120** 12-25 惊艳流水线 PARTIAL：blind3 同几何3题用户盲选1A/2B/3A揭晓全资产版3/3胜（>=2/3门槛），固化默认流水线 spec/stunning-pipeline-mechanisms+detail/stunning-pipeline，经验R49；样本3题单评审SwiftShader非真GPU，不证明惊艳达标。
- **§121** 12-25 世界导演协议 PARTIAL：Ada（§89）/Opus 5.6（§62/§63/§77/§78/§95）/film-timing（§65）/惊艳流水线（§120）机制层已全覆盖，本轮只补生成时接线——六意图路由+declare 必填+计划审计入 detail/world-director（单测 12 项），路由表 §8 新增六行纠正 R49「路由行」实查不成立；未实渲未盲评，作者自述不作定数，经验 R50。

- **§122** 12-25 惊艳机器第一批五题 PARTIAL（并行任务已占 §121/R50，本批顺延 §122/R51）：新鲜五题四线全上（参考构图锚+借 CC0 真模型 4/5 题主体+真实 PBR/HDRI+大胆相对量，机甲题借不到明说上限），新打法 vs 稳妥版去标签盲选图待用户选（过关 >=4/5，未选不宣称）；trigger PASS 真组装、灰模五帧、frame 门十帧 PASS、亲眼两轮修正选材/剂量翻车（水面平铺/模块立面散件/真松 949MB 不可用/空书架/爆光）；SwiftShader 非真 GPU，明细包外 validation/stunning-batch1-20261225/，经验 R51。

- **§123** 12-25 惊艳机器第一批揭晓+第二批 PARTIAL：用户盲选1A2B3A4B5A全为新打法版5/5过线（稳妥版弱，只证方向）；第二批五新鲜题对照抬高（同机位构图光、只差形体材质来源），借件四查+辉光/石板剂量亲眼两轮修正，recipe首批沉淀，待用户盲选（>=4/5）；trigger PASS真组装15帧，SwiftShader非真GPU，明细包外 validation/stunning-batch2-20261225/，经验 R52。

- **§124** 12-25 惊艳机器第二批揭晓+验收批 PARTIAL：第二批用户盲选1B2B3B4A5A新打法4/5过线（输覆布车，借件不自动赢）；验收批全新10题同机位构图光只差形体材质来源待盲选（>=8/10），盲选前修题材撞车/占幅对齐/蒙皮clone变换被吞坑，trigger PASS真组装30帧，SwiftShader非真GPU，明细包外 validation/stunning-accept-20261225/，经验 R53。

- **§125** 12-25 惊艳机器验收批揭晓收口 PARTIAL：用户盲选1B2B3A4B5B6A7A8A9B10B机械核对十题全新打法版10/10过线（>=8/10），累计blind3 3/3/第一批5/5/第二批4/5/验收10/10（对照各异不合并）；新打法定版画面类默认，借件五查+占幅对齐前置门；五维材质无独立评审未证实、单评审SwiftShader非真GPU，惊艳绝对达标未证实，明细包外 validation/stunning-accept-20261225/，经验 R54。

- **§126** 12-25 Astra 工作室手册 PARTIAL：@imryven 长文全文读通（1 帖，回复枚举 2/7），16 prompt/代码/价格不复制，模型跑分价格耗时作者自述不作定数；目标验证分镜预览等已有不重复，真缺口六组入 detail/astra-studio（规则审计先删后加安全单列/effort 档位路由/上下文悬崖交接/缓存前缀冻结/看片 QA 第二遍停机/persistent 准入转向/brief 七问，单测 9 项）；未真跑 Astra/persistent/音视频，经验 R55。

- **§127** 12-25 借不到主体+绝对对照 PARTIAL：借不到五题（机甲/狼群/巷猫/章鱼/武士，522件实查主体0件）新打法vs稳妥盲选待用户选，明细validation/unborrowable-20261225/，经验R57；绝对对照atlas10五例原作末列新版五维自评扣0.4均值2.87/5材质2.64/5，目标4.2/3.8未达，构图进步形体材质仍程序上限，明细validation/absolute-20261225/，经验R56。验收批10/10为借得到主体分布，借不到时惊艳不成立，两口径分开报。SwiftShader非真GPU无独立评审。

- **§128** 12-25 LoL VFX 原稿全文复核 PARTIAL：用户给 Drive PDF（未连接，以同名公开镜像 37 页六章全文逐页读），对照 §103 七件补五件入 detail/lol-vfx（明度中心辉光暗底限量/主题色板敌我指示模型跨度/手绘软硬照片禁/视觉计时器消退通道/准确运动残留，单测新增 5 项）；原文色值图不复制，未实渲，经验 R58。

- **§129** 12-25 frost-shatter PARTIAL：原站 JS 空壳只得标题，公开仓 README 核到冰封人物、裂纹从胸口裂开；克隆触发执行风险检查后未操作其内容，源码未逐行深读不冒充深挖，画面参数未亲验。按描述+通则原创封壳生命周期八件入 detail/frost-shatter（单测 8 项），经验 R59，未实渲。


- **§130** 12-25 三站吸收 PARTIAL：fish.domintai（空壳只核 Clearwater Bay/36 species/7 giants）、night-pool（空壳只核标题/Loading）、filament（空壳+公开介绍核捏拖张力破口复原）；画面源码许可未亲验不冒充深挖。原创入 detail/clearwater-fish（图鉴发现账七件）、detail/night-pool（夜泳池光账七件）、detail/filament-lab（张力破口账八件），单测 21 项，经验 R60，未实渲。

- **§131** 12-25 四链接 PARTIAL：Residen3d 860文件分层只读(核心全文/benchmarks结构读/打包与二进制未逐行,数字作者自述)真新GPU常驻等八件+烟花帖JeffFX分型导出两件入 detail/residen3d 单测10项；Bisat只得标题键位、Transient只得标题简介,证据薄只登记不吸收,待浏览器补查。经验R61，未实渲无真GPU。

- **§132** 12-25 三站浏览器实测重吸收 PARTIAL：filament 验证通过进主场景、night-pool 加载成功进场景（存在性亲验，逐项机制/参数仍未实测，规格证据边界据实升级不冒充深挖）；fish 卡加载未进主场景，规格降待验证通则并补卡加载审计入 detail/clearwater-fish（单测新增1项）。经验R62，未实渲。

- **§133** 12-25 一周复查整合落地 PARTIAL：五组复查（GitHub 两组 26 仓/在线 26 链接/文章 12 项/全包审计）判定已吸收为主、真漏在接线与沉淀。本轮只改本地未 push：①全部 *-mechanisms 补 §8 题材路由行（boss_leo 九项/motion-factory/rayengine/lol-vfx/awesome-astra 两图谱/lakeside-fireworks/loop10/loop30 等点名件在内），通则臆补规格路由行加「待验证通则」标记；②过期分母修正 hitotsubu 72→85 种（快照 2026-12-25 原站文本）、FoodsJS 335 菜/54 桌与 Eteru 5016 预设等标快照日期+计数口径+作者自述层级、terrarium 125 立方体构成与 one-square 快捷键补记；③NVIDIA SkillEvaluator 方法沉淀 spec/skill-eval-mechanisms+detail/skill-eval（overlapAudit 对 149 份规格实跑：阈值 0.15 报重复对 15、最高余弦 0.244 为本体/detail 同族对、§8 外孤儿 24 份全为流程/detail 规格、mechanisms 孤儿 0；contextBudgetAudit/liftAccount/evalDatasetAudit/catalogSnapshotAudit+单测），Tier2/Tier3 真跑仍需密钥/Docker 未做；④drift-check 增查台账节号连续与标题/下一节对账、R 范围对账、§8 路由覆盖计数、test-coverage 分母对账；⑤变异存活 4 件补贴门边界单测，常量×3 临时副本复测 4/4 被测出；⑥pattern-texture fbm 缺陷不改实现（等用户说修），直引单测锁定现状（koi 黑占 67–91%/白底近乎消失）+规格 R2 标缺陷与修法。经验 R63。未实渲、未独立盲评、真 GPU UNVERIFIED，浏览器补查清单见包外 week-review report，PARTIAL 不摘。

- **§134** 12-26 VolS-GS PARTIAL：483 文件分层只读（自研核心约 30 文件 2.5k 行全文含 volumetric_sss/transport.cu/train，glm 430 件第三方只结构读未逐行，lpips 只读类结构，teaser 二进制未读；GPL-3.0+Inria 非商用双许可只学原理原创实现，论文数字作者自述不作定数）。真新：高斯支撑作有限体积输运域非局部出光（对本包 wrap 局部核）、绕数占用 64^3 域构建、调和面电导+边界 A、多重网格 PCG+伴随梯度、首散射/单散射/菲涅耳、128 光位 SVD 传输基+残差修正、OLAT 重复帧修正（训练留末条/测试全删）、分阶段开项+介质平滑/高光泄漏损失。入 detail/vols-gs（小网格直 CG 真求解+非局部 check/bypass，单测 11 项），经验 R64。未运行源仓未下数据无真 GPU，未实渲。

- **§136** 12-26 11站加载代码挖掘 PARTIAL（修正§135口径:实时浏览器重试后5完整/2部分/4未进主体,非8组未进）：证据五档入 spec/browser-code-evidence-mechanisms+detail/browser-code-evidence（越档/分母先行/运行态标记/未授权镜像禁用/分母冲突并列,单测5项）。代码层:frost源码仓csdjk/GameDev-AI公开MIT但逐文件深读被执行风险检查阻断未完成;filament闭源、未授权移植镜像明确不用;night-pool自述Three.js+Tone.js;terrarium WebGPU/WGSL 125立方体本浏览器无WebGPU未渲染;hitotsubu种数72/85冲突并列不静默改数;bisat/nocturne/fish未进主体BLOCKED。逐条Network/HAR清单工具不暴露未取得,不冒充逐行深挖。经验R66,未实渲。

- **§137** 12-26 wobble-fx stylized-water PARTIAL：全仓192文件/stylized-water 57文件，自研17文件约3031行全文只读，vendor三方约9万行结构读，扫描资产二进制未读不入包，MIT只学原理。真新：九look=119项设置表稀疏差分生成uniform/面板/滑动、焦散lift/jitter/walls语义重映射、fwidth像素足迹守卫、浮盖broken清盖+split穿盖、九点波+视觉限幅分离+flow/wave双时钟、16tile对齐patch并集上传、冲击三段动量配对、水片应变margin破裂滴继承、深度二阶差描边、滑动打断归用户、镜像陡坡全景回退。入detail/stylized-water单测13项，经验R67，未运行未实渲无真GPU。

- **§138** 12-26 cozywater+两站 PARTIAL/BLOCKED：cozywater 254文件分层只读(src53文件9657行全文/test结构关键/examples结构/docs指南全文/api派生与media未读,MIT只学原理,性能作者自述)真新解析碎浪列/携带泡沫图/蕾丝秩场/calm派生猫爪/涟漪色散重组/风区强制/CPU-GPU量化孪生parity/多水体所有权/岸线一图三用/尾流预算轨迹/偶极patch/接触两路灯瓣入detail/cozywater单测11项;strata-waterfall只得标题+作者二手、quartz只得作者一句话+llms404,两站代码BLOCKED只登记不吸收不臆补,待父级实时浏览器抓chunk。经验R68，未实渲无真GPU。

- **§139** 12-26 lagoon BLOCKED登记：webgpu.toys/lagoon（Luis Bizarro，2026-12-25新作）文本只得一句介绍（六座阳光水花园/石灰岩与摇叶框景/手过处涟漪扰倒影），llms.txt实测404、无公开源码仓，加载代码未拿到不臆补机制。水面涟漪/倒影/框景本包已有覆盖（stylized-water/cozywater/night-pool），候选真新在六园组合与手势涟漪耦合，待父级实时浏览器抓bundle+运行态再判。经验R69，未实渲。

- **§141** 12-26 Matsynth PARTIAL：280文件五组逐文件只读(src约70件+tests17/examples16/bin3/presets抽样3/fits抽样1,docs图片与presets其余未逐行,MPL-2.0只学原理,作者数字自述)。真新:形成过程四原型(增粗开裂年龄分层/沉积层序每平米密度/节理族T交点距离场多用/铺设后风化)+语义副产品(ID/SDF/顶层/裂龄)+栈一致性oracle(坡度相关振幅/cavity换皮/烘光/接缝p95)+拟合闭环(谱距/分位校准只走1/4白平衡/能测先测细旋钮冻结/关闭特征不擅开/须留出)+整块切面(burn揭示下层/wet吸水分类/wear因果落点)+足迹平均近远恒定+织造针织绒面雪光学土壤剖面+sun-time四时刻间隔/描摹双软网坡度折糙/事件状态脏矩形体积守恒(改高失效链未接通登记)+面板相切填充尺寸定等级/铅条编号差派生接缝藏暗/结分辨率/浮雕图层语义/递归排版可逆密码。入detail/matsynth单测16项,经验R71,未运行未实渲无真GPU。

- **§142** 12-26 recent48十例打磨验证 PARTIAL:十例各3轮单变量(材质过程化/语义密度形体/光色相对量,5组并行,逐轮亲眼,变差回滚),打磨版vs原skill版亲眼10/10胜(同模型自评弱证据无独立盲评),原作末列拼图grid-skill-polished-original-10row.png;剩余差距照片级毛发/皮革/肉质/车漆与形体先验,约原作四至六成半。真坑:SDF零UV/贴图未接线静默失效三例、机位错一轮胜材质三轮、语义错位摆件撤除。经验R72,SwiftShader非真GPU,只改本地未push。

- **§144** 12-26 moss BLOCKED登记：webgpu.toys/moss（Luis Bizarro，2026-12-26新作，站内108件最新）文本只得一句介绍（滚动苔藓花园/风铃草雏菊毛茛罂粟薰衣草百合六花），llms.txt实测404、无公开源码仓，加载代码未拿到不臆补机制。苔藓地被/花卉散布/滚动地形本包已有覆盖（vegetation/terrarium/canopy），候选真新在滚动地形与六花种群落组合及开花时序，待父级实时浏览器抓bundle+运行态再判（与strata/quartz/lagoon一批）。经验R74，未实渲。

- **§145** 12-26 四站浏览器实测对账 PARTIAL/BLOCKED：云浏览器无 WebGPU，quartz/lagoon/moss 停壳层（能力门明示/变体具名 lagoon六园quartz八色moss六花/桌面下载替代/visited 4/108 亲验），画面与加载代码未拿到机制仍 BLOCKED；strata 误访 webgpu.toys/strata-waterfall 404 非目标证据、目标站未实测。真增量能力门降级/变体分母具名/目标URL对账入 detail/browser-code-evidence（单测新增3项共8项），经验 R75，未实渲只改本地。

- **§146** 12-26 形体线 PARTIAL：借不到主体选路梯(借五查>图转3D探针>SDF配方>拼装)真值表12/12，新增person/mecha/vehicle/still四SDF配方(覆盖1/6→5/6，building走拼装)，剪影IoU自=1/bypass团块0.24–0.53，4/4单分量；图转3D未真跑(无GPU/凭证)，比例未独立评审。入detail/shape-parallel-subject单测50项，经验R76，Node提取非真GPU，只改本地未push。

- **§147** 12-26 材质线 PARTIAL：皮革/肉质/发卡毛发/清漆车漆过程贴图合成+微观三平面whiteout+足迹淡出，22轮单变量check/bypass软件实渲(发卡双瓣峰比1.17→3.71、车漆金属片glint×10、held-out种子同量级未重调)，接缝比≈1。入detail/material-parallel-core单测12项，经验R77；SSS为wrap近似、头发单卡非Marschner，真GPU/宿主接线UNVERIFIED。

- **§148** 12-26 光物理线 PARTIAL：真反射斜切近平面泄漏1.10%→0、体积雾解析段积分浓雾粗步误差为欧拉1/2.6、SSS扩散宽R>G>B且能量+0.16%守恒，14轮SwiftShader挑例量测。入detail/light-parallel-optics单测8项，经验R78；froxel为raymarch等价、时域重投影未做，真GPU UNVERIFIED。

- **§149** 12-26 案例线 PARTIAL：新鲜双齐8例(A逐字4/B多轮3/C序列1，剔除2例非逐字prompt不冒充)真组装，skill打磨版盲评胜bare 8/8翻转一致8/8(同模型自评弱证据)，约原作二至五成；共性病光色倒挂(R0 skill亮度6/8低于bare、原作暗占比全≤0.082)做成光色剂量门，R1补光倒挂6/8→1/8。入detail/cases-parallel-light-dose单测9项，经验R79，SwiftShader非真GPU。

- **§150** 12-26 吸收线 PARTIAL：六上游仓判定齐——op-nova(ahead5)与Residen3d有增量各吸收2件+登记，wobble-fx/cozywater/Matsynth identical已证无增量，VolS-GS无新提交；BLOCKED站维持，逐件llms.txt为待抓假设不升级。入detail/absorb-parallel-upstream单测12项(增量门/滑步契约/参考帧预算/切面称重同场/支点不变/升级门)，经验R80，未实渲。

- **§151** 12-26 底座线 PARTIAL：锦鲤/樱花分位数阈值修复版10seed回设计带(白65–68%/红21–23%/黑约7%)、路由词界修复(build/guide不再误认ui)+资产全路径routePlan、接线审计全包249件41件缺入口直达、变异抽查16/16。入detail/base-parallel-wiring单测11项，经验R81；pattern-texture本体移植待用户点头、本轮不移植只登记修复版，上鱼体未实渲。

- **§152** 12-26 评测线 PARTIAL/BLOCKED：Tier可行性封顶/评审独立性/盲评翻转探针/防刷分13类/泄漏lint五门，对抗探针30/30(干净4放行+刷分26拦截)；Tier2/3真跑本机BLOCKED(无密钥/Docker)不冒充，阈值estimated未标定。入detail/eval-parallel-gates单测6项，经验R82。七路合并登记共享文件(SKILL/路由/资产索引/测试覆盖/README)同日完成，只改本地未push未打包。

- **§153** 12-26 七路合并+迭代收敛 PARTIAL:共享登记齐(SKILL规格索引160/路由§8机制89/89/资产索引252/252/测试覆盖252/252/README计数191测),drift strict PASS;接线审计252/252全WIRED(合并前35件缺入口,分组症状行补齐不塞名单),资产索引38处过期无直引标注清除。迭代15轮单变量:路由词界+资产全路径移植进routing-precision本体(build不再误认ui)、person负空间锚带按行围合口径0.02–0.08→0.05–0.18、光色门锁p3终版4/8FAIL回归+每轮必过、shape/material/light/eval变异存活7/8补默认钉死后8/8全杀。pattern-texture本体移植待用户点头未移植(修复版detail/base-parallel-wiring登记待批)。经验R83,只改本地未push未打包,真GPU/独立评审仍UNVERIFIED。

- **§159** 12-26 PBR所有材质+glTF所有特性逐个拆解 PARTIAL:五路并行。glTF核心74项入detail/gltf-core单测16(支持29/审计35/降级8/不支持GLB与图片解码2,通道写反错0.65/sRGB不解码亮2.34倍);材质扩展16个入detail/gltf-material-extensions单测18(13 ratified/漫透射RC/次表面草案明报不支持/旧spec-gloss归档只读/retroreflection已ratified登记待补,ior f0:1.33→0.0201/1.5→0.04/2.42→0.1724,44类34类用扩展10类纯核心);非材质扩展16个+文件级6项入detail/gltf-extensions单测12(灯光/量化/可见性真支持,压缩五类解码未做required拒载,100cd点光2m=24.96lux);44类逐类审计入detail/pbr-materials-44单测7(判定✓16/△27/✗1 gem,env17档相关-0.873,F0重复折扣eye/teeth/nail,clearcoat严格同糙4类,核心够10类33类要KHR扩展,修复值逐类登记未回写catalog);18瓣四格式映射入detail/pbr-lobes-mapping单测10(29字段映射lossy逐字段,19槽通道sRGB恰5,逐瓣能量签名:多重散射关1.000→0.307/sheen rim+0.197/transmission反射侧-0.864)。规格169/测试200/索引261/261。经验R89。解析量测未实渲,真实glTF往返/压缩资产/真GPU UNVERIFIED,只改本地未push。

- **§164** 12-27 corysimmons/pbr 深挖 PARTIAL:105文件/32MB四路只读(前端14文件1415行全文/api全文appearance抽样795行/程序化管线全文recipes抽样25条/构建分发QA全文,ranges与maps/index单行未读原文结构反推),贴图本体在Releases116包约95GB未下载,未运行未复制,MIT+HDRI CC0。667材质metallic-roughness子集无clearcoat/sheen/aniso/transmission/SSS/emissive/alpha,模型零新增。真新:极小recipe周期场引擎无缝靠原语周期、语义遮罩trim/inset/band四通道共用、单一损失场分带掉漆、法线增益RMS归一脱钩声明、高度契约relief/midpoint/bias导出重定基、高度LOD过滤接缝fade、外观统计烘焙感知词accent分离偏移先clamp、agent静态目录12短名单拼图llms规程接入契约、ZIP STORED Range随机读签名隔离限流共享双单飞、导出烘焙一次settings防重复。缺口登记:未知form静默降级/id子串开关/appearance脱钩无新鲜度/ZIP切字节不验PNG魔数。入spec/cory-pbr-mechanisms+detail/cory-pbr单测9项,经验R94,规格172/测试203/索引264/264。未实渲真GPU UNVERIFIED,只改本地未push。
- **§165** 12-27 PlaneToPBR 深挖 PARTIAL:约40文件,scripts8+根__init__全文只读(克隆网络卡住改GitHub接口逐文件),README/AGENTS/manifest全文,tests5结构读+test_pro_flag全文,assets12图未读,未运行未调用远程,GPL-3.0只学原理。仓为薄客户端,AI在远程(CLIPSeg/DeepBump/MiDaS为README自述,服务端不在仓未亲验)。真新:五图契约diffuse=原图烘焙光影上限/prompt只管分割、语义mask向0.082混合粗糙覆盖非alpha(缺mask粗糙整图静默丢登记)、深度位移预算细分6+1=128格对纹理分辨率/strength1.0对宽2未标定、宽高比平面scale未应用声明、色彩空间纪律、远程按名解析fn_index/SSE终态/位置输出脆点、异步线程+主线程轮询(假进度与生成无取消为反面)、双管线同接口槽位映射(mask/ao串味/metallic死槽登记)、功能开关三处同门注销镜像。入spec/plane-to-pbr-mechanisms+detail/plane-to-pbr单测9项,经验R95,规格173/测试204/索引265/265。未实渲真GPU UNVERIFIED,只改本地未push。

- **§166** 12-27 X理论扫荡五方向 PARTIAL:免登录只读五路并行(PBR/程序化/agent评测/光照/动画VFX),通道降级tavily/exa429+nitter时断,数字作者自述。agent真新六件:技能只写三样删减判据/分数n-SE-CI/裁判一致率校准链/代码抽证据窄判定/配置锁钉版本model-effort/供应链权限清单,append-only转述未核登记。光照真新:可见性位掩码VBAO-VBGI(GTAO后继一遍AO+GI,Shadertoy403代码未读)/ping-pong2x2递归倍增模糊fetch账,牛顿折射焦散与tricubic登记。VFX:impact frame后期五步配方/juice预算分级screenshake配给。程序化:mask分层活化方向/多agent所有权切分/窗格摩尔纹自查。PBR方向11查询无真新,OpenPBR等未检非检无限流解除重跑。入spec/x-theory-sweep-mechanisms+detail/x-theory-sweep单测10项,经验R96,规格174/测试205/索引266/266。未实渲真GPU UNVERIFIED,只改本地未push。

- **§167** 12-27 新10案例测试 PARTIAL:五组并行各2例没测过新题(废土战车/霓虹摩托/石灰岩湾/龙卷风/昆仑天宫/果冻城堡/果冻河豚/毛绒章鱼/火箭发动机/机械光圈),图谱1356条严格双齐筛选grep剔已测审计淘汰逐组登记没凑数,trigger10/10 PASS真组装6-17件/例,bare/skill同机位原作末列,盲评去标签翻转skill10/10胜bare一致10/10(同模型自评弱证据),约原作40-60%地板龙卷风/天宫/发动机约四成。PBR新机制十例真用记账高光可读提升救不了形体密度半透。缺口:中式建筑form/果冻transmission厚度/产品棚拍形体层叠。经验R97,软件渲染真GPU未验,只改本地未push。

- **§168** 12-27 新10差异打磨 PARTIAL:十例五组并行各3-6轮单变量(变差回滚),自估约原作40-60%→50-65%(战车45→55/摩托55→65/石灰岩湾50→60/龙卷风40→55/天宫40→55/果冻城堡55→65/河豚55→65/章鱼50→60/发动机40→55/光圈45→60,同模型自评弱证据),skill|polished|原作末列对比图五组。经验R98:不可见先查裁剪接线采样密度/机位错读作形体错/果冻边缘辉光壳/HUD信息密度独立杠杆/路面单独铺/光色双指标/软边雾团/中式语义件。软件渲染真GPU未验,只改本地未push。

- **§169** 12-27 fantasy-castle-kit 深挖 PARTIAL:24文件/4.7MB四路只读(README/CLAUDE/双许可、castle_grid78+make82、pieces1051、kit461+concepts178、catalog3193行解析/themes/prompts全文),5个GLB与3张docs图未读,未运行未构建,代码MIT资产CC0,WFC生成器与Unity消费端不在仓未亲验。真新:typed socket六通道(fits有向任一边合49边12互惠/air只绑生成器/aligned叠放图案/align_as变体身份/carries横向支撑/lands+above跨层落点防桥撞锥顶)、gen_faces放置与生成拓扑分离、join parts149条件子网格与规则解耦(条件语言dir/alts/否定/低一层/#tag/empty/~k/n哈希定选)、叠层互补切换读作一体(plinth/sole cap/fill课程相位垛口全局节奏)、接口填缝双边协议(reach三档+受者让位长门)、石皮覆mortar顶点色砌体、四区tint mask+role主题+亮度地板构建门、2m立方格故意探出0.45、概念图两级风格锁定。缺口:面漏写fail-open、透传schema拼错静默、solids单盒填凹形、门窗贴件不可通行、图模无尺寸接口。入spec/fantasy-castle-kit-mechanisms+detail/fantasy-castle-kit单测10项,经验R99,规格175/测试206/索引267/267。未实渲真GPU UNVERIFIED,只改本地未push。
- **§170** 12-27 新10打磨20轮 PARTIAL:十例每例再20轮共200例轮五组并行单变量亲眼回滚(keep约182/回滚约18),自估约原作50-65%→62-72%(战车55→63/摩托65→72/石灰岩湾60→67/龙卷风55→62/天宫55→63/果冻城堡65→72/河豚65→72/章鱼60→69/发动机55→63/光圈60→67,同模型自评弱证据个别偏乐观),polished|polished20|原作末列对比图五组+逐轮图201张。经验R100:增益集中前几轮大杠杆(机位占幅/脸位/湾形/盖板)后段边际递减/占幅留白单轮最大/小特征密度不足宁缺勿噪/逐轮哈希防假轮次/加亮件后复测光色双指标。软件渲染真GPU未验,只改本地未push。

- **§171** 12-27 00GameDevs-VFX-Library 源码版深挖 PARTIAL:403文件/107特效/runtime46件141k行三路只读深挖(MIT,仓代码执行风险检查未过未运行,只读文本;缩略图与逐条specs未读)。结构判断分发快照非源头工程,真机制约十个其余层表堆料复制十几份。与12-22站点吸收增量在库契约层:规格即数据/能力位/负载level+status/生命周期三态/武器历史拖尾(路径依赖不可scrub)/活跃压缩/引用计数/mask资格入systems/vfx-contract单测11/11+规格§1.14,实渲trail/bypass/coverage/旧弧四对照errors=[]。PARTIAL:GPU ping-pong雾/选择性emission辉光/transmission折射/mask代理本体;拒绝生命周期字符串注入/复制分发/假参数面。经验R101:题材库二次吸收增量在契约不在题材,分级必须带status,路径依赖状态显式声明不可scrub。未独立盲评真GPU UNVERIFIED,只改本地未push。

- **§171b** 12-27 照片材质突破线 PARTIAL(并行形体线可能撞号,本线用§171b/R101B标注,§171/R101已被VFX库深挖占用):Poly Haven API实探贴图878(与12-25探针一致)/HDRI1087/CC0许可页200,ambientCG可达未逐件核许可,包内0图不下载大资产。真新:CC0源审计(计数带日期/不进包)、真贴图选材六查(尺度0.25-4/平铺repeat宏观变化/去光照AO不烘/通道sRGB线性/法线Y约定/纹素密度1-2)、三平面权重、细节法线分层尺度比≥4、粗糙耦合符号、HDRI展现审计(亮区角尺寸≥8°/预滤波守恒/evsCap声明)、十一类题材路由与新10例逐例处方(photo2/hybrid3/procedural5,果冻绒毛金属靠瓣不靠图)。入spec/photo-material-mechanisms+detail/photo-material单测10项,经验R101B,规格176/测试208/索引269/269。未实渲复跑真GPU UNVERIFIED,只改本地未push未打包。

- **§172** 12-27 真模型形体突破线 PARTIAL(任务书§171/R101已被VFX库深挖占用、材质线用§171b/R101B,本线顺延§172/R102):Poly Haven API当日实查模型522/贴图878/HDRI1087(12-25旧数HDRI1006已过期,计数带日期),全CC0口径+API使用条件(UA/credit/logo非CC0/商标另查),Kenney/Quaternius/Poly Pizza/ambientCG口径分开登记(逐包QAL/逐件CC-BY/manual-zip与api-key不可探针)。真新:借件五查机械化(尺寸单位嫌疑/体积LOD修复量/完整性身份件/朝向名实yaw/骨骼静态化+蒙皮clone变换)+身份匹配前置门、glTF入场审计(面数/包围盒approx/占幅对齐/材质槽/扩展拒载/外部文件/LOD档)、主体环境分开选路梯+每路降级声明、prompt资产政策总闸。新10例逐例判定:目录轴借主体0/环境4(战车/石灰岩湾/果冻城堡/发动机)/借不到6,prompt轴明禁外部资产7例。入spec/borrowed-model-intake-mechanisms+detail/borrowed-model-intake,经验R102,规格177/测试209/索引270/270。未真下载资产实渲,借件增益未测,真GPU UNVERIFIED,只改本地未push未打包。
- **§173-g5** 12-27 突破复跑5轮group5 PARTIAL:发动机/光圈各5轮单变量亲眼回滚(keep9/回滚1,光圈前环滚花读作齿轮齿回滚),自估发动机63→约69/光圈67→约72(同模型自评,swiftshader真GPU UNVERIFIED)。处方执行:拼装kit泵体/叶片内弧改形收孔(最大增益)、剖视机加工带+铜橙喷管、条纹HDRI窄亮条+暗卡、拉丝方向场入UV随holder旋转、CC0 rough掩码hybrid(metal_plate_02_rough_1k,Poly Haven许可页当日核CC0,md5与API一致,资产只放validation包外不进包;rusty_painted掩码范围窄未用)。prompt两例明禁外部资产,CC0轮只测增益上限不冒充合规。基线r5=0重渲哈希=polished20,逐轮哈希互异,对比图grid-polished20-rerun5-original原作末列亲眼验。经验R103-g5。只改本地未push未打包。

- **§173** 12-27 tsubunova 复查 PARTIAL:仓更至509 commits/v5.1.0(12-26,12-18基线263/240parts72comb,12-23后唯一新版v5.1),三路只读(主页+CHANGELOG+13 release+authoring1651行定向,执行风险检查未过未运行源码,仓内逐文件分母未取得明说,作者数字未实测)。真增量原创扩detail/tsubunova-increment:定向冲击响应(材质×连锁/反射/分裂×残留,法线锥喷溅)/只存输入回放账本(分支时钟+hit-stop追赶)/技能池ticket代际防迟到终端+蓄力映射/flipbook共同裁边图集契约/网格三角碰撞BVH纯核(斜坡墙角无穿透)+乘积预算门/五档派生+六视角retention,单测17/17,demo四模式water-reflect/metal-chain/soil-split/bypass实渲errors=[]机制演示级。旧PARTIAL16项复查已闭合1(透镜)/部分11/仍4(双半球/六轴本体/FLX2/分支定义)不强行摘牌;网格碰撞降为纯核成立未接traceWithForces,flipbook导出器本体仍PARTIAL。经验R103:二次吸收先查版本线与旧PARTIAL闭合审计,增量在接触响应与输入账本不在粒子形状。未盲评真GPU UNVERIFIED,只改本地未push未打包。

- **§173-g4** 12-27 新10复跑5轮group4 PARTIAL:果冻河豚/毛绒章鱼各5轮单变量800x450亲眼(基线重渲与polished20逐像素md5一致,终图双例重渲哈希一致),河豚72→~75(程序厚度图/吸收两轮弱keep:奶油透射底无对比,菲涅尔壳背部辉光最大增益,刺clearcoat透射转琥珀,背部albedo弱keep),章鱼69→~73(CC0 curly_teddy_natural diff+nor_gl 1k许可当日复核md5核对不进包,降对比std~13垫底纹最大增益,sheen弱keep,毛壳加剂量成立,乘色加深过饱和回滚一半,吸盘环凹弱keep),keep10/部分回滚1。两例prompt明禁借模型主体全sdf-custom,章鱼贴图属外部资产增益与合规分开声明。经验R103-g4:果冻透亮靠辉光壳不靠吸收/绒毛三层叠加/毛壳剂量地板。对比图grid-polished20-rerun5-original原作末列,软件渲染真GPU UNVERIFIED,只改本地未push。

- **§173-g1** 12-27 突破复跑5轮group1 PARTIAL(§173/R103已被tsubunova占用,本组-g1后缀避撞):战车/摩托各5轮单变量亲眼重渲,自估约原作63→66%/72→74%(同模型自评弱证据)。战车CC0真图实测(Poly Haven rusty_painted_metal+asphalt_02共6件1k,逐件md5核对,不进包):ARM一图三通道锈/metal互斥、tint近白、照片层opacity.34叠加;真模型环境件未借(无glTF loader)程序化近似明说,三平面斜坡同图近似明说。摩托prompt明禁资产全程序化:兽人耳肩甲/清漆墨线/湿路粗糙掩码/集装箱锁链/剂量双指标98.4/.182(原作86.1/.095仍偏)。经验R103-g1,对比图polished20|rerun5|原作末列。软件渲染真GPU未验,只改本地未push。

- **§173-g2** 12-27 突破复跑5轮group2 PARTIAL:石灰岩湾/龙卷风各5轮单变量800x450亲眼(keep10/回滚0,龙卷风r04尘雾剂量修正一次),自估石灰岩湾67→约71/龙卷风62→约66(同模型自评,swiftshader真GPU UNVERIFIED)。借件账:coastal_cliff_01 API当日实查865,917面/91980x10967x10330mm长条,微缩场景五查体积+形体拒借未下载模型,降级CC0真图cliff_side+sand_01 1k(许可页当日核CC0,md5与API一致,只存validation包外不进包)三平面只取亮度微观保程序色;水奶青光色轮最大增益,崖加高/树冠压薄次之。龙卷风prompt明禁下载全程序化:漏斗软精灵体积/金黄天空/麦6800→10500+背光emissive近似/触地尘雾压暗关fog/土路水洼。经验R103-g2,对比图grid-polished20-rerun5-original原作末列亲眼验。只改本地未push未打包。

- **§173-g3** 12-27 突破复跑5轮group3 PARTIAL:昆仑天宫/果冻城堡各5轮单变量800x450亲眼(keep10/回滚0,瓦图/岩垫微增益明标),自估天宫63→约66/果冻城堡72→约74(同模型自评,swiftshader真GPU UNVERIFIED)。处方执行:天宫借不到且prompt明禁外部资产,拼装kit中式语义件(斗拱簇/脊兽/匾额抱鼓/连廊石灯)增益大于真图,瓦面CC0 ceramic_roof_01亮度垫釉面+nor_gl hybrid、岛体dark_rock_02整面岩面偏黑记墙;果冻只能借环境件未借模型,transmission.88+thicknessMap梯度+体积吸收+clearcoat、内芯崖面岩法线垫、城堡kit雉堞环/石带/瓦环/吊闸、橡皮糖水滴松替换云杉。CC0两件diff/nor_gl 1k许可页当日核、md5与API一致、只存validation包外不进包,天宫真图轮不冒充合规。终图天宫与k5哈希一致,对比图grid-polished20-rerun5-original原作末列亲眼验。经验R103-g3,只改本地未push未打包。

- **§174** 12-27 自己生成形体写回+明禁资产复跑 PARTIAL:五路机制(距离场分档融合/提取逐轴定格/超椭圆放样拓扑自检/生物锚点/表面查询射线吸附/厚度分波长吸收/壳层16层/体积40步/选路)入spec/self-form-mechanisms+detail/self-form单测10项,规格178/测试210/索引271/271,drift strict PASS。明禁外部资产7例五组并行每例5轮单变量全程序化(移除上一轮不合规CC0依赖,网络请求实测无图片),keep约34/回滚1,自估摩托74→76/龙卷风66→70/天宫66→70/河豚75→77/章鱼73→75/发动机69→72/光圈72→75(同模型自评弱证据,swiftshader软件渲染,真GPU UNVERIFIED,九成惊艳未证实)。经验R104:去外部图不掉分/增益落机制声称处/密度场smax地板坑/吸附审计抓真浮空/剩余墙转构图剂量密度动画。对比图group1-5/grid-rerun5-selform-original原作末列亲眼验,只改本地未push未打包。

- **§175** 12-27 构图占幅与光色剂量打磨 PARTIAL:明禁外部资产7例五组并行每例5轮单变量全程序化(剂量不对同轮调整/回滚登记,量化占幅/均亮/暗部/饱和度对原作),自估摩托76→78/龙卷风70→73/天宫70→74/河豚77→79/章鱼75→77/发动机72→75/光圈75→78(同模型自评弱证据,swiftshader软件渲染,真GPU UNVERIFIED,九成惊艳未证实)。经验R105:先量原作包围盒再调机位占幅增益最确定/光色弱剂量看不见须同轮加大压过头反噬/均亮对齐≠暗部对齐/原作页面留白停中间剂量/小变量不占轮。对比图group1-5/grid-selform-compdose-original原作末列,只改本地未push未打包。

- **§176** 12-27 针对性细节打磨 PARTIAL:明禁外部资产7例五组并行每例5轮单变量全程序化,先修构图残差(摩托顶部横梁/龙卷风主体偏右10pp/天宫天空光晕过亮)再补细节密度,自估摩托78→80/龙卷风73→75/天宫74→77/河豚79→81/章鱼77→78/发动机75→78/光圈78→81(同模型自评弱证据,swiftshader软件渲染,真GPU UNVERIFIED,九成惊艳未证实)。经验R106:形体精细度常是单点大差距(光圈前环太厚/尾焰锥体被注释吞未入场景/喷管窄/泵面空/河豚刺像毛发)先查件在不在与比例再谈密度/滤镜抬不起真黑区暗部须动天空雾气抬升/补实体层填暗区中调顺带修暗部但剂量量测把关/未触最大差距的变量增益有限(章鱼腕足发白)。对比图group1-5/grid-compdose-detail-original原作末列,只改本地未push未打包。

- **§177** 12-27 再打磨3轮单点大差距 PARTIAL:明禁外部资产7例五组并行每例3轮单变量全程序化(剂量同轮二档校准,零整轮回滚),自估摩托80→83/龙卷风75→77/天宫77→80/河豚81→83/章鱼78→81/发动机78→80/光圈81→83(同模型自评弱证据,swiftshader软件渲染,真GPU UNVERIFIED,九成惊艳未证实)。经验R107:改了看不见先查变量是否真生效(龙卷风穗头改在不生成穗头路径/诊断染色定位白斑=麦叶发白;章鱼腕足发白真因绒面高光掠射洗白非底色)/天空雾气抬升一轮修暗部两倍残差/加色火焰改实心喷流。对比图group1-5/grid-detail-detail3-original原作末列,只改本地未push未打包。

## Detail Files


- `evidence/evidence-ledger-2026-12-17-18.md` — §7–§18 完整原文：重新评价/消融、水母与 VRE、盲评处置、优化轮输轮、Autonomous8/Search8、Canopy/Representation/Ground6、swash、粒子；查分母与 PARTIAL 清单时用 `muse.read` 打开。
- `evidence/evidence-ledger-2026-12-19-20.md` — §19–§40 完整原文：Unity VFX round2–6、监督披露、Ground6 本体复测、Astra Worlds/画廊、Camellia/Vitrine、地板门、资源治理、72h/近 5 天案例、光照四维；查负向知识与被推翻结论时用 `muse.read` 打开。
- `evidence/evidence-ledger-2026-12-21-22.md` — §41–§52、§54 完整原文：假触发与 trigger/specLoad、Standard 10 例触发账、Windows CLI、粒子 expand1/expand2、机制吸收、透镜与冲击帧 post；查全流程证据与待真机复测项时用 `muse.read` 打开。§53 明细在包外 validation/pbr-full-20261222/report.md。
- `evidence/evidence-ledger-2026-12-22-23.md` — §55–§84（含 §80b）完整原文：vfx-gameplay 真 bug 清单、impact1–3/detail-polish 盲评、OpenPBR/LinearCasting/Opus 5.6 两轴、图谱打磨与泄盲、verify smoke 根因、3DGS/.spz 提取账、五/六链接吸收；查机制清单与未证实项时用 `muse.read` 打开。
- `evidence/evidence-ledger-2026-12-24-25.md` — §85–§110 完整原文（§111 起只有一行索引）：作画风/品味/雕刻/像素相位、Animating Worlds/VRRT/PrismForge/AnyHair/OP Nova、Astra 6.3 与 Opus 5.6 图谱分母、atlas 打磨、slashfx 矩阵、review 补测、Loop30/Loop10/加资产；查最新吸收分母与循环打磨口径时用 `muse.read` 打开。
- **§135** 12-26 浏览器11项补查 PARTIAL/BLOCKED：night-pool/filament/fish 据浏览器证据对账修正规格并新增 sceneInteractionAudit/panelAudit/progressiveLoadingAudit 单测3项；其余 bisat/transient/nocturne/frost/firework/tiny-wild等8组浏览器启动失败+确认超时未进主场景，文本抓取仍空壳，只登记不臆补，待父级重试实时浏览器。经验R65，未实渲。

- **§140** 12-26 review+recent48验证：drift strict PASS(规格153/测试183/索引244/244)、全量单测1170/1170、verify self-test 42/42。近48h窗口(12-24 09:27–12-26 09:27北京)图谱111条、有prompt链接27条,选10例严格双齐(prompt仓逐字+原作图,sourceDate 12-24/25)Standard trigger 10/10 PASS真组装,bare/skill/原作末列拼图亲眼验,skill十例胜bare(同模型自评弱证据,无独立盲评),与原作差距仍在照片级材质与形体密度,PARTIAL。经验R70,swiftshader非真GPU。


- **§143** 12-26 recent48差异细节剖析 PARTIAL:十例polished vs原作八类逐例剖析,构图/密度追平,三墙形体先验(10/10)/材质微观(8/10)/光物理近似(7/10),约原作四至六成半自评弱证据。经验R73,剖析difference-dissection.md,SwiftShader非真GPU,只改本地未push。

- **§154** 12-26 质感五轴抽象迭代 PARTIAL:法线谱倾角34.2→14.2°/粗糙耦合高光落点0.279 vs随机0.055/高光GGX尾巴0.371 vs Blinn0.067清漆差3倍可读/逐通道wrap暖带R/B→2.85厚度薄厚比2.46毛发亮覆盖28.9%/足迹闪烁-87.6%摩尔-62%近保留0.971。入detail/texture-difference单测5项,经验R84,规格161/测试192/索引253/253。软件实渲无独立盲评,只改本地未push。
- **§155** 12-26 Filament×OpenPBR 吃透 PARTIAL:五路深挖(Filament材质/管线/OpenPBR规范/44类标定/hero配方,只读文档未运行源码);真缺口多重散射回收+diffuse界面分账+coat下f0重算+secondRoughness+漫透射入detail/filament-openpbr单测10项,白金属/白电介质白炉全域0.97-1.04(旧核rough1仅0.307),hero8材质旧新实渲粗金/钢/铜mean+18~28%;OpenPBR参数41修正、1.2草案登记、44类口径债(env逐类/F0三口径/coat同糙)登记待修。经验R85,规格162/测试193/索引254/254。软件实渲无独立盲评,只改本地未push。
- **§156** 12-26 Filament×OpenPBR 吃透第二轮 PARTIAL:五路源码级深挖(Filament材质/管线本地仓源码、OpenPBR v1.1.2全文2781行、44类标定、hero选瓣),纠正上一轮文档级判断(GTAO/SSCT完整公民、PCSS实为EVSSM、bent三通路、froxel是光簇非体积雾、retro源码有公式)。真bug修复:Charlie alpha=r^2+V_Neubelt去钳+SHEEN_E重测(掠射E>1归一守恒登记偏离)、wrap括号、漫透射1/pi默认白、coatIor默认1.5三账统一、aniso两核fail-closed+下限0.007921、roughnessToMip改Filament lod、layer单侧账(coat/sheen白炉漏6-19%修复)、metallic真mix(半金属坑0.777修复)、未知参数fail-closed、IBL缺envAverage抛错、转换lossy补全+metadata登记、env诊断/bentNormalIBL/选瓣审计。相关单测62/62,hero8旧新实渲重跑。未读:Filament backend/filamat/samples/test、PostProcessManager未逐行、MaterialX参考实现;真GPU/独立评审UNVERIFIED。经验R86,只改本地未push。
- **§157** 12-26 Filament吃透第三轮 PARTIAL:五路读未读部分(backend442文件核心精读四后端抽读/工具链filamat等主干/samples74逐个/test55+libs722判图金图/后期链序FrameGraph全文),未读third_party/平台层/MaterialX参考实现,不称全仓逐行吃透。真新六件入detail/filament-mastery3单测6项(带代际句柄/异步恰好一次/容差树判图/后期链序/变体预算/属性推导),规格163/测试194/索引255/255。经验R87,真GPU/独立评审UNVERIFIED,只改本地未push。

- **§158** 12-26 PBR展现集中打磨 PARTIAL:五路并行实渲探针(env/金属/电介质/软材质/舞台)。env同均值对比uniform1.10→strips18.71,健康带DR≥15高光份额2-10%;旧hero预滤波blur球面平均涨3.1倍坐实能量泄漏,守恒增益1/(1+blur·5);金属甜区r0.35-0.55/metallic=1/双瓣IBL等效粗糙0.52补均值0.475→0.701/F82画面签名0.4%;F0 reflectance锁0.35-0.6/清漆变暗Delta深度/橘皮只扰清漆法线;sheen边芯4.45要正光、透射厚度耦合薄厚2.90要背光、逐通道wrap R/B3.69;舞台full对比17.85 vs平光6.79、关env均值-39%。入spec/pbr-showcase-mechanisms+detail/pbr-showcase单测7项,经验R88,规格164/测试195/索引256/256。软件实渲无独立盲评,只改本地未push。


- **§160** 12-26 PBR持续打磨第二轮 PARTIAL:五路并行实渲(env深化/金属清漆/软材质/hero双场景/44类审计)。env健康带上界DR16-30份额6-10%,DR57近黑19%212近黑58%;sky DR223对比仅4.6须亮区角尺寸判据,interior DR14.4对比8.8门槛放宽~12;glint签名p99.9尾巴、weight≤0.2、足迹加宽晃11-13%→4-7%;env旋转金属对比不变只挪质心、电介质mean晃±25%先转env定亮度。车漆真实尺度:铝片10-25µm像素含1.8万片、橘皮SW0.3-1.2/LW1.2-12mm旧配方粗十倍陡十三倍,flake取向分布σ9°+足迹闪烁、长波显式短波折粗糙;拉丝钢aniso FWHM97→7px,tangent是拉长方向与纹路垂直给反更差;F82大面积掠射面签名强(金饱和0.50→0.73)球面仅1%按题材分档;双瓣修正§158:守恒env下naive均值仅低1.4%缺中位-9.6%对比,等效粗糙修中位对比均值overshoot+7%,正账双tap。软材质每材质一主瓣、玉蜡签名峰侧背120°、背光丝绒比值假涨均值塌21倍、均匀厚度亮度不变只看签名+CV、双光冲SSS25-50%按光向选主瓣。hero双场景关env分离-73/-71%、rim日光降补边、清漆变暗管深度、双瓣漫射天光白配。44类读得出16勉强20读不出8,env逐类拉开2.45倍最大债,奶白同脸簇10类,最差rubber/gem/water/carbonFiber/tile/asphalt/soapBubble/leaf/grass/silk,口径债建议登记未改本体。经验R90,软件实渲无独立盲评,只改本地未push。

- **§161** 12-27 beating-neural-nets 深挖 PARTIAL:文章全文+附录协议+三份skill原文逐字读(explore-policy原版/修订版/Go一句话),仓库结构读,实验源码与LFS权重未读,数字作者自述不作定数。真新:两份记录/共同错误与相似成功/混淆问题/候选分歧探针/调参两轮查共同假设/四账/刷新最好后简化/迁移规则假说、选择锦标赛四会话同种子冻结排名留出后释放、反馈带宽只给三胜率、协议敏感自曝(sticky下389348→15973/一像素差45270/调参开局披露)、二阶复核512邻居pattern、反射=智能缓存。入spec/heuristic-learning-mechanisms+detail/heuristic-learning单测8项,经验R91,规格170/测试201/索引262/262。Heuristic AGI与预测未证实不吸收,只改本地未push。

- **§162** 12-27 mac-magic BLOCKED登记：https://mac-magic.surge.sh/ 文本抓取两次均只得「Not Responding / Guest User」空壳，公开搜索无该站记录（同名结果均为无关 Mac 工具/应用，不作证据），标题、画面、交互、加载代码、作者与许可全部未拿到，不按域名臆补机制、不吸收。待父级实时浏览器打开抓 bundle+运行态（与 strata/quartz/lagoon/moss 一批）再判真新。经验R92，未实渲，只改本地未push。

- **§163** 12-27 working-history 深挖 PARTIAL:114文件/46MB,代码文本约3944行四路只读(文档/schema/示例、render/geo/shader、story/project/lessons/s0-s9、mix/voice/deliver/fetch/upload/tests),60 wav与图片结构读,未运行未复制,MIT。真新:叙事公式钩子成品态倒带重演、分镜即数据校验三层枚举锁死、支点组+全片时钟关键帧、绝对时间状态机平滑阶跃代数、假剖切四法不用CSG、解析物理闭式解+取模粒子、静态合并几何+变换纹理单draw、 无UV局部投影、alpha存视距后期复用、时间网格单一事实源(原仓四处硬编码)、确定性合成音频hits同表、资产哈希钉死+上传verified状态机、预览联系表门禁失败保留旧成片。入spec/working-history-mechanisms+detail/working-history单测9项,经验R93,规格171/测试202/索引263/263。未实渲真GPU UNVERIFIED,只改本地未push。

