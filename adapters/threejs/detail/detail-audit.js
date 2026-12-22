// detail/detail-audit @bound 扣细节像素审计:边缘/微纹理/平涂大面/色彩过渡/接触压暗
// 病灶:机制齐但画面平——主体细节层级缺、材质平涂、边缘糊或锯齿、接触发飘、色彩硬切/色带。
// 本核只量像素代理,不代替亲眼与盲评;阈值是起始带(tuned),须同题材同尺寸配对比较。
// 输入 RGBA/RGB 像素数组(0-255),域外输入抛错 fail-closed,不静默钳制冒充 PASS。

function check(img) {
  if (!img || !Number.isInteger(img.width) || !Number.isInteger(img.height) || img.width < 8 || img.height < 8)
    throw new Error('detail-audit: width/height must be integers >= 8');
  const ch = img.channels ?? 4;
  if (ch !== 3 && ch !== 4) throw new Error('detail-audit: channels must be 3 or 4');
  if (!img.data || img.data.length < img.width * img.height * ch)
    throw new Error('detail-audit: data shorter than width*height*channels');
  return ch;
}
const lum = (d, i) => (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;

// 全图细节审计:边缘密度/锐度、8x8 块微纹理、平涂块占比、平滑过渡 vs 硬切、量化色数
export function detailAudit(img, opts = {}) {
  const ch0 = check(img);
  if (opts.crop) { // 主体框内审计:全图 flat 含刻意负空间(星空/海面),主体细节须裁框量
    const { x0, y0, x1, y1 } = opts.crop;
    if (![x0, y0, x1, y1].every(v => Number.isFinite(v) && v >= 0 && v <= 1) || x1 <= x0 || y1 <= y0)
      throw new Error('detail-audit: crop needs 0<=x0<x1<=1, 0<=y0<y1<=1');
    const X0 = Math.floor(x0 * img.width), X1 = Math.ceil(x1 * img.width);
    const Y0 = Math.floor(y0 * img.height), Y1 = Math.ceil(y1 * img.height);
    const w = X1 - X0, h = Y1 - Y0, data = new Uint8ClampedArray(w * h * ch0);
    for (let y = 0; y < h; y++) data.set(img.data.subarray(((Y0 + y) * img.width + X0) * ch0, ((Y0 + y) * img.width + X1) * ch0), y * w * ch0);
    return detailAudit({ width: w, height: h, data, channels: ch0 }, { ...opts, crop: undefined });
  }
  const ch = ch0, { width: w, height: h, data: d } = img;
  const edgeT = opts.edgeThreshold ?? 0.12, hardT = opts.hardThreshold ?? 0.30;
  if (!(edgeT > 0 && edgeT < hardT && hardT < 1)) throw new Error('detail-audit: need 0<edgeThreshold<hardThreshold<1');
  const L = new Float32Array(w * h);
  for (let p = 0; p < w * h; p++) L[p] = lum(d, p * ch);
  let edge = 0, hard = 0, smooth = 0, gradSum = 0, n = 0;
  const colors = new Set();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x, i = p * ch;
    colors.add(((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4));
    if (x + 1 < w && y + 1 < h) {
      const g = Math.max(Math.abs(L[p + 1] - L[p]), Math.abs(L[p + w] - L[p]));
      gradSum += g; n++;
      if (g >= hardT) hard++; else if (g >= edgeT) edge++; else if (g >= 0.004) smooth++; // 1/255 量化步≈0.004,低于此视为同色
    }
  }
  // 8x8 块内亮度标准差:微纹理中位数 + 平涂块(近零方差)占比=大平面平涂代理
  const stds = [];
  for (let by = 0; by + 8 <= h; by += 8) for (let bx = 0; bx + 8 <= w; bx += 8) {
    let m = 0; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) m += L[(by + y) * w + bx + x];
    m /= 64; let v = 0;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const t = L[(by + y) * w + bx + x] - m; v += t * t; }
    stds.push(Math.sqrt(v / 64));
  }
  stds.sort((a, b) => a - b);
  const median = stds.length ? stds[stds.length >> 1] : 0;
  const flat = stds.filter(s => s < 0.008).length / Math.max(1, stds.length);
  const edgeShare = (edge + hard) / n, hardShare = hard / n, smoothShare = smooth / n;
  return {
    edgeShare: +edgeShare.toFixed(4),          // 边缘像素占比:太低=平涂/糊,太高=噪
    hardShare: +hardShare.toFixed(4),          // 硬切占比:色彩/形体硬边
    smoothShare: +smoothShare.toFixed(4),      // 平滑过渡占比:渐变/柔边/抗锯齿带
    transitionRatio: +(smooth / Math.max(1, edge + hard)).toFixed(3), // 过渡:硬边,低=硬切感
    microTexture: +median.toFixed(4),          // 块内纹理中位:材质细腻代理
    flatBlockShare: +flat.toFixed(4),          // 平涂大面代理:高=大平面零细节
    meanGradient: +(gradSum / n).toFixed(4),
    quantizedColors: colors.size,              // 4bit/通道量化色数:色带/平涂参考
    verdict: flat > 0.55 ? 'FLAT' : edgeShare < 0.02 ? 'BLURRY_OR_FLAT'
      : edgeShare > 0.35 ? 'NOISY' : median < 0.01 ? 'SMOOTH_BUT_PLAIN' : 'DETAILED',
  };
}

