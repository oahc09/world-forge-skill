// lighting2d 纯函数核单测: node --test tests/lighting2d.test.mjs
// 全部对解析真值 / brute-force oracle 断言，不测"能跑"。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  heightGradient, heightToNormals, normalFromGradient, angleBetweenDeg,
  edtToSeeds, signedDistanceField, jfaDistanceToBackground,
  profileHeight, profileDerivative, alphaProfileNormals,
  rnmCombine, transformNormal2D, mirrorNormalX, rotateNormalZ,
  atlasQuarterTurnNormal, encodeNormalRGB, decodeNormalRGB,
  encodeNormalRG, decodeNormalRG, evaluateDirectLight,
  segmentLightVisibility, sampledSegmentVisibility, penumbraWidth,
  circleSegmentBlockedFraction, raycastFan, radialShadowVisibility,
  sdfSoftShadow, makeFluence, emptyFluence, opaqueFluence, fluenceOver,
  chainFluence, fluenceBlend, rcLayout, hrcMemoryEstimate,
  selectLightsForItem, groupAdjacentByLightSet, normalRecipeCacheKey,
  visibilityCacheKey, marchFluence, bruteForceIrradiance, rcTransportCPU,
  rcBounceCPU, blockedIntervalOnSegment, segmentLightVisibilityPolygons,
  diskLightVisibilityPolygons, RecipeGraph, renderForwardCPU,
  renderDeferredCPU, blockedIntervalsOnSegment, valueNoise2D, fbm2D,
  cellular2D, boxBlurField, contactShadowField, downsampleBox,
  capsuleDistance, cornerCurl, dispersionSparkle, stitchPointsAlongPolygon,
  clusterCoverage, scallopTile, furEdgeCoverage, radialGlowFalloff,
  aerialPerspectiveMix, perspectiveScaleAtY, dabLightFactor,
  valueBandShares, splitToneGrade, irregularBlobPoints, strokeFlowAngle,
  catForm, canopyForm,
  chromaKeyAlpha, despillColor, gradeMatchParams, styleTierGap, painterlyGradeParams, splitCandidateColumns, assetRouteDecision,
  depthLayerPlan, horizonUndulation, repetitionScore, grainAmpAtDepth,
  basePlateRoute, cellContaminationCrop,
  swingPhysicsCheck, hangRepairRoute, wholeImageRoute, oilAiStyleScore, cleanDigitalRecipe, midgroundFillCheck, compositionDensityCheck,
} from '../adapters/threejs/systems/lighting2d.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const vecNear = (a, b, eps = 1e-9) => a.every((v, i) => near(v, b[i], eps));
// 确定性 LCG，测试不依赖 Math.random。
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('斜平面: 三核法线角误差 < 0.5 度（解析真值）', () => {
  const W = 32, H = 32, field = new Float64Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) field[y * W + x] = 0.3 * x - 0.2 * y;
  }
  const truth = normalFromGradient(0.3, -0.2);
  for (const kernel of ['central', 'sobel', 'scharr']) {
    const normals = heightToNormals(field, W, H, { kernel });
    let maxErr = 0;
    for (let y = 2; y < H - 2; y++) {
      for (let x = 2; x < W - 2; x++) {
        const i = (y * W + x) * 3;
        maxErr = Math.max(maxErr, angleBetweenDeg(
          [normals[i], normals[i + 1], normals[i + 2]], truth));
      }
    }
    assert.ok(maxErr < 0.5, `${kernel} maxErr=${maxErr}`);
  }
});

test('三核单位坡增益一致: h=x 时 gx 恒为 1（归一化锁死）', () => {
  const W = 16, H = 16, field = new Float64Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) field[y * W + x] = x;
  }
  for (const kernel of ['central', 'sobel', 'scharr']) {
    const { gx, gy } = heightGradient(field, W, H, { kernel });
    assert.ok(near(gx[8 * W + 8], 1, 1e-12), `${kernel} gx=${gx[8 * W + 8]}`);
    assert.ok(near(gy[8 * W + 8], 0, 1e-12));
  }
  // 物理步长: dx=2 时同一像素坡的物理斜率减半。
  const { gx } = heightGradient(field, W, H, { kernel: 'sobel', dx: 2 });
  assert.ok(near(gx[8 * W + 8], 0.5, 1e-12));
});

test('负对照: 未归一化 Sobel（除 2 不除 8）增益为 4，能被增益检查抓到', () => {
  // 故意错误实现: 原始权重套 central 的归一化。
  const W = 8, field = new Float64Array(W * W);
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) field[y * W + x] = x;
  }
  const at = (x, y) => field[y * W + x];
  let sx = 0;
  const w = [1, 2, 1];
  for (let k = -1; k <= 1; k++) sx += w[k + 1] * (at(5, 4 + k) - at(3, 4 + k));
  const wrongGain = sx / 2;
  assert.ok(near(wrongGain, 4, 1e-12), '错误实现增益确实是 4 倍');
  assert.ok(!near(wrongGain, 1, 1e-6), '增益检查能判它失败');
});

test('球冠: 高度场法线对照球面解析法线', () => {
  const W = 96, H = 96, R = 40, cx = 48, cy = 48;
  const field = new Float64Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const r2 = (x - cx) ** 2 + (y - cy) ** 2;
      field[y * W + x] = r2 < R * R ? Math.sqrt(R * R - r2) : 0;
    }
  }
  const normals = heightToNormals(field, W, H, { kernel: 'central' });
  let maxErr = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = x - cx, dy = y - cy;
      const r = Math.hypot(dx, dy);
      if (r > 0.7 * R || r < 2) continue;
      const truth = [dx / R, dy / R, Math.sqrt(R * R - r * r) / R];
      const i = (y * W + x) * 3;
      maxErr = Math.max(maxErr, angleBetweenDeg(
        [normals[i], normals[i + 1], normals[i + 2]], truth));
    }
  }
  assert.ok(maxErr < 1.0, `球冠 maxErr=${maxErr} 度`);
});

test('边界: 1x1 / 2x2 与三种策略都不产零法线', () => {
  for (const boundary of ['clamp', 'wrap', 'flat']) {
    for (const [w, h] of [[1, 1], [2, 2], [1, 5], [5, 1]]) {
      const field = new Float64Array(w * h).map((_, i) => i * 0.7);
      const normals = heightToNormals(field, w, h, { boundary, kernel: 'sobel' });
      for (let i = 0; i < w * h; i++) {
        const len = Math.hypot(normals[i * 3], normals[i * 3 + 1],
          normals[i * 3 + 2]);
        assert.ok(near(len, 1, 1e-9),
          `${boundary} ${w}x${h} pixel ${i} len=${len}`);
      }
    }
  }
  // 负对照: 边框不写（零填充）的错误实现会被单位长检查抓到。
  const wrong = new Float64Array(4 * 4 * 3); // 全零，模拟边框未补写
  const len0 = Math.hypot(wrong[0], wrong[1], wrong[2]);
  assert.ok(!near(len0, 1, 1e-9), '零法线能被检查抓到');
});

test('wrap 边界: 周期高度场接缝处梯度连续', () => {
  const W = 64, H = 4, field = new Float64Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) field[y * W + x] = Math.sin(x / W * Math.PI * 2);
  }
  const { gx } = heightGradient(field, W, H, { boundary: 'wrap' });
  const seam = gx[1 * W + 0], inner = gx[1 * W + 1];
  assert.ok(Math.abs(seam - inner) < 0.05, `seam=${seam} inner=${inner}`);
  const clamped = heightGradient(field, W, H, { boundary: 'clamp' }).gx;
  assert.ok(Math.abs(clamped[1 * W + 0] - inner) > Math.abs(seam - inner),
    'clamp 接缝误差大于 wrap');
});

test('rowDirection down: 贴图行序翻 gy 号', () => {
  const W = 8, H = 8, field = new Float64Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) field[y * W + x] = y; // row 向下递增
  }
  const up = heightGradient(field, W, H, { rowDirection: 'up' }).gy;
  const down = heightGradient(field, W, H, { rowDirection: 'down' }).gy;
  assert.ok(near(up[4 * W + 4], 1, 1e-12));
  assert.ok(near(down[4 * W + 4], -1, 1e-12));
});

test('法线变换: 镜像 / 旋转 90 度 / 非均匀缩放 / atlas 旋转', () => {
  const n = normalFromGradient(0.5, 0.25);
  const mirrored = mirrorNormalX(n);
  assert.ok(near(mirrored[0], -n[0], 1e-12) && near(mirrored[1], n[1], 1e-12));
  const rotated = rotateNormalZ(n, 90);
  assert.ok(near(rotated[0], -n[1], 1e-12) && near(rotated[1], n[0], 1e-12)
    && near(rotated[2], n[2], 1e-12), JSON.stringify(rotated));
  // 非均匀缩放 x2: 逆转置使 nx 减半（坡变缓），不是乘 2。
  const scaled = transformNormal2D(normalFromGradient(1, 0), [2, 0, 0, 1]);
  const expected = normalFromGradient(0.5, 0);
  assert.ok(vecNear(scaled, expected, 1e-12), JSON.stringify(scaled));
  assert.ok(vecNear(atlasQuarterTurnNormal(n, 1), rotated, 1e-12));
  assert.ok(vecNear(atlasQuarterTurnNormal(n, 4), n, 1e-12));
});

