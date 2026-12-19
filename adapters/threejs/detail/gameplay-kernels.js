// detail/gameplay-kernels @approx 玩法数值纯函数核:软装甲/双环充能/时机条/稀有度门/AoE预警/拖太阳阴影可走/输入位掩码
// 规格 spec/astra-gallery-mechanisms.md §9;约定:状态(pool/charge/指针)由调用方持有,本件全是(状态,输入,dt)→新状态。
// 纪律:数值皆起始带(行内注量级理由);零依赖可 node 单测;未实渲验证。

const clamp01=v=>v<0?0:v>1?1:v;
const isFin=v=>Number.isFinite(v);

// ---------- Boss 反爆发软装甲(#72) ----------
// 爆发只吃固定比例进池,池空才全额;慢于回充的持续火力不受甲:
// 回充定标即「免伤启动阈值」,dmg≤regenPerSec*dt 的 tick 直接穿过(反秒杀不惩罚正常输出)。
export function softArmor(dmg,pool,{poolMax=100,burstShare=.4,regenPerSec=5}={},dt){
  if(!(dmg>=0)||!isFin(dmg))throw new Error('softArmor dmg>=0');
  if(!(pool>=0)||!isFin(pool))throw new Error('softArmor pool>=0');
  if(!(dt>=0)||!isFin(dt))throw new Error('softArmor dt>=0');
  if(!(burstShare>=0&&burstShare<=1)||!(poolMax>0)||!(regenPerSec>=0))
    throw new Error('softArmor cfg');
  // 吸收=池内余额 与 爆发份额×(超出回充的部分) 取小;池空→absorb 0→全额
  const absorb=Math.min(pool,burstShare*Math.max(0,dmg-regenPerSec*dt));
  return{taken:dmg-absorb,
    pool:Math.min(poolMax,pool-absorb+regenPerSec*dt)};
}

// ---------- 双环同亮充能(#89:纯几何造「守在一起」的合作张力) ----------
// 双方同时在环内才充,不同步快速衰减;rate=1(秒级停顿充满,协作可感),
// decay=3>rate(离开掉得比充得快,才逼两人同进同出)。
export function holdCharge(charge,bothInside,dt,{rate=1,decay=3}={}){
  if(!isFin(charge)||!(dt>=0))throw new Error('holdCharge charge/dt');
  if(!(rate>0)||!(decay>0))throw new Error('holdCharge rate/decay>0');
  return clamp01(charge+(bothInside?rate:-decay)*dt);
}

// ---------- 时机条(来回弹跳指针+毫秒误差评级;规格 §9) ----------
// 指针 0→1→0 来回弹,半程=period(一个 period 走单程);同 t 同值(确定性)。
export function timingMeter(t,{period=1}={}){
  if(!(period>0))throw new Error('timingMeter period>0');
  const u=((t/period)%2+2)%2;
  return u<1?u:2-u;
}
// 指针速度=1 格/period → 弧度距×period×1000=毫秒;+为迟到。
// 起始带:perfect ±50ms(≈3 帧@60fps)、good ±150ms、其余 off。
export function meterError(pos,target,{period=1}={}){
  if(!(period>0)||!isFin(pos)||!isFin(target))throw new Error('meterError args');
  const errorMs=(pos-target)*period*1000,a=Math.abs(errorMs);
  return{errorMs,grade:a<=50?'perfect':a<=150?'good':'off'};
}

// ---------- 稀有度门(#46:浪相位×潮内进度,时间结构即难度曲线) ----------
// wavePhase∈[0,1](0/1 为平潮转向点,自动回绕),tideProgress∈[0,1];
// 默认表=起始带:后半潮才出 uncommon/rare,平潮(相位两端 6%)才出 mythic。
// 表按稀有到普通排序,首个满足条件者胜;缺省行兜底 common。
const DEFAULT_RARITY=[
  {tier:'mythic',phase:[[0,.06],[.94,1]],tide:[.85,1]},
  {tier:'rare',phase:[.6,1],tide:[.5,1]},
  {tier:'uncommon',tide:[.5,1]},
  {tier:'common'},
];
const bandHit=(v,band)=>v>=band[0]&&v<=band[1]
  ||(band[0]>band[1]&&(v>=band[0]||v<=band[1])); // lo>hi 视为跨环接缝带
