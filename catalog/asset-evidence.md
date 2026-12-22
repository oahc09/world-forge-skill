# 资产来源与证据档案（asset-index 详情）

逐件来源、实测数值、盲评分数、validation 路径与历史判定，记录截至
2026-12-20。路由、主推/降格、PARTIAL 状态与当前警告以
catalog/asset-index.md 为准；本文件在追溯「这件从哪来、证据多强、
为什么标 PARTIAL/不叠终版」时打开。分数、计数与状态词（待定/未做/
未随包）都是记录当时的状态，引用时带日期，不当现行定数；断言数
不在此存放，单测只给 tests/ 指针。

## 口径补充（2026-12-17 至 2026-12-20）

- 未随包单测的计数是历史记录，标注「未随包」豁免计数纪律。
- 降格登记见 archive/README.md「P1 降格登记」。
- 同名≠同实现：camellia-kernels 不测 forms/camel、water-* 单测不测
  presets/water、shadow 单测不直引 contact-patch（后者 2026-12-20
  已另补直引）；同名量跨件不同义见 spec/astra-gallery-mechanisms.md
  §15 第 6 项。

## 路由细节（原题材表，索引未逐项保留的 API 与参数）

- ocean-gpu：33 draw/级联 @N=128。
- swash-system：交错网格前向后向、泡沫半拉格朗日输运带诊断源。
- canopy 六级：Forest>Stand>Crown>Branch>Cluster>Leaf，空隙四类先行。
- ground-contact 四机制：B 多尺度地表（weights/microAmp/maskFn）、
  C 板根根盘接触、D 水位湿带+pathBand、E 环境散布（kinds 含花/草丛）。
- organic-surface：membrane 起始档 membraneStart 范围公式、预设
  petal/cloth/wing；ruffle annulus 环带/strip 扭转带；deform flex 权重。
- branch-curve：branchAudit 残差；flexibleCurve 管
  curveTubeGeometry/带 ribbonStrandsGeometry，aPhase 摆动。
- thickness-volume：预设 jade/resin/ice/wax/honey，亮度守卫 guarded
  报告；volume 密度场 fbm+slab 层叠 billboard 合并，HG 相位参考。
- portal-gates：状态变换门含 phase/throughput。
- diagnostic-views：localizeInformationLoss 逐层定位、
  informationRetentionVerdict 保留判定。
- surface-quality：makeSurfaceQualityHeatmapColors 热力顶点色，
  阈值 tuned 起始档范围公式。
- sat-lum：satLumVerdict 判 DARK_SAT/BRIGHT_WASH/COUPLED，
  亮侧路抬 max 通道反解 gain+min crush 同轮。
- specular-aa：alpha'=sqrt(alpha²+min(kσ²,cap))。
- weather-system：雨丝拉伸公告板、接触涟漪喷溅、锋面可采样场。

## 逐件来源与证据

