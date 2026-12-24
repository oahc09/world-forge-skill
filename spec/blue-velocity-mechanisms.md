# Blue Velocity 水上摩托机制提炼（PARTIAL）

来源：https://bluevelocity.vercel.app/（原站 JS 应用，文本抓取只有
「BLUE VELOCITY / Starting up」空壳，未运行未复制）；玩法以公开介绍文
为准（PromptShipped 条目，2026-12-22 收录：作者 @ajay_2512x，
Claude Opus 5.6 + Three.js，模型归属为作者/站点说法未核实，prompt
未公开）。介绍文事实：红黑水上摩托、热带海洋波浪水花跳跃、13 岛；
三模式 Free Ride 无钟 / Time Trial 两圈倒计时 / Wave Challenge 风暴
涌浪+漂浮物；WASD/方向键，点按 Space 跳、长按 Space 或 Shift 加速，
空中 A/D 旋转、S 后空翻、加速+A/D 桶滚、松手整平；C 切相机、R 重开、
Esc 暂停、H 隐藏操作层；键盘+触摸。

## 对照覆盖

已有不重做：海洋 FFT/Gerstner 与浮力多点采样（water-rendering）、
船体形体（forms/boat）、陆地自行车模型车辆（locomotion vehicleStep）、
跳跃缓冲/土狼/着陆判分（locomotion jumper/landingGrade）、水花粒子
（particle-fx）、相机跟随（camera-feel）。
真缺口：水上载具动力学本体——喷射转向、滑行抬升、波面腾空、空中
特技账、点按/长按同键消歧、模式/检查点账。

## 落地纯核 detail/watercraft（@approx，单测 10 项）

1. **喷射转向**：转向力矩 ∝ 喷流（油门+boost）+滑行速度，无油门低速
   几乎不转向——与陆地车（轮胎侧向力）根本区别，照搬 vehicleStep
   会做出「松油门还能急转」的假水感。倒车推力弱且转向反号。
2. **滑行抬升**：吃水 draft=draft0/(1+(v/planeSpeed)²)，高速艇体
   抬出水面；阻力二次，终速解析 sqrt(thrust/drag) 可审计。
3. **波面腾空**：沿航向波面斜率给 vy=v·slope/sqrt(1+slope²)，波高
   须与渲染同一 h 采样（water-rendering §11 同源纪律），腾空弹道
   水平速度守恒，落水 vy 决定溅射量。
4. **特技账**：腾空累积 spin/flip/roll 角度，松手指数整平；落水
   残角 ≤tol 才计分（整圈×100+滞空），半圈落水摔且零分——分数
   只在落稳时兑现，防空中刷分。
5. **点按/长按消歧**：同键 tap=跳、hold=加速、Shift=只加速不跳；
   长按松开不补跳（fired 锁存），阈值 tapMax 起始带 0.22s 待标定。
6. **水花账**：发射率随速度/转向/boost，腾空为零（空中还喷水是
   招牌假象），落水溅射单发随 |vy|。
7. **模式账**：free/trial/challenge 参数表（钟/圈数/涌浪倍率/漂浮物
   数）；trial 检查点严格顺序过门计圈记分段，乱序不计；漂浮物
   种子哈希确定性散布且避开检查点半径，同种子同场可复跑。

## 登记未做 / PARTIAL

13 岛地形与岛屿碰撞、触摸控件布局、引擎声/水声合成、相机模式表
（C 键多机位）、倒计时 UI——宿主工程或已有件（camera-feel/audio-scape）
组装，不在本核。参数全起始带未标定；未实渲、原站手感未亲验，
效果层 PARTIAL。只改本地未打包未 push。
