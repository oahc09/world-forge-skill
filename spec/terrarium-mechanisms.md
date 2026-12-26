# Terrarium 嵌套透射盒阵列（PARTIAL）

来源：webgpu.toys/terrarium（Luis Bizarro，快照 2026-12-25 复核官方一句介绍，计数口径=官方介绍文本、作者自述：A floating garden of 125 cubes，frosted glass softens outlines of brass frames, moss and tiny flowers；raw WebGPU/WGSL 无 Three.js。125 立方体/黄铜框/苔藓小花构成补记于此，台账 §82 当时未记）。本体画布空壳
未实机、交互未知，不硬编。无许可声明，只学思想原创 detail/nested-transmission。

## 分工
磨砂粗糙透射光学（transparent-media）、容器介质（aquarium）、
植被/黄铜材质/实例化已有不重做。缺组装账：
1. variantAssign：内容变体均衡分配（计数差≤1）+种子洗牌，同种子可复现。
2. shellBlurRadius：模糊角随粗糙度×厚度增长、随距离减小。
3. transmissionOrder：嵌套透射盒互不可见，内容先渲、壳一遍由远及近、
   框最后；overdraw 面积账超预算报 withinBudget=false。
4. softHardContrast：框-壳亮度差须读得出（硬轮廓）、内容-壳差须小
   （糊成色块），软硬对比即看点，两项分别判不取平均掩盖。
PARTIAL：未实渲，125=5³ 为推断，阈值起始带未标定。