- materials/presets/water @bound（P1 降格:开箱双层近似,主推 systems/water-system/helpers/reflector）来源cand/material-hero+venice-A 水4.0/venice-A总3.60；无直引单测（标注见 catalog/test-coverage.md）
- materials/presets/water-curtain @approx 来源mat2/iceland-aurora 材质3.0(绑定项)；无直引单测（标注见 catalog/test-coverage.md）
- helpers/envmap-darkband @bound（P1 降格:棚拍窗条专用档,主推 systems/lighting makeEnvIBL）来源cand/material-hero 材质4.0关键件；无直引单测（标注见 catalog/test-coverage.md）
- helpers/reflector @exact（P1 真平面倒影主推原语;一般水面主推 systems/water-system）来源cand/material-hero 水4.0；无直引单测（标注见 catalog/test-coverage.md）
- helpers/gradient-sky @bound（P1 降格:极简档,主推 systems/skybox）来源cand/material-hero+fix5/starry-night starry-night总3.60全批最高；无直引单测（标注见 catalog/test-coverage.md）
- helpers/camera-table @bound 来源cand/parkour-cam 运动4.5单维最高/总3.60；无直引单测（标注见 catalog/test-coverage.md）
- helpers/emissive-ladder @bound 来源cand/material-hero+versus/halo-skill halo-skill3.60；无直引单测（标注见 catalog/test-coverage.md）
- systems/pbr-texture @bound 来源fresh3 v3(绿洲/灯塔) 程序化法线/粗糙度/AO,独立评审待定
- systems/filament-system @bound 来源Filament theory/practice+fresh3 v4(绿洲/雪山) IBL接入+f0查表+EV标定,白炉ratio=1.000,独立评审待定；单测tests/pure-kernels-coverage.test.mjs
- systems/post-system @bound 来源Filament gap可补项+fresh3 v5+梦核v7 cubemap IBL+接触AO+SSAO+DOF+bloom标定+暗角颗粒+FXAA,独立评审待定
- systems/particle-system @approx 来源versus3梦核v7 GPU解析粒子六预设+分层+软粒子,单测tests/particle-post.test.mjs(与post共用),独立评审待定
- systems/particle-fx @approx PARTIAL 来源2026-12-18 HarukiExplorer/tsubunova(MIT)原理吸收原创重写+Unity VFX官方文档机制学习(spec/particles-and-post.md §1.9-1.10) 解析路径十二族/力场扰动重积分/PIC-lite气体/事件链时序/拖尾/桶排序/距离LOD/足迹扩散/预算审计+ramp渐变/随龄曲线/侵蚀sprite/速度拉伸/curl/软粒子/地面反馈,单测tests/particle-fx.test.mjs,实渲check/bypass/held-out+四道练习盲评(证据图未随包),网格碰撞/flipbook导出/逐粒子事件生子PARTIAL,真GPU帧时间UNVERIFIED
- systems/vfx-recipes @approx PARTIAL 来源2026-12-18 Unity VFX练习沉淀(spec/particles-and-post.md §1.10) 十二道分层节拍配方(原四道+expand1八道2026-12-21)+旋涡盘/光柱/护盾泡成形体+点光节拍,单测tests/particle-fx.test.mjs配方段,盲评地板维见evidence-ledger,真GPU帧时间UNVERIFIED
- systems/vfx-forms @approx PARTIAL 来源2026-12-20 Unity VFX round5换形态表示沉淀(spec/particles-and-post.md §1.10) 爆炸侵蚀体积壳/传送门三维隧道/闪电芯晕管/治愈花芽双变体,组装organic-surface/branch-curve/thickness-volume/sdf-form计划,单测tests/vfx-forms.test.mjs,候选对照与盲评见研究原件(证据图未随包),真GPU帧时间UNVERIFIED
- systems/asset-detail @approx PARTIAL 来源2026-12-20 Unity VFX round6资产精细度沉淀 高分辨率程序化PBR四图(1024-2048,fbm多倍频+裂纹/苔/磨损同源color/normal/rough/AO)+侵蚀sprite多变体图集+主体纹理(涡旋/水晶内含/余烬/闪电芯)+真几何细节(凹槽柱身/位移石板/破裂碎块/多叶草簇)+base/tex/hi/final四档assetPlan,单测tests/asset-detail.test.mjs,候选对照见研究原件(证据图未随包),未独立盲评,真GPU帧时间UNVERIFIED
- systems/vfx-stage @approx PARTIAL 来源2026-12-20 Unity VFX round4舞台重做沉淀(spec/particles-and-post.md §1.10) 三概念案(暗黄昏神殿/黑曜/苔石)程序化PBR三图同源派生+五层纵深+三层远山空气透视+暗舞台纪律(舞台亮度≤主体芯40%),单测tests/vfx-stage.test.mjs,盲评见evidence-ledger,真GPU帧时间UNVERIFIED
- systems/gi-system @approx 来源2026-12-16 HDR/GI核查补齐 SH L2探针网格(cubemap HDR捕获投影+逐顶点混合注入indirectDiffuse)+AABB可见性漏光治理(穿墙清零/墙内剔除/同侧回退)+一次反弹填充+自动曝光(几何均值锚中灰钳±2档),单测tests/gi-hdr.test.mjs,红墙染色+隔墙漏光场景验证(盲评guarded4.38>naive3.25>无GI2.38,漏光ΔR/B .114→.005)见validation/gi-redwall-leak
- systems/ambient-system @approx 来源versus3/dreamcore-horror-skill2 半球梯度+env逐材质标定+邻近bbox遮蔽烘焙,单测tests/ambient.test.mjs,独立评审待定
- systems/skybox @bound（P1 天空主推）来源fresh3 v8(绿洲/雪山) 程序化天空盒云/银河/星,独立评审待定；无直引单测（标注见 catalog/test-coverage.md）
- systems/lighting @bound 来源fresh3 v8 三点布光+accent+阴影紧框标定+接触影;2026-12-16升级程序化IBL(makeEnvIBL,P1 环境主推)/EV曝光/方向接触影(P1 合并至 systems/contact-patch,本件 deprecated 转发)/预算审计/pondDawn+underwater预设,单测tests/water-lighting.test.mjs(与water共用),独立评审待定
- systems/transparent-system @approx 来源2026-12-16透明介质深挖 真透射(IOR/F0/σa吸收/Abbe色散)+壁厚器皿四型/液体多层+棱镜解析光谱扇(8波长)+焦散C1+条光环境,单测tests/transparent.test.mjs,双场景截图亲眼核图三轮,独立评审待定
- systems/water-system @approx（P1 一般水面主推;真倒影 helpers/reflector）来源2026-12-16水体+光照提升 四场生成件(Fresnel F0/Beer路径/焦散clamp/泡沫三源/岸线软边/水下体积雾+Snell窗),单测tests/water-lighting.test.mjs,独立评审bell3.5->3.7/abyss3.6->3.4(水体光照判定均更好,材质+1.0/+0.5,光色-0.5暗度代价);2026-12-16光学深挖(spec §18):焦散太阳投影位移/拉长+RGB色散+Beer逐通道+能量守恒暗区,体积σt逐通道+HG前向相位+波峰透光,Snell窗真临界角48.61°(makeUnderwaterSurface逐通道refract+TIR镜面),Cauchy色散(倍率默认6声明),水下光场逐通道辐照度;单测tests/water-optics.test.mjs,验证截图validation/water-optics/(未随包)(pond/under+bypass对照),独立评审待定
- systems/ocean-system @approx PARTIAL 来源2026-12-17 Poseidon(MIT)原理吸收原创重写(spec/water-rendering.md §19) FFT谱三级联/双列海况/choppiness四次滚降+lean/λmin泡沫历史+Monahan标定/Jerlov扩散μ透光/精确Fresnel双向/GGX膝部/空中透视沉海/径向网格,单测tests/ocean-system.test.mjs,实渲validation/poseidon-20261217(未随包)六面板+数值check,未独立盲评(盲包已备),CPU参考实现非GPU实时
- systems/grass-system @approx 来源versus3梦核v5 Bezier叶+锚定网格+风多层+SSS/根AO,单测tests/grass.test.mjs,独立评审待定
- systems/vegetation-system @approx 来源versus3梦核v6 七类形体件+实例化+密度梯度散布,单测143/143(未随包),独立评审待定；无直引单测（标注见 catalog/test-coverage.md）
- systems/canopy @approx PARTIAL 来源2026-12-18红杉叶幕墙诊断(validation/canopy-20261218/diag-system未随包) 六级层级+空隙一等实体+四指标+遮挡共享,单测tests/canopy.test.mjs,实渲对照未独立盲评
- systems/environment-field @approx PARTIAL 来源2026-12-18 Ground6地面实验 跨系统共享环境场(输入高度/距水/tau,派生湿度/湿润/三散布势+channels自定义通道/墙脚·路径·背风势工厂,网格烘焙+审计),单测tests/ground-contact.test.mjs,规格spec/ground-contact-system.md
- systems/ground-contact @approx PARTIAL 来源2026-12-18 Ground6 B多尺度地表(地面heightFn位移/weights/microAmp/maskFn)/C板根根盘接触(复用contact-patch 合并贴片 1 draw)/D水位湿带+pathBand/E环境散布(kinds势/色/尺度可注入,花/草丛内置),dose=0 bypass负对照,单测tests/ground-contact.test.mjs,定数见spec/ground-contact-system.md §6
- systems/building-material-system @approx 来源versus3梦核v8 九类建筑材质+窗/积尘带/树冠簇/屋顶构件,单测818/818(未随包),独立评审3.10(材质2.0地板,v7为3.60未涨); v9帧尺度轮(房宽29->38.5%/弯路栅栏/草花降密/树冠深绿)独立评审3.60(构图4.0/光影3.5/材质3.0/色彩3.5/UI4.0,材质仍地板但2.0->3.0;跨评审约0.5方差)
- systems/mechanical-system @bound 来源2026-12-16精密机械深挖 渐开线齿轮副(εα=1.611)/6205轴承(保持架比0.398)/曲柄摇杆(μmin47.3°)/陀飞轮,单测tests/mechanical.test.mjs,截图validation/mechanical-check(未随包)亲眼核图两轮,独立评审待定
- systems/shadow-system @bound 来源versus3冰教堂过曝退步 PCSS软影+penumbra标定(方向性接触贴片 P1 抽 systems/contact-patch,本件转发导出),单测tests/shadow.test.mjs,独立评审待定
- systems/contact-patch @bound（P1 方向接触影唯一主实现:原 shadow-system makeContactPatch 与 lighting contactShadowDirectional 合并,后者 deprecated 转发）bbox投影扫掠+penumbra扩散+头浓尾淡alpha+拉长封顶capped;2026-12-19 合并贴片 mergedContactPatchGeometry/makeMergedContactPatches(N 贴片 1 draw,addContactPatches 默认合并、merged:false 逐件,ground-contact/lighting 调用方已切换),单测tests/final-audit-motion-contact.test.mjs 直引本体+tests/shadow.test.mjs 转发路径
- forms/pine @approx 来源fresh3雪山短板 预览validation/forms-preview(未随包)；无直引单测（标注见 catalog/test-coverage.md）
- forms/palm @approx 来源fresh3绿洲短板 同上；无直引单测（标注见 catalog/test-coverage.md）
- forms/tree @approx 来源2026-12-17 ProcThreeTree v2.9.0(MIT)原理吸收原创实现 recipe阔叶树四冠形/四级枝序/体素AO/秋色/嵌套子集结构LOD,单测tests/tree.test.mjs,实渲validation/proctree-20261217(未随包);2026-12-18盲评升级摘未盲评PARTIAL(新树全维胜旧团块冠,地板为材质,见spec/evidence-ledger.md §9;单场景单机位,跨题仍待复核)
- forms/person @approx 来源fresh3绿洲短板 同上；无直引单测（标注见 catalog/test-coverage.md）
- forms/camel @approx 来源fresh3绿洲短板 同上；无直引单测（标注见 catalog/test-coverage.md）
- forms/building @approx 来源fresh3灯塔短板 同上
- forms/tent @approx 来源2026-12-17形体生成件补齐 A形帐篷双坡微垂/门洞活帘/脊杆风绳/地布缝线,纯函数核单测tests/forms.test.mjs,独立评审待定
- forms/rock @approx 来源2026-12-17形体生成件补齐 岩壁/巨石/露头多倍频位移+层理分带顶点色+坡积裙碎石,seed确定性,单测tests/forms.test.mjs,独立评审待定
- forms/stone-piece @approx PARTIAL 来源2026-12-17 GeoloJS(MIT)原理吸收(只读文本未运行其代码,原创实现) 节理面交集+过程参数磨圆+source/fresh同源账本+匹配破裂seam+沉降/runout/fines,单测tests/stone-piece.test.mjs,规格spec/geology-assets.md §15;2026-12-18盲评不摘且为淘汰候选(boulder默认档回修或淘汰,见spec/evidence-ledger.md §9)
- forms/grass-clump @approx 来源2026-12-17形体生成件补齐 弯叶带草丛(V折截面/根暗尖亮)+实例化散布,单测tests/forms.test.mjs,独立评审待定
- forms/boat @approx 来源2026-12-17 cape-lighthouse评审2.80(椭球加锥头读潜艇火箭) 站位放样/平艉封板/甲板/舷缘管,单测tests/boat.test.mjs,独立评审待新题复现
- forms/distant-ridge @approx 来源2026-12-17远景形体生成件(lake-tent雪峰锥体/等高线纹/直边剪影实证) 多峰非对称+鞍部+支脉/域扭曲ridged fbm/雪线三因子/分带顶点色/大气透视烘焙,审计seed1-42:6峰/straightRatio0.03-0.11(锥0.87)/slopeVariance为锥4.5-6.7倍/雪5-8%,单测tests/distant-ridge.test.mjs,独立评审待定
- forms/kit 形体共享核（种子RNG/放样/合并/噪声位移，forms 八件与 detail 三件依赖，无独立标签）

