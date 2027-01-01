# 生成质量机制 01–08（generation-quality，PARTIAL）

纯核 `adapters/threejs/detail/generation-quality.js`（detail/generation-quality
@approx），单测 `tests/generation-quality.test.mjs`；04–07 的可运行
参考实现在 `adapters/threejs/detail/material-light-runtime.js`
（detail/material-light-runtime @approx），单测
`tests/material-light-runtime.test.mjs`，复用上述纯核与
`systems/specular-aa`，不另起炉灶。只改本地，未 push；
真 GPU、真实场景实渲与独立评审均未验，PARTIAL 不摘，不宣称画面达标。

一句话：这八项不另起炉灶。层级与关系本体已有
`spec/structure-generation.md` 与 `systems/morphology`，形体五路已有
`spec/self-form-mechanisms.md`，足迹衰减原理已有
`spec/material-recipes.md` §1，扩展瓣能量分账已有
`spec/material-extensions.md`，环境势场已有 `systems/environment-field`，
散布密度梯度已有 `spec/vegetation-and-forms.md` §3。本文件补的是此前
缺的一层：每一项给一组可生成的参数和一个可机械审计的判据，坏输入
fail-closed（抛错或 issues 判负），不静默钳制成合法值。全部数值带为
tuned/estimated 起始档，未跨题标定，换题材先探峰再引用。

## 01 多尺度形体生成

已有基础：structure-generation §1 的 primary/secondary/tertiary 按组织
角色分级，assembly-frames 的分级件数预算。新增：把「尺度」单独成账——
`multiScalePlan` 按层间特征尺度比（默认 6，合法带 2.5–16）生成三层
特征尺寸、位移振幅与预算份额（主轮廓 0.50 / 中层 0.32 / 微观 0.18）；
`multiScaleAudit` 查四件事：层间尺度比在带内（太近两层读作一层噪声，
太远中间断档）、振幅逐层严格衰减、单层振幅不超过自身特征尺寸的
35%（超过则细节自交成团）、中层加微观振幅总和不超过剪影容差
（默认 span 的 4%），以及微观预算不得超过主轮廓。
原理：细节破坏剪影不是因为细节多，而是细节振幅与主轮廓同量级；
预算反配（微观拿得比主轮廓多）正是「细节堆满、轮廓弱」的账面形态。
失效模式：三层全填凑数、微观层当 secondary 堆、振幅不衰减。
check：审计全绿且剪影容差有余量。bypass：把微观振幅抬到剪影容差
以上，审计必须判负（单测负对照）；画面上关掉微观层应只损失表面
读数、不改变黑剪影，变了说明微观层越界。

生成器调用路径（`adapters/threejs/detail/structure-runtime.js`，
单测 `tests/structure-runtime.test.mjs`）：`generateMultiScaleFeatures`
吃主体描述（`span`、`seed`、`layerBudget` 三层件数、`ratio`、
`center`、`viewDistance`），先调 `multiScalePlan` 定层带，再按层
独立命名种子流（engine-kernels 的 `mulberry32`）逐层生成特征件
清单——每件含 `id`、层名、`parentId`（中层挂主轮廓、微观挂
中层）、`position`、`scale`、`amplitude`、`orientation`，子件落在
父件尺度内，尺度与振幅都封在层带内，最后以生效层计划跑
`multiScaleAudit`。距离适配由 `distanceAdaptation` 给出：观察
距离在参考距离（默认 3 倍 span，tuned）内微观全密度，超出后
微观密度按参考距离除以观察距离线性衰减、振幅按其平方根衰减
（estimated/tuned，未跨题标定，PARTIAL）；主轮廓与中层逐件
不变，远距微观清单是近距清单的前缀子集，所以远距只少细节、
不漂移剪影。`distanceAdapt=false` 为 bypass 对照：远距仍发满
微观预算，单测断言开启时件数与振幅都严格更低、同种子深相等、
异种子不同。边界 fail-closed：`span` 或 `ratio` 越界、无主轮廓、
有微观无中层、件数非整数或超上限（十万件）一律抛错，不截断
冒充生成成功。Three 适配只消费清单：每层一个 InstancedMesh，
矩阵由位置、尺度、朝向组装，振幅作位移强度上限。

