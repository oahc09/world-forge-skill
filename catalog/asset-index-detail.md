# 资产逐件详情（asset-index 详情）

catalog/asset-index.md 只保留路由行：题材词/症状、精确度标签、
PARTIAL 与主推/降格/边界。本文件保留逐件的机制构成、规格指针、
单测指针、实渲与评审状态、来源与已知缺陷。机制以所指 spec/
为准；改某件的机制/状态时同步改索引路由行与本文件对应行，
新增/改名生成件两处同加。断言数与单测项数是记录当时的数，
引用时运行得数，不当现行定数。

PARTIAL 三格：测:X（=tests/X.test.mjs）、实渲等级（未实渲/子集
已实渲带限定/已实渲标定/held-out 实渲·示意·模拟带包外路径，
示意与模拟不写成实渲）、评审格；真机/听感/GPU 另标
UNVERIFIED/BLOCKED。升格不等于摘 PARTIAL。子集矩阵见
catalog/test-coverage.md §3。

## 逐件详情

### 材质与表面

- materials/material-router @approx — 材质不匹配/平色块面/不知用什么材质/金属青铜铬铜/木屏风长椅/配角太饱和抢hero：44类匹配（matchMaterial+makeMaterial+tileMeters 标定+visibilityAudit）；染色发暗 opts.targetColor（旧 color 是乘子）/desaturate/saturationAudit；金属反射配 filament-system/lighting makeEnvIBL
- materials/nature @approx — 自然10类（天空/草/冰/雪/水/叶/沙/泥/石/木）程序化场，同源派生三图+AO
- materials/built @approx — 建筑12类（墙/砖/瓦/混凝土/沥青/大理石/金属/锈/玻璃/塑料/橡胶/陶瓷）同上，含 tile variant 与 metal F0 色表
- materials/organic @approx — 有机10类（织物/皮肤/毛发/兽毛/皮革/纸/羽毛/骨/贝壳/蜡玉）同上，含 tent 面板缝 variant 与饱和保护
- materials/extended @approx — 宝石/碳纤维/车漆/眼睛/牙齿/指甲/果皮/油膜/肥皂泡/丝绸/天鹅绒/牛仔扩展 12 类+SSS五预设+分层风化 layeredWeathering+背光透射 translucencyTerm（2026-12-22 PBR全覆盖，Filament参数口径）；测:material-extended
- detail/filament-brdf @bound — BRDF能量账/白炉超能/扩展瓣分账(sheen/clearcoat方向反照率LUT双程衰减)：Filament模型族纯核（GGX/Smith相关/Kelemen清漆/Charlie绒面/aniso GGX/wrap SSS/薄膜Airy/Cauchy色散/Beer/Burley剖面/毛发双带）+evaluateFilamentBRDF+furnaceIntegral方向反照率积分（spec/material-extensions §9）；测:filament-brdf
- detail/openpbr @bound PARTIAL — 材质跨引擎对不上/粉体掠射平/金属边缘过亮/有色清漆不染色/清漆下变暗/薄壁纸叶透光：OpenPBR 补瓣纯核（EON 粗糙漫反射/F82 金属边缘/coat 吸收+变暗+粗糙化+TIR 修正/specular_weight IOR 调制/SSS·透射体积系数/Abbe 色散/薄壁/层权重树/Filament 双向转换带 lossy 清单，spec/openpbr-mechanisms，ASWF 规范只读原创实现）；测:openpbr 22项/未实渲未独立评审
- systems/pbr-texture @bound — 法线/粗糙度/AO贴图/材质发平：高度场→三图，替 bumpMap=彩色 map
- systems/filament-system @bound — 材质发暗/漏光/曝光随手/金属色假：f0 查表+specAO/horizon+EV 标定+白炉
- systems/transparent-system @approx — 玻璃/穹顶/瓶/杯/棱镜/宝石/冰/透镜/透明：真透射 16 预设+壁厚器皿/液体多层+棱镜光谱扇+焦散光池+条光
- systems/material-identity @approx — 冰墙/雪/月材质身份+嵌套器皿真透射：三图同源身份场+嵌套透射纪律+亮度守卫（spec/transparent-media 末节）；盲评 ice 平/glass 输，不叠终版
- systems/thickness-volume @approx — 玉石/树脂/冰片/蜡/蜂蜜厚度透射（厚度场+Beer+亮度守卫；玻璃器皿仍 transparent-system）；森林冠层/云雾/舞台光雾体积介质 volume（密度场+slab 层叠，单层 alpha≤0.22；离散粒子仍 particle-system）
- systems/building-material-system @approx — 建筑材质：挂板/灰泥/砖/瓦/木构/石基/窗棂 glassWindow/金属/墙根积尘/树冠，tile 标定；形体 forms/building
- systems/tech-detail-system @approx — PCB/主板/走线/芯片/机箱/面板刻字/线缆/散热鳍片/科技细节：布线/引脚/刻字/线缆/鳍片五链审计，densityPlan
- systems/tissue-system @approx — 皮肤塑料/耳不透光/无血色/毛发钢丝刷/羽毛不变色/鳞片瓷砖：SSS+背光透射/黑色素×血红蛋白/毛流场/羽序+iridescence/叠瓦鳞片（spec/biological-assets §13）
- detail/pattern-texture @bound — 锦鲤斑纹/鱼鳞/樱瓣/羽纹：baseColor 花纹层；测:pattern-texture（直引锁定 fbm 归一已知缺陷现状，黑占 67–91% 未修，见 spec/detail-polish R2）
- detail/uv-pole @bound — 球面贴图极点挤压/接缝：藏面/立方体 UV/三平面
- detail/material-effects @bound PARTIAL — 敌人消失无边/轮廓不亮/快速外观预览/水流条纹跳变/岩石 UV 拉伸/油膜无彩：溶解切除+存活侧边/菲涅尔边光/MatCap 程序捕获/流向双相位/三平面采样/薄膜干涉六纯核+declare 审计（spec/gamedev-material-mechanisms，csdjk/GameDev-AI MIT 只学机制原创实现）；测:material-effects 16项/实渲 validation/gamedev-material-20261221/未独立评审;2026-12-22深挖:NaN fail-closed+薄膜改Airy物理反射率(旧sin²归一通道和峰值2.89违能量账)+溶解t=1端点+rim补depthTest
- detail/gem-polish @exact PARTIAL — 原石研磨:物体空间四账场+粗/细双工具门控+过磨heat预警永久云双账鉴定+引导质心转位+星光/猫眼/变彩/条纹光学核+图鉴宝石箱锁定账(spec/gem-polish-mechanisms,frontiergamesひとつぶ介绍文只读原创);测:gem-polish 10项/未实渲
- detail/watercraft @approx PARTIAL — 水上摩托:喷射转向(无油门不转向)+滑行抬升吃水+波面腾空弹道+特技账(整圈对齐才计分)+点按跳长按加速消歧+水花发射账+三模式检查点计圈漂浮物散布(spec/blue-velocity-mechanisms,bluevelocity介绍文只读原创);测:watercraft 10项/未实渲
- detail/gaussian-splat @exact PARTIAL — 3DGS资产提取与渲染核:格式嗅探(magic优先,gzip/zip只算候选)+PLY头审计(激活前值账)+.splat32B解析编码往返+资产审计(bbox/退化/不可见)+协方差RSS^T+EWA投影J W Sigma W^T J^T+0.3低通+深度排序并列下标裁决+tile排序键+前到后合成早停+look切换判定/.spz资产族账/原子切换计划(spec/gaussian-splat-mechanisms,公开规范原创;浏览器实测look换.spz资产);测:gaussian-splat 13项/未实渲
- detail/era-genre @exact PARTIAL — checkpoint进化/年代×类型/嵌套材质/活城市/过度自检(spec/opus56-list-mechanisms);测:era-genre 5项
- detail/opus56-skill @bound PARTIAL — 环境能力清单/效果驱动仿真派生/动效范例锚定/品牌规格审计/体感倾斜输入+降级链/风格即玩法领地账/MCP管线账/提示词溯源分级/子智能体分工契约(spec/opus56-list-mechanisms,boss_leo榜单长文只学机制原创);测:opus56-skill 11项/未实渲
- detail/asset-library @exact PARTIAL — 外部资产库接入:许可逐件判定CC0/BY/NC/ND/SA未知block+清单审计hash版本依赖闭包仿真缓存帧账+预组装展开叶子三角预算+材质配额最大余数+入场归一尺度疑错(spec/asset-library-mechanisms,Charge库CC0介绍文只读原创,不下载资产);测:asset-library 10项/未实渲
- detail/aquarium-kernels @bound PARTIAL — 鳍条场/膜退缩/厚度+鳞片叠瓦重叠影+剖面S积分+对角鳍步态+shelter派生+玻璃污垢四通道+烘焙tile账(spec/aquarium-mechanisms,ft-lab/aquarium_tank MIT只读原创);测:aquarium-kernels 9项/未实渲
- detail/assembly-frames @exact PARTIAL — 命名坐标系Frame/bbox方向名/at保留+可执行关节限位耦合扫掠+构造标签u存活丢弃+lay/snap/fill就座+step预算契约/介质可观察声明(spec/sand3d-mechanisms,Sandflow-ai/sand3d Apache-2.0只读学机制原创,不依赖bpy);测:assembly-frames 9项/未实渲
- detail/insect-escort @exact PARTIAL — 异种护送+昆虫运动:三足步态/鞘翅状态机/扑翼滑翔/移动域高度带槽位追赶卡住补救/到家账本/分层通行(spec/tiny-wild-mechanisms,mindblown介绍页只读原创);测:insect-escort 8项/未实渲
- detail/mengto-increment @exact PARTIAL — 地牢连通环数+净空腐蚀审计+种子流/反应表面传导同tick结算/蒙皮审计握把(spec/mengto-increment-mechanisms,MengTo/Skills MIT只读原创);测:mengto-increment 9项/未实渲
- detail/fragile-excavation @exact PARTIAL — 脆弱内嵌物挖掘:冰厚衰减分级损伤/安全力度/断开脱落/露出完成/鉴定价/手势消歧(spec/fragile-excavation-mechanisms,Studio Ziver玩法说明只读原创);测:fragile-excavation 7项/未实渲
- detail/tsubunova-increment @exact PARTIAL — 技能信号路由/武器拖尾历史环/Cast拦截/聚集螺旋(spec/tsubunova-increment-mechanisms,tsubunova MIT只读原创);测:tsubunova-increment 6项/未实渲
- detail/nested-transmission @bound PARTIAL — 嵌套透射盒阵列:变体均衡/壳模糊/三遍序overdraw/软硬对比(spec/terrarium-mechanisms);测:nested-transmission 4项/未实渲
- detail/kite-rider @approx PARTIAL — 风筝耦合:表观风/风窗/升力/绳垂度/蓄力跳/斜坡落地(spec/kitesurf-mechanisms);测:kite-rider 4项/未实渲
- detail/gem-shaping @bound PARTIAL — 目标形塑形:模板贴合欠过削/引导线/四工具/划痕方向(spec/gem-shaping-mechanisms);测:gem-shaping 4项/未实渲
- detail/theme-pack @exact PARTIAL — 双模式主题包:对比矩阵/壁纸分区/SVG安全/桌宠表(spec/theme-pack-mechanisms);测:theme-pack 4项/未实渲
- detail/snow-trail @bound PARTIAL — 雪轨压痕体积守恒+封面保真门(spec/gamedev-increment2-mechanisms);测:snow-trail 3项/未实渲
- detail/fabric-contact @bound PARTIAL — 穿着织物:局部接触投影/撕裂双门/破口种子轮廓/材料-穿着坐标/时步缓存账/表面润湿(spec/silk-shade-mechanisms);测:fabric-contact 7项/未实渲
- detail/motion-factory @bound PARTIAL — 代码与生成模型分工路由/三视图门/入场审计/清理序密度预算/评审环防涨分/跳步声明(spec/motion-factory-mechanisms);测:motion-factory 7项/未实渲
- detail/tactile-patch @approx PARTIAL — 一平方米触感:扫风/拽布/融霜开花/种子涡/面积预算/风声跟手(spec/one-square-metre-mechanisms);测:tactile-patch 6项/未实渲
- detail/cel-fx @approx PARTIAL — 作画风2D特效:コマ打ちツメ/絵去重hold账/洋葱皮相邻絵/时间warp/冲击帧锚定/运动三轴代数/転換覆盖场有界位移保证/セル重ね段取り角色配色(spec/koukani-fx-mechanisms,852wa/koukaniFX Apache-2.0只读原创);测:cel-fx 9项/未实渲
- detail/sculpt-forge @approx PARTIAL — 雕刻:笔刷配方/dab弧长/影响钩子/属性命运账/quad审计/雕刻层/LOD/重拓扑选型/预测笔画/生成器入场(spec/sculpt-forge-mechanisms,islandmed/SculptForge GPL只读原创);测:sculpt-forge 11项/未实渲
- detail/pixel-phase @approx PARTIAL — 像素画表面效果糊/出中间色/雪苔落点不对:内在几何反推+亲和到达场(符号权重)+风遮蔽/足迹投影+描边抬升/悬垂/防直切+调色板守恒+PhaseMap(spec/pixel-phase-mechanisms,kumi0708 MIT只读原创);测:pixel-phase 12项/未实渲
- detail/animating-worlds @approx PARTIAL — 改一处冲掉保留细节/接触靠keyframe/拉镜尺度跳:元素编辑keep哈希+力编排涌现+双时网格+光学相机+对数拉镜+双面折射+纤维/脱离/局部性/复用审计(spec/animating-worlds-mechanisms,OpenAI官方只读原创);测:animating-worlds 10项/未实渲
- detail/vrrt @approx PARTIAL — 光追预算分配/去遮挡滞后/高斯不能重光照:恒定预算整数分配+梯度预检+历史累积+方向分组+高斯代理配对+缓存资格+降噪输入审计(spec/vrrt-mechanisms,uns1k1s MIT只读原创);测:vrrt 10项/未实渲
- detail/any-hair @approx PARTIAL — 发块转groom:引导子发分配/头皮生根清除/发束剖面/束发喉口/卡片预算/XPBD烘焙属性/导出偏差/发旋流向(spec/any-hair-mechanisms,baitouwuya/any-hair Apache-2.0只读原创);测:any-hair 12项/未实渲
- detail/op-nova @approx PARTIAL — AI原生引擎生产账:战斗可解性图/草稿应用门/按类调度失败分级/队列纪律/导出闭包/导入损失/性能对比(spec/op-nova-mechanisms,ZSeven-W/op-nova MIT只读原创);测:op-nova 13项/未实渲
- detail/astra63-atlas @approx PARTIAL — 图谱439例机制:时间状态scrub/溯源账/仿真审计/群集队形/联动选择/投影歧义/充气压溃/参数扫描(spec/astra63-atlas-mechanisms,只读元数据原创);测:astra63-atlas 11项/未实渲
- detail/opus56-atlas @approx PARTIAL — 图谱72例机制:路亚抛投线账咬口公平/镜头甩出主体检测修复/盲盒力矩反推不可辨识/对数尺度梯/观察者感官/物理时间参数化/多米诺事件音乐/莫比乌斯行走/三维标注锚定+人群取暖分级群集/驾驶舱框景/舱段图一致/雪崩前锋/声音导航(spec/opus56-atlas-mechanisms,只读元数据原创;esp32制造登记不做);测:opus56-atlas 20项/未实渲
- detail/tiny-planet @approx PARTIAL — 小行星组装账:参数分账/icosphere计数/气候场/群系覆盖序/相对尺度/道具锚定预算/村庄朝向/晨昏耦合/导出声明/球面飞行(spec/tiny-planet-mechanisms,lasseastrup/Tinyplanet无许可证只读原创);测:tiny-planet 12项/未实渲
- detail/flexora @approx PARTIAL — 针织撕裂:逐列承重/剂量阈值/蠕变脱落/开口保留/股线级联/双层传载/表示选型/弱区/烘焙携带(spec/flexora-mechanisms,recode2025/Flexora只读原创);测:flexora 9项/未实渲
- detail/battleworld @exact PARTIAL — 补丁工坊治理:认领租约/复现门/精确锚定补丁/双轨刷新/能力边界/范围护栏限流/陪玩同意(spec/battleworld-mechanisms,battleworld.io只读原创);测:battleworld 10项
- detail/ca-unity @approx PARTIAL — CA.unity三讲:粒子选型/instancing门/盈亏平衡/法线只烘焙净内存/动画焦散二阶调迟滞(spec/ca-unity-mechanisms,gamemakers.jp报道只读原创);测:ca-unity 9项/未实渲
- detail/lol-vfx @approx PARTIAL — LoL VFX指南:主次分离/判定对齐/重要性分级/明度饱和预算/互补色主导/时间节奏残留/形状噪声拖影(spec/lol-vfx-mechanisms,阅读站只读原创);测:lol-vfx 12项/未实渲
- detail/procedural-mesh @approx PARTIAL — 程序化网格账:属性审计绕序/切线UV/接缝焊接/法线选型/分形预算钳制/空间殖民管道/弯头防翻/参数再生/动画更新路径(spec/procedural-mesh-mechanisms,SiggiG/ProceduralMeshDemos MIT只读原创);测:procedural-mesh 13项/未实渲
- detail/eteru-vfx @approx PARTIAL — Eteru预设目录治理:ID锁/种子回放/三级文档/引用闭包/表面反应矩阵/反应雾双波/导出保真/分母纪律LOD迟滞(spec/eteru-vfx-mechanisms,Apache-2.0只读原创);测:eteru-vfx 8项/未实渲
- detail/foods @approx PARTIAL — 程序化食物状态账:plan/build分离/年代错置门/cook绝对量厚滞后湿法不褐变/age绝对量易腐率/状态向量最未熟部件/pantry共享一菜一draw/挂货环高/空闲纪律(spec/foods-mechanisms,maxliebscher/FoodsJS MIT只读原创);测:foods 9项/未实渲
- detail/lakeside-fireworks @approx PARTIAL — 湖畔像素烟花:像素量化/调色板守恒/弹体生命周期/波场倒影/爆光耦合/小镇分层/终幕预算(spec/lakeside-fireworks-mechanisms,原站空壳题材通则原创);测:lakeside-fireworks 7项/未实渲
- detail/atlas5-polish @approx PARTIAL — 图谱五例三轮打磨审计:贴坡符号/亮面积剂量/post管线/表面约定/贴花排序/飞溅三群/噪声值域/streak轴/徽章化/色相跨度/体积三层/扇缘渐隐(spec/atlas5-polish-mechanisms);测:atlas5-polish 12项/案例实渲亲眼,无独立评审
- detail/nano-code2video @approx PARTIAL — 深挖与评审闭环:深挖分母审计/票据验真同图平票/评审校准禁用/没看三态/发现账本+变差扣噪声/QC计划解释/保护值解锁+保留守卫/等待状态机/省票穷举+密度门选举/估算缩放+用量分账/brief契约/关时逐字节+具名豁免+窄放行(spec/nano-code2video-mechanisms,NVlabs/nanolize Apache-2.0只读深挖原创);测:nano-code2video 12项/未实渲
- detail/nanolize @approx PARTIAL — 重写防火墙与影片验收:四角色防火墙/敲除验证冻结检查/未跑记缺口/通过绑定确切文件/修复有界功能先于压缩/product=video visual-exact-tolerance三档/trace need-set/隐藏值空间/双版本同步拖杆mesh-final/瘦身复用序永不砍(spec/nanolize-mechanisms,NVlabs/nanolize Apache-2.0只读原创);测:nanolize 12项/未实渲
- detail/loop30-polish @approx PARTIAL — 30轮循环打磨:目标锁序/剂量阶梯/keep回滚/逐例地板护栏/统计接近分(spec/loop30-polish-mechanisms);测:loop30-polish 9项/atlas10实跑30轮,无独立评审
- detail/loop10-density @approx PARTIAL — 密度/形体10轮:目标锁序/边缘饱和判定路由form/回滚记账(spec/loop10-density-mechanisms);测:loop10-density 6项/atlas10实跑10轮,无独立评审
- detail/prism-forge @approx PARTIAL — 杯具组装:液体量液面反解/倾斜溢出/预设可比性/焦散预算/标签畸变/依赖烘焙(spec/prism-forge-mechanisms,CGbox介绍文原创);测:prism-forge 10项/未实渲
- detail/world-taste @approx PARTIAL — 品味流程:三旋钮/单方向审计/逐机位参考/固定机位检查分账/slop六类/两轮规则/运动账/交付证明(spec/world-taste-mechanisms,StarKnightt/world-taste MIT只读原创);测:world-taste 9项/未实渲
- detail/neon-river @approx PARTIAL — 无尽夜河:环弯折wrap/解析雾积分/涌光前锋/滑动波片/镜面竖条/路径跟随体/可见性摆放/淡出换位/滴事件耦合(spec/neon-river-mechanisms,iamtechartist/threejs-neon-river MIT只读原创);测:neon-river 9项/未实渲
- detail/surf-tube @approx PARTIAL — Pipeline冲浪:管深倍率二次/危险率指数超线性+落唇追速+期望入账内点最优dwell*=1/hazard+出管才兑现整趟账+尺度压迫指数四档/骑手可读地板+菜单即演示六项审计(spec/pipeline-surf-mechanisms,浏览器实测原创);测:surf-tube 7项/未实渲
- detail/gamedev-catalog @exact PARTIAL — 战争迷雾/纹理绘制/Panini/调色/SDF碰撞:网格LOS+记忆只增敌方不吃记忆/UV笔刷接缝环绕+texel密度/Panini往返恒等/通道混合保中灰+单调曲线+LUT三线性+LGG+白平衡+锐化核审计/SDF球盒环反弹/网格粒子出生+视差闪卡(spec/gamedev-catalog-mechanisms,csdjk/GameDev-AI MIT只读原创);测:gamedev-catalog 6项/未实渲
- detail/shot-elements @bound PARTIAL — 光晕鬼影贴同侧/参数曲面翻转/构建无排程/嵌套介质无色散账/液滴形错/VAT无预算/体积降级无账/转场权重塌/SDF文字糊：光晕轴线鬼影+横条/环结管面平行标架/裁剪扫过错峰/Cauchy+Snell链+Beer+降级阶梯/球冠+Bond+弯月面/VAT布局量化插值/体积透射与TAA预算/转场权重守恒/SDF覆盖+MSDF中值+declare审计（spec/shot-element-mechanisms，用户分镜头对照表原创实现）；测:shot-elements/实渲 validation/shot-elements-20261221/未独立评审
- detail/perceptual-kernels @bound PARTIAL — hero远景打架/循环跳变/虹彩贴渐变/视听不同步：交接权重+预乘合成+weather四通道/单相位时钟+分潮+闭合门/光谱错位+等值带+对数揭示/感知波包+步态逆解+分层快门（spec/perceptual-world-mechanisms，四链接只学机制原创实现）；测:perceptual-kernels/实渲 validation/perceptual-20261221/未独立评审
- detail/pipeline-contracts @bound PARTIAL — 坐标镜像法线全反/诊断散图缺帧无账/优化快而坏/合片单位漂移：基行列式手性+declare审计/拼接板布局完整性+关键帧覆盖/SSIM+双门+瓶颈树/镜头元数据+音画对齐（spec/pipeline-contracts，六技能框架只补真缺口原创实现）；测:pipeline-contracts/实渲 validation/pipeline-contracts-20261221/未独立评审
- detail/smooth-normals @bound — 刻面感/硬边发软：角度加权+折痕角
- detail/surface-relief @bound — 法线无感/塑料面/texel不一：起伏分档+频率三带+密度统一
- detail/detail-audit @bound PARTIAL — 机制齐画面平/平涂大面/接触发飘/色彩硬切：像素审计纯核（边缘密度/微纹理中位/平涂块占比/过渡:硬边比/接触压暗比，主体裁框防负空间误判，spec/detail-polish R31）；测:detail-audit 5项/10例基线 validation/detail-polish-20261222/未独立评审
- detail/water-body @bound — 水面平涂蓝/泡沫牛奶：菲涅尔+Beer 深度+色散波谱（与 water-system 光学核分工）
- detail/water-style @bound PARTIAL — 风格化水无量化/湿边压暗/雨环无定量：色带量化+行进泡沫线+湿面三态+雨环密度+Cox-Munk闪光+water declare门（spec/water-rendering §20）；测:scale-water-color/未独立评审;2026-12-22深挖:色带value越界修+湿面数值连续化+Cox-Munk双分量+declare全字段表
- detail/water-heightfield @bound PARTIAL — 解析波无耦合状态/焦散不同步：波动方程高度场(h/v状态+CFL+边界声明)+冲量/排开体积耦合+微分面积焦散C2.5+Snell/TIR解析折射（spec/water-rendering §21，evanw/webgl-water 机制提炼原创实现）；测:water-heightfield 19项/未独立评审;2026-12-22深挖:边界三态全实现+零均值冲量防净动量漂移+离散能量账+边缘法线斜率修+参数fail-closed
- detail/water-lab @approx PARTIAL — 分层拆解与双求解器账:开关DAG记忆/巡游一步一层/模拟视图分离/双求解器同源镜像/溅水体积/折射偏移/焦散近似声明/泡沫含气/喷雾片到滴/尺度分离/机位对照(spec/water-lab-mechanisms,dxu/water-shader-lab MIT只读原创);测:water-lab 10项/未实渲
- detail/cloth-lab @approx PARTIAL — 垂坠参考工作室账:XPBD子步不变/系带释放/裁切拓扑撤销/透肤denier-Fresnel/morph-SDF同步/多pass对齐/本地导入隐私/棚光隔离(spec/cloth-lab-mechanisms,aronhy/clothlab-3d专有只读README原创);测:cloth-lab 8项/未实渲
- detail/silhouette-anchor @bound PARTIAL — 主体团块/等距齿/散布充数:六类主体各5比例锚点(estimated只记比例)+剪影门(占幅/三级起伏/等距齿/负空间)+语义预算(10语义件散布<=20%)(spec/silhouette-anchor-mechanisms,原创);测:silhouette-anchor 7项/未实渲,held-out剪影盲评未真跑
- detail/stunning-pipeline @approx PARTIAL — 程序化材质平/构图无锚:参考构图+CC0真实PBR/HDRI+盲选判定纯核(blindVerdict/pipelineAudit)(spec/stunning-pipeline-mechanisms,blind3用户盲选3/3);测:stunning-pipeline 5项/样本小单评审非真GPU
- detail/world-director @bound PARTIAL — Ada/Opus机制在包里生成时查不到:六导演意图路由(编辑保全/导演力/乐谱卡点/身份守恒/世界复用/惊艳默认)→必读规格/必组装纯核/declare必填+计划审计fail-closed,复用film-score/stunning-pipeline本体判定(spec/world-director-mechanisms);测:world-director 12项/未实渲
- detail/astra-studio @bound PARTIAL — 规则膨胀/档位乱选/上下文爆/长跑烧钱/静帧骗人:规则审计KEEP/TEST/CUT安全单列+effort阶段路由+上下文悬崖交接+缓存前缀冻结+看片QA五查第二遍停机+persistent准入转向+brief七问(spec/astra-studio-mechanisms,@imryven长文提炼原创);测:astra-studio 9项/未真跑
- detail/skill-eval @bound PARTIAL — 技能自评:规格重复孤儿审计/装载预算对宿主上限/配对增益账/合成题集门/目录分母快照(spec/skill-eval-mechanisms,NVIDIA SkillEvaluator方法原创,Tier2/3未跑);测:skill-eval/未实渲/未独立评审
- detail/frost-shatter @bound PARTIAL — 冰封人物破冰:覆盖序脸最后/壳厚剪影/胸口裂源传播/裂纹分级/碎片守恒/揭示同步/残霜半衰/四态重置(spec/frost-shatter-mechanisms,原站空壳源码未逐行深读按公开描述原创);测:frost-shatter 8项/未实渲
- detail/cozywater @approx PARTIAL — 舒适水:解析碎浪列/携带泡沫图/蕾丝秩场/calm派生/涟漪色散重组/风区强制/CPU-GPU孪生/多水体所有权/岸线一图三用/尾流预算轨迹/偶极patch(spec/cozywater-mechanisms,LeanEntropy/cozywater MIT只读原创;strata/quartz两站BLOCKED登记);测:cozywater 11项/未实渲
- detail/matsynth @approx PARTIAL — 形成过程材质:年龄开裂/沉积层序/节理T交点/语义副产品/栈一致性oracle/谱距分位校准拟合分阶段/整块切面burn-wet/足迹平均近远恒定/雪光学/sun-time间隔/描摹双网/事件脏矩形体积守恒/面板相切填充整数收口/接缝藏暗结分辨率(spec/matsynth-mechanisms,xirtus/Matsynth MPL-2.0只读原创);测:matsynth 16项/未实渲
- detail/stylized-water @approx PARTIAL — 风格化水:look稀疏差分/焦散语义重映射/像素足迹守卫/浮盖清盖/九点波/16tile patch上传/冲击配对/水片应变破裂/深度描边/滑动打断/镜像回退(spec/stylized-water-mechanisms,dxu/wobble-fx MIT只读原创);测:stylized-water 13项/未实渲
- detail/browser-code-evidence @bound PARTIAL — 浏览器加载代码证据:五档越档/分母先行/运行态标记/未授权镜像禁用/分母冲突并列/能力门/变体分母/目标URL(spec/browser-code-evidence-mechanisms);测:browser-code-evidence 8项/未实渲
- detail/residen3d @bound PARTIAL — GPU常驻命令包/workgroup聚合剔除/两阶段HiZ/compute光栅三档/状态拆分/ring回退/计时失效/单源双目标/烟花16分型/sprite导出(spec/residen3d-mechanisms);测:residen3d 10项/未实渲
- detail/vols-gs @approx PARTIAL — 体积SSS有限体积扩散求解/非局部判据/绕数占用归一/面电导/首散射/单散射/菲涅耳透射/传输基/OLAT/分阶段/伴随账(spec/vols-gs-mechanisms);测:vols-gs 11项/未实渲
- detail/clearwater-fish @bound PARTIAL — 鱼类图鉴:分母/三态/分件/出没/分账/重复/可读(spec/clearwater-fish-mechanisms,空壳只核36种7巨型);测:clearwater-fish 7项/未实渲
- detail/night-pool @bound PARTIAL — 夜泳池:暗预算/单源耦合/静水/唇高/反射焦散/加载/夜色(spec/night-pool-mechanisms,空壳只核标题);测:night-pool 7项/未实渲
- detail/filament-lab @bound PARTIAL — 织物实验室:张力同源/破口阈值/复原/消歧/回弹/隔离/环境/反馈(spec/filament-lab-mechanisms,空壳+公开介绍);测:filament-lab 7项/未实渲
- detail/material-calibration @approx PARTIAL — 材质全开满没重点/高光到处抢戏:六招牌材质(雪/车漆/毛发/皮肤/金属/玻璃)hero/support剂量区间(estimated未对真实照片标定)+招牌规则(每例一极致其余降档)+高光预算(最亮1%质心落主体框)(spec/material-calibration-mechanisms,惊艳计划第3步原创);测:material-calibration 7项/未实渲未独立评审
- detail/caustics @approx — 水底平涂/无焦散：voronoi 亮网+深度衰减
- detail/sat-lum @bound — 饱和回收过暗/hiSat差量级/饱和住暗带：饱和×亮度联动（gain 反解+min crush 同轮，satLumVerdict 三判，spec/color-and-light §12）；数值 COUPLED 但盲评 glass 输/pelican 平，不叠终版
- helpers/reflector @exact — 真平面倒影主推原语，自叠 tint/扰动；一般水面 water-system
- helpers/envmap-darkband @bound — 降格棚拍窗条档；环境反射主推 lighting makeEnvIBL
- materials/presets/water @bound — 降格开箱近似（远景/原型）；主推 water-system/reflector
- materials/presets/water-curtain @approx — 瀑布/水帘

