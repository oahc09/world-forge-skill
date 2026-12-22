# 一稿协议验证记录与机制增量（§7–§16）（detail 抽离件）

2026-12-17 自 spec/first-draft-protocol.md 抽离：机制增量/验证记录原文保留不删证据，起始档摘要与协议本体在 spec/first-draft-protocol.md；数值冲突时以本体摘要的最新口径为准，本文件为证据与标定细节。

---

## 7. 首次 held-out 验证记录（2026-12-16 索道题，未达标）

新题《雾晨高山索道·红缆车》按本协议一稿：独立评审 A 2.60 / B 2.90（胜）/ C 2.80，均值 2.77、筛选增益 +0.13（小于已证 +0.3），材质维三候选全 2.0 地板塌陷，胜者 <3.5 判定**一稿未成立**。预算与机械门全 PASS（73k 三角/116 draw，lint/pixel/frame PASS），数值靶 meanLstar/hiSat 达标、平涂 0.85 与中带未达。教训三条已回写：① form 代理量（主体占比/边缘）全 PASS 但主角占幅与远峰层缺席——形体门必须另查 declare 主角 bbox 实测与背景层存在性，代理量不代替；② 候选只变光色/机位、同骨架同材质时筛选增益收窄到 +0.13，材质地板塌陷时加候选无效，须先补材质生成件再选；③ 平涂/分带口径为起始标定（water 0.34/salt 0.62/cablecar 0.85），跨题比较须同口径复算。

## 8. 材质生成件补齐与形体门主角 bbox（2026-12-16 §7 教训落地）

- **tile 米制标定**：44 类全有 `tileMeters`（一周期覆盖真实米数，material-router `TILE_METERS`，与 catalog 模数备注互校）。`makeMaterial(THREE,name,{surfaceMeters:[w,h]})` 按米数反推 repeat；`applyToScene(THREE,scene,'auto',{autoTile:true})` 按 mesh 名路由+bbox 两大边自动 tile。repeat 凭感觉猜=假换（草地 repeat3 铺 360m 实证），新代码禁止裸 repeat 不带 surfaceMeters 依据。
- **可见性审计**：`visibilityAudit()` 采样 height/tint 对比度，非光滑类须 hStd≥0.04 或 tintStd≥0.02（换了看不出来=没换）；玻璃/金属/塑料等光滑设计类豁免并标注。32 类实测全过，单测 tests/material-router.test.mjs 108 断言。
- **形体门主角 bbox**：form 门新增主角色实测+纵深三层（见 §2）。校准：索道 B 候选红色像素为 0、form FAIL 退出码 1（旧代理量全 PASS，declare 主角占幅从未达成）；water v42 纵深/背景层 PASS，主角色 bbox 含倒影宽 0.89 须 declare 口径预声明。
- **新题复测（帐篷吊桥题）**：独立评审 A 3.00/B 3.10 胜/C 2.90，均值 3.00、增益 +0.10，材质全 2.5，胜者 <3.5 一稿仍未成立；对比索道题主角实测 0→全测到、材质 2.0→2.5、胜者 2.90→3.10。hiSat 全 MISS（帐篷受光洗成鲑鱼粉）——主角色须按受光后实测色 declare 或预留饱和余量。

## 9. 第三次 held-out 验证记录（2026-12-16 夜茶馆题，GI/进深 AO 落地后）

新题《午后老茶馆拱廊·朱红灯笼》（室内外同框+檐下+红墙反弹，专压新规格）：独立盲评 A 3.40 胜 / B 3.30 / C 2.60，均值 3.10、筛选增益 +0.30（胜者−均值，是候选筛选增益，不是技能增益）；bare 消融（同骨架平色无 GI/AO）2.50，**同作者消融差 +0.90**（材质 1.5→3.5、光色 3.0→4.0；同作者同骨架去机制口径，不等于对无技能基线的增益）。胜者 3.40 < 3.5 一稿仍未成立，held-out 胜者线 2.90→3.10→3.40。教训四条：① skill 版比 bare 更暗（暗带 0.46 vs 0.31）——ambient 带源自 gi-eaves，对整面阴影墙偏低，ambient 须按阴影墙画面占比分档或补 bounceFill，不许只按双份线定 ambient；② hero 色不唯一时 form bbox 测全场同色分布（红砖/红木并入，宽 0.97 MISS），declare 须预声明同色配角压饱和或 hero 色避开场景大色族；③ 探针捕获成本在小件密集场景爆炸，阴影冻结+捕获 LOD+材质简化三件必开（render-systems §9.2）；④ 黄昏候选暖色预算易全面过冲（暖 0.864、hiSat 0.355），候选光色方向须带暖色预算上限生成，不事后淘汰。bare 为同作者消融口径，增益不拆单项归因。

