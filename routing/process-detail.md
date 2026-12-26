# 流程明细：路由 / 规格 / 生成 / 反馈审计 / 修正协议 / 引擎分层 / 全流程链

spec/routing-index.md 的明细：流程各段的完整规则与全流程链总览表。执行某一段前读这里对应节，再读该段点名的 spec。节号沿 SKILL.md §0–9，缺号段（declare、多候选、渲染质量链）在 SKILL.md 本体；文中 §8 指路由索引的题材路由表。

## 0. 路由（先判形态，再开工）

- 档位+原型同一步定：Lite（小改/探路/预览，单候选、跳独立评审须声明）/ Standard（默认，3 候选全流程）/ Pro（交付/对比/hero 材质，3–5 候选+关键机制配对比较）；升档触发与档位×原型矩阵见 spec/routing.md「执行档位」。
- 原型：空间复原 / 可玩世界 / 风格影片 / 系统模拟 / 音视频分析 / 静态 / 研究型（矩阵见 spec/routing.md）。
- 启用表：见 spec/routing.md「启用阶段表」逐原型列明 11 段+1.5/1.6 段的启用/不适用；画面类路由后先做 1.5 段视觉设计（Lite 1 案声明/Standard 3 案/Pro 3–5 案，spec/visual-design.md），再做 1.6 段主体结构研究步 1–5 产对象规格，然后 declare；静态关时钟；研究型只留规格/IR/审计（画面段不适用，非跳过）；交互固定步模拟；影片 renderAt(t)；音频主导双时钟映射。适用段跳过须声明并降 PARTIAL。
- 题材→形式→资产：查 spec/routing.md 与 §8 路由表，优先组装 adapters/threejs/ 已验证资产（索引 catalog/asset-index.md），不从零发明。主体一律先走 spec/object-analysis.md 1.6 段八步（主体识别→真实对象结构研究→视觉身份特征提取→大/中/小尺度分解→逐结构选择数学表示→主体独立原型→参考图对照→完整场景组装，沉淀为生成后收尾），对象规格五组字段落盘、选型记录写入 declare assetRoute；熟悉题材可缩研究深度但四关不撤；专项机制满足沉淀条件时提炼为通用生成件，不留写死题材值的死代码。
- 开工四要素缺一不开工：Outcome / Constraints / Verification / Stop。

## 1. 规格 WorldSpec

动手前落盘规格，至少含：实体、空间（米制/坐标系）、时间、规则、风格、镜头、声音、验收。模板 spec/spec-templates.md。

- 生产规格 = 愿望 + 测量工具 + gate + 失败判据 + 成本记录；只有形容词的是愿望规格，必须补齐。
- 定一个可量化不变量作收敛锚（弧顶占比、主体占比、净空距离），写明测量方法。
- 风格用 StyleRecipe：身份/机制检索分面（material/light/movement/camera/mood/scale/colour）/构造槽位/keep-change/诊断帧；检索只用机制词，最多 3 候选。风格题锁骨架放画风。
- 对象规格先行：1.6 段对象规格（silhouette/结构层/附属结构/材质/光照，spec/object-analysis.md §2）是主体规格本体，declare 以 subjectSpec 指认；数值靶先行：declare 块落盘光色/曝光/色板数值靶+性能预算档+conceptId/subjectBudget/assetRoute（流程链第 2 段，字段定义 spec/visual-design.md §4）；主体优先预算起始 50/20/15/10/5（主体/光照材质/环境/动态/装饰）按任务类型调表，偏离声明理由；常量带单位与来源分级 measured/derived/estimated/tuned/artistic。

## 3. 生成

- 地形、群落、水岸、建筑接地等场景按 spec/scene-representation.md 先落实形成机制、尺度和对象关系。灰模认不出题材时先查机位与结构。参考纠正比例和关系，材质补表面。林地先查林窗与背景遮挡，见 spec/vegetation-and-forms.md §38。

