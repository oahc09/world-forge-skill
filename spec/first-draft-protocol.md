# 一稿协议：多候选 / 参考数值靶 / 形体先行 / 机械门禁 / 性能预算（2026-12-16 反思落地）

> 病灶（反思总结 2026-12-16）：12 题 skill 3.78 vs Astra 4.47，剩余差距约六成审美/形体先验、四成流程执行，渲染理论缺失接近零。单题深挖 v20 后每轮 +0.0–0.1、三角涨到 4M；新题一稿曾 2.70（中性过冲）。本协议把五项优化从"建议"升为**开工顺序与硬门**：顺序错了不许进下一段。工具：`tools/first-draft-gate.mjs`（lint/target/form/perf/candidates 五子命令，零依赖）。

## 0. 开工顺序（不可跳段）

```
路由 → 1.5 视觉设计（概念 A/B/C 选方向，spec/visual-design.md）
→ 1.6 主体结构研究步 1–5（真实结构/身份/尺度/逐结构选表示，
产对象规格，spec/object-analysis.md）
→ declare 数值靶+性能预算+主体预算 → 主体独立原型过轮廓关+结构关
（形体灰模门，含主体独立门）+参考图对照 → 定变体轴（光色/构图）
→ 组装 3 个候选并逐个过材质关与信息保留关 → 候选截图与机械门
→ 独立评审选优（质量+卓越双量表） → 只修 FAIL → 复验 → 交付
```

- 任一段 FAIL：回该段修，不许靠后面段补偿（形体团块不许靠纹理救、结构缺失不许靠粒子/Bloom/发光救、配色过冲不许靠后期饱和救、主体不成立不许靠配角环境救、方向错不许靠变体筛选救——变体全灭或卓越判平庸回 1.5 段换概念输案；四关 FAIL 回 1.6 段，spec/object-analysis.md §4）。
- declare 必跑项（§10–§13 教训回填，缺一不许进灰模门）：① ambient 阴影墙分档预估+逐候选光色定档（黄昏候选升一档）；② hero 色唯一预声明（单体/系列）+对计划全部材质类跑 `heroColorClearance`；③ 色空间判据（albedo 线性合成、写 canvas 只编码一次）+hero hex 填染色后实测色非名义色；④ 计划类目 `saturationAudit`（带实际染色/targetColor/desaturate），配角压饱和用 `opts.desaturate`、目标色用 `opts.targetColor`（旧 `opts.color` 是乘子非目标色）。证据原文见 spec/first-draft-detail.md §10–§13。⑤ 前景/资产/机位三账（Autonomous8 回填）：前景低细节占幅带（<0.35，设计负空间预声明 `foregroundOk` 理由）、资产尺度账（每资产 calibratedSize 与计划 bbox，缩放出 0.4–2.5x 须换形体或声明理由）、机位账（clearanceM 与 subjectVisibleFrac 下限的复算方法）；declare 预算数值顶（tri/draw）是硬顶，成品 stats 以 `declaredBudget` 对账。
- 一稿定义：候选生成+选优算一稿流程；选优后只许修 FAIL 项，不许开启多轮局部深挖（那是旧题过拟合路径）。深挖须另行声明并记成本。

## 1. 参考数值靶前置（declare）

动手前落盘 `declare.md`，数字只能被 check 证据移动：

| 靶 | 来源 | 起始带（无参考图时） |
|---|---|---|
| 主角占幅 / 中心 | 参考图采样或取景夺权 | 占幅 0.55–0.95，UI≈0 |
| 平均 L* / 暗-中-亮分带 | `first-draft-gate target ref.png` | L* 0.48–0.62；中带 ≥0.38，暗带 ≤0.30 |
| 中性占比 / 高饱和面积 | 同上 | 中性 0.15–0.40；S>0.85 面积 0.03–0.15 |
| 主/次色相族 | 同上 | 主 ≤0.55，色相族（≥2%）≤5 |
| 平涂占比 | 同上（800px 宽口径） | ≤0.48 |
| 暖/冷面积 | declare 声明 | 单题暖色预算先设防，不事后解释 |

