// systems/swash-audio @approx PARTIAL
// 模拟驱动音频:swash sim 状态 -> 8 扇区能量契约 + 离散事件 ->
// 六频带噪声+颗粒+双耳近似合成,纯 JS 生成 PCM/WAV 可离线验证。
// 契约见 spec/swash-system.md §9(本件为其实现,接口建议见验证报告)。
// 原创实现:机制(扇区降维/频带噪声/颗粒/球头双耳)为通用声学方法,
// 未抄任何外部仓代码/参数/资产。PARTIAL:无真人听测,听感 UNVERIFIED,
// 只验信号统计(rms/分位/谱/周期/方向性)与契约;非 HRTF,前后不可分。
//
// 契约要点(与 §9 对齐,细节为本件定义):
// - 扇区为世界方向:0=+z(陆向),顺时针(俯视)每 45° 一扇区,2=+x。
// - 扇区能量 break/swash/foam 为「听者处」量:提取时已按距离衰减
//   w=1/(1+(d/7m)^2) 加权(线源冲浪带近似,非点源 1/r^2),再软归一
//   e/(e+ref) 到 ~[0,1);raw 字段保留未归一原始和供标定。
// - dist 为能量加权距离(m),合成端只用它做空气吸收,不再衰减增益
//   (防双重衰减);离散事件 energy 为源处量,合成端按 1/(1+d/6) 衰减。
// - 事件 kind: break(破碎 onset)/tongue(舌尖抵达干沙)/slump(沙滑塌)。

export const AUDIO_CONST = {
  sectors: 8,
  // 六频带中心 Hz:覆盖冲浪声主要能量 60Hz-8kHz(derived 量级)
  bandCenters: [90, 220, 500, 1100, 2400, 5200],
  bandQ: 0.9,
  // 各机制频带剖面(原创标定,量级理由:破碎=低中频轰鸣,冲流薄层=
  // 中高频嘶声,泡沫塌陷=高频滋滋;数值 tuned,待听测 UNVERIFIED)
  profiles: {
    break: [1.0, 0.90, 0.62, 0.38, 0.18, 0.07],
    swash: [0.14, 0.34, 0.72, 1.0, 0.78, 0.42],
    foam:  [0.02, 0.06, 0.18, 0.46, 0.92, 1.0],
  },
  // 空气吸收 neper/m(随频率升,量级 derived:高频 ~0.01dB/m 级)
  airAbsorb: [0, 0.0004, 0.0009, 0.0018, 0.0038, 0.0085],
  // 头影深度随频带(低频绕射强影弱,高频影深)derived
  headShadow: [0.10, 0.25, 0.45, 0.65, 0.80, 0.90],
  headRadius: 0.0875,   // m 球头半径 derived
  soundSpeed: 343,      // m/s measured(20°C)
  distRef: 7,           // m 扇区距离衰减尺度 tuned
  // 软归一参考(原始能量和量级,64x96 参考滩 30s 实测中位标定 tuned)
  energyRef: { break: 2.0, swash: 1.6, foam: 1.4 },
  // 每频带噪声 RMS 归一:定 Q 带通带宽∝中心频率,白噪声带功率∝f,
  // 故 norm∝1/sqrt(f) 使平剖面=平谱(实测验证见报告);2.6 为总增益标定
  bandNorm: [90, 220, 500, 1100, 2400, 5200].map(f => 2.6 * Math.sqrt(90 / f)),
};

const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const DRY = 0.0004;

/** 确定性 RNG(mulberry32),同种子同 PCM,可复跑标定。 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 世界方位角(度):0=+z,90=+x,顺时针俯视。 */
export const azimuthDeg = (dx, dz) => Math.atan2(dx, dz) * 180 / Math.PI;
export const sectorOf = (dx, dz) =>
  ((Math.round(azimuthDeg(dx, dz) / 45) % 8) + 8) % 8;

