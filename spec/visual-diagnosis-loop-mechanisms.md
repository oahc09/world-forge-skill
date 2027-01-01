# 视觉评价与自主修正闭环（09–14，visual-diagnosis-loop）

用途：把评审意见、差异定位、诊断、修复、保护、选优串成一条机械
闭环，六段共用同一套对象编号、区域、视角、帧证据和保护指标。
它要防的事故很具体：局部修好了，焦点、构图或氛围却退步了，最后
评审选回旧版，整轮白干（catalog/visual-diagnostic-examples.md
§3.1 水杯例：白点减少后杯内木纹抢走笔尖注意力，末批两位评审都
选回较早版）。纯核在 adapters/threejs/detail/visual-diagnosis-loop.js
（@approx，零依赖纯函数），单测 tests/visual-diagnosis-loop.test.mjs。
本核只判证据账是否自洽，不判画面好不好；阈值均为 estimated 起始
带，未经独立评审样本标定；真 GPU 未验。执行层在
adapters/threejs/detail/diagnosis-executor.js（§10），单测
tests/diagnosis-executor.test.mjs：它 import 复用本纯核，把六段
从审计框架深化为可执行闭环——真的改参数、重渲染、评价、保留
或回退——但仍不依赖真实浏览器，渲染与评价由调用方注入。

## 0. 已有基础与本文件新增（深化，不重复）

动手前已核对合并后现有文件，各段站在什么基础上、新增什么：

| 段 | 已有基础 | 本文件新增的机械部分 |
|---|---|---|
| 09 定位 | VRE §3 差异表三件套（可观察差异/初步归因/验证方法）、score-loop §3「评审缺陷可修复格式：哪图何处什么问题」是文字纪律 | 意见结构化为对象 ID+归一化区域+维度+严重度+帧引用+视角；缺定位机械降级不可执行；覆盖率双口径审计；整帧区域不算定位 |
| 10 结构 | diagnostic-views 十模式定位信息丢失层；audit-checklist §3 可见性实测纪律 | 多视角观测表审计：方位扇区覆盖、关键结构可见视角数、比例偏差对容差；「未观测」与「缺失或遮挡」机械区分，不许把没看过判成不存在 |
| 11 根因 | diagnostic-views §2 逐层定位流程、§3 丢失签名表、catalog §5 症状对照表 | 材质/灯光/曝光/后处理四类根因的竞争假设判别表：每类对一组探针有不同预测，观测对账计分；证据不足判 INDETERMINATE 并给出下一探针；灰模异常先回结构 |
| 12 修复 | VRE §4 实验卡（竞争假设/单变量/判读预声明）、catalog 各表「一次试一个改动」 | 按根因生成多案（单变量/预期增益/风险/验证/回滚点齐全才可执行）；排序分与互斥对称审计；根因未定论时机械闸只许探针案 |
| 13 保护 | VRE §3.5「要改善的关系与仍要看见的关系」、final-audit regression 任一维退 >0.2 须声明、comparison-gate target/control 区隔离 | 焦点/构图/氛围三项加高分区域逐区守恒审计；任一保护项退步超容差判 ROLLBACK 且目标增益不许补偿；前后条件不一致判 INDETERMINATE 不默认守恒 |
| 14 校准 | score-loop §9 选优程序与 75% 稳定性门、§10 自评校准硬门、candidate-screen 筛选、eval-parallel-gates 评审独立性与翻转探针 | 自动选择器本身的校准账：与独立评审一致率、翻转一致性、评审独立性（看过自动结果则该组作废）、单评审封顶、分数偏差报告 |

frame-gate.mjs 的像素门（空帧/黑帧/剪影 lint）仍是帧证据的来源
之一，本闭环引用它的帧与结论，不复制像素测量。

## 1. 共享身份：六段对账靠这五件

- **对象编号 objectId**：09 意见、10 结构行、11 根因、12 方案、
  13 保护区都挂同一个 objectId；生成修复案时诊断与意见的
  objectId 对不上直接抛错，防张冠李戴修错件。
- **区域 region={x,y,w,h}**：归一化包围盒，原点左上。09 定位、
  12 方案触及面、13 高分保护区用同一表示，regionIoU 可算修复
  区与保护区的重叠，预判误伤。
- **视角 viewId**：09 意见在哪个视角成立、10 观测表、12 验证、
  13 前后对照都用同一 viewId；换视角后的「修好了」不算同条件。
