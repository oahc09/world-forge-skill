# VolS-GS 机制（可重光照高斯泼溅 × 体积次表面散射）

来源与证据：用户 2026-12-26 发 https://github.com/justin4ai/VolS-GS
令仔细深挖。分母 483 文件（commit 94f536c，2026-12-25 快照）：
自研核心约 30 文件 2.5k 行全文只读（scene/volumetric_sss、
gaussian_model、gaussian_renderer、mixture_ASG、shadow_mlp、
cuda/transport.cu、arguments、train/render/metrics/prepare_data、
dataset_readers、utils）；submodules 453 文件中 glm 第三方头
430 件只结构读未逐行，diff-gaussian-rasterization_light 与
simple-knn 为上游 3DGS 派生只读接口层；lpipsPyTorch 第三方
只读类结构；teaser.jpg 二进制未读。未运行、未构建、未复制代码。
许可证分层：仓根 GPL-3.0，LICENSE.md 为 Inria/MPII
Gaussian-Splatting 非商用研究许可，多文件带 Inria 版权头——
整仓不能当单一许可，本包只吸收原理、原创实现。论文
arXiv:2610.04007（作者自述 ICLR 2027），PSNR/FPS 等数字未亲验
不作定数；数据集 SSS-GS 非商用研究许可，资产不入包。

## 1. 核心思想：高斯场景即输运域（与本包 SSS 的分工）

本包既有 SSS 是 wrap 近似（局部核，见 material 目录与
openpbr 规格），光进出同一点。VolS-GS 的真新：不用逐基元
局部核，把高斯点云的空间支撑当作可微有限体积输运的求解域——
光从一处进入、从另一处出来（非局部）。判据机械化：
detail/vols-gs `solveDiffusion+nonlocalAudit`，源只放一侧、
远端 phi>0 才算体积输运，局部核 bypass 远端恒 0（单测负对照）。
适用：蜡烛/玉石/皮肤/果冻等强 SSS 主体且要换光照重演；
不适用：薄壳/不透明主体，扩散求解是纯浪费，先判题材再开。

## 2. 域构建：绕数占用（点云→体积网格）

- 包围盒取分位数（0.2%/99.8%）加 5% pad，抗离群点；64^3 网格。
- 广义绕数：采样上限 8192 个高斯，法线朝外校正（与质心点积
  定向），面积 π·s1·s2，winding=Σ area·(n·d)/|d|^3/(4π)，
  99.5 分位归一钳制 [0,1]；高斯落格壳层占用抬到 0.6 取 max；
  占用 <0.25 清零。纯核 `occupancyNormalize`。
- 表面积密度：占用梯度模经 3^3 平均池化后按占用加权总量
  归一——边界项要面积不是计数。
- 域重建账：点数变化或训练每 300 步重建，域是缓存不是事实源，
  几何变了不重建=在旧形状里输运，声明重建间隔。

## 3. 介质与有限体积离散

- 每高斯神经材质（位置编码+法线+光/视方向+潜向量→MLP→6 通道）
  输出 sigma_s/sigma_a（sigmoid 钳制 [1e-3, sigma_max]），
  sigma_t=和、albedo=比（钳 [1e-3,0.999]，<1 防无吸收发散），
  kappa=1/(3 sigma_t)。纯核 `mediumFromSigma`。
- 高斯值 splat 到网格：落格累加→3^3 平滑→粗层（4 倍池化）
  迭代扩散填充 12 步补空洞→三线性上采样，未覆盖格用粗填值。
  空洞不填=介质场有洞，通量在洞边断。
- 面电导：两格 kappa 调和平均/dx^2 × 面占用 min(occA,occB)
  （任一侧空则断流）。纯核 `faceConductivity/faceOccupancy`，
  等值解析 k/dx^2、单侧趋零电导趋零（单测）。
- 对角：sigma_a·occ + area/(2·A·dx)，A=(1+Fdr)/(1−Fdr)，
  Fdr 为 eta 多项式（折射率失配的漫反射内反射因子）。
  纯核 `boundaryA/diagonalTerm`。
- 求解：多重网格 V-cycle（Jacobi 平滑 omega=0.8 两步→残差
  池化限制→粗层递归→三线性延拓）作预条件共轭梯度，
  训练 20 迭代/相对残差 1e-3 早停。本包纯核小网格直 CG，
  大网格多重网格归宿主；残差必须报，不许迭代数冒充收敛。
