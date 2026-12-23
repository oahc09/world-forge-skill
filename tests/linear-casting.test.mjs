// linear-casting 纯核单测: 瞄准解算/状态机/米制读数/front 解析时钟/
// 无量纲记录/snap/beam 权重/kink/角色分区/预算契约/合并防护
// node tests/linear-casting.test.mjs
import {
  aimResolve, aimReveal, aimTransition, arrowSDF, zoneBoundary,
  chevronPhase, snapOvershoot, frontDistance, frontArrivalTime,
  castFrontState, frontEventCount, makeFrontRecords, resolveFrontRecord,
  shapeHash, beamLayerWeights, beamLayerAudit, beamRadiusAt,
  kinkNoise, filamentSeed, pinchFactor, stripRoleAt,
  makeLightPool, makeCooldowns, makeRateEmitter, mergeLiveSettings,
} from '../adapters/threejs/detail/linear-casting.js';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  cond ? pass++ : (fail++, console.log('FAIL', name, extra));
};
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
const throws = (name, fn) => { try { fn(); ok(name, false, 'no throw'); } catch { ok(name, true); } };

// aimResolve: 基本/钳制/minRange/退化/zone 落点
{
  const a = aimResolve({ x: 0, z: 0 }, { x: 0, z: 10 }, { range: 15, minRange: 2 });
  ok('aim valid', a.valid && near(a.distance, 10) && near(a.yaw, 0));
  ok('aim target', near(a.target.x, 0) && near(a.target.z, 10));
  const over = aimResolve({ x: 0, z: 0 }, { x: 30, z: 40 }, { range: 15 });
  ok('aim over-range clamps valid', over.valid && near(over.distance, 15));
  ok('aim direction unit', near(Math.hypot(over.direction.x, over.direction.z), 1));
  const close = aimResolve({ x: 0, z: 0 }, { x: 0, z: 1 }, { range: 15, minRange: 2 });
  ok('aim too-close invalid', !close.valid && close.rejectReason === 'too-close' && near(close.distance, 2));
  const none = aimResolve({ x: 1, z: 2 }, null, { range: 15, lastYaw: 0.5 });
  ok('aim no-ground keeps yaw', !none.valid && none.rejectReason === 'no-ground' && near(none.yaw, 0.5));
  const zone = aimResolve({ x: 0, z: 0 }, { x: 3, z: 4 }, { range: 12, shape: 'zone', zoneRadius: 2.5 });
  ok('zone target=pointAt(1)', near(zone.target.x, 3) && near(zone.target.z, 4) && near(zone.zoneRadius, 2.5));
  throws('minRange>range throws', () => aimResolve({ x: 0, z: 0 }, { x: 1, z: 1 }, { range: 3, minRange: 5 }));
  throws('zone radius required', () => aimResolve({ x: 0, z: 0 }, { x: 1, z: 1 }, { range: 3, shape: 'zone' }));
  throws('NaN hit throws', () => aimResolve({ x: 0, z: 0 }, { x: NaN, z: 1 }, { range: 3 }));
}

// 状态机: reject 保持 armed, cast 载荷拷贝
{
  ok('arm', aimTransition('idle', 'arm').state === 'armed');
  const bad = aimResolve({ x: 0, z: 0 }, { x: 0, z: 0.5 }, { range: 9, minRange: 2 });
  const rej = aimTransition('armed', 'confirm', bad);
  ok('reject stays armed', rej.state === 'armed' && rej.emit === 'reject');
  const good = aimResolve({ x: 0, z: 0 }, { x: 0, z: 5 }, { range: 9 });
  const cast = aimTransition('armed', 'confirm', good);
  ok('cast disarms', cast.state === 'idle' && cast.emit === 'cast' && near(cast.cast.distance, 5));
  good.target.z = 999;
  ok('cast payload is copy', cast.cast.target.z === 5);
  ok('cancel', aimTransition('armed', 'cancel').emit === 'cancel');
  ok('reveal pure', near(aimReveal(0.09, { revealTime: 0.18 }), 0.5) && aimReveal(9) === 1);
}