### 光照、阴影、后期、天空

- systems/lighting @bound — 布光/光色/主体剪影化/阴影糊飘/金属纯黑/曝光随手：三点+accent+fitShadow+makeEnvIBL（环境光主推，sunDir 同源+PMREM）+EV+预算；接触影 contact-patch，本件版 deprecated 转发
- systems/skybox @bound — 天空/黄昏/夜空/背景单调/天空空/无云无星主推：渐变+日月盘+fbm 云+星空银河+预设
- helpers/gradient-sky @bound — 降格极简档：纯渐变+太阳盘，低预算/背景大半被遮；主推 skybox
- helpers/emissive-ladder @bound — 灯/窗/发光核心
- systems/ambient-system @approx — 环境光洗白/草地荧光平色/阴影侧同亮：半球梯度+逐材质 env 标定+邻近遮蔽烘焙+预算分账+AO 进深衰减
- systems/gi-system @approx — 阴影侧均匀灰/彩墙不染色/无全局光照：SH 探针网格+AABB 漏光治理+逐顶点采样+一次反弹+自动曝光，HDR 捕获
- systems/post-system @bound — 反射为空/接触发飘/锯齿/溢光/画面太锐太干：cubemap IBL+接触 AO+SSAO+DOF+bloom+暗角颗粒+FXAA+可选黑洞透镜扭曲/冲击帧反相色差（opt-in 默认关，§1.11/§54）；测:particle-post 79
- systems/specular-aa @approx — 高光闪烁/低粗糙法线细节跳/远处材质发平：法线方差→粗糙度，onBeforeCompile 串联注入
- systems/taa-system @approx — 时域闪烁/边缘爬行/细杆虚线/运动锯齿：Halton jitter+深度重投影+方差钳制，HDR 累积替代 RenderPass；FXAA/MSAA 二选一
- systems/shadow-system @bound — 阴影硬边/接触影无方向/penumbra：PCSS 变半径软影+半径标定；接触贴片转发 contact-patch
- systems/contact-patch @bound — 方向接触影唯一主实现（shadow/lighting 两版合并，后者 deprecated 转发）：投影扫掠+penumbra+头浓尾淡，合并 N 件 1 draw
- systems/csm-system @approx — 大场景阴影糊/远景无影/影边游泳/近景影台阶：CSM 级联+texel snapping+稳定包围球+逐级 bias，半径>60m 或 texel>2cm 启用；与 PCSS 二选一
- systems/ltc-system @approx — 窗光高光圆点/灯带形态假/室内反射窗错位：RectAreaLight 窗/灯带/柔光箱+强度分账+探针盒投影；无阴影，仅 Standard/Physical
- systems/gtao-system @approx — 墙根檐下均匀灰/AO无方向/彩墙不染色：地平线遮蔽+bent normal+多反弹染色，半分辨率上采样，post ao:'gtao' 替代 SSAO
- systems/ssr-system @approx — 湿地面无倒影/抛光桌面反射缺席/反射边缘拉伸：深度步进+粗糙掩码+mip 模糊+IBL 回退，post ssr 默认关
- systems/ssgi-system @approx — 近场反弹缺席/红墙旁地面不染色/间接光洗白：地平线切片反弹+能量重分配+探针分账，半分辨率累积，post ssgi 默认关
- systems/lighting2d @bound — 2D光照/sprite法线/alpha浮雕/金币按钮立体感/面积光半影/RC·HRC：纯 JS CPU oracle（剖面法线三核+RNM+EDT/JFA+直接光分账+解析可见率+fluence 合并+RC/HRC 估算，spec/lighting-2d）；测:lighting2d/held-out 移动光帧（包外）/未独立盲评；GPU/真机 PARTIAL/BLOCKED
- systems/weather-system @approx PARTIAL — 天气/下雨/下雪/起雾/暴风雨/闪电/昼夜交替/四季/地面湿了/积雪：单一状态源八预设六通道+历史通道+太阳几何+降水/雾团/闪电五层各 1 draw+锋面场+云影/高度雾（spec/weather-system）；测:weather-system/已实渲标定 2026-12-17/未独立盲评；天空外观仍 skybox，氛围粒子仍 particle-system
- systems/volumetric-cloud @approx PARTIAL — 体积云/积云/层云/穿云/云体自阴影：单层 slab raymarch（coverage remap+侵蚀/Beer-Lambert+多重散射+双瓣 HG+powder/时序重投影，CPU-GLSL 同公式）；测:volumetric-cloud/已实渲标定 2026-12-18/未独立盲评；天气状态与云影仍 weather-system，天空 skybox 勿叠双天，slab 雾 thickness-volume

