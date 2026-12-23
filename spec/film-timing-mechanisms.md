# 影片 timing 单一时钟与四角色流水线（X 帖提炼）

> 来源与证据边界：2026-12-22 用户发 X 帖
> sunset_evm/status/2135368155950125413，主聊天读全文转述要点：
> 四角色 Director/Builder/Sound/Critic、timing.json 单一时钟纯函数
> renderAt(t)、10s30fps 只导 300 帧、弹簧过冲闭式、check.py 硬检查
> 盲评 AB、BT.709 打标。本文件只吸收这组机制思想原创落地，
> 未复制帖文/代码/常量；帖中效果与耗时若有皆作者自述，不作定数。
> 生成件 `detail/film-timing` 纯核 + 单测，PARTIAL（未实渲盲评）。

说人话：短片做不齐，多半不是画面不行，是四个人各看一份时间表。
解法是只留一份 timing 文件当唯一时钟，所有人只读它；画面是时间的
纯函数，任意时刻直接算，不靠一帧帧往前推；导出前机械检查全过，
才轮到盲评判好不好看。

## 1. 对照账：已有 vs 真缺口

| 帖中机制 | 包内已有 | 本轮补 |
|---|---|---|
| renderAt(t) 纯函数 | motion-system 总原则、routing 风格影片行 | timing 文档契约+校验（此前只有原则无文件形） |
| 乐谱/事件单一事实源 | film-score 乐谱查询/track 绑定/事件账本 | timing 与乐谱分工：timing 管镜头/cue/导出，乐谱管音符 |
| 四角色分工 | director-protocol（预算/蓝图）、独立评审、声音账本 | 四角色交接账：产物+所读 timing 版本，读旧版硬 FAIL |
| 只导 300 帧 | 无 | framePlan：终点不导、非整数帧如实报不四舍五入 |
| 弹簧过冲闭式 | motion-system springStep 数值积分（带状态） | springClosedForm 解析解三档+过冲/峰时/settle 公式 |
| check.py 硬检查 | verify 聚合、frame-gate 等机械门 | exportHardCheck 导出门：timing/帧数/709/音画时长一票否决 |
| 盲评 AB | validation 双盲评+翻转探针（detail2 教训） | blindABVerdict 机械化：同侧两选=位置偏倚作废 |
| BT.709 打标 | color-management 原色/传递函数口径 | bt709TagVerdict 三标签成套+range，srgb 冒充硬错 |

## 2. 四角色与交接

- **Director**：写 timing.json（时长/fps/镜头表/cue/事件），定概念与
  机位；是 timing 唯一作者，改 timing 升版本号。
- **Builder**：只读 timing，画面 = renderAt(t) 纯函数；不自持时钟、
  不另写时间表。任意 t 可求值是硬要求（scrub/倒放/并行导帧一致）。
- **Sound**：只读同一 timing 的 cues/events 出声；音画对齐靠同源，
  不靠后期对波形。乐谱细化走 film-score。
- **Critic**：先跑硬检查（§5），全过才盲评 AB；只查不改，
  改动回 Director/Builder 闭环（VRE 同律）。
- 交接账 `roleHandoffVerdict`：每角色声明产物，Builder/Sound/Critic
  声明所读 timing 版本，与当前不一致 = 读了旧表，硬 FAIL。
  单人执行时四角色是四顶帽子，账照记——防的是自己跟自己漂移。

## 3. timing.json 契约

形：`{durationSec, fps, shots:[{id,start,dur}], cues:[{t,kind}],
events:[{t,kind}]}`，时刻秒。`timingVerdict` 查：

- duration×fps 必须整数帧（10s×30fps=300）；非整数（如 29.97）
  如实报 fractional，改时长或 fps，不四舍五入冒充。
- 镜头相接无缝无叠、总长 = duration、id 不重。
- cue/event 落 `[0, duration)` 且按 t 升序；t=duration 是下一段
  首帧，写进来就是越界。乱序 = 有人手改没走 Director，嫌疑登记。

## 4. 导出帧计划与弹簧闭式

- `framePlan`：帧 i 时刻 t=i/fps，i=0..count-1；终点 t=duration
  不导（导了多一帧且与下一段首帧重复）。10s30fps 导 300 帧。
- 弹簧闭式 `springClosedForm(t,{from,to,omega,zeta,v0})`：
  二阶系统解析解，ζ<1 欠阻尼过冲、ζ=1 临界、ζ>1 过阻尼三档。
  数值积分（springStep）带状态、依赖步长，scrub 到任意 t 要重演；
  闭式任意 t 直接算，导帧可并行、可乱序、可复现逐位一致。
- 过冲比 `exp(-πζ/√(1-ζ²))`、峰时刻 `π/(ω√(1-ζ²))`（derived，
  v0=0 阶跃口径）；settle 包络估计，ζ=0 如实 Infinity。
  参数带沿 motion-system §2（ζ/ω 起始带 tuned），本件只给公式。
- check：闭式 vs 小步长数值积分对照（单测已验）；bypass：
  关过冲（ζ→1）对照帧，证明回弹在加分不是抽搐。

## 5. 硬检查先于盲评

`exportHardCheck` 一票否决，任一 FAIL 不进盲评、不平均、不降 WARN：

1. timing 合法（§3 全项）；
2. 导出帧数 = 计划帧数（多一帧少一帧都 FAIL）；
3. BT.709 三标签成套（primaries/transfer/matrix 全 bt709）
   + range 与实际编码一致（tv 有限/pc 全范围）；
   sRGB 传递函数 ≠ BT.709 传递函数（原色同、曲线不同），
   标 srgb 或未打标都是硬错——播放器各猜各的，颜色无从归因。
4. 音画时长差 ≤1 帧（起始带 tuned）。

硬检查只判对错不判优劣（SKILL 执行者三类同律）：全过只说明
「没做错」，好不好看归盲评。盲评 AB 用 `blindABVerdict`：
左右互换各评一次，两次选同一帧才记胜负；两次都选同侧 =
位置偏倚，该判作废，一致率 <1 时不报胜负结论。

## 6. 验收与 PARTIAL

- 单测 film-timing 13 项：帧计划终点排除、timing 缺口/乱序/越界、
  角色读旧版、闭式峰值公式与数值积分对照、709 srgb 冒充、
  硬检查一票否决、AB 偏倚作废、域外抛错。
- PARTIAL 保留：未用本契约实渲一支短片盲评；709 标签只验声明值，
  未验真实编码器写出与播放器读回（宿主 ffprobe 回读后才算闭环）；
  四角色单人四帽的实际漂移率未测。真 GPU/听感 UNVERIFIED。
- 登记未做：timing 文件的 JSON schema 工具化（本核校验已覆盖
  机械项）、编码器参数模板（宿主相关，不进引擎无关层）。
