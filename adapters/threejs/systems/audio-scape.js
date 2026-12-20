// systems/audio-scape @approx 程序化音景纯函数核:振荡器/噪声/RBJ biquad/环境床/失谐垫底/
// 钟声/共振峰嗓音/引擎/脚步/街谷混响 IR/双耳/遮挡/混音矩阵/ASCII 记谱/ADSR,离线 PCM 合成。
// 规格 spec/astra-gallery-mechanisms.md §4;本文件只放纯函数核与用法示例。
// 纪律:数值皆起始带(tuned/estimated);零依赖可 node 单测;无真人听测,听感 UNVERIFIED。
import { mulberry32, itdSeconds } from './swash-audio.js';
const TAU=Math.PI*2,C_AIR=343,EAR_H=1.5,ITD_MAX=.00065;
const clamp=(x,a,b)=>x<a?a:x>b?b:x;
const ss=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const num=(x,lo,hi)=>Number.isFinite(x)&&x>=lo&&x<=hi;
// RMS 归一+硬限幅:噪声型音色统一出口电平;峰归一:脉冲型音色(钟/垫底/嗓音/脚步)
function rmsNorm(x,target){let s=0;for(let i=0;i<x.length;i++)s+=x[i]*x[i];
  const g=target/Math.max(1e-9,Math.sqrt(s/x.length));
  for(let i=0;i<x.length;i++)x[i]=clamp(x[i]*g,-.95,.95);return x;}
function peakNorm(x,target){let p=0;for(let i=0;i<x.length;i++)p=Math.max(p,Math.abs(x[i]));
  if(p>1e-9){const g=target/p;for(let i=0;i<x.length;i++)x[i]*=g;}return x;}

// ---- 振荡器/噪声 ----
const OSC_KINDS={sine:1,saw:1,square:1,triangle:1};
// 基本波形 n 采样;f 达 Nyquist 即抛错防混叠;saw/tri 与 sine 相位对齐
export function oscillator(kind,f,n,sr,phase=0){
  if(!OSC_KINDS[kind]||!num(f,0,sr/2-1e-9)||!Number.isInteger(n)||n<1
    ||!(sr>0)||!Number.isFinite(sr)||!Number.isFinite(phase))throw new Error('oscillator args');
  const out=new Float32Array(n),dp=f/sr;
  for(let i=0;i<n;i++){const th=phase+TAU*dp*i;
    if(kind==='sine')out[i]=Math.sin(th);
    else if(kind==='square')out[i]=Math.sin(th)>=0?1:-1;
    else{const fr=((dp*i+phase/TAU)%1+1)%1;
      out[i]=kind==='saw'?2*((fr+.5)%1)-1:fr<.25?4*fr:fr<.75?2-4*fr:4*fr-4;}}
  return out;}
// 噪声:white 直给;pink=Kellet 级联一阶(教科书常用近似);brown=泄漏积分防 DC 漂移
export function noise(kind,n,rng){
  if(!({white:1,pink:1,brown:1})[kind]||typeof rng!=='function'
    ||!Number.isInteger(n)||n<1)throw new Error('noise args');
  const out=new Float32Array(n);
  let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0,acc=0;
  for(let i=0;i<n;i++){const r=rng();
    if(!num(r,0,1))throw new Error('noise rng() 须返回 [0,1] 有限数');
    const w=r*2-1;
    if(kind==='white')out[i]=w;
    else if(kind==='pink'){
      b0=.99886*b0+w*.0555179;b1=.99332*b1+w*.0750759;
      b2=.969*b2+w*.153852;b3=.865*b3+w*.3104856;
      b4=.55*b4+w*.5329522;b5=-.7616*b5-w*.016898;
      out[i]=(b0+b1+b2+b3+b4+b5+b6+w*.5362)*.11;b6=w*.115926;}
    else{acc=(acc+w*.04)*.998;out[i]=acc;}}
  return out;}

