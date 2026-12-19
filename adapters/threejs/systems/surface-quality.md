# surface-quality @approx

> 参考实现（可移植）：曲面质量独立诊断，几何层。背景是 ABYSS
> Material 诊断图 Grey 模式暴露口腕硬折线——diagnostic-views 答
> 「形体在哪一渲染层消失」，本件答「几何本身是否健康」，五病因
> （采样不足/折幅过大/曲率过快/自相交/法线不连续）逐项量测，
> 不靠肉眼在灰模里猜。organic-surface 等生成件产物先过本件再进场景。

## API（一句话）
`auditSurfaceQuality(geometry,{camera?,thresholds?,
maxSelfIntersectionChecks?})` 返回 `{verdict, complete, vertexCount,
triangleCount, validTriangleCount, span, bbox, metrics:{六项},
summary:{fail,warn,unverified,reasons}, thresholds, thresholdRanges,
notes, errors, invalidVertices, invalidTriangles,
nonManifoldEdgeCount}`；总判定任一 FAIL→FAIL、否则 WARN、否则
任一 UNVERIFIED→UNVERIFIED（不完整不冒充 PASS，`complete=false`）、
全 PASS→PASS。输入接受 BufferGeometry-like
（`attributes.position/normal`+`index`，或 `getAttribute/getIndex`）
或普通对象/数组（`position|positions`、`index|indices`、
`normal|normals`，扁平/嵌套皆可，无索引按顺序三角）。纯几何分析、
零外部依赖、不 import three。热力色
`makeSurfaceQualityHeatmapColors(geometry,{mode:'curvature'|
'quality'|'combined',normalize?,curvatureScale?})->Float32Array`
（蓝健康→青→绿→黄→红病灶，退化入射顶点品红信号，与
diagnostic-views 未声明显品红同约定）；`applySurfaceQualityHeatmap
(THREE,geometry,opts)->{colors,restore}` 写 `color` 属性供
vertexColors 材质消费（重载 `(geometry,{THREE,...opts})`，restore
幂等还原）；`makeSurfaceQualityAuditor(baseOpts)` 控制器
`{audit,heatmapColors,applyHeatmap,thresholds}`（别名
`makeSurfaceQuality`），固定 camera/thresholds 后逐件审计。

## 六项指标（每项 verdict+reasons+hint+统计量）
- curvature 曲率热力：内部边二面角分布（mean/p5/p50/p95/min/max）
  + >60° 热边占比 + 伞形拉普拉斯 `|邻居均值-自身|/平均边长`
  分布。p95 超起始档 WARN、超 FAIL 档 FAIL。approx：离散近似，
  非解析主曲率；有意硬边（机械件）须阈值放宽并声明。
- triangleQuality 三角形质量分布：质量
  `q=4√3·A/(a²+b²+c²)`（等边 1、退化 0）分布 + 边长比分布 +
  退化计数（q<0.01/零面积/重合顶点，任一即 FAIL 起始档）+
  细长三角（q<0.2）占比。参数曲面极点汇聚的零面积面在此现形。
- normalContinuity 法线连续性：顶点法线与入射面法线最大夹角分布
  + 接缝复制顶点法线两两跳变（同位置量化合并点）+ 零法线计数；
  无顶点法线退化为二面角代理并在 `source` 声明。分裂硬边与
  平均法线跨折两种硬折都检出。
- selfIntersection 局部自相交：包围盒均匀网格粗筛（大面进
  overflow 全配对）+ 边-面穿越/共面投影 SAT 计数，给相交对名单
  （前 32）。候选对超上限（起始档 30 万对，tuned）截断并声明
  `truncated`，截断下零检出只给 UNVERIFIED；共边相邻不误报
  （t 严格内点），恰相切不计数（approx）。
- screenSpaceEdgeLength 屏幕空间边长：相机给
  `position+fovDeg+viewportHeightPx` 用透视近似式（边按垂直视线
  估，是上界，不含透视缩短，`method` 声明）；给
  `projectionMatrix+viewMatrix/modelViewMatrix+视口` 精确投影；
  正交给 `orthographicHeight+视口`。无/不完整相机参数
  UNVERIFIED 不冒充。p95 过长=近景采样偏粗。
- silhouette 轮廓折线误差：边界边 + 剪影边（相机可见性翻转边）
  链的转角统计（直线 0、直角折 90）。转角在投影平面内量——
  三角化剪影链在 3D 里天然锯齿、转角不随加密消失，投影后才
  对应可见折线；无相机时边界边退回 3D 转角，闭合网格无相机
  UNVERIFIED。approx：非渲染轮廓像素误差；有意直角轮廓须放宽。

## 阈值（范围+起始档，全部 tuned）
`surfaceQualityStart()` 返回每项 `{range, start, failRange,
failStart, unit, provenance:'tuned'}`，`opts.thresholds` 逐项覆盖
起始档（覆盖即声明：生物软体取 range 下沿、机械硬边/直角轮廓取
上沿或更高）。起始档要点：二面角 p95 WARN 30°/FAIL 60°、热边
占比 2%、q 的 p5 0.3、退化占比 0、法线跳变 WARN 25°/FAIL 40°、
接缝跳变 WARN 35°/FAIL 60°、自相交 0 对、屏边 p95 WARN 64px/
FAIL 192px、轮廓转角 p95 WARN 25°/FAIL 45°。单题经验、跨题
未标定，阈值是提问工具不是合格线合同。

## 边界（approx）
- 拓扑按位置量化合并重合顶点（容差 span×1e-6）：接缝复制顶点
  视为同一点；近而不重合的裂缝检不出，属另一诊断。非流形边
  （>2 面共边）计数声明，二面角/剪影统计跳过之。
- 空输入 UNVERIFIED、非有限坐标/坏索引 FAIL 并计数，异常输入
  不抛错。热力色默认 p95 拉伸看分布，跨帧/跨件可比须
  `curvatureScale` 固定标尺并声明。
- 实渲/真实生成件验证 UNVERIFIED：本轮只有合成几何单测
  （63 断言：二十面体细分球面带相机六项全 PASS、无相机两项
  UNVERIFIED 不冒充、退化 FAIL+品红、两种硬折法线 FAIL、
  穿越/共面自相交检出且共边不误报、截断 UNVERIFIED、
  空/NaN/坏索引不崩、fake THREE apply/restore）。接入首个真实
  场景（口腕类生成件）时须以热力色出帧亲眼核对病灶定位，
  并按题材标定阈值起始档。
