# 效果证据台账明细 §85–§110

2026-12-24 至 12-25 的逐轮完整记录：作画风与品味/霓虹河、雕刻与像素相位、Animating Worlds 与 VRRT、PrismForge/AnyHair/OP Nova、Astra 6.3 与 Opus 5.6 图谱逐个分析、atlas5/atlas10 打磨、slashfx 与 LoL/Eteru VFX、技能包 review 补测、案例跑批固化、Loop30/Loop10 循环打磨、nanolize 等。

本文件收 `spec/evidence-ledger.md` §85–§110 的完整逐轮记录，章节号与主台账一致，引用写「evidence-ledger §85」等原号；主台账同节是一行结论索引，旧结论被后续轮次推翻或收窄处以主台账索引的标注为准，本文件原文保留当时口径（含当时的「未打包/未 push」与测试计数，当前态以 README 与 git 为准）。数字口径警告见主台账 §5，引用本文件任何定数前先读。证据图与逐题原始分在包外研究目录，不随包分发；真实 GPU 帧时间全程 UNVERIFIED（SwiftShader 软件渲染）。

---

## 85. koukaniFX 吸收 2026-12-24（PARTIAL）

852wa/koukaniFX（Apache-2.0，17743d6）只读文本未运行未复制：
20 型作画风特效+6 転換题材不逐种搬，粒子/冲击帧/stylize/
film-timing 已有不重做。补 detail/cel-fx 单测 9 项：コマ打ち
ツメ 1→2→3/絵去重 hold 账/洋葱皮相邻絵/时间 warp 六式/
冲击帧反解 warp 锚定/运动出方×軌道×結末代数（候选分母只
报出方×軌道、vary 禁连发回転逆再生）/転換覆盖场有界位移
全覆保证+gap 拓宽必含全覆絵/セル重ね loop 出入缩放+角色
配色煙后置/配色槽别名/2 色墨级/配方 sanitize。未实渲未
试玩，PARTIAL。只改本地未 push。

## 86. world-taste + Neon River 两仓吸收 2026-12-24（PARTIAL）

①StarKnightt/world-taste（MIT，1b2dd55）只读文本：品味技能
与本包流程同构（declare/参考/检查/批评），作者世界数与画廊
质量自述不作定数，参考图不入包。补 detail/world-taste 单测
9 项：三旋钮预算映射、单方向昼夜分相、逐机位参考配额+
数字观察+不进产物、固定五机位检查 must-fix/look-at 分账
（软件渲染帧率不判）、slop 六类审计、每系统两轮换方法、
滑步/骑手/idle/坡贴运动账、交付证明四件。②iamtechartist/
threejs-neon-river（MIT，4470239）只读文本，Tripo/Blender
资产不吸收。补 detail/neon-river 单测 9 项：直布局环弯折
wrap+接缝整数周期、解析雾视线积分+发光穿雾、涌光前锋、
滑动波片整格+小数余量与发光片双账、镜面竖条不对称、
鼻路径弧长跟随+跃弧弹道、翼波相位滞后、可见性摆放避
UI/光池、淡出中点换机位、自适应分辨率地板、垂滴环铃
单事件。未实渲未试玩，PARTIAL。只改本地未 push。

## 87. SculptForge 吸收 2026-12-24（PARTIAL）

islandmed/SculptForge（GPL-3.0-or-later，d119f71）只读文本
未运行未复制，GPL 代码/资产不吸收，性能数字作者自测不作
定数。SDF/QEM/体素/splat 已有不重做，补 detail/sculpt-forge
单测 11 项：笔刷即配方（宽松钳制报告/严格拒绝）+dab 弧长
间距+衰减平台、mask/hidden 统一影响钩子+cavity 符号+对称
去重、属性惰性缺席=默认+拓扑逐属性命运账（voxel 声称
UV/组 exact 判不可能）+quad partner 互指共享边同组审计、
雕刻层 blendshape 合成与拍平保外观+LOD 链 blendshape 存
活、重拓扑选型（voxel 水密/quad 流向/decimate 保属性）+
分辨率由最小特征反推、预测笔画判 preview lag/pop 不只
surface lag+松手不堵、生成器入场裁图方图上限/焊缝/morph
转层/密钥不进命令行。未实渲未试玩，PARTIAL。只改本地
未 push。

