# 材质扩展层规格（aniso / clearcoat / sheen / 虹彩 / SSS / 毛发，引擎无关）

> 定位：base PBR（GGX+Smith+Schlick+Lambert，见 spec/render-systems.md §2、
> spec/graphics-foundations.md §1）之外的**扩展瓣唯一事实源**。本文件只管
> 每瓣的能量账、参数语义、引擎映射、失败长相与白炉判据；具体物品的
> 参数数值不在此复制，仍归各配方文件（指针见 §7）。
> 数值分级：公式与引擎字段名 = 已确认（官方文档/论文机制）；
> 数值带 = tuned（起始预算，逐场景标定）或 estimated（量级估计，
> 未实测）；无 measured 数值，凡出现具体数字均按此读。

## 0. 总账原则（先于一切单瓣）

扩展瓣最常见的病不是公式错，是**与 base 双计能量**：base 一分不少，
扩展瓣再叠一份，掠射角全场洗白、高光双份、阴影侧不成立。每瓣接入
前必须先回答三问，写进材质规格：

1. **它替换谁**：替换 base 的哪一项（D、F、漫反射）还是新增一层？
   替换型（aniso、虹彩）不新增能量，只改分布/光谱；
   新增层型（clearcoat、sheen、SSS 透射、毛发次瓣）必须从 base 扣。
2. **扣多少**：给出衰减式（见各节），不许「强度 0.5 应该没事」。
   衰减必须是角度相关量（Fresnel/覆盖率/剖面积分），不是常数乘子
   糊弄——常数衰减在正入射多扣、掠射少扣，两个方向都错。
3. **白炉怎么验**：中灰炉（render-systems §2 口径，纯白炉全裁切
   不可测）内放该材质球/片，与炉壁亮度比（下称炉比）判据见各节。
   通用门：炉比 ∈ [0.95, 1.05]（tuned 容差，含多重散射补偿口径）；
   超 1.05 = 双计，先查分账再调参；低于 0.9 = 能量丢失
   （单次散射 GGX 高粗糙丢能未补偿，见 lighting-theory §1）。

分账总式（概念账本，实现可合并优化，账不可省）：

```
Lo = L_clearcoat
   + T_clearcoat · [ L_base_spec(aniso D/G, 虹彩 F)
                   + (1 − E_sheen) · L_base_diffuse→SSS
                   + L_sheen ]
   + L_hair（纤维材质整表替换 base，不与上式叠加）
```

其中 T_clearcoat = 1 − w_cc·F_cc（§2），E_sheen 为 sheen 半球
能量份额（§3）。虹彩只改 F 的光谱，不进加法账；aniso 只改 D/G
形状，不进加法账。**任何实现若写不出自己的账本对应式，按双计处理。**

通用纪律：

- 扩展参数归零触发 shader 重编译/变体切换是已知成本（见
  material-recipes 织物条）：动画/状态切换的材质留 ε=0.0001
  （tuned）保变体常驻，或预热变体，不许运行时首帧卡顿冒充加载。
- 每瓣有 bypass 对照：只关该瓣、其余参数不动的同机位帧；
  关瓣后 base 亮度应按衰减式**回升**（能量还给 base），
  若关瓣只是变暗不变分布，说明实现是纯叠加、账是假的。
- 贴图驱动的扩展参数（clearcoat 掩码、aniso 方向、sheen 色）
  与 base 贴图同 UV、同足迹纪律（graphics-foundations §2）；
  方向类贴图（aniso 方向、毛流）必须声明切线空间与旋转约定，
  镜像 UV 处方向翻转须显式处理，否则高光带在镜像接缝处折断。

## 1. 各向异性 GGX（拉丝金属、丝绸、唱片纹、发片）

### 机制与能量账

- **替换型**：用椭圆微面分布 D_aniso(α_t, α_b) 与对应 Smith G
  替换各向同性 D/G，F 与漫反射不动。α_t/α_b 为切线/副切线方向
  粗糙度（α=roughness² 口径，各引擎 perceptually 线性化细节不同，
  映射时以 α 为准换算）。
