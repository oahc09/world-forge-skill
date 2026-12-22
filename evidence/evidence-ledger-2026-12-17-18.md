# 效果证据台账明细 §7–§18

2026-12-17 至 12-18 的逐轮完整记录：重新评价与消融、水母/VRE/诊断视图、深实现与盲评处置、优化轮、结构生成、Autonomous8/Search8、Canopy/Representation/Ground6、swash、粒子吸收。

本文件收 `spec/evidence-ledger.md` §7–§18 的完整逐轮记录，
章节号与主台账一致，引用写「evidence-ledger §7」
等原号；主台账同节是结论索引，旧结论被后续轮次推翻或收窄处
以主台账索引的标注为准，本文件原文保留当时口径。数字口径
警告见主台账 §5，引用本文件任何定数前先读。证据图与逐题
原始分在包外研究目录，不随包分发；真实 GPU 帧时间全程
UNVERIFIED（SwiftShader 软件渲染）。

---

## 7. 2026-12-17 重新评价落地定数（P0-P3）
| 定数 | 题集/分母 | 评审/口径 | 来源 |
|---|---|---|---|
| AB5 A/B：2.66→3.52 Δ+0.86 胜5/5 | 5题同条件一稿+1修 | 独立盲评 | ab5-20261217 |
| 消融 A2.62/B流程3.00/C资产3.08/D完整3.56；流程+0.38/资产+0.46/交互+0.10 | AB5五题四组20图 | 独立盲评单评审，B/C差不可分辨只报同量级，先验污染高估 | ablation-20261217 |
| 覆盖外五题均分3.08（2.6-3.5） | 玻璃工厂/海底/细胞/布料/沙漠一稿 | 独立盲评绝对分无对照 | coverage-20261217 |
| 性能分档：湖泊Low进mobile-low（draw98/100），古镇三档全OVER | 2题×3档 | renderer.info实测，SwiftShader非真机 | perf-tiers-20261217 |
| 动态接缝比1.419 vs 负对照4.250 | 动态壁纸25帧序列 | 帧序列指标量化 | motion-20261217 |


## 8. 2026-12-17 流程改造登记（无效果宣称，待验证）

外部四瓶颈分析（①技能介入太晚②候选差异太小③缺视觉参照
④门禁判错不判优）驱动的流程改造，本节只登记改了什么，
**不登记任何效果数字**——改造是否提升效果尚无实测，
待水母实验（新题 held-out，同题对照改造前/后流程，
质量+卓越双量表独立评审）验证后按 §6 追加规则登记，
在此之前引用本改造不得宣称增益。

| 改造 | 落点 | 对应瓶颈 |
|---|---|---|
| 新增 1.5 段视觉设计：概念 A/B/C 六维至少三维真不同、六字段、概念量表选优、输案留档回退；与灰模后变体级两级并存 | spec/visual-design.md（新）；SKILL 流程链/routing 启用表与档位矩阵/first-draft §0/§3/multi-candidate 同步 | ①② |
| 主体优先预算 50/20/15/10/5+任务类型调表+主体独立达标门（纯背景成立、未过不做配角）；declare 方向三字段 conceptId/subjectBudget/assetRoute，解析器核在场（缺失 WARN、枚举错 FAIL） | spec/visual-design.md §4/§5；first-draft §1/§2；tools/verify.mjs parseDeclare+self-test 3 项 | ① |
| 卓越评审量表五维（惊艳/宣传图表现力/构图设计感/材质辨识度/第一眼停留）与质量五维并列不合并；机械门不冒充优秀反例；「正确但平庸」回概念级 | spec/score-loop.md §8；validation-protocol §5/§6；SKILL 段 9 | ④ |
| 可选外部视觉参考库规格：包外目录约定/索引 schema/采样抄靶/禁贴背景红线三查/procedural 与 hybrid 两路线分开验收；包内零图保留 | spec/visual-reference-library.md（新） | ③ |

验证状态：drift-check --strict 与全量 tests 绿（结构自洽，
非效果证据）；效果 UNVERIFIED，待水母实验。

