# 地面与接触系统 Ground & Contact + Environment Field（PARTIAL）

2026-12-18 Ground 6 实验沉淀。证据在包外
validation/ground6-20261218/（不随包）。状态 PARTIAL：主场景
（雨林溪谷）六组对照完成前不宣称增益，定数回填 §6。

## 1. 病灶

叶幕成墙之后，地面是下一块读假的区域，四个症状同源：
地面单色平面（只有顶点噪声，无生态分带）；树干/岩石直接
插进地里（无根盘、接触环、湿土压暗，读"摆上去的"）；
水道与岸硬切（无湿润带/水线过渡，水读贴纸）；落叶/碎石/
苔藓要么缺席要么均匀撒（与湿度/遮阴/距水无关，读噪点）。
根因不是缺某个贴图，是缺一份跨系统共享的环境数据——
各系统自带噪声与距离判断，生态必然互相矛盾。

## 2. Environment Field（单一事实源）

生成件 systems/environment-field。输入通道（场景提供）：
heightFn 高度、waterPath+waterHalfWidth 或 distWaterFn
（到水面边缘距离，水内为负）、tauFn 遮挡透射率（与
spec/canopy-system.md 遮挡场同语义 1=全光 0=全阴，
有一场多用：光斑/干光/光束/地面湿度共用）、moistureBase
区域基线。派生通道（本件计算，公式在代码注释）：slope/
aspect（有限差分）、wetness（近水×低洼×缓坡，毛细/涨水
带）、moisture（基线+近水衰减+遮阴保水−坡面排水+斑块
噪声）、三类散布势 litter（冠下阴且不泡水）/moss
（潮湿+遮阴+缓坡，水内为零）/gravel（近岸冲刷或陡坡
崩落）。网格烘焙+双线性供大面积采样；audit 查通道范围
与"湿度随距水衰减、水内无苔藓"一致性。2026-12-19 表达面
修复：channels 自定义派生通道（覆盖内置键抛错）+势工厂
makeAnchorPotential（墙脚/崖脚，inner 环带+cutoff 紧支撑）/
makePathPotential（路径带）/makeLeewardPotential（背风
雪裙/漂移尾）/combinePotentials（组合+floor 保底）——
题材场（风/墙脚/路径）由此入场，不再语义挪用 tau/water。

纪律：地面机制只采样本场，不自带生态判断；新机制要
新通道先加进场（派生公式写明），不在机制里私算。

## 3. 四机制（systems/ground-contact）

- B 多尺度地表材质：宏 0.045/m 生态斑块 / 中 0.38/m
  土草交界 / 微 2.6/m 颗粒，三带不交叠；混色由场驱动
  （湿度→苔藓/湿泥、落叶势→落叶层、近岸→碎石土、
  坡度→露土），湿润降粗糙（岸边有水光）。顶点色承载
  宏/中尺度，fragment 注入补微颗粒与粗糙扰动（注入
  命中断言，防 replace 静默失败，见 spec/pitfalls.md）。
  与基线同分段时几何三角数不变。makeGroundMesh 默认按
  heightFn 位移（displace:false 回平网负对照），与散布/
  接触/湿带 y 同源；palette 换色外加 weights 逐混色层
  剂量、microAmp 微颗粒振幅（雪面 0.1–0.2 防脏）、maskFn
  分区/路径图案通道。
- C 接触落地：树=板根鳍（三角剖面棱柱，干面渐入土，
  合并一 draw）+根盘湿土环（径向 alpha 渐隐，湿度
  越高环越宽越暗）；岩=土裙环；方向接触影复用
  systems/contact-patch（不重造，与太阳同源，opacity
  克制防与真影双黑）。局部形变只做"土被压/根隆起"
  的视觉等价，不改地形高度场（主体布局冻结时可用）。
  kind 'collar' 为普通干/建筑裙环正名，anchor.collarScale
  与 patchOpacity 可配，plan.y 逐锚贴地；矩形 footprint/
  背风裙高度剖面仍缺（PARTIAL）；贴片 color 色偏已于
  2026-12-19 修复生效（白贴图+顶点烘 linear 色，见
  systems/contact-patch.md）。
