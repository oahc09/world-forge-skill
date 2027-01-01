# Filament × OpenPBR 吃透与灵活运用（统一能量账，引擎无关）

来源：google/filament 官方 Materials Guide + PBR theory（2026-12-26
当日 main 文档只读，未运行未复制源码）、OpenPBR Surface v1.1.2 规范
全文（当前最新，patch 版不改外观；1.2 草案未发布不跟、转换层须钉
specVersion，specular_weight 语义将变）。分工定版不变：**Filament
是实时求值基准**（瓣公式、参数化、IBL/管线近似），**OpenPBR 是
目标外观与分账纪律**（slab/layer/mix、41 参数、补瓣与互操作）。
惊艳不难的前提说清：公式层早已通，差距在能量账没闭合、env 内容
与打光、形体/贴图资产——本规格闭合第一项，后两项给判据不冒充。

## 0. 原理地图（一句话一瓣）

- 微面元：表面是朝向分布的镜面集合。D_GGX 管朝向概率（长尾=
  高光有裙边，塑料感来自圆瓣无尾，质感五轴 §3），V_Smith 相关
  管遮蔽/阴影同源（height-correlated 比 separable 少丢能），
  F_Schlick 管界面反射份额（f0 正入射、掠射→f90）。α=roughness²
  是感知线性化，roughness 下限 0.089 防 D 峰爆炸与别名。
- metallic 工作流：导体无 diffuse、baseColor 即 f0 谱；电介质
  f0 由 reflectance/IOR 定（0.16r²，常用 0.02–0.16）。metallic
  是二值语义，半值只许掩码过渡（materialRecipeAudit 门）。
- clearcoat：第二层 GGX+Kelemen，粗糙度差 ≳3 倍才读得出双层；
  coat 下 base f0 按清漆界面重算 (1−5√f0)²/(5−√f0)²（f0=0.04→0，
  基底高光被清漆吃掉，车漆/碳纤维最明显）。
- sheen/Charlie：逆反射绒毛瓣（NoH→0 最大），丝绒做法底近黑、
  颜色放 sheen 层；分账走方向反照率双程衰减，剂量过高掠射压没 base。
- anisotropy：α 沿切线/副切线拉伸，高光拉成带；方向场错全废，
  必须声明 tangentField。OpenPBR/Filament 参数化不同（openpbr §5）。
- EON 粗糙漫反射（OpenPBR）：粉体（雪/沙/石膏）正面变暗、掠射
  回升，Lambert 给不出；σ 起始带 0.5–1（estimated，未照片标定）。
- F82 金属边缘（OpenPBR）：82° 反射凹陷+去饱和，Schlick 单调
  给不出；edgeColor 未标定前不编数值（铜/金起始带见 hero 配方）。
- coat 吸收/变暗/粗糙化（OpenPBR）：有色清漆斜入射更暗更饱和、
  内反射多次打 base 变暗饱和（湿面/车漆深邃感）、粗 coat 拉粗
  base 高光。目录观测色是无变暗时调的，开 darkening=1 前先提亮
  base 或给低值，二选一写明不静默全开（标定审计结论）。
- secondRoughness（Filament）：双粗糙度高光凸组合，包浆金属/
  复合材料；双瓣各自多重散射回收，只按主瓣回收白炉掉到 0.71。
- diffuseTransmission（Filament/OpenPBR 薄壁同题）：叶/纸/蜡背光
  漫透射，份额 dt 从 diffuse 拆、透射出射单独记账，联合白炉验。
- retroreflection（Filament 新参/反光带族）：公式文档未给，
  登记缺口不编公式；44 类未覆盖此外观族。

## 1. 统一能量账（本轮落地，detail/filament-openpbr）

旧账病灶（2026-12-26 白炉实测）：单次散射白金属 rough=1/NoV=1
只剩 0.307、rough=0.8 剩 0.555；白电介质掠射 NoV=0.1/rough=0.4
剩 0.633（diffuse 扣 (1−F(NoV)) 与 specular 丢能双扣）。这就是
粗糙金属发灰、掠射粉体发暗的账面来源，调参补不了。

