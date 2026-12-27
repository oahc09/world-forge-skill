// detail/plane-to-pbr @approx
// PlaneToPBR 审计:单图立面五图契约、mask粗糙覆盖、位移预算、远程任务、
// 异步单飞、槽位映射、功能开关。规格 spec/plane-to-pbr-mechanisms.md,台账 §165。

const SLOTS = ['diffuse', 'depth', 'normal', 'roughness', 'mask'];

export function mapSetAudit({ maps = {}, diffuseSource = '', promptScope = [] } = {}) {
  const issues = [];
  for (const s of SLOTS) if (!maps[s]) issues.push(`missing slot: ${s}`);
  if (diffuseSource !== 'original-image') issues.push('diffuse provenance not declared as original image (baked lighting rides along)');
  if (promptScope.some(s => s !== 'mask')) issues.push('prompt scope beyond mask undeclared');
  return { pass: issues.length === 0, issues };
}

export function maskRoughnessBlend(rough, mask, override = 0.082) {
  for (const [n, v] of [['rough', rough], ['mask', mask], ['override', override]])
    if (!(v >= 0 && v <= 1)) throw new Error(`maskRoughnessBlend: ${n} out of [0,1]`);
  return rough + (override - rough) * mask;
}

export function displacementBudgetAudit({ subdivLevels = [], textureSize = 0, strength = 0, planeWidth = 2, strengthCalibrated = false } = {}) {
  const issues = [];
  const cells = subdivLevels.reduce((a, l) => a * 2 ** l, 1);
  if (!subdivLevels.length) issues.push('no subdivision: displacement has no vertices');
  if (textureSize > 0 && cells > textureSize * 2) issues.push(`grid ${cells} oversamples texture ${textureSize}: wasted vertices`);
  if (textureSize > 0 && cells < textureSize / 8) issues.push(`grid ${cells} undersamples texture ${textureSize}: depth detail eaten by mesh`);
  if (planeWidth > 0 && strength / planeWidth > 0.25 && !strengthCalibrated)
    issues.push(`strength ${strength} is ${(strength / planeWidth * 100).toFixed(0)}% of plane width, uncalibrated relative depth`);
  return { pass: issues.length === 0, cells, quads: cells * cells, issues };
}

export function planeAspectAudit({ imageW = 0, imageH = 0, planeW = 0, planeH = 0, scaleApplied = false } = {}) {
  const issues = [];
  if (!(imageW > 0 && imageH > 0 && planeW > 0 && planeH > 0)) return { pass: false, issues: ['non-positive dimension'] };
  const imgAspect = imageW / imageH, planeAspect = planeW / planeH;
  if (Math.abs(imgAspect - planeAspect) / imgAspect > 0.01) issues.push('plane aspect does not match image aspect');
  if (!scaleApplied && Math.abs(planeW - planeH) / planeW > 0.01)
    issues.push('non-uniform scale unapplied: displacement/normal distortion undeclared');
  return { pass: issues.length === 0, aspect: imgAspect, issues };
}

export function colorspaceAudit(maps = {}) {
  const issues = [];
  for (const [slot, cs] of Object.entries(maps)) {
    if (slot === 'diffuse' && cs !== 'srgb') issues.push('diffuse must be srgb');
    if (slot !== 'diffuse' && cs !== 'linear') issues.push(`${slot} is data, must be linear/non-color`);
  }
  return { pass: issues.length === 0, issues };
}

export function remoteJobAudit({ resolveByName = false, terminalStates = [], timeoutSec = 0, outputNamed = false, permissionsDeclared = false } = {}) {
  const issues = [];
  if (!resolveByName) issues.push('function index hard-coded instead of resolved by name');
  for (const s of ['completed', 'failed']) if (!terminalStates.includes(s)) issues.push(`terminal state missing: ${s}`);
  if (!(timeoutSec > 0)) issues.push('no request timeout');
  if (!outputNamed) issues.push('positional outputs: server reorder silently misaligns maps');
  if (!permissionsDeclared) issues.push('network/file permissions not declared to user');
  return { pass: issues.length === 0, issues };
}

export function asyncJobAudit({ singleFlight = false, cancellable = false, progressHonest = false, hostDataMainThreadOnly = false } = {}) {
  const issues = [];
  if (!singleFlight) issues.push('concurrent jobs can race the same output');
  if (!cancellable) issues.push('no cancel channel');
  if (!progressHonest) issues.push('fake progress: report real stage or unknown');
  if (!hostDataMainThreadOnly) issues.push('host scene data touched from worker thread');
  return { pass: issues.length === 0, issues };
}

const SLOT_KEYWORDS = [
  ['diffuse', ['albedo', 'base_color', 'diffuse', 'color']],
  ['normal', ['normal']],
  ['roughness', ['rough']],
  ['metallic', ['metal']],
  ['depth', ['depth', 'height']],
  ['mask', ['mask']],
];

export function slotMappingAudit(filenames = [], { wiredSlots = [] } = {}) {
  const textures = {}, issues = [];
  for (const name of filenames) {
    const lower = String(name).toLowerCase();
    if (lower.includes('ao') && !lower.includes('mask')) { issues.push(`ao file "${name}" has no slot (do not conflate with mask)`); continue; }
    const hit = SLOT_KEYWORDS.find(([, kws]) => kws.some(k => lower.includes(k)));
    if (!hit) { issues.push(`unmapped file: ${name}`); continue; }
    if (textures[hit[0]]) issues.push(`duplicate ${hit[0]}: first wins, "${name}" dropped`);
    else textures[hit[0]] = name;
  }
  for (const slot of Object.keys(textures))
    if (!wiredSlots.includes(slot)) issues.push(`dead slot: ${slot} mapped but never wired into material`);
  return { pass: issues.length === 0, textures, issues };
}

export function featureFlagAudit({ registeredWhenOff = [], registeredWhenOn = [], unregisteredAfterFlip = [], proClasses = [] } = {}) {
  const issues = [];
  if (proClasses.some(c => registeredWhenOff.includes(c))) issues.push('pro classes registered while flag off');
  if (proClasses.some(c => !registeredWhenOn.includes(c))) issues.push('pro classes missing while flag on');
  const sorted = a => [...a].sort().join(',');
  if (sorted(unregisteredAfterFlip) !== sorted(registeredWhenOff) && sorted(unregisteredAfterFlip) !== sorted(registeredWhenOn))
    issues.push('unregister does not mirror actual registration after flag flip');
  return { pass: issues.length === 0, issues };
}
