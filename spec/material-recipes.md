# 材质配方与足迹衰减律（MengTo/Skills 吸收，MIT）

来源：MengTo/Skills agent-skills/3d（301 技能中 3d 类 51 个精读，2026-12-16）。
证据分级：数值均为作者单项目实测自述（Apple GPU headless Chrome），标 tuned，须经本包 fresh 题复验才升已验证。引擎无关，参数可映射任意 PBR 引擎。
数值单点化（2026-12-17）：本文件为配方/足迹衰减/暗环境卡片/水体增量/体积光束数值的源（独有保留）；光影通用起始档以 spec/color-and-light.md 为唯一源，与本文件场景限定值冲突时通用档查 color、本文件值只在注明场景内用（裁决见 color §10）。

## 1. 足迹衰减统一律（最高优先）

原理：高频细节（木孔、金属划痕、布纹、水波、纸纤维）在像素足迹内不可分辨时继续采样 → 别名成摩尔纹/帧间沸腾。按每层自己的坐标导数淡出 → 远处退到均值、近处保留。
- 木：late/early 在 fwidth(growth) 0.16–0.72 退均值；bump 先于颜色放弃 `1-smoothstep(0.05,0.18,vesselPx)`。
- 金属：`smoothstep(0.15,0.8,fw*frequency)`。
- 海洋：每波 `fade=1-smoothstep(0.18L,0.5L,footprint)`；顶点足迹 1.2×环间距、像素足迹 2×(fwidth(x)+fwidth(z))；关掉远海帧间闪烁均值 2.3→5.8 灰阶（作者 A/B）。
- 点阵/网点：fwidth 估足迹，cell 逼近 1px 淡向平均覆盖率 π·r²。
验收：半像素平移 shimmer ≈1.1 为预过滤面，≥3 即别名。失败：全层共用一个 fade 坐标 → 某层先沸腾。

## 2. 四材质配方表

### 布 cloth
褶皱用切线角积分 α(s) 而非高度场（高度场弧长使织纹拉伸 30–80%），|α|<1.45rad；UV=静止米制永不重算。织法 plain (A+B)&1、twill 2/1 (A+B)%3<2、satin (2A+B)%5!=0，NT 为 repeat 倍数。pitch 亚麻1.6mm/丝0.7/毛2.6。sheen 0.5–1.0、sheenRoughness 丝0.28–毛0.82、sheenColor=染料提亮×0.62（近白爆奶边）。丝 anisotropy0.85/rough0.36，亚麻0.90/0.55，毛0.96/1.0。包边半圆 r1.1/2.2/4.6mm。透光丝1.05/亚麻0.6/毛0.06。失败：零厚度切边是 macro 最响 CG tell；sheen/anisotropy 归零触发重编译，留 0.0001。

### 金属 metal
metalness=1，color=F0 线性（钢0.56,0.57,0.58；黄铜0.89,0.72,0.36；金1.00,0.71,0.29；铜0.95,0.64,0.54）。抛光 rough0.09（变化0.045–0.6）、拉丝0.26+aniso0.85、做旧0.36 且铜绿处 metalness→0.28/rough+0.42。envMapIntensity 随粗糙降（通用连续公式见 spec/color-and-light.md §6.2）。倒角1–3mm 3–5段，超最小边6–19% 读作肥皂。bloom 阈值线性5.0 为本配方 HDR 卡片场景限定值，通用标定见 color-and-light §6.8。判据：对比度而非亮度区分金属（同板均值174 vs169，标准差76 vs23）。

### 木 wood
单张1024²周期噪声场（period64、三倍频）多拉伸采样，同场驱动色/粗糙/浮雕；endgrain=pow(|n·axis|,6)；晚材宽0.065+annual*0.21；孔隙 tone+0.25/rough+0.19/height−0.42，纤维230周期 tone−0.16，髓射线 tone+0.26/rough−0.075；ringFreq 按真实年轮距2–5mm 定；饰面 clearcoat 油0.10/蜡0.22/漆0.42。失败：UV 采样使倒角孔隙拉伸，须物体空间；每板独立 seed。

