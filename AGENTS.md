# World Forge Skill 仓库协作指南

World Forge Skill 是一套面向 AI agent 的引擎无关生产流程，把简短意图转成规格和中间表示（IR），再通过程序化生成与可观察的验证迭代，交付场景、影片或交互系统。仓库使用 JavaScript 和 Node.js，工具与测试仅依赖 Node 内置模块，Three.js 由宿主注入。

## 按任务查入口

| 要做什么 | 从哪里开始 |
| --- | --- |
| 了解项目、安装与触发 | [README.md](README.md)、[安装与触发](spec/install-and-trigger.md) |
| 使用或修改世界生成流程 | [SKILL.md](SKILL.md)、[任务路由](spec/routing.md)、[规格模板](spec/spec-templates.md)、[踩坑清单](spec/pitfalls.md) |
| 查参数、生成件和测试覆盖 | `spec/`、[材质目录](catalog/material-catalog.md)、[资产索引](catalog/asset-index.md)、[测试覆盖清单](catalog/test-coverage.md) |
| 修改或移植参考实现 | [Three.js 适配层](adapters/threejs/README.md)、[引擎适配规格](spec/engine-adapter.md) |
| 修改门禁或核对证据 | `tools/`、`tests/`、[验证通路](spec/verification-pipeline.md)、[证据台账](spec/evidence-ledger.md) |

## 维护约定

- 引擎无关的算法、参数与判据维护在 `spec/` 和 `catalog/`。在 `adapters/threejs/` 记录引擎调用、失败模式与实测结果，按现有模块的方式由调用方注入 `THREE`。修改实现前先核对相关规格、调用方和现有测试。
- 规格、模块、工具和测试使用现有的 kebab-case 命名。新增或改名的生成件按带目录前缀的名称更新资产索引，工具与规格在 `SKILL.md` 的相应位置登记。同步受影响的 import、路由、测试和计数，改名时保留兼容转发或登记映射。
- `systems/`、`forms/`、`helpers/` 和 `materials/presets/` 通常使用同名 `.js` 与 `.md` 配对。`detail/` 纯核通常只有 `.js`，文件头注明 `detail/<名>` 和 `@exact`、`@bound` 或 `@approx`，并关联规格和资产索引。共享核、材质路由及历史例外按 [README 的命名规范](README.md#命名与层级规范2026-12-17-整理定版) 处理。
- 增删生成件或测试时，按覆盖清单的口径重算直引覆盖并更新日期和计数。直引指测试通过相对路径直接 import 被测模块。纯核断言优先使用解析值、不变量、边界或负对照。退役件沿用 `archive/` 原路径结构，在 [归档登记](archive/README.md) 记录理由与替代件。

- 外部 GitHub 项目吸收必须全部深挖、不停留表面（2026-12-25 用户明令）：先报分母、逐目录只读深读（文档/源码/测试/示例/配置），读的层级与未读项逐项声明，不许只读 README 就汇报吸收；判据见 spec/nano-code2video-mechanisms.md §0。

## 执行世界生成任务

- 先按路由确定原型、适用阶段和 Lite / Standard / Pro 档位，再按 `SKILL.md` 的顺序执行。各形态先落规格和 IR。画面类在 declare 前完成视觉设计与主体结构研究，并保留灰模和机械门。适用阶段如有跳过，记录原因并按流程标注 `PARTIAL`。
- 优先复用资产索引里的生成件。交互使用固定步模拟，影片使用 `renderAt(t)`，静态场景声明无时钟。随机过程使用独立命名的种子流。

## 验证与交付

从仓库根目录运行。文档、路径或登记变更跑严格漂移检查。实现变更再跑相关测试。跨模块或验证通路变更使用相应的 `verify` 档位。

```sh
node tools/drift-check.mjs --strict
node --test tests/final-audit-motion-contact.test.mjs
node tools/verify.mjs --level smoke
```

第二行是单测示例，请按改动选择文件。全量测试可按 [README 自检命令](README.md) 逐个运行 `tests/*.test.mjs`。

`verify` 的案例复跑（L2）依赖包外案例库，可用 `--case-lib <path>` 或 `WORLDFORGE_CASE_LIB` 指定。缺库时 L2 记为 `BLOCKED`，其余已执行层按报告记录。截图和多数实渲场景也在包外。画面交付需要看实际帧，质量提升要有独立评审。按证据报告静态检查、机械门、目视结果、独立评审和真实 GPU 性能的验证状态。
