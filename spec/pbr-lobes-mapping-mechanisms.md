# PBR 瓣全集与四格式映射（glTF ↔ Filament ↔ OpenPBR ↔ Three.js）

来源与口径：glTF 2.0 核心 metallic-roughness + KHR_materials 扩展
（clearcoat/sheen/anisotropy/iridescence/transmission/volume/ior/
specular/dispersion/emissive_strength 已 ratified；
diffuse_transmission/retroreflection 为 release candidate 未 ratified，
2026-12-26 web 核对 Khronos 扩展登记）、Filament Materials Guide
公开模型、OpenPBR Surface v1.1.2、Three.js MeshPhysicalMaterial
公开属性。只学原理原创实现，不复制任何一家源码。
分工不变：**瓣公式与能量账**归 `detail/filament-brdf`、
`detail/filament-openpbr`、`detail/openpbr` 三核（见
spec/material-extensions.md、spec/openpbr-mechanisms.md、
spec/filament-openpbr-mastery-mechanisms.md）；**本规格与
`detail/pbr-lobes-mapping` 只管映射**：同一瓣四家各叫什么、数值
怎么换、换过去丢什么（lossy 逐字段标 exact/approx/dropped），
外加贴图通道全表、颜色空间纪律、逐瓣开关能量签名。
说人话版：四家材质像四种方言说同一件事，多数词能直译，少数词
只有一家有（EON/F82/SSS/secondRoughness/coat 吸收变暗/体积散射/
bent normal），直译过去就是丢，丢了要明说不许装没丢。

## 0. 总账（先于一切单瓣）

- 一份入射光只有一个归宿：界面 Fresnel 先拿 specular 份额，
  剩下才进 diffuse/透射/SSS；上层瓣（coat/sheen/fuzz）先拿
  方向反照率 E 份额，base 双程衰减。叠加不扣账=掠射超能，
  扣两次=发灰。拼装分账纪律见 openpbr-mechanisms §7：
  一次求值只选一套分账。
- metallic 是二值语义（导体/电介质），半值只许掩码过渡像素；
  baseColor 双义：金属侧=f0 反射谱，电介质侧=albedo。
- α=roughness²（感知线性化），Filament roughness 下限 0.089。
- 参数层等价≠渲染等价：IBL split-sum、transmission 屏幕空间
  折射、多重散射回收方式是求值层差异，同参数跨引擎仍有差，
  粗糙端亮度差主要来自 multiscatter 近似不同。

## 1. 逐瓣表（18 瓣）

每瓣七件：物理一句话 / 公式骨架 / 参数甜区 / 能量账位置 /
失效长相 / 四格式表达 / 映射 lossy。纯核 `LOBES` 与本表同源，
单测钉死 18 个 id 不增不减。

