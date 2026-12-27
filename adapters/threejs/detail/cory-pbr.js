// detail/cory-pbr @approx
// Cory PBR 材质库审计:语义遮罩/损失场分带/法线增益/高度契约/外观统计/
// agent 目录/ZIP 随机读/导出烘焙一次。规格 spec/cory-pbr-mechanisms.md,台账 §164。

export function recipeAudit({ form, knownForms = [], idSwitches = [], seedOrderFrozen = false } = {}) {
  const issues = [];
  if (!form || !knownForms.includes(form)) issues.push('unknown form must fail, not silently degrade');
  if (idSwitches.length && !idSwitches.every((s) => s && s.declared)) issues.push('id substring switches must be declared (rename changes material)');
  if (!seedOrderFrozen) issues.push('seed random call order not frozen');
  return { pass: issues.length === 0, issues };
}

export function semanticMaskAudit({ masks = [], channels = [] } = {}) {
  const issues = [];
  for (const m of ['trim', 'inset', 'band']) if (!masks.includes(m)) issues.push(`missing semantic mask ${m}`);
  for (const c of channels) if (!c.usesSharedMasks) issues.push(`channel ${c.name} does not share masks`);
  return { pass: issues.length === 0, issues };
}

export function lossFieldAudit({ bands = [] } = {}) {
  const issues = [];
  if (bands.length < 2) issues.push('need at least two loss bands');
  for (let i = 1; i < bands.length; i++) if (!(bands[i].threshold > bands[i - 1].threshold)) issues.push('band thresholds not increasing');
  for (const b of bands) for (const c of ['albedo', 'height', 'metal', 'rough']) if (!b.channels?.includes(c)) issues.push(`band ${b.name} missing ${c}`);
  return { pass: issues.length === 0, issues };
}

export function normalGainAudit({ gain, rmsSlope, decoupledDeclared = false } = {}) {
  const issues = [];
  if (!(gain > 0)) issues.push('gain must be positive');
  if (!(rmsSlope > 0)) issues.push('rms slope must be positive');
  if (!decoupledDeclared) issues.push('normal/height physical ratio decoupling not declared');
  return { pass: issues.length === 0, issues, effectiveSlope: gain * rmsSlope };
}

export function heightContractAudit({ relief = 1, midpoint = 0.5, rebasedToMidpoint = false, clippingDeclared = false, settingsCarryDepth = false } = {}) {
  const issues = [];
  if (!(relief > 0)) issues.push('relief must be positive');
  if (midpoint < 0 || midpoint > 1) issues.push('midpoint out of [0,1]');
  if (!rebasedToMidpoint) issues.push('export height not rebased to midpoint 0.5');
  if (!clippingDeclared) issues.push('clamp clipping of peaks not declared');
  if (!settingsCarryDepth) issues.push('mesh depth not carried in settings (scale lost with image only)');
  return { pass: issues.length === 0, issues };
}

export function appearanceStatsAudit({ offsetBeforeClamp = false, accentThreshold = null, freshnessHash = false } = {}) {
  const issues = [];
  if (!offsetBeforeClamp) issues.push('mean must apply offset per-pixel before clamp');
  if (accentThreshold === null || accentThreshold === undefined) issues.push('accent has no minimum threshold (gray returns fake accent)');
  if (!freshnessHash) issues.push('no freshness hash: stale stats silently lie');
  return { pass: issues.length === 0, issues };
}

export function agentCatalogAudit({ staticOnly = false, detailHasInputContract = false, collectionSize = 0, sheetPaired = false } = {}) {
  const issues = [];
  if (!staticOnly) issues.push('catalog not static/local-filterable');
  if (!detailHasInputContract) issues.push('detail missing engine input contract');
  if (collectionSize !== 12) issues.push('collection shortlist must be 12');
  if (!sheetPaired) issues.push('sheet not paired with same-order JSON');
  return { pass: issues.length === 0, issues };
}

export function rangePackAudit({ stored = false, offsetsIndexed = false, pngMagicChecked = false, lengthChecked = false } = {}) {
  const issues = [];
  if (!stored) issues.push('zip not STORED: entries not randomly addressable');
  if (!offsetsIndexed) issues.push('byte offsets not indexed');
  if (!pngMagicChecked) issues.push('sliced bytes not verified as PNG (silent drift disaster)');
  if (!lengthChecked) issues.push('content length not checked');
  return { pass: issues.length === 0, issues };
}

export function exportBakeAudit({ bakedOnce = false, settingsWarnNoReapply = false, normalConventionDeclared = false } = {}) {
  const issues = [];
  if (!bakedOnce) issues.push('adjustments not baked exactly once');
  if (!settingsWarnNoReapply) issues.push('settings does not warn against re-applying');
  if (!normalConventionDeclared) issues.push('normal convention (OpenGL/DirectX) not declared');
  return { pass: issues.length === 0, issues };
}