统一账四件（evaluateUnifiedBRDF，逐瓣可 bypass）：
1. **Kulla-Conty 多重散射回收**：f_ms=(1−E_o)(1−E_i)/
   (π(1−E_avg))·F_avg²E_avg/(1−F_avg(1−E_avg))，E=GGX 方向
   反照率（f0=1 积分）、F_avg=f0+(1−f0)/21 解析。F=1 时方向
   积分恒补满 1−E_o；电介质 f0 小回收自动小（不硬补）。
   Filament 官方等价简化：高光乘 1+f0(1/dfg.y−1)（Turquin 缩放，
   形状不如 KC 瓣，两者选一不叠加）。
2. **diffuse 界面分账**：乘 (1−E_spec_diel(mu_o))（OpenPBR
   albedo-scaling），不用 (1−F(mu_o))——E_spec 含粗糙度，掠射
   粗糙时界面份额没那么大，diffuse 不被误杀。入射侧不再叠扣。
3. **E 查表**：(alpha,mu) 网格预积分 A/B 双表（DFG 分解
   E=f0·A+f90·B，f90=saturate(50f0)），双线性插值。逐样本积分
   探针实测拖死（KC 的 E(mu_i) 每样本 8192 积分），与 Filament
   DFG LUT 同理。注意 E(0)=0 是 f90 口径结果，不能拿 E(0) 当 B。
4. **层衰减**：sheen/coat 双程方向反照率账 + coat 吸收
   T^路径 + 变暗 Δ + 粗糙化 r'_B，coat 高光本身不染色不变暗。

验收（tests/filament-openpbr 10 项）：白金属/白电介质 rough
0.4–1 × NoV 1/0.5/0.1 白炉 0.97–1.04（旧核负对照 <0.4）；
coat/velvet/EON 组合不超能；双瓣/漫透射联合不超能；DFG 分解
两点恒等。hero 实渲 8 材质旧/新对照（包外 validation/
filament-openpbr-20261226/grid-hero-old-new.png）：粗金/拉丝钢/
铜新版 mean 亮度 +18~28% 且暗部不塌，车漆变深饱和，丝绒掠射
 rim 更亮；雪/玉/陶瓷差异小（本就不靠回收账）。软件渲染非真
GPU、无独立盲评，PARTIAL。

## 2. IBL 与管线（原理通，内容与接线是短板）

- split-sum：L≈prefilteredEnv(roughness mip)·(f0·A+B)+ms 回收
  （iblSplitSum 落地；Karis 解析近似粗糙端误差可达 ~0.15，
  单测有界登记，正式档用数值 DFG 表）。env 必须有可读高光形状
  （柔光箱条纹/窗/太阳盘），无形状 env 下金属车漆必塑料——
  env 内容生成与诊断是惊艳杠杆第 2（管线深挖结论）。
- LTC 面积光本包已落地且领先 Filament（矩形+贴图光）；阴影
  PCSS 与 CSM 不能合体是真缺口；bent normal 已产出未接进材质域
  IBL（杠杆第 1）；DoF 散景、AgX 出口档、froxel 体积雾、bloom
  质感件依次排（管线深挖 §7 全表，登记不冒充已做）。
- 物理单位：太阳约 10 万 lux、IBL 约 3 万、EV100 曝光、ACES
  出口；emissive 按 nits 登记，[0..1] 口径与 Filament 资产差
  曝光量级。dispersion 口径：Filament=20/Abbe（钻石 0.36），
  目录 gem 的 5 是 three 口径，直喂必错（转换层标注）。

## 3. 灵活运用决策（题材→开哪几瓣）