| 瓣 | 原理+公式骨架 | 甜区 | 能量账 | 失效长相 |
|---|---|---|---|---|
| Lambert 漫反射 | 多次散射各向同性出射；f=albedo/π | albedo 线性 0.02–0.9 | diffuse 份额=(1−m)(1−E_spec)(1−t)(1−dt) | 粉体掠射不回升；阴影烘进 albedo 双重变暗 |
| EON 粗糙漫反射 | 粉体微面元互遮，正面暗掠射回升；f=ρ/π(A+B·s/t)+补偿，A=1/(1+(1/2−2/3π)σ) | σ 0.5–1（雪/沙/石膏） | 替换 Lambert 形状，分账不变，补偿保白炉=1 | σ>0 配光滑 specular 矛盾；与 (1−F) 叠开双扣 |
| GGX 镜面 | 微镜面集合；f=D_GGX(α)·V_Smith相关·F_Schlick，α=rough² | rough 0.089–1；金属 0.2–0.6 | 单次散射粗糙丢能 E(1,1)≈0.31，靠回收补 | rough<0.089 别名；env 无高光形状金属塑料 |
| 多重散射回收 | 微面元间多次反弹不该消失；Kulla-Conty f_ms=(1−E_o)(1−E_i)/(π(1−E_avg))·F_avg²E_avg/(1−F_avg(1−E_avg)) | rough>0.5 必开 | F=1 恒补满 1−E_o；电介质自动回收小 | 与 Turquin 缩放叠开双补；关掉粗金属剩三成 |
| 金属 F0+F82 | 导体 baseColor=f0 谱；82° 反射凹陷去饱和，F82=Schlick−μ(1−μ)⁶/(μ̄(1−μ̄)⁶)(Schlick(μ̄)−edge·Schlick(μ̄))，μ̄=1/7 | 铜/金近景，edge≤1 | 只改 F 形状，掠射→1 | edge 未标定编数；Schlick 给不出凹陷铜发假 |
| Clearcoat 双层 | 透明罩光盖基底；f=f_coat(GGX+Kelemen)+T²(1−E_coat)f_base，coat 下 base f0 重算 | coat rough 0–0.25，与 base 差≥3 倍 | 上层先拿 E_coat，base 双程衰减；OpenPBR 另吸收/变暗/粗糙化 | 两层粗糙相同=单层加亮；只叠不衰减超能 |
| Sheen Charlie | 纤维逆反射掠射最亮正入射零；f=D_Charlie(α=r²)·V_Neubelt·color | 底近黑+颜色放 sheen，r 0.3–0.8 | 方向反照率账衰减 base；r<0.089 本身超能须钳 | 亮底叠 sheen 洗白；窄 sheen 白炉 1.42 |
| Anisotropy 拉丝 | 粗糙度分方向高光成带；D_GGXAniso(αt,αb)，三家 α 参数化见 §2 | strength 0.5–0.95，声明 tangent | 只改形状不新增能量 | 切线场错全废；参数化直抄必错 |
| Iridescence 薄膜 | 百纳米膜光程差选波长；薄膜 F 替换 Schlick F，厚度 0 恒等回 f0 | 100–400nm，film ior 1.3 | F 替换不进加法账，相消暗带是真丢能方向 | 厚度图误标 sRGB 彩虹全错；金属谱色被抹灰 |
| Transmission 透射 | Snell 折射进介质，份额从 diffuse 拆；sinθt=sinθi/ior | t 0.9–1，ior 水1.33/玻璃1.5/钻2.42 | 反射+透射联合白炉才闭合 | opacity 冒充透射；屏幕空间折射漏边 |
| Volume 吸收散射 | Beer-Lambert 厚度染色；T=attenColor^(thickness/attenDistance)，μt=−lnT/λ | attenDistance 与模型尺度同量级并声明单位 | 吸收真丢能；散射进联合白炉 | 单位不声明深浅差百倍；λ=0 常数染色非物理 |
| Diffuse transmission | 薄片背光漫透射；出射=dt·color·max(0,−NoL)/π，正面 ×(1−dt) | dt 0.3–0.7（叶/纸） | 正/背联合账，拆份额不造能 | 只加背光不扣正面超能；与 wrap 双算 |
| SSS 次表面 | 出射点≠入射点横向扩散；wrap g=max(0,(NoL+w)/(1+w)²) 只是推终结线，真 BSSRDF 是扩散剖面 R(r) | wrap 0.3–0.6 近似；真 radius mm 级 | wrap 非真 BRDF，背面份额单独记账 | wrap 冒充真 SSS 无内发光；w>1 破归一 |
| Specular 强度/颜色 | 电介质 F0 由 IOR 定再缩放染色；f0=min(((ior−1)/(ior+1))²·specColor,1)·specFactor，f90=specFactor | factor 0–1，ior1.5→f0=0.04 | fresnel_mix 守恒：layer w·F，base 1−w·max(F) | specColor 当金属边缘色混账；只缩放 f0 不改 f90 掠射过亮 |
| Emissive | 源项不是 BRDF；Lo+=emissive·texture(sRGB)·strength | strength>1 靠 tone mapping 滚降 | 不进反射白炉；OpenPBR 在 coat 下单程吸收 | 假装高光；与曝光双算 |
| Occlusion/AO | 凹处天光进不来，只压间接光；间接 ×lerp(1,ao,strength) | strength 0.5–1 | 只扣间接份额，与 bent normal 不双扣 | 烘进 baseColor 再乘 aoMap 双暗；压直射发脏 |
| Normal+bent normal | 法线图改朝向不改几何 n=TBN(2t−1) +Y；bent 指向未遮挡天光锥 | normalScale 0.5–1.5，声明切线来源 | 只重分配方向；法线方差应转 roughness 抗走样 | 绿通道翻转；误标 sRGB 掰歪；远处闪烁 |
| Second roughness | 双粗糙度共存窄核+雾裙；f=(1−w2)GGX(α1)+w2·GGX(α2) 同 f0 | w2 0.2–0.5，α2≫α1 | 凸组合不新增；双瓣各自回收否则白炉 0.71 | 两瓣接近=单瓣；w2>0.5 主次颠倒 |

