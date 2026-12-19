# camera-table @bound
- 来源题:cand/parkour-cam
- 独立评审:运动4.5单维最高/总3.60
- 适用条件:机位表IR:关键帧{pos,look,fov,t}+smoothstep插值,纯函数pose(t);诊断帧取表内点
- 已知失败模式:手写逐帧相机漂移;lookAt跳变;须全状态向量连续性审计
- 片段:camera-table.js(自写提炼,非原文拷贝;THREE由调用方注入)
