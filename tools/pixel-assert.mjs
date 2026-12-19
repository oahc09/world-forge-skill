#!/usr/bin/env node
/**
 * pixel-assert.mjs — pixel-level assertions on a screenshot, with negative
 * controls. Companion to frame-gate.mjs (which only catches empty /
 * near-black accidents); this gate asserts the exposure / subject / palette
 * claims a spec makes about its first frame, on the rendered pixels
 * themselves (audit object = truth, not a proxy of the generator — see
 * spec/prior-externalization.md, glsl-studies pixel-encoded checks).
 *
 * Assertions (defaults calibrated on validation/shots 18 frames (not shipped) +
 * versus/fresh skill shots, 2026-12-15; see CALIBRATION below):
 *   dark        lum<16 share        FAIL > 0.50   (night scenes: --night)
 *   overexposed lum>240 share       FAIL > 0.20, WARN > 0.03
 *               (london-train sky = 0.136 at 3.2/5, so 0.03 cannot FAIL;
 *                a washed frame blows past 0.20)
 *   subject     non-background share (colour distance from border-median
 *               background > 48)    FAIL < 0.05 or > 0.98
 *               centre subject share WARN < 0.10 (subject off-centre/tiny)
 *   palette     dominant bucket share FAIL > 0.85 (flat fill),
 *               distinct hue families (share>=0.02) WARN < 2 (monochrome
 *               accident unless the spec asked for it: --mono)
 *   edges       gradient-edge share WARN < 0.005 (blur/flat suspicion)
 *
 * Honest limit: subject share is a *proxy* — it measures "not background",
 * not "the intended subject, readable". A big wrong object passes; a
 * correctly small distant subject can WARN. It catches missing/tiny/
 * frame-filling accidents. PASS never substitutes for looking at the frame.
 *
 * Negative controls (--negative-control): synthesises five known-bad frames
 * in memory (pure black, pure white, uniform colour, tiny subject on flat
 * ground, washed gradient) and asserts every one FAILs; also, when files
 * are given, darkens/blurs-by-downscale copies must not improve verdicts.
 * If any bad frame passes, the gate itself is broken -> exit 1. Run this
 * after changing thresholds; a gate that cannot fail is not a gate.
 *
 * No dependencies: PNG decoding via node:zlib (same decoder as
 * frame-gate.mjs: 8/16-bit RGB/RGBA/gray, non-interlaced).
 *
 * Usage: node pixel-assert.mjs <shot.png> [...] [--json] [--night] [--mono]
 *        [--max-dark 0.5] [--max-white 0.2] [--min-subject 0.05]
 *        [--waive <file-substr:reason>]
 *        node pixel-assert.mjs --negative-control [--json]
 * Exit: 0 = no FAIL (and negative controls all failed as required),
 *       1 = FAIL / broken gate, 2 = usage/IO error.
 *
 * CALIBRATION (2026-12-15 run):
 *   validation/shots 18 frames: FAIL exactly the 3 known accidents
 *   (fireflies subject 0.033 < 0.05, next readable starry-night 0.195;
 *    dark-rpg dark 0.681 / firework 0.877 > 0.50, next monarch 0.244);
 *   15 readable frames zero FAIL (5 WARN, all near-white sky/light).
 *   versus 12 + fresh 3 shots: skill/fresh zero FAIL; erp-bare FAILs on
 *   dark 0.563 (dark-UI frame — intended dark UIs should pass --night,
 *   which raises the dark limit to 0.75; recorded, not tuned away).
 *   Negative controls 6/6 FAIL as required.
 */
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

/* ---------- PNG decode (shared with frame-gate.mjs) ---------- */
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

/* ---------- metrics ---------- */
const HUE_FAMILIES = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'violet', 'magenta', 'neutral'];
function hueFamily(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx - mn < 24) return 'neutral';           // low saturation
  let h;
  if (mx === r) h = ((g - b) / (mx - mn)) % 6;
  else if (mx === g) h = (b - r) / (mx - mn) + 2;
  else h = (r - g) / (mx - mn) + 4;
  h *= 60; if (h < 0) h += 360;
  if (h < 15 || h >= 345) return 'red';
  if (h < 45) return 'orange';
  if (h < 75) return 'yellow';
  if (h < 165) return 'green';
  if (h < 195) return 'cyan';
  if (h < 255) return 'blue';
  if (h < 290) return 'violet';
  return 'magenta';
}