四格式表达与 lossy（逐瓣）：

| 瓣 | glTF | Filament | OpenPBR | Three.js | lossy 点 |
|---|---|---|---|---|---|
| Lambert | baseColorFactor/Texture(sRGB) | baseColor | base_color（σ=0） | color/map | exact；baseColor 双义注意 |
| EON | 无 | 无原生（统一核 diffuseRoughness） | base_diffuse_roughness | diffuseRoughness（新版） | glTF/Filament dropped |
| GGX | roughnessFactor+MR 图 G | perceptualRoughness（下限 0.089） | specular_roughness | roughness/roughnessMap(G) | rough<0.089 进 Filament 被钳 approx |
| 多重散射 | 不规定实现 | Turquin 缩放 | 要求实现应处理 | 内置近似无开关 | 求值层差 approx |
| 金属 F82 | baseColor（m=1）；无 F82 | baseColor+metallic；无 F82 | base_color；specular_color=边缘分数 | color+metalness=1；无 F82 | F82 三家 dropped |
| Clearcoat | KHR clearcoat+独立法线 | clearCoat/Roughness（F0 固定 0.04 无色） | coat_weight/color/ior1.6/darkening | clearcoat/Roughness/NormalMap | coat 吸收/变暗/ior≠1.5 三家 dropped |
| Sheen | KHR sheen（颜色 sRGB 图，rough 在 A） | sheenColor/Roughness | fuzz（LTC，模型不同） | sheen 强度×sheenColor/Roughness | sheen↔fuzz approx；Three 多强度因子 |
| Anisotropy | KHR anisotropy strength+rotation+RG/B 图 | anisotropy∈[−1,1] | specular_roughness_anisotropy∈[0,1] | anisotropy+Rotation+Map | 保比换算 approx；rotation 非 0/90° 进 Filament dropped |
| Iridescence | KHR iridescence nm | iridescence/thickness/ior | thin_film µm | iridescence/IOR/ThicknessRange nm | exact（nm↔µm） |
| Transmission | KHR transmission(R)+ior | transmission/ior | transmission_weight+specular_ior | transmission+ior+thickness | 参数 exact，折射实现 approx；ior>2.333 Three 钳 |
| Volume | KHR volume thickness(G)/atten | thickness/attenColor/Distance | transmission_color/depth/scatter | thickness/attenColor/Distance | 体积散射三家 dropped；dispersion 量纲另标定 |
| 漫透射 | KHR diffuse_transmission（RC） | diffuseTransmission/Color | thin_walled 薄壁分配 | 无一等公民 | Three dropped；OpenPBR approx |
| SSS | 无 | subsurfaceColor/wrap | subsurface weight/color/radius/scale/g | 无一等公民 | glTF/Three dropped；wrap↔radius 无标定 |
| Specular | KHR specular(A)+specularColor(sRGB)+ior | reflectance/specularColor 近似 | specular_weight（反解 IOR 改折射）/color | specularIntensity/Color+ior | OpenPBR 语义 approx；金属侧=color 是 F82 分流 |
| Emissive | emissiveFactor/Texture(sRGB)+strength 扩展 | emissive | emission_luminance cd/m²/color | emissive/Map/Intensity | 物理亮度 vs 无量纲 approx；coat 下染色多不做 |
| AO | occlusionTexture(R)+strength | aoMap（间接） | 无（归渲染器） | aoMap(R)+Intensity | OpenPBR dropped |
| Normal | normalTexture+scale；coat 独立 | normalMap+scale；bent 归 IBL | geometry normal/coat_normal/tangent | normalMap+scale；clearcoatNormalMap | bent normal 四家非材质参数 dropped |
| Second rough | 无 | secondRoughness/Weight | 无 | 无（clearcoat 近似形状不同） | 三家 dropped |