## 88. pixel-art-surface-effects-lab 吸收 2026-12-24（PARTIAL）

kumi0708/pixel-art-surface-effects-lab（MIT，826c1a1，fork 自
rhinoc/xprite-phase MIT）只读文本未运行未复制，性能数字作者
自测不作定数。像素 mip/2D 光照/天气已有不重做，补
detail/pixel-phase 单测 12 项：内在几何反推（4 连通聚类+
精确 EDT O(W·H)+高度只由距离决定与明暗无关+法线/曲率/
腔/檐/描边是边界）、亲和到达场 G 带符号权重（雪腔负苔腔
正翻号前锋反向）+stage 四带/rank 1–254 双量化+进度只揭
开单调、跨层风遮蔽逆风射线+斜俯视足迹投影 y=Y−Z、描边
抬升/悬垂丝种子哈希/防直切有界扰动、调色板逐源色替换
守恒审计抓混色泄漏、PhaseMap 四通道打包往返、反事实审计
（明暗不变/风向翻转/无风角度无关）。未实渲，PARTIAL。只改
本地未 push。

## 89. OpenAI Animating Worlds 吸收 2026-12-24（PARTIAL）

openai.com/index/animating-worlds 官方文章只读，影片未加载
画面未亲验，模拟规模数字（900万网格/0.14mm/1200万光路）
官方自述不作定数。世界模型/时钟已有不重做，补
detail/animating-worlds 单测 10 项：元素独立编辑 keep 哈希
保全、导演力物理定姿 catch 涌现、双时网格 morph 法线重
归一、光学相机 boom/head/zoom+breathing+aperture比+focus
倒数、对数尺度桥拉镜、介质双面折射+TIR、纤维刚度/阻力
挠度、脱离状态翻滚、光照/天气/相机/外观逐轴局部性、
film→game 世界复用完整性。未实渲，PARTIAL。只改本地未 push。

## 90. VRRT-Mesh-Gaussian-Renderer 吸收 2026-12-24（PARTIAL）

uns1k1s/VRRT-Mesh-Gaussian-Renderer（MIT，只读 README 与
pass 结构未运行未复制，仓内 NVIDIA 源码不吸收）DX12
可变速率光追+可重光照高斯。FPS/加速比作者自述且着色
与对照不同，不作定数。3DGS 本体/BVH/量测已有不重做，
补 detail/vrrt 单测 10 项：恒定预算 0–16 spp 整数分配
总和精确+封顶再分配、tile 时间梯度预检+去遮挡显式、
历史累积计数封顶与重置、方向分桶调度、高斯+三角代理
配对审计（同变换/覆盖/材质齐）、排序复用条件、辐射
缓存资格、0spp 无历史判洞、性能对照非纯采样增益标记。
未实渲无真机，PARTIAL。只改本地未 push。

## 91. PrismForge 介绍文吸收 2026-12-24（PARTIAL）

CGbox 2026-12-24 介绍文只读，Blender 插件 PrismForge
（玻璃/饮品材质+几何节点焦散，EEVEE/Cycles）；107 材质/
21 饮品/24 形状/4 影棚为厂商自述，未购买未试用，无代码
资产吸收。玻璃透射/焦散本体已有不重做，补
detail/prism-forge 单测 10 项：旋转剖面体积↔液面高二分
反解+超容报账、倾斜液面溢出角、Beer-Lambert sigma+参考
厚度预设可比性审计、焦散集束 gain 预算+假真模式声明、
曲面标签包角/畸变预扭曲判据、依赖烘焙可移植审计。
未实渲，PARTIAL。只改本地未 push。

## 92. AnyHair 吸收 2026-12-24（PARTIAL）

baitouwuya/any-hair（Apache-2.0，只读 README 与 v1.4.0 release
notes 未运行未复制，站本体 WebGPU 空壳）多边形发块转真发丝
groom。27 样本/580–605 引导线/64k 绑定/5µm 导出为作者自述，
不作定数。毛发 BSDF/曲线本体已有不重做，补 detail/any-hair
单测 12 项：引导子发最大余数精确分配、头皮生根有符号距离
预清除、发束剖面根紧中展梢尖、束发喉口 smoothstep 收拢、
Hair Cards 三角/图集密度/头顶覆盖预算、XPBD 烘焙属性审计
（钉根前缀/弧长释放/曲率保持）、导出偏差最大值审计、发旋
流向与埋头根审计。未实渲，PARTIAL。只改本地未 push。

