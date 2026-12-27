// detail/fantasy-castle-kit @approx
// Fantasy Castle Kit 审计:typed socket 分通道、lands/above 二阶约束、
// join parts 条件、叠层互补、四区 tint 主题、catalog 引用。规格
// spec/fantasy-castle-kit-mechanisms.md,台账 §169。

export function facesFit(a, b, sockets = {}) {
  const sa = sockets[a], sb = sockets[b];
  if (!sa || !sb) return false;
  if (a === 'open') return !!sb.air;
  if (b === 'open') return !!sa.air;
  return (sa.fits || []).includes(b) || (sb.fits || []).includes(a);
}

export function socketTableAudit(sockets = {}) {
  const issues = [];
  for (const [name, s] of Object.entries(sockets)) {
    if (typeof s.air !== 'boolean') issues.push(`${name}: air not boolean (fail-open default)`);
    for (const t of s.fits || []) if (!sockets[t]) issues.push(`${name}: fits unknown socket ${t}`);
    for (const t of s.above || []) if (t !== 'empty' && !sockets[t]) issues.push(`${name}: above unknown socket ${t}`);
    if (s.align_as && !sockets[s.align_as]) issues.push(`${name}: align_as unknown socket ${s.align_as}`);
    if (s.lands) for (const t of s.fits || [])
      if (t !== name && sockets[t] && !sockets[t].above) issues.push(`${name} lands on ${t} which declares no above (bridge may hit roof)`);
  }
  return { pass: issues.length === 0, count: Object.keys(sockets).length, issues };
}

export function landingAudit({ landsSocket = '', targetSocket = '', aboveSocket = 'empty' } = {}, sockets = {}) {
  const issues = [];
  const lander = sockets[landsSocket], target = sockets[targetSocket];
  if (!lander?.lands) issues.push(`${landsSocket} is not a lands socket`);
  if (!facesFit(landsSocket, targetSocket, sockets)) issues.push(`${landsSocket} does not fit ${targetSocket}`);
  if (target && !(target.above || []).includes(aboveSocket))
    issues.push(`above ${targetSocket} shows ${aboveSocket}, allowed: ${(target.above || []).join('|') || 'none'}`);
  return { pass: issues.length === 0, issues };
}

// when 条件: dir[-]:[!][#]alt|alt / dir:empty / ~k/n。
// neighbor: {socket, tags} 或 null(空)。pick: 位置哈希定选的序号。
export function evalWhen(cond, neighbor = null, pick = 0) {
  const c = String(cond).trim();
  const variant = c.match(/^~(\d+)\/(\d+)$/);
  if (variant) return pick % Number(variant[2]) === Number(variant[1]);
  const m = c.match(/^([neswudf])(-)?\:(.+)$/);
  if (!m) throw new Error(`evalWhen: unparsable condition "${cond}"`);
  let body = m[3];
  const negate = body.startsWith('!');
  if (negate) body = body.slice(1);
  let hit;
  if (body === 'empty') hit = neighbor === null;
  else if (body.startsWith('#')) hit = !!neighbor && (neighbor.tags || []).includes(body.slice(1));
  else hit = !!neighbor && body.split('|').includes(neighbor.socket);
  return negate ? !hit : hit;
}

export function joinPartsAudit(pieces = [], sockets = {}) {
  const issues = [];
  let partCount = 0;
  for (const p of pieces) for (const part of p.parts || []) {
    partCount++;
    if (part.mesh !== `${p.id}__${part.id}`) issues.push(`${p.id}: part mesh "${part.mesh}" != ${p.id}__${part.id}`);
    for (const cond of part.when || []) {
      try { evalWhen(cond, null); } catch { issues.push(`${p.id}__${part.id}: bad condition "${cond}"`); continue; }
      const body = cond.replace(/^[neswudf]-?:!?/, '');
      if (!cond.startsWith('~') && body !== 'empty' && !body.startsWith('#'))
        for (const alt of body.split('|')) if (!sockets[alt]) issues.push(`${p.id}__${part.id}: condition references unknown socket ${alt}`);
    }
  }
  return { pass: issues.length === 0, partCount, issues };
}

export function stackSwapAudit(parts = {}) {
  const issues = [];
  const pairs = [['plinth', 'sole'], ['cap', 'fill'], ['footing', 'jetty'], ['roof', 'upper']];
  for (const [a, b] of pairs) {
    if (!parts[a] && !parts[b]) continue;
    if (!parts[a] || !parts[b]) { issues.push(`stack pair ${a}/${b}: one side missing, joint will show`); continue; }
    const ca = (parts[a].when || []).join(' '), cb = (parts[b].when || []).join(' ');
    const base = ca.replace('!', '');
    if (!ca.includes('!') || cb !== base) issues.push(`stack pair ${a}/${b}: conditions not exact complements (${ca} vs ${cb})`);
  }
  return { pass: issues.length === 0, issues };
}

