# gi-system @approx 全局光照(间接光)系统层

> 参考实现（可移植）：理论/参数见 spec/render-systems.md §9，本文件只留 Three.js 用法与验证记录。

病灶: 只有 IBL/半球光 = 全场同一份环境光，红墙旁地面不带红、檐下与空地
同亮，阴影侧均匀灰——"没有 GI"的读感。`gi-system.js` + 纯函数核单测
`tests/gi-hdr.test.mjs` 11/11，THREE 注入。
精确度 @approx: SH 投影/求值解析式，探针密度/混合/曝光带为起始预算须标定。

## 三件

1. **SH L2 辐照度探针网格** `makeProbeGrid({min,max,counts})` →
   `captureProbes(THREE, renderer, scene, grid)`（CubeCamera 16px HalfFloat
   HDR 线性捕获、临时关 tonemap/输出变换/旧 env 防反馈，读回 6 面投影
   9 系数/通道）→ `applyProbeGI(THREE, scene, grid, {strength})`
   逐 mesh 按世界中心三线性混合，注入 `indirectDiffuse += albedo×E(n)/π`。
   一次捕获 ≈ 一次反弹漫反射 GI。与 scene.environment 分工：IBL 管镜面+
   远景，探针管近场反弹染色；同开须降 env base 防双份环境光。
   `userData.noGI` 豁免；静态捕获，动态光/物须重捕。
   捕获成本：阴影图冻结内置；小件密集场景另传 `hide`（捕获 LOD
   隐藏小件）+ `simplifyMaterials:true`（Physical 换 Standard 共享
   贴图捕获后恢复），三件缺一捕获可达数分钟（茶馆 held-out 实证，
   三件后 36 探针 5.1s）。
   漏光治理：`captureProbes/applyProbeGI` 同传 `occluders`（AABB 隔墙
   列表）——墙内探针剔除、穿墙探针权重清零并同侧重归一、可见不足
   回退最近同侧探针；默认逐顶点采样（接收面须细分并在隔墙处切分），
   `mode:'mesh'` 为小件旧档。返回审计对象（meshes/vertexMeshes/
   invalidProbes/occludedWeight/fallbackSamples）。
   预算标定 `ambientStrengthCheck({ambient,strength})`：ambient×strength
   二维表（黄昏窄巷 6×5 实测拟合，spec §9.2），返回预测全场增量、
   是否破 +10% 双份线、双向上限与 strengthAloneOver（降 ambient
   救不回的超预算）。线内推荐 a0.12–0.2 / s0.8。
   阴影墙分档 `ambientForShadowWall({shadowWallShare,ambient,strength,
   bounceFill})`：ambient 下限按阴影墙占比分档（wall 档 0.35–0.55
   须 ambient 0.32–0.45 或 0.20–0.30+bounceFill），双份线只管上限
   （茶馆教训，spec §9.2）。
2. **一次反弹填充** `bounceFill(surfaces)`：主导反弹面（地面/大墙）
   出射度推导方向填充，色随反弹面。无探针廉价档，强度 ≤ 主光 0.25。
3. **自动曝光** `autoExposureOffset(luminances)` 几何均值锚中灰 0.18、
   钳 ±2 档 + `adaptExposure` 时间常数平滑（亮适应 0.4s/暗适应 1.2s）。
   与 EV 基准分工：只做档内适应，不救价值场塌陷。

HDR 前提：探针捕获与 post 链都要求线性 HDR 缓冲——post-system
makePostChain 已显式声明 HalfFloat RT（不靠 three 版本默认值）。
