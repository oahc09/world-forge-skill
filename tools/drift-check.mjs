#!/usr/bin/env node
/**
 * drift-check.mjs — document/code drift check for this skill pack.
 * Idea from gokayfem/shader-skills snippet_drift + glsl-studies catalog
 * validation (spec/prior-externalization.md): the knowledge base is
 * managed like code — references cited must exist, counts stated in prose
 * must match the files, orphans must be visible, not silent.
 *
 * Checks (run from anywhere; root = parent of this script's directory):
 *   1. Every `spec/<name>.md` and `scripts/<name>` cited in SKILL.md
 *      (and in spec/*.md) exists on disk.            -> FAIL if not
 *   2. Count consistency: unique cited references vs resolved files;
 *      on-disk spec/scripts not cited anywhere in SKILL.md are
 *      orphans.                                            -> WARN (wire
 *      them into SKILL.md or delete; a new reference is expected to be
 *      orphan until the parent agent adds the pointer)
 *   3. Stated-count drift: "<n>项" claims next to audit-checklist in
 *      SKILL.md vs numbered "## N." headings in audit-checklist.md;
 *      frame-gate thresholds quoted in SKILL.md (0.65 / 8 / 0.50)
 *      present in tools/frame-gate.mjs.            -> FAIL if drift
 *   4. Frontmatter name/description present in SKILL.md.    -> FAIL if not
 *   5. Relative imports in adapters/tests/tools resolve on disk, and
 *      every adapters .js stem appears in catalog/asset-index.md.
 *                                                             -> FAIL if not
 *   7. Trailing-comment code swallow in adapters/tests/tools
 *      (first-draft-gate lint rule, recurred 9x). -> FAIL if found
 *   6. Stale path tokens (functions/, material-library) absent from
 *      SKILL.md/README.md/catalog/*.md (renamed helpers/ +
 *      materials/material-router in 2026-12-16 review).    -> FAIL if present
 *   8. Numeric single-source (2026-12-17): the four sibling specs
 *      (render-systems/lighting-theory/light-and-material/
 *      material-recipes) must not re-copy parameter tables from
 *      spec/color-and-light.md, the sole source for shared lighting
 *      values. A block (blank-line separated) FAILs when it shares
 *      >=2 distinct parameter keys AND >=3 distinctive decimal
 *      values with one color table (>=3 keys), duplicates a color
 *      table data row verbatim, or shares >=3 hex colour codes
 *      with color. The adjudication register (color section 10)
 *      quotes old values and is not a parameter table.
 *      Threshold is 0 hits. A block that legitimately restates
 *      values (historical evidence) may carry an explicit
 *      `drift-exempt: <reason>` marker; exemptions are counted.
 *   9. Package hygiene (2026-12-17): zero image files anywhere in
 *      the pack (evidence images live outside, evidence-archive/);
 *      adapter pairing by class — systems/forms/helpers/presets/
 *      archive .js need a same-stem .md, while detail kernels,
 *      forms/kit (shared kernel) and materials data/router tables
 *      are .js-only by formal rule and must carry a header comment
 *      `// <dir>/<stem> ...`; spec sections whose heading says
 *      输轮 must carry the 反例登记 marker within 4 lines.
 *                                                             -> FAIL if not
 *  10. Count-claim reconciliation (2026-12-17): current-state count
 *      claims in the entry/catalog layer (SKILL.md, README.md,
 *      catalog/*.md, archive/README.md) are re-derived from the
 *      filesystem/index and must match: spec/tools/tests/forms
 *      counts, README spec breakdown addends, detail paired-md
 *      exceptions, material classes (catalog table rows per section
 *      vs nature/built/organic keys vs TILE_METERS keys, and every
 *      "<n>类" claim), asset-index 清单/退役 entries vs adapters/
 *      archive .js sets, SKILL forms enumeration vs forms/ on disk,
 *      presets named in archive/README vs presets/ on disk.
 *      Assertion counts are NOT stored in this layer (they expire;
 *      tests/ pointers only, run to get the number): a stored
 *      单测<n>/<n>断言/单测<n>/<n> claim FAILs, except lines marked
 *      未随包 (historical, test not in pack) or drift-exempt:.
 *      Dated evidence in spec/ and per-asset .md are out of scope.
 *                                                             -> FAIL if not
 *  11. Evidence-ledger section ids unique (2026-12-21): parallel
 *      lines appending to spec/evidence-ledger.md in the same
 *      evening both claimed §43; drift passed because nothing
 *      checked heading ids. "## <n>[a-z]." ids must not repeat
 *      (letter suffix is the collision escape hatch, keeping
 *      later ids and already-reported references stable).
 *                                                             -> FAIL if dup
 *
 * Usage: node drift-check.mjs [--json] [--strict] [--self-test]
 *        (--strict: orphans FAIL; --self-test: check 8+10 negative/
 *         positive controls on synthetic text, no files read)
 * Exit: 0 = no FAIL, 1 = drift found, 2 = IO error.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// Windows-safe path helpers: never split('/') on a filesystem path
// (win32 paths use backslashes; 87 assets false-reported on Windows).
// stemOf/parentOf split on both separators so they are unit-testable
// with win32-style strings on any OS; relPosix normalizes to '/'.
const stemOf = f => basename(String(f).split(/[\\/]/).pop() || '')
  .replace(/\.(js|mjs)$/, '');
const parentOf = f => String(f).split(/[\\/]/).filter(Boolean).slice(-2, -1)[0] || '';
const relPosix = f => relative(root, f).split(sep).join('/');
const json = process.argv.includes('--json');
const strict = process.argv.includes('--strict');
const fails = [], warns = [], notes = [];

let skill;
try { skill = readFileSync(join(root, 'SKILL.md'), 'utf8'); }
catch (e) { console.error(`SKILL.md unreadable: ${e.message}`); process.exit(2); }

const refDir = join(root, 'spec'), scriptDir = join(root, 'tools');
const refsOnDisk = existsSync(refDir) ? readdirSync(refDir).filter(f => f.endsWith('.md')) : [];
const scriptsOnDisk = existsSync(scriptDir) ? readdirSync(scriptDir) : [];

/* 4. frontmatter */
if (!/^---\nname:\s*\S+/m.test(skill) || !/^description:\s*\S+/m.test(skill))
  fails.push('SKILL.md frontmatter missing name/description');

