# 材质目录：44 类物品-材质匹配（引擎无关参数表）

物品先归类再上材质：按物品名/题材词匹配类别（长词优先，无命中不猜），
再按本表参数在目标引擎建 PBR 材质。参数语义与引擎无关：
基色 sRGB、rough/metal/env(IBL 强度倍率)/normal(法线强度) 为标量，
physical 扩展对应各引擎物理材质同名属性（transmission/sheen/clearcoat/ior…，
无此属性的引擎忽略该列、靠基色+rough 近似）。
height/tint 程序化场（微观结构：冰裂纹/砖缝/织物经纬…）为周期 1 可平铺纯函数，
同源派生 baseColor/normal/roughness/AO 四图，规格见 spec/render-systems.md §5；
参考实现 adapters/threejs/materials/（nature/built/organic/extended + material-router）。BRDF 基准=Filament 模型族（GGX D + Smith GGX height-correlated V + Schlick F + Lambert diffuse；clearcoat GGX+Kelemen V；aniso GGX；sheen Charlie+Neubelt V；subsurface wrap），纯核 detail/filament-brdf 可逐瓣求值与白炉积分，规格 spec/material-extensions.md §9。perceptualRoughness 下限 0.089（Filament），reflectance→f0=0.16r²。
约定：tint 为绝对色不乘 color；tile 类有瓷砖 variant、metal 有八种 F0 色表
（spec/render-systems.md §2）。坑：噪声 fbm 值域须归一到 [0,1] 再派生；
grass 叶条纹只进 height 不进 tint 防地面摩尔纹；冰大体积关 transmission；
玻璃窗 transmission 降档防洗白。路由验证见 tests/material-router.test.mjs（断言数运行得数，不在此存放）。玻璃 env 本表 1.6 为建筑窗/幕墙档,分场景口径见 spec/render-systems.md §2/§3。tile 米制标定见 material-router `TILE_METERS`（44 类全覆盖，surfaceMeters 反推 repeat，禁止猜 repeat）。

**逐件强制引用（改进1，2026-12-20）**：hero/support 件与占幅 ≥2% 的件必须在 declare 逐件声明 materialClass（本表 44 类之一，无命中不猜、custom 带标定来源）+ calibrationRef（指回本表/router/recipes）+ surfaceMeters + 三图（base/normal/rough），参数须落在由本表类参数与场景因子推导的起始带内（公式与门判据 spec/material-recipes.md §7，机械检查 tools/material-floor-gate.mjs 直接 import router CATALOG 核对本表数值，不复制防双源）。路线 E 真实 PBR 默认启用条件同 §7.1。

### 自然 10 类

