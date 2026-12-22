# 分镜头渲染元素对照与缺口机制（2026-12-21）

来源：用户提供的分镜头渲染拆解对照表（10 镜头 / 6 类核心元素 /
实时降级思路），为用户自有分析材料，无外部代码/资产复制。
原理为公开物理与图形学常识（Snell/Cauchy/Beer-Lambert/Bond 数/
球冠几何），原创实现于 `detail/shot-elements`。

## 0. 逐项盘点（覆盖=有可执行件，提及≠覆盖）

| 镜头 | 元素 | 状态 | 依据 |
|---|---|---|---|
| 片头文字 | 2D UI / SDF 字体 | **缺口→本轮补** | ui-restraint 只判面积对比，无 SDF 覆盖核 |
| 流体形变 | 矢量场平流 | 已覆盖 | particle-fx 力场重积分 / swash 输运 |
| | Marching Cubes/SDF 等值面 | 已覆盖 | geometry-kernels 等值面 + sdf-form smooth-min |
| | SSS 蜡质 | 已覆盖 | tissue-system / thickness-volume |
| | 薄膜干涉 | 已覆盖 | material-effects thinFilmRGB |
| | 柔和 IBL / 追踪准星 | 已覆盖/题材件 | lighting makeEnvIBL；准星为 HUD 题材不建核 |
| 等高线山谷 | 体素/等高线挤出 | 已覆盖 | section-terrain / distant-ridge 等高线纹 |
| | AO/SSAO | 已覆盖 | post-system / gtao-system |
| | 体积雾 Ray Marching | 已覆盖 | volumetric-cloud / thickness-volume slab |
| | SDF/顶点形变转场 | **缺口→本轮补** | 无转场权重/覆盖守恒核 |
| 破碎水浪 | FLIP/SPH | 部分 | particle-fx PIC-lite 非真 FLIP；实时走 VAT 降级（本轮补预算核） |
| | IOR/Beer/边缘色差 | 已覆盖 | water-system / water-body / transparent-system |
| 托卡马克 | 硬表面 PBR 金属 | 已覆盖 | material-router / filament-system F0 |
| | 等离子体体积/软粒子 | 已覆盖 | particle-system 软粒子 + thickness-volume |
| | 多反弹 GI/光追反射 | 部分 | gi-system 一次反弹 / ssr-system；真光追无（引擎边界，声明降级） |
| | 浅景深+Bloom | 已覆盖 | post-system DOF/Bloom |
| 山谷奔跑者 | NPR→PBR 转场 | **缺口→本轮补** | stylize-system 有 NPR 本体，无转场契约 |
| | 地形细分位移/瀑布雾 | 已覆盖 | ground-contact / water-curtain / canopy 光束 |
| | 湿面 SSR | 已覆盖 | ssr-system / planar-reflection |
| | 大气散射+God Rays | 已覆盖 | skybox / canopy tau 光束（Rayleigh/Mie 为规格提及，起始带） |
| | 逐物体运动模糊 | 部分 | particles-and-post §2.8 有规格，无纯核（快门角/tile-max 未落码，登记） |
| 芯片微距 | 走线挤出/各向异性/薄膜 | 已覆盖 | tech-detail-system / material-effects |
| | 微距硬光/极浅景深 Bokeh | 已覆盖 | post-system DOF（gather 无前景扩散边界已声明） |
| 滴液→体积空间 | 表面张力/弯月面解算 | **缺口→本轮补** | transparent-media 只有定性描述，无球冠/Bond 核 |
| | 嵌套介质多反弹折射 | **缺口→本轮补** | material-identity 提及嵌套纪律，无 Snell 链/色散核 |
| | 异质密度场自发光体积 | 部分 | volumetric-cloud 单层 slab；降级预算本轮补 |
| 韦伯望远镜 | 裁剪平面/缩放/实例化构建 | **缺口→本轮补** | 实例化已覆盖，裁剪扫过+错峰排程无核 |
| | 褶皱遮阳盾/镀金主镜 | 已覆盖 | organic-surface membrane / material-router 金属 |
| | 单平行光零补光+HDRI 反射 | 已覆盖 | lighting（EV 标定防洗白） |
| | Lens Flare+胶片颗粒 | **缺口→本轮补** | 颗粒 post-system 有；光晕全包 0 命中 |
| 磨砂卡片→玻璃环 | 磨砂折射 | 已覆盖 | transparent-system 真透射 |
| | 参数化 Torus Knot | **缺口→本轮补** | 全包 0 命中；jellyfish 参数曲面为单题件 |
| | RGB 色散+Clearcoat | 部分 | 色散本轮补 Cauchy 核；Clearcoat 材质预设提及 |
| | 柔光箱 IBL/软阈值 Bloom/ACES | 已覆盖 | ltc-system / post-system / color-kernels |