- detail/density-budget @bound 来源polish30 R1 versus2材质差 投影面积细节预算；无直引单测（标注见 catalog/test-coverage.md）
- detail/pattern-texture @bound 来源polish30 R2 versus2/koi鱼体苍白；无直引单测（标注见 catalog/test-coverage.md）
- detail/uv-pole @bound 来源polish30 R3；无直引单测（标注见 catalog/test-coverage.md）
- detail/smooth-normals @bound 来源polish30 R4；无直引单测（标注见 catalog/test-coverage.md）
- detail/instance-gradient @bound 来源polish30 R5；无直引单测（标注见 catalog/test-coverage.md）
- detail/caustics @approx 来源polish30 R6；无直引单测（标注见 catalog/test-coverage.md）
- detail/feather-layer @approx 来源polish30 R7 versus2/pelican；无直引单测（标注见 catalog/test-coverage.md）
- detail/timber-kit @bound 来源polish30 R8 versus2/harukaze；无直引单测（标注见 catalog/test-coverage.md）
- detail/section-terrain @bound 来源polish30 R9 versus2/harukaze；无直引单测（标注见 catalog/test-coverage.md）

- detail/composition-anchor @bound 来源polish30 R11；无直引单测（标注见 catalog/test-coverage.md）
- detail/composition-balance @approx 来源2026-12-17非对称构图平衡迁移 视觉重量力矩审计+asymmetryPlan镜像迁移+pixelBalance复算,单测tests/composition-conical.test.mjs,独立评审待新题复测
- forms/conical-mass @approx 来源2026-12-17锥形团块形体+表面着色同源+形体语言去重(volcano-camp 量化破锥感知仍锥实证) 破锥五件/conicalSurface 单源场(分带/沟暗/棱脊/碎石/雪舌)/shapeLanguageAudit 三角套三角拦截,单测tests/composition-conical.test.mjs
- detail/color-order @bound 来源polish30 R12；单测tests/pure-kernels-coverage.test.mjs
- detail/value-gradient @bound 来源polish30 R13；单测tests/pure-kernels-coverage.test.mjs
- detail/motion-beat @bound 来源polish30 R14,单测tests/final-audit-motion-contact.test.mjs（空输入真空判定残项见 catalog/test-coverage.md §2）
- detail/style-unity @bound 来源polish30 R15；无直引单测（标注见 catalog/test-coverage.md）
- detail/perf-budget @bound 来源polish30 R16 帧时估算@approx；无直引单测（传递导入无直测，标注见 catalog/test-coverage.md）
- detail/audit-gate @bound 来源polish30 R17；单测tests/pure-kernels-coverage.test.mjs
- detail/routing-precision @bound 来源polish30 R18；无直引单测（标注见 catalog/test-coverage.md）
- detail/candidate-screen @bound 来源polish30 R19；单测tests/pure-kernels-coverage.test.mjs
- detail/reference-sampling @bound 来源polish30 R20；无直引单测（标注见 catalog/test-coverage.md）
- detail/proportion @bound 来源polish30 R21；无直引单测（标注见 catalog/test-coverage.md）
- detail/surface-relief @bound 来源polish30 R22；无直引单测（标注见 catalog/test-coverage.md）
- detail/contact-realism @bound 来源polish30 R23；无直引单测（标注见 catalog/test-coverage.md）
- detail/water-body @bound 来源polish30 R24；无直引单测（标注见 catalog/test-coverage.md）
- detail/vegetation-audit @bound（2026-12-17 自 detail/vegetation 改名） 来源polish30 R25；无直引单测（标注见 catalog/test-coverage.md）
- detail/building-parts @bound 来源polish30 R26；无直引单测（标注见 catalog/test-coverage.md）
- detail/person-pose @bound 来源polish30 R27；无直引单测（标注见 catalog/test-coverage.md）
- detail/animal-gait @bound 来源polish30 R28
- detail/ui-restraint @bound 来源polish30 R29；无直引单测（标注见 catalog/test-coverage.md）
- detail/final-audit @bound 来源polish30 R30,单测tests/final-audit-motion-contact.test.mjs（2026-12-20 探针修未知状态/维集不一致静默判过）
- materials/material-router @approx 32类物品-材质匹配核:matchMaterial 路由(长词优先)+makeMaterial 生成+tileMeters 米制标定+visibilityAudit 可见性审计+targetColor 反推乘子/desaturate 压饱和/saturationAudit/heroColorClearance(旧 color 乘子语义不变),单测tests/material-router.test.mjs,versus3冰教堂/梦核v3 pixel PASS
- materials/nature @approx 自然10类(天空/草/冰/雪/水/叶/沙/泥/石/木)height/tint 程序化场,同源派生 baseColor/normal/roughness/AO；无直引单测（传递导入无直测，标注见 catalog/test-coverage.md）
- materials/built @approx 建筑12类(墙/砖/瓦/混凝土/沥青/大理石/金属/锈/玻璃/塑料/橡胶/陶瓷)同上,含 tile 瓷砖 variant 与 metal 八种 F0 色表；无直引单测（传递导入无直测，标注见 catalog/test-coverage.md）
- materials/organic @approx 有机10类(织物/皮肤/毛发/兽毛/皮革/纸/羽毛/骨/贝壳/蜡玉)同上,含 fabric tent 面板缝 variant 与饱和保护；无直引单测（传递导入无直测，标注见 catalog/test-coverage.md）
- systems/tech-detail-system @approx 来源2026-12-16高密度科技细节深挖 PCB布线117网/10.4m角度全0-45-90/keepout零穿越/连通0.991/Micro覆盖0.255,单测tests/tech-detail.test.mjs,预览图在包外证据归档 astra-theory-kb/evidence-archive/worldforge-package/（tech-detail-preview.png、tech-detail-pcb-closeup.png，2026-12-17 移出包，包内 0 图）,独立评审待定
- systems/tissue-system @approx 来源2026-12-16生物组织深挖(spec/biological-assets.md §13) SSS透光/皮肤血色双参数/毛流场双层毛/羽毛结构色/鳞片叠瓦生成件,单测tests/tissue.test.mjs,验证场景四联截图亲眼核图,独立评审待定

