# 效果证据台账明细 §55–§84

2026-12-22 至 12-23 的逐轮完整记录：vfx-gameplay 深挖、冲击力与细节三轮、OpenPBR 与施法层、Opus 5.6 拆解、流体/彩绘玻璃/宝石研磨/水上摩托、图谱案例打磨与 verify smoke 根因、3DGS 提取与 .spz 资产族、五链接与六链接吸收。

本文件收 `spec/evidence-ledger.md` §55–§84（含 §80b）的完整逐轮记录，章节号与主台账一致，引用写「evidence-ledger §55」等原号；主台账同节是一行结论索引，旧结论被后续轮次推翻或收窄处以主台账索引的标注为准，本文件原文保留当时口径（含当时的「未打包/未 push」与测试计数，当前态以 README 与 git 为准）。数字口径警告见主台账 §5，引用本文件任何定数前先读。证据图与逐题原始分在包外研究目录，不随包分发；真实 GPU 帧时间全程 UNVERIFIED（SwiftShader 软件渲染）。

---

## 55. 2026-12-22 vfx-gameplay 九族+post 深挖细化（PARTIAL）

探针扫包络连续性/确定性/极端参数/默认关零回归后逐族细化
（spec/particles-and-post.md §1.11.1 原理/边界/失败模式）并修
真 bug: spin 当速率乘绝对 t 使黑洞坍缩期角速度 13-17 倍、
法阵符文反转（改解析积分 spinPhase）; 雾 shader push 死代码
（改位移采样）; 光束宽度 scale 轴错位过冲伸长穿命中点;
impact speedLines 末端跳变 0.6、rune 残留柱瞬间消失+alpha
跳变 0.4、beam 短 fire fade 跳变 0.36、telegraph 脉冲实际
频率 84 非标称 32; 极端参数 NaN 类（wake life0/fog radius0/
spiral horizon0/volley perWave0/warp slowScale 越界）全钳制,
未知 shape/mode 抛错; post aspect<=0 透镜静默失效、CPU 镜像
越界、setLens 部分更新重置 center、色差上限名实修正。
单测 vfx-gameplay 81->134、particle-post 67->75, 全量 95
文件绿（并行 impact-kit 在途）; 三套 exact demo 重建实渲
errors=[], bypass 像素差 fog 4.42%/lens 23.13%/impact
99.98%（t0.02）。drift FAIL 仅并行 impact-kit 未登记三项,
非本轮; verify smoke 100s 超时未完成。仍 PARTIAL: 未独立
盲评、真 GPU/移动帧时间 UNVERIFIED。只改本地未打包未 push。

## 56. 2026-12-22 冲击力深度打磨 impact1（PARTIAL）

用户判定冲击力不足。参考量化五拍时序/hit-stop/trauma 震屏/
三值色板/选择性 bloom 落规格 §1.12 数值靶; 新通用件
systems/impact-kit (纯核包络/震屏/色板 + 次级层暗背衬/光池
裂纹/双环/碎屑/前景火花/速度线, 单测 120) + 21 道统一
impact 呈现 (暗舞台压暗/低机位近距/主体放大/FOV punch)。
三轮剂量修正: r1 次级层全面洗白回滚, r2 圈环抢戏, r3/final
降 rim/曝光/定向修。双盲评 42 图混旧锚: 新版 0/21 双过 3.5
(双过仅旧锚传送门/闪电), 对锚 14 胜 3 平 4 负, 地板均值
2.74 vs 2.24; gameplay 大涨幅含舞台占幅增益, 配方十二道
5 胜 3 平 4 负 (传送门裁切/闪电地面环稀释输锚)。
分离门 declared 框: 1 PASS (烟花) 16 WARN 4 FAIL 未调阈值。
exact demo 21 切换 headless errors=[], 全量 tests 95/95,
drift --strict PASS, 包内 0 图。PARTIAL: 未过 3.5 门不冒充
成品级; 真 GPU UNVERIFIED。只改本地未打包未 push。
明细 research/unity-vfx/impact1/ (PLAN/BLIND/shots)。

## 57. 2026-12-22 冲击力三轮单变量差异实验 impact2（PARTIAL）

