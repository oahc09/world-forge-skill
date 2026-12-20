#!/usr/bin/env node
// verify.mjs 验证通路单测: 子命令 + 绕过尝试必被抓.
// 跑法: node tests/verify.test.mjs (零依赖, spawn exact CLI)
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
function sepPng(camo = false) {
  const w = 320, h = 240;
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const inBox = !camo && x >= 96 && x < 224 && y >= 60 && y < 180;
    const ring = ((x >> 3) + (y >> 3)) % 2 ? 1 : 0.72;
    const c = inBox
      ? [Math.round(215 * ring), Math.round(70 * ring), Math.round(45 * ring)]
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

  // binding: 图码哈希指纹稳定
  const entry = write('index.html', '<html>scene</html>');
  const shot = write('shot.png', Buffer.from([137, 80, 78, 71]));
  r = run('binding', entry, shot, '--query', 'v=over', '--json');
  ok('binding 指纹', r.code === 0 && !!r.json?.fingerprint &&
    !!r.json?.entrySha256 && !!r.json?.shotSha256, r.out.slice(-200));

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

  // P1-2/P0-1 回归: 临时案例库
  const lib = join(dir, 'case-lib');
  mkdirSync(join(lib, 'runs', 'old-run'), { recursive: true });
  writeFileSync(join(lib, 'registry.json'), JSON.stringify({
    sets: { smoke: ['case-a'] },
    cases: [{ id: 'case-a', set: 'smoke', status: 'rerunnable',
      entry: 'entry.html', baselineShot: 'base.png' }],
  }));
  writeFileSync(join(dir, 'entry.html'), '<html>x</html>');
  writeFileSync(join(dir, 'base.png'), Buffer.from([137, 80, 78, 71]));
  // 历史成功报告 (旧目录) 不得冒充本轮
  writeFileSync(join(lib, 'runs', 'old-run', 'report.json'), JSON.stringify({
    pass: 1, cached: 0, total: 1,
    results: [{ id: 'case-a', status: 'PASS' }] }));
  // 不存在案例: dry-run 必须 FAIL (P1-2)
  r = run('--level', 'standard', '--case', 'no-such-case', '--dry-run',
    '--case-lib', lib, '--skip', 'L0,L1,L3', '--skip-reason', '单测',
    '--out', join(dir, 'out2'));
  ok('不存在案例 dry-run FAIL (P1-2)',
    r.code === 1 && /rerun-dry-run/.test(r.out) && /FAIL/.test(r.out),
    r.out.slice(-500));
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
  // 本轮 rerun 失败 + 旧成功报告在场: L2 必须 FAIL (P0-1)
  writeFileSync(join(lib, 'rerun.mjs'), 'process.exit(1);\n');
  r = run('--level', 'standard', '--set', 'smoke', '--case-lib', lib,
    '--skip', 'L0,L1,L3', '--skip-reason', '单测',
    '--out', join(dir, 'out3'));
  ok('旧报告不冒充本轮复跑 (P0-1)',
    r.code === 1 && /子进程失败/.test(r.out), r.out.slice(-600));
  // 本轮 rerun 成功但报告案例集不匹配: FAIL
  // (夹具取自身目录须用 fileURLToPath: URL.pathname 在 Windows 丢盘符,
  //  cwd 在另一盘符时解析成 E:\C:\... 子进程即崩; 2026-12-19 修)
  writeFileSync(join(lib, 'rerun.mjs'), [
    "import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';",
    "const d = path.join(path.dirname(fileURLToPath(import.meta.url)),",
    "  'runs', 'new-run-' + Date.now());",
    "fs.mkdirSync(d, { recursive: true });",
    "fs.writeFileSync(path.join(d, 'report.json'), JSON.stringify({",
    "  pass: 1, cached: 0, total: 1,",
    "  results: [{ id: 'other-case', status: 'PASS' }] }));",
  ].join('\n'));
  r = run('--level', 'standard', '--set', 'smoke', '--case-lib', lib,
    '--skip', 'L0,L1,L3', '--skip-reason', '单测',
    '--out', join(dir, 'out4'));
  ok('报告案例集不匹配 FAIL (P0-1)',
    r.code === 1 && /绑定失败/.test(r.out), r.out.slice(-600));
  // 本轮 rerun 成功且报告匹配: L2 PASS (正常输入不误杀)
  writeFileSync(join(lib, 'rerun.mjs'), [
    "import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';",
    "const d = path.join(path.dirname(fileURLToPath(import.meta.url)),",
    "  'runs', 'good-run-' + Date.now());",
    "fs.mkdirSync(d, { recursive: true });",
    "fs.writeFileSync(path.join(d, 'report.json'), JSON.stringify({",
    "  pass: 1, cached: 0, total: 1,",
    "  results: [{ id: 'case-a', status: 'PASS' }] }));",
  ].join('\n'));
  r = run('--level', 'standard', '--set', 'smoke', '--case-lib', lib,
    '--skip', 'L0,L1,L3', '--skip-reason', '单测',
    '--out', join(dir, 'out5'));
  ok('本轮报告匹配 L2 PASS 不误杀',
    /rerun:smoke \| PASS/.test(r.out), r.out.slice(-600));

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
  ok('--shot frame/pixel 门 PASS',
    /frame-gate:shot \| PASS/.test(r.out)
      && /pixel-assert:shot \| PASS/.test(r.out), r.out.slice(-1200));
  ok('--lint 显式 PASS + 图码绑定 PASS',
    /lint:explicit \| PASS/.test(r.out)
      && /binding:shot \| PASS/.test(r.out), r.out.slice(-1200));
  ok('--density 正常显式 PASS + 人工声明完整 PASS',
    /density-gate:explicit \| PASS/.test(r.out)
      && /manual:visual-review \| PASS/.test(r.out), r.out.slice(-1200));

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
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
