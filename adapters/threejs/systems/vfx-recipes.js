// vfx-recipes @approx PARTIAL
// Unity VFX 练习沉淀 (2026-12-18) + 主体形态打磨轮 (2026-12-19):
// 四道代表作分层+节拍配方数据化; 形态判据见 spec §1.10。
// 原理见 spec/particles-and-post.md §1.10 (Unity VFX Graph/Shuriken 映射)。
// 配方 = layer 栈 (particle-fx) + 地面反馈 + 点光节拍 + 截图时刻;
// 不是一次性演示代码: 换 seed/transformLayer 缩放/改色板即可复用。
// 失效长相逐配方登记在 failure 字段; 参数 tuned, 逐场景标定。
import { fxLayer, fxBudgetAudit, resolveTimeline } from './particle-fx.js';

const R = {
  // 爆炸火球 v2 形态: 球形火团升起成蘑菇冠 + 茎柱 + 暗烟壳环绕包裹
  // (非顶部灰盖) + 地面尘环/裂纹。温度梯度白->黄->橙->深红->暖烟。
  explosion: {
    title: '爆炸火球',
    shotTime: 0.42,
    beat: 'anticipation 0.03s 收缩光点 -> main 0.05-0.55s 火团扩张升起 -> decay 0.55-2.6s 烟冠扩散火花落',
    failure: '烟壳只盖顶读作灰帽 (须 nova 球壳环绕+lift 同步升); 火团不升读作地面篝火; additive 过量洗白丢温度梯度',
    light: { color: [1, 0.46, 0.14], peak: 10, at: 0.08, decay: 2.1, pos: [0, 1.25, 0] },
    ground: { radius: 3.2, color: [1, 0.42, 0.12], ring: 0.34, scorch: 1.15, glow: 0.36,
      cracks: 0.34, delay: 0.04, duration: 2.4 },
    layers: [
      // 烟体: gas 延迟升起, 暖暗色 (受火光染色, 非冷灰)
      { name: 'smoke', motion: 'gas', gasMode: 'blast', shape: 'smoke', count: 430,
        size: 0.16, glow: 1.0, life: 2.2, linger: 0.8, radius: 1.95, spread: 0.6,
        offset: 0.72, delay: 0.16, blending: 'normal', opacity: 0.8, spin: 0.7, detail: 1.7,
        softRange: 1.1,
        ramp: [[0, [0.042, 0.018, 0.009]], [0.4, [0.02, 0.012, 0.009]], [1, [0.008, 0.007, 0.006]]] },
      // 地面尘环: 贴地外扩的暖尘, 给爆炸落点重量
      { name: 'dust-ring', motion: 'burst', shape: 'smoke', count: 95, size: 0.36,
        glow: 0.95, life: 1.5, radius: 2.75, height: 0.22, spread: 0.72, offset: 0.1,
        blending: 'normal', opacity: 0.34, spin: 0.5, softRange: 0.7,
        sizeCurve: [[0, 0.55], [1, 1.5]],
        alphaCurve: [[0, 0.75], [0.6, 0.5], [1, 0]],
        ramp: [[0, [0.14, 0.09, 0.055]], [1, [0.05, 0.04, 0.032]]] },
      // 闪光核
      { name: 'flash', motion: 'burst', shape: 'glow', count: 4, size: 0.5,
        glow: 0.75, life: 0.26, radius: 0.4, height: 0.4, spread: 0.4, offset: 1.0,
        sizeCurve: [[0, 0.35], [0.25, 1.25], [1, 1.7]],
        alphaCurve: [[0, 1], [0.3, 0.85], [1, 0]],
        ramp: [[0, [1, 0.98, 0.92]], [0.5, [1, 0.82, 0.45]], [1, [1, 0.45, 0.12]]] },
      // 火团主体: 近球 nova + lift 升成蘑菇冠
      { name: 'fireball', motion: 'nova', shape: 'flame', count: 520, size: 0.3,
        glow: 0.46, blending: 'normal', opacity: 0.5, detail: 1.55, lobe: 0.34, life: 1.3, radius: 1.42, height: 1.72, spread: 0.56, offset: 1.12,
        lift: 0.78, spin: 1.6, softRange: 0.7,
        sizeCurve: [[0, 0.42], [0.3, 1.18], [0.7, 1.32], [1, 0.92]],
        alphaCurve: [[0, 0.62], [0.55, 0.56], [1, 0]],
        ramp: [[0, [1, 0.46, 0.11]], [0.3, [1, 0.26, 0.04]],
          [0.65, [0.74, 0.11, 0.014]], [1, [0.3, 0.04, 0.007]]],
        forces: { curl: 2.2, curlScale: 1.4, drag: 0.9, wind: [0.25, 0.7, 0] } },
      // 外焰壳: 深红大团块, 内部湍流明暗靠侵蚀+错峰二次爆 (delay 层)
      { name: 'flame-shell', motion: 'nova', shape: 'flame', count: 300, size: 0.42,
        glow: 0.68, blending: 'normal', opacity: 0.5, detail: 1.9, lobe: 0.4, life: 1.2, radius: 1.66, height: 1.86, spread: 0.6, offset: 1.14,
        lift: 0.74, spin: -1.1, softRange: 0.8,
        sizeCurve: [[0, 0.48], [0.35, 1.16], [1, 0.96]],
        alphaCurve: [[0, 0.55], [0.6, 0.5], [1, 0]],
        ramp: [[0, [0.96, 0.32, 0.05]], [0.55, [0.64, 0.12, 0.014]],
          [1, [0.26, 0.034, 0.006]]] },
      // 烟壳: nova 球壳环绕, 层序在火焰之后 (前侧烟真包裹, 非顶盖)
      { name: 'smoke-shell', motion: 'nova', shape: 'smoke', count: 150, size: 0.48,
        glow: 0.92, life: 1.9, radius: 1.82, height: 1.88, spread: 0.52, offset: 1.1,
        lift: 0.6, delay: 0.04, blending: 'normal', opacity: 0.46, spin: 0.8, softRange: 0.9, detail: 1.8, lobe: 0.42,
        sizeCurve: [[0, 0.5], [0.45, 1.18], [1, 1.38]],
        alphaCurve: [[0, 0.62], [0.28, 1], [0.85, 0.78], [1, 0]],
        ramp: [[0, [0.05, 0.024, 0.012]], [0.55, [0.028, 0.016, 0.011]], [1, [0.01, 0.008, 0.007]]] },
      // 暗烟丝: 火团内部暗隙 (明暗结构, 非均匀橙团的关键层)
      { name: 'dark-wisps', motion: 'nova', shape: 'smoke', count: 95, size: 0.34,
        glow: 0.9, life: 1.5, radius: 1.35, height: 1.6, spread: 0.62, offset: 1.08,
        lift: 0.72, delay: 0.1, blending: 'normal', opacity: 0.52, spin: -0.9,
        softRange: 0.8, detail: 1.9, lobe: 0.3,
        sizeCurve: [[0, 0.5], [0.45, 1.2], [1, 1.35]],
        alphaCurve: [[0, 0.5], [0.3, 1], [0.85, 0.8], [1, 0]],
        ramp: [[0, [0.03, 0.013, 0.006]], [1, [0.008, 0.006, 0.005]]] },
      { name: 'fireball-2nd', motion: 'nova', shape: 'flame', count: 150, size: 0.3,
        glow: 0.6, blending: 'normal', opacity: 0.36, detail: 1.8, lobe: 0.36, life: 0.95, radius: 1.15, height: 1.35, spread: 0.66, offset: 1.22,
        lift: 0.92, delay: 0.22, spin: 2.0, softRange: 0.7,
        sizeCurve: [[0, 0.4], [0.4, 1.2], [1, 0.9]],
        alphaCurve: [[0, 0.6], [0.6, 0.45], [1, 0]],
        ramp: [[0, [1, 0.5, 0.13]], [0.6, [0.8, 0.16, 0.02]], [1, [0.32, 0.045, 0.008]]] },
      // 蘑菇茎: 中心上升火焰柱连接地面与火冠
      { name: 'stem', motion: 'drift', shape: 'flame', count: 120, size: 0.3,
        glow: 0.5, blending: 'normal', opacity: 0.44, detail: 1.7, life: 1.05, radius: 0.52, height: 1.55, spread: 0.55, offset: 0.28,
        lift: 0.35, spin: -1.4, softRange: 0.6,
        sizeCurve: [[0, 0.6], [0.5, 1.1], [1, 0.85]],
        alphaCurve: [[0, 0.7], [0.65, 0.5], [1, 0]],
        ramp: [[0, [1, 0.55, 0.16]], [0.55, [0.92, 0.28, 0.045]], [1, [0.42, 0.07, 0.01]]] },
      // 内芯亮团
      { name: 'core', motion: 'nova', shape: 'flame', count: 30, size: 0.15,
        glow: 0.45, detail: 1.6, life: 0.8, radius: 0.6, height: 0.8, spread: 0.5, offset: 1.16,
        lift: 0.68, spin: -2.2, softRange: 0.5,
        sizeCurve: [[0, 0.5], [0.4, 1.25], [1, 0.85]],
        alphaCurve: [[0, 1], [0.6, 0.85], [1, 0]],
        ramp: [[0, [1, 0.94, 0.78]], [0.45, [1, 0.8, 0.36]], [1, [1, 0.5, 0.14]]] },
      // 火花 (减量: 上轮火花抢主体)
      { name: 'sparks', motion: 'burst', shape: 'spark', count: 210, size: 0.018,
        glow: 0.85, life: 1.25, radius: 2.9, height: 1.7, spread: 0.7, offset: 0.95,
        gravity: -3.4, trail: 0.03, stretch: 0.014,
        ramp: [[0, [1, 0.9, 0.62]], [0.5, [1, 0.54, 0.13]], [1, [0.72, 0.2, 0.025]]],
        forces: { drag: 0.55, floorY: 0.03, bounce: 0.42, friction: 0.35 } },
      // 碎片弧线 (放大可读)
      { name: 'debris', motion: 'debris', shape: 'shard', count: 20, size: 0.02,
        glow: 0.95, life: 2.2, radius: 2.5, height: 1.8, spread: 0.75, offset: 0.85,
        gravity: -7.5, blending: 'normal', opacity: 0.96,
        ramp: [[0, [0.065, 0.042, 0.028]], [1, [0.028, 0.023, 0.019]]] },
      { name: 'embers', motion: 'drift', shape: 'glow', count: 105, size: 0.042,
        glow: 0.9, life: 2.8, radius: 1.5, height: 2.7, spread: 0.6, offset: 0.7,
        delay: 0.35, alphaCurve: [[0, 0], [0.2, 1], [1, 0]],
        ramp: [[0, [1, 0.72, 0.32]], [1, [0.82, 0.27, 0.055]]] },
    ],
  },

  // 魔法传送门 v2 形态: 暗内盘纵深 (不再透见背景) + 亮 rim 环 +
  // 径向吸入 streak + 旋涡丝带。持续循环。
  portal: {
    title: '魔法传送门',
    shotTime: 2.6,
    beat: '持续循环, 呼吸周期约 2.4s (点光+光池同步), 吸入粒子单程错峰',
    failure: '内盘 additive-only 会透见背景柱读作光环 (须暗色 normal 内盘打底); rim 无定义读作散点环',
    light: { color: [0.25, 0.7, 1], peak: 11, at: 0, decay: 0, pos: [0, 1.7, 0.9], breathe: 2.4 },
    ground: { radius: 2.45, color: [0.16, 0.62, 1], ring: 0.16, scorch: 0, glow: 0.85,
      rune: 0.68, delay: 0, duration: 1, hold: true },
    layers: [
      // 吸入 streak: surge 向心+强拉伸显径向流向
      { name: 'inflow', motion: 'surge', shape: 'glow', count: 340, size: 0.04,
        glow: 0.44, life: 2.0, radius: 1.66, height: 1.35, turns: 2.6, spread: 0.8,
        offset: 0.35, stretch: 0.24, bandCount: 6,
        sizeCurve: [[0, 0.55], [0.7, 1], [1, 0.3]],
        alphaCurve: [[0, 0], [0.16, 1], [0.85, 0.92], [1, 0]],
        ramp: [[0, [0.08, 0.4, 1]], [0.6, [0.12, 0.75, 1]], [1, [0.75, 0.95, 1]]] },
      { name: 'orbit', motion: 'orbit', shape: 'glow', count: 220, size: 0.042,
        glow: 0.68, life: 3.4, radius: 1.95, height: 1.6, turns: 1.35, spread: 0.5,
        offset: 0.4, stretch: 0.12,
        alphaCurve: [[0, 0.3], [0.5, 1], [1, 0.3]],
        ramp: [[0, [0.42, 0.16, 1]], [0.5, [0.08, 0.7, 1]], [1, [0.42, 0.16, 1]]] },
      // 旋涡丝带 (加粗加亮, 三臂)
      { name: 'vortex', motion: 'vortex', shape: 'glow', count: 120, size: 0.085,
        glow: 0.36, life: 2.6, radius: 1.28, height: 2.1, turns: 2.9, spread: 0.38,
        offset: 0.3, trail: 0.72, bandCount: 3, segments: 20, taper: 0.82,
        alphaCurve: [[0, 0], [0.2, 0.98], [0.8, 0.92], [1, 0]],
        ramp: [[0, [0.06, 0.38, 1]], [0.55, [0.1, 0.85, 1]], [1, [0.8, 0.97, 1]]] },
      // 门芯辉光 (降量: 上轮中心过白)
      { name: 'core-glow', motion: 'drift', shape: 'glow', count: 5, size: 0.42,
        glow: 0.05, life: 2.4, radius: 0.45, height: 0.45, spread: 0.35, offset: 1.65,
        keys: [{ channel: 'glow', at: 0, value: 0.75, smooth: true },
          { channel: 'glow', at: 0.5, value: 1.2, smooth: true },
          { channel: 'glow', at: 1, value: 0.75, smooth: true }],
        ramp: [[0, [0.35, 0.8, 1]], [1, [0.55, 0.45, 1]]] },
      // rim 外溢电弧: 沿门缘切向窜动的亮弧 (外溢能量/环境扰动)
      { name: 'rim-arcs', motion: 'orbit', shape: 'glow', count: 42, size: 0.05,
        glow: 1.5, life: 1.1, radius: 1.62, height: 0.5, turns: 2.2, spread: 0.3,
        offset: 0.42, stretch: 0.3,
        alphaCurve: [[0, 0], [0.25, 1], [0.7, 0.9], [1, 0]],
        ramp: [[0, [0.75, 0.95, 1]], [1, [0.35, 0.55, 1]]] },
      { name: 'motes', motion: 'fountain', shape: 'glow', count: 125, size: 0.038,
        glow: 0.88, life: 2.6, radius: 1.15, height: 2.8, spread: 0.7, offset: 0.15,
        alphaCurve: [[0, 0], [0.15, 1], [1, 0]],
        ramp: [[0, [0.6, 0.95, 1]], [1, [0.4, 0.5, 1]]] },
    ],
  },

  // 闪电打击 v2 形态: 主弧芯晕增粗 + 分叉亮度层级 + 落点裂纹辉光 +
  // 环境闪光照亮柱列地面 (点光+半球闪光同步, demo 侧)。
  lightning: {
    title: '闪电打击',
    shotTime: 0.42,
    beat: '预警微光 0-0.25s -> 主弧 0.25-0.6s 闪烁包络 -> 落点爆发 -> 余烬烟缕 decay',
    failure: '芯晕太细读作折线; 无环境闪光则弧与场景脱节 (贴纸感); 分叉同亮读作蛛网',
    light: { color: [0.5, 0.66, 1], peak: 34, at: 0.27, decay: 4.4, pos: [0, 2.3, 0.6] },
    ground: { radius: 2.45, color: [0.42, 0.62, 1], ring: 0.17, scorch: 0.92, glow: 0.55,
      cracks: 1.35, delay: 0.25, duration: 1.9 },
    layers: [
      { name: 'warn', motion: 'surge', shape: 'glow', count: 90, size: 0.055,
        glow: 0.9, life: 0.26, radius: 0.9, height: 0.25, turns: 0.7, spread: 0.6,
        offset: 0.08, alphaCurve: [[0, 0], [0.4, 1], [1, 0.4]],
        ramp: [[0, [0.4, 0.6, 1]], [1, [0.95, 0.98, 1]]] },
      // 主弧蓝晕 (增粗 0.22->0.36)
      { name: 'bolt-halo', motion: 'bolt', shape: 'glow', count: 6, size: 0.44,
        glow: 0.9, life: 0.42, radius: 0.85, segments: 30, height: 5.6, spread: 0.1, offset: 0.08,
        delay: 0.25,
        ramp: [[0, [0.12, 0.34, 1]], [1, [0.5, 0.2, 1]]] },
      // 主弧白芯 (增粗 0.075->0.115, 进 bloom)
      { name: 'bolt-core', motion: 'bolt', shape: 'glow', count: 5, size: 0.16,
        glow: 3.0, life: 0.42, radius: 0.68, segments: 30, height: 5.6, spread: 0.05, offset: 0.08,
        delay: 0.25,
        ramp: [[0, [1, 1, 1]], [1, [0.82, 0.9, 1]]] },
      // 分叉 (加粗加亮, 亮度低于主干保层级)
      { name: 'bolt-fork', motion: 'bolt', shape: 'glow', count: 11, size: 0.078,
        glow: 1.8, life: 0.38, radius: 1.9, segments: 22, height: 5.6, spread: 0.9, offset: 0.08,
        delay: 0.27,
        ramp: [[0, [0.62, 0.78, 1]], [1, [0.42, 0.3, 1]]] },
      // 落点闪光 (放大)
      { name: 'impact-flash', motion: 'burst', shape: 'glow', count: 6, size: 0.44,
        glow: 0.85, life: 0.32, radius: 0.55, height: 0.5, spread: 0.4, offset: 0.38,
        delay: 0.25, sizeCurve: [[0, 0.4], [0.3, 1.35], [1, 1.9]],
        alphaCurve: [[0, 1], [1, 0]],
        ramp: [[0, [1, 1, 1]], [1, [0.45, 0.6, 1]]] },
      { name: 'sparks', motion: 'burst', shape: 'spark', count: 230, size: 0.022,
        glow: 1.0, life: 1.15, radius: 2.0, height: 1.7, spread: 0.75, offset: 0.32,
        delay: 0.25, gravity: -6.0, trail: 0.05, stretch: 0.028,
        ramp: [[0, [1, 1, 1]], [0.4, [0.65, 0.8, 1]], [1, [0.4, 0.45, 1]]],
        forces: { drag: 0.5, floorY: 0.03, bounce: 0.4, friction: 0.35 } },
      { name: 'afterglow', motion: 'drift', shape: 'glow', count: 95, size: 0.045,
        glow: 0.68, life: 2.2, radius: 1.15, height: 2.4, spread: 0.65, offset: 0.28,
        delay: 0.4, alphaCurve: [[0, 0], [0.2, 1], [1, 0]],
        ramp: [[0, [0.7, 0.85, 1]], [1, [0.45, 0.4, 0.95]]] },
      { name: 'smoke', motion: 'gas', gasMode: 'blast', shape: 'smoke', count: 230,
        size: 0.11, glow: 0.95, life: 2.4, linger: 0.6, radius: 1.1, spread: 0.5,
        offset: 0.45, delay: 0.35, blending: 'normal', opacity: 0.58, spin: 0.8,
        softRange: 0.9,
        ramp: [[0, [0.055, 0.064, 0.095]], [1, [0.017, 0.017, 0.024]]] },
    ],
  },

  // 治愈光尘 v2 形态: 双螺旋丝带+光尘沿螺旋密度梯度 (bandCount=2,
  // column 剖面) + 柔边光柱 + 地面符文环。持续循环。
  heal: {
    title: '治愈光尘',
    shotTime: 2.3,
    beat: '持续循环, 2s 呼吸 (光池+点光), 双螺旋光尘单程错峰上升消散',
    failure: '光尘 spread 太大弥散无轮廓 (须 band 分组+column 剖面锁螺旋); 光柱硬边读作灯罩 (fresnel 柔边+纵向双端淡出)',
    light: { color: [0.82, 1, 0.5], peak: 8.5, at: 0, decay: 0, pos: [0, 1.35, 0.5], breathe: 2.0 },
    ground: { radius: 2.25, color: [0.55, 1, 0.42], ring: 0.2, scorch: 0, glow: 0.82,
      rune: 0.55, delay: 0, duration: 1, hold: true },
    layers: [
      // 双螺旋光尘主体: spread 收紧锁带, 大小纵深分层
      { name: 'rising', motion: 'vortex', shape: 'glow', count: 580, size: 0.042,
        glow: 1.15, life: 2.9, radius: 1.02, height: 3.05, turns: 1.75, spread: 0.2,
        offset: 0.1, stretch: 0.02, bandCount: 2, radialProfile: 'column',
        sizeCurve: [[0, 0.45], [0.45, 1.2], [1, 0.55]],
        alphaCurve: [[0, 0], [0.14, 1], [0.78, 0.95], [1, 0.3]],
        ramp: [[0, [0.12, 0.9, 0.22]], [0.5, [0.55, 1, 0.18]], [1, [1, 0.62, 0.08]]] },
      // 双螺旋丝带 (主带, 加粗加亮)
      { name: 'ribbon', motion: 'vortex', shape: 'glow', count: 30, size: 0.14,
        glow: 0.92, life: 3.1, radius: 0.98, height: 3.0, turns: 1.75, spread: 0.12,
        offset: 0.08, trail: 0.55, bandCount: 2, radialProfile: 'column', segments: 22, taper: 0.88,
        alphaCurve: [[0, 0], [0.18, 0.95], [0.85, 0.9], [1, 0]],
        ramp: [[0, [0.16, 0.95, 0.28]], [1, [1, 0.66, 0.1]]] },
      // 副带错相四分之一圈, 加密螺旋读数
      { name: 'ribbon-2', motion: 'vortex', shape: 'glow', count: 20, size: 0.075,
        glow: 0.3, life: 3.1, radius: 0.88, height: 2.9, turns: 1.75, spread: 0.14,
        offset: 0.12, trail: 0.42, bandCount: 2, bandShift: 0.25, radialProfile: 'column', segments: 22, taper: 0.88,
        alphaCurve: [[0, 0], [0.2, 0.9], [0.85, 0.85], [1, 0]],
        ramp: [[0, [0.62, 1, 0.48]], [1, [1, 0.82, 0.34]]] },
      // 中心柔光柱粒子
      { name: 'column', motion: 'drift', shape: 'glow', count: 9, size: 0.6,
        glow: 0.07, life: 2.6, radius: 0.42, height: 2.7, spread: 0.38, offset: 0.32,
        keys: [{ channel: 'glow', at: 0, value: 0.8, smooth: true },
          { channel: 'glow', at: 0.5, value: 1.2, smooth: true },
          { channel: 'glow', at: 1, value: 0.8, smooth: true }],
        ramp: [[0, [0.55, 1, 0.48]], [1, [1, 0.84, 0.36]]] },
      { name: 'petals', motion: 'rain', shape: 'petal', count: 24, size: 0.06,
        glow: 0.6, life: 3.6, radius: 1.65, height: 3.2, spread: 0.8, offset: 0.1,
        blending: 'normal', opacity: 0.72, spin: 1.2,
        alphaCurve: [[0, 0], [0.12, 1], [0.85, 1], [1, 0]],
        ramp: [[0, [0.36, 0.5, 0.26]], [1, [0.18, 0.4, 0.15]]] },
      { name: 'gather', motion: 'surge', shape: 'glow', count: 170, size: 0.048,
        glow: 0.8, life: 1.9, radius: 1.85, height: 0.35, turns: 0.9, spread: 0.8,
        offset: 0.06, stretch: 0.05,
        alphaCurve: [[0, 0], [0.2, 1], [1, 0]],
        ramp: [[0, [0.42, 0.98, 0.42]], [1, [1, 0.86, 0.38]]] },
    ],
  },
};