- 有参考图：先跑 `node tools/first-draft-gate.mjs target <ref.png>`，输出 JSON 直接抄进 declare，注明来源图；禁止凭印象写靶。
- 无参考图：用起始带（源自 12 题实测 Astra 列，封面图口径偏乐观，带宽已放宽），题材性偏离（如盐田中性高）须在 declare 预声明放宽理由，事后放宽=改口径 FAIL。
- 验收：成品跑同一 `target` 命令逐项对靶，超带项写明是过冲还是题材，禁止只报均值。
- declare 必含光照推导链（spec/color-and-light.md §13）：时段/天气/纬度→太阳高度与色温、照度量级、EV100 与曝光范围、光比 R 与 IBL 份额、调性档（高/中/黄昏/夜）与对应亮度门范围；起始档给范围/公式不给死值，夜景判主体可读+亮锚不凑 meanL。生成后先验 IBL/accent 真在场（改 intensity 无像素差=未接入）再调参。
- declare 必含四账（§10–§13 回填）：阴影墙占比预估与 ambient/strength/bounceFill 选择；hero 色唯一性（同色族配角饱和至少低 hero 0.35 或色相差 ≥60°，`heroColorClearance` 全类目结果）；hero 染色后实测 hex；计划类目饱和账（`saturationAudit` hiSat/meanS，配角 hiSat>0 或 meanS 逼近 hero 先 `desaturate` 0.3–0.5 起始预算压饱和再 declare）。
- declare 必含 subjectSpec 指认（1.6 段对象规格位置，五组字段齐，spec/object-analysis.md §2；现解析器未核此字段，人工账，不冒充机械化）与方向三字段（1.5 段产出，缺一不许进灰模门）：`conceptId` 胜案编号（输案留档位置）、`subjectBudget` 主体优先五份额（起始 50/20/15/10/5 按任务类型调表，偏离声明理由，定义见 spec/visual-design.md §4）、`assetRoute` 路线声明 `procedural`/`hybrid`（hybrid 逐项列外部资产来源与授权，见 spec/visual-reference-library.md §5）。有外部视觉参考时靶值注明参考条目 id，参考图禁贴背景冒充实现（同文件 §4 红线三查）。

## 2. 形体先行门禁（灰模门=轮廓关+结构关）

材质/纹理/粒子/Bloom/发光之前，先出主体独立原型灰模帧
（单色灰模+纯背景）过轮廓关，再出中性光简单材质帧过结构关
（四关定义/机械可查项与亲眼判分账见 spec/object-analysis.md §4；
`form` 子命令对帧做去色分析只是代理）：

- 判据顺序：先**轮廓关**（单色灰模纯背景，剪影可命名/姿态不对称成立/非团块），再**结构关**（中性光简单材质，外膜/内层/边缘/内部组织与附属结构逐件真实存在，禁简单几何代替重要组织；两关即主体独立门，未过只改主体、不做配角环境，两轮未过回 1.5 段换概念案，预算纪律 spec/visual-design.md §5），再判主角占幅达 declare、配角形体非团块、纵深三层可分（前景/主体/背景价值差 ≥0.10）、地平线/引导线成立。参考图对照（步 7）在组装前完成，只比结构不只比氛围。
- `node tools/first-draft-gate.mjs form <shot.png> --hero-color <declare主角色hex> --hero-width <a-b> --hero-share <a-b>` 输出主体代理量+**主角色实测 bbox**（1–99 百分位稳健 bbox 抗倒影/花瓣离群，rawBbox 保留全集）+纵深三层（上/中/下三分带价值差 ≥0.06、背景层存在=顶带边缘 ≥0.02 或顶-中带 L* 差 ≥0.06）；任一 MISS 退出码 1。declare 必须写主角色 hex 与占幅带，不写=形体门未执行（form 门 hero 占幅带缺失即 MISS，只测存在不测占幅不算过门）。form 门另含**前景无细节巨面门**：自底连续低横向梯度带（20 条 5% 带、mean|dx lum|≤1.25 按 960 宽归一，tuned，Autonomous8 32 图校准恰抓 T7B/C+T4B）占比 ≥0.35 FAIL——前景单面占幅超限且无细节，主体被挤成窄带；设计负空间/等高线主体以 `--foreground-ok <理由>` 显式豁免并留档，无理由不豁免。主角色须为画面唯一高饱和色，倒影/同色配角会并入 bbox，declare 宽度带须含此口径。代理 PASS 不代替看图，灰模帧必须亲眼看。
- FAIL 处置：回 1.6 段改结构/换表示，只改形体/构图/机位，不许进材质段、不许特效补偿。形体用标准件或参数化剖面，当场新写有机形体默认团块（见 vegetation-and-forms / biological-assets）。
- 证据：灰模帧+结构帧+成品同机位留档，log 记四关 gates 块（帧路径/特效开关声明/verdict/judge，格式 spec/object-analysis.md §2）。