- 程序化 DSL 基元（box/rod/ball/beam/arch/egg/ring）收集后实例化或按材质合并；模板锁比例、随机小扰动；材质采样锚定局部坐标+稳定 part ID，禁止世界坐标采样。
- 资产优先：材质/函数/形体/系统件从 adapters/threejs/ 组装（精确度标签 @exact/@bound/@approx，失败模式见各 .md）；新写部分声明理由。
- 混合体声明：哪些程序化、哪些生成资产/外部素材/真实数据，逐项列来源；外部供资产时模型角色不可证，归因打折。
- 降级只降采样/探针/阴影/分辨率，不降世界真实性；写明降级顺序与预算表。移动端分档另查 spec/mobile-tbdr.md。
- 灰模形体门见流程链第 3 段，即四关的轮廓关+结构关（spec/object-analysis.md §4）：单色灰模判形态姿态、中性光简单材质判内外结构真实存在，FAIL 回 1.6 段、禁粒子/Bloom/发光/配角补偿；材质关在结构关后（段 6）。材质 repeat 须 surfaceMeters 按 tileMeters 反推、禁止猜。
- 形体表示先声明再生成：有机主体走 spec/geometry-theory.md 的 SDF 隐式融合/离散微分几何路线（smooth-min 交界圆角、余切拉普拉斯/曲率/Taubin、B 样条剖面+平行移动标架、QEM 自动 LOD、形状描述子审计），部件拼装只作配角/机械件。

## 5. 反馈审计

### 5.1 机制审计
- check/bypass：每个关键机制有成立判据与只移除该机制的对照帧；代理指标：净空、事件可见性、音画同步、循环接缝、重复渲染哈希、不变量测试。
- 审计脚手架强制：报告 PASS 前逐项执行 spec/audit-checklist.md 八项并在 log 报数值，未做项结论只能 PARTIAL。审计对象用真值（实际外缘/可见性实测/全集排除/keep 回扣/随机避让/恒等式清单），构造恒等式不算测量，代理量偷换即 FAIL。

### 5.2 连续性与空间
- 全状态向量连续性：段边界与循环接缝查全部状态量（位置/朝向/光照/太阳/窗光）左右极限，取模恒等式不算审计；事件型阶跃（信号灯等）在 spec 声明，不与连续量混查。
- 附着/碰撞：吊装物须有支撑、占用互斥、路径不穿插；空间关系清单：水面-地形高程、梁柱支撑间隙、阴影相机覆盖、相机扫掠碰撞、基座高程对齐、判定带与视觉标记一致。
- 可见性声明须有结构支撑或截图证据，门框+黑平面不算隧道。

### 5.3 规格与声明纪律
- 规格-代码漂移核对扫 spec 全文数值与几何实际尺寸；漂移先改规格或代码并记日志；spec 与 log 口径一致。
- 内容完整性清单回扣 prompt 原文逐项勾选；机制替换入 change 栏；不变量超界不许改口径，走修正轮或声明降级；确定性声明写明范围。
- 参考映射：逐帧构图锚点投影复算、每帧可达机位或声明不复现、world bbox 与 spec 比对、spec 内部一致性。
- draw call 逐 mesh 计数或明示不估，禁止系统性低估。

### 5.4 视觉门（数值审计不代替看图）
- 交付前 headless 截图亲眼看首帧与诊断帧，五维自评（hook/构图/光色/材质/运动）；空画面/全黑/主体不可读直接 FAIL。
- 可执行门：tools/frame-gate.mjs（主色占比>0.65 或中心亮度 SD<8 判空、暗像素占比>0.50 判全黑，18 张实拍校准零误杀；近白只 WARN；光照四维审计 `--scene night|bright`+`--ground-roi/--expect-reflection` 查中间调饥饿/洗白/平涂/地面反光代理，declare lighting4 块，spec/render-quality.md §5，PARTIAL n=3 校准）；tools/pixel-assert.mjs（暗/过曝/主体/色板断言，负对照须 FAIL）；tools/subject-separation-gate.mjs（主体分离地板门，declare subjectBox 声明框真判占幅/有效分离/ΔE/轮廓，无框 verify 记 UNVERIFIED/PARTIAL）。分离门测分得开/够大，不测轮廓可命名与遮挡，PASS 不代替看图。
- 作者评审分离：评审只看规格与产物；分维度评分不取平均掩盖短板；critic MAJOR 计数停机（0 MAJOR 或轮次上限）。
- 判优与判错分离：五维质量量表判够不够好、卓越量表（惊艳/宣传图表现力/构图设计感/材质辨识度/第一眼停留，spec/score-loop.md §8）判值不值得停，两表并列不合并；机械门（density/frame/pixel）只判错，PASS≠优秀。
- 机械门禁与像素/帧门顺序见流程链第 7/8 段；测量/推导/近似/搜索调参/循环作弊分开标注，未验证逐条 BLOCKED/UNVERIFIED。

