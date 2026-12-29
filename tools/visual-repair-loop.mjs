#!/usr/bin/env node
// tools/visual-repair-loop: 一次真实视觉修复闭环的确定性软件渲染
// 实现。场景参数由 diagnosis-executor 的参数注册表管理, 主体材质
// 由 material-light-runtime 的环境耦合与距离响应驱动, 主体表面
// 起伏幅度由 structure-runtime 的多尺度特征统计决定。注入已知
// 缺陷 (主体悬浮) 后走完整闭环: 渲染 -> 区域统计 -> 定位对象与
// 区域 -> 探针根因判别 -> 生成修复方案 -> 实际改参数 -> 重渲染
// -> 评价 -> 保护检查 -> 保留或回退。渲染是本文件内的小型 CPU
// 光栅/着色实现, 不依赖 GPU/浏览器; 帧图写到命令行给的输出目录
// (默认 /tmp), 包内不留图片。
// 证据边界: 机械指标 (均亮/高光占比/接触间隙等) 只作客观诊断与
// 回退判据, 不冒充独立视觉评分; 软件渲染不是真 GPU 帧, 画面是
// 否变好仍归独立评审。同种子同参数逐像素确定性复现。
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  createParameterRegistry, runDiagnosisLoop, getParameterValue,
} from '../adapters/threejs/detail/diagnosis-executor.js';
import {
  envCoupledMaterial, distanceMaterialResponse,
} from '../adapters/threejs/detail/material-light-runtime.js';
import { generateMultiScaleFeatures }
  from '../adapters/threejs/detail/structure-runtime.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const clamp01 = v => clamp(v, 0, 1);
const round4 = v => Math.round(v * 10000) / 10000;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a) || 1;
  return a.map(v => v / l); };

// ---------- 参数注册表与场景 ----------
export const REGISTRY_ENTRIES = [
  {path: 'subject.position.y', min: 0, max: 2, step: 0.05,
    nominalValue: 0.8, rootCause: 'geometry', dimension: 'structure'},
  {path: 'subject.roughness', min: 0, max: 1, step: 0.01,
    nominalValue: 0.62, rootCause: 'material', dimension: 'material'},
  {path: 'subject.envWetness', min: 0, max: 1, step: 0.01,
    nominalValue: 0.3, rootCause: 'material', dimension: 'material'},
  {path: 'key-light.intensity', min: 0, max: 3, step: 0.05,
    nominalValue: 1.15, rootCause: 'lighting', dimension: 'lighting'},
  {path: 'scene.exposureEV', min: -3, max: 3, step: 0.1,
    nominalValue: 0, rootCause: 'exposure', dimension: 'exposure'},
];
export const SUBJECT_RADIUS_Y = 0.85;

export function buildRepairScene({seed = 23, defect = 'floating'} = {}) {
  if (!Number.isInteger(seed)) throw new TypeError('seed must be an integer');
  if (!['floating', 'none'].includes(defect))
    throw new TypeError(`unknown defect ${defect}`);
  // 多尺度特征统计决定主体表面起伏幅度 (structure-runtime 真调用,
  // 不是摆设: 改种子/层预算, 起伏与帧图随之改变)。
  const features = generateMultiScaleFeatures({
    span: 1.7, seed, layerBudget: {primary: 1, secondary: 8, micro: 48},
    viewDistance: 6.2});
  const microAmp = features.layers.micro.length
    ? features.layers.micro.reduce((a, f) => a + f.amplitude, 0)
      / features.layers.micro.length : 0;
  const scene = {
    seed,
    objects: {
      subject: {id: 'subject',
        params: {roughness: 0.62, envWetness: 0.3},
        // 缺陷注入: 中心高 1.4m, 底面离地 0.55m 悬浮; 名义 0.8m
        // 为半径 0.85 嵌入地面 0.05m 的贴地状态。
        position: {x: -0.1, y: defect === 'floating' ? 1.4 : 0.8, z: 0},
        region: {x: 0.3, y: 0.25, w: 0.4, h: 0.55}},
      'key-light': {id: 'key-light', params: {intensity: 1.15}},
    },
    globals: {exposureEV: 0},
    parameterRegistry: REGISTRY_ENTRIES,
    runtime: {
      surfaceRelief: round4(microAmp * 6),
      multiScaleCounts: features.counts,
      multiScaleAuditPass: features.audit.pass,
    },
  };
  return scene;
}

