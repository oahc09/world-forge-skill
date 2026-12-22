// detail/shot-elements @bound 分镜头渲染元素缺口核:光晕/参数曲面/裁剪构建/嵌套介质/液滴/VAT/体积降级/转场/SDF文字
// 病灶:分镜头表六类元素多已覆盖,但镜头光晕/参数曲面/裁剪平面构建/嵌套介质色散/
// 液滴弯月面/VAT烘焙/体积降级预算/NPR-PBR转场/SDF文字只有提及无可执行核,执行靠临场发挥。
// 原理:解析几何与物理公式原创实现(鬼影轴线/Cauchy色散/Snell链/球冠/Bond数/打包量化/
// Beer透射率/覆盖守恒),实时降级给可测预算而非口号。见 spec/shot-element-mechanisms.md。
// 输入纪律(2026-12-22 深挖):数值核域外/NaN 抛 Error 明错,不产 NaN/负字节/假 PASS;
// verdict/declare 收集问题判 FAIL/PARTIAL。物理量域按公式定义域收紧(见各核注释)。
// fin 拒 ±Inf:旧版 strength=Inf 产 NaN 强度、bond L 极大 bo=Inf 照常分档。
const fin=(v,n)=>{if(!Number.isFinite(v))throw new Error(`shot-elements: ${n} 须有限数`);return v;};
const pos=(v,n)=>{fin(v,n);if(!(v>0))throw new Error(`shot-elements: ${n} 须>0`);return v;};
const nonNeg=(v,n)=>{fin(v,n);if(!(v>=0))throw new Error(`shot-elements: ${n} 须>=0`);return v;};
const intIn=(v,n,lo,hi)=>{if(!Number.isInteger(v)||v<lo||v>hi)
  throw new Error(`shot-elements: ${n} 须整数∈[${lo},${hi}]`);return v;};
const clamp01=v=>{if(typeof v!=='number'||Number.isNaN(v))
  throw new Error('shot-elements: clamp01入参 须为数(非NaN)');
  return Math.min(1,Math.max(0,v));}; // 声明钳制量 ±Inf 钳端点
const smooth=(a,b,x)=>{const t=clamp01((x-a)/(b-a));return t*t*(3-2*t);};

// --- 镜头光晕:鬼影沿 光源->画面中心 轴线分布,强度随离轴衰减,色差径向偏移 ---
export function lensFlareGhosts(lightUV,{count=5,aperture=6,strength=1}={}){
  // lightUV:[0,1]^2 可出框(出框是合法态,鬼影仍算,强度衰减);count=0 只剩横条合法。
  // aperture=光圈叶片数=sides,须整数>=3;strength<0 旧版产负强度。
  if(!Array.isArray(lightUV)||lightUV.length!==2)throw new Error('shot-elements: lightUV 须[2]');
  fin(lightUV[0],'lightUV[0]');fin(lightUV[1],'lightUV[1]');
  intIn(count,'count',0,256);intIn(aperture,'aperture',3,64);nonNeg(strength,'strength');
  const c=[0.5,0.5],d=[c[0]-lightUV[0],c[1]-lightUV[1]];
  const offAxis=Math.hypot(lightUV[0]-c[0],lightUV[1]-c[1]);
  const ghosts=[];
  for(let i=0;i<count;i++){
    const k=0.35+i*0.55; // 起始带 tuned:首鬼影近中心,后续等距外推
    ghosts.push({uv:[+(c[0]+d[0]*k).toFixed(4),+(c[1]+d[1]*k).toFixed(4)],
      radius:+(0.03+0.012*i).toFixed(4),sides:aperture,
      intensity:+(strength*Math.exp(-2.2*offAxis)/(1+i*0.9)).toFixed(4),
      chroma:+(0.004*(i+1)).toFixed(4)}); // 径向色差随鬼影序增
  }
  // 变形宽银幕横向光条:强度只随光源入框程度,不随鬼影
  const streak=+(strength*smooth(0.9,0.35,offAxis)).toFixed(4);
  return{ghosts,streak,offAxis:+offAxis.toFixed(4)};
}

