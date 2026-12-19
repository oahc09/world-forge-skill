# detail/sparse-solver @bound 稀疏求解器 + 几何求解三件（理论-实践循环 R2）

来源：spec/geometry-theory.md §10 下一杠杆①（CG 稀疏求解器，hw7 Eigen 角色）落地，
2026-12-17 理论-实践循环 R2（假设/预测/实测账见包外 research/theory-practice-loop/LOG.md）。
纯函数零依赖，positions/faces 约定与 detail/geometry-kernels 一致，
单测 tests/sparse-solver.test.mjs 222 断言解析真值。

## 函数清单

- CSR：csrFromTriplets（重复项合并）/ csrFromDense / csrMatVec / csrDiagonal / csrEntry；
  poissonGridCSR（标定夹具）。
- 求解：conjugateGradient(A, b, {tol, maxIter, precond, x0})，precond 取
  null|'jacobi'|'ic0'|'ssor' 或预条件子对象；返回真残差（重算 b−Ax）与迭代数。
  预条件子 jacobiPreconditioner / ic0Preconditioner（零填充不完全 Cholesky，
  主元非正自动移位重试、shift 字段如实报告）/ ssorPreconditioner(ω 默认 1.2)。
- Dirichlet：solveDirichlet / solveDirichletMulti（多 RHS 共用一次消元+预条件子构建，
  ARAP 每轮与参数化 u/v 两分量走这里）。
- 组装：cotanStiffnessCSR（余切权重 w=(cotα+cotβ)/2，L_ii=Σw、L_ij=−w）/
  uniformStiffnessCSR（umbrella 权重恒正）。
- 解锁①参数化：boundaryLoop（最长边界环）/ tutteParameterize（边界按边长比例固定到
  单位圆、内部调和求解，weights:'cotan'|'uniform'）/ distortionStats（逐面 σ1/σ2+翻转计数）。
- 解锁②CVT：voronoiCells（半平面裁剪精确胞腔）/ cvtEnergy / cvtLloyd
  （精确质心 Lloyd，能量严格单调；2D 均匀密度，O(n²) 胞腔裁剪，n≤~500）。
- 解锁③ARAP-lite：optimalRotation（Horn 四元数法）/ arapDeform（局部-全局交替，
  init:'auto' 刚性句柄刚性拟合、否则静止形出发）/ edgeStretchStats（验收量）。

## 实测不变量（单测真值）

- 已知解 Poisson 32×32（n=1024，tol 1e-10）：CG 112 迭代、Jacobi 112（对角恒定=
  标量倍，零增益）、SSOR 76、IC(0) 40；相对残差 <1e-9、解误差 <1e-7。
- 病态对角缩放（DAD，d∈[1,100]，κ 放大 ~1e4）：CG 2900 迭代、Jacobi 114、IC(0) 41——
  Jacobi 恰好撤销对角缩放、迭代数回到未缩放量级，它的价值只在对角尺度悬殊。
- 规模：n=19881 Poisson，IC(0) 构建约 4ms、PCG 110 迭代约 0.5s，CG 263 迭代约 0.5–0.8s
  （Node 单机量级，墙钟随机器浮动，迭代数是稳定口径）。
- Tutte 半球（12×36 极坐标网格）：余切权重 σ1/σ2 中位 1.017、P95 1.166、翻转 0；
  均匀权重中位 1.625、P95 2.455——一致算子扭曲显著更小，但无翻转保证只属正权重。
  平面圆盘 σ 中位=1（解析真值），边界 UV 与给定值逐位相等（Dirichlet 消元）。
- CVT n=64 单位正方形 Lloyd 50 步：能量 0.00527→0.00259（−50.8%）逐步单调，
  胞腔面积 CV=0.077，胞腔面积和=1（铺满域）；单点能量=1/6 解析值。
- ARAP 刚性句柄（旋转 37°+平移）：恢复误差 1.4e-11、能量 ~1e-21；
  长条弯曲 30 轮：边长偏差中位 0.43%、P95 1.92%，拉普拉斯坐标编辑对照中位 2.68%
  （ARAP 优 >6 倍）；能量逐轮单调降。

## 失败模式

- 只解 SPD：余切刚度半正定（常向量零空间），无 Dirichlet 约束直接 CG 会停滞/假收敛，
  必须经 solveDirichlet* 消元或加锚点。钝角边余切权重为负时 L 仍半正定，
  但 IC(0) 主元可能非正（自动移位，shift>0 时预条件质量下降）；Tutte 余切权重
  可能翻转（正权重+凸边界才有嵌入定理保证），翻转计数必须查 distortionStats.flips。
- ARAP 初始化陷阱（实测）：非刚性句柄用 rigid-fit 或 harmonic 初始化会落入交替
  极小化固定点（弯曲条能量 0.400/0.045 对静止形初始化 0.010，边长偏差 max 99%/11%
  对 2%）；'auto' 已按句柄刚性自动选，手动指定 init 时自负。
  从静止形出发收敛慢（刚性句柄 30 轮误差仍 5.8e-2），大变形应分步施加句柄位移。
- CVT 精确胞腔 O(n²)：n>~500 改采样版 Lloyd 或 Delaunay 路线（本件未做）；
  非均匀密度（密度梯度场驱动散布）未做，当前只有均匀密度。
- 闭合网格参数化必须先切缝（boundaryLoop 为空时 tutteParameterize 抛错，不静默造 UV）；
  多边界环只取最长环（loopCount 报告），其余环顶点按内部点处理、扭曲自查。
- 未做：LSCM（Tutte/调和已覆盖圆盘拓扑；LSCM 免边界固定、保角更优，待切缝策略）、
  泊松重建（spec §9 降级口径不变：输入非扫描数据）、蒙皮权重求解、细分曲面。
