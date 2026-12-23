# 线性施法机制（LinearAbiltyCastingThreeJS 对照吸收，PARTIAL）

来源：achrefelouafi/LinearAbiltyCastingThreeJS「Elemental Sandbox」
（commit `97f1de1`，2026-09-23；代码 MIT，Copyright (c) 2026
mohamedachrefelouafi）。只读深挖（README 全文+abilities/input/
effects/particles/postprocessing/settings 源码），未运行/构建其
代码；原创实现，未复制代码/资产/文案。**许可证边界**：仓内
FBX 角色、HDR 探针、贴图保留各自许可（README Licence 段明示），
不在 MIT 内，不吸收；六技能的题材皮（冰/雷/陨石/光束/陷阱/
冰冠）不逐件复制，只提炼本体机制。README 数字（938 slider、
draw call、粒子数）为作者自述，未实测，不作定数。

生成件：`detail/linear-casting` 纯核 + `systems/aim-casting`
指示器件；单测 `tests/linear-casting.test.mjs`。

## 0. 对照账：真缺口与已覆盖

已覆盖且本包更强（不吸收）：telegraph 判定-视觉同几何纯核与
面积口径倒数填色、状态 t 纯函数 scrub、参数卫生、spinPhase
解析积分、particle-fx 解析路径族与预算审计、post-system 链、
impact-kit trauma 震屏。源项目 dt 积分+`Math.random` 不可复现/
不可 seek，是交互沙盒的代价，不照搬。

真缺口（本轮落地）：

| 缺口 | 落地 |
|---|---|
| 玩家瞄准状态机+指针投影解算（telegraph 是敌方预警，互补另一半） | `aimResolve/aimTransition/aimReveal` |
| 米制 SDF 指示器（物理宽度不随射程缩放，治 1px 线框远距不可读） | `arrowSDF/zoneBoundary/chevronPhase`+`systems/aim-casting` |
| travelling front 统一施法时钟（前锋到达才触发沿途事件） | `frontDistance/frontArrivalTime/castFrontState/frontEventCount` |
| 无量纲记录+live 参数（暂停拖参重塑已站立效果） | `makeFrontRecords/resolveFrontRecord/shapeHash/mergeLiveSettings` |
| snap 过冲落回承诺半径+双时钟错峰 | `snapOvershoot`（判定半径不变） |
| beam facing 三层互反权重+半径剖面焊死 | `beamLayerWeights/beamLayerAudit/beamRadiusAt` |
| filament 折线噪声（线性插值保拐角）+双时钟 | `kinkNoise/filamentSeed/pinchFactor` |
| 一条 strip 多角色分区（count=0 退役） | `stripRoleAt` |
| 灯池/每槽冷却/分数发射器预算契约 | `makeLightPool/makeCooldowns/makeRateEmitter` |

未落地登记（PARTIAL）：事件流式 GPU 粒子池（命名共享 ring
buffer+spawn 增量上传；与种子流纪律的取舍未定）、decal 池与
frost 高度场着色、distortion offset buffer 通道、program
prewarm（compileAsync 绑 composer RT）、solid instanced 涌现场
与 shatter 阈值 discard、体积火 raymarch。需要时单独立项，
不因本轮吸收宣称覆盖。

## 1. 瞄准层：形态差异不进技能层

- line（箭头）与 zone（落点圈）共用 arm/clamp/validate/fire，
  只换绘制件；统一 cast 契约 `(direction, distance, target,
  shape, zoneRadius)`，zone 落点=`origin+dir*distance`。
  技能 `spawn` 签名不为瞄准形态分叉——全层最值得学的接口。
- 每帧用当前相机重投影指针（相机绕转时光标不动指示器照摆），
  origin 每帧喂施法者位置；reveal 用真实 dt 还是模拟 dt 由宿主
  选（暂停时指示器照动画是产品选择，不焊死在核里）。
- 超射程不 invalid、distance 钳到 range；`raw<minRange` 才
  invalid 且 confirm 发 reject 并**保持 armed**。退化（与施法者
  重合/射线打不到地面）保留上次 yaw、valid=false、带
  `rejectReason` 枚举（`too-close/no-ground`）。