- **帧证据 frameRef**：意见必须指认在哪一帧看到的；给了证据集
  时引用不在集内的帧判未定位，防凭记忆写意见。
- **保护指标**：焦点/构图/氛围分数与高分区域分数，修复前后同
  口径记录，13 段守恒审计的输入。

闭环聚合 diagnosisLoopAudit 按 09→14 顺序判，缺段判 PARTIAL 并
指出下一动作，任一段 FAIL 判 LOOP_OPEN_FAIL，六段全过才判
LOOP_CLOSED——全过也只证明账自洽，仍须独立评审判优。

## 2. 09 视觉差异定位

原理：不能指认「哪件东西、在画面哪块、哪一帧」的意见无法执行、
无法复核、无法证明修没修好，所以先降级再谈修复。finding 字段：
id、objectId、region、dimension（identity/silhouette/structure/
proportion/material/lighting/exposure/post/composition/focus/
atmosphere/motion 十二维）、severity（1–5）、frameRef、viewId、
claim（一句可观察差异，形容词不算，同 VRE §3）。

参数为什么：覆盖率门默认 0.8——评审意见里允许少量全局感受，
但多数不可执行说明评审没看清就开口，先补定位；严重度 ≥4 的
意见未定位一票否决，因为高严重度正是要先修的，它不可执行整轮
排序就失去依据。区域占帧 >90% 不算定位（整帧等于没指），但
composition/atmosphere 本就是全帧关系，豁免整帧区域。覆盖率报
条数与严重度加权两口径，防用一堆低严重度已定位意见稀释分母。

失效模式：区域画得准但对象编号挂错件（靠 knownObjectIds 注册表
校验挡）；帧引用是旧版本帧（靠 knownFrameRefs 证据集挡）；意见
本身判断错——本段只保证可执行，不保证正确，正确性归 11 判别与
独立评审。

check：localizationCoverageAudit 全过且高严重度无未定位。
bypass：把同一批意见去掉区域与帧引用重跑，覆盖率应跌破门——
跌不破说明门是摆设。

## 3. 10 三维结构诊断

原理：单视角分不清「结构不存在」「被遮挡」「比例不对」，三者
修法完全不同（补几何/移遮挡者或换机位/改比例），误判就白修。
输入是结构表（objectId、是否关键、目标比例与观测比例、容差）
加多视角观测表（每视角每结构的可见比例 visibleFraction 与
遮挡者 occluderId）。

判读四态：无任何观测判 UNOBSERVED（没看过不许判缺失，也不许
判存在）；观测过但各视角可见比例都 <0.5 判
MISSING_OR_OCCLUDED 并列出遮挡者，须回灰模或独立帧区分后才
许补几何；可见视角数低于要求判 INSUFFICIENT_VIEWS（关键结构
默认至少 2 个视角可见，因为单视角可见可能只是投影巧合）；
比例相对偏差超容差判 PROPORTION_OFF（默认容差 10%，身份比例
如头身比应收紧到 5%，装饰比例可放宽，调用方显式声明）。

参数为什么：方位覆盖要求 8 扇区至少占 3 个——只从正面一侧看，
背面结构缺失与遮挡永远分不清；可见比例 0.5 是「主体大半露出」
的起始带，低于它轮廓与比例都不可判。

失效模式：观测表本身填错（可见比例凭感觉填）本核查不出，观测
应来自投影包围盒与遮挡射线（audit-checklist §3）或亲眼判读并
声明来源；透明件可见比例语义特殊，须在观测里声明口径。

check：structureDiagnosisAudit 全过。bypass：删掉一半视角观测
重跑，关键结构应跌入 INSUFFICIENT_VIEWS 或 UNOBSERVED。

## 4. 11 材质诊断：四类根因竞争假设判别

原理：发灰、发白、糊、塑料感这类症状，材质、灯光、曝光、后
处理四类根因都能产生，靠症状定论必然误诊（VRE §4 竞争假设纪
律的机械化）。判别靠鉴别观测：每类根因对一组探针有不同预测，
观测与预测逐项对账，匹配减矛盾计分。

