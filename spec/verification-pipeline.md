# 验证通路（分层单一入口，2026-12-17 重构）

> 病灶：验证件散落——5 个门工具、案例库 rerun、独立评审、定数台账
> 各跑各的，门可绕过（declare 无解析器、stats 自报、图码不绑定、
> 跳层不声明），结论口径靠人记。本文件把它们串成一条通路，
> 单一入口 `tools/verify.mjs` 聚合既有门，不重写已验证门。
> 三方对比的案例抓取/两臂生成/评审口径仍以
> spec/validation-protocol.md 为准；评分判定法见 spec/score-loop.md；
> 审计八项见 spec/audit-checklist.md；踩坑检查点见 spec/pitfalls.md。

## 1. 分层通路（L0→L4，顺序不可跳，跳层须声明）

适用性先由路由判定（spec/routing.md 启用阶段表）：研究型/工具层任务的画面段（灰模/渲染/像素门）为不适用，不是跳层；本通路 L0–L4 是技能包/产物验证层，与任务形态无关地适用。适用层跳过才走 --skip 声明并降 PARTIAL。

| 层 | 输入 | 输出 | 判据 | FAIL 处置 | 成本档 |
|---|---|---|---|---|---|
| L0 静态 | 技能包源码/文档 | drift/lint 自检/语法冒烟/单测报告 | drift-check --strict PASS；adapters+tools 语法全过；单测全过（smoke 只 gates+verify，standard/full 全量） | 修漂移/修代码，不改口径 | 快速（秒级） |
| L1 机械门 | 截图/declare/stats/density/scores | 负对照+门报告 | 负对照坏样本必被抓（门失效先报门坏，整层结论作废）；frame/pixel/density/separation 门过（基线逐题 density/separation 分母分开报，缺指标/无声明框 PARTIAL）；declare 机读解析必填齐；stats 来源分级；candidates scorer schema；人工看图项占位（standard/full 无 --manual 记 UNVERIFIED） | 回生成段修画面/补 declare/补 density 指标，不调阈值过关 | 快速（负对照+基线门） |
| L2 复跑对照 | 案例库 registry 选定集 | 新截图+双门+基线 MAD+图码绑定 | 入口存在、截图成功、双门过、绑定哈希记录；报告绑定本轮 runId+新 runs 目录+案例集精确匹配，旧报告不复用、子进程失败优先 FAIL、空选集 FAIL；基线预期/实查/无登记/文件缺失分开报；MAD 只作漂移信号须亲眼看图；超时 BLOCKED 不挂死 | BLOCKED 如实报并定位依赖/超时，不假装通过 | 标准（单题秒级–100s）/全量（303 题） |
| L3 独立评审 | 候选帧+规格 或历史定数 | 五维分/Δ/胜场/达标比/地板维 | scorer 必须独立+盲评（author/单评/非盲 = PARTIAL）；提升三判据 Δ>0、胜场过半、无灾难退步 | 未证实提升写明根因，不挑题重算 | 标准（评审人力） |
| L4 终判报告 | L0–L3 全部 items | report.json+report.md（schema v1） | 终判聚合规则见 §3；未验证/跳过逐条列；地板维单列不取平均掩盖 | 不达标如实报，不缩分母 | 快速 |

哪层可跳：
- **smoke 档合同** = L0（快速子集）+ L1 负对照 + L2 smoke 集；
  L3 与人工看图项不在合同内，报告声明 SKIPPED 不降级——smoke
  只验修复不验提升。显式传入的 --density/--lint/--shot/--manual
  在 smoke 档也必跑，不因合同外静默丢弃。
- **standard 档** = L0 全量 + L1（负对照+选定集基线 frame/pixel/
  density 门+declare+人工项占位）+ L2 选定集 + L3（--scores
  新鲜评审或 registry 历史配对定数，历史分必须标注非新鲜）；
  L3 缺席、density 指标缺失、人工项未声明任一在场结论 PARTIAL。
- **full 档** = standard + L2 全集（303 题）；L3 缺席 PARTIAL。
- 主动跳层 `--skip L2 --skip-reason <理由>`：无理由拒跑（exit 2）；
  有理由结论降 PARTIAL，跳过项进未验证清单。PARTIAL 不冒充 PASS，
  SKIP 不计 PASS，缺指标不缩分母。

## 2. 单一入口

```bash
# 修包后快速验修复（默认 smoke 集，缓存开）
node tools/verify.mjs --level smoke
# 标准层跑一集（全量单测+基线门+复跑+历史配对定数）
node tools/verify.mjs --level standard --set heldout
# 新鲜独立评审选优（每个候选包含 reviews 与原始分）
node tools/verify.mjs --level standard --set smoke --scores scores.json
# 新场景帧门束（段7/8 机械化）：lint+frame/pixel/form+density+绑定+人工声明
node tools/verify.mjs --level standard --set smoke \
  --declare declare.json --stats stats.json --density metrics.json \
  --lint scene.js --shot shot.png --entry index.html \
  --subject 0.28,0.21,0.72,0.79 \
  --bypass bypass.png --manual review.json
# 单题 / 声明与统计与密度单查 / 图码绑定 / 负对照自检
node tools/verify.mjs --level standard --case versus4/pacman-skill
node tools/verify.mjs declare declare.md
node tools/verify.mjs stats stats.json
node tools/verify.mjs density metrics.json
node tools/verify.mjs separation shot.png --subject 0.28,0.21,0.72,0.79
node tools/verify.mjs separation shot.png --declare declare.json  # 无框 PARTIAL
node tools/verify.mjs binding index.html shot.png --query v=over
node tools/verify.mjs self-test
```

