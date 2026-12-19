// detail/animal-gait @bound 动物步态:相位表/占空比/落足序/躯干起伏
// 病灶:四腿同相蹦跳/滑步。步态是相位表不是正弦乱摆。
// 相位:各腿摆动起始相位[LF,RF,LH,RH];占空比=着地时间占比
export const GAITS={
  walk:{phase:[0,.5,.25,.75],duty:.65,bob:.01},
  trot:{phase:[0,.5,.5,0],duty:.5,bob:.02},
  gallop:{phase:[0,.12,.55,.67],duty:.3,bob:.05},
  bound:{phase:[0,.05,.5,.55],duty:.35,bob:.06}};
// 落足事件表:相位区间[着地,离地],供接触帧审计(R14)
export function footfalls(gait){const g=GAITS[gait];if(!g)return{verdict:'UNKNOWN'};
  return['LF','RF','LH','RH'].map((leg,i)=>({leg,down:g.phase[i],up:+((g.phase[i]+g.duty)%1).toFixed(2)}));}
// 滑步检查:着地期足端相对地面速度应~0;足速与体速差>10%=滑冰
export function slipCheck(footSpeed,bodySpeed){const r=Math.abs(footSpeed-bodySpeed)/Math.max(bodySpeed,.01);
  return{slipRatio:+r.toFixed(3),verdict:r<=.1?'GRIP':'SKATING'};}
// 躯干起伏:每步周期bob次数 walk/trot=2,gallop=1;幅值相对肩高
export function bodyBob(gait,phase,shoulderH){const g=GAITS[gait],n=gait==='gallop'||gait==='bound'?1:2;
  return +(Math.sin(phase*6.283*n)*g.bob*shoulderH).toFixed(4);}
// 头颈:行走点头与前肢反相,奔跑伸缩;静止全僵=标本
export function neckPhase(gait,phase){return +Math.sin(phase*6.283+3.1416).toFixed(3);}
