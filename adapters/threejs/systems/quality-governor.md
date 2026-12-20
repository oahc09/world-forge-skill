# quality-governor @approx
状态: PARTIAL（未独立评审，真 GPU/真机 UNVERIFIED；分级见 spec/astra-gallery-mechanisms.md §15）

> 参考实现（可移植）：理论/参数见 spec/astra-gallery-mechanisms.md §5，本文件只留用法与验证记录。
来源: 2026-12-19 Astra Worlds 画廊提炼（机制证据世界见规格 §1；阈值全部为本包自选起始带，不取自任何作品）;
单测 tests/quality-governor.test.mjs（断言数运行取，不存放）,独立评审待定,未实渲验证。

## 机制（纯函数核,零依赖）
- **像素预算缩放 pixelBudgetScale**: scale=max(minScale, min(dpr, maxScale,
  √(budgetPx/(w·h))))——以总像素数为上限而非 dpr 上限，一行同时解决 4K 手机与
  低 DPI 笔记本；默认预算 2.0MP、下限 0.5、上限 2（起始带）；budgetForTier 读
  detail/perf-budget 的 PERF_TIERS.pixels。**优先级声明（第6轮M组）:minScale 地板优先于 budgetPx 上限**——
  w·h·scale² 可击穿 budgetPx,含 detectTier 的极小 declareCapPx
  （3840×2160、budgetPx=100000、默认 minScale=.5→实际 2073600px 越顶 ×20.7）;
  detectTier 的 pixelBudget≤min(档顶,declareCap) 只约束预算数本身,不保证
  缩放后像素不越顶。declareCap 是硬顶时须自设 minScale≤√(budgetPx/(w·h));
  默认 .5 地板是低端机保可读取向,不是预算保证。budgetPx 用物理像素口径。dpr/min/max 须有限正数且 min≤max
  （dpr=NaN 曾整式 NaN、min>max 曾静默越上限,2026-12-19 修订）。
- **governor createGovernor/governorStep**: 滑动窗口（默认 1.5s）统计均值与慢帧
  占比（帧时 >slowMs 记慢，严格大于、恰等不算慢）；
  **slowMs 语义（2026-12-20 明说，默认不改）**：默认 slowMs=20ms 实为
  约 50fps 帧预算目标（1000/20），不是 60fps（16.7ms），均衡帧时约
  17–20ms、不保证 60fps。可配：目标帧率 F 时 slowMs≈1000/F
  （60fps→16.7、30fps→33.3、120fps→8.3），改 slowMs 即改均衡点，
  须按目标设备矩阵复验换档/慢帧占比。默认 20 保留——设备矩阵标定
  在此口径下测得，改默认会使标定与调用方预期静默漂移；规格
  spec/astra-gallery-mechanisms.md §5。非对称步进——占比 ≥0.35 降一档（首降立即，连续降
  须间隔 ≥downDwellMs，缺省 =minDwellMs/6、默认配置即 500ms，到底约 1.5s；
  2026-12-19 新增，旧版无降档驻留、4 帧级联到底，每档来不及生效；显式传
  downDwellMs:0 恢复旧级联），≤0.1 且驻留 ≥minDwellMs（默认 3s）才升一档；
  双阈值滞回 + 双向驻留防振荡（降快升慢）；档位 levels=[1,.85,.7,.6,.5]（须严格递减,
  升序表曾让慢帧时 scale 反升）。输入只吃 (frameMs, nowMs)，无墙钟，可确定性重放。
  失败模式：窗口被一次长卡顿填满仍会逐档降到底（但被 downDwell 限速，靠恢复慢回）；
  cfg 未知键抛错（第6轮M组,与其余 systems 件同口径,拼错键不再静默）。
  nowMs 回拨视为同窗,但同时间戳反复调用/回拨时 buf 有 8192 硬上限兜底（超限丢最旧一半,
  统计退化为最近 4096 帧）,内存有界。
- **设备分档 detectTier**: 低配 = 核数 ≤3 或 内存 ≤2GB 或（粗指针且宽 <600）；
  cores 须整数≥1（第6轮M组:4.5 曾让 prewarmLanes=3.5 非整数外泄）,
  memoryGB/width/dpr 须有限正数可小数（navigator 字段缺失走默认值,NaN/null 脏数据抛错,
  旧版 workers=NaN 静默外泄）;
  workers 低配为 0，否则给主线程留一核、至多 3 个；prewarmLanes 同理，粗指针设备
  更少；saveData/2g/slow-2g 关投机预载；shadowMap 低/中/高 1024/2048/4096；
  pixelBudget 恒 ≤ min(档顶, declareCapPx)（规格 §15.2 裁决：档顶是天花板，
  governor 只在天花板内收放；2026-12-19 第2轮D组移除大屏 1080p 底线——
  它把 mid 档 1.6M 抬到 2073600、越 mobile-mid 顶 ×1.296）。想在大屏跑
  1080p 物理像素须 declare 升档并以 declareCapPx 写明自设顶；declareCapPx
  只许把预算压到档顶以内，写大不越顶。
- **空闲跳帧 shouldSkipFrame**: hidden 直接冻结；idleFrames ≥ idleSkipAfter 隔帧
  （idleSkipAfter=0 语义为恒跳帧,禁用跳帧传大数;须有限）。
- **EMA 滞回 emaHysteresis**: ema'=ema+(sample−ema)·α，verdict 按双阈值给
  up/hold/down——用于雾/辉光等二级 RT 分辨率占比的平滑换档。
- **后备缓冲 resizeBackbuffer**: 向下取偶（最小 2），视频编码/半分辨率 RT 友好；
  缩放只影响光栅化不影响 sim。

