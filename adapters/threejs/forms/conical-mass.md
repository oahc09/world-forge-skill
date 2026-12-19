# forms/conical-mass @approx 锥形团块破锥件
- 病灶:火山/干草垛/岩塔/锥松做成正圆锥——等半径剖面+直边剪影+峰顶居中,评审原话"光滑三角锥,只是大小颜色错开"。贴纹理救不回,破锥全在形体层;表面平色时破锥亦不可见(volcano-camp 实证)。
- 五件:峰顶偏心 0.08-0.18R(近顶回落 38% 防巫师帽钩)/肩部平台 1-2 道/径向叶瓣 3-5 瓣幅 13-24%/冲沟同源/裙边外张凹裙。零贴图,顶点色 sRGB 创作线性写入。
- 表面着色同源 conicalSurface:同一 patch/rib/gully 场驱动半径位移+岩层分带(有效高程被沟下切扭曲,层底檐影)+沟暗+棱脊提亮+裙边碎石+植被汇聚+雪舌下延;着色另起噪声=贴花。surface=0 平色负对照。审计 conicalSurfaceAudit(shadeStd/沟-明暗相关/分带数)。
- 形体语言去重 shapeLanguageAudit:同图锥族件(火山/帐篷/草垛/锥松/篝火)≥4 或重量份额>.55 判 TRIANGLE_SOUP,DEDUPED 须锥族≤2 且异族配重≥2 族;declare 阶段拦截,换色不算去重须换剪影族。
- 变体 volcano/haystack/spire/mound;palette rock/straw/grass;snowline/veg/surface 参数。原点地面中心,底部埋地,cast/receiveShadow。
- 纯函数核 conicalPlan/conicalRadius/conicalSurface/conicalAudit/conicalSurfaceAudit/shapeLanguageAudit;审计含正圆锥负对照。单测 tests/composition-conical.test.mjs。边界:单体件,成林/山群靠多实例错落+distant-ridge;近景表面细节仍须材质层。
