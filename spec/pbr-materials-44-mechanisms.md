# PBR 44 类材质逐类审计(参数甜区/瓣/glTF/展现)

2026-12-26 子任务 D。分母=catalog/material-catalog.md 44 类
(自然10/建筑12/有机10/扩展12),参数转录自 material-router CATALOG
并逐项对账(单测 tests/pbr-materials-44.test.mjs),纯核
detail/pbr-materials-44。判定口径:§158 展现纪律
(spec/pbr-showcase-mechanisms.md)+Filament/OpenPBR 语义
(spec/filament-openpbr-mastery-mechanisms.md)+three r186 源码核实的
F0 语义。✓=甜区内可直接用,△=可用但有口径债或展现条件,
✗=参数自相矛盾。分布:✓16/△27/✗1(gem)。
未实渲、未独立盲评,PARTIAL;修复值是给协调者的建议,未回写 catalog。

## 一句话

44 类没有一类是"参数全错",但只有 16 类能闭眼用。剩下的病集中在
四处:清漆层普遍和底一样糙(双层读不出)、F0 三套编码在 6 类里
互相打架或重复折扣、env 逐类 17 档等于每种材质吃不同的光、
掩码只有 7 类有且 2 类掩码均值与声明标量对不上。

## 审计口径(五问)

1. 甜区:rough≥0.089(Filament 下限)、metallic 二值(半值须掩码)、
   albedo 线性亮度 [0.02,0.9]、normalScale>1.2 无坡度标定报 △。
2. 瓣:clearcoat/base 粗糙比 ≥3 才读得出双层,<1.5 报 △,清漆比底
   糙报 △;sheen 主瓣 sheenRoughness 须在 §158 可用带 0.35-0.6;
   thickness 无 transmission 在 three 是死参数。
3. 三图:全 44 类 height/tint 同源派生 base(sRGB)/normal(OpenGL +Y)/
   rough(灰度,three 读 G)/AO(灰度,three 读 R),router 一站生成,齐。
   掩码只有 7 类(rust/carPaint/teeth/nail/fruitSkin/oilFilm/
   soapBubble),其余瓣是均匀标量,hero 特写必平。掩码灰度写满
   RGBA,three 按各 Map 固定通道读不串,但费带宽;导出 glTF 须重打包
   ORM(R=AO,G=rough,B=metal)。
4. glTF:核心 metallic-roughness 只够 10 类(sand/stone/wood/wall/
   brick/tile/concrete/asphalt/rust/rubber)。其余要 KHR 扩展:
   clearcoat/sheen/transmission/volume/ior/specular/iridescence/
   anisotropy/dispersion 均为 ratified。glTF 表达不了(lossy,逐类
   明报):envMapIntensity、程序化 rough 场与 tintMode/tileMeters、
   reflectance(须换算)、diffuseTransmission/translucency
   (KHR_materials_diffuse_transmission 仍是 Release Candidate)、
   SSS/subsurfaceColor(无 ratified 扩展)、depthWrite、alpha 排序语义。
5. 展现:每类在下表给 env 形状/光向/占幅。通则:光滑类吃窄条纹,
   粗糙类吃大块窗,sheen 要正/侧光,透射/SSS 要背光+厚度梯度。

## F0 语义定版(本轮核实,推翻一半旧债)

three r186 源码:specularColor(F0)=((ior-1)/(ior+1))²×specularColor
×specularIntensity。specularIntensity 是乘在 ior-F0 上的倍率,不是
独立的 0.04·spec(仅 ior 缺省 1.5 时相等)。所以 ice/water/glass/
shell 的 specularIntensity=1 是中性值,不与 ior 打架——§155
"F0 三口径个别类矛盾"对这几类不成立。真问题是另一类:eye/teeth/
nail 的 specularIntensity 按 4·reflectance² 推导(假定 ior 1.5),
同时又设了 ior,等于折扣算两遍:eye 生效 F0 0.0153(目标 0.0243,
低 37%),teeth 0.0746(目标 0.0576,高 30%),nail 0.0270(目标
0.0324,低 17%)。skin 同理低到 0.0167。gem/soapBubble/oilFilm 是
reflectance 与 ior 给出不同 F0,宿主按哪套走结果差 19-27%,gem 差
到 reflectance 上限都给不出 ior 的 0.1724。修复:ior 为唯一源,
specularIntensity 只做有意微调,reflectance 要么与 ior 对齐要么删。

## 口径债复核结论(§155 五项)