- 能量账：D 归一化不变（∫D·(n·h)dωh=1），只是把高光能量从
  圆斑摊成沿副切线拉长的带。**不新增瓣、不衰减 base**；
  若实现额外乘 aniso 强度增益，即双计。
- 规格参数化（二选一写明，不混用）：
  - 双 α 直给：α_t、α_b 各自 [0.001, 1]（estimated 下限，
    防 D 奇异），aniso 度 = 1 − min/max。
  - 单 aniso 量 a∈[0,1] + base α：本包约定（tuned）
    α_t = α·(1+a)、α_b = α·max(1−a, 0.05)，方向由切线场给。
    注意 Disney/Burley 原式用 aspect=√(1−0.9a) 等比缩放，
    Filament/three 的 a 语义与此不同——跨引擎搬数值必须按
    α_t/α_b 实际值对齐，不许直抄 a。

### 参数语义与引擎映射

| 语义 | Filament | Unity HDRP | Unreal | three.js |
|---|---|---|---|---|
| aniso 量 | `anisotropy` ∈[−1,1]（负=换轴） | Lit/StackLit Anisotropy ∈[−1,1] | 材质 Anisotropy 输入 ∈[0,1] | `anisotropy` ∈[0,1] |
| 方向 | `anisotropyDirection`（切线空间 vec3） | Anisotropy Map（方向编码）/切线 | Tangent 输入（默认 UV 切线） | `anisotropyRotation`（弧度）+ 切线 |
| 方向贴图 | 自定义 vec3 采样 | 有 | 自定义 | 无一等公民，旋转量贴图需改 shader |

- 方向场来源三档：UV 切线（拉丝沿 U 或 V，声明之）/ 几何切线
  （圆柱、唱片同心纹用径向场）/ 贴图方向场（发片毛流、织物经纬）。
  档位写进规格；UV 切线在极点/接缝必奇异，奇异处高光带 pinch
  是预期失败，靠方向场平滑或接缝藏匿，不靠加粗糙掩盖。
- aniso 与法线贴图叠加时：法线扰动先行、aniso 框架用扰动后
  切线重正交化；顺序反了高光带随法线图逐 texel 抖动成噪点。

### 失败长相

- 高光带方向与拉丝纹理垂直 → 切线/副切线约定反了（最常见，
  先查约定不查参数）。
- 带宽随视角乱跳、远处闪烁 → α_b 过小 + 无 specular AA
  （graphics-foundations §3），抬 α 下限或接足迹粗糙。
- 金属拉丝读作塑料丝 → 只有 aniso 高光、无 env 暗带对比
  （render-systems §3），或 F0 未用金属谱色。
- 丝绸只有一条硬带、无漫射底 → 缺 sheen 瓣（§3），
  aniso 不是织物的全部。

### 白炉判据

- 炉内 aniso 球（a 取规格最大值）炉比 ∈[0.95,1.05]；
  与同 α 各向同性球同炉对照：均值亮度差 ≤3%（tuned），
  只许分布不同、不许总量不同。
- 旋转方向场 90° 对照帧：高光带随之旋转、总量不变；
  带不转 = 方向没接上（在吃默认切线）。

## 2. Clearcoat 双层（车漆、漆面、清漆木、湿面）

### 机制与能量账

- **新增层型**：base 之上覆一层电介质薄层（IOR≈1.5，
  F0≈0.04，estimated 典型值），自有粗糙度 α_cc 与法线
  （可与 base 法线不同：橘皮纹只进 cc 层）。
- 能量账（双程衰减，不可省）：

