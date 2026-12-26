# OpenPBR Surface 机制规格（与 Filament 基准对照，引擎无关）

来源：OpenPBR Surface specification v1.1.2（Academy Software Foundation，
https://academysoftwarefoundation.github.io/OpenPBR/ ，2026-12-22 只读
规范全文，未下载/运行其 MaterialX 参考实现）。Autodesk Standard Surface
与 Adobe Standard Material 的合成 über-shader，定位是资产互操作标准：
定义的是**目标外观**（物理层结构的光传输 ground truth），不是某个
实现；实现可按 LOD 取舍近似，但丢参数时须保留意图（如无 SSS 的
渲染器把 subsurface_color 当 diffuse albedo 用）。
本包口径：BRDF 基准仍是 Filament（material-extensions.md §9，用户定版
不变）；OpenPBR 是**互操作层 + 真缺口补瓣层**。公式为规范公开的模型
定义，纯核 detail/openpbr 原创实现，不复制其代码。效果层 PARTIAL：
纯核数值验证已过（tests/openpbr 22 项），实渲/独立评审未做。

## 0. 结构：slab / layer / mix 三件套

- slab = 均质介质块 + 顶界面 BSDF；不透明 slab 只需 BSDF，半透明
  slab 带体积介质 VDF（相位函数、吸收/散射系数、IOR/色散）。
- layer（竖直叠）：coat 盖 base。结合律成立。近似实现走
  albedo-scaling：f = f_coat + T²_coat·(1−E_coat(ωo))·f_sub，
  E 为方向反照率；保证各瓣能量守恒则总和守恒、白炉可过。
  代价：非互易（只扣出射侧）、忽略层间多次反弹与粗 coat 对
  base 瓣的粗糙化——后两项 OpenPBR 给了显式修正（§3 变暗/粗糙化）。
- mix（水平拼）：随机斑块统计混合，f = lerp(f0,f1,w)。覆盖权重
  （coat/fuzz 存在比例）= mix(裸, layer(裸,层), w)。
- 完整结构（非薄壁）：opacity mix( ambient, fuzz layer( coat layer(
  base )))，base = mix( dielectric, metal, base_metalness )，
  dielectric = mix( opaque, translucent, transmission_weight )，
  opaque = mix( glossy-diffuse, subsurface, subsurface_weight )，
  glossy-diffuse = layer( diffuse, gloss )。薄膜不单独成 slab，
  嵌进 metal/dielectric 的 Fresnel。发射在 coat 之下（被 coat/fuzz
  染色）。五叶权重（metal/translucent/subsurface/glossy-diffuse）
  和恒 1，纯核 openPBRLeafWeights。
- 元数据纪律（互操作真缺口，本包此前无）：颜色空间（默认 ACEScg）、
  长度单位（默认 cm，thin_film_thickness 恒 µm）、贴图-参数绑定、
  法线/切线约定。跨引擎交付材质时四项必须随资产声明，缺省即歧义。

## 1. 参数全表（41 项，2026-12-26 复核修正）与本包对应

| 组 | 参数 | 本包 Filament/目录对应 | 缺口判定 |
|---|---|---|---|
| base | base_weight/base_color/base_metalness | baseColor/metallic（metallic 工作流同义） | 已覆盖；注意 base_color 双义：金属=F0、电介质=观测反射色 |
| base | base_diffuse_roughness | 无（Lambert） | **真缺口→EON 已补**（§2） |
| specular | specular_roughness/anisotropy | perceptualRoughness/anisotropy | 已覆盖但 aniso 参数化不同（§5） |
| specular | specular_ior | ior/reflectance→f0 | 已覆盖 |
| specular | specular_weight | reflectance/specularIntensity 近似 | **语义不同→已补** IOR 调制反解（§5） |
| specular | specular_color | specularColor 染色 f0 | **语义不同**：OpenPBR 电介质=只染首次反射 Fresnel；金属=82° 边缘色（F82，§2） |
| subsurface | weight/color/radius/radius_scale/scatter_anisotropy | wrap+SSS_PRESETS 剖面半径 | **系数推导已补**（§4）；传输归宿主 |
| transmission | weight/color/depth | transmission/attenuationColor/Distance | 已覆盖（单位口径不同，§4） |
| transmission | scatter/scatter_anisotropy | 无 | **真缺口→系数已补**（§4） |
| transmission | dispersion_scale/abbe_number | dispersion（three 量纲）/Cauchy 核 | **Abbe 参数化已补**（§4） |
| thin_film | weight/thickness(µm)/ior | iridescence/ThicknessNm/Ior | 已覆盖（nm↔µm 换算在转换层） |
| coat | weight/roughness | clearCoat/clearCoatRoughness | 已覆盖 |
| coat | color（吸收 T²） | 无（clearcoat 无色） | **真缺口→已补**（§3） |
| coat | roughness_anisotropy | 无（aniso 只在 base） | 规格登记，纯核 D_GGXAnisotropic 可复用 |
| coat | ior（默认 1.6） | 固定 F0=0.04（ior 1.5） | **已补**比值/TIR 修正（§3） |
| coat | darkening | 无 | **真缺口→已补**（§3） |
| fuzz | weight/color/roughness | sheenColor/sheenRoughness | **模型不同**（§6），LTC 表未吸收 PARTIAL |
| emission | luminance(cd/m²)/color | emissive 阶梯（无物理单位） | 单位口径登记；coat 下单程吸收已补 |
| geometry | opacity/thin_walled | opacity/side 近似 | **薄壁已补**（§6） |
| geometry | normal/coat_normal/tangent/coat_tangent | normalMap/切线约定 | 独立 coat 法线/切线登记；Gram-Schmidt 已补 |