// ---- RBJ biquad(Audio EQ Cookbook,直接 II 型转置) ----
// 系数已除 a0;bandpass 峰值增益 1 口径;peaking 用 A=10^(gainDb/40)
export function biquadCoeffs(type,f0,Q=.707,gainDb=0,sr=48000){
  if(!({lowpass:1,highpass:1,bandpass:1,peaking:1})[type])throw new Error('biquad type '+type);
  // gainDb 域 [-60,60](第6轮M组量级守卫):EQ 增益常规 ±15~24dB,60dB 已
  // ×1000;旧版 gainDb=20000 时 A=10^500=Inf,系数 Inf/NaN 毒化滤波 state
  // 整段。域外抛错,不静默钳(钳了听感与声明增益不符更难查)。
  if(!num(f0,1e-3,sr/2-1e-9)||!(Q>0)||!Number.isFinite(Q)||!(sr>0)||!Number.isFinite(sr)
    ||!num(gainDb,-60,60))throw new Error('biquad f0/Q/gainDb∈[-60,60]');
  const w0=TAU*f0/sr,c=Math.cos(w0),al=Math.sin(w0)/(2*Q),A=Math.pow(10,gainDb/40);
  let b0,b1,b2,a0=1+al,a1=-2*c,a2=1-al;
  if(type==='lowpass'){b0=(1-c)/2;b1=1-c;b2=(1-c)/2;}
  else if(type==='highpass'){b0=(1+c)/2;b1=-(1+c);b2=(1+c)/2;}
  else if(type==='bandpass'){b0=al;b1=0;b2=-al;}
  else{b0=1+al*A;b1=-2*c;b2=1-al*A;a0=1+al/A;a2=1-al/A;}
  const k={b0:b0/a0,b1:b1/a0,b2:b2/a0,a1:a1/a0,a2:a2/a0};
  // 系数有限性兜底:Q 极小(如 1e-320)时 al=sin(w0)/2Q 溢出 Inf,系数 NaN
  // 同样毒化 state;统一在此抛错,不逐参数猜域。
  if(!Object.values(k).every(Number.isFinite))
    throw new Error('biquad 系数溢出(Q/f0/gainDb 量级)');
  return k;}
// 滤波不改输入;传 state={s1,s2} 可分段块渲染,与整段一次滤逐位一致
export function biquad(x,{type,f0,Q=.707,gainDb=0},sr,state){
  if(!x||typeof x.length!=='number')throw new Error('biquad x');
  if(state&&(!Number.isFinite(state.s1)||!Number.isFinite(state.s2)))
    throw new Error('biquad state {s1,s2} 须有限');
  // 样本先全验有限再滤(同 convolve/mixStems 口径):NaN/Inf 样本曾静默产
  // NaN 并毒化 state,后续整段全 NaN;预扫保证抛错时 state 原样未动。
  for(let i=0;i<x.length;i++)
    if(!Number.isFinite(x[i]))throw new Error('biquad x 样本须有限');
  const k=biquadCoeffs(type,f0,Q,gainDb,sr),st=state||{s1:0,s2:0},y=new Float32Array(x.length);
  for(let i=0;i<x.length;i++){const xi=x[i];y[i]=k.b0*xi+st.s1;
    st.s1=k.b1*xi-k.a1*y[i]+st.s2;st.s2=k.b2*xi-k.a2*y[i];}
  return y;}

// ---- 环境床(噪声选型+滤波+慢起伏+少量颗粒;规格 §4) ----
// 五种床;输出 RMS≈0.16×intensity,确定性由 seed 定噪声流/颗粒时刻/LFO 相位
const BED_F0={rain:400,wind:520,underwater:600,sea:460,stream:2100};
export function ambienceBed(kind,n,sr,seed=7,intensity=1){
  if(!({rain:1,wind:1,underwater:1,sea:1,stream:1})[kind]||!Number.isInteger(n)||n<1
    ||!(sr>0)||!Number.isFinite(sr)||!Number.isFinite(seed)||!Number.isFinite(intensity))
    throw new Error('ambienceBed args');
  if(!(sr>2*BED_F0[kind]))throw new Error('ambienceBed sr 须 >2×床滤波 f0='+BED_F0[kind]);
  const amp=clamp(intensity,.05,1.6),rng=mulberry32((seed>>>0)||1),out=new Float32Array(n);
  let src;
  if(kind==='rain')src=biquad(noise('white',n,rng),{type:'highpass',f0:400,Q:.7},sr);
  else if(kind==='wind')src=biquad(noise('pink',n,rng),{type:'lowpass',f0:520,Q:.7},sr);
  else if(kind==='underwater')src=biquad(noise('brown',n,rng),{type:'lowpass',f0:600,Q:.7},sr);
  else if(kind==='sea')src=biquad(noise('brown',n,rng),{type:'lowpass',f0:460,Q:.7},sr);
  else src=biquad(noise('white',n,rng),{type:'bandpass',f0:2100,Q:.8},sr);
  // 慢起伏:阵风/涌浪 LFO,种子定相位;雨最平(嘶声为主)
  const lfoF=kind==='wind'?.14:kind==='sea'?.13:.09,ph=rng()*TAU;
  const dep=kind==='rain'?.15:kind==='stream'?.25:.5;
  for(let i=0;i<n;i++){const g=1-dep+dep*(.5+.5*Math.sin(TAU*lfoF*i/sr+ph));out[i]=src[i]*g;}
  // 颗粒事件:雨滴/气泡/溪流咕嘟=阻尼正弦(密度为起始带,seed 定时刻)
  const rate=kind==='rain'?5:kind==='stream'?4:kind==='underwater'?1.2:0;
  const cnt=Math.round(rate*n/sr);
  for(let g=0;g<cnt;g++){
    const at=Math.floor(rng()*n*.9),f0=(kind==='underwater'?300:1800)*(1+rng()*1.5);
    const dur=Math.round(sr*(.01+rng()*.02)),dk=1/(.008+rng()*.01);
    for(let i=at;i<Math.min(n,at+dur);i++){const t=(i-at)/sr;
      out[i]+=.35*Math.sin(TAU*f0*t)*Math.exp(-t*dk)*Math.min((i-at)/2,1);}}
  return rmsNorm(out,.16*amp);}