// --- 参数曲面:Torus Knot 中心线+平行移动标架管面(通用参数网格的解析实例) ---
const knotParams=o=>{const{p=2,q=3,R=1,r=0.35}=o||{};
  // p/q 须正整数:非整数曲线不闭合(实测 p=2.5 首尾缝 2.7);gcd(p,q)>1 时
  // 单参数曲线提前闭合重描同一分量(链环需多分量),本核不冒充多分量,调用方自查。
  intIn(p,'p',1,64);intIn(q,'q',1,64);pos(R,'R');nonNeg(r,'r');return{p,q,R,r};};
export function torusKnotPoint(t,{p=2,q=3,R=1,r=0.35}={}){
  fin(t,'t');({p,q,R,r}=knotParams({p,q,R,r}));
  const a=p*t,b=q*t,rad=R+r*Math.cos(b);
  return[rad*Math.cos(a),rad*Math.sin(a),r*Math.sin(b)];
}
export function torusKnotTube(t,theta,{p=2,q=3,R=1,r=0.35,tube=0.12}={}){
  fin(t,'t');fin(theta,'theta');nonNeg(tube,'tube');
  const c=torusKnotPoint(t,{p,q,R,r}),e=1e-4;
  const c2=torusKnotPoint(t+e,{p,q,R,r});
  let T=[c2[0]-c[0],c2[1]-c[1],c2[2]-c[2]];
  const tl=Math.hypot(...T);if(!(tl>0))throw new Error('shot-elements: 中心线切向退化');
  T=T.map(v=>v/tl);
  // 参考向量取径向,避免 Frenet 拐点翻转;N=normalize(ref-(ref·T)T)。
  // 退化兜底:ref 近平行 T 时旧版 N 归零、管面塌到中心线;现换最不对齐坐标轴。
  let ref=[Math.cos(p*t),Math.sin(p*t),0];
  const mkN=rf=>{const d=rf[0]*T[0]+rf[1]*T[1]+rf[2]*T[2];
    const n=rf.map((v,i)=>v-d*T[i]);return[n,Math.hypot(...n)];};
  let[N,nl]=mkN(ref);
  if(nl<1e-6){const ax=[0,1,2].sort((i,j)=>Math.abs(T[i])-Math.abs(T[j]))[0];
    ref=[0,0,0];ref[ax]=1;[N,nl]=mkN(ref);}
  N=N.map(v=>v/nl);
  const B=[T[1]*N[2]-T[2]*N[1],T[2]*N[0]-T[0]*N[2],T[0]*N[1]-T[1]*N[0]];
  const co=Math.cos(theta),si=Math.sin(theta);
  return c.map((v,i)=>+(v+tube*(co*N[i]+si*B[i])).toFixed(6));
}
export function parametricGrid(nu,nv,fn){ // 通用参数网格:顶点+索引,接缝靠 fn 周期性
  intIn(nu,'nu',1,4096);intIn(nv,'nv',1,4096);
  if(typeof fn!=='function')throw new Error('shot-elements: fn 须函数');
  if((nu+1)*(nv+1)>4194304)throw new Error('shot-elements: 网格顶点>4M,分块');
  const pos=[];for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
    const v=fn(i/nu,j/nv);
    // fn 产 NaN/非数组旧版静默进网格,渲染端才爆;此处明错定位到参数域
    if(!Array.isArray(v)||!v.length||v.some(x=>!Number.isFinite(x)))
      throw new Error(`shot-elements: fn(${i/nu},${j/nv}) 须有限数数组`);
    pos.push(v);}
  const idx=[];for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){
    const a=j*(nu+1)+i,b=a+1,c=a+nu+1,d=c+1;idx.push(a,c,b,b,c,d);}
  return{positions:pos,indices:idx,vertexCount:pos.length};
}

// --- 裁剪平面程序化构建:平面扫过 + 实例错峰,覆盖率可测 ---
const checkItems=(items,axis)=>{
  if(!Array.isArray(items)||!items.length)throw new Error('shot-elements: items 须非空数组');
  intIn(axis,'axis',0,2);
  for(const it of items){if(!it||!Array.isArray(it.center)||it.center.length!==3
      ||!it.center.every(v=>Number.isFinite(v)))throw new Error('shot-elements: item.center 须有限[3]');
    pos(it.size,'item.size');}};