## 02 结构拓扑约束

已有基础：structure-generation §2 五类关系（附着、厚度连续、曲率
连续、空间分离、共享流场）与 morphologyAudit 的五个数；assembly-frames
的父子树与锚点重合审计。新增：与具体形态无关的节点边图审计
`topologyAudit`，边类型分 support / connect / nest / branch 四种。
支撑是方向关系：非 grounded 节点必须沿支撑边回溯到 grounded 根，
只 connect 不 support 的件判悬空——这是「看起来连着、结构上没人托」
的机械抓法。另查无向连通分量数（断连）、嵌套多父与嵌套环（非法
嵌套）、分叉角度带（默认 15°–150°，太小读作贴合、太大读作对穿）、
边上声明的连续间隙容差。未知节点引用、重复 id、自环、未知边类型
全部判负，不跳过。
失效模式：把 connect 当 support 填、嵌套成环导致生成器无限递归、
分叉角写死 180° 冒充连续。check：悬空清单为空、分量为 1。
bypass：删掉一条支撑边只留连接边，审计必须抓到悬空（单测负对照）。

生成器调用路径（同上 structure-runtime）：生成时先
`buildStructureGraph` 校验并建图（重复 id、未知节点引用、自环、
未知边类型、分叉边缺角度是结构性坏输入，直接抛错，不靠修正
掩盖），再 `repairTopology` 修正可修正违规并逐处记 `repairLog`
（含修正前后值），修正后跑 `topologyAudit` 必须全绿。修正规则
按固定顺序：分叉角钳回合法带、连续间隙收回容差、嵌套按声明
顺序保留不成环且不多父的边并断掉后来的违规边、无 grounded
根时补地面根支撑最低件、悬空件优先吸附到支撑面（给了
`groundY` 且在 `snapRadius` 内时落到支撑面加半高并置 grounded），
否则补一条到最近已支撑件的支撑边，再否则合成一个 grounded
支撑件落在件正下方并连回主分量，最后断连分量以最近件对补
connect 边。`repair=false` 为 bypass 对照：原样返回，审计必须
抓到悬空、嵌套环与越界分叉角，单测逐项断言。修不了的情形
（例如关掉合成支撑且吸附半径内无支撑者）不静默放行：
`repairLog` 记 `unrepairable` 且审计判负。可控参数有
`branchAngleRange`、`continuityTolerance`、`snapRadius`、
`groundY`、`allowSyntheticSupport`、`supportLength`；输入图不被
改动，修正只作用于副本。Three 适配消费新增 support 边生成
支撑件网格，nest 与 branch 边只作层级和朝向约束。

## 03 几何交界处理

已有基础：self-form 的 surfaceSnapAudit（悬空/下陷/跨关节计数）、
loftTopologyAudit（自交为零）、材质配方里的倒角毫米数。新增：交界
清单审计 `junctionAudit`，逐交界查穿插深度、悬浮间隙、壁厚、倒角
半径、接缝错位五个数。关键区分：穿插不是全错，浅埋（不超过半壁厚）
是装配手段，穿透壁厚是破面；悬浮间隙超容差且未声明悬吊判负，声明
悬吊必须写 supportedBy；倒角半径有下限（刀锋边读作 CG）也有上限
（超过半壁厚读作肥皂）；壁厚低于下限判零厚度穿帮。空清单判负——
没有分母的审计不算审计。
失效模式：用大穿插掩盖对位不准、悬吊件不声明支撑、倒角全场一个
半径。check：五个数逐交界在带内。bypass：把穿插深度抬过半壁厚或
把间隙留着不声明，审计必须判负（单测负对照）。