| 题材 | 必开 | 剂量要点 | 失败长相 |
|---|---|---|---|
| 粗糙金属/铸件 | ms 回收 | rough>0.4 必开 | 发灰、暗部死 |
| 车漆/碳纤维 | coat+变暗+吸收 | 粗底+镜面罩差≥3倍，env 条纹 | 粉塑料、无倒影形状 |
| 雪/沙/石膏 | EON σ0.5–1 | albedo≤0.9，蓝影靠 env | 平白、掠射不回升 |
| 丝绒/绒毛 | sheen | 底近黑、色放 sheen | 正面亮=洗白 |
| 玉/蜡/皮肤 | wrap/SSS+coat 薄 | 逆光命门，半径按真实尺寸 | 正面光下绿塑料 |
| 拉丝金属/丝绸 | aniso+tangentField | 方向场先声明 | 高光带方向乱 |
| 铜/金特写 | F82 edgeColor | 82° 凹陷，起始带 estimated | 边缘过亮去饱和缺失 |
| 叶/纸/果皮 | diffuseTransmission | dt 份额拆账，背光验 | 背光死黑 |
| 包浆/复合 | secondRoughness | 双瓣各自回收 | 单瓣高光假 |

材质规格必须带打光规格（env 形状/主光/曝光），验收逐瓣 bypass
看签名（关 ms 应发灰、关 coat 变暗应变浅、关 sheen rim 应消失），
关掉没变化=该瓣没生效先查接线。materialRecipeAudit 做配方纪律门
（metallic 半值/albedo 越界/roughness 下限/coat 同糙/sheen 亮底/
EON 配镜面/edgeColor 非金属/aniso 无切线场）。

## 4. 标定口径债（44 类审计结论，登记待逐类修）

env 逐类不同=每种材质吃不同的光（最大口径债，场景级 env 应统一、
类内只留相对修正）；F0 三口径（ior/reflectance/specularIntensity）
并存个别类矛盾（gem/water/ice/snow/soapBubble），转换谁赢须写死；
clearcoat 5 类比 base 糙或同糙（读感第二份高光）；sheen 3 类剂量
贴天花板；rust metallic 0.15 均匀中间值非物理（应掩码覆盖率）；
normal 强度无坡度标定（写倾角不写裸振幅，质感五轴 §1）。
OpenPBR 缺字段优先补：粉体 σ、marble/skin/wax/fruitSkin 半径、
金属 F82 边缘色——起始带 estimated，未照片标定不冒充实测。

## 5. 诚实边界

未运行 Filament/OpenPBR 参考实现、未复制源码；公式为公开模型
定义原创实现。fuzz LTC 表不在规范内未吸收（分账语义已对，瓣形
借 sheen 明示）；coat anisotropy 纯核可复用宿主无公民；转换层
静默丢弃（geometry 四项/emission/metadata）已登记待修，参数数
41 非 42 已修正。真 GPU/独立评审 UNVERIFIED，PARTIAL 不摘。
惊艳判定仍须 hero 场景+用户盲选，材质球对照只证账闭合。

## 6. 第二轮源码级吃透（2026-12-26，§156）

上一轮只读文档称吃透不成立（AGENTS 原则16）。本轮五路读本地
Filament 仓源码与 OpenPBR v1.1.2 全文，纠正：GTAO/SSCT 完整
公民、PCSS 实为 EVSSM、bent normal 三通路（材质烘焙进漫反射/
屏空只进镜面锥/aniso 改反射方向）、froxel 是光簇剔除非体积雾、
retroreflection 源码有公式。真 bug 已修并单测锁：Charlie
alpha=sheenRoughness²、V_Neubelt 无 saturate、SHEEN_E 重测
（掠射 E>1 是 Charlie+Neubelt 本性，统一核归一守恒、与
Filament 原样超能的偏离明示）、wrap 归一括号、漫透射 /π 与
默认白、统一核按 Filament 高光等效取 coatIor 1.5（OpenPBR 原生默认值与转换规则见 spec/openpbr-mechanisms.md §3）、aniso 缺切线两核 fail-closed、
lod=L·r(2−r)、layer 单侧 albedo-scaling（双程叠加白炉漏
6–19%）、metallic 真 mix（f0 插值粗糙半金属坑 0.777）、
未知参数 fail-closed、转换 lossy 逐项+metadata。新增 env
内容诊断、bentNormalDiffuseIBL、lobeSelectionAudit。
未读明说：backend/filamat/samples/test、PostProcessManager
4506 行未逐行、MaterialX 参考实现。吃透六条对账：原理/推导/
参数/失效/实现实渲/选瓣均有证据，真 GPU 与独立评审未验，
PARTIAL 不摘，不称全仓吃透。