参数：`--set smoke|versus|heldout|mechanism|finished|system|history|all`、
`--case <id>`、`--limit n`（截断选定集并在报告声明非全集）、
`--case-lib <path>`（案例库在包外研究目录，默认探测
维护者本机默认探测路径 `~/workspace/research/astra-theory-kb/case-library`（外部使用者请传 `--case-lib`）或环境变量
`WORLDFORGE_CASE_LIB`；找不到 L2 记 BLOCKED，L0/L1 照常）、
`--declare/--stats/--scores <file>`、`--density <metrics.json>`
（单场景 metrics 或逐题映射 {cases:{caseId:metrics}}，显式传入
必跑）、`--lint <file>[,<file>]`（可重复）、`--shot <shot.png>`
（frame/pixel/form/target-advisory 门束，`--night/--mono` 透传
pixel）、`--entry <index.html>`（与 --shot 成对图码绑定）、
`--bypass <shot.png>`（与 --shot diff --expect-change 对照）、
`--manual <review.json>`（人工看图声明，schema 见 §4.8）、
`--subject x0,y0,x1,y1`（主体分离门 declared 框，归一化紧贴主体；
缺省读 declare `subjectBox`，见 §4.9）、`--subject-waive <理由>`
（分离门显式豁免，记 WARN 不计 PASS）、
`--jobs n`、`--cache|--no-cache`、
`--skip Lx --skip-reason <text>`、`--dry-run`（L2 只查入口）、
`--out <dir>`、`--json`。
主体与背景同色、色相代理失效时，对 `--shot` 显式加
`--form-hero-box`。形体门与主体分离门共用 `--subject` 或 declare 的
`subjectBox`，形体门按 `heroWidth` 或 `heroShare` 对账。声明框缺失
或非法时保留未通过状态，截图仍需通过主体分离门。

用 `--shot shot.png --declare declare.json` 时，顶层可选对象 `lighting4` 按下列规则传入 frame-gate，见 [模板](spec-templates.md)。框均为左上原点的归一化数组 `[x0,y0,x1,y1]`，各值在 0–1 内，宽高须为正。

- `sceneClass` 为 `night` 或 `bright` 时传 `--scene`，检查相应光照及平涂邻域。`day` 或缺省只报全图像素量。`--night` 仍独立控制 pixel-assert。
- `groundRoi` 传 `--ground-roi`。布尔值 `expectReflection` 为 true 时必须有地面框并启用 `--expect-reflection`，为 false 或缺省时地面读数记 METRICS。
- `contacts` 为数组，每项用物体框 `box` 和归一化支撑面高度 `groundY`（0–1）传 `--contact`。可选布尔值 `shadow` 为 true 时加 `:shadow`，仅在亮地面使用。

上述字段非法则声明校验 FAIL。未提供该块的旧输入继续运行基础帧门。`frame-gate:shot` 的 JSON `value.metrics` 保留像素量，`value.lint` 列出实际检查，WARN 和 FAIL 进入帧门结果。未测项不能声称专项通过。反光对位、影向和主体细节仍需按 [渲染质量 §5](render-quality.md) 看图和对照复核。

旧入口保留兼容：各门工具与案例库 `rerun.mjs` 独立可跑，
verify 只聚合不替代；历史定数不被复跑覆盖。

## 3. 报告 schema 与退出码

报告落 `<case-lib>/runs/verify-<时间戳>-<runId>/report.json+report.md`
（无案例库时落当前目录）。schema `worldforge-verify/v1`：
`runId/level/set/case/verdict/totalMs/counts/items[]/floorDimBelow3/unverified[]`；
每 item：`layer/name/status/detail/ms/evidence/value`，
status ∈ PASS/FAIL/WARN/BLOCKED/UNVERIFIED/SKIPPED/CACHED。

终判聚合：任一 FAIL → **FAIL**；否则任一 BLOCKED → **BLOCKED**；
否则任一 UNVERIFIED 或主动跳层 → **PARTIAL**；否则有 WARN →
**PASS_WITH_WARN**；否则 **PASS**。
退出码：0 = PASS/PASS_WITH_WARN，1 = FAIL/PARTIAL，
2 = BLOCKED/用法/IO。机械 PASS 不代替看图，自评不代替独立评审，
真实 GPU 未实测一律 UNVERIFIED（SwiftShader 截图时间不是帧时间）。

### 独立 WebGL2 硬件验证

从包根运行，Node 24+，不需要 npm 包。自动查找 Chrome、Edge 或 Chromium，
可用 `WORLDFORGE_BROWSER` 指定可执行文件路径。每次使用临时浏览器配置，
通过本机调试端口在空白页执行，结束后清理。默认单测和 verify 均不启动它。