### 纸 paper
纤维场+撕边alpha+三层偏移厚度+形成度透光四件缺一即白平面。washi/棉浆/kraft 厚度0.0045/0.0085/0.011、透光1.0/0.42/0.16、rough0.93/0.90/0.96。撕边毛边纤维0.3–0.7px、30–75% alpha，须 alphaToCoverage 非 alphaTest。macro 用0.5unit 窗口重烘（22.8px/mm），禁平铺小图。

## 3. 暗环境+亮卡片（环境光设计）
导体无自身颜色，只反射环境结构；均匀亮天空→灰塑料。近黑背景(0.045,0.050,0.060)+少数 HDR 硬边卡（窗3.8,3.55,3.05；冷侧0.52,0.68,0.90；暖背1.50,1.22,0.88）经 PMREM。英雄面转到眼与窗角平分（yaw−0.38/pitch−0.36rad）。陷阱：PMREM 256 cube+sigma0.025 吞0.06宽窗棂，须加宽0.22、sigma0.006；Three r163+ 只有 scene.environment 时 material.envMapIntensity 被忽略，须同时设 material.envMap（通用检查：环境强度绑定须实测验证，toggle 一层看差分）。
单窗同线律：发光纸、key 方向、光束平面、环境窗卡四者同线；key2.0/fill0.60/rim0.72/hemi0.19（木屋单场景标定，通用布光参考档见 spec/color-and-light.md §2.5）；体积束按世界高度 fade、gain0.13、黑点 p1<7、束增亮<35级否则洗黑；additive 前 clamp 防 NaN 黑楔；接触池 radial alpha0.78 补 shadow map 接缝。

## 4. 水体增量（并入 water-rendering 四场，不替换）
8波 Gerstner L78→3.1m(×0.63)、A0.8→0.02、ΣQ=0.77（>1 雅可比负泡沫成白板，海况上限0.95）；指数环网格至~12km；逐像素解析导数法线；反射钳 R.y=abs(R.y)+0.002（不钳3–4%画面差154灰阶）；高度查询4步定点反演水平位移（直读峰差1.17m）；相位 CPU float64 包裹；浮力9点+弹簧 heave5/3.2 pitch3.6/2.6 roll2/1.7；Kelvin 臂角19.3°。港水：反射偏移∝反射路径长（恒定UV偏移是招牌滑满水面病因）。

## 5. 体积光束（机制原理见 spec/lighting-theory.md §8，本节数值源）
水下：同一 swell 场沿视线积分→世界平行柱、与鱼视差滑动（屏幕画束必锁镜头）；26步 march t=4+50f²、半分辨率 HalfFloat；先压既有泛光束才显形。空气：天空遮罩径向 march 24–48采样、权重归一防采样数改曝光、太阳出画淡出不钳边。真体积：深度裁剪 march 至首表面、步长无关累积、改步数能量近不变验收。

## 6. 分辨率/纹理预算
200% 三义分开标注（每维2×/Auto min(DPR,2)/相对原生）；renderer 与 composer pixelRatio 同步；纹理由投影覆盖定（1200px显半tile→2400px tile起步）；4096² RGBA8 全mip≈85.3MiB；KTX2 减GPU存储、WebP只减网络；高模三尺度分工（轮廓几何/表面形几何位移/微细节贴图）、LOD 投影+滞回、压缩≠减面。

验收：每材质近/掠/远三查+shimmer+对比度 std；数值入包标 tuned，fresh 题复验后升级。

## 7. 材质地板专项（改进1，2026-12-20；72h 10 例盲评材质 1.55 全线地板）

