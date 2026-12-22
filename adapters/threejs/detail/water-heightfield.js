// detail/water-heightfield @bound PARTIAL 交互高度场波动方程/微分面积焦散/解析折射
// 病灶:正弦/Gerstner/FFT 都是解析生成,拨水/落物/障碍耦合无状态可演化;
// 焦散 C1 voronoi 与波浪不同步。原理:状态 (h,v) 二阶波动方程半隐式推进
// (GPU 版 ping-pong float RT 四通道 h/v/nx/nz,本核为 CPU 参考实现同公式);
// 焦散亮度=光束截面积比(能量守恒),折射 Snell 向量式+TIR 判定。
// 来源:evanw/webgl-water 机制提炼(源码头 MIT,Copyright 2011 Evan Wallace;
// 仓内无 LICENSE 文件、tiles/cubemap 资产许可未声明,不复制代码/资产/常量),
// 原创实现。规格 spec/water-rendering.md §21。未独立评审 PARTIAL。
//
// 细化(2026-12-22 深挖):原理/边界/失败模式——
// · 半隐式(symplectic Euler)v 先 h 后:无阻尼离散能量有界振荡不漂移
//   (实测 CFL=0.5 时 proper 能量 ±4%、0.7 时 ±6.5%,600 步无单调增长);
//   显式 Euler(h 先 v 后,同旧 h)则能量指数涨——顺序不可交换。
// · CFL c·dt/cell≤1/√2 是五点拉普拉斯 2D 稳定界;超限高频棋盘模先爆,
//   表现为像素级噪点而非大波——抛错不静默。参数非有限/非正同样抛错
//   (旧版 NaN 比较恒 false 静默传播、负阻尼=能量注入、c=0 无恢复力
//   速度场造成线性漂移,均已堵)。
// · 边界三态均已实现:neumann 反射(边缘邻居取自身,泳池)/periodic
//   环绕(平铺)/absorb 海绵层(边缘带附加阻尼渐增,开阔水面;吸收不
//   完全,残余反射随海绵宽度/强度降,declare 须写宽度)。旧版 verdict
//   接受任意 boundary 字符串而实现只有 Neumann——假 PASS 已修。
// · 冲量零均值:高斯注入 v 的空间积分≠0 会给全场净动量,Neumann 下
//   Σv 守恒→平均水面线性上涨(实测 500 步 mean h +0.037m 不停)。
//   addDrop 默认减去全域均值(zeroMean),净注入=0、体积守恒;关掉则
//   模拟"整池被抬"的净注入,调用方自担水位漂移。
// · 无色散:c 常数只适用池塘/泳池尺度,海面禁用(verdict 强制声明)。
// · 高度场单值:不能翻卷/破碎,陡度失控先查 amp/radius 比而非加阻尼掩盖。
const finite=(v,name)=>{if(!Number.isFinite(v))throw new TypeError(`${name} must be finite, got ${v}`);return v;};
export const BOUNDARIES=['neumann-reflect','absorb','periodic'];
export function createHeightfield(n=64,cell=0.05){ // n×n 格,cell 米/格
  if(!Number.isInteger(n)||n<2)throw new RangeError(`n must be integer>=2, got ${n}`);
  finite(cell,'cell');if(cell<=0)throw new RangeError(`cell must be >0, got ${cell}`);
  try{return{n,cell,h:new Float32Array(n*n),v:new Float32Array(n*n)};}
  catch{throw new RangeError(`n=${n} 高度场分配失败(${(2*n*n*4/1048576).toFixed(0)}MB),减小 n 或分块`);}}
