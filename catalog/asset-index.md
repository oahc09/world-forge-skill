# 资产路由（题材词→资产）

按题材词/症状搜本文件，命中行即路由（主推/降格/边界同行）。路径相对
adapters/threejs/（systems/ 系统、forms/ 形体、detail/ 纯核、helpers/
函数、materials/ 材质；presets/ 仅 water/water-curtain 在役），系统件
必带 systems/ 前缀。逐件机制/规格/单测/证据见
catalog/asset-index-detail.md，按资产名搜。validation/ 未随包，包内
0 图；tech-detail 预览图在包外 evidence-archive/worldforge-package/。

> 返回形状警告（2026-12-17）：返回不一致且静默失败——makeParticles
> 返回 {points} 非 {mesh}，makeGlassVessel/makeGearPair/backdrop 需
> 解包 {mesh}/{group}；S.add(undefined) 不报错。用前查 .md 签名，
> add 后断言子节点数增加。

## 口径

- 精确度：@exact 契约精确；@bound 参数有界已验证；@approx 近似需调。
- 降格（2026-12-17）：不删出包、不进主路由，只在标注专用档用；
  主推同行，登记见 archive/README.md。
- 单测：相对路径 import 直引才算覆盖，传递导入/同名文件/文本出现
  名字不算；标「无直引单测」者即无直引，未标者有直引，只证有入口，
  不证强度/实渲/评审。登记与重导见 catalog/test-coverage.md。断言数
  不存索引，运行得数；件数由 tools/drift-check.mjs check 10 对账。