### 水、海洋、冲流

- systems/water-system @approx — 水面/池/湖/河/水下主推：四场+光学（Fresnel/Beer/焦散+色散/泡沫三源/岸线软边/HG/波峰透光/Snell 窗/水下光场）；真平面倒影改 reflector，降格近似 presets/water
- systems/ocean-system @approx PARTIAL — 海洋/海面/涌浪/白浪/波峰透光/海平线：FFT 谱三级联+双列海况+choppiness/lean+泡沫 Monahan 标定+Jerlov 透光+径向地平线（spec/water-rendering §19）；测:ocean-system/已实渲标定 2026-12-17/未独立盲评，CPU 参考非 GPU 实时；池塘岸线仍 water-system，真倒影 reflector
- systems/ocean-gpu @approx PARTIAL — 海洋GPU实时/开阔海面帧率：WebGL2 蝶形 IFFT 移植 ocean-system 谱/级联/泡沫/Jerlov，泡沫自动标定（同上 §19）；测:ocean-gpu/已实渲标定 2026-12-18/未独立盲评；CPU 参考与径向地平线仍 ocean-system，池塘岸线 water-system
- systems/swash-system @approx PARTIAL — 近岸冲流/爬滩退水/湿沙痕/沙滑塌侵蚀/挖倒塑形：浅水面干湿+松弛带双涌浪+泡沫输运+沙 Culmann 滑塌+MPM 输沙+体积工具（spec/swash-system）；测:swash-system/实渲（包外 validation/swash-20261218）/未独立盲评，CPU 参考非 GPU 实时；开阔海面仍 ocean-system，池塘解析仍 water-system
- systems/swash-detail @approx PARTIAL — 冲流深入：前锋重建/detail bank/transit 账本/石周冲刷/rills（同上 §10）；测:swash-detail/实渲（包外 validation/swash-deep-20261218/detail）/未独立盲评
- systems/swash-foam-sea @approx PARTIAL — 冲流泡沫 lace 气泡光学+缓坡远海场（同上 §11）；测:swash-foam-sea/实渲（包外 validation/swash-deep-20261218/foam-sea）/未独立盲评，512m 全域未实测
- systems/swash-audio @approx PARTIAL — 冲流模拟音频：8 扇区探针+六频带双耳合成（同上 §9）；测:swash-audio/量测（包外 validation/swash-deep-20261218/audio）/未独立盲评，听感 UNVERIFIED；通用音景 audio-scape
- detail/caustic-grid @approx PARTIAL — 焦散能量网格：deposit/高斯核守恒/失效键/直射焦散分账；测:camellia-kernels/held-out 实渲（包外 validation/camellia-20261219）/未独立评审，真 GPU UNVERIFIED
- detail/planar-reflection @approx PARTIAL — 平面反射纯核：反射矩阵/湿润 mip/坡度扰动 UV/Fresnel/RT 预算；测:vitrine-kernels/held-out 示意（包外 validation/vitrine-20261219）/未独立评审，真 GPU UNVERIFIED；真倒影原语仍 reflector