|类|中文|基色|rough|metal|env|normal|roughBase/Amp/Mode|physical扩展|匹配词|失败模式/备注|
|---|---|---|---|---|---|---|---|---|---|---|
|sky|天空|#7fb2dd|1|0|0|0|1/0/cavity-rough|—|天空 天幕 蓝天 晴空 云 云层 地平线 sky cloud clouds horizon atmosphere|非PBR:用 BackSide 球/盒 + tint 生成 equirect 贴图或走 skybox 资产（gradient-sky 极简档）;v=仰角不平铺;太阳盘是方向量不在此(着色器加),夜空/晚霞需另换渐变端点。|
|grass|草地|#547038|0.95|0|0.35|0.9|0.95/0.08/cavity-rough|sheen=0.4 sheenColor=#aec97e sheenRoughness=0.75 side=double translucency=0.35|草地 草坪 草原 草丛 青草 绿地 牧场 grass lawn meadow turf pasture|远景地面用此贴图即可;近景草叶须几何/alpha 草簇(systems/grass-system 大面积/forms/grass-clump 近景簇;旧 grass-tuft 已退役 archive/),纯贴图近看是绿地毯;颜色务必去饱和;tint 含叶向 streak,纯地面可 side=front 省填充。|
|ice|冰|#8fc3d8|0.32|0|1|0.55|0.32/0.3/cavity-rough|transmission=0.45 thickness=1.2 ior=1.31 attenuationColor=#9fd4e8 attenuationDistance=1.8 specularIntensity=1|冰 冰山 冰面 冰湖 冰川 冰块 冰柱 结冰 ice iceberg glacier frozen lake icicle|薄冰/冰块用 transmission;整座冰山不透明,须把 transmission 置0 靠 tint 冰蓝+裂纹白,否则透射pass又贵又假;裂纹凹处更糙(霜)。|
|snow|雪|#f0f5fa|0.85|0|0.55|0.35|0.85/0.1/cavity-rough|sheen=0.4 sheenColor=#dcecf8 sheenRoughness=0.6 ior=1.31|雪 雪地 雪原 积雪 雪山 雪堆 snow snowfield snowdrift snowy|闪烁靠微法线+env 反射,tint 闪点只是辅助;纯白 color 会爆曝,留蓝灰凹部;脚印/车辙是几何或 decal,非此贴图。|
|water|水|#14505e|0.08|0|1.25|0.8|0.08/0.07/cavity-smooth|transmission=0.85 thickness=0.6 ior=1.33 attenuationColor=#2e7d8c attenuationDistance=2.5 specularIntensity=1|水 水面 湖面 海面 海洋 河流 池塘 水池 water lake ocean sea river pond pool|F0≈0.02 全靠 env/反射:大水面优先 Reflector 资产+本 height 作法线滚动;transmission 适合小水池/杯水,大面积透射排序易穿帮;波峰泡沫需另加 mask。|
|leaf|叶片|#4a7a34|0.55|0|0.5|0.6|0.55/0.18/cavity-rough|clearcoat=0.3 clearcoatRoughness=0.5 sheen=0.35 sheenColor=#a8c686 sheenRoughness=0.7 transmission=0.18 thickness=0.03 ior=1.4 attenuation=#5d8f3a/0.12 side=double translucency=0.5|叶片 树叶 叶子 叶面 绿叶 树冠 灌木 leaf leaves foliage canopy bush|这是叶面/树冠表面微纹理,单叶轮廓靠几何+alphaMap;背光透光=双面+transmission小量+绿attenuation+sheen,全透射会变玻璃叶;蜡质层给 clearcoat 半光泽。|
|sand|沙|#d9bd8f|0.93|0|0.4|0.7|0.93/0.06/cavity-rough|—|沙 沙滩 沙漠 沙丘 沙地 海滩 sand beach desert dune|干沙默认;湿沙(近水线)把 roughBase 降到~.45 且改 cavity-smooth、tint 整体压暗 30%;沙丘大形靠几何,此贴图只管波纹与粒。|
|mud|泥|#4a3524|0.38|0|0.7|0.8|0.38/0.28/cavity-smooth|clearcoat=0.45 clearcoatRoughness=0.25 ior=1.4|泥 泥土 泥地 泥浆 沼泽 湿地 土壤 mud soil swamp wetland dirt|湿泥默认:水膜 clearcoat+凹处积水更滑;干裂泥把 roughness/roughBase 升到~.95、去 clearcoat、放大 height 裂纹权重;泥色别太饱和。|
|stone|石|#7a766c|0.88|0|0.45|1.1|0.88/0.12/cavity-rough|—|石 石头 岩石 岩壁 石块 山岩 峭壁 礁石 stone rock cliff boulder crag|大形棱角靠几何/位移,此贴图管沉积层理台阶(6层/tile≈0.5m/层,v须对齐世界竖直)/节理裂纹/棱脊;湿岩/瀑布边改 cavity-smooth 且 roughBase~.5;苔绿只在低洼,全绿即假。|
|wood|木|#9a6b3f|0.72|0|0.4|0.8|0.72/0.15/cavity-rough|—|木 木头 木材 树干 木板 原木 树桩 木纹 wood timber trunk plank log stump|锯材/原木侧面默认(u=长轴);树皮另用 HEIGHT.bark,年轮横截面(树桩顶)需径向纹不在此;上漆木加 clearcoat.6 且 roughBase~.35。|

### 建筑 12 类