### §8.1 水母四组实验回填（2026-12-17）
ABYSS 水母 A现流程/B设计/C+专项技术/D+参考对照，同预算独立盲评（单评审、N=1、D靶自生成概念描述非Astra原图）：质量 A2.80/B2.90/C3.50/D3.80，卓越 A2.30/B2.70/C3.00/D3.40。分解：设计+0.10/+0.40、技术+0.60/+0.30、反馈+0.30/+0.40（质量/卓越）。结论限方向证据：设计单独抬卓越不抬质量，须叠专项技术转化。产物 validation/abyss-limit-20261217/（包外）。
### §8.2 水母 E/F/G/H 两因素实验（2026-12-17）
D冻结共同起点、四组同2轮预算、独立盲评（单评审、N=1）：质量/卓越 E常规修正3.70/3.80、F外部参考驱动3.20/3.00、G技术深入3.50/3.60、H参考+技术3.50/3.40。分解（质量）：参考-0.50、技术-0.20、交互+0.30。Astra原版crop本机无，F参考为真实水母摄影（来源声明于产物目录）；结论：真实摄影的克制≠宣传图目标，参考目标错位降分，不证明参考无用；下一步参考选宣传图级或只取局部特征。七类通用构造机制提炼3件生成件+object-analysis八步（@approx单题tuned跨题未标定）。产物 validation/abyss-efgh-20261217/（包外）。
### §8.3 主体结构研究进流程登记（2026-12-17，无效果宣称）
新增 1.6 段主体结构研究（1.5 视觉设计后、生成前）：旧对象分析八步去重合并为新八步（主体识别→真实对象结构研究→视觉身份特征提取→大/中/小尺度分解→逐结构选择数学表示→主体独立原型→参考图对照→完整场景组装，沉淀移生成后收尾），本体仍 spec/object-analysis.md 一份不建两套；对象规格模板五组（silhouette/结构层/附属结构/材质/光照，水母 YAML 全例数值 estimated/tuned 起始档）+七主体简化 vs 高质量对照表；轮廓/结构/材质三关（灰模关特效判形态→中性光判内外结构真实、禁简单几何代替重要组织→结构过后查材质，FAIL 回 1.6 段禁特效补偿，机械可查的帧在场/开关声明与亲眼判分账，现工具未解析 subjectGates 为人工账）。同步 SKILL 流程链/routing 启用表与档位/asset-index/first-draft/visual-design/verification-pipeline/README。效果 UNVERIFIED：尚无同题对照改造前/后流程的实测，引用本改造不得宣称增益；待新题 held-out 以三关通过率/主体身份条目勾选率+质量卓越双量表验证后按 §6 追加。
- ABYSS Structure 逐步叠加（2026-12-17，validation/abyss-structure-20261217/）：独立盲评质量 D3.10→E口腕3.30→F伞体3.50→G透射3.50→H姿态构图3.80，卓越 2.80→3.00→3.40→3.30→3.70。结构步（口腕+伞体）合计质量+0.40/卓越+0.60 为最大条件增益；透射步持平微降。单评审N=1、评审尺度漂移只认轮内配对，方向证据。
### §8.4 ABYSS Material + 诊断模式/评估修正（2026-12-17）
冻结 H 几何只动材质，双评审同批匿名盲评（N=1 单题、锚=D冻结帧非Astra）：第一轮质量均值 H4.05/I去透射4.05/K混合遮蔽3.85/L多尺度纹理3.65/J降饱和发光3.25，强制二选一 2/2 选 I 更自然；M=I+K 第二轮 M3.90>I3.80>H3.55，强制 4/4 选 M。评审间极差质量0.1–0.6，锚跨轮+0.20、H跨轮-0.50，绝对分只认轮内配对。结论方向证据：透射该删、K明暗分离该留、J剂量过头（方向未否定）、L纹理人工。沉淀：spec/diagnostic-views.md 十模式+systems/diagnostic-views @approx（单测90，实渲UNVERIFIED）、object-analysis 第四关信息保留关、validation-protocol §10 评估修正（锚/双评审/分歧/强制二选一）。产物 validation/abyss-material-20261217/（包外）。
### §8.5 VRE 视觉逆向分析模块 + 玻璃琴自主验证（2026-12-17）
沉淀：spec/visual-reverse-engineering.md 五阶段（目标分解 visual_target 六组/当前同模板+诊断十模式/差异清单/假设单变量实验淘汰/知识五级保存），定位段9评审与段10修正的执行回环非新段；负空间设计进 visual-design §6 与 object-analysis 关1判据⑤；systems/surface-quality 曲面六项诊断（曲率/三角质量/法线连续/自相交/屏空间边长/轮廓折线，单测63/63合成几何，阈值tuned，实渲UNVERIFIED）。自主验证新题玻璃琴（validation/vre-glass-20261217/，全程技能包流程无外部诊断）：一稿透射碗黑底消失只剩缘环，诊断08定位透射/背景价值层非结构层；4假设实验 H1/H1b opacity冒充透射淘汰、H2缘环降档保留、H3亮背光条淘汰改径向暗辉保留、H4斜机位中度保留。双独立评审盲评前后：质量 base2.70→final3.55（Δ+0.85，评审极差0.4-0.5）、卓越 2.50→3.55（Δ+1.05），强制二选一2/2选final。结论方向证据（N=1单题、同模型自生成自诊断、SwiftShader非真GPU）：VRE回环能自主抓真问题并淘汰误判假设；残留碗体读作金属线圈、卓越未惊艳。诊断十模式手写近似缺陷如实（01背景吞剪影/04全黑/05无声明色，关4降PARTIAL）。
### §8.6 diagnostic-views 实渲闭环（2026-12-17，supersede §8.4「实渲 UNVERIFIED」）
包内生成件 systems/diagnostic-views 在玻璃琴 final 场景（真透射碗+bloom 标记辉光/火焰/尘）+新增自定义 shader 球（uDiagMode/uBaseColor 声明）上同机位依次渲染 01–10，SwiftShader headless 非真 GPU，证据 validation/diag-views-realrender-20261217/（包外：修复前/后十帧拼图、逐帧统计、harness 生成脚本）。首跑（未修版）实证缺陷：01 背景/地板平面成整幅剪影吞主体（非空 3.4%）、04 相机 near/far 全程线性化梯度压没（投影点亮度 226–227 无梯度）、08 非透射压黑致无光可透近全黑（均值 6.4）、06 关透射后玻璃碗成不透明白实心、05 mesh 级 diagBaseColor（hex）未被读致背景墙白、02 灰模被 scene.environment 洗亮、控制器 apply 返回 restore 丢 info、MeshNormalMaterial 传 fog 警告。修复（同型扫全十模式）：backdrop 接入约定（01–05 隐藏布景）、01–05 关 environment、04 按主体包围球自动拟合 near/far+gamma 预编码+借 renderer 关 tonemap、08 非透射压灰卡作透射源且透射件保留 color 染色（规格口径由「显黑」改「灰卡实心」，实测推翻）、06 透射 diffuse 按 (1-transmission) 缩放+basic 压黑、05 读 mesh 级声明。修复后：01 剪影可命名（非空 23.4%）、04 投影点亮度近→远 196→67 单调（踏板点采样到前景柱除外）、08 碗阵透灰卡逐碗层带可见、十帧两两可分（相邻帧平均绝对差 ≥6.5）、restore 与初始帧像素级一致（差 0，确定性基线亦 0）、onSetBloom 回调每模式正确触发、零 console 错误。单测 90→106、全量 39 测试文件全过、drift-check --strict PASS。残留 UNVERIFIED：真 GPU、真实 bloom pass 本体（场景无 post 链）、蒙皮/实例化/morph、第二场景复核；定位工具效果增益仍 UNVERIFIED（§5 口径不变）。
### §8.7 VRE 第二道新题机械花园自主验证（2026-12-17）
全程技能包流程无外部诊断（validation/vre-mechgarden-20261217/，包外）：1.5 概念三案选黄昏发条花境、1.6 对象规格五组、hero 发条向日葵一稿即可命名；包内 diagnostic-views 十模式定位（05 齿轮-花瓣同色粘连但 02 齿在非结构层、09≈10 身份不靠辉光、08 全灰卡无透射负对照）。9 单变量实验：成立合入 5（内瓣退让解遮挡/低机位/天空强去饱和/翅上举/草高减半），淘汰 4（暗钢齿轮方向误判/缩花坛/弱去饱和剂量不足/accent 低于 candela 地板 no-op 像素一致证伪）。双独立评审盲评：质量 base3.40→final3.55（Δ+0.15）、卓越 3.45→3.40（Δ-0.05），强制二选一 2/2 选 final，评审极差质量 0.30/卓越 0.40 分开报。结论方向证据（N=1、同模型自生成自诊断、SwiftShader 非真 GPU）：VRE 回环第二题仍自主抓真问题淘汰误判，但增益弱于玻璃琴（起点更高、卓越未抬），不宣称稳定增益幅度。附带：diagnostic-views InstancedMesh.instanceColor 01/02 漏色缺陷第二场景抓出已修（摘除/05 保留/restore 还原+单测）；lighting accent 地板 no-op 待修登记。残留土壤沉暗/地面空场/材质与信息保留关 PARTIAL。
### §8.8 登记小项修复+梳理（2026-12-17 晚，无效果宣称）
hash 有符号右移 6 处清零（kit/rock/building-material/pbr-texture/motion/distant-ridge，pnoise×2 补偿去除重标定，同种子形态会变）；lighting accent 三路（默认地板兼容/显式照度精确/强度覆盖+accentInfo）；building detail 三档构建期（low tri 17–31%，古镇三角进档 draw 仍 OVER，下一杠杆跨栋合并）；覆盖缺口四类规格+骨架 PARTIAL。包 286 文件/spec58/tests41，drift PASS、全量 tests 41/41、verify smoke exit0。报告 validation/skill-review-20261217c/（包外）。
### §8.9 跨栋合并/覆盖标定/catalog机械核+四仓吸收（2026-12-17 深夜，PARTIAL 为主）
- scene-merge 跨栋按材质合并：古镇 low draw 217→36 进 mobile-low、medium 279→46、high 318→59，像素 MAD 0.021/255，restore 逐像素还原；独立盲评未做 PARTIAL（validation/town-merge-20261217/）。
- 覆盖四类实渲标定（cloth/fish/dune-dust/factory 各一场景，起始档落 coverage-gaps §5，修 dustWall origin/Points 方块/鳐翼缘三缺陷）：PARTIAL 保留，独立盲评未做（validation/coverage-cal-20261217/）。
- catalog 计数机械核：断言数指针化（51 处），drift check10 件数/材质类数/索引集合重导对账+负对照（validation 见梳理报告后补）。
- AllWeatherJS（MIT，文档层只读，克隆被拦声明）：weather-system 规格+生成件八预设/历史通道/五层降水，实渲 8 面板数值五判据过，盲评未做 PARTIAL（validation/weather-20261217/）；残留部分 .git 待处置。
- ProcThreeTree v2.9.0（MIT）：forms/tree recipe 阔叶乔木四冠形/枝序/体素AO/秋色/结构LOD，实渲+单测30，盲评未做 PARTIAL（validation/proctree-20261217/）。
- poseidon（MIT）：ocean-system 双列谱/三级联 CPU IFFT/Jerlov，数值成立画面未达原版（白浪像素不读），CPU 非实时，盲评未做 PARTIAL（validation/poseidon-20261217/）。
- GeoloJS（MIT）：stone-piece 同源生命周期/节理刻面/匹配破裂/runout，实渲数值过，盲评未做 PARTIAL（validation/geolo-20261217/）。