## 6. 修正协议

- 根据诊断选择改动层。机位能解决遮挡时先换机位；多个机位仍读不出主体时回到结构设计。只有确认参数生效且有可见差异才扩大搜索。保留原帧和等预算对照，遵守原有轮次与停机条件。

- 每轮只改一个机制变量；改动前留回滚点；keep/change 限定改动面；逐轮日志：假设→改动→验证→去留。
- 画面类修正走 VRE 回环（spec/visual-reverse-engineering.md）：目标/当前同模板分解→差异清单（可观察差异/初步归因/验证方法）→竞争假设单变量实验淘汰→成立才合入→知识五级登记（已验证正向/负向/特定题有效/未验证猜测/条件组合，条件结论不摘条件推广）；禁跳过假设直接改最终版，负空间差异先查布局投影（spec/visual-design.md §6、spec/object-analysis.md §4），曲面差异先查 systems/surface-quality 六项诊断。
- 多候选两级常态化（1.5 段概念级选方向+第 4/9 段变体级选微调）：筛选挑上限，不冒充整体变强；选优后只修 FAIL 项，不开启单题多轮深挖冒充一稿；变体全灭或判平庸回概念级换输案。
- 停机三选一与成本账本见流程链第 11 段；禁止脱离预算谈效果。

## 7. 先验外化（详见 spec/prior-externalization.md）

域收敛+属性测试兜底时，先验外化为已验证代码库：检索组装带标签资产、依赖闭包打包、文档-代码漂移机器检查（tools/drift-check.mjs）、像素断言+负对照、计数即校验、信任梯度（模型越强脚手架越薄、宿主验证不撤）、held-out 防过拟合、约束机器即 benchmark（预算做成物理定律，分母无从偷换）。

## 9. 引擎分层（引擎无关）