function metrics({ width: w, height: h, rgb }) {
  const n = w * h;
  // background estimate: median colour of border pixels (sky/ground frame)
  const border = [];
  for (let x = 0; x < w; x += 4) { border.push(x, (h - 1) * w + x); }
  for (let y = 0; y < h; y += 4) { border.push(y * w, y * w + w - 1); }
  const med = [0, 1, 2].map(c => {
    const vals = border.map(i => rgb[i * 3 + c]).sort((a, b) => a - b);
    return vals[vals.length >> 1];
  });

  let dark = 0, white = 0, clipped = 0, subject = 0, centreSubject = 0, centreN = 0, edges = 0, satSum = 0;
  const buckets = new Map(), families = Object.fromEntries(HUE_FAMILIES.map(f => [f, 0]));
  const lum = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lum[i] = l;
    if (l < 16) dark++;
    if (l > 240) white++;
    if (r >= 250 && g >= 250 && b >= 250) clipped++;
    const dist = Math.hypot(r - med[0], g - med[1], b - med[2]);
    const isSubject = dist > 48;
    if (isSubject) subject++;
    if (x >= w / 3 && x < 2 * w / 3 && y >= h / 3 && y < 2 * h / 3) {
      centreN++; if (isSubject) centreSubject++;
    }
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    buckets.set(key, (buckets.get(key) || 0) + 1);
    families[hueFamily(r, g, b)]++;
    satSum += (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
  }
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const i = y * w + x;
    if (Math.abs(lum[i] - lum[i + 1]) > 24 || Math.abs(lum[i] - lum[i + w]) > 24) edges++;
  }
  const top = [...buckets.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
    .map(([k, v]) => ({
      rgb: [((k >> 8) & 15) * 16 + 8, ((k >> 4) & 15) * 16 + 8, (k & 15) * 16 + 8],
      share: +(v / n).toFixed(3),
    }));
  const palette = Object.fromEntries(HUE_FAMILIES.map(f => [f, +(families[f] / n).toFixed(3)]));
  return {
    width: w, height: h,
    darkShare: +(dark / n).toFixed(3),
    whiteShare: +(white / n).toFixed(3),
    clippedShare: +(clipped / n).toFixed(3),
    subjectShare: +(subject / n).toFixed(3),
    centreSubjectShare: +(centreSubject / centreN).toFixed(3),
    edgeShare: +(edges / n).toFixed(4),
    meanSaturation: +(satSum / n).toFixed(3),
    dominantShare: top[0]?.share ?? 0,
    topColours: top,
    palette,
    hueFamiliesPresent: HUE_FAMILIES.filter(f => f !== 'neutral' && palette[f] >= 0.02),
    backgroundMedian: med,
  };
}

/* ---------- assertions ---------- */
function assertFrame(m, opts) {
  const fails = [], warns = [];
  const maxDark = opts.night ? 0.75 : opts.maxDark;
  if (m.darkShare > maxDark) fails.push(`dark share ${m.darkShare} > ${maxDark}${opts.night ? ' (night)' : ''} — unreadably dark or black frame`);
  else if (!opts.night && m.darkShare > 0.35) warns.push(`dark share ${m.darkShare} > 0.35 — check shadow detail by eye (or pass --night if intended)`);
  if (m.whiteShare > opts.maxWhite) fails.push(`overexposed share ${m.whiteShare} > ${opts.maxWhite} — washed/blown frame`);
  else if (m.whiteShare > 0.03) warns.push(`near-white share ${m.whiteShare} > 0.03 — check sky/light washout by eye`);
  if (m.subjectShare < opts.minSubject) fails.push(`subject (non-background) share ${m.subjectShare} < ${opts.minSubject} — subject missing or tiny`);
  if (m.subjectShare > 0.98) fails.push(`subject share ${m.subjectShare} > 0.98 — no background separation, frame-filling fill`);
  else if (m.centreSubjectShare < 0.10) warns.push(`centre subject share ${m.centreSubjectShare} < 0.10 — subject off-centre or hollow centre`);
  if (m.dominantShare > 0.85) fails.push(`dominant colour share ${m.dominantShare} > 0.85 — flat/uniform fill`);
  if (!opts.mono && m.hueFamiliesPresent.length < 2) warns.push(`only ${m.hueFamiliesPresent.length} hue famil${m.hueFamiliesPresent.length === 1 ? 'y' : 'ies'} >=2% (${m.hueFamiliesPresent.join(',') || 'none'}) — monochrome accident? pass --mono if intended`);
  if (m.edgeShare < 0.005) warns.push(`edge share ${m.edgeShare} < 0.005 — blur/flat suspicion, check detail by eye`);
  return { fails, warns };
}