- detail/geometry-kernels @bound 来源GAMES102深学(PPT29文件约1750页/作业hw1-10对照/Utopia DX12原理不可跑) B样条单位分解<1e-10/球曲率K0.2506对真值0.25/Taubin体积+0.93%vs拉普拉斯-15.7%/smooth-min梯度跳变39倍/等值面O(h²)/QEM位置版,单测tests/geometry-kernels.test.mjs;未通项中参数化/CVT/ARAP已由detail/sparse-solver解锁
- forms/sdf-form @bound 来源2026-12-17理论-实践循环R3(spec/geometry-theory.md §10杠杆②) 基元DSL(球/胶囊/锥台/圆角盒/椭球/圆环+per-prim k/sub)+边缓存MT水密提取+场梯度法向+场曲率审计(MT网格曲率球面鞍部33%噪声禁用)+QEM渐进LOD;四足配方24基元交界梯度跳变0.067vs硬0.841rad、鞍部35%vs15.5%、res112 77.5K面QEM25%压回19K、薄特征r≥1.8h、k可用带主体半径14-28%,单测tests/sdf-form.test.mjs,实渲包外研究目录 astra-theory-kb/validation/worldforge-systems/loop-r3-*拼装对照;规格§12
- detail/sparse-solver @bound 来源2026-12-17理论-实践循环R2(GAMES102§10杠杆①落地) CSR+CG/PCG(Poisson32 CG112/Jacobi112零增益/SSOR76/IC0 40;对角缩放病态CG2900/Jacobi114/IC0 41)+Tutte参数化(半球σ中位1.017对uniform1.625,flips0)+CVT Lloyd精确胞腔(能量-50.8%单调,面积CV0.077)+ARAP-lite(刚性误差1.4e-11,弯曲边长偏差中位0.43%对拉普拉斯编辑2.68%),单测tests/sparse-solver.test.mjs;规格spec/geometry-theory.md §11
- detail/pipeline-kernels @bound 来源GAMES106深学(PPT13/13·596页/HW0-5对照/homework0 lavapipe真跑出图覆盖率50.0%) 保属性QEM UV偏差0.0071vs仅位置1.31/mip能量守恒1e-6/BC1平滑33.6dB/排序切换-68%/frame graph alias208→168MB,单测tests/pipeline-kernels.test.mjs
- detail/color-kernels @bound 色彩管理纯函数核(原色矩阵互转sRGB/P3/Rec2020/ACEScg、sRGB/PQ/HLG编解码、色域判定、ΔE2000 Sharma锚定,往返误差<1e-4,单测tests/color-kernels.test.mjs;规格spec/color-management.md)
- detail/render-kernels @bound 来源GAMES101+202深学(PPT101 22/22·1197页/202 14/14·638页/作业15/15/C++最小工程逐像素一致/202 hw0 SwiftShader出图) 白炉单散射0.307→补偿1.0006/split-sum差~1e-5/SH重建~3e-6/PCF顺序0.5vs1/TAA方差0.25→0.00069/specular AA积分1.0001,单测tests/render-kernels.test.mjs;LTC/GTAO/TAA本体生成件未做
- detail/engine-kernels @bound 来源GAMES104深学(PPT22/22下载01-11/13提取/Piccolo源码对照用户决定不编译) BVH与暴力逐项一致SAH少19%(均匀分布不恒胜)/LOD9.353px解析/脏传播计数精确/固定步长三帧率逐位一致/空间哈希17.8vs2000,单测tests/engine-kernels.test.mjs;C/D板块未通见spec/engine-architecture.md
- systems/specular-aa @approx 来源2026-12-17 GAMES202深学落地 法线方差→粗糙度(Toksvig/LEAN式,与render-kernels公式逐值一致/D积分1.0001不造能),onBeforeCompile串联注入+bypass,单测tests/specular-aa.test.mjs,实渲微移闪烁25.2%→14.5%,独立评审待定
- systems/lod-system @approx 来源2026-12-17 P0性能分档 屏占比/距离LOD+迟滞+场景分档apply,单测tests/lod-system.test.mjs,运行时LOD只救实例型场景(古镇合并型切不动draw)
- systems/scene-merge @approx 来源2026-12-17古镇draw进档 场景级静态合并(材质签名分桶+bake顶点色跨栋合并,emissive/贴图/透明/实例语义分桶或跳过审计,restore可逆),单测tests/scene-merge.test.mjs,古镇low draw217→36进mobile-low档(measured,SwiftShader);2026-12-18盲评升级摘未盲评成分(合并前后不可辨,见spec/evidence-ledger.md §9)
- systems/exact-loop @approx 来源2026-12-17 Codevember30日提炼 螺旋/自相似/年龄生命周期/烘焙容差打包/onset场/焦散解析,单测tests/exact-loop.test.mjs,规格spec/codevember-mechanisms.md
- systems/motion-system @approx 来源2026-12-17 P2动态 循环相位/弹簧/风场联动/视差/镜头路径/涟漪/帧序列指标,单测tests/motion-system.test.mjs,接缝比1.419对负对照4.250
- systems/taa-system @approx 来源2026-12-17 GAMES202深学落地 Halton(2,3)jitter+深度重投影(历史alpha存深度拒绝/motion接口预留)+方差钳制resolve,HDR域累积替代RenderPass/FXAA关/MSAA二选一,单测tests/taa-system.test.mjs,实渲微移闪烁→8.6%/平移方差低于SSAA地板/静止PSNR26.5dB,独立评审待定
- systems/csm-system @approx 来源2026-12-17 GAMES202深学落地 CSM三级联practical分割λ0.8+稳定包围球拟合+texel snapping+逐级bias标定,单测tests/csm-system.test.mjs,实渲100m街景近级texel1.02cm(单图5.86cm)/远景影2.33%vs紧框0%/平移抖动max0.36px/fade差分0%,与PCSS二选一(理由见csm-system.md),独立评审待定
- systems/ltc-system @approx 来源2026-12-17 GAMES202深学落地 RectAreaLight包装(强制LUT init/预设/通量与等效点光分账)+探针盒投影(整段替换envmap chunk,自带varying)+余弦瓣边积分CPU真值(vs MC差<0.005),单测tests/ltc-system.test.mjs,实渲高光拉长比1.88vs点光1.05/盒投影质心移2.7px,独立评审待定
- systems/gtao-system @approx 来源2026-12-17 GAMES202深学落地 地平线角遮蔽(解析0.5sin²h)+bent normal+多反弹染色,半分辨率+双边上采样,post链ao:'gtao'替代SSAO(旧保留bypass),单测tests/gtao-system.test.mjs,实渲墙角vis0.57vs中心1.0/探针同开meanLum-3.7%/地板墙根vis0.94偏弱如实,独立评审待定
- systems/ssr-system @approx 来源2026-12-17 GAMES202深学落地 深度步进求交(厚度窗随步长自适应+jitter打散条带)+粗糙度预通道掩码+mip模糊+IBL回退链(关回退拉伸实证),post链ssr默认关,单测tests/ssr-system.test.mjs,实渲倒影饱和占比0→13.5%/视差质心同号/高粗糙差分0,独立评审待定
- systems/ssgi-system @approx 来源2026-12-17 GAMES202深学落地 地平线切片近场反弹(遮蔽方向即反弹方向)+能量重分配合成(均匀场不变)+探针分账probeStrengthScale,半分辨率时域累积+双边上采样,post链ssgi默认关,单测tests/ssgi-system.test.mjs,实渲红墙白片R/B0.974→1.001/meanLum+0.9%,独立评审待定
- systems/material-identity @approx 来源2026-12-17 rerun11方向①材质身份生成件 纯函数像素场三图同源(冰墙分带+块心光池/裂纹emissive局部化、雪glint、月海+terminator)+玻璃真透射(transmission+thickness随半径+attenuation体积吸收+Abbe色散三通道采样+亮度守卫T≥0.55)+嵌套透射纪律(alpha透射率导出+关深度写+FrontSide),单测tests/material-identity.test.mjs;配对盲评ice 3.7→3.7平/glass 3.6→3.4输,两变体不叠终版,规格spec/transparent-media.md末节
- detail/jellyfish @approx 水母组合范例(参数曲面伞+器官shader+Fresnel+ribbon触须,abyss单题tuned;通用机制已提炼organic-surface/branch-curve/thickness-volume,本件保留作范例不强化)；无直引单测（标注见 catalog/test-coverage.md）
- detail/sat-lum @bound 来源2026-12-17 rerun11方向③饱和×亮度联动标定 hiSat两条路通道比k=0.081/均匀增益反解g=(1-k)/(mx-k·mn)/satLumBoost gain+crush同轮/satLumVerdict三判定/三场景起始档(HDR域gain1.3-1.5穿ACES),单测tests/sat-lum.test.mjs;两题数值COUPLED(glass hiSat.024→.108且meanL反超、pelican hiSat 3.1×)但配对盲评glass 3.6→3.4输/pelican 4.3→4.3平,不叠终版,规格spec/color-and-light.md §12
- systems/organic-surface @approx 来源2026-12-17水母专项通用化提炼(spec/object-analysis.md范例) 薄膜曲面membrane(花瓣/布料/翅膀)+扭转褶皱ruffle(花边/裙摆/海藻)+周期形变deform(生物/植物/软体,周期闭合CPU/GLSL同公式),起始档范围公式随span缩放,单测tests/organic-generators.test.mjs(含本件段),跨题视觉UNVERIFIED
- systems/branch-curve @approx 来源2026-12-17水母专项通用化提炼 分支网络branchNetwork段表图+Murray标度(叶脉/血管/珊瑚)+柔性曲线flexibleCurve平行移动标架管/带合并(毛发/藤蔓/丝带),复用forms/kit rng,单测同上含本件段,跨题视觉UNVERIFIED
- systems/thickness-volume @approx 来源2026-12-17水母专项通用化提炼 厚度透射thickness(玉/树脂/冰/蜡/蜂蜜,亮度守卫)+体积slab层叠volume(森林/云雾/舞台,24层totalAlpha cloud0.72/canopy0.91),复用systems/transparent-system Beer/Fresnel核,单测同上含本件段,跨题视觉UNVERIFIED
- systems/diagnostic-views @approx 来源2026-12-17诊断模式+信息保留关(spec/diagnostic-views.md+object-analysis §4关4) 十模式01轮廓02灰模03法线04深度05基础色06仅直接光07仅镜面08仅透射09无辉光10最终,override式材质替换+uDiagMode约定注入(shader精确/标准材质近似隔离)+userData.diag bloom标记+GLSL片段导出+保留判定/丢失定位纯函数核,单测tests/diagnostic-views.test.mjs,玻璃琴+机械花园两场景实渲闭环(ledger §8.6/§8.7),真GPU/bloom本体UNVERIFIED