/**
 * 扇区能量+事件提取器(有状态:内部存上一帧 h/bed 做差分 rise/滑塌)。
 * listener {x,z} 世界坐标(m,与 sim 格坐标同系:x=i*dx,z=j*dx)。
 * sample(sim) -> {time, sectors[8], events[]}。
 * 建议采样率 10Hz(sim 每 6 帧一采):rise 差分需 dt 不太小,
 * 事件冷却与此匹配;更高采样率能量不变、事件更密(冷却兜底)。
 */
export function createSwashAudioProbe(opts = {}) {
  const listener = opts.listener ?? { x: 0, z: 0 };
  const ref = { ...AUDIO_CONST.energyRef, ...(opts.energyRef ?? {}) };
  const cooldownSec = opts.eventCooldown ?? 1.6;
  const maxEvents = opts.maxEvents ?? 8;
  let prevH = null, prevBed = null, prevTime = null;
  const cool = new Map(); // bucketKey -> 上次事件时刻

  function sample(sim) {
    const { nx, nz, dx, h, u, v, bed, foam, moist } = sim;
    const time = sim.time;
    const dt = prevTime === null ? 0 : Math.max(time - prevTime, 1e-6);
    const area = dx * dx;
    const sec = Array.from({ length: 8 }, () => ({
      rawBreak: 0, rawSwash: 0, rawFoam: 0,
      wDist: 0, wTot: 0,
      dBreak: 0, dSwash: 0, dFoam: 0,
    }));
    // 事件候选桶:kind+1.5m 空间桶,桶内能量加权质心
    const buckets = new Map();
    // 桶尺寸/冷却/门槛按种类:破碎沿岸成片发生,大桶长冷却防事件洪水
    // (实测:1.5m 桶统一冷却时 break 事件 4.5/s,分档后 <1/s)
    const EV = {
      break: { bucket: 4, cool: 3.5, peak: 0.30 },
      tongue: { bucket: 2.5, cool: 2.5, peak: 0.15 },
      slump: { bucket: 1.5, cool: 1.6, peak: 0.10 },
    };
    const addCand = (kind, x, z, e, wet) => {
      const bs = EV[kind].bucket;
      const key = `${kind}:${Math.floor(x / bs)}:${Math.floor(z / bs)}`;
      let b = buckets.get(key);
      if (!b) { b = { kind, key, e: 0, ex: 0, ez: 0, wet: 0, n: 0, peak: 0 }; buckets.set(key, b); }
      b.e += e; b.ex += e * x; b.ez += e * z; b.wet += e * wet; b.n++;
      if (e > b.peak) b.peak = e;
    };

    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const id = j * nx + i;
      const hh = h[id], f = foam[id];
      if (hh <= DRY && f < 0.02 && !(prevBed && bed[id] < prevBed[id] - 0.004)) continue;
      const x = i * dx, z = j * dx;
      const ddx = x - listener.x, ddz = z - listener.z;
      const dist = Math.hypot(ddx, ddz);
      const w = 1 / (1 + (dist / AUDIO_CONST.distRef) ** 2);
      const s = sec[sectorOf(ddx, ddz)];
      const uc = 0.5 * (u[id] + (i > 0 ? u[id - 1] : 0));
      const vc = 0.5 * (v[id] + (j > 0 ? v[id - nx] : 0));
      const spd = Math.hypot(uc, vc);
      const rise = dt > 0 && prevH ? (hh - prevH[id]) / dt : 0;
      // 水面坡度(中心差分,边缘单侧)
      const sx = ((i + 1 < nx ? bed[id + 1] + h[id + 1] : bed[id] + hh)
        - (i > 0 ? bed[id - 1] + h[id - 1] : bed[id] + hh)) / (2 * dx);
      const sz = ((j + 1 < nz ? bed[id + nx] + h[id + nx] : bed[id] + hh)
        - (j > 0 ? bed[id - nx] + h[id - nx] : bed[id] + hh)) / (2 * dx);
      const slope = Math.hypot(sx, sz);

      // 破碎:势能释放代理 g*h*rise+(W/m^2 量级/rho),坡度+水深双门
      // (与泡沫源诊断同门逻辑:上升陡面=bore 前锋)
      const eBreak = 9.81 * hh * Math.max(rise, 0)
        * smooth(0.06, 0.25, slope)
        * smooth(0.02, 0.12, hh) * (1 - smooth(0.9, 1.6, hh)) * area * w;
      // 冲流:薄层动能通量代理 0.5*h*u^3(深水快流不算冲流,门掉)
      const eSwash = 0.5 * hh * spd ** 3
        * (1 - smooth(0.35, 0.8, hh)) * smooth(0.10, 0.35, spd) * area * w;
      // 泡沫:覆盖×(静置塌陷基底+流速增强),湿沙上残留泡沫仍发声
      const eFoam = f * (0.25 + 0.75 * smooth(0, 0.8, spd)) * area * w;

      s.rawBreak += eBreak; s.rawSwash += eSwash; s.rawFoam += eFoam;
      s.dBreak += eBreak * dist; s.dSwash += eSwash * dist; s.dFoam += eFoam * dist;
      const eTot = eBreak + eSwash + eFoam;
      s.wDist += eTot * dist; s.wTot += eTot;

      // ---- 离散事件候选(需上一帧) ----
      if (dt > 0 && prevH) {
        const wet = clamp(moist[id], 0, 1);
        if (prevH[id] <= 0.002 && hh > 0.01 && spd > 0.4) {
          addCand('tongue', x, z,
            smooth(0.3, 1.6, spd) * smooth(0.01, 0.08, hh), wet);
        } else if (rise > 0.22 && slope > 0.14 && spd > 0.8 && hh > 0.05 && hh < 1.0) {
          addCand('break', x, z,
            smooth(0.15, 0.5, rise) * smooth(0.8, 2.2, spd), wet);
        }
        if (prevBed && prevBed[id] - bed[id] > 0.004 && hh < 0.05) {
          addCand('slump', x, z,
            smooth(0.004, 0.03, prevBed[id] - bed[id]), wet);
        }
      }
    }

    const sectors = sec.map((s, k) => ({
      index: k,
      azimuthDeg: k * 45,
      break: s.rawBreak / (s.rawBreak + ref.break),
      swash: s.rawSwash / (s.rawSwash + ref.swash),
      foam: s.rawFoam / (s.rawFoam + ref.foam),
      raw: { break: s.rawBreak, swash: s.rawSwash, foam: s.rawFoam },
      dist: s.wTot > 1e-12 ? s.wDist / s.wTot : 0,
      dists: {
        break: s.rawBreak > 1e-12 ? s.dBreak / s.rawBreak : 0,
        swash: s.rawSwash > 1e-12 ? s.dSwash / s.rawSwash : 0,
        foam: s.rawFoam > 1e-12 ? s.dFoam / s.rawFoam : 0,
      },
    }));

    const events = [];
    for (const b of buckets.values()) {
      const cfg = EV[b.kind];
      if (b.peak < cfg.peak) continue;
      const last = cool.get(b.key);
      if (last !== undefined && time - last < cfg.cool * (cooldownSec / 1.6)) continue;
      cool.set(b.key, time);
      const x = b.ex / b.e, z = b.ez / b.e;
      const ddx = x - listener.x, ddz = z - listener.z;
      events.push({
        kind: b.kind, time, x, z,
        energy: clamp(b.peak * (0.6 + 0.4 * Math.min(b.n / 24, 1)), 0, 1),
        size: clamp(Math.sqrt(b.n) * dx, 0.3, 3),
        wetness: clamp(b.wet / b.e, 0, 1),
        dist: Math.hypot(ddx, ddz),
        azimuthDeg: azimuthDeg(ddx, ddz),
      });
    }
    events.sort((a, b2) => b2.energy - a.energy);
    if (cool.size > 4096) { // 防长跑泄漏:清过期
      for (const [k, t] of cool) if (time - t > cooldownSec * 4) cool.delete(k);
    }
    prevH = Float32Array.from(h);
    prevBed = Float32Array.from(bed);
    prevTime = time;
    return { time, listener: { ...listener }, sectors, events: events.slice(0, maxEvents) };
  }
  return {
    sample,
    reset() { prevH = prevBed = prevTime = null; cool.clear(); },
    setListener(x, z) { listener.x = x; listener.z = z; },
  };
}