## 用法
```js
import { pixelBudgetScale, budgetForTier, createGovernor, governorStep,
  detectTier, shouldSkipFrame, emaHysteresis, resizeBackbuffer }
  from './quality-governor.js';

const dev = detectTier({
  cores: navigator.hardwareConcurrency, memoryGB: navigator.deviceMemory,
  width: innerWidth, dpr: devicePixelRatio,
  pointer: matchMedia('(pointer:coarse)').matches ? 'coarse' : 'fine',
  saveData: navigator.connection?.saveData,
  effectiveType: navigator.connection?.effectiveType });

function onResize() {
  const s = pixelBudgetScale({ w: innerWidth, h: innerHeight,
    dpr: devicePixelRatio, budgetPx: dev.pixelBudget });
  const b = resizeBackbuffer(innerWidth, innerHeight, s);
  renderer.setSize(b.width, b.height, false); // sim 仍按 CSS 尺寸跑
}

const gov = createGovernor();
let idle = 0, ema = 16, lastLevel = 0;
function tick(frameMs, nowMs) {
  if (shouldSkipFrame({ hidden: document.hidden, idleFrames: idle })) return;
  const g = governorStep(gov, frameMs, nowMs);
  if (g.level !== lastLevel) { lastLevel = g.level; onResize(); }
  const h = emaHysteresis(ema, frameMs, .1, 14, 22); // 雾/辉光 RT 档位滞回（60fps 预算 16.7ms 两侧）
  ema = h.ema;
  fxQuality = h.verdict === 'down' ? 'low' : h.verdict === 'up' ? 'high' : fxQuality;
}
```

## 验证记录
- 单测覆盖点：持续慢帧首降立即、连续降受 downDwell 限速到底并停住
  （2026-12-19 回归：minDwell 500 配置到底 t=270ms 非 4 帧；downDwell 缺省
  解析/显式 1000/0=旧级联/快帧后占比跨阈当帧降）；持续快帧缓慢回升且回升
  所用帧数远大于下降帧数（非对称）；慢帧占比落在死区（upRatio..downRatio
  之间）时档位零换动（阈值附近抖动不来回）；同墙钟剧本 10ms/20ms 两种采样
  级联稳定后档位轨迹一致（驻留以 ms 计，换档时刻被帧网格量化、瞬态差 ≤1 档）；
  同脚本两次运行逐位一致（确定性）；pixelBudgetScale 预算单调、
  未触顶时结果像素数 ≤ 预算、大屏小预算 <1、解析真值；detectTier 表驱动
  （低配三条件/coarse+窄屏降档/worker 数/高配档/大屏预算守档顶）与核数单调；
  第2轮D组回归：各档×屏幕矩阵（含 declareCapPx 写大）预算永不越档顶、
  declareCapPx 档内压低生效、非法 declareCapPx 抛错；saveData、
  2g、slow-2g 关投机预载；shouldSkipFrame hidden/阈值边界；emaHysteresis
  收敛 + 三 verdict 边界；resizeBackbuffer 取偶/最小 2；守卫（非法输入抛错）。
  打磨回归（2026-12-19）：levels 升序/Inf、slowMs NaN、windowMs Inf、downRatio>1、
  state.level 越界、detectTier NaN/null、resize 溢出均抛错；同时间戳 2 万次调用 buf 有界。
- 失败模式：governor 窗口统计对突发单帧尖峰敏感（慢帧判据按帧计数非积分）；
  恢复期负载刚下降时 minDwell 会推迟升档（设计取向：宁可低档稳定）；
  detectTier 阈值是启发式，真机分档须实测替换；pixelBudgetScale 的 minScale
  兜底可能突破预算上界。
- A线设备矩阵(2026-12-19,探针 validation/upgrade-20261219/A/probe-governor.mjs,回归入 tests):
  闭环帧时模型 frameMs=base+pixelCost·scale²±8% 噪声、60Hz vsync,6 设备档+负载突增/消失/
  热降频/突发尖峰/档间均衡/120Hz,各 120s。旧版不收敛:phone-mid 换档 68/反转 33、phone-low
  64/60、均衡点 65/36(窗口记忆过冲级联+死区无落点)。修=换档清窗+升档探针失败退避
  (驻留×2/次上限×8,存活过 max(window,minDwell) 清零)后:phone-mid 14 换档/慢帧 6.9%→2.4%/
  均值 scale .666→.704,phone-low 16/13.3%→2.3%,均衡 15/7.9%→1.9%,热降频 64→18 且档位
  2→4→2 跟踪,负载×2.2 后 1.2s 降到底,负载消失恢复到顶约 21.7s(首升等退避 12.6s,代价
  有界≤8×minDwell);desktop 零换档。注意 slowMs=20 实为约 50fps 目标（可配，见上 slowMs 语义），均衡帧时约 17-20ms,不保证 60fps;默认不改以保标定口径。
  detectTier 640 格矩阵单调零违规;pixelBudget 100 格非地板绑定时零越预算(地板绑定 28 格
  为已声明语义)。模型内验证非真机标定,数值仍 UNVERIFIED。
- UNVERIFIED：像素预算公式与非对称调速的**机制**由画廊多个世界互证（见规格 §5），
  但本件全部**数值**（窗口 1.5s/慢帧 20ms/降 0.35/升 0.1/升驻留 3s/降驻留
  minDwell/6/档位表/低配
  判据/worker 与车道数/阴影尺寸/空闲帧数/EMA 双阈值）都是本包自选起始带，
  无真机数据，未在任何设备标定；未实渲验证。