## 93. OP Nova 吸收 2026-12-24（PARTIAL）

ZSeven-W/op-nova（MIT，只读 README/docs/示例 JSON 未运行未
复制）AI 原生游戏引擎。通关回合/剩余生命为作者自述示例，
不作定数。生产治理/分工路由/交付账已有不重做，补
detail/op-nova 单测 13 项：确定性战斗步进（击杀取消反击/
半血 rage/能量封顶）+状态图 BFS 可解性与最短通关序列、
草稿/应用双态门+基线哈希乐观并发+未应用打包素材浏览器、
按类调度优先序≤8+自动补位+失败三级（试下一个/停/跳过）、
队列预览不生成+并行波次+战斗后合+永不自动应用、导出引用
闭包去重+预算预留、导入 caps+损失声明、性能对比固定轨迹
三段分账。未实渲未真机打包，PARTIAL。只改本地未 push。

## 94. Astra 6.3 图谱 439 例逐个分析吸收 2026-12-24（PARTIAL）

carpentry-liu/awesome-astra-3d ?group=astra63 实抓，仓库
data/cases.json 只读文本未运行未复制，作品归原作者。分母：
全站 1312 条，modelLabel 含 6.3 共 439 例；prompt not-found
345（78.6%）、repo 104、demo 89、video 361、repo+prompt
双齐 41。归因多作者自述未独立复现，数字不作定数。逐例归簇
绝大多数已有覆盖不重做，补 detail/astra63-atlas 单测 11 项：
时间状态层 scrub（存在开关+连续插值+可逆）、重建溯源账
（measured/inferred/invented 未标注 FAIL）、可验证仿真审计
（单位/失效判据/省略假设/复算容差，缺项标示意）+逆问题区间
遮挡放大、千人群集队形灰模门、联动选择 id 一致、三投影歧义
构造、充气迟滞+塑性压溃预设、参数扫描边际不可分辨判定。
BIM/打印/联机/折面屏/表面绘画弱证据只登记。未实渲，PARTIAL。
只改本地未 push。

## 95. Opus 5.6 图谱 72 例逐个分析吸收 2026-12-24（PARTIAL）

carpentry-liu/awesome-astra-3d ?group=opus56 只读元数据未运行
未复制，作品归原作者。分母 72（主分组 opus56 56 + 跨模型
对照捞入 16：astra 15、sonnet56 1），四批各 18 逐个判定
已覆盖 27 / 部分 35 / 真新 10；72 例证据全为作者自述、
prompt 未找到 53，数字不作定数。真新 9 件落 detail/
opus56-atlas 单测 20 项：晨雾路亚抛投/线长松弛/咬口前兆
公平账、镜头甩出主体出画区间与修复搜索（修不好
INCONCLUSIVE）、盲盒力矩签名反推报不可辨识、质子到宇宙
对数尺度梯与占幅跳变审计、观察者感官变换（来源分级
强制）、物理时间参数化年代解析与观测残差、多米诺事件
音乐断链报数、莫比乌斯行走法向翻转与昼夜弧长、三维标注
锚定避让布局。esp32 制造配合与技能包视觉规格定位冲突，
登记不做只留范围门（spec/opus56-atlas-mechanisms §6）。
部分 35 例择优 7 例合并 6 组子机制：人群取暖+千人分级、
狼群群集+追逐唯一分配、驾驶舱框景遮挡并集、舱段图内外
一致、雪崩前锋解析相遇、声音导航声像；其余 28 例登记
未落地。未实渲未独立评审，PARTIAL。只改本地未 push。

## 96. atlas5 五例三轮打磨针对性优化 2026-12-24（PARTIAL）

图谱五例（winter/fishing/coldsmoke/ton618/eigengrau）先
分析差异：构图机位已对齐，差距同族为表面细节密度与
光色剂量。每例3轮单变量，trigger预检5/5 PASS真组装，
盲评去标签左右翻转自评5/5选打磨后（同模型自盲弱证据，
无独立评审）。针对性落地 detail/atlas5-polish 纯核12审计
单测12项：贴坡符号门、亮面积剂量、post三硬规则、表面
约定、贴花排序、飞溅三群、噪声值域、streak轴、徽章化、
色相跨度、体积三层、扇缘渐隐（spec/atlas5-polish-
mechanisms，detail-polish R41）。winter mean100.8→136.3
（原作130.6）、ton618 mean43→67（原作72）frame WARN→PASS。
剩余资产层差距登记不冒充。只改本地未 push。