用户令续打3轮每轮找关键差异。轮1地面层级倒置(地面带亮像素
36.4%>主体25.9%): groundDose.36双盲0胜20平1负、均值2.56/2.57
证伪回滚。轮2噪声层(碎屑/速度线/火花): noiseDose.22双盲
1胜19平1负、均值2.607=锚证伪回滚。共同证据: 呈现剂量盲评
不可见。轮3弱主体缺凝聚核心: makeSubjectCore实体芯+rim壳+
光柱+轨道碎片(弱道大剂量)双盲10胜11平0负、地板均值
2.762 vs 2.488 (+0.27), 弱道impact/projectile/slash各+1.0,
双过3.5 frost/portal(新旧同)。成立, 保留轮3终局呈现。
残余: 核心白球过曝+碎片同质化。规格§1.12已登记判据。
exact demo每轮21切换errors=[]; 真GPU UNVERIFIED; 只改本地。
明细 research/unity-vfx/impact2/ (PLAN/round1-3)。

## 58. 2026-12-22 扣细节单变量轮 detail-polish（PARTIAL）

10 例逐例审计（主体/材质/边缘/接触/色彩过渡量化）后每例唯一单变量:
盘面细丝/hero车三级件/机身表面系统/fresnel边缘光/帆布缝线/室内接触影/
羽片层/锦鲤斑纹/犬毛毛流/接触影足迹。新增 detail/detail-audit 像素
审计纯核+spec/detail-polish R31（主体裁框防负空间误判），单测 5/5，
drift --strict PASS（tests96/adapters158/直引119）。审计下限 6 例全达、
4 例主判据达子判据未达（04 sep门量未重算/992两区/09全帧flat/10原ROI
mean）如实 PARTIAL。双盲评（同模型自盲非真独立，个别理由 confabulation
打折）新18/旧2/平0，对照上轮小剂量 8/0/12——变量落大面积主体表面后
可分辨性提高。992 旧帧相位不可复现已证，用同 t bypass 对照。
明细 validation/detail-polish-20261222/（包外）。真 GPU/真独立评审
UNVERIFIED，效果层 PARTIAL 不摘。只改本地未打包未 push。

## 59. 2026-12-22 细节打磨 impact3（PARTIAL）

用户判定整体还行、细节有差异。逐道 2x 裁切审计: 21/21 共用
通用白切面球核心+白三角碎片+梯形光柱三件套同质化, 近白
(min>=210) 超 2.5% 共 6 道 (beam/slash/impact/fog/blackhole/
rune)。轮A 语义核心变体 (19 variant 逐道形态+三值色小热芯
+碎片形状族分化+光柱收窄): 双盲对 impact2 轮3 锚 1胜20平
0负, 地板均值 2.726 vs 2.714 (+0.012), 过门 portal 1/21。
轮B 接触层 (暗接触盘+彩色过渡环): 双盲对轮A 1胜20平0负,
均值 2.857 vs 2.845 (+0.012)。两轮假设在盲评地板尺度证伪:
细节同质化裁切可见、修掉后地板维不涨 (与 impact2 剂量证伪
同型: 地板约束在主体内部精致度/形态先验)。语义变体保留为
细节沉淀 (用户细节诉求对症, demo ?round=0 可对照), 不宣称
画面过门。分离门 declared 中心框: 1 PASS/13 WARN/7 FAIL
未调阈值。tests 96/96, impact-kit 141, drift PASS, 包内
0 图。真 GPU UNVERIFIED。只改本地未打包未 push。
明细 research/unity-vfx/impact3/ (PLAN/audit/roundA/roundB)。

## 60. 2026-12-22 OpenPBR Surface 吸收（PARTIAL）

用户令学习 academysoftwarefoundation.github.io/OpenPBR。只读规范
全文 v1.1.2（未下载/运行 MaterialX 参考实现），对照 44 类目录与
Filament BRDF 核逐项找真缺口：EON 粗糙漫反射（Lambert 给不出粉体
掠射压平）、F82 金属边缘凹陷、coat 吸收染色/内反射变暗/粗糙化/
伪 TIR、specular_weight IOR 调制、SSS alpha 反演与透射体积散射
系数、Abbe 色散参数化、薄壁模式、fuzz≠sheen 语义、元数据纪律
（ACEScg/cm/µm）。原创落地 detail/openpbr 纯核+spec/openpbr-
mechanisms（42 参数全表/缺口账/拼装分账防双扣/双向转换 lossy
清单），单测 22 项：EON 白炉积分=1.000（补偿归一自导，规范转录式
差 pi 因子以实测锁）、F82 锚点、coat 变暗锚 Δ≈0.52（Eb0.5/η1.6
粗糙基底）、aniso 双口径往返恒等。探针抓 thinSheet 非 RGB 数组
NaN 已修。PARTIAL 保留：fuzz LTC 表未吸收（数据不在规范文本）、
目录 σ/coat_color/金属边缘色未标定、实渲对照与联合白炉未做、
GGX 多重散射补偿仍缺、真 GPU UNVERIFIED。基准决策：Filament
仍为 BRDF 基准，OpenPBR 作互操作+补瓣层不翻转全包语义。
只改本地未打包未 push。

