# detail/render-kernels @bound 渲染核（GAMES101+202 深学）

来源：GAMES101（闫令琪 22 讲）+ GAMES202（14 讲）深学——PPT 101 22/22·1197 页、202 14/14·638 页，作业说明 15/15 对照，101 等价最小 C++ 工程真编译出图与 JS 同场景逐像素完全一致（65536 像素 diff=0），202 作业0 框架 headless Chromium+SwiftShader 真跑出图；逐专题推导+实现+解析真值单测（tests/render-kernels.test.mjs，58 断言）。规格见 spec/graphics-foundations.md。原创纯函数零依赖。

约定（全文件一致）：右手系相机看 −z、NDC OpenGL 式 [−1,1]³、矩阵行优先作用于列向量、辐射量线性域、alpha=GGX alpha（=perceptualRoughness²）不是 roughness。

用途：材质/光影病灶定位与数值验收的真值核——白炉、LUT、半影、SH、TAA/specular AA 数学，不靠截图判断。

## 函数清单

- 变换：perspectiveMatrix/applyMatrix/projectPoint/viewportTransform/eyeRayDirection。
- 光栅化：edgeFunction/barycentric/rasterizeTriangle（透视校正插值）/triangleArea2D。
- BRDF：ggxD/ggxG/fresnelSchlick/f0FromIOR/MATERIAL_F0/ggxBRDF/lambertBRDF（ρ/π）。
- 能量：hemisphereIntegrate/directionalAlbedoGGX/averageAlbedoGGX/fresnelAverage/multiscatterBRDF（Kulla-Conty 补偿）。
- Split-sum：hammersley/sampleGGXHalfVector/integrateBRDFLUT/generateBRDFLUT。
- 阴影数学：penumbraWidth（相似三角形）/blockerSearch/pcfAverage（先比较后平均）。
- SH：shBasis/projectSH/reconstructSH/SH_COSINE_LOBES/shIrradianceCoeffs/rotateSHZ。
- 时域/采样：neighborhoodAABB/taaResolve（邻域钳制+EMA）/specularAAAlpha（α'=√(α²+σ²)）/normalVarianceFromGradients/ggxDProjectedIntegral。

## 不变量（单测实测）

- 光栅化覆盖面积对解析面积、透视校正插值在已知平面误差≈0（仿射插值误差显著，量化对照）。
- 白炉：单次散射 alpha=1 方向反照率 0.307（高粗糙漏能实证），Kulla-Conty 补偿后 alpha=0.5→1.0002、alpha=1→1.0006；电介质 F0=0.04 补偿积分仅 0.0022 自动变小。补偿恢复能量不恢复高光形状。
- split-sum 常量环境 LUT 式与直接格点积分差 ~1e-5（分解近恒等，真误差在对齐假设：掠射+高粗糙瓣偏离反射方向）；A+B 随 roughness 1.0→0.31 单调降。
- SH 常数/线性重建精确（误差 ~3e-6）、均匀环境辐照度=π、绕 z 旋转重建误差 2.8e-6。
- PCF 顺序实测：深度 [1,9] 接收面 5，先比较后平均可见性 0.5、先平均后比较=1（系统性偏亮）——Jensen 不等式，顺序不可换。
- TAA resolve 静止误差 (1−α)^t 衰减（α=0.1、28 帧 0.0523 对解析 0.9^28）；交替噪声方差 0.25→0.00069；无钳制突变 1 帧只跟上 10%（鬼影）。
- specular AA 修正后 D 积分 1.0001（加宽不造能）；alpha 0.1→0.224 时 D 峰值 31.8→6.4，闪烁点变稳定宽瓣。

## 失败模式

- 约定不一致（fov 度/弧度、aspect 反、y 翻转）三角形倒置——约定写文件头。
- 漫反射漏除/双算 π 过曝过暗 π 倍；roughness 当 alpha 高光形状全错；电介质 F0 给 0.2+ 塑料感；metalness 中间值无物理对应只作过渡声明。
- 高粗糙发暗靠 ambient 补=洗平形体，正解多重散射补偿。
- TAA 无 jitter 纯累积只是模糊不是抗锯齿；本核只有 resolve，jitter/重投影生成件未做（下一杠杆）。
- LTC 面积光、GTAO+bent normal、CSM+snapping 本体未做生成件（原理已通，排序见 spec/graphics-foundations.md 末节）。
- SH 负值直接 clamp 破坏能量——是 Gibbs 截断，clamp 须声明。
