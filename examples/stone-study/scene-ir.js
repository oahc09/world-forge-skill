import {
  generateMultiScaleFeatures, resolveJunction,
} from '../../adapters/threejs/detail/structure-runtime.js';

// 运行模块接入 (PR #2 修复轮): 石体生成参数不再是手写常数。
// structure-runtime 的多尺度特征生成 (primary/secondary/micro
// 三层 + 距离适配) 决定 weathering/transport/layerThickness/lod,
// 交界求解 (resolveJunction) 决定石体落地嵌入量 groundEmbed 与
// 倒角半径。scene.js 把 shape 喂给 makeStonePiece, 并按
// groundOffset-groundEmbed 贴地摆放, 所以关掉/改变这些机制时
// 石体形态与落地位置真的会变。makeStoneStudyIR 的 overrides
// 供测试做开/关对照, 默认导出 sceneIR 保持原有形状兼容。
const clamp01 = v => Math.min(1, Math.max(0, v));
const mean = xs => xs.length
  ? xs.reduce((a, v) => a + v, 0) / xs.length : 0;

export function makeStoneStudyIR(overrides = {}) {
  const camera = {position: [3.1, 2.5, 4.5], target: [0, 0.59, 0], fov: 30};
  const shapeBase = {
    kind: 'boulder', size: [2.45, 1.3, 1.6], seed: 23,
    weathering: 0.3, lod: 'near', ...overrides.shape,
  };
  const span = Math.max(...shapeBase.size);
  const viewDistance = overrides.viewDistance ?? Math.hypot(
    camera.position[0] - camera.target[0],
    camera.position[1] - camera.target[1],
    camera.position[2] - camera.target[2]);
  const layerBudget = overrides.layerBudget
    ?? {primary: 1, secondary: 8, micro: 48};
  const features = generateMultiScaleFeatures({
    span, seed: shapeBase.seed, layerBudget,
    center: [0, shapeBase.size[1] / 2, 0],
    viewDistance,
    distanceAdapt: overrides.distanceAdapt ?? true,
  });
  const secondary = features.layers.secondary;
  const micro = features.layers.micro;
  const densityFactor = features.adaptation.densityFactor;
  // 特征统计 -> 石体过程参数: 微观层振幅越大表面风化越重,
  // 中层特征尺度决定层理厚度, 中层振幅决定搬运磨圆程度,
  // 距离适配的微观密度决定 LOD 档。系数是本示例的标定
  // (estimated), 默认值落在原手写参数附近 (weathering~0.29,
  // transport~0.25, layerThickness~0.56), 不是冒充物理定律。
  const derived = {
    weathering: clamp01(0.22 + mean(micro.map(f => f.amplitude)) * 8),
    transport: clamp01(0.12 + mean(secondary.map(f => f.amplitude)) * 3),
    layerThickness: Math.min(3, Math.max(0.08,
      mean(secondary.map(f => f.scale)) * 1.6)),
    lod: densityFactor > 0.8 ? 'near' : densityFactor > 0.45 ? 'mid' : 'far',
  };
  const shape = {...shapeBase, ...derived};
  // 交界求解: 地面盒与石体包围盒的接触。石体底面原与地面齐平
  // (gap 0), 求解器按浅埋带把石体压进地面 embedDepth, 避免
  // 底尖悬空/点接触; repair=false 是 bypass 对照 (不嵌入)。
  const junction = resolveJunction({
    id: 'ground--stone-specimen',
    a: {id: 'ground', center: [0, -0.05, 0], size: [6, 0.1, 6]},
    b: {id: 'stone-specimen',
      center: [0, shape.size[1] / 2, 0], size: [...shape.size]},
    movable: 'b',
    wallThickness: overrides.wallThickness ?? 0.18,
    bevelRadius: 0,
    repair: overrides.junctionRepair ?? true,
  });
  return {
    schemaVersion: 1,
    width: 768,
    height: 480,
    background: 0x708a9b,
    ground: {y: 0, color: 0x25445b},
    camera,
    subject: {
      id: 'stone-specimen',
      position: [0, 0, 0],
      yaw: -0.28,
      shape,
      // scene.js: position.y = groundOffset - groundEmbed。
      groundEmbed: junction.embedDepth.after,
      bevelRadius: junction.bevelRadius.after,
    },
    lights: {
      sky: 0xddeeff,
      bounce: 0x786457,
      fill: 1.65,
      key: {position: [-3, 5, 4], color: 0xffe2bd, intensity: 3.3},
      backdrop: {position: [-2.5, 1.7, -1.2], color: 0xb5d8ff, intensity: 92},
    },
    runtime: {
      structure: {
        mechanisms: ['generateMultiScaleFeatures', 'resolveJunction'],
        viewDistance,
        span,
        counts: features.counts,
        adaptation: features.adaptation,
        audit: features.audit,
        derived,
        junction: {
          offset: junction.offset,
          embedDepth: junction.embedDepth,
          gap: junction.gap,
          bevelRadius: junction.bevelRadius,
          contact: junction.contact,
          audit: junction.audit,
          repairLog: junction.repairLog,
        },
      },
    },
  };
}

export const sceneIR = makeStoneStudyIR();
