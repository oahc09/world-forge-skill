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
 * Composition / silhouette lint (2026-12-20, Astra-72h 10-case defects:
 * boss blob, continent-as-lotus-leaf, vinyl ellipse, floating rider,
 * title overflow, black block). Spec-first: every check beyond the
 * always-on black-block rectangle needs a declared input from the
 * object spec / declare block; undeclared = not judged (never PASS by
 * omission — the row simply does not exist and the caller must not
 * claim it). Rows land in `lint[]` (JSON) and as FAIL/WARN lines.
 *   blackBlock  largest flat-dark (cell mean lum<32, sd<10 on an
 *               80-col grid) axis-aligned rectangle whose top edge is
 *               below 20% of frame height (night sky band excluded).
 *               FAIL share>0.08, WARN>0.05. Calibration (measured,
 *               72h frames n=20): 06-skill black block 0.117, next
 *               skill frame 05 space 0.044, all others <=0.007.
 *               Legit dark wall/cave: --dark-block-ok <reason>.
 *   silhouette  --subject bbox + --subject-color rrggbb [--color-tol 48]
 *               [--expect-parts N] [--expect-holes N]
 *               [--round-ok <reason>]. Mask = colour distance < tol in
 *               bbox; reports components / largest share / enclosed
 *               holes (negative space) / solidity (area/convex hull)
 *               / boundary complexity / moment-ellipse IoU / mirror
 *               IoU on the hole-filled largest component, smoothed.
 *               Blob FAIL: ellipseIoU>=0.70 and solidity>=0.75 while
 *               the spec declares >=2 identity parts that should read
 *               in silhouette (boss 0.81/0.82, continent 0.73/0.79;
 *               articulated robot 0.44/0.57, snowboarder 0.47/0.71 —
 *               measured on 72h frames, thresholds tuned in the gap).
 *               Without --expect-parts the same shape is WARN only;
 *               genuinely round subjects (planet/vinyl/wheel) declare
 *               --round-ok. Mask untrustworthy (share <0.03/>0.90 or
 *               largest component <0.35 of mask) = WARN UNVERIFIED,
 *               no blob verdict. Holes < --expect-holes = FAIL
 *               (declared negative space filled in). Mirror IoU>0.92
 *               with parts declared = WARN (standing-symmetric pose).
 *               This measures "single smooth ellipse", NOT
 *               nameability — 剪影可命名 stays an eyeball judgement
 *               (spec/object-analysis.md §4 关1).
 *   ellipse     --ellipse x0,y0,x1,y1:expectedWoverH (repeatable).
 *               Circle facing camera = 1, tilted disc = 1/cos(tilt)
 *               for a floor disc etc. Relative deviation FAIL>0.18,
 *               WARN>0.10 (vinyl 03: measured 0.74 vs 1.0, dev 0.26).
 *   contact     --contact x0,y0,x1,y1:groundY[:shadow] (repeatable).
 *               Floating gap = groundY - y1: FAIL>0.03, WARN>0.015
 *               (rider 02: feet 0.67 vs support 0.80). With :shadow,
 *               contact-shadow proxy: mean lum of the strip under the
 *               box at groundY vs flanking strips; darkening <4 FAIL,
 *               <10 WARN. Proxy only — dark ground hides real shadows,
 *               declare :shadow only where the ground is light.
 *   horizon     --horizon y: a declared contact support above the
 *               horizon (groundY < y-0.01) = FAIL (perspective
 *               inconsistency). Vanishing-point checks need declared
 *               line pairs and are NOT implemented (PARTIAL).
 *   textBox     --text-box x0,y0,x1,y1 (repeatable). Panel colour =
 *               dominant colour in box, ink = pixels far from panel;
 *               ink-coloured pixels in the side bands on the same text
 *               line outside the box / ink inside: FAIL ratio>0.03
 *               (title 08 "self" outside the pill), WARN>0.01. Ink
 *               hugging the inner border = WARN (padding eaten).
 *
 * Lighting four-dim audit (2026-12-21, user-named gap vs Astra:
 * lighting / ground reflection / shadow / model detail; spec
 * render-quality.md §5). Pixel metrics always reported in JSON
 * (p5/p50/p95 lum01, lumStd01, satMean, dark08Share, edgeDensity,
 * flatNeigh). Verdicts only with a declared scene class, because
 * night and bright-pastel frames need opposite bands:
 *   --scene night   midtone starvation FAIL p50<0.09 or
 *                   dark08Share>0.42; oversaturation WARN
 *                   satMean>0.62. Calibrated n=3 vs Astra refs:
 *                   05 gas ours p50=0.078/dark08=0.509/sat=0.649
 *                   vs Astra 0.150/0.156/0.552 (FAIL/WARN correct);
 *                   01 globe ours 0.106/0.193/0.578 passes (its gap
 *                   is detail/flat, not midtone).
 *   --scene bright  washed contrast WARN lumStd01<0.12 or
 *                   satMean<0.20 (07 hamster ours 0.116/0.179 vs
 *                   Astra 0.143/0.232). WARN only: pastel intent
 *                   can be legitimate, eyeball decides.
 *   detail          flatNeigh>0.86 WARN (01 ours 0.878 vs Astra
 *                   0.824; 07 0.839 vs 0.837 no warn — detail gap
 *                   there is form, not pixel flatness). Edge
 *                   density reported, never verdicted alone:
 *                   rain/noise inflates it (05 ours 0.108 > Astra
 *                   0.074 while reading worse).
 *   --ground-roi x0,y0,x1,y1 [--expect-reflection]
 *                   ground ROI lum/sat/edge reported; with
 *                   --expect-reflection, WARN if ROI satMean<0.15
 *                   and edgeDensity<0.01 (reflection not reading
 *                   as coloured streaks). Proxy only — alignment
 *                   of streaks to sources stays eyeball.
 *   shadow          reuse --contact ...:shadow (contact proxy)
 *                   plus declared shadow texel budget in spec §5;
 *                   this gate does not measure penumbra quality.
 * Thresholds are tuned starting bands from n=3, PARTIAL until more
 * reference pairs calibrate them. Undeclared scene = metrics only,
 * no lighting verdict claimed.
 *
 * No dependencies: PNG decoding via node:zlib (8/16-bit RGB/RGBA/gray,
 * non-interlaced — what Playwright/Chromium screenshots produce).
 *
 * Usage: node frame-gate.mjs <shot.png> [more.png ...] [--json]
 *        [--waive <file-substr:reason>]   explicit waiver, printed
 *        [lint declarations above; apply to every file given]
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
  // black block: largest flat-dark rectangle below the sky band.
  const gw = Math.max(8, Math.min(80, (w / 4) | 0));
  const gh = Math.max(8, Math.min(80, Math.round(gw * h / w)));
  const flat = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const x0 = (gx * w / gw) | 0, x1 = Math.max(x0 + 1, ((gx + 1) * w / gw) | 0);
    const y0 = (gy * h / gh) | 0, y1 = Math.max(y0 + 1, ((gy + 1) * h / gh) | 0);
    let s = 0, s2 = 0, c = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const l = lum[y * w + x]; s += l; s2 += l * l; c++;
    }
    const mean = s / c, sd = Math.sqrt(Math.max(0, s2 / c - mean * mean));
    if (mean < 32 && sd < 10) flat[gy * gw + gx] = 1;
  }
  let blockShare = 0, blockBox = null;
  const heights = new Int32Array(gw);
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++)
      heights[gx] = flat[gy * gw + gx] ? heights[gx] + 1 : 0;
    for (let gx = 0; gx < gw; gx++) {
      let mh = Infinity;
      for (let gx2 = gx; gx2 < gw; gx2++) {
        mh = Math.min(mh, heights[gx2]);
        if (!mh) break;
        const top = (gy - mh + 1) / gh;
        if (top < 0.20) continue;
        const share = mh * (gx2 - gx + 1) / (gw * gh);
        if (share > blockShare) {
          blockShare = share;
          blockBox = [+(gx / gw).toFixed(3), +top.toFixed(3),
                      +((gx2 + 1) / gw).toFixed(3), +((gy + 1) / gh).toFixed(3)];
        }
      }
    }
  }
  // lighting four-dim pixel metrics (spec/render-quality.md §5)
  const sorted = Float32Array.from(lum).sort();
  const pct = q => sorted[Math.min(n - 1, Math.floor(q * n))] / 255;
  let satSum = 0, dark08 = 0, lumSq = 0;
  const mean01 = sum / n / 255;
  for (let i = 0; i < n; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    satSum += mx > 0 ? (mx - mn) / mx : 0;
    if (lum[i] < 0.08 * 255) dark08++;
    lumSq += (lum[i] / 255 - mean01) ** 2;
  }
  let edgeN = 0, edgeHit = 0, flatHit = 0;
  const step = Math.max(1, Math.round(w / 800));
  for (let y = 0; y < h; y += step) for (let x = 0; x + step < w; x += step) {
    const i = y * w + x, j = i + step;
    edgeN++;
    if (Math.abs(lum[j] - lum[i]) > 0.08 * 255) edgeHit++;
    const md = Math.abs(rgb[j * 3] - rgb[i * 3]) +
      Math.abs(rgb[j * 3 + 1] - rgb[i * 3 + 1]) +
      Math.abs(rgb[j * 3 + 2] - rgb[i * 3 + 2]);
    if (md < 12) flatHit++;
  }
  return {
    meanLum: +(sum / n).toFixed(1),
    p5Lum01: +pct(0.05).toFixed(3), p50Lum01: +pct(0.50).toFixed(3),
    p95Lum01: +pct(0.95).toFixed(3),
    lumStd01: +Math.sqrt(lumSq / n).toFixed(3),
    satMean: +(satSum / n).toFixed(3),
    dark08Share: +(dark08 / n).toFixed(3),
    edgeDensity: +(edgeHit / Math.max(1, edgeN)).toFixed(4),
    flatNeigh: +(flatHit / Math.max(1, edgeN)).toFixed(3),
    darkShare: +(dark / n).toFixed(3),
    whiteShare: +(white / n).toFixed(3),
    dominantShare: +(dom / n).toFixed(3),
    centreSD: +Math.sqrt(cv / cn).toFixed(1),
    blackBlockShare: +blockShare.toFixed(3),
    blackBlockBox: blockBox,
  };
}