### 植被、地面、环境

- systems/vegetation-system @approx — 竹林/叶/树冠/植被：花/灌木/阔叶/针叶/垂柳/睡莲/芦苇+密度散布，bambooGeo 竹节；叶材质 material-router
- systems/canopy @approx PARTIAL — 叶幕成墙/森林林隙/天空窗口/逆光透叶/林下光斑光束：六级层级+空隙四类+canopyMetrics+tau 场三用（光斑/干光/光束）+LOD 子集（spec/canopy-system）；测:canopy/实渲对照/未独立盲评；单株 forms/tree，层塔 forms/pine，低模 vegetation-system
- systems/grass-system @approx — 草/草原/草簇/草地尖刺：Bezier 叶+相机锚定实例网格+风/SSS/根 AO；近景簇 forms/grass-clump
- systems/environment-field @approx PARTIAL — 环境场单一事实源：高度/坡度/距水/tau/湿度/散布势+channels/墙脚·路径·背风势工厂（spec/ground-contact-system）；测:ground-contact/实渲自盲（包外 validation/ground6-20261218）/非真独立评审，GPU UNVERIFIED
- systems/ground-contact @approx PARTIAL — 地面单色平/树岩插地/水岸硬切/落叶苔藓碎石散布：多尺度地表+heightFn 位移+板根接触+水位湿带/pathBand+环境散布（kinds 可注入），dose=0 bypass（同上）；测:ground-contact/实渲自盲（同上）/非真独立评审，GPU UNVERIFIED；方向接触影仍 contact-patch，剖面地形 detail/section-terrain
- detail/instance-gradient @bound — 散布均匀/复制感：焦点密远疏
- detail/vegetation-audit @bound — 植被复制锥/同绿/果冻风：簇密度+色差+投影 LOD+风去相关
- detail/section-terrain @bound — diorama地形/浮岛块：草顶+地层剖面
- systems/dune-dust @approx PARTIAL — 沙丘/沙漠脊线/沙尘暴/尘墙：非对称剖面迎风缓背风陡+蜿蜒脊线+尘墙粒子/slab（spec/coverage-gaps §3）；测:coverage-gaps/已实渲标定 2026-12-17/盲评不摘（天空竖直硬缝待修，spec/evidence-ledger §9）

