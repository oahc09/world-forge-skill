# 技能自评机制（PARTIAL，NVIDIA SkillEvaluator 方法沉淀）

来源：NVIDIA/SkillEvaluator（Apache-2.0，2026-12-24 本机只跑无密钥
Tier1 的 quality-check 与 harness-check；tier1 全量因安全扫描 300 秒
超时未完成，Tier2 语义去重与 Tier3 真 agent 对照需密钥/Docker 未跑，
包外报告 validation/skillevaluator-20261224/report.md）。只学三层方法、
原创实现 `detail/skill-eval`，不引入其代码。经验 R63。

为什么沉淀：跑一次工具只修了入口太胖（SKILL.md 72,123→11,975 字节、
复评 100 分、7/7 宿主可加载），但「规格内部重复多少、装载量各宿主
读不读得全、装上技能到底抬多少分」三问若不进包，下次还要靠外部
工具和人记得。这正对 §119 证伪三假设没答完的两处：重复度没量过、
skill 增益没有合成数据集+配对对照的标准账。

## 1. overlapAudit：规格重复对与孤儿（Tier2 的本地近似）

`overlapAudit(specs, {threshold=0.15, routedIds})`：specs 为
`[{id, text, routed?}]`。分词 = 拉丁词（小写、去停用词）+ 中文二元
组，TF-IDF 余弦两两比对，报 `pairs`（余弦 ≥ threshold 的重复对，
降序）与 `orphans`（无路由引用者：routed!==true 且不在 routedIds）。
阈值起始带 estimated：2026-12-25 对全包 149 份规格实跑，最高余弦 0.244（first-draft 本体/detail 对，属预期同族），阈值 0.15 报 15 对、0.35 报 0 对，故默认取 0.15；未对人工标注的重复/不重复样本标定，15 对未逐对人工判定；只报数、
不自动删——同族规格（水族/VFX 族）文本相近是预期，删不删由人判定
（原则 13 六出口）。这不是 Tier2 的语义 embedding 去重，只是零依赖
的词面近似，语义同构但用词不同的重复查不到，明说。

## 2. contextBudgetAudit：入口+装载量对宿主上限（Tier1 harness 账）

`contextBudgetAudit(entryBytes, specBytes, hostLimits)`：hostLimits 为
`[{host, limitBytes}]` 或 `{host: limitBytes}`。逐宿主判
entry+spec 是否超限，超限判 `degraded` 并点名（截断/分页/读不全
的风险宿主），全过才 pass。注意与 detail/astra-studio 的同名函数
分工：那件管单次任务的 token 悬崖交接，本件管技能包字节对宿主
装载上限；组装时按模块区分，不混用。72KB 入口对 64K 上限判降级
是 2026-12-24 实测事故的回归样本。

## 3. liftAccount：有/无技能配对增益账（Tier3 的记账法）

`liftAccount(pairs)`：pairs 为同题配对
`[{id, withSkill, withoutSkill, status?}]`（分数同量表）。
逐对判 win/loss/tie，报胜负平计数、平均差（只对完整配对算）、
`incomplete` 清单。纪律三条：缺一臂判 INCOMPLETE、永不算平局、
永不进平均分母（与 nanolize outcomeAccount 同账）；显式
`status:'timeout'` 判失败（timeout-failure，计负），不判缺口——
超时是跑了没跑完，与没跑分开记；INCOMPLETE 不为零时整账
`pass=false`，不许拿完整子集宣称增益。真跑 Tier3（合成题集+
沙箱配对执行）仍需密钥/Docker，登记未做，不冒充。

比较两个冻结版本的陌生题首稿时，先用 `transferAudit(plan, results)` 核对题单、历史变体、首次结果和复用方式，合格后复用上述配对计分。命令与输入格式见 [验证协议 §11.1](validation-protocol.md#111-搜索重设计与迁移的独立验收)。它只审计账目，不负责生成、去除语义近重复或评审。

## 4. evalDatasetAudit：合成题集可用性门

`evalDatasetAudit(cases)`：每题须带逐字 prompt（promptVerbatim
非空）、判据（criteria 非空）、held-out 标记（heldOut 必须显式
布尔，不许缺省猜），且整集至少一题 heldOut=true。缺任一项整集
判不可用并点名题号——没有判据的题集跑出的 lift 是假数，没有
held-out 的题集测的是背题不是泛化。

## 5. catalogSnapshotAudit：外部目录分母快照纪律（附带）

`catalogSnapshotAudit(specHead, today)`：吸收外部目录型项目
（预设/菜品/技能目录）的规格头须记快照日期（YYYY-MM-DD）、计数
口径、作者自述标记；无日期或超 30 天判 stale，口径漂移
（如 289→335）判「需更新」不判错误。FoodsJS/Eteru 两次分母
过期（§133）是本条的事故样本。

## 边界

PARTIAL：纯核单测在 tests/skill-eval.test.mjs；overlapAudit 已对
全包规格实跑一次报数（§133 台账），但阈值未标定、重复对未逐对
人工判定；Tier2/Tier3 真跑未做；本规格只证明记账法自洽，
不证明技能有效——有效性仍看配对盲评与 held-out（§119）。
