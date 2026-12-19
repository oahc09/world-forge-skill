# swash-audio @approx PARTIAL

> 参考实现（可移植）：理论/契约见 spec/swash-system.md §9，本文件只留用法与验证记录。
来源: 2026-12-18 swash 深入轮，契约提炼自 Zicore/swash（MIT）公开原理，原创重写；单测 tests/swash-audio.test.mjs 51/51
精确度: @approx PARTIAL 信号统计全验（周期/方向性/谱分离/ITD），听感 UNVERIFIED（无真人听测、无真实录音目标表），PARTIAL 不摘

## 机制
- createSwashAudioProbe：sim 状态→8 世界扇区×(break/swash/foam 能量+加权距离)+离散事件（break/tongue/slump，空间桶聚类+分档冷却）。
- createSwashSynth/renderSwashAudio/encodeWav：六频带噪声机制剖面混合+事件颗粒群+球头双耳（ILD+Woodworth ITD），块渲染接 WebAudio 或离线 WAV。
- analyzePcm/envelopePeriod：标定量测同件（rms/分位/谱/包络周期与 sim 周期对照）。