export const VFX_RECIPE_NAMES = Object.keys(R);

// 取配方副本 (层经 fxLayer 补默认值); overrides 可改 ground/light/shotTime。
export function vfxRecipe(name, overrides = {}) {
  const base = R[name];
  if (!base) throw new Error('unknown vfx recipe: ' + name);
  return {
    name, title: base.title, beat: base.beat, failure: base.failure,
    shotTime: overrides.shotTime ?? base.shotTime,
    light: { ...base.light, ...(overrides.light || {}) },
    ground: { ...base.ground, ...(overrides.ground || {}) },
    layers: base.layers.map(l => fxLayer(JSON.parse(JSON.stringify(l)))),
  };
}

export function vfxRecipeAudit(name) {
  const r = vfxRecipe(name);
  return fxBudgetAudit(resolveTimeline(r.layers));
}

// 点光节拍: peak 在 at 时刻, decay 指数衰减 (1/s); breathe 持续呼吸周期秒。
export function vfxLightIntensity(light, t) {
  if (light.breathe)
    return light.peak * (0.82 + 0.18 * Math.sin(t * Math.PI * 2 / light.breathe));
  if (t < light.at) return light.peak * 0.06 * (t / Math.max(0.01, light.at));
  return light.peak * Math.exp(-(t - light.at) * light.decay);
}

