// systems/vfx-contract @approx PARTIAL
// VFX 库契约层: 规格即数据 (参数 schema/能力位/负载分级/一致性检查/
// 最小接入片段) + 生命周期状态机 + 武器历史拖尾 + 活跃实例压缩 +
// 共享资源引用计数 + 冲击帧 beat 序列/主体 mask 资格判定。
// 2026-12-27 吸收 00GameDevs-VFX-Library 源码层机制后原创实现
// (MIT 仓, 未复制其代码/预设/文案; 数值为自标定)。与既有件分工:
// vfx-gameplay 管九族 t 纯函数状态, slash-fx 管关键帧刀路扫掠,
// 本件管"特效作为库资产被宿主接入"的契约与路径依赖型拖尾。
// 纪律: 路径依赖状态 (武器拖尾) 显式声明不可 scrub, 不冒充 t 纯函数;
// 负载分级必须带 status (estimated/measured/unassessed), 不假装实测。
// THREE 由调用方注入。规格 spec/particles-and-post.md §1.14。

const finiteOr = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const clamp01 = v => clamp(finiteOr(v, 0), 0, 1);

// ---------- 参数 schema 归一化 ----------
// schema: { key: {type:'number'|'integer'|'color'|'boolean'|'enum',
//   min,max,default,values,meaning} }。未知键/越界/类型错全部进
// issues 报告, 不静默吞 (源仓 7 件参数与默认值键集不一致的教训)。
export function normalizeOptions(schema = {}, input = {}) {
  const values = {}, issues = [];
  const src = input && typeof input === 'object' ? input : {};
  for (const key of Object.keys(src))
    if (!(key in schema)) issues.push({ key, kind: 'unknown-key' });
  for (const [key, rule] of Object.entries(schema)) {
    const r = rule || {}, has = key in src, raw = has ? src[key] : r.default;
    const type = r.type || (typeof r.default === 'string' ? 'color' : 'number');
    if (type === 'boolean') {
      if (typeof raw === 'boolean') values[key] = raw;
      else { values[key] = !!r.default; if (has) issues.push({ key, kind: 'type' }); }
    } else if (type === 'enum') {
      const vals = Array.isArray(r.values) ? r.values : [];
      if (vals.includes(raw)) values[key] = raw;
      else { values[key] = vals.includes(r.default) ? r.default : vals[0];
        if (has) issues.push({ key, kind: 'enum' }); }
    } else if (type === 'color' || type === 'string') {
      if (typeof raw === 'string' && (type === 'string' || /^#[0-9a-fA-F]{6}$/.test(raw)))
        values[key] = raw;
      else { values[key] = r.default; if (has) issues.push({ key, kind: 'color' }); }
    } else { // number / integer
      if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        values[key] = finiteOr(r.default, 0);
        if (has) issues.push({ key, kind: 'type' });
      } else {
        let v = raw;
        if (type === 'integer') v = Math.round(v);
        const lo = finiteOr(r.min, -Infinity), hi = finiteOr(r.max, Infinity);
        if (v < lo || v > hi) issues.push({ key, kind: 'clamped' });
        values[key] = clamp(v, lo, hi);
      }
    }
  }
  return { values, issues };
}

// ---------- 能力位: 宿主靠标志接线, 不读源码试错 ----------
export function capabilityFlags(spec = {}) {
  const methods = new Set(spec.methods || spec.integration?.methods || []);
  const type = spec.integrationType || spec.integration?.type || 'scene-object';
  return {
    sceneObject: type === 'scene-object',
    postprocess: type === 'postprocess',
    renderHook: !!(spec.requiredRenderHook || spec.integration?.requiredRenderHook),
    attachWeapon: methods.has('attachWeapon'),
    prepare: methods.has('prepare'),
    seek: methods.has('seek'),
    hit: methods.has('hit'),
    stop: methods.has('stop'),
    prewarm: methods.has('prewarm') || methods.has('warmup'),
    trigger: methods.has('trigger'),
  };
}

// ---------- 负载分级: level + status, 估算不冒充实测 ----------
// 成本代理用 draw/粒子/填充/RT pass 四维, 不用文件字节 (字节被
// 内联共享 runtime 主导, 与 GPU 成本无关)。measuredMs 给了才标
// measured; 四维全缺标 unassessed, 不硬分级。
export function estimateLoad({ drawCalls, particles, fillRatio, rtPasses, measuredMs } = {}) {
  const dims = { drawCalls, particles, fillRatio, rtPasses };
  const present = Object.values(dims).filter(v => Number.isFinite(v) && v >= 0).length;
  if (Number.isFinite(measuredMs) && measuredMs >= 0)
    return { level: measuredMs < 0.5 ? 'low' : measuredMs < 2 ? 'medium' : 'high',
      status: 'measured', score: measuredMs, basis: { measuredMs } };
  if (!present) return { level: 'unassessed', status: 'unassessed', score: null, basis: {} };
  const score =
    Math.log10(1 + finiteOr(drawCalls, 0)) * 1.0 +
    Math.log10(1 + finiteOr(particles, 0) / 1000) * 1.2 +
    clamp01(fillRatio) * 2.0 +
    finiteOr(rtPasses, 0) * 0.8;
  return { level: score < 1.6 ? 'low' : score < 3.2 ? 'medium' : 'high',
    status: 'estimated', score, basis: { ...dims } };
}

// ---------- 规格一致性检查: 幽灵参数/隐藏选项/能力位漂移 ----------
export function validateVfxSpec(spec = {}) {
  const issues = [];
  if (!spec.id || typeof spec.id !== 'string') issues.push({ kind: 'missing-id' });
  const params = spec.parameters || {};
  const defaults = spec.defaultOptions || {};
  for (const k of Object.keys(params))
    if (!(k in defaults)) issues.push({ kind: 'ghost-parameter', key: k });
  for (const k of Object.keys(defaults))
    if (!(k in params)) issues.push({ kind: 'hidden-option', key: k });
  for (const [k, r] of Object.entries(params)) {
    if (r && Number.isFinite(r.min) && Number.isFinite(r.max) && r.min > r.max)
      issues.push({ kind: 'inverted-range', key: k });
    if (r && Number.isFinite(r.default) &&
        ((Number.isFinite(r.min) && r.default < r.min) ||
         (Number.isFinite(r.max) && r.default > r.max)))
      issues.push({ kind: 'default-out-of-range', key: k });
  }
  const flags = capabilityFlags(spec);
  const methods = new Set(spec.methods || spec.integration?.methods || []);
  if (spec.hasAttachWeapon && !flags.attachWeapon)
    issues.push({ kind: 'capability-drift', key: 'attachWeapon' });
  if (flags.renderHook && !methods.has('render'))
    issues.push({ kind: 'capability-drift', key: 'render' });
  if (flags.postprocess && flags.sceneObject)
    issues.push({ kind: 'capability-drift', key: 'integrationType' });
  const load = spec.load || {};
  if (load.level && load.level !== 'unassessed' && !load.status)
    issues.push({ kind: 'load-status-missing' });
  return { ok: issues.length === 0, issues, flags };
}

// ---------- 最小接入片段: 示例数据化, 按能力位生成接线 ----------
export function minimalSnippet(spec = {}) {
  const id = spec.id || 'effect';
  const flags = capabilityFlags(spec);
  const lines = [
    `import createVFX from 'vfx-library/effects/${id}';`,
    `const fx = createVFX({ size: 1, speed: 1 });`,
  ];
  if (flags.prepare) lines.push('fx.prepare(renderer);');
  if (flags.attachWeapon) lines.push('fx.attachWeapon(weaponMesh, { base, tip });');
  if (flags.sceneObject) lines.push('scene.add(fx.group);');
  lines.push('// per frame:');
  lines.push('fx.update(deltaSeconds);');
  lines.push(flags.renderHook
    ? 'fx.render(renderer, scene, camera); // replaces renderer.render'
    : 'renderer.render(scene, camera);');
  lines.push('if (fx.finished) { scene.remove(fx.group); fx.dispose(); }');
  return lines.join('\n');
}

// ---------- 生命周期状态机 ----------
// playback: 'one-shot' 到 duration 结束; 'continuous' 不 stop 不结束,
// stop 后走 tail 收尾; hit() 切到 hitEnd 收尾 (命中与自然结束可不同长)。
// seek 只对 one-shot/continuous 的时间轴成立; 路径依赖件不得套用。
export function createLifecycle({ duration = 1, hitEnd = null, tail = 0.3,
  playback = 'one-shot' } = {}) {
  duration = Math.max(0, finiteOr(duration, 1));
  tail = Math.max(0, finiteOr(tail, 0.3));
  hitEnd = hitEnd == null ? null : Math.max(0, finiteOr(hitEnd, duration));
  let elapsed = 0, mode = 'active', endAt = playback === 'continuous' ? Infinity : duration;
  const state = () => ({
    elapsed, phase: elapsed >= endAt ? 'finished' : mode,
    finished: elapsed >= endAt, progress: duration > 0 ? clamp01(elapsed / duration) : 1,
  });
  return {
    get state() { return state(); },
    update(dt) { elapsed += Math.max(0, finiteOr(dt, 0)); return state(); },
    seek(t) { elapsed = Math.max(0, finiteOr(t, 0)); return state(); },
    reset() { elapsed = 0; mode = 'active';
      endAt = playback === 'continuous' ? Infinity : duration; return state(); },
    stop() { if (mode === 'active') { mode = 'stopping';
      endAt = Math.min(endAt, elapsed + tail); } return state(); },
    hit() { if (mode === 'active') { mode = 'hit';
      endAt = Math.min(endAt, hitEnd ?? elapsed + tail); } return state(); },
  };
}

// ---------- 武器历史拖尾 (路径依赖, 不可 scrub) ----------
// 每帧采样刀根/刀尖世界坐标, 历史点连成 ribbon; coverage 控制
// 从刀尖向刀根覆盖比例; 传送守卫: dt 过大或跳变超 3 倍刀长清历史,
// 防拉出长带。采样器是纯数据核, 可单测; 渲染件在下方。
export function createWeaponTrailSampler({ capacity = 64, lifetime = 0.18,
  coverage = 1, fadePow = 1.35 } = {}) {
  capacity = Math.max(2, Math.floor(finiteOr(capacity, 64)));
  lifetime = Math.max(1e-4, finiteOr(lifetime, 0.18));
  coverage = clamp01(coverage === undefined ? 1 : coverage) || 0.05;
  fadePow = Math.max(0.1, finiteOr(fadePow, 1.35));
  let samples = []; // {time, base:[x,y,z], tip:[x,y,z]}
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  return {
    get count() { return samples.length; },
    clear() { samples = []; },
    push(time, base, tip) {
      if (![time, ...base, ...tip].every(Number.isFinite)) return false;
      const blade = dist(base, tip);
      const prev = samples[samples.length - 1];
      if (prev) {
        const dt = time - prev.time;
        if (dt > 0.25 || dist(tip, prev.tip) > 3 * Math.max(blade, 1e-6)) samples = [];
        else if (dt <= 0) return false;
      }
      samples.push({ time, base: [...base], tip: [...tip] });
      while (samples.length > capacity) samples.shift();
      return true;
    },
    // now 时刻的 ribbon 条带: 每采样点两顶点 (内端, 刀尖), alpha 随龄衰减
    ribbon(now) {
      samples = samples.filter(s => now - s.time <= lifetime);
      const positions = [], uvs = [], alphas = [];
      for (const s of samples) {
        const age = clamp01((now - s.time) / lifetime);
        const inner = s.tip.map((v, i) => v + (s.base[i] - v) * coverage);
        positions.push(...inner, ...s.tip);
        uvs.push(age, 0, age, 1);
        const a = Math.pow(1 - age, fadePow);
        alphas.push(a, a);
      }
      return { positions, uvs, alphas, count: samples.length };
    },
  };
}

export function makeWeaponTrail(THREE, opts = {}) {
  const { color = 0x9fd8ff, opacity = 0.85 } = opts;
  const sampler = createWeaponTrailSampler(opts);
  const group = new THREE.Group();
  const cap = Math.max(2, Math.floor(finiteOr(opts.capacity, 64)));
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(cap * 2 * 3), uv = new Float32Array(cap * 2 * 2),
    alp = new Float32Array(cap * 2);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alp, 1));
  const idx = [];
  for (let i = 0; i < cap - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } },
    vertexShader: 'attribute float aAlpha; varying vec2 vUv; varying float vA;' +
      'void main(){ vUv=uv; vA=aAlpha; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv; varying float vA;' +
      'void main(){ float edge=sin(3.14159*vUv.y); float a=vA*edge*uOpacity;' +
      ' gl_FragColor=vec4(uColor*(0.6+0.9*vUv.y), a); }',
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 7;
  group.add(mesh);
  let weapon = null, baseLocal = null, tipLocal = null, time = 0, disposed = false;
  const toWorld = (obj, p) => {
    const v = new THREE.Vector3(p[0], p[1], p[2]);
    return obj.localToWorld(v).toArray();
  };
  return {
    group, sampler,
    get finished() { return sampler.count === 0 && !weapon; },
    attachWeapon(obj, { base = [0, 0, 0], tip = [0, 1, 0] } = {}) {
      weapon = obj; baseLocal = base; tipLocal = tip;
    },
    detachWeapon() { weapon = null; },
    update(dt) {
      if (disposed) return;
      time += Math.max(0, finiteOr(dt, 0));
      if (weapon) {
        weapon.updateWorldMatrix?.(true, false);
        sampler.push(time, toWorld(weapon, baseLocal), toWorld(weapon, tipLocal));
      }
      const r = sampler.ribbon(time);
      pos.set(r.positions); uv.set(r.uvs); alp.set(r.alphas);
      geo.setDrawRange(0, Math.max(0, (r.count - 1) * 6));
      geo.attributes.position.needsUpdate = true;
      geo.attributes.uv.needsUpdate = true;
      geo.attributes.aAlpha.needsUpdate = true;
      mesh.visible = r.count >= 2;
    },
    reset() { sampler.clear(); time = 0; },
    dispose() {
      if (disposed) return; disposed = true;
      group.removeFromParent?.(); geo.dispose(); mat.dispose(); weapon = null;
    },
  };
}

