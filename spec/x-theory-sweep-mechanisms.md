# X 理论扫荡机制(五方向免登录检索吸收)

2026-12-27 用户令去 X 找技能包需要的理论知识自己吸收迭代。免登录只读,
五路并行:PBR 材质、程序化生成、agent 技能/评测、光照渲染、动画 VFX。
通道大面积降级(tavily/exa 429 限流、ddg 挑战、nitter 时通时断、无 Tor),
实质帖靠 nitter/fxembed 读全文。分母诚实:PBR 方向 11 查询仅 3 有结果且
无真新,OpenPBR/clearcoat/anisotropic 等是未检不是检无,限流解除后重跑。
数字均为作者自述不作定数。纯核 detail/x-theory-sweep,台账 §166,经验
R96,PARTIAL,只改本地未 push。

## 1. agent 技能与评测(真新最密)

- 技能只写三样(@aseeralfaisal 2026-12-22
  https://x.com/aseeralfaisal/status/2135270931451072677):模型持续做错
  的事、领域专有知识与工作流、确定性可执行脚本;其余删,别记录模型已
  知道的东西,上下文很贵。对本包是删减判据:每段规格过三问,皆否删或
  下沉,对冲吸收越厚。审计 skillTrimAudit。
- 分数带不确定性(@cwolferesearch 2026-03-10
  https://x.com/cwolferesearch/status/2031190003930280371):均值只是样本
  估计,报 n/SE/95%CI;CI 重叠的提升不算提升。审计 scoreCiAudit:
  给两批分数算均值差与合并 SE,差 <1.96SE 判不可分辨。
- 裁判校准链(@cwolferesearch 2026-06-15
  https://x.com/cwolferesearch/status/2066632256739848640):人工先写
  rubric 测评委间一致率,再以一致率校准并持续监控模型 judge;代码
  grader 管确定性窄检查,judge 管主观开放。审计 judgeCalibrationAudit。
- 代码抽证据再判定(@JudgmentLabs 2026-11-24
  https://x.com/JudgmentLabs/status/2125314313971970245):窄问题先用
  代码抽出相关片段/指标,再让小模型判,不把整轨迹喂 judge;降本且防
  无关内容带偏(600 倍为作者自述不采信)。审计 evidenceExtractAudit。
- 配置锁(@kennedyumege 2026-12-24
  https://x.com/kennedyumege/status/2136080083248976163):钉 CLI 版本、
  显式传 model 与 effort 不依赖 default、沙箱审批书面声明、改动先过
  确定性门。跑批运行清单钉死,否则跨批分数不可比。审计 configLockAudit。
- 技能供应链门(@yilu933064 2026-12-22
  https://x.com/yilu933064/status/2135336850445463939):对外分发需钉
  版本+校验和+权限清单(读写路径/网络/密钥触碰声明)。审计
  supplyChainAudit。内部使用优先级低,分发时必备。
- 登记待核:上下文 append-only(@jaesmeta 2026-11-20
  https://x.com/jaesmeta/status/2123713041749704895)称裁剪旧工具输出
  会使后续 reasoning 被丢弃,系转述厂商文档未核原文,不吸收只登记,
  查证后落。评轨迹/干净上下文评审已有覆盖不重复。

## 2. 光照渲染(两件真新)

- 可见性位掩码 GI/AO(@Mirko_Salm 2024-12-05
  https://x.com/Mirko_Salm/status/1864756699690590484;WebGPU 实现
  @shawn03261 2026-09-22 https://x.com/shawn03261/status/2102334516321018022):
  GTAO 把半球切片遮挡压成标量地平线角,多遮挡物与缝隙被单个地平线
  吞掉;VBAO/VBGI 把切片切 N 扇区用 bitmask 记每扇区可见性,采样深度
  按仰角置位,同一 mask 可积分漫反射 GI,一遍出 AO+GI,是 GTAO 后继。
  Shadertoy 代码 403 未读到,机制按技术族原理原创落地纯核
  visibilityBitmask:扇区置位、可见比例、缝隙保留判据(标量地平线会
  误杀的缝隙在 mask 里存活)。
- ping-pong 2x2 递归倍增模糊(@kechogarcia 2026-08-03
  https://x.com/kechogarcia/status/2084094195036271026):不用大核不用
  separable,2x2 核 ping-pong 迭代核宽指数倍增,5 次 1600 采样/px 降
  到 20 fetches(作者自述);box blur 数学精确,问题在质心偏移;取舍
  判据核大小/halo/occupancy 对 LDS+separable。纯核 pingpongBlurPlan:
  迭代次数、fetch 账、质心偏移声明必填。
- 小项登记:牛顿法屏幕空间折射焦散(JCGT 论文指针
  https://x.com/KostasAAA/status/2045958740344483880,未读全文待深挖);
  密度场 tricubic 插值(@lisyarus 2026-10-24
  https://x.com/lisyarus/status/2114080035447439421)8 倍采样换平滑,
  作体积云 check/bypass 对照登记。SSGI 半分辨率成本自述不作定数。

## 3. 动画 VFX(一条完整配方+预算原则)

- Impact frame 后期配方(@Raph_iuk 2022-02-07
  https://x.com/Raph_iuk/status/1490762063722995718):纯后期漫画冲击
  帧五步——color/normal/depth 边缘检测取超粗轮廓;radial+普通 blur
  糊硬边;模糊边缘乘极坐标对齐 noise 使线条放射,step 切回硬边;线条
  存临时 RT alpha,在场景色与冲击背景色间混合;depth 重建世界坐标做
  扩大球 mask 当爆炸波。film-timing 管何时切停几帧,这条管冲击帧长
  什么样。帧数作者未给,自标定不冒充。审计 impactFrameAudit。
- Juice 预算分级(@oflili_ 2026-02-05
  https://x.com/oflili_/status/2019384109622235329;旁证 @WonderedOff
  2026-04-16 https://x.com/WonderedOff/status/2044856316401709479):
  screenshake 是稀缺资源要配给,小怪靠碎裂+残留,硬怪特效多停留卖
  抗揍,大招 shake+地面残痕。审计 juiceBudgetAudit:每击都 shake 判
  fail,残留与停留按目标硬度分级。
- 线索登记:刚体核+IK 肢体及胶水团块失败判据、假液体 wobble 廉价
  路线、shader-based procedural animation 原 talk;XPBD/粒子线通道
  限流未检,不等于没有。

## 4. 程序化生成(方向与流程,无新渲染理论)

- mask 分层活化(@bharatnag92 2026-12-15
  https://x.com/bharatnag92/status/2132911650256908642):单图分割 mask
  每元素挂独立程序化行为分层合成活场景,2.5D 远景廉价路线与全 3D
  互补;帖内无实现细节,登记方向待实作验证。
- 多 agent 场景分工契约(@cataluna84 2026-12-06
  https://x.com/cataluna84/status/2129477001778000042):引擎/地标/动态/
  玩法/HUD-QA 切分所有权并行零合并冲突,流程层增量,源码在帖内链接
  可深挖。审计 ownershipSplitAudit:所有权不重叠、QA 独立、共享契约
  先冻结。
- 缺口自查:程序化立面窗格掠射角摩尔纹(@Huarin_Ou 2026-12-26
  https://x.com/Huarin_Ou/status/2136832770131591453)只有问题无解法,
  核查建筑生成是否做 fwidth 导数淡出,登记自查项。

## 5. PBR 方向(未检出真新)

11 查询仅 Filament BRDF/SSS/PBR 三查有结果,相关帖只声明用了
Filament BRDF/Fresnel(已有覆盖)或产品发布一句话工具帖。瓶颈在通道
限流不是判定口径;OpenPBR/clearcoat/anisotropic/iridescence/sheen
原查询限流解除后重跑,本轮记未检。

## 边界

X 帖为二手证据:机制按原理原创落地,性能数字作者自述不作定数,视频帖
未拆不汇报细节。未实渲、无独立盲评、真 GPU UNVERIFIED,PARTIAL。