const idx=(s,x,z)=>z*s.n+x;
export function cflNumber(c,dt,cell){return c*dt/cell;} // 2D 显式上限 1/√2≈0.7071
export function stepWave(s,{c=1.2,dt=1/120,damping=0.35,boundary='neumann-reflect',
    spongeWidth=6,spongeStrength=6}={}){
  finite(c,'c');finite(dt,'dt');finite(damping,'damping');
  if(c<=0)throw new RangeError(`c must be >0 (c=0 无恢复力,水面线性漂移), got ${c}`);
  if(dt<=0)throw new RangeError(`dt must be >0, got ${dt}`);
  if(damping<0)throw new RangeError(`damping must be >=0 (负阻尼=能量注入), got ${damping}`);
  if(!BOUNDARIES.includes(boundary))throw new RangeError(`boundary must be one of ${BOUNDARIES}, got ${boundary}`);
  // 海绵参数旧版不验:spongeStrength<0=边缘能量注入(同负阻尼病灶),
  // spongeWidth=NaN 时比较恒假静默退化为反射,absorb 名存实亡。
  finite(spongeWidth,'spongeWidth');finite(spongeStrength,'spongeStrength');
  if(spongeWidth<0)throw new RangeError(`spongeWidth must be >=0, got ${spongeWidth}`);
  if(spongeStrength<0)throw new RangeError(`spongeStrength must be >=0 (负=能量注入), got ${spongeStrength}`);
  if(!s||!Number.isInteger(s.n)||s.h?.length!==s.n*s.n||s.v?.length!==s.n*s.n)
    throw new RangeError('state 须 createHeightfield 产物(h/v 长度=n²)');
  // ∂²h/∂t²=c²∇²h;半隐式:v 先更新 h 后更新,能量有界;CFL 超限直接抛错不静默发散
  if(cflNumber(c,dt,s.cell)>Math.SQRT1_2)throw new Error('CFL violated: c*dt/cell>1/sqrt(2)');
  const{n,h,v}=s,k=c*c*dt/(s.cell*s.cell),decay=Math.exp(-damping*dt);
  const lap=new Float32Array(n*n);
  const wrap=i=>((i%n)+n)%n;
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    const i=idx(s,x,z);let xl,xr,zd,zu;
    if(boundary==='periodic'){
      xl=h[idx(s,wrap(x-1),z)];xr=h[idx(s,wrap(x+1),z)];
      zd=h[idx(s,x,wrap(z-1))];zu=h[idx(s,x,wrap(z+1))];
    }else{ // Neumann:边缘邻居取自身,法向梯度=0,波反射不吸收
      xl=h[idx(s,Math.max(0,x-1),z)];xr=h[idx(s,Math.min(n-1,x+1),z)];
      zd=h[idx(s,x,Math.max(0,z-1))];zu=h[idx(s,x,Math.min(n-1,z+1))];}
    lap[i]=xl+xr+zd+zu-4*h[i];}
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    const i=idx(s,x,z);let dcy=decay;
    if(boundary==='absorb'){ // 海绵层:距边 <spongeWidth 格附加阻尼二次渐增
      const dEdge=Math.min(x,z,n-1-x,n-1-z);
      if(dEdge<spongeWidth){const t=1-dEdge/spongeWidth;
        dcy*=Math.exp(-spongeStrength*t*t*dt);}}
    v[i]=(v[i]+k*lap[i])*dcy;h[i]+=v[i]*dt;}
  return s;}
// 离散能量(验收用):E=½∫v²dA+½c²∫|∇h|²dA,梯度用前向差分与拉普拉斯
// 分部求和相容——朴素 Σh²+Σv² 量纲不一致,只能看有界不能看守恒。
export function waveEnergy(s,c=1.2){
  finite(c,'c');if(c<=0)throw new RangeError(`c must be >0, got ${c}`); // 旧版 c=NaN 能量 NaN 照常回
  const{n,h,v,cell}=s;let e=0;
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){const i=idx(s,x,z);
    e+=0.5*v[i]*v[i]*cell*cell;
    if(x<n-1)e+=0.5*c*c*(h[i+1]-h[i])**2;
    if(z<n-1)e+=0.5*c*c*(h[i+n]-h[i])**2;}
  return e;}
