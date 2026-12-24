# TsubuNova 玩法触发增量（PARTIAL）

来源：github.com/HarukiExplorer/tsubunova（MIT）只读，main 8873d8d/
v5.0.1。粒子本体 2026-12-18 已吸收（台账 §18，63 项），不重做；
编辑器产品层（部件表/节点图/导入管线/音频生成/Live Link）不吸收。
源仓 Z-up 厘米，本包 Y-up 米制，参数不直抄。原创实现
detail/tsubunova-increment。粒子线停线≠达标，本次不构成重开。

## 真缺口四件
1. 技能信号路由 createSkillSignal：charge 蓄力时长→强度封顶、release
   锁定、hit/guard/ground 终端只认一次、cancel 中断防池化挂着泄漏、
   乱序/未知信号返回 false 不改状态。
2. 武器拖尾 weaponTrail：每帧 grip/tip 两点、persistence 裁剪、
   静止不出拖尾、传送清历史（跟随真实武器轨迹，非预设弧线）。
3. Cast 拦截 castIntercept：抛物线对移动球首次接触扫描+二分，
   命中/未命中分支时刻。
4. 聚集 gatheringPos：粒子螺旋收向可移动发射点，蓄力保持超单粒子寿命。
登记未做：网格粒子碰撞（大件单独立项）、五档质量派生多视角审计、
分支提取、flipbook 导出契约、光束几何族、表面印记采样。
源仓缺陷不吸收：硬上限紧、碰撞只撞中心、印记不贴合、终端信号缺失挂着。
PARTIAL：未实渲，源仓数字作者自述未实测。
