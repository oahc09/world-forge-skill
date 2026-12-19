# gradient-sky @bound（2026-12-17 P1 降格：极简档，非主路由）
- 定位:仅纯渐变+太阳盘的极简天空(无云/星/银河/月盘/预设),低预算或背景被遮大半时用;
  主推替代件 systems/skybox(四段渐变+日月盘+fbm云+星空银河+预设,sunDir 与 lighting 同源)。
  本件不删出包(可回滚),新场景默认走 skybox。
- 来源题:cand/material-hero+fix5/starry-night
- 独立评审:starry-night总3.60全批最高
- 适用条件:BackSide球壳四段渐变+太阳盘pow700+辉光pow10;fog:false depthWrite:false
- 已知失败模式:地平线与雾色不一致露馅;太阳方向须与主光一致
- 片段:gradient-sky.js(自写提炼,非原文拷贝;THREE由调用方注入)