## 61. 2026-12-22 LinearAbiltyCastingThreeJS 吸收（PARTIAL）

用户令吸收 achrefelouafi/LinearAbiltyCastingThreeJS。只读深挖
（commit 97f1de1，代码 MIT Copyright (c) 2026
mohamedachrefelouafi；FBX/HDR/贴图资产不在 MIT 内不吸收），
未运行/构建其代码，README 数字为作者自述不作定数。对照九族/
particle-fx/post-system：单点机制本包更深，真缺口在交互施法
工程层——玩家瞄准状态机统一 cast 契约、米制 SDF 指示器、
travelling front 时钟、无量纲记录+live 参数、snap 双时钟、
参数 ribbon 角色复用、beam facing 三层权重、灯池/冷却/分数
发射器预算契约。原创落地 detail/linear-casting 纯核+
systems/aim-casting 指示器件+spec/linear-casting-mechanisms，
单测 71 项（front 解析积分/反函数往返、米制恒宽、zone 外唇
诚实、snap 落回、合并原型污染防护等）。刻意不同于源：状态 t
纯函数可 scrub（源 dt 积分+Math.random）、读数诚实外唇=真半径
（源 boundaryBias 越界）、invalid 非颜色单编码、cast 载荷拷贝。
PARTIAL 保留：指示器件未实渲盲评、事件流式 GPU 粒子池/decal
池/distortion 通道/program prewarm 未落地、灯池无优先级抢占、
真 GPU UNVERIFIED。只改本地未打包未 push。

## 62. 2026-12-22 awesome-opus-5.6 22 例逐个拆解吸收（PARTIAL）

用户令逐个拆解 dataelement/awesome-opus-5.6（commit a55cbcc，名单
CC0-1.0 只覆盖名单，作品归作者；Opus 5.6 未正式发布、归属与耗时
均为作者自述无失败分母）。分母 22 件：3D 5/Web 3/动画带源码 7/
纯视频 7，作者集中于约 8 人。证据分级：动画 7 例+jazii 三例+
tiles+inkling 读源码文本（只读未运行）；3 个 claude.ai artifact
源码不可达只有描述层；纯视频 7 例只有 6 帧预览节选、机制推断
标强度。许可证仅 bide/inkling MIT，其余多无声明=保留权利，
同人 IP 不碰，全部只学抽象机制原创重写。理论提炼两轴：乐谱即
世界模型（整数帧节拍网格/乐谱查询层/track 绑定账/事件账本）与
身份守恒变换（元素池 key 匹配/刚性件无 scale 槽/爆炸装配/
pass 门同谓词/守恒单调账）。原创落地 detail/film-score（47 测）
+detail/identity-morph（39 测）+spec/opus56-mechanisms（22 例
逐个表/理论/缺口账），drift --strict PASS（spec 79/tests 100/
adapters 163，直引 123/163）。PARTIAL 保留：合成人声全链、deck
机制、FPS viewmodel、2D 手绘叙事、纸媒介、cel 头等登记未落地；
新核未实渲盲评，听感/真 GPU/真独立评审 UNVERIFIED。只改本地
未打包未 push。

## 63. 2026-12-22 Opus 5.6 六仓逐个拆解吸收（PARTIAL）

用户令逐个拆解 JackChen-me/awesome-claude-opus-5.6-games（41）、
emilyduet/opus-demos（16=4题×4强度）、flowith-ai/awesome-claude-opus-5.6
（679=作品306+对照373）、evalcases/awesome-claude-opus-5-6-cases（36）、
fengyiqicoder/awesome-opus-5.6（80）、mehditalebidev/claude-opus-5-6-showcase
（建成5）。毛数857仓间大量同作转载不报合并唯一数；模型归属/耗时全作者
自述无失败分母，对照帖无盲评禁止读作模型优劣。许可证：三仓名单CC0只
覆盖名单、evalcases无许可保留权利、emilyduet CC BY-NC禁商用、mehdi整体
MIT。去重：fengyiqi id1-23与已吸收22例同集、evalcases确切重复2、flowith
疑似同作14-17（标题改写须id对齐）。理论补三轴：验收即玩法、制造过程
即叙事、强度梯度只加验证深度。原创落地 detail/attract-contract（22测）+
detail/gesture-recognize（17测）+detail/voxel-mesh（21测）+detail/thread-craft
（20测）+spec/opus56-6repos-mechanisms。PARTIAL保留：地理数据管线/时间
冻结/风格前锋/塞流延迟/公平分配/照片消融/Blender DCC（定位冲突待裁决）
等登记未落地；四核未实渲盲评，真GPU/真独立评审UNVERIFIED。只改本地
未打包未push。