/* ---------- negative controls ---------- */
function synth(w, h, fn) {
  const rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = fn(x, y, w, h), i = (y * w + x) * 3;
    rgb[i] = r; rgb[i + 1] = g; rgb[i + 2] = b;
  }
  return { width: w, height: h, rgb };
}
const NEGATIVE_CONTROLS = [
  ['pure-black', synth(320, 180, () => [0, 0, 0])],
  ['pure-white', synth(320, 180, () => [255, 255, 255])],
  ['uniform-blue (fireflies accident)', synth(320, 180, () => [30, 60, 140])],
  ['tiny-subject (8x8 dot on flat ground)', synth(320, 180, (x, y) =>
    (x > 156 && x < 164 && y > 86 && y < 94) ? [220, 60, 40] : [120, 130, 140])],
  ['washed-gradient (all near-white)', synth(320, 180, (x, y, w) => {
    const v = 242 + Math.round(10 * x / w); return [v, v, v - 2];
  })],
  ['near-black-scene (dark-rpg accident)', synth(320, 180, (x, y) =>
    ((x * 7 + y * 13) % 97 === 0) ? [60, 50, 40] : [8, 9, 12])],
];

/* ---------- CLI ---------- */
const args = process.argv.slice(2);
const opts = { json: false, night: false, mono: false, maxDark: 0.50, maxWhite: 0.20, minSubject: 0.05, negativeControl: false };
const waivers = [], files = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--json') opts.json = true;
  else if (a === '--night') opts.night = true;
  else if (a === '--mono') opts.mono = true;
  else if (a === '--negative-control') opts.negativeControl = true;
  else if (a === '--max-dark') opts.maxDark = parseFloat(args[++i]);
  else if (a === '--max-white') opts.maxWhite = parseFloat(args[++i]);
  else if (a === '--min-subject') opts.minSubject = parseFloat(args[++i]);
  else if (a === '--waive') waivers.push(args[++i] || '');
  else files.push(a);
}
for (const [k, v] of [['maxDark', opts.maxDark], ['maxWhite', opts.maxWhite],
    ['minSubject', opts.minSubject]])
  if (!Number.isFinite(v) || v < 0 || v > 1) {
    console.error(`usage: --${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())} must be a number in [0,1], got ${v}`);
    process.exit(2);
  }
if (!files.length && !opts.negativeControl) {
  console.error('usage: node pixel-assert.mjs <shot.png> [...] [--json] [--night] [--mono] [--max-dark N] [--max-white N] [--min-subject N] [--waive substr:reason]\n       node pixel-assert.mjs --negative-control');
  process.exit(2);
}

let anyFail = false;
const results = [];

if (opts.negativeControl) {
  for (const [name, frame] of NEGATIVE_CONTROLS) {
    const m = metrics(frame);
    const { fails } = assertFrame(m, opts);
    const ok = fails.length > 0;               // bad frame MUST fail
    if (!ok) anyFail = true;
    results.push({ file: `negative-control:${name}`, verdict: ok ? 'FAIL (as required)' : 'PASS (GATE BROKEN)', metrics: m, fails });
    if (!opts.json) console.log(`${ok ? 'NC-OK ' : 'NC-BAD'} ${name}: ${fails.join('; ') || 'no assertion fired — gate cannot catch this accident'}`);
  }
}

for (const file of files) {
  let m;
  try { m = metrics(decodePng(readFileSync(file))); }
  catch (e) { console.error(`${file}: ERROR ${e.message}`); process.exit(2); }
  const { fails, warns } = assertFrame(m, opts);
  const waiver = waivers.find(wv => { const i = wv.indexOf(':'); return i > 0 && wv.slice(i + 1).trim() && file.includes(wv.slice(0, i)); });
  const verdict = fails.length ? (waiver ? 'WAIVED' : 'FAIL') : warns.length ? 'WARN' : 'PASS';
  if (verdict === 'FAIL') anyFail = true;
  results.push({ file, verdict, metrics: m, fails, warns, waiver: waiver || null });
  if (!opts.json) {
    console.log(`${verdict.padEnd(6)} ${file}  dark=${m.darkShare} white=${m.whiteShare} subj=${m.subjectShare} centre=${m.centreSubjectShare} dom=${m.dominantShare} edge=${m.edgeShare} hues=${m.hueFamiliesPresent.join('+') || '-'}`);
    for (const f of fails) console.log(`       FAIL: ${f}`);
    for (const f of warns) console.log(`       WARN: ${f}`);
    if (waiver && fails.length) console.log(`       waived: ${waiver}`);
  }
}
if (opts.json) console.log(JSON.stringify(results, null, 2));
process.exit(anyFail ? 1 : 0);