- systems/surface-quality @approx 来源2026-12-17 ABYSS Material Grey硬折线诊断 六项曲面质量审计(纯几何零依赖,BufferGeometry-like/普通数组)+热力顶点色+apply/restore,单测tests/surface-quality.test.mjs(合成几何),阈值tuned未跨题标定,实渲热力定位UNVERIFIED

- systems/cloth-system @approx PARTIAL 来源2026-12-17覆盖缺口补齐C(spec/coverage-gaps.md §1) verlet/XPBD距离约束(结构/剪切/弯曲)+钉扎/风/重力确定性步进+几何更新接口,单测tests/coverage-gaps.test.mjs布料段,已实渲标定2026-12-17(§5);2026-12-18盲评升级摘未盲评成分(无自碰撞边界保留,见spec/evidence-ledger.md §9)
- forms/fish @approx PARTIAL 来源2026-12-17覆盖缺口补齐C(spec/coverage-gaps.md §2) 鱼/鳐剖面放样+叉尾鳍+行波摆动+boids-lite群游,单测同上海洋生物段,已实渲标定2026-12-17(§5)/未独立盲评
- systems/dune-dust @approx PARTIAL 来源2026-12-17覆盖缺口补齐C(spec/coverage-gaps.md §3) 沙丘非对称剖面高度场(迎风约14°/背风约30°审计)+蜿蜒脊线+尘墙粒子/slab近似,单测同上沙丘尘墙段,已实渲标定2026-12-17(§5);2026-12-18盲评不摘,天空竖直硬缝缺陷登记待修(见spec/evidence-ledger.md §9)
- systems/weather-system @approx PARTIAL 来源2026-12-17 AllWeatherJS(MIT,commit 4876307)公开文档原理吸收原创重写(spec/weather-system.md) 天气状态机八预设六通道+历史通道非对称tau+太阳几何+降水接触/雾团/闪电五层+锋面采样+云影高度雾GLSL,单测tests/weather-system.test.mjs,实渲validation/weather-20261217(未随包)八状态对照,未独立盲评
- forms/factory @approx PARTIAL 来源2026-12-17覆盖缺口补齐C(spec/coverage-gaps.md §4) 锯齿屋顶/桁架/锥台烟囱/正交管道模数组装(复用forms/kit merge),单测同上工业厂房段,已实渲标定2026-12-17(§5);2026-12-18盲评升级摘未盲评成分(磨损场/室内边界保留,见spec/evidence-ledger.md §9)