/* 1+2. cited paths exist; orphans */
const citeRe = /(spec\/[\w.-]+\.md|tools\/[\w.-]+)/g;
const citedInSkill = new Set([...skill.matchAll(citeRe)].map(m => m[1]));
const citedAnywhere = new Set(citedInSkill);
for (const f of refsOnDisk) {
  const text = readFileSync(join(refDir, f), 'utf8');
  for (const m of text.matchAll(citeRe)) citedAnywhere.add(m[1]);
}
for (const c of citedAnywhere)
  if (!existsSync(join(root, c))) fails.push(`cited but missing on disk: ${c}`);

const orphanRefs = refsOnDisk.filter(f => !citedInSkill.has(`spec/${f}`));
const orphanScripts = scriptsOnDisk.filter(f => !citedInSkill.has(`tools/${f}`));
for (const f of orphanRefs)
  (strict ? fails : warns).push(`orphan reference not cited in SKILL.md: spec/${f} (add pointer or delete)`);
for (const f of orphanScripts)
  (strict ? fails : warns).push(`orphan script not cited in SKILL.md: tools/${f} (add pointer or delete)`);

notes.push(`references: cited-in-SKILL=${[...citedInSkill].filter(c => c.startsWith('spec/')).length} on-disk=${refsOnDisk.length} orphans=${orphanRefs.length}`);
notes.push(`tools: cited-in-SKILL=${[...citedInSkill].filter(c => c.startsWith('tools/')).length} on-disk=${scriptsOnDisk.length} orphans=${orphanScripts.length}`);

/* 3a. audit-checklist item count vs prose claim */
const CN = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
const scaffoldPath = join(refDir, 'audit-checklist.md');
if (existsSync(scaffoldPath)) {
  const headings = [...readFileSync(scaffoldPath, 'utf8').matchAll(/^## (\d+)\./gm)].length;
  const claim = skill.match(/audit-checklist\.md\s*([一二三四五六七八九十\d]+)项/);
  if (claim) {
    const claimed = CN[claim[1]] ?? parseInt(claim[1], 10);
    if (claimed !== headings)
      fails.push(`count drift: SKILL.md says audit-checklist ${claim[1]}项 but audit-checklist.md has ${headings} numbered sections`);
    else notes.push(`audit-checklist count consistent: ${headings}项`);
  }
}

/* 3b. frame-gate thresholds quoted in SKILL.md exist in the script */
const gatePath = join(scriptDir, 'frame-gate.mjs');
if (existsSync(gatePath)) {
  const gate = readFileSync(gatePath, 'utf8');
  for (const token of ['0.65', '0.50'])
    if (skill.includes(token) && !gate.includes(token))
      fails.push(`threshold drift: SKILL.md quotes ${token} but frame-gate.mjs does not contain it`);
}


/* 5+6. import resolution, asset-index coverage, stale tokens */
function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);
}
const auditUsage = process.argv.includes('--usage');
const imports = new Map();
const codeFiles = [...walk(join(root, 'adapters')),
  ...(auditUsage ? walk(join(root, 'examples')) : []), ...walk(join(root, 'tests')),
  ...walk(join(root, 'tools'))].filter(f => /\.(js|mjs)$/.test(f));
