# 细节打磨（polish30 第1–10轮，versus2 材质 3.17 vs Astra 4.17 专项）

差距定性：系统层已对齐，差在细节密度与形体精细度。每轮一维度，资产在 adapters/threejs/detail/，日志 (打磨日志未随包)。

## R1 细节密度预算
- 动手前按投影面积分档：hero（占屏≥25% 或 <8m）/mid/far，预算表 adapters/threejs/detail/density-budget.js `TIER_BUDGET`（面数/贴图/次级形下限/小件密度）。
- 全场 `allocateBudget` 硬顶总面数，hero 保底 60%，远景先压；禁止全场均匀密（成本爆+噪）与大面零小件（平涂）。
- 交付自查 `densityVerdict`：实际 parts/小件 < 预算 70% = SPARSE 必须补件，>250% = NOISY 删件。预算写进 declare，数字只能被截图证据移动。

## R2 花纹贴图
- baseColor 花纹层独立于高度三图：adapters/threejs/detail/pattern-texture.js（koi 斑纹/scales 鱼鳞/sakura 樱瓣/feather 羽纹/crackle 龟甲），周期可平铺，SRGB。
- 斑纹边缘用窄 smooth 过渡（0.56→0.60）保可读，宽过渡=脏污；红斑占比目标 15–35%：fbm 实测分布 [.10,.42] 须先归一再阈值（首测红斑 0 的根因）；seed 间占比方差大（实测 .19/.52/.26），逐 seed 实测占比、超界换 seed 不调阈值掩盖。
- 花纹与 pbrSet 同 repeat/seed 对齐；生物主体禁止纯色+法线冒充花纹。

## R3 UV极点规避
- 球面贴花纹先查极点：|纬度|>70.5° 纹理横向拉伸 >3×（`poleStretch`），极点必挤压放射纹。
- 三档对策（adapters/threejs/detail/uv-pole.js）：极点藏面旋转（朝下/背相机，最便宜）→ 立方体投影 UV（`applyCubeUV`，接缝移棱）→ 三平面权重混合（`triplanarWeights`，shader 采样三向）。
- 审计 `seamTriangles`：u 跨度 >0.5 的三角面占比报数值；花纹主体（鱼/果/头）禁止默认球面 UV 直贴。

## R4 平滑法线
- 刻面感（low-poly 评审词）先查法线：flatShading 或面积加权被大三角绑架。adapters/threejs/detail/smooth-normals.js 角度加权 + 折痕角保留。
- 折痕预设 `CREASE_PRESETS`：organic 180 / cloth 120 / rock 55 / building 40 / machine 30；全平滑抹硬边与全 flat 刻面都是错，按形态选。
- 同位置拆分点（UV 接缝/硬边）在折痕内合并、折痕外保留——接缝不裂、硬边不软。

## R5 实例密度梯度
- 均匀散布 = 复制感。adapters/threejs/detail/instance-gradient.js：焦点密远疏（接受概率 exp 衰减）、最小距随距离放宽、远景尺度补偿轮廓、逐实例尺/朝向/色扰动，种子确定性。
- 审计 `gradientRatio`：内圈/外圈密度比目标 ≥2.5（均匀=1）；前景细节件（草/石/花）与林木都走梯度，禁止全场同密度同尺度。

## R6 焦散
- 水底无焦散 = 水体假。adapters/threejs/detail/caustics.js：voronoi 边距亮网双层 + 深度衰减 + 时间相位，@approx 非光线追踪，声明近似。
- 用法：水底/池壁材质 `injectCaustics`（世界坐标采样免 UV）或静态 `causticRGBA` 贴图；amp 0.2–0.45，夜景/深水压低，禁止全场同亮。
- JS 核与 GLSL 同公式双写，改一处同步另一处（漂移风险已标注）。

## R7 羽片叠压
- 翼面单面+贴图 = 白团块。adapters/threejs/detail/feather-layer.js：行列羽片瓦叠（上行压下行根、后缘飞羽加长、逐片角/色差），泪滴羽片几何带中脊折。
- 审计 `overlapRatio` 目标 0.3–0.6；身羽胸密背疏。羽纹贴图（R2 feather）只作羽片表面，不替代叠压几何。