test('RNM 单位元: detail 平坦时输出等于 base', () => {
  for (const base of [[0, 0, 1], normalFromGradient(0.8, -0.3),
    normalFromGradient(-2, 1.5)]) {
    const out = rnmCombine(base, [0, 0, 1]);
    assert.ok(angleBetweenDeg(out, base) < 1e-9, JSON.stringify(out));
  }
  // base 平坦时输出等于 detail。
  const detail = normalFromGradient(0.4, 0.9);
  assert.ok(angleBetweenDeg(rnmCombine([0, 0, 1], detail), detail) < 1e-9);
  // 组合结果仍是单位向量且被 base 倾斜带偏。
  const combined = rnmCombine(normalFromGradient(1, 0), detail);
  assert.ok(near(Math.hypot(...combined), 1, 1e-12));
  assert.ok(combined[0] < detail[0], 'base 朝 -x 倾斜把组合法线带向 -x');
});

test('法线编码往返: RGB 与 RG（正半球）', () => {
  const n = normalFromGradient(0.6, -0.4);
  assert.ok(angleBetweenDeg(decodeNormalRGB(encodeNormalRGB(n)), n) < 1e-9);
  assert.ok(angleBetweenDeg(decodeNormalRG(encodeNormalRG(n)), n) < 1e-9);
});

test('EDT 与 brute-force 全等（含各向异性步长）', () => {
  const W = 24, H = 18, rand = rng(42);
  const mask = new Uint8Array(W * H);
  for (let i = 0; i < mask.length; i++) mask[i] = rand() < 0.4 ? 1 : 0;
  const bg = mask.map(v => v ? 0 : 1);
  const dx = 1.5, dy = 0.75;
  const edt = edtToSeeds(bg, W, H, { dx, dy });
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let best = Infinity;
      for (let sy = 0; sy < H; sy++) {
        for (let sx = 0; sx < W; sx++) {
          if (!bg[sy * W + sx]) continue;
          best = Math.min(best,
            Math.hypot((x - sx) * dx, (y - sy) * dy));
        }
      }
      assert.ok(near(edt[y * W + x], best, 1e-9),
        `(${x},${y}) edt=${edt[y * W + x]} brute=${best}`);
    }
  }
  const sdf = signedDistanceField(mask, W, H, { dx, dy });
  for (let i = 0; i < mask.length; i++) {
    assert.equal(Math.sign(sdf[i]) >= 0, !!mask[i] || sdf[i] === 0);
  }
  // 空 mask: 无背景种子时距离为 Infinity，不伪装成 0。
  const full = new Uint8Array(4).fill(1);
  const none = edtToSeeds(new Uint8Array(4), 2, 2);
  assert.equal(none[0], Infinity);
  assert.ok(full.length === 4);
});

test('JFA 误差如实计数: 与 EDT 对照，不冒充精确', () => {
  const W = 128, H = 128, rand = rng(3); // 该种子下 JFA 确有错像素
  const mask = new Uint8Array(W * H).fill(1);
  // 32 个背景种子点（其余为前景），复现种子竞争边界误差场景。
  for (let i = 0; i < 32; i++) {
    mask[((rand() * H) | 0) * W + ((rand() * W) | 0)] = 0;
  }
  const bg = mask.map(v => v ? 0 : 1);
  const edt = edtToSeeds(bg, W, H);
  const jfa = jfaDistanceToBackground(mask, W, H);
  let wrong = 0, maxErr = 0;
  for (let i = 0; i < W * H; i++) {
    if (!mask[i]) continue;
    const err = Math.abs(jfa.distance[i] - edt[i]);
    if (err > 1e-9) wrong++;
    maxErr = Math.max(maxErr, err);
  }
  // JFA 是近似: 该配置确有错像素（非空转），但误差有界。
  assert.ok(wrong > 0, 'JFA 误差真实存在，不冒充精确');
  assert.ok(wrong < W * H * 0.02, `wrong=${wrong}`);
  assert.ok(maxErr < 4, `maxErr=${maxErr}`);
  const jfaPlus = jfaDistanceToBackground(mask, W, H, { extraPass: true });
  let wrongPlus = 0;
  for (let i = 0; i < W * H; i++) {
    if (mask[i] && Math.abs(jfaPlus.distance[i] - edt[i]) > 1e-9) wrongPlus++;
  }
  assert.ok(wrongPlus <= wrong, `JFA+1 wrong=${wrongPlus} <= ${wrong}`);
});

test('剖面族: 高度单调、圆剖面导数正则化有限', () => {
  for (const profile of ['linear', 'smoothstep', 'concave', 'round']) {
    let prev = -1;
    for (let i = 0; i <= 20; i++) {
      const h = profileHeight(i / 20, profile);
      assert.ok(h >= prev && h >= 0 && h <= 1.0001, `${profile} h=${h}`);
      prev = h;
      const d = profileDerivative(i / 20, profile);
      assert.ok(Number.isFinite(d) && d >= 0 && d <= 16,
        `${profile} derivative=${d}`);
    }
    assert.ok(near(profileHeight(1, profile), 1, 1e-9));
  }
  // 圆剖面 t=0 未正则化导数发散，正则化后有限且随 delta 减小而增大。
  const dCoarse = profileDerivative(0, 'round', { regularization: 0.2 });
  const dFine = profileDerivative(0, 'round', { regularization: 0.02 });
  assert.ok(dFine > dCoarse && Number.isFinite(dFine));
});

test('alpha 剖面法线: 圆盘边缘朝外倾斜、中心平坦、透明区平法线', () => {
  const W = 64, H = 64, alpha = new Float64Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      alpha[y * W + x] = Math.hypot(x - 32, y - 32) < 24 ? 1 : 0;
    }
  }
  const { normals } = alphaProfileNormals(alpha, W, H,
    { radius: 10, depth: 10, profile: 'round' });
  const at = (x, y) => {
    const i = (y * W + x) * 3;
    return [normals[i], normals[i + 1], normals[i + 2]];
  };
  assert.ok(vecNear(at(32, 32), [0, 0, 1], 1e-9), '中心平坦');
  assert.ok(at(54, 32)[0] > 0.3, `右缘朝 +x 倾斜 ${at(54, 32)}`);
  assert.ok(at(10, 32)[0] < -0.3, '左缘朝 -x 倾斜');
  assert.ok(at(32, 54)[1] > 0.3, '上缘朝 +y 倾斜');
  assert.ok(vecNear(at(2, 2), [0, 0, 1], 1e-9), '透明区平法线非零向量');
});

test('直接光: 衰减与 N·L 语义分离、spot 锥、visibility 透射', () => {
  const base = { point: [0, 0, 0], normal: [0, 0, 1], albedo: [1, 1, 1],
    specular: { model: 'none' } };
  // 灯在正上方 z=10: N·L=1，linear 衰减 range=20 -> 0.5。
  const r1 = evaluateDirectLight({ ...base, lights: [
    { type: 'point', position: [0, 0, 10], range: 20, attenuation: 'linear' }] });
  assert.ok(near(r1.perLight[0].ndl, 1, 1e-12));
  assert.ok(near(r1.perLight[0].attenuation, 0.5, 1e-12));
  assert.ok(near(r1.rgb[0], 0.5, 1e-12));
  // 灯移到侧面同距离: 衰减不变，N·L 变小 —— 两语义独立。
  const r2 = evaluateDirectLight({ ...base, lights: [
    { type: 'point', position: [10, 0, 0], range: 20, attenuation: 'linear' }] });
  assert.ok(near(r2.perLight[0].attenuation, 0.5, 1e-12));
  assert.ok(near(r2.perLight[0].ndl, 0, 1e-12));
  assert.ok(near(r2.rgb[0], 0, 1e-12));
  // xy 衰减距离: 灯高不进衰减。
  const r3 = evaluateDirectLight({ ...base, lights: [
    { type: 'point', position: [0, 0, 100], range: 20,
      attenuation: 'linear', attenuationDistance: 'xy' }] });
  assert.ok(near(r3.perLight[0].attenuation, 1, 1e-12));
  // spot: 锥外为 0，锥内为正。
  const spot = { type: 'spot', position: [0, 0, 10], direction: [0, 0, -1],
    innerAngleDeg: 20, outerAngleDeg: 30, attenuation: 'none' };
  assert.ok(evaluateDirectLight({ ...base, lights: [spot] }).rgb[0] > 0.9);
  const offAxis = evaluateDirectLight({ ...base, point: [20, 0, 0],
    lights: [spot] });
  assert.ok(near(offAxis.rgb[0], 0, 1e-12));
  // 彩色透射 visibility 逐通道乘。
  const tinted = evaluateDirectLight({ ...base, lights: [
    { type: 'directional', direction: [0, 0, -1], visibility: [1, 0.5, 0] }] });
  assert.ok(vecNear(tinted.rgb, [1, 0.5, 0], 1e-12));
  // ambient 与 emission 分账: 满 emission 不被 ambient 重复放大。
  const emissive = evaluateDirectLight({ ...base, emission: [2, 0, 0],
    ambient: [0.1, 0.1, 0.1], lights: [] });
  assert.ok(vecNear(emissive.rgb, [2.1, 0.1, 0.1], 1e-12));
});

