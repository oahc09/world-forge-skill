---
name: world-forge
description: 适用任务先走入口追踪（含纯方案），再交付。把稀疏意图编译成可运行世界/影片/交互系统的生产流程。适用于 3D 场景、游戏/关卡、风格影片/动画、动态壁纸、主题视觉、静态场景/产品棚拍、系统模拟、音视频分析、交互系统类生成任务；先落规格与中间表示，再程序化生成，用可观察反馈收敛。提炼自 50 个 Astra 代码仓检验与后续案例深挖（外部知识库不随包分发）。
license: MIT
metadata:
  author: "https://github.com/oahc09"
  version: "0.1.0"
  tags: [3d, world-generation, procedural, rendering, game, animation, validation]
---

# world-forge 世界锻造

## 入口追踪

**定档后必须执行一次入口命令，纯文字方案也要记录。** 在任务目录运行，下面用实际技能路径替换 T（技能目录下的 `adapters/trace.mjs`）。用户点名用 explicit，自然匹配用 natural，不确定用 unknown。

- 只给方案、构图、镜头或操控建议，回复前运行 `node T design natural interactive Standard`，一次记录入口、路线、档位及方案完成。按实际原型和档位替换参数。
- Three.js 静态场景先运行 `node T launch natural static Standard --engine threejs`。其他生成任务按实际原型和引擎替换参数。默认 Standard，只有用户要求预览或明确预算限制才用 Lite，追加 `--tier-reason 原因码`。单张图或本地制作不自动降档。
- 静态 Standard 先读 `examples/stone-study/produce.mjs`，使用 `adapters/production.mjs` 的 produceStatic，将上一步目录 D 传入 out，提供 render(phase) 回调。gray 只出灰模，门通过后才渲染 candidate。其他 Three.js 场景用 produce。实际调用与灰模修复由入口记录。其他引擎或无法接入时说明原因，独立验图传 `--trace D --trace-stage gray` 或 `candidate`，修改后同阶段复验追加 `--repair-code 改动码`。
- 运行 `node T report D` 查证据。完整交付运行 `node T end D DONE delivered`，跳层用 PARTIAL，Three.js 缺生产证据用 BLOCKED，灰模失败先修复，预算用尽用 FAIL，禁止将预览当成片。其他引擎确需绕过时用 `node T end D PARTIAL local-review --bypass 原因码`。失败或受阻用 FAIL 或 BLOCKED。原因码用英文短标识。
- 回复附追踪编号。用户禁止写入或没有 Node 时只在回复说明来源、路由和结果。不要保存用户原文。详见 spec/verification-pipeline.md「入口追踪」。

在路由时确定原型和执行档位，默认 Standard。只对启用阶段强制顺序。所有任务保留规格与 IR。适用阶段跳过须说明理由，结论降为 PARTIAL。不适用阶段不降级。

- 画面任务先定方向和主体结构，再制定数值靶。用轮廓、结构、材质和信息保留四关检查主体。
- Lite 复用同一份 declare、对象规格和诊断帧，不重复抄表。各档只读命中题材的规格与资产。历史记录仅在核查证据时查阅。
- 资产选择先核对适用条件与证据等级。PARTIAL、单题调参和未实渲的实现只作备选，未验证前不升级为默认。已淘汰的组合不默认叠加。
- 评审和修正使用视觉逆向分析（spec/visual-reverse-engineering.md）。按可见差异做单变量对照。局部交界、原图还原、多题辨识、三维重制、改稿复验和动势问题按需查 §3.1–3.6，具体案例见 catalog/visual-diagnostic-examples.md。
- 共享入口批量生成前，先在交付环境实渲一件并确认主体（spec/first-draft-protocol.md §4）。材质关固定机位查关键交界的厚度、接触与受光，再加装饰（spec/render-quality.md §5）。
- 多部件受环境驱动时，先按父子锚点和层级预算装配，再让散布和材质读取同一环境场，运动按固定步更新受影响的子树。复验连接误差、放置缺口与回放一致性。联动示例见 [风场研究](examples/field-study/README.md)，按需选用，不照搬场景参数。
- 已参与选优或调参的题只能验证题内改进。泛化结论须按 spec/validation-protocol.md §11.1 用独立题验证。