|类|中文|基色|rough|metal|env|normal|roughBase/Amp/Mode|physical扩展|匹配词|失败模式/备注|
|---|---|---|---|---|---|---|---|---|---|---|
|wall|墙面灰泥|#e8e2d4|0.92|0|0.5|0.8|0.92/0.16/cavity-rough|—|墙面 墙壁 灰泥 抹灰 粉墙 外墙 内墙 wall plaster stucco facade|漫反射墙面,忌高envMapIntensity(会显塑料感);1周期≈2–4m墙面,repeat过大麻点变巨坑。|
|brick|砖墙|#9a5540|0.9|0|0.5|1.2|0.9/0.14/cavity-rough|—|砖 砖墙 红砖 青砖 砌体 围墙 烟囱 brick masonry chimney|1周期=4×8块砖≈1m×1m(砖长24cm口径);青砖把tint砖基色换[.32,.34,.38]系。缝深靠normalScale别靠几何。|
|tile|瓦/瓷砖|#9a5a44|0.68|0|0.7|1.5|0.68/0.14/cavity-rough|—|瓦 瓦片 屋顶 房顶 青瓦 陶瓦 瓷砖 地砖 墙砖 浴室 厨房 roof tile tile roof ceramic tile floor tile|默认陶瓦屋顶;室内瓷砖/地砖用variants.ceramicTile覆盖height/tint/rough*/physical,其余字段共用。|
|concrete|混凝土|#9b9b97|0.94|0|0.45|1|0.94/0.14/cavity-rough|—|混凝土 水泥 水泥墙 地面 桥墩 柱子 台阶 concrete cement pillar sidewalk|1周期≈2–3m;清水混凝土减麻面坑深(height坑项×.4)、roughness.8。忌纯灰标量,会像塑料。|
|asphalt|沥青路面|#2e2e30|0.96|0|0.35|1.2|0.96/0.1/cavity-rough|—|沥青 路面 马路 公路 柏油 停车场 跑道 asphalt road pavement tarmac|1周期≈2m路面;湿沥青roughness降.35+roughMode cavity-smooth+envMapIntensity.9,别改tint。|
|marble|大理石|#dedbd6|0.24|0|1|0.3|0.24/0.08/cavity-rough|clearcoat=0.35 clearcoatRoughness=0.18|大理石 石材 台面 地砖 柱子 雕像 marble countertop stone slab|抛光面靠低roughness+envMap,normalScale压低;1周期≈1.5m板材,脉纹走向随seed变。黑金花等换底/脉两色。|
|metal|金属|#b8bcc2|0.32|1|1.25|0.25|0.32/0.1/cavity-rough|anisotropy=0.85（拉丝，2026-12-22 接线）|金属 钢 铁 不锈钢 铝 铜 黄铜 金 银 铬 刀 锅 扶手 管道 metal steel iron aluminum copper brass gold chrome pipe|拉丝方向沿u,竖向拉丝转UV或交换u/v;镜面件(chrome)normalScale降.05否则拉丝变磨砂。anisotropy 方向须与拉丝纹对齐（切线约定见 material-extensions §1）。|
|rust|锈蚀金属|#7a4a30|0.88|0.15|0.6|1.4|0.88/0.18/cavity-rough|—|锈 生锈 铁锈 锈铁 废铁 铁门 集装箱 rust rusty corroded iron gate|1周期≈1m铁板;全锈把rustMask阈值降(.25,.45)或seed挑大斑。锈色忌纯橙,须含深褐/黑斑。|
|glass|玻璃|#f2f7f7|0.05|0|1.6|0.1|0.05/0.03/cavity-smooth|transmission=1 thickness=0.4 ior=1.5 clearcoat=1 clearcoatRoughness=0.05 specularIntensity=1 attenuationColor=#cfe8e4 attenuationDistance=2.5|玻璃 窗户 窗 镜子 杯子 瓶子 幕墙 鱼缸 glass window mirror bottle cup|真透射靠transmission+thickness+ior1.5,勿用opacity冒充(无折射/无厚度衰减);磨砂玻璃roughness.45。|
|plastic|塑料|#d4d9de|0.38|0|0.8|0.3|0.38/0.08/cavity-rough|clearcoat=0.25 clearcoatRoughness=0.4|塑料 外壳 玩具 椅子 桶 盒子 机身 plastic toy casing bucket|彩色塑料换color/tint基色即可;亮面ABS roughness.22+clearcoat.5,哑光PP roughness.55+clearcoat0。|
|rubber|橡胶|#1c1c1e|0.95|0|0.4|0.8|0.95/0.06/cavity-rough|—|橡胶 轮胎 鞋底 密封圈 手柄 垫子 rubber tire tyre sole grip|黑但忌纯黑(丢形体);轮胎胎纹是几何/专用法线图案,本条只给橡胶本体细粒,勿指望它出胎纹。|
|ceramic|陶瓷|#f4f1ec|0.18|0|1.1|0.25|0.18/0.06/cavity-smooth|clearcoat=1 clearcoatRoughness=0.08 ior=1.5|陶瓷 瓷器 碗 盘子 杯子 花瓶 马桶 洗手盆 ceramic porcelain vase bowl plate|釉面=低roughness+clearcoat1双层高光;素烧陶(无釉)roughness.85+clearcoat0+normalScale.7。|

