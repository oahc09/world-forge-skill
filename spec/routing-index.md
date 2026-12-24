# 路由索引（原 SKILL.md §8 与参考文件表下沉，2026-12-24 入口瘦身）

入口 SKILL.md 只留流程与紧凑索引；题材→主 spec→生成件路由表、反模式细目与逐份参考文件用途在此。内容与下沉前逐字一致，未删减。

## 8. 渲染系统层路由（题材/问题 → 主 spec → 生成件）

标准 PBR 各引擎同族，差距在系统层；先按表读主 spec，再组装生成件（路径相对 adapters/threejs/，索引 catalog/asset-index.md），最后映射到目标引擎等价机制（映射表 adapters/threejs/README.md，显式 API 映射查 spec/explicit-api.md），不固化为特定引擎。渲染质量总链入口 spec/render-quality.md；踩坑检查点 spec/pitfalls.md。

| 题材/问题 | 主 spec | 生成件 |
|---|---|---|
| 色彩互抢/曝光随手/阴影糊飘/接触发飘/饱和回收过暗 | spec/color-and-light.md（与 render-systems/artistic-assets 冲突以其为准，饱和×亮度联动 §12）+ spec/color-management.md | systems/lighting、systems/shadow-system、systems/contact-patch（方向接触影主实现，单测tests/final-audit-motion-contact.test.mjs）、systems/ambient-system、systems/gi-system、detail/color-order、detail/value-gradient、detail/sat-lum（饱和联动标定工具，rerun11 盲评输/平不叠终版，数值 COUPLED≠感知赢） |
| 布光/IBL/程序化 PBR 三图/相机表 | spec/render-systems.md | systems/lighting（makeEnvIBL 环境主推）、systems/filament-system、systems/pbr-texture、systems/post-system、helpers/camera-table；helpers/envmap-darkband 降格棚拍窗条专用档 |
| 天空/背景/云星 | spec/render-systems.md | systems/skybox（主推）；helpers/gradient-sky 降格极简档（纯渐变+太阳盘） |
| 光照原理/物理单位 EV/HDR/GI 选型 | spec/lighting-theory.md | systems/gi-system、systems/filament-system |
| 材质参数/配方/物品-材质匹配/材质扩展 | spec/light-and-material.md、spec/material-recipes.md、spec/material-extensions.md（Filament 基准）、spec/openpbr-mechanisms.md（OpenPBR 互操作+补瓣：EON/F82/coat 变暗/薄壁/双向转换），参数表 catalog/material-catalog.md（44 类） | materials/material-router、detail/filament-brdf、detail/openpbr、materials/presets/* |
| 水面/水下/焦散/泡沫/岸线 | spec/swash-system.md | 近岸冲流：浅水干湿/双涌浪/湿沙痕/侵蚀，PARTIAL |
| spec/water-rendering.md | systems/water-system（池塘/近岸主推）、detail/water-body、detail/caustics、helpers/reflector（真平面倒影主推原语）；materials/presets/water 降格开箱双层近似 |
| 海洋/涌浪/白浪/海平线 | spec/water-rendering.md §19（FFT 谱三级联/双列海况/λmin 泡沫历史/Jerlov 扩散透光，PARTIAL 已实渲标定2026-12-17/未独立盲评） | systems/ocean-system（CPU IFFT 参考实现，GPU compute 为移植路径） |
| 近岸冲流/爬滩/湿沙痕/沙侵蚀滑塌/挖沙塑形 | spec/swash-system.md（浅水面水深干湿/松弛带双涌浪/Culmann 壁高/MPM 输沙，PARTIAL 单测+实渲2026-12-18/未独立盲评） | systems/swash-system（CPU 参考实现，GPU ping-pong/compute 为移植路径） |
| 玻璃/棱镜/宝石/冰/透射（禁 opacity 冒充） | spec/transparent-media.md | systems/transparent-system、systems/material-identity（冰/雪/月身份三图同源；嵌套真透射 rerun11 盲评输不叠终版，慎用；旧 glass 预设已退役 archive/） |
| 彩绘玻璃/铅条玻璃体/玫瑰窗光束/染色阴影/玻璃动物投彩 | spec/stained-glass-mechanisms.md（光视角双层染色+铅条片场+切体装配+投彩幻灯+同源体积光束，PARTIAL） | detail/stained-glass |
| 岩石/地形/崖面/talus 裙/水系避让/团块删株 | spec/geology-assets.md + 三份 detail（见参考文件） | forms/rock、forms/stone-piece（单石过程形态/同源破裂 PARTIAL，§15）、forms/distant-ridge、forms/conical-mass、detail/section-terrain |
| 植被/草/散布/建筑材质 tile 标定 | spec/vegetation-and-forms.md | systems/vegetation-system、systems/grass-system、systems/building-material-system、forms/tree（阔叶乔木） |
| 叶幕成墙/林隙天空窗口/逆光透叶/光斑光束不对位 | spec/canopy-system.md（空隙一等实体四类+四指标+遮挡一场三用，PARTIAL） | systems/canopy（Forest>Stand>Crown>Branch>Cluster>Leaf，gapDose=0 叶墙 bypass） |
| 地面单色平/树岩插地无落地/水岸硬切/落叶碎石均匀撒 | spec/ground-contact-system.md（Environment Field 单一事实源+地表材质/接触/湿带/环境散布四机制，PARTIAL） | systems/environment-field（高度/坡度/距水/tau/湿度/散布势+自定义通道/墙脚·路径·背风势工厂）+systems/ground-contact（B/C/D/E，地面位移/kinds 注入/pathBand，dose=0 bypass；接触影复用 systems/contact-patch） |
| 粒子/后处理链序/bloom/DOF/SSAO | spec/particles-and-post.md（§1.9 事件特效:解析路径族+力场扰动重积分scrub一致/PIC气体/事件链/拖尾/LOD;§1.10 Unity VFX映射+画面成立层+画面验收门,PARTIAL） | systems/particle-system（常驻氛围）、systems/particle-fx（事件特效）、systems/vfx-recipes（十二道配方）、systems/vfx-gameplay（玩法向九族:预警/光束/斩击弧/投射物生命周期/冲击帧/互动雾/黑洞/法阵喷发/齐射,§1.11）、systems/impact-kit（冲击力层:五拍包络/trauma震屏/三值色板/次级层,§1.12）、systems/slash-fx（斩击trait派生:性状派生层剂量/刀路扫掠面/破碎波/flipbook契约,§1.13）、systems/aim-casting+detail/linear-casting（玩家瞄准/skillshot:米制SDF箭头+落点圈/射程环/front解析时钟/无量纲记录/snap/beam三层/kink折线/灯池预算,spec/linear-casting-mechanisms,PARTIAL）、systems/vfx-forms（实体形态表示:侵蚀壳/隧道/芯晕管/花芽）、systems/vfx-stage（特效舞台三概念案/暗舞台）、systems/asset-detail（资产精细度四档（final=hi 骨+病灶修复+克制光色）：高精PBR四图/侵蚀图集/主体纹理/真凹槽几何，PARTIAL）、systems/post-system |
| 天气/雨雪/雾/风暴锋面/闪电/昼夜季节/湿地面/积雪 | spec/weather-system.md（单一状态源:六控制通道+历史通道+太阳几何+锋面采样+单雾纪律,PARTIAL 已实渲标定/未盲评） | systems/weather-system（状态机+雨丝/雪/接触/雾团/闪电五层+云影/高度雾参数;天空外观仍 systems/skybox、氛围粒子仍 systems/particle-system） |
| 影视级素材/磨损历史/多尺度派生 | spec/cinematic-assets.md | systems/pbr-texture、materials/material-router |
| 齿轮/轴承/连杆/精密机械/拉丝 | spec/mechanical-assets.md | systems/mechanical-system |
| 生物形体/皮肤 SSS/毛羽鳞/姿态步态 | spec/biological-assets.md | systems/tissue-system、detail/feather-layer、detail/animal-gait、detail/person-pose |
| 主体结构/不知用什么表示/团块靠特效掩盖/专项沉淀 | spec/object-analysis.md（1.6 段八步+对象规格模板+轮廓/结构/材质/信息保留四关+选型表） | 按选型表查 catalog/asset-index.md |
| 规则重复/对称过强/等角等距解析痕迹/不知层级与连接关系 | spec/structure-generation.md（morphology 三级+五类 relationships 可测定义+非均匀 CV 剂量+删结构+跨对象检测问句，1.6 段生成方法层，PARTIAL） | systems/morphology（层级节点+关系约束+非均匀采样+删结构，uniformBaseline 作 before/bypass） |
| 灰模形体最终帧消失/信息丢失定位/靠辉光撑/透明吞内层 | spec/diagnostic-views.md（十模式诊断 01轮廓–10最终+逐层定位+丢失签名表）+ spec/object-analysis.md §4 关 4 | systems/diagnostic-views |
| 薄膜曲面花瓣布料翅膀/褶皱花边裙摆海藻/周期形变呼吸脉动 | spec/object-analysis.md | systems/organic-surface（membrane/ruffle/deform 三 API，起始档范围公式） |
| 分支网络叶脉血管珊瑚/柔性曲线毛发藤蔓丝带 | spec/object-analysis.md | systems/branch-curve（段表图+Murray/曲线族管带合并） |
| 厚度透射玉石树脂冰蜡/体积介质森林云雾舞台光雾 | spec/object-analysis.md、spec/transparent-media.md | systems/thickness-volume（厚度场+亮度守卫/slab 层叠，复用 transparent-system 核） |
| 布料旗帜窗帘/鱼群鳐/沙丘尘墙/工业厂房（覆盖缺口四类） | spec/coverage-gaps.md（五组/选型/失败模式/验收，四类 PARTIAL 已实渲标定2026-12-17(§5)/未独立盲评） | systems/cloth-system（verlet/XPBD）、forms/fish（放样+行波+boids-lite）、systems/dune-dust（非对称剖面+尘墙粒子/slab）、forms/factory（锯齿/桁架/烟囱/管道组装） |
| 植物器官 ID/语义纹理/生态分布 | spec/plant-semantic-assets.md | systems/vegetation-system |
| 风格锁/水墨/绘本/低多边形/风格实例 | spec/artistic-assets.md、spec/style-recipes.md | detail/style-unity |
| PCB/面板刻字/线缆/散热/科技密度 | spec/tech-detail.md | systems/tech-detail-system |
| 细节稀疏/平涂/密度分配 | spec/detail-polish.md | detail/density-budget + tools/density-gate.mjs |
| 形体团块/交界生硬/UV 扭曲/LOD/散布均匀/变形 | spec/geometry-theory.md | detail/geometry-kernels、detail/sparse-solver、forms/sdf-form、forms/* |
| 材质闪烁/掠射不亮/远处发平/白炉/大场景阴影 | spec/graphics-foundations.md | detail/render-kernels、systems/specular-aa、systems/taa-system、systems/csm-system、systems/ltc-system、systems/gtao-system、systems/ssr-system、systems/ssgi-system |
| draw 凑不下/剔除/透明穿插/滑步/帧账 | spec/engine-architecture.md、spec/perf-tiers.md §3/§7 | systems/scene-merge（场景级跨组/跨栋按材质签名合并+bake 顶点色，先分档后冻结）、systems/lod-system、detail/engine-kernels、detail/pipeline-kernels、detail/perf-budget |
| 移动端 TBDR/带宽/分档降级 | spec/mobile-tbdr.md、spec/perf-tiers.md | detail/perf-budget、systems/lod-system、systems/post-system（分档） |
| 动态壁纸/自然运动/循环/触摸反馈/帧序列 | spec/motion-system.md | systems/motion-system、detail/motion-beat（单测tests/final-audit-motion-contact.test.mjs） |
| 游戏系统/遭遇/反馈时序 | spec/game-systems.md | detail/motion-beat、detail/gameplay-kernels（软装甲/充能门/时机条/光影解谜/输入位掩码，PARTIAL） |
| 镜头运动/滚动指挥/指针交互 | spec/camera-and-interaction.md | helpers/camera-table、systems/camera-feel（跟随手感/防穿地/前馈取景/负空间取景，PARTIAL 取景子集已实渲/运动手感未验） |
| UI 布局/动效/玻璃控件 | spec/ui-and-motion.md | detail/ui-restraint |
| 2D 光照/sprite 法线生成/alpha 浮雕/面积光半影/RC·HRC | spec/lighting-2d.md（五问题分账/剖面法线/可见性 Tier 0-3/fluence 代数/G0-G7 Gate，GPU 传输与真机 PARTIAL/BLOCKED） | systems/lighting2d（纯 JS CPU oracle：三核归一化/EDT·JFA/RNM/解析可见率/wedge 并集/RC 传输+一跳 bounce/DAG 执行核/deferred 对照/HRC 内存估算，单测 tests/lighting2d.test.mjs） |
| 载具/角色控制器/跳跃缓冲/漂移/轨道制赛车/赛道 AI/步态执行 | spec/astra-gallery-mechanisms.md §2–§3（PARTIAL 单测/未实渲/未独立评审） | systems/locomotion-system、systems/nav-system（流场/视线抄近路/刷怪表/纯追踪）、detail/leg-locomotion（足端轨迹/二连杆 IK/相位钟，PARTIAL 步态姿态已实渲一题/行走时序未验；四足相位表仍 detail/animal-gait） |
| 程序化音景/环境音/脚步/引擎音/合成混响/双耳/混音预设 | spec/astra-gallery-mechanisms.md §4（PARTIAL 单测/未实渲/未独立评审，听感 UNVERIFIED） | systems/audio-scape（PARTIAL，听感 UNVERIFIED；冲流专用仍 systems/swash-audio） |
| 运行时掉帧/自适应分辨率/低配判定/空闲停渲 | spec/astra-gallery-mechanisms.md §5（PARTIAL 单测/未实渲/未独立评审，无真机数据） | systems/quality-governor（PARTIAL；静态预算档仍 detail/perf-budget 与 spec/perf-tiers.md） |
| 卡通/赛璐珞/插画/版画/描边/色阶化/高度色带 | spec/astra-gallery-mechanisms.md §7（PARTIAL 已实渲标定/未独立评审，合成链见该节降格说明） | systems/stylize-system（PARTIAL 已实渲标定；风格语言一致仍 detail/style-unity） |
| 世界包外壳/加载失败阶梯/降级链/回放/房间码/无 GPU 兜底 | spec/astra-gallery-mechanisms.md §8（delivery-kernels：PARTIAL 单测/未实渲/未独立评审；software-raster 单列已实渲标定；契约本体见 spec/camera-and-interaction.md §7） | detail/delivery-kernels（PARTIAL 单测/未实渲/未独立评审）、detail/software-raster（PARTIAL 已作渲染器实渲标定，兼作 Node 确定性参考图 oracle，未与 GPU 交叉验证）、detail/replay-harness（PARTIAL 输入回放验证核：事件表→固定步回放→状态哈希序列→首分歧步定位，§15 第 5 项，只补验证手段） |
| 花器官/瓣面杯形/薄组织透射/玻璃焦散缓存/光线遍历/标定去遮挡 | spec/camellia-mechanisms.md（PARTIAL 单测+held-out实渲/未独立评审） | systems/flower-organ（半径门控瓣面/共享喉部/落座/接触压平）、detail/thin-sheet（透射/shadow-through/介质/薄壳/同瓣传播）、detail/ray-bvh（无栈BVH oracle）、detail/caustic-grid（焦散网格+失效键） |
| portal离轴渲染/平面反射湿面/斜率矩过滤/受控比较/飞行辅助/存储量语义 | spec/vitrine-mechanisms.md（PARTIAL 单测+held-out示意/未独立评审） | detail/portal-render（虚拟相机/斜切近平面/穿越）、detail/planar-reflection（湿润mip/图层代理）、detail/slope-moments（矩过滤/rEff）、detail/comparison-gate（A/B/repeat-A/观察契约）、detail/flight-dynamics（协调转弯/包线） |
| 大场景/多镜头/离线渲染生产爆内存磁盘/并发失控/中间文件爆炸 | spec/production-governance.md（PARTIAL 单测+held-out模拟/未真机生产） | detail/production-governor（并发分波/资产去重/中间文件回收/渲染阶梯/缺帧/增长审计/实例化内存） |
| 概念方向/主体预算/主体独立门/负空间构图 | spec/visual-design.md | —（流程段，无生成件） |
| 画面差在哪不知/评审只给分/改参数碰运气/结论不知可否推广 | spec/visual-reverse-engineering.md（VRE 五阶段：目标分解/当前分解+诊断十模式/差异清单/假设实验/知识五级，段 9/10 执行方法） | systems/diagnostic-views、systems/surface-quality（曲面六项诊断） |
| 外部视觉参考/采样抄靶/混合资产路线 | spec/visual-reference-library.md | tools/first-draft-gate.mjs target |
| 评分闭环/配对盲评/审美审计/卓越量表 | spec/score-loop.md | detail/candidate-screen、detail/final-audit（单测tests/final-audit-motion-contact.test.mjs） |

标准形体件 forms 共 17 件（当场新写有机形体必团块，优先组装）：forms/boat、forms/building、forms/camel、forms/conical-mass、forms/distant-ridge、forms/factory（工业厂房 PARTIAL，spec/coverage-gaps.md §4）、forms/fish（鱼/鳐 PARTIAL，§2）、forms/grass-clump、forms/kit（共享核：种子 RNG/放样/合并/噪声位移）、forms/palm、forms/person、forms/pine、forms/rock、forms/sdf-form（SDF 隐式融合生成件+四足配方，spec/geometry-theory.md §12）、forms/stone-piece（石板/卵石/碎屑过程形态+匹配破裂 PARTIAL，spec/geology-assets.md §15）、forms/tent、forms/tree（recipe 阔叶树四冠形+结构 LOD，spec/vegetation-and-forms.md §37）。

## 反模式（命中即停下修正）

巨型单文件无模块界、魔法数无来源、全局可变构建状态、RNG 顺序耦合、时间常量多处重复、导出靠字符串截断、恢复只看文件存在、搜索调参过拟合、无规格参数微调、把热度/自述当质量、代理量偷换、风格混搭（卡通形体+写实材质语言不统一）。细目与检查点见 spec/pitfalls.md。

## 参考文件（分组，一行一份）

### 流程与验证
| 文件 | 用途 |
|---|---|
| spec/routing.md | 题材路由：原型矩阵、题材词→形式词→资产→模板 |
| spec/object-analysis.md | 1.6 段主体结构研究：识别→真实结构→身份特征→大/中/小尺度→逐结构选表示→独立原型→参考对照→场景组装八步+对象规格模板（水母全例）+简化 vs 高质量对照表+轮廓/结构/材质/信息保留四关+representation 六字段整合与多机位五视图/性能账验收（§6） |
| spec/structure-generation.md | 结构生成（1.6 段生成方法层）：morphology 三级层级+五类 relationships 可测定义+非均匀性 CV 剂量+删结构机制+局部优点保留+跨对象七行构造法与程序化痕迹检测问句+投入分配建议（建议非实测），PARTIAL |
| spec/visual-reverse-engineering.md | 视觉逆向工程 VRE：目标/当前同模板分解+差异清单+假设实验淘汰+知识五级保存，段 9/10 执行方法与回环（非新段），Lite/Standard/Pro 深度分档 |
| spec/diagnostic-views.md | 诊断渲染十模式（01轮廓02灰模03法线04深度05基础色06直接07镜面08透射09无辉光10最终）：逐层定位信息丢失+丢失签名表+跨题材例，关 4 定位工具 |
| spec/visual-design.md | 1.5 段视觉设计：概念 A/B/C 真不同选方向、主体优先预算、主体独立门、两级候选 |
| spec/visual-reference-library.md | 可选外部视觉参考库：包外目录/索引 schema/采样抄靶/禁贴背景红线/两路线验收 |
| spec/spec-templates.md | WorldSpec/IR 模板 |
| spec/first-draft-protocol.md | 一稿协议：数值靶/灰模门/多候选/机械门禁/预算，开工顺序不可跳段 |
| spec/multi-candidate.md | 多候选与维度增益实测（指针件） |
| spec/search-protocol.md | 候选搜索协议：机位/参数/联合/结构回退四组轴、结构硬缺陷触发须 H、§9 选优前置门、选优门防漂移、候选预算与渲染成本（Search8 实测） |
| spec/scene-representation.md | 场景表示与环境关系执行规范：formation 选几何/多尺度三尺度/环境场单一事实源/接触三件套/一场多用联动/结构回退决策表/诊断序与验收（四轮实验转化，机制本体在各专项 spec） |
| spec/representation-routes.md | 表现路线上限：冻结/真实结构/多尺度/参考驱动/混合资产五路线四题盲评实测+路线F真实数据锚定/地标可识别性门/时间盒协议（Astra Worlds六世界，作者自述），PARTIAL |
| spec/audit-checklist.md | 审计八项脚手架，PASS 前逐项报数值 |
| spec/pitfalls.md | 踩坑检查点清单，流程链每段开工前过对应项 |
| spec/director-protocol.md | 导演协议吸收：真三维零欺诈/五级造物/验真微控条/红队Gate/溯源表，冲突取舍已裁决 |
| spec/vegetation-detail.md | 植被实验增量原文（本体 vegetation-and-forms 起始档摘要） |
| spec/water-detail.md | 水体实验增量原文（本体 water-rendering §1-15） |
| spec/first-draft-detail.md | held-out 一稿记录原文（本体 first-draft-protocol §0-6） |
| spec/score-loop.md | 评分闭环：配对盲评/score-to-target/平台期停机/anti-slop/卓越评审量表 §8 |
| spec/validation-protocol.md | 验证协议：无技能/有技能/原版三列对比固化流程 |
| spec/verification-pipeline.md | 验证通路：L0静态→L1机械门→L2复跑对照→L3独立评审→L4终判，单一入口 tools/verify.mjs，跳层声明降PARTIAL |
| spec/theory-and-evidence.md | 理论总纲/归因/原型/验证定数台账 |
| spec/evidence-ledger.md | 效果证据台账（随包）：定数链分母/口径/评审方式+口径警告，引用定数先读 |
| spec/install-and-trigger.md | 安装与触发：各 host 技能目录/触发词/验证触发方法 |
| spec/engine-adapter.md | 引擎适配接口：资产→引擎原语映射/材质参数传递/性能校准/新引擎验收（MAGE 待资料填实） |
| spec/prior-externalization.md | 先验外化增量全录 |
| spec/detail-polish.md | 细节打磨 R1–R38：密度/构图/色彩/形体/接触/机位类型/媒介先行等逐轮维度 |

### 渲染与光色
| 文件 | 用途 |
|---|---|
| spec/render-quality.md | 渲染质量链总入口：精致度逐项核查顺序 |
| spec/render-systems.md | 渲染系统层：布光/物理材质/IBL/阴影/PBR 三图/相机表 |
| spec/color-and-light.md | 色彩与光影：配色秩序/色温/价值梯度/阴影/接触影/IBL 标定 |
| spec/color-management.md | 色彩管理链：色彩空间/tonemap/输出变换纪律 |
| spec/lighting-theory.md | 光照原理层：渲染方程分账/EV/HDR/GI 五代/遮蔽家族 |
| spec/lighting-2d.md | 2D 光照与程序化法线：五问题分账/数据语义/剖面法线/RNM/可见性 Tier 0-3/面积可见率/EDT·JFA/fluence·RC·HRC/G0-G7 Gate/反模式清单（MAGE 审计与真机 BLOCKED） |
| spec/light-and-material.md | 光影材质数值基线 |
| spec/material-recipes.md | 材质配方与足迹衰减律（数值 tuned 待复验） |
| spec/material-extensions.md | 材质扩展：基础 PBR 之外的扩展模型与降级 |
| spec/openpbr-mechanisms.md | OpenPBR Surface(ASWF v1.1.2)对照吸收:slab/layer/mix 结构+42 参数全表与 44 类/Filament 缺口账+EON 粗糙漫反射/F82 金属边缘/coat 吸收变暗粗糙化/体积系数/Abbe 色散/薄壁/fuzz 语义差/双向转换 lossy 清单(规范只读原创实现,PARTIAL) |
| spec/perceptual-world-mechanisms.md | 四链接方法论提炼:hero/远景交接+weather四通道(cloud-atlas MIT)/单相位时钟+谐波分潮+循环闭合(tideclock无许可只学思想)/光谱错位采样+等值带+尺度揭示(tornasol无许可)/感知波场+距离步态逆解+分层快门(spider-view无许可),原创实现PARTIAL |
| spec/shot-element-mechanisms.md | 分镜头渲染元素对照盘点(十镜头逐项覆盖与缺口)+缺口九核:镜头光晕/参数曲面/裁剪构建/嵌套介质Cauchy色散/液滴弯月面/VAT烘焙预算/体积降级/镜头转场/SDF文字,实时降级阶梯落账(用户对照表,原创实现PARTIAL) |
| spec/pipeline-contracts.md | 六技能框架对照吸收:坐标系契约(手性/单位/版本锁定)/拼接板账/画质+帧时双门(SSIM+瓶颈树)/镜头元数据契约,主体已覆盖只补真缺口(原创实现PARTIAL) |
| spec/gem-polish-mechanisms.md | frontiergames《ひとつぶ》宝石研磨提炼(原站JS空壳+介绍文):研磨场四账皮/雾/永久云/粉尘+双工具门控(粗磨雾地板/细磨被皮挡)+过磨heat预警损伤双账鉴定+未磨区引导转位+光学家族核(星光/猫眼/变彩/条纹)+图鉴宝石箱账(原创实现,PARTIAL) |
| spec/gaussian-splat-mechanisms.md | 3DGS提取协议(live browser网络抓资产/look切换判定/签名URL不落盘)+格式账(PLY激活前值/.splat32B无SH/SPZ NGSP/SOG清单/KSPLAT弱证据)+EWA投影/排序确定性/前到后合成+.spz资产族账(浏览器实测look换资产非着色层,逐look审计/缓存键/原子切换,PARTIAL) |
| spec/opus56-list-mechanisms.md | Opus56榜单技能相关深挖:checkpoint进化/年代×类型/活城市/过度自检+环境能力清单/效果驱动仿真派生/动效范例锚定/品牌规格/体感输入/风格领地账/MCP管线账/提示词溯源/子智能体分工(PARTIAL) |
| spec/asset-library-mechanisms.md | Charge Open Movie Library(CC0,介绍文只读未下载资产)提炼:许可逐件判定(包级声明不代替逐件/未知block)+清单审计(source/version/hash/deps闭包/仿真缓存帧账)+预组装展开三角预算+材质配额+入场单位轴向归一尺度疑错(PARTIAL) |
| spec/aquarium-mechanisms.md | ft-lab/aquarium_tank(MIT)腔棘鱼水族箱提炼:鳍条场同源/鳞片叠瓦+剖面弧长鳞坐标/对角鳍步态/路径shelter派生行为/玻璃污垢四通道/烘焙tile账,物种数据不搬(PARTIAL) |
| spec/tiny-wild-mechanisms.md | mindblown TINY WILD(介绍页只读,无开源许可)异种护送提炼:三足步态位移驱动/鞘翅逐级状态机/扑翼滑翔占空/移动域高度带槽位追赶卡住补救/到家全员账本/分层通行过渡点(原创实现,PARTIAL) |
| spec/mengto-increment-mechanisms.md | MengTo/Skills(MIT)301→310新增9件增量:程序化地牢连通环数+身体净空腐蚀审计+独立种子流/反应表面支撑层传导+同tick结算/蒙皮装配审计palette权重克隆握把(原创实现,PARTIAL) |
| spec/fragile-excavation-mechanisms.md | Studio Ziver day-052冰与玻璃工房(官方玩法说明只读,无开放许可)提炼:锤击冰厚衰减分级损伤/安全力度互逆/断开碎块才脱落/露出完成判定/鉴定价完好度/手势消歧取消区(原创实现,PARTIAL) |
| spec/tsubunova-increment-mechanisms.md | HarukiExplorer/tsubunova(MIT)增量:技能信号路由蓄力终端只认一次/武器拖尾历史环静止不出传送清/Cast拦截移动球/聚集螺旋,粒子本体§18已吸收不重做(原创实现,PARTIAL) |
| spec/terrarium-mechanisms.md | webgpu.toys Terrarium(一句介绍只读,本体空壳)嵌套透射盒阵列组装账:变体均衡分配/壳模糊角/内容-壳-框三遍+overdraw/软硬对比分开判(原创实现,PARTIAL) |
| spec/kitesurf-mechanisms.md | kitesurf golden hour(操作说明只读,本体空壳)风筝耦合:表观风/风窗因子转向操纵风筝非板头/升力平方律/绳垂度/蓄力跳/波面斜坡落地判定(原创实现,PARTIAL) |
| spec/gem-shaping-mechanisms.md | pgandslot宝石研磨職人(玩法说明只读,与hitotsubu不同游戏)目标形塑形增量:模板贴合欠削过削双账过削双倍权重/引导线三类/四工具足迹匹配/划痕方向阶段信号横切有效(原创实现,PARTIAL) |
| spec/silk-shade-mechanisms.md | csdjk/LcL-SilkAndShade(MIT,只读)穿着织物提炼:局部接触投影+全局反例/撕裂双门/破口种子轮廓/材料-穿着坐标同步/时步封顶与按住缓存等价/表面润湿三水分清/按需加载首屏账(原创实现,PARTIAL) |
| spec/motion-factory-mechanisms.md | de1lymoon Opus5.6 Motion Factory长文提炼:代码/生成/动捕分工路由/三视图门/入场先报不动/清理序+密度预算+剪影停线/评审环渲染不变不许涨分/跳步声明,作者数字未核实(原创实现,PARTIAL) |
| spec/one-square-metre-mechanisms.md | One Square Metre(本体空壳,介绍页只读)一平方米触感小景:扫风衰减涟漪延迟/拽布钉边应变/慢描融霜回冻开花双门/种子涡升空flick双门/面积锁死画质预算/风声跟手(原创实现,PARTIAL) |
| spec/koukani-fx-mechanisms.md | koukaniFX(Apache-2.0只读)作画风2D特效提炼:帧纯函数+三层表示(solid/fluid/sharp)/コマ打ちツメ与絵hold账/时间warp六式+冲击帧反解锚定/运动出方×軌道×結末代数与候选分母纪律/転換覆盖场有界位移全覆保证/セル重ね段取り角色配色/2色墨级先描后上色(原创实现,PARTIAL) |
| spec/world-taste-mechanisms.md | StarKnightt/world-taste(MIT只读)品味流程提炼:三旋钮realism/density/life/单方向昼夜分相/逐机位参考配额+数字观察/固定五机位检查must-fix与look-at分账/slop六类审计/每系统两轮换方法/运动滑步骑手账/交付证明四件(原创实现,PARTIAL) |
| spec/neon-river-mechanisms.md | iamtechartist/threejs-neon-river(MIT只读)无尽夜河提炼:直布局环弯折wrap接缝周期/解析雾视线积分发光穿雾/涌光前锋/滑动波片+发光片双账/镜面竖条不对称/鼻路径跟随体/可见性摆放/淡出换机位/单事件多投影(原创实现,PARTIAL) |
| spec/sculpt-forge-mechanisms.md | islandmed/SculptForge(GPL-3.0只读不复制)雕刻提炼:笔刷即配方数据宽松钳制严格拒绝/dab弧长间距/统一mask-hidden影响钩子/属性惰性与拓扑命运账/quad partner审计/雕刻层blendshape拍平/LOD链/重拓扑选型/预测笔画preview-pop判据/生成器入场(原创实现,PARTIAL) |
| spec/pixel-phase-mechanisms.md | kumi0708/pixel-art-surface-effects-lab(MIT,fork自rhinoc/xprite-phase,只读)像素表面相场提炼:内在几何反推(聚类+精确EDT+高度与明暗无关/曲率腔檐/描边是边界)/亲和场G带符号权重雪苔翻号/stage+rank双量化进度只揭开/跨层风遮蔽+斜俯视足迹投影/描边抬升悬垂丝防直切/调色板替换守恒/PhaseMap打包/反事实审计(原创实现,PARTIAL) |
| spec/animating-worlds-mechanisms.md | OpenAI Animating Worlds(官方文章只读,规模数字自述不作定数)可编辑世界提炼:元素独立编辑+keep哈希保全/导演力物理定姿接触涌现/双时网格morph/光学相机函数组/对数尺度桥拉镜/介质双面折射/套件组装/纤维分型/脱离翻滚/逐轴精修局部性/世界复用投影(原创实现,PARTIAL) |
| spec/vrrt-mechanisms.md | uns1k1s/VRRT-Mesh-Gaussian-Renderer(MIT只读,NVIDIA源码不吸收,FPS作者自述)可变速率光追提炼:预算恒定速率可变0-16spp/时间梯度预检+去遮挡显式/历史累积计数/方向相干调度/可重光照高斯+三角代理配对/排序复用/辐射缓存资格/降噪spp图审计/性能对照诚实账(原创实现,PARTIAL) |
| spec/any-hair-mechanisms.md | baitouwuya/any-hair(Apache-2.0只读,数字作者自述)发块转groom提炼:引导线子发精确分配/头皮生根预清除/发束剖面/束发喉口收拢/HairCards预算与头顶封口/XPBD烘焙属性/导出偏差最大值审计/发旋分缝流向(原创实现,PARTIAL) |
| spec/op-nova-mechanisms.md | ZSeven-W/op-nova(MIT只读,数字作者自述)AI原生引擎提炼:确定性战斗可解性图BFS求通关序列/草稿应用双态门+基线哈希乐观并发/按类调度优先序+失败三级/队列预览与执行分开/导出引用闭包+平台预算预留/导入caps与损失声明/性能对比固定轨迹三段分账(原创实现,PARTIAL) |
| spec/astra63-atlas-mechanisms.md | carpentry-liu图谱439例逐个分析(只读元数据,归因作者自述)提炼:时间状态层scrub/重建溯源账/可验证仿真审计+逆问题区间/千人群集灰模门/联动选择+投影歧义/软体充气迟滞+塑性压溃/参数扫描边际(原创实现,PARTIAL) |
| spec/opus56-atlas-mechanisms.md | carpentry-liu图谱opus56筛选72例逐个分析(主分组56+跨模型16,只读元数据,归因作者自述;已覆盖27/部分35/真新10)提炼:路亚钓鱼账/取景甩出修复/力矩反推/对数尺度梯/观察者眼睛/物理时间/多米诺音乐/莫比乌斯行走/标注锚定+部分择优6组,esp32制造登记不做(原创实现,PARTIAL) |
| spec/tiny-planet-mechanisms.md | lasseastrup/Tinyplanet(无许可证文件只读,只学思想)程序化小行星提炼:形状/气候参数分账(气候GPU即时不重生成)/icosphere计数/气候场三来源(Hadley带+距岸)/Whittaker覆盖序/世界大小相对尺度/道具方向锚定+预算精确分配+村庄朝向/晨昏线单源耦合/导出保真声明/球面大圆飞行+昼光跟随声明(原创实现,PARTIAL) |
| spec/flexora-mechanisms.md | recode2025/Flexora(插件GPL-3.0/NeDO Apache-2.0只读,数字作者自述)针织撕裂提炼:逐列承重脱针梯/释放强度剂量阈值/静止保持蠕变脱落/撤握开口保留/股线级联双层传载/按可见性选表示/弱区绘制/烘焙携带保全(原创实现,PARTIAL) |
| spec/battleworld-mechanisms.md | battleworld.io(首页+agent guide只读,未调用API)补丁工坊提炼:认领租约3天上限3/先复现再补丁/精确锚定唯一匹配限额/双轨交付刷新重放hold/能力边界人审/范围护栏限流/陪玩同意链(原创实现,PARTIAL) |
| spec/ca-unity-mechanisms.md | gamemakers.jp报道CA.unity#12三讲(视频未亲验,ms数讲者自述)提炼:粒子CPU/GPU选型路由+instancing反模式门+盈亏平衡/法线只烘焙内存账(固定光照条件+净节省扣lightmap增量)/动画焦散强光二阶调弱光保渐变光筋不断+迟滞(原创实现,PARTIAL) |
| spec/lol-vfx-mechanisms.md | ricocc/lol-vfx-style-guide非官方阅读站(原稿Riot,只读文本不复制原文图色板,演示未亲验)提炼:主次元素多通道分离/判定对齐贴地提示/重要性分级单调/明度饱和预算带极端门/互补色主导权/预备消散残留预算峰值标记玩法时刻/形状噪声方向拖影(原创实现,PARTIAL) |
| spec/procedural-mesh-mechanisms.md | SiggiG/ProceduralMeshDemos(MIT只读README)程序化网格提炼:属性同长索引绕序审计/切线跟UV账/接缝复制vs焊接/平光滑法线选型/分形精确预算+计数双钳制/空间殖民管道模型/管线弯头防翻/参数再生契约/动画更新路径拷贝账(原创实现,PARTIAL) |
| spec/eteru-vfx-mechanisms.md | SunneV/Eteru-ThreeJS-VFX(Apache-2.0只读文档,fx=419本体空壳未亲验,预设数作者自述口径漂移)预设目录治理提炼:稳定ID锁墓碑不复用/种子回放缺省=ID还原原作URL往返/三级文档effect-composition-scene防偷带/积木引用闭包/表面反应矩阵缺格显式/反应雾双波分账/导出保真四项+档位声明/目录分母三口径+LOD迟滞(原创实现,PARTIAL) |
| spec/foods-mechanisms.md | maxliebscher/FoodsJS(MIT只读)程序化食物提炼:plan/build分离JSON/年代错置门食材到达分地区/cook绝对量(厚滞后/湿法封100不褐变/面团涨定/最未熟部件)/age绝对量易腐率覆盖减霉/状态向量范围/pantry共享池一菜一draw状态写纹理不重建几何阴影needsUpdate/挂货环高/空闲停绘,外观模型非食品安全(原创实现,PARTIAL) |
| spec/lakeside-fireworks-mechanisms.md | firework.domintai.com(本体空壳只有标题+wave field加载文案,未亲验)湖畔像素烟花题材通则原创:像素量化火花/调色板守恒/弹体生命周期/湖面波场倒影错位衰减/爆光耦合小镇/五层分层/终幕密度预算(PARTIAL) |
| spec/nanolize-mechanisms.md | NVlabs/nanolize(Apache-2.0只读文档,数字官方自述)+rally拖杆页(画面未亲验)提炼:四角色防火墙author不见测试/敲除验证冻结契约/未跑记缺口通过绑定确切文件哨兵/修复有界功能先于压缩/product=video三档验收visual-exact-tolerance抖动界/trace need-set/隐藏值空间held-out/双版本同步拖杆同帧mesh-final/瘦身复用序永不砍(原创实现,PARTIAL) |
| spec/atlas5-polish-mechanisms.md | 图谱五例三轮打磨针对性优化:贴坡符号门/亮面积剂量/post三硬规则/表面约定与贴花排序/飞溅三群与体积三层/噪声值域与streak轴/徽章化与色相跨度(原创纯核detail/atlas5-polish,PARTIAL) |
| spec/prism-forge-mechanisms.md | CGbox介绍文PrismForge(Blender插件,厂商数字自述未试用)玻璃杯具提炼:液体体积↔液面高剖面反解/倾斜液面溢出角/材质预设sigma+参考厚度可比性/焦散集束预算假真声明/曲面标签包角畸变/依赖烘焙审计(原创实现,PARTIAL) |
| spec/theme-pack-mechanisms.md | antigravity-themes(站体空壳,贡献指南只读)双模式主题包交付账:18 syntax token+对比度矩阵注释3.0档/明暗非反色/壁纸分区保阅读中心/SVG安全门/桌宠精灵表(原创实现,PARTIAL) |
| spec/gamedev-increment2-mechanisms.md | csdjk/GameDev-AI增量二:无确证新条目(精选三件为已登记studies曝光),补已登记雪地变形轨迹压痕体积守恒+封面首帧保真门,模型替换上限登记宿主工程(原创实现,PARTIAL) |
| spec/sand3d-mechanisms.md | Sandflow-ai/sand3d(Apache-2.0,与沙模拟无关的LLM建模库,bpy GPL依赖不引入)提炼:命名坐标系代数/可执行关节/构造标签存活/静态就座/step预算契约,沙水流体已有领先不吸收(PARTIAL) |
| spec/pipeline-surf-mechanisms.md | Pipeline冲浪浏览器实测提炼:管浪风险收益(管深倍率二次危险率指数/期望入账内点最优/出管才兑现)+尺度压迫(浪高人身比定档/骑手可读地板)+菜单即演示(同场景同时钟同规则/接管不跳变,区别于attract自玩)(原创实现,PARTIAL) |
| spec/blue-velocity-mechanisms.md | bluevelocity水上摩托提炼(原站JS空壳+介绍文):喷射转向/滑行抬升/波面腾空/空中特技账/点按长按消歧/水花账/三模式检查点计圈(原创实现,PARTIAL) |
| spec/gamedev-catalog-mechanisms.md | csdjk/GameDev-AI(MIT)全站40条逐类对照:战争迷雾LOS+记忆/UV笔刷接缝/Panini投影/调色套件(混合曲线LUT/LGG/白平衡/锐化账)/SDF粒子碰撞/网格粒子出生+视差闪卡(原创实现,PARTIAL) |
| spec/gamedev-material-mechanisms.md | csdjk/GameDev-AI(MIT)材质目录提炼:溶解/菲涅尔边光/MatCap/流向图双相位/三平面/薄膜六机制不变量与 declare 审计(原创实现,PARTIAL) |
| spec/linear-casting-mechanisms.md | achrefelouafi/LinearAbiltyCastingThreeJS(MIT,资产不在MIT内)对照吸收:瞄准状态机统一cast契约/米制SDF指示器读数诚实/travelling front解析时钟/无量纲记录+live参数/snap双时钟/参数ribbon角色复用/beam三层权重/灯池预算契约(只读原创实现,PARTIAL) |
| spec/opus56-mechanisms.md | dataelement/awesome-opus-5.6(名单CC0,作品归作者多无许可)22例逐个拆解:乐谱即世界模型(整数帧节拍网格/乐谱查询层/track绑定账/事件账本/母带响度)+身份守恒变换(元素池key匹配/刚性件/爆炸装配/pass门一致/守恒单调/帧审计/EDT铺装),原创实现PARTIAL |
| spec/opus56-6repos-mechanisms.md | Opus5.6六仓(JackChen/emilyduet/flowith/evalcases/fengyiqicoder/mehditalebi)857条毛数逐仓拆解去重:验收即玩法(attract/demo同规则/bot分离)+笔势识别+体素贪心网格+线团针织浇铸守恒,原创实现PARTIAL |
| spec/film-timing-mechanisms.md | X帖sunset_evm四角色/timing.json单一时钟提炼:Director/Builder/Sound/Critic交接账+timing校验+导出帧计划(10s30fps只导300帧)+弹簧过冲闭式+硬检查先于盲评AB+BT.709打标(要点转述原创实现,PARTIAL) |
| spec/vfx-forge-mechanisms.md | kevintngo/vfx-forge(MIT)15效+引擎深挖:欧拉气体/体积链/损伤场逐片显形/光谱大气纯核,题材已有不重做(只读原创实现,PARTIAL) |
| spec/pixel-world-mechanisms.md | aimrdy/pixel-worlds(MIT)悬浮方块小世界提炼:像素画EPX+投票mip链与整像素纪律/动态部件合并账(part-id+矩阵调色板)/多方位剪影IoU跨作品防重/逐像素颤动定位+held对照(只读原创实现,PARTIAL) |
| spec/poolroom-mechanisms.md | 泳池后室题材通则(poolrooms-next站空壳未证实,不声称复刻):模数房间图连通回路门洞对齐/静水反射+Beer+焦散分账契约/瓷砖世界网格转角对齐与摩尔纹衰减/涉水漫游碰撞减速帧率无关(原创实现,PARTIAL) |
| spec/rayengine-mechanisms.md | juggrnaute/rayengine(Apache-2.0,介绍文+README只读)路径追踪量测提炼:线性HDR真值对账/冻时间定路径采序列看闪烁/时域settle账/镜面主表面替换/按功率选光pdf分账/能力探针fail-visible(原创实现,PARTIAL) |
| spec/fluid-mechanisms.md | jeantimex/fluid(MIT)粒子流体提炼:SPH双密度松弛+近压/MAC tent传输+PIC-FLIP混合+APIC仿射钳制/外推含真零/红黑GS泊松残差账/漂移单侧补偿/白水三态/屏幕空间弦长厚度/哈希碰撞审计/CFL子步/半径解耦(只读原创实现,源缺陷修正,PARTIAL) |
| spec/fire-mechanisms.md | maxliebscher/FireyJS(MIT)解析体积火焰提炼:反应薄层段积分+质量归一体积/蔓延三通道(接触max/辐射环带/飞火哈希)+防火带断言/热材料体历史单调与回火/风历史回溯+在途燃料延迟(只读原创实现,源自调值不抄,PARTIAL) |
| spec/stained-glass-mechanisms.md | iamtechartist/threejs-stained-glass-animals(MIT)彩绘玻璃提炼:光视角双层染色(shell孔径墙×inside遮挡,bias防acne/软度随距展宽)/Voronoi铅条片场逐片哈希随机/按铅条切体三角归片顶点分裂/逐片装配鼻先序熔铅热/投彩球极幻灯/体积步进同源光束/静动光图缓存(只读原创实现,PARTIAL) |
| spec/particles-and-post.md | 粒子分层/生命周期/软粒子 + 后处理链序与分档预算 |
| spec/weather-system.md | 天气单一状态源:控制/派生/历史通道、太阳几何昼夜季节、降水接触、有限路径雾、锋面采样、闪电通道、湿面/积雪响应与分档预算（PARTIAL） |
| spec/codevember-mechanisms.md | akella Codevember 30日逐个提炼:精确循环构造/烘焙容差/场驱动/视点限定成形/光传输分解/色带投票(PolyForm Noncommercial只学机制) |
| spec/astra-gallery-mechanisms.md | Astra Worlds 画廊 96 投稿逐个提炼:控制与运动/导航感知/程序化音景/运行时自适应画质/镜头手感/NPR 链/交付契约与降级/玩法机制/渲染增量/文案封面(作品无许可证只学机制;生成件 PARTIAL,实渲分级见§15第5项证据矩阵) |
| spec/vitrine-mechanisms.md | felixpy/vitrine(MIT)评估提炼:存储量语义/观察契约/A/B-repeat-A/光栅portal/平面反射/斜率矩/飞行辅助(原创实现,PARTIAL) |
| spec/camellia-mechanisms.md | jeantimex/camellia(MIT)提炼:半径门控瓣面/标定去遮挡传播/无栈BVH/焦散缓存分账/薄片透射三口径/介质状态机/解析薄壳(原创实现,PARTIAL) |
| spec/production-governance.md | 卡兹克圆明园工作流帖提炼:环境探针/实例化共享/资产引用去重/并发分波/中间文件生命周期/增长审计/渲染阶梯/导演steering(原创实现,PARTIAL,作者自述数字不作定数) |
| spec/mobile-tbdr.md | 移动 TBDR：tile 架构约束/带宽预算/分档降级 |
| spec/explicit-api.md | 显式 API 映射：管线/同步/资源显式化纪律 |

### 题材资产
| 文件 | 用途 |
|---|---|
| spec/swash-system.md | 近岸冲流：浅水干湿/双涌浪/湿沙痕/侵蚀，PARTIAL |
| spec/water-rendering.md | 水体四场模型：高度/流场/光学体积/泡沫状态 + 光学深挖 + §19 FFT 谱合成海洋（PARTIAL） |
| spec/transparent-media.md | 透明介质：Snell/Fresnel/TIR/色散/体积吸收/多层嵌套 |
| spec/geology-assets.md | 岩石地形：岩性结构/节理侵蚀/分层遮罩/Form-Surface-Deliver |
| spec/geology-mountains-cliffs-detail.md | geology detail：远山/沟壑脊线/崖面层理凹腔参数与过冲边界 |
| spec/geology-skirt-water-detail.md | geology detail：talus 裙/避让遮挡账/水系连通/流光参数 |
| spec/geology-vegetation-blobs-detail.md | geology detail：团块/草叶身份件/删株剂量/崖灌木穿插 |
| spec/vegetation-and-forms.md | 植被七类/密度散布/标准形体件/建筑材质标定 |
| spec/canopy-system.md | 叶幕系统：空隙四类先行/天空比·最大遮挡·空隙尺度·轮廓复杂度四指标/遮挡场驱动光斑·干光·光束，PARTIAL |
| spec/ground-contact-system.md | 地面与接触：Environment Field 单一事实源/多尺度地表/板根根盘/水位湿带/环境驱动散布，PARTIAL |
| spec/cinematic-assets.md | 影视级素材：背景先行/Surface Fields/多尺度/磨损推导 |
| spec/mechanical-assets.md | 机械结构：模数/齿轮/铰链/管线/紧固/公差 + 精密深挖 |
| spec/biological-assets.md | 生物结构：解剖地标/肌肉/皮肤光学/毛羽鳞/步态 + 组织深挖 |
| spec/plant-semantic-assets.md | 植物语义：器官 ID/通道语义/状态材质/生态分布场 |
| spec/artistic-assets.md | 艺术化：风格锁三档/水墨绘本低多边形/一致性审计 |
| spec/tech-detail.md | 科技细节：PCB/封装/面板刻字/线缆/散热五链与密度预算 |
| spec/coverage-gaps.md | 覆盖缺口补齐：布料/海洋生物/沙丘尘墙/工业厂房四类五组规格+选型+失败模式+验收（PARTIAL 已实渲标定2026-12-17(§5)/未独立盲评） |

### 理论地基
| 文件 | 用途 |
|---|---|
| spec/graphics-foundations.md | 图形地基（GAMES101/202/106）：BRDF/纹理足迹/采样统一观/CSM/LTC/GTAO |
| spec/geometry-theory.md | 几何理论（GAMES102）：SDF/离散微分几何/样条标架/QEM/形状描述子 |
| spec/engine-architecture.md | 引擎架构（GAMES104/106）：可见性提交账/Pass 账/动画运行时/帧分账 |

### 玩法、交互与风格
| 文件 | 用途 |
|---|---|
| spec/game-systems.md | 游戏系统：权威接触/动作契约/反馈时序/AI 三层/遭遇 |
| spec/camera-and-interaction.md | 镜头与交互：物理镜头/相机所有权/scroll conductor/指针律/相机飞行交付契约 |
| spec/ui-and-motion.md | UI 布局动效玻璃控件：token 骨架/动效双口径/氛围纪律 |
| spec/motion-system.md | 动态表现：自然运动/视差/镜头/粒子联动/触摸/无缝循环/帧序列评估 |
| spec/perf-tiers.md | 性能分档：Low/Medium/High 成本表/LOD/移动预算/降级阶梯 |
| spec/style-recipes.md | 风格实例数值表与影片节奏（15 风格配方） |

### 目录与工具
| 文件 | 用途 |
|---|---|
| catalog/asset-index.md | 资产索引：题材词→生成件、精确度标签、来源 |
| catalog/material-catalog.md | 44 类材质参数目录 |
| catalog/asset-evidence.md | 资产来源与证据档案：逐件来源/实测/盲评/历史判定（当前状态以 asset-index 为准） |
| catalog/test-coverage.md | 单测覆盖与 PARTIAL 标注：无直引单测生成件逐件登记+直引覆盖计数 |
| tools/first-draft-gate.mjs | 一稿门禁：target/form（hero 占幅带+前景巨面门）/lint/perf（declare 预算/资产尺度/机位硬门）/candidates 五子命令 |
| tools/frame-gate.mjs | 首帧门：空画面/全黑判定+构图 lint（黑块常开、声明式剪影团块/接触悬浮/椭圆轴比/文字溢框，未声明不判）+光照四维像素审计（--scene night/bright 中间调/洗白/平涂、--ground-roi 地面反光代理，spec/render-quality.md §5 PARTIAL） |
| tools/pixel-assert.mjs | 像素断言：暗/过曝/主体/色板，负对照须 FAIL |
| tools/density-gate.mjs | 密度审计门，缺指标 PARTIAL |
| tools/subject-separation-gate.mjs | 主体分离门：占幅/有效分离/ΔE/轮廓梯度，已接入 verify L1 聚合（declared 框 --subject > declare subjectBox > registry subjectBox；无框 UNVERIFIED/PARTIAL 不假 PASS；单测 tests/subject-separation-gate.test.mjs，校准 n=16+held-out 3） |
| tools/drift-check.mjs | 文档-代码漂移检查：引用存在/计数声明对账（件数重导+断言数指针化）/孤儿可见 |
| tools/verify.mjs | 验证通路单一入口：--level smoke/standard/full 聚合各门+案例库复跑+独立评审，L1 含保真/材质/校准三声明门聚合（--fidelity/--material/--calibration 或 declare JSON 段）与 assembly-ledger 组装率/检索对账，declare/stats/binding/self-test/ledger/budget/assembly 子命令（ledger=prompt+演示双齐入选门，budget=等预算 D 列账，trigger=技能触发预检（§14.6），spec/validation-protocol.md §14/§15.6-15.7、spec/verification-pipeline.md §4.10） |
| tools/material-floor-gate.mjs | 材质地板门：路线 E 默认启用判定/逐件材质类标定强制引用/起始带公式/地板不靠均值（spec/material-recipes.md §7，PARTIAL 待 held-out 材质盲评） |
| tools/score-calibration-gate.mjs | 自评校准硬门：交付分盲评口径、自评扣 0.4 区间、差>0.2 冻结复评（spec/score-loop.md §10，PARTIAL） |
| tools/prompt-fidelity-gate.mjs | prompt 保真门：保真清单逐条核对（身份/数量/硬约束/场景身份/交互，违硬约束/身份缺失/数量不符/场景身份错 FAIL、unverified 与 present 无 evidence PARTIAL、覆盖率+逐项报告）+representation 表示默认（空间类默认 3d/isometric/perspective、平面须 styleReason、2d 域明示 domain 豁免）+densityBudget 密度预算（主体内密度/背景均匀撒点/负空间占幅靶，tuned 起始带）+hud 纪律（generic-black-label 禁止）+composition 构图三声明（主体占幅靶+实测/大平面低细节面盘点/背景语境层，2026-12-21 10 轮回填）（spec/validation-protocol.md §15，门查声明不查像素、须亲眼/盲评合用，已接入 verify L1 聚合） |



---

# 入口下沉二：生成/反馈审计/修正协议（2026-12-24，逐字保留）

## 3. 生成

- 地形、群落、水岸、建筑接地等场景按 spec/scene-representation.md 先落实形成机制、尺度和对象关系。灰模认不出题材时先查机位与结构。参考纠正比例和关系，材质补表面。林地先查林窗与背景遮挡，见 spec/vegetation-and-forms.md §38。

- 程序化 DSL 基元（box/rod/ball/beam/arch/egg/ring）收集后实例化或按材质合并；模板锁比例、随机小扰动；材质采样锚定局部坐标+稳定 part ID，禁止世界坐标采样。
- 资产优先：材质/函数/形体/系统件从 adapters/threejs/ 组装（精确度标签 @exact/@bound/@approx，失败模式见各 .md）；新写部分声明理由。
- 混合体声明：哪些程序化、哪些生成资产/外部素材/真实数据，逐项列来源；外部供资产时模型角色不可证，归因打折。
- 降级只降采样/探针/阴影/分辨率，不降世界真实性；写明降级顺序与预算表。移动端分档另查 spec/mobile-tbdr.md。
- 灰模形体门见流程链第 3 段，即四关的轮廓关+结构关（spec/object-analysis.md §4）：单色灰模判形态姿态、中性光简单材质判内外结构真实存在，FAIL 回 1.6 段、禁粒子/Bloom/发光/配角补偿；材质关在结构关后（段 6）。材质 repeat 须 surfaceMeters 按 tileMeters 反推、禁止猜。
- 形体表示先声明再生成：有机主体走 spec/geometry-theory.md 的 SDF 隐式融合/离散微分几何路线（smooth-min 交界圆角、余切拉普拉斯/曲率/Taubin、B 样条剖面+平行移动标架、QEM 自动 LOD、形状描述子审计），部件拼装只作配角/机械件。


## 5. 反馈审计

### 5.1 机制审计
- check/bypass：每个关键机制有成立判据与只移除该机制的对照帧；代理指标：净空、事件可见性、音画同步、循环接缝、重复渲染哈希、不变量测试。
- 审计脚手架强制：报告 PASS 前逐项执行 spec/audit-checklist.md 八项并在 log 报数值，未做项结论只能 PARTIAL。审计对象用真值（实际外缘/可见性实测/全集排除/keep 回扣/随机避让/恒等式清单），构造恒等式不算测量，代理量偷换即 FAIL。

### 5.2 连续性与空间
- 全状态向量连续性：段边界与循环接缝查全部状态量（位置/朝向/光照/太阳/窗光）左右极限，取模恒等式不算审计；事件型阶跃（信号灯等）在 spec 声明，不与连续量混查。
- 附着/碰撞：吊装物须有支撑、占用互斥、路径不穿插；空间关系清单：水面-地形高程、梁柱支撑间隙、阴影相机覆盖、相机扫掠碰撞、基座高程对齐、判定带与视觉标记一致。
- 可见性声明须有结构支撑或截图证据，门框+黑平面不算隧道。

### 5.3 规格与声明纪律
- 规格-代码漂移核对扫 spec 全文数值与几何实际尺寸；漂移先改规格或代码并记日志；spec 与 log 口径一致。
- 内容完整性清单回扣 prompt 原文逐项勾选；机制替换入 change 栏；不变量超界不许改口径，走修正轮或声明降级；确定性声明写明范围。
- 参考映射：逐帧构图锚点投影复算、每帧可达机位或声明不复现、world bbox 与 spec 比对、spec 内部一致性。
- draw call 逐 mesh 计数或明示不估，禁止系统性低估。

### 5.4 视觉门（数值审计不代替看图）
- 交付前 headless 截图亲眼看首帧与诊断帧，五维自评（hook/构图/光色/材质/运动）；空画面/全黑/主体不可读直接 FAIL。
- 可执行门：tools/frame-gate.mjs（主色占比>0.65 或中心亮度 SD<8 判空、暗像素占比>0.50 判全黑，18 张实拍校准零误杀；近白只 WARN；光照四维审计 `--scene night|bright`+`--ground-roi/--expect-reflection` 查中间调饥饿/洗白/平涂/地面反光代理，declare lighting4 块，spec/render-quality.md §5，PARTIAL n=3 校准）；tools/pixel-assert.mjs（暗/过曝/主体/色板断言，负对照须 FAIL）；tools/subject-separation-gate.mjs（主体分离地板门，declare subjectBox 声明框真判占幅/有效分离/ΔE/轮廓，无框 verify 记 UNVERIFIED/PARTIAL）。分离门测分得开/够大，不测轮廓可命名与遮挡，PASS 不代替看图。
- 作者评审分离：评审只看规格与产物；分维度评分不取平均掩盖短板；critic MAJOR 计数停机（0 MAJOR 或轮次上限）。
- 判优与判错分离：五维质量量表判够不够好、卓越量表（惊艳/宣传图表现力/构图设计感/材质辨识度/第一眼停留，spec/score-loop.md §8）判值不值得停，两表并列不合并；机械门（density/frame/pixel）只判错，PASS≠优秀。
- 机械门禁与像素/帧门顺序见流程链第 7/8 段；测量/推导/近似/搜索调参/循环作弊分开标注，未验证逐条 BLOCKED/UNVERIFIED。


## 6. 修正协议

- 根据诊断选择改动层。机位能解决遮挡时先换机位；多个机位仍读不出主体时回到结构设计。只有确认参数生效且有可见差异才扩大搜索。保留原帧和等预算对照，遵守原有轮次与停机条件。

- 每轮只改一个机制变量；改动前留回滚点；keep/change 限定改动面；逐轮日志：假设→改动→验证→去留。
- 画面类修正走 VRE 回环（spec/visual-reverse-engineering.md）：目标/当前同模板分解→差异清单（可观察差异/初步归因/验证方法）→竞争假设单变量实验淘汰→成立才合入→知识五级登记（已验证正向/负向/特定题有效/未验证猜测/条件组合，条件结论不摘条件推广）；禁跳过假设直接改最终版，负空间差异先查布局投影（spec/visual-design.md §6、spec/object-analysis.md §4），曲面差异先查 systems/surface-quality 六项诊断。
- 多候选两级常态化（1.5 段概念级选方向+第 4/9 段变体级选微调）：筛选挑上限，不冒充整体变强；选优后只修 FAIL 项，不开启单题多轮深挖冒充一稿；变体全灭或判平庸回概念级换输案。
- 停机三选一与成本账本见流程链第 11 段；禁止脱离预算谈效果。


## 7. 先验外化（详见 spec/prior-externalization.md）

域收敛+属性测试兜底时，先验外化为已验证代码库：检索组装带标签资产、依赖闭包打包、文档-代码漂移机器检查（tools/drift-check.mjs）、像素断言+负对照、计数即校验、信任梯度（模型越强脚手架越薄、宿主验证不撤）、held-out 防过拟合、约束机器即 benchmark（预算做成物理定律，分母无从偷换）。



# 入口下沉三：路由/规格/引擎分层（逐字保留）

## 0. 路由（先判形态，再开工）

- 档位+原型同一步定：Lite（小改/探路/预览，单候选、跳独立评审须声明）/ Standard（默认，3 候选全流程）/ Pro（交付/对比/hero 材质，3–5 候选+关键机制配对比较）；升档触发与档位×原型矩阵见 spec/routing.md「执行档位」。
- 原型：空间复原 / 可玩世界 / 风格影片 / 系统模拟 / 音视频分析 / 静态 / 研究型（矩阵见 spec/routing.md）。
- 启用表：见 spec/routing.md「启用阶段表」逐原型列明 11 段+1.5/1.6 段的启用/不适用；画面类路由后先做 1.5 段视觉设计（Lite 1 案声明/Standard 3 案/Pro 3–5 案，spec/visual-design.md），再做 1.6 段主体结构研究步 1–5 产对象规格，然后 declare；静态关时钟；研究型只留规格/IR/审计（画面段不适用，非跳过）；交互固定步模拟；影片 renderAt(t)；音频主导双时钟映射。适用段跳过须声明并降 PARTIAL。
- 题材→形式→资产：查 spec/routing.md 与 §8 路由表，优先组装 adapters/threejs/ 已验证资产（索引 catalog/asset-index.md），不从零发明。主体一律先走 spec/object-analysis.md 1.6 段八步（主体识别→真实对象结构研究→视觉身份特征提取→大/中/小尺度分解→逐结构选择数学表示→主体独立原型→参考图对照→完整场景组装，沉淀为生成后收尾），对象规格五组字段落盘、选型记录写入 declare assetRoute；熟悉题材可缩研究深度但四关不撤；专项机制满足沉淀条件时提炼为通用生成件，不留写死题材值的死代码。
- 开工四要素缺一不开工：Outcome / Constraints / Verification / Stop。


## 1. 规格 WorldSpec

动手前落盘规格，至少含：实体、空间（米制/坐标系）、时间、规则、风格、镜头、声音、验收。模板 spec/spec-templates.md。

- 生产规格 = 愿望 + 测量工具 + gate + 失败判据 + 成本记录；只有形容词的是愿望规格，必须补齐。
- 定一个可量化不变量作收敛锚（弧顶占比、主体占比、净空距离），写明测量方法。
- 风格用 StyleRecipe：身份/机制检索分面（material/light/movement/camera/mood/scale/colour）/构造槽位/keep-change/诊断帧；检索只用机制词，最多 3 候选。风格题锁骨架放画风。
- 对象规格先行：1.6 段对象规格（silhouette/结构层/附属结构/材质/光照，spec/object-analysis.md §2）是主体规格本体，declare 以 subjectSpec 指认；数值靶先行：declare 块落盘光色/曝光/色板数值靶+性能预算档+conceptId/subjectBudget/assetRoute（流程链第 2 段，字段定义 spec/visual-design.md §4）；主体优先预算起始 50/20/15/10/5（主体/光照材质/环境/动态/装饰）按任务类型调表，偏离声明理由；常量带单位与来源分级 measured/derived/estimated/tuned/artistic。


## 9. 引擎分层（引擎无关）

- **规格层 spec/**：流程、路由、审计、数值靶、材质/光照参数表——与引擎无关，C++/Java/C#/Unity/Unreal/Three.js 通用，先读这层。
- **目录层 catalog/**：资产索引、44 类材质目录（PBR 参数/贴图规格/匹配词，参数可直接抄进任何引擎的材质系统）、资产证据档案与单测覆盖清单。
- **适配层 adapters/**：参考实现。当前只有 adapters/threejs/（THREE 由调用方注入，纯函数核可单测）；移植到其他引擎时按 spec/engine-adapter.md 接口规格+catalog 参数表重写生成件，保留纯函数核逻辑（噪声/密度/散布/标定公式与语言无关），只换几何/材质/纹理 API；MAGE 无资料未适配，待填实区见该文件 §6。
- **工具层 tools/**：10 件必备门——tools/prompt-fidelity-gate.mjs（prompt 保真门，段 2 declare 清单+三声明、段 8 复核，spec/validation-protocol.md §15）、tools/material-floor-gate.mjs（材质地板门）、tools/score-calibration-gate.mjs（自评校准硬门）、tools/subject-separation-gate.mjs（主体分离门，已接入 verify L1；declare 写 subjectBox:[x0,y0,x1,y1] 归一化紧贴主体，无框记 UNVERIFIED/PARTIAL）、tools/verify.mjs（验证通路单一入口，spec/verification-pipeline.md）、tools/first-draft-gate.mjs（一稿门禁 target/form/lint/perf/candidates）、tools/frame-gate.mjs、tools/pixel-assert.mjs、tools/density-gate.mjs、tools/drift-check.mjs；零依赖 Node，输入截图 PNG 与文档，与渲染引擎无关。
- **测试层 tests/**：纯函数核单测，零外部依赖；需宿主引擎的几何测试在各适配层内自备。


# 入口下沉四：全流程链总览表（逐字保留）

## 全流程链总览（路由先定适用阶段；启用段顺序不可跳，细节指针各 spec）

适用阶段由第 1 段路由按原型矩阵判定（spec/routing.md「启用阶段表」）：画面生成类（空间复原/可玩世界/风格影片/静态场景）启用 1、1.5、1.6、2–11 全段；研究型只启用 1 路由、2 declare（数值靶/预算改为数据口径）、规格/IR、审计与 11 停机/报告，1.5 视觉设计/1.6 主体结构研究/3 灰模/4 多候选/5 生成组装/6 渲染质量/8 像素帧门为不适用（不是跳过）；工具/评测层启用路由/规格/IR/机械门禁/独立评审/停机，1.5 视觉设计/1.6 主体结构研究/灰模/渲染/像素门不适用；系统模拟/音视频按矩阵启用时钟与反馈段、画面段按是否有画面产物判定。每段开工前先过 spec/pitfalls.md 对应检查点（踩坑清单，命中即按其处置，不靠记忆）。执行者三类不混：机械门只判可测项、亲眼判画面、独立评审判优劣；机械 PASS 不代替看图，自评不代替独立评审，机械门判错不判优（卓越量表 spec/score-loop.md §8，density 高≠优秀）。VRE 不是新段编号：它是段 9 评审（产差异清单）与段 10 只修 FAIL（假设实验+知识登记）的执行方法与回环，1.5/1.6/3/6 段按需调用同一五阶段，深度随 Lite/Standard/Pro 分档（spec/visual-reverse-engineering.md §0）。

| 段 | 输入 | 输出 | 约束 | 判据 | FAIL 怎么办 | 执行者 |
|---|---|---|---|---|---|---|
| 1 路由 | 题材/意图 | 档位+原型+启用表+资产清单+trigger plan（批量/对比测试开跑前过 tools/verify.mjs trigger 预检，软件2D/零组装只能标 skill-heuristics-lite，spec/validation-protocol.md §14.6；trigger plan 带 specLoad 装载预算：core 按原型必读/primary 题材主 spec/onDemand 按需分层+逐份字节+档位上限，超预算或必读缺失 FAIL、无 specLoad 封顶 PARTIAL，§14.7） | 先判形态再开工；四要素缺一不开工；批量成本超预算减题数不降单题档位 | spec/routing.md 原型矩阵命中、资产查 catalog/asset-index.md | 回查路由表换形式/资产，不临场发明 | 亲眼（查表） |
| 1.5 视觉设计 | 路由产出+题材（有参考先查 spec/visual-reference-library.md） | 概念方案集+选优记录+胜案（输案留档） | 路由后、declare 前；六维至少三维真不同（主体尺度/机位/结构/数量/风格/核心技术），同骨架换光色是段 4 变体不算概念案；spec/visual-design.md | 每案六字段齐（体验一句话/主角/构图机位/视觉机制/技术拆解/潜力判据）；概念量表五维选优，判者声明（独立评审默认，亲眼判须声明降级） | 同质凑数重定案；全灭回本段换输案，不原地深挖 | 独立评审（或亲眼声明） |
| 1.6 主体结构研究 | 1.5 胜案（主角/核心技术）+真实对象/参考 | 对象规格（silhouette/结构层/附属结构/材质/光照五组，spec/object-analysis.md §2）+身份特征清单+逐结构表示选型；研究期步 1–5 在 declare 前，原型期步 6–7 在段 3、步 8 即段 5 | 先研究真实结构再生成；熟悉题材可缩研究深度，五组字段与四关对 hero 主体不撤；选型汇总进 declare assetRoute | 五组字段齐、身份签名非形容词、部件非球/锥/盒团块、尺度大/中/小带来源分级 | 回步 2 补结构研究；身份靠发光/颜色撑回 1.5 段 | 亲眼（查真实结构/参考） |
| 2 declare 数值靶/预算 | 参考图或起始带 | declare 块：光色/曝光/色板靶+性能预算档+不变量+conceptId/subjectBudget 主体优先份额/assetRoute 路线声明（spec/visual-design.md §4、spec/visual-reference-library.md §5）+prompt 保真清单 items（身份/数量/硬约束/场景身份/交互逐条回扣 prompt 原文）与 representation 表示默认（空间类默认 3d/isometric/perspective、平面须 styleReason、2d 域明示 domain 豁免）/densityBudget 密度预算（主体内密度 vs 背景均匀撒点+负空间占幅靶）/hud 纪律（禁 generic-black-label）三声明（spec/validation-protocol.md §15，段 8 以 tools/prompt-fidelity-gate.mjs 复核） | 有参考先 tools/first-draft-gate.mjs target 采样抄靶，禁凭印象；数字只能被 check 证据移动 | 靶值落盘、预算档+数值顶声明（默认 desktop 三角1.5M/draw300，declare 顶是硬顶）+前景占幅/资产尺度/机位三账、spec/first-draft-protocol.md | 补采样/补声明，不进下一段 | 机械门采样+亲眼定靶 |
| 3 灰模形体门（轮廓关+结构关） | declare+IR+对象规格 | 主体独立原型灰模帧+中性光结构帧（步 6）+参考图对照记录（步 7） | 材质/纹理/粒子/Bloom/发光之前；形体表示法先声明（spec/geometry-theory.md）；四关定义 spec/object-analysis.md §4 | 亲眼依次判：①轮廓关单色灰模纯背景剪影可命名/姿态不对称成立；②结构关中性光简单材质下外膜/内层/边缘/内部组织与附属结构逐件真实存在，禁简单几何代替重要组织；再配角非团块/纵深三层；机械查灰模帧在场+特效开关声明+form 主角 bbox/占幅带必填+前景无细节巨面门（低梯度后缀≥0.35 FAIL，代理不代替看图） | FAIL 回 1.6 段改结构/换表示，禁纹理/粒子/Bloom/配角补偿；主体两轮未过回 1.5 段换概念案 | 亲眼+机械门 |
| 4 多候选（变体级） | 灰模通过的骨架（概念胜案） | 候选变体轴（Standard 3 / Lite 1 / Pro 3–5，光色×构图至少一维真不同） | 灰模门后、材质细化前定变体；与 1.5 段概念级两级并存（概念选方向、变体选微调）；spec/multi-candidate.md、spec/search-protocol.md | 变体真不同、量表与地板维预声明 | 变体同质化则重定轴；全灭回 1.5 段换输案，不凑数不深挖 | 亲眼定轴 |
| 5 生成组装（步 8 完整场景组装） | IR+候选轴+资产+过两关的主体原型 | 可运行产物（逐候选出帧） | 原型过轮廓/结构关+参考图对照后才组装配角环境；资产优先组装（§8 路由表）；种子流独立；降级只降采样不降真实性；材质扩展查 spec/material-extensions.md、显式 API 映射查 spec/explicit-api.md | 产物可运行、混合体来源逐项声明；组装中发现主体结构问题回步 6 不就地打补丁 | 换已验证资产或声明新写理由，不硬凑 | 亲眼组装 |
| 6 渲染质量链（材质关+信息保留关） | 产物帧+前两关 PASS 记录+重要形体清单 | 达标帧+保留关记录 | 结构关过后才查材质：透射/反射/粗糙度/光照/颜色/细节对对象规格登记（spec/object-analysis.md §4 关 3），特效此时才准叠加且叠加后轮廓仍可读；各候选达到同等的目标完成度后再评审，按 spec/render-quality.md 质量链逐项核，色彩管理链查 spec/color-management.md，移动端查 spec/mobile-tbdr.md 带宽/分档；收尾过关 4 信息保留关：灰模（诊断 02）可见的重要形体在最终帧（10）仍可指认才 PASS，FAIL 用诊断模式逐层定位（spec/diagnostic-views.md、systems/diagnostic-views）回材质/光照/合成层修、不回结构 | §8 路由表对应 spec 的可测判据+身份光学条目可指认+重要形体逐件保留勾选 | 按病灶回对应 spec 修机制，一轮一变量；不许改结构迁就材质、不许特效掩盖结构 FAIL、保留 FAIL 不许回结构加形体补偿 | 亲眼+机械门 |
| 7 机械门禁 lint/perf | 代码+场景计数 | lint/perf 报告 | 交付前必跑；改门禁规则后跑 lint --self-test 负对照 | tools/first-draft-gate.mjs lint 无吞代码/计数器只在注释，perf 不超预算档/declare 顶、资产尺度 0.4–2.5x、机位不埋坡且主体可见率达标（声明了就判，超限 OVER 禁交付） | 修代码/降采样降级，不改预算口径 | 机械门 |
| 8 像素/帧门 | 诊断帧截图 | frame/pixel/density/separation 报告 | 负对照须 FAIL 才算门有效 | tools/frame-gate.mjs、tools/pixel-assert.mjs、tools/density-gate.mjs、tools/subject-separation-gate.mjs（declared 框真判、无框 UNVERIFIED）、tools/prompt-fidelity-gate.mjs（保真清单/表示默认/密度负空间/HUD 纪律/composition 主体占幅靶+大平面盘点+背景语境，违硬约束/身份缺失/数量不符/场景身份错/空白大面 FAIL、unverified PARTIAL，spec/validation-protocol.md §15）与材质/校准三声明门经 tools/verify.mjs L1 聚合全过（显式 --fidelity/--material/--calibration 或 declare JSON 对应段，无输入 UNVERIFIED 不假 PASS）+组装率/检索账 assembly-ledger 对账（adaptersUsed×entry import、specsRead 真实文件）且亲眼看帧 | 回第 5/6 段修画面，不调阈值过关 | 机械门+亲眼 |
| 9 独立评审选优 | 候选帧+规格 | 五维质量+地板维+五维卓越（并列不合并）评分、胜者 | 评审只看规格与产物，档位要求以 spec/routing.md 为准。正式选优逐候选提交至少两名独立评审的原始盲评分，同批匿名含标尺锚样本并报告分歧。跨轮只用轮内配对与锚校正（spec/validation-protocol.md §10）。分维不取平均掩盖短板；卓越量表 spec/score-loop.md §8，机械 PASS 不冒充优秀；评审同时产 VRE 差异清单（目标/当前同模板分解+诊断十模式，spec/visual-reverse-engineering.md §1–§3），FAIL 项落成可观察差异行带初步归因与验证方法，不只给分数 | 地板维过门、tools/first-draft-gate.mjs candidates 增益账诚实、差异行三件套齐 | 无胜者回第 4 段重定变体轴；质量过门但卓越判「正确但平庸」回 1.5 段换概念 | 独立评审 |
| 10 只修 FAIL | 评审 FAIL 项+VRE 差异清单 | 修正版+知识五级登记 | VRE 回环执行（spec/visual-reverse-engineering.md §4/§5）：每差异先生成竞争假设 A/B/C/D、单变量实验淘汰错误假设，禁直接改最终版碰运气；构图症状改机位前先查地面/天空盒边界→埋坡/可见率→前景占幅，同症状一轮无效下一轮换机制类；成立改动才合入，keep/change 限定改动面；一轮一机制变量；改动前留回滚点 | FAIL 项逐项复验、差异行状态更新附复核帧、知识按五级登记、spec/audit-checklist.md 八项报数值 | 同项两轮无提升转停机归因（假设全灭回 1.6 段、方向性差异回 1.5 段） | 亲眼+机械门复验 |
| 11 停机/报告 | 全程账本 | 结论+成本账+未验证清单 | 停机三选一：达标/连续两轮无提升/预算耗尽 | 瓶颈归因（先验还是机制）、BLOCKED/UNVERIFIED 逐条列 | 不达标如实报，不缩分母不改口径 | 独立评审终判+亲眼报告 |

