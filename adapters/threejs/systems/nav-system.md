# nav-system @approx
状态: PARTIAL（未独立评审，真 GPU/真机 UNVERIFIED；分级见 spec/astra-gallery-mechanisms.md §15）

> 参考实现（可移植）：理论/参数见 spec/astra-gallery-mechanisms.md §3，本文件只留用法与验证记录。
来源: 2026-12-19 Astra Worlds 画廊提炼（机制证据世界见规格 §1；数值全部为本包自选起始带，不取自任何作品）;
单测 tests/nav-system.test.mjs（断言数运行取，不存放）,独立评审待定,未实渲验证。

## 机制（纯函数核,零依赖）
- **距离场 distanceField**: 两遍 chamfer(正交 1/对角 √2)多源距离变换,mask≠0 为源;
  既是导航的离墙间隙场,也是地形的岸距场——多系统读同一份数据防漂移。
  失败模式:chamfer 是欧氏近似(对角误差≤8%),要精确欧氏得换 exact;mask 尺寸不符抛错。
- **流场 buildFlowField/flowDir/needsRebuild**: Dijkstra 积分场+8 邻方向场(对角 √2,
  禁切角:对角边目标格+两侧正交邻格须均通——旧版漏查目标格斜穿进墙,第4轮I组修;
  passable 对称+边权恒正+flow 只走 dist 严格更小邻,沿 flow 逐格必达不踩墙);headingPenalty 给「偏直指目标」的边打折压锯齿
  (边权恒≥0,Dijkstra 仍合法;开 penalty 后 dist 是带罚代价不是格距)。内部 dist 用 Float64
  (Float32 存储会让 stale 判定误杀扩张,大网格误报 unreachable),返回仍 Float32Array。
  headingPenalty∈[0,1e6]（第6轮M组量级守卫:1e308 时 dist 转 Float32 成
  Inf 而 unreachable=false,口径打架;1e6 时 dist≤2e6·N 恒在 Float32 有限域）。
  目标格 dist=0,封死区 Infinity+unreachable 标志;
  跨格/障碍版本变号才重算(均摊近零)。目标落在障碍上抛错。
- **视线抄近路 losClear/losShortcut**: 保守 Bresenham 通视(对角步同时查两侧正交邻格,
  杜绝两墙夹缝穿行)则贪心直连;端点不变、长度不增。losClear 方向无关
  (第4轮I组决策:双向 Bresenham 取与、取更严一向;单向选格随方向变曾 2.2%
  格对不对称,losShortcut 腿通视随路径方向翻转)。比 A* 轻;多层立体场景不适用。