## R8 timberKit 木构
- 建筑扁平根因是墙面贴图冒充结构。adapters/threejs/detail/timber-kit.js：柱/梁/斜撑/椽/檩/挂板构件表，柱距 1.8m/层高 2.7m 真实尺度，开洞跳柱+洞框竖棂。
- 构件表 → InstancedMesh 单 draw call；逐件 shade 色差。forms/building 墙面叠 timberWall+sidingRows 得进深，禁止纯贴图木纹充木构。

## R9 剖面地形
- diorama 题禁止平面地+剪影山。adapters/threejs/detail/section-terrain.js：高度场顶面（坡度分色草/土/岩）+ 四侧地层剖面（表土/黏土/砂岩/基岩分带、层界噪声、底部收分）。
- `dioramaBlock` 返回 topHeight(x,z) 双线性采样，物件落位必须贴高度场，禁止悬空/埋入；侧壁与顶面同几何顶点色单 draw call。

## R10 密度审计门
- tools/density-gate.mjs：消费 R1 预算 + pixel-assert edgeShare + 梯度比/面数/接缝，逐项 PASS/WARN/FAIL；缺指标记 SKIP 且总判 PARTIAL（exit 1），禁止空指标 PASS 缩分母。
- 阈值锚：parts 比 <0.7 FAIL、edgeShare <0.04 FAIL（平涂）/<0.07 WARN、gradientRatio <1.5 WARN、tris 超硬顶 FAIL。交付 log 必须附 density-gate 输出。


---

# 打磨第11–20轮（构图/色彩/价值/运动/风格/性能/审计/路由/筛选/采样）

接 detail-polish.md（R1–10 细节密度）。每轮一维度，资产 adapters/threejs/detail/ 纯函数，
日志 (打磨日志未随包)。未做场景复评前不宣称抬分。

## R11 构图锚点
- 主体中心落三分/黄金锚点（adapters/threejs/detail/composition-anchor.js `anchorError`，≤0.08 贴锚、>0.18 DRIFT）；地平线禁劈半（0.45–0.55 SPLIT_HALF，靶 0.38/0.62，产品居中须声明）。
- 主体占比 40–80%、安全边距 ≥4%、视觉重量质心偏离 ≤0.15；总判任一硬伤 FAIL，不平均掩盖。截图后用 subjectBBox（R20）复算，不靠感觉。

## R12 色彩秩序
- 角色份额 60-30-10 带宽（adapters/threejs/detail/color-order.js）：无主导（<40%）或点缀泛滥（尾部>25%）判 FAIL。
- 饱和预算：加权均值 >0.55 或高饱和份额 >0.2 = SHOUTING 塑料感；色相关系须有据（邻近/互补/三角色），无据声明；冷暖全一边倒须声明叙事。

## R13 价值梯度
- 前/中/背景亮度步进 ≥0.12 才有纵深（adapters/threejs/detail/value-gradient.js，实测步进 0.033 是贴纸根因）；<0.06 FLAT。
- 亮度三带任一 >85% = 价值塌陷；主体-背景对比比 <1.25 糊入背景；空气透视远景向雾色收敛且对比同步衰减。亮度口径（线性/感知）写进 declare 不混用。

## R14 运动节拍
- 接触与节拍写帧表（adapters/threejs/detail/motion-beat.js `trackAt`），缓动只用五原语（linear/smooth/easeOut/easeInOut/anticipate），新增声明。
- 接触帧误差 ≤1 帧、循环接缝全分量实测（取模恒等式不算审计）、事件间隔 CV 0.15–0.6（全等=节拍器）、音画偏移 ≤20ms。

## R15 风格统一
- 风格向量六轴（写实度/饱和/描边/细节密度/粗糙/对比）+五预设（adapters/threejs/detail/style-unity.js）；单件距目标 >0.28 判混搭，一件混搭全场 FAIL。
- 形体-材质写实度差 >0.45 必判 CLASH（卡通形+写实材反模式的机器判据）；recipe 先行选预设再生成。