## 64. 2026-12-22 vfx-forge 吸收（PARTIAL）

kevintngo/vfx-forge（MIT, Kevin Ngo, 52b2b79）只读深挖未运行：15 效
完整小场景，题材本包已有；真缺口引擎层四组原创落地
detail/fluid-kernels+volume-kernels（欧拉气体/体积链纯核）+
detail/scar-reveal（损伤场/逐片显形/级联）+detail/spectral-air
（光谱大气/alpha 覆盖率）+spec/vfx-forge-mechanisms，单测 23 项。
PARTIAL：GPU 流体编排/云顶场/远景图集/扭曲通道等登记未做，
未实渲盲评，真 GPU UNVERIFIED。只改本地未打包未 push。

## 65. 2026-12-22 X 帖 sunset_evm 四角色/timing 吸收（PARTIAL）

用户发 X 帖 sunset_evm/status/2135368155950125413，主聊天读全文
转述要点（四角色 Director/Builder/Sound/Critic、timing.json 单一
时钟纯函数 renderAt(t)、10s30fps 只导 300 帧、弹簧过冲闭式、
check.py 硬检查盲评 AB、BT.709 打标）；未复制帖文/代码/常量，
效果耗时类自述不作定数。对照已有 renderAt 原则/film-score 乐谱/
springStep 数值积分/盲评翻转教训，真缺口为 timing 文件契约与
导出门。原创落地 detail/film-timing 纯核（timingVerdict/四角色
交接账读旧版 FAIL/framePlan 终点不导非整数如实报/springClosedForm
解析解三档+过冲峰时 settle 公式/exportHardCheck 一票否决/
bt709TagVerdict 三标签成套 srgb 冒充硬错/blindABVerdict 位置
偏倚作废）+spec/film-timing-mechanisms，单测 13 项全过。
PARTIAL：未实渲短片盲评、709 只验声明值未验编码器写出与
播放器读回、四角色漂移率未测，真 GPU/听感 UNVERIFIED。
只改本地未打包未 push。

## 66. 2026-12-22 三链接吸收 pixel-worlds/poolroom/FireyJS（PARTIAL）

三源只读深挖后只补真缺口、原创实现（不复制代码/资产/文案/
调参值），只改本地未打包未 push。
1) aimrdy/pixel-worlds（MIT，1d24d86，零测试）：像素画 mip 链
（EPX 上采样+投票下采样+整像素纪律）、动态部件合并账
（part-id+矩阵调色板，scene-merge 只管静态）、多方位剪影 IoU
跨作品防重、逐像素颤动翻转定位+held 对照。落地
detail/pixel-world-kernels+spec/pixel-world-mechanisms，单测
12 项（含 EPX→投票往返恒等、单方位雷同即 FAIL、held 不确定
负对照）。
2) poolrooms-next.pages.dev（Poolcore 泳池后室站）：只能抓到
加载空壳，引擎与画面未证实，不声称复刻该站；机制为题材通则
原创：模数房间图（连通/回路/门洞对齐）、静水一体化契约
（Fresnel 反射+Beer 吸收+焦散分账不超支）、瓷砖世界网格
（转角缝对齐+远距摩尔纹衰减）、涉水漫游纯核（碰撞滑动/
水深减速/帧率无关解析积分）。落地 detail/poolroom-kernels+
spec/poolroom-mechanisms，单测 12 项（含断连/门错位/焦散
超支/转角错位负对照、30/120/7Hz 同终点）。
3) maxliebscher/FireyJS（MIT，93a4c30，数值作者自调不抄）：
反应薄层段积分+质量归一体积积分、蔓延三通道网格（接触 max/
辐射环带/飞火哈希确定性，防火带断言）、带历史热材料体
（指数精确解/炭化结壳单调/回火计数/大步细步一致）、风历史
积分年龄回溯+在途燃料关阀尖端延迟。落地 detail/fire-kernels+
spec/fire-mechanisms，单测 16 项（含接触不双倍、防火带篡改
负对照、一步与三百步同账）。
新单测合计 40 项全过，drift --strict PASS（spec 85/tests 109/
adapters 175、索引 175/175、台账至 §66），全量测试 499 pass/
0 fail（约 179s）。PARTIAL 保留：三核均未实渲盲评、效果层未验证；IoU 阈值/
摩尔纹带/涉水与蔓延参数为起始带未标定；poolroom 目标站未证。
真 GPU/真独立评审 UNVERIFIED。