## 97. Tinyplanet 程序化小行星吸收 2026-12-24（PARTIAL）

lasseastrup/Tinyplanet README/结构只读未运行未复制，仓库根
无许可证文件只学思想原创实现，数字作者自述不作定数。地形/
植被/水体/天空已有不重做，补 detail/tiny-planet 单测 12 项：
形状/气候参数分账（气候即时不重生成）+Worker 合并判定、
icosphere 精确计数、气候场三来源（纬度/lapse/Hadley/距岸）、
Whittaker 覆盖序、世界大小相对尺度单调、道具方向锚定跨
加密稳定+预算最大余数精确分配+村庄朝向审计、晨昏线单源
耦合（城市灯/极光/暖过滤）、导出保真声明（shader 特效不
导出须声明）、球面大圆飞行+道具净空、名字种子+URL 状态
往返。Worker/PWA/真大气/glTF 写出/飞行游戏本体登记宿主
工程。未实渲，PARTIAL。只改本地未 push。

## 98. 三链接吸收 Flexora/Battleworld/湖畔烟花 2026-12-24（PARTIAL）

recode2025/Flexora README 只读未运行未复制（插件
GPL-3.0-or-later、NeDO Apache-2.0，只学思想），帧号/脱针数
作者自述不作定数；布料撕裂已有不重做，补 detail/flexora
单测 9 项：逐列承重再分配守恒、释放剂量单调+位移阈值、
静止保持蠕变脱落、撤握开口保留与梯不动分判、股线级联
逐帧断裂、双层载荷传递、按相机可见性选 sheet/loops/
fishnet、弱区绘制审计、烘焙携带保全。battleworld.io 首页
与 agent guide 只读，未注册未调用 API；草稿门/生产治理已有
不重做，补 detail/battleworld 单测 10 项：认领租约、先复现
再补丁、精确锚定唯一匹配+限额、runtime/source 双轨与
刷新重放 hold、agent 能力边界人审、范围护栏+限流、陪玩
同意链。firework.domintai.com 本体 JS 空壳只有标题与
wave field 加载文案、搜索无介绍，玩法未亲验许可未证实，
按题材通则原创不称复刻，补 detail/lakeside-fireworks 单测
7 项：像素量化火花、调色板守恒、弹体生命周期、湖面波场
倒影错位衰减、爆光耦合、五层分层、终幕预算。NeDO 求解/
真 API/真渲染登记宿主工程。未实渲，PARTIAL。只改本地未 push。

## 99. FoodsJS 吸收 2026-12-24（PARTIAL）

maxliebscher/FoodsJS（MIT）README 与 docs/api.md 只读文本，
未运行未复制；菜数/桌数/帧时作者自述且口径不一，不作定数。
食物形体材质已有不重做，补 detail/foods 单测 9 项：plan/build
分离与 left 份额、年代错置门（食材到达分地区）、cook 绝对量
（厚度²滞后/湿法封 100°C 不褐变/干热褐变至炭/面团涨后定/
最未熟部件）、age 绝对量（易腐率逐食物/热湿加速/覆盖减霉/
scrub 回退）、状态向量范围、pantry 共享池一菜一 draw（含玻璃
两）状态写纹理不重建几何但阴影 needsUpdate、挂货环高与桌
元组、空闲停绘蒸汽一 draw。外观模型非食品安全声明保留。
菜目录形体本体/TSL 材质/透光/展示层登记宿主工程。未实渲，
PARTIAL。只改本地未 push。

## 100. slashfx 斩击 trait 派生吸收 2026-12-24（PARTIAL）