## 2. 真缺口瓣一：EON 粗糙漫反射与 F82 金属边缘

- EON（energy-preserving Oren-Nayar）：Fujii 形 f_ON=ρ/π(A+B·s/t)，
  A=1/(1+(1/2−2/3π)σ)，B=σA，σ=base_diffuse_roughness。
  σ=0 退化 Lambert；σ=1 正入射方向反照率 0.777（丢能）、掠射
  回升近 1——粗糙粉体（雪/沙/石膏/未上釉陶）掠射压平、正面变暗
  的来源，Lambert 给不出。补偿项 f_comp=K(1−Ê_i)(1−Ê_o) 使
  ρ=1 白炉恒 1 且保互易；K 由白炉恒等式自导
  K=ρ²⟨Ê⟩/(π(1−⟨Ê⟩)(1−ρ(1−⟨Ê⟩)))，方向/平均反照率数值积分
  （纯核 eonDirectionalAlbedo/eonAverageAlbedo，缓存）。
  注：规范转录的 ρ_ms 式与自导式差 π 因子，本核以积分实测锁定
  （σ=0.5/1 × μo=1/0.5/0.1 白炉积分=1.000，单测）。
  目录用法：sand/snow/wall/concrete/asphalt 等高 rough 电介质
  σ 起始带 0.5–1（tuned，未实渲标定，PARTIAL）；与 specular 瓣
  拼装时 diffuse 份额仍按 (1−E_spec) 分账，不与 Filament 核的
  (1−F(NoV)) 补偿叠加双扣（§7）。
- F82-tint：金属 Fresnel = specular_weight·[Schlick −
  μ(1−μ)⁶/(μ̄(1−μ̄)⁶)·(Schlick(μ̄)−specular_color·Schlick(μ̄))]，
  μ̄=1/7（82°）。真实金属掠射前有反射率凹陷且边缘去饱和，
  Schlick 单调升到 1 给不出；specular_color≤1 保证边缘不比
  Schlick 亮（防非物理亮边）。默认 (1,1) 退化 Schlick。
  目录 metal 八种 F0 只给了正入射色，边缘色未标定——补标定
  须实测/查表，不凭空编（登记缺口，纯核已备）。

## 3. 真缺口瓣二：coat 吸收、变暗、粗糙化、TIR

- coat_color = 正入射双程透射率 T²（coat 高光本身不染色）。
  斜入射因子 T^(1/μ^t_i+1/μ^t_o)，μ^t 为折射进 coat 的余弦：
  掠射路径变长→更暗更饱和（有色清漆/车漆罩光/湿面）。
  发射在 coat 下只穿单程：lerp(1,T_coat,C)。