## 67. 2026-12-22 至 12-23 Opus 5.6 五例/十例测试与细节 R32–R34（PARTIAL）

六仓案例挑 5 例（火把地牢/浮世绘赛车/冻结暴雨/夜市捞金鱼/
窗边猫，均有 prompt 与演示）Standard 全流程：trigger 预检全过、
每例组装 4–6 件，盲评 20/20 选技能版（图底栏 arm 标签泄盲，
只作弱证据）；原作图后补官方预览图入三列最后一列。差异主因
机位类型错位（远景沙盘 vs 贴身视角），沉淀 detail-polish R32
机位先对齐+pitfalls「远景沙盘默认」；五例各 3 轮单变量打磨后
盲评赢 3 输 2（暴雨/猫贴身特写放大形体材质短板，如实记输）。
再挑 10 例带逐字 prompt+官方效果图测试：trigger 全过、组装
4–5 件，盲评 40/40 选技能版（同泄盲弱证据），保真门后 5 例
因身份件缺失如实 FAIL、材质门 10 例 PARTIAL（程序化材质非
资产级）未凑绿；剩余差距媒介错位与密度账，沉淀 R33 媒介先
对齐+原作密度账+盲评清标签。十例各 3 轮细节打磨（媒介→密度
→光）盲评打磨后 16 胜打磨前 4 胜（标签已清、翻转一致），
沙鲸输（像原作不等于更好看）如实记，沉淀 R34 媒介层先行。
明细 validation/opus56-test5-20261222/、opus56-polish-20261222/、
opus56-test10-20261222/、opus56-detail-20261223/（均包外）。
PARTIAL 保留：同模型自盲非真独立评审、资产密度与形体差距、
真 GPU UNVERIFIED。只改本地未打包未 push。

## 68. 2026-12-23 补齐输的方向 R35 与 verify smoke 超时根因（PARTIAL）

十例打磨输/平三例补细节丰富度：沙鲸放大占半屏找回冲击力
（粒子 900→5700、前景沙脊、逆光金纹）、潜艇甲板收窄拉长
纵深+军舰三级件+海面真起伏、剑斗甲胄逐件分层+地面软边
反光+岩簇宝塔密度；盲评 6/6 选打磨后（左右互换同选），
沉淀 detail-polish R35。资产层差距保留：鲸写实皮肤、军舰
表面明暗、斗士比例姿态、真镜像反射，调参数补不了。
梳理时 verify smoke 110 秒超时未确认，今晨查清非卡死：
实测全程 128s（verify.test 91.7s 内含约 14 次 standard
复跑、syntax-smoke 185 次 spawn --check 占 17.2s、
gates.test 16.8s 顺序跑），110s 是调用方上限不够。
修法不降门：syntax-smoke 改单子进程 vm.SourceTextModule
批量 parse（185 文件 17.2s→0.23s，坏文件负对照实测能抓，
子进程无可解析输出记 FAIL）；smoke 两份测试并行跑
（standard/full 全量仍顺序，runner 失败逐份 FAIL）。
复跑 smoke PASS 47/47、SKIPPED 7（与修前同分母），
全程 107.6s。本机 1.5 核并行有争用（verify.test 并行下
104.6s），下一杠杆是 negativeControls 约 40 次 spawn
批量化，本轮未做。PARTIAL 保留：同模型自盲非真独立评审、
真 GPU UNVERIFIED。只改本地未打包未 push。

## 69. 2026-12-23 RayEngine 量测机制吸收（PARTIAL）

用户发 3dnchu 介绍文，追官方仓 juggrnaute/rayengine
（Apache-2.0，75dba9b）只读 README，未运行未读源码。
12 项机制处置：已有 5（同光题材/同渲染器纪律/混合光追
分账/降噪契约/真值原则）、补 5（线性 HDR 对账/冻时间
定路径采序列+settle 账/镜面主表面替换/按功率选光 pdf/
能力探针 fail-visible，detail/ray-measure 纯核单测 8 项）、
登记未做 2（打包传递闭包、MCP 编辑）。源帧数与驱动
宣称作者自述不作定数。PARTIAL 保留：未实渲、真光追
GPU/降噪质量/真值收敛 UNVERIFIED。只改本地未打包未 push。

## 70. 2026-12-23 jeantimex/fluid 粒子流体吸收（PARTIAL）