- env 逐类不同:坐实。除 sky 外 17 档,0.3-1.6,与 roughness 相关
  -0.873——它其实是"越光滑喂越多 env"的粗糙补偿,不是乱填。但
  envMapIntensity 同时缩放漫反射 IBL,哑光类 0.3-0.5 等于环境光
  被砍半,同场景里墙和玻璃吃的不是同一片天。修复方向:场景 env
  统一=1,类内只留 specular trim(纯核 envTrim 把现值钳到
  [0.7,1.25]),漫反射 IBL 不随类缩放(three 无拆分,须宿主 shader
  或 scene.environmentIntensity+材质 trim 二选一声明)。
- F0 三口径:部分推翻、部分坐实,见上节。矛盾类从登记的
  gem/water/ice/snow/soapBubble 修正为 gem/eye/teeth/nail/skin/
  soapBubble/oilFilm。
- clearcoat 5 类比 base 糙或同糙:复核为严格 4 类(glass 同糙、
  plastic/bone/wax 更糙),leaf 比值 1.10 算近同糙凑满 5。更要紧
  的是全表 16 类带 clearcoat,只有 carbonFiber(3.17)与
  carPaint(4.8)过 3 倍可读线,其余 14 类清漆层读作第二份高光。
- sheen 3 类贴天花板:坐实(fur/silk/velvet=1)。velvet 底暗色在
  sheen 层,剂量成立;fur/silk 建议降到 0.85 留余量。
- rust metallic 0.15:大半推翻。源码有 metalness 掩码(裸处 1/
  锈处 0),router 在掩码生效时把标量抬到 1,0.15 只是无图折中且
  special 字段已声明。真债是 catalog 表格没标 masks,且掩码均值
  0.502 表示一半面积裸金属,对锈蚀件偏多。
- 另查出:carPaint metalness 掩码均值 0.259 与标量 0.55 对不上
  (有效金属漆片份额少一半);rubber albedo 0.012 近黑与自家备注
  矛盾;silk aniso 0.6 低于配方丝档 0.85。

## 逐类表

### 自然 10

|类|判定|rough/metal/env/normal|瓣|F0生效|glTF|展现条件|问题/修复|
|---|---|---|---|---|---|---|---|
|sky 天空|✓|1/0/0/0|—|0.04|核心|自身即 env/—/全屏背景|非 PBR 声明类,不进材质账;glTF 走 unlit/环境图,不占材质位|
|grass 草地|△|0.95/0/0.35/0.9|sheen0.4/0.75 tl0.35|0.04|sheen|大块天光+地面反弹/侧逆光出透光/地面大面,近景须几何草簇|sheenRoughness 0.75 超 §158 可用带 0.35-0.6 且 sheen 剂量 0.4 是主瓣;sheen+translucency 双开背光份额未拆账 修复:sheenRoughness=0.6|
|ice 冰|△|0.32/0/1/0.55|trans0.45|0.018|transmission+volume+ior+specular|条纹/窗 env 出裂纹高光/侧光+背光透边/中景,大体积关 transmission|transmission 0.45 是薄冰档,默认值套整座冰山必假(备注已声明,靠使用者置 0);roughAmp 0.3 使粗糙图跨 0.02-0.62,霜/镜面同图打架 修复:transmission=按厚度分档:薄冰 0.45/冰山 0|
|snow 雪|△|0.85/0/0.55/0.35|sheen0.4/0.6|0.018|sheen+ior|蓝天 env+暖阳/低角度侧光出闪点/大面,曝光按雪面定|albedo 线性亮度 0.907 >0.9 物理带上沿;靠 tint 蓝灰凹部拉均值才不爆曝;粉体 EON sigma 未开,掠射不回升;闪点无 glint 瓣 修复:color=#e8f0f8,eonSigma=0.5-1(estimated)|
|water 水|△|0.08/0/1.25/0.8|trans0.85|0.0201|transmission+volume+ior+specular|天空梯度+太阳盘 env/掠射角看反射/大面用 Reflector,小水池才 transmission|roughness 0.08 低于 Filament 下限 0.089;transmission 0.85 大水面排序穿帮,默认应走反射资产 修复:roughness=0.089|
|leaf 叶片|△|0.55/0/0.5/0.6|cc0.3/0.5 sheen0.35/0.7 trans0.18 tl0.5|0.0278|clearcoat+sheen+transmission+volume+ior|天光 env/背光命门(透光)/叶簇占幅靠密度不靠单叶|clearcoat/base 粗糙比 1.10 <1.5:双层读不出(可读线 ~3);transmission 0.18+translucency 0.5+router 注入 diffuseTransmission 0.5 三路透光未拆账 修复:clearcoatRoughness=0.25,transmission=0|
|sand 沙|✓|0.93/0/0.4/0.7|—|0.04|核心|天光 env/低侧光出波纹/大面|粉体 EON 未开为已知缺口,干沙档其余在甜区|
|mud 泥|△|0.38/0/0.7/0.8|cc0.45/0.25|0.0278|clearcoat+ior|窗/条纹 env 反射水膜/掠射看积水/地面中景|水膜 clearcoatRoughness 0.25 太糙,水膜应近镜面 修复:clearcoatRoughness=0.08|
|stone 石|✓|0.88/0/0.45/1.1|—|0.04|核心|天光+地面反弹/侧光出层理/大面|normalScale 1.1 偏高但岩面可接受|
|wood 木|✓|0.72/0/0.4/0.8|—|0.04|核心|柔光窗 env/侧光顺纹/中景|上漆/清漆变体只有备注无 variant;各向异性未开,顺纹高光靠 tint|