// ---------- 确定性软件渲染 (小型光栅 + 逐像素着色) ----------
function hashNoise(seed, x, y, z) {
  let h = (seed * 374761393 + Math.round(x * 40) * 668265263
    + Math.round(y * 40) * 2246822519
    + Math.round(z * 40) * 3266489917) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function ellipsoid(center, radii, seed, relief, maskId, material) {
  const lat = 26, lon = 38, verts = [], tris = [];
  for (let i = 0; i <= lat; i++) {
    const phi = Math.PI * i / lat;
    for (let j = 0; j <= lon; j++) {
      const th = 2 * Math.PI * j / lon;
      const d = [Math.sin(phi) * Math.cos(th), Math.cos(phi),
        Math.sin(phi) * Math.sin(th)];
      const bump = 1 + relief * (hashNoise(seed, d[0], d[1], d[2]) - 0.5) * 2;
      verts.push({
        p: [center[0] + d[0] * radii[0] * bump,
          center[1] + d[1] * radii[1] * bump,
          center[2] + d[2] * radii[2] * bump],
        n: norm([d[0] / radii[0], d[1] / radii[1], d[2] / radii[2]]),
      });
    }
  }
  for (let i = 0; i < lat; i++) for (let j = 0; j < lon; j++) {
    const a = i * (lon + 1) + j, b = a + 1, c = a + lon + 1, e = c + 1;
    tris.push({v: [verts[a], verts[c], verts[b]], maskId, material});
    tris.push({v: [verts[b], verts[c], verts[e]], maskId, material});
  }
  return tris;
}
function quad(p0, p1, p2, p3, n, maskId, material) {
  const v = p => ({p, n});
  return [{v: [v(p0), v(p1), v(p2)], maskId, material},
    {v: [v(p0), v(p2), v(p3)], maskId, material}];
}
function disc(center, radius, maskId, material) {
  const tris = [], seg = 40;
  const c = {p: [center[0], 0.012, center[2]], n: [0, 1, 0]};
  for (let i = 0; i < seg; i++) {
    const a0 = 2 * Math.PI * i / seg, a1 = 2 * Math.PI * (i + 1) / seg;
    tris.push({maskId, material, v: [c,
      {p: [center[0] + Math.cos(a0) * radius, 0.012,
        center[2] + Math.sin(a0) * radius * 0.82], n: [0, 1, 0]},
      {p: [center[0] + Math.cos(a1) * radius, 0.012,
        center[2] + Math.sin(a1) * radius * 0.82], n: [0, 1, 0]}]});
  }
  return tris;
}

export function renderScene(scene, {width = 640, height = 400,
  mode = 'normal', azimuthDeg = 0} = {}) {
  const subject = scene.objects.subject;
  const pos = subject.position;
  const gapWorld = pos.y - SUBJECT_RADIUS_Y;
  const az = azimuthDeg * Math.PI / 180;
  const camBase = [3.1, 2.35, 5.4];
  const cam = [camBase[0] * Math.cos(az) + camBase[2] * Math.sin(az),
    camBase[1], -camBase[0] * Math.sin(az) + camBase[2] * Math.cos(az)];
  const target = [0, 0.72, 0];
  const fwd = norm(sub(target, cam));
  const right = norm(cross(fwd, [0, 1, 0]));
  const up = cross(right, fwd);
  const focal = (height / 2) / Math.tan(19 * Math.PI / 180);
  const project = p => {
    const d = sub(p, cam);
    const z = dot(d, fwd);
    return {x: width / 2 + dot(d, right) / z * focal,
      y: height / 2 - dot(d, up) / z * focal, z};
  };
  // 环境耦合 LUT: 按 (法线朝上程度, 归一高度) 量化采样
  // envCoupledMaterial, 逐像素查表; 距离响应按相机距离算一次。
  const wetness = subject.params.envWetness;
  const envLut = [];
  for (let iy = 0; iy <= 16; iy++) for (let ih = 0; ih <= 16; ih++) {
    const up01 = iy / 16;
    envLut.push(envCoupledMaterial({
      base: {albedo: [0.40, 0.34, 0.28],
        roughness: subject.params.roughness, metalness: 0},
      point: {normal: [Math.sqrt(Math.max(0, 1 - up01 * up01)), up01, 0],
        height01: ih / 16, curvature: -0.15, occlusion: 0.18},
      fields: {wetness, dustSource: 0.7, exposure: 0.65}}));
  }
  const camDist = Math.hypot(...sub(cam, [pos.x, pos.y, pos.z]));
  const distResp = distanceMaterialResponse({
    distance: camDist, microFeatureSize: 0.008,
    baseRoughness: subject.params.roughness, normalStrength: 1});
  const relief = scene.runtime?.surfaceRelief ?? 0.03;
  const shadowRadius = 1.02 + Math.max(0, gapWorld) * 0.3;
  const shadowDark = clamp(0.52 - Math.max(0, gapWorld) * 0.42, 0.16, 0.52);
  // 地面细分网格: 整片四边形的角点在相机后会被整三角丢弃,
  // 细分后只有近平面附近的小三角被丢, 地面正常铺满下半帧。
  const groundTris = [];
  const GN = 28, GS = 14;
  for (let i = 0; i < GN; i++) for (let j = 0; j < GN; j++) {
    const x0 = -GS / 2 + GS * i / GN, x1 = -GS / 2 + GS * (i + 1) / GN;
    const z0 = -GS / 2 + GS * j / GN, z1 = -GS / 2 + GS * (j + 1) / GN;
    groundTris.push(...quad([x0, 0, z0], [x0, 0, z1], [x1, 0, z1],
      [x1, 0, z0], [0, 1, 0], 2, 'ground'));
  }
  const tris = [
    ...groundTris,
    ...disc([pos.x, 0, pos.z], shadowRadius, 4, 'shadow'),
    ...ellipsoid([-2.05, 0.34, -0.75], [0.52, 0.36, 0.46],
      scene.seed + 7, relief * 0.7, 3, 'side'),
    ...ellipsoid([1.95, 0.27, -1.15], [0.44, 0.29, 0.4],
      scene.seed + 13, relief * 0.7, 3, 'side'),
    ...ellipsoid([pos.x, pos.y, pos.z], [1.05, SUBJECT_RADIUS_Y, 0.9],
      scene.seed, relief, 1, 'subject'),
  ];
  const pixels = new Uint8ClampedArray(width * height * 4);
  const mask = new Uint8Array(width * height);
  const zbuf = new Float32Array(width * height).fill(Infinity);
  // 背景竖直渐变 (冷蓝灰), 地面与主体在此之上光栅化。
  for (let y = 0; y < height; y++) {
    const t = y / height;
    const c = [0.36 + 0.22 * t, 0.46 + 0.2 * t, 0.55 + 0.18 * t];
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      pixels[o] = c[0] * 255; pixels[o + 1] = c[1] * 255;
      pixels[o + 2] = c[2] * 255; pixels[o + 3] = 255;
    }
  }
  const keyDir = norm([-0.55, 0.82, 0.45]);
  const keyIntensity = scene.objects['key-light'].params.intensity;
  const exposure = Math.pow(2, scene.globals.exposureEV);
  const shade = (material, p, n) => {
    let albedo, roughness;
    if (mode === 'gray') { albedo = [0.32, 0.32, 0.32]; roughness = 0.95; }
    else if (material === 'subject') {
      const iy = Math.round(clamp01(n[1]) * 16);
      const ih = Math.round(clamp01(
        (p[1] - (pos.y - SUBJECT_RADIUS_Y)) / (2 * SUBJECT_RADIUS_Y)) * 16);
      const env = envLut[iy * 17 + ih];
      albedo = env.albedo;
      roughness = clamp01(env.roughness
        + (distResp.effectiveRoughness - subject.params.roughness));
    } else if (material === 'ground') {
      const chk = (Math.floor(p[0] * 1.4) + Math.floor(p[2] * 1.4)) % 2 === 0;
      albedo = chk ? [0.20, 0.27, 0.29] : [0.17, 0.24, 0.27];
      roughness = 0.95;
    } else if (material === 'shadow') {
      albedo = [0.20, 0.27, 0.29].map(v => v * (1 - shadowDark));
      roughness = 1;
    } else { albedo = [0.36, 0.33, 0.30]; roughness = 0.9; }
    if (mode === 'normal' && (material === 'subject' || material === 'side')) {
      // 确定性斑点 + 层理带, 让石面不读作光滑塑料球。
      const speckle = 0.9 + 0.2 * hashNoise(scene.seed + 31,
        Math.floor(p[0] * 16) / 16, Math.floor(p[1] * 16) / 16,
        Math.floor(p[2] * 16) / 16);
      const strata = 1 + 0.05 * Math.sin(p[1] * 11 + p[0] * 2);
      albedo = albedo.map(a => a * speckle * strata);
    }
    if (mode === 'baseColor') return albedo;
    const view = norm(sub(cam, p));
    const diff = Math.max(0, dot(n, keyDir));
    const hemi = 0.32 + 0.3 * (n[1] * 0.5 + 0.5);
    const half = norm([keyDir[0] + view[0], keyDir[1] + view[1],
      keyDir[2] + view[2]]);
    const shininess = clamp(2 / Math.max(0.0025, roughness * roughness) - 2,
      2, 600);
    const spec = Math.pow(Math.max(0, dot(n, half)), shininess)
      * (1 - roughness) * 0.85 * keyIntensity;
    return albedo.map((a, i) => {
      const warm = [1.06, 0.97, 0.86][i];
      const lin = a * (hemi + diff * keyIntensity * warm) + spec * warm;
      const mapped = (lin * exposure) / (1 + lin * exposure) * 1.18;
      return Math.pow(clamp01(mapped), 1 / 2.2);
    });
  };
  for (const tri of tris) {
    const s = tri.v.map(v => ({...project(v.p), p: v.p, n: v.n}));
    if (s.some(v => v.z <= 0.1)) continue;
    const area = (s[1].x - s[0].x) * (s[2].y - s[0].y)
      - (s[1].y - s[0].y) * (s[2].x - s[0].x);
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(...s.map(v => v.x))));
    const x1 = Math.min(width - 1, Math.ceil(Math.max(...s.map(v => v.x))));
    const y0 = Math.max(0, Math.floor(Math.min(...s.map(v => v.y))));
    const y1 = Math.min(height - 1, Math.ceil(Math.max(...s.map(v => v.y))));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const fx = x + 0.5, fy = y + 0.5;
      const w0 = ((s[1].x - fx) * (s[2].y - fy)
        - (s[1].y - fy) * (s[2].x - fx)) / area;
      const w1 = ((s[2].x - fx) * (s[0].y - fy)
        - (s[2].y - fy) * (s[0].x - fx)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const iw = w0 / s[0].z + w1 / s[1].z + w2 / s[2].z;
      const depth = 1 / iw;
      const idx = y * width + x;
      if (depth >= zbuf[idx]) continue;
      const pw = [w0 / s[0].z / iw, w1 / s[1].z / iw, w2 / s[2].z / iw];
      const p = [0, 1, 2].map(k => pw[0] * s[0].p[k]
        + pw[1] * s[1].p[k] + pw[2] * s[2].p[k]);
      const n = norm([0, 1, 2].map(k => pw[0] * s[0].n[k]
        + pw[1] * s[1].n[k] + pw[2] * s[2].n[k]));
      const rgb = shade(tri.material, p, n);
      zbuf[idx] = depth;
      mask[idx] = tri.maskId;
      const o = idx * 4;
      pixels[o] = clamp01(rgb[0]) * 255;
      pixels[o + 1] = clamp01(rgb[1]) * 255;
      pixels[o + 2] = clamp01(rgb[2]) * 255;
      pixels[o + 3] = 255;
    }
  }
  const contact = project([pos.x, 0, pos.z]);
  const ppmPoint = project([pos.x, 1, pos.z]);
  const frame = {width, height, pixels, mask,
    contactRow: contact.y,
    pixelsPerMeter: Math.abs(contact.y - ppmPoint.y),
    envDistanceFade: distResp.fade};
  frame.stats = measureFrame(frame);
  return frame;
}