- 画面类默认惊艳流水线（spec/stunning-pipeline-mechanisms.md，blind3 用户盲选 3/3）：参考图定构图+CC0 真实资产填材质（包内 0 图）+多候选去标签盲选定锚+胜利沉淀 recipe；无参考/无资产声明降级。
- 借真模型先过入场门（spec/borrowed-model-intake-mechanisms.md）：源许可口径+借件五查（尺寸/体积/完整性/朝向/骨骼）+身份匹配，主体/环境分开选路，每路带降级声明；prompt 明禁外部资产时借件路线关闭，不拿借件成绩冒充合规。
- 编辑/影片/变形类走导演协议（spec/world-director-mechanisms.md）：局部精修保全 keep、导演力不 keyframe 接触、乐谱整数网格卡点、变形身份守恒、世界复用映射齐全；declare 先过 detail/world-director 计划审计，FAIL 不生成。
- Standard 正式选优逐候选记录独立双盲评，Pro 增加候选、关键机制 check/bypass 与配对比较。

## Purpose 用途

把稀疏意图编译成可运行世界/影片/交互系统：先规格与 IR，再程序化生成，用机械门+亲眼+独立评审收敛。示例输入：「做一个黄昏海滨鹈鹕场景」→ 路由 Standard→视觉设计→主体结构→declare→灰模→组装→帧门→评审→只修 FAIL。

## Prerequisites 前置条件

Node.js（工具/测试零外部依赖）；Three.js 由宿主注入（adapters 参考实现）；真实 GPU/真机验证需宿主环境，本机缺失时标 UNVERIFIED。

## Limitations 限制

规格层引擎无关，adapters 仅 Three.js 参考实现非开箱即跑；PARTIAL/未实渲机制不作默认；资产密度与形体先验是已知瓶颈，调参补不了；独立评审缺席时结论降 PARTIAL。

## Troubleshooting 故障排查

trigger 预检 FAIL：查 specLoad 字节声明与必读缺失；drift FAIL：查引用存在/计数/孤儿；帧门 FAIL：回生成段修画面不调阈值；宿主截断入口：本入口已瘦身，细节按索引读 spec/residen3d-mechanisms.md、spec/routing-index.md。

## 逐题生产

Three.js 主体场景用 `adapters/production.mjs` 的 produce 包住候选生成（接入见 spec/verification-pipeline.md）。每题先登记触发来源、读取清单和调用记录。灰模 frame、form、separation、perf 任一失败或缺证据，必须回结构修复并重新渲染灰模。预算耗尽就停，不产候选。材质实接用 bindSurface / surfaceEvidence，密度实测用 collectDensity。缺指标单列，不能当作画面合格。

## 全流程链总览

启用段顺序不可跳，完整输入/输出/约束/判据/FAIL 处置表见 spec/routing-index.md「全流程链总览」，开工先读该表对应行。阶段：1 路由（档位+原型+启用表+trigger 预检）→1.5 视觉设计→1.6 主体结构研究→2 declare 数值靶/保真清单→3 灰模形体门→4 多候选→5 生成组装→6 渲染质量链→7 机械门禁→8 像素/帧门→9 独立评审→10 只修 FAIL→11 停机/报告。研究型/工具型按 spec/routing.md 启用表裁剪，不适用非跳过；适用段跳过声明并降 PARTIAL。机械门判错、亲眼判画面、独立评审判优劣，三者不混。

## 0. 路由

档位+原型同一步定（Lite/Standard 默认/Pro），启用表见 spec/routing.md；画面类先 1.5 视觉设计、1.6 主体结构再 declare；资产优先组装 catalog/asset-index.md；四要素 Outcome/Constraints/Verification/Stop 缺一不开工。细节见 spec/routing-index.md「路由」。

## 1. 规格 WorldSpec

动手前落盘规格（实体/空间/时间/规则/风格/镜头/声音/验收，模板 spec/spec-templates.md）；生产规格含测量工具+gate+失败判据+成本；StyleRecipe 锁骨架；对象规格与 declare 数值靶先行，常量带单位与来源分级。细节见 spec/routing-index.md「规格」。

画面类按档位出概念时，按 spec/visual-design.md §1、§9 逐对检查六维差异。先用不同画幅验证主体留白，再用去掉叙事线索的对照帧检验记忆点。复用外部件时按 spec/asset-library-mechanisms.md「资产需求与场景复用」记录来源、验收、融合和回退结果。