### 形体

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

### 有机、结构、生物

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

### 粒子、VFX、运动

- systems/particle-system @approx — 氛围粒子/花粉花瓣/萤火雪火星/画面没空气感：GPU 解析运动六预设+三层视差+软粒子淡出；事件特效 particle-fx
- systems/particle-fx @approx PARTIAL — 事件特效/爆炸喷泉旋涡闪电碎片烟雾团/粒子碰撞拖尾/特效时序链：解析运动十二族+力场重积分+碰撞+拖尾+PIC-lite 气体+事件链+桶排序/LOD+预算+Unity 画面层（ramp/随龄曲线/侵蚀 sprite/拉伸/curl/软粒子，spec/particles-and-post §1.9-1.10）；测:particle-fx/实渲 check/bypass/held-out+四道盲评（证据未随包）/已盲评，网格碰撞/flipbook/逐粒子生子 PARTIAL，GPU UNVERIFIED
- systems/vfx-recipes @approx PARTIAL — 十二道配方(爆炸/传送门/闪电/治愈+expand1八道)+expand2形态语言形状库/拖尾连续+成形体(喷口/冰刺/护盾内芯/护盾泡fresnel半球)+点光节拍（同上 §1.10）；测:particle-fx配方段/实渲盲评见 spec/evidence-ledger/已盲评，GPU UNVERIFIED
- systems/impact-kit @approx PARTIAL — 冲击力通用件:五拍包络(蓄力内吸-过冲1.12-1.25-沉降-余韵)/trauma²震屏+FOV punch纯函数/三值色板/选择性bloom纪律/占幅靶 + 次级层(暗背衬盘/地面光池裂纹/双冲击环/碎屑弹道/前景火花/峰值速度线,六mode)（§1.12）；测:impact-kit/实渲盲评见研究 impact1,GPU UNVERIFIED
- systems/vfx-gameplay @approx PARTIAL — 玩法向九族:预警指示器(circle/sector/rect,填色面积=倒数进度,判定-视觉同几何)/定向光束(蓄力-过冲-持续-消散)/斩击弧(扫掠尾迹衰减)/投射物全生命周期(飞行-命中-残留)/冲击帧(hit-stop 时间弯折+速度线包络,反相/色差已接 post-system 实渲 §54)/互动贴地雾(解析尾迹密度凹陷)/黑洞(判定-视觉同几何+透镜偏折纯核,RT 扭曲已接 post-system 实渲 §54)/法阵喷发(蓄力-过冲-残留)/齐射调度(fan/ring/wave/homing),状态 t 纯函数（§1.11）；测:vfx-gameplay 138/实渲见研究原件,未独立盲评,GPU UNVERIFIED
- systems/slash-fx @approx PARTIAL — 斩击 trait 派生层:七性状派生层剂量(主导压制/涌现燃烧放电烟)/刀姿关键帧扫掠面/定向破碎波/解析飞行/双背景 alpha+flipbook 契约/帧故障检查,七元素预设自标定（§1.13）；测:slash-fx 260/实渲七元素对照见研究 slashfx-20261224,未盲评,GPU UNVERIFIED
- systems/aim-casting @approx PARTIAL — 玩家瞄准/技能指示器/skillshot 瞄准箭头/落点圈/射程环:米制 SDF 箭头(物理宽度不随射程缩放)+zone 落点圈(外唇=真半径)+条带射程环,invalid 斜纹非颜色单编码;纯核 detail/linear-casting(瞄准解算/状态机/front 解析时钟/无量纲记录/snap/beam 三层/kink/角色分区/灯池冷却发射器/live 合并防护,spec/linear-casting-mechanisms,LinearAbiltyCastingThreeJS MIT 只读原创实现);测:linear-casting 71项/未实渲未独立评审,GPU UNVERIFIED
- detail/linear-casting @bound PARTIAL — 瞄准解算/施法前锋/无量纲记录/snap 过冲/beam 三层/kink 折线/灯池预算纯核（spec/linear-casting-mechanisms，systems/aim-casting 绘制件配套）；测:linear-casting 71项
- detail/fluid-kernels @bound PARTIAL — 欧拉气体纯核(MacCormack/静止坐标/燃烧/涡量/压力对角/图集/黑体,spec/vfx-forge-mechanisms,vfx-forge MIT只读原创);测:vfx-forge 23项/GPU编排未做
- detail/volume-kernels @bound PARTIAL — 体积纯核(空跳/光照步长/段积分/质心光源/侵蚀/上采样/streak/线段剖面/弯曲拖尾,spec/vfx-forge-mechanisms);测:vfx-forge 23项
- detail/scar-reveal @bound PARTIAL — 持久损伤场/逐片显形/晶格级联纯核(spec/vfx-forge-mechanisms);测:vfx-forge 23项
- detail/spectral-air @bound PARTIAL — 光谱大气/alpha覆盖率保持纯核(spec/vfx-forge-mechanisms);测:vfx-forge 23项
- detail/film-timing @exact PARTIAL — 短片音画对不齐/多导一帧/弹簧scrub不一致/导出颜色被播放器猜:timing.json单一时钟校验+四角色交接账(读旧版FAIL)+导出帧计划(终点不导)+弹簧过冲闭式三档+导出硬检查一票否决+BT.709三标签成套+盲评AB翻转一致性(spec/film-timing-mechanisms,X帖sunset_evm要点原创实现);测:film-timing 13项/未实渲未独立评审
- detail/pixel-world-kernels @bound PARTIAL — 像素画放大糊/缩小出新色/批量小世界骨架雷同/动画闪烁定位不到:EPX上采样+投票下采样mip链+整像素纪律+动态部件合并账(part-id+矩阵调色板,scene-merge只管静态)+多方位剪影IoU防重+逐像素颤动翻转计数与held对照(spec/pixel-world-mechanisms,aimrdy/pixel-worlds MIT只读原创);测:pixel-world-kernels 12项/未实渲未独立评审
- detail/poolroom-kernels @bound PARTIAL — 泳池后室:模数房间图生成(连通/回路/门洞对齐审计)+静水一体化契约(平面反射Fresnel+Beer吸收+焦散分账不超支)+瓷砖世界网格(转角缝对齐+远距摩尔纹衰减)+第一人称涉水漫游(碰撞滑动/水深减速/帧率无关解析积分)(spec/poolroom-mechanisms,题材通则原创,poolrooms-next站未证实);测:poolroom-kernels 12项/未实渲未独立评审
- detail/ray-measure @bound PARTIAL — 实时光追拿显示图对账高光裁剪骗过/单帧捕获看不见闪烁/降噪未稳就拍照/镜面降噪糊/选光不带pdf曝光漂移/缺硬件静默换画:线性HDR relMSE+bias对账+往返相机路径逐位落点+flicker/swim指数+capture settle审计+镜面替换权重门+按功率选光pdf/topk截断账+能力探针声明审计(spec/rayengine-mechanisms,rayengine Apache-2.0介绍文+README只读原创);测:ray-measure 8项/未实渲未独立评审,真GPU UNVERIFIED
- detail/particle-fluid @bound PARTIAL — 真粒子流体缺口:SPH双密度松弛核归一+Monaghan对称压力守动量+粘度归一化双缓冲/MAC tent+PIC-FLIP混合+APIC仿射钳制/外推含真零速/红黑GS泊松残差/漂移单侧/白水三态发射势动力学/屏幕空间弦长厚度+双边+Beer/等值面插值/前缀和+哈希相邻碰撞审计/CFL子步超预算声明/视觉物理半径解耦审计(spec/fluid-mechanisms,jeantimex/fluid MIT只读原创,源缺陷修正);测:particle-fluid 13项/未实渲GPU编排未做
- detail/stained-glass @approx PARTIAL — 彩绘玻璃光传输:光视角双层染色shell×inside(bias/PCF/软度带/染色不增能)/Voronoi铅条片场F2-F1+逐片哈希倾斜色深/按铅条切体三角归片顶点分裂并查集/逐片装配鼻先序+熔铅热冷却/投彩球极投影幻灯衰减LOD/体积步进u^1.5步界+HG相函数/静动光图缓存失效账(spec/stained-glass-mechanisms,iamtechartist/threejs-stained-glass-animals MIT只读原创);测:stained-glass 16项/未实渲GPU编排未做
- detail/fire-kernels @bound PARTIAL — 解析火焰账:反应薄层段积分+质量归一体积积分(改胖瘦不改总量)+蔓延三通道网格(接触max/辐射环带/飞火哈希确定性,防火带断言)+带历史热材料体(指数精确解/炭化结壳单调/回火计数/大步细步一致)+风历史积分年龄回溯+在途燃料关阀尖端延迟(spec/fire-mechanisms,maxliebscher/FireyJS MIT只读原创,源自调值不抄);测:fire-kernels 16项/未实渲未独立评审
- detail/film-score @bound PARTIAL — 音画对不齐/切点不落拍/音乐画面各写一份/cue手摆/响度不达标:整数帧节拍网格+乐谱查询层(last/next/env)+音阶网格量化+track绑定账+画面事件账本+BS.1770门控响度/真峰/KS拨弦/linger借时(spec/opus56-mechanisms,awesome-opus-5.6只读原创实现);测:film-score 47项/未实渲未独立评审,听感UNVERIFIED
- detail/identity-morph @bound PARTIAL — 变形换模穿帮/爆炸图编排/元素重排丢身份/stale buffer/单帧闪错:元素池一维key身份匹配+alt翻面+刚性件审计+爆炸装配stagger+pass门一致+守恒单调审计+flash/luma-pop帧审计+精确EDT等距铺装(spec/opus56-mechanisms,只读原创实现);测:identity-morph 39项/未实渲未独立评审,GPU UNVERIFIED
- detail/attract-contract @bound PARTIAL — attract自玩卡死/demo偷改难度验收失效/接管重置/bot分档分不开:自玩相位闲置归还+watchdog卡死审计+接管干净度+demo同规则审计(未声明参数差=作弊嫌疑)+机制覆盖窗+bot分离验收+多种子失败账(spec/opus56-6repos-mechanisms,Opus5.6六仓只读原创实现);测:attract-contract 22项/未实渲未独立评审
- detail/gesture-recognize @bound PARTIAL — 笔势出招识别/采样率手速干扰/模板太像硬选:等弧长重采样+保形归一化+相对特征(闭合/窗口拐角/方向直方图/曲率)+模板匹配排名margin拒识(spec/opus56-6repos-mechanisms,只读原创实现);测:gesture-recognize 17项/未实渲未独立评审
- detail/voxel-mesh @bound PARTIAL — 体素世界面数爆炸/类型边界误合并/chunk超预算:occupancy暴露面+贪心合并quad(类型不跨)+逐顶点AO+chunk预算审计(spec/opus56-6repos-mechanisms,只读原创实现);测:voxel-mesh 21项/未实渲未独立评审,GPU UNVERIFIED
- detail/thread-craft @bound PARTIAL — 针织线长穿帮/抽线过头/浇铸乱序/标签文字印反:针织行列线长账+线长守恒+抽线单调+阶段序审计+UV行列式朝向门(spec/opus56-6repos-mechanisms,只读原创实现);测:thread-craft 20项/未实渲未独立评审
- systems/vfx-forms @approx PARTIAL — VFX 实体形态：爆炸侵蚀壳/传送门隧道/闪电芯晕管/治愈花芽，组装 organic/branch/thickness/sdf 计划（同上 §1.10）；测:vfx-forms/实渲候选对照与盲评见研究原件/已盲评，GPU UNVERIFIED
- systems/vfx-stage @approx PARTIAL — VFX 舞台：三概念案程序化 PBR+五层纵深+远山空气透视+暗舞台纪律（舞台亮度≤主体芯 40%，同上 §1.10）；测:vfx-stage/实渲盲评见 spec/evidence-ledger/已盲评，GPU UNVERIFIED
- systems/asset-detail @approx PARTIAL — 资产精细度：高分辨率 PBR 四图同源（裂纹/苔/磨损）+侵蚀 sprite 图集+主体纹理+真几何细节+四档 assetPlan；测:asset-detail/实渲候选对照见研究原件/未独立盲评，GPU UNVERIFIED
- systems/locomotion-system @approx PARTIAL — 载具/赛车/漂移/跳跃缓冲/角色控制/轨道制/平衡：跳跃缓冲/土狼时间/松键截断/着陆判分/倒立摆/自行车漂移/多圆盘车体/弧长赛车/载具模式/钢丝垂度/游泳/飞盘进动（spec/astra-gallery-mechanisms §2）；测:locomotion-system/未实渲/未独立评审
- systems/nav-system @approx PARTIAL — 寻路/流场/刷怪/波次/AI听觉/车队流/间隙场：距离场/流场/视线抄近路/车道流/刷怪表/波次缩放/噪声感知/纯追踪/视野外回收（同上 §3）；测:nav-system/未实渲/未独立评审
- systems/audio-scape @approx PARTIAL — 环境音/脚步/引擎音/合成混响/双耳/音景预设/记谱：噪声/biquad 环境床/钟声/嗓音/引擎音/材质脚步/街谷混响/双耳/遮挡/混音表/记谱（同上 §4）；测:audio-scape/未实渲（仅信号统计）/未独立评审，听感 UNVERIFIED；近岸冲流专用 swash-audio
- systems/quality-governor @approx PARTIAL — 掉帧/自适应分辨率/低配机/空闲停渲：像素预算/非对称调速+驻留/低配判定/省流不预载/空闲跳帧（同上 §5）；测:quality-governor/未实渲/未独立评审，阈值起始带无真机数据；静态预算档 detail/perf-budget
- systems/camera-feel @approx PARTIAL — 跟随镜头/相机穿地/被山挡/UI挡主体/竖屏视野：三通道跟随/路样条前瞻/防穿地/地形前馈/宽高比 FOV/负空间/OBB 净空（同上 §6）；测:camera-feel/取景子集（chaseStep+aspectFov）已实渲、运动手感未验/未独立评审；机位表 helpers/camera-table，漂移手持 motion-system
- helpers/camera-table @bound — 镜头/跑酷机位表
- systems/motion-system @approx — 循环相位/弹簧/风场/视差/镜头路径/涟漪/帧序列指标
- systems/exact-loop @approx — 螺旋/自相似/年龄生命周期/烘焙容差/onset 场/焦散解析（spec/codevember-mechanisms）
- systems/lod-system @approx — 屏占比/距离 LOD+迟滞+分档 apply；只救实例型场景，合并型切不动 draw
- systems/scene-merge @approx — 静态合并降 draw：材质分桶+bake 顶点色跨栋合并，特殊语义分桶/跳过审计，restore 可逆；2026-12-18 盲评摘未盲评（合并前后不可辨）
- systems/stylize-system @approx PARTIAL — 卡通/赛璐珞/描边/色阶化/插画化/月光阴影：Oklab 往返/明度色度量化+抖动/高度色带/toon/阴影色偏/深度边缘/笔触/边光（spec/astra-gallery-mechanisms §7）；测:stylize-system/已实渲标定（软件渲染 held-out，非真 GPU）/未独立评审；风格语言一致仍 detail/style-unity
- detail/portal-render @approx PARTIAL — 离轴 portal 纯核：虚拟相机/斜切近平面/双面剔除/穿越迟滞/递归预算（spec/vitrine-mechanisms）；测:vitrine-kernels/held-out 示意（包外 validation/vitrine-20261219）/未独立评审，真 GPU UNVERIFIED
- detail/flight-dynamics @approx PARTIAL — 飞行辅助：协调转弯/滚转限幅阻尼/authority ramp/襟翼包线/失速/自动驾驶；测:vitrine-kernels/held-out 示意（包外 validation/vitrine-20261219）/未独立评审，真 GPU UNVERIFIED
- detail/gameplay-kernels @approx PARTIAL — 玩法数值/Boss爆发/合作充能/时机条/光影解谜：反爆发软装甲/双环充能/时机条+误差评级/稀有度门/AoE 紧迫度/太阳阴影多边形/输入位掩码（spec/astra-gallery-mechanisms §9）；测:gameplay-kernels/未实渲/未独立评审；战斗动作契约仍 spec/game-systems