// ---------- composition / silhouette lint (declared inputs) ----------
const lumAt = (rgb, i) =>
  0.2126 * rgb[i * 3] + 0.7152 * rgb[i * 3 + 1] + 0.0722 * rgb[i * 3 + 2];
const distRgb = (rgb, i, c) => Math.hypot(
  rgb[i * 3] - c[0], rgb[i * 3 + 1] - c[1], rgb[i * 3 + 2] - c[2]);
const boxPx = (box, w, h) => [
  Math.max(0, Math.floor(box[0] * w)), Math.max(0, Math.floor(box[1] * h)),
  Math.min(w, Math.ceil(box[2] * w)), Math.min(h, Math.ceil(box[3] * h))];

function silhouetteRow(img, decl) {
  const { width: w, height: h, rgb } = img;
  const [bx0, by0, bx1, by1] = boxPx(decl.subject, w, h);
  const bw = bx1 - bx0, bh = by1 - by0;
  if (bw < 8 || bh < 8) throw new Error('--subject bbox too small (<8px side)');
  const mask = new Uint8Array(w * h);
  let maskPx = 0;
  for (let y = by0; y < by1; y++) for (let x = bx0; x < bx1; x++) {
    const i = y * w + x;
    if (distRgb(rgb, i, decl.subjectColor) < decl.colorTol) { mask[i] = 1; maskPx++; }
  }
  const maskShare = maskPx / (bw * bh);
  // components of mask (4-connected, inside bbox)
  const seen = new Uint8Array(w * h);
  const comps = [];
  const stack = [];
  for (let s = by0 * w + bx0; s < by1 * w; s++) {
    const sx = s % w;
    if (sx < bx0 || sx >= bx1 || !mask[s] || seen[s]) continue;
    let count = 0; const px = [];
    stack.length = 0; stack.push(s); seen[s] = 1;
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i / w) | 0;
      count++; px.push(i);
      if (x > bx0 && mask[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack.push(i - 1); }
      if (x < bx1 - 1 && mask[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack.push(i + 1); }
      if (y > by0 && mask[i - w] && !seen[i - w]) { seen[i - w] = 1; stack.push(i - w); }
      if (y < by1 - 1 && mask[i + w] && !seen[i + w]) { seen[i + w] = 1; stack.push(i + w); }
    }
    comps.push({ count, px });
  }
  comps.sort((a, b) => b.count - a.count);
  const largestShare = maskPx && comps.length ? comps[0].count / maskPx : 0;
  const sigComps = comps.filter(c => c.count >= 0.02 * maskPx).length;
  // enclosed holes: background components not touching the bbox border
  const bgSeen = new Uint8Array(w * h);
  let holes = 0, holePx = 0;
  for (let y = by0; y < by1; y++) for (let x = bx0; x < bx1; x++) {
    const s = y * w + x;
    if (mask[s] || bgSeen[s]) continue;
    let count = 0, touches = false;
    stack.length = 0; stack.push(s); bgSeen[s] = 1;
    while (stack.length) {
      const i = stack.pop(), cx = i % w, cy = (i / w) | 0;
      count++;
      if (cx === bx0 || cx === bx1 - 1 || cy === by0 || cy === by1 - 1) touches = true;
      if (cx > bx0 && !mask[i - 1] && !bgSeen[i - 1]) { bgSeen[i - 1] = 1; stack.push(i - 1); }
      if (cx < bx1 - 1 && !mask[i + 1] && !bgSeen[i + 1]) { bgSeen[i + 1] = 1; stack.push(i + 1); }
      if (cy > by0 && !mask[i - w] && !bgSeen[i - w]) { bgSeen[i - w] = 1; stack.push(i - w); }
      if (cy < by1 - 1 && !mask[i + w] && !bgSeen[i + w]) { bgSeen[i + w] = 1; stack.push(i + w); }
    }
    if (!touches && count > 0.001 * bw * bh) { holes++; holePx += count; }
  }
  const base = {
    maskShareInBox: +maskShare.toFixed(3), components: sigComps,
    largestShare: +largestShare.toFixed(3), holes,
    holeShareInBox: +(holePx / (bw * bh)).toFixed(3),
  };
  if (maskShare < 0.03 || maskShare > 0.90 || largestShare < 0.35) {
    return [{ name: 'silhouette', verdict: 'WARN', metrics: base,
      detail: `mask 不可信 (占框=${base.maskShareInBox} 最大连通域占mask=${base.largestShare}); ` +
        'UNVERIFIED 不判团块 — 检查 --subject/--subject-color 声明' }];
  }
  // filled largest component, downsampled (majority) for shape metrics
  const largest = new Uint8Array(w * h);
  for (const i of comps[0].px) largest[i] = 1;
  const outside = new Uint8Array(w * h);
  stack.length = 0;
  for (let x = bx0; x < bx1; x++) { stack.push(by0 * w + x, (by1 - 1) * w + x); }
  for (let y = by0; y < by1; y++) { stack.push(y * w + bx0, y * w + bx1 - 1); }
  for (const s of stack) if (!largest[s]) outside[s] = 1;
  while (stack.length) {
    const i = stack.pop(), x = i % w, y = (i / w) | 0;
    if (largest[i]) continue;
    const nb = [];
    if (x > bx0) nb.push(i - 1);
    if (x < bx1 - 1) nb.push(i + 1);
    if (y > by0) nb.push(i - w);
    if (y < by1 - 1) nb.push(i + w);
    for (const j of nb) if (!largest[j] && !outside[j]) { outside[j] = 1; stack.push(j); }
  }
  const cell = Math.max(2, Math.round(Math.min(bw, bh) / 55));
  const gw = Math.floor(bw / cell), gh = Math.floor(bh / cell);
  const cells = new Set();
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    let c = 0;
    for (let dy = 0; dy < cell; dy++) for (let dx = 0; dx < cell; dx++)
      if (!outside[(by0 + gy * cell + dy) * w + bx0 + gx * cell + dx]) c++;
    if (c > cell * cell / 2) cells.add(gy * gw + gx);
  }
  const area = cells.size;
  let per = 0, cx = 0, cy = 0;
  for (const i of cells) {
    const x = i % gw, y = (i / gw) | 0;
    cx += x; cy += y;
    if (!cells.has(i - 1) || !cells.has(i + 1) ||
        !cells.has(i - gw) || !cells.has(i + gw)) per++;
  }
  cx /= area; cy /= area;
  // convex hull (monotone chain) over cell centres
  const pts = [...cells].map(i => [i % gw, (i / gw) | 0])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  for (let k = pts.length - 1; k >= 0; k--) {
    const p = pts[k];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
  let hullArea = 0;
  for (let k = 0; k < hull.length; k++) {
    const [x1, y1] = hull[k], [x2, y2] = hull[(k + 1) % hull.length];
    hullArea += x1 * y2 - x2 * y1;
  }
  hullArea = Math.abs(hullArea) / 2;
  const solidity = hullArea > 0 ? Math.min(1, area / hullArea) : 0;
  const complexity = per * per / (4 * Math.PI * area);
  // moment ellipse IoU
  let vxx = 0, vyy = 0, vxy = 0;
  for (const i of cells) {
    const dx = (i % gw) - cx, dy = ((i / gw) | 0) - cy;
    vxx += dx * dx; vyy += dy * dy; vxy += dx * dy;
  }
  vxx /= area; vyy /= area; vxy /= area;
  const tr = vxx + vyy, det = vxx * vyy - vxy * vxy;
  const disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
  const semiA = 2 * Math.sqrt(tr / 2 + disc);
  const semiB = 2 * Math.sqrt(Math.max(tr / 2 - disc, 0.01));
  const theta = 0.5 * Math.atan2(2 * vxy, vxx - vyy);
  const cosT = Math.cos(theta), sinT = Math.sin(theta);
  let inter = 0, union = 0;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const dx = x - cx, dy = y - cy;
    const u = dx * cosT + dy * sinT, v = -dx * sinT + dy * cosT;
    const e = (u / semiA) ** 2 + (v / semiB) ** 2 <= 1;
    const m = cells.has(y * gw + x);
    if (e && m) inter++;
    if (e || m) union++;
  }
  const ellipseIoU = union ? inter / union : 0;
  // mirror IoU of raw mask about its centroid x
  let mx = 0;
  for (let y = by0; y < by1; y++) for (let x = bx0; x < bx1; x++)
    if (mask[y * w + x]) mx += x;
  mx /= Math.max(1, maskPx);
  let mInter = 0, mUnion = 0;
  for (let y = by0; y < by1; y++) for (let x = bx0; x < bx1; x++) {
    const m = !!mask[y * w + x];
    const rx = Math.round(2 * mx - x);
    const r = rx >= bx0 && rx < bx1 && !!mask[y * w + rx];
    if (m && r) mInter++;
    if (m || r) mUnion++;
  }
  const mirrorIoU = mUnion ? mInter / mUnion : 0;
  const m = {
    ...base, solidity: +solidity.toFixed(3),
    complexity: +complexity.toFixed(2), ellipseIoU: +ellipseIoU.toFixed(3),
    axisRatio: +(semiB / semiA).toFixed(3), mirrorIoU: +mirrorIoU.toFixed(3),
  };
  const rows = [];
  const blob = ellipseIoU >= 0.70 && solidity >= 0.75;
  if (blob && decl.roundOk) {
    rows.push({ name: 'silhouette-blob', verdict: 'PASS', metrics: m,
      detail: `椭圆IoU=${m.ellipseIoU} 凸度=${m.solidity} 团块形但已声明圆主体: ${decl.roundOk}` });
  } else if (blob && decl.expectParts >= 2) {
    rows.push({ name: 'silhouette-blob', verdict: 'FAIL', metrics: m,
      detail: `剪影是单一平滑椭圆 (IoU=${m.ellipseIoU} 凸度=${m.solidity} 复杂度=${m.complexity}) ` +
        `但规格声明 ${decl.expectParts} 个身份部件应可读 — 团块, 回结构研究改形体/负空间` });
  } else if (blob) {
    rows.push({ name: 'silhouette-blob', verdict: 'WARN', metrics: m,
      detail: `剪影椭圆IoU=${m.ellipseIoU} 凸度=${m.solidity} 团块嫌疑; ` +
        '声明 --expect-parts N (应读出的部件数) 或 --round-ok 理由后真判' });
  } else {
    rows.push({ name: 'silhouette-blob', verdict: 'PASS', metrics: m,
      detail: `椭圆IoU=${m.ellipseIoU} 凸度=${m.solidity} 复杂度=${m.complexity} ` +
        `连通域=${sigComps} 负空间孔=${holes} 非单一团块 (可命名仍须亲眼)` });
  }
  if (decl.expectHoles !== null) {
    rows.push({ name: 'silhouette-holes',
      verdict: holes < decl.expectHoles ? 'FAIL' : 'PASS', metrics: m,
      detail: `负空间孔=${holes} 声明应有>=${decl.expectHoles}` +
        (holes < decl.expectHoles ? ' — 预留空隙被填/投影粘连' : '') });
  }
  if (mirrorIoU > 0.92 && decl.expectParts >= 2 && !decl.roundOk) {
    rows.push({ name: 'silhouette-symmetry', verdict: 'WARN', metrics: m,
      detail: `镜像IoU=${m.mirrorIoU} 近完全对称 — 站桩嫌疑, 查姿态不对称声明` });
  }
  if (largestShare < 0.6) {
    rows.push({ name: 'silhouette-fragmentation', verdict: 'WARN', metrics: m,
      detail: `最大连通域仅占mask ${m.largestShare} (显著连通域=${sigComps}) — 主体碎裂或声明色混入背景` });
  }
  return rows;
}