```
F_cc = Schlick(F0_cc, NoV)          // cc 层反射份额
Lo   = w_cc · L_cc(α_cc, F_cc)
     + (1 − w_cc · F_cc) · L_base   // 入射+出射双程的近似合并
```

  w_cc∈[0,1] 为覆盖权重（掩码）。严格双程是 (1−F_in)(1−F_out)，
  实时近似合并为上式可接受，但**完全不衰减 base 是双计**：
  掠射 F_cc→1 时 base 必须趋零，否则漆面掠射双高光+底色不暗，
  读作塑料膜贴纸。cc 层自身不吸收（无色）；有色清漆（糖果漆）
  吸收进 T 项逐通道：T=(1−w·F)·exp(−σ_cc·d)，σ_cc 声明之。
- cc 层多重散射：α_cc 大时单次散射丢能同 base，
  补偿口径与 base 一致（DFG y 通道类），不许只补 base 不补 cc。
- IBL 分账：cc 与 base 各采一份预过滤 env（不同粗糙度 mip），
  base 的 env 份额同样乘 T；只衰减直接光不衰减 IBL 是常见半账，
  失败长相为阴影侧漆面仍双亮。

### 参数语义与引擎映射

| 语义 | Filament | Unity HDRP | Unreal | three.js |
|---|---|---|---|---|
| 覆盖 w | `clearCoat` ∈[0,1] | Coat Mask（Lit） | Clear Coat 输入（ClearCoat 着色模型） | `clearcoat` ∈[0,1] |
| cc 粗糙 | `clearCoatRoughness` | Coat Smoothness（取反） | Clear Coat Roughness | `clearcoatRoughness` |
| cc 法线 | 无独立（共用 base 法线） | Coat Normal（StackLit） | Clear Coat Normal | `clearcoatNormalMap` |
| 掩码贴图 | 自定义采样入 clearCoat | Coat Mask Map | 自定义 | 无一等公民（乘子贴图需改 shader） |

- 粗糙度乘子陷阱：three.js 中 clearcoatRoughness 与
  clearcoatRoughnessMap **相乘**（render-systems §8 v31 实证），
  贴图基底值即有效粗糙的一部分；跨引擎搬漆面参数先算有效 α_cc
  再对齐，不直抄标量。Unity smoothness 与 roughness 互为 1−x，
  搬运时显式取反并注明。
- α_cc 起始带（tuned）：车漆 0.03–0.10、家具漆 0.10–0.25、
  湿面 0.05–0.15 且随湿度掩码降；α_cc ≥ base α 时双层读感消失，
  等于白付一层成本，规格须声明两层粗糙差的意图。

### 失败长相

- 掠射底色不暗、高光双份 → 未衰减 base（账缺失）。
- 高光窄硬成针点 → 有效 α_cc 被贴图乘子压穿（见上陷阱）。
- 漆面读作塑料 → env 过强 + cc 过满 + sheen 误加在漆面
  （render-systems §8 v34/v43 实证链，数值归该节不复制）；
  修法是回收 env/cc/specular 三项而非加纹理。
- 剥落/磨损处仍有 cc 高光 → w_cc 掩码未与磨损图同位
  （三图分离纪律见 §7 指针）。

### 白炉判据

- 炉内 cc 球（w=1、α_cc 取规格值、base 中灰）炉比 ∈[0.95,1.05]；
  w 从 0→1 扫参，均值亮度变化 ≤3%（tuned），只许高光分布变。
- 掠射剖面检查：NoV→0 时 base 底色趋暗、cc 高光占满；
  底色不暗即衰减式缺失，判 FAIL 不调参。

## 3. Sheen / Charlie（织物、绒面、桃皮、灰尘膜）

### 机制与能量账

- **新增瓣型**：Charlie 分布（Estevez & Kulla 2017）描述纤维
  端部逆反射——掠射角亮、半角附近峰，与 GGX 前向高光性格相反。
  D_Charlie(α_s, NoH) + Charlie 可见性项 V；α_s=sheenRoughness²。
- 能量账：sheen 从漫反射份额里分。规格约定（tuned，与
  glTF KHR_materials_sheen 的能量口径对齐方向）：

