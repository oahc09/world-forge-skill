// ssgi-system 单测: 均匀场解析值 / 能量不增 / 探针分账 / 上采样权重
import assert from 'node:assert';
import { bounceSampleWeight, normalizeBounce, ssgiComposite,
  probeStrengthScale, upsampleWeight, horizonBounceWeight, SSGIGatherShader, SSGICompositeShader }
  from '../adapters/threejs/systems/ssgi-system.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b}`);

// 采样权重: 半径外/切平面下严格 0, 近处>远处, 正对法线最大
ok(bounceSampleWeight(2, 1, 2) === 0 && bounceSampleWeight(3, 1, 2) === 0, '半径外零权重');
ok(bounceSampleWeight(0.5, 0, 2) === 0 && bounceSampleWeight(0.5, -0.5, 2) === 0, '切平面下零权重');
ok(bounceSampleWeight(0.2, 1) > bounceSampleWeight(1.5, 1), '近样本权重大');
near(bounceSampleWeight(0, 1, 2), 1, 1e-12, '贴面正对权重 1');
near(bounceSampleWeight(1, 0.5, 2), 0.125, 1e-12, '解析值 cos*(1-d/r)^2');
ok(bounceSampleWeight(0.5, 1, 2, 0) === 0, '样本面背向接收点零权重');
near(bounceSampleWeight(0.5, 1, 2, 0.5), bounceSampleWeight(0.5, 1, 2) * 0.5, 1e-12, '朝向因子线性');

// 均匀场反弹=解析值: 任意权重组合, 均匀色归一化恒原色
const C = [0.8, 0.3, 0.1];
const uni = normalizeBounce([
  { color: C, weight: 0.2 }, { color: C, weight: 0.7 }, { color: C, weight: 0.05 }]);
C.forEach((x, i) => near(uni.color[i], x, 1e-12, `均匀场通道${i}`));
// 无样本回退 fallback 不造光
const none = normalizeBounce([{ color: C, weight: 0 }], [0.1, 0.1, 0.1]);
ok(none.totalWeight === 0 && none.color[0] === 0.1, '无样本回退');
// 红墙样本主导时 bounce 偏红
const red = normalizeBounce([
  { color: [0.9, 0.1, 0.1], weight: 0.8 }, { color: [0.9, 0.9, 0.9], weight: 0.2 }]);
ok(red.color[0] / red.color[2] > 2, `红反弹 R/B>2: ${red.color}`);

// 能量归一化不增能: bounce=c 时任意 occ/strength 输出恒 c
for (const occ of [0, 0.3, 1]) for (const s of [0, 0.6, 1]) {
  const out = ssgiComposite(C, C, occ, s);
  C.forEach((x, i) => near(out[i], x, 1e-12, `均匀场不变 occ=${occ} s=${s}`));
}
// occ=0 或 strength=0 bypass 等价
ok(ssgiComposite(C, [1, 0, 0], 0, 1).every((x, i) => x === C[i]), 'occ=0 不变');
ok(ssgiComposite(C, [1, 0, 0], 1, 0).every((x, i) => x === C[i]), 'strength=0 不变');
// 红反弹使白地面 R/B 上升且均值不暴涨(重分配)
const floor = [0.7, 0.7, 0.7];
const tinted = ssgiComposite(floor, [0.9, 0.15, 0.12], 0.6, 0.6);
ok(tinted[0] / tinted[2] > 1.1, `红墙染色 R/B>1.1: ${tinted}`);
const meanIn = 0.7, meanOut = tinted.reduce((a, b) => a + b) / 3;
ok(Math.abs(meanOut / meanIn - 1) < 0.35, '均值变化有界非加光');

// 探针分账: ssgi 关探针全量, 满强度探针减半, 单调
near(probeStrengthScale(0), 1, 1e-12, 'ssgi 关探针全量');
near(probeStrengthScale(1), 0.5, 1e-12, 'ssgi 满探针减半');
ok(probeStrengthScale(0.3) > probeStrengthScale(0.8), '分账单调');
near(probeStrengthScale(1, 0.8), 0.4, 1e-12, 'base 缩放');

// 上采样权重: 深度差越大权重越小, 同深度空间近权重大
ok(upsampleWeight(0.5, 0) > upsampleWeight(0.5, 1), '深度差降权');
ok(upsampleWeight(0, 0) > upsampleWeight(1, 0), '空间距离降权');
near(upsampleWeight(0, 0), 1, 1e-12, '零距权重 1');

// shader 结构: gather 余弦/半径, 合成重分配式在位
ok(SSGIGatherShader.fragmentShader.includes('hBest') && SSGIGatherShader.fragmentShader.includes('uRadius'), 'gather 地平线+半径');
near(horizonBounceWeight(Math.PI/2),0.5,1e-12,'半空间反弹权重0.5');
ok(horizonBounceWeight(0)===0,'无遮挡反弹权重0');
ok(SSGICompositeShader.fragmentShader.includes('(1.0 - k)'), '合成重分配式');
ok(SSGIGatherShader.uniforms.uRadius.value === 2.0, '近场半径 2m 起始带');

console.log(`ssgi-system: ${n} passed, 0 failed`);