探针词表（观测者按诊断帧与实验如实填结果，不许填推断）：
baseColor/directOnly/specularOnly/grayModel 填 abnormal/normal
（对应诊断模式 05/06/07/02）；noBloom/postBypass 填
symptomGone/symptomStays（09 帧或逐 pass bypass）；lightMove
填 movesWithLight/staysOnSurface（移灯看症状跟不跟）；exposureSweep
填 scalesWithExposure/relativeContrastStays；scope 填
singleObject/wholeFrame/brightAreasOnly。

四类签名（预期症状与鉴别预测，纯核 ROOT_CAUSE_SIGNATURES 为准）：

| 根因 | 预期症状 | 鉴别预测 |
|---|---|---|
| material 材质 | 单件发灰/塑料感/颜色粘连，邻件正常 | 基础色异常；移灯症状留在表面；范围单件；关辉光症状仍在 |
| lighting 灯光 | 明暗层序错/暗部全黑/高光落点错 | 基础色正常；仅直接光异常；移灯症状跟着走；关辉光仍在 |
| exposure 曝光 | 整帧或全部亮区同向压暗/洗白 | 基础色正常；范围整帧（亮区先 clipping 记半匹配）；扫曝光症状同向缩放 |
| post 后处理 | 分量帧正常、最终帧糊/晕/雾吞 | 基础色/直接光/镜面都正常；关对应 pass 症状消失 |

定论门：鉴别观测至少 2 项、头名匹配至少 2 项、头名零矛盾、
头名与次名分差至少 2，四条全满足才 CONCLUSIVE。为什么这么
严：单探针分不开四类（基础色正常同时符合灯光/曝光/后处理）；
头名有矛盾说明签名对不上，强行定论就是误诊进 12 段修错层。
不满足判 INDETERMINATE 并给出 nextProbe——未观测且头两名预测
不同的探针，跑它最省轮次。灰模（02）就异常判 GEOMETRY_FIRST，
先回 10 查结构，不许在材质灯光里找。

失效模式：两类根因同时存在（如粗糙度错加 bloom 过强），本表
会判 INDETERMINATE 或头名带矛盾——这是诚实结果，处置是先修
证据最强的一类、复测探针再判剩余；探针结果填错则结论全错，
探针帧须留 frameRef 可复核。

check：CONCLUSIVE 且头名零矛盾。bypass：只留 1 项探针重跑，
必须跌回 INDETERMINATE。

## 5. 12 修复策略选择

原理：根因定了也不止一种修法，先把候选方案写成可验证的形式
再排序执行，避免想到哪修到哪。generateRepairPlans 按根因模板
生成多案（材质：albedo 剂量/粗糙度剂量/法线细节尺度；灯光：
主光方向/补光比/阴影柔度；曝光：EV/tonemap 肩部；后处理：
bloom 阈值/DOF 光圈/雾密度；结构：比例缩放/布局间距/遮挡者
移位），每案含单变量、预期增益、风险、验证方式（同 viewId 同
frameRef 口径的指标与阈值）、回滚点、触及区域。

参数为什么：模板增益与风险是 estimated 先验，只用于排序，
不是承诺，合入与否归 13 保护审计与独立评审；排序分 =
预期增益 × (1 − 风险)，同分低风险优先——增益大但容易误伤
焦点的案子排后面。方案审计 repairPlanAudit 抓：变量数不等于
1（多变量同改无法归因，同 VRE §4）、无回滚点、无验证方式、
增益非正、风险越界、根因与诊断不符、互斥声明不对称（A 说与
B 互斥而 B 没说，合并执行会漏检）。

机械闸：诊断 INDETERMINATE 时 generateRepairPlans 只生成探针
案，repairPlanAudit 对修复案判不可执行——没查清根因不许修，
这是 11 与 12 之间不靠自觉的闸。意见未定位或无回滚点时生成
直接抛错。

失效模式：模板覆盖不到的根因细节（如特定 shader bug）须手写
方案走同一审计；增益先验与真实增益差很多时排序会误导，执行
后把实测增益回写模板先验，连续两案增益落空停该方向回 11。

check：repairPlanAudit 全过且有排序。bypass：把两案变量合并
成一案重跑，必须因变量数不等于 1 被拦。

## 6. 13 局部修复保护

原理：修复的收益是局部的，伤害常常是全局的——焦点被抢、构图
失衡、氛围变味、高分区域被误伤。所以合入前先查保护项守恒，
目标项涨多少都不许补偿保护项退步，这与 score-loop「地板维不
许被均值补偿」同一纪律。