## R16 性能预算
- 三档预算 mobile/desktop/hero（adapters/threejs/detail/perf-budget.js，面数/drawcall/纹理显存/像素），任一超顶 OVER，80–100% TIGHT 留后期余量。
- 降级阶梯固定顺序：像素比→阴影图→远景档→远景实例→后期→主体细节（最后）；只降采样不降真实性。帧时模型是估算，真实 GPU 帧时间实测前标 UNVERIFIED。

## R17 审计门聚合
- 分母冻结（adapters/threejs/detail/audit-gate.js）：required 缺席或 SKIP 总判 PARTIAL，禁止空指标 PASS 缩分母；FAIL 优先于 PARTIAL。
- 每道门须过负对照（坏样本 FAIL+好样本非 FAIL）才有效；维度评分看地板维不看平均；数值声明缺测量方法/样本量记 UNVERIFIED。

## R18 路由精度
- 题材词打分路由（adapters/threejs/detail/routing-precision.js，数据表与 spec/routing.md 同源改表同步）：置信 ≥0.5 才 CONFIDENT，前二差 <0.15 判歧义双声明，无命中先测量不硬套最近邻冒充。
- 资产闭包按路由名次合并去重，主形式资产在前；新题材验证后回填路由表（手册即资产）。

## R19 候选筛选
- 先定量表再生成（adapters/threejs/detail/candidate-screen.js，材质权重最高 0.25）；地板维门先于加权分，淘汰必给理由；Pareto 前沿外先剔。
- 候选多样性均距 <0.08 = 同质换汤，须重生成方向而非筛选；筛选增益=胜者-均值诚实记账，不冒充整体变强（均值即协议水平）。

## R20 参考采样
- 参考图先采样再配色（adapters/threejs/detail/reference-sampling.js）：色相桶色板份额、亮度带、主体 bbox/锚点全从像素来，`declareTargets` 生成数值靶。
- 采样靶写进 declare，数字只能被 check 证据移动；主体 bbox 喂 R11 构图复算，色板喂 R12 秩序判，价值带喂 R13——采样与审计同源闭环。


---

# 打磨第21–30轮（形体/起伏/接触/水体/植被/建筑/姿态/步态/UI/收尾）

接 detail-polish.md（R11–20）。每轮一维度，资产 adapters/threejs/detail/ 纯函数，
35 项单测全过（含负对照）。未做场景复评前不宣称抬分。

## R21 形体比例
- 头身比先行（adapters/threejs/detail/proportion.js）：成人 7–7.5、英雄 7.5–8、儿童 4–5；头过大=玩偶感根因，细节救不了。
- 部件比带宽（肩/身高、腰/肩、腿/身高、动物体长/肩高）；轮廓宽度采样须有峰谷收分，恒宽判 BLOB、单调判 TUBE——团块的机器判据。

## R22 表面起伏
- 起伏按相对尺度分档（adapters/threejs/detail/surface-relief.js）：<0.2% 只进法线、0.2–2% 法线+bump、>2% 须真几何；法线强度随粗糙度衰减。
- 频率三带齐全且中带 ≥15%（缺中带=塑料、微带 >45%=噪点）；texel 密度全场比 ≤2，近糊远锐即穿帮。解释 v3 法线贴图无感知增益：强度/尺度未标定。

## R23 接触真实
- 间隙判据（adapters/threejs/detail/contact-realism.js）：负=穿插、>1% 尺度=发飘；接触影半径随离地扩散、强度衰减，贴地最浓最锐。
- 支撑点 ≥3 且重心投影在支撑区内缩 10% 内；墙根/石基 0.1–0.3m 积尘压暗带治发飘。接触是真实感最便宜的一档，先于材质堆料。

## R24 水体
- 菲涅尔 f0≈0.02 掠射趋 1（adapters/threejs/detail/water-body.js）；Beer 深度衰减红光先吸收，深水偏青不靠调色。
- 波谱三带速度由色散 v=√(g/k) 导出不许手填；泡沫覆盖 2–25%，满屏白=牛奶；粗糙度随风速 .05–.4。

