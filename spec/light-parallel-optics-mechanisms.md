# light-parallel 光物理三件套机制（2026-12-26 parallel 光线）

状态：PARTIAL。纯核单测 8/8 + raw WebGL2 实渲挑例（headless 软件渲染）
三方向 check/bypass 已量测；真 GPU、Three.js 适配层封装、时域重投影
未做。证据与轮次日志在
`research/astra-theory-kb/validation/parallel-20261226/light/`（包外）。
实现：`adapters/threejs/detail/light-parallel-optics.js`（@approx），
测试：`tests/light-parallel-optics.test.mjs`。

## 1. 真反射：斜切近平面（补 planar-reflection 的缺口）
既有 `detail/planar-reflection.js` 只有反射矩阵/Fresnel/RT 预算，
没有「平面下几何不许进倒影」的裁剪实现。本件补：
- `obliqueProjection(proj, clipCam)`：Lengyel 2005 斜切近平面，
  把近平面搬到反射面，免全 shader 用户裁剪面变体；侧平面不变，
  远平面被破坏（固有代价），掠射角深度精度下降。
- `planeToCameraSpace(plane, view)`：世界平面转相机空间（刚体/
  反射 view 均可，逆转置等价式）。
- 纪律：裁剪面沿 -n 退 0.01–0.05m 防水线 z-fight；镜像 pass 翻
  frontFace（反射行列式 -1）；地板用投影 UV 采样
  （bias·P_mirror·V_mirror），Fresnel 决定混合比，掠射更镜面。
- 实测：关斜切时平面下品红探针泄漏占画面 1.10%，开斜切 0.00%；
  标志球倒影 x 位置与解析镜像投影差 0.7px。

## 2. 体积雾：froxel 切片 + 解析积分 + HG 相位
既有 `detail/volume-kernels.js` 有段积分原语，缺 froxel 组织方式：
- `froxelSliceDepths/DepthToW`：指数切片 z(k)=zNear·(zFar/zNear)^(k/N)
  （Wronski 2014），近密远疏使 froxel 近似立方；复合按像素深度查 w。
- `froxelSegment/integrateFroxelColumn`：Hillaire 解析段积分
  S(1-e^{-σdz})/σ，前到后累积 (inScatter, transmittance)，
  复合 color=surface·T+inScatter。粗步/浓雾下欧拉步进 S·dz 系统性
  高估（单测负对照 4 步高估 >20%；实渲浓雾 8 步误差为欧拉 1/2.6）。
- `phaseHG`：Henyey-Greenstein，g≈0.5–0.7 雾中逆光前向峰；
  g=0 退化各向同性（实渲太阳侧亮度差消失）。
- `heightFogDensity/OpticalDepth`：高度雾密度与斜射线光学深度解析式；
  同距离贴地看比俯看浓数倍，距离雾公式表达不了。
- 未做：时域重投影/抖动（静帧挑例不需要，动起来必加）、阴影图采样
  的光束遮挡（挑例用解析条纹遮挡代替）、多光源注入。

## 3. SSS：可分离屏幕空间扩散（补 tissue-system 明说的缺口）
`tissue-system.js` 是 wrap+界线带+背光透射的经验近似，文件头明说
非屏幕空间扩散。本件补 Jimenez 2014 可分离 SSSS 的核：
- `sssKernel`：双高斯 1D 核逐通道生成（R 最宽 B 最窄），非均匀
  偏移+区间宽加权，逐通道归一（能量守恒离散保证）。
- `sssStepUV`：步长按深度缩放，世界散射半径恒定；固定像素核
  推近糊成一片、拉远消失（实渲：无缩放远档附加宽度 1.8× 于缩放档）。
- `sssDepthWeight`：双边深度权重防糊过剪影。
- 纪律：只糊漫射辐照度，高光单独通道直通（全糊高光峰 -6%~-20%）；
  漫射/高光/深度分开存，深度存 RGBA8 alpha 须编码（钳制 1 是坑）。
- 实测：界线扩散宽度 R113>G104>B99px（关 SSS 三通道≈99）；
  暗面红渗 +4.1/255、蓝 +0.6；盘内能量变化 +0.16%。

## 来源（只读未复制，机制原创实现）
- Lengyel, "Oblique View Frustum Depth Projection and Clipping", 2005
- Wronski, "Volumetric Fog", SIGGRAPH 2014；Hillaire, "Physically
  Based and Unified Volumetric Rendering in Frostbite", SIGGRAPH 2015
- Jimenez et al., "Separable Subsurface Scattering", CGF 2014
- Henyey & Greenstein 1941 相位函数