输入：修复前后焦点/构图/氛围三项分数、高分区域逐区分数
（区域带同一 region 表示与 objectId）、目标项分数、前后观测
条件（viewId/cameraHash/seed）。判读三态：任一保护项退步超
容差判 ROLLBACK；缺指标或前后条件不一致判 INDETERMINATE
（不许默认守恒，补齐同条件分数再判）；全守恒判 KEEP。

参数为什么：容差默认焦点 0.15、构图与氛围 0.2、高分区域 0.2，
与 final-audit regression 的 0.2 回归线同口径，焦点收紧是
因为第一眼落点漂移评审最先感知；高分区域门槛修前 ≥4.0——
已经好的区域才需要保护，低分区域正是修复对象，它的退步由
目标项与独立评审管，不在此拦。均为 estimated，待独立评审
样本标定后回写。

失效模式：保护分数本身是自评时守恒结论打折（自评通胀
0.2–0.7，score-loop §0），正式合入应使用独立评审分数或至少
声明口径；只查三项全帧指标会漏掉未登记的高分区域，登记区域
应来自上一轮评审的高分指认。

check：KEEP 且目标增益为正。bypass：把修后焦点分改低 0.3
重跑，必须判 ROLLBACK——判不出说明保护门是摆设（负对照，
同 audit-gate negativeControl 纪律）。

## 7. 14 候选选优校准

原理：score-loop §9 规定了怎么选优，本段审计自动选择器本身
可不可信——选择器与独立评审长期对不上时，放大候选数只是更
快地选错。输入每组候选：自动胜者、各独立评审裁决（judgeId/
winner/blinded/是否看过自动结果/是否作者）、翻转探针对
（左右换序两遍胜者身份）、可选分数对（自动分与评审分）。

审计四件事：一致率（自动胜者与评审严格多数共识一致的组占比，
平票组无共识不进分母并声明）；翻转一致性（换序后仍选同一
身份的比例，低说明在判位置不在判内容）；评审独立性（看过
自动选择结果、作者本人、未声明盲评的组一致率作废不进分母，
重复 judgeId 计数被抓）；分数偏差（自动分减评审分的均值与
平均绝对误差）。单评审或组数 <4 封顶方向证据，不许宣称校准
完成（同 score-loop §10 与 eval-parallel-gates 口径）。

参数为什么：一致率门 0.75 与 score-loop §9 稳定性门同口径
（换序胜者一致率 <75% 选优不可信）；偏差超 ±0.4 判系统性
高估或低估（自评校准常数 0.4 同源），超 0.2 先警告触发复评
口径。判读三态：CALIBRATED / MISCALIBRATED /
INSUFFICIENT_EVIDENCE，证据不够不许冒充校准通过。

失效模式：评审本身同模型同偏见时一致率虚高（eval-parallel-
gates 已警告同模型评审非真独立），本段的 distinctJudges 只数
人数，模型族多样性须在评审登记里另行声明；候选组太容易时
一致率天然高，校准结论只对本批难度成立，换题材须重测。

check：CALIBRATED 且一致率与翻转一致性双过门。bypass：把一
名评审标成看过自动结果重跑，该组必须退出分母且结论降级。

## 8. 记录模板（一轮闭环一档）

```yaml
diagnosis_loop:
  findings: [{id, objectId, region, dimension, severity, frameRef, viewId, claim}]
  structure: {structures: [...], views: [...], observations: [...]}
  rootCause: {objectId, observations: {probe: result}}
  repairPlan: {plans: [...], diagnosis: <11 输出>}
  protection: {before, after, regions, target, contextBefore, contextAfter}
  selection: {groups: [...]}
  verdict: <diagnosisLoopAudit 输出,含 nextAction>
```

记录纪律：六段输入与审计输出同档留存；降级意见、INDETERMINATE
诊断、ROLLBACK 修复都不删行，删行等于缩分母。结论强度：本环
全过只证明定位、诊断、修复、保护、选优的账自洽，不证明画面
惊艳；判优归独立评审（score-loop §8/§9），真 GPU 表现未验。

## 9. 接线清单（协调者统一登记，本文件不改共享登记文件）

- SKILL.md / routing-index：段 9 独立评审后、段 10 只修 FAIL
  前引用本规格为执行方法（同 VRE 定位，不新增段编号）。