## 9. 2026-12-18 深实现轮（四路结果+盲评处置，PARTIAL 为主）

证据在包外 validation/deep-impl-20261218/{cloud-ocean,weather,
codevember,blind}/（报告+截图+measure.json，不随包）。本节只登记
机制成立性与盲评处置，不登记画面达标分；真 GPU 帧时间全程
UNVERIFIED（SwiftShader 软件渲染），新件全部 @approx PARTIAL。

### §9.1 四路深实现结果

| 路 | 交付 | 数值 check（关键锚） | 诚实边界 |
|---|---|---|---|
| A 体积云+海洋 GPU | systems/volumetric-cloud、systems/ocean-gpu（新件）+各自单测 | 云 GPU vs CPU 逐像素 meanAbsDiff 3.2e-4/max 0.019（太阳盘边缘）；海洋 JS 镜像 vs CPU 级联 8 场 maxAbs ~1e-15、蝶形 vs ifft2 maxerr 4e-17、GPU readback relRms 3–4e-4（HalfFloat 主导）；海洋 33 draw/级联、3 级联 99 draw | 云单层 slab/无大气 LUT/无云影投射；海面着色简化版（平面网格、无包络/径向地平线）；泡沫近景斑块偏大、云形偏团块；未独立盲评 |
| B Codevember 规格级深入 | systems/der-rod（#4）、systems/membrane-topology（#9）、systems/portal-gates（#15/#29）（新件，只学机制原创实现）+各自单测 | DER AD 梯度 vs 数值梯度 ~1e-7、悬臂挠度/Euler-Bernoulli=0.92、能量漂移<0.2%；膜球弯曲能 25.02 vs 8πκ=25.13、融合 χ 4→2/体积偏差<3%；门变换保距保角 1e-12/对合恒等、光追门内夜门外昼 | DER 无自接触摩擦；膜无裂变逆手术、颈半径参数扫描非自由能极小；门平面孔径、门框阴影未耦合、traceRay 非 GPU 光追；未独立盲评 |
| C 天气文档层补深 | weather-system 补 12 组机制（锋面事件回调/世界锚定重铺/近景体积与米制滴径/receiver 截获/lens 光学/stats 分账/闪电 core+halo/squall/stormBend GLSL/localAir 双层空气/叶面径流+rainSkin/rainbowColumn/即时控制/thunderArrival 等，规格同步 spec/weather-system.md §11） | 单测 tests/weather-system.test.mjs 全过（运行得数）；实渲四帧 front vs bypass changedFrac 0.589、闪电区亮像素 5195 vs 0、receiver received=34 | 标定场为机制对照场非成品画面；径流 uv 近似简化版；体积云/LUT/音频/彩虹绘制维持未吸收；盲评见 §9.2 不摘 |
| D 四仓+codevember 盲评补齐 | 六组盲包亲眼盲评（开钥匙前定分），处置见 §9.2 | 见 §9.2 逐项（像素核 MAE 等） | 单评审自评降级（执行者不能 spawn 子代理、与作者同模型系，独立性不成立）；每组 N=1 对/单场景、单机位、SwiftShader；只用组内相对差与判据过/不过，跨轮绝对分不可比 |

