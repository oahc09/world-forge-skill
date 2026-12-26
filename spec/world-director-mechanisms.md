# 世界导演协议：Ada 可编辑世界 × Opus 5.6 乐谱/身份守恒的生成时接线

2026-12-25 用户令吸收 GPT Ada 与 Opus 5.6 的 3D 世界创作经验并按
惊艳机器全局规划推进。盘点结论先行：**机制层早已吸收，缺的是
生成时入口**。本件不新增机制公式，只把已有机制接成生成时必读、
必声明、必审计的导演协议。原创纯核 `detail/world-director`，PARTIAL。

## 0. 分母与已有覆盖（不重复吸收）

| 来源 | 分母 | 已入包 | 证据层 |
|---|---|---|---|
| OpenAI Animating Worlds（Ada 官方文，§89） | 官方文 1 篇，11 条机制 | spec/animating-worlds-mechanisms + detail/animating-worlds（10 测） | 官方自述规模数字不作定数，影片画面未亲验 |
| awesome-opus-5.6（§62） | 22 例（3D 5/Web 3/动画 7/纯视频 7，约 8 作者） | spec/opus56-mechanisms + detail/film-score（47 测）+ detail/identity-morph（39 测） | 归属/耗时作者自述，无失败分母 |
| Opus 5.6 六仓（§63） | 毛数 857 条大量转载 | spec/opus56-6repos-mechanisms | 同上，不报合并唯一数 |
| Opus 5.6 图谱（§95） | 72 例：已覆盖 27/部分 35/真新 10 | spec/opus56-atlas-mechanisms | prompt 未找到 53，证据全作者自述 |
| Opus 5.6 榜单（§77/§78） | 榜单深挖九项 | spec/opus56-list-mechanisms | 定价/跑分/耗时作者自述 |
| film-timing（§65） | 四角色分工+timing 契约 | spec/film-timing-mechanisms + detail/film-timing | 要点转述，未实渲短片 |
| 惊艳流水线（§120） | blind3 用户盲选 3/3 | spec/stunning-pipeline-mechanisms + detail/stunning-pipeline | 样本 3 题单评审非真 GPU |

真缺口（证伪 §119/R48 实测）：上述规格此前只在 routing-index
参考文件清单里，**§8 题材路由表零行指向它们**（R49 自称有路由行，
实查只有参考清单行，已纠正）；SKILL.md 时钟段不点名乐谱/身份守恒；
declare 无对应必填字段。结果是生成时按题材查表永远查不到，
89/140 孤岛的同型病。本件 + 路由表五行 + 入口一行即最后一公里。

## 1. 六个导演意图（任务命中即走对应路由）

| 意图 | 触发语义 | 主规格 | 必组装纯核 | declare 必填 |
|---|---|---|---|---|
| editableWorld | 改光照/天气/相机/外观、保留其余、局部精修、接管手改 | animating-worlds | animating-worlds | editAxes/changedElements/keepElements（改保不重叠） |
| directedPhysics | 围巾/布料/帆/纤维被力带着走、接触瞬间涌现 | animating-worlds | animating-worlds | forceTable/contactKeyframed=false |
| filmScore | 影片配乐卡点、镜头切小节、音画同源 | opus56 + film-timing | film-score + film-timing | bpm/fps（帧/拍整数）/tracks（逐条消费者） |
| identityMorph | 城市变机器人、碎片变鸟、爆炸重组、元素重排 | opus56 | identity-morph | sourceCount=targetCount/scaleSlotFree=true |
| worldReuse | 同一世界转游戏/交互、实体映射 | animating-worlds | animating-worlds | entityTotal=entityMapped+declaredCuts |
| stunningScene | 画面类默认（参考构图+真实资产+盲选） | stunning-pipeline + silhouette-anchor + material-calibration | stunning-pipeline 等 | reference/assets/lockedControl/blindSealed/recipeWriteback |

多意图可叠加（如影片+变形），规格/纯核/字段合并去重，
任一路由审计 FAIL 整单 FAIL，不平均掩盖。

## 2. 生成时协议（怎么保证真生效）

1. 路由段判意图：命中上表任一语义即登记 intents，未知意图抛错
   不静默降级；画面类默认含 stunningScene，裁剪须声明降 PARTIAL。
2. declare 段落字段：按路由 declareFields 逐项落盘，
   `directorPlanAudit(plan)` 在生成前跑，FAIL 回 declare 补，
   不许带病生成。审计复用本体纯核（beatFrameGrid 整数网格、
   trackBindingVerdict 绑定账、pipelineAudit 五件），不另写公式。
3. 生成段组装：routed.cores 逐件真组装进生成件并在组装账点名，
   只读规格不组装纯核视为未生效（§49 trigger 纪律）。
4. 修正段保全：局部精修每轮用 animating-worlds 的
   applyElementEdit/axisLocalityAudit 验 keep 哈希不变；
   变形用 identity-morph 守恒/刚性审计；影片用 film-score
   事件账本，cue 不手摆。
5. 报告段点名：汇报写明命中路由、审计结果、组装件数；
   没跑审计的结论标 PARTIAL。

## 3. 理论一句话（两源同构）

Ada 与 Opus 5.6 强例是同一生产结构：**先有一份可编辑的单一
事实源（世界元素账 / 乐谱），画面、声音、相机、交互全是它的
投影，变换守恒身份，编辑保全未改部分**。与本包世界模型先于
画面同构；增量不在理论，在把投影纪律做成生成时机械审计。
形体/材质/胆量三瓶颈仍靠全局规划四线（真模型/真贴图/参考
构图/用户盲选），本协议只保证已有经验被用上，不冒充惊艳。

## 4. PARTIAL 边界

- 未实渲：本协议与纯核未在真实影片/编辑任务上盲评，
  只证路由与审计逻辑自洽（单测 12 项含负对照）。
- Ada 影片画面、Opus 归属与耗时均未独立核实，不作定数。
- 真布料/流体/光追、合成人声全链、deck/FPS viewmodel 等
  登记项维持 §62/§89 原判，不因本件升级。
- 审计只查声明成立，不证明生成件真读懂规格；组装账与
  亲眼帧仍是生效证据（R48）。