## 10. ambient 阴影墙分档 + hero 色唯一（2026-12-16 茶馆教训落地）

- **ambient 分档**：declare 必写阴影墙占比预估与 ambient/strength/
  bounceFill 选择（分档表见 render-systems §9.2 `ambientForShadowWall`）；
  成品 form 门输出 `shadowWall` 实测（最大暗连通域占比+tier+
  ambientRange），实测 tier 与 declare 预估差一档以上须在 log 说明
  并按实测档复核 ambient。校准：茶馆 A shadowWall 0.448=wall 档
  （ambient 应 0.32–0.45 或 0.20–0.30+bounceFill，实际 0.25 无
  bounceFill 判低，与暗带 0.46/后墙近黑实证一致）；帐篷 B 黄昏
  0.570=dominant 档（暗带过冲同向）。
- **hero 色唯一机械门**：form 门新增 uniqueness（最大连通域占 hero
  像素比/显著连通域数/4×4 网格有效格数/bboxFill）。单体主角
  largest≥0.45 且 gridCells≤6 且 fill≥0.20；系列主角（灯笼列等）
  declare 预声明 `--hero-series`，largest≥0.12/comps≤16/
  gridCells≤8/fill≥0.18。declare 侧纪律不变：hero 为画面唯一高饱和
  色，同色族配角饱和至少低 hero 0.35，或 hero 色与场景大色族
  色相差 ≥60°。校准：茶馆 A（红灯笼+红砖/红木）largest 0.91
  但 gridCells 8.73/fill 0.124，单体与系列两档均 FAIL——连通域
  会被密集同色配角桥接成一片，fill 与格数才是散布判据；
  帐篷 A/B largest≈1.0/gridCells 2.7–3.3/fill 0.50–0.80 PASS。
- 新题复测记录见 §11（umbrella-gate 题）。

## 11. 第四次 held-out 验证记录（2026-12-17 umbrella-gate 题）

新题《雨后山门石阶·青绿油纸伞》（大阴影石墙+唯一青绿 hero，专压
§10 两机制）：独立评审 A 2.90 / B 3.20 胜 / C 2.50，均值 2.87、
筛选增益 +0.33，材质维全 2.5 地板，胜者 <3.5 一稿仍未成立
（held-out 胜者线 2.90→3.10→3.40→3.20，本题回落，形体/材质先验
未动）。两机制判定分开记：

- **ambient 分档成立**：A ambient 0.38/strength 0.45、C 0.45/0.38
  （wall 档内）阴影墙中灰可辨砌块，暗带 0.40/0.35，评审判三候选
  墙面均非近黑（茶馆暗带 0.46 后墙近黑未重现）；form 实测 A
  shadowWall 0.359=wall 档与 declare 预估 0.45 同档。边界：B 黄昏
  低太阳暗带 0.616/shadowWall 0.613=dominant 档，wall 档 ambient
  0.34 在低太阳下不够——**分档须按候选光色逐候选定档，黄昏候选
  阴影占比系统性升一档**，declare 预估只对主候选成立。
- **hero 唯一门未过、视觉半成立**：伞视觉为唯一青绿主角（评审判 B
  基本唯一，A/C 亮绿树冠+蓝水洼同色系竞争），但 form 门三候选
  hero 宽/share/uniqueness MISS——水洼 water tint 饱和蓝与 hero
  0aa38a 色距 <90 并入 bbox（A 宽 0.682、largest 0.357/fill
  0.089）。根因：declare 只防手写同色配角，没防材质库 absolute
  tint 本身。已补生成件 `heroColorClearance(heroHex,{categories})`
  （material-router）：tint 采样落入容差占比 >2% 判冲突，实测
  事前可抓 water×青绿、brick×朱红，单测 111 断言。**declare
  新增必跑：对计划使用的全部材质类跑 heroColorClearance，冲突类
  须换 hero 色/染色压饱和/缩小容差预声明，三选一写进 declare。**
