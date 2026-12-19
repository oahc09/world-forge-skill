# vegetation @approx
- 来源题:mat2/kyoto-bamboo
- 独立评审:材质3.5首达
- 适用条件:叶卡纹理去饱和(亮度载形/实例色载层)+竹节几何凸环对齐纹理+密度梯度实例化
- 已知失败模式:纹理×实例色双重相乘=饱和塑料;前景叶卡可见矩形边;alphaTest防排序
- 片段:vegetation.js(自写提炼,非原文拷贝;THREE由调用方注入)
