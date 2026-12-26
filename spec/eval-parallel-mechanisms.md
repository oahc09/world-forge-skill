# 评测防自欺门（PARTIAL，2026-12-26 评测线新增）

说人话：`detail/skill-eval` 管记账（重复/装载/配对账/题集/分母过期），
本件管「这账能不能信」——能不能真跑、评审独不独立、换序判不判同一个人、
分数是不是刷出来的。实现 `detail/eval-parallel-gates`，单测
`tests/eval-parallel-gates.test.mjs`。阈值全是 estimated 起始带，
未经人工标注样本标定；本件只判证据账自洽，不判画面好坏。

## 1. tierFeasibilityAudit：Tier2/3 可行性与结论封顶
每项前置条件三态：`true`=实测具备、`false`=实测缺失、缺省=没查过。
没查过与缺失同判 BLOCKED——「不知道有没有 Docker」不许当有。
Tier2 需 embedding+chat 服务（语义去重；词面 TF-IDF 只是近似，不冒充）；
Tier3 需 agent 服务+隔离沙箱+题集+held-out 切分+配对两臂+等预算。
Tier3 非 READY 时结论封顶 PARTIAL：只许宣称记账自洽与方向证据，
不许宣称技能有效。本机 2026-12-26 实测：无 Docker、无密钥，
Tier2/3 双 BLOCKED，如实登记，不冒充真跑。

## 2. judgeIndependenceAudit：独立评审通道
硬伤（任一 FAIL）：评审 <2 名、同一 id 重复计数、作者本人当评审、
同 session（看过同一上下文）、未声明盲评、看过他人分数/生成过程。
警告（不误杀但须声明）：无呈现序种子、两评审同呈现序（位置偏差同向）、
评审与生成者同模型、全部评审同一模型（一致可能只是同偏见）。

## 3. flipProbeAudit：盲评左右翻转探针
每对判两次：原序 + 左右换序，赢家按候选身份（A/B）重映射后比对。
两序同选同一身份才算方向成立；翻转判弃权，不许记平局半分刷胜率
（`tieHalfWinRateA` 只作敏感性对照，不作标题）。起始带：翻转率 >0.25
或方向覆盖率 <0.5 判 FAIL；翻转 ≥4 且 ≥75% 单向倒向同一槽位判
位置偏差实锤（噪声翻转应两向大致均等）。依据：位置偏差研究中
换序翻转率可达两成以上，随机化顺序只是把偏差藏进均值，
逐对换序+只认一致胜场才暴露它。

## 4. pairedLiftStats：配对显著性
符号翻转置换检验（n≤20 精确枚举，超出确定性种子抽样 20000 次）。
n<6 判 INDETERMINATE：只报个案与方向。p≤0.05 且均值>0 才
LIFT_SUPPORTED。均值差再大、样本太小也分不清技能还是运气。

## 5. leakageAudit：答案泄漏
发给生成者的行含 expected/criteria/rubric/答案键即泄漏；
tune 与 held-out 题 id 重叠即 held-out 污染；无 held-out 判泛化未测。

## 6. antiGamingAudit：指标防刷分总门
硬伤清单：分母缩水无淘汰理由、事后改阈值、自评进宣称、单评审、
两臂预算比超出 [0.8,1.25]、锚漂移 >0.75、指标与二选一偏好反向、
best-of-N 未校正、重跑无预声明规则、held-out 被调、量表混比、
同批题既调参又宣称进步、地板维退步 >0.5 无根因。
阈值未预注册只警告（可能事后画线，须声明）。

## 7. claimCeilingAudit：结论封顶合成
五门（Tier3 真跑/评审独立/翻转/显著性/防刷分）全过才 CONFIRMED；
仅 Tier3 未跑封顶 PARTIAL；其余 DIRECTION_ONLY。
输出一句人话 + blocker 清单，报告直接引用，不手写更强的结论。

## 边界
PARTIAL：纯核+对抗探针验证（包外 validation/parallel-20261226/eval/，
30 轮：4 轮干净放行 + 26 轮刷分手法拦截，30/30）。
未做：Tier2 语义 embedding 真跑、Tier3 沙箱配对真跑（需密钥/Docker，
BLOCKED）；阈值未标定；评审独立性靠账本声明，账本造假查不到
（须台账抽查）；未登记进 SKILL.md/routing/catalog（并行线禁改共享，
待主线合并时登记）。
