# forms/tent @approx A 形脊杆帐篷
- 病灶:两块斜板拼三角棱柱=纸模型。篷布须有垂度、缝线、门洞进深,风绳须落地出帐外。
- 篷布:双坡参数网格,脊线中段下垂 `ridgeSag=height·sag·sin(πu)`,坡面肚腹内凹 `panelBelly·sin(πv)·sin(πu)^.7`+幅内微皱(边缘恒精确落位);顶点色分幅微差+坡脚泥溅压暗+近缝压暗+脊部提亮。DoubleSide。
- 三角端:站位对齐门边/门顶的绝对网格,门端按 `doorContains`(竖边+斜收尖顶)挖洞;背端顶心通风口压暗。门帘铰链在左门边,`doorOpen` 折向帐外+卷曲,内侧深一档;门洞后退 0.45m 截面三角内暗面(平面会穿坡)防看穿空壳。
- 杆件:端杆(两端外侧)+脊杆出头 0.3m 带垂度+杆头圆钮,木色合并 1 mesh。缝线压条:坡面分幅缝(幅宽约 0.75m 一道)+脊缝+坡脚包边+门边包条,沿 `roofPoint` 外偏,trimColor。
- 风绳 8 根:脊端沿轴 2+坡脚四角+两侧中点,二次 Bezier 垂线(`guyPoints`),落点地钉倾斜入地。地布薄垫出坡脚 0.15m,基色压暗。
- 参数 `{width,length,height,color,trimColor,seed,sag(0-.14),doorOpen(0-1),detail}`;原点地面中心,脊沿 Z,门朝 +Z。子 mesh 名 flysheet/ends/doorFlap/interior/groundsheet/poles/seams/guys/stakes。
- 纯函数核 `tentPlan/roofPoint/doorContains/guyPoints/seamStations` 单测 tests/forms.test.mjs(与 rock/grass-clump 共用)。
- 实测(默认 2.2×3×1.6m):约 5.6k 三角/9 draw call,detail .25 约 3.5k;含风绳占地约 4.1×5.3m。
- 边界:篷布无织纹/法线图,近景(<1.5m)靠缝线与垂度读形,织物感须场景层叠 pbr-texture;门帘单侧折开,无拉链齿/系带;内暗面是单平面非内帐,门大开近看无内里结构。独立评审待定。

- 正式材质阶段可注入 `tent(THREE,{bindSurface,mapSize:128})`，其中 `bindSurface` 从 materials/material-router.js 导入。灰模不传。篷布、端面、帘、地布、缝条、风绳、杆和钉按尺寸取图；内暗面只用于遮挡。合并件通过 userData.partCount 记录实际原件数。