实渲定位真 bug（已修，勿回退）：GLSL tanh 大参数 exp 溢出
NaN（参数钳 20）；uniform 替换对象致 THREE 捕获旧引用
（须原地改 .value）；HalfFloat 读回须 Uint16 解码；闪电
clip 空间法线整层不光栅化（改世界空间 side 向量）。

### §9.2 盲评处置（升级四项 / 不摘五项）

升级只摘「未盲评」这一 PARTIAL 成分，不等于画面达标或
真 GPU 性能成立；其余 PARTIAL 边界（无自碰撞、磨损场、
单场景标定等）保留，登记已同步 catalog/asset-index.md。

| 项 | 处置 | 依据（组内相对/判据） |
|---|---|---|
| proctree forms/tree | **升级（摘盲评 PARTIAL）** | 新树全维胜旧 vegetation 团块冠（枝干/透光孔隙可读），地板维材质 3；N=1 棵单机位，叶色偏暗为后续杠杆 |
| town-merge systems/scene-merge | **升级（摘盲评 PARTIAL）** | 合并前后盲看不可辨，像素 MAE 0.021/255、>8 灰阶差异像素 0.083%；draw 217→36 沿用原量测不在本盲评范围 |
| cloth systems/cloth-system | **升级（摘未盲评成分）** | 三旗型可命名、地板≥3、与作者自评基本一致；无自碰撞等边界保留 |
| factory forms/factory | **升级（摘未盲评成分）** | 锯齿屋顶+烟囱剪影可命名、地板≥3；磨损场/室内边界保留 |
| weather systems/weather-system | 不摘 | 八状态命名 5/8<判据 6/8、地板维 1–2<3；机制增量成立（rain vs bypass 雨丝有/无一目了然），失败在命名层：front 与 rain 无可命名差异、fog 雾色与蓝天交界硬切；clear/snow/dusk/storm 四态地板≥3 可先行视为已盲评通过；建议 front 加锋面云墙/风向突变、fog 雾色与天空同源混合后复评 |
| poseidon systems/ocean-system | 不摘 | moderate 全机制 vs bypass 盲看近乎同图（MAE 2.02/255、差异像素 7.6%，泡沫不可见），机制增量低于可读阈值而非机制不存在；golden 闪光路成立故不淘汰，但「全机制默认开」不成立；建议 rough 档+低机位复评或 moderate 默认关泡沫省成本。ocean-gpu 新件同理未盲评 PARTIAL |
| geolo forms/stone-piece | 不摘；**淘汰候选** | 新石均分 2.2<旧 forms/rock 2.8，盲包判据（新≥旧且刻面不低于旧）双败，本轮唯一「新输旧」；新件刻面被磨平读作陶土团。处置：boulder 默认档回 spec/geology-assets.md §15 修订（降 transport/加节理平面切割）后复评，或淘汰 boulder 默认档、只保留 source/seam 生命周期账本规格价值；巨石默认优先 forms/rock。N=1 seed |
| dune systems/dune-dust（coverage） | 不摘；**天空缝缺陷登记** | 天空中央竖直硬缝（左亮右暗直切）+尘粒方块感，盲评光色 2 推翻作者自评 4.0；疑尘墙 slab/天空渐变拼接缺陷，机械门与作者亲眼均漏检。处置：先修硬缝并加「天空横向梯度连续性」机械门后复评；同组 fish 亦不摘（鳐读扁盘、材质地板 2） |
| codevember systems/exact-loop | 不摘 | 只有单图无 bypass/前后对照，机制增量不可盲评；四面板为诊断图非场景画面。升级路径是补 exact-loop 开/关对照或场景级应用帧；本轮新件 der-rod/membrane-topology/portal-gates 同为未盲评 PARTIAL |