```
E_sheen ≈ max 通道 sheenColor · f(α_s)   // 半球积分份额，f 由 LUT/解析近似给
Lo = L_sheen + (1 − E_sheen) · L_diffuse + L_base_spec
```

  只叠 sheen 不扣漫反射的实现（部分引擎默认）在掠射必超能：
  炉比 >1.05 时先查此账。sheenColor 近白 + 强度拉满是
  「奶边/雾边」失败的数值根源（配方层数值见 §7 指针）。
- sheen 不替代 aniso：丝绸 = aniso 带（经纬方向）+ sheen
  掠射晕，两瓣分工；只有 sheen 的丝绸读作棉绒，
  只有 aniso 的棉绒读作拉丝塑料。

### 参数语义与引擎映射

| 语义 | Filament | Unity HDRP | Unreal | three.js |
|---|---|---|---|---|
| sheen 色/强 | `sheenColor`（rgb，强度入色） | StackLit Sheen（色+量） | Sheen 着色模型 / Sheen Color+Amount | `sheen`（量）+ `sheenColor` |
| sheen 粗糙 | `sheenRoughness` | Sheen Smoothness（取反） | Sheen Roughness | `sheenRoughness` |
| 漫反射衰减 | 实现内含（以炉测为准） | 实现内含 | 实现内含 | 叠加为主，须炉测验账 |

- 强度入色（Filament）与量×色分离（three/Unreal）搬运时
  先乘成有效 sheenColor 再对齐；sheenColor 是线性值，
  贴图须声明 sRGB 解码与否。
- α_s 起始带（tuned）：丝 0.1–0.3、棉麻 0.4–0.7、毛呢 0.7–1.0；
  与织物配方数值冲突时以 material-recipes 为准（§7）。

### 失败长相

- 轮廓一圈奶白雾边、形体被吃 → sheen 过强/近白未扣漫反射。
- 正面也亮、织物发灰 → α_s 过大把逆反射摊成漫反射，
  或 sheen 误用 GGX 瓣冒充（性格反了）。
- 绒面无方向性、像喷砂 → 缺纤维方向（aniso/法线方向场），
  sheen 本身无方向。
- 暗场织物自发光感 → sheen 未乘光色/未随曝光标定，
  同 SSS 纪律（biological-assets §13.1）。

### 白炉判据

- 炉内 sheen 球（规格最大值）炉比 ∈[0.95,1.05]；
  掠射环带亮度高于球心是 Charlie 性格的正签名，
  但全半球积分不许超炉。
- bypass 关 sheen：漫反射按 (1−E_sheen) 回升，
  球心亮度升、轮廓晕消失；球心不升 = 叠加实现，账假。

## 4. 虹彩薄膜（油膜、肥皂泡、珍珠母、虫翅、镀膜）

### 机制与能量账

- **替换型**：薄膜干涉改写 Fresnel 的光谱——F(λ, θ, d) 由
  膜厚 d（nm 量级）、膜 IOR、基底 IOR 经 Airy 公式
  （多次反射求和，Belcour & Barla 2017 实时近似）算出，
  替换 base specular（及/或 cc 层）的 Schlick F。
  **不新增瓣、不加色**：颜色来自 F 的波长选择性，
  实现成「Fresnel 乘彩虹色」是风格化冒充，须声明降级
  （light-and-material R9 的 hue 旋转属此档，数值归该文件）。
- 能量账：逐波长 F(λ)≤1，RGB 三通道近似积分后总反射
  ≤ 无膜 F 的量级；膜只重分配光谱不增能量。虹彩强度 w_ir
  在 F_ir 与 F_base 间插值：F = mix(F_base, F_ir, w_ir)，
  w_ir 掩码控制覆盖（如油膜只在水面局部）。
- 膜厚语义：d 决定干涉级次，100–1000 nm 为可见彩带区
  （estimated 量级带）；d 均匀 = 色带随视角整片推移（镀膜），
  d 空间变化（噪声/流场）= 油膜斑驳。d 贴图单位必须是 nm
  或声明归一化映射范围，不许无单位灰度冒充。