六类总览结论：几何形变、材质介质、光照反射、体积大气、合成后期
五类主体已覆盖；物理仿真类 FLIP/SPH 为近似（PIC-lite），真解算
不在零依赖定位内，走 VAT 烘焙降级。真缺口集中在「镜头级契约」
（光晕/转场/裁剪构建）与「小尺度介质解析核」（嵌套/液滴），
不是大系统缺失。

## 1. 补入机制（detail/shot-elements，@bound PARTIAL）

- **镜头光晕** `lensFlareGhosts`：鬼影沿光源→中心轴等距外推、
  强度 exp 离轴衰减、径向色差随序增、宽银幕横条独立账。
  失败长相：鬼影贴光源同侧（轴向反了）、强度不随离轴变。
- **参数曲面** `torusKnotPoint/Tube` + `parametricGrid`：平行移动
  标架（径向参考）防 Frenet 翻转；管面点距中心线恒=tube 为 check。
- **裁剪构建** `clipBuildPlan/clipPlaneAt/clipCoverage`：平面扫过
  与实例错峰双账，覆盖率盒近似 0→1 单调；端点闭合。
- **嵌套介质色散** `cauchyIOR/snellChain/dispersionSpread/
  nestedDowngrade`：逐层 Snell+Beer、全反射判、Cauchy 三波长
  偏移差（B=0 时 spread=0 回白为 check）；降级阶梯
  多反弹→单次+屏幕色散→LUT，预算不足标 PARTIAL 不假 PASS。
- **液滴弯月面** `dropletCap/bondNumber/meniscusRise`：球冠体积
  守恒反解、Bo 判毛细/重力 regime、毛细长度 λc≈2.7mm（水）。
  微米尺度禁用 toFixed(6)（会归零），用有效数字。
- **VAT 烘焙** `vatLayout/vatQuantError/vatSample`：贴图尺寸/字节
  账、16bit 量化误差毫米判、帧插值端点闭合。FLIP/液滴离线
  解算的实时落地路径，烘焙源不在包内。
- **体积降级** `volumeTransmittance/volumeDowngrade`：Beer 透射
  解析核；低分辨率+历史权重等效步数只在静止成立，运动回落
  必须声明（note 字段强制）。
- **镜头转场** `shotTransition/sdfMorphCoverage`：smoothstep 权重
  和恒=1、两端纯态；SDF 混合非真距离，细颈断裂须灰模核查。
- **SDF 文字** `sdfTextCoverage/msdfMedian`：覆盖率解析近似、
  MSDF 中值重建保尖角；pxRange<2 标 PARTIAL。
- **declare 审计** `shotElementsDeclareVerdict`：色散无降级声明
  FAIL，其余缺项逐项列名。

## 2. 实时降级思路落账（对照表三条）

1. 嵌套介质与色散 → `nestedDowngrade` 阶梯 + 预算判，LUT 档
   PARTIAL（视角相关折射丢失）。
2. 高精度流体与液滴 → VAT 预算核（布局/量化/插值），Alembic
   导入不在零依赖定位，声明为宿主职责。
3. 异质体积 → `volumeDowngrade`（分辨率×步数×历史权重账），
   TAA 本体 taa-system 已有，运动失效声明强制。

## 3. 边界

- 全部纯核为解析/预算层，不含 shader 本体；实渲验证为示意级。
- 起始带 tuned（鬼影间距/衰减、量化毫米判、pxRange）；
  Cauchy 系数、毛细长度为物理量级 measured。
- 真光追、真 FLIP、逐物体运动模糊纯核仍缺，登记不冒充。
- 效果层 PARTIAL：未独立评审，真 GPU UNVERIFIED。

## 4. 深挖细化（2026-12-22，探针实测后修复）

输入纪律同 perceptual：数值核域外/NaN 抛 Error，declare 收集问题判 FAIL。