生成器调用路径（同上 structure-runtime）：`resolveJunction` 吃
两件的包围盒（`min`/`max`，或 `center`/`size`，或
`surfacePoint` 加轴对齐 `normal` 加 `size`），先算接触轴
（分离时取间隙最大轴、全重叠时取穿插最小轴）、接触面中心与
面积、沿接触轴的有符号间距（正为悬浮间隙、负为埋入深度）、
壁厚（声明值优先，否则取两件最小边，estimated），再输出
可动件的 `offset`、修正后包围盒、倒角参数与逐项 `repairLog`，
并按修正后包围盒复测组装交界条目跑 `junctionAudit`，不拿
目标值冒充实测值。修正规则：悬浮件落到接触面并浅埋到目标
深度（默认壁厚的 0.25 倍，tuned，合法带为大于零且不超过
穿插上限比例）、穿透过深回退到同一浅埋带、刀锋边补倒角
（默认壁厚的 0.2 倍，tuned）、超过半壁厚的肥皂倒角收回半
壁厚、薄壁先加厚到壁厚与倒角下限共同决定的下限、横向无
重叠时对齐中心使接触面成立。声明悬吊（`suspended` 且写了
`supportedBy`）的件不移动，缺 `supportedBy` 直接抛错。
`repair=false` 为 bypass 对照：偏移为零、参数原样，悬浮、
穿透与刀锋边三种情形审计必须判负，单测逐项断言。
`resolveJunctions` 批量处理并合并审计，空清单抛错（没有分母
的审计不算审计）；非法包围盒、目标浅埋比例越界、可动件取值
非法一律抛错。Three 适配把 `offset` 加到可动件位置、
`bevelRadius` 喂倒角几何或边缘高光宽度、修正包围盒回写
碰撞与拾取盒。三项另有串联入口 `runStructurePipeline`：
生成特征件、修正拓扑、修正交界依次执行并汇总三审计。
数值带均为 estimated/tuned 起始档，未跨题标定，PARTIAL 不摘。

## 04 材质多尺度响应

已有基础：material-recipes §1 足迹衰减统一律（各层按自身坐标导数
淡出、半像素平移 shimmer 判据）。新增：解析式纯核
`materialDistanceResponse`——像素足迹（由距离、视场角、屏幕高导出，
或直接给足迹）与微特征尺寸之比 r 决定法线细节保留率
fade = 1/(1+r²)，被足迹平均掉的法线方差转入粗糙度
（effectiveRoughness = sqrt(roughness² + 0.25·normalStrength²·(1−fade))，
Toksvig 式）。近距 fade≈1 保留细节，远距 fade→0、粗糙度变宽，
高光不再闪烁。`materialDistanceAudit` 查多距离采样下法线强度单调
不升、粗糙度单调不降、远距 fade 不超过 0.15。
原理：远距闪烁不是采样不够，是亚像素法线方差没被转成粗糙度；
只淡出法线不补粗糙度，远处会变塑料。失效模式：全层共用一个 fade
坐标、常数响应不随距离变。check：三距离采样单调且远距收敛。
bypass：常数响应（关掉联动）必须被远距 fade 判据抓到（单测负对照）。

运行时深化（`detail/material-light-runtime` 的
`distanceMaterialResponse` / `distanceResponseAudit` /
`applyDistanceResponse`，单测 `tests/material-light-runtime.test.mjs`）：
宿主每帧或相机移动超阈值时按材质代表距离调用，输入观察距离（或
直接给像素足迹）、微特征尺寸、基础粗糙度、法线强度，可选纹理
尺寸与世界跨度、设备各向异性上限、视线掠射余弦；输出衰减后的
法线强度、折算粗糙度、被转移的法线方差，以及采样档——mip 档由
足迹与纹素世界尺寸之比决定（没给纹理跨度时退化为相对微特征的
相对档并标注 basis，不冒充绝对 mip），各向异性档由掠射角
1/cosView 取不超过设备上限的最高 2 的幂。`applyDistanceResponse`
把结果写进宿主注入的材质对象（normalScale 与 roughness），不
import THREE。逐像素方差细化仍归 `systems/specular-aa` 的 shader
注入，本件给材质级粗档并附 specular-aa 同方差对照值，两处只计
一次方差、别双计。边界：近距 fade≈1 保留细节，远距 fade→0 且
粗糙度变宽防闪烁；`enabled=false` 是常数响应 bypass，多距离审计
的远距 fade 判据必须抓到（单测负对照）。未实渲，PARTIAL。