export function clipBuildPlan(items,{axis=1,durationSec=4,stagger=0.6}={}){
  // items:[{center:[x,y,z],size}] 平面沿 axis 从 min-size 扫到 max+size。
  // stagger∈[0,1]:旧版 stagger=2 排程 startSec 冲出[-0.67,4.67] 越界 duration。
  checkItems(items,axis);pos(durationSec,'durationSec');
  fin(stagger,'stagger');if(stagger<0||stagger>1)throw new Error('shot-elements: stagger∈[0,1]');
  const lo=Math.min(...items.map(it=>it.center[axis]-it.size/2));
  const hi=Math.max(...items.map(it=>it.center[axis]+it.size/2));
  const order=[...items].sort((a,b)=>a.center[axis]-b.center[axis]);
  return{lo:+lo.toFixed(4),hi:+hi.toFixed(4),durationSec,
    schedule:order.map((it,i)=>({id:it.id??i,
      startSec:+(durationSec*(1-stagger)*((it.center[axis]-lo)/Math.max(hi-lo,1e-9))
        +durationSec*stagger*(items.length>1?i/(items.length-1):0)).toFixed(3)}))};
}
export function clipPlaneAt(plan,tSec){ // 平面位置:线性扫过,端点闭合
  if(!plan||!Number.isFinite(plan.lo)||!Number.isFinite(plan.hi))
    throw new Error('shot-elements: plan.lo/hi 须有限');
  pos(plan.durationSec,'plan.durationSec');
  if(typeof tSec!=='number'||Number.isNaN(tSec))throw new Error('shot-elements: tSec 须为数');
  const k=clamp01(tSec/plan.durationSec);
  return+(plan.lo+(plan.hi-plan.lo)*k).toFixed(4);
}
export function clipCoverage(items,plane,{axis=1}={}){ // 已揭示体积分数(盒近似)
  checkItems(items,axis);
  if(typeof plane!=='number'||Number.isNaN(plane))throw new Error('shot-elements: plane 须为数');
  let tot=0,vis=0;
  for(const it of items){const v=it.size**3;tot+=v;
    vis+=v*clamp01((plane-(it.center[axis]-it.size/2))/it.size);}
  return +(vis/tot).toFixed(4);
}