### 参数语义与引擎映射

| 语义 | Filament | Unity HDRP | Unreal | three.js |
|---|---|---|---|---|
| 虹彩量 | 版本相关（glTF 扩展路径/自定义） | StackLit Iridescence | 版本相关/自定义材质函数 | `iridescence` ∈[0,1] |
| 膜 IOR | 同上 | Iridescence IOR | 同上 | `iridescenceIOR` |
| 膜厚 | 同上 | Thickness Map + 范围 | 同上 | `iridescenceThicknessRange`（nm）+ 贴图 |

- 引擎支持度差异大且随版本变：落地前查目标版本字段存在性，
  缺失时降级路径二选一写明——自定义 F 替换（真干涉近似）或
  hue 旋转风格化（声明丢物理、保色带位置）；不许静默丢弃虹彩。
- 虹彩作用层声明：作用于 base F 还是 cc F（珍珠母/虫翅在
  表层 ≈ cc 层，油膜在水面 ≈ base 层）；两层都作用 = 干涉
  双计，色带饱和过头读作镭射贴纸。

### 失败长相

- 全色环彩虹、俗绿出现 → hue 旋转未限色相区间或 d 范围过宽
  跨多级次；真干涉色带天然限幅，出现纯绿大面积即冒充实现。
- 色带不随视角动 → 膜厚/角度未入 F，只是彩色贴图。
- 掠射过曝发白 → F_ir 未归一、与 base F 相加而非替换。
- 远处色带闪烁成噪点 → d 贴图高频 + 无足迹过滤，
  d 须随 mip 向均值收敛（色带远处退化为平均色是正确行为）。

### 白炉判据

- 炉内虹彩球炉比 ∈[0.95,1.05]（逐通道各自验，
  单通道超 1.1 即光谱能量造假）；w_ir 0→1 扫参均值变化 ≤3%。
- 视角扫参对照：色带位置随 NoV 单调推移；
  静止色带判贴图冒充，FAIL。

## 5. SSS 剖面与 wrap（皮肤、蜡、玉、叶、食物）

### 机制与能量账

- **替换型（漫反射）+ 新增透射项**：BSSRDF 剖面 R(r) 替换
  Lambert 漫反射的空间分布——入射光在表面下扩散半径 d
  （逐通道，R>G>B）后出射。剖面积分归一：
  ∫R(r)·2πr dr = albedo（逐通道），扩散只摊开不增能。
- wrap 近似账（实时标准档）：

```
diffuse_wrap = clamp((NoL + w) / (1 + w), 0, 1)^p / norm
```

  分母归一（norm 随 w、p 的半球积分，解析或 LUT 给）不可省：
  只加 w 不归一 = 全场漫反射增能、明暗界线推过头脸发平。
  w 起始带 0.2–0.6（tuned，随 d 与特征尺度绑定标定，
  纪律见 biological-assets §13.1，不在此复制组织数值）。
- 背光透射是**独立新增项**，从入射光分账：
  L_trans ∝ pow(dot(V,−L),p)·exp(−σ·thickness)·光色·剖面色，
  thickness 为厚度场（米制），无厚度场不许开透射
  （全身同透 = 发光塑料，§13.0 推论 3）。
  透射与 wrap 双开时界线带能量双计风险最高：
  wrap 管界线软化、透射管背光薄处，两者作用域（NoL 符号/
  dot(V,−L)）须在规格里划界。
- 镜面瓣不参与 SSS 账：油脂高光仍是表面 BRDF，
  位置锐利随视角走；把高光也模糊进剖面 = 蜡像。

### 参数语义与引擎映射

