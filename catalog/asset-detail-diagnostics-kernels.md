# 诊断、审计、构图与内核（asset-index 详情分册）

诊断视图、构图色彩审计、交付与生产治理、PBR/glTF 审计、几何与渲染内核，以及 2026-12-27 增量件的逐件详情。机制以各行所指 spec/ 为准；PARTIAL 三格、计数与同步口径见 catalog/asset-index-detail.md。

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
## 内核

- detail/geometry-kernels @bound — 几何核：B 样条/余切拉普拉斯/曲率/Taubin/SDF+smooth-min/等值面/QEM；参数化/CVT/ARAP 见 sparse-solver
- detail/sparse-solver @bound — UV展开扭曲/散布团簇空洞/变形塌陷拉伸/稀疏线性系统：CSR+CG/PCG+余切刚度，Tutte/CVT Lloyd/ARAP-lite（spec/geometry-theory §11）
- detail/pipeline-kernels @bound — 减面毁纹理/纹理足迹闪烁/压缩预算/提交排序/RT生命周期：保属性 QEM/mip+aniso/BC1/排序切换/frame graph alias
- detail/color-kernels @bound — 色彩管理纯核：原色互转 sRGB/P3/Rec2020/ACEScg、PQ/HLG 编解码、色域判定、ΔE2000（spec/color-management）
- detail/render-kernels @bound — 材质塑料/高粗糙发暗/掠射不亮/远处闪烁发平/白炉验收：GGX/多重散射补偿/split-sum LUT/PCSS 数学/SH/TAA resolve/specular AA；本体件见 systems/
- detail/engine-kernels @bound — draw凑不下/剔除误杀/LOD popping/滑步/帧率相关轨迹：BVH SAH/LOD 屏幕误差/脏传播/姿态混合/固定步长/空间哈希/LRU；未通板块见 spec/engine-architecture
## 2026-12-27 增量

- systems/vfx-contract @approx PARTIAL — VFX 库契约：规格即数据/能力位/负载分级带状态/生命周期/武器历史拖尾/活跃压缩；测:vfx-contract，未独立盲评，真 GPU UNVERIFIED（spec/particles-and-post §1.14）
- detail/borrowed-model-intake @bound PARTIAL — 借真模型入场：许可口径/借件五查/glTF 入场审计/主体环境分开选路与降级声明；测:borrowed-model-intake，未真下载资产实渲（spec/borrowed-model-intake-mechanisms）
- detail/fantasy-castle-kit @approx PARTIAL — 模块装配协议：typed socket 六通道/跨层落点/邻居条件子网格/叠层互补/四区 tint 主题；测:fantasy-castle-kit，未实渲（spec/fantasy-castle-kit-mechanisms）
- detail/photo-material @approx PARTIAL — 照片材质入场：CC0 源审计/选材六查/三平面/细节法线/粗糙耦合/HDRI 展现审计；测:photo-material，包内 0 图（spec/photo-material-mechanisms）
- detail/self-form @approx PARTIAL — 自己生成精细形体五路：距离场分档融合/超椭圆放样拓扑自检/生物锚点/表面查询射线吸附/厚度吸收与壳层体积档位；测:self-form，软件渲染真 GPU UNVERIFIED（spec/self-form-mechanisms）
