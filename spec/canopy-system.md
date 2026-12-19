# 叶幕系统 Canopy（通用植被生成，PARTIAL）

回答：林分尺度叶幕为什么读作一堵暗绿墙、怎么用结构而不是纹理治。
生成件 systems/canopy（纯核+Three 参考实现），单测 tests/canopy.test.mjs。
证据 validation/canopy-20261218/diag-system/（包外）：红杉 C 与参考图
量测 + 六假设对照渲染 + 四指标数值。PARTIAL：单题材（针叶林）实渲、
未独立盲评、真实 GPU 帧时间 UNVERIFIED。

## 1. 诊断结论（2026-12-18，红杉 representation4）

叶墙不是密度不够，是空隙没有被生成。C 场景为杀天空带在背景撒
150 张 5–10m 喷雾卡（z −72..−46）+110 张中景卡，冠内簇均匀分布，
结果上半幅亮天空占比 0.11%（参考 13.3%）、边缘密度 0.008
（参考 0.245，约 30 倍）、最大暗绿连通块 4.1% 画幅（参考 0.14%）。
六假设判定详见证据目录 report.md，要点：剪影/天空/逆光三项成立
（主因），分层与雾为放大器，LOD 不是病因但补偿过头会复发成墙。

## 2. 层级与空隙一等实体

Forest > Stand > Crown > Branch > Cluster > Leaf 六级，语义 ID
逐级上链（cluster.crownId/branchId/standId），独立种子流分层派生，
改一层剂量不漂移其余层（配对归因前提）。

空隙先于叶簇生成，四类尺度谱：
- window 大窗口（林隙）：stand 级椭球，半径 0.11–0.28 树高；
  窗内冠被压高收冠（生态），不只是簇级筛子——筛子会被后排冠填回。
- branch 枝间隙：冠内方位扇区×高度带，内半径外才切，保干周结构。
- cluster 叶簇空隙：冠内小椭球洞，半径 0.30–0.66 冠幅。
- translucency 透光薄区：不切除，簇收缩+transmission 抬升，
  逆光时读作透光叶幕而非洞。
簇经空隙场过滤：核内按 cut 概率拒绝、缘带 rim 抬 transmission
（孔缘受光）、薄区收缩。gapDose=0 即叶墙 bypass 对照，禁删。

习性 conifer/broadleaf/umbrella 只给参数起点（冠始高/冠幅比/
轮生枝数/垂枝/簇扁率），树种=recipe 组合非物种表。冠竞争放置
（最小距∝冠幅和）+竞争压高；枝半径 Murray 标度（复用
systems/branch-curve murrayRadii）。

## 3. 四指标（canopyMetrics，视向正交投影光栅）

分母是冠包络并集面积，不是全画幅（防构图稀释）；报告须带 cellM。
- skyVisibleRatio：包络内未被簇圆盘覆盖比。起始带 0.12–0.45
  （密林下沿/疏林上沿，estimated，须按参考采样定靶）。
- maxContinuousOcclusion：最大遮挡连通块面积/占比+最长横贯 m。
  占比 >0.55 量级即墙（单题标定，非物理常数）。
- gapScaleDistribution：包络内空隙连通块等效边长分布
  （<0.5/0.5–1/1–2/2–4/>4m 五箱+中位/p90/最大）。健康叶幕
  四箱都有量；只有小箱=针孔噪点，只有大箱=秃。
- silhouetteComplexity：遮挡周长/√遮挡面积。只在同 cellM、
  同视向下可比；升=剪影更碎，不等于更好看。
实测（seed7 默认针叶林 42 株）：gapDose 0→1 天空比
0.184→0.259、最大遮挡占比 0.554→0.488、最长横贯
37.1→27.3m、周长比 29.1→36.7、最大空隙 6.1→10.6m。

## 4. 遮挡共享（一场三用）

buildOcclusion 沿太阳把簇投影到地面成光学深度 tau 场
（增量∝簇面积、透射簇打折、高斯核半径=簇半径），
transmittance=exp(−tau) 是唯一事实源：
- 地面光斑 groundDapple：场采样即直射透射率；
- 树干受光 trunkLight：干上点沿太阳回投到地面场采样；
- 体积光束 lightShafts：透射率局部极大且与环带对比
  ≥0.26 且环带均值 ≤0.74 才出束（全透空地/无对比不出束，全亮不假装），束轴沿 −sun，
  落点与光斑亮处同位（单测断言一致性）。
三处各写噪声=光斑/束/干光互不对位，是叶幕场景常见假感来源。
消光系数 extinction 起始 0.28（tuned），改它须同看三处。

逆光透射（材质层）：align^5（视线对准太阳）×簇 transmission
（薄区/孔缘/外缘烘焙）×强度，透射色由叶色提纯非白光；
emissive 全冠抬亮是反模式（荧光绿，红杉 v2 实证）。

## 5. LOD

canopyLodPlan(keep)：簇/叶按 lodRank 嵌套子集（低⊂高），
边缘/孔缘簇 rank 偏低先保剪影与空隙；半径补偿 keep^−0.22
封顶 1.55——补偿过头（首测 keep^−0.35 封顶 1.9）低档天空比
0.146→0.040 把空隙填回墙。空隙是缺席，全档一致，这是低档
不糊墙的结构原因。何时切档仍 systems/lod-system 定。
实测 keep 1/0.4/0.15 天空比 0.259/0.237/0.230。

## 6. 预算与边界

默认 42 株针叶：簇约 1.1 万（交叉三卡 6 三角/簇）、枝段约
5.6k 实例、draw 5（簇/木/叶/光斑/光束各 1）。maxClusters/
leafBudget 硬顶截断并在 stats.truncated 声明，不静默。
边界：簇是 alpha 喷雾卡非真针叶实例，近景（<5m）见卡；
无风动（走 grass/motion 或场景 shader）；干无树皮 PBR
（物种校正账见 representation-routes 资产三账）；地面光斑是
烘焙场纹理非真阴影，与 shadow map 同开时注意双计——
光斑当直射透射底、阴影图只补近景细节，或二选一。
单株细节 forms/tree、层塔 forms/pine、低模七类
systems/vegetation-system 不被本件替代。
