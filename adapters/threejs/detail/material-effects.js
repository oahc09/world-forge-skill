// detail/material-effects @bound 材质效果纯核:溶解/菲涅尔边光/MatCap/流向图双相位/三平面采样/薄膜干涉
// 机制提炼自 csdjk/GameDev-AI 材质目录条目(见 spec/gamedev-material-mechanisms.md),
// 公式为通用图形学原理的原创实现,不复制其代码/资产/参数。引擎无关纯函数,
// GLSL 侧按同式移植;判据=不变量(端点/单调/权重和/零强度静止),非像素拟合。
//
// 细化(2026-12-22 深挖):六机制原理/边界/失败模式——
// · 通则:有限值越界 clamp(纹理采样天然有界),NaN/Inf 一律抛错——
//   旧版 NaN 穿 clamp 后 edgeFactor/rim/颜色全 NaN 静默进帧缓冲,
//   表现为整片黑/白且无报错点。fail-closed 与 heightfield CFL 同纪律。
// · 溶解边光极端:edge>1-threshold 时存活区全是边带(n=1 仍亮),
//   是"烧到最后整片发光"的语义而非 bug,但 declare 须知;threshold=1
//   端点修为全切除(旧版 noise=1 的像素存活,覆盖率端点不闭合)。
// · 边光 power<=0 旧版 clamp 到 0.01 得近均匀全屏辉光(洗白),改抛错;
//   rimVerdict 补 depthTest 检查(spec 要求开,旧版漏查假 PASS)。
// · MatCap 背半球:nz<0 与 nz>0 同 uv(投影丢符号)——闭合不透明体
//   背面不可见无碍,双面/薄片须翻转法线,否则背面高光镜像错误;
//   未知 finish 旧版静默 clay,改抛错。
// · 流向:speed<0 为反向流(相位递减,回绕权重仍恰 0)合法;speed=0
//   冻结在 phaseB 偏移采样——strength≠0 时与静止纹理差半周期位移,
//   暂停帧对照须同 speed 口径。
// · 三平面:零法线旧版权重 [0,0,0] 输出黑;sharpness<0 权重 NaN。
//   均抛错。法线贴图混合不在本核(白出/RNM),颜色合成冒充法线判 FAIL。
// · 薄膜:旧版 sin² 归一到 1 违 spec/material-extensions §4 能量账
//   (逐波长 F≤1 且总反射≤无膜量级):实测三通道和峰值 2.89、
//   d=100nm 近全白 0.95——是"加彩虹色"冒充。改 Airy 多次反射求和
//   物理反射率(肥皂膜峰值≈0.077、油膜/水≈0.02-0.05);normalize
//   选项保留归一 vivid 形,须 declare artistic 降级。
import { triplanarWeights } from './uv-pole.js';
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const finite=(v,name)=>{if(!Number.isFinite(v))throw new TypeError(`${name} must be finite, got ${v}`);return v;};

// ---- 1) 噪声溶解:阈值切除 + 存活侧发光边 ----
// noise∈[0,1] 线性数据场(纹理 R 通道或程序噪声,同种子可复现)。
// 语义:noise<threshold 的片元被切除(discard,双面露背景);
// 边带只画在存活侧 [threshold, threshold+edge),改 edge 不改变切除覆盖率——
// 这是与"边带跨阈值两侧"实现的关键区别:后者调 edge 会偷改消失进度。
export function dissolveField(noise,threshold=0.5,edge=0.08){
  finite(noise,'noise');finite(threshold,'threshold');finite(edge,'edge');
  if(edge<=0)throw new RangeError(`edge must be >0, got ${edge}`);
  const n=clamp(noise,0,1),t=clamp(threshold,0,1),e=edge;
  if(t>=1||n<t)return{discarded:true,alpha:0,edgeFactor:0}; // t=1 全切除端点闭合
  const edgeFactor=clamp(1-(n-t)/e,0,1);
  return{discarded:false,alpha:1,edgeFactor:+(edgeFactor*edgeFactor).toFixed(6)};}
// 覆盖率:样本集上存活比例;threshold 单调不增、端点 0→全存活/1→全切除。
export function dissolveCoverage(samples,threshold){
  if(!samples.length)return 0;
  let alive=0;for(const n of samples)if(!dissolveField(n,threshold).discarded)alive++;
  return alive/samples.length;}