## 2. 四格式映射矩阵（参数级）

纯核 `mapGltfMaterial`（glTF→三家）与 `mapThreeToGltf`
（往返）实现下表，逐字段 lossy 数组随结果返回，未知字段
fail-closed 抛错不静默吞。

| 语义 | glTF | Filament | OpenPBR | Three | 换算/lossy |
|---|---|---|---|---|---|
| 基色 | baseColorFactor（线性） | baseColor | base_color | color | exact（贴图 sRGB 解码后） |
| 金属度 | metallicFactor | metallic | base_metalness | metalness | exact，二值语义 |
| 粗糙度 | roughnessFactor | perceptualRoughness=max(r,0.089) | specular_roughness | roughness | Filament 钳制 approx |
| 电介质 F0 | ior+specularFactor/Color | reflectance=√f0/0.4，specularColor=f0 | specular_ior/weight/color | ior+specularIntensity/Color | f0=min(((ior−1)/(ior+1))²·color,1)·factor exact；OpenPBR weight 改折射 approx |
| 清漆 | clearcoatFactor/Roughness | clearCoat/Roughness | coat_weight/roughness，钉 ior1.5/color白/darkening0 | clearcoat/Roughness | 保外观 approx |
| 绒光 | sheenColorFactor/Roughness | sheenColor/Roughness | fuzz_weight=max(color)，fuzz_color=color/weight | sheen=max(color)，sheenColor=color/强度 | 强度×颜色分解 exact（参数层）；fuzz 模型 approx |
| 拉丝 | strength+rotation | a_f=(r−1)/(r+1)，r=αt/αb | a_o=1−1/r | anisotropy+rotation | αt/αb：glTF αt=mix(α,1,s²),αb=α；OpenPBR αt=α√(2/(1+(1−a)²)),αb=(1−a)αt；Filament αt=α(1+a_f),αb=α(1−a_f)。保比 approx，rotation dropped（Filament） |
| 薄膜 | factor/ior/thickness nm | iridescence/thicknessNm/ior | thin_film weight/thickness µm/ior | iridescence/IOR/range nm | nm/1000=µm exact |
| 透射 | transmissionFactor+ior | transmission/ior | transmission_weight/specular_ior | transmission/ior | exact（实现 approx） |
| 体积 | thickness/attenColor/Distance | thickness/attenColor/Distance | transmission_color/depth | thickness/attenColor/Distance | 单位须声明；scatter dropped |
| 色散 | dispersion=20/Abbe | — | abbe=20/dispersion，scale 开关 | dispersion 0–1 | 量纲不同 approx 另标定 |
| 漫透射 | diffuseTransmissionFactor/Color（RC） | diffuseTransmission/Color | thin_walled approx | — | Three dropped |
| 自发光 | emissiveFactor×strength | emissive（已乘） | emission_color+luminance | emissive×emissiveIntensity | approx（物理单位） |
| 法线/AO | normalScale/occlusionStrength | normalScale/occlusionStrength | —/— | normalScale/aoMapIntensity | OpenPBR dropped |
| 无对应瓣 | — | secondRoughness/wrap | EON/F82/coat吸收变暗/scatter | diffuseRoughness/retroreflectivity | 从 glTF 出发全 dropped 给默认，明示 |

