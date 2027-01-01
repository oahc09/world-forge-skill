import { sampleDynamics } from '../../adapters/threejs/detail/motion-factory.js';
import { compileSceneIR, updateAssembly, auditAssembly } from '../../adapters/threejs/detail/assembly-frames.js';
import { createEnvironmentField } from '../../adapters/threejs/systems/environment-field.js';
import { materialResponse } from '../../adapters/threejs/materials/material-router.js';
import { createMotionSampler, windField } from '../../adapters/threejs/systems/motion-system.js';
import {
  buildHabitat, multiSpeciesDistribution, multiSpeciesAudit,
  windVelocityAt, windForceAt,
} from '../../adapters/threejs/detail/distribution-runtime.js';
import {
  envCoupledMaterial, envDirectionalAudit,
  distanceMaterialResponse, distanceResponseAudit,
} from '../../adapters/threejs/detail/material-light-runtime.js';

// Metres, seconds, radians. World up +Y, front +Z. Rotors pivot around local +Z.
// 运行模块接入 (PR #2 修复轮): 石块/草丛的位置、尺度与活力由
// distribution-runtime 的多物种分布决定 (聚集/种间排斥/生长竞争/
// 密度梯度/过渡带), 石块材质由 material-light-runtime 的环境耦合
// (湿/尘/氧化权重) 与距离响应 (法线衰减/粗糙度转移) 决定, 每株
// 草的风响应系数由共享风场在该株位置的采样决定。runtime 选项可
// 逐机制关闭做 bypass 对照, 关闭后产物必须真的变样。
export const study = {
  season: 0, moisture: .68, seed: 41, blades: 9, hubHeight: 2.45, radius: 1.52,
  budget: {primary:1,secondary:1,tertiary:12},
  wind: {dir:[1,.23],baseSpeed:2.8,gustAmp:2.6,wavelength:6,gustSpeed:2.1},
  channels: [{id:'wheel',mass:1.5,damping:1.6},{id:'reed',mass:.14,damping:1,stiffness:6}],
  runtime: {
    distribution: {
      mechanisms: {clustering:true,exclusion:true,competition:true,
        gradient:true,transition:true},
      // 竞争只压尺度不淘汰 (threshold 0): 示例件数账目保持 52+68,
      // 被邻居压制的个体长得小, 这是竞争进入产物的通道。
      species: [
        {id:'pebble',count:52,clusterStrength:.35,clusterCount:6,
          clusterRadius:.55,exclusionRadius:.065,competitionWeight:.35,
          competitionRadius:.45,competitionThreshold:0,
          densityGradient:{direction:[0,1],strength:1.2},
          scaleRange:[.07,.24],vigorRange:[.5,1]},
        {id:'tuft',count:68,clusterStrength:.75,clusterCount:4,
          clusterRadius:.8,exclusionRadius:.065,competitionWeight:.8,
          competitionRadius:.6,competitionThreshold:0,
          transition:{axis:'z',center:.9,width:1.2,densityRatio:.35},
          scaleRange:[.7,1.4],vigorRange:[.4,1]},
      ],
    },
    material: {envCoupling:true,distanceResponse:true,
      camera:[3,3.45,8.5],microFeatureSize:.008},
    wind: {perItem:true,coupling:.9},
  },
};
const TINTS = {
  pebble: [0x767a70,0x686e62,0x82867a,0x5d6258],
  tuft: [0x4f6a30,0x6d8a3a,0x86a04c],
};
const clamp01 = v => Math.min(1, Math.max(0, v));

