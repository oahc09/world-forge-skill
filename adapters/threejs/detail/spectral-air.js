// detail/spectral-air @bound PARTIAL
// 光谱大气纯核: 10 波长积分 Rayleigh/Mie/臭氧, 柱量透射 + 单次散射
// 天空色 + 半球辐照近似。2026-12-22 吸收 kevintngo/vfx-forge
// (MIT, Kevin Ngo) 机制思想原创简化实现, 只读未运行。
// 规格 spec/vfx-forge-mechanisms.md。艺术染色须声明非物理 (本核不含)。
const fin=(v,n)=>{if(typeof v!=='number'||!Number.isFinite(v))throw new RangeError(`spectral-air: ${n} finite`);return v;};
const WL=[410,440,470,500,530,560,590,620,650,680]; // nm
// 波长->RGB 近似权重 (粗分箱, 非 CIE 精确; 声明近似)。
const RGBW=[[0.2,0.1,1],[0.1,0.2,1],[0,0.5,1],[0,0.9,0.6],[0.2,1,0.2],
  [0.6,1,0],[1,0.8,0],[1,0.45,0],[1,0.15,0],[1,0,0]];
function coeffs(haze,dust,ozone){
  return WL.map(nm=>{
    const ray=1.5e-5*Math.pow(550/nm,4);            // /m 量级
    const mie=2e-6*haze*Math.pow(550/nm,1.3-dust*0.5);
    const oz=ozone*8e-7*Math.exp(-(((nm-600)/90)**2)); // Chappuis 带
    return {ray,mie,oz,ext:ray+mie+oz};
  });
}
// 太阳柱透射: sunElevDeg 太阳高度角; 空气质量近似 1/(sin+0.15*(..)^-1.25)
export function sunTransmittance(sunElevDeg,{haze=1,dust=0,ozone=1}={}){
  fin(sunElevDeg,'sunElev'); fin(haze,'haze'); fin(dust,'dust'); fin(ozone,'ozone');
  if(haze<0)throw new RangeError('spectral-air: haze>=0');
  const s=Math.sin(sunElevDeg*Math.PI/180);
  const airmass=1/Math.max(s+0.15*Math.pow(Math.max(sunElevDeg,0)+3.885,-1.253),0.02);
  const H=8000; // 等效标高 m
  const rgb=[0,0,0]; let wsum=[0,0,0];
  coeffs(haze,dust,ozone).forEach((c,i)=>{
    const T=Math.exp(-c.ext*H*airmass);
    for(let k=0;k<3;k++){rgb[k]+=T*RGBW[i][k];wsum[k]+=RGBW[i][k];}
  });
  return rgb.map((v,k)=>v/wsum[k]);
}
// 天空色: 视线仰角 viewElevDeg, 与太阳夹角 cosAngle。
// 单次散射: Rayleigh 相位 (3/16pi)(1+cos^2), Mie 前向峰单独保留。
export function skyColor(sunElevDeg, viewElevDeg, cosAngle, opts={}){
  fin(viewElevDeg,'viewElev'); fin(cosAngle,'cosAngle');
  const {haze=1,dust=0,ozone=1,albedo=0.3}=opts;
  const sunT=sunTransmittance(sunElevDeg,opts);
  const g=0.76, miePhase=(1-g*g)/Math.pow(1+g*g-2*g*cosAngle,1.5)/(4*Math.PI);
  const rayPhase=3/(16*Math.PI)*(1+cosAngle*cosAngle);
  const viewAir=1/Math.max(Math.sin(Math.max(viewElevDeg,0.5)*Math.PI/180),0.05);
  const rgb=[0,0,0]; let wsum=[0,0,0];
  coeffs(haze,dust,ozone).forEach((c,i)=>{
    const scat=(c.ray*rayPhase+c.mie*miePhase)*8000*Math.min(viewAir,12);
    const multi=albedo*0.25*c.ray*8000; // 地面反照多重散射近似
    const L=(scat+multi)/(1+scat+multi); // 饱和防爆
    for(let k=0;k<3;k++){rgb[k]+=L*sunT[k]*RGBW[i][k];wsum[k]+=RGBW[i][k];}
  });
  // 黄昏太阳低于地平线: 整体按太阳高度衰减, 地平线先红后暗由 sunT 承担
  const twilight=Math.max(0,Math.min(1,(sunElevDeg+6)/8));
  return rgb.map((v,k)=>Math.max(0,v/wsum[k]*twilight));
}
// alpha 覆盖率保持: 直方图 -> 每 mip 层 alpha 缩放系数,
// 使 alphaTest 后保留覆盖率=目标。alphas 为 0..1 数组 (该层样本)。
export function alphaCoverageScale(alphas, targetCoverage, alphaTest=0.5){
  if(!alphas?.length)throw new RangeError('spectral-air: alphas empty');
  fin(targetCoverage,'target'); fin(alphaTest,'alphaTest');
  if(targetCoverage<=0||targetCoverage>=1)throw new RangeError('spectral-air: target 0..1');
  const sorted=[...alphas].sort((a,b)=>a-b);
  const idx=Math.floor((1-targetCoverage)*sorted.length);
  const thresh=sorted[Math.min(idx,sorted.length-1)];
  if(thresh<=0) return 8; // 已全覆盖, 上限
  return Math.max(0.5,Math.min(8,alphaTest/thresh));
}