- PARTIAL：测/实渲等级/评审三格逐件见详情；示意与模拟不写成实渲，
  真机/听感/GPU 另标 UNVERIFIED/BLOCKED。升格不等于摘 PARTIAL。
  spec/ 指针指 spec/*.md。

## 主体先行（非资产）

- 主体结构研究/不知用什么表示/专项沉淀：spec/object-analysis 1.6
  八步（识别→真实结构→身份特征→大/中/小尺度→逐结构选表示→独立
  原型→参考对照→组装）+规格模板 §2；选型查本索引。
- 主体团块/靠发光粒子 Bloom 掩盖/简单几何代替组织：同上 §3 对照表
  +§4 四关（轮廓/结构/材质/信息保留；前三关 FAIL 回 1.6、禁特效
  补偿，保留关 FAIL 定位材质合成层），配 systems/diagnostic-views。

## 资产清单

### 材质与表面

- materials/material-router @approx：材质不匹配/平色块面/不知用什么材质/金属青铜铬铜/配角太饱和抢hero；染色发暗用targetColor；湿度/磨损 materialResponse、粗糙度审计 roughnessAudit
- materials/nature @approx：自然10类（天空/草/冰/雪/水/叶/沙/泥/石/木）程序化三图+AO
- materials/built @approx：建筑12类（墙/砖/瓦/混凝土/沥青/大理石/金属/锈/玻璃/塑料/橡胶/陶瓷）
- materials/organic @approx：有机10类（织物/皮肤/毛发/兽毛/皮革/纸/羽毛/骨/贝壳/蜡玉）
- materials/extended @approx：扩展12类（宝石/碳纤维/车漆/眼睛/牙齿/指甲/果皮/油膜/肥皂泡/丝绸/天鹅绒/牛仔）+SSS/风化/透射
- detail/filament-brdf @bound：BRDF能量账/白炉超能/扩展瓣分账（sheen/clearcoat/aniso/薄膜）
- detail/openpbr @bound PARTIAL：材质跨引擎对不上/粉体掠射平/金属边缘过亮/有色清漆不染色/清漆下变暗/薄壁纸叶透光
- systems/pbr-texture @bound：法线/粗糙度/AO贴图/材质发平
- systems/filament-system @bound：材质发暗/漏光/曝光随手/金属色假
- systems/transparent-system @approx：玻璃/穹顶/瓶/杯/棱镜/宝石/冰/透镜/透明
- systems/material-identity @approx：冰墙/雪/月材质身份+嵌套器皿真透射；盲评不叠终版
- systems/thickness-volume @approx：玉/树脂/冰/蜡/蜂蜜厚度透射；云雾体积；玻璃器皿transparent-system
- systems/building-material-system @approx：建筑材质（挂板/灰泥/砖/瓦/木构/石基/窗棂/墙根积尘）；形体forms/building
- systems/tech-detail-system @approx：PCB/主板/走线/芯片/机箱/面板刻字/线缆/散热鳍片/科技细节
- systems/tissue-system @approx：皮肤塑料/耳不透光/无血色/毛发钢丝刷/羽毛不变色/鳞片瓷砖
- detail/pattern-texture @bound：锦鲤斑纹/鱼鳞/樱瓣/羽纹；fbm归一缺陷黑占67–91%未修
- detail/uv-pole @bound：球面贴图极点挤压/接缝
- detail/material-effects @bound PARTIAL：敌人消失无边/轮廓不亮/快速外观预览/水流条纹跳变/岩石 UV 拉伸/油膜无彩
- detail/gem-polish @exact PARTIAL：原石研磨/过磨预警/星光猫眼变彩/图鉴锁定账
- detail/watercraft @approx PARTIAL：水上摩托喷射转向/滑行抬升/腾空弹道/特技账/检查点计圈
- detail/gaussian-splat @exact PARTIAL：3DGS提取与渲染核（格式嗅探/PLY审计/EWA投影/排序合成/.spz账）
- detail/era-genre @exact PARTIAL：checkpoint进化/年代×类型/嵌套材质/活城市/过度自检
- detail/opus56-skill @bound PARTIAL：环境能力清单/效果驱动仿真/动效锚定/品牌审计/体感倾斜/风格领地/MCP账/溯源/子智能体契约
- detail/asset-library @exact PARTIAL：静态网格 selectProp 检索/摘要与拓扑检查/单位转换/预算回退/外部资产库接入/许可逐件判定/清单审计/预组装预算；不下载资产
- detail/aquarium-kernels @bound PARTIAL：鳍条场/鳞片叠瓦/对角鳍步态/shelter/玻璃污垢/烘焙tile账
- detail/assembly-frames @exact PARTIAL：统一场景 IR v1 compileSceneIR/命名坐标系Frame/bbox方向名/关节限位耦合/lay·snap·fill就座/step预算；装配树 buildAssembly、子树更新 updateAssembly、锚点和层级预算 auditAssembly
- detail/insect-escort @exact PARTIAL：异种护送/昆虫三足步态/鞘翅/扑翼滑翔/到家账本
- detail/mengto-increment @exact PARTIAL：地牢连通环数+净空腐蚀审计+种子流/反应表面传导同tick结算/蒙皮审计握把
- detail/fragile-excavation @exact PARTIAL：脆弱内嵌物挖掘/冰厚损伤分级/安全力度/鉴定价
- detail/tsubunova-increment @exact PARTIAL：技能信号/拖尾/Cast拦截/聚集+定向冲击/回放账本/技能池ticket/flipbook裁边契约/网格三角碰撞纯核/五档派生retention
- detail/nested-transmission @bound PARTIAL：嵌套透射盒阵列/壳模糊/三遍序overdraw
- detail/kite-rider @approx PARTIAL：风筝耦合/表观风/风窗升力/绳垂度/蓄力跳
- detail/gem-shaping @bound PARTIAL：目标形塑形/模板贴合/引导线/四工具/划痕方向
- detail/theme-pack @exact PARTIAL：双模式主题包/对比矩阵/壁纸分区/SVG安全/桌宠表
- detail/snow-trail @bound PARTIAL：雪轨压痕体积守恒+封面保真门
- detail/fabric-contact @bound PARTIAL：穿着织物接触投影/撕裂双门/破口轮廓/表面润湿
- detail/motion-factory @bound PARTIAL：双球扫掠/柔性关节链/浮箱反冲/四足锁足/周期风载（风场运动诊断页）及代码与生成模型分工路由/三视图门/入场审计/清理序密度预算/评审环防涨分/跳步声明
- detail/tactile-patch @approx PARTIAL：一平方米触感/扫风/拽布/融霜开花/种子涡/风声跟手
- detail/cel-fx @approx PARTIAL：作画风2D特效/コマ打ち/hold账/洋葱皮/冲击帧/転換覆盖场
- detail/sculpt-forge @approx PARTIAL：雕刻笔刷/dab弧长/属性命运账/quad审计/LOD/重拓扑选型
- detail/pixel-phase @approx PARTIAL：像素画表面效果糊/出中间色/雪苔落点不对
- detail/animating-worlds @approx PARTIAL：改一处冲掉保留细节/接触靠keyframe/拉镜尺度跳
- detail/vrrt @approx PARTIAL：光追预算分配/去遮挡滞后/高斯不能重光照
- detail/any-hair @approx PARTIAL：发块转groom/引导子发/发束剖面/卡片预算/XPBD烘焙
- detail/op-nova @approx PARTIAL：AI原生引擎生产账/战斗可解性/草稿门/调度分级/导出闭包
- detail/astra63-atlas @approx PARTIAL：图谱机制：时间scrub/溯源/仿真审计/群集队形/参数扫描
- detail/opus56-atlas @approx PARTIAL：图谱机制：路亚/镜头甩出/盲盒力矩/对数尺度/多米诺音乐/莫比乌斯；esp32制造登记不做
- detail/tiny-planet @approx PARTIAL：小行星组装/icosphere/气候场/群系覆盖/道具锚定/球面飞行
- detail/flexora @approx PARTIAL：针织撕裂/逐列承重/蠕变脱落/股线级联/双层传载
- detail/battleworld @exact PARTIAL：补丁工坊治理/认领租约/复现门/精确锚定/范围护栏
- detail/ca-unity @approx PARTIAL：CA.unity：粒子选型/instancing门/盈亏平衡/法线烘焙/焦散迟滞
- detail/lol-vfx @approx PARTIAL：LoL VFX：主次分离/判定对齐/明度饱和预算/互补色/时间节奏
- detail/procedural-mesh @approx PARTIAL：程序化网格账/属性审计/切线UV/接缝焊接/分形预算/弯头防翻
- detail/eteru-vfx @approx PARTIAL：Eteru预设目录治理/ID锁/种子回放/引用闭包/反应矩阵/LOD迟滞
- detail/foods @approx PARTIAL：程序化食物状态账/plan·build分离/cook·age绝对量/pantry共享
- detail/lakeside-fireworks @approx PARTIAL：湖畔像素烟花/像素量化/调色板守恒/波场倒影/终幕预算
- detail/atlas5-polish @approx PARTIAL：图谱五例打磨审计/贴坡符号/亮面积剂量/post管线/飞溅/streak轴
- detail/nano-code2video @approx PARTIAL：深挖与评审闭环/分母审计/票据验真/发现账本/QC计划/保护值解锁
- detail/nanolize @approx PARTIAL：重写防火墙与影片验收/敲除验证/通过绑定确切文件/三档保真
- detail/loop30-polish @approx PARTIAL：循环打磨/目标锁序/剂量阶梯/keep回滚/地板护栏
- detail/loop10-density @approx PARTIAL：密度·形体打磨/边缘饱和判定路由form/回滚记账
- detail/prism-forge @approx PARTIAL：杯具组装/液面反解/倾斜溢出/焦散预算/标签畸变
- detail/world-taste @approx PARTIAL：品味流程/三旋钮/单方向审计/逐机位参考/slop六类/两轮规则
- detail/neon-river @approx PARTIAL：无尽夜河/环弯折wrap/解析雾/涌光前锋/镜面竖条/路径跟随
- detail/surf-tube @approx PARTIAL：Pipeline冲浪/管深倍率/危险率/出管兑现/尺度压迫/菜单即演示
- detail/gamedev-catalog @exact PARTIAL：战争迷雾/纹理绘制/Panini/调色/SDF碰撞
- detail/shot-elements @bound PARTIAL：光晕鬼影/参数曲面翻转/嵌套介质色散/液滴形/VAT预算/转场权重/SDF文字
- detail/perceptual-kernels @bound PARTIAL：hero远景打架/循环跳变/虹彩贴渐变/视听不同步
- detail/pipeline-contracts @bound PARTIAL：坐标镜像法线全反/诊断散图缺帧无账/优化快而坏/合片单位漂移
- detail/smooth-normals @bound：刻面感/硬边发软
- detail/surface-relief @bound：法线无感/塑料面/texel不一
- detail/detail-audit @bound PARTIAL：机制齐画面平/平涂大面/接触发飘/色彩硬切
- detail/water-body @bound：水面平涂蓝/泡沫牛奶；与water-system分工
- detail/water-style @bound PARTIAL：风格化水无量化/湿边压暗/雨环无定量
- detail/water-heightfield @bound PARTIAL：解析波无耦合状态/焦散不同步
- detail/water-lab @approx PARTIAL：水体分层拆解/双求解器账/开关DAG/溅水体积/焦散声明
- detail/cloth-lab @approx PARTIAL：垂坠工作室账/XPBD子步/系带释放/裁切撤销/透肤/棚光隔离
- detail/silhouette-anchor @bound PARTIAL：主体团块/等距齿/散布充数：比例锚点+剪影门+语义预算
- detail/stunning-pipeline @approx PARTIAL：程序化材质平/构图无锚：参考构图+CC0真PBR/HDRI+盲选判定
- detail/world-director @bound PARTIAL：机制生成时查不到：六导演意图路由→必读规格/必组装/declare审计
- detail/astra-studio @bound PARTIAL：规则膨胀/档位乱选/上下文爆/长跑烧钱/静帧骗人
- detail/skill-eval @bound PARTIAL：技能自评/示例、工具与测试的静态可达性/规格孤儿审计/装载预算/配对增益/合成题集门
- detail/frost-shatter @bound PARTIAL：冰封人物破冰/覆盖序脸最后/裂纹分级/碎片守恒/残霜半衰
- detail/cozywater @approx PARTIAL：舒适水/解析碎浪/携带泡沫/蕾丝秩场/岸线一图三用/尾流预算
- detail/matsynth @approx PARTIAL：形成过程材质/年龄开裂/沉积层序/节理/栈一致性/雪光学/微观指纹/带限契约/预设诚实
- detail/stylized-water @approx PARTIAL：风格化水/look差分/焦散重映射/浮盖清盖/tile patch/深度描边
- detail/browser-code-evidence @bound PARTIAL：浏览器加载代码证据/五档越档/分母先行/运行态标记/能力门
- detail/residen3d @bound PARTIAL：GPU常驻命令包/workgroup剔除/两阶段HiZ/compute光栅/ring回退/烟花分型
- detail/vols-gs @approx PARTIAL：体积SSS扩散求解/绕数占用/面电导/单散射/菲涅耳透射/传输基
- detail/clearwater-fish @bound PARTIAL：鱼类图鉴/分母/三态/分件/出没/分账/可读
- detail/night-pool @bound PARTIAL：夜泳池/暗预算/单源耦合/静水/反射焦散/夜色
- detail/filament-lab @bound PARTIAL：织物实验室/张力同源/破口阈值/复原/回弹/隔离
- detail/material-calibration @approx PARTIAL：材质全开没重点/高光抢戏：招牌剂量+高光预算（未对照片标定）
- detail/caustics @approx：水底平涂/无焦散
- detail/sat-lum @bound：饱和回收过暗/hiSat差量级/饱和住暗带；盲评不叠终版
- helpers/reflector @exact：真平面倒影主推原语，自叠 tint/扰动；一般水面 water-system
- helpers/envmap-darkband @bound：降格棚拍窗条档；环境反射主推 lighting makeEnvIBL
- materials/presets/water @bound：降格开箱近似（远景/原型）；主推 water-system/reflector
- materials/presets/water-curtain @approx：瀑布/水帘

### 光照、阴影、后期、天空

- systems/lighting @bound：布光/光色/主体剪影化/阴影糊飘/金属纯黑/曝光随手；环境光主推makeEnvIBL，接触影contact-patch
- systems/skybox @bound：天空/黄昏/夜空/背景单调/天空空/无云无星主推
- helpers/gradient-sky @bound：降格极简档，低预算/背景大半被遮；主推skybox
- helpers/emissive-ladder @bound：灯/窗/发光核心
- systems/ambient-system @approx：环境光洗白/草地荧光平色/阴影侧同亮
- systems/gi-system @approx：阴影侧均匀灰/彩墙不染色/无全局光照
- systems/post-system @bound：反射为空/接触发飘/锯齿/溢光/画面太锐太干；黑洞扭曲/冲击帧opt-in默认关
- systems/specular-aa @approx：高光闪烁/低粗糙法线细节跳/远处材质发平
- systems/taa-system @approx：时域闪烁/边缘爬行/细杆虚线/运动锯齿；与FXAA/MSAA二选一
- systems/shadow-system @bound：阴影硬边/接触影无方向/penumbra；接触贴片转发contact-patch
- systems/contact-patch @bound：方向接触影唯一主实现（lighting版deprecated转发）
- systems/csm-system @approx：大场景阴影糊/远景无影/影边游泳/近景影台阶；半径>60m或texel>2cm启用，与PCSS二选一
- systems/ltc-system @approx：窗光高光圆点/灯带形态假/室内反射窗错位；无阴影，仅Standard/Physical
- systems/gtao-system @approx：墙根檐下均匀灰/AO无方向/彩墙不染色；post ao:gtao替代SSAO
- systems/ssr-system @approx：湿地面无倒影/抛光桌面反射缺席/反射边缘拉伸；post ssr默认关
- systems/ssgi-system @approx：近场反弹缺席/红墙旁地面不染色/间接光洗白；post ssgi默认关
- systems/lighting2d @bound：2D光照/sprite法线/alpha浮雕/金币按钮立体感/面积光半影/RC·HRC
- systems/weather-system @approx PARTIAL：雨/雪/雾/暴风雨/闪电/昼夜/四季/湿地/积雪；天空skybox，粒子particle-system
- systems/volumetric-cloud @approx PARTIAL：体积云/积云/层云/穿云/自阴影；天气weather-system，勿叠双天，slab雾thickness-volume

### 水、海洋、冲流

- systems/water-system @approx：水面/池/湖/河/水下主推；真倒影reflector，降格近似presets/water
- systems/ocean-system @approx PARTIAL：海洋/涌浪/白浪/波峰透光/海平线；CPU非GPU实时，池塘water-system，真倒影reflector
- systems/ocean-gpu @approx PARTIAL：海洋GPU实时/开阔海面帧率；CPU参考/地平线ocean-system，池塘water-system
- systems/swash-system @approx PARTIAL：近岸冲流/爬滩退水/湿沙痕/沙滑塌/挖倒塑形；CPU非GPU实时，开阔海ocean-system
- systems/swash-detail @approx PARTIAL：冲流深入：前锋重建/detail bank/transit账本/石周冲刷/rills
- systems/swash-foam-sea @approx PARTIAL：冲流泡沫 lace 气泡光学+缓坡远海场
- systems/swash-audio @approx PARTIAL：冲流模拟音频/扇区探针/六频带双耳合成；听感UNVERIFIED，通用audio-scape
- detail/caustic-grid @approx PARTIAL：焦散能量网格/deposit/高斯核守恒/失效键/直射焦散分账
- detail/planar-reflection @approx PARTIAL：平面反射纯核/反射矩阵/湿润mip/Fresnel/RT预算；真倒影仍reflector

### 植被、地面、环境

- systems/vegetation-system @approx：竹林/叶/树冠/植被；叶材质material-router
- systems/canopy @approx PARTIAL：叶幕成墙/林隙/天空窗口/逆光透叶/林下光斑；单株forms/tree，层塔forms/pine
- systems/grass-system @approx：草/草原/草簇/草地尖刺；近景簇forms/grass-clump
- systems/environment-field @approx PARTIAL：环境场单一事实源：高度/坡度/距水/tau/湿度/散布势；烘焙网格复用 environmentGridField
- systems/ground-contact @approx PARTIAL：地面单色平/树岩插地/水岸硬切/落叶苔藓散布；接触影contact-patch，剖面地形section-terrain；scatterLayout 路径/聚类/间距/禁区与放置缺口
- detail/instance-gradient @bound：散布均匀/复制感
- detail/vegetation-audit @bound：植被复制锥/同绿/果冻风
- detail/section-terrain @bound：diorama地形/浮岛块
- systems/dune-dust @approx PARTIAL：沙丘/沙漠脊线/沙尘暴/尘墙；天空竖直硬缝待修

### 形体

- forms/pine @approx：松/云杉/针叶林（3 变体）
- forms/palm @approx：棕榈/椰子树
- forms/tree @approx：阔叶树/橡树/柳树/伞冠/秋色树/参数化乔木
- forms/person @approx：人物/行人/商队（4 姿态）
- forms/camel @approx：骆驼/驼队（stand/kneel）
- forms/tent @approx：帐篷/营地/野营
- forms/boat @approx：船/渔船/救生艇/小艇；禁椭球加锥头
- forms/distant-ridge @approx：远景雪峰/山脊/雪山背景/锥体山/等高线纹
- forms/rock @approx：石/岩/台阶/雕塑座/岩壁/岩石/巨石/露头/悬崖脚；材质material-router stone
- forms/stone-piece @approx PARTIAL：石板/卵石/碎屑/盖石/崩落块/匹配断面；盲评新输旧淘汰候选，巨石优先forms/rock
- forms/grass-clump @approx：草丛/路边草/岩脚草；大面积草地仍grass-system
- forms/building @approx：建筑/房屋/街景（gable/hip/flat）；材质building-material-system
- forms/factory @approx PARTIAL：工业厂房/锯齿屋顶/桁架/烟囱/管廊；民居forms/building
- forms/fish @approx PARTIAL：鱼/鱼群/鳐/海洋生物/群游；水母detail/jellyfish
- forms/conical-mass @approx：锥形团块/光滑三角锥/火山干草垛；三角套三角shapeLanguageAudit去重
- forms/sdf-form @bound：有机形体团块/部件交界生硬/躯干-腿-颈融合；曲率磨损geometry-kernels
- forms/kit：形体共享核（RNG/放样/合并/噪声位移，无独立标签）

### 有机、结构、生物

- systems/organic-surface @approx：薄膜membrane（花瓣/翅膀/鳍/叶面）/褶皱ruffle/软体deform；跨题UNVERIFIED
- systems/branch-curve @approx：分支branchNetwork（叶脉/血管/珊瑚）/柔性 flexibleCurvePoint（海草/天线横向外场+刚度）；跨题视觉UNVERIFIED
- systems/morphology @approx PARTIAL：规则重复/等角等距/对称过强/层级连接/删细节；薄膜organic-surface，分支branch-curve；柔性骨架根部复核 morphologyAudit
- systems/cloth-system @approx PARTIAL：旗帜/窗帘/垂坠布料/帆/布料物理；无自碰撞，静态薄膜organic-surface
- systems/der-rod @approx PARTIAL：弹性杆/绳索扭转/发丝弹簧/螺旋静止形/缠绕；无自接触摩擦，静态曲线branch-curve
- systems/membrane-topology @approx PARTIAL：膜融合/细胞融合/拓扑手术/颈部扩张；静态薄膜organic-surface
- systems/portal-gates @approx PARTIAL：传送门/昼夜门/奇偶时段门/状态变换门
- systems/flower-organ @approx PARTIAL：花器官：瓣面门控/共享喉部/层归一化/落座/黄金角
- detail/jellyfish @approx：水母伞体pinwheel/伞内空/触须直棍；单题范例不强化
- detail/feather-layer @approx：鸟翼团块/羽面平
- detail/timber-kit @bound：建筑扁平/木构缺席
- detail/proportion @bound：玩偶感/团块形体/比例错
- detail/scale-audit @bound PARTIAL：场景读作模型/绝对尺度缺失
- detail/person-pose @bound：人物站桩锥袍/视线丢
- detail/animal-gait @bound：动物滑步/蹦跳；步态执行leg-locomotion
- detail/leg-locomotion @approx PARTIAL：步态执行：位移驱动相位/足端轨迹/二连杆IK/滑步比
- detail/thin-sheet @approx PARTIAL：薄片散射/shadow-through/介质状态机/薄壳出口/owner 栅格+接缝 BFS
- systems/mechanical-system @bound：齿轮/轴承/连杆/陀飞轮/钟表/精密机械/拉丝金属

### 粒子、VFX、运动

- systems/particle-system @approx：氛围粒子/花粉花瓣/萤火雪火星/画面没空气感；事件特效particle-fx
- systems/particle-fx @approx PARTIAL：事件特效/爆炸喷泉旋涡闪电碎片烟雾团/粒子碰撞拖尾/特效时序链
- systems/vfx-recipes @approx PARTIAL：VFX十二道配方（爆炸/传送门/闪电/治愈等）+形态库/成形体/点光节拍
- systems/impact-kit @approx PARTIAL：冲击力：五拍包络/trauma²震屏/FOV punch/选择性bloom/次级层
- systems/vfx-gameplay @approx PARTIAL：玩法VFX：预警指示器/定向光束/斩击弧/投射物/冲击帧/黑洞/法阵/齐射
- systems/slash-fx @approx PARTIAL：斩击trait派生/刀姿扫掠面/定向破碎/双背景alpha/七元素预设
- systems/vfx-contract @approx PARTIAL：VFX库契约/参数schema/能力位/负载分级/生命周期/武器历史拖尾/活跃压缩
- systems/aim-casting @approx PARTIAL：玩家瞄准/技能指示器/落点圈/射程环；纯核linear-casting
- detail/linear-casting @bound PARTIAL：瞄准解算/施法前锋/snap过冲/beam三层/kink/灯池预算；绘制aim-casting
- detail/fluid-kernels @bound PARTIAL：欧拉气体纯核（MacCormack/燃烧/涡量/压力/黑体）；GPU编排未做
- detail/volume-kernels @bound PARTIAL：体积纯核（空跳/段积分/侵蚀/上采样/streak/弯曲拖尾）
- detail/scar-reveal @bound PARTIAL：持久损伤场/逐片显形/晶格级联纯核
- detail/spectral-air @bound PARTIAL：光谱大气/alpha覆盖率保持纯核
- detail/film-timing @exact PARTIAL：短片音画对不齐/多导一帧/弹簧scrub不一致/导出颜色被播放器猜
- detail/pixel-world-kernels @bound PARTIAL：像素画放大糊/缩小出新色/批量小世界骨架雷同/动画闪烁定位不到
- detail/poolroom-kernels @bound PARTIAL：泳池后室/模数房间图/静水契约/瓷砖世界网格/涉水漫游
- detail/ray-measure @bound PARTIAL：光追对账/闪烁/降噪未稳拍照/选光pdf/缺硬件静默换画
- detail/particle-fluid @bound PARTIAL：粒子流体/SPH双密度/PIC-FLIP/APIC/白水/屏幕空间厚度；GPU编排未做
- detail/stained-glass @approx PARTIAL：彩绘玻璃光传输/双层染色shell/Voronoi铅条/投彩/体积步进；GPU编排未做
- detail/fire-kernels @bound PARTIAL：解析火焰/反应薄层/质量归一/蔓延三通道/热材料体/风历史
- detail/film-score @bound PARTIAL：音画对不齐/切点不落拍/音乐画面各写一份/cue手摆/响度不达标
- detail/identity-morph @bound PARTIAL：变形换模穿帮/爆炸图编排/元素重排丢身份/stale buffer/单帧闪错
- detail/attract-contract @bound PARTIAL：attract自玩卡死/demo偷改难度验收失效/接管重置/bot分档分不开
- detail/gesture-recognize @bound PARTIAL：笔势出招识别/采样率手速干扰/模板太像硬选
- detail/voxel-mesh @bound PARTIAL：体素世界面数爆炸/类型边界误合并/chunk超预算
- detail/thread-craft @bound PARTIAL：针织线长穿帮/抽线过头/浇铸乱序/标签文字印反
- systems/vfx-forms @approx PARTIAL：VFX实体形态：爆炸侵蚀壳/传送门隧道/闪电芯晕管/治愈花芽
- systems/vfx-stage @approx PARTIAL：VFX舞台/三概念案PBR/五层纵深/暗舞台纪律（舞台≤主体芯40%）
- systems/asset-detail @approx PARTIAL：资产精细度/PBR四图同源/侵蚀sprite/主体纹理/真几何细节/四档plan
- systems/locomotion-system @approx PARTIAL：载具/赛车/漂移/跳跃缓冲/角色控制/轨道制/平衡
- systems/nav-system @approx PARTIAL：寻路/流场/刷怪/波次/AI听觉/车队流/间隙场
- systems/audio-scape @approx PARTIAL：环境音/脚步/引擎音/混响/双耳/记谱；听感UNVERIFIED，冲流专用swash-audio
- systems/quality-governor @approx PARTIAL：掉帧/自适应分辨率/低配机/空闲停渲；静态预算detail/perf-budget
- systems/camera-feel @approx PARTIAL：跟随镜头/穿地/被山挡/UI挡主体/竖屏视野；机位表camera-table，手持motion-system
- helpers/camera-table @bound：镜头/跑酷机位表
- systems/motion-system @approx：循环相位/弹簧/风场/单端弯曲 flexBend/视差/镜头路径/涟漪/帧序列指标；多通道固定步回放 createMotionSampler
- systems/exact-loop @approx：螺旋/自相似/年龄生命周期/烘焙容差/onset 场/焦散解析
- systems/lod-system @approx：屏占比/距离 LOD+迟滞+分档 apply；只救实例型场景，合并型切不动 draw
- systems/scene-merge @approx：静态合并降 draw
- systems/stylize-system @approx PARTIAL：卡通/赛璐珞/描边/色阶化/插画化/月光阴影；风格一致detail/style-unity
- detail/portal-render @approx PARTIAL：离轴portal纯核：虚拟相机/斜切近平面/穿越迟滞/递归预算
- detail/flight-dynamics @approx PARTIAL：飞行辅助：协调转弯/滚转限幅/authority ramp/失速/自动驾驶
- detail/gameplay-kernels @approx PARTIAL：玩法数值/Boss爆发/合作充能/时机条/光影解谜；战斗契约spec/game-systems

### 诊断、审计、构图

- systems/diagnostic-views @approx：五通道实帧采集与实例编号/灰模形体最终帧消失/透明吞内层/自发光洗白/辉光柔化/不知在哪层丢的
- systems/surface-quality @approx：灰模硬折线/曲面质量/采样不足/自相交/法线跳变
- detail/density-budget @bound：细节稀疏/平涂/密度分配
- detail/composition-anchor @bound：概念六维差异 compareDirections/跨画幅取景 frameSubject/构图漂移/地平线劈半/主体贴边
- detail/composition-balance @approx：非对称失衡/一侧塌空/镜像失效
- detail/color-order @bound：色彩互抢/全场高饱和
- detail/oklch @exact PARTIAL：HSL门不均匀/color script缺失/色盲零覆盖
- detail/value-gradient @bound：贴纸感/无纵深
- detail/motion-beat @bound：动画飘/接触不落地/循环跳；空输入残项见test-coverage §2
- detail/style-unity @bound：风格混搭/卡通形写实材
- detail/perf-budget @bound：首帧不出/drawcall爆
- detail/audit-gate @bound：审计缩分母/门摆设
- detail/routing-precision @bound：路由靠感觉/形式词错
- detail/candidate-screen @bound：单候选赌运气；配spec/search-protocol
- detail/reference-sampling @bound：参考图凭印象配色
- detail/contact-realism @bound：物件发飘/穿插/墙根飘
- detail/building-parts @bound：建筑贴纸/碉堡/复制街
- detail/ui-restraint @bound：UI喧宾夺主/文字糊
- detail/final-audit @bound：交付拼凑PASS/只报涨
- detail/delivery-kernels @approx PARTIAL：世界包外壳/加载失败/降级/房间码/深链
- detail/software-raster @approx PARTIAL：无WebGL/软件渲染/CPU参考图；绕序与three.js相反须翻
- detail/replay-harness @approx PARTIAL：输入录制→固定步回放→状态哈希→一致判定+首分歧定位
- detail/comparison-gate @approx PARTIAL：受控比较/change·drift分离/INCONCLUSIVE/pulse恢复
- detail/production-governor @approx PARTIAL：生产期资源治理/并发分波/资产去重/中间文件回收/渲染阶梯
- detail/ray-bvh @approx PARTIAL：无栈 BVH skip-index/叶<=3/中点分割+CPU oracle 与暴力全等
- detail/slope-moments @approx PARTIAL：斜率矩过滤/矩存储/mip保方差/rEff/bump解析check，k未标定
- detail/shape-parallel-subject @bound PARTIAL：借不到主体/团块认不出
- detail/borrowed-model-intake @bound PARTIAL：借错主体/覆布车当战车/CC0许可口径/五查/glTF入场/选路降级声明
- detail/material-parallel-core @approx PARTIAL：皮革鳄鱼皮/肉发粉/头发稻草/清漆无橘皮
- detail/texture-difference @approx PARTIAL：质感五轴签名审计（法线谱/粗糙耦合/高光瓣/wrap/足迹矩）
- detail/filament-openpbr @bound PARTIAL：粗糙金属发灰/掠射丢能
- detail/filament-mastery3 @exact PARTIAL：带代际句柄/异步恰好一次/容差树判图/后期链序/变体预算/属性推导
- detail/pbr-showcase @approx PARTIAL：PBR展现审计/env高光/预滤波守恒/金属甜区/F0纪律/舞台bypass
- detail/gltf-core @exact PARTIAL：glTF2.0核心审计/默认值/通道打包/alpha三模式/morph/skin/scene图
- detail/gltf-material-extensions @bound PARTIAL：glTF材质扩展逐个/通道打包/ior-f0/volume Beer
- detail/gltf-extensions @bound PARTIAL：glTF非材质扩展+文件级/GLB解析/准入拒载/量化误差；压缩解码未做明报
- detail/pbr-materials-44 @bound PARTIAL：44类材质逐类审计/env债/F0重复折扣/glTF lossy逐类
- detail/pbr-lobes-mapping @bound PARTIAL：PBR瓣逐个+四格式映射lossy/贴图槽通道/逐瓣能量签名
- detail/heuristic-learning @approx PARTIAL：启发式学习审计/候选分歧/锦标赛隔离留出/反馈带宽/迁移规则
- detail/cory-pbr @approx PARTIAL：PBR材质库审计/语义遮罩/损失场/高度契约/agent目录/导出烘焙
- detail/plane-to-pbr @approx PARTIAL：单图立面PBR审计/五图契约/mask覆盖/位移预算/槽位映射
- detail/fantasy-castle-kit @approx PARTIAL：模块件socket审计/lands-above/join条件/叠层互补/四区tint主题
- detail/x-theory-sweep @approx PARTIAL：X理论扫荡审计/技能删减/分数CI/裁判校准/供应链/所有权切分
- detail/working-history @approx PARTIAL：历史机关短片审计/叙事公式/路径安全/轨道采样/假剖切/变换表
- detail/light-parallel-optics @approx PARTIAL：真反射泄漏/体积雾粗步误差/SSS界线不扩散
- detail/cases-parallel-light-dose @approx PARTIAL：skill臂比bare还暗/暗部塌
- detail/self-form @approx PARTIAL：自己生成精细形体五路/分档融合/放样拓扑/锚点/吸附/厚度吸收
- detail/photo-material @approx PARTIAL：照片材质入场审计/CC0源/三平面/粗糙耦合/HDRI展现/新10处方
- detail/absorb-parallel-upstream @approx PARTIAL：上游增量凭感觉/空壳臆补
- detail/base-parallel-wiring @bound PARTIAL：斑纹占比失控/路由误触发/资产裸名/机制走不到；pattern移植待点头
- detail/eval-parallel-gates @bound PARTIAL：评测自欺/刷分/自评冒充盲评
- detail/generation-quality @approx PARTIAL：多尺度形体/拓扑支撑/交界审计/材质距离响应/环境耦合/复杂材质能量/光照层次/自然分布竞争
- detail/visual-diagnosis-loop @bound PARTIAL：两帧像素与对象编号联合差异定位/多视角结构诊断/根因判别/修复策略/保护审计/选优校准闭环
- detail/eval-freeze @bound PARTIAL：独立测试集冻结/哈希承诺/排除污染/泄漏扫描/密封折
- detail/four-arm-eval @bound PARTIAL：等预算四组对照/父产物链/指标置信区间/复用率哈希佐证
- detail/scene-gpu-account @bound PARTIAL：完整场景GPU样本汇总/p95判定/实测身份防自报冒充/软件对照与缺证据BLOCKED/动态质量与资源生命周期
- detail/structure-runtime @approx PARTIAL：关系句拆件/径向实体、变厚空腔及网格审计/多尺度分层生成与距离适配/拓扑违规修正/几何交界实际处理（01-03 运行时）
- detail/material-light-runtime @approx PARTIAL：材质距离联动/环境耦合入材质/复杂材质四瓣与降级/光照层次剂量/圆盘采样与 HDR 测光（04-07 运行时）
- detail/distribution-runtime @approx PARTIAL：多物种共存分布/坡地生境与季节响应 buildHabitat/动态依附关节链/扫掠碰撞/多物理场/时间连续性/动态镜头（08/15-19）
- detail/diagnosis-executor @approx PARTIAL：意见映射参数注册表/五类根因探针/多点支撑、材质、灯光与取景修复/多策略竞争和跨轮保护回退/选优校准账/闭环驱动器（09-14 执行层）
- detail/eval-runner @bound PARTIAL：四组对照注入式执行器/消融执行器/实参种子与配置差异核验/产物重算摘要/匿名包与逐评审盲态/合成冒烟封顶（25-28 执行层）

### 内核

- detail/geometry-kernels @bound：几何核 B样条/余切拉普拉斯/曲率/SDF/等值面/QEM；参数化/CVT/ARAP见sparse-solver
- detail/sparse-solver @bound：UV展开扭曲/散布团簇空洞/变形塌陷拉伸/稀疏线性系统
- detail/pipeline-kernels @bound：减面毁纹理/纹理足迹闪烁/压缩预算/提交排序/RT生命周期
- detail/color-kernels @bound：色彩管理纯核：原色互转/PQ·HLG/色域判定/ΔE2000
- detail/render-kernels @bound：材质塑料/高粗糙发暗/掠射不亮/远处闪烁发平/白炉验收；本体件见systems/
- detail/engine-kernels @bound：draw凑不下/剔除误杀/LOD popping/滑步/帧率相关轨迹；未通板块spec/engine-architecture

## 已退役（archive/，不路由）

理由/替代见 archive/README.md。

- archive/materials/presets/metal @bound
- archive/materials/presets/glass @bound
- archive/materials/presets/wood @approx
- archive/materials/presets/stone @approx
- archive/materials/presets/vegetation @approx
- archive/materials/presets/grass-tuft @approx
- archive/helpers/three-light @bound

## Detail Files

- `catalog/asset-index-detail.md` — 逐件机制/规格指针/单测指针/
  实渲与评审状态/来源与已知缺陷。命中路由后查该件细节、PARTIAL
  三格或不叠终版理由时用 `muse.read` 打开（按资产名搜）。
- `catalog/asset-evidence.md` — 逐件来源/实测数值/盲评分数/
  validation 路径/历史判定（截至 2026-12-20）。追溯证据强度时
  用 `muse.read` 打开。
- `catalog/test-coverage.md` — 无直引登记、覆盖重导、PARTIAL 子集
  矩阵。增删生成件或单测、核覆盖时用 `muse.read` 打开。
- `archive/README.md` — 降格/退役登记、替代件、回滚。用降格件或
  恢复退役件时用 `muse.read` 打开。
