# glTF 材质类 KHR 扩展机制（逐个拆解，引擎无关）

2026-12-26 并行子任务 B。状态口径：Khronos glTF 扩展注册表
（github KhronosGroup/glTF extensions/README，2026-12-26 核对）；
各扩展参数/通道/默认值按官方扩展规范核对，只学原理、原创实现，
不复制原文/代码。纯核 detail/gltf-material-extensions（审计/换算，
不做着色求值），单测 tests/gltf-material-extensions 18 项。
瓣本体能量账归 spec/material-extensions.md，Filament/OpenPBR
对应见其 §9 与 spec/openpbr-mechanisms.md，本文件只管 glTF
互操作层：参数怎么存、通道怎么打包、默认值是什么、组合怎么合法。

## 0. 一句话与分母

glTF 核心材质只有一套 metallic-roughness 账（baseColor/metallic/
roughness + 写死 ior 1.5 即 f0=0.04）。材质扩展是往这套账上
加瓣（clearcoat/sheen/透射）、改 F0（ior/specular）、加体积
（volume/dispersion）、改发光上限（emissive_strength）或换
组织方式（variants/texture_transform/unlit）。每个扩展的默认值
都等于「什么都不发生」，不认扩展的查看器用核心材质回退——
所以扩展一般只进 extensionsUsed、不进 extensionsRequired。

本轮范围 16 个，逐个状态（纯核 EXTENSION_REGISTRY 钉死）：

| 状态 | 个数 | 扩展 |
|---|---|---|
| ratified 已批准 | 13 | unlit、clearcoat、transmission、volume、ior、specular、sheen、emissive_strength、iridescence、anisotropy、dispersion、variants、texture_transform |
| release-candidate 候选版 | 1 | diffuse_transmission（规范已稳定，未正式批准） |
| initial-draft 初期草案 | 1 | subsurface（参数未定型，不许当已支持发货） |
| archived 已归档 | 1 | pbrSpecularGlossiness（只读旧文件，新文件不用） |

范围外发现：KHR_materials_retroreflection 已进注册表 ratified
名单（逆反射，如路牌/反光条），不在本轮派工名单，纯核登记为
known-out-of-scope，审计命中明报、不静默吞、也不冒充已支持。
协调者汇总时决定是否补一轮。

通用纪律（每扩展都适用）：

- factor × 贴图通道值 = 有效值（相乘不是替换）。factor 默认
  多为 0 或 1：默认 0 的瓣（clearcoat/transmission 等）只贴图
  不给 factor = 瓣不开；默认 1 的（specular）贴图直接生效。
- 数据图（粗糙/厚度/强度等）线性编码，颜色图 sRGB 编码，
  通道读错或编码读错，参数整体错位且不报错——通道表见 §6。
- 未知扩展/未知参数 fail-closed 明报（纯核 auditMaterialExtensions），
  不静默忽略：静默忽略的后果是换个查看器画面悄悄变样。

## 1. 改 F0 两件：ior 与 specular（先懂这对，其余都挂它）

### KHR_materials_ior（ratified）

- 参数：`ior` 默认 1.5，域 {0} ∪ [1,∞)。核心材质写死的 1.5
  被它放开：水 1.33、玻璃/塑料约 1.5、蓝宝石 1.76、钻石 2.42。
- 语义：同时决定电介质反射 f0=((ior−1)/(ior+1))² 与折射弯折
  方向。实测（纯核量测）：ior 1.0→f0 0、1.33→0.0201、
  1.5→0.0400、1.76→0.0758、2.42→0.1724。金属瓣不受影响
  （金属 f0=baseColor）。
- 坑一：ior=0 是特例不是物理值——表示无穷大 ior、Fresnel
  恒 1，是给旧 spec/gloss 材质迁移用的兼容模式。审计命中
  必须明报，不许当普通数值参与折射计算（除零）。
- 坑二：ior<1（除 0 外）非法。ior=1 时 f0=0 且不弯折，
  透射表面除粗糙模糊外等于消失。
- 对应：Filament ior/reflectance（f0=0.16·reflectance²，
  reflectance 0.5↔f0 0.04↔ior 1.5 三口径等价，纯核有桥函数）；
  OpenPBR specular_ior。本包目录 ior 字段同义直通。

### KHR_materials_specular（ratified）