// --- 嵌套介质 + 物理色散:Cauchy IOR(λ)=A+B/λ²,Snell 链 + Beer 逐层 ---
export function cauchyIOR(lambdaNm,{A=1.5046,B=4200}={}){ // 冕牌玻璃量级 measured 起始带
  // λ<=0 无义(旧版 λ=0 产 Inf、λ<0 因平方冒充正波长);B<0 反常色散不在本模型内。
  pos(lambdaNm,'lambdaNm');pos(A,'A');nonNeg(B,'B');
  return+(A+B/(lambdaNm*lambdaNm)).toFixed(6);
}
export function snellChain(theta0Deg,layers,{incidentIor=1}={}){
  // layers:[{ior,thicknessM,sigma:[r,g,b]}] 入射角对法线;返回逐层折射角/全反射/透射率。
  // 平面链不变量 ior·sinθ=incidentIor·sinθ0:incidentIor=1(空气入射)且各层
  // ior>=1 时 TIR 数学上不可能,真实液滴 TIR 来自曲面法线变化,不在本核内——
  // 旧版无此声明易误读为已覆盖。incidentIor>1 表示光线已在介质内,此时 TIR 可达可测。
  fin(theta0Deg,'theta0Deg');
  if(theta0Deg<0||theta0Deg>90)throw new Error('shot-elements: theta0Deg∈[0,90]');
  pos(incidentIor,'incidentIor');
  if(!Array.isArray(layers))throw new Error('shot-elements: layers 须数组');
  let theta=theta0Deg*Math.PI/180,iorPrev=incidentIor;const out=[];let T=[1,1,1];
  for(const L of layers){
    if(!L)throw new Error('shot-elements: layer 须对象');
    pos(L.ior,'layer.ior');nonNeg(L.thicknessM,'layer.thicknessM');
    if(L.sigma!=null&&(!Array.isArray(L.sigma)||L.sigma.length!==3
      ||L.sigma.some(v=>!(v>=0)||!Number.isFinite(v))))
      throw new Error('shot-elements: sigma 须有限非负[3]');
    const s=iorPrev/L.ior*Math.sin(theta);
    if(s>1){out.push({tir:true,thetaDeg:null});return{layers:out,transmittance:[0,0,0],tir:true};}
    theta=Math.asin(s);iorPrev=L.ior;
    const path=L.thicknessM/Math.max(Math.cos(theta),1e-6);
    T=T.map((v,i)=>v*Math.exp(-(L.sigma?.[i]??0)*path)); // Beer-Lambert
    out.push({tir:false,thetaDeg:+(theta*180/Math.PI).toFixed(3),pathM:+path.toFixed(5)});
  }
  return{layers:out,transmittance:T.map(v=>+v.toFixed(5)),tir:false};
}
export function dispersionSpread(thetaDeg,thicknessM,mat={}){
  // 红/绿/蓝三波长出射横向偏移差(平板近似):色散量级可测,spread=0 须回白。
  // 平板出射光与入射平行,偏移差是横移非角分离;曲面/棱镜角色散不在本近似内。
  fin(thetaDeg,'thetaDeg');
  if(thetaDeg<0||thetaDeg>90)throw new Error('shot-elements: thetaDeg∈[0,90]');
  nonNeg(thicknessM,'thicknessM');
  const off=lam=>{const n=cauchyIOR(lam,mat);
    const t=Math.asin(Math.sin(thetaDeg*Math.PI/180)/n);
    return thicknessM*Math.tan(t);};
  const r=off(656),g=off(587),b=off(486);
  return{offsetM:{r:+r.toFixed(6),g:+g.toFixed(6),b:+b.toFixed(6)},
    spreadM:+Math.abs(b-r).toFixed(6)};
}
export function nestedDowngrade({layers=2,dispersion=true,budgetMs=2}={}){
  // 实时降级阶梯:多反弹光追 -> 单次折射+屏幕色散 -> 预计算 LUT。
  // estMs 为 tuned 起始带,不随分辨率/层数缩放,不得当实测帧时(PARTIAL 保留)。
  intIn(layers,'layers',1,64);nonNeg(budgetMs,'budgetMs');
  // overBudget:连最便宜路线 estMs 都超 budget 时明示,旧版 budget=0.1 仍只报
  // PARTIAL 看不出预算本身不可达。estMs 为 tuned 起始带,overBudget 同为估算。
  if(layers<=1&&!dispersion)return{route:'single-refraction',estMs:0.4,
    verdict:'PASS',overBudget:0.4>budgetMs};
  if(budgetMs>=1.2)return{route:'single+screen-dispersion',estMs:0.9,
    verdict:'PASS',overBudget:false};
  return{route:'precomputed-lut',estMs:0.2,verdict:'PARTIAL',overBudget:0.2>budgetMs,
    note:'视角相关折射丢失,仅静态/慢速镜头'};
}

// --- 液滴表面张力/弯月面:球冠 + Bond 数判形 ---
export function dropletCap(volumeM3,contactAngleDeg){
  // 球冠:V=πh²(R-h/3),h=R(1-cosθ),底半径 a=R sinθ;由 V 反解 R。
  // θ∈(0,180) 开区间:θ→0 膜状铺展 R 发散、θ→180 点接触,两端病态抛错而非产 Inf/负半径。
  pos(volumeM3,'volumeM3');fin(contactAngleDeg,'contactAngleDeg');
  if(contactAngleDeg<=0||contactAngleDeg>=180)
    throw new Error('shot-elements: contactAngleDeg∈(0,180)');
  const th=contactAngleDeg*Math.PI/180,c=Math.cos(th);
  const k=Math.PI*(1-c)**2*(2+c)/3; // V=k R³
  const R=Math.cbrt(volumeM3/k),h=R*(1-c),a=R*Math.sin(th);
  const sig=v=>+v.toPrecision(6); // 微米尺度禁用 toFixed(6) 会归零
  return{sphereR:sig(R),heightM:sig(h),baseRadiusM:sig(a)};
}
export function bondNumber({rho=1000,g=9.81,L=0.001,gamma=0.072}={}){
  pos(rho,'rho');pos(g,'g');nonNeg(L,'L');pos(gamma,'gamma');
  const bo=rho*g*L*L/gamma; // Bo<<1 表面张力主导(球冠),Bo>>1 重力压扁
  if(!Number.isFinite(bo))throw new Error('shot-elements: Bond 数溢出(L 过大)');
  return{bo:+bo.toFixed(4),regime:bo<0.1?'capillary':bo<10?'transition':'gravity'};
}
export function meniscusRise({gamma=0.072,rho=1000,g=9.81,contactAngleDeg=20}={}){
  // 毛细长度 λc=√(γ/ρg);爬壁高度量级 ~λc·√(1-sinθ)(起始带 approx,非 Young-Laplace 解)
  pos(gamma,'gamma');pos(rho,'rho');pos(g,'g');fin(contactAngleDeg,'contactAngleDeg');
  if(contactAngleDeg<0||contactAngleDeg>180)
    throw new Error('shot-elements: contactAngleDeg∈[0,180]');
  const lc=Math.sqrt(gamma/(rho*g));
  return{capillaryLengthM:+lc.toFixed(6),
    riseM:+(lc*Math.sqrt(Math.max(0,1-Math.sin(contactAngleDeg*Math.PI/180)))).toFixed(6)};
}