export function makeStudy(ir = study) {
  const {seed, blades, hubHeight, radius, budget} = ir;
  if (!Number.isInteger(blades) || blades < 3 || blades + 1 > budget.tertiary)
    throw new RangeError('blade count outside budget');
  const runtimeOpts = {
    distribution: {...study.runtime.distribution, ...ir.runtime?.distribution,
      mechanisms: {...study.runtime.distribution.mechanisms,
        ...ir.runtime?.distribution?.mechanisms}},
    material: {...study.runtime.material, ...ir.runtime?.material},
    wind: {...study.runtime.wind, ...ir.runtime?.wind},
  };
  const h = hubHeight - .15;
  const parts = [
    {id:'post',size:[.16, h, .16],position:[0,h/2,0]},
    {id:'hub',parentId:'post',at:'+Y',anchor:'-Y',size:[.30,.30,.54]},
    {id:'wheel',parentId:'hub',at:'+Z',anchor:'-Z',size:[.36,.36,.16]},
  ];
  for(let j=0;j<blades;j++) parts.push({
    id:'blade'+j,parentId:'wheel',at:'center',anchor:'-Y',
    size:[.45,radius,.065],angle:2*Math.PI*j/blades,
  });
  const {ir:sceneIR,assembly}=compileSceneIR({
    seed, budget, structure:parts,
    materials:{grass:{dry:0xe6a44b, fresh:0x629039}},
    motion:{clock:'renderAt',channels:ir.channels},
    environment:{wind:ir.wind??study.wind,season:ir.season??0,moisture:ir.moisture??.68},
    diagnostics:{targets:['wheel','blade0']},
  });
  if (!auditAssembly(assembly).ok) throw new Error('assembly constraints failed');
  const field = createEnvironmentField({seed,waterLevel:-.12,distWaterFn:(x,z)=>2.1-z+.23*x});

  // --- distribution-runtime: 多物种分布决定位置/尺度/活力 ---
  const region = {minX:-4,maxX:4,minZ:-2.4,maxZ:2.1};
  const distribution = multiSpeciesDistribution({
    seed, region,
    species: runtimeOpts.distribution.species,
    mechanisms: runtimeOpts.distribution.mechanisms,
  });
  const distributionAudit = multiSpeciesAudit(distribution,
    {expectClustered: runtimeOpts.distribution.mechanisms.clustering});
  // 风车基座占地: 分布核没有挖洞参数, 落进基座半径的个体沿径向
  // 推到基座外缘 (确定性, 件数不变), 推移数记进诊断不藏账。
  let footprintRelocated = 0;
  const placed = distribution.instances.map(p => {
    const r = Math.hypot(p.x, p.z);
    if (r >= 1.1) return p;
    footprintRelocated++;
    const a = r > 1e-9 ? Math.atan2(p.z, p.x) : p.orientation;
    const rr = 1.14 + (p.orientation % 1) * .08;
    return {...p, x: Math.cos(a) * rr, z: Math.sin(a) * rr};
  });
  let finalMinPairDistance = Infinity;
  for (let i = 0; i < placed.length; i++)
    for (let j = i + 1; j < placed.length; j++)
      finalMinPairDistance = Math.min(finalMinPairDistance,
        Math.hypot(placed[i].x - placed[j].x, placed[i].z - placed[j].z));

  const {season,moisture}=sceneIR.environment;
  const wind = {...sceneIR.environment.wind, seed};
  const near = buildHabitat({seed,season,moisture,bounds:[-4,4,-2.4,2.1],
    sites:placed.filter(p=>p.species==='tuft')});
  // Behind the specimen the dunes rise out of the flat sandy apron.
  const heightAt = (x,z) => {
    const d = Math.max(0,-z-2.4);
    return (1-Math.exp(-d*.32))*(.67+.38*Math.sin(x*.58+z*.46)+.24*Math.cos(x*.95-z*.76));
  };
  const far = buildHabitat({seed:seed+7,season,moisture,heightAt,
    bounds:[-12,8,-11,-2.5],count:360,rain:moisture*.5});
  const habitat = {near:near.plants,far:far.plants,heightAt};
  const cam = runtimeOpts.material.camera;
  const items = placed.map((p, index) => {
    const s = field.sample(p.x, p.z);
    const tint = TINTS[p.species][index % TINTS[p.species].length];
    // --- distribution-runtime 风场: 每株在自身位置采样共享风场,
    // 风速转成该株的摆动响应系数, scene.js 按株乘到弯曲角上。 ---
    const windVel = runtimeOpts.wind.perItem
      ? windVelocityAt(p.x, p.z, 0, wind) : [0, 0, 0];
    const windSpeed = Math.hypot(windVel[0], windVel[2]);
    const item = {
      id: p.id, kind: p.species, species: p.species,
      x: p.x, z: p.z, y: s.height, rot: p.orientation,
      scale: p.scale, tint, geometry: p.species === 'pebble' ? 'rock' : 'tuft',
      vigor: p.vigor, growth: p.growth, pressure: p.pressure,
      wetness: s.wetness, moisture: s.moisture, distWater: s.distWater,
      windSpeed,
      windResponse: p.species === 'tuft'
        ? Math.min(1.25, Math.max(.55, .45 + windSpeed / 7)) : 0,
      response: null,
    };
    if (p.species !== 'pebble') return item;
    // --- material-light-runtime: 环境耦合 + 距离响应决定石块材质。
    // 基底响应来自 material-router 的湿度曲线; 环境耦合按该石的
    // 湿度/朝向/凹凸再调粗糙度与 albedo 倍率; 距离响应按相机到
    // 该石的距离衰减法线强度并把微观方差转进粗糙度。scene.js
    // 直接消费 response.roughness/albedoScale/clearcoat 渲染。 ---
    const base = materialResponse('stone', {wetness: s.wetness});
    const env = envCoupledMaterial({
      base: {albedo: [.30,.29,.26], roughness: base.roughness, metalness: 0},
      point: {normal: [.55,.65,.52],
        height01: .25 + .35 * (1 - s.wetness),
        curvature: -.35, occlusion: .3},
      fields: {wetness: s.wetness, dustSource: .75, exposure: .75},
      enabled: runtimeOpts.material.envCoupling,
    });
    const distance = Math.hypot(p.x - cam[0], cam[1], p.z - cam[2]);
    const distResp = distanceMaterialResponse({
      distance, microFeatureSize: runtimeOpts.material.microFeatureSize,
      baseRoughness: env.roughness, normalStrength: 1,
      enabled: runtimeOpts.material.distanceResponse,
    });
    const meanMultiplier = env.albedoMultiplier
      .reduce((a, v) => a + v, 0) / 3;
    item.response = {
      ...base,
      roughness: distResp.effectiveRoughness,
      normalScale: base.normalScale * distResp.effectiveNormalStrength,
      albedoScale: Math.min(1.35, Math.max(.35,
        base.albedoScale * meanMultiplier)),
      envWeights: env.weights, envCoverage: env.coverage,
      envRoughness: env.roughness,
      distance, distanceFade: distResp.fade,
      sampling: distResp.sampling,
    };
    return item;
  });

  // 材质机制审计: 方向性探针 (朝上干燥 vs 低凹湿润) 与多距离
  // 采样, 用的是本场景同一套基底参数, 关机制时审计必须判负。
  const auditBase = {albedo: [.30,.29,.26], roughness: .8, metalness: 0};
  const envAudit = envDirectionalAudit({
    upDry: envCoupledMaterial({base: auditBase,
      point: {normal: [0,1,0], height01: .9, curvature: .2, occlusion: .05},
      fields: {wetness: .1, dustSource: 1, exposure: .9},
      enabled: runtimeOpts.material.envCoupling}),
    lowConcaveWet: envCoupledMaterial({base: auditBase,
      point: {normal: [.3,.4,.2], height01: .1, curvature: -.6, occlusion: .5},
      fields: {wetness: .95, dustSource: .4, exposure: .2},
      enabled: runtimeOpts.material.envCoupling}),
  });
  const distanceAudit = distanceResponseAudit(
    [2, 5, 9, 18, 30].map(distance => distanceMaterialResponse({
      distance, microFeatureSize: runtimeOpts.material.microFeatureSize,
      baseRoughness: .7, normalStrength: 1,
      enabled: runtimeOpts.material.distanceResponse})));
  const pebbles = items.filter(p => p.kind === 'pebble');
  const mean = xs => xs.reduce((a, v) => a + v, 0) / xs.length;

  // --- 风场依附载荷: 草丛质心处的风力经 windForceAt 转成 reed
  // 通道载荷, 与风轮共享同一风场但采样点/耦合不同。 ---
  const tufts = items.filter(p => p.kind === 'tuft');
  const centroid = [mean(tufts.map(p => p.x)), .3, mean(tufts.map(p => p.z))];
  const reedForceAt = windForceAt(
    {coupling: runtimeOpts.wind.coupling, windOpts: wind});
  const sample = createMotionSampler(sceneIR.motion.channels, t => {
    const flow = windField(0, 0, t, wind);
    const reedForce = reedForceAt(centroid, t, {mass: .14});
    return {wheel: -.56 * flow.x, reed: 2.2 * reedForce[0]};
  });
  function at(t) {
    const state = sample(t);
    const plan = updateAssembly(assembly,[{id:'wheel',angle:state.channels.wheel.position}]);
    const dynamics=sampleDynamics({seed,time:t,wind:(wind.baseSpeed??study.wind.baseSpeed)/2.8,period:30});
    return {...state, dynamics, plan, audit: auditAssembly(plan),
      runtime: {wind: {
        centroid: [...centroid],
        velocity: windVelocityAt(centroid[0], centroid[2], t, wind),
        reedForce: reedForceAt(centroid, t, {mass: .14}),
      }}};
  }
  const diagnostics = runtimeOpts.distribution.species.map(sp => ({
    kind: sp.id, stream: 'distribution/' + sp.id,
    requested: sp.count,
    placed: items.filter(p => p.kind === sp.id).length,
    shortfall: sp.count - items.filter(p => p.kind === sp.id).length,
    attempts: distribution.attempts,
    rejected: {culled: distribution.culled
      .filter(p => p.species === sp.id).length},
  }));
  const runtime = {
    distribution: {
      mechanism: 'multiSpeciesDistribution',
      mechanisms: distribution.mechanisms,
      species: distribution.species.map(s => s.id),
      requested: distribution.requested,
      survivors: distribution.instances.length,
      culled: distribution.culled.length,
      attempts: distribution.attempts,
      footprintRelocated, finalMinPairDistance,
      audit: distributionAudit,
    },
    material: {
      mechanisms: ['envCoupledMaterial', 'distanceMaterialResponse'],
      envCoupling: runtimeOpts.material.envCoupling,
      distanceResponse: runtimeOpts.material.distanceResponse,
      camera: [...cam],
      microFeatureSize: runtimeOpts.material.microFeatureSize,
      envAudit, distanceAudit,
      meanPebbleRoughness: mean(pebbles.map(p => p.response.roughness)),
      meanEnvCoverage: mean(pebbles.map(p => p.response.envCoverage)),
      meanDistanceFade: mean(pebbles.map(p => p.response.distanceFade)),
    },
    wind: {
      mechanisms: ['windVelocityAt', 'windForceAt'],
      perItem: runtimeOpts.wind.perItem,
      coupling: runtimeOpts.wind.coupling,
      centroid: [...centroid],
      meanTuftWindResponse: mean(tufts.map(p => p.windResponse)),
    },
  };
  return {items, diagnostics, at, runtime, sceneIR, habitat};
}
