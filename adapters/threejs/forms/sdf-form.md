# forms/sdf-form @bound SDF 隐式融合形体生成件（理论-实践循环 R3）

来源：spec/geometry-theory.md §1 机制规格 + §10 杠杆②落地，2026-12-17 R3
（假设/预测/实测账见包外 research/theory-practice-loop/LOG.md R3 节）。
核复用 detail/geometry-kernels（smooth-min/曲率/QEM，203 断言）；本件补
基元组合 DSL、边缓存水密提取、场曲率审计、QEM LOD 链与四足有机配方。
单测 tests/sdf-form.test.mjs 69/69 解析真值。规格提炼见 spec §12。

## API

- 基元描述符：sphere(c,r) / capsule(a,b,r) / cone(a,b,r1,r2)（锥台胶囊，
  腿颈尾耳主力，精确距离）/ roundBox(c,half,r) / ellipsoid(c,radii)
  （近似距离，符号可靠、|∇f|≠1）/ torus(c,axis,R,r)。选项 {k} 该基元
  并入的 smooth-min 半径、{op:'sub'} smooth 差挖除。
- fieldFromPrims(prims,{k}) 数组版场；compileFieldXYZ 编译标量版
  （包围球下界跳过，椭球除外；与数组版逐点一致单测锁定）——提取热路径
  必须用编译版，数组版 res96 实测慢一个量级。
- cubicBounds(prims,margin)：并集 AABB 补成立方（MT res 逐轴标量，
  非立方盒体素各向异性，薄特征阈值随方向漂移）。
- extractMesh(field,{min,max,res,taubin})：自备 marching tetrahedra，
  交点按网格边缓存共享 → 天然 indexed 水密（事后量化焊接实测误焊薄
  特征、欧拉奇数、退化面 ~10%，已弃）；朝向由四面体内侧质心判定，
  不逐面算梯度；法向取场梯度。返回 positions/faces/normals/volume/
  area/h/degenerate/gradFallback。
- auditMesh(positions,faces,{field})：欧拉/分量/边界/非流形 + 场曲率
  分布（saddleFrac/convexFrac/meanCurvP50/P95）。**MT 网格离散曲率
  不可作审计量**：完美球面鞍部占比 33%（对角剖分噪声），
  meshSaddleFrac 仅作噪声诊断；场曲率（Hessian 投影主曲率）球面
  鞍部 0%、H=1.000。
- lodTiers(positions,faces,field,ratios)：QEM 渐进链式（每档从上一档
  折叠），误差报采样 Hausdorff（点-三角）P95/max + 体积漂移。
  简化顶点 |f| 代理量随简化加深反降，禁用作判据（errFieldP95 仅参考）。
- gradientJumpAlong(field,pathPts) / projectToSurface：交界梯度跳变
  check/bypass 测量（路径点先投影到零集；采样步长须声明，步长越细
  smooth 版跳变越小、硬版不变）。
- quadrupedPrims({scale})：24 基元四足配方（躯干椭球/胸/臀/腹垂/
  颈锥台/头/吻/鼻/下颌/耳×2/前腿×2 三段/后腿×2 三段/尾，+Z 头向、
  原点地面中心、肩高约 1.05）。比例 tuned 起始带，未经独立评审。
- sdfQuadruped(THREE,{scale,k,detail,coat,lodRatio})：detail 0/1/2 →
  res 56/80/112，单 mesh（name=sdf-body），userData.sdf 带审计。
  无天然 UV（零 UV 占位），贴图走三平面/顶点色/曲率派生通道。
- assembledQuadruped(THREE,{...})：同基元逐个成网格硬穿插的 bypass
  对照版（42 mesh），交界折线/穿插线即拼装病灶。

## 实测标定（四足配方，k=0.06，立方盒边 2.76）

- 分辨率档：res48/56/64/80/96/112 → 面数 13.9K/19.2K/25.2K/39.4K/
  57.1K/77.5K（MT 面数约为 MC 的 2 倍，spec §1 旧起始带 hero
  20–60K 须按 MT 口径上修或 QEM 压回），h=0.058→0.025，生成
  2.1–5.5s（Node，含审计；浏览器 detail2 实测 8.4s）。体积随 res
  收敛 0.535→0.543（res64 起误差 <1%）。全档欧拉=2/单分量/无边界。
- 交界梯度：前腿-躯干表面路径（步长 0.005）最大转角硬 min 0.841 rad
  vs smooth-min(k=0.06) 0.067 rad，12.5 倍。鞍部面积占比 smooth
  35–36% vs 硬并集 15.5%（硬版非零来自折线邻域 Hessian 采样），
  体积 smooth 比硬并集 +2.2%（圆角添料）。
- k 剂量：体积/鞍部随 k 单调增（k=0→0.16 体积 +15%、鞍部 14%→46%
  蜡像化）；前腿间隙 k=0.12 仍未长膜（间隙场值 +0.036），可用带
  k≈0.04–0.08（躯干半径 0.29 的 14–28%），小特征 k 单独调小
  （耳 0.025/吻 0.04）保锐度。k<0.02 圆角 <1 体素等效硬交界。
- 薄特征：耳样锥台突起 r1/h≥1.8 尖端完整；r1/h≈1.35 不利对齐时
  尖端缩短；r1/h≈1.0 可断裂成独立分量（对齐决定，左右耳一断一连
  实证）。最小可信特征半径 ≈1.8h，直径 ≈3.6h——分辨率由最小特征
  反推：耳根 r=0.055 要求 h≤0.031 → res≥90（detail2 res112 达标，
  detail0/1 耳尾声明畸变风险）。
- QEM LOD（res56 19.2K 面起）：50%/25%/10% Hausdorff P95
  0.0002/0.0007/0.0034、max 0.003/0.010/0.027，体积漂移 ≤0.2%，
  拓扑全程保持。链式三档约 9s（QEM 输入面数是成本主项，
  输入 >40K 面单档 >10s 量级，生成期一次性成本须声明）。
- Taubin 收尾 4 步体积漂移 <1%、画面无可辨增益（梯度法向已光滑），
  默认关。
- 对照实渲 包外研究目录 astra-theory-kb/validation/worldforge-systems/loop-r3-{sdf,asm}-{side,threequarter,junction,
  front}.png：同机位同材质光照，拼装版颈/臀/腹/腿段穿插折线全暴露，
  SDF 版交界连续明暗过渡；SDF detail2 77.5K 面/1 draw vs 拼装
  21.4K 面/42 draw——面数换交界质量，交付走 lodRatio 0.25 压回
  ~19K 面。

## 失败模式 / 何时不用 SDF

- 蜡像化：k 过大或基元全用球/胶囊等半径堆叠——鞍部占比 >45% 或
  剪影次级转折消失即报警，先降 k 再加基元（大形先行、小特征后并，
  smin 折叠顺序影响圆角分配）。
- 薄特征（叶/布/耳尖/手指 r<1.8h）声明丢失或改拼装/放样件，
  不靠升 res 硬撑（面数 O(res²)、耗时 O(res³)）。
- 硬边机械件/建筑：圆角化是病灶，走 forms/building、机械系统件；
  需精确 UV 贴图的主体：SDF 无 UV，先切缝参数化（sparse-solver
  Tutte）或三平面，成本计入选型。
- smin/椭球场非真距离：间隙/厚度/碰撞查询会低估，查净空用硬 min
  场或解析基元距离。
- 生成耗时：hero 档秒级，逐帧/批量生成不用；姿态动画需逐姿态重提取
  （不可插值），动画主体走蒙皮路线（spec §8）。
