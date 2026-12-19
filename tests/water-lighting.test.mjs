// water-system + lighting 升级纯函数核单测(零依赖 node)
import assert from 'node:assert';
import { WATER_F0, SIGMA_PRESETS, fresnelSchlick, beerTransmittance,
  dispersionOmega, waveComponent, gerstnerSumQKA, pathLength, foamStep }
  from '../adapters/threejs/systems/water-system.js';
import { exposureFromEV100, auditLightBudget, candelaFor, lightPreset, makeLightingRig }
  from '../adapters/threejs/systems/lighting.js';

let n = 0; const ok = (c, m) => { assert(c, m); n++; };
// Fresnel: F0≈0.020, 俯视≈F0, 60°≈0.05量级, 掠射→1 单调
ok(Math.abs(WATER_F0 - 0.0204) < 0.001, 'F0');
ok(Math.abs(fresnelSchlick(1) - WATER_F0) < 1e-9, 'fresnel normal');
ok(fresnelSchlick(0.5) > 0.04 && fresnelSchlick(0.5) < 0.07, 'fresnel 60deg');
ok(fresnelSchlick(0.02) > 0.85, 'fresnel grazing');
ok(fresnelSchlick(0.9) < fresnelSchlick(0.5) && fresnelSchlick(0.5) < fresnelSchlick(0.1), 'fresnel monotonic');
// Beer: 红先消失, 路径越长越暗, 0 路径全透
const T = beerTransmittance(SIGMA_PRESETS.clear, 5);
ok(T[0] < T[1] && T[1] < T[2], 'beer red first');
ok(beerTransmittance(SIGMA_PRESETS.clear, 0).every(v => v === 1), 'beer zero');
ok(beerTransmittance(SIGMA_PRESETS.clear, 10)[2] < T[2], 'beer monotonic');
// 色散: 深水长波相速度 > 短波; 浅水 c≈√(gd)
const cLong = dispersionOmega(2 * Math.PI / 20, 50) / (2 * Math.PI / 20);
const cShort = dispersionOmega(2 * Math.PI / 1, 50) / (2 * Math.PI / 1);
ok(cLong > cShort * 2, 'dispersion long faster');
const cShallow = dispersionOmega(2 * Math.PI / 20, 0.5) / (2 * Math.PI / 20);
ok(Math.abs(cShallow - Math.sqrt(9.81 * 0.5)) < 0.35, 'shallow c=sqrt(gd)');
// 波分量: omega 由色散导出, 陡度查, Gerstner 约束
const waves = [waveComponent(6.5, 0.03, 35, 2.6, 0.55),
               waveComponent(2.6, 0.016, 73, 2.6, 0.45),
               waveComponent(1.15, 0.007, -17, 2.6, 0.35)];