- coat 变暗（darkening）：coat 内反射使光多次打 base 被吸收，
  Δ=(1−K)/(1−Eb·K)，K 在光滑基底 Ks=F(μo,ηc) 与粗糙基底
  Kr=1−(1−E_F(ηc))/ηc² 间按有效基底粗糙度插值；Eb=1 时 Δ=1。
  实测锚：Eb=0.5、ηc=1.6、粗糙基底 Δ≈0.52（强变暗饱和），
  光滑基底 Δ≈0.97。coat_darkening δ 调制：乘子 lerp(1,Δ,C·δ)，
  δ=0 增益抵消变暗使观测色对齐输入色。注意与 albedo-scaling
  的关系：Δ 是 (1−E_coat) 之外的额外因子（interfaced Lambertian
  精确式 E_c=F+(1−F)Eb·Δ），拼装时乘在 base 项上不算双扣；
  但本包 Filament 核 clearcoat LUT 双程衰减已含部分内反射回收
  效应，两核同开时变暗剂量须复测（§7，PARTIAL）。
  多孔基底的孔隙变暗（水入沙/木漆渗透改内界面 IOR）规范明说
  不建模，本包湿面三态仍走 water 规格，不混账。
- coat 粗糙化：r'_B=lerp(rB,(min(1,rB⁴+2rC⁴))^¼,C)，粗 coat
  双程卷积拉粗 base 高光。Filament 核 clearcoat 不改 base 粗糙，
  粗清漆下 base 高光偏锐是已知差。
- coat 下 IOR 比与伪 TIR：η_s=lerp(nb/na, nb/nc, C)；nc>nb 时
  粗糙界面直用 nb/nc 造掠射伪 TIR 亮环，规范建议反转 nc/nb
  消环（纯核 specularIorRatioUnderCoat 默认开，tirFix:false
  作负对照）。独立 coat 法线/切线（geometry_coat_*）允许
  coat 厚度感与 base 不同扰动，three 无一等公民，登记降级。

## 4. 体积系数推导（SSS / 透射 / 色散）

- SSS：subsurface_color 是观测反射色 C（E_multi=(1−E_spec)C，
  白 C 过白炉），不是单次散射反照率 α。van de Hulst 反演
  α=(1−s²)/(1−g·s²)，s=4.09712+4.20863C−√(9.59217+41.6808C
  +17.7126C²)（指数匹配边界近似，忽略电介质界面；C=0 残差
  ~6e-6 为常数截断）。半径 r=radius·radius_scale 逐通道
  （默认 scale (1,0.5,0.25) 近 Rayleigh λ⁻⁴），μ_t=1/r，
  r→0 正则化封顶趋 glossy-diffuse。g 为 HG 相位各向异性
  （纯核 henyeyGreenstein 球面归一）。本包 SSS_PRESETS 剖面
  半径（mm）与 OpenPBR radius（cm 默认）换算须声明单位；
  wrap 近似与真 BSSRDF 的 PARTIAL 判定不变。
- 透射体积：μ_t=−ln(T)/λ，μ_s=S/λ，μ_a=μ_t−μ_s，μ_a 负分量
  整体灰移归零（transmission_scatter 是蜂蜜/果汁/乳白玻璃的
  体积散射，three transmission 无此项）。λ=0 是非物理常数
  染色模式且散射被忽略，纯核明示 mode='tint' 不静默。
- 色散：Abbe 数 Vd=abbe_number/scale（scale=0 无色散，默认
  abbe 20 为高色散端；玻璃 20–91、水/钻石 ~55、金红石 9.87）。
  Cauchy A/B 由 n_d 与 Vd 反解（λ_F/C/d=486.1/656.3/587.6nm），
  纯核 cauchyFromAbbe/iorAtWavelength，nF−nC=(nd−1)/Vd 恒等
  单测锁。目录 gem 的 three dispersion=5 与 Abbe 量纲不同，
  转换须按材质重标定（钻石 Vd≈55），不直抄。

## 5. 参数语义差（直抄数值必错三处）

- anisotropy：OpenPBR a∈[0,1]，α_t=r²√(2/(1+(1−a)²))、
  α_b=(1−a)α_t，不变量 α_t²+α_b²=2α²；Filament a_f∈[−1,1]，
  at=α(1+a_f)、ab=α(1−a_f)。同 α_b/α_t 比换算
  a_o=2|a_f|/(1+|a_f|)（a_f=0.85→a_o≈0.919），负值=切线
  交换 90°。纯核双向换算+往返恒等单测。
- specular_weight：乘的是正入射反射率 Fs 后反解等效 IOR 比
  η'（ξ=0→η'=1 高光消失，ξ>1 增反射钳 ξ≤1/Fs），折射方向
  随之变；Filament reflectance/specularIntensity 只缩放 f0
  不改折射。纯核 specularWeightIorRatio。