// --- VAT 顶点动画贴图:离线流体/液滴烘焙的打包与量化误差预算 ---
export function vatLayout({vertices,frames,channels=3,bytesPerChannel=2}={}){
  // 贴图:宽=顶点数,高=帧数;位置需 bounds 归一化,法线另占一张。
  // 超 4096 不等于不可用:附 tileCols/tileRows 给宿主分块图集路线(旧版只有 fits4k 死判)。
  intIn(vertices,'vertices',1,1e9);intIn(frames,'frames',1,1e9);
  intIn(channels,'channels',1,4);intIn(bytesPerChannel,'bytesPerChannel',1,4);
  const texW=vertices,texH=frames;
  const bytes=texW*texH*channels*bytesPerChannel*2; // pos+normal 两张
  if(!Number.isSafeInteger(bytes))throw new Error('shot-elements: VAT 字节数超安全整数');
  return{texW,texH,bytes,mb:+(bytes/1048576).toFixed(3),
    fits4k:texW<=4096&&texH<=4096,
    tileCols:Math.ceil(texW/4096),tileRows:Math.ceil(texH/4096)};
}
export function vatQuantError({rangeM=2,bits=16}={}){
  pos(rangeM,'rangeM');intIn(bits,'bits',1,32);
  const step=rangeM/(2**bits-1);
  return{stepM:+step.toExponential(3),maxErrM:+(step/2).toExponential(3),
    verdict:step/2<0.001?'PASS':'PARTIAL'}; // 毫米级以下肉眼不可辨(起始带)
}
export function vatSample(framesData,t01){ // 帧间线性插值,端点闭合(循环烘焙)
  if(!Array.isArray(framesData)||!framesData.length)
    throw new Error('shot-elements: framesData 须非空数组');
  const w=Array.isArray(framesData[0])?framesData[0].length:0;
  if(!w||framesData.some(f=>!Array.isArray(f)||f.length!==w
    ||f.some(v=>!Number.isFinite(v))))
    throw new Error('shot-elements: 每帧须等长有限数组');
  const n=framesData.length,f=clamp01(t01)*(n-1),i=Math.floor(f),k=f-i;
  const a=framesData[i],b=framesData[Math.min(i+1,n-1)];
  return a.map((v,j)=>+(v+(b[j]-v)*k).toFixed(6));
}

// --- 异质体积降级:低分辨率体积纹理 + TAA 重投影预算,透射率解析核 ---
export function volumeTransmittance(samples){ // samples:[{sigma,stepM}] Beer 积分
  if(!Array.isArray(samples))throw new Error('shot-elements: samples 须数组');
  let tau=0;for(const s of samples){nonNeg(s?.sigma,'sigma');nonNeg(s?.stepM,'stepM');
    tau+=s.sigma*s.stepM;}
  return{tau:+tau.toFixed(4),transmittance:+Math.exp(-tau).toFixed(5)};
}
export function volumeDowngrade({screenW=1920,screenH=1080,steps=64,scale=0.25,historyWeight=0.9}={}){
  // scale∈(0,1]:旧版 scale=0 产 0x0 渲染却 PASS;historyWeight∈[0,1):
  // =1 时等效步数发散(永不更新的历史),>1 产负步数仍 PASS,均抛错。
  intIn(screenW,'screenW',1,65536);intIn(screenH,'screenH',1,65536);
  intIn(steps,'steps',1,100000);fin(scale,'scale');fin(historyWeight,'historyWeight');
  if(scale<=0||scale>1)throw new Error('shot-elements: scale∈(0,1]');
  if(historyWeight<0||historyWeight>=1)throw new Error('shot-elements: historyWeight∈[0,1)');
  // 极小 scale×小屏旧版 render 0x0、samples=0 仍 PASS(假降级);渲染目标最小 1px
  const renderW=Math.max(1,Math.round(screenW*scale));
  const renderH=Math.max(1,Math.round(screenH*scale));
  const samples=renderW*renderH*steps;
  return{renderW,renderH,
    samplesPerFrame:samples,historyWeight,
    effectiveSteps:+(steps/(1-historyWeight)).toFixed(1), // TAA 累积等效步数(静止)
    verdict:scale<=0.5&&historyWeight>=0.8?'PASS':'PARTIAL',
    note:'运动时历史失效,等效步数回落到 steps 本身'};
}

