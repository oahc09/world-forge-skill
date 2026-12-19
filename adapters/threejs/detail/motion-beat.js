// detail/motion-beat @bound 运动节拍:帧表/缓动原语/接触帧/循环接缝/同步误差
// 病灶:动画靠sin乱飘、接触不落地、循环跳变。节拍写帧表,缓动原语越少越好(单一帧时钟)。
// 纯函数,可node单测。时间单位:帧(frame)或秒,表内统一。
const clamp01=v=>Math.min(1,Math.max(0,v));
// 缓动原语集(只此五种,新增加声明):linear/smooth/ easeOut/easeInOut/anticipate(蓄势回抽)
export const EASING={
  linear:t=>t,
  smooth:t=>t*t*(3-2*t),
  easeOut:t=>1-(1-t)**3,
  easeInOut:t=>t<0.5?4*t*t*t:1-((-2*t+2)**3)/2,
  anticipate:t=>t<0.25?-0.08*Math.sin(t/0.25*Math.PI/2):-0.08+1.08*((t-0.25)/0.75)**2*(3-2*(t-0.25)/0.75)};// 回抽后释放
// 帧表求值:keys=[{t,v,ease?}] 分段缓动插值;表外钳制(不外推)
export function trackAt(keys,t){
  if(!keys.length)return 0;
  if(t<=keys[0].t)return keys[0].v;
  const last=keys[keys.length-1];if(t>=last.t)return last.v;
  for(let i=1;i<keys.length;i++){if(t<=keys[i].t){
    const a=keys[i-1],b=keys[i],u=(t-a.t)/Math.max(1e-9,b.t-a.t);
    const e=(EASING[b.ease]||EASING.smooth)(clamp01(u));
    return a.v+(b.v-a.v)*e;}}
  return last.v;}
// 接触帧审计:接触时刻表 vs 实际最低点时刻,误差<=1帧(60fps)才算落地同步
export function contactAudit(planned,actual,{tolFrames=1}={}){
  const errs=planned.map((p,i)=>Math.abs(p-(actual[i]??1e9)));
  const max=Math.max(...errs,0);
  return{errors:errs,maxError:max,verdict:max<=tolFrames?'SYNCED':'FLOATING'};}
// 循环接缝:state(0) vs state(T) 全分量差;取模恒等式不算审计,须实测两端状态
export function loopSeam(state0,stateT,{tol=1e-3}={}){
  const keys=Object.keys(state0);
  const diffs=keys.map(k=>Math.abs(state0[k]-(stateT[k]??NaN)));
  const max=Math.max(...diffs,0);
  return{maxDiff:+max.toFixed(6),verdict:max<=tol?'SEAMLESS':'JUMP'};}
// 节拍密度:事件间隔变异系数;全等间隔=节拍器呆板,全随机=无节拍;靶CV 0.15-0.6
export function beatDensity(events){ // events:时刻数组
  if(events.length<3)return{verdict:'TOO_FEW'};
  const gaps=[];for(let i=1;i<events.length;i++)gaps.push(events[i]-events[i-1]);
  const mean=gaps.reduce((a,b)=>a+b,0)/gaps.length;
  const sd=Math.sqrt(gaps.reduce((a,g)=>a+(g-mean)**2,0)/gaps.length);
  const cv=mean?sd/mean:0;
  return{meanGap:+mean.toFixed(3),cv:+cv.toFixed(3),
    verdict:cv<0.08?'METRONOME':cv>0.8?'CHAOTIC':'OK'};}
// 音画同步:音频事件 vs 视觉事件偏移ms,<=20ms无感,>45ms可察
export function avSync(audioT,visualT){
  const off=Math.abs(audioT-visualT)*1000;
  return{offsetMs:+off.toFixed(1),verdict:off<=20?'SYNCED':off<=45?'MARGINAL':'DESYNC'};}
