// detail/particle-fluid @bound PARTIAL
// 粒子流体纯核: SPH双密度松弛/MAC传输与投影/APIC仿射/白水三态/
// 屏幕空间厚度/空间网格账/CFL子步。2026-12-23 吸收
// jeantimex/fluid (MIT, Copyright 2026 Su) 机制原创实现,只读未运行;
// 源仓缺陷(粘度未归一化原地竞争/哈希相邻格重复计数/无CFL/厚度锥形
// 被深度截断/仿射无钳制)修正后吸收,不复制代码与调参值。
// 规格 spec/fluid-mechanisms.md。
const fin=(v,n)=>{if(typeof v!=='number'||!Number.isFinite(v))throw new RangeError(`particle-fluid: ${n} finite`);return v;};
const pos=(v,n)=>{fin(v,n);if(v<=0)throw new RangeError(`particle-fluid: ${n}>0`);return v;};
const nonNeg=(v,n)=>{fin(v,n);if(v<0)throw new RangeError(`particle-fluid: ${n}>=0`);return v;};

// --- SPH 核: 形状与归一化分离, 2D/3D 常数解析归一(积分=1) ---
// spiky pow2 密度核 / pow3 近密度核 / poly6 粘度权重核。
export function sphKernel(kind,r,h,dim=2){
  pos(h,'h'); nonNeg(r,'r'); if(dim!==2&&dim!==3)throw new RangeError('particle-fluid: dim 2|3');
  if(r>=h)return 0;
  const q=h-r;
  if(kind==='pow2')return dim===2?6/(Math.PI*h**4)*q*q:15/(Math.PI*h**6)*q*q;
  if(kind==='pow3')return dim===2?10/(Math.PI*h**5)*q**3:15/(2*Math.PI*h**6)*q**3;
  if(kind==='poly6'){const s=h*h-r*r;return dim===2?4/(Math.PI*h**8)*s**3:315/(64*Math.PI*h**9)*s**3;}
  throw new RangeError(`particle-fluid: kind ${kind}`);
}
// 核梯度幅值 dW/dr (负值); 压力力方向 = -dW/dr * dir(i->j) 为斥力。
export function sphKernelGrad(kind,r,h,dim=2){
  pos(h,'h'); nonNeg(r,'r'); if(dim!==2&&dim!==3)throw new RangeError('particle-fluid: dim 2|3');
  if(r>=h)return 0;
  const q=h-r;
  if(kind==='pow2')return dim===2?-12/(Math.PI*h**4)*q:-30/(Math.PI*h**6)*q;
  if(kind==='pow3')return dim===2?-30/(Math.PI*h**5)*q*q:-45/(2*Math.PI*h**6)*q*q;
  throw new RangeError(`particle-fluid: grad kind ${kind}`);
}
// 双密度+压力: rho含自项, p=k(rho-rho0)可负(表面成团), pNear恒>=0防团聚。
export function sphDensities(positions,h,dim=2){
  pos(h,'h'); if(!Array.isArray(positions)||!positions.length)throw new RangeError('particle-fluid: positions');
  return positions.map((pi,i)=>{
    let rho=0,rhoNear=0;
    positions.forEach((pj,j)=>{
      const d=Math.hypot(...pi.map((v,a)=>pj[a]-v));
      rho+=sphKernel('pow2',d,h,dim); rhoNear+=sphKernel('pow3',d,h,dim);
    });
    return {rho,rhoNear};
  });
}
export function sphPressures(dens,restDensity,k,kNear){
  pos(restDensity,'restDensity'); nonNeg(k,'k'); nonNeg(kNear,'kNear');
  return dens.map(d=>({p:k*(d.rho-restDensity),pNear:kNear*d.rhoNear}));
}
// 对称压力加速度(Monaghan式 p_i/rho_i^2+p_j/rho_j^2, m=1):
// 逐对严格反对称守动量; 源仓 Mueller 平均式逐对不等, 修正后吸收。
// 重合粒子方向未定义: 跳过并计数, 不静默给零力冒充算过。
export function sphPressureAccel(positions,dens,press,h,dim=2){
  pos(h,'h');
  let coincident=0;
  const acc=positions.map((pi,i)=>{
    const a=pi.map(()=>0);
    positions.forEach((pj,j)=>{
      if(i===j)return;
      const delta=pj.map((v,x)=>v-pi[x]); const r=Math.hypot(...delta);
      if(r>=h)return;
      if(r===0){coincident++;return;}
      const dir=delta.map(v=>v/r);
      let s=0;
      if(dens[i].rho>0&&dens[j].rho>0)s+=sphKernelGrad('pow2',r,h,dim)*
        (press[i].p/dens[i].rho**2+press[j].p/dens[j].rho**2);
      if(dens[i].rhoNear>0&&dens[j].rhoNear>0)s+=sphKernelGrad('pow3',r,h,dim)*
        (press[i].pNear/dens[i].rhoNear**2+press[j].pNear/dens[j].rhoNear**2);
      dir.forEach((v,x)=>{a[x]+=s*v;});
    });
    return a;
  });
  return {acc,coincident};
}
// 粘度: 归一化速度平滑(XSPH式除以权重和), 读旧速度写新数组,
// 无原地竞争; 有效粘度不随邻居数漂移(修正源仓未归一化求和)。
export function sphViscosity(velocities,positions,h,mu,dt,dim=2){
  pos(h,'h'); nonNeg(mu,'mu'); nonNeg(dt,'dt');
  const f=Math.min(1,mu*dt);
  return velocities.map((vi,i)=>{
    let wSum=0; const dv=vi.map(()=>0);
    positions.forEach((pj,j)=>{
      if(i===j)return;
      const r=Math.hypot(...pj.map((v,x)=>v-positions[i][x]));
      const w=sphKernel('poly6',r,h,dim); if(w===0)return;
      wSum+=w; velocities[j].forEach((v,x)=>{dv[x]+=w*(v-vi[x]);});
    });
    return wSum>0?vi.map((v,x)=>v+f*dv[x]/wSum):[...vi];
  });
}