let importCount = 0;
for (const f of codeFiles) {
  const text = readFileSync(f, 'utf8');
  for (const m of text.matchAll(/(?:from\s*|import\s*\(?\s*)['"](\.[^'"]+)['"]/g)) {
    if (auditUsage) {
      const deps = imports.get(relPosix(f)) ?? [];
      deps.push(relPosix(resolve(dirname(f), m[1])));
      imports.set(relPosix(f), deps);
    }
    if (relPosix(f).startsWith('examples/')) continue;
    importCount++;
    if (!existsSync(resolve(dirname(f), m[1])))
      fails.push(`broken relative import: ${relPosix(f)} -> ${m[1]}`);
  }
}
const assetIndexPath = join(root, 'catalog', 'asset-index.md');
if (existsSync(assetIndexPath)) {
  const index = readFileSync(assetIndexPath, 'utf8');
  const stems = walk(join(root, 'adapters')).filter(f => f.endsWith('.js'))
    .map(f => stemOf(f));
  const inIndex = stem => new RegExp(
    '(?<![\\w-])' + stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w-])')
    .test(index);
  const missing = [...new Set(stems)].filter(stem => !inIndex(stem));
  for (const s of missing) fails.push(`asset not in catalog/asset-index.md: ${s}`);
  notes.push(`adapters: js=${stems.length} imports-checked=${importCount} index-missing=${missing.length}`);
}
for (const rel of ['SKILL.md', 'README.md', 'catalog/asset-index.md', 'catalog/material-catalog.md']) {
  const fp = join(root, rel);
  if (!existsSync(fp)) continue;
  const text = readFileSync(fp, 'utf8');
  for (const tok of ['functions/', 'material-library'])
    if (text.includes(tok)) fails.push(`stale path token ${tok} in ${rel}`);
}

/* 7. trailing-comment code swallow (spec/first-draft-protocol.md §4) */
{
  const swallow=/^\s*[A-Za-z_$][\w$]*\s*(?:\+\+|--)|;\s*[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*\s*(?:\([^)]*\)|\+\+|--)\s*;|^\s*\}|;\s*\}/;
  let hits=0;
  for(const f of codeFiles){
    readFileSync(f,'utf8').split('\n').forEach((line,idx)=>{
      const stripped=line.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g,'""');
      const m=stripped.match(/\/\/(.*)$/);if(!m||m[1].includes('lint-ok'))return;
      const before=stripped.slice(0,stripped.indexOf('//')).trim();
      if(before&&swallow.test(m[1])){hits++;
        fails.push(`comment-swallowed code: ${relPosix(f)}:${idx+1}`);}});}
  notes.push(`comment-swallow scan: files=${codeFiles.length} hits=${hits}`);
}