// 米制读数: 箭头 SDF 符号/恒宽, zone 外唇诚实, chevron
{
  ok('arrow inside shaft', arrowSDF(0, 2, { length: 6 }) < 0);
  ok('arrow outside shaft', arrowSDF(0.5, 2, { length: 6 }) > 0);
  ok('arrow inside head', arrowSDF(0, 5.7, { length: 6 }) < 0);
  ok('arrow beyond tip', arrowSDF(0, 6.4, { length: 6 }) > 0);
  // 恒宽: 3m 与 15m 射程下杆边 SDF 相同 (米制不随射程缩放)
  ok('shaft width metre-constant',
    near(arrowSDF(0.21, 1.5, { length: 3 }), arrowSDF(0.21, 1.5, { length: 15 }), 1e-9));
  const zb = zoneBoundary(2.5, { thickness: 0.34 });
  ok('zone outer=true radius', near(zb.outer, 2.5) && near(zb.inner, 2.16));
  const p1 = chevronPhase(0, 1, 0), p2 = chevronPhase(0.5, 1, 0);
  ok('chevron skewed by |x|', p1 !== p2 && p1 >= 0 && p1 < 1);
}

// snap: 落回 1, 中途过冲, 单调段外峰值量级
{
  ok('snap ends at 1', near(snapOvershoot(1), 1) && near(snapOvershoot(0), 0));
  let peak = 0; for (let u = 0; u <= 1; u += 0.005) peak = Math.max(peak, snapOvershoot(u));
  ok('snap peak ~1.13', peak > 1.1 && peak < 1.16, peak);
}

// front 解析时钟: 积分/反函数往返/相位/charge 扣前锋/按米付清
{
  ok('front zero', frontDistance(0, { speed: 10 }) === 0);
  ok('front ramp integral', near(frontDistance(0.08, { speed: 10, easeTime: 0.08 }), 10 * 0.08 * 2 / 3));
  ok('front cruise', near(frontDistance(1.08, { speed: 10, easeTime: 0.08 }), 10 * 0.08 * 2 / 3 + 10));
  for (const L of [0.1, 0.5, 3, 15]) {
    const t = frontArrivalTime(L, { speed: 12, easeTime: 0.08 });
    ok(`arrival roundtrip ${L}`, near(frontDistance(t, { speed: 12, easeTime: 0.08 }), L, 1e-6));
  }
  // 射程不改变传播速度: 长短两发同速段 front 相同
  ok('front speed range-independent',
    near(castFrontState(0.5, { length: 6, speed: 12 }).front,
         castFrontState(0.5, { length: 15, speed: 12 }).front));
  const st = castFrontState(0.3, { length: 6, speed: 12, charge: 0.45 });
  ok('charge holds front', st.phase === 'charge' && st.front === 0);
  const arr = frontArrivalTime(6, { speed: 12 });
  ok('impact phase', castFrontState(arr + 0.2, { length: 6, speed: 12 }).phase === 'impact');
  ok('fadeT continuous', near(castFrontState(arr + 1.1, { length: 6, speed: 12 }).fadeT, 1, 1e-6));
  ok('done', castFrontState(99, { length: 6, speed: 12 }).phase === 'done');
  ok('front events per metre', frontEventCount(2.3, 0.5) === 5 && frontEventCount(0, 0.5) === 0);
  throws('speed<=0 throws', () => frontDistance(1, { speed: 0 }));
}

// 无量纲记录: 确定性/排序/bias 聚集/live 现算
{
  const a = makeFrontRecords(7, 50), b = makeFrontRecords(7, 50);
  ok('records deterministic', JSON.stringify(a) === JSON.stringify(b));
  ok('records sorted', a.every((r, i) => i === 0 || a[i - 1].along <= r.along));
  ok('records dimensionless', a.every(r => r.along >= 0 && r.along <= 1 && Math.abs(r.lateral) <= 1));
  const biased = makeFrontRecords(7, 200, { bias: 0.5 });
  const mean = biased.reduce((s, r) => s + r.along, 0) / 200;
  ok('bias crowds impact', mean > 0.6, mean);
  const rec = { along: 1, lateral: 1, jitterA: 0, jitterB: 0, variant: 2 };
  const r1 = resolveFrontRecord(rec, { length: 10, height: 3 });
  const r2 = resolveFrontRecord(rec, { length: 20, height: 6 });
  ok('live resolve rescales', near(r2.distance, 2 * r1.distance) && near(r2.heightMeters, 2 * r1.heightMeters));
  ok('shape hash stable', shapeHash({ a: 1, b: 2 }) === shapeHash({ b: 2, a: 1 })
    && shapeHash({ a: 1 }) !== shapeHash({ a: 2 }));
}