```sh
node tools/gpu-verify.mjs
node tools/gpu-verify.mjs --software-control
```

标准输出为 JSON。核对 renderer 和 backend，软件负对照应见 SwiftShader
且为 BLOCKED。若负对照仍使用硬件或未创建上下文，不算完成软件反例。
硬件识别依赖浏览器公开的渲染器名称，先排除已知软件和虚拟后端，
再匹配已知硬件系列。无法识别时保守阻断。此判定不提供硬件身份证明。

- PASS（0）要求 WebGL2 硬件后端、ocean-gpu 五组程序编译链接成功，
  FOAM 实绘 512×512，RGBA8 全量回读每通道误差 ≤1，并取得 12 次有效 GPU 计时。
  上帧泡沫清零，导数贴图 G 为斜坡，预期红通道为 clamp(round((255−G)×1.03),0,255)。
- FAIL（1）表示编译、链接、绘制、上下文或像素错误。PARTIAL（1）表示硬件绘制通过，
  计时扩展缺失或有效样本不足。BLOCKED（2）表示软件、未知后端、负对照模式或环境不可用。
- 预热 5 次，使用 EXT_disjoint_timer_query_webgl2 的 TIME_ELAPSED_EXT，
  异步读取，丢弃 disjoint、超时和非正值，最多尝试 24 次。报告毫秒原样本、
  中位数和最近秩 P95。每个样本仅含一次 FOAM 绘制，不含编译、回读、合成或呈现。
  不外推整场景 FPS，也不替代 L2 案例、人工看帧或独立评审。

### 整场景耐久与释放检查

在独立终端启动 `node examples/field-study/serve.mjs` 或
`node examples/stone-study/serve.mjs`，端口换成终端输出的值。

```sh
node tools/gpu-verify.mjs --scene "http://127.0.0.1:18735/?probe=1&width=1920&height=1080&pixelRatio=1&quality=high" --warmup 30 --samples 120 --target-p95 16.7 --soak-seconds 120
```

`--soak-seconds` 可选，取 1–3600 整秒。先完成整帧 GPU 计时，再按墙钟
持续驱动场景（目标约每秒 60 次提交），每秒读取一次资源计数，末尾调用
`dispose()` 并复测。A/B/A 时每段各执行一次。计时段的 P95 不代表整段
耐久窗口。报告中 `timingVerdict` 是计时结果，`soak` 保存实际毫秒数、
帧数和窗口原始记录，`resourceLifecycle` 单判稳定性，两项都过才可 PASS。

场景钩子 `resources()` 应提供首次渲染前的 `coldBaseline`、实时 `current`
（均含 geometries、textures、programs）和累计释放数 `disposed`。运行期
末次计数不得高于计时后的首次计数，释放后不得高于冷基线，容差 0。
缺少时长、采样或基线证据则 BLOCKED，释放未证至多 PARTIAL。
计数仅覆盖渲染器记录的三类对象，不测驱动显存字节、JS 堆或进程长期稳定性。
详细接口见 spec/eval-freeze-four-arm-mechanisms.md §4。

## 4. 堵绕过（全部进通路）

1. **declare 解析器**（`verify.mjs declare`）：declare.md 散文数值带
   与 declare.json 结构化双格式机读解析——hero 色（或 no-hero 理由）、
   性能预算档、≥3 个数值靶为必填，缺一 FAIL，形体门/预算门无据
   不许进下一段；ambient/阴影墙账、hero 占幅带缺失记 WARN。
   历史 declare 先于机读规范：基线门层不可解析记 WARN 不追溯误杀，
   新题显式 `--declare` 传入不可解析即 FAIL。推荐新题直接写
   declare.json（heroColor/heroWidth/budgetTier/targets/ambient）。
   方向三字段（conceptId/subjectBudget/assetRoute，spec/visual-design.md
   §4）解析在场性：缺失记 WARN 不 FAIL（历史 declare 无此字段，
   不追溯误杀；新题报告须声明），assetRoute 给了但非
   procedural/hybrid 枚举记 FAIL，subjectBudget 五份额和偏离
   100 超 ±1 记 WARN。subjectBox 主体框可选（§4.9）：缺失 WARN
   且 separation 记 UNVERIFIED，给了但非法 FAIL。
2. **stats 来源分级**。接受 mobile-low、mobile-mid、mobile（别名）、desktop、hero 档，tris、drawCalls 必须是非负安全整数，texMB 与探针耗时必须是非负有限数。预算按原始数值判定。
   `verify.mjs stats` 单独检查格式、来源声明和预算，`verified: false` 表示尚未核对采集证据。
   provenance、measuredBy 或 source 须完整匹配 renderer.info、renderer.info measured by rerun harness、rerun、harness、rerun.statsMeasured 或 window.__worldforgeStats。兼容新版枚举 rerun-harness、measured、实测、renderer.info measured via shot harness 和结构化 {kind: "measured", method: "renderer.info" 或 "rerun-harness", evidence}。仅提供 evidence 字符串不能证明实测。
   主通路 `--stats` 还要求同轮非缓存案例的 statsMeasured 与 tier、tris、drawCalls、texMB、probeCapture、pixels、shadowMapSize、postPasses 和 transparentOverdraw 一致。多题时在 stats.json 指定 caseId。缺少证据记 UNVERIFIED。
