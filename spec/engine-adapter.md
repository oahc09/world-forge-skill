# 引擎适配接口规格（引擎无关；MAGE 待资料填实）

> 状态：本地无 MAGE/mage-dev 资料（2026-12-17 已查），本文件不编造
> 任何 MAGE API。§1–§5 是引擎无关的适配接口——新引擎（包括 MAGE）
> 接入时按表逐项填「该引擎的等价原语」，填实前对应行状态记
> UNVERIFIED；MAGE 资料到位后在 §6 填实并跑 §5 验收，才可声称
> 「已适配 MAGE」。当前唯一参考实现 adapters/threejs/（THREE 注入式），
> 移植映射表见其 README，本文件是其上位的接口规格。

## 1. 资产类别 → 引擎能力映射表（接入时逐行填等价原语）

| 资产类别（包内来源） | 所需引擎原语 | 无此原语时的降级（只降采样不降真实性） |
|---|---|---|
| 几何生成 forms/*、DSL 基元（box/rod/ball/beam/arch/egg/ring） | 程序化网格构建（顶点/索引/法线/UV/顶点色写入）、合并静态几何 | 预烘焙网格资产替代；合并不可用则按材质分组提交并声明 draw 增量 |
| SDF 形体 forms/sdf-form（spec/geometry-theory.md） | CPU 网格化（marching 类）或 SDF raymarch 着色器（二选一声明） | 只用 CPU 网格化路线；raymarch 缺席不影响规格层 |
| 实例化散布（植被/草/建筑阵列，systems/vegetation-system、grass-system） | 实例化绘制 + per-instance 变换/颜色缓冲 | 静态合并 + 顶点色；实例数上限按 §4 校准后声明 |
| 材质 catalog/material-catalog.md 32 类 + materials/material-router | PBR 材质（基色/rough/metal/normal/AO 贴图槽）、程序化贴图生成或烘焙上传 | physical 扩展（transmission/sheen/clearcoat/ior/iridescence/anisotropy）无对应字段时忽略该列、靠基色+rough 近似并逐类声明（catalog 已注） |
| 程序化三图（height/tint 同源派生 baseColor/normal/roughness/AO，spec/render-systems.md） | CPU 像素缓冲生成纹理或 GPU 程序纹理；sRGB/linear 采样控制 | 离线烘焙为图片资产随场景交付，参数仍以 catalog 为准 |
| 光照/IBL（systems/lighting、filament-system、gi-system） | 方向光/点光、环境贴图（cubemap 预滤波或等价）、曝光/tonemap 输出变换 | 无 IBL 时用半球光+方向光近似并声明；输出变换所有权唯一（spec/color-management.md） |
| 阴影（systems/shadow-system、csm-system、contact-patch） | 阴影贴图（级联可选）、PCF/PCSS 类过滤、阴影相机覆盖控制 | 单级阴影图+接触影贴片；texel 尺寸按 §4 实测声明 |
| 透明介质（systems/transparent-system、spec/transparent-media.md） | 透射/折射 pass 或等价（transmission/thickness/ior）、透明排序控制 | 远景近似（旧 glass 预设档）；禁 opacity 冒充真透射，降级须声明 |
| 水体（systems/water-system、helpers/reflector） | 平面反射（反射渲染目标）或 SSR、法线滚动、泡沫 mask | 无反射目标时靠 env 反射+法线，倒影项记 UNVERIFIED |
| 粒子（systems/particle-system） | GPU 解析粒子（顶点着色器）或 CPU 粒子 + 软粒子深度采样 | CPU 粒子降数量；软粒子缺席声明硬边风险 |
| 后处理（systems/post-system、taa-system、gtao-system、ssr/ssgi） | 全屏 pass 链（bloom/DOF/SSAO/ACES/暗角）、深度纹理、时域累积（TAA） | 按 spec/particles-and-post.md 分档裁剪链序；移动端预算见 spec/mobile-tbdr.md |
| 天空（systems/skybox） | 背景 cubemap/equirect 或 BackSide 球/盒 | 极简渐变档（helpers/gradient-sky） |
| 相机/时钟（helpers/camera-table；SKILL §4 三时钟） | 相机光学参数（fov/近远面）、固定步模拟+渲染插值或 renderAt(t) 纯函数求值 | 静态任务声明无时钟；影片任务无纯函数求值时帧表驱动并声明确定性边界 |
| UI/交互（spec/ui-and-motion.md、camera-and-interaction.md） | 2D 叠加层或引擎 UI、指针拾取（语义 ID 映射） | UI 降为静态叠加并声明交互项 PARTIAL |

填表纪律：每行填「引擎原语名 + 版本/管线前提 + 实测证据指针」；
填不出的行保持 UNVERIFIED，不许用「应该支持」代替。规格层
（spec/）与目录层（catalog/）不因引擎缺原语而改写，降级只发生在
适配层且逐项声明。

## 2. 材质参数传递（catalog 32 类 → 引擎材质字段）

参数语义引擎无关（catalog/material-catalog.md 头注为准）：

| catalog 字段 | 语义 | 引擎侧落点（填实） |
|---|---|---|
| 基色 hex（sRGB） | albedo 基色；tint 为绝对色不乘 color | 引擎 albedo/baseColor，写入时做 sRGB→linear 一次，禁止双重编码（spec/first-draft-protocol.md declare 色空间判据） |
| rough / metal | GGX 粗糙度 / 金属度标量 | 同名 PBR 字段；与 roughnessMap 同现时按有效值（声明×图基底）验收 |
| env | IBL 强度倍率 | envMapIntensity 等价字段；无此字段时折算进环境光强度并声明 |
| normal | 法线强度 | normalScale 等价字段 |
| roughBase/Amp/Mode | 程序化粗糙场基底/振幅/模式（cavity-rough/cavity-smooth） | 烘焙进 roughnessMap 或着色器内复算，二选一声明 |
| physical 扩展 | transmission/thickness/ior/attenuation、sheen、clearcoat、iridescence、anisotropy、specularIntensity、side、translucency | 引擎物理材质同名字段；无字段逐项忽略+近似声明（见 §1 材质行） |
| tileMeters（material-router TILE_METERS，32 类全覆盖） | 一周期覆盖真实米数 | repeat = surfaceMeters / tileMeters 反推，禁止猜 repeat；UV 尺度约定（u/v 朝向）按 catalog 各类备注 |
| 匹配词 | 物品名→类别路由（长词优先，无命中不猜） | 路由逻辑是纯函数核（§3），引擎侧只消费类别结果 |

## 3. Three.js 参考实现：可直译纯函数核 vs 须重写

- **纯函数核（逐行可译，语言无关）**：adapters/threejs/detail/ 全部
  （噪声/密度/散布/标定公式、geometry/render/engine/pipeline kernels、
  candidate-screen、perf-budget 等）、materials 的路由匹配与参数表、
  forms/kit 的种子 RNG/放样数学、systems 内的标定公式与判据函数。
  直译后用 tests/ 同名单测的断言口径复验（断言值不变才算直译成功）。
- **须重写（只换 API，保留规格）**：一切直接触碰 THREE 对象的部分——
  几何构建与合并、InstancedMesh、MeshPhysicalMaterial 建材、纹理
  上传、CubeCamera/PMREM 环境捕获、阴影与后处理 pass 链、Reflector、
  粒子 Points 着色器、渲染循环与 stats 采集。重写件按 §1 表逐项
  对应引擎原语，参数与判据查 spec/catalog，不抄 Three.js 默认值。
- **工具层不变**：tools/ 七门只吃 PNG 与文档（Node 零依赖），新引擎
  只要能出诊断帧截图即可用 frame/pixel/density 门与 verify 通路
  （spec/verification-pipeline.md）；stats 须按其来源分级如实申报。

## 4. 性能预算校准清单（真机测什么/怎么测）

起始档（spec/first-draft-protocol.md §5，**tuned 未校准**，新引擎/
新设备上只是起点不是承诺）：mobile 三角 600k/draw 150/纹理 96MB；
desktop（默认）1.5M/300/256MB；hero（须声明）2.5M/500/512MB。

真机校准逐项测（测完把实测值与设备/分辨率/管线记入 declare，
替换起始档并标 measured）：
1. 帧时间分布（均值/p95/最差帧）与 CPU/GPU 分账——只报平均不算校准；
2. draw call 实数（逐 mesh 计数或引擎 stats，禁止系统性低估）与
   三角/实例实数，对照预算档比值；
3. 纹理显存与渲染目标显存（含阴影图、反射目标、后处理链中间缓冲）；
4. 阴影 texel 尺寸与覆盖范围、PCSS/过滤成本随半径的变化；
5. 后处理链逐 pass 成本（bloom/DOF/SSAO/TAA/SSR 各自开关对照）；
6. 透明/透射 pass 成本与 overdraw 热点（粒子、水面、玻璃同框时）；
7. 降级阶梯逐级实测收益：pixelRatio→阴影尺寸→远景细节→实例数→
   post→主体细节最后（顺序见 first-draft-protocol §5）；
8. 热/功耗稳态（移动/背屏形态）：持续运行帧时间漂移，未测记
   UNVERIFIED，不拿短测冒充稳态。
软件渲染（SwiftShader 等）出图时间不作帧时间证据；无真机时整节
记 UNVERIFIED，预算只作声明档使用。

## 5. 接入新引擎的验收步骤（顺序不可跳）

1. §1 映射表逐行填实或标 UNVERIFIED，§2 材质字段逐项落点；
2. 纯函数核直译 + tests/ 断言口径复验全过（数值不一致先查直译，
   不改断言迁就实现）；
3. 最小场景冒烟：灰模帧 + 一类 hero 材质 + 阴影 + 输出变换，
   截图过 tools/frame-gate.mjs 与 pixel-assert 负对照，亲眼看帧；
4. 32 类材质抽查（自然/建筑/有机各至少 2 类含 1 类 physical 扩展）
   与 Three.js 参考同机位对照，差异逐项归因（字段缺失/色彩链/近似）；
5. §4 校准清单在目标设备实测，预算档由 tuned 升 measured 或明说未测；
6. 一道 held-out 新题按 Standard 档（spec/routing.md 执行档位）
   全流程跑通，独立评审选优，结论与未验证清单入报告；
7. 适配件登记进 catalog/asset-index.md 对应行（新适配层目录与
   精确度标签），drift-check --strict PASS 后才算接入完成。

## 6. MAGE 填实区（待资料，当前全部 UNVERIFIED）

本地无 MAGE/mage-dev 资料，以下逐项待资料到位后填，填前不得
声称已适配：引擎定位与目标平台、渲染管线类型（前向/延迟/TBDR）、
材质系统字段表（对 §2 逐项）、实例化/合并 API、阴影与后处理
能力、粒子系统、程序化纹理路径、相机/时钟模型、UI/拾取、
性能计数器与真机校准设备。资料来源（文档名/版本/日期）与填实
证据（§5 验收记录）同表登记。
