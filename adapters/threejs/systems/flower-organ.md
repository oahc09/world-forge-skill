# systems/flower-organ @approx PARTIAL

来源：2026-12-19 jeantimex/camellia（MIT）机制提炼、原创实现，规格 spec/camellia-mechanisms.md。单测 tests/camellia-kernels.test.mjs，未独立评审。

纯函数核：`catmullRom` 轮廓样条（端点钳制）、`rimOutline` 参数化瓣轮廓（宽度剖面+scallop 谐波+不对称，无标定地标表）、`petalSurface(params,layer,u,v)` 半径门控深度+共享喉部+free 释放+层归一化、 `sampleSheet` 通用 sheet 采样（中心差分法线、退化计数）、`seatOnTissue` 多层落座（选最接近意图深度）、`contactFlatten` h²/(h+ε) 接触压平、`goldenSpiral` 黄金角排布。

失败模式：轮廓参数 tuned 起始带，换物种须重标定；瓣间穿插无检测；无 LOD/实例化，整花复制三倍付费，进实时场景先做 canopy 式嵌套 LOD 与删结构账；深度剖面为解析发明非测量。