病灶：胜出靠信息密度/构图/光色，材质精致度没跟上；旧机制有
32 类 catalog 与路线 E 实测（+0.88，spec/representation-routes.md），
但用不用 E、逐件引没引用标定、参数离带多远全靠自觉。本节三件
机械化，门工具 tools/material-floor-gate.mjs（纯核+CLI，单测
tests/material-floor-gate.test.mjs），declare 形状见工具注释。

### 7.1 路线 E 真实 PBR 默认启用条件
写实/半写实风格 +（hero 材质表面占幅 ≥0.15 或近景表面投影长边
≥400px）+ 有合法授权对题材资产（CC0 优先）⇒ E 默认启用
（required），未启用须 waiver{reason,fallback} 且结论封顶
PARTIAL，不许静默跳过。降级条件：flat-illustration/ui 风格或
无大面积/近景表面 ⇒ not-required（E 平铺无掩膜/物种错位反噬，
见 representation-routes 机制结论 4）；无合法资产 ⇒ waiver 路径
+程序化三件套兜底、PARTIAL；程序化件已有盲评材质 ≥3.0 证据
⇒ E 降 recommended。阈值 0.15/400px 为 tuned 起始带，held-out
后回写。E 资产逐项三账+授权账强制：license+sourceUrl、mask
（掩膜）、speciesCheck（物种/身份校正）、valueAlign（明度对齐），
缺一 FAIL。

### 7.2 逐件材质类标定强制引用
hero/support 件（不可豁免）与占幅 ≥2% 的件逐件声明：id/role/
screenShare、materialClass（catalog 44 类之一；无命中不猜，
custom 须带标定来源）、calibrationRef（指向
catalog/material-catalog.md / material-router / 本文件 /
render-systems / color-and-light 的指针）、source
（routeE-pbr/procedural/flat；hero/support 平涂直接 FAIL）、
surfaceMeters（repeat 由 TILE_METERS 反推，声明 repeat 与反推
比值出 [0.5,2] 判尺度脱钩 FAIL）、三图 baseColor/normal/
roughness（缺一 FAIL，ao 缺 WARN）。background/ui 件可 exempt
声明理由（如 sky 非 PBR）。覆盖率=已标定强制件占幅/总声明占幅，
随报告报，不靠件数充数。

### 7.3 起始带：范围+公式，非死值
带由 catalog 类参数与场景因子推导（startingBand 纯核，公式随
报告输出可复核）：rough 带心=roughBase−0.35·wetness（金属
0.10·wetness）+0.12·dust，半宽=max(0.12,roughAmp)+0.08·
stylization；metalness=catalog±0.15（导体/介电身份不漂移）；
env=catalog env·iblScale·(1−0.3·dust)×[0.6,1.5]；normal=
catalog×[0.5,1.6]；albedo 线性亮度物理带 [0.02,0.95]（贴边
[0.04,0.9] 外 WARN，口径 color-and-light §13.1）。场景因子
wetness/dust/stylization/iblScale 在 declare 声明、逐件可覆盖；
带外参数有 deviation{param,reason,sceneFactor} 记录降 WARN，
无记录 FAIL——带是起始预算不是普适常数（color-and-light §13
标定不定死值），但出带必须说清为什么。

### 7.4 材质地板门判据与 PARTIAL 边界
FAIL：E required 未启用无 waiver、强制件缺类/缺引用/缺三图/
缺 surfaceMeters、repeat 尺度脱钩、E 资产账缺、参数出带无
deviation、albedo 出物理带、claimPolished 且盲评材质维 <3.0
（地板不靠均值补偿）。无盲评材质分或 E waiver ⇒ 结论封顶
PARTIAL（声明门 PASS≠材质地板过门）。诚实边界：本门查声明
齐全/参数在带/资产账，不看图；声明造假抓不到，须与
frame-gate+盲评材质维合用。验证目标：held-out 新题材质维
盲评 ≥3.0（未验证前本节标 PARTIAL 机制）。
