// detail/perceptual-kernels @bound 感知世界四机制:分层交接/相位时钟/光谱色散/感知波场
// 病灶:hero与远景层打架、循环作品首尾跳变、虹彩靠贴渐变、视听事件各自定义时序不同步。
// 原理:交接半径权重+预乘透射率合成;单相位φ纯函数+谐波分潮;波长错位采样涌现虹彩;
// 事件波包单一场多投影(几何/相机/音频同采样,延迟=距离/速度)。见 spec/perceptual-world-mechanisms.md。
// 输入纪律(2026-12-22 深挖):数值核对域外/NaN 抛 Error 明错,不静默产 NaN/假 PASS;
// clamp 只保留给规格声明的钳制量(coverage/T/spread/u 等,±Inf 钳到端点);
// verdict/declare 核不抛错,收集问题判 FAIL。无许可证来源只学思想,常量为本包 tuned。
// fin 拒 ±Inf:旧版只拒 NaN,phaseClock(Inf)/tideHeight(Inf)/wavePacket(t=Inf)
// 静默产 NaN 且 state/arrived 照常报(假信号)。声明钳制量走 clamp01,±Inf 钳端点。
const fin=(v,n)=>{if(!Number.isFinite(v))throw new Error(`perceptual: ${n} 须有限数`);return v;};
const pos=(v,n)=>{fin(v,n);if(!(v>0))throw new Error(`perceptual: ${n} 须>0`);return v;};
const nonNeg=(v,n)=>{fin(v,n);if(!(v>=0))throw new Error(`perceptual: ${n} 须>=0`);return v;};
const clamp01=v=>{if(typeof v!=='number'||Number.isNaN(v))
  throw new Error('perceptual: clamp01入参 须为数(非NaN)');return Math.min(1,Math.max(0,v));};
const smooth=(a,b,x)=>{const t=clamp01((x-a)/(b-a));return t*t*(3-2*t);};

// --- cloud-atlas 方法论:hero 实例层 + 程序化远景 + 交接半径 ---
export function handoffWeight(distM,{clearRadiusM=13500,coverage=0.5,altitudeM=2}={}){
  // 程序化远景层权重:clearRadius 内让位给 hero;阴天/高空 hero 淡出→远景权重回升
  // 边界:dist<0 无物理义抛错;clearRadius<=0 交接带退化(旧版 smooth 除零产 NaN)抛错;
  // coverage/altitude 按声明钳制(coverage 钳[0,1],altitude 负值等同地面)。
  nonNeg(distM,'distM');pos(clearRadiusM,'clearRadiusM');fin(altitudeM,'altitudeM');
  const spatial=smooth(clearRadiusM*0.55,clearRadiusM,distM);
  const heroFade=(1-smooth(0.85,1,clamp01(coverage)))*(1-smooth(3000,5500,altitudeM));
  return{farWeight:+(1-(1-spatial)*heroFade).toFixed(4),heroFade:+heroFade.toFixed(4)};
}
export function premultipliedOver(heroRGB,heroT,farRGB){ // L=hero+T*far,能量账不双计
  // 失败模式:两数组不等长旧版逐项产 NaN 混进画面;此处明错。T 声明钳[0,1]。
  if(!Array.isArray(heroRGB)||!Array.isArray(farRGB)||!heroRGB.length
    ||heroRGB.length!==farRGB.length)
    throw new Error('perceptual: premultipliedOver 两色数组须等长非空');
  const T=clamp01(heroT);
  return heroRGB.map((c,i)=>+(fin(c,'heroRGB')+T*fin(farRGB[i],'farRGB')).toFixed(5));
}
export function weatherChannels({coverage=0.5,breaks=0.3,height=0.5,type=0.5}={}){
  // 四通道契约 + holeSeal 耦合:覆盖>0.89 破洞封死(起始带 tuned);四通道声明钳[0,1]
  const cov=clamp01(coverage),seal=smooth(0.89,1,cov);
  return{coverage:cov,breaks:+(clamp01(breaks)*(1-seal)).toFixed(4),
    height:clamp01(height),type:clamp01(type),holeSeal:+seal.toFixed(4)};
}
export function recipeSeedDerive(seed,n=4){ // Mulberry32 派生表:同 seed 深相等
  // seed 须整数(负数按 uint32 回绕,确定性不变);n 正整数有界防误传巨值挂死
  if(!Number.isInteger(seed))throw new Error('perceptual: seed 须整数');
  if(!Number.isInteger(n)||n<1||n>100000)throw new Error('perceptual: n 须整数∈[1,100000]');
  let a=seed>>>0;const out=[];
  for(let i=0;i<n;i++){a=(a+0x6D2B79F5)>>>0;let t=a;
    t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);
    out.push(+(((t^(t>>>14))>>>0)/4294967296).toFixed(6));}
  return out;
}