test('高光两档: Blinn 与 GGX 有限、朝向正确、粗糙度展宽', () => {
  const base = { point: [0, 0, 0], normal: [0, 0, 1], albedo: [0, 0, 0],
    lights: [{ type: 'point', position: [0, 0, 10], attenuation: 'none' }] };
  const blinn = evaluateDirectLight({ ...base,
    specular: { model: 'blinn', shininess: 64, strength: 0.25 } });
  assert.ok(near(blinn.specular[0], 0.25, 1e-9));
  const ggxSmooth = evaluateDirectLight({ ...base,
    specular: { model: 'ggx', roughness: 0.1 } });
  const ggxRough = evaluateDirectLight({ ...base,
    specular: { model: 'ggx', roughness: 0.8 } });
  assert.ok(ggxSmooth.specular.every(Number.isFinite));
  assert.ok(ggxSmooth.specular[0] > ggxRough.specular[0],
    '光滑面峰值更高');
  assert.ok(ggxRough.specular[0] > 0);
});

test('线段光源可见率: 解析 vs 4000 样本复现文档量级', () => {
  const a = 4, b = 20, h = 5;
  const expectedMaxErr = { 25: 1e-9, 40: 1e-9, 80: 1.2e-4, 160: 1.6e-4 };
  const maes = [];
  for (const c of [25, 40, 80, 160]) {
    let maxErr = 0, maeSum = 0, count = 0;
    for (let yi = -320; yi <= 320; yi++) {
      const y = yi / 4;
      const analytic = segmentLightVisibility({ a, b, h, c, y });
      const sampled = sampledSegmentVisibility({ a, b, h, c, y, samples: 4000 });
      maxErr = Math.max(maxErr, Math.abs(analytic - sampled));
      // 固定宽 4px ramp 负对照（中心投影边界常宽柔边）。
      const fixed = Math.min(1, Math.max(0, (Math.abs(y) - h * c / b + 2) / 4));
      maeSum += Math.abs(analytic - fixed);
      count++;
    }
    assert.ok(maxErr <= expectedMaxErr[c], `c=${c} maxErr=${maxErr}`);
    maes.push(maeSum / count);
    assert.ok(near(penumbraWidth(a, b, c), 2 * a * (c - b) / b, 1e-12));
  }
  assert.ok(maes[3] > maes[0] * 10,
    `固定柔边 MAE 随距离恶化 ${maes.map(v => v.toFixed(4))}`);
  // 本影中心全挡、远处全通、a->0 趋硬边。
  assert.equal(segmentLightVisibility({ a, b, h, c: 40, y: 0 }), 0);
  assert.equal(segmentLightVisibility({ a, b, h, c: 40, y: 100 }), 1);
  assert.ok(segmentLightVisibility({ a: 0.001, b, h, c: 40, y: 10.5 }) > 0.99);
});

test('圆段面积比例: 端点与中点', () => {
  assert.ok(near(circleSegmentBlockedFraction(1), 0, 1e-12));
  assert.ok(near(circleSegmentBlockedFraction(0), 0.5, 1e-12));
  assert.ok(near(circleSegmentBlockedFraction(-1), 1, 1e-12));
});

test('fluence 结合律（含彩色透射）与不透明墙零泄漏', () => {
  const rand = rng(1234);
  let maxErr = 0;
  for (let i = 0; i < 10000; i++) {
    const seg = () => makeFluence(
      [rand() * 4, rand() * 4, rand() * 4],
      [rand(), rand(), rand()]);
    const [x, y, z] = [seg(), seg(), seg()];
    const left = fluenceOver(fluenceOver(x, y), z);
    const right = fluenceOver(x, fluenceOver(y, z));
    for (let ch = 0; ch < 3; ch++) {
      maxErr = Math.max(maxErr, Math.abs(left.rgb[ch] - right.rgb[ch]));
      maxErr = Math.max(maxErr,
        Math.abs(left.transmittance[ch] - right.transmittance[ch]));
    }
  }
  assert.ok(maxErr < 1e-12, `结合律 maxErr=${maxErr}`);
  // 单位元与不透明墙: 墙后强光泄漏恒为 0。
  const light = makeFluence([10, 10, 10], 0);
  assert.ok(vecNear(fluenceOver(emptyFluence(), light).rgb, [10, 10, 10]));
  const behindWall = chainFluence([opaqueFluence([0, 0, 0]), light]);
  assert.ok(vecNear(behindWall.rgb, [0, 0, 0], 0), '墙后泄漏为 0');
  assert.equal(behindWall.transmittance, 0);
  // 交换律不成立: 先光后墙与先墙后光不同。
  const lightFirst = chainFluence([light, opaqueFluence([0, 0, 0])]);
  assert.ok(lightFirst.rgb[0] > 0);
  // 彩色透射串联逐通道乘。
  const tinted = chainFluence([
    makeFluence([0, 0, 0], [1, 0.5, 0]),
    makeFluence([2, 2, 2], 1)]);
  assert.ok(vecNear(tinted.rgb, [2, 1, 0], 1e-12));
  const blended = fluenceBlend(emptyFluence(), opaqueFluence([1, 1, 1]), 0.5);
  assert.ok(near(blended.transmittance, 0.5, 1e-12));
});

test('RC 布局表复现: 512 方阵五级记录数恒定', () => {
  const { rows, totalRecords, totalBytes } = rcLayout(
    { width: 512, height: 512, spacing0: 2, directions0: 4, interval0: 4,
      levels: 5 });
  const expected = [
    [2, 256 * 256, 4, 0, 4],
    [4, 128 * 128, 16, 4, 20],
    [8, 64 * 64, 64, 20, 84],
    [16, 32 * 32, 256, 84, 340],
    [32, 16 * 16, 1024, 340, 1364],
  ];
  rows.forEach((row, i) => {
    const [spacing, probes, dirs, start, end] = expected[i];
    assert.equal(row.spacing, spacing);
    assert.equal(row.probeCount, probes);
    assert.equal(row.directions, dirs);
    assert.equal(row.intervalStart, start);
    assert.equal(row.intervalEnd, end);
    assert.equal(row.records, 262144);
  });
  assert.equal(totalRecords, 5 * 262144);
  assert.equal(totalBytes, 10 * 1048576); // RGBA16F 名义 10 MiB
});

test('HRC 内存表复现量级: 参考布局下界', () => {
  const table = [
    [256, 2358272, 31.49],
    [512, 10483712, 137.98],
    [1024, 46133248, 599.95],
  ];
  for (const [size, records, totalMiB] of table) {
    const est = hrcMemoryEstimate(size);
    assert.equal(est.cacheRecords, records, `${size} cacheRecords`);
    assert.ok(Math.abs(est.totalMiB - totalMiB) < 0.05,
      `${size} total=${est.totalMiB}`);
  }
});

test('可见性原语: 射线扇 / 径向 atlas PCF / SDF 软影', () => {
  // 右侧 x=10 竖墙: 朝右射线命中 10，朝左命中 range。
  const fan = raycastFan([0, 0], [[10, -5, 10, 5]], 4, 100);
  assert.ok(near(fan[0].distance, 10, 1e-9));
  assert.ok(near(fan[2].distance, 100, 1e-9));
  // atlas 全方向遮挡距离 5: 距离 3 可见，距离 8 不可见。
  const atlas = new Float64Array(64).fill(5);
  assert.equal(radialShadowVisibility(atlas, 0.3, 3), 1);
  assert.equal(radialShadowVisibility(atlas, 0.3, 8), 0);
  // 半边 atlas 遮挡: 边界处 PCF 给中间值。
  const half = new Float64Array(64).fill(100);
  for (let i = 0; i < 32; i++) half[i] = 1;
  const edge = radialShadowVisibility(half, 0, 50, { pcfTaps: 5 });
  assert.ok(edge > 0 && edge < 1, `PCF edge=${edge}`);
  // SDF 圆遮挡: 穿心射线 vis=0，远离射线 vis=1。
  const circle = (x, y) => Math.hypot(x - 10, y) - 3;
  assert.equal(sdfSoftShadow([0, 0], [1, 0], circle, { maxDist: 30 }), 0);
  assert.equal(sdfSoftShadow([0, 10], [1, 0], circle, { maxDist: 30 }), 1);
});

test('调度: light list 筛选截断计数、layer 分批边界', () => {
  const lights = [
    { type: 'point', position: [1, 0], range: 10, intensity: 1, layerMask: 1 },
    { type: 'point', position: [100, 0], range: 10, intensity: 5, layerMask: 1 },
    { type: 'point', position: [2, 0], range: 10, intensity: 1, layerMask: 2 },
    { type: 'directional', intensity: 0.5, layerMask: 1 },
    { type: 'point', position: [1, 0], range: 10, intensity: 9,
      layerMask: 1, enabled: false },
  ];
  const sel = selectLightsForItem(
    { position: [0, 0], layerMask: 1 }, lights, { maxLights: 1 });
  assert.equal(sel.candidateCount, 2, 'range/mask/enabled 三重筛选');
  assert.equal(sel.selected.length, 1);
  assert.equal(sel.dropped, 1, '截断计数上报不静默');
  assert.equal(sel.selected[0].index, 0, '近灯影响度优先');
  const groups = groupAdjacentByLightSet([
    { id: 'a', lightIds: [1, 2] },
    { id: 'b', lightIds: [2, 1] },
    { id: 'c', lightIds: [1, 2], breakBefore: true },
    { id: 'd', lightIds: [3] },
  ]);
  assert.equal(groups.length, 3);
  assert.deepEqual(groups[0].items.map(i => i.id), ['a', 'b']);
  assert.deepEqual(groups[1].items.map(i => i.id), ['c']);
});