## 05 材质环境耦合

已有基础：environment-field 的环境通道与势场、vegetation 的根部
压暗、建筑磨损按人流/朝向分布的定性纪律。新增：逐点耦合权重纯核
`envCouplingWeights`——积尘朝上（up²）且高处更显，湿润低处、凹处
（曲率为负）更重，磨损在凸处（曲率为正）且暴露（遮蔽低）处，
氧化偏竖面流痕，遮蔽权重为 occlusion^1.5。湿与尘互斥竞争：强者
压弱者（湿面洗掉干尘），总覆盖封顶 maxCoverage（默认 0.85）并留
base 基底份额，六权重和恒为 1。`envCouplingAudit` 查守恒与互斥
（wet·dust 不超过 0.08）。
原理：环境痕迹读作真实，靠的是与几何量（朝向/高度/曲率/遮蔽）的
相关性，不是噪声剂量；均匀噪声平铺的污渍一眼假。失效模式：五种
痕迹同场全开互相叠加、权重和超过 1 把基底吃没。check：朝上点尘
重于湿、凹低点湿重于尘、凸暴露点磨损显著。bypass：手填湿尘同高
的权重必须被互斥判据抓到（单测负对照）。

运行时深化（同文件的 `envCoupledMaterial` / `envCouplingUniforms` /
`envCoupledBatch` / `envDirectionalAudit`）：输入逐点朝向、归一
高度、曲率、遮蔽与湿度场、积尘源强弱、暴露度，权重本体复用
`envCouplingWeights`（湿尘互斥、总覆盖封顶、六权重和为一），
积尘源后乘到 dust 上、差额回填 base，守恒与互斥不破。输出逐点
调制表：roughness（尘与氧化变糙、湿膜与磨损变光）、metalness
（氧化层按权重扣减）、albedo 层色加权结果与 albedo 乘子、氧化
混合权重。消费两条路：`envCouplingUniforms` 生成纯 `{value}`
uniform 对象挂 onBeforeCompile 或 ShaderMaterial，适合整体湿度/
尘源随时间变；`envCoupledBatch` 把一批点烘成顶点色与
roughness/metalness 的 Float32Array 属性，适合静态几何。环境场
通道（wetness/moisture 等）来自 `systems/environment-field` 的
采样结果，宿主负责把场值映射到逐点输入。check：朝上干燥点尘重
于湿、低凹湿润点湿重于尘且粗糙度更低，方向性审计全绿。
bypass：`enabled=false` 时两点权重相同，方向性审计必须判负
（单测负对照）。层色与调制系数为 tuned 起始档，未实渲，PARTIAL。

## 06 复杂材质表现

已有基础：material-extensions §0 分账总式与白炉判据、各扩展瓣的
能量账；self-form 的厚度分波长吸收。新增：合法域与能量审计纯核
`complexMaterialAudit` 加薄膜光程 `thinFilmPhase`
（光程 = 2·n·d·cosθ，级次 = 光程/波长）。查：透射+反射+漫反射
不超过 1（双计能量）、透射材质的反射不低于 ior 决定的 Fresnel
正入射下限 F0 = ((ior−1)/(ior+1))²（低于下限是假账）、ior 在
[1, 2.5]、薄膜厚度在可见干涉带 50–2000nm、次表面半径为正且不
超过材质厚度（超过则处处透光读作自发光）、各向异性超过 0.05 必须
声明切线标架且小轴粗糙度不低于 0.03（针状高光别名）。不合法一律
判负，不钳制。
失效模式：扩展瓣叠加不扣 base、透射拉满反射归零、各向异性无切线
方向随机。check：能量和在 1 内且各项在合法域。bypass：透射 0.9
加反射 0.3 必须判负（单测负对照）；关瓣后 base 应按分账式回升，
只变暗说明是纯叠加（material-extensions §0 纪律，本纯核不替代
白炉实渲）。

