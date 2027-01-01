#!/usr/bin/env node
// verify.mjs 验证通路单测: 子命令 + 绕过尝试必被抓.
// 跑法: node tests/verify.test.mjs (零依赖, spawn exact CLI)
import {start,update,report,launch,auditHost,taskTrace} from '../adapters/trace.mjs';
import { png } from './png-fixture.mjs';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

// 最小 PNG 编码器 (RGB8) + 多色块图: frame/pixel 可过, edgeShare 实测高
const CRC_T = (() => { const t = [];
  for (let n = 0; n < 256; n++) { let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0; } return t; })();
const crc32 = buf => { let c = 0xffffffff;
  for (const b of buf) c = CRC_T[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0; };
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function checkerPng(w = 320, h = 200) {
  const pal = [[200, 60, 40], [60, 140, 90], [70, 110, 190],
    [210, 180, 90], [140, 140, 140], [90, 70, 160]];
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // 背景区 (左+上) 与主体块分离, subjectShare 落入 pixel 带内
    const c = (x < 110 || y < 45) ? [100, 110, 120]
      : pal[((x >> 3) + (y >> 3) * 3) % pal.length];
    const o = y * (1 + w * 3) + 1 + x * 3;
    raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2];
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0))]);
}

// 主体块图 (separation declared 好样本) + 纯色伪装图
function sepPng(camo = false, formLayers = false) {
  const w = 320, h = 240;
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const inBox = !camo && x >= 96 && x < 224 && y >= 60 && y < 180;
    const ring = ((x >> 3) + (y >> 3)) % 2 ? 1 : 0.72;
    const c = inBox
      ? [Math.round(215 * ring), Math.round(70 * ring), Math.round(45 * ring)]
      : formLayers && y < 40 ? [165, 190, 215]
      : formLayers && y >= 200 ? [30, 45, 60]
      : [80, 115, 145];
    const o = y * (1 + w * 3) + 1 + x * 3;
    raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2];
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0))]);
}

const verify = join(dirname(fileURLToPath(import.meta.url)),
  '..', 'tools', 'verify.mjs');
const dir = mkdtempSync(join(tmpdir(), 'wf-verify-'));
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, extra); }
};
function run(...args) {
  const r = spawnSync(process.execPath, [verify, ...args],
    { encoding: 'utf8', timeout: 180000 });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* md mode */ }
  return { code: r.status, out: r.stdout + r.stderr, json };
}
function write(name, content) {
  const p = join(dir, name);
  writeFileSync(p, content);
  return p;
}

