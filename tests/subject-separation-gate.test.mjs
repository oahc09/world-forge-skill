#!/usr/bin/env node
// subject-separation-gate 负对照单测: node tests/subject-separation-gate.test.mjs
// 合成样本 spawn 子进程跑 exact CLI: 埋背景/占幅过小/同色伪装必须 FAIL,
// 好图 PASS, 平涂大主体仅 WARN(细节非地板), auto 封顶 WARN/无主体 FAIL。
// 零依赖, PNG 由本文件内最小编码器生成。真图校准见
// validation/upgrade-20261219/B/report.md (校准图不随包分发)。
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const gate = join(dirname(fileURLToPath(import.meta.url)),
  '..', 'tools', 'subject-separation-gate.mjs');
const dir = mkdtempSync(join(tmpdir(), 'wf-sep-'));
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('ok  ', name); }
  else { fail++; console.log('FAIL', name, extra); }
};
function run(...args) {
  const r = spawnSync(process.execPath, [gate, ...args], { encoding: 'utf8' });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* text mode */ }
  return { code: r.status, out: r.stdout + r.stderr, json };
}

// 最小 PNG 编码器 (RGB8, filter 0), 同 gates.test.mjs 模式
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
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}
const W = 320, H = 240;
function write(name, px) {
  const p = join(dir, name);
  writeFileSync(p, png(W, H, px));
  return p;
}
// 背景: 冷色渐变 + 轻纹理; 主体: 暖红圆 + 内细节环纹
const bg = (x, y) => [70 + (y / H) * 40, 110 + (y / H) * 30, 150 - (y / H) * 30]
  .map((v, i) => Math.round(v + ((x * 7 + y * 13 + i * 31) % 9) - 4));
const subjectPx = (cx, cy, r, flat = false) => (x, y) => {
  const d = Math.hypot(x - cx, y - cy);
  if (d > r) return bg(x, y);
  if (flat) return [205, 60, 40];
  const ring = Math.sin(d * 0.55) > 0 ? 1 : 0.72;
  const shade = 1 - 0.35 * (d / r);
  return [Math.round(215 * ring * shade), Math.round(70 * ring * shade),
          Math.round(45 * ring * shade)];
};

// 1. 好图: 大主体强分离 -> PASS
{
  const p = write('good.png', subjectPx(160, 120, 70));
  const r = run(p, '--subject', '0.28,0.21,0.72,0.79', '--json');
  ok('good PASS', r.code === 0 && r.json?.verdict === 'PASS', r.out);
}
// 2. 占幅过小: 同主体缩到 ~1% -> FAIL
{
  const p = write('tiny.png', subjectPx(160, 120, 11));
  const r = run(p, '--subject', '0.465,0.455,0.535,0.545', '--json');
  ok('tiny FAIL', r.code === 1 && r.json?.verdict === 'FAIL', r.out);
  ok('tiny occupancy row FAIL',
    r.json?.rows?.find(x => x.name === 'occupancy')?.verdict === 'FAIL', r.out);
}
// 3. 同色伪装: 主体色≈背景色 -> FAIL separation
{
  const p = write('camo.png', (x, y) => {
    const d = Math.hypot(x - 160, y - 120);
    if (d > 70) return bg(x, y);
    const b = bg(x, y);
    return [b[0] + 6, b[1] + 4, b[2] - 5]; // ΔE 小移
  });
  const r = run(p, '--subject', '0.28,0.21,0.72,0.79', '--json');
  ok('camouflage FAIL', r.code === 1 && r.json?.verdict === 'FAIL', r.out);
  ok('camouflage separation row FAIL',
    r.json?.rows?.find(x => x.name === 'separation')?.verdict === 'FAIL', r.out);
}
// 4. 埋背景: 主体纹理=背景纹理延续, 仅微亮 -> FAIL
{
  const pat = (x, y) => {
    const v = ((x >> 3) + (y >> 3)) % 2 ? 0 : 26;
    return [86 + v, 118 + v, 138 + v];
  };
  const p = write('buried.png', (x, y) => {
    const d = Math.hypot(x - 160, y - 120);
    const c = pat(x, y);
    return d <= 70 ? [c[0] + 9, c[1] + 9, c[2] + 9] : c;
  });
  const r = run(p, '--subject', '0.28,0.21,0.72,0.79', '--json');
  ok('buried FAIL', r.code === 1 && r.json?.verdict === 'FAIL', r.out);
}
// 5. 平涂大主体: 分离强但无内细节 -> WARN 非 FAIL (细节不是地板)
{
  const p = write('flat.png', subjectPx(160, 120, 70, true));
  const r = run(p, '--subject', '0.28,0.21,0.72,0.79', '--json');
  ok('flat blob WARN not FAIL', r.code === 0 && r.json?.verdict === 'WARN', r.out);
  ok('flat interiorDetail WARN',
    r.json?.rows?.find(x => x.name === 'interiorDetail')?.verdict === 'WARN', r.out);
}
// 6. auto 无主体: 纯渐变 -> FAIL
{
  const p = write('empty.png', bg);
  const r = run(p, '--json');
  ok('auto empty FAIL', r.code === 1 && r.json?.verdict === 'FAIL', r.out);
}
// 7. auto 好图: 封顶 WARN (可能选错主体, 不许 PASS)
{
  const p = write('good2.png', subjectPx(160, 120, 70));
  const r = run(p, '--json');
  ok('auto good capped WARN', r.code === 0 && r.json?.verdict === 'WARN', r.out);
}
// 8. waive: 伪装图显式豁免 -> WAIVED exit 0 且打印理由
{
  const p = join(dir, 'camo.png');
  const r = run(p, '--subject', '0.28,0.21,0.72,0.79', '--waive', 'intentional camo study');
  ok('waive WAIVED', r.code === 0 && r.out.includes('WAIVED') &&
    r.out.includes('intentional camo study'), r.out);
}
// 9. PPM 输入好图 -> PASS
{
  const px = subjectPx(160, 120, 70);
  const body = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = px(x, y), o = (y * W + x) * 3;
    body[o] = c[0]; body[o + 1] = c[1]; body[o + 2] = c[2];
  }
  const p = join(dir, 'good.ppm');
  writeFileSync(p, Buffer.concat([Buffer.from(`P6\n${W} ${H}\n255\n`), body]));
  const r = run(p, '--subject', '0.28,0.21,0.72,0.79', '--json');
  ok('ppm good PASS', r.code === 0 && r.json?.verdict === 'PASS', r.out);
}
// 10. 用法错误: 坏 bbox / 缺文件 -> exit 2
{
  const p = join(dir, 'good.png');
  ok('bad bbox exit2', run(p, '--subject', '0.9,0.9,0.1,0.1').code === 2);
  ok('missing file exit2', run(join(dir, 'nope.png')).code === 2);
  ok('no args exit2', run().code === 2);
}

rmSync(dir, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