### 建筑 12

|类|判定|rough/metal/env/normal|瓣|F0生效|glTF|展现条件|问题/修复|
|---|---|---|---|---|---|---|---|
|wall 墙面灰泥|✓|0.92/0/0.5/0.8|—|0.04|核心|漫射天光/侧光出麻面/大面背景|env 0.5 是相对压暗,统一 env 后须靠 albedo 本身|
|brick 砖墙|✓|0.9/0/0.5/1.2|—|0.04|核心|天光/侧光出缝深/大面|normalScale 1.2 缝深靠法线,近景穿帮|
|tile 瓦/瓷砖|△|0.68/0/0.7/1.5|—|0.04|核心|条纹 env(瓷砖档)/掠射看釉光/屋面大面/室内中景|normalScale 1.5 >1.2 且无坡度标定;normalScale 1.5 全表最高,无坡度标定,近景浮雕感;ceramicTile variant clearcoat 0.6/0.12 与 base 0.22 比值 1.83,釉面双层弱 修复:normalScale=1,variant.ceramicTile.clearcoatRoughness=0.06|
|concrete 混凝土|✓|0.94/0/0.45/1|—|0.04|核心|天光/侧光/大面|清水混凝土档只有备注|
|asphalt 沥青路面|✓|0.96/0/0.35/1.2|—|0.04|核心|天光/掠射看骨料闪点/大面|湿沥青档只有备注;albedo 0.027 在物理带内|
|marble 大理石|△|0.24/0/1/0.3|cc0.35/0.18|0.04|clearcoat|条纹 env 出抛光带/掠射/台面/柱中景|clearcoat/base 粗糙比 1.33 <1.5:双层读不出(可读线 ~3);clearcoat 0.35/0.18 与 base 0.24 比值 1.33,抛光双层读不出;SSS 半径未声明,背光台面死 修复:clearcoatRoughness=0.08|
|metal 金属|✓|0.32/1/1.25/0.25|aniso0.85|0.04|anisotropy|条纹/窗 env 必备,无形状 env 必灰塑料/英雄面转到眼与窗角平分/主体占幅|rough 0.32 拉丝档在甜区下沿;chrome variant 0.06 无 env 死黑;铜/金 F82 边缘色未开(增强项非缺陷);八种 F0 色表齐|
|rust 锈蚀金属|△|0.88/0.15/0.6/1.4|—|0.04|核心|窗 env,裸金属斑出高光、锈斑不出/侧光/中景|normalScale 1.4 >1.2 且无坡度标定;metalness 掩码均值 0.502:一半面积裸金属,对锈蚀件偏多;catalog 表格未标 masks,读表者以为 0.15 均匀中间值(§155 债一半是文档债) 修复:mask.metalnessMean=0.25-0.35(阈值上移),catalog=physical 列补 masks:metalness|
|glass 玻璃|△|0.05/0/1.6/0.1|cc1/0.05 trans1|0.04|clearcoat+transmission+volume+ior+specular|条纹 env 出倒影形状/背光看透射+侧光看反射/主体或窗面|roughness 0.05 低于 Filament 下限 0.089;clearcoatRoughness 0.05 >= base roughness 0.05:清漆比底还糙;clearcoat 1/0.05 与 base 0.05 同糙:第二份高光,transmission 已给界面反射,清漆冗余;roughness 0.05 低于下限 0.089;env 1.6 全表最高,统一光照下抢高光预算 修复:clearcoat=0,roughness=0.089,envTrim=1.25|
|plastic 塑料|△|0.38/0/0.8/0.3|cc0.25/0.4|0.04|clearcoat|柔光条 env/正面侧光/主体|clearcoatRoughness 0.4 >= base roughness 0.38:清漆比底还糙;clearcoatRoughness 0.4 比 base 0.38 还糙,清漆读作第二份塑料高光 修复:clearcoatRoughness=0.15|
|rubber 橡胶|△|0.95/0/0.4/0.8|—|0.04|核心|大块窗 env 勾轮廓/rim 光分离/中景|albedo 线性亮度 0.012 <0.02 物理带下沿;albedo 线性亮度 0.012 低于物理带下沿 0.02,备注说忌纯黑但数值就是近黑,形体靠 env 救 修复:color=#2e2e30|
|ceramic 陶瓷|✓|0.18/0/1.1/0.25|cc1/0.08|0.04|clearcoat+ior|条纹 env/掠射看釉面双高光/主体|白釉亮度税 -32%(§158):albedo 已 0.882,开 coat 变暗前先算账;比值 2.25 接近可读|

