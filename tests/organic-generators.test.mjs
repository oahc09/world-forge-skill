// organic-surface + branch-curve + thickness-volume 纯函数核单测
// 运行: node --test tests/organic-generators.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  membraneStart, ruffleStart, deformStart, MEMBRANE_PRESETS,
  membraneHalfWidth, membranePoint, membraneGeometry, membraneMaterial,
  rufflePoint, ruffleGeometry, deformState, periodicDeform,
  PERIODIC_DEFORM_GLSL, deformUniforms, membraneAudit,
} from '../adapters/threejs/systems/organic-surface.js';
import {
  branchStart, curveStart, murrayRadii, branchNetwork, branchAudit,
  parallelTransportFrames, branchGeometry, flexibleCurvePoint,
  flexibleCurvePoints, curveTubeGeometry, ribbonStrandsGeometry,
  strandMaterial,
} from '../adapters/threejs/systems/branch-curve.js';
import {
  THICKNESS_PRESETS, thicknessStart, thicknessProfile,
  applyThicknessAttribute, thicknessTransmittance,
  thicknessMaterialParams, makeThicknessMaterial, VOLUME_PRESETS,
  volumeStart, phaseHG, volumeNoise, volumeDensityAt, volumeSlabPlan,
  makeVolumeSlabs,
} from '../adapters/threejs/systems/thickness-volume.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

// mock THREE:只保留生成件实际触碰的面
class MockGeometry {
  constructor() { this.attributes = {}; this.index = null; }
  setAttribute(name, attr) { this.attributes[name] = attr; }
  setIndex(idx) { this.index = idx; }
  computeVertexNormals() { this.normalsComputed = true; }
}
class MockAttr {
  constructor(array, itemSize) {
    this.array = array; this.itemSize = itemSize;
    this.count = array.length / itemSize;
  }
  getX(i) { return this.array[i * this.itemSize]; }
  getY(i) { return this.array[i * this.itemSize + 1]; }
}
class MockMaterial {
  constructor(params) { Object.assign(this, params); this.userData = {}; }
}
class MockColor {
  constructor(...args) { this.args = args; }
}
class MockMesh {
  constructor(geometry, material) {
    this.geometry = geometry; this.material = material; this.userData = {};
  }
}
const mockTHREE = {
  BufferGeometry: MockGeometry, Float32BufferAttribute: MockAttr,
  ShaderMaterial: MockMaterial, MeshPhysicalMaterial: MockMaterial,
  MeshStandardMaterial: MockMaterial, Color: MockColor, Mesh: MockMesh,
  DoubleSide: 2,
};

// ---- organic-surface:薄膜 ----
test('membraneStart 范围随 span 缩放且合法', () => {
  const a = membraneStart({ span: 0.1 });
  const b = membraneStart({ span: 2 });
  assert.ok(b.cup[1] > a.cup[1] * 10, 'cup 随 span 线性');
  assert.ok(a.segU[0] >= 12 && a.segU[1] > a.segU[0]);
  assert.ok(ruffleStart({ span: 1 }).foldAmp[1] > 0);
  assert.ok(deformStart({ span: 2 }).waveAmp[1]
    > deformStart({ span: 0.5 }).waveAmp[1]);
});

test('薄膜宽度剖面:花瓣根尖收窄,布料近矩形(负对照)', () => {
  const petal = membraneAudit({ preset: 'petal' });
  assert.ok(petal.rootRatio < 0.45 && petal.tipRatio < 0.45,
    `petal root/tip ${petal.rootRatio}/${petal.tipRatio}`);
  assert.ok(petal.peakV > 0.3 && petal.peakV < 0.8);
  const cloth = membraneAudit({ preset: 'cloth' });
  assert.ok(cloth.rootRatio > petal.rootRatio + 0.3, 'cloth 根部更宽');
  assert.ok(membraneHalfWidth(0.5, MEMBRANE_PRESETS.wing)
    < membraneHalfWidth(0.5, MEMBRANE_PRESETS.cloth));
});

