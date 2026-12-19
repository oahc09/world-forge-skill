# detail/engine-kernels @bound 引擎核（GAMES104 深学）

来源：GAMES104《现代游戏引擎》（王希 22 讲）深学——PPT 22/22 下载（01–11、13 讲提取页码锚点，12/14–22 未提取、L01 字体编码损坏乱码如实标注），Piccolo 引擎源码只读对照（用户决定不编译，只做源码对照），逐板块推导+实现+性质单测（tests/engine-kernels.test.mjs，580 断言，暴力全集/解析真值对照）。规格见 spec/engine-architecture.md。原创纯函数/小状态对象零依赖，不抄 Piccolo 源码。

用途：可见性与提交账、LOD 选级、变换/动画/固定步长运行时骨架、空间查询与资源记账的纯函数核与验收判据。

## 函数清单

- mulberry32（确定性种子 RNG）。
- 包围体/BVH：aabbOf/aabbUnion/aabbSurfaceArea/aabbCentroid/aabbOutsideFrustum（p-vertex 保守测试）/boxFrustum/buildBVH（分箱 SAH，strategy 可切中点对照）/queryFrustumBVH/bruteForceFrustum/bvhStats。
- LOD：screenSpaceErrorPx（p=εH/(2d·tan(θ/2))）、selectLOD（像素阈值选级）。
- 变换：mat4Identity/mat4Multiply/quatToMat4/composeTRS/mat4Translation/createTransformTree/setLocal/updateTransforms（脏标记双向传播）。
- 动画：quatNormalize/slerpQuat/normalizeWeights/blendPoses（半球对齐+权重归一）。
- 时钟：createFixedStepper（固定步长+累加器+maxSteps 钳制防死亡螺旋）、lerp/lerpVec3（渲染插值）。
- 空间/资源：createSpatialHash/bruteForceRadius、createResourceCache（LRU 字节账）。
- 布局/提交：integrateAoS/integrateSoA（数值等价、字节账对照）、sortDrawItems/countStateSwitches。

## 不变量（单测实测）

- BVH 剔除与暴力全集逐项一致（3 场景×2 策略×60 随机视锥）；大小混合场景 SAH 访问 76.9 节点/查询 vs 中点 94.8（少 19%），逐项测试 32.7 vs 暴力 3050。均匀分布两者接近（35.2 vs 35.8）——SAH 收益带分布条件，不恒胜。
- LOD ε=0.1m、d=10m、fov60、H=1080 → 9.353px 解析吻合，距离翻倍误差减半，选级三角数单调不增。
- 脏传播重算计数精确：首帧 5、静止 0、改子树 2、改根 5。
- 固定步长 30/60/144fps 240 步逐位一致；可变步长 bypass 终态差 0.0223；10s 巨帧只走 8 步并报告丢弃。
- 空间哈希 100 查询与暴力一致，候选 17.8/查询 vs 暴力 2000。
- LRU 淘汰序/新近度刷新/账恒 ≤预算/超预算单品拒绝；SoA 48B/实体触碰账，AoS/SoA 数值逐位等价（真缓存收益 JS 测不准，只报账不报倍数）。
- 姿态混合权重和=1、端点精确、slerp 中点 45°/四分点 22.5° 解析吻合。

## 失败模式（错题本）

- 叶节点返回全集：节点相交只是粗筛，叶内必须逐项精确测试（保守在节点层、精确在叶层）。
- 脏标记只标自身：祖先不标 hasDirtyDescendant 剪枝漏深层脏节点——双向协议。
- q/−q 不对齐半球混合抵消成零四元数；权重不归一姿态整体缩放漂移。
- 包围盒不含附属件/动画摆幅转身闪没；只记主 Pass draw 忘阴影 Pass 每光源重复提交。
- 预算无机制：draw 上限写了无剔除/合批/记账，预算只是愿望。
- 未通：材质/粒子/后处理/工具/剖析 C 级（推导理解无实现），Gameplay/AI/网络/前沿 D 级（课件未提取）；无 IK/蒙皮/混合树、无窄相约束求解、无 Pass 图实现。Piccolo 未构建（用户决定），真机帧时间 UNVERIFIED。
