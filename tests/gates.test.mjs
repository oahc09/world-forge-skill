#!/usr/bin/env node
// first-draft-gate 门禁负对照单测: node tests/gates.test.mjs
// 合成样本 spawn 子进程跑 exact CLI: 坏样本必须 FAIL/PARTIAL/OVER,
// 好样本不误杀。覆盖 lint 七类规则、form hero/ambient、target
// MISS/advisory、diff 假机制、candidates scorer schema、perf
// probeCapture。零依赖, PNG 由本文件内最小编码器生成。
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const gate = join(dirname(fileURLToPath(import.meta.url)),
  '..', 'tools', 'first-draft-gate.mjs');
const dir = mkdtempSync(join(tmpdir(), 'wf-gates-'));
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, extra); }
};
function run(...args) {
  const r = spawnSync(process.execPath, [gate, ...args],
    { encoding: 'utf8' });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* text mode */ }
  return { code: r.status, out: r.stdout + r.stderr, json };
}
function write(name, content) {
  const p = join(dir, name);
  writeFileSync(p, content);
  return p;
}

// 最小 PNG 编码器 (RGB8, filter 0)
const CRC_TABLE = (() => {
  const t = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, px) {
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const rgb = px(x, y), o = y * (1 + w * 3) + 1 + x * 3;
    raw[o] = rgb[0]; raw[o + 1] = rgb[1]; raw[o + 2] = rgb[2];
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))]);
}

// wall 档 form 图: 左 45% 暗墙 (最大暗连通域 0.45), 右侧分带棋盘,
// 红色 hero 块。512px 使连通域网格 (320 列) 每格计数 >=2。
const W = 512;
const formPng = write('form.png', png(W, W, (x, y) => {
  if (x >= W * 0.62 && x < W * 0.82 && y >= W * 0.42 && y < W * 0.62)
    return [205, 35, 30];
  const chk = ((x >> 2) + (y >> 2)) % 2 ? 1 : -1;
  if (x < W * 0.45) { const v = 51 + chk * 13; return [v, v - 2, v + 3]; }
  if (y < W * 0.33) { const v = 218 + chk * 20; return [v, v + 3, v + 7]; }
  if (y < W * 0.67) { const v = 148 + chk * 26; return [v, v - 2, v - 8]; }
  const v = 112 + chk * 24; return [v, v - 4, v - 8];
}));
// target 达标图: 中调饱和色 + 中性 + 少量 hiSat, 逐像素棋盘去平涂
const palette = [
  [255, 30, 20], [185, 95, 70], [175, 120, 75], [200, 140, 80],
  [80, 150, 90], [95, 165, 110], [70, 140, 95],
  [80, 110, 185], [95, 125, 175], [70, 95, 160],
  [135, 135, 135], [160, 158, 155],
];
const targetPng = write('target.png', png(W, W, (x, y) => {
  const i = ((x >> 4) + (y >> 4) * 5 + ((x >> 6) ^ (y >> 6)))
    % palette.length;
  const c = palette[(i + palette.length) % palette.length];
  const d = ((x + y) % 2) ? 16 : -16;
  return c.map(v => Math.max(0, Math.min(255, Math.round(v * 0.92) + d)));
}));
const darkPng = write('dark.png', png(64, 64, () => [30, 30, 34]));
const gray = (name, v) => write(name, png(64, 64, () => [v, v, v]));
const gray100 = gray('gray100.png', 100);
const gray110 = gray('gray110.png', 110);
const gray102 = gray('gray102.png', 102);