用户发仓（MIT，9daf3ae，约 4.5 万行）三线只读深挖：
SPH 双密度松弛、FLIP/APIC 四变体、渲染四路。20 项机制
处置已有 5/补 12/登记未做 3（GPU 编排、PCG、真表面
张力），shot-element 登记的真 FLIP/SPH 纯核缺口补齐：
detail/particle-fluid 单测 13 项。源缺陷修正后吸收：
压力改 Monaghan 逐对守动量、粘度归一化双缓冲、外推含
真零速、厚度弦长不截断、仿射钳制、补 CFL 子步与哈希
相邻碰撞审计。PARTIAL 保留：未实渲、真 GPU/帧时
UNVERIFIED、参数未标定。只改本地未打包未 push。

## 71. 2026-12-23 彩绘玻璃光传输机制吸收（PARTIAL）

用户发 iamtechartist/threejs-stained-glass-animals（MIT，
fdc8928，2026-12-22 建仓）只读深挖 light/mats/stag/post/
glass 全文与 animals/water/main/views/sound/fx 注释头，未运行
未复制；动物石件为 Tripo/Blender 资产不吸收。机制处置：已有
（透明介质/焦散/身份守恒/步态/水面反射/post/音景/机位）、
补 6 组（光视角双层染色 shell×inside+静动缓存、Voronoi 铅条
片场、按铅条切体+逐片装配熔铅热、投彩球极幻灯、体积步进
同源光束分账，detail/stained-glass 单测 16 项）、登记未做 2
（UI 厚玻璃 SDF 折射、五图材质 GPU 编排）。核心一致性：光束/
地面色块/投彩同源同一染色账。PARTIAL 保留：未实渲、真 GPU/
帧时 UNVERIFIED、软度/铅条占幅参数未标定。只改本地未打包
未 push。

## 72. 2026-12-23 GameDev-AI 全站对照吸收（PARTIAL）

用户发 csdjk.github.io/GameDev-AI/?lang=zh。站点 SPA 文本
空壳，以数据包条目表（精选 40：特效15/后处理14/材质7/
渲染2/性能1/工具1）+README.zh-CN 为准，只读未运行未复制，
仓 MIT。2026-12-21 材质六机制已入包，本次逐类：已有
（材质7/特效15题材/暗角颗粒FXAA自动曝光眩光/草实例化）、
补 6 组（战争迷雾 LOS+记忆、UV 笔刷接缝+texel 密度、
Panini 投影、调色套件、SDF 粒子碰撞、网格粒子出生+
视差闪卡，detail/gamedev-catalog 单测 6 项）、登记未做
（Unity/URP 案例集逐条、社区/术语、复现包宿主工程）。
PARTIAL：未实渲、白平衡近似、网格 LOS 非多边形可见性。
只改本地未打包未 push。

## 73. 2026-12-23 《ひとつぶ》宝石研磨机制吸收（PARTIAL）

用户发 frontiergames.jp/games/hitotsubu。原站 JS 空壳
（辉光%/鉴定/削りすぎ%），玩法以公开介绍文为准：72 种
宝石 8 光学家族、粗磨去皮/细磨去雾/久磨同处永久云/
旋转引导/水洗鉴定/图鉴/宝石箱 24 锁定，未运行未复制。
已有：gem 材质类、transparent-media 折射火彩、UV 笔刷、
损伤场显形。补 detail/gem-polish 纯核单测 10 项：物体
空间四账场（皮/雾/永久云/粉尘）乘法辉光、双工具门控
（粗磨雾地板/细磨被皮挡）、过磨 heat 预警→损伤只增
双账鉴定、未磨质心引导转位、星光/猫眼/变彩/条纹
光学核、图鉴宝石箱账。登记未做：72 种参数表、合成音、
原石形体生成。PARTIAL：未实渲、参数起始带未标定、
原站手感未亲验。只改本地未打包未 push。

## 74. 2026-12-23 Blue Velocity 水上摩托机制吸收（PARTIAL）

用户发 bluevelocity.vercel.app。原站 JS 空壳（Starting up），玩法以
公开介绍文为准（PromptShipped 2026-12-22 收录，作者 @ajay_2512x，
模型归属站点说法未核实，prompt 未公开）：水上摩托热带海洋 13 岛、
三模式 free/trial 两圈/challenge 风暴漂浮物、点按跳长按加速、
空中旋转/后空翻/桶滚松手整平，未运行未复制。已有：海洋/浮力采样、
forms/boat、陆地车辆、跳跃/着陆判分、水花粒子。补 detail/watercraft
纯核单测 10 项：喷射转向（无油门不转向）+滑行抬升吃水+二次阻力
终速解析、波面斜率腾空弹道、特技整圈对齐才计分半圈摔零分、
点按/长按/Shift 消歧、水花发射账腾空为零、三模式检查点顺序计圈
+漂浮物种子散布避门。登记未做：岛屿地形碰撞、触摸布局、引擎声、
多机位表。PARTIAL：未实渲、参数起始带未标定、原站手感未亲验。
只改本地未打包未 push。