- cast 载荷发拷贝不发活引用（源项目失败模式：下一帧 origin
  更新改掉已发事件）。`minRange>range` 抛错，不静默反转 clamp。

## 2. 米制 SDF 指示器与读数诚实

- 核心招法：UV 重映射到米制坐标（x 横向、y 沿瞄准线），杆宽/
  箭头/边界带全是真实米数，3m 与 15m 射程物理尺寸恒定；
  quad 按内容 sizing，`fwidth` AA。chevron 用 `|x|` 倾斜相位
  把横带变指向尖端的箭头纹。射程环用条带弯圆不用大 quad
  （20m 射程的大 quad 是全屏 discard）。
- **读数诚实细则**（修源项目）：zone 边界带外唇=真半径、带
  向内生长，liner=内唇；玩家对 liner 读数与判定差一个带宽，
  规格明示。源项目 `boundaryBias` 使外唇越出真半径、注释与
  代码意图相反，不吸收。snap 过冲（§4）纯视觉，判定半径恒定，
  过冲期视觉圈大于判定圈须在 declare 明示或关过冲。
- invalid 非颜色单编码：斜纹+去饱和+rejectReason，色觉障碍与
  亮地面 additive 洗白下仍可读（源项目二值换色失效）。
- 地面纹理平面采样+域扭曲，**不用 atan 角向采样**（同方位
  同值画出死直辐条像烟花，源项目注释级教训，decal/field 通用）。
- 失败模式：平贴地面假设（斜坡穿插/悬空，depthTest 只解决
  遮挡不解决贴合，宿主按地形高度摆 y 或投影贴花）；装饰噪声
  在指示器局部坐标采样会随瞄准旋转泳动，世界锚定图案另采样。

## 3. Travelling front：一个前锋统一施法时钟

- 前锋以**米/秒**推进，射程长短不改变传播速度；起步缓动按
  age 不按 u（按 u 第一步乘零、前锋永不出发）。本核给解析
  积分闭式 `frontDistance` 与反函数 `frontArrivalTime`，可
  scrub/倒带、帧率无关（源项目 dt 积分不可复现，升级之）。
- 相位机三拍 `travel→impact→fade`，`fadeT` 连续标量 0..1
  impact 接 1..2 fade，子类一条曲线跨两段；第四拍不改基类：
  charge 期扣住前锋，impact 自然变持续段（beam 燃烧）。
- 前锋是事件源：沿途实例 `along≤u` 才触发；地面贴花/发射批
  按米付清（`frontEventCount`，密度每米非每秒）；粒子只在
  已画出的前锋之后、沿长度多批撒点（单点发射读作星爆）。
- 灯骑前锋（travel）再钉落点（impact），冲击脉冲独立衰减；
  光的闪烁性格（慢闪/量化抖动/正弦嗡鸣）是元素身份的一部分。

## 4. Snap 双时钟

`snapOvershoot(u)=outCubic(u)·(1+overshoot·sin(π·u^1.7))`：
晚峰 bump 使合成峰约 1.13@u≈0.74，u=1 严格落回 1——环冲过
承诺半径再拉回，读作施法动作而非 UI 生长。柱体同钟慢 1.7 倍
爬升（地面先开、空气后击穿）。瞄准圈与 payoff 用同一曲线，
陷阱读作「那个圈变成真的」。cancel 倒放不重走此曲线（重走
bump 峰会二次膨胀），倒放走纯 outCubic。

## 5. 无量纲记录与 live 参数

- 记录只存骰子（along/lateral 分数、jitter、variant、种子、
  事件时间戳），米/弧度/秒每帧对 live 参数现算：暂停拖参
  重塑已站立的场、已在空中的电弧。`bias<1` 沿程向落点聚集。
- 表达不了为 per-instance transform 的形状参数走 `shapeHash`
  重建几何（便宜几何直接重建不近似），实例状态属性搬运。
- 诚实边界：口号不字面成立——origin/direction/length 是米、
  实例总数与角色占比 spawn 时捕获。真正做到的是「能现算的
  尺寸不存，存的只有骰子与事件」。
