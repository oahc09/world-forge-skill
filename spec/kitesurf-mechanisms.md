# Kitesurf 风筝-绳-人-板耦合（PARTIAL）

来源：kitesurf-golden-hour.vercel.app 页面标题+操作说明（拖拽转向、
点按跳、A/D 转向 W/S 速度 Space 蓄力跳 C 相机、18 knots）。
本体空壳未实机，作者/技术栈/风筝是否入画未证实。无许可，只学思想
原创 detail/kite-rider。

## 分工
海洋/浮力/尾流、黄金时刻色温、相机跟随、冲浪与水上载具已有不重做。
缺风筝层：
1. apparentWind：表观风=真风−骑手速度，速度越快风感越变。
2. windWindowFactor：A/D 操纵风筝在风窗中的位置，中央低空功率最大，
   窗边/头顶衰减为零——转向的不是板头。
3. kiteLift：½ρv²·A·Cl×风窗因子，蓄力跳=升力累积。
4. lineSag：绳悬链线抛物近似 wL²/8T，张力越大越直。
5. chargeJump：按住时长→垂速/滞空/顶点，超上限钳制并报 capped。
6. landingCheck：落回移动波面看相对斜坡的法向冲击与板面贴合角，
   不看裸垂速。
PARTIAL：未实渲未试玩，参数起始带，18 knots 语义未证实不作定数。