| 核 | 原理 | 边界 | 失败模式（探针实测→处置） |
|---|---|---|---|
| lensFlareGhosts | 鬼影沿光源→中心轴外推，exp 离轴衰减 | lightUV 出框合法；count=0 只剩横条 | count=2.5 产 3 鬼影、strength<0 负强度、NaN 坐标 → 抛错；aperture=叶片数须整数>=3 |
| torusKnotPoint/Tube | 中心线+径向参考标架管面；扫掠 p/q=(2,3)(3,7)(5,2) 管距误差 <2e-6、帧连续 minDot>0.9997 | gcd(p,q)>1 单曲线提前闭合重描一分量，链环多分量不冒充 | p=2.5 首尾缝实测 2.7 不闭合 → p/q 正整数；ref∥T 时 N 归零管面塌陷 → 换最不对齐轴兜底 |
| parametricGrid | 通用参数网格顶点+索引 | 接缝靠 fn 周期性，核不验 | nu=0 产 NaN 顶点 → 正整数+顶点上限 4M |
| clipBuildPlan/PlaneAt/Coverage | 平面扫过+错峰双账，覆盖 0→1 单调 | 盒近似体积分数 | 空 items 产 lo=Inf/hi=-Inf、stagger=2 排程冲出 [-0.67,4.67]、axis=5 全 NaN → 抛错；stagger∈[0,1] |
| cauchyIOR | IOR=A+B/λ²，蓝>红 | B=0 无色散回白（check） | λ=0 产 Inf、λ<0 平方冒充正波长 → λ>0；B<0 反常色散不在模型内抛错 |
| snellChain | 逐层 Snell+Beer，平面链不变量 ior·sinθ=incidentIor·sinθ0 | **空气入射+各层 ior>=1 时平面链 TIR 数学不可能**，真实液滴 TIR 来自曲面法线变化不在本核；新增 incidentIor（介质内入射）使 TIR 可达可测：玻璃内 50°>临界 41.8° 全反射、30° 出射 48.59° | θ=120° 冒充 60°、thickness<0 透射率 2.74>1、ior=0 误判 TIR → 域收紧抛错 |
| dispersionSpread | 平板三波长横移差 | 平板出射与入射平行，是横移非角分离；棱镜/曲面角色散不在近似内 | thickness<0 负偏移被 abs 掩盖 → 抛错 |
| nestedDowngrade | 降级阶梯+预算判 | estMs 为 tuned 起始带，不随分辨率/层数缩放，不得当实测帧时（PARTIAL 保留） | layers=0 仍 PASS → 整数>=1 |
| dropletCap | 球冠体积守恒反解 | θ→0 膜状 R 发散、θ→180 点接触，两端病态 | θ=0 产 Inf、θ=200 产负底半径、V<0 负半径 → θ∈(0,180) 开区间+V>0 |
| bondNumber/meniscusRise | Bo 判 regime；λc=√(γ/ρg)≈2.71mm（水） | 爬壁高为量级近似，非 Young-Laplace 解 | γ=0 产 Inf 误判 gravity、L<0 平方掩盖、γ<0 产 NaN → 抛错 |
| vatLayout/QuantError/Sample | 字节账/量化误差/帧插值 | 超 4096 附 tileCols/tileRows 分块图集路线，不再只有 fits4k 死判 | vertices<0 产负字节且 fits4k=true、bits=0 产 Inf、range<0 假 PASS、空帧/参差帧崩溃或截断 → 抛错 |
| volumeTransmittance/Downgrade | Beer 积分；低分辨率+历史等效步数（静止成立，运动回落声明保留） | verdict 是降级档位判，非画质判 | sigma<0 透射率 2.72>1、scale=0 产 0×0 却 PASS、historyWeight=1 等效步数 Inf、>1 负步数仍 PASS → 域收紧 |
| shotTransition/sdfMorphCoverage | smoothstep 权重和=1 两端纯态；混合 SDF 非真距离（细颈断裂须灰模核，保留） | mode 任意非空串 | t=NaN 全 NaN → 抛错 |
| sdfTextCoverage/msdfMedian | 1px AA 斜坡 clamp01(0.5+d)；MSDF 中值保尖角 | pxRange 是距离纹理解码量程只作质量门，不缩放覆盖斜坡（旧版未声明易误读）；pxRange<2 PARTIAL 保留 | msdf 2 通道产错值、4 通道取错中值 → 须有限[3] |
| shotElementsDeclareVerdict | 色散无降级 FAIL 等 | — | 接触角 999、vat frames=2.5、pxRange=Inf 全假 PASS → 收紧 |

PARTIAL 处置：LUT 档视角折射丢失、体积运动回落、SDF 混合细颈、pxRange<2、
量化粗档均为设计内 PARTIAL（保留并明示）；真光追/真 FLIP/逐物体运动模糊纯核
仍缺登记不冒充；shader 本体/实渲/独立评审/真 GPU UNVERIFIED 不摘。