function lightingRows(img, m, decl) {
  const rows = [];
  if (decl.scene === 'night') {
    const starved = m.p50Lum01 < 0.09 || m.dark08Share > 0.42;
    rows.push({ name: 'lighting-midtone', verdict: starved ? 'FAIL' : 'PASS',
      metrics: { p50Lum01: m.p50Lum01, dark08Share: m.dark08Share },
      detail: `夜景中间调 p50=${m.p50Lum01} dark08=${m.dark08Share} (FAIL p50<0.09 或 dark08>0.42)` +
        (starved ? ' — 中间调饥饿: 提环境/填充/中间调, 不是再加霓虹亮度' : '') });
    if (m.satMean > 0.62) rows.push({ name: 'lighting-oversat', verdict: 'WARN',
      metrics: { satMean: m.satMean },
      detail: `夜景平均饱和=${m.satMean} >0.62 — 霓虹摊满全场, 收饱和给中间调让位` });
  }
  if (decl.scene === 'bright') {
    const washed = m.lumStd01 < 0.12 || m.satMean < 0.20;
    rows.push({ name: 'lighting-washed', verdict: washed ? 'WARN' : 'PASS',
      metrics: { lumStd01: m.lumStd01, satMean: m.satMean },
      detail: `亮景对比 lumStd=${m.lumStd01} satMean=${m.satMean} (WARN lumStd<0.12 或 sat<0.20)` +
        (washed ? ' — 洗白: 加深影部/提主体饱和, 不是提曝光' : '') });
  }
  if (decl.scene) {
    rows.push({ name: 'detail-flat', verdict: m.flatNeigh > 0.86 ? 'WARN' : 'PASS',
      metrics: { flatNeigh: m.flatNeigh, edgeDensity: m.edgeDensity },
      detail: `平涂邻域 flatNeigh=${m.flatNeigh} edgeDensity=${m.edgeDensity} (WARN flat>0.86; edge 只报不判, 雨/噪点会虚高)` });
  }
  if (decl.groundRoi) {
    const { width: w, height: h, rgb } = img;
    const [x0, y0, x1, y1] = boxPx(decl.groundRoi, w, h);
    let s = 0, sat = 0, eHit = 0, eN = 0, n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = y * w + x, r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      s += lumAt(rgb, i); sat += mx > 0 ? (mx - mn) / mx : 0; n++;
      if (x + 1 < x1) { eN++; if (Math.abs(lumAt(rgb, i + 1) - lumAt(rgb, i)) > 0.08 * 255) eHit++; }
    }
    const gSat = n ? sat / n : 0, gEdge = eN ? eHit / eN : 0;
    const notReading = decl.expectReflection && gSat < 0.15 && gEdge < 0.01;
    rows.push({ name: 'ground-reflection', verdict: notReading ? 'WARN' : 'PASS',
      metrics: { groundMeanLum: +(n ? s / n : 0).toFixed(1),
                 groundSatMean: +gSat.toFixed(3), groundEdge: +gEdge.toFixed(4) },
      detail: `地面ROI meanLum=${(n ? s / n : 0).toFixed(1)} sat=${gSat.toFixed(3)} edge=${gEdge.toFixed(4)}` +
        (notReading ? ' — 声明有反光但地面无彩色条纹读数, 反光没成立' : ' (代理量, 条纹与光源对位亲眼判)') });
  }
  return rows;
}