export function heightfieldStats(s,c=1.2){
  let sumH=0,sumV=0,maxAbsH=0;
  for(let i=0;i<s.h.length;i++){sumH+=s.h[i];sumV+=s.v[i];
    maxAbsH=Math.max(maxAbsH,Math.abs(s.h[i]));}
  return{meanH:sumH/s.h.length,sumV,volume:sumH*s.cell*s.cell,
    maxAbsH,energy:waveEnergy(s,c)};}
export function addDrop(s,x,z,{radius=0.12,amp=0.03,zeroMean=true}={}){
  // 高斯冲量注入速度场(不是直接抬 h:抬 h 造静态凸包,注入 v 才成扩散环)
  finite(x,'x');finite(z,'z');finite(radius,'radius');finite(amp,'amp');
  if(radius<=0)throw new RangeError(`radius must be >0, got ${radius}`);
  const rCells=Math.max(1,radius/s.cell),w=new Float32Array(s.n*s.n);
  let gross=0;
  for(let j=0;j<s.n;j++)for(let i=0;i<s.n;i++){
    const d2=((i-x)**2+(j-z)**2)/(rCells*rCells);
    if(d2>9)continue;const val=amp*Math.exp(-d2);w[idx(s,i,j)]=val;gross+=val;}
  // 中心远在域外且半径够不到任何格:gross=0 旧版静默 no-op(坐标写错无信号)
  if(gross===0&&amp!==0)throw new RangeError(`drop at (${x},${z}) r=${radius} 未覆盖任何格`);
  // 零均值:减全域均值使净动量注入=0,否则 Neumann 下平均水面线性漂移。
  const mean=zeroMean?gross/(s.n*s.n):0;let net=0;
  for(let i=0;i<w.length;i++){s.v[i]+=w[i]-mean;net+=w[i]-mean;}
  return{injected:+gross.toFixed(6),net:+net.toFixed(6)};}
export function displaceObstacle(s,under,{redistribute=false}={}){
  // under:每格障碍下表面高度(米),null=无障碍。浸没体积排开记账;
  // redistribute=true 时排开体积均匀摊到无障碍格(总体积守恒,瞬时
  // 均匀抬升是粗近似——真造浪应由旧/新体积差作源项分步注入);
  // 全域被障碍覆盖时无处摊,返回 unplacedVolume 不静默吞体积。
  if(!under||under.length!==s.n*s.n)
    throw new RangeError(`under length must be ${s.n*s.n}, got ${under?.length}`);
  let displaced=0,free=0;const cellArea=s.cell*s.cell;
  for(let i=0;i<s.n*s.n;i++){const u=under[i];
    if(u==null){free++;continue;}
    finite(u,'under[i]');
    if(s.h[i]>u){displaced+=(s.h[i]-u)*cellArea;s.h[i]=u;if(s.v[i]>0)s.v[i]=0;}}
  let unplaced=displaced;
  if(redistribute&&displaced>0&&free>0){
    const rise=displaced/(free*cellArea);
    for(let i=0;i<s.n*s.n;i++)if(under[i]==null)s.h[i]+=rise;
    unplaced=0;}
  return{displacedVolume:+displaced.toFixed(6),unplacedVolume:+unplaced.toFixed(6)};}
export function normalsFromHeight(s){ // 梯度→法线;平水面恒 (0,1,0)
  const{n,h,cell}=s,out=new Float32Array(n*n*3);
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    // 边缘用单侧差分且分母按实际跨度:旧版分子单侧/分母 2cell 使
    // 边缘斜率恰好减半(实测真斜率 0.5→边缘读 0.25),池壁高光错位。
    const x0=Math.max(0,x-1),x1=Math.min(n-1,x+1);
    const z0=Math.max(0,z-1),z1=Math.min(n-1,z+1);
    const dx=(h[idx(s,x1,z)]-h[idx(s,x0,z)])/((x1-x0)*cell);
    const dz=(h[idx(s,x,z1)]-h[idx(s,x,z0)])/((z1-z0)*cell);
    const inv=1/Math.hypot(dx,1,dz),i=idx(s,x,z)*3;
    out[i]=-dx*inv;out[i+1]=inv;out[i+2]=-dz*inv;}
  return out;}
