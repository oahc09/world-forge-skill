# 视觉评价与自主修正闭环（09–14，visual-diagnosis-loop）

用途：把评审意见、差异定位、诊断、修复、保护、选优串成一条机械
闭环，六段共用同一套对象编号、区域、视角、帧证据和保护指标。
它要防的事故很具体：局部修好了，焦点、构图或氛围却退步了，最后
评审选回旧版，整轮白干（catalog/visual-diagnostic-examples.md
§3.1 水杯例：白点减少后杯内木纹抢走笔尖注意力，末批两位评审都
选回较早版）。纯核在 adapters/threejs/detail/visual-diagnosis-loop.js
（@approx，零依赖纯函数），单测 tests/visual-diagnosis-loop.test.mjs。
本核只判证据账是否自洽，不判画面好不好；阈值均为 estimated 起始
带，未经独立评审样本标定；真 GPU 未验。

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