try {
  // ---------- lint 负对照 ----------
  ok('lint --self-test PASS', run('lint', '--self-test').code === 0);

  const lintBad = [
    ['赋值形注释吞代码', 'place(); // count = placed;', 'swallowed'],
    ['裸赋值注释吞代码', 'place(); // x=1', 'swallowed'],
    ['调用首注释吞代码', 'place(); // update(dt);', 'swallowed'],
    ['+= 计数器只在注释',
      'items.forEach(() => { place(); // gi += 1; });', 'counter'],
    ['预处理指令不在行首',
      'const frag = `void main(){ #include <tonemapping_fragment> }`;', // lint-ok negative-control sample
      'preprocessor'],
    ['GLSL 保留字 patch',
      'const frag = `uniform float patch; void main(){ gl_FragColor = vec4(patch); }`;', // lint-ok negative-control sample
      'reserved'],
    ['GLSL 保留字 sample',
      'const frag = `varying vec2 vUv; float sample = 1.0; void main(){ gl_FragColor = vec4(sample); }`;', // lint-ok negative-control sample
      'reserved'],
    ['GLSL 保留字 filter',
      'const frag = `uniform sampler2D map; vec3 filter(vec2 uv){ return texture2D(map, uv).rgb; } void main(){ gl_FragColor = vec4(filter(vUv), 1.0); }`;', // lint-ok negative-control sample
      'reserved'],
    ['MeshPhongMaterial allowlist 外',
      'const m = new THREE.MeshPhongMaterial({ color: 0xff0000 });',
      'allowlist'],
    ['MeshToonMaterial allowlist 外',
      'const m = new THREE.MeshToonMaterial({ color: 0xff0000 });',
      'allowlist'],
    ['.count 未钳制', 'mesh.count = placed;', 'Math.min'],
    ['ShaderMaterial 输出块 + EffectComposer 双重',
      'const m = new THREE.ShaderMaterial({ fragmentShader: frag });\nconst frag = `\n#include <tonemapping_fragment>\n`;\nconst c = new EffectComposer(renderer);',
      'double output transform'],
    ['ShaderMaterial 输出块 + OutputPass 双重',
      'const m = new THREE.ShaderMaterial({ fragmentShader: frag });\nconst frag = `\n#include <colorspace_fragment>\n`;\ncomposer.addPass(new OutputPass());',
      'double output transform'],
  ];
  lintBad.forEach(([name, src, keyword], i) => {
    const r = run('lint', write(`bad${i}.js`, src), '--json');
    ok(`lint FAIL: ${name}`,
      r.code === 1 && r.json.fails.some(f => f.includes(keyword)),
      `code=${r.code} ${r.out.slice(0, 200)}`);
  });

  const lintWarn = [
    ['裸 repeat.set 无依据', 'tex.repeat.set(4, 4);', 'repeat.set'],
    ['sRGB canvas 直写线性分量',
      "const c = document.createElement('canvas'); const g = c.getContext('2d'); g.fillRect(0,0,9,9); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const col = new THREE.Color(0xf06414); img.data[0] = col.r * 255;",
      'linear Color component'],
  ];
  lintWarn.forEach(([name, src, keyword], i) => {
    const r = run('lint', write(`warn${i}.js`, src), '--json');
    ok(`lint WARN 不 FAIL: ${name}`,
      r.code === 0 && r.json.fails.length === 0
        && r.json.warns.some(w => w.includes(keyword)),
      `code=${r.code} ${r.out.slice(0, 200)}`);
  });

  const good1 = write('good1.js', [
    'const x = 1; // x=1 说明',
    'place(); // place() 负责放置',
    'gi += step; // 累计 gi += step',
    'const a = new THREE.MeshStandardMaterial({});',
    'const b = new THREE.MeshPhysicalMaterial({});',
    'const c = new THREE.MeshBasicMaterial({});',
    'const d = new THREE.MeshDepthMaterial();',
    'mesh.count = Math.min(capacity, placed);',
    'mesh2.count = pts.length;',
    'tex.repeat.set(surfaceMeters[0] / tileMeters, surfaceMeters[1] / tileMeters);',
    "shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\\n#define WF_X 1');",
    'const frag = `',
    '  #include <tonemapping_fragment>',
    '  #include <colorspace_fragment>',
    '`;',
    'const m = new THREE.ShaderMaterial({ fragmentShader: frag });',
    "const cv = document.createElement('canvas'); const g = cv.getContext('2d'); g.fillRect(0,0,9,9); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; const col = new THREE.Color(0xf06414); img.data[0] = linearToSrgb(col.r) * 255;",
    'const frag2 = `uniform float sampleCount; vec3 patchColor; void main(){ gl_FragColor = vec4(patchColor, sampleCount); }`;',
  ].join('\n'));
  const good2 = write('good2.js',
    'const c = new EffectComposer(renderer); c.addPass(new OutputPass());');
  const rg = run('lint', good1, good2, '--json');
  ok('lint 好样本不误杀 (fails/warns 皆空)',
    rg.code === 0 && rg.json.fails.length === 0
      && rg.json.warns.length === 0,
    rg.out.slice(0, 400));

  // ---------- form: hero 声明 + ambient 分档 ----------
  let r = run('form', formPng, '--json');
  ok('form 无 hero 声明 PARTIAL exit1',
    r.code === 1 && r.json.verdict === 'PARTIAL', r.out.slice(0, 200));
  r = run('form', formPng, '--no-hero', '--json');
  ok('form --no-hero 无理由 PARTIAL exit1',
    r.code === 1 && r.json.verdict === 'PARTIAL', r.out.slice(0, 200));
  r = run('form', formPng, '--no-hero', 'landscape-no-hero', '--json');
  ok('form --no-hero 带理由 PASS',
    r.code === 0 && r.json.verdict === 'PASS'
      && r.json.gate.hero === 'no-hero', r.out.slice(0, 200));
  r = run('form', formPng, '--hero-color', 'cd231e',
    '--hero-width', '0.1-0.3', '--ambient', '0.25', '--json');
  ok('form wall 档 ambient 0.25 无 bounce FAIL',
    r.code === 1 && r.json.metrics.shadowWall.tier === 'wall'
      && r.json.checks.some(c => !c.ok && c.name.startsWith('ambient')),
    r.out.slice(0, 300));
  r = run('form', formPng, '--hero-color', 'cd231e',
    '--hero-width', '0.1-0.3', '--ambient', '0.25', '--bounce-fill', '--json');
  ok('form wall 档 ambient 0.25 + bounceFill PASS', r.code === 0,
    r.out.slice(0, 300));
  r = run('form', formPng, '--hero-color', 'cd231e',
    '--hero-width', '0.1-0.3', '--ambient', '0.38', '--strength', '0.45', '--json');
  ok('form wall 档 ambient 0.38 / strength 0.45 PASS', r.code === 0,
    r.out.slice(0, 300));
  r = run('form', formPng, '--hero-color', 'cd231e',
    '--hero-width', '0.1-0.3', '--ambient', '0.38', '--strength', '0.9', '--json');
  ok('form strength 出带 FAIL',
    r.code === 1
      && r.json.checks.some(c => !c.ok && c.name.startsWith('strength')),
    r.out.slice(0, 300));
  // hero 占幅带必填 (Autonomous8 T7 主体被前景挤成窄带仍 PASS 的洞)
  r = run('form', formPng, '--hero-color', 'cd231e', '--json');
  ok('form hero 无占幅带 MISS exit1',
    r.code === 1 && r.json.checks.some(c => !c.ok
      && c.name.startsWith('hero occupancy band')), r.out.slice(0, 300));
  // ---------- form --hero-box: 黄昏同相场景 declared-box 兜底 (2026-12-20) ----------
  r = run('form', formPng, '--hero-box', '0.28,0.21,0.72,0.79',
    '--hero-width', '0.3-0.6', '--json');
  ok('form --hero-box 带宽内 PASS + hero=declared-box + 代理让位',
    r.code === 0 && r.json.gate.hero === 'declared-box'
      && r.json.checks.some(c => c.ok && c.name.startsWith('hero box width (declared)'))
      && r.json.checks.some(c => c.name.includes('delegated to subject-separation-gate')),
    r.out.slice(0, 300));
  r = run('form', formPng, '--hero-box', '0.28,0.21,0.72,0.79',
    '--hero-width', '0.05-0.2', '--json');
  ok('form --hero-box 框宽出带 MISS exit1 (负对照)',
    r.code === 1 && r.json.checks.some(c => !c.ok
      && c.name.startsWith('hero box width')), r.out.slice(0, 300));
  r = run('form', formPng, '--hero-box', '0.28,0.21,0.72,0.79', '--json');
  ok('form --hero-box 无占幅带 MISS exit1 (负对照)',
    r.code === 1 && r.json.checks.some(c => !c.ok
      && c.name.startsWith('hero occupancy band')), r.out.slice(0, 300));
  r = run('form', formPng, '--hero-box', '0.45,0.45,0.55,0.55',
    '--hero-share', '0.3-0.5', '--json');
  ok('form --hero-box 框面积低于 share 下限 MISS (负对照)',
    r.code === 1 && r.json.checks.some(c => !c.ok
      && c.name.startsWith('hero box area')), r.out.slice(0, 300));
  r = run('form', formPng, '--hero-box', '0.0,0.2,0.6,0.9',
    '--hero-width', '0.3-0.7', '--json');
  ok('form --hero-box margin 贴边 MISS (负对照)',
    r.code === 1 && r.json.checks.some(c => !c.ok
      && c.name.startsWith('hero box margin')), r.out.slice(0, 300));
  r = run('form', formPng, '--hero-box', '0.0,0.2,0.6,0.9',
    '--hero-width', '0.3-0.7', '--bleed', '--json');
  ok('form --hero-box --bleed 跳 margin PASS', r.code === 0,
    r.out.slice(0, 300));
  r = run('form', formPng, '--hero-box', '0.9,0.1,0.1,0.9',
    '--hero-width', '0.3-0.7', '--json');
  ok('form --hero-box 非法框 exit2', r.code === 2, r.out.slice(0, 200));
  r = run('form', formPng, '--hero-color', 'cd231e', '--hero-width', '0.1-0.3',
    '--hero-box', '0.05,0.05,0.25,0.55', '--json');
  ok('form 色+框同给: 双套检查都跑 (负向兼容)',
    r.code === 0 && r.json.gate.hero === 'declared'
      && r.json.checks.some(c => c.name.startsWith('hero box width')),
    r.out.slice(0, 300));
  // 前景无细节巨面门: 上半棋盘细节、下半横向均匀渐变面 (T7 同形)
  const fgPng = write('foreground.png', png(W, W, (x, y) => {
    if (y >= W * 0.5) { const v = 150 + Math.round((y / W - 0.5) * 60);
      return [v, v - 10, v + 20]; }
    const chk = ((x >> 3) + (y >> 3)) % 2 ? 60 : -60;
    return y < W * 0.25 ? [180 + chk, 190, 210] : [90, 140 + chk, 80];
  }));
  r = run('form', fgPng, '--no-hero', 'landscape', '--json');
  ok('form 前景巨面 >=0.35 FAIL (T7 负对照)',
    r.code === 1 && r.json.metrics.foreground.lowDetailShare >= 0.35
      && r.json.checks.some(c => !c.ok && c.name.startsWith('foreground')),
    r.out.slice(0, 300));
  r = run('form', fgPng, '--no-hero', 'landscape',
    '--foreground-ok', 'designed-negative-space-declared', '--json');
  ok('form 前景豁免带理由过门且留档',
    r.json.checks.find(c => c.name.startsWith('foreground')).ok
      && r.json.gate.foregroundOkReason
        === 'designed-negative-space-declared', r.out.slice(0, 300));
  r = run('form', fgPng, '--no-hero', 'landscape',
    '--foreground-ok', '--json');
  ok('form 前景豁免无理由不豁免',
    r.code === 1 && r.json.checks.some(c => !c.ok
      && c.name.startsWith('foreground')), r.out.slice(0, 300));
  r = run('form', formPng, '--no-hero', 'landscape', '--json');
  ok('form 细节前景不误杀 (foreground share <0.35)',
    r.json.metrics.foreground.lowDetailShare < 0.35
      && r.json.checks.find(c => c.name.startsWith('foreground')).ok,
    r.out.slice(0, 300));

  // ---------- target: MISS exit1 / advisory 降级 ----------
  r = run('target', darkPng, '--json');
  ok('target MISS exit1', r.code === 1 && r.json.verdict === 'CHECK',
    r.out.slice(0, 200));
  r = run('target', darkPng, '--advisory', '--json');
  ok('target --advisory MISS 降级 exit0',
    r.code === 0 && r.json.verdict === 'CHECK' && r.json.advisory === true,
    r.out.slice(0, 200));
  r = run('target', targetPng, '--json');
  ok('target 达标 PASS exit0',
    r.code === 0 && r.json.verdict === 'PASS', r.out.slice(0, 300));

  // ---------- diff: MAD / changedFrac / 假机制 ----------
  r = run('diff', gray100, gray110, '--json');
  ok('diff MAD/changedFrac/均值差',
    r.code === 0 && r.json.mad === 10 && r.json.changedFrac === 1
      && JSON.stringify(r.json.meanDiff) === '[10,10,10]',
    r.out.slice(0, 200));
  r = run('diff', gray100, gray100, '--expect-change', '--json');
  ok('diff --expect-change 同图假机制 exit1',
    r.code === 1 && r.json.verdict === 'FAIL'
      && r.json.changedFrac === 0, r.out.slice(0, 200));
  r = run('diff', gray100, gray102, '--expect-change', '--json');
  ok('diff --expect-change 微差低于阈值 exit1',
    r.code === 1 && r.json.changedFrac === 0 && r.json.mad === 2,
    r.out.slice(0, 200));
  r = run('diff', gray100, gray110, '--expect-change', '--json');
  ok('diff --expect-change 真变化 PASS', r.code === 0
    && r.json.verdict === 'PASS', r.out.slice(0, 200));
  r = run('diff', gray100, gray100, '--json');
  ok('diff 无 expect-change 同图 exit0 IDENTICAL',
    r.code === 0 && r.json.verdict === 'IDENTICAL', r.out.slice(0, 200));
  r = run('diff', gray100, formPng, '--json');
  ok('diff 尺寸不一致 exit2', r.code === 2, r.out.slice(0, 200));

  // ---------- candidates: scorer schema ----------
  const dims = v => ({ hook: v, composition: v, light: v, material: v, motion: v });
  const cand = (id, v) => ({ id, scores: dims(v) });
  const three = [cand('A', 4), cand('B', 3.6), cand('C', 3.2)];
  const scoresFile = (name, obj) => write(name, JSON.stringify(obj));
  const twoBlind = [{ role: 'independent', blind: true, id: 'j1' },
    { role: 'independent', blind: true, id: 'j2' }];
  const ballots = (candidates, reviewers = twoBlind) => candidates.map(({ id, scores }) =>
    ({ id, reviews: reviewers.map(reviewer => ({ ...reviewer, scores })) }));
  const runCandidates = (name, candidates, meta = {}) =>
    run('candidates', scoresFile(name, { ...meta, candidates }), '--json');

  r = run('candidates', scoresFile('legacy.json', three), '--json');
  ok('candidates 旧分数保留临时排序，结论 PARTIAL',
    r.code === 1 && r.json.verdict === 'PARTIAL' && r.json.ranking.length === 3
      && r.json.ranking[0].id === 'A' && r.json.screeningGain === null, r.out.slice(0, 300));
  r = runCandidates('legacy-scorers.json', three, { scorer: twoBlind });
  ok('candidates 旧双评名单缺逐候选原始分，结论 PARTIAL',
    r.code === 1 && r.json.verdict === 'PARTIAL', r.out.slice(0, 300));
  r = runCandidates('author.json', ballots(three,
    [{ role: 'author', blind: true, id: 'me' }, twoBlind[1]]));
  ok('candidates 作者评分无法成立双评',
    r.code === 1 && r.json.verdict === 'PARTIAL'
      && r.json.partialReasons.some(x => x.includes('independent role')), r.out.slice(0, 300));
  r = runCandidates('single.json', three.flatMap((c, i) => ballots([c], [twoBlind[i % 2]])));
  ok('candidates 整批两人但每个候选仅一人时为 PARTIAL',
    r.code === 1 && r.json.verdict === 'PARTIAL' && r.json.scorer.reviewers === 2
      && r.json.ranking.every(row => row.reviewers.length === 1), r.out.slice(0, 300));
  r = runCandidates('nonblind.json', ballots(three, [...twoBlind, { ...twoBlind[0], id: 'j3', blind: false }]));
  ok('candidates 非盲评 PARTIAL',
    r.code === 1 && r.json.verdict === 'PARTIAL' && !r.json.scorer.blind
      && r.json.partialReasons.some(x => x.includes('blind:true')), r.out.slice(0, 300));
  const reviewed = ballots(three);
  reviewed[0].reviews[1].scores = dims(3.8);
  r = runCandidates('ok.json', reviewed);
  ok('candidates 双盲评成立并报告分歧',
    r.code === 0 && r.json.verdict === 'SELECTED' && r.json.established
      && r.json.winner.score === 3.9 && r.json.winner.disagreement.dims.material === 0.2,
    r.out.slice(0, 300));
  r = runCandidates('weak.json', ballots([cand('A', 3.4), cand('B', 3.2), cand('C', 3.1)]));
  ok('candidates 胜者<3.5 标未成立 exit1',
    r.code === 1 && !r.json.established && r.json.establishedNote.includes('not established'),
    r.out.slice(0, 300));
  r = runCandidates('two.json', ballots(three.slice(0, 2)));
  ok('candidates 候选数!=3 警告但可选优',
    r.code === 0 && r.json.verdict === 'SELECTED' && r.json.warnings.some(w => w.includes('!= 3')),
    r.out.slice(0, 300));
  r = runCandidates('floor.json', ballots([cand('A', 2.5), cand('B', 2.4), cand('C', 2.3)]));
  ok('candidates 全地板下没有胜者与增益',
    r.code === 1 && r.json.verdict === 'ALL_BELOW_FLOOR'
      && r.json.winner === null && r.json.screeningGain === null, r.out.slice(0, 300));
  r = runCandidates('gain.json', ballots([
    { id: 'A', scores: { ...dims(5), material: 2 } }, cand('B', 3.8), cand('C', 3.6),
  ]));
  ok('candidates 增益使用过地板门的胜者',
    r.code === 0 && r.json.ranking[0].id === 'A' && r.json.winner.id === 'B'
      && r.json.screeningGain === -0.083, r.out.slice(0, 300));

  for (const [name, ids] of [['case-folded', ['A', ' a ']], ['one-review', ['a']]]) {
    const reviewers = ids.map(id => ({ id, role: 'independent', blind: true }));
    r = runCandidates(name + '.json', ballots(three, reviewers));
    ok(name, r.code === 1 && r.json.verdict === 'PARTIAL', r.out);
  }
  r = runCandidates('split-panel.json', three.map(c => ({
    id: c.id, reviews: [{ id: c.id, role: 'independent', blind: true, scores: c.scores }]
  })));
  ok('reviewers must cover each candidate', r.code === 1 && r.json.verdict === 'PARTIAL', r.out);

  // ---------- perf: probeCapture ----------
  const stats = (name, obj) => write(name, JSON.stringify(obj));
  const base = { tier: 'desktop', tris: 500000, drawCalls: 120,
    texMB: 80 };
  for (const invalid of [{ tris: -1 }, { tris: 0.5 }, { drawCalls: 1.1 }, { drawCalls: null }, { texMB: '1' },
    { tier: 'unknown' }, { probeCapture: -1 }, { probeCapture: 'later' }, { tris: 1500001 }]) {
    r = run('perf', stats('invalid.json', { ...base, ...invalid }), '--json');
    ok('perf refuse ' + JSON.stringify(invalid), r.code === 1, r.out);
  }
  r = run('perf', stats('perf-ok.json', base), '--json');
  ok('perf 无 probeCapture 向后兼容 OK',
    r.code === 0 && r.json.verdict === 'OK', r.out.slice(0, 200));
  r = run('perf', stats('perf-probe-over.json',
    { ...base, probeCapture: { ms: 45000, simplify: true,
      hideSmall: true } }), '--json');
  ok('perf probeCapture ms>30000 OVER exit1',
    r.code === 1 && r.json.verdict === 'OVER'
      && r.json.warnings.filter(w => w.includes('30000')).length === 1,
    r.out.slice(0, 300));
  r = run('perf', stats('perf-probe-warn.json',
    { ...base, probeCapture: { ms: 5000, simplify: false,
      hideSmall: true } }), '--json');
  ok('perf probeCapture simplify 未开 WARN exit0',
    r.code === 0 && r.json.verdict === 'WARN'
      && r.json.warnings.some(w => w.includes('simplify')),
    r.out.slice(0, 300));
  r = run('perf', stats('perf-probe-ok.json',
    { ...base, probeCapture: { ms: 5000, simplify: true,
      hideSmall: true } }), '--json');
  ok('perf probeCapture 三件齐 OK',
    r.code === 0 && r.json.verdict === 'OK'
      && r.json.warnings.length === 0, r.out.slice(0, 200));
  r = run('perf', stats('perf-over.json',
    { ...base, tris: 3000000 }), '--json');
  ok('perf 超预算档 OVER exit1 (既有行为)',
    r.code === 1 && r.json.verdict === 'OVER', r.out.slice(0, 200));

  // ---------- 异常输入回归 (外部审查 P0-2/3/4 + 同型) ----------
  r = run('perf', stats('perf-neg.json',
    { tier: 'desktop', tris: -1, drawCalls: -3 }), '--json');
  ok('perf 负数 INVALID exit1 (P0-2)',
    r.code === 1 && r.json.verdict === 'INVALID'
      && r.json.errors.length >= 2, r.out.slice(0, 300));
  r = run('perf', stats('perf-type.json',
    { tier: 'turbo', tris: '100', drawCalls: null }), '--json');
  ok('perf tier/类型错 INVALID',
    r.code === 1 && r.json.verdict === 'INVALID', r.out.slice(0, 300));
  r = run('perf', stats('perf-probe-neg.json',
    { ...base, probeCapture: { ms: -5, simplify: 'yes', hideSmall: true } }),
    '--json');
  ok('perf probeCapture 负数/类型错 INVALID',
    r.code === 1 && r.json.verdict === 'INVALID', r.out.slice(0, 300));

  // ---------- perf: mobile-low/mobile-mid 预算档 (perf-tiers) ----------
  r = run('perf', stats('perf-mlow-ok.json',
    { tier: 'mobile-low', tris: 200000, drawCalls: 80, texMB: 48 }),
    '--json');
  ok('perf mobile-low 预算内 OK',
    r.code === 0 && r.json.verdict === 'OK'
      && r.json.cap.tris === 300000 && r.json.cap.drawCalls === 100,
    r.out.slice(0, 300));
  r = run('perf', stats('perf-mlow-over.json',
    { tier: 'mobile-low', tris: 200000, drawCalls: 180, texMB: 48 }),
    '--json');
  ok('perf mobile-low draw 超顶 OVER + 移动降级阶梯',
    r.code === 1 && r.json.verdict === 'OVER'
      && r.json.degrade.includes('transparentLayers'),
    r.out.slice(0, 300));
  // 同一 stats 在 mobile-mid 下不超: 两档判据真不同 (负对照)
  r = run('perf', stats('perf-mmid-same.json',
    { tier: 'mobile-mid', tris: 200000, drawCalls: 120, texMB: 48 }),
    '--json');
  ok('perf 同 stats mobile-mid 不超 (draw120>low顶100<mid顶150)',
    r.code === 0 && r.json.verdict !== 'OVER', r.out.slice(0, 300));
  r = run('perf', stats('perf-mlow-same.json',
    { tier: 'mobile-low', tris: 200000, drawCalls: 120, texMB: 48 }),
    '--json');
  ok('perf 同 stats mobile-low 超顶 OVER',
    r.code === 1 && r.json.verdict === 'OVER', r.out.slice(0, 300));
  // 旧 mobile 别名 = mobile-mid, 向后兼容
  r = run('perf', stats('perf-mobile-alias.json',
    { tier: 'mobile', tris: 500000, drawCalls: 120, texMB: 80 }),
    '--json');
  ok('perf legacy mobile 别名同 mobile-mid 顶',
    r.json.cap.tris === 600000 && r.json.cap.drawCalls === 150,
    r.out.slice(0, 300));
  // 可选字段: 声明才判, 超顶 OVER; 不声明不判 (ratios 无该键)
  r = run('perf', stats('perf-mlow-shadow.json',
    { tier: 'mobile-low', tris: 100000, drawCalls: 50,
      shadowMapSize: 2048, postPasses: 2, transparentOverdraw: 0.4,
      pixels: 800000 }), '--json');
  ok('perf mobile-low shadowMapSize2048 超顶1024 OVER',
    r.code === 1 && r.json.verdict === 'OVER'
      && r.json.ratios.shadowMapSize === 2, r.out.slice(0, 300));
  r = run('perf', stats('perf-mlow-opt-ok.json',
    { tier: 'mobile-low', tris: 100000, drawCalls: 50,
      shadowMapSize: 1024, postPasses: 3, transparentOverdraw: 0.5,
      pixels: 921600 }), '--json');
  ok('perf mobile-low 可选字段贴顶 TIGHT 不 OVER',
    r.code === 0 && r.json.verdict === 'TIGHT', r.out.slice(0, 300));
  r = run('perf', stats('perf-mlow-noopt.json',
    { tier: 'mobile-low', tris: 100000, drawCalls: 50 }), '--json');
  ok('perf 可选字段未声明不判',
    r.code === 0 && !('shadowMapSize' in r.json.ratios)
      && !('pixels' in r.json.ratios), r.out.slice(0, 300));
  // 异常输入: 可选字段负数/类型错/非整数 INVALID; tier 枚举外 INVALID
  r = run('perf', stats('perf-mlow-badopt.json',
    { tier: 'mobile-low', tris: 100000, drawCalls: 50,
      pixels: -1, postPasses: 2.5, transparentOverdraw: 'high' }),
    '--json');
  ok('perf 可选字段负数/非整数/类型错 INVALID',
    r.code === 1 && r.json.verdict === 'INVALID'
      && r.json.errors.length >= 3, r.out.slice(0, 400));
  r = run('perf', stats('perf-badtier.json',
    { tier: 'mobile-ultra', tris: 1000, drawCalls: 10 }), '--json');
  ok('perf 未知移动档枚举 INVALID',
    r.code === 1 && r.json.verdict === 'INVALID'
      && r.json.errors.some(e => e.includes('mobile-low')),
    r.out.slice(0, 300));

  // ---------- perf 硬门: declare 预算/资产尺度/机位 (Autonomous8) ----------
  r = run('perf', stats('perf-declare-over.json',
    { tier: 'desktop', tris: 1737486, drawCalls: 604,
      declaredBudget: { tris: 600000, drawCalls: 300 } }), '--json');
  ok('perf declare 预算超支 OVER 禁交付 (T3 负对照)',
    r.code === 1 && r.json.verdict === 'OVER'
      && r.json.fails.some(f => f.includes('declared budget')),
    r.out.slice(0, 300));
  r = run('perf', stats('perf-declare-ok.json',
    { ...base, declaredBudget: { tris: 600000, drawCalls: 300 } }),
    '--json');
  ok('perf declare 预算内不误杀', r.code === 0 && r.json.fails.length === 0,
    r.out.slice(0, 300));
  r = run('perf', stats('perf-asset-scale.json',
    { ...base, assets: [{ name: 'forms/pine', count: 47,
      trisPerInstance: 8000, bbox: [10, 36, 10], calibratedSize: 7 }] }),
    '--json');
  ok('perf 资产放大 5.1x 尺度 sanity OVER (T5 负对照)',
    r.code === 1 && r.json.verdict === 'OVER'
      && r.json.fails.some(f => f.includes('asset scale sanity'))
      && r.json.assets[0].scaleRatio > 5, r.out.slice(0, 300));
  r = run('perf', stats('perf-asset-scale-ok.json',
    { ...base, assets: [{ name: 'forms/pine', count: 47,
      trisPerInstance: 8000, bbox: [4, 12, 4], calibratedSize: 7,
      scaleJustified: 'redwood-scale-form-rebuilt' }] }), '--json');
  ok('perf 资产尺度带内/有理由不误杀',
    r.code === 0 && r.json.fails.length === 0, r.out.slice(0, 300));
  r = run('perf', stats('perf-asset-tris.json',
    { ...base, declaredBudget: { tris: 600000 },
      assets: [{ name: 'forms/tree', count: 20,
        trisPerInstance: 122000, bbox: [8, 9, 8], calibratedSize: 9 }] }),
    '--json');
  ok('perf 单资产三角超预算 OVER (T3 tree 负对照)',
    r.code === 1 && r.json.fails.some(f => f.includes('asset budget')),
    r.out.slice(0, 300));
  r = run('perf', stats('perf-camera-buried.json',
    { ...base, camera: { clearanceM: -1.5, subjectVisibleFrac: 0.2 } }),
    '--json');
  ok('perf 机位埋坡+主体遮挡 OVER (T4 负对照)',
    r.code === 1 && r.json.verdict === 'OVER'
      && r.json.fails.some(f => f.includes('camera buried'))
      && r.json.fails.some(f => f.includes('subject occluded')),
    r.out.slice(0, 300));
  r = run('perf', stats('perf-camera-ok.json',
    { ...base, camera: { clearanceM: 8.5, subjectVisibleFrac: 0.92 } }),
    '--json');
  ok('perf 机位净空/可见率达标不误杀',
    r.code === 0 && r.json.fails.length === 0, r.out.slice(0, 300));

  const noMotion = three.map(({ id, scores: { motion, ...scores } }) => ({ id, scores }));
  r = runCandidates('missdim.json', ballots(noMotion));
  ok('candidates 缺 motion 维 PARTIAL',
    r.code === 1 && r.json.verdict === 'PARTIAL' && !r.json.established
      && r.json.partialReasons.some(x => x.includes('motion')), r.out.slice(0, 400));
  r = runCandidates('na.json', ballots(noMotion),
    { notApplicableDims: ['motion'], notApplicableReason: '静态场景无运动' });
  ok('candidates NA 维预声明后可选优',
    r.code === 0 && r.json.verdict === 'SELECTED' && r.json.winner.id === 'A',
    r.out.slice(0, 300));
  r = runCandidates('na-noreason.json', ballots(noMotion), { notApplicableDims: ['motion'] });
  ok('candidates NA 维无理由 PARTIAL',
    r.code === 1 && r.json.verdict === 'PARTIAL', r.out.slice(0, 300));
  r = runCandidates('range.json', ballots([cand('A', 9), three[1], three[2]]));
  ok('candidates 分值越界 PARTIAL',
    r.code === 1 && r.json.verdict === 'PARTIAL', r.out.slice(0, 300));
  r = runCandidates('dupcand.json', ballots([three[0], three[0], three[2]]));
  ok('candidates 重复 id PARTIAL',
    r.code === 1 && r.json.verdict === 'PARTIAL', r.out.slice(0, 300));
  r = runCandidates('anon.json', ballots(three, [
    { role: 'reviewer', blind: true }, { role: 'reviewer', blind: true },
  ]));
  ok('candidates 重复匿名评审不算双人',
    r.code === 1 && r.json.verdict === 'PARTIAL' && r.json.scorer.reviewers === 0, r.out.slice(0, 400));
  r = runCandidates('duprev.json', ballots(three, [twoBlind[0], { ...twoBlind[0], id: ' j1 ' }]));
  ok('candidates 重复评审 id 无法成立双评',
    r.code === 1 && r.json.verdict === 'PARTIAL' && r.json.scorer.reviewers === 1, r.out.slice(0, 300));

  // ---------- density-gate 直测 (verify L1 聚合本门) ----------
  const densGate = join(dirname(fileURLToPath(import.meta.url)),
    '..', 'tools', 'density-gate.mjs');
  const runDens = (...args) => {
    const rr = spawnSync(process.execPath, [densGate, ...args],
      { encoding: 'utf8' });
    let json = null;
    try { json = JSON.parse(rr.stdout); } catch { /* text mode */ }
    return { code: rr.status, out: rr.stdout + rr.stderr, json };
  };
  const densGood = { parts: [{ name: 'hero', tier: 'hero', parts: 38,
      smallParts: 18, budgetParts: 40, budgetSmall: 20 }],
    edgeShare: 0.09, gradientRatio: 2.1, tris: 500000,
    trisCap: 1500000, seamRatio: 0.005 };
  r = runDens(write('dens-good.json', JSON.stringify(densGood)), '--json');
  ok('density 正常指标 PASS 不误杀',
    r.code === 0 && r.json.verdict === 'PASS' && r.json.skips === 0,
    r.out.slice(0, 300));
  r = runDens(write('dens-sparse.json', JSON.stringify({ ...densGood,
    edgeShare: 0.01,
    parts: [{ name: 'hero', tier: 'hero', parts: 3, smallParts: 1,
      budgetParts: 40, budgetSmall: 20 }] })), '--json');
  ok('density 稀疏样本 FAIL exit1',
    r.code === 1 && r.json.verdict === 'FAIL' && r.json.fails >= 2,
    r.out.slice(0, 300));
  r = runDens(write('dens-empty.json', '{}'), '--json');
  ok('density 缺指标 PARTIAL 不 PASS exit1',
    r.code === 1 && r.json.verdict === 'PARTIAL' && r.json.skips === 5,
    r.out.slice(0, 300));
  r = runDens(write('dens-partial.json',
    JSON.stringify({ edgeShare: 0.09 })), '--json');
  ok('density 仅 edgeShare 部分指标 PARTIAL',
    r.code === 1 && r.json.verdict === 'PARTIAL' && r.json.skips === 4,
    r.out.slice(0, 300));
  r = runDens(write('dens-invalid.json',
    JSON.stringify({ edgeShare: 'high', tris: -5, trisCap: 0 })), '--json');
  ok('density 异常指标 FAIL',
    r.code === 1 && r.json.verdict === 'FAIL', r.out.slice(0, 300));
  r = runDens(write('dens-mixed.json', JSON.stringify({edgeShare:.01,seamRatio:-1})), '--json');
  ok('density 缺项、非法值、真实缺陷分账', r.code===1 && r.json.missing.includes('trisCap')
    && r.json.invalid.join()==='seamRatio' && r.json.defects.join()==='edgeShare',r.out.slice(0,300));
  r = runDens(join(dir, 'dens-good.json'));
  ok('density 文本模式向后兼容',
    r.code === 0 && /^PASS density-gate/.test(r.out), r.out.slice(0, 200));

  // ---------- frame-gate 构图/剪影 lint 负对照 (2026-12-20 改进3+4) ----------
  // 合成样本: 团块/黑块/椭圆拉伸/悬浮/无接触影/文字溢框必须 FAIL,
  // 分件剪影/圆主体声明/落地带影/文字在框内必须不误杀。
  const frameGate = join(dirname(fileURLToPath(import.meta.url)),
    '..', 'tools', 'frame-gate.mjs');
  const runFrame = (...args) => {
    const rr = spawnSync(process.execPath, [frameGate, ...args],
      { encoding: 'utf8' });
    let json = null;
    try { json = JSON.parse(rr.stdout); } catch { /* text mode */ }
    return { code: rr.status, out: rr.stdout + rr.stderr,
             json: json && json[0] };
  };
  const lintRow = (r, name) => r.json?.lint?.find(x => x.name === name);
  // 背景: 三带中调色 + 棋盘微纹 (避空帧/近白/黑块误触发)
  const sceneBg = (x, y) => {
    const chk = ((x >> 3) + (y >> 3)) % 2 ? 8 : -8;
    const base = y < W * 0.45 ? [120, 165, 190]
      : y < W * 0.78 ? [105, 150, 105] : [150, 135, 110];
    return base.map(v => v + chk);
  };
  const SUBJ = [40, 70, 66]; // 37463e 同族深青
  const subjPx = (x, y) => SUBJ.map(v => v + (((x >> 4) + (y >> 4)) % 2 ? 16 : -16));
  // 分件剪影: 头圆+躯干+斜臂+双腿 (腿间/臂下负空间)
  const articulated = (x, y) => {
    const head = Math.hypot(x - 246, y - 125) < 40;
    const torso = x > 232 && x < 282 && y > 160 && y < 325;
    const armL = Math.abs((y - 195) + (x - 232) * 0.85) < 11 && x < 232 && x > 130;
    const armR = Math.abs((y - 205) - (x - 282) * 0.55) < 11 && x > 282 && x < 385;
    const legL = Math.abs(x - (242 - (y - 325) * 0.35)) < 13 && y >= 325 && y < 455;
    const legR = Math.abs(x - (272 + (y - 325) * 0.18)) < 13 && y >= 325 && y < 440;
    return (head || torso || armL || armR || legL || legR) ? subjPx(x, y) : sceneBg(x, y);
  };
  const artPng = write('lint-articulated.png', png(W, W, articulated));
  r = runFrame(artPng, '--subject', '0.22,0.16,0.78,0.89',
    '--subject-color', '284642', '--expect-parts', '4', '--json');
  ok('lint 分件剪影 blob PASS 不误杀',
    r.code === 0 && lintRow(r, 'silhouette-blob')?.verdict === 'PASS', r.out);
  // 团块: 单一平滑椭圆冒充多部件主体 -> FAIL
  const blobPng = write('lint-blob.png', png(W, W, (x, y) =>
    (((x - 256) / 115) ** 2 + ((y - 270) / 135) ** 2 < 1) ? subjPx(x, y) : sceneBg(x, y)));
  r = runFrame(blobPng, '--subject', '0.27,0.26,0.73,0.80',
    '--subject-color', '284642', '--expect-parts', '4', '--json');
  ok('lint 团块剪影 FAIL exit1',
    r.code === 1 && lintRow(r, 'silhouette-blob')?.verdict === 'FAIL', r.out);
  r = runFrame(blobPng, '--subject', '0.27,0.26,0.73,0.80',
    '--subject-color', '284642', '--expect-parts', '1',
    '--round-ok', 'planet body', '--json');
  ok('lint 圆主体声明 round-ok 不误杀',
    r.code === 0 && lintRow(r, 'silhouette-blob')?.verdict === 'PASS', r.out);
  r = runFrame(blobPng, '--subject', '0.27,0.26,0.73,0.80',
    '--subject-color', '284642', '--json');
  ok('lint 团块未声明部件数仅 WARN',
    r.code === 0 && lintRow(r, 'silhouette-blob')?.verdict === 'WARN', r.out);
  // 负空间孔: 环形主体有孔 PASS, 实心冒充有孔 FAIL
  const ringPng = write('lint-ring.png', png(W, W, (x, y) => {
    const d = Math.hypot(x - 256, y - 270);
    return (d < 150 && d > 70) ? subjPx(x, y) : sceneBg(x, y);
  }));
  r = runFrame(ringPng, '--subject', '0.20,0.23,0.80,0.82',
    '--subject-color', '284642', '--expect-holes', '1', '--round-ok', 'ring', '--json');
  ok('lint 负空间孔在场 PASS',
    lintRow(r, 'silhouette-holes')?.verdict === 'PASS', r.out);
  r = runFrame(blobPng, '--subject', '0.27,0.26,0.73,0.80',
    '--subject-color', '284642', '--expect-holes', '1', '--round-ok', 'x', '--json');
  ok('lint 声明负空间孔缺失 FAIL',
    r.code === 1 && lintRow(r, 'silhouette-holes')?.verdict === 'FAIL', r.out);
  // mask 不可信: 声明色不存在 -> WARN UNVERIFIED 不假判
  r = runFrame(artPng, '--subject', '0.22,0.16,0.78,0.89',
    '--subject-color', 'ff00ff', '--expect-parts', '4', '--json');
  ok('lint mask 不可信 WARN 不 FAIL',
    r.code === 0 && lintRow(r, 'silhouette')?.verdict === 'WARN', r.out);
  // 黑块: 右下大面积平涂黑矩形 -> FAIL; 声明豁免 -> WARN; 好图无黑块
  const blockPng = write('lint-blackblock.png', png(W, W, (x, y) =>
    (x > W * 0.65 && y > W * 0.32) ? [6, 8, 20] : sceneBg(x, y)));
  r = runFrame(blockPng, '--json');
  ok('lint 黑块 FAIL exit1',
    r.code === 1 && r.json.metrics.blackBlockShare > 0.08, r.out);
  r = runFrame(blockPng, '--dark-block-ok', 'cave interior declared', '--json');
  ok('lint 黑块声明豁免降 WARN',
    r.code === 0 && r.json.verdict === 'WARN', r.out);
  r = runFrame(artPng, '--json');
  ok('lint 好图黑块占比近零',
    r.json.metrics.blackBlockShare < 0.01, r.out);
  // 椭圆轴比: 正圆声明 PASS, 拉伸声明圆 FAIL
  r = runFrame(artPng, '--ellipse', '0.35,0.35,0.65,0.65:1.0', '--json');
  ok('lint 椭圆轴比合声明 PASS',
    lintRow(r, 'ellipse')?.verdict === 'PASS', r.out);
  r = runFrame(artPng, '--ellipse', '0.39,0.30,0.61,0.60:1.0', '--json');
  ok('lint 圆被拉成椭圆 FAIL',
    r.code === 1 && lintRow(r, 'ellipse')?.verdict === 'FAIL', r.out);
  // 悬浮/落地/地平线
  r = runFrame(artPng, '--contact', '0.40,0.30,0.60,0.60:0.80', '--json');
  ok('lint 悬浮间隙 FAIL',
    r.code === 1 && lintRow(r, 'contact-gap')?.verdict === 'FAIL', r.out);
  r = runFrame(artPng, '--contact', '0.40,0.30,0.60,0.80:0.80',
    '--horizon', '0.70', '--json');
  ok('lint 落地+地平线一致 PASS',
    r.code === 0 && lintRow(r, 'contact-gap')?.verdict === 'PASS', r.out);
  r = runFrame(artPng, '--contact', '0.40,0.20,0.60,0.50:0.50',
    '--horizon', '0.70', '--json');
  ok('lint 支撑面在地平线之上 FAIL',
    r.code === 1 && lintRow(r, 'horizon')?.verdict === 'FAIL', r.out);
  // 接触影代理: 浅色地面, 有影 PASS / 无影 FAIL
  const groundScene = shadow => (x, y) => {
    if (y > W * 0.80) {
      const inShadow = shadow && x > W * 0.38 && x < W * 0.62 && y < W * 0.86;
      return inShadow ? [70, 65, 60] : [185, 175, 155];
    }
    return articulated(x, y);
  };
  const shadowPng = write('lint-shadow.png', png(W, W, groundScene(true)));
  const noShadowPng = write('lint-noshadow.png', png(W, W, groundScene(false)));
  r = runFrame(shadowPng, '--contact', '0.40,0.30,0.60,0.80:0.80:shadow', '--json');
  ok('lint 接触影在场 PASS',
    lintRow(r, 'contact-shadow')?.verdict === 'PASS', r.out);
  r = runFrame(noShadowPng, '--contact', '0.40,0.30,0.60,0.80:0.80:shadow', '--json');
  ok('lint 接触影缺失 FAIL',
    r.code === 1 && lintRow(r, 'contact-shadow')?.verdict === 'FAIL', r.out);
  // 文字溢框: 黑 pill + 白字条, 框外同行白条 -> FAIL; 全在框内 PASS
  const textScene = overflow => (x, y) => {
    const pill = x > 30 && x < 300 && y > 30 && y < 90;
    const glyph = y > 48 && y < 72 &&
      ((x > 55 && x < 95) || (x > 120 && x < 160) || (x > 185 && x < 225));
    const outGlyph = overflow && y > 48 && y < 72 && x > 315 && x < 375;
    if (glyph || outGlyph) return [245, 245, 245];
    return pill ? [8, 8, 10] : sceneBg(x, y);
  };
  const textOkPng = write('lint-text-ok.png', png(W, W, textScene(false)));
  const textBadPng = write('lint-text-overflow.png', png(W, W, textScene(true)));
  r = runFrame(textOkPng, '--text-box', '0.055,0.055,0.59,0.18', '--json');
  ok('lint 文字在框内 PASS',
    r.code === 0 && lintRow(r, 'text-overflow')?.verdict === 'PASS', r.out);
  r = runFrame(textBadPng, '--text-box', '0.055,0.055,0.59,0.18', '--json');
  ok('lint 文字溢框 FAIL',
    r.code === 1 && lintRow(r, 'text-overflow')?.verdict === 'FAIL', r.out);
  // 光照四维审计 (2026-12-21 render-quality §5): 夜景中间调饥饿/亮景洗白/地面反光代理
  const nightStarved = write('light-night-starved.png', png(W, W, (x, y) =>
    (x % 97 < 3 && y % 89 < 3) ? [255, 40, 180] : [8, 10, 26]));
  r = runFrame(nightStarved, '--scene', 'night', '--json');
  ok('lighting 夜景中间调饥饿 FAIL',
    r.code === 1 && lintRow(r, 'lighting-midtone')?.verdict === 'FAIL', r.out);
  const nightOk = write('light-night-ok.png', png(W, W, (x, y) =>
    [40 + (x % 60), 55 + (y % 50), 95 + ((x + y) % 40)]));
  r = runFrame(nightOk, '--scene', 'night', '--json');
  ok('lighting 夜景中间调成立不误杀',
    lintRow(r, 'lighting-midtone')?.verdict === 'PASS', r.out);
  const brightWashed = write('light-bright-washed.png', png(W, W, () => [238, 232, 224]));
  r = runFrame(brightWashed, '--scene', 'bright', '--json');
  ok('lighting 亮景洗白 WARN',
    lintRow(r, 'lighting-washed')?.verdict === 'WARN', r.out);
  const groundFlat = write('light-ground-flat.png', png(W, W, (x, y) =>
    y > W * 0.6 ? [90, 92, 96] : sceneBg(x, y)));
  r = runFrame(groundFlat, '--ground-roi', '0.1,0.65,0.9,0.95',
    '--expect-reflection', '--json');
  ok('lighting 声明反光但地面无读数 WARN',
    lintRow(r, 'ground-reflection')?.verdict === 'WARN', r.out);
  const groundStreak = write('light-ground-streak.png', png(W, W, (x, y) =>
    y > W * 0.6 ? (x % 40 < 8 ? [255, 40, 160] : [30, 40, 90]) : sceneBg(x, y)));
  r = runFrame(groundStreak, '--ground-roi', '0.1,0.65,0.9,0.95',
    '--expect-reflection', '--json');
  ok('lighting 地面彩色反光条 PASS',
    lintRow(r, 'ground-reflection')?.verdict === 'PASS', r.out);
  ok('lighting 未声明 scene 不出光照判定',
    !runFrame(nightStarved, '--json').json?.[0]?.lint
      ?.some(row => row.name.startsWith('lighting-')));
  ok('lighting 坏 scene exit2',
    runFrame(nightOk, '--scene', 'dusk').code === 2);
  // 用法错误
  ok('lint subject 缺颜色 exit2',
    runFrame(artPng, '--subject', '0.2,0.2,0.8,0.8').code === 2);
  ok('lint 坏 ellipse exit2',
    runFrame(artPng, '--ellipse', '0.2,0.2,0.8,0.8').code === 2);
  ok('lint 未知 flag exit2', runFrame(artPng, '--bogus').code === 2);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