- 参数：`specularFactor` 默认 1 域 [0,1]，贴图 specularTexture
  存 A 通道线性；`specularColorFactor` 默认 [1,1,1] 线性 RGB
  可超 1，贴图 specularColorTexture 存 RGB 且 sRGB 编码。
- 语义（完整口径，纯核 dielectricF0）：
  f0 = min(ior 推导 f0 × specularColor, 1) × specularFactor，
  f90（掠射反射率）= specularFactor。也就是说 factor 不只压
  正入射高光，连掠射的 1.0 也一起压；factor=0 = 纯漫反射、
  能量全还给 diffuse（分账：diffuse 份额乘 1−factor·Fmax）。
- 坑一：specularFactor 上限 1。本包目录 three 侧
  specularIntensity 可超 1（teeth 1.4），导出 glTF 时够不着，
  须改走 specularColorFactor>1 或抬 ior——纯核
  specularFactorForF0 反解超 1 即明示够不着。
- 坑二：specularColor 染的是电介质高光色（非物理但保账，
  对应 OpenPBR specular_color 电介质义）；金属高光色归
  baseColor，别两处都染。
- 对应：three specularIntensity/specularColor（量纲差见坑一）；
  Filament reflectance 近似（只缩放 f0、不压 f90，语义不同）。

## 2. 加瓣三件：clearcoat / sheen / iridescence / anisotropy

### KHR_materials_clearcoat（ratified）

- 参数：clearcoatFactor 默认 0、clearcoatRoughnessFactor 默认 0，
  均 [0,1]；贴图 clearcoatTexture 存 R、clearcoatRoughnessTexture
  存 G（线性），clearcoatNormalTexture 独立切线法线图（带 scale）。
  注意 factor 默认 0：只给贴图不开 factor，清漆不开。
- 能量：base 之上覆电介质薄层（f0≈0.04），base 乘双程衰减
  (1−w·E_cc(NoV))(1−w·E_cc(NoL))，账见 material-extensions §2。
  glTF 不存清漆 ior/颜色（固定无色层）；有色清漆（糖果漆）
  glTF 表达不了，对应 OpenPBR coat_color 是真缺口。
- 坑：clearcoatRoughnessFactor 与贴图相乘，贴图基底值就是
  有效粗糙的一部分；three 同乘口径，Unity smoothness 取反。
- 对应：Filament clearCoat/clearCoatRoughness（无独立法线）；
  OpenPBR coat（多 color/ior/darkening，转换 lossy）。

### KHR_materials_sheen（ratified）

- 参数：sheenColorFactor 默认 [0,0,0]（黑=关，强度入色），
  贴图 sheenColorTexture RGB sRGB；sheenRoughnessFactor 默认 0，
  贴图 sheenRoughnessTexture 存 A 通道线性。无单独强度 factor。
- 能量：Charlie 逆反射瓣，掠射亮；从漫反射份额分账
  (1−E_sheen(NoV))(1−E_sheen(NoL))，见 material-extensions §3。
  sheenColor 近白拉满 = 奶边雾边。
- 坑：sheenRoughness 贴图在 A 不在 RGB，sheenColor 在 RGB
  不在 A，两图常被打包进同一张图（RGB=色、A=粗糙）——
  这正是规范允许的打包方式，读图时别把 A 当不透明度。
- 对应：Filament sheenColor/sheenRoughness 同义；three
  sheen（量）×sheenColor 须先乘成有效色再对齐；
  OpenPBR fuzz 模型不同（LTC 微片），不冒充等价。

### KHR_materials_iridescence（ratified）

- 参数：iridescenceFactor 默认 0 [0,1]，贴图 R 通道；
  iridescenceIor 默认 1.3；iridescenceThicknessMinimum 默认
  100nm、Maximum 默认 400nm，贴图 iridescenceThicknessTexture
  存 G，膜厚 = lerp(min, max, G)，无贴图按 G=1 取 maximum。
- 能量：薄膜干涉改写 Fresnel 光谱，替换型不新增瓣，
  见 material-extensions §4。作用层是 base specular 的 F。
- 坑：膜厚单位 nm 且 min≤max，写反 lerp 倒置（审计明报）；
  本包目录 iridescenceThicknessRange 同义（oilFilm 100–800
  跨多级次是故意斑驳，普通镀膜别学）。
- 对应：three iridescence/iridescenceIOR/ThicknessRange 直通；
  Filament 无一等公民（glTF 路径/自定义）；OpenPBR thin_film
  （厚度 µm，换算 ×1000 别漏）。