复评纪律：geolo/weather/dune 失败结论同受 N 小限制，
复评须换 seed/机位并由真正独立评审执行；升级四项
跨题复核前不宣称普遍成立。

## 10. 2026-12-18 优化轮四线（opt-20261218，汇总入包不打包）

证据在包外 validation/opt-20261218/{blind,iterate,perf,heldout}/
（报告+对照图+盲包，不随包）。四线评审均非真独立（执行者
depth 2/2 不能 spawn 独立评审，降级同人双遍/自盲，盲性只
成立于图↔身份映射）；真 GPU 帧时间全程 UNVERIFIED
（SwiftShader）。**本轮不正式摘任何 PARTIAL**，下表「建议
升级」均为待真独立评审（未读修复报告的 agent/人+匿名包+
量表）确认项，不自动生效。

### §10.1 blind 复盲评（41 图双遍）PARTIAL 处置

| 项 | 处置 | 依据（组内差） |
|---|---|---|
| geolo stone-piece | **保留 PARTIAL，不淘汰** | 新 3.00 vs 旧 3.07、刻面 3.33 vs 3.67，判据未复现；2/3 seed 胜、两遍胜负互反；复评扩 seed≥6+真独立 |
| dune 硬缝子项 / dune 整体 | 子项建议升级 / 整体保留 | 硬切消失（2.2→3.0）；残余竖直梯度带+沙面平、地板 2 |
| weather fog+clear/snow/storm/dusk / front | 建议升级 / **front 保留** | fog 前后 +1.0 修复成立；front 与 rain 命名两遍互换、搁架云墙该机位读不出（front after 仅 +0.2），换机位/加特征后复评 |
| poseidon moderate | **保留 PARTIAL，不淘汰机制** | 与 bypass 同分互混（2.8/2.6），剂量×4.2 像素有差肉眼无名；golden/rough 有效；复评 rough+低机位 |
| 云形 Worley / 泡沫剂量 | 建议升级（机制增量） | +0.4 / +1.0 两遍一致；volumetric-cloud/ocean-gpu 整体 PARTIAL 留（过曝/时序/真 GPU 未验） |
| coverage cloth/factory / fish | 升级确认（与 §9 一致）/ fish 保留 | 地板≥3 两轮一致；鳐身份/材质 2 |
| codevember portal/membrane / der / exact-loop | 建议升级（诊断级增量）/ 保留 / 保留 | 3.75/3.5、3.75/3.25；der 螺旋偏小；exact-loop 无对照。规格级 PARTIAL 不变 |
| deep weather leaf/front / rainbow | 建议升级 / 保留且该帧证据作废 | 3.6/3.2 可读；rainbow 虹不可见与 bypass 近同图，重拍入画机位 |

两遍分歧 |P1−P2| 均值 0.44、缺陷视角系统压分约 0.4，跨遍
绝对分不可比；三处定性分歧（front/rain、moderate/calm/
bypass、geolo 新旧）共同点=增量在像素/强度层不在可命名
特征层，是 PARTIAL 不能摘的判据性证据。

### §10.2 iterate 10 轮（胜轮已入包，输轮勿再试同方向）

> 反例登记（输轮·不叠终版·禁默认）：下表输/平挑战者均淘汰、
> 不进默认参数，登记只为防同方向重探。

胜：云 cumulusFair erosion 0.48→0.55（范围 0.52–0.58，
R2 3.25:2.75）、sunIntensity 默认 10→7（范围 6.5–8 按时段
/EV，R3 3.75:3.00，whiteFrac .227→.174），已落
volumetric-cloud.js/.md；worleyScale 3.0、fog clouds 0.45、
front width 240、foam/ocean 默认经挑战保留。输/平淘汰：
worleyScale 4.2（升覆盖白度）、foamSpread 0.9/foamGain 2.0
（标定吸收像素 no-op）、foamThreshold 0.72（tan 筏变大，
剂量升方向反证、降方向未测）、fog clouds 0.22（蓝天压白
山回归）、sssGain 1.6/lean 0.80（moderate 甲板机位不可
辨）、front width 170（平局，墙宽非杠杆）。结论：泡沫/
front/poseidon 现有暴露旋钮无杠杆，真杠杆在未暴露常数
（ageTone 地板/foamCol 白度/lace 破碎）、frontWallLayout
位置对比审计、rough 低机位/真 lace，登记待排期非胜轮。
weather 7 态命名自盲 7/7（front 低置信+记忆污染可能，
不等于独立达标）。

