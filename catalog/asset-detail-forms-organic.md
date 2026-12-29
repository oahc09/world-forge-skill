# 形体与有机结构（asset-index 详情分册）

forms 形体件与有机、结构、生物系统的逐件详情。机制以各行所指 spec/ 为准；PARTIAL 三格、计数与同步口径见 catalog/asset-index-detail.md。

- forms/pine @approx — 松/云杉/针叶林（3 变体）
- forms/palm @approx — 棕榈/椰子树
- forms/tree @approx — 阔叶树/橡树/柳树/伞冠/秋色树/参数化乔木：recipe 四冠形+四级枝序+体素 AO+秋色+结构 LOD（spec/vegetation-and-forms §37）；2026-12-18 盲评后不标 PARTIAL（单场景，跨题待复核）
- forms/person @approx — 人物/行人/商队（4 姿态）
- forms/camel @approx — 骆驼/驼队（stand/kneel）
- forms/tent @approx — 帐篷/营地/野营：A 形脊杆双坡微垂/三角端门洞/风绳地钉/地布/缝线
- forms/boat @approx — 船/渔船/救生艇/小艇：站位放样船体（艏窄平艉+舷弧上翘+V 剖面+舷缘压条），禁椭球加锥头
- forms/distant-ridge @approx — 远景雪峰/山脊/雪山背景/锥体山/等高线纹：多峰非对称+鞍部+支脉，ridged fbm，雪线三因子非锥帽，分带色+大气透视，剪影审计含负对照
- forms/rock @approx — 石/岩/台阶/雕塑座/岩壁/岩石/巨石/露头/悬崖脚：cliff/boulder/outcrop 位移+层理分带+坡积裙；材质 material-router stone
- forms/stone-piece @approx PARTIAL — 石板/卵石/碎屑/盖石/崩落块/匹配断面：节理面交集+过程磨圆+同源 seam+沉降/runout/fines（spec/geology-assets §15）；测:stone-piece/已实渲标定 2026-12-17/盲评新输旧、淘汰候选（回修或淘汰，spec/evidence-ledger §9）；巨石优先 forms/rock
- forms/grass-clump @approx — 草丛/路边草/岩脚草：弯叶带簇非锥阵列，几何可实例化；大面积草地仍 grass-system
- forms/building @approx — 建筑/房屋/街景（gable/hip/flat）；材质 building-material-system
- forms/factory @approx PARTIAL — 工业厂房/锯齿屋顶/桁架/烟囱/管廊：锯齿屋顶+Pratt 桁架+锥台烟囱+正交管道（spec/coverage-gaps §4）；测:coverage-gaps/已实渲标定 2026-12-17/盲评升级摘未盲评（磨损/室内边界保留）；民居 forms/building
- forms/fish @approx PARTIAL — 鱼/鱼群/鳐/海洋生物/群游：剖面放样+叉尾鳍+行波摆动+boids-lite，鱼/鳐两型（spec/coverage-gaps §2）；测:coverage-gaps/已实渲标定 2026-12-17/未独立盲评；水母 detail/jellyfish
- forms/conical-mass @approx — 锥形团块/光滑三角锥/火山干草垛：峰顶偏心+肩部台阶+叶瓣+冲沟同源+裙边+着色同源；三角套三角用 shapeLanguageAudit 去重
- forms/sdf-form @bound — 有机形体团块/部件交界生硬/躯干-腿-颈融合：SDF 基元+smooth-min 融合+QEM LOD（spec/geometry-theory §12）；曲率磨损 detail/geometry-kernels
- forms/kit — 形体共享核（RNG/放样/合并/噪声位移，无独立标签）
- systems/organic-surface @approx — 薄膜曲面 membrane（花瓣/布料/翅膀/鳍/叶面，宽度剖面+cup/arch/中脉/边缘波纹根不动）；褶皱带 ruffle（花边/裙摆/海藻/飘带褶边，波幅随 v 增长，segU>=6*foldCount）；软体周期形变 deform（呼吸/脉动/摆动，周期闭合 CPU/GLSL 同公式）；跨题视觉 UNVERIFIED
- systems/branch-curve @approx — 分支网络 branchNetwork（叶脉/血管/珊瑚/树枝，段表图+Murray 标度+planar+tropism）；柔性 flexibleCurve（毛发束/藤蔓/丝带/触须/海草柔性曲线，平行移动标架管/带合并 1 draw）；跨题视觉 UNVERIFIED
- systems/morphology @approx PARTIAL — 规则重复/等角等距/对称过强/层级连接关系/删细节：三级层级+五关系+CV 采样+删结构（spec/structure-generation）；测:morphology/花跨题对照（包外 validation/morphology-20261218/cross，真 GPU UNVERIFIED）/未独立盲评；薄膜离散化仍 organic-surface，分支仍 branch-curve
- systems/cloth-system @approx PARTIAL — 旗帜/窗帘/垂坠布料/帆/布料物理：verlet/XPBD 钉扎/风/重力确定性步进+几何接口（spec/coverage-gaps §1）；测:coverage-gaps/已实渲标定 2026-12-17/盲评升级（无自碰撞边界保留）；静态薄膜仍 organic-surface membrane
- systems/der-rod @approx PARTIAL — 弹性杆/绳索扭转/发丝弹簧/螺旋静止形/缠绕：离散弹性杆 DER（三能量+自然曲率扭转/AD 梯度+XPBD 松弛，spec/codevember-mechanisms #4）；测:der-rod/实渲（包外 validation/deep-impl-20261218/codevember）/未独立盲评，无自接触摩擦；静态曲线 branch-curve
- systems/membrane-topology @approx PARTIAL — 膜融合/细胞融合/拓扑手术/颈部扩张：切帽缝合/边翻转 Delaunay/Helfrich 能/体积松弛/meshStats 验收（同上 #9）；测:membrane-topology/实渲（同上）/未独立盲评；静态薄膜 organic-surface
- systems/portal-gates @approx PARTIAL — 传送门/昼夜门/奇偶时段门/状态变换门：奇偶门 parityAt+状态变换门刚性标架+CPU 光追三模式（同上 #15/#29）；测:portal-gates/实渲（同上）/未独立盲评，平面孔径、门框阴影未耦合
- systems/flower-organ @approx PARTIAL — 花器官：瓣面门控/共享喉部/free 释放/层归一化+落座+接触压平+黄金角（spec/camellia-mechanisms）；测:camellia-kernels/held-out 木槿实渲（包外 validation/camellia-20261219）/未独立评审，真 GPU UNVERIFIED
- detail/jellyfish @approx — 水母伞体pinwheel/伞内空/触须直棍：参数曲面伞+器官 shader+Fresnel+ribbon 触须，单题范例不强化；通用机制已提炼 organic/branch/thickness
- detail/feather-layer @approx — 鸟翼团块/羽面平：羽片瓦叠布局
- detail/timber-kit @bound — 建筑扁平/木构缺席：柱梁斜撑椽挂板
- detail/proportion @bound — 玩偶感/团块形体/比例错：头身比+部件比+轮廓收分
- detail/scale-audit @bound PARTIAL — 场景读作模型/绝对尺度缺失：尺度锚+熟悉尺寸表+层级阶梯+地平线比+透视压缩比+夸张成族+Froude运动尺度（spec/visual-design §8）；测:scale-water-color/未独立评审，起始带 tuned;2026-12-22深挖:地平线比改精确正切式(旧小角近似误差31%)+锚假OK全堵+阶梯GAP+scalePlan总闸
- detail/person-pose @bound — 人物站桩锥袍/视线丢：关节限位+对立式+重心+视线
- detail/animal-gait @bound — 动物滑步/蹦跳：相位表+滑步判+躯干起伏；四足相位表在此，步态执行 leg-locomotion
- detail/leg-locomotion @approx PARTIAL — 步态执行：位移驱动相位/足端轨迹/相位表/二连杆 IK/滑步比（spec/astra-gallery-mechanisms §2）；测:leg-locomotion/步态姿态子集已实渲一题、行走时序未验/未独立评审
- detail/thin-sheet @approx PARTIAL — 薄片散射/shadow-through/介质状态机/薄壳出口/owner 栅格+接缝 BFS；测:camellia-kernels/held-out 实渲（包外 validation/camellia-20261219）/未独立评审，真 GPU UNVERIFIED
- systems/mechanical-system @bound — 齿轮/轴承/连杆/陀飞轮/钟表/精密机械/拉丝金属：真渐开线啮合相位锁定+轴承保持架运动学+四连杆/传力角+公差配合+精饰（日内瓦条纹/鱼鳞纹/蓝钢/宝石）