### KHR_materials_anisotropy（ratified）

- 参数：anisotropyStrength 默认 0 [0,1]；anisotropyRotation
  默认 0 弧度；贴图 anisotropyTexture：RG 存切线空间方向
  （[0,1] 编码到 [−1,1] 向量），B 存强度，与 factor 相乘。
- 能量：替换型，椭圆 GGX 只改高光分布不改总量，
  见 material-extensions §1。glTF strength 是 [0,1] 单向，
  方向全靠贴图/旋转；Filament a∈[−1,1] 负值换轴，
  跨口径搬数值按 αt/αb 实际值对齐，不直抄 a。
- 坑：方向是切线空间量。UV 镜像、切线翻转处方向必须跟着
  翻，否则高光带在接缝折断；RG 读成法线图（当 RGB 用）
  是最常见误读。纯核 anisotropyDecode 做解码+旋转+退化
  （RG≈[0.5,0.5] 方向无定义）判定。
- 对应：three anisotropy/anisotropyRotation；OpenPBR
  specular_anisotropy 参数化不同（换算式见 openpbr §5）。

## 3. 透射体积四件：transmission / volume / dispersion / diffuse_transmission

### KHR_materials_transmission（ratified）

- 参数：transmissionFactor 默认 0 [0,1]，贴图 R 通道线性。
- 能量：把电介质的漫反射份额换成透射份额（镜面反射照旧
  走 Fresnel），不是 alpha 混合、不是 opacity。渲染上需要
  透明/折射 pass（先渲染不透明场景再采样折射），排序与
  成本都与普通透明不同；alphaMode 应保持 OPAQUE，
  与 BLEND 同开是双重透明、通常是 bug（纯核组合审计明报）。
- 坑：金属不透射——metallic>0 时透射只作用于电介质份额，
  全金属+transmission=1 不会变玻璃。粗糙度决定透射模糊，
  磨砂玻璃靠 roughness 不是靠降 transmission。
- 对应：three transmission 直通；Filament transmission
  （refractionType 薄壁/体积两档）；OpenPBR transmission_weight。

### KHR_materials_volume（ratified）

- 参数：thicknessFactor 默认 0 [0,∞) 网格坐标空间；
  thicknessTexture 存 G 通道，相乘；attenuationDistance
  默认 +∞（不吸收）域 (0,∞) 世界空间；
  attenuationColor 默认 [1,1,1]，是「白光走完
  attenuationDistance 后变成的颜色」。
- 能量：Beer-Lambert 吸收 σ=−ln(attenuationColor)/
  attenuationDistance，T(d)=exp(−σd)=attenuationColor^
  (d/attenuationDistance)。量测（纯核）：玻璃档
  color [0.81,0.91,0.94]/distance 2.5，厚度 0.4→透过
  0.967/0.985/0.990，2.5→0.81/0.91/0.94（定义点恒等），
  5→0.656/0.828/0.884；宝石档 distance 0.08，厚度翻倍
  透过率平方（0.62→0.384），小 distance 对厚度极敏感。
- 坑一：thickness 是网格空间、attenuationDistance 是世界
  空间。资产缩放后 thickness 须同步缩放，否则颜色深度
  全错——这是 volume 第一坑。
- 坑二：thickness=0 是薄壁（窗玻璃），>0 是体积边界且
  doubleSided 失效（背面即远边界）。thickness>0 但
  transmission=0 时吸收无物可吸：本包 skin/wax 的
  thickness/attenuation 正是这种休眠配置（靠 sheen/wrap
  读感），导出 glTF 前必须决定开不开 transmission，
  纯核组合审计明报不静默。
- 对应：three thickness/attenuationColor/attenuationDistance
  直通；OpenPBR transmission_depth/color（单位口径不同）。

### KHR_materials_dispersion（ratified，2024）

- 参数：dispersion 默认 0 [0,∞)，存的是 20/Abbe 数 Vd。
  0=关；真实材料多在 [0,1]：钻石/水 Vd≈55→0.36，
  冕牌玻璃 Vd≈59→0.33，金红石 Vd≈9.8→2.04（罕见高值），
  >1 多为艺术夸张。
- 能量：ior 随波长变（Cauchy 两项近似，基准 d 线
  587.56nm），红光弯折少、蓝光多，棱镜/刻面边缘出火彩。
  量测：钻石 ior 2.42/dispersion 0.36，486nm→2.4379、
  588nm→2.4200、656nm→2.4123，蓝红差 0.0256。