| 语义 | Filament | Unity HDRP | Unreal | three.js |
|---|---|---|---|---|
| 剖面 | 无一等公民（自定义/透射近似） | Diffusion Profile（剖面资产，逐通道半径） | Subsurface Profile（半径/色） | 无 SSS（`thickness`+`attenuationColor` 属透射，非剖面） |
| wrap | 自定义 | SSS 材质档内含 | Subsurface 着色模型 wrap 量 | 自定义 shader |
| 厚度 | `thickness`（透射用） | Thickness Map | Opacity 通道复用为厚度（旧口径，注意） | `thickness` |
| 透射 | `transmission` | Transmission（Lit/StackLit） | Thin Translucent / SSS 透射 | `transmission`（折射透射，非散射） |

- **three.js 的 transmission 不是 SSS**：它是折射透射（玻璃档），
  拿它做皮肤得到果冻；皮肤在 three 档走 wrap+界线带+透射项
  自定义（tissue 档，指针 §7），规格须声明丢了光斑扩散。
- 剖面半径单位声明：mm 米制（组织）或世界单位（风格化），
  与资产尺度绑定关系写明；d 随资产等比缩放是蜡像根源
  （§13.0 推论 1），缩放资产时 d 保持米制不变。

### 失败长相

- 明暗界线硬黑白、耳不透光 → SSS 缺失（提高 roughness 救不了）。
- 界线带发脏发灰 → 单通道灰度扩散冒充逐通道剖面。
- 全身透红/暗场自发光 → 厚度场缺失或 SSS 未随曝光标定。
- 点光斑不晕开但界线软 → wrap 档的已知丢失，声明即可，
  不许宣称真 BSSRDF。
- 阴影在皮肤上与石面同锐 → SSS 未接入阴影路径，声明之。

### 白炉判据

- 炉内 SSS 球炉比 ∈[0.95,1.05] 逐通道验（红通道最易超，
  剖面长尾归一漏了尾巴积分即超）。
- 三签名验收（界线暖色带/背光透红薄厚对照/阴影边缘软化）
  与分级保序见 biological-assets §13.1/§13.6，本文件不复制；
  白炉只管能量账，三签名管读感，两者都过才算接入。

## 6. 毛发双瓣（纤维 R / TRT，卡片与壳层等价物）

### 机制与能量账

- **整表替换型**：纤维材质不用 base GGX+Lambert，
  用 Marschner 族双瓣（实时档 Kajiya–Kay 衍生双带）：
  - **R 瓣（主带）**：纤维表面反射，近白色、窄、沿发丝方向
    拉长，带心向发根偏移（鳞片倾角）；
  - **TRT 瓣（次带）**：穿入—内反射—穿出，带发色、宽、
    向发梢偏移，逆光时最强。
  TT（直透）实时档通常并入 TRT/透射近似，声明之。
- 能量账：两瓣 + 吸收 = 入射。发色越深 TRT 越弱
  （内光程吸收 exp(−σ_hair·路程)），R 瓣近无色不受发色影响——
  黑发仍有白色主带是物理签名，把主带染成发色是塑料丝。
  双瓣权重和 ≤1（tuned 起始：R 0.3–0.5 / TRT 0.5–0.7 份额，
  随发色深浅 TRT 份额下调）；卡片毛发用 aniso GGX（§1）
  等价时，aniso 带 = R 瓣、须另加宽带 TRT 近似或声明丢失，
  单带卡片毛发读作塑料丝（biological-assets §13.3）。
- 覆盖账（与光照账同等重要）：发片 alpha 覆盖率决定
  轮廓密度，alphaTest 阈值与 mip 覆盖衰减须补偿
  （alpha-to-coverage / 阈值随 mip 降），否则远处毛发
  整片消失或成实心盔。壳层（shell）档的层间衰减是
  覆盖账的等价物，层数/衰减曲线声明之（§7 指针）。

### 参数语义与引擎映射

| 语义 | Filament | Unity HDRP | Unreal | three.js |
|---|---|---|---|---|
| 毛发模型 | 无一等公民（aniso+自定义） | Hair 材质（Marschner 族） | Hair 着色模型（双瓣） | 无（aniso GGX+自定义次带） |
| 主/次带 | 自定义 | Primary/Secondary 高光参数 | Specular 1/2（色/宽/偏移） | 自定义 |
| 切线/毛流 | anisotropyDirection | Strand 切线/发片方向 | Tangent（发片 UV 约定） | 切线/自定义方向场 |
| 覆盖 | alphaTest | Alpha Clipping + 覆盖补偿 | Masked + dither | alphaTest |

