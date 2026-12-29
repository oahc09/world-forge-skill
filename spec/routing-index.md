# 路由索引

按题材/问题查主 spec，读主 spec 后组装生成件（相对 adapters/threejs/，索引 catalog/asset-index.md），再映射到目标引擎等价机制（adapters/threejs/README.md、spec/explicit-api.md），不固化为特定引擎。渲染质量总链 spec/render-quality.md；每段开工前过 spec/pitfalls.md 对应检查点。

## 8. 渲染系统层路由（题材/问题 → 主 spec → 生成件）

标准 PBR 各引擎同族，差距在系统层。† = 待验证通则：原作未逐项亲验，机制通则原创，只能当灵感不能当原作依据。mechanisms 件逐件状态查 routing/reference-files.md，不以文中提及 PARTIAL 的份数代替状态判定。

| 题材/问题 | 主 spec | 生成件 |
|---|---|---|
| 色彩互抢/曝光随手/阴影糊飘/接触发飘/饱和回收过暗 | spec/color-and-light.md（与 render-systems/artistic-assets 冲突以其为准，饱和×亮度联动 §12）+ spec/color-management.md | systems/lighting、systems/shadow-system、systems/contact-patch（方向接触影主实现）、systems/ambient-system、systems/gi-system、detail/color-order、detail/value-gradient、detail/sat-lum（标定工具，盲评输/平不叠终版，数值 COUPLED≠感知赢） |
| 布光/IBL/程序化 PBR 三图/相机表 | spec/render-systems.md | systems/lighting（makeEnvIBL 主推）、systems/filament-system、systems/pbr-texture、systems/post-system、helpers/camera-table；helpers/envmap-darkband 降格棚拍窗条专用 |
| 天空/背景/云星 | spec/render-systems.md | systems/skybox（主推）；helpers/gradient-sky 降格极简档 |
| 光照原理/物理单位 EV/HDR/GI 选型 | spec/lighting-theory.md | systems/gi-system、systems/filament-system |
| 材质参数/配方/物品-材质匹配/材质扩展 | spec/light-and-material.md、spec/material-recipes.md、spec/material-extensions.md、spec/openpbr-mechanisms.md（EON/F82/coat 变暗/薄壁/双向转换），参数表 catalog/material-catalog.md（44 类） | materials/material-router、detail/filament-brdf、detail/openpbr、materials/presets/* |
| 水面/水下/焦散/泡沫/岸线 | spec/water-rendering.md；近岸冲流 spec/swash-system.md | systems/water-system（池塘/近岸主推）、detail/water-body、detail/caustics、helpers/reflector（真平面倒影主推）；materials/presets/water 降格开箱双层近似 |
| 海洋/涌浪/白浪/海平线 | spec/water-rendering.md §19（FFT 谱三级联/双列海况/λmin 泡沫历史/Jerlov 扩散，PARTIAL 实渲标定 2026-12-17/未独立盲评） | systems/ocean-system（CPU IFFT 参考，GPU compute 为移植路径） |
| 近岸冲流/爬滩/湿沙痕/沙侵蚀滑塌/挖沙塑形 | spec/swash-system.md（PARTIAL 单测+实渲 2026-12-18/未独立盲评） | systems/swash-system（CPU 参考，GPU ping-pong/compute 为移植路径） |
| 玻璃/棱镜/宝石/冰/透射（禁 opacity 冒充） | spec/transparent-media.md | systems/transparent-system、systems/material-identity（冰/雪/月三图同源；嵌套真透射盲评输不叠终版，慎用；旧 glass 预设已退役 archive/） |
| 彩绘玻璃/铅条/玫瑰窗光束/染色阴影 | spec/stained-glass-mechanisms.md（PARTIAL） | detail/stained-glass |
| 岩石/地形/崖面/talus 裙/水系避让/团块删株 | spec/geology-assets.md + 三份 geology detail（routing/reference-files.md 题材资产组） | forms/rock、forms/stone-piece（PARTIAL §15）、forms/distant-ridge、forms/conical-mass、detail/section-terrain |
| 植被/草/散布/建筑材质 tile 标定 | spec/vegetation-and-forms.md | systems/vegetation-system、systems/grass-system、systems/building-material-system、forms/tree |
| 叶幕成墙/林隙天空窗口/逆光透叶/光斑不对位 | spec/canopy-system.md（空隙一等实体，PARTIAL） | systems/canopy（gapDose=0 叶墙 bypass） |
| 地面单色平/树岩插地无落地/水岸硬切/落叶碎石均匀撒 | spec/ground-contact-system.md（Environment Field 单一事实源，PARTIAL） | systems/environment-field、systems/ground-contact（dose=0 bypass；接触影复用 systems/contact-patch） |
| 粒子/后处理链序/bloom/DOF/SSAO | spec/particles-and-post.md（§1.9 事件特效、§1.10 Unity VFX 映射、§1.11 玩法向、§1.12 冲击力层、§1.13 斩击、§1.14 库契约，PARTIAL） | systems/particle-system（常驻）、systems/particle-fx（事件）、systems/vfx-recipes、systems/vfx-gameplay、systems/impact-kit、systems/slash-fx、systems/vfx-contract、systems/aim-casting+detail/linear-casting、systems/vfx-forms、systems/vfx-stage、systems/asset-detail、systems/post-system |
| 天气/雨雪/雾/风暴锋面/闪电/昼夜季节/湿地面/积雪 | spec/weather-system.md（单一状态源，PARTIAL 实渲标定/未盲评） | systems/weather-system（天空仍 systems/skybox、氛围粒子仍 systems/particle-system） |
| 影视级素材/磨损历史/多尺度派生 | spec/cinematic-assets.md | systems/pbr-texture、materials/material-router |
| 齿轮/轴承/连杆/精密机械/拉丝 | spec/mechanical-assets.md | systems/mechanical-system |
| 生物形体/皮肤 SSS/毛羽鳞/姿态步态 | spec/biological-assets.md | systems/tissue-system、detail/feather-layer、detail/animal-gait、detail/person-pose |
| 主体结构/不知用什么表示/团块靠特效掩盖/专项沉淀 | spec/object-analysis.md（1.6 段八步+对象规格模板+四关+选型表） | 按选型表查 catalog/asset-index.md |
| 规则重复/对称过强/等角等距解析痕迹/不知层级连接 | spec/structure-generation.md（morphology 三级+五类 relationships+非均匀 CV 剂量+跨对象检测问句，PARTIAL） | systems/morphology（uniformBaseline 作 bypass） |
| 灰模形体最终帧消失/信息丢失定位/靠辉光撑/透明吞内层 | spec/diagnostic-views.md（十模式 01轮廓–10最终）+ spec/object-analysis.md §4 关 4 | systems/diagnostic-views |
| 薄膜曲面花瓣布料翅膀/褶皱裙摆海藻/周期形变 | spec/object-analysis.md | systems/organic-surface（membrane/ruffle/deform） |
| 分支网络叶脉血管珊瑚/柔性曲线毛发藤蔓丝带 | spec/object-analysis.md | systems/branch-curve |
| 厚度透射玉石树脂冰蜡/体积介质云雾舞台光雾 | spec/object-analysis.md、spec/transparent-media.md | systems/thickness-volume（复用 transparent-system 核） |
| 布料旗帜窗帘/鱼群鳐/沙丘尘墙/工业厂房 | spec/coverage-gaps.md（四类 PARTIAL 实渲标定 2026-12-17/未独立盲评） | systems/cloth-system、forms/fish、systems/dune-dust、forms/factory |
| 植物器官 ID/语义纹理/生态分布 | spec/plant-semantic-assets.md | systems/vegetation-system |
| 风格锁/水墨/绘本/低多边形/风格实例 | spec/artistic-assets.md、spec/style-recipes.md | detail/style-unity |
| PCB/面板刻字/线缆/散热/科技密度 | spec/tech-detail.md | systems/tech-detail-system |
| 细节稀疏/平涂/密度分配 | spec/detail-polish.md（R1–R111） | detail/density-budget + tools/density-gate.mjs |
| 形体团块/交界生硬/UV 扭曲/LOD/散布均匀/变形 | spec/geometry-theory.md | detail/geometry-kernels、detail/sparse-solver、forms/sdf-form、forms/* |
| 材质闪烁/掠射不亮/远处发平/白炉/大场景阴影 | spec/graphics-foundations.md | detail/render-kernels、systems/specular-aa、systems/taa-system、systems/csm-system、systems/ltc-system、systems/gtao-system、systems/ssr-system、systems/ssgi-system |
| draw 凑不下/剔除/透明穿插/滑步/帧账 | spec/engine-architecture.md、spec/perf-tiers.md §3/§7 | systems/scene-merge（先分档后冻结）、systems/lod-system、detail/engine-kernels、detail/pipeline-kernels、detail/perf-budget |
| 移动端 TBDR/带宽/分档降级 | spec/mobile-tbdr.md、spec/perf-tiers.md | detail/perf-budget、systems/lod-system、systems/post-system（分档） |
| 动态壁纸/自然运动/循环/触摸反馈/帧序列 | spec/motion-system.md | systems/motion-system、detail/motion-beat |
| 游戏系统/遭遇/反馈时序 | spec/game-systems.md | detail/motion-beat、detail/gameplay-kernels（PARTIAL） |
| 镜头运动/滚动指挥/指针交互 | spec/camera-and-interaction.md | helpers/camera-table、systems/camera-feel（PARTIAL 取景已实渲/运动手感未验） |
| UI 布局/动效/玻璃控件 | spec/ui-and-motion.md | detail/ui-restraint |
| 2D 光照/sprite 法线/alpha 浮雕/面积光半影/RC·HRC | spec/lighting-2d.md（GPU 传输与真机 PARTIAL/BLOCKED） | systems/lighting2d（CPU oracle，单测 tests/lighting2d.test.mjs） |
| 载具/角色控制器/跳跃缓冲/漂移/赛道 AI/步态执行 | spec/astra-gallery-mechanisms.md §2–§3（PARTIAL 单测/未实渲） | systems/locomotion-system、systems/nav-system、detail/leg-locomotion（四足相位表仍 detail/animal-gait） |
| 程序化音景/环境音/脚步/引擎音/合成混响/双耳 | spec/astra-gallery-mechanisms.md §4（PARTIAL，听感 UNVERIFIED） | systems/audio-scape（冲流专用仍 systems/swash-audio） |
| 运行时掉帧/自适应分辨率/低配判定/空闲停渲 | spec/astra-gallery-mechanisms.md §5（PARTIAL，无真机数据） | systems/quality-governor（静态预算档仍 detail/perf-budget、spec/perf-tiers.md） |
| 卡通/赛璐珞/插画/版画/描边/色阶化/高度色带 | spec/astra-gallery-mechanisms.md §7（PARTIAL 实渲标定/未独立评审） | systems/stylize-system（风格语言一致仍 detail/style-unity） |
| 世界包外壳/加载失败阶梯/降级链/回放/房间码/无 GPU 兜底 | spec/astra-gallery-mechanisms.md §8（契约本体 spec/camera-and-interaction.md §7） | detail/delivery-kernels、detail/software-raster（兼 Node 确定性参考图 oracle，未与 GPU 交叉验证）、detail/replay-harness |
| 花器官/瓣面杯形/薄组织透射/玻璃焦散缓存/光线遍历 | spec/camellia-mechanisms.md（PARTIAL 单测+held-out 实渲） | systems/flower-organ、detail/thin-sheet、detail/ray-bvh、detail/caustic-grid |
| portal 离轴渲染/平面反射湿面/斜率矩过滤/受控比较/飞行辅助 | spec/vitrine-mechanisms.md（PARTIAL） | detail/portal-render、detail/planar-reflection、detail/slope-moments、detail/comparison-gate、detail/flight-dynamics |
| 大场景/多镜头/离线渲染爆内存磁盘/并发失控/中间文件爆炸 | spec/production-governance.md（PARTIAL，未真机生产） | detail/production-governor |
| 概念方向/主体预算/主体独立门/负空间构图 | spec/visual-design.md | —（流程段，无生成件） |
| 画面差在哪不知/评审只给分/改参数碰运气/结论可否推广 | spec/visual-reverse-engineering.md（VRE 五阶段，段 9/10 执行方法） | systems/diagnostic-views、systems/surface-quality |
| 外部视觉参考/采样抄靶/混合资产路线 | spec/visual-reference-library.md | tools/first-draft-gate.mjs target |
| 评分闭环/配对盲评/审美审计/卓越量表 | spec/score-loop.md | detail/candidate-screen、detail/final-audit |
| 改一处冲掉保留细节/局部精修/逐轴改光照天气相机/接管手改 | spec/world-director-mechanisms.md（导演协议总入口）+ spec/animating-worlds-mechanisms.md | detail/world-director + detail/animating-worlds（keep 哈希/逐轴局部性） |
| 导演编排作用力/布料帆纤维定姿/接触涌现不 keyframe/尺度桥拉镜/光学相机 | spec/world-director-mechanisms.md + spec/animating-worlds-mechanisms.md | detail/world-director + detail/animating-worlds |
| 影片配乐卡点/镜头切小节/乐谱唯一事实源/track 绑定/事件账本 | spec/world-director-mechanisms.md + spec/opus56-mechanisms.md + spec/film-timing-mechanisms.md | detail/world-director + detail/film-score + detail/film-timing |
| 变形换模穿帮/城市变机器人/碎片变鸟/身份守恒 | spec/world-director-mechanisms.md + spec/opus56-mechanisms.md | detail/world-director + detail/identity-morph |
| 同一世界转游戏/交互复用/实体映射完整性 | spec/world-director-mechanisms.md + spec/animating-worlds-mechanisms.md | detail/world-director + detail/animating-worlds（worldReuseAudit） |
| 画面类默认打法/参考构图+真实资产+盲选定锚（惊艳流水线） | spec/world-director-mechanisms.md + spec/stunning-pipeline-mechanisms.md + spec/silhouette-anchor-mechanisms.md + spec/material-calibration-mechanisms.md | detail/world-director + detail/stunning-pipeline + detail/silhouette-anchor + detail/material-calibration |
| 冰封人物/冰壳从胸口裂开/冻结状态读不清† | spec/frost-shatter-mechanisms.md | detail/frost-shatter |
| 在线站只看到空壳/宣称深挖没证据/闭源镜像能不能用/分母对不上 | spec/browser-code-evidence-mechanisms.md | detail/browser-code-evidence（证据五档+加载分母+镜像许可+分母冲突+能力门+变体分母+目标URL） |
| 百万个体 GPU 常驻/compute 剔除光栅/烟花分型导出 | spec/residen3d-mechanisms.md | detail/residen3d |
| 鱼类图鉴/物种发现/巨型子集† | spec/clearwater-fish-mechanisms.md | detail/clearwater-fish |
| 夜泳池/水下灯/静水夜场† | spec/night-pool-mechanisms.md | detail/night-pool |
| 捏破织物/张力表/抽丝破口复原† | spec/filament-lab-mechanisms.md | detail/filament-lab |
| 技能自评/规格重复孤儿/装载预算/配对增益账/题集门/分母快照 | spec/skill-eval-mechanisms.md（R63） | detail/skill-eval |
| 规则越堆越慢/档位怎么选/上下文爆了/长跑烧钱/静帧对动起来错 | spec/astra-studio-mechanisms.md | detail/astra-studio |
| 发块转 groom/引导线子发/发卡预算/发旋流向†（只读 README） | spec/any-hair-mechanisms.md | detail/any-hair |
| 水族箱鳍鳞步态/玻璃污垢/有界介质 | spec/aquarium-mechanisms.md | detail/aquarium-kernels |
| 外部资产库接入/许可逐件判定/清单闭包/入场归一 | spec/asset-library-mechanisms.md | detail/asset-library |
| Astra 图谱 439 例机制（时间状态层/溯源账/逆问题区间/千人群集/软体压溃） | spec/astra63-atlas-mechanisms.md | detail/astra63-atlas |
| 图谱五例打磨剂量（贴坡符号/亮面积/post 三硬规则/徽章化） | spec/atlas5-polish-mechanisms.md | detail/atlas5-polish |
| 补丁工坊/认领租约/精确锚定/双轨交付刷新重放 | spec/battleworld-mechanisms.md | detail/battleworld |
| 水上摩托喷射转向/滑行抬升/波面腾空† | spec/blue-velocity-mechanisms.md | detail/watercraft |
| 粒子 CPU/GPU 选型/法线烘焙内存账/动画焦散 | spec/ca-unity-mechanisms.md | detail/ca-unity |
| 服装 XPBD 子步/系带状态机/版型裁切/透肤层†（专有只读 README） | spec/cloth-lab-mechanisms.md | detail/cloth-lab |
| Codevember 精确循环/烘焙容差/场驱动成形 | spec/codevember-mechanisms.md | —（机制账，生成件查 asset-index） |
| VFX 预设目录治理/稳定 ID/种子回放/表面反应矩阵†（只读文档） | spec/eteru-vfx-mechanisms.md | detail/eteru-vfx |
| 解析体积火焰/蔓延三通道/防火带/回火 | spec/fire-mechanisms.md | detail/fire-kernels |
| 针织撕裂/逐列脱针/股线级联传载 | spec/flexora-mechanisms.md | detail/flexora |
| 粒子流体 SPH/FLIP/APIC/白水三态/屏幕空间厚度 | spec/fluid-mechanisms.md | detail/particle-fluid |
| 程序化食物状态/年代错置门/cook-age 绝对量 | spec/foods-mechanisms.md | detail/foods |
| 脆弱内嵌物挖掘/锤击分级损伤† | spec/fragile-excavation-mechanisms.md | detail/fragile-excavation |
| GameDev-AI 全站对照（战争迷雾/UV 笔刷/Panini/调色套件） | spec/gamedev-catalog-mechanisms.md | detail/gamedev-catalog |
| 雪地轨迹压痕体积守恒/封面首帧保真门 | spec/gamedev-increment2-mechanisms.md | detail/snow-trail |
| 溶解/菲涅尔边光/MatCap/流向图/三平面/薄膜 | spec/gamedev-material-mechanisms.md | detail/material-effects |
| 3DGS 资产提取/格式账/EWA 投影/look 切换换资产 | spec/gaussian-splat-mechanisms.md | detail/gaussian-splat |
| 可重光照 3DGS/体积 SSS 有限体积扩散/绕数占用/传输基/OLAT 数据账 | spec/vols-gs-mechanisms.md | detail/vols-gs |
| 原石研磨四账/双工具门控/过磨损伤/光学家族†（85 种快照见规格） | spec/gem-polish-mechanisms.md | detail/gem-polish |
| 宝石目标形塑形/欠削过削双账/引导线† | spec/gem-shaping-mechanisms.md | detail/gem-shaping |
| 风筝耦合/表观风/绳垂度/蓄力跳† | spec/kitesurf-mechanisms.md | detail/kite-rider |
| 作画风 2D 特效/帧纯函数/コマ打ち/时间 warp/転換覆盖场 | spec/koukani-fx-mechanisms.md | detail/cel-fx |
| 湖畔像素烟花/像素量化火花/湖面波场倒影†（通则原创不称复刻） | spec/lakeside-fireworks-mechanisms.md | detail/lakeside-fireworks |
| 线性施法瞄准状态机/米制 SDF 指示器/front 解析时钟 | spec/linear-casting-mechanisms.md | detail/linear-casting |
| 游戏 VFX 玩法可读性（主次分离/判定对齐/明度预算/视觉计时器，特效题先过此门） | spec/lol-vfx-mechanisms.md | detail/lol-vfx |
| 密度迭代负结果：边缘密度饱和判据（接近分不是质量分） | spec/loop10-density-mechanisms.md | detail/loop10-density |
| 循环打磨负结果：剂量阶梯/边际递减/指标博弈护栏 | spec/loop30-polish-mechanisms.md | detail/loop30-polish |
| 地牢连通审计/反应表面/蒙皮装配审计（MengTo 增量） | spec/mengto-increment-mechanisms.md | detail/mengto-increment |
| 3D 资产生产分工路由（代码/图转3D/动捕）/三视图门/入场清理序/评审防放水 | spec/motion-factory-mechanisms.md | detail/motion-factory |
| 深挖分母/票据验真/评审校准/发现账本闭环（code2video） | spec/nano-code2video-mechanisms.md | detail/nano-code2video |
| 四角色防火墙/敲除验证/结果记账/影片三档验收 | spec/nanolize-mechanisms.md | detail/nanolize |
| 无尽夜河/直布局环弯折/解析雾积分/涌光前锋 | spec/neon-river-mechanisms.md | detail/neon-river |
| 一平方米触感小景/扫风涟漪/拽布应变/融霜开花† | spec/one-square-metre-mechanisms.md | detail/tactile-patch |
| AI 原生引擎生产账/确定性战斗可解性/草稿应用双态门/导出闭包 | spec/op-nova-mechanisms.md | detail/op-nova |
| Opus 六仓增量（验收即玩法/笔势识别/体素贪心/针织浇铸守恒） | spec/opus56-6repos-mechanisms.md | detail/attract-contract、detail/gesture-recognize、detail/voxel-mesh、detail/thread-craft |
| Opus 图谱 72 例真新件（钓鱼账/取景修复/力矩反推/莫比乌斯行走） | spec/opus56-atlas-mechanisms.md | detail/opus56-atlas |
| 榜单九项：环境能力清单/效果反推仿真/动效范例锚定/品牌规格/体感倾斜/风格领地/MCP 管线/提示词溯源/子智能体分工 | spec/opus56-list-mechanisms.md | detail/opus56-skill |
| 感知世界（hero 远景交接/单相位时钟谐波分潮/光谱错位采样/感知波场） | spec/perceptual-world-mechanisms.md | detail/perceptual-kernels |
| 管浪冲浪风险收益/尺度压迫/菜单即演示 | spec/pipeline-surf-mechanisms.md | detail/surf-tube |
| 像素表面相场/内在几何反推/亲和到达场/调色板守恒 | spec/pixel-phase-mechanisms.md | detail/pixel-phase |
| 像素小世界/EPX+mip 投票/动态部件合并/剪影防重 | spec/pixel-world-mechanisms.md | detail/pixel-world-kernels |
| 泳池后室模数房间图/静水反射焦散分账†（不声称复刻） | spec/poolroom-mechanisms.md | detail/poolroom-kernels |
| 玻璃杯具液体剖面反解/焦散集束预算/标签包角†（厂商介绍文未试用） | spec/prism-forge-mechanisms.md | detail/prism-forge |
| 程序化网格属性契约/切线跟 UV/接缝复制焊接/空间殖民管道（README 层） | spec/procedural-mesh-mechanisms.md | detail/procedural-mesh |
| 实时画面真值量测：线性 HDR 对账/冻时间采序列/降噪 settle/能力探针 | spec/rayengine-mechanisms.md | detail/ray-measure |
| 命名坐标系代数/可执行关节/构造标签存活/静态就座 | spec/sand3d-mechanisms.md | detail/assembly-frames |
| 雕刻笔刷即配方/统一影响钩子/属性保全账/重拓扑选型 | spec/sculpt-forge-mechanisms.md | detail/sculpt-forge |
| 分镜头元素缺口（镜头光晕/裁剪构建/嵌套介质色散/VAT 预算/SDF 文字） | spec/shot-element-mechanisms.md | detail/shot-elements |
| 穿着织物局部接触投影/撕裂双门/润湿层 | spec/silk-shade-mechanisms.md | detail/fabric-contact |
| 嵌套透射盒阵列：125 立方体/黄铜框/磨砂壳/苔藓小花组装账† | spec/terrarium-mechanisms.md | detail/nested-transmission |
| 双模式主题包/token 对比度矩阵/壁纸分区† | spec/theme-pack-mechanisms.md | detail/theme-pack |
| 程序化小行星/气候三来源/Whittaker 覆盖序/晨昏线单源 | spec/tiny-planet-mechanisms.md | detail/tiny-planet |
| 异种护送/昆虫步态鞘翅状态机/移动域槽位† | spec/tiny-wild-mechanisms.md | detail/insect-escort |
| 粒子玩法触发增量（蓄力终端/拖尾/Cast拦截/聚集/定向冲击/回放/技能池/网格碰撞纯核） | spec/tsubunova-increment-mechanisms.md | detail/tsubunova-increment |
| VFX 引擎层：欧拉气体体积链/持久损伤场/光谱大气 | spec/vfx-forge-mechanisms.md | detail/fluid-kernels、detail/volume-kernels、detail/scar-reveal、detail/spectral-air |
| 可变速率光追预算账/历史累积/可重光照高斯配对 | spec/vrrt-mechanisms.md | detail/vrrt |
| 风格化水九look/焦散变泡沫网格裂缝/浮盖/像素水/熔岩冰沼泽水 | spec/stylized-water-mechanisms.md | detail/stylized-water |
| 舒适水/解析碎浪上涌/携带泡沫/蕾丝泡沫/风区强制/尾流预算/多水体 | spec/cozywater-mechanisms.md | detail/cozywater |
| 形成过程材质/树皮开裂沉积节理/语义副产品/贴图栈oracle/参考拟合/整块切面/足迹平均/sun-time/描摹压缩/事件地面/面板制造构图/微观统计指纹/带限细节/蒸馏政策 | spec/matsynth-mechanisms.md | detail/matsynth |
| 水实验室分层开关 DAG/拆解巡游/双求解器同源/泡沫含气历史†（只读 README） | spec/water-lab-mechanisms.md | detail/water-lab |
| 品味流程三旋钮/单方向纪律/逐机位参考/固定机位检查/slop 清单 | spec/world-taste-mechanisms.md | detail/world-taste |

| 借不到主体/图转3D验收/剪影认不出/人机甲车静物SDF配方 | spec/shape-parallel-subject-mechanisms.md（PARTIAL） | detail/shape-parallel-subject |
| 借真模型/CC0模型源许可/借件五查/身份错配/glTF入场审计/主体环境分开选路/prompt禁资产 | spec/borrowed-model-intake-mechanisms.md（PARTIAL） | detail/borrowed-model-intake |
| 皮革/肉质/发卡毛发/清漆车漆过程贴图/微观三平面/足迹淡出 | spec/material-parallel-mechanisms.md（PARTIAL） | detail/material-parallel-core |
| 质感差/塑料感/微观法线谱/粗糙耦合/高光形状/透光暖带/足迹远近一致 | spec/texture-difference-mechanisms.md（PARTIAL） | detail/texture-difference |
| 粗糙金属发灰/掠射粉体发暗/白炉丢能/Filament OpenPBR 材质运用/车漆丝绒玉雪配方 | spec/filament-openpbr-mastery-mechanisms.md（PARTIAL） | detail/filament-openpbr |
| 后期链序/判图容差/变体爆炸/句柄误用/Filament backend 契约 | spec/filament-mastery3-mechanisms.md（PARTIAL） | detail/filament-mastery3 |
| 启发式学习/反馈改代码/共同错误/候选分歧/选择锦标赛/反馈带宽/协议敏感 | spec/heuristic-learning-mechanisms.md（PARTIAL） | detail/heuristic-learning |
| 历史机关短片/分镜即数据/假剖切/支点组/变换纹理/时间网格/上传验证 | spec/working-history-mechanisms.md（PARTIAL） | detail/working-history |
| PBR材质库/语义遮罩掉漆/高度契约/外观统计目录/ZIP随机读/agent选材质 | spec/cory-pbr-mechanisms.md（PARTIAL） | detail/cory-pbr |
| 单图变PBR平面/立面贴片/语义mask粗糙覆盖/深度位移预算/远程推理任务 | spec/plane-to-pbr-mechanisms.md（PARTIAL） | detail/plane-to-pbr |
| 模块化建筑件/typed socket拼接/WFC生成/邻居join parts/叠层接缝/四区tint换肤/石皮砌体 | spec/fantasy-castle-kit-mechanisms.md（PARTIAL） | detail/fantasy-castle-kit |
| X理论扫荡/技能删减三样/分数CI/裁判校准/配置锁/可见性位掩码/递归倍增模糊/冲击帧/juice预算 | spec/x-theory-sweep-mechanisms.md（PARTIAL） | detail/x-theory-sweep |
| PBR展现/材质看不见/塑料感/env高光形状/金属洗白/清漆深度/舞台bypass | spec/pbr-showcase-mechanisms.md（PARTIAL） | detail/pbr-showcase |
| 自己生成精细形体/距离场融合分档/参数曲面放样/生物锚点/表面吸附/厚度吸收/壳层体积档位 | spec/self-form-mechanisms.md（PARTIAL） | detail/self-form |
| 照片材质/CC0真贴图入场/选材审计/三平面/细节法线分层/HDRI展现/果冻绒毛金属瓣选 | spec/photo-material-mechanisms.md（PARTIAL） | detail/photo-material |
| glTF/glb资产导入/材质通道打包/alpha模式/accessor合法性/骨骼变形动画审计 | spec/gltf-core-mechanisms.md（PARTIAL） | detail/gltf-core |
| glTF材质扩展/KHR_materials/ior与specular换算/volume吸收/dispersion/variants/texture_transform | spec/gltf-material-extensions-mechanisms.md（PARTIAL） | detail/gltf-material-extensions |
| glTF导入准入/GLB解析/灯光单位/量化/实例化/动画指针/压缩声明审计 | spec/gltf-extensions-mechanisms.md（PARTIAL） | detail/gltf-extensions |
| PBR44类材质逐类审计/参数甜区/clearcoat同糙/F0口径/glTF lossy/env逐类债 | spec/pbr-materials-44-mechanisms.md（PARTIAL） | detail/pbr-materials-44 |
| PBR瓣全集/哪瓣管什么/glTF转Filament/OpenPBR/Three丢什么/贴图通道ORM/sRGB线性 | spec/pbr-lobes-mapping-mechanisms.md（PARTIAL） | detail/pbr-lobes-mapping |
| 真反射平面下泄漏/体积雾froxel/可分离SSS扩散 | spec/light-parallel-optics-mechanisms.md（PARTIAL） | detail/light-parallel-optics |
| skill臂比bare暗/开阴影色调映射暗部塌/先补光剂量 | spec/cases-parallel-light-dose.md（PARTIAL） | detail/cases-parallel-light-dose |
| 上游增量判定/步态滑步/参考帧预算/切面称重同场/空壳证据升级 | spec/absorb-parallel-upstream-mechanisms.md（PARTIAL） | detail/absorb-parallel-upstream |
| 路由误触发/资产裸名/花纹斑纹占比失控/机制写了走不到 | spec/detail-polish.md R2+R81 | detail/base-parallel-wiring（routePlan/patternRGBAFixed/wiringAudit）、detail/routing-precision、detail/pattern-texture（本体移植待用户点头） |
| 评测能不能真跑/评审独立性/盲评翻转/指标防刷分/结论封顶 | spec/eval-parallel-mechanisms.md（PARTIAL） | detail/eval-parallel-gates |
| 多尺度形体/结构拓扑支撑连接/几何交界穿插悬浮/材质距离响应/环境耦合湿尘磨氧/透射薄膜次表面各向异性/光照层次/自然分布聚集竞争 | spec/generation-quality-mechanisms.md（PARTIAL） | detail/generation-quality、detail/structure-runtime、detail/material-light-runtime、detail/distribution-runtime |
| 评审意见定位到对象区域/多视角结构诊断/材质灯光曝光根因判别/修复策略单变量/局部修复保护焦点构图/候选选优校准 | spec/visual-diagnosis-loop-mechanisms.md（PARTIAL） | detail/visual-diagnosis-loop、detail/diagnosis-executor |
| 独立测试集冻结防泄漏/等预算四组对照/完整场景GPU帧时测量 | spec/eval-freeze-four-arm-mechanisms.md（PARTIAL） | detail/eval-freeze、detail/four-arm-eval、detail/eval-runner、detail/scene-gpu-account |

| 灯/窗/发光核心层级/呼吸光 | spec/color-and-light.md | helpers/emissive-ladder |
| 弹性杆/绳索扭转/发丝弹簧/螺旋缠绕 | spec/codevember-mechanisms.md | systems/der-rod |
| 瀑布水帘/材质预设直选 | spec/water-rendering.md | materials/presets/water-curtain、materials/nature、materials/built、materials/organic、materials/extended |

| 构图锚点/视觉重量失衡/比例审计/参考图采样/尺度审计 | spec/visual-design.md | detail/composition-anchor、detail/composition-balance、detail/proportion、detail/reference-sampling、detail/scale-audit |
| 审计缩分母/细节审计/植被复制审计 | spec/verification-pipeline.md | detail/audit-gate、detail/detail-audit、detail/vegetation-audit |
| 刻面法线/表面起伏/UV极点挤压/OKLCH色彩/色彩内核 | spec/color-and-light.md | detail/smooth-normals、detail/surface-relief、detail/uv-pole、detail/oklch、detail/color-kernels |
| 水体高度场/水风格/水母/建筑构件/木构件/年代风格/实例梯度/接触真实感 | spec/water-rendering.md | detail/water-heightfield、detail/water-style、detail/jellyfish、detail/building-parts、detail/timber-kit、detail/era-genre、detail/instance-gradient、detail/contact-realism |
| 精确循环/膜融合拓扑/海洋GPU/光追门/冲流细节泡沫/体积云 | spec/render-systems.md | systems/exact-loop、systems/membrane-topology、systems/ocean-gpu、systems/portal-gates、systems/swash-detail、systems/swash-foam-sea、systems/volumetric-cloud |

标准形体件 forms 共 17 件（当场新写有机形体必团块，优先组装）：forms/boat、forms/building、forms/camel、forms/conical-mass、forms/distant-ridge、forms/factory（工业厂房 PARTIAL，spec/coverage-gaps.md §4）、forms/fish（鱼/鳐 PARTIAL §2）、forms/grass-clump、forms/kit（共享核：种子 RNG/放样/合并/噪声位移）、forms/palm、forms/person、forms/pine、forms/rock、forms/sdf-form（SDF 融合+四足配方，spec/geometry-theory.md §12）、forms/stone-piece（PARTIAL，spec/geology-assets.md §15）、forms/tent、forms/tree（阔叶四冠形，spec/vegetation-and-forms.md §37）。

## 反模式（命中即停下修正）

巨型单文件无模块界、魔法数无来源、全局可变构建状态、RNG 顺序耦合、时间常量多处重复、导出靠字符串截断、恢复只看文件存在、搜索调参过拟合、无规格参数微调、把热度/自述当质量、代理量偷换、风格混搭（卡通形体+写实材质语言不统一）。细目与检查点见 spec/pitfalls.md。

## 流程：路由 / 规格 / 生成 / 反馈审计 / 修正协议 / 引擎分层

完整规则见 routing/process-detail.md。

- **路由**：档位（Lite/Standard 默认/Pro）+原型（空间复原/可玩世界/风格影片/系统模拟/音视频分析/静态/研究型）同一步定，启用表 spec/routing.md；画面类先 1.5 视觉设计、1.6 主体结构研究（八步，spec/object-analysis.md）再 declare；资产优先组装 catalog/asset-index.md，不从零发明；四要素 Outcome/Constraints/Verification/Stop 缺一不开工。
- **规格 WorldSpec**：动手前落盘实体/空间（米制/坐标系）/时间/规则/风格/镜头/声音/验收（模板 spec/spec-templates.md）；生产规格 = 愿望+测量工具+gate+失败判据+成本记录；定一个可量化不变量作收敛锚；StyleRecipe 锁骨架放画风、检索只用机制词最多 3 候选；declare 落盘数值靶+预算档+conceptId/subjectBudget（起始 50/20/15/10/5）/assetRoute；常量带单位与来源分级 measured/derived/estimated/tuned/artistic。
- **生成**：场景先落实形成机制/尺度/对象关系（spec/scene-representation.md），灰模认不出先查机位与结构；DSL 基元实例化或按材质合并，模板锁比例、随机小扰动，材质采样锚定局部坐标+稳定 part ID；资产优先、混合体逐项声明来源；降级只降采样/探针/阴影/分辨率，不降真实性；灰模 FAIL 禁特效补偿；有机主体先声明形体表示（spec/geometry-theory.md），部件拼装只作配角/机械件。
- **反馈审计**：每机制 check/bypass 双对照；PASS 前逐项执行 spec/audit-checklist.md 八项报数值，未做只能 PARTIAL，构造恒等式不算测量、代理量偷换即 FAIL；查全状态连续性、附着碰撞、规格漂移、内容回扣 prompt；交付前亲眼看首帧与诊断帧、五维自评，机械门只判错不判优，两表并列不合并。
- **修正协议**：按诊断选改动层，机位能解决先换机位，多机位仍读不出回结构；一轮一个机制变量，改前留回滚点，keep/change 限定改动面，逐轮日志假设→改动→验证→去留；画面修正走 VRE 回环（竞争假设单变量淘汰）；两级候选常态化，选优后只修 FAIL；停机三选一。
- **先验外化**：检索组装带标签资产、依赖闭包打包、漂移机器检查、像素断言+负对照、held-out 防过拟合、预算做成物理定律（spec/prior-externalization.md）。
- **引擎分层**：spec/ 与 catalog/（44 类材质）引擎无关，先读这层；适配层只有 adapters/threejs/（THREE 注入），移植按 spec/engine-adapter.md 重写生成件、保留纯函数核，MAGE 未适配；tools/ 11 件必备门使用 Node 内置模块，独立 GPU 验证还需 Chromium 浏览器；tests/ 纯函数核单测。

## 全流程链总览

适用阶段按 spec/routing.md「启用阶段表」判定：画面类启用 1、1.5、1.6、2–11 全段；研究型只启用路由/declare/规格/IR/审计/停机，画面段不适用非跳过；适用段跳过声明并降 PARTIAL。机械门判可测项、亲眼判画面、独立评审判优劣，三者不混。VRE 是段 9/10 的执行方法。完整表见 routing/process-detail.md。

| 段 | 输出 | 判据与 FAIL 处置 |
|---|---|---|
| 1 路由 | 档位+原型+启用表+资产清单+trigger plan（specLoad 预算） | 批量/对比先过 trigger 预检，超预算/必读缺失 FAIL、无 specLoad 封顶 PARTIAL；超预算减题数不降档位 |
| 1.5 视觉设计 | 概念方案集+选优记录+胜案（输案留档） | 六维至少三维真不同，同骨架换光色是段 4 变体；同质凑数重定案，全灭换输案不原地深挖 |
| 1.6 主体结构研究 | 对象规格五组+身份特征+逐结构表示选型 | 身份签名非形容词、部件非团块；FAIL 回补结构研究，身份靠发光/颜色撑回 1.5 |
| 2 declare | 数值靶+预算档+不变量+保真清单与三声明 | 有参考先采样抄靶禁凭印象；默认预算顶 desktop 三角 1.5M/draw 300，declare 顶是硬顶 |
| 3 灰模形体门 | 灰模帧+中性光结构帧+参考对照 | 轮廓可命名、结构逐件真实存在；FAIL 回 1.6，禁特效补偿，两轮未过回 1.5 |
| 4 多候选 | 变体轴（Standard 3/Lite 1/Pro 3–5） | 变体真不同、量表与地板维预声明；全灭回 1.5，不凑数不深挖 |
| 5 生成组装 | 可运行产物（逐候选出帧） | 资产优先组装、混合体来源逐项声明；主体结构问题回步 6 不就地打补丁 |
| 6 渲染质量链 | 达标帧+保留关记录 | 结构关过后才查材质，特效后轮廓仍可读；保留 FAIL 逐层定位回材质/光照/合成层 |
| 7 机械门禁 | lint/perf 报告 | 不超预算、资产尺度 0.4–2.5x、机位不埋坡；修代码/降级，不改口径 |
| 8 像素/帧门 | frame/pixel/density/separation 报告 | 负对照须 FAIL 才算门有效；无框/无输入记 UNVERIFIED 不假 PASS；回段 5/6 修画面不调阈值 |
| 9 独立评审选优 | 五维质量+地板维+五维卓越评分、胜者、VRE 差异清单 | 正式选优至少两名独立评审原始盲评分；无胜者回段 4，「正确但平庸」回 1.5 |
| 10 只修 FAIL | 修正版+知识五级登记 | 竞争假设单变量淘汰，禁直接改最终版；同项两轮无提升转停机归因 |
| 11 停机/报告 | 结论+成本账+未验证清单 | 达标/连续两轮无提升/预算耗尽三选一；不达标如实报，不缩分母不改口径 |

## 参考文件

逐份用途、来源与 PARTIAL 状态见 routing/reference-files.md。全部 spec 名单见 SKILL.md；细节打磨 spec/detail-polish.md（R1–R111）。

目录与工具（开工常用；systems/contact-patch、detail/motion-beat、detail/final-audit 单测 tests/final-audit-motion-contact.test.mjs）：

| 文件 | 用途 |
|---|---|
| catalog/asset-index-detail.md | 资产逐件机制、规格与单测详情 |
| catalog/asset-index.md | 资产索引：题材词→生成件、精确度标签、来源 |
| catalog/material-catalog.md | 44 类材质参数目录 |
| catalog/asset-evidence.md | 资产来源与证据档案（当前状态以 asset-index 为准） |
| catalog/test-coverage.md | 单测覆盖与 PARTIAL 标注、直引覆盖计数 |
| tools/gpu-verify.mjs | 独立 WebGL2 硬件验证，软件渲染不得计硬件通过 |
| tools/first-draft-gate.mjs | 一稿门禁 target/form/lint/perf/candidates 五子命令 |
| tools/frame-gate.mjs | 首帧门：空画面/全黑判定+构图 lint+光照四维像素审计 |
| tools/pixel-assert.mjs | 像素断言：暗/过曝/主体/色板，负对照须 FAIL |
| tools/density-gate.mjs | 密度审计门，缺指标 PARTIAL |
| tools/subject-separation-gate.mjs | 主体分离门，已接入 verify L1；无框 UNVERIFIED/PARTIAL 不假 PASS |
| tools/drift-check.mjs | 文档-代码漂移检查：引用存在/计数对账/孤儿可见 |
| tools/verify.mjs | 验证通路单一入口 --level smoke/standard/full，含 trigger 预检与组装账对账 |
| tools/material-floor-gate.mjs | 材质地板门（PARTIAL 待 held-out 材质盲评） |
| tools/score-calibration-gate.mjs | 自评校准硬门：自评扣 0.4、差>0.2 冻结复评（PARTIAL） |
| tools/prompt-fidelity-gate.mjs | prompt 保真门+表示默认+密度预算+HUD 纪律+构图三声明，已接入 verify L1；查声明不查像素 |

## Detail Files

- `routing/reference-files.md` — 全部参考文件逐份用途、来源与许可证口径、PARTIAL 状态（六组）；查某份 spec 的边界、来源或状态时用 `muse.read` 打开。
- `routing/process-detail.md` — 流程各段完整规则（路由/规格/生成/反馈审计/修正协议/先验外化/引擎分层）与全流程链完整表；执行某一段、或判据与 FAIL 处置拿不准时用 `muse.read` 打开。