## 3. 多候选常态化（搜索宽度补先验）

- 每题默认 3 候选：光色方向 × 构图至少一维真不同（黄昏逆光/蓝调晨光/阴天青调或题材等价物），同骨架换参数色温不算 3 候选。候选向量多样性 <0.08 判同质重生成（detail/candidate-screen）。
- 灰模门之后先定变体轴，再组装并完成各候选的材质关和信息保留关。按 spec/routing.md 的档位要求，让参加同一轮评审的画面达到可比较的完成度。只换光色不换形体时上限不动（darkrpg 实测），形体弱的题候选须含构图/形体变体。
- 本节是变体级候选，与 1.5 段概念级（选方向，六维至少三维真不同）两级并存、不互相替代（spec/visual-design.md §3）；变体全灭回概念级换输案，不在错方向加轮次。
- 选优：独立评审五维质量（hook/构图/光色/材质/运动）+ 地板维门（任一维 <3.0 淘汰或降级）+ 五维卓越量表并列判优（惊艳/宣传图表现力/构图设计感/材质辨识度/第一眼停留，spec/score-loop.md §8，不与质量分合并；质量过门但卓越判平庸回概念级）+ 数值靶对表；`first-draft-gate candidates scores.json` 出加权分/地板维/筛选增益。作者自评不作选优依据（通胀 0.2–0.7）。
- 记录候选均值、过地板门的胜者分与淘汰理由。筛选增益等于胜者分减候选均值，允许为负。缺正式评审或无合格胜者时留空。逐候选的原始评分与评审人数见 spec/verification-pipeline.md 和 spec/routing.md。
- 预算：3 候选是默认不是上限；连续两题胜者与均值差 <0.1 时降为 2 候选，胜者地板维塌陷时加候选不加深挖轮次。
- 证据脚注（2026-12-14 多候选实测，原 spec/multi-candidate.md 并入）：候选集上限比单候选高约 +0.3（3.3→3.6 独立评审），同题三候选分差可达 0.7；增益几乎全来自光色方向选对（venice 光色 2.5→4.0），只换光色不换形体上限不动（darkrpg 三候选 3.1–3.3）；材质靠专项（envMap 暗带+Reflector 使金属 4.2/水 4.0/玻璃 3.8，木石程序化纹理远景卡 3.2）；运动靠机位表 phase 分段 fov/机位/look 预告可达 4.5。协议原式：3 光色候选截图选优→叠材质反射层（金属/玻璃/水必带 envMap 或 Reflector）→相机机位表 IR 诊断帧冻结→独立评审打分。

## 4. 机械门禁（靠机器不靠记性）

`node tools/first-draft-gate.mjs lint <文件...>`，交付前必跑，FAIL 不许交付：

