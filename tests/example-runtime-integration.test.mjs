// 示例运行模块接入单测: field-study 真调用 distribution-runtime
// 多物种分布/风场与 material-light-runtime 环境耦合/距离响应,
// stone-study 真调用 structure-runtime 多尺度/交界。断言分三类:
// 诊断字段存在且数值合理、关机制/改参数时产物真的变化 (bypass
// 对照)、既有返回形状兼容。机械断言只证机制进入产物, 不证画面。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeStudy, study } from '../examples/field-study/model.js';
import { sceneIR, makeStoneStudyIR }
  from '../examples/stone-study/scene-ir.js';

const mean = xs => xs.reduce((a, v) => a + v, 0) / xs.length;

test('field-study 既有形状兼容: items/diagnostics/at 不删且可跑', () => {
  const s = makeStudy();
  assert.equal(s.items.length, 120);
  assert.ok(Array.isArray(s.diagnostics));
  assert.ok(s.diagnostics.every(d => d.shortfall === 0));
  assert.equal(s.items.filter(p => p.kind === 'pebble').length, 52);
  assert.equal(s.items.filter(p => p.kind === 'tuft').length, 68);
  for (const p of s.items) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z)
      && Number.isFinite(p.y) && Number.isFinite(p.scale)
      && Number.isFinite(p.rot) && Number.isInteger(p.tint));
  }
  const start = s.at(0), moved = s.at(2);
  assert.ok(moved.channels.reed.position > 0);
  assert.ok(moved.channels.wheel.position < 0);
  assert.ok(moved.audit.ok);
  assert.ok(start.plan.nodes.length > 0);
  // 基座占地留空仍成立
  assert.ok(s.items.every(p => Math.hypot(p.x, p.z) >= 1.1));
});

test('field-study 分布诊断: 多物种审计通过且数值合理', () => {
  const {runtime} = makeStudy();
  const d = runtime.distribution;
  assert.equal(d.mechanism, 'multiSpeciesDistribution');
  assert.deepEqual(d.species, ['pebble', 'tuft']);
  assert.equal(d.requested, 120);
  assert.equal(d.survivors + d.culled, d.requested);
  assert.equal(d.audit.pass, true, JSON.stringify(d.audit.issues));
  assert.equal(d.audit.exclusionViolations, 0);
  assert.ok(d.audit.meanSpeciesClusterIndex > 1.05,
    '逐物种聚集指数应 >1.05, 实测 ' + d.audit.meanSpeciesClusterIndex);
  assert.ok(d.finalMinPairDistance > 0.08);
  assert.ok(d.footprintRelocated > 0, '基座推移账目应如实记录');
});

test('field-study 材质诊断: 环境耦合与距离响应审计通过', () => {
  const s = makeStudy();
  const m = s.runtime.material;
  assert.deepEqual(m.mechanisms,
    ['envCoupledMaterial', 'distanceMaterialResponse']);
  assert.equal(m.envAudit.pass, true, JSON.stringify(m.envAudit.issues));
  assert.equal(m.distanceAudit.pass, true,
    JSON.stringify(m.distanceAudit.issues));
  assert.ok(m.meanEnvCoverage > 0.3 && m.meanEnvCoverage <= 0.85);
  assert.ok(m.meanDistanceFade > 0 && m.meanDistanceFade < 1);
  assert.ok(m.meanPebbleRoughness > 0 && m.meanPebbleRoughness <= 1);
  const pebbles = s.items.filter(p => p.kind === 'pebble');
  for (const p of pebbles) {
    assert.ok(p.response.envWeights, '每块石应带环境权重');
    const w = p.response.envWeights;
    const sum = Object.values(w).reduce((a, v) => a + v, 0);
    assert.ok(Math.abs(sum - 1) < 1e-6, '环境权重守恒');
    assert.ok(p.response.distanceFade > 0 && p.response.distanceFade <= 1);
  }
  // 湿石比干石光滑 (环境耦合+湿度曲线共同进入粗糙度)
  const sorted = [...pebbles].sort((a, b) => a.wetness - b.wetness);
  assert.ok(sorted[0].response.roughness
    > sorted.at(-1).response.roughness);
});

test('field-study 风场诊断: 每株风响应有差异且进入运动状态', () => {
  const s = makeStudy();
  const tufts = s.items.filter(p => p.kind === 'tuft');
  const responses = tufts.map(p => p.windResponse);
  assert.ok(Math.max(...responses) - Math.min(...responses) > 0.05,
    '逐株风响应应有可见差异');
  assert.ok(s.runtime.wind.meanTuftWindResponse > 0.8);
  const at2 = s.at(2);
  assert.ok(Number.isFinite(at2.runtime.wind.reedForce[0]));
  assert.ok(Math.abs(at2.runtime.wind.velocity[0]) > 0.5);
});

