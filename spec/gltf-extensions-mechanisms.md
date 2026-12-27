# glTF 非材质扩展与文件级特性（逐个拆解，引擎无关）

> 说人话：glTF 核心只管网格/材质/动画骨架，灯光、压缩、实例化这些
> 全靠扩展。扩展分三等：写进 `extensionsRequired` 的，不支持就必须
> 拒载（硬装只会出乱码）；只写进 `extensionsUsed` 的，不支持可以
> 降级加载，但必须说清丢了什么。本文件逐个讲清每个扩展解决什么、
> 参数怎么读、我们做到哪一档。材质类扩展不在此（见
> spec/material-extensions.md 与子任务 B 的 variants 等）。
> 证据：扩展状态 2026-12-26 查 KhronosGroup/glTF `extensions/README.md`
> 注册表（ratified 名单/multi-vendor/vendor/archived 分区）；公式为
> 公开规范原理，原创表述，未复制原文代码。纯核：
> adapters/threejs/detail/gltf-extensions.js（零依赖，档位登记
> EXTENSION_TIERS 与本表同源）；单测 tests/gltf-extensions.test.mjs。

## 0. 支持档位定义（先讲清，不许含糊）

| 档位 | 意思 |
|---|---|
| 真支持 | 纯核能算/能判，单测有量测与负对照 |
| 审计声明 | 能查声明结构对不对、数清个数，渲染/播放归宿主 |
| 降级 | 不支持也能载，画面/信息有损，必须声明丢了什么 |
| 拒载 | 无宿主解码器时 required 即拒，绝不硬解出乱码 |
| 登记不做 | 知道它是什么、归谁管，本包不实现，理由写明 |

## 1. 逐扩展表（分母 = 任务点名全集 + 注册表顺带发现）