test('薄膜点:边缘波纹根部不动尖部存在,零幅负对照', () => {
  const withWave = membraneAudit({ preset: 'petal' });
  assert.ok(withWave.edgeRipple > 0.001, '尖部波纹存在');
  const noWave = membraneAudit({ preset: 'petal', edgeWaveAmp: 0 });
  assert.ok(near(noWave.edgeRipple, 0, 1e-12), '零幅无波纹');
  const rootA = membranePoint(1, 0, { ...MEMBRANE_PRESETS.petal });
  const rootB = membranePoint(1, 0,
    { ...MEMBRANE_PRESETS.petal, edgeWaveAmp: 0 });
  assert.ok(near(rootA[2], rootB[2], 1e-9), '根部波纹为零');
});

test('薄膜几何/材质:顶点计数、aFlex 根0尖1、shader 含脉纹淡出', () => {
  const g = membraneGeometry(mockTHREE, { segU: 10, segV: 8 });
  assert.equal(g.attributes.position.count, 11 * 9);
  assert.equal(g.index.length, 10 * 8 * 6);
  assert.ok(near(g.attributes.aFlex.array[0], 0));
  assert.ok(near(g.attributes.aFlex.array[10 * 9 - 1], 1));
  const m = membraneMaterial(mockTHREE, { value: 0 });
  assert.ok(m.fragmentShader.includes('smoothstep(0.02, 0.30, vUv.y)'));
  assert.equal(m.side, mockTHREE.DoubleSide);
});

// ---- organic-surface:褶皱 ----
test('褶皱 annulus:附着边半径恒定,自由边波纹起伏', () => {
  const radiiRoot = [0, 0.25, 0.5, 0.75].map(u => {
    const p = rufflePoint(u, 0, { radius: 0.5, foldAmp: 0.08 });
    return Math.hypot(p[0], p[2]);
  });
  assert.ok(radiiRoot.every(r => near(r, 0.5, 1e-9)), '根边无波纹');
  const radiiTip = Array.from({ length: 145 }, (_, i) => {
    const p = rufflePoint(i / 144, 1, { radius: 0.5, foldAmp: 0.08, flare: 0.4 });
    return Math.hypot(p[0], p[2]);
  });
  assert.ok(Math.max(...radiiTip) - Math.min(...radiiTip) > 0.1, '自由边起伏');
  const g = ruffleGeometry(mockTHREE, { segU: 36, segV: 6 });
  assert.equal(g.attributes.position.count, 37 * 7);
});

test('褶皱 strip:扭转使截面方向旋转', () => {
  const start = rufflePoint(0, 1, { mode: 'strip', twistTurns: 1, width: 0.4, foldAmp: 0 });
  const quarter = rufflePoint(0.25, 1, { mode: 'strip', twistTurns: 1, width: 0.4, foldAmp: 0 });
  assert.ok(Math.abs(start[0]) > 0.15 && Math.abs(start[2]) < 0.01);
  assert.ok(Math.abs(quarter[2]) > 0.15, '四分之一程后截面转到 Z');
});

// ---- organic-surface:周期形变 ----
test('周期形变:整周期闭合,径向/轴向反相,根不动', () => {
  const opts = { period: 3, radialAmp: 0.05, axialRatio: 0.8 };
  const a = deformState(0.7, opts);
  const b = deformState(0.7 + 3, opts);
  assert.ok(near(a.radialScale, b.radialScale, 1e-9));
  assert.ok(near(a.axialScale, b.axialScale, 1e-9));
  const peak = deformState(0.75, opts);
  assert.ok(peak.radialScale > 1 && peak.axialScale < 1, '胀时缩高');
  const root = periodicDeform([0.3, 0, 0.1], 0, 0.75, opts);
  assert.deepEqual(root, [0.3, 0, 0.1], 'flex=0 不动');
  const tip = periodicDeform([0.3, 1, 0], 1, 0.75, { ...opts, waveAmp: 0 });
  assert.ok(tip[0] > 0.3 && tip[1] < 1);
  assert.ok(PERIODIC_DEFORM_GLSL.includes('wfPeriodicDeform'));
  assert.equal(deformUniforms({ value: 0 }, opts).uWfPeriod.value, 3);
});

