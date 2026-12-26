// detail/vols-gs @approx PARTIAL 体积SSS有限体积扩散/绕数占用/首散射/单散射/传输基/OLAT账
// (spec/vols-gs-mechanisms.md) 原创实现:公式为公开扩散近似与菲涅耳物理,未复制源仓代码/数值表
const v=i=>({pass:i.length===0,issues:i});
const fin=(x,n)=>{if(!Number.isFinite(x))throw new TypeError(n)};
// 介质:sigma_s/sigma_a -> sigma_t/albedo,钳制域声明(源仓同型:下限防除零,albedo<1防无吸收发散)
export function mediumFromSigma(sigmaS,sigmaA,{sigmaMin=1e-3,sigmaMax=25}={}){
  fin(sigmaS,'sigmaS');fin(sigmaA,'sigmaA');
  const s=Math.min(sigmaMax,Math.max(sigmaMin,sigmaS)),a=Math.min(sigmaMax,Math.max(sigmaMin,sigmaA));
  const sigmaT=Math.min(2*sigmaMax,Math.max(sigmaMin,s+a));
  return{sigmaS:s,sigmaA:a,sigmaT,albedo:Math.min(0.999,Math.max(1e-3,s/sigmaT)),kappa:1/(3*sigmaT)};
}
// 面电导:两格 kappa 调和平均/dx^2 * 面占用(min 型,任一侧空则断流)
export function faceConductivity(kA,kB,dx,faceOcc=1){
  fin(kA,'kA');fin(kB,'kB');if(!(dx>0))throw new TypeError('dx');
  const a=kA/(dx*dx),b=kB/(dx*dx);
  return 2*a*b/Math.max(a+b,1e-30)*faceOcc;
}
export function faceOccupancy(occA,occB){return Math.min(occA,occB)}
// 边界对角:吸收 sigma_a*occ + 表面积项 area/(2*A*dx),A=(1+Fdr)/(1-Fdr) 折射率失配因子
export function boundaryA(eta){fin(eta,'eta');if(!(eta>0))throw new TypeError('eta');
  const fdr=-1.440/(eta*eta)+0.710/eta+0.668+0.0636*eta;return(1+fdr)/(1-fdr)}
export function diagonalTerm(sigmaA,occ,area,A,dx){return Math.max(sigmaA*occ+area/(2*A*dx),1e-20)}
// 有限体积扩散求解 A phi=b,6邻面通量+对角,CG迭代(小网格纯核,大网格宿主GPU)
// grid:{n,kappa:Float64Array(n^3),sigmaA,occ,area,dx,A} source 同长;返回 phi 与相对残差
export function solveDiffusion(grid,source,{iters=200,tol=1e-10}={}){
  const{n,kappa,sigmaA,occ,area,dx,A}=grid,N=n*n*n;
  if(source.length!==N||kappa.length!==N)throw new TypeError('grid size');
  const idx=(i,j,k)=>(i*n+j)*n+k;
  const faces=[]; // [a,b,w]
  for(let i=0;i<n;i++)for(let j=0;j<n;j++)for(let k=0;k<n;k++){
    const c=idx(i,j,k);if(!(occ[c]>0))continue;
    for(const[di,dj,dk]of[[1,0,0],[0,1,0],[0,0,1]]){
      const i2=i+di,j2=j+dj,k2=k+dk;if(i2>=n||j2>=n||k2>=n)continue;
      const d=idx(i2,j2,k2);if(!(occ[d]>0))continue;
      faces.push([c,d,faceConductivity(kappa[c],kappa[d],dx,faceOccupancy(occ[c],occ[d]))]);
    }}
  const diag=new Float64Array(N);
  for(let c=0;c<N;c++)diag[c]=occ[c]>0?diagonalTerm(sigmaA[c],occ[c],area[c],A,dx):1;
  const apply=x=>{const out=new Float64Array(N);
    for(const[a,b,w]of faces){const f=(x[a]-x[b])*w;out[a]+=f;out[b]-=f}
    for(let c=0;c<N;c++)out[c]+=diag[c]*x[c];return out};
  const b=Float64Array.from(source,(s,c)=>occ[c]>0?s:0);
  const dot=(x,y)=>x.reduce((s,xi,c)=>s+xi*y[c],0);
  let x=new Float64Array(N),r=Float64Array.from(b),p=Float64Array.from(r),rz=dot(r,r);
  const bNorm=Math.sqrt(dot(b,b))||1;let rel=1,used=0;
  for(let it=0;it<iters;it++){used=it+1;const Ap=apply(p),den=dot(p,Ap);
    if(!(den>0))break;const alpha=rz/den;
    for(let c=0;c<N;c++){x[c]+=alpha*p[c];r[c]-=alpha*Ap[c]}
    rel=Math.sqrt(dot(r,r))/bNorm;if(rel<tol)break;
    const rzNew=dot(r,r),beta=rzNew/Math.max(rz,1e-30);
    for(let c=0;c<N;c++)p[c]=r[c]+beta*p[c];rz=rzNew}
  return{phi:x,relResidual:rel,iters:used,faces:faces.length};
}
// 非局部性判据:源只在一侧,远端 phi>0 才算体积输运;局部核 bypass 远端恒 0
export function nonlocalAudit(phi,n){const far=[];for(let j=0;j<n;j++)for(let k=0;k<n;k++)far.push(phi[((n-1)*n+j)*n+k]);
  const m=Math.max(...far);return{pass:m>0,farMax:m}}
