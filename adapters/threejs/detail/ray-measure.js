// detail/ray-measure @bound PARTIAL
// 路径追踪量测纯核: 线性HDR真值对账、往返相机路径、闪烁指数、
// capture settle审计、镜面替换门、按功率选光pdf、能力探针。
// Source idea: RayEngine (Apache-2.0) article+README read-only; no code copied.
// All thresholds are caller-declared starting bands, not calibrated constants.
function fin(x, name) { if (!Number.isFinite(x)) throw new Error(`${name} must be finite`); return x; }
function arr(a, name) { if (!a || typeof a.length !== 'number' || a.length === 0) throw new Error(`${name} empty`); return a; }

// Compare linear HDR (pre-exposure, pre-tonemap) RGB float buffers.
// Display-domain comparison hides highlight error: clipping makes wrong
// highlights look equal. relMSE weights dark pixels; bias keeps sign.
export function linearHdrCompare(ref, test, { eps = 1e-4 } = {}) {
  arr(ref, 'ref'); arr(test, 'test');
  if (ref.length !== test.length || ref.length % 3 !== 0) throw new Error('length mismatch / not RGB');
  fin(eps, 'eps'); if (eps <= 0) throw new Error('eps>0');
  let rel = 0, bias = 0, ratio = 0, maxRel = 0, refMean = 0;
  for (let i = 0; i < ref.length; i++) {
    const r = fin(ref[i], 'ref'), t = fin(test[i], 'test');
    if (r < 0 || t < 0) throw new Error('linear HDR radiance must be >=0');
    const d = t - r, den = r * r + eps;
    rel += d * d / den; bias += d / (r + Math.sqrt(eps)); ratio += t;
    maxRel = Math.max(maxRel, Math.abs(d) / (r + Math.sqrt(eps))); refMean += r;
  }
  const n = ref.length;
  return { relMSE: rel / n, bias: bias / n, meanRatio: refMean > 0 ? ratio / refMean : 0, maxRel, refMean: refMean / n, samples: n / 3 };
}

// Temporal instability over captured frames (same camera path / still):
// flicker = mean |L_t - L_{t-1}| / mean L ; swim uses per-pixel diffs.
export function flickerSwimIndex(frames) {
  if (!Array.isArray(frames) || frames.length < 2) throw new Error('need >=2 frames');
  const len = arr(frames[0], 'frame').length;
  let diff = 0, mean = 0, cnt = 0;
  for (let f = 0; f < frames.length; f++) {
    if (frames[f].length !== len) throw new Error('frame length mismatch');
    for (let i = 0; i < len; i++) { const v = fin(frames[f][i], 'frame'); if (v < 0) throw new Error('radiance >=0'); mean += v; }
    if (f > 0) for (let i = 0; i < len; i++) { diff += Math.abs(frames[f][i] - frames[f - 1][i]); cnt++; }
  }
  mean /= frames.length * len;
  if (mean <= 0) throw new Error('mean luminance must be >0');
  return { index: (diff / cnt) / mean, meanLuminance: mean, pairs: frames.length - 1 };
}

// Deterministic go-and-return camera path: frame 0 and 2*moveFrames land
// exactly on `from`, moveFrames exactly on `to`, every run identical.
export function cameraPathPose(from, to, frame, moveFrames) {
  if (!Array.isArray(from) || !Array.isArray(to) || from.length !== to.length || !from.length) throw new Error('pose length');
  if (!Number.isInteger(moveFrames) || moveFrames <= 0) throw new Error('moveFrames positive int');
  fin(frame, 'frame');
  const period = 2 * moveFrames;
  let u = ((frame % period) + period) % period;
  u = u <= moveFrames ? u / moveFrames : 2 - u / moveFrames;
  return from.map((a, i) => a + (fin(to[i], 'to') - fin(a, 'from')) * u);
}

// Capture-plan audit: denoiser/temporal systems need settle frames before
// capture; sampling last-N every-K exposes flicker a single frame hides.
export function capturePlanAudit({ frames, settleFrames = 0, outputLast = 1, outputEvery = 1, temporal = true, minSettle = 30 } = {}) {
  for (const [k, v] of Object.entries({ frames, settleFrames, outputLast, outputEvery, minSettle }))
    if (!Number.isInteger(v) || v < 0) throw new Error(`${k} non-negative int`);
  if (frames === 0 || outputLast === 0 || outputEvery === 0) throw new Error('frames/output positive');
  const issues = [];
  if (temporal && settleFrames < minSettle) issues.push(`settle ${settleFrames}<${minSettle}: temporal system not settled, capture reads soft/grainy transient`);
  if (outputLast > 1 && outputEvery === 1 && frames < settleFrames + outputLast) issues.push('capture window overlaps settle period');
  if (outputLast === 1) issues.push('single-frame capture cannot see flicker/swimming; sample last-N every-K');
  return { ok: issues.length === 0, issues, capturedFrames: outputLast, span: (outputLast - 1) * outputEvery + 1 };
}

// Primary-surface replacement gate: smooth metallic surfaces shade the
// reflected scene directly instead of denoising a noisy mirror signal.
// Weight fades out with roughness; dielectric never replaces (Fresnel low
// at normal incidence, replacement would overstate reflection).
export function mirrorReplacementWeight({ roughness, metalness, roughFull = 0.05, roughOff = 0.25 } = {}) {
  fin(roughness, 'roughness'); fin(metalness, 'metalness');
  if (roughness < 0 || roughness > 1 || metalness < 0 || metalness > 1) throw new Error('roughness/metalness in [0,1]');
  if (!(roughOff > roughFull)) throw new Error('roughOff>roughFull');
  const u = Math.min(1, Math.max(0, (roughOff - roughness) / (roughOff - roughFull)));
  return metalness * u * u * (3 - 2 * u);
}

// Light picking by power: score = power/(d^2+eps); pdf must travel with
// the pick or exposure silently changes (estimator accounting).
export function lightPickPdf(lights, point, { eps = 1e-3 } = {}) {
  if (!Array.isArray(lights) || !lights.length) throw new Error('lights empty');
  const scores = lights.map((L, i) => {
    const p = fin(L.power, 'power'); if (p < 0) throw new Error('power>=0');
    const d2 = (L.position[0] - point[0]) ** 2 + (L.position[1] - point[1]) ** 2 + (L.position[2] - point[2]) ** 2;
    return { index: i, score: p / (d2 + eps) };
  });
  const total = scores.reduce((s, x) => s + x.score, 0);
  if (total <= 0) throw new Error('total light score 0: no light reaches point');
  return scores.map(x => ({ ...x, pdf: x.score / total }));
}
export function topKLightLedger(lights, point, k) {
  if (!Number.isInteger(k) || k <= 0) throw new Error('k positive int');
  const pdf = lightPickPdf(lights, point).sort((a, b) => b.pdf - a.pdf);
  const kept = pdf.slice(0, k), omitted = pdf.slice(k);
  return { kept, omittedFraction: omitted.reduce((s, x) => s + x.pdf, 0),
    biasNote: omitted.length ? 'deterministic top-k truncates tail: omittedFraction is the declared bias, not zero' : 'all lights kept' };
}

// Capability probe: missing feature must surface as a declared degradation
// at startup, never a silent fallback that changes the picture.
export function capabilityAudit(required, device, declaredDegradations = {}) {
  const missing = required.filter(r => !device[r]);
  const undeclared = missing.filter(r => !declaredDegradations[r]);
  return { ok: undeclared.length === 0, missing,
    degradations: missing.map(r => ({ feature: r, declared: declaredDegradations[r] ?? null })),
    undeclared };
}