// ---- branch-curve:分支 ----
test('branchStart/curveStart 预算公式', () => {
  assert.ok(branchStart({ depth: 6, triBudget: 1200 }).maxSegments <= 100);
  assert.ok(curveStart({ span: 2 }).curl[1] > curveStart({ span: 0.5 }).curl[1]);
});

test('Murray 半径守三次方和', () => {
  const [r1, r2] = murrayRadii(0.1, 0.65);
  assert.ok(near(Math.pow(r1, 3) + Math.pow(r2, 3), 0.001, 1e-12));
  assert.ok(r1 > r2, '流量大者粗');
});

test('分支网络:确定性、段数、planar 锁平面、截断声明', () => {
  const a = branchNetwork({ seed: 7, depth: 5 });
  const b = branchNetwork({ seed: 7, depth: 5 });
  assert.equal(a.stats.segmentCount, b.stats.segmentCount);
  assert.deepEqual(a.segments[3].b, b.segments[3].b, '同种子同图');
  assert.ok(a.stats.tipCount >= 16 && a.stats.maxDepth === 5);
  const flat = branchNetwork({ seed: 3, depth: 4, planar: true });
  assert.ok(flat.segments.every(s => near(s.b[2], 0, 1e-9)), '叶脉锁平面');
  const cut = branchNetwork({ seed: 1, depth: 9, maxSegments: 40 });
  assert.ok(cut.stats.segmentCount <= 40 && cut.stats.truncated, '截断如实声明');
  const audit = branchAudit(a);
  assert.ok(audit.murrayChecked > 10 && audit.murrayWorstResidual < 1e-9);
  assert.ok(audit.tipRadiusMax < audit.rootRadius);
  assert.ok(audit.totalLength > 1);
});

test('分支几何:合并计数与深度属性', () => {
  const net = branchNetwork({ seed: 2, depth: 3 });
  const g = branchGeometry(mockTHREE, net, { radialSegs: 5 });
  assert.equal(g.attributes.position.count,
    net.stats.segmentCount * 6 * 2);
  assert.equal(g.index.length, net.stats.segmentCount * 5 * 6);
  assert.ok(Math.max(...g.attributes.aDepth.array) <= 1);
});

// ---- branch-curve:柔性曲线 ----
test('平行移动标架正交归一,直段不翻转', () => {
  const pts = [[0, 0, 0], [0, 1, 0], [0, 2, 0], [0.5, 3, 0], [1.5, 3.2, 0]];
  const frames = parallelTransportFrames(pts);
  for (const f of frames) {
    const d = f.tangent[0] * f.normal[0] + f.tangent[1] * f.normal[1]
      + f.tangent[2] * f.normal[2];
    assert.ok(near(d, 0, 1e-9));
    assert.ok(near(Math.hypot(...f.normal), 1, 1e-9));
  }
  const dot01 = frames[0].normal[0] * frames[1].normal[0]
    + frames[0].normal[1] * frames[1].normal[1];
  assert.ok(dot01 > 0.99, '直段法向连续');
});

test('柔性曲线:根固定、摆动随 s^2、确定性', () => {
  const opts = { origin: [1, 2, 0], dir: [0, -1, 0], length: 2, swayAmp: 0.2 };
  assert.deepEqual(flexibleCurvePoint(0, 5, opts), [1, 2, 0], '根不动');
  const tipA = flexibleCurvePoint(1, 0, opts);
  const tipB = flexibleCurvePoint(1, 1.3, opts);
  assert.ok(Math.hypot(tipA[0] - tipB[0], tipA[2] - tipB[2]) > 0.01, '尖摆动');
  const pts = flexibleCurvePoints({ ...opts, segments: 10 }, 0);
  assert.equal(pts.length, 11);
  const tube = curveTubeGeometry(mockTHREE, pts, { radialSegs: 4 });
  assert.equal(tube.attributes.position.count, 11 * 5);
});