test('cache key: 字段顺序无关、关键字段敏感、灯参数不进 normal key', () => {
  const recipe = { source: 'alpha', profile: 'round', physicalScale: 2,
    kernel: 'sobel', boundary: 'clamp', width: 128, height: 128,
    algorithmVersion: 1 };
  const reordered = { algorithmVersion: 1, height: 128, width: 128,
    boundary: 'clamp', kernel: 'sobel', physicalScale: 2,
    profile: 'round', source: 'alpha' };
  assert.equal(normalRecipeCacheKey(recipe), normalRecipeCacheKey(reordered));
  assert.notEqual(normalRecipeCacheKey(recipe),
    normalRecipeCacheKey({ ...recipe, profile: 'linear' }));
  assert.equal(normalRecipeCacheKey(recipe),
    normalRecipeCacheKey({ ...recipe, lightPosition: [9, 9] }),
    '灯位置不使 normal cache 失效');
  assert.notEqual(
    visibilityCacheKey({ geometryVersion: 1, lightId: 'a' }),
    visibilityCacheKey({ geometryVersion: 2, lightId: 'a' }));
});

/* ---- 第二轮：RC 传输 / wedge / DAG / deferred ---- */

function rcScene(W, H) {
  return {
    width: W, height: H,
    emission: new Float64Array(W * H * 3),
    opacity: new Float64Array(W * H),
    albedo: new Float64Array(W * H * 3),
  };
}
function rcSet(s, x, y, e = [0, 0, 0], alb = [0, 0, 0]) {
  const i = y * s.width + x;
  s.opacity[i] = 1; s.emission.set(e, i * 3); s.albedo.set(alb, i * 3);
}
function gapWallScene(gap) {
  const s = rcScene(64, 64);
  for (let y = 24; y < 40; y++) {
    for (let x = 4; x < 10; x++) rcSet(s, x, y, [3, 2.4, 1.6]);
  }
  for (let y = 0; y < 64; y++) {
    if (gap && y >= 28 && y < 36) continue;
    rcSet(s, 32, y);
  }
  return s;
}
function rcMaeVsOracle(s, rc, bf) {
  let mae = 0, maxErr = 0, n = 0, oracleMean = 0;
  for (let y = 0; y < 64; y += 2) for (let x = 0; x < 64; x += 2) {
    const i = y * 64 + x;
    if (s.opacity[i] >= 1) continue;
    oracleMean += bf[i * 3];
    for (let c = 0; c < 3; c++) {
      const e = Math.abs(rc.irradiance[i * 3 + c] - bf[i * 3 + c]);
      mae += e; maxErr = Math.max(maxErr, e); n++;
    }
  }
  return { mae: mae / n, maxErr, oracleMeanR: oracleMean / (n / 3) };
}

test('RC 传输 vs 720 方向 oracle：缺口墙 MAE 与相对误差有界', () => {
  const s = gapWallScene(true);
  const bf = bruteForceIrradiance(s, { directions: 720, sampleStep: 2 });
  const rc = rcTransportCPU(s);
  const { mae, maxErr, oracleMeanR } = rcMaeVsOracle(s, rc, bf);
  assert.ok(mae < 0.04, `MAE ${mae}`);
  assert.ok(mae / oracleMeanR < 0.18, `relMAE ${mae / oracleMeanR}`);
  assert.ok(maxErr < 0.35, `maxErr ${maxErr}`);
  assert.ok(rc.levels.length >= 5);
  assert.equal(rc.levels[0].spacing, 1);
});

test('RC 薄墙漏光如实量化：remarch-occlusion 均值显著低于 bilinear，峰值不归零', () => {
  const s = gapWallScene(false); // 全高 1 cell 薄墙，oracle 右侧恒 0
  const bf = bruteForceIrradiance(s, { directions: 360, sampleStep: 4 });
  for (let y = 0; y < 64; y += 4) for (let x = 36; x < 64; x += 4) {
    assert.equal(bf[(y * 64 + x) * 3], 0, 'oracle 墙后必须为 0');
  }
  const leak = (rc) => {
    let sum = 0, max = 0, n = 0;
    for (let y = 0; y < 64; y++) for (let x = 34; x < 64; x++) {
      const v = rc.irradiance[(y * 64 + x) * 3];
      sum += v; max = Math.max(max, v); n++;
    }
    return { mean: sum / n, max };
  };
  const bilinear = leak(rcTransportCPU(s, { mergeMode: 'bilinear' }));
  const remarch = leak(rcTransportCPU(s));
  assert.ok(bilinear.mean > 0.03, `bilinear 漏光应真实存在 ${bilinear.mean}`);
  assert.ok(remarch.mean < bilinear.mean * 0.55,
    `remarch ${remarch.mean} vs bilinear ${bilinear.mean}`);
  assert.ok(remarch.max > 0.05,
    '峰值漏光不归零必须如实保留，不得宣称无漏光');
});

test('RC 均匀背景解析真值：空场景 irradiance 恒等于 background', () => {
  const s = rcScene(32, 32);
  const rc = rcTransportCPU(s, { background: [0.4, 0.5, 0.6] });
  let maxErr = 0;
  for (let i = 0; i < 32 * 32; i++) {
    for (let c = 0; c < 3; c++) {
      maxErr = Math.max(maxErr,
        Math.abs(rc.irradiance[i * 3 + c] - [0.4, 0.5, 0.6][c]));
    }
  }
  assert.ok(maxErr < 1e-9, `maxErr ${maxErr}`);
  const f = marchFluence(s, [16.5, 16.5], [1, 0], 0, 100,
    { background: [0.4, 0.5, 0.6] });
  assert.ok(vecNear(f.rgb, [0.4, 0.5, 0.6], 1e-12));
  assert.equal(f.transmittance, 0);
});

test('一跳 bounce：红墙泛红、分账不重复、能量不增', () => {
  const s = rcScene(64, 64);
  for (let x = 8; x < 56; x++) {
    for (let y = 58; y < 62; y++) rcSet(s, x, y, [2.5, 2.5, 2.5]);
  }
  for (let y = 8; y < 58; y++) {
    for (let x = 6; x < 9; x++) rcSet(s, x, y, [0, 0, 0], [0.85, 0.12, 0.1]);
  }
  for (let x = 0; x < 64; x++) {
    for (let y = 4; y < 7; y++) rcSet(s, x, y, [0, 0, 0], [0.8, 0.8, 0.8]);
  }
  const r = rcBounceCPU(s);
  const mean = (field, x0, x1) => {
    const acc = [0, 0, 0]; let n = 0;
    for (let y = 20; y < 44; y++) for (let x = x0; x < x1; x++) {
      const i = y * 64 + x;
      for (let c = 0; c < 3; c++) acc[c] += field[i * 3 + c];
      n++;
    }
    return acc.map(v => v / n);
  };
  const nearInd = mean(r.indirect, 10, 16);
  const farInd = mean(r.indirect, 44, 52);
  assert.ok(nearInd[0] > nearInd[1] * 3,
    `近红墙 indirect 应显著泛红 ${nearInd}`);
  assert.ok(nearInd[0] > farInd[0] * 3, '泛红随距离衰减');
  // 分账：total = direct + indirect 逐元素精确，原始 emission 只进 direct
  for (let i = 0; i < r.total.length; i++) {
    assert.ok(near(r.total[i], r.direct[i] + r.indirect[i], 1e-12));
  }
  // 能量：indirect 峰值不超 bounce 源峰值；总量远小于 direct 总量
  let maxInd = 0, maxBounce = 0, sumInd = 0, sumDir = 0;
  for (let i = 0; i < 64 * 64; i++) {
    for (let c = 0; c < 3; c++) {
      maxInd = Math.max(maxInd, r.indirect[i * 3 + c]);
      maxBounce = Math.max(maxBounce, r.bounceEmission[i * 3 + c]);
      sumInd += r.indirect[i * 3 + c];
      sumDir += r.direct[i * 3 + c];
    }
  }
  assert.ok(maxInd <= maxBounce + 1e-9, `${maxInd} <= ${maxBounce}`);
  assert.ok(sumInd < sumDir * 0.2, `sumInd/sumDir ${sumInd / sumDir}`);
});

/* 独立的线段-多边形相交（MC oracle 用，不复用被测投影逻辑） */
function segHitsPolygon(P, Q, poly) {
  const cross = (u, v) => u[0] * v[1] - u[1] * v[0];
  const d1 = [Q[0] - P[0], Q[1] - P[1]];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const d2 = [b[0] - a[0], b[1] - a[1]];
    const denom = cross(d1, d2);
    if (Math.abs(denom) < 1e-15) continue;
    const t = cross([a[0] - P[0], a[1] - P[1]], d2) / denom;
    const u = cross([a[0] - P[0], a[1] - P[1]], d1) / denom;
    if (t > 1e-9 && t < 1 - 1e-9 && u >= 0 && u <= 1) return true;
  }
  return false;
}

test('wedge 解析区间 vs 4000 分层采样，antumbra 本影消失', () => {
  // 光段 y∈[-8,8] 大于遮挡 y∈[-5,5]：远处中心可见率 >0（antumbra）
  const casters = [[[19.5, -5], [20.5, -5], [20.5, 5], [19.5, 5]]];
  for (const y of [-40, -20, 0, 20, 40]) {
    const v = segmentLightVisibilityPolygons([160, y], [0, -8], [0, 8], casters);
    let vis = 0;
    const N = 4000;
    for (let i = 0; i < N; i++) {
      const q = -8 + 16 * (i + 0.5) / N;
      if (!segHitsPolygon([160, y], [0, q], casters[0])) vis++;
    }
    assert.ok(Math.abs(v - vis / N) < 0.002, `y=${y} ${v} vs ${vis / N}`);
  }
  const center = segmentLightVisibilityPolygons([160, 0], [0, -8], [0, 8], casters);
  // 解析段模型（a=8,b=20,h=5,c=160）中心 V≈0.286，矩形厚度使数值略偏
  const analytic = segmentLightVisibility({ a: 8, b: 20, h: 5, c: 160, y: 0 });
  assert.ok(center > 0.2, `antumbra 中心应有光 ${center}`);
  assert.ok(Math.abs(center - analytic) < 0.02, `${center} vs ${analytic}`);
  // 光源小于遮挡时远处仍有本影：a=4 中心 V=0
  const umbra = segmentLightVisibilityPolygons([160, 0], [0, -4], [0, 4], casters);
  assert.ok(umbra < 0.01, `本影中心应近 0，${umbra}`);
});

