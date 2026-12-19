#!/usr/bin/env node
/**
 * frame-gate.mjs — executable first-frame screenshot gate.
 *
 * Catches the first-frame accidents that numeric/code audits passed in the
 * 2026-12-14 expanded test (18 screenshots, validation/shots/ — calibration set not shipped):
 *   empty   uniform/blank frame   (batch1-fireflies 1.0/5: pure blue + UI)
 *   black   near-black frame      (batch5-firework 1.7/5: tube interior,
 *                                  batch2-dark-rpg 2.1/5: unreadably dark)
 *   washed  near-white share      WARN only — see calibration note below.
 *
 * Calibration on those 18 frames (thresholds sit in the observed gaps):
 *   empty:  fireflies dominant-colour share 0.787, centre luminance SD 1.7;
 *           next frames 0.584 / 22.3  -> FAIL if dom > 0.65 or centreSD < 8.
 *   black:  firework dark(<16) share 0.877, dark-rpg 0.681;
 *           next frame (monarch, readable) 0.244 -> FAIL if dark > 0.50.
 *   washed: london-train (3.2/5, batch best tier) has near-white 0.136 from
 *           sky, demolition/great-wave ~0.035. A hard near-white FAIL (as in
 *           cocosairjs-game-skills quality-gates, tuned for HUD scenes) would
 *           false-fail good world frames, so this is WARN > 0.03 only.
 *
 * Honest limit: this gate cannot tell whether the *subject* is readable
 * (e.g. a present-but-tiny climber, a panel eating a third of the frame).
 * It removes empty/black accidents automatically; the human/agent eye on
 * the screenshot is still required for subject readability and five-dim
 * scoring. PASS here never substitutes for looking at the frame.
 *
 * No dependencies: PNG decoding via node:zlib (8/16-bit RGB/RGBA/gray,
 * non-interlaced — what Playwright/Chromium screenshots produce).
 *
 * Usage: node frame-gate.mjs <shot.png> [more.png ...] [--json]
 *        [--waive <file-substr:reason>]   explicit waiver, printed
 * Exit: 0 = no FAIL, 1 = at least one FAIL, 2 = usage/IO error.
 */
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

function decodePng(buf) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) if (buf[i] !== sig[i]) throw new Error('not a PNG file');
  let off = 8, width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (interlace !== 0) throw new Error('interlaced PNG not supported; re-capture non-interlaced');
  if (bitDepth !== 8 && bitDepth !== 16) throw new Error(`unsupported PNG bit depth ${bitDepth}`);
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`unsupported PNG color type ${colorType} (palette PNGs: re-capture as RGB)`);
  const bps = bitDepth / 8, bpp = channels * bps, stride = width * bpp;
  const raw = inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(height * stride);
  let p = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[p++];
    const row = raw.subarray(p, p + stride); p += stride;
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= bpp ? prev[x - bpp] : 0;
      let v = row[x];
      if (filter === 1) v = (v + a) & 0xff;
      else if (filter === 2) v = (v + b) & 0xff;
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
      } else if (filter !== 0) throw new Error(`unknown PNG filter ${filter}`);
      cur[x] = v;
    }
  }
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const s = i * bpp;
    if (colorType === 0 || colorType === 4) rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = out[s];
    else {
      rgb[i * 3] = out[s];
      rgb[i * 3 + 1] = out[s + bps];
      rgb[i * 3 + 2] = out[s + 2 * bps];
    }
  }
  return { width, height, rgb };
}

function metrics({ width: w, height: h, rgb }) {
  const n = w * h;
  let sum = 0, dark = 0, white = 0;
  const buckets = new Map();
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lum[i] = l; sum += l;
    if (l < 16) dark++;
    if (l > 240) white++;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    buckets.set(key, (buckets.get(key) || 0) + 1);
  }
  let dom = 0;
  for (const v of buckets.values()) if (v > dom) dom = v;
  let cs = 0, cn = 0;
  for (let y = (h / 3) | 0; y < ((2 * h) / 3) | 0; y++)
    for (let x = (w / 3) | 0; x < ((2 * w) / 3) | 0; x++) { cs += lum[y * w + x]; cn++; }
  const cm = cs / cn;
  let cv = 0;
  for (let y = (h / 3) | 0; y < ((2 * h) / 3) | 0; y++)
    for (let x = (w / 3) | 0; x < ((2 * w) / 3) | 0; x++) cv += (lum[y * w + x] - cm) ** 2;
  return {
    meanLum: +(sum / n).toFixed(1),
    darkShare: +(dark / n).toFixed(3),
    whiteShare: +(white / n).toFixed(3),
    dominantShare: +(dom / n).toFixed(3),
    centreSD: +Math.sqrt(cv / cn).toFixed(1),
  };
}

const args = process.argv.slice(2);
const json = args.includes('--json');
const waivers = [];
const files = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--json') continue;
  if (args[i] === '--waive') { waivers.push(args[++i] || ''); continue; }
  files.push(args[i]);
}
if (!files.length) { console.error('usage: node frame-gate.mjs <shot.png> [...] [--json] [--waive substr:reason]'); process.exit(2); }

let anyFail = false;
const results = [];
for (const file of files) {
  let m;
  try { m = metrics(decodePng(readFileSync(file))); }
  catch (e) { console.error(`${file}: ERROR ${e.message}`); process.exit(2); }
  const fails = [], warns = [];
  if (m.dominantShare > 0.65 || m.centreSD < 8) fails.push(`empty/uniform frame (dominant ${m.dominantShare}, centreSD ${m.centreSD})`);
  if (m.darkShare > 0.50) fails.push(`near-black frame (dark share ${m.darkShare}, mean lum ${m.meanLum})`);
  if (m.whiteShare > 0.03) warns.push(`near-white share ${m.whiteShare} — check washed-out sky/light by eye`);
  const waiver = waivers.find(wv => { const i = wv.indexOf(':'); return i > 0 && wv.slice(i + 1).trim() && file.includes(wv.slice(0, i)); });
  const verdict = fails.length ? (waiver ? 'WAIVED' : 'FAIL') : warns.length ? 'WARN' : 'PASS';
  if (verdict === 'FAIL') anyFail = true;
  results.push({ file, verdict, metrics: m, fails, warns, waiver: waiver || null });
  if (!json) {
    console.log(`${verdict.padEnd(6)} ${file}  mean=${m.meanLum} dark=${m.darkShare} white=${m.whiteShare} dom=${m.dominantShare} centreSD=${m.centreSD}`);
    for (const f of fails) console.log(`       FAIL: ${f}`);
    for (const f of warns) console.log(`       WARN: ${f}`);
    if (waiver && fails.length) console.log(`       waived: ${waiver}`);
  }
}
if (json) console.log(JSON.stringify(results, null, 2));
process.exit(anyFail ? 1 : 0);