// ---- 场景级成形体层 (Unity VFX mesh/quad output 等价物) ----
// 传送门旋涡盘: 暗色 normal 内盘打底 (纵深, 不透见背景) + additive
// 极坐标螺旋滚动 + rim 环管定义门边 + 符文刻度 (程序化, 无纹理)。
// 上轮教训: 纯 additive 盘中心过透过白, 背景柱穿透读作光环贴纸。
const DISC_FRAG = `
precision highp float;
uniform float uTime; uniform vec3 uColorA; uniform vec3 uColorB; uniform float uAlpha;
varying vec2 vUv;
float hash21(vec2 p){ p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x),
             mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y); }
void main(){
  vec2 q = vUv * 2.0 - 1.0;
  float r = length(q);
  if (r > 1.0) discard;
  float ang = atan(q.y, q.x);
  float spiral = vnoise(vec2(ang * 2.2 + r * 5.5 - uTime * 1.4, r * 4.0 - uTime * 0.7));
  float arms = 0.5 + 0.5 * sin(ang * 3.0 + r * 9.0 - uTime * 2.6);
  float streak = vnoise(vec2(ang * 9.0 - uTime * 2.2, r * 7.0));
  float body = smoothstep(1.0, 0.15, r) * (0.2 + 0.8 * spiral)
    * (0.4 + 0.6 * arms) * (0.65 + 0.6 * streak);
  float rimN = 0.65 + 0.7 * vnoise(vec2(ang * 5.0 - uTime * 1.7, 3.7));
  float rim = smoothstep(0.07, 0.0, abs(r - 0.95)) * 1.5 * rimN;
  float ticks = smoothstep(0.75, 0.95, sin(ang * 36.0)) * smoothstep(0.05, 0.0, abs(r - 0.86));
  float core = pow(smoothstep(0.42, 0.0, r), 2.0) * 0.34;
  float a = (body * 0.4 + rim * 0.9 + ticks * 0.5 + core * 0.3) * uAlpha;
  vec3 col = mix(uColorA, uColorB, clamp(r + spiral * 0.3, 0.0, 1.0));
  gl_FragColor = vec4(col * a, a);
}`;
const DISC_VERT = `varying vec2 vUv;
void main(){ vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export function makeVortexDisc(THREE, { radius = 1.55, y = 1.75,
  colorA = [0.06, 0.42, 1], colorB = [0.26, 0.08, 0.92], alpha = 0.22,
  dark = [0.003, 0.01, 0.045], darkAlpha = 0.95 } = {}) {
  const group = new THREE.Group();
  // 暗内盘: normal 混合深蓝盘, 螺旋暗纹 + 中心更深 (纵深消失点)
  const darkMat = new THREE.ShaderMaterial({
    vertexShader: DISC_VERT,
    fragmentShader: `precision highp float;
      uniform float uTime; uniform vec3 uDark; uniform float uAlpha;
      varying vec2 vUv;
      float hash21(vec2 p){ p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23); return fract(p.x * p.y); }
      float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x),
                   mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        vec2 q = vUv * 2.0 - 1.0;
        float r = length(q);
        if (r > 1.0) discard;
        float ang = atan(q.y, q.x);
        float spiral = vnoise(vec2(ang * 2.2 + r * 5.5 - uTime * 1.4, r * 4.0 - uTime * 0.7));
        float depth = mix(0.35, 1.25, smoothstep(0.0, 0.95, r));
        vec3 col = uDark * depth * (0.7 + 0.6 * spiral)
          + vec3(0.02, 0.1, 0.22) * pow(smoothstep(0.9, 0.25, r), 2.0);
        float a = uAlpha * smoothstep(1.0, 0.96, r);
        gl_FragColor = vec4(col * a, a);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uTime: { value: 0 }, uAlpha: { value: darkAlpha },
      uDark: { value: new THREE.Vector3(...dark) } },
  });
  const darkMesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), darkMat);
  darkMesh.position.z = -0.06;
  darkMesh.renderOrder = 6;
  darkMesh.userData.noDepth = true;
  group.add(darkMesh);
  const mat = new THREE.ShaderMaterial({
    vertexShader: DISC_VERT, fragmentShader: DISC_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    uniforms: { uTime: { value: 0 }, uAlpha: { value: alpha },
      uColorA: { value: new THREE.Vector3(...colorA) },
      uColorB: { value: new THREE.Vector3(...colorB) } },
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), mat);
  mesh.renderOrder = 8;
  mesh.userData.noDepth = true;
  group.add(mesh);
  // rim 环管: 实体亮边定义门轮廓 (粒子散点环立不住)
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.97, radius * 0.028, 10, 72),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.75, 1.6),
      transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending,
      depthWrite: false }));
  rim.renderOrder = 9;
  rim.userData.noDepth = true;
  group.add(rim);
  group.position.y = y;
  return { object3d: group,
    update(t) { mat.uniforms.uTime.value = t; darkMat.uniforms.uTime.value = t;
      rim.material.opacity = 0.72 + 0.2 * Math.sin(t * Math.PI * 2 / 2.4); } };
}