// ---- 垫底与钟声(失谐正弦簇 + 分音各自指数衰减;规格 §4) ----
// 每频率 ±detune cents 双音叠加=缓慢 beating 垫底
export function padCluster(freqs,detuneCents=7,n,sr){
  if(!Array.isArray(freqs)||!freqs.length||!Number.isInteger(n)||n<1
    ||!(sr>0)||!Number.isFinite(sr)||!num(detuneCents,-300,300))throw new Error('padCluster args');
  const out=new Float32Array(n),d=Math.pow(2,detuneCents/1200);
  for(const f of freqs){
    // 失谐上行 f·d 可越 Nyquist(旧版在 oscillator 里抛无上下文的 args)
    if(!num(f,0,sr/2-1e-9)||!num(f*d,0,sr/2-1e-9)||!num(f/d,0,sr/2-1e-9))
      throw new Error('padCluster freq/detune 越 Nyquist '+f);
    const lo=oscillator('sine',f/d,n,sr),hi=oscillator('sine',f*d,n,sr);
    for(let i=0;i<n;i++)out[i]+=.5*(lo[i]+hi[i]);}
  return peakNorm(out,.7);}
// 教科书小钟分音列(prime/tierce 小三度/quint 五度/nominal 八度再往上),高分音衰减更快
const BELL_R=[1,1.2,1.5,2,2.5,3],BELL_D=[1.1,.85,.65,.5,.38,.28];
// 加法钟声:分音比决定金属感,高分音快衰减,4ms 起音防爆音
export function bellPartials(f0,partialRatios,decays,n,sr){
  const rs=partialRatios||BELL_R,ds=decays||BELL_D;
  if(!num(f0,0,sr/2-1e-9)||!Number.isInteger(n)||n<1||!(sr>0)||!Number.isFinite(sr)
    ||!Array.isArray(rs)||!rs.length)throw new Error('bellPartials args');
  const out=new Float32Array(n);
  for(let k=0;k<rs.length;k++){
    if(!(rs[k]>=0)||!Number.isFinite(rs[k]))throw new Error('bellPartials ratio 须有限非负');
    const f=f0*rs[k],dk=num(ds[k],.001,60)?ds[k]:.3;
    if(!(f<.45*sr))continue;
    const s=oscillator('sine',f,n,sr);
    for(let i=0;i<n;i++){const t=i/sr;out[i]+=s[i]*Math.exp(-t/dk)*Math.min(t/.004,1);}}
  return peakNorm(out,.85);}

// ---- 共振峰嗓音(声门脉冲列+共振腔+tanh 饱和;规格 §4) ----
// 五元音三共振峰起始带(教科书成人男声量级,非实测)
export const VOWELS={a:[730,1090,2440],e:[530,1840,2480],i:[270,2290,3010],
  o:[570,840,2410],u:[300,870,2240]};
// 声门=逐周期抖动锯齿+气息噪声 → 3 并联带通 → tanh 饱和(roughness 调 drive)
export function voiceFormant({f0=110,formants,dur=.5,sr=22050,seed=11,roughness=.3,breath=.15}={}){
  const fm=formants||VOWELS.a;
  if(!num(f0,1e-3,sr/2-1e-9)||!(dur>0&&dur<=10)||!(sr>0)||!Number.isFinite(sr)
    ||!Array.isArray(fm)||fm.length!==3||!Number.isFinite(seed)
    ||!Number.isFinite(roughness)||!Number.isFinite(breath))throw new Error('voiceFormant args');
  for(const fc of fm)if(!num(fc,1e-3,sr/2-1e-9))throw new Error('voiceFormant formant '+fc);
  const n=Math.max(8,Math.round(dur*sr)),rng=mulberry32((seed>>>0)||1),src=new Float32Array(n);
  let ph=0,fj=f0;
  for(let i=0;i<n;i++){ph+=fj/sr;
    if(ph>=1){ph-=1;fj=f0*(1+roughness*.15*(rng()*2-1));}
    src[i]=2*ph-1+breath*(rng()*2-1);}
  const QS=[6,8,10],W=[1,.6,.35],mix=new Float32Array(n);
  fm.forEach((fc,k)=>{const y=biquad(src,{type:'bandpass',f0:fc,Q:QS[k]},sr);
    for(let i=0;i<n;i++)mix[i]+=W[k]*y[i];});
  const drive=1.6+3*roughness,out=new Float32Array(n);
  for(let i=0;i<n;i++)out[i]=Math.tanh(drive*mix[i]);
  return peakNorm(out,.8);}