KanghyuckMoon/slashfx（MIT，2026-12-24 建仓）源码全读未运行
未复制；覆盖矩阵 72 项：已有 25/真缺口 43/不适用 3/拒绝 1
（预设内容表）。落地 systems/slash-fx+规格 §1.13：七性状
派生层剂量（主导压制、涌现燃烧/放电/烟）、刀姿关键帧扫掠面、
定向破碎波、解析飞行、双背景 alpha 提取+flipbook 契约、
帧故障检查；单测 260、实渲七元素+三路径同舞台对照亲眼
（sweep 水平面边缘视角细线已修为正面弧面），demo headless
errors=[]。液膜撕裂/重液下灌/浪卷/切痕/自动选机位等真缺口
登记 PARTIAL；未独立盲评机制演示级，真 GPU UNVERIFIED。
只改本地未 push 未打包。

## 101. CA.unity #12 吸收 2026-12-24（PARTIAL）

gamemakers.jp 报道三讲只读文本，视频未亲验，ms 数讲者自述
不作定数。粒子本体/焦散/移动 TBDR 已有不重做，补
detail/ca-unity 单测 9 项：粒子 CPU/GPU 选型路由（回读强制
CPU、GPU 多实例无 instancing 判 fail）+盈亏平衡、法线只
烘焙内存账（固定光照/无动态重打/无视角高光才成立，净节省
扣 lightmap 增量）、动画焦散强光恰两阶弱光保渐变单调审计
+阈值迟滞防闪。未实渲，PARTIAL。只改本地未 push。

## 102. 技能包 review 补测 2026-12-24（PARTIAL）

全量 review：spec 128、tools 10、adapters 220、tests 154→158。
原无直引 40 件分四批补直引单测 coverage-batch-a/b/c/d
（180+37+134+333 断言/用例），机械重导直引覆盖 220/220、
无直引 0。探针发现 pattern-texture fbm 归一标定 bug
（koi 黑占 71% 与白底设计相反、sakura 芯色 81%）登记未改
实现，待视觉标定；pine 轮廓壳底环探地约 0.1H、vegetation-
audit 未知 kind 抛 TypeError 现状锁定。README 台账 §99→§101、
单测计数同步，catalog/test-coverage 重导。drift --strict PASS，
全量 158 测试文件逐个跑 fail=0。stub 非实渲，效果 PARTIAL，
真 GPU/独立评审 UNVERIFIED。只改本地未 push。

## 103. LoL VFX 风格指南吸收 2026-12-24（PARTIAL）

ricocc/lol-vfx-style-guide 非官方阅读站只读文本，原稿 Riot
VFX 团队，原文/图/演示/色板数值不复制，七段演示未亲验。
粒子/冲击/瞄准/色彩/剪影已有不重做，补 detail/lol-vfx
单测 12 项：主次元素六通道分离、判定对齐（视觉/判定比+
AoE 贴地提示）、重要性六档显著性单调、明度饱和预算带
极端门、互补色双高争抢门、预备/消散必备+消散单调衰减+
残留预算+峰值标记玩法时刻+匀速警告、形状细节噪声+方向
拖影对齐。未实渲，PARTIAL。只改本地未 push。

## 104. Eteru ThreeJS VFX 吸收 2026-12-24（PARTIAL）

用户链接 fx=419&seed=419 本体 JS 空壳画面未亲验、419 号
预设名未核实；官方仓 SunneV/Eteru-ThreeJS-VFX（Apache-2.0）
README/文档只读文本未运行未复制，预设数作者自述版本间
口径漂移不作定数。粒子/斩击/冲击/可读性已有不重做，补
detail/eteru-vfx 单测 8 项：稳定 ID 锁（唯一/墓碑不复用/
追加单调）、种子回放（缺省=ID 还原原作、URL 往返、
repeat=0 单次停）、三级文档防偷带、积木引用闭包无环、
表面反应矩阵缺格显式、反应雾飞行波+延迟地面波、导出
保真四项（接缝/锚点/辉光/缩放）+档位声明、目录分母
三口径+LOD 迟滞。未实渲，PARTIAL。只改本地未 push。

## 105. ProceduralMeshDemos 吸收 2026-12-24（PARTIAL）

SiggiG/ProceduralMeshDemos（MIT）README 只读文本未运行未复制，
星数/版本说明不作定数。几何理论/branch-curve/tree/icosphere
计数已有不重做，补 detail/procedural-mesh 单测 13 项：属性
同长索引审计+绕序带符号体积、切线跟 UV 账、接缝复制 vs
焊接、平/光滑法线选型、分形精确预算（门格 20^n/谢尔宾
斯基 4^n）+计数参数双钳制+base-3 实体判、空间殖民吸引步
+管道模型半径、管线弯头防翻、参数再生契约+剪贴板体积
预估、动画更新路径拷贝账。未实渲，PARTIAL。只改本地未 push。