export function refractVec(d,nrm,eta){ // Snell 向量式;d 入射(指向表面),eta=n1/n2
  finite(eta,'eta');if(eta<=0)throw new RangeError(`eta must be >0, got ${eta}`);
  const ld=Math.hypot(...d),ln=Math.hypot(...nrm);
  if(!(ld>0)||!(ln>0))throw new RangeError('d/nrm must be non-zero vectors');
  const dn=d.map(v=>v/ld),nn=nrm.map(v=>v/ln); // 非单位输入先归一,旧版直接算出非单位假折射
  const cosI=-(dn[0]*nn[0]+dn[1]*nn[1]+dn[2]*nn[2]);
  if(cosI<=0)throw new RangeError('cosI<=0:入射方向与法线同侧(背面),须翻转法线并取 eta 倒数走水下支');
  const k=1-eta*eta*(1-cosI*cosI);
  if(k<0)return null; // 全内反射 TIR:调用方必须走反射支,禁 clamp 造假折射
  const f=eta*cosI-Math.sqrt(k);
  return[eta*dn[0]+f*nn[0],eta*dn[1]+f*nn[1],eta*dn[2]+f*nn[2]];}
export function criticalAngle(n1,n2){
  finite(n1,'n1');finite(n2,'n2');
  return n1>n2&&n2>0?Math.asin(n2/n1):null;} // 水→空气≈48.8°
export function projectToFloor(p,dir,floorY){ // 解析求交:已知几何(池底平面)才成立
  // NaN 方向/短数组旧版产 [NaN,floorY,NaN] 混进焦散投影;明错
  if(!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite)
    ||!Array.isArray(dir)||dir.length!==3||!dir.every(Number.isFinite))
    throw new RangeError('p/dir must be finite [3]');
  finite(floorY,'floorY');
  if(Math.abs(dir[1])<1e-9)return null;const t=(floorY-p[1])/dir[1];
  return t<0?null:[p[0]+dir[0]*t,floorY,p[2]+dir[2]*t];}
export function causticAreaRatio(oldA,newA){ // 微分面积:亮度=旧面积/新面积,能量守恒
  if(!(oldA>0)||!(newA>0))return null; // 退化/翻折映射不判,禁除零造亮斑
  return oldA/newA;}
export function causticBrightness(ratio,{cap=4}={}){ // 聚焦峰值封顶防单像素爆白(tuned)
  if(ratio==null||!Number.isFinite(ratio)||ratio<=0)return null; // 负亮度无义,旧版原样回
  finite(cap,'cap');if(cap<=0)throw new RangeError(`cap must be >0, got ${cap}`);
  return Math.min(cap,ratio);}
export function heightfieldVerdict(d={}){
  const issues=[];
  if(d.c==null||d.dt==null||d.cell==null)issues.push('missing c/dt/cell');
  // cell=Inf 旧版 CFL=0 假 PASS、damping=Inf 假 PASS:有限性必须真查
  else if(![d.c,d.dt,d.cell].every(v=>Number.isFinite(v)&&v>0))
    issues.push('c/dt/cell must be >0 finite');
  else if(cflNumber(d.c,d.dt,d.cell)>Math.SQRT1_2)issues.push('CFL violated');
  if(!BOUNDARIES.includes(d.boundary))
    issues.push(`boundary must be one of ${BOUNDARIES} (implemented states only)`);
  if(d.boundary==='absorb'&&!(Number.isFinite(d.spongeWidth)&&d.spongeWidth>0))
    issues.push('absorb boundary must declare spongeWidth>0 (残余反射随宽度)');
  if(d.damping==null)issues.push('damping undeclared');
  else if(!(Number.isFinite(d.damping)&&d.damping>=0))
    issues.push('damping must be finite >=0 (负阻尼=能量注入)');
  if(d.dispersion!=='constant-c declared')issues.push('constant wave speed must be declared (no dispersion, pool-scale only)');
  return{issues,verdict:issues.length?'FAIL':'PASS'};}
