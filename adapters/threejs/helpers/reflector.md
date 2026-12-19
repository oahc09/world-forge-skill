# reflector @exact（2026-12-17 P1：真平面倒影主推原语）
- 定位:倒影是主体时(镜面池/运河/建筑倒影)的主推件,自叠 tint/扰动层压镜面;
  一般水面(波浪/Fresnel/Beer/泡沫/岸线)主推 systems/water-system(反射为天空梯度 R1,无近景倒影);
  materials/presets/water 是本件+tint 的固定参数罐装组合,已降开箱近似档。
- 来源题:cand/material-hero
- 独立评审:水4.0
- 适用条件:three/addons Reflector clipBias.003 tex512;叠tint层压镜面;?noreflect开关做bypass对照
- 已知失败模式:与透明物排序;性能双倍;斜面不可用(平面限定)
- 片段:reflector.js(自写提炼,非原文拷贝;THREE由调用方注入)