// 治愈光柱: 开放锥面 additive, 中心亮 (视线穿柱最长) + 边缘 fresnel
// 柔收 + 纵向双端淡出 + 缓慢滚动条纹。硬边截顶读作灯罩, 双端淡出是关键。
const COLUMN_FRAG = `
precision highp float;
uniform float uTime; uniform vec3 uColor; uniform float uAlpha;
varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
void main(){
  float ndv = abs(dot(normalize(vNormal), normalize(vView)));
  float center = pow(ndv, 1.35);
  float vert = smoothstep(0.0, 0.3, vUv.y) * smoothstep(1.0, 0.5, vUv.y);
  float stripes = 0.8 + 0.2 * sin(vUv.x * 40.0 + uTime * 1.8);
  float a = (0.02 + center * 0.3) * vert * stripes * uAlpha;
  gl_FragColor = vec4(uColor * a, a);
}`;
const COLUMN_VERT = `
varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
void main(){ vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalMatrix * normal; vView = -mv.xyz;
  gl_Position = projectionMatrix * mv; }`;
export function makeLightColumn(THREE, { radius = 1.15, height = 3.0,
  color = [0.62, 1, 0.46], alpha = 0.16 } = {}) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: COLUMN_VERT, fragmentShader: COLUMN_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    uniforms: { uTime: { value: 0 }, uAlpha: { value: alpha },
      uColor: { value: new THREE.Vector3(...color) } },
  });
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.72, radius, height, 48, 1, true), mat);
  mesh.position.y = height / 2;
  mesh.renderOrder = 7;
  mesh.userData.noDepth = true;
  return { object3d: mesh, update(t) { mat.uniforms.uTime.value = t; } };
}
