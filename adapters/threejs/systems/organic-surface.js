// systems/organic-surface.js @approx — 有机薄膜曲面 / 扭转褶皱曲面 /
// 周期有机形变:从 detail/jellyfish 专项提炼的通用生成件。
// 提炼来源(2026-12-17 abyss-limit 单题 tuned,跨题未标定):伞体 lathe
// 参数曲面+裙边 scallop(边缘波纹随 v^3 增长、根部不动)、canal 条纹
// 近极点淡出(条纹强度乘 smoothstep 防汇聚 pinwheel)、ribbon frill
// (宽度乘 1+a*sin(s*f) 做褶边)、脉动形变(径向胀/轴向缩反相)。
// 通用化:伞体→任意 (u,v) 参数薄膜(花瓣/布料/翅膀),裙边→扭转褶皱
// 带(花边/裙摆/海藻),脉动→周期形变核(生物/植物/软体)。
// 复用标注:羽片叠压布局仍用 detail/feather-layer;形体融合仍用
// forms/sdf-form;本件只管单层薄膜曲面与其形变,不做实体融合。
// THREE 由调用方注入(零外部依赖),纯函数核可 node 单测。

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clamp01 = v => clamp(v, 0, 1);
const TAU = Math.PI * 2;

// 起始档:范围由尺度公式导出,不定死单值。span=主体跨度(m)。
// 分段数按「每波长至少 8 段」反推:波长取 span 的 1/6..1/3。
export function membraneStart({ span = 1 } = {}) {
  const s = Math.max(span, 1e-3);
  return {
    segU: [clamp(Math.round(8 * 3), 12, 96), clamp(Math.round(8 * 6), 24, 160)],
    segV: [16, 48],
    widthRatio: [0.32, 0.62],
    cup: [0.04 * s, 0.16 * s],
    arch: [0.02 * s, 0.22 * s],
    edgeWaveAmp: [0.005 * s, 0.035 * s],
    edgeWaveCount: [5, 14],
    twistDeg: [-35, 35],
    note: 'cup/arch/edgeWaveAmp 随 span 线性缩放;分段按波长反推,近景取上沿',
  };
}
export function ruffleStart({ span = 1, mode = 'annulus' } = {}) {
  const s = Math.max(span, 1e-3);
  return {
    segU: mode === 'annulus' ? [72, 180] : [48, 144],
    segV: [8, 24],
    foldCount: mode === 'annulus' ? [12, 36] : [6, 20],
    foldAmp: [0.02 * s, 0.10 * s],
    flare: [0.15, 0.65],
    twistTurns: mode === 'annulus' ? [0, 0.5] : [0.5, 3],
    note: 'foldAmp 随 span 缩放;foldCount 与 segU 须满足 segU>=6*foldCount 防混叠',
  };
}
export function deformStart({ span = 1 } = {}) {
  const s = Math.max(span, 1e-3);
  return {
    periodSec: [1.2, 6],
    radialAmp: [0.01, 0.08],
    axialRatio: [0.4, 1.0],
    waveAmp: [0.005 * s, 0.05 * s],
    waveCount: [0.5, 3],
    note: 'radialAmp 为相对量(乘半径);waveAmp 绝对量随 span 缩放;period 按题材呼吸/摆动节律选,不随 span',
  };
}

// 薄膜预设:只给参数区间中点作起点,数值 estimated+tuned,须按参考调。
export const MEMBRANE_PRESETS = {
  petal: { widthRatio: 0.46, widthPow: 0.75, widthPeak: 0.55, cup: 0.10,
    arch: 0.14, edgeWaveAmp: 0.012, edgeWaveCount: 7, twistDeg: 8, midrib: 0.02 },
  cloth: { widthRatio: 0.95, widthPow: 0.12, widthPeak: 0.5, cup: 0.03,
    arch: 0.05, edgeWaveAmp: 0.03, edgeWaveCount: 5, twistDeg: 0, midrib: 0 },
  wing: { widthRatio: 0.34, widthPow: 0.55, widthPeak: 0.32, cup: 0.05,
    arch: 0.08, edgeWaveAmp: 0.006, edgeWaveCount: 11, twistDeg: -14, midrib: 0.03 },
};