- 附带教训：material-router absolute 类 opts.color 是线性染色乘子
  （×1.6 补偿），按目标色传参把 albedo 压到约 1/4 首拍近黑；
  leaf/water transmission 额外 pass 成本与观感双亏，一稿默认关。

## 12. 色空间判据 + hero 色按染色后实测（2026-12-17 双转换病灶）

病灶：material-router `baseColorTex` 把 `THREE.Color` 的分量乘 tint
直写标 `SRGBColorSpace` 的 canvas。ColorManagement 开启（three r152+
默认）时 `Color(hex)` 分量已是**线性**值，写进 sRGB canvas 后采样再
解码一次=双转换：高饱和橙 f06414（240,100,20）绿通道线性 0.127 直写
成 32/255，橙读成红；低饱和色只显暗，高饱和色先丢色相，故最难察觉。

- **色空间判据（生成件硬规则）**：albedo 合成一律在线性空间，写
  canvas 前只做一次 linear→sRGB 编码，采样解码后须恰回合成的线性
  albedo。`THREE.Color` 分量禁止直写 sRGB canvas/DataTexture；
  absolute 类 tint 本身是 sRGB 绝对色、无染色时原样写不再编码，
  染色时先解码再乘染色线性分量（×1.6 补偿，opts.color 是乘子非
  目标色）；multiply 类 tint 是线性乘子。判据机械化：
  `baseColorPixelSrgb` 纯函数 + 单测锁高饱和色往返（tint=1 时
  f06414/c81e12/0aa38a/1248f0 canvas 像素回目标色 ±1/255，
  fabric 真实 tint 解码误差 <0.002）。新写 canvas 贴图代码先过此
  判据：问清每个入写分量是线性还是 sRGB，编码次数恰好一次。
- **hero 色按染色后实测，不按名义色 declare**：multiply 类实际
  albedo = encode(linear(opts.color) × tint)，tint 均值 <1 使实测色
  比名义色暗一档（如 fabric 染 f06414，canvas 均值实测 231,96,19
  而非 240,100,20，受光后另移）。form 门量的是渲染像素，declare 的
  hero hex 若填名义色，容差带与实测错位、bbox 系统性偏。纪律：
  declare 前算染色后均值色（或首帧实测 hero 区像素中位色）填
  `--hero-color`；`heroColorClearance` 对 multiply 类跳过，须拿
  染色后色对计划使用的 absolute 类跑 clearance，并人工核对
  multiply 染色色与 hero 的色距。§11「absolute 染色压 albedo 约
  1/4」为双转换旧链读数，修复后以本节口径为准。

## 13. 建筑色空间同修：targetColor 反推 + desaturate 压饱和 + saturationAudit（2026-12-17）

病灶（§11 附带教训 + lake-tent/umbrella-gate 实证）：material-router
absolute 类 `opts.color` 是**线性染色乘子**（×1.6 补偿）非目标色，
按 sRGB 目标传色 albedo 压暗约 1/4——brick 传 b06048 旧路 canvas
均值实测 128,36,19，对目标 176,96,72（G 压到 3/8、B 压到 1/4）；
multiply 类 tint 均值 <1 同向小压。另一面：配角染色与 absolute tint
本身高饱和（brick 染 c81e12 后 hiSat=1.0、fabric 染 f06414 后
hiSat=0.395），hiSat/暖色预算与 hero 唯一性在 declare 时无账可查。

