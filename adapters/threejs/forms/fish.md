# forms/fish @approx PARTIAL 海洋生物鱼/鳐+群游骨架
> 规格:spec/coverage-gaps.md §2。状态 PARTIAL:已实渲标定2026-12-17(§5)/未独立盲评。
- 病灶:鱼只有斑纹/鳞片材质层,无形体件,椭球+锥尾读潜艇。本件:站位双剖面放样(峰位前置/尾柄收窄/侧扁截面)+叉形尾鳍/背鳍/胸鳍扇+反荫蔽顶点色;鳐型宽扁盘+鞭尾+翼面拍动近似;行波摆动振幅∝t^1.8 头近不动。
- API:`fishPlan/fishProfile/swimOffset/tailFinOutline/fishAudit` 纯函数核;`makeFish(THREE,o,mats)` 返回 Group(头朝+X,`userData.update(time,phase)` 摆动更新);`createSchool/stepSchool/schoolAudit` boids-lite(分离/对齐/凝聚+软边界,确定性);`makeFishSchool(THREE,o,mats)` 返回 `{group,state,step(dt),audit()}`。
- 参数起始档 estimated:鱼 heightRatio .30/widthRatio .16、鳐 .08/.95(2026-12-17标定:翼缘变薄修馒头盘),boids cohW.2-.3/aliW1.0-1.4(默认cohW.45小bounds读鱼球),swimFreqHz 1.6、尾尖摆幅 .10 体长;真实种属按参考重算。鳞片叠 tissue-system、斑纹叠 pattern-texture、水下光场归 water-system。
- 边界:鳐翼面波状推进未标定、无鳃盖/眼几何、boids 无避障/水流耦合。单测 tests/coverage-gaps.test.mjs 海洋生物段。
