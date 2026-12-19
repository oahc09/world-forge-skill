# quality-governor @approx

> 参考实现（可移植）：理论/参数见 spec/astra-gallery-mechanisms.md §5，本文件只留用法与验证记录。
来源: 2026-12-19 Astra Worlds 画廊提炼（机制证据世界见规格 §1；阈值全部为本包自选起始带，不取自任何作品）;
单测 tests/quality-governor.test.mjs（断言数运行取，不存放）,独立评审待定,未实渲验证。

## 机制（纯函数核,零依赖）
- **像素预算缩放 pixelBudgetScale**: scale=max(minScale, min(dpr, maxScale,
  √(budgetPx/(w·h))))——以总像素数为上限而非 dpr 上限，一行同时解决 4K 手机与
  低 DPI 笔记本；默认预算 2.0MP、下限 0.5、上限 2（起始带）；budgetForTier 读
  detail/perf-budget 的 PERF_TIERS.pixels。失败模式：minScale 兜底仍可能超预算
  （低端机保可读）；budgetPx 用物理像素口径。
- **governor createGovernor/governorStep**: 滑动窗口（默认 1.5s）统计均值与慢帧
  占比（帧时 >20ms 记慢）；非对称步进——占比 ≥0.35 立即降一档，≤0.1 且驻留 ≥3s
  才升一档；双阈值滞回 + 驻留防振荡（降快升慢）；档位 levels=[1,.85,.7,.6,.5]。
  输入只吃 (frameMs, nowMs)，无墙钟，可确定性重放。失败模式：窗口被一次长卡顿
  填满连降（降级每步立即，靠恢复慢回）；nowMs 回拨视为同窗。
- **设备分档 detectTier**: 低配 = 核数 ≤3 或 内存 ≤2GB 或（粗指针且宽 <600）；
  workers 低配为 0，否则给主线程留一核、至多 3 个；prewarmLanes 同理，粗指针设备
  更少；saveData/2g/slow-2g 关投机预载；shadowMap 低/中/高 1024/2048/4096；
  大屏（width·dpr ≥1920）以 1080p 物理像素为底线。
- **空闲跳帧 shouldSkipFrame**: hidden 直接冻结；idleFrames ≥ idleSkipAfter 隔帧。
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
- 单测覆盖点：持续慢帧降到最低档并停住；持续快帧缓慢回升且回升所用帧数
  远大于下降帧数（非对称）；慢帧占比落在死区（upRatio..downRatio 之间）时
  档位零换动（阈值附近抖动不来回）；同墙钟剧本 10ms/20ms 两种采样档位轨迹一致
  （帧率无关）；同脚本两次运行逐位一致（确定性）；pixelBudgetScale 预算单调、
  未触顶时结果像素数 ≤ 预算、大屏小预算 <1、解析真值；detectTier 表驱动
  （低配三条件/coarse+窄屏降档/worker 数/高配档）与核数单调；saveData、
  2g、slow-2g 关投机预载；shouldSkipFrame hidden/阈值边界；emaHysteresis
  收敛 + 三 verdict 边界；resizeBackbuffer 取偶/最小 2；守卫（非法输入抛错）。
- 失败模式：governor 窗口统计对突发单帧尖峰敏感（慢帧判据按帧计数非积分）；
  恢复期负载刚下降时 minDwell 会推迟升档（设计取向：宁可低档稳定）；
  detectTier 阈值是启发式，真机分档须实测替换；pixelBudgetScale 的 minScale
  兜底可能突破预算上界。
- UNVERIFIED：像素预算公式与非对称调速的**机制**由画廊多个世界互证（见规格 §5），
  但本件全部**数值**（窗口 1.5s/慢帧 20ms/降 0.35/升 0.1/驻留 3s/档位表/低配
  判据/worker 与车道数/阴影尺寸/空闲帧数/EMA 双阈值）都是本包自选起始带，
  无真机数据，未在任何设备标定；未实渲验证。
