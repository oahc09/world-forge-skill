# atlas5 五例三轮打磨机制（2026-12-24，PARTIAL）

对象：图谱五例（圣诞小镇/晨雾路亚/雪崩/黑洞湖/万花筒）
skill 帧 vs 原作最后一列。先分析差异：五例构图机位已对齐，
剩余差距同族——表面细节密度（雪挂/鳞片/粉雪/岩纹/羽纹）
与光色剂量（偏暗蓝/偏亮/偏紫/偏暗/偏霓虹），不是构图。
每例 3 轮单变量（光色→表面密度→体积/景深收尾），trigger
预检 5/5 PASS 真组装，盲评去标签翻转自评 5/5 选打磨后
（同模型自盲弱证据，无独立评审，结论 PARTIAL）。
纯核 `adapters/threejs/detail/atlas5-polish.js`（@approx，
阈值 tuned 起始带，同场景配对用）。

## 1. 贴坡覆盖符号门（winter）
屋顶雪盖 rotation.x 符号与 building adapter 坡面相反，
雪盖反倾切进屋顶＝「板状拼贴」成因。贴坡件必须复用
adapter 坡面公式，禁凭感觉写符号。机械判：覆盖物法线与
坡面法线 dot≥0.99（`slopeCoverAudit`，负值判 sign-flipped）。

## 2. 亮面积剂量（winter）
夜雪 mean 差主要来自白色面积不足（bright 0.07 vs 原作
0.27），只提曝光洗白。判据 bright/mean 双指标，bright
比 <0.6 判 area-first 先补雪盖面积（`brightAreaDose`）。
终帧 mean 136.3/bright 0.252 对原作 130.6/0.273。

## 3. Post 管线三硬规则（winter DOF）
RT 线性域无 tone mapping：post ACES 抄引擎原公式不用
近似；模糊在 LDR 域（HDR 域摊 glow＝强 bloom 洗白）；
不走 tone mapping 的自定义 ShaderMaterial 入 RT 前逆
补偿。验收 bypass＋平坦区像素逐值对照（`postChainAudit`）。

## 4. 组装件表面约定先查（fishing）
fish 件 uv 平铺、顶点色是蓝偏乘子，不先还原纹理被静默
吃掉。贴图前查 uvLayout/vertexColorRole
（`surfaceConventionAudit`）。透明水面上的倒影/泡沫贴花
renderOrder 必须高于水面，「画了看不见」先查排序再调
alpha（`decalOrderAudit`，像素差证实）。

## 5. 飞溅三群分布（fishing/coldsmoke）
水花/粉雪靠冠状 rim＋体侧 shed＋基部 churn 三群，
均匀撒点读作雨/雪；水丝长度是雨感开关（`splashPlan`
计数精确求和）。雪云体积靠暗底影/亮核/高光冠三层＋
不规则边，单层柔边 sprite 糊进背景（`volumeLayerAudit`）。

## 6. 噪声值域与 streak 轴（ton618）
fbm 值域 [-1,1] 时旧阈值几乎不触发——定阈值先查值域，
阈值出界＝功能不存在（`noiseThresholdAudit`，触发率
均匀近似须声明）。streak 按 fall line 定轴，错轴读
等高线/木纹（`streakAxisAudit`）。盘心投影反解到原作
(.36,.16)，同心 bands 改斜流纹破靶心。提亮优先提受光
体光照不全局曝光（mean 43→67，原作 72）。

## 7. 徽章化与色相跨度（eigengrau）
徽章感＝正圆环＋硬边＋高频细纹三件套，柔化须同时动
边宽/环扰动/条纹频段（`badgeAudit`）。霓虹感来自色相
跨度（全色环）非亮度，锁色相扇区比压曝光有效
（`hueSpanAudit` 环形跨度）。扇缘渐隐朝负空间方向
alpha＋去饱和双通道（`edgeFadeAudit`），径向统一淡出
伤满幅侧。

## 8. 通则
新增随机件用独立命名种子流，共享 rng 洗牌下游布景毁
单变量对照（coldsmoke/winter 两例同坑）。密度件全局
实例化保 draw 预算。剩余差距仍资产层：照片感雪面/
鱼鳞规整/低多边形骑手/真实地形纹理/羽片扇形，
调参数补不了，登记不冒充。明细
validation/atlas5-20261224/ 各 log.md（包外）。