## 2. 中间表示 IR

语义先落成数据再编译成画面：事件表/机位表/cue 表/状态对象/场景图，语义 ID 贯穿拾取、相机、面板、音频、回放。

- 状态对象是唯一事实源，渲染/UI/音频/叙事都是投影；单一坐标系（如弧长）优先。
- ensureX 幂等初始化 + stepX 固定步推进；独立命名种子流，禁止共享 RNG 与逐帧随机。
- IR 带 schema version；字段注册表先于实现；uncertain 显式账本，不猜。

## 3. 生成

灰模门后组装：DSL 基元实例化/合并、资产优先组装、混合体来源声明、降级只降采样不降真实性、形体表示先声明。细节见 spec/routing-index.md「生成」与 spec/scene-representation.md、spec/self-form-mechanisms.md、spec/geometry-theory.md。

## 4. 时钟（条件段，三选一写进规格）

1. 影片：renderAt(t) 纯函数，接触与节拍写帧表，相机是带光学参数的时间表，音频共享事件账本。
2. 交互：固定步模拟+渲染插值，模拟与呈现分离；长波共享短波纯视觉。
3. 音频：音频主时钟+显式映射表。静态任务声明无时钟。

## 5. 反馈审计

check/bypass 双对照；PASS 前逐项执行 spec/audit-checklist.md 八项报数值，未做降 PARTIAL；全状态连续性、附着碰撞、规格漂移、内容回扣 prompt；交付前截图亲眼看，五维自评，机械门只判错不判优。细节见 spec/routing-index.md「反馈审计」。

## 6. 修正协议

一轮一机制变量、改前留回滚点、keep/change 限定改动面、VRE 竞争假设单变量淘汰、两级候选、停机三选一。细节见 spec/routing-index.md「修正协议」与 spec/visual-reverse-engineering.md。

## 7. 先验外化

域收敛时先验外化为已验证资产库，漂移机器检查、像素断言负对照、held-out 防过拟合。详见 spec/prior-externalization.md。

## 8. 路由索引（下沉）

题材/问题→主 spec→生成件完整路由表、反模式细目、逐份参考文件用途见 spec/routing-index.md，开工按题材查该表再读主 spec。资产索引 catalog/asset-index.md，材质目录 catalog/material-catalog.md。

标准形体件 forms 共 17 件（当场新写有机形体必团块，优先组装）：forms/boat、forms/building、forms/camel、forms/conical-mass、forms/distant-ridge、forms/factory（工业厂房 PARTIAL，spec/coverage-gaps.md §4）、forms/fish（鱼/鳐 PARTIAL，§2）、forms/grass-clump、forms/kit（共享核：种子 RNG/放样/合并/噪声位移）、forms/palm、forms/person、forms/pine、forms/rock、forms/sdf-form（SDF 隐式融合生成件+四足配方，spec/geometry-theory.md §12）、forms/stone-piece（石板/卵石/碎屑过程形态+匹配破裂 PARTIAL，spec/geology-assets.md §15）、forms/tent、forms/tree（recipe 阔叶树四冠形+结构 LOD，spec/vegetation-and-forms.md §37）。

### 规格索引（全部 spec，逐份用途见 spec/routing-index.md）

