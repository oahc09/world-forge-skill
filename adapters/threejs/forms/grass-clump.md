# forms/grass-clump @approx 草丛
- 病灶:锥体/尖刺阵列读作刺猬。草叶是薄带:二次 Bezier 中心线基竖直尖弯垂、宽度 `(1-t)^.8` 收分、V 折截面三站(中脉亮/两翼压暗)、根深绿→尖黄绿渐变。
- 簇结构:`bladePlan` 逐叶描述子(外圈叶长而垂、内圈短而扬,方位/倾角/扭转/折角逐叶抖动);根冠压扁暗团压住叶基;穗头为高叶子集顶端枯黄纺锤(`seedHeads` 比例)。
- 与 systems/grass-system 分工:grass-system 是相机锚定大面积草地(风/SSS/抽稀);本件是单簇形体件(路边/岩脚/营地前景/花坛),静态无风动——顶点带 `aT`(叶程)/`aPhase`(逐叶相位)属性,场景层可注入风弯(弯量∝aT²)而不改几何。
- 实例化:`grassClumpGeometry(THREE,opts)` 返回合并几何(顶点色+aT+aPhase)可直接喂 InstancedMesh;`scatterGrassClumps(THREE,{seed,count,radius,spacing,clump:{...},groundY})` 一份几何+抖动网格散布(`clumpPlacements`,count 保证值)→单 InstancedMesh 逐簇缩放/旋转/色差。散布 radius 与簇 radius 分开传,勿混。
- 参数 `{radius,height,blades,seed,color,dry(枯尖比),seedHeads,detail}`;原点簇心地面。子 mesh 名 blades/crown/seedHeads;散布实例名 grassClumps。
- 纯函数核 `clumpPlan/bladePlan/bladePoint/bladeColor/bladeWidthProfile/clumpPlacements` 单测 tests/forms.test.mjs。
- 实测:默认 46 叶约 0.92k 三角(叶面)/整簇约 1.2k 三角 3 draw call;散布 60 簇 1 draw call。成片草地勿逐簇建 Group,走 scatter 或 grass-system。
- 边界:叶面 DoubleSide 平面带,逆光透光未做(grass-system 有 SSS 近似);无风动/无阴影投射(接地靠根色渐变+根冠,场景层可加接触影);近景(<0.5m)叶缘无锯齿/无叶脉纹。独立评审待定。