// 首散射源:sigma_s * exp(-sigma_t*tau)/dist^2,tau=占用加权光程
export function firstScatter(sigmaS,sigmaT,tau,dist){fin(tau,'tau');if(!(dist>0))throw new TypeError('dist');
  return sigmaS*Math.exp(-sigmaT*tau)/(dist*dist)}
// 单散射视线积分:占用步进累积光学深度,等光学深度采样 exp(-sigma_t*u)
export function singleScatter({occSteps,ds,sigmaT,sourceSteps}){
  if(occSteps.length!==sourceSteps.length||!occSteps.length)throw new TypeError('steps');
  let depth=0;for(const o of occSteps)depth+=o*ds;
  let L=0;for(let m=0;m<sourceSteps.length;m++){const u=(m+0.5)/sourceSteps.length*depth;
    L+=sourceSteps[m]*Math.exp(-sigmaT*u)}
  return{radiance:L*(depth/sourceSteps.length)/(4*Math.PI),depth};
}
// 菲涅耳透射(非偏振,eta 相对折射率):全反射域透射 0
export function fresnelTransmittance(cosO,eta=1.4){fin(cosO,'cosO');fin(eta,'eta');
  const c=Math.min(1,Math.max(1e-6,Math.abs(cosO))),g2=eta*eta-1+c*c;
  if(g2<=0)return 0;const g=Math.sqrt(g2),a=(g-c)/(g+c);
  const b=((g+c)*c-1)/Math.max(Math.abs((g-c)*c+1),1e-6);
  const R=Math.min(1,Math.max(0,0.5*a*a*(1+b*b)));return 1-R}
// 绕数占用归一:分位数归一+钳制,壳层占用取 max,低占用清零(域构建账)
export function occupancyNormalize(winding,{quantile=0.995,shellOcc=0.6,occMin=0.25,shell=null}={}){
  const sorted=[...winding].sort((a,b)=>a-b);
  const q=sorted[Math.min(sorted.length-1,Math.floor(quantile*sorted.length))]||1;
  return winding.map((w,c)=>{let o=Math.min(1,Math.max(0,w/Math.max(q,1e-8)));
    if(shell&&shell[c])o=Math.max(o,shellOcc);return o<occMin?0:o});
}
// 传输基账:基维数<采样光数,残差修正步数>0,基须在材质/域变更后失效
export function transferBasisAudit({basisLights,basisSize,renderIters,invalidatedOnChange}={}){
  const i=[];if(!(basisSize>0&&basisSize<basisLights))i.push('基维数须小于采样光数');
  if(!(renderIters>0))i.push('无残差修正:基外光位误差不收敛');
  if(!invalidatedOnChange)i.push('材质/域变更未失效基:旧基冒充新解');return v(i)}
// OLAT 数据账:每帧单点光+相机,重复 file_path 训练留末条/测试全删,内参齐全
export function olatAudit(frames,split='train'){const i=[];const seen=new Map();
  for(const f of frames){if(!f.filePath||!f.plPos||!f.transform)i.push('帧缺 filePath/plPos/transform');
    seen.set(f.filePath,(seen.get(f.filePath)||0)+1)}
  const dup=[...seen].filter(([,c])=>c>1).map(([k])=>k);
  return{...v(i),duplicates:dup,kept:split==='test'?frames.length-dup.length*2:frames.length-dup.length,
    policy:split==='test'?'remove-both':'keep-last'}}
// 分阶段训练账:阴影->散射->高光依次开,冻结窗声明,组件图可拆(diffuse/specular/scatter/shadow)
export function stageScheduleAudit({shadowStart,scatterStart,specularStart,components}={}){
  const i=[];if(!(shadowStart<scatterStart&&scatterStart<specularStart))i.push('阶段序须阴影<散射<高光');
  for(const c of['diffuse','specular','scatter','shadow'])if(!components?.includes(c))i.push('缺组件图:'+c);
  return v(i)}
// 伴随梯度账:扩散求解反向须解伴随系统,梯度=-adjoint*phi(对角项),不许把求解器当常数
export function adjointAudit({solvesAdjoint,diagGradSign}={}){const i=[];
  if(!solvesAdjoint)i.push('反向未解伴随:梯度断链');if(diagGradSign!==-1)i.push('对角梯度符号须为负');return v(i)}
