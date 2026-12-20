#!/usr/bin/env node
/**
 * subject-separation-gate.mjs — 主体可读/分离地板门 (upgrade-20261219 B线).
 *
 * 病灶: 历轮画面地板维 = 主体可读/分离弱 (主体占幅小、与背景同色、
 * 轮廓不可命名), frame-gate 明言测不了主体可读, density-gate 只测
 * 全帧 edgeShare。本门补这一格: 给定主体 bbox (规格/recipe 声明,
 * spec-first), 测主体与紧邻背景环 (surround ring) 的可测分离代理。
 *
 * 为什么是 tools/ 门而不是 detail/ 生成件: 它消费截图做审计, 不生成
 * 场景; 与 frame-gate/density-gate 同层。已接入 verify.mjs L1 聚合
 * (2026-12-20): declared 框来源 --subject > declare subjectBox >
 * registry 逐题 subjectBox; 无框 verify 记 UNVERIFIED/PARTIAL 不假
 * PASS (auto 不作正式判定), 有框真判, 豁免记 WARN。规格
 * spec/verification-pipeline.md §4.9。
 *
 * 指标 (sRGB -> CIELAB D65, ΔE76):
 *   occupancy      bbox 面积占幅。FAIL <0.015, WARN <0.04 或 >0.85。
 *   effectiveShare 占幅 × bbox 内 ΔE(像素, 环中位色)>18 的像素占比,
 *                  即"真正与背景分开的主体像素"占幅。FAIL <0.006, WARN <0.02。
 *   separation     bbox 内像素 ΔE 到环中位色的 p75。FAIL <12, WARN <22。
 *                  附报 ΔL p75 (亮度分离) 与 Δab p75 (色度分离)。
 *   boundary       主体掩膜 (bbox 内 ΔE>18 像素) 轮廓像素的相邻 ΔE 梯度
 *                  p75 (轮廓边缘对比)。FAIL <10, WARN <20; 掩膜像素
 *                  <bbox 的 0.1% 时无轮廓可测, 直接 FAIL。
 *                  (初版用 bbox 周界带 p75, 校准证伪: 主体不规则时周界
 *                  多数段是背景-背景梯度 0, 好图全误杀; 改掩膜轮廓。
 *                  p50 亦证伪: 渐变背景穿越 ΔE=18 线的掩膜段梯度≈0,
 *                  好图 p50=0-1.3; p75 好图 22-50 / 坏图 0, 用 p75。)
 *   interiorDetail 主体掩膜内部 (除轮廓带) 边缘密度与掩膜内 L 标准差。
 *                  仅 WARN (edge<0.01 且 sdL<8): 平涂但分离强的主体仍可读,
 *                  细节缺失是精致度问题不是地板问题, 不 FAIL。
 *   clutter        环边缘密度 / bbox 边缘密度。仅 WARN >1.6 (背景比
 *                  主体还吵, 主体易埋没; 与 separation 低叠加时先修分离)。
 *
 * 阈值来源分级:
 *   estimated — ΔE 12/22: ΔE76 约 2.3 为刚可察觉差, 12 为"一眼可分"
 *               量级, 22 为强分离; 非实测标定, 是起始带。
 *   measured  — 占幅/边界/有效占幅带经 2026-12-19 校准集
 *               (latest-skill-test / polish-multi / camellia 既有图 +
 *               合成负对照) 落在好/坏样本间隙内, 数值见
 *               validation/upgrade-20261219/B/report.md。n 口径
 *               (2026-12-20 查实对齐): 阈值校准 n=16 (11 真图 +
 *               5 合成); 含 held-out 缆车 3 张, declared 判定共
 *               n=19 误杀/漏检双零——账本旧写「校准 n=19」把
 *               held-out 并入校准, 已改。样本小, 阈值是起始带
 *               不是定论, 新样本误杀/漏检时先改本表并记录,
 *               不许静默调阈值过门。
 *   tuned     — 环宽 6% 短边、ΔE>18 计数线、梯度>12 边缘线。
 *
 * 无 --subject 时 auto 估计: 以边框中位色为背景模型, ΔE>25 像素的
 * 最大连通域 bbox 为候选主体。auto 可能选错主体 (面板/次主体更显眼),
 * 故 auto 判定封顶 WARN 并标注 AUTO-ESTIMATE; 只有"全帧无显著像素"
 * (显著占比 <0.004) 时 auto 可 FAIL (无主体可读)。正式判定须声明 bbox。
 *
 * 诚实边界: 本门测"分得开/够大/轮廓有对比", 不测"轮廓可命名"
 * (形状语义)、遮挡 (面板盖住主体仍可能 PASS)、主体是否选对。
 * PASS 不替代亲眼看图。
 *
 * 用法: node subject-separation-gate.mjs <shot.png|shot.ppm>
 *         [--subject x0,y0,x1,y1]   归一化 0-1, 紧贴主体
 *         [--json] [--waive reason]
 * Exit: 0 = PASS/WARN/WAIVED, 1 = FAIL, 2 = usage/IO error.
 * 零依赖: PNG 解码同 frame-gate (8/16-bit RGB/RGBA/gray, 非隔行);
 * 另支持二进制 PPM (P6, maxval 255), 软件渲染直出可用。
 */
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

