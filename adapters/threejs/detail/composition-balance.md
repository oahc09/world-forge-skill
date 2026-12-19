# detail/composition-balance @approx 非对称构图平衡
- 病灶:主体偏置三分点后一侧塌空,或为求稳挪回中心读呆板;平衡靠感觉调机位,镜像/换题材即失效。
- 视觉重量 w=√面积×(1+1.6饱和)×(1+1.2对比)×(1+0.6细节):面积感知次线性,小而艳 hero 可压大而灰配重。
- balanceAudit 三条件:BALANCED_ASYMMETRY=hero 偏心 0.10-0.34 且质心偏离≤0.09 且配重比 0.35-1.45 且纵向错层≥0.10;负对照 CENTERED_STATIC/LOPSIDED/COUNTER_DOMINATES/EDGE_TIPPED 分开判,不平均。
- asymmetryPlan(heroSide) 迁移:配重异侧三分区+纵向错层+重量带 0.45-1.25×hero+引导线方向+负空间象限;镜像只翻 side 符号。
- pixelBalance 截图复算:显著性(饱和+价值偏离)质心与左右比,declare 元素表与像素口径双查。
- 单测 tests/composition-conical.test.mjs。边界:重量模型是起始标定,人脸/文字/运动方向权重未含;独立评审待新题复测。