// ---- 引擎(频率按挡内进度循环,取模挡宽=换挡回绕;规格 §4) ----
// 振荡器堆:锯齿×2 微失谐+低八度三角 → 低通;speed<0 取 abs;数值皆本包起始带
export function engineTone({speed=0,speedMax=40,gears=5,idleHz=55,spanHz=160}={},n,sr){
  if(!Number.isInteger(gears)||gears<1||!(speedMax>0)||!Number.isFinite(speedMax)
    ||!Number.isInteger(n)||n<1||!(sr>0)||!Number.isFinite(sr)||!Number.isFinite(speed)
    ||!(idleHz>0)||!Number.isFinite(idleHz)||!(spanHz>=0)||!Number.isFinite(spanHz))
    throw new Error('engineTone args');
  const gw=speedMax/gears,sp=Math.abs(speed),prog=(sp%gw)/gw,f=idleHz+prog*spanHz+sp*.4;
  if(!num(f,0,.45*sr))throw new Error('engineTone freq above usable band');
  const fc=Math.min(.45*sr,2.4*(idleHz+spanHz));
  const o1=oscillator('saw',f,n,sr),o2=oscillator('saw',Math.min(f*1.007,.45*sr),n,sr);
  const o3=oscillator('triangle',Math.max(1,f/2),n,sr),raw=new Float32Array(n);
  for(let i=0;i<n;i++)raw[i]=.5*o1[i]+.45*o2[i]+.5*o3[i];
  return peakNorm(biquad(raw,{type:'lowpass',f0:fc,Q:.7},sr),.75);}

// ---- 脚步(材质表 × 阻尼正弦+噪声通路;规格 §4) ----
// 七材质表:带通中心/Q/衰减τ/低频 thump 占比,皆起始带;材质差异全在表里
export const FOOTSTEPS={
  grass:{f0:750,Q:1.2,decay:.05,thump:.5},gravel:{f0:1900,Q:1.6,decay:.04,thump:.3},
  wood:{f0:320,Q:6,decay:.09,thump:.8},wet:{f0:950,Q:1,decay:.06,thump:.6},
  snow:{f0:420,Q:.8,decay:.07,thump:.7},sand:{f0:1100,Q:.9,decay:.05,thump:.5},
  concrete:{f0:1300,Q:2.5,decay:.05,thump:.7}};
// 一步=噪声→带通→指数衰减 + 低频 thump 正弦;长 0.16s,seed 定噪声
export function footstep(material,sr,seed=3){
  const m=Object.hasOwn(FOOTSTEPS,material)?FOOTSTEPS[material]:null;
  if(!m||!(sr>0)||!Number.isFinite(sr)||!Number.isFinite(seed))
    throw new Error('footstep args '+material);
  if(!(sr>2*m.f0))throw new Error('footstep sr 须 >2×材质 f0='+m.f0);
  const rng=mulberry32((seed>>>0)||1),n=Math.round(sr*.16),out=new Float32Array(n);
  const bp=biquad(noise('white',n,rng),{type:'bandpass',f0:m.f0,Q:m.Q},sr),ft=Math.max(20,m.f0*.32);
  for(let i=0;i<n;i++){const t=i/sr,env=Math.min(t/.002,1)*Math.exp(-t/m.decay);
    out[i]=bp[i]*env+m.thump*.6*Math.sin(TAU*ft*t)*Math.exp(-t/(m.decay*.6));}
  return peakNorm(out,.8);}

