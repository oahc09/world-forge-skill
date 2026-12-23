// detail/fluid-kernels @bound PARTIAL
// 欧拉气体纯核: MacCormack 平流修正/双静止坐标/燃烧单步/涡量约束/
// 压力模板对角/图集布局/黑体色。2026-12-22 吸收 kevintngo/vfx-forge
// (MIT, Copyright (c) 2026 Kevin Ngo, commit 52b2b79) 机制思想原创
// 实现, 只读未运行其代码。规格 spec/vfx-forge-mechanisms.md。
// 边界: 这是数学纯核, 不是 GPU 求解器; 流体有状态, seek 靠快照/重放,
// 不宣称 t 纯函数。域外抛错不静默钳制。
const fin=(v,n)=>{if(typeof v!=='number'||!Number.isFinite(v))throw new RangeError(`fluid-kernels: ${n} must be finite, got ${v}`);return v;};
const nonNeg=(v,n)=>{fin(v,n);if(v<0)throw new RangeError(`fluid-kernels: ${n} >= 0`);return v;};

// MacCormack: forward=一阶平流值, backward=反向平流回原点值,
// corrected = forward + (original-backward)/2; 超出回溯邻居 [lo,hi]
// 则回退 forward (限幅不变量: 不造新极值)。
export function macCormackCorrect(original, forward, backward, lo, hi){
  [original,forward,backward,lo,hi].forEach((v,i)=>fin(v,'arg'+i));
  if(lo>hi) throw new RangeError('fluid-kernels: lo > hi');
  const c = forward + 0.5*(original-backward);
  return (c<lo||c>hi) ? forward : c;
}
// 双静止坐标: 两套材质坐标错开半周期, 三角权重混合, 和恒 1,
// 重置帧 (phase 0/0.5) 对应权重为 0, 跳变被藏掉。
export function restWeights(phase){
  fin(phase,'phase');
  const p = ((phase%1)+1)%1;
  // 三角波: w0 在 p=0 为1, p=0.5 为0, p=1 为1
  const a = 1-Math.abs(2*p-1) ; // p=0->0
  const w1 = a; const ww0 = 1-a;
  return {w0:ww0, w1, reset0: p===0.5, reset1: p===0};
}
// 燃烧单步: s={temp,fuel,smoke,flame}; 点火温度以上燃料指数燃烧,
// 产热产烟产火焰, 膨胀散度源, T^3 辐射冷却被烟隔热。
export function combustionStep(s, dt, p={}){
  const {ignition=0.45,burnRate=7,heat=2.2,soot=0.9,expansion=2,
    flameDecay=9,cooling=1.6,coolingLinear=0.08,insulation=0,
    smokeDissipation=0.05,fuelDissipation=0.1,tempRef=2}=p;
  nonNeg(dt,'dt');
  let {temp,fuel,smoke,flame}=s;
  [temp,fuel,smoke,flame].forEach((v,i)=>nonNeg(v,'s'+i));
  let burned=0;
  if(temp>ignition && fuel>0){
    burned = fuel*(1-Math.exp(-burnRate*dt*Math.min(1,(temp-ignition))));
    fuel-=burned; temp+=heat*burned; smoke+=soot*burned; flame+=burned;
  }
  const expand = expansion*burned/Math.max(dt,1e-9)*dt; // 本步膨胀量
  flame*=Math.exp(-flameDecay*dt);
  const insul = 1/(1+insulation*smoke);
  temp-= (cooling*Math.pow(Math.max(temp,0)/tempRef,3)*insul + coolingLinear*temp)*dt;
  smoke*=Math.exp(-smokeDissipation*dt);
  fuel*=Math.exp(-fuelDissipation*dt);
  return {temp:Math.max(temp,0),fuel:Math.max(fuel,0),smoke:Math.max(smoke,0),
    flame:Math.max(flame,0),burned,expand};
}
// 涡量约束力: F = eps * (grad|omega|/|grad|) x omega; 梯度近零返回零。
export function vorticityForce(omega, gradMag, eps=9){
  omega.forEach((v,i)=>fin(v,'omega'+i)); gradMag.forEach((v,i)=>fin(v,'grad'+i)); fin(eps,'eps');
  const l=Math.hypot(...gradMag); if(l<1e-12) return [0,0,0];
  const n=gradMag.map(v=>v/l);
  return [eps*(n[1]*omega[2]-n[2]*omega[1]),
          eps*(n[2]*omega[0]-n[0]*omega[2]),
          eps*(n[0]*omega[1]-n[1]*omega[0])];
}
// 压力模板对角: 内部 6; 开放边界邻居不计 (Dirichlet p=0 仍计对角? 本核:
// 开放面贡献 1 且 rhs 含外部 0; 地板 Neumann 面不贡献)。入参 faces:
// 每面 'solid'|'open'|'internal'。返回对角元。
export function pressureDiagonal(faces){
  if(!Array.isArray(faces)||faces.length!==6) throw new RangeError('fluid-kernels: faces must be 6');
  let d=0; for(const f of faces){ if(f==='internal'||f==='open') d+=1;
    else if(f!=='solid') throw new RangeError(`fluid-kernels: bad face ${f}`); }
  if(d===0) throw new RangeError('fluid-kernels: isolated cell');
  return d;
}
// 3D 网格塞 2D 图集: z 切片平铺, cols=ceil(sqrt(nz))。
export function atlasLayout(nx,ny,nz){
  [nx,ny,nz].forEach((v,i)=>{if(!Number.isInteger(v)||v<=0)throw new RangeError('fluid-kernels: dims positive int');});
  const cols=Math.ceil(Math.sqrt(nz)), rows=Math.ceil(nz/cols);
  return {cols,rows,width:nx*cols,height:ny*rows,
    sliceOrigin:z=>{if(z<0||z>=nz)throw new RangeError('fluid-kernels: z out');return [(z%cols)*nx,Math.floor(z/cols)*ny];}};
}
// 黑体色: Planck 三波长采样, 6500K 归一, max 通道=1 (强度另给)。
export function blackbodyColor(kelvin){
  fin(kelvin,'kelvin'); if(kelvin<=0) throw new RangeError('fluid-kernels: kelvin > 0');
  const planck=(nm,T)=>{const l=nm*1e-9;return 1/(Math.pow(l,5)*(Math.exp(0.01438777/(l*T))-1));};
  const ref=[650,550,450].map(nm=>planck(nm,6500));
  const c=[650,550,450].map((nm,i)=>planck(nm,kelvin)/ref[i]);
  const m=Math.max(...c); return c.map(v=>v/m);
}
// 发光纪律: emission = L*(sigmaT+eps), 不随不透明缩放必白团/不可见。
export function emissionForOpacity(L,sigmaT,eps=1e-4){
  nonNeg(L,'L'); nonNeg(sigmaT,'sigmaT'); return L*(sigmaT+eps);
}