- 坑：本包目录 gem 的 three dispersion=5 是 three 量纲，
  与 glTF 0.36 差一个数量级，直抄导出火彩爆炸；
  转换须按材质 Abbe 数重标定。dispersion 需 transmission
  才有透射光线可分，thickness=0 薄壁时分离展不开（明报）。
- 对应：OpenPBR dispersion_scale/abbe_number（Vd 本体）；
  Filament dispersion 同 20/Vd 口径。

### KHR_materials_diffuse_transmission（release-candidate，未批准）

- 参数：diffuseTransmissionFactor 默认 0 [0,1]，贴图存
  A 通道线性；diffuseTransmissionColorFactor 默认 [1,1,1]，
  贴图 RGB sRGB。
- 能量：薄片漫透射——漫反射份额按 factor 拆到背面，
  正面乘 (1−factor) 扣账（纯核 diffuseTransmissionSplit
  守恒恒等）。无折射方向，与 specular transmission 是
  两回事：叶/纸/蜡的背光晕走这个，玻璃走 transmission。
  可与 volume 叠加（蜡：漫透射+体积吸收）。
- 坑：状态是候选版不是已批准，查看器支持参差；本包
  leaf/grass/fruitSkin 的 translucency 注入项是同题材
  不同机制（实渲近似），导出时映射到此扩展须声明近似。
- 对应：Filament diffuseTransmission（本包目录同名字段）；
  OpenPBR 薄壁 SSS 漫透射分配同账不同结构。

## 4. 组织与特殊三件：unlit / emissive_strength / variants / texture_transform

### KHR_materials_unlit（ratified）

- 参数：无。baseColor 直接出图，不吃光照（alpha/双面/
  顶点色照旧）。天空、UI、风格化平涂、发光牌面用它。
- 坑：与任何 PBR 瓣扩展同开都是死重（审计明报）；
  emissive 在 unlit 下无意义（baseColor 即最终色）。
  本包 sky 类即 unlit 语义（BackSide 球+tint）。

### KHR_materials_emissive_strength（ratified）

- 参数：emissiveStrength 默认 1 [0,∞)。最终发光 =
  emissiveFactor × emissiveTexture × emissiveStrength。
- 能量：核心 emissiveFactor 被钳 [0,1]，HDR 亮度（灯管、
  霓虹、曝光下仍亮）只能靠 strength 放大。坑：不认扩展
  的查看器丢掉这份亮度，发光件在旧查看器里变暗一截——
  重要发光件须在回退档也可读。对应 OpenPBR emission
  luminance（物理单位 cd/m²，glTF 是无单位倍率）。

### KHR_materials_variants（ratified）

- 宿主不在材质上：根 extensions 里 variants[{name}]，
  每个 primitive 的 extensions 里 mappings[{material,
  variants[索引]}]。同一 primitive 内每个 variant 索引
  至多出现一次；无映射或无激活 variant 时回退 primitive
  自身 material（纯核 variantsAudit/selectVariantMaterial）。
- 用途：产品配色/昼夜/完好破损，一套几何多套材质低延迟
  切换。坑：名字是查找键，重名查找歧义（规范允许、工具
  常改名），导出时保证唯一；默认 material 要选最该被
  不认扩展的查看器看到的那套。

### KHR_texture_transform（ratified）

- 宿主在每个 textureInfo 上：offset 默认 [0,0]、rotation
  默认 0 弧度、scale 默认 [1,1]、texCoord 可选覆盖
  textureInfo.texCoord。
- 求值：uv′ = T(offset)·R(rotation)·S(scale)·uv（先缩放
  再旋转再平移），旋转绕原点 (0,0) 不是中心；glTF UV
  原点左上、V 向下，正 rotation 是 UV 逆时针=图像顺时针
  （纯核 textureTransformMatrix，单测锁 90° 旋转方向）。
- 坑：不认扩展的查看器用原 texCoord+未变换 UV 回退，
  图集子区类用法回退即全错——这类应进 extensionsRequired
  或烘焙 UV；平铺细节类回退可读，只进 used。导出器最佳
  实践是双写 UV 集（变换前/后各一份）。

## 5. archived：pbrSpecularGlossiness（只读旧文件）