### §10.3 perf 四热点（建议 7 条已入包）

云 res0.5+steps32 省约 13×/MAD 0.0017、alpha0.15+steps16
再省约 1.9×（volumetric-cloud 分档表已改）；海洋 N128
默认上限/N256 特写、IFFT pass 公式进 draw 账
（ocean-gpu 分档表已改）；weather 雾 overdraw 占 medium
帧约 42%、降级先雾层后粒子（weather-system §9 已改）；
perf-tiers 补 renderScale 0.7 ms −51%/影图减半 SwiftShader
无收益（真机 UNVERIFIED）/构建期 LOD MAD 增量约 0.0005；
pitfalls 新增 gl.finish 假同步+smoothstep 边序反转；
taa-system 补云时序 alpha 旁证量级。未做：真 GPU/TBDR
帧时间、入云飞行拖影、真实古镇三角轴 LOD、海洋真实
光学 N64 MAD、独立盲评。

### §10.4 held-out 泛化（3 新题一稿+VRE 一轮）

盐湖镜面日落 3.30/雨林瀑布 2.90/极光冰原 3.50，质量均
3.23、卓越均 2.97（作者双遍自评通胀 0.2–0.7，绝对分只
作量级；blind 包已备待独立复跑），地板维材质 2.7，
density-gate 极简/雪原两题 edge FAIL 属实。失败模式已入
pitfalls：前景空面、纯色面兜底、skybox 时段冲突（declare
段）、预设名凭记忆、逐 mesh 爆预算（生成段）。缺件登记：
盐盘镜面/瀑布水幕/巨蕨/极光带四件无现成资产，为新题材
泛化真实成本。

## 11. 2026-12-18 结构生成线 A（morphology，PARTIAL）

外部分析指出解析基元系统偏差（规则重复/对称过强/尺度
单一），落地 spec/structure-generation.md（morphology
三级+五类 relationships 可测定义+非均匀 CV 剂量+删结构
+局部优点保留+跨对象七行+投入分配建议 30/25/20/15/10
标注建议非实测）与生成件 systems/morphology（层级节点+
关系约束+非均匀采样+删结构，uniformBaseline 规则解析版
作 before/bypass）。

- 单测 tests/morphology.test.mjs 全过（运行得数）：同种子
  确定性、分离零违规、附着偏移 0、流场相位残差 0、
  baseline CV 全零负对照、删结构账与后代随删。
- 跨题验证（花，与水母差异大）：before 规则解析版
  （等角/等宽/等长/同卷/不删/无流场，petal spacingCV=0、
  widthCV≈0）vs after 结构生成版（petal spacingCV 0.167、
  widthCV 0.237、lengthCV 0.14、curvatureCV 0.23、雄蕊
  spacingCV 0.211、tertiary 删 7/39、分离违规 0、
  tangentAngleMax 58.2°、thicknessRatioMax 0.9），同组织
  结构/同机位/同色/同光，CPU 软件光栅 flat shading，
  图与量测在 validation/morphology-20261218/cross
  （未随包）。亲眼：左版瓣等宽等角、花药等距成环；
  右版瓣宽窄/角度/高度参差、一瓣外翻、萼片长短不一、
  花药成簇且有缺失。局限如实：ribbon 参考投影非薄膜
  离散化、瓣缘褶读作深色斑、无透射材质、单种子单机位、
  未独立盲评——只证明组织层剂量在画面可指认，不证明
  效果增益或剂量带最优。真实 GPU UNVERIFIED。
- 构造中实证一坑：环布局子件与父切向直接混合方位
  不对称（远侧瓣 87.5°），改仰角插值后 ≤58.2°，
  已入 spec/structure-generation.md §2.3 与 pitfalls §4。
- PARTIAL 保留：剂量带 tuned 未跨题标定（仅花一题+
  水母规格示例未实渲）、五关系在岩/建筑等无流场对象
  的取舍未验证、删结构剂量 18% 未探峰。升级条件：
  ≥2 新题 held-out 一稿用 morphology 承载主体+独立
  盲评对照 uniformBaseline。

## 12. 2026-12-18 Autonomous8 八题自主诊断（机制改进登记）

八题（热泉/峡谷/温室/熔岩/红杉/冰洞/梯田/科考站）
四组双评审盲评 quality 均分：A 无技能一稿 2.76、
B 有技能一稿 2.93（胜 A 5/8）、C B+自主诊断两轮
3.07、D A+等预算修正 2.95。证据在包外
validation/autonomous8-20261218/（unblinded.json +
各题 log.md，未随包）。顺序效应污染如各 log 声明
（同 agent 先验、B/C 受益 A/D 失败经验），增益口径
打折，不作技能增益定数。

本轮失败模式→机制改进（已入包，未打包，效果待
held-out 新题验证，不宣称已涨分）：

- T7 B 前景巨面占半幅回退、T4 B 机位埋坡：form 门
  前景无细节巨面门（低横向梯度后缀 ≥0.35 FAIL，
  32 图校准恰抓 T7B/C+T4B）+ hero 占幅带必填 +
  perf camera 埋坡/主体可见率硬门。