- D 水位湿润带：沿水道双岸条带，内缘湿泥深色低粗糙
  →外缘 alpha 渐隐回地面，宽度噪声扰动防等宽描边；
  水线泡沫碎边 alpha 由噪声打碎（连续白线读描边，
  禁）。水位语义：带内缘对齐水面边缘，aboveWater
  决定湿润高度范围（涨水带），非贴花位置手工对齐。
  同几何核泛化 pathBand（路径压实带：无泡沫、贴地形 y、
  颜色/粗糙可配），语义与湿带独立不挪用。
- E 环境驱动散布：落叶（折 V 卡平放）/苔藓（压扁半球
  贴地隆起）/碎石（低面多面体半埋）/花（茎+头两层）/
  草丛（锥簇）按各自势能拒绝采样，势低处自然稀疏；
  accept 回调加场景约束（避路面/主体）；每类一
  InstancedMesh（flower 两层）。kinds 种类表可注入：
  potential（通道名|势函数）/floor 保底密度/tints/scale/
  count/geometry/minDistWater，自定义种类名亦可（冰块=
  rock 形制+冰色+背风势）。均匀撒是反例，不是剂量问题。

### 约束散布与缺量

`scatterLayout(field, opts)` 返回 `{ items, diagnostics }`。优先用同一个
`field.sample(x,z)` 取高度、距水、势和自定义通道。可用
`environmentGridField(grid)` 包装烘焙数据，坡向由双线性高度求导，
无水网格即使采到角点也保留距水正无穷。网格外夹到边界。

`distribution` 指定全局候选分布，各 `kinds[k].distribution` 可独立覆盖。
坐标为水平面 [x,z]，距离单位为米。

- `uniform` 在矩形内均匀提议，默认仍按环境势筛选。
- `stratified` 依长宽比切成目标数量的等面积格，每格至多一件，
  每轮只重试空格。禁区完全覆盖的格会留空。
- `path` 按折线 `path` 的累计长度抽取位置，跳过零长段，
  再沿局部法线在 ±`width` 内均匀偏移，半宽默认 0。
- `cluster` 等概率选 `centers` 中的圆心，用半径 `radius × √U`
  均匀采样圆盘。区域外拒绝，不把越界点挤在边线上。

依次检查 bounds、圆形禁区 `exclude: [{x,z,radius}]`（含边界）、距水、
势、accept、跨类中心间距 `minDistance`。按内置三类再按新增类声明顺序
占位，间距等于阈值可放。命名流 `scatter/<kind>/{position,accept,appearance}`
隔离随机消耗，启用跨类间距时先占位的种类仍会影响后续可用空间。
每类预算为目标数 × maxAttemptsPerItem（默认 24），耗尽时保留已放置项；
`diagnostics` 逐类给出 kind、stream、requested、placed、shortfall、
attempts 和 rejected（按首次拒绝原因计数）。旧 `scatterPlan` 返回数组，
仅传 distribution、minDistance 或 exclude 时启用新流，否则保留旧序列。

每机制 dose=0 即 bypass（地面回 base 色、其余空计划），
单变量实验与负对照共用此开关；新增元素走独立 rng 流，
不扰动基线布局序列。

## 4. 与已有资产分工（不重复造）

- 方向接触影：systems/contact-patch 唯一主实现，本件调用。
- 剖面地形/diorama：detail/section-terrain（地层剖面），
  本件管地表生态与接触，不管剖面。
- 程序化 PBR 三图：systems/pbr-texture（贴图级），本件
  管场驱动混色与散布；近景地面可叠 pbr-texture 法线。
- 遮挡 tau：systems/canopy 遮挡场供数，本件消费。
- 草：systems/grass-system；本件散布不含草叶（势能通道
  可供草系统复用，待接）。

## 5. 验收

单测 tests/ground-contact.test.mjs（78 断言，含网格边界、分层、路径、聚类、间距、禁区、命名流与缺量）：场通道
范围/衰减/水内零苔藓、网格≈直采、B bypass 严格等于
base 且剂量线性、C 鳍只在树且根盘宽于干、D alpha 外
渐隐且泡沫打碎、E 不入水/苔藓湿于落叶/碎石最近水/
accept 约束；表达面注入面另测势工厂方向性、通道覆盖
抛错、墙脚势救 pebble 0 放置、金叶/碎石色、花保底
0.45 对无保底为零、weights 减暗、mask 全覆盖/零等价、
microAmp 颗粒变异、地面位移对平网负对照、pathBand
贴地形，全含负对照。不传新参时与旧版逐件等价（同种子
散布/混色/接触/湿带数值比对，2026-12-19 实测）。视觉验收走六组对照（A 冻结/B/C/D/E 单
变量/F 有效组合，盲评双遍+几何账），协议同
spec/validation-protocol.md 与 spec/score-loop.md 选优门。

