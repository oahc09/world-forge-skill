# swash-detail @approx PARTIAL

> 参考实现（可移植）：理论/参数见 spec/swash-system.md §10，本文件只留用法与验证记录。
来源: 2026-12-18 swash 深入轮，机制提炼自 Zicore/swash（MIT）公开原理，原创重写；单测 tests/swash-detail.test.mjs 64/64
精确度: @approx PARTIAL 五项机制成立（前锋重建/detail bank/transit账本/石周冲刷/rills），实渲 validation/swash-deep-20261218/detail（未随包），未独立盲评 PARTIAL 不摘

## 机制
- 前锋重建 reconstructBore1D/Field：RH bore 速度、滚筒长~6·涌高、趾位二分保体积、Fr 门控 undular、干滩舌尖分支；只重建呈现面不回馈求解器。
- detail bank createDetailBank：bank[cell]≡detail 子格体积和（hidden 份额），foldMean 消双记账，侵蚀先吃 hidden，Nyquist 波长拒绝。
- transit createTransitLedger/planTransitPath：Dijkstra 上坡代价+有限速包裹+切分+不可达拒绝；价值是方向性/守恒/到达确定，非速度。
- 石周冲刷 applyScourStep：势流放大/马蹄涡/尾流，平衡深~1.25D×往复折减，只深不填，淤积+出口账闭合。
- rills growRillNetwork/applyRillsToBed：最陡下降+惯性、汇流捕获、水力几何断面、沟口扇；建议刻入 detail bank 非主网格。
dose=0 恒等 bypass；改床面者全返回体积账。