// ---- 街谷混响 IR(一阶图像源+扩散尾;Sabine;规格 §4) ----
// 四墙(+可选天花)一阶图像源:延迟=声程/c,增益=反射率/(1+d/4);
// 吸收率只进 Sabine T60、反射率只进抽头(早期/晚期解耦=起始带简化)
export function streetReverbIR({width,height,length},{src=[1,0],listener=[-1,0],reflectivity=.7,absorption=.3,ceiling=false}={},sr){
  if(![width,height,length].every(v=>num(v,.1,1e4))||!(sr>0)||!Number.isFinite(sr))
    throw new Error('streetReverbIR dims');
  if(!src||!listener||![src[0],src[1],listener[0],listener[1]].every(Number.isFinite))
    throw new Error('streetReverbIR src/listener 须有限');
  if(!num(reflectivity,0,.99)||!num(absorption,.01,.99))throw new Error('streetReverbIR material');
  const V=width*height*length,S=2*(width*height+width*length+height*length),t60=.161*V/(absorption*S);
  const [sx,sz]=src,[lx,lz]=listener,taps=[];
  const walls=[['sideL',-width/2,'x'],['sideR',width/2,'x'],['endA',-length/2,'z'],['endB',length/2,'z']];
  for(const[name,p,axis]of walls){
    const ix=axis==='x'?2*p-sx:sx,iz=axis==='z'?2*p-sz:sz,d=Math.hypot(ix-lx,iz-lz);
    taps.push({delaySec:d/C_AIR,gain:reflectivity/(1+d/4),wall:name});}
  if(ceiling){const d=2*Math.max(.1,height-EAR_H);
    taps.push({delaySec:d/C_AIR,gain:reflectivity*.6/(1+d/4),wall:'ceiling'});}
  const len=Math.max(8,Math.min(Math.round(t60*sr),Math.round(4*sr))),ir=new Float32Array(len);
  ir[0]+=1;
  for(const tp of taps){const i0=Math.round(tp.delaySec*sr);if(i0>0&&i0<len)ir[i0]+=tp.gain;}
  // 扩散尾:白噪声×exp(-6.9078·t/T60)(6.9078=ln1000),幅度对齐抽头量级(起始带)
  const rng=mulberry32(0x5eed),tg=taps.reduce((a,t)=>a+t.gain*t.gain,0);
  const tailA=.45*Math.sqrt(tg/Math.max(1,len/sr));
  for(let i=0;i<len;i++){const t=i/sr;
    ir[i]+=tailA*(rng()*2-1)*Math.exp(-6.9078*t/t60)*Math.min(i/2,1);}
  return{ir,taps,t60};}
// 直接卷积(小规模:乘积量 >2e7 抛错);输出长 n+m-1
export function convolve(signal,ir){
  if(!(signal&&signal.length>=1&&ir&&ir.length>=1))throw new Error('convolve empty');
  if(signal.length*ir.length>2e7)throw new Error('convolve too large');
  for(let j=0;j<ir.length;j++)if(!Number.isFinite(ir[j]))throw new Error('convolve ir 须有限');
  const out=new Float32Array(signal.length+ir.length-1);
  for(let i=0;i<signal.length;i++){const s=signal[i];
    if(!Number.isFinite(s))throw new Error('convolve signal 须有限');
    if(s===0)continue;
    for(let j=0;j<ir.length;j++)out[i+j]+=s*ir[j];}
  return out;}

// ---- 双耳/遮挡(ITD 复用 swash-audio 的 Woodworth 式;头影+距离低通;规格 §4) ----
// 距离低通:截止随距离按 1/(1+d/d0) 下降(空气吸收+远场高频损失的一阶近似,起始带)
const AIR_FC0=16000,AIR_D0=10,OCCL_GAIN=.45,OCCL_CUT=2.5,DIST_REF=9;
export function distanceLowpass(dist){
  if(!(dist>=0)||!Number.isFinite(dist))throw new Error('distanceLowpass dist');
  return AIR_FC0/(1+dist/AIR_D0); }
// 遮挡:每面墙把干声电平乘一次 OCCL_GAIN、把低通截止再压一档;墙越多越闷越轻。
// 口径分工(与 nav-system occlusionCutoff 不是同一把尺,勿互换):
// 本函数=渲染低通,截止随距离的干声截止再除 (1+2.5w),压得缓(怕渲染全闷);
// nav occlusionCutoff=AI 听觉判定截止,距离无关、每墙 ×0.12 压得狠(怕 AI 隔墙听太清)。
// 同墙数 d=0 对照:w=0 本件 16000/nav 18000;w=1 本件 4571/nav 2160;w=2 本件 2667/nav 400(下限)。
// 判定「听没听见」用 nav,渲染「听起来多闷」用本件;两数差一倍量级是分工不是 bug。
export function occlusionModel(walls,dist){
  // walls 口径与 nav occlusionCutoff 统一(第4轮J组):须有限 ≥0 否则抛错,
  // 旧版 NaN/负数静默钳 0、字符串强转,与 nav 抛错不一致;小数 floor 同 nav。
  if(!(walls>=0)||!Number.isFinite(walls))throw new Error('occlusionModel walls>=0');
  const w=Math.floor(walls);
  if(!(dist>=0)||!Number.isFinite(dist))throw new Error('occlusionModel dist');
  const dry=distanceLowpass(dist);
  return{gain:Math.pow(OCCL_GAIN,w)/(1+dist/DIST_REF),lowpassHz:dry/(1+OCCL_CUT*w)};}