- **opts.targetColor（sRGB 目标 albedo 均值）**：逐通道二分反推线性
  乘子，使 canvas sRGB 像素算术均值 = 目标（与 §12 hero 染色后
  canvas 均值同口径），absolute/multiply 两模式同路、无 ×1.6 补偿。
  `targetColorMultiplier(name,target,{seed,variant,n,desaturate})` 返回
  multiplier/predictedMeanSrgb/roundtripError255/clamped/clipShare；
  makeMaterial 接线后 plan 存 `userData.targetColorPlan`。采样网格
  默认 n=128（brick 砖缝高频 tint 在 n=64 网格均值偏 256 贴图均值
  达 4/255，n=128 差 ≤0.2/255），结果缓存，applyToScene 批量同
  材质只解一次。实测往返：brick/water/leaf/wood/fabric/stone 八例
  网格内误差 ≤1/255，128 贴图 canvas 均值误差 ≤3/255（单测假 DOM
  实测）。双报均值口径：predictedMeanSrgb（字节算术均值，declare
  用）与 predictedMeanLinearSrgb（线性均值编码，能量账用），差为
  Jensen 间隙（brick b06048：176,96,72 对 178.8,105.6,83.3）。
- **色域外不假装达成**：乘子上限 16，触顶标 clamped 且误差明报——
  leaf 强染蓝 2040e0 蓝通道钳制、往返误差 22.7/255、clipShare
  0.089；rubber 染中灰 808080 误差 27.1/255。clipShare 高（如 snow
  染纯白 clipShare=1）= 纹理被裁剪压平，declare 前看此数，换类目
  或降目标饱和/明度，不许只看均值达标。
- **opts.desaturate 0..1（配角压饱和）**：线性空间向 Rec709 亮度
  混合（`desaturateLinear`，亮度不变，=1 纯灰），在 targetColor
  反推之后施加，均值随之向灰移是本意。实测：fabric 染 f06414
  hiSat 0.395→desaturate 0.25 即 0、meanS 0.850→0.620；brick 染
  c81e12 hiSat 1.0→0.3 即 0、meanS 0.969→0.551；water 默认色
  meanS 0.673→desaturate 0.4 为 0.292。配角与 hero 同色族时起始
  预算 desaturate 0.3–0.5（@approx，held-out 未标定），再跑
  heroColorClearance 复核色距。饱和保护 sheen 账按压饱和后色算。
- **saturationAudit(categories,{desaturate,color,targetColor})**：
  计划使用类目的 albedo 饱和账，每行报 hiSat（HSL S>0.85，与
  first-draft-gate 帧门同公式同口径，勿换 HSV 混比）、meanS 与
  双口径均值色。默认 albedo 下 32 类仅 sky hiSat 0.037/snow
  0.008/sand ~0，其余为 0——但 water meanS 0.673、sky 0.497，
  hiSat=0 不等于不抢色，须与 meanS、heroColorClearance 一起看。
  declare 新增必跑：计划类目 saturationAudit（带实际染色/目标色
  与拟用 desaturate）+ heroColorClearance，配角 hiSat>0 或 meanS
  逼近 hero 先压饱和/改目标色再 declare，不事后淘汰候选。
- **向后兼容**：旧 `opts.color` 乘子语义逐像素不变
  （`albedoPixelSrgb` desaturate=0 无 multiplier 时与
  `baseColorPixelSrgb` 逐像素相等、旧 color canvas 均值与旧像素
  函数采样均值一致，单测锁）；color 与 targetColor 同传抛错，
  desaturate 越界抛 RangeError。验证：tests/material-router.test.mjs
  215 断言。未验证：受光后帧面 hiSat（本节是 albedo 账非帧账，
  光照/曝光另移）、desaturate 起始预算的 held-out 标定。

## 14. 一稿成立复现验证 + 远景感知（2026-12-17 cape/lake-harbor 两题）

ridge-station 胜者 3.70 首次一稿成立后换题复现，结论：**成立未
复现，ridge 是单次成立非稳定达标**。cape-lighthouse《海岬灯塔》
胜者 2.80、修复三病灶后 lake-harbor《湖畔渔港》胜者 3.30
（均值 2.93、增益 +0.37、材质 2.5→3.0），仍 <3.5。held-out
胜者线全程：2.90→3.10→3.00→3.40→3.20→3.70→2.80→3.30，
题材方差大于机制增量，报一稿水平必须报全线不报峰值。

远景感知三病灶与治法（两题对照实证）：
- **船形无标准件**：椭球+锥头读潜艇/火箭（评审原话）。新建
  forms/boat 站位放样：平面收分（艏半宽比 ≤0.05、平艉 ≥0.75）、
  舷弧上翘、V 形横剖面、甲板+舷缘压条；审计四比值入单测。
  通则：hero 物件无标准件时先建件再开题，当场拼几何默认团块/
  错物种，候选筛选救不回。
