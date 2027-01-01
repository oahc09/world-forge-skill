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
import {anchorError, marginVerdict} from '../adapters/threejs/detail/composition-anchor.js';
import {pixelBalance} from '../adapters/threejs/detail/composition-balance.js';
import {contactGap} from '../adapters/threejs/detail/contact-realism.js';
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
export const SUBJECT_RADIUS_Y = 0.85;
const CONTACT_TOLERANCE = 0.02;
const contactState = gap => gap > CONTACT_TOLERANCE ? 'gap'
  : gap < -CONTACT_TOLERANCE ? 'penetration' : 'grounded';

export const REGISTRY_ENTRIES = [
  {path: 'subject.position.y', min: 0, max: 2, step: 0.05,
    nominalValue: SUBJECT_RADIUS_Y, rootCause: 'geometry', dimension: 'structure'},
  {path: 'subject.roughness', min: 0, max: 1, step: 0.01,
    nominalValue: 0.62, rootCause: 'material', dimension: 'material'},
  {path: 'subject.envWetness', min: 0, max: 1, step: 0.01,
    nominalValue: 0.3, rootCause: 'material', dimension: 'material'},
  {path: 'key-light.intensity', min: 0, max: 3, step: 0.05,
    nominalValue: 1.15, rootCause: 'lighting', dimension: 'lighting'},
  {path: 'scene.exposureEV', min: -3, max: 3, step: 0.1,
    nominalValue: 0, rootCause: 'exposure', dimension: 'exposure'},
];
export function buildRepairScene({seed = 23, defect = 'floating', shape = 'ellipsoid'} = {}) {
  if (!Number.isInteger(seed)) throw new TypeError('seed must be an integer');
  if (!['ellipsoid', 'box'].includes(shape)) throw new TypeError(`unknown shape ${shape}`);
  if (!['floating', 'penetrating', 'none'].includes(defect))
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
        shape,
        halfSize: shape === 'box' ? [0.8, 0.65, 0.65] : [1.05, SUBJECT_RADIUS_Y, 0.9],
        position: {x: -0.1, y: 0, z: 0},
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
  const subject = scene.objects.subject;
  subject.position.y = round4(subject.halfSize[1] +
    (defect === 'floating' ? 0.55 : defect === 'penetrating' ? -0.25 : 0));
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
      const bump = i === lat ? 1 : 1 + relief * (hashNoise(seed, d[0], d[1], d[2]) - 0.5) * 2;
      verts.push({
        p: [center[0] + d[0] * radii[0] * bump,
          center[1] + Math.max(-1, d[1] * bump) * radii[1],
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
function box(center, halfSize) {
  const tris = [];
  for (let axis = 0; axis < 3; axis++) for (const sign of [-1, 1]) {
    const normal = [0, 0, 0];
    normal[axis] = sign;
    const point = (a, b) => {
      const direction = normal.slice();
      direction[(axis + 1) % 3] = a;
      direction[(axis + 2) % 3] = b * sign;
      return center.map((v, i) => v + direction[i] * halfSize[i]);
    };
    tris.push(...quad(point(-1,-1), point(1,-1), point(1,1), point(-1,1),
      normal, 1, 'subject'));
  }
  return tris;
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
  const halfSize = subject.halfSize ?? [1.05, SUBJECT_RADIUS_Y, 0.9];
  const center = [pos.x, pos.y, pos.z];
  const relief = scene.runtime?.surfaceRelief ?? 0.03;
  const subjectTris = subject.shape === 'box' ? box(center, halfSize)
    : ellipsoid(center, halfSize, scene.seed, relief, 1, 'subject');
  // 地面为 y=0 的平面，三角形最小有符号高度必在顶点。
  let gapWorld = Infinity;
  for (const tri of subjectTris) for (const v of tri.v)
    gapWorld = Math.min(gapWorld, v.p[1]);
  const az = azimuthDeg * Math.PI / 180;
  const distance = scene.globals.cameraDistance ?? 1;
  const camBase = [3.1*distance, 2.35+1.63*(distance-1), 5.4*distance];
  const cam = [camBase[0] * Math.cos(az) + camBase[2] * Math.sin(az),
    camBase[1], -camBase[0] * Math.sin(az) + camBase[2] * Math.cos(az)];
  const target = [0, 0.72, 0];
  const fwd = norm(sub(target, cam));
  const right = norm(cross(fwd, [0, 1, 0]));
  const up = cross(right, fwd);
  const focal = (height / 2) / Math.tan((scene.globals.fov ?? 38) * Math.PI / 360);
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
    ...subjectTris,
  ];
  const pixels = new Uint8ClampedArray(width * height * 4);
  const mask = new Uint8Array(width * height);
  const zbuf = new Float32Array(width * height).fill(Infinity);
  const subjectMask = new Uint8Array(width * height);
  let projectedCount = 0;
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
        (p[1] - (pos.y - halfSize[1])) / (2 * halfSize[1])) * 16);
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
      if (tri.maskId === 1 && !subjectMask[idx]) {
        subjectMask[idx] = 1;
        projectedCount++;
      }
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
  const contacts = new Map();
  for (const tri of subjectTris) for (const {p} of tri.v) {
    if (Math.abs(p[1]-gapWorld)<1e-7) contacts.set(p.map(round4).join(','),
      {point:p, surface:[p[0],0,p[2]], normal:[0,1,0]});
  }
  const frame = {width, height, pixels, mask, contactSamples:[...contacts.values()],
    contactGapWorld: gapWorld, projectedCount, zbuf,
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
  let sidePixels = 0, depthSum = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const m = mask[y * width + x];
    if (m === 3) sidePixels++;
    if (m !== 1) continue;
    n++; cx += x; cy += y;
    if (frame.zbuf) depthSum += frame.zbuf[y * width + x];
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
    visibleFraction: frame.projectedCount ? round4(n / frame.projectedCount) : 0,
    meanDepth: frame.zbuf && n ? round4(depthSum / n) : null,
    sideAreaFraction: round4(sidePixels / (width * height)),
    subjectCentroid: n ? {x: round4(cx / n / width),
      y: round4(cy / n / height)} : null,
    subjectBottomRow: maxY,
    contactRow: round4(frame.contactRow),
    contactGapPx: round4(gapPx),
    // 透视投影下轮廓可能越过接触行，像素间隙只作观察。
    contactGapWorld: round4(frame.contactGapWorld),
    contactState: contactState(frame.contactGapWorld),
    internalGradient: edgeN ? round4(edgeSum / edgeN) : 0,
  };
}
function mechanicalScores(stats) {
  const targetScore = round4(clamp(
    4.9 - 3.2 * clamp01(Math.abs(stats.contactGapWorld) / 0.6)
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

// Controlled recovery experiment. Freeze a clean reference, perturb the
// scene, and only retain changes supported by independent re-rasterization.
// The reference is not used as an image layer in any candidate.
async function repairCompound({scene, width, height, saveFrame, protectionBias}) {
  const render = state => renderScene(state, {width,height});
  const reference = render(scene);
  const renderSide = state=>renderScene(state,{width:Math.min(256,width),
    height:Math.min(160,height),azimuthDeg:55});
  const sideReference=renderSide(scene);
  await saveFrame('reference-side.png',sideReference);
  const similarity=(frame,ref)=>{
    let error=0;
    for(let i=0;i<ref.pixels.length;i++)error+=Math.abs(frame.pixels[i]-ref.pixels[i]);
    return 5*(1-error/(ref.width*ref.height*3*255));
  };
  await saveFrame('reference.png',reference);
  const baseLum=state=>renderScene(state,{width,height,mode:'baseColor'}).stats.subject.meanLuminance;
  const albedo=baseLum(scene);
  const baseProbe=state=>Math.abs(baseLum(state)-albedo)<.05?'normal':'abnormal';
  const initial = structuredClone(scene);
  const obj = initial.objects.subject;
  obj.position.y += .55;
  obj.params.roughness = .04;
  initial.globals.exposureEV = 2;
  initial.globals.cameraDistance = 1.6;
  initial.globals.fov = 38;
  const before = render(initial);
  await saveFrame('before-defect.png',before);
  const ref = reference.stats;
  const registry = createParameterRegistry([...REGISTRY_ENTRIES.map(e=>e.path==='subject.position.y'
    ? {...e,nominalValue:obj.halfSize[1]} : e),
    {path:'scene.fov',min:15,max:65,step:.1,rootCause:'geometry',dimension:'composition'},
    {path:'scene.cameraDistance', min:.5, max:3, step:.01,
      nominalValue:1, rootCause:'geometry',dimension:'composition'}]);
  const measure = frame => {
    const s = frame.stats, b = s.subjectBbox;
    if (!b) throw Error('subject outside image');
    let error = 0, sum = 0, n = 0;
    for (let i=0;i<frame.mask.length;i++) {
      for (let k=4*i;k<4*i+3;k++) {
        const d = Math.abs(frame.pixels[k]-reference.pixels[k]);
        error += d;
        if (frame.mask[i]===1 && reference.mask[i]===1) {sum+=d;n++;}
      }
    }
    return {
      contact: Math.abs(s.contactGapWorld),
      // Equal projected area does not guarantee the same perspective.
      framing: Math.max(Math.abs(s.subjectAreaFraction/ref.subjectAreaFraction-1),
        Math.abs(s.meanDepth/ref.meanDepth-1)),
      exposure: Math.abs(s.ground.meanLuminance-ref.ground.meanLuminance),
      surface: n ? sum/n : 255,
      rgbError: error/(frame.mask.length*3),
      margin: marginVerdict({x0:b.x,y0:b.y,x1:b.x+b.w,y1:b.y+b.h}),
      anchor: anchorError(s.subjectCentroid.x,s.subjectCentroid.y,'center'),
      balance: pixelBalance(frame.pixels,width,height),
      contactAudit: contactGap(s.contactGapWorld),
    };
  };
  const stages = [
    ['contact','structure','subject.position.y',.02,1],
    ['framing','composition','scene.cameraDistance',.005,1],
    ['exposure','exposure','scene.exposureEV',.01,.25],
    ['surface','material','subject.roughness',.5,10],
  ];
  const balanceTarget=measure(reference).balance;
  const params=state=>Object.fromEntries(registry.entries.map(e=>[e.path,getParameterValue(state,e.path)]));
  const history = [];
  let current=initial, count=0;
  for (const [id,dimension,paramPath,tolerance,scale] of stages) {
    const frame=render(current), start=measure(frame);
    if(start[id]<=tolerance)continue;
    const opinion={id,dimension,paramPath,objectId:'subject',severity:4,
      frameRef:'input-'+id+'.png',viewId:'front',region:frame.stats.subjectBbox,
      claim:id+' residual '+start[id]};
    await saveFrame(opinion.frameRef,frame);
    if(id==='contact')delete opinion.paramPath; // 从重渲网格重取支撑点
    if(id==='framing')Object.assign(opinion,{defect:'smallSubject',
      measured:frame.stats.subjectAreaFraction,target:ref.subjectAreaFraction});
    if(id==='surface')Object.assign(opinion,{defect:'plastic',target:.62});
    const result=await runDiagnosisLoop({
      scene:current, registry, opinions:[opinion],
      budget:{maxRounds:3,maxPlansPerOpinion:3,maxRenders:12},targetScore:5,
      refreshOpinion({artifact,scene:state}){
        // If the first perspective estimate overshot, the original
        // small-subject diagnosis no longer applies. Correct the measured ratio.
        const share=artifact.stats.subjectAreaFraction;
        if(id==='framing'&&share>ref.subjectAreaFraction)
          return {defect:undefined,suggestedValue:state.globals.cameraDistance*Math.sqrt(share/ref.subjectAreaFraction)};
        return {};
      },
      async render(state,ctx) {
        const f=render(state), s=f.stats, m=measure(f);
        const artifactRef=id+'-'+(++count)+'-'+ctx.phase+'.png';
        await saveFrame(artifactRef,f);
        const probes={};
        if(id==='contact'){
          probes.contact=s.contactState;
          probes.grayModel=renderScene(state,{width,height,mode:'gray'}).stats.contactState==='grounded'
            ? 'normal':'abnormal';
        }else if(id==='framing'){
          if(m.framing>tolerance)probes.framing='abnormal';
          probes.scope='singleObject';
          probes.baseColor=baseProbe(state);
        }else if(id==='exposure'){
          const sweep=structuredClone(state);
          sweep.globals.exposureEV-=.5;
          const lower=render(sweep).stats;
          if(s.ground.meanLuminance>lower.ground.meanLuminance &&
             s.subject.meanLuminance>lower.subject.meanLuminance)probes.exposureSweep='scalesWithExposure';
          if((s.ground.meanLuminance-ref.ground.meanLuminance)*
            (s.subject.meanLuminance-ref.subject.meanLuminance)>0)probes.scope='wholeFrame';
        }else{
          probes.baseColor=baseProbe(state);
          probes.depth=f.zbuf.every((d,i)=>d===reference.zbuf[i])?'normal':'abnormal';
          probes.silhouette=f.mask.every((m,i)=>m===reference.mask[i])?'normal':'abnormal';
          if(state.objects.subject.params.roughness!==scene.objects.subject.params.roughness)
            probes.roughnessMap='abnormal';
          if(m.exposure<=.01 && m.surface>tolerance)probes.scope='singleObject';
        }
        const side=renderSide(state);
        await saveFrame(artifactRef.replace('.png','-side.png'),side);
        // Compare the failing channel in both views. RGB alone confounds
        // registration with the still-unrepaired zoom and exposure errors.
        const viewScore=(image,refImage)=>{
          const a=image.stats, b=refImage.stats;
          if(id==='contact')return 5*a.visibleFraction/(1+Math.abs(a.contactGapWorld)*image.pixelsPerMeter/image.height);
          if(id==='framing')return 5/(1+Math.max(Math.abs(a.subjectAreaFraction/b.subjectAreaFraction-1),
            Math.abs(a.meanDepth/b.meanDepth-1)));
          if(id==='exposure')return 5*(1-Math.abs(a.ground.meanLuminance-b.ground.meanLuminance));
          return similarity(image,refImage);
        };
        const viewScores={front:viewScore(f,reference),side:viewScore(side,sideReference)};
        return {artifactRef,probes,metrics:m,stats:s,viewScores,measured:id==='framing'?s.subjectAreaFraction:undefined,
          contactSamples:id==='contact'?f.contactSamples:undefined};
      },
      evaluate({artifact:{metrics:m,stats:s,viewScores},phase}){
        const protection={focus:5*(1-m.anchor.error),composition:5*(1-Math.hypot(m.balance.cx-balanceTarget.cx,m.balance.cy-balanceTarget.cy)),
          color:5*(1-m.rgbError/255),subjectIdentity:5*s.visibleFraction,
          passedStructures:[{id:'margin',score:m.margin.verdict==='OK'?5:0}]};
        if(phase==='candidate'&&protectionBias)
          for(const [k,v] of Object.entries(protectionBias))protection[k]+=v;
        return {viewScores,targetScore:m[id]<=tolerance?5:4*Math.exp(-m[id]/scale),protection,source:'mechanical'};
      },
    });
    current=result.scene;
    const after=measure(render(current));
    history.push({id,initial:start[id],final:after[id],tolerance,ledger:result.ledger});
    if(after[id]>tolerance)break;
  }
  const final=render(current), metrics=measure(final);
  const sideScore=similarity(renderSide(current),sideReference);
  const ok=sideScore>=4.98&&stages.every(([id,,,tol])=>metrics[id]<=tol)&&metrics.rgbError<1;
  const kept=ok?final:before;
  await saveFrame('after.png',kept);
  await saveFrame('after-side.png',renderSide(ok?current:initial));
  return {history,verdict:ok?'REPAIRED':'ALL_ROLLED_BACK',
    metricsBefore:before.stats,metricsAfter:kept.stats,comparison:{sideScore,before:measure(before),candidate:metrics,after:measure(kept)},
    initialParams:params(initial),finalParams:params(ok?current:initial),
    detection:{contact:before.stats.contactState,contactGapPx:before.stats.contactGapPx,
      contactGapWorld:before.stats.contactGapWorld,defectDetected:true}};
}

// ---------- 修复闭环 ----------
export async function runVisualRepairLoop({outDir = '/tmp/worldforge-visual-repair',
  seed = 23, width = 640, height = 400, defect = 'floating',
  shape = 'ellipsoid', protectionBias = null, writeFiles = true} = {}) {
  const registry = createParameterRegistry(REGISTRY_ENTRIES);
  const scene = buildRepairScene({seed, defect:defect==='compound'?'none':defect, shape});
  if (writeFiles) await mkdir(outDir, {recursive: true});
  const frames = {};
  const saveFrame = async (name, frame) => {
    const png = encodePng(frame);
    const file = join(outDir, name);
    if (writeFiles) await writeFile(file, png);
    frames[name] = {file, sha256: sha256(png), stats: frame.stats};
    return file;
  };

  if(defect==='compound'){
    const result=await repairCompound({scene,width,height,saveFrame,protectionBias});
    const report={tool:'visual-repair-loop',seed,width,height,defect,shape,...result,frames,
      disclaimer:'受控软件场景的参考帧恢复实验，机械残差不代表独立画质评分。'};
    if(writeFiles)await writeFile(join(outDir,'report.json'),JSON.stringify(report,null,2));
    return report;
  }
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
  const contact = before.stats.contactState;
  const defectDetected = contact !== 'grounded';
  const expectedAlbedoLum = 0.2126 * 0.40 + 0.7152 * 0.34 + 0.0722 * 0.28;
  const probes = {
    grayModel: gray.stats.contactState !== 'grounded' ? 'abnormal' : 'normal',
    baseColor: Math.abs(baseColor.stats.subject.meanLuminance
      - expectedAlbedoLum) < 0.1 ? 'normal' : 'abnormal',
    scope: before.stats.background.highlightFraction < 0.02
      ? 'singleObject' : 'wholeFrame',
    contact,
    // 本渲染器没有 bloom/后处理 pass, 原始帧里症状就在:
    noBloom: 'symptomStays', postBypass: 'symptomStays',
  };
  const probeBasis = {
    grayModel: `灰模网格接触间隙 ${gray.stats.contactGapWorld}m`,
    baseColor: `基础色帧主体均亮 ${baseColor.stats.subject.meanLuminance}`
      + ` vs 声明 albedo 均亮 ${round4(expectedAlbedoLum)}`,
    scope: `背景高光占比 ${before.stats.background.highlightFraction}`,
    contact: `主体底边与地面接触行间隙 ${gapPx}px`
      + ` (网格最低点 ${before.stats.contactGapWorld}m)`,
    noBloom: '软件渲染器无 bloom pass, 症状在原始帧',
    postBypass: '软件渲染器无后处理 pass, 症状在原始帧',
  };
  const view = (st, viewId) => ({
    objectId: 'subject', viewId,
    depth: {coverage: st.subjectAreaFraction, meanDepth: st.meanDepth,
      sampleCount: st.subject.pixels},
    silhouette: {visibleFraction: st.visibleFraction,
      aspectRatio: st.subjectBbox ? st.subjectBbox.w * (viewId === 'front' ? width / height : 1.6)
        / st.subjectBbox.h : null,
      contactGap: st.contactGapWorld, centroid: st.subjectCentroid},
  });
  const report = {
    tool: 'visual-repair-loop', seed, width, height, defect, shape,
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
      defectDetected, contact, toleranceWorld: CONTACT_TOLERANCE,
    },
    probes, probeBasis,
    metricsBefore: before.stats,
  };
  if (!defectDetected) {
    await saveFrame('after.png', before);
    report.metricsAfter = before.stats;
    report.parameterDiff = null;
    report.verdict = 'NO_DEFECT_DETECTED';
    report.frames = frames;
    if (writeFiles)
      await writeFile(join(outDir, 'report.json'),
        JSON.stringify(report, null, 2));
    return report;
  }
  const opinion = {
    id: `F-${contact}-subject`, objectId: 'subject', dimension: 'structure',
    severity: 5, frameRef: 'before-defect.png', viewId: 'front',
    region: before.stats.subjectBbox,
    claim: `主体${contact === 'gap' ? '悬浮' : '穿入地面'} ${Math.abs(before.stats.contactGapWorld)}m`,
    paramPath: 'subject.position.y', maxContactGap: CONTACT_TOLERANCE,
    suggestedValue: scene.objects.subject.position.y - before.stats.contactGapWorld,
  };

  // 3) diagnosis-executor 闭环: 映射 -> 结构判别 -> 根因 -> 多方案
  // -> 实际改参数 -> 重渲染 -> 评价 -> 保护检查 -> 保留/回退。
  const render = async (sceneState, context) => {
    const frame = context.phase === 'baseline' ? before : renderScene(sceneState, {width, height});
    const sideFrame = context.phase === 'baseline' ? side : renderScene(sceneState,
      {width: 320, height: 200, azimuthDeg: 55});
    const name = context.phase === 'candidate'
      ? `candidate-${context.planId}.png` : 'baseline.png';
    await saveFrame(name, frame);
    const views = [view(frame.stats, 'front'), view(sideFrame.stats, 'side')];
    return {artifactRef: name, diagnosticViews: views, probes: {
      ...probes, contact: frame.stats.contactState,
      grayModel: frame.stats.contactState === 'grounded' ? 'normal' : 'abnormal',
    },
      contactState: frame.stats.contactState,
      mechanical: mechanicalScores(frame.stats)};
  };
  const evaluate = ({artifact, phase}) => {
    const mech = artifact.mechanical;
    const protection = {...mech.protection,
      passedStructures: mech.protection.passedStructures};
    if (protectionBias && phase === 'candidate')
      for (const [k, v] of Object.entries(protectionBias))
        protection[k] = round4(protection[k] + v);
    // 未回到接触容差内的半剂量候选即使减轻缺陷，也不能判修好。
    return {targetScore: phase === 'candidate' && artifact.contactState !== 'grounded'
      ? 0 : mech.targetScore, protection,
      source: 'mechanical', independent: false};
  };
  const result = await runDiagnosisLoop({
    render, evaluate, scene, opinions: [opinion], registry,
    budget: {maxPlansPerOpinion: 3, maxRenders: 10},
  });
  const entry = result.ledger.entries[0];
  const kept = entry.attempts.find(a => a.verdict === 'KEPT') ?? null;
  // 无保留候选时以实际回退状态为准，失败帧由 attempts 单独留证。
  const finalFrame = kept ? renderScene(result.scene, {width, height}) : before;
  await saveFrame('after.png', finalFrame);
  const afterStats = finalFrame.stats;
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
    parameterDiff: kept?.diff ?? null,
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
    else if (argv[i] === '--shape') opts.shape = argv[++i];
    else if (argv[i] === '--defect') opts.defect = argv[++i];
    else if (argv[i] === '--width') opts.width = Number(argv[++i]);
    else if (argv[i] === '--height') opts.height = Number(argv[++i]);
    else if (argv[i] === '--rollback-demo')
      opts.protectionBias = {composition: -2};
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  const report = await runVisualRepairLoop(opts);
  if(report.history){
    for(const stage of report.history)console.log(stage.id,stage.initial,'->',stage.final,stage.ledger.stopReason);
    console.log(report.verdict,report.disclaimer);
    return report.verdict===(opts.protectionBias?'ALL_ROLLED_BACK':'REPAIRED')?0:1;
  }
  console.log(`接触: ${report.detection.contact}, 投影间隙 ${report.detection.contactGapPx}px`
    + ` (网格最低点 ${report.detection.contactGapWorld}m)`);
  console.log(`根因: ${report.diagnosis?.rootCause ?? '未定论'}`
    + ` (${report.diagnosis?.verdict ?? '-'})`);
  const diff = report.parameterDiff;
  console.log(`修复: ${diff
    ? diff.kind === 'structural'
      ? `${diff.objectId}.position.y ${diff.before.y} -> ${diff.after.y}`
      : `${diff.path} ${diff.before} -> ${diff.after}` : '无'}`);
  console.log(`结论: ${report.verdict} / ${report.entryVerdict ?? ''}`
    + `, 最终网格间隙 ${report.metricsAfter.contactGapWorld}m`);
  console.log(`报告: ${join(opts.outDir ?? '/tmp/worldforge-visual-repair',
    'report.json')}`);
  console.log(report.disclaimer);
  if (opts.protectionBias) return report.verdict === 'ALL_ROLLED_BACK' ? 0 : 1;
  return ['REPAIRED', 'NO_DEFECT_DETECTED'].includes(report.verdict) ? 0 : 1;
}
if (process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(code => process.exit(code),
    err => { console.error(err); process.exit(1); });
}