// ---- biquad(RBJ) ----
function biquadBandpass(freq, q, sr) {
  const w0 = 2 * Math.PI * freq / sr, alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  return { b0: alpha / a0, b1: 0, b2: -alpha / a0,
    a1: -2 * Math.cos(w0) / a0, a2: (1 - alpha) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
}
function biquadLowpass(freq, q, sr) {
  const w0 = 2 * Math.PI * freq / sr, alpha = Math.sin(w0) / (2 * q);
  const cs = Math.cos(w0), a0 = 1 + alpha;
  return { b0: (1 - cs) / 2 / a0, b1: (1 - cs) / a0, b2: (1 - cs) / 2 / a0,
    a1: -2 * cs / a0, a2: (1 - alpha) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
}
function biquadHighpass(freq, q, sr) {
  const w0 = 2 * Math.PI * freq / sr, alpha = Math.sin(w0) / (2 * q);
  const cs = Math.cos(w0), a0 = 1 + alpha;
  return { b0: (1 + cs) / 2 / a0, b1: -(1 + cs) / a0, b2: (1 + cs) / 2 / a0,
    a1: -2 * cs / a0, a2: (1 - alpha) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
}
const bqRun = (f, x) => {
  const y = f.b0 * x + f.b1 * f.x1 + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2;
  f.x2 = f.x1; f.x1 = x; f.y2 = f.y1; f.y1 = y;
  return y;
};

/** Woodworth 球头 ITD(秒):theta 相对方位弧度,正=右,左耳延迟为正。 */
export function itdSeconds(thetaRad) {
  // wrap 到 [-pi,pi]:扇区相对方位可达 315deg,不 wrap 会被 clamp 吞成 0
  const t = Math.atan2(Math.sin(thetaRad), Math.cos(thetaRad));
  const a = Math.abs(t);
  const mag = a <= Math.PI / 2 ? a + Math.sin(a) : Math.PI - a + Math.sin(a);
  return Math.sign(t) * (AUDIO_CONST.headRadius / AUDIO_CONST.soundSpeed) * mag;
}

/**
 * 合成器(块渲染,可接 WebAudio 或离线):setFrame 喂扇区帧(10Hz 级,
 * 内部增益平滑 tau~90ms),scheduleEvent 排颗粒事件,renderBlock 出 PCM。
 * headingDeg:听者朝向世界方位(0=+z),扇区相对方位=扇区方位-heading。
 */
export function createSwashSynth(opts = {}) {
  const sr = opts.sampleRate ?? 48000;
  const master = opts.masterGain ?? 0.42; // 增益标定:满能量单扇区峰值~0.85,真 sim 削顶占比<0.01%
  const contrast = opts.contrast ?? 1.15; // 能量->增益幂(标定对比度钮)
  let heading = opts.headingDeg ?? 0;
  const rng = mulberry32(opts.seed ?? 1234567);
  const NB = AUDIO_CONST.bandCenters.length;
  // 每扇区:独立噪声流 + 6 带通 + 双耳延迟线
  const sectors = Array.from({ length: 8 }, (_, s) => ({
    rng: mulberry32((opts.seed ?? 1234567) + s * 7919),
    filters: AUDIO_CONST.bandCenters.map(f => biquadBandpass(f, AUDIO_CONST.bandQ, sr)),
    gainL: new Float64Array(NB), gainR: new Float64Array(NB),
    tgtL: new Float64Array(NB), tgtR: new Float64Array(NB),
    delayL: 0, delayR: 0,
    ringL: new Float32Array(256), ringR: new Float32Array(256), ringPos: 0,
  }));
  const smoothCoef = 1 - Math.exp(-1 / (0.09 * sr));
  let voices = []; // {buf,pos,gainL,gainR,offL,offR}
  let samplePos = 0;

  function earGains(relAzDeg, dist) {
    const th = relAzDeg * Math.PI / 180;
    const sinT = Math.sin(th);
    const gL = [], gR = [];
    for (let b = 0; b < NB; b++) {
      const air = Math.exp(-dist * AUDIO_CONST.airAbsorb[b]);
      const sh = AUDIO_CONST.headShadow[b];
      // 对侧耳衰减:1-0.62*shadow*|sin|;同侧微增益保能量量级
      gL.push(air * (sinT > 0 ? 1 - 0.62 * sh * sinT : 1 + 0.12 * sh * -sinT));
      gR.push(air * (sinT < 0 ? 1 - 0.62 * sh * -sinT : 1 + 0.12 * sh * sinT));
    }
    const itd = itdSeconds(th) * sr; // 正=声源右,左耳延迟
    return { gL, gR, delayL: Math.max(itd, 0), delayR: Math.max(-itd, 0) };
  }

  function setFrame(frame) {
    for (const fs of frame.sectors) {
      const st = sectors[fs.index];
      const rel = fs.azimuthDeg - heading;
      const { gL, gR, delayL, delayR } = earGains(rel, fs.dist ?? 0);
      st.delayL = delayL; st.delayR = delayR;
      for (let b = 0; b < NB; b++) {
        const mix = Math.pow(fs.break, contrast) * AUDIO_CONST.profiles.break[b]
          + Math.pow(fs.swash, contrast) * AUDIO_CONST.profiles.swash[b]
          + Math.pow(fs.foam, contrast) * AUDIO_CONST.profiles.foam[b];
        st.tgtL[b] = mix * gL[b] * AUDIO_CONST.bandNorm[b];
        st.tgtR[b] = mix * gR[b] * AUDIO_CONST.bandNorm[b];
      }
    }
  }

  // 颗粒:预渲染单声道缓冲(窗+滤波噪声),双耳增益/整数延迟混入
  function grainBuf(durSec, makeFilter, decayTau) {
    const n = Math.max(16, Math.round(durSec * sr));
    const buf = new Float32Array(n);
    const f = makeFilter();
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const env = Math.min(t / 0.004, 1) * Math.exp(-t / decayTau);
      buf[i] = bqRun(f, rng() * 2 - 1) * env;
    }
    return buf;
  }
  function addVoice(buf, gain, relAzDeg, dist, startOffset) {
    if (voices.length > 160) voices.splice(0, voices.length - 160);
    const { gL, gR, delayL, delayR } = earGains(relAzDeg, dist);
    const mid = 3; // 事件颗粒以中频头影为代表
    voices.push({
      buf, pos: -startOffset, gainL: gain * gL[mid], gainR: gain * gR[mid],
      offL: Math.round(delayL), offR: Math.round(delayR),
    });
  }

  /** 事件->颗粒群。delaySec 相对当前渲染位置。 */
  function scheduleEvent(ev, delaySec = 0) {
    const rel = (ev.azimuthDeg ?? 0) - heading;
    const dist = ev.dist ?? 5;
    const att = 1 / (1 + dist / 6);
    const e = clamp(ev.energy ?? 0.5, 0, 1);
    const size = clamp(ev.size ?? 1, 0.3, 3);
    const wet = clamp(ev.wetness ?? 0.5, 0, 1);
    const at = Math.round(delaySec * sr);
    if (ev.kind === 'break') {
      // 低频轰鸣颗粒群+正弦 thump(尺寸大->频率低/时长长)
      const dur = 0.5 + 0.35 * size;
      const nG = Math.round(18 + 42 * e);
      for (let g = 0; g < nG; g++) {
        const off = at + Math.round(rng() * dur * sr * 0.8);
        const fc = 180 + rng() * 700;
        addVoice(grainBuf(0.12 + rng() * 0.2, () => biquadLowpass(fc, 0.7, sr), 0.07),
          0.55 * e * att / Math.sqrt(nG / 24), rel, dist, off);
      }
      const f0 = 88 - 16 * size, n = Math.round(0.45 * sr);
      const buf = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        buf[i] = Math.sin(2 * Math.PI * (f0 * t - 18 * t * t)) * Math.exp(-t / 0.16)
          * Math.min(t / 0.01, 1);
      }
      addVoice(buf, 0.5 * e * att, rel, dist, at);
    } else if (ev.kind === 'tongue') {
      // 舌尖抵沙:中高频溅洒颗粒,湿润高->更闷(截止降)
      const nG = Math.round(10 + 26 * e);
      const fcBase = 3200 - 1800 * wet;
      for (let g = 0; g < nG; g++) {
        const off = at + Math.round(rng() * 0.3 * sr);
        const fc = fcBase * (0.6 + rng() * 0.9);
        addVoice(grainBuf(0.05 + rng() * 0.09,
          () => biquadBandpass(fc, 0.8, sr), 0.035),
          0.5 * e * att / Math.sqrt(nG / 16), rel, dist, off);
      }
    } else { // slump:干沙高频细响,湿沙低频闷响(湿润度主导谱)
      const nG = Math.round(8 + 20 * e * (1.2 - 0.6 * wet));
      const fcBase = 4200 - 3400 * wet;
      for (let g = 0; g < nG; g++) {
        const off = at + Math.round(rng() * 0.22 * sr);
        const fc = fcBase * (0.6 + rng() * 0.9);
        addVoice(grainBuf(0.04 + rng() * 0.08,
          () => wet > 0.6 ? biquadLowpass(fc, 0.7, sr) : biquadHighpass(fc * 0.5, 0.7, sr),
          0.03 + 0.05 * wet),
          0.45 * e * att / Math.sqrt(nG / 14), rel, dist, off);
      }
    }
  }

  function renderBlock(n) {
    const left = new Float32Array(n), right = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let L = 0, R = 0;
      for (const st of sectors) {
        const white = st.rng() * 2 - 1;
        let sL = 0, sR = 0;
        for (let b = 0; b < NB; b++) {
          st.gainL[b] += (st.tgtL[b] - st.gainL[b]) * smoothCoef;
          st.gainR[b] += (st.tgtR[b] - st.gainR[b]) * smoothCoef;
          if (st.gainL[b] < 1e-7 && st.gainR[b] < 1e-7
            && st.tgtL[b] < 1e-7 && st.tgtR[b] < 1e-7) {
            // 静默扇区仍推进滤波器状态防重启爆音?状态已衰减,跳过安全
            continue;
          }
          const y = bqRun(st.filters[b], white);
          sL += y * st.gainL[b]; sR += y * st.gainR[b];
        }
        // 分数延迟(ITD)
        st.ringL[st.ringPos] = sL; st.ringR[st.ringPos] = sR;
        const read = (ring, delay) => {
          const p = st.ringPos - delay;
          const i0 = Math.floor(p), frac = p - i0;
          const a = ring[((i0 % 256) + 256) % 256];
          const b2 = ring[(((i0 + 1) % 256) + 256) % 256];
          return a * (1 - frac) + b2 * frac;
        };
        L += read(st.ringL, st.delayL);
        R += read(st.ringR, st.delayR);
        st.ringPos = (st.ringPos + 1) % 256;
      }
      for (let vi = voices.length - 1; vi >= 0; vi--) {
        const vc = voices[vi];
        const pL = vc.pos - vc.offL, pR = vc.pos - vc.offR;
        if (pL >= 0 && pL < vc.buf.length) L += vc.buf[pL] * vc.gainL;
        if (pR >= 0 && pR < vc.buf.length) R += vc.buf[pR] * vc.gainR;
        vc.pos++;
        if (vc.pos - Math.max(vc.offL, vc.offR) >= vc.buf.length) voices.splice(vi, 1);
      }
      // 软限幅:0.9 以下线性(量测可比),以上 tanh 收顶防削波
      const soft = x => {
        const ax = Math.abs(x);
        return ax <= 0.9 ? x : Math.sign(x) * (0.9 + 0.1 * Math.tanh((ax - 0.9) / 0.1));
      };
      left[i] = soft(L * master);
      right[i] = soft(R * master);
      samplePos++;
    }
    return { left, right };
  }
  return {
    sampleRate: sr, setFrame, scheduleEvent, renderBlock,
    setHeading(deg) { heading = deg; },
    get samplePos() { return samplePos; },
    get activeVoices() { return voices.length; },
  };
}

