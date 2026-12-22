// impact-kit 单测: 五拍包络/trauma 震屏/三值色板/bloom 纪律/占幅靶
import assert from 'node:assert';
import { impactEnvelope, sustainEnvelope, cameraImpact, impactPalette,
  bloomDiscipline, framingTarget, IMPACT_MODES, CORE_VARIANTS, makeSubjectCore }
  from '../adapters/threejs/systems/impact-kit.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// 五拍: 蓄力内吸 -> 峰值过冲 -> 沉降 -> 余韵地板
const e0 = impactEnvelope(0), ePre = impactEnvelope(0.3),
  ePeak = impactEnvelope(0.42), eLate = impactEnvelope(3);
ok(e0.phase === 'anticipation' && e0.charge === 0, 't0 蓄力');
ok(ePre.scale < 1.05, '蓄力内吸尺度不超');
ok(ePeak.phase === 'climax' && ePeak.punch > 0.9, '峰值 punch');
ok(ePeak.scale > 1.1 && ePeak.scale <= 1.25, '过冲带 1.12-1.25');
ok(eLate.phase === 'aftermath' && eLate.glow > 0 && eLate.glow < 0.3,
  '余韵地板非零不洗白');
ok(Math.abs(impactEnvelope(0.42).scale - ePeak.scale) < 1e-12, '纯函数确定性');
for (let t = 0; t < 5; t += 0.05) {
  const e = impactEnvelope(t);
  ok(Number.isFinite(e.scale) && Number.isFinite(e.glow), '包络有限');
}

// 持续型: 开场过冲后呼吸不衰减到零
const s1 = sustainEnvelope(0.5), s5 = sustainEnvelope(5);
ok(s1.punch > 0.9 && s5.glow > 0.8 && s5.phase === 'payload', '持续型呼吸');

// trauma 震屏: trauma^2 小事件几乎不动, FOV punch 有界衰减
const small = cameraImpact(0.05, [{ at: 0, trauma: 0.15 }]);
const big = cameraImpact(0.05, [{ at: 0, trauma: 0.7 }]);
ok(Math.abs(big.shakeY) > Math.abs(small.shakeY) * 4, 'trauma 平方放大');
ok(big.fovPunch > 3 && big.fovPunch <= 7, 'FOV punch 4-7 带');
ok(cameraImpact(2, [{ at: 0, trauma: 0.7 }]).fovPunch < 0.1, 'FOV 衰减');
ok(cameraImpact(0, [{ at: 1, trauma: 0.7 }]).trauma === 0, '事件前无震');
ok(cameraImpact(0.1, [{ at: 0, trauma: 2 }]).trauma <= 1, 'trauma 封顶');

// 三值色板: rim 暗 / body 饱和 / core 近白带色偏非纯白
const pal = impactPalette([1, 0.4, 0.1]);
ok(Math.max(...pal.rim) < 0.2, 'rim 暗');
ok(pal.body[0] > pal.body[2] + 0.4, 'body 饱和分离');
ok(Math.min(...pal.core) > 0.8 && Math.max(...pal.core) <= 1
  && pal.core[0] > pal.core[2], 'core 近白带色偏');

// bloom 纪律与占幅靶
const bl = bloomDiscipline(1);
ok(bl.threshold >= 1 && bl.strength <= 0.5 && bl.radius <= 0.34, '选择性 bloom');
ok(framingTarget('burst').minHeightFrac >= 0.55, '爆发占幅靶');
ok(framingTarget('sustain').minHeightFrac >= 0.45, '持续占幅靶');
ok(IMPACT_MODES.length === 6, '六模式');


// ---- 2026-12-22 打磨: 包络连续性/剂量封顶/极端参数卫生 ----
// 峰值帧 scale/afterglow 连续 (旧跳变 0.139/1.0), 内吸底 ~0.82
ok(Math.abs(impactEnvelope(0.42 - 1e-6).scale
  - impactEnvelope(0.42).scale) < 1e-4, 'peak scale continuous');
ok(Math.abs(impactEnvelope(0.42 - 1e-6).afterglow - 1) < 1e-4,
  'peak afterglow continuous');
let dip = 9; for (let t = 0; t < 0.42; t += 0.002)
  dip = Math.min(dip, impactEnvelope(t).scale);
ok(dip > 0.8 && dip < 0.85, 'anticipation dip ~0.82');
// anticipation 参数真接线: 蓄力段秒数定相位界, telegraph 窗 70ms
ok(impactEnvelope(0.34).phase === 'anticipation'
  && impactEnvelope(0.36).phase === 'telegraph', 'anticipation wired');
ok(impactEnvelope(0.2, { anticipation: 0.1 }).phase === 'telegraph',
  'anticipation custom');
// 极端参数永不产 NaN/Infinity, 负 decay 不爆炸
for (const e of [impactEnvelope(NaN), impactEnvelope(Infinity),
  impactEnvelope(3, { decay: -2 }), impactEnvelope(0.42, { overshoot: NaN }),
  sustainEnvelope(1, { breatheAmp: NaN }), sustainEnvelope(Infinity)])
  ok(Object.values(e).every(v => typeof v !== 'number'
    || Number.isFinite(v)), 'envelope finite under extremes');
ok(impactEnvelope(3, { decay: -2 }).glow <= 1, 'negative decay clamped');
ok(sustainEnvelope(0, { openAt: 0 }).charge === 1, 'openAt=0 instant open');
// cameraImpact: 多事件震幅与 trauma 同封顶 (旧 10 事件震幅 x10)
{
  const ev10 = Array.from({ length: 10 },
    () => ({ at: 0, trauma: 0.7, dir: [1, 1] }));
  let m1 = 0, m10 = 0;
  for (let t = 0; t < 0.4; t += 0.001) {
    const a = cameraImpact(t, [ev10[0]]), b = cameraImpact(t, ev10);
    m1 = Math.max(m1, Math.hypot(a.shakeX, a.shakeY));
    m10 = Math.max(m10, Math.hypot(b.shakeX, b.shakeY));
  }
  // 封顶口径: trauma=1 时震幅上限 0.16 (旧 10 事件达 0.784)
  ok(m10 <= 0.17 && m10 < 0.784 / 4, 'multi-event shake capped');
  ok(cameraImpact(0.01, [{ at: 0, trauma: -0.7 }]).fovPunch === 0,
    'negative trauma no negative fov');
  ok(Number.isFinite(cameraImpact(0.1,
    [{ at: 0, trauma: NaN }]).shakeX), 'NaN trauma dropped');
  ok(cameraImpact(0, null).trauma === 0, 'null events safe');
}
// bloom strength 不越 spec 带顶 0.45, 负 intensity 不产负强度
ok(bloomDiscipline(1.5).strength <= 0.45
  && bloomDiscipline(-3).strength >= 0
  && Number.isFinite(bloomDiscipline(NaN).strength), 'bloom dose clamp');
// palette 负/NaN 通道钳 0
ok(impactPalette([-1, 0.5, 0.2]).rim.every(v => v >= 0)
  && impactPalette([NaN, 1, 1]).core.every(Number.isFinite),
  'palette sanitized');

// impact3 语义核心变体: 清单唯一 + 未知变体抛错 (校验先于 THREE 使用)
ok(new Set(CORE_VARIANTS).size === CORE_VARIANTS.length
  && CORE_VARIANTS.length >= 18, 'core variants unique');
assert.throws(() => makeSubjectCore(null, { variant: 'nope' }),
  /unknown core variant/); n++;

console.log(`impact-kit: ${n} passed, 0 failed`);