- asset-index：登记 detail/visual-diagnosis-loop（@approx，
  规格 spec/visual-diagnosis-loop-mechanisms.md）。
- test-coverage：tests/visual-diagnosis-loop.test.mjs 直引
  detail/visual-diagnosis-loop，重算直引覆盖与计数。
- evidence-ledger：登记本机制为 PARTIAL（纯核单测已验，
  独立评审样本标定与真 GPU 未验），阈值 estimated。
- 执行层 detail/diagnosis-executor 与 tests/diagnosis-executor
  同样待协调者登记 asset-index 与 test-coverage（§10）。

## 10. 执行闭环（diagnosis-executor，09–14 可执行版）

纯核判账，执行层干活。执行层是纯核加注入式接口：渲染和评价
都由调用方注入，本件不依赖真实浏览器、不碰 THREE、不判画面
好不好。场景形状固定为对象表加全局参数加参数注册表：

```js
scene = {
  objects: { [objectId]: { id, params: {...},
             position: {x,y,z}, region } },
  globals: {...},                       // scene.exposureEV 等
  parameterRegistry: [ { path: 'cup.roughness', min, max, step,
                         nominalValue, rootCause, dimension } ],
}
```

参数路径形如 `cup.roughness`、`vase.position.y`、
`scene.exposureEV`（scene/globals 前缀指全局参数）。驱动器
`runDiagnosisLoop({render, evaluate, scene, opinions, budget})`
按渲染、采集、定位映射、结构判别、根因判别、多方案生成、
逐案实际修改、重渲染、评价、保留或回退的顺序跑完整环，
返回修复后的场景、全账 ledger、结论与封顶声明。输入场景不
被改动；每案修改前留深拷贝快照，回退就是恢复快照。预算
budget 含 maxOpinions、maxPlansPerOpinion、maxRenders、
maxProbeRounds，超预算停下并在账里写明，不悄悄截断。

注入契约：`render(scene, context)` 返回产物引用 artifactRef、
多视角统计摘要 diagnosticViews、探针结果 probes（或按对象
probesByObject）、可选机械指标 mechanical；`evaluate({scene,
artifact, opinion, plan, phase})` 返回目标分 targetScore 与
保护指标 protection。evaluate 缺席时用 render 的机械指标作
客观诊断。机械指标只作诊断与回退判据，明确不冒充独立视觉
评分；没有独立评审（evaluate 未声明 independent、也没有
independentJudge 回调）时，结论封顶方向证据，账里写明。

### 10.1 09 映射表：意见落到参数路径

参数注册表是「能改什么」的唯一事实源：每条登记对象.参数、
可调范围、步长，可选名义值 nominalValue（已知好值，修复
剂量朝它走）、根因归属、维度。重复路径、坏范围、坏步长、
名义值越界在建表时直接抛错。`mapOpinionToParameter` 把每条
意见映射成对象 ID、画面区域、参数路径三件套：定位部分复用
纯核 findingLocalization，参数部分显式 paramPath 优先，其次
parameter 名，其次同对象同维度唯一登记项。未登记、映射歧义、
参数属于别的对象、缺定位，一律机械降级不可执行并写明缺
什么，不许猜着修；声明了结构操作 structuralOp 的意见可走
结构映射。执行器按路径改参数时查不到登记直接抛错。

### 10.2 10 多视角统计判别

输入是每视角的统计摘要而不是像素：深度（覆盖率、均值、采样
数）、法线（离散度）、轮廓（可见比例、长宽比、质心、支撑
间隙 contactGap）。`discriminateStructure` 区分五种情况：
没观测（无视角或采样为零）判 UNOBSERVED，没看过绝不判不
存在；多视角都无轮廓且无遮挡者判 MISSING；不可见且有遮挡
者判 OCCLUDED；轮廓长宽比对目标比例偏差超容差判
PROPORTION_OFF；支撑间隙或质心偏移超容差判 POSITION_OFF
（悬浮是其中一种）。单视角不可见分不清缺失与遮挡，判
MISSING_OR_OCCLUDED 要求补视角。结构判别结果可喂根因探针：
结构异常时灰模、轮廓、深度探针记 abnormal，结构正常且观测
过记 normal，没观测不产生探针——没看过不能当证据。

### 10.3 11 五类根因探针判别

