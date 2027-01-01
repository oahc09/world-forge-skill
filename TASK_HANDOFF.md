# world-forge 任务交接 · 2027-01-01

## 从这里接手

本轮基于主仓库 `main` 的 `0755e71`（PR #2）。提交准备时本地与远端基线一致。主工作区含本阶段完整改动，旧的 `cindy/steady-einstein` 工作区有独立改动，避免从那里提交本批内容。先核对 `git worktree list` 和 `git status -sb`。

当前最重要的问题是**跨尝试恢复的证据链**。初雪复测已自然触发并实际调用生产入口，但最终候选和整轮任务给出了不同结论。先解决恢复语义，再扩大画质评测。

## 改动地图

| 范围 | 入口与用途 |
|---|---|
| 技能发现与追踪 | [技能入口](SKILL.md)、[追踪实现](adapters/trace.mjs)、[验证协议](spec/verification-pipeline.md) 区分触发、生产、补录、绕过及最终状态。Lite 需要原因码。 |
| Three.js 生产 | [生产入口](adapters/production.mjs) 的 `produceStatic` 负责 Standard 静态单候选。先跑灰模四门，合格才调用成片渲染。可注入 `repairStructure`。单候选不证明完成多案评选。 |
| 结构、材质与运动 | [资产索引](catalog/asset-index.md)、[风场示例](examples/field-study/README.md) 涵盖结构依附、分布、材质响应、镜头与运动。新增 direction.js、motion.html、props.json 和 repair.js 需要一起交付。 |
| 诊断与评价 | [视觉修复工具](tools/visual-repair-loop.mjs)、[四组评价协议](spec/eval-freeze-four-arm-mechanisms.md) 覆盖故障诊断、回滚和评价证据。 |
| 本机验证 | [岩石示例](examples/stone-study/README.md) 和 [浏览器入口](examples/stone-study/produce.mjs) 提供正负对照。[验证工具](tools/verify.mjs) 使用 stdin 传递语法检查清单，避免 Windows 长路径溢出。安装时同步 tests、tools、adapters 和示例。 |

## 验证与复现

在包根使用 Node.js 24。常规自检不需要 npm 安装。浏览器示例需要 Chrome 或 Edge，离线时将本地 Three.js 0.160.1 的 three.module.js 路径放在输出目录之后，放在 --negative 之前。

```sh
git diff --check
node tools/drift-check.mjs --strict
node --test --test-concurrency=4 "tests/*.test.mjs"
node examples/stone-study/produce.mjs ../stone-runs
node examples/stone-study/produce.mjs ../stone-runs --negative
node adapters/trace.mjs report ../stone-runs
```

- Windows、Node.js v24.14.0 环境下全量 1,740 项通过，零跳过。安装版 smoke 的 L0 通过，显式跳过包外 L2，整份报告 PARTIAL。
- 整理后的岩石示例正例进入 PRODUCTION，成片哈希与整理前一致。正例预期 PARTIAL，主体分离与密度有警告，未完成独立盲评和跨运行性能复核。负例故意让主体占幅越界，预期结构 FAIL 且无 candidate.png。两条命令都应以 0 退出。
- 真实 GPU 帧时和包外案例库未在本次提交准备中重跑。机器专属路径、会话记录、渲染图、浏览器缓存和安装备份留在包外。

## 初雪复测结论

同一自然语言输入，GPT-6.3 Astra Medium，540×960。旧版为 BYPASS，新版记录 natural、Standard、threejs 和 PRODUCTION。候选 `case-VfrUY2` 与交付图摘要一致，灰模通过，成片记录 2 次材质绑定、1 次密度采集。调用计数由场景上报。末次验证 50 PASS、2 WARN、6 UNVERIFIED、4 SKIPPED，候选 PARTIAL。

整轮 `run-2027-01-01-uWrS99` 仍为 FAIL / prior-attempts。多次单独重跑留下更早的 BLOCKED 和 FAIL，自动结构修复计数为 0。入口审计 RECORDED 仅证明触发记录完整。单人六维目测 79 → 82，作者图 93，不能据此声称普遍提升。

## 下一步与验收

1. **P0 恢复与收口**。在 [追踪实现](adapters/trace.mjs) 和 [验证测试](tests/verify.test.mjs) 区分独立候选和同题重试。保留失败历史，仅接受同题同臂、有明确前序和修复记录、原失败项逐一复验的恢复。追加无关成功记录或跳过旧失败项不能转绿。
2. **P0 真实修复回调**。接入一个可复现的灰模失效场景。断言首次失败、修改结构、复验成功后才产出成片。无有效改动和预算耗尽必须停止。
3. **P1 复测剩余两题**。海底列车和雨夜冷萃贩卖机尚缺新入口下的同题复测。固定提示词、模型、预算和分辨率，记录真实生成件调用、密度散布及贴图证据。两名独立评分者匿名评审，分别报告分歧和机制改动对画面的影响。
4. **P1 艺术表现**。优先检查灯光对邻近物件的照明、树枝与挂件依附、玻璃及湿地反射、景深与远景层次。用同机位单变量对照归因。