- 发片 UV 约定（U 沿发宽/V 沿发长或反之）是跨引擎搬运
  第一坑：约定反了双带偏移方向与毛流全反，规格首行声明。
- 双带偏移量（shift）起始带 ±0.05–0.15（tuned，沿切线
  扰动法线/半角的等价量）；偏移为零双带重合成单带，
  等于没做双瓣。

### 失败长相

- 单高光圆点/单硬带 → 纤维光学缺失（§13.3 判据）。
- 主带带发色、黑发无白带 → R 瓣染色错误。
- 逆光毛发全黑 → TRT/透射缺失；逆光全身发光 → TRT 未乘
  吸收与覆盖。
- 钢丝刷/针刺壳层 → 毛流场与成簇问题而非光照瓣问题，
  归 biological-assets §5.1/§13.7，不许用加瓣掩盖形体。
- 远处成盔/消失 → 覆盖账缺失（mip alpha 衰减未补偿）。

### 白炉判据

- 炉内发片束/毛球炉比 ∈[0.95,1.05]（含覆盖率口径：
  以覆盖像素均值计，不以单 texel 计）。
- 双带签名：点光下主带窄白、次带宽而带色、两带分离可指认；
  bypass 关 TRT 只剩主带且总量按份额下降，不许总量不变
  （不变 = 双瓣在抢同一份能量且未分账）。

## 7. 收编指针（数值归原文件，本文件不复制）

以下散点自本文件起按扩展瓣归口，**数值与实证链留在原处**，
改数值改原文件、改账本改本文件：

| 散点 | 归口瓣 | 原文件（数值事实源） |
|---|---|---|
| 漆面三图分离、逆光高光、粗糙乘子、塑料回收链 v20–v43 | §2 clearcoat（+§3 sheen 误用） | spec/render-systems.md §8 |
| 织物 sheen/aniso/pitch/透光配方 | §3 sheen + §1 aniso | spec/material-recipes.md §2 布 cloth |
| 金属拉丝 aniso、饰面 clearcoat 阶梯 | §1 aniso / §2 clearcoat | spec/material-recipes.md §2 金属/木 |
| tissue SSS 剖面、wrap 档、血色、毛发双带与壳层 | §5 SSS / §6 毛发 | spec/biological-assets.md §13（§13.0–§13.7） |
| 虹彩玻璃 hue 旋转风格化档 | §4 虹彩降级档 | spec/light-and-material.md R9 |
| 羽毛/鳞片结构色（薄膜干涉的生物实例） | §4 虹彩 | spec/biological-assets.md §13.4/§13.5 |
| 玻璃 clearcoat 档位 | §2 clearcoat | spec/render-systems.md §2 |
| base 能量守恒/白炉口径/多重散射补偿 | §0 总账 | spec/render-systems.md §2、spec/lighting-theory.md §1 |

## 8. 验收清单（扩展瓣接入时逐项过）

1. 账本式写出：替换型声明替换对象，新增层型写出衰减式；
   写不出按双计处理。
2. 白炉：中灰炉炉比逐瓣、逐通道（虹彩/SSS）∈[0.95,1.05]，
   扫参（w/a/强度 0→规格值）均值变化 ≤3%。
3. bypass：关瓣后 base 按衰减式回升、分布变化可指认；
   只变暗不变分布 = 纯叠加，FAIL。
4. 映射：目标引擎字段存在性已查（版本相关项标注），
   smoothness↔roughness、强度入色↔量×色、a 语义差异
   已按有效值对齐而非直抄。
5. 失败长相对照各节清单逐项排除；数值带标注 tuned/estimated，
   场景标定后回写配方文件而非本文件。