## R25 植被
- 群体统计优先（adapters/threejs/detail/vegetation-audit.js）：簇密度带宽（草 40–400/m²）、株间色相抖动 ±0.03/明度 ±15%（全同=塑料克隆）。
- 远近形态按投影像素切（>220 真几何、60–220 alpha 卡、<60 剪影）；风相位按位置哈希去相关，振幅随高^1.5 梢动根不动，全场同相=果冻。

## R26 建筑构件
- 构件清单十件（adapters/threejs/detail/building-parts.js：基座/墙身/檐口/屋面/屋脊/开洞/窗台/檐沟/门/烟囱），缺 >3 判 FLAT 贴纸。
- 窗墙比住宅 .15–.35（0=碉堡）；屋面坡度瓦 25–45°、雪区 ≥35°；同排建筑变体轴 ≥3（高/色/屋型/开洞），全同=复制粘贴街。

## R27 人物姿态
- 关节限位表（adapters/threejs/detail/person-pose.js）超限即 BROKEN；对立式髋肩反号 2–8°，全 0=站桩。
- 重心投影在支撑区内（行走单脚期放宽）；视线头-目标夹角 ≤25°，无目标须声明放空。锥袍站桩三判据齐抓。

## R28 动物步态
- 步态=相位表（adapters/threejs/detail/animal-gait.js：walk/trot/gallop/bound 四腿相位+占空比），落足事件表供接触帧审计。
- 滑步判据：着地期足速与体速差 >10% 判 SKATING；躯干起伏 walk/trot 每周期 2 次、gallop 1 次；头颈与前肢反相。

## R29 UI克制
- UI 面积 ≤15%（adapters/threejs/detail/ui-restraint.js），>25% 判 TAKEOVER；层级 ≤3、正文行 ≤6。
- 文字对比 WCAG 正文 ≥4.5/大字 ≥3，场景上文字须背板或描边；安全边距 ≥4% 短边。UI 是画框不是主体。

## R30 收尾审计
- 全门聚合（adapters/threejs/detail/final-audit.js）：分母冻结，required 缺席/SKIP 只能 PARTIAL，FAIL 判 BLOCK，不许拼凑 PASS 交付。
- 地板维判定不看平均（地板 <3.5 写明差多少）；未验清单每条须原因+影响面；与上一版逐维回归，任一维退 >0.2 须声明，不许只报涨的。

## showcase20 R16 the-bell-pond 光色（versus5 对照 Astra）
- 差距：skill 暗青灰平水 vs Astra 翠绿透光水+强焦散+金光束+粉樱前景。根因不是曝光不足一档，而是水体四场全被压暗：Beer 吸收过强、床色过暗、水面 alpha .8 盖住焦散层。
- 机制「透光水三件套」：①吸收系数降约 1/3、床色抬到翡翠绿（G 通道 ≥.5）让深度色从黑青变透绿；②水面 alpha 降到 .60–.84 使床层焦散（amp ~1.15）透出，焦散只在床层加、水面只加不规则闪点（相位被低频正弦扭曲，规则点阵=波点布，pow≥24 且 amp≤.3）；③互补色前景框：暖粉前景簇（emissive .28）压画面四角与翠绿水互补，光束辉光半径/不透明度翻倍作唯一高亮线。
- 反例实测：只抬曝光到 1.34+高饱和天反射 = 平涂青色塑料水；曝光回 1.22、靠床色/焦散透出才有纵深。先调「透」再调「亮」。

## showcase20 R17 strata 材质（versus5 对照 Astra）
- 差距：skill 远景暗机房、芯片不可见 vs Astra 芯片叠层特写金铜反光+针脚阵列。根因双重：①metalness=1 无环境贴图=纯黑（金/铜/钢全灭，只剩 emissive）；②默认帧停在 board 远景阶段，材质再好也看不见。
- 机制「金属先给环境」：程序化 equirect 画布（冷蓝底+暖/冷条形光源）→ PMREM → scene.environment，金属 envMapIntensity 1.3–1.6、roughness .18–.24；无 HDR 资产时这是最低成本的金属成立条件，禁止裸 metalness 上场。PCB/die 用 emissiveMap=自身贴图 .3–.6 让走线自发光（Astra 的电路辉光），地板 roughness .16 金属化出倒影感。
- 机制「爆炸叠层」：芯片主体做 3 层错高金属板（铜/金/钢+金边框）+层间针脚阵列（棋盘抽稀防糊），材质层级靠层间阴影与针脚密度读出来，单块 die 贴图读不出「strata」。
- 默认帧即材质帧：初始 t 停在主体最近的阶段、镜头推近到主体占幅 ≥40%，scrub 初始值与 t 同步；远景阶段留给用户拖动，不作首帧。