export function tintAlbedo(mask = [0, 0, 0, 0], colors = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]]) {
  const [r, g, b, a] = mask;
  return [0, 1, 2].map(i => r * colors[0][i] + g * colors[1][i] + b * colors[2][i] + (1 - a) * colors[3][i]);
}

function srgbToLinear(c) { return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
export function hexLuma(hex) {
  const m = String(hex).match(/^#([0-9a-f]{6})$/i);
  if (!m) throw new Error(`hexLuma: bad hex "${hex}"`);
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => srgbToLinear(v / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function themeAudit(pieces = [], themes = [], { lumaFloor = 0.15 } = {}) {
  const issues = [];
  const roles = new Set(pieces.flatMap(p => p.roles || []));
  for (const p of pieces) if ((p.roles || []).length !== 4) issues.push(`${p.id}: roles must be exactly 4 tint slots`);
  for (const t of themes) for (const role of roles) {
    const hex = t.colors?.[role];
    if (!hex) { issues.push(`theme ${t.id}: role ${role} uncoloured`); continue; }
    try { if (hexLuma(hex) < lumaFloor) issues.push(`theme ${t.id}: ${role} ${hex} below luma floor ${lumaFloor} (additive display reads dark as transparent)`); }
    catch { issues.push(`theme ${t.id}: ${role} bad hex ${hex}`); }
  }
  return { pass: issues.length === 0, roleCount: roles.size, issues };
}

export function genFacesAudit(piece = {}, sockets = {}) {
  const issues = [];
  for (const shape of piece.gen_faces || []) {
    if (!(shape.w > 0)) issues.push(`${piece.id}: gen shape weight must be positive`);
    for (const face of Object.values(shape.faces || {}))
      if (!sockets[face]) issues.push(`${piece.id}: gen shape references unknown socket ${face}`);
  }
  if (piece.gen_faces && !piece.faces) issues.push(`${piece.id}: gen_faces without permissive hand-placement faces`);
  return { pass: issues.length === 0, issues };
}

export function catalogAudit({ pieces = [], sockets = {}, aliases = {} } = {}) {
  const issues = [];
  const ids = new Set();
  for (const p of pieces) {
    if (ids.has(p.id)) issues.push(`duplicate piece id ${p.id}`);
    ids.add(p.id);
    for (const cellFaces of p.faces || []) for (const face of Object.values(cellFaces))
      if (!sockets[face]) issues.push(`${p.id}: face references unknown socket ${face}`);
    if ((p.solids || []).length > 1) issues.push(`${p.id}: solids multi-box undeclared (single-box fills concave shapes)`);
  }
  for (const [oldId, target] of Object.entries(aliases)) {
    if (!ids.has(target)) issues.push(`alias ${oldId} -> ${target}: target missing, old saves dangle`);
    if (aliases[target]) issues.push(`alias chain ${oldId} -> ${target} -> ${aliases[target]}: resolve to final id`);
  }
  return { pass: issues.length === 0, pieceCount: pieces.length, issues };
}

export function skinBudgetAudit({ blockW = 0.5, course = 0.32, gap = 0.025, proud = 0.012 } = {}) {
  const issues = [];
  if (!(blockW > gap && course > gap)) issues.push('gap eats the whole block');
  if (proud <= 0) issues.push('skin not proud of mortar body: no groove read');
  if (proud > 0.05) issues.push(`proud ${proud}m reads as applied tiles, not masonry`);
  const trisPerM2 = 2 / (blockW * course);
  return { pass: issues.length === 0, trisPerM2, gapShare: gap / course, issues };
}

export function conceptLockAudit({ styles = [], seedsPerStyle = 0, chosenRef = '', pieceRefs = [], pieceIds = [], promptsArchived = false } = {}) {
  const issues = [];
  if (styles.length < 2) issues.push('style directions not explored before locking');
  if (!(seedsPerStyle >= 1)) issues.push('no seed variation per style');
  if (!chosenRef) issues.push('no chosen style reference locked');
  for (const id of pieceIds) if (!pieceRefs.includes(id)) issues.push(`piece ${id} has no reference image`);
  if (!promptsArchived) issues.push('prompts not archived: style provenance untraceable');
  return { pass: issues.length === 0, issues };
}
