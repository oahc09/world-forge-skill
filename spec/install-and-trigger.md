# 安装与触发（各 host 技能目录、触发词、验证方法）

本文件只写确知约定；不确定的 host 一律标注「以该 host 官方文档为准」，
不编造目录与自动触发行为。技能包本体是目录 `world-forge/`（含
SKILL.md 入口 + spec、catalog、adapters、tools、tests 各层），安装 = 把整个
目录放进 host 的技能目录，SKILL.md 的 frontmatter `name`/`description`
决定 host 如何索引与匹配触发。

## 1. 检查当前宿主

目录存在只表示文件已落盘。在 Cindy 等宿主中，先核对当前会话可用技能列表里是否出现 world-forge，再按第 4 节验证加载。切换设备、工作区或执行环境后重新检查。不能用其他宿主的注册记录推断本机状态。

## 2. 各 host 技能目录（确知约定）

| Host/约定 | 技能目录 | 说明 |
|---|---|---|
| 通用 Agent Skills 约定（多 host 采用） | `~/.agents/skills/<name>/SKILL.md`（用户级）；项目级 `.agents/skills/<name>/SKILL.md` | 目录名与 frontmatter `name` 一致（本包为 `world-forge`）；具体 host 是否支持用户级/项目级、优先级如何，以该 host 文档为准 |
| 其他 host（IDE 插件、CLI agent、自研 runner 等） | 以该 host 官方文档为准 | 本文件不列未核实路径；接入前先查其技能目录、frontmatter 字段要求与触发匹配方式，再按 §4 验证 |

安装动作（通用）：整目录复制（不要只拷 SKILL.md——spec/catalog/
adapters/tools 是流程本体，只拷入口等于没装）；复制后确认
`world-forge/SKILL.md` frontmatter 的 `name: world-forge` 与目录名一致；
用已验证的 Node.js 24 在包根运行 `node tools/drift-check.mjs --strict`
及 `node tools/verify.mjs self-test`，检查包内引用和门禁负对照。
需要验证浏览器接入时，按 [岩石标本示例](../examples/stone-study/README.md)
生成画面并过门。

## 3. 触发词（description 匹配面）

触发靠 host 对 SKILL.md frontmatter `description` 与用户请求的语义
匹配（各 host 实现不同，有的还支持显式点名技能）。本包 description
覆盖的触发面（与 SKILL.md frontmatter 同步维护，改一处改两处）：

- 形态词：3D 场景、游戏（可玩世界/关卡）、风格影片/动画短片、
  动态壁纸、主题（锁屏/桌面主题视觉）、静态场景/产品棚拍、
  系统模拟、音视频分析/可视化、交互系统/落地页 hero。
- 意图词：把想法做成可运行的世界/场景/影片、先落规格再生成、
  程序化生成、风格复刻/参考图驱动、渲染质量/材质光影打磨。
- 不触发面（避免误触发）：纯文案/翻译/数据分析报告、单张图片
  生成或修图、与画面/世界/模拟无关的普通编码——这些请求即使
  含「场景」等词也不应加载本包全流程；路由段（spec/routing.md）
  对研究型/工具层有启用表，但那是已触发后的形态判定，不是
  把一切任务都吸进来的理由。

description 保持简洁：一句话形态清单 + 一句方法（先规格/IR 再
生成、反馈收敛）+ 来源一句；触发词扩充只加形态词，不堆形容词。

## 4. 验证触发（装完必须验，不假设）

1. **列表验证**：新开会话，问 host 的技能列表（如「你有哪些
   技能/列出可用 skills」），确认 `world-forge` 在列且 description
   为本包文案。列表里没有 = 未注册，先查目录位置与 frontmatter，
   不要靠请求硬触发。
2. **请求验证**：给一个典型场景请求（如「做一个可玩的 3D 小
   场景」或「把这个想法做成风格短片」），看 agent 是否加载本包
   并先走路由定档/定原型（spec/routing.md）再开工；若直接写代码
   未读 SKILL.md，即未触发，检查 description 匹配面或显式点名
   「用 world-forge 技能」再试，并把结果记为该 host 的触发事实。
3. **完整性验证**：包根运行 `node tools/drift-check.mjs --strict`
   与 `node tools/verify.mjs self-test`。需要复跑历史案例时再按
   spec/verification-pipeline.md 配置包外案例库。
4. 验证结论只对该 host、该版本成立；换 host/升级 host 后重验，
   不把本机已注册事实外推为「到处自动触发」。