// --- 镜头转场:NPR->PBR / SDF 形变混合,覆盖守恒 ---
export function shotTransition(t01,{mode='npr-pbr'}={}){
  if(typeof mode!=='string'||!mode)throw new Error('shot-elements: mode 须非空串');
  const t=clamp01(t01),e=t*t*(3-2*t); // smoothstep 权重,两端纯态
  return{mode,fromWeight:+(1-e).toFixed(4),toWeight:+e.toFixed(4),
    sum:+((1-e)+e).toFixed(4),pure:t===0||t===1};
}
export function sdfMorphCoverage(dA,dB,t01){ // SDF 线性混合等值面:覆盖不塌陷判据
  fin(dA,'dA');fin(dB,'dB');
  const d=dA+(dB-dA)*clamp01(t01);
  return{d:+d.toFixed(5),inside:d<0,
    note:'混合 SDF 非真距离,细颈处可能断裂,须灰模帧核查'};
}

// --- SDF/MSDF 文字:距离场覆盖率抗锯齿 ---
export function sdfTextCoverage(distPx,{pxRange=4}={}){
  // distPx:到字形边缘有符号屏幕像素距离(内正);覆盖=1px 宽 AA 斜坡 clamp01(0.5+d)。
  // pxRange 是距离纹理解码量程(生成端参数),只作质量门,不缩放覆盖斜坡——
  // 旧版未声明此分工,易误读 pxRange 应改变 coverage。pxRange<2 距离量化过粗 PARTIAL。
  if(typeof distPx!=='number'||Number.isNaN(distPx))
    throw new Error('shot-elements: distPx 须为数(非NaN)'); // ±Inf 覆盖饱和钳端点
  pos(pxRange,'pxRange');
  return{coverage:+clamp01(0.5+distPx).toFixed(4),pxRange,
    verdict:pxRange>=2?'PASS':'PARTIAL'};
}
export function msdfMedian(rgb){ // MSDF 三通道中值重建真距离,保尖角
  if(!Array.isArray(rgb)||rgb.length!==3||rgb.some(v=>!Number.isFinite(v)))
    throw new Error('shot-elements: msdfMedian 须有限[3]');
  const s=[...rgb].sort((a,b)=>a-b);return s[1];
}

// --- declare 审计 ---
export function shotElementsDeclareVerdict(d={}){
  const miss=[];
  if(d.flare&&!(Number.isInteger(d.flare.ghosts)&&d.flare.ghosts>=1))miss.push('flare.ghosts');
  if(d.nested&&!(Number.isInteger(d.nested.layers)&&d.nested.layers>=1))miss.push('nested.layers');
  if(d.nested&&d.nested.dispersion&&!d.nested.downgrade)miss.push('nested.downgrade');
  if(d.droplet&&!(d.droplet.contactAngleDeg>0&&d.droplet.contactAngleDeg<180))miss.push('droplet.contactAngleDeg');
  if(d.vat&&!(Number.isInteger(d.vat.frames)&&d.vat.frames>=2))miss.push('vat.frames');
  if(d.volume&&!(Number.isFinite(d.volume.scale)&&d.volume.scale>0&&d.volume.scale<=1))miss.push('volume.scale');
  if(d.transition&&!(typeof d.transition.mode==='string'&&d.transition.mode))miss.push('transition.mode');
  if(d.text&&!(Number.isFinite(d.text.pxRange)&&d.text.pxRange>=2))miss.push('text.pxRange');
  return{verdict:miss.length?'FAIL':'PASS',missing:miss};
}
