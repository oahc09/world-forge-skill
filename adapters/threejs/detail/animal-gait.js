// detail/animal-gait @bound 动物步态:相位表/占空比/落足序/躯干起伏
// 病灶:四腿同相蹦跳/滑步。步态是相位表不是正弦乱摆。
// 相位:各腿摆动起始相位[LF,RF,LH,RH];占空比=着地时间占比
export const GAITS={
  walk:{phase:[0,.5,.25,.75],duty:.65,bob:.01},
  trot:{phase:[0,.5,.5,0],duty:.5,bob:.02},
  gallop:{phase:[0,.12,.55,.67],duty:.3,bob:.05},
  bound:{phase:[0,.05,.5,.55],duty:.35,bob:.06}};
// 命名空间别名(spec/astra-gallery-mechanisms.md §15.1 裁决,2026-12-19 第2轮D组落地):
// 本件 walk/trot 是四足相位表(duty .65/.50),与 leg-locomotion 二足
// LEG_PHASES.walk/trot(duty .62/.40)同名不同值,不统一数值。跨件引用一律
// 带前缀 quad.walk/quad.trot/quad.gallop/quad.bound(二足/六足执行层为 leg.*);
// 裸键保留兼容旧调用(同对象引用,非副本),新代码与文档/declare 中裸写
// walk/trot 视为未声明腿数。footfalls/bodyBob/neckPhase 两套键名都收。
for(const k of Object.keys(GAITS))GAITS['quad.'+k]=GAITS[k];
// 落足事件表:相位区间[着地,离地],供接触帧审计(R14)
export function footfalls(gait){const g=GAITS[gait];if(!g)return{verdict:'UNKNOWN'};
  return['LF','RF','LH','RH'].map((leg,i)=>({leg,down:g.phase[i],up:+((g.phase[i]+g.duty)%1).toFixed(2)}));}
// 滑步检查:着地期足端相对地面速度应~0;足速与体速差>10%=滑冰
export function slipCheck(footSpeed,bodySpeed){const r=Math.abs(footSpeed-bodySpeed)/Math.max(bodySpeed,.01);
  return{slipRatio:+r.toFixed(3),verdict:r<=.1?'GRIP':'SKATING'};}
// 躯干起伏:每步周期bob次数 walk/trot=2,gallop/bound=1;幅值相对肩高
// (旧版按裸名判 gallop/bound,传 quad.gallop 会误判 2 次/周期——改按去前缀名判;
// 未知步态旧版 TypeError 读 undefined.bob,改明确抛错)
export function bodyBob(gait,phase,shoulderH){const g=GAITS[gait];
  if(!g)throw new Error('bodyBob unknown gait: '+gait+'(用 quad.walk/trot/gallop/bound)');
  const bare=String(gait).replace(/^quad\./,'');
  const n=bare==='gallop'||bare==='bound'?1:2;
  return +(Math.sin(phase*6.283*n)*g.bob*shoulderH).toFixed(4);}
// 头颈:行走点头与前肢反相,奔跑伸缩;静止全僵=标本
export function neckPhase(gait,phase){
  if(!GAITS[gait])throw new Error('neckPhase unknown gait: '+gait+'(用 quad.walk/trot/gallop/bound)');
  return +Math.sin(phase*6.283+3.1416).toFixed(3);}
