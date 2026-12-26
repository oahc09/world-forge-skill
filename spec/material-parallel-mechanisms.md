# 材质并行线机制（PARTIAL，2026-12-26）

补的缺口：已有 BRDF 瓣（filament-brdf/material-extensions）、Matsynth
审计账（matsynth）、发块→groom 账（any-hair），但没有「真生成材质
贴图 + 实渲证明」。本线新增过程材质合成核
`adapters/threejs/detail/material-parallel-core.js`（原创实现，
外部理论只读：皮革四层光学栈/毛囊孔、Kajiya-Kay+Scheuermann 双瓣
shift、Golus whiteout 三平面、肉质双 SSS+湿清漆、车漆橘皮+金属片；
作者数字不作定数）。软件渲染证明 PARTIAL，非真 GPU。

## 机制

1. **周期原语**：整数周期 value noise/fbm + 周期 Voronoi，贴图
   天生可平铺；接缝审计用 seamRatio（跨界步长/普通邻居步长 ≈1），
   不用首末列绝对差（那会把正常孔洞边缘误报成接缝）。
2. **皮革四层**：薄清漆饰面（clearcoat 0.35）/ 粒面（Voronoi
   鹅卵石细胞 dome + 毛囊孔 pit + 折痕 ridge 网络）/ 真皮染色
   变异 / 磨损抛光（细胞顶粗糙度降、孔与折痕升，粗糙与高度
   相关不是独立噪声）。细胞过大过深读作鳄鱼皮：cells≈26、
   法线强度≈1.15 是实渲校准点。
3. **肉质双材料**：肌肉与脂肪是交错的两种材料。脂肪纹 =
   域扭曲 ridged 噪声阈值化（分支脉络不是斑点），阈值按
   fatTarget 分位数校准（目标 16% 实测 mask 13.7%）；肌纤维 =
   沿 v 拉伸的各向异性噪声；SSS mask 脂肪更亮（散射更强）；
   湿润 = 薄清漆瓣 + 粗糙度整体下压。wrap≈0.30，过大整球发粉。
4. **发卡**：发丝 alpha 是覆盖率（逐发波浪/收尖/长短差/飞发），
   不是二值贴图；shift 图逐发抖动高光位置。着色 Kajiya-Kay
   双瓣：主瓣近白锐、副瓣染色宽、shift 方向相反，dirAtten
   杀背向；逐发 jitter 把高光带打散成发丝（bandPeakRatio
   3.71→3.11 实测）。发丝切线必须沿长度弯曲才有横带，切线
   恒定则无带。逆光透射只在光在卡后时成立，须单独 bypass 验。
5. **清漆车漆三层**：色漆底 + 金属片层（随机倾斜微镜面，
   mask+tilt，闪烁必须是视角相关的 glint 不是画进 albedo 的
   亮片）+ 清漆层（低频橘皮法线起伏，ccRough≈0.06）。
6. **微观三平面**：权重 w=|N|^k 归一（k≈4），法线用 whiteout
   混合（每轴切线法线按几何法线重定向），平坦细节返回几何
   法线（单测钉住）。物体空间投影防游泳。
7. **足迹淡出**：细节对比度随 texel 足迹超过特征尺寸淡到解析
   均值，丢失的法线方差转入粗糙度（alpha² 守恒），远景不变
   光滑发亮。

## 验收口径

每机制单变量 check/bypass 实渲（球/发卡面板，软件渲染
PARTIAL）：指标含图像 mean/sd/p99/glintFrac、发带峰比、贴图
mask 覆盖、粗糙范围、seamRatio、法线单位误差；held-out 种子
不重调复跑。轮次与数字见
`~/workspace/research/astra-theory-kb/validation/parallel-20261226/material/`。

## 未做

真 GPU/Three.js 宿主接线、真 BSSRDF（wrap 近似）、Marschner
真发丝、扫描材质校准、alpha-to-coverage/MSAA 发边均未做；
肉质仍偏风格化粉、发卡仍是单卡面板非整头。PARTIAL 不摘。