/* 8. numeric single-source: no copied parameter tables from color-and-light */
function colorTables(text) {
  const tables = []; let cur = [], start = 1, inRegister = false;
  text.split('\n').forEach((line, i) => {
    if (/^## .*裁决登记/.test(line)) inRegister = true;
    if (!inRegister && line.trim().startsWith('|')) { if (!cur.length) start = i + 1; cur.push(line); }
    else { if (cur.length >= 3) tables.push({ start, rows: cur }); cur = []; }
  });
  if (cur.length >= 3) tables.push({ start, rows: cur });
  return tables.map(t => {
    const keys = new Set();
    for (const row of t.rows.slice(2)) {
      const cell = row.trim().replace(/^\||\|$/g, '').split('|')[0]
        .replace(/（[^）]*）/g, '').trim();
      for (const k of cell.split(/[/、，]/)) {
        const key = k.trim().replace(/\*/g, '');
        if (key.length >= 2) keys.add(key);
      }
    }
    const values = new Set(t.rows.join(' ').match(/\d+\.\d{2,}/g) || []);
    return { start: t.start, rows: t.rows, keys, values };
  });
}
function findCopies(colorText, targetText) {
  const tables = colorTables(colorText);
  const colorRows = new Set(tables.flatMap(t => t.rows.slice(2)
    .filter(r => /\d/.test(r)).map(r => r.replace(/\s+/g, ''))));
  const colorHex = new Set(colorText.match(/#[0-9a-fA-F]{6}/g) || []);
  const hits = []; let exempt = 0;
  const blocks = []; let cur = [], start = 1;
  targetText.split('\n').forEach((line, i) => {
    if (line.trim()) { if (!cur.length) start = i + 1; cur.push(line); }
    else { if (cur.length) blocks.push({ start, text: cur.join(' ') }); cur = []; }
  });
  if (cur.length) blocks.push({ start, text: cur.join(' ') });
  for (const b of blocks) {
    if (b.text.includes('drift-exempt:')) { exempt++; continue; }
    for (const line of b.text.split(/(?<=\|)\s+(?=\|)/))
      if (line.trim().startsWith('|') && colorRows.has(line.replace(/\s+/g, '')))
        hits.push(`block@${b.start} verbatim color table row`);
    const hex = [...new Set(b.text.match(/#[0-9a-fA-F]{6}/g) || [])]
      .filter(h => colorHex.has(h));
    if (hex.length >= 3) hits.push(`block@${b.start} shares ${hex.length} hex codes with color (${hex.join(' ')})`);
    const vals = new Set(b.text.match(/\d+\.\d{2,}/g) || []);
    for (const t of tables) {
      const kh = [...t.keys].filter(k => b.text.includes(k));
      const vh = [...vals].filter(v => t.values.has(v));
      if (kh.length >= 3 && vh.length >= 3)
        hits.push(`block@${b.start} copies color table@${t.start} (keys ${kh.join('/')} values ${vh.join('/')})`);
    }
  }
  return { hits, exempt };
}

/* 10. count-claim reconciliation: pure cores (self-tested below) */
function parseMaterialCatalog(text) {
  const sections = []; let cur = null;
  for (const line of text.split('\n')) {
    const h = line.match(/^### (\S+) (\d+) 类/);
    if (h) { cur = { name: h[1], claimed: +h[2], keys: [] }; sections.push(cur); continue; }
    if (cur && line.startsWith('|') && !line.startsWith('|类')
      && !line.startsWith('|---'))
      cur.keys.push(line.split('|')[1].trim());
  }
  return sections;
}
function reconcileCounts(claims, actual) {
  const out = [];
  for (const c of claims) {
    if (!(c.label in actual)) out.push(`count claim has no actual: ${c.label} (${c.source})`);
    else if (c.claimed !== actual[c.label])
      out.push(`count drift: ${c.source} claims ${c.label}=${c.claimed} but re-derived=${actual[c.label]}`);
  }
  return out;
}
function findAssertionCounts(text) {
  const pats = [/单测\s*\d+(?!\d|\s*份)/, /\d+\s*断言/,
    /单测[^\n]{0,40}?\d+\/\d+/, /路由验证\s*\d+\/\d+/, /含本件\s*\d+\s*项/];
  const hits = []; let exempt = 0;
  text.split('\n').forEach((line, i) => {
    if (!pats.some(p => p.test(line))) return;
    if (line.includes('未随包') || line.includes('drift-exempt:')) { exempt++; return; }
    hits.push(i + 1);
  });
  return { hits, exempt };
}
function specBreakdown(line) {
  const nums = [...line.matchAll(/(\d+) 份/g)].map(m => +m[1]);
  return nums.length > 1 ? { total: nums[0], addends: nums.slice(1) } : null;
}
function ledgerIndexIds(text) {
  return [...text.matchAll(/^- \*\*§(\d+)([a-z]?)\*\*/gm)]
    .map(m => ({ n: +m[1], suffix: m[2] || '' }));
}
function ledgerGaps(ids, from = 7) {
  const nums = new Set(ids.map(x => x.n));
  const max = Math.max(...nums);
  const gaps = [];
  for (let n = from; n <= max; n++) if (!nums.has(n)) gaps.push(n);
  return { max, gaps };
}
function maxR(text) {
  const ns = [...text.matchAll(/^## R(\d+)\b/gm)].map(m => +m[1]);
  return ns.length ? Math.max(...ns) : 0;
}
function duplicateLedgerIds(text) {
  const ids = [...text.matchAll(/^## (\d+[a-z]?)\./gm)].map(m => m[1]);
  return { ids, dups: [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))] };
}

if (process.argv.includes('--self-test')) {
  const color = ['| 材质类 | 环境强度系数 |', '|---|---|',
    '| 地面/植被 | 0.22–0.24 |', '| 墙面 | 0.36 |', '| 金属 | 0.82–1.30 |',
    '| 玻璃 | 1.25 |', '', '银 #f7f4e8 / 铝 #e8eaea / 金 #ffd891'].join('\n');
  const cases = [
    ['prose copy of env table', '地面/植被 0.22–0.24、墙面 0.36、金属 0.82–1.30、玻璃 1.25。', true],
    ['verbatim table row', '| 墙面 | 0.36 |', true],
    ['hex list copy', '银 #f7f4e8 / 铝 #e8eaea / 金 #ffd891', true],
    ['pointer only', '逐材质 env 标定表见 spec/color-and-light.md §6.2。', false],
    ['unique GI values', '探针 strength 0.55–0.8、ambient 0.12–0.20、墙面 R/B 1.05，地面染色梯度为正。', false],
    ['separator row only', '|---|---|', false],
    ['exempt evidence', 'drift-exempt: 历史实证原文 地面/植被 0.22–0.24、墙面 0.36、玻璃 1.25。', false],
  ];
  let bad = 0;
  for (const [name, text, shouldHit] of cases) {
    const { hits } = findCopies(color, text);
    const ok = (hits.length > 0) === shouldHit;
    if (!ok) bad++;
    console.log(`${ok ? 'ok' : 'BAD'} self-test ${name}: hits=${hits.length} expected=${shouldHit ? '>0' : '0'}`);
  }
  const pathCases = [
    ['win32 stem', stemOf('C:\\pack\\adapters\\threejs\\systems\\foo-bar.js'), 'foo-bar'],
    ['posix stem', stemOf('/pack/adapters/foo.js'), 'foo'],
    ['win32 parent', parentOf('C:\\pack\\detail\\kernels.js'), 'detail'],
    ['posix parent', parentOf('/pack/detail/kernels.js'), 'detail'],
  ];
  for (const [name, got, want] of pathCases) {
    const ok = got === want;
    if (!ok) bad++;
    console.log(`${ok ? 'ok' : 'BAD'} self-test ${name}: ${got} expected=${want}`);
  }

  const countCases = [
    ['count right', reconcileCounts([{ label: 'spec', claimed: 58, source: 'x' }], { spec: 58 }).length, 0],
    ['count wrong caught', reconcileCounts([{ label: 'spec', claimed: 57, source: 'x' }], { spec: 58 }).length, 1],
    ['count no-actual caught', reconcileCounts([{ label: 'nope', claimed: 1, source: 'x' }], {}).length, 1],
    ['material rows short', (() => { const s = parseMaterialCatalog(
      '### 自然 2 类\n|类|x|\n|---|---|\n|sky|天|\n');
      return reconcileCounts([{ label: '自然', claimed: s[0].claimed, source: 'x' }],
        { '自然': s[0].keys.length }).length; })(), 1],
    ['assertion count stored caught', findAssertionCounts('单测215断言').hits.length, 1],
    ['assertion ratio stored caught', findAssertionCounts('单测42/42').hits.length, 1],
    ['assertion pointer ok', findAssertionCounts('单测tests/shadow.test.mjs').hits.length, 0],
    ['assertion not-in-pack exempt', findAssertionCounts('单测143/143(未随包)').hits.length, 0],
    ['tests-file count ok', findAssertionCounts('纯函数核单测 41 份').hits.length, 0],
    ['breakdown sum wrong caught', (() => { const b = specBreakdown('规格层 58 份：原 33 份 + 新增 8 份');
      return reconcileCounts([{ label: 'sum', claimed: b.total, source: 'x' }],
        { sum: b.addends.reduce((a, n) => a + n, 0) }).length; })(), 1],
    ['ledger dup id caught', duplicateLedgerIds('## 43. a\n## 43. b\n## 44. c').dups.length, 1],
    ['ledger suffix ids ok', duplicateLedgerIds('## 43a. a\n## 43b. b\n## 44. c').dups.length, 0],
    ['ledger gap caught', ledgerGaps(ledgerIndexIds('- **§7** a\n- **§9** b')).gaps.length, 1],
    ['ledger suffix continuous ok', ledgerGaps(ledgerIndexIds('- **§7** a\n- **§8** b\n- **§8b** c')).gaps.length, 0],
    ['max R parsed', maxR('## R1 a\n## R63 b\n'), 63],
  ];
  for (const [name, got, want] of countCases) {
    const ok = got === want;
    if (!ok) bad++;
    console.log(`${ok ? 'ok' : 'BAD'} self-test ${name}: ${got} expected=${want}`);
  }
  console.log(bad ? `FAIL drift-check self-test (${bad} bad)` : 'PASS drift-check self-test (check 8 + 10 + path controls)');
  process.exit(bad ? 1 : 0);
}
{
  const colorPath = join(refDir, 'color-and-light.md');
  const siblings = ['render-systems.md', 'lighting-theory.md',
    'light-and-material.md', 'material-recipes.md'];
  if (existsSync(colorPath)) {
    const colorText = readFileSync(colorPath, 'utf8');
    let totalHits = 0, totalExempt = 0;
    for (const f of siblings) {
      const fp = join(refDir, f);
      if (!existsSync(fp)) { fails.push(`single-source sibling missing: spec/${f}`); continue; }
      const { hits, exempt } = findCopies(colorText, readFileSync(fp, 'utf8'));
      totalHits += hits.length; totalExempt += exempt;
      for (const h of hits)
        fails.push(`numeric copy from color-and-light in spec/${f}: ${h} (replace with pointer)`);
    }
    notes.push(`single-source check: siblings=${siblings.length} copy-hits=${totalHits} exempt-blocks=${totalExempt}`);
  } else fails.push('spec/color-and-light.md missing (numeric single source)');
}

/* 9. package hygiene: 0 images, pairing by class, 输轮 marker */
{
  const allFiles = walk(root);
  const images = allFiles.filter(f => /\.(png|jpe?g|gif|webp|svg)$/i.test(f));
  for (const f of images)
    fails.push(`image file in pack (evidence images live outside): ${relPosix(f)}`);
  const jsOnly = f => {
    const rel = relPosix(f);
    return rel.startsWith('adapters/threejs/detail/')
      || rel === 'adapters/threejs/forms/kit.js'
      || /^adapters\/threejs\/materials\/[^/]+\.js$/.test(rel);
  };
  let paired = 0, headerOnly = 0;
  for (const f of allFiles.filter(f => f.endsWith('.js'))) {
    const rel = relPosix(f);
    if (jsOnly(f)) {
      headerOnly++;
      const stem = stemOf(f);
      const dir = parentOf(f);
      const head = readFileSync(f, 'utf8').split('\n', 1)[0];
      if (!head.startsWith(`// ${dir}/${stem}`))
        fails.push(`js-only class missing header '// ${dir}/${stem} ...': ${rel}`);
    } else if (rel.startsWith('adapters/') || rel.startsWith('archive/')) {
      paired++;
      if (!existsSync(f.replace(/\.js$/, '.md')))
        fails.push(`unpaired adapter/archive js (needs same-stem .md): ${rel}`);
    }
  }
  let markers = 0;
  for (const f of refsOnDisk) {
    const lines = readFileSync(join(refDir, f), 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (line.includes('反例登记（输轮·不叠终版·禁默认）')) markers++;
      if (/^#{2,3} .*输轮/.test(line)
        && !lines.slice(i, i + 5).some(l => l.includes('反例登记（输轮·不叠终版·禁默认）')))
        fails.push(`输轮 section without 反例登记 marker: spec/${f}:${i + 1}`);
    });
  }
  notes.push(`hygiene: images=${images.length} paired-js=${paired} js-only-header=${headerOnly} anti-example-markers=${markers}`);
}


/* 10. count-claim reconciliation against filesystem/index */
{
  const read = rel => existsSync(join(root, rel))
    ? readFileSync(join(root, rel), 'utf8') : null;
  const countIn = (dir, re) => existsSync(join(root, dir))
    ? readdirSync(join(root, dir)).filter(f => re.test(f)).length : 0;
  const entryFiles = ['SKILL.md', 'README.md', 'catalog/asset-index.md',
    'catalog/material-catalog.md', 'archive/README.md'];
  const texts = Object.fromEntries(entryFiles.map(f => [f, read(f)]));
  for (const f of entryFiles)
    if (texts[f] === null) fails.push(`count-claim layer file missing: ${f}`);

  const sections = texts['catalog/material-catalog.md']
    ? parseMaterialCatalog(texts['catalog/material-catalog.md']) : [];
  const materialTotal = sections.reduce((a, s) => a + s.keys.length, 0);
  const actual = {
    spec: refsOnDisk.length,
    tools: scriptsOnDisk.filter(f => f.endsWith('.mjs')).length,
    tests: countIn('tests', /\.test\.mjs$/),
    forms: countIn('adapters/threejs/forms', /\.js$/),
    detailPairedMd: countIn('adapters/threejs/detail', /\.md$/),
    material: materialTotal,
  };
  for (const s of sections) actual[`material-${s.name}`] = s.keys.length;

  const claims = [];
  const claim = (label, claimed, source) => {
    if (claimed !== null && claimed !== undefined)
      claims.push({ label, claimed: +claimed, source });
  };
  const grab = (text, re) => text?.match(re)?.[1];
  // README structural counts + spec breakdown
  const readme = texts['README.md'] || '';
  claim('spec', grab(readme, /规格层 (\d+) 份/), 'README.md spec');
  claim('forms', grab(readme, /forms 形体 (\d+) 件/), 'README.md forms');
  claim('tools', grab(readme, /必备门 (\d+) 件/), 'README.md tools');
  claim('tests', grab(readme, /单测 (\d+) 份/), 'README.md tests');
  claim('detailPairedMd', grab(readme, /(\d+) 份为登记例外配对/),
    'README.md detail paired exceptions');
  const bdLine = readme.split('\n').find(l => l.includes('规格层'));
  const bd = bdLine ? specBreakdown(bdLine) : null;
  if (bd) claim('spec', bd.addends.reduce((a, n) => a + n, 0),
    'README.md spec breakdown sum');
  else fails.push('README.md spec breakdown line not parseable');
  // SKILL structural counts
  claim('forms', grab(skill, /forms 共 (\d+) 件/), 'SKILL.md forms');
  claim('tools', grab(skill, /(\d+) 件必备门/), 'SKILL.md tools');
  // every "<n>类" in the layer = material total, or its section
  for (const f of entryFiles) {
    if (!texts[f]) continue;
    for (const m of texts[f].matchAll(/(自然|建筑|有机|扩展)?\s*(\d+)\s*类/g))
      claim(m[1] ? `material-${m[1]}` : 'material', m[2], `${f} 类 claim`);
  }
  // material section headings vs their own table rows
  for (const s of sections)
    claim(`material-${s.name}`, s.claimed, `material-catalog ${s.name} heading`);
  for (const f of reconcileCounts(claims, actual)) fails.push(f);

  // material keys: catalog rows == nature/built/organic/extended keys == TILE_METERS
  const libKeys = {};
  for (const [name, file] of [['自然', 'nature'], ['建筑', 'built'], ['有机', 'organic'], ['扩展', 'extended']]) {
    const src = read(`adapters/threejs/materials/${file}.js`) || '';
    libKeys[name] = [...src.matchAll(/^ {0,2}([a-zA-Z]+): \{\n\s*zh:/gm)].map(m => m[1]);
  }
  const router = read('adapters/threejs/materials/material-router.js') || '';
  const tileBlock = router.match(/TILE_METERS=\{([\s\S]*?)\};/)?.[1] || '';
  const tileKeys = [...tileBlock.matchAll(/([a-zA-Z]+):\[/g)].map(m => m[1]);
  const setDiff = (a, b) => a.filter(x => !b.includes(x));
  for (const s of sections) {
    const lib = libKeys[s.name] || [];
    for (const k of setDiff(s.keys, lib))
      fails.push(`material key in catalog but not in lib: ${s.name}/${k}`);
    for (const k of setDiff(lib, s.keys))
      fails.push(`material key in lib but not in catalog: ${s.name}/${k}`);
  }
  const allKeys = sections.flatMap(s => s.keys);
  for (const k of setDiff(allKeys, tileKeys))
    fails.push(`material key missing TILE_METERS: ${k}`);
  for (const k of setDiff(tileKeys, allKeys))
    fails.push(`TILE_METERS key not in catalog: ${k}`);

  // asset-index entries vs adapters/archive .js sets
  const index = texts['catalog/asset-index.md'] || '';
  const listSec = index.split('## 资产清单')[1]?.split('## 已退役')[0] || '';
  const entries = [...listSec.matchAll(
    /^- ((?:systems|forms|detail|helpers|materials)\/[\w/-]+)/gm)].map(m => m[1]);
  const adapterJs = walk(join(root, 'adapters')).filter(f => f.endsWith('.js'))
    .map(f => relPosix(f).replace(/^adapters\/threejs\//, '').replace(/\.js$/, ''));
  for (const e of setDiff(adapterJs, entries))
    fails.push(`adapter js not in asset-index 清单: ${e}`);
  for (const e of setDiff(entries, adapterJs))
    fails.push(`asset-index 清单 entry has no adapter js: ${e}`);
  if (new Set(entries).size !== entries.length)
    fails.push(`asset-index 清单 duplicate entries: ${entries.length} vs ${new Set(entries).size} unique`);
  const archSec = index.split('## 已退役')[1] || '';
  const archEntries = [...archSec.matchAll(/^- (archive\/[\w/-]+)/gm)].map(m => m[1]);
  const archJs = walk(join(root, 'archive')).filter(f => f.endsWith('.js'))
    .map(f => relPosix(f).replace(/\.js$/, ''));
  for (const e of setDiff(archJs, archEntries))
    fails.push(`archive js not in asset-index 退役 list: ${e}`);
  for (const e of setDiff(archEntries, archJs))
    fails.push(`asset-index 退役 entry has no archive js: ${e}`);

  // SKILL forms enumeration vs forms/ on disk
  const formsLine = skill.split('\n').find(l => l.startsWith('标准形体件')) || '';
  const formsListed = [...formsLine.matchAll(/forms\/([\w-]+)/g)].map(m => m[1]);
  const formsDisk = readdirSync(join(root, 'adapters/threejs/forms'))
    .filter(f => f.endsWith('.js')).map(f => f.replace(/\.js$/, ''));
  for (const e of setDiff(formsDisk, formsListed))
    fails.push(`form on disk not in SKILL enumeration: forms/${e}`);
  for (const e of setDiff(formsListed, formsDisk))
    fails.push(`form in SKILL enumeration not on disk: forms/${e}`);

  // presets named as retained in archive/README vs presets/ on disk
  const archReadme = texts['archive/README.md'] || '';
  const presetClaim = archReadme.match(/仅保留 ([\w-]+) \/ ([\w-]+) 两件/);
  const presetsDisk = existsSync(join(root, 'adapters/threejs/materials/presets'))
    ? readdirSync(join(root, 'adapters/threejs/materials/presets'))
      .filter(f => f.endsWith('.js')).map(f => f.replace(/\.js$/, '')) : [];
  if (!presetClaim) fails.push('archive/README presets-retained claim not parseable');
  else {
    for (const e of setDiff(presetsDisk, [presetClaim[1], presetClaim[2]]))
      fails.push(`preset on disk not named retained in archive/README: ${e}`);
    for (const e of setDiff([presetClaim[1], presetClaim[2]], presetsDisk))
      fails.push(`preset named retained but not on disk: ${e}`);
  }

  // assertion counts are pointer-only in this layer
  let assertExempt = 0;
  for (const f of entryFiles) {
    if (!texts[f]) continue;
    const { hits, exempt } = findAssertionCounts(texts[f]);
    assertExempt += exempt;
    for (const ln of hits)
      fails.push(`stored assertion count in ${f}:${ln} (use tests/ pointer, run for the number)`);
  }
  notes.push(`count-claims: claims=${claims.length} spec=${actual.spec} tools=${actual.tools} tests=${actual.tests} forms=${actual.forms} material=${materialTotal} index-entries=${entries.length}/${adapterJs.length} archive-entries=${archEntries.length}/${archJs.length} assertion-exempt=${assertExempt}`);
}

/* 11. evidence-ledger section ids unique */
{
  const ledgerPath = join(refDir, 'evidence-ledger.md');
  if (!existsSync(ledgerPath)) fails.push('spec/evidence-ledger.md missing');
  else {
    const { ids, dups } = duplicateLedgerIds(readFileSync(ledgerPath, 'utf8'));
    for (const d of dups)
      fails.push(`duplicate evidence-ledger section id §${d} (parallel append collision; suffix one, e.g. §${d}a/§${d}b)`);
    notes.push(`ledger: sections=${ids.length} last=§${ids[ids.length - 1]} dup-ids=${dups.length}`);
  }
}

/* 12. wiring coverage: ledger continuity/title, R range, §8 routing, test-coverage denominator */
{
  const ledger = readFileSync(join(refDir, 'evidence-ledger.md'), 'utf8');
  const ids = ledgerIndexIds(ledger);
  const { max, gaps } = ledgerGaps(ids);
  for (const g of gaps) fails.push(`evidence-ledger index missing §${g} (continuous §7..§${max} required)`);
  const titleMax = +(ledger.match(/截至[^§]*§(\d+)/)?.[1] || 0);
  if (titleMax !== max) fails.push(`evidence-ledger title says §${titleMax} but index max is §${max}`);
  const next = +(ledger.match(/下一节 §(\d+)/)?.[1] || 0);
  if (next !== max + 1) fails.push(`evidence-ledger next-section says §${next} but index max §${max} implies §${max + 1}`);
  const routing = readFileSync(join(refDir, 'routing-index.md'), 'utf8');
  const rClaim = +(routing.match(/R1–R(\d+)/)?.[1] || 0);
  const rMax = maxR(readFileSync(join(refDir, 'detail-polish.md'), 'utf8'));
  if (rClaim !== rMax) fails.push(`routing-index claims R1-R${rClaim} but detail-polish max is R${rMax}`);
  const sec8 = routing.split('## 反模式')[0];
  const mech = refsOnDisk.filter(f => f.endsWith('-mechanisms.md'));
  const unrouted = mech.filter(f => !sec8.includes(`spec/${f}`));
  for (const f of unrouted) fails.push(`mechanisms spec not in routing-index §8: spec/${f} (add a 题材 routing row)`);
  const tc = readFileSync(join(root, 'catalog', 'test-coverage.md'), 'utf8');
  const tcDenom = +(tc.match(/分母 (\d+) 件/)?.[1] || 0);
  const adapterCount = walk(join(root, 'adapters')).filter(f => f.endsWith('.js')).length;
  if (tcDenom !== adapterCount)
    fails.push(`test-coverage latest denominator ${tcDenom} != adapters js ${adapterCount} (re-derive)`);
  notes.push(`wiring: ledger-index=§7..§${max} gaps=${gaps.length} title=§${titleMax} next=§${next} R=${rMax} routing-mechanisms=${mech.length - unrouted.length}/${mech.length} test-coverage=${tcDenom}/${adapterCount}`);
}

// --usage 只报告维护线索，不把按需加载的库认作死代码。
let audit;
if (auditUsage) {
  const { usageAudit, overlapAudit } = await import('../adapters/threejs/detail/skill-eval.js');
  const files = codeFiles.map(relPosix);
  const under = dir => files.filter(f => f.startsWith(dir + '/'));
  const usage = usageAudit(under('adapters').filter(f => f.endsWith('.js')), imports, {
    examples: under('examples'), tools: under('tools'), tests: under('tests')
  });
  const overlap = overlapAudit(refsOnDisk.map(id => ({
    id, text: readFileSync(join(refDir, id), 'utf8'),
    routed: citedInSkill.has('spec/' + id)
  })));
  audit = { usage, overlap };
  notes.push(`static reach: examples=${usage.example} tools=${usage.tool} both=${usage.both} tests-only=${usage.testsOnly} unreached=${usage.unreached} total=${usage.total}`);
  notes.push(overlap.verdict);
}

const verdict = fails.length ? 'FAIL' : warns.length ? 'WARN' : 'PASS';
if (json) console.log(JSON.stringify({ verdict, fails, warns, notes, audit }, null, 2));
else {
  console.log(`${verdict} drift-check (${root})`);
  for (const n of notes) console.log(`  note: ${n}`);
  for (const w of warns) console.log(`  WARN: ${w}`);
  for (const f of fails) console.log(`  FAIL: ${f}`);
}
process.exit(fails.length ? 1 : 0);