## 75. 2026-12-23 3DGS 提取未得+解析投影纯核补齐（PARTIAL）

用户发 splat-model.deepmint.studio（look=emerald-velvet-3d）
令提取 3DGS 文件。资产未取得：文本抓取 JS 空壳、搜索引擎
未索引、本机无 live browser；模型内容/格式/look 语义/
许可证全未证实，不凭链接字面猜。补包内真缺口（此前只有
explicit-api 确定性边界一段）：spec/gaussian-splat-mechanisms
提取协议+格式账，detail/gaussian-splat 纯核单测 10 项
（嗅探 magic 优先 gzip/zip 只算候选、PLY 头审计、.splat
32B 往返、资产审计、协方差、EWA 投影、排序并列裁决、
tile 键、前到后合成顺序负对照）。登记未做：SPZ/SOG/
KSPLAT 解码、PLY body 解码、GPU 排序编排。PARTIAL：
未实渲、真 GPU/帧时 UNVERIFIED。只改本地未打包未 push。

## 76. 2026-12-23 Pipeline 冲浪 + splat .spz 资产族浏览器实测吸收（PARTIAL）

两件此前文本抓取为空壳、浏览器实测补齐。Pipeline 冲浪：
管浪越深倍率与危险率同涨、浪尺度压迫、菜单即活演示。
补 detail/surf-tube 纯核单测 7 项：管深倍率二次/危险率
指数超线性+落唇追速比、期望入账内点最优 dwell*=1/hazard、
出管才兑现整趟账（未兑现单列/存活连乘）、尺度压迫指数
（浪高人身比+悬挑+陡面）四档+骑手可读地板、菜单即演示
六项审计（同场景同时钟/世界推进/同规则未声明差判作弊/
机制露面/接管不跳变，区别于 attract 自玩）。
splat-model 站：实测资产为 .spz 且 look 切换换资产本身
（一族模型非着色层），§75「资产未取得」更新：格式与
look 语义已证实，文件未下载、逐 look 字节/高斯数/许可证
仍未证实。补 detail/gaussian-splat 三函数单测增至 13 项：
classifyLookSwitch（资产族/着色层/mixed 判定定提取范围）、
auditSpzFamily（逐 look 一件/同资产挂两 look 报问题/
总量预算/缓存键带 look）、spzSwitchPlan（未缓存保旧资产
到 ready 原子换）。PARTIAL 保留：未实渲、参数起始带未
标定、原站手感/数值未亲验、SPZ 解码与真 GPU UNVERIFIED。
只改本地未打包未 push。

## 77. Opus56榜单吸收 PARTIAL
作者自述数字不作定数。补 era-genre 纯核5测。只改本地。

## 78. Opus56榜单技能相关深挖 PARTIAL
boss_leo长文全文复读,只学跟技能有关的:环境能力清单/效果驱动仿真派生/
动效范例锚定/品牌规格审计/体感倾斜输入/风格领地账/MCP管线账/
提示词溯源分级/子智能体分工契约,detail/opus56-skill纯核单测11项全过。
定价跑分面数耗时全作者自述不作定数;未实渲。只改本地未push。

## 79. sand3d 吸收 PARTIAL

Sandflow-ai/sand3d(Apache-2.0)只读深挖:与沙模拟无关,是LLM程序化
建模库架bpy(GPL依赖不引入,Blender adapter仍待裁决)。沙水流体
已有领先不吸收。真缺口原创落地detail/assembly-frames单测9项:
命名坐标系/bbox方向名/at保留、可执行关节限位耦合、构造标签u
存活丢弃明说、lay/snap/fill就座、step预算/介质可观察声明。
token倍数厂商自测不作定数;未实渲。只改本地未push。

## 80. Charge Open Movie Library 吸收 PARTIAL

MODELING HAPPY 介绍文只读:Blender短片Charge素材库两包合并、
CC BY改CC0(免署名可改编商用),工厂小物/建筑件/按材质分拣
废料+预组装/材质/烟爆特效。资产不下载不进包,只学接入账:
detail/asset-library单测10项全过——许可逐件判定(未知block)、
清单审计(source/version/hash/deps闭包/仿真缓存frameRange+fps)、
预组装展开叶子计数三角预算成环抛错、材质配额最大余数精确、
入场单位轴向归一尺度差>3倍报疑错。未实渲、未真下载核逐件
许可单位,PARTIAL。只改本地未push。

## 80b. aquarium_tank 吸收 PARTIAL