function lintRows(img, decl) {
  const { width: w, height: h, rgb } = img;
  const rows = [];
  if (decl.subject) rows.push(...silhouetteRow(img, decl));
  for (const e of decl.ellipses) {
    const measured = ((e.box[2] - e.box[0]) * w) / ((e.box[3] - e.box[1]) * h);
    const dev = Math.abs(measured - e.expected) / e.expected;
    rows.push({ name: 'ellipse',
      verdict: dev > 0.18 ? 'FAIL' : dev > 0.10 ? 'WARN' : 'PASS',
      metrics: { measuredWoverH: +measured.toFixed(3), expected: e.expected,
                 deviation: +dev.toFixed(3) },
      detail: `椭圆轴比 w/h=${measured.toFixed(2)} 声明=${e.expected} 偏差=${dev.toFixed(2)}` +
        (dev > 0.18 ? ' — 圆/盘被拉成椭圆或透视声明与画面不符' : '') });
  }
  for (const c of decl.contacts) {
    const gap = c.groundY - c.box[3];
    rows.push({ name: 'contact-gap',
      verdict: gap > 0.03 ? 'FAIL' : gap > 0.015 ? 'WARN' : 'PASS',
      metrics: { gap: +gap.toFixed(3), groundY: c.groundY },
      detail: `主体底=${c.box[3]} 支撑面=${c.groundY} 悬浮间隙=${gap.toFixed(3)}` +
        (gap > 0.03 ? ' — 悬浮, 落到支撑面或声明腾空理由走 --waive' : '') });
    if (decl.horizon !== null && c.groundY < decl.horizon - 0.01) {
      rows.push({ name: 'horizon', verdict: 'FAIL',
        metrics: { groundY: c.groundY, horizon: decl.horizon },
        detail: `支撑面 y=${c.groundY} 在地平线 y=${decl.horizon} 之上 — 透视不一致` });
    }
    if (c.shadow) {
      const gy = Math.floor(c.groundY * h);
      const stripH = Math.max(2, Math.round(0.03 * h));
      const meanLum = (x0f, x1f) => {
        const x0 = Math.max(0, Math.floor(x0f * w));
        const x1 = Math.min(w, Math.ceil(x1f * w));
        let s = 0, n = 0;
        for (let y = gy; y < Math.min(h, gy + stripH); y++)
          for (let x = x0; x < x1; x++) { s += lumAt(rgb, y * w + x); n++; }
        return n ? s / n : null;
      };
      const bwF = c.box[2] - c.box[0];
      const under = meanLum(c.box[0] + 0.1 * bwF, c.box[2] - 0.1 * bwF);
      const flanks = [meanLum(c.box[0] - 0.6 * bwF, c.box[0] - 0.05 * bwF),
                      meanLum(c.box[2] + 0.05 * bwF, c.box[2] + 0.6 * bwF)]
        .filter(v => v !== null);
      if (under === null || !flanks.length) {
        rows.push({ name: 'contact-shadow', verdict: 'WARN',
          detail: '接触影代理不可测 (支撑面贴画框底/侧无对照带) UNVERIFIED' });
      } else {
        const darkening = flanks.reduce((a, b) => a + b, 0) / flanks.length - under;
        rows.push({ name: 'contact-shadow',
          verdict: darkening < 4 ? 'FAIL' : darkening < 10 ? 'WARN' : 'PASS',
          metrics: { darkening: +darkening.toFixed(1) },
          detail: `接触影代理: 脚下带比侧带暗 ${darkening.toFixed(1)} lum (FAIL<4 WARN<10)` +
            (darkening < 4 ? ' — 无接触影, 主体像贴上去的' : '') });
      }
    }
  }
  for (const box of decl.textBoxes) {
    const [bx0, by0, bx1, by1] = boxPx(box, w, h);
    const buckets = new Map();
    for (let y = by0; y < by1; y++) for (let x = bx0; x < bx1; x++) {
      const i = y * w + x;
      const key = ((rgb[i * 3] >> 4) << 8) | ((rgb[i * 3 + 1] >> 4) << 4) |
                  (rgb[i * 3 + 2] >> 4);
      const b = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0 };
      b.n++; b.r += rgb[i * 3]; b.g += rgb[i * 3 + 1]; b.b += rgb[i * 3 + 2];
      buckets.set(key, b);
    }
    let panel = null;
    for (const b of buckets.values()) if (!panel || b.n > panel.n) panel = b;
    const panelColor = [panel.r / panel.n, panel.g / panel.n, panel.b / panel.n];
    // ink = non-panel pixels enclosed by the panel; non-panel pixels
    // reachable from the box border are exterior background showing
    // inside a slightly loose declared box, not ink.
    const exterior = new Uint8Array(w * h);
    const stack = [];
    for (let x = bx0; x < bx1; x++) stack.push(by0 * w + x, (by1 - 1) * w + x);
    for (let y = by0; y < by1; y++) stack.push(y * w + bx0, y * w + bx1 - 1);
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i / w) | 0;
      if (exterior[i] || distRgb(rgb, i, panelColor) <= 90) continue;
      exterior[i] = 1;
      if (x > bx0) stack.push(i - 1);
      if (x < bx1 - 1) stack.push(i + 1);
      if (y > by0) stack.push(i - w);
      if (y < by1 - 1) stack.push(i + w);
    }
    let inkIn = 0, inkEdge = 0, ir = 0, ig = 0, ib = 0;
    for (let y = by0; y < by1; y++) for (let x = bx0; x < bx1; x++) {
      const i = y * w + x;
      if (!exterior[i] && distRgb(rgb, i, panelColor) > 90) {
        inkIn++; ir += rgb[i * 3]; ig += rgb[i * 3 + 1]; ib += rgb[i * 3 + 2];
        if (x - bx0 < 3 || bx1 - 1 - x < 3 || y - by0 < 3 || by1 - 1 - y < 3) inkEdge++;
      }
    }
    if (inkIn < 20) {
      rows.push({ name: 'text-overflow', verdict: 'WARN',
        detail: `声明文字框内墨迹仅 ${inkIn}px — 框/面板色声明可疑, UNVERIFIED` });
      continue;
    }
    const inkColor = [ir / inkIn, ig / inkIn, ib / inkIn];
    let overflow = 0;
    const band = Math.round(0.35 * w);
    for (let y = by0; y < by1; y++) {
      for (let x = Math.max(0, bx0 - band); x < bx0; x++)
        if (distRgb(rgb, y * w + x, inkColor) < 48) overflow++;
      for (let x = bx1; x < Math.min(w, bx1 + band); x++)
        if (distRgb(rgb, y * w + x, inkColor) < 48) overflow++;
    }
    const ratio = overflow / inkIn;
    rows.push({ name: 'text-overflow',
      verdict: ratio > 0.03 && overflow > 20 ? 'FAIL' : ratio > 0.01 ? 'WARN' : 'PASS',
      metrics: { inkIn, overflowPx: overflow, ratio: +ratio.toFixed(3),
                 inkEdgeShare: +(inkEdge / inkIn).toFixed(3) },
      detail: `框外同行墨迹=${overflow}px 框内=${inkIn}px 比=${ratio.toFixed(3)}` +
        (ratio > 0.03 ? ' — 文字溢出声明框' : '') });
    if (inkEdge / inkIn > 0.25) {
      rows.push({ name: 'text-padding', verdict: 'WARN',
        metrics: { inkEdgeShare: +(inkEdge / inkIn).toFixed(3) },
        detail: `墨迹贴框边占比=${(inkEdge / inkIn).toFixed(2)} — 内边距被吃掉` });
    }
  }
  return rows;
}

