# world-forge-skill 世界锻造

把稀疏意图编译成可运行世界/影片/交互系统的引擎无关生产技能包。

面向 AI agent 的世界生成技能：先落规格与中间表示，再程序化生成，用可观察反馈（灰模门、机械门、像素门、独立评审、视觉逆向诊断）收敛，而不是一次生成碰运气。规格与引擎无关（可移植 C++/Java/C#/Unity/Unreal），`adapters/threejs/` 为 Three.js 参考实现。入口读 `SKILL.md`，安装与触发见 `spec/install-and-trigger.md`，效果定数与口径警告见 `spec/evidence-ledger.md`。

**安装**时用 `git clone https://github.com/oahc09/world-forge-skill.git` 获取仓库，将整个目录放进 host 的 skills 目录。包内工具和测试以 Node.js 24 为验证基线，无需安装 npm 依赖。各 host 路径与触发验证见 [安装与触发](spec/install-and-trigger.md)。

**English**

- **What**: an engine-agnostic skill for AI agents that compiles a sparse intent into a runnable 3D world, film or interactive system.
- **How**: spec and intermediate representation first, then procedural generation, converged through observable feedback — greybox shape gates, mechanical gates (`drift-check`, `verify`), pixel/frame checks, independent review and visual reverse-engineering diagnosis — instead of one-shot generation.
- **Portability**: specs are engine-agnostic (C++/Java/C#/Unity/Unreal); `adapters/threejs/` is the reference implementation, with THREE injected by the host. Zero npm dependencies.
- **Status (as is)**: several mechanisms are PARTIAL pending independent review; real-GPU frame times are UNVERIFIED (developed under software rendering); on a 12-prompt benchmark (independent review) *iterated* results reach 88.0% ± ~2pp of the reference score after 10 rounds — the 90% line is not claimed, first-draft results are not stable yet, and materials remain the largest gap. Evidence images and case files are not shipped in the pack; denominators and caveats: `spec/evidence-ledger.md`.

在仓库根目录运行包内自检。

```bash
node tools/drift-check.mjs --strict   # 文档/引用/计数漂移检查
node tools/verify.mjs self-test       # 包内机械门负对照
node --test "tests/*.test.mjs"        # 全量单测
```

运行 [岩石标本示例](examples/stone-study/README.md) 可查看规格和 IR、导出灰模与材质 PNG，并用随包工具验帧。示例使用 Three.js 0.160.1。具备包外案例库时，可用 `node tools/verify.mjs --level smoke --case-lib <path>` 复跑案例，详见 [验证通路](spec/verification-pipeline.md)。

状态与边界（如实）：多处机制标 PARTIAL 待真独立评审，真实 GPU 帧时间 UNVERIFIED（开发环境为软件渲染），证据图与案例原件不随包分发。许可证为 MIT（见仓库 LICENSE）；版本号待首发 tag 确定；包内提及的外部项目均为机制提炼来源、原创实现，各 spec 内有来源与许可证声明。

零依赖口径分两层：**运行零依赖**——包内无 npm 依赖，tools/tests 只用 Node 内置模块，adapters 的 THREE 由宿主注入（宿主引擎本身不在包内）；**证据不随包**——外部知识库、案例原件、校准截图集与多数 validation 场景在包外，文中引用不等于随包分发，包内 0 图（tech-detail 预览图 2 张已移包外 evidence-archive/worldforge-package/，无 provenance 不作验收证据；drift-check 机械查包内图片=0）。

## 结构
- `SKILL.md` 入口：全流程链总览表 + §0–9 流程本体 + §8 题材路由表 + 分组参考表（先读）
- `spec/` 规格层 72 份（引擎无关）：原 33 份 + geology detail 3 份 + 实验 detail 3 份（vegetation/water/first-draft）+ 新增 8 份（pitfalls/render-quality/color-management/mobile-tbdr/material-extensions/explicit-api/director-protocol/verification-pipeline）+ 价值评估落地 3 份（evidence-ledger/install-and-trigger/engine-adapter）+ 重新评价落地 2 份（perf-tiers 性能分档/motion-system 动态表现）+ 流程改造 2 份（visual-design 1.5 段视觉设计/visual-reference-library 外部参考库，2026-12-17）+ 诊断模式 1 份（diagnostic-views 十模式/信息保留关定位，2026-12-17）+ VRE 1 份（visual-reverse-engineering 五阶段自主诊断，2026-12-17）+ 主体结构研究 1 份（object-analysis 1.6 段八步+四关，2026-12-17）+ 覆盖缺口 1 份（coverage-gaps 布料/海洋生物/沙丘尘墙/工业厂房 PARTIAL，2026-12-17）+ 天气 1 份（weather-system 单一状态源 PARTIAL，2026-12-17）+ Codevember 提炼 1 份（codevember-mechanisms 30 日逐个，2026-12-17）+ 结构生成 1 份（structure-generation morphology 三级/五关系/CV 剂量/删结构 PARTIAL，2026-12-18）+ 候选搜索 1 份（search-protocol 四组搜索轴/结构硬缺陷须 H/选优门，2026-12-18）+ 2D 光照 1 份（lighting-2d 五问题分账/剖面法线/面积可见率/fluence·RC·HRC，2026-12-18）+ 表现路线 1 份（representation-routes 五路线上限实测，2026-12-18）+ 叶幕 1 份（canopy-system 空隙一等实体/四指标/遮挡共享，2026-12-18）+ 地面接触 1 份（ground-contact-system Environment Field/四机制，2026-12-18）+ 场景表示 1 份（scene-representation 实验成果转化执行规范，2026-12-18）+ 冲流沙耦合 1 份（swash-system 浅水面水深/Culmann/MPM，2026-12-18）+ 画廊机制提炼 1 份（astra-gallery-mechanisms 96 投稿逐个：控制与运动/导航感知/程序化音景/自适应画质/镜头手感/NPR 链/交付契约/玩法机制/文案封面，2026-12-19）+ Camellia 提炼 1 份（camellia-mechanisms 花器官/标定传播/无栈 BVH/焦散缓存/薄片透射，2026-12-19）+ Vitrine 提炼 1 份（vitrine-mechanisms 存储量语义/观察契约/portal/平面反射/斜率矩/飞行辅助，2026-12-19）+ 生产治理 1 份（production-governance 环境探针/并发分波/资产去重/中间文件生命周期/渲染阶梯，2026-12-20）。分组清单见 SKILL.md 参考文件表
- 流程链 11 段+1.5/1.6 段：路由后、declare 前先过 1.5 段视觉设计（概念 A/B/C 真不同选方向、主体优先预算、主体独立门，`spec/visual-design.md`），再过 1.6 段主体结构研究（真实结构→身份→尺度→逐结构选表示→独立原型→参考对照→组装，对象规格模板+轮廓/结构/材质/信息保留四关（保留关 FAIL 用 spec/diagnostic-views.md 十模式逐层定位），`spec/object-analysis.md`），段 9 质量+卓越双量表并列判优（`spec/score-loop.md` §8）；外部视觉参考库为可选包外件，包内零图不变（`spec/visual-reference-library.md`）
- 执行档位 Lite/Standard/Pro（默认 Standard）：路由同一步定档+定原型，档位只在原型启用集内收窄流程深度（Lite 单候选、跳独立评审须声明，机械门不撤），矩阵与升档触发见 `spec/routing.md`「执行档位」
- 效果证据随包：`spec/evidence-ledger.md` 登记定数链（60 hottest 基准/fresh 与 held-out 一稿线/versus1–5/统一 12 题/rerun10–11）及分母、口径、评审方式与口径警告；证据图不随包，台账数字与包内 spec 原文互校
- 安装与触发：各 host 技能目录、触发词与验证触发方法见 `spec/install-and-trigger.md`（本机 Muse 自定义技能已注册与外部未装分开说，不冒充自动触发）
- `catalog/` 目录层：asset-index 资产索引 / material-catalog 32 类材质参数目录
- `adapters/threejs/` Three.js 参考实现（可移植，映射表见其 README，不固化为特定引擎）：systems 系统件 / materials 材质路由+预设 / forms 形体 17 件 / helpers 函数件 / detail 细节件（THREE 注入式）
- `tools/` 必备门 7 件：subject-separation-gate 主体分离门 /verify 验证通路单一入口（--level smoke/standard/full）/ first-draft-gate 一稿门禁（target/form/lint/perf/candidates）/ frame-gate 首帧门 / pixel-assert 像素断言 / density-gate 密度门 / drift-check 文档漂移检查（引用/计数声明对账，零依赖 Node）
- `tests/` 纯函数核单测 79 份（2026-12-20 纯核补测第二批新增 final-audit-motion-contact 一件——detail/final-audit、detail/motion-beat、systems/contact-patch 直引单测，直引覆盖 103/142，登记见 catalog/test-coverage.md；2026-12-20 生产治理新增 production-governor 一件 PARTIAL——并发分波/资产去重/回收/渲染阶梯/缺帧/增长审计，规格 spec/production-governance.md；2026-12-19 Vitrine 提炼新增 vitrine-kernels 一件 PARTIAL——portal/planar/slope-moments/comparison/flight 五核，规格 spec/vitrine-mechanisms.md；2026-12-19 多轮打磨第1轮C组新增 detail/replay-harness 输入回放验证核一件 PARTIAL——事件表录制/固定步回放/状态哈希序列/首分歧步定位，只补验证手段不摘十件 PARTIAL，规格 spec/astra-gallery-mechanisms.md §15；2026-12-19 Astra Worlds 画廊提炼新增十件 PARTIAL——systems 六件 locomotion-system / nav-system / audio-scape / quality-governor / camera-feel / stylize-system 与 detail 四件 leg-locomotion / gameplay-kernels / delivery-kernels / software-raster，规格 spec/astra-gallery-mechanisms.md，登记见 spec/evidence-ledger.md §29，分级实渲（stylize/software-raster 已实渲标定、camera-feel/leg-locomotion 子集已实渲，余未实渲）、未独立评审；2026-12-18 粒子特效新增 particle-fx 一件 PARTIAL，规格 spec/particles-and-post.md §1.9；2026-12-18 深实现新增 volumetric-cloud/ocean-gpu/der-rod/membrane-topology/portal-gates 五件 PARTIAL，登记见 catalog/asset-index.md 与 spec/evidence-ledger.md §9；同日结构生成新增 morphology 一件 PARTIAL，见 spec/evidence-ledger.md §11；同日 2D 光照新增 lighting2d 一件，规格 spec/lighting-2d.md；同日叶幕新增 canopy 一件 PARTIAL，规格 spec/canopy-system.md；同日地面接触新增 ground-contact 一件 PARTIAL，规格 spec/ground-contact-system.md；同日冲流新增 swash-system 一件 PARTIAL，规格 spec/swash-system.md；同日 swash 深入新增 swash-detail/swash-foam-sea/swash-audio 三件 PARTIAL（前锋/detail/transit/冲刷/rills、泡沫 lace/缓坡远海、模拟驱动音频））（零依赖；vegetation/building-material 单测未随包，见 catalog 标注）
- `archive/` 退役/降格登记与旧件（可回滚，随包）；证据图在包外研究目录（`astra-theory-kb/evidence-archive/`），打包不随包；包内无 validation/ 目录、无任何图片文件

## 移植到其他引擎（C++/Java/C#/Unity/Unreal…）
规格层与目录层直接用；适配层按 `spec/engine-adapter.md` 接口规格（资产→引擎原语映射、catalog 32 类材质参数传递、性能预算真机校准清单、接入验收步骤）+参数表重写生成件，纯函数核（噪声/散布/密度/标定）逐行可译，只换几何/材质/纹理/实例化 API。工具层只吃 PNG 与文档，不变。MAGE 本地无资料、未适配，待填实区见 engine-adapter §6，不编造其 API。

## 命名与层级规范（2026-12-17 整理定版）

| 层 | 目录 | 职责 | 命名 |
|---|---|---|---|
| 入口 | `SKILL.md`/`README.md` | 流程总览/包说明 | 固定大写名（生态惯例，唯一例外） |
| 规格 | `spec/` | 引擎无关规格/判据 | kebab-case；实验流水账 `<主题>-detail.md`，本体只留起始档+指针 |
| 目录 | `catalog/` | 资产索引/参数表 | kebab-case；索引名=文件名（带目录前缀，如 `systems/ssr-system`） |
| 适配 | `adapters/threejs/{systems,forms,detail,helpers,materials}` | 参考实现 | systems=系统件（`.js`+同名`.md`配对）；forms=形体件（配对；`kit.js` 为共享核类，只 `.js`+头注释 `// forms/kit …`，drift-check 按类查）；detail=纯函数核（正式规则：只 `.js` 不配 `.md`，kernels/sparse-solver/composition-balance 6 份为登记例外配对，文档=文件头注释 `// detail/<名> @exact|@bound|@approx …`+spec/ 对应节+asset-index 登记，drift-check 机械查头注释与登记）；helpers=函数件（配对）；materials=路由+数据表类（`built/nature/organic/material-router.js` 只 `.js`+头注释 `// materials/<名> …`，drift-check 按类查）+`presets/`（配对） |
| 工具 | `tools/` | 门禁/验证入口 | kebab-case `.mjs`，SKILL 参考表逐一登记 |
| 测试 | `tests/` | 纯函数核单测 | `<资产名>.test.mjs` 与被测件同名 |
| 归档 | `archive/` | 退役/降格旧件 | 保留原路径结构+README 登记理由/替代件，可回滚 |

- 文件名一律 kebab-case（小写字母/数字/连字符），审计零违规（2026-12-17 梳理口径；文件总数不存放、件数/类数声明由 drift-check check 10 机械对账）。
- API 动词前缀：构造 `makeX`、注入/应用 `applyX`、判定 `auditX`/`xVerdict`/`xCheck`、纯计算名词或动词短语；forms/helpers 旧名词工厂（`boat`/`pine`/`gradientSky` 等）保留兼容并补 `makeX` 别名，新代码用别名。
- 规格章节：`## N. 标题` 连续编号不重号；增量节续号并标日期/来源轮次；输轮/平分不叠机制统一反例登记格式：节首下一行 `> 反例登记（输轮·不叠终版·禁默认）：<去留一句话>`，不进主路由推荐、路由表只标慎用/标定工具；drift-check 机械查输轮节必带标记。
- 改名纪律：机械改名须全引用同步（import/路由/索引/测试）+旧名兼容转发或映射登记；drift-check --strict 零孤儿才算完成。