// 溶解 declare 审计:阴影/深度必须同步切除,否则影子先于本体消失(或反之)。
export function dissolveVerdict(d={}){
  const miss=[];
  if(d.noiseSpace!=='object'&&d.noiseSpace!=='world'&&d.noiseSpace!=='uv')miss.push('noiseSpace(object|world|uv)');
  if(d.depthCutout!==true)miss.push('depthCutout(阴影/深度同步切除)');
  if(d.edgeSide!=='surviving')miss.push('edgeSide=surviving(边带不偷改覆盖率)');
  if(d.edge!=null&&!(d.edge>0&&d.edge<=0.5))miss.push('edge∈(0,0.5]起始带(edge过大存活区全边带)');
  return{verdict:miss.length?'FAIL':'PASS',missing:miss};}

// ---- 2) 菲涅尔边光:轮廓带而非描边 ----
// rim=(1-|N·V|)^power·intensity;power↑带变窄。叠加层纪律:不透明本体先画,
// 边光层 transparent+additive+depthTest 开+depthWrite 关,同几何子网格恒等变换。
export function fresnelRim(ndv,power=2.8,intensity=1){
  finite(ndv,'ndv');finite(power,'power');finite(intensity,'intensity');
  if(power<=0)throw new RangeError(`power must be >0 (<=0 得近均匀辉光洗白), got ${power}`);
  if(intensity<0)throw new RangeError(`intensity must be >=0, got ${intensity}`);
  const c=clamp(Math.abs(ndv),0,1);
  return Math.pow(1-c,power)*intensity;}
// 带宽解析:rim 达峰值一半处的 |N·V| 临界 cos——power 越大临界 cos 越小(带越贴轮廓)。
export function rimHalfCos(power=2.8){
  finite(power,'power');if(power<=0)throw new RangeError(`power must be >0, got ${power}`);
  return 1-Math.pow(0.5,1/power);}
// 能量上限:叠加边光不是物理反射,强度须封顶防洗白(起始带 tuned,逐场景标定)。
export function rimVerdict(d={}){
  const miss=[];
  if(!(d.power>=1&&d.power<=8))miss.push('power∈[1,8]起始带');
  if(!(d.intensity>0&&d.intensity<=2))miss.push('intensity∈(0,2]封顶防洗白');
  if(d.depthWrite!==false)miss.push('depthWrite=false');
  if(d.depthTest!==true)miss.push('depthTest=true(关深度边光穿墙显形)');
  if(d.blending!=='additive')miss.push('blending=additive');
  return{verdict:miss.length?'FAIL':'PASS',missing:miss};}

// ---- 3) MatCap:视空间法线查表,固定光照外观的快速预览 ----
// uv = N_view.xy·0.5+0.5;高光钉在视空间(转相机高光不跟世界走)——
// 这是 MatCap 的定义也是其边界:不能冒充真实光照/阴影/反射,定位 lookdev/黏土预览。
// 背半球(nz<0)与正半球同 uv:双面材质须先翻转法线再查表。
export function matcapUV(nx,ny,nz){
  finite(nx,'nx');finite(ny,'ny');finite(nz,'nz');
  const l=Math.hypot(nx,ny,nz);
  if(!(l>0))throw new RangeError('normal must be non-zero (零法线旧版静默中心采样)');
  return[clamp(nx/l*0.5+0.5,0,1),clamp(ny/l*0.5+0.5,0,1)];}