运行时深化（同文件的 `complexMaterialParams` 与 `DEVICE_TIERS`）：
宿主声明四瓣（透射量/ior/厚度/衰减、薄膜厚度与强度、次表面
半径与颜色、各向异性量与切线标架）与设备档，先过
`complexMaterialAudit` 的合法域与能量审计——能量分账为入射光先
扣 Fresnel 反射 F0、进入份额再分透射与漫反射，透射声明超过
1−F0 直接抛错，不钳制；薄膜厚度出可见干涉带、次表面半径超过
材质厚度、各向异性无切线标架同样 fail-closed。输出 `params` 是
纯数据对象，可直接喂 `new THREE.MeshPhysicalMaterial(params)`
（颜色已转 sRGB hex，iridescence/anisotropy/transmission 等字段
与 material-router 消费口径一致）；three 无真 SSS 字段，次表面
剖面放 `extensions.subsurface` 供宿主 SSS pass 或 wrap 注入消费，
与 `materials/extended` 的 SSS 近似口径一致（wrap 非真 BSSRDF）。
降级阶梯按设备档：medium 关薄膜，low 再把透射改 alpha 混合
（opacity=1−0.85·透射量、关 depthWrite 并记录排序风险）、
各向异性改普通高光（粗糙度取两轴均方根保留高光面积），minimal
再把次表面改 wrap diffuse 加 sheen 兜底透光色感；capabilities
可逐项覆盖档位。每步降级记进 `degradations` 不静默，降级后复审
能量，降级只能减瓣不能造能。check：四档能量和都在 1 内且降级
清单与档位一致。bypass/负对照：非法参数逐项抛错（单测）。
未实渲，PARTIAL，不宣称画面达标。

## 07 光照空间层次

已有基础：color-and-light 的布光与曝光起始档、light-and-material
的接触影补位、material-recipes §5 体积步数经验、self-form 的
volumeStepPlan 步数误差档。新增：层次预算与几何关系审计——
`lightingHierarchyPlan` 由相似三角形算接触阴影半影半径
（光源半径/光源距离 × 遮挡距离）和体积所需步数
（光学厚度/单步最大 tau，默认 0.2，至少 8 步）；
`lightingHierarchyAudit` 查直射/间接/反射/体积份额和不超过 1、
间接份额不超过 0.6（环境光吞层次）、接触半径在几何半影的
0.4–2.5 倍带内（手调大 blob 判负）、体积步数不少于所需、反射
探针覆盖率（覆盖点落入任一探针半径的比例）不低于 0.95。
原理：接触阴影半径是光源角尺寸的几何结果，不是审美常数；步数
由光学厚度决定，少了是细节不连贯不是浓淡问题。失效模式：接触
影全场一个半径、探针只放主体处远景回落平环境光、间接份额拉满
压平层次。check：份额守恒、半径比在带内、覆盖率达标。
bypass：接触半径放大十倍或步数砍到所需以下，审计必须判负
（单测负对照）。

运行时深化（同文件的 `lightingHierarchyRuntime` /
`lightingSeparationAudit`）：输入当前主体与背景亮度（线性）、目标
分离差、暗部占比与暗部带，输出完整灯光参数表。主体-背景分离
剂量反解：缺口按 splitFill 分给补光增益（抬主体）与压背景比例
（降背景），一侧触界把剩余缺口转给另一侧，两侧都触界则
`achievable=false` 并给残差，不假装达标。压背景压过头使暗部
占比估计超带时 `rollbackRequired=true`，`appliedDoses` 给出压
背景回滚到带内、补光同步补足分离的剂量，原剂量保留供审计判负
（暗部占比为线性代理估计，非直方图实测）。间接光强度按份额
上限 0.6 封顶并记录 `indirectCapped`；反射探针权重按距离
smooth 衰减后归一；接触阴影半径为相似三角形半影乘半径因子，
因子出 [0.4, 2.5] 带直接抛错；体积介质可由目标透过率反解密度
（−ln T/路径）或正算光学厚度，密度触界如实标注，步数由纯核按
光学厚度定。份额账与接触半径、体积步数、探针覆盖一起过
`lightingHierarchyAudit`。check：达成目标分离差且暗部在带内、
层次审计全绿。bypass：`enabled=false` 剂量为零、分离差停在
原地，分离审计必须判负（单测负对照）。未实渲，PARTIAL。

