# 光影/材质专项（历史基线 2026-12-14：光色 2.6、材质 2.2，目标九成；当前定数见 spec/theory-and-evidence.md 台账）

> 历史证据件：本文件保留 2026-12-14–16 机制实证原文；**光影数值以 spec/color-and-light.md 为唯一源**（2026-12-17 单点化，裁决登记见其 §10），本文件旧数值只作历史对照不作起始值。独有保留：首帧占幅/UI 占比（下）与全部实证增量，本文件为其源。

## 光/材质/首帧（起始档已单点化，只留指针与独有项）
- 布光三点/色温两式/曝光与近黑近白门/反射与粗糙分档/bloom 联动：见 spec/color-and-light.md §2.5/§2.2/§3.6/§6.4/§6.8（旧近黑 ≤35%、粗糙粗档 <0.4/>0.8 已作废，裁决见其 §10）。
- 材质纪律（禁平涂大面/形体三层/密度梯度/发光面）原理见 color-and-light §0.4/§8 与 spec/render-systems.md §5；配方级数值见 spec/material-recipes.md（源）。
- 首帧独有起始档（本文件为源）：主体占比一般题 40–80%、封面/hero 题 70–85% 起（下文实证）、视觉锚在三分点附近、UI 占比≤15%、面板不遮主体；截图五维自评任一维<2.5 必须迭代一轮再交付。

## 材质形体（2026-12-14 实测 +0.67）
- 几何位移出次级形（竹节凸环与纹理对齐）、独立实例件替代贴图平带（石板倒角+逐块色差倾斜）
- 密度梯度：前景细节件近密远疏（叶卡1750、石块草丛实例化）
- 分层水体：宽暗/主/窄亮三层水帘+泡沫盘，禁止单白帘
- 顶点色坡面分光+脊线高光；纹理×实例色双重相乘是饱和塑料感根源，纹理先去饱和
- 有机形体（叶簇/生物）仍卡2.5-3.0，需形体工时

## showcase20 R6–R10 机制增量（2026-12-16，versus5 五题重做，均 3.80 vs skill 2.8–3.8 / Astra 4.4–4.8）
- 通用第一杠杆=构图夺权：Astra 封面主角占幅 70–100%、UI≈0；skill 版 UI 面板+小主体是系统性失分。重做时 UI 压到一行 caption、主角贴边裁切（mouthful 键帽行+怪兽满幅、armonica 大碗出画、abyss 水母占高 85%），五题 hook/构图普遍 3→4。先定主角占幅再谈材质。
- R6 形体（mouthful 3.4→3.8）：同组角色靠 lathe 轮廓剖面分型（column/pear/blob/tall 四剖面）而非缩放同模；毛线=去饱和竖向波浪股线 canvas 纹理×角色色+bump，头发=instanced 锥股（150–260/只）方向场区分发型（冲天/刘海/长垂/卷发 torus 环）；眼睛不对称大小+错位、嘴型分型（O 唇 torus/咧嘴 shape+牙+舌）是形体分而非装饰。
- R7 光色（abyss 2.8→3.8）：半透明生物不用物理 transmission，用 fresnel shader：alpha=.30+fres*.8、粉 rim=pow(fres,3)、肋纹 sin(uv.x*28π) 高光、内脏 emissive 半透明团块（opacity≤.45，过实即气球感）；光柱=additive 斜 quad（sin 边缘衰减×pow(uv.y) 纵衰），背景 shader 左上青光晕+深蓝对角渐变定色温叙事。
- R8 材质（moon-garden 材质 3→4）：金=metalness1+roughness.22–.38+手绘 equirect 环境贴图（深蓝底+暖光斑+月光晕）喂 scene.environment，无 env 的金属必死黑；湿地面=metalness.55/roughness.14 同 env 反射；月面=canvas 陨石坑（径向渐变+亮弧边）+maria 暗斑+bump；齿轮/环仪加铆钉珠、宝石毂、包边 torus 三级细节，材质分来自 env 反射层次+次级件密度。
- R9 光色（glass-armonica 3.4→3.8）：虹彩玻璃=fresnel 驱动 hue 旋转（hue=.58+fres*.38，限定紫-青-金区间，全色环必俗绿）+flute 肋纹高光+双光源 specular streak；桌面倒影=克隆翻转（scale.y=-1）+桌面半透明 .62 让倒影透出，焦散光池=additive 同心环 shader（alpha≤.26，过强成靶心）。
- R10 材质（the-bell-pond 3.0→3.8）：焦散水面=迭代 caustic shader 必须 clamp（min(ca,1.1)）否则全屏漂白；水下鹅卵石床 canvas 纹理与水面 alpha 是权衡（alpha.86 焦散可读但石床丢失，.62 石床可见但发灰）；莲花瓣=shape 几何顶点杯弯（z=-|x|*.55+tip curl）+三层倾角+emissive 花心；荷叶径向脉纹理+水滴 physical 小球；樱花簇 instanced icosahedron 逐实例 HSL（L .60–.76，.72+ 必洗白成石头）。
- 截图纪律：SwiftShader 下 DPR=1、阴影图≤1024，否则 screenshot 60s 超时；file:// 模块 CORS 拦截，须 http 服务跑 shot-harness/shot.mjs。五题仍距 Astra .6–1.0，残差在有机形体密度（口腕带/花瓣/棕榈叶仍片状）与封面级后期，非光色材质机制缺失。