### 诊断、审计、构图

- systems/diagnostic-views @approx — 灰模形体最终帧消失/透明吞内层/自发光洗白/辉光柔化/不知在哪层丢的：十模式诊断（轮廓/灰模/法线/深度/基础色/直接光/镜面/透射/无辉光/最终）+定位+保留判定（spec/diagnostic-views）；真 GPU/bloom 本体 UNVERIFIED
- systems/surface-quality @approx — 灰模硬折线/曲面质量/采样不足/自相交/法线跳变：auditSurfaceQuality 六项（曲率/三角质量/法线接缝/自相交粗筛/屏边长/剪影转角），阈值 tuned，热力顶点色；无相机屏边/剪影 UNVERIFIED 不冒充 PASS
- detail/density-budget @bound — 细节稀疏/平涂/密度分配：投影面积分档+全场硬顶
- detail/composition-anchor @bound — 构图漂移/地平线劈半/主体贴边：三分锚点+占比+边距
- detail/composition-balance @approx — 非对称失衡/一侧塌空/镜像失效：视觉重量力矩+配重迁移计划
- detail/color-order @bound — 色彩互抢/全场高饱和：60-30-10+饱和预算+冷暖
- detail/oklch @exact PARTIAL — HSL门不均匀/color script缺失/色盲零覆盖：OKLCH转换+色相直方图+Machado CVD模拟+保留色+强调色漂移（spec/color-and-light §14）；测:scale-water-color 27项/未独立评审，真人CVD UNVERIFIED;2026-12-22深挖:CVD距离改Oklab欧氏+保留色环绕带+逆变换/色域映射补齐
- detail/value-gradient @bound — 贴纸感/无纵深：三层步进>=0.12+空气透视
- detail/motion-beat @bound — 动画飘/接触不落地/循环跳：帧表+五缓动+接缝审计；空输入真空判定残项见 catalog/test-coverage.md §2
- detail/style-unity @bound — 风格混搭/卡通形写实材：风格向量+混搭判
- detail/perf-budget @bound — 首帧不出/drawcall爆：三档预算+降级阶梯，帧时估算 @approx
- detail/audit-gate @bound — 审计缩分母/门摆设：分母冻结+负对照+地板维
- detail/routing-precision @bound — 路由靠感觉/形式词错：打分+置信+歧义
- detail/candidate-screen @bound — 单候选赌运气：量表+地板门+Pareto，配 spec/search-protocol（四组搜索轴/结构硬缺陷须 H/选优门防漂移）
- detail/reference-sampling @bound — 参考图凭印象配色：像素采样→declare 靶
- detail/contact-realism @bound — 物件发飘/穿插/墙根飘：间隙+接触影+支撑+积尘带
- detail/building-parts @bound — 建筑贴纸/碉堡/复制街：构件十件+窗墙比+变体轴
- detail/ui-restraint @bound — UI喧宾夺主/文字糊：面积 15%+层级+WCAG 对比
- detail/final-audit @bound — 交付拼凑PASS/只报涨：分母冻结+地板维+回归
- detail/delivery-kernels @approx PARTIAL — 世界包外壳/加载失败/降级/房间码/深链：分块清单/加载状态机/失败阶梯/房间码/URL 往返/量化回放+哈希/降级链（spec/astra-gallery-mechanisms §8）；测:delivery-kernels/未实渲/未独立评审；契约 spec/camera-and-interaction §7
- detail/software-raster @approx PARTIAL — 无WebGL/软件渲染/CPU参考图：透视校正光栅+z-buffer+裁剪+纹理+广告牌+雾，降级末档兼 Node oracle，正面顺时针与 three.js 相反须翻绕序（同上 §8）；测:software-raster/已作渲染器实渲标定（软件渲染 held-out）/未独立评审，未与 GPU 交叉验证
- detail/replay-harness @approx PARTIAL — 输入录制→固定步回放→状态哈希→一致判定+首分歧定位（同上 §15-5）；测:replay-harness/只证 step 确定性/未独立评审，真机/听感/GPU UNVERIFIED
- detail/comparison-gate @approx PARTIAL — 受控比较：change/drift 分离/INCONCLUSIVE/control 隔离/pulse 恢复/契约校验；测:vitrine-kernels/held-out 示意（包外 validation/vitrine-20261219）/未独立评审，真 GPU UNVERIFIED
- detail/production-governor @approx PARTIAL — 生产期资源治理：并发分波/资产去重/中间文件回收（source/final/引用永不删）/渲染阶梯/缺帧/增长审计（spec/production-governance）；测:production-governor/held-out 模拟（包外 validation/khazix-20261220，非实渲非真机生产）/未独立评审，真机生产 UNVERIFIED
- detail/ray-bvh @approx PARTIAL — 无栈 BVH skip-index/叶<=3/中点分割+CPU oracle 与暴力全等；测:camellia-kernels/held-out 实渲（包外 validation/camellia-20261219）/未独立评审，真 GPU UNVERIFIED
- detail/slope-moments @approx PARTIAL — 斜率矩过滤：矩存储/mip 保方差/rEff/bump 解析 check，k 未标定；测:vitrine-kernels/held-out 示意（包外 validation/vitrine-20261219）/未独立评审，真 GPU UNVERIFIED