## 08 自然分布深化

已有基础：vegetation-and-forms §3 密度梯度拒绝采样与最小间距网格
哈希、environment-field 的势场合成、structure-generation §4 删结构
剂量。新增：四机制同场的确定性生成 `naturalDistribution` 与审计
`distributionAudit`。聚集：以 clusterStrength 概率从聚集中心加高斯
偏移采样，其余均匀；排斥：最小间距拒绝采样，放不下直接抛错不静默
减量；生长竞争：每点活力 vigor 被竞争半径内邻居压力压低，
growth = vigor/(1+pressure)，低于阈值淘汰且淘汰账目（culled）
保留不静默删；区域过渡：过渡带内用 smoothstep 密度因子从 1 渐变
到 densityRatio，硬边界不允许冒充过渡。审计查最小点对距离、边界、
聚集指数（完全空间随机期望最近邻距 / 实测最近邻距，大于 1 为聚集）。
实测发现（单测标定过程）：排斥与竞争淘汰都会吃掉聚集指数——
放置时很聚集的分布，淘汰弱者后存活点明显变规则。所以聚集审计
必须查淘汰后的存活点，查放置点是自欺；参数也要给聚集留余量
（聚集半径小、最小间距相对聚集尺度小），否则四机制互相抵消。
失效模式：均匀散布冒充自然、过渡带宽度为零的硬切、淘汰不留账、
同种子不同结果。check：同种子深相等、最小间距成立、存活点聚集
指数大于 1.05、过渡带两侧密度差成立。bypass：clusterStrength=0
的均匀版必须被聚集判据抓到（单测负对照）。

多物种共存深化在 `adapters/threejs/detail/distribution-runtime.js`
的 `multiSpeciesDistribution` 与 `multiSpeciesAudit`，单测在
`tests/distribution-runtime.test.mjs`。输入是区域矩形、种子和
物种表，每物种逐项声明目标株数、聚集强度与聚集中心数和半径、
排斥半径、竞争权重与竞争半径、密度梯度的方向和强度（沿方向
指数增密，强度可负表示反向减密）、区域过渡带的轴向和中心与
宽度和带后密度比、尺度范围与活力范围；输出实例清单，每株带
位置、物种、尺度、朝向、活力、所受竞争压力和生长量，被竞争
淘汰的株单独进淘汰账目并写明原因。五机制同时成立的走法是：
每物种用独立命名的种子流（种子加物种名）生成聚集中心，物种
之间轮转下株而不是一种下完再下一种，免得排在表前面的物种
先把排斥空间占满、后面的物种无处落脚；每个候选点先过梯度
与过渡带的密度接受概率，再过种间排斥（成对距离不得小于两
物种排斥半径之和）；全部放下后统一算生长竞争，每株的压力是
竞争半径内邻居的竞争权重乘活力再乘距离衰减之和，生长量等
于活力除以一加压力，低于阈值的淘汰且账目保留，尺度由生长
量和随机种子共同决定，被压制的个体长得小。排斥或梯度或
过渡带使某株在尝试上限内放不下时直接抛错并报出物种和株序，
不静默减量；过渡带宽度为零、梯度方向为零、物种重名同样
抛错。审计只查淘汰后的存活点，查边界、种间排斥违规对数、
逐物种聚集指数、逐物种梯度密度比、过渡带两侧面积归一密度
比，以及存活加淘汰等于请求总数的账目守恒。这里有一个实测
发现必须记住：多物种交错共存时，总体最近邻大多是异种邻居，
总体聚集指数会被拉向 1（实测三物种总体 0.93、逐物种
1.54–1.74），拿总体指数判聚集会误杀真聚集，所以聚集判据
逐物种查、取均值，总体指数只报告。开关对照走 mechanisms
参数逐项关闭：关竞争则淘汰为零、存活等于请求总数；关排斥
则存活点出现重叠对且最小点对距离明显变小；关聚集（在单
物种无梯度无过渡的干净对照里）聚集指数从约 1.31 掉到约
0.98 并被审计判负。梯度与聚集会互相干扰，梯度强度太弱时
聚集中心的位置主导密度分布、梯度密度比甚至会反号，参数
要给梯度留够强度（单测用强度 2.0 时密度比约 3）。