test('同一外场作用于竖直海草和水平天线:轴向分量剔除、刚度控制横向位移', () => {
  const base = { origin: [1, 2, 3], length: 2, curl: 0, waveAmp: 0, swayAmp: 0,
    field: [0.4, -0.2, 0], segments: 2 };
  const kelp = { ...base, dir: [0, 1, 0] };
  const antenna = { ...base, dir: [1, 0, 0], stiffness: 2 };
  assert.deepEqual(flexibleCurvePoints(kelp), [[1, 2, 3], [1.1, 3, 3], [1.4, 4, 3]]);
  assert.deepEqual(flexibleCurvePoints(antenna), [[1, 2, 3], [2, 1.975, 3], [3, 1.9, 3]]);
  const { array } = ribbonStrandsGeometry(mockTHREE, [kelp], { segments: 2 }).attributes.position;
  assert.ok(near((array[12] + array[15]) / 2, 1.4), '带状几何尖端中心跟随曲线');
  assert.throws(() => flexibleCurvePoint(1, 0, { ...kelp, stiffness: 0 }), /stiffness/);
  assert.throws(() => flexibleCurvePoint(1, 0, { ...kelp, field: [1, NaN, 0] }), /field/);
});

test('带状曲线合并:多 strand 一几何,aPhase 齐全', () => {
  const strands = [0, 1, 2].map(i => ({
    origin: [i * 0.2, 0, 0], dir: [0, -1, 0], length: 1.2,
    width: 0.06, phase: i * 2.1, frill: 0.5,
  }));
  const g = ribbonStrandsGeometry(mockTHREE, strands, { segments: 10 });
  assert.equal(g.attributes.position.count, 3 * 11 * 2);
  assert.equal(g.attributes.aPhase.count, 3 * 11 * 2);
  const m = strandMaterial(mockTHREE, { value: 0 });
  assert.ok(m.vertexShader.includes('aPhase'));
  assert.equal(m.depthWrite, false);
});

// ---- thickness-volume:厚度透射 ----
test('thicknessStart sigmaScale 随尺寸反比', () => {
  const small = thicknessStart({ size: 0.05 });
  const large = thicknessStart({ size: 0.5 });
  assert.ok(large.sigmaScaleForTargetT[0] < small.sigmaScaleForTargetT[0]);
  assert.ok(small.thickness[1] > small.thickness[0]);
});

test('厚度剖面:中心厚边缘薄且有下限', () => {
  const center = thicknessProfile(0, 0.5, { maxThickness: 0.05 });
  const edge = thicknessProfile(1, 0.5, { maxThickness: 0.05 });
  assert.ok(center > edge * 3);
  assert.ok(edge > 0, '边缘下限防除零');
  const g = membraneGeometry(mockTHREE, { segU: 4, segV: 4 });
  applyThicknessAttribute(mockTHREE, g, { maxThickness: 0.04 });
  assert.equal(g.attributes.aThickness.count, 25);
  assert.ok(Math.max(...g.attributes.aThickness.array) <= 0.04 + 1e-9);
});

test('厚度透射:厚更浓、掠射更浓、零厚全透', () => {
  const sigma = THICKNESS_PRESETS.jade.sigma;
  const thin = thicknessTransmittance(0.005, sigma);
  const thick = thicknessTransmittance(0.2, sigma);
  assert.ok(thick[0] < thin[0] && thick[1] > thick[0], '玉绿通道最透');
  const grazing = thicknessTransmittance(0.05, sigma, 0.2, 1.62);
  const normal = thicknessTransmittance(0.05, sigma, 1, 1.62);
  assert.ok(grazing[0] < normal[0], '掠射路径长更浓');
  assert.ok(thicknessTransmittance(0, sigma).every(v => near(v, 1)));
});

test('材质参数亮度守卫:大件自动降 sigma 且报告', () => {
  const small = thicknessMaterialParams({ preset: 'jade', size: 0.05 });
  assert.equal(small.guarded, false);
  const large = thicknessMaterialParams({ preset: 'jade', size: 2 });
  assert.equal(large.guarded, true, '大件触发守卫');
  assert.ok(Math.min(...large.transmittanceAtNominal) >= 0.30 - 1e-9);
  assert.ok(large.f0 > 0.04 && large.f0 < 0.07, 'F0 由 IOR 导出');
  assert.ok(large.transmittanceAtEdge[0] > large.transmittanceAtNominal[0],
    '薄边更透');
  const mat = makeThicknessMaterial(mockTHREE, { preset: 'resin', size: 0.1 });
  assert.equal(mat.transmission, 1);
  assert.ok(mat.userData.thicknessParams.sigma.length === 3);
});