// --- tideclock 方法论:单相位时钟 + 谐波分潮 + 循环闭合 ---
export function phaseClock(tSec,periodSec,phase0=0){
  // period<=0 无相位义(旧版产 NaN 或反向相位冒充正常);t 可负(回绕到[0,1))。
  // 边界:|t/period| 极大时双精度相位分辨率退化,长时运行应以周期数取模后再传入。
  fin(tSec,'tSec');pos(periodSec,'periodSec');fin(phase0,'phase0');
  const phi=((tSec/periodSec+phase0)%1+1)%1;
  return{phi:+phi.toFixed(6),dayHour:+(phi*24).toFixed(3)};
}
export const TIDE_CONSTITUENTS={M2:{periodH:12.4206},S2:{periodH:12},N2:{periodH:12.6583},
  K1:{periodH:23.9345},O1:{periodH:25.8193}}; // 天文周期 measured
export const PROVENANCE_KINDS=['measured','model','decorative'];
export function tideHeight(tH,constituents,provenance='decorative'){
  // h=H0+ΣA·cos(ωt-g);provenance 必须声明且只认三档,任意字符串旧版透传=可冒充数据
  fin(tH,'tH');
  if(!PROVENANCE_KINDS.includes(provenance))
    throw new Error(`perceptual: provenance 须∈${PROVENANCE_KINDS.join('|')}`);
  if(!Array.isArray(constituents)||!constituents.length)
    throw new Error('perceptual: constituents 须非空数组(空表=无潮汐声明,旧版报 slack 假信号)');
  let h=0,dh=0,maxRate=0;
  for(const c of constituents){pos(c?.periodH,'constituent.periodH');
    fin(c.ampM,'constituent.ampM');fin(c.phaseRad??0,'constituent.phaseRad');
    const w=2*Math.PI/c.periodH;
    h+=c.ampM*Math.cos(w*tH-(c.phaseRad||0));
    dh+=-c.ampM*w*Math.sin(w*tH-(c.phaseRad||0));
    maxRate+=Math.abs(c.ampM)*w;}
  // slack 绝对阈 0.01m/h 为 tuned:小振幅全程 slack、大振幅窗口极窄(实测 amp
  // 0.001/1/5m 的 slack 占比 100%/1.4%/0.2%),故附 rateRatio=|dh|/理论最大速率
  // 供调用方按相对量判憩流,不把绝对阈冒充普适。
  const state=Math.abs(dh)<0.01?'slack':dh>0?'flood':'ebb';
  return{heightM:+h.toFixed(4),rateMPerH:+dh.toFixed(4),
    rateRatio:maxRate?+(Math.abs(dh)/maxRate).toFixed(4):0,state,provenance};
}
export function loopClosureVerdict(home,end,tol=1e-3,{circularKeys=[]}={}){
  // 终帧状态=重入帧状态(机位/相位/电平)才算无缝,淡化不算。
  // 深挖修复:旧版只查 home 键(end 多键假PASS)、NaN 比较恒假(假PASS)、
  // 嵌套对象 Math.abs 得 NaN(假PASS)、空状态真空PASS。现递归比数值叶,
  // 键集须全等,非有限叶判 mismatch,空状态 FAIL(无状态可闭合≠闭合)。
  // circularKeys:相位类键按圆周距比(phi 0.999 vs 0.001 距 0.002 非 0.998)。
  const bad=[];
  // tol=NaN 时 d>tol 恒假全 PASS(假闭合);tol<0 恒 FAIL。非法 tol 本身判 FAIL。
  if(!(Number.isFinite(tol)&&tol>=0))return{verdict:'FAIL',mismatched:['<tol-invalid>']};
  if(!home||!end||typeof home!=='object'||typeof end!=='object'
    ||!Object.keys(home).length)return{verdict:'FAIL',mismatched:['<empty-or-invalid>']};
  const circ=new Set(circularKeys);
  const walk=(a,b,path)=>{
    if(typeof a==='number'||typeof b==='number'){
      if(typeof a!=='number'||typeof b!=='number'||!Number.isFinite(a)||!Number.isFinite(b)){bad.push(path);return;}
      let d=Math.abs(a-b);
      if(circ.has(path)||circ.has(path.split('.').pop()))
        d=Math.min(d,Math.abs(d-Math.round(d)));
      if(d>tol)bad.push(path);return;}
    if(a&&b&&typeof a==='object'&&typeof b==='object'){
      // 数组 vs 同键普通对象旧版 PASS:结构类型不同=状态形状漂移,判 mismatch
      if(Array.isArray(a)!==Array.isArray(b)){bad.push(path);return;}
      const ka=Object.keys(a),kb=Object.keys(b);
      for(const k of new Set([...ka,...kb])){
        if(!(k in a)||!(k in b))bad.push(path?`${path}.${k}`:k);
        else walk(a[k],b[k],path?`${path}.${k}`:k);}
      return;}
    if(a!==b)bad.push(path);};
  walk(home,end,'');
  return{verdict:bad.length?'FAIL':'PASS',mismatched:bad};
}

