// detail/flight-dynamics @approx PARTIAL 来源2026-12-19 felixpy/vitrine(MIT)飞行辅助机制评估原创实现(spec/vitrine-mechanisms.md)
// 飞行辅助纯核:协调转弯/滚转限幅与阻尼/短按authority/襟翼包线/载荷因子。game-assist非气动仿真。
export const G=9.80665;
export function coordinatedTurnRate(bankRad,speed){
  if(!(speed>0))throw new Error('speed');return G*Math.tan(bankRad)/speed;}
export function loadFactor(bankRad){return 1/Math.cos(bankRad);}
// 滚转一步:目标坡度由输入生成,速率/加速度双限幅,反向输入即时制动
export function rollStep(state,input,dt,{maxBank=1.0,maxRate=1.6,maxAccel=4}={}){
  const target=Math.max(-1,Math.min(1,input))*maxBank;
  let rate=state.rollRate;
  const desired=(target-state.bank)*2.2; // 阻尼项:稳态坡度副翼回中
  const dv=Math.max(-maxAccel*dt,Math.min(maxAccel*dt,desired-rate));
  rate=Math.max(-maxRate,Math.min(maxRate,rate+dv));
  if(Math.sign(input)!==0&&Math.sign(input)!==Math.sign(rate)&&Math.abs(state.bank)<0.05)rate*=0.25; // 反向制动
  return {bank:state.bank+rate*dt,rollRate:rate};}
// 短按authority ramp:按住越久权限越大,松开回落;防点按翻滚
export function authorityRamp(heldSeconds,{rampTime=0.45,minAuthority=0.25}={}){
  const t=Math.min(1,Math.max(0,heldSeconds/rampTime));
  return minAuthority+(1-minAuthority)*t*t*(3-2*t);}
// 襟翼速度包线:每档襟翼有速度上限,超速钳制并报告
export function flapEnvelope(flap,speed,limits=[120,80,55,38]){
  const lim=limits[Math.min(flap,limits.length-1)];
  return {ok:speed<=lim,limit:lim,excess:Math.max(0,speed-lim)};}
// 坡度诱导速度惩罚:载荷因子->失速速度上抬
export function stallSpeed(bankRad,baseStall){return baseStall*Math.sqrt(loadFactor(bankRad));}
// 自动驾驶:航向误差->目标坡度(限幅)
export function autopilotBank(headingError,{gain=0.9,maxBank=0.45}={}){
  let e=headingError%(2*Math.PI);
  if(e>Math.PI)e-=2*Math.PI; if(e<-Math.PI)e+=2*Math.PI;
  return Math.max(-maxBank,Math.min(maxBank,e*gain));}
