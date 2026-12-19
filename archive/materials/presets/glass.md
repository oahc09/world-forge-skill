# glass @bound
- 来源题:cand/material-hero
- 独立评审:玻璃3.8
- 适用条件:MeshPhysicalMaterial clearcoat1 opacity.42 env2.2 depthWrite false;边缘件opacity.75+emissive微光
- 已知失败模式:排序穿帮;无envMap灰雾;castShadow须关
- 片段:glass.js(自写提炼,非原文拷贝;THREE由调用方注入)
