# water @bound（2026-12-17 P1 降格：开箱双层近似，非主路由）
- 来源题:cand/material-hero+venice-A
- 独立评审:水4.0/venice-A总3.60(与 helpers/reflector 同源同分,本件=reflector+tint 的罐装组合)
- 定位:固定参数(512/clipBias.003/tint opacity.42)开箱池面,远景/快速原型用;
  无波浪扰动/涟漪环(旧文案误记,代码只有 Reflector+tint 双层)、无 Fresnel/Beer/泡沫/岸线。
  主推替代:一般水面 systems/water-system(四场+Fresnel/Beer/焦散/泡沫/岸线);
  倒影是主体(镜面池/运河倒影)用 helpers/reflector 原语自叠 tint/扰动层。
- 适用条件:平面水体快速原型;Reflector+半透明tint双层;texture512
- 已知失败模式:Reflector无扰动像镜子;单层过亮;移动端双倍绘制成本
- 片段:water.js(自写提炼,非原文拷贝;THREE由调用方注入)