### 有机 10

|类|判定|rough/metal/env/normal|瓣|F0生效|glTF|展现条件|问题/修复|
|---|---|---|---|---|---|---|---|
|fabric 织物|△|0.92/0/0.35/0.6|sheen0.55/0.72|0.04|sheen|柔光窗/正面/侧光(sheen 背光熄火)/中景|sheenRoughness 0.72 超 §158 可用带 0.35-0.6 且 sheen 剂量 0.55 是主瓣;sheenRoughness 0.72 超可用带,sheen 主瓣太散;anisotropy 未开(配方亚麻 0.9/丝 0.85),织向高光缺 修复:sheenRoughness=0.55,anisotropy=0.5|
|skin 皮肤|△|0.55/0/0.5/0.35|sheen0.25/0.6|0.0167|sheen+volume+ior+specular|大柔光窗+暖 rim/侧光出 wrap 界线/脸部主体|thickness 0.6 无 transmission:three 侧死参数(SSS 近似声明);F0 双重折扣:ior 1.4 给 0.0278,specularIntensity 0.6 再乘到 0.0167,低于皮肤实测 ~0.028;thickness/attenuation 无 transmission 时在 three 是死参数,SSS 靠 sheen+备注 修复:specularIntensity=1|
|hair 毛发|✓|0.42/0/0.7/0.8|sheen0.8/0.35 aniso0.7|0.04|sheen+anisotropy|条纹 env 拉高光带/背侧光出 rim 带/主体|sheen 0.8+aniso 0.7 双瓣分工已声明;albedo 0.015 深发色靠 sheen 勾形,浅发色须同步改 sheenColor|
|fur 兽毛|△|0.85/0/0.4/1|sheen1/0.6|0.04|sheen|柔光窗/侧逆光出绒边/主体|sheen=1 贴天花板(§155 三类之一),掠射压没 base,剂量无上调余量 修复:sheen=0.85|
|leather 皮革|△|0.62/0/0.6/0.9|cc0.25/0.5 sheen0.15/0.7|0.04|clearcoat+sheen|窗 env/掠射看油光/中景|clearcoatRoughness 0.5 与 base 0.62 比值 1.24,油蜡层读不出 修复:clearcoatRoughness=0.3|
|paper 纸|✓|0.95/0/0.3/0.4|sheen0.15/0.8|0.04|sheen|漫射天光/正面光/中景|diffuseTransmission 未开,背光纸面死黑(增强项);sheen 0.15 低剂量粗糙度出带无碍|
|feather 羽毛|✓|0.6/0/0.6/0.7|sheen0.7/0.45 irid0.3|0.04|sheen+iridescence|窗 env/侧逆光出虹彩/主体|sheen 0.7/0.45 在可用带内,iridescence 0.3 剂量克制|
|bone 骨/角|△|0.5/0/0.5/0.5|cc0.15/0.6 sheen0.1/0.7|0.04|clearcoat+sheen|柔光窗/侧光/中景|clearcoatRoughness 0.6 >= base roughness 0.5:清漆比底还糙;clearcoat 0.15/0.6 比 base 0.5 还糙且剂量低,瓣开了等于没开 修复:clearcoatRoughness=0.3|
|shell 贝壳珍珠母|△|0.28/0/1.1/0.45|cc0.6/0.25 irid0.9|0.04|clearcoat+iridescence+ior+specular|条纹 env 必备/掠射扫虹彩/主体特写|clearcoat/base 粗糙比 1.12 <1.5:双层读不出(可读线 ~3);clearcoatRoughness 0.25 与 base 0.28 近同糙,珍珠母光泽层读不出;env<1 虹彩发灰,展现条件苛刻 修复:clearcoatRoughness=0.12|
|wax 蜡/玉石半透|△|0.38/0/0.7/0.25|cc0.3/0.4 sheen0.3/0.6|0.0337|clearcoat+sheen+volume+ior|暗背景+点光源/背光命门,厚度梯度出边芯比/主体|clearcoatRoughness 0.4 >= base roughness 0.38:清漆比底还糙;thickness 1.2 无 transmission:three 侧死参数(SSS 近似声明);clearcoatRoughness 0.4 比 base 0.38 还糙;thickness 1.2 无 transmission 是死参数,透光靠备注手动开 修复:clearcoatRoughness=0.2,transmission=蜡烛档 0.4-0.6 显式 variant|