test('wedge 多 caster 并集不重复扣减 vs 随机 MC', () => {
  const casters = [
    [[30, -10], [38, -10], [38, 2], [30, 2]],
    [[34, -2], [44, -2], [44, 12], [34, 12]],
  ];
  const rand = rng(42);
  let mae = 0, cnt = 0;
  for (let gy = -30; gy <= 30; gy += 6) {
    for (let gx = 60; gx <= 120; gx += 12) {
      const P = [gx, gy];
      const v = segmentLightVisibilityPolygons(P, [0, -14], [0, 14], casters);
      let vis = 0;
      const N = 4000;
      for (let i = 0; i < N; i++) {
        const q = -14 + 28 * rand();
        if (!casters.some(p => segHitsPolygon(P, [0, q], p))) vis++;
      }
      mae += Math.abs(v - vis / N); cnt++;
      // 并集不变量：v ≤ min(v1,v2)（多挡只会更暗），
      // v ≥ v1+v2-1（重叠部分不重复扣减的下界）
      const v1 = segmentLightVisibilityPolygons(P, [0, -14], [0, 14], [casters[0]]);
      const v2 = segmentLightVisibilityPolygons(P, [0, -14], [0, 14], [casters[1]]);
      assert.ok(v <= Math.min(v1, v2) + 1e-9, `并集 ${v} > min ${Math.min(v1, v2)}`);
      assert.ok(v >= v1 + v2 - 1 - 1e-9, `并集 ${v} < 下界 ${v1 + v2 - 1}`);
    }
  }
  assert.ok(mae / cnt < 0.01, `MC MAE ${mae / cnt}`);
});

test('wedge 退化情形不崩：内/边上/零长边/光在 caster 内', () => {
  const caster = [[30, -8], [36, -8], [36, 8], [30, 8]];
  assert.equal(segmentLightVisibilityPolygons([33, 0], [0, -8], [0, 8], [caster]), 0);
  const onEdge = segmentLightVisibilityPolygons([30, 0], [0, -8], [0, 8], [caster]);
  assert.ok(Number.isFinite(onEdge) && onEdge >= 0 && onEdge <= 1);
  const zeroEdge = segmentLightVisibilityPolygons([90, 0], [0, -8], [0, 8],
    [[[30, -8], [30, -8], [36, 8], [30, 8]]]);
  assert.ok(Number.isFinite(zeroEdge) && zeroEdge >= 0 && zeroEdge <= 1);
  const lightInside = segmentLightVisibilityPolygons([90, 0], [33, -4], [33, 4], [caster]);
  assert.ok(Number.isFinite(lightInside) && lightInside <= 0.01);
  assert.equal(segmentLightVisibilityPolygons([90, 0], [0, -8], [0, 8], []), 1);
  assert.equal(blockedIntervalOnSegment([90, 0], [0, 0], [0, 0], caster), null);
});

test('圆盘光弦积分 vs 盘内 MC 采样', () => {
  const casters = [[[30, -8], [36, -8], [36, 8], [30, 8]]];
  const rand = rng(1234);
  for (const P of [[90, 25], [70, -18], [90, 0]]) {
    const v = diskLightVisibilityPolygons(P, [0, 0], 12, casters, { chords: 32 });
    let vis = 0, tot = 0;
    while (tot < 20000) {
      const q = [(rand() * 2 - 1) * 12, (rand() * 2 - 1) * 12];
      if (q[0] ** 2 + q[1] ** 2 > 144) continue;
      tot++;
      if (!segHitsPolygon(P, q, casters[0])) vis++;
    }
    assert.ok(Math.abs(v - vis / tot) < 0.01, `P=${P} ${v} vs ${vis / tot}`);
  }
  // 弦数收敛：24 vs 96 弦差小
  const v24 = diskLightVisibilityPolygons([90, 25], [0, 0], 12, casters, { chords: 24 });
  const v96 = diskLightVisibilityPolygons([90, 25], [0, 0], 12, casters, { chords: 96 });
  assert.ok(Math.abs(v24 - v96) < 0.005, `${v24} vs ${v96}`);
});

test('DAG：拓扑执行、dirty 只重算下游、cache 命中、环报错', () => {
  const g = new RecipeGraph([
    { id: 'h', type: 'noise', params: { width: 32, height: 32, cell: 8, seed: 7, amplitude: 2 } },
    { id: 'n', type: 'height-normal', params: { strength: 1 }, inputs: ['h'] },
    { id: 'a', type: 'shape-alpha', params: { width: 32, height: 32, shape: 'circle', radius: 12 } },
    { id: 'pn', type: 'profile-normal', params: { radius: 6 }, inputs: ['a'] },
    { id: 'fuse', type: 'rnm-fuse', params: { strength: 0.8 }, inputs: ['pn', 'n'] },
    { id: 'alb', type: 'const', params: { width: 32, height: 32, channels: 3, value: 0.5 } },
    { id: 'mat', type: 'material-pack', params: { roughness: 0.4 }, inputs: ['alb'] },
  ]);
  const fuse1 = g.evaluate('fuse');
  g.evaluate('mat');
  assert.deepEqual(g.executionCounts(),
    { h: 1, n: 1, a: 1, pn: 1, fuse: 1, alb: 1, mat: 1 });
  // 法线场单位长
  for (let i = 0; i < 32 * 32; i++) {
    const l = Math.hypot(fuse1.data[i * 3], fuse1.data[i * 3 + 1], fuse1.data[i * 3 + 2]);
    assert.ok(near(l, 1, 1e-9));
  }
  // 重复求值全 cache 命中，零重算
  const hitsBefore = g.cacheHits;
  g.evaluate('fuse');
  assert.equal(g.executionCounts().fuse, 1);
  assert.ok(g.cacheHits > hitsBefore);
  // 改 seed：只有 h/n/fuse 重算，无关分支 a/pn/alb/mat 不动
  g.setParam('h', 'seed', 8);
  const fuse2 = g.evaluate('fuse');
  assert.deepEqual(g.executionCounts(),
    { h: 2, n: 2, a: 1, pn: 1, fuse: 2, alb: 1, mat: 1 });
  let changed = 0;
  for (let i = 0; i < fuse1.data.length; i++) {
    if (Math.abs(fuse1.data[i] - fuse2.data[i]) > 1e-6) changed++;
  }
  assert.ok(changed > 100, 'seed 变化应真实改变输出');
  // 同值 setParam：key 未变，cache 命中不重算
  g.setParam('h', 'seed', 8);
  g.evaluate('fuse');
  assert.equal(g.executionCounts().h, 2);
  // 确定性：同 recipe 新图输出逐元素一致
  const g2 = new RecipeGraph([
    { id: 'h', type: 'noise', params: { width: 32, height: 32, cell: 8, seed: 8, amplitude: 2 } },
    { id: 'n', type: 'height-normal', params: { strength: 1 }, inputs: ['h'] },
  ]);
  const n2 = g2.evaluate('n');
  const n1 = g.evaluate('n');
  for (let i = 0; i < n1.data.length; i++) assert.equal(n1.data[i], n2.data[i]);
  // 环检测与未知节点
  assert.throws(() => new RecipeGraph([
    { id: 'x', type: 'scale', inputs: ['y'] },
    { id: 'y', type: 'scale', inputs: ['x'] },
  ]).evaluate('x'), /cycle detected: x -> y -> x/);
  assert.throws(() => g.evaluate('nope'), /unknown node/);
  assert.throws(() => new RecipeGraph([{ id: 'z', type: 'bogus' }]),
    /unknown node type/);
});