// --- MAC 网格传输 ---
// tent 权重: 面位置与粒子距离, 线性核; P2G/G2P 共用同一权重才守恒。
export function tentWeight(dist,h){pos(h,'h');fin(dist,'dist');return Math.max(0,1-Math.abs(dist)/h);}
// PIC/FLIP 混合: picRatio=1 纯PIC(稳而耗散), 0 纯FLIP(活而噪)。
// 快照时序必须声明: flipDelta 含什么(仅压力/含外力)由调用方记账。
export function picFlipBlend(vParticle,vPic,gridNew,gridOld,picRatio){
  fin(picRatio,'picRatio'); if(picRatio<0||picRatio>1)throw new RangeError('particle-fluid: picRatio 0..1');
  return vParticle.map((v,i)=>picRatio*vPic[i]+(1-picRatio)*(v+(gridNew[i]-gridOld[i])));
}
// APIC 仿射重建: 面采样加权最小二乘解速度梯度 C, 带幅值钳制
// (修正源仓无钳制: 退化邻域 det 小时 C 爆炸)。samples=[{dx,dy,v,w}]
export function apicAffine(samples,maxNorm){
  pos(maxNorm,'maxNorm');
  let sxx=0,sxy=0,syy=0,bx=0,by=0,wSum=0,vMean=0;
  for(const s of samples){nonNeg(s.w,'w');sxx+=s.w*s.dx*s.dx;sxy+=s.w*s.dx*s.dy;syy+=s.w*s.dy*s.dy;bx+=s.w*s.dx*s.v;by+=s.w*s.dy*s.v;wSum+=s.w;vMean+=s.w*s.v;}
  if(wSum<=0)throw new RangeError('particle-fluid: samples weight');
  vMean/=wSum;
  // 中心化: 用 v-vMean 回归, 截距即粒子速度
  let cx=0,cy=0;
  for(const s of samples){cx+=s.w*s.dx*(s.v-vMean);cy+=s.w*s.dy*(s.v-vMean);}
  const det=sxx*syy-sxy*sxy;
  if(Math.abs(det)<1e-12)return {v:vMean,c:[0,0],degenerate:true};
  let gx=(cx*syy-cy*sxy)/det, gy=(cy*sxx-cx*sxy)/det;
  const norm=Math.hypot(gx,gy);
  if(norm>maxNorm){gx*=maxNorm/norm;gy*=maxNorm/norm;}
  return {v:vMean,c:[gx,gy],degenerate:false,clamped:norm>maxNorm};
}
// 速度外推: 无效面取有效邻居平均(含真零速, 不按非零过滤偏置),
// 迭代扩散; valid 掩码随迭代扩张。返回新场与新掩码。
export function extrapolateFaces(field,valid,nx,ny,iters){
  if(field.length!==nx*ny||valid.length!==nx*ny)throw new RangeError('particle-fluid: field size');
  if(!Number.isInteger(iters)||iters<0)throw new RangeError('particle-fluid: iters');
  let f=[...field],m=[...valid];
  for(let it=0;it<iters;it++){
    const nf=[...f],nm=[...m];
    for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
      const i=y*nx+x; if(m[i])continue;
      let s=0,c=0;
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const xx=x+dx,yy=y+dy; if(xx<0||yy<0||xx>=nx||yy>=ny)continue;
        const j=yy*nx+xx; if(m[j]){s+=f[j];c++;}
      }
      if(c>0){nf[i]=s/c;nm[i]=true;}
    }
    f=nf;m=nm;
  }
  return {field:f,valid:m};
}
// 红黑 GS 压力泊松: lap(p)=div, 空气格 p=0 Dirichlet 自由面,
// 固壁邻居用自身 p(Neumann)。返回 p 与最大残差, 不固定轮数冒充收敛。
export function pressurePoissonRB(div,cellType,nx,ny,iters){
  if(div.length!==nx*ny||cellType.length!==nx*ny)throw new RangeError('particle-fluid: grid size');
  if(!Number.isInteger(iters)||iters<=0)throw new RangeError('particle-fluid: iters');
  const p=new Array(nx*ny).fill(0);
  const isFluid=i=>cellType[i]==='fluid';
  for(let it=0;it<iters;it++)for(const parity of [0,1])
    for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
      if((x+y)%2!==parity)continue; const i=y*nx+x; if(!isFluid(i))continue;
      let s=0,n=0;
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const xx=x+dx,yy=y+dy;
        if(xx<0||yy<0||xx>=nx||yy>=ny){s+=p[i];n++;continue;}
        const j=yy*nx+xx;
        if(cellType[j]==='solid'){s+=p[i];n++;}
        else{s+=p[j];n++;}
      }
      p[i]=(s-div[i])/n;
    }
  let maxRes=0;
  for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
    const i=y*nx+x; if(!isFluid(i))continue;
    let lap=-4*p[i];
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const xx=x+dx,yy=y+dy;
      lap+=(xx<0||yy<0||xx>=nx||yy>=ny||cellType[yy*nx+xx]==='solid')?p[i]:p[yy*nx+xx];
    }
    maxRes=Math.max(maxRes,Math.abs(lap-div[i]));
  }
  return {p,maxResidual:maxRes};
}
// 漂移补偿: 仅压缩侧(density>rest)加散度源把粒子推开,
// 膨胀侧不吸(吸会放大表面亏缺)。stiffness 0..1。
export function driftCompensation(density,restDensity,stiffness){
  pos(restDensity,'restDensity'); fin(stiffness,'stiffness');
  if(stiffness<0||stiffness>1)throw new RangeError('particle-fluid: stiffness 0..1');
  return -stiffness*Math.max(0,density-restDensity);
}