// 程序化捕获(原创解析式,非贴图资产):clay 漫反射棚光 / chrome 高对比环境带 /
// jade 半透玉感。输入 uv∈[0,1]^2,输出线性 RGB∈[0,1];tint 在线性域乘。
export function matcapShade(finish,u,v){
  finite(u,'u');finite(v,'v');
  if(!['clay','chrome','jade'].includes(finish))
    throw new RangeError(`unknown finish ${finish} (clay|chrome|jade)`);
  const x=u*2-1,y=v*2-1,r2=x*x+y*y;
  if(r2>1)return[0,0,0]; // 圆外无捕获
  const nz=Math.sqrt(1-r2);
  const key=clamp(0.55*x+0.75*y+0.35*nz,0,1);       // 主光方向点积近似
  const spec=Math.pow(clamp(0.3*x+0.85*y+0.45*nz,0,1),24);
  if(finish==='chrome'){
    const band=0.5+0.5*Math.sin((y*1.6+0.4)*Math.PI); // 环境明暗带
    const base=0.08+0.75*band*band;
    const s=clamp(base+spec*0.9,0,1);return[s,s,clamp(s*1.02,0,1)];}
  if(finish==='jade'){
    const depth=0.35+0.65*nz;                          // 中心厚、边缘透
    return[clamp(0.10*depth+spec*0.5,0,1),clamp(0.45*depth+0.25*key+spec*0.5,0,1),
           clamp(0.30*depth+0.15*key+spec*0.5,0,1)];}
  const clay=0.18+0.62*key;                            // clay 默认
  return[clamp(clay,0,1),clamp(clay*0.97,0,1),clamp(clay*0.93,0,1)];}

// ---- 4) 流向图双相位:无脉动的方向滚动 ----
// RG 解码为有符号速度(0.5=静止);两相位锯齿错开半周期,三角权重交叉淡化,
// 回绕相位权重恰为 0——单相位滚动的接缝跳变由此消除。strength 与 tiling 分账:
// strength 管位移量、tiling 管纹理频率,混用会让调密纹理顺带改流速。
export function flowDecode(r,g){
  finite(r,'r');finite(g,'g');
  return[(clamp(r,0,1)-0.5)*2,(clamp(g,0,1)-0.5)*2];}
export function flowPhases(time,speed=0.5){
  finite(time,'time');finite(speed,'speed'); // speed<0 反向流合法;speed=0 冻结相位B
  const p=((time*speed)%1+1)%1;             // 相位 A ∈[0,1)
  const pB=(p+0.5)%1;                        // 相位 B 错开半周期
  const wA=1-Math.abs(2*p-1);                // 三角权重:p=0/1(回绕点)wA=0
  return{phaseA:p,phaseB:pB,weightA:wA,weightB:1-wA};}
export function flowUV(uv,flow,phase,strength=0.5,tiling=1){
  return[(uv[0]-flow[0]*phase*strength)*tiling,(uv[1]-flow[1]*phase*strength)*tiling];}
// 双相位采样合成:sampler(uv)->[r,g,b];strength=0 时与时间无关(静止不变量)。
export function flowSample(uv,flow,time,{speed=0.5,strength=0.5,tiling=1,sampler}={}){
  if(typeof sampler!=='function')throw new TypeError('flowSample requires sampler(uv)->[r,g,b]');
  const{phaseA,phaseB,weightA,weightB}=flowPhases(time,speed);
  const a=sampler(flowUV(uv,flow,phaseA,strength,tiling));
  const b=sampler(flowUV(uv,flow,phaseB,strength,tiling));
  return[a[0]*weightA+b[0]*weightB,a[1]*weightA+b[1]*weightB,a[2]*weightA+b[2]*weightB];}

// ---- 5) 三平面采样:无 UV 展开的程序化表面 ----
// 权重复用 uv-pole triplanarWeights(|n|^k 归一);投影面:X→ZY,Y→XZ,Z→XY。
// 锚定分账:world 锚定=网格移动纹理不动(地形/岩石),object 锚定=纹理跟随道具;
// 移动道具误用 world 锚定会出现"纹理游泳"。法线贴图混合需白出/RNM 法,
// 本核只合成颜色/标量场,法线合成不在此冒充。
export function triplanarUVs(pos,scale=1){
  const[x,y,z]=pos;
  return{x:[z*scale,y*scale],y:[x*scale,z*scale],z:[x*scale,y*scale]};}