3. **候选原始评分**由 first-draft-gate 核验。每个候选填写
   `candidates[].reviews`，单条记录为 `{id, role, blind, scores}`。
   `id` 为稳定且非空的评审标识，同一候选内去除首尾空白并忽略大小写后须唯一。`role` 填
   `independent` 或 `reviewer`，`blind` 为 `true`。
   `scores` 含 `hook`、`composition`、`light`、`material`、`motion`
   五项有限数值（1–5）。不适用维由顶层 `notApplicableDims` 和
   `notApplicableReason` 预声明。每个候选至少两条完整的独立盲评，
   以逐维均值计算排名并报告逐维和加权总分极差。作者评分、重复标识、
   非盲评、缺项和旧版汇总分均使结论降为 `PARTIAL`。胜者分低于 3.5
   记一稿未成立。无合格胜者或独立盲评记录不全时，筛选增益留空。
4. **复跑和图码绑定**。`--dry-run` 只检查入口，成功仍记 UNVERIFIED。空选集、缺失案例 ID 或重复 ID 失败。基线截图缺失逐项列出，不能跳过后算全过。
   verify.mjs 为子进程提供 `WORLDFORGE_RUN_ID` 和 `WORLDFORGE_REPORT_PATH`（父目录已创建）。包外 rerun.mjs 须将 JSON 写到指定路径，顶层包含 runId（原样回传）、total、pass、results。非零退出不读取报告。旧版未写指定报告时记 UNVERIFIED，禁止拿历史报告补位。
   results 与选中案例逐项对应，每项包含 id、status 和 binding。binding 取 `node tools/verify.mjs binding <入口> <截图> --query <本轮查询参数> --json` 的完整输出，无查询参数时省略 --query。截图可用绝对路径或相对本轮报告目录的路径。核对入口与截图的 SHA-256 前 16 位十六进制、参数指纹及 query，并在该截图上重跑 frame/pixel 两门。
   PASS 可附 statsMeasured 采集对象。CACHED 必须注明 cacheSource，禁用缓存时不可采信。CHECK 待复核，BLOCKED 阻塞，未知状态失败。主报告 items[].evidence 记录复跑报告路径。
5. **负对照进通路**：L1 先跑合成坏样本（纯黑帧、注释吞代码、
   author scorer、缺必填 declare、自报/伪实测 stats、缺维+匿名
   评审、负数 perf、density 稀疏/缺指标/异常指标、人工声明不
   完整、lint 自检、separation 同色伪装 FAIL/好主体 PASS/坏框
   拒绝），坏样本抓不住 = 门坏，整层结论作废先修门。
   不能 FAIL 的门不是门。
6. **density-gate 进通路**（段8 三门齐）：standard/full 基线逐题
   跑 density-gate，单独 item `density-gates:<set>` 报分母——
   预期（选定集全集）/全指标实查/部分指标 PARTIAL/无声明指标
   仅 edgeShare 实测 PARTIAL/无基线不可测/FAIL 分开计数，缺失
   不缩分母、不计 PASS，终判随之 PARTIAL。指标来源逐字段可
   指认：声明指标（parts/预算/gradientRatio/seamRatio/tris，
   截图测不出）来源优先级 `--density` 逐题映射 > registry
   `densityMetrics` 字段 > 案例目录 `density.json`；registry
   现无该字段时如实记缺失，禁止编造预算指标凑 PASS，补齐路径
   是给案例登记 densityMetrics 或传 --density 映射。edgeShare
   由 pixel-assert 对基线图/--shot 实测并覆盖声明值（差 >0.02
   记录在案），防自报冒充。`--density` 显式传入任何 level 必跑：
   单场景 metrics 直接判，逐题映射覆盖选定集且未覆盖条目也
   逐题跑不静默丢弃；文件缺失/不可解析 BLOCKED、形态无效
   FAIL。`--shot` 无 --density 时 density 只测实测 edgeShare
   一项记 PARTIAL。density-gate 支持 `--json` 机读输出，文本
   模式向后兼容；`verify.mjs density <metrics.json>` 单查。
7. **段7/8 新场景门束进通路**：`--lint` 显式文件必跑 lint
   （perf 已随 --stats）；`--shot` 必跑 frame-gate+pixel-assert，
   declare 在场且 hero 已声明时跑 form hero 实测（bbox/share 对
   declare 带），target 固定带只作 advisory WARN（靶以 declare
   为准，MISS 不 FAIL 也不冒充 PASS）；`--entry` 与 `--shot`
   显式场景模式必须成对图码绑定，单给记 UNVERIFIED；
   `--bypass` 与 `--shot` 跑 diff --expect-change，假机制
   （同图/微差）FAIL。candidates 评分完整性在 L3 既有 schema
   外加候选帧登记核：candidates[].frame 登记时查存在+哈希互异
   （同图冒充变体 FAIL），未登记记 WARN 明示变体真不同未机械核。
