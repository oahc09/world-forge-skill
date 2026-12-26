# Residen3d 等四链接吸收（PARTIAL）

来源：用户 2026-12-25 四链接。逐个证据边界：

1. **Residen3d**（github.com/palamudin/Residen3d，核心 MIT，benchmarks 第三方逐项）：860 文件分层只读，核心全文、benchmarks 结构读，打包 HTML/源码正文/qa/logs/二进制未逐行，性能数字作者自述未亲验，不复制代码。
2. **sonic0828 烟花帖**：全文读通，四项目核 README；真增量仅 Jeff FX 16 分型与确定性导出链，其余经典粒子重复。
3. **Bisāt 飞毯**：文本只得标题+键位，代码画面0，候选耦合未证实，只登记待浏览器补查，不吸收机制。
4. **Transient Santa of the Deep**：只得标题作者一句简介，画面/合约未证实，只登记，不吸收。

已有重复不重做：instancing/SoA/打包/消融/WebGPU/烟花粒子核。
真新补十件，纯核 detail/residen3d：

1. **GPU常驻命令包**：状态住VRAM，CPU每帧只发有界命令包，状态回读判fail。
2. **workgroup聚合剔除**：组内聚合后至多一次全局atomic，可见数直写indirect零回读。
3. **两阶段Hi-Z**：上帧可见集建金字塔、当前相机测其余、新可见同帧补画防popping。
4. **compute光栅三档**：按屏幕面积分流小/协作/硬件，档界单调不重叠。
5. **状态拆数组绕上限**：单buffer超限必须拆分且总字节守恒。
6. **上传ring回退**：staging ring全忙回退writeBuffer，不许丢帧数据。
7. **GPU计时失效语义**：池满/逆序样本丢弃不复用旧帧，报告有效样本数。
8. **单源双目标核**：一份数值源生成CPU/GPU两份，哈希/版本不一致判漂移。
9. **烟花16分型清单**：具名形态checklist，缺型明说不冒充全覆盖。
10. **sprite导出契约**：pivot/fps/nearest/透明/同种子同像素/golden摘要齐全才交付。

验收单测解析/不变量/负对照；未实渲无真GPU，PARTIAL。
