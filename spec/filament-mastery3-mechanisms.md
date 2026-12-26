# Filament 吃透第三轮：未读部分（backend/工具链/samples/test/libs/后期）

来源 google/filament commit 4955d403，Apache-2.0，只读原理原创实现，未运行未复制。
五路报告在包外 validation/filament-mastery3-20261226/child-*.md。纯核 detail/filament-mastery3。

## 读了什么、没读什么（人话）
- backend 442 文件约 10.5 万行：核心接口与命令流精读，四后端（GL/Vulkan/Metal/WebGPU）读头文件加关键实现抽读；各 Driver 逐行、test 正文没读。
- 工具链：filamat 63 文件、matp 30、matc/cmgen/mipgen/resgen、filabridge/filaflat、shaders 45 精读主干；CodeGenerator 布局细节、CubemapSH 逐行没读。
- samples 74 文件 36 样品逐个登记；大文件按参数结构读；引擎本体默认行为只报到调用点。
- test 55 文件 + libs 722 文件/27 库：判图金图调度与逐库公开头读了；libs 多数函数体、生成头没读。
- 后期：PostProcessManager 头全文加关键函数、Renderer 链序、FrameGraph 全文；.mat 本体、View/Scene 只摸结构。
- 仍未读：third_party 内部、android/ios/web 平台层、MaterialX 参考实现。真 GPU、独立评审本机给不了。不称全仓逐行吃透。

## 吸收的真新机制（纯核已落）
1. 带代际句柄：身份同步发、实体后建，释放后误用当场报错（makeHandlePool）。
2. 异步完成恰好一次，取消有名 CANCELED（makeOnceCompletion）。
3. 容差树判图：逐像素差加失败占比上限，mask 救过的单独计数（toleranceTree）。补 comparison-gate 只有平均差的缺口。
4. 后期链序：SSAO/SSR 是光照输入在 color 前，TAA 线性域在 tonemap 前，bloom 只产图合成在 grading，FXAA 后、upscale 最后（postChainAudit）。
5. 变体预算代数：总程序数等于变体乘平台乘 API 乘功能级，生成前算账（variantBudget）。
6. 属性写入推导：只生成作者真写了字段的瓣（deriveLobes）。

## 登记未落（要宿主或重标定）
Noop 录制空适配器、命名 workaround 注册表、帧龄延迟销毁、金图回归套件与删除保护、确定性渲染协议、声明式扫参出图、material_sandbox 中性标定锚点、IBL 自有烘焙规格、FrameGraph 版本化句柄三件套、pad+guardBand。FrameGraph 读未写静默出垃圾等 10 条 bug 候选未运行不冒充已证。