8. **人工项占位**：亲眼看帧、灰模剪影、构图审查、主体可读
   不能机械化，不默认 PASS。standard/full 无声明时 item
   `manual:visual-review` 记 UNVERIFIED（终判 PARTIAL）并列
   报告字段要求；smoke 合同外记 SKIPPED 不降级。声明文件
   `--manual review.json` schema：
   `{reviewer, frames:[path|{path,sha256}], checks:{eyeball,
   silhouette, composition, legibility: "pass"|"fail"}}`，
   机械只验完整性（reviewer 非空、frames 至少一帧且路径存在
   或 sha256 合法、四项齐全），缺项 UNVERIFIED、任一 fail 即
   FAIL、齐全 pass 也只证明声明完整不证明判断正确。渲染质量链
   逐项核、审计清单逐项报数值、keep/change 与回滚点同属人工
   账，结论报告须逐条列，未做项结论只能 PARTIAL（见 §8）。


9. **subject-separation-gate 进通路**（2026-12-20 接入，主体可读
   地板门）：declared 主体框为可选输入，来源优先级
   `--subject x0,y0,x1,y1` 显式 > declare `subjectBox`
   （declare.json 字段 `[x0,y0,x1,y1]` 或 `subject:{box:[...]}`；
   declare.md 行 `subjectBox: 0.28,0.21,0.72,0.79`）> registry
   逐题 `subjectBox`（或 `subject.box`/`rerun.subjectBox`）>
   案例目录 declare.md 的 subjectBox。框须归一化 0–1、x1>x0、
   y1>y0 且紧贴主体（松框稀释分离指标）；给了但非法记 FAIL，
   不静默降级成无框绕过。**无框记 UNVERIFIED/PARTIAL 不假
   PASS**：auto 显著性估计可能选错主体（门内封顶 WARN），
   verify 不跑 auto 作正式判定；补框或显式豁免
   （`--subject-waive <理由>` / declare `subjectWaive`，记 WARN
   不计 PASS）才收口。`--shot` 门束必跑 separation item；
   standard/full 基线逐题 item `separation-gates:<set>` 报分母
   ——预期/declared 实查/无声明框 PARTIAL/无基线不可测/FAIL
   分开计数，缺失不缩分母，终判随之 PARTIAL（registry 现无
   subjectBox 字段时如实缺失，补齐路径是登记逐题框）。
   `verify.mjs separation <shot> [--subject ...] [--declare f]
   [--waive r]` 单查：无框 verdict PARTIAL exit 1。阈值 n 口径：
   校准 n=16（11 真图+5 合成），含 held-out 3 张 declared 判定
   n=19 误杀/漏检双零（旧账本「校准 n=19」已对齐）。门测
   占幅/有效分离/ΔE/轮廓对比，不测轮廓可命名/遮挡/主体选对，
   PASS 不代替亲眼看图（人工项 legibility 仍在）。

10. **保真/材质/校准三声明门 + 组装/检索账进通路**
    （2026-12-21 根因回填：三门此前不在单一入口，跑不跑
    靠执行者记得；145 adapter 实渲组装率 0/145 无人对账）。
    L1 item `fidelity-gate`/`material-floor-gate`/
    `score-calibration-gate` 输入来源：显式
    `--fidelity/--material/--calibration <json>` > declare
    JSON 对应段（`fidelity` 或顶层 items / `material` 或
    顶层 pieces / `calibration`）；给了 `--declare` 或
    standard/full 却无输入记 UNVERIFIED/PARTIAL 进分母，
    smoke 无 declare 记 SKIPPED 不降级；门 verdict
    PARTIAL 记 UNVERIFIED 不计 PASS。材质件省略 role 按 support 强制标定。盲评分须为非空维度表，逐项为 [1,5] 有限数，复评须保留原始独立盲评及其维度。`assembly-ledger`
    item 机械对账 declare `assembly{adaptersUsed[],
    handwritten[]}` + `specsRead[]` 与 `--entry` 实际
    import（注释、普通字符串和未使用的 importmap 映射不算，重复计入同一件 FAIL）：声明用了 entry 没 import FAIL、
    `assetRoute=hybrid` 零组装 FAIL、`specsRead` 指向
    包内不存在文件 FAIL、实际 import 未入账 WARN；
    组装率 = adaptersUsed/(adaptersUsed+handwritten)
    只报告不判阈值（先入账积累分布，无标定靶不编造
    及格线）；`verify.mjs assembly <declare> [entry]`
    单查。负对照同批进 L1（空白大面+虚空背景、平涂
    hero、自评交付、组装声明未兑现、hybrid 零组装+
    检索造假、齐全组装账 PASS）。

### 包外 rerun.mjs 接入

在本轮所有任务完成后、退出前调用一次。保留原有命令行、截图、双门、缓存判定和独立运行报告。以下 `results` 指当前进程采集的结果，禁止从历史目录选取最新报告。只在受信任的 verify 父进程设置协议地址时动态导入，也可以把 `adapters/rerun-protocol.mjs` 放在案例库内并直接静态导入。