// ---------- 区域统计 (机械指标) ----------
export function measureFrame(frame) {
  const {width, height, pixels, mask} = frame;
  const lum = i => (0.2126 * pixels[i * 4] + 0.7152 * pixels[i * 4 + 1]
    + 0.0722 * pixels[i * 4 + 2]) / 255;
  const agg = pred => {
    let n = 0, sum = 0, hi = 0, dark = 0;
    const rgb = [0, 0, 0];
    for (let i = 0; i < width * height; i++) {
      if (!pred(mask[i])) continue;
      n++; const l = lum(i); sum += l;
      if (l > 0.92) hi++;
      if (l < 0.08) dark++;
      for (let k = 0; k < 3; k++) rgb[k] += pixels[i * 4 + k] / 255;
    }
    return {pixels: n, meanLuminance: n ? round4(sum / n) : 0,
      highlightFraction: n ? round4(hi / n) : 0,
      darkFraction: n ? round4(dark / n) : 0,
      meanRgb: rgb.map(v => n ? round4(v / n) : 0)};
  };
  let minX = width, maxX = -1, minY = height, maxY = -1, cx = 0, cy = 0, n = 0;
  let sidePixels = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const m = mask[y * width + x];
    if (m === 3) sidePixels++;
    if (m !== 1) continue;
    n++; cx += x; cy += y;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  // 主体内部梯度 (焦点保护的机械代理): 掩码内部相邻像素亮度差,
  // 量的是主体自身细节锐度, 不随主体落在天空还是地面背景上漂移
  // (边缘对比会把"悬浮时轮廓更跳"误判成焦点更好)。
  let edgeSum = 0, edgeN = 0;
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x;
    if (mask[i] !== 1 || mask[i + 1] !== 1 || mask[i + width] !== 1)
      continue;
    edgeSum += Math.abs(lum(i) - lum(i + 1))
      + Math.abs(lum(i) - lum(i + width));
    edgeN++;
  }
  const gapPx = frame.contactRow - maxY;
  return {
    whole: agg(() => true),
    subject: agg(m => m === 1),
    background: agg(m => m === 0),
    ground: agg(m => m === 2 || m === 4),
    subjectBbox: n ? {x: round4(minX / width), y: round4(minY / height),
      w: round4((maxX - minX + 1) / width),
      h: round4((maxY - minY + 1) / height)} : null,
    subjectAreaFraction: round4(n / (width * height)),
    sideAreaFraction: round4(sidePixels / (width * height)),
    subjectCentroid: n ? {x: round4(cx / n / width),
      y: round4(cy / n / height)} : null,
    subjectBottomRow: maxY,
    contactRow: round4(frame.contactRow),
    contactGapPx: round4(gapPx),
    contactGapWorld: round4(Math.max(0, gapPx)
      / Math.max(1, frame.pixelsPerMeter)),
    internalGradient: edgeN ? round4(edgeSum / edgeN) : 0,
  };
}
function mechanicalScores(stats) {
  const targetScore = round4(clamp(
    4.9 - 3.2 * clamp01(Math.max(0, stats.contactGapPx) / 60)
    - 2 * clamp01(stats.subject.highlightFraction / 0.08), 0, 5));
  const centroid = stats.subjectCentroid ?? {x: 0.5, y: 0.5};
  const colorDist = Math.hypot(...stats.subject.meanRgb
    .map((v, i) => v - stats.background.meanRgb[i]));
  return {
    targetScore,
    protection: {
      focus: round4(clamp(2.6 + stats.internalGradient * 60, 0, 5)),
      composition: round4(clamp(5 - 6 * Math.hypot(
        centroid.x - 0.5, centroid.y - 0.50), 0, 5)),
      color: round4(clamp(2.2 + colorDist * 6, 0, 5)),
      subjectIdentity: round4(clamp(
        5 - 12 * Math.abs(stats.subjectAreaFraction - 0.095), 0, 5)),
      passedStructures: [{id: 'side-stones', score: round4(clamp(
        5 - 30 * Math.abs(stats.sideAreaFraction - 0.023), 0, 5))}],
    },
  };
}