test('deferred vs forward：不透明逐像素一致，透明叠层丢下层法线可量化', () => {
  const W = 64, H = 64;
  const height = new Float64Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      height[y * W + x] = Math.sin(x * 0.35) * 2 + Math.cos(y * 0.3) * 2;
    }
  }
  const base = {
    alpha: new Float64Array(W * H).fill(1),
    albedo: [0.55, 0.4, 0.3],
    normal: heightToNormals(height, W, H, { strength: 1 }),
    specular: { model: 'blinn', strength: 0.2, shininess: 40 },
  };
  const glassAlpha = new Float64Array(W * H).fill(0);
  for (let y = 12; y < 52; y++) {
    for (let x = 12; x < 52; x++) glassAlpha[y * W + x] = 0.35;
  }
  const glass = {
    alpha: glassAlpha, albedo: [0.7, 0.85, 0.95], normal: [0, 0, 1],
    specular: { model: 'blinn', strength: 0.6, shininess: 90 },
  };
  const lights = [{
    type: 'point', position: [20, 20, 60], color: [1, 0.95, 0.9],
    intensity: 1.6, range: 220, attenuation: 'smooth-window',
  }];
  const ambient = [0.08, 0.08, 0.08];
  // 不透明：同 shading 函数，误差只剩浮点重排
  const fwdOpaque = renderForwardCPU({ width: W, height: H, sprites: [base], lights, ambient });
  const defOpaque = renderDeferredCPU({ width: W, height: H, sprites: [base], lights, ambient });
  let maxErr = 0;
  for (let i = 0; i < W * H * 3; i++) {
    maxErr = Math.max(maxErr, Math.abs(fwdOpaque.rgb[i] - defOpaque.rgb[i]));
  }
  assert.ok(maxErr < 1e-9, `不透明 maxErr ${maxErr}`);
  // 透明玻璃叠层：两种 cutoff 都与 forward 显著不一致（机制限制）
  const fwd = renderForwardCPU({ width: W, height: H, sprites: [base, glass], lights, ambient });
  const maeVs = (rgb) => {
    let s = 0;
    for (let i = 0; i < W * H * 3; i++) s += Math.abs(fwd.rgb[i] - rgb[i]);
    return s / (W * H * 3);
  };
  const defCut = renderDeferredCPU({
    width: W, height: H, sprites: [base, glass], lights, ambient, alphaCutoff: 0.5,
  });
  assert.equal(defCut.stats.discardedAlphaPixels, 1600, '玻璃层被 cutoff 整层丢弃');
  assert.ok(maeVs(defCut.rgb) > 0.05, `cutoff0.5 MAE ${maeVs(defCut.rgb)}`);
  const defKeep = renderDeferredCPU({
    width: W, height: H, sprites: [base, glass], lights, ambient, alphaCutoff: 0.3,
  });
  assert.equal(defKeep.stats.layerLossPixels, 1600, '玻璃覆盖下层像素数');
  assert.ok(maeVs(defKeep.rgb) > 0.1, `cutoff0.3 MAE ${maeVs(defKeep.rgb)}`);
  // 下层法线丢失的直接证据：玻璃区 normal buffer 全平，而 base 法线有起伏
  let flatCount = 0, reliefCount = 0;
  for (let y = 16; y < 48; y++) for (let x = 16; x < 48; x++) {
    const i = y * W + x;
    if (Math.abs(defKeep.buffers.normal[i * 3 + 2] - 1) < 1e-12) flatCount++;
    if (base.normal[i * 3 + 2] < 0.98) reliefCount++;
  }
  assert.equal(flatCount, 32 * 32);
  assert.ok(reliefCount > 500, `base 起伏像素 ${reliefCount}`);
});

/* ---- 第三轮：影缝回归 + 精致化通用件 ---- */

test('wedge 回归：近径向光段全挡不漏（影缝亮带根因）', () => {
  // 复现 held-out frame2：光段 [456,65]->[504,145] 近径向朝向
  // 接收区，钱包椭圆 caster 居中。旧投影 clamp 法在此把全挡
  // 误判全亮（t 全部 >1），影内出现斜亮带。
  const polyAround = (cx, cy, rx, ry, n = 20) => Array.from(
    { length: n }, (_, i) => {
      const a = i / n * Math.PI * 2;
      return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
    });
  const casters = [polyAround(655, 360, 188, 126),
    polyAround(782, 128, 70, 70, 12)];
  const A = [456, 65], B = [504, 145];
  // 旧逻辑负对照：顶点投影 t 全部落在段外同侧
  const ld = [B[0] - A[0], B[1] - A[1]];
  const cross = (u, v) => u[0] * v[1] - u[1] * v[0];
  const P = [760, 600];
  const ts = casters[0].map(v => {
    const d = [v[0] - P[0], v[1] - P[1]];
    return cross([P[0] - A[0], P[1] - A[1]], d) / cross(ld, d);
  });
  assert.ok(Math.min(...ts) > 1, `旧法 t 全 >1（min ${Math.min(...ts)}）即漏判条件`);
  // 新法：该点全挡，且整行与 brute 采样一致
  assert.equal(segmentLightVisibilityPolygons(P, A, B, casters), 0);
  const segInt = (p, q, a, b) => {
    const d1 = [q[0] - p[0], q[1] - p[1]], d2 = [b[0] - a[0], b[1] - a[1]];
    const den = d1[0] * d2[1] - d1[1] * d2[0];
    if (!den) return false;
    const t = ((a[0] - p[0]) * d2[1] - (a[1] - p[1]) * d2[0]) / den;
    const u = ((a[0] - p[0]) * d1[1] - (a[1] - p[1]) * d1[0]) / den;
    return t > 0.001 && t < 0.999 && u >= 0 && u <= 1;
  };
  let maxErr = 0;
  for (const y of [520, 560, 600]) for (let x = 480; x < 960; x += 16) {
    let vis = 0; const N = 400;
    for (let i = 0; i < N; i++) {
      const t = (i + 0.5) / N;
      const Q = [A[0] + ld[0] * t, A[1] + ld[1] * t];
      let blocked = false;
      for (const poly of casters) {
        for (let j = 0; j < poly.length; j++) {
          if (segInt([x, y], Q, poly[j], poly[(j + 1) % poly.length])) {
            blocked = true; break;
          }
        }
        if (blocked) break;
      }
      if (!blocked) vis++;
    }
    maxErr = Math.max(maxErr,
      Math.abs(segmentLightVisibilityPolygons([x, y], A, B, casters) - vis / N));
  }
  assert.ok(maxErr < 0.01, `整行 vs brute maxErr ${maxErr}`);
  // 凹 caster 多区间：U 形遮挡产生两个被挡区间
  const uShape = [[20, -20], [40, -20], [40, 0], [28, 0], [28, 20],
    [20, 20]]; // L 形凹 caster
  const ivs = blockedIntervalsOnSegment([100, 0], [0, -30], [0, 30], uShape);
  assert.ok(ivs.length >= 1, '凹 caster 至少一区间');
  const vU = segmentLightVisibilityPolygons([100, 0], [0, -30], [0, 30], [uShape]);
  assert.ok(vU > 0 && vU < 1, `凹 caster 部分可见 ${vU}`);
});

test('精致化件：噪声确定性/fBm 范围/cellular 序', () => {
  assert.equal(valueNoise2D(3.7, 9.2, 5), valueNoise2D(3.7, 9.2, 5));
  assert.notEqual(valueNoise2D(3.7, 9.2, 5), valueNoise2D(3.7, 9.2, 6));
  let mn = 1, mx = 0;
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) {
    const v = fbm2D(x * 0.31, y * 0.31, { seed: 3 });
    mn = Math.min(mn, v); mx = Math.max(mx, v);
    const [f1, f2] = cellular2D(x * 0.23, y * 0.23, 7);
    assert.ok(f2 >= f1 && f1 >= 0, 'cellular F2>=F1>=0');
  }
  assert.ok(mn >= 0 && mx < 1 && mx - mn > 0.3, `fbm 范围 ${mn}..${mx}`);
});

test('精致化件：盒模糊保均值/接触影只落外侧/降采样精确', () => {
  const W = 64, H = 64;
  const alpha = new Float64Array(W * H);
  for (let y = 20; y < 44; y++) for (let x = 20; x < 44; x++) alpha[y * W + x] = 1;
  const blurred = boxBlurField(alpha, W, H, 4, 3);
  const mean = f => f.reduce((s, v) => s + v, 0) / f.length;
  assert.ok(Math.abs(mean(blurred) - mean(alpha)) < 0.01, '模糊近似保均值');
  const occ = contactShadowField(alpha, W, H,
    { radius: 5, offset: [3, 4], strength: 0.9 });
  assert.equal(occ[32 * W + 32], 0, '物体内部接触影恒 0');
  assert.ok(occ[47 * W + 47] > 0.05, `背光外侧有接触影 ${occ[47 * W + 47]}`);
  assert.ok(occ[47 * W + 47] > occ[17 * W + 17], '背光侧强于迎光侧');
  assert.ok(occ[2 * W + 2] < 0.01, '远处无接触影');
  // 降采样：棋盘格 2x -> 均匀 0.5（覆盖率精确）
  const chk = new Float64Array(8 * 8 * 3);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const v = (x + y) % 2;
    chk.set([v, v, v], (y * 8 + x) * 3);
  }
  const ds = downsampleBox(chk, 8, 8, 2);
  assert.equal(ds.width, 4);
  assert.ok(ds.data.every(v => Math.abs(v - 0.5) < 1e-12), '棋盘降采样=0.5');
});

test('形体件：胶囊距离/纸角卷起单调与分账', () => {
  // 胶囊：段上距离 0、垂距精确、端点外 t clamp
  assert.ok(near(capsuleDistance(5, 0, 0, 0, 10, 0).d, 0));
  assert.ok(near(capsuleDistance(5, 3, 0, 0, 10, 0).d, 3));
  const end = capsuleDistance(14, 0, 0, 0, 10, 0);
  assert.ok(near(end.d, 4) && end.t === 1, '端点外 clamp');
  assert.ok(near(capsuleDistance(0, 0, 3, 4, 3, 4).d, 5), '退化段=点距');
  // 卷边：折线处 height 0、向角尖单调增、背面权重渐入、自阴影只在内侧
  let prev = -1;
  for (let s = -60; s <= 120; s += 10) {
    const c = cornerCurl(s / 2, s / 2, { foldAt: 0, lift: 24, span: 90 });
    assert.ok(c.height >= prev, 'height 单调');
    prev = c.height;
    if (s <= 0) assert.equal(c.underside, 0, '折线内无背面');
    if (s > 0) assert.equal(c.shadow, 0, '折线外无自阴影');
  }
  assert.ok(near(cornerCurl(0, 0).height, 0), '折线 height=0');
  assert.ok(cornerCurl(45, 45).height > 20, '角尖接近 lift');
  assert.ok(cornerCurl(-4, -4).shadow > cornerCurl(-40, -40).shadow,
    '自阴影贴折线最强');
});