- specular_color：电介质只染首次反射 Fresnel（透射/内反射
  不染，非物理但保传输账）；金属是 F82 边缘分数。本包
  specularColor 染色 f0 与两者都不同，转换层按金属度分流
  并在 lossy 清单明示。

## 6. fuzz 与薄壁（模型不同，不冒充等价）

- fuzz = Zeltner LTC 微片体积层：固定光学厚度、纯散射、
  透射灰（不染色 base）、fuzz_color 暗时可压暗、roughness
  控纤维化程度（低=绒毛高光，高=灰尘）。与 sheen Charlie 的
  区别：sheen 分账逐通道染色衰减且只能加亮。LTC 查表数据
  不在规范文本内，未吸收（PARTIAL）：纯核只给层系数
  f=F·f_fuzz+(1−F·E_fuzz_white)·f_base，瓣本体归宿主或
  sheen 近似，转换 lossy 明示。目录 fabric/velvet/fur 的
  sheen 标定不因此失效；灰尘膜/桃皮走 fuzz 语义更对。
- 薄壁（geometry_thin_walled）：整结构镜像成 2D 片。SSS 退化
  为漫反射/漫透射按 g 分配（总和=S 守恒，纸/叶背光）；
  透射退化为薄片内反射几何级数闭式（光滑 R=2F/(1+F)@T=1，
  窗玻璃免实体厚度）；opacity 在薄壁下才有物理意义。
  纯核 thinWallSubsurfaceSplit/thinSheetReflectanceTransmittance。
  本包 leaf/paper 的 translucency 注入与此同题材不同机制，
  薄壁是能量账正确的口径，注入项是实渲近似，两者不叠加。

## 7. 拼装分账纪律（防双扣）

- 一次求值只选一套分账：Filament 核（LUT 双程衰减+
  (1−F(NoV)) diffuse 补偿）或 OpenPBR albedo-scaling
  （(1−E(ωo)) 单侧）。混开 EON/coat 变暗时：EON 替换
  Lambert 项、Δ 乘 base 项、coat 吸收乘 base 项，三者都是
  base 项的乘子/替换，不与 (1−F(NoV)) 重复扣同一份 Fresnel
  份额的判定须逐组合白炉复测后才准进目录标定（未做，PARTIAL）。
- 精确 Fresnel（dielectricFresnelExact）与 Schlick 的差：
  eta=1.5 中角度 Schlick 偏低约 0.01 量级；ground truth 对照
  用精确式，实时档保留 Schlick，差值登记不强行统一。
- GGX 单次散射多重散射补偿：OpenPBR 要求实现应处理
  （Heitz/Kulla-Conty/Turquin），与本包既有 PARTIAL 同项，
  本轮未补，不因吸收 OpenPBR 而摘帽。
- 白炉配置清单（规范 §White furnace testing）：白金属、白
  diffuse/SSS/透射、任意 mix、加 coat/fuzz/薄膜、任意粗糙/
  aniso/体积 g/法线扰动/opacity 均应过炉。本包 furnaceIntegral
  只验反射侧目录参数，透射/薄壁/fuzz 联合白炉未验（PARTIAL）。

## 8. 转换层与验收

- detail/openpbr filamentToOpenPBR/openPBRToFilament：双向
  参数转换必带 lossy 清单逐项明示（sheen↔fuzz、EON↔Lambert、
  coat 吸收/变暗丢弃、F82 边缘丢弃、体积散射丢弃、Abbe↔
  three dispersion、薄壁丢弃、单位/色域声明），不静默。
  颜色须先转线性并声明色域（目录 sRGB 基色≠ACEScg）。
- 验收：tests/openpbr 22 项（恒等式/EON 白炉积分/F82 锚点/
  变暗锚点/往返转换/fail-closed）。未验：实渲对照（EON 粉体、
  coat 变暗、F82 金属边缘三场景）、目录 σ/coat_color/边缘色
  标定、联合白炉、真 GPU。效果层 PARTIAL 不摘。
- 决策记录：①基准不换（Filament 仍是 BRDF 基准，OpenPBR
  作互操作+补瓣，避免全包参数语义翻转）；②EON 补偿归一
  以积分实测为准不照抄转录式；③fuzz LTC 表不吸收（数据
  不在规范文本，编表=造假）；④目录标定本轮不改数值，
  新瓣先以纯核+规格落地，标定待实渲轮。