1. **行尾注释吞代码**（复现 9 次）：`//` 注释内出现 `;` 后跟代码形（`标识符++`/`标识符=`/`标识符(` /`}`/`fillRect` 等）即 FAIL。注释里要写代码示例用反引号包裹整段并加 `lint-ok` 标记豁免，豁免逐条可见。
2. **计数器只在注释里自增**：`x++` 只出现在注释中而代码无自增，FAIL（instanceCount=0 整层消失同形）。
3. **输出变换所有权**（WARN→人工确认）：自定义 ShaderMaterial 无 tonemapping/colorspace 输出块且场景有曝光/ACES 时警告；有 post 链又加输出块警告双重转换。
4. **粗糙图乘子**（WARN）：声明 `roughness`/`clearcoatRoughness` 与对应 *Map 同现时警告按有效值（声明×图基底）验收。
5. **基底填充**（WARN）：canvas 程序贴图有绘制调用但无 `fillRect` 基底填充时警告先采样 texel 均值对声明基色。

- 门禁自带负对照：`lint --self-test` 合成坏样本必须全 FAIL、好样本全 PASS，改规则后必跑。不能 FAIL 的门不是门。
- drift-check 已集成 lint 扫描 adapters/tools 源码；新机制进包先过 drift --strict。

### 共享模板先实渲一件

批量复用同一入口时，先取一件走完拼装、加载、绘制与截图。对生成后的入口再跑上述 lint，在交付环境打开产物，检查运行错误。等画面就绪后按目标尺寸截图，跑 frame-gate 和 pixel-assert，目视确认指定主体在场。合法暗场沿用工具的声明方式。