// 干声双耳线索:ITD(Woodworth,±0.65ms 截断)+头影(对侧增益与低通截止齐降)+
// 距离低通;遮挡作用在双耳;非 HRTF,前后不可分
export function binauralCues(azimuthRad,dist,{occluded=false,walls=0}={}){
  if(!Number.isFinite(azimuthRad)||!(dist>=0)||!Number.isFinite(dist))throw new Error('binauralCues args');
  const itd=clamp(itdSeconds(azimuthRad),-ITD_MAX,ITD_MAX);
  const aa=Math.abs(Math.sin(azimuthRad)),g=1/(1+dist/DIST_REF),right=Math.sin(azimuthRad)>=0;
  // walls>0 即遮挡生效,不再要求 occluded 同时为真(双开关陷阱:旧版 walls=2,occluded=false 遮挡全失效);
  // occluded=true 而 walls 未给=按 1 面墙计(兼容旧调用)。kg 只取墙因子 OCCL_GAIN^w:
  // occlusionModel.gain 已含 1/(1+d/DIST_REF) 距离项,直接乘会与 g 重复衰减距离。
  if(!(walls>=0)||!Number.isFinite(walls))throw new Error('binauralCues walls>=0');
  const effWalls=Math.max(Math.floor(walls),occluded?1:0);
  const occ=occlusionModel(effWalls,dist);
  const kg=effWalls>0?occ.gain*(1+dist/DIST_REF):1,kh=effWalls>0?occ.lowpassHz:Infinity;
  const lpSame=Math.max(300,distanceLowpass(dist)),lpFar=Math.max(300,lpSame*(1-.75*aa));
  return{itdSec:itd,gainL:g*(right?1-.45*aa:1+.08*aa)*kg,gainR:g*(right?1+.08*aa:1-.45*aa)*kg,
    lowpassHzL:Math.min(kh,right?lpFar:lpSame),lowpassHzR:Math.min(kh,right?lpSame:lpFar)};}
// 单声道→双耳:整数样本延迟(ITD)+每耳单极点低通(头影);逐样本无状态
// 单极点系数取 -3dB 精确解 a=(2-cos wc)-sqrt((2-cos wc)^2-1),k=1-a:
// 旧版 k=1-exp(-2πfc/sr)(RC 阶跃精确)高 fc 时实测截止偏高——fc=16k@48k
// 声称 16000 实测 -3dB 在 23900(×1.49,A线扫频实测);精确解后全域比≈1.000。
// fc>=sr/2(含 Infinity 无遮挡)直通 k=1:带内无衰减,不假装 Nyquist 外截止。
export function applyBinaural(mono,cues,sr){
  if(!(mono&&mono.length>=1)||!(sr>0)||!Number.isFinite(sr)||!cues||!Number.isFinite(cues.itdSec)
    ||!Number.isFinite(cues.gainL)||!Number.isFinite(cues.gainR)
    ||!(cues.lowpassHzL>0)||!(cues.lowpassHzR>0))throw new Error('applyBinaural args');
  // mono 样本验有限(同 convolve/mixStems 口径):NaN 样本曾静默毒化单极点
  // 状态,该耳后续整段 NaN。
  for(let i=0;i<mono.length;i++)
    if(!Number.isFinite(mono[i]))throw new Error('applyBinaural mono 样本须有限');
  // lowpassHz 许 Infinity(无遮挡 kh);负截止旧版单极点系数为负、输出指数发散
  const dL=Math.max(0,Math.round(cues.itdSec*sr)),dR=Math.max(0,Math.round(-cues.itdSec*sr));
  const ear=(g,d,fc)=>{const wc=TAU*fc/sr;
    const k=fc>=sr/2?1:1-((2-Math.cos(wc))-Math.sqrt((2-Math.cos(wc))**2-1));
    const out=new Float32Array(mono.length);let y=0;
    for(let i=0;i<mono.length;i++){const x=i>=d?mono[i-d]:0;y+=k*(x*g-y);out[i]=y;}
    return out;};
  return{left:ear(cues.gainL,dL,cues.lowpassHzL),right:ear(cues.gainR,dR,cues.lowpassHzR)};}