const args = process.argv.slice(2);
const json = args.includes('--json');
const waivers = [];
const files = [];
const decl = {
  subject: null, subjectColor: null, colorTol: 48, expectParts: 0,
  expectHoles: null, roundOk: null, darkBlockOk: null, horizon: null,
  ellipses: [], contacts: [], textBoxes: [], scene: null,
  groundRoi: null, expectReflection: false,
};
const usageErr = msg => { console.error(msg); process.exit(2); };
const parseBox = (v, flag) => {
  const n = (v || '').split(',').map(Number);
  if (n.length !== 4 || n.some(x => !Number.isFinite(x) || x < 0 || x > 1) ||
      n[2] <= n[0] || n[3] <= n[1])
    usageErr(`${flag} needs x0,y0,x1,y1 normalized 0-1 with x1>x0,y1>y0`);
  return n;
};
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--json') continue;
  if (a === '--waive') { waivers.push(args[++i] || ''); continue; }
  if (a === '--subject') { decl.subject = parseBox(args[++i], a); continue; }
  if (a === '--subject-color') {
    const v = (args[++i] || '').replace(/^#/, '');
    if (!/^[0-9a-fA-F]{6}$/.test(v)) usageErr('--subject-color needs rrggbb');
    decl.subjectColor = [0, 2, 4].map(k => parseInt(v.slice(k, k + 2), 16));
    continue;
  }
  if (a === '--color-tol') {
    decl.colorTol = Number(args[++i]);
    if (!Number.isFinite(decl.colorTol) || decl.colorTol <= 0)
      usageErr('--color-tol needs a positive number');
    continue;
  }
  if (a === '--expect-parts' || a === '--expect-holes') {
    const n = Number(args[++i]);
    if (!Number.isInteger(n) || n < 0) usageErr(`${a} needs an integer >=0`);
    if (a === '--expect-parts') decl.expectParts = n; else decl.expectHoles = n;
    continue;
  }
  if (a === '--round-ok') { decl.roundOk = args[++i] || usageErr('--round-ok needs a reason'); continue; }
  if (a === '--dark-block-ok') { decl.darkBlockOk = args[++i] || usageErr('--dark-block-ok needs a reason'); continue; }
  if (a === '--horizon') {
    decl.horizon = Number(args[++i]);
    if (!Number.isFinite(decl.horizon) || decl.horizon < 0 || decl.horizon > 1)
      usageErr('--horizon needs y in 0-1');
    continue;
  }
  if (a === '--ellipse') {
    const [box, ratio] = (args[++i] || '').split(':');
    const expected = Number(ratio);
    if (!Number.isFinite(expected) || expected <= 0)
      usageErr('--ellipse needs x0,y0,x1,y1:expectedWoverH');
    decl.ellipses.push({ box: parseBox(box, a), expected });
    continue;
  }
  if (a === '--contact') {
    const parts = (args[++i] || '').split(':');
    const groundY = Number(parts[1]);
    if (!Number.isFinite(groundY) || groundY < 0 || groundY > 1 ||
        (parts[2] !== undefined && parts[2] !== 'shadow'))
      usageErr('--contact needs x0,y0,x1,y1:groundY[:shadow]');
    decl.contacts.push({ box: parseBox(parts[0], a), groundY,
                         shadow: parts[2] === 'shadow' });
    continue;
  }
  if (a === '--text-box') { decl.textBoxes.push(parseBox(args[++i], a)); continue; }
  if (a === '--scene') {
    decl.scene = args[++i];
    if (!['night', 'bright'].includes(decl.scene))
      usageErr('--scene needs night|bright (declare scene class; undeclared = metrics only)');
    continue;
  }
  if (a === '--ground-roi') { decl.groundRoi = parseBox(args[++i], a); continue; }
  if (a === '--expect-reflection') { decl.expectReflection = true; continue; }
  if (a.startsWith('--')) usageErr(`unknown flag ${a}`);
  files.push(a);
}
if (decl.subject && !decl.subjectColor)
  usageErr('--subject needs --subject-color rrggbb (mask segmentation is declared, not guessed)');