try {
  // 负对照自检: 坏样本全被抓
  let r = run('self-test', '--json');
  ok('self-test 全过', r.code === 0 && r.json?.pass === r.json?.total,
    r.out.slice(-300));

  // declare: 齐全 PASS, 缺必填 FAIL
  const good = write('declare.md', [
    '# Declare', '主角色 **c8281c** 朱红; bbox 宽带 0.06–0.22, share 0.008–0.045',
    'meanLstar 0.42–0.62; 中带 ≥0.34; 暗带 ≤0.38; 中性 0.15–0.45;',
    'hiSat 0.005–0.08; 平涂 ≤0.52。ambient 0.32–0.45 wall 档。',
    '预算 desktop 三角≤1.5M/draw≤300。',
  ].join('\n'));
  r = run('declare', good, '--json');
  ok('declare 齐全 ok', r.code === 0 && r.json?.ok === true &&
    r.json?.heroColor === 'c8281c', r.out.slice(-300));
  const bad = write('declare-bad.md', '# declare\n只有形容词, 没有靶。');
  r = run('declare', bad, '--json');
  ok('declare 缺必填 FAIL', r.code === 1 && r.json?.ok === false &&
    r.json.missing.length >= 3, r.out.slice(-300));
  const goodJson = write('declare.json', JSON.stringify({
    heroColor: 'c8281c', heroWidth: [0.06, 0.22], budgetTier: 'desktop',
    targets: { meanLstar: [0.42, 0.62], neutral: [0.15, 0.45], hiSat: [0.005, 0.08] },
    ambient: [0.32, 0.45],
  }));
  r = run('declare', goodJson, '--json');
  ok('declare.json 结构化 ok', r.code === 0 && r.json?.ok === true, r.out.slice(-200));

  // stats: 自报识别, 实测来源放行
  const selfStats = write('stats.json',
    JSON.stringify({ tier: 'desktop', tris: 100, drawCalls: 10 }));
  r = run('stats', selfStats, '--json');
  ok('stats 自报标记', r.json?.kind === 'self-reported', r.out.slice(-200));
  const measStats = write('stats2.json', JSON.stringify({
    tier: 'desktop', tris: 100, drawCalls: 10,
    provenance: { kind: 'measured', method: 'renderer.info',
      evidence: 'runs/2026-01-01/report.json#statsMeasured' },
  }));
  r = run('stats', measStats, '--json');
  ok('stats 实测来源+证据绑定', r.code === 0 && r.json?.kind === 'measured',
    r.out.slice(-200));
  // P0-2 回归: 子串伪实测 + 负数必须拒绝
  const fakeStats = write('stats-fake.json', JSON.stringify({
    tier: 'desktop', tris: -1, drawCalls: -3, provenance: 'not measured' }));
  r = run('stats', fakeStats, '--json');
  ok('stats not-measured 子串+负数拒绝 (P0-2)',
    r.code === 1 && r.json?.kind === 'invalid' && r.json?.ok === false,
    r.out.slice(-300));
  const noEvStats = write('stats-noev.json', JSON.stringify({
    tier: 'desktop', tris: 100, drawCalls: 10,
    provenance: 'renderer.info measured via shot harness' }));
  r = run('stats', noEvStats, '--json');
  ok('stats 声明实测无证据未验证',
    r.json?.kind === 'measured-declared-no-evidence', r.out.slice(-200));
  const strStats = write('stats-str.json', JSON.stringify({
    tier: 'turbo', tris: '100', drawCalls: null }));
  r = run('stats', strStats, '--json');
  ok('stats tier/类型错拒绝', r.code === 1 && r.json?.ok === false,
    r.out.slice(-200));

  for (const tier of ['mobile-low', 'mobile-mid', 'mobile']) {
    const input = write(tier + '.json', JSON.stringify({ tier, tris: 12, drawCalls: 1 }));
    ok('stats accepts ' + tier, run('stats', input, '--json').code === 0);
    const decl = write(tier + '.md', '# Declare\n主角色 **c8281c**\n预算 ' + tier +
      ' 三角≤1.5M/draw≤300。meanLstar 0.42–0.62; 中带 ≥0.34; 暗带 ≤0.38;');
    ok('declare parses ' + tier, run('declare', decl, '--json').json?.budgetTier === tier);
  }
  // binding: 图码哈希指纹稳定
  const entry = write('index.html', '<html>scene</html>');
  const shot = write('shot.png', png(320, 200, (x, y) =>
    [40 + x % 180, 45 + y % 170, 60 + (x + y) % 140]));
  r = run('binding', entry, shot, '--query', 'v=over', '--json');
  ok('binding 指纹', r.code === 0 && !!r.json?.fingerprint &&
    !!r.json?.entrySha256 && !!r.json?.shotSha256, r.out.slice(-200));

  const bound = r.json;
  // 绕过尝试: 跳层不声明理由 -> 拒跑 exit2
  r = run('--level', 'smoke', '--skip', 'L2');
  ok('跳层无理由拒跑', r.code === 2, r.out.slice(-200));
  // 跳层声明 -> PARTIAL 不冒充 PASS (跳 L0/L2 只跑 L1 负对照)
  const outDir = join(dir, 'out');
  r = run('--level', 'standard', '--skip', 'L0,L2,L3',
    '--skip-reason', '单测绕过尝试', '--out', outDir);
  ok('跳层声明降 PARTIAL', r.code === 1 && /PARTIAL/.test(r.out),
    r.out.slice(-400));
  // 坏 level -> 用法错误
  r = run('--level', 'turbo');
  ok('坏 level 拒跑', r.code === 2, r.out.slice(-200));
  r = run('--level', 'smoke', '--set', 'nope');
  ok('坏 set 拒跑', r.code === 2, r.out.slice(-200));
  r = run('--level', 'smoke', '--limit', '0');
  ok('limit=0 拒跑', r.code === 2, r.out.slice(-200));
  r = run('--level', 'smoke', '--skip', 'L9', '--skip-reason', 'x');
  ok('坏 skip 层拒跑', r.code === 2, r.out.slice(-200));

  const lib = join(dir, 'cases');
  mkdirSync(join(lib, 'runs', 'old'), { recursive: true });
  write('cases/registry.json', JSON.stringify({
    cases: [{ id: 'one', entry: 'index.html', status: 'rerunnable' }], sets: { smoke: ['one'] },
  }));
  const row = { id: 'one', status: 'PASS', binding: bound,
    statsMeasured: { tier: 'desktop', tris: 100, drawCalls: 10 } };
  const old = { runId: 'old', pass: 1, total: 1, results: [row] };
  write('cases/runs/old/report.json', JSON.stringify(old));
  function probe(script, ...args) {
    write('cases/rerun.mjs', script);
    const result = run('--case-lib', lib, '--skip', 'L0,L1,L3', '--skip-reason', 'fixture',
      '--out', join(dir, 'probe'), '--query', 'v=over', '--json', ...args);
    return result.json?.items.find(i => i.layer === 'L2')?.status;
  }
  const emit = (change = '') => [
    "import { writeFileSync } from 'node:fs';",
    'const r = ' + JSON.stringify(old) + ';',
    'r.runId = process.env.WORLDFORGE_RUN_ID;',
    change,
    'writeFileSync(process.env.WORLDFORGE_REPORT_PATH, JSON.stringify(r));',
  ].join('\n');
  ok('stale report + exit 1', probe('process.exit(1)') === 'FAIL');
  ok('exit 0 without report', probe('') === 'UNVERIFIED');
  ok('empty selection', probe('', '--case', 'missing', '--dry-run') === 'FAIL');
  ok('dry run is not a rerun', probe('', '--dry-run') === 'UNVERIFIED');
  ok('wrong run', probe(emit("r.runId = 'old';")) === 'FAIL');
  ok('wrong case', probe(emit("r.results[0].id = 'other';")) === 'FAIL');
  ok('missing evidence', probe(emit('delete r.results[0].binding;')) === 'UNVERIFIED');
  ok('current evidence', probe(emit()) === 'PASS');
  // Real report writer, imported by a separate process from the URL supplied by verify.
  const adapted = (status, extra = {}) => [
    'const { writeRerunReport } = await import(process.env.WORLDFORGE_PROTOCOL_URL);',
    'writeRerunReport([' + JSON.stringify({ id: 'one', status, entry, shot,
      params: bound.params, statsMeasured: row.statsMeasured, ...extra }) + ']);',
  ].join('\n');
  ok('protocol cached', probe(adapted('CACHED', { cacheSource: 'old', binding: bound })) === 'PASS');
  ok('protocol cache refused', probe(adapted('CACHED', { cacheSource: 'old', binding: bound }),
    '--no-cache') === 'UNVERIFIED');
  ok('protocol blocked', probe(adapted('BLOCKED')) === 'BLOCKED');
  ok('protocol check', probe(adapted('CHECK')) === 'UNVERIFIED');
  ok('protocol fresh', probe(adapted('PASS')) === 'PASS');
  const integration = stats => run('--level', 'standard', '--case-lib', lib,
    '--skip', 'L0,L3', '--skip-reason', 'fixture', '--stats', stats,
    '--query', 'v=over', '--out', join(dir, 'probe'), '--json').json.items;
  const legacy = write('legacy.json', JSON.stringify({ ...row.statsMeasured,
    provenance: 'renderer.info measured by rerun harness' }));
  ok('legacy evidence matched', integration(legacy).some(i => i.name === 'stats-provenance' && i.status === 'PASS'));
  const mismatch = write('different.json', JSON.stringify({ ...row.statsMeasured,
    tris: 99, provenance: 'renderer.info', evidence: 'declared-only' }));
  ok('declared evidence cannot override actual stats', integration(mismatch)
    .some(i => i.name === 'stats-provenance' && i.status === 'UNVERIFIED'));
  const items = integration(measStats);
  ok('stats matched to rerun', items.some(i => i.name === 'stats-provenance' && i.status === 'PASS'));
  ok('missing baseline', items.some(i => i.name.startsWith('baseline-gates') && i.status === 'UNVERIFIED'));
  const fake = write('fake.json', JSON.stringify({ ...row.statsMeasured, provenance: 'not measured' }));
  ok('not measured', integration(fake).some(i => i.name === 'stats-provenance' && i.status === 'UNVERIFIED'));
  const black = write('black.png', png(320, 200, () => [0, 0, 0]));
  const invalidShot = run('binding', entry, black, '--query', 'v=over', '--json').json;
  ok('black shot with correct hash', probe(emit('r.results[0].binding = ' +
    JSON.stringify(invalidShot) + ';')) === 'FAIL');
  write('index.html', 'changed');
  ok('protocol stale cache', probe(adapted('CACHED', { cacheSource: 'old', binding: bound })) === 'FAIL');
  ok('modified entry', probe(emit()) === 'FAIL');

  const historyLib = join(dir, 'history-lib');
  mkdirSync(historyLib);
  const hist = (id, title, arm, score, set = 'heldout') =>
    ({ id, title, arm, score, set, top: 'sample', status: 'rerunnable' });
  writeFileSync(join(historyLib, 'registry.json'), JSON.stringify({
    sets: { smoke: ['incomplete'] },
    cases: [
      hist('incomplete', 'first', 'skill', 3),
      hist('other-bare', 'second', 'bare', 2.5),
      hist('other-skill', 'second', 'skill', 4),
      hist('cross-set', 'second', 'bare', 4.8, 'versus'),
    ],
  }));
  const historyArgs = ['--level', 'standard', '--case-lib', historyLib,
    '--skip', 'L0,L1,L2', '--skip-reason', '只验证历史评分', '--out', join(dir, 'out-history'), '--json'];
  r = run(...historyArgs, '--set', 'heldout', '--case', 'incomplete');
  ok('单题缺配对时不会借用别题历史评分',
    r.json?.items.some(item => item.name === 'independent-review' && item.status === 'UNVERIFIED'),
    r.out.slice(-800));
  r = run(...historyArgs, '--set', 'heldout', '--case', 'other-skill');
  const historic = r.json?.items.find(item => item.name === 'historical-paired-scores');
  ok('单题只取同集合另一臂并列出案例 ID', historic?.status === 'PASS'
    && historic?.value.delta === 1.5 && historic?.value.pairIds[0].bare === 'other-bare',
    r.out.slice(-800));
  r = run(...historyArgs, '--set', 'smoke');
  ok('smoke 集也以实际选定题为范围',
    r.json?.items.some(item => item.name === 'independent-review' && item.status === 'UNVERIFIED'),
    r.out.slice(-800));
  r = run(...historyArgs, '--set', 'heldout', '--limit', '1');
  ok('历史评分按 limit 截断选题',
    r.json?.items.some(item => item.name === 'independent-review' && item.status === 'UNVERIFIED'),
    r.out.slice(-800));
  const scores = write('reviewed-scores.json', JSON.stringify({ candidates: [
    { id: 'A', reviews: [4, 3.8].map((score, i) => ({
      id: `j${i + 1}`, role: 'independent', blind: true,
      scores: { hook: score, composition: score, light: score, material: score, motion: score },
    })) },
  ] }));
  r = run(...historyArgs, '--scores', scores);
  const scorerGate = r.json?.items.find(item => item.name === 'candidates-scorer-gate');
  ok('L3 JSON 报告保留逐候选评审 ID 与分歧', scorerGate?.status === 'PASS'
    && scorerGate?.value.winner.reviewers.join() === 'j1,j2'
    && scorerGate?.value.winner.disagreement.weighted === 0.2, r.out.slice(-800));
  // density-gate 进 verify: 子命令三态 (稀疏 FAIL/缺指标 PARTIAL/正常 PASS)
  const densGood = { parts: [{ name: 'hero', tier: 'hero', parts: 38,
      smallParts: 18, budgetParts: 40, budgetSmall: 20 }],
    edgeShare: 0.09, gradientRatio: 2.1, tris: 500000,
    trisCap: 1500000, seamRatio: 0.005 };
  const densSparse = { ...densGood, edgeShare: 0.01,
    parts: [{ name: 'hero', tier: 'hero', parts: 3, smallParts: 1,
      budgetParts: 40, budgetSmall: 20 }] };
  r = run('density', write('dens-good.json', JSON.stringify(densGood)), '--json');
  ok('density 正常指标 PASS 不误杀',
    r.code === 0 && r.json?.verdict === 'PASS', r.out.slice(-300));
  r = run('density', write('dens-sparse.json', JSON.stringify(densSparse)), '--json');
  ok('density 稀疏样本 FAIL',
    r.code === 1 && r.json?.verdict === 'FAIL', r.out.slice(-300));
  r = run('density', write('dens-empty.json', '{}'), '--json');
  ok('density 缺指标 PARTIAL 不 PASS',
    r.code === 1 && r.json?.verdict === 'PARTIAL' && r.json?.skips === 5,
    r.out.slice(-300));

  // --density 显式必跑 + 人工声明不完整 UNVERIFIED (同跑)
  const skipL013 = ['--level', 'standard', '--skip', 'L0,L2,L3',
    '--skip-reason', '单测'];
  r = run(...skipL013, '--density', join(dir, 'dens-sparse.json'),
    '--manual', write('manual-empty.json', '{}'),
    '--out', join(dir, 'out-dens-sparse'));
  ok('--density 稀疏显式 FAIL',
    /density-gate:explicit \| FAIL/.test(r.out), r.out.slice(-800));
  ok('人工声明不完整 UNVERIFIED 不默认 PASS',
    /manual:visual-review \| UNVERIFIED/.test(r.out), r.out.slice(-800));
  r = run(...skipL013, '--density', join(dir, 'dens-empty.json'),
    '--out', join(dir, 'out-dens-empty'));
  ok('--density 缺指标显式 UNVERIFIED/PARTIAL',
    /density-gate:explicit \| UNVERIFIED/.test(r.out)
      && /缺指标 PARTIAL/.test(r.out), r.out.slice(-800));
  ok('standard 无 --manual 人工项占位 UNVERIFIED',
    /manual:visual-review \| UNVERIFIED/.test(r.out), r.out.slice(-800));

  // 新场景帧门束: --shot frame/pixel/form + --lint + --entry 绑定
  // + --density 正常 PASS + --manual 完整 PASS (同跑不误杀)
  const shotPng = write('scene.png', checkerPng());
  const entryHtml = write('scene.html', '<html>scene</html>');
  const lintGood = write('scene.js',
    'const m = new THREE.MeshStandardMaterial({});\n');
  const manualGood = write('manual-good.json', JSON.stringify({
    reviewer: 'reviewer-1', frames: [shotPng],
    checks: { eyeball: 'pass', silhouette: 'pass',
      composition: 'pass', legibility: 'pass' } }));
  r = run(...skipL013, '--declare', good, '--density',
    join(dir, 'dens-good.json'), '--lint', lintGood, '--shot', shotPng,
    '--entry', entryHtml, '--manual', manualGood,
    '--out', join(dir, 'out-scene'));
  ok('独立验图未提供入口只补录', /trace-integrity \| UNVERIFIED/.test(r.out)
    && report(join(dir,'out-scene','.world-forge')).runs[0].source==='verify-backfill');
  ok('--shot frame/pixel 门 PASS',
    /frame-gate:shot \| PASS/.test(r.out)
      && /pixel-assert:shot \| PASS/.test(r.out), r.out.slice(-1200));
  ok('--lint 显式 PASS + 图码绑定 PASS',
    /lint:explicit \| PASS/.test(r.out)
      && /binding:shot \| PASS/.test(r.out), r.out.slice(-1200));
  ok('--density 正常显式 PASS + 人工声明完整 PASS',
    /density-gate:explicit \| PASS/.test(r.out)
      && /manual:visual-review \| PASS/.test(r.out), r.out.slice(-1200));

  const lightDeclare = lighting4 => write('lighting.json', JSON.stringify({
    heroColor: 'c8281c', heroWidth: [0.06, 0.22], budgetTier: 'desktop',
    targets: { meanLstar: [0.42, 0.62], neutral: [0.15, 0.45], hiSat: [0.005, 0.08] },
    lighting4,
  }));
  const frameWith = lighting4 => run(...skipL013, '--shot', shotPng,
    '--declare', lightDeclare(lighting4), '--json', '--out', join(dir, 'out-light'))
    .json?.items.find(i => i.name === 'frame-gate:shot');
  const groundRoi = [0, 0.6, 0.3, 1];
  const lit = frameWith({ sceneClass: 'night', groundRoi, expectReflection: true,
    contacts: [{ box: [0.1, 0.2, 0.3, 0.6], groundY: 0.6, shadow: true }] });
  ok('lighting4 夜景、反光、接触影按声明实测',
    ['lighting-midtone', 'detail-flat', 'ground-reflection', 'contact-shadow']
      .every(name => lit?.value?.lint.some(row => row.name === name)), lit?.detail);
  const day = frameWith({ sceneClass: 'day', groundRoi });
  ok('day 不套亮景阈值，未要求反光仅报量',
    day?.value?.lint.length === 1 && /ground-reflection=METRICS/.test(day.detail), day?.detail);
  r = run('declare', lightDeclare({ sceneClass: 'dusk', groundRoi: [0, 0, 0, 1],
    expectReflection: true, contacts: [{ box: groundRoi, groundY: '0.6' }] }), '--json');
  ok('lighting4 非法声明逐项 FAIL', r.code === 1 &&
    ['sceneClass', 'groundRoi', 'expectReflection', 'contacts'].every(k =>
      r.json?.missing.some(m => m.startsWith('lighting4.' + k))), r.out.slice(-500));

  // 基线逐题 density 分母: registry densityMetrics 全/稀疏/缺失三题
  const lib2 = join(dir, 'case-lib2');
  mkdirSync(join(lib2, 'runs'), { recursive: true });
  for (const id of ['good', 'sparse', 'missing']) {
    writeFileSync(join(dir, `entry-${id}.html`), '<html>x</html>');
    writeFileSync(join(dir, `base-${id}.png`), checkerPng());
  }
  writeFileSync(join(lib2, 'registry.json'), JSON.stringify({
    sets: { smoke: ['case-good', 'case-sparse', 'case-missing'] },
    cases: [
      { id: 'case-good', set: 'smoke', status: 'rerunnable',
        entry: 'entry-good.html', baselineShot: 'base-good.png',
        densityMetrics: densGood, subjectBox: [0.35, 0.25, 0.95, 0.95] },
      { id: 'case-sparse', set: 'smoke', status: 'rerunnable',
        entry: 'entry-sparse.html', baselineShot: 'base-sparse.png',
        densityMetrics: densSparse },
      { id: 'case-missing', set: 'smoke', status: 'rerunnable',
        entry: 'entry-missing.html', baselineShot: 'base-missing.png' },
    ] }));
  r = run('--level', 'standard', '--set', 'smoke', '--case-lib', lib2,
    '--skip', 'L0,L2,L3', '--skip-reason', '单测',
    '--out', join(dir, 'out-dens-base'));
  ok('基线 separation 分母: 预期3/无声明框2 不缩分母',
    /separation-gates:smoke \| (FAIL|UNVERIFIED|WARN)/.test(r.out)
      && /预期 3 题, declared 框实查 \d 题, 无声明框 PARTIAL 2 题/.test(r.out),
    r.out.slice(-1200));
  ok('基线 density 稀疏题 FAIL 且分母三开报',
    /density-gates:smoke \| FAIL/.test(r.out)
      && /预期 3 题, 全指标实查 1 题/.test(r.out)
      && /无声明指标仅 edgeShare 实测 PARTIAL 1 题/.test(r.out)
      && /density FAIL 1 题/.test(r.out), r.out.slice(-1200));
  // declare 预算 × stats 交叉核 (Autonomous8 T3 超支仍交付负对照)
  const declareBudget = write('declare-budget.md', [
    '# Declare', '主角色 **c8281c**; bbox 宽带 0.06–0.22',
    'meanLstar 0.42–0.62; 中带 ≥0.34; 暗带 ≤0.38; 中性 0.15–0.45;',
    'hiSat 0.005–0.08; 平涂 ≤0.52。ambient 0.32–0.45。',
    '预算 desktop 三角≤0.6M/draw≤300。',
  ].join('\n'));
  const statsOver = write('stats-over.json', JSON.stringify({
    tier: 'desktop', tris: 1737486, drawCalls: 604,
    provenance: 'self-reported' }));
  r = run(...skipL013, '--declare', declareBudget, '--stats', statsOver,
    '--out', join(dir, 'out-budget-over'));
  ok('declare 预算超支交叉核 FAIL',
    /declare-budget-cross \| FAIL/.test(r.out)
      && /超支禁交付/.test(r.out), r.out.slice(-1200));
  const statsOk = write('stats-ok.json', JSON.stringify({
    tier: 'desktop', tris: 500000, drawCalls: 120,
    provenance: 'self-reported' }));
  r = run(...skipL013, '--declare', declareBudget, '--stats', statsOk,
    '--out', join(dir, 'out-budget-ok'));
  ok('declare 预算内交叉核 PASS',
    /declare-budget-cross \| PASS/.test(r.out), r.out.slice(-1200));
  // separation 进 verify: declared 真判 / 无框 PARTIAL / 坏框 FAIL
  const sepGood = write('sep-good.png', sepPng());
  const sepCamo = write('sep-camo.png', sepPng(true));
  const sepBox = '0.3,0.25,0.7,0.75';
  r = run('separation', sepGood, '--subject', sepBox, '--json');
  ok('separation declared 好图 PASS',
    r.code === 0 && r.json?.verdict === 'PASS' && r.json?.source === '--subject',
    r.out.slice(-300));
  r = run('separation', sepCamo, '--subject', sepBox, '--json');
  ok('separation declared 同色伪装 FAIL (负对照)',
    r.code === 1 && r.json?.verdict === 'FAIL', r.out.slice(-300));
  r = run('separation', sepGood, '--json');
  ok('separation 无框 PARTIAL 不假 PASS',
    r.code === 1 && r.json?.verdict === 'PARTIAL', r.out.slice(-300));
  const declareBox = write('declare-box.json', JSON.stringify({
    heroColor: 'c8281c', budgetTier: 'desktop',
    subjectBox: [0.3, 0.25, 0.7, 0.75],
    targets: { meanLstar: [0.42, 0.62], neutral: [0.15, 0.45],
      hiSat: [0.005, 0.08] }, ambient: [0.32, 0.45] }));
  r = run('separation', sepGood, '--declare', declareBox, '--json');
  ok('separation 框来源 declare subjectBox',
    r.code === 0 && r.json?.verdict === 'PASS' && r.json?.source === 'declare',
    r.out.slice(-300));
  r = run('separation', sepGood, '--subject', '0.9,0.9,0.1,0.1', '--json');
  ok('separation 坏框 FAIL 不降级无框',
    r.code === 1 && r.json?.verdict === 'FAIL', r.out.slice(-300));
  const declareBadBox = write('declare-badbox.json', JSON.stringify({
    heroColor: 'c8281c', budgetTier: 'desktop', subjectBox: [2, 0, 3, 1],
    targets: { meanLstar: [0.42, 0.62], neutral: [0.15, 0.45],
      hiSat: [0.005, 0.08] } }));
  r = run('declare', declareBadBox, '--json');
  ok('declare subjectBox 非法 FAIL',
    r.code === 1 && r.json?.ok === false
      && r.json.missing.some(m => m.startsWith('subjectBox-invalid')),
    r.out.slice(-300));
  // --shot 门束: 有框 PASS / 伪装 FAIL / 无框 UNVERIFIED / 豁免 WARN
  r = run(...skipL013, '--shot', sepGood, '--subject', sepBox,
    '--out', join(dir, 'out-sep-good'));
  ok('--shot+--subject separation PASS',
    /separation-gate:shot \| PASS/.test(r.out), r.out.slice(-1200));
  const boxedDeclare = write('declare-form-box.json', JSON.stringify({
    heroColor: 'c8281c', budgetTier: 'desktop', heroWidth: [0.35, 0.45],
    subjectBox: sepBox.split(',').map(Number), foregroundOk: '合成图底部为单色背景',
    targets: { meanLstar: [0.42, 0.62], neutral: [0.15, 0.45], hiSat: [0.005, 0.08] },
  }));
  const formBoxShot = write('form-box.png', sepPng(false, true));
  r = run(...skipL013, '--shot', formBoxShot, '--declare', boxedDeclare, '--form-hero-box',
    '--out', join(dir, 'out-form-box'), '--json');
  ok('verify 形体与分离门共用声明框',
    r.json?.items.some(i => i.name === 'form-gate:shot' && i.status === 'PASS'
      && i.detail.includes('declared-box (declare)'))
    && r.json?.items.some(i => i.name === 'separation-gate:shot' && i.status === 'PASS'),
    r.json?.items.filter(i => i.name === 'form-gate:shot').map(i => i.detail).join() ?? r.out.slice(-1200));
  r = run(...skipL013, '--shot', sepCamo, '--subject', sepBox,
    '--out', join(dir, 'out-sep-camo'));
  ok('--shot 伪装 separation FAIL',
    /separation-gate:shot \| FAIL/.test(r.out), r.out.slice(-1200));
  r = run(...skipL013, '--shot', sepGood,
    '--out', join(dir, 'out-sep-nobox'));
  ok('--shot 无框 separation UNVERIFIED/PARTIAL',
    /separation-gate:shot \| UNVERIFIED/.test(r.out)
      && /无 declared 主体框 PARTIAL/.test(r.out), r.out.slice(-1200));
  r = run(...skipL013, '--shot', sepGood, '--subject-waive', '无主体场景',
    '--out', join(dir, 'out-sep-waive'));
  ok('--subject-waive separation WARN 不计 PASS',
    /separation-gate:shot \| WARN/.test(r.out), r.out.slice(-1200));
  r = run(...skipL013, '--subject', sepBox,
    '--out', join(dir, 'out-sep-noshot'));
  ok('--subject 无 --shot BLOCKED 不静默丢弃',
    /separation-gate:explicit \| BLOCKED/.test(r.out), r.out.slice(-1200));

  // 入选双齐门 ledger (validation §14): 双齐 PASS, 重构/缺演示/
  // 日期出窗未核实/Lite 效果/外部输入未声明降级 FAIL, 缺口 PARTIAL
  const ledgerCase = (id, over = {}) => ({
    id, title: 't', author: 'a', sourceUrl: 'https://example.invalid/p',
    attributionEvidence: 'author original post',
    promptKind: 'verbatim', promptText: 'make a scene',
    promptEvidence: 'original post full prompt',
    demoKind: 'video', demoRef: 'https://example.invalid/v',
    publishedDate: '2026-12-12', dateVerified: true,
    dateSource: 'original-post', domain: 'visual-world',
    externalInputs: [], status: 'selected', ...over });
  const ledger = (cases, planOver = {}) => write(
    `ledger-${Math.random().toString(36).slice(2)}.json`,
    JSON.stringify({ plan: { targetN: 2,
      window: { from: '2026-12-11', to: '2026-12-14' },
      renderTier: 'full', claim: 'effect', ...planOver }, cases }));
  r = run('ledger', ledger([ledgerCase('c1'),
    ledgerCase('c2', { demoKind: 'screenshot',
      promptText: undefined, promptRef: 'prompts/c2.txt',
      promptSha256: 'a'.repeat(64) }),
    { id: 'c3', status: 'rejected', rejectReason: 'prompt 为转载重构' }]),
    '--json');
  ok('ledger 双齐+淘汰记分母 PASS',
    r.code === 0 && r.json?.verdict === 'PASS'
      && r.json.selected === 2 && r.json.rejected === 1,
    r.out.slice(-400));
  r = run('ledger', ledger([ledgerCase('c1', { promptKind: 'reconstructed' }),
    ledgerCase('c2')]), '--json');
  ok('ledger 重构 prompt FAIL (旧 B 级口径作废)',
    r.code === 1 && r.json.errors.some(e => e.includes('非 verbatim')),
    r.out.slice(-400));
  r = run('ledger', ledger([ledgerCase('c1', { demoKind: 'link-only',
    demoRef: '' }), ledgerCase('c2')]), '--json');
  ok('ledger 演示类型/引用缺失 FAIL',
    r.code === 1 && r.json.errors.some(e => e.includes('demoKind'))
      && r.json.errors.some(e => e.includes('demoRef')),
    r.out.slice(-400));
  r = run('ledger', ledger([ledgerCase('c1', {
    publishedDate: '2026-12-20', dateVerified: false,
    dateSource: 'index' }), ledgerCase('c2')]), '--json');
  ok('ledger 日期出窗+未核实+索引来源 FAIL',
    r.code === 1 && r.json.errors.length >= 3, r.out.slice(-400));
  r = run('ledger', ledger([ledgerCase('c1'), ledgerCase('c2')],
    { renderTier: 'lite-software-single-frame' }), '--json');
  ok('ledger Lite 单帧效果结论 FAIL',
    r.code === 1 && r.json.errors
      .some(e => e.includes('render-tier-not-full')), r.out.slice(-400));
  r = run('ledger', ledger([ledgerCase('c1')]), '--json');
  ok('ledger 入选不足 targetN PARTIAL 不凑数',
    r.code === 1 && r.json?.verdict === 'PARTIAL', r.out.slice(-400));
  r = run('ledger', ledger([ledgerCase('c1',
    { externalInputs: ['tts-api-key'] }), ledgerCase('c2')]), '--json');
  ok('ledger 外部输入未声明降级 FAIL',
    r.code === 1 && r.json.errors.some(e => e.includes('未声明降级')),
    r.out.slice(-400));
  r = run('ledger', ledger([ledgerCase('c1',
    { externalInputs: ['tts-api-key'],
      degradationDeclared: '无 key 时静音降级, 两臂同口径' }),
    ledgerCase('c2')]), '--json');
  ok('ledger 外部输入已声明降级 PASS 带警告',
    r.code === 0 && r.json.warnings.some(w => w.includes('降级已声明')),
    r.out.slice(-400));
  r = run('ledger', ledger([ledgerCase('c1'), ledgerCase('c1')]), '--json');
  ok('ledger 重复 id FAIL', r.code === 1
    && r.json.errors.some(e => e.includes('duplicate')), r.out.slice(-400));

  // 等预算账 budget (validation §14.3): 等额 PASS+胜率单列,
  // 不等额/超上限/D 未用满无理由 FAIL, Δgross>0 而 Δnet<=0 判未证实
  const budget = (cases, scores) => write(
    `budget-${Math.random().toString(36).slice(2)}.json`,
    JSON.stringify({ plan: { caps: { rounds: 4, candidates: 3,
      timeMin: 60, tokens: 200000 } }, cases, scores }));
  const arm = (over = {}) => ({ spent: { rounds: 4, candidates: 3,
    timeMin: 55, tokens: 180000 }, ...over });
  const budgetCase = (id, skillOver = {}, dOver = {}) => ({ id, arms: {
    skill: arm(skillOver), bareEqual: arm(dOver) } });
  r = run('budget', budget([budgetCase('c1'), budgetCase('c2')],
    [{ id: 'c1', skill: 3.5, bareEqual: 3.0, bareCasual: 2.0 },
     { id: 'c2', skill: 3.0, bareEqual: 3.0, bareCasual: 2.5 }]), '--json');
  ok('budget 等额 PASS + 胜率/Δnet 单列',
    r.code === 0 && r.json?.verdict === 'PASS'
      && r.json.scoring.skillVsBareEqual.win === 1
      && r.json.scoring.skillVsBareEqual.draw === 1
      && r.json.scoring.skillVsBareEqual.winRate === 0.5
      && r.json.scoring.skillVsBareCasual.winRate === 1
      && Math.abs(r.json.scoring.skillVsBareEqual.meanDelta - 0.25) < 1e-9,
    r.out.slice(-500));
  ok('budget 胜场未过半净增益 not-supported',
    r.json.scoring.netGain === 'not-supported'
      && r.json.scoring.netGainReasons.some(x => x.includes('未过半')),
    r.out.slice(-500));
  r = run('budget', budget([budgetCase('c1', {},
    { caps: { rounds: 1, candidates: 1, timeMin: 10, tokens: 20000 } })]),
    '--json');
  ok('budget D 列上限不等额 FAIL',
    r.code === 1 && r.json.errors.some(e => e.includes('不等额')),
    r.out.slice(-400));
  r = run('budget', budget([budgetCase('c1',
    { spent: { rounds: 5, candidates: 3, timeMin: 55, tokens: 180000 } })]),
    '--json');
  ok('budget 实耗超上限 FAIL',
    r.code === 1 && r.json.errors.some(e => e.includes('超上限')),
    r.out.slice(-400));
  r = run('budget', budget([budgetCase('c1', {},
    { spent: { rounds: 1, candidates: 1, timeMin: 10, tokens: 20000 } })]),
    '--json');
  ok('budget D 未用满无 stopReason FAIL',
    r.code === 1 && r.json.errors.some(e => e.includes('stopReason')),
    r.out.slice(-400));
  r = run('budget', budget([budgetCase('c1'), budgetCase('c2')],
    [{ id: 'c1', skill: 3.0, bareEqual: 3.2, bareCasual: 2.0 },
     { id: 'c2', skill: 3.1, bareEqual: 3.1, bareCasual: 2.2 }]), '--json');
  ok('budget Δgross>0 而 Δnet<=0 判投入不对称未证实',
    r.code === 0 && r.json.scoring.netGain === 'not-supported'
      && r.json.warnings.some(w => w.includes('投入不对称')),
    r.out.slice(-500));
  r = run('budget', budget([budgetCase('c1'), budgetCase('c2')],
    [{ id: 'c1', skill: 4.0, bareEqual: 3.0 }]), '--json');
  ok('budget scores 缺题 FAIL 不挑题',
    r.code === 1 && r.json.errors.some(e => e.includes('scores 缺 c2')),
    r.out.slice(-400));
  // 三声明门聚合 + 组装/检索账 (2026-12-21 根因回填):
  // declare JSON 全段 -> 四 item 进 L1; 无段 -> UNVERIFIED
  const fullDeclare = write('declare-full.json', JSON.stringify({
    heroColor: 'c8281c', heroWidth: [0.4, 0.8], budgetTier: 'desktop',
    targets: { meanLstar: [0.42, 0.62], neutral: [0.15, 0.45],
      hiSat: [0.005, 0.08] }, ambient: [0.32, 0.45],
    conceptId: 'A', subjectBudget: [50, 20, 15, 10, 5],
    assetRoute: 'hybrid', subjectBox: [0.15, 0.1, 0.85, 0.9],
    assembly: { adaptersUsed: ['systems/lighting'],
      handwritten: ['scene-glue'] },
    specsRead: ['spec/visual-design.md', 'spec/routing.md'],
    fidelity: {
      items: [{ id: 'hero', kind: 'identity', label: '主体',
        status: 'present', evidence: '首帧主体可指认' }],
      representation: { domain: 'spatial', mode: '3d' },
      densityBudget: { subjectDensityShare: 0.7,
        backgroundScatterShare: 0.15, negativeSpaceShare: 0.3 },
      hud: { mode: 'none' },
      composition: {
        subjectOccupancy: { target: [0.35, 0.75], actual: 0.56,
          evidence: 'subjectBox bbox 面积份额' },
        largePlanes: [{ id: 'ground', share: 0.2, detail: 'treated',
          treatment: '噪点+伸缩缝' }],
        shot: { type: 'hero', refType: 'hero', azimuthDeg: 35 },
        backgroundContext: { mode: 'context', layers: ['远山'],
          evidence: '帧上缘剪影' } } },
    material: { style: 'stylized', blindMaterialScore: 3.5,
      routeEContext: { heroSurfaceShare: 0.1 },
      pieces: [{ id: 'hero', role: 'hero', screenShare: 0.4,
        materialClass: 'stone', source: 'procedural',
        calibrationRef: 'catalog/material-catalog.md#stone',
        surfaceMeters: [3, 3],
        maps: { baseColor: true, normal: true, roughness: true,
          ao: true } }] },
    calibration: {
      selfDims: { hook: 3.6, material: 3.4 },
      blindDims: { hook: 3.5, material: 3.4 },
      blindMeta: { independent: true, judges: 2, anonymous: true },
      delivery: { basis: 'blind', mean: 3.45,
        floorDim: 'material', floor: 3.4 } },
  }));
  const entryAsm = write('scene-asm.html',
    '<script type="module">import { x } from '
    + '"../adapters/threejs/systems/lighting.js";</script>');
  r = run(...skipL013, '--declare', fullDeclare, '--entry', entryAsm,
    '--shot', sepGood, '--manual', manualGood,
    '--out', join(dir, 'out-full-declare'));
  ok('三声明门聚合进 L1 (保真 PASS/材质非 FAIL/校准 PASS)',
    /fidelity-gate \| PASS/.test(r.out)
      && /material-floor-gate \| (PASS|WARN)/.test(r.out)
      && /score-calibration-gate \| PASS/.test(r.out),
    r.out.slice(-1500));
  ok('assembly-ledger 对账 PASS 带组装率',
    /assembly-ledger \| PASS/.test(r.out) && /组装率=0\.5/.test(r.out),
    r.out.slice(-1500));
  r = run(...skipL013, '--declare', goodJson,
    '--out', join(dir, 'out-bare-declare'));
  ok('declare 无三段记 UNVERIFIED 不假 PASS',
    /fidelity-gate \| UNVERIFIED/.test(r.out)
      && /material-floor-gate \| UNVERIFIED/.test(r.out)
      && /score-calibration-gate \| UNVERIFIED/.test(r.out)
      && /assembly-ledger \| UNVERIFIED/.test(r.out),
    r.out.slice(-1500));
  // assembly 子命令: 声明组装未兑现 FAIL
  const asmFakeDecl = write('declare-asm-fake.json', JSON.stringify({
    heroColor: 'c8281c', budgetTier: 'desktop', assetRoute: 'hybrid',
    targets: { meanLstar: [0.42, 0.62], neutral: [0.15, 0.45],
      hiSat: [0.005, 0.08] },
    assembly: { adaptersUsed: ['systems/lighting'],
      handwritten: [] },
    specsRead: ['spec/visual-design.md'] }));
  r = run('assembly', asmFakeDecl, entryHtml, '--json');
  ok('assembly 子命令抓声明未兑现 FAIL',
    r.code === 1 && r.json?.verdict === 'FAIL'
      && r.json.fails.some(f => f.includes('未兑现')),
    r.out.slice(-400));
  const commented = write('commented.js',
    '// TODO systems/lighting\n/* import "../adapters/threejs/systems/lighting.js"; */');
  r = run('assembly', fullDeclare, commented, '--json');
  ok('注释里的组装路径不算导入', r.json?.verdict === 'FAIL'
    && r.json.importedAdapters.length === 0, r.out.slice(-400));
  r = run('assembly', fullDeclare, entryAsm, '--json');
  ok('assembly 子命令齐全 PASS 组装率 0.5',
    r.code === 0 && r.json?.verdict === 'PASS'
      && r.json.assemblyRate === 0.5, r.out.slice(-400));
  // trigger 预检 (validation §14.6): PIL 手写零组装标 skill 必 FAIL,
  // Standard 全段计划 PASS
  const trace=start('natural',dir);
  update(trace,'route','static','Standard');
  const open=report(trace);
  const rejects=(fn,pattern)=>{try{fn();return false}catch(e){return pattern.test(e.message)}};
  ok('Lite 无依据拒绝，缺生产不能假交付',
    rejects(()=>launch('natural','static','Lite',dir),/tier-reason/)&&
    rejects(()=>update(trace,'end','DONE','delivered'),/produce/)&&
    rejects(()=>update(trace,'end','PARTIAL','local-review'),/bypass/));
  const lite=launch('natural','static','Lite',dir,false,'user-preview');
  update(lite,'end','PARTIAL','preview',{bypass:'custom-engine'});
  ok('Lite 依据及绕过可查',report(lite).runs[0].route.tierReason==='user-preview'&&
    report(lite).runs[0].execution==='BYPASS');
  const traceProbe=(shot,...args)=>run(...skipL013,'--trace',trace,'--shot',shot,
    '--out',join(dir,'trace-probe'),...args);
  traceProbe(shotPng,'--trace-stage','gray');
  traceProbe(sepGood);
  const unchanged=traceProbe(sepGood,'--repair-code','contrast');
  traceProbe(sepCamo,'--repair-code','contrast');
  const seen=report(trace).runs[0];
  ok('灰模与候选分开，相同帧不记修复，变更帧记录复验',
    /trace-shot \| BLOCKED/.test(unchanged.out)&&seen.shots.length===3&&seen.repairs===1&&
    seen.shots[0].phase==='gray'&&seen.shots[2].previous===seen.shots[1].digest,unchanged.out.slice(-500));
  traceProbe(sepCamo,'--trace-stage','gray');
  const blocked=traceProbe(shotPng);
  ok('灰模失败后阻止登记候选',blocked.out.includes('gray failed: repair structure'),blocked.out.slice(-500));
  ok('灰模未恢复不得用绕过码收口',rejects(()=>update(trace,'end','PARTIAL','local-review',{bypass:'custom-renderer'}),/failed gates/));
  update(trace,'end','FAIL','gray-failed');
  const required=launch('natural','static','Standard',dir,false,undefined,'threejs');
  ok('Three.js 独立浏览器不能替代生产凭据',rejects(()=>update(required,'end','PARTIAL','local-review',{bypass:'standalone-chrome'}),/production required/));
  update(required,'end','BLOCKED','no-renderer');
  const closed=report(trace);
  ok('入口追踪区分中断与正常收口',open.open===1 && closed.open===0
    && closed.runs[0].mode==='natural' && closed.runs[0].route.tier==='Standard'
    && closed.runs[0].status==='FAIL' && closed.runs[0].reason==='gray-failed');
  const brief=launch('natural','interactive','Standard',join(dir,'brief'),true);
  const fixed=taskTrace(join(dir,'backfill'),{prototype:'static',tier:'Standard'},'production-backfill');
  update(fixed.dir,'end','PARTIAL','gray-only');
  const audit=auditHost([{session:'1',skillRead:true,base:brief,mode:'natural'},
    {session:'2',skillRead:true,base:fixed.dir},{session:'3',skillRead:true,base:join(dir,'absent')},
    {session:'4',skillRead:false,base:join(dir,'negative')}]);
  ok('宿主审计区分正常、补录、漏记和未触发',!audit.ok && audit.loaded===3
    && audit.recorded===1 && audit.missing===1 && audit.backfilled===1 && audit.missRate===1/3);
  const trigBad = write('trigger-bad.json', JSON.stringify({
    tier: 'Lite', claim: 'effect', armLabel: 'skill',
    renderPipeline: 'pil-2d', representation: 'side-2d',
    stagesPlanned: ['1', '5', '9', '11'], concepts: 1, variants: 1,
    adaptersPlanned: [], specsRead: [], gatesPlanned: [] }));
  r = run('trigger', trigBad, '--json');
  ok('trigger PIL手写标skill效果臂 FAIL', r.code === 1
    && r.json?.verdict === 'FAIL' && r.json.errors.length >= 6,
    r.out.slice(-400));
  // specLoad 装载预算 (§14.7): 分层+实测总字节+上限内 PASS;
  // 旧 plan 无 specLoad 封顶 PARTIAL; 超预算 FAIL
  const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
  const loadBytes = ps => ps.reduce(
    (a, p) => a + statSync(join(pkgRoot, p)).size, 0);
  const trigCore = ['spec/routing.md','spec/visual-design.md',
    'spec/object-analysis.md','spec/render-quality.md'];
  const trigSpecs = [...trigCore, 'spec/water-rendering.md',
    'spec/pitfalls.md'];
  const trigPlan = {
    tier: 'Standard', claim: 'effect', prototype: 'spatial',
    armLabel: 'skill',
    renderPipeline: 'threejs', representation: '3d',
    stagesPlanned: ['1','1.5','1.6','2','3','4','5','6','7','8','9','10','11'],
    concepts: 3, variants: 3,
    adaptersPlanned: ['systems/lighting'],
    specsRead: trigSpecs,
    specLoad: { core: trigCore, primary: ['spec/water-rendering.md'],
      onDemand: [{ path: 'spec/pitfalls.md', reason: '各段检查点' }],
      totalBytes: loadBytes(trigSpecs), budgetBytes: 256 * 1024 },
    gatesPlanned: ['prompt-fidelity','material-floor','frame','verify'] };
  const trigGood = write('trigger-good.json', JSON.stringify(trigPlan));
  r = run('trigger', trigGood, '--json');
  ok('trigger Standard全段+specLoad PASS', r.code === 0
    && r.json?.verdict === 'PASS' && r.json.utilization === 1
    && r.json.specLoad?.totalBytes === loadBytes(trigSpecs),
    r.out.slice(-400));
  const trigLegacy = { ...trigPlan }; delete trigLegacy.specLoad;
  r = run('trigger',
    write('trigger-legacy.json', JSON.stringify(trigLegacy)), '--json');
  ok('trigger 旧plan无specLoad PARTIAL不FAIL', r.code === 1
    && r.json?.verdict === 'PARTIAL'
    && r.json.warnings.some(w => w.includes('specLoad 未声明')),
    r.out.slice(-400));
  const trigOver = structuredClone(trigPlan);
  for (const p of ['spec/color-and-light.md',
      'spec/biological-assets.md']) {
    trigOver.specsRead.push(p);
    trigOver.specLoad.onDemand.push({ path: p, reason: '负对照堆装载' });
  }
  trigOver.specLoad.totalBytes = loadBytes(trigOver.specsRead);
  r = run('trigger',
    write('trigger-over.json', JSON.stringify(trigOver)), '--json');
  ok('trigger specLoad超预算 FAIL', r.code === 1
    && r.json?.verdict === 'FAIL'
    && r.json.errors.some(e => e.includes('超预算')),
    r.out.slice(-400));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
