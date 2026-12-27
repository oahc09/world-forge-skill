# systems/vfx-contract @approx PARTIAL

VFX 库契约层（2026-12-27 吸收 00GameDevs-VFX-Library 源码层机制后
原创实现，MIT 仓，未复制代码/预设/文案）。规格
`spec/particles-and-post.md` §1.14。

## 分工

- `vfx-gameplay`：九族玩法特效的 t 纯函数状态（可 scrub）。
- `slash-fx`：关键帧刀路扫掠面（姿态预先给定）。
- 本件：特效作为库资产被宿主接入的契约 + 路径依赖型武器拖尾。

## 纯核

- `normalizeOptions(schema, input)`：参数 schema（type/min/max/
  default/values/meaning）归一化，未知键/越界/类型错进 issues
  报告不静默吞。
- `capabilityFlags(spec)` / `validateVfxSpec(spec)`：能力位外显
  （renderHook/attachWeapon/prepare/seek/hit/stop/prewarm/trigger），
  一致性检查抓幽灵参数（parameters 有、defaultOptions 无）、
  隐藏选项、能力位漂移、负载缺 status。
- `estimateLoad({drawCalls,particles,fillRatio,rtPasses,measuredMs})`：
  level+status 分级；measuredMs 才标 measured，四维全缺标
  unassessed；不用文件字节当成本代理。
- `minimalSnippet(spec)`：按能力位生成最小接入代码（示例数据化）。
- `createLifecycle({duration,hitEnd,tail,playback})`：one-shot /
  continuous / stop 收尾 / hit 命中收尾 / seek / reset 状态机。
- `createWeaponTrailSampler({capacity,lifetime,coverage,fadePow})`：
  历史采样 ribbon 纯数据核，传送守卫（dt>0.25 或跳变>3 倍刀长
  清历史）。**路径依赖，不可 scrub**，与 t 纯函数件显式区分。
- `planCompaction(flags)`：活跃实例压紧顺序+源端连续段，支撑
  partial upload 而非整表上传。
- `createSharedCache(factory, disposeFn)`：共享资源引用计数，
  归零才 dispose，有活实例拒绝强拆。
- `impactBeatState(beats, elapsed)` / `createImpactTrigger(beats)`：
  beat 累计边界纯函数；trigger 只在 idle 受理不排队。
- `maskEligibility(desc)`：主体 mask 代理资格判定，不合格给原因
  走外部 mask，不静默错画。

## 渲染件

`makeWeaponTrail(THREE, opts)`：`attachWeapon(obj,{base,tip})` 绑定
武器本地刀根/刀尖，每帧采样世界坐标生成拖尾带（age 淡出、横向
sin 边缘）；`detachWeapon/update/reset/dispose`，dispose 幂等不
释放武器。失效模式：低帧率快速挥砍只有折线采样（无中间姿态
插值）；容量先于寿命淘汰时拖尾被截短；武器移出场景不自动解绑。

## PARTIAL

未独立盲评，机制演示级；真 GPU UNVERIFIED。GPU ping-pong 贴地雾
模拟、选择性 emission 辉光、transmission 折射拖尾登记待续，
见规格 §1.14。