## showcase20 R18 mouthful 光色（versus5 对照 Astra）
- 差距：skill 暗紫剧场+小玩偶 vs Astra 纯黄场+高饱和毛怪占满画面+粉彩音节块。暗场不是「高级」，在儿童/毛绒题材里是价值塌陷：主体色被背景吃掉一半。
- 机制「题材定价值场」：先按题材情绪选背景价值（毛绒/儿童=高价值暖黄场 radial 中心近白→边缘橙），主体色同步升饱和（粉 #f28bb4→#ff6fa5 一档）+ CSS saturate(1.25)，暗色只留给控制面板作对比锚（37vh 紫面板 vs 63vh 亮舞台）。背景翻亮时标题/名字色必须翻深（深梅红字+浅色投影），否则文字消失。
- 音节气泡做成实体块：粉彩底（各角色 belly 色）+22px 粗字+底边 5px 暗边=键帽感，对应 Astra 前景音节砖；气泡放大后须同步压主体高度防压标题（svg 164→152px、标题上移）。

## showcase20 R19 abyss 构图（versus5 对照 Astra）
- 差距：skill 全景礁湖 diorama、水母只占 15% vs Astra 单只水母占 55%、深蓝负空间、触手贯穿画面。内容越丰富越要砍首帧：生态系统是背景，主体只有一个。
- 机制「主体占幅优先于场景完整」：follow 镜头距离 14.6→8.8、主体 scale 1.18→1.55，目标点偏置（tgt=主体+(-1.7,-0.55)）把主体钉在右三分锚点；相机略低于主体仰拍，海床/地平线退出画面换负空间。初始 camPos 直接设在近景位，避免 lerp 途中帧被截图/首帧远景。
- 机制「配角让位」：鱼群轨道中心 z -4→-8.5、hero 鱼移出主体象限，配角只许在主体背后/侧边活动，禁止穿过主体轮廓（穿伞盖的鱼=构图事故）；雾密度 .028→.034 让礁体退成剪影层。长触手/长尾主体把附属肢体拉长 1.35 倍贯穿画面下沿，纵向线条是构图骨架。

## showcase20 R20 moon-garden 构图综合（versus5 对照 Astra）
- 差距：skill 穹顶全景、月亮小而偏、黄铜发暗 vs Astra 对称正面构图：巨月金环居中、反光水道引导线、两侧齿轮/棕榈对称框、暖灯点缀。
- 综合机制「对称仪式构图」：①标志物居中放大到占幅 ~30% 并加双环框（月+金环，环是构图锚不是装饰）；②镜头推近降低（z 22.5→18.6、y 4.3→3.5、lookAt 抬高）让前景齿轮/百合压边成框、穹顶退为背景层；③地面引导线：中央水道（低粗糙金属面+黄铜边）+广场改反光（roughness .85→.28），纵深靠反光带读出；④复用 R17 环境贴图救黄铜、R16 前景花簇压底角、内侧补一对暖灯。五轮机制在一题叠加不冲突的前提是分工明确：构图定锚、光色定场、材质给环境、前景框收边。
- 注意：标志物被中景拱/齿轮遮挡时先放大标志物再挪遮挡物，遮挡产生的层次是纵深不是缺陷，前提是环轮廓完整可读。

