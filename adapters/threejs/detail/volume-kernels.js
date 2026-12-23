// detail/volume-kernels @bound PARTIAL
// 体积渲染纯核: 占用空跳/光照步长/段积分/扩散权重/质心虚拟光源/
// 侵蚀保质量/深度上采样/streak/线段剖面/弯曲拖尾。
// 2026-12-22 吸收 kevintngo/vfx-forge (MIT, Kevin Ngo) 机制原创实现,
// 只读未运行。规格 spec/vfx-forge-mechanisms.md。
const fin=(v,n)=>{if(typeof v!=='number'||!Number.isFinite(v))throw new RangeError(`volume-kernels: ${n} finite`);return v;};
const nonNeg=(v,n)=>{fin(v,n);if(v<0)throw new RangeError(`volume-kernels: ${n} >= 0`);return v;};

// 占用空跳: 空块出口距离向上取整到步长格点, 采样相位不漂。
export function occupancySkip(exitDist, step){
  nonNeg(exitDist,'exitDist'); fin(step,'step'); if(step<=0)throw new RangeError('volume-kernels: step>0');
  return Math.ceil(exitDist/step)*step;
}
// 光照步长序列: 指数增长, 总长=range。
export function lightStepLengths(steps, range, growth=1.18){
  if(!Number.isInteger(steps)||steps<=0)throw new RangeError('volume-kernels: steps');
  fin(range,'range'); if(range<=0)throw new RangeError('volume-kernels: range>0'); fin(growth,'growth');
  const raw=Array.from({length:steps},(_,i)=>Math.pow(growth,i));
  const sum=raw.reduce((a,b)=>a+b,0);
  return raw.map(v=>v/sum*range);
}
// 均匀介质段积分: 发射 L, 消光 sigma, 段长 h -> L*(1-exp(-sigma h))/sigma
// 的透射加权形式; sigma=0 退化 L*h。
export function segmentIntegral(L,sigma,h){
  nonNeg(L,'L'); nonNeg(sigma,'sigma'); nonNeg(h,'h');
  if(sigma<1e-12) return L*h;
  return L*(1-Math.exp(-sigma*h))/sigma;
}
// 多尺度扩散权重: offsets 多档, 权重归一和=1。
export function diffusionWeights(offsets=[1,2,3,5]){
  if(!offsets.length)throw new RangeError('volume-kernels: offsets empty');
  const raw=offsets.map(o=>{nonNeg(o,'offset');return 1/(1+o);});
  const s=raw.reduce((a,b)=>a+b,0); return raw.map(v=>v/s);
}
// 块质心虚拟光源: cells [{pos:[x,y,z],energy,color:[r,g,b]}]
// -> 总能量守恒的质心/半径/颜色。
export function centroidLight(cells){
  if(!cells?.length)throw new RangeError('volume-kernels: cells empty');
  let E=0,pos=[0,0,0],col=[0,0,0];
  for(const c of cells){nonNeg(c.energy,'energy');E+=c.energy;
    for(let i=0;i<3;i++){pos[i]+=c.pos[i]*c.energy;col[i]+=c.color[i]*c.energy;}}
  if(E<=0)throw new RangeError('volume-kernels: total energy 0');
  pos=pos.map(v=>v/E); col=col.map(v=>v/E);
  let r2=0; for(const c of cells){const d=c.pos.map((v,i)=>v-pos[i]);
    r2+=c.energy*(d[0]**2+d[1]**2+d[2]**2);}
  return {pos,radius:Math.sqrt(r2/E),color:col,energy:E};
}
// 侵蚀保质量: 密度减侵蚀后再乘补偿, 均值近似不变。
export function erosionCompensate(density, erosion){
  nonNeg(density,'density'); fin(erosion,'erosion');
  if(erosion<0||erosion>1)throw new RangeError('volume-kernels: erosion 0..1');
  return Math.max(0,density-erosion*density)*(1+0.8*erosion);
}
// 深度感知上采样权重: 双线性权重被深度差惩罚, 归一。
export function depthUpsampleWeights(bilinear, depthDiffs, sigma=1){
  if(bilinear.length!==depthDiffs.length||!bilinear.length)throw new RangeError('volume-kernels: length');
  fin(sigma,'sigma'); if(sigma<=0)throw new RangeError('volume-kernels: sigma>0');
  const raw=bilinear.map((w,i)=>{nonNeg(w,'w');fin(depthDiffs[i],'d');
    return w*Math.exp(-((depthDiffs[i]/sigma)**2));});
  const s=raw.reduce((a,b)=>a+b,0); if(s<=0)throw new RangeError('volume-kernels: weights zero');
  return raw.map(v=>v/s);
}
// 横向光晕权重: 13 抽头高斯归一。
export function streakWeights(taps=13, sigma=3){
  if(!Number.isInteger(taps)||taps<=0||taps%2===0)throw new RangeError('volume-kernels: taps odd');
  fin(sigma,'sigma'); if(sigma<=0)throw new RangeError('volume-kernels: sigma>0');
  const c=(taps-1)/2, raw=Array.from({length:taps},(_,i)=>Math.exp(-(((i-c)/sigma)**2)/2));
  const s=raw.reduce((a,b)=>a+b,0); return raw.map(v=>v/s);
}
// 解析线段剖面: erf 高斯核有限长覆盖 + atan 光晕。
const erf=x=>{const s=x<0?-1:1;x=Math.abs(x);
  const t=1/(1+0.3275911*x);
  const y=1-((((1.061405429*t-1.453152027)*t+1.421413741)*t-0.284496736)*t+0.254829592)*t*Math.exp(-x*x);
  return s*y;};
export function segmentProfile(along, perp, len, radius, halo=0){
  [along,perp,len,radius,halo].forEach((v,i)=>fin(v,'arg'+i));
  if(len<0||radius<=0||halo<0)throw new RangeError('volume-kernels: len/radius/halo');
  const core=Math.exp(-(((perp/radius)**2)/2))*
    0.5*(erf((along+len/2)/(radius*Math.SQRT2))-erf((along-len/2)/(radius*Math.SQRT2)))*2;
  const haloTerm=halo>0?halo*(Math.atan((along+len/2)/Math.max(Math.abs(perp),1e-6))
    -Math.atan((along-len/2)/Math.max(Math.abs(perp),1e-6)))/Math.PI
    *Math.exp(-Math.abs(perp)/(radius*4)):0;
  return {core:Math.min(core,1),halo:haloTerm,total:Math.min(core,1)+haloTerm};
}
// 弯曲快门拖尾: 弓高钳制 ±len/2, 能量稀释 2r/(2r+0.6len)。
export function curvedTrail(len, radius, accelPerp, shutter){
  nonNeg(len,'len'); fin(radius,'radius'); if(radius<=0)throw new RangeError('volume-kernels: radius>0');
  fin(accelPerp,'accel'); nonNeg(shutter,'shutter');
  const bowRaw=0.5*accelPerp*shutter*shutter;
  const bow=Math.max(-len/2,Math.min(len/2,bowRaw));
  return {bow, dilution:2*radius/(2*radius+0.6*len)};
}