往返纪律：glTF→Three→glTF 在可表字段上恒等（单测锁）；
sheen 强度分解、iridescence 厚度区间、emissive 强度拆分
往返不丢；anisotropy rotation 进 Filament、diffuseTransmission
进 Three、EON/F82/SSS/secondRoughness 进 glTF 是已知丢失，
lossy 清单钉死在单测里，新增丢失必须先改清单再改代码。

## 3. 贴图通道全表（19 槽，glTF 口径）

纯核 `TEXTURE_CHANNELS`+`auditTextureChannels`+ORM 打包/解包。
铁律：**只有颜色贴图存 sRGB**（baseColor/emissive/sheenColor/
specularColor/diffuseTransmissionColor），其余全是线性数据；
factor 恒线性，与贴图采样值相乘。

| 槽 | 通道 | 色彩空间 | factor | 备注 |
|---|---|---|---|---|
| baseColorTexture | RGBA | sRGB（A 线性） | baseColorFactor | Three map |
| metallicRoughnessTexture | G=rough，B=metal | linear | roughness/metallicFactor | R 空闲，与 occlusion 同图=ORM |
| normalTexture | RGB=XYZ | linear | normalScale | 切线空间 +Y |
| occlusionTexture | R | linear | occlusionStrength | 白=无遮蔽；ORM 的 R |
| emissiveTexture | RGB | sRGB | emissiveFactor×strength | |
| clearcoatTexture | R | linear | clearcoatFactor | |
| clearcoatRoughnessTexture | G | linear | clearcoatRoughnessFactor | |
| clearcoatNormalTexture | RGB=XYZ | linear | clearcoatNormalScale | 独立 coat 法线 |
| sheenColorTexture | RGB | sRGB | sheenColorFactor | |
| sheenRoughnessTexture | A | linear | sheenRoughnessFactor | 注意 A |
| specularTexture | A | linear | specularFactor | 注意 A |
| specularColorTexture | RGB | sRGB | specularColorFactor | F0 颜色 |
| transmissionTexture | R | linear | transmissionFactor | |
| thicknessTexture | G | linear | thicknessFactor | |
| iridescenceTexture | R | linear | iridescenceFactor | |
| iridescenceThicknessTexture | G | linear | thicknessMin→Max lerp | nm |
| anisotropyTexture | RG=方向[−1,1]，B=强度 | linear | strength×B，rotation 叠加 | 默认 texel (1,0.5,1)=+X |
| diffuseTransmissionTexture | A | linear | diffuseTransmissionFactor | RC，Three 无槽 |
| diffuseTransmissionColorTexture | RGB | sRGB | diffuseTransmissionColorFactor | RC，Three 无槽 |

ORM 打包：同一张图 R=occlusion、G=roughness、B=metallic，
occlusionTexture 与 metallicRoughnessTexture 指向同图；
Three 侧 aoMap 读 R、roughnessMap 读 G、metalnessMap 读 B，
一张 ORM 三槽共用。通道写反（rough/metal 对调）是最高频
事故：金属变粗糙塑料、塑料变金属，审计函数查声明表，
实图内容靠目视/直方图另验。

## 4. 颜色空间纪律

- sRGB↔linear 用分段传递函数（0.04045/12.92 与
  ((c+0.055)/1.055)^2.4），不是 gamma 2.2 近似；纯核
  `srgbToLinear/linearToSrgb` 往返恒等单测锁。数据贴图误标
  sRGB 的代价可算：0.5 粗糙度解成 0.214，过亮湿塑料；
  法线 (0.5,0.5,1) 被掰歪出假斜面。
- 全部光照数学在线性空间；颜色贴图采样后解码**一次**，
  factor 本就是线性不解码，顶点色同理声明。
- tone mapping 位置：线性 HDR 累加（含 emissiveStrength>1、
  高光峰值）之后、输出 sRGB 编码之前，只做一次。材质参数
  不参与 tone mapping；曝光/tone mapping 改了不许回头改
  albedo 补偿（albedo>0.95 先查曝光）。