| 扩展 | 状态 | 解决什么 | 关键参数/语义 | 我们档位 |
|---|---|---|---|---|
| KHR_lights_punctual | ratified | 核心 glTF 没灯，这个补 directional/point/spot 三种点状光 | 根 `extensions...lights[]` 定义、节点引用；directional intensity 单位 lux 无衰减；point/spot 单位 candela 按 1/d² 衰减；`range` 截断（见 §2）；spot `inner/outerConeAngle` 半角弧度、方向节点局部 -Z；节点 scale 不缩放 intensity/range | 真支持（审计+衰减/锥/单位换算量测） |
| KHR_draco_mesh_compression | ratified | 网格几何压缩，文件小很多 | primitive 扩展：`bufferView` 指向 Draco 码流、`attributes` 把语义名映射到码流内属性号；原 accessor 只剩类型/count 无 bufferView；通常 required | 拒载（无宿主 Draco WASM 解码器）；只审计声明 |
| EXT_meshopt_compression | ratified（EXT 前缀但已 ratify） | bufferView 级压缩，解码快、适合流式 | bufferView 扩展：`buffer/byteOffset/byteLength/byteStride/count/mode`(ATTRIBUTES/TRIANGLES/INDICES)/`filter`(NONE/OCTAHEDRAL/QUATERNION/EXPONENTIAL) | 拒载（需宿主 meshopt 解码器）；只审计声明 |
| KHR_meshopt_compression | release candidate（注册表/搜索证据，EXT 的 Khronos 后继） | 同上标准化 | 同 EXT 字段 + `COLOR` filter（byteStride 4/8）；与 EXT 同 bufferView/buffer 不可并用 | 拒载；审计含 COLOR 只许 KHR 的负对照 |
| KHR_texture_basisu | ratified | 纹理 GPU 压缩：KTX2 容器，ETC1S（小、质量让步）/UASTC（大、质量优先），运行时转码成目标 GPU 格式（BC/ASTC/ETC） | texture 扩展 `source` 指向 KTX2 image；通常 required（无 PNG/JPG fallback 时） | 拒载（需宿主 Basis 转码器）；只审计声明 |
| EXT_texture_webp | ratified（EXT） | 纹理用 WebP 代替 PNG/JPG，文件更小 | texture 扩展 `source` 指向 WebP image；有 core fallback 图时可只 used | 降级（宿主图片解码；无 fallback 且 required 时按准入规则拒） |
| MSFT_texture_dds | vendor（Microsoft，未 ratify） | 纹理用 DDS/BC 压缩，Windows 生态常见 | texture 扩展 `source` 指向 DDS image | 降级（如实标 vendor；非 Windows 宿主多半无解码，优先要 fallback） |
| KHR_mesh_quantization | ratified | 位置/法线等属性用整数存，省带宽省显存 | 放宽核心对属性 componentType 的限制（BYTE/SHORT 等）；normalized 整数解码到 [-1,1]/[0,1]（有符号负端钳 -1）；非 normalized 靠节点 scale/translation 还原；accessor min/max 仍是真值范围 | 真支持（反量化+误差界量测，§3） |
| EXT_mesh_gpu_instancing | ratified（EXT） | 一份网格画 N 份（树/草/螺丝），每份一个变换 | 节点扩展 `attributes`：TRANSLATION VEC3/ROTATION VEC4 四元数/SCALE VEC3 至少一个，各 accessor count 必须相等=实例数；自定义属性 `_` 前缀 | 审计声明（结构/count/类型查清；真画归宿主 InstancedMesh 类机制） |
| KHR_node_visibility | ratified | 节点显隐开关（配置切换/动画显隐） | 节点扩展 `visible` boolean 缺省 true；false 整棵子树不渲染（含挂的灯）；可被 animation_pointer 动画 | 真支持（审计+语义；应用到场景图归宿主一行赋值） |
| KHR_animation_pointer | ratified | 核心动画只能动节点 TRS/weights，这个能动画几乎任何属性（材质因子、灯强度、相机、可见性） | channel `target.path='pointer'`，扩展里 `pointer` 是 JSON Pointer：`/nodes/{i}/rotation`、`/materials/{i}/...`、`/extensions/KHR_lights_punctual/lights/{i}/intensity`；布尔类用 STEP 插值 | 审计声明（路径合法性/越界/转义查清；采样播放归宿主） |
| KHR_xmp_json_ld | ratified | 结构化元数据（作者/版权/描述，JSON-LD 包） | 根扩展 `packets[]`，各对象扩展引用 packet 索引；旧 KHR_xmp 已 archived 不用 | 审计声明（数包、查结构；不影响渲染，丢了只丢元数据） |
| EXT_lights_image_based | multi-vendor（未 ratify） | 把预过滤 IBL（辐照度+辐射度立方图）写进文件，环境光随资产走 | 根扩展 `lights[]`（含预过滤 mip 立方图引用与强度）；场景/节点引用 | 降级（无它用宿主环境光顶替，画面变但可载；预过滤生成不在本包） |
| KHR_gaussian_splatting | ratified（注册表现列 ratified；早先资料称 RC，以 2026-12-26 注册表为准） | 高斯泼溅进 glTF：每顶点一个高斯 | primitive mode=POINTS(0)，属性 POSITION/ROTATION/SCALE/OPACITY + 可选球谐系数；压缩变体（SPZ 类）另有扩展不在本表 | 审计声明（结构查清）；渲染核已有 detail/gaussian-splat，不重复造 |
| EXT_structural_metadata | 3D Tiles 系（不在 glTF 注册表 ratified/multi-vendor 名单；Cesium/OGC 3D Tiles 1.1 的 glTF 扩展） | 结构化属性表：每 feature 一行元数据（名称/编号等） | 根扩展 schema + propertyTables/propertyTextures/propertyAttributes | 登记不做（地理/瓦片场景才用；本包场景生成不用，遇到原样保留声明） |
| EXT_mesh_features | 3D Tiles 系（同上归属） | 给顶点/纹素打 feature ID，点选查属性 | primitive 扩展 `featureIds[]`（属性或纹理存 ID），配合 structural_metadata 查表 | 登记不做（同上） |
| KHR_materials_variants | ratified | 一模型多材质配色方案切换 | — | 登记不做（归子任务 B，本表只交叉引用防漏） |
| KHR_node_hoverability / KHR_node_selectability | ratified（注册表顺带发现） | 节点可悬停/可选中标记（XR 交互） | 节点扩展 boolean | 登记不做（交互宿主的事） |
| KHR_interactivity | ratified（注册表顺带发现） | 行为图/交互逻辑进文件 | 根扩展行为图 | 登记不做（超出场景生成范围） |
| EXT_lights_ies | multi-vendor（顺带发现） | IES 配光曲线灯（真实灯具光分布） | 灯扩展引用 IES profile | 登记不做（需要时先补审计再谈） |

## 2. 灯光公式（量测锚点，纯核同式）