if (!files.length) { console.error('usage: node frame-gate.mjs <shot.png> [...] [--json] [--waive substr:reason] [lint declarations]'); process.exit(2); }

let anyFail = false;
const results = [];
for (const file of files) {
  let img, m, lint;
  try {
    img = decodePng(readFileSync(file));
    m = metrics(img);
    lint = [...lightingRows(img, m, decl), ...lintRows(img, decl)];
  } catch (e) { console.error(`${file}: ERROR ${e.message}`); process.exit(2); }
  const fails = [], warns = [];
  if (m.dominantShare > 0.65 || m.centreSD < 8) fails.push(`empty/uniform frame (dominant ${m.dominantShare}, centreSD ${m.centreSD})`);
  if (m.darkShare > 0.50) fails.push(`near-black frame (dark share ${m.darkShare}, mean lum ${m.meanLum})`);
  if (m.whiteShare > 0.03) warns.push(`near-white share ${m.whiteShare} — check washed-out sky/light by eye`);
  if (m.blackBlockShare > 0.08 && !decl.darkBlockOk)
    fails.push(`black block: flat-dark rectangle share ${m.blackBlockShare} at ${JSON.stringify(m.blackBlockBox)} (FAIL>0.08; legit dark wall/cave declare --dark-block-ok reason)`);
  else if (m.blackBlockShare > 0.05)
    warns.push(`black block share ${m.blackBlockShare} at ${JSON.stringify(m.blackBlockBox)}` +
      (decl.darkBlockOk ? ` — declared ok: ${decl.darkBlockOk}` : ' (WARN>0.05)'));
  for (const r of lint) {
    if (r.verdict === 'FAIL') fails.push(`${r.name}: ${r.detail}`);
    else if (r.verdict === 'WARN') warns.push(`${r.name}: ${r.detail}`);
  }
  const waiver = waivers.find(wv => { const i = wv.indexOf(':'); return i > 0 && wv.slice(i + 1).trim() && file.includes(wv.slice(0, i)); });
  const verdict = fails.length ? (waiver ? 'WAIVED' : 'FAIL') : warns.length ? 'WARN' : 'PASS';
  if (verdict === 'FAIL') anyFail = true;
  results.push({ file, verdict, metrics: m, lint, fails, warns, waiver: waiver || null });
  if (!json) {
    console.log(`${verdict.padEnd(6)} ${file}  mean=${m.meanLum} dark=${m.darkShare} white=${m.whiteShare} dom=${m.dominantShare} centreSD=${m.centreSD} block=${m.blackBlockShare}`);
    for (const f of fails) console.log(`       FAIL: ${f}`);
    for (const f of warns) console.log(`       WARN: ${f}`);
    if (waiver && fails.length) console.log(`       waived: ${waiver}`);
  }
}
if (json) console.log(JSON.stringify(results, null, 2));
process.exit(anyFail ? 1 : 0);