## 106. 图谱十例技能打磨 2026-12-24（PARTIAL）

严格双齐没测过10例trigger全PASS真组装，bare/skill/打磨/原作
最后一列，盲评翻转自评10/10选打磨后弱证据；v8/cad非严格
降额外不进分母。经验detail-polish R42。无独立评审真GPU
UNVERIFIED，PARTIAL。只改本地未push。

## 107. 案例跑批流程固化 2026-12-24（PARTIAL）

把挑例测试/打磨批次流程固化为独立技能
worldforge-case-runner（同级 custom-skills，不随本包分发）：
选例分母先行、脚本 init 生成骨架与字节实测 trigger-plan、
check 三阶段（screen/trigger/final）机械查双齐/原作末列/
盲评去标签翻转/单变量轮次/经验写回、grid 拼图页、
report 报告骨架。单测 6 项含 worldforge 真 trigger 门认
生成 plan 的端到端；未用真实批次复跑全程，提速幅度未量测，
PARTIAL。只改本地未 push。

## 108. Loop30 循环打磨 30 轮 2026-12-24（PARTIAL）

atlas10 十例 skill 终帧，30 轮单机制剂量阶梯、train 选剂量
held-out 只报、涨才 keep。统计接近分全集 33.78→49.89、
train 39.19→52.57 单调、held-out 28.37→47.21（6 轮小跌）；
前 10 轮占增益 72%。指标是统计接近非视觉质量，racing 例
统计博弈实证，逐例地板护栏入纯核。detail/loop30-polish
单测 9 项，明细 validation/loop30-20261224/（包外）。
无独立评审真 GPU UNVERIFIED，PARTIAL。只改本地未 push。

## 109. nanolize 吸收 2026-12-25（PARTIAL）

NVlabs/nanolize（Apache-2.0）README/文档/product-mode 只读
文本未运行未复制，rally 拖杆页只读文本画面未亲验；token
降幅/检查数/影片成本官方自述不作定数。生产治理/分工/
对比门已有不重做，补 detail/nanolize 单测 12 项：四角色
防火墙（author 不见测试、host 不做 author、verifier 非
模型）、敲除验证冻结检查、未跑记缺口超时记失败、通过
绑定确切文件+部分跑/哨兵拒绝、修复有界+功能先于压缩、
product=video visual/exact/tolerance 三档（抖动界/重渲
一次/结构永不容忍）、trace need-set、隐藏值空间、双版本
同步拖杆半帧界、瘦身复用序永不砍。未实渲，PARTIAL。
只改本地未 push。

## 110. Loop10 密度/形体迭代 2026-12-25（PARTIAL）

接 loop30 再跑 10 轮密度/形体机制（atlas10 r30 帧）：统计接近分
49.15（存盘重测，与内存 49.89 分账）→49.59，train 51.42→51.58、
held-out 46.87→47.60，keep 6/10。边缘密度已饱和，剩余差距是
语义资产形体摆放，图像空间密度补不了。detail/loop10-density
单测 6 项，明细 validation/loop10-density-20261225/（包外）。
无独立评审真 GPU UNVERIFIED，PARTIAL。只改本地未 push。

## 111. atlas10 加资产 2026-12-25（PARTIAL）

Loop10 判定统计密度饱和后回生成层：10 例逐例真加几何件
改形体（机甲 draws 170→399、巷猫 352→913、峡谷件
1015→3042、多米诺 140→737、驾驶舱网格 70→146+资产
394、长镜头 282→466+526、狼 170→907、解剖 118→370、
盲盒 90→220、赛车 draws 432→604），trigger 预检 10/10
PASS，800x450 亲眼验无破图，原作最后一列。语义件（招牌/
猫爪/兔/器官分件/控制台开关/纸艺山墙/岩壁占幅）比散布
密度件更读作接近原作；散布件不占构图份额、整图增益弱。
经验写回 detail-polish R45。照片级材质/鱼眼/毛发/车漆
反射/解剖独立核/真 GPU 未达，无独立评审，PARTIAL。