// --- tornasol 方法论:光谱错位采样 + 等值带缎带 + 尺度揭示 ---
export function spectralBands(spread,bands=10){
  // spread=0 各波长等权叠加→中性白;spread>0 边缘分离出虹彩(涌现非贴图)
  // weight 不再四舍五入:旧版 bands=3/6/7 权重和 0.9999/1.0002/1.0003,能量账不闭合
  if(!Number.isInteger(bands)||bands<1||bands>1024)
    throw new Error('perceptual: bands 须整数∈[1,1024]');
  const s=clamp01(spread);const out=[];
  for(let i=0;i<bands;i++){const u=bands===1?0.5:i/(bands-1);
    out.push({u:+u.toFixed(3),offset:+(s*(u-0.5)).toFixed(4),weight:1/bands});}
  const sum=out.reduce((a,b)=>a+b.weight,0);
  return{bands:out,weightSum:+sum.toFixed(6),isWhite:s===0};
}
export function levelSetWidth(fieldGrad,bandHalf=0.02){
  // 缎带=标量场零等值带,宽度由梯度决定:梯度陡→自动变细(扭转耦合)
  // 边界:梯度→0 等值带铺满全场(宽度发散是真信号,不钳);bandHalf<=0 无义抛错。
  fin(fieldGrad,'fieldGrad');pos(bandHalf,'bandHalf');
  const g=Math.max(1e-6,Math.abs(fieldGrad));
  return{width:+(2*bandHalf/g).toFixed(5),degenerate:Math.abs(fieldGrad)<1e-6};
}
export function scaleReveal(u,{h0=1/12,h1=7}={}){
  // 对数变焦:地面→星球靠距离揭示零形变;u∈[0,1] 节拍(声明钳制)
  // h0/h1 须正(h1<h0 为反向揭示合法);旧版 h0=0/h1<0 产 NaN。
  pos(h0,'h0');pos(h1,'h1');
  const h=h0*Math.pow(h1/h0,clamp01(u));
  return{height:+h.toFixed(4),logT:+clamp01(u).toFixed(3)};
}