```js
if (process.env.WORLDFORGE_PROTOCOL_URL) {
  const { writeRerunReport } = await import(process.env.WORLDFORGE_PROTOCOL_URL);
  writeRerunReport(results);
}
```

- 每项传入 `id`、`status`。对 PASS 和 CACHED，传入入口 HTML 绝对路径 `entry`、截图绝对路径 `shot`、实际采集参数 `params`（含字符串 `query`，无查询时为空串，另带实际 viewport 和 wait）。要在写报告前保留对应文件，避免后续案例覆盖同名截图。
- PASS 仅传页面实采的 `statsMeasured`，没有就省略。缓存首次写入时可用同模块的 `binding(entry, shot, params)` 保存指纹。CACHED 要传原始 `binding` 和非空来源字符串 `cacheSource`。无指纹的旧缓存应重新截图，不能就地补签。缓存数据不参与本轮实测。
- CHECK、BLOCKED、FAIL 可传 `detail`。写入异常应保留非零退出码。模块不扫描旧报告，不覆盖已存在的目标文件。独立调用且两个运行变量均缺省时返回 null。
- 本地验证命令为 `node tests/verify.test.mjs`。测试在临时案例库中运行子进程，仅覆盖协议与门禁。真实接入还需用实际案例分别验证首次运行、缓存命中和 `--no-cache`。

## 5. 定数结构化与口径

逐题定数在案例库 registry（`score/scoreSrc/scoreKind/dims/
variantScores`），来源必须是可指认的独立评审记录（scores.json
五维、blind-scores、report/log 逐题分），解析不到标 null + docs
指路，不编造；自评、专项分、机制专项分不冒充总分；变体分记
variantScores 不错配基线 id；集级定数（setScores）与逐题分开，
达标比/胜场按 validation-protocol §6 口径，A/B 级提示词不混算
不声明。L3 历史配对限本轮实际选定的题，可在同集合查回该题的
bare 或 skill 另一臂。报告列出配对案例 ID 和选题覆盖数，再按
有效配对算 Δ、胜场、灾难退步。缺配对或同一臂有多条时记证据缺口。
历史配对分始终标注非本轮新鲜盲评。

## 6. 性能：并行、超时、缓存

- 并行：rerun `--jobs n`（默认 2）轻场景并行，重场景串行
  （waitMs≥15000 或 heldout/system 集或已知重题）——重场景
  SwiftShader 单题可达约 100s，并行负载曾致 ridge/glass 超时。
- 超时分档：每题超时上限（轻/重分档），超时记 BLOCKED 继续
  下一题，不挂死整集；verify 层总超时 standard 1h/full 4h。
- 缓存：`--cache` 按绑定哈希（入口+query+viewport+wait+基线图+
  门参数）跳过未变且上次 PASS 的案例，标 CACHED 并注明来源
  时间；`--no-cache` 强制重跑。源码一变哈希即变，缓存自动失效。
- 成本档参考：smoke（L0 快速+L1 负对照+L2 五题，缓存命中后
  分钟内）、standard（一集复跑+全量单测）、full（303 题，
  预留小时级，勿与重任务并行）。

## 7. 验收（本通路自身）

- 负对照：`verify.mjs self-test` 全过（21 项，含方向三字段三项、separation 三项）+ `tests/verify.test.mjs`
  （declare 齐/缺、stats 自报/实测、binding、跳层无理由拒跑、
  跳层声明降 PARTIAL、坏 level 拒跑、density 稀疏 FAIL/缺指标
  PARTIAL/正常 PASS 不误杀、--density 显式必跑、基线 density
  分母三开报、separation declared 好 PASS/伪装 FAIL/无框
  UNVERIFIED/坏框 FAIL/基线分母、--shot/--lint/绑定/人工声明门束）+
  `tests/gates.test.mjs` density-gate 直测（稀疏/缺失/部分/
  异常/文本兼容）。
- 实跑：smoke 档整跑 + standard 档至少一集，报告落 runs/；
  drift-check --strict PASS、全量 tests 过。standard 档在
  registry 未登记 densityMetrics 且无 --manual 声明时终判
  PARTIAL 是预期口径（密度与人工两项未验证），不是回归。
- 残差如实列：MAD 对动画题只是漂移信号须亲眼看图；逐题定数
  未解析部分在各集报告里；真实 GPU UNVERIFIED。

## 8. 靠自觉清单处置（SKILL 11 段+1.5/1.6 段对照）

