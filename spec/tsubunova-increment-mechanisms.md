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

## 2026-12-27 复查增量（v5.1.0，PARTIAL）
仓已更至 509 commits/v5.1.0（12-26）：定向冲击、shot replay、
技能池。只读文档层（执行风险检查未过未运行源码），原创扩件
detail/tsubunova-increment，单测 17/17，demo 四模式实渲
（water-reflect/metal-chain/soil-split/bypass）机制演示级。
5. 定向冲击 impactResponse：材质（金属火花/土碎块/水滴涟漪/冰屑）
   ×传播（连锁三跳/反射/三向分裂）×残留（烟/火/融冰独立寿命），
   法线锥喷溅 sprayDir 确定性采样；烘焙层语义，运行时碰撞伤害
   归游戏，换材质导出变体。反射 d−2(d·n)n 解析可测。
6. 回放账本 createReplay：只存蓄力/接触/瞄准/相机采样不存工程，
   分支时钟只走实际播放段，换接触总长重算；hit-stop 接触段开头
   保持姿势、cue 结束前追赶，输入时钟不停。同输入对比 revision。
7. 技能池 createSkillPool：有界并发 ticket 带代际，迟到终端不能
   结束已复用 slot 下一发，池满 ticket=0；蓄力映射 chargePowerMap
   轻点→满蓄强度/半径/音量插值（tuned 起始值）。
8. flipbook 契约 flipbookTrimPlan/atlasLayout：全帧共同偶数裁边
   保 pivot 与 gutter，空/满边不裁，子区间 loop=false，图集矩形
   row-major 排除 gutter。导出器本体（逐帧渲染拼图回读）仍 PARTIAL。
9. 网格三角碰撞纯核 buildTriBVH/traceMeshCollisions：BVH 宽相位+
   扫掠最早命中+至多 3 次接触 deflect 迭代，斜坡/墙角双命中
   无穿透单测；乘积预算门 Σ粒子×三角。只碰粒子中心；未接
   particle-fx traceWithForces，接线仍 PARTIAL。
10. 五档派生 qualityTierPlan（独立派生不叠加、锁层不削、减数
    glow sqrt 补偿）+ retentionAudit（最弱/最强视角能量比，
    <12% 警告；相机卡片可骗过须看运动轮廓）。多视角采样管线未接。
旧 PARTIAL 16 项复查：已闭合 1（透镜）/部分 11/仍 4
（双半球纹理、六轴本体、FLX2、分支提取定义），不强行摘牌。
拒绝：音效生成/MCP/编辑器/内容表。真 GPU UNVERIFIED。