// ---------- image decode (PNG pattern shared with frame-gate.mjs) ----------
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

function decodePpm(buf) {
  const head = buf.toString('ascii', 0, Math.min(buf.length, 128));
  const m = head.match(/^P6\s+(?:#[^\n]*\n\s*)*(\d+)\s+(\d+)\s+(\d+)\s/);
  if (!m) throw new Error('not a P6 PPM');
  const width = +m[1], height = +m[2], maxval = +m[3];
  if (maxval !== 255) throw new Error(`unsupported PPM maxval ${maxval}`);
  const start = m[0].length;
  const need = width * height * 3;
  if (buf.length - start < need) throw new Error('truncated PPM');
  return { width, height, rgb: new Uint8Array(buf.subarray(start, start + need)) };
}

function decode(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return decodePng(buf);
  if (buf[0] === 0x50 && buf[1] === 0x36) return decodePpm(buf); // 'P6'
  throw new Error('unsupported image (PNG or P6 PPM only)');
}

// ---------- colour: sRGB -> CIELAB (D65) ----------
const SRGB_LIN = new Float64Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  SRGB_LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
const labF = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
function toLab({ width: w, height: h, rgb }) {
  const n = w * h;
  const L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = SRGB_LIN[rgb[i * 3]], g = SRGB_LIN[rgb[i * 3 + 1]], b = SRGB_LIN[rgb[i * 3 + 2]];
    const fx = labF((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
    const fy = labF(0.2126 * r + 0.7152 * g + 0.0722 * b);
    const fz = labF((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    L[i] = 116 * fy - 16; A[i] = 500 * (fx - fy); B[i] = 200 * (fy - fz);
  }
  return { L, A, B };
}
const dE = (lab, i, j) => Math.hypot(lab.L[i] - lab.L[j], lab.A[i] - lab.A[j], lab.B[i] - lab.B[j]);

function pct(sorted, q) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}
function medianOf(values) {
  const s = Float64Array.from(values).sort();
  return s.length ? s[s.length >> 1] : 0;
}

// ---------- auto subject estimate (advisory only) ----------
function autoSubject(w, h, lab) {
  const border = [];
  for (let x = 0; x < w; x++) { border.push(x, (h - 1) * w + x); }
  for (let y = 0; y < h; y++) { border.push(y * w, y * w + w - 1); }
  const bg = [medianOf(border.map(i => lab.L[i])),
              medianOf(border.map(i => lab.A[i])),
              medianOf(border.map(i => lab.B[i]))];
  const sal = new Uint8Array(w * h);
  let salCount = 0;
  for (let i = 0; i < w * h; i++) {
    if (Math.hypot(lab.L[i] - bg[0], lab.A[i] - bg[1], lab.B[i] - bg[2]) > 25) {
      sal[i] = 1; salCount++;
    }
  }
  const salShare = salCount / (w * h);
  if (salShare < 0.004) return { salShare, bbox: null };
  // largest 4-connected component (iterative flood fill)
  const seen = new Uint8Array(w * h);
  let best = null;
  const stack = [];
  for (let s = 0; s < w * h; s++) {
    if (!sal[s] || seen[s]) continue;
    let count = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    stack.length = 0; stack.push(s); seen[s] = 1;
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i / w) | 0;
      count++; if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && sal[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack.push(i - 1); }
      if (x < w - 1 && sal[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack.push(i + 1); }
      if (y > 0 && sal[i - w] && !seen[i - w]) { seen[i - w] = 1; stack.push(i - w); }
      if (y < h - 1 && sal[i + w] && !seen[i + w]) { seen[i + w] = 1; stack.push(i + w); }
    }
    if (!best || count > best.count) best = { count, x0, y0, x1, y1 };
  }
  // component extent often spans the frame (dither/noise bridges salient
  // regions); percentile bbox of the component's pixels is stabler.
  const xs = [], ys = [];
  // re-walk: pixels of best component are not stored; use all salient px
  // weighted by component dominance check via share (advisory only).
  for (let i = 0; i < w * h; i++) if (sal[i]) { xs.push(i % w); ys.push((i / w) | 0); }
  xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
  const q = (arr, f) => arr[Math.min(arr.length - 1, Math.floor(f * arr.length))];
  return {
    salShare,
    bbox: [q(xs, 0.02) / w, q(ys, 0.02) / h, (q(xs, 0.98) + 1) / w, (q(ys, 0.98) + 1) / h],
    componentShare: best.count / (w * h),
  };
}

// ---------- core metrics for a declared bbox ----------
function measure(w, h, lab, bbox) {
  const bx0 = Math.max(0, Math.floor(bbox[0] * w)), by0 = Math.max(0, Math.floor(bbox[1] * h));
  const bx1 = Math.min(w, Math.ceil(bbox[2] * w)), by1 = Math.min(h, Math.ceil(bbox[3] * h));
  if (bx1 - bx0 < 4 || by1 - by0 < 4) throw new Error('subject bbox too small (<4px side)');
  const ringW = Math.max(8, Math.round(0.06 * Math.min(w, h)));
  const rx0 = Math.max(0, bx0 - ringW), ry0 = Math.max(0, by0 - ringW);
  const rx1 = Math.min(w, bx1 + ringW), ry1 = Math.min(h, by1 + ringW);

  const ringIdx = [], boxIdx = [];
  for (let y = ry0; y < ry1; y++) for (let x = rx0; x < rx1; x++) {
    const i = y * w + x;
    if (x >= bx0 && x < bx1 && y >= by0 && y < by1) boxIdx.push(i);
    else ringIdx.push(i);
  }
  if (ringIdx.length < 50) throw new Error('surround ring too small (subject fills frame?)');
  const ringMed = [medianOf(ringIdx.map(i => lab.L[i])),
                   medianOf(ringIdx.map(i => lab.A[i])),
                   medianOf(ringIdx.map(i => lab.B[i]))];

  const des = [], dls = [], dabs = [];
  let sepCount = 0, sumL = 0;
  for (const i of boxIdx) {
    const dl = lab.L[i] - ringMed[0], da = lab.A[i] - ringMed[1], db = lab.B[i] - ringMed[2];
    const de = Math.hypot(dl, da, db);
    des.push(de); dls.push(Math.abs(dl)); dabs.push(Math.hypot(da, db));
    if (de > 18) sepCount++;
    sumL += lab.L[i];
  }
  des.sort((a, b) => a - b); dls.sort((a, b) => a - b); dabs.sort((a, b) => a - b);
  const meanL = sumL / boxIdx.length;
  let varL = 0;
  for (const i of boxIdx) varL += (lab.L[i] - meanL) ** 2;
  const sdL = Math.sqrt(varL / boxIdx.length);

  const mask = new Uint8Array(w * h);
  for (const i of boxIdx) {
    const de = Math.hypot(lab.L[i] - ringMed[0], lab.A[i] - ringMed[1], lab.B[i] - ringMed[2]);
    if (de > 18) mask[i] = 1;
  }
  // gradient (adjacent-pixel ΔE) helpers
  const gradAt = (x, y) => {
    let g = 0;
    if (x + 1 < w) g = Math.max(g, dE(lab, y * w + x, y * w + x + 1));
    if (y + 1 < h) g = Math.max(g, dE(lab, y * w + x, (y + 1) * w + x));
    return g;
  };
  let boxEdges = 0;
  for (let y = by0; y < by1; y++) for (let x = bx0; x < bx1; x++)
    if (gradAt(x, y) > 12) boxEdges++;
  // interior detail excludes the silhouette band and bg corners of the box:
  // only mask pixels whose 4-neighbours are all mask count.
  let maskPx = 0, interiorEdges = 0, maskSumL = 0;
  for (let y = by0; y < by1; y++) for (let x = bx0; x < bx1; x++) {
    const i = y * w + x;
    if (!mask[i]) continue;
    maskPx++; maskSumL += lab.L[i];
  }
  const maskMeanL = maskPx ? maskSumL / maskPx : 0;
  let maskVarL = 0;
  for (let y = by0; y < by1; y++) for (let x = bx0; x < bx1; x++) {
    const i = y * w + x;
    if (!mask[i]) continue;
    maskVarL += (lab.L[i] - maskMeanL) ** 2;
    const interior = x > 0 && mask[i - 1] && x < w - 1 && mask[i + 1] &&
                     y > 0 && mask[i - w] && y < h - 1 && mask[i + w];
    if (interior && gradAt(x, y) > 12) interiorEdges++;
  }
  let ringEdges = 0;
  for (const i of ringIdx) if (gradAt(i % w, (i / w) | 0) > 12) ringEdges++;
  const boxEdgeDensity = boxEdges / boxIdx.length;
  const ringEdgeDensity = ringEdges / ringIdx.length;

  // silhouette boundary: mask pixels (ΔE>18 vs ring median) adjacent to
  // non-mask; gradient there is the contour contrast a viewer sees.
  const band = [];
  for (let y = by0; y < by1; y++) for (let x = bx0; x < bx1; x++) {
    const i = y * w + x;
    if (!mask[i]) continue;
    const edge = (x === 0 || !mask[i - 1]) || (x === w - 1 || !mask[i + 1]) ||
                 (y === 0 || !mask[i - w]) || (y === h - 1 || !mask[i + w]);
    if (edge) band.push(gradAt(x, y));
  }
  band.sort((a, b) => a - b);

  const occupancy = ((bx1 - bx0) * (by1 - by0)) / (w * h);
  const sepShare = sepCount / boxIdx.length;
  return {
    bboxPx: [bx0, by0, bx1, by1],
    occupancy: +occupancy.toFixed(4),
    sepShareInBox: +sepShare.toFixed(3),
    effectiveShare: +(occupancy * sepShare).toFixed(4),
    separationP75: +pct(des, 0.75).toFixed(1),
    separationP50: +pct(des, 0.5).toFixed(1),
    lumSepP75: +pct(dls, 0.75).toFixed(1),
    chromaSepP75: +pct(dabs, 0.75).toFixed(1),
    boundaryP75: +pct(band, 0.75).toFixed(1),
    boundaryP50: +pct(band, 0.5).toFixed(1),
    maskShareInBox: +(sepCount / boxIdx.length).toFixed(3),
    boundaryPx: band.length,
    boxEdgeDensity: +boxEdgeDensity.toFixed(4),
    interiorEdgeDensity: +(maskPx ? interiorEdges / maskPx : 0).toFixed(4),
    maskSdL: +(maskPx ? Math.sqrt(maskVarL / maskPx) : 0).toFixed(1),
    ringEdgeDensity: +ringEdgeDensity.toFixed(4),
    clutterRatio: +(ringEdgeDensity / Math.max(boxEdgeDensity, 1e-4)).toFixed(2),
    sdL: +sdL.toFixed(1),
    ringMedianLab: ringMed.map(v => +v.toFixed(1)),
  };
}

function judge(m) {
  const rows = [];
  const row = (name, verdict, detail) => rows.push({ name, verdict, detail });
  row('occupancy',
    m.occupancy < 0.015 ? 'FAIL' : (m.occupancy < 0.04 || m.occupancy > 0.85) ? 'WARN' : 'PASS',
    `bbox占幅=${m.occupancy} (FAIL<0.015 WARN<0.04或>0.85)`);
  row('effectiveShare',
    m.effectiveShare < 0.006 ? 'FAIL' : m.effectiveShare < 0.02 ? 'WARN' : 'PASS',
    `分离像素占幅=${m.effectiveShare} (FAIL<0.006 WARN<0.02)`);
  row('separation',
    m.separationP75 < 12 ? 'FAIL' : m.separationP75 < 22 ? 'WARN' : 'PASS',
    `ΔE p75=${m.separationP75} ΔL p75=${m.lumSepP75} Δab p75=${m.chromaSepP75} (FAIL<12 WARN<22)`);
  row('boundary',
    m.maskShareInBox < 0.001 ? 'FAIL'
      : m.boundaryP75 < 10 ? 'FAIL' : m.boundaryP75 < 20 ? 'WARN' : 'PASS',
    m.maskShareInBox < 0.001
      ? `主体掩膜占比=${m.maskShareInBox} 无轮廓可测 (主体缺失/同色伪装)`
      : `轮廓梯度ΔE p75=${m.boundaryP75} p50=${m.boundaryP50} 轮廓px=${m.boundaryPx} (FAIL<10 WARN<20)`);
  row('interiorDetail',
    (m.interiorEdgeDensity < 0.01 && m.maskSdL < 8) ? 'WARN' : 'PASS',
    `主体内边缘密度=${m.interiorEdgeDensity} 主体sdL=${m.maskSdL} (平涂仅WARN)`);
  row('clutter',
    m.clutterRatio > 1.6 ? 'WARN' : 'PASS',
    `环/主体边缘密度比=${m.clutterRatio} (WARN>1.6)`);
  const fails = rows.filter(r => r.verdict === 'FAIL').length;
  const warns = rows.filter(r => r.verdict === 'WARN').length;
  return { rows, verdict: fails ? 'FAIL' : warns ? 'WARN' : 'PASS' };
}

// ---------- CLI ----------
const args = process.argv.slice(2);
const jsonOut = args.includes('--json');
let subject = null, waiver = null;
const files = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--json') continue;
  if (args[i] === '--subject') {
    const v = (args[++i] || '').split(',').map(Number);
    if (v.length !== 4 || v.some(n => !Number.isFinite(n) || n < 0 || n > 1) ||
        v[2] <= v[0] || v[3] <= v[1]) {
      console.error('--subject needs x0,y0,x1,y1 normalized 0-1 with x1>x0,y1>y0');
      process.exit(2);
    }
    subject = v; continue;
  }
  if (args[i] === '--waive') { waiver = args[++i] || ''; continue; }
  files.push(args[i]);
}
if (files.length !== 1) {
  console.error('usage: node subject-separation-gate.mjs <shot.png|shot.ppm> [--subject x0,y0,x1,y1] [--json] [--waive reason]');
  process.exit(2);
}

let img;
try { img = decode(readFileSync(files[0])); }
catch (e) { console.error(`${files[0]}: ERROR ${e.message}`); process.exit(2); }
const lab = toLab(img);

let mode = 'declared', bbox = subject, auto = null;
if (!bbox) {
  mode = 'auto';
  auto = autoSubject(img.width, img.height, lab);
  if (!auto.bbox) {
    const out = { file: files[0], mode, verdict: waiver ? 'WAIVED' : 'FAIL',
      reason: `no salient subject: ΔE>25 share=${auto.salShare.toFixed(4)} <0.004 (主体埋没/同色伪装)`,
      waiver };
    if (jsonOut) console.log(JSON.stringify(out, null, 2));
    else console.log(`${out.verdict} ${files[0]} [auto] ${out.reason}`);
    process.exit(out.verdict === 'FAIL' ? 1 : 0);
  }
  bbox = auto.bbox;
}

let m;
try { m = measure(img.width, img.height, lab, bbox); }
catch (e) {
  if (mode !== 'auto') { console.error(`${files[0]}: ERROR ${e.message}`); process.exit(2); }
  const out = { file: files[0], mode, verdict: 'WARN',
    reason: `AUTO-ESTIMATE unusable (${e.message}); declare --subject for a real verdict` };
  if (jsonOut) console.log(JSON.stringify(out, null, 2));
  else console.log(`WARN ${files[0]} [auto] ${out.reason}`);
  process.exit(0);
}
const { rows, verdict: rawVerdict } = judge(m);
// auto 估计可能选错主体: 判定封顶 WARN (好坏都不许定论; 无显著主体已 FAIL)
const verdict = waiver && rawVerdict === 'FAIL' ? 'WAIVED'
  : mode === 'auto' ? 'WARN' : rawVerdict;

const out = {
  file: files[0], mode, verdict,
  ...(mode === 'auto' ? { autoEstimate: { bbox: bbox.map(v => +v.toFixed(3)),
    salShare: +auto.salShare.toFixed(4), componentShare: +auto.componentShare.toFixed(4),
    note: 'AUTO-ESTIMATE: 主体由显著性估计, 可能选错; 正式判定须 --subject 声明' } } : {}),
  metrics: m, rows, waiver,
};
if (jsonOut) console.log(JSON.stringify(out, null, 2));
else {
  console.log(`${verdict} ${files[0]} [${mode}] occ=${m.occupancy} eff=${m.effectiveShare} ` +
    `sepP75=${m.separationP75} (ΔL=${m.lumSepP75} Δab=${m.chromaSepP75}) ` +
    `boundP75=${m.boundaryP75} edgeIn=${m.boxEdgeDensity} clutter=${m.clutterRatio}`);
  for (const r of rows) if (r.verdict !== 'PASS') console.log(`  ${r.verdict} ${r.name}: ${r.detail}`);
  if (mode === 'auto') console.log(`  AUTO-ESTIMATE bbox=${bbox.map(v => v.toFixed(2)).join(',')} — 正式判定须 --subject 声明`);
  if (waiver) console.log(`  waived: ${waiver}`);
}
process.exit(verdict === 'FAIL' ? 1 : 0);