材质、灯光、曝光、后处理四类签名复用纯核
ROOT_CAUSE_SIGNATURES，执行层新增几何类（灰模、轮廓、深度
异常，基础色正常，单件范围，支撑有间隙），并给四类补上
轮廓与深度正常的预测。`discriminateRootCause` 用探针预测表
打分，匹配减矛盾；定论门与纯核同口径：鉴别观测至少两项、
头名匹配至少两项、头名零矛盾、与次名分差至少两分。证据
不足判 INDETERMINATE 并给出下一探针——未观测且头两名预测
不同的探针。驱动器在预算内真的跑探针案：以 probe 上下文
重渲染采集下一探针，再重新判别；采集不到新证据就停在探针
案，不修改场景。

### 10.4 12 修复执行器与多方案

通用参数修改 `applyParameterChange` 按注册路径改一个参数，
校验范围与步长网格，返回新场景与 diff 全账（改前、改后、
增量、步数）；越界、越步长、未登记、无操作全部 fail-closed
抛错。结构修改 `applyStructuralOperation` 是声明式操作：
addObject 补件、removeObject 删件、moveObject 移件，同样
返回新场景与 diff。`generateExecutablePlans` 按根因筛注册
参数生成多案：朝建议值或名义值走全剂量，映射参数再加半
剂量小步案，位置参数转成 moveObject 结构案，结构缺失且
声明了替代件生成补件案，遮挡且声明了移位生成移遮挡者案。
每案单变量，带预期增益、风险、排序分、回滚点、验证口径；
增益与风险复用纯核模板先验，仍是 estimated 不是承诺。
不知道朝哪改的参数（无名义值、无建议值、无声明方向）不
生成方案，防乱试。根因未定论时只生成探针案，这是 11 与
12 之间不靠自觉的机械闸。

#### 实测驱动的修复（T27–30）

**接触**。结构意见不指定参数路径时可给 `contactSamples`。每项
`{point, surface, normal}` 依次是物体采样点、对应支撑点、向外法线，
均为世界空间三元数组。位置也要用世界坐标，挂在父节点的物体须先换算。
`solveSupportContact({samples, axis})` 默认沿归一化法线和移动，亦可在意见中
用 `contactAxis` 指定轴线。对每个切面求满足不穿入的最小位移，取其中最大者。
没有共同朝外方向、法线退化或输入缺失时拒绝。执行 `supportContact`
只做一次刚性平移，保留未量化位移、各点余隙和触点索引。
多点约束容许部分点留有空隙，不能据此声称每个脚都落地、支撑稳定或
整张曲面无穿插。下一轮必须重新取点，动态碰撞与自由旋转另验。

**旋钮选择**。意见 `defect` 限定下表的旋钮。仍须取得根因证据，
限制在当前对象、全局或显式 `affects: [objectId]` 的已登记参数。
若同名旋钮有多处登记须写明 `paramPath`。按注册表步长对齐，
建议值 `suggestedValue` 优先，缺少建议值时按下表反推或读取名义值。
每案只改一项，之后重渲验证。对照帧的 `roughnessMap` 异常可在
基础色正常时定位材质问题，`framing` 异常可在主体形体正确时
定位取景问题，仍需范围、深度等独立观察。不能用缺陷码充当探针。

| defect | 首选参数 | 证据与目标 |
| --- | --- | --- |
| plastic | roughness | 给定目标或名义值。两者都缺时可用 materialClass 查材质标定起始带中点，须另验 |
| reflection / missingReflection | envIntensity | 对象反射异常归材质，光源环境缺失归照明。只调整已注册的环境强度，不生成缺失的反射贴图 |
| textureScale | textureScale | UV 重复次数乘 tilePeriod.observed / tilePeriod.desired，周期须同单位 |
| black / shadow | fill / shadowStrength | 用目标强度或名义值，另可单独试主光强度或阴影半径 |
| clippedHighlights | exposureEV | 用线性亮度的 log₂(target / measured) 作为 EV 增量。已截断的像素不能代替 HDR 读数 |
| crop | cameraDistance | 根据未裁切的投影框 bbox（x0、y0、x1、y1）退至安全边距，显式 bleed 时不反推 |
| smallSubject | cameraDistance | 同机位距离乘 √(measured / target)，输入为当前与目标面积占比。也可单独调透视视场角 fov（度） |
| occlusion | cameraYaw | 声明可见机位角度或根据多视图证据与允许移动量移开遮挡者 |
| focusConflict | focusDistance | 以主体正深度 subjectDepth 为对焦距离，前提是宿主已接入景深 |