### 有机 10 类

|类|中文|基色|rough|metal|env|normal|roughBase/Amp/Mode|physical扩展|匹配词|失败模式/备注|
|---|---|---|---|---|---|---|---|---|---|---|
|fabric|织物|#9a8f82|0.92|0|0.35|0.6|0.92/0.12/cavity-rough|sheen=0.55 sheenRoughness=0.72 sheenColor=#fff2e0 saturationGuard=on|织物 布料 衣服 窗帘 床单 沙发 地毯 棉麻 帐篷 帆布 fabric cloth linen cotton curtain shirt upholstery textile tent canvas|sheen 掠射光泽;40根/周期;帐篷用variant tent(面板缝+双针明线,tileMeters 0.9m/幅,织纹120根保丝径);高饱和色饱和保护防洗色(opts.saturationGuard=false关)|
|skin|皮肤|#c68863|0.55|0|0.5|0.35|0.55/0.18/cavity-smooth|sheen=0.25 sheenRoughness=0.6 sheenColor=#ffd9c0 thickness=0.6 attenuationColor=#d96a4a attenuationDistance=0.8 ior=1.4 specularIntensity=0.6|皮肤 脸 手 身体 人物 skin face hand body flesh|SSS 近似:thickness/attenuation 仅 transmission>0 时生效,默认靠 sheen+暖色偏;开 transmission .15~.3 须自担透光伪影。color 为中间肤色,按角色改|
|hair|毛发|#2b1d16|0.42|0|0.7|0.8|0.42/0.2/cavity-rough|sheen=0.8 sheenRoughness=0.35 sheenColor=#c9a17a anisotropy=0.7|头发 毛发 发丝 发型 hair hairstyle strand|丝缕沿 +v;真各向异性高光靠 anisotropy(切线方向须与丝缕对齐),sheen 兜底掠射光泽|
|fur|兽毛|#7a5a3d|0.85|0|0.4|1|0.85/0.15/cavity-rough|sheen=1 sheenRoughness=0.6 sheenColor=#e8d0a8|兽毛 皮毛 猫 狗 动物 绒毛 fur animal cat dog pelt|簇状而非单丝;长毛轮廓仍靠几何/shell 层,法线只骗表面|
|leather|皮革|#6e4526|0.62|0|0.6|0.9|0.62/0.22/cavity-rough|clearcoat=0.25 clearcoatRoughness=0.5 sheen=0.15 sheenRoughness=0.7 sheenColor=#d9b48c|皮革 皮包 皮鞋 皮衣 沙发皮 leather bag shoe jacket hide|clearcoat .25 油蜡面;做旧加大 roughAmp 与裂纹深度,漆皮 clearcoat→.8/roughness→.35|
|paper|纸|#f2ead8|0.95|0|0.3|0.4|0.95/0.08/cavity-rough|sheen=0.15 sheenRoughness=0.8 sheenColor=#ffffff|纸 书页 纸张 信纸 卡纸 paper page book sheet card|印刷面文字/图案另叠 map,tint 只做纸基;宣纸/和纸加大纤维条纹振幅|
|feather|羽毛|#d8d3c8|0.6|0|0.6|0.7|0.6/0.18/cavity-rough|sheen=0.7 sheenRoughness=0.45 sheenColor=#dfe8ff iridescence=0.3 iridescenceIOR=1.3 iridescenceThicknessRange=100,350|羽毛 羽翼 鸟 翅膀 feather wing bird plume|单根羽毛贴图:羽轴沿 v 在 u 接缝处,repeat 须 [1,n];孔雀/蜂鸟虹彩 iridescence→.8|
|bone|骨/角|#e6dcc4|0.5|0|0.5|0.5|0.5/0.2/cavity-rough|clearcoat=0.15 clearcoatRoughness=0.6 sheen=0.1 sheenRoughness=0.7 sheenColor=#fff6e0|骨 骨头 角 象牙 鹿角 bone horn ivory antler skull|象牙/抛光骨 roughness→.32、clearcoat→.35;牛角环纹另加 sin(v·TAU·12) 项并把 color 调深棕|
|shell|贝壳珍珠母|#f0e6da|0.28|0|1.1|0.45|0.28/0.14/cavity-smooth|iridescence=0.9 iridescenceIOR=1.35 iridescenceThicknessRange=120,480 clearcoat=0.6 clearcoatRoughness=0.25 ior=1.5 specularIntensity=1|贝壳 珍珠 珍珠母 螺壳 shell pearl nacre mother of pearl|虹彩靠 iridescence 薄膜(three r137+),tint 层色只是兜底;envMapIntensity 须≥1 才出彩,无环境图则发灰|
|wax|蜡/玉石半透|#e8d9b0|0.38|0|0.7|0.25|0.38/0.12/cavity-smooth|thickness=1.2 attenuationColor=#e8a860 attenuationDistance=1.5 ior=1.45 clearcoat=0.3 clearcoatRoughness=0.4 sheen=0.3 sheenRoughness=0.6 sheenColor=#ffe8c0|蜡 蜡烛 玉 玉石 翡翠 半透 wax candle jade translucent|同 skin:thickness 须 transmission>0 才生效,蜡烛透光 transmission .4~.6+粗糙;玉石 color→青绿、attenuationColor→深绿、roughness→.25|