ok(waves.every(w => w.steepness <= 0.44), 'steepness cap');
ok(gerstnerSumQKA(waves) <= 1, 'gerstner sumQkA<=1');
ok(waves[0].omega < waves[2].omega, 'omega ordering');
// 路径长度: 斜视 > 竖直深度, 俯视 = 深度
ok(Math.abs(pathLength(2, 1) - 2) < 1e-9, 'path vertical');
ok(pathLength(2, 0.35) > 2.15, 'path oblique longer');
// 泡沫状态: 向稳态 source*tau 收敛, 无源衰减
ok(Math.abs(foamStep(0, 0.2, 3, 30) - 0.6) < 0.01, 'foam steady');
ok(foamStep(1, 0, 2, 2) < 0.4 && foamStep(1, 0, 2, 2) > 0.3, 'foam decay');
// EV: +1EV 减半, 锚点 EV12=1
ok(Math.abs(exposureFromEV100(12) - 1) < 1e-9, 'ev anchor');
ok(Math.abs(exposureFromEV100(13) - 0.5) < 1e-9, 'ev halving');
ok(exposureFromEV100(11.8) > 1.1 && exposureFromEV100(11.8) < 1.2, 'ev reef');
// 光照预算审计
ok(auditLightBudget({ key: 3.1, fill: 0.55, rim: 1.25, ibl: 0.6 }).pass, 'budget pond pass');
ok(!auditLightBudget({ key: 1, fill: 1.2, rim: 0.3, ibl: 0.8 }).pass, 'budget washout fail');
ok(!auditLightBudget({ key: 0, fill: 1 }).pass, 'budget no-key fail');
// 旧 API 不回归
ok(candelaFor(0.5, 5) === 12.5, 'candela');
ok(lightPreset('pondDawn').key.intensity > 0 && lightPreset('underwater').rim.intensity > 0, 'new presets');
// accent 距离标定(AB5): 远距 I=E*d^2 抬升, 近距不低于预设
{
  class V3{constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z}
    set(x,y,z){this.x=x;this.y=y;this.z=z;return this}
    normalize(){const l=Math.hypot(this.x,this.y,this.z)||1;this.x/=l;this.y/=l;this.z/=l;return this}
    multiplyScalar(k){this.x*=k;this.y*=k;this.z*=k;return this}
    add(v){this.x+=v.x;this.y+=v.y;this.z+=v.z;return this}}
  class Light{constructor(c,i){this.color=c;this.intensity=i;this.position=new V3();
    this.target={position:new V3()};this.shadow={camera:{updateProjectionMatrix(){}},mapSize:{set(){}}}}}
  const fakeTHREE={DirectionalLight:Light,HemisphereLight:Light,SpotLight:Light,Vector3:V3};
  const scene={added:[],add(...o){this.added.push(...o)}};
  const far=makeLightingRig(fakeTHREE,scene,'nightCamp',
    {accentFrom:[9,9,14],accentTarget:[0,3.6,0]});
  ok(far.accent.intensity>150,'accent far candela scaled '+far.accent.intensity);
  const near=makeLightingRig(fakeTHREE,scene,'nightCamp',
    {accentFrom:[1,2,3],accentTarget:[0,1,0]});
  ok(near.accent.intensity>=55,'accent near preset floor');
  // 三路强度(2026-12-17 修地板 no-op):默认旧地板不变 /
  // 显式 accentIlluminance 精确 E*d^2 无地板 / accentIntensity 直接覆盖优先
  const dFar=Math.hypot(9,9-3.6,14), dNear=Math.hypot(1,1,3);
  ok(Math.abs(far.accent.intensity-Math.max(55,0.55*dFar*dFar))<1e-9,
    'accent default floor unchanged far');
  ok(near.accent.intensity===55,'accent default floor unchanged near');
  ok(far.accentInfo.source==='default-floor'
    && far.accentInfo.intensity===far.accent.intensity
    && Math.abs(far.accentInfo.dist-dFar)<1e-9,'accentInfo default audit');
  const dim=makeLightingRig(fakeTHREE,scene,'nightCamp',
    {accentFrom:[1,2,3],accentTarget:[0,1,0],accentIlluminance:0.1});
  ok(Math.abs(dim.accent.intensity-0.1*dNear*dNear)<1e-9
    && dim.accent.intensity<55,'accent explicit illuminance below floor exact');
  ok(dim.accentInfo.source==='accentIlluminance'
    && Math.abs(dim.accentInfo.dist-dNear)<1e-9,'accentInfo illuminance audit');
  const off=makeLightingRig(fakeTHREE,scene,'nightCamp',
    {accentFrom:[1,2,3],accentTarget:[0,1,0],accentIlluminance:0});
  ok(off.accent.intensity===0,'accent explicit illuminance zero off');
  const bright=makeLightingRig(fakeTHREE,scene,'nightCamp',
    {accentFrom:[9,9,14],accentTarget:[0,3.6,0],accentIlluminance:2});
  ok(Math.abs(bright.accent.intensity-2*dFar*dFar)<1e-9,
    'accent explicit illuminance exact far');
  const direct=makeLightingRig(fakeTHREE,scene,'nightCamp',
    {accentFrom:[9,9,14],accentTarget:[0,3.6,0],
     accentIlluminance:2,accentIntensity:7});
  ok(direct.accent.intensity===7
    && direct.accentInfo.source==='accentIntensity'
    && direct.accentInfo.intensity===7,'accentIntensity overrides illuminance');
  const directOff=makeLightingRig(fakeTHREE,scene,'nightCamp',
    {accentFrom:[1,2,3],accentTarget:[0,1,0],accentIntensity:0});
  ok(directOff.accent.intensity===0,'accentIntensity zero overrides floor');
  const none=makeLightingRig(fakeTHREE,scene,'nightCamp',{});
  ok(none.accent===null&&none.accentInfo===null,'accentInfo null without accent');
  let threw=false;
  try{makeLightingRig(fakeTHREE,scene,'nightCamp',
    {accentFrom:[1,2,3],accentTarget:[0,1,0],accentIlluminance:-1});}
  catch(e){threw=e instanceof RangeError;}
  ok(threw,'accent negative illuminance rejected');
}
console.log(`water-lighting.test PASS ${n}/${n}`);