// ---- thickness-volume:体积 ----
test('volumeStart 层数随密度与跨度增长', () => {
  assert.ok(volumeStart({ span: 30, preset: 'canopy' }).layers[1]
    > volumeStart({ span: 3, preset: 'stageHaze' }).layers[1]);
  assert.ok(volumeStart({}).perLayerAlphaMax <= 0.22);
});

test('HG 相位:g=0 各向同性,g>0 前向更亮', () => {
  assert.ok(near(phaseHG(0.3, 0), 1 / (4 * Math.PI), 1e-9));
  assert.ok(phaseHG(1, 0.6) > phaseHG(-1, 0.6) * 5);
  assert.ok(phaseHG(0, 0.6) > 0);
});

test('密度场:界外为零、确定性、噪声有界', () => {
  const opts = { preset: 'cloud', center: [0, 0, 0], radii: [5, 2, 5] };
  assert.equal(volumeDensityAt([10, 0, 0], opts), 0);
  const a = volumeDensityAt([0.5, 0, 0.5], opts);
  assert.equal(a, volumeDensityAt([0.5, 0, 0.5], opts), '确定性');
  assert.ok(a >= 0 && a <= VOLUME_PRESETS.cloud.density);
  for (let i = 0; i < 20; i++) {
    const n = volumeNoise([i * 0.7, i * 0.3, -i * 0.5], { seed: 4 });
    assert.ok(n >= 0 && n <= 1);
  }
  // 哈希分布锁:有符号 >> 会使输出恒<0.5、均值0.25(首版实证)
  let sum = 0, count = 0;
  for (let x = 0; x < 12; x++) {
    for (let y = 0; y < 12; y++) {
      for (let z = 0; z < 12; z++) {
        sum += volumeNoise([x * 0.9, y * 0.9, z * 0.9],
          { frequency: 0.44, seed: 1 });
        count++;
      }
    }
  }
  const mean = sum / count;
  assert.ok(mean > 0.42 && mean < 0.58, `noise mean ${mean}`);
});

test('slab 计划:远到近排序、单层 alpha 上限、总 alpha 有界', () => {
  const plan = volumeSlabPlan({ preset: 'cloud', layers: 24, seed: 5 });
  assert.equal(plan.slabs.length, 24);
  assert.ok(plan.slabs.every(s => s.alpha <= 0.22 + 1e-9));
  for (let i = 1; i < plan.slabs.length; i++) {
    assert.ok(plan.slabs[i - 1].depthT >= plan.slabs[i].depthT, '远→近');
  }
  assert.ok(plan.totalAlpha > 0.05 && plan.totalAlpha < 1);
  const again = volumeSlabPlan({ preset: 'cloud', layers: 24, seed: 5 });
  assert.equal(plan.totalAlpha, again.totalAlpha, '同种子同计划');
  const mesh = makeVolumeSlabs(mockTHREE, { preset: 'stageHaze', layers: 8 });
  assert.equal(mesh.geometry.attributes.position.count, 32);
  assert.equal(mesh.material.depthWrite, false);
  assert.equal(mesh.frustumCulled, false);
});

test('smoke slab 累积 alpha 上限 0.85 不饱和成实心团 (T1 负对照)', () => {
  const plan = volumeSlabPlan({ preset: 'smoke', layers: 48, seed: 5,
    radii: [3, 6, 3] });
  assert.ok(plan.totalAlpha <= 0.85 + 1e-9,
    `totalAlpha ${plan.totalAlpha}`);
  assert.equal(plan.stats.maxTotalAlpha, 0.85);
  // 显式 maxTotalAlpha 对任意预设生效且报告缩放
  const capped = volumeSlabPlan({ preset: 'canopy', layers: 48,
    seed: 5, maxTotalAlpha: 0.5 });
  assert.ok(capped.totalAlpha <= 0.5 + 1e-9);
  assert.equal(capped.stats.alphaScaled, true);
});