- detail/shape-parallel-subject @bound PARTIAL — 借不到主体/团块认不出：选路梯(借>图转3D探针>SDF配方>拼装)+person/mecha/vehicle/still四配方+剪影IoU/负空间+薄特征preflight（spec/shape-parallel-subject-mechanisms）；测:shape-parallel-subject/未真渲盲评，图转3D未真跑，真GPU UNVERIFIED
- detail/material-parallel-core @approx PARTIAL — 皮革鳄鱼皮/肉发粉/头发稻草/清漆无橘皮：过程贴图合成(皮革/肉质/发卡双瓣/清漆金属片)+微观三平面whiteout+足迹淡出（spec/material-parallel-mechanisms）；测:material-parallel/软件实渲22轮check-bypass，未独立评审，真GPU UNVERIFIED
- detail/texture-difference @approx PARTIAL — 质感五轴签名审计(法线谱倾角/粗糙耦合落点/高光瓣形/逐通道wrap/足迹矩守恒)（spec/texture-difference-mechanisms）；测:texture-difference/五轴探针实渲，未独立评审，真GPU UNVERIFIED
- detail/filament-openpbr @bound PARTIAL — 粗糙金属发灰/掠射丢能：Kulla-Conty多重散射回收+E查表DFG+diffuse界面分账(1-E_spec)+coat吸收变暗粗糙化+EON/F82/secondRoughness/漫透射统一求值+配方纪律门（spec/filament-openpbr-mastery-mechanisms）；测:filament-openpbr白炉全域~1/hero8材质旧新实渲，未独立评审，真GPU UNVERIFIED
- detail/filament-mastery3 @exact PARTIAL — 带代际句柄/异步恰好一次/容差树判图/后期链序/变体预算/属性推导（spec/filament-mastery3-mechanisms）；测:tests/filament-mastery3，真GPU UNVERIFIED
- detail/pbr-showcase @approx PARTIAL — PBR展现审计:env高光形状/预滤波守恒/金属甜区/双瓣IBL等效粗糙/F0纪律/软材质光向/舞台bypass（spec/pbr-showcase-mechanisms）；测:tests/pbr-showcase，真GPU UNVERIFIED
- detail/gltf-core @exact PARTIAL — glTF2.0核心74项审计:默认值补全/通道打包G=rough B=metal/alpha三模式/accessor/primitive/morph/animation插值/skin/camera/scene图，未知字段fail-closed（spec/gltf-core-mechanisms）；测:tests/gltf-core，未实渲真GPU UNVERIFIED
- detail/gltf-material-extensions @bound PARTIAL — glTF材质扩展16个逐个:默认值/通道打包14槽/ior-f0-specular换算/volume Beer吸收/variants/textureTransform/44类映射，subsurface草案明报不支持（spec/gltf-material-extensions-mechanisms）；测:tests/gltf-material-extensions，真GPU UNVERIFIED
- detail/gltf-extensions @bound PARTIAL — glTF非材质扩展16个+文件级:GLB解析/extensionsRequired准入拒载/灯光单位衰减/量化误差界/instancing/animation_pointer，压缩解码未做明报（spec/gltf-extensions-mechanisms）；测:tests/gltf-extensions，真GPU UNVERIFIED
- detail/pbr-materials-44 @bound PARTIAL — 44类材质逐类审计:判定16/27/1、env逐类债/F0重复折扣/clearcoat同糙/glTF lossy逐类（spec/pbr-materials-44-mechanisms）；测:tests/pbr-materials-44，未实渲真GPU UNVERIFIED
- detail/pbr-lobes-mapping @bound PARTIAL — PBR18瓣逐个+glTF/Filament/OpenPBR/Three四格式映射lossy逐字段+贴图19槽通道全表+逐瓣能量签名（spec/pbr-lobes-mapping-mechanisms）；测:tests/pbr-lobes-mapping，真GPU UNVERIFIED
- detail/heuristic-learning @approx PARTIAL — 启发式学习审计:候选分歧/调参两轮共同假设/选择锦标赛隔离冻结留出/反馈带宽/四账/协议敏感/简化复测/迁移规则三件套（spec/heuristic-learning-mechanisms）；测:tests/heuristic-learning，真GPU UNVERIFIED
- detail/cory-pbr @approx PARTIAL — PBR材质库审计:语义遮罩/损失场/高度契约/外观统计/agent目录/ZIP随机读/导出烘焙（spec/cory-pbr-mechanisms）；测:tests/cory-pbr，未实渲真GPU UNVERIFIED
- detail/plane-to-pbr @approx PARTIAL — 单图立面PBR审计:五图契约/mask粗糙覆盖/位移预算/远程任务/异步单飞/槽位映射/功能开关（spec/plane-to-pbr-mechanisms）；测:tests/plane-to-pbr，未实渲真GPU UNVERIFIED
- detail/x-theory-sweep @approx PARTIAL — X理论扫荡审计:技能删减/分数CI/裁判校准/证据抽取/配置锁/供应链/可见性位掩码/递归倍增模糊/冲击帧/juice预算/所有权切分（spec/x-theory-sweep-mechanisms）；测:tests/x-theory-sweep，真GPU UNVERIFIED
- detail/working-history @approx PARTIAL — 历史机关短片审计:叙事公式/路径安全/轨道采样/平滑脉冲/假剖切/取模粒子/变换表/时间网格/上传验证（spec/working-history-mechanisms）；测:tests/working-history，真GPU UNVERIFIED
- detail/light-parallel-optics @approx PARTIAL — 真反射泄漏/体积雾粗步误差/SSS界线不扩散：斜切近平面+解析段积分froxel/HG相位+可分离SSS核（spec/light-parallel-optics-mechanisms）；测:light-parallel-optics/SwiftShader挑例实渲，未独立评审，真GPU UNVERIFIED
- detail/cases-parallel-light-dose @approx PARTIAL — skill臂比bare还暗/暗部塌：光色剂量门(mean不倒挂/暗部预算/requiredBoost先补光)（spec/cases-parallel-light-dose）；测:cases-parallel-light-dose/8例新鲜双齐实测数据，同模型自评，真GPU UNVERIFIED
- detail/absorb-parallel-upstream @approx PARTIAL — 上游增量凭感觉/空壳臆补：增量判定门+步态滑步契约+参考帧预算+切面称重同场+支点不变+证据升级门（spec/absorb-parallel-upstream-mechanisms）；测:absorb-parallel-upstream/未实渲，未独立评审
- detail/base-parallel-wiring @bound PARTIAL — 花纹斑纹占比失控/路由误触发认亲戚/资产裸名/机制写了走不到：分位数阈值修复版+词界路由routePlan+接线审计wiringAudit+变异抽样；测:base-parallel-wiring/变异16/16，pattern-texture本体移植待用户点头未移植，上模型未实渲
- detail/eval-parallel-gates @bound PARTIAL — 评测自欺/刷分/自评冒充盲评：Tier可行性封顶+评审独立性+翻转探针+防刷分十三类+泄漏lint（spec/eval-parallel-mechanisms）；测:eval-parallel-gates/对抗探针30/30，Tier2/3真跑BLOCKED(无密钥/Docker)