- **规格层 spec/**：流程、路由、审计、数值靶、材质/光照参数表——与引擎无关，C++/Java/C#/Unity/Unreal/Three.js 通用，先读这层。
- **目录层 catalog/**：资产索引、44 类材质目录（PBR 参数/贴图规格/匹配词，参数可直接抄进任何引擎的材质系统）、资产证据档案与单测覆盖清单。
- **适配层 adapters/**：参考实现。当前只有 adapters/threejs/（THREE 由调用方注入，纯函数核可单测）；移植到其他引擎时按 spec/engine-adapter.md 接口规格+catalog 参数表重写生成件，保留纯函数核逻辑（噪声/密度/散布/标定公式与语言无关），只换几何/材质/纹理 API；MAGE 无资料未适配，待填实区见该文件 §6。
- **工具层 tools/**：10 件必备门——tools/prompt-fidelity-gate.mjs（prompt 保真门，段 2 declare 清单+三声明、段 8 复核，spec/validation-protocol.md §15）、tools/material-floor-gate.mjs（材质地板门）、tools/score-calibration-gate.mjs（自评校准硬门）、tools/subject-separation-gate.mjs（主体分离门，已接入 verify L1；declare 写 subjectBox:[x0,y0,x1,y1] 归一化紧贴主体，无框记 UNVERIFIED/PARTIAL）、tools/verify.mjs（验证通路单一入口，spec/verification-pipeline.md）、tools/first-draft-gate.mjs（一稿门禁 target/form/lint/perf/candidates）、tools/frame-gate.mjs、tools/pixel-assert.mjs、tools/density-gate.mjs、tools/drift-check.mjs；零依赖 Node，输入截图 PNG 与文档，与渲染引擎无关。
- **测试层 tests/**：纯函数核单测，零外部依赖；需宿主引擎的几何测试在各适配层内自备。

## 全流程链总览（路由先定适用阶段；启用段顺序不可跳，细节指针各 spec）

适用阶段由第 1 段路由按原型矩阵判定（spec/routing.md「启用阶段表」）：画面生成类（空间复原/可玩世界/风格影片/静态场景）启用 1、1.5、1.6、2–11 全段；研究型只启用 1 路由、2 declare（数值靶/预算改为数据口径）、规格/IR、审计与 11 停机/报告，1.5 视觉设计/1.6 主体结构研究/3 灰模/4 多候选/5 生成组装/6 渲染质量/8 像素帧门为不适用（不是跳过）；工具/评测层启用路由/规格/IR/机械门禁/独立评审/停机，1.5 视觉设计/1.6 主体结构研究/灰模/渲染/像素门不适用；系统模拟/音视频按矩阵启用时钟与反馈段、画面段按是否有画面产物判定。每段开工前先过 spec/pitfalls.md 对应检查点（踩坑清单，命中即按其处置，不靠记忆）。执行者三类不混：机械门只判可测项、亲眼判画面、独立评审判优劣；机械 PASS 不代替看图，自评不代替独立评审，机械门判错不判优（卓越量表 spec/score-loop.md §8，density 高≠优秀）。VRE 不是新段编号：它是段 9 评审（产差异清单）与段 10 只修 FAIL（假设实验+知识登记）的执行方法与回环，1.5/1.6/3/6 段按需调用同一五阶段，深度随 Lite/Standard/Pro 分档（spec/visual-reverse-engineering.md §0）。

| 段 | 输入 | 输出 | 约束 | 判据 | FAIL 怎么办 | 执行者 |
|---|---|---|---|---|---|---|
| 1 路由 | 题材/意图 | 档位+原型+启用表+资产清单+trigger plan（批量/对比测试开跑前过 tools/verify.mjs trigger 预检，软件2D/零组装只能标 skill-heuristics-lite，spec/validation-protocol.md §14.6；trigger plan 带 specLoad 装载预算：core 按原型必读/primary 题材主 spec/onDemand 按需分层+逐份字节+档位上限，超预算或必读缺失 FAIL、无 specLoad 封顶 PARTIAL，§14.7） | 先判形态再开工；四要素缺一不开工；批量成本超预算减题数不降单题档位 | spec/routing.md 原型矩阵命中、资产查 catalog/asset-index.md | 回查路由表换形式/资产，不临场发明 | 亲眼（查表） |
| 1.5 视觉设计 | 路由产出+题材（有参考先查 spec/visual-reference-library.md） | 概念方案集+选优记录+胜案（输案留档） | 路由后、declare 前；六维至少三维真不同（主体尺度/机位/结构/数量/风格/核心技术），同骨架换光色是段 4 变体不算概念案；spec/visual-design.md | 每案六字段齐（体验一句话/主角/构图机位/视觉机制/技术拆解/潜力判据）；概念量表五维选优，判者声明（独立评审默认，亲眼判须声明降级） | 同质凑数重定案；全灭回本段换输案，不原地深挖 | 独立评审（或亲眼声明） |
| 1.6 主体结构研究 | 1.5 胜案（主角/核心技术）+真实对象/参考 | 对象规格（silhouette/结构层/附属结构/材质/光照五组，spec/object-analysis.md §2）+身份特征清单+逐结构表示选型；研究期步 1–5 在 declare 前，原型期步 6–7 在段 3、步 8 即段 5 | 先研究真实结构再生成；熟悉题材可缩研究深度，五组字段与四关对 hero 主体不撤；选型汇总进 declare assetRoute | 五组字段齐、身份签名非形容词、部件非球/锥/盒团块、尺度大/中/小带来源分级 | 回步 2 补结构研究；身份靠发光/颜色撑回 1.5 段 | 亲眼（查真实结构/参考） |
| 2 declare 数值靶/预算 | 参考图或起始带 | declare 块：光色/曝光/色板靶+性能预算档+不变量+conceptId/subjectBudget 主体优先份额/assetRoute 路线声明（spec/visual-design.md §4、spec/visual-reference-library.md §5）+prompt 保真清单 items（身份/数量/硬约束/场景身份/交互逐条回扣 prompt 原文）与 representation 表示默认（空间类默认 3d/isometric/perspective、平面须 styleReason、2d 域明示 domain 豁免）/densityBudget 密度预算（主体内密度 vs 背景均匀撒点+负空间占幅靶）/hud 纪律（禁 generic-black-label）三声明（spec/validation-protocol.md §15，段 8 以 tools/prompt-fidelity-gate.mjs 复核） | 有参考先 tools/first-draft-gate.mjs target 采样抄靶，禁凭印象；数字只能被 check 证据移动 | 靶值落盘、预算档+数值顶声明（默认 desktop 三角1.5M/draw300，declare 顶是硬顶）+前景占幅/资产尺度/机位三账、spec/first-draft-protocol.md | 补采样/补声明，不进下一段 | 机械门采样+亲眼定靶 |
| 3 灰模形体门（轮廓关+结构关） | declare+IR+对象规格 | 主体独立原型灰模帧+中性光结构帧（步 6）+参考图对照记录（步 7） | 材质/纹理/粒子/Bloom/发光之前；形体表示法先声明（spec/geometry-theory.md）；四关定义 spec/object-analysis.md §4 | 亲眼依次判：①轮廓关单色灰模纯背景剪影可命名/姿态不对称成立；②结构关中性光简单材质下外膜/内层/边缘/内部组织与附属结构逐件真实存在，禁简单几何代替重要组织；再配角非团块/纵深三层；机械查灰模帧在场+特效开关声明+form 主角 bbox/占幅带必填+前景无细节巨面门（低梯度后缀≥0.35 FAIL，代理不代替看图） | FAIL 回 1.6 段改结构/换表示，禁纹理/粒子/Bloom/配角补偿；主体两轮未过回 1.5 段换概念案 | 亲眼+机械门 |
| 4 多候选（变体级） | 灰模通过的骨架（概念胜案） | 候选变体轴（Standard 3 / Lite 1 / Pro 3–5，光色×构图至少一维真不同） | 灰模门后、材质细化前定变体；与 1.5 段概念级两级并存（概念选方向、变体选微调）；spec/multi-candidate.md、spec/search-protocol.md | 变体真不同、量表与地板维预声明 | 变体同质化则重定轴；全灭回 1.5 段换输案，不凑数不深挖 | 亲眼定轴 |
| 5 生成组装（步 8 完整场景组装） | IR+候选轴+资产+过两关的主体原型 | 可运行产物（逐候选出帧） | 原型过轮廓/结构关+参考图对照后才组装配角环境；资产优先组装（§8 路由表）；种子流独立；降级只降采样不降真实性；材质扩展查 spec/material-extensions.md、显式 API 映射查 spec/explicit-api.md | 产物可运行、混合体来源逐项声明；组装中发现主体结构问题回步 6 不就地打补丁 | 换已验证资产或声明新写理由，不硬凑 | 亲眼组装 |
| 6 渲染质量链（材质关+信息保留关） | 产物帧+前两关 PASS 记录+重要形体清单 | 达标帧+保留关记录 | 结构关过后才查材质：透射/反射/粗糙度/光照/颜色/细节对对象规格登记（spec/object-analysis.md §4 关 3），特效此时才准叠加且叠加后轮廓仍可读；各候选达到同等的目标完成度后再评审，按 spec/render-quality.md 质量链逐项核，色彩管理链查 spec/color-management.md，移动端查 spec/mobile-tbdr.md 带宽/分档；收尾过关 4 信息保留关：灰模（诊断 02）可见的重要形体在最终帧（10）仍可指认才 PASS，FAIL 用诊断模式逐层定位（spec/diagnostic-views.md、systems/diagnostic-views）回材质/光照/合成层修、不回结构 | §8 路由表对应 spec 的可测判据+身份光学条目可指认+重要形体逐件保留勾选 | 按病灶回对应 spec 修机制，一轮一变量；不许改结构迁就材质、不许特效掩盖结构 FAIL、保留 FAIL 不许回结构加形体补偿 | 亲眼+机械门 |
| 7 机械门禁 lint/perf | 代码+场景计数 | lint/perf 报告 | 交付前必跑；改门禁规则后跑 lint --self-test 负对照 | tools/first-draft-gate.mjs lint 无吞代码/计数器只在注释，perf 不超预算档/declare 顶、资产尺度 0.4–2.5x、机位不埋坡且主体可见率达标（声明了就判，超限 OVER 禁交付） | 修代码/降采样降级，不改预算口径 | 机械门 |
| 8 像素/帧门 | 诊断帧截图 | frame/pixel/density/separation 报告 | 负对照须 FAIL 才算门有效 | tools/frame-gate.mjs、tools/pixel-assert.mjs、tools/density-gate.mjs、tools/subject-separation-gate.mjs（declared 框真判、无框 UNVERIFIED）、tools/prompt-fidelity-gate.mjs（保真清单/表示默认/密度负空间/HUD 纪律/composition 主体占幅靶+大平面盘点+背景语境，违硬约束/身份缺失/数量不符/场景身份错/空白大面 FAIL、unverified PARTIAL，spec/validation-protocol.md §15）与材质/校准三声明门经 tools/verify.mjs L1 聚合全过（显式 --fidelity/--material/--calibration 或 declare JSON 对应段，无输入 UNVERIFIED 不假 PASS）+组装率/检索账 assembly-ledger 对账（adaptersUsed×entry import、specsRead 真实文件）且亲眼看帧 | 回第 5/6 段修画面，不调阈值过关 | 机械门+亲眼 |
| 9 独立评审选优 | 候选帧+规格 | 五维质量+地板维+五维卓越（并列不合并）评分、胜者 | 评审只看规格与产物，档位要求以 spec/routing.md 为准。正式选优逐候选提交至少两名独立评审的原始盲评分，同批匿名含标尺锚样本并报告分歧。跨轮只用轮内配对与锚校正（spec/validation-protocol.md §10）。分维不取平均掩盖短板；卓越量表 spec/score-loop.md §8，机械 PASS 不冒充优秀；评审同时产 VRE 差异清单（目标/当前同模板分解+诊断十模式，spec/visual-reverse-engineering.md §1–§3），FAIL 项落成可观察差异行带初步归因与验证方法，不只给分数 | 地板维过门、tools/first-draft-gate.mjs candidates 增益账诚实、差异行三件套齐 | 无胜者回第 4 段重定变体轴；质量过门但卓越判「正确但平庸」回 1.5 段换概念 | 独立评审 |
| 10 只修 FAIL | 评审 FAIL 项+VRE 差异清单 | 修正版+知识五级登记 | VRE 回环执行（spec/visual-reverse-engineering.md §4/§5）：每差异先生成竞争假设 A/B/C/D、单变量实验淘汰错误假设，禁直接改最终版碰运气；构图症状改机位前先查地面/天空盒边界→埋坡/可见率→前景占幅，同症状一轮无效下一轮换机制类；成立改动才合入，keep/change 限定改动面；一轮一机制变量；改动前留回滚点 | FAIL 项逐项复验、差异行状态更新附复核帧、知识按五级登记、spec/audit-checklist.md 八项报数值 | 同项两轮无提升转停机归因（假设全灭回 1.6 段、方向性差异回 1.5 段） | 亲眼+机械门复验 |
| 11 停机/报告 | 全程账本 | 结论+成本账+未验证清单 | 停机三选一：达标/连续两轮无提升/预算耗尽 | 瓶颈归因（先验还是机制）、BLOCKED/UNVERIFIED 逐条列 | 不达标如实报，不缩分母不改口径 | 独立评审终判+亲眼报告 |

