// detail/planar-reflection @approx PARTIAL 来源2026-12-19 felixpy/vitrine(MIT)湿面平面反射机制评估原创实现(spec/vitrine-mechanisms.md)
import { fresnelSchlick as schlick } from './render-kernels.js';
// 平面反射纯核:反射矩阵/斜切裁剪面/湿润度驱动mip/Fresnel/图层代理契约。与ssr-system互补(屏外信息,仅平面)。
export function reflectPoint(p,plane){const [n,d]=[plane.n,plane.d];
  const s=n[0]*p[0]+n[1]*p[1]+n[2]*p[2]+d;
  return [p[0]-2*s*n[0],p[1]-2*s*n[1],p[2]-2*s*n[2]];}
export function reflectDir(v,n){const s=2*(v[0]*n[0]+v[1]*n[1]+v[2]*n[2]);
  return [v[0]-s*n[0],v[1]-s*n[1],v[2]-s*n[2]];}
// 反射矩阵(列主序):M = I - 2 n n^T,平移 -2 d n;n须单位
export function reflectionMatrix(plane){const [x,y,z]=plane.n,d=plane.d;
  if(Math.abs(Math.hypot(x,y,z)-1)>1e-6)throw new Error('plane normal not unit');
  return [1-2*x*x,-2*x*y,-2*x*z,0,-2*x*y,1-2*y*y,-2*y*z,0,-2*x*z,-2*y*z,1-2*z*z,0,-2*d*x,-2*d*y,-2*d*z,1];}
// 湿润度->反射mip:干面粗糙高mip(糊),积水低mip(清);单调递减,起始带tuned未标定
export function wetnessMip(wetness,{maxMip=6,poolSharpness=1}={}){
  const w=Math.min(1,Math.max(0,wetness));
  return maxMip*(1-Math.pow(w,poolSharpness));}
// 坡度扰动反射UV:扰动量随粗糙度放大、随湿润收敛
export function perturbReflectionUV(uv,slope,roughness,wetness,scale=0.08){
  const k=scale*roughness*(1-0.7*Math.min(1,Math.max(0,wetness)));
  return [uv[0]+slope[0]*k,uv[1]+slope[1]*k];}
export function fresnelSchlick(cosTheta,f0=0.02){
  return schlick(cosTheta, f0);
}
// 图层代理契约:真实物体只进主相机,代理剪影只进反射相机;双进/双缺均为契约违反
export function checkLayerContract(items){
  const bad=[];
  for(const it of items){
    if(it.kind==='real'&&(!it.main||it.reflection))bad.push(it.id+':real-layer');
    if(it.kind==='proxy'&&(it.main||!it.reflection))bad.push(it.id+':proxy-layer');
    if(it.kind==='both'&&(!it.main||!it.reflection))bad.push(it.id+':both-layer');}
  return {ok:bad.length===0,violations:bad};}
// 反射RT预算:长边按分辨率比例钳制,mip链长度
export function reflectionTarget({width,height,scale=0.47,maxLongEdge=2048}){
  const long=Math.min(maxLongEdge,Math.round(Math.max(width,height)*scale));
  const aspect=width/height;
  const w=aspect>=1?long:Math.round(long*aspect), h=aspect>=1?Math.round(long/aspect):long;
  return {width:w,height:h,mipLevels:Math.floor(Math.log2(Math.max(w,h)))+1};}