spec/absorb-parallel-upstream-mechanisms.md、spec/animating-worlds-mechanisms.md、spec/any-hair-mechanisms.md、spec/aquarium-mechanisms.md、spec/artistic-assets.md、spec/asset-library-mechanisms.md、spec/astra-gallery-mechanisms.md、spec/astra-studio-mechanisms.md、spec/astra63-atlas-mechanisms.md、spec/atlas5-polish-mechanisms.md、spec/audit-checklist.md、spec/battleworld-mechanisms.md、spec/browser-code-evidence-mechanisms.md、spec/biological-assets.md、spec/borrowed-model-intake-mechanisms.md、spec/blue-velocity-mechanisms.md、spec/ca-unity-mechanisms.md、spec/camellia-mechanisms.md、spec/camera-and-interaction.md、spec/cases-parallel-light-dose.md、spec/canopy-system.md、spec/cinematic-assets.md、spec/clearwater-fish-mechanisms.md、spec/cozywater-mechanisms.md、spec/cory-pbr-mechanisms.md、spec/cloth-lab-mechanisms.md、spec/codevember-mechanisms.md、spec/color-and-light.md、spec/color-management.md、spec/coverage-gaps.md、spec/detail-polish.md、spec/diagnostic-views.md、spec/director-protocol.md、spec/engine-adapter.md、spec/engine-architecture.md、spec/eteru-vfx-mechanisms.md、spec/eval-freeze-four-arm-mechanisms.md、spec/eval-parallel-mechanisms.md、spec/evidence-ledger.md、spec/explicit-api.md、spec/fantasy-castle-kit-mechanisms.md、spec/filament-lab-mechanisms.md、spec/filament-mastery3-mechanisms.md、spec/filament-openpbr-mastery-mechanisms.md、spec/film-timing-mechanisms.md、spec/fire-mechanisms.md、spec/first-draft-detail.md、spec/first-draft-protocol.md、spec/flexora-mechanisms.md、spec/frost-shatter-mechanisms.md、spec/fluid-mechanisms.md、spec/foods-mechanisms.md、spec/fragile-excavation-mechanisms.md、spec/game-systems.md、spec/generation-quality-mechanisms.md、spec/gamedev-catalog-mechanisms.md、spec/gamedev-increment2-mechanisms.md、spec/gamedev-material-mechanisms.md、spec/gltf-core-mechanisms.md、spec/gltf-extensions-mechanisms.md、spec/gltf-material-extensions-mechanisms.md、spec/gaussian-splat-mechanisms.md、spec/gem-polish-mechanisms.md、spec/gem-shaping-mechanisms.md、spec/geology-assets.md、spec/geology-mountains-cliffs-detail.md、spec/geology-skirt-water-detail.md、spec/geology-vegetation-blobs-detail.md、spec/geometry-theory.md、spec/graphics-foundations.md、spec/ground-contact-system.md、spec/heuristic-learning-mechanisms.md、spec/install-and-trigger.md、spec/kitesurf-mechanisms.md、spec/koukani-fx-mechanisms.md、spec/lakeside-fireworks-mechanisms.md、spec/light-and-material.md、spec/light-parallel-optics-mechanisms.md、spec/lighting-2d.md、spec/lighting-theory.md、spec/linear-casting-mechanisms.md、spec/lol-vfx-mechanisms.md、spec/loop10-density-mechanisms.md、spec/loop30-polish-mechanisms.md、spec/material-calibration-mechanisms.md、spec/material-extensions.md、spec/material-parallel-mechanisms.md、spec/material-recipes.md、spec/matsynth-mechanisms.md、spec/mechanical-assets.md、spec/mengto-increment-mechanisms.md、spec/mobile-tbdr.md、spec/motion-factory-mechanisms.md、spec/motion-system.md、spec/multi-candidate.md、spec/nano-code2video-mechanisms.md、spec/nanolize-mechanisms.md、spec/neon-river-mechanisms.md、spec/night-pool-mechanisms.md、spec/object-analysis.md、spec/one-square-metre-mechanisms.md、spec/op-nova-mechanisms.md、spec/openpbr-mechanisms.md、spec/opus56-6repos-mechanisms.md、spec/opus56-atlas-mechanisms.md、spec/opus56-list-mechanisms.md、spec/opus56-mechanisms.md、spec/particles-and-post.md、spec/pbr-lobes-mapping-mechanisms.md、spec/pbr-materials-44-mechanisms.md、spec/pbr-showcase-mechanisms.md、spec/perceptual-world-mechanisms.md、spec/perf-tiers.md、spec/photo-material-mechanisms.md、spec/pipeline-contracts.md、spec/pipeline-surf-mechanisms.md、spec/plane-to-pbr-mechanisms.md、spec/pitfalls.md、spec/pixel-phase-mechanisms.md、spec/pixel-world-mechanisms.md、spec/plant-semantic-assets.md、spec/poolroom-mechanisms.md、spec/prior-externalization.md、spec/prism-forge-mechanisms.md、spec/procedural-mesh-mechanisms.md、spec/production-governance.md、spec/rayengine-mechanisms.md、spec/render-quality.md、spec/render-systems.md、spec/representation-routes.md、spec/residen3d-mechanisms.md、spec/routing-index.md、spec/routing.md、spec/sand3d-mechanisms.md、spec/scene-representation.md、spec/score-loop.md、spec/shape-parallel-subject-mechanisms.md、spec/sculpt-forge-mechanisms.md、spec/search-protocol.md、spec/shot-element-mechanisms.md、spec/self-form-mechanisms.md、spec/silk-shade-mechanisms.md、spec/silhouette-anchor-mechanisms.md、spec/skill-eval-mechanisms.md、spec/stunning-pipeline-mechanisms.md、spec/spec-templates.md、spec/stained-glass-mechanisms.md、spec/structure-generation.md、spec/stylized-water-mechanisms.md、spec/style-recipes.md、spec/swash-system.md、spec/tech-detail.md、spec/terrarium-mechanisms.md、spec/theme-pack-mechanisms.md、spec/theory-and-evidence.md、spec/tiny-planet-mechanisms.md、spec/texture-difference-mechanisms.md、spec/tiny-wild-mechanisms.md、spec/transparent-media.md、spec/tsubunova-increment-mechanisms.md、spec/ui-and-motion.md、spec/validation-protocol.md、spec/vegetation-and-forms.md、spec/vegetation-detail.md、spec/verification-pipeline.md、spec/vfx-forge-mechanisms.md、spec/visual-design.md、spec/visual-diagnosis-loop-mechanisms.md、spec/visual-reference-library.md、spec/visual-reverse-engineering.md、spec/vitrine-mechanisms.md、spec/vols-gs-mechanisms.md、spec/vrrt-mechanisms.md、spec/water-detail.md、spec/water-lab-mechanisms.md、spec/water-rendering.md、spec/weather-system.md、spec/world-director-mechanisms.md、spec/working-history-mechanisms.md、spec/world-taste-mechanisms.md、spec/x-theory-sweep-mechanisms.md