// ---- 混音矩阵(通道×预设;相机位置窗口;规格 §4) ----
// 通道×预设增益表(∈[0,1],起始带);solo=直通旁听(全 1)
export const MIXER_PRESETS={
  dawn:{sea:.5,rain:.1,wind:.4,crowd:.1,music:.3,steps:.4},
  noon:{sea:.3,rain:0,wind:.2,crowd:.6,music:.2,steps:.6},
  dusk:{sea:.4,rain:.2,wind:.3,crowd:.4,music:.5,steps:.5},
  night:{sea:.5,rain:0,wind:.5,crowd:.1,music:.4,steps:.3},
  storm:{sea:.8,rain:1,wind:.9,crowd:.1,music:0,steps:.5},
  solo:{sea:1,rain:1,wind:1,crowd:1,music:1,steps:1}};
const CHANNELS=Object.keys(MIXER_PRESETS.dawn);
// 查表加权和;输出长=最长 stem;未知预设/通道抛错。
// 峰值限幅(语义变化):加权和峰值 >0.95 时整段等比缩到 0.95(峰值归一,不削波不改波形/相对电平);
// 峰值 ≤0.95 原样直通(solo/小混音逐位不变)。旧版无限幅,storm 预设双满幅 stem 直接削到 1.8。
// 组合 caveat(第6轮M组)——无限幅契约:限幅只在 mixStems 出口,链尾无保证。
// 有界出口:mixStems≤0.95、peakNorm 家族(pad/bell/voice/engine/footstep/
// renderTrack≤0.85)、ambienceBed 硬钳 0.95、oscillator≤1、envAdsr≤1(乘子)。
// 无界环节:noise(pink/brown 未归一)、biquad(peaking 正增益/谐振)、convolve
// (抽头求和,探针峰值 2.7)、applyBinaural(增益可 >1)、streetReverbIR 本身。
// 故 mix→convolve/biquad/binaural 链尾峰值可 >1,送 DAC/编码前宿主须自加
// limiter 或峰值归一,本件不提供链尾限幅。
export function mixStems(stems,presetName){
  // hasOwn:旧版 preset='constructor' 取到原型链函数,增益 undefined→全 NaN
  const pre=Object.hasOwn(MIXER_PRESETS,presetName)?MIXER_PRESETS[presetName]:null;
  if(!pre||!stems||!Object.keys(stems).length)throw new Error('mixStems preset '+presetName);
  let n=0;
  for(const k of Object.keys(stems)){
    if(!CHANNELS.includes(k)||!stems[k]||!(stems[k].length>=1))throw new Error('mixStems channel '+k);
    n=Math.max(n,stems[k].length);}
  const out=new Float32Array(n);
  for(const k of Object.keys(stems)){const g=pre[k],s=stems[k];
    for(let i=0;i<s.length;i++)out[i]+=s[i]*g;}
  let peak=0;
  for(let i=0;i<n;i++)peak=Math.max(peak,Math.abs(out[i]));
  if(!Number.isFinite(peak))throw new Error('mixStems stem 须有限');
  if(peak>.95){const g=.95/peak;for(let i=0;i<n;i++)out[i]*=g;}
  return out;}
// 相机 z 的 smoothstep 窗:[z0,z1] 平台 1,两侧各半挡宽渐变到 0
export function positionalGain(z,{z0=0,z1=10}={}){
  if(![z,z0,z1].every(Number.isFinite)||!(z1>z0))throw new Error('positionalGain z/z1>z0');
  const f=(z1-z0)/2;
  return ss(z0-f,z0,z)*(1-ss(z1,z1+f,z));}

// ---- ASCII 记谱(音名/延音/休止/BPM → 离线渲染;规格 §4) ----
const SEMI={c:0,d:2,e:4,f:5,g:7,a:9,b:11};
export const midiToFreq=m=>{if(!Number.isFinite(m))throw new Error('midiToFreq m');
  return 440*Math.pow(2,(m-69)/12);};