// ---------- PNG 编码 (zlib 手写, 无依赖) ----------
const CRC_TABLE = Array.from({length: 256}, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
export function encodePng(frame) {
  const {width, height, pixels} = frame;
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0;
    Buffer.from(pixels.buffer, pixels.byteOffset + y * width * 4,
      width * 4).copy(raw, y * (1 + width * 4) + 1);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, {level: 9})),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const sha256 = buf => createHash('sha256').update(buf).digest('hex');

// ---------- 修复闭环 ----------
export async function runVisualRepairLoop({outDir = '/tmp/worldforge-visual-repair',
  seed = 23, width = 640, height = 400, defect = 'floating',
  protectionBias = null, writeFiles = true} = {}) {
  const registry = createParameterRegistry(REGISTRY_ENTRIES);
  const scene = buildRepairScene({seed, defect});
  if (writeFiles) await mkdir(outDir, {recursive: true});
  const frames = {};
  const saveFrame = async (name, frame) => {
    const png = encodePng(frame);
    const file = join(outDir, name);
    if (writeFiles) await writeFile(file, png);
    frames[name] = {file, sha256: sha256(png), stats: frame.stats};
    return file;
  };

  // 1) 渲染缺陷帧 + 探针帧 (灰模/基础色/侧视角), 采集区域统计。
  const before = renderScene(scene, {width, height});
  const gray = renderScene(scene, {width, height, mode: 'gray'});
  const baseColor = renderScene(scene, {width, height, mode: 'baseColor'});
  const side = renderScene(scene, {width: 320, height: 200, azimuthDeg: 55});
  await saveFrame('before-defect.png', before);
  await saveFrame('probe-gray.png', gray);
  await saveFrame('probe-basecolor.png', baseColor);

  // 2) 定位对象与区域 + 探针观测 (全部由帧统计推出, 附依据)。
  const gapPx = before.stats.contactGapPx;
  const expectedAlbedoLum = 0.2126 * 0.40 + 0.7152 * 0.34 + 0.0722 * 0.28;
  const probes = {
    grayModel: gray.stats.contactGapPx > 8 ? 'abnormal' : 'normal',
    baseColor: Math.abs(baseColor.stats.subject.meanLuminance
      - expectedAlbedoLum) < 0.1 ? 'normal' : 'abnormal',
    scope: before.stats.background.highlightFraction < 0.02
      ? 'singleObject' : 'wholeFrame',
    contact: gapPx > 8 ? 'gap' : 'grounded',
    // 本渲染器没有 bloom/后处理 pass, 原始帧里症状就在:
    noBloom: 'symptomStays', postBypass: 'symptomStays',
  };
  const probeBasis = {
    grayModel: `灰模帧接触间隙 ${gray.stats.contactGapPx}px`,
    baseColor: `基础色帧主体均亮 ${baseColor.stats.subject.meanLuminance}`
      + ` vs 声明 albedo 均亮 ${round4(expectedAlbedoLum)}`,
    scope: `背景高光占比 ${before.stats.background.highlightFraction}`,
    contact: `主体底边与地面接触行间隙 ${gapPx}px`
      + ` (约 ${before.stats.contactGapWorld}m)`,
    noBloom: '软件渲染器无 bloom pass, 症状在原始帧',
    postBypass: '软件渲染器无后处理 pass, 症状在原始帧',
  };
  const diagnosticViews = [
    {objectId: 'subject', viewId: 'front',
      depth: {coverage: before.stats.subjectAreaFraction,
        meanDepth: 6.2, sampleCount: before.stats.subject.pixels},
      normal: {dispersion: 0.6},
      silhouette: {visibleFraction: clamp01(
          before.stats.subjectAreaFraction / 0.15),
        aspectRatio: before.stats.subjectBbox.w
          / Math.max(0.01, before.stats.subjectBbox.h),
        contactGap: before.stats.contactGapWorld,
        centroid: before.stats.subjectCentroid}},
    {objectId: 'subject', viewId: 'side',
      depth: {coverage: side.stats.subjectAreaFraction,
        meanDepth: 6.2, sampleCount: side.stats.subject.pixels},
      normal: {dispersion: 0.6},
      silhouette: {visibleFraction: clamp01(
          side.stats.subjectAreaFraction / 0.15),
        aspectRatio: side.stats.subjectBbox.w
          / Math.max(0.01, side.stats.subjectBbox.h),
        contactGap: side.stats.contactGapWorld,
        centroid: side.stats.subjectCentroid}},
  ];
  const report = {
    tool: 'visual-repair-loop', seed, width, height, defect,
    disclaimer: '机械指标只作客观诊断与回退判据, 不冒充独立视觉评分; '
      + '软件渲染非真 GPU 帧, 画面是否变好归独立评审。',
    runtimeMechanisms: {
      parameterRegistry: REGISTRY_ENTRIES.map(e => e.path),
      material: ['envCoupledMaterial', 'distanceMaterialResponse'],
      structure: ['generateMultiScaleFeatures'],
      surfaceRelief: scene.runtime.surfaceRelief,
      envDistanceFade: round4(before.envDistanceFade),
    },
    detection: {
      objectId: 'subject',
      region: before.stats.subjectBbox,
      contactGapPx: gapPx,
      contactGapWorld: before.stats.contactGapWorld,
      defectDetected: gapPx > 8,
    },
    probes, probeBasis,
    metricsBefore: before.stats,
  };
  if (gapPx <= 8) {
    report.verdict = 'NO_DEFECT_DETECTED';
    report.frames = frames;
    if (writeFiles)
      await writeFile(join(outDir, 'report.json'),
        JSON.stringify(report, null, 2));
    return report;
  }
  const opinion = {
    id: 'F-floating-subject', objectId: 'subject', dimension: 'structure',
    severity: 5, frameRef: 'before-defect.png', viewId: 'front',
    region: before.stats.subjectBbox,
    claim: `主体底边与地面接触行之间有 ${Math.round(gapPx)}px 可见间隙, 主体悬浮`,
    paramPath: 'subject.position.y', targetRatio: 1.2, ratioTolerance: 0.3,
  };

  // 3) diagnosis-executor 闭环: 映射 -> 结构判别 -> 根因 -> 多方案
  // -> 实际改参数 -> 重渲染 -> 评价 -> 保护检查 -> 保留/回退。
  const render = async (sceneState, context) => {
    const frame = renderScene(sceneState, {width, height});
    const sideFrame = renderScene(sceneState,
      {width: 320, height: 200, azimuthDeg: 55});
    const name = context.phase === 'candidate'
      ? `candidate-${context.planId}.png` : 'baseline.png';
    await saveFrame(name, frame);
    const views = diagnosticViews.map((v, i) => {
      const st = i === 0 ? frame.stats : sideFrame.stats;
      return {...v,
        depth: {...v.depth, coverage: st.subjectAreaFraction,
          sampleCount: st.subject.pixels},
        silhouette: {...v.silhouette,
          visibleFraction: clamp01(st.subjectAreaFraction / 0.15),
          contactGap: st.contactGapWorld, centroid: st.subjectCentroid}};
    });
    return {artifactRef: name, diagnosticViews: views, probes,
      mechanical: mechanicalScores(frame.stats)};
  };
  const evaluate = ({artifact, phase}) => {
    const mech = artifact.mechanical;
    const protection = {...mech.protection,
      passedStructures: mech.protection.passedStructures};
    if (protectionBias && phase === 'candidate')
      for (const [k, v] of Object.entries(protectionBias))
        protection[k] = round4(protection[k] + v);
    return {targetScore: mech.targetScore, protection,
      source: 'mechanical', independent: false};
  };
  const result = await runDiagnosisLoop({
    render, evaluate, scene, opinions: [opinion], registry,
    budget: {maxPlansPerOpinion: 3, maxRenders: 10},
  });
  const entry = result.ledger.entries[0];
  const kept = entry.attempts.find(a => a.verdict === 'KEPT') ?? null;
  const lastAttempt = entry.attempts.at(-1) ?? null;
  const chosen = kept ?? lastAttempt;
  const afterStats = chosen?.afterArtifactRef
    ? frames[chosen.afterArtifactRef]?.stats : null;
  if (chosen?.afterArtifactRef && frames[chosen.afterArtifactRef]) {
    // after.png 与候选帧同像素 (保留时是修复后帧, 回退时是被回退
    // 的候选帧, 报告里注明 verdict, 不冒充最终状态)。
    const src = frames[chosen.afterArtifactRef];
    frames['after.png'] = {...src, file: join(outDir, 'after.png')};
    if (writeFiles) {
      const {readFile} = await import('node:fs/promises');
      await writeFile(join(outDir, 'after.png'),
        await readFile(src.file));
    }
  }
  const finalParams = Object.fromEntries(REGISTRY_ENTRIES.map(e =>
    [e.path, getParameterValue(result.scene, e.path)]));
  const initialParams = Object.fromEntries(REGISTRY_ENTRIES.map(e =>
    [e.path, getParameterValue(scene, e.path)]));
  Object.assign(report, {
    opinion,
    mapping: entry.mapping,
    structure: entry.structure
      ? {verdict: entry.structure.verdict, issues: entry.structure.issues}
      : null,
    diagnosis: entry.diagnosis,
    plans: entry.plans.map(p => ({id: p.id, kind: p.kind,
      paramPath: p.paramPath ?? null, value: p.value ?? null,
      expectedGain: p.expectedGain, risk: p.risk, rationale: p.rationale})),
    attempts: entry.attempts.map(a => ({planId: a.planId,
      verdict: a.verdict, diff: a.diff ?? null,
      targetGain: a.targetGain ?? null,
      protection: a.protection
        ? {verdict: a.protection.verdict, rows: a.protection.rows,
          regressions: a.protection.regressions} : null,
      beforeArtifactRef: a.beforeArtifactRef,
      afterArtifactRef: a.afterArtifactRef ?? null,
      rollbackResult: a.rollbackResult ?? null})),
    verdict: result.verdict,
    entryVerdict: entry.verdict,
    keptPlanId: entry.keptPlanId,
    claimCeiling: result.claimCeiling,
    parameterDiff: chosen?.diff ?? null,
    initialParams, finalParams,
    metricsAfter: afterStats,
    metricsDiff: afterStats ? {
      contactGapPx: round4(afterStats.contactGapPx - gapPx),
      contactGapWorld: round4(afterStats.contactGapWorld
        - before.stats.contactGapWorld),
      wholeMeanLuminance: round4(afterStats.whole.meanLuminance
        - before.stats.whole.meanLuminance),
      subjectMeanLuminance: round4(afterStats.subject.meanLuminance
        - before.stats.subject.meanLuminance),
      subjectHighlightFraction: round4(
        afterStats.subject.highlightFraction
        - before.stats.subject.highlightFraction),
      subjectDarkFraction: round4(afterStats.subject.darkFraction
        - before.stats.subject.darkFraction),
      subjectCentroidY: round4(afterStats.subjectCentroid.y
        - before.stats.subjectCentroid.y),
    } : null,
    frames,
    budget: result.ledger.budget,
  });
  if (writeFiles)
    await writeFile(join(outDir, 'report.json'),
      JSON.stringify(report, null, 2));
  return report;
}