test('形体件：色散闪点通道错位/针脚等距', () => {
  // 中心近白、远处衰减；沿色散方向 R/B 峰值错位（fringe 方向可测）
  const c0 = dispersionSparkle(0, 0, { dir: [1, 0] });
  assert.ok(c0.every(v => v > 0.75), `中心强 ${c0}`);
  assert.ok(dispersionSparkle(40, 0).every(v => v < 0.02), '远处衰减');
  const left = dispersionSparkle(-2.2, 0, { dir: [1, 0] });
  const right = dispersionSparkle(2.2, 0, { dir: [1, 0] });
  assert.ok(left[0] > left[2], '负侧 R 强于 B');
  assert.ok(right[2] > right[0], '正侧 B 强于 R');
  // 针脚：矩形周长 400、spacing 20 -> 20 点，相邻距 ≈20
  const rect = [[0, 0], [120, 0], [120, 80], [0, 80]];
  const pts = stitchPointsAlongPolygon(rect, 20);
  assert.equal(pts.length, 20);
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    assert.ok(d > 14 && d <= 20.01, `针脚距 ${d}`);
  }
});

test('庭院件：簇覆盖空隙/瓦片错位/绒毛边缘/光晕衰减', () => {
  const clusters = [{ x: 0, y: 0, r: 10, depth: 0 }, { x: 30, y: 0, r: 10, depth: 2 }];
  assert.ok(clusterCoverage(0, 0, clusters).d < 0, '簇内');
  assert.ok(clusterCoverage(15, 0, clusters).d > 0, '簇间留空隙（反叶幕墙）');
  assert.equal(clusterCoverage(30, 0, clusters).depth, 2);
  assert.equal(clusterCoverage(0, 0, []).d, Infinity, '空簇表');
  // 瓦片：行界 groove 强于行中，列缝错位半瓦
  const mid = scallopTile(17, 13, { tileW: 34, rowH: 26 });
  const lip = scallopTile(17, 0.5, { tileW: 34, rowH: 26 });
  assert.ok(lip.groove > mid.groove, '行界凹槽');
  assert.ok(mid.shade > scallopTile(0.5, 13, { tileW: 34, rowH: 26 }).shade, '瓦面中心亮于列缝');
  const r0 = scallopTile(0, 13, { tileW: 34, rowH: 26 });
  const r1 = scallopTile(0, 39, { tileW: 34, rowH: 26 });
  assert.ok(Math.abs(r1.phase - r0.phase - 0.5) < 1e-9, '相邻行错位半瓦');
  // 绒毛：内部恒 1、远外恒 0、边缘噪声扰动单调
  assert.equal(furEdgeCoverage(-30, 0), 1);
  assert.equal(furEdgeCoverage(30, 1), 0);
  assert.ok(furEdgeCoverage(0, 0.9) > furEdgeCoverage(0, 0.1), '噪声大覆盖向外扩');
  assert.ok(near(furEdgeCoverage(0, 0.5), 0.5));
  // 光晕：中心 1、半径外 0、单调衰减、非法半径 0
  assert.equal(radialGlowFalloff(0, 100), 1);
  assert.equal(radialGlowFalloff(100, 100), 0);
  assert.equal(radialGlowFalloff(200, 100), 0);
  assert.ok(radialGlowFalloff(25, 100) > radialGlowFalloff(50, 100));
  assert.equal(radialGlowFalloff(10, 0), 0);
});

test('绘画感件：空气透视/透视尺度/dab 受光', () => {
  const nearC = aerialPerspectiveMix([0.2, 0.4, 0.1], 0, [0.8, 0.85, 0.9]);
  assert.ok(near(nearC[0], 0.2) && near(nearC[1], 0.4), '近处不混合');
  const farC = aerialPerspectiveMix([0.2, 0.4, 0.1], 1, [0.8, 0.85, 0.9]);
  assert.ok(farC[0] > 0.55 && farC[0] < 0.8, '远处向雾色靠但不全吞');
  const midC = aerialPerspectiveMix([0.2, 0.4, 0.1], 0.5, [0.8, 0.85, 0.9]);
  assert.ok(midC[0] > nearC[0] && midC[0] < farC[0], '单调');
  assert.ok(near(perspectiveScaleAtY(545, 545, 1000), 0.32), '地平线最小');
  assert.ok(near(perspectiveScaleAtY(1000, 545, 1000), 1.85), '前景最大');
  assert.ok(perspectiveScaleAtY(700, 545, 1000) < perspectiveScaleAtY(900, 545, 1000));
  assert.equal(perspectiveScaleAtY(300, 545, 1000), 0.32, '地平线以上钳制');
  const litSun = dabLightFactor(40, 40, 100, 100, 100, [-0.6, -0.8]);
  const litShade = dabLightFactor(160, 160, 100, 100, 100, [-0.6, -0.8]);
  assert.ok(litSun > 0.8 && litShade < 0.2, '朝太阳侧亮、背侧暗');
  assert.ok(near(dabLightFactor(100, 100, 100, 100, 100), 0.5), '中心中性');
});

test('参考驱动件：明度五带/暖光冷影', () => {
  const flat = valueBandShares(new Array(100).fill(0.5));
  assert.ok(near(flat[2], 1), '全中灰中带独占（发平信号）');
  const ref = valueBandShares([0.05,0.2,0.25,0.3,0.45,0.5,0.7,0.9]);
  assert.ok(near(ref.reduce((a,b)=>a+b,0), 1), '占比和为 1');
  assert.ok(near(ref[0]+ref[1], 0.5), '暗带合计可测');
  assert.deepEqual(valueBandShares([]), [0,0,0,0,0]);
  const hi = splitToneGrade([0.9,0.85,0.8]);
  assert.ok(hi[0] > 0.9 && hi[2] < 0.8, '亮部向暖');
  const lo = splitToneGrade([0.1,0.12,0.1]);
  assert.ok(lo[2] > 0.1 && lo[0] < 0.1, '影部向冷');
  const mid = splitToneGrade([0.45,0.45,0.45]);
  assert.ok(Math.abs(mid[0]-0.45) < 0.02, '中灰近不变');
});

test('地板修复件：不规则团块/流向', () => {
  let seed = 42; const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const ell = irregularBlobPoints(0, 0, 10, 5, 0, 0, rand);
  assert.ok(ell.every(([x, y]) => Math.abs((x / 10) ** 2 + (y / 5) ** 2 - 1) < 1e-9), 'irr=0 退化为椭圆');
  const blob = irregularBlobPoints(0, 0, 10, 5, 0.3, 0.35, rand);
  const radii = blob.map(([x, y]) => Math.hypot(x, y));
  assert.ok(Math.max(...radii) / Math.min(...radii) > 1.25, '半径抖动破椭圆单元');
  assert.equal(blob.length, 14);
  assert.ok(Math.abs(strokeFlowAngle(10, 0, 0, 0)) < 1e-9, '径向流向');
  assert.ok(Math.abs(strokeFlowAngle(0, 10, 0, 0) - Math.PI / 2) < 1e-9);
});

test('形体标准件：猫地标比例/树冠结构', () => {
  const cat = catForm(220, 1);
  assert.ok(Math.abs(cat.headHeightRatio - 0.245) < 0.01, '头高约全身 1/4');
  const ys = cat.silhouette.map(p => p[1]);
  assert.ok(Math.abs(Math.min(...ys) + 220) < 1e-6, '耳尖在 -height');
  assert.ok(cat.landmarks.eye[1] < cat.landmarks.jaw[1], '眼在颌上方（y 向下为负高）');
  assert.ok(cat.landmarks.frontLegNear[0][1] < cat.landmarks.pawNear[1], '前腿柱自上而下');
  const flipped = catForm(220, -1);
  assert.ok(Math.abs(flipped.landmarks.eye[0] + cat.landmarks.eye[0]) < 1e-6, '镜像对称');
  let seed = 7; const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const can = canopyForm(100, rand);
  assert.equal(can.ends.length, 27, '三叉三级枝端 3^3');
  assert.equal(can.masses.length, 135);
  assert.equal(can.holes.length, 3, '天空洞 3 个');
  assert.ok(can.masses.every(m => m.r > 20 && m.r < 50), '团块半径带');
});

test('混合资产合成件：色键/去溢色/调色匹配', () => {
  assert.equal(chromaKeyAlpha([0,255,255],[0,255,255]), 0, '键色全透');
  assert.equal(chromaKeyAlpha([200,120,60],[0,255,255]), 1, '主体色全实');
  const mid = chromaKeyAlpha([60,190,190],[0,255,255]);
  assert.ok(mid > 0 && mid < 1, '边缘 ramp 中间值');
  const fur = despillColor([190,150,170],[0,255,255]);
  assert.ok(fur[2] <= fur[1] * 0.92 + 1e-9, '青溢色压 b');
  const leaf = despillColor([120,130,140],[255,0,255]);
  assert.ok(leaf[0] <= 130 * 1.04 + 1e-9 && leaf[2] <= 130 * 1.18 + 10 + 1e-9, '品红 cast 压 r/b');
  const bark = despillColor([110,80,55],[255,0,255]);
  assert.deepEqual(bark, [110,80,55], '树干本色不动');
  const shadowLeaf = despillColor([40,70,85],[255,0,255]);
  assert.deepEqual(shadowLeaf, [40,70,85], '蓝绿影部不动');
  const gp = gradeMatchParams(0.9, 0.65);
  assert.ok(Math.abs(gp.saturation - 0.65/0.9) < 1e-9, '饱和按场景/资产比');
  assert.ok(gp.painterlyBlend >= 0.45, '绘画化混合下限');
  assert.equal(gradeMatchParams(0.6, 0.65).saturation, 1, '资产不超饱和不强降');
});