## 统一对比最弱4题打磨机制（2026-12-16，pelican-funicular/cavaliers/abyss/planet，材质 3.0–3.5 为全表最低档）
- 诊断先行：四题材质低分根因不是缺纹理，而是①主体占幅/机位错（cavaliers 车狗太小、planet 半暗空、abyss UI 盒子压主体）②大面平涂（锥松/白团水母/平绿大陆）③光色无纵深（饱和蓝天、洗白夕阳、亮青平涂）。打磨顺序固定：构图夺权（hero 占高 70–85%、UI 压一行 caption）→ 形体次级层 → 材质三件套 → 光色纵深；顺序反了材质分不涨。
- 材质三件套（每类 hero 表面）：多尺度 canvas 纹理（大斑+中纹+细噪，纹理先去饱和再乘色）+ 同图 bump + roughness 分档（清漆/铬/玻璃 <0.3、哑光 >0.8）；单有 map 无 bump 在截图尺度读作平涂。羽 scallop 行列、针织 V 纹、毛股线、沥青骨料、皮革缝线均为此式。
- env 按材质给，不给全场：手绘 equirect（天空渐变+太阳斑+条形高光）只挂 paint/chrome/glass/ocean 的 material.envMap；scene.environment 全场 PMREM 在 SwiftShader 下编译+采样成本 prohibitive 且洗平哑光面。金属/清漆无 env 必死黑（R17 机制的成本修正版）。
- 形体次级层替代单锥/单球：松=枝条锥实例（黄金角轮生、下垂角随高度收、雪只染顶部枝条不做白带）；山=高度场山脊（高斯峰列+低频噪声、顶点色按高程/坡向分雪岩、平滑法线，flatShading+高频噪声=帘纹/棋盘面）；水母=fresnel 肋纹钟+内脏团（opacity≤.55）+口腕带+触手管束三层；大陆=单场驱动（高斯大陆块+正弦扰动海岸线同一 landField 同时决定顶点色/位移/散布掩码，颜色与散布永不打架）。
- 光色纵深三段：前景框/hero 暖、 mid 冷影、远景雾色=地平线色；天空/水下/太空背景用 shader 渐变+光晕+噪声云/焦散带，不用纯色 clear。接触影 blob 补 directional shadow 够不到的 hero 接地。
- 渲染预算（SwiftShader 实测）：慢在着色器程序编译期（材质变体数）不在填充率——480×300 与 960×600 同慢、稳态 12fps 而首帧 ~35s。纪律：材质变体预算（map/bump/flat/vertexColors/transparent 组合数压到 ~10）、阴影静态化（shadowMap.autoUpdate=false+needsUpdate 一次、实例件 castShadow 关）、帧节流 85ms、截图用 preserveDrawingBuffer+canvas.toDataURL（CDP capture 排队等帧可达 40s+；带 HTML UI 的终图才用 CDP 并预留 50s）。
- check/bypass：新旧同题并排（旧 skill 版 vs 打磨版）+ Astra 列三列对照；只看截图五维 0.5 步进复评，材质维单独报。残差诚实标注：有机形体（鹈鹕喙/狗耳/云盘）仍是先验瓶颈，机制抬的是占幅/纹理/纵深三项可迁移量。