- systems/volumetric-cloud @approx PARTIAL 来源2026-12-18深实现(Schneider/Hillaire体积云公开原理原创重写) 单层slab密度场(coverage remap/高度梯度/侵蚀)+Beer-Lambert积分/多重散射八度/双瓣HG/powder+半分辨率时序重投影,CPU/GLSL同公式,单测tests/volumetric-cloud.test.mjs,实渲validation/deep-impl-20261218/cloud-ocean(未随包),未独立盲评,无云影投射/大气LUT
- systems/ocean-gpu @approx PARTIAL 来源2026-12-18深实现(ocean-system CPU IFFT的WebGL2 fragment ping-pong蝶形移植,谱/级联/乘子/泡沫/Jerlov复用纯函数) 演化+蝶形+合并+泡沫历史管线/泡沫两段自动标定,单测tests/ocean-gpu.test.mjs,实渲validation/deep-impl-20261218/cloud-ocean(未随包),未独立盲评,海面着色简化版
- systems/swash-system @approx PARTIAL 来源2026-12-18 Zicore/swash(MIT)原理吸收原创重写(spec/swash-system.md) 浅水面水深干湿/松弛带双涌浪/泡沫输运/沙Culmann滑塌/MPM输沙/体积工具,单测tests/swash-system.test.mjs,实渲validation/swash-20261218(未随包),未独立盲评,CPU参考非GPU实时
- systems/swash-detail @approx PARTIAL 来源2026-12-18 swash深入轮原创重写(spec/swash-system.md §10) 前锋面重建滚筒/detail bank双记账/transit在途沙账本/石周冲刷/rills冲沟,单测tests/swash-detail.test.mjs,实渲validation/swash-deep-20261218/detail(未随包),未独立盲评
- systems/swash-foam-sea @approx PARTIAL 来源2026-12-18 swash深入轮原创重写(spec/swash-system.md §11) 泡沫双相位lace+KM气泡光学+Monahan标定/缓坡远海场Berkhoff稳态复振幅单向嵌套,单测tests/swash-foam-sea.test.mjs,实渲validation/swash-deep-20261218/foam-sea(未随包),512m全域未实测,未独立盲评
- systems/swash-audio @approx PARTIAL 来源2026-12-18 swash深入轮原创重写(spec/swash-system.md §9) 8扇区能量探针+离散事件/六频带噪声颗粒双耳合成/标定量测,单测tests/swash-audio.test.mjs,量测validation/swash-deep-20261218/audio(未随包),听感UNVERIFIED
- systems/der-rod @approx PARTIAL 来源2026-12-18规格级深入(spec/codevember-mechanisms.md #4,PolyForm Noncommercial只学机制原创实现) 离散弹性杆三能量/AD精确梯度/XPBD投影松弛/L-BFGS,单测tests/der-rod.test.mjs,实渲validation/deep-impl-20261218/codevember(未随包),未独立盲评,无自接触摩擦
- systems/membrane-topology @approx PARTIAL 来源2026-12-18规格级深入(spec/codevember-mechanisms.md #9,同上纪律) 膜融合切帽缝合/边翻转/Helfrich能量/体积投影松弛/拓扑验收,单测tests/membrane-topology.test.mjs,实渲validation/deep-impl-20261218/codevember(未随包),未独立盲评,无裂变逆手术
- systems/portal-gates @approx PARTIAL 来源2026-12-18规格级深入(spec/codevember-mechanisms.md #15/#29,同上纪律) 奇偶时段门+状态变换门+CPU参考光追三模式,单测tests/portal-gates.test.mjs,实渲validation/deep-impl-20261218/codevember(未随包),未独立盲评,平面孔径/门框阴影未耦合

- systems/morphology @approx PARTIAL 来源2026-12-18外部分析解析基元系统偏差落地(spec/structure-generation.md) morphology三级层级+五类relationships(附着精确/厚度连续/曲率连续仰角插值/空间分离保序松弛/共享流场相位)+CV非均匀采样(相关角距-宽度,0=规则解析版)+删结构(salience/random,后代随删,删除账),单测tests/morphology.test.mjs,花before/after同机位对照validation/morphology-20261218/cross(未随包,CPU软件光栅,真GPU UNVERIFIED),未独立盲评,剂量tuned未标定

- systems/lighting2d @bound 来源2026-12-18 MAGE 2D光照研究v1.0蒸馏(spec/lighting-2d.md,11方案原理吸收原创实现,Laigter GPL/Unity/RC·HRC参考只学原理) 纯JS CPU oracle无THREE依赖:高度法线三核归一化+alpha距离剖面法线(圆剖面正则化)+RNM融合+法线逆转置变换+EDT精确/JFA近似对照+直接光衰减方向分账(Blinn/GGX两档)+面积光解析可见率+Tier0-3可见性原语+fluence(C,T)合并代数+RC布局/HRC内存下界估算+light list/layer分批/cache key,单测tests/lighting2d.test.mjs,视觉帧+bypass在包外research/mage-2d-lighting(未随包,CPU软件渲染),第二轮CPU深入:RC传输(remarch-occlusion漏光均值降至bilinear约1/3峰值不归零)+一跳bounce红墙泛红+wedge解析区间并集/antumbra/圆盘弦积分+RecipeGraph DAG dirty/cache+deferred MRT CPU对照(不透明等价/透明丢层量化)+held-out五材质移动光三帧(包外round2/),GPU传输/HRC/凹caster凸分解PARTIAL,MAGE审计/真机BLOCKED,未独立盲评

- systems/locomotion-system @approx PARTIAL 来源2026-12-19 Astra Worlds画廊96投稿提炼(spec/astra-gallery-mechanisms.md §2;作品无许可证,只学机制、原创实现) 角色与载具控制纯函数核:跳跃缓冲/土狼时间/松键截断/坡沿起跳/着陆判分/倒立摆/自行车模型漂移/多圆盘车体/弧长路面空间赛车/载具模式表/钢丝垂度/游泳/行星空中方程/飞盘进动,单测tests/locomotion-system.test.mjs,未实渲验证,未独立评审
- systems/nav-system @approx PARTIAL 来源2026-12-19 同上(§3) 导航感知群体核:距离场/流场/视线抄近路/车道流/领路角色/刷怪表/波次缩放/噪声感知/遮挡截止/纯追踪/曲率限速/视野外回收,单测tests/nav-system.test.mjs,未实渲验证,未独立评审
- systems/audio-scape @approx PARTIAL 来源2026-12-19 同上(§4) 程序化音景核:噪声/biquad/环境床/垫底/分音钟声/共振峰嗓音/引擎音/按材质脚步/街谷混响IR/双耳/遮挡/通道×预设混音表/ASCII记谱,与systems/swash-audio分工(彼为冲流模拟驱动),单测tests/audio-scape.test.mjs,未实渲验证,未独立评审,只有信号统计证据、无听测,听感UNVERIFIED
- systems/quality-governor @approx PARTIAL 来源2026-12-19 同上(§5) 运行时自适应画质核:像素预算/非对称调速governor/低配判定与worker数/省流不预载/空闲跳帧,单测tests/quality-governor.test.mjs,未实渲验证,未独立评审,阈值为起始带、无真机数据
- systems/camera-feel @approx PARTIAL 来源2026-12-19 同上(§6) 镜头手感与取景核:姿态三通道跟随/路样条前瞻/高度场防穿地/地形前馈取景/宽高比FOV/负空间取景/OBB净空/导演窗口,单测tests/camera-feel.test.mjs,取景子集已实渲,未独立评审
- systems/stylize-system @approx PARTIAL 来源2026-12-19 同上(§7) 风格化NPR链:Oklab往返/明度色度分离量化+抖动/高度色带/toon阶梯/阴影色偏/深度边缘/笔触/边光,单测tests/stylize-system.test.mjs,已实渲标定,未独立评审
- detail/leg-locomotion @approx PARTIAL 来源2026-12-19 同上(§2) 步态执行层:位移驱动相位/足端轨迹/六足与二足相位表/二连杆IK/相位钟与包络/刚性摆动/滑步比/人群相位,四足相位表仍detail/animal-gait,单测tests/leg-locomotion.test.mjs,步态姿态子集已实渲,未独立评审
- detail/delivery-kernels @approx PARTIAL 来源2026-12-19 同上(§8) 世界包交付核:分块清单/加载状态机/失败阶梯/房间码/URL状态往返/路距量化回放+哈希/降级链/fact表校验/阶段文案,单测tests/delivery-kernels.test.mjs,未实渲验证,未独立评审
- detail/software-raster @approx PARTIAL 来源2026-12-19 同上(§8) 软件光栅器:透视校正三角光栅/z-buffer/近平面裁剪/纹理采样/深度排序广告牌/雾,降级链末档兼Node确定性参考图oracle,单测tests/software-raster.test.mjs,已作渲染器实渲标定,未独立评审,oracle未与GPU交叉验证
- detail/gameplay-kernels @approx PARTIAL 来源2026-12-19 同上(§9) 玩法数值核:反爆发软装甲/双环充能/时机条/稀有度门/AoE紧迫度/太阳阴影多边形/输入位掩码,单测tests/gameplay-kernels.test.mjs,未实渲验证,未独立评审
- detail/replay-harness @approx PARTIAL 来源2026-12-19 多轮打磨第1轮C组验证缺口补强(规格spec/astra-gallery-mechanisms.md §15 第5项) 输入回放验证核:事件表录制/序列化往返/固定步落步回放任意step/规范化状态哈希序列/两次一致判定+首分歧步定位/闭包藏状态假确定性拦截,含locomotion jumperStep真实回放演示,单测tests/replay-harness.test.mjs,只补验证手段不摘十件PARTIAL,真机/听感/GPU仍UNVERIFIED

- systems/flower-organ @approx PARTIAL 来源2026-12-19 jeantimex/camellia(MIT)机制提炼原创实现(spec/camellia-mechanisms.md) 参数化瓣面半径门控/共享喉部/free释放/层归一化+sheet采样+多层落座+接触压平+黄金角,单测tests/camellia-kernels.test.mjs,held-out木槿实渲包外validation/camellia-20261219,未独立评审,真GPU UNVERIFIED
- detail/ray-bvh @approx PARTIAL 来源同上 无栈BVH DFS skip-index/叶<=3/中点分割+CPU遍历oracle与暴力全等单测,单测tests/camellia-kernels.test.mjs,held-out实渲包外validation/camellia-20261219,未独立评审,真GPU UNVERIFIED
- detail/caustic-grid @approx PARTIAL 来源同上 焦散能量网格deposit定点/高斯核查表守恒/失效键/直射焦散分账,单测tests/camellia-kernels.test.mjs,held-out实渲包外validation/camellia-20261219,未独立评审,真GPU UNVERIFIED
- detail/thin-sheet @approx PARTIAL 来源同上 薄片散射/shadow-through多层/介质状态机/解析薄壳出口/owner栅格+接缝BFS+同瓣传播颜色置信度解耦,单测tests/camellia-kernels.test.mjs,held-out实渲包外validation/camellia-20261219,未独立评审,真GPU UNVERIFIED

- detail/portal-render @approx PARTIAL 来源2026-12-19 felixpy/vitrine(MIT)机制评估原创实现(spec/vitrine-mechanisms.md) 光栅离轴portal纯核:虚拟相机变换/斜切近平面(NDC端点推广)/双面剔除/穿越状态变换迟滞/递归预算,单测tests/vitrine-kernels.test.mjs,held-out示意包外validation/vitrine-20261219(CPU实渲三列单人自评),未独立评审,真GPU UNVERIFIED
- detail/planar-reflection @approx PARTIAL 来源同上 平面反射纯核:反射矩阵/湿润度驱动mip/坡度扰动UV/Fresnel/图层代理契约/RT预算,单测tests/vitrine-kernels.test.mjs,held-out示意包外validation/vitrine-20261219,未独立评审,真GPU UNVERIFIED
- detail/slope-moments @approx PARTIAL 来源同上 斜率矩过滤:矩存储/mip合并保方差/rEff/物理单位bump解析check,单测tests/vitrine-kernels.test.mjs,held-out示意包外validation/vitrine-20261219,k未标定,未独立评审,真GPU UNVERIFIED
- detail/comparison-gate @approx PARTIAL 来源同上 受控比较:change/drift分离/INCONCLUSIVE判读/control隔离/pulse恢复/观察契约校验,单测tests/vitrine-kernels.test.mjs,held-out示意包外validation/vitrine-20261219,未独立评审,真GPU UNVERIFIED
- detail/flight-dynamics @approx PARTIAL 来源同上 飞行辅助:协调转弯/滚转双限幅阻尼/authority ramp/襟翼包线/失速上抬/自动驾驶,单测tests/vitrine-kernels.test.mjs,held-out示意包外validation/vitrine-20261219,未独立评审,真GPU UNVERIFIED

- detail/production-governor @approx PARTIAL 来源2026-12-20 卡兹克圆明园工作流帖思路提炼原创实现(spec/production-governance.md,X直达被拦经公开转载核对,作者自述数字不作定数) 生产期资源治理纯核:并发分波(峰值/reserve/超顶标记)/资产引用去重(hash合并防误合并)/中间文件回收(source/final/引用永不删)/渲染阶梯估价/缺帧区间/增长审计(intercept-warn)/实例化内存模型,单测tests/production-governor.test.mjs,held-out海港夜市模拟包外validation/khazix-20261220,未真机生产,未独立评审

## 已退役（archive/，不路由，原文与分数）

- archive/materials/presets/metal @bound 来源cand/material-hero 材质4.0(金属4.2)
- archive/materials/presets/glass @bound 来源cand/material-hero 玻璃3.8
- archive/materials/presets/wood @approx 来源cand/material-hero 木3.2(绑定项)
- archive/materials/presets/stone @approx 来源cand/material-hero+mat2/kyoto 石3.2/kyoto材质3.5
- archive/materials/presets/vegetation @approx 来源mat2/kyoto-bamboo 材质3.5首达
- archive/materials/presets/grass-tuft @approx 来源mat2/sahara+mat3 材质3.0;mat3几何化自评3.4未评审
- archive/helpers/three-light @bound 来源cand/material-hero+light-material.md 光色venice-A 4.0
- 退役理由与替代件见 archive/README.md（2026-12-17）。