- **车道流 laneFlow/polylineAt/cargoVisible**: s=(i·gap±t·speed) mod length 一行无限
  队列(#47),入向取负号;polylineAt 按弧长取点+单位切向(闭合回绕);
  cargoVisible 环上窗口显隐(背粮回巢叙事)。折线拐点处切向跳变是失败模式。
- **预定刷怪表 spawnSchedule/activateSchedule**: 开局整表生成(时刻/车道/类型,
  mulberry32 确定性),运行时只按时刻激活+游标推进——难度调整=改表、同种子=回放(#10)。
  activateSchedule 前提 table 按 t 升序(spawnSchedule 产出恒升序,自备表先排序)。
  duration∈(0,86400]s 须有限（Inf 时生成循环永不退出;上限防误传毫秒生成巨表）。
  起始带:间隔=1/rate×(1−0.4·进度)×(0.75+0.5·r),后期线性加密±25% 抖动。
  kinds 权重和溢出时按最大值归一（第6轮M组:weight=1e308×2 旧版整表全落
  最后一类;未溢出除数=1,既有种子表逐位不变）。
- **波次 wavePlan**: 每加 1 人 count+50%、radius×√(n/base) 密度守恒(#72 √count 量级)、
  interval÷(1+0.25·(人−1));wave 每级 count+15%/interval×0.9(封底 0.4×);
  角向 2πk/n+时间 itv·k/n 错相,防齐刷一波全灭。
- **听觉 noiseLevel/heardBy/occlusionCutoff**: 玩家声音事件即敌人听觉(#35),
  音频与 AI 共用同一事件。可闻半径起始带 sneak 4/walk 8/run 16/gunshot 60 米
  (每档×2≈等响距离翻倍;枪声脉冲高两个量级);声强 1/(1+(d/r)²) 对 threshold 判听;
  r 是声强=0.5 的半响距离不是可闻半径,实际可闻距 audibleRadius=r·√(1/threshold−1)
  (threshold=.3 时≈1.53r,heardBy 返回该字段)。
  noiseLevel 未知 mode(含 'constructor' 等原型链键)抛错,不返原型链对象。
  遮挡墙数→低通截止 18000×0.12ⁿ、下限 400Hz(每面薄墙按降约一个量级估,低频衍射穿墙防全闷)。
  口径分工:本件 occlusionCutoff=AI 听觉判定截止(w=1→2160Hz),audio-scape occlusionModel=
  渲染低通(d=0,w=1→4571Hz),差一倍是分工勿互换。
  坐标约定:网格/流场/LOS 用 (x,y) 格坐标,polylineAt/leadActor 用地面 (x,z),
  heardBy/purePursuit/recycleOutOfView 用平面 (x,y)+yaw 自 +x 起(逐函数表在 nav-system.js 文件头)。
  本件全部 yaw 是 heading 族;喂 camera-feel chaseStep（自 +z 起）先过
  headingToCameraYaw(yaw)=π/2−yaw,直喂误差 π/2−2yaw 且转向反转（第3轮G组,spec §15 第6项）。
- **纯追踪 purePursuit/curvatureSpeedLimit**: 前视点(最近点向后扫+圆交取远)+
  曲率 2sinα/ld+steer=atan(wheelbase·κ),直路 κ→0;弯道限速 v=√(a_max/κ) 由向心
  加速度反解,a_max=grip·g(轮胎摩擦圆,教科书);「前视随速度」是调用方策略。
  **组合 caveat（第6轮M组）:purePursuit 不知障碍**——路径由 flow 场逐格生成时
  lookahead 大于格距/离墙间隙会切角进墙（探针 lookahead=1.6 格 19/383 步切进
  墙格）;flow→purePursuit 接线须 lookahead≲1 格,或以 distanceField 离墙距钳
  lookahead,或对 pose→target 段做 losClear 校验不通则缩短。沿 flow 逐格不踩墙
  的保证不传递到纯追踪。
- **视野外回收 recycleOutOfView**: 距离≤range 且与朝向夹角≤fov/2 才算可见;
  只回收不可见者防当面消失(#20)。卡住计时是调用方状态,不在此件。yaw 取模回绕
  （旧版只减一圈,yaw 累积到 1e6 时身后实体被判可见,2026-12-19 修订）;fovDeg∈(0,360];
  实体坐标 NaN 判不可见进回收名单（fail-safe 移除）。purePursuit 的 alpha 同取模回绕
  （yaw=Inf/巨大时旧版 while 逐圈减挂死,现 pose/path 坐标与 yaw 须有限）。
- **未知 cfg 键抛错**（2026-12-19 第3轮G组）:buildFlowField/spawnSchedule/
  wavePlan/heardBy/purePursuit/curvatureSpeedLimit 的 cfg/spec/base/opts
  拼错键名抛错并列已知键（旧版静默忽略）;grid/pose/listener 数据对象不受影响。
- **领路者 leadActor**: 玩家前方沿路径 distanceAhead(默认 4,起始带)处的位置+切向朝向,
  把导航角色化;路径不平滑会抖,先过 smoothPath。

## 用法
```js
import { distanceField, buildFlowField, flowDir, needsRebuild, losShortcut,
  laneFlow, polylineAt, cargoVisible, spawnSchedule, activateSchedule, wavePlan,
  noiseLevel, heardBy, occlusionCutoff, purePursuit, curvatureSpeedLimit,
  recycleOutOfView, leadActor } from './systems/nav-system.js';

const gap = distanceField(wallMask, w, h);            // 离墙间隙场/岸距场,一份多用途
let field = buildFlowField(grid, playerTile);          // 敌人群共享一张积分场
if (needsRebuild(lastTile, playerTile, v0, v1)) {      // 玩家跨格才重算
  field = buildFlowField(grid, playerTile, { headingPenalty: .25 });
}
const d = flowDir(field, ex, ey);                      // 敌人每帧取 8 邻方向
const route2 = losShortcut(grid, route);               // 视线直连抄近路
const s = laneFlow(i, 1.4, 2.6, t, totalLen, inbound); // 车队/蚁流位置
const p = polylineAt(points, s);                       // 弧长取点+切向
const table = spawnSchedule(spec, seed);               // 开局一次;同种子可回放
const { spawned, cursor } = activateSchedule(table, elapsed, cursor);
const plan = wavePlan({ count: 8, radius: 6, interval: 2 }, players, wave);
if (heardBy(enemy, { x: px, y: py, mode: 'run' }).heard) enemy.investigate(px, py);
const lp = occlusionCutoff(wallCount);                 // 遮挡→AI 听觉判定截止(渲染低通见 audio-scape)
const pp = purePursuit(pose, racingLine, 6 + .3 * v);  // 前视随速度(#34)
const vLimit = curvatureSpeedLimit(pp.curvature, { grip: .8 });
const gone = recycleOutOfView(enemies, cam);            // 只传送玩家看不见的
const lead = leadActor(route, sPlayer, 2.2);            // 领路蚁站位
```

## 验证记录
- 单测覆盖:距离场 1D/3×3 解析真值+180° 对称;流场 goal dist=0、封死区 Infinity、
  沿 flow 逐格必达且不踩墙、对称图对称、headingPenalty 仍可达;losClear 通/堵/夹缝
  三态;losShortcut 端点不变/长度不增/每腿通视/腿数收缩;laneFlow 值域/间距恒定/
  周期回绕/入向公式;polylineAt 起点/回绕等价/单位切向/闭合段;spawnSchedule 同种子
  逐位相等+异种子不同+权重比≈表值+表序时序;activateSchedule 分步=一次激活(帧率
  无关)+游标不重不漏;wavePlan 人数/难度单调+√count 半径解析;noiseLevel 档序;
  heardBy 距离单调+零距 level=1+阈值边界;occlusionCutoff 单调+下限;purePursuit
  直路 κ→0/弯路目标点与符号解析;curvatureSpeedLimit 摩擦圆解析+vLatMax 优先;
  recycleOutOfView 视锥内外/朝向回绕;leadActor 弧长前探;守卫负对照(mask 尺寸/
  目标在墙上/非法 mode/空折线/非法表/阈值域/非格点输入)。打磨回归（2026-12-19）:
  headingPenalty Inf/负、laneFlow/polylineAt/cargoVisible/leadActor/heardBy 的 NaN/Inf、
  spawn duration Inf、wave count 非整数、activate cursor Inf 均抛错;巨大 yaw 与等价小 yaw
  回收/追踪结果一致;curvatureSpeedLimit 直道也先验 grip（旧版直道+负 grip 静默返 Inf）。
- 第3轮G组回归:本件 cfg 未知键抛错（headingPenalt/ratee/threshol 等拼错形）。
- 第4轮I组回归（模糊探针真 bug）:对角目标格墙 dist=Infinity+300 随机图每可达格
  沿 flow 必达/不踩墙/dist 严格降（含 headingPenalty 交替）;losClear 最小不对称例
  双向皆假+60 随机图全格对对称;noiseLevel('constructor'/'__proto__') 与
  heardBy mode='constructor' 抛错。
- 失败模式:chamfer 非精确欧氏;流场对角切角必须双侧检查否则穿墙角;
  spawnSchedule 权重比是统计近似(小表会漂);laneFlow 折线拐点切向跳变;
  losShortcut 的保守通视对「贴墙斜穿」偏严格,可能少抄近路(宁绕不穿)。
- UNVERIFIED: 未实渲;headingPenalty 只做了可达性冒烟,未做大规模地形统计;
  wavePlan 人数缩放(每+1 人 +50%)与听觉半径表是合作手感/等响量级起始带,需 playtest。