test('风格统一件：档位差与绘画化梯度选档', () => {
  const same = styleTierGap({detail:.5,saturation:.5,sharpness:.5},{detail:.52,saturation:.48,sharpness:.5});
  assert.ok(!same.perceptible && same.total < 0.1, '同档不可感知');
  const r10 = styleTierGap({detail:.85,saturation:.8,sharpness:.85},{detail:.45,saturation:.6,sharpness:.5});
  assert.ok(r10.perceptible && r10.dDetail > 0.25, 'round10 型档位差可感知');
  const p0 = painterlyGradeParams(0.1), p1 = painterlyGradeParams(0.55), p2 = painterlyGradeParams(1.2);
  assert.ok(p1.soft > p0.soft && p1.posterizeBits <= p0.posterizeBits, '差大档强');
  assert.ok(p2.soft <= 0.8 && p2.posterizeBits >= 6, '绘画化上限不糊形体');
  assert.ok(p1.upgradePlate && !p0.upgradePlate, '大差先补底板');
  assert.ok(p1.globalUnify > p0.globalUnify, '全图统一随差增强');
});

test('全混合件：候选列谷切分/资产路线判定', () => {
  const col = new Array(900).fill(200);
  for (let x = 280; x < 330; x++) col[x] = 5;    // 谷偏离等分线 300
  for (let x = 590; x < 640; x++) col[x] = 0;
  const cuts = splitCandidateColumns(col, 3, 160);
  assert.equal(cuts.length, 2);
  assert.ok(cuts[0] >= 280 && cuts[0] < 330, '切在谷内非等分线');
  assert.ok(cuts[1] >= 590 && cuts[1] < 640);
  assert.equal(assetRouteDecision({ floorGap: 0 }).route, 'procedural');
  assert.equal(assetRouteDecision({ floorGap: 0.5 }).route, 'hybrid-subject');
  assert.equal(assetRouteDecision({ floorGap: 0.5, plateFloor: true }).route, 'hybrid-full');
  assert.equal(assetRouteDecision({ floorGap: 0.5, plateFloor: true, needsRelight: true }).route,
               'hybrid-subject', '换光需求压过全混合');
});

test('构图纵深件：层计划/地平线起伏/重复感/纵深颗粒', () => {
  const plan = depthLayerPlan(0.54, 1000);
  assert.equal(plan.length, 5, '五层纵深');
  assert.ok(plan[0].haze > plan[2].haze && plan[2].haze > plan[3].haze, '空气透视向远递增');
  assert.ok(plan[4].blur > 0 && plan[3].blur === 0, '前景虚化主体锐利');
  assert.ok(plan[2].y1 > plan[2].y0 && plan[2].density > 0.5, '中景带非空');
  const ys = [0,200,400,600,800,1000,1200,1400].map(x => horizonUndulation(x, 548));
  assert.ok(Math.max(...ys) - Math.min(...ys) > 8, '地平线非直');
  assert.equal(horizonUndulation(500, 548, 0), 548, 'amp=0 为直地平线负对照');
  const balls = Array.from({length:6}, () => ({scale:1, squash:1, hue:0, flip:false}));
  assert.ok(repetitionScore(balls) < 0.08, '同参成排可感知重复');
  const varied = [
    {scale:1.0,squash:0.86,hue:0.010,flip:false},{scale:0.78,squash:0.92,hue:-0.012,flip:true},
    {scale:0.6,squash:0.80,hue:0.018,flip:false},{scale:0.85,squash:0.84,hue:-0.008,flip:true}];
  assert.ok(repetitionScore(varied) > 0.15, '三轴变体破重复');
  assert.ok(grainAmpAtDepth(0) < grainAmpAtDepth(500) && grainAmpAtDepth(500) < grainAmpAtDepth(1000),
            '颗粒随纵深变粗');
});

test('基底资产化件：背景板路线/候选格污染裁切', () => {
  assert.equal(basePlateRoute({ plateHorizon: 0.45, targetHorizon: 0.52 }).route, 'whole-plate');
  assert.equal(basePlateRoute({ plateHorizon: 0.30, targetHorizon: 0.55 }).route, 'layered-plate');
  assert.equal(basePlateRoute({ plateHorizon: 0.45, needsRelight: true }).route, 'procedural-plate',
               '换光需求压过整幅板');
  assert.ok(Math.abs(basePlateRoute({ plateHorizon: 0.45, targetHorizon: 0.52 }).shiftPx - 70) < 2);
  const rows = [...Array(90).fill(60), ...Array(14).fill(0), ...Array(200).fill(8)];
  assert.equal(cellContaminationCrop(rows), 104, '裁掉侵入块+空带');
  assert.equal(cellContaminationCrop(Array(200).fill(8)), 0, '无污染不裁');
  assert.equal(cellContaminationCrop([...Array(90).fill(60), ...Array(200).fill(8)]), 0,
               '无空带视为同一主体不裁');
});

test('小件物理合理性：秋千锚点/座板/绳长与修复路线', () => {
  const good = swingPhysicsCheck({ anchorOnBranch: true, seatTiltDeg: 1,
    ropeLenL: 240, ropeLenR: 244, ropeSwayDeg: 1 });
  assert.ok(good.ok, '绳缠枝+座板水平过判据');
  const floating = swingPhysicsCheck({ anchorOnBranch: false, seatTiltDeg: 9,
    ropeLenL: 240, ropeLenR: 268, ropeSwayDeg: 2 });
  assert.ok(!floating.ok && !floating.checks.anchored && !floating.checks.seatLevel
            && !floating.checks.ropesEqual, 'round14 悬空歪斜被抓');
  assert.ok(swingPhysicsCheck({ anchorOccluded: true }).ok, '入冠遮挡交代亦可');
  assert.equal(hangRepairRoute({}).route, 'integrated-asset');
  assert.equal(hangRepairRoute({ subjectReplaceable: false,
    branchEndsOccludable: true }).route, 'patch-branch');
  assert.equal(hangRepairRoute({ subjectReplaceable: false }).route, 'remove-prop',
    '锚点无交代宁删勿挂');
});

test('同源整图三路线判定', () => {
  assert.equal(wholeImageRoute({ targetFloor: 4.5 }).route, 'whole-image-generated');
  assert.equal(wholeImageRoute({ targetFloor: 4.5, needsRelight: true }).route,
               'procedural-or-collage', '换光压过冲分');
  assert.equal(wholeImageRoute({ targetFloor: 4.5, needsPerPartEdit: true }).route,
               'collage-assets', '逐件可控回拼贴');
  assert.equal(wholeImageRoute({ targetFloor: 3.5 }).route, 'collage-assets');
});

test('油画/AI感风格维：四信号扣分与单项封顶', () => {
  assert.equal(oilAiStyleScore({}).score, 5, '干净克制满分');
  const oily = oilAiStyleScore({ bloom: 0.9, brushPileup: 0.9,
    warmGold: 0.9, detailFlat: 0.7 });   // round16 型
  assert.ok(oily.score <= 2.5 && !oily.pass, '油画整图被风格维抓');
  const oneBad = oilAiStyleScore({ bloom: 0.85 });
  assert.ok(oneBad.score <= 2.5, '单项辉光封顶不靠平均稀释');
  const clean = oilAiStyleScore({ bloom: 0.1, brushPileup: 0.15,
    warmGold: 0.2, detailFlat: 0.2 });
  assert.ok(clean.pass && clean.score >= 4, '清爽方向过风格门');
});

test('A清爽数字插画recipe硬约束', () => {
  const r = cleanDigitalRecipe();
  assert.ok(r.hardBans.includes('bloom-glow') && r.saturationMax <= 0.55);
  assert.equal(r.canopyLayers, 3);
});

test('中景填充判据：岛床/去圆球/路径咬合/猫融合', () => {
  const good = midgroundFillCheck({ islandBeds: 2, shrubHeightCV: 0.4,
    pathGroundcover: 0.7, catContactShadow: 0.8, catAmbientRim: 0.5,
    lawnValuePatches: 4 });
  assert.ok(good.pass && good.passed === 5);
  const empty = midgroundFillCheck({ islandBeds: 0, sphereShrubs: true,
    shrubHeightCV: 0.05, pathGroundcover: 0.1, catContactShadow: 0.2,
    catAmbientRim: 0, lawnValuePatches: 1 });
  assert.ok(!empty.pass && empty.passed === 0, '空草坪圆球灌木全灭');
});

test('构图密度判据：空地占比/主体占幅/前景框景', () => {
  const dense = compositionDensityCheck({ emptyGroundShare: 0.06,
    subjectHeightShare: 0.32, foregroundFrameShare: 0.25,
    groundDividers: 4, skyShare: 0.25 });
  assert.ok(dense.pass && dense.passed === 5);
  const empty = compositionDensityCheck({ emptyGroundShare: 0.3,
    subjectHeightShare: 0.15, foregroundFrameShare: 0.05,
    groundDividers: 1, skyShare: 0.45 });
  assert.ok(!empty.pass && empty.passed === 0, '中央空草坪骨架全灭须换构图');
});