/**
 * 离线渲染:frames 为 probe 帧序列(time 秒,升序),durationSec 总长。
 * 帧间保持(增益平滑),事件在帧时刻触发。
 */
export function renderSwashAudio(frames, opts = {}) {
  const sr = opts.sampleRate ?? 48000;
  const duration = opts.durationSec
    ?? (frames.length ? frames[frames.length - 1].time - frames[0].time + 1 : 0);
  const synth = createSwashSynth(opts);
  const total = Math.round(duration * sr);
  const left = new Float32Array(total), right = new Float32Array(total);
  const t0 = frames.length ? frames[0].time : 0;
  let fi = 0, pos = 0;
  const block = 1024;
  while (pos < total) {
    const tNow = pos / sr;
    while (fi < frames.length && frames[fi].time - t0 <= tNow + 1e-9) {
      synth.setFrame(frames[fi]);
      for (const ev of frames[fi].events ?? []) {
        synth.scheduleEvent(ev, Math.max(0, frames[fi].time - t0 - tNow));
      }
      fi++;
    }
    const n = Math.min(block, total - pos);
    const { left: bl, right: br } = synth.renderBlock(n);
    left.set(bl, pos); right.set(br, pos);
    pos += n;
  }
  return { sampleRate: sr, left, right, durationSec: duration };
}