## detail-deep 六题细节深挖（2026-12-16）
- 亮度补偿分工：曝光只动 +0.12–0.22EV（主体近白/水面洗白即停），其余靠补光（IBL/key/rim/accent 同步抬）、雾色提亮降密、backdrop 光束增益；饱和靠 albedo 提纯而非全局 saturate，高 emissive 被 ACES 去饱和洗白时反向操作：深 albedo + 降 emissive，颜色回来。
- 物理序不破：水 sigma 降幅保持 R>G>B、alphaDeep 微抬防洗白；先调透再调亮的反例复现（+0.25EV 水成 pale mint）。
- 微观显形须与几何同相位：玻璃棱脊高光 sin(ang*16+x*2.6)^6 与 fluting 对齐、闪光骑棱脊（乘 .35+.95*crest）；蚀刻环/pinstripe 给碗间暗间隔治叠盘读感；Fresnel 幂升、中心 alpha 降、彩虹混降治 alpha 叠加洗白。
- 毛绒=股线密度+毡面抖动：确定性种子短弧 150+ 条/只 clip 进形内 + feTurbulence 位移毛边 + 径向渐变 lite→col→dark；次级形纽扣眼/缝线/爪垫/腮红排线。UI 面板压缩有内容下限（37→31vh，28vh 裁切回退），压缩须同步收字号格高。
- 纹理密度反推：月面 canvas（月海+120 坑亮缘/影弧+limb 暗化）、PCB 走线 340+900 过孔+丝印、RAM 标签+金手指+芯片真凸出（凸 0.005 不可见、0.17 才读）；器件小件 22→64+VRM 环+排针，密度花在主体近旁。
- 植被层避让主体引导线：草叶 1500 实例避水道 |x|<2.35、花点/hedge 叶球补层；遮挡物移出光轴（百合 ±1.2→±2.85）+ glitter 带/涟漪/导光点让水道可读，相机抬高露水面带。
- 假景深声明：CSS backdrop blur 径向 mask 只对固定首帧成立，orbit 时模糊带固定屏幕边缘，须标注非真 DOF。
- 细节三层粒子：浮游+近景暖 bokeh+气泡分层给纵深；光柱渐变 alpha 柔边防硬帘；樱花簇数翻倍半径减半去块状。

## unified-polish 最弱4题（2026-12-16，统一台账代表12题材质 2.62→3.38→4.67 专项）
- pelican-funicular：窗框入画作前景框（框距相机按 fov 反推半宽，框外=无框）、鹈鹕羽 scallop 纹理+翼羽片实例行列、针织围巾 V 纹 bump、枝条松替代锥松、高度场山脊替代锥山、轨道收窄下沉。教训：锥体堆叠（锥松/锥山）是材质低分签名，换生成方式比加纹理有效。
- cavaliers：hero 车前 3/4 占幅 55%+、狗头放大到脸可读（耳=叠瓦椭球、斑纹 cap、舌/鼻高光）、清漆车漆+铬件 material-envMap、路面 quad 绕序错误会被下层海洋盖住（DoubleSide 或查绕序，截图亲验才发现）。教训：主体小的时候一切材质投入不可见，先夺构图。
- abyss：水母占高 ~78%、UI 一行 caption、fresnel 肋纹钟（alpha=.16+fres*.62+肋纹）+内脏+口腕带+46 触手管、god-ray additive quad、海床降到画外下沿只留剪影礁。教训：生态完整度让位于单一主体，配角（小水母/鱼群）只做纵深。
- planet：星球占高 ~85% 全亮面、landField 单源（色/位移/散布）、实例树/屋/山按场掩码散布、云簇压扁半透明、大气 fresnel rim。教训：散布件尺度须按星球半径标定（树高 >2% 半径即尖刺、云盘 >8% 即白盘），先定占幅再定件尺度。
- 通用：四题共用「构图夺权→次级形→材质三件套→光色纵深」顺序与 SwiftShader 预算纪律，详见 spec/light-and-material.md 统一对比节。