### 08.1 多尺度生境与季节响应（T33–T38）

`distribution-runtime.buildHabitat` 使用 XZ 地面、Y 向上，`bounds` 按
`[minX,maxX,minZ,maxZ]` 排列。默认按区域 Z 向密度渐变、聚落与株间排斥播种；
已有多物种落点时传 `sites`，沿用其 ID、位置、角度、活力、尺度和邻居压力。
若移动了落点，压力代表原有生长经历，不能当作移动后重新求得的邻域压力。
大区湿度在过渡带内平滑混合，带宽受区域尺度控制，边界偏移由种子噪声决定。
单株的宽展倍率、朝向与摆动相位由身份和独立种子流决定，变化天气不重抽。

根部直接采样 `heightAt(x,z)`，其邻点差分给出法线、坡度和局部凹凸，
边缘采用单侧坡度。凸脊、陡坡排水冲刷，凹地截留沉积，湿度与照度几何均值
除以一加邻居压力，再按冲刷、季相和活力调制生长量。返回的 `scale` 是
应用过生长后的最终倍率。区域湿度 `moisture`、雨强 `rain`、照度回调
`lightAt(x,z)` 值域均为 0–1。`season` 为年相位，0 盛夏、0.5 严冬，
绝对时间 `time` 按 `yearSeconds` 折算，单位秒，默认一年 240 秒。
直接跳时和按时刻重采样结果相同，季节跨年色泽与生长倍率连续。

验证检查固定根位、账目守恒、斜面接触、凹凸对照、遮光与竞争抑制、干湿季切换。
该模型输出局部侵蚀和沉积**倾向**，不改写高程，无泥沙守恒或跨时刻蓄水；
`spread`、`green`、`phase` 等参数需由生成件实际消费。数值为近似起始值。

## 15–19 动态依附与运动基础

这一节与 08 的多物种深化同在一个纯核文件
`adapters/threejs/detail/distribution-runtime.js`，复用已有
基础而不另起：风场采样复用 `systems/motion-system` 的共享
`windField`，帧序列指标复用其 `frameSequenceStats` 与
`flickerIndex`，镜头临界阻尼复用其 `springStep`，平滑阶跃
复用 `systems/environment-field` 的 `smoothstep`。五项都是
纯核，未实渲，PARTIAL。

15 动态依附是多级关节链 `simulateAttachmentChain`：锚点可
固定也可由 `anchorAt(t)` 逐时给出，每节声明质量、节长、
弹簧刚度和阻尼，弹簧力成对作用在父子两节上，子节的惯性
经弹簧反作用传回父节，不是父拖子的单向跟随。积分是固定步
半隐式，内部按最高固有频率自动分子步使步长乘固有频率不
超过 0.2，刚度再大也不会把能量积爆；外力走
`forceAt(位置, 时刻, 节序, 节参数)` 接口返回力向量，风场
用 `windForceAt` 把共享风场适配成这个接口，重力与浮力等
可用 17 的合力合成后传入。返回逐节位置速度、能量账（动能
加重力势加弹簧势的初值、最大值和终值）、最大拉伸和锚点
误差。验收是长步数（单测六千到一万二千步）能量最大值不
超过初值且有阻尼时终值更低、拉伸有界、锚点不脱离；风场
输入能把链端吹偏、无风时垂稳、锚点移动能拖动整链，证明
惯性传递成立。关闭柔性的刚性对照走 `flexible: false`，
距离约束按逆质量分配修正量迭代投影到每节定长，实测最大
拉伸在微米量级；这里同样有一个实测教训，只动子节的顺序
投影会在折叠位形下注入能量、总能量冲到初值两倍，逆质量
分配的投影不注入。