// ---------- 活跃实例压缩计划 ----------
// 时间轴型特效每帧只写活跃实例: 给出压紧顺序与源端连续段,
// 宿主据此做 partial upload, 而非整表 needsUpdate。
export function planCompaction(flags = []) {
  const order = [], sourceRanges = [];
  let runStart = -1;
  flags.forEach((on, i) => {
    if (on) { order.push(i); if (runStart < 0) runStart = i; }
    else if (runStart >= 0) { sourceRanges.push([runStart, i - runStart]); runStart = -1; }
  });
  if (runStart >= 0) sourceRanges.push([runStart, flags.length - runStart]);
  return { order, count: order.length, sourceRanges,
    savedRatio: flags.length ? 1 - order.length / flags.length : 0 };
}

// ---------- 共享资源引用计数缓存 ----------
// 不可变几何/纹理跨实例共享; 计数归零才 dispose; 有活实例时
// clearIfUnused 拒绝强拆 (返回 false), 不留悬垂引用。
export function createSharedCache(factory, disposeFn) {
  const entries = new Map();
  return {
    acquire(key) {
      let e = entries.get(key);
      if (!e) { e = { value: factory(key), refs: 0 }; entries.set(key, e); }
      e.refs++; return e.value;
    },
    release(key) {
      const e = entries.get(key); if (!e) return false;
      e.refs--;
      if (e.refs <= 0) { entries.delete(key); disposeFn?.(e.value, key); }
      return true;
    },
    refCount(key) { return entries.get(key)?.refs || 0; },
    clearIfUnused() {
      for (const e of entries.values()) if (e.refs > 0) return false;
      entries.clear(); return true;
    },
  };
}