/** 16-bit PCM 立体声 WAV 编码 -> Uint8Array。 */
export function encodeWav({ left, right, sampleRate }) {
  const n = left.length;
  const buf = new ArrayBuffer(44 + n * 4);
  const dv = new DataView(buf);
  const wstr = (off, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); };
  wstr(0, 'RIFF'); dv.setUint32(4, 36 + n * 4, true); wstr(8, 'WAVE');
  wstr(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);
  dv.setUint16(22, 2, true); dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * 4, true); dv.setUint16(32, 4, true);
  dv.setUint16(34, 16, true); wstr(36, 'data'); dv.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) {
    dv.setInt16(44 + i * 4, Math.round(clamp(left[i], -1, 1) * 32767), true);
    dv.setInt16(46 + i * 4, Math.round(clamp(right[i], -1, 1) * 32767), true);
  }
  return new Uint8Array(buf);
}

// ---- 量测工具(标定闭环:rms/分位/谱/周期) ----

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k), wi = Math.sin(ang * k);
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi;
        const vi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr;
        re[i + k] = ur + vr; im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
      }
    }
  }
}

/** PCM 量测:rms/峰值/短时 rms 分位/六频带能量占比/谱质心。 */
export function analyzePcm(left, right, sr) {
  const n = left.length;
  let sumL = 0, sumR = 0, peak = 0;
  for (let i = 0; i < n; i++) {
    sumL += left[i] ** 2; sumR += right[i] ** 2;
    peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  }
  const rmsL = Math.sqrt(sumL / n), rmsR = Math.sqrt(sumR / n);
  // 50ms 窗短时 rms 分位(单声道混合)
  const win = Math.round(0.05 * sr), shorts = [];
  for (let s = 0; s + win <= n; s += win) {
    let acc = 0;
    for (let i = s; i < s + win; i++) acc += ((left[i] + right[i]) / 2) ** 2;
    shorts.push(Math.sqrt(acc / win));
  }
  shorts.sort((a, b) => a - b);
  const pct = p => shorts.length ? shorts[Math.min(shorts.length - 1, Math.floor(p * shorts.length))] : 0;
  // Welch 谱(2048,Hann,50% 重叠,单声道)
  const N = 2048, spec = new Float64Array(N / 2);
  let frames = 0;
  for (let s = 0; s + N <= n; s += N / 2) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const w = 0.5 * (1 - Math.cos(2 * Math.PI * i / (N - 1)));
      re[i] = (left[s + i] + right[s + i]) / 2 * w;
    }
    fft(re, im);
    for (let k = 0; k < N / 2; k++) spec[k] += re[k] ** 2 + im[k] ** 2;
    frames++;
  }
  const edges = [40, 140, 330, 730, 1600, 3500, 9000];
  const bandFrac = new Array(6).fill(0);
  let tot = 0, centNum = 0;
  for (let k = 1; k < N / 2; k++) {
    const f = k * sr / N, p = spec[k];
    if (f < edges[0] || f > edges[6]) continue;
    tot += p; centNum += f * p;
    for (let b = 0; b < 6; b++) if (f >= edges[b] && f < edges[b + 1]) bandFrac[b] += p;
  }
  return {
    durationSec: n / sr, rmsL, rmsR, rms: Math.sqrt((sumL + sumR) / (2 * n)), peak,
    shortRmsPct: { p10: pct(0.1), p50: pct(0.5), p90: pct(0.9), p99: pct(0.99) },
    bandFrac: bandFrac.map(x => tot > 0 ? x / tot : 0),
    spectralCentroidHz: tot > 0 ? centNum / tot : 0,
    lrRatioDb: rmsL > 0 && rmsR > 0 ? 20 * Math.log10(rmsR / rmsL) : 0,
  };
}