export function triplanarSample(pos,normal,{scale=1,sharpness=4,sampler}={}){
  if(typeof sampler!=='function')throw new TypeError('triplanarSample requires sampler(uv,axis)->[r,g,b]');
  finite(sharpness,'sharpness');
  if(sharpness<0)throw new RangeError(`sharpness must be >=0, got ${sharpness}`);
  if(!(Math.hypot(...normal)>0))throw new RangeError('normal must be non-zero (零法线权重全零输出黑)');
  const w=triplanarWeights(normal[0],normal[1],normal[2],sharpness);
  const uvs=triplanarUVs(pos,scale);
  const cx=sampler(uvs.x,'x'),cy=sampler(uvs.y,'y'),cz=sampler(uvs.z,'z');
  return{color:[cx[0]*w[0]+cy[0]*w[1]+cz[0]*w[2],
                cx[1]*w[0]+cy[1]*w[1]+cz[1]*w[2],
                cx[2]*w[0]+cy[2]*w[1]+cz[2]*w[2]],weights:w};}

// ---- 6) 薄膜干涉:膜厚×角度→光谱色(替换型,不新增能量) ----
// Airy 多次反射求和:R(λ)=|(r01+r12·e^{2iδ})/(1+r01·r12·e^{2iδ})|²,
// δ=2π·n1·d·cosθt/λ,θt 由 Snell 折射角,r 为正入射近似振幅系数
// (掠射偏振分裂不在三波长近似内,大角度色偏须声明)。默认肥皂膜
// (n1=1.33/基底空气 1.0,R 峰值≈0.077);油膜传 ior=1.45,
// substrateIor=1.33(R≈0.02-0.05 调制浅)。d∈[100,1000]nm 可见彩带区;
// d→0 时 R→基底 Fresnel(肥皂膜→0)。normalize=true 把形状归一到
// 峰值 1 的 vivid 形——能量账不成立,仅 artistic 降级 declare 时可用。
export function thinFilmRGB(thicknessNm=400,cosTheta=1,ior=1.33,
    {substrateIor=1.0,normalize=false}={}){
  finite(thicknessNm,'thicknessNm');finite(cosTheta,'cosTheta');
  finite(ior,'ior');finite(substrateIor,'substrateIor');
  if(ior<=0||substrateIor<=0)throw new RangeError('ior/substrateIor must be >0');
  const d=clamp(thicknessNm,0,2000),n=ior;
  const sinT2=(1-clamp(cosTheta,0,1)**2)/(n*n);
  const cosT=Math.sqrt(Math.max(0,1-sinT2));
  const r01=(1-n)/(1+n),r12=(n-substrateIor)/(n+substrateIor);
  const chan=lam=>{
    const ph=4*Math.PI*n*d*cosT/lam; // 2δ
    const er=Math.cos(ph),ei=Math.sin(ph);
    const nr=r01+r12*er,ni=r12*ei,dr=1+r01*r12*er,di=r01*r12*ei;
    return (nr*nr+ni*ni)/(dr*dr+di*di);};
  const rgb=[chan(630),chan(532),chan(465)];
  if(normalize){ // 理论峰值:r01/r12 反号时相位对齐得最大
    const peak=((Math.abs(r01)+Math.abs(r12))/(1+Math.abs(r01*r12)))**2;
    if(peak>0)return rgb.map(v=>clamp(v/peak,0,1));}
  return rgb;}

// ---- declare 总审计:效果件必须声明定位,防冒充 ----
export function materialEffectVerdict(effect,d={}){
  switch(effect){
    case 'dissolve':return dissolveVerdict(d);
    case 'fresnel-rim':return rimVerdict(d);
    case 'matcap':return d.role==='lookdev'||d.role==='preview'
      ?{verdict:'PASS',missing:[]}
      :{verdict:'FAIL',missing:['role=lookdev|preview(MatCap不冒充真实光照)']};
    case 'flow-map':return d.strengthTilingSeparated===true
      ?{verdict:'PASS',missing:[]}
      :{verdict:'FAIL',missing:['strengthTilingSeparated(strength/tiling分账)']};
    case 'triplanar':return(d.anchor==='world'||d.anchor==='object')
      ?{verdict:'PASS',missing:[]}
      :{verdict:'FAIL',missing:['anchor(world|object,移动道具须object)']};
    case 'thin-film':return d.energyAccount==='replace-fresnel'
      ?{verdict:'PASS',missing:[]}
      :{verdict:'FAIL',missing:['energyAccount=replace-fresnel(替换型不叠加,normalize须另声明artistic)']};
    default:return{verdict:'FAIL',missing:[`unknown effect ${effect}`]};}}
export { lerp as _lerp };