### 内核

- detail/geometry-kernels @bound — 几何核：B 样条/余切拉普拉斯/曲率/Taubin/SDF+smooth-min/等值面/QEM；参数化/CVT/ARAP 见 sparse-solver
- detail/sparse-solver @bound — UV展开扭曲/散布团簇空洞/变形塌陷拉伸/稀疏线性系统：CSR+CG/PCG+余切刚度，Tutte/CVT Lloyd/ARAP-lite（spec/geometry-theory §11）
- detail/pipeline-kernels @bound — 减面毁纹理/纹理足迹闪烁/压缩预算/提交排序/RT生命周期：保属性 QEM/mip+aniso/BC1/排序切换/frame graph alias
- detail/color-kernels @bound — 色彩管理纯核：原色互转 sRGB/P3/Rec2020/ACEScg、PQ/HLG 编解码、色域判定、ΔE2000（spec/color-management）
- detail/render-kernels @bound — 材质塑料/高粗糙发暗/掠射不亮/远处闪烁发平/白炉验收：GGX/多重散射补偿/split-sum LUT/PCSS 数学/SH/TAA resolve/specular AA；本体件见 systems/
- detail/engine-kernels @bound — draw凑不下/剔除误杀/LOD popping/滑步/帧率相关轨迹：BVH SAH/LOD 屏幕误差/脏传播/姿态混合/固定步长/空间哈希/LRU；未通板块见 spec/engine-architecture

### 2026-12-27 增量

- systems/vfx-contract @approx PARTIAL — VFX 库契约：规格即数据/能力位/负载分级带状态/生命周期/武器历史拖尾/活跃压缩；测:vfx-contract，未独立盲评，真 GPU UNVERIFIED（spec/particles-and-post §1.14）
- detail/borrowed-model-intake @bound PARTIAL — 借真模型入场：许可口径/借件五查/glTF 入场审计/主体环境分开选路与降级声明；测:borrowed-model-intake，未真下载资产实渲（spec/borrowed-model-intake-mechanisms）
- detail/fantasy-castle-kit @approx PARTIAL — 模块装配协议：typed socket 六通道/跨层落点/邻居条件子网格/叠层互补/四区 tint 主题；测:fantasy-castle-kit，未实渲（spec/fantasy-castle-kit-mechanisms）
- detail/photo-material @approx PARTIAL — 照片材质入场：CC0 源审计/选材六查/三平面/细节法线/粗糙耦合/HDRI 展现审计；测:photo-material，包内 0 图（spec/photo-material-mechanisms）
- detail/self-form @approx PARTIAL — 自己生成精细形体五路：距离场分档融合/超椭圆放样拓扑自检/生物锚点/表面查询射线吸附/厚度吸收与壳层体积档位；测:self-form，软件渲染真 GPU UNVERIFIED（spec/self-form-mechanisms）

## Detail Files

- `catalog/asset-index.md` — 路由行：题材词/症状、精确度标签、
  PARTIAL、主推/降格/边界。选资产时先用 `muse.read` 打开。
- `catalog/asset-evidence.md` — 逐件来源/实测数值/盲评分数/
  validation 路径/历史判定（截至 2026-12-20）。追溯证据强度时
  用 `muse.read` 打开。
- `catalog/test-coverage.md` — 无直引登记、覆盖重导、PARTIAL 子集
  矩阵。增删生成件或单测、核覆盖时用 `muse.read` 打开。
- `archive/README.md` — 降格/退役登记、替代件、回滚。用降格件或
  恢复退役件时用 `muse.read` 打开。