// 宽度剖面:根(v=0)与尖(v=1)收窄、峰位 widthPeak。sin 幂曲线,
// 与 jellyfish 伞体 sin(phi) 剖面同族;cloth 时 widthPow 小→近矩形。
export function membraneHalfWidth(v, { span = 1, widthRatio = 0.46,
  widthPow = 0.75, widthPeak = 0.55 } = {}) {
  const t = clamp01(v);
  const warped = t < widthPeak
    ? 0.5 * t / Math.max(widthPeak, 1e-3)
    : 0.5 + 0.5 * (t - widthPeak) / Math.max(1 - widthPeak, 1e-3);
  return 0.5 * span * widthRatio * Math.pow(Math.sin(Math.PI * warped), widthPow);
}

// 薄膜点:u∈[-1,1] 横向,v∈[0,1] 根→尖。坐标:尖向 +Y,膜面法向约 +Z。
// cup 横向抛物弯(边缘翘),arch 纵向拱,midrib 中脉脊,edgeWave 边缘
// 波纹乘 v^3(根部不动,提炼自伞裙 scallop),twist 沿 v 线性扭转。
export function membranePoint(u, v, opts = {}) {
  const p = { span: 1, cup: 0.10, arch: 0.14, edgeWaveAmp: 0.012,
    edgeWaveCount: 7, twistDeg: 8, midrib: 0.02, phase: 0, ...opts };
  const t = clamp01(v), uu = clamp(u, -1, 1);
  const hw = membraneHalfWidth(t, p);
  let x = uu * hw;
  let y = t * p.span;
  let z = p.cup * p.span * uu * uu
    + p.arch * p.span * Math.sin(Math.PI * t)
    + p.midrib * p.span * Math.exp(-Math.pow(uu / 0.16, 2)) * (1 - t * 0.6)
    + p.edgeWaveAmp * p.span * Math.sin(uu * p.edgeWaveCount * Math.PI + p.phase)
      * Math.pow(Math.abs(uu), 3) * Math.pow(t, 3);
  const tw = p.twistDeg * Math.PI / 180 * t;
  if (tw) {
    const c = Math.cos(tw), s = Math.sin(tw);
    const nx = x * c - z * s;
    z = x * s + z * c;
    x = nx;
  }
  return [x, y, z];
}

function gridGeometry(THREE, segU, segV, pointFn, extraAttrs = {}) {
  const pos = [], uv = [], idx = [];
  const extra = {};
  for (const k of Object.keys(extraAttrs)) extra[k] = [];
  for (let j = 0; j <= segV; j++) {
    for (let i = 0; i <= segU; i++) {
      const a = i / segU, b = j / segV;
      pos.push(...pointFn(a, b));
      uv.push(a, b);
      for (const k of Object.keys(extraAttrs)) extra[k].push(extraAttrs[k](a, b));
    }
  }
  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const a = j * (segU + 1) + i, b = a + segU + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  for (const k of Object.keys(extra)) {
    g.setAttribute(k, new THREE.Float32BufferAttribute(extra[k], 1));
  }
  g.setIndex(idx);
  if (g.computeVertexNormals) g.computeVertexNormals();
  return g;
}

// 薄膜几何:aFlex=v^2 形变权重(根固定尖自由),供形变 shader/CPU 用。
export function membraneGeometry(THREE, opts = {}) {
  const { preset = 'petal', segU = 32, segV = 24, ...rest } = opts;
  const p = { ...(MEMBRANE_PRESETS[preset] || MEMBRANE_PRESETS.petal), ...rest };
  return gridGeometry(THREE, segU, segV,
    (a, b) => membranePoint(a * 2 - 1, b, p),
    { aFlex: (a, b) => b * b });
}