// 接触压暗:主体 bbox 正下方窄带亮度 vs 左右同高侧带;ratio<1 有接触影,≈1 发飘,>1 反常提亮
export function contactDarkening(img, bbox, opts = {}) {
  const ch = check(img), { width: w, height: h, data: d } = img;
  const { x0, y0, x1, y1 } = bbox ?? {};
  if (![x0, y0, x1, y1].every(Number.isFinite) || x1 <= x0 || y1 <= y0)
    throw new Error('detail-audit: bbox needs finite x0<x1,y0<y1 (normalized 0-1)');
  const band = opts.band ?? 0.03;
  if (!(band > 0 && band <= 0.2)) throw new Error('detail-audit: band in (0,0.2]');
  const mean = (xa, xb, ya, yb) => {
    const X0 = Math.max(0, Math.floor(xa * w)), X1 = Math.min(w, Math.ceil(xb * w));
    const Y0 = Math.max(0, Math.floor(ya * h)), Y1 = Math.min(h, Math.ceil(yb * h));
    if (X1 <= X0 || Y1 <= Y0) return null;
    let s = 0, c = 0;
    for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) { s += lum(d, (y * w + x) * ch); c++; }
    return s / c;
  };
  const under = mean(x0, x1, y1, y1 + band);
  const left = mean(x0 - (x1 - x0), x0, y1, y1 + band), right = mean(x1, x1 + (x1 - x0), y1, y1 + band);
  const sides = [left, right].filter(v => v !== null);
  if (under === null || !sides.length) return { verdict: 'UNVERIFIED', reason: 'bbox touches frame edge, no side band' };
  const side = sides.reduce((a, b) => a + b, 0) / sides.length;
  const ratio = side > 1e-6 ? under / side : null;
  if (ratio === null) return { verdict: 'UNVERIFIED', reason: 'side band near black' };
  return {
    under: +under.toFixed(4), side: +side.toFixed(4), ratio: +ratio.toFixed(3),
    verdict: ratio <= 0.82 ? 'CONTACT_SHADOW' : ratio <= 0.95 ? 'WEAK_CONTACT' : ratio <= 1.05 ? 'FLOATING_RISK' : 'INVERTED',
  };
}

// 单变量配对差:同尺寸两帧的细节指标差,盲评前先证改动真落到像素且只动目标维
export function detailDelta(before, after) {
  const a = detailAudit(before), b = detailAudit(after);
  const diff = {};
  for (const k of ['edgeShare', 'hardShare', 'smoothShare', 'transitionRatio', 'microTexture', 'flatBlockShare', 'meanGradient'])
    diff[k] = +(b[k] - a[k]).toFixed(4);
  return { before: a, after: b, diff };
}