## 非对称构图平衡迁移+锥形团块形体（2026-12-17）
- 非对称平衡不是"主体放三分点"：hero 偏心 0.10-0.34、配重异侧重量比 0.35-1.45、纵向错层 ≥0.10、全场质心偏离 ≤0.09 四条件同成立（detail/composition-balance balanceAudit）。视觉重量 √面积×饱和×对比×细节——大而灰的山可作配重压小而艳的 hero，面积线性口径会误判配重抢主体。
- 迁移靠 asymmetryPlan(heroSide)：配重区/重量带/错层量/引导线方向成套声明，镜像机位只翻 side；declare 写元素表（位置/面积/饱和/对比/role），截图后 pixelBalance 复算质心，双口径不一致先查元素表漏记大面积低显著区。
- 锥形团块破锥五件（forms/conical-mass）：峰顶偏心、肩部平台、径向叶瓣、冲沟同源、裙边外张；审计对正圆锥负对照（coneDev/straightRatio/radiusCV/kink 四条件）。锥松/锥山/干草垛同族：先换生成方式，纹理后置。
- volcano-camp 复测（2026-12-17）：非对称平衡感知转化（A/B 不倾倒、像素质心 .49-.50、镜像 C 重量不倒），但眼流不随重量迁移——C 负空间侧无前景锚点读塌空、峰尖外翻带视线出画。asymmetryPlan 须补：负空间象限放前景小锚（石/草簇/影），配重剪影尖端朝向 hero 内收。锥形件量化 BROKEN_CONE 感知仍锥：表面沟壑/岩层着色对比不足时形体破锥不可见，同图锥形件（帐篷+草垛+火山+篝火）叠加成三角套三角，declare 须查形体语言去重。

## 锥形表面着色同源+形体语言去重（2026-12-17）
- 病灶（volcano-camp 独立评审）：破锥五件量化 BROKEN_CONE，感知仍
  光滑三角锥——表面平色时形体破锥不可见；且火山+帐篷+草垛+篝火
  四锥同框成三角套三角。修法不在再加叶瓣幅值，在表面与全图两层。
- 表面同源（conicalSurface 单一事实源）：同一 patch/rib/gully 场同时
  驱动半径位移、岩层分带（有效高程 effT=t+patch·.035−gully·.10，
  分带被沟下切扭曲、层底檐影）、沟暗（gully·3+ledge）、棱脊提亮、
  裙边碎石（沟口堆积）、植被（沿沟汇聚）、雪舌（沟内积雪下延，
  雪有效高程与岩层反向 +gully·.14）。着色另起噪声=贴花，形色错位。
  审计 conicalSurfaceAudit：shadeStd>.07、沟-明暗相关<−.30、分带≥5
  三条件判 SURFACE_HOMOLOGOUS；surface=0 平色负对照隔离变量。
- 峰尖钩回收：apex 偏移中段长出、近顶回落 38%，偏心收窄 .08–.18R；
  尖端外翻读巫师帽，截顶+回落双收。
- 形体语言去重（shapeLanguageAudit，declare 阶段）：剪影族登记
  （conical/ridge/slab/cylinder/dome/arch/blob/hull），锥族件≥4 或
  视觉重量份额>.55 判 TRIANGLE_SOUP，≥3 或>.42 判 CONICAL_HEAVY；
  DEDUPED 须锥族≤2 且异族配重≥2 族（份额≥.08）。帐篷/锥松/篝火锥/
  草垛与火山同族——换色换大小不算去重，须换剪影族（横板/竖塔/拱）。
- 新题复测《晨光梯田·红风车》(2026-12-17):A 2.60/B 2.70/C 2.90 胜,
  一稿未成立。表面同源隔离 A>flat +0.30,岩层分带可读,但沟壑不可读、
  仍读光滑三角锥——分带是画在平滑曲面上的条纹,无凹凸错台,剪影
  两条近直斜边。去重 soup 2.40<A,评审判教科书式锥形堆叠,去重版
  单调中等(球冠/矩形条重复成新单调)。下一杠杆:沟壑几何加深+
  脊线转折/崩塌缺口破剪影,不是再加分带对比。

## 输 bare 复核与构图修复输轮教训（rerun11 recheck，2026-12-17）

> 反例登记（输轮·不叠终版·禁默认）：hero 前置放大、前景层退让两修复变体配对盲评均输、淘汰；诊断成立≠干预成立。