/** 包络周期提取:RMS 包络自相关,lag 范围内峰值(波周期对照用)。 */
export function envelopePeriod(left, right, sr, { minLag = 3, maxLag = 14 } = {}) {
  const hop = Math.round(0.05 * sr), env = [];
  for (let s = 0; s + hop <= left.length; s += hop) {
    let acc = 0;
    for (let i = s; i < s + hop; i++) acc += ((left[i] + right[i]) / 2) ** 2;
    env.push(Math.sqrt(acc / hop));
  }
  return seriesPeriod(env, 0.05, { minLag, maxLag });
}

/** 任意等间隔序列周期(扇区能量序列/sim 周期对照共用)。 */
export function seriesPeriod(series, dtSec, { minLag = 3, maxLag = 14 } = {}) {
  const n = series.length;
  const mean = series.reduce((a, b) => a + b, 0) / n;
  const x = series.map(v => v - mean);
  const var0 = x.reduce((a, b) => a + b * b, 0);
  if (var0 <= 0) return { periodSec: 0, confidence: 0 };
  const lo = Math.max(1, Math.round(minLag / dtSec));
  const hi = Math.min(n - 2, Math.round(maxLag / dtSec));
  let bestLag = lo, best = -Infinity;
  const ac = [];
  for (let lag = lo; lag <= hi; lag++) {
    let acc = 0;
    for (let i = 0; i + lag < n; i++) acc += x[i] * x[i + lag];
    const r = acc / var0;
    ac.push(r);
    if (r > best) { best = r; bestLag = lag; }
  }
  // 抛物线插值细化
  const idx = bestLag - lo;
  let frac = 0;
  if (idx > 0 && idx < ac.length - 1) {
    const d = ac[idx - 1] - 2 * ac[idx] + ac[idx + 1];
    if (d !== 0) frac = 0.5 * (ac[idx - 1] - ac[idx + 1]) / d;
  }
  return { periodSec: (bestLag + frac) * dtSec, confidence: best };
}