// 薄膜材质:Fresnel 边缘光+纵向脉纹(近根淡出,提炼自 canal 防汇聚)+
// 边缘 alpha 收分。半透明薄膜档;玉石/树脂实体透射走 thickness-volume。
export function membraneMaterial(THREE, timeU = { value: 0 }, opts = {}) {
  const { base = 0xf2b8c6, edge = 0xffffff, vein = 0xd96a8a,
    opacity = 0.92, veinCount = 13, fresnelPow = 2.4 } = opts;
  return new THREE.ShaderMaterial({
    transparent: opacity < 1, depthWrite: opacity >= 1, side: THREE.DoubleSide,
    uniforms: {
      uTime: timeU, uBase: { value: new THREE.Color(base) },
      uEdge: { value: new THREE.Color(edge) },
      uVein: { value: new THREE.Color(vein) },
      uOpacity: { value: opacity }, uVeinCount: { value: veinCount },
      uFresnelPow: { value: fresnelPow },
    },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main(){ vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      uniform vec3 uBase; uniform vec3 uEdge; uniform vec3 uVein;
      uniform float uOpacity; uniform float uVeinCount; uniform float uFresnelPow;
      void main(){ vec3 V = normalize(cameraPosition - vW);
        float fr = pow(1.0 - abs(dot(normalize(vN), V)), uFresnelPow);
        float veinLine = pow(1.0 - abs(sin(vUv.x * 3.14159 * uVeinCount)), 9.0);
        veinLine *= smoothstep(0.02, 0.30, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
        vec3 col = mix(uBase, uEdge, fr * 0.8);
        col = mix(col, uVein, veinLine * 0.35);
        float a = uOpacity * (0.55 + 0.45 * fr);
        gl_FragColor = vec4(col, a); }`,
  });
}

// 扭转褶皱点:u∈[0,1] 沿带,v∈[0,1] 附着边→自由边。
// annulus(裙摆/花边):绕 Y 轴环带,半径随 v 外扩 flare,褶皱波幅随 v
// 增长(附着边平、自由边浪),twistTurns 给螺旋错位。
// strip(海藻/飘带):沿 +Y 长带,截面绕带轴扭转,褶皱沿横向。
export function rufflePoint(u, v, opts = {}) {
  const p = { mode: 'annulus', span: 1, radius: 0.5, width: 0.35,
    foldCount: 18, foldAmp: 0.05, flare: 0.4, twistTurns: 0, phase: 0, ...opts };
  const t = clamp01(v);
  if (p.mode === 'strip') {
    const ang = p.twistTurns * TAU * u;
    const across = (t - 0.5) * p.width * (1 + p.flare * u);
    const fold = p.foldAmp * p.span
      * Math.sin(t * p.foldCount * Math.PI + p.phase) * Math.abs(t - 0.5) * 2;
    const x = Math.cos(ang) * across - Math.sin(ang) * fold;
    const z = Math.sin(ang) * across + Math.cos(ang) * fold;
    return [x, u * p.span, z];
  }
  const th = u * TAU + p.twistTurns * TAU * t;
  const r = p.radius * (1 + p.flare * t)
    + p.foldAmp * p.span * Math.sin(u * p.foldCount * TAU + p.phase) * t;
  const y = -t * p.width
    + p.foldAmp * 0.6 * p.span * Math.cos(u * p.foldCount * TAU + p.phase) * t;
  return [Math.cos(th) * r, y, Math.sin(th) * r];
}

export function ruffleGeometry(THREE, opts = {}) {
  const { segU = 120, segV = 12, ...rest } = opts;
  const wrap = (rest.mode || 'annulus') === 'annulus';
  return gridGeometry(THREE, segU, segV,
    (a, b) => rufflePoint(wrap ? a : a, b, rest),
    { aFlex: (a, b) => b * b });
}

// 周期形变状态:整周期严格闭合(state(t)=state(t+period))。
// radial/axial 反相(提炼自伞体脉动:胀时缩高),wavePhase 行波相位。
export function deformState(t, opts = {}) {
  const { period = 3, radialAmp = 0.04, axialRatio = 0.7, phase = 0 } = opts;
  const ph = TAU * (t / Math.max(period, 1e-6)) + phase;
  const s = Math.sin(ph);
  return {
    phase: ph, pulse: s,
    radialScale: 1 + radialAmp * s,
    axialScale: 1 - radialAmp * axialRatio * s,
  };
}

// CPU 形变:点按 flex 权重(0 根不动,1 尖全动)做径向/轴向缩放+行波。
// axis 默认 Y;径向为 XZ 平面。返回新点,不改入参。
export function periodicDeform(point, flex, t, opts = {}) {
  const { waveAmp = 0.02, waveCount = 1.5, span = 1 } = opts;
  const st = deformState(t, opts);
  const f = clamp01(flex);
  const radial = 1 + (st.radialScale - 1) * f;
  const axial = 1 + (st.axialScale - 1) * f;
  const wave = waveAmp * span * f
    * Math.sin(st.phase - waveCount * TAU * clamp01(point[1] / Math.max(span, 1e-6)));
  return [point[0] * radial + wave, point[1] * axial, point[2] * radial];
}

// GLSL 形变块:注入任意材质 vertex main 前;调用方在 main 内对
// transformed/position 调 wfPeriodicDeform(p, flex)。与 CPU 核同公式。
export const PERIODIC_DEFORM_GLSL = `
uniform float uWfTime; uniform float uWfPeriod; uniform float uWfRadialAmp;
uniform float uWfAxialRatio; uniform float uWfWaveAmp; uniform float uWfWaveCount;
uniform float uWfSpan;
vec3 wfPeriodicDeform(vec3 p, float flex){
  float ph = 6.2831853 * (uWfTime / max(uWfPeriod, 1e-6));
  float s = sin(ph);
  float radial = 1.0 + uWfRadialAmp * s * flex;
  float axial = 1.0 - uWfRadialAmp * uWfAxialRatio * s * flex;
  float wave = uWfWaveAmp * uWfSpan * flex
    * sin(ph - uWfWaveCount * 6.2831853 * clamp(p.y / max(uWfSpan, 1e-6), 0.0, 1.0));
  return vec3(p.x * radial + wave, p.y * axial, p.z * radial);
}`;

export function deformUniforms(timeU = { value: 0 }, opts = {}) {
  const { period = 3, radialAmp = 0.04, axialRatio = 0.7,
    waveAmp = 0.02, waveCount = 1.5, span = 1 } = opts;
  return {
    uWfTime: timeU, uWfPeriod: { value: period },
    uWfRadialAmp: { value: radialAmp }, uWfAxialRatio: { value: axialRatio },
    uWfWaveAmp: { value: waveAmp }, uWfWaveCount: { value: waveCount },
    uWfSpan: { value: span },
  };
}

// 审计:宽度峰位/根尖收分/边缘波纹存在性。负对照:edgeWaveAmp=0 时
// edgeRipple 应≈0;cloth 预设根部宽度应接近峰宽(矩形布)。
export function membraneAudit(opts = {}) {
  const p = { ...(MEMBRANE_PRESETS[opts.preset] || {}), ...opts };
  let peakV = 0, peakW = 0;
  for (let i = 0; i <= 40; i++) {
    const w = membraneHalfWidth(i / 40, p);
    if (w > peakW) { peakW = w; peakV = i / 40; }
  }
  const rootW = membraneHalfWidth(0.02, p);
  const tipW = membraneHalfWidth(0.98, p);
  let ripple = 0;
  for (let i = 0; i <= 40; i++) {
    const u = i / 40 * 2 - 1;
    ripple = Math.max(ripple, Math.abs(membranePoint(u, 1, p)[2]
      - membranePoint(u, 1, { ...p, edgeWaveAmp: 0 })[2]));
  }
  return { peakV, peakHalfWidth: peakW, rootRatio: peakW ? rootW / peakW : 0,
    tipRatio: peakW ? tipW / peakW : 0, edgeRipple: ripple };
}