- T3 tri 超支 1.74M、T5 资产放大 36m 碎片：perf
  declaredBudget 硬门 + verify declare 预算交叉核 +
  assets[] 尺度 sanity（0.4–2.5x）/单资产预算门。
- T7 C 两轮误诊（无前景地面露天空盒误判机位）：
  VRE §4 构图症状根因序（地面/天空盒边界→埋坡/
  可见率→前景占幅→才动机位，同症状换机制类）。
- T1 烟羽黑气球 alpha 饱和：累积 A≤0.85 上限，
  particle smoke 预设钳制 + thickness-volume smoke
  slab 缩放，均报告不静默。

## 13. 2026-12-18 Search8 候选搜索（机制验证登记）

8 旧题（同 Autonomous8，基线冻结 C）× E 机位/F 参数/
G 联合/H 结构重设计/I 等预算常规迭代，48 图（含 C）
两遍换序盲评（同 agent 非真独立，0.25 步进；盲评 C
2.92/2.77 vs 双评审冻结 3.07/2.94，标尺差 −0.15，
绝对分不跨口径比）。质量/卓越均分：E 3.09/2.97、
F 2.95/2.80、G 3.09/2.97、H 3.31/3.22、I 3.06/2.94；
逐题最佳 H 6/8、E 2/8；H 胜盲评 C 6/8（2 平）、
最低 3.00。建议目标判定：质量 ≥3.50 未达（最佳组 H
3.31、逐题 oracle 3.38）、卓越 ≥3.30 未达（H 3.22、
oracle 3.34 仅 oracle 达）、最低 ≥2.80 仅 H/oracle 达、
胜 C ≥6/8 仅 H 达、严重回退（<盲评 C−0.3）0 达
（对冻结 C 计 F/I 在 T8 各 1 例）、§9 首选命中
（regret≤0.15）7/8 达（旧题同 agent，不引用为能力）、
相对 I 增益 ≥+0.30 未达（H +0.25、首选 +0.28，
仅 oracle +0.31）。成本：成功渲染 246 帧 + 失败约 54
尝试，token UNVERIFIED。证据包外
validation/search8-20261218/（report.md + blind/ +
grid-cefghi.png，未随包）。机制入包
spec/search-protocol.md（四组轴/结构硬缺陷触发须 H/
§9 前置门/选优门防漂移/预算口径），未打包；
泛化须 held-out 新题双 fresh judge 复验。

## 14. 2026-12-18 Canopy 多机位+性能+representation 规格整合（任务3）

红杉 route C v5（representation4 冻结骨架，场景构建未动，
只加机位/风场开关/测量 pass）五机位实测（平视/仰视/逆光/
近景/横移 5 帧序列，960×540 SwiftShader，真 GPU
UNVERIFIED），证据包外
validation/canopy-20261218/multicam-spec/（report.md、
grid-multicam.png、grid-lateral.png、逐机位 json）。
亲眼判：默认仰角机位藏病灶——平视地面空场占下半幅、
逆光叶幕无透射亮边（身份光学不成立）、仰视/近景喷雾卡
平面剪影；横移帧差 MAD 16.7→16.0 平滑、无 popping。
性能账（measured，口径 spec/object-analysis.md §6.2、
锚 spec/perf-tiers.md §7.1）：主帧 139 draw/139,782 tri，
three r160 info 不含影图（影图后 reset，源码核实），
影图 1 光 2048²/casters 115/caster 三角上界 100,494，
全 pass draw 上界 ≈254；alphaTest 卡提交 2.68–6.18 层、
丢弃率 66–73%，blend 0.40–1.79 层；LOD 对象 0，
>35m 实例三角占 89% 全量提交、实例整集包围球使剔除
近乎无效；原场景无风场，加 sway 位移可见（MAD 0.47）
但 SwiftShader 帧时代理 +58%~+178% 未收敛不作结论。
规格整合（不建重复流程）：representation 六字段
（formation/scales/relationships/visual_identity/
assets/verification）映射进 spec/object-analysis.md §6
（八步/五组/四关落点唯一）+ §6.1 多机位五视图验收 +
§6.2 性能账口径；spec/spec-templates.md WorldSpec 新增
representation 骨架与 subjectSpec 指认；
spec/representation-routes.md 加落点指针；SKILL.md
object-analysis 行同步。效果（五视图是否抬质量）未做
同题对照，UNVERIFIED，不宣称增益；待 held-out 新题以
五视图 FAIL 检出率/修复后盲评验证。未打包。

## 15. 2026-12-18 Representation4 + Canopy6（执行原则沉淀）

Representation4 四题五路线双评审（轮内配对，旧题、
同模型族，绝对分不跨轮）：A 冻结 2.96、B 真实结构
3.85、C 多尺度 3.91、D 参考驱动 3.54、E 混合资产
3.84。原则：优先真实结构与多尺度构造；参考纠先验
不保分、须并入 B/C 骨架；资产补表面不补结构、带
掩膜/物种/明度三账。负向：D 冰洞最低 3.20、E 平铺
反噬与物种错位。机制 spec/representation-routes.md。
Canopy6 红杉冻结 C：A 3.95、D 透射 4.15、E 光束联动
4.05、F=D+E 4.25/卓越 4.05；B 多尺度枝条 tri +68%
只 +0.05、C 分层负空间输轮，均反例登记不叠终版。
原则：空隙先行、透光联动（一场三用）、控制几何投入
（零几何的透射/联动最值）。泛化四题机制版 3.45 对
团块冠 2.70（成本不对称，未做等三角对照，不宣称纯
机制增益）。机制 spec/canopy-system.md。真 GPU
UNVERIFIED，未打包。

