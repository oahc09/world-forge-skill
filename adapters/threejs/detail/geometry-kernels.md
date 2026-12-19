# detail/geometry-kernels @bound 几何核（GAMES102 深学）

来源：GAMES102《几何建模与处理基础》（刘利刚）深学——PPT 29 文件·约 1750 页、作业 hw1–hw10 对照、逐专题推导+亲手实现+解析真值单测（tests/geometry-kernels.test.mjs，203 断言）。官方工程 Utopia 依赖 Windows+DirectX12，本机 Linux 无 GPU 原理不可跑，纯计算真跑由本核承担。规格见 spec/geometry-theory.md。原创纯函数零依赖，positions=[[x,y,z]...]、faces=[[i,j,k]...] 逆时针绕序。

用途：形体团块/部件交界生硬/剪影单调时先用本核——表示层与微分量地基，不是参数微调。曲率输出供磨损/cavity/边缘提亮等规格的驱动信号。

## 函数清单

- 向量小工具 vadd/vsub/vscale/vdot/vcross/vlen/vnorm。
- 曲线：bsplineBasis（Cox-de Boor，0/0 约定丢弃整项）、clampedKnots、bsplinePoint、deBoor。剖面用三次 B 样条替代线性 C⁰ 折痕圈。
- 网格：buildAdjacency（边表+顶点-面邻接+流形/欧拉审计）、faceNormalArea、vertexNormals（角度加权）、meshVolumeArea。
- 微分几何：cotanLaplacian（余切权重，Δx=−2H·n）、curvature（角亏高斯曲率+平均曲率+主曲率近似）。
- 平滑：laplacianSmooth（热扩散，必然收缩）、taubinSmooth（λ/μ 双步抵消低频收缩）。
- 隐式：sdfSphere/sdfCapsule/sdfRoundBox、smoothMin（多项式版，交界 C¹ 圆角）、sdfGradient、marchingTetrahedra（无歧义表、梯度校朝向）。
- 简化：qemSimplify（位置版 QEM+link 条件+翻面检查+懒删除版本号）。
- 放样：parallelTransportFrames（平行移动标架，治 Frenet 翻转）、loftSweep（UV v=弧长米制）。

## 不变量（单测解析真值）

- B 样条单位分解误差 <1e-10、端点插值、局部支撑严格为 0、内部节点 C²。
- 球 R=2：K 中位数 0.2522→0.2506（真值 0.25）、H 0.4951→0.4988（真值 0.5），加密收敛；环面 K 符号 1056/1056 全对；Gauss-Bonnet 精确到 1e-9。umbrella 算子误差是余切版 200 倍——算子不一致则 detail 分档间形体漂移。
- Taubin 10 步体积 +0.93%、噪声 RMS 减半；拉普拉斯 10 步体积 −15.7%。Taubin 有最优迭代窗（RMS 10 步 0.0068→80 步 0.0147 反升），按噪声频带停。
- smooth-min 双球交界梯度方向跳变 0.017 rad vs 硬 min 0.667 rad（39 倍）——拼装交界生硬的数学病灶实证。
- 等值面体积误差 res16/32/64 = 1.31%/0.33%/0.08%，O(h²) 收敛。
- QEM 1280→320 面欧拉=2、非流形边=0，Hausdorff 代理误差随简化比单调（0.072<0.107<0.154）。
- loft S 弯相邻法向最大夹角 0.130 rad 无翻转，螺旋线累积自旋 0.0000 rad。

## 失败模式

- smooth-min 半径过大化开成蜡像、过小接缝硬折；smin 非真距离（|∇f|≠1 带内偏小），拿它查间隙/碰撞会低估。
- 分辨率不足薄特征（<2 体素）消失、手指粘连——按最小特征声明分辨率。
- 曲率不除面积随分辨率漂移；面法线均匀平均对剖分敏感。
- QEM 误差是距离平方代理非 Hausdorff，贪心序列不严格单调；无 link 条件折出非流形。
- 平滑治不了表示问题：哈希位移平滑后是光滑团块不是结构起伏。
- 参数化/CVT/ARAP 已由 detail/sparse-solver 解锁（R2，222 断言）；仍未通：LSCM/泊松重建/细分曲面/拟合求解/蒙皮，见 spec/geometry-theory.md §11。

## QEM 去重

本件 qemSimplify 是位置版地基（保形、link 条件、面数花在曲率处）；detail/pipeline-kernels 的 simplifyQEM 是保属性工业版（广义顶点位置+UV+法线、属性仿射约束、权重=量纲标定）。同边折叠骨架，位置版是保属性版 uv/normal 权重=0 特例（实测该特例 UV 偏差 1.31 vs 保属性 0.0071）。落地顺序：先本件派生形体 LOD，再开属性权重保贴图，最后补接缝保护（两版均未做）。
