# forms/factory @approx PARTIAL 工业厂房构件组装骨架
> 规格:spec/coverage-gaps.md §4。状态 PARTIAL:已实渲标定2026-12-17(§5)/未独立盲评。
- 病灶:厂房只有尺度表一行,民居 building 冒充即错。本件身份四件:锯齿屋顶(斜坡板+竖直高侧窗玻璃面交替,节距=柱距模数对齐)、Pratt 桁架杆件表、锥台烟囱(裙边+收分+箍环+口沿)、正交管道(直管+弯头球+支吊架等距);另窗带凹进竖棂/卷帘门/可选筒仓。构件按材质合并压 draw call,复用 forms/kit merge/M4。
- API:`factoryPlan/sawtoothRoofPoints/trussMembers/chimneyRadiusRatio/pipeRun/factoryAudit` 纯函数核(pipeRun 审计非正交段);`makeFactory(THREE,o,mats)` 返回 Group(子 mesh 按材质命名 factory-*,`userData.plan/audit`)。原点地面中心,长轴 X,正立面+Z。
- 参数起始档 estimated:bayWidth 9m/roofRise 2.6m(屋面坡约19°)、烟囱高34m 长细比约10;墙面材质叠 building-material-system。标定2026-12-17:起始档全成立(锯齿/高侧窗/烟囱/桁架剪影可命名);取景按烟囱高(≈墙高×5)定距。
- 边界:桁架无节点板螺栓、无室内结构设备、无锈蚀磨损场。单测 tests/coverage-gaps.test.mjs 工业厂房段。
