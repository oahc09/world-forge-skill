# 上游增量判定 + BLOCKED 站证据升级（吸收线并行件，PARTIAL）

2026-12-26 七路并行之吸收线。只改本地、未 push；本件与
`detail/absorb-parallel-upstream`、同名测试为 absorb-parallel 前缀新文件，
未改共享台账/路由/索引（合并时由父级登记节号与路由行）。未实渲、无真 GPU。

## 0. 分母与读了哪层（先报分母）

上游六仓逐个核 HEAD（GitHub API 只读，未克隆、未运行、未复制代码/资产）：

| 仓 | 已吸收基线 | 现 HEAD | 判定 |
|---|---|---|---|
| ZSeven-W/op-nova | 7113613 | 363f74a（12-24） | **有增量**：ahead 5 提交、改 66 文件、全仓 144 文件（src 50/docs 23/scripts 19/native 16/assets 15/examples 5/其余 16） |
| palamudin/Residen3d | 860 文件（§131，未记 commit） | 3f32d27（12-25） | **有增量**：全仓 930 文件（benchmarks/matter-lab 886、ridge-flight 25、其余 19）；12-25 三提交新增 Halb & Halv、Pikes Peak R13/R15 |
| dxu/wobble-fx（stylized-water） | 2b83681 | 2b83681 | identical，增量为零（已证） |
| LeanEntropy/cozywater | 01a0a82 | 01a0a82 | identical，增量为零（已证） |
| justin4ai/VolS-GS | §134 | 94f536c（12-18） | HEAD 早于吸收日，无新提交 |
| xirtus/Matsynth | 43de6b6 | 43de6b6 | identical，增量为零（已证） |

读的层级：op-nova 增量读 docs/movement.md、docs/release-notes.md 全文 +
66 文件变更清单（逐文件增删行数）；src/*.rs 增量正文未逐行（新文件
motion/play/program/project/references/update 等只知文件名与行数，
机制结论只取文档明说者）。Residen3d 增量读 halb-und-halv README 全文、
cutting.js、volume.js（前段）、三提交文件清单；打包 HTML（3307 行）、
字体/图片资产、Pikes Peak 19k 行打包 HTML 与 Logs 未逐行，数字为作者自述
不作定数。MIT 只学原理、原创实现。

## 1. 增量判定本身是一道门（upstreamDeltaAudit）

说人话：上游动没动、动了多少、我读了多少，三件事分开报。
HEAD 与基线相同 = 已证无增量（wobble-fx/cozywater/Matsynth 本轮即如此，
不是「没查」）；ahead>0 但一个文件没读 = BLOCKED 不许说吸收；
sha 变了但 ahead=0 = 分叉/强推，必须重定基线。分母（全仓文件数）缺失
不许下判定。反模式：只看 pushed_at 日期就报「有更新/无更新」。

## 2. op-nova 0.2.x 真增量（吸收三件）

基线后五提交：v0.1.2 双语、0.2.0 项目定义玩法+实时试玩、0.2.1 视觉
brief+深度测试 3D+竖屏、motion 脚接触/横移/后坐、阴影板修复。

1. **actor 步态契约**（actorGaitAudit）：角色用稳定 id 跨帧认人、位置是
   脚底基准（米）、瞄准 yaw 与移动方向解耦（横移时始终朝前开火）；
   跑道滚动而角色世界坐标不变时必须单独声明地面速度，否则脚滑——
   步频速度与「世界位移+声明滚动」对不上即判滑步。开火是边沿触发
   （false→true 才后坐，持续 true 只亮枪口）。本包 motion-system 有
   接触/步态通则，缺的是这组可机械判的契约字段。
2. **视觉 brief 预算**（visualBriefAudit）：参考图/视频进策划模型前先
   压成有界证据——静帧 + 每段视频至多 4 张有序关键帧，原视频/音频
   不发送。发原片或关键帧乱序判失败。这是「参考图定构图」的上游
   对应物：参考材料也要有分母和出境边界。
3. **执行预算双计**（只登记未入核）：脚本预算同时算实际运行量与耗时，
   桌面被挂起不误判超时——与本包等待非失败同族，宿主工程项。

不吸收：i18n、自动更新（SHA-256 清单+旧版备份）、QuickJS 运行时、
打包签名状态——引擎/宿主层，非规格层。15 个 MCP 工具数、下载体积等
为二手/作者自述，不作定数。

## 3. Residen3d 真增量（吸收两件，登记两件）

1. **切面与称重同场**（cutMassAudit）：Halb & Halv 八种糕点按质量
   等分——渲染的内部场（面团/馅料/气泡）与称重的场是同一份体积场，
   切面露出的就是被称的东西；左右质量守恒、评分看质量失衡不看面积。
   本包 matsynth 有整块切面（burn 揭示下层），缺「切面=计量场」这条
   一致性门。气泡场细节（不等气泡二次生长前沿、双到达保膜）只登记，
   参数为视觉系数作者明说非食物实测，不搬数值。
2. **支点摆动不变**（pivotSwingDrift）：刀绕选定支点摆角，支点在
   板面上不动，哪怕离中心很远；绕中心旋转的实现支点会漂，机械可判。
   通用化：任何「绕手选点旋转」的交互（相机枢轴、工具摆角）同门。
3. 登记未吸收：Pikes Peak R15 空间天气锋面（fronts.js/.py/.wgsl）与
   kitfx/roadfx——只有提交信息与文件清单证据，正文未读，不臆补机制；
   R13 七车竞速/命名房间/滚动维修同理。待下一轮逐文件读 Source/mp
   增量文件（fronts/kitfx/roadfx/intrusion 共约 8 文件）再判。
4. 站位/身高改变可见性与锯切方向但不改变质量——「视角参数不得污染
   计量」与 §3.1 同族，README 明说，登记为判据注脚。

## 4. BLOCKED 站证据升级判定（blockedStationAudit）

逐站现状（证据五档：0 空壳/1 二手/2 运行态/3 加载代码/4 源码深读）：

- **lagoon/moss/quartz**（webgpu.toys，108 件最新三件）：仍 1 档。
  本轮新证据仅站内索引文本复核（六园/六花/八色与 §139/§144/§145
  一致）+ 作者 X 帖二手（quartz 彩色水晶 WGSL）。**新假设**：同站
  garden/pearl 有逐件 llms.txt 且含实现细节（高度场尺寸、资产来源），
  lagoon/moss/quartz 可能也有逐件 llms.txt——但未抓到之前只是待验
  假设，不算证据、不升级。父级实时浏览器或文本抓取逐件 llms.txt
  是最便宜的升级路径，优先于抓 bundle。
- **strata-waterfall**：目标站身份仍未决（§145 误访 404）；本轮搜索
  只得无关同名（体积渲染 Strata、海洋 Strata），目标 URL 未找到，
  封顶 0 档。先找回用户原始链接再谈机制。
- **bisat/transient/nocturne/fish**：本轮公开搜索无新材料（bisat 只得
  无关词义/桌游），维持 BLOCKED，不臆补。
- 规则入核：升级必须有对应档位的新证据；兄弟页 URL 模式推测只是
  假设；目标身份未决封顶空壳档。

## 5. 验收

单测 tests/absorb-parallel-upstream.test.mjs：解析/不变量/负对照
（identical 判 noop、未读判 blocked、滑步检出、关键帧超限/乱序/
发原片拒绝、切面守恒与失衡、支点漂移对照、假设不升级/身份未决封顶）。
未实渲、未独立盲评、真 GPU UNVERIFIED，PARTIAL 不摘。