## 6. 定数（Ground 6 主实验回填）

主实验（雨林溪谷，A 冻结逐字节复现，证据
validation/ground6-20261218/main/ 包外）：A 质量 3.50/地面
专项 2.90；B 3.60/3.70（零几何零 draw）；C 3.55/3.43
（draw +68 贴片）；D 3.55/3.23；E 3.70/3.63（tri +2.6%）；
F=B+C+D+E 3.80/3.98，质量 +0.30 压线、专项 +1.08、
tri +2.91%、draw 166→241。四机制全过有效门（质量≥+0.10
或专项≥+0.20），无输轮反例；C/D 整体增益弱（+0.05）
只认专项。已知代价：压暗叠加（F 下半幅偏暗）、板根鳍
近景读暗楔、moss 半球读圆饼——剂量对账与贴片合并待
泛化轮。整体仍 PARTIAL：同模型自盲非真独立、单题单
机位、tau 锚点近似、默认剂量起始档。真实 GPU 帧时间
UNVERIFIED（SwiftShader）。

跨题复测（2026-12-19，validation/ground6-retest-20261219/
cross-body，包外）：本体 API 四题盲评 1 胜 3 负、均 Δ−0.09
（银杏 −0.10/废墟 −0.18/极地 −0.18/峡谷 +0.10），校准轮
只动 palette/dose/counts 把废墟/极地拉到 −0.08 不翻盘——
瓶颈是表达面（平网不位移/势生态锁死/种类颜色尺度写死/
微颗粒振幅写死），非剂量；定位当时降为潮湿林下/近水专用。

表达面修复+废墟剂量修正复渲（同日，ruin-dose/ 包外）：
缺口 1–4/6 修复（地面位移/势与种类注入/B weights+
microAmp+maskFn/pathBand，C collar 正名+patchOpacity；
缺口 5 矩形裙/背风剖面与贴片色偏、缺口 7 moss 三角
仍 PARTIAL）。废墟剂量：湿度暗带减半、花保底 0.45+0.55
甜点、talus 向草色收；极地：背风雪裙位移+路径带+冰
种类+micro 0.12。等件数对照 base 自盲双遍（机制可辨、
首渲曾标注看图迭代剂量，PARTIAL 非真独立）：废墟
3.38/3.03 对 base 3.28/2.93，Δ+0.10/+0.10（tri +17.8%、
draw +4）；极地 2.93/2.63 对 2.83/2.53，Δ+0.10/+0.10
（tri +2.6%、draw +3）。两题由 −0.18 翻正但幅度仅压线，
银杏/峡谷未复测，不得宣称泛化已成立；真实 GPU 帧时间
UNVERIFIED（SwiftShader）。

银杏/峡谷补测（同日，validation/polish-20261219/
ginkgo-canyon/ 包外）：修复后本体三轮剂量/表达面迭代
（首渲标注看图、盲评双遍自盲 PARTIAL、等件数）。银杏：
金叶 tints+背风漂移/路缘积累势+mask 叶渍+pathBand 路缘
带，R1 仍 Δ−0.10（折 V 叶卡小尺度读三角碎片、草丛读
小松树抵消金色身份），R3 新增 geometry:'leafFlat'
（2 tri 平叶）后 3.23/2.93 对 base 3.08/2.78，
Δ+0.15/+0.15，tri +2.5%（R1 +20.4%）、draw +4。峡谷：
talus 位移真渲染+崖脚/近岸双势大小分选红棕碎石+tuft
灌木 squashY 压扁，R1 Δ+0.15、R2 剂量后 3.18/2.88 对
base 2.93/2.63，Δ+0.25/+0.25，tri −0.4%、draw +5。
四题修复后本体均翻正（废墟/极地 +0.10、银杏 +0.15、
峡谷 +0.25），但全为自盲 PARTIAL、单机位、幅度小，
泛化只认「表达面已通」不认强增益；真实 GPU 帧时间
UNVERIFIED（SwiftShader）。