- 点/聚光衰减：无 range 时 `1/d²`；有 range 时推荐窗口式
  `clamp(1-(d/range)^4,0,1)/d²`——近处几乎等于物理衰减，
  到 range 平滑归零不留硬边。d=0 发散，宿主须钳最小距离。
- 聚光锥：内锥内全亮、外锥外全暗，中间
  `t=clamp((cosθ-cosOuter)/(cosInner-cosOuter),0,1)` 后乘 `t²`。
  角度是半角、弧度；inner 缺省 0、outer 缺省 π/4。
- 单位别混：directional 的 intensity 是 lux（照度，已是"到地面
  的量"），point/spot 是 candela（光源强度，还要除 d²）。
  灯泡标的 lumens 换 candela：点光全向除 4π；聚光除锥立体角
  `2π(1-cosOuter)`。混单位是导入资产忽明忽暗的头号原因，
  曝光/EV 标定见 spec/color-and-light.md，不在此重复。

## 3. 量化误差界（量测锚点）

- normalized 无符号 8 位步长 1/255、最大舍入误差 1/510≈0.00196；
  16 位误差 1/131070≈7.6e-6。法线用 8 位 normalized 角度误差
  量级约 0.1°，一般够；位置量化误差 = 包围盒边长/(2^bits-1)/2，
  大场景 16 位也可能毫米级抖动，须按场景尺度算不许拍脑袋。

## 4. 文件级特性

| 特性 | 语义 | 我们做法 |
|---|---|---|
| GLB 容器 | 12B 头：magic `glTF`(0x46546C67)+version=2+总长（小端 u32）；后跟 chunk 链：每 chunk length+type+数据，4B 对齐；JSON chunk 必须第一、空格 0x20 填充；BIN chunk 至多一个、零填充；其余 chunk 类型可忽略但长度须跳得过 | 真支持：parseGLB 全审计（坏 magic 直接拒、length 不符/对齐/越界/JSON 非首块报错）+buildGLB 构造自测 |
| extensionsUsed vs Required | used=用到的全集；required=不支持就载不了的子集（压缩类、无 fallback 的纹理格式类典型）；required 必须 ⊆ used | 真支持：admitExtensions 给定支持集判 REJECT/LOAD-DEGRADED/LOAD |
| extras | 任何对象可带的自由字段，规范不解释 | 审计声明：原样保留不解释，丢 extras 算数据丢失要在报告里说 |
| asset | `version` 须 "2.0"；`generator`/`copyright` 可选字符串 | 审计声明（版本不对报错，generator/copyright 原样透传） |
| 外部资源 URI | buffer/image 的 `uri`：相对路径（相对 .gltf 位置、%XX 解码）、绝对 URL、data URI（`data:mime;base64,...` 内嵌）；GLB 的 BIN 对应无 uri 的 buffer | 审计声明：classifyUri 分类；真下载/解码归宿主，`..` 越出资产根由宿主策略拦 |
| bufferView.target | 34962=ARRAY_BUFFER（顶点属性）、34963=ELEMENT_ARRAY_BUFFER（索引）、可缺省（图片/动画等非 GPU 直传数据） | 审计声明：非法值报错；target 只是提示，写错不该拒载但要报 |

## 5. 失败长相（看到这些先查这里）

- 模型全黑/灯光爆亮：candela 与 lux 混用，或宿主又乘了一遍
  物理衰减（双衰减）；先核 auditLight 单位再查宿主。
- 网格成一团乱码：draco/meshopt 没解码就当普通 accessor 读——
  这正是 required 必须拒载的原因，不许降级硬载。
- 纹理全粉/全黑：basisu/webp/dds 无解码且无 fallback；
  准入阶段就该拒或声明降级，不等渲染时发现。
- 实例只画一个：instancing 属性 count 不一致或宿主没接
  InstancedMesh；先跑 auditInstancing 分清是哪边。
- 动画不动：animation_pointer 路径写错根段/索引越界被宿主
  静默忽略；validateAnimationPointer 先行拦截。

## 8. 路由行（登记待共享文件合并，本文件先自带）

| 题材/问题 | 主 spec | 纯核 | 单测 |
|---|---|---|---|
| glTF 导入准入/GLB 解析/灯光单位/量化/实例化/动画指针/压缩声明审计 | spec/gltf-extensions-mechanisms.md | adapters/threejs/detail/gltf-extensions.js | tests/gltf-extensions.test.mjs |