ft-lab/aquarium_tank(MIT)只读深挖:腔棘鱼全程序化,水/焦散/后处理已有不重做,物种坐标照片转录不搬。真缺口detail/aquarium-kernels单测9项:鳍条场同源/鳞片叠瓦+剖面S积分/对角鳍步态/shelter派生停留积分/玻璃污垢四通道/烘焙tile账。原作缺陷(假刚性头/alpha阴影分界不一致/绝对时间不可seek)不吸收;未实渲。只改本地未push。

## 81. 五链接吸收 2026-12-23（PARTIAL）

逐个只读：①tiny-wild.mindblown.ai 介绍页（本体 JS 空壳未试玩，
无开源许可）：异种护送+昆虫运动 detail/insect-escort 单测 8 项。
②MengTo/Skills（MIT）301→310 新增 9 件：地牢/反应表面/蒙皮审计
detail/mengto-increment 单测 9 项，第三方资产不在 MIT 内不吸收。
③studioziver day-052 官方玩法说明（无开放许可）：脆弱内嵌物挖掘
detail/fragile-excavation 单测 7 项。④06wj nocturne：原页 JS 空壳
仅标题「夜想曲·Nocturne」，公开搜索无介绍，玩法画面全部未证实，
不吸收不立项，待 live browser 实测再判。⑤tsubunova（MIT，
v5.0.1）：粒子本体 §18 已吸收不重做，补信号路由/武器拖尾/
Cast 拦截/聚集 detail/tsubunova-increment 单测 6 项，编辑器层不吸收。
新单测合计 30 项全过；未实渲，效果 PARTIAL。只改本地未 push。

## 82. 六链接吸收 2026-12-23（PARTIAL）

逐个只读：①webgpu.toys terrarium（一句介绍，本体空壳）：嵌套透射盒
阵列组装账 detail/nested-transmission 单测 4 项。②pgandslot 宝石研磨
職人（玩法说明完整，与 hitotsubu 不同游戏）：目标形模板贴合/四工具
减材/划痕方向 detail/gem-shaping 单测 4 项，手势映射登记未做。
③kitesurf golden hour（操作说明，本体空壳）：风筝-绳-人-板耦合
detail/kite-rider 单测 4 项。④studioziver play d=052：空壳无新材料，
增量未核实，维持 fragile-excavation 现状不立项。⑤antigravity-themes
（站体空壳，贡献指南）：双模式主题包 detail/theme-pack 单测 4 项。
⑥csdjk/GameDev-AI 增量：无确证新条目（精选三件为已登记 studies
曝光升级），补已登记雪轨+封面保真 detail/snow-trail 单测 3 项。
新单测合计 19 项全过；未实渲，效果 PARTIAL。只改本地未 push。

## 83. 丝与影 + Motion Factory 两链接吸收 2026-12-23（PARTIAL）

①csdjk LcLGenshinImpact viewer 文本抓取加载失败，追到仓
csdjk/LcL-SilkAndShade（MIT，00f8234）只读文本：Unity URP
风格化角色+实时织物交互，角色资产不随仓。已有 cloth/organic/
stylize/weather 不重做，补 detail/fabric-contact 单测 7 项：
局部接触投影（只改法向/幂等，折角全局反例明说）、撕裂双门、
破口种子轮廓与触发分离、材料-穿着坐标往返、时步封顶亚步余量、
按住缓存等价、表面润湿（绑 UV/左右错相/亚像素先淡）；
按需加载首屏账登记宿主工程。②@de1lymoon Opus 5.6 Motion
Factory 长文（x_post_fetch 全文）：发布定价跑分耗时全作者自述
不作定数，补 detail/motion-factory 单测 7 项：代码/生成/动捕
分工路由、三视图门、入场先报不动、清理序+脸手密度预算+
剪影停线、评审环渲染不变不许涨分、跳步声明、档位选最便宜
达标。未实渲、未亲验手感、未接 Blender/Tripo，PARTIAL。
只改本地未 push。

## 84. One Square Metre 吸收 2026-12-23（PARTIAL）

本体文本只抓到标题+Wash Day，玩法据 VibeGamer 介绍页核
（2026-12-22 发布，未实机、许可未证实）：三件研究共用悬浮
一平方米草皮，扫风/拽布、慢描融霜按住开花霜回冻、画圈
风涡升种子侧 flick 散。草布天气粒子音频已有不重做，补
detail/tactile-patch 单测 6 项：扫风衰减+涟漪延迟、拽布
钉边应变、融霜停留量+指数回冻+开花双门、种子涡升力比
+flick 双门、面积锁死画质预算、风声增益跟手。未实渲，
PARTIAL。只改本地未 push。