### 扩展 12 类（2026-12-22 PBR 全覆盖补齐，extended.js）

tint 模式逐类声明（absolute=绝对色 / multiply=乘子，见 extended.js 条目 tintMode）；
physical 含 Filament 档字段 reflectance/diffuseTransmission/subsurfaceColor 时，
three 侧存 userData.physicalExtras 供宿主消费、等效字段（ior/specularIntensity）同步给出。
掩码图（masks 列）：router 生成对应 *Map（metalness/clearcoat/clearcoatRoughness/
sheenRoughness/specularIntensity/transmission/thickness/iridescence/anisotropy），
opts.masks 可覆盖、null 禁用，实际清单记 userData.masksApplied。
分层风化（积尘/积雪/湿润/氧化）走 layeredWeathering 纯函数+weatherMaskFields，
优先级氧化→湿润→积尘→积雪，积雪由 upFacing 门控。SSS 五预设 SSS_PRESETS
（skin/wax/jade/marble/fruit：剖面半径 RGB mm、wrap、thickness、attenuation）
为 wrap 档近似、非真 BSSRDF，剖面半径供宿主 SSS pass。
叶/草/果皮 translucency 由 router 注入背光透射项执行（锚点缺失明报未注入）。

|类|中文|基色|rough|metal|env|normal|roughBase/Amp/Mode|physical扩展|匹配词|失败模式/备注|
|---|---|---|---|---|---|---|---|---|---|---|
|gem|宝石|#bfd9e8|0.089|0|1.6|0.35|0.089/0.04/cavity-smooth|transmission=1 thickness=0.02 ior=2.42 dispersion=5 attenuationColor=#9fd0e8 attenuationDistance=0.08 specularIntensity=1 specularColor=#ffffff reflectance=0.95|宝石 钻石 红宝石 蓝宝石 祖母绿 水晶 珠宝 gem gemstone diamond ruby sapphire emerald crystal jewel|默认浅蓝钻石档(ior2.42/dispersion火彩);红蓝宝石 ior→1.77、attenuationColor 换深红/深蓝、tint 整体染色。刻面大形靠几何 flatShading,此图只管微面;无 env 时宝石必黑,先保证环境贴图。|
|carbonFiber|碳纤维|#17181a|0.38|0|1.1|0.7|0.38/0.14/cavity-rough|clearcoat=1 clearcoatRoughness=0.12 anisotropy=0.8 specularIntensity=1 reflectance=0.5|碳纤维 碳纤 碳板 carbon fiber carbon fibre carbon|1周期=8束≈12cm(束宽15mm);哑光碳把 clearcoat→.25、roughness→.55。编织方向感靠 tint 经/纬明暗差+anisotropy,UV 须与铺层方向对齐。|
|carPaint|车漆|#8a1420|0.24|0.55|1.3|0.06|0.24/0.06/cavity-smooth|clearcoat=1 clearcoatRoughness=0.05 specularIntensity=1 specularColor=#ffffff reflectance=0.5 masks:metalness,clearcoatRoughness|车漆 汽车漆 金属漆 珠光漆 车身 car paint automotive paint metallic paint|金属漆默认:漆片掩码同源驱动 tint 闪点/metalnessMap/clearcoatRoughnessMap(图乘标量);素色漆把 masks 去掉、metalness→0。橘皮纹靠 normalScale 微调,别拉高。|
|eye|眼睛|#f0ede8|0.12|0|0.9|0.2|0.12/0.05/cavity-smooth|clearcoat=1 clearcoatRoughness=0.05 ior=1.38 transmission=0.18 thickness=0.01 attenuationColor=#e8d8c8 attenuationDistance=0.05 specularIntensity=0.6 specularColor=#ffffff reflectance=0.39|眼睛 眼球 巩膜 虹膜 瞳孔 eye eyeball sclera iris cornea|reflectance .39(F0≈.024,泪膜/角膜档),clearcoat=泪膜湿润高光;虹膜色/瞳孔靠几何分区或专属贴图,本类只给巩膜表面。干眼/充血加大血管权重。|
|teeth|牙齿|#f2ead6|0.28|0|0.8|0.3|0.28/0.1/cavity-smooth|clearcoat=0.6 clearcoatRoughness=0.18 transmission=0.12 thickness=0.008 attenuationColor=#e8c898 attenuationDistance=0.03 ior=1.6 specularIntensity=1.4 specularColor=#ffffff reflectance=0.6 subsurfaceColor=#f5e3c0 masks:transmission|牙齿 牙 门牙 臼齿 tooth teeth enamel molar|reflectance .6(F0≈.058,釉质档;three specularIntensity 1.4 等效);切端更透靠 transmissionMap 条带。黄牙把 color 往 0xe3d3a8 移,别只压 tint。|
|nail|指甲|#e8b8ae|0.22|0|0.8|0.3|0.22/0.08/cavity-smooth|clearcoat=0.8 clearcoatRoughness=0.12 transmission=0.18 thickness=0.0015 attenuationColor=#e89a8a attenuationDistance=0.01 ior=1.45 specularIntensity=0.8 reflectance=0.45 subsurfaceColor=#f0b8a8 masks:transmission|指甲 甲面 nail fingernail toenail|涂甲油把 clearcoat→1、color 换甲油色、transmission→0;裸甲靠 transmission+粉 attenuation 出甲床血色。|
|fruitSkin|果皮|#b8321e|0.42|0|0.7|0.55|0.42/0.16/cavity-smooth|clearcoat=0.7 clearcoatRoughness=0.25 sheen=0.2 sheenRoughness=0.6 sheenColor=#ffe0c0 specularIntensity=1 reflectance=0.5 diffuseTransmission=0.35 diffuseTransmissionColor=#d94f30 subsurfaceColor=#e86a3a masks:clearcoat|果皮 苹果 橙子 柠檬 水果 fruit skin apple orange lemon peel fruit|默认红苹果档;柑橘加大油胞 pit 权重与 normalScale、color 换橙;打蜡果 clearcoat→.9。背光透光由 translucency 注入项执行,SSS 预设见 SSS_PRESETS.fruit。|
|oilFilm|油膜|#14161c|0.089|0|1.4|0.15|0.089/0.03/cavity-smooth|iridescence=1 iridescenceIOR=1.3 iridescenceThicknessRange=100-800 transparent=true opacity=0.55 ior=1.45 specularIntensity=1 specularColor=#ffffff reflectance=0.5 masks:iridescence|油膜 油污 油彩 oil film oil slick oil sheen|虹彩靠 iridescence 薄膜(厚度 100–800nm 条带),tint 彩带只是无 env 时兜底;须叠在水/湿地面之上,opacity 按覆盖度调,排序问题靠渲染顺序而非改材质。|
|soapBubble|肥皂泡|#eef4f8|0.089|0|1.5|0.1|0.089/0.02/cavity-smooth|iridescence=1 iridescenceIOR=1.33 iridescenceThicknessRange=100-600 transparent=true opacity=0.28 transmission=0 thickness=0.001 ior=1.33 specularIntensity=1 specularColor=#ffffff reflectance=0.4 depthWrite=false masks:iridescence|肥皂泡 泡泡 气泡 soap bubble bubble|泡面靠 env 反射+虹彩条带,opacity .28 是起始档;膜厚不均靠 iridescenceThicknessRange 与掩码条带同源。depthWrite 关,多泡叠加仍可能排序穿帮,属渲染层问题。|
|silk|丝绸|#d8c8e8|0.38|0|0.6|0.14|0.38/0.08/cavity-rough|sheen=1 sheenRoughness=0.35 sheenColor=#fff4e0 anisotropy=0.6 specularIntensity=0.81 reflectance=0.45|丝绸 绸缎 缎面 真丝 silk satin|缎面光泽=sheen1+低 sheenRoughness+anisotropy,织向须对齐 UV;绉纱把 roughness→.7、sheenRoughness→.55。高饱和染色 saturationGuard 防 sheen 洗色。|
|velvet|天鹅绒|#6e1423|0.85|0|0.3|0.5|0.85/0.1/cavity-rough|sheen=1 sheenRoughness=0.55 sheenColor=#d98a9a specularIntensity=0.49 reflectance=0.35|天鹅绒 丝绒 绒布 velvet velour|绒感全靠 sheen Charlie 掠射项:正面深、边缘泛光,sheenColor 须比 color 浅一档同色系;换色时同步换 sheenColor。高饱和染色 saturationGuard 默认开。|
|denim|牛仔|#2e4a72|0.88|0|0.35|0.65|0.88/0.1/cavity-rough|sheen=0.4 sheenRoughness=0.7 sheenColor=#bfd0e8 specularIntensity=0.64 reflectance=0.4|牛仔 牛仔裤 丹宁 denim jeans|斜纹肋对角 45°(u+v 同频),纬纱白点靠 tint 肋顶提亮;水洗做旧把 color 往浅蓝移+加大 tint 斑驳。缝线/铆钉是几何与贴图叠加,不在此类。|

### 覆盖账（2026-12-22）

44 类目录 + 扩展瓣（clearcoat/aniso/sheen Charlie/虹彩薄膜/wrap SSS/毛发双带，
sheen/clearcoat 分账走方向反照率 LUT 双程衰减，2026-12-22 深挖：
44 类极端 NoV 0.02–1 逐类 furnace 全 ≤0.940；无 ior 类 specularIntensity=4·reflectance²）
+ 掩码图驱动 + 分层风化 + specularColor 染色 f0 + diffuseTransmission 声明
= 常用 PBR 材质类全覆盖（目录口径）。诚实边界：SSS 为 wrap 近似非真 BSSRDF
剖面卷积；单次散射 GGX 高粗糙丢能、多重散射补偿靠宿主 IBL/DFG；
程序化贴图非扫描级资产，hero 件仍走路线 E；真实 GPU 帧时 UNVERIFIED。