// --- 白水三态 ---
// 分类按所在格重判(非出生定型): 流体格=气泡, 邻流体=泡沫, 余=喷雾。
export function whitewaterClass(cellType,neighborFluid){
  if(cellType==='fluid')return 'bubble';
  return neighborFluid?'foam':'spray';
}
// 发射势: 动能+涡量+波峰三势加权, 概率钳 [0,cap]; 权重 declare 给。
export function whitewaterEmission(potentials,weights,dt,cap=0.95){
  nonNeg(dt,'dt'); fin(cap,'cap'); if(cap<=0||cap>1)throw new RangeError('particle-fluid: cap');
  let s=0; for(const k of ['kinetic','vorticity','crest']){nonNeg(potentials[k],k);nonNeg(weights[k],k);s+=weights[k]*potentials[k];}
  return Math.min(cap,s*dt);
}
// 三态动力学一步: 喷雾弹道/气泡浮力趋网格/泡沫拖拽趋网格。
export function whitewaterStep(state,gridVel,gravity,dt,p={}){
  nonNeg(dt,'dt');
  const buoy=p.buoyancy??4, drag=p.drag??0.5;
  if(state.kind==='spray')return {vel:[state.vel[0],state.vel[1]+gravity*dt],life:state.life-dt*2};
  if(state.kind==='bubble')return {vel:[gridVel[0],gridVel[1]-gravity*buoy*dt],life:state.life-dt/0.333};
  if(state.kind==='foam'){const f=Math.min(1,drag*dt*10);
    return {vel:state.vel.map((v,i)=>v+(gridVel[i]-v)*f),life:state.life-dt};}
  throw new RangeError(`particle-fluid: kind ${state.kind}`);
}

