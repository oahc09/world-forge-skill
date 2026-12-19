# forms/tree @approx recipe 驱动阔叶树

- 病灶:包内阔叶树只有 vegetation-system 团块冠(下暗上亮多团位移)与
  pine/palm 专形件,无参数化乔木——换树种只能新写几何,冠形/枝序/叶量/
  秋色/LOD 无统一 recipe 面,成林靠克隆团块。
- 溯源:原理吸收自 SamG-Coder/ProcThreeTree v2.9.0(tag commit 87a234ab,
  MIT ©2026 SamG-Coder and contributors;克隆超时被拦,经 GitHub 只读
  接口读文本,未运行/构建/测试其代码)。代码原创重写,未复制源码、
  预设表(1441 资产)与参数数值;吸收/未吸收清单见包外
  validation/proctree-20261217/REPORT.md。规格 spec/vegetation-and-forms.md §37。
- 机制:四级枝序(干→骨干枝→分叉→梢,末叉延续父轴、侧叉交替分出、
  分叉平面逐级转);黄金角方位;冠形剖面函数 round/oval/umbrella/
  weeping(u→伸展倍率,树种=recipe 组合);半径 Murray 式逐级递减+
  枝基 collar 膨大+干基 flare/纵脊+地表放射根;叶卡沿梢分布(折 V
  中脉+尖下弯,非冠内撒点);冠层体素 AO(叶密度入场自上而下传播,
  冠内暗外亮);秋色进程(曝光=高+外+斑块噪声定每叶 onset,绿→金→
  晚期色);habit 年龄/生境变换 sapling/old/windswept(参数平移);
  独立种子流(每骨干枝按 seed+index 派生,增枝不移旧枝;叶流与木流
  分离,改叶密度不动骨架)。
- 结构 LOD:`lodPlan(recipe, factor)` 纯计划——木按层级降段/边、细梢
  先消失骨架保留;叶按黄金比 lodRank 嵌套子集抽稀(低档⊂高档不跳位)
  +放大补偿投影面积(keep^−0.43 封顶 2.4)。与 systems/lod-system
  (屏占比分档/迟滞)互补:本件出几何保留计划,那件定何时切档。
- 用法:`makeTree(THREE,{height:9,seed:7,crown:'round',autumn:.4})`;
  远景 `makeTree(THREE,recipe,{lodFactor:.12})`。纯核
  treeRecipe/crownProfile/branchPlan/leafPlan/canopyAO/lodPlan/
  auditTree 不依赖 THREE。子 mesh 名 wood/foliage 供重绑材质。
- 面数实测(默认 round H=9):全档 122k 三角(叶 11220×8+木 32.7k)、
  lodFactor .12→39.1k、.01→9.4k;hero 档重,成林用 .12 以下+原型克隆。
  单测 tests/tree.test.mjs 30/30(确定性/枝独立性/半径单调/嵌套子集/
  秋色单调/体素 AO 内暗外亮/LOD 封顶/冠形身份)。
- 验证:validation/proctree-20261217/ 三拼图(四冠形+秋色 / LOD 四档+
  骨架 bypass / sapling·成年·old·秋色进程)亲眼核图;独立盲评未做
  PARTIAL(盲包见该目录),真实 GPU 帧时间 UNVERIFIED(SwiftShader)。
- 边界:叶卡无 alpha 叶形贴图/叶脉,近景(<3m)见卡片;冠顶偏平、
  层盘感残留(骨干枝分层);无风动(风走 grass/motion 或场景层 shader
  注入)、无 impostor 烘焙、无树皮 PBR 图(顶点色+纵脊近似);
  针叶/棕榈仍用 forms/pine、forms/palm,灌木花草用 vegetation-system。

- 尺度/预算纪律（Autonomous8 T3）：标定 H=9 全档 122k 三角/株，成林 lodFactor≤.12+原型克隆并在 declare 算件数×单株账；单资产总三角超 declare 预算 perf 门 OVER。等比放大出 0.4–2.5x 同 pine 尺度纪律。