test('field-study bypass: 关分布机制后位置与尺度真的变样', () => {
  const on = makeStudy();
  const off = makeStudy({...study, runtime: {distribution: {
    mechanisms: {clustering: false, competition: false,
      gradient: false, transition: false}}}});
  const displacement = mean(on.items.map((p, i) =>
    Math.hypot(p.x - off.items[i].x, p.z - off.items[i].z)));
  assert.ok(displacement > 0.5,
    '关机制后平均位移应 >0.5m, 实测 ' + displacement);
  const scaleDiff = mean(on.items.map((p, i) =>
    Math.abs(p.scale - off.items[i].scale)));
  assert.ok(scaleDiff > 0.02,
    '竞争关闭后尺度应变化, 实测平均差 ' + scaleDiff);
});

test('field-study bypass: 关材质机制后粗糙度变样且审计判负', () => {
  const on = makeStudy();
  const off = makeStudy({...study, runtime: {material: {
    envCoupling: false, distanceResponse: false}}});
  assert.ok(Math.abs(on.runtime.material.meanPebbleRoughness
    - off.runtime.material.meanPebbleRoughness) > 0.05);
  assert.equal(off.runtime.material.meanEnvCoverage, 0);
  assert.equal(off.runtime.material.meanDistanceFade, 1);
  assert.equal(off.runtime.material.envAudit.pass, false);
  assert.equal(off.runtime.material.distanceAudit.pass, false);
  // 改相机距离也应改变距离响应产物
  const near = makeStudy({...study, runtime: {material: {
    camera: [1, 1.2, 2.5]}}});
  assert.ok(near.runtime.material.meanDistanceFade
    > on.runtime.material.meanDistanceFade);
});

test('stone-study 既有形状兼容且结构诊断合理', () => {
  assert.equal(sceneIR.subject.id, 'stone-specimen');
  assert.equal(sceneIR.subject.shape.kind, 'boulder');
  assert.deepEqual(sceneIR.subject.shape.size, [2.45, 1.3, 1.6]);
  assert.ok(sceneIR.camera && sceneIR.lights && sceneIR.ground);
  const st = sceneIR.runtime.structure;
  assert.deepEqual(st.mechanisms,
    ['generateMultiScaleFeatures', 'resolveJunction']);
  assert.equal(st.audit.pass, true, JSON.stringify(st.audit.issues));
  assert.equal(st.junction.audit.pass, true);
  assert.deepEqual(st.counts.emitted,
    {primary: 1, secondary: 8, micro: 48});
  // 派生参数落在石体过程量合法域且接近原手写值
  const shape = sceneIR.subject.shape;
  assert.ok(shape.weathering > 0.15 && shape.weathering < 0.5);
  assert.ok(shape.transport > 0.1 && shape.transport < 0.5);
  assert.ok(shape.layerThickness > 0.3 && shape.layerThickness < 0.9);
  assert.equal(shape.lod, 'near');
  // 交界求解给出真实嵌入量与倒角, 不是摆设
  assert.ok(sceneIR.subject.groundEmbed > 0.02
    && sceneIR.subject.groundEmbed < 0.1);
  assert.ok(sceneIR.subject.bevelRadius > 0);
  assert.equal(st.junction.gap.after, 0);
  assert.ok(st.junction.contact.area > 1);
});

test('stone-study bypass: 关交界修复/改距离/改种子产物真的变化', () => {
  const off = makeStoneStudyIR({junctionRepair: false});
  assert.equal(off.subject.groundEmbed, 0);
  assert.ok(sceneIR.subject.groundEmbed > off.subject.groundEmbed);
  const far = makeStoneStudyIR({viewDistance: 24});
  assert.ok(far.runtime.structure.counts.emitted.micro
    < sceneIR.runtime.structure.counts.emitted.micro);
  assert.equal(far.subject.shape.lod, 'far');
  assert.ok(Math.abs(far.subject.shape.weathering
    - sceneIR.subject.shape.weathering) > 0.01);
  const farNoAdapt = makeStoneStudyIR(
    {viewDistance: 24, distanceAdapt: false});
  assert.equal(farNoAdapt.runtime.structure.counts.emitted.micro, 48);
  const otherSeed = makeStoneStudyIR({shape: {seed: 99}});
  assert.ok(Math.abs(otherSeed.subject.shape.layerThickness
    - sceneIR.subject.shape.layerThickness) > 0.005);
  const thickerWall = makeStoneStudyIR({wallThickness: 0.4});
  assert.ok(thickerWall.subject.groundEmbed
    > sceneIR.subject.groundEmbed);
});

test('场景 IR 统一版本，变季不挪根，风场可回放', () => {
  const summer=makeStudy(), winter=makeStudy({...study,season:.5});
  assert.equal(summer.sceneIR.schemaVersion,1);
  assert.equal(sceneIR.schemaVersion,summer.sceneIR.schemaVersion);
  const roots=s=>s.habitat.far.map(p=>[p.id,p.x,p.y,p.z]);
  assert.deepEqual(roots(summer),roots(winter));
  assert.ok(summer.habitat.far.some((p,i)=>p.slope>0 && p.green>winter.habitat.far[i].green));
  assert.deepEqual(summer.habitat.near.map(p=>p.id),summer.items.filter(p=>p.kind==='tuft').map(p=>p.id));
  const t=summer.at(2).dynamics;
  assert.notEqual(summer.at(4).dynamics.bend,t.bend);
  assert.deepEqual(summer.at(2).dynamics,t);
});
