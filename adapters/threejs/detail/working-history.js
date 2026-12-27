// detail/working-history @approx
// Working History 审计:分镜即数据、绝对时间纯函数、假剖切、变换表、
// 时间网格单一事实源、上传验证状态机。规格 spec/working-history-mechanisms.md,台账 §163。

export function narrativeFormulaAudit({ shots = 0, hookFinished = false, changeAndConsequence = false, approximationDeclared = false } = {}) {
  const issues = [];
  if (shots < 3) issues.push('shots<3: no question/mechanism/consequence arc');
  if (!hookFinished) issues.push('hook not finished-state first');
  if (!changeAndConsequence) issues.push('no change and consequence shown');
  if (!approximationDeclared) issues.push('approximation not declared');
  return { pass: issues.length === 0, issues };
}

export function safePathAudit(p) {
  if (typeof p !== 'string' || !p) return { pass: false, issues: ['empty path'] };
  const issues = [];
  if (p.startsWith('/') || /^[a-zA-Z]:/.test(p)) issues.push('absolute path');
  const parts = p.split(/[\\/]/);
  if (parts.includes('..')) issues.push('path traversal');
  if (parts[0] === 'exports') issues.push('points into exports (self reference)');
  return { pass: issues.length === 0, issues };
}

export function sampleTrack(track, t) {
  if (Array.isArray(track)) return track.slice();
  const { keys, ease = 'linear', loop = false } = track || {};
  if (!Array.isArray(keys) || keys.length < 2) throw new Error('sampleTrack: need >=2 keys');
  for (let i = 1; i < keys.length; i++) if (!(keys[i][0] > keys[i - 1][0])) throw new Error('sampleTrack: keys not increasing');
  let tt = t;
  if (loop) { const span = keys[keys.length - 1][0] - keys[0][0]; tt = keys[0][0] + ((t - keys[0][0]) % span + span) % span; }
  if (tt <= keys[0][0]) return keys[0].slice(1);
  if (tt >= keys[keys.length - 1][0]) return keys[keys.length - 1].slice(1);
  let i = 0; while (keys[i + 1][0] < tt) i++;
  const [t0, ...a] = keys[i], [t1, ...b] = keys[i + 1];
  if (ease === 'hold') return a;
  let f = (tt - t0) / (t1 - t0);
  if (ease === 'cosine') f = 0.5 - 0.5 * Math.cos(f * Math.PI);
  return a.map((v, k) => v + (b[k] - v) * f);
}

export function smoothStep(t, a, b) {
  if (!(b > a)) throw new Error('smoothStep: b>a required');
  const f = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return f * f * (3 - 2 * f);
}
export function pulse(t, a, b, c, d) { return smoothStep(t, a, b) - smoothStep(t, c, d); }

export function cutawayAudit({ method = '', recoverable = false, fillerAccounted = false } = {}) {
  const ok = ['slide-front', 'back-half', 'sector-delete', 'filler-shrink'].includes(method);
  const issues = [];
  if (!ok) issues.push('unknown cutaway method');
  if (!recoverable) issues.push('cutaway not recoverable');
  if (method === 'filler-shrink' && !fillerAccounted) issues.push('filler body not accounted');
  return { pass: issues.length === 0, issues };
}

export function phaseParticle(k, t, { step = 0.37, speed = 1, range = 1 } = {}) {
  if (!(range > 0)) throw new Error('phaseParticle: range>0');
  const x = (k * step + t * speed) % range;
  return x < 0 ? x + range : x;
}

export function transformTableAudit({ counts = [], capacity = 4096, hiddenOutOfFrustum = false } = {}) {
  const issues = [];
  if (!counts.length) issues.push('no frames');
  if (counts.some(c => c !== counts[0])) issues.push('object count changes mid-film');
  if (counts[0] > capacity) issues.push('over transform table capacity');
  if (!hiddenOutOfFrustum) issues.push('hidden objects not parked out of frustum');
  return { pass: issues.length === 0, issues };
}

export function timeGridAudit(grids) {
  // grids: [{shots, shotSeconds}, ...] 四处必须一致,单一事实源
  if (!Array.isArray(grids) || grids.length < 2) throw new Error('timeGridAudit: need >=2 declarations');
  const first = grids[0];
  const pass = grids.every(g => g.shots === first.shots && g.shotSeconds === first.shotSeconds);
  return { pass, total: first.shots * first.shotSeconds };
}

export function verifiedUploadAudit({ localHash = '', manifestHash = '', url = '', verified = false, verifiedWrittenBeforeCheck = false } = {}) {
  const issues = [];
  const reuse = localHash && localHash === manifestHash;
  if (url && !/^https:\/\/[^/]+\.fal\.media(\/|$)/.test(url)) issues.push('url host not trusted CDN');
  if (verified && !verifiedWrittenBeforeCheck) issues.push('verified claimed without pre-written false state');
  if (verified && !reuse) issues.push('verified but hash mismatch');
  return { pass: issues.length === 0, reuse: !!reuse, issues };
}