- 跨格式色域声明：glTF/Three/Filament 默认 sRGB 基色，
  OpenPBR 默认 ACEScg——数值直抄不转色域是系统性偏色，
  资产须随带色域+长度单位+specVersion（openpbr §0/§8）。

## 5. 能量守恒白炉判据

白炉=均匀白光入射，方向反照率（出射/入射）逐通道 ≤1+tol
不超能；白材质（albedo/f0=1）还须 ≥1−tol 不丢能。判据分层：

1. 反射侧：`whiteFurnaceAudit`（filament 核 MIS 积分）。
   注意单次散射核白粗糙金属只有 0.307——这不是判据错，
   是 multiscatter 没开的账面证据，统一核同场景≈1.000。
2. 联合侧：transmission/diffuseTransmission/SSS/wrap 必须
   正+背一起积分，只验反射侧不算过炉（透射份额拆走后
   反射侧必然 <1，单看会误判丢能）。
3. emissive 是源项不进白炉；AO 只扣间接项不进直射白炉；
   anisotropy/normal/secondRoughness/iridescence 是形状瓣，
   白炉总量≈不变，签名看分布不看总量（§6）。
4. 剂量钳制是白炉的前提：颜色逐通道 [0,1]、sheenRoughness
   ≥0.089、wrap ≤1、roughness ≥0.089，越界输入先钳后验，
   不许拿非法剂量判瓣公式超能（material-extensions §9）。

## 6. 逐瓣开关能量签名（量测）

纯核 `lobeEnergySignatures()` 确定性积分（Hammersley 余弦
采样 16384，统一核/ filament 核）或解析份额，同参同结果。
数值表与场景定义见 validation 报告
`research/astra-theory-kb/validation/pbr-gltf-20261226/lobes/report.md`
（对比图数据源）。读法：delta 大=这瓣管总量（lambert/
multiscatter/transmission），delta≈0 或为负小量=形状/凹陷瓣
（anisotropy/normal/secondRoughness/iridescence/F82/EON），
关瓣无签名变化先查接线没生效，不许靠调亮度冒充。

## 7. 验收与诚实边界

- 单测 `tests/pbr-lobes-mapping.test.mjs`：18 瓣/19 槽钉死、
  sRGB 往返、ORM 往返、通道审计负对照、glTF→Three→glTF
  往返恒等、lossy 清单钉死、anisotropy 三家 α 比换算、
  F0 公式锚点、能量签名方向与量级、白炉正/负对照。
- 未验：四家真实渲染器同参数实渲对照（参数等价≠渲染等价）、
  真 GPU、glTF RC 扩展字段定版、目录材质逐类跨格式标定。
  效果层 PARTIAL 不摘。
- 本文件与纯核/单测为并行子任务 E 新增，未登记共享索引
  （协调者汇总时登记），drift 孤儿预期见报告。

## 8. 路由行

| 触发词/场景 | 先读 | 纯核入口 |
|---|---|---|
| PBR 瓣/材质瓣全集/哪瓣管什么 | 本文件 §1 | `LOBES` |
| glTF 转 Filament/OpenPBR/Three/材质互转丢什么 | 本文件 §2 | `mapGltfMaterial`/`mapThreeToGltf`（lossy 数组） |
| 贴图通道/ORM 打包/roughness 在哪个通道 | 本文件 §3 | `TEXTURE_CHANNELS`/`packORM`/`auditTextureChannels` |
| sRGB 线性/颜色发灰/数据贴图误标 | 本文件 §4 | `srgbToLinear`/`linearToSrgb` |
| 白炉/能量守恒/超能丢能判据 | 本文件 §5 + material-extensions §9 | `whiteFurnaceAudit` |
| 关一瓣看签名/瓣没生效排查 | 本文件 §6 | `lobeEnergySignatures` |
| 瓣公式本身/分账拼装 | material-extensions / openpbr-mechanisms / filament-openpbr-mastery | filament-brdf / filament-openpbr / openpbr 三核 |