export function rarityGate(wavePhase,tideProgress,table=DEFAULT_RARITY){
  if(!Array.isArray(table))throw new Error('rarityGate table');
  const p=((wavePhase%1)+1)%1,t=clamp01(tideProgress);
  for(const row of table){
    if(!row||typeof row.tier!=='string')throw new Error('rarityGate row.tier');
    // phase 兼容单带 [lo,hi] 与多带 [[..],[..]](平潮在相位两端,需两条带)
    const bands=Array.isArray(row.phase)&&Array.isArray(row.phase[0])?row.phase
      :row.phase?[row.phase]:null;
    if(bands&&!bands.some(b=>bandHit(p,b)))continue;
    if(row.tide&&!bandHit(t,row.tide))continue;
    return row.tier; }
  return 'common';
}

// ---------- 地面 AoE 预警(#13:圈闭合进度+紧迫度,单调) ----------
// fill=整段预警期闭合;urgency 只在最后 urgentAt 秒升满(0.6s 起始带≈反应窗)。
export function aoeTelegraph(r,tLeft,{total=1.5,urgentAt=.6}={}){
  if(!(r>0)||!isFin(tLeft))throw new Error('aoeTelegraph r/tLeft');
  if(!(total>0)||!(urgentAt>0))throw new Error('aoeTelegraph total/urgentAt>0');
  return{r,fill:clamp01(1-tLeft/total),urgency:clamp01(1-tLeft/urgentAt)};
}

// ---------- 拖太阳→阴影即可走区(#67:全局光参数反转为解谜约束) ----------
// 盒顶角沿「背日方向」平移 h·cot(elevation) 投到地面,8 点取凸包=阴影多边形。
// azimuth 为太阳方位角(rad),elevation 为地平高度角(rad),天顶 cot→0 阴影≈footprint。
function convexHull(pts){
  const p=pts.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const cross=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
  const lo=[],hi=[];
  for(const q of p){while(lo.length>=2&&cross(lo[lo.length-2],lo[lo.length-1],q)<=0)lo.pop();lo.push(q);}
  for(let i=p.length-1;i>=0;i--){const q=p[i];
    while(hi.length>=2&&cross(hi[hi.length-2],hi[hi.length-1],q)<=0)hi.pop();hi.push(q);}
  lo.pop();hi.pop();
  return lo.concat(hi);
}
export function sunShadowPolygons(boxes,{azimuth=0,elevation=Math.PI/4}={}){
  if(!Array.isArray(boxes))throw new Error('sunShadowPolygons boxes');
  if(!(elevation>0&&elevation<=Math.PI/2))throw new Error('sunShadowPolygons elevation∈(0,π/2]');
  const k=Math.cos(elevation)/Math.sin(elevation);
  const ox=-k*Math.sin(azimuth),oz=-k*Math.cos(azimuth); // 影子沿背日方向
  return boxes.map(b=>{
    if(!(b.w>0&&b.d>0&&b.h>0))throw new Error('sunShadowPolygons box w/d/h>0');
    const x0=b.x-b.w/2,x1=b.x+b.w/2,z0=b.z-b.d/2,z1=b.z+b.d/2;
    const pts=[[x0,z0],[x1,z0],[x1,z1],[x0,z1]];
    const nBase=pts.length; // 先取基角数再追加投影角,避免边遍历边增长
    for(let i=0;i<nBase;i++){const[px,pz]=pts[i];pts.push([px+b.h*ox,pz+b.h*oz]);}
    return convexHull(pts); });
}
// even-odd 射线法,任一多边形内即 true(并集)
export function inShadow(point,polys){
  for(const poly of polys){
    let inside=false;
    for(let i=0,j=poly.length-1;i<poly.length;j=i++){
      const xi=poly[i][0],zi=poly[i][1],xj=poly[j][0],zj=poly[j][1];
      if((zi>point.z)!==(zj>point.z)&&point.x<(xj-xi)*(point.z-zi)/(zj-zi)+xi)inside=!inside; }
    if(inside)return true; }
  return false;
}
// 可走=点落在任一阴影内(猫要沿影走);组合入口
export function sunShadowWalkable(boxes,point,sun){
  return inShadow(point,sunShadowPolygons(boxes,sun));
}

// ---------- 输入位掩码(#82:布尔输入→整数,确定性重演/快照同步用) ----------
// 位序=keys 序;31 位上限避免符号位歧义。
export function packInputMask(input,keys){
  if(!Array.isArray(keys)||keys.length<1||keys.length>31)throw new Error('packInputMask keys 1..31');
  let mask=0;
  for(let i=0;i<keys.length;i++)if(input&&input[keys[i]])mask|=1<<i;
  return mask;
}
export function unpackInputMask(mask,keys){
  if(!Array.isArray(keys)||keys.length<1||keys.length>31)throw new Error('unpackInputMask keys 1..31');
  const out={};
  for(let i=0;i<keys.length;i++)out[keys[i]]=!!((mask>>>i)&1);
  return out;
}