构图沿用 geometry 根因。占幅近似不考虑强透视、遮挡或机位改变造成的投影变化，
须在同一验证视角核对。除亮度和面积比等反推项外，`target` 为首选参数的
目标值。其他候选读各自名义值，禁止跨参数套用一个剂量。

### 10.5 13 局部保护与自动回退

`protectionCheck` 逐项查修改前后的焦点、构图、色彩、主体
身份、已通过结构五类保护指标：任一退步超容差判 ROLLBACK，
驱动器自动回退到快照并记录，目标涨多少不补偿保护退步。
缺指标判 INDETERMINATE，同样回退，不默认守恒。已通过结构
修后消失按退步到零计，不是缺数据。容差默认焦点 0.15、
构图与色彩 0.2、主体身份 0.1、已通过结构 0.2（0–5 分
口径，estimated 起始带）。一案被回退后驱动器试下一案，
例如全剂量抢焦点被回退、半剂量守恒被保留。

### 10.6 14 选优校准账

`SelectionCalibrationLedger` 每组记录系统选择、独立评审
选择、错选原因、回退结果。评审看过系统结果、作者本人、
未声明盲评，该组作废，不进一致率与翻转一致性分母，但记录
保留不删行。汇总给出一致率、翻转一致性（换序后是否还选
同一身份）、错选清单、回退结果计数；可比组或独立评审太少
封顶方向证据。驱动器把每条意见的系统选择（保留 after 或
回退 before）与 independentJudge 的裁决记进账；系统选择
不传给评审回调，防污染。

### 10.7 bypass 负对照与证据边界

驱动器接受 bypass 开关，只供负对照证明门不是摆设：关保护
（bypass.protection）时保护退步照样被查出并记录、只是不
回退，账里标记 KEPT_PROTECTION_BYPASSED；关根因判别
（bypass.rootCauseDiscrimination）时按意见维度猜根因，
修错层导致目标未改善、全部回退时，账里明确记录 wrongRepair
与猜的根因，不许悄悄算「没修好」。

端到端证据是合成场景单测：参数化假场景加确定性假渲染指标，
注入已知缺陷（某对象粗糙度错误、某对象位置悬浮），闭环能
定位、判别根因、修复、指标改善、保护不退步，并保留修复
前后产物引用与参数 diff 全账；bypass 两路负对照都在单测
里。合成场景只是测试夹具，机制里没有案例特殊分支。边界
照实说：本层仍是 PARTIAL——真实浏览器渲染、真 GPU、独立
评审样本对阈值与增益先验的标定都未验；名义值须由场景作者
声明，没有名义值又没有方向声明时执行器不猜剂量；注入的
evaluate 若本身是自评，封顶声明按无独立评审处理。

## 水平支撑面的接触复验

`tools/visual-repair-loop.mjs` 的示例用确定性 CPU 光栅器渲染椭球和箱体。
场景以米为单位，支撑面为 y=0。以最终主体三角网格的最低顶点高度作为
有符号间隙，正值表示悬浮，负值表示穿入。默认两侧各容许 0.02 m。
多视角记录同时保留最大和最小值。对有意嵌入的对象可在结构期望里
单列 `maxPenetration`，未声明时沿用 `maxContactGap`。像素投影的
`contactGapPx` 只作观察，透视下平底箱的前缘即使正确贴地也会越过中心接触行。
曲面支撑、动态扫掠与实体互撞需要另测。

在仓库根目录运行，输出目录按实际工作路径替换。

```sh
node tools/visual-repair-loop.mjs --shape ellipsoid --defect floating --out ../repair-float
node tools/visual-repair-loop.mjs --shape box --defect penetrating --out ../repair-depth
node tools/visual-repair-loop.mjs --shape box --defect penetrating --rollback-demo --out ../repair-rollback
```

候选必须回到接触容差内并通过保护检查才能保留。`after.png` 和
`metricsAfter` 均对应最终状态。全部回退时，二者回到原帧和原读数，
`parameterDiff` 为空，各候选的图和参数差异仍在 `attempts` 中可查。
这些测量只验证位置与保护机制，未衡量独立视觉偏好。
