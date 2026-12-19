# metal @bound
- 来源题:cand/material-hero
- 独立评审:材质4.0(金属4.2)
- 适用条件:需envMap暗带资产配合;粗糙度阶梯 chrome.06/copper.22/bronze.34/dark.42
- 已知失败模式:无envMap时死黑;全场同roughness塑料感;roughnessMap须NoColorSpace
- 片段:metal.js(自写提炼,非原文拷贝;THREE由调用方注入)