### 扩展 12

|类|判定|rough/metal/env/normal|瓣|F0生效|glTF|展现条件|问题/修复|
|---|---|---|---|---|---|---|---|
|gem 宝石|✗|0.089/0/1.6/0.35|trans1|0.1724|transmission+volume+ior+specular+dispersion(值须换算:three 5→glTF 0.36)|高对比条纹 env,无 env 必黑/多点光出火彩/特写主体|F0 三口径打架:ior 2.42→0.1724,reflectance 0.95→0.1444,specularIntensity 1 乘性中性;reflectance 上限 1 也给不出 0.1724(Filament cap 0.16),宿主按 reflectance 走必错;dispersion=5 是 three 口径,glTF/Filament 口径钻石 0.36,直喂错一个量级;thickness 0.02 与 attenuationDistance 0.08 只配小宝石,大颗必假 修复:reflectance=删除(ior 为唯一源),dispersion=标注 three 口径,导出 glTF 换 0.36,thickness=按实物米制|
|carbonFiber 碳纤维|✓|0.38/0/1.1/0.7|cc1/0.12 aniso0.8|0.04|clearcoat+anisotropy+specular|条纹 env/掠射扫编织/主体|clearcoat 比值 3.17 全表唯二过 3 倍线;albedo 0.009 近黑靠清漆勾形,是碳纤维本色|
|carPaint 车漆|△|0.24/0.55/1.3/0.06|cc1/0.05|0.04|clearcoat+specular|窄条纹 env(§158 车漆梯度 strips 最高)/英雄面转到条纹反射角/主体|metalness 掩码均值 0.259 与标量 0.55 对不上:router 把标量抬到 1 后有效均值 0.259,金属漆片份额比声明少一半;env 1.3 抢高光预算,素色漆档只有备注 修复:metalness=标量改声明为掩码均值 0.26,或掩码阈值下移使均值≈0.55|
|eye 眼睛|△|0.12/0/0.9/0.2|cc1/0.05 trans0.18|0.0153|clearcoat+transmission+volume+ior+specular|窗 env 出角膜高光点/正面光/特写|F0 口径不一致:生效 0.0153 vs reflectance 目标 0.0243;F0 双重折扣:specularIntensity 0.6 按 4r^2 推导(假定 ior 1.5),但 ior 已设 1.38,生效 F0 0.0153 比 reflectance 目标 0.0243 低 37% 修复:specularIntensity=0.95|
|teeth 牙齿|△|0.28/0/0.8/0.3|cc0.6/0.18 trans0.12|0.0746|clearcoat+transmission+volume+ior+specular|柔光窗/正面光/特写|F0 口径不一致:生效 0.0746 vs reflectance 目标 0.0576;F0 双重计算:specularIntensity 1.4 按 4r^2 推导,ior 1.6 已给 0.0533,生效 0.0747 比目标 0.0576 高 30%,reflectance 0.6 本已贴 §158 带上沿 修复:specularIntensity=1.08|
|nail 指甲|△|0.22/0/0.8/0.3|cc0.8/0.12 trans0.18|0.027|clearcoat+transmission+volume+ior+specular|窗 env/掠射/特写|F0 双重折扣同 eye:生效 0.0270 比目标 0.0324 低 17% 修复:specularIntensity=0.96|
|fruitSkin 果皮|△|0.42/0/0.7/0.55|cc0.7/0.25 sheen0.2/0.6 tl0.25 dt0.35|0.04|clearcoat+sheen+specular|窗 env+暖背光/背光看透光边/主体|diffuseTransmission 0.35 与 translucency 0.25 双路背光未拆账;clearcoat 掩码均值 0.719×标量 0.7=0.50 有效剂量,声明值偏高 修复:translucency=与 diffuseTransmission 二选一拆账|
|oilFilm 油膜|△|0.089/0/1.4/0.15|irid1|0.0337|iridescence+ior+specular|条纹 env 出虹彩带/掠射/叠水面/湿地面|reflectance 0.5→F0 0.04 与 ior 1.45→0.0337 不一致,宿主按 reflectance 走高 19%;opacity 0.55+transparent 排序靠渲染层,材质本身救不了 修复:reflectance=0.46|
|soapBubble 肥皂泡|△|0.089/0/1.5/0.1|irid1|0.0201|iridescence+transmission+volume+ior+specular|条纹 env+暗背景/逆光看膜色/主体|reflectance 0.4→0.0256 与 ior 1.33→0.0201 不一致(高 27%);thickness 0.001 在 transmission=0 时是死参数 修复:reflectance=0.35,thickness=删除或注明宿主用|
|silk 丝绸|△|0.38/0/0.6/0.14|sheen1/0.35 aniso0.6|0.0324|sheen+anisotropy+specular|窄条纹 env/侧光扫缎面带/主体|sheen=1 贴天花板;anisotropy 0.6 低于配方丝档 0.85,缎面带不够窄;sheenRoughness 0.35 贴可用带下沿 修复:sheen=0.85,anisotropy=0.85,sheenRoughness=0.3|
|velvet 天鹅绒|✓|0.85/0/0.3/0.5|sheen1/0.55|0.0196|sheen+specular|柔光窗/正面/侧光,边缘泛光/主体|sheen=1 但底色暗(0.039)、色放 sheen 层,是教科书档,天花板剂量在此成立|
|denim 牛仔|✓|0.88/0/0.35/0.65|sheen0.4/0.7|0.0256|sheen+specular|漫射天光/侧光出斜纹/中景|F0 口径精确(spec=4r^2);sheenRoughness 0.7 出带但剂量 0.4 低,影响小|