rerun10 终版输/平 bare 三题归因：合并退化全部排除（pelican-
funicular final 与开局逐字节同图、moon/cavaliers 合并件各自
配对验证过且数值向 Astra 靠）；评审方差 ±0.1–0.2 解释 moon
终版回落；真因在构图层——pelican hero 代理 .071 只有 bare
.172 的 41% 且红框在 hero 之前遮挡主体、moon 前景边缘密度
bare 的 2×（负空间被挤没）、cavaliers 时段/姿态（bare 金色
黄昏+车侧面大 hero vs skill 正午+车头朝镜头）。flat/hiSat/mid
数值 skill 普遍赢 bare 却输分：数值靶与评审的脱钩点在 hero
占比与负空间，target 门不量这两项，declare 须另报 hero 占幅
代理与前景密度，不许只报价值/饱和八数。

两修复变体配对盲评均输，**淘汰不叠入终版**：

- **hero 前置放大**（pelican-funicular，3.6→3.4 输）：hero 移到
  框面之前+scale 1.04→1.14，hero 代理 .071→.103（+45%）、
  dark 向 bare/Astra 靠，代价 hiSat .159→.185（红围巾占幅
  升）。dose1 scale1.30 过冲（头顶裁切、喙横贯全幅）。教训：
  hero 占比代理涨 45% 未转化感知——放大同时放大饱和配角与
  裁切风险，hero 前置不是无条件杠杆，剂量上限由裁切/饱和
  代价决定；诊断（被框遮挡）成立不等于干预（前置放大）成立。
- **前景层退让**（moon-garden，3.9→3.8 输）：百合缩小后退、
  大齿轮外移缩径、蛾减量降 opacity，meanL/dark/bright 全向
  bare/Astra 靠、亲眼负空间打开，但下半边缘密度 .086→.087
  未降（内圈齿轮露出来补边缘，拥挤从「花挤」转「齿轮显」）。
  教训：退让一层会暴露下一层，前景密度是全层账不是单层账；
  边缘密度代理对层间转移不敏感，验收须亲眼+分层计数。
- 通则：构图修复与数值修复同罪——代理量改善不算赢，配对
  盲评判去留；输轮不叠、不靠加剂量翻案（同 §11 中带/饱和
  输轮先例）。下一杠杆登记：cavaliers 黄昏时段重光照、
  moon 齿轮层密度、pelican hero 身份（喙体积）而非占幅。

## R31 扣细节像素审计（2026-12-22，10 例复跑后）
- 病灶：机制/剂量单测全绿、盲评多平局——小剂量在并排尺寸不可见，差距沉在主体细节层级/材质微纹理/边缘/接触/色彩过渡。扣细节先量化再改，禁止凭感觉堆料。
- 纯核 adapters/threejs/detail/detail-audit.js：`detailAudit` 量边缘占比/硬切占比/平滑过渡占比/过渡:硬边比/8×8 块微纹理中位/平涂块占比/量化色数；`contactDarkening` 量主体框下带 vs 侧带亮度比（≤0.82 有接触影、0.95–1.05 发飘风险、贴边 UNVERIFIED 不假判）；`detailDelta` 同尺寸配对差。域外输入抛错 fail-closed。
- 全图 flat 含刻意负空间（星空/海面/雪原），主体细节必须 `crop` 主体框内量；全图与裁框双报，不许只报好看的一个。阈值 tuned 起始带，只作同题材同尺寸配对比较，不作跨题材绝对分。
- 单变量轮纪律：每例只改一个细节机制（接触影/边缘高光/微纹理/过渡带/次级形五选一），改前写预期指标方向，改后 detailDelta 证像素真动 + 双盲评判去留；指标动而盲评平/输 = 剂量不可见或方向错，登记不叠加第二变量掩盖。
- 2026-12-22 基线（polish-retest 10 帧全图）：平涂块占比最高 04 战舰 .691/01 黑洞 .651/1007 海盗船 .570（均含大负空间）；微纹理中位最低 04 .0017/1007 .0050/01 .0051，最高 992 工坊 .0509；过渡:硬边比最低 02 SOLARA 3.04/04 3.13（硬切感最强）。明细 validation/detail-polish-20261222/（包外）。