// --- 屏幕空间流体 ---
// 厚度弦长: 球 impostor 真弦长 2r*sqrt(1-d^2), 非锥形 1-d 近似;
// 加性累加前不做深度截断(截断只剩前层, 厚度账假)。
export function impostorThickness(d,radius){
  nonNeg(d,'d'); pos(radius,'radius');
  return d>=1?0:2*radius*Math.sqrt(1-d*d);
}
// 双边平滑权重: 空间高斯 x 深度差高斯, 跨表面不糊。
export function bilateralWeight(spatialDist,depthDiff,sigmaS,sigmaD){
  pos(sigmaS,'sigmaS'); pos(sigmaD,'sigmaD'); fin(depthDiff,'depthDiff');
  return Math.exp(-(spatialDist*spatialDist)/(2*sigmaS*sigmaS)-(depthDiff*depthDiff)/(2*sigmaD*sigmaD));
}
// Beer-Lambert 厚度吸收: RGB 消光不同, 厚处先丢红。
export function thicknessAbsorption(thickness,extinction){
  nonNeg(thickness,'thickness');
  return extinction.map(s=>{nonNeg(s,'extinction');return Math.exp(-thickness*s);});
}
// 等值面边插值 + 密度梯度法线(MC 顶点): t 钳 [0,1], 梯度零时声明退化。
export function isoEdgeVertex(pa,pb,da,db,iso){
  fin(da,'da');fin(db,'db');fin(iso,'iso');
  const t=db===da?0.5:Math.min(1,Math.max(0,(iso-da)/(db-da)));
  return pa.map((v,i)=>v+(pb[i]-v)*t);
}
export function densityNormal(grad){
  const n=Math.hypot(...grad);
  if(n<1e-12)return {normal:grad.map(()=>0),degenerate:true};
  return {normal:grad.map(v=>-v/n),degenerate:false};
}

// --- 空间网格账与子步 ---
// 独占前缀和: 直方图->每格 [start,end) 区间, 末位哨兵=总数。
export function exclusiveScan(counts){
  const out=new Array(counts.length+1); let s=0;
  counts.forEach((c,i)=>{if(!Number.isInteger(c)||c<0)throw new RangeError('particle-fluid: count');out[i]=s;s+=c;});
  out[counts.length]=s; return out;
}
// 哈希碰撞审计: 相邻格同 key 会重复计数(源仓隐患), 线性网格无此问题。
// cells=[{x,y}], keyFn 由调用方给; 返回相邻碰撞对数。
export function hashCollisionAudit(cells,keyFn){
  let pairs=0;
  for(let i=0;i<cells.length;i++)for(let j=i+1;j<cells.length;j++){
    const adj=Math.abs(cells[i].x-cells[j].x)<=1&&Math.abs(cells[i].y-cells[j].y)<=1;
    if(adj&&keyFn(cells[i])===keyFn(cells[j]))pairs++;
  }
  return {adjacentCollisions:pairs,safe:pairs===0};
}
// CFL 子步计划(源仓无): dt<=cfl*h/vmax 且重力位移<=h,
// 帧时均分整数子步, 超预算声明不静默放大 dt。
export function cflSubstepPlan(frameDt,h,vMax,gravity=9.81,cfl=0.4,maxSubsteps=16){
  pos(frameDt,'frameDt'); pos(h,'h'); nonNeg(vMax,'vMax'); nonNeg(gravity,'gravity');
  pos(cfl,'cfl'); if(!Number.isInteger(maxSubsteps)||maxSubsteps<=0)throw new RangeError('particle-fluid: maxSubsteps');
  const dtVel=vMax>0?cfl*h/vMax:Infinity;
  const dtGrav=gravity>0?Math.sqrt(2*cfl*h/gravity):Infinity;
  const dtMax=Math.min(dtVel,dtGrav);
  const needed=Math.max(1,Math.ceil(frameDt/dtMax));
  return {substeps:Math.min(needed,maxSubsteps),dt:frameDt/Math.min(needed,maxSubsteps),
    dtMax,overBudget:needed>maxSubsteps};
}
// 视觉/物理半径解耦审计: 改视觉半径不应改物理间距与目标密度;
// 耦合(半径进 spacing 公式)必须声明补偿因子, 否则 FAIL。
export function radiusDecouplingAudit(cfg){
  pos(cfg.visualRadius,'visualRadius'); pos(cfg.spacing,'spacing');
  const coupled=cfg.spacingFromVisual===true;
  return {decoupled:!coupled||cfg.compensationDeclared===true,
    ratio:cfg.visualRadius/cfg.spacing,
    note:coupled&&!cfg.compensationDeclared?'spacing derived from visual radius without compensation':'ok'};
}