// beam 三层: 轴向 core 强, 边缘 shell/halo 强; 审计抓白管
{
  const axis = beamLayerWeights(1), edge = beamLayerWeights(0);
  ok('core axis-weighted', axis.core > edge.core);
  ok('shell rim-weighted', edge.shell > axis.shell * 0.9 && edge.halo > axis.halo);
  ok('audit ok default', beamLayerAudit({}).ok);
  ok('audit white tube', !beamLayerAudit({ coreWidth: 0.6, shellWidth: 0.62, coreFill: 0.9 }).ok);
  ok('radius flares at end', beamRadiusAt(1) > beamRadiusAt(0.5) && beamRadiusAt(0) < beamRadiusAt(0.5));
}

// kink: 线性拐角/确定性/两端 pinch/restrike 换种子
{
  ok('kink deterministic', kinkNoise(1.23, 42) === kinkNoise(1.23, 42));
  ok('kink bounded', Math.abs(kinkNoise(3.7, 9)) <= 1);
  ok('pinch head pinned', pinchFactor(0) === 0 && pinchFactor(0.5) === 1);
  ok('pinch tail converge', near(pinchFactor(1, { converge: 1 }), 0, 1e-9));
  ok('restrike reseeds', filamentSeed(1, 0, 0.01) !== filamentSeed(1, 0, 0.2));
  ok('crawl same epoch', filamentSeed(1, 0, 0.01) === filamentSeed(1, 0, 0.05));
}

// 角色分区: count=0 退役, f 开区间
{
  ok('role leash', stripRoleAt(2, [6, 16, 20, 14]).role === 0);
  ok('role rim', stripRoleAt(55, [6, 16, 20, 14]).role === 3);
  ok('role retired skips', stripRoleAt(0, [0, 16]).role === 1);
  ok('role out of range', stripRoleAt(56, [6, 16, 20, 14]) === null);
  const f = stripRoleAt(6, [6, 16]).f;
  ok('role f open interval', f > 0 && f < 1);
}

// 预算契约: 灯池耗尽 null/渐隐不 pop, 冷却独立, 发射器帧率无关
{
  const pool = makeLightPool(2);
  const s1 = pool.acquire(), s2 = pool.acquire();
  ok('pool exhausts null', pool.acquire() === null);
  s1.intensity = 5; pool.release(s1);
  pool.update(0.05);
  const s3 = pool.acquire();
  ok('reacquire keeps fade residual', s3 === s1 && s3.intensity > 0 && s3.intensity < 5);
  const cd = makeCooldowns({ q: 4, e: 8 });
  ok('cooldown spend', cd.spend('q', 0) && !cd.spend('q', 1) && cd.spend('e', 1));
  ok('cooldown remaining', near(cd.remaining('q', 1), 3) && cd.ready('q', 4));
  const em1 = makeRateEmitter(), em2 = makeRateEmitter();
  let n1 = 0, n2 = 0;
  for (let i = 0; i < 60; i++) n1 += em1.emit(90, 1 / 60).count;
  for (let i = 0; i < 30; i++) n2 += em2.emit(90, 1 / 30).count;
  ok('emitter frame-rate independent', n1 === 90 && n2 === 90, `${n1}/${n2}`);
  const capped = makeRateEmitter({ maxPerFrame: 10 }).emit(10000, 1);
  ok('emitter cap reports dropped', capped.count === 10 && capped.dropped === 9990);
}

// live 合并: identity 保/未知键忽略/污染与类型漂移抛错
{
  const settings = { ice: { height: 3, color: '#aabbcc' }, global: { speed: 1 } };
  const iceRef = settings.ice;
  mergeLiveSettings(settings, { ice: { height: 5 }, unknown: 1 });
  ok('merge in place identity', settings.ice === iceRef && settings.ice.height === 5);
  throws('proto pollution blocked', () => mergeLiveSettings(settings, JSON.parse('{"__proto__":{"x":1}}')));
  ok('no pollution happened', ({}).x === undefined);
  throws('type drift blocked', () => mergeLiveSettings(settings, { ice: { height: 'tall' } }));
}

console.log(`linear-casting: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