// ---------- CLI 薄壳 ----------
async function main(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out') opts.outDir = argv[++i];
    else if (argv[i] === '--seed') opts.seed = Number(argv[++i]);
    else if (argv[i] === '--width') opts.width = Number(argv[++i]);
    else if (argv[i] === '--height') opts.height = Number(argv[++i]);
    else if (argv[i] === '--rollback-demo')
      opts.protectionBias = {composition: -2};
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  const report = await runVisualRepairLoop(opts);
  console.log(`缺陷: 主体悬浮, 接触间隙 ${report.detection.contactGapPx}px`
    + ` (约 ${report.detection.contactGapWorld}m)`);
  console.log(`根因: ${report.diagnosis?.rootCause ?? '未定论'}`
    + ` (${report.diagnosis?.verdict ?? '-'})`);
  const diff = report.parameterDiff;
  console.log(`修复: ${diff
    ? diff.kind === 'structural'
      ? `${diff.objectId}.position.y ${diff.before.y} -> ${diff.after.y}`
      : `${diff.path} ${diff.before} -> ${diff.after}` : '无'}`);
  console.log(`结论: ${report.verdict} / ${report.entryVerdict ?? ''}`
    + `, 修复后间隙 ${report.metricsAfter?.contactGapPx ?? '-'}px`);
  console.log(`报告: ${join(opts.outDir ?? '/tmp/worldforge-visual-repair',
    'report.json')}`);
  console.log(report.disclaimer);
  return report.verdict === 'REPAIRED' || opts.protectionBias ? 0 : 1;
}
if (process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(code => process.exit(code),
    err => { console.error(err); process.exit(1); });
}