- 预设原地 deep-merge 保 live binding identity；本核补源项目
  缺的防护：原型污染键拒绝、数值字段类型漂移抛错、未知键
  忽略（schema 由 target 定义）。颜色独立可调不从主色板派生
  （雾可单独调暖）是独立可调性优先于一致性自动化的取舍，
  吸收时声明，不默认全量拼写。

## 6. 参数空间 ribbon 与角色复用

- 几何只存坐标不存形状：顶点 `(t,side)`+instance 种子，顶点
  shader 现算世界位置（轴线 sag+fan 张开扭转+kinks）。kink
  频率每米计与射程无关；**线性插值** value noise 保拐角
  （smoothstep 磨圆就读作软管）；两端 pinch 钉住（落点偏了
  读作 bug）；有限差分切线+`cross(tangent,toCamera)` 转向，
  厚度恒定但非屏幕空间线；前锋裁剪在片元做。
- 双时钟防静态：restrike 跳种子、crawl 连续滑动。晕画成真
  ribbon 双 pass 而非靠 bloom，才粘在每个 kink 上。
- 一条 strip 多角色：count 累积边界定角色，count=0 退役
  （leash 在 ring 接管帧消失）；每角色一条参数路径+共用
  有限差分标架与 kink；贴地角色衰减 offset 的 y 并钳地面
  之上（否则一半埋进地板读作断续虚线）；tendril veer 用
  per-filament 常量而非噪声（放电选了方向就坚持）。
- `zoneRadius` 单源现算：指示圈/触须终点/rim 轨道/field
  边界/柱喉部全是它的分数，拖动五者同动；站立中还要缩放
  的圆用常驻 quad 不用 spawn 捕获半径的池化贴花。

## 7. Beam 三层权重

同一 tube 三 pass，权重全来自 `facing=|dot(view,normal)|`：
core 轴向加权（实心光棒）、shell 边缘加权（空心鞘）、halo
纯 rim（大气）——外 rim 内轴向、双面相加是廉价体积积分。
**层间留白是可读性来源**：core 过宽过满三层塌成白管，
`beamLayerAudit` 机械警告。管/线圈/冲击盘共用同一半径剖面
函数（`beamRadiusAt`）才焊死；冲击盘相位是时钟纯函数无
CPU 队列。噪声平滑沿流拉伸（会打结的 beam 就是闪电，与
§6 折线噪声刻意相反）。消散宽度先于亮度塌陷（缩成细线
再熄，非胖束变暗）。

## 8. 预算契约

- 灯池固定容量常驻零强度（增删灯改 program cache key 逼全
  材质重编译，是 spawn 卡顿经典源）；耗尽返回 null 每处判空，
  灯是可降级氛围；release 渐隐、再 acquire 不清残值防 pop。
  优先级抢占未做（先到先得，beam 吃 2 盏可饿死其余，登记）。
- 能力按类型池化+跨类型并发上限（超限退役最旧）；spawn 全
  重置/destroy 释放/两者不分配；prewarm 预编译（未落地登记）。
- 每槽独立冷却（花一槽不锁其他）；分数速率发射器余数保留、
  发射率帧率无关，上限钳制返回 dropped 不静默封顶。
- 采样空间即语义：裂纹 world 空间保物理尺度、霜羽 local
  空间跟随个体轴——选空间先声明理由。emissive 多项叠加后
  统一软顶防 bloom 糊白。

## 9. 验收

单测覆盖：瞄准解算/退化/抛错、状态机 reject 保持与载荷拷贝、
米制恒宽、zone 外唇诚实、snap 落回与峰值、front 积分/反函数
往返/charge 扣锋、记录确定性与 live 现算、beam 权重互反与
白管审计、kink 确定性与 pinch、角色分区、灯池耗尽与渐隐、
冷却独立、发射器帧率无关、合并污染/漂移防护。
PARTIAL 保留：指示器件未实渲盲评、真 GPU/移动端帧时间
UNVERIFIED、§0 未落地六项、灯池无优先级抢占。
