// Shared by verify.mjs and the external case-library runner. No CLI side effects.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';

const sha = buf => createHash('sha256').update(buf).digest('hex').slice(0, 16);

export function binding(entryPath, shotPath, params = {}) {
  const entry = readFileSync(entryPath);
  const shot = shotPath && existsSync(shotPath) ? readFileSync(shotPath) : null;
  return {
    entry: entryPath, entrySha256: sha(entry),
    shot: shotPath || null, shotSha256: shot ? sha(shot) : null,
    params, boundAt: new Date().toISOString(),
    fingerprint: sha(Buffer.from(
      sha(entry) + '|' + (shot ? sha(shot) : 'no-shot') + '|' + JSON.stringify(params))),
  };
}

// Call after the runner has collected the current invocation's results.
// Absolute paths avoid assumptions about the runner's cwd or case-library layout.
export function writeRerunReport(results) {
  const { WORLDFORGE_RUN_ID: runId, WORLDFORGE_REPORT_PATH: file } = process.env;
  if (runId === undefined && file === undefined) return null;
  if (!runId?.trim() || !file || !isAbsolute(file)) throw Error('incomplete WorldForge run context');
  if (!Array.isArray(results) || !results.length) throw Error('empty rerun');
  const ids = new Set();
  const rows = results.map(result => {
    const { id, status, entry, shot, params, cacheSource, statsMeasured } = result;
    if (typeof id !== 'string' || !id.trim() || ids.has(id)) throw Error('missing or duplicate case id');
    ids.add(id);
    const row = { id, status };
    if (status === 'BLOCKED' || status === 'CHECK' || status === 'FAIL')
      return { ...row, detail: String(result.detail ?? '') };
    if (status !== 'PASS' && status !== 'CACHED') throw Error(id + ': unknown status');
    if (!isAbsolute(entry) || !isAbsolute(shot) || typeof params?.query !== 'string')
      throw Error(id + ': require absolute entry, shot and actual params.query');
    const actual = binding(entry, shot, params);
    if (!actual.shotSha256) throw Error(id + ': missing screenshot');
    if (status === 'CACHED') {
      // Never re-label a stale screenshot with the current entry hash.
      const prior = result.binding;
      if (typeof cacheSource !== 'string' || !cacheSource.trim() ||
          !prior?.fingerprint || prior.fingerprint !== actual.fingerprint ||
          prior.shotSha256 !== actual.shotSha256 || prior.entrySha256 !== actual.entrySha256)
        throw Error(id + ': missing cache source or stale cache binding');
      row.cacheSource = cacheSource;
      row.binding = { ...actual, boundAt: prior.boundAt };
    } else {
      row.binding = actual;
      if (statsMeasured != null) row.statsMeasured = statsMeasured;
    }
    return row;
  });
  const report = { runId, total: rows.length, pass: rows.filter(r => r.status === 'PASS').length,
    results: rows };
  writeFileSync(file, JSON.stringify(report, null, 2), { flag: 'wx' });
  return report;
}