| 段 | 原靠自觉项 | 处置 |
|---|---|---|
| 1 路由 | 原型判定、四要素齐全 | 人工（查表判断）；verify 无输入可核，报告须声明原型与启用表，未声明结论 PARTIAL |
| 1.5 视觉设计 | 概念案真不同、选优判者、输案留档 | 人工账：concepts 记录逐案六字段+量表分；declare 解析器核 conceptId/subjectBudget/assetRoute 在场（缺失 WARN，§4.1），真不同与潜力判断人工/独立评审 |
| 1.6 主体结构研究 | 对象规格五组字段、身份清单、四关 verdict/judge | 人工账：subjectSpec 指认+对象规格逐组核对、四关帧在场与特效开关声明人工核（现解析器未核 subjectGates，不冒充机械化，spec/object-analysis.md §4）；形态/结构/材质判断亲眼 |
| 2 declare | 数值靶/预算落盘 | 已机械：declare 解析器必填 FAIL（§4.1），方向三字段缺失 WARN；参考图采样抄靶仍人工定靶 |
| 3 灰模形体（轮廓关+结构关） | 主角剪影/内外结构真实/配角非团块/纵深三层 | 半机械：--shot+declare 跑 form hero bbox/share 实测、灰模帧在场与开关声明人工核；剪影/结构判断进人工项 silhouette（§4.8） |
| 4 多候选 | 变体真不同、量表预声明 | 半机械：candidates 帧登记时哈希互异核（§4.7），未登记 WARN；变体轴质量人工 |
| 5 生成组装 | 产物可运行、混合体来源声明 | 案例靠 L2 复跑机械核；新场景可运行靠浏览器实跑（verify 外），来源声明人工账 |
| 6 渲染质量链 | 逐项核布光/IBL/阴影/材质/后处理 | 人工账：报告逐项列，未做 PARTIAL；可测子项（form/target/pixel）已进 L1 |
| 7 lint/perf | 交付前必跑 | 已机械：--lint 必跑、--stats perf+来源分级、lint 自检进负对照 |
| 8 像素/帧门 | frame/pixel/density/separation 全过+亲眼看帧 | 已机械四门（§4.6/4.7/4.9；separation 无框 UNVERIFIED）；亲眼进人工项 eyeball/legibility 占位 |
| 9 独立评审 | 五维质量+五维卓越评分、地板维、胜者成立 | 已机械 schema（scorer 独立盲评/五维齐全/地板维单列）；卓越量表（spec/score-loop.md §8）暂人工账随评审报告，评分判断本身独立评审人工 |
| 10 只修 FAIL | keep/change、一轮一变量、回滚点、check/bypass | 半机械：--bypass diff 抓假机制；改动面与回滚点人工账，报告须列 |
| 11 停机/报告 | 瓶颈归因、成本账、未验证清单 | 半机械：verify 报告自动列未验证/地板维/计数；归因与成本账人工，缺账结论 PARTIAL |

## 多策略修复复验（T31–32）

`detail/diagnosis-executor.js` 的 `runDiagnosisLoop` 保留未传轮次时的旧行为。显式传 `budget.maxRounds` 后默认在同一基线上试不同变量，再试同一变量的剂量。每轮从当前保留场景重渲，`refreshOpinion` 根据新观测重算建议，`render` 可更新支撑点和实测值。按实测增益排序，保护项与轮前、初始基准对照。若提供 `viewScores`，前后必须同视角配对，复用 `loop30-polish.roundDecision` 禁止任一视角退步。达标、无进展、轮次或渲染预算耗尽均写入 `ledger.stopReason`。`ledger.experience` 记录原因、变量、增益、保留或回退及证据引用，供复查，不能直接当作跨题有效规律。

`tools/visual-repair-loop.mjs --defect compound` 从同种子的参考场景注入四个故障。先沿支撑法线消除离地，再比较移机和改视场角，按主体占幅与深度共同验收透视。其后以台面亮度复核曝光，最后在几何对齐后核对主体粗糙度响应。每步都重渲正侧视角并逐项保护，最终检查全帧残差，任一步未达标则恢复到原缺陷场景。可加 `--rollback-demo` 强制构图保护触发。输出目录建议每次单独指定，按 `report.json` 的帧清单核对，避免混入旧帧。软件渲染器的受控参考、声明的名义参数和机械残差只验证修复机制。真实硬件路径见 [风场研究](../examples/field-study/README.md)。

## 逐题生产与复验

静态 Standard 单候选从 adapters/production.mjs 导入 produceStatic，调用示例见 examples/stone-study/produce.mjs。传 out（已 launch 的运行目录）、declare、primary（题材规格路径数组）、adapters（计划使用的生成件名数组）和 render(phase, ctx)，可加 sceneEntry 对账入口导入、repairStructure 修复结构。按下文返回帧证据。入口填充 Standard **计划**并核算规格字节，不代替实际概念设计、三候选生成和独立评审。先按题材修改计划和渲染器，不能用示例的画面和账本替代本题证据。

Node 从 adapters/production.mjs 导入 produce。每次传入 caseId、arm、plan、declare、out、trigger、renderGray、repairStructure、generate。适用于提供 subjectBox 和 heroWidth 的 Three.js 主体场景，declare.id 与 caseId 一致。trigger 记录实际来源，脚本显式执行不得写作宿主自动触发。按实际版本更新 plan.specLoad.totalBytes。