- **远岭棕锥**：只拉 snowline 时 treeline=snowline-.20 把峰顶
  全让给暖棕岩。distant-ridge 新增 `treeline`（缺省
  snowline-.20 向后兼容）与 `palette:'coastal'`（林到顶、
  岩灰绿）；无雪远岭 declare 必写 snowline .95/treeline .97/
  coastal，forestFraction 审计 ≥0.38 才算林带成立。
- **水面被陆地平面遮没**：90×46 陆地平面延至 z=-19，海面只剩
  细带、远带与天空 ΔL 仅 .024–.060。治法岸线斜切+水面占中带，
  declare 写明陆地平面深度上限；验收看行带 L（天空/远带/中带）
  阶梯，lake-harbor A .807/.613/.372（Δ.194）对 cape .771/.711。
  行带 Δ 只作同题对照证据，不设跨题阈值（ridge B 成立题 Δ 为负，
  黄昏天空暗于雪岭同理合法）。
- 大气透视一账：场景雾与 ridge haze 烘焙二选一，双开洗白；
  远层靠雾距自然退后，近层保持饱和暗档，层间差由距离产生
  不靠手调两层色。
诚实边界：coastal 治色不治剪影，独立评审三候选仍判远岭锥体；
层级分离（四层可分）与锥体消除是两件事。残差：泊位关系
（船在草岸、C 俯角船内见草）、船体平涂、运动维 2.5 地板；
下一杠杆水线接触+船体材质分化+脊线剪影破碎。GPU UNVERIFIED。

## 15. 水线接触/船体分带/脊线破碎 + estuary-ferry 复测(2026-12-17)

lake-harbor 残差三杠杆落地:forms/boat 新增顶点色分带乘子
`hullBandMultiplier`(防污漆/boot-top/板条锈痕/舷口暗带)+
`waterlineContact` 贴船形断续泡沫环与接触影;distant-ridge
新增次峰肩部+鞍部刻痕(peakCount 7->8-13、straightRatio 降至
0-.073)。新题《晨雾河口·青蓝渡船》独立评审两评胜者均 3.00、
材质 2.5 地板:**机制量化成立、感知未转化**——乘子分带在暗
hull 上读渐变(须绝对色分带)、泡沫环读描边(须倒影/尾迹
陪衬)、次峰只出多峰错落(单山脊线须坡面沟壑+植被斑块)。
附带教训:hero 色禁与水面同色族(form share .20-.54 全 MISS);
boot-top 带位按可见舷侧标定 y01 .05-.34;泡沫 shader 须
DoubleSide。held-out 胜者线:…3.70/2.80/3.30/3.00。GPU UNVERIFIED。

## 16. 绝对色分带/倒影尾迹/坡面沟壑 + fjord-ferry 复测(2026-12-17)

estuary-ferry 残差三杠杆落地:forms/boat 新增 `hullBandColor`
绝对色分带(`paintMode:'absolute'`,白 boot-top/朱红舷侧/暗红
防污漆硬边,`hullBandAudit` 带距+边锐度)+`boatReflectionWake`
(倒影团横纹破碎+Kelvin 19.47° V 臂+艉后湍流);distant-ridge
新增 `gullyField` 同源沟壑(刻蚀/沟林密肋露岩/沟暗肋亮,
ridgeAudit gully/rib 对照)。新题《峡湾晨光·朱红渡轮》独立评审
A 3.10/B 3.50 胜/C 2.70,材质 3.0,胜者恰达一稿成立线:
分带三段读得出(乘子渐变病灶解除)但带界顶点插值锯齿糊边、
倒影读晕染尾迹仅俯角成立、沟壑量化成立远山感知未转化。
教训:hero 色与水面异族后 form 门恢复;舷口暗带 y01>.90、
seam 调制弱于 .90、尾迹 alpha>=.78 且须落开阔水面入画。
held-out 胜者线:…3.70/2.80/3.30/3.00/3.50。GPU UNVERIFIED。
下一杠杆:片元分带抗锯齿、尾迹构图入画、沟壑画面尺度。