// --- spider-view 方法论:感知波场 + 距离步态逆解 + 分层快门 ---
export function wavePacket(distM,tSec,{speedMps=0.04,freqHz=8,damp=1.2,t0=0}={}){
  // 事件波包:到达时间=t-r/v;几何/相机/音频同采样此场,延迟可测
  // 域:dist>=0,speed>0(旧版 speed<=0 产 Inf/负延迟冒充到达),damp>=0
  // (负阻尼=指数爆炸,旧版 t=100 amp~1e28),freq>=0。衰减律 1/(1+11r) 为 tuned。
  nonNeg(distM,'distM');fin(tSec,'tSec');pos(speedMps,'speedMps');
  nonNeg(freqHz,'freqHz');nonNeg(damp,'damp');fin(t0,'t0');
  if(!Number.isFinite(distM/speedMps))throw new Error('perceptual: delaySec 溢出');
  const tau=tSec-t0-distM/speedMps;
  if(tau<0)return{amp:0,arrived:false,delaySec:+(distM/speedMps).toFixed(4)};
  const amp=Math.exp(-damp*tau)/(1+11*distM)*Math.sin(2*Math.PI*freqHz*tau);
  return{amp:+amp.toFixed(5),arrived:true,delaySec:+(distM/speedMps).toFixed(4)};
}
export function gaitContacts(distanceFn,stepLenM,tMax,dt=0.001){
  // 距离定义步态,逆解接触时刻表:同一账本喂 IK/形变/声音。
  // 接触时刻量化到 dt 网格(真交叉在 (t-dt,t] 内,误差<dt,声明不冒充解析解)。
  // 深挖修复:距离跳变跨多步时旧版每 dt 只发一个,把 10 个接触摊到 10 个 dt
  // 伪造时序;现同一采样时刻补齐全部跨越。dt<=0 旧版死循环,步数有界防挂死。
  if(typeof distanceFn!=='function')throw new Error('perceptual: distanceFn 须函数');
  pos(stepLenM,'stepLenM');nonNeg(tMax,'tMax');pos(dt,'dt');
  const steps=Math.floor(tMax/dt);
  if(steps>5000000)throw new Error('perceptual: tMax/dt 过大(>5e6 步),加大 dt');
  const contacts=[];let next=stepLenM;
  for(let i=0;i<=steps;i++){const t=i*dt;const d=distanceFn(t);
    if(!Number.isFinite(d))throw new Error('perceptual: distanceFn 返回非有限');
    // 首采样已走距离 d(0)>0:旧版把已跨步全压到 t=0 伪造接触簇;
    // 跳过 t=0 前已跨越的步,首接触为其后第一个步界。
    if(i===0&&d>=next)next=(Math.floor(d/stepLenM)+1)*stepLenM;
    while(d>=next-1e-9){contacts.push(+t.toFixed(6));next+=stepLenM;}}
  return contacts;
}
export function layeredShutter(layers){
  // 每层独立曝光样本数:快主体长曝光、结构层短曝光,禁全画面统一模糊
  // 空层表旧版真空 PASS;samples 须正整数(1.5 个样本无义),name/reason 须非空串
  if(!Array.isArray(layers)||!layers.length)
    return{totalSamples:0,verdict:'FAIL',missingReason:['<empty>']};
  const total=layers.reduce((a,l)=>a+(Number.isInteger(l?.samples)?l.samples:0),0);
  const bad=layers.filter(l=>!l||!Number.isInteger(l.samples)||l.samples<1
    ||typeof l.name!=='string'||!l.name||typeof l.reason!=='string'||!l.reason)
    .map(l=>l?.name||'<unnamed>');
  return{totalSamples:total,verdict:bad.length?'FAIL':'PASS',missingReason:bad};
}
export function perceptualDeclareVerdict(d={}){
  // 六项须真声明:false/''/0 旧版只查 null 全假PASS。spectralSpread=0 是合法
  // 声明(无色散回白),但须有限非负;provenance 只认三档,防装饰冒充数据。
  const need=['handoff','phaseClock','provenance','loopHome','spectralSpread','perceptField'];
  const missing=need.filter(k=>{
    if(k==='spectralSpread')return !(typeof d[k]==='number'&&Number.isFinite(d[k])&&d[k]>=0);
    if(k==='provenance')return !PROVENANCE_KINDS.includes(d[k]);
    return d[k]==null||d[k]===false||d[k]===''||d[k]===0;}); // 0=未声明(spectralSpread 除外)
  return{missing,verdict:missing.length?'FAIL':'PASS'};
}
