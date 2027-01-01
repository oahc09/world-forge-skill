# world-forge 世界锻造

把稀疏意图编译成可运行世界/影片/交互系统的引擎无关生产技能包。

面向 AI agent 的世界生成技能：先落规格与中间表示，再程序化生成，用可观察反馈（灰模门、机械门、像素门、独立评审、视觉逆向诊断）收敛，而不是一次生成碰运气。规格与引擎无关（可移植 C++/Java/C#/Unity/Unreal），`adapters/threejs/` 为 Three.js 参考实现。入口读 `SKILL.md`，安装与触发见 `spec/install-and-trigger.md`，效果定数与口径警告见 `spec/evidence-ledger.md`。

**安装**时将 [仓库](https://github.com/oahc09/world-forge-skill) 的完整技能包复制到宿主技能目录的 `world-forge/`。包内工具和测试以 Node.js 24 为验证基线，无需安装 npm 依赖。各 host 路径与触发验证见 [安装与触发](spec/install-and-trigger.md)。

**English**

- **What**: an engine-agnostic skill for AI agents that compiles a sparse intent into a runnable 3D world, film or interactive system.
- **How**: spec and intermediate representation first, then procedural generation, converged through observable feedback — greybox shape gates, mechanical gates (`drift-check`, `verify`), pixel/frame checks, independent review and visual reverse-engineering diagnosis — instead of one-shot generation.
- **Portability**: specs are engine-agnostic (C++/Java/C#/Unity/Unreal); `adapters/threejs/` is the reference implementation, with THREE injected by the host. Zero npm dependencies.
- **Status (as is)**: several mechanisms are PARTIAL pending independent review; full-scene timing covers two examples on one Intel GPU; on a 12-prompt benchmark (independent review) *iterated* results reach 88.0% ± ~2pp of the reference score after 10 rounds — the 90% line is not claimed, first-draft results are not stable yet, and materials remain the largest gap. A newer 10-case run with seven no-external-asset cases self-estimates 77–83% of the originals after polishing (same-model review, software rendering, not a 90% claim). Evidence images and case files are not shipped in the pack; denominators and caveats: `spec/evidence-ledger.md`.

在仓库根目录运行包内自检。

```bash
node tools/drift-check.mjs --strict   # 文档/引用/计数漂移检查
node tools/drift-check.mjs --strict --usage --json  # 模块接入清单与规格相似对（维护时按需）
node tools/verify.mjs self-test       # 包内机械门负对照
node --test "tests/*.test.mjs"        # 全量单测
```

独立硬件验证运行 `node tools/gpu-verify.mjs`，需要 Chrome 或 Edge。输出 JSON 记录实际渲染器、海洋 Shader 编译、泡沫帧像素对账与 GPU 计时。软件渲染和未知设备均不能通过。详见 [GPU 验证](spec/verification-pipeline.md#独立-webgl2-硬件验证)。

复合故障复验运行 `node tools/visual-repair-loop.mjs --defect compound --width 320 --height 200 --out <输出目录>`。对照正侧视角的参考帧与修复帧，报告逐轮记录保留和回退原因。浏览器实渲另见[风场研究](examples/field-study/README.md)的五通道采集与自动曝光复验。

用 `node tools/visual-repair-loop.mjs --shape box --defect penetrating --out <输出目录>` 检查穿入修复。加 `--rollback-demo` 可验证保护失败后输出恢复为原帧。测试完整场景时，在 `gpu-verify.mjs --scene <探针地址> --target-p95 16.7` 后加 `--soak-seconds 120` 检查资源是否释放。

运行 `node examples/field-study/serve.mjs` 打开[风场研究](examples/field-study/README.md)，拖动时间轴检查装配连接、风驱运动和湿度材质，支持灰模切换。用 `?t=2&season=0.5` 查看季节变化，点「运动诊断」回放碰撞、枝条、浮箱与步态。菜单可切换标本、晨光和月夜三种艺术方向，夜景带静态网格审核和程序化回退。风场与岩石示例共用[场景 IR v1](spec/scene-representation.md)。

运行 [岩石标本示例](examples/stone-study/README.md) 可查看规格和 IR、导出灰模与材质 PNG，并用随包工具验帧。示例使用 Three.js 0.160.1。具备包外案例库时，可用 `node tools/verify.mjs --level smoke --case-lib <path>` 复跑案例，详见 [验证通路](spec/verification-pipeline.md)。

状态与边界（如实）：多处机制标 PARTIAL 待真独立评审，完整场景 GPU 计时与 120 秒资源采样仅覆盖一台 Intel GPU 上的两个示例，详见[实测范围](spec/evidence-ledger.md#示例回归)，证据图与案例原件不随包分发。许可证为 MIT（见仓库 LICENSE）；当前版本 0.1.0（首发 tag 待定）；包内提及的外部项目均为机制提炼来源、原创实现，各 spec 内有来源与许可证声明。

零依赖口径分两层：**运行零依赖**——包内无 npm 依赖，tools/tests 只用 Node 内置模块，adapters 的 THREE 由宿主注入（宿主引擎本身不在包内）；**证据不随包**——外部知识库、案例原件、校准截图集与多数 validation 场景在包外，文中引用不等于随包分发，包内 0 图（tech-detail 预览图 2 张已移包外 evidence-archive/worldforge-package/，无 provenance 不作验收证据；drift-check 机械查包内图片=0）。

## 使用与升级

- [场景结构与环境关系](spec/scene-representation.md) 说明怎样从地形、遮挡与接触关系构造场景。[叶幕与透光](spec/vegetation-and-forms.md#38-林窗叶簇与透光联动) 提供林地诊断方法。本版含 systems/canopy、systems/environment-field 等生成件，外部实验报告仍需另行复核。

- 从 [SKILL.md](SKILL.md) 路由。只查当前任务需要的资料，实验结论及其适用范围见 [证据记录](spec/evidence-ledger.md)。
- 噪声哈希修正会改变相同种子的纹理、山脊和建筑细节。需要逐像素复现时保留旧生成器和原始图，新版单独建基线。
- 本地验证可用 `node tools/verify.mjs --level standard --skip L2,L3 --skip-reason local`。主动跳层得到 PARTIAL，请按报告逐项核对。实景验收还需帧、人工检查及独立评审。
- 外部复跑器使用 [共享协议模块](adapters/rerun-protocol.mjs)。接入示例与必填证据见 [验证通路](spec/verification-pipeline.md)。

## 结构
- `SKILL.md` 入口（2026-12-24 瘦身）：全流程链总览表 + §0–9 流程本体 + 紧凑规格/脚本索引；§8 题材路由表与分组参考表下沉 `spec/routing-index.md`
- `spec/` 规格层顶层 181 份（引擎无关，detail-polish/ 子目录另存逐轮明细）：原 33 份 + 后续增量 148 份（geology/实验 detail、流程改造、诊断/VRE/主体结构、题材系统与外部机制提炼等，2026-12-17 至 12-28）；分组清单与逐份用途见 spec/routing-index.md 参考文件表，各 spec 内有来源与许可证声明
- 流程链 11 段+1.5/1.6 段：路由后、declare 前先过 1.5 段视觉设计（概念 A/B/C 真不同选方向、主体优先预算、主体独立门，`spec/visual-design.md`），再过 1.6 段主体结构研究（真实结构→身份→尺度→逐结构选表示→独立原型→参考对照→组装，对象规格模板+轮廓/结构/材质/信息保留四关（保留关 FAIL 用 spec/diagnostic-views.md 十模式逐层定位），`spec/object-analysis.md`），段 9 质量+卓越双量表并列判优（`spec/score-loop.md` §8）；外部视觉参考库为可选包外件，包内零图不变（`spec/visual-reference-library.md`）
- 执行档位 Lite/Standard/Pro（默认 Standard）：路由同一步定档+定原型，档位只在原型启用集内收窄流程深度（Lite 单候选、跳独立评审须声明，机械门不撤），矩阵与升档触发见 `spec/routing.md`「执行档位」
- 效果证据随包：`spec/evidence-ledger.md` 登记定数链（60 hottest 基准/fresh 与 held-out 一稿线/versus1–5/统一 12 题/rerun10–11，至 §180（§146–§153 七路并行合并、§154 质感五轴、§155–§157 Filament×OpenPBR 三轮深挖、§158 PBR 展现、§159 PBR/glTF 逐个拆解、§160 PBR持续打磨第二轮、§161 启发式学习、§162 mac-magic BLOCKED登记、§163 Working History 深挖、§164 Cory PBR 材质库深挖、§165 PlaneToPBR 深挖、§166 X 理论扫荡、§167 新10案例测试、§168 新10差异打磨、§169 Fantasy Castle Kit 深挖、§170 新10打磨20轮、§171 VFX库深挖、§171b 照片材质突破、§172 真模型形体突破、§173 tsubunova复查、§174 自己生成形体写回与明禁资产复跑、§175 构图占幅与光色剂量、§176 针对性细节打磨、§177 单点大差距再打磨三轮、§178 三十项优先批、§179 Mapsynth 增量深挖、§180 PR #2 运行时接入与 GPU 可信度修复））及分母、口径、评审方式与口径警告；证据图不随包，台账数字与包内 spec 原文互校
- 安装与触发：各 host 技能目录、触发词与验证触发方法见 `spec/install-and-trigger.md`（本机 Muse 自定义技能已注册与外部未装分开说，不冒充自动触发）
- `catalog/` 目录层 5 件：asset-index 资产索引 / asset-index-detail 资产逐件详情 / material-catalog 44 类材质参数目录 / asset-evidence 资产来源与证据档案 / test-coverage 单测覆盖与 PARTIAL 标注
- `evidence/` 台账明细 8 份、`routing/` 路由明细 2 份（参考文件逐份用途与流程各段完整规则）
- `adapters/rerun-protocol.mjs` 外部复跑共享协议；`adapters/threejs/` Three.js 参考实现（可移植，映射表见其 README，不固化为特定引擎）：systems 系统件 / materials 材质路由+预设 / forms 形体 17 件 / helpers 函数件 / detail 细节件（THREE 注入式）
- `tools/` 必备门 12 件：gpu-verify 独立 WebGL2 硬件验证 / prompt-fidelity-gate prompt 保真门（保真清单/表示默认/密度负空间/HUD 纪律/composition 占幅靶+大平面+背景语境，spec/validation-protocol.md §15）/ material-floor-gate 材质地板门 / score-calibration-gate 自评校准硬门（三声明门已接入 verify L1 聚合，组装率/检索账 assembly-ledger 对账）/ subject-separation-gate 主体分离门 /verify 验证通路单一入口（--level smoke/standard/full）/ first-draft-gate 一稿门禁（target/form/lint/perf/candidates）/ frame-gate 首帧门 / pixel-assert 像素断言 / density-gate 密度门 / drift-check 文档漂移检查（引用/计数声明对账，零依赖 Node）/ visual-repair-loop 真实视觉修复闭环（软件渲染帧→诊断→修复→保护检查，机械指标不冒充独立评审）
- `tests/` 纯函数核单测 222 份（零依赖，Node 内置 test runner；直引覆盖与无直引件登记见 `catalog/test-coverage.md`，直引覆盖 281/281）
- `archive/` 退役/降格登记与旧件（可回滚，随包）；证据图在包外研究目录（`astra-theory-kb/evidence-archive/`），打包不随包；包内无 validation/ 目录、无任何图片文件
- `examples/stone-study/` 岩石标本示例（规格/IR→灰模与材质 PNG→随包工具验帧）；`AGENTS.md`/`CLAUDE.md` 仓库协作指南（入口表/维护约定/验证命令）

## 移植到其他引擎（C++/Java/C#/Unity/Unreal…）
规格层与目录层直接用；适配层按 `spec/engine-adapter.md` 接口规格（资产→引擎原语映射、catalog 44 类材质参数传递、性能预算真机校准清单、接入验收步骤）+参数表重写生成件，纯函数核（噪声/散布/密度/标定）逐行可译，只换几何/材质/纹理/实例化 API。工具层只吃 PNG 与文档，不变。MAGE 本地无资料、未适配，待填实区见 engine-adapter §6，不编造其 API。

## 命名与层级规范（2026-12-17 整理定版）

| 层 | 目录 | 职责 | 命名 |
|---|---|---|---|
| 入口 | `SKILL.md`/`README.md` | 流程总览/包说明 | 固定大写名（生态惯例，唯一例外） |
| 规格 | `spec/` | 引擎无关规格/判据 | kebab-case；实验流水账 `<主题>-detail.md`，本体只留起始档+指针 |
| 目录 | `catalog/` | 资产索引/参数表 | kebab-case；索引名=文件名（带目录前缀，如 `systems/ssr-system`） |
| 适配 | `adapters/threejs/{systems,forms,detail,helpers,materials}` | 参考实现 | systems=系统件（`.js`+同名`.md`配对）；forms=形体件（配对；`kit.js` 为共享核类，只 `.js`+头注释 `// forms/kit …`，drift-check 按类查）；detail=纯函数核（正式规则：只 `.js` 不配 `.md`，kernels/sparse-solver/composition-balance 6 份为登记例外配对，文档=文件头注释 `// detail/<名> @exact|@bound|@approx …`+spec/ 对应节+asset-index 登记，drift-check 机械查头注释与登记）；helpers=函数件（配对）；materials=路由+数据表类（`built/nature/organic/extended/material-router.js` 只 `.js`+头注释 `// materials/<名> …`，drift-check 按类查）+`presets/`（配对） |
| 工具 | `tools/` | 门禁/验证入口 | kebab-case `.mjs`，SKILL 参考表逐一登记 |
| 测试 | `tests/` | 纯函数核单测 | `<资产名>.test.mjs` 与被测件同名 |
| 归档 | `archive/` | 退役/降格旧件 | 保留原路径结构+README 登记理由/替代件，可回滚 |

- 文件名一律 kebab-case（小写字母/数字/连字符），审计零违规（2026-12-17 梳理口径；文件总数不存放、件数/类数声明由 drift-check check 10 机械对账）。
- API 动词前缀：构造 `makeX`、注入/应用 `applyX`、判定 `auditX`/`xVerdict`/`xCheck`、纯计算名词或动词短语；forms/helpers 旧名词工厂（`boat`/`pine`/`gradientSky` 等）保留兼容并补 `makeX` 别名，新代码用别名。
- 规格章节：`## N. 标题` 连续编号不重号；增量节续号并标日期/来源轮次；输轮/平分不叠机制统一反例登记格式：节首下一行 `> 反例登记（输轮·不叠终版·禁默认）：<去留一句话>`，不进主路由推荐、路由表只标慎用/标定工具；drift-check 机械查输轮节必带标记。
- 改名纪律：机械改名须全引用同步（import/路由/索引/测试）+旧名兼容转发或映射登记；drift-check --strict 零孤儿才算完成。
