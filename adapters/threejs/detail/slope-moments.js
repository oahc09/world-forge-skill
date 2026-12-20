// detail/slope-moments @approx PARTIAL 来源2026-12-19 felixpy/vitrine(MIT)斜率矩过滤机制评估原创实现(spec/vitrine-mechanisms.md)
// 斜率矩specular filtering纯核:存(sx,sy,sx2,sy2)先成积再建mip,方差->有效粗糙度。与specular-aa分工(彼管导数方差,此管mip矩)。
export function slopeMoments(samples){
  if(!samples.length)throw new Error('empty slope samples');
  let sx=0,sy=0,sx2=0,sy2=0;
  for(const [x,y] of samples){sx+=x;sy+=y;sx2+=x*x;sy2+=y*y;}
  const n=samples.length;return {sx:sx/n,sy:sy/n,sx2:sx2/n,sy2:sy2/n};}
export function slopeVariance(m){
  return {vx:Math.max(0,m.sx2-m.sx*m.sx),vy:Math.max(0,m.sy2-m.sy*m.sy)};}
// mip合并:矩按面积加权平均(先成积后平均,顺序不可换;平均斜率再平方丢方差)
export function mergeMoments(a,b,areaA=1,areaB=1){
  const t=areaA+areaB;if(!(t>0))throw new Error('merge area');
  const mix=k=>(a[k]*areaA+b[k]*areaB)/t;
  return {sx:mix('sx'),sy:mix('sy'),sx2:mix('sx2'),sy2:mix('sy2')};}
// 有效粗糙度:rEff=(r^4+k(vx+vy))^(1/4);k为标定系数起始带tuned,须以高光闪烁量测标定
export function effectiveRoughness(roughness,variance,k=1){
  if(!(roughness>=0&&variance>=0&&k>=0))throw new Error('roughness params');
  return Math.pow(Math.pow(roughness,4)+k*variance,0.25);}
// 物理单位procedural bump:height梯度(米/米)->法线;reliefMeters缩放高度场
export function bumpNormal(dhdx,dhdy,reliefMeters=1,slopeClamp=1.1){
  let sx=dhdx*reliefMeters,sy=dhdy*reliefMeters;
  const m=Math.hypot(sx,sy);
  if(m>slopeClamp){sx*=slopeClamp/m;sy*=slopeClamp/m;}
  const inv=1/Math.hypot(sx,sy,1);return [-sx*inv,-sy*inv,inv];}
// 解析check辅助:线性高度场h=ax+by的期望法线
export function linearHeightNormal(a,b){const inv=1/Math.hypot(a,b,1);return [-a*inv,-b*inv,inv];}