- 伴随梯度：反向再解一次伴随系统，对角梯度 = −adjoint·phi，
  源梯度 = adjoint。把求解器当常数断链是招牌错误，
  `adjointAudit` 机械查。

## 4. 光源项与出射

- 首散射源：每格 sigma_s·exp(−sigma_t·tau)/dist^2，tau 为
  光线到格的占用加权光程（32 步步进采样占用均值×段长）。
  纯核 `firstScatter`（平方反比+指数解析值单测）。
- 多重散射出射：phi 在表面内侧一格（xyz−n·dx）采样，
  乘 (1+1/A)/(4π)；单散射：视线反向步进占用累积光学深度，
  等光学深度分层采样源场 exp(−sigma_t·u) 积分 /(4π)。
  纯核 `singleScatter`（零占用深度零、恒源解析量级单测）。
- 菲涅耳透射（非偏振精确式）乘总出射，log_gain 全局增益
  训练后冻结。纯核 `fresnelTransmittance`（eta=1 全透射、
  掠射趋零单测）。
- 透射提示量 T_light/T_view=exp(−sigma_mean·光程/视程)
  喂阴影 MLP 当 hint，与可见度、SSS/直射比对数等共 5 维——
  阴影网络不盲猜，物理量先算好当输入。

## 5. 表面三项分解与组件账

每高斯颜色 = 直射（漫反射 kd/π·软余弦 ELU 型+ASG 高光混合，
8 基各向异性球面高斯、F0=0.04 菲涅耳）× 神经阴影（光源视角
泼溅可见度比 visibility/weight 当物理先验+MLP 修正）+
ksss·SSS。13 通道一次泼溅：render/diffuse/specular/scatter/
shadow 分图可拆（--components），组件拆不开=调参全靠猜。
`stageScheduleAudit` 查组件齐全。ASG 与阴影 MLP 本包已有
高光/阴影覆盖，只记分解账不重做。

## 6. 渲染期传输基（预计算降本）

首帧预计算：128 个斐波那契球面光位（半径 0.8–1.3 倍抖动）
各解一次扩散，SVD 取 64 维基，Gram 逆预存；新光位先基投影
再 8 步 CG 残差修正。账：基维数<采样光数、残差修正不可省
（基外光位误差）、材质/域变更基必须失效。`transferBasisAudit`。
FPS 口径排除前 20 帧且含首帧基预计算声明——报帧时先报口径。

## 7. OLAT 数据与分阶段训练账

- 数据：one-light-at-a-time，每帧单点光 pl_pos+相机矩阵+内参，
  RGBA 预乘 alpha；无点云时随机 10 万点起步（不依赖 COLMAP）。
- 重复帧陷阱：合成集同 file_path 两条不同相机/光，至少一条错；
  训练集留末条、测试集全删，修正口径所有对比方法一致。
  `olatAudit` 机械查重复与保留数。数据先审计再训练，
  脏帧不修=把错误光位学进材质。
- 分阶段开项：阴影 5k→散射 9k→高光 16k 依次启用，散射
  13k–20k 冻结窗、ASG 22k 前冻结各向异性、增益 20k 冻结，
  学习率延迟冻结（freeze_step 后才衰减）。一上来全开=
  各项互相解释误差、材质不可辨识。`stageScheduleAudit` 查序。
- 损失：L1+0.2 DSSIM+0.2 alpha+0.05 介质平滑（kNN 邻域
  log sigma/albedo 方差+尺度超 6 格惩罚）+0.05 高光泄漏
  （specular×(1−shadow) 惩罚高光穿阴影）。介质不正则=
  逐点噪声介质冒充材质。
- 预算：高斯上限 55 万，超 95% 开可见度剪枝；增密/剪枝
  沿用 3DGS 账（本包 gaussian-splat 规格已有）。

## 8. 未做/未证实（PARTIAL）

- 未运行源仓、未下数据集、无真 GPU：扩散求解大网格性能、
  传输基帧时、重光照质量全部 UNVERIFIED；论文数字作者自述。
- 本包纯核为小网格 CPU 版（直 CG 无多重网格、无 CUDA 融合核、
  无神经材质训练），只证公式与非局部性，不证画面效果。
- eta 默认 1.0（无折射失配）是源仓起始档，真实材质须按
  折射率标定；64^3 网格对薄结构（耳廓/叶脉）分辨率不足，
  占用清零阈值会吃掉薄件，题材先判。
- 许可证 GPL-3.0+Inria 非商用双层，只学原理不复制；
  SSS-GS 数据非商用，资产不入包。
