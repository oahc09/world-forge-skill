# systems/canopy @approx PARTIAL 通用植被/叶幕生成件

- 病灶:林分叶幕读作暗绿墙——喷雾卡均匀撒满+背景叶墙补密度,
  无天空窗口/枝间负空间,逆光靠 emissive 糊(红杉四路线同撞,
  spec/representation-routes.md 结论 5)。本件先生成空隙再填叶。
- 规格:spec/canopy-system.md(层级/空隙四类/四指标/遮挡共享/LOD)。
  证据 validation/canopy-20261218/diag-system/(包外,六假设诊断)。
- 机制:Forest>Stand>Crown>Branch>Cluster>Leaf 六级 ID 上链;
  空隙 window(压冠)/branch(扇区)/cluster(洞)/translucency(薄区)
  先行,簇经空隙场拒绝/收缩/孔缘提 transmission;竞争放置+压高;
  枝半径 Murray(复用 systems/branch-curve);遮挡 tau 场一场三用
  (地面光斑/树干受光/体积光束落点同源);逆光透射 align^5×
  transmission 注入;LOD 嵌套子集+半径补偿封顶 1.55。
- 用法:
```js
const { generateForest, makeCanopy, canopyMetrics, auditCanopy }
  = await import(A + 'systems/canopy.js');
const forest = generateForest({ seed: 7, habit: 'conifer', trees: 42,
  gapDose: 1, leafBudget: 24000, sunDir: [0.42, 0.74, -0.52] });
const { group, stats } = makeCanopy(THREE, forest,
  { keep: 1, withShafts: true, withDapple: true });
scene.add(group);
console.log(canopyMetrics(forest)); // 四指标,分母=冠包络
```
  纯核 generateForest/gapFieldAt/canopyMetrics/buildOcclusion/
  groundDapple/trunkLight/lightShafts/canopyLodPlan/auditCanopy
  不依赖 THREE。gapDose:0 为叶墙 bypass 对照。
- 成本:默认 42 株簇约 1.1 万、draw 5、三角估算约 14 万;
  maxClusters/leafBudget 硬顶截断 stats.truncated 声明。
- 验证:单测 tests/canopy.test.mjs;实渲对照(空隙开/关、剪影、
  分层、逆光/顺光、高低 LOD、关雾)见证据目录。未独立盲评,
  真实 GPU 帧时间 UNVERIFIED(SwiftShader)。
- 边界:alpha 喷雾卡近景(<5m)见卡;无风动;干无树皮 PBR;
  光斑烘焙场与 shadow map 同开防双计;单株 forms/tree、
  层塔 forms/pine、低模七类 systems/vegetation-system 分工不变。