遇到空白、只见背景或脚本中止，先查控制台首错和生成文件的拼接边界，再定位加载或绘制故障。静态检查覆盖有限（[拼接漏检案例](../catalog/visual-diagnostic-examples.md#4-共享入口导致整批空白)）。修复后重拍同一件，通过后再扩批，余件仍逐张检查。公共代码变动后复验受影响的产物，保留首轮出图数、失败帧、共因及修复结果。

## 5. 性能预算（先定预算再分配细节）

declare 必含预算档，成品报实测（renderer.info 或等价计数），超顶 FAIL 不许靠"真机大概行"交付：

| 档 | 三角 | draw call | 纹理显存 | 适用 |
|---|---:|---:|---:|---|
| mobile | 600k | 150 | 96MB | 移动/背屏 |
| desktop（默认） | 1.5M | 300 | 256MB | 桌面 Web |
| hero（须声明） | 2.5M | 500 | 512MB | 特写/离线帧 |

- 4M 三角单图（water v42）判不可交付；细节密度在预算内按投影面积分配（detail-polish），超支先砍远景/配角密度不砍主体。
- `node tools/first-draft-gate.mjs perf stats.json` 出各比值与降级阶梯（pixelRatio→阴影尺寸→远景细节→实例数→post→主体细节最后）。
- **declare 预算硬门**（Autonomous8 T3 declare 600k 实测 1.74M 仍交付）：stats 带 `declaredBudget:{tris,drawCalls}` 时超 declare 顶即 OVER 禁交付（档位顶之外自设顶同样是顶），verify 通路另跑 `declare-budget-cross` 交叉核；超支处置是 LOD/克隆/合并/砍配角，禁事后抬 declare。
- **资产尺度/预算账**（T5 pine 7m 放大 36m 碎片、T3 tree 吃全场）：stats `assets:[{name,count,trisPerInstance,bbox:[x,y,z],calibratedSize,scaleJustified?}]`，bbox 最大边/标定尺寸出 0.4–2.5x 且无理由 OVER，单资产总三角超预算顶 OVER、超半预算 WARN。资产细节按标定尺寸设计，等比放大 ≠ 变大。
- **机位遮挡账**（T4 B 机位埋坡）：stats `camera:{clearanceM,subjectVisibleFrac,subjectVisibleMin?}`，clearanceM=机位高程−机位 xz 处地形高程（groundH 同源复算）≤0 埋坡 OVER，主体可见率低于下限（默认 0.55 tuned）OVER。两数由场景审计（高度场复算+ID buffer/射线采样）产出，门只判不测，缺声明不判但报告须声明未测。
- 真实 GPU 帧时间未实测一律 UNVERIFIED；SwiftShader 出图时间不作帧时间证据。

## 6. 新题一稿验证（held-out）

- 机制改动后必须用未做过的新题验证一稿复现率，旧题多轮分只证明修复能力。
- 流程按 §0。进入独立评审前，各变体提交达到同等完成度并通过门禁的截图。交付报告包含概念与变体均值、胜者、靶值对表和预算实测。多轮深挖另记成本与轮次。
- 判定：胜者 ≥3.5 且数值靶大部达标、预算内、lint PASS 为一稿成立；低于则记失败归因（先验/流程/执行）进反思，不回旧题深挖掩盖。

## 反模式

单候选赌一稿、跳过概念设计直接 declare、同骨架换光色凑概念案、跳过主体结构研究拼基本体、主体未独立成立先堆配角、做完再定靶、灰模未过先上材质/特效掩盖结构、注释里写代码、超预算先交付再优化、用自评选优、用旧题第 N 版证明生成能力。

## 7. 验证记录摘要（§7–§16 抽离，原文见 detail）

协议本体为 §0–§6+反模式；held-out 验证记录与机制增量原文在
spec/first-draft-detail.md，数值不丢。胜者线全程（截至 2026-12-17）：
2.90→3.10→3.00→3.40→3.20→3.70→2.80→3.30→3.00→3.50，
题材方差大于机制增量，报一稿水平报全线不报峰值。

- 7. 首次 held-out 验证记录（2026-12-16 索道题，未达标）：新题《雾晨高山索道·红缆车》按本协议一稿：独立评审 A 2.60 / B 2.90（胜）/ C 2.80，均值 2.77、筛选增益 +0.13（小于已证 +0.3），材质维三候选全 2.0 地板塌陷，胜者 <3.5 判定
- 8. 材质生成件补齐与形体门主角 bbox（2026-12-16 §7 教训落地）：**tile 米制标定**：44 类全有 `tileMeters`（一周期覆盖真实米数，material-router `TILE_METERS`，与 catalog 模数备注互校）。`makeMaterial(THRE
- 9. 第三次 held-out 验证记录（2026-12-16 夜茶馆题，GI/进深 AO 落地后）：新题《午后老茶馆拱廊·朱红灯笼》（室内外同框+檐下+红墙反弹，专压新规格）：独立盲评 A 3.40 胜 / B 3.30 / C 2.60，均值 3.10、筛选增益 +0.30（胜者−均值，是筛选增益不是技能增益；胜者 3.40 < 3.5 一稿未成立）；bare 消融（同骨架平色无 GI/AO，同作者消融口径，差值不拆单项归因，见 detail §9 与 spec/evidence-ledger.md §2）
- 10. ambient 阴影墙分档 + hero 色唯一（2026-12-16 茶馆教训落地）：**ambient 分档**：declare 必写阴影墙占比预估与 ambient/strength/
- 11. 第四次 held-out 验证记录（2026-12-17 umbrella-gate 题）：新题《雨后山门石阶·青绿油纸伞》（大阴影石墙+唯一青绿 hero，专压
- 12. 色空间判据 + hero 色按染色后实测（2026-12-17 双转换病灶）：病灶：material-router `baseColorTex` 把 `THREE.Color` 的分量乘 tint
- 13. 建筑色空间同修：targetColor 反推 + desaturate 压饱和 + saturationAudit（2026-12-17）：病灶（§11 附带教训 + lake-tent/umbrella-gate 实证）：material-router
- 14. 一稿成立复现验证 + 远景感知（2026-12-17 cape/lake-harbor 两题）：ridge-station 胜者 3.70 首次一稿成立后换题复现，结论：**成立未
- 15. 水线接触/船体分带/脊线破碎 + estuary-ferry 复测(2026-12-17)：lake-harbor 残差三杠杆落地:forms/boat 新增顶点色分带乘子
- 16. 绝对色分带/倒影尾迹/坡面沟壑 + fjord-ferry 复测(2026-12-17)：estuary-ferry 残差三杠杆落地:forms/boat 新增 `hullBandColor`

## Detail Files

- `spec/first-draft-detail.md` — §7–§16 原文（六次 held-out 验证记录、ambient 分档/hero 唯一门、色空间判据、targetColor/desaturate/saturationAudit、远景感知与水线/分带复测，含全部数值）。查证据与标定时打开。