16 碰撞连续检测基础是扫掠球 `sweptSphereVsSphere`：解
运动球心轨迹到障碍球心距离等于两半径之和的二次方程，取
一帧内最早的命中时刻、接触点和法线；起点已穿透时立即
报告并给出推出方向。`resolveSweptMotion` 做穿透修正，
命中后停在接触点，剩余位移去掉法向分量沿切平面滑动，
恢复系数大于零时法向分量反弹，起点穿透的先沿法线推出
到表面。负对照是只查端点的离散检测
`discreteSphereCollision`：快速运动一帧穿过障碍时两端都
不重叠、离散检测漏检，扫掠检测命中，单测用解析值核对
命中时刻。边界是当前只支持球对球与多障碍取最早命中，
滑动是切平面近似，不做连续滑动的二次扫掠。

17 多物理场耦合接口是 `composeFields`，参数表
`FIELD_PARAMS` 驱动：重力、风耦合（与相对风速成正比的
线性耦合）、空气阻力（与速度平方成正比、方向与速度
相反）、浮力（排开流体质量乘重力、方向与重力反向，
无重力场时浮力为零）。返回分场力账目、合力和加速度，
`enabled` 逐场开关供单场关闭对照，关掉哪一场合力恰好
少那一场的力，单测逐场核对这个账目等式，并核对排开水
质量等于物质量时重力与浮力抵消、阻力随速度平方增长。

18 时间连续性审计是 `temporalContinuityAudit`，输入逐帧
等长亮度数组，查三件事：循环接缝（末帧到首帧的差相对
接缝前相邻帧差的比值，默认上限 2）、闪烁（逐帧均亮的
方差与高频分量，默认上限 0.05）、单帧跳变（最大相邻帧
差相对中位的比值，默认上限 3）。无缝正弦循环通过；
线性爬升后跳回起点的接缝比实测 23 被抓；逐帧交替亮度
的闪烁高频分量实测约 0.91 被抓。判据带是起始档，真实
素材引用前先按内容标定。

19 动态镜头是 `cameraFollowTrajectory` 加跳变审计
`cameraJumpAudit`：目标轨迹是带时刻、位置和注视点的
关键帧，分段线性插值，焦点转移就是注视点关键帧的切换；
镜头位置与注视点各走临界阻尼（阻尼比固定为 1）跟随，
阶跃目标单调逼近、无过冲，速度连续。跳变审计独立查
采样序列的单步位移和加速度上限，传送式跳变（单测把
一帧位置挪开 5 个单位）必须被抓。omega 越大跟随越紧，
具体取值按镜头语言标定，本纯核不给审美结论。

## 验证状态

已验证：纯核单测覆盖每项正常值、边界与负对照（关机制或坏输入必须
被抓），同种子深相等，解析值（薄膜光程、半影半径、体积步数）逐项
对数。08 多物种深化与 15–19 在
`tests/distribution-runtime.test.mjs` 中覆盖生境响应、五机制
同场与逐项关闭对照、排斥放不下抛错、依附链长步数能量有界与
刚性对照、扫掠命中解析时刻与离散漏检负对照、多场逐场关闭
账目等式、接缝与闪烁负对照、镜头无过冲与跳变被抓。未验证：
真 GPU 渲染、真实场景画面效果、独立评审、数值带跨题标定——
本文件所有数值带引用时按 tuned/estimated 读，不得当标定值，
08 多物种与 15–19 未实渲，PARTIAL 不摘。登记接线（SKILL.md /
routing / asset-index / evidence-ledger / test-coverage）由
协调者统一做，本文件不自行登记。