批量挑例测试/打磨走独立技能 worldforge-case-runner（同级 custom-skills，不随包分发）：分母先行、脚本生成骨架与 trigger-plan、check 三阶段、原作最后一列、经验写回；本包只管生成本体与机械门。

## Scripts 脚本表

| 脚本 | 用途 |
|---|---|
| tools/density-gate.mjs | 密度门 |
| tools/drift-check.mjs | 文档-代码漂移检查 |
| tools/first-draft-gate.mjs | 一稿门禁 target/form/lint/perf/candidates |
| tools/frame-gate.mjs | 像素帧门 |
| tools/gpu-verify.mjs | 独立 WebGL2 硬件验证，Shader 编译、像素回读与 GPU 计时；--scene 完整场景帧时测量（合作式钩子），软件渲染不得计硬件通过，按需用 `--soak-seconds` 复核渲染资源释放 |
| tools/material-floor-gate.mjs | 材质地板门 |
| tools/pixel-assert.mjs | 像素断言 |
| tools/prompt-fidelity-gate.mjs | prompt 保真门 |
| tools/score-calibration-gate.mjs | 自评校准门 |
| tools/subject-separation-gate.mjs | 主体分离门 |
| tools/verify.mjs | 验证通路单一入口 trigger/聚合门；four-arm 最终验收内嵌开发集污染检查（--exclusion 包外清单与冻结承诺对账）与盲评证据核对 |
| tools/visual-repair-loop.mjs | 真实视觉修复闭环（确定性软件渲染→诊断定位→根因→修复→重渲染→保护检查/回退，平面接触查悬浮与穿入，`--defect compound` 复验接触、构图、曝光与材质，回退后以最终帧为准，机械指标不冒充独立评审） |

示例：`node tools/verify.mjs trigger <trigger-plan.json>` 预检；`node tools/drift-check.mjs --strict` 漂移检查（维护时追加 `--usage --json` 查模块接入与规格重复）；`node tools/verify.mjs --level smoke` 冒烟验证。

## 9. 引擎分层

规格层 spec/、目录层 catalog/（44 类材质）、适配层 adapters/threejs/（THREE 注入，另有 adapters/rerun-protocol.mjs 共享协议）、工具层 tools/ 12 件必备门、测试层 tests/。移植按 spec/engine-adapter.md。细节见 spec/routing-index.md「引擎分层」。