// 音名 token:C4/D#4/bb3(可叠 # 升 / b 降,缺省八度 4)
function noteMidi(tok){
  const m=/^([a-gA-G])(#{1,2}|b{1,2})?(-?\d)?$/.exec(tok);
  if(!m)throw new Error('parseTrack bad note '+tok);
  let midi=12*((m[3]!==undefined?parseInt(m[3]):4)+1)+SEMI[m[1].toLowerCase()];
  const acc=m[2]||'';
  for(const ch of acc)midi+=ch==='#'?1:-1;
  if(!num(midi,0,127))throw new Error('parseTrack midi range '+tok);
  return midi;}
// 首行 bpm=…;其后每行一小节(等长守卫),空白分隔 token;`.` 延续,`-` 休止
export function parseTrack(text){
  if(typeof text!=='string'||!text.trim())throw new Error('parseTrack empty');
  let bpm=100;const bars=[];
  for(const line of text.split(/\r?\n/)){const line2=line.trim();
    if(!line2)continue;
    const bm=/^bpm\s*=\s*(\d+(?:\.\d+)?)$/.exec(line2);
    if(bm){bpm=parseFloat(bm[1]);if(!(bpm>10&&bpm<400))throw new Error('parseTrack bpm '+bpm);}
    else bars.push(line2.split(/\s+/));}
  if(!bars.length)throw new Error('parseTrack no bars');
  const w=bars[0].length;
  if(bars.some(b=>b.length!==w))throw new Error('parseTrack ragged bars');
  const notes=[];let step=0;
  for(const bar of bars)for(const tok of bar){
    if(tok==='-'){step++;continue;}
    if(tok==='.'){const last=notes[notes.length-1];
      if(last&&last.step+last.steps===step)last.steps++;
      step++;continue;}
    notes.push({step,midi:noteMidi(tok),steps:1});step++;}
  return{bpm,notes,stepsPerBar:w,bars:bars.length};}
// 离线渲染:pluck=指数衰减,pad=淡入淡出;长度=bars×stepsPerBar×步长秒×sr(精确)
export function renderTrack(track,{voice='pluck',sr=22050,stepsPerBeat=4}={}){
  if(!track||!Array.isArray(track.notes)||!(track.bars>0)||!(track.stepsPerBar>0)
    ||!(track.bpm>10&&track.bpm<400))throw new Error('renderTrack track/bpm');
  if(!({pluck:1,pad:1})[voice]||!(sr>0)||!Number.isFinite(sr)
    ||!(stepsPerBeat>0)||!Number.isFinite(stepsPerBeat))throw new Error('renderTrack args');
  for(const nt of track.notes)
    if(!nt||![nt.step,nt.midi,nt.steps].every(Number.isFinite)||nt.step<0||nt.steps<0)
      throw new Error('renderTrack note 须有限');
  const stepDur=60/(track.bpm*stepsPerBeat),n=Math.round(track.bars*track.stepsPerBar*stepDur*sr);
  const out=new Float32Array(n);
  for(const nt of track.notes){
    const f=midiToFreq(nt.midi),s0=Math.round(nt.step*stepDur*sr);
    const len=Math.min(Math.round(nt.steps*stepDur*sr),n-s0),tau=Math.max(.06,len/sr*.45);
    for(let i=0;i<len;i++){const t=i/sr,rel=i/len;
      const env=voice==='pluck'?Math.exp(-t/tau):Math.min(t/.02,1)*(1-ss(.7,1,rel));
      out[s0+i]+=Math.sin(TAU*f*t)*env*.5;}}
  return peakNorm(out,.85);}

// ---- 包络 ----
// 线性 A/D/R+平台 S(秒);A+D+R 超过 n 时按比缩;S∈[0,1]
export function envAdsr(n,{a=.01,d=.05,s=.7,r=.08}={},sr){
  if(!Number.isInteger(n)||n<1||!(sr>0)||!Number.isFinite(sr)||!num(s,0,1)
    ||![a,d,r].every(Number.isFinite))throw new Error('envAdsr args');
  const out=new Float32Array(n);
  let na=Math.round(Math.max(0,a)*sr),nd=Math.round(Math.max(0,d)*sr),nr=Math.round(Math.max(0,r)*sr);
  // 段长量级守卫(第6轮M组):a=1e308 时 na=Inf,tot=Inf,k=n/tot=0,
  // na=floor(Inf·0)=NaN 整段包络 NaN。a/d/r 秒数×sr 须有限(负值仍钳 0)。
  if(![na,nd,nr].every(Number.isFinite))
    throw new Error('envAdsr a/d/r×sr 溢出(段长量级)');
  const tot=na+nd+nr;
  if(!Number.isFinite(tot)){ // 段长各有限但和溢出:按最大值归一比例再缩,语义不变
    const m=Math.max(na,nd,nr),pa=na/m,pd=nd/m,pr=nr/m,ps=pa+pd+pr;
    na=Math.floor(n*pa/ps);nd=Math.floor(n*pd/ps);nr=n-na-nd;}
  else if(tot>n){const k=n/tot;na=Math.floor(na*k);nd=Math.floor(nd*k);nr=n-na-nd;}
  let i=0;
  for(;i<na;i++)out[i]=i/na;
  const dEnd=Math.min(n,na+nd),r0=Math.max(dEnd,n-nr);
  for(;i<dEnd;i++)out[i]=1-(1-s)*(i-na)/Math.max(1,nd);
  for(;i<r0;i++)out[i]=s;
  for(;i<n;i++)out[i]=s*(1-(i-r0+1)/Math.max(1,n-r0));
  return out;}