## 修复清单(给协调者,按收益排序,均未回写)

1. gem:删 reflectance(ior 唯一源);dispersion 标注 three 口径,
   导出 glTF 换 0.36;thickness 按实物米制。
2. eye/teeth/nail/skin specularIntensity 改 0.95/1.08/0.96/1.0
   (消除 F0 双重折扣);soapBubble reflectance 0.4→0.35,
   oilFilm 0.5→0.46。
3. clearcoatRoughness 一批下调:plastic 0.4→0.15,bone 0.6→0.3,
   wax 0.4→0.2,leaf 0.5→0.25,shell 0.25→0.12,marble 0.18→0.08,
   leather 0.5→0.3,mud 0.25→0.08,glass clearcoat→0(冗余)。
4. env 统一:场景 env=1+类 trim 钳 [0.7,1.25](纯核 envTrim 给值),
   glass/gem 1.6→1.25,哑光类 0.3-0.5→0.7 起。
5. rust 掩码均值压到 0.25-0.35 且 catalog 补 masks 标注;
   carPaint 标量与掩码均值二选一对齐(0.26 或改掩码)。
6. rubber color #1c1c1e→#2e2e30;water/glass roughness→0.089;
   snow color→#e8f0f8;fur/silk sheen→0.85,silk aniso→0.85;
   grass/fabric sheenRoughness→0.6/0.55;tile normalScale→1.0。
7. 透光拆账:leaf 去 transmission 留 translucency+dt;fruitSkin
   dt 与 translucency 二选一;skin/wax thickness 死参数改显式
   SSS variant 声明。

## 边界

参数审计不是画面验收:甜区判定来自 §158 软件探针与物理语义,
未实渲 44 类、未独立盲评、真 GPU UNVERIFIED。glTF 扩展状态按
2026-12-26 Khronos registry(diffuse_transmission 为 Release
Candidate)。对比图由协调者汇总,本规格给逐类量测与展现条件。

## 8. 路由行

| PBR 44 类材质逐类审计/参数甜区/clearcoat 同糙/F0 三口径/glTF lossy/env 逐类债 | spec/pbr-materials-44-mechanisms.md(PARTIAL) | detail/pbr-materials-44 |