- 参数：diffuseFactor 默认 [1,1,1,1]、specularFactor 默认
  [1,1,1]（RGB 色）、glossinessFactor 默认 1；
  specularGlossinessTexture RGB=specular 色（sRGB）、
  A=glossiness（线性）。
- 状态：2021 年底归档，新文件不用；与 metal-rough 扩展族
  互斥（specular 规范明文禁止同开，审计明报）。
- 迁移：roughness=1−glossiness，specular 色由
  KHR_materials_specular 承接、ior=0 兼容模式让 Fresnel
  恒 1（纯核 specGlossToMetalRough，lossy 明示：metallic
  假定 0、diffuse 直当 baseColor，真金属件须逐 texel 转换）。

## 6. 通道打包总表（读错通道=参数错位，纯核 CHANNEL_PACKING）

| 贴图槽 | 通道 | 编码 | 乘谁 |
|---|---|---|---|
| clearcoatTexture | R | 线性 | clearcoatFactor |
| clearcoatRoughnessTexture | G | 线性 | clearcoatRoughnessFactor |
| clearcoatNormalTexture | RGB | 切线法线 | 自带 scale |
| transmissionTexture | R | 线性 | transmissionFactor |
| thicknessTexture | G | 线性 | thicknessFactor |
| specularTexture | A | 线性 | specularFactor |
| specularColorTexture | RGB | sRGB | specularColorFactor |
| sheenColorTexture | RGB | sRGB | sheenColorFactor |
| sheenRoughnessTexture | A | 线性 | sheenRoughnessFactor |
| iridescenceTexture | R | 线性 | iridescenceFactor |
| iridescenceThicknessTexture | G | 线性 | 膜厚 min–max lerp |
| anisotropyTexture | RG 方向 + B 强度 | 线性 | anisotropyStrength |
| diffuseTransmissionTexture | A | 线性 | diffuseTransmissionFactor |
| diffuseTransmissionColorTexture | RGB | sRGB | diffuseTransmissionColorFactor |

记忆法：R 多为「瓣强度」（clearcoat/transmission/iridescence），
G 多为「第二参数」（clearcoat 粗糙/thickness/膜厚），
A 多为「与颜色图同图打包的标量」（specular/sheen 粗糙/
漫透射强度）。核心 metallicRoughnessTexture 是 G=roughness、
B=metallic，occlusion 在 R——与扩展通道拼同一张图时先对表。

## 7. 与本包 44 类的映射（纯核 CATALOG_EXTENSION_MAP）

44 类中 34 类用到至少一个扩展、10 类纯核心材质
（sand/stone/wood/wall/brick/tile/concrete/asphalt/rust/rubber）。
用量前五：specular 17 类、clearcoat 16、ior 16、sheen 16、
volume 10。逐类映射在纯核常量里（单测锁分母 44 与扩展名
合法性），要点：

- glass/gem/ice/water/eye/teeth/nail/leaf 走
  transmission+volume+ior 组合，导出前过组合审计
  （metallic、alphaMode、休眠 volume 三查）。
- skin/wax 有 volume 参数但 transmission 默认 0，属休眠
  配置，导出 glTF 须显式决定（开透射或删 volume）。
- gem dispersion three 量纲 5 ≠ glTF 0.36；teeth
  specularIntensity 1.4 超 glTF specularFactor 上限 1，
  两处导出必须换算不许直抄。
- teeth/nail/fruitSkin 的 subsurfaceColor 对应 subsurface
  草案语义，草案未批准前导出只能丢弃并明示 lossy。
- sky=unlit 语义；其余类无 emissive/variants/
  texture_transform 字段（场景级组织，导出时按需加）。

## 8. 路由行（协调者登记用，本文件不改共享登记）

| 题材/问题 | 主 spec | 生成件 |
|---|---|---|
| glTF材质扩展/KHR_materials/通道打包/factor默认值/ior与specular换算/volume吸收/dispersion色散/variants/texture_transform/未知扩展fail-closed | spec/gltf-material-extensions-mechanisms.md | detail/gltf-material-extensions |

验收：tests/gltf-material-extensions 18 项（默认值钉死/取值域
负对照/通道表/ior-f0 往返/Beer 恒等/组合合法性/variants
回退/UV 矩阵方向/44 类分母）。未验：真实 glTF 文件往返
（导出→第三方查看器）、retroreflection、subsurface 草案
参数、真 GPU 透射 pass 成本，PARTIAL 不摘。