## 16. 2026-12-18 Ground6 地面与接触（PARTIAL）

雨林溪谷 A 3.50 → B 地表 3.60 / C 接触 3.55 /
D 湿带 3.55 / E 散布 3.70 / F 组合 3.80（+0.30 压线，
评审误差带内不宣称稳过），tri +2.91%、draw 166→241
（接触贴片成本，待合并）。跨题：新题极地 +0.40、
峡谷 +0.55（平均 +0.48，2/2 胜，泛化信号）；
Regression 银杏 +0.55、废墟花园 −0.30（严重回退，
剂量过强读脏，败绩保留未调参掩盖）——验收目标
「严重回退 0」未达，整体 PARTIAL。机制
spec/ground-contact-system.md + systems/environment-field；
泛化三组台账包外、Held-out 题名不入包；真 GPU 样例
备好无设备 BLOCKED。未打包。

四轮执行原则汇总落点：spec/scene-representation.md
（Autonomous8 等预算对照 §7、Search8 结构优先 §6、
Representation4 结构/多尺度优先 §1–§2、Canopy 空隙
先行 §5–§6、Ground6 模板 §9）。单题经验未固化为
全局阈值，未验证项如上保留。

## 17. 2026-12-18 Zicore/swash 吸收（PARTIAL）

只读研究（未运行其代码），MIT 机制提炼原创重写：
systems/swash-system（C 交错网格浅水面水深干湿+前向后向+
松弛带双涌浪+泡沫半拉格朗日输运+沙湿度凝聚 Culmann 壁高
滑塌+MPM 床载+体积精确工具），规格 spec/swash-system.md。
单测 23/23（静水不漂移/封闭域体积守恒<1%/爬滩推进/
干堆停积湿堆更陡/工具体积±1%/CFL 慢动作封顶），实渲对照
validation/swash-20261218（未随包）。未做：前锋面重建、
detail 细部、transit 账本、石周冲刷、rills、泡沫 lace
气泡光学、缓坡远海场、模拟驱动音频。未独立盲评，
真 GPU UNVERIFIED，未打包。

### §17 续：2026-12-18 swash 深入轮（PARTIAL 收窄）

八项未做全部升级、无整项淘汰（淘汰错误路线：强海绵/amp-phase
插值/Jacobian 泡沫/f16 状态累积/平滑 h 面前锋，均实测证伪）：
systems/swash-detail（前锋重建/detail bank/transit/石周冲刷/
rills，单测 64/64）、systems/swash-foam-sea（泡沫双相位 lace+
KM 气泡光学/缓坡远海场，69/69）、systems/swash-audio（8 扇区
模拟驱动音频，51/51，听感 UNVERIFIED 无真实录音目标表）。
规格 spec/swash-system.md §9–§11。盲评（同模型单评审强制
二选一）：detail/foam 各 3.0 胜 bypass 2.5，sea field 2.5 输
bypass 3.0（视觉收益未成立，机制账成立）。全量 tests 60 份
158 项全绿、drift PASS。512m 全域缓坡未实测，真 GPU
UNVERIFIED，未打包。

## 18. 2026-12-18 tsubunova 粒子吸收（PARTIAL）

只读深研（未运行其代码），MIT 原理提炼原创重写：
systems/particle-fx（解析运动十二族+力场扰动从出生重积分
scrub 一致+地面/球扫掠碰撞+8 段 ribbon+PIC-lite 气体压力
投影+5 通道曲线/单父事件链/6 旋钮变换+桶排序/距离 LOD/
足迹扩散/硬预算/质量指标），规格 spec/particles-and-post.md
§1.9。覆盖母集団 63 项：implemented+verified 30、adapted 9、
spec-only PARTIAL 12（网格 BVH 碰撞/体积雾受光/flipbook 与
FLX2 烘焙/跨引擎打包/horizon 透镜/曲面运动等，各有阻塞与
关闭检查）、rejected 9（240 部件内容表/图案库/编辑器层等）、
unverified 3。单测 tests/particle-fx.test.mjs 79 项（解析真值/
守恒/brute-force/碰撞无穿透/PIC 散度下降/seek 逐位确定）。
实渲 SwiftShader check/bypass（noforce 穿地、nogas 暖色占比
.029→.012）+ held-out 霜冻新星（首版暴露 arc 同龄实心刃与
气体饱和气球，修错峰+alpha cap 后成立），证据图未随包。
drift-check --strict PASS，全量 tests 61 份全绿。真 GPU 帧
时间 UNVERIFIED，未独立盲评，未打包。
- GeoloJS 全仓复查（2026-12-18，v0.4.0 MIT 只读）：遗漏增量原创补入 stone-piece（通道流/安全圆化/埋面剔除/门控凸包/开运算/三材料分区/lamina·pore 数据/menhir·field·talus·toolMarks），单测 62 pass；扩 seed 盲评 8 seed 新 3.20>旧 rock 2.80、8/8 胜，单评审且色温可辨认、盲性不完全，PARTIAL 不摘（validation/geolo-review-20261218/）。