- renderGray 和 generate 返回 {png,stats,calls,device}。png 为 Buffer，stats 记录 tier、tris、drawCalls，calls 为实调计数，例如 { 'forms/tent.js#tent': 1 }。入口记录实际文件摘要，读取文件不证明模型采用了内容。调用计数由宿主探针提供。
- 灰模任一门失败时，repairStructure 接收 failed、gates、shot，修改结构并返回非空说明。重新渲染、逐门复验，默认最多一次，最多两次。没有回调或预算耗尽时停止。四臂运行的真实技能臂必须提供 prepareGray(ctx)，可返回省略 generate 的 produce 结果。失败臂与缺失子臂保留在分母。
- generate 另交 material 和 density。用 materials/material-router.js 的 bindSurface 绑定后，以 surfaceEvidence(mesh) 读取 maps、标定来源、物理尺寸及参数。传入真实 screenShare 时才可按占幅统计覆盖。无独立材质分保留 PARTIAL。
- detail/density-budget.js 的 collectDensity({groups,renderer,trisCap,scatter}) 在渲染后采集。groups 每项含 root、name、tier、isSmall、budgetParts、budgetSmall，避免根节点重叠。scatter 含实测 points、rect 和可选 focus。edgeShare 从目标图实测覆盖。missing、invalid、defects 分别记录缺项、非法输入和未过阈值的观测。
- 每次运行单独保存 events.jsonl、灰模及门结果和候选 verify/report.json。单题检查跳过 L0/L2/L3，不得替代完整验收。直接 verify --shot 只诊断已有图，不具备阻断外部渲染进程的能力。

## 入口追踪

在任务目录执行 `node <技能目录>/adapters/trace.mjs report` 汇总 .world-forge 下的任务与逐题日志。末尾追加目录可单查 run 目录、case 目录或旧版批次。入口记录包含运行编号、时间、技能版本与入口文件摘要、触发方式、原型、档位和结束原因。natural 与 explicit 是调用者按请求记录的来源，未加载的请求需由宿主另做对照，文件读取无法证明自动匹配。

- 纯方案运行 `node adapters/trace.mjs design natural interactive Standard`。需要生产时用 launch 替换 design，返回的目录传给 produce 的 out 或 verify --shot 的 --trace，最终再 end。Three.js 使用 `launch natural static Standard --engine threejs`，独立浏览器不作为绕过理由，生产缺失只能 BLOCKED 或 FAIL。任何引擎的灰模失败未恢复时禁止 PARTIAL 和 DONE。默认 Standard。Lite 需在 launch、design 或 route 后附 `--tier-reason user-preview` 等真实依据，脚本补录用 plan.tierReason。旧的 start、route 仍可用。
- Three.js 生产将 launch 返回目录 D 作为 produce 的 out。report 的任务行汇总子题读取、生成件和结构修复，统计不要和子题重复相加。execution 区分 DESIGN、PRODUCTION（已进入生产）、BYPASS、NO_PRODUCTION。audit 的 RECORDED 只说明入口有记录，productionVerified 只核对生产子题的调用及局部门禁收据，画面质量另查子题的灰模、门禁及独立评审。未接入时执行 `node adapters/trace.mjs end D PARTIAL local-review --bypass custom-engine`，说明实际原因，不可写 DONE。失败或阻断仍可据实关闭。
- 独立验图在 verify 的 --shot 后带 `--trace D --trace-stage gray`，成片改为 candidate（默认）。首次与复验自动登记阶段、帧摘要、同阶段上次摘要及 L1 结果。已实施修改时追加 `--repair-code contrast` 等真实改动码，缺基线或摘要未变会阻断登记。灰模失败或阻断后，修复并在同一目录重跑灰模，原失败项须逐一 PASS 才能登记候选。变更只证明帧不同，不能据此判定改善。未经过入口的任意渲染脚本不会自动被观察。模式分别用 explicit、natural、unknown、script。
- 未建立入口时，生成在 out 内补录 production-backfill，独立验图在报告目录的 .world-forge 内补录 verify-backfill。补录和来源不明只能记 UNVERIFIED。显式传入无效、已关闭或版本不符的目录会阻断核验。
- 独立审计运行 `node adapters/trace.mjs audit host.json`。输入示例 `{"cases":[{"session":"a","base":"task-a/.world-forge","skillRead":true,"expectedTrace":true,"mode":"natural"}]}`。每个会话使用独立任务目录。skillRead 根据宿主工具记录填写，expectedTrace 按测试意图填写，不能从日志反推。missRate 是已加载请求中完全漏记的比例，completeRate 排除补录、未结束、来源不明等情况。未触发负对照不进入分母，异常退出码 1。
- start 返回的实际目录作为 route、end 和 produce 的参数。原型与原因码用短英文标识，例如 static、gray-budget、design-only。只操作本任务的目录，不并发写同一个入口日志。逐题各自落盘。
- DONE 表示本轮请求完成，画面验收看子记录。OPEN 表示还没收到结束事件，先查 lastStage 和逐题目录。BLOCKED 看 phase 和 reason。损坏记录在 errors 里列出，不计入有效样本。
- failures 按各题出现过的失败项计数，允许重叠。grayRecovered 另计修复后通过灰模的题。按 entryHash、route、arm 分组后，用新样本复测高频项。日志只保存在本地，trigger、修复说明及异常信息使用脱敏短码，分享前检查路径和设备信息。