// ---------- 冲击帧 beat 序列 ----------
// beats: [{name, dur}] 累计边界决定当前 beat (t 纯函数); trigger
// 只在 idle 时受理, active 时返回 false 不排队 (命中连发不叠帧)。
export function impactBeatState(beats = [], elapsed = 0) {
  const list = beats.filter(b => b && finiteOr(b.dur, 0) > 0);
  const total = list.reduce((s, b) => s + b.dur, 0);
  if (!list.length || elapsed < 0) return { index: -1, name: null, local: 0, progress: 0, total, done: true };
  let acc = 0;
  for (let i = 0; i < list.length; i++) {
    if (elapsed < acc + list[i].dur - 1e-9)
      return { index: i, name: list[i].name, local: elapsed - acc,
        progress: (elapsed - acc) / list[i].dur, total, done: false };
    acc += list[i].dur;
  }
  return { index: list.length, name: null, local: 0, progress: 1, total, done: true };
}

export function createImpactTrigger(beats = []) {
  let elapsed = Infinity;
  return {
    trigger() {
      if (!impactBeatState(beats, elapsed).done) return false;
      elapsed = 0; return true;
    },
    update(dt) { elapsed += Math.max(0, finiteOr(dt, 0));
      return impactBeatState(beats, elapsed); },
    cancel() { elapsed = Infinity; },
    get active() { return !impactBeatState(beats, elapsed).done; },
  };
}

// ---------- 主体 mask 代理资格 ----------
// 代理克隆渲染剪影只对常规网格成立; 自定义顶点 shader/位移/
// 混合透明等直接判不合格并给原因, 宿主改走外部 mask, 不静默错画。
const MASK_UNSUPPORTED = new Set(['ShaderMaterial', 'RawShaderMaterial',
  'BatchedMesh', 'Sprite', 'Points', 'Line', 'LineSegments']);
export function maskEligibility(desc = {}) {
  if (MASK_UNSUPPORTED.has(desc.type) || MASK_UNSUPPORTED.has(desc.materialType))
    return { ok: false, reason: `unsupported:${desc.type || desc.materialType}` };
  if (desc.displacement) return { ok: false, reason: 'displacement' };
  if (desc.customVertexShader) return { ok: false, reason: 'custom-vertex-shader' };
  if (desc.blendedTransparency) return { ok: false, reason: 'blended-transparency' };
  if (desc.alphaHash) return { ok: false, reason: 'alpha-hash' };
  return { ok: true, reason: null };
}
